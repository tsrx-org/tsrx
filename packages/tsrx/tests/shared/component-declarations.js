/** @import { ComponentDeclarationHarness } from '../../types/index' */

import { decode } from '@jridgewell/sourcemap-codec';
import { SourceMap } from '@volar/source-map';
import { describe, expect, it } from 'vitest';
import { build_line_offsets } from '../../src/source-map-utils.js';
import { rename_in_source, type_diagnostics } from './source-mappings.js';

/**
 * Each parameter form a `component` has, as `[title, component, function]`: the
 * component compiles to what the function does. A target whose components run
 * once passes the functions it expects instead, by title.
 *
 * @type {Array<[title: string, component: string, written: string]>}
 */
const FORMS = [
	['no parameters', 'component A() { return <b />; }', 'function A() { return <b />; }'],
	[
		'plain and optional parameters',
		'component A(title: string, count?: number) { return <b title={title}>{count}</b>; }',
		'function A({ title, count }: { title: string; count?: number }) { return <b title={title}>{count}</b>; }',
	],
	[
		'a default',
		"component A(size: string = 'm') { return <b title={size} />; }",
		"function A({ size = 'm' }: { size?: string }) { return <b title={size} />; }",
	],
	[
		'a default that is not a literal',
		'component A(tags: string[] = []) { return <b>{tags.length}</b>; }',
		'function A({ tags = [] }: { tags?: string[] }) { return <b>{tags.length}</b>; }',
	],
	[
		'a quoted name',
		"component A('aria-label' as label: string) { return <b title={label} />; }",
		"function A({ 'aria-label': label }: { 'aria-label': string }) { return <b title={label} />; }",
	],
	[
		'a reserved name',
		'component A(for as target?: string) { return <b title={target} />; }',
		'function A({ for: target }: { for?: string }) { return <b title={target} />; }',
	],
	[
		'a pattern',
		'component A(user as { name, tags: [first] }: User) { return <b title={name}>{first}</b>; }',
		'function A({ user: { name, tags: [first] } }: { user: User }) { return <b title={name}>{first}</b>; }',
	],
	[
		'the other props',
		'component A(title: string, ...rest: Rest) { return <b {...rest}>{title}</b>; }',
		'function A({ title, ...rest }: { title: string } & Rest) { return <b {...rest}>{title}</b>; }',
	],
	[
		'a pattern for the other props',
		'component A(title: string, ...{ id, lang }: Rest) { return <b id={id} lang={lang}>{title}</b>; }',
		'function A({ title, id, lang }: { title: string } & Rest) { return <b id={id} lang={lang}>{title}</b>; }',
	],
	[
		'all props',
		'component A(...props: Props) { return <b {...props} />; }',
		'function A(props: Props) { return <b {...props} />; }',
	],
	[
		'type parameters',
		'component A<T extends string>(items: T[]) { return <b>{items.length}</b>; }',
		'function A<T extends string>({ items }: { items: T[] }) { return <b>{items.length}</b>; }',
	],
	[
		'a template body',
		'component A(title: string) @{ const text = title; <b>{text}</b> }',
		'function A({ title }: { title: string }) @{ const text = title; <b>{text}</b> }',
	],
	[
		'an export',
		'export component A(title: string) @{ <b>{title}</b> }',
		'export function A({ title }: { title: string }) @{ <b>{title}</b> }',
	],
	[
		'a default export',
		'export default component A(title: string) @{ <b>{title}</b> }',
		'export default function A({ title }: { title: string }) @{ <b>{title}</b> }',
	],
	[
		'a nested scope',
		'export function make() { component A(title: string) @{ <b>{title}</b> } return A; }',
		'export function make() { function A({ title }: { title: string }) @{ <b>{title}</b> } return A; }',
	],
	[
		'names an inner scope declares again',
		'component A(title: string) { const show = (title: string) => title; return <b>{show(title)}</b>; }',
		'function A({ title }: { title: string }) { const show = (title: string) => title; return <b>{show(title)}</b>; }',
	],
];

/**
 * `code` with each run of whitespace as one space, so the two forms, whose
 * nodes are on other lines, compare equal.
 *
 * @param {string} code
 */
function flat(code) {
	return code
		.replace(/\s+/g, ' ')
		.replace(/([({[<>]) /g, '$1')
		.replace(/ ([)}\]])/g, '$1')
		.replace(/[;,]([)}\]])/g, '$1')
		.trim();
}

/**
 * The function an editor type-checks where it isn't the one that runs: `...rest`
 * holds no prop that has a parameter of its own.
 *
 * @type {Record<string, string>}
 */
const EDITOR_FORMS = {
	'the other props':
		"function A({ title, ...rest }: { title: string } & __TsrxRestProps<Rest, 'title'>) { return <b {...rest}>{title}</b>; }",
	'a pattern for the other props':
		"function A({ title, id, lang }: { title: string } & __TsrxRestProps<Rest, 'title'>) { return <b id={id} lang={lang}>{title}</b>; }",
};

/**
 * A component's type-only output without the types that only a component has
 * (see `add_component_types`), which leaves the function.
 *
 * @param {string} code
 */
function without_component_types(code) {
	return code
		.replace(/\ntype __Tsrx[^]*$/, '')
		.replace(/this: __TsrxOnlyJsx,?\s*/g, '')
		.replace(/\): __TsrxNode/g, ')')
		.replace(/\(((?:[^()]|\([^()]*\))*)\)!/g, '$1')
		.replace(/\n\s*(?:export )?declare namespace \w+ \{[^}]*\}/g, '')
		.replace(/\n\s*\w+\.__tsrx = [^;]*;/g, '')
		.replace(/^(function (\w+)[^]*?)\s*export default \2;\s*$/, 'export default $1');
}

/** A module with each kind of parameter, read in a body and in its output. */
const FIELD = `type Range = { min: number; max: number };
type Rest = { id?: string; title?: number };
export component Field(
	title: string,
	size?: 'm' | 'l',
	'aria-label' as label: string = '',
	range as { min, max }: Range,
	...rest: Rest
) {
	const all = [title, size, label, min, max, rest];
	return <b>{title}</b>;
}
`;

/**
 * Tests that a target compiles `component` declarations.
 *
 * @param {ComponentDeclarationHarness} harness
 */
export function runSharedComponentDeclarationTests({
	compile,
	compile_to_volar_mappings,
	name,
	written = {},
	functions = true,
}) {
	describe(`[${name}] component declarations`, () => {
		it.each(FORMS)('compiles %s to the function form', (title, component, fn) => {
			const expected = compile(written[title] ?? fn, 'App.tsrx');
			expect(flat(compile(component, 'App.tsrx').code)).toBe(flat(expected.code));
		});

		it.runIf(functions)('type-checks a component as the function form', () => {
			for (const [title, component, fn] of FORMS) {
				const result = compile_to_volar_mappings(component, 'App.tsrx');
				const expected = compile_to_volar_mappings(EDITOR_FORMS[title] ?? fn, 'App.tsrx');
				expect(result.errors, title).toEqual([]);
				expect(result.code.includes('type __TsrxRestProps<'), title).toBe(title in EDITOR_FORMS);
				expect(flat(without_component_types(result.code)), title).toBe(flat(expected.code));
			}
		});

		it('leaves the parts of a module without components as they are', () => {
			const source = 'export function A(props: { title: string }) @{ <b>{props.title}</b> }';
			const both = `${source}\ncomponent B() @{ <i /> }`;
			const { code } = compile(source, 'App.tsrx');
			expect(flat(compile(both, 'App.tsrx').code)).toContain(flat(code.slice(code.indexOf('A('))));
		});

		it('maps each name in the output to the name in the source', () => {
			const result = compile(FIELD, 'App.tsrx');
			const source_offsets = build_line_offsets(FIELD);
			const lines = result.code.split('\n');
			const names = /^(?:title|size|label|min|max|rest|range|Field|ariaLabel|'aria-label')(?!\w)/;
			/** @type {Set<string>} */
			const pairs = new Set();
			/** @type {Set<number>} */
			const mapped = new Set();
			decode(result.map.mappings).forEach((segments, line) => {
				for (const segment of segments) {
					if (segment.length === 1) continue;
					const offset = source_offsets[segment[2]] + segment[3];
					const generated = names.exec(lines[line].slice(segment[0]))?.[0];
					if (!generated) continue;
					mapped.add(offset);
					const authored = names.exec(FIELD.slice(offset))?.[0];
					if (authored !== generated) pairs.add(`${generated} <- ${authored}`);
				}
			});
			// A prop reads by its own name, in the target's form, where the source
			// has the name its parameter gives it.
			for (const pair of pairs) {
				expect(["'aria-label' <- label", "ariaLabel <- 'aria-label'"]).toContain(pair);
			}
			const body = FIELD.indexOf('[title');
			for (const text of ['title,', 'size,', 'label,', 'min,', 'max,', 'rest]']) {
				expect(mapped, text).toContain(FIELD.indexOf(text, body));
			}
			expect(mapped).toContain(FIELD.indexOf('title}'));
			expect(mapped).toContain(FIELD.indexOf('Field'));
		});

		it('reports type errors at the authored code', () => {
			const source = FIELD.replace(
				'const all',
				`const number: number = title;
	size.length;
	const other: number = label;
	rest.title;
	min.length;
	const all`,
			)
				.replace("label: string = ''", 'label: string = 1')
				.replace('range as', 'missing: Missing,\n\trange as');
			const {
				code,
				mappings,
				errors,
				uncheckedRanges = [],
			} = compile_to_volar_mappings(source, 'App.tsrx');
			expect(errors).toEqual([]);
			const map = new SourceMap(mappings);
			const reported = type_diagnostics(code, '/output.tsx', { strict: true })
				.filter(({ code }) => ![2875, 7016, 7026].includes(code))
				.filter(
					({ start = 0 }) => !uncheckedRanges.some(([from, to]) => from <= start && start < to),
				)
				.map(({ code, start = 0, length = 0 }) => {
					const [range] = [...map.toSourceRange(start, start + length, true)];
					return `TS${code} ${range && source.slice(range[0], range[1])}`;
				});
			expect(reported.sort()).toEqual([
				'TS18048 size',
				'TS2304 Missing',
				'TS2322 label',
				'TS2322 number',
				'TS2322 other',
				// `title` has a parameter of its own, so it isn't in `rest`.
				'TS2339 length',
				'TS2339 title',
			]);
		});

		it.each([
			['Field', 'Field(', 'component renamed('],
			['label', 'label,', "'aria-label' as renamed: string = ''"],
		])('renames `%s` at its declaration and its uses', (text, at, declaration) => {
			const source = `${FIELD}component App() @{ <Field title="a" range={{ min: 1, max: 2 }}></Field> }\n`;
			const { code, mappings, uncheckedRanges } = compile_to_volar_mappings(source, 'App.tsrx');
			const start = source.indexOf(at);
			const [[offset]] = [...new SourceMap(mappings).toGeneratedLocation(start)];
			const result = rename_in_source(code, mappings, source, offset, uncheckedRanges);
			expect(result).toContain(declaration);
			// Only the prop's own name still says `label`.
			expect(result.replace("'aria-label'", '')).not.toMatch(new RegExp(`\\b${text}\\b`));
		});

		it.each([
			['T', 'T,'],
			['Size', 'Size)'],
		])('renames `%s` from the type of a prop', (text, at) => {
			const source = `interface Size { px: number }
component Box<T extends string>(label: T, size: Size) @{ <b title={label}>{size.px}</b> }
component App() @{ <Box label="a" size={{ px: 1 }} /> }
`;
			const { code, mappings, uncheckedRanges } = compile_to_volar_mappings(source, 'App.tsrx');
			const [[offset]] = [...new SourceMap(mappings).toGeneratedLocation(source.indexOf(at))];
			const result = rename_in_source(code, mappings, source, offset, uncheckedRanges);
			expect(result).toBe(source.replace(new RegExp(`\\b${text}\\b`, 'g'), 'renamed'));
		});

		it('reports an array for the other props', () => {
			const source = 'component A(...[first]: string[]) @{ <b>{first}</b> }';
			const message = /The other props aren't a list/;
			expect(() => compile(source, 'App.tsrx')).toThrow(message);
			const { errors } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(errors).toMatchObject([
				{
					code: 'TSRX4005',
					message: expect.stringMatching(message),
					pos: source.indexOf('[first'),
				},
			]);
		});

		it.each([
			['component A() renders Item @{ <Item /> }', 'component A() @{ <Item /> }'],
			[
				'component A(item: renders? Item) @{ <b>{item}</b> }',
				'component A(item: unknown) @{ <b>{item}</b> }',
			],
			['type Items = renders* (Item | A);', 'type Items = unknown;'],
		])('leaves nothing of a `renders` type in a build: `%s`', (source, plain) => {
			expect(compile(source, 'App.tsrx').code).toBe(compile(plain, 'App.tsrx').code);
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
		});

		it('reports only the mistake in a `renders` type that has one', () => {
			const source = "component A() renders 'div' @{ <div /> }";
			const { errors } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(errors).toMatchObject([{ code: 'TSRX4006', pos: source.indexOf("'div'") }]);
		});
	});
}
