import type * as AST from 'estree';
import type * as ESTreeJSX from 'estree-jsx';
import type { RawSourceMap } from 'source-map';
import type { CompileError, JsxHelperComponent, JsxHelperState, RuntimeImportMode } from './index';

/**
 * Result returned by a JSX platform transform (React, Preact, Solid).
 */
export interface JsxTransformResult {
	ast: AST.Program;
	code: string;
	/**
	 * Esrap-shaped source map over the generated TSX. Consumed by
	 * `create_volar_mappings_result` to build Volar code mappings and by
	 * downstream Vite / Rollup plugins to chain source maps.
	 */
	map: RawSourceMap;
	/** Rendered CSS for the module, or `''` when the module emits no styles. */
	css: string;
	/**
	 * Space-separated scope hashes for the rendered CSS, or `null` when the
	 * module emits no styles. When multiple `<style>` blocks contribute, the
	 * hashes appear in source order.
	 */
	cssHash: string | null;
}

/**
 * Per-call transform context that the JSX factory passes into every visitor
 * and platform hook.
 */
export interface JsxTransformContext {
	platform: JsxPlatform;
	local_statement_component_index: number;
	needs_error_boundary: boolean;
	needs_try_body: boolean;
	/** Counts `@try` sites, which runtime output keys `try1`, `try2`, …. */
	try_site_index: number;
	needs_suspense: boolean;
	needs_merge_refs: boolean;
	needs_merge_spread_class: boolean;
	needs_join_scope_class: boolean;
	needs_normalize_spread_props: boolean;
	needs_normalize_spread_props_for_ref_attr: boolean;
	needs_spread_ref_bags: boolean;
	needs_fragment: boolean;
	needs_dynamic_element: boolean;
	needs_dynamic_factory: boolean;
	/** The dynamic-tag factory's local name, when the platform gives a `local`. */
	dynamic_factory_local?: string;
	needs_for_of_iterable: boolean;
	needs_for_of_iterable_async: boolean;
	needs_show: boolean;
	needs_for: boolean;
	needs_switch: boolean;
	/** Solid: a `@switch` reads its discriminant through `createMemo`. */
	needs_switch_memo?: boolean;
	/** Solid: a fallback body with setup runs through `untrack`. */
	needs_untrack?: boolean;
	needs_match: boolean;
	needs_errored: boolean;
	needs_loading: boolean;
	needs_for_items: boolean;
	needs_for_keyed_rows: boolean;
	needs_for_memo: boolean;
	needs_define_vapor_component: boolean;
	needs_vapor_for: boolean;
	needs_vapor_computed: boolean;
	/** Vue: a component reads its children from the default slot. */
	needs_use_slots?: boolean;
	/** Vue: a `@pending` body renders through `TsrxPendingBody`. */
	needs_pending_body?: boolean;
	/** Vue: a branch or a case with setup statements renders through `TsrxScope`. */
	needs_scope?: boolean;
	/** Vue: an `@if` branch that is a dynamic tag renders through `TsrxFragmentScope`. */
	needs_fragment_scope?: boolean;
	stylesheets: AST.CSS.StyleSheet[];
	type_only_style_anchors: AST.Statement[];
	helper_state: JsxHelperState | null;
	/** The names of the module-level statics hoisted so far. */
	static_names: Set<string>;
	/** Set once a helper is declared beside a component inside another function. */
	has_local_helpers?: boolean;
	available_bindings: Map<string, AST.Identifier>;
	/**
	 * Start offsets of the `await`s that `hooks.validateComponentAwait`
	 * reported. The shared checks for an `await` the output can't hold skip
	 * these, so each `await` is reported once.
	 */
	rejected_awaits: Set<number>;
	/**
	 * Whether each tag in the module can be read where a static hoisted out of
	 * it runs, keyed by the start of the identifier the tag starts with.
	 * Computed on first use.
	 */
	hoistable_tags: () => Map<number, boolean>;
	inside_element_child?: boolean;
	/**
	 * True inside a function that is not a component, or a namespace body,
	 * where a component keeps its statics and helper components in place.
	 */
	in_local_helper_scope?: boolean;
	/** Full source text for source-aware diagnostics. */
	source: string;
	/** Source filename for diagnostics; null when the caller did not supply one. */
	filename: string | null;
	/** True when recoverable errors should be collected onto `errors` instead of thrown. */
	collect: boolean;
	/** Collected non-fatal errors. Undefined when `collect` is false. */
	errors: CompileError[] | undefined;
	/** Module-level comments used to honor `@tsrx-ignore` / `@tsrx-expect-error`. */
	comments: AST.CommentWithLocation[] | undefined;
	/** True when emitting a type-only virtual TSX module. */
	typeOnly: boolean;
	/** True when strict template canonicality checks (`tsrx.strict`) are enabled. */
	strict: boolean;
	/** True when the module's directive prologue holds `"use server"`. */
	uses_server_directive: boolean;
	/**
	 * True when generated nodes may be anchored on the directive keyword that
	 * produced them. Off by default; the emitted code and its source map are
	 * unchanged when clear.
	 */
	inspect: boolean;
}

/**
 * Optional per-call compile options passed to a created JSX transform.
 */
export interface JsxTransformOptions {
	/**
	 * What tells the module apart from every other in the program, such as its
	 * path in its package. The types of its `component` declarations have it.
	 * Defaults to the file's name.
	 */
	moduleId?: string;
	/**
	 * Selects compiler-package compatibility imports or direct renderer runtime
	 * package imports. Defaults to `'compiler'`. Direct mode requires the package
	 * owning generated modules to declare the target runtime as a direct
	 * production dependency.
	 */
	runtimeImports?: RuntimeImportMode;
	/**
	 * Override the import source used for `Suspense` in try-block transforms.
	 * Falls back to `platform.imports.suspense`. Preact uses this to let the
	 * host pick `preact/compat` vs. another compat entry point.
	 */
	suspenseSource?: string;
	/**
	 * When true, recoverable transform errors are pushed onto `errors` instead
	 * of thrown so editor tooling can surface them as diagnostics. Errors that
	 * leave the transform in an unrecoverable state are still thrown.
	 */
	collect?: boolean;
	/**
	 * Don't collect allowable errors such as unclosed tags
	 */
	loose?: boolean;
	/**
	 * Enables strict template canonicality checks (`tsrx.strict`), including
	 * `@switch` exhaustiveness checks in `typeOnly` output.
	 */
	strict?: boolean;
	/**
	 * Collected non-fatal errors. The transform appends to this array when
	 * `collect` or `loose` is true; callers read it after the transform returns.
	 */
	errors?: CompileError[];
	/**
	 * Module-level comments used to suppress diagnostics via `@tsrx-ignore` /
	 * `@tsrx-expect-error` line comments.
	 */
	comments?: AST.CommentWithLocation[];
	/**
	 * Emit a type-only virtual TSX module — output is fed to TypeScript for
	 * editor diagnostics / completions and never executed.
	 */
	typeOnly?: boolean;
	/**
	 * Anchor generated nodes on the directive keyword that produced them, so
	 * navigation tooling can trace an authored `@for` / `@empty` to the code it
	 * became. Off by default — a directive is lowered away entirely, so nothing
	 * in the source map otherwise reaches its keyword. With the flag clear the
	 * output bytes and every mapping derived from them are unaffected, which is
	 * why the editor pipeline never asks for it.
	 */
	inspect?: boolean;
}

/**
 * Override hooks for the parts of the transform that differ substantially
 * between platforms. Every hook is optional — when omitted, the factory
 * uses its React/Preact-style default.
 *
 * Solid uses all of these: control-flow statements become `<Show>` /
 * `<For>` / `<Switch>/<Match>` / `<Errored>/<Loading>` JSX; component
 * bodies are hoisted to preserve setup-once semantics; module imports
 * come from `solid-js` instead of `react`; element attributes support
 * composite-element / textContent shortcuts.
 *
 * The `ctx` parameter is the active `TransformContext` — see the
 * target's transform.js for its shape; platform-owned fields can be
 * read and written freely.
 */
export interface JsxPlatformHooks {
	/**
	 * Per-statement control-flow rewrites. Each hook receives the original
	 * TSRX statement (with children already walked) and returns a JSX
	 * child (or an expression container wrapping one).
	 */
	controlFlow?: {
		ifStatement?: (node: AST.IfStatement, ctx: JsxTransformContext) => ESTreeJSX.JSXRenderNode;
		forOf?: (node: AST.ForOfStatement, ctx: JsxTransformContext) => ESTreeJSX.JSXRenderNode;
		switchStatement?: (
			node: AST.SwitchStatement,
			ctx: JsxTransformContext,
		) => ESTreeJSX.JSXRenderNode;
		tryStatement?: (node: AST.TryStatement, ctx: JsxTransformContext) => ESTreeJSX.JSXRenderNode;
	};
	/**
	 * Wrap a helper component declaration generated by `createHookSafeHelper`.
	 * The default is the plain function declaration; Vue uses this to wrap
	 * helpers in `defineVaporComponent(...)` so they are Vapor components.
	 */
	wrapHelperComponent?: (
		helperFn: AST.FunctionDeclaration,
		helperId: AST.Identifier,
		ctx: JsxTransformContext,
		sourceNode: AST.NodeWithLocation | undefined,
	) => AST.Statement;
	/**
	 * Inject module-level imports after the main walk. Default: import
	 * `Suspense` from `platform.imports.suspense` and `TsrxErrorBoundary`
	 * from `platform.imports.errorBoundary` if the walk flagged them.
	 * Solid injects `Show`, `For`, `Switch`, `Match`, `Errored`, `Loading`
	 * from `solid-js`.
	 */
	injectImports?: (program: AST.Program, ctx: JsxTransformContext, suspenseSource: string) => void;
	/**
	 * Transform a TSRX element's parser-native JSX attributes. The result
	 * is passed through the shared multi-`ref` merge. Platforms that own a
	 * `transformElement` hook (e.g. Solid) run their own attribute pass inside
	 * that hook.
	 */
	transformElementAttributes?: (
		attrs: ESTreeJSX.JSXAttributeNode[],
		ctx: JsxTransformContext,
		element: AST.TSRXJSXElement,
	) => ESTreeJSX.JSXAttributeNode[];
	/**
	 * Rewrite parser-native JSX attributes before platform transformation.
	 */
	preprocessElementAttributes?: (
		attrs: ESTreeJSX.JSXAttributeNode[],
		ctx: JsxTransformContext,
		element: AST.TSRXJSXElement,
	) => ESTreeJSX.JSXAttributeNode[];
	/**
	 * Optionally replace the default React-style `.map(...)` lowering for a
	 * `for...of` body after the shared transform has already produced its render
	 * statements and applied any explicit or implicit key to the body's top-level
	 * element. The default lowering also keys each element an `@if` / `@switch`
	 * body renders; with this hook set, those branches stay unkeyed, including
	 * when the hook returns `null`. Vue uses this to hand the loop to the
	 * downstream Vapor JSX compiler as a typed `VaporFor` component.
	 * `emptyStatements` is set when the loop has `@empty`: it returns that
	 * block's render statements, built once whether the hook or the default
	 * lowering uses them.
	 */
	renderForOf?: (
		node: AST.ForOfStatement,
		loopParams: AST.Pattern[],
		bodyStatements: AST.Statement[],
		ctx: JsxTransformContext,
		emptyStatements: (() => AST.Statement[]) | null,
	) => ESTreeJSX.JSXExpressionContainer | null;
	/**
	 * Optionally replace the default React-style pending lowering for
	 * `@try { ... } @pending { ... }`. The default emits
	 * `<Suspense fallback={fallbackContent}>tryContent</Suspense>`.
	 * Vue Vapor uses this to provide `default` and `fallback` slots via
	 * `v-slots`.
	 */
	createPendingBoundary?: (
		tryContent: ESTreeJSX.JSXRenderNode,
		fallbackContent: ESTreeJSX.JSXRenderNode,
		ctx: JsxTransformContext,
		node: AST.TryStatement,
	) => ESTreeJSX.JSXRenderNode | null;
	/**
	 * Optionally create a generated component for a catch fallback body while
	 * the catch parameters are still in scope. Platforms can use this to reuse
	 * one mapped catch-body component from multiple runtime catch sites. When a
	 * component is returned, the catch body is lowered only into it, and the
	 * fallback function passed to `createErrorBoundary` renders the component.
	 */
	createErrorFallbackComponent?: (
		catchBodyNodes: AST.Statement[],
		catchParams: AST.Pattern[],
		ctx: JsxTransformContext,
		node: AST.TryStatement,
	) => JsxHelperComponent | null;
	/**
	 * Optionally replace the default `try/catch` boundary wrapper. The hook
	 * receives the current render content, the original try-body content before
	 * any pending wrapper, and the generated catch fallback function.
	 */
	createErrorBoundary?: (
		tryContent: ESTreeJSX.JSXRenderNode,
		rawTryContent: ESTreeJSX.JSXRenderNode,
		fallbackFn: AST.ArrowFunctionExpression,
		ctx: JsxTransformContext,
		node: AST.TryStatement,
		info?: { fallbackComponent?: JsxHelperComponent | null },
	) => ESTreeJSX.JSXRenderNode | null;
	/**
	 * Optionally move the primary `try { ... }` render content into an explicit
	 * error-boundary prop instead of rendering it as the boundary's JSX children.
	 * Vue Vapor uses this because boundary content must execute lazily from a
	 * zero-argument function. If a `pending` block exists, `tryContent` is the
	 * already-created pending boundary so catch wrappers still enclose it.
	 */
	createErrorBoundaryContent?: (
		tryContent: ESTreeJSX.JSXRenderNode,
		ctx: JsxTransformContext,
		node: AST.TryStatement,
	) => AST.Expression | null;
	/**
	 * Customize lowering for a native JSX element. Default is the
	 * factory's `to_jsx_element`. The hook receives the walker-transformed
	 * node (`inner`, with children already lowered) plus the element's
	 * raw pre-walk children — Solid uses the latter to detect a lone
	 * `JSXText` child it can hoist to a `textContent` attribute before the
	 * generic text→JSXExpressionContainer transform runs.
	 */
	transformElement?: (
		inner: AST.TSRXJSXElement,
		ctx: JsxTransformContext,
		rawChildren: AST.Node[],
	) => ESTreeJSX.JSXRenderNode;
	/**
	 * Optionally rewrite a host element's children into attributes or another
	 * specialized child shape after generic attribute lowering but before the
	 * default child-to-JSX conversion runs.
	 *
	 * This lets a target support target-native DOM content props such as
	 * `textContent` without forking the whole element lowering.
	 * The hook may mutate `attrs` directly and either return a replacement
	 * `children` array (plus optional `selfClosing` override) or `null` to fall
	 * back to the default child handling.
	 */
	transformElementChildren?: (
		element: AST.TSRXJSXElement,
		walkedChildren: AST.Node[],
		rawChildren: AST.Node[],
		attrs: ESTreeJSX.JSXAttributeNode[],
		ctx: JsxTransformContext,
	) => { children: ESTreeJSX.JSXElement['children']; selfClosing?: boolean } | null;
	/**
	 * Decide whether a JSX subtree may be hoisted to module scope when it is
	 * otherwise statically safe. Targets can use this to keep runtime-sensitive
	 * JSX, such as component invocations, inside render/setup execution.
	 */
	canHoistStaticNode?: (node: AST.TSRXJSXElement, ctx: JsxTransformContext) => boolean;
	/**
	 * Custom validation for a component body that uses top-level `await`,
	 * called once for each such `await`, in source order.
	 * `moduleUsesServerDirective` is whether the module's directive prologue
	 * holds `"use server"`; it is `false` when
	 * `validation.scanUseServerDirectiveForAwaitWithCustomValidator` is `false`.
	 * Default: enforce `validation.requireUseServerForAwait` at the first one.
	 * Solid rejects component-level await outright with a keyword-precise
	 * location.
	 */
	validateComponentAwait?: (
		awaitNode: AST.TSRXAwaitNode,
		component: AST.Function,
		ctx: JsxTransformContext,
		moduleUsesServerDirective: boolean,
		source: string,
	) => void;
	/**
	 * The `yield`s in the final output that the target's own JSX compiler moves
	 * out of their generator, into an effect, getter or callback, where they no
	 * longer parse. Each is reported as TSRX2034. Only a `yield` whose nearest
	 * enclosing function is a generator belongs here. A returned `yield*` that
	 * delegates to a generator made from a generated closure stands for the
	 * authored `yield`s inside it.
	 */
	findDeferredTemplateYields?: (
		program: AST.Program,
		ctx: JsxTransformContext,
	) => AST.YieldExpression[];
	/**
	 * The `await`s in the final output that the target's own JSX compiler moves
	 * out of their async function, or the module's top level, as
	 * `findDeferredTemplateYields` finds `yield`s. Each is reported as
	 * TSRX2021. Only an `await` whose nearest enclosing function is async, or
	 * that is at the module's top level, belongs here. A returned `await` the
	 * compiler added for a generated closure it made async stands for the
	 * authored `await`s inside that closure.
	 */
	findDeferredTemplateAwaits?: (
		program: AST.Program,
		ctx: JsxTransformContext,
	) => AST.AwaitExpression[];
	/**
	 * Factory-managed state extra fields. Returns a record merged into the
	 * initial `transform_context`. Lets solid seed its `needs_show` /
	 * `needs_for` / etc. flags without forking the factory.
	 */
	initialState?: () => Partial<JsxTransformContext>;
}

/**
 * How a target's compiled JSX reads JSX text (see `JsxPlatform['jsx']['textReading']`).
 */
export interface JsxTextReading {
	/** Default: `'join'`. */
	lines?: 'join' | 'keep';
	html?: boolean;
}

/** One block kind of a platform's server-module dialect; see `JsxPlatform.serverModule`. */
export interface JsxServerModule {
	/** Authored block name (`module server { … }` → `'server'`). */
	blockName: string;
	/** Boundary import's module specifier (`from 'server'` → `'server'`). */
	importSpecifier: string;
}

/**
 * A JSX platform descriptor is the parameter to `createJsxTransform`. It
 * declares how to render a TSRX AST as valid TSX for the target platform
 * (React, Preact, Solid). The shared transformer in `@tsrx/core` reads this
 * descriptor at each platform-specific decision point instead of branching
 * on the platform name.
 */
/**
 * What a component of the target's own renders: its children, or one of these.
 */
export interface ComponentWrapper {
	/** Its children any number of times, as `For` does. */
	many?: boolean;
	/** Its children or nothing, as `Show` does. */
	maybe?: boolean;
	/** The prop that holds what it can render instead, as `Suspense`'s `fallback`. */
	fallback?: string;
}

/**
 * How type-only output checks `component` declarations and `renders` types.
 * Each type is written as in a declaration file, with `import('…')`.
 */
export interface ComponentTypesPlatform {
	/** The type of an element. */
	element: string;
	/** What a component can return, without `undefined`. */
	node: string;
	/** Whether the type of an element includes `undefined`. */
	undefined_elements?: boolean;
	/** The generic type of a list of values the target renders. Default: `ReadonlyArray`. */
	list?: string;
	/** The generic type of a component that compiles to a `const`, not a function. */
	binding?: string;
	/** The type of a context, where an element can have one, or its `Provider`, as its tag. */
	context?: string;
	/**
	 * What the type of a `ref` prop has to extend: `unknown` where the installed
	 * version passes one to a component, or a string that says what's needed.
	 */
	ref?: string;
	/** The target's own components that render their children, by module. */
	wrappers?: Record<string, Record<string, ComponentWrapper>>;
	/** Functions whose result stands for the component they get, where its type doesn't say so. */
	keeps_component?: Record<string, string[]>;
}

export interface JsxPlatform {
	/** Leave out for a target that doesn't check `component` declarations. */
	componentTypes?: ComponentTypesPlatform;

	/**
	 * Human-readable platform name, used in error messages
	 * (e.g. "React TSRX does not support …").
	 */
	name: string;

	imports: {
		/**
		 * Module to import `Fragment` from when a keyed fragment is required
		 * for a multi-child loop body. React: `'react'`. Preact: `'preact'`.
		 */
		fragment?: string;
		/**
		 * Module to import `Suspense` from when an `@try { ... } @pending { ... }`
		 * block appears. React: `'react'`. Preact: `'preact/compat'`.
		 */
		suspense: string;
		/**
		 * Module the type-only transform imports the `Dynamic` component type
		 * from when lowering dynamic tags to `<TsrxDynamic is={expr}>`. The
		 * module only needs type declarations; production output never imports
		 * it.
		 */
		dynamic?: string;
		/**
		 * Scoped-binding lowering for dynamic tags (`<{expr}>`) in production
		 * output; each tag binds a scoped component const referenced like an
		 * ordinary component. With `name`/`source`, the factory is imported as
		 * `_tsrx_dynamic` and wraps the tag expression in a reactive thunk:
		 * `const TsrxDynamic_N = _tsrx_dynamic(() => expr);` (Solid:
		 * `{ name: 'dynamic', source: '@solidjs/web' }`). With an empty object,
		 * the const is a plain import-free alias re-evaluated by the host's
		 * render cycle: `const TsrxDynamic_N = expr;` (React/Preact). With
		 * `renderBlock: true`, the alias and element move inside an
		 * expression-child IIFE,
		 * `{(() => { const TsrxDynamic_N = expr; return <TsrxDynamic_N ...>; })()}`,
		 * relying on the host JSX compiler's reactive render block for
		 * expression children (Vue Vapor, which never re-runs setup). With
		 * `renderBlock` and `name`/`source`, the factory is called with the
		 * tag's value, not a thunk, and returns the tag to render:
		 * `const TsrxDynamic_N = _tsrx_dynamic(expr);` (Vue's `element_tag`).
		 * `local` names the factory's import in place of `_tsrx_dynamic`, with a
		 * numeric suffix where the source already uses that name.
		 * In type-only output, dynamic tags always lower to
		 * `<TsrxDynamic is={expr}>` imported from `imports.dynamic`.
		 */
		dynamicFactory?: { name?: string; source?: string; renderBlock?: boolean; local?: string };
		/**
		 * Module to import `TsrxErrorBoundary` from when an `@try { ... } @catch (...)`
		 * block appears. Usually `'@tsrx/<platform>/error-boundary'`.
		 */
		errorBoundary: string;
		/**
		 * Module to import `TsrxTryBody` from. When set, runtime output renders
		 * a `@try` body (and, with `jsx.pendingFallback`, a `@pending` body)
		 * as `<TsrxTryBody render={() => …} />` instead of an expression the
		 * parent evaluates while rendering, and keys the outermost element of
		 * each `@try` with its site. For runtimes whose boundaries (React-style
		 * error boundaries and `Suspense`) catch only what descendant
		 * components throw: the body's setup statements then run inside the
		 * boundary. A body that awaits or yields stays inline,
		 * since the enclosing function has to settle it. The type-only output
		 * keeps the inline body. Keep this module free of class components so
		 * a `@try` with only `@pending` works in React Server Components.
		 */
		tryBody?: string;
		/**
		 * Module to import `mergeRefs` from when an element has more than one
		 * `ref` attribute and the platform uses the `'merge-refs'` strategy.
		 * Required when `jsx.multiRefStrategy === 'merge-refs'`; ignored
		 * otherwise. React: `'@tsrx/react/ref'`. Preact: `'@tsrx/preact/ref'`.
		 */
		mergeRefs?: string;
		/**
		 * Module to import host-spread normalization helpers from.
		 */
		refProp?: string;
		/**
		 * Module to import the `map_iterable` runtime helper (and the
		 * `IterationValue` type) from when compiling `for ... of` bodies whose
		 * source can be any `Iterable` — not just an array. A body that awaits
		 * imports `map_iterable_async` from the same module. React and Preact
		 * use target-owned paths like `'@tsrx/react/runtime/iterable'` and
		 * `'@tsrx/preact/runtime/iterable'`, which re-export from
		 * `'@tsrx/core/runtime/iterable'`. Vue sets it too
		 * (`'@tsrx/vue/runtime/iterable'`): `for_items` hands `<VaporFor>` the
		 * source's items, and `map_iterable` renders the loops that don't go
		 * through it. Solid imports the helpers that give its
		 * `<For>` an array from this module instead.
		 */
		forOfIterableHelper?: string;
	};

	/**
	 * Runtime-helper import sources used when a compile call opts into direct
	 * runtime imports. Fields omitted here continue using `imports`.
	 */
	directRuntimeImports?: {
		dynamicFactory?: { name?: string; source?: string; renderBlock?: boolean; local?: string };
		errorBoundary?: string;
		tryBody?: string;
		mergeRefs?: string;
		refProp?: string;
		forOfIterableHelper?: string;
	};

	jsx: {
		/**
		 * Rewrite TSRX's `class` attribute to `className` for targets
		 * that require it. First-party targets keep authored `class`.
		 */
		rewriteClassAttr: boolean;
		/**
		 * Compile an authored `className` attribute on an intrinsic element
		 * (a lowercase tag) to `class`, for a runtime that reads a class only
		 * from `class` (Solid, Vue), so React-style source keeps its class. An
		 * element with one `class` and one `className` joins them into one
		 * `class`: their text when both are string literals, otherwise
		 * `[class, className]` in written order, which needs a runtime whose
		 * `class` takes a list. With a spread between them, `className` is
		 * renamed where it is written instead, so the runtime handles them as
		 * two `class` attributes around the spread, as written. The type-only
		 * print renames it too, so it type-checks against the target's `class`,
		 * and maps the generated `class` back to the authored `className`.
		 * Components, member and dynamic tags (which may be components) and
		 * spread bags keep `className`.
		 */
		rewriteClassNameAttr?: boolean;
		/**
		 * Attribute name to use when TSRX injects scoped CSS classes. This does
		 * not rewrite authored attributes.
		 */
		classAttrName?: 'class' | 'className';
		/**
		 * The props the JSX runtime reads a host element's class from, so an
		 * element that receives scoped CSS classes keeps the class a spread
		 * passes it. Each spread written after the element's class attribute is
		 * wrapped in `merge_spread_class` from `imports.refProp`, which joins
		 * the spread's class with the scope classes.
		 *
		 * - One prop, such as React's `['className']` or Solid's `['class']`.
		 * - Both, `['class', 'className']`, for runtimes that read either, such
		 *   as Preact's and Hono's: a spread's class moves to the name of the
		 *   element's class attribute, so the element keeps one class prop. A
		 *   spread written before the class attribute loses its class, which
		 *   the attribute would replace anyway.
		 * - `undefined`: spreads stay as written, for a runtime that joins
		 *   `class` across attributes and spreads itself, such as Vue's
		 *   `mergeProps`.
		 *
		 * A spread's class joins the scope classes as `classValue` says, or as
		 * text without it. On Hono's server (`'text-both'`), a promise class
		 * such as the `css` helper's joins once it settles.
		 */
		hostSpreadClassProps?: ReadonlyArray<'class' | 'className'>;
		/**
		 * Whether the runtime prints a host element's `class` and `className` as
		 * two `class` attributes, as Hono's server renderer does. A browser reads
		 * the first, so of several class attributes beside scoped CSS classes,
		 * the last one named like the first gets the scope classes. Otherwise,
		 * with `hostSpreadClassProps`, the last one written gets them, as the
		 * runtime applies it.
		 */
		classPropsPrintedApart?: boolean;
		/**
		 * How the runtime renders a host element's class value. With it, a class
		 * attribute beside scoped CSS classes whose value may not be a string
		 * joins them through `join_scope_class` from `imports.refProp`, and a
		 * spread's class through `merge_spread_class`; both render the class as
		 * the runtime would and leave out a class the runtime would not render:
		 *
		 * - `'text'` (React, Hono DOM): `null`, `undefined`, `true` and `false`
		 *   are left out; any other value renders as text.
		 * - `'text-true'` (Preact): as `'text'`, but `true` renders as text.
		 * - `'text-both'` (Hono's server): as `'text'`, but `true` and `false`
		 *   render as text.
		 * - `'list'` (Solid, Vue): `class` also takes an object or a list;
		 *   other values that are not strings are left out.
		 * - `undefined`: the class joins the scope classes as text in a
		 *   template literal.
		 *
		 * The type-only print always uses the template literal.
		 */
		classValue?: 'text' | 'text-true' | 'text-both' | 'list';
		/**
		 * How to collapse multiple `ref` attributes on the same element into
		 * one. React's and Preact's runtimes treat duplicate `ref` props as
		 * a normal duplicate-prop collision (last wins), so they need a
		 * compile-time merge. Solid's runtime accepts an array of refs
		 * natively, so it can use the cheaper array form.
		 *
		 * - `'merge-refs'`: emit `ref={mergeRefs(a, b, ...)}` and inject an
		 *   import from `imports.mergeRefs`. A lone ref list written as an array
		 *   literal, `ref={[a, b]}`, becomes `ref={mergeRefs([a, b])}`, because
		 *   these runtimes take a single ref.
		 * - `'array'`: emit `ref={[a, b, ...]}`. No runtime helper needed.
		 * - `undefined`: no merging — duplicate `ref` attributes pass through
		 *   unchanged. The platform's runtime is responsible.
		 */
		multiRefStrategy?: 'merge-refs' | 'array';
		/**
		 * With `multiRefStrategy: 'merge-refs'`, merge an element's refs with
		 * `merge_element_refs` instead of `mergeRefs`. It returns a single ref as
		 * itself and the same callback for the same refs, so a JSX runtime that
		 * applies a `ref` again whenever its identity changes applies them once.
		 * Every element given the same refs shares that callback, so set this
		 * only for a runtime that keeps a ref's cleanup per element: React keeps
		 * it per fiber and Hono per DOM node, while Preact stores it on the
		 * function, where another element's cleanup would replace it. The
		 * platform's `imports.mergeRefs` module must export `merge_element_refs`,
		 * as `@tsrx/runtime/ref` does. The type-only print keeps `mergeRefs`.
		 *
		 * With `hostSpreadRefBinding: 'in-place'` as well, the spread
		 * normalizers merge a bag's refs the same way, so a new bag carrying the
		 * same refs gets the same `ref`. Core then imports
		 * `copy_spread_props_sharing_refs` and
		 * `copy_spread_props_for_ref_attr_sharing_refs` in place of
		 * `copy_spread_props` and `copy_spread_props_for_ref_attr`, and the
		 * platform's `imports.refProp` module must export them, as
		 * `@tsrx/runtime/ref` does.
		 */
		shareMergedRefs?: boolean;
		/**
		 * How a host spread's `ref` reaches the element.
		 *
		 * - `undefined`: the JSX runtime applies a `ref` that arrives through a
		 *   spread, but the element's own `ref` replaces it. An element with its
		 *   own `ref` also reads each spread's normalized `ref` and merges them
		 *   into that attribute.
		 * - `'explicit-ref-attr'`: the JSX runtime does not apply a `ref` that
		 *   arrives through a spread, so every host spread also emits an explicit
		 *   `ref={normalized.ref}` attribute.
		 * - `'spread'`: the JSX runtime applies a spread's `ref` alongside the
		 *   element's own `ref` (Solid's `spread()`), so an element with one
		 *   spread keeps its own `ref` as written and spreads the normalized bag
		 *   in place. The runtime keeps only the last of several spreads' refs,
		 *   so an element with more than one spread and its own `ref` lowers its
		 *   bags through `spread_ref_bags`, which `imports.refProp` must export:
		 *   each spread gets its bag without a `ref`, and one more spread carries
		 *   every bag's ref. The type-only print merges those refs into the
		 *   element's `ref` as for `undefined`.
		 */
		hostSpreadRefStrategy?: 'explicit-ref-attr' | 'spread';
		/**
		 * How runtime output renders a `@pending` body, the `Suspense`
		 * fallback.
		 *
		 * - `'try-body'`: `<TsrxTryBody render={() => …} />`, like the `@try`
		 *   body (see `imports.tryBody`, which it needs). On the client, the
		 *   body then runs only while the `@try` body suspends, and a throw in
		 *   it reaches the `@try`'s `@catch`. A body that awaits or yields
		 *   stays inline.
		 * - `undefined`: the default `<Suspense>` lowering passes the body as
		 *   an expression the parent evaluates on every render, whether or
		 *   not anything suspends. For runtimes whose `Suspense` can't recover
		 *   from a fallback that throws, such as Hono's DOM renderer. A
		 *   `hooks.createPendingBoundary` hook decides for itself.
		 */
		pendingFallback?: 'try-body';
		/**
		 * Whether the `Suspense` fallback has to be a node. When set, an empty
		 * `@pending` passes an empty fragment, and a body that can render
		 * nothing, such as a lone `@if`, is wrapped in one. For runtimes whose
		 * `Suspense` doesn't take `null`: Hono's DOM renderer then lets the
		 * suspension through, and its server renderer calls
		 * `fallback.toString()`.
		 */
		pendingFallbackNode?: boolean;
		/**
		 * Where a host spread binds its normalized props bag when the element
		 * also reads the bag's `ref` through a `ref` attribute.
		 *
		 * - `'in-place'`: assign the bag inside the spread
		 *   (`{...(bag = normalize(expr))}`) and declare `let bag;` ahead of the
		 *   element, so attribute expressions keep their authored evaluation
		 *   order and a reactive spread is evaluated again with the element's
		 *   other attributes. Requires compiled JSX that evaluates the spread
		 *   before it reads the `ref`: `jsx()` and `createElement` calls evaluate
		 *   attributes left to right, and vue-jsx-vapor sets a template ref after
		 *   the element's props.
		 * - `undefined`: evaluate the spread in a `let bag = normalize(expr);`
		 *   declaration ahead of the element, for compiled JSX that reads `ref`
		 *   before the spread or evaluates the spread lazily, such as Solid's.
		 *
		 * With `'in-place'`, core's import injection also gives the platform
		 * `copy_spread_props` and `copy_spread_props_for_ref_attr` in place of
		 * `normalize_spread_props` and `normalize_spread_props_for_ref_attr`.
		 * They return their copy of each bag rather than the bag itself, so a
		 * runtime that copies the spread reads each getter once. A custom
		 * platform's `imports.refProp` module must export them, as
		 * `@tsrx/runtime/ref` does. With `multiRefStrategy:
		 * 'merge-refs'` as well, the merged `ref` stays where the element's own
		 * `ref` is written, unless `refAfterProps` is set. When a spread follows
		 * that `ref`, its expression is assigned to a binding where it is written
		 * instead, and the merged `ref` follows the spreads.
		 */
		hostSpreadRefBinding?: 'in-place';
		/**
		 * Set when the compiled JSX applies an element's `ref` after all of its
		 * other attributes, wherever the `ref` is written, as vue-jsx-vapor sets
		 * a template ref after the element's props. With `hostSpreadRefBinding:
		 * 'in-place'`, a merged `ref` then goes last, as it does without the
		 * in-place binding, and reads each bag's `ref` directly, since every
		 * spread is assigned by the time it is applied.
		 */
		refAfterProps?: boolean;
		/**
		 * How a raw-text `<script>` element's body (its `content`, as written)
		 * is output, in the form the target renders exactly on the client and
		 * from server HTML. JSX text can't hold it: a JSX compiler joins its
		 * lines and decodes its character references.
		 *
		 * - `'children'` (default): one string child, `<script>{"…"}</script>`.
		 * - `'dangerouslySetInnerHTML'`:
		 *   `<script dangerouslySetInnerHTML={{ __html: "…" }} />`, for server
		 *   renderers that escape a string child like text.
		 * - `'innerHTML'`: `<script innerHTML={"…"} />`, for compilers that
		 *   escape a string child into their HTML templates.
		 * - `'v-html'`: `<script v-html={"…"} />`, for vue-jsx-vapor, which
		 *   writes a string `innerHTML` into its HTML template as an attribute.
		 */
		scriptBody?: 'children' | 'dangerouslySetInnerHTML' | 'innerHTML' | 'v-html';
		/**
		 * How the compiled JSX reads JSX text, which an element's only text
		 * with edge whitespace matches when it prints as one literal
		 * (`<textarea>{' a '}</textarea>`). By default, as TypeScript, esbuild
		 * and oxc read it: a text's lines are trimmed and joined with a space,
		 * and its character references read as the TSRX parser decodes them.
		 *
		 * - `lines: 'join'` (default): a text's lines are trimmed and joined
		 *   with a space, as TypeScript, esbuild and oxc join them.
		 * - `lines: 'keep'`: a text keeps its lines as written, and loses only
		 *   whitespace with a line break at its start or end, as
		 *   vue-jsx-vapor reads it.
		 * - `html: true`: the compiler reads JSX text as HTML (Solid's and
		 *   Vue's write it into an HTML template or decode it as HTML), where a
		 *   name the parser leaves as written (`&check;`) or an `&` before a
		 *   name without a `;` can read differently, and Solid's turns
		 *   whitespace other than spaces, tabs and line breaks into a space.
		 *   Such a text keeps its edges split instead.
		 */
		textReading?: JsxTextReading;
	};

	validation: {
		/**
		 * Require a top-level `"use server"` directive before a component may
		 * contain top-level `await`. Preact/Solid: true. React: false.
		 *
		 * Solid keeps this enabled as a fallback invariant (if its custom await
		 * validator hook is removed, the default factory validation still rejects
		 * component-level `await` without `"use server"`).
		 */
		requireUseServerForAwait: boolean;
		/**
		 * When `false`, skip scanning for a top-level `"use server"` directive
		 * while a custom `validateComponentAwait` hook is present.
		 *
		 * This is useful for platforms whose custom validator never uses the
		 * directive signal (for example Solid, which always rejects component-level
		 * `await`), while still keeping `requireUseServerForAwait: true` as a
		 * fallback if the custom validator is removed.
		 *
		 * Default: `true`.
		 */
		scanUseServerDirectiveForAwaitWithCustomValidator?: boolean;
		/**
		 * Optional branded compiler error for targets that cannot lower
		 * `@try { ... } @pending { ... }` in component template context.
		 *
		 * When provided, the shared try-block lowering rejects any `pending`
		 * block with this message instead of emitting a React-style
		 * `<Suspense fallback={...}>` wrapper.
		 */
		unsupportedTryPendingMessage?: string;
	};

	/**
	 * Opt-in lowering for a platform's file-local server-module dialect in
	 * TYPE-ONLY output. When set, a non-ambient `module <blockName> { … }`
	 * block and its companion `import { x } from '<importSpecifier>'`
	 * statements are rewritten into plain checkable TS (block imports hoisted
	 * to module scope, the block itself lowered to a namespace keeping the
	 * authored name, boundary imports lowered to destructures / `type`
	 * aliases on that namespace) before the type-only transform prints them.
	 * Verbatim, the dialect can never typecheck: a static import inside a
	 * namespace body is TS1147 and the boundary import is TS2307. Runtime /
	 * build output is untouched — the platform's own compiler owns the
	 * dialect's real codegen. When absent, the pre-pass is skipped entirely.
	 *
	 * A list lowers several block kinds in one file (`module server { … }`
	 * beside `module worker { … }`), each with its own boundary specifier, in
	 * list order.
	 */
	serverModule?: JsxServerModule | readonly JsxServerModule[];

	/**
	 * Optional overrides for parts of the transform that diverge substantially
	 * between platforms (control flow, component lowering, imports, element
	 * attributes). When absent, each hook falls back to the React/Preact-style
	 * default baked into the factory.
	 */
	hooks?: JsxPlatformHooks;
}

/**
 * Build a `transform()` function for a specific JSX platform. The returned
 * function takes a parsed TSRX AST and produces a TSX module plus source
 * map and optional CSS.
 */
export function createJsxTransform(
	platform: JsxPlatform,
): (
	ast: AST.Program,
	source: string,
	filename?: string,
	options?: JsxTransformOptions,
) => JsxTransformResult;
