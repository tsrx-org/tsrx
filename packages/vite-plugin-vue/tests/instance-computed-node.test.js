import { instance_computed } from '@tsrx/vue/instance-computed';
import { ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Here `vue` is its CommonJS build, which has no Vapor renderer and no
// instance setters, so `instance_computed` takes its fallback.

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('@tsrx/vue instance_computed without Vapor', () => {
	it('is a plain computed, also with no `process` global', () => {
		const n = ref(1);
		vi.stubGlobal('process', undefined);
		/** @type {import('vue').ComputedRef<number | { error: unknown, index: number }>} */
		let picked;
		try {
			// Where nothing replaced `process.env.NODE_ENV` and there's no
			// `process`, as in a raw browser import map.
			picked = instance_computed(() => (n.value === 1 ? 0 : 1));
		} finally {
			vi.unstubAllGlobals();
		}
		expect(picked.value).toBe(0);
		n.value = 2;
		expect(picked.value).toBe(1);
	});
});
