/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { BaseNodeMetaData, FunctionMetaData, JsxHelperComponent, JsxHelperState, JsxPlatform, JsxTextReading, JsxTransformContext as TransformContext, JsxTransformOptions, JsxTransformResult, JsxVisitorContext } from '@tsrx/core/types' */

import { walk } from 'zimmerframe';
import { add_component_types } from '../component-types.js';
import { print } from 'esrap';
import { error, is_error_suppress_comment } from '../../errors.js';
import { DIAGNOSTIC_CODES, TS_ERRORS, TSRX_ERRORS } from '../../diagnostics.js';
import {
	get_statement_keyword_node,
	is_template_value_position,
} from '../../analyze/validation.js';
import { analyze_css } from '../../analyze/css-analyze.js';
import {
	in_jsx_child_context,
	is_empty_jsx_fragment,
	set_node_path_metadata,
	tsx_with_ts_locations,
	is_template_if_node,
	is_template_for_of_node,
	is_template_switch_node,
	is_template_try_node,
} from './helpers.js';
import {
	add_extra_source_mappings_from_matching_expression,
	clone_ast_node,
	clone_identifier,
	clone_jsx_name,
	create_generated_identifier,
	create_null_literal,
	destructure_for_of_item,
	FOR_OF_KEY_NAME,
	get_for_of_iteration_params,
	identifier_to_jsx_identifier,
	is_bare_render_expression,
	is_component_jsx_name,
	keep_directives,
	set_loc,
	summarize_switch_case,
} from './ast-builders.js';
import { render_css_result } from '../stylesheet.js';
import {
	set_location as setLocation,
	jsx_attribute as build_jsx_attribute,
	jsx_id as build_jsx_id,
} from '../../utils/builders.js';
import * as b from '../../utils/builders.js';
import { find_first_top_level_await, find_top_level_awaits } from '../await.js';
import {
	JOIN_SCOPE_CLASS_INTERNAL_NAME,
	MERGE_SPREAD_CLASS_INTERNAL_NAME,
	prepare_stylesheet_for_render,
	is_style_element,
	rewrite_class_name_attributes,
} from '../scoping.js';
import { prepare_style_scopes, type_only_style } from './style-scopes.js';
import { source_mentions_identifier } from './source-names.js';
import {
	build_style_class_map,
	create_style_class_map_from_stylesheet,
	get_style_element_stylesheet,
} from '../style-ref.js';
import {
	is_interleaved_body as is_interleaved_body_core,
	is_capturable_jsx_child,
	capture_jsx_child as captureJsxChild,
} from '../jsx-interleave.js';
import { is_hoist_safe_jsx_node, is_static_literal } from '../jsx-hoist.js';
import { lower_server_modules_for_types } from './server-module.js';
import { get_hashbang, is_ts_suppression_directive } from '../../comment-utils.js';
import { get_directive_line, unwrap_directive_blocks } from './directive-line.js';
import { get_source_tokens } from '../../parse/source-tokens.js';
import {
	child_nodes,
	has_location,
	is_ast_node,
	is_code_block_function_body,
	is_function_node,
	is_function_or_class_node as is_function_or_class_boundary,
	is_template_directive as is_jsx_control_flow_expression,
	render_children,
} from '../../utils/ast.js';
import { is_reference } from '../../utils/is-reference.js';

export { source_mentions_identifier };
export const DYNAMIC_IMPORT_LOCAL = 'TsrxDynamic';
export const DYNAMIC_FACTORY_LOCAL = '_tsrx_dynamic';
const LEADING_INLINE_WHITESPACE = /^[ \t]+/;
// A character reference that the parser and an HTML reading of JSX text both
// decode, if they know it (a name, or a decimal or lowercase-hex number, short
// enough for the parser to read), or an `&` before no name or `#`, which both
// leave as written
const REFERENCE_OR_PLAIN_AMPERSAND =
	/&(?:[A-Za-z][A-Za-z\d]{0,7}|#\d{1,6}|#x[\da-fA-F]{1,5});|&(?![#\w])/g;

/**
 * @param {string | undefined} ch
 * @returns {boolean}
 */
function is_newline_char(ch) {
	return ch === '\n' || ch === '\r';
}

/**
 * @param {AST.Node} node
 * @param {boolean} [inside_function]
 * @param {Set<AST.Node>} [seen]
 * @returns {void}
 */
function mark_nested_function_return_jsx(node, inside_function = false, seen = new Set()) {
	if (seen.has(node)) return;
	seen.add(node);

	const now_inside = inside_function || is_function_or_class_boundary(node);

	if (
		now_inside &&
		node.type === 'ReturnStatement' &&
		(node.argument?.type === 'JSXFragment' ||
			node.argument?.type === 'JSXElement' ||
			node.argument?.type === 'JSXStyleElement')
	) {
		node.argument.metadata = { ...node.argument.metadata, native_tsrx: true };
	}

	for (const child of child_nodes(node)) {
		mark_nested_function_return_jsx(child, now_inside, seen);
	}
}

/**
 * Lower a `@{ … }` code block that appears as an element/fragment child,
 * paying only for what the block uses while keeping each block its own
 * lexical scope:
 *
 * - no setup code: the scope is unobservable, so the render output merges
 *   directly into the children list (template-only chains collapse to the
 *   innermost output, empty chains to nothing);
 * - code-only: a plain `{ … }` statement block — statements run in source
 *   order, scoped, and render nothing (the render pipeline already handles
 *   statements interleaved with JSX children);
 * - setup code + render output: kept as a `JSXCodeBlock` (with any nested
 *   chain simplified) for the context-aware lowering into a scoped IIFE
 *   (`transform_jsx_code_block` / `build_render_statements`).
 *
 * Always returns zero or one node.
 * @param {AST.JSXCodeBlock} block
 * @returns {AST.Node[]}
 */
function lower_code_block_child(block) {
	const body = block.body || [];
	const render = block.render ?? null;
	const block_loc = has_location(block) ? block : undefined;

	if (body.length === 0) {
		if (render == null) return [];
		if (render.type === 'JSXCodeBlock') return lower_code_block_child(render);
		return [render];
	}

	if (render?.type === 'JSXCodeBlock') {
		const inner = lower_code_block_child(render);
		if (inner.length === 0) {
			return [b.block(body, block_loc)];
		}
		if (inner[0].type === 'BlockStatement') {
			return [b.block([...body, inner[0]], block_loc)];
		}
		// The chain still renders — simplify the render to the lowered inner
		// node and leave the block for the context-aware lowering.
		return [{ ...block, render: inner[0] }];
	}

	if (render == null) {
		return [b.block(body, block_loc)];
	}

	return [block];
}

/**
 * Lower `@{ … }` code blocks that appear as element/fragment children (see
 * `lower_code_block_child`). This is the element-scoped equivalent of
 * `transform_function`'s body lowering — function and arrow bodies are never
 * element children, so they are untouched here.
 *
 * The input tree is never mutated: replacements land on a shallow copy of the
 * owning node (or array), so the return value must be used in place of the
 * argument. Untouched subtrees are shared by reference with the input.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {Set<AST.Node>} [seen]
 * @returns {T}
 */
function expand_child_code_blocks(node, seen = new Set()) {
	if (seen.has(node)) return node;
	seen.add(node);

	const source = /** @type {AST.TraversableAstNode} */ (node);
	let out = source;
	const set = (/** @type {string} */ key, /** @type {unknown} */ value) => {
		if (out[key] === value) return;
		if (out === source) out = { ...source };
		out[key] = value;
	};

	const children = source.children;
	if (
		Array.isArray(children) &&
		children.some((c) => is_ast_node(c) && c.type === 'JSXCodeBlock')
	) {
		set(
			'children',
			children.flatMap((child) =>
				is_ast_node(child) && child.type === 'JSXCodeBlock'
					? lower_code_block_child(child)
					: [child],
			),
		);
	}

	for (const key of Object.keys(out)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		const value = out[key];
		if (Array.isArray(value)) {
			let changed = false;
			const result = value.map((entry) => {
				if (!is_ast_node(entry)) return entry;
				const walked = expand_child_code_blocks(entry, seen);
				if (walked !== entry) changed = true;
				return walked;
			});
			if (changed) set(key, result);
		} else if (is_ast_node(value)) {
			set(key, expand_child_code_blocks(value, seen));
		}
	}

	return /** @type {T} */ (out);
}

/**
 * Wrap a render-output node in a native TSRX fragment so it flows through the
 * same single-child render path as a `<> … </>` output. This is a compiler
 * GENERATED wrapper (it wraps a control-flow directive / render output so it
 * lowers to a value) — it is marked `tsrx_generated_wrapper` so the single-child
 * collapse keeps unwrapping it, unlike an AUTHORED `<> … </>` which is kept.
 * @param {AST.Node} node
 * @returns {AST.TSRXJSXFragment}
 */
function wrap_in_native_tsrx_fragment(node) {
	const fragment = b.jsx_fragment([node]);
	fragment.metadata = {
		...(fragment.metadata || {}),
		native_tsrx: true,
		tsrx_generated_wrapper: true,
	};
	return fragment;
}

/**
 * An AUTHORED `<> … </>` fragment (not a compiler-generated wrapper, nor a TSRX
 * code-block-chain wrapper). These are kept verbatim in the output instead of
 * being unwrapped to their single child.
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXJSXFragment}
 */
function is_authored_native_fragment(node) {
	return (
		node?.type === 'JSXFragment' &&
		node.metadata?.native_tsrx === true &&
		node.metadata?.tsrx_generated_wrapper !== true
	);
}

/**
 * Slots whose value is a render child / statement, not a JavaScript value
 * expression. A control-flow directive (`@if`/`@for`/`@switch`/`@try`) is
 * legitimate render output in these positions, so it must NOT be treated as a
 * stray "control flow used as a value". Everything else is a value position:
 * an unhandled control-flow directive there is the raw-value error case
 * (a `@for` iterable, an `@if`/`@switch` test, etc.).
 * @param {AST.Node | null | undefined} parent
 * @param {string} key
 * @returns {boolean}
 */
function is_statement_or_template_slot(parent, key) {
	// JSX children, and the body of any block/program/function/loop.
	if (key === 'children' || key === 'body') return true;
	// A `@{ … }` code block's trailing output (`render`) is render position.
	if (parent?.type === 'JSXCodeBlock' && key === 'render') return true;
	// `{ @if … }` containers lower their expression through the render machinery.
	if (parent?.type === 'JSXExpressionContainer' && key === 'expression') return true;
	// Switch-case statement lists.
	if (parent?.type === 'SwitchCase' && key === 'consequent') return true;
	// An if-node branch is a statement block; its `alternate` is also where the
	// `@else if` chain (another control-flow node) legitimately lives.
	if (is_if_control_node(parent) && (key === 'consequent' || key === 'alternate')) return true;
	return false;
}

/**
 * Render-output value slots: the only expression positions a directive may be
 * the SOLE value of. A control-flow directive here collapses to its rendered
 * value (wrapped in a native fragment by `wrap_control_flow_expression_values`)
 * and a `@{ … }` code block self-lowers to an IIFE. These are established forms
 * (`const x = @switch …`, `() => @if …`, `return @if …`, `render(@for …)`),
 * distinct from combining a directive INTO an expression (an operator operand, a
 * `@for` iterable, an `@if`/`@switch` test), which is an error.
 * @param {AST.Node | null | undefined} parent
 * @param {string} key
 * @returns {boolean}
 */
function is_render_output_value_slot(parent, key) {
	switch (parent?.type) {
		case 'ArrowFunctionExpression':
			return key === 'body';
		case 'ReturnStatement':
			return key === 'argument';
		case 'ExpressionStatement':
			return key === 'expression';
		case 'VariableDeclarator':
			return key === 'init';
		case 'AssignmentExpression':
			return key === 'right';
		case 'CallExpression':
		case 'NewExpression':
			return key === 'arguments';
		default:
			return false;
	}
}

/**
 * A `<> … </>` is combined INTO a surrounding expression (an operator operand, a
 * conditional branch, an array element, a template-literal hole) — as opposed to
 * being the sole value of a render-output slot, where its single-child collapse
 * is invisible because the value is only rendered. In a combined position the
 * collapse is NOT invisible: a fragment is always a truthy element, but its
 * collapsed content may be falsy, so `<>{0}</> || 'x'` (renders `0`) must not turn
 * into `0 || 'x'` (renders `'x'`). Keep the fragment in these positions.
 * @param {AST.Node | null | undefined} parent
 * @param {AST.Node} child
 * @returns {boolean}
 */
function is_combined_expression_position(parent, child) {
	if (!parent || !is_template_value_position(parent, child)) return false;
	switch (parent.type) {
		// Sole-value render-output slots: the collapse is invisible, keep it.
		case 'VariableDeclarator':
			return parent.init !== child;
		case 'AssignmentExpression':
			return parent.right !== child;
		case 'CallExpression':
		case 'NewExpression':
			return !parent.arguments.some((argument) => argument === child);
		default:
			return true;
	}
}

/**
 * Re-wrap an already-lowered render value in a `<> … </>` fragment so a fragment
 * combined into an expression keeps its fragment identity (see
 * `is_combined_expression_position`). A value that is already a fragment is left
 * as-is; a JSX element nests directly (`<><span /></>`); any other expression
 * goes in a `{ … }` container (`<>{0}</>`).
 * @param {AST.Expression | ESTreeJSX.JSXExpressionContainer} expression
 * @param {AST.Node} source
 * @returns {AST.TSRXJSXFragment}
 */
function wrap_lowered_value_in_fragment(expression, source) {
	if (expression.type === 'JSXFragment') return expression;
	const child =
		expression.type === 'JSXElement' || expression.type === 'JSXExpressionContainer'
			? expression
			: to_jsx_expression_container(expression, source);
	const fragment = set_loc(b.jsx_fragment([child]), has_location(source) ? source : undefined);
	return keep_directives(fragment, source);
}

/**
 * Lower bare JSX control-flow directives that sit as the SOLE value of a
 * render-output slot — an expression-bodied arrow (`() => @switch (…) { … }`), a
 * `return @switch (…) { … }`, an unused expression statement, a variable
 * initializer (`const x = @switch (…) { … }`), an assignment
 * (`x = @switch (…) { … }`), or a call/`new` argument (`render(@if (…) { … })`)
 * — by wrapping them in a native TSRX fragment so they flow through the same
 * render machinery as a `<> … </>` output instead of leaking to the printer as a
 * raw `JSX…Expression`.
 *
 * A control-flow directive or `@{ … }` code block used anywhere ELSE in a value
 * position — COMBINED into an expression (`(@if …) || fallback`, an operator
 * operand, an array element, a template-literal hole, a `@for` iterable, an
 * `@if`/`@switch` test) — is likewise wrapped in a native TSRX fragment. In an
 * operand position the fragment is then KEPT (a fragment is a truthy value, so
 * `<>{…}</> || x` is preserved); in a "raw value" slot the fragment collapses to
 * its rendered value. Either way nothing leaks to the printer as a raw
 * `JSX…Expression`.
 *
 * The input tree is never mutated: every replacement lands on a shallow copy of
 * the owning node (or array), so the return value must be used in place of the
 * argument. Untouched subtrees are shared by reference with the input.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {TransformContext} transform_context
 * @param {Set<AST.Node>} [seen]
 * @returns {T}
 */
function wrap_control_flow_expression_values(node, transform_context, seen = new Set()) {
	if (seen.has(node)) return node;
	seen.add(node);

	// Dynamic tags on factory platforms must lower before control-flow
	// conversion and static hoisting run. Production output needs the scoped
	// `const TsrxDynamic_N = ...` binding declared in the scope that owns the
	// tag expression (e.g. a `@for` loop variable); type-only output needs
	// `<TsrxDynamic is={expr}>` in place before a reference-free tree (e.g.
	// `<{'div'}>`) is hoisted to a module-level static const while still
	// carrying the raw dynamic tag. Alias lowerings return a replacement
	// fragment, which is swapped into the child's position here.
	const lower_dynamic = !!transform_context?.platform?.imports?.dynamicFactory;
	/**
	 * @template {AST.Node} C
	 * @param {C} child
	 * @returns {C | AST.TSRXJSXElement | AST.TSRXJSXFragment}
	 */
	const lower_child = (child) => {
		if (!lower_dynamic || child.type !== 'JSXElement') return child;
		return lower_dynamic_jsx_element(child, transform_context) ?? child;
	};

	// A control-flow directive or `@{ … }` code block combined into an expression
	// (an operator operand, a `@for` iterable, an `@if`/`@switch` test, …) is
	// wrapped in a native TSRX fragment so it flows through the render machinery
	// instead of leaking to the printer as a raw `JSX…Expression`. In an operand
	// position the fragment is then KEPT (a fragment is a truthy value); in a
	// "raw value" slot like a `@for` iterable it collapses to its rendered value
	// (see the JSXFragment visitor and `is_combined_expression_position`).
	/**
	 * @template {AST.Node} V
	 * @param {V} value
	 * @returns {V | AST.TSRXJSXFragment}
	 */
	const wrap_directive_in_expression = (value) =>
		is_jsx_control_flow_expression(value) || value.type === 'JSXCodeBlock'
			? wrap_in_native_tsrx_fragment(value)
			: value;

	// Wrap a bare control-flow directive that is the sole value of a render-output
	// slot in a native TSRX fragment, collapsing to its rendered value. (A `@{ … }`
	// code block in the same slots already self-lowers to an IIFE, so it is left
	// as-is.) These render-output slots are the only value positions a directive is
	// allowed in; see `is_render_output_value_slot`.
	/**
	 * @template {AST.Node} V
	 * @param {V} value
	 * @returns {V | AST.TSRXJSXFragment}
	 */
	const wrap_value = (value) =>
		is_jsx_control_flow_expression(value) ? wrap_in_native_tsrx_fragment(value) : value;

	// All replacements land on `out`, a shallow copy made on first write; the
	// input node's fields are never reassigned.
	const source = /** @type {AST.TraversableAstNode} */ (node);
	let out = source;
	const set = (/** @type {string} */ key, /** @type {unknown} */ value) => {
		if (out[key] === value) return;
		if (out === source) out = { ...source };
		out[key] = value;
	};

	if (
		node.type === 'ArrowFunctionExpression' &&
		node.body?.type !== 'BlockStatement' &&
		is_jsx_control_flow_expression(node.body)
	) {
		set('body', wrap_in_native_tsrx_fragment(node.body));
	} else if (node.type === 'ReturnStatement' && is_jsx_control_flow_expression(node.argument)) {
		set('argument', wrap_in_native_tsrx_fragment(node.argument));
	} else if (
		node.type === 'ExpressionStatement' &&
		is_jsx_control_flow_expression(node.expression)
	) {
		set('expression', wrap_in_native_tsrx_fragment(node.expression));
	} else if (node.type === 'VariableDeclarator' && is_jsx_control_flow_expression(node.init)) {
		set('init', wrap_in_native_tsrx_fragment(node.init));
	} else if (node.type === 'AssignmentExpression' && is_jsx_control_flow_expression(node.right)) {
		set('right', wrap_in_native_tsrx_fragment(node.right));
	} else if (
		(node.type === 'CallExpression' || node.type === 'NewExpression') &&
		Array.isArray(node.arguments)
	) {
		const args = node.arguments;
		const wrapped = args.map(wrap_value);
		if (wrapped.some((argument, i) => argument !== args[i])) {
			set('arguments', wrapped);
		}
	}

	for (const key of Object.keys(out)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		// A directive is allowed as a render child/statement, and as the sole value
		// of a render-output slot (handled above for control flow; `@{ … }` blocks
		// self-lower). Everywhere else it is combined into an expression — wrap it.
		const allowed_slot =
			is_statement_or_template_slot(node, key) || is_render_output_value_slot(node, key);
		const value = out[key];
		if (Array.isArray(value)) {
			let changed = false;
			const result = value.map((entry) => {
				if (!is_ast_node(entry)) return entry;
				/** @type {AST.Node} */
				let next = lower_child(entry);
				if (!allowed_slot) next = wrap_directive_in_expression(next);
				next = wrap_control_flow_expression_values(next, transform_context, seen);
				if (next !== entry) changed = true;
				return next;
			});
			if (changed) set(key, result);
		} else if (is_ast_node(value)) {
			/** @type {AST.Node} */
			let next = lower_child(value);
			if (!allowed_slot) next = wrap_directive_in_expression(next);
			set(key, wrap_control_flow_expression_values(next, transform_context, seen));
		}
	}

	return /** @type {T} */ (out);
}

/**
 * Build a `transform()` function for a specific JSX platform (React, Preact,
 * Solid). Given a `JsxPlatform` descriptor, returns a transform that lowers
 * native TSRX template nodes into a plain TSX module for that platform.
 *
 * Any `<style>` element declared inside a TSRX fragment is collected, rendered
 * via `@tsrx/core`'s stylesheet renderer, and returned alongside the JS output
 * so a downstream plugin can inject it. The compiler also augments every
 * non-style JSX element in that fragment with the stylesheet's hash class so scoped
 * selectors match correctly.
 *
 * @param {JsxPlatform} platform
 * @returns {(ast: AST.Program, source: string, filename?: string, options?: JsxTransformOptions) => JsxTransformResult}
 */
export function createJsxTransform(platform) {
	/**
	 * @param {AST.Program} ast
	 * @param {string} source
	 * @param {string} [filename]
	 * @param {JsxTransformOptions} [options]
	 * @returns {JsxTransformResult}
	 */
	function transform(ast, source, filename, options) {
		const parsed = ast;
		/** @type {Map<number, boolean> | undefined} */
		let hoistable_tags;
		const effective_platform =
			options?.runtimeImports === 'direct' && platform.directRuntimeImports
				? {
						...platform,
						imports: {
							...platform.imports,
							...platform.directRuntimeImports,
						},
					}
				: platform;
		const suspense_source = options?.suspenseSource ?? effective_platform.imports.suspense;
		const collect = !!(options?.collect || options?.loose);
		/** @type {AST.CSS.StyleSheet[]} */
		const stylesheets = [];
		/** @type {AST.Statement[]} */
		const type_only_style_anchors = [];

		/** @type {TransformContext} */
		const transform_context = {
			platform: effective_platform,
			local_statement_component_index: 0,
			needs_error_boundary: false,
			needs_try_body: false,
			try_site_index: 0,
			needs_suspense: false,
			needs_merge_refs: false,
			needs_merge_spread_class: false,
			needs_join_scope_class: false,
			needs_normalize_spread_props: false,
			needs_normalize_spread_props_for_ref_attr: false,
			needs_spread_ref_bags: false,
			needs_fragment: false,
			needs_dynamic_element: false,
			needs_dynamic_factory: false,
			needs_for_of_iterable: false,
			needs_for_of_iterable_async: false,
			needs_show: false,
			needs_for: false,
			needs_switch: false,
			needs_match: false,
			needs_errored: false,
			needs_loading: false,
			needs_for_items: false,
			needs_for_keyed_rows: false,
			needs_for_memo: false,
			needs_define_vapor_component: false,
			needs_vapor_for: false,
			needs_vapor_computed: false,
			stylesheets,
			type_only_style_anchors,
			helper_state: null,
			static_names: new Set(),
			available_bindings: new Map(),
			rejected_awaits: new Set(),
			hoistable_tags: () => (hoistable_tags ??= collect_hoistable_tags(ast, parsed)),
			filename: filename ?? null,
			source,
			collect,
			errors: collect ? options?.errors : undefined,
			comments: options?.comments,
			typeOnly: !!options?.typeOnly,
			strict: !!options?.strict,
			uses_server_directive: has_use_server_directive(ast),
			// Opt-in navigation origins (see stamp_directive_origin). OFF by
			// default, and the editor pipeline never asks for it: with the flag
			// clear the emitted code, the source map and therefore every Volar
			// mapping are byte-identical to before.
			inspect: !!options?.inspect,
			// Platforms can seed their own tracking state (e.g. solid's
			// needs_show / needs_for flags) via `hooks.initialState`.
			...(platform.hooks?.initialState?.() ?? {}),
		};

		validate_directive_declarations(ast, transform_context);
		validate_directive_jumps(ast, transform_context);

		// Opt-in server-module dialect (`module <name> { … }` plus its boundary
		// `import … from '<specifier>'`): lower to plain checkable TS before any
		// other pass sees the program. TYPE-ONLY output only — the runtime/build
		// emit never reaches this branch, because the platform's own compiler
		// owns the dialect's real codegen (isolation validation, RPC stubs).
		// Copy-on-write: a program without a server block passes through as the
		// same object.
		// The copy-on-write passes below hand back a new program object.
		const source_ast = ast;
		if (transform_context.typeOnly && platform.serverModule) {
			ast = lower_server_modules_for_types(ast, [platform.serverModule].flat());
		}

		// Before style scopes stamp it, an authored `className` becomes `class`
		// on a runtime that reads only `class`. The type-only print renames it
		// too, so it type-checks against the target's `class`, and maps the
		// generated `class` back to the authored `className`.
		if (platform.jsx.rewriteClassNameAttr) {
			ast = rewrite_class_name_attributes(ast, transform_context.typeOnly);
		}

		/** @type {Set<number>} */
		const covered_lines = new Set();
		if (transform_context.typeOnly) {
			for (const comment of transform_context.comments ?? []) {
				if (is_ts_suppression_directive(comment)) {
					covered_lines.add(get_directive_line(comment, source));
				}
			}
			if (covered_lines.size > 0) ast = unwrap_directive_blocks(ast);
		}

		if (transform_context.typeOnly && platform.componentTypes) {
			ast = add_component_types(
				ast,
				platform.componentTypes,
				options?.moduleId ?? (filename ?? '').replace(/^.*[\\/]/, ''),
				covered_lines,
			);
		}

		// Style scopes: which `<style>` blocks scope which template, CSS emission
		// order, and the classes every element carries. Runs once, before any
		// lowering, so order is an invariant of source structure (see
		// style-scopes.js). Copy-on-write like the passes below.
		ast = prepare_style_scopes(ast, transform_context);

		// Both passes are copy-on-write over arbitrary property values, so they
		// hand back the same shape they were given.
		ast = /** @type {AST.Program} */ (expand_child_code_blocks(ast));
		ast = /** @type {AST.Program} */ (wrap_control_flow_expression_values(ast, transform_context));

		// Walked as `AST.Node` rather than `AST.Program`: zimmerframe keys its
		// visitor map off the node type it is given, and only the `Node` union
		// admits a visitor per node type.
		const transformed = walk(/** @type {AST.Node} */ (ast), transform_context, {
			_(node, { next, path }) {
				set_node_path_metadata(node, path);
				return next();
			},

			JSXFragment(node, { next, path, state, visit }) {
				if (!node.metadata?.native_tsrx) {
					return next() ?? node;
				}

				const parent = path.at(-1);
				if (
					parent &&
					is_function_node(parent) &&
					parent.metadata?.native_tsrx &&
					parent.body === node
				) {
					return visit(create_native_tsrx_render_block(node, state), state);
				}

				const target = /** @type {AST.TSRXJSXElement | AST.TSRXJSXFragment} */ (next() ?? node);
				// An EMPTY fragment that is the sole expression of a `{ … }` container in a
				// JSX child slot (`<b>{<></>}</b>`) must stay `<></>`: the container already
				// supplies the `{}` wrapper, so lowering it to a bare `null` (the default
				// expression-position behavior) drops the source fragment. This matches how
				// the same fragment is preserved in an attribute value (`a={<></>}`).
				// Non-empty fragments keep their existing lowering.
				const immediate_parent = path[path.length - 1];
				const is_empty_container_child =
					immediate_parent?.type === 'JSXExpressionContainer' &&
					in_jsx_child_context(path.slice(0, -1)) &&
					!render_children(target).some((child) => child.type !== 'EmptyStatement');
				const in_jsx_child = in_jsx_child_context(path) || is_empty_container_child;
				let expression = tsrx_node_to_jsx_expression(target, state, in_jsx_child);
				// Keep a fragment's `<> … </>` identity in expression position when it is
				// either AUTHORED (the author wrote `<>{1}</>`, so it must not unwrap to a
				// bare `1`) or combined into a surrounding expression (collapsing `<>{0}</>`
				// to `0` would flip `<>{0}</> || 'x'` from rendering `0` to `'x'` — a
				// fragment is always truthy). A compiler-generated wrapper (around a
				// control-flow directive) is NOT authored, so it still collapses.
				if (
					!in_jsx_child &&
					(is_authored_native_fragment(node) ||
						is_combined_expression_position(path[path.length - 1], node))
				) {
					expression = wrap_lowered_value_in_fragment(expression, node);
				}
				expression = keep_directives(expression, node);
				for (const statement of take_style_ref_statements(target)) {
					add_jsx_setup_declaration(expression, statement);
				}
				return wrap_jsx_setup_declarations(expression, in_jsx_child);
			},

			JSXElement(node, { next, path, state, visit }) {
				const lowered = lower_dynamic_jsx_element(node, state);
				if (lowered) {
					// Alias lowerings replace the element with a fragment; factory
					// platforms normally lower in the pre-walk pass, so this only
					// covers elements introduced after it.
					return visit(lowered, state);
				}

				if (!node.metadata?.native_tsrx) {
					// JSX the parser reads as plain JSX (an element in a dynamic tag
					// name, `<{…}>`), but the JSXOpeningElement visitor still lowers
					// its host ref/spread to a setup declaration. Wrap it here: left
					// for the nearest native ancestor, it would be declared outside
					// any callback between the two, where the callback's parameters
					// are not in scope.
					return wrap_jsx_setup_declarations(
						/** @type {AST.Expression} */ (next() ?? node),
						in_jsx_child_context(path),
					);
				}

				// Capture raw children BEFORE the walker transforms them so platform
				// hooks can inspect the original JSX child shape.
				const raw_children = render_children(node).map((child) => ({ ...child }));
				const inner = /** @type {AST.TSRXJSXElement} */ (next() ?? node);
				const in_jsx_child = in_jsx_child_context(path);
				const hook = platform.hooks?.transformElement;
				const produced = keep_directives(
					hook
						? hook(inner, state, raw_children)
						: to_jsx_element(inner, state, raw_children, in_jsx_child),
					node,
				);
				// A host element carrying `ref` plus a spread lowers to a generated
				// `let X = __normalize_spread_props_for_ref_attr(…)` that rides on the
				// element's metadata for a later pass to hoist. Only the render-block
				// statement builder and the native-directive path hoist it, so an
				// element in plain-JS expression position — a ternary arm, a concise
				// arrow body, a declarator init, a callback body, an attribute value, an
				// array element — reaches neither: the declaration is dropped while the
				// rewritten attributes still reference the name, so the runtime output
				// throws a ReferenceError and the type-only print carries an undefined
				// identifier (TS2304). Wrap it in the same IIFE the native-directive path
				// already uses.
				return produced.type !== 'JSXSpreadChild' && produced.type !== 'JSXText'
					? wrap_jsx_setup_declarations(produced, in_jsx_child)
					: produced;
			},

			JSXExpressionContainer(node, { next, state }) {
				const result = /** @type {ESTreeJSX.JSXExpressionContainer} */ (next() ?? node);
				const expression = result.expression;
				// `@if`/`@for`/`@switch`/`@try` used as an expression value (e.g. an
				// attribute value `content={@if (…) { … }}` or a `{ … }` child) leaks a
				// JSX*Expression node straight to the printer. Lower it with the same
				// control-flow machinery used for render children and unwrap the value.
				if (
					is_if_control_node(expression) ||
					is_switch_control_node(expression) ||
					is_try_control_node(expression) ||
					expression?.type === 'JSXForExpression'
				) {
					const lowered = to_jsx_child(expression, state);
					return {
						...result,
						expression:
							lowered.type === 'JSXExpressionContainer'
								? lowered.expression
								: /** @type {AST.Expression} */ (lowered),
					};
				}
				return result;
			},

			JSXStyleElement(node, { path, state }) {
				if (is_style_expression_position(path)) {
					const stylesheet = get_style_element_stylesheet(node);
					// The scope pre-pass renders assigned blocks at their declaration
					// position; a block it did not reach (generated after it ran) is
					// rendered here, at the end of the emission order.
					if (stylesheet && !node.metadata.tsrx_style_prepared) {
						node.metadata.tsrx_style_prepared = true;
						analyze_css(stylesheet);
						state.stylesheets.push(prepare_stylesheet_for_render(stylesheet, 'theme'));
					}
					return create_style_expression_value(node, stylesheet, state);
				}
				// A scoped block never reaches the output: the pre-pass strips it.
				// What is left is the type-only stand-in (kept for editor mappings)
				// or a block outside any scope, which is already reported.
				const stand_in = state.typeOnly ? type_only_style(node) : node;
				const element = b.jsx_element(
					/** @type {ESTreeJSX.JSXElement} */ ({ ...stand_in, type: 'JSXElement', children: [] }),
					stand_in.openingElement?.attributes ?? [],
					[],
				);
				// A stand-in in a statement slot (a `<style>` sibling of the output
				// node) prints as an expression statement; two in a row would parse as
				// adjacent JSX (TS2657), so each is its own `void` expression.
				const parent = path.at(-1);
				const in_statement_slot =
					parent?.type === 'JSXCodeBlock' ||
					parent?.type === 'BlockStatement' ||
					parent?.type === 'SwitchCase' ||
					parent?.type === 'Program' ||
					parent?.type === 'ExpressionStatement';
				return state.typeOnly && in_statement_slot ? b.unary('void', element) : element;
			},

			JSXCodeBlock: transform_jsx_code_block,

			BlockStatement: transform_block_statement,
			ReturnStatement: transform_return_statement,
			TryStatement: transform_plain_try_statement,

			FunctionDeclaration: transform_function,
			FunctionExpression: transform_function,
			ArrowFunctionExpression: transform_function,
			TSModuleBlock: visit_local_helper_scope,

			JSXOpeningElement(node, { next }) {
				const visited = /** @type {ESTreeJSX.TSRXJSXOpeningElement} */ (next() || node);
				if (visited.metadata?.native_tsrx_pretransformed) {
					return visited;
				}
				const is_component = is_component_like_jsx_name(visited.name);
				const lowered = b.jsx_opening_element(
					visited.name,
					merge_duplicate_refs(
						normalize_host_ref_spreads(visited.attributes || [], !is_component, transform_context),
						transform_context,
					),
					visited.selfClosing,
					visited.typeArguments,
					has_location(visited) ? visited : undefined,
				);
				if (visited.innerComments) lowered.innerComments = visited.innerComments;
				// `normalize_host_ref_spreads` is NOT idempotent: run twice it reads the
				// `ref={[authored, __spread_props1.ref]}` array it just produced as an
				// AUTHORED ref and lowers again, emitting a second helper binding and a
				// nested ref array. The attribute list cannot answer "already lowered"
				// on its own — `merge_duplicate_refs` rebuilds the merged `ref` without
				// the `synthetic_ref` marker — so record it on the element instead.
				lowered.metadata = {
					...(lowered.metadata || {}),
					host_ref_spread_lowered: true,
				};
				return lowered;
			},
		});

		let transformed_program = /** @type {AST.Program} */ (transformed);
		// The walk returns the input program unchanged when no visitor replaced
		// anything beneath it. The post-passes below (style anchors, helper
		// expansion, import injection) write into the program's `body`, so
		// detach from the caller's AST first; a changed program is already a
		// fresh walk-owned node with a fresh `body` array.
		if (transformed_program === ast) {
			transformed_program = { ...transformed_program, body: [...transformed_program.body] };
		}
		if (type_only_style_anchors.length > 0) {
			insert_after_directives(transformed_program, type_only_style_anchors);
		}
		let expanded = expand_component_helpers(transformed_program);
		if (transform_context.has_local_helpers) {
			expanded = expand_local_component_helpers(expanded);
		}

		// Lower any `@{ … }` code blocks left in generated helper bodies, so every
		// `@{ … }` block / `@`-directive has been lowered to its final closure /
		// block shape before printing. Only then are all generated closures known,
		// so the ones an authored `await` or `yield` landed in are made async or
		// generators last. Imports come after, because that can swap which
		// iterable helper is used.
		const final_program = contain_reported_jumps_without_target(
			suspend_generated_closures(
				lower_remaining_jsx_code_blocks(expanded, transform_context),
				transform_context,
			),
			transform_context,
		);
		report_deferred_template_yields(final_program, transform_context);
		report_deferred_template_awaits(final_program, transform_context);
		inject_dynamic_import(final_program, transform_context);
		if (platform.hooks?.injectImports) {
			platform.hooks.injectImports(final_program, transform_context, suspense_source);
		} else {
			inject_try_imports(final_program, transform_context, effective_platform, suspense_source);
		}
		// Last, because a platform's `injectImports` can still rewrite bodies.
		const printed_program = end_expression_statements(final_program, transform_context);

		const result = print(
			printed_program,
			// typeOnly output is real TS input: re-emit preserved leading comments
			// (@jsxImportSource / @ts-nocheck / triple-slash references) so TS
			// semantics survive the comment-stripping print.
			tsx_with_ts_locations(
				transform_context.typeOnly,
				transform_context.typeOnly ? transform_context.comments : undefined,
				get_hashbang(source),
				source,
			),
			{
				sourceMapSource: filename,
				sourceMapContent: source,
				// The editor output maps the keywords and punctuation esrap writes
				// to their source tokens; build prints stay sparse.
				tokens: transform_context.typeOnly ? get_source_tokens(source_ast, source) : undefined,
			},
		);

		const { css, cssHash } = render_css_result(stylesheets);

		if (transform_context.typeOnly) {
			const directives = transform_context.comments?.filter(is_ts_suppression_directive);
			printed_program.metadata = { ...printed_program.metadata, directives };
		}
		return { ast: printed_program, code: result.code, map: result.map, css, cssHash };
	}

	return transform;
}

/**
 * Lower a single parser-native dynamic tag (`<{expr}>`) into the target runtime
 * `<Dynamic is={expr}>` helper shape while the existing JSXElement walker is
 * already visiting it. The dynamic name container travels by reference through
 * element rebuilds, so checking it covers rebuilt elements too; once lowered,
 * the name is a plain `JSXIdentifier` and the element is skipped on re-visits.
 *
 * The parsed element is never mutated: every lowering builds a fresh
 * replacement node (an element, or a fragment for the alias lowering) that
 * the caller must put in the original element's position.
 *
 * @param {AST.TSRXJSXElement} node
 * @param {TransformContext} transform_context
 * @returns {AST.TSRXJSXElement | AST.TSRXJSXFragment | undefined}
 */
function lower_dynamic_jsx_element(node, transform_context) {
	const dynamic_name = node.openingElement?.name;
	if (dynamic_name?.type !== 'JSXExpressionContainer' || dynamic_name.isDynamic !== true) return;

	// Type-only output always uses the `<TsrxDynamic is={expr}>` component
	// shape; production output prefers the platform's runtime factory when one
	// is configured (e.g. Solid's `dynamic`).
	const factory = transform_context.typeOnly
		? undefined
		: transform_context.platform.imports.dynamicFactory;
	if (!factory && !transform_context.platform.imports.dynamic) return;

	const dynamic_expression = dynamic_name.expression;
	if (!dynamic_expression) return;
	const generated_expression = clone_ast_node(dynamic_expression);
	const closing_name = node.closingElement?.name;
	if (closing_name?.type === 'JSXExpressionContainer' && closing_name.expression) {
		// One generated expression stands in for both tags; record the closing
		// tag's positions so editor features keep working on `</{expr}>`.
		add_extra_source_mappings_from_matching_expression(
			generated_expression,
			clone_ast_node(closing_name.expression),
		);
	}

	/**
	 * Rebuild the element as an ordinary component reference named `name_id`,
	 * carrying the original attributes (after any `extra_attributes`) and
	 * children over by reference.
	 *
	 * @param {ESTreeJSX.JSXIdentifier} name_id
	 * @param {ESTreeJSX.JSXAttribute[]} [extra_attributes]
	 * @returns {AST.TSRXJSXElement}
	 */
	const rebuild_element = (name_id, extra_attributes = []) => {
		const closing = node.closingElement;
		const element = b.jsx_element_fresh(
			b.jsx_opening_element(
				name_id,
				[...extra_attributes, ...(node.openingElement.attributes || [])],
				node.openingElement.selfClosing,
				// Type arguments here are an error (TSRX2033): on `TsrxDynamic` they
				// would type the tag, not its props.
				undefined,
				has_location(node.openingElement) ? node.openingElement : undefined,
			),
			closing
				? b.jsx_closing_element(b.jsx_id(name_id.name), has_location(closing) ? closing : undefined)
				: null,
			node.children,
			has_location(node) ? node : undefined,
		);
		element.metadata = { ...(node.metadata || {}), path: [] };
		// A tag recovered as unclosed gets the closing tag the type-only output
		// adds for one (#978).
		if (node.unclosed) element.unclosed = true;
		return element;
	};

	/**
	 * Scoped-CSS passes treat lowered dynamic tags like the imported `Dynamic`
	 * helper: type selectors survive pruning and the scope hash lands on the
	 * element's class.
	 *
	 * @param {AST.TSRXJSXElement} element
	 * @returns {AST.TSRXJSXElement}
	 */
	const mark_dynamic_element = (element) => {
		element.metadata.dynamicElement = true;
		return element;
	};

	if (factory) {
		// Bind the tag expression to a scoped component const and reference it
		// like an ordinary component.
		const local = create_dynamic_alias_name(transform_context);
		const local_id = b.jsx_id(local);
		transform_context.needs_dynamic_factory = true;

		if (factory.renderBlock) {
			// An alias inside a reactive render block (Vue): the const
			// is a plain snapshot and Vapor never re-runs setup, so the whole
			// element is rebuilt in a native fragment whose expression-container
			// child holds
			// `(() => { const TsrxDynamic_1 = expr; return <TsrxDynamic_1 ...>; })()`
			// — vue-jsx-vapor compiles expression children into `createNodes(...)`
			// render blocks, which re-run the IIFE when the tag expression
			// changes. The container is marked so downstream lone-child
			// collapsing keeps it in expression-child position instead of
			// unwrapping to a bare call. With a `name` and `source`, the factory
			// takes the tag's value and returns the tag to render:
			// `const TsrxDynamic_1 = _tsrx_dynamic(expr);`.
			const element = mark_dynamic_element(rebuild_element(local_id));
			const wrapper = b.arrow(
				[],
				b.block(
					[
						b.const(
							b.id(local),
							factory.name && factory.source
								? b.call(b.id(dynamic_factory_local(transform_context)), generated_expression)
								: generated_expression,
						),
						b.return(element),
					],
					has_location(node) ? node : undefined,
				),
			);
			// Lets scoped-CSS collection descend into this generated closure;
			// user function boundaries are otherwise skipped.
			wrapper.metadata = {
				...(wrapper.metadata || { path: [] }),
				tsrx_dynamic_wrapper: true,
			};
			const container = to_jsx_expression_container(b.call(wrapper), element);
			container.metadata = {
				...(container.metadata || { path: [] }),
				tsrx_reactive_block: true,
			};

			return set_loc(wrap_in_native_tsrx_fragment(container), node);
		}

		// Statement placement: `const TsrxDynamic_1 = ...;` next to the
		// template. With a factory, the thunk keeps the tag reactive (Solid:
		// `_tsrx_dynamic(() => expr)`); without one, the plain alias is
		// re-evaluated by the host's render cycle (React/Preact re-run the
		// component body). The declaration rides on the name node's metadata:
		// element rebuilds clone names with a shared metadata reference, so
		// setup extraction still finds it afterwards.
		add_jsx_setup_declaration(
			local_id,
			b.const(
				b.id(local),
				factory.name
					? b.call(
							b.id(dynamic_factory_local(transform_context)),
							b.arrow([], generated_expression),
						)
					: generated_expression,
			),
		);
		return mark_dynamic_element(rebuild_element(local_id));
	}

	transform_context.needs_dynamic_element = true;
	const name_loc = has_location(dynamic_name) ? dynamic_name : undefined;
	return mark_dynamic_element(
		rebuild_element(b.jsx_id(DYNAMIC_IMPORT_LOCAL), [
			b.jsx_attribute(
				b.jsx_id('is'),
				b.jsx_expression_container(generated_expression, name_loc),
				false,
				name_loc,
			),
		]),
	);
}

/**
 * The local name a platform's dynamic-tag factory is imported as:
 * `_tsrx_dynamic`, or the platform's `local`, made unique against the
 * source's own names, so an authored binding of that name doesn't take its
 * place.
 *
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function dynamic_factory_local(transform_context) {
	const local = transform_context.platform.imports.dynamicFactory?.local;
	if (!local) return DYNAMIC_FACTORY_LOCAL;
	if (!transform_context.dynamic_factory_local) {
		let name = local;
		for (let index = 1; source_mentions_identifier(transform_context.source, name); index += 1) {
			name = `${local}_${index}`;
		}
		transform_context.dynamic_factory_local = name;
	}
	return transform_context.dynamic_factory_local;
}

/**
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function inject_dynamic_import(program, transform_context) {
	const factory = transform_context.platform.imports.dynamicFactory;
	if (transform_context.needs_dynamic_factory && factory?.name && factory.source) {
		insert_after_directives(program, [
			b.import_declaration(
				[b.import_specifier(factory.name, dynamic_factory_local(transform_context))],
				factory.source,
			),
		]);
	}
	const source = transform_context.platform.imports.dynamic;
	if (!transform_context.needs_dynamic_element || !source) return;
	insert_after_directives(program, [
		b.import_declaration([b.import_specifier('Dynamic', DYNAMIC_IMPORT_LOCAL)], source),
	]);
}

/**
 * Insert generated top-level statements ahead of the module's own code but
 * after its directive prologue. A statement above `'use client'` (or any
 * other directive) turns the directive into a plain expression.
 *
 * @param {AST.Program} program
 * @param {AST.Program['body']} statements
 * @returns {void}
 */
export function insert_after_directives(program, statements) {
	let index = 0;
	while (index < program.body.length && is_directive_statement(program.body[index])) {
		index += 1;
	}
	program.body.splice(index, 0, ...statements);
}

/**
 * @param {AST.Program['body'][number]} statement
 * @returns {boolean}
 */
export function is_directive_statement(statement) {
	return (
		statement.type === 'ExpressionStatement' &&
		statement.expression.type === 'Literal' &&
		typeof statement.expression.value === 'string'
	);
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function build_component_statements(body_nodes, transform_context) {
	return build_render_statements(body_nodes, false, transform_context);
}

/**
 * Statements for one `@{ … }` scope level: the setup statements followed by
 * the lowered chain continuation. A nested level that declares anything is
 * kept in a nested plain `{ … }` block, so a whole chain shares a single
 * closure while still scoping each level; the generated `return` exits that
 * closure.
 * @param {AST.JSXCodeBlock} block
 * @param {TransformContext} transform_context
 * @returns {{ statements: AST.Statement[], has_render: boolean }}
 */
function code_block_scope_statements(block, transform_context) {
	const statements = code_block_setup_statements(block);
	const render = block.render ?? null;

	if (render == null) {
		return { statements, has_render: false };
	}

	if (render.type === 'JSXCodeBlock') {
		const inner = code_block_scope_statements(render, transform_context);
		if (inner.statements.length > 0) {
			if ((render.body || []).length > 0) {
				statements.push(b.block(inner.statements, has_location(render) ? render : undefined));
			} else {
				statements.push(...inner.statements);
			}
		}
		return { statements, has_render: inner.has_render };
	}

	return {
		statements: [...statements, ...build_render_statements([render], true, transform_context)],
		has_render: true,
	};
}

/**
 * Lower a `@{ … }` code block that appears in a component/IIFE statement
 * stream, keeping each block its own lexical scope:
 *
 * - no setup code: the scope is unobservable, so the render output (if any)
 *   merges directly into the stream;
 * - code-only: a plain `{ … }` statement block;
 * - setup code + render output: a scoped IIFE expression child whose value is
 *   the render output, with nested chains folded into the one closure.
 *
 * Always returns zero or one node.
 * @param {AST.JSXCodeBlock} block
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function lower_code_block_stream_node(block, transform_context) {
	const body = block.body || [];
	const render = block.render ?? null;

	if (body.length === 0) {
		if (render == null) return [];
		if (render.type === 'JSXCodeBlock') {
			return lower_code_block_stream_node(render, transform_context);
		}
		return [render];
	}

	const { statements, has_render } = code_block_scope_statements(block, transform_context);
	const block_loc = has_location(block) ? block : undefined;

	if (!has_render) {
		return [b.block(statements, block_loc)];
	}

	const iife = keep_directives(b.call(b.arrow([], b.block(statements, block_loc))), block);
	return [to_jsx_expression_container(iife, block)];
}

/**
 * The setup statements of a `@{ … }` code block. A code block renders one node;
 * in loose mode the parser reports a second output node and keeps the earlier
 * one among the setup statements. A control-flow directive there would reach the
 * printer unlowered, so it becomes an unused expression statement, which lowers
 * like any directive in that slot and keeps the editor checking its body (#197).
 * @param {AST.JSXCodeBlock} block
 * @returns {AST.Statement[]}
 */
function code_block_setup_statements(block) {
	return (block.body || []).map((statement) =>
		is_jsx_control_flow_expression(statement)
			? b.stmt(/** @type {AST.Expression} */ (wrap_in_native_tsrx_fragment(statement)))
			: statement,
	);
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {boolean} return_null_when_empty
 * @param {TransformContext} transform_context
 * @param {AST.Node | null} [source_authored_fragment] When the render output is an AUTHORED
 *   `<> … </>` (`is_authored_native_fragment`), the built return value is re-wrapped
 *   in a fragment so the author's fragment is kept verbatim (not collapsed to its
 *   single child), matching value positions. A generated wrapper passes nothing.
 * @returns {AST.Statement[]}
 */
function build_render_statements(
	body_nodes,
	return_null_when_empty,
	transform_context,
	source_authored_fragment = null,
) {
	body_nodes = body_nodes.flatMap((node) =>
		node?.type === 'JSXCodeBlock' ? lower_code_block_stream_node(node, transform_context) : [node],
	);

	// When a caller (e.g. a directive branch / loop / switch-case body) passes the
	// authored `<> … </>` as the trailing body node rather than a pre-unwrapped child
	// list, detect it here so its wrapper is kept too. A generated wrapper carries
	// `tsrx_generated_wrapper`, so it is excluded and still collapses.
	if (!source_authored_fragment) {
		const last_body_node = body_nodes[body_nodes.length - 1];
		if (is_authored_native_fragment(last_body_node)) {
			source_authored_fragment = last_body_node;
		}
	}

	/** @type {AST.Statement[]} */
	const statements = [];
	/** @type {ESTreeJSX.JSXRenderChild[]} */
	const render_nodes = [];
	let has_terminal_return = false;

	// Create a new bindings map so inner-scope bindings from
	// collect_statement_bindings don't leak to the caller's scope.
	const saved_bindings = transform_context.available_bindings;
	transform_context.available_bindings = new Map(saved_bindings);

	// When non-JSX statements are interleaved with JSX children, we must
	// preserve source order so each JSX expression sees the variable state
	// at its textual position. Otherwise statements would all run before
	// any JSX is constructed, and every JSX child would observe the final
	// state of mutable variables.
	const interleaved = is_interleaved_body(body_nodes);
	let capture_index = 0;
	// When this pass hoists a JSX child into `const _tsrx_child_N = …`, that
	// NAME is the one anchorable token of the whole expression: a `@if` whose
	// branch has setup code lowers to `cond ? (() => { … })() : …`, and neither
	// the ternary (it starts where its test does) nor an IIFE arm (it starts on
	// a paren) yields a map segment of its own. `stamp_directive_origin`
	// confirms the authored spelling, so a hoist of anything else is untouched.
	/** @type {(id: AST.Identifier, init: AST.Expression) => AST.Identifier} */
	const anchor_capture_name = (id, init) =>
		stamp_directive_origin(id, init, '@if', transform_context);

	for (const child of body_nodes) {
		if (child?.type === 'ReturnStatement' && child.argument != null) {
			statements.push(child);
			has_terminal_return = true;
			continue;
		}

		if (is_render_child_node(child)) {
			const jsx = to_jsx_child(child, transform_context);
			statements.push(...extract_jsx_setup_declarations(jsx));
			if (interleaved && is_capturable_jsx_child(jsx)) {
				const { declaration, reference } = captureJsxChild(
					jsx,
					capture_index++,
					anchor_capture_name,
				);
				statements.push(declaration);
				render_nodes.push(reference);
			} else {
				render_nodes.push(jsx);
			}
		} else if (is_bare_render_expression(child)) {
			render_nodes.push(to_jsx_expression_container(child, child));
		} else {
			mark_nested_function_return_jsx(child);
			// Anything left after the render-child cases is ordinary setup code.
			statements.push(/** @type {AST.Statement} */ (child));
			collect_statement_bindings(child, transform_context.available_bindings);
		}
	}

	if (!interleaved) {
		hoist_static_render_nodes(render_nodes, transform_context);
	}

	let return_arg = build_return_expression(render_nodes, false, transform_context.typeOnly);
	// Keep an authored `<> … </>` render output verbatim instead of collapsing it:
	// an empty `<></>` stays `<></>` (not `null`), and a single child stays wrapped
	// (not its bare value). The `!== 'JSXFragment'` guard avoids double-wrapping a
	// multi-child / nested result already returned as a fragment — matching the value
	// seam. A generated wrapper is not authored, so it still collapses.
	if (is_authored_native_fragment(source_authored_fragment)) {
		if (return_arg === null) {
			return_arg = set_loc(
				b.jsx_fragment([]),
				has_location(source_authored_fragment) ? source_authored_fragment : undefined,
			);
		} else if (return_arg.type !== 'JSXFragment') {
			return_arg = wrap_lowered_value_in_fragment(return_arg, source_authored_fragment);
		} else {
			return_arg = keep_directives(return_arg, source_authored_fragment);
		}
	}
	if (return_arg || (return_null_when_empty && !has_terminal_return)) {
		statements.push(b.return(return_arg || b.literal(null)));
	}

	transform_context.available_bindings = saved_bindings;
	return statements;
}

/**
 * @param {AST.Node[]} body_nodes
 * @returns {boolean}
 */
function is_interleaved_body(body_nodes) {
	return is_interleaved_body_core(body_nodes, is_render_child_node);
}

/**
 * @param {AST.Identifier[]} bindings
 * @param {Set<string>} [mapped_bindings]
 * @returns {AST.ObjectPattern}
 */
function create_helper_props_pattern(bindings, mapped_bindings = new Set()) {
	return b.object_pattern(
		bindings.map((binding) =>
			create_helper_props_property(binding, mapped_bindings.has(binding.name)),
		),
	);
}

/**
 * @param {AST.Identifier} binding
 * @param {boolean} [map_binding]
 * @returns {AST.AssignmentProperty}
 */
function create_helper_props_property(binding, map_binding = false) {
	const key = map_binding ? clone_identifier(binding) : create_generated_identifier(binding.name);
	const value = map_binding ? clone_identifier(binding) : create_generated_identifier(binding.name);

	return /** @type {AST.AssignmentProperty} */ (b.prop('init', key, value, false, true));
}

/**
 * @param {AST.Identifier} helper_id
 * @param {AST.Identifier[]} bindings
 * @param {AST.Node | AST.NodeWithLocation | null | undefined} source_node
 * @param {{
 * 	mapWrapper?: boolean,
 * 	mapBindingNames?: boolean,
 * 	mapBindingValues?: boolean,
 * }} [mapping]
 * @returns {AST.TSRXJSXElement}
 */
function create_helper_component_element(helper_id, bindings, source_node, mapping = {}) {
	const { mapWrapper = true, mapBindingNames = true, mapBindingValues = true } = mapping;
	const attributes = bindings.map((binding) =>
		b.jsx_attribute(
			identifier_to_jsx_identifier(
				mapBindingNames ? clone_identifier(binding) : create_generated_identifier(binding.name),
			),
			to_jsx_expression_container(
				mapBindingValues ? clone_identifier(binding) : create_generated_identifier(binding.name),
				binding,
			),
		),
	);

	const opening_element = b.jsx_opening_element(
		identifier_to_jsx_identifier(clone_identifier(helper_id)),
		attributes,
		true,
	);
	const element = b.jsx_element_fresh(
		mapWrapper ? set_loc(opening_element, source_node) : opening_element,
	);

	return mapWrapper ? set_loc(element, source_node) : element;
}

/**
 * @param {JsxHelperState} helper_state
 * @param {string} suffix
 * @returns {string}
 */
function create_helper_name(helper_state, suffix) {
	helper_state.next_id += 1;
	return `${helper_state.base_name}__${suffix}${helper_state.next_id}`;
}

/**
 * @param {string} base_name
 * @param {boolean} [local] whether the component is inside another function
 *   or a namespace
 * @param {AST.Function} [component] a local component whose helpers can be
 *   declared beside it (see `has_statement_list_beside`)
 * @returns {JsxHelperState}
 */
function create_helper_state(base_name, local = false, component) {
	return {
		base_name,
		next_id: 0,
		helpers: [],
		statics: [],
		local,
		...(component ? { component } : null),
	};
}

/**
 * Whether a node sits in a statement list of its own enclosing function with
 * nothing in between that owns a scope or a statement position, so a
 * declaration put ahead of the statement that holds it sees every binding the
 * node sees outside its own scope. A component in an expression-bodied arrow,
 * in the body of a `for`, `while` or `if` without braces, in a labeled
 * statement, in a class outside a static block, or in a `switch` case's test
 * has none.
 *
 * @param {AST.Node} node
 * @param {AST.Node[]} path the node's ancestors, which can end with the node itself
 * @returns {boolean}
 */
function has_statement_list_beside(node, path) {
	// The path can end with the node, or with the node it was copied from.
	const last = path.at(-1);
	const ends_with_node = last === node || (last?.type === node.type && last?.start === node.start);
	let child = ends_with_node ? /** @type {AST.Node} */ (last) : node;
	for (let index = path.length - (ends_with_node ? 2 : 1); index >= 0; index -= 1) {
		const ancestor = path[index];
		if (ancestor.type === 'SwitchCase') {
			return ancestor.consequent.includes(/** @type {AST.Statement} */ (child));
		}
		if (is_statement_list_owner(ancestor, 'body')) return true;
		if (is_function_node(ancestor) || HOIST_BARRIER_TYPES.has(ancestor.type)) return false;
		child = ancestor;
	}
	return false;
}

/**
 * Nodes a helper can't be moved out of: statements whose parts aren't
 * statement lists of the enclosing function, and classes, whose private names
 * and own name are bound only inside them.
 */
const HOIST_BARRIER_TYPES = new Set([
	'IfStatement',
	'ForStatement',
	'ForInStatement',
	'ForOfStatement',
	'WhileStatement',
	'DoWhileStatement',
	'LabeledStatement',
	'WithStatement',
	'CatchClause',
	'ClassDeclaration',
	'ClassExpression',
	'ClassBody',
]);

/**
 * @param {JsxHelperState} helper_state
 * @returns {{ generated_helpers: AST.Statement[], generated_statics: AST.Statement[] } | { generated_local_helpers: AST.Statement[] } | null}
 */
function create_generated_helper_metadata(helper_state) {
	if (helper_state.local) {
		// Read back by `expand_local_component_helpers`, which puts them beside
		// the component instead of at module level.
		return helper_state.helpers.length > 0
			? { generated_local_helpers: helper_state.helpers }
			: null;
	}
	if (helper_state.helpers.length === 0 && helper_state.statics.length === 0) {
		return null;
	}
	return {
		generated_helpers: helper_state.helpers,
		generated_statics: helper_state.statics,
	};
}

/**
 * @param {FunctionMetaData | undefined} metadata
 * @returns {FunctionMetaData}
 */
function strip_function_transform_metadata(metadata) {
	const { native_tsrx, ...next_metadata } = metadata ?? { path: [] };
	return next_metadata;
}

/**
 * A plain `try` (not `@try`) with a `pending` block, or a reset parameter after
 * its `catch` parameter. The parser reads both for `@tsrx/ripple`, which
 * compiles them; these targets have no meaning for them, and the printed `try`
 * would leave them out (#1303). Each is TypeScript's error for it: at `pending`,
 * TS1472, and at the `,` before the reset parameter, TS1005. A collecting
 * compile goes on with the `pending` block's code first in the `finally`
 * block, so it is still in the output, where the editor checks and maps it.
 * @param {AST.TryStatement} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function transform_plain_try_statement(node, { next, state }) {
	const reset_param = node.handler?.resetParam;
	if (is_template_try_node(node) || (!node.pending && !reset_param)) return next() ?? node;
	if (node.pending) {
		error(
			TS_ERRORS.CATCH_OR_FINALLY_EXPECTED,
			state.filename,
			node.pendingKeyword ?? node.pending,
			state.errors,
			state.comments,
		);
	}
	if (reset_param && node.handler?.param) {
		error(
			TS_ERRORS.TOKEN_EXPECTED(')'),
			state.filename,
			comma_after(state.source, /** @type {number} */ (node.handler.param.end)),
			state.errors,
			state.comments,
		);
	}
	const visited = /** @type {AST.TryStatement} */ (next() ?? node);
	const pending = visited.pending;
	if (!pending) return visited;
	return {
		...visited,
		pending: null,
		pendingKeyword: null,
		finalizer: visited.finalizer
			? { ...visited.finalizer, body: [pending, ...visited.finalizer.body] }
			: pending,
	};
}

/**
 * The span of the first `,` in `source` from `start`, past any comments.
 * @param {string} source
 * @param {number} start
 * @returns {AST.NodeWithLocation}
 */
function comma_after(source, start) {
	let comma = start;
	while (comma < source.length && source[comma] !== ',') {
		/** @type {number} */
		let end;
		if (source.startsWith('/*', comma)) {
			end = source.indexOf('*/', comma + 2);
			end = end === -1 ? -1 : end + 2;
		} else if (source.startsWith('//', comma)) {
			// A line comment ends at any line terminator.
			end = source.slice(comma).search(/[\n\r\u2028\u2029]/);
			end = end === -1 ? -1 : comma + end;
		} else {
			end = comma + 1;
		}
		comma = end === -1 ? source.length : end;
	}
	/** @param {number} offset */
	const position = (offset) => {
		const lines = source.slice(0, offset).split(/\r\n?|\n|\u2028|\u2029/);
		return { line: lines.length, column: /** @type {string} */ (lines.at(-1)).length };
	};
	return {
		start: comma,
		end: comma + 1,
		loc: { start: position(comma), end: position(comma + 1) },
	};
}

/**
 * @param {AST.BlockStatement} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function transform_block_statement(node, { next, visit, state, path }) {
	if (node.metadata?.native_return_block) {
		return next() ?? node;
	}

	if (
		get_active_native_tsrx_function(path)?.metadata?.native_tsrx_body &&
		!is_in_directive_body(path)
	) {
		const block = create_native_tsrx_statement_list_block(node, state);
		if (block) {
			return visit(block, state);
		}
	}

	return next() ?? node;
}

/**
 * @param {AST.ReturnStatement} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function transform_return_statement(node, { next, visit, state, path }) {
	const active_native_tsrx_function = get_active_native_tsrx_function(path);
	if (
		active_native_tsrx_function &&
		is_native_tsrx_node(node.argument) &&
		!is_reported_template_return(node) &&
		!is_in_directive_body(path)
	) {
		if (!active_native_tsrx_function.metadata?.native_tsrx_body) {
			const statements = mark_native_pretransformed_jsx(
				create_native_tsrx_return_statements(node, state),
			);
			if (statements.length === 1) {
				return visit(statements[0], state);
			}
			const block = b.block(statements, has_location(node.argument) ? node.argument : undefined);
			block.metadata = {
				...(block.metadata || {}),
				native_return_block: true,
			};
			return visit(block, state);
		}
		return visit(create_native_tsrx_render_block(node.argument, state), state);
	}

	return next() ?? node;
}

/**
 * @param {AST.JSXCodeBlock} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function transform_jsx_code_block(node, { state, path, visit }) {
	const body_nodes = get_jsx_code_block_body_nodes(node, state);
	const parent = path.at(-1);
	// Keep an authored `<> … </>` trailing render output verbatim (a generated
	// control-flow wrapper carries `tsrx_generated_wrapper`, so it stays null).
	const render_authored_fragment = is_authored_native_fragment(node.render) ? node.render : null;
	const node_loc = has_location(node) ? node : undefined;

	if (parent && is_function_or_class_boundary(parent) && parent.body === node) {
		const block = b.block(
			mark_native_pretransformed_jsx(
				build_render_statements(body_nodes, true, state, render_authored_fragment),
			),
			node_loc,
		);
		block.metadata = {
			...(block.metadata || {}),
			native_return_block: true,
		};
		return block;
	}

	const expression = keep_directives(
		b.call(
			b.arrow(
				[],
				b.block(
					mark_native_pretransformed_jsx(
						build_render_statements(body_nodes, true, state, render_authored_fragment),
					),
					node_loc,
				),
			),
		),
		node,
	);

	// Setup statements were carried over verbatim, so re-visit the lowered
	// scope: TSRX-only nodes they contain (style elements, nested `@{ … }`
	// blocks) still need their own lowering before printing.
	const result = in_jsx_child_context(path)
		? to_jsx_expression_container(expression, node)
		: expression;
	return visit(result, state);
}

/**
 * @param {AST.Node[]} path
 * @returns {AST.Function | AST.ClassDeclaration | AST.ClassExpression | null}
 */
function get_active_native_tsrx_function(path) {
	for (let i = path.length - 1; i >= 0; i -= 1) {
		const node = path[i];
		if (is_function_or_class_boundary(node)) {
			return node.metadata?.native_tsrx ? node : null;
		}
	}
	return null;
}

/**
 * Whether a `return` is already reported as a template return: by the parser
 * (`invalid_tsrx_template_return`, TSRX2001 in an `@try` body or a nested
 * block) or by the directive jump check (`invalid_directive_jump`, such as one
 * in a loop there or in an `@empty` body).
 * @param {AST.ReturnStatement} node
 * @returns {boolean}
 */
function is_reported_template_return(node) {
	return !!(node.metadata?.invalid_tsrx_template_return || node.metadata?.invalid_directive_jump);
}

/**
 * Whether a node with these ancestors is in an `@if`, `@for`, `@switch` or
 * `@try` body, outside a function there, where a `return` is the template
 * return error that body's check reports. A directive used as a value is
 * lowered after its children are visited, so a `return` there is left as
 * written for that check, with its location and the marks the checks leave
 * on it, not rebuilt as a component's native return.
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
function is_in_directive_body(path) {
	for (let i = path.length - 1; i >= 0; i -= 1) {
		if (is_function_or_class_boundary(path[i])) return false;
		if (is_jsx_control_flow_expression(path[i])) return true;
	}
	return false;
}

/**
 * @param {AST.Function} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function transform_function(node, context) {
	// Lower a `@{ … }` function body (JSXCodeBlock) to an ordinary block: the
	// setup statements followed by `return <render>` when the block produces a
	// render output. The parser already marks the render JSX as native_tsrx, so
	// from here it flows through the existing native-component machinery exactly
	// like the older fenced `{ return <> … </> }` shape.
	const has_jsx_code_block_body = node.body?.type === 'JSXCodeBlock';
	const lowered = lower_jsx_code_block_function_body(node);
	if (lowered !== node) {
		// The lowering produced a COPY; carry the native-body fact through the
		// sanctioned metadata channel and re-dispatch so the walker transforms
		// the lowered tree (terminates: the copy's body is a BlockStatement).
		lowered.metadata = { ...(lowered.metadata || {}), native_tsrx_body: true };
		return context.visit(lowered);
	}

	if (
		has_jsx_code_block_body ||
		node.metadata?.native_tsrx_function ||
		node.metadata?.native_tsrx_body ||
		function_has_native_tsrx_return(node)
	) {
		return transform_native_tsrx_function(node, context, {
			nativeBody:
				has_jsx_code_block_body ||
				!!node.metadata?.native_tsrx_function ||
				!!node.metadata?.native_tsrx_body,
		});
	}

	return visit_local_helper_scope(node, context);
}

/**
 * Visits a plain function or a namespace body, where a component keeps its
 * statics and helper components in place (see
 * `transform_native_tsrx_function`). In a namespace body a name can read an
 * export of any declaration of the namespace, which module level can't see.
 *
 * @param {AST.Node} node
 * @param {JsxVisitorContext} context
 * @returns {AST.Node}
 */
function visit_local_helper_scope(node, context) {
	const saved = context.state.in_local_helper_scope;
	context.state.in_local_helper_scope = true;
	const result = context.next();
	context.state.in_local_helper_scope = saved;
	return result ?? node;
}

/**
 * Lower a `@{ … }` body (JSXCodeBlock) to an ordinary block on a COPY built
 * with the AST builders — the source function node is never mutated. Returns
 * the input node unchanged when there is nothing to lower.
 * @template {AST.Function} T
 * @param {T} node
 * @returns {T}
 */
function lower_jsx_code_block_function_body(node) {
	if (node.body?.type !== 'JSXCodeBlock') return node;

	const code_block = node.body;
	const statements = code_block_setup_statements(code_block);
	if (code_block.render != null) {
		let render = code_block.render;
		if (!is_native_tsrx_node(render)) {
			// A control-flow output (@if/@for/@switch/@try) isn't itself a native
			// template node, so `return @if (…) { … }` wouldn't be recognized as a
			// component render output. Wrap it in a native fragment so it flows
			// through the same children-rendering path as a `<> … </>` render.
			const fragment = b.jsx_fragment([render]);
			fragment.metadata = {
				...fragment.metadata,
				native_tsrx: true,
				tsrx_generated_wrapper: true,
			};
			render = fragment;
		}
		statements.push(
			b.return(render, has_location(code_block.render) ? code_block.render : undefined),
		);
	}
	return {
		...node,
		body: b.block(statements, has_location(code_block) ? code_block : undefined),
		...(node.type === 'ArrowFunctionExpression' ? { expression: false } : null),
	};
}

/**
 * @param {AST.Function} node
 * @param {JsxVisitorContext} context
 * @param {{ nativeBody?: boolean }} [options]
 * @returns {AST.Node}
 */
function transform_native_tsrx_function(node, { next, state, path }, { nativeBody = false } = {}) {
	// Statics and helper components reach module level through the top-level
	// statement that holds the component, and `expand_component_helpers` finds
	// them only through nodes that are not functions. A component inside
	// another function or a namespace gets a local helper state, which keeps
	// them in place.
	const helper_state =
		state.helper_state ||
		create_helper_state(
			get_function_helper_base_name(node),
			!!state.in_local_helper_scope,
			state.in_local_helper_scope && has_statement_list_beside(node, path) ? node : undefined,
		);
	const saved_helper_state = state.helper_state;
	const saved_bindings = state.available_bindings;

	state.helper_state = helper_state;
	node.metadata = {
		...(node.metadata || {}),
		native_tsrx: true,
		...(nativeBody ? { native_tsrx_body: true } : {}),
	};
	state.available_bindings = merge_binding_maps(
		saved_bindings,
		collect_function_scope_bindings(node),
	);

	validate_native_await(node, state);

	const inner = /** @type {AST.Function} */ (next() ?? node);
	if (
		inner !== node &&
		node.type === 'ArrowFunctionExpression' &&
		is_native_tsrx_node(node.body) &&
		inner.type === 'ArrowFunctionExpression' &&
		inner.body?.type === 'BlockStatement'
	) {
		inner.expression = false;
	}

	state.helper_state = saved_helper_state;
	state.available_bindings = saved_bindings;

	const result =
		!saved_helper_state && !helper_state.local && helper_state.statics.length > 0
			? fold_static_fragments(inner, helper_state)
			: inner;
	if (!saved_helper_state) rename_colliding_statics(result, helper_state, state);
	result.metadata = {
		...strip_function_transform_metadata(result.metadata),
		native_tsrx_function: true,
		...(nativeBody ? { native_tsrx_body: true } : {}),
		...(!saved_helper_state ? create_generated_helper_metadata(helper_state) || {} : {}),
	};

	return result;
}

/**
 * Gives each static that a function leaves at module level, once
 * `fold_static_fragments` has folded them, a name that no earlier function's
 * static has, and keeps its names from the later ones. Functions with the
 * same name, or none, number their statics after the same base name, so two
 * could both have `TSRXTemplate__static1`. Only a static whose name an
 * earlier one has is renamed, with its references, after the function's
 * other generated names, so a module whose names didn't collide keeps them.
 *
 * @param {AST.Function} fn the function's lowered output
 * @param {JsxHelperState} helper_state
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function rename_colliding_statics(fn, helper_state, transform_context) {
	const { source, static_names } = transform_context;
	/** @type {Map<AST.Statement, string>} */
	const renamed = new Map();
	for (const statement of helper_state.statics) {
		const id = /** @type {AST.Identifier} */ (
			/** @type {AST.VariableDeclaration} */ (statement).declarations[0].id
		);
		if (static_names.has(id.name)) {
			/** @type {string} */
			let name;
			do {
				name = create_helper_name(helper_state, 'static');
			} while (source_mentions_identifier(source, name) || static_names.has(name));
			id.name = name;
			renamed.set(statement, name);
		}
		static_names.add(id.name);
	}
	if (renamed.size === 0) return;
	/** @param {AST.Node} node */
	const rename = (node) => {
		const statement = node.type === 'Identifier' ? node.metadata?.static_declaration : undefined;
		const name = statement && renamed.get(statement);
		if (name) /** @type {AST.Identifier} */ (node).name = name;
		return node;
	};
	map_ast_nodes(fn, rename);
	for (const helper of helper_state.helpers) map_ast_nodes(helper, rename);
	for (const statement of helper_state.statics) map_ast_nodes(statement, rename);
}

/**
 * Hoists, as one static, each fragment in a component's lowered output that
 * holds a static and otherwise only text, literals, and fragments of these,
 * instead of building it around its statics on every render (#1352). It reads
 * the output as the walk printed it, so the static prints each text as the
 * fragment in place did, and it takes in only elements that are already in a
 * static, so each element is built when it was before and keeps the identity
 * it had. The new static replaces the statics it takes in, with the name and
 * place of the first of them. It knows a static's reference by the
 * declaration it points to (see `static_reference`), not by its name, and
 * takes in only a static with one reference. A keyed `@for` row is a keyed
 * element by now, so it stays in place.
 *
 * @template {AST.Function} T
 * @param {T} fn
 * @param {JsxHelperState} helper_state
 * @returns {T}
 */
function fold_static_fragments(fn, helper_state) {
	/** @param {AST.Statement} statement */
	const declarator = (statement) =>
		/** @type {AST.VariableDeclaration} */ (statement).declarations[0];
	/** The component's statics, with how many references each has */
	/** @type {Map<AST.Statement, number>} */
	const references = new Map(helper_state.statics.map((statement) => [statement, 0]));
	/** @param {AST.Node} node */
	const count = (node) => {
		const statement = node.type === 'Identifier' ? node.metadata?.static_declaration : undefined;
		const counted = statement && references.get(statement);
		if (statement && counted !== undefined) references.set(statement, counted + 1);
		return node;
	};
	map_ast_nodes(fn, count);
	for (const helper of helper_state.helpers) map_ast_nodes(helper, count);

	let order = helper_state.statics;
	// Fragments that hold no static but only text, literals and fragments of
	// these, which a fragment around them takes in
	/** @type {WeakSet<AST.Node>} */
	const static_fragments = new WeakSet();

	/**
	 * @param {AST.Node} child
	 * @returns {AST.Statement | undefined}
	 */
	const static_of = (child) => {
		if (child.type !== 'JSXExpressionContainer' || child.expression.type !== 'Identifier') {
			return undefined;
		}
		const statement = child.expression.metadata?.static_declaration;
		return statement && references.get(statement) === 1 ? statement : undefined;
	};

	/**
	 * @param {AST.Node} child
	 * @returns {boolean}
	 */
	const is_static_child = (child) => {
		switch (child.type) {
			case 'JSXText':
				return true;
			case 'JSXExpressionContainer':
				return (
					!!static_of(child) ||
					(child.expression.type === 'Literal' && is_static_literal(child.expression))
				);
			case 'JSXFragment':
				return static_fragments.has(child);
			default:
				return false;
		}
	};

	/**
	 * @param {AST.TSRXJSXFragment} fragment
	 * @returns {AST.Node}
	 */
	const fold_fragment = (fragment) => {
		if (!fragment.children.every(is_static_child)) return fragment;
		/** @type {AST.Statement[]} */
		const taken = [];
		const children = fragment.children.map((child) => {
			const statement = static_of(child);
			if (!statement) return child;
			taken.push(statement);
			const value = /** @type {AST.Expression} */ (declarator(statement).init);
			// A static that took an element's place takes it again; one that took
			// the value of a container in the source goes back into the container
			return has_location(child) ? { ...child, expression: value } : value;
		});
		if (taken.length === 0) {
			static_fragments.add(fragment);
			return fragment;
		}
		const first = /** @type {AST.Statement} */ (
			order.find((statement) => taken.includes(statement))
		);
		const id = create_generated_identifier(
			/** @type {AST.Identifier} */ (declarator(first).id).name,
		);
		const statement = b.const(id, /** @type {AST.Expression} */ ({ ...fragment, children }));
		order = order.flatMap((static_) =>
			static_ === first ? [statement] : taken.includes(static_) ? [] : [static_],
		);
		for (const static_ of taken) references.delete(static_);
		references.set(statement, 1);
		return static_reference(id, statement);
	};

	const folded = map_ast_nodes(fn, (node) =>
		node.type === 'JSXFragment' ? fold_fragment(node) : node,
	);
	if (order === helper_state.statics) return fn;
	helper_state.statics = order;
	return folded;
}

/**
 * A reference to the static that `statement` declares as `id`, which
 * `fold_static_fragments` knows by the declaration it points to.
 *
 * @param {AST.Identifier} id
 * @param {AST.Statement} statement
 * @returns {AST.Identifier}
 */
function static_reference(id, statement) {
	const reference = clone_identifier(id);
	reference.metadata = { ...reference.metadata, static_declaration: statement };
	return reference;
}

/**
 * `node` with `map` applied to each node in it, children first, copying each
 * node on the way to a changed one instead of changing it. An identifier that
 * takes the place of a JSX child or an attribute value goes in a container.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {(node: AST.Node) => AST.Node} map
 * @returns {T}
 */
function map_ast_nodes(node, map) {
	/** @type {AST.TraversableAstNode} */
	let out = /** @type {AST.TraversableAstNode} */ (node);
	for (const key of Object.keys(node)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		const value = /** @type {AST.TraversableAstNode} */ (node)[key];
		/** @type {unknown} */
		let next = value;
		if (Array.isArray(value)) {
			const mapped = value.map((child) => {
				if (!is_ast_node(child)) return child;
				const result = map_ast_nodes(child, map);
				return key === 'children' && result !== child && result.type === 'Identifier'
					? to_jsx_expression_container(result, child)
					: result;
			});
			if (mapped.some((child, index) => child !== value[index])) next = mapped;
		} else if (is_ast_node(value)) {
			const result = map_ast_nodes(value, map);
			next =
				node.type === 'JSXAttribute' && result !== value && result.type === 'Identifier'
					? to_jsx_expression_container(result, value)
					: result;
		}
		if (next !== value) {
			if (out === node) out = { ...out };
			out[key] = next;
		}
	}
	return /** @type {T} */ (map(out));
}

/**
 * @param {AST.Function} node
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function validate_native_await(node, transform_context) {
	const awaits = find_native_awaits(node);
	if (!awaits.length) {
		return;
	}

	const { validation } = transform_context.platform;
	const validator = transform_context.platform.hooks?.validateComponentAwait;
	if (validator) {
		const uses_server_directive =
			validation.scanUseServerDirectiveForAwaitWithCustomValidator !== false &&
			transform_context.uses_server_directive;
		for (const await_node of awaits) {
			const reported = transform_context.errors?.length ?? 0;
			validator(
				await_node,
				node,
				transform_context,
				uses_server_directive,
				transform_context.source || '',
			);
			// The shared checks for an `await` the output can't hold skip one the
			// target has reported, so each `await` is reported once.
			if ((transform_context.errors?.length ?? 0) > reported) {
				transform_context.rejected_awaits.add(/** @type {number} */ (await_node.start));
			}
		}
		return;
	}

	if (validation.requireUseServerForAwait && !transform_context.uses_server_directive) {
		error(
			TSRX_ERRORS.TOP_LEVEL_AWAIT_USE_SERVER,
			transform_context.filename,
			awaits[0],
			transform_context.errors,
			transform_context.comments,
		);
	}
}

/**
 * Whether the module's directive prologue holds `"use server"`. The parser
 * marks only the leading string statements as directives, so a string after
 * another statement, or a parenthesized one, doesn't count.
 *
 * @param {AST.Program} program
 * @returns {boolean}
 */
function has_use_server_directive(program) {
	return program.body.some(
		(statement) =>
			statement.type === 'ExpressionStatement' &&
			'directive' in statement &&
			statement.directive === 'use server',
	);
}

/**
 * The `await`s of a component outside nested functions, in source order. Any of
 * them makes the component async, so this walks the whole body, statement
 * headers and the output's attributes included.
 *
 * @param {AST.Function} node
 * @returns {AST.TSRXAwaitNode[]}
 */
function find_native_awaits(node) {
	if (node.body?.type !== 'BlockStatement' && !node_contains_native_tsrx_template(node.body)) {
		return [];
	}
	// The walk visits an element's children before its attributes. Strict mode
	// throws at the first `await` reported, so report them in source order.
	return find_top_level_awaits(node.body).sort(
		(a, b) => /** @type {number} */ (a.start) - /** @type {number} */ (b.start),
	);
}

/**
 * @param {AST.Function} node
 * @returns {string}
 */
function get_function_helper_base_name(node) {
	return get_function_like_name(node) || 'TSRXTemplate';
}

/**
 * @param {AST.Function} node
 * @returns {string | null}
 */
function get_function_like_name(node) {
	if (node.type !== 'ArrowFunctionExpression' && node.id?.type === 'Identifier') {
		return node.id.name;
	}

	const parent = node.metadata?.path?.at(-1);
	if (!parent) return null;

	if (parent.type === 'VariableDeclarator' && parent.init === node) {
		return get_static_binding_name(parent.id);
	}

	if (parent.type === 'Property' && parent.value === node) {
		return get_static_property_name(parent.key);
	}

	if (parent.type === 'MethodDefinition' && parent.value === node) {
		return get_static_property_name(parent.key);
	}

	if (parent.type === 'AssignmentExpression' && parent.right === node) {
		return get_static_binding_name(parent.left);
	}

	return null;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {string | null}
 */
function get_static_binding_name(node) {
	if (node?.type === 'Identifier') {
		return node.name;
	}
	if (node?.type === 'MemberExpression' && !node.computed) {
		return get_static_property_name(node.property);
	}
	return null;
}

/**
 * @param {AST.Node | null | undefined} key
 * @returns {string | null}
 */
function get_static_property_name(key) {
	if (key?.type === 'Identifier') {
		return key.name;
	}
	if (key?.type === 'Literal' && typeof key.value === 'string') {
		return key.value;
	}
	return null;
}

/**
 * @param {AST.Function} node
 * @returns {Map<string, AST.Identifier>}
 */
function collect_function_scope_bindings(node) {
	const bindings = collect_param_bindings(node.params || []);
	if (node.body?.type === 'BlockStatement') {
		for (const statement of node.body.body || []) {
			if (statement.type === 'ReturnStatement' && is_native_tsrx_node(statement.argument)) {
				for (const child of get_tsrx_render_children(statement.argument)) {
					collect_statement_bindings(child, bindings);
				}
			} else {
				collect_statement_bindings(statement, bindings);
			}
		}
	}
	return bindings;
}

/**
 * @param {Map<string, AST.Identifier>} outer
 * @param {Map<string, AST.Identifier>} inner
 * @returns {Map<string, AST.Identifier>}
 */
function merge_binding_maps(outer, inner) {
	const merged = new Map(outer);
	for (const [name, binding] of inner) {
		merged.set(name, binding);
	}
	return merged;
}

/**
 * @param {AST.Function | null | undefined} node
 * @returns {boolean}
 */
function function_has_native_tsrx_return(node) {
	if (!node) return false;

	if (node.body?.type === 'JSXCodeBlock') {
		return true;
	}

	if (node.type === 'ArrowFunctionExpression' && node.body?.type !== 'BlockStatement') {
		return node_contains_native_tsrx_template(node.body);
	}

	const body = node.body?.type === 'BlockStatement' ? node.body.body : [];
	return statements_contain_native_tsrx_return(body);
}

/**
 * @param {AST.Node[]} statements
 * @returns {boolean}
 */
function statements_contain_native_tsrx_return(statements) {
	return statements.some((statement) => statement_contains_native_tsrx_return(statement));
}

/**
 * @param {AST.Node | null | undefined} statement
 * @returns {boolean}
 */
function statement_contains_native_tsrx_return(statement) {
	if (!statement) return false;

	if (statement.type === 'ReturnStatement') {
		return node_contains_native_tsrx_template(statement.argument);
	}

	if (is_function_or_class_boundary(statement)) {
		return false;
	}

	if (statement.type === 'BlockStatement') {
		return statements_contain_native_tsrx_return(statement.body || []);
	}

	if (is_if_control_node(statement)) {
		return (
			statement_contains_native_tsrx_return(statement.consequent) ||
			statement_contains_native_tsrx_return(statement.alternate)
		);
	}

	if (is_switch_control_node(statement)) {
		return (statement.cases || []).some((c) =>
			statements_contain_native_tsrx_return(c.consequent || []),
		);
	}

	if (is_try_control_node(statement)) {
		return (
			statement_contains_native_tsrx_return(statement.block) ||
			statement_contains_native_tsrx_return(statement.pending) ||
			statement_contains_native_tsrx_return(statement.handler?.body) ||
			statement_contains_native_tsrx_return(statement.finalizer)
		);
	}

	for (const child of child_nodes(statement)) {
		if (statement_contains_native_tsrx_return(child)) {
			return true;
		}
	}

	return false;
}

/**
 * @param {AST.Node | AST.Node[] | null | undefined} node
 * @returns {boolean}
 */
function node_contains_native_tsrx_template(node) {
	if (!node) return false;

	if (Array.isArray(node)) {
		return node.some((child) => node_contains_native_tsrx_template(child));
	}

	if (is_native_tsrx_node(node)) return true;

	if (is_function_or_class_boundary(node)) {
		return false;
	}

	for (const child of child_nodes(node)) {
		if (node_contains_native_tsrx_template(child)) {
			return true;
		}
	}

	return false;
}

/**
 * The object an assigned block evaluates to: `$class` (applied themes'
 * classes, then the own hash) followed by one entry per exposed class. A
 * body-less `<style apply={…} />` exposes `$class` only.
 *
 * @param {AST.JSXStyleElement} node
 * @param {AST.CSS.StyleSheet | null} stylesheet
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function create_style_expression_value(node, stylesheet, transform_context) {
	const options = { applied: node.metadata.tsrx_style_class_parts ?? [] };
	const class_map = stylesheet
		? create_style_class_map_from_stylesheet(stylesheet, options)
		: build_style_class_map(new Map(), null, options);
	if (!transform_context.typeOnly) {
		return class_map;
	}

	add_type_only_style_anchor(node, transform_context);
	return class_map;
}

/**
 * @param {AST.JSXStyleElement} node
 * @param {TransformContext} transform_context
 */
function add_type_only_style_anchor(node, transform_context) {
	const style_anchor = b.jsx_element(clone_ast_node(type_only_style(node), true), [], []);
	disable_style_anchor_verification(style_anchor);

	const anchor_id = create_generated_identifier(create_style_anchor_name(transform_context));
	transform_context.type_only_style_anchors.push(
		b.const(anchor_id, style_anchor),
		b.stmt(clone_identifier(anchor_id)),
	);
}

/**
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function create_style_anchor_name(transform_context) {
	/** @type {string} */
	let name;
	do {
		transform_context.local_statement_component_index += 1;
		name = `_tsrx_style_anchor_${transform_context.local_statement_component_index}`;
	} while (source_mentions_identifier(transform_context.source, name));
	return name;
}

/**
 * The name of the `const` a dynamic tag's expression is bound to
 * (`TsrxDynamic_1`). Like the other generated names, it skips any name the
 * source uses, so it can't redeclare or shadow one the author wrote.
 *
 * @param {TransformContext} transform_context
 * @returns {string}
 */
export function create_dynamic_alias_name(transform_context) {
	/** @type {string} */
	let name;
	do {
		transform_context.local_statement_component_index += 1;
		name = `${DYNAMIC_IMPORT_LOCAL}_${transform_context.local_statement_component_index}`;
	} while (source_mentions_identifier(transform_context.source, name));
	return name;
}

/**
 * @param {AST.TSRXJSXElement} element
 */
function disable_style_anchor_verification(element) {
	if (element.openingElement?.name) {
		element.openingElement.name.metadata = {
			...(element.openingElement.name.metadata || {}),
			disable_verification: true,
		};
	}
	if (element.closingElement?.name) {
		element.closingElement.name.metadata = {
			...(element.closingElement.name.metadata || {}),
			disable_verification: true,
		};
	}
}

/**
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
function is_style_expression_position(path) {
	const parent = path.at(-1);
	return !(
		is_native_tsrx_node(parent) ||
		parent?.type === 'BlockStatement' ||
		parent?.type === 'Program' ||
		parent?.type === 'SwitchCase'
	);
}

/**
 * @param {AST.NativeTSRXNode} fragment
 * @param {TransformContext} transform_context
 * @returns {AST.BlockStatement}
 */
function create_native_tsrx_render_block(fragment, transform_context) {
	const block = b.block(
		mark_native_pretransformed_jsx(
			create_native_tsrx_render_statements(fragment, transform_context),
		),
		has_location(fragment) ? fragment : undefined,
	);
	block.metadata = {
		...(block.metadata || {}),
		native_return_block: true,
	};
	return block;
}

/**
 * @param {AST.BlockStatement} block
 * @param {TransformContext} transform_context
 * @returns {AST.BlockStatement | null}
 */
function create_native_tsrx_statement_list_block(block, transform_context) {
	const source_body = block.body || [];
	const body = expand_native_tsrx_return_statement_list(source_body, transform_context);

	if (body === source_body) {
		return null;
	}

	const next_block = b.block(
		mark_native_pretransformed_jsx(body),
		has_location(block) ? block : undefined,
	);
	next_block.metadata = {
		...(next_block.metadata || {}),
		native_return_block: true,
	};
	return next_block;
}

/**
 * @param {AST.NativeTSRXNode} fragment
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function create_native_tsrx_render_statements(fragment, transform_context) {
	const render_nodes =
		fragment.type === 'JSXFragment' ? get_tsrx_render_children(fragment) : [fragment];
	return [
		...take_style_ref_statements(fragment),
		...build_render_statements(render_nodes, true, transform_context, fragment),
	];
}

/**
 * The statements an authored `return` of `statement.argument`, render output,
 * lowers to (see `create_native_tsrx_render_statements`). When that is a
 * `return` alone, it keeps the authored statement's location, so the editor's
 * code maps its keyword and its `;` as for any other authored `return`, and
 * TypeScript's errors at it, such as TS7027 for unreachable code, map back
 * (#1324).
 *
 * @param {AST.ReturnStatement} statement
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function create_native_tsrx_return_statements(statement, transform_context) {
	const statements = create_native_tsrx_render_statements(
		/** @type {AST.NativeTSRXNode} */ (statement.argument),
		transform_context,
	);
	const [only] = statements;
	if (statements.length === 1 && only.type === 'ReturnStatement' && !has_location(only)) {
		set_loc(only, statement);
	}
	return statements;
}

/**
 * Style `ref` setup statements the scope pre-pass left on a scope rooted at
 * a native fragment/element (see style-scopes.js), consumed once: the same
 * fragment can reach both the return-statement lowering and the fragment
 * visitor.
 *
 * @param {AST.Node} fragment
 * @returns {AST.Statement[]}
 */
function take_style_ref_statements(fragment) {
	const statements = fragment.metadata?.tsrx_style_ref_statements;
	if (!statements) return [];
	delete fragment.metadata.tsrx_style_ref_statements;
	return statements;
}

/**
 * @param {AST.Statement[]} statements
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function expand_native_tsrx_return_statement_list(statements, transform_context) {
	let changed = false;
	const next_statements = statements.flatMap((statement) => {
		const result = expand_native_tsrx_return_statement(statement, transform_context);
		if (result.length !== 1 || result[0] !== statement) {
			changed = true;
		}
		return result;
	});
	return changed ? next_statements : statements;
}

/**
 * @param {AST.Statement} statement
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function expand_native_tsrx_return_statement(statement, transform_context) {
	// A `return` already reported is left as written, with the mark that keeps
	// it from being reported or read as a value again.
	if (
		statement.type === 'ReturnStatement' &&
		is_native_tsrx_node(statement.argument) &&
		!is_reported_template_return(statement)
	) {
		return create_native_tsrx_return_statements(statement, transform_context);
	}

	if (is_function_or_class_boundary(statement)) {
		return [statement];
	}

	if (statement.type === 'BlockStatement') {
		const body = expand_native_tsrx_return_statement_list(statement.body || [], transform_context);
		return body === statement.body
			? [statement]
			: [b.block(body, has_location(statement) ? statement : undefined)];
	}

	if (is_if_control_node(statement)) {
		const consequent = expand_embedded_native_return_statement(
			statement.consequent,
			transform_context,
		);
		const alternate = statement.alternate
			? expand_embedded_native_return_statement(statement.alternate, transform_context)
			: statement.alternate;
		if (consequent === statement.consequent && alternate === statement.alternate) {
			return [statement];
		}
		return [set_loc(b.if(statement.test, consequent, alternate), statement)];
	}

	if (is_switch_control_node(statement)) {
		let changed = false;
		const cases = (statement.cases || []).map((switch_case) => {
			const consequent = expand_native_tsrx_return_statement_list(
				switch_case.consequent || [],
				transform_context,
			);
			if (consequent === switch_case.consequent) {
				return switch_case;
			}
			changed = true;
			return set_loc(b.switch_case(switch_case.test, consequent), switch_case);
		});
		return changed ? [set_loc(b.switch(statement.discriminant, cases), statement)] : [statement];
	}

	if (is_try_control_node(statement)) {
		const block = expand_embedded_native_return_statement(statement.block, transform_context);
		const pending = statement.pending
			? expand_embedded_native_return_statement(statement.pending, transform_context)
			: statement.pending;
		const handler_body = statement.handler?.body
			? expand_embedded_native_return_statement(statement.handler.body, transform_context)
			: statement.handler?.body;
		const finalizer = statement.finalizer
			? expand_embedded_native_return_statement(statement.finalizer, transform_context)
			: statement.finalizer;
		if (
			block === statement.block &&
			pending === statement.pending &&
			handler_body === statement.handler?.body &&
			finalizer === statement.finalizer
		) {
			return [statement];
		}
		const handler =
			statement.handler && handler_body && handler_body !== statement.handler.body
				? b.catch_clause(
						statement.handler.param,
						statement.handler.resetParam,
						handler_body,
						has_location(statement.handler) ? statement.handler : undefined,
					)
				: statement.handler;
		const rebuilt = set_loc(b.try(block, handler, finalizer, pending ?? null), statement);
		// Where a plain `try`'s TS1472 goes (see `transform_plain_try_statement`).
		if (statement.pendingKeyword) rebuilt.pendingKeyword = statement.pendingKeyword;
		return [rebuilt];
	}

	return [statement];
}

/**
 * A block always expands back to a block, so try/catch slots keep their shape.
 * @overload
 * @param {AST.BlockStatement} statement
 * @param {TransformContext} transform_context
 * @returns {AST.BlockStatement}
 */
/**
 * @overload
 * @param {AST.Statement} statement
 * @param {TransformContext} transform_context
 * @returns {AST.Statement}
 */
/**
 * @param {AST.Statement} statement
 * @param {TransformContext} transform_context
 * @returns {AST.Statement}
 */
function expand_embedded_native_return_statement(statement, transform_context) {
	const expanded = expand_native_tsrx_return_statement(statement, transform_context);
	return expanded.length === 1
		? expanded[0]
		: b.block(expanded, has_location(statement) ? statement : undefined);
}

/**
 * @template {AST.Node | AST.Node[]} T
 * @param {T} node
 * @param {Set<AST.Node>} [seen]
 * @returns {T}
 */
function mark_native_pretransformed_jsx(node, seen = new Set()) {
	if (Array.isArray(node)) {
		for (const item of node) mark_native_pretransformed_jsx(item, seen);
		return node;
	}

	if (seen.has(node)) {
		return node;
	}
	seen.add(node);

	if (node.type === 'JSXOpeningElement') {
		node.metadata = {
			...node.metadata,
			native_tsrx_pretransformed: true,
		};
	}

	for (const child of child_nodes(node)) {
		mark_native_pretransformed_jsx(child, seen);
	}

	return node;
}

/**
 * @param {AST.NativeTSRXNode} node
 * @returns {AST.Node[]}
 */
function get_tsrx_render_children(node) {
	return render_children(node).filter((child) => child.type !== 'EmptyStatement');
}

/**
 * @param {AST.Node | null | undefined} node
 * @param {Map<string, AST.Identifier>} bindings
 * @returns {void}
 */
function collect_descendant_declaration_bindings(node, bindings) {
	if (!node) {
		return;
	}

	if (node.type === 'VariableDeclaration') {
		for (const declaration of node.declarations || []) {
			collect_pattern_bindings(declaration.id, bindings);
		}
	}

	if (
		(node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') &&
		node.id?.type === 'Identifier'
	) {
		bindings.set(node.id.name, node.id);
	}

	if (
		node.type === 'FunctionDeclaration' ||
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression'
	) {
		return;
	}

	for (const child of child_nodes(node)) {
		collect_descendant_declaration_bindings(child, bindings);
	}
}

/**
 * The name of a generated helper component: `StatementBodyHook<n>`, with the
 * component's name as a prefix inside a component (`App__StatementBodyHook1`),
 * wherever the helper is declared. It skips any name the module source already
 * uses, so the helper can't shadow or redeclare a binding the author wrote.
 *
 * @param {TransformContext} transform_context
 * @returns {AST.Identifier}
 */
function create_helper_component_id(transform_context) {
	const helper_state = transform_context.helper_state;
	const prefix = helper_state ? `${helper_state.base_name || 'TSRXTemplate'}__` : '';
	/** @type {string} */
	let name;
	do {
		name = prefix + create_local_statement_component_name(transform_context);
	} while (source_mentions_identifier(transform_context.source, name));
	return create_generated_identifier(name);
}

/**
 * @param {AST.Pattern[]} params
 * @returns {Map<string, AST.Identifier>}
 */
export function collect_param_bindings(params) {
	const bindings = new Map();
	for (const param of params) {
		collect_pattern_bindings(param, bindings);
	}
	return bindings;
}

/**
 * The names an `@for` body declares again that the loop's head binds: the
 * item pattern's names and the index. A `for…of` body is a scope of its own,
 * so it can; a callback's parameters share one scope with the top-level
 * declarations of its body, so a callback whose body does this needs the body
 * in a block of its own.
 *
 * @param {AST.Pattern[]} loop_params The head's pattern, then the index if any.
 * @param {AST.Node[]} body_nodes The body's top-level statements.
 * @returns {Map<string, AST.Identifier>}
 */
export function get_for_of_shadowed_names(loop_params, body_nodes) {
	const head = collect_param_bindings(loop_params);
	/** @type {Map<string, AST.Identifier>} */
	const declared = new Map();
	for (const node of body_nodes) {
		if (
			(node?.type === 'TSEnumDeclaration' || node?.type === 'TSModuleDeclaration') &&
			node.id.type === 'Identifier'
		) {
			declared.set(node.id.name, node.id);
		} else {
			collect_statement_bindings(node, declared);
		}
	}
	/** @type {Map<string, AST.Identifier>} */
	const shadowed = new Map();
	for (const [name, id] of declared) {
		if (head.has(name)) shadowed.set(name, id);
	}
	return shadowed;
}

/**
 * Whether the item pattern of an `@for` head reads the loop's index, in a
 * default or a computed key. The index is in scope in the head, but a loop
 * callback whose parameters are the pattern and then the index sets the
 * index after it destructures the item, so such a pattern has to be
 * destructured in the callback's body instead.
 *
 * @param {AST.Pattern | null | undefined} pattern
 * @param {AST.Identifier | null | undefined} index
 * @returns {boolean}
 */
export function for_of_pattern_reads_index(pattern, index) {
	if (!pattern || !index) return false;
	const index_binding = new Map([[index.name, index]]);
	/**
	 * @param {AST.Node | null | undefined} node
	 * @returns {boolean}
	 */
	const reads = (node) => {
		switch (node?.type) {
			case 'AssignmentPattern':
				return reads(node.left) || references_scope_bindings(node.right, index_binding);
			case 'ArrayPattern':
				return node.elements.some(reads);
			case 'ObjectPattern':
				return node.properties.some((property) =>
					property.type === 'RestElement'
						? reads(property.argument)
						: (property.computed && references_scope_bindings(property.key, index_binding)) ||
							reads(property.value),
				);
			case 'RestElement':
				return reads(node.argument);
			default:
				return false;
		}
	};
	return reads(pattern);
}

/**
 * @param {AST.Node | null | undefined} statement
 * @param {Map<string, AST.Identifier>} bindings
 * @returns {void}
 */
export function collect_statement_bindings(statement, bindings) {
	if (!statement) return;

	if (statement.type === 'VariableDeclaration') {
		for (const declaration of statement.declarations || []) {
			collect_pattern_bindings(declaration.id, bindings);
		}
		return;
	}

	if (
		(statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') &&
		statement.id
	) {
		bindings.set(statement.id.name, statement.id);
	}
}

/**
 * @param {AST.Node | null | undefined} pattern
 * @param {Map<string, AST.Identifier>} bindings
 * @returns {void}
 */
function collect_pattern_bindings(pattern, bindings) {
	if (!pattern) return;

	if (pattern.type === 'Identifier') {
		bindings.set(pattern.name, pattern);
		return;
	}

	if (pattern.type === 'RestElement') {
		collect_pattern_bindings(pattern.argument, bindings);
		return;
	}

	if (pattern.type === 'AssignmentPattern') {
		collect_pattern_bindings(pattern.left, bindings);
		return;
	}

	if (pattern.type === 'ArrayPattern') {
		for (const element of pattern.elements || []) {
			collect_pattern_bindings(element, bindings);
		}
		return;
	}

	if (pattern.type === 'ObjectPattern') {
		for (const property of pattern.properties || []) {
			if (property.type === 'RestElement') {
				collect_pattern_bindings(property.argument, bindings);
			} else {
				collect_pattern_bindings(property.value, bindings);
			}
		}
	}
}

/**
 * Check if a node references any of the given scope bindings.
 * Used to determine if a JSX element is static and can be hoisted to module level.
 * When a result set is provided, records every referenced binding instead of
 * stopping after the first match.
 *
 * @param {AST.Node | null | undefined} node
 * @param {Map<string, AST.Identifier>} scope_bindings
 * @param {Set<string>} [referenced_bindings]
 * @returns {boolean}
 */
function references_scope_bindings(node, scope_bindings, referenced_bindings) {
	if (!node) return false;
	if (scope_bindings.size === 0) return false;

	if (node.type === 'Identifier') {
		const references_binding = scope_bindings.has(node.name);
		if (references_binding) referenced_bindings?.add(node.name);
		return references_binding;
	}

	// JSXIdentifier is a variable reference when capitalized (tag name like <MyComponent />)
	// or when it's the object of a JSXMemberExpression (e.g. ui in <ui.Button />)
	if (node.type === 'JSXIdentifier') {
		const references_binding = scope_bindings.has(node.name);
		if (references_binding) referenced_bindings?.add(node.name);
		return references_binding;
	}

	// Not `child_nodes`: several keys are labels rather than references and must
	// be skipped based on the owning node's type.
	let references_binding = false;
	const entries = /** @type {AST.TraversableAstNode} */ (node);
	for (const key of Object.keys(entries)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;

		// Skip non-computed, non-shorthand property keys (they are labels, not references)
		if (key === 'key' && node.type === 'Property' && !node.computed && !node.shorthand) continue;

		// Skip non-computed member expression property access
		if (key === 'property' && node.type === 'MemberExpression' && !node.computed) continue;

		// Skip JSXMemberExpression property (e.g. Button in <Icons.Button /> is a label, not a reference)
		if (key === 'property' && node.type === 'JSXMemberExpression') continue;

		// Skip JSXAttribute names — they are attribute labels, not variable references
		if (key === 'name' && node.type === 'JSXAttribute') continue;

		const value = entries[key];
		if (Array.isArray(value)) {
			for (const item of value) {
				if (
					is_ast_node(item) &&
					references_scope_bindings(item, scope_bindings, referenced_bindings)
				) {
					if (!referenced_bindings) return true;
					references_binding = true;
				}
			}
		} else if (
			is_ast_node(value) &&
			references_scope_bindings(value, scope_bindings, referenced_bindings)
		) {
			if (!referenced_bindings) return true;
			references_binding = true;
		}
	}

	return references_binding;
}

/**
 * Hoist static JSX elements from render_nodes to module level.
 * A JSX element is static if it doesn't reference any component-scope bindings.
 * Hoisting prevents React from recreating the element on every render, allowing
 * the reconciler to skip diffing when it sees the same element identity.
 *
 * A static element that an expression container renders is hoisted too,
 * wherever the container sits in the rendered JSX (#81).
 *
 * The type-only output keeps each element in its place: nothing renders it, and
 * TypeScript 7 adds an import at the top of a file only where the output starts
 * with the source's own code (#1064).
 *
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {TransformContext} transform_context
 */
function hoist_static_render_nodes(render_nodes, transform_context) {
	if (transform_context.typeOnly) return;
	if (!transform_context.helper_state || transform_context.helper_state.local) return;

	for (let i = 0; i < render_nodes.length; i++) {
		const node = render_nodes[i];
		const id = hoist_static_jsx(node, transform_context);
		render_nodes[i] = id
			? to_jsx_expression_container(id, node)
			: hoist_static_jsx_in_containers(node, false, transform_context);
	}
}

/**
 * Moves `node` to a module-level static when it is a static element, and
 * returns an identifier that reads the static.
 *
 * @param {AST.Node} node
 * @param {TransformContext} transform_context
 * @returns {AST.Identifier | null}
 */
function hoist_static_jsx(node, transform_context) {
	const helper_state = transform_context.helper_state;
	if (!helper_state || node.type !== 'JSXElement') return null;
	if (!is_hoist_safe_jsx_node(node)) return null;
	if (is_bare_component_invocation(node)) {
		// `<Helper />` with no attributes and no children is just an
		// invocation reference. Hoisting it would produce
		// `const App__staticN = <Helper />` aliases that bloat the output
		// without enabling React's element-identity fast path (the helper
		// isn't memoized, so the parent re-invokes it every render either
		// way). Inline the reference at the call site instead.
		return null;
	}
	if (
		transform_context.platform.hooks?.canHoistStaticNode &&
		!transform_context.platform.hooks.canHoistStaticNode(node, transform_context)
	) {
		return null;
	}
	if (references_scope_bindings(node, transform_context.available_bindings)) return null;
	if (reads_unhoistable_tag(node, transform_context.hoistable_tags())) return null;
	if (holds_unclosed_tag(node)) return null;

	// Skip a name the source already uses, so the static can't redeclare or be
	// shadowed by an authored `App__static1`. One that an earlier function's
	// static has is renamed once this function is done (see
	// `rename_colliding_statics`).
	/** @type {string} */
	let name;
	do {
		name = create_helper_name(helper_state, 'static');
	} while (source_mentions_identifier(transform_context.source, name));
	const id = create_generated_identifier(name);
	const statement = b.const(id, lower_static_jsx(node, transform_context));
	helper_state.statics.push(statement);
	return static_reference(id, statement);
}

/**
 * Hoists an element that an expression container renders, unless it has a
 * `key`. When a branch decides whether it renders (`conditional`), only host
 * elements are hoisted: a static reads its tags when the module loads, and a
 * component or member tag that the render may never reach (`<ui.Button>` in
 * `{false && …}`) can be uninitialized there, as in a cyclic import.
 *
 * @param {AST.Node} node
 * @param {boolean} conditional
 * @param {TransformContext} transform_context
 * @returns {AST.Identifier | null}
 */
function hoist_contained_static_jsx(node, conditional, transform_context) {
	if (node.type !== 'JSXElement' || has_key_attribute(node)) return null;
	if (conditional && reads_tag_binding(node)) return null;
	return hoist_static_jsx(node, transform_context);
}

/**
 * Returns `node` with the static elements that its expression containers
 * render hoisted: a container in an element's or a fragment's children or in
 * an attribute value, through `?:`, `&&`, `||` and `??` branches and nested
 * containers. A bare child of a dynamic element stays in place, and the walk
 * doesn't enter a function or any other expression, so `{items.map(() =>
 * <li />)}` keeps its JSX. (A function whose returned JSX is lowered as render
 * output, such as a render helper in the component body, gets its own pass.)
 * Each node on the way to a hoisted element is copied rather than changed,
 * since the parsed tree that editor features read can hold the same nodes.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {boolean} conditional whether a branch above decides if `node` renders
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function hoist_static_jsx_in_containers(node, conditional, transform_context) {
	/** @type {AST.Node} */
	const current = node;
	if (current.type === 'JSXElement') {
		const { openingElement } = current;
		const attributes = map_changed(openingElement.attributes, (attribute) => {
			if (
				attribute.type !== 'JSXAttribute' ||
				attribute.value?.type !== 'JSXExpressionContainer' ||
				(attribute.name.type === 'JSXIdentifier' &&
					(attribute.name.name === 'key' || attribute.name.name === 'ref'))
			) {
				return attribute;
			}
			const value = hoist_static_jsx_in_containers(attribute.value, conditional, transform_context);
			return value === attribute.value ? attribute : { ...attribute, value };
		});
		const children = map_changed(current.children, (child) =>
			hoist_static_jsx_in_containers(child, conditional, transform_context),
		);
		if (attributes === openingElement.attributes && children === current.children) return node;
		return /** @type {T} */ ({
			...current,
			openingElement:
				attributes === openingElement.attributes
					? openingElement
					: { ...openingElement, attributes },
			children,
		});
	}
	if (current.type === 'JSXFragment') {
		const children = map_changed(current.children, (child) =>
			hoist_static_jsx_in_containers(child, conditional, transform_context),
		);
		return children === current.children ? node : /** @type {T} */ ({ ...current, children });
	}
	if (
		current.type === 'JSXExpressionContainer' &&
		current.expression.type !== 'JSXEmptyExpression'
	) {
		const expression = hoist_static_jsx_in_expression(
			current.expression,
			conditional,
			transform_context,
		);
		return expression === current.expression ? node : /** @type {T} */ ({ ...current, expression });
	}
	return node;
}

/**
 * Returns `expression`, a container's value, as a static's identifier when it
 * is a static element, or with the static elements it renders through branches
 * and containers hoisted. A fragment keeps its children: each static child is
 * hoisted on its own, as in a component's top-level fragment, so the children
 * React sees keep their shape.
 *
 * @param {AST.Expression} expression
 * @param {boolean} conditional
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function hoist_static_jsx_in_expression(expression, conditional, transform_context) {
	switch (expression.type) {
		case 'JSXElement':
			return (
				hoist_contained_static_jsx(expression, conditional, transform_context) ??
				hoist_static_jsx_in_containers(expression, conditional, transform_context)
			);
		case 'JSXFragment': {
			const children = map_changed(expression.children, (child) => {
				const id = hoist_contained_static_jsx(child, conditional, transform_context);
				return id
					? to_jsx_expression_container(id, child)
					: hoist_static_jsx_in_containers(child, conditional, transform_context);
			});
			return children === expression.children ? expression : { ...expression, children };
		}
		case 'ConditionalExpression': {
			const consequent = hoist_static_jsx_in_expression(
				expression.consequent,
				true,
				transform_context,
			);
			const alternate = hoist_static_jsx_in_expression(
				expression.alternate,
				true,
				transform_context,
			);
			return consequent === expression.consequent && alternate === expression.alternate
				? expression
				: { ...expression, consequent, alternate };
		}
		case 'LogicalExpression': {
			const right = hoist_static_jsx_in_expression(expression.right, true, transform_context);
			return right === expression.right ? expression : { ...expression, right };
		}
		case 'ParenthesizedExpression': {
			const inner = hoist_static_jsx_in_expression(
				expression.expression,
				conditional,
				transform_context,
			);
			return inner === expression.expression ? expression : { ...expression, expression: inner };
		}
		default:
			return expression;
	}
}

/**
 * `items` mapped through `map`, or `items` itself when no item changed.
 *
 * @template T
 * @param {T[]} items
 * @param {(item: T) => T} map
 * @returns {T[]}
 */
function map_changed(items, map) {
	const mapped = items.map(map);
	return mapped.some((item, index) => item !== items[index]) ? mapped : items;
}

/**
 * @param {AST.TSRXJSXElement} element
 * @returns {boolean}
 */
function has_key_attribute(element) {
	return element.openingElement.attributes.some(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type === 'JSXIdentifier' &&
			attribute.name.name === 'key',
	);
}

/**
 * Whether `node` has a tag that reads a binding: a component, or a member tag
 * such as `<ui.Button>`.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function reads_tag_binding(node) {
	if (node.type === 'JSXOpeningElement' && !is_intrinsic_tag(node.name)) return true;
	return child_nodes(node).some(reads_tag_binding);
}

/**
 * Whether each tag in `program` can be read where a static hoisted out of it
 * runs, keyed by the start of the identifier the tag starts with. A static
 * runs at module level, before the top-level statement it came from. A tag
 * can be read there when that identifier resolves to an import, a function
 * declaration, or a `const` or class declared in an earlier statement. A
 * member tag (`<Menu.Item>`) also reads a property, which the module can still
 * assign after it loads (`Menu.Item = …`), so only one that starts with an
 * import is hoisted, and only when the module writes no property under that
 * import. A namespace import's own properties are read-only, so a tag that
 * reads one of them (`<ns.Button>`) is hoisted either way. A tag that starts
 * with `this`, `super`, a local binding, a binding that can be reassigned
 * (`let`, `var`, an enum, a namespace, an import alias), a binding the module
 * assigns anywhere (`Tag = Replacement` after `function Tag() {}`, or any
 * binding once it calls `eval` directly), or a name the module does not bind
 * stays at render time, since a static would keep the value it read when the
 * module loaded.
 *
 * @param {AST.Program} program
 * @param {AST.Program} [parsed] the program before the passes that can move
 * authored code out of the tree, which the assignments are read from
 * @returns {Map<number, boolean>}
 */
function collect_hoistable_tags(program, parsed = program) {
	/** @type {Map<string, { kind: string, end: number }>} */
	const module_bindings = new Map();
	/**
	 * @param {string} name
	 * @param {string} kind
	 * @param {number} end
	 */
	const declare = (name, kind, end) => {
		const existing = module_bindings.get(name);
		module_bindings.set(
			name,
			!existing ? { kind, end } : existing.kind === kind ? existing : { kind: 'mutable', end },
		);
	};
	for (const statement of program.body) {
		for (const [name, kind] of statement_bindings(statement)) {
			declare(name, kind, statement.end ?? Infinity);
		}
	}
	// A `var` in a block outside any function is module-level too
	for (const name of var_names(program)) declare(name, 'mutable', Infinity);

	/** @type {Set<string>[]} */
	const scopes = [];
	// A name a local binding shadows counts too: that only keeps a static at
	// render time
	const assigned = collect_assigned_names(parsed);
	/**
	 * @param {string} name
	 * @param {number} depth how many properties the tag reads: none for
	 * `<Tag>`, two for `<ui.Menu.Item>`
	 * @param {number} position
	 * @returns {boolean}
	 */
	const is_hoistable = (name, depth, position) => {
		if (name === 'this' || name === 'super') return false;
		if (scopes.some((names) => names.has(name))) return false;
		if (!assigned || assigned.names.has(name)) return false;
		const binding = module_bindings.get(name);
		switch (binding?.kind) {
			case 'import':
				return depth === 0 || !assigned.objects.has(name);
			case 'namespace import':
				return depth <= 1 || !assigned.objects.has(name);
			case 'function':
				return depth === 0;
			case 'class':
			case 'const':
				return depth === 0 && binding.end <= position;
			default:
				return false;
		}
	};
	/** @type {Map<number, boolean>} */
	const hoistable = new Map();
	/** @param {AST.Node} node */
	const visit = (node) => {
		const names = node === program ? null : scope_names(node);
		if (names) scopes.push(names);
		if (node.type === 'JSXOpeningElement' && !is_intrinsic_tag(node.name)) {
			const root = jsx_tag_root(node.name);
			if (root && typeof root.start === 'number') {
				let depth = 0;
				for (let name = node.name; name.type === 'JSXMemberExpression'; name = name.object) {
					depth++;
				}
				hoistable.set(root.start, is_hoistable(root.name, depth, root.start));
			}
		}
		for (const child of child_nodes(node)) visit(child);
		if (names) scopes.pop();
	};
	visit(program);
	return hoistable;
}

/**
 * What `program` assigns anywhere. `names` are the names it assigns: the
 * targets of an assignment, an update, or a `for … in`/`for … of` head
 * without a declaration, through destructuring and type assertions. `objects`
 * are the names it can write a property under: the name a member target of
 * any of those starts with (`ui` for `ui.Menu.Item = …`), the one a `delete`
 * starts with, and the one the first argument of any call or `new` starts
 * with, since `Object.assign(ui, …)` and `Object.defineProperty(ui.Menu, …)`
 * write one.
 * `null` when the program calls `eval` directly, which can assign any name it
 * can see. Read from the program as parsed: the style pass moves the `ref` of
 * a `<style>` in a nested root to the root's metadata, which `child_nodes`
 * skips.
 *
 * @param {AST.Program} program
 * @returns {{ names: Set<string>, objects: Set<string> } | null}
 */
function collect_assigned_names(program) {
	const assigned = { names: new Set(), objects: new Set() };
	let calls_eval = false;
	/** @param {AST.Node} node */
	const visit = (node) => {
		if (node.type === 'AssignmentExpression') add_target_names(node.left, assigned);
		else if (node.type === 'UpdateExpression') add_target_names(node.argument, assigned);
		else if (node.type === 'UnaryExpression' && node.operator === 'delete') {
			add_object_names(node.argument, assigned.objects);
		} else if (
			(node.type === 'ForInStatement' || node.type === 'ForOfStatement') &&
			node.left.type !== 'VariableDeclaration'
		) {
			add_target_names(node.left, assigned);
		} else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
			const callee = unwrap_expression(node.callee);
			if (callee.type === 'Identifier' && callee.name === 'eval') calls_eval = true;
			const [first] = node.arguments;
			if (first && first.type !== 'SpreadElement') add_object_names(first, assigned.objects);
		}
		for (const child of child_nodes(node)) visit(child);
	};
	visit(program);
	return calls_eval ? null : assigned;
}

/**
 * `node` without the parentheses, type assertions and type arguments around
 * it.
 *
 * @param {AST.Node} node
 * @returns {AST.Node}
 */
export function unwrap_expression(node) {
	/** @type {any} */
	let current = node;
	while (
		current.type === 'ParenthesizedExpression' ||
		current.type === 'TSAsExpression' ||
		current.type === 'TSSatisfiesExpression' ||
		current.type === 'TSNonNullExpression' ||
		current.type === 'TSTypeAssertion' ||
		current.type === 'TSInstantiationExpression'
	) {
		current = current.expression;
	}
	return current;
}

/**
 * @param {AST.Node | null} target
 * @param {{ names: Set<string>, objects: Set<string> }} assigned
 */
function add_target_names(target, assigned) {
	/** @type {any} */
	const node = target && unwrap_expression(target);
	switch (node?.type) {
		case 'Identifier':
			assigned.names.add(node.name);
			break;
		case 'MemberExpression':
			add_object_names(node, assigned.objects);
			break;
		case 'ObjectPattern':
			for (const property of node.properties) {
				add_target_names(
					property.type === 'RestElement' ? property.argument : property.value,
					assigned,
				);
			}
			break;
		case 'ArrayPattern':
			for (const element of node.elements) add_target_names(element, assigned);
			break;
		case 'RestElement':
			add_target_names(node.argument, assigned);
			break;
		case 'AssignmentPattern':
			add_target_names(node.left, assigned);
			break;
	}
}

/**
 * Adds the names whose value `node` can be, or that a property path in it
 * starts from: `ui` for `ui`, `ui.Menu`, `(0, ui)`, `ui?.Menu` and
 * `(await ui)`.
 *
 * @param {AST.Node} node
 * @param {Set<string>} names
 */
function add_object_names(node, names) {
	/** @type {any} */
	const current = unwrap_expression(node);
	switch (current.type) {
		case 'Identifier':
			names.add(current.name);
			break;
		case 'MemberExpression':
			add_object_names(current.object, names);
			break;
		case 'ChainExpression':
			add_object_names(current.expression, names);
			break;
		case 'AwaitExpression':
			add_object_names(current.argument, names);
			break;
		case 'SequenceExpression':
			add_object_names(current.expressions[current.expressions.length - 1], names);
			break;
		case 'ConditionalExpression':
			add_object_names(current.consequent, names);
			add_object_names(current.alternate, names);
			break;
		case 'LogicalExpression':
		case 'AssignmentExpression':
			add_object_names(current.left, names);
			add_object_names(current.right, names);
			break;
	}
}

/**
 * Whether a tag is intrinsic (`<div>`, `<my-element>`, `<svg:rect>`): a string
 * that reads no binding.
 *
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @returns {boolean}
 */
export function is_intrinsic_tag(name) {
	if (name.type === 'JSXNamespacedName') return true;
	return (
		name.type === 'JSXIdentifier' &&
		name.name !== 'this' &&
		name.name !== 'super' &&
		(/^[a-z]/.test(name.name) || name.name.includes('-'))
	);
}

/**
 * The identifier a tag that reads a binding starts with: the tag itself, or
 * the object a member tag starts with. `null` for any other tag.
 *
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @returns {ESTreeJSX.JSXIdentifier | null}
 */
export function jsx_tag_root(name) {
	/** @type {any} */
	let root = name;
	while (root.type === 'JSXMemberExpression') root = root.object;
	return root.type === 'JSXIdentifier' ? root : null;
}

/**
 * The value bindings a statement in a statement list declares, with their
 * kind: `import`, `namespace import`, `function`, `class`, `const`, or
 * `mutable`. Type-only and ambient declarations bind no value.
 *
 * @param {AST.Node} statement
 * @returns {Array<[string, string]>}
 */
function statement_bindings(statement) {
	// Typed loosely: the TypeScript declarations are not in the estree types
	/** @type {any} */
	const node =
		statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
			? statement.declaration
			: statement;
	if (!node || node.declare) return [];
	switch (node.type) {
		case 'ImportDeclaration':
			if (node.importKind === 'type') return [];
			return node.specifiers.flatMap((/** @type {any} */ specifier) => {
				if (specifier.importKind === 'type') return [];
				const kind = specifier.type === 'ImportNamespaceSpecifier' ? 'namespace import' : 'import';
				return [[specifier.local.name, kind]];
			});
		case 'VariableDeclaration': {
			/** @type {Map<string, AST.Identifier>} */
			const bindings = new Map();
			collect_statement_bindings(node, bindings);
			const kind = node.kind === 'let' || node.kind === 'var' ? 'mutable' : 'const';
			return [...bindings.keys()].map((name) => [name, kind]);
		}
		case 'FunctionDeclaration':
			return node.id ? [[node.id.name, 'function']] : [];
		case 'ClassDeclaration':
			return node.id ? [[node.id.name, 'class']] : [];
		case 'TSEnumDeclaration':
		case 'TSModuleDeclaration':
		case 'TSImportEqualsDeclaration':
			return node.id?.type === 'Identifier' ? [[node.id.name, 'mutable']] : [];
		default:
			return [];
	}
}

/**
 * The names `node` binds for the code inside it, or `null` when it binds none:
 * a function's parameters, name, and `var`s, a class's name, a catch clause's
 * parameters, a `@for` index, the declarations of a loop head, the
 * declarations in any statement list it holds, and those of every case of a
 * `switch`, which share one scope.
 *
 * @param {AST.Node} node
 * @returns {Set<string> | null}
 */
export function scope_names(node) {
	/** @type {Map<string, AST.Identifier>} */
	const bindings = new Map();
	/** @type {string[]} */
	const names = [];
	/** @type {any} */
	const loose = node;
	if (is_function_node(node)) {
		for (const param of node.params) collect_pattern_bindings(param, bindings);
		if (node.type === 'FunctionExpression' && node.id) names.push(node.id.name);
		if (node.body) names.push(...var_names(node.body));
	}
	if ((node.type === 'ClassDeclaration' || node.type === 'ClassExpression') && node.id) {
		names.push(node.id.name);
	}
	if (loose.type === 'StaticBlock' || loose.type === 'TSModuleBlock')
		names.push(...var_names(node));
	if (node.type === 'CatchClause') {
		collect_pattern_bindings(node.param, bindings);
		collect_pattern_bindings(loose.resetParam, bindings);
	}
	if (loose.type === 'JSXForExpression') collect_pattern_bindings(loose.index, bindings);
	if (node.type === 'SwitchStatement') {
		for (const switch_case of node.cases) {
			for (const statement of switch_case.consequent) {
				names.push(...statement_bindings(statement).map(([name]) => name));
			}
		}
	}
	for (const key of Object.keys(node)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		const value = loose[key];
		if (Array.isArray(value)) {
			for (const item of value) {
				if (is_ast_node(item)) names.push(...statement_bindings(item).map(([name]) => name));
			}
		} else if (is_ast_node(value) && value.type === 'VariableDeclaration') {
			collect_statement_bindings(value, bindings);
		}
	}
	return bindings.size > 0 || names.length > 0 ? new Set([...bindings.keys(), ...names]) : null;
}

/**
 * The names `var` declarations bind in `node`, outside any function in it.
 *
 * @param {AST.Node} node
 * @returns {string[]}
 */
function var_names(node) {
	/** @type {Map<string, AST.Identifier>} */
	const bindings = new Map();
	/** @param {AST.Node} current */
	const visit = (current) => {
		if (current.type === 'VariableDeclaration' && current.kind === 'var') {
			collect_statement_bindings(current, bindings);
		}
		for (const child of child_nodes(current)) {
			if (!is_function_node(child)) visit(child);
		}
	};
	visit(node);
	return [...bindings.keys()];
}

/**
 * Whether a static would read a tag that `collect_hoistable_tags` found can't
 * be read where the static runs, or one it has no record of.
 *
 * @param {AST.Node} node
 * @param {Map<number, boolean>} hoistable_tags
 * @returns {boolean}
 */
function reads_unhoistable_tag(node, hoistable_tags) {
	if (node.type === 'JSXOpeningElement' && !is_intrinsic_tag(node.name)) {
		const root = jsx_tag_root(node.name);
		if (!root || typeof root.start !== 'number' || hoistable_tags.get(root.start) !== true) {
			return true;
		}
	}
	return child_nodes(node).some((child) => reads_unhoistable_tag(child, hoistable_tags));
}

/**
 * Whether `node` holds a tag that a collecting or loose parse recovered as
 * unclosed and that is still as parsed: one in an expression container or an
 * attribute value. The walk gives it its closing tag, and a static leaves the
 * walk, so the tag would be printed unclosed: a fragment throws, and an
 * element leaves the editor's code invalid.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function holds_unclosed_tag(node) {
	if (
		(node.type === 'JSXElement' || node.type === 'JSXFragment') &&
		/** @type {AST.TSRXJSXElement | AST.TSRXJSXFragment} */ (node).unclosed
	) {
		return true;
	}
	return child_nodes(node).some(holds_unclosed_tag);
}

/**
 * A static with its raw `<script>` bodies lowered and the whitespace at the
 * edges of each element's and fragment's children wrapped. The walk does both
 * for the elements an expression container or attribute value holds in the
 * render output it returns, which a static has already left.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function lower_static_jsx(node, transform_context) {
	if (is_raw_script_element(node)) {
		const hook = transform_context.platform.hooks?.transformElement;
		return /** @type {T} */ (
			hook ? hook(node, transform_context, []) : to_jsx_element(node, transform_context)
		);
	}

	/** @type {AST.TraversableAstNode} */
	let out = /** @type {AST.TraversableAstNode} */ (node);
	for (const key of Object.keys(node)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		const value = /** @type {AST.TraversableAstNode} */ (node)[key];
		/** @type {unknown} */
		let next = value;
		if (Array.isArray(value)) {
			const lowered = value.map((child) =>
				is_ast_node(child) ? lower_static_jsx(child, transform_context) : child,
			);
			if (lowered.some((child, index) => child !== value[index])) next = lowered;
			if (key === 'children' && (node.type === 'JSXElement' || node.type === 'JSXFragment')) {
				next = wrap_edge_whitespace(
					/** @type {ESTreeJSX.JSXElement['children']} */ (next),
					node.type === 'JSXElement',
					transform_context.platform.jsx.textReading,
				);
			}
		} else if (is_ast_node(value)) {
			next = lower_static_jsx(value, transform_context);
		}
		if (next !== value) {
			if (out === node) out = { ...out };
			out[key] = next;
		}
	}
	return /** @type {T} */ (out);
}

/**
 * `<Helper />` shape with no attributes and no children. The opening element
 * name must be component-shaped (see `is_component_jsx_name`) — lowercase
 * identifiers are host DOM tags, which *do* benefit from hoisting because
 * React diffs them against the previous render.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_bare_component_invocation(node) {
	if (!node || node.type !== 'JSXElement') return false;
	const opening = node.openingElement;
	if (!opening || opening.attributes.length > 0) return false;
	if (node.children.length > 0) return false;
	return is_component_jsx_name(opening.name);
}

/**
 * @param {AST.Program} program
 * @returns {AST.Program}
 */
function expand_component_helpers(program) {
	program.body = program.body.flatMap((statement) => {
		const metas = get_generated_component_metadata_list(statement);
		const statics = metas.flatMap((meta) => meta.generated_statics || []);
		const helpers = metas.flatMap((meta) => meta.generated_helpers || []);
		if (statics.length || helpers.length) {
			return [...statics, ...helpers, statement];
		}

		return [statement];
	});

	return program;
}

/**
 * Whether a helper of a component inside another function or a namespace
 * reads nothing from the component's scope, so it can be declared beside the
 * component. Its props may only be its own transient bindings (an `@catch`
 * parameter), and its body may name no binding the component declares
 * outside the helper's source.
 *
 * @param {AST.Node[]} body_nodes
 * @param {AST.Identifier[]} helper_bindings
 * @param {Set<string>} transient_bindings
 * @param {AST.NodeWithLocation | undefined} source_node
 * @param {AST.Function} component
 * @returns {boolean}
 */
function helper_captures_nothing(
	body_nodes,
	helper_bindings,
	transient_bindings,
	source_node,
	component,
) {
	if (!source_node || !has_location(source_node)) return false;
	if (helper_bindings.some((binding) => !transient_bindings.has(binding.name))) return false;
	// A direct `eval` can read any binding of the component by name.
	if (calls_direct_eval(component)) return false;
	/** @type {Map<string, AST.Identifier>} */
	const declared = new Map();
	// A function expression's own name is bound inside it.
	if (component.type !== 'ArrowFunctionExpression' && component.id) {
		declared.set(component.id.name, component.id);
	}
	collect_declared_bindings(component.typeParameters, declared, source_node);
	for (const param of component.params) {
		collect_declared_bindings(param, declared, source_node);
	}
	collect_declared_bindings(component.body, declared, source_node);
	return !body_nodes.some((node) => references_scope_bindings(node, declared));
}

/**
 * Whether `node` calls `eval` directly anywhere, nested functions included.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function calls_direct_eval(node) {
	if (!node || typeof node !== 'object') return false;
	if (
		node.type === 'CallExpression' &&
		node.callee.type === 'Identifier' &&
		node.callee.name === 'eval'
	) {
		return true;
	}
	return child_nodes(node).some(calls_direct_eval);
}

/**
 * Every binding declared in `node`, at any depth and in nested functions too,
 * except those declared inside `skip`.
 *
 * @param {AST.Node | null | undefined} node
 * @param {Map<string, AST.Identifier>} bindings
 * @param {AST.NodeWithLocation} skip
 * @returns {void}
 */
function collect_declared_bindings(node, bindings, skip) {
	if (!node || typeof node !== 'object') return;
	if (has_location(node) && node.start >= skip.start && node.end <= skip.end) return;

	/** @type {AST.Node[]} */
	const patterns = [];
	if (node.type === 'VariableDeclarator') patterns.push(node.id);
	else if (node.type === 'CatchClause' && node.param) patterns.push(node.param);
	else if (is_function_node(node)) {
		if (node.type !== 'ArrowFunctionExpression' && node.id) patterns.push(node.id);
		patterns.push(...node.params);
	} else if (
		(node.type === 'ClassDeclaration' ||
			node.type === 'ClassExpression' ||
			node.type === 'TSEnumDeclaration' ||
			node.type === 'TSModuleDeclaration' ||
			node.type === 'TSTypeAliasDeclaration' ||
			node.type === 'TSInterfaceDeclaration') &&
		node.id
	) {
		// Types count too: a helper declared outside the component can't name them.
		patterns.push(/** @type {AST.Node} */ (node.id));
	} else if (node.type === 'TSTypeParameter') {
		patterns.push(/** @type {AST.Node} */ (/** @type {unknown} */ (node.name)));
	}
	for (const pattern of patterns) collect_pattern_bindings(pattern, bindings);

	for (const child of child_nodes(node)) {
		collect_declared_bindings(child, bindings, skip);
	}
}

/**
 * Put the helpers declared beside a component inside another function or a
 * namespace (see `create_hook_safe_helper`) ahead of the statement that holds
 * the component, in the statement list nearest to it.
 *
 * @param {AST.Program} program
 * @returns {AST.Program}
 */
function expand_local_component_helpers(program) {
	/** @param {AST.Node} node */
	const visit = (node) => {
		const owner = /** @type {AST.TraversableAstNode} */ (node);
		for (const key of ['body', 'consequent']) {
			const list = owner[key];
			if (!Array.isArray(list) || !is_statement_list_owner(node, key)) continue;
			owner[key] = list.flatMap((statement) => {
				const helpers = collect_local_component_helpers(statement);
				return helpers.length > 0 ? [...helpers, statement] : [statement];
			});
		}
		for (const child of child_nodes(node)) visit(child);
	};
	visit(program);
	return program;
}

/**
 * @param {AST.Node} node
 * @param {string} key
 * @returns {boolean}
 */
function is_statement_list_owner(node, key) {
	if (key === 'consequent') return node.type === 'SwitchCase';
	return (
		node.type === 'Program' ||
		node.type === 'BlockStatement' ||
		node.type === 'StaticBlock' ||
		node.type === 'TSModuleBlock'
	);
}

/**
 * The local helpers of the components a statement holds outside any nested
 * statement list.
 *
 * @param {AST.Node} statement
 * @returns {AST.Statement[]}
 */
function collect_local_component_helpers(statement) {
	/** @type {AST.Statement[]} */
	const helpers = [];
	// A block used as a statement (`{ … }`, a `case` body) is a statement list
	// of its own, which `expand_local_component_helpers` fills when it visits
	// the block. Collecting its helpers here too would declare them again
	// outside it, where the block's own bindings are out of scope.
	if (is_statement_list_owner(statement, 'body')) return helpers;
	/** @param {AST.Node} node */
	const visit = (node) => {
		const local_helpers = node.metadata?.generated_local_helpers;
		if (local_helpers) {
			helpers.push(...local_helpers);
			return;
		}
		for (const child of child_nodes(node)) {
			if (!is_statement_list_owner(child, 'body') && child.type !== 'SwitchCase') visit(child);
		}
	};
	visit(statement);
	return helpers;
}

/**
 * Generated helper metadata can be appended after the main transformer walk.
 * If one of those helpers contains a statement-container body, lower it before
 * the printer sees the helper subtree.
 *
 * The tree is never mutated: replacements land on a shallow copy of the owning
 * node (or array), so the return value must be used in place of the argument.
 * Untouched subtrees are shared by reference with the input.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {TransformContext} transform_context
 * @param {Set<AST.Node>} [seen]
 * @returns {T}
 */
function lower_remaining_jsx_code_blocks(node, transform_context, seen = new Set()) {
	if (seen.has(node)) return node;
	seen.add(node);

	// A code-block function body lowers to a fresh copy of the function node;
	// its children are then walked below like any other node's.
	const source = /** @type {AST.TraversableAstNode} */ (
		is_function_node(node) ? lower_jsx_code_block_function_body(node) : node
	);
	let out = source;
	const set = (/** @type {string} */ key, /** @type {unknown} */ value) => {
		if (out[key] === value) return;
		if (out === source) out = { ...source };
		out[key] = value;
	};

	for (const key of Object.keys(out)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		const value = out[key];

		if (Array.isArray(value)) {
			const expanded =
				key === 'body' && value.some((child) => is_ast_node(child) && child.type === 'JSXCodeBlock')
					? value.flatMap((child) => {
							if (!is_ast_node(child) || child.type !== 'JSXCodeBlock') return [child];
							const body_nodes = get_jsx_code_block_body_nodes(child, transform_context);
							return mark_native_pretransformed_jsx(
								build_render_statements(
									body_nodes,
									true,
									transform_context,
									is_authored_native_fragment(child.render) ? child.render : null,
								),
							);
						})
					: value;
			let changed = expanded !== value;
			const result = expanded.map((child) => {
				if (!is_ast_node(child)) return child;
				const walked = lower_remaining_jsx_code_blocks(child, transform_context, seen);
				if (walked !== child) changed = true;
				return walked;
			});
			if (changed) set(key, result);
		} else if (is_ast_node(value)) {
			set(key, lower_remaining_jsx_code_blocks(value, transform_context, seen));
		}
	}

	return /** @type {T} */ (out);
}

/**
 * Reports the `yield`s a target's own JSX compiler would move out of their
 * generator (TSRX2034): Solid's and Vue's compilers evaluate some template
 * expressions in effects, getters or callbacks, where a `yield` no longer
 * runs in its generator and the compiled output fails to parse. The target's
 * `findDeferredTemplateYields` hook finds them in the final output, which is
 * what that compiler reads. A `yield*` that delegates to a generator made from
 * a generated closure stands for the authored `yield`s inside it.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function report_deferred_template_yields(program, transform_context) {
	const find = transform_context.platform.hooks?.findDeferredTemplateYields;
	if (!find || (transform_context.source && !transform_context.source.includes('yield'))) {
		return;
	}

	/** @type {Map<number, AST.YieldExpression>} */
	const authored = new Map();
	/** @param {AST.YieldExpression} node */
	const add = (node) => {
		const generator = /** @type {AST.FunctionExpression | undefined} */ (
			node.metadata?.generated_delegation
		);
		if (generator) {
			for (const inner of find_own_yields(generator.body)) add(inner);
		} else if (typeof node.start === 'number') {
			authored.set(node.start, node);
		}
	};
	for (const node of find(program, transform_context)) add(node);

	// A `yield` with an error of its own already, or one inside it, needs no
	// second: TSRX2022 for a callback the target calls itself, TSRX2023 for a
	// `super` that the lowering for the `yield` can't read.
	report_unreported(
		authored.values(),
		TSRX_ERRORS.TARGET_TEMPLATE_YIELD_UNSUPPORTED(transform_context.platform.name),
		transform_context,
	);
}

/**
 * Reports the `await`s a target's own JSX compiler would move out of their
 * async function (TSRX2021), as `report_deferred_template_yields` does for
 * `yield`s: the target's `findDeferredTemplateAwaits` hook finds them in the
 * final output. An `await` the compiler added for a generated closure it made
 * async stands for the authored `await`s inside that closure.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function report_deferred_template_awaits(program, transform_context) {
	const find = transform_context.platform.hooks?.findDeferredTemplateAwaits;
	if (!find || (transform_context.source && !transform_context.source.includes('await'))) {
		return;
	}

	/** @type {Map<number, AST.Node>} */
	const authored = new Map();
	/** @param {AST.Node} node */
	const add = (node) => {
		const closure = /** @type {AST.Function | undefined} */ (node.metadata?.generated_await);
		if (closure) {
			for (const inner of find_top_level_awaits(closure.body)) add(inner);
		} else if (typeof node.start === 'number') {
			authored.set(node.start, node);
		}
	};
	for (const node of find(program, transform_context)) add(node);

	// An `await` with an error of its own already, or one inside it, needs no
	// second: TSRX2021 for an `await` in a component or in a callback the
	// target calls itself.
	report_unreported(
		authored.values(),
		TSRX_ERRORS.TARGET_TEMPLATE_AWAIT_UNSUPPORTED(transform_context.platform.name),
		transform_context,
	);
}

/**
 * Reports `diagnostic` at each of `nodes`, in source order, except a node that
 * has an error at or inside it already.
 *
 * @param {Iterable<AST.Node>} nodes
 * @param {{ code: string | undefined, message: string }} diagnostic
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function report_unreported(nodes, diagnostic, transform_context) {
	const reported = (transform_context.errors ?? []).map((error) => error.pos ?? -1);
	for (const node of [...nodes]
		.filter(
			(node) =>
				!reported.some(
					(pos) =>
						pos >= /** @type {number} */ (node.start) && pos < /** @type {number} */ (node.end),
				),
		)
		.sort((a, b) => /** @type {number} */ (a.start) - /** @type {number} */ (b.start))) {
		error(
			diagnostic,
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);
	}
}

/**
 * The `yield`s in `node` that belong to the function around it.
 *
 * @param {AST.Node} node
 * @param {AST.YieldExpression[]} [found]
 * @returns {AST.YieldExpression[]}
 */
function find_own_yields(node, found = []) {
	if (is_function_node(node)) return found;
	if (node.type === 'YieldExpression') found.push(node);
	for (const child of child_nodes(node)) find_own_yields(child, found);
	return found;
}

/**
 * An authored `await` or `yield` is valid where it was written, but lowering
 * can move it into a closure the compiler generated: the IIFE of a `@switch`,
 * of a branch with setup statements, or of an element whose spread and `ref`
 * need a setup binding, or a callback a `@for` hands to `map_iterable`. The
 * parser rejects `await` inside authored functions that are not async, and
 * `yield` inside authored functions that are not generators, so a function
 * that directly contains one it cannot hold is generated. This pass gives each
 * such closure the missing kind and suspends where it is called, so the value
 * still settles in the enclosing function, in source order:
 *
 * - an IIFE holding an `await` (or an `await using` declaration) becomes
 *   `await (async () => { … })()`;
 * - an IIFE holding a `yield` becomes a generator the call delegates to,
 *   `yield* (function* () { … })()`, which is also `async` when it awaits or
 *   runs in an async generator, where the authored `yield*` may delegate to
 *   an async iterable. An arrow shares `this` and `arguments` with the
 *   enclosing function and a generator does not, so the runtime call passes
 *   whichever the body reads (`.call(this)`, or `.call(this, arguments)` with
 *   the body reading its `arguments` from a parameter). The type-only print
 *   keeps the plain call, the form TypeScript types the delegated `yield`
 *   results from, and the body reads `this` from a parameter around it;
 * - a `map_iterable` call given an async callback becomes
 *   `await map_iterable_async(…)`, which settles one item before the next,
 *   like a `for...of` loop with an `await` in its body.
 *
 * Any other generated closure is a callback that something else calls (a
 * `@catch` fallback the target renders, or a `@for` body that yields), where
 * the result cannot be awaited or delegated, so the `await` or `yield` there
 * is reported instead.
 *
 * The tree is never mutated; see `lower_remaining_jsx_code_blocks`.
 *
 * @template {AST.Node} T
 * @param {T} program
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function suspend_generated_closures(program, transform_context) {
	// Only a source that mentions `await` or `yield` can contain one.
	if (
		transform_context.source &&
		!transform_context.source.includes('await') &&
		!transform_context.source.includes('yield')
	) {
		return program;
	}

	/**
	 * @typedef {{
	 *   node: AST.Node,
	 *   first_await: AST.Node | null,
	 *   first_yield: AST.Node | null,
	 * }} SuspendResult
	 */

	/** @type {Map<AST.Node, SuspendResult>} */
	const results = new Map();
	/** Closures made async here, with the authored `await` that required it. */
	/** @type {Map<AST.Node, AST.Node>} */
	const made_async = new Map();
	/** Closures made generators here, with the authored `yield` that required it. */
	/** @type {Map<AST.Node, AST.Node>} */
	const made_generator = new Map();
	let sync_iterable_calls = 0;
	let async_iterable_calls = 0;
	/** @type {string | undefined} */
	let arguments_name;
	/** A name for the enclosing `arguments` that no identifier in the module uses. */
	const get_arguments_name = () => (arguments_name ??= unused_name('__arguments', program));

	/**
	 * Returns the node with its generated closures made async or generators,
	 * and the first authored `await` and `yield` it contains outside any
	 * nested function.
	 *
	 * @param {AST.Node} node
	 * @param {boolean} awaitable whether the parent awaits this node's call when
	 *   it becomes an async closure
	 * @param {boolean} delegable whether the parent delegates to this node's
	 *   call when it becomes a generator
	 * @param {boolean} in_async_generator whether the code runs in an async
	 *   generator, so a closure made a generator there is async as well
	 * @returns {SuspendResult}
	 */
	const visit = (node, awaitable, delegable, in_async_generator) => {
		const cached = results.get(node);
		if (cached) return cached;

		/** @type {AST.Node | null} */
		let first_await =
			node.type === 'AwaitExpression' ||
			(node.type === 'ForOfStatement' && node.await) ||
			(node.type === 'VariableDeclaration' && node.kind === 'await using')
				? node
				: null;
		/** @type {AST.Node | null} */
		let first_yield = node.type === 'YieldExpression' ? node : null;
		const is_call = node.type === 'CallExpression';
		const is_iterable_call =
			is_call &&
			node.callee.type === 'Identifier' &&
			node.callee.name === MAP_ITERABLE_INTERNAL_NAME;
		/** @type {AST.TraversableAstNode} */
		let out = /** @type {AST.TraversableAstNode} */ (node);
		// A generated closure is not a generator yet: if it becomes one, it runs
		// where the enclosing function does.
		const child_in_async_generator =
			is_function_node(node) && node.generator ? !!node.async : in_async_generator;

		for (const key of Object.keys(node)) {
			if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
			const value = /** @type {AST.TraversableAstNode} */ (node)[key];
			// A generated IIFE is awaited or delegated to below; a callback
			// `map_iterable` receives can only be awaited.
			const is_callee = is_call && key === 'callee';
			const child_awaitable = is_callee || (is_iterable_call && key === 'arguments');
			/**
			 * @param {AST.Node} child
			 * @returns {AST.Node}
			 */
			const visit_child = (child) => {
				const result = visit(child, child_awaitable, is_callee, child_in_async_generator);
				first_await ??= result.first_await;
				first_yield ??= result.first_yield;
				return result.node;
			};
			/** @type {unknown} */
			let next = value;
			if (Array.isArray(value)) {
				const walked = value.map((child) => (is_ast_node(child) ? visit_child(child) : child));
				if (walked.some((child, index) => child !== value[index])) next = walked;
			} else if (is_ast_node(value)) {
				next = visit_child(value);
			}
			if (next !== value) {
				if (out === node) out = { ...out };
				out[key] = next;
			}
		}

		/** @type {SuspendResult} */
		let result = { node: /** @type {AST.Node} */ (out), first_await, first_yield };

		if (is_function_node(node)) {
			// An `await` or `yield` never escapes the function that contains it.
			result = { node: result.node, first_await: null, first_yield: null };
			let fn = /** @type {AST.Function} */ (result.node);
			const make_async = !!first_await && !node.async;
			const make_generator = !!first_yield && !node.generator;
			if (make_async) {
				if (awaitable) {
					fn = { ...fn, async: true };
				} else if (
					!transform_context.rejected_awaits.has(/** @type {number} */ (first_await?.start))
				) {
					error(
						TSRX_ERRORS.TARGET_AWAIT_UNSUPPORTED(transform_context.platform.name),
						transform_context.filename,
						/** @type {AST.Node} */ (first_await),
						transform_context.errors,
						transform_context.comments,
					);
				}
			}
			if (make_generator) {
				if (delegable) {
					fn = to_generator_function(fn, in_async_generator);
				} else {
					error(
						TSRX_ERRORS.TARGET_YIELD_UNSUPPORTED(transform_context.platform.name),
						transform_context.filename,
						/** @type {AST.Node} */ (first_yield),
						transform_context.errors,
						transform_context.comments,
					);
				}
			}
			result.node = fn;
			if (fn.async && make_async) made_async.set(fn, /** @type {AST.Node} */ (first_await));
			if (fn.generator && make_generator) {
				made_generator.set(fn, /** @type {AST.Node} */ (first_yield));
			}
		} else if (result.node.type === 'CallExpression') {
			// The `await` or `yield*` added here stands for the authored one
			// inside the closure, which the enclosing function now has to allow.
			const call = result.node;
			const async_callback = is_iterable_call
				? call.arguments.find((arg) => made_async.has(arg))
				: undefined;
			if (made_generator.has(call.callee)) {
				// `yield*` also settles a delegated async generator, so a closure
				// made both async and a generator is not awaited as well.
				const delegation = b.yield(
					delegate_to_generated_generator(call, transform_context, get_arguments_name),
					true,
				);
				// It stands for the authored `yield`s in the generated generator,
				// which is where a later check reports them.
				delegation.metadata = {
					...delegation.metadata,
					generated_delegation: /** @type {AST.FunctionExpression} */ (call.callee),
				};
				result = {
					node: delegation,
					first_await: made_async.get(call.callee) ?? first_await,
					first_yield: made_generator.get(call.callee) ?? first_yield,
				};
			} else if (made_async.has(call.callee)) {
				result = {
					node: await_generated_closure(call, /** @type {AST.Function} */ (call.callee)),
					first_await: made_async.get(call.callee) ?? null,
					first_yield,
				};
			} else if (async_callback) {
				result = {
					node: await_generated_closure(
						{
							...call,
							callee: {
								.../** @type {AST.Identifier} */ (call.callee),
								name: MAP_ITERABLE_ASYNC_INTERNAL_NAME,
							},
						},
						/** @type {AST.Function} */ (async_callback),
					),
					first_await: made_async.get(async_callback) ?? null,
					first_yield,
				};
				async_iterable_calls += 1;
			} else if (is_iterable_call) {
				sync_iterable_calls += 1;
			}
		}

		results.set(node, result);
		return result;
	};

	const lowered = /** @type {T} */ (visit(program, false, false, false).node);
	if (async_iterable_calls > 0) {
		transform_context.needs_for_of_iterable = sync_iterable_calls > 0;
		transform_context.needs_for_of_iterable_async = true;
	}
	return transform_context.typeOnly && made_generator.size > 0
		? type_this_in_generated_generators(lowered, unused_name('__this', program))
		: lowered;
}

/**
 * The `await` the compiler adds where `call` calls `closure`, a generated
 * closure it made async. It stands for the authored `await`s in that closure,
 * which is where a later check reports them (`report_deferred_template_awaits`).
 *
 * @param {AST.CallExpression} call
 * @param {AST.Function} closure
 * @returns {AST.AwaitExpression}
 */
function await_generated_closure(call, closure) {
	const node = b.await(call);
	node.metadata = { ...node.metadata, generated_await: closure };
	return node;
}

/**
 * A generated closure as a generator function expression. An arrow's concise
 * body becomes a `return`, since a generator has no concise form.
 *
 * @param {AST.Function} fn
 * @param {boolean} make_async whether it runs in an async generator, where an
 *   authored `yield*` may delegate to an async iterable, which only an async
 *   generator can
 * @returns {AST.FunctionExpression}
 */
function to_generator_function(fn, make_async) {
	return /** @type {AST.FunctionExpression} */ ({
		...fn,
		type: 'FunctionExpression',
		id: fn.type === 'ArrowFunctionExpression' ? null : fn.id,
		async: fn.async || make_async,
		generator: true,
		body: fn.body.type === 'BlockStatement' ? fn.body : b.block([b.return(fn.body)]),
		metadata: { ...fn.metadata, generated_generator: true },
	});
}

/**
 * Gives `this` its type in the generated generators of the type-only output.
 * TypeScript types the delegated `yield` results only for a direct call, and a
 * function called directly has no type for its `this`. An arrow around the call
 * does share the enclosing `this`, so the generator reads it from a parameter
 * of one:
 *
 *   yield* ((__this: typeof this) => (function* () { … __this.label … })())(this)
 *
 * The parameter needs the annotation: TypeScript calls an assertion method, or
 * one that returns `never`, as such only on a name that has one. A generated
 * generator inside another reads the parameter of the outer one.
 *
 * @template {AST.Node} T
 * @param {T} program
 * @param {string} name the parameter's name, which nothing in the module uses
 * @returns {T}
 */
function type_this_in_generated_generators(program, name) {
	/** @typedef {EnclosingThis | null} State */
	/**
	 * @param {AST.Node} node
	 * @param {{ path: AST.Node[], next: (state?: State) => AST.Node | void }} context
	 * @returns {AST.Node | void}
	 */
	const visit_function = (node, { path, next }) =>
		next(
			node.metadata?.generated_generator
				? null
				: get_enclosing_this(/** @type {AST.Function} */ (node), path.at(-1)),
		);
	return /** @type {T} */ (
		walk(/** @type {AST.Node} */ (program), /** @type {State} */ (null), {
			FunctionDeclaration: visit_function,
			FunctionExpression: visit_function,
			YieldExpression(node, { state, next }) {
				if (!node.metadata?.generated_delegation || !state) return next();
				const delegation = /** @type {AST.YieldExpression} */ (next(null) ?? node);
				const call = /** @type {AST.CallExpression} */ (delegation.argument);
				return { ...delegation, argument: read_this_from_parameter(call, state, name) };
			},
		})
	);
}

/**
 * What TypeScript knows about `this` in an authored function: the type of a
 * `value`, and for an `instance` the `this` type too.
 * @typedef {'value' | 'instance'} EnclosingThis
 */

/**
 * `null` is a function whose `this` can have no type. There, TypeScript reports
 * each `this` (TS2683) in a generated generator as well, where a
 * `@ts-expect-error` comment covers it. A function that is an argument, for
 * example, gets one only from the type of the parameter.
 *
 * @param {AST.Function} fn
 * @param {AST.Node | undefined} parent
 * @returns {EnclosingThis | null}
 */
function get_enclosing_this(fn, parent) {
	const [first] = fn.params;
	if (first?.type === 'Identifier' && first.name === 'this') return 'value';
	if (parent?.type === 'MethodDefinition') return parent.static ? 'value' : 'instance';
	return parent?.type === 'Property' ? 'value' : null;
}

/**
 * `call`, a call of a generated generator, in an arrow whose parameter `name`
 * the generator reads the enclosing `this` from, or `call` itself when it
 * doesn't read `this`.
 *
 * The argument is `this`, because TypeScript 7 gives a function the `this` of
 * its contextual type only if it has a `this` expression.
 *
 * @param {AST.CallExpression} call
 * @param {EnclosingThis} enclosing
 * @param {string} name
 * @returns {AST.CallExpression}
 */
function read_this_from_parameter(call, enclosing, name) {
	let reads_this = false;
	/**
	 * @param {AST.Node} node
	 * @param {'Identifier' | 'JSXIdentifier'} type
	 * @returns {any}
	 */
	const parameter = (node, type) => {
		reads_this = true;
		return {
			type,
			name,
			start: node.start,
			end: node.end,
			loc: node.loc,
			metadata: { ...node.metadata, source_name: 'this', this_parameter: true },
		};
	};
	/** @type {(node: AST.Node, context: { path: AST.Node[], next: () => AST.Node | void }) => AST.Node | void} */
	const visit_function = (node, { next }) => (node.metadata?.generated_generator ? next() : node);
	/** @type {(node: AST.Node) => AST.Node} */
	const keep = (node) => node;
	const generator = /** @type {AST.Node} */ (
		walk(/** @type {AST.Node} */ (call), null, {
			ThisExpression: (node) => parameter(node, 'Identifier'),
			// `<this.Widget />`, and not `<icons.this />` or `<a on:this="" />`
			JSXIdentifier(node, { path }) {
				const parent = path.at(-1);
				const is_tag =
					parent?.type === 'JSXMemberExpression'
						? parent.object === node
						: parent?.type === 'JSXOpeningElement' || parent?.type === 'JSXClosingElement';
				return node.name === 'this' && is_tag ? parameter(node, 'JSXIdentifier') : node;
			},
			// `typeof this.label`, and not `typeof icons.this` or a `this` parameter
			Identifier(node, { path, next }) {
				const parent = path.at(-1);
				return node.name === 'this' &&
					(parent?.type === 'TSTypeQuery' ||
						(parent?.type === 'TSQualifiedName' && /** @type {AST.Node} */ (parent.left) === node))
					? parameter(node, 'Identifier')
					: next();
			},
			TSThisType(node, { path }) {
				const parent = path.at(-1);
				if (
					enclosing !== 'instance' ||
					(parent?.type === 'TSTypePredicate' &&
						/** @type {AST.Node} */ (parent.parameterName) === node)
				) {
					return node;
				}
				return /** @type {any} */ ({
					type: 'TSTypeQuery',
					exprName: parameter(node, 'Identifier'),
					start: node.start,
					end: node.end,
					loc: node.loc,
					metadata: { path: [], this_parameter: true },
				});
			},
			// These have a `this` of their own, or TypeScript allows none there.
			FunctionDeclaration: visit_function,
			FunctionExpression: visit_function,
			TSInterfaceBody: keep,
			TSTypeLiteral: keep,
			TSEnumDeclaration: keep,
			TSDeclareFunction: keep,
			// So do a class's members, apart from their decorators.
			ClassBody: (node, { visit }) => ({
				...node,
				body: node.body.map((member) => {
					const decorators = /** @type {any} */ (member).decorators;
					return decorators?.length > 0
						? { ...member, decorators: decorators.map((/** @type {any} */ child) => visit(child)) }
						: member;
				}),
			}),
		})
	);
	if (!reads_this) return call;

	const annotated = b.id(name);
	annotated.typeAnnotation = /** @type {any} */ ({
		type: 'TSTypeAnnotation',
		typeAnnotation: { type: 'TSTypeQuery', exprName: b.id('this'), metadata: { path: [] } },
		metadata: { path: [] },
	});
	return b.call(b.arrow([annotated], /** @type {AST.Expression} */ (generator)), b.this);
}

/**
 * The call a `yield*` delegates to for an IIFE made a generator. The arrow it
 * replaces read `this` and `arguments` from the enclosing function, so the
 * runtime call passes on whichever the body reads. The enclosing `arguments`
 * object itself is passed, as a parameter the body reads instead, so a write
 * to it reaches the enclosing function. `super` has no such hand-off: a
 * function expression cannot reference it, so it is reported.
 *
 * @param {AST.CallExpression} call
 * @param {TransformContext} transform_context
 * @param {() => string} get_arguments_name the name of that parameter
 * @returns {AST.CallExpression}
 */
function delegate_to_generated_generator(call, transform_context, get_arguments_name) {
	const generator = /** @type {AST.FunctionExpression} */ (call.callee);
	/** @type {{ this: boolean, arguments: boolean, super: AST.Node | null }} */
	const found = { this: false, arguments: false, super: null };
	for (const child of child_nodes(generator.body)) {
		find_function_context_references(child, found);
	}

	if (found.super) {
		error(
			TSRX_ERRORS.TARGET_SUPER_UNSUPPORTED(transform_context.platform.name),
			transform_context.filename,
			found.super,
			transform_context.errors,
			transform_context.comments,
		);
	}

	// TypeScript types the delegated `yield` results only for a direct call.
	if (transform_context.typeOnly) return call;
	if (found.arguments) {
		const name = get_arguments_name();
		const receives_arguments = {
			...generator,
			params: [b.id(name)],
			body: /** @type {AST.BlockStatement} */ (
				rename_function_context_arguments(generator.body, name)
			),
		};
		return b.call(b.member(receives_arguments, 'call'), b.this, b.id('arguments'));
	}
	if (found.this) {
		return b.call(b.member(generator, 'call'), b.this, ...call.arguments);
	}
	return call;
}

/**
 * Records whether `node` reads `this`, `arguments`, or `super` from the
 * function a generated closure sits in. An arrow shares all three with that
 * function; a nested function, class field initializer, or static block binds
 * its own.
 *
 * @param {AST.Node} node
 * @param {{ this: boolean, arguments: boolean, super: AST.Node | null }} found
 * @returns {void}
 */
function find_function_context_references(node, found) {
	// A JSX tag can read `this` too: `<this.Widget />`
	if (node.type === 'ThisExpression' || (node.type === 'JSXIdentifier' && node.name === 'this')) {
		found.this = true;
	} else if (
		(node.type === 'Identifier' && node.name === 'arguments') ||
		// and `arguments`, as the object of a member tag: `<arguments.Widget />`
		(node.type === 'JSXMemberExpression' &&
			node.object.type === 'JSXIdentifier' &&
			node.object.name === 'arguments')
	) {
		found.arguments = true;
	} else if (node.type === 'Super') {
		found.super ??= node;
	} else if (
		node.type === 'FunctionExpression' ||
		node.type === 'FunctionDeclaration' ||
		node.type === 'StaticBlock'
	) {
		return;
	}

	for (const child of child_nodes(node, node.type === 'PropertyDefinition' ? 'value' : undefined)) {
		find_function_context_references(child, found);
	}
}

/**
 * `node` with each `arguments` it reads from the function a generated closure
 * sits in renamed to the parameter the closure receives that object as. The
 * same functions bind their own `arguments` as in
 * `find_function_context_references`.
 *
 * @param {AST.Node} node
 * @param {string} name the parameter's name
 * @param {AST.Node | null} [parent]
 * @returns {AST.Node}
 */
function rename_function_context_arguments(node, name, parent = null) {
	if (node.type === 'Identifier') {
		return node.name === 'arguments' && is_reference(node, parent) ? { ...node, name } : node;
	}
	if (
		node.type === 'JSXMemberExpression' &&
		node.object.type === 'JSXIdentifier' &&
		node.object.name === 'arguments'
	) {
		return { ...node, object: { ...node.object, name } };
	}
	if (
		node.type === 'FunctionExpression' ||
		node.type === 'FunctionDeclaration' ||
		node.type === 'StaticBlock'
	) {
		return node;
	}

	/** @type {AST.TraversableAstNode} */
	let out = /** @type {AST.TraversableAstNode} */ (node);
	for (const key of Object.keys(node)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		if (key === 'value' && node.type === 'PropertyDefinition') continue;
		// Names, not references: a key that is not computed (a shorthand
		// property's key can be its value node too), and an enum member's name
		if (key === 'key' && !(/** @type {any} */ (node).computed)) continue;
		if (key === 'id' && /** @type {string} */ (node.type) === 'TSEnumMember') continue;
		const value = /** @type {AST.TraversableAstNode} */ (node)[key];
		/** @type {unknown} */
		let next = value;
		if (Array.isArray(value)) {
			const renamed = value.map((child) =>
				is_ast_node(child) ? rename_function_context_arguments(child, name, node) : child,
			);
			if (renamed.some((child, index) => child !== value[index])) next = renamed;
		} else if (is_ast_node(value)) {
			next = rename_function_context_arguments(value, name, node);
		}
		if (next !== value) {
			if (out === node) out = { ...out };
			out[key] = next;
		}
	}
	// `{ arguments }` keeps its key and reads the parameter
	if (out !== node && node.type === 'Property') out.shorthand = false;
	return /** @type {AST.Node} */ (out);
}

/**
 * `base`, or `base` with the first number after it that makes it a name no
 * identifier in `program` uses, so a declaration of it shadows nothing.
 *
 * @param {string} base
 * @param {AST.Node} program
 * @returns {string}
 */
function unused_name(base, program) {
	/** @type {Set<string>} */
	const names = new Set();
	/** @param {AST.Node} node */
	const collect = (node) => {
		if (node.type === 'Identifier' || node.type === 'JSXIdentifier') names.add(node.name);
		for (const child of child_nodes(node)) collect(child);
	};
	collect(program);
	let name = base;
	for (let index = 1; names.has(name); index++) name = `${base}${index}`;
	return name;
}

/**
 * Generated helper/statics metadata can be carried on function declarations,
 * variable declarations, object literal members, or export-safe expressions,
 * so helper expansion reads metadata from that broader set.
 *
 * @param {AST.Node} node
 * @returns {BaseNodeMetaData[]}
 */
function get_generated_component_metadata_list(node) {
	/** @type {BaseNodeMetaData[]} */
	const metas = [];
	/** @type {Set<AST.Node>} */
	const seen_nodes = new Set();
	/** @type {Set<BaseNodeMetaData>} */
	const seen_metas = new Set();

	/** @param {AST.Node} current */
	const visit = (current) => {
		if (seen_nodes.has(current)) {
			return;
		}

		seen_nodes.add(current);

		if (current.metadata?.generated_helpers || current.metadata?.generated_statics) {
			if (!seen_metas.has(current.metadata)) {
				seen_metas.add(current.metadata);
				metas.push(current.metadata);
			}
			return;
		}

		if (
			current.type === 'FunctionDeclaration' ||
			current.type === 'FunctionExpression' ||
			current.type === 'ArrowFunctionExpression'
		) {
			return;
		}

		for (const child of child_nodes(current)) {
			visit(child);
		}
	};

	visit(node);

	return metas;
}

/**
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {AST.Node | null | undefined} source_node
 * @param {boolean} [map_render_node_locations]
 * @param {boolean} [type_only]
 * @returns {AST.ReturnStatement}
 */
function create_component_return_statement(
	render_nodes,
	source_node,
	map_render_node_locations = true,
	type_only = false,
) {
	const cloned = render_nodes.map((node) =>
		map_render_node_locations ? clone_ast_node(node) : clone_ast_node(node, false),
	);

	return set_loc(
		b.return(build_return_expression(cloned, false, type_only) || create_null_literal()),
		source_node,
	);
}

/**
 * Statements can be passed through `build_render_statements` by reference, so
 * rewritten returns land on shallow copies; the returned array must be used in
 * place of the argument.
 *
 * @param {AST.Statement[]} statements
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {boolean} [type_only]
 * @returns {AST.Statement[]}
 */
function prepend_render_nodes_to_return_statements(statements, render_nodes, type_only = false) {
	if (render_nodes.length === 0) {
		return statements;
	}

	return statements.map((statement) =>
		prepend_render_nodes_to_return_statement(statement, render_nodes, false, type_only),
	);
}

/**
 * @template {AST.Node} T
 * @param {T} node
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {boolean} inside_nested_function
 * @param {boolean} [type_only]
 * @returns {T}
 */
function prepend_render_nodes_to_return_statement(
	node,
	render_nodes,
	inside_nested_function,
	type_only = false,
) {
	if (
		node.type === 'FunctionDeclaration' ||
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression'
	) {
		inside_nested_function = true;
	}

	if (!inside_nested_function && node.type === 'ReturnStatement') {
		return {
			...node,
			argument: combine_render_return_argument(render_nodes, node.argument, type_only),
		};
	}

	const source = /** @type {AST.TraversableAstNode} */ (node);
	let out = source;
	for (const key of Object.keys(source)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		const value = source[key];
		/** @type {unknown} */
		let walked = value;
		if (Array.isArray(value)) {
			let changed = false;
			const result = value.map((child) => {
				if (!is_ast_node(child)) return child;
				const next = prepend_render_nodes_to_return_statement(
					child,
					render_nodes,
					inside_nested_function,
					type_only,
				);
				if (next !== child) changed = true;
				return next;
			});
			if (changed) walked = result;
		} else if (is_ast_node(value)) {
			walked = prepend_render_nodes_to_return_statement(
				value,
				render_nodes,
				inside_nested_function,
				type_only,
			);
		}
		if (walked !== value) {
			if (out === source) out = { ...source };
			out[key] = walked;
		}
	}
	return /** @type {T} */ (out);
}

/**
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {AST.Expression | null | undefined} return_argument
 * @param {boolean} [type_only]
 * @returns {AST.Expression}
 */
function combine_render_return_argument(render_nodes, return_argument, type_only = false) {
	const combined = render_nodes.map((node) => clone_ast_node(node, false));

	if (return_argument != null && !is_null_literal(return_argument)) {
		combined.push(return_argument_to_render_node(return_argument));
	}

	return build_return_expression(combined, false, type_only) || create_null_literal();
}

/**
 * @param {AST.Expression | ESTreeJSX.JSXExpressionContainer} argument
 * @returns {ESTreeJSX.JSXRenderChild}
 */
function return_argument_to_render_node(argument) {
	if (
		argument?.type === 'JSXElement' ||
		argument?.type === 'JSXFragment' ||
		argument?.type === 'JSXExpressionContainer'
	) {
		return argument;
	}

	return to_jsx_expression_container(argument);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_null_literal(node) {
	return node?.type === 'Literal' && node.value == null;
}

/**
 * Whether a node is a raw-text `<script>` element: its body is `content`, as
 * written, and it has no children.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXJSXElement & { content: string }}
 */
export function is_raw_script_element(node) {
	return (
		node?.type === 'JSXElement' &&
		node.openingElement?.name?.type === 'JSXIdentifier' &&
		node.openingElement.name.name === 'script' &&
		typeof (/** @type {AST.TSRXJSXElement} */ (node).content) === 'string'
	);
}

/**
 * The output of a raw-text `<script>` element's body, in the form the target
 * renders exactly, on the client and from server HTML:
 *
 * - `'children'`: one string child, `<script>{"…"}</script>`.
 * - `'dangerouslySetInnerHTML'`: `<script dangerouslySetInnerHTML={{ __html: "…" }} />`.
 * - `'innerHTML'`: `<script innerHTML={"…"} />`.
 * - `'v-html'`: `<script v-html={"…"} />`.
 *
 * JSX text can't hold the body: a JSX compiler joins its lines and decodes its
 * character references. `null` for any other element, and for a body of only
 * whitespace, which renders as an empty script, as the formatter prints it.
 *
 * @param {AST.TSRXJSXElement} node
 * @param {NonNullable<JsxPlatform['jsx']['scriptBody']>} [form]
 * @returns {{ attributes: ESTreeJSX.JSXAttribute[], children: ESTreeJSX.JSXExpressionContainer[], selfClosing: boolean } | null}
 */
export function create_script_body(node, form = 'children') {
	if (!is_raw_script_element(node) || node.content.trim() === '') return null;
	const body = b.literal(node.content);
	if (form === 'children') {
		return { attributes: [], children: [b.jsx_expression_container(body)], selfClosing: false };
	}
	const value = form === 'dangerouslySetInnerHTML' ? b.object([b.init('__html', body)]) : body;
	return {
		attributes: [b.jsx_attribute(b.jsx_id(form), b.jsx_expression_container(value))],
		children: [],
		selfClosing: true,
	};
}

/**
 * @param {AST.TSRXJSXElement | AST.JSXStyleElement} node
 * @param {TransformContext} transform_context
 * @param {AST.Node[]} [raw_children]
 * @param {boolean} [in_jsx_child]
 * @returns {AST.TSRXJSXElement}
 */
function to_jsx_element(
	node,
	transform_context,
	raw_children = render_children(node),
	in_jsx_child = false,
) {
	if (node.type === 'JSXElement' && !node.metadata?.native_tsrx) {
		return node;
	}
	const source_opening = node.openingElement;
	const name = clone_jsx_name(source_opening.name);
	const attributes = transform_element_attributes_dispatch(
		source_opening.attributes || [],
		transform_context,
		/** @type {AST.TSRXJSXElement} */ (node),
	);
	const walked_children = render_children(node);
	let selfClosing = !!source_opening.selfClosing;
	let children;
	// A raw-text `<script>` body is `node.content`, printed in the form the
	// target renders exactly. The type-only editor TSX leaves it out: the
	// embedded TS document built from `scriptMappings` covers it there.
	const script_body = transform_context.typeOnly
		? null
		: create_script_body(
				/** @type {AST.TSRXJSXElement} */ (node),
				transform_context.platform.jsx?.scriptBody,
			);
	const child_transform = script_body
		? null
		: transform_context.platform.hooks?.transformElementChildren?.(
				/** @type {AST.TSRXJSXElement} */ (node),
				walked_children,
				raw_children,
				attributes,
				transform_context,
			);

	if (script_body) {
		attributes.push(...script_body.attributes);
		children = script_body.children;
		selfClosing = script_body.selfClosing;
	} else if (child_transform) {
		children = child_transform.children;
		if (typeof child_transform.selfClosing === 'boolean') {
			selfClosing = child_transform.selfClosing;
		}
	} else {
		children = create_element_children(walked_children, transform_context);
	}
	const has_unmappable_attribute = attributes.some(
		(attribute) => attribute?.metadata?.has_unmappable_value,
	);

	const opening_element_node = b.jsx_opening_element(
		name,
		attributes,
		selfClosing,
		source_opening.typeArguments,
	);
	if (source_opening.innerComments) {
		opening_element_node.innerComments = source_opening.innerComments;
	}
	const openingElement = has_unmappable_attribute
		? opening_element_node
		: set_loc(opening_element_node, node.openingElement || node);

	let closingElement = null;
	if (!selfClosing) {
		const authored_closing = node.closingElement;
		if (authored_closing) {
			// Clone from the actual closing name when there is one: a dynamic
			// tag's closing expression (`</{Tag}>`) has its own source positions,
			// which editor mappings need.
			closingElement = set_loc(
				b.jsx_closing_element(
					clone_jsx_name(authored_closing.name ?? name, authored_closing.name || authored_closing),
				),
				authored_closing,
			);
		} else if (transform_context.typeOnly && node.unclosed) {
			// A tag recovered as unclosed gets a closing tag with no mapping in the
			// type-only output, so that the code stays valid TSX: the editor shows
			// the parser's TSRX1001 or TSRX1002 alone, not TypeScript's TS17008 and
			// TS1005 on top of it (#978).
			closingElement = b.jsx_closing_element(unlocated_jsx_name(name));
			// The closing-tag mappings around it leave it out (`segments.js`).
			closingElement.metadata.recovered = true;
		} else {
			// Recovered unclosed tags have no authored close. Map the synthesized
			// name to the opening name token so rename/hover land on `span`, not
			// `<spa`, and leave the closing element itself unlocated so it does
			// not steal the opening `<` mapping.
			closingElement = b.jsx_closing_element(clone_jsx_name(name, source_opening.name));
		}
	}

	const element = set_loc(b.jsx_element_fresh(openingElement, closingElement, children), node);
	if (node.metadata?.dynamicElement === true) {
		// Keep lowered dynamic tags recognizable to scoped-CSS passes and the
		// static-hoist veto after the rebuild.
		element.metadata.dynamicElement = true;
	}
	if (transform_context.typeOnly && is_style_element(node)) {
		disable_style_anchor_verification(element);
	}
	return element;
}

/**
 * A copy of a JSX element name with no source location, so it gets no
 * mapping: the closing tag of a recovered unclosed element, which the source
 * doesn't have.
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @returns {ESTreeJSX.TSRXJSXOpeningElement['name']}
 */
function unlocated_jsx_name(name) {
	if (name.type === 'JSXMemberExpression') {
		return b.jsx_member(
			/** @type {ESTreeJSX.JSXIdentifier | ESTreeJSX.JSXMemberExpression} */ (
				unlocated_jsx_name(name.object)
			),
			b.jsx_id(name.property.name),
		);
	}
	if (name.type === 'JSXIdentifier' || name.type === 'Identifier') {
		return b.jsx_id(name.name);
	}
	return name;
}

/**
 * @param {AST.Node[]} children
 * @param {TransformContext} transform_context
 * @returns {AST.TSRXJSXElement['children']}
 */
function create_element_children(children, transform_context) {
	if (children.length === 0) {
		return [];
	}

	if (children.every(is_inline_element_child) && !children_contain_return_semantics(children)) {
		const saved_inside_element_child = transform_context.inside_element_child;
		transform_context.inside_element_child = true;
		try {
			return wrap_edge_whitespace(
				children.map((child) => to_jsx_child(child, transform_context)),
				true,
				transform_context.platform.jsx.textReading,
			);
		} finally {
			transform_context.inside_element_child = saved_inside_element_child;
		}
	}

	const saved_inside_element_child = transform_context.inside_element_child;
	transform_context.inside_element_child = true;
	try {
		return [statement_body_to_jsx_child(children, transform_context)];
	} finally {
		transform_context.inside_element_child = saved_inside_element_child;
	}
}

/**
 * @param {AST.Node[]} children
 * @returns {boolean}
 */
function children_contain_return_semantics(children) {
	return children.some(child_contains_return_semantics);
}

/**
 * A `return` in an `@if`, `@for`, `@switch` or `@try` body belongs to that
 * body (see `body_contains_top_level_return_value`).
 *
 * @param {unknown} node
 * @returns {boolean}
 */
function child_contains_return_semantics(node) {
	if (Array.isArray(node)) {
		return node.some(child_contains_return_semantics);
	}
	if (!node || typeof node !== 'object') {
		return false;
	}
	const ast_node = /** @type {Record<string, unknown>} */ (node);

	if (ast_node.type === 'ReturnStatement') {
		return true;
	}

	if (
		ast_node.type === 'FunctionDeclaration' ||
		ast_node.type === 'FunctionExpression' ||
		ast_node.type === 'ArrowFunctionExpression' ||
		is_jsx_control_flow_expression(/** @type {AST.Node} */ (node))
	) {
		return false;
	}

	for (const key of Object.keys(ast_node)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		if (child_contains_return_semantics(ast_node[key])) {
			return true;
		}
	}

	return false;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXRenderChild}
 */
function is_inline_element_child(node) {
	return !!node && is_render_child_node(node);
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function statement_body_to_jsx_child(body_nodes, transform_context) {
	return to_jsx_expression_container(
		b.call(b.arrow([], b.block(build_render_statements(body_nodes, true, transform_context)))),
	);
}

/**
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function create_local_statement_component_name(transform_context) {
	transform_context.local_statement_component_index += 1;
	return `StatementBodyHook${transform_context.local_statement_component_index}`;
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {Map<string, AST.Identifier>} available_bindings
 * @returns {AST.Identifier[]}
 */
function get_referenced_helper_bindings(body_nodes, available_bindings) {
	/** @type {AST.Identifier[]} */
	const helper_bindings = [];
	/** @type {Map<string, AST.Identifier>} */
	const local_bindings = new Map();
	/** @type {Map<string, AST.Identifier>} */
	const candidate_bindings = new Map();
	/** @type {Set<string>} */
	const referenced_bindings = new Set();

	for (const node of body_nodes) {
		collect_statement_bindings(node, local_bindings);
	}

	for (const [name, binding] of available_bindings) {
		if (!local_bindings.has(name)) candidate_bindings.set(name, binding);
	}

	for (const node of body_nodes) {
		references_scope_bindings(node, candidate_bindings, referenced_bindings);
	}

	for (const [name, binding] of available_bindings) {
		if (referenced_bindings.has(name)) helper_bindings.push(binding);
	}

	return helper_bindings;
}

/**
 * Wraps a list of body nodes into a generated component and returns the
 * element that renders it. Inside a component the helper is declared once at
 * module scope; elsewhere its declaration comes back in `setup_statements`,
 * with props typed through `typeof` aliases of the captured bindings.
 *
 * @param {AST.Node[]} body_nodes
 * @param {AST.NodeWithLocation | undefined} source_node
 * @param {TransformContext} transform_context
 * @param {{ transientBindings?: Set<string> }} [options]
 * @returns {{ setup_statements: AST.Statement[], component_element: AST.TSRXJSXElement }}
 */
export function create_hook_safe_helper(body_nodes, source_node, transform_context, options = {}) {
	// A local helper state can't reach module level, so the helper is declared
	// in place, as outside a component. Inside a component it still takes the
	// component's prefix (see `create_helper_component_id`).
	const helper_state = transform_context.helper_state?.local
		? null
		: transform_context.helper_state;
	const component_id = create_helper_component_id(transform_context);
	const helper_bindings = get_referenced_helper_bindings(
		body_nodes,
		transform_context.available_bindings,
	);
	const transient_bindings = options.transientBindings ?? new Set();
	const aliases = helper_state
		? []
		: helper_bindings.map((binding) =>
				transient_bindings.has(binding.name)
					? null
					: create_helper_type_alias_declaration(component_id, binding),
			);
	const props_type =
		helper_bindings.length > 0 && !helper_state
			? create_helper_props_type_literal(helper_bindings, aliases)
			: null;
	const params =
		helper_bindings.length > 0
			? [
					props_type !== null
						? create_typed_helper_props_pattern(helper_bindings, props_type, transient_bindings)
						: create_helper_props_pattern(helper_bindings, transient_bindings),
				]
			: [];

	const saved_bindings = transform_context.available_bindings;
	transform_context.available_bindings = new Map(saved_bindings);

	const helper_fn = b.function(
		clone_identifier(component_id),
		params,
		b.block(build_render_statements(body_nodes, true, transform_context)),
	);
	helper_fn.metadata.is_method = false;

	transform_context.available_bindings = saved_bindings;

	const component_element = create_helper_component_element(
		component_id,
		helper_bindings,
		source_node,
		{
			mapWrapper: false,
			mapBindingNames: false,
			mapBindingValues: false,
		},
	);

	if (!helper_state) {
		const declaration = create_helper_declaration(
			component_id,
			helper_fn,
			source_node,
			transform_context,
		);
		const local_state = transform_context.helper_state;
		if (
			local_state?.component &&
			helper_captures_nothing(
				body_nodes,
				helper_bindings,
				transient_bindings,
				source_node,
				local_state.component,
			)
		) {
			// Declared once beside the component, as at module level, rather than
			// in its setup, where each instance would define it again.
			local_state.helpers.push(declaration);
			transform_context.has_local_helpers = true;
			return { setup_statements: [], component_element };
		}
		return {
			setup_statements: [
				...aliases.flatMap((alias) => (alias ? [alias.declaration] : [])),
				declaration,
			],
			component_element,
		};
	}

	helper_state.helpers.push(
		create_helper_declaration(component_id, helper_fn, source_node, transform_context),
	);
	return {
		setup_statements: [],
		component_element,
	};
}

/**
 * @param {AST.Identifier} helper_id
 * @param {AST.FunctionExpression} helper_fn
 * @param {AST.NodeWithLocation | undefined} source_node
 * @param {TransformContext} transform_context
 * @returns {AST.Statement}
 */
function create_helper_declaration(helper_id, helper_fn, source_node, transform_context) {
	const declaration = create_helper_function_declaration_from_expression(helper_id, helper_fn);
	const hook = transform_context.platform.hooks?.wrapHelperComponent;
	return hook ? hook(declaration, helper_id, transform_context, source_node) : declaration;
}

/**
 * @param {AST.Identifier} helper_id
 * @param {AST.Identifier} binding
 * @returns {{ id: AST.Identifier, declaration: AST.VariableDeclaration }}
 */
function create_helper_type_alias_declaration(helper_id, binding) {
	const alias_id = create_generated_identifier(`_tsrx_${helper_id.name}_${binding.name}`);

	return {
		id: alias_id,
		declaration: b.const(clone_identifier(alias_id), create_generated_identifier(binding.name)),
	};
}

/**
 * @param {AST.Identifier[]} bindings
 * @param {({ id: AST.Identifier } | null)[]} aliases
 * @returns {AST.TSTypeLiteral}
 */
function create_helper_props_type_literal(bindings, aliases) {
	return b.ts_type_literal(
		bindings.map((binding, i) =>
			b.ts_property_signature(
				create_generated_identifier(binding.name),
				b.ts_type_annotation(
					aliases[i]
						? b.ts_type_query(
								clone_identifier(/** @type {{ id: AST.Identifier }} */ (aliases[i]).id),
							)
						: b.ts_keyword_type('any'),
				),
			),
		),
	);
}

/**
 * @param {AST.Identifier[]} bindings
 * @param {AST.TSTypeLiteral} props_type
 * @param {Set<string>} [mapped_bindings]
 * @returns {AST.ObjectPattern}
 */
function create_typed_helper_props_pattern(bindings, props_type, mapped_bindings = new Set()) {
	const pattern = create_helper_props_pattern(bindings, mapped_bindings);
	pattern.typeAnnotation = b.ts_type_annotation(props_type);
	return pattern;
}

/**
 * @param {AST.Identifier} helper_id
 * @param {AST.FunctionExpression} helper_fn
 * @returns {AST.FunctionDeclaration}
 */
function create_helper_function_declaration_from_expression(helper_id, helper_fn) {
	const declaration = set_loc(
		b.function_declaration(
			clone_identifier(helper_id),
			helper_fn.params,
			helper_fn.body,
			helper_fn.async,
			helper_fn.typeParameters,
		),
		helper_fn,
	);
	declaration.generator = helper_fn.generator;
	declaration.metadata = { ...(helper_fn.metadata || {}), path: helper_fn.metadata?.path || [] };
	return declaration;
}

/**
 * The source span covering a body, for stamping onto the nodes generated from
 * it. Undefined when the body carries no usable positions.
 *
 * @param {AST.Node[]} body_nodes
 * @returns {AST.NodeWithLocation | undefined}
 */
function get_body_source_node(body_nodes) {
	const first = body_nodes[0];
	const last = body_nodes[body_nodes.length - 1];

	if (has_location(first) && has_location(last)) {
		return {
			start: first.start,
			end: last.end,
			loc: {
				start: first.loc.start,
				end: last.loc.end,
			},
		};
	}

	return has_location(first) ? first : undefined;
}

/**
 * Retype a directive expression node (`JSXIfExpression`, …) to the statement
 * form its `statementType` names, so statement-shaped code paths can consume it.
 *
 * @overload
 * @param {AST.JSXIfExpression | AST.IfStatement} node
 * @returns {AST.IfStatement}
 */
/**
 * @overload
 * @param {AST.JSXForExpression | AST.ForOfStatement} node
 * @returns {AST.ForOfStatement}
 */
/**
 * @overload
 * @param {AST.JSXSwitchExpression | AST.SwitchStatement} node
 * @returns {AST.SwitchStatement}
 */
/**
 * @overload
 * @param {AST.JSXTryExpression | AST.TryStatement} node
 * @returns {AST.TryStatement}
 */
/**
 * @param {AST.Node} node
 * @returns {AST.Node}
 */
function jsx_control_expression_to_statement(node) {
	const statement_type = /** @type {AST.JSXTemplateDirective} */ (node).statementType;
	if (!statement_type) return node;
	return /** @type {AST.Node} */ ({ ...node, type: statement_type });
}

/**
 * @param {AST.JSXCodeBlock} node
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function get_jsx_code_block_body_nodes(node, transform_context) {
	if (!node.render) {
		return node.body || [];
	}

	// Scoped styles were collected, stamped, and stripped by the pre-pass;
	// style `ref` setup statements already sit at the end of `body`.
	return [...(node.body || []), node.render];
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.NativeTSRXNode}
 */
function is_native_tsrx_node(node) {
	return (
		node?.type === 'JSXCodeBlock' ||
		((node?.type === 'JSXElement' ||
			node?.type === 'JSXFragment' ||
			node?.type === 'JSXStyleElement') &&
			!!node.metadata?.native_tsrx)
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.IfStatement | AST.JSXIfExpression}
 */
function is_if_control_node(node) {
	return node?.type === 'IfStatement' || node?.type === 'JSXIfExpression';
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXRenderChild}
 */
function is_render_child_node(node) {
	if (!node) return false;

	switch (node.type) {
		case 'JSXElement':
		case 'JSXFragment':
		case 'JSXExpressionContainer':
		case 'JSXSpreadChild':
		case 'JSXText':
		case 'JSXIfExpression':
		case 'JSXForExpression':
		case 'JSXSwitchExpression':
		case 'JSXTryExpression':
			return true;
		case 'IfStatement':
			return is_template_if_node(node);
		case 'ForOfStatement':
			return is_template_for_of_node(node);
		case 'SwitchStatement':
			return is_template_switch_node(node);
		case 'TryStatement':
			return is_template_try_node(node);
		default:
			return false;
	}
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.SwitchStatement | AST.JSXSwitchExpression}
 */
function is_switch_control_node(node) {
	return node?.type === 'SwitchStatement' || node?.type === 'JSXSwitchExpression';
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TryStatement | AST.JSXTryExpression}
 */
function is_try_control_node(node) {
	return node?.type === 'TryStatement' || node?.type === 'JSXTryExpression';
}

/**
 * Wrap the inline whitespace at a fragment/element's content edges in `{' '}`
 * containers. A bare leading/trailing space is fragile: once the output is
 * line-wrapped (by prettier or the host JSX compiler) it becomes newline-adjacent
 * and is trimmed away, dropping a significant space. Whitespace BETWEEN siblings
 * stays bare text — it is not at an edge and is preserved as-is. Only spaces/tabs
 * are pulled out; whitespace runs containing a newline are layout indentation and
 * are left for the host compiler to collapse. Returns `nodes` itself when there is
 * nothing to wrap.
 *
 * An element's only child, when it is text with whitespace at an edge, prints
 * as one literal instead (`{' a '}`), so the element still gets one string:
 * `<textarea>`, `<title>` and a component that takes `children: string` need
 * one (#1368). The literal is the text as the target's compiled JSX reads it
 * (`reading`, the platform's `jsx.textReading`). See `only_text_value` for
 * the text that is still split. A fragment's only text is split too, which
 * keeps the fragment.
 */
/**
 * @overload
 * @param {ESTreeJSX.JSXRenderChild[]} nodes
 * @param {boolean} [in_element] whether `nodes` are an element's children
 * @param {JsxTextReading} [reading]
 * @returns {ESTreeJSX.JSXRenderChild[]}
 */
/**
 * @overload
 * @param {ESTreeJSX.JSXElement['children']} nodes
 * @param {boolean} [in_element]
 * @param {JsxTextReading} [reading]
 * @returns {ESTreeJSX.JSXElement['children']}
 */
/**
 * @overload
 * @param {ESTreeJSX.JSXTransformChild[]} nodes
 * @param {boolean} [in_element]
 * @param {JsxTextReading} [reading]
 * @returns {ESTreeJSX.JSXTransformChild[]}
 */
/**
 * @param {ESTreeJSX.JSXTransformChild[]} nodes
 * @param {boolean} [in_element]
 * @param {JsxTextReading} [reading]
 * @returns {ESTreeJSX.JSXTransformChild[]}
 */
export function wrap_edge_whitespace(nodes, in_element = false, reading = {}) {
	const length = nodes.length;
	if (length === 0) {
		return nodes;
	}

	const first = nodes[0];
	const last = nodes[length - 1];
	if (first?.type !== 'JSXText' && last?.type !== 'JSXText') {
		return nodes;
	}

	const value =
		in_element && length === 1 && first.type === 'JSXText' && only_text_value(first, reading);
	if (typeof value === 'string') {
		// The container takes the text's location, which the editor maps
		// (`segments.js`)
		const container = to_jsx_expression_container(b.literal(value));
		container.metadata.text_literal = true;
		return [set_loc(container, first)];
	}

	/** @type {ESTreeJSX.JSXTransformChild[]} */
	const out = [];
	let wrapped = false;
	for (let i = 0; i < length; i++) {
		const node = nodes[i];
		const at_start = i === 0;
		const at_end = i === length - 1;
		if (!node || node.type !== 'JSXText' || (!at_start && !at_end)) {
			out.push(node);
			continue;
		}
		// The whitespace is read from the text as written, which the output
		// prints, and taken off both forms of the text: spaces and tabs are the
		// same in each.
		let value = /** @type {string} */ (node.value);
		let raw = node.raw;
		let lead_length = 0;
		if (at_start) {
			const lead = LEADING_INLINE_WHITESPACE.exec(raw);
			if (lead && !is_newline_char(raw[lead[0].length])) {
				out.push(to_jsx_expression_container(b.literal(lead[0]), node));
				lead_length = lead[0].length;
				value = value.slice(lead_length);
				raw = raw.slice(lead_length);
			}
		}
		/** @type {ESTreeJSX.JSXExpressionContainer | null} */
		let trailing = null;
		let trail_length = 0;
		if (at_end) {
			const trail = trailing_inline_whitespace(raw);
			if (trail && !is_newline_char(raw[raw.length - trail - 1])) {
				trailing = to_jsx_expression_container(b.literal(raw.slice(raw.length - trail)), node);
				trail_length = trail;
				value = value.slice(0, value.length - trail_length);
				raw = raw.slice(0, raw.length - trail_length);
			}
		}
		if (lead_length || trail_length) wrapped = true;
		if (raw !== '') {
			// The text keeps the location of what is left of it, which `@`
			// completions map from (`segments.js`)
			out.push(
				b.jsx_text(
					value,
					raw,
					has_location(node) ? inner_text_location(node, lead_length, trail_length) : undefined,
				),
			);
		}
		if (trailing) {
			out.push(trailing);
		}
	}
	return wrapped ? out : nodes;
}

/**
 * The string an element's only text gives the element, for a text the split
 * pulls a space or tab off an edge of, or `null`, which keeps the split edges.
 * The string is the text as the target's compiled JSX reads it (`reading`).
 * By default that's how TypeScript, esbuild and oxc read it for React, Preact
 * and Hono: the value the parser decoded, with the lines of a text that spans
 * lines trimmed and joined with a space (`joined_lines`). vue-jsx-vapor keeps
 * the lines (`kept_lines`). On Solid the literal joins them as JSX does too,
 * which isn't how Solid's compiler reads JSX text: it doesn't trim the spaces
 * and tabs before a line break, so one space is left where they end the last
 * line, and it turns each run of whitespace into one space. Solid's and Vue's
 * compilers read some other texts differently too (`&lang;`, a decoded line
 * feed at the text's start or end), and render the literal as written. A text
 * keeps the split when the literal could differ from that reading:
 *
 * - whitespace other than spaces and tabs in a text that spans lines: the
 *   compilers trim it at a line's edge differently (TypeScript and esbuild
 *   trim a non-breaking space there, SWC and Babel don't; TypeScript and oxc
 *   trim U+200B, which isn't in `\s`, and esbuild, SWC and Babel don't),
 *   and a reference to whitespace at a line break
 *   (`trimmed_differently_at_line_break`)
 * - an `&#` that doesn't start a short decimal or lowercase-hex reference
 *   ending in `;`, which the parser reads differently (esbuild and oxc read
 *   `&#+65;` as `A`; the parser decodes `&#X41;`, which they leave as
 *   written)
 * - with `html`, where the compiler reads JSX text as HTML: a name the parser
 *   doesn't decode (`&check;`, which HTML has and XHTML doesn't) or an `&`
 *   before a name without `;` (`&copy`), which HTML can decode and the
 *   literal keeps as written, and whitespace other than spaces, tabs and line
 *   breaks, which Solid's compiler turns into a space
 * - a reference to, or a character that is, a control character other than a
 *   tab or a line feed (a CR that isn't before a line feed, which Solid's
 *   compiler drops, and `&#128;`, which an HTML template reads as `€`), a
 *   lone surrogate, which oxc leaves as written, or U+2028, U+2029 or U+FEFF,
 *   which the literal would print as is: JavaScript reads the first two as
 *   line breaks where the source map doesn't
 *
 * @param {ESTreeJSX.JSXText} text
 * @param {JsxTextReading} reading
 * @returns {string | null}
 */
function only_text_value(text, reading) {
	const { raw, value } = text;
	const lead = LEADING_INLINE_WHITESPACE.exec(raw)?.[0].length ?? 0;
	const trail = trailing_inline_whitespace(raw);
	if (
		!(lead && !is_newline_char(raw[lead])) &&
		!(trail && !is_newline_char(raw[raw.length - trail - 1]))
	) {
		return null;
	}
	const lines = /[\n\r]/.test(raw);
	if (/[^\S \t\n\r]/.test(raw) && (lines || reading.html)) return null;
	if (/&#(?!\d{1,6};|x[\da-fA-F]{1,5};)/.test(raw)) return null;
	if (reading.html && raw.replace(REFERENCE_OR_PLAIN_AMPERSAND, '').includes('&')) return null;
	if (/[\0-\x08\v-\x1f\x7f-\x9f\u2028\u2029\ufeff]|\p{Cs}/u.test(value)) return null;
	const offsets = value_offsets(raw, value, !!reading.html);
	if (!offsets) return null;
	if (!lines) return value;
	if (trimmed_differently_at_line_break(raw, value, offsets)) return null;
	return reading.lines === 'keep'
		? kept_lines(raw, value, offsets)
		: joined_lines(raw, value, offsets);
}

/**
 * Where each position in `raw`, the text as written, is in `value`, the text
 * the parser decoded, or `null`, with `html`, when the parser left a name as
 * written. Every `&#` in `raw` starts a short reference, which the parser
 * decodes, and each `&` before a name starts a reference that it decodes to
 * its one character or leaves as written, or no reference at all. Walk both
 * texts once, finding where each reference went in `value`: a name left as
 * written is still there, unless it's `&amp;`, which the parser always
 * decodes, to the one character that starts it. The parser reads a CRLF as a
 * line feed.
 *
 * @param {string} raw
 * @param {string} value
 * @param {boolean} html
 * @returns {number[] | null}
 */
function value_offsets(raw, value, html) {
	/** @type {number[]} */
	const offsets = [];
	let at = 0;
	/** @param {number} end */
	const plain = (end) => {
		for (let i = offsets.length; i < end; i++) {
			offsets.push(at);
			if (raw[i] !== '\r' || raw[i + 1] !== '\n') at++;
		}
	};
	for (const match of raw.matchAll(/&(?:([A-Za-z][A-Za-z\d]*)|#(\d+)|#x([\da-fA-F]+));/g)) {
		plain(match.index);
		offsets.push(at);
		if (match[1] === undefined) {
			const code = match[2] === undefined ? parseInt(match[3], 16) : Number(match[2]);
			at += String.fromCodePoint(code).length;
		} else if (match[1] !== 'amp' && value.startsWith(match[0], at)) {
			if (html) return null;
			at += match[0].length;
		} else {
			at += 1;
		}
		// A reference holds no whitespace, which is all that is sliced at
		while (offsets.length < match.index + match[0].length) offsets.push(at);
	}
	plain(raw.length);
	offsets.push(at);
	return at === value.length ? offsets : null;
}

/**
 * Whether the compilers trim a text over lines differently at one of its line
 * breaks: past the spaces and tabs next to it, there's a U+200B, which
 * TypeScript and oxc trim and esbuild, SWC and Babel don't, or a reference to
 * whitespace (`&#32;`, `&#10;`). JSX trims a line as written, so it keeps
 * such a reference, and so does the literal; SWC and Babel trim a line after
 * they decode it, and vue-jsx-vapor the whitespace at a text's start or end,
 * so they drop it from the split text. One pass over each line break's
 * neighbours, so a long run of whitespace takes linear time.
 *
 * @param {string} raw
 * @param {string} value
 * @param {number[]} offsets `value_offsets`
 * @returns {boolean}
 */
function trimmed_differently_at_line_break(raw, value, offsets) {
	/** @param {string | undefined} char */
	const trimmed = (char) => char === ' ' || char === '\t' || char === '\u200b';
	for (let line_break = raw.indexOf('\n'); line_break !== -1;) {
		let before = raw[line_break - 1] === '\r' ? line_break - 1 : line_break;
		let after = line_break + 1;
		while (trimmed(raw[before - 1])) if (raw[--before] === '\u200b') return true;
		while (trimmed(raw[after])) if (raw[after++] === '\u200b') return true;
		if (raw[before - 1] === ';' && /\s/.test(value[offsets[before] - 1])) return true;
		if (raw[after] === '&' && /\s/.test(value[offsets[after]] ?? '')) return true;
		line_break = raw.indexOf('\n', after);
	}
	return false;
}

/**
 * The length of the spaces and tabs at the end of `text`, found from its end:
 * a regular expression ending in `$` tries each start in a long run.
 *
 * @param {string} text
 * @returns {number}
 */
function trailing_inline_whitespace(text) {
	let length = 0;
	while (text[text.length - 1 - length] === ' ' || text[text.length - 1 - length] === '\t') {
		length++;
	}
	return length;
}

/**
 * A text that spans lines as JSX reads it (TypeScript's, esbuild's and oxc's
 * transforms): each line loses the spaces and tabs that touch a line break, a
 * line with nothing else is left out, and the rest join with a space. That
 * happens to the text as written, so a decoded space or line feed (`&#32;`,
 * `&#10;`) stays.
 *
 * @param {string} raw
 * @param {string} value
 * @param {number[]} offsets `value_offsets`
 * @returns {string}
 */
function joined_lines(raw, value, offsets) {
	/** @type {string[]} */
	const parts = [];
	const line_break = /\r?\n/g;
	let start = 0;
	for (;;) {
		const found = line_break.exec(raw);
		let end = found ? found.index : raw.length;
		let from = start;
		if (start > 0) while (from < end && (raw[from] === ' ' || raw[from] === '\t')) from++;
		if (found) while (end > from && (raw[end - 1] === ' ' || raw[end - 1] === '\t')) end--;
		if (/[^ \t]/.test(raw.slice(from, end))) parts.push(value.slice(offsets[from], offsets[end]));
		if (!found) return parts.join(' ');
		start = line_break.lastIndex;
	}
}

/**
 * A text that spans lines as vue-jsx-vapor reads it: its lines as written,
 * CRLFs too, without the whitespace at its start or end that holds a line
 * break.
 *
 * @param {string} raw
 * @param {string} value
 * @param {number[]} offsets `value_offsets`
 * @returns {string}
 */
function kept_lines(raw, value, offsets) {
	const lead = /^[ \t\r\n]*/.exec(raw)?.[0] ?? '';
	let trail = raw.length;
	while (/[ \t\r\n]/.test(raw[trail - 1] ?? '')) trail--;
	let start = lead.includes('\n') ? lead.length : 0;
	const end = raw.includes('\n', trail) ? trail : raw.length;
	let out = '';
	for (let crlf = raw.indexOf('\r\n', start); crlf !== -1 && crlf < end;) {
		out += value.slice(offsets[start], offsets[crlf]) + '\r\n';
		start = crlf + 2;
		crlf = raw.indexOf('\r\n', start);
	}
	return out + value.slice(offsets[start], offsets[end]);
}

/**
 * The location of a text from `lead` characters after its start to `trail`
 * characters before its end, where neither run holds a line break.
 *
 * @param {AST.NodeWithLocation} node
 * @param {number} lead
 * @param {number} trail
 * @returns {AST.NodeWithLocation}
 */
function inner_text_location(node, lead, trail) {
	const { start, end } = node.loc;
	return {
		start: node.start + lead,
		end: node.end - trail,
		loc: {
			start: { line: start.line, column: start.column + lead },
			end: { line: end.line, column: end.column - trail },
		},
	};
}

/**
 * @overload
 * @param {AST.TSRXRenderChild} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderChild}
 */
/**
 * @overload
 * @param {AST.Node} node
 * @param {TransformContext} transform_context
 * @returns {AST.Node}
 */
/**
 * @param {AST.Node} node
 * @param {TransformContext} transform_context
 * @returns {AST.Node}
 */
function to_jsx_child(node, transform_context) {
	if (!node) return node;
	return keep_directives(lower_render_child(node, transform_context), node);
}

/**
 * @param {AST.Node} node
 * @param {TransformContext} transform_context
 * @returns {AST.Node}
 */
function lower_render_child(node, transform_context) {
	switch (node.type) {
		case 'JSXElement':
			if (is_native_tsrx_node(node)) {
				return to_jsx_element(node, transform_context, node.children || [], true);
			}
			return node;
		case 'JSXFragment':
			if (is_native_tsrx_node(node)) {
				return tsrx_node_to_jsx_expression(node, transform_context, true);
			}
			return node;
		case 'JSXIfExpression':
		case 'IfStatement':
			if (node.type === 'IfStatement' && !is_template_if_node(node)) {
				return node;
			}
			if (node.metadata?.generated_loop_skip_if) {
				return node;
			}
			return (
				transform_context.platform.hooks?.controlFlow?.ifStatement ?? if_statement_to_jsx_child
			)(jsx_control_expression_to_statement(node), transform_context);
		case 'JSXForExpression':
			if (node.statementType !== 'ForOfStatement') {
				error(
					TSRX_ERRORS.FOR_OF_ONLY,
					transform_context.filename,
					node,
					transform_context.errors,
					transform_context.comments,
				);
				return to_jsx_expression_container(create_null_literal(), node);
			}
			return (
				transform_context.platform.hooks?.controlFlow?.forOf ?? for_of_statement_to_jsx_child
			)(jsx_control_expression_to_statement(node), transform_context);
		case 'ForOfStatement':
			if (!is_template_for_of_node(node)) {
				return node;
			}
			return (
				transform_context.platform.hooks?.controlFlow?.forOf ?? for_of_statement_to_jsx_child
			)(node, transform_context);
		case 'JSXSwitchExpression':
		case 'SwitchStatement':
			if (node.type === 'SwitchStatement' && !is_template_switch_node(node)) {
				return node;
			}
			return (
				transform_context.platform.hooks?.controlFlow?.switchStatement ??
				switch_statement_to_jsx_child
			)(jsx_control_expression_to_statement(node), transform_context);
		case 'JSXTryExpression':
		case 'TryStatement':
			if (node.type === 'TryStatement' && !is_template_try_node(node)) {
				return node;
			}
			return (
				transform_context.platform.hooks?.controlFlow?.tryStatement ?? try_statement_to_jsx_child
			)(jsx_control_expression_to_statement(node), transform_context);
		default:
			return node;
	}
}

/**
 * Lower a native TSRX fragment body to a JSX expression.
 * Children have already been parsed and transformed through the normal TSRX
 * JSX element/text/control-flow visitors.
 *
 * @param {AST.TSRXJSXElement | AST.TSRXJSXFragment} node
 * @param {TransformContext} transform_context
 * @param {boolean} [in_jsx_child]
 * @returns {AST.Expression | ESTreeJSX.JSXExpressionContainer}
 */
function tsrx_node_to_jsx_expression(node, transform_context, in_jsx_child = false) {
	const children = render_children(node).filter((child) => child.type !== 'EmptyStatement');

	/** @type {AST.Expression | null} */
	let expression = null;
	if (children.length === 0) {
		// An empty fragment is a real value: keep it as `<></>` in BOTH child and
		// expression position. Lowering it to a bare `null` in expression position
		// (e.g. `let b = <></>`) drops the author's fragment and changes its type;
		// `<></>` is a valid value and keeps the to_ts/runtime view faithful.
		expression = set_loc(b.jsx_fragment([]), has_location(node) ? node : undefined);
	} else if (
		children.length === 1 &&
		(is_empty_jsx_fragment(children[0]) ||
			(children[0]?.type === 'JSXFragment' && is_authored_native_fragment(node)))
	) {
		// `<><X></></>` — a fragment whose only child is a fragment. The generic
		// single-child collapse below would unwrap it to the bare inner fragment,
		// dropping the outer fragment the author wrote. Keep both levels. (`<><></></>`
		// is kept regardless; a non-empty inner is only kept for an authored outer, so
		// a generated wrapper still collapses.)
		expression = set_loc(b.jsx_fragment(children), has_location(node) ? node : undefined);
	} else {
		expression = return_value_body_to_expression(children, node, transform_context);
	}

	if (!expression) {
		if (children.every(is_inline_element_child) && !children_contain_return_semantics(children)) {
			const saved_inside_element_child = transform_context.inside_element_child;
			transform_context.inside_element_child = true;
			try {
				const render_nodes = wrap_edge_whitespace(
					children.map((child) => to_jsx_child(child, transform_context)),
				);
				expression =
					build_return_expression(render_nodes, in_jsx_child, transform_context.typeOnly) ||
					create_null_literal();
			} finally {
				transform_context.inside_element_child = saved_inside_element_child;
			}
		} else {
			expression = statement_body_to_jsx_child(children, transform_context).expression;
		}
	}

	if (in_jsx_child && expression.type !== 'JSXElement' && expression.type !== 'JSXFragment') {
		return to_jsx_expression_container(expression, node);
	}

	return expression;
}

/**
 * Explicit return values inside expression-position native templates are JavaScript
 * values, so keep them out of platform render control flow.
 *
 * @param {AST.Node[]} body_nodes
 * @param {AST.Node | null | undefined} source_node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression | null}
 */
export function return_value_body_to_expression(body_nodes, source_node, transform_context) {
	if (!body_contains_top_level_return_value(body_nodes)) return null;

	if (body_nodes.length === 1) {
		const expression = return_value_statement_to_expression(body_nodes[0], transform_context);
		if (expression) return expression;
	}

	return create_statement_iife(
		/** @type {AST.Statement[]} */ (body_nodes),
		source_node,
		transform_context,
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression | null}
 */
function return_value_statement_to_expression(node, transform_context) {
	if (node?.type === 'ReturnStatement' && node.argument != null) {
		return node.argument;
	}

	if (is_if_control_node(node)) {
		return return_value_if_statement_to_conditional_expression(node, transform_context);
	}

	return null;
}

/**
 * A `return` in an `@if`, `@for`, `@switch` or `@try` body belongs to that
 * body, whose check reports it (TSRX2002, TSRX2005, TSRX2009, TSRX2001), so
 * the directive is lowered like any other.
 *
 * @param {AST.Node | AST.Node[] | null | undefined} node
 * @returns {boolean}
 */
function body_contains_top_level_return_value(node) {
	if (!node) return false;

	if (Array.isArray(node)) {
		return node.some(body_contains_top_level_return_value);
	}

	// A `return` already reported, as in a code block beside the directive,
	// isn't a value either.
	if (node.type === 'ReturnStatement') {
		return node.argument != null && !is_reported_template_return(node);
	}

	if (
		node.type === 'FunctionDeclaration' ||
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression' ||
		node.type === 'ClassDeclaration' ||
		node.type === 'ClassExpression' ||
		is_jsx_control_flow_expression(node)
	) {
		return false;
	}

	for (const child of child_nodes(node)) {
		if (body_contains_top_level_return_value(child)) {
			return true;
		}
	}

	return false;
}

/**
 * @param {AST.Statement[]} body_nodes
 * @param {AST.Node | null | undefined} source_node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression}
 */
function create_statement_iife(body_nodes, source_node, transform_context) {
	return set_generated_expression_loc(
		b.call(b.arrow([], b.block(body_nodes))),
		source_node,
		transform_context,
	);
}

/**
 * @param {AST.Expression} node
 * @param {AST.Node | null | undefined} source_node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression}
 */
function set_generated_expression_loc(node, source_node, transform_context) {
	if (transform_context?.typeOnly || !has_location(source_node)) return node;
	return setLocation(node, source_node);
}

/**
 * @returns {AST.UnaryExpression}
 */
function create_undefined_expression() {
	return b.unary('void', b.literal(0));
}

/**
 * @param {AST.Node | null | undefined} node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression | null}
 */
function return_value_block_to_expression(node, transform_context) {
	const body = node?.type === 'BlockStatement' ? node.body : node ? [node] : [];
	if (body.length !== 1) return null;

	return return_value_statement_to_expression(body[0], transform_context);
}

/**
 * @param {AST.Node | null | undefined} node
 * @param {TransformContext} [transform_context]
 * @returns {AST.Expression | null}
 */
function return_value_if_statement_to_conditional_expression(node, transform_context) {
	if (!is_if_control_node(node)) return null;

	const consequent = return_value_block_to_expression(node.consequent, transform_context);
	if (!consequent) return null;

	/** @type {AST.Expression} */
	let alternate = create_undefined_expression();
	if (node.alternate) {
		const lowered = return_value_block_to_expression(node.alternate, transform_context);
		if (!lowered) return null;
		alternate = lowered;
	}

	return set_generated_expression_loc(
		b.conditional(node.test, consequent, alternate),
		node,
		transform_context,
	);
}

/**
 * @param {AST.IfStatement | AST.JSXIfExpression} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
export function if_statement_to_jsx_child(node, transform_context) {
	const render_if_statement = create_render_if_statement(node, transform_context);
	const conditional_expression = render_if_statement_to_conditional_expression(render_if_statement);
	if (conditional_expression) {
		// `@if` / `@else` are lowered away: the directive becomes a ternary and
		// the clause becomes its alternate, so neither keyword has a counterpart
		// in the output. Anchor the ternary on `@if` and its alternate on
		// `@else` — `node` is the AUTHORED directive here, before
		// `create_render_if_statement` rebuilt it.
		if (conditional_expression.alternate) {
			conditional_expression.alternate = stamp_directive_origin(
				conditional_expression.alternate,
				node.alternateKeyword,
				'@else',
				transform_context,
			);
		}
		// The ternary itself cannot carry the anchor: it begins at the same
		// generated position as its test, so the test's own mapping wins there.
		// Each ARM is a distinct position, and pointing a directive at the branch
		// it renders is what the runtime targets already do.
		conditional_expression.consequent = stamp_directive_origin(
			conditional_expression.consequent,
			node,
			'@if',
			transform_context,
		);
		return to_jsx_expression_container(conditional_expression, node);
	}

	return to_jsx_expression_container(
		b.call(b.arrow([], b.block([render_if_statement, create_null_return_statement()]))),
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {AST.ConditionalExpression | null}
 */
function render_if_statement_to_conditional_expression(node) {
	if (!is_if_control_node(node)) return null;

	const consequent = block_statement_to_return_expression(node.consequent);
	if (!consequent) return null;

	/** @type {AST.Expression} */
	let alternate = create_null_literal();
	if (node.alternate) {
		const lowered = is_if_control_node(node.alternate)
			? render_if_statement_to_conditional_expression(node.alternate)
			: block_statement_to_return_expression(node.alternate);
		if (!lowered) return null;
		alternate = lowered;
	}

	return set_loc(b.conditional(node.test, consequent, alternate), node);
}

/**
 * @param {AST.Node | null | undefined} block
 * @returns {AST.Expression | null}
 */
function block_statement_to_return_expression(block) {
	if (!block || block.type !== 'BlockStatement' || block.body.length === 0) {
		return null;
	}

	const statement = block.body[block.body.length - 1];
	if (!statement || statement.type !== 'ReturnStatement') {
		return null;
	}

	const argument = statement.argument || create_null_literal();
	if (block.body.length === 1) {
		return argument;
	}

	// The IIFE's trailing value is a render expression here, not an element.
	return b.call(b.arrow([], b.block([...block.body.slice(0, -1), b.return(argument)])));
}

/**
 * Find the first `key` attribute expression in the top-level elements of a body.
 * Used to propagate keys from loop body elements to wrapper components.
 * @param {AST.Node[]} body_nodes
 * @returns {AST.Expression | undefined}
 */
function find_key_expression_in_body(body_nodes) {
	for (const node of body_nodes) {
		if (node.type === 'JSXElement') {
			for (const attr of node.openingElement?.attributes || []) {
				if (
					attr.type === 'JSXAttribute' &&
					attr.name?.type === 'JSXIdentifier' &&
					attr.name.name === 'key'
				) {
					// Value is a JSXExpressionContainer; a comment-only one has no key
					// expression to propagate.
					if (attr.value?.type === 'JSXExpressionContainer') {
						const { expression } = attr.value;
						return expression.type === 'JSXEmptyExpression' ? undefined : expression;
					}
					return attr.value ?? undefined;
				}
			}
		}
	}
	return undefined;
}

/**
 * Reports a `return` in an `@for` body, and a `break` or `continue` there
 * that leaves the body: one whose loop, `switch` or label isn't in it. A jump
 * in a loop in the body is the directive jump check's (see
 * `collect_directive_jumps`).
 * @param {AST.Node | AST.Node[] | null | undefined} node
 * @param {TransformContext} transform_context
 * @param {boolean} [is_root]
 * @param {JumpTarget[]} [targets] The `switch` statements and labels around `node` in the body.
 */
function validate_for_body_control_flow(node, transform_context, is_root = true, targets = []) {
	if (Array.isArray(node)) {
		for (const child of node) {
			validate_for_body_control_flow(
				child,
				transform_context,
				is_root && !is_loop_statement(child),
				targets,
			);
		}
		return;
	}

	if (!node) {
		return;
	}

	if (is_template_if_node(node)) {
		return;
	}

	if (
		node.type === 'ReturnStatement' &&
		!node.metadata?.invalid_directive_jump &&
		!node.metadata?.invalid_tsrx_template_return
	) {
		error(
			TSRX_ERRORS.FOR_RETURN_STATEMENT,
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);
		return;
	}
	// The directive jump check reported a jump in a nested body, such as an
	// `@try` in this one, and the parser a jump with no target.
	if (
		(node.type === 'BreakStatement' || node.type === 'ContinueStatement') &&
		(node.metadata?.invalid_directive_jump || node.metadata?.invalid_jump_target)
	) {
		return;
	}
	if (
		(node.type === 'BreakStatement' || node.type === 'ContinueStatement') &&
		jump_reaches(node, targets)
	) {
		return;
	}
	if (node.type === 'BreakStatement') {
		report_jump(TSRX_ERRORS.FOR_BREAK_STATEMENT, node, node, transform_context);
		return;
	}
	if (node.type === 'ContinueStatement') {
		report_jump(TSRX_ERRORS.FOR_CONTINUE_STATEMENT, node, node, transform_context);
		return;
	}

	if (is_function_or_class_boundary(node) || (!is_root && is_loop_statement(node))) {
		return;
	}

	for (const child of child_nodes(node)) {
		validate_for_body_control_flow(
			child,
			transform_context,
			false,
			child_jump_targets(node, child, targets),
		);
	}
}

/**
 * Reports a `return` in an `@if` or `@else` body, and a `break` or
 * `continue` there that leaves the body: one whose loop, `switch` or label
 * isn't in it.
 * @param {AST.Node | AST.Node[] | null | undefined} node
 * @param {TransformContext} transform_context
 * @param {JumpTarget[]} [targets] The loops, `switch` statements and labels around `node` in the body.
 */
function validate_if_body_control_flow(node, transform_context, targets = []) {
	if (Array.isArray(node)) {
		for (const child of node) {
			validate_if_body_control_flow(child, transform_context, targets);
		}
		return;
	}

	if (!node) {
		return;
	}

	// A nested `@if` or `@for` checks its own body.
	if (is_template_if_node(node) || node.type === 'JSXForExpression') {
		return;
	}

	if (
		node.type === 'ReturnStatement' &&
		!node.metadata?.invalid_directive_jump &&
		!node.metadata?.invalid_tsrx_template_return
	) {
		error(
			TSRX_ERRORS.IF_RETURN_STATEMENT,
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);
		return;
	}
	// The directive jump check reported a jump in a nested body, such as an
	// `@try` in this one, and the parser a jump with no target.
	if (
		(node.type === 'BreakStatement' || node.type === 'ContinueStatement') &&
		(node.metadata?.invalid_directive_jump || node.metadata?.invalid_jump_target)
	) {
		return;
	}
	if (
		(node.type === 'BreakStatement' || node.type === 'ContinueStatement') &&
		jump_reaches(node, targets)
	) {
		return;
	}
	if (node.type === 'BreakStatement') {
		report_jump(TSRX_ERRORS.IF_BREAK_STATEMENT, node, node, transform_context);
		return;
	}
	if (node.type === 'ContinueStatement') {
		report_jump(TSRX_ERRORS.IF_CONTINUE_STATEMENT, node, node, transform_context);
		return;
	}

	if (is_function_or_class_boundary(node)) {
		return;
	}

	for (const child of child_nodes(node)) {
		validate_if_body_control_flow(
			child,
			transform_context,
			child_jump_targets(node, child, targets),
		);
	}
}

/**
 * Every target hands an `@for` item to a callback, so the head has to declare
 * its loop variable the way a parameter can: assigning to an existing variable
 * or property would only shadow it, a `var` would not reach the enclosing
 * function, and a `using` item would never be disposed. Called from
 * `validate_directive_declarations`, before any target lowers an `@for`.
 *
 * @param {AST.ForOfStatement['left']} left
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function validate_for_of_head(left, transform_context) {
	if (left.type !== 'VariableDeclaration') {
		error(
			TSRX_ERRORS.FOR_HEAD_ASSIGNMENT,
			transform_context.filename,
			left,
			transform_context.errors,
			transform_context.comments,
		);
	} else if (left.kind === 'var') {
		error(
			TSRX_ERRORS.FOR_HEAD_VAR,
			transform_context.filename,
			left,
			transform_context.errors,
			transform_context.comments,
		);
	} else if (left.kind === 'using' || left.kind === 'await using') {
		error(
			TSRX_ERRORS.FOR_HEAD_USING(left.kind),
			transform_context.filename,
			left,
			transform_context.errors,
			transform_context.comments,
		);
	}
}

/**
 * Every target runs an `@if`, `@for`, `@switch` or `@try` body that declares
 * something, and every `@{ … }` block that isn't a function's own body, in a
 * function of its own, so a `var` there, or in a plain block or loop inside
 * one, would not reach the enclosing function. A function or class inside
 * scopes its own `var`s. This walks the authored module before any target
 * lowers a directive or block, and reports those `var`s and invalid `@for`
 * heads once each, in source order.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function validate_directive_declarations(program, transform_context) {
	/** @type {Array<{ node: AST.Node, head: boolean }>} */
	const found = [];
	collect_directive_declarations(program, null, false, found);
	found.sort(
		(a, b) =>
			/** @type {AST.NodeWithLocation} */ (a.node).start -
			/** @type {AST.NodeWithLocation} */ (b.node).start,
	);
	for (const { node, head } of found) {
		if (head) {
			validate_for_of_head(/** @type {AST.ForOfStatement['left']} */ (node), transform_context);
		} else {
			error(
				TSRX_ERRORS.DIRECTIVE_BODY_VAR,
				transform_context.filename,
				get_statement_keyword_node(node, 'var'),
				transform_context.errors,
				transform_context.comments,
			);
		}
	}
}

/**
 * @param {AST.Node} node
 * @param {AST.Node | null} parent
 * @param {boolean} in_body Whether `node` is inside a directive body or a nested `@{ … }` block.
 * @param {Array<{ node: AST.Node, head: boolean }>} found An `@for` head, or a `var` declaration in a body.
 * @returns {void}
 */
function collect_directive_declarations(node, parent, in_body, found) {
	if (in_body && node.type === 'VariableDeclaration' && node.kind === 'var' && !node.declare) {
		found.push({ node, head: false });
	} else if (is_template_for_of_node(node)) {
		found.push({ node: node.left, head: true });
	}

	const children_in_body =
		is_jsx_control_flow_expression(node) ||
		(node.type === 'JSXCodeBlock' && !is_code_block_function_body(node, parent)) ||
		(in_body && !is_function_or_class_boundary(node));
	for (const child of child_nodes(node)) {
		// The `@for` head is validated as a head.
		const in_for_head =
			node.type === 'JSXForExpression' && child !== node.body && child !== node.empty;
		collect_directive_declarations(child, node, children_in_body && !in_for_head, found);
	}
}

/**
 * Every target runs an `@try`, `@pending`, `@catch` or `@empty` body, an
 * `@switch` case body, and every `@{ … }` block that isn't a function's own
 * body, inside a function, so a `break` or `continue` there can't reach
 * a loop, `switch` or label outside it; the output wouldn't parse. This
 * reports each such jump once, in source order. A `break` that leaves an
 * `@switch` case is `SWITCH_CASE_BREAK_STATEMENT`, which the parser reports
 * for a `break` right in the case, and a `return` in a case, outside a
 * function and a directive body there, is `SWITCH_CASE_RETURN_STATEMENT`,
 * which the parser reports for a `return` right in the case: it would only
 * end the function the case runs in, and its value would replace the
 * `@switch`, not end the component. A jump in an `@if` body, or in an `@for`
 * body outside a loop there, is the `@if` or `@for` check's to report; a jump
 * in a loop in an `@for` body that leaves the body, which that check doesn't
 * see, is reported here with the `@for` check's errors, and so is one that
 * leaves an `@else if` body, or the `@else` after one, with the `@if` check's,
 * as is a `return` there (`IF_RETURN_STATEMENT`), which that check doesn't
 * see either.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function validate_directive_jumps(program, transform_context) {
	/** @type {Array<{ node: AST.BreakStatement | AST.ContinueStatement | AST.ReturnStatement, kind: JumpScope['kind'] }>} */
	const found = [];
	collect_directive_jumps(program, null, NO_JUMP_SCOPE, found);
	found.sort(
		(a, b) =>
			/** @type {AST.NodeWithLocation} */ (a.node).start -
			/** @type {AST.NodeWithLocation} */ (b.node).start,
	);
	for (const { node, kind } of found) {
		if (node.type === 'ReturnStatement') {
			error(
				kind === 'if'
					? TSRX_ERRORS.IF_RETURN_STATEMENT
					: kind === 'case'
						? TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT
						: kind === 'for'
							? TSRX_ERRORS.FOR_RETURN_STATEMENT
							: TSRX_ERRORS.TEMPLATE_RETURN_STATEMENT,
				transform_context.filename,
				node,
				transform_context.errors,
				transform_context.comments,
			);
			continue;
		}
		const is_break = node.type === 'BreakStatement';
		const diagnostic =
			kind === 'for'
				? is_break
					? TSRX_ERRORS.FOR_BREAK_STATEMENT
					: TSRX_ERRORS.FOR_CONTINUE_STATEMENT
				: kind === 'if'
					? is_break
						? TSRX_ERRORS.IF_BREAK_STATEMENT
						: TSRX_ERRORS.IF_CONTINUE_STATEMENT
					: !is_break
						? TSRX_ERRORS.DIRECTIVE_BODY_CONTINUE
						: kind === 'case'
							? TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT
							: TSRX_ERRORS.DIRECTIVE_BODY_BREAK;
		// An `@if`, `@for` or `@switch` error covers the whole statement, as the
		// `@if` and `@for` checks report it; the new ones cover the keyword, as
		// the `var` check does.
		const reused =
			diagnostic !== TSRX_ERRORS.DIRECTIVE_BODY_BREAK &&
			diagnostic !== TSRX_ERRORS.DIRECTIVE_BODY_CONTINUE;
		report_jump(
			diagnostic,
			node,
			reused ? node : get_statement_keyword_node(node, is_break ? 'break' : 'continue'),
			transform_context,
		);
	}
}

/**
 * Reports a `break` or `continue` that a template check finds, over
 * `error_node`, and marks the jump when a collecting compile records the
 * error, so the output gives it a loop of its own where nothing can take it
 * (see `contain_reported_jumps_without_target`). A comment can suppress the
 * error (`// @tsrx-ignore`), and then the jump stays as written.
 * @param {{ code: string | undefined, message: string }} diagnostic
 * @param {AST.BreakStatement | AST.ContinueStatement} node
 * @param {AST.Node} error_node
 * @param {TransformContext} transform_context
 */
function report_jump(diagnostic, node, error_node, transform_context) {
	const recorded = transform_context.errors?.length ?? 0;
	error(
		diagnostic,
		transform_context.filename,
		error_node,
		transform_context.errors,
		transform_context.comments,
	);
	if ((transform_context.errors?.length ?? 0) > recorded) {
		node.metadata = { ...node.metadata, recorded_jump_error: true };
	}
}

/**
 * What a jump can reach from where it is: `kind` is the body that cuts it off
 * from the code around it (`'body'` for an `@try`, `@pending`, `@catch` or
 * `@empty` body or a nested `@{ … }` block, `'case'` for an `@switch` case,
 * `'for'` for an `@for` body, `'if'` for an `@else if` body or the `@else`
 * after one, which the `@if` check doesn't see), `'chain'` for the
 * `@else if` itself, or `'none'` where JavaScript's own rules, or the `@if`
 * check, apply. `targets` are the loops, `switch` statements and
 * labels inside the body. `nested` is whether the jump is in a loop in the
 * body: the `@for` check reports a jump in an `@for` body outside such a
 * loop, and this one a jump in it that leaves the body.
 * @typedef {{ kind: 'none' | 'body' | 'case' | 'for' | 'if' | 'chain', targets: JumpTarget[], nested?: boolean }} JumpScope
 */

/**
 * @param {AST.Node} node
 * @param {AST.Node | null} parent
 * @param {JumpScope} scope
 * @param {Array<{ node: AST.BreakStatement | AST.ContinueStatement | AST.ReturnStatement, kind: JumpScope['kind'] }>} found
 * @returns {void}
 */
function collect_directive_jumps(node, parent, scope, found) {
	// The parser reports a `return` in an `@try`, `@pending` or `@catch` body or
	// a nested `@{ … }` block, also one in an `@switch` there, but not one in a
	// loop there, and the `@for` check doesn't see one in a loop in its body:
	// this reports those, and a `return` in an `@empty` body, which neither
	// checks.
	if (
		node.type === 'ReturnStatement' &&
		(scope.kind === 'case' ||
			scope.kind === 'if' ||
			scope.kind === 'body' ||
			(scope.kind === 'for' && scope.nested)) &&
		!node.metadata?.invalid_tsrx_template_return
	) {
		// The `@if` and `@for` checks, which see a `return` in an `@switch` in
		// their bodies, and Solid's, which sees an `@else if` body, leave it to
		// this one.
		node.metadata = { ...node.metadata, invalid_directive_jump: true };
		found.push({ node, kind: scope.kind });
	}
	if (node.type === 'BreakStatement' || node.type === 'ContinueStatement') {
		const reaches = jump_reaches(node, scope.targets);
		const reported =
			scope.kind === 'body' ||
			scope.kind === 'case' ||
			scope.kind === 'if' ||
			(scope.kind === 'for' && scope.nested);
		if (reported && !reaches) {
			// The `@if` and `@for` checks, which see a jump in an `@try` right in
			// their bodies, leave it to this one.
			node.metadata = { ...node.metadata, invalid_directive_jump: true };
			// The parser reports a `break` right in an `@switch` case, and a jump
			// with no target.
			if (
				!(node.type === 'BreakStatement' && node.metadata.invalid_tsrx_switch_case_break) &&
				!node.metadata.invalid_jump_target
			) {
				found.push({ node, kind: scope.kind });
			}
		}
		return;
	}

	for (const child of child_nodes(node)) {
		collect_directive_jumps(child, node, child_jump_scope(node, parent, child, scope), found);
	}
}

/** @type {JumpScope} */
const NO_JUMP_SCOPE = { kind: 'none', targets: [] };

/**
 * A loop, `switch` statement or label that a `break` or `continue` inside it
 * can reach: `loop` is whether a `continue` can, `label` the label's name
 * (`null` for a loop or `switch` without one).
 * @typedef {{ loop: boolean, label: string | null }} JumpTarget
 */

/**
 * Whether a `break` or `continue` reaches one of `targets`: a `break`
 * without a label the innermost loop or `switch`, a `continue` without one
 * the innermost loop, and one with a label that label.
 * @param {AST.BreakStatement | AST.ContinueStatement} node
 * @param {JumpTarget[]} targets
 * @returns {boolean}
 */
function jump_reaches(node, targets) {
	const is_break = node.type === 'BreakStatement';
	const label = node.label?.name ?? null;
	return targets.some((target) =>
		label === null ? target.label === null && (is_break || target.loop) : target.label === label,
	);
}

/**
 * The jump targets around `child`, a child of `node`, given `targets`, those
 * around `node`: a label's statement, a loop's body and a `switch`
 * statement's cases add one.
 * @param {AST.Node} node
 * @param {AST.Node} child
 * @param {JumpTarget[]} targets
 * @returns {JumpTarget[]}
 */
function child_jump_targets(node, child, targets) {
	if (node.type === 'LabeledStatement' && child === node.body) {
		return [...targets, { loop: is_loop_statement(child), label: node.label.name }];
	}
	if (
		(is_loop_statement(node) && child === /** @type {AST.ForOfStatement} */ (node).body) ||
		(node.type === 'SwitchStatement' && node.cases.includes(/** @type {AST.SwitchCase} */ (child)))
	) {
		return [...targets, { loop: node.type !== 'SwitchStatement', label: null }];
	}
	return targets;
}

/**
 * The jump scope of `child`, a child of `node` (whose parent is `parent`) in
 * `scope`.
 * @param {AST.Node} node
 * @param {AST.Node | null} parent
 * @param {AST.Node} child
 * @param {JumpScope} scope
 * @returns {JumpScope}
 */
function child_jump_scope(node, parent, child, scope) {
	if (is_function_or_class_boundary(node)) return NO_JUMP_SCOPE;
	if (node.type === 'JSXForExpression' && child === node.empty) {
		return { kind: 'body', targets: [] };
	}
	if (node.type === 'JSXForExpression' && child === node.body) {
		return { kind: 'for', targets: [] };
	}
	if (node.type === 'JSXIfExpression' && child === node.alternate && child.type === 'IfStatement') {
		return { kind: 'chain', targets: [] };
	}
	if (scope.kind === 'chain' && node.type === 'IfStatement') {
		if (child === node.alternate && child.type === 'IfStatement') return scope;
		return child === node.consequent || child === node.alternate
			? { kind: 'if', targets: [] }
			: NO_JUMP_SCOPE;
	}
	// The `@if` check reports a jump in an `@if` or `@else` body.
	if (node.type === 'JSXIfExpression' || node.type === 'JSXForExpression') return NO_JUMP_SCOPE;
	if (node.type === 'JSXTryExpression' && (child === node.block || child === node.pending)) {
		return { kind: 'body', targets: [] };
	}
	if (node.type === 'CatchClause' && parent?.type === 'JSXTryExpression' && child === node.body) {
		return { kind: 'body', targets: [] };
	}
	if (node.type === 'JSXCodeBlock' && !is_code_block_function_body(node, parent)) {
		return { kind: 'body', targets: [] };
	}
	if (
		node.type === 'SwitchCase' &&
		parent?.type === 'JSXSwitchExpression' &&
		node.consequent.includes(/** @type {AST.Statement} */ (child))
	) {
		return { kind: 'case', targets: [] };
	}
	const targets = child_jump_targets(node, child, scope.targets);
	if (targets !== scope.targets) {
		return {
			kind: scope.kind,
			targets,
			nested:
				scope.nested ||
				(is_loop_statement(node) && child === /** @type {AST.ForOfStatement} */ (node).body),
		};
	}
	return scope;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_loop_statement(node) {
	return (
		node?.type === 'ForOfStatement' ||
		(node?.type === 'JSXForExpression' && node.statementType === 'ForOfStatement') ||
		node?.type === 'ForStatement' ||
		(node?.type === 'JSXForExpression' && node.statementType === 'ForStatement') ||
		node?.type === 'ForInStatement' ||
		(node?.type === 'JSXForExpression' && node.statementType === 'ForInStatement') ||
		node?.type === 'WhileStatement' ||
		node?.type === 'DoWhileStatement'
	);
}

/**
 * Whether a collecting compile recorded an error for a `break` or `continue`:
 * the parser's, for a jump with no target or a `break` right in an `@switch`
 * case, which no comment suppresses, or a template check's
 * (`report_jump`).
 * @param {AST.BreakStatement | AST.ContinueStatement} node
 * @returns {boolean}
 */
function is_recorded_jump(node) {
	const metadata = /** @type {AST.BreakStatement['metadata']} */ (node.metadata);
	return !!(
		metadata?.invalid_jump_target ||
		metadata?.invalid_tsrx_switch_case_break ||
		metadata?.recorded_jump_error
	);
}

/**
 * A loop, `switch` statement or label around a statement in the output.
 * @typedef {{ label: string | null, loop: boolean }} OutputJumpTarget
 */

/**
 * Gives each `break` or `continue` whose error a collecting compile recorded,
 * and that nothing in the output can take, a loop of its own:
 * `do break; while (false);`. Every target runs a template body in a
 * function, so TypeScript would report such a jump again on the editor's code
 * (TS1107), beside the error already reported for it, and the output
 * wouldn't parse. In its own loop the jump keeps its keyword, which the
 * editor maps the error to, and only ends that loop, which TypeScript's
 * control flow reads as it reads a jump with no target: as no jump. The loop
 * takes the jump's place, so TypeScript's unreachable-code diagnostic
 * (TS7027), which starts at the loop, still maps to the jump (see
 * `segments.js`). Its label, which nothing around it has, goes.
 *
 * A jump with a target in the output stays as it is, such as a nested
 * `break` in an `@switch` case that a target lowers to a `switch` statement,
 * so the code after it narrows as it did. A `@ts-expect-error` comment over a
 * contained jump has nothing left to suppress (TS2578); the jump's own error
 * fails the build anyway.
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {AST.Program}
 */
function contain_reported_jumps_without_target(program, transform_context) {
	if (!transform_context.errors?.length) return program;
	return /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), /** @type {OutputJumpTarget[]} */ ([]), {
			_(node, { next, state }) {
				if (node.type === 'BreakStatement' || node.type === 'ContinueStatement') {
					const label = node.label?.name ?? null;
					const loop = node.type === 'ContinueStatement';
					// A label around it in the output names the jump's target, also
					// for a `continue` to a label that isn't a loop's, which TypeScript
					// reports as the parser does (TS1115).
					const has_target = state.some(
						(/** @type {OutputJumpTarget} */ target) =>
							target.label === label && (label !== null || !loop || target.loop),
					);
					if (has_target || !is_recorded_jump(node)) return node;
					// The comments before the jump go before the loop, where a
					// TypeScript directive still covers the line the loop starts.
					const { leadingComments, ...jump } =
						/** @type {AST.Statement & { leadingComments?: AST.Comment[] }} */ (node);
					const contained = b.do_while(b.literal(false), {
						.../** @type {AST.BreakStatement | AST.ContinueStatement} */ (jump),
						label: null,
					});
					contained.metadata = { ...contained.metadata, contained_jump: true };
					if (leadingComments) {
						/** @type {AST.Statement & { leadingComments?: AST.Comment[] }} */ (
							contained
						).leadingComments = leadingComments;
					}
					return node.loc
						? b.set_location(contained, /** @type {AST.NodeWithLocation} */ (node))
						: contained;
				}
				if (is_function_or_class_boundary(node)) return next([]);
				if (node.type === 'LabeledStatement') {
					let body = node.body;
					while (body.type === 'LabeledStatement') body = body.body;
					return next([...state, { label: node.label.name, loop: is_loop_statement(body) }]);
				}
				if (is_loop_statement(node)) return next([...state, { label: null, loop: true }]);
				if (node.type === 'SwitchStatement') return next([...state, { label: null, loop: false }]);
				return next();
			},
		})
	);
}

/**
 * The properties that hold a statement, or a list of them, in the nodes that
 * `end_expression_statements` visits.
 */
const STATEMENT_SLOTS = ['body', 'consequent', 'alternate'];

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_bare_expression(node) {
	return (
		node?.type === 'JSXElement' ||
		node?.type === 'JSXFragment' ||
		!!node?.type?.endsWith('Expression')
	);
}

/**
 * Makes each expression left in a statement's place an expression statement, so
 * it prints with its `;`. The parser returns a template element that starts a
 * statement as the statement itself, which a dynamic tag or a `<style>` block
 * lowers to another expression, and the printer writes no `;` after one: two
 * elements in a row would read as siblings without a parent (TS2657), and
 * `if (x) <div /> else <b />` lacks the `;` before its `else` (TS1005).
 *
 * Its output is unused, which is an error in a function and not at module
 * level. So functions are skipped, unless the compile collected an error or a
 * comment can suppress one (`// @tsrx-ignore`).
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {AST.Program}
 */
function end_expression_statements(program, transform_context) {
	/**
	 * The statement has the expression's location, for a diagnostic on the whole
	 * statement (TS7027) and for the comments after it.
	 * @param {AST.Node} node
	 * @returns {AST.Node}
	 */
	const end = (node) => {
		if (!is_bare_expression(node)) return node;
		const statement = b.stmt(/** @type {AST.Expression} */ (node));
		return has_location(node) ? b.set_location(statement, node) : statement;
	};
	/**
	 * @param {AST.Node} node
	 * @param {{ next: () => AST.Node | void }} context
	 * @returns {AST.Node | undefined}
	 */
	const end_slots = (node, { next }) => {
		const visited = /** @type {Record<string, any>} */ (next() ?? node);
		/** @type {Record<string, any> | null} */
		let ended = null;
		for (const slot of STATEMENT_SLOTS) {
			const value = visited[slot];
			if (Array.isArray(value) ? value.some(is_bare_expression) : is_bare_expression(value)) {
				ended ??= { ...visited };
				ended[slot] = Array.isArray(value) ? value.map(end) : end(value);
			}
		}
		const result = /** @type {AST.Node} */ (ended ?? visited);
		return result === node ? undefined : result;
	};
	const visits_functions =
		!!transform_context.errors?.length ||
		!!transform_context.comments?.some(is_error_suppress_comment);
	/**
	 * @param {AST.Node} _
	 * @param {{ next: () => AST.Node | void }} context
	 * @returns {AST.Node | void}
	 */
	const visit_function = (_, { next }) => {
		if (visits_functions) return next();
	};
	return /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), null, {
			Program: end_slots,
			BlockStatement: end_slots,
			StaticBlock: end_slots,
			TSModuleBlock: end_slots,
			SwitchCase: end_slots,
			IfStatement: end_slots,
			ForStatement: end_slots,
			ForInStatement: end_slots,
			ForOfStatement: end_slots,
			WhileStatement: end_slots,
			DoWhileStatement: end_slots,
			LabeledStatement: end_slots,
			FunctionDeclaration: visit_function,
			FunctionExpression: visit_function,
			ArrowFunctionExpression: visit_function,
		})
	);
}

/**
 * @param {AST.ForOfStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function for_of_statement_to_jsx_child(node, transform_context) {
	if (node.await && !transform_context.rejected_awaits.has(/** @type {number} */ (node.start))) {
		error(
			TSRX_ERRORS.TARGET_FOR_AWAIT_UNSUPPORTED(transform_context.platform.name),
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);
	}

	const loop_params = get_for_of_iteration_params(node.left, node.index, node.key);
	/** @type {AST.Node[]} */
	let loop_body = node.body.type === 'BlockStatement' ? node.body.body : [node.body];
	validate_for_body_control_flow(loop_body, transform_context);
	const body_key_expression = find_key_expression_in_body(loop_body);
	/** @type {AST.Expression | undefined} */
	let implicit_key_expression =
		body_key_expression == null
			? node.key
				? clone_ast_node(node.key)
				: node.index
					? clone_ast_node(node.index)
					: undefined
			: undefined;

	// A body that declares a name the head binds runs in a block of its own
	// (see below), and the key the head gives reads the head's name, so it is
	// read into a generated name before that block.
	const shadowed_names = get_for_of_shadowed_names(loop_params, loop_body);
	/** @type {AST.VariableDeclaration | null} */
	let key_declaration = null;
	if (
		implicit_key_expression &&
		shadowed_names.size > 0 &&
		references_scope_bindings(implicit_key_expression, shadowed_names)
	) {
		key_declaration = b.const(b.id(FOR_OF_KEY_NAME), implicit_key_expression);
		implicit_key_expression = b.id(FOR_OF_KEY_NAME);
	}

	// Add loop params to available bindings so static hoisting sees them as references
	const saved_bindings = transform_context.available_bindings;
	transform_context.available_bindings = new Map(saved_bindings);
	for (const param of loop_params) {
		collect_pattern_bindings(param, transform_context.available_bindings);
	}
	if (key_declaration) {
		transform_context.available_bindings.set(FOR_OF_KEY_NAME, b.id(FOR_OF_KEY_NAME));
	}

	// The key placed before lowering and the one placed after it come from the
	// same clause, so both passes share one `LoopKey`.
	const implicit_loop_key = implicit_key_expression
		? create_loop_key(implicit_key_expression, transform_context)
		: null;
	if (implicit_loop_key) {
		loop_body = apply_key_to_loop_body(loop_body, implicit_loop_key, transform_context);
	}

	let body_statements = build_render_statements(loop_body, true, transform_context);

	// `@empty` renders outside the loop, so the head's names aren't bound in it.
	// Its statements are built once, for the platform hook or the lowering below.
	/** @type {AST.Statement[] | undefined} */
	let empty_statements;
	const get_empty_statements = () => {
		if (!empty_statements) {
			const empty = /** @type {AST.Statement} */ (node.empty);
			const loop_bindings = transform_context.available_bindings;
			transform_context.available_bindings = saved_bindings;
			empty_statements = build_render_statements(
				empty.type === 'BlockStatement' ? empty.body : [empty],
				true,
				transform_context,
			);
			transform_context.available_bindings = loop_bindings;
		}
		return empty_statements;
	};

	const platform_for_of = transform_context.platform.hooks?.renderForOf?.(
		node,
		loop_params,
		body_statements,
		transform_context,
		node.empty ? get_empty_statements : null,
	);
	if (platform_for_of) {
		transform_context.available_bindings = saved_bindings;
		return platform_for_of;
	}

	const loop_key =
		implicit_loop_key ??
		(body_key_expression ? create_loop_key(body_key_expression, transform_context) : null);
	if (loop_key) {
		body_statements = apply_key_to_render_statements(body_statements, loop_key, transform_context);
	} else {
		// Rows without a key are matched by position, and a `@try` site key would
		// repeat in every row.
		body_statements = apply_key_to_render_statements(
			body_statements,
			{ expression: null, mapped: true, branches: !transform_context.platform.hooks?.renderForOf },
			transform_context,
		);
	}

	// Restore bindings
	transform_context.available_bindings = saved_bindings;

	// An `await` in a default of the head's pattern can't stay in the
	// parameters of the async callback the loop becomes, and a default that
	// reads the index would read it before the second parameter is set, so
	// that callback takes the item whole and destructures it as its first
	// statement.
	let callback_params = loop_params;
	if (
		node.left.type === 'VariableDeclaration' &&
		loop_params[0] === node.left.declarations[0]?.id &&
		(find_first_top_level_await(loop_params[0], false) ||
			for_of_pattern_reads_index(loop_params[0], node.index))
	) {
		// `using` binds only a name, so a pattern that awaits or has a default
		// is never one.
		const kind = /** @type {'const' | 'let' | 'var'} */ (node.left.kind);
		const item = destructure_for_of_item(loop_params, kind);
		callback_params = item.params;
		// The head runs before the body's scope is entered, so the body's own
		// declarations stay in a block of their own and can't shadow the head.
		body_statements = [
			item.declaration,
			...(key_declaration ? [key_declaration] : []),
			b.block(body_statements),
		];
	} else if (shadowed_names.size > 0) {
		// A `for…of` body is a scope of its own, so it can declare the item's or
		// the index's name again; a callback's body shares one scope with its
		// parameters.
		body_statements = [...(key_declaration ? [key_declaration] : []), b.block(body_statements)];
	}

	const iter_callback = b.arrow(callback_params, b.block(body_statements));
	const empty_fallback = node.empty
		? b.call(
				b.arrow(
					[],
					b.block(get_empty_statements()),
					false,
					undefined,
					has_location(node.empty) ? node.empty : undefined,
				),
			)
		: null;

	if (transform_context.platform.imports.forOfIterableHelper) {
		transform_context.needs_for_of_iterable = true;
		const args = [node.right, iter_callback];
		if (empty_fallback) {
			// `@empty` is a clause: its block starts at `{`, so the parser records
			// the keyword's own span. Anchor the arm the clause became on it.
			args.push(
				b.literal(null),
				stamp_directive_origin(
					b.arrow([], empty_fallback),
					node.emptyKeyword,
					'@empty',
					transform_context,
				),
			);
		}
		// `@for` itself has no counterpart in the output — the directive is
		// lowered away. Point its keyword at the helper this became, so tooling
		// can navigate from the authored construct to the code it produced.
		const helper_id = stamp_directive_origin(
			b.id(MAP_ITERABLE_INTERNAL_NAME),
			node,
			'@for',
			transform_context,
		);
		return to_jsx_expression_container(b.call(helper_id, ...args));
	}

	const map_call = b.call(b.member(node.right, create_generated_identifier('map')), iter_callback);
	if (empty_fallback) {
		return to_jsx_expression_container(
			b.conditional(
				b.binary(
					'===',
					b.member(clone_ast_node(node.right), create_generated_identifier('length')),
					b.literal(0),
				),
				empty_fallback,
				map_call,
			),
		);
	}

	return to_jsx_expression_container(map_call);
}

/**
 * A loop's key clause as the keying passes hand it out. A body that renders
 * through `@if` / `@switch` needs a copy per branch, but only the first copy
 * keeps its source locations, so the clause maps to one place in the output.
 *
 * `branches` is off for a platform that lowers the loop itself
 * (`renderForOf`, e.g. Vue's `VaporFor`): it keys rows through the loop and
 * only expects a key on the body's top-level output, including when it falls
 * back to the default lowering.
 *
 * `expression` is null for a loop without a key, whose rows only lose their
 * `@try` site keys (see `apply_key_to_jsx_element`).
 *
 * @typedef {{ expression: AST.Expression | null, mapped: boolean, branches: boolean }} LoopKey
 */

/**
 * @param {AST.Expression} expression
 * @param {TransformContext} transform_context
 * @returns {LoopKey}
 */
function create_loop_key(expression, transform_context) {
	return {
		expression,
		mapped: false,
		branches: !transform_context.platform.hooks?.renderForOf,
	};
}

/**
 * @param {LoopKey} loop_key
 * @returns {ESTreeJSX.JSXAttribute}
 */
function create_loop_key_attribute(loop_key) {
	const expression = clone_ast_node(
		/** @type {AST.Expression} */ (loop_key.expression),
		!loop_key.mapped,
	);
	loop_key.mapped = true;
	return b.jsx_attribute(b.jsx_id('key'), to_jsx_expression_container(expression));
}

/**
 * Returns a copy of `body_nodes` where the element the body renders carries
 * the key attribute: its only top-level element, or the only element of each
 * `@if` / `@switch` branch it renders through. Keying before lowering keeps
 * those elements from being hoisted as statics; anything else a body renders
 * is keyed after lowering by `apply_key_to_render_statements`. The source
 * nodes are never mutated (they may belong to the caller's parsed AST).
 *
 * @param {AST.Node[]} body_nodes
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function apply_key_to_loop_body(body_nodes, loop_key, transform_context) {
	/** @type {AST.Node | undefined} */
	let output;
	/** @type {AST.Node | undefined} */
	let keyed;
	if (should_apply_key_to_loop_body(body_nodes)) {
		output = body_nodes.find((node) => node.type === 'JSXElement');
		keyed = apply_key_to_jsx_element(/** @type {AST.TSRXJSXElement} */ (output), loop_key);
	} else if (loop_key.branches) {
		const render_nodes = body_nodes.filter(is_render_child_node);
		if (render_nodes.length !== 1) return body_nodes;
		output = render_nodes[0];
		if (is_if_control_node(output)) {
			keyed = apply_key_to_if_branches(output, loop_key, transform_context);
		} else if (is_switch_control_node(output)) {
			keyed = apply_key_to_switch_cases(output, loop_key, transform_context);
		}
	}

	if (!keyed || keyed === output) return body_nodes;
	return body_nodes.map((node) => (node === output ? keyed : node));
}

/**
 * @param {AST.IfStatement | AST.JSXIfExpression} node
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.IfStatement | AST.JSXIfExpression}
 */
function apply_key_to_if_branches(node, loop_key, transform_context) {
	const consequent = apply_key_to_branch_block(node.consequent, loop_key, transform_context);
	const alternate = !node.alternate
		? node.alternate
		: is_if_control_node(node.alternate)
			? apply_key_to_if_branches(node.alternate, loop_key, transform_context)
			: apply_key_to_branch_block(node.alternate, loop_key, transform_context);

	if (consequent === node.consequent && alternate === node.alternate) return node;
	return /** @type {AST.IfStatement | AST.JSXIfExpression} */ ({ ...node, consequent, alternate });
}

/**
 * @param {AST.SwitchStatement | AST.JSXSwitchExpression} node
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.SwitchStatement | AST.JSXSwitchExpression}
 */
function apply_key_to_switch_cases(node, loop_key, transform_context) {
	let changed = false;
	const cases = node.cases.map((switch_case) => {
		// `@case x: { … }` holds its body in one block.
		const [block] = switch_case.consequent;
		const consequent =
			switch_case.consequent.length === 1 && block.type === 'BlockStatement'
				? [apply_key_to_branch_block(block, loop_key, transform_context)]
				: /** @type {AST.Statement[]} */ (
						apply_key_to_loop_body(switch_case.consequent, loop_key, transform_context)
					);
		if (consequent.every((statement, i) => statement === switch_case.consequent[i])) {
			return switch_case;
		}
		changed = true;
		return { ...switch_case, consequent };
	});

	if (!changed) return node;
	return /** @type {AST.SwitchStatement | AST.JSXSwitchExpression} */ ({ ...node, cases });
}

/**
 * @template {AST.Node} T
 * @param {T} block
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function apply_key_to_branch_block(block, loop_key, transform_context) {
	if (block.type !== 'BlockStatement') return block;
	const body = /** @type {AST.Statement[]} */ (
		apply_key_to_loop_body(block.body, loop_key, transform_context)
	);
	return body === block.body ? block : { ...block, body };
}

/**
 * @param {AST.Node[]} body_nodes
 * @returns {boolean}
 */
function should_apply_key_to_loop_body(body_nodes) {
	let keyable_children = 0;
	for (const node of body_nodes) {
		if (node.type === 'JSXElement') {
			keyable_children += 1;
		}
	}
	return keyable_children === 1;
}

/**
 * Statement entries can be shared with the source tree, so the keyed return
 * lands on shallow copies; the returned array must be used in place of the
 * argument.
 *
 * @param {AST.Statement[]} statements
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function apply_key_to_render_statements(statements, loop_key, transform_context) {
	for (let i = statements.length - 1; i >= 0; i -= 1) {
		const statement = statements[i];
		if (statement?.type !== 'ReturnStatement' || !statement.argument) {
			continue;
		}

		const argument = apply_key_to_rendered_value(statement.argument, loop_key, transform_context);
		if (argument === statement.argument) {
			return statements;
		}
		const result = [...statements];
		result[i] = { ...statement, argument };
		return result;
	}
	return statements;
}

/**
 * Keys what one loop iteration renders. `@if` lowers to a ternary, and
 * `@switch` (or a branch with setup statements) to an IIFE, so the key is
 * pushed into every element and fragment they can return; an element the
 * author already keyed keeps its own key.
 *
 * @param {AST.Expression} expression
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function apply_key_to_rendered_value(expression, loop_key, transform_context) {
	switch (expression.type) {
		case 'JSXElement':
			return apply_key_to_jsx_element(expression, loop_key);
		case 'JSXFragment':
			if (!loop_key.expression) return expression;
			transform_context.needs_fragment = true;
			return keyed_fragment(expression.children, loop_key);
		case 'ConditionalExpression': {
			if (!loop_key.branches) return expression;
			const consequent = apply_key_to_rendered_value(
				expression.consequent,
				loop_key,
				transform_context,
			);
			const alternate = apply_key_to_rendered_value(
				expression.alternate,
				loop_key,
				transform_context,
			);
			if (consequent === expression.consequent && alternate === expression.alternate) {
				return expression;
			}
			return { ...expression, consequent, alternate };
		}
		case 'CallExpression': {
			if (!loop_key.branches) return expression;
			if (is_map_iterable_call(expression)) {
				// A nested `@for` renders an array, which takes no key of its own. With
				// no outer key (the pass that only places `@try` site keys), there is
				// nothing to wrap it in.
				if (!loop_key.expression) return expression;
				transform_context.needs_fragment = true;
				return keyed_fragment([to_jsx_expression_container(expression)], loop_key);
			}
			if (!is_render_iife(expression)) return expression;
			const callee = expression.callee;
			const body = apply_key_to_returned_values(callee.body.body, loop_key, transform_context);
			if (body === callee.body.body) return expression;
			return { ...expression, callee: { ...callee, body: { ...callee.body, body } } };
		}
		default:
			return expression;
	}
}

/**
 * @param {AST.CallExpression} expression
 * @returns {boolean}
 */
function is_map_iterable_call(expression) {
	return (
		expression.callee.type === 'Identifier' && expression.callee.name === MAP_ITERABLE_INTERNAL_NAME
	);
}

/**
 * @param {AST.CallExpression} expression
 * @returns {expression is AST.SimpleCallExpression & { callee: AST.ArrowFunctionExpression & { body: AST.BlockStatement } }}
 */
function is_render_iife(expression) {
	return (
		expression.arguments.length === 0 &&
		expression.callee.type === 'ArrowFunctionExpression' &&
		expression.callee.params.length === 0 &&
		expression.callee.body.type === 'BlockStatement'
	);
}

/**
 * @param {AST.Statement[]} statements
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.Statement[]}
 */
function apply_key_to_returned_values(statements, loop_key, transform_context) {
	let changed = false;
	const result = statements.map((statement) => {
		const keyed = apply_key_to_returned_value(statement, loop_key, transform_context);
		if (keyed !== statement) changed = true;
		return keyed;
	});
	return changed ? result : statements;
}

/**
 * Follows the statements a lowered `@if` / `@switch` IIFE returns through, and
 * stops at any other statement: nested functions own their returns.
 *
 * @param {AST.Statement} statement
 * @param {LoopKey} loop_key
 * @param {TransformContext} transform_context
 * @returns {AST.Statement}
 */
function apply_key_to_returned_value(statement, loop_key, transform_context) {
	switch (statement.type) {
		case 'ReturnStatement': {
			if (!statement.argument) return statement;
			const argument = apply_key_to_rendered_value(statement.argument, loop_key, transform_context);
			return argument === statement.argument ? statement : { ...statement, argument };
		}
		case 'BlockStatement': {
			const body = apply_key_to_returned_values(statement.body, loop_key, transform_context);
			return body === statement.body ? statement : { ...statement, body };
		}
		case 'IfStatement': {
			const consequent = apply_key_to_returned_value(
				statement.consequent,
				loop_key,
				transform_context,
			);
			const alternate =
				statement.alternate &&
				apply_key_to_returned_value(statement.alternate, loop_key, transform_context);
			if (consequent === statement.consequent && alternate === statement.alternate) {
				return statement;
			}
			return { ...statement, consequent, alternate };
		}
		case 'SwitchStatement': {
			let changed = false;
			const cases = statement.cases.map((switch_case) => {
				const consequent = apply_key_to_returned_values(
					switch_case.consequent,
					loop_key,
					transform_context,
				);
				if (consequent === switch_case.consequent) return switch_case;
				changed = true;
				return { ...switch_case, consequent };
			});
			return changed ? { ...statement, cases } : statement;
		}
		default:
			return statement;
	}
}

/**
 * @param {AST.TSRXJSXElement} element
 * @param {LoopKey} loop_key
 * @returns {AST.TSRXJSXElement} the element itself when it already has a `key`,
 * otherwise a shallow copy with the key attribute appended.
 */
function apply_key_to_jsx_element(element, loop_key) {
	const attributes = element.openingElement?.attributes || [];
	const site_key = attributes.find(
		/** @returns {attr is ESTreeJSX.JSXAttribute} */
		(attr) => attr.type === 'JSXAttribute' && try_site_keys.has(attr),
	);
	if (site_key) {
		return {
			...element,
			openingElement: {
				...element.openingElement,
				attributes: loop_key.expression
					? attributes.map((attr) =>
							attr === site_key ? create_try_site_loop_key_attribute(site_key, loop_key) : attr,
						)
					: attributes.filter((attr) => attr !== site_key),
			},
		};
	}
	if (!loop_key.expression || attributes.some(is_key_attribute)) return element;

	return {
		...element,
		openingElement: {
			...element.openingElement,
			attributes: [...attributes, create_loop_key_attribute(loop_key)],
		},
	};
}

/**
 * `key={'try1:' + loopKey}`: the loop key keeps rows apart and the site name
 * keeps each row's `@try` sites apart.
 *
 * @param {ESTreeJSX.JSXAttribute} site_key
 * @param {LoopKey} loop_key
 * @returns {ESTreeJSX.JSXAttribute}
 */
function create_try_site_loop_key_attribute(site_key, loop_key) {
	const loop_key_attribute = create_loop_key_attribute(loop_key);
	const site = /** @type {AST.Literal} */ (site_key.value).value;
	const loop_expression = /** @type {AST.Expression} */ (
		/** @type {ESTreeJSX.JSXExpressionContainer} */ (loop_key_attribute.value).expression
	);
	return b.jsx_attribute(
		b.jsx_id('key'),
		to_jsx_expression_container(b.binary('+', b.literal(`${site}:`), loop_expression)),
	);
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {boolean}
 */
function is_key_attribute(attr) {
	return (
		attr.type === 'JSXAttribute' && attr.name?.type === 'JSXIdentifier' && attr.name.name === 'key'
	);
}

/**
 * A `<Fragment>` with the loop key, around what one iteration renders.
 *
 * @param {AST.TSRXJSXFragment['children']} children
 * @param {LoopKey} loop_key
 * @returns {AST.TSRXJSXElement}
 */
function keyed_fragment(children, loop_key) {
	const name = b.jsx_id(FRAGMENT_INTERNAL_NAME);

	return b.jsx_element_fresh(
		b.jsx_opening_element(name, [create_loop_key_attribute(loop_key)]),
		b.jsx_closing_element(clone_jsx_name(name)),
		children,
	);
}

/**
 * Unwrap explicit `ParenthesizedExpression` wrappers.
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Node | null | undefined}
 */
function unwrap_parens_node(node) {
	let current = node;
	while (current?.type === 'ParenthesizedExpression') {
		current = current.expression;
	}
	return current;
}

/**
 * Whether TypeScript narrows `node` across `switch (node)` cases without
 * needing a temporary binding.
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_narrowable_switch_discriminant(node) {
	const current = unwrap_parens_node(node);
	if (!current) return false;
	if (current.type === 'Identifier' || current.type === 'ThisExpression') return true;
	if (current.type === 'TSNonNullExpression') {
		return is_narrowable_switch_discriminant(current.expression);
	}
	if (current.type === 'MemberExpression' && !current.optional) {
		if (!current.computed) {
			return is_narrowable_switch_discriminant(current.object);
		}
		const prop = unwrap_parens_node(current.property);
		if (
			prop?.type === 'Literal' &&
			(typeof prop.value === 'string' || typeof prop.value === 'number')
		) {
			return is_narrowable_switch_discriminant(current.object);
		}
	}
	return false;
}

/**
 * Whether a `@case` test expression is a static literal, `undefined`, unary
 * numeric literal (`-1`, `+1`), static template literal, or non-computed member
 * access (e.g. an enum or `as const` member) that TypeScript narrows in
 * `switch` exhaustiveness checking. Dynamic `@case` tests (such as a runtime
 * variable or call) are excluded so strict mode does not emit false
 * exhaustiveness errors.
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_static_switch_case_test(node) {
	let current = node;
	while (
		current &&
		(current.type === 'ParenthesizedExpression' ||
			current.type === 'TSAsExpression' ||
			current.type === 'TSSatisfiesExpression' ||
			current.type === 'TSNonNullExpression' ||
			current.type === 'TSTypeAssertion')
	) {
		current = current.expression;
	}
	if (!current) return false;
	if (current.type === 'Literal') return true;
	if (current.type === 'TemplateLiteral') return current.expressions.length === 0;
	if (current.type === 'Identifier') return current.name === 'undefined';
	if (current.type === 'UnaryExpression') {
		if (current.operator !== '-' && current.operator !== '+') return false;
		const arg = unwrap_parens_node(current.argument);
		return (
			arg?.type === 'Literal' && (typeof arg.value === 'number' || typeof arg.value === 'bigint')
		);
	}
	if (current.type === 'MemberExpression' && !current.computed && !current.optional) {
		/** @type {AST.Node | null | undefined} */
		let obj = unwrap_parens_node(current.object);
		while (obj?.type === 'MemberExpression' && !obj.computed && !obj.optional) {
			obj = unwrap_parens_node(obj.object);
		}
		return obj?.type === 'Identifier';
	}
	return false;
}

/**
 * Convert a narrowable member-access discriminant (`a.b.c`, `(a.b)`, `a!.b`)
 * into a location-free bracket-access clone (`a["b"]["c"]`) for the synthetic
 * `default:` check. In TypeScript, indexing `never["k"]` evaluates to `never`
 * without TS2339 (unlike `never.k`) while preserving control-flow narrowing on
 * both discriminated unions and plain object properties.
 * @param {AST.Expression} node
 * @returns {AST.Expression}
 */
function clone_switch_discriminant_for_exhaustiveness(node) {
	const current = /** @type {AST.Expression} */ (unwrap_parens_node(node) ?? node);
	if (current.type === 'TSNonNullExpression') {
		return /** @type {AST.Expression} */ (
			/** @type {unknown} */ ({
				type: 'TSNonNullExpression',
				expression: clone_switch_discriminant_for_exhaustiveness(current.expression),
				metadata: { path: [] },
			})
		);
	}
	if (current.type === 'MemberExpression' && !current.optional) {
		if (!current.computed) {
			const property_name = current.property.type === 'Identifier' ? current.property.name : null;
			if (property_name !== null) {
				return b.member(
					clone_switch_discriminant_for_exhaustiveness(
						/** @type {AST.Expression} */ (current.object),
					),
					b.literal(property_name),
					true,
				);
			}
		} else {
			const prop = unwrap_parens_node(current.property);
			if (
				prop?.type === 'Literal' &&
				(typeof prop.value === 'string' || typeof prop.value === 'number')
			) {
				return b.member(
					clone_switch_discriminant_for_exhaustiveness(
						/** @type {AST.Expression} */ (current.object),
					),
					b.literal(prop.value),
					true,
				);
			}
		}
	}
	const clone = clone_ast_node(current);
	/** @param {any} cur */
	const clear = (cur) => {
		if (!cur || typeof cur !== 'object') return;
		if (Array.isArray(cur)) {
			for (const item of cur) clear(item);
			return;
		}
		delete cur.start;
		delete cur.end;
		delete cur.loc;
		delete cur.range;
		for (const key of Object.keys(cur)) {
			if (key === 'metadata' || key === 'parent') continue;
			clear(cur[key]);
		}
	};
	clear(clone);
	return clone;
}

/**
 * Build the block-scoped helper alias:
 * `type __tsrx_f<T> = T extends string | number | bigint | boolean | null | undefined
 *    ? ({} extends { [K in `${T}`]: 1 } ? true : false)
 *    : true;`
 * Distributing over each union member `T` detects infinite primitives (`string`,
 * `number`, `bigint`), infinite template literals (`` `id-${string}` ``), and
 * branded primitives (`string & { __brand: 'id' }`), returning `true` for any
 * open/infinite member and `false` for finite literals, enums, booleans, and
 * nullish types.
 * @param {string} alias_name
 * @returns {AST.Statement}
 */
function create_finite_member_helper_alias(alias_name) {
	/** @param {string} name @returns {AST.TypeNode} */
	const type_ref = (name) =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSTypeReference',
			typeName: b.id(name),
			typeArguments: undefined,
			metadata: { path: [] },
		});
	/** @param {boolean | number} value @returns {AST.TypeNode} */
	const lit_type = (value) =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSLiteralType',
			literal: b.literal(value),
			metadata: { path: [] },
		});
	const literal_union = /** @type {AST.TypeNode} */ ({
		type: 'TSUnionType',
		types: [
			b.ts_keyword_type('string'),
			b.ts_keyword_type('number'),
			b.ts_keyword_type('bigint'),
			b.ts_keyword_type('boolean'),
			b.ts_keyword_type('null'),
			b.ts_keyword_type('undefined'),
		],
		metadata: { path: [] },
	});
	const template_key = /** @type {AST.TypeNode} */ ({
		type: 'TSLiteralType',
		literal: /** @type {any} */ ({
			type: 'TemplateLiteral',
			expressions: [type_ref('T')],
			quasis: [
				{
					type: 'TemplateElement',
					value: { raw: '', cooked: '' },
					tail: false,
					metadata: { path: [] },
				},
				{
					type: 'TemplateElement',
					value: { raw: '', cooked: '' },
					tail: true,
					metadata: { path: [] },
				},
			],
			metadata: { path: [] },
		}),
		metadata: { path: [] },
	});
	const mapped = /** @type {AST.TypeNode} */ (
		/** @type {unknown} */ ({
			type: 'TSMappedType',
			typeParameter: /** @type {any} */ ({
				type: 'TSTypeParameter',
				name: b.id('K'),
				constraint: template_key,
				metadata: { path: [] },
			}),
			nameType: null,
			typeAnnotation: lit_type(1),
			metadata: { path: [] },
		})
	);
	const empty_object = /** @type {AST.TypeNode} */ ({
		type: 'TSTypeLiteral',
		members: [],
		metadata: { path: [] },
	});
	const is_open_key = /** @type {AST.TypeNode} */ ({
		type: 'TSParenthesizedType',
		typeAnnotation: /** @type {AST.TypeNode} */ ({
			type: 'TSConditionalType',
			checkType: empty_object,
			extendsType: mapped,
			trueType: lit_type(true),
			falseType: lit_type(false),
			metadata: { path: [] },
		}),
		metadata: { path: [] },
	});
	const body = /** @type {AST.TypeNode} */ ({
		type: 'TSConditionalType',
		checkType: type_ref('T'),
		extendsType: literal_union,
		trueType: is_open_key,
		falseType: lit_type(true),
		metadata: { path: [] },
	});
	return /** @type {AST.Statement} */ (
		/** @type {unknown} */ ({
			type: 'TSTypeAliasDeclaration',
			id: b.id(alias_name),
			typeParameters: {
				type: 'TSTypeParameterDeclaration',
				params: [
					{
						type: 'TSTypeParameter',
						name: b.id('T'),
						metadata: { path: [] },
					},
				],
				metadata: { path: [] },
			},
			typeAnnotation: body,
			metadata: { path: [] },
		})
	);
}

/**
 * Build a conditional type that resolves to `never` only when `typeof <id>` is
 * a finite literal/boolean/enum/nullish union (or already `never`), and to
 * `unknown` for open primitives (`string`, `number`, `bigint`), infinite
 * template literals (`` `id-${string}` ``), branded primitives, `any`,
 * `unknown`, `symbol`, or non-primitive objects.
 * @param {string} value_name
 * @param {string} helper_alias_name
 * @returns {AST.TypeNode}
 */
function create_finite_union_never_type(value_name, helper_alias_name) {
	/** @returns {AST.TypeNode} */
	const typeof_value = () =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSTypeQuery',
			exprName: b.id(value_name),
			typeArguments: undefined,
			metadata: { path: [] },
		});
	/** @param {AST.TypeNode} element @returns {AST.TypeNode} */
	const tuple = (element) =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSTupleType',
			elementTypes: [element],
			metadata: { path: [] },
		});
	/**
	 * @param {AST.TypeNode} checkType
	 * @param {AST.TypeNode} extendsType
	 * @param {AST.TypeNode} trueType
	 * @param {AST.TypeNode} falseType
	 * @returns {AST.TypeNode}
	 */
	const conditional = (checkType, extendsType, trueType, falseType) =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSConditionalType',
			checkType,
			extendsType,
			trueType,
			falseType,
			metadata: { path: [] },
		});
	/** @param {boolean | number} value @returns {AST.TypeNode} */
	const lit_type = (value) =>
		/** @type {AST.TypeNode} */ ({
			type: 'TSLiteralType',
			literal: b.literal(value),
			metadata: { path: [] },
		});
	const any_intersection = /** @type {AST.TypeNode} */ ({
		type: 'TSIntersectionType',
		types: [lit_type(1), typeof_value()],
		metadata: { path: [] },
	});
	const helper_call = /** @type {AST.TypeNode} */ ({
		type: 'TSTypeReference',
		typeName: b.id(helper_alias_name),
		typeArguments: {
			type: 'TSTypeParameterInstantiation',
			params: [typeof_value()],
			metadata: { path: [] },
		},
		metadata: { path: [] },
	});

	// [0] extends [1 & typeof __tsrx_d] ? unknown
	//   : [typeof __tsrx_d] extends [never] ? never
	//   : [true] extends [__tsrx_f<typeof __tsrx_d>] ? unknown
	//   : never
	return conditional(
		tuple(lit_type(0)),
		tuple(any_intersection),
		b.ts_keyword_type('unknown'),
		conditional(
			tuple(typeof_value()),
			tuple(b.ts_keyword_type('never')),
			b.ts_keyword_type('never'),
			conditional(
				tuple(lit_type(true)),
				tuple(helper_call),
				b.ts_keyword_type('unknown'),
				b.ts_keyword_type('never'),
			),
		),
	);
}

/**
 * Build a synthetic `default:` arm that forces TypeScript to check switch
 * exhaustiveness for finite literal unions in strict `typeOnly` output while
 * remaining silent for open primitives, infinite template literals, branded
 * primitives, `any`, `unknown`, and objects.
 * @param {AST.Expression} discriminant_expr
 * @param {AST.Node} origin
 * @returns {AST.SwitchCase}
 */
function create_exhaustive_default_case(discriminant_expr, origin) {
	const value_name = '__tsrx_d';
	const helper_alias_name = '__tsrx_f';
	const exhaustive_id = b.id('__tsrx_exhaustive');
	exhaustive_id.typeAnnotation = b.ts_type_annotation(
		create_finite_union_never_type(value_name, helper_alias_name),
	);
	exhaustive_id.metadata = {
		path: [],
		verify_only: true,
		...(typeof origin.start === 'number' && typeof origin.end === 'number'
			? { source_length: origin.end - origin.start }
			: {}),
	};
	if (has_location(origin)) {
		set_loc(exhaustive_id, origin);
	}
	return b.switch_case(null, [
		b.block([
			b.const(b.id(value_name), discriminant_expr),
			create_finite_member_helper_alias(helper_alias_name),
			b.const(exhaustive_id, b.id(value_name)),
			b.stmt(b.unary('void', b.id('__tsrx_exhaustive'))),
			create_null_return_statement(),
		]),
	]);
}

/**
 * @param {AST.SwitchStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
export function switch_statement_to_jsx_child(node, transform_context) {
	const check_exhaustive =
		transform_context.strict &&
		transform_context.typeOnly &&
		node.cases.length > 0 &&
		node.cases.every(
			(switch_case) => switch_case.test !== null && is_static_switch_case_test(switch_case.test),
		);

	if (check_exhaustive && !is_narrowable_switch_discriminant(node.discriminant)) {
		const switch_temp = create_generated_identifier('__tsrx_switch');
		const switch_stmt = build_render_switch_statement(
			{ ...node, discriminant: clone_identifier(switch_temp) },
			transform_context,
			create_exhaustive_default_case(clone_identifier(switch_temp), node.discriminant),
		);
		return to_jsx_expression_container(
			b.call(b.arrow([], b.block([b.const(switch_temp, node.discriminant), switch_stmt]))),
		);
	}

	const exhaustive_default = check_exhaustive
		? create_exhaustive_default_case(
				clone_switch_discriminant_for_exhaustiveness(node.discriminant),
				node.discriminant,
			)
		: null;
	const switch_stmt = build_render_switch_statement(node, transform_context, exhaustive_default);
	const has_returning_default =
		exhaustive_default !== null ||
		(transform_context.strict &&
			transform_context.typeOnly &&
			switch_stmt.cases.some((switch_case) => switch_case.test === null));
	const body = has_returning_default
		? [switch_stmt]
		: [switch_stmt, create_null_return_statement()];
	return to_jsx_expression_container(b.call(b.arrow([], b.block(body))));
}

/**
 * Transform an `@try { ... } @pending { ... } @catch (err, reset) { ... }` block
 * into React `<TsrxErrorBoundary>` and/or `<Suspense>` JSX elements.
 *
 * - `@pending` → `<Suspense fallback={...}>`
 * - `@catch` → `<TsrxErrorBoundary fallback={(err, reset) => ...}>`
 * - both → ErrorBoundary wraps Suspense
 * - JavaScript `try/finally` is not part of component template control flow
 *
 * @param {AST.TryStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function try_statement_to_jsx_child(node, transform_context) {
	const pending = node.pending;
	const handler = node.handler;
	const finalizer = node.finalizer;

	if (finalizer) {
		error(
			TSRX_ERRORS.TEMPLATE_TRY_FINALLY(transform_context.platform.name),
			transform_context.filename,
			finalizer,
			transform_context.errors,
			transform_context.comments,
		);
	}

	if (!pending && !handler) {
		error(
			TSRX_ERRORS.TEMPLATE_TRY_HANDLER,
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);
		return to_jsx_expression_container(create_null_literal());
	}

	if (pending && transform_context.platform.validation.unsupportedTryPendingMessage) {
		error(
			transform_context.platform.validation.unsupportedTryPendingMessage,
			transform_context.filename,
			pending,
			transform_context.errors,
			transform_context.comments,
			DIAGNOSTIC_CODES.TARGET_PENDING_UNSUPPORTED,
		);
	}

	// Build the try body content as JSX children
	const try_body_nodes = node.block.body || [];
	const try_content = try_body_to_jsx_child(try_body_nodes, transform_context);

	/** @type {ESTreeJSX.JSXRenderNode} */
	let result = try_content;

	// Wrap in <Suspense> if pending block exists
	if (pending) {
		transform_context.needs_suspense = true;
		const pending_body_nodes = pending.body || [];
		/** @type {ESTreeJSX.JSXRenderNode | AST.Expression} */
		let fallback_body =
			pending_body_nodes.length === 0
				? create_null_literal()
				: transform_context.platform.jsx.pendingFallback === 'try-body'
					? try_body_to_jsx_child(pending_body_nodes, transform_context)
					: statement_body_to_jsx_child(pending_body_nodes, transform_context);
		if (
			transform_context.platform.jsx.pendingFallbackNode &&
			fallback_body.type !== 'JSXElement' &&
			fallback_body.type !== 'JSXFragment'
		) {
			// An empty fragment for an empty `@pending`, and around a body that can
			// render nothing, such as a lone `@if`.
			fallback_body = b.jsx_fragment(
				pending_body_nodes.length === 0
					? []
					: [
							fallback_body.type === 'JSXExpressionContainer'
								? fallback_body
								: to_jsx_expression_container(/** @type {AST.Expression} */ (fallback_body)),
						],
			);
		}
		const fallback_content =
			fallback_body.type === 'JSXExpressionContainer'
				? fallback_body
				: to_jsx_expression_container(/** @type {AST.Expression} */ (fallback_body));

		const custom_pending = transform_context.platform.hooks?.createPendingBoundary?.(
			result,
			fallback_content,
			transform_context,
			node,
		);
		if (custom_pending != null) {
			result = custom_pending;
		} else {
			// The keyword the fallback came from, and — since `<Suspense>` is the
			// outermost thing `@try` produced unless a `@catch` wraps it below —
			// the keyword the boundary itself came from.
			const fallback_name = stamp_directive_origin(
				b.jsx_id('fallback'),
				node.pendingKeyword,
				'@pending',
				transform_context,
			);
			result = create_jsx_element(
				SUSPENSE_INTERNAL_NAME,
				[b.jsx_attribute(fallback_name, fallback_content)],
				[result],
			);
			stamp_directive_origin(result.openingElement.name, node, '@try', transform_context);
		}
	}

	// Wrap in <TsrxErrorBoundary> if catch block exists
	if (handler) {
		transform_context.needs_error_boundary = true;

		const catch_params = [];
		if (handler.param) {
			catch_params.push(handler.param);
		} else {
			catch_params.push(create_generated_identifier('_error'));
		}
		if (handler.resetParam) {
			catch_params.push(handler.resetParam);
		} else {
			catch_params.push(create_generated_identifier('_reset'));
		}

		const catch_body_nodes = handler.body.body || [];

		// Add catch params to available_bindings so static hoisting
		// correctly identifies references to err/reset as non-static
		const saved_catch_bindings = transform_context.available_bindings;
		transform_context.available_bindings = new Map(saved_catch_bindings);
		for (const param of catch_params) {
			collect_pattern_bindings(param, transform_context.available_bindings);
		}

		const fallback_component =
			transform_context.platform.hooks?.createErrorFallbackComponent?.(
				catch_body_nodes,
				catch_params,
				transform_context,
				node,
			) ?? null;

		// A platform fallback component already holds the lowered catch body, so
		// the fallback function renders it instead of lowering the body again.
		const fallback_fn = b.arrow(
			catch_params,
			b.block(
				fallback_component
					? [b.return(clone_ast_node(fallback_component.component_element, false))]
					: build_render_statements(catch_body_nodes, true, transform_context),
				has_location(handler.body) ? handler.body : undefined,
			),
			false,
			undefined,
			has_location(handler) ? handler : undefined,
		);

		transform_context.available_bindings = saved_catch_bindings;

		const boundary_content =
			transform_context.platform.hooks?.createErrorBoundaryContent?.(
				result,
				transform_context,
				node,
			) ?? null;

		const custom_boundary =
			transform_context.platform.hooks?.createErrorBoundary?.(
				result,
				try_content,
				fallback_fn,
				transform_context,
				node,
				{ fallbackComponent: fallback_component },
			) ?? null;

		if (custom_boundary) {
			result = custom_boundary;
		} else {
			const fallback_name = stamp_directive_origin(
				b.jsx_id('fallback'),
				node.handlerKeyword,
				'@catch',
				transform_context,
			);
			result = create_jsx_element(
				ERROR_BOUNDARY_INTERNAL_NAME,
				[
					b.jsx_attribute(fallback_name, to_jsx_expression_container(fallback_fn)),
					...(boundary_content
						? [b.jsx_attribute(b.jsx_id('content'), to_jsx_expression_container(boundary_content))]
						: []),
				],
				boundary_content ? [] : [result],
			);
			// `@try` names the OUTERMOST boundary it produced. With a `@pending`
			// that is the `<Suspense>` stamped above, and this element merely
			// wraps it; without one, the error boundary is what `@try` became.
			if (!pending) {
				stamp_directive_origin(result.openingElement.name, node, '@try', transform_context);
			}
		}
	}

	// result is a JSXElement, but we need to return a JSXExpressionContainer
	// for embedding in the parent component's render return
	if (result.type === 'JSXElement') {
		if (transform_context.platform.imports.tryBody && !transform_context.typeOnly) {
			key_try_site(result, transform_context);
		}
		return to_jsx_expression_container(result);
	}

	return result.type === 'JSXExpressionContainer'
		? result
		: to_jsx_expression_container(/** @type {AST.Expression} */ (result));
}

/**
 * A `@try` body as the boundary's child, or a `@pending` body as the
 * `Suspense` fallback. See `imports.tryBody` and `jsx.pendingFallback`.
 *
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function try_body_to_jsx_child(body_nodes, transform_context) {
	if (
		!transform_context.platform.imports.tryBody ||
		transform_context.typeOnly ||
		body_nodes.some(suspends_enclosing_function)
	) {
		return statement_body_to_jsx_child(body_nodes, transform_context);
	}

	transform_context.needs_try_body = true;
	const render_fn = b.arrow(
		[],
		b.block(build_render_statements(body_nodes, true, transform_context)),
	);
	return create_jsx_element(
		TRY_BODY_INTERNAL_NAME,
		[b.jsx_attribute(b.jsx_id('render'), to_jsx_expression_container(render_fn))],
		[],
	);
}

/**
 * Key attributes `key_try_site` added, which a loop key extends.
 *
 * @type {WeakSet<ESTreeJSX.JSXAttribute>}
 */
const try_site_keys = new WeakSet();

/**
 * Keys the outermost element a `@try` produced with a name for its site.
 * Every `@try` lowers to the same component types, so without it React would
 * reuse one site's boundary state and body hooks for another `@try` rendered
 * in the same slot, such as the other arm of an `@if`. A loop key placed on
 * the element later is combined with it (see `apply_key_to_jsx_element`).
 *
 * @param {AST.TSRXJSXElement} element
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function key_try_site(element, transform_context) {
	transform_context.try_site_index += 1;
	const key = b.jsx_attribute(b.jsx_id('key'), b.literal(`try${transform_context.try_site_index}`));
	try_site_keys.add(key);
	element.openingElement.attributes.push(key);
}

/**
 * Whether `node` holds an `await` or `yield` that belongs to the function
 * enclosing it.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function suspends_enclosing_function(node) {
	if (is_function_node(node)) return false;
	if (
		node.type === 'AwaitExpression' ||
		node.type === 'YieldExpression' ||
		(node.type === 'ForOfStatement' && node.await) ||
		(node.type === 'VariableDeclaration' && node.kind === 'await using') ||
		(node.type === 'JSXForExpression' && node.statementType === 'ForOfStatement' && node.await)
	) {
		return true;
	}
	return child_nodes(node).some(suspends_enclosing_function);
}

/**
 * Create a simple JSX element AST node.
 *
 * @param {string} tag_name
 * @param {ESTreeJSX.JSXAttributeNode[]} attributes
 * @param {AST.TSRXJSXElement['children']} children
 * @returns {AST.TSRXJSXElement}
 */
function create_jsx_element(tag_name, attributes, children) {
	const self_closing = children.length === 0;
	const opening_element = b.jsx_opening_element(b.jsx_id(tag_name), attributes, self_closing);
	const closing_element = self_closing ? null : b.jsx_closing_element(b.jsx_id(tag_name));
	return b.jsx_element_fresh(opening_element, closing_element, children);
}

/**
 * Inject runtime-helper import declarations the transform decided it needed
 * during the walk: `Suspense` for `@try { ... } @pending { ... }`,
 * `TsrxErrorBoundary` for `@try { ... } @catch (...)`, and `mergeRefs` for
 * elements with multiple `ref` attributes under the `'merge-refs'`
 * strategy. Import sources are platform-specific.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @param {Pick<JsxPlatform, 'imports'>} platform
 * @param {string} suspense_source - effective suspense import source after
 *   applying any per-call override from JsxTransformOptions.suspenseSource.
 */
function inject_try_imports(program, transform_context, platform, suspense_source) {
	/** @type {AST.ImportDeclaration[]} */
	const imports = [];

	if (transform_context.needs_fragment && platform.imports.fragment) {
		imports.push(b.imports([['Fragment', FRAGMENT_INTERNAL_NAME]], platform.imports.fragment));
	}

	if (transform_context.needs_suspense) {
		imports.push(b.imports([['Suspense', SUSPENSE_INTERNAL_NAME]], suspense_source));
	}

	if (
		(transform_context.needs_for_of_iterable || transform_context.needs_for_of_iterable_async) &&
		platform.imports.forOfIterableHelper
	) {
		const specifiers = [];
		if (transform_context.needs_for_of_iterable) {
			specifiers.push(b.import_specifier('map_iterable', MAP_ITERABLE_INTERNAL_NAME));
		}
		if (transform_context.needs_for_of_iterable_async) {
			specifiers.push(b.import_specifier('map_iterable_async', MAP_ITERABLE_ASYNC_INTERNAL_NAME));
		}
		imports.push(b.import_declaration(specifiers, platform.imports.forOfIterableHelper));
	}

	if (transform_context.needs_error_boundary) {
		imports.push(
			b.imports(
				[['TsrxErrorBoundary', ERROR_BOUNDARY_INTERNAL_NAME]],
				platform.imports.errorBoundary,
			),
		);
	}

	if (transform_context.needs_try_body && platform.imports.tryBody) {
		imports.push(b.imports([['TsrxTryBody', TRY_BODY_INTERNAL_NAME]], platform.imports.tryBody));
	}

	const merge_refs_source =
		transform_context.needs_merge_refs && platform.imports.mergeRefs
			? platform.imports.mergeRefs
			: null;
	const normalize_spread_props_source =
		transform_context.needs_normalize_spread_props && platform.imports.refProp
			? platform.imports.refProp
			: null;
	const normalize_spread_props_for_ref_attr_source =
		transform_context.needs_normalize_spread_props_for_ref_attr && platform.imports.refProp
			? platform.imports.refProp
			: null;

	// A JSX runtime that evaluates attributes left to right copies a spread once,
	// so it gets the normalizers that return their copy: handing back the
	// original bag would make the copy read its getters a second time.
	const copies_spread = transform_context.platform.jsx?.hostSpreadRefBinding === 'in-place';
	// Those normalizers merge a bag's refs as `merge_element_refs` does when the
	// platform lets elements share a merged ref.
	const shares_merged_refs =
		!transform_context.typeOnly && transform_context.platform.jsx?.shareMergedRefs === true;

	/** @type {Map<string, AST.ImportSpecifier[]>} */
	const ref_imports = new Map();

	if (merge_refs_source !== null) {
		add_ref_import_specifier(
			ref_imports,
			merge_refs_source,
			b.import_specifier(
				shares_merged_refs ? 'merge_element_refs' : 'mergeRefs',
				MERGE_REFS_INTERNAL_NAME,
			),
		);
	}

	if (transform_context.needs_merge_spread_class && platform.imports.refProp) {
		add_ref_import_specifier(
			ref_imports,
			platform.imports.refProp,
			b.import_specifier('merge_spread_class', MERGE_SPREAD_CLASS_INTERNAL_NAME),
		);
	}

	if (transform_context.needs_join_scope_class && platform.imports.refProp) {
		add_ref_import_specifier(
			ref_imports,
			platform.imports.refProp,
			b.import_specifier('join_scope_class', JOIN_SCOPE_CLASS_INTERNAL_NAME),
		);
	}

	if (normalize_spread_props_source !== null) {
		add_ref_import_specifier(
			ref_imports,
			normalize_spread_props_source,
			b.import_specifier(
				copies_spread
					? shares_merged_refs
						? 'copy_spread_props_sharing_refs'
						: 'copy_spread_props'
					: 'normalize_spread_props',
				NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
			),
		);
	}

	if (normalize_spread_props_for_ref_attr_source !== null) {
		add_ref_import_specifier(
			ref_imports,
			normalize_spread_props_for_ref_attr_source,
			b.import_specifier(
				copies_spread
					? shares_merged_refs
						? 'copy_spread_props_for_ref_attr_sharing_refs'
						: 'copy_spread_props_for_ref_attr'
					: 'normalize_spread_props_for_ref_attr',
				NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
			),
		);
	}

	if (transform_context.needs_spread_ref_bags && platform.imports.refProp) {
		add_ref_import_specifier(
			ref_imports,
			platform.imports.refProp,
			b.import_specifier('spread_ref_bags', SPREAD_REF_BAGS_INTERNAL_NAME),
		);
	}

	for (const [source, ref_specifiers] of ref_imports) {
		imports.push(b.import_declaration(ref_specifiers, source));
	}

	if (imports.length > 0) {
		insert_after_directives(program, imports);
	}
}

/**
 * @param {Map<string, AST.ImportSpecifier[]>} imports
 * @param {string} source
 * @param {AST.ImportSpecifier} specifier
 */
function add_ref_import_specifier(imports, source, specifier) {
	const specifiers = imports.get(source);
	if (specifiers) {
		specifiers.push(specifier);
	} else {
		imports.set(source, [specifier]);
	}
}

/**
 * @param {AST.IfStatement | AST.JSXIfExpression} node
 * @param {TransformContext} transform_context
 * @returns {AST.IfStatement}
 */
function create_render_if_statement(node, transform_context) {
	const consequent_body =
		node.consequent.type === 'BlockStatement' ? node.consequent.body : [node.consequent];
	if (is_template_if_node(node)) {
		validate_if_body_control_flow(consequent_body, transform_context);
	}

	let alternate = null;
	if (node.alternate) {
		if (is_if_control_node(node.alternate)) {
			alternate = create_render_if_statement(node.alternate, transform_context);
		} else {
			const alternate_body =
				node.alternate.type === 'BlockStatement' ? node.alternate.body : [node.alternate];
			if (is_template_if_node(node)) {
				validate_if_body_control_flow(alternate_body, transform_context);
			}
			alternate = set_loc(
				b.block(build_render_statements(alternate_body, true, transform_context)),
				node.alternate,
			);
		}
	}

	return set_loc(
		b.if(
			node.test,
			set_loc(
				b.block(build_render_statements(consequent_body, true, transform_context)),
				node.consequent,
			),
			alternate,
		),
		node,
	);
}

/**
 * @param {AST.SwitchStatement} switch_node
 * @param {TransformContext} transform_context
 * @param {AST.SwitchCase | null} [exhaustive_default]
 * @returns {AST.SwitchStatement}
 */
function build_render_switch_statement(switch_node, transform_context, exhaustive_default = null) {
	const new_cases = switch_node.cases.map((original_case) => {
		const { own_body, has_terminator } = summarize_switch_case(original_case);

		if (own_body.length === 0 && !has_terminator) {
			return set_loc(
				b.switch_case(original_case.test, [create_null_return_statement()]),
				original_case,
			);
		}

		/** @type {AST.Statement[]} */
		const case_body = [];
		/** @type {ESTreeJSX.JSXElement['children']} */
		/** @type {ESTreeJSX.JSXRenderChild[]} */
		const render_nodes = [];
		let has_terminal = false;

		for (const child of own_body) {
			// A `return` the parser reported (TSRX2009) is kept as a statement, so
			// the code after it stays in a collecting compile's output.
			if (child.type === 'ReturnStatement' && !child.metadata?.invalid_tsrx_template_return) {
				case_body.push(child);
				has_terminal = true;
				break;
			}
			if (is_render_child_node(child)) {
				render_nodes.push(to_jsx_child(child, transform_context));
			} else if (is_bare_render_expression(child)) {
				render_nodes.push(to_jsx_expression_container(child, child));
			} else {
				case_body.push(child);
			}
		}

		if (!has_terminal) {
			if (render_nodes.length > 0) {
				case_body.push(
					create_component_return_statement(
						render_nodes,
						original_case,
						true,
						transform_context.typeOnly,
					),
				);
			} else if (case_body.length > 0) {
				case_body.push(create_null_return_statement());
			} else if (has_terminator) {
				case_body.push(create_null_return_statement());
			}
		}

		// Each arm is its own template block, but the cases of a JS `switch` share
		// one lexical scope, so an arm's setup locals get a block of their own.
		return set_loc(
			b.switch_case(original_case.test, case_body.length > 1 ? [b.block(case_body)] : case_body),
			original_case,
		);
	});

	if (exhaustive_default) {
		new_cases.push(exhaustive_default);
	}

	return b.switch(
		switch_node.discriminant,
		new_cases,
		has_location(switch_node) ? switch_node : undefined,
	);
}

/**
 * @returns {AST.ReturnStatement}
 */
function create_null_return_statement() {
	return b.return(b.literal(null));
}

/**
 * @param {AST.Expression} expression
 * @param {AST.Node | AST.NodeWithLocation} [source_node]
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function to_jsx_expression_container(expression, source_node = expression) {
	// NOTE: JSXExpressionContainer nodes are intentionally created without loc.
	// They are synthetic wrappers whose source positions do not correspond to
	// entries in the generated source map, so adding loc causes Volar mapping failures.
	return {
		type: 'JSXExpressionContainer',
		expression,
		metadata: { path: [] },
	};
}

/**
 * Dispatch point for element attribute transformation. Platforms can transform
 * the parser-native JSX attributes via `hooks.transformElementAttributes`.
 * Whether or not the hook is used, the result is run through
 * `merge_duplicate_refs` so platforms with a
 * `multiRefStrategy` can compose an explicit `ref={...}` with compiler-
 * synthesized refs created for host spreads.
 *
 * Before lowering, the raw attribute list is validated to reject elements
 * with more than one TSX-style `ref={...}` attribute — that shape produces
 * duplicate JSX props which the JSX runtime collapses to last-wins (and
 * which TypeScript can't type cleanly).
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} attrs
 * @param {TransformContext} transform_context
 * @param {AST.TSRXJSXElement} element
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function transform_element_attributes_dispatch(attrs, transform_context, element) {
	validate_at_most_one_ref_attribute(attrs, transform_context);
	const is_component = is_component_like_element(element);
	const preprocess = transform_context.platform.hooks?.preprocessElementAttributes;
	if (preprocess) {
		attrs = preprocess(attrs, transform_context, element);
	}
	const hook = transform_context.platform.hooks?.transformElementAttributes;
	const result = hook ? hook(attrs, transform_context, element) : attrs;
	// An element in plain-JS expression position reaches BOTH lowering sites —
	// the JSXOpeningElement visitor above and this dispatch — so without the
	// marker its host ref/spread is lowered twice.
	const already_lowered = element?.openingElement?.metadata?.host_ref_spread_lowered === true;
	return merge_duplicate_refs(
		already_lowered ? result : normalize_host_ref_spreads(result, !is_component, transform_context),
		transform_context,
	);
}

/**
 * @param {AST.TSRXJSXElement | ESTreeJSX.JSXElement} element
 * @returns {boolean}
 */
export function is_component_like_element(element) {
	const name = element?.openingElement?.name;
	if (!name) return false;
	// As in `is_component_jsx_name`, only a lowercase first letter makes a host tag.
	if (name.type === 'Identifier') return !/^[a-z]/.test(name.name);
	if (name.type === 'JSXIdentifier') return !/^[a-z]/.test(name.name);
	if (name.type === 'MemberExpression') return true;
	if (name.type === 'JSXMemberExpression') return true;
	return false;
}

/**
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @returns {boolean}
 */
function is_component_like_jsx_name(name) {
	if (!name) return false;
	if (name.type === 'JSXIdentifier') return !/^[a-z]/.test(name.name);
	if (name.type === 'JSXMemberExpression') return true;
	return false;
}

/**
 * @param {ESTreeJSX.JSXAttributeNode[]} attrs
 * @param {boolean} is_host
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function normalize_host_ref_spreads(attrs, is_host, transform_context) {
	if (!is_host) return attrs;

	const strategy = transform_context.platform.jsx?.hostSpreadRefStrategy;
	const has_ref = attrs.some((attr) => is_jsx_ref_attribute(attr));
	const spread_count = attrs.filter((attr) => attr.type === 'JSXSpreadAttribute').length;
	// Types do not depend on which spread applies a ref, so the type-only print
	// merges the bags' refs into the element's own as for other targets.
	if (strategy === 'spread' && has_ref && spread_count > 1 && !transform_context.typeOnly) {
		return lower_spread_ref_bags(
			attrs,
			create_generated_identifier(create_spread_props_name(transform_context)),
			transform_context,
		);
	}
	const needs_synthetic_spread_ref =
		strategy === 'explicit-ref-attr' || (has_ref && (strategy !== 'spread' || spread_count > 1));
	// Types do not depend on evaluation order, so the type-only print keeps
	// the initialized setup declaration.
	const bind_in_place = binds_host_spread_in_place(transform_context);
	const own_ref_index = attrs.findIndex((attr) => is_jsx_ref_attribute(attr));
	// The merged `ref` reads each bag's ref, so it has to follow the last spread.
	// An own `ref` written before a spread is still evaluated where it is
	// written: it is assigned to a binding ahead of the next attribute, and the
	// merged ref reads the binding.
	const own_ref_id =
		keeps_merged_ref_in_place(transform_context) &&
		own_ref_index !== -1 &&
		attrs.some((attr, index) => index > own_ref_index && attr.type === 'JSXSpreadAttribute')
			? create_generated_identifier(create_own_ref_name(transform_context))
			: null;

	const lowered = attrs.flatMap(
		/**
		 * @param {ESTreeJSX.JSXAttributeNode} attr
		 * @returns {ESTreeJSX.JSXAttributeNode[]}
		 */
		(attr) => {
			if (attr.type !== 'JSXSpreadAttribute') {
				return [attr];
			}

			const normalize_helper = needs_synthetic_spread_ref
				? NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME
				: NORMALIZE_SPREAD_PROPS_INTERNAL_NAME;
			if (needs_synthetic_spread_ref) {
				transform_context.needs_normalize_spread_props_for_ref_attr = true;
			} else {
				transform_context.needs_normalize_spread_props = true;
			}
			const normalized = b.call(normalize_helper, attr.argument);

			if (needs_synthetic_spread_ref) {
				const normalized_id = create_generated_identifier(
					create_spread_props_name(transform_context),
				);
				// Bound in place, the bag is evaluated between the attributes around
				// it, as in native JSX; the setup declaration only declares the name.
				const in_place = bind_in_place && !suspends_in_deferred_spread(attr, transform_context);
				const spread = {
					...attr,
					argument: in_place
						? b.parenthesized(b.assignment('=', clone_identifier(normalized_id), normalized))
						: clone_identifier(normalized_id),
				};
				// A spread bag may be nullish (`{...props.optional}`) and spread to
				// nothing, as in native JSX, so its ref is read without throwing.
				// In the editor output the read carries the spread's location, so
				// TypeScript's error on it (a ref that doesn't fit the element) maps to
				// the spread (#1636). A build keeps its source map as it was.
				const spread_ref_loc = transform_context.typeOnly && has_location(attr) ? attr : undefined;
				const spread_ref_read = b.maybe_member(
					clone_identifier(normalized_id),
					'ref',
					spread_ref_loc,
				);
				if (spread_ref_loc) spread_ref_read.expression.metadata.spread_ref_read = true;
				const ref_attr = b.jsx_attribute(
					b.jsx_id('ref'),
					to_jsx_expression_container(spread_ref_read, attr),
					false,
					has_location(attr) ? attr : undefined,
				);
				ref_attr.metadata = { ...(ref_attr.metadata || {}) };
				ref_attr.metadata.synthetic_ref = true;
				add_jsx_setup_declaration(
					spread,
					in_place
						? b.let(clone_identifier(normalized_id))
						: b.let(clone_identifier(normalized_id), normalized),
				);

				return [spread, ref_attr];
			}

			return [
				{
					...attr,
					argument: normalized,
				},
			];
		},
	);

	if (own_ref_id !== null) {
		const own_ref = /** @type {ESTreeJSX.JSXRefAttribute} */ (attrs[own_ref_index]);
		// A spread before `key` makes a JSX compiler pass `key` in the props
		// (`createElement`) rather than as `jsx()`'s own argument, and a later
		// bag's `key` then replaces it (Preact and Hono read `jsx()`'s argument
		// first). So a `key` that no authored spread precedes moves ahead of the
		// binding spread added below; `jsx()` reads it after the props wherever it
		// is written.
		const first_spread_index = attrs.findIndex((attr) => attr.type === 'JSXSpreadAttribute');
		const keys = attrs.filter(
			(attr, index) =>
				index > own_ref_index && index < first_spread_index && is_key_attribute(attr),
		);
		for (const key of keys) {
			lowered.splice(lowered.indexOf(key), 1);
		}
		lowered.splice(lowered.indexOf(own_ref), 0, ...keys);
		const binding = b.assignment('=', clone_identifier(own_ref_id), own_ref.value.expression);
		const position = lowered.indexOf(own_ref);
		lowered[position] = {
			...own_ref,
			value: to_jsx_expression_container(clone_identifier(own_ref_id)),
			metadata: { ...own_ref.metadata, own_ref_bound: true },
		};
		// An attribute value may not be a sequence (oxc rejects one there), but a
		// spread argument may: the binding is evaluated in the spread right after
		// the `ref`, or else in a spread of its own.
		const next = lowered[position + 1];
		/** @type {ESTreeJSX.JSXSpreadAttribute} */
		let spread;
		if (next.type === 'JSXSpreadAttribute') {
			const argument =
				next.argument.type === 'ParenthesizedExpression' ? next.argument.expression : next.argument;
			spread = { ...next, argument: b.sequence([binding, argument]) };
			lowered[position + 1] = spread;
		} else {
			spread = b.jsx_spread_attribute(b.sequence([binding, b.literal(null)]));
			lowered.splice(position, 0, spread);
		}
		add_jsx_setup_declaration(spread, b.let(clone_identifier(own_ref_id)));
	}

	return lowered;
}

/**
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function create_own_ref_name(transform_context) {
	/** @type {string} */
	let name;
	do {
		if (transform_context.helper_state) {
			name = create_helper_name(transform_context.helper_state, 'ref');
		} else {
			transform_context.local_statement_component_index += 1;
			name = `_tsrx_ref_${transform_context.local_statement_component_index}`;
		}
		// Like a spread temporary, it skips any name the author wrote.
	} while (source_mentions_identifier(transform_context.source, name));
	return name;
}

/**
 * Lower the host spreads of an element with more than one beside its own
 * `ref`, for `hostSpreadRefStrategy: 'spread'`. Such a JSX runtime applies
 * only the last spread's `ref`, so the bags go through one `spread_ref_bags`
 * group from `imports.refProp`: each spread gets its bag without a `ref`, and
 * a spread of the group's `refs` after the last one carries every bag's ref.
 * The element keeps its own `ref` as written. Each bag stays inside an arrow,
 * so the runtime evaluates it when it reads the spread.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} attrs
 * @param {AST.Identifier} group_id
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
export function lower_spread_ref_bags(attrs, group_id, transform_context) {
	transform_context.needs_spread_ref_bags = true;

	/** @type {AST.Expression[]} */
	const sources = [];
	/** @type {ESTreeJSX.JSXAttributeNode[]} */
	const lowered = [];
	/** @type {ESTreeJSX.JSXSpreadAttribute | null} */
	let first_spread = null;
	let refs_index = 0;
	for (const attr of attrs) {
		if (attr.type !== 'JSXSpreadAttribute') {
			lowered.push(attr);
			continue;
		}
		/** @type {ESTreeJSX.JSXSpreadAttribute} */
		const spread = {
			...attr,
			argument: b.call(b.member(clone_identifier(group_id), 'bag'), b.literal(sources.length)),
		};
		sources.push(b.arrow([], attr.argument));
		first_spread ??= spread;
		lowered.push(spread);
		refs_index = lowered.length;
	}

	if (first_spread) {
		add_jsx_setup_declaration(
			first_spread,
			b.let(clone_identifier(group_id), b.call(SPREAD_REF_BAGS_INTERNAL_NAME, ...sources)),
		);
	}
	lowered.splice(
		refs_index,
		0,
		b.jsx_spread_attribute(b.member(clone_identifier(group_id), 'refs')),
	);
	return lowered;
}

/**
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function create_spread_props_name(transform_context) {
	/** @type {string} */
	let name;
	do {
		if (transform_context.helper_state) {
			name = create_helper_name(transform_context.helper_state, 'spread_props');
		} else {
			transform_context.local_statement_component_index += 1;
			name = `_tsrx_spread_props_${transform_context.local_statement_component_index}`;
		}
	} while (source_mentions_identifier(transform_context.source, name));
	return name;
}

/**
 * @param {AST.Node} node
 * @param {AST.Statement} declaration
 */
export function add_jsx_setup_declaration(node, declaration) {
	node.metadata ??= { path: [] };
	(node.metadata.generated_setup_declarations ??= []).push(declaration);
}

/**
 * @param {AST.Node} node
 * @param {Set<object>} [seen]
 * @returns {AST.Statement[]}
 */
export function extract_jsx_setup_declarations(node, seen = new Set()) {
	/** @type {AST.Statement[]} */
	const declarations = [];
	collect_jsx_setup_declarations(node, seen, declarations);
	return declarations;
}

/**
 * @param {unknown} value
 * @param {Set<object>} seen
 * @param {AST.Statement[]} declarations
 * @returns {void}
 */
function collect_jsx_setup_declarations(value, seen, declarations) {
	if (value == null || typeof value !== 'object' || seen.has(value)) return;
	seen.add(value);

	if ('type' in value && typeof value.type === 'string') {
		const node = /** @type {AST.Node} */ (value);
		if (node.metadata?.generated_setup_declarations) {
			declarations.push(...node.metadata.generated_setup_declarations);
			delete node.metadata.generated_setup_declarations;
		}
	}

	const record = /** @type {Record<string, unknown>} */ (value);
	for (const key of Object.keys(record)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		collect_jsx_setup_declarations(record[key], seen, declarations);
	}
}

/**
 * @param {AST.Expression | ESTreeJSX.JSXExpressionContainer} expression
 * @param {boolean} in_jsx_child
 * @returns {AST.Expression | ESTreeJSX.JSXExpressionContainer}
 */
function wrap_jsx_setup_declarations(expression, in_jsx_child) {
	const declarations = extract_jsx_setup_declarations(expression);
	if (declarations.length === 0) {
		return expression;
	}

	const return_expression =
		expression.type === 'JSXExpressionContainer' ? expression.expression : expression;
	const expression_loc = has_location(expression) ? expression : undefined;
	const call = b.call(
		b.arrow(
			[],
			b.block([...declarations, b.return(return_expression)], expression_loc),
			false,
			undefined,
			expression_loc,
		),
	);

	return in_jsx_child ? to_jsx_expression_container(call, expression) : call;
}

/**
 * Reject elements with more than one TSX-style `ref={...}` attribute.
 * This validator runs over the raw, pre-lowering attribute list so each
 * shape is still distinguishable by `type`.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} raw_attrs
 * @param {TransformContext} [transform_context]
 */
export function validate_at_most_one_ref_attribute(raw_attrs, transform_context) {
	/** @type {ESTreeJSX.JSXIdentifier[]} */
	const refs = [];
	for (const attr of raw_attrs) {
		if (!attr) continue;
		const is_ref_attr =
			attr.type === 'JSXAttribute' &&
			attr.name &&
			attr.name.type === 'JSXIdentifier' &&
			attr.name.name === 'ref';
		if (!is_ref_attr) continue;
		refs.push(/** @type {ESTreeJSX.JSXIdentifier} */ (attr.name));
	}
	if (refs.length < 2) {
		return;
	}
	for (let i = 0; i < refs.length; i++) {
		const node = refs[i];
		if (!transform_context?.collect && i === 0) {
			// when not collecting, only throw on the second duplicate
			continue;
		}
		error(
			TSRX_ERRORS.MULTIPLE_REFS,
			transform_context?.filename ?? null,
			node,
			transform_context?.errors,
			transform_context?.comments,
		);
	}
}

/**
 * Collapse an explicit `ref={...}` plus compiler-synthesized spread refs into
 * one attribute. The shape of the merged value depends on
 * `platform.jsx.multiRefStrategy`:
 *
 * - `'merge-refs'` — emit `ref={__mergeRefs(a, b, ...)}` and flag
 *   `needs_merge_refs` so an import is injected later. React and Preact
 *   need this because their runtimes dedupe duplicate `ref` props.
 * - `'array'` — emit `ref={[a, b, ...]}`. Solid's runtime iterates
 *   array refs natively, so no helper is required.
 * - `undefined` — return the list unchanged. The platform takes care
 *   of duplicate refs at runtime (or doesn't support them).
 *
 * Single-ref elements are left unchanged so trivial cases stay import-free and
 * produce no helper call. The exception is a ref list written as an array
 * literal, `ref={[a, b]}`, under `'merge-refs'`: those runtimes take a single
 * ref, so the list becomes `ref={__mergeRefs([a, b])}`.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} jsx_attrs
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
export function merge_duplicate_refs(jsx_attrs, transform_context) {
	const strategy = transform_context.platform.jsx.multiRefStrategy;
	if (!strategy) return jsx_attrs;

	let count = 0;
	let tsx_form_count = 0;
	for (const attr of jsx_attrs) {
		if (!is_jsx_ref_attribute(attr)) continue;
		count += 1;
		if (!attr.metadata?.synthetic_ref) tsx_form_count += 1;
	}
	if (count <= 1) {
		return strategy === 'merge-refs'
			? merge_ref_list_literal(jsx_attrs, transform_context)
			: jsx_attrs;
	}
	// Two or more genuine `ref={...}` (TSX-form) attributes are already a
	// validator-flagged compile error and TypeScript flags them as duplicate
	// JSX props. Leave them in place so the user gets all three signals
	// instead of silently composing them into `__mergeRefs(...)`.
	if (tsx_form_count >= 2) return jsx_attrs;

	/** @type {AST.Expression[]} */
	const ref_exprs = [];
	/** @type {ESTreeJSX.JSXAttributeNode[]} */
	const result = [];
	/** @type {ESTreeJSX.JSXRefAttribute | null} */
	let source_attr = null;
	let source_index = -1;
	for (const attr of jsx_attrs) {
		if (is_jsx_ref_attribute(attr)) {
			ref_exprs.push(attr.value.expression);
			// Inherit loc from the (at most one) `ref={expr}`-form attribute so
			// the kept `ref` keyword in the generated `ref={__mergeRefs(...)}`
			// retains a source mapping back to its original `ref=` keyword.
			if (!source_attr && !attr.metadata?.synthetic_ref) {
				source_attr = attr;
				source_index = result.length;
			}
		} else {
			result.push(attr);
		}
	}

	const merged_value =
		strategy === 'merge-refs'
			? b.call(b.id(MERGE_REFS_INTERNAL_NAME), ...ref_exprs)
			: b.array(ref_exprs);

	if (strategy === 'merge-refs') {
		transform_context.needs_merge_refs = true;
	}

	// Inherit start/end/loc from the (at most one) `ref={expr}`-form attribute
	// so segments.js emits a normal source-to-generated mapping for the
	// merged attribute and its name. Without this the kept `ref` keyword in
	// `ref={__mergeRefs(...)}` has no source mapping back to the user's `ref=`
	// keyword.
	const source_name = source_attr?.name;
	const source_name_location = has_location(source_name) ? source_name : undefined;
	const source_attr_location = has_location(source_attr) ? source_attr : undefined;
	const merged_name = build_jsx_id('ref', source_name_location);
	const merged_attr = build_jsx_attribute(
		merged_name,
		b.jsx_expression_container(merged_value),
		false,
		source_attr_location,
	);
	// Bound in place, the merged ref stays where the element's own `ref` is
	// written, so a JSX runtime that evaluates attributes left to right
	// evaluates that expression in authored order. An own `ref` written before
	// a spread is already bound to a name there, and the merged ref follows the
	// spread whose ref it reads.
	if (
		source_index !== -1 &&
		!source_attr?.metadata?.own_ref_bound &&
		keeps_merged_ref_in_place(transform_context)
	) {
		result.splice(source_index, 0, merged_attr);
	} else {
		result.push(merged_attr);
	}

	return result;
}

/**
 * Give an element's lone `ref={[a, b]}` to `__mergeRefs`, which applies every
 * ref in the list. The attribute keeps its name node and location, so its
 * mappings and metadata stay; a second pass sees the call and leaves it.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} jsx_attrs
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function merge_ref_list_literal(jsx_attrs, transform_context) {
	const index = jsx_attrs.findIndex(
		(attr) => is_jsx_ref_attribute(attr) && is_array_literal(attr.value.expression),
	);
	if (index === -1) return jsx_attrs;

	const attr = /** @type {ESTreeJSX.JSXRefAttribute} */ (jsx_attrs[index]);
	transform_context.needs_merge_refs = true;
	const merged_attr = build_jsx_attribute(
		attr.name,
		b.jsx_expression_container(b.call(b.id(MERGE_REFS_INTERNAL_NAME), attr.value.expression)),
		false,
		has_location(attr) ? attr : undefined,
	);
	merged_attr.metadata = { ...(attr.metadata || {}), ...(merged_attr.metadata || {}) };
	const result = [...jsx_attrs];
	result[index] = merged_attr;
	return result;
}

/**
 * An array literal, through parentheses and type assertions such as `as const`.
 *
 * @param {AST.Expression} expression
 * @returns {boolean}
 */
function is_array_literal(expression) {
	/** @type {any} */
	let node = expression;
	while (
		node.type === 'ParenthesizedExpression' ||
		node.type === 'TSAsExpression' ||
		node.type === 'TSSatisfiesExpression' ||
		node.type === 'TSNonNullExpression'
	) {
		node = node.expression;
	}
	return node.type === 'ArrayExpression';
}

/**
 * @param {TransformContext} transform_context
 * @returns {boolean}
 */
function binds_host_spread_in_place(transform_context) {
	return (
		!transform_context.typeOnly &&
		transform_context.platform.jsx?.hostSpreadRefBinding === 'in-place'
	);
}

/**
 * Whether a host spread's bag yields or awaits on a target whose JSX compiler
 * evaluates a spread in a render effect, which is one that reports the
 * `yield`s and `await`s it moves (`findDeferredTemplateYields`, TSRX2034;
 * `findDeferredTemplateAwaits`, TSRX2021). A `yield` or `await` can't run in
 * that effect, so such a bag isn't bound in place: it is evaluated once, in
 * its setup declaration before the element, where its generator or async
 * function runs it. A generator yields a value once, and an `await` settles
 * once, so the effect could never read it again.
 *
 * @param {ESTreeJSX.JSXSpreadAttribute} attr
 * @param {TransformContext} transform_context
 * @returns {boolean}
 */
function suspends_in_deferred_spread(attr, transform_context) {
	const hooks = transform_context.platform.hooks;
	const argument = /** @type {AST.Node} */ (attr.argument);
	return (
		(!!hooks?.findDeferredTemplateYields && find_own_yields(argument).length > 0) ||
		(!!hooks?.findDeferredTemplateAwaits && find_top_level_awaits(argument).length > 0)
	);
}

/**
 * Whether an element's merged `ref` stays where its own `ref` is written:
 * bound in place, on a JSX runtime that applies the `ref` in written order.
 * One that applies it after every other attribute (`jsx.refAfterProps`) gets
 * it last, as without the in-place binding, reading the bags spread before it.
 *
 * @param {TransformContext} transform_context
 * @returns {boolean}
 */
function keeps_merged_ref_in_place(transform_context) {
	return (
		binds_host_spread_in_place(transform_context) &&
		transform_context.platform.jsx.multiRefStrategy === 'merge-refs' &&
		!transform_context.platform.jsx.refAfterProps
	);
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {attr is ESTreeJSX.JSXRefAttribute}
 */
function is_jsx_ref_attribute(attr) {
	return (
		!!attr &&
		attr.type === 'JSXAttribute' &&
		!!attr.name &&
		attr.name.type === 'JSXIdentifier' &&
		attr.name.name === 'ref' &&
		!!attr.value &&
		attr.value.type === 'JSXExpressionContainer' &&
		!!attr.value.expression &&
		attr.value.expression.type !== 'JSXEmptyExpression'
	);
}

/**
 * Local alias used for the injected `mergeRefs` import. The leading
 * double-underscore matches the convention for compiler-generated
 * identifiers and avoids shadowing user-declared `mergeRefs` symbols.
 */
export const MERGE_REFS_INTERNAL_NAME = '__mergeRefs';
export const NORMALIZE_SPREAD_PROPS_INTERNAL_NAME = '__normalize_spread_props';
export const NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME =
	'__normalize_spread_props_for_ref_attr';
export const SPREAD_REF_BAGS_INTERNAL_NAME = '__spread_ref_bags';
/**
 * Local aliases for the components the transform imports itself: `Suspense`
 * for `@pending`, `TsrxErrorBoundary` for `@catch`, `TsrxTryBody` for a
 * `@try` or `@pending` body, and `Fragment` for keyed fragment rows. An
 * authored binding of the public name, imported or local, then neither
 * collides with the import nor replaces the generated element.
 */
export const SUSPENSE_INTERNAL_NAME = '__Suspense';
export const ERROR_BOUNDARY_INTERNAL_NAME = '__TsrxErrorBoundary';
export const TRY_BODY_INTERNAL_NAME = '__TsrxTryBody';
export const FRAGMENT_INTERNAL_NAME = '__Fragment';
/**
 * Point a generated node at the DIRECTIVE KEYWORD that produced it.
 *
 * A template directive is lowered away entirely — `@for` becomes a
 * `map_iterable` call, `@if` a conditional — so the keyword the author actually
 * wrote has no counterpart in the output and nothing in the source map reaches
 * it. Navigation tooling (the playground's compiled-output pane; anything else
 * tracing authored syntax to emitted code) therefore cannot resolve a cursor
 * placed on it.
 *
 * Opt-in via `options.inspect`. With the flag clear this returns the node
 * untouched, so the emitted bytes, the print's source map and every Volar
 * mapping derived from it are exactly what they were — the editor pipeline is
 * unaffected by construction.
 *
 * Only ONE identifying token per construct is stamped (the helper's callee, an
 * arm's identifier). Stamping a whole subtree would give the keyword a span
 * wide enough to shadow the finer mappings inside it, which is precisely the
 * failure the synthesized-`return` clamp used to produce.
 *
 * @template {AST.Node} T
 * @param {T} node the generated node to anchor
 * @param {AST.Node | AST.NodeWithLocation | null | undefined} directive the authored
 *   directive node; its `start`/`loc.start` IS the keyword
 * @param {string} keyword the authored spelling, `@` included
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function stamp_directive_origin(node, directive, keyword, transform_context) {
	if (!transform_context.inspect) return node;
	const start = directive?.start;
	const loc_start = directive?.loc?.start;
	if (typeof start !== 'number' || !loc_start) return node;
	// Confirm the authored spelling before claiming those bytes: the same
	// lowering also runs for constructs the author never wrote as a directive.
	if (transform_context.source?.startsWith(keyword, start) !== true) return node;

	node.start = start;
	node.end = start + keyword.length;
	node.loc = {
		start: { ...loc_start },
		end: { ...loc_start, column: loc_start.column + keyword.length },
	};
	return node;
}

export const MAP_ITERABLE_INTERNAL_NAME = '__map_iterable';
export const MAP_ITERABLE_ASYNC_INTERNAL_NAME = '__map_iterable_async';

const HTML_REF_TAG_NAMES = new Set(
	'a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr'.split(
		' ',
	),
);

const SVG_REF_TAG_NAMES = new Set(
	'a animate animateMotion animateTransform circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter foreignObject g image line linearGradient marker mask metadata mpath path pattern polygon polyline radialGradient rect script set stop style svg switch symbol text textPath title tspan use view'.split(
		' ',
	),
);

const MATHML_REF_TAG_NAMES = new Set(
	'annotation annotation-xml maction math merror mfrac mi mmultiscripts mn mo mover mpadded mphantom mprescripts mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover semantics'.split(
		' ',
	),
);

/**
 * Checks case-sensitive SVG tag-name membership, including names shared with HTML.
 * This does not infer an element's namespace from its surrounding context.
 * @param {string} name
 * @returns {boolean}
 */
export function is_svg_tag_name(name) {
	return SVG_REF_TAG_NAMES.has(name);
}

/**
 * Checks case-sensitive MathML tag-name membership without inferring an element's namespace.
 * @param {string} name
 * @returns {boolean}
 */
export function is_mathml_tag_name(name) {
	return MATHML_REF_TAG_NAMES.has(name);
}

/**
 * @param {ESTreeJSX.JSXElement | ESTreeJSX.JSXOpeningElement} element
 * @param {'html' | 'svg' | 'mathml'} [namespace]
 * @returns {AST.TypeNode | null}
 */
export function create_element_ref_target_type(element, namespace) {
	const tag_name = get_element_ref_tag_name(element);
	return tag_name === null ? null : create_element_ref_target_type_for_name(tag_name, namespace);
}

/**
 * @param {string} tag_name
 * @param {'html' | 'svg' | 'mathml'} [namespace]
 * @returns {AST.TypeNode}
 */
export function create_element_ref_target_type_for_name(tag_name, namespace = 'html') {
	const resolved_namespace =
		tag_name === 'svg'
			? 'svg'
			: tag_name === 'math'
				? 'mathml'
				: namespace === 'html'
					? infer_ref_namespace(tag_name)
					: namespace;

	if (resolved_namespace === 'svg') {
		return SVG_REF_TAG_NAMES.has(tag_name)
			? create_tag_name_map_ref_type('SVGElementTagNameMap', tag_name)
			: b.ts_type_reference(b.id('SVGElement'));
	}
	if (resolved_namespace === 'mathml') {
		return MATHML_REF_TAG_NAMES.has(tag_name)
			? create_tag_name_map_ref_type('MathMLElementTagNameMap', tag_name)
			: b.ts_type_reference(b.id('MathMLElement'));
	}
	return HTML_REF_TAG_NAMES.has(tag_name)
		? create_tag_name_map_ref_type('HTMLElementTagNameMap', tag_name)
		: b.ts_type_reference(b.id('HTMLElement'));
}

/**
 * @param {string} tag_name
 * @returns {'html' | 'svg' | 'mathml'}
 */
function infer_ref_namespace(tag_name) {
	if (HTML_REF_TAG_NAMES.has(tag_name)) return 'html';
	if (SVG_REF_TAG_NAMES.has(tag_name)) return 'svg';
	if (MATHML_REF_TAG_NAMES.has(tag_name)) return 'mathml';
	return 'html';
}

/**
 * @param {ESTreeJSX.JSXElement | ESTreeJSX.JSXOpeningElement} element
 * @returns {string | null}
 */
function get_element_ref_tag_name(element) {
	if ('name' in element && element.name.type === 'JSXIdentifier') {
		return element.name.name;
	}
	if ('openingElement' in element && element.openingElement.name.type === 'JSXIdentifier') {
		return element.openingElement.name.name;
	}
	return null;
}

/**
 * @param {string} map_name
 * @param {string} tag_name
 * @returns {AST.TypeNode}
 */
function create_tag_name_map_ref_type(map_name, tag_name) {
	return /** @type {AST.TypeNode} */ ({
		type: 'TSIndexedAccessType',
		objectType: b.ts_type_reference(b.id(map_name)),
		indexType: b.ts_literal_type(b.literal(tag_name)),
		metadata: { path: [] },
	});
}

/**
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {boolean} [in_jsx_child]
 * @returns {AST.Expression | null}
 */
export function build_return_expression(render_nodes, in_jsx_child = false, type_only = false) {
	if (render_nodes.length === 0) return null;
	if (render_nodes.length === 1) {
		const only = render_nodes[0];
		if (only.type === 'JSXExpressionContainer') {
			if (only.metadata?.tsrx_reactive_block === true) {
				return set_loc(b.jsx_fragment([only]), has_location(only) ? only : undefined);
			}
			if (only.expression?.type === 'JSXEmptyExpression') {
				return set_loc(b.jsx_fragment([]), has_location(only) ? only : undefined);
			}
			return only.expression;
		}
		if (only.type === 'JSXText') {
			// Keep a single text child faithful to the source (e.g. `<>@</>`) — never
			// promote it to a `{'text'}` string-literal expression, in either the
			// type-only editor view or runtime codegen. At runtime we additionally drop a
			// nullish/whitespace-only child so it renders nothing instead of emitting
			// empty output.
			if (!type_only && !in_jsx_child && only.raw.trim() === '') {
				return null;
			}
			return set_loc(b.jsx_fragment([only]), has_location(only) ? only : undefined);
		}
		if (only.type === 'JSXSpreadChild') {
			// Analysis reports spread children; the editor's output keeps
			// `{...items}`, which has no single-value form, as a fragment child.
			return set_loc(b.jsx_fragment([only]), has_location(only) ? only : undefined);
		}
		return only;
	}
	const first = render_nodes[0];
	const last = render_nodes[render_nodes.length - 1];
	return set_loc(
		b.jsx_fragment(render_nodes),
		has_location(first) && has_location(last)
			? {
					start: first.start,
					end: last.end,
					loc: {
						start: first.loc.start,
						end: last.loc.end,
					},
				}
			: undefined,
	);
}
