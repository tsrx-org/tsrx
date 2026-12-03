/** @import { ComponentInternalInstance } from 'vue' */
/** @import { TsrxFragmentScopeComponent, TsrxScopeComponent, TsrxScopeProps } from '../types/scope' */

import { ErrorCodes, handleError } from 'vue';
import { define_vapor_flag, own_instance, renders_on_server } from './vapor-component.js';

// Apart from the boundary runtime (`error-boundary.js`), which reads Vue's
// whole namespace: an app that renders a scope and no `@try` doesn't bundle
// that. `error-boundary.js` re-exports these, so imports from there still work.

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
		resolve_directives_as_parent(instance);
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
 * Makes a scope resolve custom directives by name as the instance that
 * renders it does. vue-jsx-vapor resolves a custom directive (`v-paint`)
 * against the current instance: its own `directives`, or its type's, then
 * the app's. Content that renders in the scope has the scope current, so a
 * directive its component registered itself (`directives: { paint }`) didn't
 * resolve there: Vue warned and the directive did nothing. A Vapor instance
 * has no `directives` of its own, so Vue reads its type's; this one takes
 * precedence. A nested scope takes its parent scope's, so every scope
 * resolves as the component around it.
 *
 * Not `components`: the server renders a string tag (`<{'Local'}>`) as an
 * element whatever is registered, so a branch whose string tag resolved here
 * would stop hydrating.
 *
 * @param {ComponentInternalInstance} instance
 */
function resolve_directives_as_parent(instance) {
	const parent = /** @type {DirectiveRegistry | null} */ (/** @type {unknown} */ (instance.parent));
	if (!parent) return;
	/** @type {DirectiveRegistry} */ (/** @type {unknown} */ (instance)).directives =
		parent.directives || parent.type.directives;
}

/**
 * Where Vue's `resolveAsset` looks up a directive's name on an instance.
 *
 * @typedef {{ directives?: object, type: { directives?: object } }} DirectiveRegistry
 */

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
 * of the component that renders the branch, where `provide` and
 * `onServerPrefetch` work, and a throw reaches the `@catch` around it.
 * Elsewhere it returns `content`, for `TsrxScope` to run as its setup.
 *
 * @param {() => unknown} content
 * @returns {() => unknown}
 */
export function scope_content(content) {
	if (!renders_on_server()) return content;
	const rendered = content();
	return () => rendered;
}
