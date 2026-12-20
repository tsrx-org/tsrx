import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/** @type {Map<string, ts.SourceFile | undefined>} */
const source_file_cache = new Map();

const UI = `export function Header({ title }: { title: string }) @{
	<h1>{title as string}</h1>
}

export function Banner({ title }: { title: string }) @{
	<h1>{title as string}</h1>
}

export function Page({ header }: { header: renders Header }) @{
	<main>{header}</main>
}
`;

const ACCOUNT = `import { Header } from './ui.tsrx';

export function AccountHeader({ name }: { name: string }): renders Header @{
	<Header title={name} />
}

export function Wrapped(): renders Header @{
	<AccountHeader name="Ada" />
}
`;

// Vue's compiled constant clashes with the signatures above it, brand or not.
const OVERLOADED = `export function Overloaded(props: { a: string }): unknown;
export function Overloaded(props: { b: string }): unknown;
export function Overloaded(props: { a?: string; b?: string }) @{
	<p>{props.a as string}</p>
}
`;

/**
 * Tests for `renders` types, which type-check a target's type-only output
 * with its own JSX types.
 *
 * @param {object} options
 * @param {string} options.name
 * @param {(source: string, filename: string) => { code: string }} options.compile
 * @param {(source: string, filename: string, options?: any) => any} options.compile_to_volar_mappings
 * @param {string} options.package_dir the target's package, whose dependencies the output resolves
 * @param {string} options.jsxImportSource
 * @param {boolean} [options.components_are_functions] false where a component is compiled to a
 *   constant, as Vue's are
 */
export function runSharedRenderTypesTests({
	name,
	compile,
	compile_to_volar_mappings,
	package_dir,
	jsxImportSource,
	components_are_functions = true,
}) {
	// A directory that doesn't exist, so nothing is written to disk.
	const root = path.join(package_dir, '__render-types-probe__');

	/**
	 * The errors TypeScript reports, as `file: TS2322 header`, with the source
	 * text each one is mapped to.
	 * @param {Record<string, string>} sources
	 * @param {ts.CompilerOptions} [options]
	 * @returns {string[]}
	 */
	function check(sources, options = {}) {
		/** @type {ts.CompilerOptions} */
		const compiler_options = {
			strict: true,
			target: ts.ScriptTarget.ESNext,
			module: ts.ModuleKind.ESNext,
			moduleResolution: ts.ModuleResolutionKind.Bundler,
			jsx: ts.JsxEmit.Preserve,
			jsxImportSource,
			lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
			types: [],
			skipLibCheck: true,
			noEmit: true,
			...options,
		};
		/** @type {Map<string, { source: string, result: any }>} */
		const files = new Map();
		for (const [file, source] of Object.entries({ ui: UI, account: ACCOUNT, ...sources })) {
			const result = compile_to_volar_mappings(source, `${file}.tsrx`, {
				loose: true,
				isolatedDeclarations: options.isolatedDeclarations,
			});
			expect(result.errors).toEqual([]);
			files.set(path.join(root, `${file}.tsx`), { source, result });
		}

		const host = ts.createCompilerHost(compiler_options);
		const read_file = host.readFile.bind(host);
		const file_exists = host.fileExists.bind(host);
		const get_source_file = host.getSourceFile.bind(host);
		host.readFile = (file) => files.get(file)?.result.code ?? read_file(file);
		host.fileExists = (file) => files.has(file) || file_exists(file);
		host.getSourceFile = (file, ...rest) => {
			const virtual = files.get(file);
			if (virtual) return ts.createSourceFile(file, virtual.result.code, rest[0], true);
			if (!source_file_cache.has(file)) {
				source_file_cache.set(file, get_source_file(file, ...rest));
			}
			return source_file_cache.get(file);
		};

		host.resolveModuleNameLiterals = (literals, containing_file, _redirected, resolve_options) =>
			literals.map(({ text }) =>
				text.endsWith('.tsrx')
					? {
							resolvedModule: {
								resolvedFileName: path.join(root, text.replace(/\.tsrx$/, '.tsx')),
								extension: ts.Extension.Tsx,
							},
						}
					: ts.resolveModuleName(text, containing_file, resolve_options, host),
			);

		return ts
			.getPreEmitDiagnostics(ts.createProgram([...files.keys()], compiler_options, host))
			.map((diagnostic) => {
				const file = files.get(diagnostic.file?.fileName ?? '');
				if (!file) return ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ');
				const mapping = file.result.mappings.find(
					(/** @type {any} */ candidate) =>
						candidate.generatedOffsets[0] === diagnostic.start && candidate.data.verification,
				);
				const start = mapping?.sourceOffsets[0];
				const text = mapping ? file.source.slice(start, start + mapping.lengths[0]) : '(unmapped)';
				return `${path.basename(String(diagnostic.file?.fileName), '.tsx')}: TS${diagnostic.code} ${text}`;
			});
	}

	/**
	 * @param {string} source
	 * @returns {string[]} each error as its code and the source it covers
	 */
	const analysis_errors = (source) =>
		compile_to_volar_mappings(source, 'App.tsrx', { loose: true }).errors.map(
			(/** @type {any} */ error) => `${error.code} ${source.slice(error.pos, error.end)}`,
		);

	describe(`[${name}] renders types`, () => {
		it(
			'accepts the component, and one declared to render it, in a prop',
			{ timeout: 30_000 },
			() => {
				const errors = check({
					main: `export { Header as H, Page } from './ui.tsrx';
export { AccountHeader as AH, Wrapped as W } from './account.tsrx';
`,
					use: `import { AH, H, Page, W } from './main.tsrx';

export function Uses({ open }: { open: boolean }) @{
	const kept = <AH name="Ada" />;
	<>
		<Page header={<H title="a" />} />
		<Page header={<AH name="Ada" />} />
		<Page header={<W />} />
		<Page header={open ? <H title="a" /> : <W />} />
		<Page header={(<H title="a" />)!} />
		<Page header={kept} />
	</>
}
`,
				});
				expect(errors).toEqual([]);
			},
		);

		it('accepts a component however it returns its JSX', { timeout: 30_000 }, () => {
			const errors = check({
				use: `function Directive({ open }: { open: boolean }) {
	return @if (open) { <h1 /> } @else { <h2 /> };
}
function Block() {
	return @{ <h1 /> };
}
function Variable() {
	const title = <h1 />;
	return title;
}
function Page({ title }: { title: renders (Directive | Block | Variable) }) @{
	<main>{title}</main>
}

export function Uses() @{
	<>
		<Page title={<Directive open />} />
		<Page title={<Block />} />
		<Page title={<Variable />} />
	</>
}
`,
			});
			expect(errors).toEqual([]);
		});

		it('rejects anything else in the prop', { timeout: 30_000 }, () => {
			const errors = check({
				use: `import { Banner, Header, Page } from './ui.tsrx';
import { AccountHeader } from './account.tsrx';

function Strict({ header }: { header: renders AccountHeader }) @{
	<main>{header}</main>
}

export function Uses({ open }: { open: boolean }) @{
	<>
		<Page header={<Banner title="a" />} />
		<Page header={<h1>a</h1>} />
		<Page header={open ? <Header title="a" /> : <Banner title="a" />} />
		<Strict header={<Header title="a" />} />
	</>
}
`,
			});
			expect(errors).toEqual(Array(4).fill('use: TS2322 header'));
		});

		it('checks the root of every path', { timeout: 30_000 }, () => {
			const errors = check({
				use: `import { Banner, Header } from './ui.tsrx';
import { AccountHeader } from './account.tsrx';

export function Good({ kind }: { kind: number }): renders Header @{
	@if (kind > 2) {
		<Header title="a" />
	} @else {
		@switch (kind) {
			@case 1: {
				<AccountHeader name="Ada" />
			}
			@default: {
				@try {
					<Header title="a" />
				} @pending {
					<AccountHeader name="Ada" />
				} @catch (error) {
					<Header title="failed" />
				}
			}
		}
	}
}

export function Either({ open }: { open: boolean }): renders (Header | Banner) {
	return open ? <Header title="a" /> : <Banner title="a" />;
}

export function Bad({ open }: { open: boolean }): renders Header @{
	@if (open) {
		<Banner title="a" />
	} @else {
		<Header title="a" />
	}
}

export function Reversed(): renders AccountHeader @{
	<Header title="a" />
}
`,
			});
			expect(errors).toEqual(['use: TS2345 Banner', 'use: TS2345 Header']);
		});

		it.each([
			['a host element', '<h1 />', 'TSRX4005 <h1 />'],
			['a fragment', '<><Header /></>', 'TSRX4005 <><Header /></>'],
			['a missing @else', '@if (open) { <Header /> }', 'TSRX4005 @if (open) { <Header /> }'],
		])('reports %s as a root of a function declared to render one', (_name, root, expected) => {
			const source = `function Header() @{ <h1 /> }
export function App({ open }: { open: boolean }): renders Header @{
	${root}
}`;
			expect(analysis_errors(source)).toEqual([expected]);
		});

		it.each([
			['an early return', 'if (open) return <Header />;\n\treturn <Header />;'],
			['both branches', 'if (open) { return <Header />; } else { return <Header />; }'],
			['a throw', "if (open) return <Header />;\n\tthrow new Error('closed');"],
			['a switch', 'switch (open) { case true: return <Header />; default: return <Header />; }'],
			['a try', 'try { return <Header />; } catch { return <Header />; }'],
			['an endless loop', 'while (true) { if (open) return <Header />; }'],
			['an endless `for`', 'for (; true;) { if (open) return <Header />; }'],
			['a directive', 'return @if (open) { <Header /> } @else { <Header /> };'],
			['a statement container', 'return @{ <Header /> };'],
		])('accepts a function body that always renders one, with %s', (_name, body) => {
			expect(
				analysis_errors(`function Header() @{ <h1 /> }
export function App({ open }: { open: boolean }): renders Header {
	${body}
}`),
			).toEqual([]);
		});

		it.each([
			['no return', ''],
			['an `if` without `else`', 'if (open) return <Header />;'],
			['a switch without `default`', 'switch (open) { case true: return <Header />; }'],
			['a `break`', 'while (true) { if (open) break; return <Header />; }'],
			['a labelled `break`', 'a: while (true) { for (;;) { if (open) break a; } }'],
			['a `catch` that goes on', 'try { return <Header />; } catch {}'],
		])('reports a function body that can end without rendering, with %s', (_name, body) => {
			expect(
				analysis_errors(`function Header() @{ <h1 /> }
export function App({ open }: { open: boolean }): renders Header {
	${body}
}`),
			).toEqual(['TSRX4005 renders Header']);
		});

		it('reports a type that names no component, a partial return type, and a cycle', () => {
			expect(analysis_errors('export type T = renders string;')).toEqual(['TSRX4005 string']);
			expect(
				analysis_errors(`function Header() @{ <h1 /> }
export function App(): renders Header | null { return <Header />; }`),
			).toEqual(['TSRX4005 renders Header']);
			expect(
				analysis_errors(`export function A(): renders B @{ <B /> }
export function B(): renders A @{ <A /> }`),
			).toEqual(['TSRX4005 B', 'TSRX4005 A']);
		});

		it('leaves nothing in compiled output', () => {
			for (const source of [UI, ACCOUNT]) {
				expect(compile(source, 'App.tsrx').code).not.toMatch(/renders|__tsrx_/);
			}
		});

		it('adds no errors to components that use no `renders`', { timeout: 30_000 }, () => {
			const errors = check(
				{
					shapes:
						`export const Arrow = ({ a }: { a: string }) => <p>{a as string}</p>;
const Local = () => <p />;
export default function Main() @{
	<Local />
}
` + (components_are_functions ? OVERLOADED : ''),
				},
				{ noUnusedLocals: true, noUnusedParameters: true },
			);
			expect(errors).toEqual([]);
		});

		it('reports an undefined or type-only tag in a prop once', { timeout: 30_000 }, () => {
			const errors = check({
				use: `import { Page } from './ui.tsrx';
import type { Header } from './ui.tsrx';

export function Uses() @{
	<>
		<Page header={<Missing />} />
		<Page header={<Header title="a" />} />
	</>
}
`,
			}).filter((error) => !error.startsWith('use: TS2322'));
			expect(errors).toEqual(['use: TS2304 Missing', 'use: TS1361 Header']);
		});

		it.runIf(components_are_functions)(
			'still reports a component nothing uses',
			{ timeout: 30_000 },
			() => {
				const errors = check(
					{
						use: `function Unused() @{
	<p />
}
const Arrow = () => <p />;

// A property, an attribute and a label with a component's name aren't uses of it.
const Named = () => <p />;
type Names = { Named: string };
const Host = ({ Named: name }: Names) => <p>{name}</p>;
export function Uses(names: Names) {
	Named: for (;;) break Named;
	return <Host Named={names.Named} />;
}
`,
					},
					{ noUnusedLocals: true },
				);
				expect(errors).toEqual(['use: TS6133 Unused', 'use: TS6133 Arrow', 'use: TS6133 Named']);
			},
		);

		it.runIf(components_are_functions)(
			'assigns no properties with `isolatedDeclarations`',
			{ timeout: 30_000 },
			() => {
				const errors = check(
					{
						use: `type Output = ReturnType<typeof output>;
function output(): null { return null; }
export function App(): Output { return <p /> as never; }
export const Arrow = (): Output => <p /> as never;
export default function Main(): Output { return <p /> as never; }
`,
					},
					{ isolatedDeclarations: true, declaration: true },
				);
				expect(errors.filter((error) => error.startsWith('use:'))).toEqual([]);
			},
		);
	});
}
