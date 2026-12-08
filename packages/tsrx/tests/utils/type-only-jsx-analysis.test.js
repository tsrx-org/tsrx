/** @import * as AST from 'estree' */
/** @import { CompileError, JsxPlatform } from '../../types/index' */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
	analyzeTsrx,
	createJsxTransform,
	createVolarMappingsResult,
	parseModule,
} from '../../src/index.js';

/** @type {JsxPlatform} */
const PLATFORM = {
	name: 'type-only-jsx-analysis-test',
	imports: {
		fragment: 'test-platform',
		suspense: 'test-platform',
		dynamic: 'test-platform/dynamic',
		errorBoundary: 'test-platform/error-boundary',
		refProp: 'test-platform/ref',
	},
	jsx: {
		rewriteClassAttr: false,
		classAttrName: 'class',
		multiRefStrategy: 'array',
	},
	validation: { requireUseServerForAwait: false },
};

/**
 * Binds host spreads beside a ref in place, as React, Preact, and Hono do.
 * @type {JsxPlatform}
 */
const IN_PLACE_PLATFORM = {
	...PLATFORM,
	jsx: { ...PLATFORM.jsx, hostSpreadRefBinding: 'in-place' },
};

/**
 * Mirrors a target package's public compiler pipeline.
 * @param {string} source
 * @param {boolean} [type_only]
 * @param {JsxPlatform} [platform]
 */
function compile_source(source, type_only = true, platform = PLATFORM) {
	/** @type {CompileError[]} */
	const errors = [];
	/** @type {AST.CommentWithLocation[]} */
	const comments = [];
	const filename = 'App.tsrx';
	const ast = parseModule(source, filename, {
		collect: true,
		loose: true,
		preserveParens: true,
		keywordTokens: true,
		errors,
		comments,
	});
	analyzeTsrx(ast, filename, {
		collect: true,
		loose: true,
		typeOnly: type_only,
		errors,
		comments,
	});
	const transformed = createJsxTransform(platform)(ast, source, filename, {
		collect: true,
		loose: true,
		typeOnly: type_only,
		errors,
		comments,
	});
	const result = createVolarMappingsResult({
		ast: transformed.ast,
		ast_from_source: ast,
		source,
		generated_code: transformed.code,
		source_map: transformed.map,
		errors,
	});
	return { ...transformed, ...result, errors };
}

// Raw CSS in `<style>` is TSRX template syntax, so the blocks sit in a `@{ … }`
// body; both are items of the same fragment children list and share one scope.
const SPLIT_STYLE_SOURCE =
	'export function Split(props: { active: boolean }) @{\n' +
	'\t<>\n' +
	"\t\t<section class={['mailbox', { active: props.active }]}>{'hi'}</section>\n" +
	'\t\t<style>\n' +
	'\t\t\t.mailbox { color: rgb(10, 20, 30); }\n' +
	'\t\t</style>\n' +
	'\t\t<style>\n' +
	'\t\t\t.active { background-color: rgb(40, 50, 60); }\n' +
	'\t\t</style>\n' +
	'\t</>\n' +
	'}\n';

const SPLIT_STYLE_DEFINITION_SOURCE =
	'export function Split() @{\n' +
	'\t<>\n' +
	'\t\t<section class="mailbox">one</section>\n' +
	'\t\t<aside class="active">two</aside>\n' +
	'\t\t<style>.mailbox { color: red; }</style>\n' +
	'\t\t<style>.active { color: blue; }</style>\n' +
	'\t</>\n' +
	'}\n';

const REF_SPREAD_PROPS_TYPE =
	'type Props = {\n' +
	'\tnodeRef: (node: SVGTextElement | null) => void;\n' +
	'\trest: { x?: number };\n' +
	'\tmore: { y?: number };\n' +
	'\trows: number[];\n' +
	'\tshow: boolean;\n' +
	'};\n\n';

/** @type {Array<[string, string]>} */
const REF_SPREAD_POSITIONS = [
	['return statement', 'return <text ref={props.nodeRef} {...props.rest} />;'],
	[
		'nested in a returned element',
		'return <svg><text ref={props.nodeRef} {...props.rest} /></svg>;',
	],
	[
		'declarator init',
		'const label = <text ref={props.nodeRef} {...props.rest} />;\n\treturn <svg>{label}</svg>;',
	],
	[
		'ternary arm of a return',
		'return props.show ? <text ref={props.nodeRef} {...props.rest} /> : null;',
	],
	[
		'ternary arm inside a JSX hole',
		'return <svg>{props.show ? <text ref={props.nodeRef} {...props.rest} /> : null}</svg>;',
	],
	[
		'logical operand inside a JSX hole',
		'return <svg>{props.show && <text ref={props.nodeRef} {...props.rest} />}</svg>;',
	],
	[
		'callback body',
		'return <svg>{props.rows.map((row: number) => <text key={row} ref={props.nodeRef} {...props.rest} />)}</svg>;',
	],
	['JSX expression value', 'return <svg>{<text ref={props.nodeRef} {...props.rest} />}</svg>;'],
	['array literal element', 'return <svg>{[<text ref={props.nodeRef} {...props.rest} />]}</svg>;'],
	[
		'element with two spreads',
		'return <svg>{props.show ? <text ref={props.nodeRef} {...props.rest} {...props.more} /> : null}</svg>;',
	],
];

/** @type {Array<[string, string]>} */
const NATIVE_TEMPLATE_POSITIONS = [
	[
		'native @if directive',
		'<svg>@if (props.show) { <text ref={props.nodeRef} {...props.rest} /> }</svg>',
	],
	[
		'plain-JS callback inside a native template',
		'<svg>{props.rows.map((row: number) => <text key={row} ref={props.nodeRef} {...props.rest} />)}</svg>',
	],
];

/** @returns {Array<[string, string]>} */
function ref_spread_modules() {
	return [
		...REF_SPREAD_POSITIONS.map(
			([name, body]) =>
				/** @type {[string, string]} */ ([
					name,
					`${REF_SPREAD_PROPS_TYPE}export function Chart(props: Props) {\n\t${body}\n}\n`,
				]),
		),
		[
			'concise arrow body',
			REF_SPREAD_PROPS_TYPE +
				'export const Chart = (props: Props) => <text ref={props.nodeRef} {...props.rest} />;\n',
		],
		...NATIVE_TEMPLATE_POSITIONS.map(
			([name, body]) =>
				/** @type {[string, string]} */ ([
					name,
					`${REF_SPREAD_PROPS_TYPE}export function Chart(props: Props) @{\n\t${body}\n}\n`,
				]),
		),
	];
}

/**
 * The runtime output lowers host ref/spreads like the type-only print, except
 * that an in-place platform declares the binding without an initializer.
 * @type {Array<[string, boolean, JsxPlatform]>}
 */
const REF_SPREAD_OUTPUTS = [
	['type-only', true, PLATFORM],
	['runtime', false, PLATFORM],
	['runtime, bound in place', false, IN_PLACE_PLATFORM],
];

/**
 * Generator positions whose lowering wraps an authored `yield` in a generated
 * closure: a host ref/spread's setup binding, or a directive's IIFE.
 * @type {Array<[string, string]>}
 */
const GENERATOR_POSITIONS = [
	[
		'ternary arm of a return',
		'return props.show ? <text ref={props.nodeRef} {...props.rest} data-label={yield 1} /> : null;',
	],
	[
		'logical operand of a return',
		'return props.show || <text ref={props.nodeRef} {...props.rest} data-label={yield 1} />;',
	],
	[
		'declarator init',
		'const label = <text ref={props.nodeRef} {...props.rest} data-label={yield 1} />;\n\treturn label;',
	],
	[
		'@switch case',
		'return <svg>{@switch (props.rows.length) { @case 1: { <text data-label={yield 1} /> } }}</svg>;',
	],
	[
		'@if branch with setup statements',
		'return <svg>{@if (props.show) { const label: string = yield 1; <text data-label={label} /> }}</svg>;',
	],
	[
		'host ref/spread inside a @switch case',
		'return <svg>{@switch (props.rows.length) { @case 1: { <g>{props.show ? <text ref={props.nodeRef} {...props.rest} data-label={yield 1} /> : null}</g> } }}</svg>;',
	],
];

/**
 * @param {string} body
 * @returns {string}
 */
function generator_module(body) {
	return (
		REF_SPREAD_PROPS_TYPE +
		`export function* chart(props: Props): Generator<number, unknown, string> {\n\t${body}\n}\n`
	);
}

/**
 * Runs a module's runtime output, with JSX elements as plain
 * `{ type, props }` objects and every import a function that returns its
 * first argument.
 * @param {{ code: string }} compiled
 * @returns {Record<string, any>}
 */
function run_module({ code }) {
	const { outputText } = ts.transpileModule(code, {
		compilerOptions: {
			jsx: ts.JsxEmit.React,
			jsxFactory: 'h',
			jsxFragmentFactory: 'Fragment',
			module: ts.ModuleKind.CommonJS,
			// Lowers `await using`, which Node does not run natively yet
			target: ts.ScriptTarget.ES2022,
		},
	});
	/** @param {unknown} type @param {Record<string, unknown> | null} props @param {unknown[]} children */
	const h = (type, props, ...children) => ({
		type,
		props: children.length ? { ...props, children } : { ...props },
	});
	const imports = new Proxy({}, { get: () => (/** @type {unknown} */ value) => value });
	const module = { exports: {} };
	new Function('h', 'Fragment', 'require', 'module', 'exports', outputText)(
		h,
		'Fragment',
		() => imports,
		module,
		module.exports,
	);
	return module.exports;
}

/**
 * @param {string} code
 * @returns {ts.SourceFile}
 */
function parse_generated(code) {
	return ts.createSourceFile('Chart.tsx', code, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TSX);
}

describe('type-only JSX analysis', () => {
	it('keeps multiple scoped style blocks analyzable and compiles them as one scope', () => {
		const result = compile_source(SPLIT_STYLE_SOURCE);
		expect(result.errors).toEqual([]);
		expect(result.cssMappings).toHaveLength(2);
		expect(result.code).toContain('Split');
		expect(result.code).not.toContain('rgb(10, 20, 30)');
		expect(result.code).not.toContain('rgb(40, 50, 60)');

		// Several blocks in one scope share the scope hash (RFC: multiple
		// blocks per scope); the former "one style tag" error is gone.
		const runtime = compile_source(SPLIT_STYLE_SOURCE, false);
		expect(runtime.errors).toEqual([]);
		expect(runtime.cssHash?.split(' ')).toHaveLength(1);
	});

	it('maps classes to the split style block that defines them', () => {
		const result = compile_source(SPLIT_STYLE_DEFINITION_SOURCE);
		const css_mapping_ids = result.cssMappings.map(
			(mapping) => mapping.data.customData?.embeddedId,
		);
		const active_offset =
			SPLIT_STYLE_DEFINITION_SOURCE.indexOf('class="active"') + 'class="'.length;
		const active_mapping = result.mappings.find(
			(mapping) =>
				mapping.sourceOffsets[0] === active_offset && mapping.data.customData?.definition,
		);
		const active_definition = active_mapping?.data.customData?.definition;

		expect(css_mapping_ids).toHaveLength(2);
		expect(
			typeof active_definition === 'object' ? active_definition.location?.embeddedId : undefined,
		).toBe(css_mapping_ids[1]);
	});

	it('maps a class containing a no-break space as one class token', () => {
		const source =
			'export function Card() @{\n' +
			'\t<>\n' +
			'\t\t<div class="a\u00a0b c">one</div>\n' +
			'\t\t<style>.a\\a0 b { color: red; } .c { color: blue; }</style>\n' +
			'\t</>\n' +
			'}\n';
		const result = compile_source(source);
		const class_start = source.indexOf('class="') + 'class="'.length;
		const class_end = source.indexOf('"', class_start);
		const class_definitions = result.mappings
			.filter(
				(mapping) =>
					mapping.data.customData?.definition &&
					mapping.sourceOffsets[0] >= class_start &&
					mapping.sourceOffsets[0] < class_end,
			)
			.map((mapping) => [mapping.sourceOffsets[0] - class_start, mapping.lengths[0]]);

		expect(class_definitions).toEqual([
			[0, 3],
			[4, 1],
		]);
	});

	it.each(REF_SPREAD_OUTPUTS)(
		'declares generated host ref/spread bindings in every element position (%s)',
		(_output, type_only, platform) => {
			const root = mkdtempSync(join(tmpdir(), 'tsrx-ref-spread-'));
			try {
				const files = ref_spread_modules().map(([name, source], index) => {
					const compiled = compile_source(source, type_only, platform);
					expect(compiled.errors).toEqual([]);
					const file = join(root, `Chart${index}.tsx`);
					writeFileSync(file, compiled.code);
					return { name, file };
				});

				const program = ts.createProgram({
					rootNames: files.map(({ file }) => file),
					options: {
						jsx: ts.JsxEmit.Preserve,
						module: ts.ModuleKind.ESNext,
						moduleResolution: ts.ModuleResolutionKind.Bundler,
						noEmit: true,
						skipLibCheck: true,
						strict: true,
						target: ts.ScriptTarget.ESNext,
					},
				});
				const undefined_names = ts
					.getPreEmitDiagnostics(program)
					.filter((diagnostic) => diagnostic.code === 2304)
					.map((diagnostic) => {
						const position = files.find(({ file }) => file === diagnostic.file?.fileName);
						return `${position?.name ?? diagnostic.file?.fileName}: ${ts.flattenDiagnosticMessageText(
							diagnostic.messageText,
							' ',
						)}`;
					});
				expect(undefined_names).toEqual([]);
			} finally {
				rmSync(root, { recursive: true, force: true });
			}
		},
	);

	it.each(REF_SPREAD_OUTPUTS)(
		'lowers each host ref/spread exactly once (%s)',
		(_output, type_only, platform) => {
			for (const [name, source] of ref_spread_modules()) {
				const compiled = compile_source(source, type_only, platform);
				const generated = ts.createSourceFile(
					'Chart.tsx',
					compiled.code,
					ts.ScriptTarget.ESNext,
					true,
					ts.ScriptKind.TSX,
				);
				/** @type {ts.ArrayLiteralExpression[]} */
				const ref_arrays = [];
				/** @type {ts.CallExpression[]} */
				const normalize_calls = [];
				/** @param {ts.Node} node */
				const visit = (node) => {
					if (
						ts.isJsxAttribute(node) &&
						ts.isIdentifier(node.name) &&
						node.name.text === 'ref' &&
						node.initializer &&
						ts.isJsxExpression(node.initializer) &&
						node.initializer.expression &&
						ts.isArrayLiteralExpression(node.initializer.expression)
					) {
						ref_arrays.push(node.initializer.expression);
					}
					if (
						ts.isCallExpression(node) &&
						ts.isIdentifier(node.expression) &&
						node.expression.text === '__normalize_spread_props_for_ref_attr'
					) {
						normalize_calls.push(node);
					}
					ts.forEachChild(node, visit);
				};
				visit(generated);

				expect(ref_arrays, name).toHaveLength(1);
				expect(
					ref_arrays[0].elements.filter((element) => ts.isArrayLiteralExpression(element)),
					name,
				).toEqual([]);
				const authored_spreads = source.match(/{\.\.\./g)?.length ?? 0;
				expect(normalize_calls, name).toHaveLength(authored_spreads);
			}
		},
	);

	it.each(REF_SPREAD_OUTPUTS)(
		'declares the binding of a host inside a spread argument within its callback (%s)',
		(_output, type_only, platform) => {
			// A host in a callback in a spread argument: its binding must stay in
			// the callback that declares `row`.
			const svg =
				'<svg {...{ children: props.rows.map((row: number) => <text key={row} ref={props.nodeRef} {...props.rest} />) }} />';
			for (const [name, source] of [
				[
					'concise arrow body',
					`${REF_SPREAD_PROPS_TYPE}export const Chart = (props: Props) => ${svg};\n`,
				],
				[
					'declarator init',
					`${REF_SPREAD_PROPS_TYPE}export function Chart(props: Props) {\n\tconst chart = ${svg};\n\treturn chart;\n}\n`,
				],
			]) {
				const compiled = compile_source(source, type_only, platform);
				expect(compiled.errors, name).toEqual([]);
				const generated = ts.createSourceFile(
					'Chart.tsx',
					compiled.code,
					ts.ScriptTarget.ESNext,
					true,
					ts.ScriptKind.TSX,
				);
				/** @type {ts.VariableDeclaration[]} */
				const bindings = [];
				/** @param {ts.Node} node */
				const visit = (node) => {
					if (
						ts.isVariableDeclaration(node) &&
						ts.isIdentifier(node.name) &&
						node.name.text.includes('spread_props')
					) {
						bindings.push(node);
					}
					ts.forEachChild(node, visit);
				};
				visit(generated);

				expect(bindings, name).toHaveLength(1);
				/** @type {ts.Node | undefined} */
				let scope = bindings[0];
				while (
					scope &&
					!(
						ts.isArrowFunction(scope) &&
						scope.parameters.some((parameter) => parameter.name.getText() === 'row')
					)
				) {
					scope = scope.parent;
				}
				expect(scope, name).toBeDefined();
			}
		},
	);

	describe('generated closures in a generator (#246)', () => {
		it.each(REF_SPREAD_OUTPUTS)(
			'keeps an authored yield inside a generator in every position (%s)',
			(_output, type_only, platform) => {
				const root = mkdtempSync(join(tmpdir(), 'tsrx-generator-'));
				try {
					const files = GENERATOR_POSITIONS.map(([name, body], index) => {
						const compiled = compile_source(generator_module(body), type_only, platform);
						expect(compiled.errors, name).toEqual([]);
						expect(compiled.code, name).toContain('yield* (function* () {');
						const file = join(root, `Chart${index}.tsx`);
						writeFileSync(file, compiled.code);
						return { name, file };
					});

					const program = ts.createProgram({
						rootNames: files.map(({ file }) => file),
						options: {
							jsx: ts.JsxEmit.Preserve,
							module: ts.ModuleKind.ESNext,
							moduleResolution: ts.ModuleResolutionKind.Bundler,
							noEmit: true,
							skipLibCheck: true,
							strict: true,
							target: ts.ScriptTarget.ESNext,
						},
					});
					// TS1163: a `yield` outside a generator body. TS7057: a `yield`
					// result that the annotated generator's `next` type no longer
					// reaches.
					const yield_errors = ts
						.getPreEmitDiagnostics(program)
						.filter((diagnostic) => diagnostic.code === 1163 || diagnostic.code === 7057)
						.map((diagnostic) => {
							const position = files.find(({ file }) => file === diagnostic.file?.fileName);
							return `${position?.name}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`;
						});
					expect(yield_errors).toEqual([]);
				} finally {
					rmSync(root, { recursive: true, force: true });
				}
			},
		);

		it.each(REF_SPREAD_OUTPUTS)(
			'passes this and arguments on to the generated generator (%s)',
			(_output, type_only, platform) => {
				const element = '<text ref={props.nodeRef} {...props.rest} data-label={yield VALUE} />';
				const this_source =
					REF_SPREAD_PROPS_TYPE +
					'export class Chart {\n' +
					'\tlabel = 1;\n' +
					`\t*render(props: Props) {\n\t\treturn props.show ? ${element.replace('VALUE', 'this.label')} : null;\n\t}\n` +
					'}\n';
				const arguments_source = generator_module(
					`return props.show ? ${element.replace('VALUE', 'arguments.length')} : null;`,
				);

				const with_this = compile_source(this_source, type_only, platform);
				const with_arguments = compile_source(arguments_source, type_only, platform);
				expect(with_this.errors).toEqual([]);
				expect(with_arguments.errors).toEqual([]);
				// The type-only print keeps the direct call, which TypeScript types the
				// delegated `yield` results from; nothing runs it. An arrow around it has a
				// parameter for `this`.
				expect(with_this.code).toMatch(
					type_only ? /\(__this: typeof this\) => \(function\* \(\) \{/ : /\}\)\.call\(this\)/,
				);
				expect(with_arguments.code).toMatch(
					type_only ? /\}\)\(\)/ : /\}\)\.call\(this, arguments\)/,
				);
			},
		);

		it('types this as the enclosing function does (#261)', () => {
			const HEAD =
				'declare const text: (value: string) => string;\n' +
				'declare const number: (value: number) => string;\n' +
				'type Output = Generator<unknown, unknown, string>;\n';
			/** @param {string} body statements of a `@switch` case, the last its output */
			const method = (body) =>
				`${HEAD}export class Field {\n` +
				"\tlabel = 'a';\n\t#hidden = 'b';\n\tprotected kept = 'c';\n" +
				'\tWidget = (props: { title: string }) => null;\n' +
				'\tready(value: unknown): asserts value {}\n\tfail(): never { throw 1; }\n' +
				`\t*render(kind: number): Output {\n\t\treturn @switch (kind) { @case 1: { ${body} } };\n\t}\n}\n`;
			/** @type {Array<[name: string, source: string, errors: string[]]>} */
			const CASES = [
				['a member', method('const a = yield this.label; <p title={text(this.label) + a} />'), []],
				[
					'a member of another type',
					method('yield 1; <p title={number(this.label)} />'),
					['TS2345 __this.label'],
				],
				['a missing member', method('yield 1; <p title={this.missing} />'), ['TS2339 missing']],
				[
					'the value a yield resumes with',
					method('const a = yield this.label; <p title={text(a) + number(a)} />'),
					['TS2345 a'],
				],
				[
					'a private and a protected member',
					method('yield 1; <p title={text(this.#hidden) + text(this.kept)} />'),
					[],
				],
				[
					'a tag',
					method("yield 1; <><this.Widget title='a' /><this.Widget title={1}></this.Widget></>"),
					['TS2322 title'],
				],
				[
					'types',
					method(
						"yield 1; const a: this = this; const b: typeof this.label = a.label; const c: typeof this = a; const d: this['label'] = 1; <p title={b + c.label + d} />",
					),
					['TS2322 d'],
				],
				[
					'a type only',
					method('yield 1; const a: typeof this.label = 1; <p title={a} />'),
					['TS2322 a'],
				],
				[
					'a closure in a closure',
					method(
						'yield 1; <p>{@if (kind) { const a = yield this.label; <b title={number(a)}>{text(this.label)}</b> }}</p>',
					),
					['TS2345 a'],
				],
				[
					'a function or class with its own this',
					method(
						'yield this.label; class Own { a = 1; b = number(this.a); accessor c = this.a; d?: this; e() { return number(this.a); } static { text(this.name); } } ' +
							'const own = { a: 1, b() { return number(this.a); }, c: () => text(this.label) }; <p title={own.b() + own.c() + new Own().d?.b} />',
					),
					[],
				],
				[
					'a class with an overload and an abstract method that return this',
					method(
						'yield this.label; abstract class Own { a = 1; abstract b(): this; c(value: string): this; c(value: number): this; c(value: unknown): this { return this; } } ' +
							"const own = (value: Own) => number(value.b().c('').c(1).a); <p title={own.name} />",
					),
					[],
				],
				[
					'the heritage and the type parameters of a class, which have the enclosing this',
					method(
						'yield this.label; const base = <T,>() => class { got!: T; }; class Own<T = this> extends base<this>() { value!: T; } ' +
							'const own = new Own(); <p title={text(own.got.label) + number(own.value.label)} />',
					),
					['TS2345 own.value.label'],
				],
				[
					'an assertion method and one that returns never',
					method(
						'const a = (yield 1) as string | undefined; this.ready(a); const b = (yield 1) as string | undefined; if (!b) this.fail(); <p title={text(a) + text(b)} />',
					),
					[],
				],
				[
					'a property and an attribute named this',
					method(
						"yield this.label; const own = { this: (props: { 'on:this': string }) => null }; const same: typeof own.this = own.this; <own.this on:this={same.name} />",
					),
					[],
				],
				[
					'a place where TypeScript allows no this',
					method(
						'yield this.label; let a: { b: this }; let c: { d: typeof this.label }; class Own { [this.label]() {} } enum E { A = this.label.length } <p />',
					),
					[
						'TS2526 this',
						'TS2683 this',
						'TS2465 this',
						'TS2339 label',
						'TS2683 this',
						'TS2332 this',
					],
				],
				[
					'a static method',
					`${HEAD}export class Field {\n\tstatic label = 1;\n\tstatic *render(bag: object): Output {\n\t\treturn bag ? <input {...bag} ref={() => {}} title={text(this.label) + (yield 1)} /> : null;\n\t}\n}\n`,
					['TS2345 __this.label'],
				],
				[
					'a this parameter',
					`${HEAD}export function* render(this: { label: number }, bag: object): Output {\n\treturn bag ? <input {...bag} ref={() => {}} title={text(this.label) + (yield 1)} /> : null;\n}\n`,
					['TS2345 __this.label'],
				],
				[
					'no type for the enclosing this',
					`${HEAD}export function* render(bag: object): Output {\n\treturn bag ? <input {...bag} ref={() => {}} title={this.label + (yield this.other)} /> : null;\n}\n`,
					['TS2683 this', 'TS2683 this'],
				],
				[
					'no type for the enclosing this, with a directive',
					`${HEAD}export function* render(kind: number): Output {\n\treturn @switch (kind) { @case 1: {\n\t\tyield 1;\n\t\t// @ts-expect-error the caller sets it\n\t\tconst a = this.label;\n\t\t<p title={a} />\n\t} };\n}\n`,
					[],
				],
				[
					'a function that can have no type for this, with a directive',
					`${HEAD}declare const run: (fn: (kind: number) => Output) => void;\nrun(function* (kind) {\n\treturn @switch (kind) { @case 1: {\n\t\tyield 1;\n\t\t// @ts-expect-error the caller sets it\n\t\tconst a = this.label;\n\t\t<p title={a} />\n\t} };\n});\n`,
					[],
				],
				[
					'a method with a this parameter',
					`${HEAD}export class Field {\n\t*render(this: { label: number }, kind: number): Output {\n\t\treturn @switch (kind) { @case 1: { yield 1; <p title={text(this.label)} /> } };\n\t}\n}\n`,
					['TS2345 __this.label'],
				],
				[
					'the heritage of an interface, which has the enclosing this',
					method(
						'yield this.label; interface Box<T> { got: T } interface Own extends Box<this> { own: this } let own!: Own; <p title={number(own.got.label) + text(own.own.got.label)} />',
					),
					['TS2345 own.got.label'],
				],
				[
					'a this type in a static method',
					`${HEAD}export class Field {\n\tstatic *render(kind: number): Output {\n\t\treturn @switch (kind) { @case 1: { yield this.name; let a: this; <p /> } };\n\t}\n}\n`,
					['TS2526 this'],
				],
				[
					'a function that gets the type of this from where it is',
					`${HEAD}export const field: { label: number; render(kind: number): Output } = {\n\tlabel: 1,\n\trender: function* (kind) {\n\t\treturn @switch (kind) { @case 1: { yield 1; <p title={text(this.label)} /> } };\n\t},\n};\n`,
					['TS2345 __this.label'],
				],
			];
			const root = mkdtempSync(join(tmpdir(), 'tsrx-generator-this-'));
			try {
				const files = CASES.map(([name, source], index) => {
					const compiled = compile_source(source, true, IN_PLACE_PLATFORM);
					expect(compiled.errors, name).toEqual([]);
					const file = join(root, `Field${index}.tsx`);
					writeFileSync(file, compiled.code);
					return file;
				});
				const program = ts.createProgram({
					rootNames: files,
					options: {
						jsx: ts.JsxEmit.Preserve,
						module: ts.ModuleKind.ESNext,
						moduleResolution: ts.ModuleResolutionKind.Bundler,
						noEmit: true,
						skipLibCheck: true,
						strict: true,
						target: ts.ScriptTarget.ESNext,
						types: [],
					},
				});
				// Without the target's packages, these are about modules and JSX types.
				const UNRELATED = new Set([2307, 2875, 7026]);
				const reported = files.map((file) => {
					const source_file = /** @type {ts.SourceFile} */ (program.getSourceFile(file));
					return [
						...program.getSyntacticDiagnostics(source_file),
						...program.getSemanticDiagnostics(source_file),
					]
						.filter((diagnostic) => !UNRELATED.has(diagnostic.code))
						.map(({ code, start = 0, length = 0 }) => {
							return `TS${code} ${source_file.text.slice(start, start + length)}`;
						})
						.toSorted();
				});
				expect(CASES.map(([name], index) => [name, reported[index]])).toEqual(
					CASES.map(([name, , errors]) => [name, errors.toSorted()]),
				);
			} finally {
				rmSync(root, { recursive: true, force: true });
			}
		});

		it('names the parameter for this as nothing in the module is named (#261)', () => {
			const source =
				'const __this = 1;\n' +
				'export class Field {\n\tlabel = 1;\n' +
				'\t*render(kind: number) {\n' +
				'\t\treturn @switch (kind) { @case 1: { yield this.label; <p title={__this} /> } };\n' +
				'\t}\n}\n';
			const { code } = compile_source(source);
			expect(code).toContain('yield __this1.label');
			expect(code).toContain('title={__this}');
		});

		it('maps this to the parameter for it, without rename or coloring (#261)', () => {
			const source =
				'export class Field {\n\tWidget = () => null;\n' +
				'\t*render(kind: number) {\n' +
				'\t\treturn @switch (kind) { @case 1: { const a: this = yield this; <this.Widget /> } };\n' +
				'\t}\n}\n';
			const { code, mappings } = compile_source(source);
			const authored = [...source.matchAll(/\bthis\b/g)].map(({ index }) => index);
			expect(authored).toHaveLength(3);
			for (const offset of authored) {
				const features = mappings.filter(
					(mapping) => mapping.sourceOffsets[0] === offset && mapping.data.completion,
				);
				expect(features).toHaveLength(1);
				const [{ generatedOffsets, generatedLengths, lengths, data }] = features;
				expect(lengths).toEqual([4]);
				expect(code.slice(generatedOffsets[0]).startsWith('__this')).toBe(true);
				expect(generatedLengths).toEqual(['__this'.length]);
				const { navigation, semantic } = /** @type {any} */ (data);
				expect(navigation.shouldRename()).toBe(false);
				expect(semantic.shouldHighlight()).toBe(false);
			}
		});

		it('keeps the receiver of a JSX tag that reads this (#502)', () => {
			const { View } = run_module(
				compile_source(
					'export class View {\n' +
						'\tWidget = () => null;\n' +
						'\t*render() {\n' +
						"\t\treturn @if (true) { const message = yield 'ready'; <this.Widget message={message} /> };\n" +
						'\t}\n' +
						'}\n',
					false,
				),
			);
			const view = new View();
			const iterator = view.render();

			expect(iterator.next()).toEqual({ value: 'ready', done: false });
			const { value, done } = iterator.next('resumed');
			expect(done).toBe(true);
			expect(value.type).toBe(view.Widget);
			expect(value.props.message).toBe('resumed');
		});

		it('shares the enclosing arguments object with the generated generator (#264)', () => {
			const { makeInput } = run_module(
				compile_source(
					'export function* makeInput(label: string) {\n' +
						'\tconst original = arguments;\n' +
						"\tconst element = label ? <input {...{}} ref={() => {}} data-same={yield ({ arguments }).arguments === original} title={yield (arguments[0] = 'changed')} /> : null;\n" +
						'\treturn { element, label: arguments[0] };\n' +
						'}\n',
					false,
					IN_PLACE_PLATFORM,
				),
			);
			const iterator = makeInput('initial');

			expect(iterator.next()).toEqual({ value: true, done: false });
			expect(iterator.next('same').value).toBe('changed');
			const { value, done } = iterator.next('resumed');
			expect(done).toBe(true);
			expect(value.element.props).toMatchObject({ 'data-same': 'same', title: 'resumed' });
			expect(value.label).toBe('changed');
		});

		it.each([
			['the enclosing function', "\tconst __arguments = 'mine';\n\treturn @if (true) {", ''],
			['the branch', '\treturn @if (true) {', " const __arguments = 'mine';"],
		])(
			'reads a __arguments declared in %s as written, not as the arguments parameter (#264)',
			(_where, opening, declaration) => {
				const { g } = run_module(
					compile_source(
						'export function* g(label: string) {\n' +
							`${opening}${declaration} const x = yield 1; <div user={__arguments} first={arguments[0]} x={x} /> };\n` +
							'}\n',
						false,
					),
				);
				const iterator = g('initial');
				iterator.next();
				expect(iterator.next('resumed').value.props).toEqual({
					user: 'mine',
					first: 'initial',
					x: 'resumed',
				});
			},
		);

		it('renames only the references to the enclosing arguments (#264)', () => {
			const { g } = run_module(
				compile_source(
					'export function* g(label: string) {\n' +
						'\treturn @if (true) {\n' +
						'\t\tenum Key { arguments = 7 }\n' +
						'\t\tconst typed: { arguments: number } = { arguments: 3 };\n' +
						'\t\tconst x = yield Key.arguments;\n' +
						'\t\t<div key_value={Key.arguments} typed={typed.arguments} first={arguments[0]} x={x} />\n' +
						'\t};\n' +
						'}\n',
					false,
				),
			);
			const iterator = g('initial');

			expect(iterator.next().value).toBe(7);
			expect(iterator.next('resumed').value.props).toEqual({
				key_value: 7,
				typed: 3,
				first: 'initial',
				x: 'resumed',
			});
		});

		it('passes the enclosing arguments to a JSX tag that reads it (#264)', () => {
			const { g } = run_module(
				compile_source(
					'export function* g(components: { Widget: unknown }) {\n' +
						'\t(arguments as any).Widget = components.Widget;\n' +
						"\treturn @if (true) { const value = yield 'ready'; <arguments.Widget value={value} /> };\n" +
						'}\n',
					false,
				),
			);
			const Widget = () => null;
			const iterator = g({ Widget });
			iterator.next();
			const { value } = iterator.next('resumed');

			expect(value.type).toBe(Widget);
			expect(value.props.value).toBe('resumed');
		});

		it.each([
			[
				'@switch case',
				'@switch (1) { @case 1: { const title = yield* prompts(); <div>{title}</div> } }',
			],
			['@if branch', '@if (true) { const title = yield* prompts(); <div>{title}</div> }'],
		])(
			'delegates to an async iterable from a closure in an async generator (%s, #265)',
			async (_name, directive) => {
				const compiled = compile_source(
					"async function* prompts() { yield 'question'; return 'answer'; }\n" +
						`export async function* sample() { return ${directive}; }\n`,
					false,
				);
				expect(compiled.errors).toEqual([]);
				expect(compiled.code).toContain('yield* (async function* () {');

				const iterator = run_module(compiled).sample();
				expect(await iterator.next()).toEqual({ value: 'question', done: false });
				const { value, done } = await iterator.next();
				expect(done).toBe(true);
				expect(value).toMatchObject({ type: 'div', props: { children: ['answer'] } });
			},
		);

		it('awaits a closure that holds an await using declaration (#501)', async () => {
			const compiled = compile_source(
				'export async function App({ resource }: { resource: AsyncDisposable | null }) @{\n' +
					'\t<div>\n' +
					'\t\t@if (resource) {\n' +
					'\t\t\tawait using handle = resource;\n' +
					'\t\t\t<span>{String(handle)}</span>\n' +
					'\t\t}\n' +
					'\t</div>\n' +
					'}\n',
				false,
			);
			expect(compiled.errors).toEqual([]);
			expect(compiled.code).toContain('await (async () => {');

			/** @type {string[]} */
			const disposed = [];
			const resource = {
				[Symbol.asyncDispose]: async () => disposed.push('resource'),
				toString: () => 'handle',
			};
			const element = await run_module(compiled).App({ resource });
			expect(disposed).toEqual(['resource']);
			expect(element).toMatchObject({
				type: 'div',
				props: { children: [{ type: 'span', props: { children: ['handle'] } }] },
			});
		});

		it('delegates to a closure made both async and a generator without awaiting it', () => {
			const source = generator_module(
				'return props.show ? <text ref={props.nodeRef} {...props.rest} data-label={yield await props.rows[0]} /> : null;',
			)
				.replace('export function* chart', 'export async function* chart')
				.replace('Generator<', 'AsyncGenerator<');
			const compiled = compile_source(source, false, IN_PLACE_PLATFORM);
			expect(compiled.errors).toEqual([]);
			expect(compiled.code).toContain('? yield* (async function* () {');
			expect(compiled.code).not.toContain('await (');
		});

		it('reports super in a closure that becomes a generator at the authored super', () => {
			const source =
				REF_SPREAD_PROPS_TYPE +
				'class Base { get label() { return 1; } }\n' +
				'export class Chart extends Base {\n' +
				'\t*render(props: Props) {\n' +
				'\t\treturn props.show ? <text ref={props.nodeRef} {...props.rest} data-label={yield super.label} /> : null;\n' +
				'\t}\n' +
				'}\n';
			const compiled = compile_source(source, true);
			expect(compiled.errors.map((error) => [error.message, error.pos])).toEqual([
				[expect.stringContaining('does not support `super` here'), source.indexOf('super.label')],
			]);
		});

		it('reports a yield in a @for body at the authored yield', () => {
			const source = generator_module(
				'return <svg>{@for (const row of props.rows) { <text data-label={yield row} /> }}</svg>;',
			);
			const compiled = compile_source(source, true);
			expect(compiled.errors.map((error) => [error.message, error.pos])).toEqual([
				[expect.stringContaining('does not support `yield` here'), source.indexOf('yield row')],
			]);
		});
	});
});
