/** @import * as AST from 'estree' */
/** @import { CompileError } from '../../types/index' */
import { describe, expect, it } from 'vitest';
import { analyzeTsrx, parseModule } from '../../src/index.js';

/**
 * @param {string} source
 * @param {string} [filename]
 */
function parse(source, filename = 'App.tsrx') {
	return /** @type {AST.Program} */ (parseModule(source, filename));
}

/**
 * The first statement's `component`, or the one it exports.
 * @param {string} source
 * @returns {AST.ComponentDeclaration}
 */
function component(source) {
	const statement = /** @type {any} */ (parse(source).body[0]);
	const node = statement.type.startsWith('Export') ? statement.declaration : statement;
	expect(node.type).toBe('ComponentDeclaration');
	return node;
}

/**
 * Every node of `type` in `source`, in source order.
 * @param {string} source
 * @param {string} type
 * @param {string} [filename]
 * @returns {any[]}
 */
function nodes(source, type, filename) {
	/** @type {any[]} */
	const found = [];
	/** @param {any} node */
	const visit = (node) => {
		if (node === null || typeof node !== 'object') return;
		if (Array.isArray(node)) return node.forEach(visit);
		if (node.type === type) found.push(node);
		for (const key in node) {
			if (key !== 'metadata' && key !== 'loc') visit(node[key]);
		}
	};
	visit(parse(source, filename).body);
	return found;
}

/**
 * The operator and text of each render type in `source`.
 * @param {string} source
 * @param {string} [filename]
 */
function render_types(source, filename) {
	return nodes(source, 'TSTypeOperator', filename)
		.filter((node) => node.operator.startsWith('renders'))
		.map((node) => [node.operator, source.slice(node.start, node.end)]);
}

/**
 * The code and position of the error a strict parse throws.
 * @param {string} source
 */
function thrown(source) {
	try {
		parse(source);
	} catch (error) {
		const { code, pos } = /** @type {CompileError} */ (error);
		return [code, source.slice(pos)];
	}
	return null;
}

describe('component declarations', () => {
	it('reads each kind of parameter as a prop', () => {
		const source = `component Field(
	label: string,
	hint?: string,
	size: 'm' | 'l' = 'm',
	'aria-label' as ariaLabel?: string,
	class as className: string = '',
	range as { min, max }: Range,
	...rest: InputProps
) { return null; }`;
		const { id, typeParameters, params, rendersType, body } = component(source);
		const text = (/** @type {any} */ node) => source.slice(node.start, node.end);
		expect([id.name, typeParameters, rendersType, body.type]).toEqual([
			'Field',
			null,
			null,
			'BlockStatement',
		]);
		expect(
			params.map((param) =>
				param.type === 'RestElement'
					? [param.type, text(param)]
					: [text(param.name), param.local.type, text(param.local), param.shorthand],
			),
		).toEqual([
			['label', 'Identifier', 'label: string', true],
			['hint', 'Identifier', 'hint?: string', true],
			['size', 'AssignmentPattern', "size: 'm' | 'l' = 'm'", true],
			["'aria-label'", 'Identifier', 'ariaLabel?: string', false],
			['class', 'AssignmentPattern', "className: string = ''", false],
			['range', 'ObjectPattern', '{ min, max }: Range', false],
			['RestElement', '...rest: InputProps'],
		]);
		expect(params.map(text)[3]).toBe("'aria-label' as ariaLabel?: string");
	});

	it.each([
		['a `@{ … }` body', 'component A() @{ <a /> }', 'JSXCodeBlock'],
		['a `{ … }` body', 'component A() { return <a />; }', 'BlockStatement'],
		['a clause before `{`', 'component A() renders B { <a />; return null; }', 'BlockStatement'],
		['a clause before `@{`', 'component A() renders B @{ <a /> }', 'JSXCodeBlock'],
		['an export', 'export component A() @{ <a /> }', 'JSXCodeBlock'],
		['a default export', 'export default component A() @{ <a /> }', 'JSXCodeBlock'],
		[
			'type parameters',
			'component A<const T extends B,>(a: T[],) { return null; }',
			'BlockStatement',
		],
	])('parses %s', (_name, source, body) => {
		expect(component(source).body.type).toBe(body);
	});

	it('parses where a statement can be', () => {
		for (const source of [
			'function f() { component A() @{ <a /> } return A; }',
			'function F() @{ component A() @{ <a /> } <A /> }',
			'namespace N { export component A() @{ <a /> } }',
			'const f = async <T,>(x: T) => { component A(b: T) @{ <a /> } return A; };',
		]) {
			expect(nodes(source, 'ComponentDeclaration'), source).toHaveLength(1);
		}
	});

	it('declares its name and its parameters', () => {
		expect(() => parse('component A() @{ <a /> } export { A };')).not.toThrow();
		expect(thrown('component A() {} component A() {}')?.[0]).toBe('TS2300');
		expect(thrown('const A = 1; component A() {}')?.[0]).toBe('TS2300');
		expect(thrown('component A(b: string) { let b = 1; }')?.[0]).toBe('TS2300');
		expect(thrown('component A(b: string, c as b: string) {}')?.[0]).toBe('TS2300');
	});

	it('keeps comments', () => {
		const comments = /** @type {any[]} */ ([]);
		const source = 'component /*1*/ A /*2*/ ( /*3*/ a /*4*/ as /*5*/ b /*6*/ : T /*7*/ ) /*8*/ {}';
		parseModule(source, 'App.tsrx', { collect: true, comments });
		expect(comments.map((comment) => comment.value)).toEqual([...'12345678']);
	});

	it.each([
		['a call', 'component(x);'],
		['a call with type arguments', 'component<T>(x);'],
		['a variable', 'const component = 1; component = 2;'],
		['a name at the end of a line', 'component\nFoo(a);'],
		['an operand of `as`', 'component as Foo; component satisfies Foo;'],
		['an operand of `in`', 'component in x; component instanceof X;'],
		['a label', 'component: for (;;) {}'],
		['a member tag', '<component.Foo />;'],
		['a default export', 'export default component;'],
		['a default export of a call', 'export default component(x);'],
		['text', 'function F() @{ <p>component Foo(a: string)</p> }'],
	])('keeps `component` a name in %s', (_name, source) => {
		expect(nodes(source, 'ComponentDeclaration')).toEqual([]);
	});

	it.each(['App.ts', 'App.tsx', 'App.js', 'App.jsx', 'App.mts'])('is not syntax in %s', (file) => {
		expect(() => parse('component Foo() { return null; }', file)).toThrow();
		expect(() => parse('component(x);', file)).not.toThrow();
	});

	it.each([
		['TSRX4004', 'component foo() {}', 'foo() {}'],
		['TSRX4004', 'async component Foo() {}', 'async component Foo() {}'],
		['TSRX4004', 'export declare component Foo() {}', 'declare component Foo() {}'],
		['TSRX4004', 'export default async component Foo() {}', 'async component Foo() {}'],
		['TSRX4004', 'component Foo(): Node {}', ': Node {}'],
		['TSRX4004', 'component Foo(): Node renders A {}', ': Node renders A {}'],
		['TSRX4005', 'component Foo({ a }: Props) {}', '{ a }: Props) {}'],
		['TSRX4005', "component Foo('a-b': string) {}", "'a-b': string) {}"],
		['TSRX4005', 'component Foo(class: string) {}', 'class: string) {}'],
		['TSRX4005', 'component Foo(a) {}', 'a) {}'],
		['TSRX4005', 'component Foo(a = 1) {}', 'a = 1) {}'],
		['TSRX4005', 'component Foo(...rest) {}', '...rest) {}'],
		['TSRX4005', 'component Foo(a: T, a as b: T) {}', 'a as b: T) {}'],
		['TSRX4005', "component Foo(a: T, 'a' as b: T) {}", "'a' as b: T) {}"],
		['TSRX4006', 'component Foo() renders {}', 'renders {}'],
		['TSRX4006', 'component Foo() renders A | B {}', '| B {}'],
		['TS1014', 'component Foo(...rest: P, a: T) {}', '...rest: P, a: T) {}'],
		['TS2463', 'component Foo(a as { b }?: T) {}', '{ b }?: T) {}'],
		['TS1012', 'component Foo();', ';'],
		// The clause takes no `:`, as in Flow.
		['TS1012', 'component Foo() renders A: B {}', ': B {}'],
		['TS1012', 'component Foo() renders A: B @{ <a /> }', ': B @{ <a /> }'],
		['TS1012', 'component Foo() renders? A: B {}', ': B {}'],
		['TS1012', 'component Foo() renders* (A | C): B @{ <a /> }', ': B @{ <a /> }'],
		['TS1012', "component Foo() renders 'svg': x is B {}", ': x is B {}'],
	])('reports %s for `%s`', (code, source, at) => {
		expect(thrown(source)).toEqual([code, at]);
	});

	it('reads on after a mistake when collecting', () => {
		const errors = /** @type {CompileError[]} */ ([]);
		const source = "component foo(a, 'x' as b: T, x as c: T) renders null {} const after = 1;";
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
		expect(ast.body).toHaveLength(2);
		expect(errors.map((error) => [error.code, source.slice(error.pos, error.end)])).toEqual([
			['TSRX4004', 'foo'],
			['TSRX4005', 'a'],
			['TSRX4005', 'x'],
			['TSRX4006', 'null'],
		]);
	});

	it.each([
		['component Foo(...{ a }: T = 1) {}', [['TS1048', '{']]],
		['component Foo(...a: T = 1) {}', [['TS1048', 'a']]],
		['component Foo(...a?: T) {}', [['TS1047', '?']]],
		[
			'component Foo(...{ a } = 1) {}',
			[
				['TS1048', '{'],
				['TSRX4005', '...{ a } = 1'],
			],
		],
	])('reports only the mistakes in the rest parameter of `%s`', (source, expected) => {
		const errors = /** @type {CompileError[]} */ ([]);
		parseModule(source, 'App.tsrx', { collect: true, errors });
		expect(errors.map((error) => [error.code, source.slice(error.pos, error.end)])).toEqual(
			expected,
		);
	});
});

describe('renders types', () => {
	it.each([
		['a component', 'type T = renders A;', [['renders', 'renders A']]],
		['a member name', 'type T = renders ui.Header;', [['renders', 'renders ui.Header']]],
		['none or one', 'type T = renders? A;', [['renders?', 'renders? A']]],
		['any number', 'type T = renders* A;', [['renders*', 'renders* A']]],
		['a union', 'type T = renders (A | B);', [['renders', 'renders (A | B)']]],
		['a `(` straight after it', 'type T = renders*(A | B);', [['renders*', 'renders*(A | B)']]],
		['an `<svg>`', "type T = renders 'svg';", [['renders', "renders 'svg'"]]],
		// Like `keyof`, it binds tighter than `|`.
		['one side of a union', 'type T = renders A | B;', [['renders', 'renders A']]],
		['a type argument', 'type T = Array<renders? A>;', [['renders?', 'renders? A']]],
		['a parenthesized type', 'type T = (renders? A)[];', [['renders?', 'renders? A']]],
		['a condition', 'type T = X extends (renders? A) ? 1 : 2;', [['renders?', 'renders? A']]],
		['a property', 'type P = { a?: renders* A; b: 1 };', [['renders*', 'renders* A']]],
		['a clause', 'component A() renders? B @{ <a /> }', [['renders?', 'renders? B']]],
		[
			'a clause over lines',
			'component A()\n\trenders\n\tB\n@{ <a /> }',
			[['renders', 'renders\n\tB']],
		],
		['a prop', 'component A(b: renders B) @{ <a /> }', [['renders', 'renders B']]],
		['a clause of `T`', 'component A<T>(b: T) renders T @{ <a /> }', [['renders', 'renders T']]],
	])('parses %s', (_name, source, expected) => {
		expect(render_types(source)).toEqual(expected);
	});

	it("is the component's `rendersType` as a clause", () => {
		const { rendersType } = component('component A() renders* (B | C) @{ <a /> }');
		expect(rendersType).toMatchObject({
			type: 'TSTypeOperator',
			operator: 'renders*',
			typeAnnotation: { type: 'TSParenthesizedType' },
		});
	});

	it.each([
		['a type', 'type T = renders; type U = renders[]; type V = renders | null;'],
		['its type arguments', 'type T = renders<string>;'],
		['a member of it', 'type T = renders.Header;'],
		['a tuple element', 'type T = [renders?]; type U = [renders?: string];'],
		['a parameter', 'type F = (renders: number) => number; type G = (renders?: number) => 1;'],
		['a function', 'const a = renders => 1; const b = (renders): number => 1;'],
		['a property', 'type P = { renders: Header; renders?: number };'],
		['a condition', 'type T = renders extends string ? 1 : 2;'],
		['what a condition tests for', 'type T = X extends renders ? A : B;'],
		['what a condition tests for, before `?`', 'type T = X extends renders? A : B;'],
		['a type predicate', 'function f(renders: unknown): renders is string { return true; }'],
		['a cast before `?`', 'const y = x as renders ? 1 : 2;'],
		['a type before a line break', 'let x: renders\nFoo();'],
	])('keeps `renders` a name in %s', (_name, source) => {
		expect(render_types(source)).toEqual([]);
	});

	it.each([
		['an element', "renders 'div'"],
		['nothing', 'renders null'],
		['a union with nothing', 'renders (A | null)'],
		['an array', 'renders A[]'],
		['a type with arguments', 'renders A<string>'],
		['another render type', 'renders renders A'],
		['a type query', 'renders typeof A'],
	])('reports %s after it', (_name, type) => {
		expect(thrown(`type T = ${type};`)?.[0]).toBe('TSRX4006');
	});

	it('is not syntax in a `.ts` module', () => {
		expect(() => parse('type T = renders Header;', 'App.ts')).toThrow();
		expect(render_types('type T = renders;', 'App.ts')).toEqual([]);
	});
});

describe('compiling a component', () => {
	it.each([
		['component A() @{ <a /> }', 'TSRX4007'],
		['type T = renders A;', 'TSRX4007'],
		// The mistake the parser recorded comes first.
		['component a() @{ <a /> }', 'TSRX4004'],
	])('is reported by a target that does not lower it: `%s`', (source, code) => {
		const errors = /** @type {CompileError[]} */ ([]);
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
		let error;
		try {
			analyzeTsrx(ast, 'App.tsrx', { collect: true, errors });
		} catch (thrown) {
			error = thrown;
		}
		expect(error).toMatchObject({ code });
	});
});
