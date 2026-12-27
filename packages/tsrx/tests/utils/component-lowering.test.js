/** @import * as AST from 'estree' */
/** @import { CompileError, LivePropsPlatform } from '../../types/index' */
import { print } from 'esrap';
import tsx from 'esrap/languages/tsx';
import { describe, expect, it } from 'vitest';
import { analyzeTsrx, lowerComponents, parseModule } from '../../src/index.js';
import * as b from '../../src/utils/builders.js';

/**
 * A target whose compiler keeps no prop of the pattern live, so the body reads
 * each one from what the pattern binds it to.
 *
 * @type {LivePropsPlatform}
 */
const LIVE_PROPS = {
	derive: { name: 'derive', source: 'target', read: (derived) => b.call(derived) },
	pattern: {
		key: ({ key }) => (key.type === 'Literal' ? b.id('quoted') : key),
		keeps: () => false,
	},
};

/**
 * Checks that nothing writes to an AST: each object in it has the same fields
 * and values after `run`. (zimmerframe copies property descriptors, so its
 * copies of a frozen node would be read-only too.)
 *
 * @param {AST.Program} ast
 * @param {() => void} run
 */
function expect_unchanged(ast, run) {
	/** @type {Map<object, Array<[string, unknown]>>} */
	const before = new Map();
	/** @param {unknown} value */
	const record = (value) => {
		if (typeof value !== 'object' || value === null || before.has(value)) return;
		before.set(value, Object.entries(value));
		Object.values(value).forEach(record);
	};
	record(ast);
	run();
	const changed = [...before].filter(([node, fields]) => {
		const now = Object.entries(node);
		return (
			now.length !== fields.length ||
			now.some(([key, value], index) => key !== fields[index][0] || value !== fields[index][1])
		);
	});
	expect(changed.map(([node]) => /** @type {AST.Node} */ (node).type)).toEqual([]);
}

/**
 * @param {string} source
 * @param {Parameters<typeof lowerComponents>[2]} [options]
 */
function lower(source, options) {
	const ast = parseModule(source, 'App.tsrx');
	const lowered = lowerComponents(ast, 'App.tsrx', options);
	return print(/** @type {any} */ (lowered), tsx()).code.replace(/\s+/g, ' ');
}

const EVERY_FORM = `component A<T>(
	title: string,
	'aria-label' as label?: string,
	size: string = 'm',
	items: T[] = [],
	user as { name, tags: [first] }: User,
	Icon: Component,
	...rest: Rest
) {
	const show = (title: string) => ({ title, size });
	function create() {
		component B(size: string, ...{ id }: Rest) { return <i id={id}>{size}{title}</i>; }
		return B;
	}
	return <Icon {...rest} {title}>{show(label)}{create}{items.length}{name}{first}</Icon>;
}`;

describe('lowerComponents', () => {
	it.each([
		['for a target that destructures props', {}],
		['for type-only output', { typeOnly: true }],
		['for a target that keeps destructured props live', { liveProps: LIVE_PROPS }],
	])('does not change the parsed AST %s', (_, options) => {
		const ast = parseModule(EVERY_FORM, 'App.tsrx');
		expect_unchanged(ast, () => {
			expect(lowerComponents(ast, 'App.tsrx', options)).not.toBe(ast);
		});
	});

	it('returns a module without components as it is', () => {
		const ast = parseModule('function A({ title }) @{ <b>{title}</b> }', 'App.tsrx');
		expect(lowerComponents(ast, 'App.tsrx')).toBe(ast);
		expect(lowerComponents(ast, 'App.tsrx', { liveProps: LIVE_PROPS })).toBe(ast);
	});

	it('keeps the authored component on the function it makes, at the same place', () => {
		const source = 'export component A(title: string) @{ <b>{title}</b> }';
		const ast = parseModule(source, 'App.tsrx');
		const [authored] = /** @type {any[]} */ (ast.body);
		const [statement] = /** @type {any[]} */ (lowerComponents(ast).body);
		expect(statement.declaration).toMatchObject({
			type: 'FunctionDeclaration',
			start: source.indexOf('component'),
			end: source.length,
		});
		expect(statement.declaration.metadata.component).toBe(authored.declaration);
	});

	it.each([
		['A | B', '(A | B)'],
		['() => void', '(() => void)'],
		['A extends B ? C : D', '(A extends B ? C : D)'],
		['A & B', 'A & B'],
	])('adds the props to a rest of type `%s`', (rest, printed) => {
		expect(lower(`component A(title: string, ...rest: ${rest}) { return title; }`)).toContain(
			`{ title: string } & ${printed} )`.replace(' )', ''),
		);
	});

	it('gives the props and the helpers names that the module does not use', () => {
		const code = lower(
			'const __x = 1; const __derive = 2; component A(x: number[] = [__x, __derive]) { return x; }',
			{ liveProps: LIVE_PROPS },
		);
		expect(code).toContain("import { derive as __derive_1 } from 'target'");
		expect(code).toContain(
			'const x = __derive_1(() => __x_1 === undefined ? [__x, __derive] : __x_1); return x();',
		);
	});

	it('puts what it adds after the directives', () => {
		const code = lower("'use client'; component A(x: number[] = []) { 'use memo'; return x; }", {
			liveProps: LIVE_PROPS,
		});
		expect(code).toMatch(/^'use client'; import \{ derive/);
		expect(code).toMatch(/\{ 'use memo'; const x = __derive/);
	});

	it.each([
		['a parameter', '(title: string) => title', '(title: string) => title'],
		['a declaration', '() => { const title = 1; return title; }', 'const title = 1; return title;'],
		['a member', 'other.title', 'other.title'],
		['a key', '({ title: 1 })', '{ title: 1 }'],
		['a shorthand property', '({ title })', '{ title: __title }'],
		['a loop', '() => { for (const title of title.a) title; }', 'const title of __title.a) title'],
		['a type', 'x as typeof title', 'x as typeof title'],
		['a cast', '(title as string)!', '(__title as string)!'],
	])('reads a prop only where the name is the prop: %s', (_, body, expected) => {
		expect(
			lower(`component A(title: string) { return ${body}; }`, { liveProps: LIVE_PROPS }),
		).toContain(expected);
	});

	it.each([
		['=', 'size = 2;'],
		['++', 'size++;'],
		['a pattern', '[size] = [2];'],
		['a cast', '(size as any) = 2;'],
		['a loop', 'for (size of [2]) {}'],
	])('reports an assignment to a prop: %s', (_, statement) => {
		const source = `component A(size: number) { ${statement} return size; }`;
		expect(() => lower(source, { liveProps: LIVE_PROPS })).toThrow(
			expect.objectContaining({ code: 'TSRX4005', pos: source.indexOf('size', 25) }),
		);
		// Output that keeps the props as written reports it too.
		const errors = /** @type {CompileError[]} */ ([]);
		const code = lower(source, { typeOnly: true, liveProps: LIVE_PROPS, errors });
		expect(errors).toMatchObject([{ code: 'TSRX4005', pos: source.indexOf('size', 25) }]);
		expect(code).toBe(lower(source, { errors }));
		expect(errors).toHaveLength(2);
	});

	it('keeps an assignment to a name of an inner scope', () => {
		const source = 'component A(size: number) { return (size: number) => { size = 2; }; }';
		expect(() => lower(source, { liveProps: LIVE_PROPS })).not.toThrow();
	});

	it.each([
		['...{ a }: { a: string } = 1', '{ a }: { a: string }'],
		['...rest: Rest = 1', 'rest: Rest'],
		[
			'b: number, ...{ a }: { a: string } = 1',
			"{ b, a }: { b: number } & __TsrxRestProps<{ a: string }, 'b'>",
		],
		['b: number, ...rest?: Rest = 1', "{ b, ...rest }: { b: number } & __TsrxRestProps<Rest, 'b'>"],
	])('leaves out the default of a rest parameter, an error already: `%s`', (params, printed) => {
		/** @type {CompileError[]} */
		const errors = [];
		const source = `component A(${params}) { return null; }`;
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
		const reported = errors.length;
		const lowered = lowerComponents(ast, 'App.tsrx', { typeOnly: true, errors });
		const { code } = print(/** @type {any} */ (lowered), tsx());
		expect(code.replace(/\s+/g, ' ').replace(/\( | (?=\))/g, (space) => space.trim())).toContain(
			`function A(${printed}) {`,
		);
		expect(errors).toHaveLength(reported);
	});

	it.each([
		['an alias', 'type P<B> = renders B;', '__RendersType<B>'],
		['an alias, with `renders?`', 'type P<B> = renders? B;', '__RendersTypeMaybe<B>'],
		['`infer`', 'type P<T> = T extends Array<infer B> ? renders B : 1;', '__RendersType<B>'],
		[
			'`infer` with a bound',
			'type P<T> = T extends [infer B extends C] ? [renders B] : 1;',
			'__RendersType<B>',
		],
		[
			'`infer`, of a union',
			'type P<T> = T extends [infer B] ? renders (B | T) : 1;',
			'__RendersType<B | T>',
		],
		[
			'`infer`, where it is false',
			'type P<T> = T extends [infer B] ? 1 : renders B;',
			'__Renders<typeof B>',
		],
		[
			'`infer`, in what is tested',
			'type P<T> = T extends [infer B, renders B] ? 1 : 2;',
			'__Renders<typeof B>',
		],
		[
			'`infer` of an outer condition',
			'type P<T> = T extends [infer B] ? T extends 1 ? 1 : renders B : 1;',
			'__RendersType<B>',
		],
		[
			'`infer` that a condition inside tests for',
			'type P<T> = T extends (T extends [infer B] ? 1 : 2) ? renders B : 1;',
			'__Renders<typeof B>',
		],
		[
			'`infer` that a condition inside tests',
			'type P<T> = T extends ([infer B] extends T ? 1 : 2) ? renders B : 1;',
			'__RendersType<B>',
		],
		['a mapped type', "type P = { [B in 'svg']: renders B };", '__RendersType<B>'],
		[
			'a type beside a mapped type',
			"type P = [{ [B in 'svg']: 1 }, renders B];",
			'__Renders<typeof B>',
		],
	])('names a type parameter as a type, and a component by its value: %s', (_, source, type) => {
		expect(/__Renders\w*<[^>]+>/.exec(lower(source, { typeOnly: true }))?.[0]).toBe(type);
	});

	it.each(['renders* T', 'renders (T | Foo)'])('checks no more of `%s`, an error', (type) => {
		/** @type {CompileError[]} */
		const errors = [];
		const code = lower(`type P<T> = ${type};`, { typeOnly: true, errors });
		expect(errors).toMatchObject([{ code: 'TSRX4006', pos: 12 }]);
		expect(code).toContain(' = any;');
		expect(lower(`type P<T> = ${type};`, { errors })).toContain(' = unknown;');
	});

	it('collects its errors', () => {
		const errors = /** @type {CompileError[]} */ ([]);
		lower('component A(...[a]: P) { return a; } component B(...[b]: P) { return b; }', { errors });
		expect(errors.map(({ code }) => code)).toEqual(['TSRX4005', 'TSRX4005']);
	});

	it.each([
		'component A() renders B @{ <B /> }',
		'component A(item: renders? B) @{ <i>{item}</i> }',
		'type T = renders* B; component A() @{ <i /> }',
	])('is what compiles a `renders` type: `%s`', (source) => {
		const ast = parseModule(source, 'App.tsrx');
		expect(() => analyzeTsrx(ast, 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TSRX4007' }),
		);
		expect(() => analyzeTsrx(lowerComponents(ast, 'App.tsrx'), 'App.tsrx')).not.toThrow();
	});
});
