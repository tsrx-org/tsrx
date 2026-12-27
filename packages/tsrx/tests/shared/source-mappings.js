import { decode } from '@jridgewell/sourcemap-codec';
import { isCodeActionsEnabled, isDiagnosticsEnabled, isRenameEnabled } from '@volar/language-core';
import { SourceMap } from '@volar/source-map';
import ts from 'typescript';
import { walk } from 'zimmerframe';
import { assert, describe, expect, it } from 'vitest';
import { builders as b, DIAGNOSTIC_CODES, identifier_to_jsx_name, parseModule } from '@tsrx/core';
import { TSRX_ERRORS } from '../../src/diagnostics.js';
import { assert_type } from './node-types.js';
import {
	build_line_offsets,
	build_source_line_offsets,
	build_src_to_gen_map,
	find_exact_mapping,
	get_generated_position,
	offset_to_line_col,
} from '../../src/source-map-utils.js';

/** @import { CodeMapping, SourceMappingHarness } from '../../types/index' */

/** @type {Map<string, ts.SourceFile | undefined>} */
const lib_source_files = new Map();

/**
 * TypeScript's errors on a compiled module, with the ES library and without
 * resolving its imports (TS2307), which the targets' packages provide.
 *
 * @param {string} code
 * @returns {string[]}
 */
function output_type_errors(code) {
	return type_diagnostics(code, '/output.tsx').map(
		(diagnostic) =>
			`TS${diagnostic.code} ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
	);
}

/**
 * TypeScript's diagnostics on a module, a `.tsx` or a `.ts` file by its name,
 * with the ES library and without resolving its imports (TS2307).
 *
 * @param {string} code
 * @param {string} file_name
 * @param {ts.CompilerOptions} [extra_options]
 * @returns {ts.Diagnostic[]}
 */
export function type_diagnostics(code, file_name, extra_options = {}) {
	/** @type {ts.CompilerOptions} */
	const options = {
		...extra_options,
		target: ts.ScriptTarget.ESNext,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		lib: ['lib.esnext.d.ts'],
		jsx: ts.JsxEmit.Preserve,
		types: [],
		noEmit: true,
	};
	const host = ts.createCompilerHost(options);
	const get_source_file = host.getSourceFile.bind(host);
	const file_exists = host.fileExists.bind(host);
	host.fileExists = (name) => name === file_name || file_exists(name);
	host.getSourceFile = (name, version, on_error, create) => {
		if (name === file_name) {
			const kind = file_name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
			return ts.createSourceFile(name, code, version, true, kind);
		}
		if (!lib_source_files.has(name)) {
			lib_source_files.set(name, get_source_file(name, version, on_error, create));
		}
		return lib_source_files.get(name);
	};
	return ts
		.getPreEmitDiagnostics(ts.createProgram([file_name], options, host))
		.filter((diagnostic) => diagnostic.file?.fileName === file_name && diagnostic.code !== 2307);
}

/**
 * The source after a TypeScript rename at `generated_offset` in a compiled
 * module, with each edit mapped back as Volar maps it.
 *
 * @param {string} code
 * @param {CodeMapping[]} mappings
 * @param {string} source
 * @param {number} generated_offset
 * @param {Array<[start: number, end: number]>} [unchecked] ranges that can have no source
 * @returns {string}
 */
export function rename_in_source(code, mappings, source, generated_offset, unchecked = []) {
	const file_name = '/output.tsx';
	/** @type {ts.CompilerOptions} */
	const options = {
		target: ts.ScriptTarget.ESNext,
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		lib: ['lib.esnext.d.ts'],
		jsx: ts.JsxEmit.Preserve,
		types: [],
		noEmit: true,
	};
	const service = ts.createLanguageService({
		getScriptFileNames: () => [file_name],
		getScriptVersion: () => '1',
		getScriptSnapshot: (name) => {
			const text = name === file_name ? code : ts.sys.readFile(name);
			return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
		},
		getCurrentDirectory: () => '/',
		getCompilationSettings: () => options,
		getDefaultLibFileName: (settings) => ts.getDefaultLibFilePath(settings),
		fileExists: (name) => name === file_name || ts.sys.fileExists(name),
		readFile: (name) => (name === file_name ? code : ts.sys.readFile(name)),
	});
	const map = new SourceMap(mappings);
	const locations =
		service.findRenameLocations(file_name, generated_offset, false, false, {
			providePrefixAndSuffixTextForRename: true,
		}) ?? [];
	/** @type {Map<number, { start: number, end: number, text: string }>} */
	const edits = new Map();
	for (const location of locations) {
		const start = location.textSpan.start;
		const [edit] = [
			...map.toSourceRange(start, start + location.textSpan.length, true, isRenameEnabled),
		];
		// An editor leaves out what it can't map, as TypeScript's `findRenameLocations` in Volar.
		if (!edit && unchecked.some(([from, to]) => from <= start && start < to)) continue;
		assert(edit, `edit at ${start} maps to the source`);
		// It also makes one edit of two at the same place.
		edits.set(edit[0], {
			start: edit[0],
			end: edit[1],
			text: `${location.prefixText ?? ''}renamed${location.suffixText ?? ''}`,
		});
	}
	let result = source;
	for (const edit of [...edits.values()].sort((a, b) => b.start - a.start)) {
		result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
	}
	return result;
}

/**
 * Tests for `compile_to_volar_mappings`
 * @param {SourceMappingHarness} harness
 */
export function runSharedSourceMappingTests({
	compile,
	compile_to_volar_mappings,
	name,
	rejectsComponentAwait,
	rejectsTemplateYield = false,
	rejectsTemplateAwait = false,
}) {
	describe(`[${name}] source line endings outside templates`, () => {
		it.each([
			['CR', 'const a = 1;\rexport const b = a + 1;\r'],
			['LS', 'const a = 1;\u2028export const b = a + 1;\u2028'],
			['PS', 'const a = 1;\u2029export const b = a + 1;\u2029'],
			['LS in string', 'const a = "left\u2028right"; export const b = a + 1;'],
			['PS in string', 'const a = "left\u2029right"; export const b = a + 1;'],
		])('maps identifiers after %s', (_, source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const text of ['b =', 'a +']) {
				const mapping = find_exact_mapping(
					result.mappings,
					source.indexOf(text),
					result.code.indexOf(text),
					1,
				);
				expect(mapping?.data.verification).toBe(true);
				expect(mapping?.data.completion).toBe(true);
			}
		});
	});

	describe(`[${name}] classes in an element with scoped styles`, () => {
		it('keeps each class as written, so it is checked as in any other element', () => {
			const source = `import { theme } from './theme.tsrx';
export function App(props) @{
	const Part = props.part;
	<>
		<style apply={theme}>p { color: red; }</style>
		<p class={props.value} />
		<{Part} class={{ red: props.on }} />
		<{Part} id="bare" />
	</>
}
`;
			const { code, errors, mappings } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(errors).toEqual([]);
			expect(code).not.toMatch(/tsrx-[0-9a-f]{8}/);
			expect(code).toContain('<p class={props.value} />');
			expect(code).toContain('class={{ red: props.on }}');
			expect(code).toMatch(/id="bare"\s*\/>/);
			// The applied theme is still checked, in the block.
			expect(code).toContain('theme.$class');
			const value = 'value';
			const mapping = find_exact_mapping(
				mappings,
				source.indexOf('props.value') + 'props.'.length,
				code.indexOf('props.value') + 'props.'.length,
				value.length,
			);
			expect(mapping?.data.verification).toBe(true);
		});
	});

	describe(`[${name}] template text mappings`, () => {
		it.each([
			'const style = css`color: ${theme+size}; padding: ${size}px;`;',
			'const style = css`color: ${theme    +    size}; padding: ${size}px;`;',
			'const style = css`before ${@{ const x = theme; <span>{x}</span> }} after`;',
			'const style = css`same${css`same${x+y}same`}same${x}same`;',
			'const style = css`${value}${other}`; const empty = css``;',
			'const é = "😀";\r\nconst style = css`😀\r\n${x+y}\r\nnext${z}\\n\\`\\${literal}\\u{invalid}`;',
			'const style = css`😀\r${x+y}\u2028next${z}\u2029last`;\rconsume(style);',
		])('maps every literal token independently in %s', (source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const generated = ts.createSourceFile(
				'App.tsx',
				result.code,
				ts.ScriptTarget.Latest,
				true,
				ts.ScriptKind.TSX,
			);
			/** @type {Array<[number, number]>} */
			const generated_tokens = [];
			/** @param {ts.Node} node */
			function collect(node) {
				if (
					ts.isNoSubstitutionTemplateLiteral(node) ||
					ts.isTemplateHead(node) ||
					ts.isTemplateMiddle(node) ||
					ts.isTemplateTail(node)
				) {
					generated_tokens.push([node.getStart(generated), node.end]);
				}
				ts.forEachChild(node, collect);
			}
			collect(generated);
			let count = 0;
			walk(result.sourceAst, null, {
				TemplateElement(node) {
					assert(node.start !== undefined && node.end !== undefined);
					const start = node.start - 1;
					const end = node.end + (node.tail ? 1 : 2);
					const text = source.slice(start, end);
					const mapping = result.mappings.find(
						(mapping) =>
							mapping.sourceOffsets[0] === start &&
							mapping.lengths[0] === end - start &&
							mapping.generatedLengths[0] === end - start &&
							result.code.slice(
								mapping.generatedOffsets[0],
								mapping.generatedOffsets[0] + end - start,
							) === text,
					);
					assert(mapping, `Exact mapping for ${JSON.stringify(text)} at ${start}`);
					expect(generated_tokens).toContainEqual([
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + end - start,
					]);
					count++;
				},
			});
			expect(count).toBeGreaterThan(0);
		});
	});

	describe(`[${name}] platform-specialized source mappings`, () => {
		it('maps only the selected branch and keeps its authored block location', () => {
			const source = `if (import.meta.env.platform.web) {
	const inactive_web_value = window.innerWidth;
} else {
	const active_native_value = nativeHost.width;
	consume(active_native_value);
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', {
				loose: true,
				platform: 'ios',
			});
			const inactive_start = source.indexOf('inactive_web_value');
			const inactive_end = source.indexOf('}', inactive_start);
			const selected_block_start = source.indexOf('{', source.indexOf('else'));

			expect(result.code).not.toContain('inactive_web_value');
			expect(result.code).toContain('active_native_value');
			expect(result.sourceAst.body[0].type).toBe('BlockStatement');
			expect(result.sourceAst.body[0].start).toBe(selected_block_start);
			expect(
				result.mappings.some((mapping) => {
					const start = mapping.sourceOffsets[0];
					return start >= inactive_start && start < inactive_end;
				}),
			).toBe(false);
		});

		it('omits embedded CSS and script regions from the discarded branch', () => {
			const source = `if (import.meta.env.platform.web) {
	function Web() @{ <><style>.web-only { color: red; }</style><script>const webScript = 1;</script><div class="web-only" /></> }
} else {
	function Native() @{ <><style>.native-only { color: blue; }</style><script>const nativeScript = 1;</script><div class="native-only" /></> }
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', {
				loose: true,
				platform: 'android',
			});
			const css_contents = result.cssMappings.map((mapping) => mapping.data.customData.content);

			expect(css_contents.join('\n')).not.toContain('web-only');
			expect(css_contents.join('\n')).toContain('native-only');
			const script_contents = result.scriptMappings.map(
				(mapping) => mapping.data.customData.content,
			);
			expect(script_contents.join('\n')).not.toContain('webScript');
			expect(script_contents.join('\n')).toContain('nativeScript');
		});
	});

	describe(`[${name}] shared TypeScript editor diagnostics`, () => {
		it.each(['Value extends { id: string }', 'Value = string', 'Value,'])(
			'accepts an unambiguous generic arrow (%s)',
			(parameter) => {
				const source = `export const identity = <${parameter}>(value: Value) => value;`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				expect(result.errors).toEqual([]);
			},
		);

		// A type parameter's name is an Identifier (#873), mapped to itself
		it.each([
			['export function C<const T extends string>(x: T) @{\n\t<div>{x}</div>\n}', 'T extends'],
			['export type M<X> = { [K in keyof X]: X[K] };', 'K in'],
			['export type I<X> = X extends Array<infer U> ? U : never;', 'U>'],
		])('maps the type parameter name in %j', (source, marker) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const offset = source.indexOf(marker);
			const mapping = result.mappings.find(
				(/** @type {any} */ m) => m.sourceOffsets[0] === offset && m.lengths[0] === 1,
			);
			if (!mapping) throw new Error(`No mapping for ${marker}`);
			const generated = mapping.generatedOffsets[0];
			expect(result.code.slice(generated, generated + 1)).toBe(source[offset]);
		});

		it('reports the trailing-comma diagnostic for a lone type parameter, which reads as a tag', () => {
			const result = compile_to_volar_mappings(
				'export const identity = <Value>(value: Value) => value;',
				'App.tsrx',
				{ loose: true },
			);
			expect(result.errors).toEqual([
				expect.objectContaining({
					code: TSRX_ERRORS.UNCLOSED_TAG_GENERIC_ARROW.code,
					message: expect.stringContaining('`<Value,>'),
				}),
			]);
		});

		it.each([' ', '\n\t'])(
			'maps the whole typed destructuring default with whitespace %j',
			(whitespace) => {
				const source = `const EMPTY_ARRAY: readonly unknown[] = [];
export function List({ items =${whitespace}EMPTY_ARRAY as string[] }: { items?: string[] }) {
	return <span>{items.join(',')}</span>;
}`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				expect(result.errors).toEqual([]);
				const start = source.indexOf('items =');
				const end = source.indexOf('[]', start) + 2;
				const mapping = result.mappings.find((mapping) =>
					mapping.sourceOffsets.some(
						(offset, index) => offset === start && mapping.lengths[index] === end - start,
					),
				);
				assert(mapping, 'The whole typed default must retain its diagnostic mapping');
				expect(mapping.data.verification).toBe(true);
				const index = mapping.sourceOffsets.indexOf(start);
				const generated_start = mapping.generatedOffsets[index];
				const generated_length = mapping.generatedLengths?.[index] ?? mapping.lengths[index];
				expect(
					result.code
						.slice(generated_start, generated_start + generated_length)
						.replace(/\s+/g, ' '),
				).toBe(source.slice(start, end).replace(/\s+/g, ' '));
			},
		);
	});

	describe(`[${name}] await in lowered template bodies (#145)`, () => {
		/** @type {Record<string, string>} */
		const SOURCES = {
			'@for body': `export async function App({ items }: { items: number[] }) @{
	@for (const item of items; index i) {
		const value = await load(item);
		<p>{i}{value}{await load(item)}</p>
	}
}`,
			'@for head default (#224)': `export async function App({ rows }: { rows: number[][] }) @{
	@for (const [item = await load(0)] of rows; index i) {
		<p>{i}{item}</p>
	}
}`,
			'@empty body': `export async function App({ items }: { items: number[] }) @{
	@for (const item of items) {
		<p>{item}</p>
	} @empty {
		<p>{await load(0)}</p>
	}
}`,
			'nested @for': `export async function App({ rows }: { rows: number[][] }) @{
	@for (const row of rows) {
		@for (const item of row) {
			<p>{await load(item)}</p>
		}
	}
}`,
			'@switch case': `export async function App({ kind }: { kind: string }) @{
	@switch (kind) {
		@case 'a': {
			const value = await load(1);
			<p>{value}</p>
		}
	}
}`,
			'@if branch with setup statements': `export async function App({ ok }: { ok: boolean }) @{
	@if (ok) {
		const value = await load(1);
		<p>{value}</p>
	}
}`,
		};

		if (rejectsComponentAwait) {
			it.each(Object.keys(SOURCES))('rejects an await in the %s', (label) => {
				expect(() => compile(SOURCES[label], 'App.tsrx')).toThrow(/await/);
			});

			/** @type {Record<string, string>} */
			const REJECTED_SOURCES = {
				...SOURCES,
				'@catch body': `export async function App() @{
	@try {
		<p>ok</p>
	} @catch (error) {
		<p>{await load(error)}</p>
	}
}`,
				'@for await directive': `export async function App({ items }: { items: AsyncIterable<number> }) @{
	<ul>
		@for await (const item of items) {
			<li>{item}</li>
		}
	</ul>
}`,
				'component body and @for body': `export async function App({ items }: { items: number[] }) @{
	const first = await load(0);
	<ul>
		@for (const item of items) {
			<li title={await load(item)}>{first}</li>
		}
	</ul>
}`,
			};

			// #980: the target's own component check and the shared check for an
			// `await` in a callback reported the same `await` twice.
			it.each(Object.keys(REJECTED_SOURCES))(
				'reports each await in the %s once, with one message',
				(label) => {
					const source = REJECTED_SOURCES[label];
					const awaits = [...source.matchAll(/\bawait\b/g)].map((match) => match.index);
					for (const { errors } of [
						compile(source, 'App.tsrx', { collect: true }),
						compile_to_volar_mappings(source, 'App.tsrx'),
					]) {
						// The first `await` keyword in each error's range; a `@for await`
						// error may start at the directive.
						expect(
							errors.map((error) => [
								error.code,
								(error.pos ?? 0) + source.slice(error.pos, error.end).indexOf('await'),
							]),
						).toEqual(awaits.map((start) => [DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED, start]));
						expect(new Set(errors.map((error) => error.message)).size).toBe(1);
					}
				},
			);

			it.each([
				['an event handler', '<button onClick={async () => { await load(0); }} />'],
				['a body function', '<>{(async () => { await load(0); })()}</>'],
				[
					'an @for body handler',
					'<ul>@for (const item of [1]) { <li onClick={async () => { await load(item); }} /> }</ul>',
				],
			])('allows an await in a nested function in %s', (_label, output) => {
				const source = `export function App() @{ ${output} }`;
				expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([]);
				expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
			});
			return;
		}

		it.each(Object.keys(SOURCES))('emits valid async output for the %s', (label) => {
			const { code } = compile(SOURCES[label], 'App.tsrx');
			expect(() =>
				parseModule(code, 'App.tsx', { preserveParens: true, errors: [], comments: [] }),
			).not.toThrow();
		});

		it.each(Object.keys(SOURCES))('maps the authored await keywords in the %s', (label) => {
			const source = SOURCES[label];
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const match of source.matchAll(/\bawait\b/g)) {
				const generated = result.mappings.flatMap((mapping) =>
					mapping.sourceOffsets.flatMap((offset, index) =>
						offset === match.index && mapping.lengths[index] === 5
							? [
									result.code.slice(
										mapping.generatedOffsets[index],
										mapping.generatedOffsets[index] + 5,
									),
								]
							: [],
					),
				);
				expect(generated, `await at ${match.index}`).toContain('await');
			}
		});

		it('walks the loop body one item at a time', () => {
			const { code } = compile(SOURCES['@for body'], 'App.tsrx');
			expect(code).toContain('await __map_iterable_async(items, async (item, i) =>');
			expect(code).not.toContain('map_iterable as __map_iterable');
		});

		it('reports an await in a @catch body at the authored await', () => {
			const source = `export async function App() @{
	@try {
		<p>ok</p>
	} @catch (error) {
		<p>{await load(error)}</p>
	}
}`;
			expect(() => compile(source, 'App.tsrx')).toThrow(/does not support `await` here/);
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors.map((error) => [error.message, error.pos])).toEqual([
				[expect.stringContaining('does not support `await` here'), source.indexOf('await')],
			]);
		});
	});

	describe(`[${name}] await outside the output's children and statement bodies (#1201)`, () => {
		/** @type {Record<string, string>} */
		const SOURCES = {
			'root element attribute': `export async function App(props: { p: Promise<string> }) @{
	<div title={await props.p} />
}`,
			'root element attribute before a child': `export async function App(props: { p: Promise<string> }) @{
	<div title={await props.p}>{await props.p}</div>
}`,
			'if test': `export async function App(props: { p: Promise<boolean> }) @{
	let label = 'no';
	if (await props.p) {
		label = 'yes';
	}
	<div>{label}</div>
}`,
			'switch discriminant and case test': `export async function App(props: { p: Promise<number> }) @{
	let label = 'other';
	switch (await props.p) {
		case await props.p:
			label = 'same';
	}
	<div>{label}</div>
}`,
			'catch parameter default': `export async function App(props: { p: Promise<string> }) @{
	let label = 'ok';
	try {
		label = String(props.p);
	} catch ({ message = await props.p }) {
		label = message;
	}
	<div>{label}</div>
}`,
			'await using declaration': `declare const res0: AsyncDisposable & { name: string };
export async function App() @{
	await using res = res0;
	<div>{res.name}</div>
}`,
			'for (await using …) head': `export async function App(props: { items: (AsyncDisposable & { name: string })[] }) @{
	let name = '';
	for (await using res of props.items) {
		name = res.name;
	}
	<div>{name}</div>
}`,
		};

		/**
		 * An `await using` in a part of the template that renders through a
		 * generated callback, which a target with async components awaits.
		 * @type {Record<string, string>}
		 */
		const CALLBACK_SOURCES = {
			'@for body': `export async function App(props: { items: (AsyncDisposable & { name: string })[] }) @{
	<ul>
		@for (const item of props.items) {
			await using res = item;
			<li>{res.name}</li>
		}
	</ul>
}`,
			'@if body with setup statements': `export async function App(props: { ok: boolean; res: AsyncDisposable & { name: string } }) @{
	<div>
		@if (props.ok) {
			await using res = props.res;
			<p>{res.name}</p>
		}
	</div>
}`,
			'@switch case': `export async function App(props: { kind: number; res: AsyncDisposable & { name: string } }) @{
	<div>
		@switch (props.kind) {
			@case 1: {
				await using res = props.res;
				<p>{res.name}</p>
			}
		}
	</div>
}`,
			'@for body, as a for (await using …) head': `export async function App(props: { rows: (AsyncDisposable & { name: string })[][] }) @{
	<ul>
		@for (const row of props.rows) {
			let name = '';
			for (await using res of row) {
				name = res.name;
			}
			<li>{name}</li>
		}
	</ul>
}`,
		};

		// A callback the target calls itself can't be awaited.
		const CATCH_SOURCE = `export async function App(props: { res: AsyncDisposable & { name: string } }) @{
	@try {
		<p>ok</p>
	} @catch (error) {
		await using res = props.res;
		<p>{res.name}</p>
	}
}`;

		if (rejectsComponentAwait) {
			/** @type {Record<string, string>} */
			const REJECTED_SOURCES = {
				...SOURCES,
				...Object.fromEntries(
					Object.entries(CALLBACK_SOURCES).map(([label, source]) => [
						`await using in the ${label}`,
						source,
					]),
				),
				'await using in the @catch body': CATCH_SOURCE,
			};
			it.each(Object.keys(REJECTED_SOURCES))('reports each await in the %s once', (label) => {
				const source = REJECTED_SOURCES[label];
				const awaits = [...source.matchAll(/\bawait\b/g)].map((match) => match.index);
				expect(() => compile(source, 'App.tsrx')).toThrow(
					expect.objectContaining({
						code: DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED,
						pos: awaits[0],
					}),
				);
				for (const { errors } of [
					compile(source, 'App.tsrx', { collect: true }),
					compile_to_volar_mappings(source, 'App.tsrx'),
				]) {
					expect(errors.map((error) => [error.code, error.pos])).toEqual(
						awaits.map((start) => [DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED, start]),
					);
				}
			});

			it.each([
				['a root element attribute', '<div onClick={async () => { await load(0); }} />'],
				[
					'an if test',
					`@{
	let label = 'no';
	if ((async () => await load(0))()) label = 'yes';
	<div>{label}</div>
}`,
				],
				[
					'an await using declaration',
					`@{
	const read = async (res: AsyncDisposable) => {
		await using held = res;
	};
	<div>{String(read)}</div>
}`,
				],
			])('allows an await in a nested function in %s', (_label, output) => {
				const source = `export function App() @{ ${output} }`;
				expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([]);
				expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
			});
			return;
		}

		it.each(Object.keys(SOURCES))('accepts the await in the %s', (label) => {
			const source = SOURCES[label];
			const result = compile(source, 'App.tsrx', { collect: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain('async function App');
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
		});

		// The callback holding it wasn't made async, so its output failed with
		// TS2852: 'await using' statements are only allowed within async functions.
		it.each(Object.keys(CALLBACK_SOURCES))(
			'makes the callback holding an await using in the %s async',
			(label) => {
				const source = CALLBACK_SOURCES[label];
				for (const result of [
					compile(source, 'App.tsrx', { collect: true }),
					compile_to_volar_mappings(source, 'App.tsrx'),
				]) {
					expect(result.errors).toEqual([]);
					expect(output_type_errors(result.code), result.code).toEqual([]);
				}
			},
		);

		it('reports an await using in a @catch body like an await', () => {
			const error = expect.objectContaining({
				code: DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED,
				pos: CATCH_SOURCE.indexOf('await'),
			});
			expect(() => compile(CATCH_SOURCE, 'App.tsrx')).toThrow(error);
			expect(compile(CATCH_SOURCE, 'App.tsrx', { collect: true }).errors).toEqual([error]);
			expect(compile_to_volar_mappings(CATCH_SOURCE, 'App.tsrx').errors).toEqual([error]);
		});
	});

	describe(`[${name}] yield in lowered expressions (#246)`, () => {
		/** @type {Record<string, string>} */
		const SOURCES = {
			'host spread beside a ref in a ternary arm': `export function* makeInput(enabled: boolean) {
	return enabled ? <input {...{}} ref={() => {}} title={yield 'title'} /> : null;
}`,
			'host spread beside a ref in a logical operand': `export function* makeInput(fallback: unknown) {
	return fallback || <input {...{}} ref={() => {}} title={yield 'title'} />;
}`,
			'@switch case': `export function* makeLabel(kind: number) {
	return <p>{@switch (kind) { @case 1: { <span title={yield 'title'} /> } }}</p>;
}`,
		};

		// Solid and Vue report some of these as TSRX2034 (#259); their own tests
		// say which.
		it.skipIf(rejectsTemplateYield).each(Object.keys(SOURCES))(
			'keeps the yield inside a generator for the %s',
			(label) => {
				const runtime = compile(SOURCES[label], 'App.tsrx').code;
				const type_only = compile_to_volar_mappings(SOURCES[label], 'App.tsrx', { loose: true });
				expect(type_only.errors).toEqual([]);
				for (const code of [runtime, type_only.code]) {
					expect(() =>
						parseModule(code, 'App.tsx', { preserveParens: true, errors: [], comments: [] }),
					).not.toThrow();
				}
			},
		);

		it.each(Object.keys(SOURCES))('maps the yielded value in the %s', (label) => {
			const source = SOURCES[label];
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const offset = source.indexOf("'title'");
			const generated = result.mappings.flatMap((mapping) =>
				mapping.sourceOffsets.flatMap((source_offset, index) =>
					source_offset === offset
						? [
								result.code.slice(
									mapping.generatedOffsets[index],
									mapping.generatedOffsets[index] + mapping.lengths[index],
								),
							]
						: [],
				),
			);
			expect(generated).toContain("'title'");
		});

		it('reports a yield in a @for body at the authored yield', () => {
			const source = `export function* makeList(items: string[]) {
	return <ul>{@for (const item of items) { <li title={yield item} /> }}</ul>;
}`;
			expect(() => compile(source, 'App.tsrx')).toThrow(/does not support `yield` here/);
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors.map((error) => [error.message, error.pos])).toEqual([
				[expect.stringContaining('does not support `yield` here'), source.indexOf('yield')],
			]);
		});
	});

	describe(`[${name}] yield in a template (#259)`, () => {
		/** @type {Record<string, string>} */
		const SOURCES = {
			'attribute value': `export function* field(bag: { title: string }) {
	return <input title={yield bag.title} />;
}`,
			'attribute value, as yield*': `export function* field(bag: { titles: () => Generator<string, string> }) {
	return <input title={yield* bag.titles()} />;
}`,
			child: `export function* field(bag: { text: string }) {
	return <p>{yield bag.text}</p>;
}`,
			'child, as yield*': `export function* field(bag: { texts: () => Generator<string, string> }) {
	return <p>{yield* bag.texts()}</p>;
}`,
			'spread attribute': `export function* field(bag: { attrs: object }) {
	return <input {...(yield bag.attrs)} />;
}`,
			'component prop and spread': `export function* field(bag: { title: string; attrs: object }, Comp: any) {
	return <Comp title={yield bag.title} {...(yield bag.attrs)} />;
}`,
			'attribute and child, in source order': `export function* field(bag: { title: string; text: string }) {
	return <p title={yield bag.title}>{yield bag.text}</p>;
}`,
			'@{ … } output': `export function* field(bag: { title: string }) @{
	<input title={yield bag.title} />
}`,
			'@if test': `export function* field(bag: { ok: boolean }) @{
	<div>
		@if (yield bag.ok) {
			<p>yes</p>
		}
	</div>
}`,
			'@for iterable': `export function* field(bag: { items: string[] }) @{
	<ul>
		@for (const item of yield bag.items) {
			<li>{item}</li>
		}
	</ul>
}`,
			'@if body with setup statements': `export function* field(bag: { ok: boolean; text: string }) @{
	<div>
		@if (bag.ok) {
			const text = yield bag.text;
			<p>{text}</p>
		}
	</div>
}`,
		};

		/** @type {Record<string, string>} */
		const ALLOWED = {
			'a nested generator function': `export function* field(bag: { title: string }) {
	return <input title={[...(function* () { yield bag.title; })()].join()} />;
}`,
			"the setup statements of the function's @{ … } body": `export function* field(bag: { title: string }) @{
	const title = yield bag.title;
	<input title={title} />
}`,
			'a statement before the element': `export function* field(bag: { title: string }) {
	const title = yield bag.title;
	return <input title={title} />;
}`,
		};

		// Solid's and Vue's compilers evaluate some of these in effects; their
		// own tests say which TSRX reports.
		if (!rejectsTemplateYield) {
			it.each(Object.keys(SOURCES))('accepts the yield in the %s', (label) => {
				const source = SOURCES[label];
				const result = compile(source, 'App.tsrx', { collect: true });
				expect(result.errors).toEqual([]);
				expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
				expect(() =>
					parseModule(result.code, 'App.tsx', { preserveParens: true, errors: [], comments: [] }),
				).not.toThrow();
			});
		}

		it.each(Object.keys(ALLOWED))('allows a yield in %s', (label) => {
			const source = ALLOWED[label];
			expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([]);
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
		});
	});

	describe(`[${name}] await in a plain async function's template (#1370)`, () => {
		/** @param {string} output */
		const block = (
			output,
		) => `export async function label(load: () => Promise<string>, ok: boolean, items: string[]) {
	const out = @{
		${output}
	};
	return out;
}`;

		/** @type {Record<string, string>} */
		const SOURCES = {
			child: block('<p>{await load()}</p>'),
			'attribute value': block('<p title={await load()} />'),
			'fragment child': block('<>{await load()}</>'),
			'@if body in an element': block(`<div>
			@if (ok) {
				<p>{await load()}</p>
			}
		</div>`),
			'setup statements of an @if body in an element': block(`<div>
			@if (ok) {
				const text = await load();
				<p>{text}</p>
			}
		</div>`),
			'@switch case in an element': block(`<div>
			@switch (ok) {
				@case true: {
					<p>{await load()}</p>
				}
			}
		</div>`),
			'@for body in an element': block(`<ul>
			@for (const item of items) {
				const text = await load();
				<li>{text}</li>
			}
		</ul>`),
		};

		/** @type {Record<string, string>} */
		const ALLOWED = {
			'the setup statements before the output': block(`const text = await load();
		<p>{text}</p>`),
			'a nested async function': block('<button onClick={async () => { await load(); }} />'),
		};

		// Solid's and Vue's compilers evaluate these in effects, getters or
		// callbacks.
		if (rejectsTemplateAwait) {
			it.each(Object.keys(SOURCES))('reports the await in the %s', (label) => {
				const source = SOURCES[label];
				for (const { errors } of [
					compile(source, 'App.tsrx', { collect: true }),
					compile_to_volar_mappings(source, 'App.tsrx'),
				]) {
					expect(errors.map((error) => [error.code, error.pos])).toEqual([
						[DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED, source.indexOf('await')],
					]);
				}
			});
		} else {
			it.each(Object.keys(SOURCES))('accepts the await in the %s', (label) => {
				const source = SOURCES[label];
				const result = compile(source, 'App.tsrx', { collect: true });
				expect(result.errors).toEqual([]);
				expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
				expect(result.code).toContain('await load()');
				expect(() =>
					parseModule(result.code, 'App.tsx', { preserveParens: true, errors: [], comments: [] }),
				).not.toThrow();
			});
		}

		it.each(Object.keys(ALLOWED))('allows an await in %s', (label) => {
			const source = ALLOWED[label];
			expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([]);
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([]);
		});
	});

	describe(`[${name}] multiline spread attributes`, () => {
		it.each([
			['LF', '\n'],
			['CRLF', '\r\n'],
		])('maps attributes following a multiline spread to the authored tokens (%s)', (_, eol) => {
			const source = [
				'function Demo(props: { id: string }, extra: object) @{',
				'\t<div {...',
				'\t\tprops',
				'\t} {...extra} id={props.id} />',
				'}',
			].join(eol);
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.mappings.length).toBeGreaterThan(0);

			for (const token of ['extra}', 'props.id']) {
				const start = source.indexOf(token);
				const length = token.replace('}', '').length;
				const mapping = result.mappings.find((mapping) =>
					mapping.sourceOffsets.some(
						(offset, index) => offset === start && mapping.lengths[index] === length,
					),
				);
				assert(mapping, `Expected a mapping for ${token}`);
				const index = mapping.sourceOffsets.indexOf(start);
				const generated_start = mapping.generatedOffsets[index];
				const generated_length = mapping.generatedLengths?.[index] ?? mapping.lengths[index];
				expect(result.code.slice(generated_start, generated_start + generated_length)).toBe(
					source.slice(start, start + length),
				);
			}
		});
	});

	describe(`[${name}] a statement right after a \`{\` (#1321)`, () => {
		// The printer puts the statement on a line of its own. A member expression
		// or call that starts it maps from its own text, not from the line break and
		// indent before it, so an editor diagnostic on it covers the right text.
		const type = '{ user: { a?: { b: string } } }';
		it.each([
			['a function body', `export function f({ user }: ${type}) {user.a.b;\n}\n`],
			['an `if` block', `export function f({ user }: ${type}) {\n\tif (user) {user.a.b;}\n}\n`],
			['a code block', `export function App({ user }: ${type}) @{\n\t<p>@{user.a.b}</p>\n}\n`],
			['a call', 'declare function go(n: number): void;\nexport function f() {go(1);\n}\n'],
		])('maps an expression right after the `{` of %s from its own text', (label, source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const texts = label === 'a call' ? ['go(1)'] : ['user.a.b', 'user.a'];
			const start = source.indexOf(texts[0]);
			for (const text of texts) {
				const mapping = result.mappings.find(
					(mapping) => mapping.sourceOffsets[0] === start && mapping.lengths[0] === text.length,
				);
				assert(mapping, text);
				const generated = mapping.generatedOffsets[0];
				expect(result.code.slice(generated, generated + mapping.generatedLengths[0])).toBe(text);
			}
		});
	});

	describe(`[${name}] a keyword the compiler prints from other source text (#1391)`, () => {
		// esrap maps the end of a statement's keyword to the node's start plus the
		// keyword's length. The `return` around a template's output, a `const`
		// with a component function's location and a `switch`, `case`, `default`
		// or `{` from `@switch`, `@case`, `@default` or `@{` don't start with that
		// keyword in the source, so that end landed in other text.

		/**
		 * The segments of each line of a compiled module's source map, with their
		 * generated column and their source offset.
		 * @param {{ map: { mappings: string } }} result
		 * @param {string} source
		 * @returns {Array<Array<{ column: number, offset: number }>>}
		 */
		const source_map_lines = (result, source) => {
			const line_offsets = build_source_line_offsets(source);
			return decode(result.map.mappings).map((segments) =>
				segments.flatMap((segment) =>
					segment.length === 1
						? []
						: [{ column: segment[0], offset: line_offsets[segment[2]] + segment[3] }],
				),
			);
		};

		it.each([
			['a `@{ … }` body with a string', 'export function App() @{ <p>{"hi"}</p> }\n'],
			['a `@{ … }` body with an empty element', 'export function App() @{ <a /> }\n'],
			[
				'an `@for` in the root element',
				'export function App({ items }) @{ <ul>@for (const item of items; key item.id) { <li>{item.text}</li> }</ul> }\n',
			],
			[
				'an `@if` output',
				'export function App({ ok }) @{ @if (ok) { <b>yes</b> } @else { <i>no</i> } }\n',
			],
			[
				'an `@switch` output',
				"export const App = ({ s }) => @switch (s) { @case 'a': { <p>A</p> } @default: { <p>?</p> } };\n",
			],
			[
				'an `@try` with `@catch`',
				'export function App() @{ <div>@try { <User /> } @catch (e) { <p>Err</p> }</div> }\n',
			],
		])('maps no keyword end into other text in %s', (_, source) => {
			const result = compile(source, 'App.tsrx');
			const lines = result.code.split('\n');
			/** @type {string[]} */
			const misplaced = [];
			source_map_lines(result, source).forEach((segments, line) => {
				segments.forEach(({ column, offset }, index) => {
					const describe_segment = () =>
						`${JSON.stringify(lines[line].slice(column, column + 8))} <- ${JSON.stringify(source.slice(offset, offset + 8))}`;
					// No segment points into the middle of a word, such as a keyword or a
					// string.
					if (/\w/.test(source[offset - 1] ?? '') && /\w/.test(source[offset] ?? '')) {
						misplaced.push(`inside a word: ${describe_segment()}`);
					}
					// A keyword that a segment ends after maps from where the source has
					// it, after the `@` of a directive, and a keyword or block `{` ends
					// where it does there. A keyword the source doesn't have there maps
					// no end. (The printer also writes the `{` of an expression container
					// from the expression's start.)
					const next = segments[index + 1];
					const text = lines[line].slice(column, next?.column);
					if (!next || !/^(?:[a-z]+|\{)$/.test(text)) return;
					const keyword_start = source[offset] === '@' ? offset + 1 : offset;
					if (
						(text !== '{' && !source.startsWith(text, keyword_start)) ||
						(next.offset === offset + text.length && next.offset !== keyword_start + text.length)
					) {
						misplaced.push(`keyword end: ${describe_segment()}`);
					}
				});
			});
			expect(misplaced).toEqual([]);
		});

		it('maps the end of a keyword printed from a directive to the end of the directive', () => {
			const source =
				"export function App({ s }) @{ <div>@switch (s) { @case 'a': { <p>A</p> } @default: { <p>?</p> } }</div> }\n";
			const result = compile(source, 'App.tsrx');
			const lines = result.code.split('\n');
			/** @type {Set<string>} */
			const keywords = new Set();
			source_map_lines(result, source).forEach((segments, line) => {
				segments.forEach(({ column, offset }, index) => {
					const next = segments[index + 1];
					if (!next) return;
					const text = lines[line].slice(column, next.column);
					if (source[offset] !== '@' || !/^(?:[a-z]+|\{)$/.test(text)) return;
					keywords.add(`${text} <- ${source.slice(offset, next.offset)}`);
				});
			});
			// Solid prints `@switch` as components, without these keywords.
			const expected = result.code.includes('switch (')
				? ['{ <- @{', 'switch <- @switch', 'case <- @case', 'default <- @default']
				: ['{ <- @{'];
			expect([...keywords]).toEqual(expect.arrayContaining(expected));
		});

		it.each([
			[
				'an expression 6 characters into the output',
				'export function App(props) @{ <div>{props.label}</div> }\n',
				'props.label',
			],
			[
				'a child after statements without a `;`',
				'export function App({ a }) @{\n\tconst x = a\n\t<p>{x}</p>\n}\n',
				'{x}',
			],
		])('maps %s from its own text, not from after a `return`', (_, source, text) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const start = source.indexOf(text);
			const mapping = result.mappings.find(
				(mapping) => mapping.sourceOffsets[0] === start && mapping.lengths[0] === text.length,
			);
			assert(mapping, text);
			const generated = mapping.generatedOffsets[0];
			expect(result.code.slice(generated, generated + mapping.generatedLengths[0])).toBe(text);
		});

		it.each([
			['a comment', 'export function* gen(v: any) {\n\tyield /* c */ * v;\n}\n'],
			['spaces', 'export function* gen(v: any) {\n\tyield \t * v;\n}\n'],
			['nothing', 'export function* gen(v: any) {\n\tyield* v;\n}\n'],
		])('maps the `*` of a `yield*` with %s before it from the source `*`', (label, source) => {
			// esrap writes `yield*` as one token and maps its end to the keyword's
			// start plus six, which is past the `*` only in `yield*`.
			const result = compile(source, 'App.tsrx');
			const line = result.code.split('\n').findIndex((text) => text.includes('yield* v'));
			const column = result.code.split('\n')[line].indexOf('yield* v');
			const keyword = source.indexOf('yield');
			const star = source.indexOf('* v');
			expect(
				source_map_lines(result, source)
					[line].filter((segment) => segment.column >= column && segment.column <= column + 6)
					.map((segment) => [segment.column - column, segment.offset]),
			).toEqual(
				label === 'nothing'
					? [
							[0, keyword],
							[6, star + 1],
						]
					: [
							[0, keyword],
							[5, star],
							[6, star + 1],
						],
			);
		});

		it.each([
			['a comment', 'export function* gen(v: any) {\n\tyield /* c */ * (v, v);\n}\n'],
			['spaces', 'export function* gen(v: any) {\n\tyield \t * (v, v);\n}\n'],
		])('maps a `yield*` with %s before the `*` from its own text in the editor', (_, source) => {
			// The editor output prints with esrap's `tokens`, which map `yield` and
			// `*` from their own source tokens as they are written.
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain('yield* (v, v);');
			const keyword = source.indexOf('yield');
			const texts = result.mappings
				.filter((mapping) => mapping.sourceOffsets[0] >= keyword)
				.map((mapping) => [
					source.slice(mapping.sourceOffsets[0], mapping.sourceOffsets[0] + mapping.lengths[0]),
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + (mapping.generatedLengths ?? mapping.lengths)[0],
					),
				]);
			expect(texts).toContainEqual(['yield', 'yield']);
			expect(texts).toContainEqual(['(v, v)', '(v, v)']);
			expect(texts.filter(([text]) => text === 'v')).toEqual([
				['v', 'v'],
				['v', 'v'],
			]);
		});
	});

	describe(`[${name}] text with a comment and characters JSX text can't hold`, () => {
		// A comment between children prints as `{}`, and text writes a `>` as
		// `&gt;`, so the output is shorter or longer than the source it spans. The
		// code around it still maps to itself.
		it('maps the code after the text', () => {
			const source = `export function App() @{
	<div>
		a /* c */ > b &amp; c
		{value}
		<span title={other}>x//y</span>
	</div>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain('a {} &gt; b &amp; c');

			for (const identifier of ['value', 'other']) {
				const start = source.indexOf(identifier);
				const mapping = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === start && mapping.lengths[0] === identifier.length,
				);
				assert(mapping, identifier);
				const generated = mapping.generatedOffsets[0];
				expect(
					result.code.slice(generated, generated + mapping.generatedLengths[0]),
					identifier,
				).toBe(identifier);
			}
		});
	});

	describe(`[${name}] a TypeScript directive between children`, () => {
		// A comment between children is an empty `{}` in the output; a directive
		// goes inside it, on the line before the child, as `{/* @ts-expect-error */}`
		// works in TSX.
		it('keeps it on the line before the child for the editor', () => {
			const source = `export function App() @{
	<div>
		// @ts-expect-error
		<Missing a={1} />
		text /* @ts-ignore */ <Other />
		/** @ts-expect-error */
		<Third b={2} />
		plain /* not a directive */ more
	</div>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toMatch(/\n\s*\{\/\* @ts-expect-error \*\/\}\n\s*<Missing a=\{1\} \/>/);
			expect(result.code).toContain('text {/* @ts-ignore */} <Other />');
			expect(result.code).toMatch(/\n\s*\{\/\*\* @ts-expect-error \*\/\}\n\s*<Third b=\{2\} \/>/);
			expect(result.code).toContain('plain {} more');
			expect(result.code).not.toContain('not a directive');
		});
	});

	describe(`[${name}] a token that starts no statement`, () => {
		it('keeps the file in the editor, with the error over the token', () => {
			// TypeScript reports TS1128 at `export` and reads on from `declare`, a
			// name, as a collecting compile does, so the rest keeps its mappings.
			const source = [
				'export declare @dec class A {}',
				'export function App() @{',
				'\t<div />',
				'}',
				'',
			].join('\n');
			expect(() => compile(source, 'App.tsrx')).toThrow('Declaration or statement expected.');
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors.map(({ code, pos, end }) => ({ code, pos, end }))).toEqual([
				{ code: 'TS1128', pos: 0, end: 6 },
			]);
			for (const word of ['class A', 'App()']) {
				const start = source.indexOf(word);
				expect(
					result.mappings.some(
						(mapping) => mapping.sourceOffsets[0] === start && isDiagnosticsEnabled(mapping.data),
					),
					word,
				).toBe(true);
			}
		});
	});

	describe(`[${name}] diagnostics in a switch`, () => {
		it('reports an error on a whole discriminant or case test on that expression', () => {
			const source = `export function App(props: { n: number; s: string }) @{
	<div>
		@switch (props.n as string) {
			@case 'a': {
				<b />
			}
			@case props.n as string: {
				<i />
			}
		}
		@switch (props.s) {
			@case 'b': {
				<b />
			}
			@default: {
				<u>{props.n as string}</u>
			}
		}
	</div>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const map = new SourceMap(result.mappings);
			/** @type {string[]} */
			const shown = [];
			for (const diagnostic of type_diagnostics(result.code, '/output.tsx')) {
				if (diagnostic.code !== 2352) continue;
				const start = /** @type {number} */ (diagnostic.start);
				for (const [source_start, source_end] of map.toSourceRange(
					start,
					start + /** @type {number} */ (diagnostic.length),
					true,
					isDiagnosticsEnabled,
				)) {
					shown.push(`${source_start}:${source.slice(source_start, source_end)}`);
					break;
				}
			}
			const at = (/** @type {number} */ occurrence) => {
				let index = -1;
				for (let count = 0; count < occurrence; count++) {
					index = source.indexOf('props.n as string', index + 1);
				}
				return `${index}:props.n as string`;
			};
			// Solid compares a copy of the discriminant with each case's test, so it
			// reports the discriminant's error once per case.
			expect([...new Set(shown)].sort()).toEqual([at(1), at(2), at(3)].sort());
			// An `@switch` maps its ends from its `@`, for an error over all of it
			// (TS7027 on an unreachable one). Solid prints `<Switch>` instead.
			const switch_start = source.indexOf('@switch');
			expect(
				result.mappings
					.filter(
						(mapping) =>
							mapping.sourceOffsets.length === 2 &&
							mapping.sourceOffsets[0] === switch_start &&
							isDiagnosticsEnabled(mapping.data),
					)
					.map((mapping) => [
						result.code.slice(mapping.generatedOffsets[0], mapping.generatedOffsets[0] + 6),
						result.code[mapping.generatedOffsets[1] - 1],
						source[mapping.sourceOffsets[1] - 1],
					]),
			).toEqual(name === 'solid' ? [] : [['switch', '}', '}']]);
		});

		it('reports a case test the discriminant can never equal on the test', () => {
			// A `switch` reports it as TS2678 on the test. Solid compares a copy of
			// the discriminant with each test (`<Match when={(d) === test}>`), and
			// TypeScript reports TS2367 on the whole comparison, which started at
			// the copy: the error covered the source from the `@switch` to the test.
			// The printer writes parentheses around `/x/` and around a test that
			// binds less tightly than `===`, and a switch inside a discriminant has a
			// copy of its comparisons in each copy of that discriminant.
			const source = `enum Kind { A }
declare const kind: () => Kind;
declare function pick(node: unknown): number;
export function App(props: { n: number; s: 'a' | 'b'; t: string; on: boolean }) @{
	<div>
		@switch ((props.n)) {
			@case ('x'): {
				<b />
			}
			@case 1: {
				<i />
			}
			@case props.t as string: {
				<u />
			}
			@case props.on ? 'y' : 'z': {
				<s />
			}
		}
		@switch (kind()) {
			@case Kind.A: {
				@switch (/* c */ props.s) {
					@case 'c': {
						<s />
					}
				}
			}
			@case 'B': {
				<p />
			}
		}
		@switch (/x/.test(props.t)) {
			@case 'r': {
				<b />
			}
		}
		@switch (pick(@switch (props.n) { @case 'nested': { <i /> } })) {
			@case 0: {
				<b />
			}
			@case 'w': {
				<i />
			}
		}
	</div>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const map = new SourceMap(result.mappings);
			const shown = type_diagnostics(result.code, '/output.tsx')
				.filter((diagnostic) => diagnostic.code === 2367 || diagnostic.code === 2678)
				.map((diagnostic) => {
					const start = /** @type {number} */ (diagnostic.start);
					for (const [source_start, source_end] of map.toSourceRange(
						start,
						start + /** @type {number} */ (diagnostic.length),
						true,
						isDiagnosticsEnabled,
					)) {
						return `TS${diagnostic.code} ${source.slice(source_start, source_end)}`;
					}
					return `TS${diagnostic.code} unmapped`;
				});
			const code = name === 'solid' ? 'TS2367' : 'TS2678';
			// Solid reports the nested switch's error once in each copy.
			expect(shown.filter((text) => text.endsWith("'nested'"))).toHaveLength(
				name === 'solid' ? 2 : 1,
			);
			expect([...new Set(shown)].sort()).toEqual(
				[
					"('x')",
					'props.t as string',
					"props.on ? 'y' : 'z'",
					"'B'",
					"'c'",
					"'r'",
					"'nested'",
					"'w'",
				]
					.map((test) => `${code} ${test}`)
					.sort(),
			);
		});

		it('reports a fallthrough, unreachable code and an unreachable switch where they are', () => {
			// The printer respaces `switch  (x)` and `case  0 :`, so mapping by offset
			// from the statement's start would move each of these.
			const source = `export function f(x: number) {
	switch  (x) {
		case  0 :
			x++;

		case 1:
			return;
			class D {}
		default:
			return;
			label: { x++; }
	}
}
export function g(x: number) {
	return;
	switch  (x) {
		case  1 : break;
	}
}
export function App() @{
	<p />
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const map = new SourceMap(result.mappings);
			const diagnostics = type_diagnostics(result.code, '/output.tsx', {
				noFallthroughCasesInSwitch: true,
				allowUnreachableCode: false,
			});
			/** @type {string[]} */
			const shown = [];
			for (const diagnostic of diagnostics) {
				if (diagnostic.code !== 7027 && diagnostic.code !== 7029) continue;
				const start = /** @type {number} */ (diagnostic.start);
				for (const [source_start, source_end] of map.toSourceRange(
					start,
					start + /** @type {number} */ (diagnostic.length),
					true,
					isDiagnosticsEnabled,
				)) {
					shown.push(`TS${diagnostic.code} ${source.slice(source_start, source_end)}`);
					break;
				}
			}
			expect(shown.sort()).toEqual(
				[
					'TS7029 case  0 :',
					'TS7027 class D {}',
					'TS7027 label: { x++; }',
					'TS7027 switch  (x) {\n\t\tcase  1 : break;\n\t}',
				].sort(),
			);
			// The TypeScript 7 content mapper reads no points: it keeps the edges of
			// a mapping over each whole switch that has no Volar feature at all.
			const whole = result.mappings.filter(
				(mapping) =>
					source.startsWith('switch', mapping.sourceOffsets[0]) &&
					mapping.lengths[0] > 0 &&
					Object.entries(mapping.data).every(([key, value]) => key === 'customData' || !value),
			);
			expect(
				whole.map((mapping) => source[mapping.sourceOffsets[0] + mapping.lengths[0] - 1]),
			).toEqual(['}', '}']);
		});
	});

	describe(`[${name}] whitespace or a comment after an element's \`<\``, () => {
		it('maps the element from its `<`, not from the gap', () => {
			const source = [
				'export function App() @{',
				'\tconst a = < div>x</div>;',
				'\tconst b = </* note */span>y</span>;',
				'\t<',
				'\t\t// note',
				'\t\tsection>',
				'\t\t{a}',
				'\t\t{b}',
				'\t</section>',
				'}',
			].join('\n');
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const mapped = result.mappings.flatMap((mapping) =>
				mapping.sourceOffsets.map((offset, index) => ({
					offset,
					generated: mapping.generatedOffsets[index],
				})),
			);

			for (const [open, tag] of [
				['< div', 'div'],
				['</* note */span', 'span'],
				['<\n\t\t// note\n\t\tsection', 'section'],
			]) {
				const start = source.indexOf(open);
				const name_start = start + open.length - tag.length;
				expect(
					mapped.filter(({ offset }) => offset > start && offset < name_start),
					open,
				).toEqual([]);
				const at_start = mapped.filter(({ offset }) => offset === start);
				expect(at_start.length, open).toBeGreaterThan(0);
				for (const { generated } of at_start) {
					expect(result.code[generated], open).toMatch(/[<{(]/);
				}
			}
		});
	});

	describe(`[${name}] the same name written twice`, () => {
		// esrap prints `a: a` and `a as a` as the shorthand `a`, which left one of
		// the names with no text of its own in the editor's output, and TypeScript
		// renames a shorthand by adding the property: renaming `x` turned
		// `{ x: x }` into `{ x: x: renamed }`.
		const source = `import { useState as useState } from 'react';
const { x: x } = { x: 1 };
export { x as x };
export function App() @{
	const [n] = useState(0);
	const point = { x: x, n: n };
	<p>{point.x}{JSON.stringify({ n: n })}</p>
}
export function area({ y: y = 1 }: { y?: number }) {
	return y;
}
`;

		it('prints both names and maps each to its own text', () => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const written of ['useState as useState', 'x: x', 'x as x', 'x: x, n: n', 'n: n']) {
				expect(result.code).toContain(written);
			}
			// The imported name, the first of the two.
			const imported = source.indexOf('useState');
			const mapping = result.mappings.find(
				(candidate) =>
					candidate.sourceOffsets[0] === imported &&
					candidate.lengths[0] === 'useState'.length &&
					isRenameEnabled(candidate.data),
			);
			assert(mapping, 'the imported name has a token mapping');
			expect(result.code.slice(mapping.generatedOffsets[0], mapping.generatedOffsets[0] + 8)).toBe(
				'useState',
			);
		});

		it('renames the binding, not the property or the exported name', () => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			/** @param {string} needle @param {number} skip */
			const rename_at = (needle, skip) => {
				const offset = source.indexOf(needle) + skip;
				const mapping = result.mappings.find(
					(candidate) =>
						candidate.sourceOffsets[0] === offset &&
						candidate.lengths[0] === 1 &&
						isRenameEnabled(candidate.data),
				);
				assert(mapping, `a token mapping at ${needle}`);
				return rename_in_source(result.code, result.mappings, source, mapping.generatedOffsets[0]);
			};
			const renamed_x = rename_at('{ x: x }', 5);
			expect(renamed_x.slice(0, renamed_x.indexOf('export function area')))
				.toBe(`import { useState as useState } from 'react';
const { x: renamed } = { x: 1 };
export { renamed as x };
export function App() @{
	const [n] = useState(0);
	const point = { x: renamed, n: n };
	<p>{point.x}{JSON.stringify({ n: n })}</p>
}
`);
			expect(rename_at('[n]', 1)).toContain(`	const [renamed] = useState(0);
	const point = { x: x, n: renamed };
	<p>{point.x}{JSON.stringify({ n: renamed })}</p>`);
			expect(rename_at('{ y: y', 5))
				.toContain(`export function area({ y: renamed = 1 }: { y?: number }) {
	return renamed;
}`);
		});

		it('prints and maps both names of a specifier the printer writes', () => {
			// A name spelled with an escape keeps an import or a re-export from
			// being printed as written, so esrap prints its specifiers, and a
			// string name written twice has to be printed twice for its mapping.
			const backslash = String.fromCharCode(92);
			const printed_source = [
				`import { useState as useState, ${backslash}u0075seMemo } from 'react';`,
				`export { "a" as "a", ${backslash}u0062 as b } from './lib';`,
				'export const sentinel = useState ?? useMemo;',
				'',
			].join('\n');
			const result = compile_to_volar_mappings(printed_source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain('useState as useState');
			expect(result.code).toMatch(/(["'])a\1 as (["'])a\2/);
			const map = new SourceMap(result.mappings);
			/** @type {number[]} */
			const generated = [];
			for (const [needle, skip, text] of /** @type {const} */ ([
				['useState as', 0, 'useState'],
				['as useState', 3, 'useState'],
				['"a" as', 0, '"a"'],
				['as "a"', 3, '"a"'],
				['sentinel', 0, 'sentinel'],
			])) {
				const offset = printed_source.indexOf(needle) + skip;
				const mapping = result.mappings.find(
					(candidate) =>
						candidate.sourceOffsets[0] === offset &&
						candidate.lengths[0] === text.length &&
						isDiagnosticsEnabled(candidate.data),
				);
				assert(mapping, needle);
				const start = mapping.generatedOffsets[0];
				expect(result.code.slice(start, start + text.length).replace(/'/g, '"'), needle).toBe(text);
				// Each name maps back to itself from its own printed text.
				const [back] = [
					...map.toSourceRange(start, start + text.length, true, isDiagnosticsEnabled),
				];
				expect(back?.[0], needle).toBe(offset);
				generated.push(start);
			}
			expect(new Set(generated).size).toBe(generated.length);
		});
	});

	describe(`[${name}] a name written with a Unicode escape`, () => {
		// The printer writes the names the escapes spell, `a` and `b`. Each
		// name's token maps all of its escaped spelling, so a rename replaces
		// the whole name and a diagnostic on it covers all of it.
		const backslash = String.fromCharCode(92);
		const a = `${backslash}u0061`;
		const b = `${backslash}u{62}`;
		const source = [
			'export function App(props: { a: boolean }) @{',
			`\tconst ${b} = props.${a};`,
			`\tfunction twice(${a}: number) { return ${a} * 2; }`,
			`\tclass Box { #${a} = 1; get() { return this.#${a}; } }`,
			'\t<div>',
			`\t\t@if (props.${a}) {`,
			`\t\t\t<b ${backslash}u0074itle="t" ${backslash}u0063lassName="c">{${b}}{twice(1)}{new Box().get()}</b>`,
			'\t\t}',
			'\t</div>',
			'}',
			'',
		].join('\n');
		// A whole name with at least one escape in it.
		const escape = `${backslash}${backslash}u(?:${backslash}{[0-9a-f]+${backslash}}|[0-9a-f]{4})`;
		const escaped_name = new RegExp(`#?[${backslash}w$]*(?:${escape}[${backslash}w$]*)+`, 'g');

		it('maps each escaped name whole to the printed name', () => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			// The escapes in the two attribute names, which TypeScript also reports.
			expect(
				result.errors.map((error) => `${error.code} ${source.slice(error.pos, error.end)}`),
			).toEqual([`TS17021 ${backslash}u0074itle`, `TS17021 ${backslash}u0063lassName`]);
			const map = new SourceMap(result.mappings);
			const names = [...source.matchAll(escaped_name)].map((match) => {
				const start = /** @type {number} */ (match.index);
				const end = start + match[0].length;
				const token = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === start &&
						mapping.lengths[0] === match[0].length &&
						isRenameEnabled(mapping.data),
				);
				if (!token) return { written: match[0], printed: null };
				const generated_start = token.generatedOffsets[0];
				const generated_end = generated_start + (token.generatedLengths ?? token.lengths)[0];
				// A rename edit on the printed name, mapped back as Volar maps it.
				const [edit] = [
					...map.toSourceRange(generated_start, generated_end, true, isRenameEnabled),
				];
				return {
					written: match[0],
					printed: result.code.slice(generated_start, generated_end),
					edit: edit && source.slice(edit[0], edit[1]),
					covers: edit?.[0] === start && edit?.[1] === end,
				};
			});
			expect(names).toEqual([
				{ written: b, printed: 'b', edit: b, covers: true },
				{ written: a, printed: 'a', edit: a, covers: true },
				{ written: a, printed: 'a', edit: a, covers: true },
				{ written: a, printed: 'a', edit: a, covers: true },
				{ written: `#${a}`, printed: '#a', edit: `#${a}`, covers: true },
				{ written: `#${a}`, printed: '#a', edit: `#${a}`, covers: true },
				{ written: a, printed: 'a', edit: a, covers: true },
				{
					written: `${backslash}u0074itle`,
					printed: 'title',
					edit: `${backslash}u0074itle`,
					covers: true,
				},
				// Solid and Vue print an authored `className` on an element as `class`.
				{
					written: `${backslash}u0063lassName`,
					printed: expect.stringMatching(/^class(Name)?$/),
					edit: `${backslash}u0063lassName`,
					covers: true,
				},
				{ written: b, printed: 'b', edit: b, covers: true },
			]);
		});

		it('reads a JSX name with an escape after its start as one name', () => {
			// The JSX tokenizer stopped at the escape: `<Inn\u0065r n={1} />` was the
			// tag `Inn` with an attribute `\u0065r`, and a closing tag spelled with an
			// escape didn't parse. TypeScript reads the whole name, with the name the
			// escapes spell, and reports TS17021 on it, and so does the compiler.
			const e = `${backslash}u0065`;
			const jsx_source = [
				'function Inner(props: { n: number; children?: unknown }) { return null; }',
				'const ns = { Inner };',
				'export function App(props: { label: string }) @{',
				'\t<section>',
				`\t\t<Inn${e}r n={1} />`,
				`\t\t<Inn${e}r n={2}></Inn${backslash}u{65}r>`,
				`\t\t<Inner n={3}></Inn${e}r>`,
				`\t\t<ns.Inn${e}r n={4} />`,
				`\t\t<div data-${backslash}u0061="1" ${backslash}u0061ria-label={props.label} />`,
				`\t\t<Missin${backslash}u0067 />`,
				'\t</section>',
				'}',
				'function Box<T>(props: { v?: T }) { return null; }',
				// A braced escape at the end of a name, before type arguments.
				`export const generic = <Bo${backslash}u{78}<string> v="x" />;`,
				`export const spaced = <Bo${backslash}u{78} /* c */ <string> v="y" />;`,
				`export const commented = <Bo${backslash}u{78}</* c */ string> v="z" />;`,
				'',
			].join('\n');
			const jsx_name = new RegExp(`[${backslash}w$-]*(?:${escape}[${backslash}w$-]*)+`, 'g');
			const escaped_names = [...jsx_source.matchAll(jsx_name)].map((match) => match[0]);
			/** @param {Array<{ code?: string, pos?: number, end?: number }>} errors */
			const reported = (errors) =>
				errors.map((error) => `${error.code} ${jsx_source.slice(error.pos, error.end)}`);
			// A strict compile throws the first; a collecting one records each and
			// compiles the names the escapes spell.
			expect(() => compile(jsx_source, 'App.tsrx')).toThrow(
				'Unicode escape sequence cannot appear here.',
			);
			const collected = compile(jsx_source, 'App.tsrx', { collect: true });
			expect(reported(collected.errors)).toEqual(escaped_names.map((text) => `TS17021 ${text}`));
			const built = collected.code;
			for (const text of [
				'<Inner n={1} />',
				'<ns.Inner n={4} />',
				'data-a="1"',
				'aria-label=',
				'<Box<string> v="x" />',
				'<Box<string> v="y" />',
				'<Box<string> v="z" />',
			]) {
				expect(built).toContain(text);
			}
			const result = compile_to_volar_mappings(jsx_source, 'App.tsrx', { loose: true });
			expect(reported(result.errors)).toEqual(escaped_names.map((text) => `TS17021 ${text}`));
			const names = [...jsx_source.matchAll(jsx_name)].map((match) => {
				const start = /** @type {number} */ (match.index);
				const token = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === start &&
						mapping.lengths[0] === match[0].length &&
						isRenameEnabled(mapping.data),
				);
				if (!token) return { written: match[0], printed: null };
				const generated_start = token.generatedOffsets[0];
				return {
					written: match[0],
					printed: result.code.slice(
						generated_start,
						generated_start + (token.generatedLengths ?? token.lengths)[0],
					),
				};
			});
			expect(names.map(({ printed }) => printed)).toEqual([
				'Inner',
				'Inner',
				'Inner',
				'Inner',
				'Inner',
				'data-a',
				'aria-label',
				'Missing',
				'Box',
				'Box',
				'Box',
			]);
			// TS2304 on the unknown tag covers all of its name.
			const map = new SourceMap(result.mappings);
			const shown = type_diagnostics(result.code, '/output.tsx')
				.filter((diagnostic) => diagnostic.code === 2304)
				.map((diagnostic) => {
					const start = /** @type {number} */ (diagnostic.start);
					const [range] = [
						...map.toSourceRange(
							start,
							start + /** @type {number} */ (diagnostic.length),
							true,
							isDiagnosticsEnabled,
						),
					];
					return range && jsx_source.slice(range[0], range[1]);
				});
			expect(shown).toEqual([`Missin${backslash}u0067`]);
		});

		it('reads a comparison after a name that ends with a braced escape', () => {
			// The `}` of the escape doesn't end a block, after which a `<` would
			// start a tag (`a\u{62} <c` threw "',' expected").
			const ab = `a${backslash}u{62}`;
			const comparison_source = [
				'declare const ab: number;',
				'declare const c: number;',
				`export const r = ${ab} <c;`,
				`export const s = ${ab} /* x */ < c ? 1 : 2;`,
				`export const t = ${ab} << 2;`,
				'',
			].join('\n');
			const built = compile(comparison_source, 'App.tsrx').code;
			expect(built).toContain('export const r = ab < c;');
			expect(built).toContain('export const s = ab < c ? 1 : 2;');
			expect(built).toContain('export const t = ab << 2;');
		});

		it('reads a JSX name of characters outside ASCII and the BMP', () => {
			// The JSX name reader takes the characters acorn's tables take, so a
			// name acorn-typescript starts reading is read whole: U+1C89 starts an
			// identifier in acorn's tables but not in every Node version's regular
			// expressions.
			const start = String.fromCodePoint(0x1c89);
			const astral = String.fromCodePoint(0x10400);
			const unicode_source = [
				`const ${start} = () => null;`,
				`const A${start} = () => null;`,
				`const B${astral} = () => null;`,
				`const C${start}d = () => null;`,
				`export const tags = [<${start} />, <A${start} />, <B${astral}></B${astral}>, <C${start}${backslash}u0064 />];`,
				'',
			].join('\n');
			const collected = compile(unicode_source, 'App.tsrx', { collect: true });
			const written = `C${start}${backslash}u0064`;
			const offset = unicode_source.lastIndexOf(written);
			// TS17021 on the escaped one only.
			expect(collected.errors.map((error) => [error.code, error.pos, error.end])).toEqual([
				['TS17021', offset, offset + written.length],
			]);
			const built = collected.code;
			for (const tag of [
				`<${start} />`,
				`<A${start} />`,
				`<B${astral}></B${astral}>`,
				`<C${start}d />`,
			]) {
				expect(built).toContain(tag);
			}
			// The escaped name maps from all of its text, measured with the same
			// identifier characters the parser read it with.
			const result = compile_to_volar_mappings(unicode_source, 'App.tsrx', { loose: true });
			expect(
				result.mappings.some(
					(mapping) =>
						mapping.sourceOffsets[0] === offset &&
						mapping.lengths[0] === written.length &&
						isRenameEnabled(mapping.data),
				),
			).toBe(true);
		});

		it('reads a tag in template children that starts with an escape or a letter outside ASCII', () => {
			// A `<` there opens a tag where TypeScript reads one, so the escaped name
			// gets TS17021 as everywhere else, rather than being text around the
			// expression `{5}`, and `<Ω />` is an element. An escape for a
			// character that can't start a name leaves the `<` as text, as before.
			const lead = `${backslash}u0049nner`;
			const children_source = [
				'function Inner(props: { n: number }) { return null; }',
				'function Ω() { return null; }',
				'export function App() @{',
				`\t<div><${lead} n={5} /><Ω /> 1 <${backslash}u0031 2</div>`,
				'}',
				'',
			].join('\n');
			expect(() => compile(children_source, 'App.tsrx')).toThrow(
				'Unicode escape sequence cannot appear here.',
			);
			const collected = compile(children_source, 'App.tsrx', { collect: true });
			const offset = children_source.indexOf(lead);
			expect(collected.errors.map((error) => [error.code, error.pos, error.end])).toEqual([
				['TS17021', offset, offset + lead.length],
			]);
			expect(collected.code).toContain('<Inner n={5} />');
			expect(collected.code).toContain('<Ω />');
			// No text keeps the escape's spelling.
			expect(collected.code).not.toContain(lead.slice(1));
			const result = compile_to_volar_mappings(children_source, 'App.tsrx', { loose: true });
			expect(
				result.mappings.some(
					(mapping) =>
						mapping.sourceOffsets[0] === offset &&
						mapping.lengths[0] === lead.length &&
						isRenameEnabled(mapping.data),
				),
			).toBe(true);
		});
	});

	describe(`[${name}] computed key brackets`, () => {
		it.each([
			['class A { [k]() {} }', '[k]'],
			['class A { [ k ]() {} }', '[ k ]'],
			['class A { [/* c */ k]() {} }', '[/* c */ k]'],
			['const o = { [\n\tk\n]: 1 };', '[\n\tk\n]'],
			["const merge = (current: object) => ({ ...current, [k]: '' });", '[k]'],
			// The decorator's argument holds the first `[` inside the member.
			[
				'function dec(...args: unknown[]) { return () => {}; }\nclass A { @dec([1]) [k]() {} }',
				'[k]',
			],
		])('maps the brackets of %j', (code, key) => {
			const source = `declare const k: string;\n${code}\n`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_offset = source.lastIndexOf(key);
			const mapping = result.mappings.find(
				(candidate) =>
					candidate.sourceOffsets[0] === source_offset && candidate.lengths[0] === key.length,
			);
			assert(mapping, `no mapping covers ${JSON.stringify(key)}`);
			const generated_start = mapping.generatedOffsets[0];
			const generated = result.code.slice(
				generated_start,
				generated_start + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
			);
			expect(generated.startsWith('[') && generated.endsWith(']')).toBe(true);
		});
	});

	describe(`[${name}] source mappings do not crash for`, () => {
		/**
		 * @param {string} source
		 */
		const expect_maps = (source) => {
			expect(() => compile_to_volar_mappings(source, 'App.tsrx', { loose: true })).not.toThrow();
		};
		/**
		 * One mapping covers `span`, the first in `source`, reports diagnostics there,
		 * and prints it as written.
		 * @param {string} source
		 * @param {string} span
		 */
		const expect_span_mapped = (source, span) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const offset = source.indexOf(span);
			const mapping = result.mappings.find(
				(candidate) =>
					candidate.sourceOffsets[0] === offset && candidate.lengths[0] === span.length,
			);
			assert(mapping, `no mapping covers ${JSON.stringify(span)}`);
			expect(isDiagnosticsEnabled(mapping.data)).toBe(true);
			const generated_start = mapping.generatedOffsets[0];
			expect(
				result.code.slice(
					generated_start,
					generated_start + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
				),
			).toBe(span);
		};

		// JS nodes whose esrap printer emits leading/trailing literal tokens
		// (like `new`, `return`, backticks, `[...]`) without location markers;
		// segments.js calls get_mapping_from_node() on these directly.
		it('NewExpression', () =>
			expect_maps(`function C() @{
	const x = new Map();
}`));
		it('computed MemberExpression', () =>
			expect_maps(`function C() @{
	const x = foo[bar];
}`));
		// The index expression's acorn location starts at the `(` of its
		// parenthesized left operand, which the printer maps from its token.
		it('computed MemberExpression with parenthesized binary index', () =>
			expect_span_mapped(
				`const C = ['a', 'b'];
function F(props: { n: number }) @{
	const x = { fill: C[(props.n - 1) % C.length] };
}`,
				'(props.n - 1) % C.length',
			));
		// The `[key]` span maps from its source brackets ("computed key brackets"
		// above checks it).
		it('computed object key', () =>
			expect_maps(`function F(props: { k: string }) @{
	const merge = (current: object) => ({ ...current, [props.k]: '' });
}`));
		it('computed object method', () =>
			expect_maps(`const method = 'read';
function C() @{
	const value = { [method]() { return 'ok'; } };
}`));
		// AssignmentPattern spans ending at a literal's bracket, at a call's
		// closing paren, and a span ending at a computed member's closing bracket.
		it('parameter default array literal', () =>
			expect_span_mapped(
				`function parse(points = []) {
	return points.length;
}`,
				'points = []',
			));
		it('parameter default ending in a call', () =>
			expect_span_mapped(
				`const use = ({ dir = getDocumentDirection() } = {}) => dir;`,
				'dir = getDocumentDirection()',
			));
		it('computed member access at span end', () =>
			expect_span_mapped(
				`function next(items: string[], index: number) {
	return { value: items[index++], done: false };
}`,
				'items[index++]',
			));
		it('destructured parameter defaults', () =>
			expect_maps(`const use = ({ a = 1 } = {}) => a;
export function usePos(
	{
		x = 0,
		y = 0,
	}: { x?: number; y?: number } = {},
) {
	return x + y;
}`));
		it('empty ObjectExpression', () =>
			expect_maps(`function C() @{
	const x = {};
}`));
		it('non-empty ObjectExpression', () =>
			expect_maps(`function C() @{
	const x = { a: 1 };
}`));
		it('ReturnStatement', () => expect_maps(`function f() { return 1; } function C() @{}`));
		it('ForStatement', () =>
			expect_maps(`function C() @{
	for (let i = 0; i < 10; i++) {}
}`));
		it('ForInStatement', () =>
			expect_maps(`function C() @{
	for (const x in obj) {}
}`));
		it('ForOfStatement', () =>
			expect_maps(`const test = () => { for (const x of Object.keys({})) {}}`));
		it('SwitchStatement', () =>
			expect_maps(`function getStatus(status: 'active' | 'blocked') {
  switch (status) {
    case 'active':
      return { label: 'Running' }
    case 'blocked':
      return { label: 'Blocked' }
    default:
      return { label: 'Idle' }
  }
}`));
		it('TemplateLiteral', () =>
			expect_maps(`function C() @{
	const x = \`hello \${y}\`;
}`));
		it('TaggedTemplateExpression', () =>
			expect_maps(`function C() @{
	tag\`hi\`;
}`));
		// AwaitExpression inside an async function body.
		it('AwaitExpression in async function body', () => {
			expect_maps(`async function C() @{
	await foo();
}`);
		});

		// Class methods should still have defaulted FunctionExpression metadata.
		it('class method', () => expect_maps(`class Foo { bar() { return 1; } } function C() @{}`));
		it('class async method', () =>
			expect_maps(`class Foo { async bar() { return 1; } } function C() @{}`));
		it('class getter/setter', () =>
			expect_maps(`class Foo { get x() { return 1; } set x(v) {} } function C() @{}`));
		it('class static method', () => expect_maps(`class Foo { static bar() {} } function C() @{}`));
		it('object method shorthand', () =>
			expect_maps(`function C() @{
	const o = { foo() { return 1; } };
}`));

		// TS wrapper nodes whose spans (e.g. angle-bracket delimiters around
		// generics) are otherwise invisible to the source map.
		it('generic call with type arguments', () =>
			expect_maps(`function C() @{
	useState<string>('');
}`));
		it('call argument with arrow-function return type', () =>
			expect_maps(
				`function C() @{
	const [itemElements] = useState((): Record<string, HTMLButtonElement | null> => ({}));
}`,
			));
		it('component with type parameters', () =>
			expect_maps(`function C<T extends string>() { return <></>; }`));
		it('as-expression', () =>
			expect_maps(`function C() @{
	const x = y as string;
}`));
		it('union type annotation', () => expect_maps(`function C(p: { x: string | null }) @{}`));
		it('array type annotation', () => expect_maps(`function C(p: { items: string[] }) @{}`));
		it('type predicate (x is T)', () =>
			expect_maps(
				`function isF(x: any): x is string { return typeof x === 'string'; } function C() @{}`,
			));
		it('asserts type predicate', () =>
			expect_maps(
				`function assertF(x: any): asserts x is string { if (typeof x !== 'string') throw new Error(); } function C() @{}`,
			));
		it('asserts without type', () =>
			expect_maps(
				`function assert(x: any): asserts x { if (!x) throw new Error(); } function C() @{}`,
			));
		it.each([
			'interface Foo<T> extends Bar<T> {}',
			'interface Foo extends Bar<string> {}',
			'interface Foo<T, U> extends Bar<T>, Baz<U> {}',
			'interface Foo<T> extends Namespace.Bar<Array<T>> {}',
			'export interface Foo<T extends object> extends Bar<Readonly<T>> {}',
		])('preserves generic interface heritage arguments: %s', (source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });

			expect(result.code).toContain(source);
			expect(result.errors).toEqual([]);
			expect(result.mappings.length).toBeGreaterThan(0);
		});

		// The typeOnly output is real TS: an ambient module must keep `declare`
		// (`module 'name' { … }` alone is TS1035) and type-only import/export
		// specifiers must survive verbatim for the language service.
		it('preserves declare on ambient modules and type-only specifiers', () => {
			const source = `import { type Local } from './local.js';
export type { Config } from './types.js';
export { type Extra, realValue } from './mixed.js';
declare module 'some-module' {
	interface Thing {
		x: number;
	}
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });

			expect(result.code).toContain(`import { type Local } from './local.js';`);
			expect(result.code).toContain(`export type { Config } from './types.js';`);
			expect(result.code).toContain(`export { type Extra, realValue } from './mixed.js';`);
			expect(result.code).toContain(`declare module 'some-module'`);
			expect(result.errors).toEqual([]);
		});

		// The typeOnly print strips comments, but comments that ARE TS semantics
		// (a leading @jsxImportSource pragma retypes every JSX expression in the
		// file; triple-slash references add libs; @ts-nocheck disables checking)
		// must survive at the top of the virtual file.
		it('re-emits preserved leading comments (jsx pragma, references, ts-nocheck)', () => {
			const source = `/** @jsxImportSource custom-source */
/// <reference types="node" />
// @ts-nocheck
function App() @{
	<b>{'x'}</b>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain('@jsxImportSource custom-source');
			expect(result.code).toMatch(/\/\/\/\s+<reference types="node" \/>/);
			expect(result.code).toContain('@ts-nocheck');
			expect(result.code.indexOf('@jsxImportSource')).toBeLessThan(
				result.code.indexOf('function App'),
			);
			expect(result.errors).toEqual([]);
		});

		// Synthetic prepends (e.g. the injected Dynamic import for `<{tag}>`)
		// have no loc. The "leading" check must anchor on the first statement
		// that maps back to source — otherwise every preservable comment hoists
		// to the top, and a trailing @ts-nocheck would silence checking for the
		// whole virtual file.
		it('does not hoist non-leading pragmas past synthetic loc-less prepends', () => {
			const source = `/** @jsxImportSource custom-source */
function App({ tag }: { tag: string }) @{
	<{tag} class="a">{'x'}</{tag}>
}
// @ts-nocheck`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain('@jsxImportSource custom-source');
			expect(result.code).not.toContain('@ts-nocheck');
			expect(result.errors).toEqual([]);
		});

		// JSX: esrap prints `<`, `>`, `</`, ` /` without location markers.
		// Combined with hoisting to module-level statics, the opening
		// element's start/end positions wouldn't otherwise resolve.
		it('self-closing element', () => expect_maps(`function C() @{ <input /> }`));
		it('self-closing with attribute', () => expect_maps(`function C() @{ <input class="foo" /> }`));
		it('marks self-closing tokens for attribute completions', () => {
			const source = `function C() @{ <input /> }`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_offset = source.indexOf('/>');
			const mapping = result.mappings.find((entry) => {
				const start = entry.sourceOffsets[0];
				const end = start + entry.lengths[0];
				return source_offset >= start && source_offset <= end;
			});

			expect(mapping?.data.completion).toBe(true);
		});
		it('closes a recovered unclosed tag with no mapping, and maps it from its own `<`', () => {
			const source = `export function App() @{
	<>
		<span>
		<div />
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const open_lt = source.indexOf('<span>');
			const name_offset = open_lt + 1;
			const generated_open = result.code.indexOf('<span>');
			const generated_close = result.code.lastIndexOf('</span>');

			expect(generated_open).toBeGreaterThan(-1);
			// A synthesized `</span>`, so the code is valid TSX and TypeScript adds
			// no TS17008 to the parser's TSRX1001 (#978). Its name has no mapping.
			expect(generated_close).toBeGreaterThan(generated_open);

			/** @param {CodeMapping | undefined} entry */
			const mapped_source = function (entry) {
				if (!entry) return undefined;
				return source.slice(entry.sourceOffsets[0], entry.sourceOffsets[0] + entry.lengths[0]);
			};
			const open_lt_mapping = result.mappings.find(function (entry) {
				return (
					entry.sourceOffsets[0] === open_lt &&
					entry.lengths[0] === 1 &&
					result.code[entry.generatedOffsets[0]] === '<'
				);
			});
			const early_name_mapping = result.mappings.find(function (entry) {
				return entry.sourceOffsets[0] === open_lt && entry.lengths[0] === 'span'.length;
			});
			const close_name_mappings = result.mappings.filter(function (entry) {
				return (
					entry.generatedOffsets[0] === generated_close + 2 &&
					result.code.slice(
						entry.generatedOffsets[0],
						entry.generatedOffsets[0] + entry.generatedLengths[0],
					) === 'span'
				);
			});

			expect(open_lt_mapping, 'opening `<` should keep a mapping').toBeDefined();
			expect(open_lt_mapping?.generatedOffsets[0]).toBe(generated_open);
			expect(mapped_source(open_lt_mapping)).toBe('<');
			expect(early_name_mapping, 'close name must not map to `<spa`').toBeUndefined();
			expect(source.slice(name_offset, name_offset + 'span'.length)).toBe('span');
			expect(close_name_mappings).toEqual([]);
		});
		it('keeps DOM attribute completions when scoped styles are present', () => {
			const source = `function C() @{
	<>
		<img src="logo.png" alt="Logo" class="logo" />
		<style>
			.logo { display: block; }
		</style>
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });

			for (const attribute of ['src', 'alt', 'class']) {
				const source_offset = source.indexOf(attribute);
				const mapping = result.mappings.find((entry) => {
					const start = entry.sourceOffsets[0];
					const end = start + entry.lengths[0];
					return source_offset >= start && source_offset <= end;
				});

				expect(mapping?.data.completion).toBe(true);
			}
		});
		it('exposes template style blocks as CSS embedded mappings', () => {
			const source = `function C() @{
	<>
		<div class="logo" />
		<style>
			.logo { display: block; }
		</style>
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const css_mapping = result.cssMappings.find((mapping) =>
				mapping.data?.customData?.content?.includes('.logo { display: block; }'),
			);

			expect(css_mapping).toBeDefined();
			expect(css_mapping?.data.customData.embeddedId).toMatch(/^style-/);
		});
		it('exposes a <script> body of code as a region, and not a data block (#846)', () => {
			const source = `export function App(props: { type: string }) @{
	<>
		<script>const plain = 1;</script>
		<script type="module">const module_script = 1;</script>
		<script type=" TEXT/JavaScript ">const mime = 1;</script>
		<script type="text/typescript">const typed: number = 1;</script>
		<script type={props.type}>const dynamic = 1;</script>
		<script type="application/json">{ "json": 1 }</script>
		<script type="importmap">{ "imports": { "x": "./x.js" } }</script>
		<script type="text/template"><p>template</p></script>
		<script type="text/javascript; charset=utf-8">const parameters = 1;</script>
	</>
}`;
			// HTML runs no script whose type has parameters: 'text/javascript; charset=utf-8'
			// is not a JavaScript MIME type essence match, so the browser leaves it as data.
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.scriptMappings.map((mapping) => mapping.data.customData.content)).toEqual([
				'const plain = 1;',
				'const module_script = 1;',
				'const mime = 1;',
				'const typed: number = 1;',
				'const dynamic = 1;',
			]);
		});
		it('exposes style blocks, scripts and scoped classes inside attribute values', () => {
			// The compiler scopes elements in an attribute value too
			// (`icon={<span class="a" />}` prints `class="a tsrx-…"`).
			const source = `export function App(props: { on: boolean }) @{
	<>
		<Comp icon={<span class="a" />} />
		<Comp badge={(@if (props.on) { <><i class="b" /><style>.b { color: blue; }</style></> })} />
		<Comp slot={<script>const inner = 1;</script>} />
		<style>.a { color: red; }</style>
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);

			const css_contents = result.cssMappings.map((mapping) => mapping.data.customData.content);
			expect(css_contents.join('\n')).toContain('.b { color: blue; }');
			const script_contents = result.scriptMappings.map(
				(mapping) => mapping.data.customData.content,
			);
			expect(script_contents.join('\n')).toContain('const inner = 1;');
			for (const class_name of ['a', 'b']) {
				const offset = source.indexOf(`class="${class_name}"`) + 'class="'.length;
				const mapping = result.mappings.find(
					(/** @type {CodeMapping} */ entry) =>
						entry.sourceOffsets[0] === offset && entry.lengths[0] === class_name.length,
				);
				expect(mapping?.data.customData?.hover).toContain(`.${class_name}`);
			}
		});
		it('keeps assigned style blocks anchored in type-only output', () => {
			const source = `function C() @{
		const styles = <style>
			.logo { display: block; }
		</style>;

		<div class={styles.logo} />
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_offset = source.indexOf('<style>') + 1;
			const mapping = result.mappings.find((entry) => {
				const start = entry.sourceOffsets[0];
				const end = start + entry.lengths[0];
				return source_offset >= start && source_offset < end;
			});

			expect(result.code).toContain('<style></style>');
			expect(result.code).toContain('const styles = {');
			expect(result.code).not.toContain('(<style></style>,');
			expect(result.code).toContain("'logo'");
			expect(mapping).toBeDefined();
			expect(mapping?.data.completion).toBe(true);
			expect(mapping?.data.verification).toBe(false);
		});
		it('keeps class attribute source mappings narrowed to the attribute name', () => {
			const source = `function C() @{ <div class="app" /> }`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_offset = source.indexOf('class');
			const mapping = result.mappings.find((entry) => {
				const start = entry.sourceOffsets[0];
				const end = start + entry.lengths[0];
				return source_offset >= start && source_offset <= end;
			});

			expect(
				mapping &&
					source.slice(mapping.sourceOffsets[0], mapping.sourceOffsets[0] + mapping.lengths[0]),
			).toBe('class');
		});
		it('maps nested scoped class definitions to their own selectors', () => {
			const source = `function C() @{
	<>
		<div class="app">
			<div class="card"></div>
		</div>
		<style>
			.app { display: block; }
			.card { padding: 1rem; }
		</style>
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_offset = source.indexOf('card');
			const mapping = result.mappings.find((entry) => {
				const start = entry.sourceOffsets[0];
				const end = start + entry.lengths[0];
				return source_offset >= start && source_offset <= end;
			});

			expect(mapping).toBeDefined();
			expect(mapping?.data.completion).toBe(true);
		});
		it('element with attribute spread', () =>
			expect_maps(`function C() @{
	const o = {};
	<div {...o} />
}`));

		// Regression for the original useState<…> crash that started this
		// whole line of investigation — kept as an end-to-end shape check.
		it('calls with explicit type arguments', () =>
			expect_maps(
				`function Test() @{
	const [foo, setFoo] = useState<string | null>(null);
}`,
			));
		it('type annotation on array destructuring pattern', () =>
			expect_maps(
				`function C() @{
	const [s, setS]: [boolean, React.Dispatch<React.SetStateAction<boolean>>] = useState(true);
}`,
			));

		// Class TS shape: type parameters, generic super class, implements clause.
		// esrap's ClassDeclaration printer omits typeParameters/superTypeArguments/
		// implements; without a wrapper the type-position child nodes are dropped
		// from the generated output and segments.js can't resolve their positions.
		it('class with type parameters', () =>
			expect_maps(`class Foo<T> { x: T | null = null; } function C() @{}`));
		it('class with generic extends', () =>
			expect_maps(`class Foo extends Bar<string> {} function C() @{}`));
		it('class with implements clause', () =>
			expect_maps(`interface I { x: number } class Foo implements I { x = 1 } function C() @{}`));
		it('class with generic implements', () =>
			expect_maps(
				`interface I<T> { x: T } class Foo implements I<string> { x = '' as string } function C() @{}`,
			));
		it('class expression with type parameters', () =>
			expect_maps(`function C() @{
	const F = class<T> { x: T | null = null; };
}`));
		it('maps class type positions, field annotations, and decorators', () => {
			// An unmapped name drops its diagnostic, so `value!: Missing` type-checked clean.
			const source = `declare function classDec(...args: any[]): any;
declare function fieldDec(...args: any[]): any;
declare function methodDec(...args: any[]): any;
declare function exprDec(...args: any[]): any;
declare const key: unique symbol;
declare class Base<T> {}
@classDec export abstract class Model<P extends ClassBound> extends Base<SuperArg> implements Shape<ImplArg>, OtherShape {
	@fieldDec value!: FieldType;
	static count: StaticType = null!;
	'quoted': QuotedType;
	0: NumericType;
	[key]: ComputedType;
	#secret: PrivateType = null!;
	declare declared: DeclaredType;
	accessor acc: AccessorType = null!;
	abstract ab: AbstractType;
	optional?: OptionalType;
	@methodDec method<M extends MethodBound>(): void {}
	overload<O extends OverloadBound>(o: O): void;
	overload(o: unknown) {}
}
const Expr = @exprDec class<E extends ExprBound> implements ExprShape { field!: ExprField; };
function C() @{}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			/** @param {string} text @param {string} [prefix] */
			const mapped = (text, prefix = '') => {
				const offset = source.indexOf(prefix + text) + prefix.length;
				return result.mappings.some(
					(mapping) => mapping.sourceOffsets[0] === offset && mapping.lengths[0] === text.length,
				);
			};
			const types = [
				'ClassBound',
				'SuperArg',
				'Shape',
				'ImplArg',
				'OtherShape',
				'FieldType',
				'StaticType',
				'QuotedType',
				'NumericType',
				'ComputedType',
				'PrivateType',
				'DeclaredType',
				'AccessorType',
				'AbstractType',
				'OptionalType',
				'MethodBound',
				'OverloadBound',
				'ExprBound',
				'ExprShape',
				'ExprField',
			];
			const decorators = ['classDec', 'fieldDec', 'methodDec', 'exprDec'];
			expect(types.filter((name) => !mapped(name))).toEqual([]);
			expect(decorators.filter((name) => !mapped(name, '@'))).toEqual([]);
		});

		// Method shorthand and class methods with type parameters / return types.
		it('class method with type parameters', () =>
			expect_maps(`class Foo { bar<T>(x: T): T { return x; } } function C() @{}`));
		it('class method with return type', () =>
			expect_maps(`class Foo { bar(x: number): string { return ''; } } function C() @{}`));

		// TS-only class members: constructor parameter properties and bodyless
		// methods (TSDeclareMethod: overloads, abstract, optional).
		it('constructor parameter properties', () =>
			expect_maps(
				`class Foo { constructor(private readonly a: number, public b = 1, protected c?: string) {} } function C() @{}`,
			));
		it('override parameter property', () =>
			expect_maps(
				`class A { constructor(public n: number) {} } class B extends A { constructor(override readonly n: number) { super(n); } } function C() @{}`,
			));
		it('keeps parameter property modifiers in the virtual TS', () => {
			const { code } = compile_to_volar_mappings(
				`class A { constructor(public n: number) {} } class B extends A { constructor(public override readonly n: number) { super(n); } } function C() @{}`,
				'App.tsrx',
				{ loose: true },
			);
			expect(code).toContain('constructor(public override readonly n: number)');
		});
		it('method overload signatures', () =>
			expect_maps(
				`class Foo { f(x: string): string; f<T>(x: T): T; f(x: any) { return x; } } function C() @{}`,
			));
		it('abstract class members', () =>
			expect_maps(
				`abstract class Foo { abstract m(x: number): number; abstract readonly p: string; abstract accessor v: number; } function C() @{}`,
			));
		it('optional method signature', () =>
			expect_maps(`class Foo { m?(): void; } function C() @{}`));
		it('maps bodyless method names through their MethodDefinition key', () => {
			// The parser emits bodyless methods as MethodDefinition { key, value:
			// TSDeclareMethod }, so the key is mapped by MethodDefinition and the
			// TSDeclareMethod case only walks the signature.
			const source = `abstract class Foo { fmt(x: string): string; fmt(x: any) { return x; } abstract area(): number; opt?(): void; } function C() @{}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			/** @param {number} offset @param {number} length */
			const mapped = (offset, length) =>
				result.mappings.some(
					(mapping) => mapping.sourceOffsets[0] === offset && mapping.lengths[0] === length,
				);
			expect(mapped(source.indexOf('fmt(x: string)'), 3)).toBe(true);
			expect(mapped(source.indexOf('area()'), 4)).toBe(true);
			expect(mapped(source.indexOf('opt?()'), 3)).toBe(true);
		});
		it('maps parameter property names and annotations', () => {
			const source = `class Foo { constructor(private readonly start: Date, public step: Date = new Date()) {} } function C() @{}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			/** @param {string} text */
			const mapped = (text) => {
				const offset = source.indexOf(text);
				return result.mappings.some(
					(mapping) => mapping.sourceOffsets[0] === offset && mapping.lengths[0] === text.length,
				);
			};
			expect(mapped('start')).toBe(true);
			expect(mapped('step')).toBe(true);
			expect(mapped('Date')).toBe(true);
		});
		it('object method shorthand with type parameters', () =>
			expect_maps(`function C() @{
	const o = { foo<T>(x: T): T { return x; } };
}`));
		// Non-method properties whose value happens to be a FunctionExpression
		// (`node.method === false`) must not be reprinted as method shorthand;
		// the Property override gates on `node.method`.
		it('property with function expression value', () =>
			expect_maps(`function C() @{
	const o = { foo: function() { return 1; } };
}`));
		it('property with named function expression value', () =>
			expect_maps(
				`function C() @{
	const o = { foo: function bar() { return 1; } };
}`,
			));
		it('property with async function expression value', () =>
			expect_maps(
				`function C() @{
	const o = { foo: async function() { return 1; } };
}`,
			));
		it('object literal getter', () =>
			expect_maps(`function C() @{
	const o = { get x() { return 1; } };
}`));
		it('object literal setter', () =>
			expect_maps(`function C() @{
	const o = { set x(v: number) {} };
}`));
		it('object literal getter with return type', () =>
			expect_maps(`function C() @{
	const o = { get x(): number { return 1; } };
}`));

		// TS type operators / mapped / parenthesized types.
		it('keyof type operator', () => expect_maps(`type K<T> = keyof T; function C() @{}`));
		it('readonly type operator', () => expect_maps(`type R = readonly string[]; function C() @{}`));
		it('parenthesized type annotation', () =>
			expect_maps(`function C(p: { x: (string | number) }) @{}`));
		it('mapped type', () => expect_maps(`type M<T> = { [K in keyof T]: T[K] }; function C() @{}`));
		it('mapped type with as remapping', () =>
			expect_maps(
				`type M<T> = { [K in keyof T as \`__\${string & K}\`]: T[K] }; function C() @{}`,
			));
		it('object type keyword', () =>
			expect_maps(`function f(x: object): object { return x; } function C() @{}`));

		// import type / `{ type X }` imports.
		it('import type declaration', () =>
			expect_maps(`import type { ReactNode } from 'react'; function C() @{}`));
		it('inline type import specifier', () =>
			expect_maps(`import { type ReactNode, useState } from 'react'; function C() @{}`));
		it('submodule import declaration', () =>
			expect_maps(`module server {
	export function load() {
		return 1;
	}
}

import { load } from server;

function C() @{
	load();
}`));

		// JS expressions whose esrap printer emits no leading/trailing location
		// marker, mirroring the existing IfStatement / NewExpression cases.
		it('UpdateExpression postfix', () =>
			expect_maps(`function C() @{
	let x = 0;
	x++;
}`));
		it('UpdateExpression prefix', () =>
			expect_maps(`function C() @{
	let x = 0;
	++x;
}`));
		it('UnaryExpression', () =>
			expect_maps(
				`function C() @{
	const x = !true;
	const y = -1;
	const z = typeof x;
}`,
			));
		it('YieldExpression', () =>
			expect_maps(`function* gen() { yield 1; yield* [2, 3]; } function C() @{}`));
		it('AssignmentPattern with type', () =>
			expect_maps(`function f(x: number = 1): number { return x; } function C() @{}`));

		// Arrow with default parameter and return type — combines AssignmentPattern
		// with the ArrowFunctionExpression returnType visitor.
		it('arrow with default-typed parameter and return type', () =>
			expect_maps(`function C() @{
	const f = (x: number = 1): number => x + 1;
}`));

		// TSInstantiationExpression: `identity<string>` used as a value.
		it('TSInstantiationExpression', () =>
			expect_maps(
				`function identity<T>(x: T): T { return x; } const f = identity<string>; function C() @{}`,
			));

		// TSExpressionWithTypeArguments shows up in generic extends/implements.
		// (Already covered by 'class with generic extends'/'class with generic implements'.)
	});

	describe(`[${name}] raw source maps cover one-line guarded return if statements`, () => {
		it('maps the if keyword in plain functions', () => {
			const source = `function f(x) {
	if (x) return true
	return false
}`;
			const result = compile(source, 'App.tsrx');
			const [src_to_gen_map] = build_src_to_gen_map(
				result.map,
				new Map(),
				build_line_offsets(result.code),
				result.code,
			);

			expect(() => get_generated_position(2, 1, src_to_gen_map)).not.toThrow();
		});
	});

	describe(`[${name}] raw source maps cover arrow functions`, () => {
		it('maps the whole arrow function start and end', () => {
			const source = `function C() @{
	const f = (x: number): number => x + 1;
}`;
			const result = compile(source, 'App.tsrx');
			const [src_to_gen_map] = build_src_to_gen_map(
				result.map,
				new Map(),
				build_line_offsets(result.code),
				result.code,
			);
			const source_line_offsets = build_source_line_offsets(source);
			const arrow_start = source.indexOf('(x: number)');
			const arrow_end = source.indexOf(';', arrow_start);
			const start = offset_to_line_col(arrow_start, source_line_offsets);
			const end = offset_to_line_col(arrow_end, source_line_offsets);

			expect(() => get_generated_position(start.line, start.column, src_to_gen_map)).not.toThrow();
			expect(() => get_generated_position(end.line, end.column, src_to_gen_map)).not.toThrow();
		});
	});

	describe(`[${name}] Volar mappings cover arrow functions`, () => {
		it('adds a verification-only mapping for the whole arrow function', () => {
			const source = `function C() @{
	const f = (x: number): number => x + 1;
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_arrow = '(x: number): number => x + 1';
			const source_offset = source.indexOf(source_arrow);
			const generated_offset = result.code.indexOf(source_arrow);
			const mapping = find_exact_mapping(
				result.mappings,
				source_offset,
				generated_offset,
				source_arrow.length,
			);

			expect(mapping?.data.verification).toBe(true);
			expect(mapping?.data.completion).toBeUndefined();
			expect(mapping?.data.semantic).toBeUndefined();
			expect(mapping?.data.navigation).toBeUndefined();
		});
	});

	describe(`[${name}] raw source maps cover class-like guarded return if statements`, () => {
		/**
		 * @param {string} source
		 * @param {number} line
		 * @param {number} column
		 */
		const expect_if_mapping = (source, line, column) => {
			const result = compile(source, 'App.tsrx');
			const [src_to_gen_map] = build_src_to_gen_map(
				result.map,
				new Map(),
				build_line_offsets(result.code),
				result.code,
			);

			expect(() => get_generated_position(line, column, src_to_gen_map)).not.toThrow();
		};

		it('maps the if keyword in class methods', () => {
			expect_if_mapping(
				`class Foo {
	bar(x) {
		if (x) return true
		return false
	}
}`,
				3,
				2,
			);
		});

		it('maps the if keyword in async class methods', () => {
			expect_if_mapping(
				`class Foo {
	async bar(x) {
		if (x) return true
		return false
	}
}`,
				3,
				2,
			);
		});

		it('maps the if keyword in static class methods', () => {
			expect_if_mapping(
				`class Foo {
	static bar(x) {
		if (x) return true
		return false
	}
}`,
				3,
				2,
			);
		});

		it('maps the if keyword in class getters', () => {
			expect_if_mapping(
				`class Foo {
	get bar() {
		if (cond) return true
		return false
	}
}`,
				3,
				2,
			);
		});

		it('maps the if keyword in class field arrows', () => {
			expect_if_mapping(
				`class Foo {
	bar = (x) => {
		if (x) return true
		return false
	}
}`,
				3,
				2,
			);
		});

		it('maps the if keyword in object method shorthand', () => {
			expect_if_mapping(
				`const foo = {
	bar(x) {
		if (x) return true
		return false
	}
}`,
				3,
				2,
			);
		});
	});

	describe(`[${name}] Volar mappings cover declaration keywords`, () => {
		/**
		 * @param {string} source
		 */
		const expect_class_keyword_mapping = (source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_class_offset = source.indexOf('class');
			const generated_class_offset = result.code.indexOf('class');
			const mapping = find_exact_mapping(
				result.mappings,
				source_class_offset,
				generated_class_offset,
				'class'.length,
			);
			expect(mapping?.data.structure).toBe(true);
		};

		it('maps named class keywords', () => {
			expect_class_keyword_mapping(`class Store {
	value = 1;
}`);
		});

		it.each([
			['decorated', 'declare function dec(...args: unknown[]): any;\n@dec class Store {}'],
			[
				'exported decorated',
				'declare function dec(...args: unknown[]): any;\nexport @dec class Store {}',
			],
			['abstract', 'abstract class Store {}'],
			['declared', 'declare class Store {}'],
			['expression', 'const Store = class {};'],
		])('maps the class keyword of a %s class', (_kind, source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_class_offset = source.search(/\bclass\b/);
			const generated_class_offset = result.code.search(/\bclass\b/);
			const mapping = find_exact_mapping(
				result.mappings,
				source_class_offset,
				generated_class_offset,
				'class'.length,
			);
			expect(mapping).toBeDefined();
		});

		it('maps anonymous default class keywords', () => {
			expect_class_keyword_mapping(`export default class {
	value = 1;
}`);
		});

		it('maps JSX function keywords as function keywords', () => {
			const source = `export function App() { return <div />; }`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const source_function_offset = source.indexOf('function');
			const generated_function_offset = result.code.indexOf('function');
			const mapping = find_exact_mapping(
				result.mappings,
				source_function_offset,
				generated_function_offset,
				'function'.length,
			);

			expect(mapping).toBeDefined();
		});
	});

	describe(`[${name}] member-expression element names map each side independently`, () => {
		it('gives <Icons.Button></Icons.Button> distinct opening and closing id mappings', () => {
			const source = `function App() @{
	<Icons.Button>{'x'}</Icons.Button>
}`;
			const opening_icons = source.indexOf('Icons.Button');
			const closing_icons = source.indexOf('Icons.Button', opening_icons + 1);
			const opening_button = opening_icons + 'Icons.'.length;
			const closing_button = closing_icons + 'Icons.'.length;

			const result = compile_to_volar_mappings(source, 'App.tsrx');
			/**
			 * @param {number} offset
			 * @param {number} length
			 */
			const mapping_at = (offset, length) =>
				result.mappings.find(
					(/** @type {{ sourceOffsets: number[], lengths: number[] }} */ m) =>
						m.sourceOffsets[0] === offset && m.lengths[0] === length,
				);

			expect(mapping_at(opening_icons, 'Icons'.length)).toBeDefined();
			expect(mapping_at(closing_icons, 'Icons'.length)).toBeDefined();
			expect(mapping_at(opening_button, 'Button'.length)).toBeDefined();
			expect(mapping_at(closing_button, 'Button'.length)).toBeDefined();
		});
	});

	describe(`[${name}] loop key clauses map to one emitted key`, () => {
		const BODIES = {
			'@if': `@if (item.visible) {
				<li>{item.id}</li>
			} @else {
				<li>{'hidden'}</li>
			}`,
			'@switch': `@switch (item.visible) {
				@case true: {
					<li>{item.id}</li>
				}
				@default: {
					<>{'hidden'}</>
				}
			}`,
		};

		/**
		 * @param {string} body
		 * @returns {number}
		 */
		const count_key_clause_mappings = (body) => {
			const source = `function App(props: { items: { id: string; visible: boolean }[] }) @{
	<ul>
		@for (const item of props.items; key item.id) {
			${body}
		}
	</ul>
}`;
			const key_offset = source.indexOf('key item.id') + 'key '.length;
			const result = compile_to_volar_mappings(source, 'App.tsrx');
			return result.mappings.filter(
				(/** @type {{ sourceOffsets: number[] }} */ m) => m.sourceOffsets[0] === key_offset,
			).length;
		};

		for (const [directive, body] of Object.entries(BODIES)) {
			it(`maps the key clause as for a single element when the loop renders through ${directive}`, () => {
				// Branches may each carry a copy of the key, but only one copy maps
				// back to the clause.
				expect(count_key_clause_mappings(body)).toBe(
					count_key_clause_mappings('<li>{item.id}</li>'),
				);
			});
		}
	});

	describe(`[${name}] optional TypeScript identifiers keep mappings`, () => {
		it('maps manually printed optional tuple labels and function parameters', () => {
			const source = `export type OptionalTuple = [tupleRequired: string, tupleMaybe?: string];
export type OptionalFn = (fnRequired: string, fnMaybe?: string) => void;
export function optionalFn(declRequired: string, declMaybe?: string) {
	todo(declRequired, declMaybe);
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');

			/**
			 * @param {string} identifier
			 * @param {string} sourceNeedle
			 */
			const expect_identifier_mapping = (identifier, sourceNeedle) => {
				const generated_needle = sourceNeedle;
				const source_offset = source.indexOf(sourceNeedle);
				const generated_offset = result.code.indexOf(generated_needle);
				const mapping = result.mappings.find(
					(
						/** @type {{ sourceOffsets: number[], generatedOffsets: number[], lengths: number[], generatedLengths: number[] }} */ m,
					) =>
						m.sourceOffsets[0] === source_offset &&
						m.generatedOffsets[0] === generated_offset &&
						m.lengths[0] === identifier.length &&
						m.generatedLengths[0] === identifier.length,
				);

				expect(source_offset).toBeGreaterThan(-1);
				expect(generated_offset).toBeGreaterThan(-1);
				expect(mapping).toBeDefined();
			};

			expect(result.errors).toEqual([]);
			expect(result.code).toContain('tupleMaybe?: string');
			expect(result.code).toContain('fnMaybe?: string');
			expect(result.code).toContain('declMaybe?: string');
			expect_identifier_mapping('tupleMaybe', 'tupleMaybe?: string');
			expect_identifier_mapping('fnMaybe', 'fnMaybe?: string');
			expect_identifier_mapping('declMaybe', 'declMaybe?: string');
		});
	});

	// TypeScript checks each source; the first program also reads its library.
	describe(`[${name}] class member modifiers (#235)`, { timeout: 30_000 }, () => {
		// esrap writes a member's modifiers in an order of its own, which
		// TypeScript doesn't always accept (`override static m()` is TS1029, and
		// Babel rejects it), so the printer keeps the source's.
		const members = [
			'public static override m() {}',
			'public abstract override n(): void;',
			'public declare a: number;',
			'static declare b: number;',
			'readonly abstract c: number;',
		];
		const source = `class Base {
	static m() {}
	n() {}
}
export abstract class A extends Base {
${members.map((member) => `\t${member}`).join('\n')}
}
`;

		it('prints them in the order the source has them', () => {
			const build = compile(source, 'App.tsrx');
			const editor = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			for (const member of members) {
				expect(build.code).toContain(member);
				expect(editor.code).toContain(member);
			}
			expect(output_type_errors(editor.code), editor.code).toEqual([]);
		});

		it('maps each of them for diagnostics', () => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const regex_modifier = /\b(?:public|static|override|abstract|declare|readonly)\b/g;
			let count = 0;
			for (const member of members) {
				const member_start = source.indexOf(member);
				for (const match of member.matchAll(regex_modifier)) {
					const offset = member_start + /** @type {number} */ (match.index);
					const mapping = result.mappings.find(
						(mapping) =>
							mapping.sourceOffsets[0] === offset && mapping.lengths[0] === match[0].length,
					);
					assert(mapping, `${match[0]} at ${offset} has no mapping`);
					expect(isDiagnosticsEnabled(mapping.data)).toBe(true);
					const generated = mapping.generatedOffsets[0];
					expect(result.code.slice(generated, generated + match[0].length)).toBe(match[0]);
					count++;
				}
			}
			expect(count).toBe(12);
		});

		// TypeScript reports the first error of a member's modifiers at one of
		// them. The editor shows a mistake the parser records once, TypeScript's
		// when it reports the same code at the same place.
		it.each([
			'abstract class A {\n\tabstract async m(): Promise<void>;\n}',
			'abstract class A {\n\tasync abstract m(): Promise<void>;\n}',
			'abstract class A {\n\tpublic abstract async m(): Promise<void>;\n}',
			'abstract class A {\n\tabstract /* note */ async *m(): AsyncGenerator<number>;\n}',
			'abstract class A {\n\tprivate abstract m(): void;\n}',
			'abstract class A {\n\tabstract private m(): void;\n}',
			'abstract class A {\n\tabstract public m(): void;\n}',
			'class A {\n\taccessor static x = 1;\n}',
			'class A {\n\tstatic public x = 1;\n}',
			'class A {\n\tasync static m() {}\n}',
			'class A {\n\tasync static public m() {}\n}',
			'abstract class A {\n\tabstract async static m(): Promise<void>;\n}',
			'class A {\n\tasync constructor() {}\n}',
			'class A {\n\tconstructor(readonly public x: number) {}\n}',
			'declare class A {\n\tasync m(): Promise<void>;\n}',
			'export function C() @{\n\tabstract class A {\n\t\tabstract async m(): Promise<void>;\n\t}\n\t<div />\n}',
		])('reports the modifier error of %j where TypeScript does', (source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const map = new SourceMap(result.mappings);
			/** @type {string[]} */
			const shown = [];
			for (const diagnostic of type_diagnostics(result.code, '/output.tsx')) {
				const start = /** @type {number} */ (diagnostic.start);
				for (const [source_start] of map.toSourceRange(
					start,
					start + /** @type {number} */ (diagnostic.length),
					true,
					isDiagnosticsEnabled,
				)) {
					shown.push(`TS${diagnostic.code}@${source_start}`);
					break;
				}
			}
			const expected = source.includes('@{')
				? [`TS1243@${source.indexOf('async')}`]
				: type_diagnostics(source, '/input.ts').map(
						(diagnostic) => `TS${diagnostic.code}@${diagnostic.start}`,
					);
			expect(expected).not.toEqual([]);
			expect(shown).toEqual(expected);
			// The parser records no other mistake, and none twice.
			const recorded = result.errors.map((error) => `${error.code}@${error.pos}`);
			expect(recorded.filter((error) => !expected.includes(error))).toEqual([]);
			expect(new Set(recorded).size).toBe(recorded.length);
		});
	});

	describe(`[${name}] private names keep mappings`, () => {
		it('maps each private name, including its #, to the generated name', () => {
			// TypeScript reports private-name diagnostics on the whole `#name`, so an
			// unmapped name let `#value: number = 'bad'` type-check clean.
			const source = `export class Model {
	#value: number = 1;
	static #count = 0;
	accessor #flag = false;
	#Tag = 'div';
	get #size() { return this.#value; }
	#run() { return Model.#count; }
	static has(o: object) { return #value in o; }
	render() { return <{this.#Tag}>{'x'}</{this.#Tag}>; }
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);

			const unmapped = [...source.matchAll(/#\w+/g)]
				.filter(
					({ 0: text, index }) =>
						!result.mappings.some(
							(/** @type {CodeMapping} */ mapping) =>
								mapping.sourceOffsets[0] === index &&
								mapping.lengths[0] === text.length &&
								mapping.data.verification &&
								result.code.slice(
									mapping.generatedOffsets[0],
									mapping.generatedOffsets[0] + mapping.generatedLengths[0],
								) === text,
						),
				)
				.map(({ 0: text, index }) => `${text}@${index}`);
			expect(unmapped).toEqual([]);
		});
	});

	describe(`[${name}] primitive type keywords keep mappings`, () => {
		const keywords = [
			'any',
			'unknown',
			'number',
			'object',
			'boolean',
			'bigint',
			'string',
			'symbol',
			'void',
			'undefined',
			'null',
			'never',
			'this',
		];
		// No `function` keyword anywhere, so the lexer collects no keyword tokens.
		const source = `export class Model {\n${keywords
			.map((keyword, index) => `\tm${index}(): ${keyword} {}`)
			.join('\n')}\n}`;

		it('maps each keyword to the generated keyword', () => {
			// TypeScript reports a missing return (TS2355) on the whole return
			// type, so an unmapped `number` let `value(): number {}` type-check clean.
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);

			const unmapped = keywords.filter((keyword, index) => {
				const start = source.indexOf(`m${index}(): `) + `m${index}(): `.length;
				return !result.mappings.some(
					(/** @type {CodeMapping} */ mapping) =>
						mapping.sourceOffsets[0] === start &&
						mapping.lengths[0] === keyword.length &&
						mapping.data.verification &&
						result.code.slice(
							mapping.generatedOffsets[0],
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
						) === keyword,
				);
			});
			expect(unmapped).toEqual([]);
		});

		it('does not map a method value as a function keyword', () => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const value_starts = keywords.map((_, index) => source.indexOf(`m${index}(`) + 2);
			expect(
				result.mappings.filter((/** @type {CodeMapping} */ mapping) =>
					value_starts.includes(mapping.sourceOffsets[0]),
				),
			).toEqual([]);
		});
	});

	describe(`[${name}] superclass expressions keep mappings`, () => {
		/**
		 * Verification mappings over exactly `base`, the superclass in `source`.
		 * @param {string} source
		 * @param {string} base
		 */
		const whole_span_mappings = (source, base) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const start = source.indexOf(`extends ${base}`) + 'extends '.length;
			return result.mappings.filter(
				(/** @type {CodeMapping} */ mapping) =>
					mapping.sourceOffsets[0] === start &&
					mapping.lengths[0] === base.length &&
					mapping.data.verification &&
					result.code
						.slice(
							mapping.generatedOffsets[0],
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
						)
						.replace(/\s/g, '') === base.replace(/\s/g, ''),
			);
		};

		it.each([
			'createBase()',
			'mixin(\n\tBase\n)',
			'registry?.get()',
			'(flag ? Base : Other)',
			'(Base as unknown as {})',
			'[]',
		])('maps the whole superclass expression: %s', (base) => {
			// TypeScript reports a non-constructor base (TS2507) on the whole
			// expression, so an unmapped end let `extends createBase()` type-check clean.
			expect(whole_span_mappings(`export class Model extends ${base} {}`, base)).toHaveLength(1);
			expect(whole_span_mappings(`const Model = class extends ${base} {};`, base)).toHaveLength(1);
		});

		it.each(['Base', 'ns.Base', 'new Factory()'])(
			'adds no second mapping for a base that already maps its whole span: %s',
			(base) => {
				expect(whole_span_mappings(`export class Model extends ${base} {}`, base)).toHaveLength(1);
			},
		);
	});

	describe(`[${name}] whole calls and parenthesized expressions keep mappings`, () => {
		/**
		 * Verification mappings over exactly `expression`, the first one in `source`
		 * at or after `after`, whose generated text is the same expression.
		 * @param {string} source
		 * @param {string} expression
		 * @param {string} [after]
		 */
		const whole_span_mappings = (source, expression, after = '') => {
			/** @param {string} code without whitespace or trailing commas */
			const normalize = (code) => code.replace(/\s/g, '').replace(/,\)/g, ')');
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const start = source.indexOf(expression, source.indexOf(after));
			return result.mappings.filter(
				(/** @type {CodeMapping} */ mapping) =>
					mapping.sourceOffsets[0] === start &&
					mapping.lengths[0] === expression.length &&
					mapping.data.verification &&
					normalize(
						result.code.slice(
							mapping.generatedOffsets[0],
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
						),
					) === normalize(expression),
			);
		};

		it.each([
			['const items = [...createBase()];', 'createBase()'],
			['createBase()();', 'createBase()()'],
			['createBase()();', 'createBase()'],
			['(plain)();', '(plain)()'],
			['(plain)();', '(plain)'],
			['if (createVoid()) {}', 'createVoid()'],
			['const frozen = createBase() as const;', 'createBase()'],
			['createBase(\n\t\t1,\n\t)();', 'createBase(\n\t\t1,\n\t)'],
			['maybe?.()();', 'maybe?.()'],
			['(plain || other)();', '(plain || other)'],
			['((plain))();', '(plain)'],
		])('maps the whole expression once in `%s`: %s', (statement, expression) => {
			// TypeScript reports TS2488 on a spread argument, TS2349 on a callee,
			// TS1345 on a `void` condition and TS1355 on an `as const` operand, all
			// over the whole expression, so an unmapped end dropped each of them.
			const source = `export function run() {\n\t${statement}\n}`;
			expect(whole_span_mappings(source, expression, statement)).toHaveLength(1);
		});

		it('maps the whole call in a component body', () => {
			const source = `export function App() @{
	const items = [...createBase()];
	<div>{items.length}</div>
}`;
			expect(whole_span_mappings(source, 'createBase()')).toHaveLength(1);
		});

		it('maps the whole call in an attribute value', () => {
			// The compiler prints the arrow body over several lines, so the
			// attribute's own mapping no longer lines up with the call inside it.
			const source = `export function App() @{
	<div onClick={() => { if (createVoid()) {} }} />
}`;
			expect(whole_span_mappings(source, 'createVoid()')).toHaveLength(1);
		});

		it('adds no whole-span mapping over parentheses around a compiled directive', () => {
			// The parentheses are the author's, but the expression inside them is
			// generated, so an error in it must not be reported over the source span.
			const source = `export function App(props: { on: boolean }) @{
	const badge = (@if (props.on) { <b>on</b> }) || 'off';
	<div>{badge}</div>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const expression = '(@if (props.on) { <b>on</b> })';
			const start = source.indexOf(expression);
			expect(
				result.mappings.filter(
					(/** @type {CodeMapping} */ mapping) =>
						mapping.sourceOffsets[0] === start && mapping.lengths[0] === expression.length,
				),
			).toEqual([]);
		});
	});

	describe(`[${name}] an expression in a container the compiler makes around it`, () => {
		// Solid prints an `@if` test as `when={…}` and a `@for` key as
		// `keyed={(item) => …}`, in a container with the expression's location.
		// The container's mapping started at the `{`, so TypeScript's error on
		// the expression was reported one character, or the arrow's length, later
		// in the source.
		const wrap = (/** @type {string} */ directive) =>
			`export function App(props: { n: number; items: number[] }) @{\n\t<ul>\n\t\t${directive} {\n\t\t\t<li />\n\t\t}\n\t</ul>\n}\n`;
		it.each([
			['an `@if` test', '@if (props.n as string)', 'props.n as string'],
			[
				'an `@if` test that starts with an object',
				'@if ({ n: props.n } as string)',
				'{ n: props.n } as string',
			],
			[
				'a `@for` key',
				'@for (const item of props.items; key props.n as string)',
				'props.n as string',
			],
			[
				'a `@for` key in parentheses',
				'@for (const item of props.items; key (props.n as string))',
				'props.n as string',
			],
		])('reports an error on %s on the expression', (_, directive, text) => {
			const source = wrap(directive);
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const map = new SourceMap(result.mappings);
			/** @type {string[]} */
			const shown = [];
			for (const diagnostic of type_diagnostics(result.code, '/output.tsx')) {
				if (diagnostic.code !== 2352) continue;
				const start = /** @type {number} */ (diagnostic.start);
				for (const [source_start, source_end] of map.toSourceRange(
					start,
					start + /** @type {number} */ (diagnostic.length),
					true,
					isDiagnosticsEnabled,
				)) {
					shown.push(source.slice(source_start, source_end));
					break;
				}
			}
			expect(shown).toEqual([text]);
		});
	});

	describe(`[${name}] a member expression where other code starts at the same position (#1392)`, () => {
		// The printer can write other code that starts at the same source position
		// before a member expression: the `(` of a parenthesized sequence, or a key
		// function the compiler makes from a `@for` key. The member expression maps
		// from its own text.
		it.each([
			[
				'the first expression of a sequence',
				'export function App(props: { counts: { a: number } }) @{\n\tconst k = () => 1;\n\tconst value = (props.counts.a++, k());\n\t<p>{value}</p>\n}\n',
				'props.counts.a',
				[],
			],
			[
				'a `@for` key',
				'export function App(props: { items: { id: number }[] }) @{\n\t<ul>\n\t\t@for (const item of props.items; key item.id) {\n\t\t\t<li />\n\t\t}\n\t</ul>\n}\n',
				'item.id',
				// Solid also maps the `keyed={…}` it makes around the key function,
				// which has the key's location, from where the key is printed.
				name === 'solid' ? ['item.id'] : [],
			],
		])('maps %s from its own text', (_, source, text, others) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const start = source.indexOf(text);
			const texts = result.mappings
				.filter(
					(mapping) => mapping.sourceOffsets[0] === start && mapping.lengths[0] === text.length,
				)
				.map((mapping) =>
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + mapping.generatedLengths[0],
					),
				);
			expect(texts).toEqual([...others, text]);
		});
	});

	describe(`[${name}] this and super keep mappings`, () => {
		it('maps each bare this and super to the generated keyword', () => {
			// TypeScript reports on the bare keyword (TS2683 implicit `this`, TS17009
			// `this` before `super()`), so an unmapped `this` let both type-check clean.
			const source = `class Base {}
export class Derived extends Base {
	constructor() {
		this;
		super();
	}
}
export function read(flag: boolean) {
	return [this, this!, this as unknown, flag ? this : null, ...this, this()];
}
export function App() @{
	const value = this;
	<div>{String(value)}</div>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);

			const keywords = [...source.matchAll(/\b(?:this|super)\b/g)];
			expect(keywords).toHaveLength(9);
			const unmapped = keywords.filter(
				(match) =>
					!result.mappings.some(
						(/** @type {CodeMapping} */ mapping) =>
							mapping.sourceOffsets[0] === match.index &&
							mapping.lengths[0] === match[0].length &&
							mapping.data.verification &&
							result.code.slice(
								mapping.generatedOffsets[0],
								mapping.generatedOffsets[0] + mapping.generatedLengths[0],
							) === match[0],
					),
			);
			expect(unmapped.map((match) => `${match[0]}@${match.index}`)).toEqual([]);
		});
	});

	describe(`[${name}] nested type and option children keep mappings`, () => {
		/**
		 * Whether a verification mapping covers exactly the `text` that starts at
		 * `offset` in `source` and maps to the same text in the generated code.
		 * @param {{ code: string, mappings: CodeMapping[] }} result
		 * @param {number} offset
		 * @param {string} text
		 */
		const is_mapped = (result, offset, text) =>
			result.mappings.some(
				(mapping) =>
					mapping.sourceOffsets[0] === offset &&
					mapping.lengths[0] === text.length &&
					mapping.data.verification &&
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
					) === text,
			);

		it.each([
			['import type arguments', "export type A = import('./store').Store<Missing>;"],
			['typeof import type arguments', "export type B = typeof import('./store').create<Missing>;"],
			['import() options', "export const a = import('./data', { with: { type: Missing } });"],
			[
				'import.defer() options',
				"export const b = import.defer('./data', { with: { type: Missing } });",
			],
			['declare function parameter types', 'export declare function f(options: Missing): void;'],
			[
				'overload signature parameter types',
				'export function f(options: Missing): void;\nexport function f(options: unknown) {}',
			],
			['mapped type key remapping', 'export type M<T> = { [K in keyof T as Missing]: T[K] };'],
		])('maps a name in the %s', (_kind, source) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(is_mapped(result, source.indexOf('Missing'), 'Missing')).toBe(true);
		});

		it.each([
			"export type M = import('./store');",
			"export type M = import('./store').Store<string>;",
			"export type M = import('./store', { with: { 'resolution-mode': 'import' } }).Store;",
			"export type M = typeof import('./store').create<string>;",
		])('maps the whole import type in %j', (source) => {
			// TypeScript reports TS1340 (a module used as a type without `typeof`)
			// on the whole import type.
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const start = source.indexOf('import(');
			expect(is_mapped(result, start, source.slice(start, -1))).toBe(true);
		});

		it.each(['T[K]', '{}', '[K]', '() => void'])(
			'maps the whole key remapping type `as %s`',
			(type) => {
				// TypeScript reports a key type that is not a property key (TS2322) on
				// the whole remapping type.
				const source = `export type M<T> = { [K in keyof T as ${type}]: 1 };`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				expect(result.errors).toEqual([]);
				const start = source.indexOf(`as ${type}`) + 'as '.length;
				// The printer writes an empty type literal as `{  }`.
				const generated = result.mappings
					.filter(
						(mapping) =>
							mapping.sourceOffsets[0] === start &&
							mapping.lengths[0] === type.length &&
							mapping.data.verification,
					)
					.map((mapping) =>
						result.code
							.slice(
								mapping.generatedOffsets[0],
								mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
							)
							.replace(/\s+/g, ''),
					);
				expect(generated).toContain(type.replace(/\s+/g, ''));
			},
		);
	});

	describe(`[${name}] submodule import mappings`, () => {
		it('maps imported, local, and source identifiers in imports from submodules', () => {
			const source = `module server {
	export function load() {
		return 1;
	}
}

import { load as getLoad } from server;

function C() @{
	getLoad();
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');

			const source_load_offset = source.indexOf('load as');
			const source_get_load_offset = source.indexOf('getLoad }');
			const source_server_offset = source.indexOf('server;');
			const generated_load_offset = result.code.indexOf('load as getLoad');
			const generated_get_load_offset = result.code.indexOf('getLoad');
			const generated_server_offset = result.code.indexOf('server;', generated_load_offset);

			/**
			 * @param {number} sourceOffset
			 * @param {number} generatedOffset
			 * @param {number} length
			 */
			const expect_mapping = (sourceOffset, generatedOffset, length) => {
				const mapping = result.mappings.find(
					(
						/** @type {{ sourceOffsets: number[], generatedOffsets: number[], lengths: number[], generatedLengths: number[] }} */ m,
					) =>
						m.sourceOffsets[0] === sourceOffset &&
						m.generatedOffsets[0] === generatedOffset &&
						m.lengths[0] === length &&
						m.generatedLengths[0] === length,
				);
				expect(mapping).toBeDefined();
			};

			expect(result.errors).toEqual([]);
			expect(result.code).toContain('import { load as getLoad } from server;');
			expect_mapping(source_load_offset, generated_load_offset, 'load'.length);
			expect_mapping(source_get_load_offset, generated_get_load_offset, 'getLoad'.length);
			expect_mapping(source_server_offset, generated_server_offset, 'server'.length);
		});
	});

	describe(`[${name}] imports and re-exports in the editor code (#1029)`, () => {
		// TypeScript sorts each block of imports and re-exports that no blank line
		// splits, so the editor code has a blank line between them only where the
		// source has one, and writes a re-export as it is in the source.
		it.each([
			[
				'with no blank line',
				"import { label } from './label';\nexport * from './lib';\nexport { label as other } from './label';\n\nexport const x = label;\n",
				"import { label } from './label';\nexport * from './lib';\nexport { label as other } from './label';\n\nexport const x = label;",
			],
			[
				'with a blank line',
				"import { label } from './label';\n\nexport * from './lib';\nexport type { T } from './t';\nexport * as ns from './ns';\nexport type * from './types';\nexport const x = label;\n",
				"import { label } from './label';\n\nexport * from './lib';\nexport type { T } from './t';\nexport * as ns from './ns';\nexport type * from './types';\n\nexport const x = label;",
			],
			[
				'with a blank line between two of one kind',
				"export * from './z';\n\nexport * from './a';\nexport const x = 1;\n",
				"export * from './z';\n\nexport * from './a';\n\nexport const x = 1;",
			],
			[
				'on one line',
				"export * from './z'; export { a } from './a';\nexport const x = 1;\n",
				"export * from './z'; export { a } from './a';\n\nexport const x = 1;",
			],
			[
				'with a comment over two lines',
				"export * from './z'; /* a\n b */\nexport { a } from './a';\nexport const x = 1;\n",
				"export * from './z';\nexport { a } from './a';\n\nexport const x = 1;",
			],
			[
				'with an empty statement',
				"import { z } from './z';\n;\nimport { a } from './a';\nexport const x = [z, a];\n",
				"import { z } from './z';\nimport { a } from './a';\n\nexport const x = [z, a];",
			],
			[
				'on one line with a no-break space',
				"export * from './z';\u00a0export * from './a';\nexport const x = 1;\n",
				"export * from './z';\u00a0export * from './a';\n\nexport const x = 1;",
			],
			// A comment or an empty statement between two on one line has no mapping
			// an edit could go through, so they go on two lines, as esrap prints them.
			[
				'on one line with a comment',
				"export * from './z'; /* note */ export * from './a';\nexport const x = 1;\n",
				"export * from './z';\nexport * from './a';\n\nexport const x = 1;",
			],
			[
				'on one line with an empty statement',
				"import { z } from './z';; import { a } from './a';\nexport const x = [z, a];\n",
				"import { z } from './z';\nimport { a } from './a';\n\nexport const x = [z, a];",
			],
		])('prints them %s between them as written', (_label, source, expected) => {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain(expected);
		});

		it('maps the names of a re-export written as it is', () => {
			const source = "export { label as other } from './label';\nexport const x = 1;\n";
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			for (const name of ['label', 'other']) {
				const start = source.indexOf(name);
				const mapping = result.mappings.find(
					(mapping) => mapping.sourceOffsets[0] === start && mapping.lengths[0] === name.length,
				);
				assert(mapping, name);
				const generated = mapping.generatedOffsets[0];
				expect(result.code.slice(generated, generated + mapping.generatedLengths[0])).toBe(name);
			}
		});
	});

	describe(`[${name}] whole import mappings`, () => {
		/**
		 * Each import in the generated code: the range TypeScript reports an import
		 * on, and its end up to the next line, where an Organize Imports edit ends.
		 * @param {string} code
		 */
		function generated_imports(code) {
			const file = ts.createSourceFile(
				'App.tsx',
				code,
				ts.ScriptTarget.Latest,
				true,
				ts.ScriptKind.TSX,
			);
			return file.statements.filter(ts.isImportDeclaration).map((node) => ({
				module: /** @type {import('typescript').StringLiteral} */ (node.moduleSpecifier).text,
				start: node.getStart(file),
				end: node.getEnd(),
				line_end: code.indexOf('\n', node.getEnd()) + 1,
			}));
		}

		/**
		 * The source text Volar maps a generated range to. A diagnostic may start and
		 * end in two mappings; a code-action edit must start and end in one.
		 * @param {string} source
		 * @param {CodeMapping[]} mappings
		 * @param {number} start
		 * @param {number} end
		 * @param {'diagnostic' | 'edit'} kind
		 * @returns {string | undefined}
		 */
		function mapped_text(source, mappings, start, end, kind) {
			const map = new SourceMap(mappings);
			for (const [source_start, source_end] of map.toSourceRange(
				start,
				end,
				kind === 'diagnostic',
				kind === 'diagnostic' ? isDiagnosticsEnabled : isCodeActionsEnabled,
			)) {
				return source.slice(source_start, source_end);
			}
		}

		it.each([
			["import { label } from './label';", 'a semicolon'],
			["import { label } from './label'", 'no semicolon'],
			["import {\n\tfirst,\n\tsecond,\n} from './label'", 'names on several lines'],
			["import type { Label } from './label';", 'import type'],
			["import data from './label' with { type: 'json' }", 'import attributes'],
			["import * as all from './label';", 'a namespace import'],
			["import './label'", 'no names'],
			// The printer writes the name without its escape, and adds a `;`, which
			// the import's end maps after (#235).
			["import { \\u006cabel } from './label'", 'an escaped name and no semicolon'],
		])('maps the whole import %j (%s)', (statement) => {
			const source = `${statement}

export function App() @{
	<p />
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const generated = generated_imports(result.code).find((g) => g.module === './label');
			assert(generated, 'The generated code must keep the import');
			// TypeScript reports an import whose names are all unused on the whole import.
			expect(
				mapped_text(source, result.mappings, generated.start, generated.end, 'diagnostic'),
			).toBe(statement);
			// Organize Imports replaces or deletes an import up to the next line.
			expect(
				mapped_text(source, result.mappings, generated.start, generated.line_end, 'edit'),
			).toBe(`${statement}\n`);
		});

		it.each([
			['\n', ';'],
			['\n', ''],
			['\r\n', ';'],
			['\r\n', ''],
		])('maps each line of an import block (line break %j, end %j)', (line_break, end) => {
			const statements = [
				`import { useState } from './state'${end}`,
				`import { label } from './label'${end}`,
				`import { App } from './App.tsrx'${end}`,
			];
			const source = [
				...statements,
				'',
				'export function Imports() @{',
				'\t<p>{label}</p>',
				'}',
				'',
			].join(line_break);
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const lines = generated_imports(result.code)
				.filter((g) => ['./state', './label', './App.tsrx'].includes(g.module))
				.map((g) => mapped_text(source, result.mappings, g.start, g.line_end, 'edit'));
			expect(lines).toEqual(statements.map((statement) => statement + line_break));
		});

		it.each([
			"export { label } from './label';",
			"export { label } from './label'",
			"export * from './label';",
			"export * as all from './label'",
			"export { label } from './label'; // keep this",
		])('maps the line of the re-export %j', (statement) => {
			const source = `import { first } from './first';
${statement}

export function App() @{
	<p>{first}</p>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const file = ts.createSourceFile(
				'App.tsx',
				result.code,
				ts.ScriptTarget.Latest,
				true,
				ts.ScriptKind.TSX,
			);
			const node = file.statements.find(
				(statement) =>
					ts.isExportDeclaration(statement) &&
					statement.moduleSpecifier !== undefined &&
					ts.isStringLiteral(statement.moduleSpecifier) &&
					statement.moduleSpecifier.text === './label',
			);
			assert(node, 'The generated code must keep the re-export');
			const start = node.getStart(file);
			const line_end = result.code.indexOf('\n', node.getEnd()) + 1;
			// Organize Imports also sorts and joins re-exports, up to the next line.
			expect(mapped_text(source, result.mappings, start, line_end, 'edit')).toBe(`${statement}\n`);
		});

		it.each([
			["import { label } from './label';", ' // keep this'],
			["import { label } from './label'", ' // keep this'],
			["import { label } from './label';", '\t/* first */  // second'],
			["import { label } from './label';", ' /* keep this */'],
			["import { label } from './label';", ' /* keep this */  \t'],
			["import { label } from './label';", '  '],
		])(
			'keeps the rest of the line after the import %j and maps the line (%j)',
			(statement, comment) => {
				const source = `${statement}${comment}

export function App() @{
	<p>{label}</p>
}
`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				expect(result.errors).toEqual([]);
				const generated = generated_imports(result.code).find((g) => g.module === './label');
				assert(generated, 'The generated code must keep the import');
				// TypeScript moves the comment with its import, as in a `.ts` file, and
				// TypeScript 7 maps an edit up to the next line only over the same text.
				expect(result.code.slice(generated.end, generated.line_end)).toBe(`${comment}\n`);
				expect(
					mapped_text(source, result.mappings, generated.start, generated.end, 'diagnostic'),
				).toBe(statement);
				expect(
					mapped_text(source, result.mappings, generated.start, generated.line_end, 'edit'),
				).toBe(`${statement}${comment}\n`);
			},
		);

		it.each([
			["import { label } from './label'; /* first\nsecond */", 'a comment on several lines'],
			["import { label } from './label'; label; // keep this", 'code'],
		])('does not map the line of the import %j, followed by %s', (line) => {
			const source = `${line}

export function App() @{
	<p>{label}</p>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).not.toContain('first');
			expect(result.code).not.toContain('keep this');
			const generated = generated_imports(result.code).find((g) => g.module === './label');
			assert(generated, 'The generated code must keep the import');
			expect(
				mapped_text(source, result.mappings, generated.start, generated.end, 'diagnostic'),
			).toBe("import { label } from './label';");
			// The rest of the line is not in the generated code: an edit up to the next
			// line would delete it.
			expect(
				mapped_text(source, result.mappings, generated.start, generated.line_end, 'edit'),
			).toBeUndefined();
		});

		it('keeps each name of an import mapped to the name', () => {
			const source = `import { first, second } from './label';

export function App() @{
	<p>{first}</p>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const start = result.code.indexOf('second');
			expect(
				mapped_text(source, result.mappings, start, start + 'second'.length, 'diagnostic'),
			).toBe('second');
		});

		it.each([
			["import { label } from './label'", 'no semicolon'],
			["import {\n\tfirst, // the first\n\tsecond,\n} from './label';", 'names on several lines'],
			["import {first} from './label';", 'no spaces'],
			["import { first, } from './label';", 'a trailing comma'],
			["import def, * as all from './label';", 'a default and a namespace import'],
			["import { type Label, 'a-b' as ab } from './label';", 'a type name and a string name'],
			["import data from './label' with { type: 'json' }", 'import attributes'],
		])('writes the import %j as written in the editor output (%s, #1023, #1033)', (statement) => {
			// TypeScript 7 applies an Organize Imports edit only to text that is the same
			// in both files.
			const source = `${statement}

export function App() @{
	<p />
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain(`${statement}\n`);
		});

		it("keeps the printer's layout of an import in the build", () => {
			const source = `import {
	first,
	second,
} from './label'

export function App() @{
	<p>{first}{second}</p>
}
`;
			expect(compile(source, 'App.tsrx').code).toContain(
				"import { first, second } from './label';",
			);
		});

		it('writes an import attribute after a line break in the printer layout', () => {
			// TypeScript reads `with` after a line break as a new statement.
			const source = `import data from './label'
with { type: 'json' };

export function App() @{
	<p>{data}</p>
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain("import data from './label' with { type: 'json' };");
		});

		it.each([
			['the comma before the last name', ', ', 'helperB'],
			['the first name with the comma after it', 'helperA, ', 'helperA'],
		])('maps an edit of %s (#1025)', (_name, text, start_at) => {
			// Removing one unused name deletes it with the text between it and the
			// next name or the previous one, in an edit of its own.
			const statement = "import { helperA, helperB } from './lib';";
			const source = `${statement}

export function App() @{
	<p />
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const from = start_at === 'helperB' ? 'helperA'.length : 0;
			const start = result.code.indexOf('helperA') + from;
			expect(mapped_text(source, result.mappings, start, start + text.length, 'edit')).toBe(text);
		});

		it.runIf(name === 'vue')('does not map an import the compiler adds a name to', () => {
			const source = `import { VaporFor } from 'vue-jsx-vapor';

export function App() @{
	<div />
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain(
				"import { VaporFor, defineVaporComponent } from 'vue-jsx-vapor';",
			);
			const generated = generated_imports(result.code).find((g) => g.module === 'vue-jsx-vapor');
			assert(generated, 'The generated code must keep the import');
			// An edit there would copy `defineVaporComponent` into the source.
			expect(
				mapped_text(source, result.mappings, generated.start, generated.line_end, 'edit'),
			).toBeUndefined();
		});
	});

	describe(`[${name}] the start of the editor output`, () => {
		it('keeps static JSX in its place in the editor output (#1064)', () => {
			// TypeScript 7 adds an import at the top of a file only where the output
			// starts with the source's own code.
			const source =
				"export function App(props: { on: boolean }) @{\n\t<div title={props.on}><p />{props.on ? <b>{'on'}</b> : <i />}</div>\n}\n" +
				'export function Static() @{\n\t<p />\n}\n' +
				'export function Returned() {\n\treturn <p><b /></p>;\n}\n';
			const { code } = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(code).not.toContain('__static');
			expect(code).toContain('<b /></p>');
		});

		it('maps the `;` of a directive with every feature, as the text around it (#1064)', () => {
			const source = "'use client';\n\nexport function App() @{\n\t<p />\n}\n";
			const { code, mappings } = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(code).toContain("'use client';\n");
			const semicolon = source.indexOf(';');
			const data = mappings
				.filter((/** @type {CodeMapping} */ mapping) => mapping.sourceOffsets[0] === semicolon)
				.map((/** @type {CodeMapping} */ mapping) => mapping.data);
			expect(data).toEqual([expect.objectContaining({ navigation: true, semantic: true })]);
		});

		it('ends a statement before a `<style>` block without ; when the source does (#1064)', () => {
			const source =
				'export function App() @{\n\tconst m = useMem\n\t<><style>.a { color: red; }</style><p class="a" /></>\n}\n';
			const { code } = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(code).toContain('const m = useMem\n');
		});
	});

	describe(`[${name}] statement ends as written`, () => {
		it('ends a statement without ; in the editor output when the source does (#1064)', () => {
			// TypeScript 7 offers a completion at the end of a name only inside text
			// that is the same in both files, and TypeScript writes the code of an edit
			// with or without `;` as most statements of the file do.
			const source = `import { useState } from 'react'
export const top = 1
let plain = top
plain++
export function App() @{
	const [n] = useState(0)
	const m = useMem
	useMem
	n.toFixed()
	<p>{n}{m}</p>
}
export function Plain() {
	const a = 1
	foo<string>
	true
	return a
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const line of [
				'export const top = 1\n',
				'let plain = top\n',
				'plain++\n',
				'const [n] = useState(0)\n',
				'const m = useMem\n',
				'useMem\n',
				'n.toFixed()\n',
				'const a = 1\n',
				'foo<string>\n',
				'true\n',
				'return a\n',
			]) {
				expect(result.code).toContain(line);
			}
			// The output of a template has no `;` in the source either.
			expect(result.code).toContain('return <p>{n}{m}</p>\n');
			// The build keeps the printer's `;`.
			expect(compile(source, 'App.tsrx').code).toContain('const m = useMem;');
		});

		it.each([
			[
				'the next statement is written in parentheses',
				"const a = 1\n\t'not a directive'",
				'const a = 1;',
			],
			['the statement is written in parentheses', '(plain)\n\tplain', '(plain);'],
		])('keeps the ; of a statement when %s', (_name, statements, expected) => {
			// A `(` on the next line would continue the statement.
			const source = `let plain = 1;\nexport function Plain() {\n\t${statements}\n}\n`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain(expected);
		});

		it.each([
			['const h = (c)', 'const h = (c);'],
			['x = (y)', 'x = (y);'],
			['x = (b, c)', 'x = (b, c);'],
			['x = async (b)', 'x = async(b);'],
			['x = c ? d : (e)', 'x = c ? d : (e);'],
		])('keeps the ; of %j before a block', (statement, printed) => {
			// TypeScript reads `(c)` and a `{` on the next line as an arrow function
			// without `=>`.
			const source = `declare let x: unknown, y: unknown, b: unknown, c: unknown, d: unknown, e: unknown;
declare function async(value: unknown): unknown;
export function Plain() {
	${statement}
	{ x }
}
`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(result.code).toContain(printed);
			const file = ts.createSourceFile(
				'App.tsx',
				result.code,
				ts.ScriptTarget.Latest,
				true,
				ts.ScriptKind.TSX,
			);
			expect(
				/** @type {{ parseDiagnostics: unknown[] }} */ (/** @type {unknown} */ (file))
					.parseDiagnostics,
			).toEqual([]);
		});
	});

	describe(`[${name}] destructured parameter mappings`, () => {
		it('maps pattern keys, aliases, shorthand bindings, and body references identity-style', () => {
			const source = `function Hello({ a: value, b }) @{
	<>{value}{b}</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');

			/**
			 * @param {number} sourceOffset
			 * @param {number} generatedOffset
			 * @param {number} sourceLength
			 */
			const identity_mapping = (sourceOffset, generatedOffset, sourceLength) =>
				result.mappings.find(
					(
						/** @type {{ sourceOffsets: number[], generatedOffsets: number[], lengths: number[], generatedLengths: number[] }} */ mapping,
					) =>
						mapping.sourceOffsets[0] === sourceOffset &&
						mapping.generatedOffsets[0] === generatedOffset &&
						mapping.lengths[0] === sourceLength &&
						mapping.generatedLengths[0] === sourceLength,
				);

			expect(result.code).toContain('function Hello({ a: value, b })');
			// Pattern keys / aliases / shorthand bindings preserved as-is.
			const src_key_a = source.indexOf('a: value');
			const src_alias_value = source.indexOf('value, b');
			const src_param_b = source.indexOf('b })');
			const src_body_value = source.lastIndexOf('value');
			const src_body_b = source.lastIndexOf('b');
			const gen_key_a = result.code.indexOf('a: value');
			const gen_alias_value = result.code.indexOf('value, b');
			const gen_param_b = result.code.indexOf('b })');
			const gen_body_value = result.code.lastIndexOf('value');
			const gen_body_b = result.code.lastIndexOf('b');

			expect(identity_mapping(src_key_a, gen_key_a, 'a'.length)).toBeDefined();
			expect(identity_mapping(src_alias_value, gen_alias_value, 'value'.length)).toBeDefined();
			expect(identity_mapping(src_param_b, gen_param_b, 'b'.length)).toBeDefined();
			expect(identity_mapping(src_body_value, gen_body_value, 'value'.length)).toBeDefined();
			expect(identity_mapping(src_body_b, gen_body_b, 'b'.length)).toBeDefined();
		});

		it('reports repeated component param bindings in loose mode with mapped ranges', () => {
			const source = `function App({ a: b, b }: { a: string, b: string }) @{
	<>{b}</>
}`;

			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });

			expect(result.errors).toHaveLength(2);
			for (const error of result.errors) {
				expect(error.message).toBe('Argument name clash');
				expect(error.type).toBe('usage');
				expect(source.slice(error.pos, error.end)).toBe('b');
				expect(
					result.mappings.find(
						(mapping) =>
							mapping.sourceOffsets[0] === error.pos &&
							mapping.lengths[0] === Number(error.end) - Number(error.pos),
					),
				).toBeDefined();
			}
			expect(result.code).toContain('function App({ a: b, b }: { a: string; b: string })');
		});
	});

	describe(`[${name}] identifier_to_jsx_name preserves component metadata`, () => {
		it('flags capitalized identifier names as components', () => {
			const jsx = identifier_to_jsx_name(b.id('MyComponent'));
			assert_type(jsx, 'JSXIdentifier');
			expect(jsx.metadata.is_component).toBe(true);
		});

		it('leaves lowercase identifiers unflagged', () => {
			const jsx = identifier_to_jsx_name(b.id('div'));
			assert_type(jsx, 'JSXIdentifier');
			expect(jsx.metadata.is_component).toBe(false);
		});
	});

	describe(`[${name}] JSX fragments preserve source locations`, () => {
		it('keeps loc on the element inside single-child JSX fragments', () => {
			// Regression: previously `strip_locations` recursively deleted loc on
			// the entire tsx block subtree, destroying Volar mappings for the
			// inner JSX. Mappings for the inner <div> should still resolve.
			const source = `function C() @{ <><div>hi</div></> }`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const div_offset = source.indexOf('<div>');
			const has_div_mapping = result.mappings.some(
				(/** @type {{ sourceOffsets: number[] }} */ m) => m.sourceOffsets[0] === div_offset + 1,
			);
			expect(has_div_mapping).toBe(true);
		});

		it('keeps loc inside multi-child JSX fragments', () => {
			const source = `function C() @{ <><div>a</div><div>b</div></> }`;
			expect(() => compile_to_volar_mappings(source, 'App.tsrx', { loose: true })).not.toThrow();
		});

		it('does not crash for the canonical <> and <> unwrap cases', () => {
			// Covers the same shapes asserted in the shared compile harness
			// (`<> and fragment unwrapping`), but as a source-map no-crash
			// sanity sweep to catch regressions at the Volar-mapping layer
			// rather than the compiled-output layer.
			const sources = [
				`class Foo { bar() { return <>{'Hello'}</>; } }`,
				`class Foo { bar() { return <>{'Hello'}</>; } }`,
				`class Foo { bar() { const x = 1; return <>{x}</>; } }`,
				`class Foo { bar() { return <>plain</>; } }`,
			];
			for (const source of sources) {
				expect(() => compile_to_volar_mappings(source, 'App.tsrx', { loose: true })).not.toThrow();
			}
		});

		it('handles a JSX fragment whose single child is an expression container', () => {
			const source = `class Foo {
	bar() {
		return <>{'Hello'}</>;
	}
}`;
			expect(() => compile_to_volar_mappings(source, 'App.tsrx', { loose: true })).not.toThrow();
		});
	});

	describe(`[${name}] JSX fragments preserve source locations`, () => {
		it('keeps loc on JSX template elements inside fragments', () => {
			const source = `function C() @{ <><div>hi</div></> }`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const div_offset = source.indexOf('<div>');
			const has_div_mapping = result.mappings.some(
				(/** @type {{ sourceOffsets: number[] }} */ m) => m.sourceOffsets[0] === div_offset + 1,
			);
			expect(has_div_mapping).toBe(true);
		});

		it('does not crash for common JSX template fragment shapes', () => {
			const sources = [
				`class Foo { bar() { return <>{"Hello"}</>; } }`,
				`class Foo { bar() { return <>Hello</>; } }`,
				`class Foo { bar() { return <><div>a</div><div>b</div></>; } }`,
				`class Foo { bar() @{
					const x = 1;
					<div>{x}</div>
				} }`,
				`class Foo { bar() { return <><div>ok</div></>; } }`,
				`class Foo { bar() { return <>@if (true) { <div>yes</div> }</>; } }`,
			];
			for (const source of sources) {
				expect(() => compile_to_volar_mappings(source, 'App.tsrx', { loose: true })).not.toThrow();
			}
		});
	});

	describe(`[${name}] shorthand attribute does not duplicate mapping on the generated name`, () => {
		it('does not map the synthesized attribute name back to {count}', () => {
			// `<X {count} />` expands to `<X count={count} />`. The generated
			// attribute name `count=` does not exist in the source, so it must
			// not carry a source mapping — otherwise the editor shows duplicate
			// hover/intellisense (one for the name, one for the value) on the
			// same `{count}` span.
			const source = `function App() @{
	const count = 0;
	const Inner = (p: { count: number }) => null;
	<Inner {count} />
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain('count={count}');

			const source_count_offset = source.indexOf('{count}') + 1;
			const matching = result.mappings.filter(
				(/** @type {{ sourceOffsets: number[], lengths: number[] }} */ m) =>
					m.sourceOffsets[0] === source_count_offset && m.lengths[0] === 'count'.length,
			);
			// Without the fix, there are two mappings — one for the generated
			// attribute-name `count` and one for the value `count`.
			expect(matching.length).toBe(1);
		});
	});

	describe(`[${name}] named ref-like props use ordinary attribute mappings`, () => {
		it('maps named ref-like prop values once', () => {
			const source = `function Child(props: { inputRef?: any; otherRef?: any }) @{
	<input />
}

function App() @{
	let host_input: HTMLInputElement | undefined;
	let child_input: HTMLInputElement | undefined;
	const state = { input: undefined as HTMLInputElement | undefined };
	<>
		<input type="text" hostRef={host_input} />
		<Child inputRef={child_input} otherRef={state.input} />
	</>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });

			const host_ref_offset = source.indexOf('host_input', source.indexOf('hostRef='));
			const child_ref_offset = source.indexOf('child_input', source.indexOf('inputRef='));
			const ref_state_offset = source.indexOf('state.input', source.indexOf('otherRef='));
			const ref_state_input_offset = ref_state_offset + 'state.'.length;
			const generated_host_ref_offset = result.code.indexOf(
				'host_input',
				result.code.indexOf('hostRef='),
			);
			const generated_child_ref_offset = result.code.indexOf(
				'child_input',
				result.code.indexOf('inputRef='),
			);
			const generated_state_getter = result.code.indexOf(
				'state.input',
				result.code.indexOf('otherRef'),
			);

			/**
			 * @param {number} source_offset
			 * @param {number} length
			 */
			const find_mappings = (source_offset, length) =>
				result.mappings.filter(
					(mapping) => mapping.sourceOffsets[0] === source_offset && mapping.lengths[0] === length,
				);

			const host_mappings = find_mappings(host_ref_offset, 'host_input'.length);
			const child_mappings = find_mappings(child_ref_offset, 'child_input'.length);
			const state_mappings = find_mappings(ref_state_offset, 'state'.length);
			const state_input_mappings = find_mappings(ref_state_input_offset, 'input'.length);

			expect(result.errors).toEqual([]);
			expect(result.code).toContain('hostRef={host_input}');
			expect(result.code).toContain('inputRef={child_input}');
			expect(result.code).toContain('otherRef={state.input}');
			expect(host_mappings).toHaveLength(1);
			expect(child_mappings).toHaveLength(1);
			expect(state_mappings).toHaveLength(1);
			expect(state_input_mappings).toHaveLength(1);
			expect(host_mappings[0].generatedOffsets[0]).toBe(generated_host_ref_offset);
			expect(child_mappings[0].generatedOffsets[0]).toBe(generated_child_ref_offset);
			expect(state_mappings[0].generatedOffsets[0]).toBe(generated_state_getter);
			expect(state_input_mappings[0].generatedOffsets[0]).toBe(
				generated_state_getter + 'state.'.length,
			);
		});
	});

	describe(`[${name}] generic type arguments on JSX component tags`, () => {
		it('maps the type argument identifier back to source', () => {
			const source = `type User = { name: string };

function RenderProp<Item>(props: { children: (item: Item) => any }) { return <></>; }

export function App() @{
	<RenderProp<User>>
		{(item) => item.name}
	</RenderProp>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');

			// The generated TSX must contain `<RenderProp<User>` (no leading
			// space) so the type argument round-trips through the printer.
			expect(result.code).toContain('<RenderProp<User>');

			const source_user_offset = source.indexOf('<User>') + 1;
			const generated_user_offset = result.code.indexOf('RenderProp<User>') + 'RenderProp<'.length;

			const user_mapping = result.mappings.find(
				(m) => m.sourceOffsets[0] === source_user_offset && m.lengths[0] === 'User'.length,
			);
			expect(user_mapping).toBeDefined();
			expect(user_mapping?.generatedOffsets[0]).toBe(generated_user_offset);
		});
	});

	describe(`[${name}] shared tests conditionally run for specific frameworks`, () => {
		it.runIf(['react', 'preact'].includes(name))(
			`[${name}] maps source declarations to their own generated declarations when hook helpers are extracted`,
			() => {
				const source = `import { useState } from 'react';

function App() @{
	const [show, setShow] = useState(true);

	@if (show) {
		const [count, setCount] = useState(0);
		<>
			<p>{count}</p>
			<button onClick={() => setCount(count + 1)}>{'inc'}</button>
		</>
	}
}`;

				const result = compile_to_volar_mappings(source, 'App.tsrx');
				const generated_helper_declaration_name_offset = result.code.indexOf('StatementBodyHook1');
				const generated_helper_call_name_offset = result.code.indexOf(
					'StatementBodyHook1',
					generated_helper_declaration_name_offset + 1,
				);
				const generated_helper_count_declaration_offset =
					result.code.indexOf('const [count, setCount]');
				const generated_declaration_offset = result.code.indexOf('const [show, setShow]');
				const source_show_offset = source.indexOf('show, setShow');
				const source_set_show_offset = source.indexOf('setShow');
				const source_count_offset = source.indexOf('count, setCount');
				const source_set_count_offset = source.indexOf('setCount');
				const generated_show_offset = result.code.indexOf('show', generated_declaration_offset);
				const generated_set_show_offset = result.code.indexOf(
					'setShow',
					generated_declaration_offset,
				);
				const generated_count_offset = result.code.indexOf(
					'count',
					generated_helper_count_declaration_offset,
				);
				const generated_set_count_offset = result.code.indexOf(
					'setCount',
					generated_helper_count_declaration_offset,
				);

				const show_mapping = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === source_show_offset && mapping.lengths[0] === 'show'.length,
				);
				const set_show_mapping = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === source_set_show_offset &&
						mapping.lengths[0] === 'setShow'.length,
				);
				const count_mapping = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === source_count_offset &&
						mapping.lengths[0] === 'count'.length,
				);
				const set_count_mapping = result.mappings.find(
					(mapping) =>
						mapping.sourceOffsets[0] === source_set_count_offset &&
						mapping.lengths[0] === 'setCount'.length,
				);
				const helper_declaration_name_mapping = result.mappings.find(
					(mapping) =>
						mapping.generatedOffsets[0] <= generated_helper_declaration_name_offset &&
						generated_helper_declaration_name_offset <
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
				);
				const helper_call_name_mapping = result.mappings.find(
					(mapping) =>
						mapping.generatedOffsets[0] <= generated_helper_call_name_offset &&
						generated_helper_call_name_offset <
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
				);
				const invalid_mapping = result.mappings.find(
					(mapping) =>
						mapping.lengths[0] < 0 ||
						mapping.generatedLengths[0] < 0 ||
						mapping.sourceOffsets[0] < 0 ||
						mapping.generatedOffsets[0] < 0,
				);

				expect(result.errors).toEqual([]);
				expect(invalid_mapping).toBeUndefined();
				expect(helper_declaration_name_mapping).toBeUndefined();
				expect(helper_call_name_mapping).toBeUndefined();
				expect(show_mapping?.generatedOffsets[0]).toBe(generated_show_offset);
				expect(set_show_mapping?.generatedOffsets[0]).toBe(generated_set_show_offset);
				expect(count_mapping?.generatedOffsets[0]).toBe(generated_count_offset);
				expect(set_count_mapping?.generatedOffsets[0]).toBe(generated_set_count_offset);
			},
		);

		it.runIf(['react', 'preact'].includes(name))(
			'maps captured hook-helper bindings only once at their source declarations',
			() => {
				const source = `import { useState } from 'react';

			function App() @{
				const [show, setShow] = useState(true);

				@if (show) {
					const [count, setCount] = useState(0);
					<>
						<p>{count}</p>
						<button onClick={() => setCount(count + 1)}>{'inc'}</button>
					</>
				}
			}`;

				const result = compile_to_volar_mappings(source, 'App.tsrx');
				const generated_helper_count_declaration_offset =
					result.code.indexOf('const [count, setCount]');
				const generated_show_declaration_offset = result.code.indexOf('const [show, setShow]');
				const source_show_offset = source.indexOf('show, setShow');
				const source_set_show_offset = source.indexOf('setShow');
				const source_count_offset = source.indexOf('count, setCount');
				const source_set_count_offset = source.indexOf('setCount');
				const generated_show_offset = result.code.indexOf(
					'show',
					generated_show_declaration_offset,
				);
				const generated_set_show_offset = result.code.indexOf(
					'setShow',
					generated_show_declaration_offset,
				);
				const generated_count_offset = result.code.indexOf(
					'count',
					generated_helper_count_declaration_offset,
				);
				const generated_set_count_offset = result.code.indexOf(
					'setCount',
					generated_helper_count_declaration_offset,
				);

				/**
				 * @param {number} source_offset
				 * @param {number} length
				 */
				const find_mappings = (source_offset, length) =>
					result.mappings.filter(
						(mapping) =>
							mapping.sourceOffsets[0] === source_offset && mapping.lengths[0] === length,
					);
				const show_mappings = find_mappings(source_show_offset, 'show'.length);
				const set_show_mappings = find_mappings(source_set_show_offset, 'setShow'.length);
				const count_mappings = find_mappings(source_count_offset, 'count'.length);
				const set_count_mappings = find_mappings(source_set_count_offset, 'setCount'.length);

				expect(result.errors).toEqual([]);
				expect(show_mappings).toHaveLength(1);
				expect(set_show_mappings).toHaveLength(1);
				expect(count_mappings).toHaveLength(1);
				expect(set_count_mappings).toHaveLength(1);
				expect(show_mappings[0].generatedOffsets[0]).toBe(generated_show_offset);
				expect(set_show_mappings[0].generatedOffsets[0]).toBe(generated_set_show_offset);
				expect(count_mappings[0].generatedOffsets[0]).toBe(generated_count_offset);
				expect(set_count_mappings[0].generatedOffsets[0]).toBe(generated_set_count_offset);
			},
		);
	});
	describe(`[${name}] keyword token spans`, () => {
		it('maps async and function keywords at their true source spans', () => {
			const source = `async function load() {\n\treturn 1;\n}\nfunction C() @{}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			for (const keyword of ['async', 'function']) {
				const source_offset = source.indexOf(keyword);
				const generated_offset = result.code.indexOf(keyword);
				const mapping = find_exact_mapping(
					result.mappings,
					source_offset,
					generated_offset,
					keyword.length,
				);
				expect(mapping, keyword).toBeTruthy();
			}
		});

		it('never emits a garbled keyword span for irregular async/function spacing', () => {
			// The old fixed-offset arithmetic assumed `async` + ONE space, so
			// `async   function` produced a span over "nction f…". The source
			// scan either maps the true span or omits the token.
			const source = `async   function load() {\n\treturn 1;\n}\nfunction C() @{}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const wrong_offset = source.indexOf('async') + 'async'.length + 1;
			const garbled = result.mappings.find(
				(mapping) =>
					mapping.sourceOffsets[0] === wrong_offset && mapping.lengths[0] === 'function'.length,
			);
			expect(garbled).toBeUndefined();
			// The token's SOURCE span is now found by scanning, so it is either
			// mapped at the true keyword offset or omitted (esrap's generated
			// keyword segment still assumes single-space layout — once esrap
			// scans its `sourceMapContent` instead, the mapping returns).
			const true_offset = source.indexOf('function');
			const function_keyword_mappings = result.mappings.filter(
				(mapping) =>
					mapping.lengths[0] === 'function'.length &&
					mapping.generatedLengths[0] === 'function'.length &&
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + 'function'.length,
					) === 'function',
			);
			for (const mapping of function_keyword_mappings) {
				expect([true_offset, source.lastIndexOf('function')]).toContain(mapping.sourceOffsets[0]);
			}
		});
	});

	describe(`[${name}] keywords and tags where diagnostics start or end`, () => {
		/**
		 * The generated text of each verification mapping that starts at `offset`
		 * and covers `length` source characters.
		 * @param {{ code: string, mappings: CodeMapping[] }} result
		 * @param {number} offset
		 * @param {number} length
		 */
		const generated_at = (result, offset, length) =>
			result.mappings
				.filter(
					(mapping) =>
						mapping.sourceOffsets[0] === offset &&
						mapping.lengths[0] === length &&
						mapping.data.verification,
				)
				.map((mapping) =>
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
					),
				);

		it('maps an authored yield keyword', () => {
			// TypeScript reports TS7057 on a yield in a generator without a return type.
			// A lowered `@if (yield 1)` prints its test in parentheses that start
			// where the yield does.
			const source = `export function* plain() {
	const value = yield 1;
	yield;
	yield* plain();
	return value;
}
export function* View() @{
	@if (yield 1) {
		<div />
	}
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const match of source.matchAll(/\byield\b/g)) {
				expect(generated_at(result, /** @type {number} */ (match.index), 5)).toEqual(['yield']);
			}
		});

		it.each([
			['an authored ;', 'x = <div></div>;', ''],
			['an authored ; after a self-closing tag', 'x = <br />;', ''],
			// The next statement is written in parentheses, which could continue it.
			['a ; the printer adds', 'x = <span>x</span>', "\n\t'next';"],
			['a call', 'foo();', ''],
		])('maps the ; that ends a statement with %s', (_kind, statement, after) => {
			// TypeScript reports unreachable code (TS7027) on the whole statement, up
			// to its `;`.
			const source = `let x: unknown;\ndeclare function foo(): void;\nexport function f() {\n\treturn;\n\t${statement}${after}\n}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const start = source.indexOf(statement);
			const authored = statement.endsWith(';');
			const end = start + statement.length - (authored ? 1 : 0);
			expect(generated_at(result, end, authored ? 1 : 0)).toEqual([';']);
		});

		it.each([
			['an element', 'return <div></div>;'],
			['a self-closing element', 'return <br />;'],
			['an element with an expression', 'return <div>{String(x)}</div>;'],
			['a fragment', 'return <><i /><b /></>;'],
			['an element, without a ;', 'return <div></div>'],
		])('maps the keyword and the end of a return of %s (#1324)', (_kind, statement) => {
			// TypeScript reports unreachable code (TS7027) on the whole statement, from
			// its `return`. A target can print the element elsewhere, hoisted.
			const source = `let x: unknown;\nexport function f() {\n\treturn;\n\t${statement}\n}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const start = source.indexOf(statement);
			const keyword = result.mappings.find(
				(mapping) =>
					mapping.data.verification &&
					mapping.sourceOffsets[0] === start &&
					mapping.lengths[0] === 'return'.length,
			);
			expect(generated_at(result, start, 'return'.length)).toEqual(['return']);
			// Its end, as written, maps to the end of the printed statement: its `;`,
			// or the closing tag it ends with.
			const end = start + statement.length;
			const ends = result.mappings
				.filter(
					(mapping) =>
						mapping.data.verification &&
						mapping.sourceOffsets[0] + mapping.lengths[0] === end &&
						mapping.generatedOffsets[0] > (keyword?.generatedOffsets[0] ?? Infinity),
				)
				.map((mapping) =>
					result.code.slice(
						mapping.generatedOffsets[0],
						mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
					),
				);
			expect(
				ends.some((text) => text === ';' || /^<\/\w*>$/.test(text)),
				ends.join(' '),
			).toBe(true);
		});

		it.each([
			'export function bad(...args: number) {}',
			'export class K { m(...args: number) {} }',
			'export declare function f(...args: number): void;',
			'export function List<T>(...items: T) @{ <ul /> }',
		])('maps the ... of the rest parameter in %j', (source) => {
			// TypeScript reports TS2370 (a rest parameter that is not an array) on the
			// whole parameter, from the `...`.
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			expect(generated_at(result, source.indexOf('...'), 3)).toContain('...');
		});

		it.each(['export as namespace A;', 'export as namespace A'])(
			'maps the keywords and the whole statement of %j',
			(statement) => {
				// TypeScript reports a nested one (TS1316) on the whole statement.
				const source = `function f() {\n\t${statement}\n}`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				const start = source.indexOf('export');
				for (const keyword of ['export', 'as', 'namespace']) {
					expect(generated_at(result, source.indexOf(keyword, start), keyword.length)).toContain(
						keyword,
					);
				}
				expect(generated_at(result, start, statement.length)).toContain('export as namespace A;');
			},
		);

		it('maps each closing tag to exactly its generated tag', () => {
			const source = `export function C() @{
	<div>
		<h2>a</h2>
		<br />
		<p>b</p>
	</div>
}
export function D() @{
	<input />
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const tag of ['</h2>', '</p>', '</div>']) {
				expect(generated_at(result, source.indexOf(tag), tag.length), tag).toEqual([tag]);
			}
			for (const element of ['<br />', '<input />']) {
				const offset = source.indexOf(element) + element.length - 2;
				expect(generated_at(result, offset, 2), element).toEqual(['/>']);
			}
		});

		/**
		 * The verification mappings that start at `offset` and cover `length`
		 * source characters.
		 * @param {{ mappings: CodeMapping[] }} result
		 * @param {number} offset
		 * @param {number} length
		 */
		const mappings_at = (result, offset, length) =>
			result.mappings.filter(
				(mapping) =>
					mapping.sourceOffsets[0] === offset &&
					mapping.lengths[0] === length &&
					mapping.data.verification,
			);

		it('maps the keyword of a declaration and the brackets of a binding pattern (#1062)', () => {
			// TypeScript reports TS6199 on a declaration whose variables are all unused,
			// from its keyword, and TS6198 on a binding pattern whose elements are all
			// unused, from its bracket. In a `@{` body no other mapping covers them.
			const source = `export async function A({ x }: { x: number }, [y]: number[]) @{
	const [a, b] = [x, y];
	let { c, d: [e] } = { c: 1, d: [2] };
	var [, f, ...g] = [1, 2, 3];
	await using h = null;
	try {} catch ({ message }) {}
	for (const [k, v] of [[1, 2]]) {}
	<p>{a}{b}{c}{e}{f}{g}{h}</p>
}
declare const i: number;`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			// A target whose components can't be async reports the `await using`.
			expect(result.errors.map((error) => [error.code, error.pos])).toEqual(
				rejectsComponentAwait
					? [[DIAGNOSTIC_CODES.TARGET_AWAIT_UNSUPPORTED, source.indexOf('await using')]]
					: [],
			);
			/** @type {Array<[string, number]>} */
			const tokens = [
				['const', source.indexOf('const [a')],
				['let', source.indexOf('let {')],
				['var', source.indexOf('var [')],
				['await using', source.indexOf('await using')],
				['const', source.indexOf('const [k')],
				['declare', source.indexOf('declare')],
				['const', source.indexOf('const i')],
			];
			for (const pattern of [
				'{ x }',
				'[y]',
				'[a, b]',
				'{ c, d: [e] }',
				'[e]',
				'[, f, ...g]',
				'{ message }',
				'[k, v]',
			]) {
				const start = source.indexOf(pattern);
				tokens.push([pattern[0], start], [pattern[pattern.length - 1], start + pattern.length - 1]);
			}
			for (const [text, offset] of tokens) {
				expect(generated_at(result, offset, text.length), `${text} at ${offset}`).toEqual([text]);
				// Like the `function` keyword, with every feature, so that TypeScript 7
				// joins it with the names around it into one span.
				expect(mappings_at(result, offset, text.length)[0].data.completion).toBe(true);
			}
		});

		it('maps await and using written apart to their places in the printed await using', () => {
			// The printer writes `await using` as one piece, also where `using` is on
			// a line after `await` or a comment separates them.
			const source = `export async function A() @{
	await
	using a = null;
	await /* c */ using b = null;
	for (await
		using c of []) {}
	<p>{a}{b}</p>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).toContain('await using a = null;');
			for (const name of ['a', 'b', 'c']) {
				const using = source.indexOf(`using ${name}`);
				const awaited = source.lastIndexOf('await', using);
				for (const [text, offset] of /** @type {Array<[string, number]>} */ ([
					['await', awaited],
					['using', using],
				])) {
					expect(generated_at(result, offset, text.length), `${text} at ${offset}`).toEqual([text]);
					expect(mappings_at(result, offset, text.length)[0].data.completion).toBe(true);
				}
			}

			// Each copy of a declaration printed more than once, as Solid prints an
			// `@switch` discriminant twice, maps both words.
			const copied = `export function B() @{
	@switch ((async () => {
		await /* c */ using d = null;
		return 1;
	})()) {
		@case 1: { <p /> }
		@case 2: { <b /> }
	}
}`;
			const copies = compile_to_volar_mappings(copied, 'App.tsrx', { loose: true });
			const printed = [...copies.code.matchAll(/await using d/g)].map((match) => match.index);
			expect(printed.length).toBeGreaterThan(0);
			for (const [text, offset, shift] of /** @type {Array<[string, number, number]>} */ ([
				['await', copied.indexOf('await'), 0],
				['using', copied.indexOf('using'), 'await '.length],
			])) {
				const generated = mappings_at(copies, offset, text.length).map(
					(mapping) => mapping.generatedOffsets[0],
				);
				expect(
					[...new Set(generated)].sort((a, b) => a - b),
					text,
				).toEqual(printed.map((start) => start + shift));
			}
		});

		it('maps the keywords that start a statement and the ends of its blocks, for diagnostics only', () => {
			// TypeScript reports unreachable code (TS7027) from the start of the first
			// unreachable statement to the end of the last, and TS2367 on a whole
			// `typeof x` comparison.
			const source = `let x: unknown;
declare function foo(): void;
export function f(n: number) {
	if (x) {}
	while (x) {}
	do foo(); while (x);
	for (;;) {}
	for (const y of [n]) {}
	switch (n) {}
	throw new Error();
	try {} catch {}
	try {} finally {}
	debugger;
	typeof x;
	void x;
	delete (x as any).y;
	label: for (;;) { break label; continue label; }
	enum E { A }
	return;
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			/** @type {Array<[string, number]>} */
			const tokens = [];
			for (const statement of [
				'if (x)',
				'while (x) {}',
				'do foo()',
				'for (;;) {}',
				'for (const y',
				'for (;;) { break',
				'switch (n)',
				'throw new',
				'new Error',
				'try {} catch',
				'try {} finally',
				'debugger;',
				'typeof x',
				'void x',
				'delete (x',
				'break label',
				'continue label',
				'enum E',
			]) {
				const keyword = statement.split(/[ (;]/)[0];
				tokens.push([keyword, source.indexOf(statement)]);
			}
			const last_character = (/** @type {string} */ statement) =>
				source.indexOf(statement) + statement.length - 1;
			tokens.push(
				['}', last_character('while (x) {}')],
				['}', last_character('try {} catch {}')],
				['}', last_character('try {} finally {}')],
				['}', last_character('enum E { A }')],
				[';', last_character('while (x);')],
				[';', last_character('throw new Error();')],
				[';', last_character('debugger;')],
				[';', last_character('break label;')],
				[';', last_character('continue label;')],
				[';', last_character('return;')],
			);
			for (const [text, offset] of tokens) {
				expect(generated_at(result, offset, text.length), `${text} at ${offset}`).toEqual([text]);
				expect(
					mappings_at(result, offset, text.length)[0].data.completion,
					`${text} at ${offset}`,
				).toBeFalsy();
			}
		});

		it('completes inside a comment that the output writes as written (#1066)', () => {
			// TypeScript offers the `/** */` template right after `/**`, and JSDoc tags.
			const source = `/** */
export function A() @{
	/** @param x */
	function inner(x: number) { return x; }
	//@ts-expect-error
	const y: string = 1;
	<p>{inner(1)}{y}</p>
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const comment of ['/** */', '/** @param x */']) {
				const offset = source.indexOf(comment);
				expect(generated_at(result, offset, comment.length)).toEqual([comment]);
				expect(mappings_at(result, offset, comment.length)[0].data.completion).toBe(true);
			}
			// The output writes this one as `// @ts-expect-error`, so offsets in it differ.
			const directive = '//@ts-expect-error';
			const [mapping] = mappings_at(result, source.indexOf(directive), directive.length);
			expect(mapping.data.completion).toBeFalsy();
		});

		it('maps a `/// <reference path>` it writes as written for navigation, and a JSDoc comment without', () => {
			// TypeScript gives the path of a `/// <reference path>` as a file reference
			// and a definition. A JSDoc `{@link}` resolves in the scope where the
			// comment is printed, which isn't the source's on every target, so it gets
			// no navigation.
			const source = `/// <reference path="./Other.tsrx" />
import { Other } from './Other.tsrx';

/** Shows {@link Other}. */
export function A() @{
	<Other />
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			for (const [comment, navigation] of /** @type {const} */ ([
				['/// <reference path="./Other.tsrx" />', true],
				['/** Shows {@link Other}. */', undefined],
			])) {
				const offset = source.indexOf(comment);
				expect(generated_at(result, offset, comment.length)).toEqual([comment]);
				const [mapping] = mappings_at(result, offset, comment.length);
				expect(mapping.data.navigation, comment).toBe(navigation);
				expect(mapping.data.completion, comment).toBe(true);
			}
		});

		it('maps navigation only for a `/// <reference>` that TypeScript reads as one in the source', () => {
			// After a statement, TypeScript reads it as a comment, but the output can
			// print it first: it prints nothing for `;`, and a platform guard is
			// specialized away.
			const comment = '/// <reference path="./Other.tsrx" />';
			for (const [source, navigation, options] of /** @type {const} */ ([
				[`/* license */\n// note\n${comment}\nexport const a = 1;`, true, {}],
				[`#!/usr/bin/env node\n${comment}\nexport const a = 1;`, true, {}],
				[`;\n${comment}\nexport const a = 1;`, undefined, {}],
				[`export const a = 1;\n${comment}\nexport const b = 2;`, undefined, {}],
				[
					`if (import.meta.env.platform.web) {}\n${comment}\nexport const a = 1;`,
					undefined,
					{ platform: 'ios' },
				],
				[`/// <reference-extra path="./Other.tsrx" />\nexport const a = 1;`, undefined, {}],
				[`/// <reference path="./Other.tsrx">\nexport const a = 1;`, undefined, {}],
			])) {
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true, ...options });
				const text = source.slice(
					source.indexOf('///'),
					source.indexOf('\n', source.indexOf('///')),
				);
				const mappings = mappings_at(result, source.indexOf(text), text.length);
				if (navigation) expect(mappings.length, source).toBeGreaterThan(0);
				for (const mapping of mappings) {
					expect(mapping.data.navigation, source).toBe(navigation);
				}
			}
		});

		it('reads the leading comments once, however many directives follow them', () => {
			const source = `// ${'a'.repeat(500_000)}\n${Array.from(
				{ length: 1000 },
				(_, i) => `/// <reference path="./Other${i}.tsrx" />`,
			).join('\n')}\nexport const a = 1;`;
			const start = performance.now();
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(performance.now() - start).toBeLessThan(2000);
			const last = '/// <reference path="./Other999.tsrx" />';
			const [mapping] = mappings_at(result, source.indexOf(last), last.length);
			expect(mapping.data.navigation).toBe(true);
		});

		it('writes only a comment that starts with `///` as a triple-slash directive', () => {
			// TypeScript reads a directive only from a `///` that starts the comment.
			const source = `// /<reference path="./Other.tsrx" />
export function A() @{
	<p />
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.code).not.toMatch(/^\/\/\//m);
		});

		it.each([
			['a tab', '\t', 1],
			['spaces', '  ', 0],
		])(
			'maps the start of the line of a template output indented with %s to the line of its return (#1027)',
			(_name, indent, length) => {
				// Add missing function declaration inserts the declaration at the start of
				// the line of the generated `return`. The indentation maps when it is the
				// same text in both files.
				const source = `export function A() @{\n${indent}<p>{missing()}</p>\n}`;
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				const generated_line = result.code.lastIndexOf('\n', result.code.indexOf('return <p>')) + 1;
				expect(
					result.mappings
						.filter((mapping) => mapping.generatedOffsets[0] === generated_line)
						.map((mapping) => [mapping.sourceOffsets[0], mapping.lengths[0]]),
				).toEqual([[source.indexOf(indent), length]]);
			},
		);

		it('maps no line start for a template output that does not start its line', () => {
			const source = 'export function A() @{ <p>{missing()}</p> }';
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			const generated_line = result.code.lastIndexOf('\n', result.code.indexOf('return <p>')) + 1;
			expect(
				result.mappings.filter((mapping) => mapping.generatedOffsets[0] === generated_line),
			).toEqual([]);
		});
	});

	describe(`[${name}] an element's only text with edge whitespace (#1368)`, () => {
		// The JSX types TypeScript checks children with
		const jsx_types =
			'\ndeclare global { namespace JSX { interface Element {} interface IntrinsicElements { [name: string]: any } interface ElementChildrenAttribute { children: {} } } }\n';

		it('gives a component whose `children` is a string one string', () => {
			// Three children were TS2322: Type 'string[]' is not assignable to type 'string'
			const source = `function Upper(props: { children: string }) {
	return null;
}
export function A() {
	return <div><Upper> a </Upper></div>;
}`;
			const { code } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(output_type_errors(code + jsx_types)).toEqual([]);
		});

		it('gives a component whose `children` is a string one string, for text over lines', () => {
			const source = `function Upper(props: { children: string }) {
	return null;
}
export function A() {
	return <div><Upper> a
		b </Upper></div>;
}`;
			const { code } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(output_type_errors(code + jsx_types)).toEqual([]);
		});

		// Solid's and Vue's compilers read JSX text as HTML, where an `&` before a
		// name can start a reference, so that text keeps the split there
		it('gives a component whose `children` is a string one string, for an `&` before a name', () => {
			const source = `function Upper(props: { children: string }) {
	return null;
}
export function A() {
	return <div><Upper> R&D </Upper></div>;
}`;
			const { code } = compile_to_volar_mappings(source, 'App.tsrx');
			const errors = output_type_errors(code + jsx_types);
			if (name === 'solid' || name === 'vue') {
				expect(errors).toHaveLength(1);
				expect(errors[0]).toContain("TS2322 Type '{ children: string[]; }'");
			} else {
				expect(errors).toEqual([]);
			}
		});

		// A template body's output starts where its `return` does, so the text's
		// start maps there too
		it.each([
			['a function', 'export function A() {\n\treturn <div><Num> a </Num></div>;\n}'],
			['a template body', 'export function A() @{<Num> a </Num>}'],
		])(
			'maps the text to its literal in %s, where TypeScript reports an error on it',
			(_case, component) => {
				const source = `function Num(props: { children: number }) {\n\treturn null;\n}\n${component}`;
				const result = compile_to_volar_mappings(source, 'App.tsrx');
				expect(output_type_errors(result.code + jsx_types)).toEqual([
					"TS2322 Type 'string' is not assignable to type 'number'.",
				]);
				const text = source.indexOf(' a ');
				expect(
					result.mappings
						.filter(
							(mapping) =>
								mapping.sourceOffsets[0] === text &&
								mapping.lengths[0] === ' a '.length &&
								mapping.data.verification,
						)
						.map((mapping) =>
							result.code.slice(
								mapping.generatedOffsets[0],
								mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
							),
						),
				).toEqual(["{' a '}"]);
			},
		);

		it('maps text over lines to its literal, where TypeScript reports an error on it', () => {
			const source = `function Num(props: { children: number }) {
	return null;
}
export function A() {
	return <div><Num> a
		b </Num></div>;
}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');
			expect(output_type_errors(result.code + jsx_types)).toEqual([
				"TS2322 Type 'string' is not assignable to type 'number'.",
			]);
			const text = ' a\n\t\tb ';
			expect(
				result.mappings
					.filter(
						(mapping) =>
							mapping.sourceOffsets[0] === source.indexOf(text) &&
							mapping.lengths[0] === text.length &&
							mapping.data.verification,
					)
					.map((mapping) =>
						result.code.slice(
							mapping.generatedOffsets[0],
							mapping.generatedOffsets[0] + (mapping.generatedLengths?.[0] ?? mapping.lengths[0]),
						),
					),
			).toEqual([name === 'vue' ? "{' a\\n\t\tb '}" : "{' a b '}"]);
		});

		it('shows the error on the literal at the text, for references, astral characters and a CRLF', () => {
			const text = ' &#x1F600;&amp;\u00e9\r\n b&#x1F601; ';
			const source = `function Num(props: { children: number }) {\n\treturn null;\n}\nexport function A() {\n\treturn <div><Num>${text}</Num></div>;\n}`;
			const result = compile_to_volar_mappings(source, 'App.tsrx');
			expect(result.code).toContain(
				name === 'vue'
					? "<Num>{' \u{1F600}&\u00e9\\r\\n b\u{1F601} '}</Num>"
					: "<Num>{' \u{1F600}&\u00e9 b\u{1F601} '}</Num>",
			);
			const map = new SourceMap(result.mappings);
			/** @type {string[]} */
			const shown = [];
			for (const diagnostic of type_diagnostics(result.code + jsx_types, '/output.tsx')) {
				const start = /** @type {number} */ (diagnostic.start);
				for (const [source_start, source_end] of map.toSourceRange(
					start,
					start + /** @type {number} */ (diagnostic.length),
					true,
					isDiagnosticsEnabled,
				)) {
					shown.push(`TS${diagnostic.code} ${source.slice(source_start, source_end)}`);
					break;
				}
			}
			expect(shown).toEqual([`TS2322 ${text}`]);
		});

		// The `@` completion mapping reads the spaces after the `@` from their
		// end: a regular expression ending in `$` took about 5 seconds here
		it('maps a long run of spaces after an `@` that starts a text over lines in linear time', () => {
			const text = ' @a' + ' '.repeat(100_000) + 'b\nc ';
			const source = `export function A() {\n\treturn <div><b>${text}</b></div>;\n}`;
			const start = performance.now();
			const result = compile_to_volar_mappings(source, 'App.tsrx');
			expect(performance.now() - start).toBeLessThan(2000);
			const cursor = source.indexOf('@') + 1;
			expect(
				result.mappings.some(
					(mapping) =>
						mapping.data.completion &&
						cursor >= mapping.sourceOffsets[0] &&
						cursor <= mapping.sourceOffsets[0] + mapping.lengths[0],
				),
			).toBe(true);
		});
	});

	describe(`[${name}] input AST immutability`, () => {
		/**
		 * Structural snapshot of an AST node graph. `metadata` is the sanctioned
		 * mutable side-channel (memoization, paths, flags) and is excluded;
		 * everything else — including locations — must survive a transform
		 * untouched, because the SAME object graph is walked afterwards as
		 * `ast_from_source` by the mapping collector.
		 * @param {any} value
		 * @returns {any}
		 */
		const structural = (value) => {
			if (Array.isArray(value)) return value.map(structural);
			if (value && typeof value === 'object') {
				/** @type {Record<string, any>} */
				const out = {};
				for (const key of Object.keys(value).sort()) {
					if (key === 'metadata') continue;
					const child = value[key];
					if (typeof child === 'function') continue;
					out[key] = structural(child);
				}
				return out;
			}
			return value;
		};

		/**
		 * @param {any} before
		 * @param {any} after
		 * @param {string} path
		 * @returns {string | null} first differing path
		 */
		const first_difference = (before, after, path) => {
			if (Array.isArray(before) || Array.isArray(after)) {
				if (!Array.isArray(before) || !Array.isArray(after) || before.length !== after.length) {
					return path;
				}
				for (let i = 0; i < before.length; i++) {
					const diff = first_difference(before[i], after[i], `${path}[${i}]`);
					if (diff) return diff;
				}
				return null;
			}
			if (before && after && typeof before === 'object' && typeof after === 'object') {
				const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
				for (const key of keys) {
					const diff = first_difference(before[key], after[key], `${path}.${key}`);
					if (diff) return diff;
				}
				return null;
			}
			return Object.is(before, after) ? null : path;
		};

		const SOURCES = {
			'static JSX in expression containers': `function Card(props: { header: unknown; children?: unknown }) {
	return null;
}
export function Plain(props: { on: boolean; n: number }) {
	return <>
		{<b>child</b>}
		<div title={String(props.n)}>
			{<i>in a dynamic element</i>}
			<Card header={<h1>header</h1>}>{<span>card child</span>}</Card>
			{props.on ? <em>on</em> : <s>off</s>}
			{props.on && <u>and</u>}
			{<p title={String(props.n)}>{<small>nested</small>}</p>}
			{<><a>one</a><a>two</a></>}
		</div>
	</>;
}
export function Template(props: { on: boolean }) @{
	<div title={String(props.on)}>
		{<b>child</b>}
		{props.on ? <em>on</em> : <s>off</s>}
	</div>
}`,
			'component with template control flow': `function App(props: { items: string[] }) @{
	<div>
		@if (props.items.length) {
			<ul>
				@for (const item of props.items; key item) {
					<li>{item}</li>
				}
			</ul>
		} @else {
			<p>empty</p>
		}
	</div>
}`,
			'setup code, styles, and nested components': `import { useState } from 'react';

function Child(props: { label: string }) @{
	<span>{props.label}</span>
}

export function App() @{
	const [n, setN] = useState(0);
	const grow = () => setN((v) => v + 1);
	<>
		<button onClick={grow}>{'n: ' + n}</button>
		<Child label={'count ' + n} />
		<style>
			button {
				color: red;
			}
		</style>
	</>
}`,
			'directives combined into value positions': `function App(props: { on: boolean; mode: string }) @{
	const badge = (@if (props.on) { <b>on</b> }) || 'off';
	const fallback = (@if (props.mode === 'a') { <i>A</i> }) ?? (@if (props.on) { <i>?</i> });
	<div>
		{badge}
		{fallback}
	</div>
}`,
			'keyed loops, try blocks, and styles in branches': `function App(props: { items: { id: string; name: string }[] }) @{
	<section>
		@try {
			@for (const item of props.items; key item.id) {
				<article>{item.name}</article>
			}
		} @pending {
			<p>loading</p>
		} @catch (error) {
			<p>failed</p>
		}
		<style>
			article {
				color: blue;
			}
		</style>
	</section>
}`,
			'code blocks, hooks in loops, and keyed fragments': `import { useState } from 'react';

export function App(props: { items: { id: string; name: string }[] }) @{
	<ul>
		@{
			const heading = 'Items';
			<li>{heading}</li>
		}
		@for (const item of props.items; key item.id) {
			const [open] = useState(false);
			<>
				<li>{item.name}</li>
				<li>{open ? 'open' : 'closed'}</li>
			</>
		}
	</ul>
}`,
			'keyed loops rendering through @if and @switch': `export function App(props: { items: { id: string; kind: string }[] }) @{
	<ul>
		@for (const item of props.items; key item.id) {
			@if (item.kind === 'a') {
				<li>{'static'}</li>
			} @else if (item.kind === 'b') {
				<>
					<li>{item.id}</li>
				</>
			} @else {
				@switch (item.kind) {
					@case 'c': {
						const label = item.id;
						<li>{label}</li>
					}
					@default: {
						<li key={item.kind}>{'other'}</li>
					}
				}
			}
		}
	</ul>
}`,
			'plain module without templates': `export async function load(url: string) {
	const res = await fetch(url);
	return res.json();
}
export const config = { retries: [1, 2, 3] };`,
			'fragments that are static as a whole': `export function App(props: { n: number; items: string[] }) @{
	<>
		<h1>title</h1>
		<div title={String(props.n)}>
			{<><a>one</a><b>two</b></>}
		</div>
		<><i>three</i><u>four</u></>
		@for (const item of props.items) {
			<><li>a</li><li>b</li></>
		}
	</>
}
export function Static() {
	return <><p> one </p>{<><p>two</p><p>three</p></>}</>;
}`,
		};

		for (const [label, source] of Object.entries(SOURCES)) {
			it(`does not mutate the parsed program: ${label}`, () => {
				// `result.sourceAst` is the exact instance the transform consumed
				// (and that mapping collection then walks). A fresh parse with the
				// same options is the pristine reference — parsing is
				// deterministic, so any structural difference is transform-made.
				const pristine = parseModule(source, 'App.tsrx', {
					collect: true,
					loose: true,
					preserveParens: true,
					keywordTokens: true,
					errors: [],
					comments: [],
				});
				const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
				const diff = first_difference(
					structural(pristine),
					structural(result.sourceAst),
					'program',
				);
				expect(diff, diff ? `transform mutated ${diff}` : undefined).toBeNull();
			});
		}
	});

	describe(`[${name}] a spread's ref composed with an explicit ref (#1636)`, () => {
		// The compiler reads each spread's `ref` (`bag?.ref`) next to the element's
		// own, so one error on a spread's ref is reported on that read. It maps to
		// the spread that supplies it, and a JSX spread printed from the same
		// source position keeps the mappings it had.
		const READ = /\w+__spread_props\d+\?\.ref/g;

		/**
		 * Where TypeScript's error on each generated read of a spread's ref lands
		 * in the source, through the verification mappings the editor uses.
		 * @param {string} source
		 */
		function ref_read_errors(source) {
			const result = compile_to_volar_mappings(source, 'App.tsrx', { loose: true });
			expect(result.errors).toEqual([]);
			const map = new SourceMap(result.mappings);
			return {
				result,
				errors: [...result.code.matchAll(READ)].map((match) => {
					const start = /** @type {number} */ (match.index);
					const ranges = [
						...map.toSourceRange(
							start,
							start + match[0].length,
							true,
							(data) => !!data.verification,
						),
					];
					return ranges.map(([from, to]) => source.slice(from, to));
				}),
			};
		}

		it('maps the read to the spread, one spread to one read', () => {
			const source = `export function App({ a, b, local }) @{
	<button {...a()} {...b()} ref={local} />
}`;
			const { errors } = ref_read_errors(source);
			expect(errors).toEqual([['{...a()}'], ['{...b()}']]);
		});

		it('maps a read of a spread with a nullish value to the spread', () => {
			const source = `export function App({ a, local, on }: { a: { ref: any }; local: any; on: boolean }) @{
	<button {...(on ? a : null)} {...a} ref={local} />
}`;
			const { result, errors } = ref_read_errors(source);
			expect(errors).toEqual([['{...(on ? a : null)}'], ['{...a}']]);
			expect(output_type_errors(result.code)).toEqual([]);
		});

		it('keeps the mappings of the spread and its value', () => {
			const source = `export function App({ a, b, local }) @{
	<button {...a()} {...b()} ref={local} />
}`;
			const { result } = ref_read_errors(source);
			for (const text of ['a()', 'b()']) {
				expect(
					result.mappings.filter(
						(mapping) =>
							mapping.sourceOffsets[0] === source.indexOf(text) &&
							mapping.lengths[0] === text.length &&
							mapping.data.verification,
					),
					text,
				).toHaveLength(1);
			}
			// The read's mapping is for diagnostics only, so a completion, a hover or
			// a definition on the spread still goes to its value.
			for (const text of ['{...a()}', '{...b()}']) {
				const read_mappings = result.mappings.filter(
					(mapping) => mapping.sourceOffsets[0] === source.indexOf(text),
				);
				expect(read_mappings, text).toHaveLength(1);
				const [mapping] = read_mappings;
				expect(mapping.lengths[0]).toBe(text.length);
				expect(
					result.code
						.slice(
							mapping.generatedOffsets[0],
							mapping.generatedOffsets[0] + mapping.generatedLengths[0],
						)
						.endsWith('?.ref'),
					text,
				).toBe(true);
				expect(mapping.data).toEqual({ verification: true, customData: {} });
			}
		});

		it('leaves the build output and its source map as they were', () => {
			const source = `export function App({ a, b, local }) @{
	<button {...a()} {...b()} ref={local} />
}`;
			const build = compile(source, 'App.tsrx');
			const lines = build.code.split('\n');
			const line_offsets = build_source_line_offsets(source);
			const segments = decode(build.map.mappings);
			const reads = [...build.code.matchAll(READ)];
			// A build binds the bags another way where its JSX compiler needs it to
			// (Solid's `spread_ref_bags`), and then has no read to check.
			expect(reads.length === 2 || reads.length === 0).toBe(true);
			for (const read of reads) {
				const line = build.code.slice(0, read.index).split('\n').length - 1;
				const column =
					/** @type {number} */ (read.index) -
					lines.slice(0, line).join('\n').length -
					(line ? 1 : 0);
				// No segment starts at the read, so it has no place in the source.
				const offsets = segments[line]
					.filter((segment) => segment[0] === column && segment.length > 1)
					.map((segment) => line_offsets[/** @type {number} */ (segment[2])] + (segment[3] ?? 0));
				expect(offsets).not.toContain(source.indexOf('{...a()}'));
				expect(offsets).not.toContain(source.indexOf('{...b()}'));
			}
		});

		it('keeps an error on a separate explicit ref on that ref', () => {
			const source = `export function App({ a, b, local }) @{
	<button {...a()} {...b()} ref={local} />
}`;
			const { result, errors } = ref_read_errors(source);
			expect(errors).toEqual([['{...a()}'], ['{...b()}']]);
			const map = new SourceMap(result.mappings);
			const start = result.code.indexOf('local', result.code.indexOf('return <'));
			expect(
				[
					...map.toSourceRange(start, start + 'local'.length, true, (data) => !!data.verification),
				].map(([from, to]) => source.slice(from, to)),
			).toEqual(['local']);
		});
	});
}
