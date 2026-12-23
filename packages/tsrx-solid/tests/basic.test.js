import { TSRX_ERRORS } from '@tsrx/core';
import { describe, expect, it } from 'vitest';
import {
	runSharedAnonymousComponentTests,
	runSharedClassFunctionComponentTests,
	runSharedArrayRefTests,
	runSharedCodeBlockChildrenTests,
	runSharedCompileDiagnosticsTests,
	runSharedCompileTests,
	runSharedComponentParamsTests,
	runSharedHookBodyTests,
	runSharedTsxExpressionTsrxTests,
} from '@tsrx/core/test-harness/compile';
import { runSharedComponentDeclarationTests } from '@tsrx/core/test-harness/component-declarations';
import { runSharedSourceMappingTests } from '@tsrx/core/test-harness/source-mappings';
import { compile, compile_to_volar_mappings } from '../src/index.js';
import { for_items, for_keyed_rows } from '../src/iterable.js';

const SOLID_COMPONENT_AWAIT = expect.objectContaining(
	TSRX_ERRORS.TARGET_COMPONENT_AWAIT_UNSUPPORTED('Solid'),
);

runSharedComponentDeclarationTests({
	compile,
	compile_to_volar_mappings,
	name: 'solid',
	// A component runs once, so each read is of `props`.
	written: {
		'plain and optional parameters':
			'function A(props: { title: string; count?: number }) { return <b title={props.title}>{props.count}</b>; }',
		'a default':
			"function A(props: { size?: string }) { const size = () => props.size === undefined ? 'm' : props.size; return <b title={size()} />; }",
		'a default that is not a literal':
			"import { createMemo as __createMemo } from 'solid-js'; function A(props: { tags?: string[] }) { const tags = __createMemo(() => props.tags === undefined ? [] : props.tags); return <b>{tags().length}</b>; }",
		'a quoted name':
			"function A(props: { 'aria-label': string }) { return <b title={props['aria-label']} />; }",
		'a reserved name': 'function A(props: { for?: string }) { return <b title={props.for} />; }',
		'a pattern':
			"import { createMemo as __createMemo } from 'solid-js'; function A(props: { user: User }) { const __bindings = __createMemo(() => { const { name, tags: [first] } = props.user; return { name, first }; }); return <b title={__bindings().name}>{__bindings().first}</b>; }",
		'the other props':
			"import { omit as __omit } from 'solid-js'; function A(props: { title: string } & Rest) { const rest = __omit(props, 'title'); return <b {...rest}>{props.title}</b>; }",
		'a pattern for the other props':
			'function A(props: { title: string } & Rest) { return <b id={props.id} lang={props.lang}>{props.title}</b>; }',
		'type parameters':
			'function A<T extends string>(props: { items: T[] }) { return <b>{props.items.length}</b>; }',
		'a template body':
			'function A(props: { title: string }) @{ const text = props.title; <b>{text}</b> }',
		'an export': 'export function A(props: { title: string }) @{ <b>{props.title}</b> }',
		'a default export':
			'export default function A(props: { title: string }) @{ <b>{props.title}</b> }',
		'a nested scope':
			'export function make() { function A(props: { title: string }) @{ <b>{props.title}</b> } return A; }',
		'names an inner scope declares again':
			'function A(props: { title: string }) { const show = (title: string) => title; return <b>{show(props.title)}</b>; }',
	},
});

describe('@tsrx/solid component declarations', () => {
	/** @param {string} source */
	const compiled = (source) => compile(source, 'App.tsrx').code.replace(/\s+/g, ' ');

	it('follows a component that a prop names', () => {
		const code = compiled(
			'component A(Icon: C, icons: Icons) @{ <div><Icon /><icons.Star>x</icons.Star></div> }',
		);
		expect(code).toContain("import { dynamic as __dynamic } from '@solidjs/web'");
		expect(code).toContain('const Dynamic_Icon = __dynamic(() => props.Icon);');
		expect(code).toContain('const Dynamic_icons_Star = __dynamic(() => props.icons.Star);');
		expect(code).toContain('<Dynamic_Icon /><Dynamic_icons_Star>x</Dynamic_icons_Star>');
	});

	it('reads the props of the component around a nested one', () => {
		const code = compiled(
			'component A(title: string) @{ const make = () => { component B(size: string) @{ <i>{size}{title}</i> } return B; }; const B = make(); <B size={title} /> }',
		);
		expect(code).toContain('<i>{props.size}{props_1.title}</i>');
		expect(code).toContain('<B size={props_1.title} />');
	});

	it('reads a computed name in the scope of the component', () => {
		expect(
			compiled(
				'component A(key: string, ...{ [key]: value, ...rest }: P) { return [value, rest]; }',
			),
		).toContain(
			"const value = () => props[props.key]; const rest = __createMemo(() => __omit(props, 'key', props.key)); return [value(), rest()];",
		);
	});
});

runSharedSourceMappingTests({
	compile,
	compile_to_volar_mappings,
	name: 'solid',
	rejectsComponentAwait: true,
	rejectsTemplateYield: true,
	rejectsTemplateAwait: true,
});

describe('@tsrx/solid direct runtime imports', () => {
	it('emits the target runtime package import for ref normalization', () => {
		const { code } = compile(
			`function Child(props) @{
				<input {...props} />
			}

			function App() @{
				<Child title="hello" />
			}`,
			'App.tsrx',
			{ runtimeImports: 'direct' },
		);

		expect(code).toContain("from '@tsrx/solid-runtime/ref'");
		expect(code).not.toContain("from '@tsrx/solid/ref'");
	});
});

runSharedTsxExpressionTsrxTests({ compile, name: 'solid', classAttrName: 'class' });
runSharedCompileTests({ compile, name: 'solid', classAttrName: 'class' });
runSharedCompileDiagnosticsTests({ compile_to_volar_mappings, name: 'solid' });
runSharedCodeBlockChildrenTests({ compile, name: 'solid' });
runSharedArrayRefTests({ compile, compile_to_volar_mappings, name: 'solid', merge: null });
runSharedClassFunctionComponentTests({ compile, compile_to_volar_mappings, name: 'solid' });
runSharedComponentParamsTests({ compile, compile_to_volar_mappings, name: 'solid' });
runSharedHookBodyTests({ compile, compile_to_volar_mappings, name: 'solid' });
runSharedAnonymousComponentTests({ compile, name: 'solid' });

describe('@tsrx/solid basic', () => {
	describe('component → function', () => {
		it('wraps multiple top-level JSX children in a fragment', () => {
			const { code } = compile(
				`function App() @{
					<>
						<h1>{'a'}</h1>
						<h2>{'b'}</h2>
					</>
				}`,
				'App.tsrx',
			);
			expect(code).toContain("return <><h1>{'a'}</h1><h2>{'b'}</h2></>;");
			expect(code).not.toContain('__static');
		});

		it('rejects await in component body', () => {
			expect(() =>
				compile(
					`async function App() @{
							const data = await fetchData();
							<div>{data}</div>
						}`,
					'App.tsrx',
				),
			).toThrow(SOLID_COMPONENT_AWAIT);
		});

		// `is_template_for_of_node` gates the hook-bearing for-of hoist; a
		// `for … in` directive shares the `JSXForExpression` type and must not
		// be lowered through it.
		it('rejects a hook-bearing @for...in instead of lowering it as for...of', () => {
			expect(() =>
				compile(
					`export function App({ obj }: { obj: Record<string, string> }) @{
							@for (const key in obj) {
								const value = createMemo(() => obj[key]);
								<div>{value()}</div>
							}
						}`,
					'App.tsrx',
				),
			).toThrow(/`@for` currently supports `for\.\.\.of` loops/);
		});

		it('still rejects await with a top-level use server directive', () => {
			expect(() =>
				compile(
					`'use server';

						async function App() @{
							const data = await fetchData();
							<div>{data}</div>
						}`,
					'App.tsrx',
				),
			).toThrow(SOLID_COMPONENT_AWAIT);
		});

		it('rejects for await...of in component body', () => {
			expect(() =>
				compile(
					`async function App({ items }: { items: AsyncIterable<string> }) @{
							@for await (const item of items) {
								<div>{item}</div>
							}
					}`,
					'App.tsrx',
				),
			).toThrow(SOLID_COMPONENT_AWAIT);
		});

		it('reports for await...of errors at the await keyword', () => {
			const source = `async function App({ items }: { items: AsyncIterable<string> }) @{
					@for await (const item of items) {
						<div>{item}</div>
					}
			}`;

			try {
				compile(source, 'App.tsrx');
				expect.unreachable('Expected compile() to throw for top-level for await...of');
			} catch (error) {
				const compile_error = /** @type {Error & { pos?: number, end?: number }} */ (error);
				const await_start = source.indexOf('await');

				expect(compile_error.pos).toBe(await_start);
				expect(compile_error.end).toBe(await_start + 'await'.length);
			}
		});

		it('allows await in nested async functions inside component body', () => {
			expect(() =>
				compile(
					`function App() @{
						const load = async () => await fetchData();
						<button onClick={load}>{'Load'}</button>
					}`,
					'App.tsrx',
				),
			).not.toThrow();
		});
	});

	describe('attributes', () => {
		it('keeps class attribute as class (not className)', () => {
			const { code } = compile(`function App() @{ <div class="foo">{'x'}</div> }`, 'App.tsrx');
			expect(code).toContain('class="foo"');
			expect(code).not.toContain('className');
		});

		it('ref={expr} on a DOM element compiles to ref={expr}', () => {
			const { code } = compile(
				`function App() @{
					let el;
					<input ref={el} />
				}`,
				'App.tsrx',
			);
			// Pass the argument through unchanged; Solid's JSX transform assigns
			// mutable-variable identifiers and invokes function values.
			expect(code).toMatch(/ref=\{el\}/);
			expect(code).not.toContain('__ref_el');
		});

		it('ref={fn} on a DOM element passes the function through', () => {
			const { code } = compile(
				`function App() @{
					function divRef(node: HTMLDivElement) {}
					<div ref={divRef} />
				}`,
				'App.tsrx',
			);
			expect(code).toMatch(/ref=\{divRef\}/);
		});

		it('ref={expr} on a composite component compiles to ref={expr}', () => {
			const { code } = compile(
				`function Child(props) @{
					<input {...props} />
				}

				function App() @{
					function childRef(node: HTMLInputElement) {}
					<Child ref={childRef} />
				}`,
				'App.tsrx',
			);
			// Solid passes `ref` as a regular prop; when the child spreads
			// `{...props}` onto a DOM element, Solid's spread runtime invokes
			// `props.ref` with the node automatically.
			expect(code).toMatch(/<Child ref=\{childRef\}/);
		});

		it('array ref={...} on the same DOM element stays a ref array', () => {
			const { code } = compile(
				`function App() @{
					function a(node: HTMLInputElement) {}
					function b(node: HTMLInputElement) {}
					<input ref={[a, b]} />
				}`,
				'App.tsrx',
			);
			// Solid's ref runtime iterates array refs via applyRef, so every
			// entry fires with the same element.
			expect(code).toMatch(/ref=\{\[a,\s*b\]\}/);
		});

		it('array ref={...} on a composite component stays a ref array', () => {
			const { code } = compile(
				`function App() @{
					function a(node: HTMLInputElement) {}
					function b(node: HTMLInputElement) {}
					function c(node: HTMLInputElement) {}
					<Child ref={[a, b, c]} />
				}`,
				'App.tsrx',
			);
			expect(code).toMatch(/<Child ref=\{\[a,\s*b,\s*c\]\}/);
		});
	});

	describe('control flow', () => {
		it('simple if → <Show when>', () => {
			const { code } = compile(
				`function App({ n }: { n: number }) @{
						@if (n > 0) {
						<div>{'positive'}</div>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Show when={n > 0}>');
			expect(code).toContain("import { Show as __Show } from 'solid-js'");
		});

		it('if/else → <Show when fallback>', () => {
			const { code } = compile(
				`function App({ n }: { n: number }) @{
						@if (n > 0) {
						<div>{'pos'}</div>
					} @else {
						<div>{'neg'}</div>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Show when={n > 0} fallback=');
		});

		it('if/else-if/else → <Switch>/<Match>', () => {
			const { code } = compile(
				`function App({ n }: { n: number }) @{
						@if (n > 10) {
						<span>{'big'}</span>
					} @else if (n > 5) {
						<span>{'mid'}</span>
					} @else {
						<span>{'small'}</span>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Switch fallback=');
			expect(code).toContain('<__Match when={n > 10}>');
			expect(code).toContain('<__Match when={n > 5}>');
			expect(code).toContain("import { Switch as __Switch, Match as __Match } from 'solid-js'");
		});

		it('for-of with index and no key → <For keyed={false}>', () => {
			const { code } = compile(
				`function App({ items }: { items: number[] }) @{
						@for (const item of items; index i) {
						<li>{i + item()}</li>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__For each={__for_items(items)}');
			expect(code).toContain('keyed={false}');
			expect(code).toMatch(/\(item, i\) =>/);
			expect(code).toContain('<li>{i + item()}</li>');
			expect(code).toContain("import { For as __For } from 'solid-js'");
		});

		it('for-of without index or key → default <For>', () => {
			const { code } = compile(
				`function App({ items }: { items: number[] }) @{
						@for (const item of items) {
						<li>{item}</li>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__For each={__for_items(items)}>');
			expect(code).not.toContain('keyed=');
			expect(code).toContain('(item) => <li>{item}</li>');
			expect(code).toContain("import { For as __For } from 'solid-js'");
		});

		it('for-of with `key` clause → <For keyed={...}>', () => {
			const { code } = compile(
				`function App({ items }: { items: { id: string; name: string }[] }) @{
						@for (const item of items; key item.id) {
						<li>{item.name}</li>
					}
				}`,
				'App.tsrx',
			);
			// `key item.id` lifts to `keyed={(item) => item.id}` — Solid 2.0's
			// <For keyed> switches reconciliation from reference identity to
			// the derived key.
			expect(code).toContain('<__For each={__for_items(items)}');
			expect(code).toMatch(/keyed=\{\(item\) =>\s*item\.id\}/);
		});

		it('for-of over any iterable imports the array helper (#1070)', () => {
			const source = `function App({ tags }: { tags: Set<string> }) @{
				@for (const tag of tags) {
					<li>{tag}</li>
				}
			}`;

			const { code } = compile(source, 'App.tsrx');
			expect(code).toContain("import { for_items as __for_items } from '@tsrx/solid/iterable';");
			expect(code).toContain('<__For each={__for_items(tags)}>');

			const direct = compile(source, 'App.tsrx', { runtimeImports: 'direct' }).code;
			expect(direct).toContain(
				"import { for_items as __for_items } from '@tsrx/solid-runtime/iterable';",
			);
		});

		it('for-of keyed by its declared index computes keys with the index (#933)', () => {
			const { code } = compile(
				`function App({ items }: { items: string[] }) @{
					@for (const item of items; index i; key i) {
						<li>{item()}</li>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain(
				"import { for_keyed_rows as __for_keyed_rows } from '@tsrx/solid/iterable';",
			);
			expect(code).toContain('each={__for_keyed_rows(items, (item, i) => i)}');
			expect(code).toContain('keyed={(_$_row) => _$_row.key}');
			expect(code).toMatch(/\(_\$_row, i\) => \{\s*const item = \(\) => _\$_row\(\)\.item;/);
		});

		it('leaves names a nested function or enum declares again in a destructured keyed loop', () => {
			const { code } = compile(
				`function App({ items }: { items: { id: number }[] }) @{
					@for (const { id } of items; key id) {
						<li onClick={() => {
							var id = 1;
							enum Kind { A = id }
							return [id, Kind.A];
						}} title={() => {
							function id() {}
							return id;
						}}>{id}</li>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('var id = 1;');
			expect(code).toContain('A = id');
			expect(code).toContain('return [id, Kind.A];');
			expect(code).toContain('function id() {}');
			expect(code).toMatch(/\{_\$_bindings_\d+\(\)\.id\}<\/li>/);
		});

		it("leaves a class expression's own name inside it in a destructured keyed loop", () => {
			const { code } = compile(
				`function App({ items }: { items: { Item: string }[] }) @{
					@for (const { Item } of items; index i) {
						const Made = class Item {
							static label() {
								return Item.name;
							}
						};
						<li title={Item}>{Made.label()}</li>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('return Item.name;');
			expect(code).toMatch(/title=\{_\$_bindings_\d+\(\)\.Item\}/);
		});

		it('leaves names the loop body declares again in a destructured keyed loop', () => {
			const { code } = compile(
				`function App({ items, other }: { items: { id: number; name: string }[]; other: { name: string } }) @{
					@for (const { id, name } of items; key id) {
						const { name } = other;
						const label = (() => {
							switch (id) {
								case 1:
									const id = 'one';
									return id;
								default:
									return 'other';
							}
						})();
						<li title={name}>{label}</li>
					}
				}`,
				'App.tsrx',
			);

			// A for…of body may declare a loop binding's name again; its own
			// declaration then wins in the whole body, as in JavaScript.
			expect(code).toContain('const { name } = other;');
			expect(code).toContain('title={name}');
			// Unbraced cases share the switch's block; the discriminant is outside it.
			expect(code).toMatch(/switch \(_\$_bindings_\d+\(\)\.id\)/);
			expect(code).toContain("const id = 'one';");
			expect(code).toContain('return id;');
			expect(code).toMatch(/keyed=\{\(\{ id, name \}\) => id\}/);
		});

		it('keeps the authored names in the type view of a destructured keyed loop', () => {
			const { code, errors } = compile_to_volar_mappings(
				`function App({ items }: { items: { id: number; Icon: () => any }[] }) @{
					@for (const { id, Icon } of items; key id) {
						<li title={String(id satisfies typeof id)}><Icon /></li>
					}
				}`,
				'App.tsrx',
				{ loose: true },
			);

			expect(errors).toEqual([]);
			expect(code).toContain('const { id, Icon } = _$_item();');
			expect(code).toContain('id satisfies typeof id');
			expect(code).toContain('<Icon />');
			expect(code).not.toContain('_$_bindings');
		});

		it('for-of keyed without its index keeps the item key', () => {
			const { code } = compile(
				`function App({ items }: { items: { i: string }[] }) @{
					@for (const item of items; index i; key item.i) {
						<li>{item().i}</li>
					}
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain('__for_keyed_rows');
			expect(code).toMatch(/keyed=\{\(item\) =>\s*item\.i\}/);
		});

		it('try/catch → <Errored fallback> binding the thrown value', () => {
			const { code } = compile(
				`function App() @{
						@try {
						<div>{'content'}</div>
					} @catch (err, reset) {
						<div>{err.message}</div>
					}
				}`,
				'App.tsrx',
			);
			// `<Errored>` passes an accessor; `err` is the value it returns.
			expect(code).toContain('<__Errored fallback={(_tsrx_error, reset) => {');
			expect(code).toContain('let err = _tsrx_error();');
			expect(code).toContain('<div>{err.message}</div>');
			expect(code).toContain("import { Errored as __Errored } from 'solid-js'");
		});

		it('try/pending/catch → <Errored><Loading>...', () => {
			const { code } = compile(
				`function App() @{
						@try {
						<div>{'ready'}</div>
					} @pending {
						<div>{'loading'}</div>
					} @catch (err) {
						<div>{'error'}</div>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Errored');
			expect(code).toContain('<__Loading fallback=');
			expect(code).toMatch(
				/import \{[^}]*Errored as __Errored[^}]*Loading as __Loading[^}]*\} from 'solid-js'/,
			);
		});

		it('static @if condition → plain conditional instead of <Show>', () => {
			const { code } = compile(
				`function App() @{
					<div>
						@if (true) { <Child /> } @else { <Fallback /> }
						@if (import.meta.env.DEV) { <p>{'dev'}</p> }
						@if (!import.meta.env.PROD) { <p>{'a'}</p> } @else { <p>{'b'}</p> }
					</div>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('{true ? <Child /> : <Fallback />}');
			expect(code).toContain("{import.meta.env.DEV ? <p>{'dev'}</p> : null}");
			expect(code).toContain("{!import.meta.env.PROD ? <p>{'a'}</p> : <p>{'b'}</p>}");
			expect(code).not.toContain('Show');
		});

		it('static @if condition with setup statements or else-if keeps <Show>/<Switch>', () => {
			const { code } = compile(
				`function App(props) @{
					<div>
						@if (import.meta.env.DEV) {
							const label = 'dev';
							<p>{label}</p>
						}
						@if (true) { <a /> } @else if (props.b) { <b /> } @else { <i /> }
						@if (import.meta.url) { <u /> }
					</div>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Show when={import.meta.env.DEV}>');
			expect(code).toContain('<__Match when={true}>');
			expect(code).toContain('<__Show when={import.meta.url}>');
		});

		it('lowers the body of a static @if that keeps <Show> once', () => {
			/**
			 * @param {string} test
			 * @param {string} refs
			 */
			const source = (test, refs) => `export function App(props: any) @{
				<div>
					@if (${test}) {
						const x = 1;
						<p ${refs} {...props.a} {...props.b}>{x}</p>
					}
				</div>
			}`;
			const { code } = compile(source('true', 'ref={props.r}'), 'App.tsrx');
			expect(code).toContain('<__Show when={true}>');
			// A second lowering would have taken the first spread temporary.
			expect(code).toContain(
				'let App__spread_props1 = __spread_ref_bags(() => props.a, () => props.b);',
			);
			expect(code).not.toContain('App__spread_props2');

			// The body's diagnostics are reported once, as for a dynamic condition.
			/** @param {string} test */
			const codes = (test) =>
				compile(source(test, 'ref={props.r} ref={props.s}'), 'App.tsrx', {
					collect: true,
				}).errors.map((error) => error.code);
			expect(codes('true')).toEqual(codes('props.on'));
		});

		it('switch statement → <Switch>/<Match> using ===', () => {
			const { code } = compile(
				`function App({ kind }: { kind: string }) @{
						@switch (kind) {
						@case 'a': { <span>{'A'}</span> }
						@case 'b': { <span>{'B'}</span> }
						@default: { <span>{'?'}</span> }
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('<__Switch fallback=');
			expect(code).toMatch(/<__Match when=\{kind === 'a'\}>/);
			expect(code).toMatch(/<__Match when=\{kind === 'b'\}>/);
		});

		it('switch reads a discriminant with a side effect once through a memo', () => {
			const source = `function App() @{
				@switch (queue.shift()) {
					@case 'loading': { <p>{'Loading'}</p> }
					@case 'ready': { <p>{'Ready'}</p> }
				}
			}`;
			const { code } = compile(source, 'App.tsrx');
			// The printer wraps this import over several lines.
			expect(code).toMatch(
				/import \{\s*Switch as __Switch,\s*Match as __Match,\s*createMemo as _\$_createMemo\s*\} from 'solid-js';/,
			);
			// Boxed, so a thenable discriminant is compared rather than awaited.
			expect(code).toContain('const _$_switch_value = _$_createMemo(() => [queue.shift()]);');
			expect(code).toContain("<__Match when={_$_switch_value()[0] === 'loading'}>");
			expect(code).toContain("<__Match when={_$_switch_value()[0] === 'ready'}>");
			expect(code.match(/queue\.shift\(\)/g)).toHaveLength(1);

			const type_only = compile_to_volar_mappings(source, 'App.tsrx').code;
			// The editor output puts each copy in parentheses, so each comparison
			// starts on a token that maps to its case's test.
			expect(type_only).toContain("<__Match when={(queue.shift()) === 'loading'}>");
			expect(type_only).not.toContain('createMemo');
		});

		it('switch memo names cannot collide with authored names', () => {
			const { code } = compile(
				`import { createMemo } from 'solid-js';
				function App(__switch_value, __createMemo) @{
					@switch (__switch_value.read()) {
						@case 1: { <p>{createMemo(() => __createMemo)()}</p> }
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain(
				'const _$_switch_value = _$_createMemo(() => [__switch_value.read()]);',
			);
		});

		it("lowers an element's @{ } child inside a control-flow body to its output", () => {
			const { code } = compile(
				`function App(props: { on: boolean }) @{
					<div>
						@if (props.on) {
							<p>@{
								const v = 1;
								<b>{v}</b>
							}</p>
						}
					</div>
				}`,
				'App.tsrx',
			);
			expect(code).toMatch(
				/<p>\{\(\(\) => \{\s*const v = 1;\s*return <b>\{v\}<\/b>;\s*\}\)\(\)\}<\/p>/,
			);
			expect(code).not.toContain('return null');
		});

		it('lowers a @{ } block that is a whole control-flow body to its output', () => {
			const { code } = compile(
				`function App(props: { on: boolean }) @{
					<div>
						@if (props.on) {
							@{
								const v = 1;
								<b>{v}</b>
							}
						}
					</div>
				}`,
				'App.tsrx',
			);
			// The block's setup becomes the branch's function child, which `<Show>`
			// runs untracked, like a body without the `@{ }`.
			expect(code).toMatch(
				/<__Show when=\{props\.on\}>\{\(_\) => \{\s*const v = 1;\s*return <b>\{v\}<\/b>;\s*\}\}<\/__Show>/,
			);
			expect(code).not.toContain('return null');
		});

		it('lowers a @{ } block that is a whole @case or @default body to its output', () => {
			const { code } = compile(
				`function App(kind: string) @{
					<div>
						@switch (kind) {
							@case 'a': {
								@{
									const v = 1;
									<b>{v}</b>
								}
							}
							@default: {
								@{
									const w = 2;
									<i>{w}</i>
								}
							}
						}
					</div>
				}`,
				'App.tsrx',
			);
			expect(code).toMatch(
				/<__Match when=\{kind === 'a'\}>\{\(_\) => \{\s*const v = 1;\s*return <b>\{v\}<\/b>;\s*\}\}<\/__Match>/,
			);
			expect(code).toMatch(
				/fallback=\{_\$_untrack\(\(\) => \{\s*const w = 2;\s*return <i>\{w\}<\/i>;\s*\}\)\}/,
			);
			expect(code).not.toContain('return null');
		});

		it('runs the setup of a fallback body untracked', () => {
			const { code } = compile(
				`function App(props: { show: boolean; mode: string; items: string[] }) @{
					<div>
						@if (props.show) {
							<b />
						} @else {
							const a = 1;
							<i>{a}</i>
						}
						@switch (props.mode) {
							@case 'a': {
								<b />
							}
							@default: {
								const b = 2;
								<i>{b}</i>
							}
						}
						@for (const item of props.items) {
							<b>{item}</b>
						} @empty {
							const c = 3;
							<i>{c}</i>
						}
						@try {
							<b />
						} @pending {
							const d = 4;
							<i>{d}</i>
						}
					</div>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('untrack as _$_untrack');
			for (const [name, value] of [
				['a', 1],
				['b', 2],
				['c', 3],
				['d', 4],
			]) {
				expect(code).toMatch(
					new RegExp(
						`fallback=\\{_\\$_untrack\\(\\(\\) => \\{\\s*const ${name} = ${value};\\s*return <i>\\{${name}\\}</i>;\\s*\\}\\)\\}`,
					),
				);
			}
		});

		it('runs the setup of a @try or @catch body untracked', () => {
			const { code } = compile(
				`function App() @{
					@try {
						const e = 5;
						<i>{e}</i>
					} @catch (err, reset) {
						const f = 6;
						<i>{f}</i>
					}
				}`,
				'App.tsrx',
			);
			expect(code).toContain('untrack as _$_untrack');
			// The fallback binds the thrown value (`err`) before the untracked body.
			expect(code).toMatch(
				/fallback=\{\(_tsrx_error, reset\) => \{\s*let err = _tsrx_error\(\);\s*return _\$_untrack\(\(\) => \{\s*const f = 6;\s*return <i>\{f\}<\/i>;\s*\}\);\s*\}\}/,
			);
			expect(code).toMatch(
				/>\{_\$_untrack\(\(\) => \{\s*const e = 5;\s*return <i>\{e\}<\/i>;\s*\}\)\}<\/__Errored>/,
			);
		});

		it('element children mixing JSX and statements wrap in an IIFE', () => {
			// Regression: plain statements (VariableDeclaration, ExpressionStatement,
			// DebuggerStatement) interleaved with JSX children must execute as JS
			// rather than print as literal text. The transform wraps the whole
			// child list in an IIFE so the statements run and their locals stay
			// scoped to the block — matching the React target's behaviour.
			const { code } = compile(
				`function FeatureCard({ items }: { items: string[] }) @{
					<ul>@{
						const [state, setState] = createSignal();
						<>
							@for (const item of items; index i) {
								<li>{item}</li>
							}
							<div>@{
								console.log('logged');
								debugger;
							}</div>
						</>
					}
					</ul>
				}`,
				'FeatureCard.tsrx',
			);
			// Outer <ul> wraps mixed statement + JSX children in an IIFE.
			expect(code).toMatch(/<ul>\{\(\(\) =>\s*\{/);
			expect(code).toContain('createSignal()');
			// Inner <div> with only statements also wraps in an IIFE so they run
			// as JS rather than render as children.
			expect(code).toMatch(/<div>\{\(\(\) =>\s*\{/);
			expect(code).toContain("console.log('logged')");
			expect(code).toContain('debugger');
			// Statements must not leak into the output as literal JSX text.
			expect(code).not.toMatch(/<ul>const \[state/);
			expect(code).not.toMatch(/<div>console\.log/);
		});

		it('statement-only element children return null from their IIFE', () => {
			const { code } = compile(
				`function Child() @{
					<div>@{
						const x = 1;
						console.log(x);
					}</div>
				}`,
				'Child.tsrx',
			);

			expect(code).toContain('return <div>{(() => {');
			expect(code).toContain('const x = 1;');
			expect(code).toContain('console.log(x);');
			expect(code).toContain('return null;');
		});

		it('component-body guard returns lower to reactive <Show> after setup', () => {
			const { code } = compile(
				`import { createSignal } from 'solid-js';
					function App({ cond }: { cond: boolean }) @{
					const [doubled, setDoubled] = createSignal(0);
					@if (!cond) {
						<div>{doubled()}</div>
					}
				}`,
				'App.tsrx',
			);
			const signal_idx = code.indexOf('createSignal(0)');
			const show_idx = code.indexOf('<__Show when={!cond}');
			expect(signal_idx).toBeGreaterThan(-1);
			expect(show_idx).toBeGreaterThan(-1);
			expect(signal_idx).toBeLessThan(show_idx);
			expect(code).toContain("import { Show as __Show } from 'solid-js'");
			expect(code).not.toContain('if (cond)');
		});

		it('component-body guard without a render tail stays conditional', () => {
			const { code } = compile(
				`function App(
					{ cond, items, setup }: { cond: boolean; items: string[]; setup: () => void }
				) @{
					setup();
					<>
						@for (const item of items) {
							<span>{item}</span>
						}
						@if (cond) {
							<> </>
						}
					</>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__For each={__for_items(items)}');
			expect(code).not.toContain('keyed=');
			expect(code).toContain('<__Show when={cond}');
			expect(code).toContain('setup();');
			expect(code).not.toContain('if (cond)');
		});

		it('component-body plain if return stays ordinary JS (no reactive <Show>)', () => {
			// A plain JS `if` guard is not a `@if` directive, so it must compile to
			// ordinary control flow returning JSX — identical to the same guard in a
			// regular `function C() { … }` body. Only `@`-directives lower to <Show>.
			const { code } = compile(
				`function StatusBadge(props) @{
					if (props.disabled) {
						return <span>disabled</span>
					}

					<span>enabled</span>
				}`,
				'StatusBadge.tsrx',
			);

			expect(code).toContain('if (props.disabled)');
			expect(code).toContain('return <span>disabled</span>;');
			expect(code).toContain('return <span>enabled</span>;');
			expect(code).not.toContain('<__Show');
			expect(code).not.toContain("import { Show as __Show } from 'solid-js'");
		});

		it('preserves ordinary control flow for plain functions returning templates', () => {
			const { code } = compile(
				`function Dashboard({ user }: { user: string | null }) {
					if (!user) {
						return <p>No user found</p>;
					}

					return <>
						<h1>Welcome,{user}</h1>
						<p>Here is your dashboard.</p>
					</>;
				}`,
				'App.tsrx',
			);

			expect(code).toContain('if (!user)');
			expect(code).toContain('return <p>No user found</p>;');
			expect(code).toContain('return <><h1>Welcome,{user}</h1><p>Here is your dashboard.</p></>;');
			expect(code).not.toContain('<__Show');
			expect(code).not.toContain("import { Show as __Show } from 'solid-js'");
		});

		it('component-body guard preserves switch trailing render fallback', () => {
			const { code } = compile(
				`function App({ hidden, kind }: { hidden: boolean; kind: string }) @{
					@if (!hidden) {
						@switch (kind) {
							@case 'skip': {
								<span>{'rest'}</span>
							}
							@case 'done': {
								<p>{'done'}</p>
							}
							@default: {
								<span>{'rest'}</span>
							}
						}
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Show when={!hidden}>');
			expect(code).toContain("<__Match when={kind === 'skip'}><span>{'rest'}</span></__Match>");
			expect(code).toContain("<__Match when={kind === 'done'}><p>{'done'}</p></__Match>");
			expect(code).toContain("fallback={<span>{'rest'}</span>}");
			expect(code).not.toContain('StatementBodyHook');
			expect(code).not.toContain("<__Match when={kind === 'skip'}>{null}</__Match>");
		});

		it('component-body if/else returns lower to reactive <Show>', () => {
			const { code } = compile(
				`function App({ cond }: { cond: boolean }) @{
					@if (cond) {
						<div>{'yes'}</div>
					} @else {
						<span>{'no'}</span>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Show when={cond} fallback=');
			expect(code).toContain("{'yes'}");
			expect(code).toContain("{'no'}");
			expect(code).not.toContain('if (cond)');
		});

		it('component-body switch returns lower to reactive <Switch>/<Match>', () => {
			const { code } = compile(
				`function App({ kind }: { kind: string }) @{
					@switch (kind) {
						@case 'a': {
							<div>{'A'}</div>
						}
						@default: {
							<span>{'?'}</span>
						}
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Switch fallback=');
			expect(code).toContain("<__Match when={kind === 'a'}>");
			expect(code).not.toContain('switch (kind)');
		});

		it('component-body switch cases are isolated without trailing fallthrough', () => {
			const { code } = compile(
				`function App({ kind }: { kind: string }) @{
					@switch (kind) {
						@case 'skip': {
							<em>{'rest'}</em>
						}
						@case 'a': {
							<span>{'A'}</span>
						}
						@default: {
							<em>{'rest'}</em>
						}
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain("<__Match when={kind === 'skip'}><em>{'rest'}</em></__Match>");
			expect(code).toContain("<__Match when={kind === 'a'}><span>{'A'}</span></__Match>");
			expect(code).toContain("fallback={<em>{'rest'}</em>}");
			expect(code).not.toContain('StatementBodyHook');
			expect(code).not.toContain("<__Match when={kind === 'skip'}>{null}</__Match>");
		});

		it('component-body switch with final return lowers non-returning cases', () => {
			const { code } = compile(
				`function App({ kind }: { kind: string }) @{
					@switch (kind) {
						@case 'a': {
							<span>{'A'}</span>
						}
						@default: {
							<em>{'rest'}</em>
						}
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Switch fallback=');
			expect(code).toContain("<__Match when={kind === 'a'}>");
			expect(code).toContain("{'A'}");
			expect(code).toContain("{'rest'}");
			expect(code).not.toContain('switch (kind)');
		});

		it('component-body for-of returns lower to reactive <For>', () => {
			const { code } = compile(
				`function App({ items }: { items: string[] }) @{
					@for (const item of items) {
						<div>{item}</div>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__For each={__for_items(items)}>');
			expect(code).not.toContain('keyed=');
			expect(code).toContain('(item) => <div>{item}</div>');
			expect(code).not.toContain('for (const item of items)');
		});

		it('component-body for-of preserves index and key while lowering', () => {
			const { code } = compile(
				`function App({ items }: { items: { id: string; name: string }[] }) @{
					@for (const item of items; index i; key item.id) {
						<div>{i() + item.name}</div>
					}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__For each={__for_items(items)}');
			expect(code).toMatch(/keyed=\{\(item\) =>\s*item\.id\}/);
			expect(code).toContain('(item, i) => <div>{i() + item.name}</div>');
		});

		it('component-body try/pending/catch returns lower to reactive boundaries', () => {
			const { code } = compile(
				`function App() @{
						@try {
							<div>{'ready'}</div>
						} @pending {
							<div>{'loading'}</div>
						} @catch (err) {
							<div>{'error'}</div>
						}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Errored');
			expect(code).toContain('<__Loading fallback=');
			expect(code).toMatch(
				/import \{[^}]*Errored as __Errored[^}]*Loading as __Loading[^}]*\} from 'solid-js'/,
			);
			expect(code).not.toContain('try {');
		});

		it('component-body try lowers when only pending returns render output', () => {
			const { code } = compile(
				`function App(
					{ setup, recover }: { setup: () => void; recover: (err: unknown) => void }
				) @{
						@try {
							setup();
						} @pending {
							<div>{'loading'}</div>
						} @catch (err) {
							recover(err);
						}
				}`,
				'App.tsrx',
			);

			expect(code).toContain('<__Errored');
			expect(code).toContain('<__Loading fallback=');
			expect(code).toContain('setup();');
			expect(code).toContain('recover(err);');
			expect(code).toMatch(
				/import \{[^}]*Errored as __Errored[^}]*Loading as __Loading[^}]*\} from 'solid-js'/,
			);
			expect(code).not.toContain('try {');
		});

		// A statement that throws lowers into Solid's reactive render forms, which
		// have no `finally` (#1202: these used messages outside the error tables).
		it.each([
			['try/catch/finally', ' catch {}'],
			// Without `catch` it has no handler either, but one error is enough.
			['try/finally', ''],
		])('rejects a JavaScript %s that throws with one core try error', (_label, handler) => {
			const source = `export function App(props: { bad: boolean }) @{
				try {
					if (props.bad) throw new Error('bad');
				}${handler} finally {
					console.log('done');
				}
				<p>ok</p>
			}`;
			const TRY_FINALLY = expect.objectContaining({
				...TSRX_ERRORS.TEMPLATE_TRY_FINALLY('Solid'),
				pos: source.indexOf('finally') + 'finally '.length,
			});
			expect(() => compile(source, 'App.tsrx')).toThrow(TRY_FINALLY);
			expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([TRY_FINALLY]);
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([TRY_FINALLY]);
		});

		// The statement still lowers to nothing, so suppressing the `finally` error
		// must leave the missing-handler one, as before (#1228 review).
		it('still reports a throwing try/finally whose finally error is ignored', () => {
			const source = `export function App(props: { bad: boolean }) @{
				try {
					if (props.bad) throw new Error('bad');
				}
				// @tsrx-ignore
				finally {
					console.log('done');
				}
				<p>ok</p>
			}`;
			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining(TSRX_ERRORS.TEMPLATE_TRY_FINALLY('Solid')),
			);
			const TRY_HANDLER = expect.objectContaining({
				...TSRX_ERRORS.TEMPLATE_TRY_HANDLER,
				pos: source.indexOf('try'),
			});
			expect(compile(source, 'App.tsrx', { collect: true }).errors).toEqual([TRY_HANDLER]);
			expect(compile_to_volar_mappings(source, 'App.tsrx').errors).toEqual([TRY_HANDLER]);
		});

		it('rejects return statements inside template @if branches', () => {
			expect(() =>
				compile(
					`export default function A() @{
						let early = true;
						<>
							<>Hello</>
							@if (early) {
								return;
							}
							<>World</>
						</>
					}`,
					'A.tsrx',
				),
			).toThrow(/Return statements are not allowed inside TSRX template @if blocks/);
		});
	});

	describe('static JSX', () => {
		// Solid JSX evaluates to a DOM node, so a module-level `App__static`
		// const would be one node that every use of the component moves (#1236).
		// Solid's compiler already hoists the parsed template and clones it on
		// each evaluation.
		it('leaves static DOM and component invocations in place', () => {
			const { code } = compile(
				`function App() @{
					<>
						<h1>{'a'}</h1>
						<section><Child /></section>
					</>
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain('__static');
			expect(code).toContain("return <><h1>{'a'}</h1><section><Child /></section></>;");
		});
	});

	describe('<> fragments', () => {
		it('<>...</> with multiple children compiles to fragment', () => {
			const { code } = compile(
				`function App() @{
					<>
						<h1>{'a'}</h1>
						<h2>{'b'}</h2>
					</>
				}`,
				'App.tsrx',
			);
			expect(code).toContain("return <><h1>{'a'}</h1><h2>{'b'}</h2></>;");
			expect(code).not.toContain('__static');
		});

		it('rejects namespaced template tags', () => {
			expect(() =>
				compile(
					`function App() @{
						<foo:bar>
							<h1>a</h1>
						</foo:bar>
					}`,
					'App.tsrx',
				),
			).toThrow(/Namespaced elements are not supported/);
		});
	});

	describe('scoped CSS', () => {
		it('emits css and annotates elements with the scope class', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<div class="wrapper">{'hi'}</div>
						<style>
							.wrapper { color: red; }
						</style>
					</>
				}`,
				'App.tsrx',
			);
			expect(css).not.toBe('');
			expect(css).toContain('.wrapper.');
			// hash is applied to element's class attribute
			expect(code).toMatch(/class="wrapper tsrx-[a-z0-9]+"/);
		});

		it('lowers dynamic tag syntax to a scoped Solid dynamic factory binding', () => {
			const { code } = compile(
				`export function App() @{
					const Tag = 'section';
					<{Tag} class="host">{'hello'}</{Tag}>
				}`,
				'App.tsrx',
			);

			expect(code).toContain(`import { dynamic as _tsrx_dynamic } from '@solidjs/web';`);
			expect(code).toContain('const TsrxDynamic_1 = _tsrx_dynamic(() => Tag);');
			expect(code).toContain(`<TsrxDynamic_1 class="host">{'hello'}</TsrxDynamic_1>`);
			expect(code).not.toContain('@tsrx/solid/dynamic');
		});

		it('declares dynamic factory bindings inside the owning control-flow scope', () => {
			const { code } = compile(
				`export function App({ items }) @{
					@for (const item of items) {
						<{item.tag} class="row">{item.label}</{item.tag}>
					}
				}`,
				'App.tsrx',
			);

			const callback_start = code.indexOf('(item) =>');
			const declaration = code.indexOf('const TsrxDynamic_1 = _tsrx_dynamic(() => item.tag);');
			expect(callback_start).toBeGreaterThan(-1);
			expect(declaration).toBeGreaterThan(callback_start);
		});

		it('keeps the Dynamic component shape in type-only output for dynamic tags', () => {
			const { code } = compile_to_volar_mappings(
				`export function App() @{
					const Tag = 'section';
					<{Tag} class="host">{'hello'}</{Tag}>
				}`,
				'App.tsrx',
				{ loose: true },
			);

			expect(code).toContain(`import { Dynamic as TsrxDynamic } from '@tsrx/solid/dynamic';`);
			expect(code).toContain(`<TsrxDynamic is={Tag} class="host"`);
			expect(code).not.toContain('@solidjs/web');
		});

		it('lowers reference-free dynamic tags in type-only output instead of hoisting them raw', () => {
			const { code } = compile_to_volar_mappings(
				`export function App() @{
					<{'div'} class="hello">{'Content'}</{'div'}>
				}`,
				'App.tsrx',
				{ loose: true },
			);

			expect(code).toContain(`<TsrxDynamic is={'div'} class="hello"`);
			expect(code).not.toContain('<{');
		});

		it('supports style expressions for scoped class maps', () => {
			const { code } = compile(
				`export function App() @{
					const styles = <style>
						.root { color: blue; }
					</style>;

					<div class={styles.root}>{'hi'}</div>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('styles.root');
			expect(code).toContain('root');
		});
	});

	// Solid reads a class only from `class`, which also takes an object or a
	// list.
	it('keeps the class a host spread passes beside the scope classes', () => {
		const { code, cssHash } = compile(
			`export function App(props) @{
				<>
					<span {...props} />
					<span class="base" {...props} />
					<span {...props} class="last" />

					<style>
						span {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import { merge_spread_class as __merge_spread_class } from '@tsrx/solid/ref';",
		);
		expect(code).toContain(
			`<span class="${cssHash}" {...__normalize_spread_props(__merge_spread_class(props, "${cssHash}", "class", void 0, "list"))} />`,
		);
		expect(code).toContain(
			`<span class="base ${cssHash}" {...__normalize_spread_props(__merge_spread_class(props, "${cssHash}", "class", void 0, "list"))} />`,
		);
		expect(code).toContain(`<span {...__normalize_spread_props(props)} class="last ${cssHash}" />`);
	});

	it('compiles an authored className on a host element to class', () => {
		const source = `export function App(props) @{
				const Tag = Child;
				<>
					<div className="x" />
					<div className={props.c} />
					<div class="a" className="b" />
					<div class="a" className={props.c} />
					<div class="a" {...props.bag} className={props.d} />
					<div className="a" className="b" />
					<Child className="kept" />
					<ui.Child className="member" />
					<{Tag} className="dynamic" />
				</>
			}`;
		const { code } = compile(source, 'App.tsrx');

		expect(code).toContain('<div class="x" />');
		expect(code).toContain('<div class={props.c} />');
		expect(code).toContain('<div class="a b" />');
		expect(code).toContain('<div class={["a", props.c]} />');
		// With a spread between, `className` stays where it is written, so the
		// last class written still wins over the spread's.
		expect(code).toMatch(
			/<div class="a" \{\.\.\.[^}]+\}(?: ref=\{[^}]+\})? class=\{props\.d\} \/>/,
		);
		// Two `className` attributes stay two attributes.
		expect(code).toContain('<div class="a" class="b" />');
		// A component, member tag or dynamic tag may read `className`.
		expect(code).toContain('<Child className="kept" />');
		expect(code).toContain('<ui.Child className="member" />');
		expect(code).toContain('className="dynamic"');

		// The type-only print renames it too, so it type-checks against `class`,
		// and maps the generated `class` back to the authored `className`.
		const { code: type_only, mappings } = compile_to_volar_mappings(source, 'App.tsrx');
		expect(type_only).toContain('<div class={props.c} />');
		expect(type_only).toContain('<div class={["a", props.c]} />');
		// TypeScript reports two `class` attributes even across a spread.
		expect(type_only).toMatch(/<div class=\{\["a", props\.d\]\} \{\.\.\./);
		expect(type_only).toContain('<Child className="kept" />');
		expect(type_only).toContain('className="dynamic"');
		for (const authored of ['className={props.c}', 'className={props.d}', 'className="x"']) {
			const at = source.indexOf(authored);
			const mapping = mappings.find((entry) => entry.sourceOffsets[0] === at);
			expect(mapping).toMatchObject({ lengths: [9], generatedLengths: [5] });
			const generated = /** @type {NonNullable<typeof mapping>} */ (mapping).generatedOffsets[0];
			expect(type_only.slice(generated, generated + 5)).toBe('class');
			expect(mapping?.data).toMatchObject({ verification: true, semantic: true, navigation: true });
		}
	});

	it('joins a dynamic class with the scope classes as a list', () => {
		const { code, cssHash } = compile(
			`export function App(props) @{
				<>
					<span class={{ active: props.active }} />
					<span class={props.c} />
					<span className={props.c} />

					<style>
						span {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import { join_scope_class as __join_scope_class } from '@tsrx/solid/ref';",
		);
		expect(code).toContain(
			`<span class={__join_scope_class({ active: props.active }, "${cssHash}", "list")} />`,
		);
		// Solid doesn't read `className`, so an authored one compiles to `class`.
		expect(
			code.match(/<span class=\{__join_scope_class\(props\.c, "tsrx-[0-9a-f]+", "list"\)\} \/>/g),
		).toHaveLength(2);
		expect(code).not.toContain('className');
	});

	it('applies scoped css hashes and keeps type selectors for dynamic tags', () => {
		const { code, css, cssHash } = compile(
			`export function App() @{
				const Tag = 'section';
				<>
					<{Tag} class="host">{'hello'}</{Tag}>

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
		expect(code).toContain(`class="host ${cssHash}"`);
		expect(css).toContain(`div.${cssHash}`);
		expect(css).toContain(`.host.${cssHash}`);
	});

	describe('destructuring', () => {
		it('rejects the removed `&{ ... }` lazy destructuring syntax', () => {
			expect(() =>
				compile(
					`export function App(&{ name }: { name: string }) @{
						<div>{name}</div>
					}`,
					'App.tsrx',
				),
			).toThrow();
		});

		it('let [a, b] = createSignal uses regular destructuring', () => {
			const { code } = compile(
				`import { createSignal } from 'solid-js';
				export function App() @{
					let [count, setCount] = createSignal(0);
					<button onClick={() => setCount(count + 1)}>{count}</button>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('let [count, setCount] = createSignal(0)');
		});

		it('statement-level [a, b] = createSignal uses regular destructuring', () => {
			const { code } = compile(
				`import { createSignal } from 'solid-js';
				export function App() @{
					const [count, setCount] = createSignal(0);
					<button onClick={() => setCount(count + 1)}>{count}</button>
				}`,
				'App.tsrx',
			);
			expect(code).toContain('const [count, setCount] = createSignal(0)');
		});
	});

	describe('Volar mappings', () => {
		it('returns a mappings result with non-empty content', () => {
			const result = compile_to_volar_mappings(
				`export function App() @{
					<div>{'hello'}</div>
				}`,
				'App.tsrx',
			);
			expect(result).toBeDefined();
			expect(result.code).toContain('function App');
			expect(Array.isArray(result.mappings)).toBe(true);
		});
	});

	describe('statement-looking JSX text (Solid-specific)', () => {
		it('renders a statement-looking line inside the template as literal text', () => {
			const { code } = compile(
				`function Card({ cond }: { cond: boolean }) @{
					var a = "one"
					<>
						<b>{"hello" + a}</b>
						a = "two"
						<b>{"hello" + a}</b>
						<div>{cond ? "done" : "skip"}</div>
					</>
				}`,
				'Card.tsrx',
			);
			// `a = "two"` is inside the render fragment, so it is template text, not a statement.
			expect(code).toContain('a = "two"');
			expect(code).not.toContain('_tsrx_child_');
		});
	});

	describe('ref attributes', () => {
		it('passes a single ref={expr} through as ref={expr} with no array wrapper', () => {
			const { code } = compile(
				`function App() @{
					function refA(_node) {}
					<div ref={refA}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={refA}');
			expect(code).not.toContain('[refA');
		});

		it('passes a single TSX-style ref={expr} through as ref={expr} with no array wrapper', () => {
			const { code } = compile(
				`function App() @{
					function refA(_node) {}
					<div ref={refA}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={refA}');
			expect(code).not.toContain('[refA');
		});

		it('keeps named ref-like props ordinary while normalizing host spreads', () => {
			const { code } = compile(
				`function Child(props) @{
					<input {...props} />
				}

				function App() @{
					let input;
					<Child input_ref={input} />
				}`,
				'App.tsrx',
			);

			expect(code).toContain("from '@tsrx/solid/ref'");
			expect(code).toContain('input_ref={input}');
			expect(code).toContain('{...__normalize_spread_props(props)}');
		});

		it('keeps named ref-like props ordinary without host spreads', () => {
			const { code } = compile(
				`function Child(props) @{
					<span>{'child'}</span>
				}

				function App() @{
					let input;
					<Child input_ref={input} />
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain("from '@tsrx/solid/ref'");
			expect(code).toContain('input_ref={input}');
			expect(code).not.toContain('normalize_spread_props');
		});

		it('groups several host spreads beside an explicit ref', () => {
			const source = `function App() @{
					const first = {};
					const second = {};
					function cb(_node) {}
					<input {...first} title="t" {...second} ref={cb} />
				}`;
			const { code } = compile(source, 'App.tsrx');

			expect(code).toContain(
				"import { spread_ref_bags as __spread_ref_bags } from '@tsrx/solid/ref';",
			);
			expect(code).toContain(
				'let App__spread_props1 = __spread_ref_bags(() => first, () => second);',
			);
			expect(code).toContain(
				'<input {...App__spread_props1.bag(0)} title="t" {...App__spread_props1.bag(1)} {...App__spread_props1.refs} ref={cb} />',
			);
			expect(code).not.toContain('normalize_spread_props');

			// The type-only print merges the bags' refs into the element's own.
			const { code: type_only } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(type_only).toContain(
				'let App__spread_props1 = __normalize_spread_props_for_ref_attr(first);',
			);
			expect(type_only).toContain(
				'let App__spread_props2 = __normalize_spread_props_for_ref_attr(second);',
			);
			expect(type_only).toContain('ref={[App__spread_props1?.ref, App__spread_props2?.ref, cb]}');
			expect(type_only).not.toContain('spread_ref_bags');
		});

		it.each(['App', 'App$'])(
			'names the spread temporary in a branch of %s apart from an authored binding of that name',
			(component) => {
				// A lone spread keeps its `ref` as written; two spreads beside a `ref`
				// still go through a named `spread_ref_bags` group.
				const { code } = compile(
					`export function ${component}(props: any) @{
						const ${component}__spread_props1 = 'mine';
						<section>
							@if (props.on) {
								<div {...props.rest} {...props.more} ref={props.r} title={${component}__spread_props1} />
							}
						</section>
					}`,
					'App.tsrx',
				);

				expect(code).toContain(
					`let ${component}__spread_props2 = __spread_ref_bags(() => props.rest, () => props.more);`,
				);
				expect(code).toContain(`title={${component}__spread_props1}`);
				expect(code).not.toContain(`let ${component}__spread_props1 `);
			},
		);

		it('keeps the ref as written beside a single host spread', () => {
			const template = `function App() @{
					let input;
					<input ref={input} {...props.rest} />
				}`;
			const expression = `export function App({ enabled, bag, cb }) {
					return enabled ? <input {...bag} ref={cb} /> : null;
				}`;

			for (const compile_fn of [compile, compile_to_volar_mappings]) {
				const template_code = compile_fn(template, 'App.tsrx').code;
				expect(template_code).toContain(
					'<input ref={input} {...__normalize_spread_props(props.rest)} />',
				);
				expect(template_code).not.toContain('spread_props1');

				const expression_code = compile_fn(expression, 'App.tsrx').code;
				expect(expression_code).toContain('<input {...__normalize_spread_props(bag)} ref={cb} />');
				expect(expression_code).not.toContain('spread_props1');
			}
		});

		it('lowers host spreads beside a ref in expression position once', () => {
			const source = `export function App({ enabled, first, second, cb }) {
					return enabled ? <input {...first} {...second} ref={cb} /> : null;
				}`;

			const { code } = compile(source, 'App.tsrx');
			expect(code).toContain(
				'let App__spread_props1 = __spread_ref_bags(() => first, () => second);',
			);
			expect(code).toContain(
				'<input {...App__spread_props1.bag(0)} {...App__spread_props1.bag(1)} {...App__spread_props1.refs} ref={cb} />',
			);
			expect(code).not.toContain('App__spread_props2');

			const { code: type_only } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(type_only).toContain(
				'<input {...App__spread_props1} {...App__spread_props2} ref={[App__spread_props1?.ref, App__spread_props2?.ref, cb]} />',
			);
			expect(type_only).not.toContain('App__spread_props3');
		});

		it('keeps named ref-like props as ordinary props on host elements', () => {
			const { code } = compile(
				`function App() @{
					let input;
					<input input_ref={input} />
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain("from '@tsrx/solid/ref'");
			expect(code).not.toContain('normalize_spread_props');
			expect(code).toContain('input_ref={input}');
		});

		it('rejects multiple ref={expr} attributes on the same element', () => {
			expect(() =>
				compile(
					`function App() @{
						function refA(_node) {}
						function refB(_node) {}
						<div ref={refA} ref={refB}>{'hi'}</div>
					}`,
					'App.tsrx',
				),
			).toThrow(/multiple `ref=\{\.\.\.\}` attributes/);
		});

		it('passes Solid-native ref arrays through', () => {
			const { code } = compile(
				`function App() @{
					function refA(_node) {}
					function refB(_node) {}
					function refC(_node) {}
					<div ref={[refA, refB, refC]}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={[refA, refB, refC]}');
		});

		it('passes Solid-native ref arrays through with existing JSX syntax', () => {
			const { code } = compile(
				`function App() @{
					function refA(_node) {}
					function refB(_node) {}
					function refC(_node) {}
					<div ref={[refA, refB, refC]}>{'hi'}</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('ref={[refA, refB, refC]}');
		});
	});
});

describe('@for runtime helpers', () => {
	it('hands <For> an array for any iterable and keeps a missing source', () => {
		const items = ['a'];
		expect(for_items(items)).toBe(items);
		expect(for_items(new Set(['a', 'b']))).toEqual(['a', 'b']);
		expect(for_items(undefined)).toBe(undefined);
		expect(for_items(false)).toBe(false);
	});

	it('pairs each item with its key, holes included', () => {
		// prettier-ignore
		const rows = for_keyed_rows(['a', , 'c'], (item, index) => `${index}:${item}`);
		expect(rows).toEqual([
			{ item: 'a', key: '0:a' },
			{ item: undefined, key: '1:undefined' },
			{ item: 'c', key: '2:c' },
		]);
	});

	it('reuses the row of an object item found again under the same key', () => {
		const a = { id: 'a' };
		const b = { id: 'b' };
		const first = /** @type {Array<{ item: unknown, key: unknown }>} */ (
			for_keyed_rows([a, b], (_item, index) => index)
		);
		const same = /** @type {Array<{ item: unknown, key: unknown }>} */ (
			for_keyed_rows([a, b], (_item, index) => index)
		);
		const swapped = /** @type {Array<{ item: unknown, key: unknown }>} */ (
			for_keyed_rows([b, a], (_item, index) => index)
		);
		expect(same[0]).toBe(first[0]);
		expect(same[1]).toBe(first[1]);
		expect(swapped[0]).not.toBe(first[1]);
		expect(swapped[0]).toEqual({ item: b, key: 0 });
	});
});

describe('@tsrx/solid a reported jump in the output', () => {
	it('gives a nested `break` in an `@switch` case a loop of its own in the case function', () => {
		const source = `export function App({ s, x }: { s: number; x: boolean }) @{
	<div>@switch (s) { @case 1: { if (x) break; <b /> } @default: { <i /> } }</div>
}`;
		const { code, errors } = compile(source, 'App.tsrx', { collect: true });
		expect(errors.map((error) => error.code)).toEqual([
			TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT.code,
		]);
		// The case runs in a function, where the `break` has no target, so it
		// gets a loop of its own.
		expect(code).toContain('if (x) do break; while (false);');
	});
});
