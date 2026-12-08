/** @import { ComputedRef } from 'vue' */
/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { computed, EffectScope, getCurrentScope, handleError, ReactiveEffect, warn } from 'vue';

// Vue's instance internals are read off the namespace by static member access
// (`Vue.setCurrentInstance`), never through a binding that holds the
// namespace, so a bundler keeps only what this module uses: this module is
// imported by every component with a lowered `@switch`.

let warned = false;

/**
 * @typedef {{ error: unknown, index: number }} SwitchThrow What a lowered
 * `@switch`'s getter returns for a throw: the error, with the index of the
 * case it picked before
 */

/**
 * The `computed` a lowered `@switch` runs its `switch` in, for the index of
 * the case it picks. Its getter runs as vue-jsx-vapor's `setNodes` runs an
 * expression child in its render effect: with the component instance that was
 * current when the `computed` was made, in an effect scope of its own under
 * the scope that was current then, which stops before the next run. When
 * something a `computed` read changes, Vue runs its getter again as an effect
 * that read it checks whether to run, before that effect makes its instance
 * current, so a plain `computed`'s getter then runs with no current instance:
 * `inject()` warns and reads `undefined`, and `useAttrs()` throws.
 *
 * The `computed` doesn't follow what only a cleanup of the last run reads, such as
 * a count that an `onScopeDispose` callback raises: it would run again when that
 * changes, and over and over when the cleanup writes it. Vue stops a block's scope
 * with tracking off (`setActiveSub`, which it doesn't export), so here an effect
 * follows that instead, and stops right after. A `computed` that nothing else
 * follows is then evaluated again when it's next read, as Vue does with any such
 * `computed`. A `@try` keeps its effect longer for that (`untracked` in
 * `error-boundary.js`). Here that left it following after an unmount whose
 * teardown threw, or when the `computed` was read after the unmount.
 *
 * A cleanup of the last run that throws (an `onScopeDispose` the discriminant
 * registered) is returned as the getter returns a throw in the `switch`, a
 * `SwitchThrow`, so it goes where that would; the `switch` still runs, so the
 * `computed` keeps following what it reads. When the `switch` throws too, its
 * throw is returned, and the cleanup's goes first to Vue's error handling from
 * the instance, as the scheduler sends what an update of that instance throws
 * (`COMPONENT_UPDATE`): the same place, the `@catch` around a `@try` body or
 * the app's handler.
 *
 * Where Vue doesn't export its instance setters (its CommonJS build, which has
 * no Vapor renderer and which a server renders with) or no instance is
 * current, it is a plain `computed`. With the Vapor renderer present and the
 * setters missing, it warns once in development.
 *
 * @param {(previous: number | SwitchThrow | undefined) => number | SwitchThrow} getter
 * @returns {ComputedRef<number | SwitchThrow>}
 */
export function instance_computed(getter) {
	const instance = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance;
	const set = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).setCurrentInstance;
	const restore = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).restoreCurrentInstance;
	if (!set || !restore || instance === undefined) {
		// `process.env.NODE_ENV` as in Vue's own build for bundlers, which
		// replace it: a production build drops the check and the message. A
		// `typeof process` guard would stay, and hide the warning in a browser
		// in development. It's read last, after the Vapor check, so a `vue`
		// without Vapor where nothing replaced it and there's no `process` (a
		// raw browser import map, a build without a define) still gets its
		// plain `computed`.
		if (
			!warned &&
			typeof (/** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).renderEffect) ===
				'function' &&
			process.env.NODE_ENV !== 'production'
		) {
			warned = true;
			warn(
				"@tsrx/vue-runtime: this Vue doesn't export `currentInstance`, `setCurrentInstance` and `restoreCurrentInstance`, so a lowered `@switch` runs without its component after an update, and `inject()` or `useAttrs()` in its discriminant reads nothing or throws.",
			);
		}
		return computed(getter);
	}
	if (!instance) return computed(getter);
	const parent = getCurrentScope();
	/** @type {EffectScope | undefined} */
	let scope;
	return computed((previous) => {
		const prev = set(instance, parent);
		try {
			const last = scope;
			scope = new EffectScope();
			/** @type {{ error: unknown } | null} */
			let cleanup = null;
			if (last) {
				// In a scope of its own: a cleanup can unmount the component, which would
				// stop an effect of the component's scope while it still follows reads.
				const removal = /** @type {ReactiveEffect} */ (
					new EffectScope(true).run(() => new ReactiveEffect(() => last.stop()))
				);
				removal.notify = () => {};
				try {
					removal.run();
				} catch (error) {
					cleanup = { error };
				} finally {
					removal.stop();
				}
			}
			const value = /** @type {number | SwitchThrow} */ (scope.run(() => getter(previous)));
			if (!cleanup) return value;
			if (typeof value === 'object') {
				// `ErrorCodes.COMPONENT_UPDATE`, as a number: the enum object would
				// come into the bundle with its names. Nothing may leave the getter,
				// or the `computed` would follow nothing: an unhandled error is
				// logged in development rather than thrown, and one thrown in
				// production (`throwUnhandledErrorInProduction`) is thrown after.
				try {
					handleError(cleanup.error, instance, 15, false);
				} catch (error) {
					queueMicrotask(() => {
						throw error;
					});
				}
				return value;
			}
			return {
				error: cleanup.error,
				index: typeof previous === 'object' ? previous.index : (previous ?? -1),
			};
		} finally {
			restore(prev);
		}
	});
}
