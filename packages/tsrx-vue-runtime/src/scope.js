/** @import { ComponentInternalInstance, Directive } from 'vue' */
/** @import { TsrxFragmentScopeComponent, TsrxScopeComponent, TsrxScopeProps } from '../types/scope' */
/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { createVNode, ErrorCodes, getCurrentInstance, handleError, resolveDirective } from 'vue';
import { define_vapor_flag, own_instance, renders_on_server } from './vapor-component.js';

// Apart from the boundary runtime (`error-boundary.js`), which reads Vue's
// whole namespace: an app that renders a scope and no `@try` doesn't bundle
// that. `error-boundary.js` re-exports these, so imports from there still work.

/** @typedef {{ provides: object }} ProvidingInstance */

/**
 * Renders what `__content` returns, as its setup. Used by the `@tsrx/vue`
 * compiler for an `@if` branch or a `@switch` case with setup statements,
 * and for a branch that holds a `@switch`'s `computed`: Vue runs a
 * component's setup once per mount, untracked, so those statements run once
 * each time the branch mounts, as a component's own do, rather than again
 * whenever what they read changes, which renders the branch again. A
 * `computed` made there lives as long as the branch.
 *
 * What `__content` throws goes to Vue's error handling as the scope's own
 * setup error, so the nearest `@catch` shows it, and the scope renders an
 * empty text node, as `TsrxPendingBody` does.
 *
 * Made by a pure call, so an app that doesn't render one, such as one whose
 * only import from `error-boundary.js` is a boundary, leaves it out.
 */
export const TsrxScope = /* @__PURE__ */ create_scope();

/**
 * @returns {TsrxScopeComponent}
 */
function create_scope() {
	/**
	 * @param {TsrxScopeProps} props
	 * @param {unknown} [ctx] the instance, when Vapor renders it as a component
	 * @returns {unknown}
	 */
	function TsrxScope(props, ctx) {
		const instance = own_instance(ctx);
		if (!instance) return props.__content();
		try {
			return props.__content();
		} catch (error) {
			handleError(error, instance, ErrorCodes.SETUP_FUNCTION);
			return document.createTextNode('');
		}
	}
	// Not `content`: a scope that is its component's whole output takes the
	// component's fallthrough attributes, which can have one of that name.
	TsrxScope.props = ['__content'];
	// A Vapor component in every app (see `TsrxErrorBoundary.__vapor`).
	define_vapor_flag(TsrxScope);
	return /** @type {TsrxScopeComponent} */ (/** @type {unknown} */ (TsrxScope));
}

/**
 * `TsrxScope` for content that is a fragment: the `@tsrx/vue` compiler uses
 * it for an `@if` branch that is a dynamic tag (`<{tag}>`), whose element
 * vue-jsx-vapor renders in a fragment's expression child so it follows the
 * tag. The server renders that fragment between `<!--[-->` and `<!--]-->`,
 * and Vapor hydrates the range only for a component marked `__multiRoot`, as
 * `TsrxFragmentErrorBoundary` is. Made by a pure call, so an app that
 * doesn't render one leaves it out.
 */
export const TsrxFragmentScope = /* @__PURE__ */ create_fragment_scope();

/**
 * @returns {TsrxFragmentScopeComponent}
 */
function create_fragment_scope() {
	/**
	 * @param {TsrxScopeProps} props
	 * @param {unknown} [ctx]
	 * @returns {unknown}
	 */
	function TsrxFragmentScope(props, ctx) {
		return TsrxScope(props, ctx);
	}
	TsrxFragmentScope.props = TsrxScope.props;
	TsrxFragmentScope.__multiRoot = /** @type {const} */ (true);
	define_vapor_flag(TsrxFragmentScope);
	return /** @type {TsrxFragmentScopeComponent} */ (/** @type {unknown} */ (TsrxFragmentScope));
}

/**
 * The `__content` the `@tsrx/vue` compiler passes `TsrxScope`. On the server,
 * Vue renders the scope as a functional component after the content around
 * it has returned, outside any setup, so this runs `content` right away, as
 * the branch's IIFE ran before `TsrxScope`: its statements run in the setup
 * of the component that renders the branch, where `onServerPrefetch` works,
 * and a throw reaches the `@catch` around it. What they `provide` there
 * reaches the branch's output only, not the component's other children, as
 * from the scope's own setup on the client.
 * Elsewhere it returns `content`, for `TsrxScope` to run as its setup.
 *
 * @param {() => unknown} content
 * @returns {() => unknown}
 */
export function scope_content(content) {
	if (!renders_on_server()) return content;
	const instance = /** @type {ProvidingInstance | null} */ (
		/** @type {unknown} */ (getCurrentInstance())
	);
	if (!instance) {
		const rendered = content();
		return () => rendered;
	}
	// As the scope's own setup on the client, a child of this component's,
	// `provide` writes to a copy of this component's provides, which only the
	// branch's output gets (through `TsrxScope`'s own provides), never this component's other
	// children: Vue's `provide` writes to the current instance's own provides
	// once they differ from its parent's. What Vue runs for another component
	// meanwhile, such as an error hook of a parent that a watcher's throw
	// calls, provides to that one, as before. `inject` there still reads what
	// the parent provides, not what this component does, as before: it reads
	// the parent's provides, which the parent's own code can provide to too.
	const { provides } = instance;
	const own = Object.create(provides);
	instance.provides = own;
	/** @type {unknown} */
	let rendered;
	try {
		rendered = content();
	} finally {
		instance.provides = provides;
	}
	if (Reflect.ownKeys(own).length === 0) return () => rendered;
	/** @returns {unknown} */
	const provide_to_output = () => {
		// `TsrxScope` calls this as Vue's server renderer renders it as a
		// functional component: its instance is the rendering one, which a vnode
		// made now records as its `ctx` (`getCurrentInstance()` prefers a setup
		// running around the render, as when `renderToString` is called in a
		// setup). The scope's children inherit its provides, so what the
		// statements provided reaches the branch's output only, and no component
		// is added: `$parent`, global mixins and `useId()` see main's tree. A
		// component that hands the scope a function of its own that calls this
		// one leaves the scope rendering it, so the scope's type counts too.
		const scope =
			/** @type {{ ctx: (ProvidingInstance & { props: Record<string, unknown>; type: unknown }) | null }} */ (
				/** @type {unknown} */ (createVNode('i'))
			).ctx;
		if (
			scope &&
			(scope.props.__content === provide_to_output ||
				scope.type === TsrxScope ||
				scope.type === TsrxFragmentScope)
		) {
			const inherited = /** @type {Record<PropertyKey, unknown>} */ (Object.create(scope.provides));
			for (const key of Reflect.ownKeys(own)) {
				inherited[key] = /** @type {Record<PropertyKey, unknown>} */ (own)[key];
			}
			scope.provides = inherited;
		}
		return rendered;
	};
	return provide_to_output;
}

/**
 * The instance a scope's custom directives resolve with: the `@tsrx/vue`
 * compiler calls this at the start of the function whose JSX holds the
 * scope, where that JSX's component is current, as vue-jsx-vapor resolves
 * the rest of its directives there (slot content's with its author).
 *
 * @returns {ComponentInternalInstance | null}
 */
export function scope_owner() {
	return (
		/** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance ??
		getCurrentInstance()
	);
}

/**
 * `resolveDirective(name)` as `owner` resolves it: its component's
 * `directives`, then the app's. The compiler declares a scope's custom
 * directive with it (`const vPaint = owner_directive(owner, 'paint')`),
 * which vue-jsx-vapor applies in place of resolving `v-paint` against the
 * scope. Vue resolves against the rendering instance first, as Vapor does
 * for a dynamic component's name. Where Vue doesn't export that setter (its
 * CommonJS build, which a server renders with, where `scope_content` runs
 * the branch in its component's setup) or there's no owner, it's a plain
 * `resolveDirective`.
 *
 * @param {ComponentInternalInstance | null} owner
 * @param {string} name
 * @returns {Directive | undefined}
 */
export function owner_directive(owner, name) {
	const set = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue))
		.setCurrentRenderingInstance;
	if (!owner || !set) return resolveDirective(name);
	const previous = set(owner);
	try {
		return resolveDirective(name);
	} finally {
		set(previous);
	}
}
