import type { IterationValue } from '@tsrx/runtime/iterable';
import type { ShallowRef } from 'vue';
import type { NodeChild } from 'vue-jsx-vapor';

export * from '@tsrx/runtime/iterable';

/**
 * Typed like `iterable_to_array`, so the editor reports a source that
 * `for...of` can't walk. At runtime a missing source is no items, as
 * `VaporFor` reads it.
 */
export function for_items<I extends Iterable<unknown> | Iterator<unknown>>(
	source: I,
): IterationValue<I>[];

/**
 * `VaporFor` as an `@for` uses it, for the type checker only: the compiler
 * declares its `VaporFor` with this type in the output the editor and
 * `tsrx-tsc` check. The component's own type tells an object source from a list
 * by whether its items have string keys, so it gives the row of a
 * `Record<string, …>[]` the array's own members, and leaves the row of a `T[]`
 * unresolved. An `@for` always passes a list.
 */
export interface VaporForList {
	new <
		Item,
		GetKeyDefault = (item: Item, index: number) => unknown,
		GetKey extends GetKeyDefault | undefined = undefined,
	>(): {
		$props: {
			in: Item[];
			// Types an inline callback's parameters before `GetKey` is inferred from it.
			getKey?: GetKey extends undefined ? GetKeyDefault : GetKey;
			'v-slots'?: (
				item: GetKey extends undefined ? Item : ShallowRef<Item>,
				index: ShallowRef<number>,
			) => NodeChild;
		};
	};
}
