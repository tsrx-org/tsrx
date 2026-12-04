/** @import { ComponentInternalInstance, Directive } from 'vue' */
/** @import { TsrxFragmentScopeComponent, TsrxScopeComponent, TsrxScopeProps } from '../types/scope' */
/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { createVNode, ErrorCodes, getCurrentInstance, handleError, resolveDirective } from 'vue';
import { define_vapor_flag, own_instance, renders_on_server } from './vapor-component.js';

// Apart from the boundary runtime (`error-boundary.js`), which reads Vue's
// whole namespace: an app that renders a scope and no `@try` doesn't bundle
// that. `error-boundary.js` re-exports these, so imports from there still work.

/** @typedef {{ parent: { provides: object } | null, provides: object }} ProvidingInstance */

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
 * and a throw reaches the `@catch` around it. `provide` and `inject` there
 * act as in the scope's own setup on the client: the branch's statements see
 * what that component provides, and what they provide reaches the branch's
 * output only, not the component's other children.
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
	// As the scope's own setup on the client, a child of this component's:
	// `inject` reads what this component provides, and `provide` writes to a
	// copy of that, which only the branch's output gets, never this
	// component's other children. Vue's `inject` reads what the parent
	// provides, and `provide` writes to the component's own provides once they
	// differ from the parent's. For the statements' run, the parent shows this
	// component's provides, and the component holds a copy of them. What
	// Vue runs for the component while they run, such as an error hook of a
	// parent that a throw from a watcher calls, provides to the branch too,
	// as it does from the scope's setup on the client. The server creates the
	// components of what this returns later. At the root, `inject` reads the
	// app's provides, which other code can write to, so they stay as they are.
	const { parent, provides } = instance;
	const outer = parent?.provides;
	if (parent) parent.provides = provides;
	const own = Object.create(provides);
	instance.provides = own;
	/** @type {unknown} */
	let rendered;
	try {
		rendered = content();
	} finally {
		instance.provides = provides;
		if (parent) parent.provides = /** @type {object} */ (outer);
	}
	if (Reflect.ownKeys(own).length === 0) return () => rendered;
	// What the statements provided reaches the branch's output through a
	// component of its own around it.
	const vnode = createVNode(ScopeProvides, { __provided: own, __rendered: rendered });
	return () => vnode;
}

/**
 * On the server, gives what a branch's statements provided
 * (`scope_content`) to the branch's output, `__rendered`, which it renders as
 * is. It reads the provides it inherits as it sets up, after its component
 * has set up and prefetched, so what that component provides then reaches
 * the branch's output too. Made by a pure call, as a VDOM component only the
 * server renders.
 */
const ScopeProvides = /* @__PURE__ */ create_scope_provides();

/**
 * @returns {import('vue').Component}
 */
function create_scope_provides() {
	return {
		name: 'TsrxScopeProvides',
		// Not `provided` / `rendered`: `TsrxScope` passes it the attributes that
		// fall through to the branch, which can have one of those names.
		props: ['__provided', '__rendered'],
		/** @param {Record<string, any>} props */
		setup(props) {
			const instance = /** @type {ProvidingInstance} */ (
				/** @type {unknown} */ (getCurrentInstance())
			);
			const provides = /** @type {Record<PropertyKey, unknown>} */ (
				Object.create(instance.provides)
			);
			const provided = /** @type {Record<PropertyKey, unknown>} */ (props.__provided);
			for (const key of Reflect.ownKeys(provided)) provides[key] = provided[key];
			instance.provides = provides;
			return () => props.__rendered;
		},
	};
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
