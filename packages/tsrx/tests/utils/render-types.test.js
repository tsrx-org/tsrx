/** @import * as AST from 'estree' */
import { describe, expect, it } from 'vitest';
import { parseModule } from '../../src/index.js';

/**
 * The text of every `renders` type in `source`, in source order.
 * @param {string} source
 * @param {string} [filename]
 * @returns {string[]}
 */
function render_types(source, filename = 'App.tsrx') {
	const ast = /** @type {AST.Program} */ (parseModule(source, filename));
	/** @type {string[]} */
	const found = [];
	/** @param {any} node */
	const visit = (node) => {
		if (node === null || typeof node !== 'object') return;
		if (Array.isArray(node)) return node.forEach(visit);
		if (node.type === 'TSTypeOperator' && node.operator === 'renders') {
			found.push(source.slice(node.start, node.end));
		}
		for (const key in node) {
			if (key !== 'metadata' && key !== 'loc') visit(node[key]);
		}
	};
	visit(ast.body);
	return found;
}

describe('renders types', () => {
	it.each([
		['a return type', 'function F(): renders Header @{ <Header /> }', ['renders Header']],
		['an arrow return type', 'const F = (): renders Header => <Header />;', ['renders Header']],
		['a property', 'type P = { header: renders Header; n: number };', ['renders Header']],
		['a member name', 'type P = { header: renders ui.Header };', ['renders ui.Header']],
		['a union of components', 'type T = renders (A | B);', ['renders (A | B)']],
		['a `(` straight after it', 'type T = renders(A | B);', ['renders(A | B)']],
		// Like `keyof`, it binds tighter than `|`.
		['one side of a union', 'type T = renders A | null;', ['renders A']],
		['a type argument', 'type T = Array<renders A>;', ['renders A']],
	])('parses %s', (_name, source, expected) => {
		expect(render_types(source)).toEqual(expected);
	});

	it.each([
		['a type named renders', 'type T = renders;'],
		['an array of it', 'type T = renders[];'],
		['a union that starts with it', 'type T = renders | null;'],
		['its type arguments', 'type T = renders<string>;'],
		['a member of it', 'type T = renders.Header;'],
		['a property of that name', 'type P = { renders: Header };'],
		['a value of that name', 'const renders = 1; renders + 1;'],
		['a conditional type on it', 'type T = renders extends string ? 1 : 2;'],
	])('keeps the meaning of %s', (_name, source) => {
		expect(render_types(source)).toEqual([]);
	});

	it('needs its operand on the same line', () => {
		// As in TypeScript, the line break ends the type alias.
		expect(render_types('type T = renders\nHeader;')).toEqual([]);
	});

	it('is a name in a `.ts` module', () => {
		expect(() => parseModule('type T = renders Header;', 'App.ts')).toThrow();
		expect(render_types('type T = renders;', 'App.ts')).toEqual([]);
	});
});
