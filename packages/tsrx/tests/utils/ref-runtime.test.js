/** @import { MergeableRef } from '../../types/runtime/ref' */

import { describe, expect, it } from 'vitest';
import {
	apply_ref_value,
	copy_spread_props,
	copy_spread_props_for_ref_attr,
	copy_spread_props_for_ref_attr_sharing_refs,
	copy_spread_props_sharing_refs,
	create_ref_prop,
	join_scope_class,
	merge_element_refs,
	merge_ref_props,
	merge_spread_class,
	mergeRefs,
	normalize_spread_props,
	normalize_spread_props_for_ref_attr,
	normalize_spread_props_sharing_refs,
} from '../../src/runtime/ref.js';

describe('ref runtime helpers', () => {
	it('clears mutable ref props on unmount without treating DOM-like values as ref objects', () => {
		const input_like = {
			nodeType: 1,
			nodeName: 'INPUT',
			value: 'keep',
		};
		/** @type {object | null | undefined} */
		let slot = undefined;
		const ref = create_ref_prop(
			() => slot,
			(value) => {
				slot = value;
			},
		);

		ref(input_like);
		expect(slot).toBe(input_like);

		ref(null);
		expect(slot).toBeNull();
		expect(input_like.value).toBe('keep');
	});

	it('returns cleanup for mutable ref props', () => {
		const node = {};
		/** @type {object | null | undefined} */
		let slot = undefined;
		const ref = create_ref_prop(
			() => slot,
			(value) => {
				slot = value;
			},
		);

		const cleanup = ref(node);
		expect(slot).toBe(node);
		expect(typeof cleanup).toBe('function');

		cleanup?.();
		expect(slot).toBeNull();
	});

	it('still assigns real current and value ref objects by own property', () => {
		const node = {};
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };
		/** @type {object | null} */
		let current_slot = current_ref;
		/** @type {object | null} */
		let value_slot = value_ref;

		create_ref_prop(
			() => current_slot,
			(value) => {
				current_slot = value;
			},
		)(node);
		create_ref_prop(
			() => value_slot,
			(value) => {
				value_slot = value;
			},
		)(node);

		expect(current_ref.current).toBe(node);
		expect(value_ref.value).toBe(node);
		expect(current_slot).toBe(current_ref);
		expect(value_slot).toBe(value_ref);
	});

	it('assigns Vue-style ref objects marked with __v_isRef even when value is inherited', () => {
		const node = {};
		const vue_ref = Object.create({ value: null });
		vue_ref.__v_isRef = true;

		create_ref_prop(
			() => vue_ref,
			() => {
				throw new Error('setter should not run for Vue refs');
			},
		)(node);

		expect(vue_ref.value).toBe(node);
	});

	it('assigns value ref objects with inherited accessors', () => {
		const node = {};
		/** @type {object | null} */
		let stored = null;
		const value_ref = Object.create({
			get value() {
				return stored;
			},
			set value(value) {
				stored = value;
			},
		});

		create_ref_prop(
			() => value_ref,
			() => {
				throw new Error('setter should not run for inherited accessor value refs');
			},
		)(node);

		expect(stored).toBe(node);
	});

	it('does not mutate objects that only inherit current or value properties when merging refs', () => {
		const inherited_ref_shape = Object.create({ current: 'inherited', value: 'inherited' });
		const merged = mergeRefs(/** @type {MergeableRef<object>} */ (inherited_ref_shape));

		const cleanup = merged({});
		cleanup();

		expect(inherited_ref_shape.current).toBe('inherited');
		expect(inherited_ref_shape.value).toBe('inherited');
		expect(Object.prototype.hasOwnProperty.call(inherited_ref_shape, 'current')).toBe(false);
		expect(Object.prototype.hasOwnProperty.call(inherited_ref_shape, 'value')).toBe(false);
	});

	it('applies mergeRefs in order and cleans up in the same order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };
		/** @param {object | null} value */
		const callback_with_cleanup = (value) => {
			events.push(['callback', value]);
			return () => events.push(['callback cleanup']);
		};
		/** @param {object | null} value */
		const callback_without_cleanup = (value) => {
			events.push(['bare callback', value]);
		};

		const merged = mergeRefs(
			null,
			callback_with_cleanup,
			undefined,
			current_ref,
			callback_without_cleanup,
			value_ref,
		);
		const cleanup = merged(node);
		expect(events).toEqual([
			['callback', node],
			['bare callback', node],
		]);
		expect(current_ref.current).toBe(node);
		expect(value_ref.value).toBe(node);

		cleanup();
		expect(events).toEqual([
			['callback', node],
			['bare callback', node],
			['callback cleanup'],
			['bare callback', null],
		]);
		expect(current_ref.current).toBeNull();
		expect(value_ref.value).toBeNull();
	});

	it('stops mergeRefs at a thrown callback or cleanup in the original order', () => {
		/** @type {string[]} */
		const events = [];
		const error = new Error('ref failure');
		/** @param {object | null} _node */
		const first = (_node) => {
			events.push('first');
			return () => events.push('first cleanup');
		};
		/** @param {object | null} _node */
		const second = (_node) => {
			events.push('second');
			throw error;
		};
		/** @param {object | null} _node */
		const third = (_node) => {
			events.push('third');
		};

		expect(() => mergeRefs(first, second, third)({})).toThrow(error);
		expect(events).toEqual(['first', 'second']);

		events.length = 0;
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @param {object | null} _node */
		const throwing_cleanup = (_node) => {
			events.push('callback');
			return () => {
				events.push('throwing cleanup');
				throw error;
			};
		};
		const cleanup = mergeRefs(first, current_ref, throwing_cleanup, third)({});
		expect(events).toEqual(['first', 'callback', 'third']);
		expect(() => cleanup()).toThrow(error);
		expect(events).toEqual(['first', 'callback', 'third', 'first cleanup', 'throwing cleanup']);
		expect(current_ref.current).toBeNull();
	});

	it('mergeRefs applies the refs in a ref list and ignores DOM-like objects', () => {
		const node = {};
		const dom_like = { nodeType: 1, nodeName: 'DIV', current: null, value: null };
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {object[]} */
		const callback_seen = [];
		/** @param {object | null} value */
		const callback = (value) => {
			if (value === null) return;
			callback_seen.push(value);
		};

		const cleanup = mergeRefs(
			[callback],
			/** @type {MergeableRef<object>} */ (dom_like),
			current_ref,
		)(node);

		expect(callback_seen).toEqual([node]);
		expect(dom_like.current).toBeNull();
		expect(dom_like.value).toBeNull();
		expect(current_ref.current).toBe(node);
		cleanup();
		expect(current_ref.current).toBeNull();
	});

	it('mergeRefs assigns branded and inherited-accessor value refs', () => {
		const node = {};
		/** @type {object | null} */
		let inherited_stored = null;
		const inherited_value_ref = Object.create({
			get value() {
				return inherited_stored;
			},
			set value(value) {
				inherited_stored = value;
			},
		});
		const branded_ref = { __v_isRef: true };
		/** @param {object | null} _node */
		const callback = (_node) => {};

		const cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (inherited_value_ref),
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (branded_ref)),
			callback,
		)(node);

		expect(inherited_stored).toBe(node);
		expect(/** @type {{ value?: unknown }} */ (branded_ref).value).toBe(node);
		cleanup();
		expect(inherited_stored).toBeNull();
		expect(/** @type {{ value?: unknown }} */ (branded_ref).value).toBeNull();
	});

	it('mergeRefs re-applies bare callback refs with null on cleanup after a null mount', () => {
		/** @type {Array<object | null>} */
		const seen = [];
		/** @param {object | null} value */
		const callback = (value) => {
			seen.push(value);
		};

		const cleanup = mergeRefs(callback)(null);
		expect(seen).toEqual([null]);
		cleanup();
		expect(seen).toEqual([null, null]);
	});

	it('mergeRefs re-applies two bare callback refs with null on cleanup after a null mount', () => {
		/** @type {Array<object | null>} */
		const seen_first = [];
		/** @type {Array<object | null>} */
		const seen_second = [];
		/** @param {object | null} value */
		const first = (value) => {
			seen_first.push(value);
		};
		/** @param {object | null} value */
		const second = (value) => {
			seen_second.push(value);
		};

		const cleanup = mergeRefs(first, second)(null);
		expect(seen_first).toEqual([null]);
		expect(seen_second).toEqual([null]);
		cleanup();
		expect(seen_first).toEqual([null, null]);
		expect(seen_second).toEqual([null, null]);
	});

	it('mergeRefs writes two ref objects and nulls them in order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		const first = {
			/** @type {object | null} */
			stored: null,
			/** @param {object | null} value */
			set current(value) {
				events.push(['first', value]);
				this.stored = value;
			},
			get current() {
				return this.stored;
			},
		};
		const second = {
			/** @type {object | null} */
			stored: null,
			/** @param {object | null} value */
			set current(value) {
				events.push(['second', value]);
				this.stored = value;
			},
			get current() {
				return this.stored;
			},
		};

		const cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (first),
			/** @type {MergeableRef<object>} */ (second),
		)(node);
		expect(events).toEqual([
			['first', node],
			['second', node],
		]);

		cleanup();
		expect(events).toEqual([
			['first', node],
			['second', node],
			['first', null],
			['second', null],
		]);
	});

	it('mergeRefs interleaves callback and object ref cleanup in mount order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		const current_ref = { current: null };
		/** @param {object | null} value */
		const bare_callback = (value) => {
			events.push(['bare', value]);
		};
		/** @param {object | null} value */
		const returning_callback = (value) => {
			events.push(['returning', value]);
			return () => events.push(['returning cleanup']);
		};

		const cleanup = mergeRefs(bare_callback, current_ref)(node);
		expect(events).toEqual([['bare', node]]);
		expect(current_ref.current).toBe(node);
		cleanup();
		expect(events).toEqual([
			['bare', node],
			['bare', null],
		]);
		expect(current_ref.current).toBeNull();

		events.length = 0;
		const mixed_cleanup = mergeRefs(returning_callback, current_ref)(node);
		expect(events).toEqual([['returning', node]]);
		expect(current_ref.current).toBe(node);
		mixed_cleanup();
		expect(events).toEqual([['returning', node], ['returning cleanup']]);
		expect(current_ref.current).toBeNull();
	});

	it('mergeRefs writes two-ref mixes of current, value, branded, and nullish refs', () => {
		const node = {};
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };
		const branded_ref = { __v_isRef: true };
		const plain_object = { other: true };

		const cleanup = mergeRefs(current_ref, /** @type {MergeableRef<object>} */ (value_ref))(node);
		expect(current_ref.current).toBe(node);
		expect(value_ref.value).toBe(node);
		cleanup();
		expect(current_ref.current).toBeNull();
		expect(value_ref.value).toBeNull();

		const branded_cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (branded_ref)),
			null,
		)(node);
		expect(/** @type {{ value?: unknown }} */ (branded_ref).value).toBe(node);
		branded_cleanup();
		expect(/** @type {{ value?: unknown }} */ (branded_ref).value).toBeNull();

		const nullish_cleanup = mergeRefs(undefined, current_ref)(node);
		expect(current_ref.current).toBe(node);
		nullish_cleanup();
		expect(current_ref.current).toBeNull();

		// Objects without a ref key are ignored, matching the general path.
		const ignored_cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (plain_object)),
			current_ref,
		)(node);
		expect(plain_object).toEqual({ other: true });
		expect(current_ref.current).toBe(node);
		ignored_cleanup();
		expect(current_ref.current).toBeNull();
	});

	it('mergeRefs reads ref object shape at mount, not at merge time', () => {
		const node = {};
		/** @type {{ current?: object | null }} */
		const late_ref = {};
		const current_ref = { current: null };

		const merged = mergeRefs(/** @type {MergeableRef<object>} */ (late_ref), current_ref);
		late_ref.current = null;

		const cleanup = merged(node);
		expect(late_ref.current).toBe(node);
		expect(current_ref.current).toBe(node);
		cleanup();
		expect(late_ref.current).toBeNull();
		expect(current_ref.current).toBeNull();
	});

	it('mergeRefs ignores DOM-like objects and applies ref lists in the two-ref shape', () => {
		const node = {};
		const dom_like = { nodeType: 1, nodeName: 'DIV', current: 'untouched' };
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };

		const cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (dom_like)),
			current_ref,
		)(node);
		expect(dom_like.current).toBe('untouched');
		expect(current_ref.current).toBe(node);
		cleanup();
		expect(dom_like.current).toBe('untouched');
		expect(current_ref.current).toBeNull();

		const array_cleanup = mergeRefs([current_ref], { value: null })(node);
		expect(current_ref.current).toBe(node);
		array_cleanup();
		expect(current_ref.current).toBeNull();

		// The second slot reads a list and skips a DOM-like object too.
		/** @type {Array<unknown>} */
		const events = [];
		/** @param {object | null} value */
		const callback = (value) => {
			events.push(['callback', value]);
		};

		const second_dom_cleanup = mergeRefs(
			current_ref,
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (dom_like)),
		)(node);
		expect(current_ref.current).toBe(node);
		expect(dom_like.current).toBe('untouched');
		second_dom_cleanup();
		expect(current_ref.current).toBeNull();
		expect(dom_like.current).toBe('untouched');

		const second_array_cleanup = mergeRefs(current_ref, [[callback], false])(node);
		expect(current_ref.current).toBe(node);
		expect(events).toEqual([['callback', node]]);
		second_array_cleanup();
		expect(current_ref.current).toBeNull();
		expect(events).toEqual([
			['callback', node],
			['callback', null],
		]);
	});

	it('mergeRefs stops a two-ref mount at a thrown callback and skips cleanup', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		const error = new Error('boom');
		/** @param {object | null} _value */
		const throwing = (_value) => {
			events.push('throwing');
			throw error;
		};
		/** @param {object | null} value */
		const after = (value) => {
			events.push(['after', value]);
		};

		expect(() => mergeRefs(throwing, after)(node)).toThrow(error);
		expect(events).toEqual(['throwing']);
	});

	it('mergeRefs two-ref mount throws from the second ref after applying the first', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		const error = new Error('boom');
		/** @param {object | null} value */
		const first = (value) => {
			events.push(['first', value]);
			return () => {
				events.push(['first cleanup']);
			};
		};
		/** @param {object | null} _value */
		const throwing = (_value) => {
			events.push('throwing');
			throw error;
		};

		expect(() => mergeRefs(first, throwing)(node)).toThrow(error);
		expect(events).toEqual([['first', node], 'throwing']);
	});

	it('mergeRefs stops a two-ref cleanup replay at a thrown cleanup', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		const error = new Error('boom');
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @param {object | null} value */
		const first = (value) => {
			events.push(['first', value]);
			return () => {
				events.push('first cleanup');
				throw error;
			};
		};

		const cleanup = mergeRefs(first, current_ref)(node);
		expect(events).toEqual([['first', node]]);
		expect(current_ref.current).toBe(node);
		expect(() => cleanup()).toThrow(error);
		expect(events).toEqual([['first', node], 'first cleanup']);
		expect(current_ref.current).toBe(node);
	});

	it('mergeRefs writes only current when a two-ref object carries both ref keys', () => {
		const node = {};
		/** @type {Array<unknown>} */
		const events = [];
		const both_keys_ref = { current: null, value: 'untouched' };
		/** @param {object | null} value */
		const callback = (value) => {
			events.push(['callback', value]);
		};

		const cleanup = mergeRefs(
			/** @type {MergeableRef<object>} */ (/** @type {unknown} */ (both_keys_ref)),
			callback,
		)(node);
		expect(both_keys_ref.current).toBe(node);
		expect(both_keys_ref.value).toBe('untouched');
		expect(events).toEqual([['callback', node]]);
		cleanup();
		expect(both_keys_ref.current).toBeNull();
		expect(both_keys_ref.value).toBe('untouched');
		expect(events).toEqual([
			['callback', node],
			['callback', null],
		]);
	});

	it('keeps the public mergeRefs arity', () => {
		expect(mergeRefs.length).toBe(0);
	});

	it.each([0, 1])('leaves out a primitive ref in two-ref slot %i', (slot) => {
		const node = {};
		/** @type {{ current: object | null }[]} */
		const refs = [{ current: null }, { current: null }];
		/** @type {MergeableRef<object>[]} */
		const args = [...refs];
		args[slot] = /** @type {any} */ (5);
		const cleanup = mergeRefs(...args)(node);
		expect(refs[1 - slot].current).toBe(node);
		cleanup();
		expect(refs[1 - slot].current).toBeNull();
	});

	it.each([0, 1])('classifies two-ref slot %i with the same traps as the general path', (slot) => {
		/** @param {boolean} general */
		function observe(general) {
			/** @type {unknown[]} */
			const events = [];
			const target = { nodeType: 1, nodeName: 0, value: null };
			const ref = new Proxy(target, {
				has(target, key) {
					events.push(['has', key]);
					return Reflect.has(target, key);
				},
				get(target, key) {
					events.push(['get', key]);
					return Reflect.get(target, key);
				},
				getOwnPropertyDescriptor(target, key) {
					events.push(['own', key]);
					return Reflect.getOwnPropertyDescriptor(target, key);
				},
				set(target, key, value) {
					events.push(['set', key, value]);
					return Reflect.set(target, key, value);
				},
			});
			/** @type {MergeableRef<object>[]} */
			const refs = [null, null];
			refs[slot] = ref;
			if (general) refs.push(null);
			const cleanup = mergeRefs(...refs)({});
			expect(target.value).toEqual({});
			cleanup();
			expect(target.value).toBeNull();
			expect(events.filter((event) => /** @type {unknown[]} */ (event)[1] === 'nodeType')).toEqual([
				['has', 'nodeType'],
				['get', 'nodeType'],
			]);
			return events;
		}

		expect(observe(false)).toEqual(observe(true));
	});

	it('keeps cleanup state separate for each two-ref mount', () => {
		/** @type {{ current?: object | null, value: object | null }} */
		const ref = { value: null };
		const first_node = {};
		const second_node = {};
		/** @type {unknown[]} */
		const cleaned = [];
		const merged = mergeRefs(ref, (node) => () => cleaned.push(node));
		const first_cleanup = merged(first_node);
		ref.current = null;
		const second_cleanup = merged(second_node);

		first_cleanup();
		expect(ref.value).toBeNull();
		expect(ref.current).toBe(second_node);
		expect(cleaned).toEqual([first_node]);
		second_cleanup();
		expect(ref.current).toBeNull();
		expect(cleaned).toEqual([first_node, second_node]);
	});

	it('keeps nullish filtering, single-ref identity, and merged cleanup order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @param {object | null} value */
		const first = (value) => {
			events.push(['first', value]);
			return () => {
				events.push(['first cleanup']);
			};
		};
		/** @param {object | null} value */
		const second = (value) => {
			events.push(['second', value]);
			return () => {
				events.push(['second cleanup']);
			};
		};

		expect(merge_ref_props(null, undefined)).toBeUndefined();
		expect(merge_ref_props(null, first)).toBe(first);
		expect(merge_ref_props(first, null)).toBe(first);

		const merged = merge_ref_props(first, second);
		if (typeof merged !== 'function') {
			throw new TypeError('Expected multiple refs to produce a callback');
		}
		const cleanup = merged(node);
		expect(events).toEqual([
			['first', node],
			['second', node],
		]);

		cleanup();
		expect(events).toEqual([
			['first', node],
			['second', node],
			['first cleanup'],
			['second cleanup'],
		]);
	});

	it.each([0, 1, 2, 3, 4, 5, 6, 7, 8])(
		'preserves all-nullish results and surviving ref identity with %i arguments',
		(length) => {
			const nullish_refs = Array.from({ length }, (_, index) => (index % 2 ? null : undefined));
			const callback = () => {};
			const survivors = [callback, { current: null }, { value: null }, [callback]];

			expect(merge_ref_props(...nullish_refs)).toBeUndefined();
			for (const survivor of survivors) {
				for (let index = 0; index < length; index++) {
					const refs = [
						...nullish_refs.slice(0, index),
						survivor,
						...nullish_refs.slice(index + 1),
					];
					const original_refs = refs.slice();

					expect(merge_ref_props(...refs)).toBe(survivor);
					expect(refs).toEqual(original_refs);
				}
			}
		},
	);

	it.each([3, 4, 5, 6, 7, 8])(
		'preserves callback cleanup and null fallback across repeated invocations with %i arguments',
		(length) => {
			/** @type {Array<unknown>} */
			const events = [];
			/** @param {object | null} node */
			const legacy = (node) => {
				events.push(['legacy', node]);
			};
			/** @param {object | null} node */
			const custom = (node) => {
				events.push(['custom', node]);
				return () => events.push(['custom cleanup', node]);
			};
			const refs = [null, legacy, ...Array(length - 3).fill(undefined), custom];
			const original_refs = refs.slice();
			const merged = merge_ref_props(...refs);
			if (typeof merged !== 'function') {
				throw new TypeError('Expected multiple refs to produce a callback');
			}
			expect(events).toEqual([]);
			expect(refs).toEqual(original_refs);

			for (const node of [{ id: 'first' }, { id: 'second' }, null]) {
				events.length = 0;
				const cleanup = merged(node);
				expect(events).toEqual([
					['legacy', node],
					['custom', node],
				]);
				expect(typeof cleanup).toBe('function');

				cleanup?.();
				expect(events).toEqual([
					['legacy', node],
					['custom', node],
					...(node === null ? [] : [['legacy', null]]),
					['custom cleanup', node],
				]);
			}
		},
	);

	it('preserves object-ref assignment and cleanup order among eight mixed refs', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };
		const first = () => {
			events.push(['first', current_ref.current, value_ref.value]);
			return () => events.push(['first cleanup', current_ref.current, value_ref.value]);
		};
		const last = () => {
			events.push(['last', current_ref.current, value_ref.value]);
			return () => events.push(['last cleanup', current_ref.current, value_ref.value]);
		};
		const merged = merge_ref_props(
			null,
			first,
			undefined,
			current_ref,
			null,
			value_ref,
			last,
			null,
		);
		if (typeof merged !== 'function') {
			throw new TypeError('Expected multiple refs to produce a callback');
		}

		const cleanup = merged(node);
		expect(events).toEqual([
			['first', null, null],
			['last', node, node],
		]);
		cleanup?.();
		expect(events).toEqual([
			['first', null, null],
			['last', node, node],
			['first cleanup', node, node],
			['last cleanup', null, null],
		]);
		expect(current_ref.current).toBeNull();
		expect(value_ref.value).toBeNull();
	});

	it.each(['callback', 'cleanup'])(
		'stops merged refs at a thrown %s in the original order',
		(phase) => {
			/** @type {string[]} */
			const events = [];
			const error = new Error(`failed ${phase}`);
			/** @param {object | null} _node */
			const first = (_node) => {
				events.push('first');
				return () => events.push('first cleanup');
			};
			/** @param {object | null} _node */
			const second = (_node) => {
				events.push('second');
				if (phase === 'callback') throw error;
				return () => {
					events.push('second cleanup');
					throw error;
				};
			};
			/** @param {object | null} _node */
			const third = (_node) => {
				events.push('third');
				return () => events.push('third cleanup');
			};
			const merged = merge_ref_props(null, first, undefined, second, third);
			if (typeof merged !== 'function') {
				throw new TypeError('Expected multiple refs to produce a callback');
			}

			if (phase === 'callback') {
				expect(() => merged({})).toThrow(error);
				expect(events).toEqual(['first', 'second']);
			} else {
				const cleanup = merged({});
				expect(cleanup).toThrow(error);
				expect(events).toEqual(['first', 'second', 'third', 'first cleanup', 'second cleanup']);
			}
		},
	);

	it('flattens array refs and branded value refs into merged cleanup order', () => {
		/** @type {string[]} */
		const events = [];
		const node = {};
		/** @type {{ value: object | null, __v_isRef: boolean }} */
		const branded_ref = { value: null, __v_isRef: true };
		/** @type {{ current: object | null }} */
		const inner_ref = { current: null };
		const merged = merge_ref_props(
			/** @param {object | null} _node */
			(_node) => {
				events.push('outer');
				return () => events.push('outer cleanup');
			},
			[
				inner_ref,
				/** @param {object | null} _node */
				(_node) => {
					events.push('inner');
				},
			],
			branded_ref,
		);
		if (typeof merged !== 'function') {
			throw new TypeError('Expected multiple refs to produce a callback');
		}

		const cleanup = merged(node);
		expect(events).toEqual(['outer', 'inner']);
		expect(inner_ref.current).toBe(node);
		expect(branded_ref.value).toBe(node);
		cleanup?.();
		expect(events).toEqual(['outer', 'inner', 'outer cleanup', 'inner']);
		expect(inner_ref.current).toBeNull();
		expect(branded_ref.value).toBeNull();
	});

	it('does not re-invoke bare callbacks on cleanup after a null mount', () => {
		/** @type {Array<object | null>} */
		const callback_seen = [];
		/** @type {{ current: object | null }} */
		const object_ref = { current: null };
		const merged = merge_ref_props(
			/** @param {object | null} node */
			(node) => {
				callback_seen.push(node);
			},
			object_ref,
		);
		if (typeof merged !== 'function') {
			throw new TypeError('Expected multiple refs to produce a callback');
		}

		const cleanup = merged(/** @type {object} */ (/** @type {unknown} */ (null)));
		expect(callback_seen).toEqual([null]);
		expect(object_ref.current).toBeNull();
		cleanup?.();
		expect(callback_seen).toEqual([null]);
		expect(object_ref.current).toBeNull();
	});

	it('prefers current over value when an object ref has both keys', () => {
		/** @type {{ current: object | null, value: object | null }} */
		const both = { current: null, value: null };
		const node = {};

		const applied = apply_ref_value(both, node);
		expect(both).toEqual({ current: node, value: null });
		applied?.();
		expect(both).toEqual({ current: null, value: null });

		const merged = mergeRefs(both);
		const merged_cleanup = merged(node);
		expect(both).toEqual({ current: node, value: null });
		merged_cleanup();
		expect(both).toEqual({ current: null, value: null });
	});

	it('mergeRefs applies nested ref lists in order and clears them in the same order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };
		/** @param {string} name */
		const log = (name) => /** @param {object | null} value */ (value) => {
			events.push([name, value]);
		};

		const cleanup = mergeRefs([log('a'), [log('b'), null, value_ref]], undefined, [
			false,
			log('c'),
		])(node);
		expect(events).toEqual([
			['a', node],
			['b', node],
			['c', node],
		]);
		expect(value_ref.value).toBe(node);
		cleanup();
		expect(events.slice(3)).toEqual([
			['a', null],
			['b', null],
			['c', null],
		]);
		expect(value_ref.value).toBeNull();
	});

	it('leaves out values that are not refs, such as the false of `cond && cb`', () => {
		/** @type {Array<unknown>} */
		const events = [];
		/** @param {object | null} value */
		const callback = (value) => {
			events.push(value);
		};
		const node = {};
		const cleanup = mergeRefs(
			false,
			/** @type {any} */ (0),
			/** @type {any} */ (''),
			callback,
			/** @type {any} */ (5),
		)(node);
		expect(events).toEqual([node]);
		cleanup();
		expect(events).toEqual([node, null]);
	});

	it('replays array ref cleanups in flat push order through apply_ref_value', () => {
		/** @type {Array<object | string | null>} */
		const seen = [];
		const node = {};
		/** @type {{ current: object | null }} */
		const current_ref = { current: null };
		/** @type {{ value: object | null }} */
		const value_ref = { value: null };

		const applied = apply_ref_value(
			[
				() => () => seen.push('returned cleanup'),
				/** @param {object | null} v */
				(v) => {
					seen.push(v);
				},
				current_ref,
				value_ref,
				[
					/** @param {object | null} v */
					(v) => {
						seen.push(v === null ? 'nested null' : 'nested node');
					},
				],
			],
			node,
		);

		expect(seen).toEqual([node, 'nested node']);
		expect(current_ref.current).toBe(node);
		expect(value_ref.value).toBe(node);
		expect(typeof applied).toBe('function');

		applied?.();
		expect(seen).toEqual([node, 'nested node', 'returned cleanup', null, 'nested null']);
		expect(current_ref.current).toBeNull();
		expect(value_ref.value).toBeNull();
	});

	it('returns undefined for arrays that collect no cleanups', () => {
		const node = {};
		expect(apply_ref_value([], node)).toBeUndefined();
		expect(apply_ref_value([{ plain: true }], node)).toBeUndefined();

		// A bare callback with a null node collects no re-invocation cleanup.
		expect(apply_ref_value([() => {}], null)).toBeUndefined();
	});
});

describe('merge_element_refs', () => {
	it('returns a single ref as itself', () => {
		const callback = () => {};
		const object = { current: null };

		expect(merge_element_refs(null, undefined)).toBeUndefined();
		expect(merge_element_refs(callback, undefined)).toBe(callback);
		expect(merge_element_refs(undefined, object, null)).toBe(object);
	});

	it('returns the same callback for the same refs', () => {
		const first = () => {};
		const second = { current: null };
		const third = () => {};

		const merged = merge_element_refs(first, second);
		expect(typeof merged).toBe('function');
		expect(merge_element_refs(first, second)).toBe(merged);
		expect(merge_element_refs(first, undefined, second)).toBe(merged);
		expect(merge_element_refs(second, first)).not.toBe(merged);
		expect(merge_element_refs(first, second, third)).not.toBe(merged);
		expect(merge_element_refs(first, second, third)).toBe(merge_element_refs(first, second, third));
	});

	it('keys a ref list by the refs in it', () => {
		const a = () => {};
		const b = () => {};
		const c = () => {};

		const merged = merge_element_refs([a, b], c);
		expect(merge_element_refs([a, b], c)).toBe(merged);
		expect(merge_element_refs(a, [b, [c]])).toBe(merged);
		expect(merge_element_refs([a], undefined)).toBe(a);

		// A list whose refs change gets a new callback.
		const list = [a];
		const first = merge_element_refs(list, c);
		list[0] = b;
		expect(merge_element_refs(list, c)).not.toBe(first);
	});

	it('merges a lone ref object from a list, and gives one passed as itself back', () => {
		const node = {};
		/** @type {{ value: object | null }} */
		const object = { value: null };

		expect(merge_element_refs(object, undefined)).toBe(object);
		const merged = /** @type {(node: object | null) => () => void} */ (
			merge_element_refs([object, /** @type {any} */ (false)])
		);
		expect(typeof merged).toBe('function');
		expect(merge_element_refs([[object]])).toBe(merged);
		const cleanup = merged(node);
		expect(object.value).toBe(node);
		cleanup();
		expect(object.value).toBeNull();
	});

	it('leaves out a value that is not a ref, such as the false of `cond && cb`', () => {
		const callback = () => {};
		const object = { current: null };

		expect(merge_element_refs(/** @type {any} */ (false), callback)).toBe(callback);
		expect(merge_element_refs(/** @type {any} */ (0), /** @type {any} */ (''))).toBeUndefined();
		expect(merge_element_refs(callback, /** @type {any} */ (false), object)).toBe(
			merge_element_refs(callback, object),
		);
	});

	it('applies every ref and returns a cleanup that clears them', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @type {{ current: object | null }} */
		const object = { current: null };
		/** @param {object | null} value */
		const legacy = (value) => {
			events.push(['legacy', value]);
		};
		/** @param {object | null} value */
		const modern = (value) => {
			events.push(['modern', value]);
			return () => events.push(['modern cleanup']);
		};
		const merged = /** @type {(node: object | null) => void | (() => void)} */ (
			merge_element_refs(legacy, object, modern)
		);

		const cleanup = merged(node);
		expect(object.current).toBe(node);
		cleanup?.();
		expect(events).toEqual([
			['legacy', node],
			['modern', node],
			['legacy', null],
			['modern cleanup'],
		]);
		expect(object.current).toBeNull();
	});
});

describe('spread ref normalization', () => {
	/**
	 * @param {PropertyKey} key
	 */
	function label_key(key) {
		return typeof key === 'symbol' ? key.toString() : key;
	}

	/**
	 * @template {object} T
	 * @param {T} target
	 * @param {string[]} events
	 * @returns {T}
	 */
	function observe_props(target, events) {
		return new Proxy(target, {
			ownKeys(value) {
				events.push('ownKeys');
				return Reflect.ownKeys(value);
			},
			getOwnPropertyDescriptor(value, key) {
				events.push(`descriptor:${label_key(key)}`);
				return Reflect.getOwnPropertyDescriptor(value, key);
			},
			get(value, key, receiver) {
				events.push(`get:${label_key(key)}`);
				return Reflect.get(value, key, receiver);
			},
		});
	}

	/**
	 * @param {() => unknown} run
	 * @returns {unknown}
	 */
	function capture_error(run) {
		try {
			run();
		} catch (error) {
			return error;
		}
		throw new Error('Expected callback to throw');
	}

	/**
	 * @param {object} props
	 * @param {unknown} ref
	 */
	function expect_explicit_ref_descriptor(props, ref) {
		expect(Object.getOwnPropertyDescriptor(props, 'ref')).toEqual({
			value: ref,
			enumerable: false,
			configurable: true,
			writable: true,
		});
	}

	it('returns ordinary spreads unchanged after observing enumerable keys exactly once in own-key order', () => {
		/** @type {string[]} */
		const events = [];
		const symbol = Symbol('spread');
		const target = {
			get first() {
				events.push('getter:first');
				return 1;
			},
			get second() {
				events.push('getter:second');
				return 2;
			},
			get [symbol]() {
				events.push('getter:Symbol(spread)');
				return 3;
			},
		};
		Object.defineProperty(target, 'hidden', {
			enumerable: false,
			get() {
				events.push('getter:hidden');
				return 4;
			},
		});
		const props = observe_props(target, events);

		const normalized = normalize_spread_props(props);

		expect(normalized === props).toBe(true);
		expect(events).toEqual([
			'ownKeys',
			'descriptor:first',
			'get:first',
			'getter:first',
			'descriptor:second',
			'get:second',
			'getter:second',
			'descriptor:hidden',
			'descriptor:Symbol(spread)',
			'get:Symbol(spread)',
			'getter:Symbol(spread)',
		]);

		events.length = 0;
		expect(/** @type {Record<PropertyKey, unknown>} */ (normalized)[symbol]).toBe(3);
		expect(events).toEqual(['get:Symbol(spread)', 'getter:Symbol(spread)']);
	});

	it('leaves a children getter unread, in the bag and in its copy', () => {
		let reads = 0;
		/** @param {object} [extra] */
		function bag(extra) {
			return Object.defineProperty({ title: 'bag', ...extra }, 'children', {
				enumerable: true,
				get() {
					reads += 1;
					return 'child';
				},
			});
		}

		const plain = bag();
		expect(normalize_spread_props(plain)).toBe(plain);
		expect(reads).toBe(0);

		const ref = create_ref_prop(() => null);
		const copy = /** @type {Record<string, unknown>} */ (
			normalize_spread_props(bag({ input_ref: ref }))
		);
		expect(reads).toBe(0);
		expect([copy.title, copy.ref]).toEqual(['bag', ref]);
		expect(copy.children).toBe('child');
		expect(reads).toBe(1);
	});

	it('preserves inherited assignment side effects before returning an ordinary spread unchanged', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const setter_key = Symbol('temporary spread assignment');
		/** @type {object | undefined} */
		let setter_receiver;
		const props = {
			get first() {
				events.push('get:first');
				return 'first value';
			},
			get [setter_key]() {
				events.push('get:symbol');
				Object.defineProperty(Object.prototype, setter_key, {
					configurable: true,
					set(value) {
						setter_receiver = this;
						events.push(['set:symbol', value, Reflect.ownKeys(this)]);
					},
				});
				return 'symbol value';
			},
			get last() {
				events.push('get:last');
				return 'last value';
			},
		};

		try {
			const normalized = normalize_spread_props(props);

			expect(normalized).toBe(props);
			expect(events).toEqual([
				'get:first',
				'get:last',
				'get:symbol',
				['set:symbol', 'symbol value', ['first', 'last']],
			]);
			expect(setter_receiver).not.toBe(props);
			expect(Object.getPrototypeOf(setter_receiver)).toBe(Object.prototype);
			expect(Reflect.ownKeys(/** @type {object} */ (setter_receiver))).toEqual(['first', 'last']);
			expect(Object.prototype.hasOwnProperty.call(setter_receiver, setter_key)).toBe(false);
		} finally {
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)[setter_key]);
		}
	});

	it('propagates own-key, descriptor, and getter failures at their observation point', () => {
		const own_keys_error = new RangeError('own keys failed');
		/** @type {string[]} */
		const own_keys_events = [];
		const own_keys_thrown = capture_error(() =>
			normalize_spread_props(
				new Proxy(
					{},
					{
						ownKeys() {
							own_keys_events.push('ownKeys');
							throw own_keys_error;
						},
					},
				),
			),
		);
		expect(own_keys_thrown).toBe(own_keys_error);
		expect(own_keys_events).toEqual(['ownKeys']);

		const descriptor_error = new SyntaxError('descriptor failed');
		/** @type {string[]} */
		const descriptor_events = [];
		const descriptor_thrown = capture_error(() =>
			normalize_spread_props(
				new Proxy(
					{ first: 1, second: 2 },
					{
						ownKeys(target) {
							descriptor_events.push('ownKeys');
							return Reflect.ownKeys(target);
						},
						getOwnPropertyDescriptor(target, key) {
							descriptor_events.push(`descriptor:${String(key)}`);
							if (key === 'second') throw descriptor_error;
							return Reflect.getOwnPropertyDescriptor(target, key);
						},
						get(target, key, receiver) {
							descriptor_events.push(`get:${String(key)}`);
							return Reflect.get(target, key, receiver);
						},
					},
				),
			),
		);
		expect(descriptor_thrown).toBe(descriptor_error);
		expect(descriptor_events).toEqual([
			'ownKeys',
			'descriptor:first',
			'get:first',
			'descriptor:second',
		]);

		const getter_error = new TypeError('getter failed');
		/** @type {string[]} */
		const getter_events = [];
		const getter_target = {
			first: 1,
			get second() {
				getter_events.push('getter:second');
				throw getter_error;
			},
			third: 3,
		};
		const getter_thrown = capture_error(() =>
			normalize_spread_props(observe_props(getter_target, getter_events)),
		);
		expect(getter_thrown).toBe(getter_error);
		expect(getter_events).toEqual([
			'ownKeys',
			'descriptor:first',
			'get:first',
			'descriptor:second',
			'get:second',
			'getter:second',
		]);
	});

	it('keeps explicit no-ref spreads at source identity with no hidden source writes', () => {
		/** @type {string[]} */
		const events = [];
		const target = { id: 'plain' };
		Object.defineProperty(target, 'hidden', {
			enumerable: false,
			get() {
				events.push('getter:hidden');
				return 'unobserved';
			},
		});
		Object.freeze(target);
		const props = observe_props(target, events);

		const normalized = normalize_spread_props_for_ref_attr(props);

		expect(normalized === props).toBe(true);
		expect(events).toEqual([
			'ownKeys',
			'descriptor:id',
			'get:id',
			'descriptor:hidden',
			'descriptor:ref',
		]);
		expect(Reflect.ownKeys(target)).toEqual(['id', 'hidden']);
	});

	it('copies a no-ref spread for a runtime that copies it, reading each prop once', () => {
		/** @type {string[]} */
		const events = [];
		const target = {
			id: 'plain',
			get title() {
				events.push('getter:title');
				return 'Title';
			},
		};
		const props = observe_props(target, events);

		const normalized = copy_spread_props(props);

		expect(normalized === props).toBe(false);
		expect(events).toEqual([
			'ownKeys',
			'descriptor:id',
			'get:id',
			'descriptor:title',
			'get:title',
			'getter:title',
		]);
		expect(normalized).toEqual({ id: 'plain', title: 'Title' });
	});

	it('copies an ordinary-ref spread for a runtime that copies it', () => {
		/** @type {string[]} */
		const events = [];
		/** @param {object | null} _node */
		const plain_ref = (_node) => {};
		const target = {
			get title() {
				events.push('getter:title');
				return 'Title';
			},
			ref: plain_ref,
		};

		const copied = /** @type {Record<string, unknown>} */ (copy_spread_props(target));
		const for_ref_attr = /** @type {Record<string, unknown>} */ (
			copy_spread_props_for_ref_attr(target)
		);
		expect(events).toEqual(['getter:title', 'getter:title']);
		expect(copied === target).toBe(false);
		expect(copied).toEqual({ title: 'Title', ref: plain_ref });
		expect(for_ref_attr.ref).toBe(plain_ref);
		expect(Object.keys(for_ref_attr)).toEqual(['title']);
		expect(copy_spread_props_for_ref_attr(null)).toEqual({});
		expect(copy_spread_props(false)).toBe(false);
	});

	it('keeps an explicit `ref: undefined` in a copied spread', () => {
		const copied = /** @type {Record<string, unknown>} */ (
			copy_spread_props({ title: 'Title', ref: undefined })
		);
		expect(Object.keys(copied)).toEqual(['title', 'ref']);
		expect(copied.ref).toBeUndefined();
	});

	it('gives a new bag with the same refs the same merged ref when sharing refs', () => {
		/** @param {object | null} _node */
		const own = (_node) => {};
		const object = { current: null };
		const named = create_ref_prop(() => own);
		/** @param {Record<string, unknown>} bag */
		const ref_of = (bag) =>
			/** @type {Record<string, unknown>} */ (copy_spread_props_sharing_refs(bag)).ref;
		/** @param {Record<string, unknown>} bag */
		const attr_ref_of = (bag) =>
			/** @type {Record<string, unknown>} */ (copy_spread_props_for_ref_attr_sharing_refs(bag)).ref;

		const merged = ref_of({ title: '1', ref: own, extra: named });
		expect(typeof merged).toBe('function');
		expect(ref_of({ title: '2', ref: own, extra: named })).toBe(merged);
		// An inline list is keyed by its refs, not by the new array.
		expect(ref_of({ ref: [own, object], extra: named })).toBe(
			ref_of({ ref: [own, object], extra: named }),
		);
		expect(attr_ref_of({ title: '3', ref: own, extra: named })).toBe(merged);
		expect(ref_of({ ref: object, extra: named })).not.toBe(merged);
		expect(ref_of({ ref: false, extra: named })).toBe(named);
		expect(ref_of({ ref: object })).toBe(object);

		const attr_bag = copy_spread_props_for_ref_attr_sharing_refs({ title: '4', extra: named });
		expect(Object.keys(attr_bag)).toEqual(['title']);
		expect(/** @type {Record<string, unknown>} */ (attr_bag).ref).toBe(named);

		// Without sharing, each bag's refs merge into a new callback.
		const own_ref = /** @type {Record<string, unknown>} */ (
			copy_spread_props({ ref: own, extra: named })
		).ref;
		expect(
			/** @type {Record<string, unknown>} */ (copy_spread_props({ ref: own, extra: named })).ref,
		).not.toBe(own_ref);
	});

	it("merges a ref list that is a bag's only ref", () => {
		/** @type {Array<[string, unknown]>} */
		const calls = [];
		/** @param {string} name */
		const log_ref = (name) => /** @param {object | null} node */ (node) => {
			calls.push([name, node]);
		};
		const first = log_ref('first');
		const second = log_ref('second');
		/** @type {{ current: object | null }} */
		const object = { current: null };
		const node = {};
		/** @param {unknown} bag */
		const ref_of = (bag) => /** @type {Record<string, unknown>} */ (bag).ref;

		for (const normalize of [
			copy_spread_props,
			copy_spread_props_sharing_refs,
			copy_spread_props_for_ref_attr,
			copy_spread_props_for_ref_attr_sharing_refs,
			normalize_spread_props_for_ref_attr,
		]) {
			calls.length = 0;
			const bag = /** @type {Record<string, unknown>} */ (
				normalize({ title: 't', ref: [first, [second, object]] })
			);
			expect(bag.title).toBe('t');
			const ref = /** @type {(node: object | null) => () => void} */ (bag.ref);
			expect(typeof ref).toBe('function');
			const cleanup = ref(node);
			expect(calls).toEqual([
				['first', node],
				['second', node],
			]);
			expect(object.current).toBe(node);
			cleanup();
			expect(calls.slice(2)).toEqual([
				['first', null],
				['second', null],
			]);
			expect(object.current).toBe(null);

			// A list of one callback gives back that callback. An empty list still
			// replaces an earlier spread's ref, as its `ref` key would in native JSX.
			expect(ref_of(normalize({ ref: [first, false] }))).toBe(first);
			const empty = /** @type {object} */ (normalize({ ref: [] }));
			expect('ref' in empty).toBe(true);
			expect(ref_of(empty)).toBeUndefined();
		}

		// Sharing refs, a new list with the same refs gives back the same callback.
		expect(ref_of(copy_spread_props_sharing_refs({ ref: [first, second] }))).toBe(
			ref_of(copy_spread_props_for_ref_attr_sharing_refs({ ref: [first, second] })),
		);

		// Solid's spread takes a ref list and reads the bag lazily, so the bag
		// comes back as itself.
		const solid_bag = { title: 't', ref: [first, second] };
		expect(normalize_spread_props(solid_bag)).toBe(solid_bag);
	});

	it("merges a ref list's lone ref object into a callback", () => {
		const node = {};
		/** @param {unknown} bag */
		const ref_of = (bag) => /** @type {Record<string, unknown>} */ (bag).ref;

		for (const normalize of [
			copy_spread_props,
			copy_spread_props_sharing_refs,
			copy_spread_props_for_ref_attr,
			copy_spread_props_for_ref_attr_sharing_refs,
			normalize_spread_props_for_ref_attr,
		]) {
			for (const object of [{ current: null }, { value: null }]) {
				const ref = /** @type {(node: object | null) => () => void} */ (
					ref_of(normalize({ ref: [object, null] }))
				);
				expect(typeof ref).toBe('function');
				const cleanup = ref(node);
				expect(Object.values(object)).toEqual([node]);
				cleanup();
				expect(Object.values(object)).toEqual([null]);
			}
		}

		// Sharing refs, a new list with the same ref object gives back the same
		// callback, and a bag whose `ref` is the object itself still passes it on.
		const object = { value: null };
		expect(ref_of(copy_spread_props_sharing_refs({ ref: [object] }))).toBe(
			ref_of(copy_spread_props_for_ref_attr_sharing_refs({ ref: [[object]] })),
		);
		expect(ref_of(copy_spread_props_sharing_refs({ ref: object }))).toBe(object);
		expect(ref_of(copy_spread_props({ ref: object }))).toBe(object);
	});

	it('preserves explicit ordinary-ref reads, source state, and the selected ref value', () => {
		/** @type {string[]} */
		const events = [];
		/** @type {Array<unknown>} */
		const ref_events = [];
		const node = {};
		const refs = [
			/** @param {object | null} value */
			(value) => {
				ref_events.push(['first', value]);
			},
			/** @param {object | null} value */
			(value) => {
				ref_events.push(['second', value]);
				return () => ref_events.push(['second cleanup']);
			},
			/** @param {object | null} value */
			(value) => {
				ref_events.push(['third', value]);
			},
		];
		let ref_reads = 0;
		const target = {};
		Object.defineProperties(target, {
			id: {
				enumerable: true,
				get() {
					events.push('getter:id');
					return 'ordinary';
				},
			},
			ref: {
				enumerable: true,
				get() {
					ref_reads += 1;
					events.push(`getter:ref:${ref_reads}`);
					return refs[ref_reads - 1];
				},
			},
		});
		Object.freeze(target);
		const original_ref_descriptor = Reflect.getOwnPropertyDescriptor(target, 'ref');
		const props = observe_props(target, events);

		const normalized =
			/** @type {Record<PropertyKey, unknown> & {
			 * ref: (node: object) => () => void
			 * }} */ (normalize_spread_props_for_ref_attr(props));

		expect(events).toEqual([
			'ownKeys',
			'descriptor:id',
			'get:id',
			'getter:id',
			'descriptor:ref',
			'get:ref',
			'getter:ref:1',
			'descriptor:ref',
			'get:ref',
			'getter:ref:2',
			'ownKeys',
			'descriptor:id',
			'get:id',
			'getter:id',
			'descriptor:ref',
			'get:ref',
			'getter:ref:3',
		]);
		expect(normalized === props).toBe(false);
		expect(normalized.id).toBe('ordinary');
		expect(normalized.ref).toBe(refs[1]);
		expect_explicit_ref_descriptor(normalized, refs[1]);
		expect(Reflect.getOwnPropertyDescriptor(target, 'ref')).toEqual(original_ref_descriptor);

		const cleanup = normalized.ref(node);
		expect(ref_events).toEqual([['second', node]]);
		cleanup();
		expect(ref_events).toEqual([['second', node], ['second cleanup']]);
	});

	it('preserves explicit compiler-branded ref reads and source state', () => {
		/** @type {string[]} */
		const events = [];
		/** @type {Array<unknown>} */
		const ref_events = [];
		const node = {};
		const branded_ref = create_ref_prop(() => {
			ref_events.push(['resolve branded']);
			return /** @param {object | null} value */ (value) => {
				ref_events.push(['branded', value]);
				return () => ref_events.push(['branded cleanup']);
			};
		});
		const target = Object.freeze({ id: 'branded', ref: branded_ref });
		const props = observe_props(target, events);

		const normalized =
			/** @type {Record<PropertyKey, unknown> & {
			 * ref: (node: object) => () => void
			 * }} */ (normalize_spread_props_for_ref_attr(props));

		expect(events).toEqual(['ownKeys', 'descriptor:id', 'get:id', 'descriptor:ref', 'get:ref']);
		expect(normalized === props).toBe(false);
		expect(normalized.id).toBe('branded');
		expect(normalized.ref).toBe(branded_ref);
		expect_explicit_ref_descriptor(normalized, branded_ref);
		expect(target.ref).toBe(branded_ref);

		const cleanup = normalized.ref(node);
		expect(ref_events).toEqual([['resolve branded'], ['branded', node]]);
		cleanup();
		expect(ref_events).toEqual([['resolve branded'], ['branded', node], ['branded cleanup']]);
	});

	it('preserves explicit outer-ref reads and source state', () => {
		/** @type {string[]} */
		const events = [];
		/** @type {Array<unknown>} */
		const ref_events = [];
		const node = {};
		const target = Object.freeze({ id: 'outer' });
		const props = observe_props(target, events);
		/** @param {object | null} value */
		const outer_ref = (value) => {
			ref_events.push(['outer', value]);
			return () => ref_events.push(['outer cleanup']);
		};

		const normalized =
			/** @type {Record<PropertyKey, unknown> & {
			 * ref: (node: object) => () => void
			 * }} */ (normalize_spread_props_for_ref_attr(props, outer_ref));

		expect(events).toEqual(['ownKeys', 'descriptor:id', 'get:id']);
		expect(normalized).not.toBe(props);
		expect(normalized.id).toBe('outer');
		expect(normalized.ref).toBe(outer_ref);
		expect_explicit_ref_descriptor(normalized, outer_ref);
		expect(Reflect.ownKeys(target)).toEqual(['id']);

		const cleanup = normalized.ref(node);
		expect(ref_events).toEqual([['outer', node]]);
		cleanup();
		expect(ref_events).toEqual([['outer', node], ['outer cleanup']]);
	});

	it('propagates explicit-ref descriptor and getter failures on the same pass', () => {
		const descriptor_error = new EvalError('explicit descriptor failed');
		/** @type {string[]} */
		const descriptor_events = [];
		let descriptor_reads = 0;
		const descriptor_thrown = capture_error(() =>
			normalize_spread_props_for_ref_attr(
				new Proxy(
					{ ref() {} },
					{
						ownKeys(target) {
							descriptor_events.push('ownKeys');
							return Reflect.ownKeys(target);
						},
						getOwnPropertyDescriptor(target, key) {
							descriptor_reads += 1;
							descriptor_events.push(`descriptor:${String(key)}:${descriptor_reads}`);
							if (descriptor_reads === 2) throw descriptor_error;
							return Reflect.getOwnPropertyDescriptor(target, key);
						},
						get(target, key, receiver) {
							descriptor_events.push(`get:${String(key)}`);
							return Reflect.get(target, key, receiver);
						},
					},
				),
			),
		);
		expect(descriptor_thrown).toBe(descriptor_error);
		expect(descriptor_events).toEqual([
			'ownKeys',
			'descriptor:ref:1',
			'get:ref',
			'descriptor:ref:2',
		]);

		const getter_error = new URIError('explicit getter failed');
		/** @type {string[]} */
		const getter_events = [];
		let getter_reads = 0;
		const getter_target = {
			get ref() {
				getter_reads += 1;
				getter_events.push(`getter:ref:${getter_reads}`);
				if (getter_reads === 2) throw getter_error;
				return () => {};
			},
		};
		const getter_thrown = capture_error(() =>
			normalize_spread_props_for_ref_attr(observe_props(getter_target, getter_events)),
		);
		expect(getter_thrown).toBe(getter_error);
		expect(getter_events).toEqual([
			'ownKeys',
			'descriptor:ref',
			'get:ref',
			'getter:ref:1',
			'descriptor:ref',
			'get:ref',
			'getter:ref:2',
		]);
	});

	it('extracts branded refs while preserving props, symbols, and cleanup order', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const symbol = Symbol('spread');
		const node = {};
		/** @param {object | null} value */
		const existing_ref = (value) => {
			events.push(['existing', value]);
			return () => {
				events.push(['existing cleanup']);
			};
		};
		/** @param {object | null} value */
		const branded_callback = (value) => {
			events.push(['branded', value]);
			return () => {
				events.push(['branded cleanup']);
			};
		};
		const branded_ref = create_ref_prop(() => branded_callback);
		/** @param {object | null} value */
		const outer_ref = (value) => {
			events.push(['outer', value]);
			return () => {
				events.push(['outer cleanup']);
			};
		};
		const props = {
			get id() {
				events.push(['read id']);
				return 'field';
			},
			ref: existing_ref,
			forwarded: branded_ref,
			[symbol]: 'symbol value',
		};

		const normalized = normalize_spread_props_for_ref_attr(props, outer_ref);
		const normalized_props =
			/** @type {Record<PropertyKey, unknown> & {
			 * ref: (node: object) => () => void
			 * }} */ (normalized);

		expect(normalized === props).toBe(false);
		expect(Object.getOwnPropertyDescriptor(normalized_props, 'id')).toMatchObject({
			value: 'field',
			enumerable: true,
		});
		expect(normalized_props).not.toHaveProperty('forwarded');
		expect(normalized_props[symbol]).toBe('symbol value');
		expect_explicit_ref_descriptor(normalized_props, normalized_props.ref);
		expect({ ...normalized_props }).toEqual({ id: 'field', [symbol]: 'symbol value' });
		expect(events).toEqual([['read id']]);

		const cleanup = normalized_props.ref(node);
		expect(events).toEqual([['read id'], ['existing', node], ['branded', node], ['outer', node]]);

		cleanup();
		expect(events).toEqual([
			['read id'],
			['existing', node],
			['branded', node],
			['outer', node],
			['existing cleanup'],
			['branded cleanup'],
			['outer cleanup'],
		]);
	});

	it('preserves nullish spreads and appends a single outer ref without wrapping it', () => {
		const outer_ref = () => {};
		const props = { id: 'field' };

		expect(normalize_spread_props(null)).toBeNull();
		expect(normalize_spread_props(undefined)).toBeUndefined();
		expect(normalize_spread_props(props, outer_ref)).toEqual({ id: 'field', ref: outer_ref });
	});

	it('passes a non-object spread through unchanged', () => {
		// `{...(enabled && { disabled: true })}` hands over `false`, and a number
		// or string condition hands over `0` or `''`; the spread then treats the
		// value exactly as a native JSX spread would. The types reject a truthy
		// primitive, but an `any`-typed spread can still hand one over.
		/** @type {any[]} */
		const values = [false, 0, '', 0n, true, 'id', Symbol.iterator];
		for (const value of values) {
			expect(normalize_spread_props(value)).toBe(value);
			expect(normalize_spread_props_for_ref_attr(value)).toBe(value);
		}
	});

	it('returns an empty bag for a nullish spread that feeds a ref attribute', () => {
		// The compiler reads `normalized.ref` for the synthetic ref attribute.
		for (const value of [null, undefined]) {
			const normalized = /** @type {Record<string, unknown>} */ (
				normalize_spread_props_for_ref_attr(value)
			);
			expect(normalized.ref).toBeUndefined();
			expect({ ...normalized }).toEqual({});
		}
	});

	it('gives a new bag with the same refs the same merged ref when sharing refs', () => {
		/** @param {object | null} _node */
		const own = (_node) => {};
		const object = { current: null };
		const named = create_ref_prop(() => own);
		/** @param {Record<string, unknown>} bag */
		const ref_of = (bag) =>
			/** @type {Record<string, unknown>} */ (normalize_spread_props_sharing_refs(bag)).ref;

		const merged = ref_of({ title: '1', ref: own, extra: named });
		expect(typeof merged).toBe('function');
		expect(ref_of({ title: '2', ref: own, extra: named })).toBe(merged);
		expect(ref_of({ ref: object, extra: named })).not.toBe(merged);
		expect(ref_of({ ref: false, extra: named })).toBe(named);
		expect(ref_of({ extra: named, other: named })).toBe(ref_of({ extra: named, other: named }));

		const plain = { title: 'plain', ref: own };
		expect(normalize_spread_props_sharing_refs(plain)).toBe(plain);

		// Without sharing, each bag's refs merge into a new callback.
		const own_ref = /** @type {Record<string, unknown>} */ (
			normalize_spread_props({ ref: own, extra: named })
		).ref;
		expect(
			/** @type {Record<string, unknown>} */ (normalize_spread_props({ ref: own, extra: named }))
				.ref,
		).not.toBe(own_ref);
	});

	it('passes a single collected ref through unwrapped', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @param {object | null} value */
		const named_callback = (value) => {
			events.push(['named', value]);
		};
		const named_ref = create_ref_prop(() => named_callback);
		/** @param {object | null} value */
		const keyed_callback = (value) => {
			events.push(['keyed', value]);
		};
		const keyed_ref = create_ref_prop(() => keyed_callback);

		const named_only = normalize_spread_props({ id: 'a', onMount: named_ref });
		expect(named_only).toMatchObject({ id: 'a' });
		expect(named_only).not.toHaveProperty('onMount');
		expect(/** @type {Record<PropertyKey, unknown>} */ (named_only).ref).toBe(named_ref);

		const keyed_only = normalize_spread_props({ id: 'b', ref: keyed_ref });
		expect(/** @type {Record<PropertyKey, unknown>} */ (keyed_only).ref).toBe(keyed_ref);

		// Two collected refs merge in key order and stay wrapped.
		const merged = normalize_spread_props({ first: named_ref, second: keyed_ref });
		const merged_ref = /** @type {(value: object | null) => () => void} */ (
			/** @type {Record<PropertyKey, unknown>} */ (merged).ref
		);
		expect(merged_ref).not.toBe(named_ref);
		expect(merged_ref).not.toBe(keyed_ref);
		const cleanup = merged_ref(node);
		expect(events).toEqual([
			['named', node],
			['keyed', node],
		]);
		cleanup();
		expect(events).toEqual([
			['named', node],
			['keyed', node],
			['named', null],
			['keyed', null],
		]);
	});

	it('prepends a plain ref ahead of outer refs when no branded refs were collected', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @param {object | null} value */
		const existing = (value) => {
			events.push(['existing', value]);
			return () => {
				events.push(['existing cleanup']);
			};
		};
		/** @param {object | null} value */
		const outer_first = (value) => {
			events.push(['outer1', value]);
		};
		/** @param {object | null} value */
		const outer_second = (value) => {
			events.push(['outer2', value]);
		};

		const normalized = normalize_spread_props(
			{ id: 'field', ref: existing },
			outer_first,
			null,
			outer_second,
		);
		const merged_ref = /** @type {(value: object | null) => () => void} */ (
			/** @type {Record<PropertyKey, unknown>} */ (normalized).ref
		);
		expect(merged_ref).not.toBe(existing);

		const cleanup = merged_ref(node);
		expect(events).toEqual([
			['existing', node],
			['outer1', node],
			['outer2', node],
		]);
		cleanup();
		expect(events).toEqual([
			['existing', node],
			['outer1', node],
			['outer2', node],
			['existing cleanup'],
			['outer1', null],
			['outer2', null],
		]);
	});

	it('returns a plain-ref spread at source identity when no outer refs are passed', () => {
		/** @type {Array<unknown>} */
		const ref_events = [];
		/** @param {object | null} value */
		const plain_ref = (value) => {
			ref_events.push(['plain', value]);
		};
		const target = { id: 'plain', ref: plain_ref };
		Object.defineProperty(target, 'hidden', {
			enumerable: false,
			value: 'secret',
		});
		/** @type {string[]} */
		const events = [];
		const props = observe_props(target, events);

		const normalized = normalize_spread_props(props);

		expect(normalized === props).toBe(true);
		expect(ref_events).toEqual([]);
		expect(events).toEqual([
			'ownKeys',
			'descriptor:id',
			'get:id',
			'descriptor:ref',
			'get:ref',
			'descriptor:hidden',
		]);
	});

	it('checks enumerability through the captured intrinsic, not an own method', () => {
		/** @type {string[]} */
		const events = [];
		let own_check_called = false;
		const target = {
			/** @returns {boolean} */
			propertyIsEnumerable() {
				own_check_called = true;
				return false;
			},
			visible: 1,
		};
		Object.defineProperty(target, 'hidden', {
			enumerable: false,
			value: 'secret',
		});
		const props = observe_props(target, events);

		const normalized = normalize_spread_props(props);

		expect(own_check_called).toBe(false);
		expect(normalized === props).toBe(true);
		expect(Object.keys(normalized)).toEqual(['propertyIsEnumerable', 'visible']);
	});

	it('propagates strict-mode write failures from Object.prototype at the same iteration point', () => {
		const getter_only = Symbol('getter only');
		const read_only = Symbol('read only');
		/** @type {Array<unknown>} */
		const thrown = [];
		try {
			Object.defineProperty(Object.prototype, getter_only, {
				configurable: true,
				get() {
					return 'inherited';
				},
			});
			Object.defineProperty(Object.prototype, read_only, {
				configurable: true,
				value: 'frozen',
				writable: false,
			});
			thrown.push(capture_error(() => normalize_spread_props({ before: 1, [getter_only]: 2 })));
			thrown.push(capture_error(() => normalize_spread_props({ before: 1, [read_only]: 2 })));
			const later_key = Symbol('later');
			/** @type {symbol[]} */
			const seen = [];
			thrown.push(
				capture_error(() =>
					normalize_spread_props({
						[getter_only]: 2,
						get [later_key]() {
							seen.push(later_key);
							return 3;
						},
					}),
				),
			);
			expect(seen).toEqual([]);
		} finally {
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)[getter_only]);
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)[read_only]);
		}
		for (const error of thrown) {
			expect(error).toBeInstanceOf(TypeError);
		}
	});

	it('does not fire setters installed mid-iteration for already-written keys', () => {
		const late_key = Symbol('late installed');
		/** @type {Array<unknown>} */
		const events = [];
		const branded = create_ref_prop(() => () => {});
		const props = {
			first: 1,
			get middle() {
				Object.defineProperty(Object.prototype, 'first', {
					configurable: true,
					set(value) {
						events.push(['set:first', value]);
					},
				});
				Object.defineProperty(Object.prototype, late_key, {
					configurable: true,
					set(value) {
						events.push(['set:late', value]);
					},
				});
				return 2;
			},
			[late_key]: 3,
			onMount: branded,
		};
		try {
			const normalized = normalize_spread_props(props);
			expect(normalized).toMatchObject({ first: 1, middle: 2 });
			expect(Object.getOwnPropertyDescriptor(normalized, 'first')).toMatchObject({
				value: 1,
				enumerable: true,
				writable: true,
				configurable: true,
			});
			expect(events).toEqual([['set:late', 3]]);
			expect(Object.prototype.hasOwnProperty.call(normalized, late_key)).toBe(false);
			expect(/** @type {Record<PropertyKey, unknown>} */ (normalized).ref).toBe(branded);
		} finally {
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)['first']);
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)[late_key]);
		}
	});

	it('preserves __proto__ assignment semantics on the copied object', () => {
		const custom_proto = { tag: 'custom' };
		const props = { first: 1 };
		Object.defineProperty(props, '__proto__', {
			value: custom_proto,
			enumerable: true,
			writable: true,
			configurable: true,
		});
		const branded = create_ref_prop(() => () => {});

		const input = { ...{}, ...props, onMount: branded };
		const normalized = normalize_spread_props(input);

		expect(normalized).not.toBe(input);
		expect(Object.getPrototypeOf(normalized)).toBe(custom_proto);
		expect(Reflect.ownKeys(normalized)).toEqual(['first', 'ref']);
		expect(/** @type {Record<PropertyKey, unknown>} */ (normalized).first).toBe(1);
	});

	it('resets a __proto__-re-prototyped copy to Object.prototype on the ref-attr variant', () => {
		const custom_proto = { tag: 'custom' };
		const props = { first: 1 };
		Object.defineProperty(props, '__proto__', {
			value: custom_proto,
			enumerable: true,
			writable: true,
			configurable: true,
		});
		const branded = create_ref_prop(() => () => {});

		const input = { ...props, onMount: branded };
		const normalized = normalize_spread_props_for_ref_attr(input);

		expect(normalized).not.toBe(input);
		expect(Object.getPrototypeOf(normalized)).toBe(Object.prototype);
		expect(Reflect.ownKeys(normalized)).toEqual(['first', 'ref']);
		expect(/** @type {Record<PropertyKey, unknown>} */ (normalized).first).toBe(1);
		expect_explicit_ref_descriptor(
			normalized,
			/** @type {Record<PropertyKey, unknown>} */ (normalized).ref,
		);
	});

	it('returns a distinct object when an inherited setter observed the intermediate copy', () => {
		/** @type {unknown} */
		let captured;
		Object.defineProperty(Object.prototype, 'watched', {
			configurable: true,
			/**
			 * @param {unknown} value
			 * @this {object}
			 */
			set(value) {
				captured = this;
			},
		});
		try {
			const branded = create_ref_prop(() => () => {});
			const normalized = normalize_spread_props_for_ref_attr({
				watched: 1,
				id: 'kept',
				onMount: branded,
			});

			expect(captured).toBeDefined();
			expect(normalized).not.toBe(captured);
			expect(normalized).toMatchObject({ id: 'kept' });
			expect(Object.prototype.hasOwnProperty.call(normalized, 'watched')).toBe(false);
			expect_explicit_ref_descriptor(
				normalized,
				/** @type {Record<PropertyKey, unknown>} */ (normalized).ref,
			);
		} finally {
			delete (/** @type {Record<PropertyKey, unknown>} */ (Object.prototype)['watched']);
		}
	});

	it('attaches the merged ref non-enumerably on the fresh copy for the ref-attr variant', () => {
		/** @type {Array<unknown>} */
		const events = [];
		const node = {};
		/** @param {object | null} value */
		const first_callback = (value) => {
			events.push(['first', value]);
		};
		const first_ref = create_ref_prop(() => first_callback);
		/** @param {object | null} value */
		const second_callback = (value) => {
			events.push(['second', value]);
		};
		const second_ref = create_ref_prop(() => second_callback);
		/** @param {object | null} value */
		const outer_ref = (value) => {
			events.push(['outer', value]);
		};
		const props = { id: 'field', count: 2, onMount: first_ref, onUnmount: second_ref };

		const normalized = normalize_spread_props_for_ref_attr(props, outer_ref);
		const normalized_props = /** @type {Record<PropertyKey, unknown>} */ (normalized);

		expect(normalized).not.toBe(props);
		expect(normalized_props).toMatchObject({ id: 'field', count: 2 });
		expect(normalized_props).not.toHaveProperty('onMount');
		expect(normalized_props).not.toHaveProperty('onUnmount');
		expect(Object.keys(normalized_props)).toEqual(['id', 'count']);
		expect(Reflect.ownKeys(normalized_props)).toEqual(['id', 'count', 'ref']);
		expect_explicit_ref_descriptor(normalized_props, normalized_props.ref);

		/** @type {(value: object | null) => void} */ (normalized_props.ref)(node);
		expect(events).toEqual([
			['first', node],
			['second', node],
			['outer', node],
		]);
	});
});

describe('join_scope_class', () => {
	it('leaves out a class the runtime would not render and joins any other as text', () => {
		for (const value of [undefined, null, false, true, '']) {
			expect(join_scope_class(value, 'tsrx-a')).toBe('tsrx-a');
		}
		expect(join_scope_class('x y', 'tsrx-a tsrx-b')).toBe('x y tsrx-a tsrx-b');
		expect(join_scope_class(0, 'tsrx-a')).toBe('0 tsrx-a');
		expect(join_scope_class(['a', 'b'], 'tsrx-a')).toBe('a,b tsrx-a');
		expect(join_scope_class({ toString: () => 'css-1' }, 'tsrx-a')).toBe('css-1 tsrx-a');
	});

	it("joins a promise class once it settles on Hono's server, keeping an escaped value and its callbacks", async () => {
		const callbacks = [() => {}];
		const escaped = Object.assign(new String('css-1'), { isEscaped: true, callbacks });

		const joined = /** @type {any} */ (
			await join_scope_class(Promise.resolve(escaped), 'tsrx-a', 'text-both')
		);
		expect(String(joined)).toBe('css-1 tsrx-a');
		expect(joined.isEscaped).toBe(true);
		expect(joined.callbacks).toBe(callbacks);

		// What JSX rendered, as Hono 5 marks it: Hono escapes the whole class.
		const mark = Symbol('RENDERED_JSX');
		const rendered = Object.assign(new String('<i title="a">b</i>'), {
			isEscaped: true,
			[mark]: true,
		});
		const joined_rendered = /** @type {any} */ (
			await join_scope_class(Promise.resolve(rendered), 'a&b', 'text-both')
		);
		expect(String(joined_rendered)).toBe('<i title="a">b</i> a&b');
		expect(joined_rendered[mark]).toBe(true);

		expect(join_scope_class(Promise.resolve('css-2'), 'tsrx-a', 'text-both')).toBeInstanceOf(
			Promise,
		);
		expect(await join_scope_class(Promise.resolve('css-2'), 'tsrx-a', 'text-both')).toBe(
			'css-2 tsrx-a',
		);
		expect(await join_scope_class(Promise.resolve(undefined), 'tsrx-a', 'text-both')).toBe(
			'tsrx-a',
		);
	});

	it('joins a Hono 5 signal as a signal that follows it', () => {
		/** @type {Set<(value: unknown) => void>} */
		const listeners = new Set();
		let current = /** @type {unknown} */ ('a');
		const signal = {
			[Symbol.for('hono.signal')]: true,
			get value() {
				return current;
			},
			peek: () => current,
			/** @param {(value: unknown) => void} fn */
			subscribe(fn) {
				listeners.add(fn);
				fn(current);
				return () => listeners.delete(fn);
			},
		};
		const joined = /** @type {any} */ (join_scope_class(signal, 'tsrx-a'));
		expect(joined[Symbol.for('hono.signal')]).toBe(true);
		expect(joined.value).toBe('a tsrx-a');

		/** @type {unknown[]} */
		const seen = [];
		const stop = joined.subscribe((/** @type {unknown} */ value) => seen.push(value));
		for (const value of ['b', null, true]) {
			current = value;
			for (const listener of listeners) listener(value);
		}
		expect(seen).toEqual(['a tsrx-a', 'b tsrx-a', 'tsrx-a', 'tsrx-a']);
		expect(joined.peek()).toBe('tsrx-a');
		stop();
		expect(listeners.size).toBe(0);

		const server = /** @type {any} */ (join_scope_class(signal, 'tsrx-a', 'text-both'));
		expect(server.value).toBe('true tsrx-a');
		expect(join_scope_class(signal, 'tsrx-a')).toBe(joined);
		expect(join_scope_class(signal, 'tsrx-b')).not.toBe(joined);
	});

	it('joins any other thenable class as text, through its own toString', () => {
		// Like Hono DOM's `css` promise, whose toString inserts its rule.
		const css_promise = Object.assign(Promise.resolve('ignored'), { toString: () => 'css-1' });
		expect(join_scope_class(css_promise, 'tsrx-a')).toBe('css-1 tsrx-a');
		expect(join_scope_class(css_promise, 'tsrx-a', 'text-true')).toBe('css-1 tsrx-a');
		// Hono's server prints a thenable that is not a Promise as text.
		const thenable = { then: () => {}, toString: () => 'css-2' };
		expect(join_scope_class(thenable, 'tsrx-a', 'text-both')).toBe('css-2 tsrx-a');
	});

	it('joins a boolean class as text where the runtime renders it', () => {
		expect(join_scope_class(true, 'tsrx-a', 'text-true')).toBe('true tsrx-a');
		expect(join_scope_class(false, 'tsrx-a', 'text-true')).toBe('tsrx-a');
		expect(join_scope_class(true, 'tsrx-a', 'text-both')).toBe('true tsrx-a');
		expect(join_scope_class(false, 'tsrx-a', 'text-both')).toBe('false tsrx-a');
		expect(join_scope_class(null, 'tsrx-a', 'text-both')).toBe('tsrx-a');
	});

	it('joins an object or a list class as a list and leaves out other values', () => {
		const object = { active: true };
		const list = ['a', false];
		expect(join_scope_class(object, 'tsrx-a', 'list')).toEqual([object, 'tsrx-a']);
		expect(join_scope_class(list, 'tsrx-a', 'list')).toEqual([list, 'tsrx-a']);
		expect(join_scope_class('x', 'tsrx-a', 'list')).toBe('x tsrx-a');
		for (const value of [undefined, null, false, true, '', 0, 1, () => 'x']) {
			expect(join_scope_class(value, 'tsrx-a', 'list')).toBe('tsrx-a');
		}
	});
});

describe('merge_spread_class', () => {
	it('returns a bag without a class, or no bag, as it is', () => {
		const bag = { id: 'a', class: 'ignored by React' };

		expect(merge_spread_class(bag, 'tsrx-a', 'className')).toBe(bag);
		for (const falsy of /** @type {const} */ ([null, undefined, false, 0, ''])) {
			expect(merge_spread_class(falsy, 'tsrx-a', 'className')).toBe(falsy);
		}
	});

	it("joins the bag's class with the scope classes without writing to the bag", () => {
		const bag = Object.freeze({ className: 'x', id: 'a' });
		const merged = merge_spread_class(bag, 'tsrx-a tsrx-b', 'className');

		expect({ ...merged }).toEqual({ id: 'a', className: 'x tsrx-a tsrx-b' });
		expect(bag).toEqual({ className: 'x', id: 'a' });
	});

	for (const empty of [undefined, null, false, '']) {
		it(`keeps only the scope classes for a ${JSON.stringify(empty) ?? 'undefined'} class`, () => {
			expect({ ...merge_spread_class({ class: empty }, 'tsrx-a', 'class') }).toEqual({
				class: 'tsrx-a',
			});
		});
	}

	it('moves the class of the other prop a target reads to the key', () => {
		expect({
			...merge_spread_class({ className: 'x', id: 'a' }, 'tsrx-a', 'class', 'className'),
		}).toEqual({
			id: 'a',
			class: 'x tsrx-a',
		});
		// Of both, the later prop wins, as it would in plain JSX.
		expect({
			...merge_spread_class({ class: 'x', className: 'y' }, 'tsrx-a', 'class', 'className'),
		}).toEqual({
			class: 'y tsrx-a',
		});
	});

	for (const bag of [
		{ class: 'x', className: undefined },
		{ className: 'x', class: undefined },
		{ className: null, class: 'x' },
	]) {
		it(`reads the class prop with a value from ${Object.keys(bag).join(' then ')}`, () => {
			expect({ ...merge_spread_class(bag, 'tsrx-a', 'class', 'className') }).toEqual({
				class: 'x tsrx-a',
			});
		});
	}

	it('leaves out both class props for a spread written before the class attribute', () => {
		const bag = { className: 'x', class: 'y', id: 'a' };

		const plain = { id: 'a' };

		expect({ ...merge_spread_class(bag, null, 'class', 'className') }).toEqual({ id: 'a' });
		expect(merge_spread_class(plain, null, 'class', 'className')).toBe(plain);
	});

	it('joins a class of another type as text, as the class attribute does', () => {
		const css = { toString: () => 'css-class' };

		expect(merge_spread_class({ className: ['a', 'b'] }, 'tsrx-a', 'className').className).toBe(
			'a,b tsrx-a',
		);
		expect(merge_spread_class({ class: css }, 'tsrx-a', 'class', 'className').class).toBe(
			'css-class tsrx-a',
		);
	});

	it("joins a promise class as text, or once it settles on Hono's server", async () => {
		const promise = Object.assign(Promise.resolve('css-class'), { toString: () => 'css-text' });

		expect(merge_spread_class({ class: promise }, 'tsrx-a', 'class', 'className').class).toBe(
			'css-text tsrx-a',
		);
		expect(
			await merge_spread_class({ class: promise }, 'tsrx-a', 'class', 'className', 'text-both')
				.class,
		).toBe('css-class tsrx-a');
	});

	it('joins a boolean class as the target renders it', () => {
		/** @param {unknown} value @param {any} [kind] */
		const joined = (value, kind) =>
			merge_spread_class({ class: value }, 'tsrx-a', 'class', undefined, kind).class;

		expect(joined(true)).toBe('tsrx-a');
		expect(joined(false)).toBe('tsrx-a');
		expect(joined(true, 'text-true')).toBe('true tsrx-a');
		expect(joined(false, 'text-true')).toBe('tsrx-a');
		expect(joined(false, 'text-both')).toBe('false tsrx-a');
	});

	it('keeps a class object or list as a list for a target whose class takes one', () => {
		const object = { active: true };
		const list = ['a', { b: true }];

		expect(
			merge_spread_class({ class: object }, 'tsrx-a', 'class', undefined, 'list').class,
		).toEqual([object, 'tsrx-a']);
		expect(merge_spread_class({ class: list }, 'tsrx-a', 'class', undefined, 'list').class).toEqual(
			[list, 'tsrx-a'],
		);
		expect(merge_spread_class({ class: 'x' }, 'tsrx-a', 'class', undefined, 'list').class).toBe(
			'x tsrx-a',
		);
		// Solid renders no class for these, so only the scope classes apply.
		for (const value of [0, 1, true, () => 'x']) {
			expect(merge_spread_class({ class: value }, 'tsrx-a', 'class', undefined, 'list').class).toBe(
				'tsrx-a',
			);
		}
	});

	it('reads each prop from the bag only when the copy is read', () => {
		/** @type {string[]} */
		const reads = [];
		let current = 'one';
		const bag = {
			get class() {
				reads.push('class');
				return current;
			},
			get children() {
				reads.push('children');
				return 'child';
			},
		};

		const merged = merge_spread_class(bag, 'tsrx-a', 'class');
		expect(reads).toEqual([]);

		expect(merged.class).toBe('one tsrx-a');
		current = 'two';
		expect(merged.class).toBe('two tsrx-a');
		expect(merged.children).toBe('child');
		expect(reads).toEqual(['class', 'class', 'children']);
	});
});
