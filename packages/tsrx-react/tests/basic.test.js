import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TS_ERRORS, TSRX_ERRORS } from '@tsrx/core';
import { describe, expect, it } from 'vitest';
import {
	runSharedAnonymousComponentTests,
	runSharedArrayRefTests,
	runSharedCatchErrorTypeTests,
	runSharedCodeBlockChildrenTests,
	runSharedCompileDiagnosticsTests,
	runSharedCompileTests,
	runSharedHookBodyTests,
	runSharedTsxExpressionTsrxTests,
} from '@tsrx/core/test-harness/compile';
import { runSharedComponentDeclarationTests } from '@tsrx/core/test-harness/component-declarations';
import { runSharedSourceMappingTests } from '@tsrx/core/test-harness/source-mappings';
import { compile, compile_to_volar_mappings } from '../src/index.js';
import { find_exact_mapping } from '../../tsrx/src/source-map-utils.js';

runSharedComponentDeclarationTests({ compile, compile_to_volar_mappings, name: 'react' });

runSharedSourceMappingTests({
	compile,
	compile_to_volar_mappings,
	name: 'react',
	rejectsComponentAwait: false,
});

describe('@tsrx/react direct runtime imports', () => {
	it('emits target runtime package imports for every runtime helper surface', () => {
		const { code } = compile(
			`function Child(props) @{
				<input {...props} />
			}

			export function App() @{
				const items = [1, 2, 3];
				@try {
					@for (const item of items) {
						<Child key={item} />
					}
				} @catch (error) {
					<p>{error.message}</p>
				}
			}`,
			'App.tsrx',
			{ runtimeImports: 'direct' },
		);

		expect(code).toContain("from '@tsrx/react-runtime/error-boundary'");
		expect(code).toContain("from '@tsrx/react-runtime/try-body'");
		expect(code).toContain("from '@tsrx/react-runtime/ref'");
		expect(code).toContain("from '@tsrx/react-runtime/iterable'");
		expect(code).not.toMatch(/from '@tsrx\/react\//);
	});
});

runSharedTsxExpressionTsrxTests({ compile, name: 'react', classAttrName: 'class' });
runSharedCompileTests({
	compile,
	name: 'react',
	classAttrName: 'class',
	generatedClassAttrName: 'className',
});
runSharedCompileDiagnosticsTests({ compile_to_volar_mappings, name: 'react' });
runSharedCatchErrorTypeTests({
	compile_to_volar_mappings,
	name: 'react',
	package_dir: fileURLToPath(new URL('..', import.meta.url)),
	jsx_import_source: 'react',
});
runSharedCodeBlockChildrenTests({ compile, name: 'react' });
runSharedArrayRefTests({
	compile,
	compile_to_volar_mappings,
	name: 'react',
	merge: 'merge_element_refs',
});
runSharedHookBodyTests({ compile, compile_to_volar_mappings, name: 'react' });
runSharedAnonymousComponentTests({ compile, name: 'react' });

/**
 * @import { CodeMapping } from '@tsrx/core/types';
 */

/**
 * @param {CodeMapping[]} mappings
 */
function get_duplicate_mapping_keys(mappings) {
	const counts = new Map();

	for (const mapping of mappings) {
		const key = JSON.stringify({
			sourceOffsets: mapping.sourceOffsets,
			generatedOffsets: mapping.generatedOffsets,
			lengths: mapping.lengths,
			generatedLengths: mapping.generatedLengths,
			data: mapping.data,
		});

		counts.set(key, (counts.get(key) ?? 0) + 1);
	}

	return [...counts.entries()].filter(([, count]) => count > 1);
}

describe('@tsrx/react basic', () => {
	describe('JSX function components', () => {
		it('compiles returned JSX from function declarations', () => {
			const { code } = compile(
				`export function MyApp() {
					return <div />;
				}`,
				'App.tsrx',
			);

			expect(code).toContain('export function MyApp()');
			expect(code).toContain('const MyApp__static1 = <div />;');
			expect(code).toContain('return MyApp__static1;');
		});

		it('lowers directive children inside returned JSX fragments', () => {
			const { code, css, cssHash } = compile(
				`export function MyApp() @{
					<>
							@if (x) {
								<div>works</div>
							} @else {
								<span>idle</span>
						}

						<style>
							div { color: red; }
						</style>
					</>
					}`,
				'App.tsrx',
			);

			expect(cssHash).toBeTruthy();
			expect(css).toContain(`div.${cssHash}`);
			expect(css).toContain('color: red;');
			expect(code).toContain(`className="${cssHash}"`);
			expect(code).toContain('return <>{x ?');
			expect(code).toContain('idle');
			expect(code).not.toContain('<style>');
		});

		it('converts expression-bodied arrows with statement fragments to block bodies', () => {
			const { code } = compile(
				`export const MyApp = () => @{
					const value = 1;
					<div>{value}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('export const MyApp = () => {');
			expect(code).toContain('const value = 1;');
			expect(code).toContain('return <div>{value}</div>;');
		});

		it('leaves hook-bearing returned fragment branches inline', () => {
			const { code } = compile(
				`import { useState } from 'react';

				export function MyApp() @{
						@if (x) {
							const [value] = useState(0);
							<div>{value}</div>
						}
					}`,
				'App.tsrx',
			);

			expect(code).toContain('const [value] = useState(0);');
			expect(code).toContain('return x');
			expect(code).not.toContain('StatementBodyHook');
		});
	});

	it('supports async function components without requiring use server', () => {
		const { code } = compile(
			`export async function App() @{
				const data = await fetchData();
				<div>{data}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('export async function App()');
		expect(code).toContain('const data = await fetchData()');
	});

	it('still emits async component functions for await when use server is present', () => {
		const { code } = compile(
			`'use server';

			export async function App() @{
				const data = await fetchData();
				<div>{data}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('export async function App()');
		expect(code).toContain('const data = await fetchData()');
		expect(code).toContain("'use server';");
	});

	it('rejects for await...of in templates without requiring use server', () => {
		expect(() =>
			compile(
				`export async function App({ items }: { items: AsyncIterable<string> }) @{
					@for await (const item of items) {
						<div>{item}</div>
					}
				}`,
				'App.tsrx',
			),
		).toThrow(/does not support `for await\.\.\.of`/);
	});

	it('rejects @for...in in templates', () => {
		expect(() =>
			compile(
				`export function App({ obj }: { obj: Record<string, string> }) @{
					@for (const key in obj) {
						<div>{obj[key]}</div>
					}
				}`,
				'App.tsrx',
			),
		).toThrow(/`@for` currently supports `for\.\.\.of` loops/);
	});

	it('rejects for await...of in templates even when use server is present', () => {
		expect(() =>
			compile(
				`'use server';

				export async function App({ items }: { items: AsyncIterable<string> }) @{
					@for await (const item of items) {
						<div>{item}</div>
					}
				}`,
				'App.tsrx',
			),
		).toThrow(/does not support `for await\.\.\.of`/);
	});

	it('does not require use server for await inside nested async functions', () => {
		const { code } = compile(
			`export function App() @{
				const load = async () => await fetchData();
				<button onClick={load}>{'Load'}</button>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('export function App()');
		expect(code).not.toContain('export async function App()');
	});

	it('applies for-control-flow keys to rendered elements', () => {
		const { code } = compile(
			`export function App({ items }: { items: { id: string, text: string }[] }) @{
				@for (const item of items; key item.id) {
					<div>{item.text}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('__map_iterable(');
		expect(code).toContain('key={item.id}');
		expect(code).not.toContain('does not support `key` in `for` control flow');
	});

	// `does not apply scoped css hashes to composite components`
	// additionally asserted the Volar mapping had no errors and its code
	// omitted a generated class prop on `<Child>`. Keep the mapping-assertion piece here
	// since the shared harness only runs `compile` for this class of test.
	it('does not apply scoped css hashes to composite components (Volar mappings)', () => {
		const source = `function Child() @{
				<div>{'Hello world'}</div>
			}

			export function App() @{
				<>
					<Child />
					<div>{'Styled content'}</div>

					<style>
						.div {
							color: red;
						}
					</style>
				</>
			}`;
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(mappings.code).not.toMatch(/<Child\s+class(Name)?=/);
		expect(mappings.errors).toEqual([]);
	});

	it('applies scoped css hashes to elements inside control flow', () => {
		const { code, css, cssHash } = compile(
			`export function App() @{
				<>
					@if (true) {
						<div className="div">{'inside'}</div>
					}

					<style>
						.div {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(css).not.toBe('');
		expect(code).toContain(`className="div ${cssHash}"`);
		expect(code).toContain(`App__static1 = <div className="div ${cssHash}">`);
		expect(css).toContain(`.div.${cssHash}`);
	});

	it('does not rewrite authored class attributes when scoped css applies', () => {
		const { code, cssHash } = compile(
			`export function App() @{
				<>
					<div class="content">{'hello'}</div>

					<style>
						.content {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(`class="content ${cssHash}"`);
		expect(code).not.toContain(`className="content ${cssHash}"`);
	});

	it('keeps the class a host spread passes beside the scope classes', () => {
		const source = `export function App(props) @{
				<>
					<span {...props} />
					<span className="base" {...props.a} {...props.b} />
					<span {...props} className="last" />
					<span className="plain" />

					<style>
						span {
							color: red;
						}
					</style>
				</>
			}`;
		const { code, cssHash } = compile(source, 'App.tsrx');
		/** @param {string} argument */
		const merged = (argument) =>
			`{...__normalize_spread_props(__merge_spread_class(${argument}, "${cssHash}", "className"))}`;

		expect(code).toMatch(
			/import \{\s*merge_spread_class as __merge_spread_class,[^}]*\} from '@tsrx\/react\/ref'/,
		);
		expect(code).toContain(`<span className="${cssHash}" ${merged('props')} />`);
		expect(code).toContain(
			`<span className="base ${cssHash}" ${merged('props.a')} ${merged('props.b')} />`,
		);
		expect(code).toContain(
			`<span {...__normalize_spread_props(props)} className="last ${cssHash}" />`,
		);
		expect(code).toContain(`<span className="plain ${cssHash}" />`);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain('merge_spread_class');
	});

	it('joins every scope class a nested scope stamps with a host spread class once', () => {
		const { code } = compile(
			`import { theme } from './theme.tsrx';

			export function App(props) @{
				<>
					<style apply={theme}>
						div {
							color: red;
						}
					</style>
					<div>
						<style>
							span {
								color: blue;
							}
						</style>
						<span {...props} />
					</div>
				</>
			}`,
			'App.tsrx',
		);

		const [, scope_class] =
			code.match(/<span className=\{(`[^`]+`)\} \{\.\.\.__normalize_spread_props\(/) ?? [];
		expect(scope_class).toMatch(/^`tsrx-[0-9a-f]+ tsrx-[0-9a-f]+ \$\{theme\.\$class\}`$/);
		expect(code).toContain(`__merge_spread_class(props, ${scope_class}, "className")`);
		expect(code.match(/__merge_spread_class\(/g)).toHaveLength(1);
	});

	it('joins a dynamic class with the scope classes through join_scope_class', () => {
		const source = `import { theme } from './theme.tsrx';

			export function App(props) @{
				<>
					<style apply={theme}>
						span {
							color: red;
						}
					</style>
					<span className={props.c} />
					<span className={theme.$class} />
				</>
			}`;
		const { code, cssHash } = compile(source, 'App.tsrx');

		expect(code).toMatch(
			/import \{[^}]*join_scope_class as __join_scope_class[^}]*\} from '@tsrx\/react\/ref'/,
		);
		expect(code).toContain(
			`<span className={__join_scope_class(props.c, \`${cssHash} \${theme.$class}\`)} />`,
		);
		// A `$class` read is a string.
		expect(code).toContain(`<span className={\`\${theme.$class} ${cssHash} \${theme.$class}\`} />`);
		// The type-only print keeps the class as written, so its type is checked.
		const type_only = compile_to_volar_mappings(source, 'App.tsrx').code;
		expect(type_only).not.toContain('join_scope_class');
		expect(type_only).toContain('<span className={props.c} />');
		expect(type_only).toContain('<span className={theme.$class} />');
		expect(type_only).not.toContain(cssHash);
	});

	it('imports no spread class helper when the class attribute follows every spread', () => {
		const { code } = compile(
			`export function App(props) @{
				<>
					<span {...props} className="last" />

					<style>
						span {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('merge_spread_class');
	});

	it('applies scoped css hashes and keeps type selectors for dynamic tags', () => {
		const { code, css, cssHash } = compile(
			`export function App() @{
				const Tag = 'section';
				<>
					<{Tag} className="host">{'hello'}</{Tag}>

					<style>
						div {
							color: red;
						}
						.host {
							color: blue;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		// The tag resolves at runtime, so it could be any element: type
		// selectors must survive pruning and the element's class gets the hash.
		expect(code).toContain(`className="host ${cssHash}"`);
		expect(css).toContain(`div.${cssHash}`);
		expect(css).toContain(`.host.${cssHash}`);
	});

	it('lowers dynamic tag syntax to a scoped component alias', () => {
		const { code } = compile(
			`export function App() @{
				const Tag = 'section';
				<{Tag} className="host">{'hello'}</{Tag}>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const TsrxDynamic_1 = Tag;');
		expect(code).toContain(`<TsrxDynamic_1 className="host">{'hello'}</TsrxDynamic_1>`);
		expect(code).not.toContain('@tsrx/react/dynamic');
	});

	it('keeps the Dynamic component shape in type-only output for dynamic tags', () => {
		const { code } = compile_to_volar_mappings(
			`export function App() @{
				const Tag = 'section';
				<{Tag} className="host">{'hello'}</{Tag}>
			}`,
			'App.tsrx',
			{ loose: true },
		);

		expect(code).toContain(`import { Dynamic as TsrxDynamic } from '@tsrx/react/dynamic';`);
		expect(code).toContain(`<TsrxDynamic is={Tag} className="host"`);
	});

	it('does not map generated Dynamic tag names over dynamic tag props', () => {
		const source = `export function App() @{
			const tag = 'div';
			const className = 'test-class';
			<{tag} className={className} id="test">{'Content'}</{tag}>
		}`;
		const result = compile_to_volar_mappings(source, 'App.tsrx');
		const generated_tag_offset = result.code.indexOf('<TsrxDynamic') + 1;
		const generated_is_value_offset = result.code.indexOf('tag', result.code.indexOf('is={'));
		const generated_class_offset = result.code.indexOf('className=', generated_tag_offset);
		const source_class_offset = source.indexOf('className=');
		const source_closing_tag_offset = source.indexOf('tag}', source.indexOf('</{'));

		const generated_tag_mappings = result.mappings.filter((mapping) => {
			const generated_offset = mapping.generatedOffsets[0];
			const generated_length = mapping.generatedLengths?.[0] ?? mapping.lengths[0];
			return (
				generated_offset <= generated_tag_offset &&
				generated_tag_offset < generated_offset + generated_length
			);
		});
		const class_mapping = find_exact_mapping(
			result.mappings,
			source_class_offset,
			generated_class_offset,
			'className'.length,
		);
		const closing_tag_mapping = find_exact_mapping(
			result.mappings,
			source_closing_tag_offset,
			generated_is_value_offset,
			'tag'.length,
		);

		// The generated name maps only to the authored `{tag}`, and only for
		// diagnostics (TS2769 on a component's props), so editor features on the
		// props never reach it.
		expect(
			generated_tag_mappings.map((mapping) => [
				source.slice(mapping.sourceOffsets[0], mapping.sourceOffsets[0] + mapping.lengths[0]),
				Boolean(mapping.data.completion || mapping.data.semantic || mapping.data.navigation),
			]),
		).toEqual([['{tag}', false]]);
		expect(class_mapping).toBeDefined();
		expect(closing_tag_mapping).toBeDefined();
	});

	it('renders component-body if statements as React expressions', () => {
		const { code } = compile(
			`export function App() @{
				const count = 2;

				<>
					@if (count > 1) {
						<div>{'Count is more than one'}</div>
					}

					<button>{count}</button>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const count = 2;');
		expect(code).toContain("const App__static1 = <div>{'Count is more than one'}</div>;");
		expect(code).toContain(
			'return <>{count > 1 ? App__static1 : null}<button>{count}</button></>;',
		);
	});

	it('renders if-else statements as React expressions', () => {
		const { code } = compile(
			`export function App() @{
				const ready = false;

				@if (ready) {
					<div>{'Ready'}</div>
				} @else {
					<div>{'Loading'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain("const App__static2 = <div>{'Ready'}</div>;");
		expect(code).toContain("const App__static1 = <div>{'Loading'}</div>;");
		expect(code).toContain('return ready ? App__static2 : App__static1;');
	});

	it('renders component-body for-of statements as React expressions', () => {
		const { code } = compile(
			`export function App() @{
				const items = [1, 2, 3];

				@for (const item of items; index i) {
					<div key={i}>{item}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const items = [1, 2, 3];');
		expect(code).toContain(
			`import { map_iterable as __map_iterable } from '@tsrx/react/runtime/iterable';`,
		);
		expect(code).toContain('__map_iterable(items, (item, i) => {');
		expect(code).toContain('return <div key={i}>{item}</div>;');
	});

	it('applies for-of key clauses to emitted React elements', () => {
		const { code } = compile(
			`export function App() @{
				const items = [1, 2, 3];

				@for (const item of items; index i; key item) {
					<div>{item}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('__map_iterable(items, (item, i) => {');
		expect(code).toContain('return <div key={item}>{item}</div>;');
	});

	it('prefers inline JSX keys over for-of key clauses for emitted React elements', () => {
		const { code } = compile(
			`export function App() @{
				const items = [{ id: 'a', inner: 'x' }];

				@for (const item of items; key item.id) {
					<div key={item.inner}>{item.id}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('__map_iterable(items, (item) => {');
		expect(code).toContain('return <div key={item.inner}>{item.id}</div>;');
		expect(code).not.toContain('return <div key={item.id}>{item.id}</div>;');
	});

	it('uses map_iterable for for-of over a Set without normalizing it', () => {
		const { code } = compile(
			`export function App({ items }: { items: Set<string> }) @{
				@for (const item of items) {
					<li key={item}>{item}</li>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			`import { map_iterable as __map_iterable } from '@tsrx/react/runtime/iterable';`,
		);
		expect(code).toContain('__map_iterable(items, (item) => {');
		expect(code).not.toContain('Array.from(');
		expect(code).not.toContain('Array.isArray(');
	});

	it('uses map_iterable for for-of over a Map without normalizing it', () => {
		const { code } = compile(
			`export function App({ entries }: { entries: Map<string, number> }) @{
				@for (const [key, value] of entries) {
					<li key={key}>{key + ':' + value}</li>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('__map_iterable(entries,');
		expect(code).not.toContain('Array.from(');
		expect(code).not.toContain('Array.isArray(');
	});

	it('uses map_iterable inside a for-of with hook calls without normalizing the source', () => {
		const { code } = compile(
			`import { useState } from 'react';

			export function App({ items }: { items: Iterable<string> }) @{
				@for (const item of items) {
					const [open, setOpen] = useState(false);
					<li key={item}>{open ? item : '-'}</li>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			`import { map_iterable as __map_iterable } from '@tsrx/react/runtime/iterable';`,
		);
		expect(code).toContain('useState(false)');
		expect(code).toContain('__map_iterable(items,');
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('Array.from(');
		expect(code).not.toContain('Array.isArray(');
	});

	it('keeps type-only for-of output simple when hook calls stay inline', () => {
		const { code } = compile_to_volar_mappings(
			`import { useState } from 'react';

			export function App({ items }: { items: Iterable<string> }) @{
				@for (const item of items) {
					const [open, setOpen] = useState(false);
					<li key={item}>{open ? item : '-'}</li>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('map_iterable as __map_iterable');
		expect(code).toContain('useState(false)');
		expect(code).toContain("from '@tsrx/react/runtime/iterable'");
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('type IterationValue as __IterationValue');
		expect(code).not.toContain('IterationValue as type __IterationValue');
	});

	it('rejects return statements inside template @if branches', () => {
		expect(() =>
			compile(
				`export function App() @{
					<>
						@if (count > 2) {
							return;
						}

						<button>{count}</button>
					</>
				}`,
				'App.tsrx',
			),
		).toThrow(/Return statements are not allowed inside TSRX template @if blocks/);
	});

	it('keeps setup guard returns before fenced template output without hook splitting', () => {
		const source = `import { useState, useEffect } from 'react';

				export function App() @{
					const [count, setCount] = useState(0);

					if (count > 2) {
						return null;
					}

					useEffect(() => {
						console.log(count);
					}, [count]);

					<button onClick={() => setCount(count + 1)}>{count}</button>
				}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('useEffect(');
		expect(code).toContain('count > 2');
		expect(code).toContain('if (count > 2) {');
		expect(code).toContain('return null;');
		expect(code).not.toContain(': any');
		expect(code).toContain('return <button onClick={() => setCount(count + 1)}>{count}</button>;');
		expect(code).not.toContain('App__Continue');
		expect(code).not.toContain('StatementBodyHook');
		expect(mappings.code).not.toContain('StatementBodyHook');
		expect(mappings.code).not.toContain('count: any');
		expect(mappings.errors).toEqual([]);
		expect(mappings.mappings.length).toBeGreaterThan(0);
	});

	it('does not split hooks out of ordinary uppercase function bodies', () => {
		const { code } = compile(
			`import { useEffect, useState } from 'react';

			export function App() {
				const [tab, setTab] = useState('overview');
				const posts = [
					{ title: 'Compiler update' },
					{ title: 'Runtime notes' },
					{ title: 'Hydration deep dive' },
				];

				if (foo) {
					return;
				}

				useEffect(() => {});
			}`,
			'App.tsrx',
		);

		expect(code).toContain('export function App() {');
		expect(code).toContain("const [tab, setTab] = useState('overview');");
		expect(code).toContain('if (foo) {');
		expect(code).toContain('return;');
		expect(code).toContain('useEffect(() => {});');
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('return <App__StatementBodyHook');
	});

	it('does not split hooks out of ordinary functions that return TSRX control flow', () => {
		const { code } = compile(
			`import { useEffect } from 'react';

			export function StatusBadge({
				status,
			}: {
				status: 'active' | 'idle' | 'offline';
			}) {
				if (status === 'active') {
					return <span class="badge active">Online</span>;
				}

				useEffect(() => {
					console.log('!');
				}, []);

				return <>
					@if (status === 'idle') {
						<span class="badge idle">Away</span>
					} @else {
						<span class="badge">Offline</span>
					}
				</>;
			}`,
			'App.tsrx',
		);

		expect(code).toContain('export function StatusBadge');
		expect(code).toContain('useEffect(');
		expect(code).toContain("status === 'idle' ?");
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('return <StatusBadge__StatementBodyHook');
	});

	it('keeps setup guard returns while preserving source local names without hook splitting', () => {
		const source = `import { useEffect } from 'react';

			declare function getFoo(): string | null;

				export function App() @{
					const foo = getFoo();

					if (!foo) {
						return null;
					}

					useEffect(() => {
						console.log(foo);
					}, [foo]);

					<div>{foo.trim()}</div>
				}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');
		const source_if_foo = source.indexOf('foo', source.indexOf('if (!foo'));
		const generated_if_foo = mappings.code.indexOf('foo', mappings.code.indexOf('if (!foo'));
		const if_foo_mapping = mappings.mappings.find(
			(mapping) =>
				mapping.sourceOffsets[0] === source_if_foo &&
				mapping.generatedOffsets[0] === generated_if_foo &&
				mapping.lengths[0] === 'foo'.length,
		);

		expect(code).toContain('if (!foo) {');
		expect(code).toContain('return null;');
		expect(code).not.toContain(': any');
		expect(code).not.toContain('StatementBodyHook');
		expect(mappings.code).not.toContain('StatementBodyHook');
		expect(mappings.code).not.toContain('foo: any');
		expect(code).toContain('useEffect(');
		expect(code).toContain('return <div>{foo.trim()}</div>;');
		expect(code).not.toContain('App__Continue');
		expect(if_foo_mapping?.data.completion).toBe(true);
	});

	it('keeps setup guard returns in the parent component', () => {
		const { code } = compile(
			`import { useEffect } from 'react';

			declare function getFoo(): string | null;

				export function App() @{
					const foo = getFoo();

					if (!foo) {
						return null;
					}

					useEffect(() => {
						console.log(foo);
					}, [foo]);

					<div>{foo.trim()}</div>
				}`,
			'App.tsrx',
		);

		const app_pos = code.indexOf('export function App()');

		expect(app_pos).toBeGreaterThan(-1);
		expect(code).toContain('if (!foo) {');
		expect(code).toContain('return null;');
		expect(code).toContain('return <div>{foo.trim()}</div>;');
		expect(code).not.toContain(': any');
		expect(code).not.toContain('StatementBodyHook');
	});

	it('does not emit helper prop type aliases for setup guard returns', () => {
		const { code } = compile_to_volar_mappings(
			`import { useEffect } from 'react';

			declare function getFoo(): string | null;

				export function App() @{
					const foo = getFoo();

					if (!foo) {
						return null;
					}

					useEffect(() => {
						console.log(foo);
					}, [foo]);

					<div>{foo.trim()}</div>
				}`,
			'App.tsrx',
		);

		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('_tsrx_StatementBodyHook1_foo');
		expect(code).not.toContain('foo: any');
	});

	it('does not emit duplicate Volar mappings for React output with inline hooks', () => {
		const source = `import { useState, useEffect } from 'react';

			function Child() @{
				<div>
					@{
						const x = 1;
						console.log(x);
					}
				</div>
			}

			export function App() @{
				const [count, setCount] = useState(0);
				const items = [1, 2, 3];
				useEffect(() => {
					console.log(count);
				}, [count]);

				<>
					<Child />

					<h1>
						{'Hello World'}
						@if (count > 1) {
							<span>{'Counted'}</span>
						}
					</h1>

					@if (count > 1) {
						<div>
							@{
								const [x] = useState(1);
								<>{'Count is more than ' + x}</>
							}
						</div>
					}

					<button onClick={() => setCount(count + 1)}>{count}</button>

					@for (const item of items; index i) {
						<div key={i}>{item}</div>
					}
				</>
			}`;

		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(mappings.errors).toEqual([]);
		expect(get_duplicate_mapping_keys(mappings.mappings)).toEqual([]);
	});

	it('maps JSX functions to the function identifier', () => {
		const source = `export function App() @{
			<div>{'Hello world'}</div>
		}`;
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');
		const function_offset = source.indexOf('function App');
		const app_offset = source.indexOf('App', function_offset);

		const function_identifier_mapping = mappings.mappings.find(
			(mapping) => mapping.sourceOffsets[0] === app_offset && mapping.lengths[0] === 'App'.length,
		);

		expect(mappings.errors).toEqual([]);
		expect(function_identifier_mapping).toBeDefined();
		expect(function_identifier_mapping?.data.semantic).toBe(true);
		expect(function_identifier_mapping?.data.navigation).toBe(true);
		expect(function_identifier_mapping?.data.customData.hover).toBeUndefined();
	});

	it('renders template switch directives as React expressions', () => {
		const { code } = compile(
			`export function App() @{
					const count = 0;

					@switch (count) {
					@case 0: {
						<div>{'Zero'}</div>
					}
					@default: {
						<div>{'Other'}</div>
					}
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('switch (count) {');
		expect(code).toContain("return <div>{'Zero'}</div>;");
		expect(code).toContain("return <div>{'Other'}</div>;");
		expect(code).toContain('return null;');
	});

	it('keeps hooks unconditional after switch-based component guard returns', () => {
		const source = `import { useEffect } from 'react';

					export function App() @{
						const count = 0;

					switch (count) {
						case 0:
							return null;
				}

				useEffect(() => {
					console.log(count);
				}, [count]);

					<div>{count}</div>
				}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('useEffect(');
		expect(code).toContain('switch (count) {');
		expect(code).toContain('case 0:');
		expect(code).toContain('return null;');
		expect(code.indexOf('useEffect(')).toBeLessThan(code.indexOf('return <'));
		expect(mappings.errors).toEqual([]);
	});

	it('keeps hooks after setup early null returns in the component body without splitting', () => {
		const { code } = compile(
			`import { useEffect } from 'react';

					export function App({ x }: { x: boolean }) @{
						if (x) {
							return null;
						}

						useEffect(() => {});

					}`,
			'App.tsrx',
		);

		expect(code).toContain('if (x) {');
		expect(code).toContain('return null;');
		expect(code).toContain('useEffect(() => {});');
		expect(code).toContain('return null;');
		expect(code).not.toContain('StatementBodyHook');
	});

	it('supports template statement children inside elements', () => {
		const { code } = compile(
			`function Child() @{
				<div>
					@{
						const x = 1;

						console.log(x);
					}
				</div>
			}`,
			'Child.tsrx',
		);

		expect(code).toContain('function Child() {');
		expect(code).toContain('const x = 1;');
		expect(code).toContain('console.log(x);');
		expect(code).toContain('return <div>{(() => {');
		expect(code).toContain('return null;');
	});

	it('supports less-than comparisons in template statement element children without whitespace', () => {
		const { code } = compile(
			`function TodoList({ items }: { items: { text: string }[] }) @{
				<ul>
					@{
						const a = 3 < 4;
					}
				</ul>
			}`,
			'TodoList.tsrx',
		);

		expect(code).toContain('function TodoList');
		expect(code).toContain('return <ul>{(() => {');
		expect(code).toContain('const a = 3 < 4;');
		expect(code).toContain('return null;');
	});

	it('allows JSX fragments at line start in component bodies', () => {
		const { code } = compile(
			`export function App() @{
				<>
					<div>{'hello'}</div>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("<div>{'hello'}</div>");
		expect(code).not.toContain('<tsx>');
	});

	it('allows JSX fragments at line start inside element children', () => {
		const { code } = compile(
			`function App() @{
				<div>
					<>
						<span>{'inner'}</span>
					</>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("<div><span>{'inner'}</span></div>");
		expect(code).not.toContain('<tsx>');
	});

	it('allows JSX fragments alongside other elements in component bodies', () => {
		const { code } = compile(
			`export function App() @{
				<>
					<h1>{'title'}</h1>
					<p>{'content'}</p>
				</>
			}`,
			'App.tsrx',
		);

		// The fragment is static as a whole, so it is hoisted as one static (#1352)
		expect(code).toContain("const App__static1 = <><h1>{'title'}</h1><p>{'content'}</p></>;");
		expect(code).toContain('return App__static1;');
		expect(code).not.toContain('App__static2');
		expect(code).not.toContain('<tsx>');
	});

	it('rejects return statements inside element child template @if branches', () => {
		expect(() =>
			compile(
				`function App() @{
					const count = 0;

					<h1>
						{'Hello World'}
						@if (count > 1) {
							return;
						}
						<span>{'After'}</span>
					</h1>
				}`,
				'App.tsrx',
			),
		).toThrow(/Return statements are not allowed inside TSRX template @if blocks/);
	});

	it('leaves hook-bearing element child statement bodies inline', () => {
		const source = `import { useState } from 'react';

			function App() @{
				@if (true) {
					<div>
						@{
							const [x] = useState(1);
							<>{'Count is more than ' + x}</>
						}
					</div>
				}
			}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('const [x] = useState(1);');
		expect(code).not.toContain(': any');
		expect(code).not.toContain('StatementBodyHook');
		expect(mappings.code).not.toContain('StatementBodyHook');
		expect(mappings.errors).toEqual([]);
	});

	it('supports fragment shorthand passed as props', () => {
		const source = `function Child(props) @{
			<div>{props.content}</div>
		}

			export function App() @{
				<Child content={<><span>{'hello'}</span></>} />
			}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('function Child(props) {');
		expect(code).toContain('<Child content={');
		expect(code).toContain("<span>{'hello'}</span>");
		expect(code).not.toContain('<tsx>');
		expect(mappings.errors).toEqual([]);
	});

	it('passes if-statement children through composite components via {children}', () => {
		const source = `function Wrapper(children) @{
			<div>{children}</div>
		}

		export function App() @{
			<Wrapper>
				@if (true) {
					<span>{'visible'}</span>
				}
			</Wrapper>
		}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('function Wrapper(children)');
		expect(code).toContain('{children}');
		expect(code).toContain("{'visible'}");
		expect(mappings.errors).toEqual([]);
	});

	it('transforms ref={fn} on elements to ref={fn}', () => {
		const source = `export function App() @{
			function divRef(node) {
				console.log(node);
			}

			<div ref={divRef}>{'Hello'}</div>
		}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('ref={divRef}');
		expect(mappings.errors).toEqual([]);
	});

	it('transforms ref={fn} on composite components to ref={fn}', () => {
		const source = `function Child(props) @{
			const { ...rest } = props;
			<input {...rest} />
		}

		export function App() @{
			function childRef(node) {
				console.log(node);
			}

			<Child ref={childRef} />
		}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('ref={childRef}');
		expect(code).toContain('function Child(props)');
		expect(mappings.errors).toEqual([]);
	});

	it('transforms ref={fn} alongside other attributes', () => {
		const source = `export function App() @{
			function inputRef(node) {}

			<input type="text" ref={inputRef} class="field" />
		}`;

		const { code } = compile(source, 'App.tsrx');
		const mappings = compile_to_volar_mappings(source, 'App.tsrx');

		expect(code).toContain('ref={inputRef}');
		expect(code).toContain('type="text"');
		expect(code).toContain('class="field"');
		expect(mappings.errors).toEqual([]);
	});

	it('transforms try/catch into ErrorBoundary wrapper', () => {
		const { code } = compile(
			`function ThrowingChild() @{
				<div>{'might throw'}</div>
			}

			export function App() @{
				@try {
					<ThrowingChild />
				} @catch (err) {
					<p>{'caught error'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain("from '@tsrx/react/error-boundary'");
		expect(code).toContain('fallback=');
		expect(code).toContain("{'caught error'}");
		// Should not import Suspense when there's no pending block
		expect(code).not.toContain('Suspense');
	});

	it('transforms try/pending into Suspense wrapper', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<div>{'async content'}</div>
				} @pending {
					<p>{'loading...'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('Suspense');
		expect(code).toContain("from 'react'");
		expect(code).toContain('fallback=');
		expect(code).toContain("{'loading...'}");
		// Should not import ErrorBoundary when there's no catch block
		expect(code).not.toContain('TsrxErrorBoundary');
	});

	it.each([
		{
			name: 'Suspense',
			body: `<Suspense fallback={<i>loading</i>}><b>native</b></Suspense>
					@try { <p>ready</p> } @pending { <i>loading</i> }`,
		},
		{
			name: 'Fragment',
			body: `<Fragment><b>native</b></Fragment>
					<ul>@for (const item of [1, 2]; key item) { <><li>{item}</li><li>end</li></> }</ul>`,
		},
	])('keeps an authored $name import from react beside the generated one', ({ name, body }) => {
		const { code } = compile(
			`import { ${name} } from 'react';

			export function App() @{
				<>
					${body}
				</>
			}`,
			'App.tsrx',
		);

		expect(code.match(new RegExp(`import \\{[^}]*\\b${name}\\b[^}]*\\} from`, 'g'))).toEqual([
			`import { ${name} as __${name} } from`,
			`import { ${name} } from`,
		]);
		expect(code).toMatch(new RegExp(`<${name}[\\s>]`));
		expect(code).toContain(`<__${name} `);
	});

	it('transforms try/pending/catch into ErrorBoundary wrapping Suspense', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<div>{'async content'}</div>
				} @pending {
					<p>{'loading...'}</p>
				} @catch (err) {
					<p>{'caught error'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain('Suspense');
		// ErrorBoundary should wrap Suspense (outer first)
		const errorBoundaryIndex = code.indexOf('<__TsrxErrorBoundary');
		const suspenseIndex = code.indexOf('<__Suspense');
		expect(errorBoundaryIndex).toBeLessThan(suspenseIndex);
	});

	it('transforms catch with reset parameter', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<div>{'content'}</div>
				} @catch (err, reset) {
					<button onClick={reset}>{'retry'}</button>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain('fallback=');
		// The fallback should be a function that receives err and reset
		expect(code).toContain('err');
		expect(code).toContain('reset');
	});

	it('rejects finally clauses in component @try templates', () => {
		expect(() =>
			compile(
				`export function App() @{
					@try {
						<div>{'content'}</div>
					} @catch (err) {
						<p>{'error'}</p>
					} finally {
						console.log('done');
					}
				}`,
				'App.tsrx',
			),
		).toThrow(expect.objectContaining({ code: TS_ERRORS.UNEXPECTED_TOKEN.code }));
	});

	it('transforms try with use() inside for Suspense triggering', () => {
		const { code } = compile(
			`import { use } from 'react';

			export function App() @{
				@try {
					const data = use(fetchData());
					<div>{data}</div>
				} @pending {
					<p>{'loading...'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain("import { TsrxTryBody as __TsrxTryBody } from '@tsrx/react/try-body';");
		// The body renders as a child of <Suspense>, so `use()` suspends to it.
		expect(code).toMatch(
			/<__Suspense fallback=[\s\S]*><__TsrxTryBody render=\{\(\) => \{\s*const data = use\(fetchData\(\)\);/,
		);
	});

	it('keeps the try body inline in type-only output', () => {
		const { code } = compile_to_volar_mappings(
			`export function App() @{
				@try {
					const data = load();
					<div>{data}</div>
				} @catch (err) {
					<p>{'error'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('TsrxTryBody');
	});

	it('keeps a try body that awaits inline', () => {
		const { code } = compile(
			`export async function App() @{
				@try {
					const data = await fetchData();
					<div>{data}</div>
				} @catch (err) {
					<p>{'error'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('TsrxTryBody');
		expect(code).toContain('await (async () => {');
	});

	it('imports only modules that load under react-server for a @pending-only try', () => {
		const { code } = compile(
			`export async function Page() @{
				@try {
					<Posts />
				} @pending {
					<p>{'Loading'}</p>
				}
			}`,
			'App.tsrx',
		);

		/** @type {Array<[string, string[]]>} */
		const imports = [...code.matchAll(/^import \{([^}]*)\} from '([^']+)';$/gm)].map((match) => [
			match[2],
			// The imported name: the generated import binds a private local.
			match[1].split(',').map((name) => name.trim().split(/\s+as\s+/)[0]),
		]);
		expect(imports).toEqual([
			['react', ['Suspense']],
			['@tsrx/react/try-body', ['TsrxTryBody']],
		]);

		// A Server Component module graph resolves `react` under the
		// `react-server` condition, which has no `Component` export, so the
		// class error boundary must stay out of this graph.
		const script = `for (const [source, names] of ${JSON.stringify(imports)}) {
			const module = await import(source);
			for (const name of names) {
				if (!(name in module)) throw new Error(source + ' has no export ' + name);
			}
		}`;
		expect(() =>
			execFileSync(
				process.execPath,
				['--conditions=react-server', '--input-type=module', '--eval', script],
				{ cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'pipe' },
			),
		).not.toThrow();
	}, 60_000);

	it('keys each @try site so different sites in one slot do not share state', () => {
		const { code } = compile(
			`export function App({ a, items }) @{
				<>
					@if (a) {
						@try {
							<A />
						} @catch (e) {
							<p>{'a'}</p>
						}
					} @else {
						@try {
							<B />
						} @catch (e) {
							<p>{'b'}</p>
						}
					}
					@for (const item of items; key item.id) {
						@try {
							<Row item={item} />
						} @pending {
							<p>{'loading'}</p>
						}
					}
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toMatch(/<__TsrxErrorBoundary fallback=[\s\S]*? key='try1'>/);
		expect(code).toMatch(/<__TsrxErrorBoundary fallback=[\s\S]*? key='try2'>/);
		// A loop key is combined with the site name rather than dropped.
		expect(code).toContain("key={'try3:' + item.id}");
	});

	it('leaves @try site keys off the rows of a loop without a key', () => {
		const { code } = compile(
			`export function App({ items }) @{
				@for (const item of items) {
					@try {
						<Row item={item} />
					} @catch (e) {
						<p>{'x'}</p>
					}
				}
			}`,
			'App.tsrx',
		);

		// Every row would repeat the same site key.
		expect(code).toContain('<__TsrxErrorBoundary');
		expect(code).not.toContain('key=');
	});

	it('renders the @pending body as a TsrxTryBody fallback', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<Posts />
				} @pending {
					const label = loadLabel();
					<p>{label}</p>
				} @catch (err) {
					<p>{'error'}</p>
				}
			}`,
			'App.tsrx',
		);

		// As a component inside both boundaries, the fallback runs only while
		// the body suspends, and its throw reaches `@catch`.
		expect(code).toMatch(
			/<__Suspense fallback=\{<__TsrxTryBody render=\{\(\) => \{\s*const label = loadLabel\(\);/,
		);
	});

	it('keeps the @pending body inline in type-only output', () => {
		const { code } = compile_to_volar_mappings(
			`export function App() @{
				@try {
					<Posts />
				} @pending {
					const label = loadLabel();
					<p>{label}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('TsrxTryBody');
		expect(code).toMatch(/<__Suspense fallback=\{\(\(\) => \{\s*const label = loadLabel\(\);/);
	});

	it('keeps a @pending body that awaits inline', () => {
		const { code } = compile(
			`export async function App() @{
				@try {
					<Posts />
				} @pending {
					const label = await loadLabel();
					<p>{label}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toMatch(/<__Suspense fallback=\{await \(async \(\) => \{/);
	});

	it.each([
		[
			'@try body',
			`@try {
				await using resource = acquire();
				<p>{resource.label}</p>
			} @pending {
				<p>{'loading'}</p>
			}`,
		],
		[
			'@pending body',
			`@try {
				<Posts />
			} @pending {
				await using resource = acquire();
				<p>{resource.label}</p>
			}`,
		],
	])('keeps a %s with await using inline in an awaited async closure', (_name, template) => {
		const { code } = compile(`export async function App() @{\n${template}\n}`, 'App.tsrx');

		// `await using` needs an async function, like `await`.
		expect(code).toMatch(/await \(async \(\) => \{\s*await using resource = acquire\(\);/);
		expect(code).not.toMatch(/render=\{\(\) => \{\s*await using/);
	});

	it('applies scoped CSS hashes inside try blocks', () => {
		const { code, css, cssHash } = compile(
			`export function App() @{
				<>
					@try {
						<div className="content">{'hello'}</div>
					} @catch (err) {
						<p className="error">{'error'}</p>
					}

					<style>
						.content { color: blue; }
						.error { color: red; }
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(css).not.toBe('');
		expect(code).toContain(`className="content ${cssHash}"`);
		expect(code).toContain(`className="error ${cssHash}"`);
	});

	it('adds index key to non-hook loop items in conditional branches', () => {
		const { code } = compile(
			`export function FeatureCard({
				title,
				items,
				ready,
			}: {
				title: string;
				items: string[];
				ready: boolean;
			}) @{
				<section class="feature-card">
					<h2>{title}</h2>

					@if (ready) {
						<ul>
							@for (const item of items; index index) {
								<li>{item}</li>
							}
						</ul>
					} @else {
						<p>{'Loading output...'}</p>
					}
				</section>
			}`,
			'FeatureCard.tsrx',
		);

		expect(code).toContain('__map_iterable(items, (item, index) =>');
		expect(code).toContain('return <li key={index}>{item}</li>;');
	});
});

describe('destructuring', () => {
	it('rejects the removed `&{ ... }` / `&[ ... ]` lazy destructuring syntax', () => {
		expect(() =>
			compile(
				`export function App(&{ name }: Props) @{
					<div>{name}</div>
				}`,
				'App.tsrx',
			),
		).toThrow();

		expect(() =>
			compile(
				`export function App() @{
					let &[count] = useState(0);
					<div>{count}</div>
				}`,
				'App.tsrx',
			),
		).toThrow();
	});

	it('uses regular array destructuring for useState', () => {
		const { code } = compile(
			`export function App() @{
				const [count, setCount] = useState(0);
				<div>{count}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const [count, setCount] = useState(0)');
		expect(code).toContain('{count}');
	});

	it('does not hoist static elements that reference destructured bindings', () => {
		const { code } = compile(
			`export function App() @{
				const [count] = useState(0);
				<>
					<div>{"static"}</div>
					<div>{count}</div>
				</>
			}`,
			'App.tsrx',
		);

		// The truly static element should be hoisted
		expect(code).toContain('App__static1');
		expect(code).toContain('App__static1 = <div>{"static"}</div>');
		// The element referencing count should NOT be hoisted
		expect(code).toContain('<div>{count}</div>');
		expect(code).not.toContain('App__static2');
	});

	it('does not hoist render-time expressions from template bodies', () => {
		const { code } = compile(
			`export function Test() @{
				<div>{Date.now()}</div>
			}`,
			'Test.tsrx',
		);

		expect(code).not.toContain('const Test__static1');
		expect(code).toContain('return <div>{Date.now()}</div>;');
	});

	it('uses regular destructuring inside callbacks', () => {
		const { code } = compile(
			`export function App() @{
				const [count, setCount] = useState(0);
				const handler = () => setCount(count + 1);
				<div>{count}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const [count, setCount] = useState(0)');
		expect(code).toContain('() => setCount(count + 1)');
	});

	it('uses regular destructuring for useState at statement level', () => {
		const { code } = compile(
			`export function App() @{
				const [count] = useState(0);
				<div>{count}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const [count] = useState(0)');
		expect(code).toContain('{count}');
	});

	it('uses regular destructuring with tracked references', () => {
		const { code } = compile(
			`export function App() @{
				const [count, setCount] = useState(0);
				const inc = () => { setCount(count + 1); };
				<button onClick={inc}>{count}</button>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const [count, setCount] = useState(0)');
		expect(code).toContain('setCount(count + 1)');
		expect(code).toContain('{count}');
	});

	it('does not hoist elements referencing useState bindings', () => {
		const { code } = compile(
			`export function App() @{
				const [count] = useState(0);
				<p>{count}</p>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('App__static');
		expect(code).toContain('{count}');
	});

	it('does not hoist elements using component-scope bindings as tag names', () => {
		const { code } = compile(
			`export function App({Widget}: {Widget: any}) @{
				<>
					<div>{"static"}</div>
					<Widget />
				</>
			}`,
			'App.tsrx',
		);

		// Pure static element can still be hoisted
		expect(code).toContain('App__static1');
		// Element using a component-scope binding (prop) as tag name must NOT be hoisted
		expect(code).not.toContain('App__static2');
		expect(code).toContain('<Widget');
	});

	it('does not hoist elements using JSXMemberExpression with component-scope object', () => {
		const { code } = compile(
			`export function App({ui}: {ui: any}) @{
				<>
					<div>{"static"}</div>
					<ui.Button />
				</>
			}`,
			'App.tsrx',
		);

		// Pure static element can still be hoisted
		expect(code).toContain('App__static1');
		// Element using a component-scope binding as JSXMemberExpression object must NOT be hoisted
		expect(code).not.toContain('App__static2');
		expect(code).toContain('<ui.Button');
	});

	it('uses regular destructuring with default parameter values', () => {
		const { code } = compile(
			`export function App() @{
				const [count] = useState(0);
				const handler = (step = count) => step + 1;
				<div>{count}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const [count] = useState(0)');
		expect(code).toContain('step = count');
		expect(code).toContain('step + 1');
	});

	it('treats JSXMemberExpression property labels as not referencing scope bindings', () => {
		const { code } = compile(
			`import Icons from './Icons';
			export function App({Button}: {Button: any}) @{
				<Icons.Button />
			}`,
			'App.tsrx',
		);

		// Bare `<Component />` references (no attributes, no children) are
		// not hoisted into module-level `App__static` aliases — hoisting
		// would just add an alias indirection without enabling React's
		// element-identity fast path on the (non-memo'd) helper. The point
		// of this test is the *scope-binding* analysis: `Icons.Button` is
		// a property-access shape where the `Button` part is a label, not
		// a variable reference, so the `{Button}` component param doesn't
		// turn `Icons.Button` into a scope-referencing element.
		expect(code).toContain('<Icons.Button />');
		expect(code).not.toContain('App__static');
	});

	it('does not generate helper component props for conditional hook branches', () => {
		const { code } = compile(
			`import { useState } from 'react';

			export function App() @{
				const show = true;
				<>
					@if (show) {
						const localVar = 'hello';
						<div>{localVar}</div>
					}
					@if (show) {
						const [val] = useState(0);
						<span>{val}</span>
					}
				</>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('localVar={localVar}');
	});

	it('does not generate element helpers for statement children with hooks', () => {
		const { code } = compile(
			`import { useEffect } from 'react';

			export function App() @{
				const later = 'later';

				<div>
					@{
						useEffect(() => {}, []);
						<span>{'ok'}</span>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("const later = 'later';");
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('_tsrx_StatementBodyHook1_later');
		expect(code).not.toContain('later={later}');
	});

	it('does not generate helper-local prop plumbing for inline statement children', () => {
		const { code } = compile(
			`import { useEffect } from 'react';

			export function App() @{
				const later = 'outer';

				<div>
					@{
						const later = 'inner';

						useEffect(() => {
							console.log(later);
						}, [later]);

						<span>{later}</span>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("const later = 'inner';");
		expect(code).toContain("const later = 'outer';");
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('_tsrx_StatementBodyHook1_later');
		expect(code).not.toContain('later: typeof _tsrx_StatementBodyHook1_later');
		expect(code).not.toContain('later={later}');
	});

	it('keeps post-guard bindings local after setup guard returns', () => {
		const { code } = compile(
			`import { useState, useEffect } from 'react';

				export function App() @{
					const [count, setCount] = useState(0);

					if (count > 2) {
						return null;
					}

				const laterVar = 'after split';

				useEffect(() => {
					console.log(laterVar);
				}, [laterVar]);

					<div>{laterVar}</div>
				}`,
			'App.tsrx',
		);

		expect(code).toContain("const laterVar = 'after split';");
		expect(code).toContain('useEffect(');
		expect(code).toContain('if (count > 2) {');
		expect(code).toContain('return null;');
		expect(code).not.toContain('let App__StatementBodyHook');
		expect(code).not.toContain('const _tsrx_StatementBodyHook1_count = count;');
		expect(code).not.toContain('const _tsrx_StatementBodyHook1_laterVar = laterVar;');
		expect(code).not.toContain('laterVar: typeof _tsrx_StatementBodyHook1_laterVar');
		expect(code).not.toContain('<App__StatementBodyHook1 laterVar={laterVar} />');
		expect(code).toContain('return <div>{laterVar}</div>;');
		expect(code).not.toContain('App__Continue');
	});

	describe('ref attributes', () => {
		it('passes a single ref={expr} through unchanged with no helper import', () => {
			const { code } = compile(
				`export function App() @{
					function refA(_node) {}
					<div ref={refA}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={refA}');
			expect(code).not.toContain('__mergeRefs');
			expect(code).not.toContain('@tsrx/react/ref');
		});

		it('passes a single TSRX ref={expr} through as ref={expr} with no helper import', () => {
			const { code } = compile(
				`export function App() @{
					function refA(_node) {}
					<div ref={refA}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={refA}');
			expect(code).not.toContain('__mergeRefs');
		});

		it('keeps named ref-like props ordinary while normalizing host spreads', () => {
			const { code } = compile(
				`export function Child(props) @{
					<input {...props} />
				}

				export function App() @{
					let input;
					<Child input_ref={input} />
				}`,
				'App.tsrx',
			);

			expect(code).toContain("from '@tsrx/react/ref'");
			expect(code).toContain('input_ref={input}');
			expect(code).toContain('{...__normalize_spread_props(props)}');
		});

		it('keeps named ref-like props ordinary without host spreads', () => {
			const { code } = compile(
				`export function Child(props) @{
					<span>{'child'}</span>
				}

				export function App() @{
					let input;
					<Child input_ref={input} />
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain("from '@tsrx/react/ref'");
			expect(code).toContain('input_ref={input}');
			expect(code).not.toContain('normalize_spread_props');
		});

		it('normalizes multiple host spreads once while merging one explicit ref', () => {
			const { code } = compile(
				`export function App() @{
					const first = {};
					const second = {};
					function cb(_node) {}
					<input {...first} {...second} ref={cb} />
				}`,
				'App.tsrx',
			);

			expect(code).toContain('let App__spread_props1;');
			expect(code).toContain('let App__spread_props2;');
			expect(code).toContain(
				'{...(App__spread_props1 = __normalize_spread_props_for_ref_attr(first))}',
			);
			expect(code).toContain(
				'{...(App__spread_props2 = __normalize_spread_props_for_ref_attr(second))}',
			);
			expect(code).toContain(
				'ref={__mergeRefs(App__spread_props1?.ref, App__spread_props2?.ref, cb)}',
			);
			expect(code.match(/__normalize_spread_props_for_ref_attr\(/g)).toHaveLength(2);
			expect(code).not.toContain('create_ref_prop');
			expect(code).not.toContain('__normalize_spread_props(first, cb)');
			expect(code).not.toContain('__normalize_spread_props(second, cb)');
		});

		it('binds a host spread beside a ref in place so attributes keep their order', () => {
			const source = `export function App() @{
					let count = 0;
					const next = () => String(++count);
					function cb(_node) {}
					<div data-first={next()} {...{ 'data-second': next() }} ref={cb} />
				}`;
			const { code } = compile(source, 'App.tsrx');

			expect(code).toContain('let App__spread_props1;');
			expect(code).toContain(
				"<div data-first={next()} {...(App__spread_props1 = __normalize_spread_props_for_ref_attr({ 'data-second': next() }))} ref={__mergeRefs(App__spread_props1?.ref, cb)} />",
			);

			// Evaluation order does not affect types, so the type-only print keeps
			// the initialized declaration.
			const { code: type_only } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(type_only).toContain(
				"let App__spread_props1 = __normalize_spread_props_for_ref_attr({ 'data-second': next() });",
			);
			expect(type_only).toContain('{...App__spread_props1}');
		});

		it('evaluates a ref written before a host spread in its authored position', () => {
			const source = `export function App() @{
					function init() {
						return () => {};
					}
					<>
						<div ref={init()} data-first="1" {...bag} />
						<div ref={init()} {...bag} data-first="1" />
					</>
				}`;
			const { code } = compile(source, 'App.tsrx');

			// The merged ref follows the spread whose ref it reads, so it gets plain
			// values, which `merge_element_refs` maps to the same ref on every render.
			expect(code).toContain('merge_element_refs as __mergeRefs');
			expect(code).toContain(
				'<div {...(App__ref1 = init(), null)} data-first="1" {...(App__spread_props2 = __normalize_spread_props_for_ref_attr(bag))} ref={__mergeRefs(App__ref1, App__spread_props2?.ref)} />',
			);
			expect(code.replace(/\s+/g, ' ')).toContain(
				'<div {...( App__ref3 = init(), App__spread_props4 = __normalize_spread_props_for_ref_attr(bag) )} data-first="1" ref={__mergeRefs(App__ref3, App__spread_props4?.ref)} />',
			);

			const { code: type_only } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(type_only).toContain('mergeRefs as __mergeRefs');
			expect(type_only).not.toContain('merge_element_refs');
			expect(type_only).toContain(
				'<div data-first="1" {...App__spread_props1} ref={__mergeRefs(init(), App__spread_props1?.ref)} />',
			);
		});

		it('names the bound own ref apart from an authored binding of that name', () => {
			const { code } = compile(
				`export function App(props: any) @{
					const App__ref1 = 'mine';
					<input ref={props.r} {...props.rest} title={App__ref1} />
				}`,
				'App.tsrx',
			);

			expect(code).toContain("const App__ref1 = 'mine';");
			expect(code).not.toContain('let App__ref1;');
			expect(code).toContain('let App__ref2;');
			expect(code).toContain('title={App__ref1}');
			expect(code).toContain('ref={__mergeRefs(App__ref2, App__spread_props3?.ref)}');
		});

		it('imports the spread normalizers that return their copy and share merged refs', () => {
			const { code } = compile(
				`export function App() @{
					<>
						<input {...props.first} />
						<input {...props.second} ref={props.cb} />
					</>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('copy_spread_props_sharing_refs as __normalize_spread_props');
			expect(code).toContain(
				'copy_spread_props_for_ref_attr_sharing_refs as __normalize_spread_props_for_ref_attr',
			);
			expect(code).toContain('{...__normalize_spread_props(props.first)}');
		});

		it('rejects multiple ref={expr} attributes on the same element', () => {
			expect(() =>
				compile(
					`export function App() @{
						function refA(_node) {}
						function refB(_node) {}
						<div ref={refA} ref={refB}>{'hi'}</div>
					}`,
					'App.tsrx',
				),
			).toThrow(/multiple `ref=\{\.\.\.\}` attributes/);
		});

		it('preserves explicit mergeRefs calls', () => {
			const { code } = compile(
				`import { mergeRefs } from '@tsrx/react/ref';

				export function App() @{
					function refA(_node) {}
					function refB(_node) {}
					function refC(_node) {}
					<div ref={mergeRefs(refA, refB, refC)}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={mergeRefs(refA, refB, refC)}');
			expect(code).not.toContain('__mergeRefs');
		});

		it('rejects repeated ref={expr} attributes after the keyword removal', () => {
			expect(() =>
				compile(
					`export function App() @{
					function refA(_node) {}
					function refB(_node) {}
					function refC(_node) {}
					<div ref={refA} ref={refB} ref={refC}>{'hi'}</div>
				}`,
					'App.tsrx',
				),
			).toThrow(/multiple `ref=\{\.\.\.\}` attributes/);
		});
	});
});

describe('@tsrx/react a reported jump in the output', () => {
	it('keeps a nested `break` in an `@switch` case, which the `switch` statement takes', () => {
		const source = `export function App({ s, v }: { s: number; v: string | undefined }) @{
	<div>@switch (s) { @case 1: { if (!v) break; <b>{v.length}</b> } @default: { <i /> } }</div>
}`;
		const { code, errors } = compile(source, 'App.tsrx', { collect: true });
		expect(errors.map((error) => error.code)).toEqual([
			TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT.code,
		]);
		// The code after it narrows `v` as it did.
		expect(code).toContain('if (!v) break;');
	});

	it('gives a jump after a `@ts-expect-error` comment a loop in the build, which leaves the comment out', () => {
		const source =
			'function f() {\n\t// @ts-expect-error\n\tcontinue;\n}\nexport const after = 1;\n';
		const { code, errors } = compile(source, 'App.tsrx', { collect: true });
		expect(errors.map((error) => error.code)).toEqual([TS_ERRORS.JUMP_ACROSS_FUNCTION.code]);
		expect(code).toContain('do continue; while (false);');
	});

	it('leaves a jump whose error a comment suppresses as it is, also beside another error', () => {
		const source = `export function App({ x }: { x: boolean }) {
	for (;;) {
		return <div>@if (x) {
			// @tsrx-ignore
			break;
			<b />
		}</div>;
	}
}
`;
		for (const [file, codes] of /** @type {Array<[string, string[]]>} */ ([
			[source, []],
			[`${source}export function g() {\n\tcontinue;\n}\n`, [TS_ERRORS.JUMP_ACROSS_FUNCTION.code]],
		])) {
			const { code, errors } = compile(file, 'App.tsrx', { collect: true });
			expect(errors.map((error) => error.code)).toEqual(codes);
			expect(code).toMatch(/^\s*break;$/m);
		}
	});
});
