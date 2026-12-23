// `component` declarations and `renders` types (#1648). Prettier prints Flow's,
// which have the same nodes, so its `flow` parser gives the expected layout.
// Runs with the workspace Prettier and with 3.6.0.
import * as prettier from 'prettier';
import { describe, expect, test } from 'vitest';
import plugin from '../src/index.js';

/**
 * @param {string} code
 * @param {prettier.Options} [options]
 */
async function format(code, options = {}) {
	return prettier.format(code, { parser: 'tsrx', plugins: [plugin], ...options });
}

/**
 * Formatting `input` gives `expected`, and formatting that again changes nothing.
 * @param {string} input
 * @param {string} expected
 */
async function expectFormat(input, expected) {
	const output = await format(input);
	expect(output).toBe(expected);
	expect(await format(output)).toBe(expected);
}

describe('components', () => {
	test.each([
		'component  A ( ) { }',
		'component A(a:string,b?:number,c:number=1){return null}',
		"component A('data-x' as d: string, class as e: string, range as {min,max}: R, ...rest: P) {}",
		'component A(...{ a, b }: P) {}',
		'component A<T>(a: T) renders T { return null }',
		'export component A() renders? B {}',
		'export default component A() renders* (B | C) { return null }',
		'component LongName(first: string, second: number, third: boolean) renders Another { return null }',
		'component LongName(first: string, second: number) renders (Header | Footer | Sidebar | Toolbar | Menu) {}',
		'component A(/* none */) {}',
		'component A(a: string, // one\n b: string /* two */) /* three */ renders /* four */ B /* five */ {}',
		'component A(\n// first\na: string,\n// last\n) {}',
		'component A() renders // why\nB {}',
		'// prettier-ignore\ncomponent   A( a:string )   { }',
	])('%s prints as in Flow', async (input) => {
		for (const printWidth of [30, 80, 120]) {
			const expected = await prettier.format(input, { parser: 'flow', printWidth });
			expect(await format(input, { printWidth })).toBe(expected);
			expect(await format(expected, { printWidth })).toBe(expected);
		}
	});

	test('a `@{ … }` body', async () => {
		await expectFormat(
			`export component Card(title:string,children?:renders* Item) renders Panel @{ const id=title
<Panel {id}>{children}</Panel> }
function f() { component Inner() @{ <a /> } return Inner }`,
			`export component Card(title: string, children?: renders* Item) renders Panel @{
  const id = title;
  <Panel {id}>{children}</Panel>
}
function f() {
  component Inner() @{
    <a />
  }
  return Inner;
}
`,
		);
	});

	test('`component` and `renders` as names', async () => {
		const source = `const component = 1;
component(renders ? a : b);
type T = renders | null;
`;
		await expectFormat(source, source);
	});

	test('a selection in a component', async () => {
		const source = 'const   a = 1;\ncomponent   A( a:string )   renders   B  @{ <B {a}   /> }\n';
		const rangeStart = source.indexOf('component');
		expect(await format(source, { rangeStart, rangeEnd: source.indexOf('/>') })).toBe(
			'const   a = 1;\ncomponent A(a: string) renders B @{\n  <B {a} />\n}\n',
		);
	});
});

describe('render types', () => {
	test.each([
		'type T = renders   A;',
		"type T = renders? 'svg';",
		'type T = renders* ( A|B );',
		'type T = renders (ui.A);',
		'type T = (renders A)[];',
		'type T = renders A | null;',
		'type T = Array<renders? A>;',
		'type T = renders (Header | Footer | Sidebar | Toolbar | Menu | Breadcrumbs | Pagination);',
	])('%s prints as in Flow', async (input) => {
		const expected = await prettier.format(input, { parser: 'flow' });
		await expectFormat(input, expected);
	});

	// Without the parentheses, the `?` is the condition's.
	test('`renders?` keeps its parentheses after `extends`', async () => {
		for (const source of [
			'type T = A extends (renders? B) ? 1 : 2;\n',
			'type T = A extends (renders? B) | C ? 1 : 2;\n',
			'type T = A extends [infer U extends (renders? B)] ? U : 2;\n',
			'type T = A extends { b: renders? B } ? 1 : 2;\n',
			'type T = A extends renders* B ? renders? C : 2;\n',
			'type T<U extends renders? B> = U;\n',
		]) {
			await expectFormat(source, source);
		}
	});

	// Without the parentheses, `renders` is a type's name and what follows is
	// other code.
	test('a comment before what `renders` takes stays in the parentheses', async () => {
		await expectFormat(
			`type T = renders (// why
A);
component P(a: renders? (/* why */
ui.A)) {}`,
			`type T = renders (
  // why
  A
);
component P(
  a: renders? (
    /* why */
    ui.A
  ),
) {}
`,
		);
		// Prettier 3.6.0 prints the union's own parentheses too.
		const union = await format('type T = renders (// why\nA | B);');
		expect(union).toMatch(/^type T = renders \(\n {2}\/\/ why\n {2}(A \| B|\(A \| B\))\n\);\n$/u);
		expect(await format(union)).toBe(union);
	});
});
