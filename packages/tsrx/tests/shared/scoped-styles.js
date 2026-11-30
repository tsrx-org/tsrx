/**
 * Shared cases for sibling-scoped `<style>` blocks, `$class`, and `apply`
 * (RFC tsrx-org/RFCs#1). Every target that lowers through `createJsxTransform`
 * runs them; test names that pin a baseline defect reference the RFC problem
 * they fix.
 *
 * @import { CompileHarness } from '../../types/index'
 */

import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_CODES } from '../../src/diagnostics.js';

/**
 * @param {string} haystack
 * @param {string} needle
 * @returns {number}
 */
function count_substring(haystack, needle) {
	return haystack.split(needle).length - 1;
}

/**
 * The hashes in `cssHash`, in emission order.
 *
 * @param {string | null} css_hash
 * @returns {string[]}
 */
function hashes_of(css_hash) {
	return css_hash ? css_hash.split(' ') : [];
}

/**
 * The scope hash a class selector was scoped with, read back from the CSS.
 *
 * @param {string} css
 * @param {string} class_name
 * @returns {string}
 */
function hash_for_selector(css, class_name) {
	const match = css.match(new RegExp(`\\.${class_name}\\.(tsrx-[0-9a-f]+)`));
	if (!match) throw new Error(`no scoped selector for .${class_name} in:\n${css}`);
	return match[1];
}

/**
 * The class attribute value the output gives an element authored with the
 * marker class `name` (first in its authored list).
 *
 * @param {string} code
 * @param {string} name
 * @returns {string}
 */
function class_of(code, name) {
	const match = code.match(new RegExp(`class(?:Name)?="(${name}[^"]*)"`));
	if (!match) throw new Error(`no literal class attribute starting with ${name} in:\n${code}`);
	return match[1];
}

/**
 * The class attribute value a target gives an authored class that may not be a
 * string, joined with the printed scope classes `scope` (a string or template
 * literal): through `join_scope_class` with the target's class value kind, or
 * as text in one template literal when the kind is `null`.
 *
 * @param {'text' | 'text-true' | 'text-both' | 'list' | null} class_join
 * @param {string} expression
 * @param {string} scope
 * @returns {string}
 */
export function joined_class_value(class_join, expression, scope) {
	if (class_join === null) return `{\`\${${expression}} ${scope.slice(1, -1)}\`}`;
	const kind = class_join === 'text' ? '' : `, "${class_join}"`;
	return `{__join_scope_class(${expression}, ${scope}${kind})}`;
}

/**
 * Deterministic generator for the ordering property test: a small LCG so a
 * failing tree can be reproduced from its seed.
 *
 * @param {number} seed
 * @returns {() => number}
 */
function create_random(seed) {
	let state = seed >>> 0;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x100000000;
	};
}

/**
 * @typedef {{
 *   id: number,
 *   kind: 'block' | 'element',
 *   blocks: number,
 *   children: Array<ScopeNode | number>,
 * }} ScopeNode
 *   `children` holds nested scopes and element ids in source order; blocks
 *   are placed by `render_scope`. A `block` scope renders as a nested
 *   `@{ <>…</> }`; an `element` scope renders as the children list of a
 *   container `<div>`, which carries only the enclosing chain and never its
 *   own scope's hash.
 */

/**
 * @param {() => number} random
 * @param {number} depth
 * @param {{ next_scope: number, next_element: number }} counters
 * @returns {ScopeNode}
 */
function generate_scope(random, depth, counters) {
	const id = counters.next_scope++;
	const kind = depth > 0 && random() < 0.5 ? 'element' : 'block';
	const blocks = Math.floor(random() * 4); // 0..3 blocks
	/** @type {Array<ScopeNode | number>} */
	const children = [];
	const child_count = 1 + Math.floor(random() * 3);
	for (let i = 0; i < child_count; i += 1) {
		if (depth < 4 && random() < 0.45) {
			children.push(generate_scope(random, depth + 1, counters));
		} else {
			children.push(counters.next_element++);
		}
	}
	// A scope with blocks needs an element of its own so its selector is not
	// pruned (pruning is covered separately); nested scopes' elements do not
	// carry the parent's marker class.
	if (blocks > 0 && !children.some((child) => typeof child === 'number')) {
		children.push(counters.next_element++);
	}
	return { id, kind, blocks, children };
}

/**
 * Render a scope tree as a component body. Blocks are spread through the
 * child list (before, between, and after nested scopes) so a scope's first
 * block may sit after a nested scope in source.
 *
 * @param {ScopeNode} scope
 * @param {() => number} random
 * @param {string} class_attr
 * @returns {string}
 */
function render_scope(scope, random, class_attr) {
	/** @type {string[]} */
	const parts = [];
	const block = `<style>.s${scope.id} { color: red; }</style>`;
	let remaining = scope.blocks;
	for (const child of scope.children) {
		if (remaining > 0 && random() < 0.5) {
			parts.push(block);
			remaining -= 1;
		}
		if (typeof child === 'number') {
			parts.push(`<div ${class_attr}="s${scope.id} e${child}">{'${child}'}</div>`);
		} else if (child.kind === 'element') {
			parts.push(
				`<div ${class_attr}="c${child.id}">${render_scope(child, random, class_attr)}</div>`,
			);
		} else {
			parts.push(`@{ <>${render_scope(child, random, class_attr)}</> }`);
		}
	}
	while (remaining > 0) {
		parts.push(block);
		remaining -= 1;
	}
	return parts.join('\n');
}

/**
 * @param {ScopeNode} scope
 * @param {string[]} chain hashes of the enclosing scopes with blocks
 * @param {Map<number, string>} hashes scope id → hash
 * @param {Array<{ id: number, chain: string[] }>} elements
 * @param {number[]} order
 * @param {Array<{ id: number, chain: string[] }>} containers element-kind scopes
 */
function expected_tree(scope, chain, hashes, elements, order, containers) {
	const own_chain =
		scope.blocks > 0 ? [...chain, /** @type {string} */ (hashes.get(scope.id))] : chain;
	if (scope.blocks > 0) {
		for (let i = 0; i < scope.blocks; i += 1) order.push(scope.id);
	}
	for (const child of scope.children) {
		if (typeof child === 'number') {
			elements.push({ id: child, chain: own_chain });
		} else {
			// A container element is an item of this scope's list, not of the
			// list it contains: it carries this scope's chain only.
			if (child.kind === 'element') containers.push({ id: child.id, chain: own_chain });
			expected_tree(child, own_chain, hashes, elements, order, containers);
		}
	}
}

/**
 * @param {CompileHarness} harness
 */
export function runSharedScopedStyleTests({
	compile,
	name,
	classAttrName,
	generatedClassAttrName = classAttrName,
	classJoin = null,
	classNameAttr = 'className',
}) {
	const attr = generatedClassAttrName;

	describe(`[${name}] style scopes`, () => {
		it('joins an authored class that may not be a string with the scope classes as the target does', () => {
			const { code, cssHash } = compile(
				`export function App(props) @{
					<>
						<span ${attr}={props.value} />
						<span ${attr}={\`a \${props.value}\`} />
						<span ${attr}={props.on ? 'on' : 'off'} />
						<style>span { color: red; }</style>
					</>
				}`,
				'App.tsrx',
			);

			expect(code).toContain(
				`<span ${attr}=${joined_class_value(classJoin, 'props.value', `"${cssHash}"`)} />`,
			);
			// A class that is always a string joins as text.
			expect(code).toContain(`<span ${attr}={\`\${\`a \${props.value}\`} ${cssHash}\`} />`);
			expect(code).toContain(`<span ${attr}={\`\${props.on ? 'on' : 'off'} ${cssHash}\`} />`);
			expect(code).toContain('join_scope_class as __join_scope_class');
		});

		it('rfc1-multiple-blocks: two blocks in one scope share the hash and emit in source order', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<div ${attr}="a">{'a'}</div>
						<style>.a { color: red; }</style>
						<p ${attr}="b">{'b'}</p>
						<style>.b { margin: 0; }</style>
					</>
				}`,
				'App.tsrx',
			);

			expect(hashes_of(cssHash)).toHaveLength(1);
			const hash = hashes_of(cssHash)[0];
			expect(class_of(code, 'a')).toBe(`a ${hash}`);
			expect(class_of(code, 'b')).toBe(`b ${hash}`);
			expect(css.indexOf(`.a.${hash}`)).toBeLessThan(css.indexOf(`.b.${hash}`));
			expect(css).not.toContain('(unused)');
		});

		it('matches hexadecimal selector escapes against decoded class and id names', () => {
			const { code, css, cssHash } = compile(
				String.raw`export function App() @{
					<>
						<style>.\31 23 { color: red; } #\31 { color: blue; }</style>
						<div ${attr}="123" id="1">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(String.raw`.\31 23.${hash} {`);
			expect(css).toContain(String.raw`#\31 .${hash}{`);
			expect(css).not.toContain('(unused)');
			expect(class_of(code, '123')).toBe(`123 ${hash}`);
		});

		it('matches attribute selectors against decoded names and values', () => {
			const { css, cssHash } = compile(
				String.raw`export function App() @{
					<>
						<style>
							[data-a=\31 23] { color: red; }
							[data-b="\31 23"] { color: blue; }
							[\64 ata-c=y] { color: green; }
							[data-d=a\ ] { margin: 0; }
							[title=" a "] { padding: 0; }
							[lang="'x'"] { border: 0; }
						</style>
						<div data-a="123" data-b="123" data-c="y" data-d="a " title=" a " lang="'x'">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(String.raw`[data-a=\31 23].${hash} {`);
			expect(css).not.toContain('(unused)');
		});

		it('matches the values of HTML case-insensitive attributes in any case', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							input[type="TEXT"] { color: red; }
							[dir="RTL"] { margin: 0; }
							[data-kind="TEXT"] { padding: 0; }
							input[type="TEXT" s] { border: 0; }
							input[type="TEXT" S] { outline: 0; }
							[data-kind="TEXT" I] { float: left; }
						</style>
						<input type="text" dir="rtl" data-kind="text" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`input[type="TEXT"].${hash} {`);
			expect(css).toContain(`[dir="RTL"].${hash} {`);
			expect(css).toContain('/* (unused) [data-kind="TEXT"] { padding: 0; }*/');
			expect(css).toContain('/* (unused) input[type="TEXT" s] { border: 0; }*/');
			expect(css).toContain('/* (unused) input[type="TEXT" S] { outline: 0; }*/');
			expect(css).toContain(`[data-kind="TEXT" I].${hash} {`);
		});

		it('matches attribute selectors against the React-style props that render them', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							meta[http-equiv] { --a: 1; }
							form[accept-charset] { --b: 1; }
							label[for="x"] { --c: 1; }
							a[hreflang] { --d: 1; }
							circle[stroke-width] { --e: 1; }
							input[for] { --f: 1; }
						</style>
						<meta httpEquiv="refresh" content="5" />
						<form acceptCharset="utf-8"></form>
						<label htmlFor="x">{'l'}</label>
						<a hrefLang="en">{'x'}</a>
						<svg><circle strokeWidth={2} /></svg>
						<input />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`meta[http-equiv].${hash} {`);
			expect(css).toContain(`form[accept-charset].${hash} {`);
			expect(css).toContain(`label[for="x"].${hash} {`);
			expect(css).toContain(`a[hreflang].${hash} {`);
			expect(css).toContain(`circle[stroke-width].${hash} {`);
			expect(css).toContain('/* (unused) input[for] { --f: 1; }*/');
		});

		it('matches an attribute selector when any prop that renders the attribute matches', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							[data-foo="x"] { --a: 1; }
							label[for="x"] { --b: 1; }
							meta[http-equiv="a"] { --c: 1; }
							[data-foo="z"] { --d: 1; }
						</style>
						<div dataFoo="y" data-foo="x" />
						<label htmlFor="y" for="x">{'l'}</label>
						<meta httpEquiv="b" http-equiv="a" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`[data-foo="x"].${hash} {`);
			expect(css).toContain(`label[for="x"].${hash} {`);
			expect(css).toContain(`meta[http-equiv="a"].${hash} {`);
			expect(css).toContain('/* (unused) [data-foo="z"] { --d: 1; }*/');
		});

		it('splits class attributes on ASCII whitespace only, so a no-break space stays inside its class', () => {
			const nbsp = '\u00a0';
			const { code, css, cssHash } = compile(
				String.raw`export function App() @{
					<>
						<style>
							.a\a0 b { color: red; }
							.c${nbsp}d { color: blue; }
							.e\2003 f { color: green; }
							.g { margin: 0; }
							.h { padding: 0; }
							.a { border: 0; }
						</style>
						<div ${attr}="a${nbsp}b">{'a'}</div>
						<p ${attr}="c${nbsp}d">{'c'}</p>
						<span ${attr}="e${'\u2003'}f${'\t'}g${'\n'}h">{'e'}</span>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(String.raw`.a\a0 b.${hash} {`);
			expect(css).toContain(`.c${nbsp}d.${hash} {`);
			expect(css).toContain(String.raw`.e\2003 f.${hash} {`);
			expect(css).toContain(`.g.${hash} {`);
			expect(css).toContain(`.h.${hash} {`);
			expect(css).toContain('/* (unused) .a { border: 0; }*/');
			expect(class_of(code, `a${nbsp}b`)).toBe(`a${nbsp}b ${hash}`);
		});

		it('rfc1-nested-scope: a nested @{} gets its own hash and emits after its parent even when written first', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<section ${attr}="outer">
							@{
								<>
									<style>.inner { color: blue; }</style>
									<p ${attr}="inner">{'inner'}</p>
								</>
							}
						</section>
						<style>.outer { color: red; }</style>
					</>
				}`,
				'App.tsrx',
			);

			const outer = hash_for_selector(css, 'outer');
			const inner = hash_for_selector(css, 'inner');
			expect(outer).not.toBe(inner);
			expect(hashes_of(cssHash)).toEqual([outer, inner]);
			expect(css.indexOf('.outer.')).toBeLessThan(css.indexOf('.inner.'));
			expect(class_of(code, 'outer')).toBe(`outer ${outer}`);
			expect(class_of(code, 'inner')).toBe(`inner ${outer} ${inner}`);
		});

		it('lowers three nested scope levels with accumulated hashes, outer first', () => {
			const { code, css } = compile(
				`export function App() @{
					<>
						<style>.l1 { color: red; }</style>
						<div ${attr}="l1">
							@{
								<>
									<style>.l2 { color: red; }</style>
									<div ${attr}="l2">
										@{
											<>
												<style>.l3 { color: red; }</style>
												<div ${attr}="l3">{'deep'}</div>
											</>
										}
									</div>
								</>
							}
						</div>
					</>
				}`,
				'App.tsrx',
			);

			const l1 = hash_for_selector(css, 'l1');
			const l2 = hash_for_selector(css, 'l2');
			const l3 = hash_for_selector(css, 'l3');
			expect(class_of(code, 'l1')).toBe(`l1 ${l1}`);
			expect(class_of(code, 'l2')).toBe(`l2 ${l1} ${l2}`);
			expect(class_of(code, 'l3')).toBe(`l3 ${l1} ${l2} ${l3}`);
			expect(code).not.toContain('`${`');
		});

		it('rfc1-control-flow: fragments in directive bodies are scopes whose CSS ships unconditionally', () => {
			const { code, css, cssHash } = compile(
				`export function App({ ready, items, kind }: { ready: boolean, items: string[], kind: number }) @{
					<>
						<style>.root { color: red; }</style>
						<div ${attr}="root">{'root'}</div>
						@if (ready) {
							<>
								<style>.yes { color: green; }</style>
								<p ${attr}="yes">{'yes'}</p>
							</>
						} @else {
							<>
								<style>.no { color: gray; }</style>
								<p ${attr}="no">{'no'}</p>
							</>
						}
						@for (const item of items) {
							<>
								<style>.item { color: blue; }</style>
								<li ${attr}="item">{item}</li>
							</>
						}
						@switch (kind) {
							@case 1: {
								<>
									<style>.one { color: black; }</style>
									<b ${attr}="one">{'one'}</b>
								</>
							}
							@default: {
								<i ${attr}="other">{'other'}</i>
							}
						}
						@try {
							<>
								<style>.ok { color: teal; }</style>
								<em ${attr}="ok">{'ok'}</em>
							</>
						} @catch (error) {
							<s ${attr}="err">{'err'}</s>
						}
					</>
				}`,
				'App.tsrx',
			);

			const root = hash_for_selector(css, 'root');
			const yes = hash_for_selector(css, 'yes');
			const no = hash_for_selector(css, 'no');
			const item = hash_for_selector(css, 'item');
			const one = hash_for_selector(css, 'one');
			const ok = hash_for_selector(css, 'ok');
			expect(hashes_of(cssHash)).toEqual([root, yes, no, item, one, ok]);
			expect(class_of(code, 'root')).toBe(`root ${root}`);
			expect(class_of(code, 'yes')).toBe(`yes ${root} ${yes}`);
			expect(class_of(code, 'no')).toBe(`no ${root} ${no}`);
			expect(class_of(code, 'item')).toBe(`item ${root} ${item}`);
			expect(class_of(code, 'one')).toBe(`one ${root} ${one}`);
			// A branch without a block of its own carries only the outer hash.
			expect(class_of(code, 'other')).toBe(`other ${root}`);
			expect(class_of(code, 'ok')).toBe(`ok ${root} ${ok}`);
			expect(class_of(code, 'err')).toBe(`err ${root}`);
			expect(css).not.toContain('(unused)');
		});

		it('emits sibling scopes in source order', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						@{ <><style>.first { color: red; }</style><div ${attr}="first">{'1'}</div></> }
						@{ <><style>.second { color: red; }</style><div ${attr}="second">{'2'}</div></> }
						@{ <><style>.third { color: red; }</style><div ${attr}="third">{'3'}</div></> }
					</>
				}`,
				'App.tsrx',
			);

			expect(hashes_of(cssHash)).toEqual([
				hash_for_selector(css, 'first'),
				hash_for_selector(css, 'second'),
				hash_for_selector(css, 'third'),
			]);
		});

		it('rfc1-problem4-element-rooted-assigned-template-keeps-css', () => {
			// The block sits in the div's children list: it styles the children,
			// never the div that contains it (A1 Rule A).
			const { code, css, cssHash } = compile(
				`export function App() @{
					const card = <div ${attr}="card"><style>.text { color: red; } .card { padding: 0; }</style><p ${attr}="text">{'hi'}</p></div>;
					<>
						{card}
						<p ${attr}="outside">{'outside'}</p>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hash_for_selector(css, 'text');
			expect(hashes_of(cssHash)).toEqual([hash]);
			expect(css).toContain('color: red;');
			expect(css).toContain('/* (unused) .card { padding: 0; }*/');
			expect(code).not.toContain('<style');
			expect(class_of(code, 'card')).toBe('card');
			expect(class_of(code, 'text')).toBe(`text ${hash}`);
			expect(class_of(code, 'outside')).toBe('outside');
		});

		it('a1-sibling-scope: a block styles the items beside it and below, never its container', () => {
			const { code, css, cssHash } = compile(
				`export function Status({ ready }: { ready: boolean }) @{
					<>
						<style>.status { padding: 0.5rem; }</style>
						<section ${attr}="status">
							<style>.title { font-weight: bold; } .status { margin: 0; }</style>
							<h2 ${attr}="title">{'Status'}</h2>
							@if (ready) {
								<>
									<style>.ok { color: green; }</style>
									<p ${attr}="ok">{'Ready'}</p>
								</>
							} @else {
								<>
									<style>.wait { color: gray; }</style>
									<p ${attr}="wait">{'Waiting'}</p>
								</>
							}
						</section>
					</>
				}`,
				'App.tsrx',
			);

			const a = hash_for_selector(css, 'status');
			const b = hash_for_selector(css, 'title');
			const c = hash_for_selector(css, 'ok');
			const d = hash_for_selector(css, 'wait');
			expect(new Set([a, b, c, d]).size).toBe(4);
			expect(hashes_of(cssHash)).toEqual([a, b, c, d]);
			expect(class_of(code, 'status')).toBe(`status ${a}`);
			expect(class_of(code, 'title')).toBe(`title ${a} ${b}`);
			expect(class_of(code, 'ok')).toBe(`ok ${a} ${b} ${c}`);
			expect(class_of(code, 'wait')).toBe(`wait ${a} ${b} ${d}`);
			// <section> is not an item of its own children list.
			expect(css).toContain('/* (unused) .status { margin: 0; }*/');
			expect(css.indexOf(`.status.${a}`)).toBeLessThan(css.indexOf(`.title.${b}`));
			expect(css.indexOf(`.title.${b}`)).toBeLessThan(css.indexOf(`.ok.${c}`));
			expect(css.indexOf(`.ok.${c}`)).toBeLessThan(css.indexOf(`.wait.${d}`));
		});

		it('a1-two-lists: a fragment nested in a fragment is a scope of its own', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<style>.a { color: red; }</style>
						<>
							<style>.b { color: blue; }</style>
							<div ${attr}="a b">{'x'}</div>
						</>
						<p ${attr}="outer">{'y'}</p>
					</>
				}`,
				'App.tsrx',
			);

			const a = hash_for_selector(css, 'a');
			const b = hash_for_selector(css, 'b');
			expect(a).not.toBe(b);
			expect(hashes_of(cssHash)).toEqual([a, b]);
			expect(class_of(code, 'a')).toBe(`a b ${a} ${b}`);
			expect(class_of(code, 'outer')).toBe(`outer ${a}`);
		});

		it('a1-needs-fragment: a lone block as the output of a @{} body is a coded error', () => {
			const source = `export function App() @{ <style>.a { color: red; }</style> }`;

			expect(compile(source, 'App.tsrx', { collect: true }).errors.map((e) => e.code)).toEqual([
				DIAGNOSTIC_CODES.STYLE_STANDALONE_NEEDS_FRAGMENT,
			]);
			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: DIAGNOSTIC_CODES.STYLE_STANDALONE_NEEDS_FRAGMENT }),
			);
		});

		it('a1-per-list-sharing: blocks share a hash per list, not per element subtree', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<style>.outer { color: red; }</style>
						<section ${attr}="outer">
							<style>.one { color: blue; }</style>
							<style>.two { color: green; }</style>
							<p ${attr}="one two">{'x'}</p>
						</section>
					</>
				}`,
				'App.tsrx',
			);

			const outer = hash_for_selector(css, 'outer');
			const inner = hash_for_selector(css, 'one');
			expect(hash_for_selector(css, 'two')).toBe(inner);
			expect(inner).not.toBe(outer);
			expect(hashes_of(cssHash)).toEqual([outer, inner]);
			expect(class_of(code, 'outer')).toBe(`outer ${outer}`);
			expect(class_of(code, 'one')).toBe(`one two ${outer} ${inner}`);
		});

		it('a1-apply-in-children: apply on a children-list block reaches the siblings, not the container', () => {
			const { code, css } = compile(
				`const theme = <style>.t { color: red; }</style>;
				export function App() @{
					<section ${attr}="host">
						<style apply={theme} />
						<p ${attr}="inner">{'x'}</p>
					</section>
				}`,
				'App.tsrx',
			);

			const theme = hash_for_selector(css, 't');
			expect(class_of(code, 'host')).toBe('host');
			expect(class_of(code, 'inner')).toBe(`inner ${theme}`);
		});

		it('c1-expression-child: <style>{css}</style> is an ordinary element with no CSS, hash, or stamp', () => {
			for (const source of [
				`export function App({ css }: { css: string }) { return <section><style>{css}</style><div ${attr}="d" /></section>; }`,
				`export function App({ css }: { css: string }) @{
					<section>
						<style>{css}</style>
						<style>.d { color: red; }</style>
						<div ${attr}="d">{'d'}</div>
					</section>
				}`,
			]) {
				const { code, css, cssHash } = compile(source, 'App.tsrx');
				expect(code).toContain('<style>{css}</style>');
				expect(code).not.toMatch(/<style [^>]*class/);
				if (source.includes('.d {')) {
					const hash = hash_for_selector(css, 'd');
					expect(hashes_of(cssHash)).toEqual([hash]);
					expect(class_of(code, 'd')).toBe(`d ${hash}`);
				} else {
					expect(css).toBe('');
					expect(cssHash).toBeNull();
					expect(class_of(code, 'd')).toBe('d');
				}
			}
		});

		it('prunes an inner-scope selector that only matches outer elements', () => {
			const { css } = compile(
				`export function App() @{
					<>
						<div ${attr}="outer">
							@{
								<>
									<style>
										.inner { color: blue; }
										.outer { color: red; }
									</style>
									<p ${attr}="inner">{'inner'}</p>
								</>
							}
						</div>
					</>
				}`,
				'App.tsrx',
			);

			expect(css).toContain('/* (unused) .outer { color: red; }*/');
			expect(css).toMatch(/\.inner\.tsrx-[0-9a-f]+ \{ color: blue; \}/);
		});

		it('keeps sibling rules across text, fragments, and control flow between the siblings', () => {
			const a = `<i ${attr}="a" />`;
			const b = `<b ${attr}="b">{'b'}</b>`;
			const bodies = [
				`${a}text${b}`,
				`<>${a}</>${b}`,
				`${a}<>${b}</>`,
				`@if (show) { ${a} }${b}`,
				`@if (show) { <span /> } @else { ${a} }${b}`,
				`${a}@if (show) { ${b} }`,
				`@if (show) { <u /> } @else if (more) { ${a} }${b}`,
				`@if (show) { <u /> } @else if (more) { <span /> } @else { ${a} }${b}`,
				`${a}@if (show) { <u /> } @else if (more) { ${b} }`,
				`${a}@if (show) { <u /> } @else if (more) { <span /> } @else { ${b} }`,
				`@for (const item of items) { ${a} }${b}`,
				`@for (const item of items) { <>${b}{item}${a}</> }`,
				`@for (const item of items) { <span /> } @empty { ${a} }${b}`,
				`@switch (show) { @case true: { <>${a}</> } }${b}`,
				`@switch (show) { @case true: { <span /> } @default: { ${a} } }${b}`,
				`@try { ${a} } @catch (error) { <span /> }${b}`,
				`@try { <span /> } @pending { ${a} }${b}`,
				`@{ const label = 'a'; <>{label}${a}</> }${b}`,
			];

			for (const body of bodies) {
				const { css } = compile(
					`export function App({ show, more, items }: { show: boolean, more: boolean, items: string[] }) @{
						<>
							<style>.a + .b { color: red; } .a ~ .b { margin: 0; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				expect(css, body).not.toContain('(unused)');
			}
		});

		it('keeps sibling rules when what renders between or around the siblings is not known', () => {
			const a = `<i ${attr}="a" />`;
			const b = `<b ${attr}="b">{'b'}</b>`;
			const bodies = [
				// React hoists these into <head>
				`${a}<title>{'t'}</title>${b}`,
				`${a}<><meta name="x" /></>${b}`,
				`${a}<link rel="x" />${b}`,
				// An expression renders the elements it holds in its place
				`{show && ${a}}${b}`,
				`{show ? ${a} : null}${b}`,
				`${a}{show && ${b}}`,
				// A component may render the elements passed to it in its place
				`${a}<Comp />${b}`,
				`<Comp>${a}</Comp>${b}`,
				`<Comp render={${a}} />${b}`,
				`${a}<Comp>${b}</Comp>`,
				// A dynamic class may hold `a`
				`<u ${attr}={cls} />${b}`,
			];

			for (const body of bodies) {
				const { css } = compile(
					`export function App({ show, cls }: { show: boolean, cls: string }) @{
						<>
							<style>.a + .b { color: red; } .a ~ .b { margin: 0; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				expect(css, body).not.toContain('(unused)');
				expect(css, body).toMatch(/\.a\.tsrx-[0-9a-f]+ \+ \.b/);
			}
		});

		it('keeps a sibling chain through a global selector after a component', () => {
			for (const [rule, body] of [
				['.a:has(+ :global(.x) + .b)', `<div ${attr}="a" /><Comp />\n<b ${attr}="b" />`],
				[
					'.a:has(+ :global(.x) + .b)',
					`<div ${attr}="a" /><Comp />@if (show) { <b ${attr}="b" /> }`,
				],
				['.a:has(~ :global(.x) ~ .b)', `<div ${attr}="a" /><Comp /><><b ${attr}="b" /></>`],
			]) {
				const { css } = compile(
					`export function App({ show }: { show: boolean }) @{
						<>
							<style>${rule} { color: red; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				expect(css, body).not.toContain('(unused)');
			}
		});

		it('scopes the rest of a chain kept for a component the search cannot place', () => {
			for (const combinator of ['+', '~']) {
				const { css, cssHash } = compile(
					`export function App({ show }: { show: boolean }) @{
						<>
							<style>:global(.x) ${combinator} .y ${combinator} .b { color: red; }</style>
							{show && <Comp />}
							<b ${attr}="b" />
						</>
					}`,
					'App.tsrx',
				);

				// Unscoped, `.y` would match an element the component renders
				const hash = hashes_of(cssHash)[0];
				expect(css).toContain(`.x ${combinator} .y.${hash} ${combinator} .b:where(.${hash}) {`);
			}
		});

		it('keeps every :not() argument in a chain kept without a match', () => {
			const in_expression = `<i ${attr}="y" />{show && <b ${attr}="b" />}`;
			const after_component = `{show && <Comp />}<b ${attr}="b" />`;
			/** @type {Array<[string, string, (hash: string) => string]>} */
			const cases = [
				[
					'.y:not(.z, :global(.w)) + .b',
					in_expression,
					(hash) => `.y.${hash}:not(.z, .w) + .b:where(.${hash}) {`,
				],
				[
					'.y:not(.p .z) + .b',
					in_expression,
					(hash) => `.y.${hash}:not(.p:where(.${hash}) .z:where(.${hash})) + .b:where(.${hash}) {`,
				],
				[
					':global(.x) + .y:not(.z) + .b',
					after_component,
					(hash) => `.x + .y.${hash}:not(.z) + .b:where(.${hash}) {`,
				],
			];

			for (const [rule, body, expected] of cases) {
				const { css, cssHash } = compile(
					`export function App({ show }: { show: boolean }) @{
						<>
							<style>${rule} { color: red; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				// An empty `:not()` is invalid, and a shorter one matches more
				expect(css, rule).not.toContain('(unused)');
				expect(css, rule).toContain(expected(hashes_of(cssHash)[0]));
			}
		});

		it('keeps every :is(), :where(), and :has() argument in a chain kept without a match', () => {
			const in_expression = `{show && <b ${attr}="b" />}`;
			/** @type {Array<[string, string, (hash: string) => string]>} */
			const cases = [
				// Matched normally, this compound keeps `> .z` as well
				[
					'.y:has(> .z) + .b',
					`<i ${attr}="y"><span ${attr}="z" /></i>${in_expression}`,
					(hash) => `.y.${hash}:has(> .z:where(.${hash})) + .b:where(.${hash}) {`,
				],
				[
					'.y:has(.z) + .b',
					`<i ${attr}="y" />${in_expression}`,
					(hash) => `.y.${hash}:has(.z:where(.${hash})) + .b:where(.${hash}) {`,
				],
				[
					'.y:is(.z, .q) + .b',
					`<i ${attr}="y z" />${in_expression}`,
					(hash) => `.y.${hash}:is(.z:where(.${hash}), .q:where(.${hash})) + .b:where(.${hash}) {`,
				],
				[
					':global(.x) + .y:where(.z) + .b',
					`{show && <Comp />}<b ${attr}="b" />`,
					(hash) => `.x + .y.${hash}:where(.z:where(.${hash})) + .b:where(.${hash}) {`,
				],
			];

			for (const [rule, body, expected] of cases) {
				const { css, cssHash } = compile(
					`export function App({ show }: { show: boolean }) @{
						<>
							<style>${rule} { color: red; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				// An empty `:has()` is invalid, so the browser drops the whole rule
				expect(css, rule).not.toContain('(unused)');
				expect(css, rule).toContain(expected(hashes_of(cssHash)[0]));
			}
		});

		it('prunes sibling rules when another element or a parent boundary separates the siblings', () => {
			const a = `<i ${attr}="a" />`;
			const b = `<b ${attr}="b">{'b'}</b>`;
			/** @type {Array<[string, string[]]>} */
			const cases = [
				[`${a}<u />${b}`, ['.a + .b']],
				[`<>${a}<u /></>${b}`, ['.a + .b']],
				[`@if (show) { <>${a}<u /></> }${b}`, ['.a + .b']],
				[`<div>${a}</div>${b}`, ['.a + .b', '.a ~ .b']],
				[`${b}<>${a}</>`, ['.a + .b', '.a ~ .b']],
				[`@if (show) { ${a} } @else { ${b} }`, ['.a + .b', '.a ~ .b']],
				[`@if (show) { ${a} } @else if (more) { ${b} }`, ['.a + .b', '.a ~ .b']],
				[`${a}<title>{'t'}</title><u />${b}`, ['.a + .b']],
			];

			for (const [body, pruned] of cases) {
				const { css } = compile(
					`export function App({ show, more }: { show: boolean, more: boolean }) @{
						<>
							<style>.a + .b { color: red; } .a ~ .b { margin: 0; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				expect(
					[...css.matchAll(/\/\* \(unused\) (.*?) \{/g)].map((m) => m[1]),
					body,
				).toEqual(pruned);
			}
		});

		it('stops stamping and pruning at a function boundary', () => {
			const { code, css } = compile(
				`export function App({ items }: { items: string[] }) @{
					<>
						<style>
							.own { color: red; }
							.callback { color: blue; }
						</style>
						<ul ${attr}="own">{items.map((item) => <li ${attr}="callback">{item}</li>)}</ul>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hash_for_selector(css, 'own');
			expect(class_of(code, 'own')).toBe(`own ${hash}`);
			expect(class_of(code, 'callback')).toBe('callback');
			expect(css).toContain('/* (unused) .callback { color: blue; }*/');
		});

		it('adds the generated class attribute with the platform name and keeps authored ones', () => {
			const { code, cssHash } = compile(
				`export function App() @{
					<>
						<style>span { color: red; }</style>
						<span>{'plain'}</span>
						<b class="bold">{'b'}</b>
						<i className="italic">{'i'}</i>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(code).toContain(`<span ${attr}="${hash}">`);
			expect(code).toContain(`class="bold ${hash}"`);
			expect(code).toContain(`${classNameAttr}="italic ${hash}"`);
		});

		it('drops a scope whose only block matches nothing without emitting a style element', () => {
			const { code, css } = compile(
				`export function App() @{
					<><style>.nothing { color: red; }</style></>
				}`,
				'App.tsrx',
			);

			expect(code).not.toContain('<style');
			expect(css).toContain('/* (unused) .nothing { color: red; }*/');
		});

		it('rfc1-dedupes cssHash to one entry per scope', () => {
			const { cssHash } = compile(
				`export function App() @{
					<>
						<style>.a { color: red; }</style>
						<style>.a { margin: 0; }</style>
						<style>.a { padding: 0; }</style>
						<div ${attr}="a">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			expect(hashes_of(cssHash)).toHaveLength(1);
		});
	});

	describe(`[${name}] scoped keyframes`, () => {
		const frames = '{ from { opacity: 0; } to { opacity: 1; } }';

		/**
		 * @param {string} body
		 * @returns {{ css: string, hash: string }}
		 */
		function compile_keyframes(body) {
			const { css, cssHash, errors } = compile(
				`export const theme = <style>${body}</style>;`,
				'App.tsrx',
			);
			expect(errors).toEqual([]);
			return { css, hash: hashes_of(cssHash)[0] };
		}

		it('prefixes the name after any whitespace that follows @keyframes', () => {
			for (const space of ['\n', '\t', '\n\t ']) {
				const { css, hash } = compile_keyframes(
					`@keyframes${space}fade ${frames} .box { animation: fade 1s; }`,
				);
				expect(css).toContain(`@keyframes${space}${hash}-fade {`);
				expect(css).toContain(`animation: ${hash}-fade 1s;`);
			}
		});

		it('prefixes quoted keyframes names inside their quotes', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes "fade" ${frames} @keyframes slide ${frames}
				.a { animation: "fade" 1s infinite; }
				.b { animation-name: fade, 'slide'; }`,
			);
			expect(css).toContain(`@keyframes "${hash}-fade" {`);
			expect(css).toContain(`animation: "${hash}-fade" 1s infinite;`);
			expect(css).toContain(`animation-name: ${hash}-fade, '${hash}-slide';`);
		});

		it('reads names around comments', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes /* in */ fade/* after */ ${frames}
				.box { animation: fade/*comment*/ 1s infinite; }`,
			);
			expect(css).toContain(`@keyframes /* in */ ${hash}-fade/* after */ {`);
			expect(css).toContain(`animation: ${hash}-fade/*comment*/ 1s infinite;`);
		});

		it('reads the value after a space before the colon', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes fade ${frames} @keyframes slide ${frames}
				.a { animation :fade 1s; }
				.b { animation-name :slide; }
				.c { animation\n:fade 1s, 2s "slide"; }`,
			);
			expect(css).toContain(`animation :${hash}-fade 1s;`);
			expect(css).toContain(`animation-name :${hash}-slide;`);
			expect(css).toContain(`animation\n:${hash}-fade 1s, 2s "${hash}-slide";`);

			// As it reads the same declaration without the whitespace.
			for (const property of ['animation', 'animation-name', '-webkit-animation', 'ANIMATION']) {
				for (const space of ['\t', '\r\n', '\f', ' \t\n ']) {
					const spaced = compile_keyframes(
						`@keyframes fade ${frames} .a { ${property}${space}:fade; }`,
					);
					const unspaced = compile_keyframes(`@keyframes fade ${frames} .a { ${property}:fade; }`);
					expect(
						spaced.css.replaceAll(spaced.hash, 'H').replace(`${property}${space}:`, `${property}:`),
						property,
					).toBe(unspaced.css.replaceAll(unspaced.hash, 'H'));
					expect(unspaced.css, property).toContain(`${property}:${unspaced.hash}-fade;`);
				}
			}
		});

		it('reads the value after a comment before the colon', () => {
			// As it reads the same declaration without the comment, which CSS reads
			// as nothing.
			for (const property of ['animation', 'animation-name', '-webkit-animation', 'ANIMATION']) {
				for (const between of [' /* c */ ', ' /**/', '/**/', '/* a */ /* b */ ', '\n/* : */']) {
					const commented = compile_keyframes(
						`@keyframes fade ${frames} .a { ${property}${between}:fade; }`,
					);
					const plain = compile_keyframes(`@keyframes fade ${frames} .a { ${property}:fade; }`);
					expect(
						commented.css
							.replaceAll(commented.hash, 'H')
							.replace(`${property}${between}:`, `${property}:`),
						property + between,
					).toBe(plain.css.replaceAll(plain.hash, 'H'));
					expect(commented.css, property + between).toContain(`:${commented.hash}-fade;`);
				}
			}
		});

		it('leaves animation shorthand keywords alone even when local keyframes share their name', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes linear ${frames} @keyframes fade ${frames}
				.a { animation: fade 1s linear infinite; }
				.b { animation: 1s ease linear; }
				.c { animation: steps(4, end) linear 2s, linear 1s fade; }
				.d { animation-name: linear; }`,
			);
			expect(css).toContain(`@keyframes ${hash}-linear {`);
			expect(css).toContain(`animation: ${hash}-fade 1s linear infinite;`);
			expect(css).toContain(`animation: 1s ease ${hash}-linear;`);
			expect(css).toContain(`animation: steps(4, end) ${hash}-linear 2s, linear 1s ${hash}-fade;`);
			expect(css).toContain(`animation-name: ${hash}-linear;`);
		});

		it('reads none as the fill mode before a keyword that names local keyframes', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes backwards ${frames} .a { animation: 1s none backwards; }`,
			);
			expect(css).toContain(`@keyframes ${hash}-backwards {`);
			expect(css).toContain(`animation: 1s none ${hash}-backwards;`);
		});

		it('renames names in var() and env() fallbacks', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes fade ${frames} @keyframes linear ${frames}
				.a { animation: var(--enter, fade 300ms ease-out); }
				.b { animation-name: var(--name, var(--other, fade)); }
				.c { animation: env(--x, linear 1s, fade 2s); }
				.d { animation: 1s var(--easing, ease) linear; }`,
			);
			expect(css).toContain(`animation: var(--enter, ${hash}-fade 300ms ease-out);`);
			expect(css).toContain(`animation-name: var(--name, var(--other, ${hash}-fade));`);
			expect(css).toContain(`animation: env(--x, linear 1s, ${hash}-fade 2s);`);
			expect(css).toContain(`animation: 1s var(--easing, ease) ${hash}-linear;`);
		});

		it('reads var() fallbacks nested thousands deep in linear time', () => {
			// One call per level overflowed the stack, and each level read the
			// rest of the value again.
			const depth = 20_000;
			const value = `${'var(--a, '.repeat(depth)}fade${')'.repeat(depth)}`;
			const start = performance.now();
			const { css, hash } = compile_keyframes(
				`@keyframes fade ${frames} .a { animation: ${value} 1s; }`,
			);
			expect(performance.now() - start).toBeLessThan(2000);
			expect(css).toContain(`var(--a, ${hash}-fade${')'.repeat(depth)} 1s;`);
		});

		it('ends a hex escape after the whitespace it consumes', () => {
			const { css, hash } = compile_keyframes(
				String.raw`@keyframes \33 d-spin ${frames}
				.a { animation: \33 d-flip 1s; }
				.b { animation: \33 d-spin 1s; }`,
			);
			expect(css).toContain(String.raw`@keyframes ${hash}-\33 d-spin {`);
			expect(css).toContain(String.raw`animation: \33 d-flip 1s;`);
			expect(css).toContain(String.raw`animation: ${hash}-\33 d-spin 1s;`);
		});

		it('matches a name however its escapes are written', () => {
			// `spin\31 `, `spin\31`, `spin\000031` and `spin1` all name `spin1`; the
			// space after `\31` belongs to the escape, not to the name
			const { css, hash } = compile_keyframes(
				String.raw`.a { animation-name: \66 ade; }
				@keyframes fade ${frames}
				@keyframes spin\31  ${frames}
				.b { animation-name: spin\31; }
				.c { animation: 1s spin\31, 2s fade; }
				.d { animation: 1s spin\000031; }
				.e { animation: "spin1" 1s; }`,
			);
			expect(css).toContain(String.raw`animation-name: ${hash}-\66 ade;`);
			expect(css).toContain(String.raw`@keyframes ${hash}-spin\31  {`);
			expect(css).toContain(String.raw`animation-name: ${hash}-spin\31;`);
			expect(css).toContain(String.raw`animation: 1s ${hash}-spin\31, 2s ${hash}-fade;`);
			expect(css).toContain(String.raw`animation: 1s ${hash}-spin\000031;`);
			expect(css).toContain(`animation: "${hash}-spin1" 1s;`);
		});

		it('reads an escaped animation keyword as the keyword', () => {
			const { css, hash } = compile_keyframes(
				String.raw`@keyframes ease ${frames} @keyframes infinite ${frames}
				.a { animation: \65 ase 1s; }
				.b { animation: 1s \69 nfinite; }
				.c { animation: ease 1s \65 ase; }`,
			);
			expect(css).toContain(String.raw`animation: \65 ase 1s;`);
			expect(css).toContain(String.raw`animation: 1s \69 nfinite;`);
			expect(css).toContain(String.raw`animation: ease 1s ${hash}-\65 ase;`);
		});

		it('renames references written before their keyframes', () => {
			const { css, hash } = compile_keyframes(
				`.a { animation: fade 1s, "slide" 2s; }
				.b { animation-name: slide; }
				@keyframes fade ${frames}
				@keyframes "slide" ${frames}
				.c { animation: fade 3s; }`,
			);
			expect(css).toContain(`animation: ${hash}-fade 1s, "${hash}-slide" 2s;`);
			expect(css).toContain(`animation-name: ${hash}-slide;`);
			expect(css).toContain(`@keyframes ${hash}-fade {`);
			expect(css).toContain(`@keyframes "${hash}-slide" {`);
			expect(css).toContain(`animation: ${hash}-fade 3s;`);
		});

		it('reads a declaration value past a comment that holds a } or ;', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							@keyframes spin { to { opacity: 0; } }
							.a { color: red /* } */ }
							.b { animation: spin /* ; */ 1s }
						</style>
						<div ${attr}="a"><i ${attr}="b" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`.a.${hash} { color: red /* } */ }`);
			expect(css).toContain(`.b.${hash} { animation: ${hash}-spin /* ; */ 1s }`);
		});

		it('keeps -global- names, :global blocks, and other keyframes unscoped', () => {
			const { css } = compile_keyframes(
				`@keyframes -global-spin ${frames}
				@keyframes "-global-pulse" ${frames}
				:global { @keyframes fade ${frames} }
				.a { animation: spin 1s, pulse 2s, fade 3s, elsewhere 4s; }`,
			);
			expect(css).toContain(`@keyframes spin {`);
			expect(css).toContain(`@keyframes "pulse" {`);
			expect(css).toContain(`@keyframes fade {`);
			expect(css).toContain('animation: spin 1s, pulse 2s, fade 3s, elsewhere 4s;');
		});

		it('renames vendor-prefixed keyframes and animation properties', () => {
			const { css, hash } = compile_keyframes(
				`@-webkit-keyframes fade ${frames}
				.a { -webkit-animation: fade 1s; -webkit-animation-name: fade; }`,
			);
			expect(css).toContain(`@-webkit-keyframes ${hash}-fade {`);
			expect(css).toContain(`-webkit-animation: ${hash}-fade 1s;`);
			expect(css).toContain(`-webkit-animation-name: ${hash}-fade;`);
		});

		it('moves an at-rule a style rule cannot hold out of the rules around it', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.box {
								color: red;
								@keyframes fade ${frames}
								animation: fade 1s;
								@media print {
									.tag {
										@font-face { font-family: x; }
									}
								}
							}
						</style>
						<div ${attr}="box"><i ${attr}="tag" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			const plain = css.replace(/\s+/g, ' ');
			// Before the outermost rule, in the @media it was in; CSS drops a
			// @keyframes or @font-face nested in a style rule.
			expect(plain).toContain(
				`@keyframes ${hash}-fade { from { opacity: 0; } to { opacity: 1; } } @media print { @font-face { font-family: x; } } .box.${hash} {`,
			);
			expect(plain).toContain(
				`.box.${hash} { color: red; animation: ${hash}-fade 1s; @media print { .tag.${hash} { } } }`,
			);
		});

		it('reads a @keyframes name in any case', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							@keyframes -global-fade { from { opacity: 0; } to { opacity: 0; } }
							.c { @KEYFRAMES fade { from { opacity: 1; } to { opacity: 1; } } animation: fade 1s; }
						</style>
						<div ${attr}="c" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			// Scoped, with its frames, so it can't replace the global fade.
			expect(css).toContain(`@KEYFRAMES ${hash}-fade { from { opacity: 1; } to { opacity: 1; } }`);
			expect(css).toContain(`animation: ${hash}-fade 1s;`);
			expect(css).not.toContain('(unused)');
		});

		it('handles names that are also Object.prototype keys', () => {
			const { css, hash } = compile_keyframes(
				`@keyframes "constructor" ${frames} @keyframes __proto__ ${frames}
				.a { animation: constructor 1s, "toString" 2s, __proto__ 3s, hasOwnProperty 4s; }`,
			);
			expect(css).toContain(`@keyframes "${hash}-constructor" {`);
			expect(css).toContain(`@keyframes ${hash}-__proto__ {`);
			expect(css).toContain(
				`animation: ${hash}-constructor 1s, "toString" 2s, ${hash}-__proto__ 3s, hasOwnProperty 4s;`,
			);
		});

		it('scopes a rule with an animation that matches nothing', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							@keyframes fade ${frames}
							.box { animation: fade 1s; }
							.none { color: red; animation: fade 1s; }
							.box .none { animation-name: fade; }
							.none, .box { animation: fade 2s; }
							.none { color: blue; }
						</style>
						<div ${attr}="box" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`.box.${hash} { animation: ${hash}-fade 1s; }`);
			// Kept, as before, but no longer unscoped: these matched every .none on
			// the page.
			expect(css).toContain(`.none.${hash} { color: red; animation: ${hash}-fade 1s; }`);
			expect(css).toContain(`.box.${hash} .none:where(.${hash}) { animation-name: ${hash}-fade; }`);
			expect(css).toContain(`.none.${hash}, .box.${hash} { animation: ${hash}-fade 2s; }`);
			// Without an animation, a rule that matches nothing is pruned.
			expect(css).toContain('/* (unused) .none { color: blue; }*/');
		});

		it('scopes a rule with an animation as matched when an element after the first matches it', () => {
			const { css, cssHash } = compile(
				`export function Spinner() @{
					<>
						<style>
							@keyframes spin ${frames}
							:root .icon { animation: spin 1s infinite; }
							.icon { animation: none; color: gray; }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			// The <div> doesn't match :root .icon, the <i> does: the rule keeps the
			// specificity a match gives it, so it still wins over .icon.
			expect(css).toContain(`:root .icon.${hash} { animation: ${hash}-spin 1s infinite; }`);
			expect(css).toContain(`.icon.${hash} { animation: none; color: gray; }`);
		});

		it('gives a rule with an animation that matches nothing the specificity a match gives it', () => {
			const { css, cssHash } = compile(
				`export function Spinner() @{
					<>
						<style>
							@keyframes spin ${frames}
							:root .spinning { animation: spin 1s infinite; }
							:host .wrap .spinning { animation: spin 2s infinite; }
							.spinning { animation: none; }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			// No element has .spinning: as for a match, :root and :host take no
			// hash and leave the class to the next compound, so the rule still wins
			// over .spinning.
			expect(css).toContain(`:root .spinning.${hash} { animation: ${hash}-spin 1s infinite; }`);
			expect(css).toContain(
				`:host .wrap.${hash} .spinning:where(.${hash}) { animation: ${hash}-spin 2s infinite; }`,
			);
		});

		it('keeps the arguments of a :not() or a :global(...) compound in an animation rule as written', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:global(.x):not(.zz) .k { animation: a 1s; }
							:global(.x):has(.zz) { animation: a 1s; }
							:root:not(.zz) { animation: a 1s; }
							:is(.k, #never) { animation: a 1s; }
							:is(.zz, #never) { animation: a 1s; }
						</style>
						<i ${attr}="k" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`.x:not(.zz) .k.${hash} { animation: a 1s; }`);
			expect(css).toContain('.x:has(.zz) { animation: a 1s; }');
			expect(css).toContain(':root:not(.zz) { animation: a 1s; }');
			// An argument of a selector that matched stays as the pruner left it;
			// a selector no element matched is scoped as matched, arguments too.
			expect(css).toContain(`:is(.k.${hash}, #never) { animation: a 1s; }`);
			expect(css).toContain(`:is(.zz.${hash}, #never.${hash}) { animation: a 1s; }`);
		});
	});

	describe(`[${name}] style themes and apply`, () => {
		it('exposes $class first on every assigned block', () => {
			const { code, cssHash } = compile(
				`export function App() @{
					const styles = <style>
						.card { margin: 5px; }
						.title { color: red; }
					</style>;
					<div ${classAttrName}={styles.card} />
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(code).toContain(`'$class': '${hash}'`);
			expect(code).toContain(`'card': '${hash} card'`);
			expect(code.indexOf("'$class'")).toBeLessThan(code.indexOf("'card'"));
			expect(code).toContain(`'title': '${hash} title'`);
		});

		it('defines a .__proto__ class entry as an own property of the theme', () => {
			const { code, css } = compile(
				`export const theme = <style>
					.__proto__ { color: red; }
					.card { color: blue; }
				</style>;`,
				'App.tsrx',
			);

			const hash = hash_for_selector(css, '__proto__');
			// A literal `'__proto__'` key would set the prototype instead.
			expect(code).toContain(`['__proto__']: '${hash} __proto__'`);
			const literal = /export const theme = (\{[\s\S]*?\});/.exec(code)?.[1];
			const theme = new Function(`return ${literal}`)();
			expect(Object.hasOwn(theme, '__proto__')).toBe(true);
			expect(theme.__proto__).toBe(`${hash} __proto__`);
			expect(theme.card).toBe(`${hash} card`);
			expect(Object.getPrototypeOf(theme)).toBe(Object.prototype);
		});

		it('exposes hexadecimal class escapes under their decoded names', () => {
			// `\31 ` is one escape for the digit 1; its space ends the escape and
			// is not a descendant combinator.
			const { code, css } = compile(
				String.raw`export const theme = <style>
					.\31 23 { color: red; }
					.\31 { color: blue; }
					.\E9t\E9  { color: green; }
				</style>;`,
				'App.tsrx',
			);

			const hash = /\.\\31 23\.(tsrx-[0-9a-f]+)/.exec(css)?.[1];
			expect(hash).toBeDefined();
			expect(code).toContain(`'123': '${hash} 123'`);
			expect(code).toContain(`'1': '${hash} 1'`);
			expect(code).toContain(`'été': '${hash} été'`);
			expect(code).not.toContain(`'31'`);
		});

		it('composes $class from applied same-module themes, own hash last', () => {
			const { code, css } = compile(
				`const base = <style>.x { color: red; }</style>;
				const accent = <style apply={base}>.y { color: blue; }</style>;
				export const theme = <style apply={accent}>.z { color: green; }</style>;`,
				'App.tsrx',
			);

			const base = hash_for_selector(css, 'x');
			const accent = hash_for_selector(css, 'y');
			const theme = hash_for_selector(css, 'z');
			expect(code).toContain(`'$class': '${base}'`);
			expect(code).toContain(`'$class': '${base} ${accent}'`);
			expect(code).toContain(`'$class': '${base} ${accent} ${theme}'`);
			// Own class entries carry only the own hash.
			expect(code).toContain(`'z': '${theme} z'`);
		});

		it('keeps imported themes as runtime $class references', () => {
			const { code, css } = compile(
				`import { base } from './base.tsrx';
				import * as themes from './themes.tsrx';
				export const theme = <style apply={[base, themes.dark]}>.y { color: blue; }</style>;`,
				'App.tsrx',
			);

			const own = hash_for_selector(css, 'y');
			expect(code).toContain(`'$class': base.$class + ' ' + themes.dark.$class + ' ${own}'`);
		});

		it('folds static and runtime apply entries into one expression', () => {
			const { code, css } = compile(
				`import { remote } from './remote.tsrx';
				const local = <style>.l { color: red; }</style>;
				export const theme = <style apply={[local, remote]}>.t { color: blue; }</style>;`,
				'App.tsrx',
			);

			const local = hash_for_selector(css, 'l');
			const own = hash_for_selector(css, 't');
			expect(code).toContain(`'$class': '${local} ' + remote.$class + ' ${own}'`);
		});

		it('gives a body-less apply block a $class only', () => {
			const { code, css, cssHash } = compile(
				`import { a, b } from './themes.tsrx';
				export const bundle = <style apply={[a, b]} />;`,
				'App.tsrx',
			);

			expect(code).toContain("export const bundle = { '$class': a.$class + ' ' + b.$class };");
			expect(css).toBe('');
			expect(cssHash).toBeNull();
		});

		it('rfc1-apply-self-closed: stamps the theme on every element of the scope without an own hash', () => {
			const { code, css, cssHash } = compile(
				`export const theme = <style>div { color: black; }</style>;
				export function App() @{
					<>
						<style apply={theme} />
						<div ${attr}="a">{'a'}</div>
						<p ${attr}="b"><span ${attr}="c">{'c'}</span></p>
					</>
				}`,
				'App.tsrx',
			);

			const theme_hash = hashes_of(cssHash)[0];
			expect(hashes_of(cssHash)).toEqual([theme_hash]);
			expect(css).toContain(`div.${theme_hash} { color: black; }`);
			expect(class_of(code, 'a')).toBe(`a ${theme_hash}`);
			expect(class_of(code, 'b')).toBe(`b ${theme_hash}`);
			expect(class_of(code, 'c')).toBe(`c ${theme_hash}`);
			expect(code).not.toContain('<style');
		});

		it('rfc1-opening-example: theme, scope, and nested scope produce the RFC class table and CSS order', () => {
			const { code, css, cssHash } = compile(
				`export const theme = <style>
					div { color: black; }
					.dark { color: white; }
				</style>;

				export function Panel() @{
					<>
						<style apply={theme} />
						<span ${classAttrName}={theme.dark}>{'x'}</span>
						<div ${attr}="outer">
							@{
								<>
									<style>div { font-weight: bold; }</style>
									<div ${attr}="inner">{'y'}</div>
								</>
							}
						</div>
						<style>div { color: purple; }</style>
					</>
				}`,
				'App.tsrx',
			);

			const [theme_hash, scope_a, scope_b] = hashes_of(cssHash);
			expect(scope_b).toBeDefined();
			// CSS order: theme → scope A → nested scope B.
			expect(css.indexOf(`.dark.${theme_hash}`)).toBeLessThan(css.indexOf('color: purple'));
			expect(css.indexOf('color: purple')).toBeLessThan(css.indexOf('font-weight: bold'));
			// Class table: own classes, scope hashes outer→inner, then the theme.
			expect(code).toContain(
				`${classAttrName}=${joined_class_value(classJoin, 'theme.dark', `"${scope_a} ${theme_hash}"`)}`,
			);
			expect(class_of(code, 'outer')).toBe(`outer ${scope_a} ${theme_hash}`);
			expect(class_of(code, 'inner')).toBe(`inner ${scope_a} ${scope_b} ${theme_hash}`);
		});

		it('shares the scope hash between an apply block with a body and its siblings', () => {
			const { code, css, cssHash } = compile(
				`const theme = <style>.t { color: red; }</style>;
				export function App() @{
					<>
						<style apply={theme}>.a { color: blue; }</style>
						<style>.b { color: green; }</style>
						<div ${attr}="a">{'a'}</div>
						<div ${attr}="b">{'b'}</div>
					</>
				}`,
				'App.tsrx',
			);

			const theme_hash = hash_for_selector(css, 't');
			const scope = hash_for_selector(css, 'a');
			expect(hash_for_selector(css, 'b')).toBe(scope);
			expect(hashes_of(cssHash)).toEqual([theme_hash, scope]);
			expect(class_of(code, 'a')).toBe(`a ${scope} ${theme_hash}`);
			expect(class_of(code, 'b')).toBe(`b ${scope} ${theme_hash}`);
		});

		it('combines two apply blocks in one scope in source order', () => {
			const { code, css } = compile(
				`const one = <style>.one { color: red; }</style>;
				const two = <style>.two { color: blue; }</style>;
				export function App() @{
					<>
						<style apply={one} />
						<style apply={two} />
						<div ${attr}="a">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			expect(class_of(code, 'a')).toBe(
				`a ${hash_for_selector(css, 'one')} ${hash_for_selector(css, 'two')}`,
			);
		});

		it('stamps imported themes as runtime reads after every scope hash', () => {
			const { code, css } = compile(
				`import { theme } from './theme.tsrx';
				export function App({ active }: { active: boolean }) @{
					<>
						<style apply={theme} />
						<style>.a { color: red; }</style>
						<div ${attr}="a">{'a'}</div>
						<p ${classAttrName}={active ? 'on' : 'off'}>
							@{
								<>
									<style>.n { color: blue; }</style>
									<b ${attr}="n">{'n'}</b>
								</>
							}
						</p>
					</>
				}`,
				'App.tsrx',
			);

			const scope = hash_for_selector(css, 'a');
			const nested = hash_for_selector(css, 'n');
			expect(code).toContain(`\`a ${scope} \${theme.$class}\``);
			expect(code).toContain(`\`\${active ? 'on' : 'off'} ${scope} \${theme.$class}\``);
			expect(code).toContain(`\`n ${scope} ${nested} \${theme.$class}\``);
			expect(code).not.toContain('`${`');
		});

		it('rfc1-exported-theme: an exported block keeps element and descendant selectors', () => {
			const { code, css, cssHash } = compile(
				`export const theme = <style>
					div { color: red; }
					.card .title { font-weight: bold; }
					.card { padding: 0; }
				</style>;`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).not.toContain('(unused)');
			expect(css).toContain(`div.${hash} { color: red; }`);
			expect(css).toContain(`.card.${hash} .title:where(.${hash}) { font-weight: bold; }`);
			expect(code).toContain(`'$class': '${hash}'`);
			expect(code).toContain(`'card': '${hash} card'`);
		});

		it('keeps every selector of an applied local block', () => {
			const { css } = compile(
				`const theme = <style>
					div { color: red; }
					.x { color: blue; }
				</style>;
				export function App() @{ <><style apply={theme} /><div>{'a'}</div></> }`,
				'App.tsrx',
			);

			expect(css).not.toContain('(unused)');
		});

		it('keeps every selector of an unexported, unapplied assigned block', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					const styles = <style>
						div { color: red; }
						.card { color: green; }
					</style>;
					<div ${classAttrName}={styles.card} />
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).not.toContain('(unused)');
			expect(css).toContain(`div.${hash} { color: red; }`);
		});

		it('resolves apply through lexical scope to a block declared in the component body', () => {
			const { code, css } = compile(
				`export function App() @{
					const local = <style>.l { color: red; }</style>;
					<>
						<style apply={local} />
						<div ${attr}="a">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			expect(class_of(code, 'a')).toBe(`a ${hash_for_selector(css, 'l')}`);
		});

		it('emits a theme declared in the component body before the scope that applies it', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					const local = <style>.l { color: red; }</style>;
					<>
						<style apply={local}>.a { color: blue; }</style>
						<div ${attr}="a">{'a'}</div>
					</>
				}`,
				'App.tsrx',
			);

			expect(hashes_of(cssHash)).toEqual([
				hash_for_selector(css, 'l'),
				hash_for_selector(css, 'a'),
			]);
		});

		it('scopes an assigned @{} block: a theme in its setup applies to its fragment', () => {
			const { code, css, cssHash } = compile(
				`const something = @{
					const theme = <style>.dark { color: white; }</style>;
					<>
						<style apply={theme}>.card { color: red; }</style>
						<div ${attr}="card">{'x'}</div>
					</>
				};
				export function App() @{
					<section>{something}</section>
				}`,
				'App.tsrx',
			);

			const theme = hash_for_selector(css, 'dark');
			const scope = hash_for_selector(css, 'card');
			expect(hashes_of(cssHash)).toEqual([theme, scope]);
			expect(code).toContain(`'$class': '${theme}'`);
			expect(class_of(code, 'card')).toBe(`card ${scope} ${theme}`);
			expect(code).not.toContain('<style');
		});

		it('scopes an assigned @{} block inside a component with a self-closed apply', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					const panel = @{
						const local = <style>.l { color: blue; }</style>;
						<>
							<style apply={local} />
							<p ${attr}="p">{'p'}</p>
						</>
					};
					<>
						<style>.outer { color: red; }</style>
						<section ${attr}="outer">{panel}</section>
					</>
				}`,
				'App.tsrx',
			);

			const local = hash_for_selector(css, 'l');
			const outer = hash_for_selector(css, 'outer');
			// The assigned block is setup code of the component scope: its own
			// sheet emits at its declaration, before the component's scope group.
			expect(hashes_of(cssHash)).toEqual([local, outer]);
			expect(class_of(code, 'p')).toBe(`p ${local}`);
			expect(class_of(code, 'outer')).toBe(`outer ${outer}`);
		});

		it('rfc1-class-opt-in: reading theme.$class keeps every selector and applies only to opting elements', () => {
			const { code, css, cssHash } = compile(
				`function Card({ parentClass }: { parentClass: string }) @{
					<>
						<style>.local { padding: 0; }</style>
						<article ${classAttrName}={\`local \${parentClass}\`}>
							<h2 ${classAttrName}={parentClass}>{'title'}</h2>
						</article>
					</>
				}
				export function App() @{
					const theme = <style>
						div { color: blue; }
						.card { color: red; }
					</style>;
					<>
						<Card parentClass={theme.$class} />
						<div ${classAttrName}={theme.$class}>{'opted in'}</div>
						<div ${classAttrName}={theme.card}>{'card'}</div>
						<p>{'untouched'}</p>
					</>
				}`,
				'App.tsrx',
			);

			const local = hash_for_selector(css, 'local');
			const theme = hashes_of(cssHash).find((hash) => hash !== local);
			// Reading $class makes the local block a theme: no selector is pruned.
			expect(css).not.toContain('(unused)');
			expect(css).toContain(`div.${theme} { color: blue; }`);
			expect(code).toContain(`'$class': '${theme}'`);
			// Only the elements that read $class carry the theme hash; the
			// untouched sibling and the class-map entry stay as authored.
			expect(code).toContain(`${classAttrName}={theme.$class}`);
			expect(code).toContain(`${classAttrName}={theme.card}`);
			expect(code).toMatch(/<p>\{'untouched'\}<\/p>/);
			// The child stamps the passed class ahead of its own scope hash.
			expect(code).toContain(
				`<article ${classAttrName}={\`\${\`local \${parentClass}\`} ${local}\`}>`,
			);
			expect(code).toContain(
				`<h2 ${classAttrName}=${joined_class_value(classJoin, 'parentClass', `"${local}"`)}>`,
			);
		});

		it('keeps every selector however $class leaves the block', () => {
			const block = '<style>div { color: red; }</style>';
			for (const source of [
				`const theme = ${block};
				const { $class: cls } = theme;
				export function App() { return <div ${classAttrName}={cls}>{'a'}</div>; }`,
				`const theme = ${block};
				const alias = theme;
				export function App() { return <div ${classAttrName}={alias.$class}>{'a'}</div>; }`,
				`const themes = { red: ${block} };
				export function App() { return <div ${classAttrName}={themes.red.$class}>{'a'}</div>; }`,
				`const themes = [${block}];
				export function App() {
					return <>{themes.map((t) => <div ${classAttrName}={t.$class}>{'a'}</div>)}</>;
				}`,
				`function Card({ theme }: { theme: { $class: string } }) {
					return <div ${classAttrName}={theme.$class}>{'a'}</div>;
				}
				const theme = ${block};
				export function App() { return <Card theme={theme} />; }`,
				`function getTheme() { const theme = ${block}; return theme; }
				export function App() { return <div ${classAttrName}={getTheme().$class}>{'a'}</div>; }`,
				`const theme = ${block};
				export function App() { return <div ${classAttrName}={theme!.$class}>{'a'}</div>; }`,
			]) {
				const { css, cssHash } = compile(source, 'App.tsrx');

				expect(css, source).not.toContain('(unused)');
				expect(css, source).toContain(`div.${hashes_of(cssHash)[0]} { color: red; }`);
			}
		});

		it('includes $class in the class map handed to a style ref', () => {
			const { code, cssHash } = compile(
				`export function App() @{
					let classes;
					<>
						<div ${attr}="a">{'a'}</div>
						<style ref={classes}>.a { color: red; }</style>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(code).toContain(`'$class': '${hash}'`);
			expect(code).toContain(`'a': '${hash} a'`);
		});
	});

	describe(`[${name}] :global selectors`, () => {
		it('puts a type selector that a :global(...) after the start of a compound holds in an :is()', () => {
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				// Dropping the wrapper ran the type selector into what came before it.
				['.icon:global(i)', (hash) => `.icon.${hash}:is(i) {`],
				[':root:global(html)', () => ':root:is(html) {'],
				['.wrap:global(div.x) .icon', (hash) => `.wrap.${hash}:is(div).x .icon:where(.${hash}) {`],
				['.wrap:global(*)', (hash) => `.wrap.${hash}:is(*) {`],
				['.wrap:global(div::before)', (hash) => `.wrap.${hash}:is(div)::before {`],
				['.wrap:not(.x:global(div))', (hash) => `.wrap.${hash}:not(.x:where(.${hash}):is(div)) {`],
				['.wrap { &:global(div)', (hash) => `.wrap.${hash} { &:is(div) {`],
				// A :global(...) after the first one of a global compound is dropped too.
				[':global(div):global(.x)', () => 'div.x {'],
				[':global(.x):global(div)', () => '.x:is(div) {'],
				// The parser reads n, odd and even there as an Nth, a type selector too.
				[':global(.x):global(odd)', () => '.x:is(odd) {'],
				// At the start of its compound, holding no type selector, or with a
				// combinator first, which no :is() can hold, it is dropped.
				['.icon:global(.x)', (hash) => `.icon.${hash}.x {`],
				['.wrap:global(> i)', (hash) => `.wrap.${hash}> i {`],
				['.wrap:global(+n)', (hash) => `.wrap.${hash}+n {`],
				['.wrap:global(n-1)', (hash) => `.wrap.${hash}:is(n-1) {`],
				// A global block prunes nothing, so its selectors get the :is() too, as
				// do the arguments of a compound with a bare :global.
				[':global { .x:global(div)', () => '.x:is(div) {'],
				['.wrap:global:is(.missing:global(div))', (hash) => `.wrap.${hash}:is(.missing:is(div)) {`],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }${selector.includes(' {') ? ' }' : ''}`;
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap x"><i ${attr}="icon x" /></div>
						</>
					}`,
					'App.tsrx',
				);
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}
		});

		it('puts a type selector after a :global(...) in an :is()', () => {
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				// Dropping the wrapper ran the type selector into what came before it:
				// `.xdiv`, a class, or `.x*.icon`, which is invalid.
				[':global(.x)div', (hash) => `.x:is(div).${hash} {`],
				['.wrap:global(.x)div .icon', (hash) => `.wrap.x:is(div).${hash} .icon:where(.${hash}) {`],
				[':global(.x)i.icon', (hash) => `.x:is(i).icon.${hash} {`],
				[':global(.x)*.icon', (hash) => `.x:is(*).icon.${hash} {`],
				[':global([data-x])div', (hash) => `[data-x]:is(div).${hash} {`],
				// So does a name the parser reads as an Nth in an argument, and one in a
				// compound that is global whole.
				[':is(:global(.x)odd)', (hash) => `:is(.x:is(odd).${hash}) {`],
				[':global:global(.x)div', () => '.x:is(div) {'],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap x"><i ${attr}="icon x" /></div>
						</>
					}`,
					'App.tsrx',
				);
				expect(theme.css, selector).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}
		});

		it('drops the whitespace around the argument of a :global(...) with its parentheses', () => {
			const NBSP = String.fromCharCode(0xa0);
			const CR = String.fromCharCode(13);
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				// Whitespace at the edges of the argument is no combinator, but it was
				// one in the output once the parentheses were gone: `.wrap .x.icon`.
				['.wrap:global( .x).icon', (hash) => `.wrap.x.icon.${hash} {`],
				['.wrap:global(.x ).icon', (hash) => `.wrap.x.icon.${hash} {`],
				['.wrap:global(\t.x\n)', (hash) => `.wrap.${hash}.x {`],
				['.wrap :global( .x )', (hash) => `.wrap.${hash} .x {`],
				['.wrap:global( div ).icon', (hash) => `.wrap:is(div).icon.${hash} {`],
				// A comment stays, with no whitespace around it, which makes it none.
				[
					'.wrap:global( /* c */ .x /* d */ ).icon',
					(hash) => `.wrap/* c */.x/* d */.icon.${hash} {`,
				],
				// A hex escape at the end of the argument would take the space after
				// the `)` as its own, which joined the compounds: `.wrap.\31 .icon`.
				['.wrap:global(.\\31) .icon', (hash) => `.wrap.${hash}.\\31  .icon:where(.${hash}) {`],
				['.wrap:global(.\\31):hover', (hash) => `.wrap.${hash}.\\31 :hover {`],
				// So did a space that dropping a bare :global exposed.
				[':global(.\\31):global :global(.x)', () => '.\\31  .x {'],
				// One that ends with its own space keeps it, and one that a comment,
				// the `)` of an :is() or the arguments of a pseudo-element end gets none.
				['.wrap:global(.\\31 ).icon', (hash) => `.wrap.\\31 .icon.${hash} {`],
				[':global(.\\31/**/) :global.x', () => '.\\31/**/.x {'],
				[':global(.a):global(\\64) :global.x', () => '.a:is(\\64).x {'],
				[':global(::slotte\\64(.x)) :global::before', () => '::slotte\\64(.x)::before {'],
				// CSS reads CRLF as one newline: a CR that ends the escape met an LF
				// after the `)` once the whitespace between them was gone, and the
				// escape took both, which joined the compounds (`.wrap.\31<CR><LF>.icon`).
				// The CR is written as a space, which ends the escape as well.
				[
					`.wrap:global(.\\31${CR} )\n.icon`,
					(hash) => `.wrap.${hash}.\\31 \n.icon:where(.${hash}) {`,
				],
				[
					`.wrap:global(.\\31${CR}\t)\n.icon`,
					(hash) => `.wrap.${hash}.\\31 \n.icon:where(.${hash}) {`,
				],
				[
					`.wrap:global(.\\31${CR})\n.icon`,
					(hash) => `.wrap.${hash}.\\31 \n.icon:where(.${hash}) {`,
				],
				[
					`.wrap:global(.\\31${CR})\n\n.icon`,
					(hash) => `.wrap.${hash}.\\31 \n\n.icon:where(.${hash}) {`,
				],
				// A space or a CRLF that ends it needs none.
				['.wrap:global(.\\31 )\n.icon', (hash) => `.wrap.${hash}.\\31 \n.icon:where(.${hash}) {`],
				[
					`.wrap:global(.\\31${CR}\n )${CR}\n.icon`,
					(hash) => `.wrap.${hash}.\\31${CR}\n${CR}\n.icon:where(.${hash}) {`,
				],
				// The same goes for an LF that dropping a bare :global brings next to
				// the CR. A space for the `)` instead would be a combinator where a bare
				// :global takes the LF before it away (`:global(.\31<CR>)<LF>:global.x`).
				[
					`.wrap:global(.\\31${CR}):global\n.icon`,
					(hash) => `.wrap.${hash}.\\31 \n.icon:where(.${hash}) {`,
				],
				[`:global(.\\31${CR}) :global\n:global(.x)`, () => '.\\31 \n.x {'],
				[`:global.\\31${CR} :global\n:global(.x)`, () => '.\\31 \n.x {'],
				[`:global(.\\31${CR})\n:global.x`, () => '.\\31 .x {'],
				[`:global(.a):global(\\64${CR})\n:global.x`, () => '.a:is(\\64 ).x {'],
				// Not a CR right after a `\`, which CSS reads as no escape: a space
				// would make one.
				[`:global#a\\${CR} :global.x`, () => `#a\\${CR}.x {`],
				// A bare :global dropped from the end of a compound that takes no hash
				// left a hex escape before it next to the whitespace after it, which the
				// escape took as its own, and the combinator with it
				// (`:global.wrap.\31:global<LF>.icon` gave `.wrap.\31<LF>.icon`, one
				// compound). A space in its place ends the escape.
				[`:global.wrap.\\31:global\n.icon`, () => '.wrap.\\31 \n.icon {'],
				[':global.wrap.\\31:global .icon', () => '.wrap.\\31  .icon {'],
				[`:global.wrap.\\31:global${CR}\n.icon`, () => `.wrap.\\31 ${CR}\n.icon {`],
				[':global.wrap.\\000031:global\f.icon', () => '.wrap.\\000031 \f.icon {'],
				[`:global .wrap.\\31:global\n.icon`, () => ' .wrap.\\31 \n.icon {'],
				[':global.wrap.\\31:global.icon', () => '.wrap.\\31.icon {'],
				[':global.wrap.\\31 :global\n.icon', () => '.wrap.\\31 \n.icon {'],
				// Also after a run of bare :globals, and after a pseudo-class in a scoped
				// compound, whose hash goes before it; not where the `)` of an `:is()`
				// around a type selector ends the escape.
				[':global.wrap.\\31:global:global .icon', () => '.wrap.\\31  .icon {'],
				[
					'.wrap:hove\\72:global .icon',
					(hash) => `.wrap.${hash}:hove\\72  .icon:where(.${hash}) {`,
				],
				[':global:global(.wrap)di\\76:global :global.icon', () => '.wrap:is(di\\76).icon {'],
				// And where the descendant combinator before a bare :global is dropped
				// with it, comments and all: the escape meets the whitespace after it
				// (`.wrap.\62<comment> :global .icon` gave `.wrap.\62 .icon`). A scoped
				// compound's hash ends the escape there too.
				[':global.wrap.\\62/**/ :global .icon', () => '.wrap.\\62  .icon {'],
				[':global.wrap.\\62:global/**/ :global .icon', () => '.wrap.\\62  .icon {'],
				[':global.wrap.\\62/**/\n:global:global .icon', () => '.wrap.\\62  .icon {'],
				[':global.wrap.\\62/**/ :global :global .icon', () => '.wrap.\\62  .icon {'],
				['.wra\\70/**/ :global .icon', (hash) => `.wra\\70.${hash} .icon {`],
				['.wra\\70:hove\\72/**/ :global .icon', (hash) => `.wra\\70.${hash}:hove\\72  .icon {`],
				// Whitespace that CSS reads as part of a name, which the parser skips,
				// stays as written, with what is around it.
				[`.wrap:global( ${NBSP}.x)`, (hash) => `.wrap.${hash} ${NBSP}.x {`],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap x icon"><i ${attr}="icon x" /></div>
						</>
					}`,
					'App.tsrx',
				);
				expect(theme.css, selector).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}
		});

		it('keeps the combinator after an escape before a bare :global in a rule with &', () => {
			// A nested `&` takes no hash, so the space goes in the :global's place;
			// an `&` for a `@scope`'s root takes one, which ends the escape.
			/** @type {Array<[string, (hash: string) => string]>} */
			const cases = [
				[
					'.wrap { &.\\31:global .icon { color: red; } }',
					(/** @type {string} */ hash) => `&.\\31  .icon.${hash} {`,
				],
				[
					'@scope (.wrap) { &.\\31:global .icon { color: red; } }',
					(/** @type {string} */ hash) => `&.\\31.${hash} .icon:where(.${hash}) {`,
				],
			];
			for (const [rule, expected] of cases) {
				const { css, cssHash } = compile(
					`export const theme = <style>${rule}</style>;`,
					'App.tsrx',
				);
				expect(css, rule).toContain(expected(hashes_of(cssHash)[0]));
			}
			// A bare :global after the whitespace joins the compounds, and the hash
			// ends the escape.
			const { css, cssHash } = compile(
				`export const theme = <style>.wrap.\\31:global :global.icon { color: red; }</style>;`,
				'App.tsrx',
			);
			expect(css).toContain(`.wrap.\\31.${hashes_of(cssHash)[0]}.icon {`);
		});

		it('reads a custom property whose value holds {} blocks', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.a { --x: { a: b; c }; color: red; .b { color: blue } }
						</style>
						<div ${attr}="a"><i ${attr}="b" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(
				`.a.${hash} { --x: { a: b; c }; color: red; .b.${hash} { color: blue } }`,
			);
		});

		it("reads a @property's initial-value that is a {} block", () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							@property --x { syntax: "*"; inherits: false; initial-value: { a }; }
							.a { color: red; }
						</style>
						<div ${attr}="a" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			// It was TSRX3013, read as a nested rule.
			expect(css).toContain(
				'@property --x { syntax: "*"; inherits: false; initial-value: { a }; }',
			);
			expect(css).toContain(`.a.${hash} { color: red; }`);
		});

		it("reads a @property's initial-value that holds a {} block and more", () => {
			for (const value of ['{a} b', 'b {a}', '{a}{b}', 'foo(){}']) {
				const property = `@property --x { syntax: "*"; inherits: false; initial-value: ${value}; }`;
				const { css, cssHash } = compile(
					`export function App() @{
						<>
							<style>
								${property}
								.a { color: red; }
							</style>
							<div ${attr}="a" />
						</>
					}`,
					'App.tsrx',
				);
				// It was TSRX3013, though browsers register the value.
				expect(css, value).toContain(property);
				expect(css, value).toContain(`.a.${hashes_of(cssHash)[0]} { color: red; }`);
			}
		});

		it('reads a declaration name with escapes, or comments before its colon, as CSS does', () => {
			const B = String.fromCharCode(92);
			// Each was TSRX3013, though browsers read the declaration: a custom
			// property (a hex escape takes the space after it, `--x\61 b` is
			// `--xab`) whose value is a block or empty, an escaped `initial-value`,
			// and a `@function`'s empty `result`.
			for (const declarations of [
				`--x${B}61 b: { a; b }; color: red;`,
				'--x/**/: { a; b }; color: red;',
				`${B}--x: {a}; color: red;`,
				`${B}--x: ; color: red;`,
			]) {
				const { css, cssHash } = compile(
					`export function App() @{
						<>
							<style>.a { ${declarations} }</style>
							<div ${attr}="a" />
						</>
					}`,
					'App.tsrx',
				);
				expect(css, declarations).toContain(`.a.${hashes_of(cssHash)[0]} { ${declarations} }`);
			}
			for (const rule of [
				`@property --x { syntax: "*"; inherits: false; initial-v${B}61lue: {a} b; }`,
				'@function --e() { result: ; }',
			]) {
				const { css } = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				expect(css, rule).toContain(rule);
			}
		});

		it('global-forms: :global leaves the wrapped part unscoped and scopes the rest of the selector', () => {
			const { code, css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:global(.toast) { position: fixed; }
							.card :global(.note) { color: gray; }
							:global(.theme-dark) .card { background: black; }
							:global([data-theme='dark']) .card { color: white; }
							.card:global(.is-open) { border-color: blue; }
							.card :global(.a) :global(.b) { margin: 0; }
							.card .title { font-weight: bold; }
							:global { .banner { top: 0; } body { margin: 0; } }
							.card { :global { .tag { color: blue; } .pill { color: green; } } }
							.card { :global(.chip) { color: teal; } }
							.card { .title { color: black; } }
						</style>
						<div ${attr}="card"><h2 ${attr}="title">{'t'}</h2></div>
					</>
				}`,
				'App.tsrx',
			);

			const [hash] = hashes_of(cssHash);
			expect(class_of(code, 'card')).toBe(`card ${hash}`);
			const plain_css = css.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ');
			// Bare: a page-wide rule with no hash at all.
			expect(css).toContain('.toast { position: fixed; }');
			expect(css).not.toContain(`.toast.${hash}`);
			// Prefixed: the scoped compound keeps its hash, the global part gets none.
			expect(css).toContain(`.card.${hash} .note { color: gray; }`);
			// Leading: only the author's own element is scoped.
			expect(css).toContain(`.theme-dark .card.${hash} { background: black; }`);
			expect(css).toContain(`[data-theme='dark'] .card.${hash} { color: white; }`);
			// Compound: the hash goes between the scoped class and the global one.
			expect(css).toContain(`.card.${hash}.is-open { border-color: blue; }`);
			// Several trailing :global parts chain.
			expect(css).toContain(`.card.${hash} .a .b { margin: 0; }`);
			// Specificity baseline: only the first compound carries the hash class;
			// later compounds get :where(.<hash>), which adds none.
			expect(css).toContain(`.card.${hash} .title:where(.${hash}) { font-weight: bold; }`);
			// Block form: the wrapper is left behind as a comment and everything
			// inside it is unscoped.
			expect(css).toMatch(/\/\*\s*:global \{\s*\*\//);
			expect(plain_css).toContain('.banner { top: 0; }');
			expect(plain_css).toContain('body { margin: 0; }');
			expect(css).not.toContain(`.banner.${hash}`);
			// Nested under a scoped rule, both forms reach only below .card.
			expect(plain_css).toContain(
				`.card.${hash} { .tag { color: blue; } .pill { color: green; } }`,
			);
			expect(plain_css).toContain(`.card.${hash} { .chip { color: teal; } }`);
			// Plain nesting scopes both parts.
			expect(plain_css).toContain(`.card.${hash} { .title.${hash} { color: black; } }`);
			expect(css).not.toContain('(unused)');
		});

		it('comments out a rule whose group rules hold nothing the output keeps', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.p { @media print { .y {} } }
							.p { @supports (display: grid) { .none { color: red; } } }
							.p { @media print { @supports (display: grid) {} } }
							.p { @media print { color: red; } }
							.p { @media print { .k { color: blue; } } }
							.p { @m\\65 dia print { .y {} } }
							.p { @media print { @layer base {} } }
							.p { @layer base {} }
							.p { @media all { @keyframes k {} } }
							.p { @media all { @-webkit-keyframes w {} } }
						</style>
						<div ${attr}="p"><i ${attr}="k" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain('/* (empty) .p { @media print { .y {} } }*/');
			expect(css).toContain(
				'/* (empty) .p { @supports (display: grid) { .none { color: red; } } }*/',
			);
			expect(css).toContain('/* (empty) .p { @media print { @supports (display: grid) {} } }*/');
			expect(css).toContain(`.p.${hash} { @media print { color: red; } }`);
			expect(css).toContain(`.p.${hash} { @media print { .k.${hash} { color: blue; } } }`);
			expect(css).toContain(String.raw`/* (empty) .p { @m\65 dia print { .y {} } }*/`);
			// An empty layer block still sets the order of layers.
			expect(css).toContain(`.p.${hash} { @media print { @layer base {} } }`);
			expect(css).toContain(`.p.${hash} { @layer base {} }`);
			// An empty @keyframes still defines its name, so the scoped one stays.
			expect(css).toContain(`@keyframes ${hash}-k {}`);
			expect(css).toContain(`@-webkit-keyframes ${hash}-w {}`);
			expect(css).not.toContain('/* (empty) .p { @media all');
		});

		it('keeps a comment end in a pruned selector inside the comment over it', () => {
			// An early end would leave the rest of the selector as CSS, an invalid
			// selector, so the browser would drop the rule and `.y` its style.
			/** @type {Array<[string, (hash: string) => string]>} */
			const cases = [
				['.z /* c */, .y { color: red; }', (hash) => `/* (unused) .z \\/* c *\\/,*/ .y.${hash} {`],
				[
					'.z[title="*/"], .y { color: red; }',
					(hash) => `/* (unused) .z[title="*\\/"],*/ .y.${hash} {`,
				],
				[
					'.y, .z[title="*/"] { color: red; }',
					(hash) => `.y.${hash} /* (unused) .z[title="*\\/"]*/ {`,
				],
				['.z, /* , */ .y { color: red; }', (hash) => `/* (unused) .z,*/ /* , */ .y.${hash} {`],
			];
			for (const [rule, expected] of cases) {
				const { css, cssHash } = compile(
					`export function App() @{
						<>
							<style>
								${rule}
								.y { font-weight: bold; }
							</style>
							<i ${attr}="y" />
						</>
					}`,
					'App.tsrx',
				);

				const hash = hashes_of(cssHash)[0];
				expect(css, rule).toContain(expected(hash));
				const uncommented = css.replace(/\/\*[^]*?\*\//g, '');
				expect(uncommented, rule).not.toMatch(/\/\*|\*\//);
				expect(uncommented, rule).toContain(`.y.${hash} { font-weight: bold; }`);
			}
		});

		it('reads a comment inside a simple selector as CSS does', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.wrap [x=y/* c */] { color: red; }
							.wrap [x /* c */ = /* c */ "Y" /* c */ i] { color: blue; }
							.wrap ./* c */icon { color: green; }
							.wrap:/* c */is(.on) { color: gray; }
							.wrap :nth-child(2n /* c */ + 1 /* c */ of /* c */ .icon) { color: teal; }
						</style>
						<div ${attr}="wrap on"><i ${attr}="icon" x="y" /></div>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];

			// Each was TSRX3013, or the comment was read into the attribute's value,
			// so the rule matched nothing.
			expect(css).toContain(`.wrap.${hash} [x=y/* c */]:where(.${hash}) { color: red; }`);
			expect(css).toContain(
				`.wrap.${hash} [x /* c */ = /* c */ "Y" /* c */ i]:where(.${hash}) { color: blue; }`,
			);
			expect(css).toContain(`.wrap.${hash} ./* c */icon:where(.${hash}) { color: green; }`);
			expect(css).toContain(`.wrap.${hash}:/* c */is(.on:where(.${hash})) { color: gray; }`);
			expect(css).toContain(
				`:where(.${hash}):nth-child(2n /* c */ + 1 /* c */ of /* c */ .icon) { color: teal; }`,
			);
		});

		it('reads a comment inside a selector as CSS does', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.wrap /* c */ .icon { color: red; }
							.wrap/* c */.on { color: blue; }
							.wrap /* c */ > /* d */ .icon { color: green; }
							.wrap /* c */ :global.dark { color: gray; }
						</style>
						<div ${attr}="wrap on"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];

			// A comment between two compounds, with whitespace, was a syntax error.
			expect(css).toContain(`.wrap.${hash} /* c */ .icon:where(.${hash}) { color: red; }`);
			// With none, it joins the compound, as `.wrap.on` would.
			expect(css).toContain(`.wrap/* c */.on.${hash} { color: blue; }`);
			expect(css).toContain(`.wrap.${hash} /* c */ > /* d */ .icon:where(.${hash}) {`);
			// A lone :global after one attaches to the compound before, as without.
			expect(css).toContain(`.wrap.${hash}.dark { color: gray; }`);
		});

		it('reports a type selector after another selector of its compound', () => {
			// The output was invalid (`.wrap/**/div.<hash>`), or valid and styling
			// `.wrap` where CSS reads no rule (`.wrap*` gave `.wrap.<hash>`).
			for (const rule of ['.wrap/**/div', '.wrap/**/*', '[x]div', '.wrap*', '.wrap { &div']) {
				const source = `export function App() @{
					<>
						<style>${rule} { color: red; }${rule.includes(' {') ? ' }' : ''}</style>
						<div ${attr}="wrap" x="1" />
					</>
				}`;
				const at = source.indexOf(rule) + rule.search(/div|\*$/);
				for (const options of [{}, { collect: true }]) {
					expect(() => compile(source, 'App.tsrx', options), rule).toThrow(
						expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_SYNTAX, pos: at }),
					);
				}
			}
			// One before an `&` is fine, as CSS Nesting writes it.
			const { css } = compile(
				`export function App() @{
					<>
						<style>.wrap { div& { color: red; } }</style>
						<div ${attr}="wrap" />
					</>
				}`,
				'App.tsrx',
			);
			expect(css).toContain('{ div& { color: red; } }');
		});

		it('leaves the compounds after a bare :global later in a selector unscoped in a theme too', () => {
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				['div :global p', (hash) => `div.${hash} p {`],
				['div :global p span', (hash) => `div.${hash} p span {`],
				['div :global.x p', (hash) => `div.${hash}.x p {`],
				// The arguments of its :has() are a selector of their own.
				['div :global p:has(.k)', (hash) => `div.${hash} p:has(.k:where(.${hash})) {`],
				[':root :global .x', () => ':root .x {'],
				['.p { & :global .x', (hash) => `.p.${hash} { & .x {`],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }${selector.startsWith('.p {') ? ' }' : ''}`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="p"><p ${attr}="x"><span ${attr}="k" /></p></div>
						</>
					}`,
					'App.tsrx',
				);

				expect(theme.css, selector).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}
		});

		it('leaves a compound with :root or :host unscoped, whatever else it has', () => {
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				// The usual dark-mode rules: <html class="dark"> never has the hash.
				[':root.dark', () => ':root.dark {'],
				[':root.dark .icon', (hash) => `:root.dark .icon.${hash} {`],
				[':root[data-theme="dark"] .icon', (hash) => `:root[data-theme="dark"] .icon.${hash} {`],
				['.dark:root .icon', (hash) => `.dark:root .icon.${hash} {`],
				[':root.dark .wrap .icon', (hash) => `:root.dark .wrap.${hash} .icon:where(.${hash}) {`],
				// The arguments of its :has() are a selector of their own.
				[
					':root.dark:has(.icon) .wrap',
					(hash) => `:root.dark:has(.icon:where(.${hash})) .wrap.${hash} {`,
				],
				[':host.open .icon', (hash) => `:host.open .icon.${hash} {`],
				[':host(.open) .icon', (hash) => `:host(.open) .icon.${hash} {`],
				// As after :root alone, the class bump goes to the next compound.
				[':root .icon', (hash) => `:root .icon.${hash} {`],
				[':host .icon', (hash) => `:host .icon.${hash} {`],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap"><i ${attr}="icon" /></div>
						</>
					}`,
					'App.tsrx',
				);

				expect(theme.css, selector).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}
		});

		it('reads :root, :host, :is(), :where(), :not() and :has() in any case and with escapes', () => {
			/** @type {Array<[selector: string, expected: (hash: string) => string]>} */
			const cases = [
				[':ROOT', () => ':ROOT {'],
				[':ROOT.dark .icon', (hash) => `:ROOT.dark .icon.${hash} {`],
				[String.raw`:r\6f ot.dark .icon`, (hash) => String.raw`:r\6f ot.dark .icon.` + `${hash} {`],
				[String.raw`:\72 oot .icon`, (hash) => String.raw`:\72 oot .icon.` + `${hash} {`],
				[':Root:not(.dark) .icon', (hash) => `:Root:not(.dark) .icon.${hash} {`],
				[':HOST(.open) .icon', (hash) => `:HOST(.open) .icon.${hash} {`],
				[':ROOT:has(.icon)', (hash) => `:ROOT:has(.icon.${hash}) {`],
				[':ROOT:HAS(.icon)', (hash) => `:ROOT:HAS(.icon.${hash}) {`],
				[':IS(.wrap) .icon', (hash) => `:IS(.wrap:where(.${hash})) .icon.${hash} {`],
				[
					String.raw`.wrap:h\61s(.icon)`,
					(hash) => `.wrap.${hash}` + String.raw`:h\61s(.icon:where(.` + `${hash})) {`,
				],
			];
			for (const [selector, expected] of cases) {
				const rule = `${selector} { color: red; }`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap"><i ${attr}="icon" /></div>
						</>
					}`,
					'App.tsrx',
				);

				expect(theme.css, selector).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, selector).toContain(expected(hashes_of(component.cssHash)[0]));
			}

			// A :has() that matches nothing prunes it, as it does :root.
			const { css } = compile(
				`export function App() @{
					<>
						<style>:ROOT.dark:has(.missing) .icon { color: red; }</style>
						<i ${attr}="icon" />
					</>
				}`,
				'App.tsrx',
			);
			expect(css).toContain('/* (unused) :ROOT.dark:has(.missing) .icon');
		});

		it('keeps what a :root compound would lose to make its arguments empty', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:root:not(:has(.missing)), .icon { color: red; }
							.wrap { :root:not(&.missing), .icon { color: blue; } }
							.wrap { :root:not(&:has(.missing)), .icon { color: green; } }
							:root:not(:not(:has(.missing))) .icon { color: gray; }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];

			// Pruned, each argument left an empty :has() or :not(), which is
			// invalid and takes .icon with it.
			expect(css).toContain(`:root:not(:has(.missing.${hash})), .icon.${hash} {`);
			expect(css).toContain(`:root:not(&.missing), .icon.${hash} {`);
			expect(css).toContain(`:root:not(&:has(.missing.${hash})), .icon.${hash} {`);
			// A :not() around keeps its argument unscoped, but not a :has()'s, which
			// looks at descendants: unscoped, any .missing on the page would match.
			expect(css).toContain(`:root:not(:not(:has(.missing:where(.${hash})))) .icon.${hash} {`);
		});

		it('lets :root match the <html> a component renders', () => {
			const { css, cssHash } = compile(
				`export function Document() @{
					<>
						<style>
							:root > body { margin: 0; }
							:root.dark > body .icon { color: white; }
							:root > .icon { color: red; }
							div:root > body { color: blue; }
							HTML:root > body { color: green; }
							:root:has(> body) { color: gray; }
							:ROOT:HAS(> body > .icon) { color: black; }
							:root:has(> .icon) { color: purple; }
						</style>
						<html><body><i ${attr}="icon" /></body></html>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];

			expect(css).toContain(`:root > body.${hash} {`);
			expect(css).toContain(`:root.dark > body.${hash} .icon:where(.${hash}) {`);
			expect(css).toContain('/* (unused) :root > .icon');
			expect(css).toContain('/* (unused) div:root > body');
			expect(css).toContain(`HTML:root > body.${hash} {`);
			// So does the argument of its :has(), which looks down from the root.
			expect(css).toContain(`:root:has(> body.${hash}) {`);
			expect(css).toContain(`:ROOT:HAS(> body.${hash} > .icon:where(.${hash})) {`);
			expect(css).toContain('/* (unused) :root:has(> .icon)');
		});

		it('keeps an & argument of a :root compound, whose state the page may set', () => {
			const { css, cssHash } = compile(
				`export function Document() @{
					<>
						<style>
							.doc { :root:is(&.dark) > body { color: white; } }
							.doc { :ROOT:WHERE(&.dark, .light) > body { color: gray; } }
						</style>
						<html ${attr}="doc"><body /></html>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];

			expect(css).toContain(`:root:is(&.dark) > body.${hash} {`);
			expect(css).toContain(`:ROOT:WHERE(&.dark, .light) > body.${hash} {`);
		});

		it('reads a compound with an & for :root or :host as one with :root or :host', () => {
			/** @type {Array<[rule: string, expected: (hash: string) => string]>} */
			const cases = [
				// A state of the root reached through `&` matched no element and was pruned.
				[':root { --c: black; &.dark { --c: white } }', () => '&.dark { --c: white }'],
				[':root.dark { &.dark .icon { color: red } }', (hash) => `&.dark .icon.${hash} {`],
				[
					':root { &[data-theme="dark"] .icon { color: red } }',
					(hash) => `&[data-theme="dark"] .icon.${hash} {`,
				],
				// The shadow host matches only :host and :host(), so an `&` for it is bare.
				[':host(.open) { & .icon { color: red } }', (hash) => `& .icon.${hash} {`],
				[':root, :host { &.dark .icon { color: red } }', (hash) => `&.dark .icon.${hash} {`],
				[':root { &.dark { &.x .icon { color: red } } }', (hash) => `&.x .icon.${hash} {`],
				// Its :not(), :is() and :where() arguments are kept as written.
				[':root { &:not(.dark) .icon { color: red } }', (hash) => `&:not(.dark) .icon.${hash} {`],
				[
					':root:not(.dark) { &:is(.light) .icon { color: red } }',
					(hash) => `&:is(.light) .icon.${hash} {`,
				],
			];
			for (const [rule, expected] of cases) {
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap"><i ${attr}="icon" /></div>
						</>
					}`,
					'App.tsrx',
				);

				expect(theme.css, rule).toContain(expected(hashes_of(theme.cssHash)[0]));
				expect(component.css, rule).toContain(expected(hashes_of(component.cssHash)[0]));
				expect(component.css, rule).not.toContain('(unused)');
			}

			// Nor does it leave one of those arguments empty, which would lose .icon.
			const kept = compile(
				`export function App() @{
					<>
						<style>
							:root { &:not(.missing &), &:not(:has(.missing)), .icon { color: red; } }
							:root { &:not(&:has(.missing)), &:not(.missing:not(.absent) &), .icon { color: blue; } }
							:root { &:not(:not(:has(.missing))) .icon { color: green; } }
						</style>
						<i ${attr}="icon" />
					</>
				}`,
				'App.tsrx',
			);
			const kept_hash = hashes_of(kept.cssHash)[0];
			expect(kept.css).toContain(
				`&:not(.missing.${kept_hash} &), &:not(:has(.missing.${kept_hash})), .icon.${kept_hash} {`,
			);
			expect(kept.css).toContain(
				`&:not(&:has(.missing.${kept_hash})), &:not(.missing.${kept_hash}:not(.absent) &), .icon.${kept_hash} {`,
			);
			// Nor one of its :has() unscoped in a :not() of a :not().
			expect(kept.css).toContain(
				`&:not(:not(:has(.missing:where(.${kept_hash})))) .icon.${kept_hash} {`,
			);

			// It matches an <html> the component renders as :root does, whatever
			// state it has (`:root.dark > body`), and an element or component an
			// `&` for :root or :host stood for before still matches.
			/** @type {Array<[source: string, expected: (hash: string) => string]>} */
			const sources = [
				[
					`export function Document() @{
						<>
							<style>:root { &.dark > body { color: red; } }</style>
							<html><body /></html>
						</>
					}`,
					(hash) => `&.dark > body.${hash} {`,
				],
				[
					`function Pass(props) { return props.children; }
					export function App() @{
						<>
							<style>:host { & > .icon { color: red; } }</style>
							<Pass><i ${attr}="icon" /></Pass>
						</>
					}`,
					(hash) => `& > .icon.${hash} {`,
				],
				[
					`export function Drawing() @{
						<>
							<style>:root { & > circle { fill: red; } }</style>
							<svg><circle r="10" /></svg>
						</>
					}`,
					(hash) => `& > circle.${hash} {`,
				],
			];
			for (const [source, expected] of sources) {
				const result = compile(source, 'App.tsrx');
				expect(result.css).toContain(expected(hashes_of(result.cssHash)[0]));
			}

			// An `&` for a compound that matches an element is matched against it.
			const { css } = compile(
				`export function App() @{
					<>
						<style>:root .wrap { &.dark .icon { color: red; } }</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);
			expect(css).toContain('/* (empty) :root .wrap');
		});

		it('prunes a selector whose :root or :host compound has a :has() that matches nothing', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:root.dark:has(.missing), .icon { color: red; }
							:root:has(.missing) { color: blue; }
							:host.open:has(.missing, .icon) .wrap { color: green; }
							.wrap, :root.dark:has(.missing) .icon { color: gray; }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			// An empty :has() would make the browser drop the whole list, .icon too.
			expect(css).toContain(
				`/* (unused) :root.dark:has(.missing),*/ .icon.${hash} { color: red; }`,
			);
			expect(css).toContain('/* (unused) :root:has(.missing) { color: blue; }*/');
			expect(css).toContain(
				`:host.open:has(/* (unused) .missing,*/ .icon:where(.${hash})) .wrap.${hash} { color: green; }`,
			);
			// A rule with an animation is kept, its :has() scoped as a match would.
			const animated = compile(
				`export function App() @{
					<>
						<style>
							:root.dark:has(.missing) { animation: none; }
							:root.dark:has(.missing) .icon { animation: none; }
							.icon:not(:root.dark:has(.missing) .icon) { animation: none; }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);
			const animated_hash = hashes_of(animated.cssHash)[0];
			expect(animated.css).toContain(
				`:root.dark:has(.missing.${animated_hash}) { animation: none; }`,
			);
			// And so it is when the rest of the selector matched.
			expect(animated.css).toContain(
				`:root.dark:has(.missing:where(.${animated_hash})) .icon.${animated_hash} { animation: none; }`,
			);
			// Not in a :not(), whose arguments stay as they were.
			expect(animated.css).toContain(
				`.icon.${animated_hash}:not(:root.dark:has(.missing) .icon:where(.${animated_hash})) { animation: none; }`,
			);
			// Nothing of a pruned selector is hashed, in its comment or after it.
			expect(css).toContain(
				`.wrap.${hash} /* (unused) :root.dark:has(.missing) .icon*/ { color: gray; }`,
			);
		});

		it('skips an empty declaration', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							@keyframes spin { to { opacity: 0; } }
							.a { color: red;; }
							.b { ; animation: spin 1s }
						</style>
						<div ${attr}="a"><i ${attr}="b" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`.a.${hash} { color: red;; }`);
			// Read as a declaration of `;`, its animation name kept no hash.
			expect(css).toContain(`.b.${hash} { ; animation: ${hash}-spin 1s }`);

			// Out of a style rule, where a dropped :global { ... } block puts it, an
			// empty declaration is dropped too: no `;` is left at the top level.
			const dropped = compile(
				`export function App() @{
					<>
						<style>:global { ; .x { color: red; }; /* ; */ }</style>
						<div ${attr}="a" />
					</>
				}`,
				'App.tsrx',
			);
			expect(dropped.css).toContain('/* :global {*/  .x { color: red; } /* ; */ /*}*/');
		});

		it('closes the comment over a pruned selector that touches a :global() selector', () => {
			/** @type {Array<[string, (hash: string) => string]>} */
			const cases = [
				['.y:is(.z,:global(.w))', (hash) => `.y.${hash}:is(/* (unused) .z,*/.w) {`],
				['.y:where(.z,:global(.w))', (hash) => `.y.${hash}:where(/* (unused) .z,*/.w) {`],
				['.y:has(.z,:global(.w))', (hash) => `.y.${hash}:has(/* (unused) .z,*/.w) {`],
				['.y:is(.z ,:global(.w))', (hash) => `.y.${hash}:is(/* (unused) .z ,*/.w) {`],
				['.y:is(.z,.q,:global(.w))', (hash) => `.y.${hash}:is(/* (unused) .z,.q,*/.w) {`],
				['.y:is(.z,:global(.w),:global(.v))', (hash) => `.y.${hash}:is(/* (unused) .z,*/.w,.v) {`],
				[
					'.y:is(.z,:global(.w),.q)',
					(hash) => `.y.${hash}:is(/* (unused) .z,*/.w /* (unused) .q*/) {`,
				],
				['.z,:global(.w)', () => `/* (unused) .z,*/.w {`],
				[':global(.x) .z,.y', (hash) => `/* (unused) .x .z,*/.y.${hash} {`],
				['.y,.z:global(.k)', (hash) => `.y.${hash} /* (unused) .z.k*/ {`],
				['.y,.z:global', (hash) => `.y.${hash} /* (unused) .z*/ {`],
			];

			for (const [rule, expected] of cases) {
				const { css, cssHash } = compile(
					`export function App() @{
						<>
							<style>
								${rule} { color: red; }
								.y { font-weight: bold; }
							</style>
							<i ${attr}="y" />
						</>
					}`,
					'App.tsrx',
				);

				const hash = hashes_of(cssHash)[0];
				expect(css, rule).toContain(expected(hash));
				// An unclosed comment would swallow the rest of the stylesheet
				const uncommented = css.replace(/\/\*[^]*?\*\//g, '');
				expect(uncommented, rule).not.toMatch(/\/\*|\*\//);
				expect(uncommented, rule).toContain(`.y.${hash} { font-weight: bold; }`);
			}
		});

		it('reports a bare :global whose list holds a selector that would lose its scoping', () => {
			// The :global makes the whole rule unscoped: `.z` lost its hash, or its
			// selector with the rule's declarations.
			for (const rule of [
				'.z, :global .w { color: red; }',
				':global .w, .z { color: red; }',
				'.p { .z,:global.w { color: red; } }',
				'.p { :global.w,.z { color: red; } }',
				':global.w, :global(.a) { .z { color: red; } }',
				':global, .z { .w { color: red; } }',
			]) {
				const source = `export function App() @{
					<>
						<style>${rule}</style>
						<div ${attr}="p"><i ${attr}="z" /></div>
					</>
				}`;

				expect(
					compile(source, 'App.tsrx', { collect: true }).errors.map((error) => error.code),
					rule,
				).toEqual([DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT]);
				expect(() => compile(source, 'App.tsrx'), rule).toThrow(
					expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT }),
				);
			}
		});

		it('reports an & with no rule around it instead of crashing on it', () => {
			/** @type {Array<[rule: string, code: string]>} */
			const cases = [
				['& { color: red; }', DIAGNOSTIC_CODES.CSS_NESTING_SELECTOR_PLACEMENT],
				[':global.w, & { color: red; }', DIAGNOSTIC_CODES.CSS_NESTING_SELECTOR_PLACEMENT],
				['.p:has(> &) { color: red; }', DIAGNOSTIC_CODES.CSS_NESTING_SELECTOR_PLACEMENT],
				[':global { &.p { color: red; } }', DIAGNOSTIC_CODES.CSS_NESTING_SELECTOR_PLACEMENT],
				[':global { color: red; }', DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT],
			];
			for (const [rule, code] of cases) {
				const source = `export function App() @{
					<>
						<style>${rule}</style>
						<div ${attr}="p"><i ${attr}="z" /></div>
					</>
				}`;

				expect(
					compile(source, 'App.tsrx', { collect: true }).errors.map((error) => error.code),
					rule,
				).toEqual([code]);
				expect(() => compile(source, 'App.tsrx'), rule).toThrow(expect.objectContaining({ code }));
			}
		});

		it("scopes an & directly in a @scope as it scopes :scope, the scope's root", () => {
			/** @param {string} body */
			const css_of = (body) =>
				compile(
					`export function App() @{
						<>
							<style>@scope (.c) { ${body} }</style>
							<div ${attr}="c"><p ${attr}="p" /></div>
						</>
					}`,
					'App.tsrx',
				).css.replace(/tsrx-[0-9a-f]+/g, 'H');

			expect(css_of('& { color: red; }')).toContain('&.H { color: red; }');
			expect(css_of('& > .p { margin: 0; }')).toContain('&.H > .p:where(.H) { margin: 0; }');
			// `:global(&)` keeps the & as written: the root of any such scope.
			expect(css_of(':global(&) { color: red; }')).toContain('& { color: red; }');
			// A :global(...) compound with the & stays as written, as with :scope.
			expect(css_of(':global(div)& { color: red; }')).toContain('div& { color: red; }');
			// Its arguments are global too, kept as written.
			expect(css_of(':global(.c)&:not(.zz) { color: red; }')).toContain(
				'.c&:not(.zz) { color: red; }',
			);
			// Every spelling compiles as it does with :scope, its hash after the &
			// instead of before :scope, and is pruned alike.
			for (const body of [
				'& { color: red; }',
				'&:hover { color: red; }',
				'& > .p { margin: 0; }',
				'&.dark .p { color: blue; }',
				'.p & { padding: 0; }',
				':is(&) .p { color: red; }',
				':root& { color: red; }',
				'.p& .p { color: red; }',
				':global.w, :root& { color: red; }',
				':global(div)& { color: red; }',
				':global(.p)&:hover { color: red; }',
				':global.w, :global(.p)& { color: red; }',
				':global(.c)&:not(.zz) { color: red; }',
				':global(.c)&:has(> .zz) { color: red; }',
			]) {
				const scope = css_of(body.replaceAll('&', ':scope'))
					.replace(/(\.H|:where\(\.H\)):scope/g, '&$1')
					.replaceAll(':scope', '&');
				expect(css_of(body), body).toBe(scope);
			}
		});

		it('reports a bare :global list exactly when the other selector would be scoped on its own', () => {
			/**
			 * The CSS of `css` in a component's `<style>`, which prunes what matches
			 * nothing, or in an assigned theme, which keeps every selector.
			 *
			 * @param {string} css
			 * @param {boolean} theme
			 */
			const css_of = (css, theme) => {
				const source = theme
					? `const theme = <style>${css}</style>;`
					: `export function App() @{
						<>
							<style>${css}</style>
							<div ${attr}="p b"><i ${attr}="a b x z" /><span /></div>
						</>
					}`;
				try {
					return compile(source, 'App.tsrx').css;
				} catch (error) {
					return /** @type {{ code: string }} */ (error).code;
				}
			};
			const selectors = [
				'.a',
				'div',
				':hover',
				'::before',
				':root',
				':root:has(.a)',
				':root:has(:global(.a))',
				':root:not(.a)',
				':host:is(.a)',
				':is(.a)',
				':is(:global(.a))',
				':where(:global(.a), :global(.b))',
				':not(:global(.a))',
				':has(.a)',
				':global(.a)',
				':global(.a):is(.b)',
				':global(.a).b',
				':global(.a) .b',
				':global(.a) :global(.b)',
			];
			// The compounds after a bare :global later in a selector are unscoped.
			const after_bare_global = [
				':root :global .x',
				':root :global .x:has(.a)',
				':global(.a) :global .x',
			];
			const nested = [
				'&',
				'&.b',
				'&:is(.a)',
				'&:is(:global(.a))',
				'&:not(.z)',
				'&:nth-child(2)',
				'& .b',
				'& :global .x',
			];
			/** @type {Array<[selector: string, wrap: (list: string) => string, theme: boolean]>} */
			const cases = [];
			for (const theme of [false, true]) {
				const top = [...selectors, ...after_bare_global];
				for (const selector of top) cases.push([selector, (list) => list, theme]);
				for (const selector of [...top, ...nested]) {
					cases.push([selector, (list) => `.p { ${list} }`, theme]);
				}
			}
			for (const [selector, wrap, theme] of cases) {
				// A hash in a :not() argument only makes it match fewer elements.
				const alone = css_of(wrap(`${selector} { color: red; }`), theme)
					.replace(/^\.p\.tsrx-[0-9a-f]+/, '')
					.replace(/:not\([^)]*\)/g, ':not()');
				// Pruned on its own, it would be kept unscoped in the list.
				const scoped = /tsrx-[0-9a-f]+|\((unused|empty)\)/.test(alone);
				const mixed = css_of(wrap(`:global.w, ${selector} { color: red; }`), theme);
				expect(
					mixed === DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT,
					`${theme ? 'theme' : 'component'}: ${wrap(selector)}`,
				).toBe(scoped);
			}
		});

		it('reports a bare :global anywhere in a pseudo-class argument', () => {
			for (const rule of [
				':is(:global .w, .z) { color: red; }',
				':is(.z:global, .p) { color: red; }',
				'.p:not(.z:global.w) { color: red; }',
				':is(:global(.p) :global .z) { color: red; }',
			]) {
				const source = `export function App() @{
					<>
						<style>${rule}</style>
						<div ${attr}="p"><i ${attr}="z" /></div>
					</>
				}`;

				expect(
					compile(source, 'App.tsrx', { collect: true }).errors.map((error) => error.code),
					rule,
				).toEqual([DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT]);
				expect(() => compile(source, 'App.tsrx'), rule).toThrow(
					expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT }),
				);
			}
		});

		it('compiles a bare :global beside selectors that need no scoping', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:global.w,:global .v { color: red; }
							:global(.a), :global.w { color: green; }
							.p { :global.w, :global .v, &.b { color: blue; } }
							.p { :global.open, :global { color: gray; } }
							:global .note, :root :global .x { color: black; }
						</style>
						<div ${attr}="p" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain('.w, .v { color: red; }');
			// Read as a :global { ... } block before, which dropped the selector.
			expect(css).toContain('.a, .w { color: green; }');
			expect(css).toContain(`.p.${hash} { &.w, & .v, &.b { color: blue; } }`);
			// A lone :global in a rule stands for that rule.
			expect(css).toContain(`.p.${hash} { &.open, & { color: gray; } }`);
			expect(css).toContain('.note, :root .x { color: black; }');
		});

		it('reports a :global(...) selector list that the output would split', () => {
			for (const rule of [
				':global(.a, .b) .z { color: red; }',
				'.p :global(.a, .b) { color: red; }',
				'.p:global(::before, ::after) { content: "x"; }',
			]) {
				const source = `export function App() @{
					<>
						<style>${rule}</style>
						<div ${attr}="p"><i ${attr}="z" /></div>
					</>
				}`;

				expect(
					compile(source, 'App.tsrx', { collect: true }).errors.map((error) => error.code),
					rule,
				).toEqual([DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT]);
				expect(() => compile(source, 'App.tsrx'), rule).toThrow(
					expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT }),
				);
			}
		});

		it('reports a :global(...) with a combinator in the middle of a compound', () => {
			for (const rule of [
				'.wrap:global(.x i).icon { color: red; }',
				'.wrap:global(.x > i):hover { color: red; }',
				'.wrap { &:global(.x i).icon { color: red; } }',
			]) {
				const source = `export function App() @{
					<>
						<style>${rule}</style>
						<div ${attr}="wrap x"><i ${attr}="icon" /></div>
					</>
				}`;
				const result = compile(source, 'App.tsrx', { collect: true });

				expect(
					result.errors.map((error) => error.code),
					rule,
				).toEqual([DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT]);
				// Collected, the file still compiles, as the editor needs.
				expect(result.code, rule).toContain('<div');
				expect(() => compile(source, 'App.tsrx'), rule).toThrow(
					expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT }),
				);
			}
		});

		it('compiles a :global(...) with a combinator at the start or end of a compound', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.wrap:global(.x i) { color: red; }
							:global(.x i).icon { color: green; }
							.wrap:global(.x i)::before { content: "a"; }
							.wrap:global(.x i):after { content: "b"; }
							:root { &:global(.x i)::before { content: "c"; } }
							:root { &:global(.x i):before { content: "d"; } }
							.wrap:global(.x i::before):hover { content: "e"; }
							.wrap:global(.x button::part(control)):hover { color: purple; }
							.wrap:global(.x > i:hover) { color: olive; }
							:root:global(.x) :global(i).icon { color: teal; }
							:global(.wrap.x) :global(i).icon { color: blue; }
							.wrap:global(.x) :global(i).icon { color: gray; }
						</style>
						<div ${attr}="wrap x"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`.wrap.${hash}.x i { color: red; }`);
			expect(css).toContain(`.x i.icon.${hash} { color: green; }`);
			expect(css).toContain(`.wrap.${hash}.x i::before { content: "a"; }`);
			expect(css).toContain(`.wrap.${hash}.x i:after { content: "b"; }`);
			expect(css).toContain(':root { &.x i::before { content: "c"; } }');
			expect(css).toContain(':root { &.x i:before { content: "d"; } }');
			expect(css).toContain(`.wrap.${hash}.x i::before:hover { content: "e"; }`);
			expect(css).toContain(`.wrap.${hash}.x button::part(control):hover { color: purple; }`);
			// The Migration's other spellings: a :hover moved inside keeps the output of
			// .wrap:global(.x > i):hover, and in a :root compound the hash is added.
			expect(css).toContain(`.wrap.${hash}.x > i:hover { color: olive; }`);
			expect(css).toContain(`:root.x i.icon.${hash} { color: teal; }`);
			// The spellings for a :global(...) between two selectors: the first
			// keeps its output, the second also scopes .wrap.
			expect(css).toContain(`.wrap.x i.icon.${hash} { color: blue; }`);
			expect(css).toContain(`.wrap.${hash}.x i.icon:where(.${hash}) { color: gray; }`);
		});

		it('ends the last declaration of a dropped :global { ... } block', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							.c { :global { color: red } .k { color: blue; } }
							.c { :global { :global { margin: 0 /* c */ } } @media print { padding: 0; } }
						</style>
						<div ${attr}="c"><i ${attr}="k" /></div>
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			const plain = css.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ');
			// Without a ; the declaration ran into the rule after it, and both were lost.
			expect(plain).toContain(`.c.${hash} { color: red ; .k.${hash} { color: blue; } }`);
			expect(plain).toContain(`.c.${hash} { margin: 0 ; @media print { padding: 0; } }`);
		});

		it('writes a :global modifier whose only parent is a :global { ... } block without an &', () => {
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:global { :global.w { color: red; } }
							@media print { :global { :global .v { color: green; } } }
							.p { :global { :global.k { color: blue; } } }
						</style>
						<div ${attr}="p" />
					</>
				}`,
				'App.tsrx',
			);

			const hash = hashes_of(cssHash)[0];
			const plain_css = css.replace(/\/\*[^]*?\*\//g, '').replace(/\s+/g, ' ');
			// A top-level & matches the root, not .w.
			expect(plain_css).toContain(' .w { color: red; }');
			expect(plain_css).toContain('@media print { .v { color: green; } }');
			expect(plain_css).not.toMatch(/&\.w|& \.v/);
			// Under a kept rule, the & still refers to it.
			expect(plain_css).toContain(`.p.${hash} { &.k { color: blue; } }`);
		});

		it('keeps the :not(), :is(), :where() and :has() arguments of a :global() compound as written', () => {
			const alone = `<i ${attr}="y" />`;
			const in_parent = `<div><i ${attr}="y" /></div>`;
			const in_expression = `{show && <i ${attr}="y" />}`;
			/** @type {Array<[string, string, (hash: string) => string]>} */
			const cases = [
				[':global(.x):not(.z) .y', alone, (hash) => `.x:not(.z) .y.${hash} {`],
				[':global(.x):not(.z) .y', in_parent, (hash) => `.x:not(.z) .y.${hash} {`],
				[':global(.x):not(.z, .q) .y', alone, (hash) => `.x:not(.z, .q) .y.${hash} {`],
				[':global(div):not(.z) .y', alone, (hash) => `div:not(.z) .y.${hash} {`],
				// An argument that matches an element of the component stays unscoped too
				[':global(.x):not(.y) .y', alone, (hash) => `.x:not(.y) .y.${hash} {`],
				[':global(.x):not(.p .z) .y', in_parent, (hash) => `.x:not(.p .z) .y.${hash} {`],
				['.y:is(:global(.x):not(.z))', alone, (hash) => `.y.${hash}:is(.x:not(.z)) {`],
				['.y :global(.x):not(.z)', alone, (hash) => `.y.${hash} .x:not(.z) {`],
				[':global(.x):is(.z) .y', alone, (hash) => `.x:is(.z) .y.${hash} {`],
				[':global(.x):where(.z) .y', alone, (hash) => `.x:where(.z) .y.${hash} {`],
				[':global(.x):has(.z) .y', alone, (hash) => `.x:has(.z) .y.${hash} {`],
				[':global(.x):has(> .y) .y', alone, (hash) => `.x:has(> .y) .y.${hash} {`],
				[':global(.x):is(.a:not(.b)) .y', alone, (hash) => `.x:is(.a:not(.b)) .y.${hash} {`],
				[
					':global(.x):is(.z) > .y',
					`<div ${attr}="z"><i ${attr}="y" /></div>`,
					(hash) => `.x:is(.z) > .y.${hash} {`,
				],
				[
					':global(.x):has(.z) > .y',
					`<div><i ${attr}="y" /><b ${attr}="z" /></div>`,
					(hash) => `.x:has(.z) > .y.${hash} {`,
				],
				// A rule kept for an element the sibling search cannot place
				[':global(.x):is(.z) + .y', in_expression, (hash) => `.x:is(.z) + .y.${hash} {`],
				[':global(.x):has(.z) ~ .y', in_expression, (hash) => `.x:has(.z) ~ .y.${hash} {`],
				[':global(.x):not(.p .z) + .y', in_expression, (hash) => `.x:not(.p .z) + .y.${hash} {`],
			];

			for (const [rule, body, expected] of cases) {
				const { css, cssHash } = compile(
					`export function App({ show }: { show: boolean }) @{
						<>
							<style>${rule} { color: red; }</style>
							${body}
						</>
					}`,
					'App.tsrx',
				);

				// An empty `:not()` is invalid, and an empty `:is()` matches nothing
				expect(css, `${rule} ${body}`).not.toContain('(unused)');
				expect(css, `${rule} ${body}`).toContain(expected(hashes_of(cssHash)[0]));
			}
		});

		it('keeps the :not(), :is() and :where() arguments of a :root or :host compound as written', () => {
			// They are about <html> or the shadow host, never one of the component's
			// elements: pruned, they left an empty :not(), and the browser dropped the
			// rule.
			for (const [selector, kept] of [
				[':root:not(.dark)', ':root:not(.dark) {'],
				[':root:not(.dark):not(.light) .icon', ':root:not(.dark):not(.light) .icon'],
				[':root:not(.missing, .icon)', ':root:not(.missing, .icon) {'],
				[':root:not(.wrap .missing)', ':root:not(.wrap .missing) {'],
				[':root:is(.dark, .light) .icon', ':root:is(.dark, .light) .icon'],
				[':root:where(.missing) .icon', ':root:where(.missing) .icon'],
				[':host:not(.open) .icon', ':host:not(.open) .icon'],
			]) {
				const rule = `${selector} { color: red; }`;
				const theme = compile(`export const theme = <style>${rule}</style>;`, 'App.tsrx');
				const component = compile(
					`export function App() @{
						<>
							<style>${rule}</style>
							<div ${attr}="wrap"><i ${attr}="icon" /></div>
						</>
					}`,
					'App.tsrx',
				);
				expect(theme.css, selector).toContain(kept);
				expect(component.css, selector).toContain(kept);
				expect(component.css, selector).not.toContain('(unused)');
			}
			// Those of its :has() are its descendants, scoped, in such an argument too.
			const { css, cssHash } = compile(
				`export function App() @{
					<>
						<style>
							:root:has(.icon):not(.dark) { color: red; }
							:root:not(:root:has(.icon)) .wrap { color: blue; }
							@scope (.wrap) { :root:is(&) { color: green; } }
							@scope (.wrap) { :root:is(&.missing) { color: gray; } }
						</style>
						<div ${attr}="wrap"><i ${attr}="icon" /></div>
					</>
				}`,
				'App.tsrx',
			);
			const hash = hashes_of(cssHash)[0];
			expect(css).toContain(`:root:has(.icon.${hash}):not(.dark) {`);
			expect(css).toContain(`:root:not(:root:has(.icon:where(.${hash}))) .wrap.${hash} {`);
			// So does an & for a @scope's root, as :scope does.
			expect(css).toContain(`:root:is(&.${hash}) { color: green; }`);
			// An argument with an & is kept, scoped, as an assigned block keeps it:
			// the pruner can't tell the root's state.
			expect(css).toContain(`:root:is(&.missing.${hash}) { color: gray; }`);
		});

		it('keeps the arguments of a :global() compound in a scope without elements', () => {
			for (const pseudo of ['not', 'is', 'where', 'has']) {
				const { css } = compile(
					`export function App() @{
						<div>
							<style>:global(.x):${pseudo}(.z) { color: red; }</style>
							{'text'}
						</div>
					}`,
					'App.tsrx',
				);

				expect(css, pseudo).toContain(`.x:${pseudo}(.z) { color: red; }`);
			}
		});

		it('still prunes a rule whose :global() compound cannot match a parent in the component', () => {
			for (const rule of [':global(.x):is(.z) > .y', ':global(.x):has(.z) > .y']) {
				const { css } = compile(
					`export function App() @{
						<>
							<style>${rule} { color: red; }</style>
							<div><i ${attr}="y" /></div>
						</>
					}`,
					'App.tsrx',
				);

				expect(css, rule).toContain(`/* (unused) ${rule} { color: red; }*/`);
			}
		});

		it('keeps the arguments of a :global() compound unscoped in a theme', () => {
			const { css, cssHash } = compile(
				`export const theme = <style>
					:global(.x):not(.z) .y { color: red; }
					:global(.x):has(.z) .y { color: blue; }
					.y:not(.z) { color: green; }
				</style>;`,
				'theme.tsrx',
			);

			const [hash] = hashes_of(cssHash);
			expect(css).toContain(`.x:not(.z) .y.${hash} { color: red; }`);
			expect(css).toContain(`.x:has(.z) .y.${hash} { color: blue; }`);
			// Outside a global compound a theme still scopes them
			expect(css).toContain(`.y.${hash}:not(.z:where(.${hash})) { color: green; }`);
		});

		it('global-theme: a theme keeps bare and prefixed :global rules with its own hash', () => {
			const { css, cssHash } = compile(
				`export const theme = <style>
					:global(body) { margin: 0; }
					.card :global(.note) { color: gray; }
					.card { color: blue; }
				</style>;`,
				'theme.tsrx',
			);

			const [hash] = hashes_of(cssHash);
			expect(css).toContain('body { margin: 0; }');
			expect(css).toContain(`.card.${hash} .note { color: gray; }`);
			expect(css).toContain(`.card.${hash} { color: blue; }`);
			expect(css).not.toContain('(unused)');
		});
	});

	describe(`[${name}] style diagnostic codes`, () => {
		/**
		 * @param {string} source
		 * @returns {Array<string | undefined>}
		 */
		const codes = (source) =>
			compile(source, 'App.tsrx', { collect: true }).errors.map((error) => error.code);

		it('reports an unresolved apply target and still compiles', () => {
			const result = compile(
				`export function App() @{ <><style apply={missing} /><div>{'a'}</div></> }`,
				'App.tsrx',
				{ collect: true },
			);

			expect(result.errors.map((error) => error.code)).toEqual([
				DIAGNOSTIC_CODES.STYLE_APPLY_TARGET,
			]);
			expect(result.code).toContain('<div');
		});

		it('reports apply before declaration at the identifier', () => {
			const result = compile(
				`export function App() @{ <><style apply={theme} /><div>{'a'}</div></> }
				const theme = <style>div { color: red; }</style>;`,
				'App.tsrx',
				{ collect: true },
			);

			expect(result.errors).toHaveLength(1);
			expect(result.errors[0].code).toBe(DIAGNOSTIC_CODES.STYLE_APPLY_BEFORE_DECLARATION);
			expect(result.errors[0].loc?.start).toEqual({ line: 1, column: 41 });
		});

		it('reports a theme that applies itself instead of overflowing the stack', () => {
			for (const source of [
				'export const theme = <style apply={theme} />;',
				`export function App() @{
					const theme = <style apply={theme}>.a { color: red; }</style>;
					<div ${attr}={theme.$class}>{'a'}</div>
				}`,
				'export const t = { a: <style apply={t.b}>.a {}</style>, b: <style apply={t.a}>.b {}</style> };',
			]) {
				expect(codes(source), source).toEqual([DIAGNOSTIC_CODES.STYLE_APPLY_BEFORE_DECLARATION]);
				expect(() => compile(source, 'App.tsrx'), source).toThrow(
					expect.objectContaining({ code: DIAGNOSTIC_CODES.STYLE_APPLY_BEFORE_DECLARATION }),
				);
			}
		});

		it('reports a standalone block at module scope', () => {
			expect(codes(`<style>div { color: red; }</style>;`)).toEqual([
				DIAGNOSTIC_CODES.STYLE_STANDALONE_AT_MODULE_SCOPE,
			]);
		});

		it('b1-outside-template: reports a bodied standalone block outside every @{} and control-flow body', () => {
			const source = `export function App() { return <section ${attr}="s"><style>.s { color: red; }</style><div ${attr}="s" /></section>; }`;

			expect(codes(source)).toEqual([DIAGNOSTIC_CODES.STYLE_STANDALONE_OUTSIDE_TEMPLATE]);
			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: DIAGNOSTIC_CODES.STYLE_STANDALONE_OUTSIDE_TEMPLATE }),
			);
			// The same block inside a control-flow body is TSRX template syntax.
			expect(
				codes(
					`export function App({ x }: { x: boolean }) { return <section>@if (x) { <><style>.s { color: red; }</style><div ${attr}="s" /></> }</section>; }`,
				),
			).toEqual([]);
		});

		it('reports unknown style attributes', () => {
			expect(
				codes(`export function App() @{ <><style media="print">div {}</style><div /></> }`),
			).toEqual([DIAGNOSTIC_CODES.STYLE_UNKNOWN_ATTRIBUTE]);
		});

		it('reports :global placement with a code instead of a bare throw', () => {
			const source = `export function App() @{
				<>
					<style>.a :global(.b) .c { color: red; }</style>
					<div ${attr}="a">{'a'}</div>
				</>
			}`;

			expect(codes(source)).toEqual([DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT]);
			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT }),
			);
		});

		it('reports every :global placement error of a block, each on its selector', () => {
			const source = `export function App() @{
				<>
					<style>
						:is(:global .x) { color: blue; }
						.a :global(.b) .c { color: red; }
					</style>
					<div ${attr}="a">{'a'}</div>
				</>
			}`;
			const errors = compile(source, 'App.tsrx', { collect: true }).errors;

			expect(errors.map((error) => [error.code, source.slice(error.pos, error.end)])).toEqual([
				[DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT, ':global'],
				[DIAGNOSTIC_CODES.CSS_GLOBAL_PLACEMENT, ':global(.b)'],
			]);
			const line = source.split('\n').findIndex((text) => text.includes(':global(.b)')) + 1;
			expect(errors[1].loc?.start).toEqual({
				line,
				column: source.split('\n')[line - 1].indexOf(':global(.b)'),
			});
			// Outside collect mode, the first in the source.
			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining({ pos: source.indexOf(':global .x') }),
			);
			// A suppressing comment before the block covers all of them.
			const suppressed = source.replace(
				'\t\t\t\t\t<style>',
				'\t\t\t\t\t// @tsrx-ignore\n\t\t\t\t\t<style>',
			);
			expect(suppressed).not.toBe(source);
			expect(compile(suppressed, 'App.tsrx', { collect: true }).errors).toEqual([]);
		});

		it('throws the coded diagnostic outside collect mode', () => {
			expect(() =>
				compile(
					`export function App() @{ <><style apply={missing} /><div>{'a'}</div></> }`,
					'App.tsrx',
				),
			).toThrow(expect.objectContaining({ code: DIAGNOSTIC_CODES.STYLE_APPLY_TARGET }));
		});
	});

	describe(`[${name}] style scope ordering invariant`, () => {
		it.each(Array.from({ length: 24 }, (_, index) => [index + 1]))(
			'emits contiguous pre-ordered scope groups and exact hash chains (seed %i)',
			(seed) => {
				const random = create_random(seed * 7919);
				const counters = { next_scope: 0, next_element: 0 };
				const tree = generate_scope(random, 0, counters);
				const source = `export function App() @{\n<>\n${render_scope(tree, random, attr)}\n</>\n}`;

				const { code, css, cssHash } = compile(source, 'App.tsrx');

				/** @type {Map<number, string>} */
				const hashes = new Map();
				for (const match of css.matchAll(/\.s(\d+)\.(tsrx-[0-9a-f]+)/g)) {
					const id = Number(match[1]);
					if (hashes.has(id)) expect(hashes.get(id)).toBe(match[2]);
					else hashes.set(id, match[2]);
				}

				/** @type {Array<{ id: number, chain: string[] }>} */
				const elements = [];
				/** @type {number[]} */
				const order = [];
				/** @type {Array<{ id: number, chain: string[] }>} */
				const containers = [];
				expected_tree(tree, [], hashes, elements, order, containers);

				// Sheet order: pre-order over scopes, each scope's blocks contiguous.
				const emitted = [...css.matchAll(/\.s(\d+)\.tsrx-/g)].map((match) => Number(match[1]));
				expect(emitted).toEqual(order);
				expect(hashes_of(cssHash)).toEqual([...new Set(order)].map((id) => hashes.get(id)));

				// Every element carries exactly its scope chain, outer first.
				for (const { id, chain } of elements) {
					const scope_id = /** @type {RegExpMatchArray} */ (
						source.match(new RegExp(`${attr}="s(\\d+) e${id}"`))
					)[1];
					expect(class_of(code, `s${scope_id} e${id}`)).toBe(
						[`s${scope_id} e${id}`, ...chain].join(' '),
					);
				}
				// A container element never carries the hash of the scope it holds.
				for (const { id, chain } of containers) {
					expect(class_of(code, `c${id}`)).toBe([`c${id}`, ...chain].join(' '));
				}
				expect(count_substring(code, '<style')).toBe(0);
			},
		);
	});
}
