import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
	COMPONENT_LIBRARY,
	COMPOUND_TYPE_CASES,
	CLAUSE_CASES,
	CYCLE_CASES,
	CYCLE_LIBRARY,
	GENERIC_CASES,
	GENERIC_LIBRARY,
	LAYOUT_CASES,
	NESTED_CASES,
	NO_EXPORT_CASES,
	OWN_NAMES_CASES,
	PLAIN_CASES,
	RENDER_TYPE_CASES,
	SLOT_CASES,
	SUPPRESSED_CASES,
	SUPPRESSED_COMPONENT_CASES,
	SUPPRESSED_FUNCTION_CASES,
	SUPPRESSED_LINE_CASES,
	TYPE_PARAMETER_CASES,
	WRAPPER_CASES,
} from '../../tsrx/tests/shared/component-types.js';
import {
	create_native_workspace,
	parse_tsc_output,
	repo_root,
	run_classic_tsc,
	run_native_tsc,
} from './fixture-utils.js';
import { NativeLspClient, position_of, range_text } from './lsp-client.js';

/** @param {string} name */
const package_dir = (name) => path.join(repo_root, 'packages', name);

/**
 * How each target checks a component. `node` is what its components can return.
 *
 * @type {Record<string, { dependencies: Array<string | [string, string]>, jsx: string, jsxImportSource: string, node: string }>}
 */
const TARGETS = {
	react: {
		dependencies: ['@tsrx/react', 'react', '@types/react'],
		jsx: 'react-jsx',
		jsxImportSource: 'react',
		node: "import('react').ReactNode",
	},
	preact: {
		dependencies: ['@tsrx/preact', 'preact'],
		jsx: 'react-jsx',
		jsxImportSource: 'preact',
		node: "import('preact').ComponentChildren",
	},
	hono: {
		dependencies: [
			['@tsrx/hono', package_dir('vite-plugin-hono')],
			['hono', package_dir('tsrx-hono')],
		],
		jsx: 'react-jsx',
		jsxImportSource: 'hono/jsx',
		node: "import('hono/jsx').Child | import('hono/jsx/jsx-runtime').JSX.Element",
	},
	solid: {
		dependencies: ['@tsrx/solid', 'solid-js', '@solidjs/web'],
		jsx: 'preserve',
		jsxImportSource: '@solidjs/web',
		node: "import('@solidjs/web').JSX.Element",
	},
	vue: {
		dependencies: ['@tsrx/vue', 'vue', ['vue-jsx-vapor', package_dir('vite-plugin-vue')]],
		jsx: 'preserve',
		jsxImportSource: 'vue-jsx-vapor',
		node: "import('vue-jsx-vapor').JSX.Element | string | number | boolean | null | undefined | Node[]",
	},
};

const LIBRARIES = { 'library.tsrx': COMPONENT_LIBRARY, 'boxes.tsrx': GENERIC_LIBRARY };

/** @type {Record<'native' | 'classic', { run: typeof run_classic_tsc, config: string, extension: string }>} */
const COMPILERS = {
	native: { run: run_native_tsc, config: 'tsconfig.native.json', extension: '.d.tsrx.ts' },
	classic: { run: run_classic_tsc, config: 'tsconfig.json', extension: '.d.ts' },
};

/** @type {Array<() => unknown>} */
const cleanups = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/**
 * A project with the files, and its directory.
 *
 * @param {string} target
 * @param {Record<string, string>} files
 * @param {Record<string, unknown>} options
 */
function create_project(target, files, options) {
	const { dependencies, jsx, jsxImportSource, node } = TARGETS[target];
	const { dir, cleanup } = create_native_workspace(
		{
			...files,
			'node.ts': `export type Node = ${node};\n`,
			'tsconfig.json': JSON.stringify({
				tsrx: { compiler: `@tsrx/${target}` },
				compilerOptions: {
					module: 'ESNext',
					moduleResolution: 'Bundler',
					target: 'ES2022',
					lib: ['ES2022', 'DOM', 'DOM.Iterable'],
					types: [],
					strict: true,
					skipLibCheck: true,
					allowImportingTsExtensions: true,
					allowArbitraryExtensions: true,
					jsx,
					jsxImportSource,
					...options,
				},
				include: ['*.tsrx', '*.ts'],
			}),
			'tsconfig.native.json': JSON.stringify({
				extends: './tsconfig.json',
				contentMappers: [{ package: '@tsrx/content-mapper', extensions: ['.tsrx'] }],
			}),
		},
		{ dependencies },
	);
	cleanups.push(cleanup);
	return dir;
}

/**
 * Checks the files, and gives the directory and what the compiler reported.
 *
 * @param {string} target
 * @param {'native' | 'classic'} compiler
 * @param {Record<string, string>} files
 * @param {Record<string, unknown>} options
 */
function check(target, compiler, files, options) {
	const { run, config } = COMPILERS[compiler];
	const dir = create_project(target, files, options);
	return { dir, output: run(dir, ['-p', config, '--pretty', 'false']).output };
}

/**
 * The errors the cases expect, and whether each reported one is where its case
 * says: `// ERROR <code>[|<code>…] <text> [/ <code> <text>]`, or the same in a
 * JSX comment, where the text is what the error starts at.
 *
 * @param {Record<string, string>} files
 * @param {string} output
 */
function compare(files, output) {
	const reported = parse_tsc_output(output);
	/** @type {string[]} */
	const wrong = [];
	let count = 0;
	for (const [file, source] of Object.entries(files)) {
		for (const [index, text] of source.split('\n').entries()) {
			const [code, expected] = text.split(/\s*(?:\/\/|\{\/\*) ERROR | \*\/\}$/);
			const found = reported.filter((error) => error.file === file && error.line === index + 1);
			for (const error of found) reported.splice(reported.indexOf(error), 1);
			if (expected) count++;
			const matches = expected
				? found.length === 1 &&
					expected.split(' / ').some((alternative) => {
						const [, codes, at = ''] = /** @type {RegExpExecArray} */ (
							/^(\S+)(?: (.+))?$/.exec(alternative)
						);
						return (
							codes.split('|').includes(found[0].code) && code.startsWith(at, found[0].column - 1)
						);
					})
				: found.length === 0;
			if (!matches) {
				const errors = found.map((e) => `${e.code} at ${code.slice(e.column - 1, e.column + 15)}`);
				wrong.push(`${file}:${index + 1} ${text.trim()}\n\t${errors.join('\n\t') || 'no error'}`);
			}
		}
	}
	return { count, wrong: [...wrong, ...reported.map((error) => JSON.stringify(error))] };
}

describe.each(Object.keys(TARGETS))('component types on %s', (target) => {
	const cases = Object.fromEntries(
		Object.entries({
			plain: PLAIN_CASES,
			'compound-types': COMPOUND_TYPE_CASES,
			'render-types': RENDER_TYPE_CASES,
			slots: SLOT_CASES,
			layouts: LAYOUT_CASES,
			nested: NESTED_CASES,
			suppressed: SUPPRESSED_CASES,
			'suppressed-components': SUPPRESSED_COMPONENT_CASES,
			'suppressed-functions': SUPPRESSED_FUNCTION_CASES,
			'suppressed-lines': SUPPRESSED_LINE_CASES,
			'no-export': NO_EXPORT_CASES,
			clauses: CLAUSE_CASES,
			generics: GENERIC_CASES,
			'type-parameters': TYPE_PARAMETER_CASES,
			wrappers: /** @type {Record<string, string>} */ (WRAPPER_CASES)[target],
			cycles: CYCLE_CASES,
			'own-names': OWN_NAMES_CASES,
			'cycle-library': CYCLE_LIBRARY,
		}).map(([name, source]) => [
			`${name}.tsrx`,
			source
				.replaceAll("'library'", "'./library.tsrx'")
				.replaceAll("'generic'", "'./boxes.tsrx'")
				.replaceAll("'cycles'", "'./cycles.tsrx'")
				.replaceAll("'cycle-library'", "'./cycle-library.tsrx'"),
		]),
	);

	it.each(/** @type {const} */ (['native', 'classic']))('are checked from source by %s', (tsc) => {
		const { output } = check(target, tsc, { ...LIBRARIES, ...cases }, { noEmit: true });
		const { count, wrong } = compare(cases, output);
		expect(wrong).toEqual([]);
		expect(count).toBeGreaterThan(80);
	});

	// The other targets declare a namespace beside each component, and TypeScript
	// 5.9 reports no unused type parameter of a function that has one.
	it.each(/** @type {const} */ (['native', 'classic']))(
		'report a type parameter that nothing uses, in %s',
		(tsc) => {
			const code = tsc === 'native' ? 'TS6196' : 'TS6133';
			const error = (/** @type {string} */ at) =>
				tsc === 'native' || target === 'vue' ? ` // ERROR ${code} ${at}` : '';
			const files = {
				'unused.tsrx': [
					`export component Beside<T, U>(a: T) @{ <p title={String(a)} /> }${error('U>')}`,
					'export component InBody<T, U>(a: T) @{ <p title={String(a as unknown as U)} /> }',
					'export component InOther<T extends U, U>(a: T) @{ <p title={String(a)} /> }',
					'export component InBodyOnly<T>() @{ <p title={String(null as T)} /> }',
				].join('\n'),
			};
			const { output } = check(target, tsc, files, { noEmit: true, noUnusedParameters: true });
			expect(compare(files, output).wrong).toEqual([]);
		},
	);

	// Outside the function, where Vue's output has the props' type too, `typeof label`
	// can't read the prop. An error there keeps `b` from being an `any` unnoticed.
	it.runIf(target === 'vue').each(/** @type {const} */ (['native', 'classic']))(
		'report a `typeof` another prop, in %s',
		(tsc) => {
			const files = {
				'typeof.tsrx': [
					'const outer = 1;',
					'export component A(label: string, b: typeof label) @{ <p title={b} /> } // ERROR TS2304 label)',
					'export component B(label: { x: string }, b: typeof label.x) @{ <p title={b} /> } // ERROR TS2304 label.x',
					'export component C(label: typeof outer) @{ <p /> }',
					'export const c = <C label="" />; // ERROR TS2322 label',
				].join('\n'),
			};
			const { output } = check(target, tsc, files, { noEmit: true });
			expect(compare(files, output).wrong).toEqual([]);
		},
	);

	it('finds a prop from an element, and renames a type in the props', async () => {
		/** @type {Record<string, string>} */
		const files = {
			'box.tsrx': `interface Shape { size: number }
export component Box<T extends string>(label: T, shape?: Shape) @{
	<p title={label}>{shape?.size}</p>
}
`,
			'page.tsrx': `import { Box } from './box.tsrx';
export const page = <Box label="a" />;
`,
		};
		const dir = create_project(target, files, { noEmit: true });
		// The server only looks for this name.
		const config = path.join(dir, 'tsconfig.json');
		const { contentMappers } = JSON.parse(
			fs.readFileSync(path.join(dir, COMPILERS.native.config), 'utf8'),
		);
		fs.writeFileSync(
			config,
			JSON.stringify({ ...JSON.parse(fs.readFileSync(config, 'utf8')), contentMappers }),
		);
		const client = new NativeLspClient(dir);
		cleanups.push(() => client.shutdown());
		await client.initialize({ runExternalCode: true });
		for (const [file, text] of Object.entries(files)) client.open(file, text);
		/** @type {(file: string, text: string) => { textDocument: { uri: string }, position: any }} */
		const at = (file, text) => ({
			textDocument: { uri: client.uri(file) },
			position: position_of(files[file], text),
		});
		/** @type {(uri: string, range: any) => string} */
		const place = (uri, range) => {
			const file = path.basename(uri);
			return `${file}:${range.start.line + 1} ${range_text(files[file], range)}`;
		};

		const definition = await client.request('textDocument/definition', at('page.tsrx', 'label='));
		expect(
			[definition]
				.flat()
				.map(({ uri, range, targetUri, targetSelectionRange }) =>
					place(uri ?? targetUri, range ?? targetSelectionRange),
				),
		).toEqual(['box.tsrx:2 label']);
		const references = await client.request('textDocument/references', {
			...at('page.tsrx', 'label='),
			context: { includeDeclaration: true },
		});
		expect(references.map((/** @type {any} */ { uri, range }) => place(uri, range))).toContain(
			'box.tsrx:2 label',
		);

		for (const [name, text] of [
			['T', 'T,'],
			['Shape', 'Shape)'],
		]) {
			const { changes } = await client.request('textDocument/rename', {
				...at('box.tsrx', text),
				newName: 'Renamed',
			});
			expect(changes[client.uri('box.tsrx')]).toHaveLength(2);
			expect(
				changes[client.uri('box.tsrx')].map((/** @type {any} */ { range }) =>
					range_text(files['box.tsrx'], range),
				),
			).toEqual([name, name]);
		}
	});

	// React 18 and Preact 10 leave `ref` out of a component's props. React 19 and
	// Preact 10 are installed here, so each result has a target.
	it
		.runIf(target === 'react' || target === 'preact')
		.each(/** @type {const} */ (['native', 'classic']))(
		'take a `ref` prop where the target passes one, in %s',
		(tsc) => {
			const expected = target === 'preact' ? ' // ERROR TS2344 Ref<HTMLElement>' : '';
			const files = {
				'ref.tsrx': [
					`import type { Ref } from '${target}';`,
					`export component Named(ref: Ref<HTMLElement>) @{ <b {ref} /> }${expected}`,
					`export component Renamed('ref' as r?: Ref<HTMLElement>) @{ <b ref={r} /> }${expected}`,
					`export component Rest(...p: { ref?: Ref<HTMLElement> }) @{ <b {...p} /> }${expected}`,
					'export component Without(label: string) @{ <b>{label}</b> }',
				].join('\n'),
			};
			const { output } = check(target, tsc, files, { noEmit: true });
			expect(compare(files, output).wrong).toEqual([]);
		},
	);

	// Preact 11 also exports `createPortal` from `preact`, not only from
	// `preact/compat`, which is how a component's types tell it from Preact 10.
	it.runIf(target === 'preact').each(/** @type {const} */ (['native', 'classic']))(
		'take a `ref` prop with Preact 11, in %s',
		(tsc) => {
			const files = {
				'preact-11.ts':
					"import 'preact';\ndeclare module 'preact' { export function createPortal(): unknown }\n",
				'ref.tsrx': [
					"import { createRef, type Ref } from 'preact';",
					'export component Field(ref?: Ref<HTMLElement>) @{ <b {ref} /> }',
					'export const right = <Field ref={createRef<HTMLElement>()} />;',
					'export const wrong = <Field ref={1} />; // ERROR TS2322 ref',
				].join('\n'),
			};
			const { output } = check(target, tsc, files, { noEmit: true });
			expect(compare(files, output).wrong).toEqual([]);
		},
	);

	it.each(/** @type {const} */ (['native', 'classic']))(
		'have errors where a list of type parameters has them, in %s',
		(tsc) => {
			/** @type {Record<string, string>} */
			const files = {
				'unused.tsrx': `
export function all< // ERROR TS6205 <
	T,
	U,
>() {}
export function one<
	T,
	U extends string[], // ERROR TS6196|TS6133 U
>(a: T) {
	return a;
}
export type Inferred<T> = T extends (infer U)[] ? 1 : 2; // ERROR TS6196 U) / TS6133 infer
`,
			};
			// TypeScript 7 stops at a modifier that can't be there.
			if (tsc === 'classic') {
				files['modifiers.tsrx'] = `
export function modifiers<
	T extends string,
	in U, // ERROR TS1274 in
>(a: T, b: U) {
	return [a, b];
}
`;
			}
			files['component.tsrx'] = `
export component Box<
	A extends string,
	B extends A['x'], // ERROR TS2536 A['x']
	C extends { a: A['x'] }, // ERROR TS2536 A['x']
	D extends B[],
	E = A['x'], // ERROR TS2536 A['x']
>(a: A, b: B, c: C, d: D, e: E) @{
	<p title={String([a, b, c, d, e])} />
}
`;
			const { output } = check(target, tsc, files, { noEmit: true, noUnusedParameters: true });
			expect(compare(files, output).wrong).toEqual([]);
		},
	);

	it.each(/** @type {const} */ (['native', 'classic']))(
		'are checked from the declarations %s emits',
		(tsc) => {
			// `isolatedDeclarations` allows only types that are written out.
			const { dir, output } = check(target, tsc, LIBRARIES, {
				declaration: true,
				emitDeclarationOnly: true,
				isolatedDeclarations: true,
				outDir: 'dist',
				rootDir: '.',
			});
			expect(output.trim()).toBe('');
			const declarations = Object.fromEntries(
				Object.keys(LIBRARIES).map((file) => {
					const name = file.replace('.tsrx', '');
					const emitted = path.join(dir, 'dist', name + COMPILERS[tsc].extension);
					return [`${name}.d.tsrx.ts`, fs.readFileSync(emitted, 'utf8')];
				}),
			);
			const result = check(target, tsc, { ...declarations, ...cases }, { noEmit: true });
			expect(compare(cases, result.output).wrong).toEqual([]);
		},
	);

	// TypeScript can't name `Hidden` in `page.tsrx`'s declarations (TS4023).
	it.runIf(target === 'react').each(/** @type {const} */ (['native', 'classic']))(
		'leave the type of a child out of the declarations %s emits',
		(tsc) => {
			const files = {
				'box.tsrx': [
					"import type { ReactElement } from 'react';",
					"import type { Node } from './node.ts';",
					'interface Hidden extends ReactElement { hidden: true }',
					'export declare function hidden(): Hidden;',
					'export component Box<T extends Node>(children: T) renders T @{ <>{children}</> }',
				].join('\n'),
				'page.tsrx': [
					"import { Box, hidden } from './box.tsrx';",
					'export const page = <Box>{hidden()}</Box>;',
				].join('\n'),
			};
			const options = { declaration: true, emitDeclarationOnly: true, outDir: 'dist' };
			expect(check(target, tsc, files, options).output.trim()).toBe('');
		},
	);
});
