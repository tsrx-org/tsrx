/**
 * Style scope pre-pass: the one place that decides which `<style>` blocks
 * belong to which scope, in what order their CSS is emitted, and which
 * classes every element carries.
 *
 * A scope is the children list of a native element or fragment that holds at
 * least one standalone block. A block styles the other children of its list
 * and everything below them; it never styles the element that contains it,
 * nor any ancestor. Every block of a scope shares the scope hash (the first
 * bodied block's position-derived hash), and every element carries the hashes
 * of all its enclosing scopes, outer first, followed by the classes of every
 * applied theme. Children lists nested in a scope that hold blocks are nested
 * scopes. Statement lists — `@{ … }` bodies and control-flow bodies — hold no
 * standalone blocks (a block there is an output node, and the analyzer reports
 * it); they are only searched for nested templates and assigned blocks.
 *
 * CSS is emitted in lexical pre-order: a scope's sheets form one contiguous
 * group placed where its first block sits, before the sheets of the scopes
 * and assigned blocks nested in it, after the assigned blocks declared before
 * it. Running once, before the target walker, makes this order an invariant
 * rather than a property of the walker's traversal.
 *
 * The pass is copy-on-write over the parsed AST: nodes it does not change are
 * returned as-is, and node metadata is shared with the parser nodes so later
 * passes (and the editor mappings) see the same annotations.
 *
 * @import * as AST from 'estree'
 * @import * as ESTreeJSX from 'estree-jsx'
 * @import { CompileError, JsxTransformContext as TransformContext, ScopeClassJoin, SpreadClassOptions } from '../../../types/index'
 */

import { analyze_css } from '../../analyze/css-analyze.js';
import {
	keep_global_compound_arguments,
	prune_css,
	scope_unmatched_animation_rules,
} from '../../analyze/prune.js';
import { TSRX_ERRORS } from '../../diagnostics.js';
import { error, is_error_suppressed } from '../../errors.js';
import { css_node_source_position } from '../../parse/style.js';
import * as b from '../../utils/builders.js';
import {
	child_nodes,
	has_location,
	is_ast_node,
	is_function_node,
	is_style_element,
	is_template_directive,
	node_children,
	skip_parentheses,
} from '../../utils/ast.js';
import {
	add_scope_classes,
	has_scope_class_join,
	has_spread_class_merge,
	is_composite_jsx_element,
	prepare_stylesheet_for_render,
} from '../scoping.js';
import {
	collect_style_ref_attributes,
	create_style_class_map,
	create_style_ref_setup_statements,
	get_style_element_stylesheet,
} from '../style-ref.js';
import { clone_ast_node, create_generated_identifier } from './ast-builders.js';
import { set_node_path_metadata } from './helpers.js';
import { source_mentions_identifier } from './source-names.js';

/**
 * @typedef {'statement' | 'expression'} DescendMode
 * @typedef {{
 *   ctx: TransformContext,
 *   class_attr_name: 'class' | 'className',
 *   spread_class: SpreadClassOptions | null,
 *   class_join: ScopeClassJoin,
 *   static_classes: Map<AST.JSXStyleElement, string | null>,
 *   ref_sink: AST.Statement[],
 * }} StyleScopeState `ref_sink` collects the `<style ref>` setup statements
 *   of children-list scopes until the nearest statement slot (the statement
 *   list holding the template, or an expression-position root) places them.
 * @typedef {{ hash: string | null, applied: Array<string | AST.Expression>, ref_statements: AST.Statement[] }} ScopeStyles
 */

/**
 * Run the pre-pass over a program. Returns the rewritten program (the same
 * object when nothing changed) and fills `ctx.stylesheets` in emission order.
 *
 * @param {AST.Program} program
 * @param {TransformContext} ctx
 * @returns {AST.Program}
 */
export function prepare_style_scopes(program, ctx) {
	/** @type {StyleScopeState} */
	const state = {
		ctx,
		class_attr_name:
			ctx.platform.jsx.classAttrName ?? (ctx.platform.jsx.rewriteClassAttr ? 'className' : 'class'),
		spread_class:
			ctx.platform.imports.refProp && ctx.platform.jsx.hostSpreadClassProps
				? {
						props: ctx.platform.jsx.hostSpreadClassProps,
						kind: ctx.platform.jsx.classValue ?? null,
						printed_apart: ctx.platform.jsx.classPropsPrintedApart === true,
					}
				: null,
		class_join: ctx.platform.imports.refProp ? (ctx.platform.jsx.classValue ?? null) : null,
		static_classes: new Map(),
		ref_sink: [],
	};
	// Module scope is not a template scope: a standalone block here is an
	// analyzer error, and its statements are only searched for scopes.
	const body = map_list(program.body, (statement) => descend(statement, state, 'statement'));
	return body === program.body ? program : { ...program, body };
}

/**
 * @template {AST.Node} T
 * @param {T[]} list
 * @param {(item: T) => T} map
 * @returns {T[]}
 */
function map_list(list, map) {
	let out = list;
	for (let i = 0; i < list.length; i += 1) {
		const item = list[i];
		const next = is_ast_node(item) ? map(item) : item;
		if (next !== item) {
			if (out === list) out = list.slice();
			out[i] = next;
		}
	}
	return out;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXJSXElement | AST.TSRXJSXFragment}
 */
function is_native_template_node(node) {
	return (
		(node?.type === 'JSXElement' || node?.type === 'JSXFragment') && !!node.metadata?.native_tsrx
	);
}

/**
 * A statement-list item that renders a template and may host nested scopes.
 * Setup statements do not.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_render_item(node) {
	return (
		is_native_template_node(node) || node.type === 'JSXCodeBlock' || is_template_directive(node)
	);
}

/**
 * Copy-on-write search for nested scopes and assigned blocks below a node
 * that is not itself template content of the current scope.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {StyleScopeState} state
 * @param {DescendMode} mode whether `node` sits in a statement slot or holds a value
 * @returns {T}
 */
function descend(node, state, mode) {
	if (!is_ast_node(node)) return node;

	if (is_style_element(node)) {
		// A block holding a value is an assigned block. A block in a statement
		// slot outside any template scope was reported by the analyzer; it is
		// left alone so editor output stays analyzable.
		if (mode === 'expression') prepare_assigned_style(node, state);
		return node;
	}

	if (node.type === 'JSXCodeBlock') {
		return /** @type {T} */ (process_code_block(node, state));
	}

	if (is_template_directive(node)) {
		return /** @type {T} */ (process_directive(node, state));
	}

	if (is_native_template_node(node)) {
		// A native template in expression or statement position roots a scope of
		// its own (an assigned template, a returned fragment, a branch value).
		return /** @type {T} */ (process_root(node, state));
	}

	if (node.type === 'ExpressionStatement') {
		const expression = descend(node.expression, state, 'statement');
		return expression === node.expression ? node : { ...node, expression };
	}

	return rewrite_children(node, state, (child, key) =>
		descend(child, state, is_statement_list_key(node, key) ? 'statement' : 'expression'),
	);
}

/**
 * @param {AST.Node} node
 * @param {string} key
 * @returns {boolean}
 */
function is_statement_list_key(node, key) {
	if (key === 'body') return node.type === 'BlockStatement' || node.type === 'Program';
	if (key === 'consequent') return node.type === 'SwitchCase';
	return false;
}

/**
 * Copy-on-write map over a node's child properties.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {StyleScopeState} state
 * @param {(child: AST.Node, key: string) => AST.Node} map
 * @returns {T}
 */
function rewrite_children(node, state, map) {
	/** @type {Record<string, unknown>} */
	const source = /** @type {Record<string, unknown>} */ (node);
	let out = source;
	for (const key of Object.keys(source)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata' || key === 'css') {
			continue;
		}
		const value = source[key];
		if (Array.isArray(value)) {
			const next = map_list(/** @type {AST.Node[]} */ (value), (child) => map(child, key));
			if (next !== value) {
				if (out === source) out = { ...source };
				out[key] = next;
			}
		} else if (is_ast_node(value)) {
			const next = map(value, key);
			if (next !== value) {
				if (out === source) out = { ...source };
				out[key] = next;
			}
		}
	}
	return /** @type {T} */ (out);
}

/**
 * A native element or fragment that already sits inside a scope. Its own
 * children list is a scope when it holds standalone blocks: the blocks style
 * the other children and their descendants — never the node itself — and are
 * stripped (type-only output keeps emptied stand-ins so the editor can map
 * the tags). Expression containers and attribute values inside are roots of
 * their own.
 *
 * @template {AST.TSRXJSXElement | AST.TSRXJSXFragment} T
 * @param {T} node
 * @param {StyleScopeState} state
 * @returns {T}
 */
function descend_template_children(node, state) {
	const children = node_children(node);
	const own = collect_own_blocks(children);
	const scope = own.length > 0 ? prepare_scope(own, children, own[0], state) : null;
	if (scope && scope.ref_statements.length > 0) {
		state.ref_sink.push(...scope.ref_statements);
	}

	let out = rewrite_children(node, state, (child, key) =>
		key === 'children' ? child : descend(child, state, 'expression'),
	);

	/** @type {AST.Node[]} */
	const next_children = [];
	let changed = false;
	for (const child of /** @type {AST.Node[]} */ (node.children)) {
		if (!is_ast_node(child)) {
			next_children.push(child);
			continue;
		}
		if (scope && is_style_element(child) && own.includes(child)) {
			changed = true;
			if (state.ctx.typeOnly) next_children.push(type_only_style(child));
			continue;
		}
		const stamped = scope ? stamp(child, scope, state) : child;
		const next = is_native_template_node(stamped)
			? descend_template_children(stamped, state)
			: is_style_element(stamped)
				? stamped
				: descend(stamped, state, 'statement');
		if (next !== child) changed = true;
		next_children.push(next);
	}
	if (changed) out = { ...out, children: next_children };
	return out;
}

/**
 * `@{ … }`: the setup statements are searched for nested templates and
 * assigned blocks; the render slot holds the template. `ref` maps of the
 * scopes inside the template are appended to the body, after the setup that
 * declares their targets.
 *
 * @param {AST.JSXCodeBlock} node
 * @param {StyleScopeState} state
 * @returns {AST.JSXCodeBlock}
 */
function process_code_block(node, state) {
	const body = map_list(node.body, (item) => descend(item, state, 'statement'));
	if (!node.render) return body === node.body ? node : { ...node, body };
	const { statements, result: render } = with_ref_sink(state, () =>
		descend_list_item(/** @type {AST.Node} */ (node.render), state),
	);
	if (body === node.body && render === node.render && statements.length === 0) return node;
	return {
		...node,
		body: /** @type {AST.Statement[]} */ ([...body, ...statements]),
		render,
	};
}

/**
 * Each branch body of a directive is a statement list holding one output node.
 *
 * @param {AST.JSXTemplateDirective} node
 * @param {StyleScopeState} state
 * @returns {AST.JSXTemplateDirective}
 */
function process_directive(node, state) {
	return rewrite_children(node, state, (child, key) => {
		if (child.type === 'BlockStatement') return process_block_body(child, state);
		if (child.type === 'CatchClause') {
			const body = process_block_body(child.body, state);
			return body === child.body ? child : { ...child, body };
		}
		if (child.type === 'SwitchCase') {
			const consequent = process_statements(child.consequent, state);
			return consequent === child.consequent
				? child
				: { ...child, consequent: /** @type {AST.Statement[]} */ (consequent) };
		}
		// `@else if (…) { … }` parses as a plain `IfStatement` alternate; its
		// bodies are branch bodies like the directive's own.
		if (key === 'alternate' && (is_template_directive(child) || child.type === 'IfStatement')) {
			return process_directive(/** @type {AST.JSXTemplateDirective} */ (child), state);
		}
		return descend(child, state, 'expression');
	});
}

/**
 * @param {AST.BlockStatement} block
 * @param {StyleScopeState} state
 * @returns {AST.BlockStatement}
 */
function process_block_body(block, state) {
	const body = process_statements(block.body, state);
	return body === block.body ? block : { ...block, body: /** @type {AST.Statement[]} */ (body) };
}

/**
 * A native element/fragment in expression or statement position: its own
 * children list is treated like any other, and the `ref` maps of the scopes
 * inside it are left on its metadata because it has no statement slot of its
 * own — the lowering that turns the root into statements picks them up.
 *
 * @template {AST.TSRXJSXElement | AST.TSRXJSXFragment} T
 * @param {T} node
 * @param {StyleScopeState} state
 * @returns {T}
 */
function process_root(node, state) {
	const { statements, result: out } = with_ref_sink(state, () =>
		descend_template_children(node, state),
	);
	if (statements.length > 0) {
		const previous = out.metadata.tsrx_style_ref_statements ?? [];
		out.metadata.tsrx_style_ref_statements = [...previous, ...statements];
	}
	return out;
}

/**
 * Run `fn` with a fresh `ref` sink and return what it collected.
 *
 * @template T
 * @param {StyleScopeState} state
 * @param {() => T} fn
 * @returns {{ statements: AST.Statement[], result: T }}
 */
function with_ref_sink(state, fn) {
	const previous = state.ref_sink;
	/** @type {AST.Statement[]} */
	const statements = [];
	state.ref_sink = statements;
	try {
		return { statements, result: fn() };
	} finally {
		state.ref_sink = previous;
	}
}

/**
 * A statement list holding setup statements and at most one output node:
 * the `ref` maps of the scopes inside the output node surface in the slot
 * before it.
 *
 * @param {AST.Node[]} nodes
 * @param {StyleScopeState} state
 * @returns {AST.Node[]}
 */
function process_statements(nodes, state) {
	/** @type {AST.Node[][]} */
	const out = nodes.map((item) => {
		if (!is_render_item(item)) return [descend(item, state, 'statement')];
		const { statements, result } = with_ref_sink(state, () => descend_list_item(item, state));
		return [...statements, result];
	});
	const changed = out.some((parts, i) => parts.length !== 1 || parts[0] !== nodes[i]);
	return changed ? out.flat() : nodes;
}

/**
 * @param {AST.Node} item
 * @param {StyleScopeState} state
 * @returns {AST.Node}
 */
function descend_list_item(item, state) {
	if (is_native_template_node(item)) return descend_template_children(item, state);
	if (is_style_element(item)) return item;
	return descend(item, state, 'statement');
}

/**
 * The standalone blocks a children list owns: its own style items, in source
 * order. Blocks inside the items' subtrees belong to the lists they sit in.
 *
 * @param {AST.Node[]} nodes
 * @returns {AST.JSXStyleElement[]}
 */
export function collect_own_blocks(nodes) {
	return nodes
		.filter(is_style_element)
		.sort((a, b) => /** @type {number} */ (a.start) - /** @type {number} */ (b.start));
}

/**
 * Render a scope's sheets and compute what its elements carry.
 *
 * @param {AST.JSXStyleElement[]} own
 * @param {AST.Node[]} render_items the list's items (and, through them, their subtrees)
 * @param {AST.Node} holder the node whose metadata accumulates the scope's class
 *   map: the scope's first block, so two scopes never share a map
 * @param {StyleScopeState} state
 * @returns {ScopeStyles}
 */
function prepare_scope(own, render_items, holder, state) {
	const { ctx } = state;
	/** @type {Array<[AST.JSXStyleElement, AST.CSS.StyleSheet]>} */
	const sheets = [];
	for (const block of own) {
		const sheet = get_style_element_stylesheet(block);
		if (sheet) sheets.push([block, sheet]);
	}
	const hash = sheets.length > 0 ? sheets[0][1].hash : null;
	const refs = collect_style_ref_attributes(own);
	const elements = collect_css_prunable_elements(render_items, [], ctx, [
		create_scope_root(render_items),
	]);

	/** @type {AST.CSS.StyleSheet | null} */
	let first_sheet = null;
	for (const [block, sheet] of sheets) {
		const region_hash = sheet.hash;
		sheet.hash = /** @type {string} */ (hash);
		if (!analyze_scope_css(block, sheet, state)) continue;
		apply_css_definition_metadata(holder, sheet, elements, refs.length > 0, region_hash);
		if (ctx.strict && refs.length === 0) {
			report_unused_css_selectors(block, sheet, state);
		}
		ctx.stylesheets.push(sheet);
		first_sheet ??= sheet;
	}

	const applied = applies_of(own, state);

	/** @type {AST.Statement[]} */
	let ref_statements = [];
	if (refs.length > 0) {
		ref_statements = create_style_ref_setup_statements(
			refs,
			create_style_class_map(holder, first_sheet, { applied, hash }),
			{
				allowMutableRefTarget: ctx.platform.jsx.multiRefStrategy === 'array',
				createTempIdentifier: () => create_generated_identifier(create_style_ref_temp_name(ctx)),
			},
		);
	}

	return { hash, applied, ref_statements };
}

/**
 * @param {AST.JSXStyleElement[]} blocks
 * @param {StyleScopeState} state
 * @returns {Array<string | AST.Expression>}
 */
function applies_of(blocks, state) {
	return blocks.flatMap((block) => resolve_style_applies(block, state));
}

/**
 * @param {TransformContext} ctx
 * @returns {string}
 */
function create_style_ref_temp_name(ctx) {
	/** @type {string} */
	let name;
	do {
		ctx.local_statement_component_index += 1;
		name = `_tsrx_style_ref_${ctx.local_statement_component_index}`;
	} while (source_mentions_identifier(ctx.source, name));
	return name;
}

/**
 * Report what `analyze_css` finds in a block's sheet, such as `:global`
 * placement (TSRX3011): every error, in source order, each on the CSS it is
 * about, and keep going in collect mode. A suppressing comment before the
 * block covers all of them.
 *
 * @param {AST.JSXStyleElement} block
 * @param {AST.CSS.StyleSheet} sheet
 * @param {StyleScopeState} state
 * @returns {boolean} whether the sheet is usable
 */
function analyze_scope_css(block, sheet, state) {
	const { ctx } = state;
	/** @type {CompileError[]} */
	const found = [];
	analyze_css(sheet, { errors: found });
	if (found.length === 0) return true;
	if (ctx.collect && ctx.comments && is_error_suppressed(block, ctx.comments)) return false;

	found.sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0));
	for (const css_error of found) {
		// The sheet's offsets are the file's when it has a body origin, as every
		// sheet `parseModule` produces has.
		/** @type {AST.Node | AST.NodeWithLocation} */
		const node =
			sheet.sourceStart !== undefined && css_error.pos !== undefined && css_error.loc
				? /** @type {AST.NodeWithLocation} */ ({
						start: css_error.pos,
						end: css_error.end,
						loc: css_error.loc,
					})
				: block;
		error(
			css_error.message,
			ctx.filename,
			node,
			ctx.collect ? ctx.errors : undefined,
			undefined,
			css_error.code,
		);
	}
	return false;
}

const CSS_GROUPING_ATRULES = new Set([
	'media',
	'supports',
	'container',
	'scope',
	'starting-style',
	'when',
	'else',
	'document',
	'layer',
]);

/**
 * Strict mode: report selectors in a standalone `<style>` block that matched
 * no elements in the scope. Global selectors, empty rules, non-grouping at-rules
 * (`@keyframes`, `@font-face`, `@property`, ...), assigned theme blocks, and
 * `<style ref={...}>` blocks (which export their class map) are skipped.
 *
 * @param {AST.JSXStyleElement} block
 * @param {AST.CSS.StyleSheet} sheet
 * @param {StyleScopeState} state
 * @returns {void}
 */
function report_unused_css_selectors(block, sheet, state) {
	const { ctx } = state;
	if (ctx.collect && ctx.comments && is_error_suppressed(block, ctx.comments)) return;

	/**
	 * @param {Array<AST.CSS.Rule | AST.CSS.Atrule | AST.CSS.Declaration>} children
	 */
	const visit_children = (children) => {
		for (const node of children) {
			if (node.type === 'Atrule') {
				if (node.block && CSS_GROUPING_ATRULES.has(node.name.toLowerCase())) {
					visit_children(node.block.children);
				}
				continue;
			}
			if (node.type !== 'Rule') continue;
			if (node.metadata?.is_global_block || node.block.children.length === 0) continue;

			let any_used = false;
			for (const selector of node.prelude.children) {
				if (selector.metadata?.used || selector.metadata?.is_global) {
					any_used = true;
					continue;
				}
				const pos = css_node_source_position(sheet, selector);
				const selector_text =
					typeof pos.start === 'number' && typeof pos.end === 'number' && ctx.source
						? ctx.source.slice(pos.start, pos.end).trim().replace(/\s+/g, ' ')
						: '';
				error(
					TSRX_ERRORS.STRICT_UNUSED_CSS_SELECTOR(selector_text),
					ctx.filename,
					pos,
					ctx.collect ? ctx.errors : undefined,
				);
			}

			if (any_used) {
				visit_children(node.block.children);
			}
		}
	};

	visit_children(sheet.children);
}

/**
 * Prune the sheet against the scope's elements and record the class map the
 * scope exposes (through `ref`) on the holder's metadata.
 *
 * @param {AST.Node} holder
 * @param {AST.CSS.StyleSheet} css
 * @param {AST.TSRXJSXElement[]} elements
 * @param {boolean} export_top_scoped_classes
 * @param {string} region_hash
 * @returns {void}
 */
export function apply_css_definition_metadata(
	holder,
	css,
	elements,
	export_top_scoped_classes,
	region_hash = css.hash,
) {
	const metadata = holder.metadata || (holder.metadata = { path: [] });
	const style_classes = metadata.styleClasses || (metadata.styleClasses = new Map());
	const top_scoped_classes = metadata.topScopedClasses || new Map();

	const prune = () => {
		for (const element of elements) {
			prune_css(css, element, style_classes, top_scoped_classes, region_hash);
		}
	};

	prune();
	// `prune_css` keeps the arguments of a global compound, and a scope without
	// elements never calls it (#1314)
	if (elements.length === 0) keep_global_compound_arguments(css);

	if (export_top_scoped_classes) {
		for (const [class_name, class_info] of top_scoped_classes) {
			style_classes.set(class_name, class_info.selector ?? class_info);
		}
		prune();
	}
	scope_unmatched_animation_rules(css);

	if (top_scoped_classes.size > 0) {
		metadata.topScopedClasses = top_scoped_classes;
	}
}

/**
 * The root of a scope's ancestor paths: a fragment holding the list's items,
 * so `prune_css` can find the siblings of a top-level item for `+` and `~`
 * combinators. It is not an element, so ancestor combinators never match it —
 * the container of a scope is exactly what a scoped block does not style.
 *
 * @param {AST.Node[]} items
 * @returns {AST.Node}
 */
export function create_scope_root(items) {
	return /** @type {AST.Node} */ (
		/** @type {unknown} */ ({
			type: 'JSXFragment',
			openingFragment: { type: 'JSXOpeningFragment' },
			closingFragment: { type: 'JSXClosingFragment' },
			children: items,
			metadata: { path: [] },
		})
	);
}

/**
 * Pruning runs before the walker stamps paths onto template nodes, so each
 * collected element gets its ancestor chain (`metadata.path`) here —
 * descendant/sibling selector matching in `prune_css` reads it. The scope's
 * own elements and those of nested scopes are collected; a component
 * boundary stops the walk. Callers that collect a scope's items themselves
 * should seed `path` with {@link create_scope_root} for the same reason.
 *
 * @param {AST.Node | AST.Node[]} value
 * @param {AST.TSRXJSXElement[]} [elements]
 * @param {TransformContext | null} [transform_context]
 * @param {AST.Node[]} [path]
 * @returns {AST.TSRXJSXElement[]}
 */
export function collect_css_prunable_elements(
	value,
	elements = [],
	transform_context = null,
	path = [],
) {
	if (Array.isArray(value)) {
		for (const child of value) {
			collect_css_prunable_elements(child, elements, transform_context, path);
		}
		return elements;
	}

	if (is_function_node(value) && value.metadata?.tsrx_dynamic_wrapper !== true) {
		return elements;
	}

	if (is_style_host_element(value)) return elements;

	if (value.type === 'JSXElement' && value.metadata?.native_tsrx) {
		if (!is_style_element(value)) {
			set_node_path_metadata(value, path);
			elements.push(value);
		}
	}

	const child_path = [...path, value];

	for (const child of child_nodes(value, 'css')) {
		collect_css_prunable_elements(child, elements, transform_context, child_path);
	}

	return elements;
}

/**
 * The class parts a block's `apply` contributes: a literal for a same-module
 * theme whose class is statically known, otherwise a runtime `<target>.$class`
 * read. Memoized on the block's metadata for the assigned-block lowering.
 *
 * @param {AST.JSXStyleElement} block
 * @param {StyleScopeState} state
 * @returns {Array<string | AST.Expression>}
 */
export function resolve_style_applies(block, state) {
	if (block.metadata.tsrx_style_class_parts) return block.metadata.tsrx_style_class_parts;
	/** @type {Array<string | AST.Expression>} */
	const parts = [];
	for (const resolution of block.metadata.styleApplies ?? []) {
		const static_class = resolution.target ? static_style_class(resolution.target, state) : null;
		if (static_class !== null) {
			// One entry per hash so a diamond (`a` applied directly and through
			// `b`) stamps each hash once (D12, static dedupe).
			for (const hash of static_class.split(' ')) {
				if (hash && !parts.includes(hash)) parts.push(hash);
			}
			continue;
		}
		parts.push(
			b.member(clone_ast_node(resolution.expression, !state.ctx.typeOnly), b.id('$class')),
		);
	}
	block.metadata.tsrx_style_class_parts = parts;
	return parts;
}

/**
 * The `$class` value of an assigned block when every applied theme in its
 * chain is a same-module block: applied classes first, own hash last (D6).
 *
 * @param {AST.JSXStyleElement} block
 * @param {StyleScopeState} state
 * @returns {string | null}
 */
export function static_style_class(block, state) {
	const cached = state.static_classes.get(block);
	if (cached !== undefined) return cached;
	/** @type {string[]} */
	const parts = [];
	/** @type {string | null} */
	let result = '';
	for (const resolution of block.metadata.styleApplies ?? []) {
		const applied = resolution.target ? static_style_class(resolution.target, state) : null;
		if (applied === null) {
			result = null;
			break;
		}
		for (const hash of applied.split(' ')) {
			if (hash && !parts.includes(hash)) parts.push(hash);
		}
	}
	if (result !== null) {
		const sheet = get_style_element_stylesheet(block);
		if (sheet && !parts.includes(sheet.hash)) parts.push(sheet.hash);
		result = parts.join(' ');
	}
	state.static_classes.set(block, result);
	return result;
}

/**
 * Render an assigned block's sheet at its declaration position so it lands
 * in lexical order with the scopes around it; the walker's visitor builds the
 * class map object later from the same sheet.
 *
 * @param {AST.JSXStyleElement} node
 * @param {StyleScopeState} state
 * @returns {void}
 */
function prepare_assigned_style(node, state) {
	if (node.metadata.tsrx_style_prepared) return;
	node.metadata.tsrx_style_prepared = true;
	resolve_style_applies(node, state);
	const sheet = get_style_element_stylesheet(node);
	if (!sheet) return;
	if (!analyze_scope_css(node, sheet, state)) return;
	// Every assigned block is a theme: its selectors are never pruned.
	state.ctx.stylesheets.push(prepare_stylesheet_for_render(sheet, 'theme'));
}

/**
 * Stamp the scope's classes on every element in the subtree, through nested
 * scopes (they append their own later) but not through function boundaries.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {ScopeStyles} scope
 * @param {StyleScopeState} state
 * @returns {T}
 */
function stamp(node, scope, state) {
	if (scope.hash === null && scope.applied.length === 0) return node;
	// The type-only print keeps each class as written, so it's checked as in an
	// element without scoped styles. `type_only_style` reads the applied themes.
	if (state.ctx.typeOnly) return node;
	return /** @type {T} */ (stamp_node(node, scope, state));
}

/**
 * @param {AST.Node} node
 * @param {ScopeStyles} scope
 * @param {StyleScopeState} state
 * @returns {AST.Node}
 */
function stamp_node(node, scope, state) {
	if (!is_ast_node(node)) return node;
	if (is_function_node(node) && node.metadata?.tsrx_dynamic_wrapper !== true) return node;
	if (is_style_element(node) || is_style_host_element(node)) return node;

	// Composite components get no hash (their host elements belong to their own
	// scope); parser-native dynamic tags (`<{expr}>`) render host elements.
	/** @type {AST.Node} */
	const out =
		node.type === 'JSXElement' && (!is_composite_jsx_element(node) || node.metadata?.dynamicElement)
			? add_scope_classes(
					/** @type {AST.TSRXJSXElement} */ (node),
					scope.hash ? [scope.hash] : [],
					scope.applied,
					state.class_attr_name,
					state.spread_class,
					state.class_join,
				)
			: node;
	if (
		out !== node &&
		state.spread_class &&
		has_spread_class_merge(/** @type {AST.TSRXJSXElement} */ (out))
	) {
		state.ctx.needs_merge_spread_class = true;
	}
	if (
		out !== node &&
		state.class_join &&
		has_scope_class_join(/** @type {AST.TSRXJSXElement} */ (out))
	) {
		state.ctx.needs_join_scope_class = true;
	}
	return rewrite_children(out, state, (child) => stamp_node(child, scope, state));
}

/**
 * `<style>{css}</style>` is an ordinary host element (Rule C): it holds no
 * scoped CSS, so it is neither stamped nor matched by selectors, like a
 * `<style>` block.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_style_host_element(node) {
	return (
		node.type === 'JSXElement' &&
		!!node.metadata?.native_tsrx &&
		node.openingElement.name.type === 'JSXIdentifier' &&
		node.openingElement.name.name === 'style'
	);
}

/**
 * The synthesized `$class` read of a type-only `apply` target borrows the
 * target's position for verification only, so a TypeScript error on it (the
 * target is not a style object) lands on the authored identifier rather than
 * on the closing brace, while hover and navigation on that identifier stay
 * the target's own.
 *
 * @param {AST.Node} target
 * @returns {AST.Identifier}
 */
function type_only_class_read(target) {
	const id = b.id('$class', has_location(target) ? target : undefined);
	if (has_location(target)) {
		id.metadata = {
			...id.metadata,
			verify_only: true,
			source_length: target.end - target.start,
		};
	}
	return id;
}

/**
 * The type-only stand-in for a scoped block: no CSS body, and `apply`
 * rewritten to a `data-` attribute reading `$class` of each target so
 * TypeScript checks the target is a style object while the tag keeps its
 * source position.
 *
 * @param {AST.JSXStyleElement} block
 * @returns {AST.JSXStyleElement}
 */
export function type_only_style(block) {
	const attributes = block.openingElement.attributes.map((attr) => {
		if (
			attr.type !== 'JSXAttribute' ||
			attr.name.type !== 'JSXIdentifier' ||
			attr.name.name !== 'apply' ||
			attr.value?.type !== 'JSXExpressionContainer' ||
			attr.value.expression.type === 'JSXEmptyExpression'
		) {
			return attr;
		}
		// Analysis resolves the same entries without their parentheses.
		const expression = skip_parentheses(attr.value.expression);
		const value =
			expression.type === 'ArrayExpression'
				? b.array(
						expression.elements.map((element) => {
							if (!element || element.type === 'SpreadElement') return element;
							const entry = skip_parentheses(element);
							return b.member(clone_ast_node(entry), type_only_class_read(entry));
						}),
					)
				: b.member(clone_ast_node(expression), type_only_class_read(expression));
		// The renamed attribute is synthesized text: leave it unmapped so the
		// authored `apply` token serves no misleading hover.
		return {
			...attr,
			name: b.jsx_id('data-tsrx-apply'),
			value: { ...attr.value, expression: value },
		};
	});
	// An unclosed `<style>` has no closing element. The stand-in still has to
	// be valid TSX or the virtual file loses every mapping after the tag.
	// Self-closing apply tags already print as `<style … />` — leave those.
	const closingElement =
		block.closingElement ??
		(block.openingElement.selfClosing
			? null
			: b.jsx_closing_element(
					clone_ast_node(block.openingElement.name),
					has_location(block.openingElement) ? block.openingElement : undefined,
				));
	return {
		...block,
		children: [],
		openingElement: { ...block.openingElement, attributes },
		closingElement,
	};
}
