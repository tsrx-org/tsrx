/** @import { CompileError } from '../../types/index' */
import { describe, expect, it } from 'vitest';
import { lowerComponents, parseModule } from '../../src/index.js';
import { COMPONENT_RULE_CASES } from '../shared/component-types.js';

describe('component rules', () => {
	it.each(COMPONENT_RULE_CASES)('%s', (_, source, expected) => {
		for (const typeOnly of [true, false]) {
			/** @type {CompileError[]} */
			const errors = [];
			lowerComponents(parseModule(source, 'App.tsrx'), 'App.tsrx', { typeOnly, errors });
			expect(errors.map(({ code, pos, end }) => [code, source.slice(pos, end)])).toEqual(
				expected ? [expected] : [],
			);
		}
	});

	it('throws in a build', () => {
		const ast = parseModule('component A() { return <p>{this}</p>; }', 'App.tsrx');
		expect(() => lowerComponents(ast, 'App.tsrx')).toThrow("A component has no 'this'.");
	});
});
