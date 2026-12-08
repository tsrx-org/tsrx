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
 * The `computed` doesn't follow what a cleanup of the last run reads, such as a
 * count that an `onScopeDispose` callback lowers: it would run again when that
 * changes, and without end when the cleanup writes it. An effect that never runs
 * again follows it instead, as where a `@try` removes its content (`untracked` in
 * `error-boundary.js`), until the next run is done: a `computed` that nothing else
 * follows loses its value when the last effect that read it stops.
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
	/** @type {ReactiveEffect | undefined} */
	let removal;
	return computed((previous) => {
		const prev = set(instance, parent);
		const last = scope;
		const last_removal = removal;
		try {
			/** @type {{ error: unknown } | null} */
			let cleanup = null;
			// Before this run's scope is made: a cleanup that throws as the parent
			// scope stops ends that, and would leave an effect made after it.
			if (last) {
				removal = new ReactiveEffect(() => last.stop());
				removal.notify = () => {};
				try {
					removal.run();
				} catch (error) {
					cleanup = { error };
				}
				// It would keep the last run's scope.
				removal.fn = () => {};
			}
			scope = new EffectScope();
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
			last_removal?.stop();
		}
	});
}
