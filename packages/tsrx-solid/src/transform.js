/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { JsxPlatform, JsxTransformContext as TransformContext, LivePropsPlatform } from '@tsrx/core/types' */
/**
 * @import {
 *   SolidBranchArrow,
 *   SolidFunctionLike,
 *   SolidIfBranch,
 *   SolidIfTestBranch,
 *   SolidLoweredList,
 *   SolidLoweredStatement,
 *   SolidMatchEntry,
 *   SolidRenderNode,
 *   SolidRenderSource,
 *   SolidReturningIf,
 * } from '../types/transform'
 */

import { walk } from 'zimmerframe';
import {
	find_deferred_server_template_awaits,
	find_deferred_server_template_yields,
	find_deferred_template_awaits,
	find_deferred_template_yields,
} from './template-yield.js';
import {
	DYNAMIC_FACTORY_LOCAL,
	DYNAMIC_IMPORT_LOCAL,
	isReference as is_reference,
	TSRX_ERRORS,
	createJsxTransform,
	createScriptBody as create_script_body,
	error,
	mergeDuplicateRefs,
	MERGE_SPREAD_CLASS_INTERNAL_NAME,
	JOIN_SCOPE_CLASS_INTERNAL_NAME,
	validateAtMostOneRefAttribute,
	addJsxSetupDeclaration as add_jsx_setup_declaration,
	buildReturnExpression as build_return_expression,
	collectParamBindings as collect_param_bindings,
	collectStatementBindings as collect_statement_bindings,
	extractJsxSetupDeclarations as extract_jsx_setup_declarations,
	forOfPatternReadsIndex as for_of_pattern_reads_index,
	getForOfShadowedNames as get_for_of_shadowed_names,
	insertAfterDirectives as insert_after_directives,
	isInterleavedBody as is_interleaved_body_core,
	isCapturableJsxChild as is_capturable_jsx_child,
	captureJsxChild,
	lowerSpreadRefBags as lower_spread_ref_bags,
	NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
	NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
	sourceMentionsIdentifier as source_mentions_identifier,
	createDynamicAliasName as create_dynamic_alias_name,
	returnValueBodyToExpression as return_value_body_to_expression,
	SPREAD_REF_BAGS_INTERNAL_NAME,
	clone_ast_node,
	clone_identifier,
	clone_jsx_name,
	create_generated_identifier,
	create_null_literal,
	destructure_for_of_item,
	get_for_of_iteration_params,
	has_leading_directive,
	has_location,
	is_component_like_element,
	is_bare_render_expression,
	is_jsx_child,
	keep_directives,
	set_loc,
	summarize_switch_case,
	isTemplateIfNode as is_template_if_node,
	isTsSuppressionDirective as is_ts_suppression_directive,
	isTemplateForOfNode as is_template_for_of_node,
	isTemplateSwitchNode as is_template_switch_node,
	isTemplateTryNode as is_template_try_node,
	isFunctionOrClassNode as is_function_or_class_boundary,
	IDENTIFIER_OBFUSCATION_PREFIX,
	wrapEdgeWhitespace as wrap_edge_whitespace,
} from '@tsrx/core';

import { builders as b } from '@tsrx/core';

/**
 * Local name of the `createMemo` import that holds a `@switch` discriminant or
 * a destructured `@for` row's bindings. The reserved prefix keeps it and
 * {@link SWITCH_VALUE_NAME} clear of authored names.
 */
const CREATE_MEMO_INTERNAL_NAME = `${IDENTIFIER_OBFUSCATION_PREFIX}createMemo`;
const SWITCH_VALUE_NAME = `${IDENTIFIER_OBFUSCATION_PREFIX}switch_value`;
/** Local name of the `untrack` import that runs a fallback body. */
const UNTRACK_INTERNAL_NAME = `${IDENTIFIER_OBFUSCATION_PREFIX}untrack`;

/**
 * Solid platform descriptor consumed by `createJsxTransform`. Everything
 * that diverges from React/Preact is plugged in via `hooks`:
 * - Component-level `await` is rejected outright (no `"use server"` escape).
 * - Control-flow statements become Solid's `<Show>` / `<For>` /
 *   `<Switch>/<Match>` / `<Errored>/<Loading>` instead of inline JSX.
 * - Uppercase native TSRX functions use Solid render-time control flow, so
 *   branches stay reactive without reintroducing a TSRX-specific declaration.
 * - Element attributes support composite elements and Solid's `class`
 *   attribute spelling.
 * - `needs_show` / `needs_for` / etc. flags track which runtime
 *   primitives must be imported, injected by `inject_solid_imports`.
 *
 * @type {JsxPlatform}
 */
const solid_platform = {
	name: 'Solid',
	componentTypes: {
		element: "Extract<import('@solidjs/web').JSX.Element, globalThis.Node>",
		undefined_elements: true,
		context: "import('solid-js').Context<any>",
		wrappers: {
			'solid-js': {
				Errored: { fallback: 'fallback' },
				For: { many: true, fallback: 'fallback' },
				Loading: { fallback: 'fallback' },
				Match: {},
				Repeat: { many: true, fallback: 'fallback' },
				Reveal: {},
				Show: { maybe: true, fallback: 'fallback' },
				Switch: { maybe: true, fallback: 'fallback' },
			},
		},
		node: "Exclude<import('@solidjs/web').JSX.Element, undefined>",
	},
	imports: {
		// Solid doesn't use the React-style Suspense / ErrorBoundary pair.
		// Both fields are here to satisfy the descriptor shape; actual
		// import injection goes through `hooks.injectImports`.
		suspense: 'solid-js',
		dynamic: '@tsrx/solid/dynamic',
		// Production output binds dynamic tags straight to Solid's `dynamic`
		// factory; the type-only transform keeps the `Dynamic` component shape.
		dynamicFactory: { name: 'dynamic', source: '@solidjs/web' },
		errorBoundary: 'solid-js',
		refProp: '@tsrx/solid/ref',
		// `<For each>` takes an array; `@for` takes any iterable.
		forOfIterableHelper: '@tsrx/solid/iterable',
	},
	directRuntimeImports: {
		refProp: '@tsrx/solid-runtime/ref',
		forOfIterableHelper: '@tsrx/solid-runtime/iterable',
	},
	jsx: {
		rewriteClassAttr: false,
		// Solid reads a class only from `class`, which also takes an object or
		// a list.
		hostSpreadClassProps: ['class'],
		classValue: 'list',
		// Solid doesn't read `className`.
		rewriteClassNameAttr: true,
		// Solid's runtime accepts an array of refs natively, so multiple
		// `ref` attributes collapse to `ref={[a, b, ...]}` rather than
		// going through a `mergeRefs` helper.
		multiRefStrategy: 'array',
		// Solid's `spread()` applies the bag's `ref` beside the element's own.
		hostSpreadRefStrategy: 'spread',
		// Solid's compiler escapes a string child into its HTML template, and a
		// `<script>` element's text there isn't decoded; `innerHTML` renders the
		// body as written on the client and the server.
		scriptBody: 'innerHTML',
		// Solid's compiler writes JSX text into its HTML template, and decodes
		// a component's as HTML. An element's only text joins its lines as JSX
		// does (the default `lines`), which differs from Solid's compiler for
		// the spaces before a line break after the last line and for a run of
		// whitespace (see `only_text_value`).
		textReading: { html: true },
	},
	validation: {
		requireUseServerForAwait: true,
		// Solid's custom validator always rejects component-level await,
		// so directive scanning is redundant work. Keep the fallback flag
		// above true as a safety net if the custom hook is removed.
		scanUseServerDirectiveForAwaitWithCustomValidator: false,
	},
	hooks: {
		initialState: () => ({
			needs_show: false,
			needs_for: false,
			needs_switch: false,
			needs_match: false,
			needs_errored: false,
			needs_loading: false,
			needs_switch_memo: false,
			needs_untrack: false,
			needs_normalize_spread_props: false,
		}),
		canHoistStaticNode() {
			// Solid JSX evaluates to a DOM node, so a module-level static would
			// be one node that every use moves into place. Solid's compiler
			// already hoists the parsed template and clones it per evaluation.
			return false;
		},
		findDeferredTemplateYields: find_deferred_template_yields,
		findDeferredTemplateAwaits: find_deferred_template_awaits,
		validateComponentAwait: (await_expression, _component, ctx, _requires, source) => {
			const await_start = get_await_keyword_start(await_expression, source);
			const adjusted_node = /** @type {AST.Node} */ ({
				...await_expression,
				start: await_start,
				end: await_start + 'await'.length,
			});
			error(
				TSRX_ERRORS.TARGET_COMPONENT_AWAIT_UNSUPPORTED(ctx.platform.name),
				ctx?.filename ?? null,
				adjusted_node,
				ctx?.errors,
				ctx?.comments,
			);
		},
		controlFlow: {
			ifStatement: if_statement_to_jsx_child,
			forOf: for_of_statement_to_jsx_child,
			switchStatement: switch_statement_to_jsx_child,
			tryStatement: try_statement_to_jsx_child,
		},
		injectImports: (program, ctx) => inject_solid_imports(program, ctx),
		// `transformElementAttributes` is intentionally omitted: the
		// `transformElement` hook below short-circuits core's element walker
		// before `to_jsx_element` runs, so the dispatch path that would call
		// `transformElementAttributes` is never reached for Solid. Attribute
		// lowering happens in Solid's local `transform_element_attributes`,
		// which `to_jsx_element` calls directly.
		transformElement: (inner, ctx) => to_jsx_element(inner, ctx),
	},
};

export const transform = createJsxTransform(solid_platform);

/**
 * How a `component` reads its props: from the props object, which Solid keeps
 * live, with a memo for a default or a pattern.
 *
 * @type {LivePropsPlatform}
 */
export const live_props = {
	derive: { name: 'createMemo', source: 'solid-js', read: (memo) => b.call(memo) },
	omit: { name: 'omit', source: 'solid-js' },
	dynamic: { name: 'dynamic', source: '@solidjs/web' },
};

/**
 * The transform for a server build (`compile`'s `ssr` option). It differs only
 * in TSRX2034 and the TSRX2021 for an `await` in a template, which also follow
 * babel-preset-solid's SSR output.
 */
export const transform_for_server = createJsxTransform({
	...solid_platform,
	hooks: {
		...solid_platform.hooks,
		findDeferredTemplateYields: find_deferred_server_template_yields,
		findDeferredTemplateAwaits: find_deferred_server_template_awaits,
	},
});

/**
 * @param {AST.TSRXAwaitNode} await_node
 * @param {string} source
 * @returns {number}
 */
function get_await_keyword_start(await_node, source) {
	if (await_node?.type === 'AwaitExpression') {
		return await_node.start ?? 0;
	}

	if (
		(await_node.type === 'ForOfStatement' || await_node.type === 'JSXForExpression') &&
		await_node.await === true
	) {
		const statement_start = await_node.start ?? 0;
		const statement_end = await_node.end ?? statement_start;
		const statement_source = source.slice(statement_start, statement_end);
		const await_offset = statement_source.search(/\bawait\b/);

		if (await_offset !== -1) {
			return statement_start + await_offset;
		}
	}

	return await_node?.start ?? 0;
}
// =====================================================================
// Control flow → Solid JSX components
// =====================================================================

/**
 * Local names for the `solid-js` components the transform imports itself. An
 * authored binding of a public name (an import, a local, or a `@for` loop
 * variable named `Match`) then neither collides with the import nor replaces
 * the generated element.
 */
const CONTROL_FLOW_LOCALS = {
	Show: '__Show',
	For: '__For',
	Switch: '__Switch',
	Match: '__Match',
	Errored: '__Errored',
	Loading: '__Loading',
};

/**
 * Lower one body node to a Solid JSX child. Render sources (see
 * {@link is_solid_render_child}) always come back as a JSX child; anything else
 * is returned untouched.
 *
 * @overload
 * @param {SolidRenderSource} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderChild}
 *
 * @overload
 * @param {AST.Node} node
 * @param {TransformContext} transform_context
 * @returns {AST.Node}
 *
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
		case 'JSXCodeBlock':
			// Rendered as an expression child: the walker later lowers the block
			// to an IIFE that returns its output. As a statement, that value
			// would be dropped.
			return to_jsx_expression_container(node, node);
		case 'JSXFragment':
			if (node.metadata?.native_tsrx) {
				return tsrx_node_to_jsx_expression(node, transform_context, true);
			}
			return node;
		case 'JSXElement':
			if (node.metadata?.native_tsrx) {
				return to_jsx_element(node, transform_context);
			}
			return node;
		case 'JSXIfExpression':
			return if_statement_to_jsx_child(
				jsx_control_expression_to_statement(node),
				transform_context,
			);
		case 'IfStatement':
			if (!is_solid_render_control(node)) {
				return node;
			}
			return if_statement_to_jsx_child(node, transform_context);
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
			return for_of_statement_to_jsx_child(
				jsx_control_expression_to_statement(node),
				transform_context,
			);
		case 'ForOfStatement':
			if (!is_solid_render_control(node)) {
				return node;
			}
			return for_of_statement_to_jsx_child(node, transform_context);
		case 'JSXSwitchExpression':
			return switch_statement_to_jsx_child(
				jsx_control_expression_to_statement(node),
				transform_context,
			);
		case 'SwitchStatement':
			if (!is_solid_render_control(node)) {
				return node;
			}
			return switch_statement_to_jsx_child(node, transform_context);
		case 'JSXTryExpression':
			return try_statement_to_jsx_child(
				jsx_control_expression_to_statement(node),
				transform_context,
			);
		case 'TryStatement':
			if (!is_solid_render_control(node)) {
				return node;
			}
			return try_statement_to_jsx_child(node, transform_context);
		default:
			return node;
	}
}

/**
 * Retype an `@if`/`@for`/`@switch`/`@try` directive expression back to the
 * statement form the lowering helpers consume. The directive node already
 * carries every field its statement form needs — only the discriminant differs.
 *
 * @template {AST.JSXTemplateDirective} T
 * @param {T} node
 * @returns {Extract<AST.Statement, { type: T['statementType'] }>}
 */
function jsx_control_expression_to_statement(node) {
	return /** @type {Extract<AST.Statement, { type: T['statementType'] }>} */ ({
		...node,
		type: node.statementType,
	});
}

/**
 * Lower a native TSRX fragment body to a Solid JSX expression.
 *
 * @param {AST.TSRXJSXElement | AST.TSRXJSXFragment} node
 * @param {TransformContext} transform_context
 * @param {boolean} [in_jsx_child]
 * @returns {SolidRenderNode}
 */
function tsrx_node_to_jsx_expression(node, transform_context, in_jsx_child = false) {
	const children = (node.children || []).filter(
		(child) =>
			child &&
			child.type !== 'EmptyStatement' &&
			(child.type !== 'JSXText' || child.raw.trim() !== ''),
	);

	const returned_expression = return_value_body_to_expression(children, node, transform_context);
	if (returned_expression) {
		// `return_value_body_to_expression` only ever yields a value expression,
		// so an element/fragment are the only JSX shapes reachable here.
		if (
			in_jsx_child &&
			returned_expression.type !== 'JSXElement' &&
			returned_expression.type !== 'JSXFragment'
		) {
			return to_jsx_expression_container(returned_expression, node);
		}
		return returned_expression;
	}

	let expression = body_to_jsx_child(children, transform_context);
	if (is_branch_arrow(expression)) {
		expression = b.call(expression);
	}

	if (in_jsx_child && expression.type !== 'JSXElement' && expression.type !== 'JSXFragment') {
		return to_jsx_expression_container(expression, node);
	}

	return expression;
}

/**
 * Convert a list of body nodes to a Solid JSX child.
 *
 * If the body is purely JSX, returns the JSX node (or fragment) directly.
 *
 * If the body contains non-JSX statements (declarations, throws, etc.), we
 * must preserve them — they may declare signals, throw errors, or perform
 * other branch-local setup that subsequent JSX depends on. We wrap them in
 * an `ArrowFunctionExpression` whose block body is
 *   `() => { ...statements; return <>...jsx</>; }`
 * Callers are responsible for placing that arrow where Solid's runtime will
 * actually call it:
 *   - `<Show>` / `<Match>` children: invoked as function children via
 *     {@link to_function_child} which ensures `length > 0` so Solid's
 *     runtime calls them with a condition accessor.
 *   - `<For>`: the iteration arrow's body is merged with the branch arrow's
 *     body via {@link merge_branch_body_into_arrow}.
 *   - Fallback props (`<Show fallback>`, `<Switch fallback>`,
 *     `<For fallback>`, `<Loading fallback>`), the `<Errored fallback>`
 *     arrow's body, and `@try` children: run untracked via
 *     {@link untrack_if_arrow}.
 *
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function body_to_jsx_child(body_nodes, transform_context) {
	body_nodes = expand_code_block_body(body_nodes, transform_context);
	// When non-JSX statements are interleaved with JSX children, preserve
	// source order by capturing each JSX child into a const at its textual
	// position. Otherwise all statements would run before any JSX is
	// constructed, so every JSX child would observe the final state of
	// mutable variables instead of the value at its point in the source.
	const interleaved = is_interleaved_body(body_nodes);

	/** @type {AST.Node[]} */
	const statements = [];
	/** @type {ESTreeJSX.JSXRenderChild[]} */
	const children = [];
	let has_terminal_return = false;
	let capture_index = 0;
	for (const child of body_nodes) {
		if (child?.type === 'ReturnStatement' && child.argument != null) {
			statements.push(child);
			has_terminal_return = true;
			continue;
		}

		if (is_solid_render_child(child)) {
			const jsx = to_jsx_child(child, transform_context);
			statements.push(...extract_jsx_setup_declarations(jsx));
			if (interleaved && is_capturable_jsx_child(jsx)) {
				const { declaration, reference } = captureJsxChild(jsx, capture_index++);
				statements.push(declaration);
				children.push(reference);
			} else {
				children.push(jsx);
			}
		} else if (is_bare_render_expression(child)) {
			children.push(to_jsx_expression_container(child, child));
		} else {
			statements.push(child);
		}
	}

	if (statements.length === 0) {
		if (children.length === 0) return create_null_literal();
		return build_return_expression(children) || create_null_literal();
	}

	// Branch body has non-JSX statements: wrap everything in an arrow so the
	// statements run when (and only when) the branch actually renders.
	/** @type {AST.Node[]} */
	const block_body = [...statements];
	if (children.length > 0 || !has_terminal_return) {
		block_body.push(
			b.return(children.length > 0 ? build_return_expression(children) : create_null_literal()),
		);
	}

	const arrow = b.arrow([], lowered_block(block_body));
	arrow.metadata.is_branch_arrow = true;
	return arrow;
}

/**
 * A body whose only node is a `@{ }` block is that block's scope: its setup
 * statements and output are spliced into the body, so they lower like any
 * other branch body, as a function child that Solid runs untracked. As an
 * expression child, the block's IIFE would run inside the `<Show>` or
 * `<Switch>` memo and re-run whenever a signal its setup reads changes. A
 * block beside other nodes keeps its own scope as an expression child, and so
 * does one under a directive (`// @ts-expect-error`) in the type view, where it
 * is one node for the directive to cover.
 *
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function expand_code_block_body(body_nodes, transform_context) {
	// A `@case` body holds its block as an expression statement, which has the
	// block's leading comments.
	const nodes = body_nodes.map((node) => {
		if (node?.type !== 'ExpressionStatement') return node;
		const block = /** @type {AST.Node} */ (node.expression);
		if (block.type !== 'JSXCodeBlock') return node;
		return node.leadingComments ? { ...block, leadingComments: node.leadingComments } : block;
	});
	const meaningful = nodes.filter((node) => node && node.type !== 'EmptyStatement');
	if (meaningful.length !== 1 || meaningful[0].type !== 'JSXCodeBlock') {
		return nodes;
	}
	const block = /** @type {AST.JSXCodeBlock} */ (meaningful[0]);
	if (transform_context.typeOnly && has_leading_directive(block)) return nodes;
	return expand_code_block_body(
		[...(block.body || []), ...(block.render ? [block.render] : [])],
		transform_context,
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_bare_return_statement(node) {
	return node?.type === 'ReturnStatement' && node.metadata?.generated_loop_continue_return === true;
}

/**
 * @param {AST.Node[]} body_nodes
 * @returns {boolean}
 */
function body_has_loop_skip(body_nodes) {
	return body_nodes.some(
		(node) => is_bare_return_statement(node) || get_returning_if_info(node) !== null,
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_loop_statement(node) {
	return (
		node?.type === 'ForStatement' ||
		node?.type === 'ForInStatement' ||
		node?.type === 'ForOfStatement' ||
		node?.type === 'JSXForExpression' ||
		node?.type === 'WhileStatement' ||
		node?.type === 'DoWhileStatement'
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_solid_render_control(node) {
	return (
		!!node?.metadata?.solid_render_control ||
		is_template_if_node(node) ||
		// Every `@for` form is render control, including the `for … in` / plain
		// `for (;;)` ones the transform later rejects — they must reach that
		// diagnostic rather than fall through as plain statements.
		node?.type === 'JSXForExpression' ||
		is_template_for_of_node(node) ||
		is_template_switch_node(node) ||
		is_template_try_node(node)
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is SolidRenderSource}
 */
function is_solid_render_child(node) {
	if (node?.type === 'JSXCodeBlock') {
		return true;
	}
	if (!node || !is_jsx_child(node)) {
		return false;
	}

	switch (node.type) {
		case 'IfStatement':
		case 'ForOfStatement':
		case 'SwitchStatement':
		case 'TryStatement':
			return is_solid_render_control(node);
		default:
			return true;
	}
}

/**
 * @param {AST.Statement} node
 * @returns {AST.Statement}
 */
function mark_solid_render_control(node) {
	// Copy rather than mutate: cloned nodes can share a metadata object.
	node.metadata = { ...node.metadata, solid_render_control: true };
	return node;
}

/**
 * Reports a `break` or `continue` that a template check finds, and marks it
 * when a collecting compile records the error, so `@tsrx/core` gives it a
 * loop of its own where nothing in the output can take it.
 * @param {{ code: string | undefined, message: string }} diagnostic
 * @param {AST.BreakStatement | AST.ContinueStatement} node
 * @param {TransformContext} transform_context
 */
function report_jump(diagnostic, node, transform_context) {
	const recorded = transform_context.errors?.length ?? 0;
	error(
		diagnostic,
		transform_context.filename,
		node,
		transform_context.errors,
		transform_context.comments,
	);
	if ((transform_context.errors?.length ?? 0) > recorded) {
		node.metadata = { ...node.metadata, recorded_jump_error: true };
	}
}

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
 * The jump targets around the value of `node[key]`, given `targets`, those
 * around `node`: a label's statement, a loop's body and a `switch`
 * statement's cases add one.
 * @param {AST.TraversableAstNode} node
 * @param {string} key
 * @param {JumpTarget[]} targets
 * @returns {JumpTarget[]}
 */
function child_jump_targets(node, key, targets) {
	if (node.type === 'LabeledStatement' && key === 'body') {
		return [...targets, { loop: is_loop_statement(node.body), label: node.label.name }];
	}
	if (
		(is_loop_statement(node) && key === 'body') ||
		(node.type === 'SwitchStatement' && key === 'cases')
	) {
		return [...targets, { loop: node.type !== 'SwitchStatement', label: null }];
	}
	return targets;
}

/**
 * Reports a `return` in an `@for` body, and a `break` or `continue` there
 * that leaves the body: one whose loop, `switch` or label isn't in it. A jump
 * in a loop in the body is `@tsrx/core`'s directive jump check's.
 *
 * Walks arbitrary values because it recurses through every own property of the
 * subtree, not just the typed child slots.
 *
 * @param {unknown} node
 * @param {TransformContext} transform_context
 * @param {boolean} [is_root]
 * @param {JumpTarget[]} [targets] The `switch` statements and labels around `node` in the body.
 * @returns {void}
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

	if (!node || typeof node !== 'object') {
		return;
	}

	const current = /** @type {AST.TraversableAstNode} */ (node);

	if (is_template_if_node(current)) {
		return;
	}

	if (
		current.type === 'ReturnStatement' &&
		!current.metadata?.invalid_directive_jump &&
		!current.metadata?.invalid_tsrx_template_return
	) {
		error(
			TSRX_ERRORS.FOR_RETURN_STATEMENT,
			transform_context.filename,
			current,
			transform_context.errors,
			transform_context.comments,
		);
		return;
	}
	if (
		(current.type === 'BreakStatement' || current.type === 'ContinueStatement') &&
		(current.metadata?.invalid_directive_jump || current.metadata?.invalid_jump_target)
	) {
		// Reported by `@tsrx/core`'s directive jump check, or by its parser,
		// which reports a jump with no target.
		return;
	}
	if (
		(current.type === 'BreakStatement' || current.type === 'ContinueStatement') &&
		jump_reaches(current, targets)
	) {
		return;
	}
	if (current.type === 'BreakStatement') {
		report_jump(TSRX_ERRORS.FOR_BREAK_STATEMENT, current, transform_context);
		return;
	}
	if (current.type === 'ContinueStatement') {
		report_jump(TSRX_ERRORS.FOR_CONTINUE_STATEMENT, current, transform_context);
		return;
	}

	if (is_function_or_class_boundary(current) || (!is_root && is_loop_statement(current))) {
		return;
	}

	for (const key of Object.keys(current)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		validate_for_body_control_flow(
			current[key],
			transform_context,
			false,
			child_jump_targets(current, key, targets),
		);
	}
}

/**
 * Reports a `return` in an `@if`, `@else if` or `@else` body, and a `break`
 * or `continue` there that leaves the body: one whose loop, `switch` or
 * label isn't in it.
 *
 * See {@link validate_for_body_control_flow} for why this walks `unknown`.
 *
 * @param {unknown} node
 * @param {TransformContext} transform_context
 * @param {JumpTarget[]} [targets] The loops, `switch` statements and labels around `node` in the body.
 * @returns {void}
 */
function validate_if_body_control_flow(node, transform_context, targets = []) {
	if (Array.isArray(node)) {
		for (const child of node) {
			validate_if_body_control_flow(child, transform_context, targets);
		}
		return;
	}

	if (!node || typeof node !== 'object') {
		return;
	}

	const current = /** @type {AST.TraversableAstNode} */ (node);

	// A nested `@if` or `@for` checks its own body.
	if (is_template_if_node(current) || current.type === 'JSXForExpression') {
		return;
	}

	if (
		current.type === 'ReturnStatement' &&
		!current.metadata?.invalid_directive_jump &&
		!current.metadata?.invalid_tsrx_template_return
	) {
		error(
			TSRX_ERRORS.IF_RETURN_STATEMENT,
			transform_context.filename,
			current,
			transform_context.errors,
			transform_context.comments,
		);
		return;
	}
	if (
		(current.type === 'BreakStatement' || current.type === 'ContinueStatement') &&
		(current.metadata?.invalid_directive_jump || current.metadata?.invalid_jump_target)
	) {
		// Reported by `@tsrx/core`'s directive jump check, or by its parser,
		// which reports a jump with no target.
		return;
	}
	if (
		(current.type === 'BreakStatement' || current.type === 'ContinueStatement') &&
		jump_reaches(current, targets)
	) {
		return;
	}
	if (current.type === 'BreakStatement') {
		report_jump(TSRX_ERRORS.IF_BREAK_STATEMENT, current, transform_context);
		return;
	}
	if (current.type === 'ContinueStatement') {
		report_jump(TSRX_ERRORS.IF_CONTINUE_STATEMENT, current, transform_context);
		return;
	}

	if (is_function_or_class_boundary(current)) {
		return;
	}

	for (const key of Object.keys(current)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		validate_if_body_control_flow(
			current[key],
			transform_context,
			child_jump_targets(current, key, targets),
		);
	}
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function loop_body_to_callback_statements(body_nodes, transform_context) {
	body_nodes = expand_code_block_body(body_nodes, transform_context);
	/** @type {AST.Node[]} */
	const statements = [];
	/** @type {ESTreeJSX.JSXRenderChild[]} */
	const children = [];

	/**
	 * @param {AST.Node | null | undefined} source_node
	 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
	 * @returns {AST.ReturnStatement}
	 */
	const create_return_statement = (source_node, render_nodes) => {
		const cloned = render_nodes.map((node) => clone_ast_node(node));
		const argument = cloned.length > 0 ? build_return_expression(cloned) : create_null_literal();
		return set_loc(b.return(argument), source_node);
	};

	/**
	 * @param {AST.Node | null | undefined} source_node
	 * @returns {AST.ReturnStatement}
	 */
	const flush_children_to_return = (source_node) => {
		const statement = create_return_statement(source_node, children);
		children.length = 0;
		return statement;
	};

	let has_terminal_return = false;

	for (const child of body_nodes) {
		if (is_bare_return_statement(child)) {
			statements.push(flush_children_to_return(child));
			has_terminal_return = true;
			break;
		}

		const returning_if_info = get_returning_if_info(child);
		if (returning_if_info !== null) {
			const branch_statements = loop_body_to_callback_statements(
				returning_if_info.consequent_body,
				transform_context,
			);
			prepend_render_nodes_to_return_statements(branch_statements, children);
			statements.push(
				set_loc(b.if(returning_if_info.test, lowered_block(branch_statements), null), child),
			);
			continue;
		}

		if (is_solid_render_child(child)) {
			const jsx = to_jsx_child(child, transform_context);
			statements.push(...extract_jsx_setup_declarations(jsx));
			children.push(jsx);
		} else if (is_bare_render_expression(child)) {
			children.push(to_jsx_expression_container(child, child));
		} else {
			statements.push(child);
		}
	}

	if (!has_terminal_return) {
		statements.push(flush_children_to_return(body_nodes.at(-1)));
	}
	return statements;
}

/**
 * @param {AST.Node[]} statements
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @returns {void}
 */
function prepend_render_nodes_to_return_statements(statements, render_nodes) {
	if (render_nodes.length === 0) {
		return;
	}

	for (const statement of statements) {
		prepend_render_nodes_to_return_statement(statement, render_nodes, false);
	}
}

/**
 * See {@link validate_for_body_control_flow} for why this walks `unknown`.
 *
 * @param {unknown} node
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {boolean} inside_nested_function
 * @returns {void}
 */
function prepend_render_nodes_to_return_statement(node, render_nodes, inside_nested_function) {
	if (!node || typeof node !== 'object') {
		return;
	}

	const current = /** @type {AST.TraversableAstNode} */ (node);

	if (
		current.type === 'FunctionDeclaration' ||
		current.type === 'FunctionExpression' ||
		current.type === 'ArrowFunctionExpression'
	) {
		inside_nested_function = true;
	}

	if (!inside_nested_function && current.type === 'ReturnStatement') {
		current.argument = combine_render_return_argument(render_nodes, current.argument);
		return;
	}

	if (Array.isArray(node)) {
		for (const child of node) {
			prepend_render_nodes_to_return_statement(child, render_nodes, inside_nested_function);
		}
		return;
	}

	for (const key of Object.keys(current)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		prepend_render_nodes_to_return_statement(current[key], render_nodes, inside_nested_function);
	}
}

/**
 * @param {ESTreeJSX.JSXRenderChild[]} render_nodes
 * @param {AST.Expression | null | undefined} return_argument
 * @returns {AST.Expression}
 */
function combine_render_return_argument(render_nodes, return_argument) {
	const combined = render_nodes.map((node) => clone_ast_node(node));

	if (return_argument != null && !is_null_literal(return_argument)) {
		combined.push(return_argument_to_render_node(return_argument));
	}

	return build_return_expression(combined) || create_null_literal();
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
 * Solid-specific binding of the core `isInterleavedBody` helper with this
 * target's render-child predicate.
 *
 * @param {AST.Node[]} body_nodes
 * @returns {boolean}
 */
function is_interleaved_body(body_nodes) {
	return is_interleaved_body_core(body_nodes, is_solid_render_child);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is SolidBranchArrow}
 */
function is_branch_arrow(node) {
	return (
		!!node &&
		node.type === 'ArrowFunctionExpression' &&
		!!node.metadata &&
		node.metadata.is_branch_arrow === true
	);
}

/**
 * Turn a branch arrow (`() => { ...; return jsx; }`) into a function child
 * that Solid's `<Show>` / `<Match>` runtime will actually invoke. Those
 * components only call `children` as a function when `children.length > 0`,
 * so we give the arrow a single underscore-prefixed parameter that it
 * ignores.
 *
 * If the input isn't a branch arrow, it's returned unchanged.
 *
 * @template {AST.Expression} T
 * @param {T} node
 * @returns {T | SolidBranchArrow}
 */
function to_function_child(node) {
	if (!is_branch_arrow(node)) return node;
	return {
		...node,
		params: [create_generated_identifier('_')],
	};
}

/**
 * Inline a branch arrow's statements into an existing arrow (e.g. the
 * `(item, i) => ...` passed to `<For>` or the `(err, reset) => ...` passed
 * to `<Errored fallback>`). Returns the arrow with its body replaced by the
 * merged block.
 *
 * @param {AST.ArrowFunctionExpression} outer_arrow
 * @param {AST.Expression} branch_body
 * @returns {AST.ArrowFunctionExpression}
 */
function merge_branch_body_into_arrow(outer_arrow, branch_body) {
	if (!is_branch_arrow(branch_body)) {
		// A `@{ … }` right after the `=>` would be the arrow's own body, not a
		// value that a directive can lead (see `expand_code_block_body`).
		const is_block = /** @type {AST.Node} */ (branch_body).type === 'JSXCodeBlock';
		const body = is_block ? b.parenthesized(branch_body) : branch_body;
		return { ...outer_arrow, body, expression: true };
	}
	return {
		...outer_arrow,
		body: branch_body.body,
		expression: false,
	};
}

/**
 * Detect a top-level `if` branch with a bare `return` and no `else` branch.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {SolidReturningIf | null}
 */
function get_returning_if_info(node) {
	if (!node || node.type !== 'IfStatement' || node.alternate) return null;
	const consequent = node.consequent;
	if (!consequent) return null;

	if (is_bare_return_statement(consequent)) {
		return {
			test: node.test,
			consequent_body: [consequent],
			return_index: 0,
		};
	}

	if (consequent.type === 'BlockStatement') {
		const return_index = consequent.body.findIndex(is_bare_return_statement);
		if (return_index !== -1) {
			return {
				test: node.test,
				consequent_body: consequent.body,
				return_index,
			};
		}
	}

	return null;
}

/**
 * Wrap a branch arrow in an IIFE so it can be used as a prop value (e.g.
 * `<Show fallback={...}>`). Returns non-arrow inputs unchanged.
 *
 * @template {AST.Expression} T
 * @param {T} node
 * @returns {T | AST.CallExpression}
 */
function iife_if_arrow(node) {
	if (!is_branch_arrow(node)) return node;
	return b.call(node);
}

/**
 * Run a branch arrow untracked as the `fallback` of `<Show>`, `<Switch>`,
 * `<For>`, `<Loading>`, or `<Errored>`, or as the children of `<Errored>` or
 * `<Loading>`. Solid reads these inside the component's memo, so a body called
 * there would make each signal its setup reads a dependency of that memo, and
 * run again whenever one changes; setup in `<Show>` and `<Match>` function
 * children runs once.
 * Returns non-arrow inputs unchanged.
 *
 * @template {AST.Expression} T
 * @param {T} node
 * @param {TransformContext} transform_context
 * @returns {T | AST.CallExpression}
 */
function untrack_if_arrow(node, transform_context) {
	if (!is_branch_arrow(node)) return node;
	transform_context.needs_untrack = true;
	return b.call(UNTRACK_INTERNAL_NAME, node);
}

/**
 * `if (test) { ... }` → `<Show when={test}>...</Show>`
 * `if (test) { a } else { b }` → `<Show when={test} fallback={b}>a</Show>`
 * `if (a) { } else if (b) { } else { }` → `<Switch fallback={...}><Match when={a}>...</Match>...</Switch>`
 *
 * @param {AST.IfStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function if_statement_to_jsx_child(node, transform_context) {
	const branches = flatten_if_chain(node);
	if (is_template_if_node(node)) {
		for (const branch of branches) {
			validate_if_body_control_flow(branch.body, transform_context);
		}
	}

	if (branches.length === 1 || (branches.length === 2 && branches[1].test === null)) {
		// `if` with an optional plain `else` → <Show when fallback>. Each body is
		// lowered once, whether it ends up in `<Show>` or in a static conditional.
		const [if_branch, else_branch] = branches;
		const children = body_to_jsx_child(if_branch.body, transform_context);
		const fallback = else_branch ? body_to_jsx_child(else_branch.body, transform_context) : null;
		const static_conditional = !transform_context.typeOnly
			? build_static_conditional(if_branch.test, children, fallback)
			: null;
		if (static_conditional) {
			return static_conditional;
		}

		transform_context.needs_show = true;
		return build_show_element(if_branch.test, children, fallback, transform_context);
	}

	// 3+ branches → <Switch fallback>{<Match when>...</Match>}...</Switch>
	transform_context.needs_switch = true;
	transform_context.needs_match = true;

	/** @type {AST.Expression | null} */
	let fallback = null;
	/** @type {SolidIfTestBranch[]} */
	const match_branches = [];
	for (const branch of branches) {
		if (branch.test === null) {
			fallback = body_to_jsx_child(branch.body, transform_context);
		} else {
			match_branches.push(branch);
		}
	}

	const attributes =
		fallback !== null
			? [
					b.jsx_attribute(
						b.jsx_id('fallback'),
						to_jsx_expression_container(untrack_if_arrow(fallback, transform_context)),
					),
				]
			: [];

	const children = match_branches.map((branch) =>
		create_jsx_element(
			CONTROL_FLOW_LOCALS.Match,
			[b.jsx_attribute(b.jsx_id('when'), to_jsx_expression_container(branch.test))],
			[jsx_child_wrap(to_function_child(body_to_jsx_child(branch.body, transform_context)))],
		),
	);

	return create_jsx_element(CONTROL_FLOW_LOCALS.Switch, attributes, children);
}

/**
 * A condition that cannot change at runtime needs no `<Show>`: render
 * `test ? a : b` instead. Only branches whose bodies are plain output qualify;
 * a body with setup statements keeps `<Show>`, which runs it untracked. Takes
 * the bodies already lowered, so a `<Show>` built after a `null` here reuses
 * them instead of lowering them again.
 *
 * @param {AST.Expression} test
 * @param {AST.Expression} consequent the lowered `if` body
 * @param {AST.Expression | null} alternate the lowered `else` body, if any
 * @returns {ESTreeJSX.JSXExpressionContainer | null}
 */
function build_static_conditional(test, consequent, alternate) {
	const otherwise = alternate ?? create_null_literal();
	if (!is_static_condition(test) || !is_plain_output(consequent) || !is_plain_output(otherwise)) {
		return null;
	}

	return to_jsx_expression_container(b.conditional(test, consequent, otherwise));
}

/**
 * An element, fragment or literal. Anything else, such as the IIFE of a branch
 * with setup statements or of a nested `@switch`, would run inside the
 * enclosing insert effect, where `<Show>` runs its children untracked.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_plain_output(node) {
	return node.type === 'JSXElement' || node.type === 'JSXFragment' || node.type === 'Literal';
}

/**
 * A literal, `import.meta.env.*`, or the negation of either.
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_static_condition(node) {
	if (node.type === 'Literal') return true;
	if (node.type === 'UnaryExpression' && node.operator === '!') {
		return is_static_condition(node.argument);
	}
	/** @type {AST.Node} */
	let object = node;
	while (object.type === 'MemberExpression' && !object.computed) {
		/** @type {AST.Node} */
		const inner = object.object;
		if (
			inner.type === 'MetaProperty' &&
			inner.meta.name === 'import' &&
			object.property.type === 'Identifier' &&
			object.property.name === 'env'
		) {
			return true;
		}
		object = inner;
	}
	return false;
}

/**
 * Flatten an if/else-if chain into an array of `{ test, body }` branches.
 * The final `else` (if present) is represented as `{ test: null, body }`.
 *
 * @param {AST.IfStatement} node
 * @returns {[SolidIfTestBranch, ...SolidIfBranch[]]}
 */
function flatten_if_chain(node) {
	/** @type {SolidIfBranch[]} */
	const branches = [];
	/** @type {AST.Statement | null | undefined} */
	let current = node;
	while (current && current.type === 'IfStatement') {
		const consequent_body =
			current.consequent.type === 'BlockStatement' ? current.consequent.body : [current.consequent];
		branches.push({ test: current.test, body: consequent_body });
		if (current.alternate && current.alternate.type === 'IfStatement') {
			current = current.alternate;
			continue;
		}
		if (current.alternate) {
			const alt_body =
				current.alternate.type === 'BlockStatement' ? current.alternate.body : [current.alternate];
			branches.push({ test: null, body: alt_body });
		}
		break;
	}
	// The chain starts at an `IfStatement`, so the first arm always has a test.
	return /** @type {[SolidIfTestBranch, ...SolidIfBranch[]]} */ (branches);
}

/**
 * @param {AST.Expression} test
 * @param {AST.Expression} children
 * @param {AST.Expression | null | undefined} fallback
 * @param {TransformContext} transform_context
 * @returns {AST.TSRXJSXElement}
 */
function build_show_element(test, children, fallback, transform_context) {
	const attributes = [b.jsx_attribute(b.jsx_id('when'), to_jsx_expression_container(test))];
	if (fallback !== null && fallback !== undefined) {
		attributes.push(
			b.jsx_attribute(
				b.jsx_id('fallback'),
				to_jsx_expression_container(untrack_if_arrow(fallback, transform_context)),
			),
		);
	}
	return create_jsx_element(CONTROL_FLOW_LOCALS.Show, attributes, [
		jsx_child_wrap(to_function_child(children)),
	]);
}

const FOR_ITEMS_INTERNAL_NAME = '__for_items';
const FOR_KEYED_ROWS_INTERNAL_NAME = '__for_keyed_rows';
const FOR_ROW_PARAM_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'row';
const FOR_ITEM_PARAM_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'item';
const FOR_BINDINGS_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'bindings';
const FOR_INDEX_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'index';
/**
 * How many loops each compile has given a bindings memo, so each loop's memo
 * has its own name and a nested loop's can't capture the outer loop's names.
 * @type {WeakMap<TransformContext, number>}
 */
const for_bindings_counts = new WeakMap();

/**
 * `for (const item of items; index i) { ... }` →
 * `<For each={__for_items(items)} keyed={false}>{(item, i) => ...}</For>`
 *
 * `for (const item of items; key item.id) { ... }` →
 * `<For each={__for_items(items)} keyed={(item) => item.id}>{(item) => ...}</For>`
 *
 * Solid 2.0's `<For>` defaults to raw row values for the child callback. When
 * no explicit `key` is present, TSRX follows Solid's native callback shapes:
 * index loops use `keyed={false}` (accessor item, raw index), while loops
 * without an index use the default raw item. Explicit `key` clauses replace
 * the implicit mode with the user-provided key expression.
 *
 * `<For each>` takes an array, so `__for_items` walks any other iterable into
 * one. Solid's `keyed` callback receives the item alone, so a key that reads
 * the declared index is computed with the item by `__for_keyed_rows`, and the
 * child callback reads the item back from its row:
 *
 * `for (const item of items; index i; key i) { ... }` →
 * `<For each={__for_keyed_rows(items, (item, i) => i)} keyed={(row) => row.key}>
 *   {(row, i) => { const item = () => row().item; ... }}
 * </For>`
 *
 * Wherever the child callback receives the item as an accessor (any loop with
 * a key or an index), a destructuring pattern can't be its parameter: the
 * callback destructures the current item in a memo instead, and the body reads
 * each name from it, so the names follow the row as Solid reuses it.
 *
 * @param {AST.ForOfStatement} node
 * @param {TransformContext} transform_context
 * @returns {AST.TSRXJSXElement}
 */
function for_of_statement_to_jsx_child(node, transform_context) {
	transform_context.needs_for = true;

	const loop_params = get_for_of_iteration_params(node.left, node.index, node.key);
	const loop_body = node.body.type === 'BlockStatement' ? node.body.body : [node.body];
	const uses_index_only_mode = !node.key && node.index;
	// A default in the item's pattern reads the index as the key does: the
	// number, which only `__for_keyed_rows` hands a keyed loop's key.
	const pattern_reads_index = for_of_pattern_reads_index(loop_params[0], node.index);
	const key_reads_index =
		!!node.key && !!node.index && (pattern_reads_index || reads_identifier(node.key, node.index));
	validate_for_body_control_flow(loop_body, transform_context);

	let arrow;

	if (body_has_loop_skip(loop_body)) {
		arrow = b.arrow(
			loop_params,
			lowered_block(loop_body_to_callback_statements(loop_body, transform_context)),
		);
	} else {
		// Placeholder body — merge_branch_body_into_arrow replaces it below.
		arrow = b.arrow(loop_params, b.literal(null));
		arrow = merge_branch_body_into_arrow(arrow, body_to_jsx_child(loop_body, transform_context));
	}

	// A `for…of` body is a scope of its own, so it can declare the item's or
	// the index's name again; a callback's body shares one scope with its
	// parameters.
	if (
		arrow.body.type === 'BlockStatement' &&
		get_for_of_shadowed_names(loop_params, arrow.body.body).size > 0
	) {
		arrow = { ...arrow, body: b.block([arrow.body]) };
	}

	/** @type {AST.Expression} */
	let each;
	if (key_reads_index) {
		transform_context.needs_for_keyed_rows = true;
		const key_params = [clone_ast_node(loop_params[0]), clone_ast_node(loop_params[1])];
		let key_callback;
		if (pattern_reads_index) {
			const item = destructure_for_of_item(
				key_params,
				/** @type {'const' | 'let' | 'var'} */ (
					/** @type {AST.VariableDeclaration} */ (node.left).kind
				),
			);
			key_callback = b.arrow(
				item.params,
				b.block([item.declaration, b.return(/** @type {AST.Expression} */ (node.key))]),
			);
		} else {
			key_callback = b.arrow(key_params, /** @type {AST.Expression} */ (node.key));
		}
		each = b.call(
			create_generated_identifier(FOR_KEYED_ROWS_INTERNAL_NAME),
			node.right,
			key_callback,
		);
		const row = create_generated_identifier(FOR_ROW_PARAM_NAME);
		arrow = bind_loop_item(
			arrow,
			loop_params[0],
			row,
			b.member(b.call(clone_ast_node(row)), create_generated_identifier('item')),
			transform_context,
			pattern_reads_index ? /** @type {AST.Identifier} */ (node.index) : null,
		);
	} else {
		transform_context.needs_for_items = true;
		each = b.call(create_generated_identifier(FOR_ITEMS_INTERNAL_NAME), node.right);
		if ((node.key || node.index) && loop_params[0] && loop_params[0].type !== 'Identifier') {
			const item = create_generated_identifier(FOR_ITEM_PARAM_NAME);
			arrow = bind_loop_item(
				arrow,
				loop_params[0],
				item,
				b.call(clone_ast_node(item)),
				transform_context,
			);
		}
	}

	const attributes = [b.jsx_attribute(b.jsx_id('each'), to_jsx_expression_container(each))];
	if (node.empty) {
		const empty_body = node.empty.type === 'BlockStatement' ? node.empty.body : [node.empty];
		attributes.push(
			b.jsx_attribute(
				b.jsx_id('fallback'),
				to_jsx_expression_container(
					untrack_if_arrow(body_to_jsx_child(empty_body, transform_context), transform_context),
					node.empty,
				),
			),
		);
	}

	if (key_reads_index) {
		const row = create_generated_identifier(FOR_ROW_PARAM_NAME);
		attributes.push(
			b.jsx_attribute(
				b.jsx_id('keyed'),
				to_jsx_expression_container(
					b.arrow([row], b.member(clone_ast_node(row), create_generated_identifier('key'))),
					node.key,
				),
			),
		);
	} else if (node.key) {
		const item_param = clone_ast_node(loop_params[0]);
		const keyed_arrow = b.arrow([item_param], node.key);
		attributes.push(
			b.jsx_attribute(b.jsx_id('keyed'), to_jsx_expression_container(keyed_arrow, node.key)),
		);
	} else if (uses_index_only_mode) {
		attributes.push(b.jsx_attribute(b.jsx_id('keyed'), to_jsx_expression_container(b.false)));
	}

	return create_jsx_element(CONTROL_FLOW_LOCALS.For, attributes, [
		to_jsx_expression_container(arrow),
	]);
}

/**
 * Whether `expression` reads the binding `name` names. Property names don't
 * count; a nested function's parameter of the same name does, which only
 * costs the loop the row form it would not have needed.
 *
 * @param {AST.Node} expression
 * @param {AST.Identifier} name
 * @returns {boolean}
 */
function reads_identifier(expression, name) {
	let found = false;
	walk(/** @type {AST.Node} */ (expression), null, {
		Identifier(node, { path, next }) {
			const parent = path.at(-1);
			if (
				node.name === name.name &&
				!(parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) &&
				!(
					parent?.type === 'Property' &&
					parent.key === node &&
					!parent.computed &&
					!parent.shorthand
				)
			) {
				found = true;
			}
			next();
		},
	});
	return found;
}

/**
 * Gives a `<For>` child callback the accessor `param` in place of the loop's
 * item binding, and binds the item from `value` (an expression of `param`) as
 * the body expects it: a name becomes an accessor, as in Solid's other keyed
 * loops, and a pattern is destructured in a memo whose names the body reads,
 * so they follow the row when Solid reuses it.
 *
 * A pattern whose default reads the index reads it as the key does, as the
 * number: `index` names that index, which the callback gets as an accessor.
 *
 * @param {AST.ArrowFunctionExpression} arrow
 * @param {AST.Pattern} item
 * @param {AST.Identifier} param
 * @param {AST.Expression} value
 * @param {TransformContext} transform_context
 * @param {AST.Identifier | null} [index]
 * @returns {AST.ArrowFunctionExpression}
 */
function bind_loop_item(arrow, item, param, value, transform_context, index = null) {
	/** @type {AST.Statement[]} */
	let body =
		arrow.body.type === 'BlockStatement'
			? arrow.body.body
			: [b.return(/** @type {AST.Expression} */ (arrow.body))];
	/** @type {AST.Statement[]} */
	let declarations;
	if (item.type === 'Identifier') {
		declarations = [b.const(item, b.arrow([], value))];
	} else if (transform_context.typeOnly) {
		// The type view only needs the names and their types: it keeps the
		// authored names, so `typeof id` and `<Icon />` stay as written.
		declarations = [
			b.const(
				index
					? rewrite_binding_refs(
							clone_ast_node(item),
							new Map([[index.name, b.call(clone_identifier(index))]]),
							[],
							transform_context,
						)
					: item,
				value,
			),
		];
	} else {
		transform_context.needs_for_memo = true;
		const count = (for_bindings_counts.get(transform_context) ?? 0) + 1;
		for_bindings_counts.set(transform_context, count);
		const bindings = create_generated_identifier(`${FOR_BINDINGS_NAME}_${count}`);
		const names = [...collect_param_bindings([item]).keys()];
		/** @type {Map<string, AST.Expression>} */
		const replacements = new Map(
			names.map((name) => [
				name,
				b.member(b.call(clone_ast_node(bindings)), create_generated_identifier(name)),
			]),
		);
		/** @type {AST.Statement[]} */
		const tag_declarations = [];
		// Rewritten as one block, so a name the loop body declares again (as a
		// `for…of` body may) shadows the item's binding in every statement.
		body = rewrite_binding_refs(
			b.block(body),
			replacements,
			tag_declarations,
			transform_context,
		).body;
		/** @type {AST.Statement[]} */
		const index_declarations = [];
		/** @type {AST.Statement[]} */
		const memo_statements = [];
		if (index) {
			// The memo reads the number into a `let` of the index's name, so the
			// pattern reads, and can assign, the index as a callback parameter.
			const accessor = create_generated_identifier(`${FOR_INDEX_NAME}_${count}`);
			index_declarations.push(b.const(accessor, b.id(index.name)));
			memo_statements.push(b.let(b.id(index.name), b.call(clone_ast_node(accessor))));
		}
		declarations = [
			...index_declarations,
			b.const(
				bindings,
				b.call(
					CREATE_MEMO_INTERNAL_NAME,
					b.arrow(
						[],
						b.block([
							...memo_statements,
							b.const(item, value),
							b.return(
								b.object(names.map((name) => b.prop('init', b.id(name), b.id(name), false, true))),
							),
						]),
					),
				),
			),
			...tag_declarations,
		];
	}
	return {
		...arrow,
		params: [param, ...arrow.params.slice(1)],
		body: b.block([...declarations, ...body]),
		expression: false,
	};
}

/**
 * Whether `node` is TypeScript type syntax, which names no runtime value.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_type_only_node(node) {
	return (
		node.type === 'TSTypeAnnotation' ||
		node.type === 'TSTypeParameterDeclaration' ||
		node.type === 'TSTypeParameterInstantiation' ||
		node.type === 'TSTypeAliasDeclaration' ||
		node.type === 'TSInterfaceDeclaration' ||
		node.type === 'TSTypeReference' ||
		node.type === 'TSTypeLiteral' ||
		node.type === 'TSTypeOperator' ||
		node.type === 'TSTypeQuery' ||
		/^TS[A-Za-z]*(Type|Keyword)$/.test(node.type)
	);
}

/**
 * Replaces each reference to a name in `replacements` with its expression,
 * leaving names that a nested function, class expression, block, `switch`, or
 * loop declares again. A component tag that names one (`<Icon />`,
 * `<icons.Star />`) becomes a `dynamic` component, declared in
 * `tag_declarations`, so it follows the row too.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {Map<string, AST.Expression>} replacements
 * @param {AST.Statement[]} tag_declarations
 * @param {TransformContext} transform_context
 * @returns {T}
 */
function rewrite_binding_refs(node, replacements, tag_declarations, transform_context) {
	/**
	 * @param {Set<string>} shadowed
	 * @param {Map<string, AST.Identifier>} declared
	 */
	const with_declared = (shadowed, declared) => {
		const next = new Set(shadowed);
		for (const name of declared.keys()) next.add(name);
		return next;
	};
	/**
	 * The names a block's statements declare for the whole block.
	 * @param {AST.Node[]} statements
	 * @returns {Map<string, AST.Identifier>}
	 */
	const lexical_names = (statements) => {
		/** @type {Map<string, AST.Identifier>} */
		const names = new Map();
		for (const statement of statements) {
			if (
				(statement.type === 'TSEnumDeclaration' || statement.type === 'TSModuleDeclaration') &&
				statement.id.type === 'Identifier'
			) {
				names.set(statement.id.name, statement.id);
			} else if (statement.type !== 'VariableDeclaration' || statement.kind !== 'var') {
				collect_statement_bindings(statement, names);
			}
		}
		return names;
	};
	/**
	 * @param {Set<string>} shadowed
	 * @param {string} name
	 */
	const replacement_for = (shadowed, name) =>
		shadowed.has(name) ? undefined : replacements.get(name);
	/**
	 * The expression a component tag name stands for, with its root replaced.
	 * A lowercase name is an intrinsic element, not a reference.
	 * @param {ESTreeJSX.JSXOpeningElement["name"]} name
	 * @param {Set<string>} shadowed
	 * @returns {AST.Expression | undefined}
	 */
	const tag_expression = (name, shadowed) => {
		if (name.type === 'JSXIdentifier') {
			return /^[A-Z]/.test(name.name) ? replacement_for(shadowed, name.name) : undefined;
		}
		if (name.type !== 'JSXMemberExpression') return;
		const object =
			name.object.type === 'JSXIdentifier'
				? replacement_for(shadowed, name.object.name)
				: tag_expression(name.object, shadowed);
		return object && b.member(clone_ast_node(object), b.id(name.property.name));
	};

	return /** @type {T} */ (
		walk(/** @type {AST.Node} */ (node), /** @type {Set<string>} */ (new Set()), {
			_(child, { state, next }) {
				if (!is_type_only_node(child)) next(state);
			},
			Identifier(identifier, { path, state }) {
				const parent = path.at(-1);
				const replacement = replacement_for(state, identifier.name);
				if (
					replacement &&
					parent &&
					!is_declaration_name(identifier, parent) &&
					is_reference(identifier, parent)
				) {
					return clone_ast_node(replacement);
				}
			},
			Property(property, { state, next }) {
				const replacement =
					property.value.type === 'Identifier'
						? replacement_for(state, property.value.name)
						: undefined;
				if (property.shorthand && replacement) {
					return { ...property, shorthand: false, value: clone_ast_node(replacement) };
				}
				next(state);
			},
			JSXElement(element, { state, next }) {
				const expression = tag_expression(
					/** @type {ESTreeJSX.JSXOpeningElement['name']} */ (element.openingElement.name),
					state,
				);
				const walked = /** @type {ESTreeJSX.JSXElement} */ (next(state) ?? element);
				if (!expression) return walked;
				const local = create_dynamic_alias_name(transform_context);
				transform_context.needs_dynamic_factory = true;
				tag_declarations.push(
					b.const(b.id(local), b.call(b.id(DYNAMIC_FACTORY_LOCAL), b.arrow([], expression))),
				);
				return {
					...walked,
					openingElement: { ...walked.openingElement, name: b.jsx_id(local) },
					closingElement: walked.closingElement && {
						...walked.closingElement,
						name: b.jsx_id(local),
					},
				};
			},
			BlockStatement(block, { state, next }) {
				next(with_declared(state, lexical_names(block.body)));
			},
			// The cases share one block, which the discriminant is read outside of.
			SwitchStatement(statement, { state, visit }) {
				const inner = with_declared(
					state,
					lexical_names(statement.cases.flatMap((switch_case) => switch_case.consequent)),
				);
				return {
					...statement,
					discriminant: /** @type {AST.Expression} */ (visit(statement.discriminant, state)),
					cases: statement.cases.map(
						(switch_case) => /** @type {AST.SwitchCase} */ (visit(switch_case, inner)),
					),
				};
			},
			// A class expression's name is bound inside it, heritage included.
			ClassExpression(expression, { state, next }) {
				next(
					expression.id
						? with_declared(state, new Map([[expression.id.name, expression.id]]))
						: state,
				);
			},
			CatchClause(clause, { state, next }) {
				next(with_declared(state, collect_param_bindings(clause.param ? [clause.param] : [])));
			},
			ForStatement(loop, { state, next }) {
				next(with_declared(state, lexical_names(loop.init ? [loop.init] : [])));
			},
			ForInStatement(loop, { state, next }) {
				next(with_declared(state, lexical_names([loop.left])));
			},
			ForOfStatement(loop, { state, next }) {
				next(with_declared(state, lexical_names([loop.left])));
			},
			FunctionDeclaration: shadow_function,
			FunctionExpression: shadow_function,
			ArrowFunctionExpression: shadow_function,
		})
	);

	/**
	 * A function's parameters, its own name, and the `var`s anywhere in its
	 * body (outside nested functions) are its own.
	 * @param {AST.Function} fn
	 * @param {{ state: Set<string>, next: (state: Set<string>) => unknown }} context
	 */
	function shadow_function(fn, { state, next }) {
		const declared = collect_param_bindings(fn.params);
		if (fn.type !== 'ArrowFunctionExpression' && fn.id) declared.set(fn.id.name, fn.id);
		walk(/** @type {AST.Node} */ (fn.body), null, {
			VariableDeclaration(declaration, { next }) {
				if (declaration.kind === 'var') collect_statement_bindings(declaration, declared);
				next();
			},
			FunctionDeclaration() {},
			FunctionExpression() {},
			ArrowFunctionExpression() {},
		});
		next(with_declared(state, declared));
	}
}

/**
 * Whether `identifier` is the name a declaration introduces rather than a
 * reference (`is_reference` counts these as references).
 *
 * @param {AST.Identifier} identifier
 * @param {AST.Node} parent
 * @returns {boolean}
 */
function is_declaration_name(identifier, parent) {
	switch (parent.type) {
		case 'VariableDeclarator':
			return parent.id === identifier;
		case 'FunctionDeclaration':
		case 'FunctionExpression':
		case 'ClassDeclaration':
		case 'ClassExpression':
		case 'TSEnumDeclaration':
		case 'TSModuleDeclaration':
		case 'TSEnumMember':
			return parent.id === identifier;
		default:
			return false;
	}
}

/**
 * Solid doesn't have a dedicated `<Switch>` statement — we reuse the
 * `<Switch>/<Match>` components pair that `if` chains use. A `switch`
 * statement with a discriminant `d` and cases `[c1, c2, default]` becomes:
 *   <Switch fallback={...default}><Match when={d === c1}>...</Match>...</Switch>
 *
 * Cases are isolated: `@switch` does not fall through and does not use `break`.
 *
 * @param {AST.SwitchStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function switch_statement_to_jsx_child(node, transform_context) {
	transform_context.needs_switch = true;
	transform_context.needs_match = true;

	// Each `<Match>` reads the discriminant, so one with a side effect (a call
	// such as `queue.shift()`) would run once per case and each case would
	// compare a different value. Read it once through a memo instead. The
	// type-only output keeps the inline comparisons the editor maps.
	const switch_value =
		transform_context.typeOnly || is_reference_expression(node.discriminant)
			? null
			: create_generated_identifier(SWITCH_VALUE_NAME);

	const has_directives =
		transform_context.typeOnly && transform_context.comments?.some(is_ts_suppression_directive);

	/** @type {AST.Expression | null} */
	let fallback = null;
	/** @type {SolidMatchEntry[]} */
	const match_entries = [];

	for (const original_case of node.cases) {
		const { own_body } = summarize_switch_case(original_case);
		const body_jsx =
			own_body.length === 0
				? create_null_literal()
				: body_to_jsx_child(own_body, transform_context);

		if (original_case.test === null) {
			fallback = body_jsx;
			continue;
		}

		// Clone the discriminant per-case: every generated `<Match when={d === caseN}>`
		// would otherwise share the same AST node reference, so a downstream pass
		// (printer metadata, source-map annotation) mutating it on
		// one case would corrupt the others. The right operand (`caseN`) is the
		// original source `test` node — unique per case, so we keep its real loc
		// for editor IntelliSense and don't clone it.
		// A directive over the `@switch` covers only the first copy, and an error in
		// it would come back from the others, so none can be reported in those.
		const is_repeated = has_directives && match_entries.length > 0;
		const discriminant = switch_value
			? b.member(b.call(clone_identifier(switch_value)), b.literal(0), true)
			: clone_ast_node(node.discriminant, !is_repeated);
		if (is_repeated) {
			discriminant.metadata = { ...discriminant.metadata, path: [], unchecked: true };
		}
		/** @type {AST.Expression} */
		let left = discriminant;
		if (transform_context.typeOnly && has_location(original_case)) {
			// TypeScript reports a test the discriminant can never equal (TS2367) on
			// the whole comparison, which starts at the copy of the discriminant. The
			// editor output puts the copy in parentheses, so the comparison starts on
			// a token of its own, and segments.js maps the comparison to the case's
			// test, where the other targets report TS2678. The `(` takes the
			// `@case`'s start as an empty location, which nothing else in the
			// output has, so segments.js finds where each copy's comparison starts.
			left = b.parenthesized(discriminant);
			left.start = left.end = original_case.start;
			left.loc = { start: original_case.loc.start, end: original_case.loc.start };
		}
		const test = b.binary('===', left, /** @type {AST.Expression} */ (original_case.test));
		if (left !== discriminant) test.metadata.case_comparison = true;

		match_entries.push({ test, body_jsx });
	}

	const match_children = match_entries.map(({ test, body_jsx }) =>
		create_jsx_element(
			CONTROL_FLOW_LOCALS.Match,
			[b.jsx_attribute(b.jsx_id('when'), to_jsx_expression_container(test))],
			[jsx_child_wrap(to_function_child(body_jsx))],
		),
	);

	const attributes =
		fallback !== null
			? [
					b.jsx_attribute(
						b.jsx_id('fallback'),
						to_jsx_expression_container(untrack_if_arrow(fallback, transform_context)),
					),
				]
			: [];

	const switch_element = create_jsx_element(CONTROL_FLOW_LOCALS.Switch, attributes, match_children);
	if (!switch_value) {
		return switch_element;
	}

	transform_context.needs_switch_memo = true;
	return to_jsx_expression_container(
		b.call(
			b.arrow(
				[],
				b.block([
					// Boxed, so a thenable discriminant is compared as a value, as a
					// JavaScript switch compares it, instead of suspending the memo.
					b.const(
						switch_value,
						b.call(CREATE_MEMO_INTERNAL_NAME, b.arrow([], b.array([node.discriminant]))),
					),
					b.return(switch_element),
				]),
			),
		),
		node,
	);
}

/**
 * Whether reading `node` again gives the same value without side effects: an
 * identifier, a literal, `this`, or a non-computed property chain of those.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_reference_expression(node) {
	switch (node.type) {
		case 'Identifier':
		case 'Literal':
		case 'ThisExpression':
			return true;
		case 'MemberExpression':
			return !node.computed && is_reference_expression(node.object);
		default:
			return false;
	}
}

/**
 * Transform an `@try { ... } @pending { ... } @catch (err, reset) { ... }` block
 * into Solid's `<Errored>` and/or `<Loading>` JSX elements.
 *
 * @param {AST.TryStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function try_statement_to_jsx_child(node, transform_context) {
	const pending = node.pending;
	const handler = node.handler;
	const finalizer = node.finalizer;
	const reported = transform_context.errors?.length ?? 0;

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
		// A JavaScript `try` without `catch` has a `finally`. One error is enough
		// for the statement, unless `@tsrx-ignore` suppressed the one above.
		if ((transform_context.errors?.length ?? 0) === reported) {
			error(
				TSRX_ERRORS.TEMPLATE_TRY_HANDLER,
				transform_context.filename,
				node,
				transform_context.errors,
				transform_context.comments,
			);
		}
		return to_jsx_expression_container(create_null_literal());
	}

	const try_body_nodes = node.block.body || [];
	// `<Errored>` and `<Loading>` read their children inside a memo and call
	// only a function child that takes no arguments, so the body runs untracked
	// there instead of as a `<Show>`-style function child.
	/** @type {ESTreeJSX.JSXRenderChild} */
	let result = jsx_child_wrap(
		untrack_if_arrow(body_to_jsx_child(try_body_nodes, transform_context), transform_context),
	);

	if (pending) {
		transform_context.needs_loading = true;
		const pending_body_nodes = pending.body || [];
		const fallback_content = body_to_jsx_child(pending_body_nodes, transform_context);

		result = create_jsx_element(
			CONTROL_FLOW_LOCALS.Loading,
			[
				b.jsx_attribute(
					b.jsx_id('fallback'),
					to_jsx_expression_container(untrack_if_arrow(fallback_content, transform_context)),
				),
			],
			[result],
		);
	}

	if (handler) {
		transform_context.needs_errored = true;

		// `<Errored>` passes the error as an accessor; the `@catch` binding is the
		// thrown value itself, as on every other target.
		const error_accessor = create_generated_identifier(
			handler.param ? unused_catch_name(handler) : '_error',
		);
		/** @type {AST.Pattern[]} */
		const catch_params = [error_accessor];
		if (handler.resetParam) catch_params.push(handler.resetParam);
		else catch_params.push(create_generated_identifier('_reset'));

		// `<Errored>` calls its fallback inside a memo, so the body runs untracked
		// within it. The binding reads the accessor before that, tracked, so a
		// new error runs the body again with its value.
		const catch_jsx = untrack_if_arrow(
			body_to_jsx_child(handler.body.body || [], transform_context),
			transform_context,
		);
		const fallback_fn = b.arrow(
			catch_params,
			handler.param
				? b.block([
						b.let(handler.param, b.call(clone_identifier(error_accessor))),
						b.return(catch_jsx),
					])
				: catch_jsx,
		);

		result = create_jsx_element(
			CONTROL_FLOW_LOCALS.Errored,
			[b.jsx_attribute(b.jsx_id('fallback'), to_jsx_expression_container(fallback_fn))],
			[result],
		);
	}

	return result;
}

/**
 * A name for the `<Errored>` error accessor that no identifier in the catch
 * clause uses, so the accessor neither shadows nor is shadowed by one.
 *
 * @param {AST.CatchClause} handler
 * @returns {string}
 */
function unused_catch_name(handler) {
	/** @type {Set<string>} */
	const names = new Set();
	collect_identifier_names(handler, names);
	let name = '_tsrx_error';
	for (let i = 1; names.has(name); i++) name = `_tsrx_error${i}`;
	return name;
}

/**
 * @param {unknown} node
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_identifier_names(node, names) {
	if (Array.isArray(node)) {
		for (const child of node) collect_identifier_names(child, names);
		return;
	}
	if (!node || typeof node !== 'object') return;
	const record = /** @type {Record<string, unknown>} */ (node);
	if (
		(record.type === 'Identifier' || record.type === 'JSXIdentifier') &&
		typeof record.name === 'string'
	) {
		names.add(record.name);
	}
	for (const key of Object.keys(record)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') continue;
		collect_identifier_names(record[key], names);
	}
}

/**
 * If `child` is already a JSX child node return it; otherwise wrap in
 * a JSXExpressionContainer so it can live inside a JSX element's children list.
 *
 * @param {AST.Expression} child
 * @returns {ESTreeJSX.JSXRenderChild}
 */
function jsx_child_wrap(child) {
	if (child.type === 'JSXElement' || child.type === 'JSXFragment') return child;
	return to_jsx_expression_container(child);
}

/**
 * @param {string} tag_name
 * @param {ESTreeJSX.JSXAttributeNode[]} attributes
 * @param {AST.Node[]} children
 * @returns {AST.TSRXJSXElement}
 */
function create_jsx_element(tag_name, attributes, children) {
	const filtered_children = children.filter(Boolean);
	const self_closing = filtered_children.length === 0;
	return b.jsx_element_fresh(
		b.jsx_opening_element(b.jsx_id(tag_name), attributes, self_closing),
		self_closing ? null : b.jsx_closing_element(b.jsx_id(tag_name)),
		filtered_children,
	);
}

// =====================================================================
// Native function component control-flow splitting
// =====================================================================

/**
 * Solid components run their function body once at setup time, so a plain
 * JavaScript `if (props.visible) return <A />` only observes the initial prop
 * value. Native TSRX functions that are component-shaped need their render
 * control flow lowered back into Solid's JSX control components.
 *
 * The shared factory has already expanded `return <>...</>` into normal JSX
 * returns by the time imports are injected. This pass folds those returns back
 * into render children, then reuses the local `<Show>/<For>/<Switch>/<Errored>`
 * builders.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function rewrite_solid_native_component_control_flow(program, transform_context) {
	// `next()` returns the visited node of the same kind, which zimmerframe's
	// signature widens back to the whole node union.
	const rewritten = walk(/** @type {AST.Node} */ (program), transform_context, {
		FunctionDeclaration(node, { next, path, state }) {
			const inner = /** @type {AST.FunctionDeclaration} */ (next() ?? node);
			rewrite_solid_native_component_function(inner, path.at(-1), state);
			return inner;
		},
		FunctionExpression(node, { next, path, state }) {
			const inner = /** @type {AST.FunctionExpression} */ (next() ?? node);
			rewrite_solid_native_component_function(inner, path.at(-1), state);
			return inner;
		},
		ArrowFunctionExpression(node, { next, path, state }) {
			const inner = /** @type {AST.ArrowFunctionExpression} */ (next() ?? node);
			rewrite_solid_native_component_function(inner, path.at(-1), state);
			return inner;
		},
	});

	program.body = /** @type {AST.Program} */ (rewritten).body;
}

/**
 * @param {SolidFunctionLike} fn
 * @param {AST.Node | undefined} parent
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function rewrite_solid_native_component_function(fn, parent, transform_context) {
	if (!fn?.metadata?.native_tsrx_body || fn.body?.type !== 'BlockStatement') {
		return;
	}

	const name = get_function_like_name(fn, parent);
	if (!name || !/^[A-Z]/.test(name)) {
		return;
	}

	const source_body = fn.body.body || [];
	const lowered = lower_solid_component_statement_list(source_body);
	const effective_body = lowered.changed ? lowered.nodes : null;

	if (effective_body === null) {
		return;
	}

	const saved_bindings = transform_context.available_bindings;
	const body_bindings = collect_param_bindings(fn.params || []);
	for (const node of source_body) {
		collect_statement_bindings(node, body_bindings);
	}
	transform_context.available_bindings = body_bindings;

	try {
		fn.body = lowered_block(
			solid_component_body_nodes_to_function_statements(effective_body, transform_context),
			fn.body,
		);
	} finally {
		transform_context.available_bindings = saved_bindings;
	}
}

/**
 * @param {AST.Node[]} statements
 * @returns {SolidLoweredList}
 */
function lower_solid_component_statement_list(statements) {
	/** @type {AST.Node[]} */
	const nodes = [];
	let changed = false;

	for (let index = 0; index < statements.length; index += 1) {
		const statement = statements[index];
		const return_nodes = return_statement_to_render_nodes(statement);
		if (return_nodes) {
			return { nodes: [...nodes, ...return_nodes], terminal: true, changed: true };
		}

		if (statement?.type === 'ThrowStatement') {
			return { nodes: [...nodes, statement], terminal: true, changed: true };
		}

		const rest = statements.slice(index + 1);
		const lowered = lower_solid_component_control_statement(statement, rest);
		if (lowered) {
			nodes.push(lowered.node);
			changed = true;
			if (lowered.consumesRest || lowered.terminal) {
				return {
					nodes,
					terminal: lowered.terminal,
					changed,
				};
			}
			continue;
		}

		nodes.push(statement);
	}

	return { nodes, terminal: false, changed };
}

/**
 * Detects a `throw` reachable as a plain statement inside this control-flow node
 * — through `if`/`switch`/`try`/block structure but not into nested functions,
 * JSX, or expressions. This is what the lowering treats as a render-affecting
 * terminal, so such control flow stays reactive even when written as plain JS.
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function control_flow_has_render_throw(node) {
	if (!node || typeof node !== 'object') {
		return false;
	}
	switch (node.type) {
		case 'ThrowStatement':
			return true;
		case 'BlockStatement':
			return (node.body || []).some(control_flow_has_render_throw);
		case 'IfStatement':
			return (
				control_flow_has_render_throw(node.consequent) ||
				control_flow_has_render_throw(node.alternate)
			);
		case 'SwitchStatement':
			return (node.cases || []).some((switch_case) =>
				(switch_case.consequent || []).some(control_flow_has_render_throw),
			);
		case 'TryStatement':
			return (
				control_flow_has_render_throw(node.block) ||
				control_flow_has_render_throw(node.handler?.body) ||
				control_flow_has_render_throw(node.finalizer) ||
				control_flow_has_render_throw(node.pending)
			);
		default:
			return false;
	}
}

/**
 * @param {AST.Node} statement
 * @param {AST.Node[]} rest
 * @returns {SolidLoweredStatement | null}
 */
function lower_solid_component_control_statement(statement, rest) {
	// A plain guard that *returns* JSX is ordinary JavaScript and must behave
	// exactly like control flow in a regular `function C() { …; return <jsx> }` —
	// setup-once, not lifted into a reactive `<Show>`. So plain control flow is
	// left untouched. The exceptions, which still lower into Solid's reactive
	// render forms, are:
	//   - `@`-directives (`@if`/`@for`/`@switch`/`@try`), which carry
	//     `statementType` (see `is_template_*_node`); and
	//   - control flow that `throw`s, so a `@try` boundary keeps re-catching when
	//     the throwing condition changes (a setup-once throw could never re-fire).
	if (!is_solid_render_control(statement) && !control_flow_has_render_throw(statement)) {
		return null;
	}

	if (statement?.type === 'IfStatement') {
		return lower_solid_component_if_statement(statement, rest);
	}

	if (statement?.type === 'SwitchStatement') {
		return lower_solid_component_switch_statement(statement, rest);
	}

	if (statement?.type === 'TryStatement') {
		return lower_solid_component_try_statement(statement, rest);
	}

	if (statement?.type === 'ForOfStatement') {
		const body =
			statement.body?.type === 'BlockStatement' ? statement.body.body || [] : [statement.body];
		const lowered_body = lower_solid_component_statement_list(body);
		if (
			!lowered_body.changed &&
			!lowered_body.terminal &&
			!body.some(is_render_expression_statement)
		) {
			return null;
		}
		const next_for = b.for_of(
			statement.left,
			statement.right,
			lowered_block(lowered_body.nodes, statement.body),
			statement.await,
		);
		next_for.index = statement.index;
		next_for.key = statement.key;
		return {
			node: mark_solid_render_control(set_loc(next_for, statement)),
			terminal: false,
		};
	}

	return null;
}

/**
 * @param {AST.IfStatement} node
 * @param {AST.Node[]} rest
 * @returns {SolidLoweredStatement | null}
 */
function lower_solid_component_if_statement(node, rest) {
	const consequent = lower_solid_component_statement_list(get_statement_body(node.consequent));
	const alternate = node.alternate
		? lower_solid_component_statement_list(get_statement_body(node.alternate))
		: null;

	if (!consequent.terminal && !alternate?.terminal && !consequent.changed && !alternate?.changed) {
		return null;
	}

	const rest_result = lower_solid_component_statement_list(rest);

	if (consequent.terminal && alternate?.terminal) {
		return {
			node: mark_solid_render_control(
				set_loc(
					b.if(
						node.test,
						lowered_block(consequent.nodes, node.consequent),
						lowered_block(alternate.nodes, node.alternate),
					),
					node,
				),
			),
			terminal: true,
			consumesRest: true,
		};
	}

	if (consequent.terminal) {
		return {
			node: mark_solid_render_control(
				set_loc(
					b.if(
						node.test,
						lowered_block(consequent.nodes, node.consequent),
						lowered_block(
							[...(alternate?.nodes || []), ...rest_result.nodes],
							node.alternate || node,
						),
					),
					node,
				),
			),
			terminal: rest_result.terminal || rest.length === 0,
			consumesRest: true,
		};
	}

	if (alternate?.terminal) {
		return {
			node: mark_solid_render_control(
				set_loc(
					b.if(
						node.test,
						lowered_block([...consequent.nodes, ...rest_result.nodes], node.consequent),
						lowered_block(alternate.nodes, node.alternate),
					),
					node,
				),
			),
			terminal: rest_result.terminal || rest.length === 0,
			consumesRest: true,
		};
	}

	return {
		node: mark_solid_render_control(
			set_loc(
				b.if(
					node.test,
					lowered_block(consequent.nodes, node.consequent),
					node.alternate ? lowered_block(alternate?.nodes || [], node.alternate) : null,
				),
				node,
			),
		),
		terminal: false,
	};
}

/**
 * @param {AST.SwitchStatement} node
 * @param {AST.Node[]} rest
 * @returns {SolidLoweredStatement | null}
 */
function lower_solid_component_switch_statement(node, rest) {
	let has_default = false;
	let consumes_rest = false;
	let all_cases_terminal = node.cases.length > 0;

	const rest_result = rest.length > 0 ? lower_solid_component_statement_list(rest) : null;
	/** @type {Array<{ switch_case: AST.SwitchCase, lowered: SolidLoweredList }>} */
	const lowered_cases = node.cases.map((switch_case) => {
		if (switch_case.test === null) {
			has_default = true;
		}
		const lowered = lower_solid_component_statement_list(switch_case.consequent || []);
		return { switch_case, lowered };
	});
	let changed =
		!!rest_result?.changed ||
		lowered_cases.some((entry) => entry.lowered.changed || entry.lowered.terminal);

	if (!changed) {
		return null;
	}

	const cases = lowered_cases.map((entry, index) => {
		const { switch_case, lowered } = entry;
		let case_terminal = lowered.terminal;
		const consequent = lowered.terminal ? [...lowered.nodes, b.break] : lowered.nodes;
		let next_consequent = consequent;

		if (!lowered.terminal && rest_result) {
			const merged = merge_switch_rest_into_exiting_case(
				consequent,
				rest_result.nodes,
				index === lowered_cases.length - 1,
			);
			if (merged !== consequent) {
				next_consequent = merged;
				case_terminal = rest_result.terminal;
			}
		}

		all_cases_terminal &&= case_terminal;

		return set_loc(lowered_switch_case(switch_case.test, next_consequent), switch_case);
	});

	if (!has_default && rest_result) {
		cases.push(lowered_switch_case(null, rest_result.nodes));
		has_default = true;
		consumes_rest = true;
		all_cases_terminal &&= rest_result.terminal;
	} else if (rest_result) {
		consumes_rest = true;
	}

	return {
		node: mark_solid_render_control(set_loc(b.switch(node.discriminant, cases), node)),
		terminal: all_cases_terminal && has_default,
		consumesRest: consumes_rest,
	};
}

/**
 * @param {AST.Node[]} case_nodes
 * @param {AST.Node[]} rest_nodes
 * @param {boolean} is_last_case
 * @returns {AST.Node[]}
 */
function merge_switch_rest_into_exiting_case(case_nodes, rest_nodes, is_last_case) {
	const break_index = case_nodes.findIndex((node) => node?.type === 'BreakStatement');
	if (break_index !== -1) {
		return [
			...case_nodes.slice(0, break_index),
			...clone_switch_rest_nodes(rest_nodes),
			...case_nodes.slice(break_index),
		];
	}

	if (is_last_case) {
		return [...case_nodes, ...clone_switch_rest_nodes(rest_nodes), b.break];
	}

	return case_nodes;
}

/**
 * @param {AST.Node[]} nodes
 * @returns {AST.Node[]}
 */
function clone_switch_rest_nodes(nodes) {
	return nodes.map((node) => clone_ast_node(node, false));
}

/**
 * @param {AST.TryStatement} node
 * @param {AST.Node[]} rest
 * @returns {SolidLoweredStatement | null}
 */
function lower_solid_component_try_statement(node, rest) {
	const try_body = lower_solid_component_statement_list(node.block?.body || []);
	const catch_body = node.handler?.body
		? lower_solid_component_statement_list(node.handler.body.body || [])
		: null;
	const pending_body = node.pending
		? lower_solid_component_statement_list(node.pending.body || [])
		: null;

	if (
		!try_body.changed &&
		!try_body.terminal &&
		!catch_body?.changed &&
		!catch_body?.terminal &&
		!pending_body?.changed &&
		!pending_body?.terminal
	) {
		return null;
	}

	const handler =
		node.handler && catch_body
			? b.catch_clause(
					node.handler.param,
					node.handler.resetParam,
					lowered_block(catch_body.nodes, node.handler.body),
					has_location(node.handler) ? node.handler : undefined,
				)
			: node.handler;
	const pending = node.pending ? lowered_block(pending_body?.nodes || [], node.pending) : null;
	const finalizer = node.finalizer;

	return {
		node: mark_solid_render_control(
			set_loc(b.try(lowered_block(try_body.nodes, node.block), handler, finalizer, pending), node),
		),
		terminal: try_body.terminal && (!handler || !!catch_body?.terminal),
	};
}

/**
 * @param {AST.Node[]} body_nodes
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function solid_component_body_nodes_to_function_statements(body_nodes, transform_context) {
	/** @type {AST.Node[]} */
	const statements = [];
	/** @type {ESTreeJSX.JSXRenderChild[]} */
	const render_nodes = [];
	const interleaved = is_interleaved_body(body_nodes);
	let capture_index = 0;

	for (const child of body_nodes) {
		const expression_statement = render_expression_statement_to_node(child);
		if (expression_statement) {
			render_nodes.push(expression_statement);
			continue;
		}

		if (is_solid_render_child(child)) {
			const jsx = to_jsx_child(child, transform_context);
			statements.push(...extract_jsx_setup_declarations(jsx));
			if (interleaved && is_capturable_jsx_child(jsx)) {
				const { declaration, reference } = captureJsxChild(jsx, capture_index++);
				statements.push(declaration);
				render_nodes.push(reference);
			} else {
				render_nodes.push(jsx);
			}
		} else if (is_bare_render_expression(child)) {
			render_nodes.push(to_jsx_expression_container(child, child));
		} else {
			statements.push(child);
		}
	}

	if (render_nodes.length > 0) {
		statements.push(b.return(build_return_expression(render_nodes) || create_null_literal()));
	}

	return statements;
}

/**
 * @param {AST.Node | null | undefined} statement
 * @returns {AST.Expression[] | null}
 */
function return_statement_to_render_nodes(statement) {
	if (!statement || statement.type !== 'ReturnStatement') {
		return null;
	}

	if (!statement.argument || is_nullish_render_return(statement.argument)) {
		return [];
	}

	return [statement.argument];
}

/**
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_nullish_render_return(node) {
	return (
		(node.type === 'Literal' && node.value == null) ||
		(node.type === 'Identifier' && node.name === 'undefined') ||
		(node.type === 'UnaryExpression' && node.operator === 'void')
	);
}

/**
 * @param {AST.Statement | null | undefined} node
 * @returns {AST.Node[]}
 */
function get_statement_body(node) {
	if (!node) return [];
	if (node.type === 'BlockStatement') return node.body || [];
	return [node];
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_render_expression_statement(node) {
	return render_expression_statement_to_node(node) !== null;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {ESTreeJSX.JSXRenderChild | null}
 */
function render_expression_statement_to_node(node) {
	if (node?.type !== 'ExpressionStatement') {
		return null;
	}

	// The pre-passes can leave a lowered JSX child in an expression slot, which
	// estree's `Expression` union has no room for.
	const expression = /** @type {SolidRenderNode} */ (node.expression);
	if (
		expression?.type === 'JSXElement' ||
		expression?.type === 'JSXFragment' ||
		expression?.type === 'JSXExpressionContainer'
	) {
		return expression;
	}

	return null;
}

/**
 * @param {SolidFunctionLike} fn
 * @param {AST.Node | undefined} parent
 * @returns {string | null}
 */
function get_function_like_name(fn, parent) {
	if ('id' in fn && fn.id?.type === 'Identifier') {
		return fn.id.name;
	}

	if (parent?.type === 'VariableDeclarator' && parent.init === fn) {
		return get_static_binding_name(parent.id);
	}

	if (parent?.type === 'Property' && parent.value === fn) {
		return get_static_property_name(parent.key);
	}

	if (parent?.type === 'MethodDefinition' && parent.value === fn) {
		return get_static_property_name(parent.key);
	}

	if (parent?.type === 'AssignmentExpression' && parent.right === fn) {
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
 * Inject `import { Show as __Show, For as __For, … } from 'solid-js'`
 * specifiers for whichever control-flow primitives the transform emitted (see
 * {@link CONTROL_FLOW_LOCALS}).
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 */
function inject_solid_imports(program, transform_context) {
	rewrite_solid_native_component_control_flow(program, transform_context);
	const ref_prop_source = transform_context.platform.imports.refProp;

	if (transform_context.needs_normalize_spread_props && ref_prop_source) {
		insert_after_directives(program, [
			b.import_declaration(
				[b.import_specifier('normalize_spread_props', NORMALIZE_SPREAD_PROPS_INTERNAL_NAME)],
				ref_prop_source,
			),
		]);
	}

	if (transform_context.needs_spread_ref_bags && ref_prop_source) {
		insert_after_directives(program, [
			b.import_declaration(
				[b.import_specifier('spread_ref_bags', SPREAD_REF_BAGS_INTERNAL_NAME)],
				ref_prop_source,
			),
		]);
	}

	if (transform_context.needs_normalize_spread_props_for_ref_attr && ref_prop_source) {
		insert_after_directives(program, [
			b.import_declaration(
				[
					b.import_specifier(
						'normalize_spread_props_for_ref_attr',
						NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
					),
				],
				ref_prop_source,
			),
		]);
	}

	if (transform_context.needs_merge_spread_class && ref_prop_source) {
		insert_after_directives(program, [
			b.import_declaration(
				[b.import_specifier('merge_spread_class', MERGE_SPREAD_CLASS_INTERNAL_NAME)],
				ref_prop_source,
			),
		]);
	}

	if (transform_context.needs_join_scope_class && ref_prop_source) {
		insert_after_directives(program, [
			b.import_declaration(
				[b.import_specifier('join_scope_class', JOIN_SCOPE_CLASS_INTERNAL_NAME)],
				ref_prop_source,
			),
		]);
	}

	const iterable_source = transform_context.platform.imports.forOfIterableHelper;
	if (
		(transform_context.needs_for_items || transform_context.needs_for_keyed_rows) &&
		iterable_source
	) {
		const specifiers = [];
		if (transform_context.needs_for_items) {
			specifiers.push(b.import_specifier('for_items', FOR_ITEMS_INTERNAL_NAME));
		}
		if (transform_context.needs_for_keyed_rows) {
			specifiers.push(b.import_specifier('for_keyed_rows', FOR_KEYED_ROWS_INTERNAL_NAME));
		}
		insert_after_directives(program, [b.import_declaration(specifiers, iterable_source)]);
	}

	/** @type {Array<keyof typeof CONTROL_FLOW_LOCALS>} */
	const needed = [];
	if (transform_context.needs_show) needed.push('Show');
	if (transform_context.needs_for) needed.push('For');
	if (transform_context.needs_switch) needed.push('Switch');
	if (transform_context.needs_match) needed.push('Match');
	if (transform_context.needs_errored) needed.push('Errored');
	if (transform_context.needs_loading) needed.push('Loading');

	/** @type {Array<[string, string]>} */
	const specifiers = needed.map((name) => [name, CONTROL_FLOW_LOCALS[name]]);
	// One import serves both a `@switch` discriminant and a destructured
	// `@for` row's bindings.
	if (transform_context.needs_switch_memo || transform_context.needs_for_memo) {
		specifiers.push(['createMemo', CREATE_MEMO_INTERNAL_NAME]);
	}
	if (transform_context.needs_untrack) {
		specifiers.push(['untrack', UNTRACK_INTERNAL_NAME]);
	}

	if (specifiers.length === 0) return;

	insert_after_directives(program, [b.imports(specifiers, 'solid-js')]);
}

// =====================================================================
// Element → JSX (with Solid-specific attribute handling)
// =====================================================================

/**
 * @param {AST.TSRXJSXElement} node - walker-transformed JSX element whose children have
 *   already had nested template rewrites applied.
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function to_jsx_element(node, transform_context) {
	if (node.type === 'JSXElement' && !node.metadata?.native_tsrx) return node;

	const walked_children = node.children || [];

	if (!node.openingElement?.name) {
		return tsrx_node_to_jsx_expression(node, transform_context, true);
	}

	const source_name = /** @type {ESTreeJSX.JSXOpeningElement['name']} */ (node.openingElement.name);
	const name = clone_jsx_name(source_name, source_name);
	const is_composite = is_component_like_element(node);
	const attributes = transform_element_attributes(
		node.openingElement.attributes || [],
		is_composite,
		transform_context,
		node,
	);

	// A raw-text `<script>` body is `node.content`, printed in the form Solid
	// renders exactly. The type-only editor TSX leaves it out: the embedded TS
	// document built from `scriptMappings` covers it there.
	const script_body = transform_context.typeOnly
		? null
		: create_script_body(node, transform_context.platform.jsx.scriptBody);
	if (script_body) attributes.push(...script_body.attributes);
	const selfClosing = script_body ? script_body.selfClosing : !!node.openingElement.selfClosing;
	const children = script_body
		? script_body.children
		: create_element_children(walked_children, transform_context);

	const openingElement = set_loc(
		b.jsx_opening_element(name, attributes, selfClosing, node.openingElement?.typeArguments),
		node.openingElement || node,
	);
	if (node.openingElement?.innerComments) {
		openingElement.innerComments = node.openingElement.innerComments;
	}

	let closingElement = selfClosing
		? null
		: set_loc(
				b.jsx_closing_element(
					// Clone from the actual closing name when there is one: a dynamic
					// tag's closing expression (`</{Tag}>`) has its own source positions,
					// which editor mappings need. See the identical fix in core.
					clone_jsx_name(
						node.closingElement?.name ?? name,
						node.closingElement?.name || node.closingElement || node,
					),
				),
				node.closingElement || node,
			);
	if (closingElement && !node.closingElement && transform_context.typeOnly && node.unclosed) {
		closingElement = recovered_closing_element(source_name);
	}

	const element = b.jsx_element_fresh(openingElement, closingElement, children);
	// Keep lowered dynamic tags recognizable to scoped-CSS passes and the
	// static-hoist veto after the rebuild.
	if (node.metadata?.dynamicElement === true) {
		element.metadata.dynamicElement = true;
	}

	return set_loc(element, node);
}

/**
 * The closing tag the type-only output adds to a tag recovered as unclosed,
 * with no mapping, as core's `to_jsx_element` adds it (#978): the editor shows
 * the parser's TSRX1001 and nothing on the added tag.
 *
 * @param {ESTreeJSX.JSXOpeningElement['name']} name
 * @returns {ESTreeJSX.TSRXJSXClosingElement}
 */
function recovered_closing_element(name) {
	const closing = b.jsx_closing_element(clone_ast_node(name, false));
	// The closing-tag mappings around it leave it out (`segments.js`).
	closing.metadata.recovered = true;
	return closing;
}

/**
 * @param {AST.Node[]} children
 * @param {TransformContext} transform_context
 * @returns {AST.Node[]}
 */
function create_element_children(children, transform_context) {
	const visible_children = children;
	if (visible_children.length === 0) return [];

	// If any child is a plain statement (VariableDeclaration, ExpressionStatement,
	// DebuggerStatement, etc.) interleaved with JSX, we can't emit it as a JSX
	// child directly — Solid's JSX runtime would treat the node as an opaque
	// value and the source code would print as literal text. Wrap the whole
	// children list in an IIFE so the statements execute during render and
	// their locals scope to the block, matching the authored intent of
	// mid-template locals.
	const has_non_jsx_child = visible_children.some(
		(child) => child && !is_solid_render_child(child),
	);
	if (has_non_jsx_child) {
		const body_jsx = body_to_jsx_child(visible_children, transform_context);
		return [jsx_child_wrap(iife_if_arrow(body_jsx))];
	}

	return wrap_edge_whitespace(
		/** @type {ESTreeJSX.JSXTransformChild[]} */ (
			visible_children.map((child) => to_jsx_child(child, transform_context)).filter(Boolean)
		),
		true,
		transform_context.platform.jsx.textReading,
	);
}

/**
 * Transform a list of parser-native JSX attributes. The list is run through
 * {@link mergeDuplicateRefs} so compiler-synthesized host-spread refs can
 * compose with an explicit `ref={...}`.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} raw_attrs
 * @param {boolean} is_composite
 * @param {TransformContext} transform_context
 * @param {AST.TSRXJSXElement} element
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function transform_element_attributes(raw_attrs, is_composite, transform_context, element) {
	validateAtMostOneRefAttribute(raw_attrs, transform_context);
	// Core's JSXOpeningElement visitor has already lowered the host ref/spread
	// of an element in plain-JS expression position; lowering it again nests a
	// second spread binding and ref array around the first.
	const already_lowered = element?.openingElement?.metadata?.host_ref_spread_lowered === true;
	return mergeDuplicateRefs(
		already_lowered
			? raw_attrs
			: normalize_solid_host_ref_spreads(raw_attrs, !is_composite, transform_context),
		transform_context,
	);
}

/**
 * @param {ESTreeJSX.JSXAttributeNode[]} attrs
 * @param {boolean} is_host
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function normalize_solid_host_ref_spreads(attrs, is_host, transform_context) {
	if (!is_host) return attrs;

	// Solid's `spread()` applies a lone spread's `ref` beside the element's own
	// `ref`, which keeps its native meaning (`ref={el}` assigns `el`). Of several
	// spreads' refs its prop merge keeps only the last, so those go through one
	// `spread_ref_bags` group; the type-only print merges them into the
	// element's `ref` array instead.
	const needs_synthetic_spread_ref =
		attrs.some(is_solid_jsx_ref_attribute) &&
		attrs.filter((attr) => attr?.type === 'JSXSpreadAttribute').length > 1;
	if (needs_synthetic_spread_ref && !transform_context.typeOnly) {
		return lower_spread_ref_bags(
			attrs,
			create_generated_identifier(create_solid_spread_props_name(transform_context)),
			transform_context,
		);
	}

	return attrs.flatMap(
		/**
		 * @param {ESTreeJSX.JSXAttributeNode} attr
		 * @returns {ESTreeJSX.JSXAttributeNode[]}
		 */
		(attr) => {
			if (!attr || attr.type !== 'JSXSpreadAttribute') {
				return [attr];
			}

			// Like core's lowering, a bag whose `ref` the element reads goes through
			// the ref-attr normalizer, whose result types that `ref`.
			if (needs_synthetic_spread_ref) {
				transform_context.needs_normalize_spread_props_for_ref_attr = true;
			} else {
				transform_context.needs_normalize_spread_props = true;
			}
			const normalized = b.call(
				needs_synthetic_spread_ref
					? NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME
					: NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
				attr.argument,
			);

			if (needs_synthetic_spread_ref) {
				const normalized_id = create_generated_identifier(
					create_solid_spread_props_name(transform_context),
				);
				/** @type {ESTreeJSX.JSXSpreadAttribute} */
				const spread = {
					...attr,
					argument: clone_identifier(normalized_id),
				};
				const loc_info = has_location(attr) ? attr : undefined;
				// A spread bag may be nullish (`{...props.optional}`) and spread to
				// nothing, as in native JSX, so its ref is read without throwing.
				// In the editor output the read carries the spread's location, so
				// TypeScript's error on it (a ref that doesn't fit the element) maps to
				// the spread (#1636). A build keeps its source map as it was.
				const spread_ref_read = b.maybe_member(
					clone_identifier(normalized_id),
					'ref',
					transform_context.typeOnly ? loc_info : undefined,
				);
				if (transform_context.typeOnly && loc_info) {
					spread_ref_read.expression.metadata.spread_ref_read = true;
				}
				const ref_attr = b.jsx_attribute(
					b.jsx_id('ref'),
					b.jsx_expression_container(spread_ref_read, loc_info),
					false,
					loc_info,
				);
				ref_attr.metadata = { ...ref_attr.metadata, synthetic_ref: true };
				add_jsx_setup_declaration(spread, b.let(clone_identifier(normalized_id), normalized));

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
}

/**
 * @param {TransformContext} transform_context
 * @returns {string}
 */
function create_solid_spread_props_name(transform_context) {
	/** @type {string} */
	let name;
	do {
		if (transform_context.helper_state) {
			transform_context.helper_state.next_id += 1;
			name = `${transform_context.helper_state.base_name}__spread_props${transform_context.helper_state.next_id}`;
		} else {
			transform_context.local_statement_component_index += 1;
			name = `_tsrx_spread_props_${transform_context.local_statement_component_index}`;
		}
		// A name the author wrote anywhere could be shadowed or redeclared
	} while (source_mentions_identifier(transform_context.source, name));
	return name;
}

/**
 * @param {ESTreeJSX.JSXAttributeNode | null | undefined} attr
 * @returns {attr is ESTreeJSX.JSXRefAttribute}
 */
function is_solid_jsx_ref_attribute(attr) {
	return !!(
		attr &&
		attr.type === 'JSXAttribute' &&
		attr.name?.type === 'JSXIdentifier' &&
		attr.name.name === 'ref' &&
		attr.value?.type === 'JSXExpressionContainer' &&
		attr.value.expression &&
		attr.value.expression.type !== 'JSXEmptyExpression'
	);
}

// =====================================================================
// Text, expression, and helper utilities
// =====================================================================

/**
 * @param {AST.Expression} expression
 * @param {AST.Node | AST.NodeWithLocation | null | undefined} [source_node]
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function to_jsx_expression_container(expression, source_node = expression) {
	return set_loc(b.jsx_expression_container(expression), source_node);
}

/**
 * `b.block` for a statement list that is still mid-lowering — see
 * {@link SolidLoweredList}. The list is narrowed back to real statements by
 * {@link solid_component_body_nodes_to_function_statements} (component bodies)
 * or {@link body_to_jsx_child} (branch bodies) before it reaches the printer.
 *
 * @param {AST.Node[]} nodes
 * @param {AST.Node | null | undefined} [loc_info]
 * @returns {AST.BlockStatement}
 */
function lowered_block(nodes, loc_info) {
	return b.block(
		/** @type {AST.Statement[]} */ (nodes),
		has_location(loc_info) ? loc_info : undefined,
	);
}

/**
 * `b.switch_case` for a case body that is still mid-lowering. See
 * {@link lowered_block}.
 *
 * @param {AST.Expression | null | undefined} test
 * @param {AST.Node[]} consequent
 * @returns {AST.SwitchCase}
 */
function lowered_switch_case(test, consequent) {
	return b.switch_case(test ?? null, /** @type {AST.Statement[]} */ (consequent));
}
