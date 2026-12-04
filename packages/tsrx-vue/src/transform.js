/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { Binding, JsxHelperComponent, JsxPlatform, JsxTransformContext as TransformContext, JsxTransformOptions, JsxTransformResult, ScopeInterface } from '@tsrx/core/types' */
/** @typedef {{ scope: ScopeInterface, scopes: Map<AST.Node, ScopeInterface> }} OwnerAnalysis */

import { walk } from 'zimmerframe';
import is_reference from 'is-reference';
import { find_deferred_template_awaits, find_deferred_template_yields } from './template-yield.js';
import {
	builders as b,
	addJsxSetupDeclaration,
	clone_ast_node,
	clone_identifier,
	createHookSafeHelper,
	create_generated_identifier,
	createJsxTransform,
	destructure_for_of_item,
	ERROR_BOUNDARY_INTERNAL_NAME,
	error,
	findFirstTopLevelAwait,
	FRAGMENT_INTERNAL_NAME,
	forOfPatternReadsIndex as for_of_pattern_reads_index,
	has_location,
	IDENTIFIER_OBFUSCATION_PREFIX,
	ifStatementToJsxChild,
	insertAfterDirectives,
	is_component_like_element,
	isFunctionNode,
	JOIN_SCOPE_CLASS_INTERNAL_NAME,
	MAP_ITERABLE_ASYNC_INTERNAL_NAME,
	MAP_ITERABLE_INTERNAL_NAME,
	MERGE_REFS_INTERNAL_NAME,
	NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
	NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
	setLocation,
	SUSPENSE_INTERNAL_NAME,
	switchStatementToJsxChild,
	TSRX_ERRORS,
} from '@tsrx/core';

/** The local name of Vue's `computed` in a keyed slot that destructures its item. */
const VUE_COMPUTED_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'vapor_computed';
/** The `computed` such a slot destructures its item in, numbered per slot. */
const VAPOR_BINDINGS_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'vapor_bindings';
/**
 * How many slots each compile has given a bindings `computed`, so each slot's
 * has its own name and a nested slot's can't capture the outer slot's names.
 * @type {WeakMap<TransformContext, number>}
 */
const vapor_bindings_counts = new WeakMap();

/**
 * Local name for the `VaporFor` the transform imports for `@for`, so an
 * authored binding named `VaporFor` neither collides with the import nor
 * replaces the loop. `defineVaporComponent` keeps its public name:
 * vue-jsx-vapor finds components by that callee name for its macros, HMR,
 * SSR and interop output.
 */
const VAPOR_FOR_INTERNAL_NAME = '__VaporFor';

/**
 * Local name for the runtime helper that hands `VaporFor` the source's items.
 * It has the reserved prefix, so no authored name, such as an outer loop's item
 * that a keyed row reads through `.value`, can take it.
 */
const FOR_ITEMS_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'for_items';
/** The `computed` that walks the source of a `VaporFor` loop with `@empty`. */
const VAPOR_ITEMS_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'vapor_items';
/**
 * The `computed` that picks the case of a lowered `@switch` (a row, or a host
 * element's child), numbered per compile.
 */
const SWITCH_CASE_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'case';
/** What a lowered `@switch`'s `computed` caught. */
const SWITCH_ERROR_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'error';
/** The value a lowered `@switch`'s `computed` held before it runs again. */
const SWITCH_PREVIOUS_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'previous';
/**
 * How many `@switch`es each compile has lowered, so a nested one's
 * `computed` can't capture an outer one's name.
 * @type {WeakMap<TransformContext, number>}
 */
const switch_counts = new WeakMap();
/**
 * The local name of the runtime's `instance_computed`, the `computed` a
 * lowered `@switch` runs in.
 */
const INSTANCE_COMPUTED_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'instance_computed';
/**
 * The compiles that lowered a `@switch`, which import `instance_computed`.
 * @type {WeakSet<TransformContext>}
 */
const instance_computed_contexts = new WeakSet();
/**
 * The metadata flag on a `@switch`'s shared lowering, which survives the
 * clones a `VaporFor` row goes through.
 */
const VAPOR_SWITCH_METADATA = 'vapor_switch';
/** The metadata flag on an `@if`'s shared lowering. */
const VAPOR_IF_METADATA = 'vapor_if';
/** The most cases a lowered `@switch` turns into a chain of `createIf`s. */
const MAX_SWITCH_ROW_CASES = 64;

const DEFINE_VAPOR_COMPONENT = 'defineVaporComponent';

/** The local name of the runtime's `element_tag`, a dynamic tag's alias. */
const ELEMENT_TAG_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'element_tag';

/**
 * @typedef {JsxPlatform & {
 *   imports: { instanceComputed: string, scope: string },
 *   directRuntimeImports: { instanceComputed: string, scope: string },
 * }} VuePlatform
 */

/**
 * Minimal Vue platform descriptor consumed by `createJsxTransform`.
 *
 * Vue largely reuses the shared JSX lowering while wrapping compiled
 * components in `defineVaporComponent(...)` and handling its extra imports.
 * Async component bodies still stay explicitly unsupported.
 *
 * `instanceComputed` is Vue's own import key: the module of the runtime's
 * `instance_computed`, kept apart from the boundary runtime so an app with a
 * lowered `@switch` and no `@try` doesn't bundle that. `scope` is too: the
 * module of `TsrxScope`, `TsrxFragmentScope` and `scope_content`, apart from
 * the boundary runtime for the same reason.
 *
 * @type {VuePlatform}
 */
const vue_platform = {
	name: 'Vue',
	imports: {
		suspense: 'vue',
		dynamic: '@tsrx/vue/dynamic',
		// Production output aliases dynamic tags to a scoped component const
		// inside an expression-child IIFE — vue-jsx-vapor's own render block
		// keeps the tag reactive; the type-only transform keeps the `Dynamic`
		// component shape. The alias is the runtime's `element_tag(expr)`,
		// which keeps a string naming an element from resolving to the
		// component that renders it.
		dynamicFactory: {
			renderBlock: true,
			name: 'element_tag',
			source: '@tsrx/vue/element-tag',
			local: ELEMENT_TAG_INTERNAL_NAME,
		},
		errorBoundary: '@tsrx/vue/error-boundary',
		instanceComputed: '@tsrx/vue/instance-computed',
		scope: '@tsrx/vue/scope',
		mergeRefs: '@tsrx/vue/ref',
		refProp: '@tsrx/vue/ref',
		forOfIterableHelper: '@tsrx/vue/runtime/iterable',
	},
	directRuntimeImports: {
		dynamicFactory: {
			renderBlock: true,
			name: 'element_tag',
			source: '@tsrx/vue-runtime/element-tag',
			local: ELEMENT_TAG_INTERNAL_NAME,
		},
		errorBoundary: '@tsrx/vue-runtime/error-boundary',
		instanceComputed: '@tsrx/vue-runtime/instance-computed',
		scope: '@tsrx/vue-runtime/scope',
		mergeRefs: '@tsrx/vue-runtime/ref',
		refProp: '@tsrx/vue-runtime/ref',
		forOfIterableHelper: '@tsrx/vue-runtime/iterable',
	},
	jsx: {
		rewriteClassAttr: false,
		// `class` also takes an object or a list.
		classValue: 'list',
		// A static `className` renders as a `classname` attribute.
		rewriteClassNameAttr: true,
		multiRefStrategy: 'merge-refs',
		hostSpreadRefStrategy: 'explicit-ref-attr',
		// vue-jsx-vapor evaluates a spread inside the element's render effect and
		// sets its template ref after the props, so a bag bound in place is read
		// again when its expression changes and is assigned before its `ref`.
		hostSpreadRefBinding: 'in-place',
		refAfterProps: true,
		// vue-jsx-vapor escapes a string child into its HTML template, where a
		// `<script>` element's text isn't decoded, and writes a string
		// `innerHTML` there as an attribute. `v-html` sets the body as written
		// when the element is created, and the server renders it as written.
		scriptBody: 'v-html',
		// vue-jsx-vapor decodes JSX text as HTML and keeps its lines.
		textReading: { lines: 'keep', html: true },
	},
	validation: {
		requireUseServerForAwait: true,
		scanUseServerDirectiveForAwaitWithCustomValidator: false,
	},
	hooks: {
		initialState: () => ({
			needs_define_vapor_component: false,
			needs_vapor_for: false,
			needs_use_slots: false,
			needs_pending_body: false,
			needs_scope: false,
			needs_fragment_scope: false,
		}),
		wrapHelperComponent(helper_fn, helper_id, ctx, source_node) {
			ctx.needs_define_vapor_component = true;
			const declaration = wrap_helper_component(helper_fn, helper_id, source_node);
			if (creating_catch_helpers.has(ctx)) register_catch_helper(declaration, ctx);
			return declaration;
		},
		canHoistStaticNode() {
			// Vapor JSX evaluates to a DOM node, so a module-level static would be
			// one node that every use moves into place. vue-jsx-vapor already
			// hoists the parsed template and clones it per evaluation.
			return false;
		},
		preprocessElementAttributes(attrs, ctx) {
			return preprocess_ref_attributes(attrs, ctx);
		},
		transformElementAttributes(attrs, ctx, element) {
			if (!ctx.typeOnly || is_component_like_element(element)) {
				return attrs;
			}
			return attrs.map(mark_type_only_host_ref_attribute);
		},
		renderForOf: (node, loop_params, body_statements, ctx, get_empty_statements) =>
			render_for_of_as_vapor_for(node, loop_params, body_statements, ctx, get_empty_statements),
		controlFlow: {
			ifStatement: render_if_statement,
			switchStatement: render_switch_statement,
		},
		createPendingBoundary(try_content, fallback_content, ctx, node) {
			return create_vapor_pending_boundary(try_content, fallback_content, ctx, node);
		},
		createErrorFallbackComponent(catch_body_nodes, catch_params, ctx, node) {
			// Only the runtime `@pending` boundary renders the component (see
			// `createErrorBoundary`); anything else would be dead module code.
			if (ctx.typeOnly || !node.pending) return null;
			return create_module_scoped_error_fallback_component(
				catch_body_nodes,
				catch_params,
				ctx,
				node,
			);
		},
		createErrorBoundary(try_content, raw_try_content, fallback_fn, ctx, node, info) {
			if (!node.pending) {
				return null;
			}
			const fallback_content = try_content.metadata?.vapor_pending_fallback;
			if (!fallback_content) {
				return create_vapor_error_boundary(try_content, fallback_fn);
			}
			const fallback_component = info?.fallbackComponent ?? null;
			const default_slot = ctx.typeOnly
				? b.arrow([], jsx_child_to_expression(raw_try_content))
				: create_error_boundary_slot(raw_try_content, fallback_fn, node);
			const suspense = create_vapor_pending_boundary_from_default_slot(
				default_slot,
				fallback_content,
				ctx,
			);
			const boundary = create_vapor_error_boundary(suspense, fallback_fn);
			for (const statement of fallback_component?.setup_statements ?? []) {
				addJsxSetupDeclaration(boundary, statement);
			}
			return boundary;
		},
		createErrorBoundaryContent(try_content) {
			return b.arrow([], jsx_child_to_expression(try_content));
		},
		transformElementChildren(node, walked_children, raw_children, attributes, ctx) {
			return rewrite_host_text_children(node, walked_children, raw_children, attributes);
		},
		findDeferredTemplateYields: find_deferred_template_yields,
		findDeferredTemplateAwaits: find_deferred_template_awaits,
		validateComponentAwait(await_expression, _component, ctx) {
			error(
				TSRX_ERRORS.TARGET_COMPONENT_AWAIT_UNSUPPORTED(ctx.platform.name),
				ctx?.filename ?? null,
				await_expression,
				ctx?.errors,
				ctx?.comments,
			);
		},
		injectImports(program, ctx) {
			if (!ctx.typeOnly) {
				render_element_ifs_as_directives(program, ctx);
				place_boundaries_as_children(program);
			}
			wrap_native_function_components(program, ctx);
			if (!ctx.typeOnly) {
				read_catch_helper_children(program, ctx);
				render_element_switches_as_directives(program, ctx);
				mark_fragment_boundaries(program, ctx);
				resolve_scope_directives(program, ctx);
			}
			inject_vue_imports(program, ctx);
		},
	},
};

const transform_jsx = createJsxTransform(vue_platform);

/**
 * `createJsxTransform`'s transform for Vue. `analysis` is the scope analysis
 * `analyzeTsrx` made of `ast`, which the owner-call guard (`reads_owner`)
 * resolves names through; without it, names decide, as an auto-import's do.
 *
 * @param {AST.Program} ast
 * @param {string} source
 * @param {string} [filename]
 * @param {JsxTransformOptions} [options]
 * @param {OwnerAnalysis} [analysis]
 * @returns {JsxTransformResult}
 */
export function transform(ast, source, filename, options, analysis) {
	const outer = owner_resolver;
	owner_resolver = analysis ? { analysis } : null;
	try {
		return transform_jsx(ast, source, filename, options);
	} finally {
		owner_resolver = outer;
	}
}

/** Local name for the `TsrxPendingBody` that renders a `@pending` body. */
const PENDING_BODY_INTERNAL_NAME = '__TsrxPendingBody';

/**
 * Local name for the `TsrxFragmentErrorBoundary` a `@try` whose body is a
 * fragment renders (`mark_fragment_boundaries`).
 */
const FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME = '__TsrxFragmentErrorBoundary';

/**
 * The compiles that render a `TsrxFragmentErrorBoundary`, and whether one
 * still renders a `TsrxErrorBoundary`.
 *
 * @type {WeakMap<TransformContext, { plain: boolean }>}
 */
const fragment_boundary_contexts = new WeakMap();

/** Local name for the `TsrxScope` a branch with setup statements renders in. */
const SCOPE_INTERNAL_NAME = '__TsrxScope';
/** Local name for the `TsrxFragmentScope` a dynamic tag's branch renders in. */
const FRAGMENT_SCOPE_INTERNAL_NAME = '__TsrxFragmentScope';
/** Local name for the `scope_content` that wraps a scope's `content`. */
const SCOPE_CONTENT_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'scope_content';
/** Local name for the runtime's `scope_owner`. */
const SCOPE_OWNER_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'scope_owner';
/** Local name for the runtime's `owner_directive`. */
const OWNER_DIRECTIVE_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'owner_directive';
/** The instance a function's scopes resolve their directives with. */
const OWNER_INTERNAL_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'owner';

/**
 * @param {ESTreeJSX.JSXRenderNode} try_content
 * @param {ESTreeJSX.JSXRenderNode} fallback_content
 * @param {TransformContext} ctx
 * @param {AST.TryStatement} [node]
 * @returns {AST.TSRXJSXElement}
 */
function create_vapor_pending_boundary(try_content, fallback_content, ctx, node) {
	const body = jsx_child_to_expression(try_content);
	// With `@catch`, the default slot renders the body through a boundary
	// instead (`createErrorBoundary`), which replaces this slot.
	return create_vapor_pending_boundary_from_default_slot(
		b.arrow([], ctx.typeOnly || node?.handler ? body : with_reactive_choice(body, ctx)),
		fallback_content,
		ctx,
	);
}

/**
 * The body of a `@try` with `@pending` and no `@catch`, with the output of a
 * body that is one `@if` or `@switch` made to follow what it reads.
 * `Suspense` calls its `default` slot once, so the shared lowering, a ternary
 * or the IIFE of a `switch` that the body returns, would keep the branch or
 * case it picked first. Instead the body returns a fragment of the branches
 * or cases as `v-if` / `v-else-if` / `v-else` elements, as a host element's
 * child choice renders (`render_element_ifs_as_directives`,
 * `switch_directive_elements`): vue-jsx-vapor makes them `createIf`s, which
 * switch when the choice does, keep the branch mounted while it stays chosen,
 * and hydrate the branch the server rendered, or its `<!---->`. A branch or
 * case with setup statements renders through `TsrxScope`, so they run once
 * each time it mounts. The `computed` of a `@switch` is declared in the body,
 * after its statements, and lives as long as one render of it.
 *
 * A two-way `@if` with a branch that is a fragment (`<>`) is a fragment
 * around the ternary, one `createIf` that hydrates either branch, when the
 * other branch is a fragment too or an element that could take a directive.
 * Anything else keeps the shared lowering, as before: a chain of `@else if`
 * or a `@switch` with such a branch or case (the server renders a later one
 * in a fragment that the inner `createIf` doesn't hydrate), a branch that may
 * render nothing beside one that isn't an element (the client's empty branch
 * doesn't hydrate the server's `<!---->`), an element with a `v-` directive
 * of its own, a
 * `<template>` or Vue's `<Fragment>` (`is_fragment_component`), a branch that
 * calls an owner function, and a loop. With `@catch` the body renders
 * through a boundary instead.
 *
 * @param {AST.Expression} expression
 * @param {TransformContext} ctx
 * @returns {AST.Expression}
 */
function with_reactive_choice(expression, ctx) {
	// The shared lowering's `(() => { …statements; return output; })()`.
	if (
		expression.type === 'CallExpression' &&
		expression.arguments.length === 0 &&
		expression.callee.type === 'ArrowFunctionExpression' &&
		!expression.callee.async &&
		expression.callee.body.type === 'BlockStatement'
	) {
		const callee = expression.callee;
		const body = /** @type {AST.BlockStatement} */ (callee.body);
		const last = body.body.at(-1);
		if (last?.type !== 'ReturnStatement' || !last.argument) return expression;
		/** @type {AST.Statement[]} */
		const declarations = [];
		const argument = reactive_choice(last.argument, declarations, ctx);
		if (argument === last.argument) return expression;
		return {
			...expression,
			callee: {
				...callee,
				body: {
					...body,
					body: [...body.body.slice(0, -1), ...declarations, { ...last, argument }],
				},
			},
		};
	}
	/** @type {AST.Statement[]} */
	const declarations = [];
	const output = reactive_choice(expression, declarations, ctx);
	return declarations.length
		? b.call(b.arrow([], b.block([...declarations, b.return(output)])))
		: output;
}

/**
 * `node`, the output of a `@try` body (`with_reactive_choice`), as a fragment
 * that follows the choice it makes, pushing the `computed` of a `@switch` to
 * `declarations`; `node` itself when it isn't a choice that can.
 *
 * @param {AST.Expression} node
 * @param {AST.Statement[]} declarations
 * @param {TransformContext} ctx
 * @returns {AST.Expression}
 */
function reactive_choice(node, declarations, ctx) {
	if (is_lowered_switch(node)) {
		const statement = lowered_switch_statement(node);
		if (
			statement.cases.some((switch_case) => {
				const output = switch_case.consequent[0];
				return is_fragment_component(
					output.type === 'ReturnStatement' ? output.argument : returned_output(output),
				);
			})
		) {
			return node;
		}
		const elements = switch_directive_elements(node, declarations, ctx);
		return elements
			? /** @type {AST.Expression} */ (/** @type {unknown} */ (b.jsx_fragment(elements)))
			: node;
	}
	if (
		node.type !== 'ConditionalExpression' ||
		!(
			/** @type {Record<string, unknown> | undefined} */ (/** @type {unknown} */ (node.metadata))?.[
				VAPOR_IF_METADATA
			]
		)
	) {
		return node;
	}
	// `node` is a choice, and stays one.
	const unwrapped = /** @type {AST.ConditionalExpression} */ (unwrap_single_element_branches(node));
	if (has_fragment_component_branch(unwrapped)) return node;
	const needs_scope = ctx.needs_scope;
	const needs_fragment_scope = ctx.needs_fragment_scope;
	const scoped = scope_statement_branches(unwrapped, ctx);
	const branches = if_directive_branches(scoped, true);
	if (branches) {
		const children = branches.branches.map((branch, index) =>
			with_directive(branch.element, index ? 'v-else-if' : 'v-if', branch.test),
		);
		if (branches.else) children.push(with_directive(branches.else, 'v-else'));
		return /** @type {AST.Expression} */ (/** @type {unknown} */ (b.jsx_fragment(children)));
	}
	if (
		scoped.type === 'ConditionalExpression' &&
		[scoped.consequent, scoped.alternate].every(
			(branch) => branch.type === 'JSXFragment' || takes_directive(branch, true),
		)
	) {
		return /** @type {AST.Expression} */ (
			/** @type {unknown} */ (b.jsx_fragment([to_jsx_expression_container(scoped)]))
		);
	}
	// The scopes made for the branches go unused.
	ctx.needs_scope = needs_scope;
	ctx.needs_fragment_scope = needs_fragment_scope;
	return node;
}

/**
 * Whether `node` is a `<Fragment>` (or `<Vue.Fragment>`) element, which
 * vue-jsx-vapor renders as its children, flattened into the branch on the
 * client but in a fragment of their own on the server, which the client's
 * branch doesn't hydrate: a choice with one keeps the shared lowering.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function is_fragment_component(node) {
	if (node?.type !== 'JSXElement') return false;
	const name = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (node)).openingElement
		.name;
	return (
		(name.type === 'JSXIdentifier' && name.name === 'Fragment') ||
		(name.type === 'JSXMemberExpression' && name.property.name === 'Fragment')
	);
}

/**
 * The choice `node` with each branch that is a fragment around one element
 * (`<><b /></>`) replaced by that element. vue-jsx-vapor's client build
 * renders such a fragment as the element, while its server build keeps the
 * fragment's `<!--[-->` range, which the client's branch then doesn't
 * hydrate.
 *
 * @param {AST.Expression} node
 * @returns {AST.Expression}
 */
function unwrap_single_element_branches(node) {
	if (node.type === 'ConditionalExpression') {
		const consequent = unwrap_single_element_branches(node.consequent);
		const alternate = unwrap_single_element_branches(node.alternate);
		return consequent === node.consequent && alternate === node.alternate
			? node
			: { ...node, consequent, alternate };
	}
	if (/** @type {AST.Node} */ (node).type !== 'JSXFragment') return node;
	const children = /** @type {ESTreeJSX.JSXFragment} */ (
		/** @type {unknown} */ (node)
	).children.filter((child) => !(child.type === 'JSXText' && !child.value.trim()));
	return children.length === 1 && children[0].type === 'JSXElement'
		? /** @type {AST.Expression} */ (/** @type {unknown} */ (children[0]))
		: node;
}

/**
 * Whether a branch of the choice `node` renders a `<Fragment>` element
 * (`is_fragment_component`), also after its setup statements.
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function has_fragment_component_branch(node) {
	if (node.type === 'ConditionalExpression') {
		return (
			has_fragment_component_branch(node.consequent) ||
			has_fragment_component_branch(node.alternate)
		);
	}
	return is_fragment_component(node) || is_fragment_component(returned_output(node));
}

/**
 * What a branch with setup statements, the shared lowering's
 * `(() => { …statements; return <p />; })()`, or a case's block returns.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Node | null}
 */
function returned_output(node) {
	const block =
		node?.type === 'BlockStatement'
			? node
			: node?.type === 'CallExpression' &&
				  node.arguments.length === 0 &&
				  node.callee.type === 'ArrowFunctionExpression' &&
				  node.callee.body.type === 'BlockStatement'
				? node.callee.body
				: null;
	const last = block?.body.at(-1);
	return last?.type === 'ReturnStatement' ? (last.argument ?? null) : null;
}

/**
 * @param {AST.ArrowFunctionExpression} default_slot
 * @param {ESTreeJSX.JSXRenderNode} fallback_content
 * @param {TransformContext} ctx
 * @returns {AST.TSRXJSXElement}
 */
function create_vapor_pending_boundary_from_default_slot(default_slot, fallback_content, ctx) {
	const fallback_expression = jsx_child_to_expression(fallback_content);
	const slots_properties = [b.init('default', default_slot)];
	// Vue's stable-slots flag isn't a slot, so `Suspense`'s JSX slot types reject
	// it in the type-only output.
	if (!ctx.typeOnly) slots_properties.unshift(b.init('_', b.literal(1)));

	if (fallback_expression.type !== 'Literal' || fallback_expression.value !== null) {
		slots_properties.push(
			b.init(
				'fallback',
				b.arrow(
					[],
					ctx.typeOnly ? fallback_expression : create_pending_body(fallback_expression, ctx),
				),
			),
		);
	}

	const slots = b.object(slots_properties);

	const boundary = b.jsx_element_fresh(
		b.jsx_opening_element(
			b.jsx_id(SUSPENSE_INTERNAL_NAME),
			[b.jsx_attribute(b.jsx_id('v-slots'), to_jsx_expression_container(slots))],
			true,
		),
		null,
		[],
	);
	boundary.metadata.vapor_pending_fallback = fallback_content;
	return boundary;
}

/**
 * @param {AST.Statement[]} catch_body_nodes
 * @param {AST.Pattern[]} catch_params
 * @param {TransformContext} ctx
 * @param {AST.TryStatement} node
 * @returns {JsxHelperComponent}
 */
function create_module_scoped_error_fallback_component(catch_body_nodes, catch_params, ctx, node) {
	const source = node.handler ?? node;
	const outer = creating_catch_helpers.has(ctx);
	creating_catch_helpers.add(ctx);
	try {
		const helper = createHookSafeHelper(
			catch_body_nodes,
			has_location(source) ? source : undefined,
			ctx,
			{ transientBindings: get_pattern_names(catch_params) },
		);
		const opening = helper.component_element.openingElement;
		opening.attributes = spread_modifier_names(opening.attributes);
		return helper;
	} finally {
		if (!outer) creating_catch_helpers.delete(ctx);
	}
}

/** The metadata flag on the spread `spread_modifier_names` makes. */
const VUE_MODIFIER_SPREAD = 'vue_modifier_spread';
/** The metadata flag on the function of a `@catch` helper component. */
const VUE_CATCH_HELPER = 'vue_catch_helper';

/**
 * @param {AST.Node} node
 * @param {string} flag
 * @returns {boolean}
 */
function has_metadata_flag(node, flag) {
	const metadata = /** @type {Record<string, unknown> | undefined} */ (
		/** @type {unknown} */ (node.metadata)
	);
	return !!metadata?.[flag];
}

/**
 * @param {AST.Node} node
 * @param {string} flag
 * @returns {void}
 */
function set_metadata_flag(node, flag) {
	const metadata = /** @type {Record<string, unknown>} */ (
		/** @type {unknown} */ (node.metadata ??= { path: [] })
	);
	metadata[flag] = true;
}

/**
 * vue-jsx-vapor reads a `_` in an attribute name, after its first character,
 * as the start of modifiers (`v-model_trim`), on every attribute: it passes
 * `my_value={my_value}` as the prop `my`. The props of a `@catch` helper are
 * named after the bindings it reads, so each name with such a `_` goes
 * through a spread, which keeps it: `{...{ my_value: my_value }}`.
 *
 * @param {Array<ESTreeJSX.JSXAttribute | ESTreeJSX.JSXSpreadAttribute>} attributes
 * @returns {Array<ESTreeJSX.JSXAttribute | ESTreeJSX.JSXSpreadAttribute>}
 */
function spread_modifier_names(attributes) {
	/** @type {AST.Property[]} */
	const spread = [];
	const kept = attributes.filter((attribute) => {
		// One made before, whose names join the new ones.
		if (
			attribute.type === 'JSXSpreadAttribute' &&
			attribute.argument.type === 'ObjectExpression' &&
			has_metadata_flag(attribute.argument, VUE_MODIFIER_SPREAD)
		) {
			spread.push(.../** @type {AST.Property[]} */ (attribute.argument.properties));
			return false;
		}
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.name.type !== 'JSXIdentifier' ||
			keeps_attribute_name(attribute.name.name) ||
			attribute.value?.type !== 'JSXExpressionContainer' ||
			attribute.value.expression.type === 'JSXEmptyExpression'
		) {
			return true;
		}
		spread.push(
			b.prop(
				'init',
				b.id(attribute.name.name),
				/** @type {AST.Expression} */ (attribute.value.expression),
			),
		);
		return false;
	});
	if (spread.length === 0) return attributes;
	const object = b.object(spread);
	set_metadata_flag(object, VUE_MODIFIER_SPREAD);
	return [...kept, b.jsx_spread_attribute(object)];
}

/**
 * Whether vue-jsx-vapor passes a JSX attribute of this name under the same
 * name. It keeps the leading `_`s and reads the rest up to the next `_` as
 * the name (`_lead`, but `my` for `my_value`, and nothing for `_`). A name
 * Vue can't take as a prop at all (`$x`, `__proto__`) is left as it is.
 *
 * @param {string} name
 * @returns {boolean}
 */
function keeps_attribute_name(name) {
	const rest = name.replace(/^_+/, '');
	// In an object literal, `__proto__` sets the prototype instead.
	return (rest !== '' && !rest.includes('_')) || name === '__proto__';
}

/**
 * The compiles creating the helper component of a `@catch` body beside
 * `@pending` right now (see `create_module_scoped_error_fallback_component`).
 *
 * @type {WeakSet<TransformContext>}
 */
const creating_catch_helpers = new WeakSet();

/**
 * Each compile's `@catch` helper components by name: the function each one
 * renders.
 *
 * @type {WeakMap<TransformContext, Map<string, AST.FunctionExpression>>}
 */
const catch_helpers = new WeakMap();

/**
 * The `@catch` helpers that read a component's children (see
 * `pass_children_to_catch_helper`), by name, then by the name of the slots
 * the component passes in: the names, in the helper, of the component's props
 * and of the slots and `children` prop it passes in. A helper can read the
 * children of a component and of one around it.
 *
 * @type {WeakMap<TransformContext, Map<string, Map<string, CatchHelperChildren>>>}
 */
const catch_helper_children = new WeakMap();

/**
 * @typedef {{ props_name: string, slots_name: string, children_name: string }} CatchHelperChildren
 */

/**
 * @param {AST.VariableDeclaration} declaration
 * @param {TransformContext} ctx
 * @returns {void}
 */
function register_catch_helper(declaration, ctx) {
	const call = declaration.declarations[0]?.init;
	const fn = call?.type === 'CallExpression' ? call.arguments[0] : undefined;
	if (fn?.type !== 'FunctionExpression' || !fn.id) return;
	set_metadata_flag(fn, VUE_CATCH_HELPER);
	let helpers = catch_helpers.get(ctx);
	if (!helpers) catch_helpers.set(ctx, (helpers = new Map()));
	helpers.set(fn.id.name, fn);
}

/**
 * Render the try body in the Suspense default slot through its own error
 * boundary. Suspense mounts its default content after the outer boundary has
 * rendered, so an error thrown there, while setting up or from a rejected
 * async child, has to be caught inside the slot. A boundary there, unlike a
 * plain `try`, also gives `@catch` a `reset` that renders the body again.
 *
 * @param {ESTreeJSX.JSXRenderNode} content
 * @param {AST.ArrowFunctionExpression} fallback_fn
 * @param {AST.TryStatement} source_try
 * @returns {AST.ArrowFunctionExpression}
 */
function create_error_boundary_slot(content, fallback_fn, source_try) {
	const boundary = create_vapor_error_boundary(content, clone_ast_node(fallback_fn, false), true);
	return b.arrow(
		[],
		setLocation(boundary, has_location(source_try) ? source_try : undefined, true),
	);
}

/**
 * Render a `@pending` body through `TsrxPendingBody`. `Suspense` then creates
 * it only while it shows its fallback, and a throw in it reaches the nearest
 * `@catch` instead of ending the mount.
 *
 * @param {AST.Expression} fallback_expression
 * @param {TransformContext} ctx
 * @returns {AST.TSRXJSXElement}
 */
function create_pending_body(fallback_expression, ctx) {
	ctx.needs_pending_body = true;
	return b.jsx_element_fresh(
		b.jsx_opening_element(
			b.jsx_id(PENDING_BODY_INTERNAL_NAME),
			[
				b.jsx_attribute(
					b.jsx_id('content'),
					to_jsx_expression_container(b.arrow([], with_reactive_output(fallback_expression))),
				),
			],
			true,
		),
		null,
		[],
	);
}

/**
 * A `@pending` body whose output follows what it reads. `TsrxPendingBody`
 * calls its content once, as a component's setup, so output that isn't an
 * element or a fragment, such as the choice of a lone `@if`, a `@switch` or a
 * loop through `map_iterable`, would keep what it rendered first. In a
 * fragment, vue-jsx-vapor renders it reactively: a choice becomes a
 * `createIf`, which switches when its condition does, and anything else is
 * evaluated in an effect. The body's statements still run once.
 *
 * @param {AST.Expression} expression
 * @returns {AST.Expression}
 */
function with_reactive_output(expression) {
	// The shared lowering's `(() => { …statements; return output; })()`.
	if (
		expression.type === 'CallExpression' &&
		expression.arguments.length === 0 &&
		expression.callee.type === 'ArrowFunctionExpression' &&
		expression.callee.body.type === 'BlockStatement'
	) {
		const callee = expression.callee;
		const body = /** @type {AST.BlockStatement} */ (callee.body);
		return {
			...expression,
			callee: {
				...callee,
				body: {
					...body,
					body: body.body.map((statement) =>
						statement.type === 'ReturnStatement' && statement.argument
							? { ...statement, argument: in_fragment_unless_node(statement.argument) }
							: statement,
					),
				},
			},
		};
	}
	return in_fragment_unless_node(expression);
}

/**
 * @param {AST.Expression} expression
 * @returns {AST.Expression}
 */
function in_fragment_unless_node(expression) {
	if (
		expression.type === 'JSXElement' ||
		expression.type === 'JSXFragment' ||
		(expression.type === 'Literal' && expression.value === null)
	) {
		return expression;
	}
	return /** @type {AST.Expression} */ (
		/** @type {unknown} */ (b.jsx_fragment([to_jsx_expression_container(expression)]))
	);
}

/**
 * @param {AST.Pattern[]} patterns
 * @returns {Set<string>}
 */
function get_pattern_names(patterns) {
	const names = new Set();
	for (const pattern of patterns) {
		collect_pattern_names(pattern, names);
	}
	return names;
}

/**
 * @param {ESTreeJSX.JSXRenderNode} child
 * @returns {AST.Expression}
 */
function jsx_child_to_expression(child) {
	return child.type === 'JSXExpressionContainer'
		? /** @type {AST.Expression} */ (child.expression)
		: /** @type {AST.Expression} */ (child);
}

/**
 * @param {ESTreeJSX.JSXRenderNode} content
 * @param {AST.ArrowFunctionExpression} fallback_fn
 * @returns {AST.TSRXJSXElement}
 */
function create_vapor_error_boundary(content, fallback_fn, shares_catch = false) {
	return b.jsx_element_fresh(
		b.jsx_opening_element(
			b.jsx_id(ERROR_BOUNDARY_INTERNAL_NAME),
			[
				b.jsx_attribute(b.jsx_id('fallback'), to_jsx_expression_container(fallback_fn)),
				b.jsx_attribute(
					b.jsx_id('content'),
					to_jsx_expression_container(b.arrow([], jsx_child_to_expression(content))),
				),
				// The boundary around it renders the same `@catch`: an error that
				// `@catch` throws goes past both.
				...(shares_catch ? [b.jsx_attribute(b.jsx_id('sharesCatch'))] : []),
			],
			true,
		),
		null,
		[],
	);
}

/**
 * Vue's `VNodeRef` type is wider than TSRX host refs because it also supports
 * component instances and null teardown values. In editor-only TSX, keep the ref
 * expression unchanged but stop TypeScript verification from reporting that
 * Vue-specific assignability diagnostic on the generated `ref` prop token.
 *
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {ESTreeJSX.JSXAttributeNode}
 */
function mark_type_only_host_ref_attribute(attr) {
	if (
		!attr ||
		attr.type !== 'JSXAttribute' ||
		attr.name?.type !== 'JSXIdentifier' ||
		attr.name.name !== 'ref'
	) {
		return attr;
	}

	const name = b.jsx_id(attr.name.name, has_location(attr.name) ? attr.name : undefined);
	name.metadata = { ...(attr.name.metadata || {}), disable_verification: true };
	return b.jsx_attribute(name, attr.value, attr.shorthand, has_location(attr) ? attr : undefined);
}

/**
 * @param {AST.FunctionDeclaration} helper_fn
 * @param {AST.Identifier} helper_id
 * @param {AST.NodeWithLocation | undefined} source_node
 * @returns {AST.VariableDeclaration}
 */
function wrap_helper_component(helper_fn, helper_id, source_node) {
	return setLocation(
		b.declaration('const', [
			b.declarator(
				clone_identifier(helper_id),
				create_define_vapor_component_call(function_declaration_to_expression(helper_fn), [], []),
			),
		]),
		source_node,
	);
}

/**
 * @param {AST.Program} program
 * @param {TransformContext} ctx
 * @returns {void}
 */
function wrap_native_function_components(program, ctx) {
	const wrapped = walk(program, ctx, {
		FunctionDeclaration: visit_function_component,
		FunctionExpression: visit_function_component,
		ArrowFunctionExpression: visit_function_component,
		Program: visit_statement_list_owner,
		BlockStatement: visit_statement_list_owner,
		StaticBlock: visit_statement_list_owner,
	});
	program.body = /** @type {AST.Program} */ (wrapped).body;
}

/**
 * @param {AST.Program | AST.BlockStatement | AST.StaticBlock} node
 * @param {import('zimmerframe').Context<AST.Node, TransformContext>} context
 * @returns {AST.Node | void}
 */
function visit_statement_list_owner(node, { next, state }) {
	const walked = /** @type {typeof node} */ (next() ?? node);
	const statements = split_default_exported_components(/** @type {AST.Node[]} */ (walked.body));
	const hoisted = hoist_component_bindings(statements, state);
	if (hoisted === walked.body) {
		return walked === node ? undefined : walked;
	}
	return /** @type {AST.Node} */ ({ ...walked, body: hoisted });
}

/**
 * `export default function Card` binds `Card` in the module too, so a wrapped
 * one becomes `const Card = defineVaporComponent(…); export default Card;`.
 *
 * @param {AST.Node[]} statements
 * @returns {AST.Node[]}
 */
function split_default_exported_components(statements) {
	if (!statements.some((statement) => get_default_exported_component(statement))) {
		return statements;
	}
	return statements.flatMap((statement) => {
		const declaration = get_default_exported_component(statement);
		if (!declaration) return [statement];
		const name = /** @type {string} */ (declaration.metadata.vue_component_binding);
		return [declaration, b.export_default(b.id(name))];
	});
}

/**
 * @param {AST.Node} statement
 * @returns {AST.VariableDeclaration | null}
 */
function get_default_exported_component(statement) {
	const declaration = /** @type {AST.Node | null} */ (
		statement.type === 'ExportDefaultDeclaration' ? statement.declaration : null
	);
	return declaration?.type === 'VariableDeclaration' && declaration.metadata?.vue_component_binding
		? declaration
		: null;
}

/**
 * Wrapping turns a component's function declaration into a `const`, which,
 * unlike the declaration, is not hoisted. When a statement above the
 * component reads it while its scope runs, such as
 * `const registry = { inner: Inner }` above `function Inner`, move the
 * component above that statement, but only when that changes nothing else:
 * vue-jsx-vapor evaluates a destructured prop default that names a binding
 * (`{ label = PREFIX }`) when the component is defined, so a default that
 * reads a binding declared, assigned or mutated in the statements the
 * component would move past is reported instead (TSRX2028).
 *
 * Reads that run later or not at all do not count: inside a function, a class
 * instance field or method, a type, an `export { … }` specifier, a branch a
 * constant condition skips, or a scope with its own binding of the name.
 * Calls are not followed, so these still go wrong: a call or IIFE that runs a
 * function reading the component during module evaluation hits the constant
 * before it is initialized, and a call in the skipped statements to a
 * function that assigns a binding a default reads (`bump()` setting `size`)
 * runs after the moved component has captured the old value. So do a read
 * from another `case` of the `switch` that declares the component and a
 * circular import that reads it before this module finishes.
 *
 * @param {AST.Node[]} statements
 * @param {TransformContext} ctx
 * @returns {AST.Node[]}
 */
function hoist_component_bindings(statements, ctx) {
	let result = statements;
	/** @type {Map<string, AST.Literal['value']> | null} */
	let constants = null;
	for (const statement of statements) {
		const declaration = get_component_declaration(statement);
		if (!declaration) continue;
		const name = /** @type {string} */ (declaration.metadata.vue_component_binding);

		const index = result.indexOf(statement);
		constants ??= collect_literal_constants(statements);
		let first_read = -1;
		/** @type {AST.Node | null} */
		let read = null;
		for (let i = 0; i < index && !read; i += 1) {
			read = find_eager_read(result[i], name, /** @type {Map<string, any>} */ (constants));
			if (read) first_read = i;
		}
		if (!read) continue;

		const passed = result.slice(first_read, index);
		if (initializer_reads_declared(declaration, passed)) {
			error(
				TSRX_ERRORS.TARGET_COMPONENT_READ_BEFORE_DECLARATION(ctx.platform.name, name),
				ctx.filename,
				read,
				ctx.errors,
				ctx.comments,
			);
			continue;
		}

		result = [...result.slice(0, first_read), statement, ...passed, ...result.slice(index + 1)];
	}
	return result;
}

/**
 * @param {AST.Node} statement
 * @returns {(AST.VariableDeclaration & { metadata: { vue_component_binding: string } }) | null}
 */
function get_component_declaration(statement) {
	const declaration =
		statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
	return declaration?.type === 'VariableDeclaration' && declaration.metadata?.vue_component_binding
		? /** @type {any} */ (declaration)
		: null;
}

/**
 * `const NAME = <literal>` declarations in a statement list, for skipping the
 * branches a constant condition never takes (`const DEBUG = false; if (DEBUG)`).
 *
 * @param {AST.Node[]} statements
 * @returns {Map<string, AST.Literal['value']>}
 */
function collect_literal_constants(statements) {
	/** @type {Map<string, AST.Literal['value']>} */
	const constants = new Map();
	for (const statement of statements) {
		const declaration =
			statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
		if (declaration?.type !== 'VariableDeclaration' || declaration.kind !== 'const') continue;
		for (const declarator of declaration.declarations) {
			if (declarator.id.type === 'Identifier' && declarator.init?.type === 'Literal') {
				constants.set(declarator.id.name, declarator.init.value);
			}
		}
	}
	return constants;
}

/**
 * @param {AST.Node | null | undefined} node
 * @param {Map<string, AST.Literal['value']>} constants
 * @returns {boolean | null} the condition's truthiness, or null when unknown
 */
function constant_truthiness(node, constants) {
	if (node?.type === 'Literal') return !!node.value || 'regex' in node;
	if (node?.type === 'Identifier') {
		if (node.name === 'undefined') return false;
		return constants.has(node.name) ? !!constants.get(node.name) : null;
	}
	if (node?.type === 'UnaryExpression' && node.operator === '!') {
		const value = constant_truthiness(node.argument, constants);
		return value === null ? null : !value;
	}
	return null;
}

/**
 * TypeScript nodes that hold runtime code. Every other `TS*` node is a type,
 * which is erased and never reads a binding.
 */
const RUNTIME_TS_NODE_TYPES = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSInstantiationExpression',
	'TSTypeAssertion',
	'TSEnumDeclaration',
	'TSEnumMember',
	'TSModuleDeclaration',
	'TSModuleBlock',
	'TSExportAssignment',
	'TSParameterProperty',
]);

/**
 * The first read of `name` that evaluating `root` performs: not inside a
 * function, a class instance field or method, a type or an `export { … }`
 * specifier, not in a branch a constant condition skips, and not in a scope
 * with its own binding of `name`.
 *
 * @param {AST.Node} root
 * @param {string} name
 * @param {Map<string, AST.Literal['value']>} constants
 * @returns {AST.Node | null}
 */
function find_eager_read(root, name, constants) {
	/** @type {AST.Node | null} */
	let found = null;
	// The literal constants visible where the walk is: a scope that declares
	// its own binding of a name forgets that name's value.
	let visible = constants;

	/**
	 * @param {AST.Node[]} bindings patterns or declarations a scope introduces
	 * @param {() => void} walk_scope
	 */
	const in_scope = (bindings, walk_scope) => {
		const saved = visible;
		visible = forget_declared(visible, bindings);
		walk_scope();
		visible = saved;
	};

	/**
	 * @param {unknown} value
	 * @param {AST.Node | undefined} parent
	 */
	const visit = (value, parent) => {
		if (found || !value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const child of value) visit(child, parent);
			return;
		}
		const node = /** @type {AST.Node} */ (value);
		if (typeof node.type !== 'string') return;

		switch (node.type) {
			case 'FunctionDeclaration':
			case 'FunctionExpression':
			case 'ArrowFunctionExpression':
			case 'ExportSpecifier':
				return;
			case 'Identifier':
				if (node.name === name && parent && is_reference(node, parent)) found = node;
				return;
			case 'JSXIdentifier':
				if (
					node.name === name &&
					((parent?.type === 'JSXOpeningElement' && parent.name === node) ||
						(parent?.type === 'JSXMemberExpression' && parent.object === node))
				) {
					found = node;
				}
				return;
			case 'BlockStatement':
			case 'StaticBlock':
				if (declares_lexically(node.body, name)) return;
				in_scope(node.body, () => visit(node.body, node));
				return;
			case 'SwitchStatement': {
				visit(node.discriminant, node);
				const declarations = node.cases.flatMap((c) => c.consequent);
				if (!declares_lexically(declarations, name)) {
					in_scope(declarations, () => visit(node.cases, node));
				}
				return;
			}
			case 'ForStatement':
			case 'ForInStatement':
			case 'ForOfStatement': {
				const head = node.type === 'ForStatement' ? node.init : node.left;
				if (head?.type === 'VariableDeclaration' && head.kind !== 'var') {
					if (declares_lexically([head], name)) return;
					in_scope([head], () => visit_children(node));
					return;
				}
				break;
			}
			case 'CatchClause':
				if (node.param && get_pattern_names([node.param]).has(name)) return;
				if (node.param) {
					in_scope([node.param], () => visit(node.body, node));
					return;
				}
				break;
			case 'IfStatement': {
				visit(node.test, node);
				const truthy = constant_truthiness(node.test, visible);
				if (truthy !== false) visit(node.consequent, node);
				if (truthy !== true) visit(node.alternate, node);
				return;
			}
			case 'ConditionalExpression': {
				visit(node.test, node);
				const truthy = constant_truthiness(node.test, visible);
				if (truthy !== false) visit(node.consequent, node);
				if (truthy !== true) visit(node.alternate, node);
				return;
			}
			case 'LogicalExpression': {
				visit(node.left, node);
				const truthy = constant_truthiness(node.left, visible);
				if (
					!(node.operator === '&&' && truthy === false) &&
					!(node.operator === '||' && truthy === true)
				) {
					visit(node.right, node);
				}
				return;
			}
			case 'PropertyDefinition':
			case 'MethodDefinition':
				// An instance field runs when an instance is created, and a method
				// when it is called; only a computed key, a decorator or a static
				// field runs with the class.
				if (node.computed) visit(node.key, node);
				visit(/** @type {{ decorators?: AST.Node[] }} */ (node).decorators, node);
				if (node.type === 'PropertyDefinition' && node.static) visit(node.value, node);
				return;
		}

		if (node.type.startsWith('TS') && !RUNTIME_TS_NODE_TYPES.has(node.type)) return;
		visit_children(node);
	};

	/** @param {AST.Node} node */
	const visit_children = (node) => {
		const record = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (node));
		for (const key of Object.keys(record)) {
			if (key === 'metadata' || key === 'loc' || key === 'start' || key === 'end') continue;
			visit(record[key], node);
		}
	};

	visit(root, undefined);
	return found;
}

/**
 * `constants` without the names `bindings` declare, which a nested scope
 * shadows with values this pass does not know.
 *
 * @param {Map<string, AST.Literal['value']>} constants
 * @param {AST.Node[]} bindings statements, declarations or patterns
 * @returns {Map<string, AST.Literal['value']>}
 */
function forget_declared(constants, bindings) {
	if (constants.size === 0) return constants;
	/** @type {Set<string>} */
	const declared = new Set();
	for (const binding of bindings) {
		const node =
			binding.type === 'ExportNamedDeclaration' && binding.declaration
				? binding.declaration
				: binding;
		if (node.type === 'VariableDeclaration') {
			for (const declarator of node.declarations) collect_pattern_names(declarator.id, declared);
		} else if (
			(node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') &&
			node.id
		) {
			declared.add(node.id.name);
		} else {
			collect_pattern_names(node, declared);
		}
	}
	if (![...declared].some((name) => constants.has(name))) return constants;
	const visible = new Map(constants);
	for (const name of declared) visible.delete(name);
	return visible;
}

/**
 * Whether a statement list declares `name` in its own scope.
 *
 * @param {AST.Node[]} statements
 * @param {string} name
 * @returns {boolean}
 */
function declares_lexically(statements, name) {
	for (const statement of statements) {
		const declaration =
			statement.type === 'ExportNamedDeclaration' && statement.declaration
				? statement.declaration
				: statement;
		if (declaration.type === 'VariableDeclaration' && declaration.kind !== 'var') {
			if (get_pattern_names(declaration.declarations.map((d) => d.id)).has(name)) return true;
		} else if (
			(declaration.type === 'FunctionDeclaration' || declaration.type === 'ClassDeclaration') &&
			declaration.id?.name === name
		) {
			return true;
		}
	}
	return false;
}

/**
 * Whether defining the component reads a binding that `passed`, the
 * statements it would move above, declares, assigns or mutates. vue-jsx-vapor evaluates a
 * destructured prop default that names a binding when the component is
 * defined; every name read in the props pattern's defaults is counted.
 *
 * @param {AST.VariableDeclaration} declaration
 * @param {AST.Node[]} passed
 * @returns {boolean}
 */
function initializer_reads_declared(declaration, passed) {
	const call = /** @type {AST.CallExpression} */ (declaration.declarations[0]?.init);
	const fn = /** @type {AST.Function | undefined} */ (call?.arguments?.[0]);
	const reads = new Set();
	collect_default_reads(fn?.params?.[0], undefined, reads);
	if (reads.size === 0) return false;

	/** @type {Set<string>} */
	const declared = new Set();
	for (const statement of passed) {
		const node =
			(statement.type === 'ExportNamedDeclaration' ||
				statement.type === 'ExportDefaultDeclaration') &&
			statement.declaration
				? statement.declaration
				: statement;
		if (node.type === 'VariableDeclaration') {
			for (const declarator of node.declarations) collect_pattern_names(declarator.id, declared);
		} else if (
			(node.type === 'FunctionDeclaration' || node.type === 'ClassDeclaration') &&
			node.id
		) {
			declared.add(node.id.name);
		} else if (
			// An enum, a namespace or an `import x = …` alias compiles to a binding
			// it sets when it runs; an ambient or type-only one has no code.
			(node.type === 'TSEnumDeclaration' ||
				node.type === 'TSModuleDeclaration' ||
				(node.type === 'TSImportEqualsDeclaration' && node.importKind !== 'type')) &&
			!('declare' in node && node.declare) &&
			node.id.type === 'Identifier'
		) {
			declared.add(node.id.name);
		}
		collect_function_var_names(statement, declared);
		collect_assigned_names(statement, declared);
	}
	for (const read of reads) {
		if (declared.has(read)) return true;
	}
	return false;
}

/**
 * The bindings `node` assigns, updates or mutates the properties of, at any
 * depth: a default that reads one of them could see a different value once
 * the component moves above the assignment.
 *
 * @param {unknown} value
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_assigned_names(value, names) {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const child of value) collect_assigned_names(child, names);
		return;
	}
	const node = /** @type {AST.Node} */ (value);
	if (typeof node.type !== 'string') return;
	if (node.type === 'AssignmentExpression') collect_assigned_target(node.left, names);
	else if (node.type === 'UpdateExpression') collect_assigned_target(node.argument, names);
	else if (node.type === 'UnaryExpression' && node.operator === 'delete') {
		collect_assigned_target(node.argument, names);
	} else if (
		(node.type === 'ForInStatement' || node.type === 'ForOfStatement') &&
		node.left.type !== 'VariableDeclaration'
	) {
		collect_assigned_target(node.left, names);
	}
	const record = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (node));
	for (const key of Object.keys(record)) {
		if (key === 'metadata' || key === 'loc' || key === 'start' || key === 'end') continue;
		collect_assigned_names(record[key], names);
	}
}

/**
 * The bindings an assignment target writes or mutates: each name in a
 * pattern, and the object a member target belongs to, seen through
 * parentheses, optional chains and TypeScript wrappers such as
 * `(cfg as any).size` and `cfg!.size`.
 *
 * @param {AST.Node | null | undefined} target
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_assigned_target(target, names) {
	if (!target) return;
	switch (target.type) {
		case 'Identifier':
			names.add(target.name);
			return;
		case 'MemberExpression':
			collect_assigned_target(/** @type {AST.Node} */ (target.object), names);
			return;
		case 'RestElement':
			collect_assigned_target(target.argument, names);
			return;
		case 'AssignmentPattern':
			collect_assigned_target(target.left, names);
			return;
		case 'ArrayPattern':
			for (const element of target.elements) collect_assigned_target(element, names);
			return;
		case 'ObjectPattern':
			for (const property of target.properties) {
				collect_assigned_target(property.type === 'Property' ? property.value : property, names);
			}
			return;
	}
	if (
		(target.type === 'ParenthesizedExpression' ||
			target.type === 'ChainExpression' ||
			RUNTIME_TS_NODE_TYPES.has(target.type)) &&
		'expression' in target
	) {
		collect_assigned_target(/** @type {AST.Node} */ (target.expression), names);
	}
}

/**
 * The names read by the default values in a parameter pattern, outside
 * nested functions.
 *
 * @param {unknown} value
 * @param {AST.Node | undefined} parent
 * @param {Set<string>} reads
 * @param {boolean} [in_default]
 * @returns {void}
 */
function collect_default_reads(value, parent, reads, in_default = false) {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const child of value) collect_default_reads(child, parent, reads, in_default);
		return;
	}
	const node = /** @type {AST.Node} */ (value);
	if (typeof node.type !== 'string') return;
	if (
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression' ||
		(node.type.startsWith('TS') && !RUNTIME_TS_NODE_TYPES.has(node.type))
	) {
		return;
	}
	if (node.type === 'AssignmentPattern') {
		collect_default_reads(node.left, node, reads, in_default);
		collect_default_reads(node.right, node, reads, true);
		return;
	}
	if (node.type === 'Identifier') {
		if (in_default && parent && is_reference(node, parent)) reads.add(node.name);
		return;
	}
	const record = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (node));
	for (const key of Object.keys(record)) {
		if (key === 'metadata' || key === 'loc' || key === 'start' || key === 'end') continue;
		collect_default_reads(record[key], node, reads, in_default);
	}
}

/**
 * @param {AST.Function} node
 * @param {import('zimmerframe').Context<AST.Node, TransformContext>} context
 * @returns {AST.Node}
 */
function visit_function_component(node, { next, path, state }) {
	const inner = /** @type {AST.Function} */ (next() ?? node);
	return wrap_native_function_component(inner, node, state, path) ?? inner;
}

/**
 * @param {AST.Function} fn the walked function, which is a copy of `source`
 * when the walk replaced something inside it
 * @param {AST.Function} source the function as it appears in `path`
 * @param {TransformContext} ctx
 * @param {AST.Node[]} path
 * @returns {AST.Expression | AST.VariableDeclaration | null}
 */
function wrap_native_function_component(fn, source, ctx, path) {
	const parent = path.at(-1);
	const name = get_function_component_name(source, parent);
	if (!name || !/^[A-Z]/.test(name)) {
		return null;
	}

	if (!fn.metadata?.native_tsrx_function && !returns_local_jsx_binding(fn)) {
		return null;
	}

	ctx.needs_define_vapor_component = true;
	validate_prop_defaults(fn, ctx);
	validate_props_param(fn, ctx);
	if (!ctx.typeOnly) {
		fn = read_children_from_default_slot(fn, name, ctx);
	}

	const call = setLocation(
		create_define_vapor_component_call(
			function_declaration_to_expression(fn),
			fn.metadata?.generated_helpers || [],
			fn.metadata?.generated_statics || [],
		),
		has_location(fn) ? fn : undefined,
		true,
	);

	if (fn.type !== 'FunctionDeclaration') {
		return call;
	}

	if (!fn.id) {
		return call;
	}

	const declaration = setLocation(
		b.declaration('const', [b.declarator(create_generated_identifier(fn.id.name), call)]),
		has_location(fn) ? fn : undefined,
		true,
	);
	declaration.metadata = { ...declaration.metadata, vue_component_binding: fn.id.name };
	return declaration;
}

/**
 * vue-jsx-vapor turns the defaults in a component's destructured props
 * (`{ size = 1 }`) into prop options, and keeps only a string, number, boolean
 * or `null` literal, an identifier, an object or array literal, or a function,
 * seen through `as` and `!`. It drops any other default, such as `cfg.size`,
 * `-1`, `SIZE + 1` or a template literal, so the prop is `undefined` when the
 * caller leaves it out. Report each one (TSRX2029).
 *
 * @param {AST.Function} fn
 * @param {TransformContext} ctx
 * @returns {void}
 */
function validate_prop_defaults(fn, ctx) {
	const param = fn.params[0];
	if (param?.type !== 'ObjectPattern') return;
	for (const property of param.properties) {
		if (
			property.type !== 'Property' ||
			property.computed ||
			property.key.type !== 'Identifier' ||
			// A `children` default moves out of the props pattern into its reads
			// (see `read_children_from_default_slot`), so the macro never sees it.
			property.key.name === 'children' ||
			property.value.type !== 'AssignmentPattern' ||
			is_kept_prop_default(property.value.right)
		) {
			continue;
		}
		const name = property.key.name;
		error(
			TSRX_ERRORS.TARGET_PROP_DEFAULT_UNSUPPORTED(
				ctx.platform.name,
				name,
				get_prop_read_example(property.value, `props.${name}`, ctx),
			),
			ctx.filename,
			property.value.right,
			ctx.errors,
			ctx.comments,
		);
	}
}

/**
 * Check a component's props parameter the way vue-jsx-vapor's props macro
 * reads it (TSRX2031, and TSRX2029 for a default inside a prop):
 *
 * - It skips a props parameter with a default (`{ s } = {}`), so the
 *   component gets no prop options and Vue passes it no props.
 * - It reads destructured props by name, and reads only keys that are names:
 *   it reads `{ [k]: v }` as the prop `k`, whatever `k` holds, and leaves out
 *   any other key (`{ 'a-b': v }`, `{ [1]: v }`), so its binding never gets
 *   the prop. That holds at every level, and a pattern with no key it reads
 *   also gets no prop options.
 * - Inside a prop, it applies a default only when the whole prop is missing.
 * - It doesn't keep a rest element inside a prop as the rest of that prop:
 *   the pattern's last rest element gets the component's attrs, an array's
 *   gets the whole array, and any other gets the rest as it was at setup.
 *
 * @param {AST.Function} fn
 * @param {TransformContext} ctx
 * @returns {void}
 */
function validate_props_param(fn, ctx) {
	const param = fn.params[0];
	if (param?.type === 'AssignmentPattern') {
		error(
			TSRX_ERRORS.TARGET_PROPS_PARAM_DEFAULT(ctx.platform.name, get_inline_text(param.right, ctx)),
			ctx.filename,
			param.right,
			ctx.errors,
			ctx.comments,
		);
		return;
	}
	if (param?.type === 'ObjectPattern') validate_prop_keys(param, 'props', false, ctx);
}

/**
 * @param {AST.RestElement} rest a rest element inside a prop
 * @param {string} object how the body reads the value it destructures
 * @param {TransformContext} ctx
 * @returns {void}
 */
function report_prop_rest(rest, object, ctx) {
	error(
		TSRX_ERRORS.TARGET_PROP_NESTED_REST(ctx.platform.name, get_prop_path(object)),
		ctx.filename,
		rest,
		ctx.errors,
		ctx.comments,
	);
}

/**
 * @param {AST.ObjectPattern} pattern
 * @param {string} object how the body reads the value the pattern destructures
 * @param {boolean} nested whether the pattern is inside a prop
 * @param {TransformContext} ctx
 * @returns {void}
 */
function validate_prop_keys(pattern, object, nested, ctx) {
	for (const property of pattern.properties) {
		if (property.type === 'RestElement') {
			// The pattern's own rest element gets the attrs: the props it doesn't
			// declare.
			if (nested) report_prop_rest(property, object, ctx);
			continue;
		}
		const key = property.key;
		if (!property.computed && key.type === 'Identifier') {
			validate_prop_value(
				property.value,
				join_prop_member(object, `.${key.name}`, nested),
				nested,
				ctx,
			);
			continue;
		}
		const written = get_inline_text(key, ctx);
		const example = get_prop_read_example(
			property.value,
			join_prop_member(object, get_prop_member_access(key, written, !nested), nested),
			ctx,
		);
		error(
			property.computed && key.type === 'Identifier'
				? TSRX_ERRORS.TARGET_PROP_KEY_COMPUTED(ctx.platform.name, key.name, example)
				: TSRX_ERRORS.TARGET_PROP_KEY_UNSUPPORTED(
						ctx.platform.name,
						property.computed ? `[${written}]` : written,
						example,
					),
			ctx.filename,
			key,
			ctx.errors,
			ctx.comments,
		);
	}
}

/**
 * Check the pattern a prop, or a value inside one, is destructured with. A
 * prop's own default is checked as TSRX2029 by `validate_prop_defaults`.
 *
 * @param {AST.Pattern} pattern
 * @param {string} object how the body reads the value
 * @param {boolean} nested whether the value is inside a prop
 * @param {TransformContext} ctx
 * @returns {void}
 */
function validate_prop_value(pattern, object, nested, ctx) {
	if (pattern.type === 'AssignmentPattern') {
		if (nested) {
			error(
				TSRX_ERRORS.TARGET_PROP_NESTED_DEFAULT_UNSUPPORTED(
					ctx.platform.name,
					get_prop_path(object),
					get_prop_read_example(pattern, object, ctx),
				),
				ctx.filename,
				pattern.right,
				ctx.errors,
				ctx.comments,
			);
		}
		validate_prop_value(pattern.left, object, nested, ctx);
	} else if (pattern.type === 'ObjectPattern') {
		validate_prop_keys(pattern, object, true, ctx);
	} else if (pattern.type === 'ArrayPattern') {
		pattern.elements.forEach((element, index) => {
			if (element?.type === 'RestElement') {
				report_prop_rest(element, object, ctx);
			} else if (element) {
				validate_prop_value(element, join_prop_member(object, `[${index}]`, true), true, ctx);
			}
		});
	}
}

/**
 * Read a member of a prop's value with optional chaining, since the prop
 * itself can be missing.
 *
 * @param {string} object
 * @param {string} member `.name` or `[key]`
 * @param {boolean} nested whether `object` is a prop's value, not the props
 * @returns {string}
 */
function join_prop_member(object, member, nested) {
	return nested
		? `${object}?.${member.startsWith('.') ? member.slice(1) : member}`
		: object + member;
}

/**
 * A value's path in the props as the messages show it, such as `s.a`.
 *
 * @param {string} object
 * @returns {string}
 */
function get_prop_path(object) {
	return object.slice('props.'.length).replace(/\?\.(\[)?/g, (_, bracket) => bracket ?? '.');
}

/**
 * How the body reads the member at `key`. Vue camelizes a prop's name, so a
 * top-level `'a-b'` prop is `props.aB`.
 *
 * @param {AST.Expression | AST.PrivateIdentifier} key
 * @param {string} written the key as written
 * @param {boolean} top whether the key names a prop
 * @returns {string}
 */
function get_prop_member_access(key, written, top) {
	const name =
		key.type === 'Literal' && typeof key.value === 'string'
			? key.value
			: key.type === 'TemplateLiteral' && key.expressions.length === 0
				? key.quasis[0].value.cooked
				: null;
	if (name == null) return `[${written}]`;
	const member = top ? name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()) : name;
	return /^[A-Za-z_$][\w$]*$/.test(member) ? `.${member}` : `[${JSON.stringify(member)}]`;
}

/**
 * An expression that reads the value at `access` where it is used, with the
 * pattern's default, or an empty string when the pattern binds more than a
 * name or its default spans lines.
 *
 * @param {AST.Pattern} value
 * @param {string} access
 * @param {TransformContext} ctx
 * @returns {string}
 */
function get_prop_read_example(value, access, ctx) {
	if (value.type === 'Identifier') return `{${access}}`;
	if (value.type !== 'AssignmentPattern' || value.left.type !== 'Identifier') return '';
	const fallback = get_source_text(value.right, ctx);
	// A default replaces only `undefined`, so `??`, which also replaces `null`,
	// would not read the same.
	return fallback === null ? '' : `{${access} === undefined ? ${fallback} : ${access}}`;
}

/**
 * A node's source text, on one line.
 *
 * @param {AST.Node} node
 * @param {TransformContext} ctx
 * @returns {string}
 */
function get_inline_text(node, ctx) {
	if (ctx.source && node.start != null && node.end != null) {
		return ctx.source.slice(node.start, node.end).replace(/\s*\n\s*/g, ' ');
	}
	return node.type === 'Identifier'
		? node.name
		: node.type === 'Literal'
			? String(node.value)
			: '…';
}

/**
 * @param {AST.Node} node
 * @param {TransformContext} ctx
 * @returns {string | null} the node's source text, when it is on one line
 */
function get_source_text(node, ctx) {
	const text =
		ctx.source && node.start != null && node.end != null
			? ctx.source.slice(node.start, node.end)
			: null;
	return text && !text.includes('\n') ? text : null;
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_kept_prop_default(node) {
	switch (node.type) {
		case 'TSAsExpression':
		case 'TSNonNullExpression':
		case 'ParenthesizedExpression':
			return is_kept_prop_default(/** @type {AST.Node} */ (node.expression));
		case 'Literal':
			// vue-jsx-vapor parses a regular expression or a bigint as its own
			// literal kind, which it drops.
			return !('regex' in node && node.regex) && !('bigint' in node && node.bigint);
		case 'Identifier':
		case 'ObjectExpression':
		case 'ArrayExpression':
		case 'ArrowFunctionExpression':
		case 'FunctionExpression':
			return true;
		default:
			return false;
	}
}

/**
 * Whether `fn` builds its output in a local binding and returns that binding
 * (`const element = <div />; return element;`). The core transform marks only
 * functions that return JSX directly or have an `@{ … }` body as components.
 *
 * @param {AST.Function} fn
 * @returns {boolean}
 */
function returns_local_jsx_binding(fn) {
	if (fn.body?.type !== 'BlockStatement') {
		return false;
	}

	/** @type {{ jsx_bindings: Set<string>, returned: Set<string> }} */
	const state = { jsx_bindings: new Set(), returned: new Set() };
	walk(/** @type {AST.Node} */ (fn.body), state, {
		FunctionDeclaration() {},
		FunctionExpression() {},
		ArrowFunctionExpression() {},
		VariableDeclarator(node, { state, next }) {
			if (node.id.type === 'Identifier' && contains_jsx(node.init)) {
				state.jsx_bindings.add(node.id.name);
			}
			next();
		},
		AssignmentExpression(node, { state, next }) {
			if (node.left.type === 'Identifier' && contains_jsx(node.right)) {
				state.jsx_bindings.add(node.left.name);
			}
			next();
		},
		ReturnStatement(node, { state, next }) {
			if (node.argument?.type === 'Identifier') {
				state.returned.add(node.argument.name);
			}
			next();
		},
	});

	for (const name of state.returned) {
		if (state.jsx_bindings.has(name)) {
			return true;
		}
	}
	return false;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function contains_jsx(node) {
	if (!node) {
		return false;
	}

	let found = false;
	walk(node, null, {
		FunctionDeclaration() {},
		FunctionExpression() {},
		ArrowFunctionExpression() {},
		JSXElement() {
			found = true;
		},
		JSXFragment() {
			found = true;
		},
	});
	return found;
}

/** Local name of the `useSlots` import a component reads its children through. */
const USE_SLOTS_INTERNAL_NAME = `${IDENTIFIER_OBFUSCATION_PREFIX}useSlots`;

/**
 * vue-jsx-vapor passes a component's nested children as its default slot, not
 * as a `children` prop. Read `props.children`, or a `children` binding
 * destructured from the props parameter or from `props` at the top of the
 * body, as the default slot when the caller passes nested children and as the
 * `children` prop otherwise, so the same source renders its children on every
 * target. Nested children win over a `children` prop, as on React.
 *
 * Each place that renders the children renders the slot there
 * (`_$_Card_slots.default?.() ?? props.children`), so the children are set up
 * when that place shows them and torn down when it hides them, as React
 * mounts and unmounts them. A read that only tests the children (the
 * condition of `?:` or `if`, an operand of `!`, the left side of `&&`) checks
 * whether the slot exists instead (`_$_Card_slots.default ?? props.children`),
 * so `props.children ? <div>{props.children}</div> : …` sets them up once.
 * A slot exists whenever the caller writes nested children, even when they
 * render nothing.
 *
 * @param {AST.Function} fn
 * @param {string} name the component's name
 * @param {TransformContext} ctx
 * @returns {AST.Function}
 */
function read_children_from_default_slot(fn, name, ctx) {
	const param = fn.params[0];
	/** @type {ChildrenReadState} */
	const state = {
		props_name: param?.type === 'Identifier' ? param.name : null,
		children_names: new Set(),
		children_defaults: new Map(),
		shadowed_names: new Set(),
		slots_id: create_generated_identifier(unique_slots_name(name, ctx)),
		children_prop_id: null,
		catch_helpers: catch_helpers.get(ctx) ?? null,
		catch_helper_children: null,
		seen_helpers: undefined,
		helper_prop_reads: param?.type === 'Identifier' ? new Map() : null,
		// Shared by reference: the scope visitors copy the state for each scope.
		rewrites: { count: 0 },
	};
	if (state.catch_helpers) {
		let found = catch_helper_children.get(ctx);
		if (!found) catch_helper_children.set(ctx, (found = new Map()));
		state.catch_helper_children = found;
	}
	let params = fn.params;
	if (param?.type === 'ObjectPattern') {
		add_children_binding_names(param, state.children_names);
		const without_defaults = remove_children_defaults(param, state.children_defaults);
		if (without_defaults !== param) params = [without_defaults, ...fn.params.slice(1)];
	}
	// `const { children } = props;` at the top of the component body.
	for (const statement of fn.body.type === 'BlockStatement' ? fn.body.body : []) {
		if (statement.type !== 'VariableDeclaration') continue;
		for (const declarator of statement.declarations) {
			if (
				declarator.id.type === 'ObjectPattern' &&
				declarator.init?.type === 'Identifier' &&
				declarator.init.name === state.props_name
			) {
				add_children_binding_names(declarator.id, state.children_names);
			}
		}
	}
	if (!state.props_name && state.children_names.size === 0) {
		return fn;
	}

	const body = rewrite_children_reads(/** @type {AST.Node} */ (fn.body), state);
	const declarations = prop_declaration_reads(body, state);
	if (state.rewrites.count === 0 && declarations.length === 0) {
		return fn;
	}

	/** @type {AST.Statement[]} */
	const setup = [];
	if (state.rewrites.count > 0) {
		ctx.needs_use_slots = true;
		// `const _$_Card_slots = _$_useSlots();`
		setup.push(b.const(state.slots_id, b.call(USE_SLOTS_INTERNAL_NAME)));
	}
	const statements =
		body.type === 'BlockStatement' ? body.body : [b.return(/** @type {AST.Expression} */ (body))];
	return /** @type {AST.Function} */ ({
		...fn,
		params,
		body: b.block(
			[...setup, ...declarations, ...statements],
			body.type === 'BlockStatement' && has_location(body) ? body : undefined,
		),
		...(fn.type === 'ArrowFunctionExpression' ? { expression: false } : null),
	});
}

/**
 * vue-jsx-vapor declares the props a component reads in its own body
 * (`props.label`) and passes it every other one as an attribute, which falls
 * through to its root element. A `@catch` body beside `@pending` renders
 * through a helper component, so the props only it reads weren't declared:
 * `<Card label="L" />` put `label="L"` on the root. For each prop the
 * component's `@catch` helpers read and its own body doesn't, the component
 * gets a bare read, `props.label;`, which vue-jsx-vapor's props macro sees as
 * it does the read the same body without `@pending` would have. It runs once
 * in setup, which Vue runs untracked, so it adds no dependency, and it is
 * added after the children are rewritten, so `props.children;` stays a plain
 * read.
 *
 * @param {AST.BlockStatement | AST.Expression} body the component's body, rewritten
 * @param {ChildrenReadState} state
 * @returns {AST.Statement[]}
 */
function prop_declaration_reads(body, state) {
	const props_name = state.props_name;
	const wanted = state.helper_prop_reads;
	if (!props_name || !wanted?.size) return [];
	/** @type {PropReadState} */
	const own = {
		props_name,
		shadowed_names: new Set(),
		reads: new Map(),
		catch_helpers: null,
		seen_helpers: new Set(),
	};
	collect_prop_reads(/** @type {AST.Node} */ (body), own);
	/** @type {AST.Statement[]} */
	const reads = [];
	// Vue camelizes a declared prop's name, so a declared `'data-tone'` would
	// be read as `dataTone`, and `props['data-tone']` would stop finding the
	// attribute it finds now; so would a declared `dataTone` beside it.
	/** @type {Set<string>} */
	const kept_attributes = new Set();
	for (const key of [...wanted.keys(), ...own.reads.keys()]) {
		if (!IDENTIFIER_NAME.test(key)) kept_attributes.add(camelize_prop_name(key));
	}
	for (const [key, computed] of wanted) {
		if (
			own.reads.has(key) ||
			!IDENTIFIER_NAME.test(key) ||
			kept_attributes.has(key) ||
			!is_declarable_prop_name(key)
		) {
			continue;
		}
		reads.push(
			b.stmt(
				computed
					? b.member(b.id(props_name), b.literal(key), true)
					: b.member(b.id(props_name), key),
			),
		);
	}
	return reads;
}

/** A name a property can be read by without a string key. */
const IDENTIFIER_NAME = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200C\u200D]*$/u;

/**
 * The names Vue reserves (it warns that a declared one "is a reserved
 * property" and leaves it an attribute), as `@vue/shared`'s `isReservedProp`
 * lists them.
 */
const RESERVED_PROP_NAMES = new Set([
	'key',
	'ref',
	'ref_for',
	'ref_key',
	'onVnodeBeforeMount',
	'onVnodeMounted',
	'onVnodeBeforeUpdate',
	'onVnodeUpdated',
	'onVnodeBeforeUnmount',
	'onVnodeUnmounted',
]);

/**
 * Whether declaring `name` as a prop keeps what the body reads by it. Not a
 * name Vue reserves, or one starting with `$`, which Vue won't declare either.
 * Not one of Vue's own flags (`__v_isReactive`), which Vapor's props proxy
 * answers `true` for, whatever is passed. Not one every object has
 * (`hasOwnProperty`, `toString`): declared and not passed, it is an own
 * `undefined` in the props the body reads, which hides the method the body
 * calls.
 *
 * @param {string} name
 * @returns {boolean}
 */
function is_declarable_prop_name(name) {
	return (
		!RESERVED_PROP_NAMES.has(name) &&
		!name.startsWith('$') &&
		!name.startsWith('__v_') &&
		!Object.prototype.hasOwnProperty.call(Object.prototype, name)
	);
}

/**
 * The name Vue gives a declared prop (`data-tone` → `dataTone`).
 *
 * @param {string} name
 * @returns {string}
 */
function camelize_prop_name(name) {
	return name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
}

/**
 * @typedef {{
 *   props_name: string,
 *   shadowed_names: Set<string>,
 *   reads: Map<string, boolean>,
 *   catch_helpers: Map<string, AST.FunctionExpression> | null,
 *   seen_helpers: Set<AST.FunctionExpression>,
 * }} PropReadState
 */

/**
 * Collects into `state.reads` the props read by name on `state.props_name`
 * (`props.label`, `props['aria-label']`, with whether the key was a string),
 * where no inner scope declares the name again, as vue-jsx-vapor's props
 * macro finds them. With `state.catch_helpers`, also what the `@catch`
 * helpers rendered with those props read.
 *
 * @param {AST.Node} node
 * @param {PropReadState} state
 * @returns {void}
 */
function collect_prop_reads(node, state) {
	walk(node, state, {
		MemberExpression(member, { state, next }) {
			const key = member.computed
				? member.property.type === 'Literal' && typeof member.property.value === 'string'
					? member.property.value
					: null
				: member.property.type === 'Identifier'
					? member.property.name
					: null;
			if (
				key !== null &&
				member.object.type === 'Identifier' &&
				member.object.name === state.props_name &&
				!state.shadowed_names.has(state.props_name) &&
				!state.reads.has(key)
			) {
				state.reads.set(key, member.computed);
			} else if (!state.shadowed_names.has(state.props_name)) {
				// A read the props macro doesn't see, `(props as any)['data-tone']` or
				// `` props[`data-tone`] ``: what it names isn't declared, but a name
				// Vue would camelize still keeps its camelized name undeclared
				// (`prop_declaration_reads`).
				let object = /** @type {AST.Node} */ (member.object);
				while (
					TS_EXPRESSION_WRAPPERS.has(object.type) ||
					object.type === 'ParenthesizedExpression'
				) {
					object = /** @type {AST.Node} */ (
						/** @type {{ expression: AST.Node }} */ (object).expression
					);
				}
				const property = /** @type {AST.Node} */ (member.property);
				const name =
					key ??
					(member.computed &&
					property.type === 'TemplateLiteral' &&
					property.expressions.length === 0
						? property.quasis[0].value.cooked
						: null);
				if (
					typeof name === 'string' &&
					!IDENTIFIER_NAME.test(name) &&
					object.type === 'Identifier' &&
					object.name === state.props_name &&
					!state.reads.has(name)
				) {
					state.reads.set(name, true);
				}
			}
			next();
		},
		// `<props.Tag />`, which the props macro reads as `props.Tag`.
		JSXMemberExpression(member, { state, next }) {
			if (
				member.object.type === 'JSXIdentifier' &&
				member.object.name === state.props_name &&
				!state.shadowed_names.has(state.props_name) &&
				!state.reads.has(member.property.name)
			) {
				state.reads.set(member.property.name, false);
			}
			next();
		},
		// A type, which the props macro skips and the output erases, except the
		// expressions TypeScript wraps (`as`, `!`, `satisfies`, `<T>x`, `f<T>`).
		_(node, { next }) {
			if (node.type.startsWith('TS') && !TS_EXPRESSION_WRAPPERS.has(node.type)) return;
			next();
		},
		JSXElement(element, { state, next }) {
			const name = element.openingElement.name;
			const helper =
				state.catch_helpers && name.type === 'JSXIdentifier'
					? state.catch_helpers.get(name.name)
					: undefined;
			if (
				helper &&
				!state.shadowed_names.has(state.props_name) &&
				passes_binding(/** @type {ESTreeJSX.JSXElement} */ (element), state.props_name)
			) {
				for (const [key, computed] of catch_helper_prop_reads(
					helper,
					state.props_name,
					state.catch_helpers,
					state.seen_helpers,
				)) {
					if (!state.reads.has(key)) state.reads.set(key, computed);
				}
			}
			next();
		},
		FunctionDeclaration: rewrite_function_shadowed_refs,
		FunctionExpression: rewrite_function_shadowed_refs,
		ArrowFunctionExpression: rewrite_function_shadowed_refs,
		CatchClause: rewrite_head_shadowed_refs,
		ForStatement: rewrite_head_shadowed_refs,
		ForInStatement: rewrite_head_shadowed_refs,
		ForOfStatement: rewrite_head_shadowed_refs,
		SwitchStatement: rewrite_switch_shadowed_refs,
		ClassExpression: rewrite_class_shadowed_refs,
		StaticBlock: rewrite_static_block_shadowed_refs,
		TSEnumDeclaration: rewrite_enum_shadowed_refs,
		BlockStatement(block, context) {
			if (context.path.length === 0) return context.next();
			return rewrite_block_shadowed_refs(block, context);
		},
	});
}

/** The TypeScript nodes that wrap an expression, which a type walk goes into. */
const TS_EXPRESSION_WRAPPERS = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
	'TSInstantiationExpression',
]);

/**
 * What `catch_helper_prop_reads` found for each helper, by the name of the
 * props it reads: a helper renders a nested one from both of its boundaries.
 *
 * @type {WeakMap<AST.FunctionExpression, Map<string, Map<string, boolean>>>}
 */
const catch_helper_prop_read_cache = new WeakMap();

/**
 * The props a `@catch` helper reads on the component's props it gets as
 * `props_name`, also through a helper it renders with them.
 *
 * @param {AST.FunctionExpression} helper
 * @param {string} props_name
 * @param {Map<string, AST.FunctionExpression>} helpers
 * @param {Set<AST.FunctionExpression>} seen
 * @returns {Map<string, boolean>}
 */
function catch_helper_prop_reads(helper, props_name, helpers, seen) {
	let known = catch_helper_prop_read_cache.get(helper);
	const cached = known?.get(props_name);
	if (cached) return cached;
	if (seen.has(helper)) return new Map();
	seen.add(helper);
	try {
		/** @type {PropReadState} */
		const state = {
			props_name,
			shadowed_names: new Set(),
			reads: new Map(),
			catch_helpers: helpers,
			seen_helpers: seen,
		};
		collect_prop_reads(/** @type {AST.Node} */ (helper.body), state);
		if (!known) catch_helper_prop_read_cache.set(helper, (known = new Map()));
		known.set(props_name, state.reads);
		return state.reads;
	} finally {
		seen.delete(helper);
	}
}

/**
 * The names each compile has given a component's slots.
 *
 * @type {WeakMap<TransformContext, Set<string>>}
 */
const slots_names = new WeakMap();

/**
 * The name of a component's slots, `_$_Card_slots`, numbered when a component
 * of the same name took it already (`_$_Card_1_slots`): a component inside
 * another of the same name would otherwise hide the outer one's slots from a
 * read of the outer one's children inside it.
 *
 * @param {string} name the component's name
 * @param {TransformContext} ctx
 * @returns {string}
 */
function unique_slots_name(name, ctx) {
	let names = slots_names.get(ctx);
	if (!names) slots_names.set(ctx, (names = new Set()));
	const base = `${IDENTIFIER_OBFUSCATION_PREFIX}${name.replace(/[^\w$]/g, '_')}`;
	let slots_name = `${base}_slots`;
	for (let index = 1; names.has(slots_name); index++) slots_name = `${base}_${index}_slots`;
	names.add(slots_name);
	return slots_name;
}

/**
 * Rewrites the reads of a component's children in `body` (see
 * `read_children_from_default_slot`).
 *
 * @param {AST.Node} body
 * @param {ChildrenReadState} state
 * @returns {AST.BlockStatement | AST.Expression}
 */
function rewrite_children_reads(body, state) {
	return /** @type {AST.BlockStatement | AST.Expression} */ (
		walk(body, state, {
			ChainExpression(node, { path, state, next }) {
				if (
					node.expression.type === 'MemberExpression' &&
					is_props_children_read(node.expression, path, state)
				) {
					return read_children_or_default_slot(node, path.at(-1), state);
				}
				return next();
			},
			MemberExpression(node, { path, state, next }) {
				if (is_props_children_read(node, path, state)) {
					return read_children_or_default_slot(node, path.at(-1), state);
				}
				return next();
			},
			Property(node, { path, state, next }) {
				const value = node.value;
				if (
					node.shorthand &&
					path.at(-1)?.type === 'ObjectExpression' &&
					value.type === 'Identifier' &&
					is_children_binding(value, state)
				) {
					return {
						...node,
						shorthand: false,
						value: read_children_or_default_slot(value, node, state),
					};
				}
				return next();
			},
			Identifier(node, { path, state, next }) {
				const parent = path.at(-1);
				if (
					is_children_binding(node, state) &&
					parent &&
					// `typeof kids` or a mapped type's key in a type isn't a read.
					!path.some(is_type_node) &&
					is_runtime_reference(node, parent) &&
					!is_written(node, path) &&
					!is_binding_position(node, parent, path.at(-2))
				) {
					return read_children_or_default_slot(node, parent, state);
				}
				return next();
			},
			JSXElement(node, { state, next }) {
				const walked = /** @type {ESTreeJSX.JSXElement} */ (next() ?? node);
				note_catch_helper_prop_reads(walked, state);
				return (
					pass_children_to_catch_helper(walked, state) ?? (walked === node ? undefined : walked)
				);
			},
			FunctionDeclaration: rewrite_function_shadowed_refs,
			FunctionExpression: rewrite_function_shadowed_refs,
			ArrowFunctionExpression: rewrite_function_shadowed_refs,
			CatchClause: rewrite_head_shadowed_refs,
			ForStatement: rewrite_head_shadowed_refs,
			ForInStatement: rewrite_head_shadowed_refs,
			ForOfStatement: rewrite_head_shadowed_refs,
			SwitchStatement: rewrite_switch_shadowed_refs,
			ClassExpression: rewrite_class_shadowed_refs,
			StaticBlock: rewrite_static_block_shadowed_refs,
			TSEnumDeclaration: rewrite_enum_shadowed_refs,
			BlockStatement(node, context) {
				const destructured = children_destructured_in(
					node,
					context.path.length === 0,
					context.state,
				);
				const children_names = destructured.size
					? new Set([...context.state.children_names, ...destructured])
					: context.state.children_names;
				// The component body declares the destructured `children` binding;
				// it cannot redeclare the props parameter or its bindings.
				if (context.path.length === 0) return context.next({ ...context.state, children_names });
				const shadowed_names = new Set(context.state.shadowed_names);
				collect_block_lexical_names(node.body, shadowed_names);
				for (const name of destructured) shadowed_names.delete(name);
				return context.next({ ...context.state, children_names, shadowed_names });
			},
		})
	);
}

/**
 * TypeScript nodes whose children are read at runtime, unlike a type's.
 */
const RUNTIME_TS_NODES = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
	'TSInstantiationExpression',
	'TSEnumDeclaration',
	'TSEnumBody',
	'TSEnumMember',
	'TSModuleDeclaration',
	'TSModuleBlock',
	'TSExportAssignment',
	'TSParameterProperty',
	'TSImportEqualsDeclaration',
	'TSExternalModuleReference',
]);

/**
 * Whether `node` is part of a type, where an identifier is a type's name,
 * `typeof x` or a mapped type's key, not a read.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_type_node(node) {
	return node.type.startsWith('TS') && !RUNTIME_TS_NODES.has(node.type);
}

/**
 * The `children` bindings `block` destructures from the props, as
 * `const { children: kids } = props;`, where `props` is the component's: in
 * a branch, a `@try` or `@catch` body, a `@catch` helper's body or a
 * function, as at the top of the component's body (where
 * `read_children_from_default_slot` takes any of them, as it did). Only a
 * `const` counts here: a nested `var` belongs to the function, and a `let`
 * can be assigned another value, which a read must then render rather than
 * the slot.
 *
 * @param {AST.BlockStatement} block
 * @param {boolean} root the body of the function the walk started at
 * @param {ChildrenReadState} state
 * @returns {Set<string>}
 */
function children_destructured_in(block, root, state) {
	/** @type {Set<string>} */
	const names = new Set();
	const props_name = state.props_name;
	if (!props_name || state.shadowed_names.has(props_name)) return names;
	if (!root) {
		/** @type {Set<string>} */
		const declared = new Set();
		collect_block_lexical_names(block.body, declared);
		if (declared.has(props_name)) return names;
	}
	for (const statement of block.body) {
		if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const') continue;
		for (const declarator of statement.declarations) {
			if (
				declarator.id.type === 'ObjectPattern' &&
				declarator.init?.type === 'Identifier' &&
				declarator.init.name === props_name
			) {
				add_children_binding_names(declarator.id, names);
			}
		}
	}
	return names;
}

/**
 * A `@catch` body beside `@pending` renders through a helper component
 * (`create_module_scoped_error_fallback_component`), which gets the
 * component's props as a prop of the same name. In that component,
 * `props.children` isn't the component's nested children, which vue-jsx-vapor
 * passes as its default slot, and vue-jsx-vapor declares only the props the
 * component reads in its own body, so a `children` prop it reads only there
 * fell through to its root element as an attribute. So where the helper reads
 * the children, the component passes it its slots and its `children` prop,
 * both read here (`{...{ _$_Card_slots, _$_Card_children: props.children }}`),
 * and the helper reads its children as the component does
 * (`read_catch_helper_children`). A helper that renders another such helper
 * which reads them passes them on.
 *
 * @param {ESTreeJSX.JSXElement} node the element, its attributes walked
 * @param {ChildrenReadState} state
 * @returns {ESTreeJSX.JSXElement | null}
 */
function pass_children_to_catch_helper(node, state) {
	const name = node.openingElement.name;
	const props_name = state.props_name;
	if (
		!state.catch_helpers ||
		!props_name ||
		state.shadowed_names.has(props_name) ||
		name.type !== 'JSXIdentifier'
	) {
		return null;
	}
	const helper = state.catch_helpers.get(name.name);
	if (
		!helper ||
		helper.params[0]?.type !== 'ObjectPattern' ||
		!passes_binding(node, props_name) ||
		!catch_helper_reads_children(helper, props_name, state.catch_helpers, state.seen_helpers)
	) {
		return null;
	}
	const slots_name = state.slots_id.name;
	const children_name = slots_name.replace(/_slots$/, '_children');
	state.rewrites.count += 1;
	// Only finding out whether the helper reads them.
	if (!state.catch_helper_children) return null;

	const entries = state.catch_helper_children.get(name.name);
	if (entries) entries.set(slots_name, { props_name, slots_name, children_name });
	else {
		state.catch_helper_children.set(
			name.name,
			new Map([[slots_name, { props_name, slots_name, children_name }]]),
		);
	}
	if (passes_binding(node, slots_name)) return null;
	return {
		...node,
		openingElement: {
			...node.openingElement,
			attributes: spread_modifier_names([
				...node.openingElement.attributes,
				b.jsx_attribute(
					b.jsx_id(slots_name),
					to_jsx_expression_container(clone_identifier(state.slots_id)),
				),
				b.jsx_attribute(
					b.jsx_id(children_name),
					to_jsx_expression_container(b.member(b.id(props_name), 'children')),
				),
			]),
		},
	};
}

/**
 * Records in `state.helper_prop_reads` the props a `@catch` helper that
 * `element` renders reads on the component's props (`prop_declaration_reads`).
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {ChildrenReadState} state
 * @returns {void}
 */
function note_catch_helper_prop_reads(element, state) {
	const name = element.openingElement.name;
	const props_name = state.props_name;
	const helpers = state.catch_helpers;
	const helper = helpers && name.type === 'JSXIdentifier' ? helpers.get(name.name) : undefined;
	if (
		!helpers ||
		!helper ||
		!props_name ||
		!state.helper_prop_reads ||
		state.shadowed_names.has(props_name) ||
		!passes_binding(element, props_name)
	) {
		return;
	}
	for (const [key, computed] of catch_helper_prop_reads(helper, props_name, helpers, new Set())) {
		if (!state.helper_prop_reads.has(key)) state.helper_prop_reads.set(key, computed);
	}
}

/**
 * Whether the helper `element` gets the binding `name` under its own name,
 * as an attribute or in the spread of names vue-jsx-vapor would change
 * (`spread_modifier_names`). A `@for` row's lowering can pass another value
 * under the same name, which isn't the component's.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {string} name
 * @returns {boolean}
 */
function passes_binding(element, name) {
	return element.openingElement.attributes.some((attribute) => {
		if (attribute.type === 'JSXAttribute') {
			return (
				attribute.name.type === 'JSXIdentifier' &&
				attribute.name.name === name &&
				attribute.value?.type === 'JSXExpressionContainer' &&
				attribute.value.expression.type === 'Identifier' &&
				attribute.value.expression.name === name
			);
		}
		const argument = /** @type {AST.Expression} */ (attribute.argument);
		return (
			argument.type === 'ObjectExpression' &&
			has_metadata_flag(argument, VUE_MODIFIER_SPREAD) &&
			argument.properties.some(
				(property) =>
					property.type === 'Property' &&
					!property.computed &&
					get_static_name(property.key) === name &&
					property.value.type === 'Identifier' &&
					property.value.name === name,
			)
		);
	});
}

/**
 * Whether the `@catch` helper `helper` reads the children of the component
 * whose props it gets as `props_name`, where its scope doesn't declare the
 * name again, also through a helper it renders.
 *
 * @param {AST.FunctionExpression} helper
 * @param {string} props_name
 * @param {Map<string, AST.FunctionExpression>} helpers
 * @param {Set<AST.FunctionExpression>} [seen]
 * @returns {boolean}
 */
function catch_helper_reads_children(helper, props_name, helpers, seen = new Set()) {
	let known = catch_helper_reads.get(helper);
	const cached = known?.get(props_name);
	if (cached !== undefined) return cached;
	if (seen.has(helper)) return false;
	seen.add(helper);
	try {
		/** @type {ChildrenReadState} */
		const state = {
			...children_read_state(
				props_name,
				`${IDENTIFIER_OBFUSCATION_PREFIX}slots`,
				`${IDENTIFIER_OBFUSCATION_PREFIX}children`,
			),
			catch_helpers: helpers,
			seen_helpers: seen,
		};
		rewrite_children_reads(/** @type {AST.Node} */ (helper.body), state);
		const reads = state.rewrites.count > 0;
		if (!known) catch_helper_reads.set(helper, (known = new Map()));
		known.set(props_name, reads);
		return reads;
	} finally {
		seen.delete(helper);
	}
}

/**
 * What `catch_helper_reads_children` found for each helper, by the name of the
 * props it reads the children through: a helper renders a nested one twice,
 * from both of its boundaries.
 *
 * @type {WeakMap<AST.FunctionExpression, Map<string, boolean>>}
 */
const catch_helper_reads = new WeakMap();

/**
 * The state that reads the children of a component, whose props a `@catch`
 * helper gets as `props_name`, through the slots and `children` prop the
 * component passes it.
 *
 * @param {string} props_name
 * @param {string} slots_name
 * @param {string} children_name
 * @returns {ChildrenReadState}
 */
function children_read_state(props_name, slots_name, children_name) {
	return {
		props_name,
		children_names: new Set(),
		children_defaults: new Map(),
		shadowed_names: new Set(),
		slots_id: create_generated_identifier(slots_name),
		children_prop_id: create_generated_identifier(children_name),
		catch_helpers: null,
		catch_helper_children: null,
		seen_helpers: undefined,
		rewrites: { count: 0 },
	};
}

/**
 * Gives each `@catch` helper that a component passes its children to (see
 * `pass_children_to_catch_helper`) the two props, and reads its children as
 * the component does: `_$_Card_slots.default?.() ?? _$_Card_children`. A
 * helper that such a helper passes them on to can come earlier in the
 * module: it gets them in the next round.
 *
 * @param {AST.Program} program
 * @param {TransformContext} ctx
 * @returns {void}
 */
function read_catch_helper_children(program, ctx) {
	const found = catch_helper_children.get(ctx);
	const helpers = catch_helpers.get(ctx);
	if (!found?.size || !helpers) return;
	/** @type {Set<string>} */
	const done = new Set();
	for (;;) {
		const before = done.size;
		const walked = walk(/** @type {AST.Node} */ (program), null, {
			FunctionExpression(node, { next }) {
				// The helpers declared inside it first.
				const fn = /** @type {AST.FunctionExpression} */ (next() ?? node);
				const entries =
					has_metadata_flag(fn, VUE_CATCH_HELPER) && fn.id ? found.get(fn.id.name) : null;
				let result = fn;
				for (const entry of entries?.values() ?? []) {
					const key = fn.id?.name + ' ' + entry.slots_name;
					if (done.has(key)) continue;
					done.add(key);
					result = read_children_in_catch_helper(result, entry, helpers, found);
				}
				return result === node ? undefined : result;
			},
		});
		program.body = /** @type {AST.Program} */ (walked).body;
		if (done.size === before) return;
	}
}

/**
 * `fn`, a `@catch` helper, with the props `entry` names added and its
 * children read through them.
 *
 * @param {AST.FunctionExpression} fn
 * @param {CatchHelperChildren} entry
 * @param {Map<string, AST.FunctionExpression>} helpers
 * @param {Map<string, Map<string, CatchHelperChildren>>} found
 * @returns {AST.FunctionExpression}
 */
function read_children_in_catch_helper(fn, entry, helpers, found) {
	const param = fn.params[0];
	if (param?.type !== 'ObjectPattern') return fn;
	/** @type {ChildrenReadState} */
	const state = {
		...children_read_state(entry.props_name, entry.slots_name, entry.children_name),
		catch_helpers: helpers,
		catch_helper_children: found,
	};
	const body = /** @type {AST.BlockStatement} */ (
		rewrite_children_reads(/** @type {AST.Node} */ (fn.body), state)
	);
	const names = [entry.slots_name, entry.children_name];
	const properties = [
		...param.properties,
		...names.map((name) => b.assignment_prop(b.id(name), b.id(name), false, true)),
	];
	// A helper declared inside another function names the type of its props.
	const annotation = param.typeAnnotation?.typeAnnotation;
	const typeAnnotation =
		annotation?.type === 'TSTypeLiteral'
			? b.ts_type_annotation(
					b.ts_type_literal([
						...annotation.members,
						...names.map((name) =>
							b.ts_property_signature(b.id(name), b.ts_type_annotation(b.ts_keyword_type('any'))),
						),
					]),
				)
			: param.typeAnnotation;
	return {
		...fn,
		params: [{ ...param, properties, typeAnnotation }, ...fn.params.slice(1)],
		body,
	};
}

/**
 * @typedef {{
 *   props_name: string | null,
 *   children_names: Set<string>,
 *   children_defaults: Map<string, AST.Expression>,
 *   shadowed_names: Set<string>,
 *   slots_id: AST.Identifier,
 *   children_prop_id: AST.Identifier | null,
 *   catch_helpers: Map<string, AST.FunctionExpression> | null,
 *   catch_helper_children: Map<string, Map<string, CatchHelperChildren>> | null,
 *   seen_helpers?: Set<AST.FunctionExpression>,
 *   helper_prop_reads?: Map<string, boolean> | null,
 *   rewrites: { count: number },
 * }} ChildrenReadState
 */

/**
 * @param {AST.ObjectPattern} pattern
 * @param {Set<string>} names
 * @returns {void}
 */
function add_children_binding_names(pattern, names) {
	for (const property of pattern.properties) {
		if (property.type !== 'Property' || property.computed) continue;
		if (get_static_name(property.key) !== 'children') continue;
		const value =
			property.value.type === 'AssignmentPattern' ? property.value.left : property.value;
		if (value.type === 'Identifier') names.add(value.name);
	}
}

/**
 * Drop the default of a destructured `children` parameter (`{ children = x }`)
 * and record it, so a read can fall back from the slot to the prop to the
 * default. Left in place, vue-jsx-vapor would turn it into the prop's default,
 * which would hide the slot.
 *
 * @param {AST.ObjectPattern} pattern
 * @param {Map<string, AST.Expression>} defaults
 * @returns {AST.ObjectPattern}
 */
function remove_children_defaults(pattern, defaults) {
	let changed = false;
	const properties = pattern.properties.map((property) => {
		if (
			property.type !== 'Property' ||
			property.computed ||
			get_static_name(property.key) !== 'children' ||
			property.value.type !== 'AssignmentPattern' ||
			property.value.left.type !== 'Identifier'
		) {
			return property;
		}
		changed = true;
		defaults.set(property.value.left.name, property.value.right);
		return { ...property, value: property.value.left };
	});
	return changed ? { ...pattern, properties } : pattern;
}

/**
 * @param {AST.Identifier} node
 * @param {AST.Node} parent
 * @param {AST.Node | undefined} grandparent
 * @returns {boolean}
 */
function is_binding_position(node, parent, grandparent) {
	return (
		(parent.type === 'VariableDeclarator' && parent.id === node) ||
		(parent.type === 'Property' && grandparent?.type === 'ObjectPattern') ||
		parent.type === 'ArrayPattern' ||
		parent.type === 'RestElement' ||
		parent.type === 'CatchClause' ||
		(parent.type === 'AssignmentPattern' && parent.left === node)
	);
}

/**
 * @param {AST.MemberExpression} node
 * @param {AST.Node[]} path the nodes around `node`, innermost last
 * @param {ChildrenReadState} state
 * @returns {boolean}
 */
function is_props_children_read(node, path, state) {
	return (
		!!state.props_name &&
		!state.shadowed_names.has(state.props_name) &&
		node.object.type === 'Identifier' &&
		node.object.name === state.props_name &&
		(node.computed
			? node.property.type === 'Literal' && node.property.value === 'children'
			: node.property.type === 'Identifier' && node.property.name === 'children') &&
		!is_written(node, path)
	);
}

/**
 * @param {AST.Identifier} node
 * @param {ChildrenReadState} state
 * @returns {boolean}
 */
function is_children_binding(node, state) {
	return state.children_names.has(node.name) && !state.shadowed_names.has(node.name);
}

/** Expressions an assignment's or `delete`'s target can be wrapped in. */
const TRANSPARENT_TARGET_WRAPPERS = new Set([
	'ChainExpression',
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
	'ParenthesizedExpression',
]);

/**
 * Whether `node` is written rather than read: an assignment's or update's
 * target, a destructuring target or the operand of `delete`, also through
 * the wrappers TypeScript allows on a target (`(props.children as any) = x`).
 *
 * @param {AST.Node} node
 * @param {AST.Node[]} path the nodes around `node`, innermost last
 * @returns {boolean}
 */
function is_written(node, path) {
	let target = node;
	let index = path.length - 1;
	while (index >= 0 && TRANSPARENT_TARGET_WRAPPERS.has(path[index].type)) {
		target = path[index];
		index -= 1;
	}
	const parent = path[index];
	return (
		is_assignment_target(target, parent, path[index - 1]) ||
		(parent?.type === 'UnaryExpression' && parent.operator === 'delete')
	);
}

/**
 * @param {AST.Node} node
 * @param {AST.Node | undefined} parent
 * @param {AST.Node | undefined} [grandparent]
 * @returns {boolean}
 */
function is_assignment_target(node, parent, grandparent) {
	switch (parent?.type) {
		case 'AssignmentExpression':
		case 'AssignmentPattern':
		case 'ForOfStatement':
		case 'ForInStatement':
			return parent.left === node;
		case 'UpdateExpression':
		// A destructuring assignment's target: `[props.children] = list`.
		case 'ArrayPattern':
		case 'RestElement':
			return true;
		case 'Property':
			return grandparent?.type === 'ObjectPattern' && parent.value === node;
		default:
			return false;
	}
}

/**
 * `_$_Card_slots.default?.() ?? <read>` where the read renders the children,
 * `_$_Card_slots.default ?? <read>` where it only tests them. A destructured
 * default applies to the prop as it did in the pattern, only when the prop is
 * `undefined` (`children === void 0 ? <default> : children`), so an explicit
 * `children={null}` stays `null`.
 *
 * @param {AST.Expression} read
 * @param {AST.Node | undefined} parent
 * @param {ChildrenReadState} state
 * @returns {AST.Expression}
 */
function read_children_or_default_slot(read, parent, state) {
	state.rewrites.count += 1;
	const slot = b.member(clone_identifier(state.slots_id), 'default');
	const fallback = read.type === 'Identifier' ? state.children_defaults.get(read.name) : undefined;
	// A `@catch` helper reads the component's `children` prop through the prop
	// the component passes it (`children_prop_id`); a binding it destructures
	// from the component's props holds that prop already, with its default.
	const prop =
		state.children_prop_id && read.type !== 'Identifier'
			? clone_identifier(state.children_prop_id)
			: read.type === 'Identifier' && fallback
				? b.conditional(
						b.binary('===', read, b.unary('void', b.literal(0))),
						clone_ast_node(fallback),
						clone_identifier(read),
					)
				: read;
	return b.logical('??', is_test_position(read, parent) ? slot : b.maybe_call(slot), prop);
}

/**
 * Whether only the truthiness or presence of `node` is used: the condition of
 * `?:`, `if` or a loop, the operand of `!`, the left side of `&&` (whose value
 * is used only when it is falsy, and a slot never is), the argument of
 * `Boolean(…)`, or a side of an equality with `null` or `undefined`.
 *
 * @param {AST.Node} node
 * @param {AST.Node | undefined} parent
 * @returns {boolean}
 */
function is_test_position(node, parent) {
	switch (parent?.type) {
		case 'BinaryExpression': {
			if (!['==', '!=', '===', '!=='].includes(parent.operator)) return false;
			const other = parent.left === node ? parent.right : parent.left;
			return (
				(other.type === 'Literal' && other.value === null && !('regex' in other)) ||
				(other.type === 'Identifier' && other.name === 'undefined')
			);
		}
		case 'CallExpression':
			return (
				parent.callee.type === 'Identifier' &&
				parent.callee.name === 'Boolean' &&
				parent.arguments[0] === node
			);
		case 'ConditionalExpression':
		case 'IfStatement':
		case 'WhileStatement':
		case 'DoWhileStatement':
		case 'ForStatement':
			return parent.test === node;
		case 'UnaryExpression':
			return parent.operator === '!';
		case 'LogicalExpression':
			return parent.operator === '&&' && parent.left === node;
		default:
			return false;
	}
}

/**
 * @param {AST.Function} fn
 * @param {AST.Node | undefined} parent
 * @returns {string | null}
 */
function get_function_component_name(fn, parent) {
	if (fn.type !== 'ArrowFunctionExpression' && fn.id?.type === 'Identifier') {
		return fn.id.name;
	}

	if (parent?.type === 'VariableDeclarator' && parent.init === fn) {
		return get_static_name(parent.id);
	}

	if (parent?.type === 'Property' && parent.value === fn) {
		// A getter or setter is no component, and a call can't take its place.
		return parent.kind === 'init' ? get_static_name(parent.key) : null;
	}

	if (parent?.type === 'AssignmentExpression' && parent.right === fn) {
		return get_static_name(parent.left);
	}

	return null;
}

/**
 * @param {AST.Node | undefined} node
 * @returns {string | null}
 */
function get_static_name(node) {
	if (node?.type === 'Identifier') {
		return node.name;
	}
	if (node?.type === 'Literal' && typeof node.value === 'string') {
		return node.value;
	}
	if (node?.type === 'MemberExpression' && !node.computed) {
		return get_static_name(node.property);
	}
	return null;
}

/**
 * @param {AST.FunctionExpression | AST.ArrowFunctionExpression} fn_expression
 * @param {AST.Statement[]} generated_helpers
 * @param {AST.Statement[]} generated_statics
 * @returns {AST.CallExpression}
 */
function create_define_vapor_component_call(fn_expression, generated_helpers, generated_statics) {
	const call = b.call('defineVaporComponent', fn_expression);
	Object.assign(call.metadata, {
		generated_helpers,
		generated_statics,
	});
	return call;
}

/**
 * @param {AST.ForOfStatement} node
 * @param {AST.Pattern[]} loop_params
 * @param {AST.Statement[]} body_statements
 * @param {TransformContext} transform_context
 * @param {(() => AST.Statement[]) | null} get_empty_statements
 * @returns {ESTreeJSX.JSXExpressionContainer | null}
 */
function render_for_of_as_vapor_for(
	node,
	loop_params,
	body_statements,
	transform_context,
	get_empty_statements,
) {
	if (body_statements.length !== 1) {
		return null;
	}

	const statement = body_statements[0];
	if (statement?.type !== 'ReturnStatement' || !statement.argument) {
		return null;
	}

	const rendered = statement.argument;
	const key_expression = node.key
		? clone_ast_node(node.key)
		: (find_jsx_key_expression(rendered) ?? (node.index ? clone_ast_node(node.index) : null));
	const pattern_reads_index = for_of_pattern_reads_index(loop_params[0], node.index);

	// A keyed loop renders through `VaporFor` even when its body can skip a row
	// or it has `@empty`, so its rows move with their keys (#178). The shared
	// lowering keeps such a loop without a key; one that awaits or yields, which
	// it suspends the template's closures for; one whose head destructures in a
	// way that runs code, which `getKey` and the row would each run; and one
	// whose row renders through an IIFE (`@switch`), which a row slot runs once
	// and which can return `null`.
	if (
		(node.empty || expression_can_skip_rendering(rendered)) &&
		(!key_expression ||
			suspends(node) ||
			destructuring_runs_code(loop_params[0]) ||
			!is_vapor_for_row(rendered) ||
			// A `@switch` row with `@empty` stays where #1378 left it, which
			// renders on the server.
			is_lowered_switch(rendered))
	) {
		// A default in the head's pattern that reads the index can't be read in
		// the parameters, where the index comes second. The shared lowering
		// destructures the item in the callback.
		if (node.empty || pattern_reads_index) {
			return null;
		}
		return render_for_of_as_map_iterable(node, loop_params, rendered, transform_context);
	}

	const row = to_vapor_for_row(rendered, transform_context);
	const slot = key_expression
		? create_keyed_vapor_for_slot(loop_params, row, transform_context)
		: { params: loop_params, body: row, expression: true };
	if (!slot) {
		return null;
	}

	if (is_lowered_switch(rendered) && lowered_switch_statement(rendered).cases.length > 0) {
		// The name `switch_in_fragment` gave the row's `computed`.
		switch_counts.set(transform_context, (switch_counts.get(transform_context) ?? 0) + 1);
		instance_computed_contexts.add(transform_context);
	}

	transform_context.needs_vapor_for = true;
	transform_context.needs_for_items = true;

	if (key_expression) {
		strip_top_level_jsx_keys(slot.rendered ?? slot.body);
	}

	// `VaporFor` reads an array by index and walks other iterables its own way,
	// so it gets the source's items as `for...of` walks them (#1147). With
	// `@empty`, one `computed` walks the source for both the check and the rows.
	const source_items = b.call(FOR_ITEMS_INTERNAL_NAME, clone_ast_node(node.right));
	const items_ref = get_empty_statements ? create_generated_identifier(VAPOR_ITEMS_NAME) : null;
	const attributes = [
		b.jsx_attribute(
			b.jsx_id('in'),
			to_jsx_expression_container(
				items_ref ? create_value_member_expression(items_ref) : source_items,
			),
		),
	];

	if (key_expression) {
		let get_key;
		if (pattern_reads_index) {
			const item = destructure_for_of_item(
				loop_params.map((param) => clone_ast_node(param)),
				/** @type {'const' | 'let' | 'var'} */ (
					/** @type {AST.VariableDeclaration} */ (node.left).kind
				),
			);
			get_key = b.arrow(item.params, b.block([item.declaration, b.return(key_expression)]));
		} else {
			get_key = create_loop_callback(loop_params, key_expression, true);
		}
		attributes.push(b.jsx_attribute(b.jsx_id('getKey'), to_jsx_expression_container(get_key)));
	}

	const vapor_for = b.jsx_element_fresh(
		b.jsx_opening_element(b.jsx_id(VAPOR_FOR_INTERNAL_NAME), attributes),
		b.jsx_closing_element(b.jsx_id(VAPOR_FOR_INTERNAL_NAME)),
		[to_jsx_expression_container(create_loop_callback(slot.params, slot.body, slot.expression))],
	);

	if (!items_ref || !get_empty_statements) {
		return to_jsx_expression_container(vapor_for);
	}

	transform_context.needs_vapor_computed = true;
	const empty_statements = get_empty_statements();
	const empty_return = empty_statements.length === 1 ? empty_statements[0] : null;
	const empty =
		empty_return?.type === 'ReturnStatement' && empty_return.argument
			? to_vapor_branch(empty_return.argument)
			: b.call(
					b.arrow(
						[],
						b.block(empty_statements),
						false,
						undefined,
						has_location(node.empty) ? node.empty : undefined,
					),
				);

	// The choice sits in a fragment, so vue-jsx-vapor makes it a `createIf`:
	// `VaporFor` and its rows stay mounted while the source has items.
	return to_jsx_expression_container(
		b.call(
			b.arrow(
				[],
				b.block([
					b.const(items_ref, b.call(VUE_COMPUTED_INTERNAL_NAME, b.arrow([], source_items))),
					b.return(
						b.jsx_fragment([
							to_jsx_expression_container(
								b.conditional(
									b.binary(
										'===',
										b.member(
											create_value_member_expression(items_ref),
											create_generated_identifier('length'),
										),
										b.literal(0),
									),
									empty,
									vapor_for,
								),
							),
						]),
					),
				]),
			),
		),
	);
}

/**
 * Whether `node` awaits or yields outside a nested function.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function suspends(node) {
	return !!findFirstTopLevelAwait(node, false) || yields(node);
}

/**
 * Whether destructuring `pattern` can run code or read the value more than
 * once in a way that shows: an array pattern walks an iterator, and a default
 * or a computed key evaluates an expression.
 *
 * @param {AST.Pattern | AST.Property['value'] | null | undefined} pattern
 * @returns {boolean}
 */
function destructuring_runs_code(pattern) {
	switch (pattern?.type) {
		case 'ArrayPattern':
		case 'AssignmentPattern':
			return true;
		case 'ObjectPattern':
			return pattern.properties.some((property) =>
				property.type === 'RestElement'
					? destructuring_runs_code(property.argument)
					: property.computed || destructuring_runs_code(property.value),
			);
		case 'RestElement':
			return destructuring_runs_code(pattern.argument);
		default:
			return false;
	}
}

/**
 * Whether a row can render through `VaporFor`: an element or fragment, or a
 * choice of them that `to_vapor_for_row` puts in a fragment.
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_vapor_for_row(node) {
	return (
		is_lowered_switch(node) ||
		node.type === 'JSXElement' ||
		node.type === 'JSXFragment' ||
		node.type === 'ConditionalExpression' ||
		(node.type === 'LogicalExpression' && node.operator === '&&') ||
		(node.type === 'Literal' && node.value === null)
	);
}

/**
 * @param {unknown} node
 * @returns {boolean}
 */
function yields(node) {
	if (Array.isArray(node)) return node.some(yields);
	if (!node || typeof node !== 'object' || isFunctionNode(/** @type {AST.Node} */ (node))) {
		return false;
	}
	if (/** @type {AST.Node} */ (node).type === 'YieldExpression') return true;
	return Object.entries(node).some(
		([key, value]) => key !== 'loc' && key !== 'metadata' && yields(value),
	);
}

/**
 * The row a `VaporFor` slot returns. The slot runs once per row, so a ternary
 * it returns would keep the branch it picked first: a row that picks a branch,
 * or can skip itself, is a fragment around the choice, which vue-jsx-vapor
 * makes a `createIf` that follows its condition, and a `@switch` row is a
 * fragment around its cases (`switch_in_fragment`).
 *
 * @param {AST.Expression} node
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function to_vapor_for_row(node, transform_context) {
	if (is_lowered_switch(node)) {
		return switch_in_fragment(/** @type {AST.CallExpression} */ (node), transform_context);
	}
	if (node.type === 'ConditionalExpression' && !transform_context.typeOnly) {
		// A row's branch with setup statements renders through `TsrxScope`.
		node = scope_statement_branches(node, transform_context);
	}
	if (
		node.type === 'ConditionalExpression' ||
		(node.type === 'LogicalExpression' && node.operator === '&&')
	) {
		return /** @type {AST.Expression} */ (
			/** @type {unknown} */ (b.jsx_fragment([to_jsx_expression_container(to_vapor_branch(node))]))
		);
	}
	return to_vapor_branch(node);
}

/**
 * A branch of a `VaporFor` row or of its `@empty`, where Vapor can't mount
 * `null`: a skipped branch renders an empty fragment.
 *
 * @param {AST.Expression} node
 * @returns {AST.Expression}
 */
function to_vapor_branch(node) {
	if (node.type === 'Literal' && node.value === null) {
		return /** @type {AST.Expression} */ (/** @type {unknown} */ (b.jsx_fragment()));
	}

	if (node.type === 'ConditionalExpression') {
		return {
			...node,
			consequent: to_vapor_branch(node.consequent),
			alternate: to_vapor_branch(node.alternate),
		};
	}

	if (node.type === 'LogicalExpression' && node.operator === '&&') {
		return b.conditional(
			node.left,
			to_vapor_branch(node.right),
			/** @type {AST.Expression} */ (/** @type {unknown} */ (b.jsx_fragment())),
		);
	}

	return node;
}

/**
 * `@switch` on Vue: the shared lowering, an IIFE around a `switch`, marked so
 * a `VaporFor` row that is a `@switch` can render through
 * `switch_in_fragment`, and a host element's child `@switch` through
 * `render_element_switches_as_directives`. A row slot runs once, so the
 * shared IIFE would keep the case it picked first and return `null` when no
 * case matches, which Vapor can't mount. Elsewhere vue-jsx-vapor evaluates
 * the IIFE in an effect, which follows the value but doesn't hydrate.
 *
 * Not marked, so a row or an element's child keeps the IIFE: the type-only output; a `@switch` that
 * awaits or yields; one whose case has setup statements or renders anything
 * but an element, a fragment or a choice of them (a nested `@switch`, a loop
 * through `map_iterable`), which as a branch of its own would render again,
 * components and all, whenever what it reads changes, such as the row's
 * item; and one with more than `MAX_SWITCH_ROW_CASES` cases, whose chain of
 * choices would nest as deep.
 *
 * @param {AST.SwitchStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function render_switch_statement(node, transform_context) {
	const container = switchStatementToJsxChild(node, transform_context);
	const statement =
		container.type === 'JSXExpressionContainer' &&
		container.expression.type === 'CallExpression' &&
		container.expression.callee.type === 'ArrowFunctionExpression' &&
		container.expression.callee.body.type === 'BlockStatement'
			? container.expression.callee.body.body[0]
			: null;
	if (
		!transform_context.typeOnly &&
		statement?.type === 'SwitchStatement' &&
		statement.cases.length <= MAX_SWITCH_ROW_CASES &&
		statement.cases.every(
			(switch_case) =>
				switch_case.consequent.length === 1 &&
				((switch_case.consequent[0].type === 'ReturnStatement' &&
					renders_once(switch_case.consequent[0].argument)) ||
					// A case with setup statements renders through `TsrxScope` where the
					// `@switch` lowers (`case_output`).
					(switch_case.consequent[0].type === 'BlockStatement' &&
						renders_in_scope(switch_case.consequent[0]))),
		) &&
		!suspends(node) &&
		container.type === 'JSXExpressionContainer'
	) {
		/** @type {Record<string, unknown>} */ (
			/** @type {unknown} */ (container.expression.metadata ??= { path: [] })
		)[VAPOR_SWITCH_METADATA] = true;
	}
	return container;
}

/**
 * `@if` on Vue: the shared lowering, marked so that an element's child
 * `@if` without `@else` can become `v-if` elements
 * (`render_element_ifs_as_directives`).
 *
 * @param {AST.IfStatement} node
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXRenderNode}
 */
function render_if_statement(node, transform_context) {
	const container = ifStatementToJsxChild(node, transform_context);
	if (!transform_context.typeOnly && container.type === 'JSXExpressionContainer') {
		/** @type {Record<string, unknown>} */ (
			/** @type {unknown} */ (container.expression.metadata ??= { path: [] })
		)[VAPOR_IF_METADATA] = true;
	}
	return container;
}

/**
 * A choice whose branches with setup statements, the shared lowering's
 * `(() => { …statements; return <p /> })()`, render through `TsrxScope`
 * (`scope_element`), so the statements run once each time the branch
 * mounts. As an IIFE, vue-jsx-vapor evaluates the branch in an effect of its
 * own, which reads what the statements read: whenever that changes, the
 * branch renders again, components and all (#1401, #1402). With
 * `dynamic_tags`, a host element's child, so do branches that are a dynamic
 * tag, through `TsrxFragmentScope` (`is_dynamic_tag_branch`); with
 * `fragments` too, so do branches that render several nodes or text
 * (`fragment_branch_content`).
 *
 * @param {AST.ConditionalExpression} node
 * @param {TransformContext} transform_context
 * @param {boolean} [dynamic_tags]
 * @param {boolean} [fragments]
 * @returns {AST.ConditionalExpression}
 */
function scope_statement_branches(
	node,
	transform_context,
	dynamic_tags = false,
	fragments = false,
) {
	/** @param {AST.Expression} branch */
	const scoped = (branch) => {
		if (branch.type === 'ConditionalExpression') {
			return scope_statement_branches(branch, transform_context, dynamic_tags, fragments);
		}
		if (is_statement_branch(branch)) {
			return scope_element(
				/** @type {AST.ArrowFunctionExpression} */ (
					/** @type {AST.CallExpression} */ (branch).callee
				),
				branch,
				transform_context,
			);
		}
		if (dynamic_tags && is_dynamic_tag_branch(branch)) {
			return scope_element(b.arrow([], branch), branch, transform_context, true);
		}
		const content = fragments ? fragment_branch_content(branch, dynamic_tags) : null;
		return content ? scope_element(content, branch, transform_context, true) : branch;
	};
	const consequent = scoped(node.consequent);
	const alternate = scoped(node.alternate);
	return consequent === node.consequent && alternate === node.alternate
		? node
		: { ...node, consequent, alternate };
}

/**
 * Whether the child at `index` shares a run of adjacent expression children
 * with one that is not a choice (an `@if`, an authored ternary) or a
 * `@switch`. vue-jsx-vapor renders such a run in one `setNodes` effect, so a
 * choice there renders its branch again whenever what that effect reads
 * changes (#1402); a run of choices alone makes each a `createIf` of its own.
 * An authored ternary stays in the run; an `@if` or a `@switch` neighbour
 * ends it, since it may become a `v-if` element, and so does text: vue-jsx-vapor
 * merges text into the run too, but a `v-if` element before text and an
 * expression drops the text when it hydrates. A dynamic tag branch scopes
 * only there: elsewhere its `createIf` already keeps the branch, and a
 * component tag hydrates, which it doesn't in `TsrxFragmentScope` (the
 * fragment's anchor is never inserted).
 *
 * @param {ESTreeJSX.JSXElement['children']} children
 * @param {number} index
 * @returns {boolean}
 */
function beside_expression_child(children, index) {
	return [-1, 1].some((step) => {
		for (let i = index + step; i >= 0 && i < children.length; i += step) {
			const child = children[i];
			if (child.type !== 'JSXExpressionContainer') return false;
			const expression = child.expression;
			if (expression.type === 'JSXEmptyExpression') continue;
			if (is_lowered_switch(/** @type {AST.Expression} */ (expression))) return false;
			if (expression.type !== 'ConditionalExpression') return true;
			if (
				/** @type {Record<string, unknown> | undefined} */ (
					/** @type {unknown} */ (expression.metadata)
				)?.[VAPOR_IF_METADATA]
			) {
				return false;
			}
		}
		return false;
	});
}

/**
 * Whether vue-jsx-vapor renders the expression children of an element with
 * `children` in one `setNodes` call: it does when no child is an element as
 * main lowers them (`has_element_child`) and one is an expression other than
 * a choice (an `@if`, an authored ternary). Text joins that call too. A
 * choice there is a plain value, evaluated in an effect of its own, so it
 * renders its branch again, components and all, whenever anything its
 * condition reads changes, even while the condition holds, and the server's
 * markup for the call doesn't hydrate (#1402). Children of only choices and
 * text each get a `createIf` of their own, and so does every choice once one
 * child is an element.
 *
 * @param {ESTreeJSX.JSXElement['children']} children
 * @param {TransformContext} transform_context
 * @returns {boolean}
 */
function merges_expression_children(children, transform_context) {
	return (
		children.some(
			(child) =>
				child.type === 'JSXExpressionContainer' &&
				child.expression.type !== 'JSXEmptyExpression' &&
				unwrap_expression(/** @type {AST.Node} */ (child.expression)).type !==
					'ConditionalExpression',
		) && !has_element_child(children, transform_context)
	);
}

/**
 * The branches of a host element's `@if` that `render_element_ifs_as_directives`
 * scopes. Where the element's expression children render in one `setNodes`
 * call (`merges`), a branch that renders several nodes or text scopes
 * (`fragment_branch_content`) if every branch of the `@if` then takes `v-if`:
 * the `@if` renders as `v-if` / `v-else-if` / `v-else` elements, and with an
 * element child the element's other choices become `createIf`s too. A
 * dynamic tag branch scopes only right beside an expression child
 * (`dynamic_tags`, `beside_expression_child`). A choice that keeps a branch
 * the scope can't take stays in the effect, as on main, with only its
 * dynamic tags scoped. Elsewhere, where the `@if` is a `createIf` of its
 * own, a branch of several nodes or text scopes only when that `createIf`
 * doesn't hydrate (`keeps_create_if`); otherwise only branches with setup
 * statements scope. Without `fragments`, in a module that hooks
 * `onErrorCaptured`, a fragment doesn't scope: what its elements throw would
 * reach the component's own hook as a child's error, where Vue skips that
 * hook for the component's own.
 *
 * @param {AST.ConditionalExpression} node
 * @param {TransformContext} transform_context
 * @param {boolean} merges
 * @param {boolean} dynamic_tags
 * @param {boolean} fragments
 * @returns {AST.ConditionalExpression}
 */
function scope_element_if(node, transform_context, merges, dynamic_tags, fragments) {
	if (!fragments || (!merges && keeps_create_if(node))) {
		return scope_statement_branches(node, transform_context, dynamic_tags);
	}
	const needs_scope = transform_context.needs_scope;
	const needs_fragment_scope = transform_context.needs_fragment_scope;
	const scoped = scope_statement_branches(node, transform_context, dynamic_tags, true);
	if (if_directive_branches(scoped, true)) return scoped;
	// The fragment scopes made for the branches go unused.
	transform_context.needs_scope = needs_scope;
	transform_context.needs_fragment_scope = needs_fragment_scope;
	return scope_statement_branches(node, transform_context, dynamic_tags);
}

/**
 * Whether an element's `@if` keeps the `createIf` vue-jsx-vapor makes of it
 * where it doesn't share a `setNodes` call (`scope_element_if`): an `@if` /
 * `@else` pair, whose `createIf` hydrates whatever the server rendered for
 * it, or a choice with a branch that has setup statements before a fragment,
 * whose statements would run once per mount in a scope, where the IIFE runs
 * them again whenever what they read changes. Without `@else`, the empty
 * branch is `createNodes(null)`, which doesn't take the `<!---->` the server
 * rendered for a false condition: hydrating that throws `insertBefore` and
 * stops the rest of the component. An `@else if` chain's inner `createIf`
 * doesn't take the fragment the server renders around a later branch: Vue
 * reports a mismatch and renders the branch again. Those scope their
 * branches of several nodes or text, so that the `@if` takes `v-if`, when
 * each such branch renders the same in a scope (`renders_alike_in_scope`):
 * here the branch renders and keeps its state on the client without one.
 *
 * @param {AST.ConditionalExpression} node
 * @returns {boolean}
 */
function keeps_create_if(node) {
	/** @type {AST.Expression[]} */
	const branches = [];
	/** @type {AST.Expression} */
	let choice = node;
	while (choice.type === 'ConditionalExpression') {
		branches.push(choice.consequent);
		choice = choice.alternate;
	}
	branches.push(choice);
	return (
		(branches.length === 2 && !is_null_literal(choice)) ||
		branches.some(
			(branch) =>
				returns_fragment_after_statements(branch) ||
				(branch.type === 'JSXFragment' && !renders_alike_in_scope(branch)),
		)
	);
}

/** Factories whose result, held in a binding, is a component. */
const COMPONENT_FACTORIES = new Set([
	'defineVaporComponent',
	'defineComponent',
	'defineAsyncComponent',
	'defineVaporAsyncComponent',
]);

/**
 * Whether `node`, a branch of several nodes or text, renders the same in a
 * `TsrxFragmentScope` as in the component: nothing in it, as it renders,
 * calls a function (`String()` aside), which could read the current
 * instance (a composable calling `inject` or `provide`, a function that
 * returns a component's name), and each component tag reads a binding that
 * holds a component (`holds_component`). A name vue-jsx-vapor resolves
 * as a string, by name against the current instance, would find what the
 * scope registers, which is nothing. Functions in the branch that it doesn't
 * call as it renders (an event handler, a render prop) don't count; an
 * async IIFE does, since its body runs at once up to its first `await`, and
 * so does an array spread, which runs an iterator. Not seen: a getter, or a
 * `toString` or `valueOf` that a conversion calls, that reads the current
 * instance, and a string a package exports as a component's name.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function renders_alike_in_scope(node) {
	let alike = true;
	walk(node, null, {
		/** @param {AST.Node} fn */
		ArrowFunctionExpression(fn, { path, next }) {
			if (is_called_here(fn, path)) next();
		},
		/** @param {AST.Node} fn */
		FunctionExpression(fn, { path, next }) {
			if (is_called_here(fn, path)) next();
		},
		CallExpression(call, { next }) {
			const callee = /** @type {AST.CallExpression} */ (call).callee;
			if (
				!(
					callee.type === 'Identifier' &&
					callee.name === 'String' &&
					resolve_reference(callee) === null
				) &&
				!(
					(callee.type === 'ArrowFunctionExpression' || callee.type === 'FunctionExpression') &&
					!callee.async &&
					!callee.generator
				)
			) {
				alike = false;
				return;
			}
			next();
		},
		NewExpression() {
			alike = false;
		},
		ArrayPattern() {
			// Array destructuring runs an iterator too.
			alike = false;
		},
		SpreadElement(spread, { path, next }) {
			// An array's spread runs the iterator, which may be anything.
			if (path.at(-1)?.type === 'ArrayExpression') {
				alike = false;
				return;
			}
			next();
		},
		TaggedTemplateExpression() {
			alike = false;
		},
		JSXOpeningElement(opening, { next }) {
			const name = /** @type {ESTreeJSX.JSXOpeningElement} */ (/** @type {unknown} */ (opening))
				.name;
			const root =
				name.type === 'JSXMemberExpression'
					? /** @type {ESTreeJSX.JSXMemberExpression | ESTreeJSX.JSXIdentifier} */ (name.object)
					: name;
			if (
				root.type === 'JSXIdentifier' &&
				!/^[a-z]/.test(name.type === 'JSXIdentifier' ? name.name : 'A')
			) {
				const binding = tag_binding(root);
				if (!binding || !holds_component(binding, name.type === 'JSXMemberExpression')) {
					alike = false;
					return;
				}
			} else if (root.type !== 'JSXIdentifier') {
				alike = false;
				return;
			}
			next();
		},
	});
	return alike;
}

/**
 * Whether `fn`, a function in a branch, runs as the branch renders and
 * mounts: an IIFE, or a callback `ref`.
 *
 * @param {AST.Node} fn
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
function is_called_here(fn, path) {
	const parent = path.at(-1);
	if (parent?.type === 'JSXExpressionContainer') {
		// A callback `ref` runs as the element mounts, in the scope.
		const attribute = /** @type {AST.Node | undefined} */ (path.at(-2));
		return (
			attribute?.type === 'JSXAttribute' &&
			/** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (attribute)).name.name === 'ref'
		);
	}
	return (
		parent?.type === 'CallExpression' &&
		/** @type {AST.CallExpression} */ (parent).callee === fn &&
		!(/** @type {AST.Function} */ (fn).async || /** @type {AST.Function} */ (fn).generator)
	);
}

/**
 * Whether `binding`, which a component tag reads, holds a component: an
 * import from a component module or a package (`imports_component`; an
 * import namespace, for a member tag), or a binding that starts as a
 * component (a function or class, a function or class expression, a call of
 * an imported component factory, another such name), and that no write may
 * give a string (`writes_string`).
 *
 * @param {Binding} binding
 * @param {boolean} member Whether the tag reads a member of it (`<ns.Button>`).
 * @param {Set<Binding>} [following] bindings whose check is under way, against cycles
 * @returns {boolean}
 */
function holds_component(binding, member, following = new Set()) {
	const known = member ? undefined : owner_resolver?.components?.get(binding);
	if (known !== undefined) return known;
	if (following.has(binding)) {
		component_cycles += 1;
		return false;
	}
	const cycles = component_cycles;
	following.add(binding);
	let result = false;
	try {
		const writes = binding.references.filter(written);
		result =
			!(binding.reassigned && !writes.length) &&
			!writes.some((reference) => writes_string(reference, following)) &&
			(binding.declaration_kind === 'import'
				? imports_component(binding, member)
				: !member && is_component_binding(binding, following));
	} finally {
		following.delete(binding);
	}
	// Each binding's answer once per transform, against an exponential walk
	// through aliases; not one cut short by a cycle, which is conservative.
	if (!member && owner_resolver && cycles === component_cycles) {
		(owner_resolver.components ??= new Map()).set(binding, result);
	}
	return result;
}

/** How many times `holds_component` met a binding it was already checking. */
let component_cycles = 0;

/**
 * Whether an import binding comes from where a component would: a package,
 * or a module whose extension is a component file's (`.tsrx`, `.vue`,
 * `.tsx`, `.jsx`). A string a plain module exports (`./names`) would
 * resolve by name. For a member tag (`<ns.Button>`), only a namespace
 * import: a member of a default or named import may be a string
 * (`<Child.name>`).
 *
 * @param {Binding} binding
 * @param {boolean} member
 * @returns {boolean}
 */
function imports_component(binding, member) {
	const declaration = /** @type {AST.ImportDeclaration | null} */ (
		/** @type {unknown} */ (binding.initial)
	);
	const source = declaration?.source?.value;
	if (
		member &&
		declaration?.specifiers.find(({ local }) => local === binding.node)?.type !==
			'ImportNamespaceSpecifier'
	) {
		return false;
	}
	return (
		typeof source === 'string' &&
		(!/^[./]/.test(source) || /\.(tsrx|vue|tsx|jsx)(\?.*)?$/.test(source))
	);
}

/**
 * Whether `binding` starts as a component: a function or class declaration,
 * or a `const` / `let` / `var` whose initializer is a component as a value.
 *
 * @param {Binding} binding
 * @param {Set<Binding>} following
 * @returns {boolean}
 */
function is_component_binding(binding, following) {
	if (binding.declaration_kind === 'function') return true;
	const initial = /** @type {AST.Node | null} */ (binding.initial);
	if (!initial) return false;
	if (initial.type === 'ClassDeclaration' || initial.type === 'FunctionDeclaration') return true;
	// A name destructured out of the initializer holds a part of it.
	const declarator = binding.references.find(({ node }) => node === binding.node)?.path.at(-1);
	if (declarator?.type !== 'VariableDeclarator' || declarator.id !== binding.node) return false;
	return (
		['const', 'let', 'var'].includes(String(binding.declaration_kind)) &&
		is_component_value(initial, following)
	);
}

/**
 * Whether `node` is a branch with setup statements, as the shared lowering
 * renders it (`(() => { …statements; return <>…</> })()`), that returns a
 * fragment.
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function returns_fragment_after_statements(node) {
	if (
		node.type !== 'CallExpression' ||
		node.callee.type !== 'ArrowFunctionExpression' ||
		node.callee.body.type !== 'BlockStatement'
	) {
		return false;
	}
	const last = node.callee.body.body.at(-1);
	return last?.type === 'ReturnStatement' && last.argument?.type === 'JSXFragment';
}

/**
 * Whether one of `children` is an element as main lowers them: an element, a
 * fragment, a `@switch`, a `@try`'s boundary or `Suspense`, which
 * `place_boundaries_as_children` makes an element child later
 * (`is_placed_boundary`), or an `@if` that renders as `v-if` elements
 * (`if_directive_branches`, with a branch with setup statements in
 * `TsrxScope`). vue-jsx-vapor gives each expression child of such an element
 * an anchor of its own, and a choice there is a `createIf`, which keeps its
 * branch and, with a component-valued tag, hydrates; only an element with no
 * element child renders its expression children in one `setNodes` effect.
 * Checking a choice scopes its statement branches, so the flags it sets are
 * put back.
 *
 * @param {ESTreeJSX.JSXElement['children']} children
 * @param {TransformContext} transform_context
 * @param {boolean} [boundaries] Whether a `@try`'s boundary counts. Main's
 *   rule for a dynamic tag branch doesn't count it: scoped there, an element
 *   tag hydrates from every server state, where a `createIf` throws
 *   `insertBefore` on server-off markup.
 * @returns {boolean}
 */
function has_element_child(children, transform_context, boundaries = true) {
	const needs_scope = transform_context.needs_scope;
	const needs_fragment_scope = transform_context.needs_fragment_scope;
	try {
		return children.some((child, index) => {
			if (child.type === 'JSXElement' || child.type === 'JSXFragment') return true;
			if (child.type !== 'JSXExpressionContainer') return false;
			const expression = /** @type {AST.Expression} */ (child.expression);
			if (is_lowered_switch(expression) || (boundaries && is_placed_boundary(expression))) {
				return true;
			}
			return (
				expression.type === 'ConditionalExpression' &&
				!!(
					/** @type {Record<string, unknown> | undefined} */ (
						/** @type {unknown} */ (expression.metadata)
					)?.[VAPOR_IF_METADATA]
				) &&
				!continues_directive_chain(children.slice(index + 1)) &&
				!!if_directive_branches(scope_statement_branches(expression, transform_context), true)
			);
		});
	} finally {
		transform_context.needs_scope = needs_scope;
		transform_context.needs_fragment_scope = needs_fragment_scope;
	}
}

/**
 * Whether `node`, an element's expression child, is what a `@try` renders
 * there and `place_boundaries_as_children` puts among the element's children:
 * its boundary, or its generated `Suspense`.
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_placed_boundary(node) {
	if (node.type !== 'JSXElement') return false;
	const element = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (node));
	const name = element.openingElement.name;
	return (
		(name.type === 'JSXIdentifier' && name.name === ERROR_BOUNDARY_INTERNAL_NAME) ||
		is_generated_suspense(element)
	);
}

/**
 * Whether `node` is a branch that is one dynamic tag (`<{tag}>`). The shared
 * lowering renders it as a fragment whose one child is an IIFE that aliases
 * the tag and returns the element (`tsrx_reactive_block`), which vue-jsx-vapor
 * renders in an effect so the element follows the tag. As a branch beside
 * another expression child, the choice around it rendered in that child's
 * effect, so the branch rendered again, components and all, whenever what the
 * condition reads changed (#1402). In a `TsrxFragmentScope` the fragment
 * renders once per mount of the branch and still follows the tag. Not one
 * that resolves something against the component rendering it, which would
 * get the scope: a `<slot>`, a string `ref` or an owner call (`reads_owner`),
 * a `v-` directive other than `v-show` on the tag (`takes_directive`), or,
 * anywhere in the branch, a custom directive or a `ref` that may be a string
 * (`resolves_in_owner`).
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_dynamic_tag_branch(node) {
	if (node.type !== 'JSXFragment' || node.children.length !== 1) return false;
	if (reads_owner(node) || resolves_in_owner(node)) return false;
	const child = node.children[0];
	const returned =
		child.type === 'JSXExpressionContainer' &&
		child.expression.type === 'CallExpression' &&
		child.expression.callee.type === 'ArrowFunctionExpression' &&
		child.expression.callee.body.type === 'BlockStatement'
			? child.expression.callee.body.body.at(-1)
			: null;
	if (returned?.type !== 'ReturnStatement' || !takes_directive(returned.argument, true)) {
		return false;
	}
	return (
		child.type === 'JSXExpressionContainer' &&
		!!(
			/** @type {Record<string, unknown> | undefined} */ (/** @type {unknown} */ (child.metadata))
				?.tsrx_reactive_block
		) &&
		child.expression.type === 'CallExpression' &&
		child.expression.callee.type === 'ArrowFunctionExpression' &&
		!!(
			/** @type {Record<string, unknown> | undefined} */ (
				/** @type {unknown} */ (child.expression.callee.metadata)
			)?.tsrx_dynamic_wrapper
		)
	);
}

/**
 * Whether every child of `fragment` is an element, text, or a fragment of
 * them. vue-jsx-vapor renders a fragment's own expression child (`<>{name}</>`,
 * a dynamic tag, a nested `@if` or loop) with `createNodes`, which makes new
 * nodes instead of taking the server's: in a `TsrxFragmentScope` the server's
 * text or elements there stay behind, and the branch stops following its
 * condition.
 *
 * @param {{ children: ReadonlyArray<AST.Node | ESTreeJSX.JSXElement['children'][number]> }} fragment
 * @returns {boolean}
 */
function renders_nodes_only(fragment) {
	return fragment.children.every(
		(child) =>
			child.type === 'JSXElement' ||
			child.type === 'JSXText' ||
			(child.type === 'JSXFragment' && renders_nodes_only(child)) ||
			(child.type === 'JSXExpressionContainer' && child.expression.type === 'JSXEmptyExpression'),
	);
}

/**
 * The content a `TsrxFragmentScope` renders for a branch of several nodes or
 * of text: for a fragment (`<><Counter /><b /></>`, `<>offline</>`),
 * `() => <>…</>`; for a branch with setup statements that returns one
 * (`(() => { …statements; return <>…</> })()`), its IIFE's function, so the
 * statements run once each time the branch mounts, as in `TsrxScope`. Its
 * content runs untracked; what the fragment's elements read still updates
 * them. Only a fragment of elements and text (`renders_nodes_only`).
 * `null` for anything else, for a dynamic tag that `is_dynamic_tag_branch`
 * turns down, for a branch that awaits or yields, and for one that resolves
 * something against the component rendering it (`reads_owner`,
 * `resolves_in_owner`, `calls_injection`), which would get the scope.
 *
 * @param {AST.Expression} node
 * @param {boolean} dynamic_tags Whether a dynamic tag after setup statements scopes.
 * @returns {AST.ArrowFunctionExpression | null}
 */
function fragment_branch_content(node, dynamic_tags) {
	if (calls_injection(node)) return null;
	if (node.type === 'JSXFragment') {
		return renders_nodes_only(node) && !reads_owner(node) && !resolves_in_owner(node, true)
			? b.arrow([], node)
			: null;
	}
	if (
		node.type !== 'CallExpression' ||
		node.arguments.length !== 0 ||
		node.callee.type !== 'ArrowFunctionExpression' ||
		node.callee.async ||
		node.callee.body.type !== 'BlockStatement'
	) {
		return null;
	}
	const body = node.callee.body;
	const last = body.body.at(-1);
	if (
		body.body.length < 2 ||
		last?.type !== 'ReturnStatement' ||
		last.argument?.type !== 'JSXFragment' ||
		!(
			(dynamic_tags && is_dynamic_tag_branch(last.argument)) ||
			renders_nodes_only(last.argument)
		) ||
		suspends(body) ||
		reads_owner(body) ||
		resolves_in_owner(body, true)
	) {
		return null;
	}
	return node.callee;
}

/** Calls that read or add to what the current instance provides. */
const INJECTION_CALLS = new Set(['inject', 'provide', 'hasInjectionContext']);

/**
 * Whether `node` calls `inject`, `provide` or `hasInjectionContext`, by name
 * or through a binding that imports or takes it from Vue under another name
 * (`owner_function_name`). A function of the module's own that calls one
 * (a composable) isn't seen, as for `TsrxScope`.
 * In a scope, `inject` would also see what the component rendering the
 * branch provides itself, which Vue skips for that component's own calls,
 * and `provide` would reach only the branch; on the server, where the branch
 * runs in that component, neither changes.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function calls_injection(node) {
	/** @param {string} name */
	const is_injection = (name) => INJECTION_CALLS.has(name);
	let found = false;
	walk(node, null, {
		CallExpression(call, { next }) {
			const name = callee_name(/** @type {AST.CallExpression} */ (call).callee);
			if (name && is_injection(name)) {
				found = true;
				return;
			}
			next();
		},
		Identifier(identifier, { next }) {
			const binding = resolve_reference(/** @type {AST.Identifier} */ (identifier));
			if (binding && owner_function_name(binding, is_injection)) {
				found = true;
				return;
			}
			next();
		},
	});
	return found;
}

/** Directives vue-jsx-vapor compiles itself, without `resolveDirective`. */
const BUILT_IN_DIRECTIVES = new Set([
	'v-show',
	'v-model',
	'v-html',
	'v-text',
	'v-slot',
	'v-slots',
	'v-if',
	'v-else',
	'v-else-if',
	'v-for',
	'v-once',
	'v-memo',
]);

/** Calls whose result is a ref object, which works from any instance. */
const REF_FACTORIES = new Set(['ref', 'shallowRef', 'useTemplateRef']);

/**
 * Whether an element in `node` has an attribute vue-jsx-vapor resolves on
 * the current instance: a custom directive, which it looks up with
 * `resolveDirective` (in the component's own `directives` too), or a `ref`
 * that may be a string, which registers in that instance's template refs
 * (`useTemplateRef`). A `ref` is safe only as a function of one parameter
 * (a second one gets that instance's refs), or as a `const` made by `ref()`,
 * `shallowRef()` or `useTemplateRef()`; a string literal is `reads_owner`'s.
 * So does a component tag that holds a string (`const Local = 'Local';
 * <Local />`), and a `<component is>`: vue-jsx-vapor resolves those by name
 * with `resolveDynamicComponent`, in the component's own `components` too.
 * The component tag and the callback's parameters count only with
 * `fragment`, for a branch that `fragment_branch_content` would scope: a
 * dynamic tag branch keeps #1589's rule, which scoped those.
 *
 * @param {AST.Node} node
 * @param {boolean} [fragment]
 * @returns {boolean}
 */
function resolves_in_owner(node, fragment = false) {
	let found = false;
	walk(node, null, {
		JSXOpeningElement(opening, { next }) {
			const name = /** @type {ESTreeJSX.JSXOpeningElement} */ (/** @type {unknown} */ (opening))
				.name;
			if (
				fragment &&
				name.type === 'JSXIdentifier' &&
				(name.name === 'component' || holds_string(name))
			) {
				found = true;
				return;
			}
			next();
		},
		JSXAttribute(attribute, { next }) {
			const name = /** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (attribute)).name;
			const full = name.type === 'JSXNamespacedName' ? name.namespace.name : String(name.name);
			if (full.startsWith('v-') && !BUILT_IN_DIRECTIVES.has(full.split('_')[0])) {
				found = true;
				return;
			}
			if (full === 'ref' && !is_ref_object(attribute, fragment)) {
				found = true;
				return;
			}
			next();
		},
	});
	return found;
}

/**
 * Whether a component tag's name may hold a string: the binding it reads
 * (`tag_binding`) starts as one (`string_valued`) or is assigned again
 * (`binding_holds_string`). Without the scope analysis, or for a tag it
 * can't place, any binding of that name in the module counts.
 *
 * @param {ESTreeJSX.JSXIdentifier} name
 * @returns {boolean}
 */
function holds_string(name) {
	// vue-jsx-vapor renders a tag that doesn't start with a lowercase letter
	// as a component (`<_Tag />`, `<$Tag />`).
	if (/^[a-z]/.test(name.name)) return false;
	const binding = tag_binding(name);
	if (binding === undefined) return named_string(name.name, new Set());
	return !!binding && binding_holds_string(binding, new Set());
}

/**
 * The binding a JSX tag name reads, which the scope analysis doesn't record
 * as a reference: the name's binding in the innermost scope around the tag.
 * `null` for a global; `undefined` without the scope analysis, or for a tag
 * the transform made.
 *
 * @param {ESTreeJSX.JSXIdentifier} name
 * @returns {Binding | null | undefined}
 */
function tag_binding(name) {
	const position = /** @type {{ start?: unknown }} */ (/** @type {unknown} */ (name)).start;
	if (!owner_resolver || typeof position !== 'number') return undefined;
	/** @type {ScopeInterface | null} */
	let innermost = null;
	let size = Infinity;
	for (const [node, scope] of owner_resolver.analysis.scopes) {
		const { start, end } = /** @type {{ start?: unknown, end?: unknown }} */ (
			/** @type {unknown} */ (node)
		);
		if (
			typeof start === 'number' &&
			typeof end === 'number' &&
			start <= position &&
			position < end &&
			end - start < size
		) {
			innermost = scope;
			size = end - start;
		}
	}
	return (innermost ?? owner_resolver.analysis.scope).get(name.name);
}

/**
 * Whether `binding` may hold a string: it starts as one (`string_valued`),
 * or a write may give it one (`writes_string`): an assignment, also through
 * `!`, `as` or `satisfies` (`Tag! = …`) or a destructuring pattern, or a
 * `for (Tag of …)` / `for (Tag in …)` head. A reassignment the references
 * don't show counts too.
 *
 * @param {Binding} binding
 * @param {Set<Binding | string>} seen bindings and names already followed, against cycles
 * @returns {boolean}
 */
function binding_holds_string(binding, seen) {
	if (seen.has(binding)) return false;
	seen.add(binding);
	const writes = binding.references.filter(written);
	if (binding.reassigned && !writes.length) return true;
	if (writes.some((reference) => writes_string(reference))) return true;
	return !!binding.initial && string_valued(/** @type {AST.Node} */ (binding.initial), seen);
}

/**
 * Whether a write (`written`) may give its binding a string: an assignment
 * of a value that isn't a component (`is_component_value`), a compound
 * assignment other than `||=`, `&&=` and `??=` of one, a destructuring
 * pattern, a `for … in` head, or a `for … of` head over anything but an
 * array of components.
 *
 * @param {{ node: AST.Identifier, path: AST.Node[] }} reference
 * @param {Set<Binding>} [following] bindings whose component check is under way, against cycles
 * @returns {boolean}
 */
function writes_string({ node, path }, following = new Set()) {
	/** @type {AST.Node} */
	let child = node;
	for (let index = path.length - 1; index >= 0; index--) {
		const parent = path[index];
		if (parent.type === 'AssignmentExpression') {
			return (
				child !== node ||
				!['=', '||=', '&&=', '??='].includes(parent.operator) ||
				!is_component_value(/** @type {AST.Node} */ (parent.right), following)
			);
		}
		if (parent.type === 'ForInStatement') return true;
		if (parent.type === 'ForOfStatement') {
			const right = unwrap_expression(/** @type {AST.Node} */ (parent.right));
			return (
				child !== node ||
				right.type !== 'ArrayExpression' ||
				!right.elements.every(
					(element) =>
						!!element &&
						element.type !== 'SpreadElement' &&
						is_component_value(/** @type {AST.Node} */ (element), following),
				)
			);
		}
		if (
			parent.type === 'TSNonNullExpression' ||
			parent.type === 'TSAsExpression' ||
			parent.type === 'TSSatisfiesExpression' ||
			parent.type === 'TSTypeAssertion' ||
			/** @type {{ type: string }} */ (parent).type === 'ParenthesizedExpression'
		) {
			continue;
		}
		// A destructuring pattern: what it gives the binding is unknown.
		child = parent;
	}
	return true;
}

/**
 * Whether `node` is a component as a value: a function or class expression,
 * a call of an imported component factory (`defineVaporComponent(…)`), a
 * name whose binding holds one (`holds_component`), or a choice (`?:`,
 * `||`, `??`) between such values.
 *
 * @param {AST.Node} node
 * @param {Set<Binding>} following
 * @returns {boolean}
 */
function is_component_value(node, following) {
	const value = unwrap_expression(node);
	if (
		value.type === 'ArrowFunctionExpression' ||
		value.type === 'FunctionExpression' ||
		value.type === 'ClassExpression'
	) {
		return true;
	}
	if (value.type === 'CallExpression') return calls_component_factory(value);
	if (value.type === 'ConditionalExpression') {
		return (
			is_component_value(value.consequent, following) &&
			is_component_value(value.alternate, following)
		);
	}
	if (value.type === 'LogicalExpression' && value.operator !== '&&') {
		return is_component_value(value.left, following) && is_component_value(value.right, following);
	}
	if (value.type !== 'Identifier') return false;
	const binding = resolve_reference(value);
	return !!binding && holds_component(binding, false, following);
}

/**
 * Whether `call` calls a component factory (`COMPONENT_FACTORIES`) imported
 * from Vue or vue-jsx-vapor, under any local name (`owner_import`).
 *
 * @param {AST.CallExpression} call
 * @returns {boolean}
 */
function calls_component_factory(call) {
	const callee = /** @type {AST.Node} */ (call.callee);
	if (callee.type !== 'Identifier') return false;
	const binding = resolve_reference(callee);
	const name = binding && owner_import(binding);
	return !!name && COMPONENT_FACTORIES.has(name);
}

/** Wrappers an assignment target can sit in that still write the binding. */
const WRITE_WRAPPERS = new Set([
	'TSNonNullExpression',
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSTypeAssertion',
	'ParenthesizedExpression',
	'ArrayPattern',
	'ObjectPattern',
	'RestElement',
]);

/**
 * Whether a reference writes its binding: it is the target, through
 * wrappers and destructuring patterns, of an assignment or of a
 * `for … of` / `for … in` head.
 *
 * @param {{ node: AST.Identifier, path: AST.Node[] }} reference
 * @returns {boolean}
 */
function written({ node, path }) {
	/** @type {AST.Node} */
	let child = node;
	for (let index = path.length - 1; index >= 0; index--) {
		const parent = path[index];
		if (
			parent.type === 'AssignmentExpression' ||
			parent.type === 'ForOfStatement' ||
			parent.type === 'ForInStatement'
		) {
			return parent.left === child;
		}
		if (
			!WRITE_WRAPPERS.has(parent.type) &&
			!(parent.type === 'AssignmentPattern' && parent.left === child) &&
			!(parent.type === 'Property' && parent.value === child)
		) {
			return false;
		}
		child = parent;
	}
	return false;
}

/**
 * Whether a binding named `name`, in any scope of the module, starts as a
 * string (`string_valued`) or is assigned again: for a name without the
 * scope analysis's binding.
 *
 * @param {string} name
 * @param {Set<Binding | string>} seen bindings and names already followed, against cycles
 * @returns {boolean}
 */
function named_string(name, seen) {
	if (!owner_resolver || seen.has(name)) return false;
	seen.add(name);
	for (const scope of owner_resolver.analysis.scopes.values()) {
		const binding = scope.declarations.get(name);
		if (binding && binding_holds_string(binding, seen)) return true;
	}
	return false;
}

/**
 * Whether `node` may evaluate to a string: a string or template literal, a
 * concatenation, `String(…)`, a choice or a logical expression with such a
 * side, or a name whose binding starts as one.
 *
 * @param {AST.Node} node
 * @param {Set<Binding | string>} seen
 * @returns {boolean}
 */
function string_valued(node, seen) {
	const value = unwrap_expression(node);
	switch (value.type) {
		case 'Literal':
			return typeof value.value === 'string';
		case 'TemplateLiteral':
			return true;
		case 'BinaryExpression':
			return value.operator === '+';
		case 'CallExpression':
			return callee_name(/** @type {AST.Expression} */ (value.callee)) === 'String';
		case 'ConditionalExpression':
			return string_valued(value.consequent, seen) || string_valued(value.alternate, seen);
		case 'LogicalExpression':
			return string_valued(value.left, seen) || string_valued(value.right, seen);
		case 'Identifier': {
			const binding = resolve_reference(/** @type {AST.Identifier} */ (value));
			if (binding === undefined) return named_string(value.name, seen);
			return !!binding && binding_holds_string(binding, seen);
		}
		default:
			return false;
	}
}

/**
 * Whether `body` reads `arguments` outside a nested non-arrow function.
 *
 * @param {AST.Node} body
 * @returns {boolean}
 */
function reads_arguments(body) {
	let found = false;
	walk(body, null, {
		FunctionDeclaration() {},
		FunctionExpression() {},
		Identifier(identifier, { next }) {
			if (/** @type {AST.Identifier} */ (identifier).name === 'arguments') {
				found = true;
				return;
			}
			next();
		},
	});
	return found;
}

/**
 * Whether a `ref` attribute's value is a function that reads only its first
 * argument (at most one parameter, no rest parameter, no `arguments`), or a
 * `const` holding a ref object (`REF_FACTORIES`).
 *
 * @param {AST.Node} attribute
 * @param {boolean} [fragment] Whether the function's parameters count.
 * @returns {boolean}
 */
function is_ref_object(attribute, fragment = false) {
	const value = /** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (attribute)).value;
	if (value?.type !== 'JSXExpressionContainer' || value.expression.type === 'JSXEmptyExpression') {
		return false;
	}
	const expression = unwrap_expression(/** @type {AST.Node} */ (value.expression));
	if (expression.type === 'ArrowFunctionExpression' || expression.type === 'FunctionExpression') {
		return (
			!fragment ||
			(expression.params.length < 2 &&
				!expression.params.some((param) => param.type === 'RestElement') &&
				(expression.type === 'ArrowFunctionExpression' || !reads_arguments(expression.body)))
		);
	}
	if (expression.type !== 'Identifier') return false;
	const binding = resolve_reference(/** @type {AST.Identifier} */ (expression));
	if (!binding || binding.declaration_kind !== 'const') return false;
	const initial = binding.initial && unwrap_expression(/** @type {AST.Node} */ (binding.initial));
	return (
		initial?.type === 'CallExpression' &&
		REF_FACTORIES.has(String(callee_name(/** @type {AST.Expression} */ (initial.callee))))
	);
}

/**
 * Whether `node` is a branch with setup statements, an IIFE whose body ends
 * by returning one element (`renders_in_scope`).
 *
 * @param {AST.Expression} node
 * @returns {boolean}
 */
function is_statement_branch(node) {
	return (
		node.type === 'CallExpression' &&
		node.arguments.length === 0 &&
		node.callee.type === 'ArrowFunctionExpression' &&
		!node.callee.async &&
		node.callee.body.type === 'BlockStatement' &&
		renders_in_scope(node.callee.body)
	);
}

/**
 * Whether a branch or case body can render through `TsrxScope`: statements,
 * then a `return` of one element, and nothing that awaits or yields. A
 * scope's content runs untracked, so it must return an element, whose
 * effects follow what it reads; a choice or a list there would render once.
 *
 * @param {AST.BlockStatement} block
 * @returns {boolean}
 */
function renders_in_scope(block) {
	const last = block.body.at(-1);
	return (
		block.body.length > 1 &&
		last?.type === 'ReturnStatement' &&
		last.argument?.type === 'JSXElement' &&
		!suspends(block) &&
		!reads_owner(block)
	);
}

/**
 * Calls that read or act on the component calling them: its slots,
 * attributes, props and model, template refs, CSS modules, CSS variables (set
 * on its root, from its props), custom-element host, instance, registered
 * components and directives, and exposed value (vue-jsx-vapor's
 * `defineExpose` macro sets it on the current instance), and
 * `onErrorCaptured`, which would stop seeing errors from the component's
 * other content. In a `TsrxScope` they would get the scope,
 * which has none of these, while on the server, where the statements run in
 * the component's setup, they still get the component. A scope doesn't change
 * `useId` (it shares the component's ids), `useCssVars` (a Vapor component
 * doesn't run it), or what runs only on the server (`onServerPrefetch`,
 * `useSSRContext`). Other lifecycle hooks and watchers follow the branch.
 * The DOM and event helpers vue-jsx-vapor's own output calls (`setProp`,
 * `on`, `delegate` and the like) read the current instance only for
 * hydration checks, warnings and the instance an error starts from, whose
 * parent chain still reaches the component.
 */
const OWNER_CALLS = new Set([
	// vue
	'useSlots',
	'useAttrs',
	'useModel',
	'useTemplateRef',
	'useCssModule',
	'useVaporCssVars',
	'useHost',
	'useShadowRoot',
	'useInstanceOption',
	'getCurrentInstance',
	'resolveComponent',
	'resolveDynamicComponent',
	'resolveDirective',
	'onErrorCaptured',
	// vue's render helpers, which resolve a name or a slot, or register a
	// template ref, against the current instance
	'createComponent',
	'createComponentWithFallback',
	'createAssetComponent',
	'createDynamicComponent',
	'createSlot',
	'createTemplateRefSetter',
	'setStaticTemplateRef',
	'setTemplateRefBinding',
	// sets the current owner's scope id on the element
	'createPlainElement',
	// returns the instance it replaces
	'setCurrentInstance',
	// vue-jsx-vapor
	'useProps',
	'useFullProps',
	'defineExpose',
	'h',
]);

/**
 * Modules that export what `OWNER_CALLS` names. A name on the list imported
 * from one of them is an owner function under any local name, and a
 * namespace or default import of one is Vue's namespace (`import * as Vue
 * from 'vue'`). Another name imported from one of them, like an import from
 * any other module, counts by its local name.
 */
const OWNER_SOURCES = new Set([
	'vue',
	'vue-jsx-vapor',
	'@vue-jsx-vapor/runtime',
	'@vue/runtime-core',
	'@vue/runtime-dom',
	'@vue/runtime-vapor',
]);

/**
 * Whether `source` is a module in `OWNER_SOURCES`, or a file of one
 * (`vue/dist/vue.runtime.esm-bundler.js`).
 *
 * @param {unknown} source
 * @returns {boolean}
 */
function is_owner_source(source) {
	const name = String(source);
	return (
		OWNER_SOURCES.has(name) || [...OWNER_SOURCES].some((module) => name.startsWith(module + '/'))
	);
}

/**
 * The scope analysis `compile` made of the program it transforms, and what
 * `find_tainted` works out from it, once per `transform` call, the first
 * time a branch that could scope is checked.
 *
 * @typedef {{
 *   analysis: OwnerAnalysis,
 *   references?: Map<string, Binding | null>,
 *   tainted?: Set<Binding>,
 *   components?: Map<Binding, boolean>,
 * }} OwnerResolver
 */

/** @type {OwnerResolver | null} */
let owner_resolver = null;

/**
 * Whether `node` renders something that vue-jsx-vapor resolves against the
 * component rendering it: a `<slot>`, which renders that component's slot,
 * or a `ref` that is a string, which registers in that component's template
 * refs (`useTemplateRef`); or reads one of `OWNER_CALLS` or Vue's
 * `currentInstance`. In a `TsrxScope` they would resolve against the scope,
 * which has none of these.
 *
 * Names count as before (`by_name`). On top of that, a reference to a binding
 * that holds owner code (`find_tainted`), a global named like an owner
 * function (an auto-import fills it in), and an owner member of Vue's
 * namespace (`Vue[key]`) count too.
 *
 * @param {unknown} node
 * @returns {boolean}
 */
function reads_owner(node) {
	// The branch's statements run in the scope, so a direct owner call there
	// counts, as one in a function does.
	const { bindings, owner } = mentions(/** @type {AST.Node} */ (node), true);
	if (owner) return true;
	const tainted = bindings.size ? find_tainted() : null;
	return [...bindings].some((binding) => tainted?.has(binding));
}

/**
 * Main's rule, by name: a call, `new` or tagged template of anything named in
 * `OWNER_CALLS` (`h()` with a local `h`, `factory.h()`, `props.useModel()`),
 * anything named `currentInstance`, a `<slot>` or a string `ref`
 * (`renders_owner`).
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function by_name(node) {
	if (renders_owner(node)) return true;
	// A call, a `new` and a tagged template each invoke what they name.
	const invoked =
		node.type === 'CallExpression' || node.type === 'NewExpression'
			? node.callee
			: node.type === 'TaggedTemplateExpression'
				? node.tag
				: null;
	if (invoked) {
		const name = callee_name(invoked);
		if (name && OWNER_CALLS.has(name)) return true;
	}
	return (
		(node.type === 'Identifier' && node.name === 'currentInstance') ||
		(node.type === 'MemberExpression' && member_name(node) === 'currentInstance')
	);
}

/**
 * Whether `node` renders a `<slot>`, which renders the slot of the component
 * rendering it, or has a string `ref`, which registers in that component's
 * template refs (`useTemplateRef`).
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function renders_owner(node) {
	if (node.type === 'JSXOpeningElement') {
		const opening = /** @type {ESTreeJSX.JSXOpeningElement} */ (/** @type {unknown} */ (node));
		return opening.name.type === 'JSXIdentifier' && opening.name.name === 'slot';
	}
	if (node.type !== 'JSXAttribute') return false;
	const attribute = /** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (node));
	if (attribute.name.type !== 'JSXIdentifier' || attribute.name.name !== 'ref') return false;
	const ref =
		attribute.value?.type === 'JSXExpressionContainer'
			? attribute.value.expression
			: attribute.value;
	return ref?.type === 'Literal' || ref?.type === 'TemplateLiteral';
}

/**
 * Whether `member` reads an owner function of Vue's namespace: one on the
 * list, or any member, for a computed key.
 *
 * @param {AST.MemberExpression} member
 * @returns {boolean}
 */
function is_owner_member(member) {
	if (!is_namespace(member.object)) return false;
	const name = member_name(member);
	return name === null || is_owner_name(name);
}

/**
 * Whether `node` names a namespace or default import of a module in
 * `OWNER_SOURCES` (`import * as Vue from 'vue'`).
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_namespace(node) {
	const expression = unwrap_expression(node);
	const binding = expression.type === 'Identifier' ? resolve_reference(expression) : null;
	return !!binding && import_kind(binding) === 'namespace';
}

/**
 * The bindings that hold owner code, worked out once per compile:
 * - an owner function imported from a module in `OWNER_SOURCES` under any
 *   name, or taken out of Vue's namespace by an owner key, a computed key or
 *   the rest (`const { useSlots: slots } = Vue`);
 * - a binding something flows into (`flows_into`) that mentions one of these,
 *   a global named like an owner function, an owner member of Vue's
 *   namespace, or what main counts by name (`mentions`);
 * - a function or class whose code mentions one, except a component
 *   (`is_component`), which runs with an instance of its own.
 * Each taint reaches what it flows into through a worklist, so recursion
 * needs nothing special.
 *
 * @returns {Set<Binding>}
 */
function find_tainted() {
	const resolver = /** @type {OwnerResolver} */ (owner_resolver);
	if (resolver.tainted) return resolver.tainted;
	/** @type {Set<Binding>} */
	const tainted = (resolver.tainted = new Set());
	/** @type {Map<Binding, Set<Binding>>} what each binding's taint reaches */
	const reaches = new Map();
	/** @type {Binding[]} */
	const queue = [];
	/** @param {Binding} binding */
	const taint = (binding) => {
		if (tainted.has(binding)) return;
		tainted.add(binding);
		queue.push(binding);
	};
	/** @type {Map<AST.Node, ReturnType<typeof mentions>>} a value each binding of a pattern shares */
	const found_in = new Map();
	for (const scope of resolver.analysis.scopes.values()) {
		for (const binding of scope.declarations.values()) {
			if (import_kind(binding) === 'owner') taint(binding);
			for (const { source, owner } of flows_into(binding)) {
				let found = found_in.get(source);
				if (!found) found_in.set(source, (found = mentions(source)));
				if (owner || found.owner) taint(binding);
				for (const other of found.bindings) {
					if (other === binding) continue;
					let set = reaches.get(other);
					if (!set) reaches.set(other, (set = new Set()));
					set.add(binding);
				}
			}
		}
	}
	while (queue.length) {
		for (const next of reaches.get(/** @type {Binding} */ (queue.pop())) ?? []) taint(next);
	}
	return tainted;
}

/**
 * What an import binds: `'owner'` for a name on the list imported from a
 * module in `OWNER_SOURCES`, `'namespace'` for a namespace or default import
 * of one, `null` otherwise (and for a type import).
 *
 * @param {Binding} binding
 * @returns {'owner' | 'namespace' | null}
 */
function import_kind(binding) {
	const name = owner_import(binding);
	return name === '*' ? 'namespace' : name !== null && is_owner_name(name) ? 'owner' : null;
}

/**
 * The name `binding` imports from a module in `OWNER_SOURCES`, `'*'` for a
 * namespace or default import, or `null` (also for a type import).
 *
 * @param {Binding} binding
 * @returns {string | null}
 */
function owner_import(binding) {
	if (binding.declaration_kind !== 'import') return null;
	const declaration = /** @type {AST.ImportDeclaration} */ (binding.initial);
	if (
		/** @type {{ importKind?: string }} */ (declaration).importKind === 'type' ||
		!is_owner_source(declaration.source.value)
	) {
		return null;
	}
	const specifier = declaration.specifiers.find(({ local }) => local === binding.node);
	if (!specifier || /** @type {{ importKind?: string }} */ (specifier).importKind === 'type') {
		return null;
	}
	if (specifier.type !== 'ImportSpecifier') return '*';
	const imported = specifier.imported;
	return imported.type === 'Identifier' ? imported.name : String(imported.value);
}

/**
 * The name of the owner function of Vue's that `binding` is: an owner
 * import, or a `const` taken out of a namespace import by its name
 * (`const { useAttrs } = Vue`, `const read = Vue.useAttrs`); `null` for
 * anything else. `is_name` picks the names that count.
 *
 * @param {Binding} binding
 * @param {(name: string) => boolean} [is_name]
 * @returns {string | null}
 */
function owner_function_name(binding, is_name = is_owner_name) {
	if (binding.declaration_kind === 'import') {
		const name = owner_import(binding);
		return name !== null && name !== '*' && is_name(name) ? name : null;
	}
	if (binding.declaration_kind !== 'const') return null;
	const path = binding.references.find(({ node }) => node === binding.node)?.path ?? [];
	const [declarator, pattern, property] = [path.at(-3), path.at(-2), path.at(-1)];
	/** @type {string | null} */
	let name = null;
	if (
		property?.type === 'Property' &&
		pattern?.type === 'ObjectPattern' &&
		declarator?.type === 'VariableDeclarator' &&
		declarator.id === pattern &&
		declarator.init &&
		is_namespace(declarator.init)
	) {
		name = property_key(property);
	} else if (
		property?.type === 'VariableDeclarator' &&
		property.id === binding.node &&
		property.init
	) {
		const init = unwrap_expression(property.init);
		if (init.type === 'MemberExpression' && is_namespace(init.object)) name = member_name(init);
	}
	return name !== null && is_name(name) ? name : null;
}

/**
 * What can flow into `binding`, from each place it's declared or written:
 * the value a declaration, an assignment or a loop head gives it, the
 * defaults on the way to it in a pattern, a function's or class's own code,
 * what a write to a member of it stores, and what a storing method called on
 * it is given (`list.push(read)`). `owner` marks an owner function taken out
 * of Vue's namespace.
 *
 * @param {Binding} binding
 * @returns {Array<{ source: AST.Node, owner: boolean }>}
 */
function flows_into(binding) {
	/** @type {Array<{ source: AST.Node, owner: boolean }>} */
	const flows = [];
	const initial = binding.initial;
	if (
		(initial?.type === 'FunctionDeclaration' && !is_component(initial, initial.id?.name ?? null)) ||
		initial?.type === 'ClassDeclaration'
	) {
		flows.push({ source: initial, owner: false });
	}
	for (const { node, path } of binding.references) {
		let child = /** @type {AST.Node} */ (node);
		let index = path.length - 1;
		/** @type {string | null | undefined} the key of the outermost property passed */
		let key;
		let rest = false;
		let member = false;
		// Up through the patterns, members and wrappers the reference is in.
		while (index >= 0) {
			const parent = path[index];
			const in_pattern = path[index - 1]?.type === 'ObjectPattern';
			if (parent.type === 'Property' && parent.value === child && in_pattern) {
				key = property_key(parent);
			} else if (parent.type === 'RestElement') {
				rest ||= in_pattern;
			} else if (parent.type === 'MemberExpression' && parent.object === child) {
				member = true;
			} else if (parent.type === 'CallExpression' && parent.callee === child && member) {
				// A method that stores what it's given (`list.push(read)`) writes to
				// it; what a method returns is another value (`items.map(…)`).
				const method = unwrap_expression(child);
				if (method.type === 'MemberExpression' && STORING_METHODS.has(member_name(method) ?? '')) {
					flows.push({ source: parent, owner: false });
				}
				break;
			} else if (parent.type === 'AssignmentPattern' && parent.left === child) {
				// Its default, given when the value has none.
				flows.push({ source: parent.right, owner: false });
			} else if (
				parent.type !== 'ObjectPattern' &&
				parent.type !== 'ArrayPattern' &&
				!wraps(parent, child)
			) {
				break;
			}
			child = parent;
			index--;
		}
		const parent = path[index];
		/** @type {AST.Node | null | undefined} */
		let value = null;
		if (parent?.type === 'VariableDeclarator' && parent.id === child) {
			const loop = /** @type {{ left?: unknown, right?: AST.Node } | undefined} */ (
				path[index - 2]
			);
			value = parent.init ?? (loop?.left === path[index - 1] ? loop?.right : null);
		} else if (
			(parent?.type === 'AssignmentExpression' ||
				parent?.type === 'ForOfStatement' ||
				parent?.type === 'ForInStatement') &&
			parent.left === child
		) {
			value = parent.right;
		}
		// A component's own code runs under its instance (named as the
		// transform names it, from the declarator).
		const component =
			!!value &&
			parent?.type === 'VariableDeclarator' &&
			value === parent.init &&
			is_component(value, get_function_component_name(/** @type {any} */ (value), parent));
		if (value && !component) {
			// Taken out of Vue's namespace by an owner key, a computed key or the rest.
			const owner =
				child !== node &&
				is_namespace(value) &&
				(rest || key === null || (typeof key === 'string' && is_owner_name(key)));
			flows.push({ source: value, owner });
		}
	}
	return flows;
}

/** The methods of arrays, maps and sets that store what they're given. */
const STORING_METHODS = new Set(['push', 'unshift', 'splice', 'fill', 'set', 'add']);

/**
 * The bindings `node` mentions, and whether it reaches the owner another
 * way: what main counts by name (`by_name`), a global named like an owner
 * function, or an owner member of Vue's namespace. A direct call of Vue's
 * owner function where `node` runs gets that component, and what it returns
 * calls no owner function later, so it mentions only its arguments, unless
 * `node` itself runs later, as a branch does.
 *
 * @param {AST.Node} node
 * @param {boolean} [runs_later] whether `node` runs later, as a branch does
 * @returns {{ bindings: Set<Binding>, owner: boolean }}
 */
function mentions(node, runs_later = false) {
	/** @type {Set<Binding>} */
	const bindings = new Set();
	/** @type {Set<AST.Node>} the functions a component factory is given */
	const component_code = new Set();
	let owner = false;
	/**
	 * @param {unknown} value
	 * @param {AST.Node | null} parent
	 * @param {boolean} deferred inside a function or class of `node`
	 */
	const visit = (value, parent, deferred) => {
		if (Array.isArray(value)) {
			for (const child of value) visit(child, parent, deferred);
			return;
		}
		if (!value || typeof value !== 'object') return;
		const current = /** @type {AST.Node} */ (value);
		// A component's code runs under an instance of its own; what builds it
		// (a factory's other arguments, an options object's values) runs here.
		if (
			component_code.has(current) ||
			((current.type === 'FunctionExpression' || current.type === 'ArrowFunctionExpression') &&
				is_component(current, get_function_component_name(current, parent ?? undefined)))
		) {
			return;
		}
		if (current.type === 'CallExpression' && is_component_factory(current)) {
			// A function it's given as a value, also behind a cast, a choice or
			// nested in its options (`setup`, `computed.title`, `methods`), is
			// the component's own; one called while the options are built isn't.
			/** @param {AST.Node | null} part */
			const collect = (part) => {
				const node = part && unwrap_expression(part);
				if (!node) return;
				if (DEFERRED_TYPES.has(node.type)) return void component_code.add(node);
				/** @type {Array<AST.Node | null>} */
				const values =
					node.type === 'ObjectExpression'
						? node.properties.map((property) =>
								property.type === 'Property' ? /** @type {AST.Node} */ (property.value) : null,
							)
						: node.type === 'ArrayExpression'
							? node.elements
							: node.type === 'ConditionalExpression'
								? [node.consequent, node.alternate]
								: node.type === 'LogicalExpression'
									? [node.left, node.right]
									: [];
				values.forEach(collect);
			};
			current.arguments.forEach(collect);
		}
		// Called where the value is worked out, Vue's owner function gets the
		// component there, and what it returns (its attributes, slots, model or
		// instance) calls no owner function later. Inside a function or class it
		// runs when that's called, which may be in a branch.
		if (!deferred && calls_vue_owner(current)) {
			visit(/** @type {AST.CallExpression} */ (current).arguments, current, false);
			return;
		}
		if (by_name(current)) owner = true;
		if (current.type === 'Identifier' && (!parent || reads_value(current, parent))) {
			const binding = resolve_reference(current);
			if (binding) bindings.add(binding);
			else if (binding === null && is_owner_name(current.name)) owner = true;
		}
		if (current.type === 'MemberExpression' && is_owner_member(current)) owner = true;
		const inner = deferred || DEFERRED_TYPES.has(current.type);
		for (const [key, child] of Object.entries(current)) {
			if (!NOT_OWNER_KEYS.has(key)) visit(child, current, inner);
		}
	};
	visit(node, null, runs_later);
	return { bindings, owner };
}

/** Nodes whose code runs later, when they're called or constructed. */
const DEFERRED_TYPES = new Set([
	'FunctionDeclaration',
	'FunctionExpression',
	'ArrowFunctionExpression',
	'ClassDeclaration',
	'ClassExpression',
]);

/**
 * Whether `node` calls one of Vue's owner functions itself: an owner import
 * under any name, one taken out of a namespace import (`owner_function_name`),
 * a global named like one (an auto-import), or an owner member of Vue's
 * namespace written out (`Vue.useAttrs()`). Not `resolveDirective`, under any
 * name: the directive it returns can be the module's own code, which runs
 * later.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function calls_vue_owner(node) {
	if (node.type !== 'CallExpression') return false;
	const callee = unwrap_expression(node.callee);
	/** @type {string | null} */
	let name = null;
	if (callee.type === 'MemberExpression') {
		if (is_namespace(callee.object)) name = member_name(callee);
	} else if (callee.type === 'Identifier') {
		const binding = resolve_reference(callee);
		name = binding === null ? callee.name : binding ? owner_function_name(binding) : null;
	}
	return name !== null && is_owner_name(name) && name !== 'resolveDirective';
}

/** Keys `reads_owner` doesn't walk: locations, metadata and types. */
const NOT_OWNER_KEYS = new Set([
	'loc',
	'metadata',
	'typeAnnotation',
	'returnType',
	'typeParameters',
	'typeArguments',
	'superTypeParameters',
	'superTypeArguments',
]);

/** The TypeScript wrappers around an expression, which read it. */
const TS_VALUE_WRAPPERS = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
	'TSInstantiationExpression',
]);

/**
 * Whether `child` is the expression `parent` wraps without changing what it
 * reads or writes: parentheses and TypeScript's `as`, `satisfies`, `!`,
 * `<T>` and instantiation.
 *
 * @param {AST.Node} parent
 * @param {AST.Node} child
 * @returns {boolean}
 */
function wraps(parent, child) {
	return (
		(TS_VALUE_WRAPPERS.has(parent.type) ||
			/** @type {{ type: string }} */ (parent).type === 'ParenthesizedExpression') &&
		/** @type {{ expression?: unknown }} */ (parent).expression === child
	);
}

/**
 * Whether `identifier` is read where it is, given its `parent`: not a
 * property name, a label or a type.
 *
 * @param {AST.Identifier} identifier
 * @param {AST.Node} parent
 * @returns {boolean}
 */
function reads_value(identifier, parent) {
	return parent.type.startsWith('TS')
		? wraps(parent, identifier)
		: is_reference(identifier, parent);
}

/**
 * Whether `name` is one of `OWNER_CALLS` or Vue's `currentInstance`.
 *
 * @param {string} name
 * @returns {boolean}
 */
function is_owner_name(name) {
	return OWNER_CALLS.has(name) || name === 'currentInstance';
}

/**
 * The binding `identifier` reads, from the scope analysis (which counts a
 * declaring identifier as a reference too): a `Binding`, `null` for a global,
 * and `undefined` for an identifier the analysis didn't see, such as one the
 * transform made.
 *
 * @param {AST.Identifier} identifier
 * @returns {Binding | null | undefined}
 */
function resolve_reference(identifier) {
	const resolver = owner_resolver;
	if (!resolver || typeof identifier.start !== 'number') return undefined;
	let references = resolver.references;
	if (!references) {
		references = resolver.references = new Map();
		for (const scope of resolver.analysis.scopes.values()) {
			for (const binding of scope.declarations.values()) {
				references.set(reference_key(binding.node), binding);
				for (const reference of binding.references) {
					references.set(reference_key(reference.node), binding);
				}
			}
		}
		// A reference no scope declares reaches the module scope as a global.
		for (const list of resolver.analysis.scope.references.values()) {
			for (const reference of list) {
				const key = reference_key(reference.node);
				if (!references.has(key)) references.set(key, null);
			}
		}
	}
	return references.get(reference_key(identifier));
}

/**
 * @param {AST.Identifier} identifier
 * @returns {string}
 */
function reference_key(identifier) {
	return identifier.start + ':' + identifier.name;
}

/**
 * The name a property's key is written as: `name`, `'name'`, `` [`name`] ``;
 * `null` for a computed one.
 *
 * @param {AST.Property | AST.AssignmentProperty} property
 * @returns {string | null}
 */
function property_key(property) {
	const key = /** @type {AST.Node} */ (property.key);
	if (!property.computed && key.type === 'Identifier') return key.name;
	const node = unwrap_expression(key);
	if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
	if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
		return node.quasis[0]?.value.cooked ?? null;
	}
	return null;
}

/**
 * Whether `call` is Vue's or vue-jsx-vapor's `defineComponent` or
 * `defineVaporComponent`, imported, auto-imported, made by the transform, or
 * a member of Vue's namespace.
 *
 * @param {AST.CallExpression} call
 * @returns {boolean}
 */
function is_component_factory(call) {
	const callee = unwrap_expression(call.callee);
	const name = callee_name(callee);
	if (name !== 'defineVaporComponent' && name !== 'defineComponent') return false;
	if (callee.type === 'MemberExpression') return is_namespace(callee.object);
	if (callee.type !== 'Identifier') return false;
	const binding = resolve_reference(callee);
	return !binding || owner_import(binding) === name;
}

/**
 * Whether `value`, named `name`, is a component Vue renders with an instance
 * of its own, as the transform tells one (`wrap_native_function_component`):
 * a function named with a capital whose body is a template or that returns
 * JSX, or, under any name, what `defineVaporComponent` or `defineComponent`
 * made. What it calls runs under that instance.
 *
 * @param {AST.Node} value
 * @param {string | null} name
 * @returns {boolean}
 */
function is_component(value, name) {
	const call = unwrap_expression(value);
	if (call.type === 'CallExpression') return is_component_factory(call);
	const node = value;
	if (!name || !/^[A-Z]/.test(name)) return false;
	if (
		node.type !== 'FunctionDeclaration' &&
		node.type !== 'FunctionExpression' &&
		node.type !== 'ArrowFunctionExpression'
	) {
		return false;
	}
	if (/** @type {{ type: string }} */ (node.body).type === 'JSXCodeBlock') return true;
	if (node.body.type !== 'BlockStatement') return contains_jsx(node.body);
	let returns_jsx = false;
	walk(/** @type {AST.Node} */ (node.body), null, {
		FunctionDeclaration() {},
		FunctionExpression() {},
		ArrowFunctionExpression() {},
		ReturnStatement(statement) {
			if (contains_jsx(statement.argument)) returns_jsx = true;
		},
	});
	return returns_jsx || returns_local_jsx_binding(node);
}

/**
 * `node` without the parentheses and TypeScript `as`, `satisfies`, `!` and
 * `<T>` wrappers around it, and, for `(0, f)`, the expression a sequence ends
 * with.
 *
 * @param {AST.Node} node
 * @returns {AST.Node}
 */
function unwrap_expression(node) {
	let expression = node;
	while (
		expression.type === 'TSAsExpression' ||
		expression.type === 'TSSatisfiesExpression' ||
		expression.type === 'TSNonNullExpression' ||
		expression.type === 'TSTypeAssertion' ||
		expression.type === 'TSInstantiationExpression' ||
		/** @type {{ type: string }} */ (expression).type === 'ParenthesizedExpression' ||
		expression.type === 'ChainExpression' ||
		expression.type === 'SequenceExpression'
	) {
		expression =
			expression.type === 'SequenceExpression'
				? /** @type {AST.Node} */ (expression.expressions[expression.expressions.length - 1])
				: /** @type {AST.Node} */ (/** @type {{ expression: unknown }} */ (expression).expression);
	}
	return expression;
}

/**
 * The name a call's callee reads, when it is written out: `name`,
 * `object.name` or `object['name']` (`unwrap_expression` around the callee and
 * a computed key).
 *
 * @param {unknown} node
 * @returns {string | null}
 */
function callee_name(node) {
	const callee = unwrap_expression(/** @type {AST.Node} */ (node));
	if (callee.type === 'Identifier') return callee.name;
	return callee.type === 'MemberExpression' ? member_name(callee) : null;
}

/**
 * The property name a member expression reads, when it is written out:
 * `object.name` or `object['name']` (`unwrap_expression` around a computed key).
 *
 * @param {AST.MemberExpression} member
 * @returns {string | null}
 */
function member_name(member) {
	if (!member.computed) {
		return member.property.type === 'Identifier' ? member.property.name : null;
	}
	const property = unwrap_expression(/** @type {AST.Node} */ (member.property));
	if (property.type === 'Literal' && typeof property.value === 'string') return property.value;
	if (property.type === 'TemplateLiteral' && property.expressions.length === 0) {
		return property.quasis[0]?.value.cooked ?? null;
	}
	return null;
}

/**
 * Directives vue-jsx-vapor compiles itself, without `resolveDirective` or a
 * binding named after them: `BUILT_IN_DIRECTIVES`, and the ones it drops or
 * turns into props.
 */
const COMPILED_DIRECTIVES = new Set([...BUILT_IN_DIRECTIVES, 'v-on', 'v-bind', 'v-cloak', 'v-pre']);

/** The attributes of a boundary whose function renders in the boundary. */
const BOUNDARY_CONTENT_ATTRIBUTES = new Set(['content', 'fallback']);

/** The boundaries that render a function attribute in place. */
const BOUNDARY_NAMES = new Set([
	ERROR_BOUNDARY_INTERNAL_NAME,
	FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME,
	PENDING_BODY_INTERNAL_NAME,
]);

/**
 * Resolves each custom directive a `TsrxScope` or `TsrxFragmentScope` branch
 * uses as the same JSX resolves it without the scope, instead of against the
 * scope. vue-jsx-vapor compiles `v-paint` to `resolveDirective('paint')` at
 * the start of the JSX that holds it, against the instance current then. A
 * scope's `__content` is a function the scope runs as its setup, so its JSX
 * resolved against the scope, which registers nothing: a directive the
 * component registered itself (`directives: { paint }`) warned `Failed to
 * resolve directive` and did nothing in the branch.
 *
 * vue-jsx-vapor applies a binding named after a directive (`vPaint` for
 * `v-paint`) in place of resolving it, as Vue's SFC compiler does. So the
 * function that renders the JSX around the scope keeps the instance current
 * at its start (`const _$_owner = scope_owner();`): the component, also for
 * a branch in slot content (vue-jsx-vapor resolves slot content's directives
 * with its author too), or the function a render prop's caller runs. Past
 * the functions that render in place (`renders_in_place`). In the branch,
 * the function that holds the directive's JSX (the scope's content, or an
 * IIFE or a row in it) declares `let vPaint;`, and the JSX becomes
 * `(vPaint = owner_directive(_$_owner, 'paint'), <jsx />)`: it resolves
 * where and when vue-jsx-vapor resolved it, each time that JSX renders, but
 * with the owner.
 *
 * The binding reaches every function below it, so it's left out, and the
 * directive resolves in the branch as before, when it would reach a use of
 * the binding in a function that may render apart (a component or helper
 * declared in the branch, a render prop another component calls, a class
 * member), in a parameter's default, or of another directive name with the
 * same binding (`v-foo-bar` beside `v-fooBar`), or when the module already
 * uses the name (an authored `vPaint` still wins, and nothing is shadowed).
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function resolve_scope_directives(program, transform_context) {
	if (!transform_context.needs_scope && !transform_context.needs_fragment_scope) return;
	/** @type {Set<string>} */
	const used = new Set();
	/**
	 * Each directive use in a scope: the functions (and class bodies) around
	 * it, outermost first; the outermost JSX it is in inside the innermost of
	 * them, with that JSX's parent; and whether it sits outside that
	 * function's body (in a parameter).
	 *
	 * @type {{ binding: string, directive: string, chain: FunctionLink[], root: AST.Node, parent: AST.Node, outside: boolean }[]}
	 */
	const uses = [];
	walk(/** @type {AST.Node} */ (program), null, {
		Identifier(node, { next }) {
			used.add(node.name);
			next();
		},
		JSXIdentifier(node, { next }) {
			used.add(node.name);
			next();
		},
		JSXAttribute(attribute, { path, next }) {
			const directive = custom_directive(attribute);
			const binding = directive && directive_binding(directive);
			if (binding) {
				const chain = function_chain(path);
				if (chain.some((link) => link.scope)) {
					const innermost = chain[chain.length - 1].fn;
					const at = path.indexOf(innermost);
					// The JSX vue-jsx-vapor resolves the directive at the start of:
					// the element, and the elements it is a child of, up to one in
					// an expression (an attribute's value, an expression child).
					let root_at = path.length - 1;
					while (root_at > at && !is_jsx_node(path[root_at])) root_at -= 1;
					while (root_at - 1 > at && is_jsx_node(path[root_at - 1])) root_at -= 1;
					// JSX in an expression or a row in a component's children renders
					// in that component's slot, where vue-jsx-vapor resolves it with
					// the slot's component: left out, as a render prop is. Inside the
					// scope, up to the JSX; and around the scope, from the function
					// whose start keeps the owner, which can't see that component.
					const scope_link = chain.findLast((link) => link.scope);
					const scope_at = path.lastIndexOf(/** @type {AST.Node} */ (scope_link?.fn));
					const owner_link = chain
						.slice(0, chain.indexOf(/** @type {FunctionLink} */ (scope_link)))
						.findLast((link) => !link.in_place);
					const owner_at = owner_link ? path.indexOf(owner_link.fn) : -1;
					const in_slot =
						path
							.slice(scope_at + 1, root_at)
							.some(
								(node, index, between) =>
									is_slot_component(node) &&
									(between[index + 1] ?? path[root_at]) !==
										/** @type {AST.TSRXJSXElement} */ (node).openingElement,
							) || in_slot_expression(path, owner_at, scope_at);
					uses.push({
						binding,
						directive,
						chain,
						root: path[root_at],
						parent: path[root_at - 1],
						outside: in_slot || path[at + 1] !== /** @type {AST.Function} */ (innermost).body,
					});
				}
			}
			next();
		},
	});
	/** @type {(base: string) => string} */
	const unique = (base) => {
		let name = base;
		for (let index = 1; used.has(name); index += 1) name = `${base}_${index}`;
		used.add(name);
		return name;
	};
	/**
	 * For each function that holds a directive's JSX in a scope: per binding,
	 * the directive, the owner, and the JSX to resolve it at.
	 *
	 * @type {Map<AST.Function, Map<string, { directive: string, owner: AST.Function, roots: Map<AST.Node, AST.Node> }>>}
	 */
	const blocks = new Map();
	for (const use of uses) {
		const last = use.chain.length - 1;
		const block = use.chain[last];
		if (!block.in_place || use.outside || taken(used, use.binding, use.directive)) continue;
		const owner = owner_of(use.chain, last);
		if (!owner) continue;
		const fn = /** @type {AST.Function} */ (block.fn);
		let bindings = blocks.get(fn);
		if (!bindings) blocks.set(fn, (bindings = new Map()));
		let entry = bindings.get(use.binding);
		if (!entry) {
			entry = { directive: use.directive, owner, roots: new Map() };
			bindings.set(use.binding, entry);
		}
		entry.roots.set(use.root, use.parent);
	}
	/** @type {Map<AST.Function, string>} */
	const owners = new Map();
	/** @type {{ owner: string, directive: string } | undefined} */
	let locals;
	for (const [fn, bindings] of blocks) {
		/** @type {Map<AST.Node, { parent: AST.Node, assignments: AST.Expression[] }>} */
		const roots = new Map();
		/** @type {string[]} */
		const declared = [];
		for (const [binding, { directive, owner, roots: binding_roots }] of bindings) {
			// Every use the binding reaches: the same directive, in this
			// function's body or in functions that render in place in it.
			const safe = uses.every((use) => {
				const from = use.chain.findIndex((link) => link.fn === fn);
				if (use.binding !== binding || from === -1) return true;
				return (
					use.directive === directive &&
					!use.outside &&
					use.chain.slice(from).every((link) => link.in_place)
				);
			});
			if (!safe) continue;
			locals ??= {
				owner: unique(SCOPE_OWNER_INTERNAL_NAME),
				directive: unique(OWNER_DIRECTIVE_INTERNAL_NAME),
			};
			let owner_name = owners.get(owner);
			if (!owner_name) {
				owner_name = unique(OWNER_INTERNAL_NAME);
				owners.set(owner, owner_name);
				insert_start(owner, b.const(b.id(owner_name), b.call(locals.owner)));
			}
			declared.push(binding);
			for (const [root, parent] of binding_roots) {
				let at = roots.get(root);
				if (!at) roots.set(root, (at = { parent, assignments: [] }));
				at.assignments.push(
					b.assignment(
						'=',
						b.id(binding),
						b.call(locals.directive, b.id(owner_name), b.literal(directive)),
					),
				);
			}
		}
		if (!declared.length) continue;
		for (const [root, { parent, assignments }] of roots) {
			replace_child(
				parent,
				root,
				b.sequence([...assignments, /** @type {AST.Expression} */ (root)]),
			);
		}
		insert_start(
			fn,
			b.declaration(
				'let',
				declared.map((binding) => b.declarator(binding)),
			),
		);
	}
	if (locals) {
		const source = /** @type {VuePlatform} */ (transform_context.platform).imports.scope;
		const estree = /** @type {import('estree').Program} */ (/** @type {unknown} */ (program));
		ensure_named_import(estree, source, 'scope_owner', locals.owner);
		ensure_named_import(estree, source, 'owner_directive', locals.directive);
	}
}

/**
 * @typedef {{ fn: AST.Function | AST.Node, in_place: boolean, scope: boolean, in_body: boolean }} FunctionLink
 * A function around a node, or a class body, whose members run apart:
 * whether it renders in place (`renders_in_place`), whether it is a scope's
 * content, and whether the node is in its body (not a parameter).
 */

/**
 * The functions and class bodies around the node at the end of `path`,
 * outermost first.
 *
 * @param {AST.Node[]} path
 * @returns {FunctionLink[]}
 */
function function_chain(path) {
	/** @type {FunctionLink[]} */
	const chain = [];
	for (let index = 0; index < path.length; index += 1) {
		const node = path[index];
		if (node.type === 'ClassBody') {
			chain.push({ fn: node, in_place: false, scope: false, in_body: true });
			continue;
		}
		if (!is_function(node)) continue;
		const placement = renders_in_place(path, index);
		chain.push({
			fn: /** @type {AST.Function} */ (node),
			in_place: placement !== null,
			scope: placement === 'scope',
			in_body: path[index + 1] === /** @type {AST.Function} */ (node).body,
		});
	}
	return chain;
}

/**
 * The function whose start keeps the instance the scope around
 * `chain[index]` resolves its directives with: the innermost function outside
 * that scope's content that doesn't render in place. Null at a module's top
 * level, in a class body, and where something between `chain[index]` and the
 * scope may render apart: the JSX there isn't the scope's.
 *
 * @param {FunctionLink[]} chain
 * @param {number} index
 * @returns {AST.Function | null}
 */
function owner_of(chain, index) {
	let at = index;
	for (; at >= 0 && !chain[at].scope; at -= 1) {
		if (!chain[at].in_place) return null;
	}
	if (at < 0) return null;
	for (at -= 1; at >= 0; at -= 1) {
		if (!chain[at].in_place) {
			// Its body keeps the owner, which a parameter's default can't see.
			return is_function(chain[at].fn) && chain[at].in_body
				? /** @type {AST.Function} */ (chain[at].fn)
				: null;
		}
	}
	return null;
}

/**
 * How the function at `path[index]` renders, if in place, where the JSX
 * around it renders: `'scope'` for a scope's content
 * (`__content={scope_content(() => …)}`), `'inline'` for an IIFE, a `@for`
 * row (`__map_iterable`'s callback or a `VaporFor` child) or a boundary's
 * `content` or `fallback`. Null for any other function, which may render
 * apart, with another instance current: a component, a helper, a render
 * prop.
 *
 * @param {AST.Node[]} path
 * @param {number} index
 * @returns {'scope' | 'inline' | null}
 */
function renders_in_place(path, index) {
	const node = path[index];
	// A generator's or async function's body runs later, whatever calls it.
	if (/** @type {AST.Function} */ (node).generator || /** @type {AST.Function} */ (node).async) {
		return null;
	}
	const parent = path[index - 1];
	if (parent?.type === 'CallExpression') {
		const callee = /** @type {AST.CallExpression} */ (parent).callee;
		if (callee === node) return 'inline';
		const name = callee.type === 'Identifier' ? callee.name : null;
		if (name === SCOPE_CONTENT_INTERNAL_NAME) {
			const attribute = path[index - 3];
			return attribute?.type === 'JSXAttribute' && is_scope_element(path[index - 5])
				? 'scope'
				: null;
		}
		if (name === MAP_ITERABLE_INTERNAL_NAME) return 'inline';
		return null;
	}
	if (parent?.type === 'JSXExpressionContainer') {
		const holder = path[index - 2];
		if (holder?.type === 'JSXElement' && jsx_name(holder) === VAPOR_FOR_INTERNAL_NAME) {
			return 'inline';
		}
		if (
			holder?.type === 'JSXAttribute' &&
			BOUNDARY_CONTENT_ATTRIBUTES.has(
				String(/** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (holder)).name.name),
			) &&
			BOUNDARY_NAMES.has(String(jsx_name(path[index - 3])))
		) {
			return 'inline';
		}
	}
	return null;
}

/**
 * Whether the module already uses the binding vue-jsx-vapor would apply for
 * a directive, or vue-jsx-vapor applies the directive's own name instead of
 * resolving it (`PAINT` for `v-PAINT`: a name with a capital letter after its
 * first), declared here or not.
 *
 * @param {Set<string>} used
 * @param {string} binding
 * @param {string} directive
 * @returns {boolean}
 */
function taken(used, binding, directive) {
	return used.has(binding) || /^.[A-Z]/.test(directive);
}

/**
 * @param {AST.Node | undefined} node
 * @returns {boolean}
 */
function is_jsx_node(node) {
	return node?.type === 'JSXElement' || node?.type === 'JSXFragment';
}

/**
 * Puts `statement` at the start of `fn`'s body. An expression body becomes
 * a block that returns it.
 *
 * @param {AST.Function} fn
 * @param {AST.Statement} statement
 * @returns {void}
 */
function insert_start(fn, statement) {
	if (fn.body.type !== 'BlockStatement') {
		fn.body = b.block([statement, b.return(/** @type {AST.Expression} */ (fn.body))]);
		/** @type {{ expression?: boolean }} */ (fn).expression = false;
		return;
	}
	fn.body.body.unshift(statement);
}

/**
 * Puts `replacement` where `child` is in `parent`.
 *
 * @param {AST.Node} parent
 * @param {AST.Node} child
 * @param {AST.Node} replacement
 * @returns {void}
 */
function replace_child(parent, child, replacement) {
	const record = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (parent));
	for (const key of Object.keys(record)) {
		const value = record[key];
		if (value === child) {
			record[key] = replacement;
			return;
		}
		if (Array.isArray(value)) {
			const index = value.indexOf(child);
			if (index !== -1) {
				value[index] = replacement;
				return;
			}
		}
	}
}

/**
 * The name of the custom directive a JSX attribute applies (`paint` for
 * `v-paint`, `v-paint:arg` or `v-paint_mod`), or null.
 *
 * @param {AST.Node} attribute
 * @returns {string | null}
 */
function custom_directive(attribute) {
	const name = /** @type {ESTreeJSX.JSXAttribute} */ (/** @type {unknown} */ (attribute)).name;
	const full = name.type === 'JSXNamespacedName' ? name.namespace.name : String(name.name);
	const base = full.split('_')[0];
	return base.startsWith('v-') && !COMPILED_DIRECTIVES.has(base) ? base.slice(2) : null;
}

/**
 * The binding vue-jsx-vapor applies for a directive in place of resolving
 * it: `v`, then each `-`-separated part capitalized (`vPaint`, `vMyDir`),
 * or null where that isn't an identifier.
 *
 * @param {string} directive
 * @returns {string | null}
 */
function directive_binding(directive) {
	const binding =
		'v' +
		directive
			.split('-')
			.filter(Boolean)
			.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
			.join('');
	return /^v[\w$]+$/.test(binding) ? binding : null;
}

/**
 * The name of a JSX element, or of the element a JSX opening element opens.
 *
 * @param {AST.Node | undefined} node
 * @returns {string | null}
 */
function jsx_name(node) {
	const opening =
		node?.type === 'JSXElement'
			? /** @type {AST.TSRXJSXElement} */ (node).openingElement
			: node?.type === 'JSXOpeningElement'
				? /** @type {ESTreeJSX.JSXOpeningElement} */ (/** @type {unknown} */ (node))
				: null;
	return opening?.name.type === 'JSXIdentifier' ? opening.name.name : null;
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_function(node) {
	return (
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression' ||
		node.type === 'FunctionDeclaration'
	);
}

/**
 * Whether `node` is a component element whose children vue-jsx-vapor
 * renders as a slot: any tag but a lower-case one and the compiler's own
 * `VaporFor`, scopes and boundaries.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_slot_component(node) {
	if (node.type !== 'JSXElement') return false;
	const tag = /** @type {AST.TSRXJSXElement} */ (node).openingElement.name;
	// vue-jsx-vapor renders a `Fragment`'s children in place, without a slot.
	if (tag.type === 'JSXMemberExpression') return tag.property.name !== 'Fragment';
	if (tag.type !== 'JSXIdentifier' || /^[a-z]/.test(tag.name) || tag.name === 'Fragment') {
		return false;
	}
	return (
		tag.name !== VAPOR_FOR_INTERNAL_NAME && !is_scope_element(node) && !BOUNDARY_NAMES.has(tag.name)
	);
}

/**
 * Whether the path between `from` and `to` (exclusive) runs from a component
 * element's children through an expression child: JSX there renders in that
 * component's slot. A child that is an element is hoisted to the JSX around
 * the component instead, and an attribute's value is read under the parent.
 *
 * @param {AST.Node[]} path
 * @param {number} from
 * @param {number} to
 * @returns {boolean}
 */
function in_slot_expression(path, from, to) {
	for (let index = from + 1; index < to; index += 1) {
		const node = path[index];
		if (!is_slot_component(node)) continue;
		if (path[index + 1] === /** @type {AST.TSRXJSXElement} */ (node).openingElement) continue;
		for (let below = index + 1; below < to; below += 1) {
			if (path[below].type === 'JSXExpressionContainer' && is_jsx_node(path[below - 1])) {
				return true;
			}
		}
	}
	return false;
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_scope_element(node) {
	const name = jsx_name(node);
	return name === SCOPE_INTERNAL_NAME || name === FRAGMENT_SCOPE_INTERNAL_NAME;
}

/**
 * `<__TsrxScope __content={scope_content(content)} />`: `TsrxScope` runs
 * `content` as its setup, and on the server `scope_content` runs it where
 * the branch is rendered. With `fragment`, `<__TsrxFragmentScope …>`, for
 * content that is a fragment (`TsrxFragmentScope`).
 *
 * @param {AST.ArrowFunctionExpression} content
 * @param {AST.Node} source
 * @param {TransformContext} transform_context
 * @param {boolean} [fragment]
 * @returns {AST.Expression}
 */
function scope_element(content, source, transform_context, fragment = false) {
	if (fragment) transform_context.needs_fragment_scope = true;
	else transform_context.needs_scope = true;
	return /** @type {AST.Expression} */ (
		/** @type {unknown} */ (
			b.jsx_element_fresh(
				b.jsx_opening_element(
					b.jsx_id(fragment ? FRAGMENT_SCOPE_INTERNAL_NAME : SCOPE_INTERNAL_NAME),
					[
						b.jsx_attribute(
							b.jsx_id('__content'),
							to_jsx_expression_container(b.call(SCOPE_CONTENT_INTERNAL_NAME, content)),
						),
					],
					true,
				),
				null,
				[],
				has_location(source) ? source : undefined,
			)
		)
	);
}

/**
 * Renders an element's child `@if` as a `v-if` element, each `@else if` as a
 * `v-else-if` element and its `@else` as a `v-else` element, when each branch
 * is one element (`if_directive_branches`).
 *
 * - Without `@else`, the shared lowering `cond ? <p /> : null` is a
 *   `createIf` whose empty branch vue-jsx-vapor makes `createNodes(null)`,
 *   which doesn't take the `<!---->` the server rendered for a false
 *   condition: hydrating it throws. A `createIf` from `v-if` without
 *   `v-else` hydrates both that `<!---->` and the rendered branch.
 * - With `@else`, `cond ? <p /> : <i />` is the same `createIf` as `v-if` /
 *   `v-else` (the same flags) where the choice is alone. Beside another
 *   expression child, though, vue-jsx-vapor evaluates the ternary in that
 *   child's `setNodes` effect, which renders the branch again whenever what
 *   the condition reads changes (#1402); `v-if` / `v-else` stays a `createIf`.
 *   Only a host element's child: vue-jsx-vapor's server build passes
 *   `v-if` / `v-else` to a component as two children, which `KeepAlive`
 *   rejects ("expects exactly one child component").
 * - With `@else if`, the nested ternary renders again beside an expression
 *   child, as above. Alone, its inner `createIf` doesn't hydrate the
 *   fragment vue-jsx-vapor's server build renders around a later branch:
 *   Vue reports a mismatch and renders the branch again. `v-else-if`
 *   branches are rendered without that fragment and hydrate. Also only a
 *   host element's child.
 *
 * A choice followed by an element with its own `v-else` or `v-else-if`,
 * past any other children, keeps the shared lowering: that element would
 * join the new `v-if` instead of the one before it.
 *
 * A branch with setup statements is one element once it renders through
 * `TsrxScope`; where the element's expression children render in one
 * `setNodes` call, so is a branch of several nodes, of text, or a dynamic
 * tag, through `TsrxFragmentScope` (`scope_element_if`), and elsewhere a
 * branch of several nodes or text of an `@if` without `@else` or with
 * `@else if` (`keeps_create_if`).
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function render_element_ifs_as_directives(program, transform_context) {
	const fragments = !hooks_error_capture(program);
	const walked = /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), null, {
			JSXElement(node, { next }) {
				const element = /** @type {ESTreeJSX.JSXElement} */ (
					/** @type {unknown} */ (next() ?? node)
				);
				// A host element's branch with setup statements renders through
				// `TsrxScope`. A component's child keeps its IIFE: the component may
				// be a `KeepAlive`, whose `include` / `exclude` match its child's
				// name, which a scope would replace; so does a `<template>`'s, whose
				// child is a slot's.
				const opening = element.openingElement;
				const host =
					!is_component_like_element(
						/** @type {AST.TSRXJSXElement} */ (/** @type {unknown} */ (element)),
					) &&
					!(
						opening.name.type === 'JSXIdentifier' &&
						['template', 'slot', 'component'].includes(opening.name.name)
					);
				const merges = host && merges_expression_children(element.children, transform_context);
				const dynamic_merges =
					host && !has_element_child(element.children, transform_context, false);
				/** @param {boolean} fragments_here */
				const lower = (fragments_here) => {
					let changed = false;
					/** @type {ESTreeJSX.JSXElement['children']} */
					const children = [];
					element.children.forEach((original, index) => {
						const scoped =
							host &&
							original.type === 'JSXExpressionContainer' &&
							original.expression.type === 'ConditionalExpression' &&
							/** @type {Record<string, unknown> | undefined} */ (
								/** @type {unknown} */ (original.expression.metadata)
							)?.[VAPOR_IF_METADATA]
								? scope_element_if(
										original.expression,
										transform_context,
										merges,
										dynamic_merges && beside_expression_child(element.children, index),
										fragments_here,
									)
								: null;
						const child =
							scoped && original.type === 'JSXExpressionContainer' && scoped !== original.expression
								? { ...original, expression: scoped }
								: original;
						if (child !== original) changed = true;
						const branches =
							child.type === 'JSXExpressionContainer' &&
							child.expression.type !== 'JSXEmptyExpression' &&
							!continues_directive_chain(element.children.slice(index + 1))
								? if_directive_branches(
										/** @type {AST.Expression} */ (child.expression),
										!is_component_like_element(/** @type {AST.TSRXJSXElement} */ (element)),
									)
								: null;
						if (!branches) {
							children.push(child);
							return;
						}
						changed = true;
						branches.branches.forEach((branch, branch_index) => {
							children.push(
								with_directive(branch.element, branch_index ? 'v-else-if' : 'v-if', branch.test),
							);
						});
						if (branches.else) children.push(with_directive(branches.else, 'v-else'));
					});
					return { children, changed };
				};
				const needs_scope = transform_context.needs_scope;
				const needs_fragment_scope = transform_context.needs_fragment_scope;
				let { children, changed } = lower(fragments);
				// Where the expression children merge, a fragment branch's `v-if`
				// makes the element's other choices `createIf`s. One with an empty,
				// text or fragment branch throws `insertBefore` on server markup and
				// stops the rest of the component hydrating, where in the merged
				// `setNodes` call it stayed silent: keep the element as main lowers
				// it. One whose branches are all plain elements hydrates
				// (`hydrates_as_choice`). Elsewhere every choice is a `createIf`
				// already, or, behind a sequence, a `setNodes` value of its own,
				// which the `v-if` leaves as it was.
				if (
					fragments &&
					merges &&
					children.some(
						(child) =>
							child.type === 'JSXExpressionContainer' &&
							child.expression.type !== 'JSXEmptyExpression' &&
							unwrap_expression(/** @type {AST.Node} */ (child.expression)).type ===
								'ConditionalExpression' &&
							!hydrates_as_choice(/** @type {AST.Node} */ (child.expression)),
					)
				) {
					transform_context.needs_scope = needs_scope;
					transform_context.needs_fragment_scope = needs_fragment_scope;
					({ children, changed } = lower(false));
				}
				return changed
					? /** @type {AST.Node} */ (/** @type {unknown} */ ({ ...element, children }))
					: undefined;
			},
		})
	);
	program.body = walked.body;
}

/**
 * `node` without the wrappers vue-jsx-vapor looks through when it decides
 * whether an expression child is a choice: `as`, `satisfies`, `!`, `<T>`,
 * an instantiation and parentheses. Not a sequence (`(0, c ? a : b)`), which
 * it renders with `setNodes`.
 *
 * @param {AST.Node} node
 * @returns {AST.Node}
 */
function unwrap_type_expression(node) {
	let expression = node;
	while (
		expression.type === 'TSAsExpression' ||
		expression.type === 'TSSatisfiesExpression' ||
		expression.type === 'TSNonNullExpression' ||
		expression.type === 'TSTypeAssertion' ||
		expression.type === 'TSInstantiationExpression' ||
		/** @type {{ type: string }} */ (expression).type === 'ParenthesizedExpression'
	) {
		expression = /** @type {AST.Node} */ (
			/** @type {{ expression: unknown }} */ (expression).expression
		);
	}
	return expression;
}

/**
 * Whether a choice left beside a converted `@if` hydrates as the `createIf`
 * vue-jsx-vapor makes of it: each branch, through nested choices, is a plain
 * element (`c ? <em /> : <strong />`). An empty branch (`null`), text, a
 * fragment, a component or a sequence doesn't count. A nested choice's later
 * branch, as an `@else if` chain's, hydrates with a `Hydration node
 * mismatch` warning and renders its element again; in the merged `setNodes`
 * call the element threw instead and stopped the component.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function hydrates_as_choice(node) {
	const value = unwrap_type_expression(node);
	if (value.type === 'ConditionalExpression') {
		return hydrates_as_choice(value.consequent) && hydrates_as_choice(value.alternate);
	}
	if (value.type !== 'JSXElement') return false;
	const name = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (value)).openingElement
		.name;
	return (
		name.type === 'JSXIdentifier' &&
		/^[a-z]/.test(name.name) &&
		!['template', 'slot', 'component'].includes(name.name)
	);
}

/**
 * Whether the module names `onErrorCaptured` or an `errorCaptured` option,
 * as an identifier or a string (`Vue['onErrorCaptured']`).
 *
 * @param {AST.Program} program
 * @returns {boolean}
 */
function hooks_error_capture(program) {
	const names = new Set(['onErrorCaptured', 'errorCaptured']);
	let found = false;
	walk(/** @type {AST.Node} */ (program), null, {
		Identifier(identifier, { next }) {
			if (names.has(/** @type {AST.Identifier} */ (identifier).name)) {
				found = true;
				return;
			}
			next();
		},
		Literal(literal) {
			if (names.has(String(/** @type {AST.Literal} */ (literal).value))) found = true;
		},
		TemplateElement(element) {
			if (names.has(String(/** @type {AST.TemplateElement} */ (element).value.cooked))) {
				found = true;
			}
		},
	});
	return found;
}

/**
 * Renders each boundary whose body is a fragment as `TsrxFragmentErrorBoundary`,
 * the same boundary marked `__multiRoot`. The server renders a fragment body
 * between `<!--[-->` and `<!--]-->`, and Vapor hydrates that range only for a
 * component marked so: as `TsrxErrorBoundary`, the body's first node met the
 * range's start, Vue threw reading `nodeType`, and the body stopped updating.
 * A body that is a component or an element keeps `TsrxErrorBoundary`: the
 * server renders no range around it, or the component's own (a VDOM
 * component hydrates its own). Runs after the passes that find the boundary
 * by name, and only in a module that renders one and binds neither name
 * itself (`binds_name`), so an authored element of that name stays as
 * written and an authored binding doesn't take the new one's place.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function mark_fragment_boundaries(program, transform_context) {
	if (
		!transform_context.needs_error_boundary ||
		binds_name(/** @type {AST.Node} */ (program), ERROR_BOUNDARY_INTERNAL_NAME) ||
		binds_name(/** @type {AST.Node} */ (program), FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME)
	) {
		return;
	}
	const state = { plain: false, fragment: false };
	walk(/** @type {AST.Node} */ (program), null, {
		JSXElement(node, { next }) {
			const element = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (node));
			const name = element.openingElement.name;
			if (name.type === 'JSXIdentifier' && name.name === ERROR_BOUNDARY_INTERNAL_NAME) {
				if (renders_fragment_content(element)) {
					name.name = FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME;
					if (element.closingElement?.name.type === 'JSXIdentifier') {
						element.closingElement.name.name = FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME;
					}
					state.fragment = true;
				} else {
					state.plain = true;
				}
			}
			next();
		},
	});
	if (state.fragment) fragment_boundary_contexts.set(transform_context, { plain: state.plain });
}

/**
 * Whether `node` declares a binding named `name` anywhere: an import, a
 * declaration, a function's, class's, enum's or namespace's name, a parameter
 * or a `catch` parameter. The compiler's own import of that name comes later.
 *
 * @param {AST.Node} node
 * @param {string} name
 * @returns {boolean}
 */
function binds_name(node, name) {
	let found = false;
	/** @param {AST.Pattern | null | undefined} pattern */
	const check = (pattern) => {
		if (pattern && get_pattern_names([pattern]).has(name)) found = true;
	};
	walk(node, null, {
		ImportSpecifier(node) {
			if (node.local.name === name) found = true;
		},
		ImportDefaultSpecifier(node) {
			if (node.local.name === name) found = true;
		},
		ImportNamespaceSpecifier(node) {
			if (node.local.name === name) found = true;
		},
		VariableDeclarator(node, { next }) {
			check(/** @type {AST.Pattern} */ (node.id));
			next();
		},
		FunctionDeclaration(node, { next }) {
			if (node.id?.name === name) found = true;
			for (const param of node.params) check(/** @type {AST.Pattern} */ (param));
			next();
		},
		FunctionExpression(node, { next }) {
			if (node.id?.name === name) found = true;
			for (const param of node.params) check(/** @type {AST.Pattern} */ (param));
			next();
		},
		ArrowFunctionExpression(node, { next }) {
			for (const param of node.params) check(/** @type {AST.Pattern} */ (param));
			next();
		},
		ClassDeclaration(node, { next }) {
			if (node.id?.name === name) found = true;
			next();
		},
		ClassExpression(node, { next }) {
			if (node.id?.name === name) found = true;
			next();
		},
		TSEnumDeclaration(node, { next }) {
			if (node.id.name === name) found = true;
			next();
		},
		TSModuleDeclaration(node, { next }) {
			if (node.id.type === 'Identifier' && node.id.name === name) found = true;
			next();
		},
		TSImportEqualsDeclaration(node, { next }) {
			if (node.id.name === name) found = true;
			next();
		},
		CatchClause(node, { next }) {
			check(/** @type {AST.Pattern | null} */ (node.param));
			next();
		},
	});
	return found;
}

/**
 * Whether a boundary's `content` returns a fragment: `() => <>…</>`, or the
 * shared lowering's `() => (() => { …; return <>…</>; })()`, or a body
 * whose `@switch`es lowered, `() => { …; return <>…</>; }`.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @returns {boolean}
 */
function renders_fragment_content(element) {
	const attribute = element.openingElement.attributes.find(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type === 'JSXIdentifier' &&
			attribute.name.name === 'content',
	);
	const value =
		attribute?.type === 'JSXAttribute' && attribute.value?.type === 'JSXExpressionContainer'
			? /** @type {AST.Expression} */ (attribute.value.expression)
			: null;
	if (value?.type !== 'ArrowFunctionExpression' || value.params.length) return false;
	return returns_fragment(/** @type {AST.Expression | AST.BlockStatement} */ (value.body));
}

/**
 * @param {AST.Expression | AST.BlockStatement} body
 * @returns {boolean}
 */
function returns_fragment(body) {
	if (body.type === 'BlockStatement') {
		const last = body.body.at(-1);
		return last?.type === 'ReturnStatement' && !!last.argument && returns_fragment(last.argument);
	}
	if (
		body.type === 'ParenthesizedExpression' ||
		body.type === 'TSAsExpression' ||
		body.type === 'TSSatisfiesExpression' ||
		body.type === 'TSNonNullExpression'
	) {
		return returns_fragment(
			/** @type {{ expression: AST.Expression }} */ (/** @type {unknown} */ (body)).expression,
		);
	}
	if (
		body.type === 'CallExpression' &&
		body.arguments.length === 0 &&
		body.callee.type === 'ArrowFunctionExpression' &&
		body.callee.params.length === 0 &&
		!body.callee.async
	) {
		return returns_fragment(/** @type {AST.Expression | AST.BlockStatement} */ (body.callee.body));
	}
	return /** @type {{ type: string }} */ (body).type === 'JSXFragment';
}

/**
 * Puts the boundary a `@try` renders among an element's or fragment's
 * children as a child element, where the shared lowering puts it in an
 * expression container (`{<__TsrxErrorBoundary … />}`). vue-jsx-vapor renders
 * an expression child through a text placeholder, which can't hydrate a
 * component: Vue stops with "No current hydration node was found", and the
 * body no longer updates. A child component hydrates.
 *
 * The same goes for the `Suspense` a `@try` with `@pending` and no `@catch`
 * renders on its own, among an element's children only: vue-jsx-vapor's
 * client build flattens a fragment (`<>`, or Vue's `Fragment`, as a keyed
 * row renders) into its parent while its server build keeps the fragment's
 * `<!--[-->` range, so a component there hydrates but the fragment's later
 * siblings are removed (as for a boundary), where the expression child keeps
 * them, frozen. Only a `Suspense` this compiler made moves, not an authored
 * component of that name.
 *
 * @param {AST.Program} program
 */
function place_boundaries_as_children(program) {
	/**
	 * @param {ESTreeJSX.JSXElement['children']} children
	 * @param {boolean} in_element
	 * @returns {ESTreeJSX.JSXElement['children'] | null}
	 */
	const place = (children, in_element) => {
		let changed = false;
		const placed = children.map((child) => {
			if (
				child.type === 'JSXExpressionContainer' &&
				child.expression.type === 'JSXElement' &&
				child.expression.openingElement.name.type === 'JSXIdentifier' &&
				(child.expression.openingElement.name.name === ERROR_BOUNDARY_INTERNAL_NAME ||
					(in_element && is_generated_suspense(child.expression)))
			) {
				changed = true;
				return /** @type {ESTreeJSX.JSXElement} */ (child.expression);
			}
			return child;
		});
		return changed ? placed : null;
	};
	const fragment_names = vue_fragment_names(program);
	const walked = /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), null, {
			JSXElement(node, { next }) {
				const element = /** @type {ESTreeJSX.JSXElement} */ (
					/** @type {unknown} */ (next() ?? node)
				);
				const children = place(element.children, !is_fragment_element(element, fragment_names));
				return children
					? /** @type {AST.Node} */ (/** @type {unknown} */ ({ ...element, children }))
					: undefined;
			},
			JSXFragment(node, { next }) {
				const fragment = /** @type {ESTreeJSX.JSXFragment} */ (
					/** @type {unknown} */ (next() ?? node)
				);
				const children = place(fragment.children, false);
				return children
					? /** @type {AST.Node} */ (/** @type {unknown} */ ({ ...fragment, children }))
					: undefined;
			},
		})
	);
	program.body = walked.body;
}

/**
 * The local names the module binds to Vue's `Fragment` (`import { Fragment as
 * Group } from 'vue'`), besides `Fragment` itself.
 *
 * @param {AST.Program} program
 * @returns {Set<string>}
 */
function vue_fragment_names(program) {
	/** @type {Set<string>} */
	const names = new Set(['Fragment', FRAGMENT_INTERNAL_NAME]);
	for (const node of program.body) {
		if (node.type !== 'ImportDeclaration' || node.source.value !== 'vue') continue;
		for (const specifier of node.specifiers) {
			if (specifier.type === 'ImportSpecifier' && imported_name(specifier) === 'Fragment') {
				names.add(specifier.local.name);
			}
		}
	}
	return names;
}

/**
 * Whether `element` may be Vue's `Fragment`: `<Fragment>`, a name the module
 * imports it as, `<X.Fragment>`, or the `<__Fragment key>` of a keyed row. A
 * component of that name that isn't Vue's counts too, which only keeps an
 * expression child where it was. So does a `<template>` with `v-if`,
 * `v-else-if` or `v-else`, or without `v-for` or `v-slot`: vue-jsx-vapor's
 * server build renders a plain one as an inert `<template>` element and a
 * conditional one as an empty range, which a child component's hydration
 * then reads past.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {Set<string>} fragment_names
 * @returns {boolean}
 */
function is_fragment_element(element, fragment_names) {
	const name = element.openingElement.name;
	if (name.type === 'JSXIdentifier') {
		if (name.name === 'template') {
			/** @type {string[]} */
			const names = [];
			for (const attribute of element.openingElement.attributes) {
				if (attribute.type !== 'JSXAttribute') continue;
				names.push(
					attribute.name.type === 'JSXNamespacedName'
						? attribute.name.namespace.name
						: attribute.name.name,
				);
			}
			if (names.some((name) => name === 'v-if' || name === 'v-else-if' || name === 'v-else')) {
				return true;
			}
			return !names.some((name) => name === 'v-for' || name === 'v-slot');
		}
		return fragment_names.has(name.name);
	}
	return name.type === 'JSXMemberExpression' && name.property.name === 'Fragment';
}

/**
 * Whether `element` is the `Suspense` a `@try` with `@pending` renders
 * (`create_vapor_pending_boundary_from_default_slot` marks it).
 *
 * @param {ESTreeJSX.JSXElement | AST.TSRXJSXElement} element
 * @returns {boolean}
 */
function is_generated_suspense(element) {
	const name = element.openingElement.name;
	return (
		name.type === 'JSXIdentifier' &&
		name.name === SUSPENSE_INTERNAL_NAME &&
		/** @type {AST.TSRXJSXElement} */ (element).metadata?.vapor_pending_fallback !== undefined
	);
}

/**
 * Whether the first element in `siblings`, the children after a choice, has
 * a `v-else` or `v-else-if`. Anything before it, an expression such as
 * `{null}` or text included, is passed over: the choice then keeps its
 * lowering even where vue-jsx-vapor wouldn't join that element to it.
 *
 * It stops at the first element, where `joins_later_else` doesn't: kept
 * for a later `v-else`, the choice would be a conditional expression child,
 * which vue-jsx-vapor's client build joins that `v-else` to and its server
 * build passes over, so the two would render different elements. As `v-if`
 * elements, both builds join it to the choice.
 *
 * @param {ESTreeJSX.JSXElement['children']} siblings
 * @returns {boolean}
 */
function continues_directive_chain(siblings) {
	const next = siblings.find((sibling) => sibling.type === 'JSXElement');
	return (
		next?.type === 'JSXElement' &&
		next.openingElement.attributes.some(
			(attribute) =>
				attribute.type === 'JSXAttribute' &&
				attribute.name.type === 'JSXIdentifier' &&
				(attribute.name.name === 'v-else' || attribute.name.name === 'v-else-if'),
		)
	);
}

/**
 * Whether vue-jsx-vapor would join an element in `siblings`, the children
 * after a `@switch`, to the `@switch`'s cases once they are `v-if` /
 * `v-else-if` elements: the first element with `v-else` or `v-else-if`,
 * passing over other elements, text and expressions as vue-jsx-vapor does, up
 * to an element with `v-if`, which it would join instead. A conditional
 * expression child doesn't stop it: vue-jsx-vapor's client build joins a
 * `v-else` to one, but its server build passes over it. Kept, the `@switch`
 * is a call that both builds pass over, so the `v-else` stays where it was.
 *
 * @param {ESTreeJSX.JSXElement['children']} siblings
 * @returns {boolean}
 */
function joins_later_else(siblings) {
	for (const sibling of siblings) {
		if (sibling.type !== 'JSXElement') continue;
		const attributes = sibling.openingElement.attributes.flatMap((attribute) =>
			attribute.type === 'JSXAttribute' ? [attribute.name] : [],
		);
		// vue-jsx-vapor takes `v-else-if:arg` as `v-else-if`, and `v-if:arg` as
		// part of the chain before it, not a new one.
		if (
			attributes.some((name) =>
				['v-else', 'v-else-if'].includes(
					name.type === 'JSXNamespacedName' ? name.namespace.name : name.name,
				),
			)
		) {
			return true;
		}
		if (attributes.some((name) => name.type === 'JSXIdentifier' && name.name === 'v-if')) {
			return false;
		}
	}
	return false;
}

/**
 * The elements a marked `@if` renders and their conditions, when each can
 * take `v-if`, `v-else-if` or `v-else` (`takes_directive`): `branches` holds
 * the `@if` and each `@else if`, or an `@else` that renders only an `@if`,
 * the same nested ternary; `else` is `null` without an `@else` (or with an
 * empty one).
 *
 * Only a host element's child (`host`) takes an `@else`, an `@else if` or a
 * branch with `v-show`. A component's child keeps the shared lowering for
 * them, as before: vue-jsx-vapor's server build would pass the branches to
 * the component as separate children, and an `@else if` chain's nested
 * ternary is what `VaporKeepAlive` caches.
 *
 * @param {AST.Expression} node
 * @param {boolean} host Whether the choice is a host element's child.
 * @returns {{ branches: Array<{ test: AST.Expression, element: ESTreeJSX.JSXElement }>, else: ESTreeJSX.JSXElement | null } | null}
 */
function if_directive_branches(node, host) {
	if (
		node.type !== 'ConditionalExpression' ||
		!(
			/** @type {Record<string, unknown> | undefined} */ (/** @type {unknown} */ (node.metadata))?.[
				VAPOR_IF_METADATA
			]
		)
	) {
		return null;
	}
	/** @type {Array<{ test: AST.Expression, element: ESTreeJSX.JSXElement }>} */
	const branches = [];
	/** @type {AST.Expression} */
	let choice = node;
	while (choice.type === 'ConditionalExpression') {
		if (!takes_directive(choice.consequent, host)) return null;
		branches.push({
			test: choice.test,
			element: /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (choice.consequent)),
		});
		choice = choice.alternate;
		if (!host && !is_null_literal(choice)) return null;
	}
	if (is_null_literal(choice)) return { branches, else: null };
	return takes_directive(choice, host)
		? {
				branches,
				else: /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (choice)),
			}
		: null;
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_null_literal(node) {
	return node.type === 'Literal' && node.value === null;
}

/**
 * Whether `node` is one element that can take `v-if`: not a `<template>`,
 * `<slot>` or `<component>`, which vue-jsx-vapor renders itself (it
 * server-renders a `<template v-if>` empty), and without a `v-` attribute
 * of its own, plain or namespaced (`v-slot:name`), that `v-if` would combine
 * with. vue-jsx-vapor reads a component's only child with `v-if` and
 * `v-slot` as the parent's slot declaration and drops it. A host element's
 * child (`host`) can have `v-show`, which Vue applies with `v-if` on the
 * same element.
 *
 * @param {AST.Node | null | undefined} node
 * @param {boolean} host
 * @returns {boolean}
 */
function takes_directive(node, host) {
	if (node?.type !== 'JSXElement') return false;
	const opening = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (node))
		.openingElement;
	if (
		opening.name.type === 'JSXIdentifier' &&
		['template', 'slot', 'component'].includes(opening.name.name)
	) {
		return false;
	}
	return opening.attributes.every(
		(attribute) =>
			attribute.type !== 'JSXAttribute' ||
			(host && attribute.name.type === 'JSXIdentifier' && attribute.name.name === 'v-show') ||
			!(
				attribute.name.type === 'JSXNamespacedName'
					? attribute.name.namespace.name
					: attribute.name.name
			).startsWith('v-'),
	);
}

/**
 * `element` with `v-if={test}`, `v-else-if={test}` or `v-else`, first among
 * its attributes.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {'v-if' | 'v-else-if' | 'v-else'} name
 * @param {AST.Expression} [test] For `v-if` and `v-else-if`.
 * @returns {ESTreeJSX.JSXElement}
 */
function with_directive(element, name, test) {
	return {
		...element,
		openingElement: {
			...element.openingElement,
			attributes: [
				test
					? b.jsx_attribute(b.jsx_id(name), to_jsx_expression_container(test))
					: b.jsx_attribute(b.jsx_id(name)),
				...element.openingElement.attributes,
			],
		},
	};
}

/**
 * Whether a case's output, as a `createIf` branch, renders once while the
 * branch stays: an element, a fragment, nothing, or a choice of them, which
 * vue-jsx-vapor makes `createIf`s too. Anything else is evaluated in an
 * effect of its own, which renders it again when what it reads changes.
 *
 * @param {AST.Expression | null | undefined} node
 * @returns {boolean}
 */
function renders_once(node) {
	if (!node) return true;
	switch (node.type) {
		case 'JSXElement':
		case 'JSXFragment':
			return true;
		case 'Literal':
			return node.value === null;
		case 'ConditionalExpression':
			return renders_once(node.consequent) && renders_once(node.alternate);
		case 'LogicalExpression':
			return node.operator === '&&' && renders_once(node.right);
		default:
			return false;
	}
}

/**
 * Whether `node` is a `@switch` that `render_switch_statement` marked.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_lowered_switch(node) {
	return (
		node.type === 'CallExpression' &&
		!!(
			/** @type {Record<string, unknown> | undefined} */ (/** @type {unknown} */ (node.metadata))?.[
				VAPOR_SWITCH_METADATA
			]
		)
	);
}

/**
 * The `switch` in the IIFE of a `@switch` that `render_switch_statement`
 * marked.
 *
 * @param {AST.Expression} node
 * @returns {AST.SwitchStatement}
 */
function lowered_switch_statement(node) {
	return /** @type {AST.SwitchStatement} */ (
		/** @type {AST.BlockStatement} */ (
			/** @type {AST.ArrowFunctionExpression} */ (/** @type {AST.CallExpression} */ (node).callee)
				.body
		).body[0]
	);
}

/**
 * A `VaporFor` row that is a `@switch`. Its slot runs once, so a `computed`
 * runs the `switch` for the index of the case it picks, and the row is a
 * fragment around the case chosen by that index, which vue-jsx-vapor makes
 * `createIf`s: the row follows its value, keeps its case mounted while the
 * index stays the same, and renders an empty fragment when no case matches,
 * since a row can't be `null`. The `computed` is made once per row, so the
 * `switch` runs once for each change it reads.
 *
 * @param {AST.CallExpression} node
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function switch_in_fragment(node, transform_context) {
	const statement = lowered_switch_statement(node);
	// Without cases there is nothing to choose: the fragment runs the
	// discriminant in an effect, as the `switch` ran it elsewhere.
	if (statement.cases.length === 0) {
		return /** @type {AST.Expression} */ (
			/** @type {unknown} */ (
				b.jsx_fragment([
					to_jsx_expression_container(
						b.call(b.arrow([], b.block([statement, b.return(b.literal(null))]))),
					),
				])
			)
		);
	}

	// Named with the next number, which `render_for_of_as_vapor_for` takes
	// only if the loop renders through `VaporFor`.
	const case_ref = create_generated_identifier(
		`${SWITCH_CASE_NAME}_${(switch_counts.get(transform_context) ?? 0) + 1}`,
	);

	/** @type {AST.Expression} */
	let chain = b.jsx_fragment();
	for (let index = statement.cases.length - 1; index >= 0; index--) {
		chain = b.conditional(
			switch_case_test(case_ref, index, index === 0),
			to_vapor_branch(case_output(statement.cases[index], transform_context) ?? b.literal(null)),
			chain,
		);
	}

	return b.call(
		b.arrow(
			[],
			b.block([
				switch_case_computed(statement, case_ref),
				b.return(b.jsx_fragment([to_jsx_expression_container(chain)])),
			]),
		),
	);
}

/**
 * Whether the `computed` from `switch_case_computed` picked the case at
 * `index`. The first choice evaluated (`throws`) throws what the `switch`
 * threw, in its `createIf`'s effect, which keeps following the `computed`;
 * the others keep the case picked before the throw.
 *
 * @param {AST.Identifier} case_ref
 * @param {number} index
 * @param {boolean} throws
 * @returns {AST.Expression}
 */
function switch_case_test(case_ref, index, throws) {
	const holds_throw = () =>
		b.binary(
			'===',
			b.unary('typeof', create_value_member_expression(case_ref)),
			b.literal('object'),
		);
	return b.binary(
		'===',
		b.conditional(
			holds_throw(),
			throws
				? b.call(
						b.arrow(
							[],
							b.block([
								/** @type {AST.ThrowStatement} */ ({
									type: 'ThrowStatement',
									argument: b.member(create_value_member_expression(case_ref), 'error'),
									metadata: { path: [] },
								}),
							]),
						),
					)
				: // The last index it picked, while it holds a throw.
					b.member(create_value_member_expression(case_ref), 'index'),
			create_value_member_expression(case_ref),
		),
		b.literal(index),
	);
}

/**
 * `const case_ref = computed(…)`, which runs the `switch` of a lowered
 * `@switch` for the index of the case it picks, or `-1` when none matches.
 * The runtime's `instance_computed` runs the getter with the component that
 * made it as the current instance, as a render effect runs: Vue runs a
 * `computed` getter again, when something it read changes, with no current
 * instance, where `inject()` or `useAttrs()` in the discriminant would read
 * nothing or throw.
 * Vue stops running an effect that read a `computed` whose getter threw, so
 * the `computed` returns what the `switch` threw, with the index it held
 * before; `instance_computed` returns a throw from the last run's cleanup the
 * same way.
 *
 * @param {AST.SwitchStatement} statement
 * @param {AST.Identifier} case_ref
 * @returns {AST.VariableDeclaration}
 */
function switch_case_computed(statement, case_ref) {
	const error_ref = create_generated_identifier(SWITCH_ERROR_NAME);
	const previous_ref = create_generated_identifier(SWITCH_PREVIOUS_NAME);
	return b.const(
		case_ref,
		b.call(
			INSTANCE_COMPUTED_INTERNAL_NAME,
			b.arrow(
				[previous_ref],
				b.block([
					b.try(
						b.block([
							setLocation(
								b.switch(
									statement.discriminant,
									statement.cases.map((switch_case, index) =>
										setLocation(
											b.switch_case(switch_case.test, [b.return(b.literal(index))]),
											has_location(switch_case) ? switch_case : undefined,
										),
									),
								),
								has_location(statement) ? statement : undefined,
							),
							b.return(b.literal(-1)),
						]),
						b.catch_clause(
							error_ref,
							null,
							b.block([
								b.return(
									b.object([
										b.prop('init', b.id('error'), clone_identifier(error_ref)),
										b.prop(
											'init',
											b.id('index'),
											b.conditional(
												b.binary(
													'===',
													b.unary('typeof', clone_identifier(previous_ref)),
													b.literal('object'),
												),
												b.member(clone_identifier(previous_ref), 'index'),
												b.logical('??', clone_identifier(previous_ref), b.literal(-1)),
											),
										),
									]),
								),
							]),
						),
						null,
					),
				]),
			),
		),
	);
}

/** Marks the block a lowered `return` became, which its block takes apart. */
const SETUP_SWITCHES_METADATA = 'vapor_setup_switches';

/**
 * Renders a host element's child `@switch` as `v-if` / `v-else-if` elements
 * when each case renders one element that can take one, or nothing, with a
 * `computed` in the component's setup that runs the `switch` for the index of
 * the case it picks (#1403). The shared lowering is an IIFE in an expression
 * child, which vue-jsx-vapor renders with `setNodes`, and `setNodes` doesn't
 * hydrate: Vue throws reading `nodeType` on the server's case and the page
 * stops updating, and a server's case followed by no match is emptied, not
 * removed. A `v-if` / `v-else-if` element is a `createIf`, which hydrates the
 * server's case or its `<!---->`, and keeps the case mounted while the index
 * stays the same. The `switch` runs once for each change it reads, and a
 * throw in it goes where it did (`switch_case_test`).
 *
 * The `computed` lives as long as the component, so only a `@switch` that a
 * component's setup renders once changes: one in the JSX a component returns
 * or a declaration outside a loop in its setup holds, reached through host
 * elements and fragments (and TypeScript's `as` and the like). A component
 * written as an object, `defineVaporComponent({ setup() { … } })`, has its
 * `setup` lowered the same way. So are a `@try`, `@catch` or `@pending` body,
 * which the boundary renders as its content (`lower_scope_switches`): the
 * `computed` is declared in that content and lives as long as one render of
 * it. One in a branch, a loop row, a component's children (a slot), a keyed
 * element or an element with a `v-` directive other than `v-show` keeps the
 * shared lowering, since that scope can render it again or declare what its
 * discriminant reads. So does one followed by an element with `v-else` or
 * `v-else-if` that would join the chain (`joins_later_else`), a fragment's own
 * child, and a function that isn't a component.
 *
 * The `switch` now runs where an `@if` in the same place evaluates its
 * condition: in its `createIf`, after the effects of the attributes before
 * it, where the expression child's `setNodes` ran before them.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function render_element_switches_as_directives(program, transform_context) {
	const walked = /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), null, {
			CallExpression(node, { next }) {
				const call = /** @type {AST.CallExpression} */ (next() ?? node);
				const fn = call.arguments[0];
				// vue-jsx-vapor reads any `defineVaporComponent(…)` call as a
				// component, an authored one too.
				const component =
					call.callee.type === 'Identifier' && call.callee.name === DEFINE_VAPOR_COMPONENT;
				const lowered = !component
					? null
					: fn?.type === 'FunctionExpression' || fn?.type === 'ArrowFunctionExpression'
						? lower_setup_switches(fn, transform_context)
						: fn?.type === 'ObjectExpression'
							? lower_object_setup_switches(fn, transform_context)
							: null;
				if (lowered) {
					return /** @type {AST.Node} */ ({
						...call,
						arguments: [lowered, ...call.arguments.slice(1)],
					});
				}
				return call === node ? undefined : call;
			},
			// A scope's content runs once per mount of its branch, and a
			// `VaporFor` row's slot once per row.
			JSXElement(node, { next }) {
				const element = /** @type {ESTreeJSX.JSXElement} */ (
					/** @type {unknown} */ (next() ?? node)
				);
				const lowered = lower_scope_switches(element, transform_context);
				return lowered === node
					? undefined
					: /** @type {AST.Node} */ (/** @type {unknown} */ (lowered));
			},
		})
	);
	program.body = walked.body;
}

/**
 * `element`, a `TsrxScope` or a `VaporFor`, with the `@switch`es that its
 * content or row slot returns lowered (`lower_setup_switches`).
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXElement}
 */
function lower_scope_switches(element, transform_context) {
	const name = element.openingElement.name;
	if (name.type !== 'JSXIdentifier') return element;
	if (name.name === SCOPE_INTERNAL_NAME) {
		const attributes = element.openingElement.attributes.map((attribute) => {
			const call =
				attribute.type === 'JSXAttribute' &&
				attribute.name.type === 'JSXIdentifier' &&
				attribute.name.name === '__content' &&
				attribute.value?.type === 'JSXExpressionContainer' &&
				attribute.value.expression.type === 'CallExpression'
					? /** @type {AST.CallExpression} */ (/** @type {unknown} */ (attribute.value.expression))
					: null;
			const arrow = call?.arguments[0];
			if (!call || arrow?.type !== 'ArrowFunctionExpression') return attribute;
			const content = lower_setup_switches(arrow, transform_context);
			return content
				? {
						...attribute,
						value: to_jsx_expression_container({ ...call, arguments: [content] }),
					}
				: attribute;
		});
		return attributes.some(
			(attribute, index) => attribute !== element.openingElement.attributes[index],
		)
			? { ...element, openingElement: { ...element.openingElement, attributes } }
			: element;
	}
	if (
		name.name === SUSPENSE_INTERNAL_NAME &&
		/** @type {AST.TSRXJSXElement} */ (/** @type {unknown} */ (element)).metadata
			?.vapor_pending_fallback !== undefined
	) {
		return lower_suspense_switches(element, transform_context);
	}
	if (name.name === ERROR_BOUNDARY_INTERNAL_NAME || name.name === PENDING_BODY_INTERNAL_NAME) {
		return lower_boundary_switches(
			element,
			name.name === ERROR_BOUNDARY_INTERNAL_NAME ? ['content', 'fallback'] : ['content'],
			transform_context,
		);
	}
	if (name.name === VAPOR_FOR_INTERNAL_NAME) {
		const slot = element.children[0];
		if (
			slot?.type !== 'JSXExpressionContainer' ||
			slot.expression.type !== 'ArrowFunctionExpression'
		) {
			return element;
		}
		const row = lower_setup_switches(
			/** @type {AST.ArrowFunctionExpression} */ (/** @type {unknown} */ (slot.expression)),
			transform_context,
		);
		return row
			? { ...element, children: [to_jsx_expression_container(row), ...element.children.slice(1)] }
			: element;
	}
	return element;
}

/**
 * `element`, a `TsrxErrorBoundary` or `TsrxPendingBody`, with the
 * `@switch`es that the functions it takes as `attributes` return lowered
 * (`lower_setup_switches`). The boundary calls `content` each time it renders
 * its body, and `fallback` each time it renders its `@catch` body, so a
 * `computed` declared in one lives as long as that render. A body is
 * `() => (() => { …; return <p /> })()`; the inner function's statements
 * become the outer's, where the `computed`s are declared.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {string[]} names
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXElement}
 */
function lower_boundary_switches(element, names, transform_context) {
	const attributes = element.openingElement.attributes.map((attribute) => {
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.name.type !== 'JSXIdentifier' ||
			!names.includes(attribute.name.name) ||
			attribute.value?.type !== 'JSXExpressionContainer'
		) {
			return attribute;
		}
		const lowered = lower_body_switches(
			/** @type {AST.Expression} */ (attribute.value.expression),
			transform_context,
		);
		return lowered
			? { ...attribute, value: to_jsx_expression_container(lowered, attribute.value) }
			: attribute;
	});
	return attributes.some(
		(attribute, index) => attribute !== element.openingElement.attributes[index],
	)
		? { ...element, openingElement: { ...element.openingElement, attributes } }
		: element;
}

/**
 * `fn`, a function that renders a body, with the `@switch`es it returns
 * lowered (`lower_setup_switches`), or `null` when it has none. A body is
 * `() => (() => { …; return <p /> })()`; the inner function's statements
 * become the outer's, where the `computed`s are declared.
 *
 * @param {AST.Expression} fn
 * @param {TransformContext} transform_context
 * @returns {AST.FunctionExpression | AST.ArrowFunctionExpression | null}
 */
function lower_body_switches(fn, transform_context) {
	if (fn.type !== 'ArrowFunctionExpression' && fn.type !== 'FunctionExpression') {
		return null;
	}
	const body = /** @type {AST.Expression | AST.BlockStatement} */ (fn.body);
	const inner =
		fn.params.length === 0 &&
		body.type === 'CallExpression' &&
		body.arguments.length === 0 &&
		body.callee.type === 'ArrowFunctionExpression' &&
		!body.callee.async &&
		body.callee.params.length === 0 &&
		body.callee.body.type === 'BlockStatement'
			? body.callee.body
			: null;
	return lower_setup_switches(
		inner
			? /** @type {AST.ArrowFunctionExpression} */ ({ ...fn, expression: false, body: inner })
			: fn,
		transform_context,
	);
}

/**
 * `element`, the `Suspense` of a `@try` with `@pending`, with the `@switch`es
 * that its `default` slot returns lowered (`lower_body_switches`). Without a
 * `@catch`, that slot renders the `@try` body itself; `Suspense` calls it each
 * time it renders the body, so a `computed` declared in it lives as long as
 * that render. With a `@catch`, the slot renders a `TsrxErrorBoundary`, whose
 * `content` is lowered as that element.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXElement}
 */
function lower_suspense_switches(element, transform_context) {
	const attributes = element.openingElement.attributes.map((attribute) => {
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.name.type !== 'JSXIdentifier' ||
			attribute.name.name !== 'v-slots' ||
			attribute.value?.type !== 'JSXExpressionContainer' ||
			attribute.value.expression.type !== 'ObjectExpression'
		) {
			return attribute;
		}
		const slots = attribute.value.expression;
		let changed = false;
		const properties = slots.properties.map((property) => {
			if (
				property.type !== 'Property' ||
				property.computed ||
				get_static_name(property.key) !== 'default'
			) {
				return property;
			}
			const lowered = lower_body_switches(
				/** @type {AST.Expression} */ (property.value),
				transform_context,
			);
			if (!lowered) return property;
			changed = true;
			return { ...property, value: lowered };
		});
		return changed
			? {
					...attribute,
					value: to_jsx_expression_container({ ...slots, properties }, attribute.value),
				}
			: attribute;
	});
	return attributes.some(
		(attribute, index) => attribute !== element.openingElement.attributes[index],
	)
		? { ...element, openingElement: { ...element.openingElement, attributes } }
		: element;
}

/**
 * A component written as an object, `defineVaporComponent({ setup() { … } })`,
 * with the `@switch`es its `setup` returns lowered (`lower_setup_switches`),
 * or `null` when it has none.
 *
 * @param {AST.ObjectExpression} object
 * @param {TransformContext} transform_context
 * @returns {AST.ObjectExpression | null}
 */
function lower_object_setup_switches(object, transform_context) {
	let changed = false;
	const properties = object.properties.map((property) => {
		if (
			property.type !== 'Property' ||
			property.kind !== 'init' ||
			// `setup`, also written `['setup']`.
			property_key(property) !== 'setup' ||
			(property.value.type !== 'FunctionExpression' &&
				property.value.type !== 'ArrowFunctionExpression')
		) {
			return property;
		}
		const lowered = lower_setup_switches(property.value, transform_context);
		if (!lowered) return property;
		changed = true;
		return { ...property, value: lowered };
	});
	return changed ? { ...object, properties } : null;
}

/**
 * A component's function with the `@switch`es its returned JSX renders
 * lowered (`render_element_switches_as_directives`), and their `computed`s
 * declared just before the `return`, or `null` when it has none. The same
 * goes for JSX a declaration outside a loop holds, before the declaration.
 *
 * @param {AST.FunctionExpression | AST.ArrowFunctionExpression} fn
 * @param {TransformContext} transform_context
 * @returns {AST.FunctionExpression | AST.ArrowFunctionExpression | null}
 */
function lower_setup_switches(fn, transform_context) {
	if (fn.body.type !== 'BlockStatement') {
		/** @type {AST.Statement[]} */
		const declarations = [];
		const output = lower_output_switches(fn.body, declarations, transform_context);
		if (!declarations.length) {
			// A branch in it became a scope (`scope_branch_switches`).
			return output === fn.body
				? null
				: /** @type {AST.ArrowFunctionExpression} */ ({ ...fn, body: output });
		}
		return /** @type {AST.ArrowFunctionExpression} */ ({
			...fn,
			expression: false,
			body: b.block([...declarations, b.return(output)]),
		});
	}

	/** Leaves a nested function or class alone: its `return` isn't the component's. */
	const skip = () => {};
	const body = /** @type {AST.BlockStatement} */ (
		walk(/** @type {AST.Node} */ (fn.body), null, {
			FunctionDeclaration: skip,
			FunctionExpression: skip,
			ArrowFunctionExpression: skip,
			ClassBody: skip,
			// A `return` runs once, also in a loop, and its `computed` joins it.
			ReturnStatement(node) {
				if (!node.argument) return;
				/** @type {AST.Statement[]} */
				const declarations = [];
				const argument = lower_output_switches(node.argument, declarations, transform_context);
				if (!declarations.length)
					return argument === node.argument ? undefined : { ...node, argument };
				return setup_switches_block([...declarations, { ...node, argument }]);
			},
			// JSX that a declaration holds, such as one the component returns
			// (`const view = <div>…</div>; return view;`), is created once too,
			// unless the declaration is in a loop.
			VariableDeclaration(node, { path }) {
				if (path.some(is_loop_statement)) return;
				/** @type {AST.Statement[]} */
				const declarations = [];
				const declarators = node.declarations.map((declarator) => {
					if (!declarator.init) return declarator;
					const init = lower_output_switches(declarator.init, declarations, transform_context);
					return init === declarator.init ? declarator : { ...declarator, init };
				});
				if (!declarations.length) {
					return declarators.some((declarator, index) => declarator !== node.declarations[index])
						? { ...node, declarations: declarators }
						: undefined;
				}
				return setup_switches_block([...declarations, { ...node, declarations: declarators }]);
			},
			// The `computed`s join the statements before the `return` or the
			// declaration, which stays in its scope; their names are the
			// compile's own.
			BlockStatement(node, { next }) {
				const block = /** @type {AST.BlockStatement} */ (next() ?? node);
				if (block === node) return;
				return /** @type {AST.Node} */ ({ ...block, body: take_apart_setup_blocks(block.body) });
			},
			SwitchCase(node, { next }) {
				const switch_case = /** @type {AST.SwitchCase} */ (next() ?? node);
				if (switch_case === node) return;
				return /** @type {AST.Node} */ ({
					...switch_case,
					consequent: take_apart_setup_blocks(switch_case.consequent),
				});
			},
		})
	);
	return body === fn.body ? null : { ...fn, body };
}

/**
 * `statements` with each block `setup_switches_block` made spread in place.
 *
 * @param {AST.Statement[]} statements
 * @returns {AST.Statement[]}
 */
function take_apart_setup_blocks(statements) {
	return statements.flatMap((statement) =>
		statement.type === 'BlockStatement' &&
		/** @type {Record<string, unknown> | undefined} */ (
			/** @type {unknown} */ (statement.metadata)
		)?.[SETUP_SWITCHES_METADATA]
			? statement.body
			: [statement],
	);
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_loop_statement(node) {
	return (
		node.type === 'ForStatement' ||
		node.type === 'ForInStatement' ||
		node.type === 'ForOfStatement' ||
		node.type === 'WhileStatement' ||
		node.type === 'DoWhileStatement'
	);
}

/**
 * A block of `statements`, marked so the block around it takes it apart.
 *
 * @param {AST.Statement[]} statements
 * @returns {AST.BlockStatement}
 */
function setup_switches_block(statements) {
	const block = b.block(statements);
	/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (block.metadata))[
		SETUP_SWITCHES_METADATA
	] = true;
	return block;
}

/**
 * `node`, a component's returned JSX, with the `@switch`es of its host
 * elements lowered, pushing their `computed`s to `declarations`.
 *
 * @param {AST.Expression} node
 * @param {AST.Statement[]} declarations
 * @param {TransformContext} transform_context
 * @returns {AST.Expression}
 */
function lower_output_switches(node, declarations, transform_context) {
	// `<div>…</div> as Props` and the like.
	if (
		node.type === 'TSAsExpression' ||
		node.type === 'TSSatisfiesExpression' ||
		node.type === 'TSNonNullExpression' ||
		node.type === 'TSTypeAssertion' ||
		node.type === 'ParenthesizedExpression'
	) {
		const wrapped = /** @type {AST.Expression} */ (
			/** @type {{ expression: AST.Expression }} */ (/** @type {unknown} */ (node)).expression
		);
		const lowered = lower_output_switches(wrapped, declarations, transform_context);
		return lowered === wrapped
			? node
			: /** @type {AST.Expression} */ ({ ...node, expression: lowered });
	}
	const jsx = /** @type {ESTreeJSX.JSXElement | ESTreeJSX.JSXFragment} */ (
		/** @type {unknown} */ (node)
	);
	if (jsx.type === 'JSXFragment') {
		const children = lower_child_switches(jsx.children, false, declarations, transform_context);
		return children
			? /** @type {AST.Expression} */ (/** @type {unknown} */ ({ ...jsx, children }))
			: node;
	}
	if (jsx.type !== 'JSXElement') return node;
	if (!renders_children_once(jsx)) return scope_branch_switches(jsx, transform_context) ?? node;
	const children = lower_child_switches(jsx.children, true, declarations, transform_context);
	return children
		? /** @type {AST.Expression} */ (/** @type {unknown} */ ({ ...jsx, children }))
		: node;
}

/**
 * A `v-if`, `v-else-if` or `v-else` host element, a branch, whose
 * `@switch`es would lower but for the branch: it mounts again each time its
 * condition turns true, so their `computed`s need a setup that runs with
 * it. The branch becomes a `TsrxScope` with the directive, whose content
 * declares them and returns the element; `null` when nothing lowers.
 *
 * @param {ESTreeJSX.JSXElement} element
 * @param {TransformContext} transform_context
 * @returns {AST.Expression | null}
 */
function scope_branch_switches(element, transform_context) {
	const attributes = element.openingElement.attributes;
	const directive = attributes.find(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type === 'JSXIdentifier' &&
			['v-if', 'v-else-if', 'v-else'].includes(attribute.name.name),
	);
	if (!directive) return null;
	const branch = {
		...element,
		openingElement: {
			...element.openingElement,
			attributes: attributes.filter((attribute) => attribute !== directive),
		},
	};
	if (!renders_children_once(branch)) return null;
	// Dropping the lowering below puts back what it recorded: the imports it
	// asked for and the `_$_case` numbers it took.
	const recorded = {
		needs_scope: transform_context.needs_scope,
		needs_fragment_scope: transform_context.needs_fragment_scope,
		needs_vapor_computed: transform_context.needs_vapor_computed,
		instance_computed: instance_computed_contexts.has(transform_context),
		switches: switch_counts.get(transform_context),
	};
	/** @type {AST.Statement[]} */
	const declarations = [];
	const lowered = lower_output_switches(
		/** @type {AST.Expression} */ (/** @type {unknown} */ (branch)),
		declarations,
		transform_context,
	);
	if (!declarations.length) {
		// A branch inside it became a scope of its own.
		return lowered === branch
			? null
			: /** @type {AST.Expression} */ (
					/** @type {unknown} */ ({
						...lowered,
						openingElement: {
							.../** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (lowered))
								.openingElement,
							attributes: attributes,
						},
					})
				);
	}
	if (reads_owner(branch)) {
		transform_context.needs_scope = recorded.needs_scope;
		transform_context.needs_fragment_scope = recorded.needs_fragment_scope;
		transform_context.needs_vapor_computed = recorded.needs_vapor_computed;
		if (!recorded.instance_computed) instance_computed_contexts.delete(transform_context);
		if (recorded.switches === undefined) switch_counts.delete(transform_context);
		else switch_counts.set(transform_context, recorded.switches);
		return null;
	}
	const scope = /** @type {ESTreeJSX.JSXElement} */ (
		/** @type {unknown} */ (
			scope_element(
				b.arrow([], b.block([...declarations, b.return(lowered)])),
				element,
				transform_context,
			)
		)
	);
	return /** @type {AST.Expression} */ (
		/** @type {unknown} */ ({
			...scope,
			openingElement: {
				...scope.openingElement,
				attributes: [directive, ...scope.openingElement.attributes],
			},
		})
	);
}

/**
 * `children` with each `@switch` that `switch_directive_elements` takes
 * lowered, when `host` (they're a host element's), and with the same done
 * inside each child element and fragment; `null` when nothing changed.
 *
 * @param {ESTreeJSX.JSXElement['children']} children
 * @param {boolean} host
 * @param {AST.Statement[]} declarations
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXElement['children'] | null}
 */
function lower_child_switches(children, host, declarations, transform_context) {
	let changed = false;
	/** @type {ESTreeJSX.JSXElement['children']} */
	const lowered = [];
	children.forEach((child, index) => {
		if (child.type === 'JSXElement' || child.type === 'JSXFragment') {
			const next = /** @type {typeof child} */ (
				/** @type {unknown} */ (
					lower_output_switches(
						/** @type {AST.Expression} */ (/** @type {unknown} */ (child)),
						declarations,
						transform_context,
					)
				)
			);
			if (next !== child) changed = true;
			lowered.push(next);
			return;
		}
		const elements =
			host &&
			child.type === 'JSXExpressionContainer' &&
			child.expression.type !== 'JSXEmptyExpression' &&
			!joins_later_else(children.slice(index + 1))
				? switch_directive_elements(
						/** @type {AST.Expression} */ (child.expression),
						declarations,
						transform_context,
					)
				: null;
		if (!elements) {
			lowered.push(child);
			return;
		}
		changed = true;
		// A case element is a branch: a `@switch` in it lowers in a scope.
		for (const element of elements) {
			lowered.push(
				/** @type {ESTreeJSX.JSXElement} */ (
					/** @type {unknown} */ (
						lower_output_switches(
							/** @type {AST.Expression} */ (/** @type {unknown} */ (element)),
							declarations,
							transform_context,
						)
					)
				),
			);
		}
	});
	return changed ? lowered : null;
}

/**
 * Whether a host element renders its children once, where its own setup
 * renders it: not a component, whose children are a slot, nor a
 * `<template>`, `<slot>` or `<component>`, without a `key`, which
 * vue-jsx-vapor renders through a keyed fragment that renders the children
 * again when the key changes, and without a `v-` directive other than
 * `v-show` (`v-if`, `v-for`, `v-once`, `v-html`, …).
 *
 * @param {ESTreeJSX.JSXElement} element
 * @returns {boolean}
 */
function renders_children_once(element) {
	const opening = element.openingElement;
	if (
		is_component_like_element(/** @type {AST.TSRXJSXElement} */ (/** @type {unknown} */ (element)))
	) {
		return false;
	}
	if (
		opening.name.type === 'JSXIdentifier' &&
		['template', 'slot', 'component'].includes(opening.name.name)
	) {
		return false;
	}
	return opening.attributes.every((attribute) => {
		if (attribute.type !== 'JSXAttribute') return true;
		const name =
			attribute.name.type === 'JSXNamespacedName'
				? attribute.name.namespace.name
				: attribute.name.name;
		return name !== 'key' && (!name.startsWith('v-') || name === 'v-show');
	});
}

/**
 * The `v-if` / `v-else-if` elements for a `@switch` that
 * `render_switch_statement` marked, when each case renders one element that
 * can take one (`takes_directive`) or nothing and one renders an element,
 * pushing the `computed` they read to `declarations`; otherwise `null`.
 *
 * @param {AST.Expression} node
 * @param {AST.Statement[]} declarations
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXElement[] | null}
 */
function switch_directive_elements(node, declarations, transform_context) {
	if (!is_lowered_switch(node)) return null;
	const statement = lowered_switch_statement(node);
	// A case with setup statements renders a `TsrxScope` element, made once
	// the `@switch` lowers.
	const outputs = statement.cases.map((switch_case) => {
		const output = /** @type {AST.ReturnStatement | AST.BlockStatement} */ (
			switch_case.consequent[0]
		);
		return output.type === 'BlockStatement' ? SCOPE_INTERNAL_NAME : (output.argument ?? null);
	});
	if (
		!outputs.some((output) => output === SCOPE_INTERNAL_NAME || output?.type === 'JSXElement') ||
		!outputs.every(
			(output) =>
				output === null ||
				output === SCOPE_INTERNAL_NAME ||
				(output.type === 'Literal' && output.value === null) ||
				takes_directive(output, true),
		)
	) {
		return null;
	}

	const count = (switch_counts.get(transform_context) ?? 0) + 1;
	switch_counts.set(transform_context, count);
	instance_computed_contexts.add(transform_context);
	const case_ref = create_generated_identifier(`${SWITCH_CASE_NAME}_${count}`);
	declarations.push(switch_case_computed(statement, case_ref));

	/** @type {ESTreeJSX.JSXElement[]} */
	const elements = [];
	statement.cases.forEach((switch_case, index) => {
		const output = case_output(switch_case, transform_context);
		if (output?.type !== 'JSXElement') return;
		elements.push(
			with_directive(
				/** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (output)),
				elements.length ? 'v-else-if' : 'v-if',
				switch_case_test(case_ref, index, elements.length === 0),
			),
		);
	});
	return elements;
}

/**
 * What a case of a lowered `@switch` renders: what it returns, or for a
 * case with setup statements, a `TsrxScope` that runs them (`scope_element`).
 * Only a lowered `@switch`, a row's or a host element's child, takes the
 * scope: elsewhere, such as a component's slot, the case keeps its IIFE.
 *
 * @param {AST.SwitchCase} switch_case
 * @param {TransformContext} transform_context
 * @returns {AST.Expression | null}
 */
function case_output(switch_case, transform_context) {
	const output = switch_case.consequent[0];
	if (output.type === 'BlockStatement') {
		// A `@switch` the case renders lowers in the scope, which can be made
		// after the pass that lowers the ones in other scopes.
		const content = b.arrow([], output);
		const lowered = /** @type {AST.ArrowFunctionExpression | null} */ (
			lower_setup_switches(content, transform_context)
		);
		return scope_element(lowered ?? content, output, transform_context);
	}
	return /** @type {AST.ReturnStatement} */ (output).argument ?? null;
}

/**
 * @param {AST.ForOfStatement} node
 * @param {AST.Pattern[]} loop_params
 * @param {AST.Expression} rendered
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function render_for_of_as_map_iterable(node, loop_params, rendered, transform_context) {
	// `map_iterable` flattens a returned array the way `flatMap` does, and it
	// takes any iterable, so a `Set`, `Map` or generator source works too.
	transform_context.needs_for_of_iterable = true;
	return to_jsx_expression_container(
		b.call(
			b.id(MAP_ITERABLE_INTERNAL_NAME),
			clone_ast_node(node.right),
			b.arrow(loop_params, b.block([b.return(to_array_render_expression(rendered))])),
		),
	);
}

/**
 * Loop bodies that can return `null` need the shared callback lowering so
 * `continue` truly skips the iteration.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function expression_can_skip_rendering(node) {
	if (!node || typeof node !== 'object') {
		return false;
	}

	if (node.type === 'Literal' && node.value === null) {
		return true;
	}

	if (node.type === 'ConditionalExpression') {
		return (
			expression_can_skip_rendering(node.consequent) ||
			expression_can_skip_rendering(node.alternate)
		);
	}

	if (node.type === 'LogicalExpression' && node.operator === '&&') {
		return true;
	}

	return false;
}

/**
 * @param {AST.Expression} node
 * @returns {AST.Expression}
 */
function to_array_render_expression(node) {
	if (node?.type === 'Literal' && node.value === null) {
		return b.array([]);
	}

	if (node?.type === 'ConditionalExpression') {
		return b.conditional(
			node.test,
			to_array_render_expression(node.consequent),
			to_array_render_expression(node.alternate),
		);
	}

	if (node?.type === 'LogicalExpression' && node.operator === '&&') {
		return b.conditional(node.left, to_array_render_expression(node.right), b.array([]));
	}

	return b.array([node]);
}

/**
 * @param {AST.Expression} node
 * @returns {AST.Expression | null}
 */
function find_jsx_key_expression(node) {
	if (node?.type !== 'JSXElement') {
		return null;
	}

	for (const attr of node.openingElement?.attributes || []) {
		if (
			attr.type === 'JSXAttribute' &&
			attr.name?.type === 'JSXIdentifier' &&
			attr.name.name === 'key'
		) {
			if (
				attr.value?.type === 'JSXExpressionContainer' &&
				attr.value.expression.type !== 'JSXEmptyExpression'
			) {
				return clone_ast_node(attr.value.expression);
			}
			return attr.value?.type === 'Literal' ? clone_ast_node(attr.value) : null;
		}
	}

	return null;
}

/**
 * @param {AST.Node} node
 * @returns {void}
 */
function strip_top_level_jsx_keys(node) {
	if (node?.type === 'JSXElement') {
		node.openingElement.attributes = (node.openingElement.attributes || []).filter(
			(attr) =>
				!(
					attr.type === 'JSXAttribute' &&
					attr.name?.type === 'JSXIdentifier' &&
					attr.name.name === 'key'
				),
		);
		return;
	}

	if (node?.type === 'JSXFragment') {
		for (const child of node.children || []) {
			strip_top_level_jsx_keys(child);
		}
	}
}

/**
 * @param {AST.Pattern[]} loop_params
 * @param {AST.Expression | AST.BlockStatement} body
 * @param {boolean} expression
 * @returns {AST.ArrowFunctionExpression}
 */
function create_loop_callback(loop_params, body, expression) {
	const callback = b.arrow(
		loop_params.map((param) => clone_ast_node(param)),
		body,
	);
	callback.expression = expression;
	return callback;
}

/**
 * @param {AST.Pattern[]} loop_params
 * @param {AST.Expression} rendered
 * @param {TransformContext} transform_context
 * @returns {{ params: AST.Pattern[], body: AST.Expression | AST.BlockStatement, expression: boolean, rendered?: AST.Expression } | null}
 */
function create_keyed_vapor_for_slot(loop_params, rendered, transform_context) {
	if (loop_params[0]?.type === 'Identifier') {
		return {
			params: loop_params,
			body: rewrite_vapor_for_keyed_slot_refs(rendered, loop_params),
			expression: true,
		};
	}

	const item_ref = create_generated_identifier('__vapor_item');
	if (contains_array_pattern(loop_params[0])) {
		transform_context.needs_vapor_computed = true;
		return create_destructured_keyed_vapor_for_slot(
			loop_params,
			rendered,
			item_ref,
			transform_context,
		);
	}

	const item_ref_value = create_value_member_expression(item_ref);
	const replacements = create_pattern_replacements(loop_params[0], item_ref_value);
	if (!replacements) {
		return null;
	}

	const params = [item_ref, ...loop_params.slice(1)];
	const rewritten_rendered = rewrite_vapor_for_keyed_slot_refs(
		rendered,
		loop_params.slice(1),
		replacements,
	);

	return {
		params,
		body: rewritten_rendered,
		expression: true,
	};
}

/**
 * A keyed slot for an item pattern that property reads can't stand in for:
 * an array pattern destructures through the item's iterator, so `[a, b]` of
 * a `Set` or a string is not `item[0]` and `item[1]`. The slot destructures
 * the item with the authored pattern in a `computed`, which runs once per
 * item value and keeps the row's reads reactive, and reads each name from it.
 *
 * @param {AST.Pattern[]} loop_params
 * @param {AST.Expression} rendered
 * @param {AST.Identifier} item_ref
 * @param {TransformContext} transform_context
 * @returns {{ params: AST.Pattern[], body: AST.BlockStatement, expression: boolean, rendered: AST.Expression }}
 */
function create_destructured_keyed_vapor_for_slot(
	loop_params,
	rendered,
	item_ref,
	transform_context,
) {
	const count = (vapor_bindings_counts.get(transform_context) ?? 0) + 1;
	vapor_bindings_counts.set(transform_context, count);
	const bindings_ref = create_generated_identifier(`${VAPOR_BINDINGS_NAME}_${count}`);
	/** @type {Set<string>} */
	const names = new Set();
	collect_pattern_names(loop_params[0], names);

	/** @type {Map<string, AST.Expression>} */
	const replacements = new Map();
	for (const name of names) {
		replacements.set(
			name,
			b.member(create_value_member_expression(bindings_ref), create_generated_identifier(name)),
		);
	}

	const bindings = b.const(
		bindings_ref,
		b.call(
			VUE_COMPUTED_INTERNAL_NAME,
			b.arrow(
				[],
				b.block([
					// A default in the pattern reads the index through its ref too.
					b.const(
						rewrite_vapor_for_keyed_slot_refs(loop_params[0], loop_params.slice(1)),
						create_value_member_expression(item_ref),
					),
					b.return(
						b.object([...names].map((name) => b.prop('init', b.id(name), b.id(name), false, true))),
					),
				]),
			),
		),
	);
	const rewritten_rendered = rewrite_vapor_for_keyed_slot_refs(
		rendered,
		loop_params.slice(1),
		replacements,
	);

	return {
		params: [item_ref, ...loop_params.slice(1)],
		body: b.block([bindings, b.return(rewritten_rendered)]),
		expression: false,
		rendered: rewritten_rendered,
	};
}

/**
 * @param {AST.Node | null} node
 * @returns {boolean}
 */
function contains_array_pattern(node) {
	if (!node) return false;
	switch (node.type) {
		case 'ArrayPattern':
			return true;
		case 'ObjectPattern':
			return node.properties.some((property) =>
				contains_array_pattern(property.type === 'RestElement' ? property : property.value),
			);
		case 'AssignmentPattern':
			return contains_array_pattern(node.left);
		case 'RestElement':
			return contains_array_pattern(node.argument);
		default:
			return false;
	}
}

/**
 * Vue's `VaporFor` passes plain item values to unkeyed slots, but keyed slots
 * receive shallow refs so row instances can update in place. Match that runtime
 * shape by reading loop params through `.value` inside the slot body.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {AST.Pattern[]} loop_params
 * @param {Map<string, AST.Expression>} [replacements]
 * @returns {T}
 */
function rewrite_vapor_for_keyed_slot_refs(node, loop_params, replacements = new Map()) {
	const loop_param_names = new Set();
	for (const param of loop_params) {
		collect_pattern_names(param, loop_param_names);
	}

	if (loop_param_names.size === 0 && replacements.size === 0) {
		return node;
	}

	return /** @type {T} */ (
		walk(
			node,
			{ loop_param_names, shadowed_names: new Set(), in_type: false },
			{
				_(child, { state, next }) {
					// A type names no runtime value, so a type parameter or type
					// reference spelled like a loop param stays as written; only a
					// `typeof` in a type reads the param.
					if (child.type === 'TSTypeQuery') {
						next({ ...state, in_type: false });
					} else if (is_type_only_node(child)) {
						next({ ...state, in_type: true });
					} else {
						next();
					}
				},
				Identifier(identifier, { path, state, next }) {
					const parent = path.at(-1);
					if (
						!state.in_type &&
						// `typeof Types.item` reads `Types`; `item` is a member name.
						!(parent?.type === 'TSQualifiedName' && parent.right === identifier) &&
						(state.loop_param_names.has(identifier.name) || replacements.has(identifier.name)) &&
						!state.shadowed_names.has(identifier.name) &&
						parent &&
						is_runtime_reference(identifier, parent)
					) {
						const replacement = replacements.get(identifier.name);
						if (replacement) {
							return clone_ast_node(replacement);
						}
						return create_value_member_expression(identifier);
					}

					return next();
				},
				FunctionDeclaration: rewrite_function_shadowed_refs,
				FunctionExpression: rewrite_function_shadowed_refs,
				ArrowFunctionExpression: rewrite_function_shadowed_refs,
				BlockStatement: rewrite_block_shadowed_refs,
				StaticBlock: rewrite_static_block_shadowed_refs,
				CatchClause: rewrite_head_shadowed_refs,
				ForStatement: rewrite_head_shadowed_refs,
				ForInStatement: rewrite_head_shadowed_refs,
				ForOfStatement: rewrite_head_shadowed_refs,
				SwitchStatement: rewrite_switch_shadowed_refs,
				ClassExpression: rewrite_class_shadowed_refs,
				TSEnumDeclaration: rewrite_enum_shadowed_refs,
			},
		)
	);
}

/**
 * Whether `node` is TypeScript type syntax: a type annotation, type parameters
 * or arguments, the type of an `as`, `satisfies`, or `<T>` assertion, or a
 * type alias or interface declaration.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_type_only_node(node) {
	return (
		node.type === 'TSTypeAnnotation' ||
		node.type === 'TSTypeAliasDeclaration' ||
		node.type === 'TSInterfaceDeclaration' ||
		node.type === 'TSTypeParameterDeclaration' ||
		node.type === 'TSTypeParameterInstantiation' ||
		node.type === 'TSTypeReference' ||
		node.type === 'TSTypeLiteral' ||
		node.type === 'TSTypeOperator' ||
		/^TS[A-Za-z]*(Type|Keyword)$/.test(node.type)
	);
}

/**
 * @param {AST.Identifier} identifier
 * @param {AST.Node} parent
 * @returns {boolean}
 */
function is_runtime_reference(identifier, parent) {
	if (parent.type === 'JSXExpressionContainer') {
		return parent.expression === identifier;
	}
	if (parent.type === 'JSXAttribute') {
		return (
			parent.value?.type === 'JSXExpressionContainer' && parent.value.expression === identifier
		);
	}
	return is_reference(identifier, parent);
}

/**
 * @param {AST.Pattern} pattern
 * @param {AST.Expression} source
 * @returns {Map<string, AST.Expression> | null}
 */
function create_pattern_replacements(pattern, source) {
	/** @type {Map<string, AST.Expression>} */
	const replacements = new Map();
	return collect_pattern_replacements(pattern, source, replacements) ? replacements : null;
}

/**
 * @param {AST.Pattern | null} pattern
 * @param {AST.Expression} source
 * @param {Map<string, AST.Expression>} replacements
 * @returns {boolean}
 */
function collect_pattern_replacements(pattern, source, replacements) {
	if (!pattern) return true;

	switch (pattern.type) {
		case 'Identifier':
			replacements.set(pattern.name, source);
			return true;
		case 'ObjectPattern':
			for (const property of pattern.properties || []) {
				if (property.type === 'RestElement' || property.computed) {
					return false;
				}
				if (
					property.type !== 'Property' ||
					!collect_pattern_replacements(
						property.value,
						create_property_member_expression(source, property.key),
						replacements,
					)
				) {
					return false;
				}
			}
			return true;
		case 'ArrayPattern':
			for (let index = 0; index < (pattern.elements || []).length; index++) {
				const element = pattern.elements[index];
				if (
					element &&
					!collect_pattern_replacements(
						element,
						create_index_member_expression(source, index),
						replacements,
					)
				) {
					return false;
				}
			}
			return true;
		default:
			return false;
	}
}

/**
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.Function} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_function_shadowed_refs(node, { state, next, visit }) {
	const shadowed_names = new Set(state.shadowed_names);
	if (node.type !== 'ArrowFunctionExpression' && node.id) {
		collect_pattern_names(node.id, shadowed_names);
	}
	for (const param of node.params || []) {
		collect_pattern_names(param, shadowed_names);
	}
	collect_function_var_names(node.body, shadowed_names);
	const inner = { ...state, shadowed_names };

	// A parameter's decorators run in the enclosing scope, before the
	// parameters exist: they are walked with the outer names and put back.
	/** @typedef {AST.Node & { decorators?: AST.Node[] }} DecoratedNode */
	/** @param {AST.Node} param */
	const decorated = (param) =>
		/** @type {DecoratedNode} */ (
			param.type === 'TSParameterProperty'
				? /** @type {{ parameter: AST.Node }} */ (/** @type {unknown} */ (param)).parameter
				: param
		);
	/** @type {Map<number, AST.Node[]>} */
	const decorators = new Map();
	const params = (node.params || []).map((param, index) => {
		const target = decorated(/** @type {AST.Node} */ (param));
		if (!target.decorators?.length) return param;
		decorators.set(
			index,
			target.decorators.map((decorator) => /** @type {AST.Node} */ (visit(decorator, state))),
		);
		return with_decorators(/** @type {AST.Node} */ (param), []);
	});
	if (decorators.size === 0) return next(inner);

	const walked = /** @type {AST.Function} */ (
		visit(/** @type {AST.Node} */ ({ ...node, params }), inner)
	);
	return /** @type {AST.Node} */ ({
		...walked,
		params: walked.params.map((param, index) => {
			const outer = decorators.get(index);
			return outer ? with_decorators(/** @type {AST.Node} */ (param), outer) : param;
		}),
	});
}

/**
 * `param`, a parameter or a constructor's parameter property, with its
 * decorators replaced.
 *
 * @param {AST.Node} param
 * @param {AST.Node[]} decorators
 * @returns {AST.Pattern}
 */
function with_decorators(param, decorators) {
	if (param.type === 'TSParameterProperty') {
		const property = /** @type {{ parameter: AST.Node }} */ (/** @type {unknown} */ (param));
		return /** @type {AST.Pattern} */ (
			/** @type {unknown} */ ({ ...param, parameter: { ...property.parameter, decorators } })
		);
	}
	return /** @type {AST.Pattern} */ (/** @type {unknown} */ ({ ...param, decorators }));
}

/**
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.BlockStatement} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_block_shadowed_refs(node, { state, next }) {
	const shadowed_names = new Set(state.shadowed_names);
	collect_block_lexical_names(node.body, shadowed_names);
	return next({ ...state, shadowed_names });
}

/**
 * A class `static` block is a function body: its `var`s are its own too.
 *
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.StaticBlock} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_static_block_shadowed_refs(node, { state, next }) {
	const shadowed_names = new Set(state.shadowed_names);
	collect_block_lexical_names(node.body, shadowed_names);
	collect_function_var_names(node.body, shadowed_names);
	return next({ ...state, shadowed_names });
}

/**
 * The names a `catch` clause's parameter or a `for` head declares, which
 * shadow the outer ones in the whole statement. A `let` or `const` head's
 * names are in their temporal dead zone in the loop's own expressions, the
 * right-hand side of `for (const row of row.children)` included, which reads
 * the inner `row` and throws, so those stay as written too.
 *
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.CatchClause | AST.ForStatement | AST.ForInStatement | AST.ForOfStatement} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_head_shadowed_refs(node, { state, next }) {
	/** @type {AST.Node[]} */
	const bindings = [];
	if (node.type === 'CatchClause' && node.param) bindings.push(node.param);
	const head =
		node.type === 'ForStatement'
			? node.init
			: node.type === 'ForInStatement' || node.type === 'ForOfStatement'
				? node.left
				: null;
	if (head?.type === 'VariableDeclaration') {
		for (const declarator of head.declarations) bindings.push(declarator.id);
	}
	if (bindings.length === 0) return next();
	const shadowed_names = new Set(state.shadowed_names);
	for (const binding of bindings) collect_pattern_names(binding, shadowed_names);
	return next({ ...state, shadowed_names });
}

/**
 * A `switch`'s cases share one block, which its discriminant is read outside of.
 *
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.SwitchStatement} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.SwitchStatement}
 */
function rewrite_switch_shadowed_refs(node, { state, visit }) {
	const shadowed_names = new Set(state.shadowed_names);
	collect_block_lexical_names(
		node.cases.flatMap((switch_case) => switch_case.consequent),
		shadowed_names,
	);
	const inner = { ...state, shadowed_names };
	return {
		...node,
		discriminant: /** @type {AST.Expression} */ (visit(node.discriminant, state)),
		cases: node.cases.map(
			(switch_case) => /** @type {AST.SwitchCase} */ (visit(switch_case, inner)),
		),
	};
}

/**
 * An `enum`'s members are bound inside it: a member's initializer reads an
 * earlier member by its name. (Members of another declaration of the same
 * `enum` are in scope too; those aren't collected.)
 *
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.Node} node A `TSEnumDeclaration`.
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_enum_shadowed_refs(node, { state, next }) {
	const members =
		/** @type {{ body?: { members?: { id: AST.Node }[] }, members?: { id: AST.Node }[] }} */ (
			/** @type {unknown} */ (node)
		);
	const shadowed_names = new Set(state.shadowed_names);
	for (const member of members.body?.members ?? members.members ?? []) {
		const id = /** @type {AST.Node} */ (member.id);
		if (id.type === 'Identifier') shadowed_names.add(id.name);
		// A quoted member (`"row" = 1`) is read by its name too.
		else if (id.type === 'Literal' && typeof id.value === 'string') shadowed_names.add(id.value);
	}
	return next({ ...state, shadowed_names });
}

/**
 * A class expression's name is bound inside it, its heritage included.
 *
 * @template {{ shadowed_names: Set<string> }} S
 * @param {AST.ClassExpression} node
 * @param {import('zimmerframe').Context<AST.Node, S>} context
 * @returns {AST.Node | void}
 */
function rewrite_class_shadowed_refs(node, { state, next }) {
	if (!node.id) return next();
	const shadowed_names = new Set(state.shadowed_names);
	collect_pattern_names(node.id, shadowed_names);
	return next({ ...state, shadowed_names });
}

/**
 * @param {AST.Statement[]} statements
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_block_lexical_names(statements, names) {
	for (const statement of statements || []) {
		if (statement.type === 'VariableDeclaration' && statement.kind !== 'var') {
			for (const declaration of statement.declarations || []) {
				collect_pattern_names(declaration.id, names);
			}
			continue;
		}

		if (
			(statement.type === 'FunctionDeclaration' || statement.type === 'ClassDeclaration') &&
			statement.id
		) {
			collect_pattern_names(statement.id, names);
			continue;
		}

		// An `enum` or a namespace, which the statement types leave out.
		const declaration = /** @type {AST.Node} */ (statement);
		if (
			(declaration.type === 'TSEnumDeclaration' || declaration.type === 'TSModuleDeclaration') &&
			declaration.id.type === 'Identifier'
		) {
			collect_pattern_names(declaration.id, names);
		}
	}
}

/**
 * @param {AST.Node | AST.Node[]} node
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_function_var_names(node, names) {
	if (!node || typeof node !== 'object') return;

	if (Array.isArray(node)) {
		for (const child of node) {
			collect_function_var_names(child, names);
		}
		return;
	}

	if (
		node.type === 'FunctionDeclaration' ||
		node.type === 'FunctionExpression' ||
		node.type === 'ArrowFunctionExpression' ||
		node.type === 'ClassDeclaration' ||
		node.type === 'ClassExpression' ||
		// A namespace's `var`s are its own.
		node.type === 'TSModuleDeclaration'
	) {
		return;
	}

	if (node.type === 'VariableDeclaration' && node.kind === 'var') {
		for (const declaration of node.declarations || []) {
			collect_pattern_names(declaration.id, names);
		}
	}

	const traversable = /** @type {AST.TraversableAstNode} */ (node);
	for (const key of Object.keys(traversable)) {
		if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
			continue;
		}
		const value = traversable[key];
		if (Array.isArray(value)) {
			for (const child of value) {
				if (child && typeof child === 'object' && 'type' in child) {
					collect_function_var_names(/** @type {AST.Node} */ (child), names);
				}
			}
		} else if (value && typeof value === 'object' && 'type' in value) {
			collect_function_var_names(/** @type {AST.Node} */ (value), names);
		}
	}
}

/**
 * @param {AST.Node | null} node
 * @param {Set<string>} names
 * @returns {void}
 */
function collect_pattern_names(node, names) {
	if (!node) return;

	switch (node.type) {
		case 'Identifier':
			names.add(node.name);
			break;
		case 'RestElement':
			collect_pattern_names(node.argument, names);
			break;
		case 'AssignmentPattern':
			collect_pattern_names(node.left, names);
			break;
		case 'ArrayPattern':
			for (const element of node.elements || []) {
				collect_pattern_names(element, names);
			}
			break;
		case 'ObjectPattern':
			for (const property of node.properties || []) {
				collect_pattern_names(property, names);
			}
			break;
		case 'Property':
			collect_pattern_names(node.value, names);
			break;
		// A constructor's parameter property (`constructor(public row)`).
		case 'TSParameterProperty':
			collect_pattern_names(
				/** @type {AST.Node} */ (/** @type {unknown} */ (node.parameter)),
				names,
			);
			break;
	}
}

/**
 * @param {AST.Expression} object
 * @param {AST.Expression | AST.PrivateIdentifier} key
 * @returns {AST.MemberExpression}
 */
function create_property_member_expression(object, key) {
	if (key?.type === 'Identifier') {
		return create_member_expression(clone_ast_node(object), clone_identifier(key), false, key);
	}

	return create_member_expression(clone_ast_node(object), clone_ast_node(key), true, key);
}

/**
 * @param {AST.Expression} object
 * @param {number} index
 * @returns {AST.MemberExpression}
 */
function create_index_member_expression(object, index) {
	return create_member_expression(clone_ast_node(object), b.literal(index), true, object);
}

/**
 * @param {AST.Identifier} identifier
 * @returns {AST.MemberExpression}
 */
function create_value_member_expression(identifier) {
	return create_member_expression(clone_identifier(identifier), 'value', false, identifier);
}

/**
 * @param {AST.Expression} object
 * @param {string | AST.Expression | AST.PrivateIdentifier} property
 * @param {boolean} computed
 * @param {AST.Node} source_node
 * @returns {AST.MemberExpression}
 */
function create_member_expression(object, property, computed, source_node) {
	return b.member(
		object,
		property,
		computed,
		false,
		has_location(source_node) ? source_node : undefined,
	);
}

/**
 * @param {AST.Function} fn
 * @returns {AST.FunctionExpression | AST.ArrowFunctionExpression}
 */
function function_declaration_to_expression(fn) {
	if (fn.type === 'ArrowFunctionExpression') {
		return fn;
	}

	const expression = b.function(
		fn.id ?? null,
		fn.params,
		fn.body,
		fn.async,
		fn.typeParameters,
		has_location(fn) ? fn : undefined,
	);
	expression.generator = fn.generator;
	expression.metadata = { ...(fn.metadata || {}), path: fn.metadata?.path || [] };
	return expression;
}

/**
 * Vue's JSX transform treats some prop names ending in `ref` as template-ref
 * sugar on components. Keep those as ordinary runtime props by hiding the
 * static prop name behind an object spread before Vue sees the JSX. Type-only
 * virtual TSX skips that spread so Volar can offer completions on the real
 * component prop name.
 *
 * @param {ESTreeJSX.JSXAttributeNode[]} attrs
 * @param {TransformContext} transform_context
 * @returns {ESTreeJSX.JSXAttributeNode[]}
 */
function preprocess_ref_attributes(attrs, transform_context) {
	const result = [];
	for (const attr of attrs) {
		if (!transform_context.typeOnly && is_vue_named_ref_attribute(attr)) {
			result.push(create_vue_named_ref_spread(attr));
			continue;
		}
		result.push(attr);
	}
	return result;
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {boolean}
 */
function is_vue_named_ref_attribute(attr) {
	const attr_name = get_vue_attribute_name(attr);
	const value = get_vue_attribute_expression(attr);
	return !!(
		attr_name &&
		attr_name !== 'ref' &&
		attr.type === 'JSXAttribute' &&
		value &&
		is_vue_ref_prop_name(attr_name)
	);
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function is_vue_ref_prop_name(name) {
	return /(?:^|[-_])ref$/i.test(name) || /Ref$/.test(name);
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {ESTreeJSX.JSXAttributeNode}
 */
function create_vue_named_ref_spread(attr) {
	if (attr.type === 'JSXSpreadAttribute') return attr;
	const attr_name = get_vue_attribute_name(attr);
	const value = get_vue_attribute_expression(attr);
	if (attr_name === null) return attr;
	const prop = b.prop('init', b.key(attr_name), value ?? b.literal(true), false, false);
	const source = has_location(attr) ? attr : undefined;
	return b.jsx_spread_attribute(b.object([prop], source), source);
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {string | null}
 */
function get_vue_attribute_name(attr) {
	if (attr.type === 'JSXAttribute') {
		return attr.name?.type === 'JSXIdentifier' ? attr.name.name : null;
	}
	return null;
}

/**
 * @param {ESTreeJSX.JSXAttributeNode} attr
 * @returns {AST.Expression | ESTreeJSX.JSXEmptyExpression | null}
 */
function get_vue_attribute_expression(attr) {
	if (attr.type === 'JSXSpreadAttribute') return attr.argument;
	const value = attr.value;
	return value?.type === 'JSXExpressionContainer' ? value.expression : value;
}

/**
 * @param {AST.TSRXJSXElement} node
 * @param {AST.Node[]} walked_children
 * @param {AST.Node[]} raw_children
 * @param {ESTreeJSX.JSXAttributeNode[]} attributes
 * @returns {{ children: ESTreeJSX.JSXElement['children']; selfClosing?: boolean } | null}
 */
function rewrite_host_text_children(node, walked_children, raw_children, attributes) {
	const source_children = raw_children || walked_children;
	const is_composite = is_component_like_element(node);

	if (
		!is_composite &&
		source_children.length === 1 &&
		/** @type {{ type: string }} */ (source_children[0]).type === 'Text'
	) {
		return null;
	}

	return null;
}

/**
 * @param {AST.Expression | ESTreeJSX.JSXEmptyExpression} expression
 * @param {AST.Node} [source_node]
 * @returns {ESTreeJSX.JSXExpressionContainer}
 */
function to_jsx_expression_container(expression, source_node = expression) {
	return b.jsx_expression_container(
		expression,
		has_location(source_node) ? source_node : undefined,
	);
}

/**
 * Whether `specifier` of `declaration` imports `defineVaporComponent` from
 * `vue-jsx-vapor` under its own name, as a value or as a type.
 *
 * @param {AST.ImportDeclaration | AST.TSRXImportDeclaration} declaration
 * @param {AST.ImportDeclaration['specifiers'][number]} specifier
 * @returns {boolean}
 */
function imports_define_vapor_component(declaration, specifier) {
	return (
		declaration.source.type === 'Literal' &&
		declaration.source.value === 'vue-jsx-vapor' &&
		specifier.type === 'ImportSpecifier' &&
		imported_name(specifier) === DEFINE_VAPOR_COMPONENT &&
		specifier.local.name === DEFINE_VAPOR_COMPONENT
	);
}

/**
 * The name an import specifier imports, written as an identifier or quoted
 * (`import { "a" as a }`).
 *
 * @param {AST.ImportSpecifier} specifier
 * @returns {string | undefined}
 */
function imported_name(specifier) {
	const imported = specifier.imported;
	if (imported?.type === 'Identifier') return imported.name;
	if (imported?.type === 'Literal' && typeof imported.value === 'string') return imported.value;
	return undefined;
}

/**
 * Whether the module may bind `Fragment` to something other than Vue's: any
 * identifier `Fragment` in a value position, at any depth, other than in a
 * value import of `Fragment` from `vue`. Declarations of every form count, and
 * so do references, which costs only the row's key; a property name or a type
 * doesn't.
 *
 * @param {AST.Program} program
 * @returns {boolean}
 */
function declares_other_fragment(program) {
	let found = false;
	walk(/** @type {AST.Node} */ (program), null, {
		_(node, { next }) {
			// A type names no runtime value.
			if (!found && !is_type_only_node(node)) next();
		},
		ImportDeclaration(node) {
			for (const specifier of node.specifiers) {
				if (specifier.local.name !== 'Fragment') continue;
				const vue_value =
					/** @type {AST.Literal} */ (node.source).value === 'vue' &&
					node.importKind !== 'type' &&
					specifier.type === 'ImportSpecifier' &&
					specifier.importKind !== 'type' &&
					imported_name(specifier) === 'Fragment';
				if (!vue_value) found = true;
			}
		},
		Identifier(node, { path }) {
			if (node.name !== 'Fragment') return;
			const parent = /** @type {AST.Node & { computed?: boolean, shorthand?: boolean }} */ (
				path.at(-1)
			);
			const name_only =
				!parent.computed &&
				((parent.type === 'MemberExpression' && parent.property === node) ||
					((parent.type === 'Property' ||
						parent.type === 'MethodDefinition' ||
						parent.type === 'PropertyDefinition') &&
						parent.key === node &&
						!parent.shorthand));
			if (!name_only) found = true;
		},
	});
	return found;
}

/**
 * Rewrites the `<__Fragment key>` rows the shared lowering generated (their
 * names have no source location). vue-jsx-vapor's server build passes a
 * fragment's children as an array only when its tag is spelled `Fragment`;
 * under any other name it passes them as slots, which Vue's `Fragment`
 * doesn't render. So a row becomes `<Fragment key>`, with `Fragment` imported
 * from `vue`, unless the module declares something else by that name, and then
 * an unkeyed `<>` fragment: a loop that doesn't render through `VaporFor`
 * recreates its rows when they move (#178), so the key keeps no row state.
 *
 * @param {AST.Program} program
 * @param {boolean} keyed
 * @returns {void}
 */
function rewrite_generated_fragments(program, keyed) {
	/** @param {ESTreeJSX.JSXElement['openingElement']['name'] | undefined} name */
	const is_generated = (name) =>
		name?.type === 'JSXIdentifier' && name.name === FRAGMENT_INTERNAL_NAME && !has_location(name);
	const rewritten = walk(/** @type {AST.Node} */ (program), null, {
		JSXElement(node, { next }) {
			const element = /** @type {ESTreeJSX.JSXElement} */ (/** @type {unknown} */ (node));
			if (!is_generated(element.openingElement.name)) return next();
			const walked = /** @type {ESTreeJSX.JSXElement} */ (next() ?? element);
			if (!keyed) {
				return /** @type {AST.Node} */ (/** @type {unknown} */ (b.jsx_fragment(walked.children)));
			}
			for (const name of [walked.openingElement.name, walked.closingElement?.name]) {
				if (is_generated(name)) /** @type {ESTreeJSX.JSXIdentifier} */ (name).name = 'Fragment';
			}
			return walked;
		},
	});
	program.body = /** @type {AST.Program} */ (rewritten).body;
}

/**
 * Turn an authored type-only import of `defineVaporComponent` from
 * `vue-jsx-vapor` into the value import the generated components need. The
 * specifier is replaced by one without a location, as for a name the compiler
 * adds, so the editor maps no edit of the whole import back to the source.
 *
 * @param {AST.Program} program
 * @returns {void}
 */
function promote_type_only_define_vapor_component_import(program) {
	for (const statement of program.body) {
		if (statement.type !== 'ImportDeclaration') continue;
		const index = statement.specifiers.findIndex(
			(specifier) =>
				imports_define_vapor_component(statement, specifier) &&
				(statement.importKind === 'type' ||
					/** @type {AST.ImportSpecifier} */ (specifier).importKind === 'type'),
		);
		if (index === -1) continue;
		if (statement.importKind === 'type') {
			statement.importKind = 'value';
			for (const specifier of statement.specifiers) {
				if (specifier.type === 'ImportSpecifier') specifier.importKind = 'type';
			}
		}
		statement.specifiers[index] = create_import_specifier(DEFINE_VAPOR_COMPONENT);
		return;
	}
}

/**
 * Report each authored binding named `defineVaporComponent`. vue-jsx-vapor
 * finds components by calls to that name, and the compiler wraps each
 * component in the one from `vue-jsx-vapor`, so the module can't declare or
 * shadow it. An import of it from `vue-jsx-vapor` itself is the binding the
 * compiler needs.
 *
 * @param {AST.Program} program
 * @param {TransformContext} transform_context
 * @returns {boolean} whether it reported one
 */
function report_define_vapor_component_bindings(program, transform_context) {
	/** @type {Set<number>} */
	const reported = new Set();

	/** @param {AST.Node | null | undefined} pattern */
	const check = (pattern) => {
		for (const id of pattern_identifiers(pattern)) {
			if (id.name !== DEFINE_VAPOR_COMPONENT || !has_location(id)) continue;
			// The transform can carry one authored node to more than one place.
			if (reported.has(id.start)) continue;
			reported.add(id.start);
			error(
				TSRX_ERRORS.DEFINE_VAPOR_COMPONENT_BINDING,
				transform_context.filename,
				id,
				transform_context.errors,
				transform_context.comments,
			);
		}
	};

	/** @param {AST.Function} node */
	const check_function = (node) => {
		if (node.type !== 'ArrowFunctionExpression') check(node.id);
		for (const param of node.params) check(param);
	};

	walk(/** @type {AST.Node} */ (program), null, {
		ImportDeclaration(node) {
			for (const specifier of node.specifiers) {
				if (!imports_define_vapor_component(node, specifier)) check(specifier.local);
			}
		},
		VariableDeclarator(node, { next }) {
			check(node.id);
			next();
		},
		FunctionDeclaration(node, { next }) {
			check_function(node);
			next();
		},
		FunctionExpression(node, { next }) {
			check_function(node);
			next();
		},
		ArrowFunctionExpression(node, { next }) {
			check_function(node);
			next();
		},
		// `declare function`: its parameters only name types.
		TSDeclareFunction(node) {
			check(node.id);
		},
		ClassDeclaration(node, { next }) {
			check(node.id);
			next();
		},
		ClassExpression(node, { next }) {
			check(node.id);
			next();
		},
		CatchClause(node, { next }) {
			check(node.param);
			next();
		},
		TSEnumDeclaration(node, { next }) {
			check(node.id);
			next();
		},
		TSModuleDeclaration(node, { next }) {
			if (is_instantiated_namespace(node)) check(node.id);
			next();
		},
		TSImportEqualsDeclaration(node, { next }) {
			check(node.id);
			next();
		},
	});

	return reported.size > 0;
}

/**
 * Whether a namespace declares a value, as TypeScript decides: a namespace of
 * interfaces, type aliases and namespaces of those binds only a type.
 *
 * @param {AST.TSModuleDeclaration} node
 * @returns {boolean}
 */
function is_instantiated_namespace(node) {
	const body = node.body;
	if (!body) return false;
	if (body.type === 'TSModuleDeclaration') return is_instantiated_namespace(body);
	return body.body.some((statement) => {
		const declaration = /** @type {AST.Node} */ (
			statement.type === 'ExportNamedDeclaration' && statement.declaration
				? statement.declaration
				: statement
		);
		switch (declaration.type) {
			case 'TSInterfaceDeclaration':
			case 'TSTypeAliasDeclaration':
				return false;
			case 'TSModuleDeclaration':
				return is_instantiated_namespace(declaration);
			default:
				return true;
		}
	});
}

/**
 * The identifiers a binding pattern declares.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Identifier[]}
 */
function pattern_identifiers(node) {
	switch (node?.type) {
		case 'Identifier':
			return [node];
		case 'RestElement':
			return pattern_identifiers(node.argument);
		case 'AssignmentPattern':
			return pattern_identifiers(node.left);
		case 'ArrayPattern':
			return node.elements.flatMap(pattern_identifiers);
		case 'ObjectPattern':
			return node.properties.flatMap((property) =>
				pattern_identifiers(property.type === 'Property' ? property.value : property),
			);
		case 'TSParameterProperty':
			return pattern_identifiers(/** @type {AST.Node} */ (/** @type {unknown} */ (node.parameter)));
		default:
			return [];
	}
}

/**
 * @param {import('estree').Program} program
 * @param {TransformContext} transform_context
 * @returns {void}
 */
function inject_vue_imports(program, transform_context) {
	const merge_refs_source = transform_context.platform.imports.mergeRefs;
	const ref_prop_source = transform_context.platform.imports.refProp;

	if (transform_context.needs_define_vapor_component) {
		promote_type_only_define_vapor_component_import(program);
	}
	const reported_define_vapor_component = report_define_vapor_component_bindings(
		program,
		transform_context,
	);

	// After the error the authored binding keeps the name, and an import could
	// only declare it a second time.
	if (transform_context.needs_define_vapor_component && !reported_define_vapor_component) {
		ensure_named_import(program, 'vue-jsx-vapor', DEFINE_VAPOR_COMPONENT);
	}

	const iterable_source = transform_context.platform.imports.forOfIterableHelper;
	if (iterable_source) {
		if (transform_context.needs_for_items) {
			ensure_named_import(program, iterable_source, 'for_items', FOR_ITEMS_INTERNAL_NAME);
		}
		if (transform_context.needs_for_of_iterable) {
			ensure_named_import(program, iterable_source, 'map_iterable', MAP_ITERABLE_INTERNAL_NAME);
		}
		// A `@for` body that awaits is `await map_iterable_async(...)`. The
		// shared pass sets this on its own, including for a plain async
		// function, which Vue still compiles.
		if (transform_context.needs_for_of_iterable_async) {
			ensure_named_import(
				program,
				iterable_source,
				'map_iterable_async',
				MAP_ITERABLE_ASYNC_INTERNAL_NAME,
			);
		}
	}

	if (transform_context.needs_vapor_for) {
		ensure_named_import(program, 'vue-jsx-vapor', 'VaporFor', VAPOR_FOR_INTERNAL_NAME);
	}

	if (transform_context.needs_vapor_computed) {
		// Its own declaration: an authored `import type` or `import * as` from
		// 'vue' can't take a value specifier.
		insertAfterDirectives(program, [
			b.imports([['computed', VUE_COMPUTED_INTERNAL_NAME, 'value']], 'vue'),
		]);
	}

	if (instance_computed_contexts.has(transform_context)) {
		ensure_named_import(
			program,
			/** @type {VuePlatform} */ (transform_context.platform).imports.instanceComputed,
			'instance_computed',
			INSTANCE_COMPUTED_INTERNAL_NAME,
		);
	}

	if (transform_context.needs_use_slots) {
		ensure_named_import(program, 'vue', 'useSlots', USE_SLOTS_INTERNAL_NAME);
	}

	if (transform_context.needs_suspense) {
		ensure_named_import(program, 'vue', 'Suspense', SUSPENSE_INTERNAL_NAME);
	}

	// A keyed row whose body is a fragment, in a loop that doesn't render
	// through `VaporFor`, is a `<Fragment key>`, which vue-jsx-vapor lowers to a
	// keyed fragment.
	if (transform_context.needs_fragment) {
		if (!declares_other_fragment(program)) {
			rewrite_generated_fragments(program, true);
			ensure_named_import(program, 'vue', 'Fragment');
		} else {
			rewrite_generated_fragments(program, false);
		}
	}

	const fragment_boundaries = fragment_boundary_contexts.get(transform_context);
	if (
		transform_context.needs_error_boundary &&
		(!fragment_boundaries || fragment_boundaries.plain)
	) {
		ensure_named_import(
			program,
			transform_context.platform.imports.errorBoundary,
			'TsrxErrorBoundary',
			ERROR_BOUNDARY_INTERNAL_NAME,
		);
	}

	if (fragment_boundaries) {
		ensure_named_import(
			program,
			transform_context.platform.imports.errorBoundary,
			'TsrxFragmentErrorBoundary',
			FRAGMENT_ERROR_BOUNDARY_INTERNAL_NAME,
		);
	}

	if (transform_context.needs_pending_body) {
		ensure_named_import(
			program,
			transform_context.platform.imports.errorBoundary,
			'TsrxPendingBody',
			PENDING_BODY_INTERNAL_NAME,
		);
	}

	const scope_source = /** @type {VuePlatform} */ (transform_context.platform).imports.scope;

	if (transform_context.needs_scope) {
		ensure_named_import(program, scope_source, 'TsrxScope', SCOPE_INTERNAL_NAME);
	}

	if (transform_context.needs_fragment_scope) {
		ensure_named_import(program, scope_source, 'TsrxFragmentScope', FRAGMENT_SCOPE_INTERNAL_NAME);
	}

	if (transform_context.needs_scope || transform_context.needs_fragment_scope) {
		ensure_named_import(program, scope_source, 'scope_content', SCOPE_CONTENT_INTERNAL_NAME);
	}

	if (transform_context.needs_merge_refs && merge_refs_source) {
		ensure_named_import(program, merge_refs_source, 'mergeRefs', MERGE_REFS_INTERNAL_NAME);
	}

	if (transform_context.needs_join_scope_class && ref_prop_source) {
		ensure_named_import(
			program,
			ref_prop_source,
			'join_scope_class',
			JOIN_SCOPE_CLASS_INTERNAL_NAME,
		);
	}

	if (transform_context.needs_normalize_spread_props && ref_prop_source) {
		ensure_named_import(
			program,
			ref_prop_source,
			'normalize_spread_props',
			NORMALIZE_SPREAD_PROPS_INTERNAL_NAME,
		);
	}

	if (transform_context.needs_normalize_spread_props_for_ref_attr && ref_prop_source) {
		ensure_named_import(
			program,
			ref_prop_source,
			'normalize_spread_props_for_ref_attr',
			NORMALIZE_SPREAD_PROPS_FOR_REF_ATTR_INTERNAL_NAME,
		);
	}
}

/**
 * Import `name` as `local` from `source` unless a named value import of
 * `source` already has it, in any declaration: an authored
 * `import { Suspense } from 'vue'` can follow the keyed slot's `computed`
 * import. Otherwise add it to the first named value import of `source`, or
 * give it an import of its own.
 *
 * @param {import('estree').Program} program
 * @param {string} source
 * @param {string} name
 * @param {string} [local]
 * @returns {void}
 */
function ensure_named_import(program, source, name, local = name) {
	/** @type {import('estree').ImportDeclaration | undefined} */
	let first;
	for (const statement of program.body) {
		if (statement.type !== 'ImportDeclaration' || statement.source?.value !== source) {
			continue;
		}
		// A type-only import is erased from the build, and a namespace import
		// takes no named specifiers: the helper gets an import of its own.
		if (
			statement.importKind === 'type' ||
			statement.specifiers.some((specifier) => specifier.type === 'ImportNamespaceSpecifier')
		) {
			continue;
		}

		const has_specifier = statement.specifiers.some(
			(specifier) =>
				specifier.type === 'ImportSpecifier' &&
				specifier.importKind !== 'type' &&
				imported_name(specifier) === name &&
				specifier.local?.name === local,
		);

		if (has_specifier) {
			return;
		}

		first ??= statement;
	}

	if (first) {
		first.specifiers.push(create_import_specifier(name, local));
		return;
	}

	insertAfterDirectives(program, [b.imports([[name, local, 'value']], source)]);
}

/**
 * @param {string} name
 * @param {string} [local]
 * @returns {AST.ImportSpecifier}
 */
function create_import_specifier(name, local = name) {
	return b.import_specifier(name, local, 'value');
}
