import type { ComputedRef } from 'vue';

/**
 * What a lowered `@switch`'s getter returns for a throw: the error, with the
 * index of the case it picked before.
 */
export interface SwitchThrow {
	error: unknown;
	index: number;
}

/**
 * The `computed` a lowered `@switch` runs its `switch` in, for the index of
 * the case it picks. Its getter runs with the component instance that was
 * current when it was made, in an effect scope of its own under the one that
 * was current then, which stops before the next run: as vue-jsx-vapor's
 * `setNodes` runs an expression child. A throw from the last run's cleanup is
 * returned as a `SwitchThrow`.
 */
export function instance_computed(
	getter: (previous: number | SwitchThrow | undefined) => number | SwitchThrow,
): ComputedRef<number | SwitchThrow>;
