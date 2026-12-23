/** @import { CompileError } from '../../types/index' */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { parse } from 'acorn';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
	get_upstream_error,
	TS_ERRORS,
	TS_SYNTAX_ERROR_CODES,
	TSRX_ERRORS,
} from '../../src/diagnostics.js';
import { analyzeTsrx, DIAGNOSTIC_CODES, parseModule } from '../../src/index.js';

/**
 * The imports in the module at `url`, as written: `import` and `export … from`
 * declarations, and `import()` and `require()` calls.
 * @param {URL} url
 * @returns {string[]}
 */
function imports_of(url) {
	const source = readFileSync(url, 'utf8');
	/** @type {string[]} */
	const found = [];
	/** @param {any} node */
	const visit = (node) => {
		if (Array.isArray(node)) {
			node.forEach(visit);
			return;
		}
		if (!node || typeof node.type !== 'string') return;
		if (
			node.type === 'ImportDeclaration' ||
			node.type === 'ImportExpression' ||
			((node.type === 'ExportNamedDeclaration' || node.type === 'ExportAllDeclaration') &&
				node.source) ||
			(node.type === 'CallExpression' &&
				node.callee.type === 'Identifier' &&
				node.callee.name === 'require')
		) {
			found.push(source.slice(node.start, node.end));
		}
		for (const value of Object.values(node)) {
			if (value && typeof value === 'object') visit(value);
		}
	};
	visit(parse(source, { ecmaVersion: 'latest', sourceType: 'module' }));
	return found;
}

/**
 * What in the module at `url` runs when it loads, as written: a top-level
 * statement that declares nothing, or, outside a function body, a property read,
 * a `new`, a tagged template, or a call to anything but a function marked
 * `@__NO_SIDE_EFFECTS__`.
 * A bundler has to keep such code, and everything it reads.
 * @param {URL} url
 * @returns {string[]}
 */
function load_time_code_of(url) {
	const source = readFileSync(url, 'utf8');
	/** @type {Array<{ value: string, end: number }>} */
	const comments = [];
	const program = parse(source, {
		ecmaVersion: 'latest',
		sourceType: 'module',
		onComment: (block, value, start, end) => {
			if (block) comments.push({ value, end });
		},
	});
	/** @param {any} node */
	const marked = (node) =>
		comments.some(
			(comment) =>
				/^\s*[@#]__NO_SIDE_EFFECTS__\s*$/.test(comment.value) &&
				comment.end <= node.start &&
				source.slice(comment.end, node.start).trim() === '',
		);
	/** The functions marked `@__NO_SIDE_EFFECTS__`, which a bundler may drop a call to. */
	const pure_functions = new Set(
		program.body
			.filter((statement) => statement.type === 'FunctionDeclaration' && marked(statement))
			.map((statement) => /** @type {any} */ (statement).id.name),
	);
	/** @param {any} node */
	const pure = (node) => node.callee.type === 'Identifier' && pure_functions.has(node.callee.name);
	/** @type {string[]} */
	const found = [];
	/** @param {any} node */
	const visit = (node) => {
		if (Array.isArray(node)) {
			node.forEach(visit);
			return;
		}
		if (!node || typeof node.type !== 'string') return;
		if (
			node.type === 'FunctionDeclaration' ||
			node.type === 'FunctionExpression' ||
			node.type === 'ArrowFunctionExpression'
		) {
			return;
		}
		if (
			node.type === 'MemberExpression' ||
			node.type === 'NewExpression' ||
			node.type === 'TaggedTemplateExpression' ||
			(node.type === 'CallExpression' && !pure(node))
		) {
			found.push(source.slice(node.start, node.end).split('\n')[0]);
			return;
		}
		for (const [key, value] of Object.entries(node)) {
			if (key !== 'callee' && value && typeof value === 'object') visit(value);
		}
	};
	for (const statement of program.body) {
		const declaration =
			statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
		if (
			declaration?.type === 'VariableDeclaration' ||
			declaration?.type === 'FunctionDeclaration'
		) {
			visit(declaration);
		} else {
			found.push(source.slice(statement.start, statement.end).split('\n')[0]);
		}
	}
	return found;
}

/**
 * The codes of the errors that parsing `source`, strictly and when collecting,
 * and analyzing it report.
 * @param {string} source
 * @returns {Array<string | undefined>}
 */
function reported_codes(source) {
	/** @type {Array<string | undefined>} */
	const codes = [];
	for (const collect of [false, true]) {
		/** @type {CompileError[]} */
		const errors = [];
		/** @type {any[]} */
		const comments = [];
		try {
			const ast = parseModule(source, 'App.tsrx', collect ? { collect, errors, comments } : {});
			const result = analyzeTsrx(ast, 'App.tsrx', collect ? { collect, comments } : {});
			codes.push(...errors.map((error) => error.code));
			codes.push(...result.errors.map((error) => error.code));
		} catch (error) {
			codes.push(/** @type {CompileError} */ (error).code);
		}
	}
	return codes;
}

describe('error codes', () => {
	it('reports the TSRX code of each mistake the parser or the analysis finds', () => {
		/** @type {Array<[code: string, source: string]>} */
		const cases = [
			['TSRX1001', 'const a = <div><b>text</b>;'],
			['TSRX1002', 'const a = <div></span>;'],
			[
				'TSRX1003',
				`function App() @{
	<div></span>
}`,
			],
			[
				'TSRX1004',
				`function App() @{
	<script>s = "</scripts>";</script>
}`,
			],
			['TSRX1005', 'const a = <foo:bar />;'],
			['TSRX1006', 'const a = <div a={...b} />;'],
			[
				'TSRX1007',
				`function App() @{
	<div>{a;}</div>
}`,
			],
			['TSRX1008', 'const a = <div>@if (x) <b /></div>;'],
			['TSRX1009', 'const a = <div>@if (x) { <b /> } else { <i /> }</div>;'],
			['TSRX1010', 'const a = <div>@try { <b /> }</div>;'],
			[
				'TSRX1011',
				`function App() @{
	@for (const x of xs; index 0) {
		<li />
	}
}`,
			],
			[
				'TSRX1011',
				`function App() @{
	@for (const x of xs; key x index i) {
		<li />
	}
}`,
			],
			['TSRX1012', 'const a = <div>@if (x) { <b /> } note @else { <i /> }</div>;'],
			[
				'TSRX2001',
				`function App() @{
	@try {
		return;
	} @catch (e) {
		<p />
	}
}`,
			],
			[
				'TSRX2008',
				`function App() @{
	@switch (x) {
		@case 1: {
			break;
		}
	}
}`,
			],
			[
				'TSRX2009',
				`function App() @{
	@switch (x) {
		@case 1: {
			return;
		}
	}
}`,
			],
			[
				'TSRX2010',
				`function App() {
	<div />;
}`,
			],
			[
				'TSRX2011',
				`function App() @{
	<a />
	<b />
}`,
			],
			[
				'TSRX2012',
				`function App() @{
	<a />
	const x = 1;
}`,
			],
			['TSRX2013', 'const a = <div>{...items}</div>;'],
			['TSRX2035', 'const a = <p>@{user.name}</p>;'],
			['TSRX2014', 'const a = <{x ? A : B} />;'],
			['TSRX2033', 'const a = <{Tag}<T> />;'],
			[
				'TSRX3001',
				`function App() @{
	<>
		<style apply="a" />
		<p />
	</>
}`,
			],
			[
				'TSRX3002',
				`function App() @{
	<>
		<style apply={a} />
		<p />
	</>
}`,
			],
			[
				'TSRX3003',
				`function App() @{
	<>
		<style apply={a} />
		<p />
	</>
}
const a = <style>.x {}</style>;`,
			],
			[
				'TSRX3004',
				`const a = <style>.x {}</style>;
function App() @{
	<>
		<style apply={a} apply={a} />
		<p />
	</>
}`,
			],
			[
				'TSRX3005',
				`const a = <style>.x {}</style>;
function App() @{
	<>
		<style href="x.css" apply={a} />
		<p />
	</>
}`,
			],
			['TSRX3006', 'const t = <style>.\\$class {}</style>;'],
			['TSRX3007', '<style>.a {}</style>;'],
			[
				'TSRX3008',
				`function App() {
	return <div><style>p {}</style></div>;
}`,
			],
			[
				'TSRX3009',
				`function App() @{
	<style>p {}</style>
}`,
			],
			[
				'TSRX3010',
				`function App() @{
	<>
		<style id="x">p {}</style>
		<p />
	</>
}`,
			],
			[
				'TSRX3012',
				`function App() @{
	<>
		<style>@import 'a.css';</style>
		<p />
	</>
}`,
			],
			[
				'TSRX3013',
				`function App() @{
	<>
		<style>p { color: red; </style>
		<p />
	</>
}`,
			],
			[
				'TSRX3014',
				`function App() @{
	<div>{<style>p {}</style>}</div>
}`,
			],
			['TSRX4003', "import a from 'a' with { type: 'json', type: 'json' };"],
			['TSRX4004', 'component header() @{ <h1 /> }'],
			['TSRX4005', 'component Header(title) @{ <h1>{title}</h1> }'],
			['TSRX4006', "component Header() renders 'div' @{ <div /> }"],
			['TSRX4007', 'component Header() @{ <h1 /> }'],
		];
		for (const [code, source] of cases) {
			expect(reported_codes(source), source).toContain(code);
		}
	});

	it("reports TypeScript's code for a mistake TypeScript reports", () => {
		/** @type {Array<[code: string, source: string]>} */
		const cases = [
			['TS1005', 'if (a) {'],
			['TS1012', 'let x = );'],
			// A `let` or `const` declared again (#948), and anything else
			[
				'TS2451',
				`let a = 1;
let a = 2;`,
			],
			[
				'TS2300',
				`var a = 1;
let a = 2;`,
			],
			// Other redeclarations TypeScript reports with their own code (#952)
			[
				'TS2481',
				`{
	let a;
	var a;
}`,
			],
			[
				'TS2492',
				`try {
} catch (e) {
	let e;
}`,
			],
			[
				'TS2567',
				`enum E {}
let E;`,
			],
			[
				'TS1184',
				`function f() {
	export const a = 1;
}`,
			],
			[
				'TS1184',
				`function f() {
	export default class {}
}`,
			],
			[
				'TS1232',
				`function f() {
	import a from 'a';
}`,
			],
			[
				'TS1232',
				`function f() {
	export import a = b;
}`,
			],
			[
				'TS1233',
				`function f() {
	export { f };
}`,
			],
			[
				'TS1233',
				`function f() {
	export * from 'a';
}`,
			],
			[
				'TS1231',
				`function f() {
	export = f;
}`,
			],
			[
				'TS1316',
				`function f() {
	export as namespace A;
}`,
			],
			[
				'TS1258',
				`function f() {
	export default 1;
}`,
			],
			[
				'TS1235',
				`function f() {
	export declare namespace N {}
}`,
			],
			// A namespace or module outside a module body, also unexported
			[
				'TS1235',
				`function f() {
	namespace N {}
}`,
			],
			[
				'TS1234',
				`function f() {
	declare module 'm' {}
}`,
			],
			['TS1234', 'if (a) declare global {}'],
			[
				'TS1030',
				`class A {
	readonly readonly a;
}`,
			],
			[
				'TS1206',
				`class A {
	@dec constructor() {}
}`,
			],
			['TS2369', 'function f(private a) {}'],
			['TS2858', "import a from 'a' with { type: 1 };"],
			// An attribute's empty value (#1311)
			['TS17000', 'const a = <div a={} />;'],
			// A private name outside any class (#948)
			['TS18016', 'const x = this.#y;'],
			['TS18016', '#y in o;'],
			// acorn raises it with `raiseRecoverable`.
			[
				'TS1111',
				`class A {
	m() {
		return this.#x;
	}
}`,
			],
			// acorn raises it for a `{ … }` body, and TSRX for a `@{ … }` one.
			['TS1347', "function f(a = 1) { 'use strict'; }"],
			['TS1347', "function f(a = 1) @{ 'use strict'; <div /> }"],
		];
		for (const [code, source] of cases) {
			expect(reported_codes(source), source).toContain(code);
		}
	});

	it("words each TypeScript error as TypeScript does, unless it's in acorn's, acorn-typescript's, or TSRX's own words", () => {
		/** @type {Map<string, string>} */
		const typescript = new Map(
			Object.values(
				/** @type {{ Diagnostics: Record<string, { code: number, message: string }> }} */ (
					/** @type {unknown} */ (ts)
				).Diagnostics,
			).map((diagnostic) => [`TS${diagnostic.code}`, diagnostic.message]),
		);
		/** @type {Set<unknown>} */
		const other_wording = new Set([
			// acorn's, for the code TSRX reads in acorn's place
			TS_ERRORS.UNEXPECTED_TOKEN,
			TS_ERRORS.REST_ELEMENT_TRAILING_COMMA,
			TS_ERRORS.ARGUMENT_NAME_CLASH,
			TS_ERRORS.KEYWORD_ESCAPE_SEQUENCE,
			TS_ERRORS.AWAIT_USING_OUTSIDE_ASYNC,
			TS_ERRORS.FOR_IN_INITIALIZER,
			TS_ERRORS.FOR_OF_INITIALIZER,
			TS_ERRORS.MISSING_CATCH_OR_FINALLY,
			TS_ERRORS.MULTIPLE_DEFAULT_CLAUSES,
			TS_ERRORS.USE_STRICT_NON_SIMPLE_PARAMETERS,
			// acorn-typescript's, for the code TSRX reads in its place
			TS_ERRORS.JSX_UNESCAPED_CLOSING_BRACE,
			TS_ERRORS.JSX_ATTRIBUTE_EMPTY_EXPRESSION,
			TS_ERRORS.ONLY_STRING_ATTRIBUTE_VALUE,
			TS_ERRORS.TYPE_IMPORT_ARGUMENT,
			TS_ERRORS.UNEXPECTED_LEADING_DECORATOR,
			TS_ERRORS.TYPE_CAST_IN_PARAMETER,
			TS_ERRORS.UNEXPECTED_TYPE_ANNOTATION,
			TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER,
			// TSRX's own
			TS_ERRORS.JSX_ATTRIBUTE_VALUE,
		]);
		// Codes that TypeScript added after the version installed here, as
		// TypeScript 7.1 words them (microsoft/TypeScript#63915). TypeScript 7 has
		// no JavaScript API to read them from.
		/** @type {Map<unknown, string>} */
		const newer_typescript = new Map([
			[TS_ERRORS.IMPORT_SOURCE_BINDING, 'A source phase import must specify a local binding.'],
			[
				TS_ERRORS.IMPORT_SOURCE_NAMED,
				'Named and namespace imports are not allowed in a source phase import.',
			],
		]);
		for (const [name, entry] of Object.entries(TS_ERRORS)) {
			// With TypeScript's placeholders for the values a message takes
			const { message } = typeof entry === 'function' ? entry('{0}', '{1}') : entry;
			if (newer_typescript.has(entry)) {
				// Once the installed TypeScript has the code, check it like the others.
				expect(typescript.has(entry.code), `${name}: ${entry.code}`).toBe(false);
				expect(message, name).toBe(newer_typescript.get(entry));
				continue;
			}
			expect(typescript.has(entry.code), `${name}: ${entry.code}`).toBe(true);
			if (other_wording.has(entry)) {
				expect(message, name).not.toBe(typescript.get(entry.code));
			} else {
				expect(message, name).toBe(typescript.get(entry.code));
			}
		}
	});

	it('tells the TypeScript codes TypeScript reports as syntax errors from the others', () => {
		// Where TypeScript 5.9 raises each code, from the source file each use of
		// its diagnostic is in, which its bundle marks with a
		// `// src/compiler/<file>` comment: a code its scanner or parser raises is
		// a syntax error, and one only its binder or checker raises is a grammar
		// or semantic error (#1264).
		const bundle = readFileSync(createRequire(import.meta.url).resolve('typescript'), 'utf8');
		/** @type {Array<[number, string]>} */
		const files = [...bundle.matchAll(/^\/\/ src\/compiler\/([\w/.-]+)$/gm)].map((match) => [
			/** @type {number} */ (match.index),
			match[1],
		]);
		/** @param {number} position */
		const file_at = (position) => files.findLast(([start]) => start < position)?.[1];
		const diagnostics = /** @type {{ Diagnostics: Record<string, { code: number }> }} */ (
			/** @type {unknown} */ (ts)
		).Diagnostics;
		/** @type {Map<string, Set<string | undefined>>} */
		const raised_in = new Map();
		for (const match of bundle.matchAll(/\bDiagnostics\.(\w+)\b/g)) {
			const diagnostic = diagnostics[match[1]];
			if (!diagnostic) continue;
			const code = `TS${diagnostic.code}`;
			const in_files = raised_in.get(code) ?? new Set();
			raised_in.set(code, in_files);
			in_files.add(file_at(/** @type {number} */ (match.index)));
		}
		// TypeScript's checker reports these, though its scanner or parser raises
		// them too: a regular expression's mistakes, which the checker scans the
		// literal again to report (`checkGrammarRegularExpressionLiteral`), a line
		// break after `throw` (TS1142) and a private name outside a class
		// (TS18016), where TSRX raises them.
		const checker = new Set([
			'TS1142',
			'TS18016',
			'TS1499',
			'TS1500',
			'TS1504',
			'TS1506',
			'TS1507',
			'TS1508',
			'TS1510',
			'TS1512',
			'TS1514',
			'TS1515',
			'TS1516',
			'TS1517',
			'TS1518',
			'TS1526',
			'TS1529',
			'TS1532',
			'TS1535',
		]);
		const source = readFileSync(new URL('../../src/diagnostics.js', import.meta.url), 'utf8');
		const codes = new Set([...source.matchAll(/'(TS\d+)'/g)].map((match) => match[1]));
		const syntax = new Set(TS_SYNTAX_ERROR_CODES);
		for (const code of codes) {
			const in_files = raised_in.get(code) ?? new Set();
			const raised_by_parser = in_files.has('scanner.ts') || in_files.has('parser.ts');
			expect(syntax.has(code), `${code}: ${[...in_files].join(', ')}`).toBe(
				raised_by_parser && !checker.has(code),
			);
		}
		// The check finds the scanner's, the parser's and the checker's codes.
		expect(syntax.has('TS1005') && !syntax.has('TS1114') && codes.has('TS1114')).toBe(true);
	});

	it('gives each TSRX error a TSRX code', () => {
		const codes = new Set(Object.values(DIAGNOSTIC_CODES));
		for (const [name, entry] of Object.entries(TSRX_ERRORS)) {
			expect(codes.has(entry.code), `${name}: ${entry.code}`).toBe(true);
		}
	});

	it("maps a message to the code of that exact mistake, not a broader one's", () => {
		// Messages that no source reaches today, which a broader pattern would
		// catch first.
		/** @type {Array<[code: string, message: string]>} */
		const cases = [
			[
				'TS7059',
				'This syntax is reserved in files with the .mts or .cts extension. Use an `as` expression instead.',
			],
			[
				'TS7060',
				'This syntax is reserved in files with the .mts or .cts extension. Add a trailing comma, as in `<T,>() => ...`.',
			],
			['TS1012', 'Unexpected token'],
		];
		for (const [code, message] of cases) {
			expect(get_upstream_error(message)?.code, message).toBe(code);
		}
	});

	it('are all listed in the specification', () => {
		const specification = readFileSync(
			new URL('../../../../website-tsrx/src/pages/specification.tsrx', import.meta.url),
			'utf8',
		);
		const diagnostics = readFileSync(new URL('../../src/diagnostics.js', import.meta.url), 'utf8');
		const typescript_codes = new Set(
			[...diagnostics.matchAll(/'(TS\d+)'/g)].map(([, code]) => code),
		);
		const codes = [...Object.values(DIAGNOSTIC_CODES), ...typescript_codes];
		for (const code of codes) {
			expect(specification, code).toMatch(new RegExp(`['"]${code}  `));
		}
		// And it lists no other code (#964).
		const listed = [...specification.matchAll(/['"]((?:TSRX|TS)\d+) {2}/g)].map(([, code]) => code);
		expect(listed.filter((code) => !codes.includes(code))).toEqual([]);
	});

	it('are exported without the compiler as @tsrx/core/diagnostics', async () => {
		const tables = await import('@tsrx/core/diagnostics');
		const core = await import('../../src/index.js');
		expect(tables.DIAGNOSTIC_CODES).toBe(core.DIAGNOSTIC_CODES);
		expect(tables.TS_ERRORS).toBe(core.TS_ERRORS);
		expect(tables.TSRX_ERRORS).toBe(core.TSRX_ERRORS);
	});

	it('are in a module that imports nothing, so bundling them takes nothing else', () => {
		expect(imports_of(new URL('../../src/diagnostics.js', import.meta.url))).toEqual([]);
		// The check finds the imports of a module that has them.
		expect(imports_of(new URL('../../src/index.js', import.meta.url))).toContain(
			"export { DIAGNOSTIC_CODES, TS_ERRORS, TSRX_ERRORS } from './diagnostics.js';",
		);
	});

	it('are in a module where nothing runs on load, so a bundle keeps only the tables it reads', () => {
		expect(load_time_code_of(new URL('../../src/diagnostics.js', import.meta.url))).toEqual([]);
		// The check finds what runs on load in a module that has it.
		expect(load_time_code_of(new URL('../../src/index.js', import.meta.url))).not.toEqual([]);
	});
});
