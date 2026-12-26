import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';
import { compile_to_volar_mappings } from '../src/index.js';

// Each case builds a TypeScript program over the Vue declarations, which can run
// past the 5s default once the rest of the suite is competing for workers. The
// cases assert diagnostics, not speed, so the timeout is only here to catch a hang.
vi.setConfig({ testTimeout: 30_000 });

/**
 * Runs the TypeScript checker over the type-only (editor) output against the
 * real `vue`, `vue-jsx-vapor`, and `@tsrx/vue` declarations, with the strict
 * settings a Vue TSRX project uses. A generated element whose type is not a
 * valid `vue-jsx-vapor` JSX element would otherwise only show up as an editor
 * diagnostic with no source position.
 */

/** @type {ts.CompilerOptions} */
const OPTIONS = {
	strict: true,
	target: ts.ScriptTarget.ESNext,
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	jsx: ts.JsxEmit.Preserve,
	jsxImportSource: 'vue-jsx-vapor',
	lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
	types: [],
	skipLibCheck: true,
	noEmit: true,
};

// A directory that does not exist on disk but sits under `packages/tsrx-vue`,
// so `vue`, `vue-jsx-vapor`, and `@tsrx/vue/*` resolve from this package.
const VIRTUAL_ROOT = path.join(
	path.dirname(fileURLToPath(import.meta.url)),
	'..',
	'__type-only-probe__',
);

/**
 * @param {string} source
 * @returns {string[]}
 */
function type_only_diagnostics(source) {
	const file_name = path.join(VIRTUAL_ROOT, 'App.tsx');
	const { code, errors } = compile_to_volar_mappings(source, 'App.tsrx');
	expect(errors).toEqual([]);

	const host = ts.createCompilerHost(OPTIONS);
	const read_file = host.readFile.bind(host);
	const file_exists = host.fileExists.bind(host);
	const get_source_file = host.getSourceFile.bind(host);
	host.readFile = (name) => (name === file_name ? code : read_file(name));
	host.fileExists = (name) => name === file_name || file_exists(name);
	host.getSourceFile = (name, language_version, on_error, should_create_new) =>
		name === file_name
			? ts.createSourceFile(name, code, language_version, true)
			: get_source_file(name, language_version, on_error, should_create_new);

	const program = ts.createProgram([file_name], OPTIONS, host);
	return ts
		.getPreEmitDiagnostics(program)
		.filter((diagnostic) => diagnostic.file?.fileName === file_name)
		.map(
			(diagnostic) =>
				`TS${diagnostic.code}: ${ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')}`,
		);
}

const CHILD = `function Child(props: { label: string }) @{
	<p>{props.label}</p>
}
`;

describe('@tsrx/vue type-only output type-checks', () => {
	it.each([
		[
			'@try / @catch',
			`export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @catch (error) {
					<span>{'Failed'}</span>
				}
			}`,
		],
		[
			'@try / @catch with error, reset, and an outer binding',
			`${CHILD}
			export function App() @{
				const suffix = '!';
				@try {
					<Child label="hi" />
				} @catch (err, reset) {
					<button onClick={reset}>{(err as Error).message}{suffix}</button>
				}
			}`,
		],
		[
			'@try / @pending',
			`export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				}
			}`,
		],
		[
			'@try / @pending / @catch',
			`export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					<span>{'Failed'}</span>
				}
			}`,
		],
		[
			'@try / @pending / @catch with error, reset, and an outer binding',
			`${CHILD}
			export function App() @{
				const suffix = '!';
				@try {
					<Child label="hi" />
				} @pending {
					<p>{'loading'}</p>
				} @catch (err, reset) {
					<button onClick={reset}>{(err as Error).message}{suffix}</button>
				}
			}`,
		],
		[
			'a mergeRefs result as a host ref',
			`import { mergeRefs } from '@tsrx/vue/ref';

			function first(node: Element | null) {}
			function second(node: HTMLInputElement | null) {}

			export function App() @{
				<>
					<input ref={mergeRefs(first, second)} />
					<input ref={mergeRefs<HTMLInputElement>(second)} />
				</>
			}`,
		],
		[
			'a host spread with a ref in an expression position',
			`export function App(props: { ref?: (node: Element | null) => void }) @{
				const own = (node: Element | null) => () => {};
				<div>{props.ref ? <input {...props} ref={own} /> : null}</div>
			}`,
		],
		[
			'a keyed fragment row in a loop with @empty (#179)',
			`export function App({ items }: { items: { id: number }[] }) @{
				<ul>
					@for (const item of items; key item.id) {
						<>
							<li>{item.id}</li>
						</>
					} @empty {
						<p>{'none'}</p>
					}
				</ul>
			}`,
		],
		[
			'a keyed loop whose body can skip a row or picks a branch (#178)',
			`export function App({ items }: { items: Set<{ id: number; on: boolean }> }) @{
				<ul>
					@for (const item of items; key item.id) {
						@if (item.on) {
							<li>{item.id}</li>
						}
					}
					@for (const item of items; key item.id) {
						@if (item.on) {
							<li>{item.id}</li>
						} @else {
							<li>{'off'}</li>
						}
					}
				</ul>
			}`,
		],
		[
			'a keyed loop over a Set with @empty that has setup statements (#178)',
			`export function App({ items }: { items: Set<string> }) @{
				<ul>
					@for (const item of items; key item) {
						<li>{item}</li>
					} @empty {
						const label = 'none';
						<p>{label}</p>
					}
				</ul>
			}`,
		],
		[
			// Vue exports `Fragment` as a value only, so the rows' import of it sits
			// beside a type of that name.
			'a keyed fragment row beside an interface named Fragment (#179)',
			`interface Fragment {
				label: string;
			}
			export function App({ items }: { items: Fragment[] }) @{
				<ul>
					@for (const item of items; key item.label) {
						<>
							<li>{item.label}</li>
						</>
					} @empty {
						<p>{'none'}</p>
					}
				</ul>
			}`,
		],
	])('%s', (_name, source) => {
		expect(type_only_diagnostics(source)).toEqual([]);
	});

	// `VaporFor`'s own type gives these rows the array's members, or leaves them unresolved.
	it.each([
		['a type parameter', '<Item extends Row>', 'Item'],
		['a `Record`', '', 'Record<string, string>'],
		['a type with an index signature', '', 'Row & { [name: string]: string }'],
	])('types the rows of an @for over a list of %s', (_name, type_parameters, item) => {
		const app = (read) => `type Row = { id: string };
		export function App${type_parameters}(props: { items: Array<${item}>; show: (item: ${item}) => string }) @{
			<ul>
				@for (const item of props.items) {
					<li>{props.show(item)}{item.id.${read}}</li>
				}
				@for (const item of props.items; index i; key item.id.${read}) {
					<li>{props.show(item)}{item.id.${read}}{i.toFixed()}</li>
				}
				@for (const item of props.items; key item) {
					<li>{item.id.${read}}</li>
				}
			</ul>
		}`;
		expect(type_only_diagnostics(app('length'))).toEqual([]);
		expect(type_only_diagnostics(app('nope'))).toEqual(
			Array(4).fill("TS2339: Property 'nope' does not exist on type 'string'."),
		);
	});

	it('checks a class in an element with scoped styles as in any other', () => {
		const app = (style) => `function Part(props: { class: { red: boolean } }) @{
			<p>{String(props.class.red)}</p>
		}
		function Bare(props: { id: string }) @{
			<p>{props.id}</p>
		}
		export function App() @{
			<>
				${style}
				<{Part} class={{ red: true }} />
				<{Bare} id="a" />
				<p class={{ red: true }} />
				<p class={5} />
			</>
		}`;
		const plain = type_only_diagnostics(app(''));
		expect(plain).toHaveLength(1);
		expect(plain[0]).toContain("'number' is not assignable");
		expect(type_only_diagnostics(app('<style>p { color: red; }</style>'))).toEqual(plain);
	});
});
