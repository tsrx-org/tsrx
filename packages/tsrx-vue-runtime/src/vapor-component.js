/** @import { ComponentInternalInstance } from 'vue' */
/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { getCurrentInstance, inject, ssrContextKey } from 'vue';

// What the boundaries (`error-boundary.js`) and the scopes (`scope.js`) share.
// Not a public module. Vue's Vapor internals are read off the namespace by
// static member access (`Vue.currentInstance`), never through a binding that
// holds the namespace, so a bundler keeps only what this module uses: an app
// that renders a scope and no boundary doesn't bundle all of Vue.

/**
 * The instance whose setup or render is running, Vapor instances included
 * (`VaporRuntime.currentInstance`).
 *
 * @returns {ComponentInternalInstance | null}
 */
function current_instance() {
	return /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance;
}

/**
 * Whether this `vue` has the Vapor renderer: its Node build doesn't.
 *
 * @returns {boolean}
 */
function has_vapor_renderer() {
	return (
		typeof (/** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).renderEffect) === 'function'
	);
}

/**
 * The instance of a boundary or scope rendered as a component. Vapor calls a
 * component's setup with its instance as the second argument. A plain-function
 * call, which earlier compilers emitted inside element children, runs under
 * the enclosing component's instance and must not take over its state.
 * `getCurrentInstance()` returns null for a Vapor instance.
 *
 * @param {unknown} ctx
 * @returns {ComponentInternalInstance | null}
 */
export function own_instance(ctx) {
	const instance = current_instance() ?? getCurrentInstance();
	return instance && ctx === instance ? instance : null;
}

/**
 * Whether this realm can render Vapor: Vue's Vapor renderer and a DOM. Vue's
 * Node build has no Vapor renderer, and a server that resolves its bundler
 * build (an edge or worker runtime, or an SSR bundle) has no DOM. Read when
 * Vue reads the flag, since a DOM can be set up after this module loads.
 *
 * @returns {boolean}
 */
function renders_vapor() {
	return has_vapor_renderer() && typeof document !== 'undefined';
}

/**
 * Gives `component` a `__vapor` that reads `renders_vapor()`. It is
 * enumerable, so a copy of the component (`Object.assign`, a spread) takes
 * the value it reads then, and a write, such as Vue's HMR assigning a new
 * definition over the old one, replaces it with that value.
 *
 * @param {Function} component
 */
export function define_vapor_flag(component) {
	Object.defineProperty(component, '__vapor', {
		get: renders_vapor,
		set(/** @type {unknown} */ value) {
			Object.defineProperty(this, '__vapor', {
				value,
				writable: true,
				enumerable: true,
				configurable: true,
			});
		},
		enumerable: true,
		configurable: true,
	});
}

/**
 * Whether the boundary or scope renders on the server. Vue's server renderer
 * provides an SSR context to the app it renders (`useSSRContext`). Vue's Node
 * build has no Vapor renderer at all; its bundler build, which a server
 * resolves without the `node` condition (an edge or worker runtime, or an SSR
 * bundle), has one, so a missing `renderEffect` alone doesn't tell.
 *
 * @returns {boolean}
 */
export function renders_on_server() {
	if (!has_vapor_renderer()) return true;
	if (!current_instance() && !getCurrentInstance()) return false;
	return inject(ssrContextKey, null) != null;
}
