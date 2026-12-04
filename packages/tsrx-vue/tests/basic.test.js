import { TS_ERRORS, TSRX_ERRORS } from '@tsrx/core';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { defineVaporComponent } from 'vue-jsx-vapor';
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
import { runSharedSourceMappingTests } from '@tsrx/core/test-harness/source-mappings';
import { compile, compile_to_volar_mappings } from '../src/index.js';

/**
 * `code` with each run of whitespace as one space, so an expectation can be
 * written indented.
 *
 * @param {string} code
 */
function flat(code) {
	return code
		.replace(/\s+/g, ' ')
		.replace(/([({[<>]) /g, '$1')
		.replace(/ ([)}\]])/g, '$1');
}

runSharedSourceMappingTests({
	compile,
	compile_to_volar_mappings,
	name: 'vue',
	rejectsComponentAwait: true,
	rejectsTemplateYield: true,
	rejectsTemplateAwait: true,
});

describe('@tsrx/vue direct runtime imports', () => {
	it('emits target runtime package imports for error boundaries and refs', () => {
		const { code } = compile(
			`function Child(props) @{
				<input {...props} />
			}

			function App() @{
				@try {
					<Child />
				} @catch (error) {
					<p>{error.message}</p>
				}
			}`,
			'App.tsrx',
			{ runtimeImports: 'direct' },
		);

		expect(code).toContain("from '@tsrx/vue-runtime/error-boundary'");
		expect(code).toContain("from '@tsrx/vue-runtime/ref'");
		expect(code).not.toMatch(/from '@tsrx\/vue\//);
	});
});
runSharedTsxExpressionTsrxTests({ compile, name: 'vue', classAttrName: 'class' });
runSharedCompileTests({ compile, name: 'vue', classAttrName: 'class' });
runSharedCompileDiagnosticsTests({ compile_to_volar_mappings, name: 'vue' });
runSharedCodeBlockChildrenTests({ compile, name: 'vue' });
runSharedArrayRefTests({ compile, compile_to_volar_mappings, name: 'vue', merge: 'mergeRefs' });
runSharedClassFunctionComponentTests({ compile, compile_to_volar_mappings, name: 'vue' });
runSharedComponentParamsTests({ compile, compile_to_volar_mappings, name: 'vue' });
runSharedHookBodyTests({ compile, compile_to_volar_mappings, name: 'vue' });
runSharedAnonymousComponentTests({ compile, name: 'vue' });

describe('@tsrx/vue basic', () => {
	it('keeps default-exported component bindings consumable alongside named exports', () => {
		const { code } = compile(
			`export default function App() @{
				<div onClick={() => {}}>{'Default'}</div>
			}
			export { App };
			export function Named(props: { label: string }) @{
				<span>{props.label}</span>
			}`,
			'App.tsrx',
		);

		const source_file = ts.createSourceFile(
			'App.tsx',
			code,
			ts.ScriptTarget.Latest,
			true,
			ts.ScriptKind.TSX,
		);
		expect(
			/** @type {ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }} */ (
				source_file
			).parseDiagnostics.map((diagnostic) => diagnostic.code),
		).toEqual([]);

		const { outputText } = ts.transpileModule(code, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2022,
				jsx: ts.JsxEmit.React,
			},
		});

		const module = { exports: /** @type {Record<string, any>} */ ({}) };
		new Function('module', 'exports', 'require', outputText)(module, module.exports, () => ({
			defineVaporComponent,
		}));
		expect(module.exports.default).toBe(module.exports.App);
		expect(module.exports.default.__vapor).toBe(true);
		expect(module.exports.Named.__vapor).toBe(true);
	});

	it('merges defineVaporComponent into existing vue imports', () => {
		const { code } = compile(
			`import { ref } from 'vue';

			function App() @{
				const count = ref(0);
				<button>{count.value}</button>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("import { ref } from 'vue';");
		expect(code).toContain("import { defineVaporComponent } from 'vue-jsx-vapor';");
		expect(code.match(/defineVaporComponent/g)).toHaveLength(2);
	});

	it('wraps arrow components that contain nested functions', () => {
		const { code } = compile(
			`const Handler = ({ label, onPick }) => <button onClick={() => onPick(label)}>{label}</button>;
			const List = ({ items }) => {
				return <ul>{items.map((item) => <li>{item}</li>)}</ul>;
			};
			const parts = { Item: ({ label }) => <b onClick={() => label}>{label}</b> };`,
			'App.tsrx',
		);

		expect(code).toContain('const Handler = defineVaporComponent(({ label, onPick }) =>');
		expect(code).toContain('const List = defineVaporComponent(({ items }) =>');
		expect(code).toContain('Item: defineVaporComponent(({ label }) =>');
	});

	it('wraps a default-exported component that contains a nested function', () => {
		const { code } = compile(
			`export default function App() @{
				const pick = () => 1;
				<button onClick={pick}>x</button>
			}`,
			'App.tsrx',
		);

		// The declaration also binds `App` in the module, so keep that binding.
		expect(code).toContain('const App = defineVaporComponent(function App()');
		expect(code).toContain('export default App;');
		expect(code).not.toContain('export default const');
	});

	it('wraps components that return JSX through a local variable', () => {
		const { code } = compile(
			`function Card({ title }: { title: string }) {
				const element = <div class="card" title={title} />;
				return element;
			}

			function Badge({ on }: { on: boolean }) {
				let element;
				if (on) element = <b />;
				else element = <i />;
				return element;
			}

			function Factory() {
				const value = { a: 1 };
				return value;
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const Card = defineVaporComponent(function Card(');
		expect(code).toContain('const Badge = defineVaporComponent(function Badge(');
		expect(code).toContain('function Factory() {');
		expect(code).not.toContain('defineVaporComponent(function Factory');
	});

	it('wraps a returned local binding that holds JSX anywhere, like a returned expression', () => {
		const { code } = compile(
			`function Columns() {
				return [{ header: <b>Name</b> }];
			}

			function Config() {
				const config = { icon: <i />, label: 'x' };
				return config;
			}`,
			'App.tsrx',
		);

		// The direct return was already wrapped; the local binding follows the same rule.
		expect(code).toContain('const Columns = defineVaporComponent(function Columns(');
		expect(code).toContain('const Config = defineVaporComponent(function Config(');
	});

	it('moves a wrapped component above the first statement that reads it', () => {
		const { code } = compile(
			`export { Inner };
			type InnerType = typeof Inner;

			export function App() @{
				<Inner label="app" />
			}

			export const registry = { inner: Inner };
			const LABEL = 'label';

			export function Inner({ label = 'fixed' }: { label?: string }) @{
				<span>{label}{LABEL}</span>
			}

			function make() {
				return <Nested />;
				function Nested() {
					return <i />;
				}
			}`,
			'App.tsrx',
		);

		const inner = code.indexOf('export const Inner = defineVaporComponent');
		expect(inner).toBeGreaterThan(-1);
		expect(inner).toBeLessThan(code.indexOf('export const registry'));
		// Reads that run later (exports, types, function bodies) keep the source order.
		expect(code.indexOf('export { Inner }')).toBeLessThan(inner);
		expect(code.indexOf('type InnerType')).toBeLessThan(inner);
		expect(code.indexOf('export const App')).toBeLessThan(inner);
		expect(code.indexOf('const Nested = defineVaporComponent')).toBeLessThan(
			code.indexOf('return <Nested />'),
		);
	});

	it('does not move a component for reads that do not run while the module loads', () => {
		const { code } = compile(
			`class Holder {
				comp = Inner;
				method() {
					return Inner;
				}
			}
			const DEBUG = false;
			if (DEBUG) console.log(Inner);
			const ready = DEBUG && Inner;
			{
				const Inner = 'shadow';
				console.log(Inner);
			}
			try {
				run();
			} catch (Inner) {
				console.log(Inner);
			}
			const PREFIX = 'p';
			export function Inner({ label = PREFIX }: { label?: string }) @{
				<span>{label}</span>
			}`,
			'App.tsrx',
		);

		expect(code.indexOf('export const Inner = defineVaporComponent')).toBeGreaterThan(
			code.indexOf("const PREFIX = 'p'"),
		);
	});

	it('counts a read in a branch whose condition a nested scope redeclares', () => {
		const { code } = compile(
			`const DEBUG = false;
			{
				const DEBUG = true;
				if (DEBUG) console.log(Inner);
			}
			export function Inner() @{
				<i />
			}`,
			'App.tsrx',
		);

		expect(code.indexOf('export const Inner = defineVaporComponent')).toBeLessThan(
			code.indexOf('const DEBUG = true'),
		);
	});

	it('moves a component past a read in a static class field or a reachable branch', () => {
		const { code } = compile(
			`class Holder {
				static comp = Inner;
			}
			if (window.debug) console.log(Inner);
			export function Inner({ label = 'x' }: { label?: string }) @{
				<span>{label}</span>
			}`,
			'App.tsrx',
		);

		expect(code.indexOf('export const Inner = defineVaporComponent')).toBeLessThan(
			code.indexOf('class Holder'),
		);
	});

	it('reports a mutation through a parenthesized TypeScript wrapper in the editor too', () => {
		const { errors } = compile_to_volar_mappings(
			`const cfg = { size: 1 };
const registry = { card: Card };
(cfg as any).size = 2;
export function Card({ s = cfg }: { s?: { size: number } }) @{
	<div>{s.size}</div>
}`,
			'App.tsrx',
		);
		expect(errors.map((error) => error.code)).toEqual(['TSRX2028']);
	});

	it("moves a component past a namespace's own var", () => {
		const { code } = compile(
			`const X = 'outer';
export const registry = { inner: Inner };
namespace Types { var X = 1; }
export function Inner({ x = X }: { x?: string }) @{
	<span>{x}</span>
}`,
			'App.tsrx',
		);

		expect(code.indexOf('export const Inner = defineVaporComponent')).toBeLessThan(
			code.indexOf('export const registry'),
		);
	});

	it('moves a component past an ambient enum or namespace its prop default reads', () => {
		const { code } = compile(
			`export const registry = { inner: Inner };
declare enum Size { S }
declare namespace Defaults { const label: string; }
export function Inner({ size = Size, ns = Defaults }: { size?: unknown; ns?: unknown }) @{
	<span>{String(size)}{String(ns)}</span>
}`,
			'App.tsrx',
		);

		expect(code.indexOf('export const Inner = defineVaporComponent')).toBeLessThan(
			code.indexOf('export const registry'),
		);
	});

	it('reports a read above a component whose prop default reads a binding it would move past', () => {
		for (const [source, read_line] of [
			[
				`export const registry = { inner: Inner };
const PREFIX = 'p';
export function Inner({ label = PREFIX }: { label?: string }) @{
	<span>{label}</span>
}`,
				1,
			],
			[
				`class Holder {
	static comp = Inner;
}
var PREFIX = 'p';
export function Inner({ label = PREFIX }: { label?: string }) @{
	<span>{label}</span>
}`,
				2,
			],
			[
				`const registry = { card: Card };
const DEFAULT = 'x';
function Card({ title = DEFAULT }: { title?: string }) {
	const el = <div>{title}</div>;
	return el;
}`,
				1,
			],
			// Assigned, updated or mutated in the statements it would move past.
			[
				`let size = 1;
const registry = { card: Card };
size = 2;
function Card({ s = size }: { s?: number }) {
	const el = <div>{s}</div>;
	return el;
}`,
				2,
			],
			[
				`let size = 1;
const registry = { card: Card };
size++;
export function Card({ s = size }: { s?: number }) @{
	<div>{s}</div>
}`,
				2,
			],
			[
				`const cfg = { size: 1 };
const registry = { card: Card };
cfg.size = 2;
export function Card({ s = cfg }: { s?: { size: number } }) @{
	<div>{s.size}</div>
}`,
				2,
			],
			// Mutated through a TypeScript wrapper.
			[
				`const cfg = { size: 1 };
const registry = { card: Card };
(cfg as any).size = 2;
export function Card({ s = cfg }: { s?: { size: number } }) @{
	<div>{s.size}</div>
}`,
				2,
			],
			[
				`let cfg: { size: number } | null = { size: 1 };
const registry = { card: Card };
cfg!.size = 2;
export function Card({ s = cfg }: { s?: { size: number } | null }) @{
	<div>{s?.size}</div>
}`,
				2,
			],
			// Mutated through a pattern, `delete` or a parenthesized chain.
			[
				`const cfg = { size: 1 };
const registry = { card: Card };
[cfg.size] = [2];
export function Card({ s = cfg }: { s?: { size: number } }) @{
	<div>{s.size}</div>
}`,
				2,
			],
			[
				`const cfg = { size: 1 };
const registry = { card: Card };
({ size: (cfg as any).size } = { size: 2 });
export function Card({ s = cfg }: { s?: { size: number } }) @{
	<div>{s.size}</div>
}`,
				2,
			],
			[
				`const cfg: { size?: number } = { size: 1 };
const registry = { card: Card };
delete cfg.size;
export function Card({ s = cfg }: { s?: { size?: number } }) @{
	<div>{s.size}</div>
}`,
				2,
			],
			[
				`const cfg = { nested: { size: 1 } };
const registry = { card: Card };
(cfg?.nested).size = 2;
export function Card({ s = cfg }: { s?: { nested: { size: number } } }) @{
	<div>{s.nested.size}</div>
}`,
				2,
			],
			// An enum, a namespace or an `import x = …` alias compiles to a
			// binding set when it runs.
			[
				`export const registry = { inner: Inner };
enum Size { S = 1 }
export function Inner({ size = Size }: { size?: unknown }) @{
	<span>{String(size)}</span>
}`,
				1,
			],
			[
				`export const registry = { inner: Inner };
namespace Defaults { export const label = 'p'; }
export function Inner({ ns = Defaults }: { ns?: unknown }) @{
	<span>{String(ns)}</span>
}`,
				1,
			],
			[
				`namespace Defaults { export const label = 'p'; }
export const registry = { inner: Inner };
import Label = Defaults.label;
export function Inner({ label = Label }: { label?: string }) @{
	<span>{label}</span>
}`,
				2,
			],
		]) {
			/** @type {any} */
			let thrown = null;
			try {
				compile(source, 'App.tsrx');
			} catch (error) {
				thrown = error;
			}
			const name = source.includes('Card') ? 'Card' : 'Inner';
			expect(thrown, source).toBeInstanceOf(Error);
			expect(thrown.code).toBe('TSRX2028');
			expect(thrown.message).toContain(`'${name}' is read here before its declaration.`);
			expect(thrown.message).toContain(`Move the declaration of '${name}' above this read.`);
			expect(thrown.loc.start.line).toBe(read_line);
		}

		const { errors } = compile_to_volar_mappings(
			`export const registry = { inner: Inner };
const PREFIX = 'p';
export function Inner({ label = PREFIX }: { label?: string }) @{
	<span>{label}</span>
}`,
			'App.tsrx',
		);
		expect(errors.map((error) => error.code)).toEqual(['TSRX2028']);
	});

	it('reads props.children from the default slot when no children prop is passed', () => {
		const { code } = compile(
			`function Card(props: { title: string; children?: JSX.Element }) @{
				<section>
					<h2>{props.title}</h2>
					{props.children}
				</section>
			}

			const Box = ({ children: kids }) => <div>{kids}</div>;

			function Panel(props: { children?: JSX.Element }) @{
				const { children } = props;
				<aside>{children}</aside>
			}

			function Plain(props: { title: string }) @{
				<h2>{props.title}</h2>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("import { useSlots as _$_useSlots } from 'vue';");
		// Each render site renders the slot; nested children win over the prop.
		expect(code).toContain(
			'const Card = defineVaporComponent(function Card(props: { title: string; children?: JSX.Element }) {\n\tconst _$_Card_slots = _$_useSlots();',
		);
		expect(code).toContain('{_$_Card_slots.default?.() ?? props.children}');
		expect(code).toContain('{_$_Box_slots.default?.() ?? kids}');
		expect(code).toContain('const { children } = props;');
		expect(code).toContain('<aside>{_$_Panel_slots.default?.() ?? children}</aside>');
		expect(code.match(/_\$_useSlots\(\)/g)).toHaveLength(3);
	});

	it('tests whether the slot exists where a read only tests the children', () => {
		const { code } = compile(
			`function Maybe(props: { children?: JSX.Element }) @{
				<div>{props.children ? <p>{props.children}</p> : null}{!props.children && 'empty'}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			'{_$_Maybe_slots.default ?? props.children\n\t\t\t? <p>{_$_Maybe_slots.default?.() ?? props.children}</p>',
		);
		expect(code).toContain("{!(_$_Maybe_slots.default ?? props.children) && 'empty'}");
	});

	it('tests whether the slot exists in comparisons with null or undefined and in Boolean()', () => {
		const { code } = compile(
			`function Maybe(props: { children?: JSX.Element }) @{
				<div>
					{props.children != null ? <p>{props.children}</p> : null}
					{Boolean(props.children) && 'some'}
					{undefined === props.children ? 'none' : 'some'}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('(_$_Maybe_slots.default ?? props.children) != null');
		expect(code).toContain('<p>{_$_Maybe_slots.default?.() ?? props.children}</p>');
		expect(code).toContain('Boolean(_$_Maybe_slots.default ?? props.children)');
		expect(code).toContain('undefined === (_$_Maybe_slots.default ?? props.children)');
	});

	it('moves any children default into its reads, so TSRX2029 does not apply to it', () => {
		const { code } = compile(
			`function Card({ children = <i /> }: { children?: JSX.Element }) @{
				<div>{children}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			'<div>{_$_Card_slots.default?.() ?? (children === void 0 ? <i /> : children)}</div>',
		);
	});

	it('falls back from the slot to the prop to a destructured children default', () => {
		const { code } = compile(
			`function Card({ children = 'none' }: { children?: string }) @{
				<p>{children}</p>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('function Card({ children }: { children?: string })');
		// Like the destructuring default, it replaces only `undefined`, so an
		// explicit `children={null}` stays `null`.
		expect(code).toContain(
			"<p>{_$_Card_slots.default?.() ?? (children === void 0 ? 'none' : children)}</p>",
		);
	});

	it('names the slot per component, so a nested component reads its own and the outer slot', () => {
		const { code } = compile(
			`function Outer(props: { children?: JSX.Element }) @{
				function Inner(p: { children?: JSX.Element }) @{
					<span>{p.children}{props.children}</span>
				}
				<Inner><b /></Inner>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			'{_$_Inner_slots.default?.() ?? p.children}{_$_Outer_slots.default?.() ?? props.children}',
		);
	});

	it('keeps authored slot names, type-only imports, catch parameters and deletes intact', () => {
		const { code } = compile(
			`import type { useSlots } from 'vue';
			import { useSlots as mySlots } from './slots';
			const __slots = mySlots();

			export function Card(props: { children?: JSX.Element }) @{
				delete props.children;
				<i>{props.children}{__slots.default()}</i>
			}

			export function Other({ children }: { children?: JSX.Element }) @{
				try {
					JSON.parse('x');
				} catch (children) {
					console.log(children);
				}
				for (const children of [1]) console.log(children);
				<i>{children}</i>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("import { useSlots as _$_useSlots } from 'vue';");
		expect(code).toContain("import type { useSlots } from 'vue';");
		expect(code).toContain('delete props.children;');
		expect(code).toContain('{_$_Card_slots.default?.() ?? props.children}{__slots.default()}');
		expect(code).toContain('} catch(children) {\n\t\tconsole.log(children);');
		expect(code).toContain('for (const children of [1]) console.log(children);');
		expect(code).toContain('<i>{_$_Other_slots.default?.() ?? children}</i>');
	});

	it('reads children destructured from props in a nested block from the default slot', () => {
		const { code } = compile(
			`export function Card(props: any) @{
				const kids = 'outer';
				<div>
					@if (props.open) {
						const { children: kids = 'none' } = props;
						type Kids = typeof kids;
						type Keyed = { [kids in 'x']: kids };
						<p>{kids}</p>
					}
					@if (props.open) {
						let { children: edited } = props;
						edited = 'edited';
						<p>{edited}</p>
					}
					@if (props.open) {
						const props = { children: 'mine' };
						const { children: mine } = props;
						<p>{mine}</p>
					}
					<i>{kids}</i>
				</div>
			}`,
			'Card.tsrx',
		);

		expect(code).toContain('<p>{_$_Card_slots.default?.() ?? kids}</p>');
		expect(code).toContain('type Kids = typeof kids;');
		expect(code).toContain("type Keyed = {[kids in 'x']: kids};");
		// A `let` can be assigned, and a block's own `props` isn't the component's.
		expect(code).toContain('<p>{edited}</p>');
		expect(code).toContain('<p>{mine}</p>');
		expect(code).toContain('<i>{kids}</i>');
	});

	it("leaves a @catch helper's reassigned let of the children as written", () => {
		const { code } = compile(
			`export function Card(props: any) @{
				@try {
					<b>{'body'}</b>
				} @pending {
					<i />
				} @catch (e) {
					let { children: kids } = props;
					kids = 'edited';
					<p>{kids}</p>
				}
			}`,
			'Card.tsrx',
		);

		expect(code).toContain('<p>{kids}</p>');
	});

	it('leaves typeof of a destructured children binding a type', () => {
		const { code } = compile(
			`export function Card(props: any) @{
				const { children: kids } = props;
				type Kids = typeof kids;
				<p>{kids}</p>
			}`,
			'Card.tsrx',
		);

		expect(code).toContain('type Kids = typeof kids;');
		expect(code).toContain('<p>{_$_Card_slots.default?.() ?? kids}</p>');
	});

	it('leaves children reads alone when props is shadowed', () => {
		const { code } = compile(
			`function Card(props) @{
				const read = (props) => props.children;
				<div onClick={read}>{'x'}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const read = (props) => props.children;');
		expect(code).not.toContain('useSlots');
	});

	it('leaves children reads alone where a switch, class or static block declares props', () => {
		const { code } = compile(
			`function Card(props: any) @{
				const use = (value: unknown) => value;
				switch (0) {
					case 0:
						const props = { children: 'case' };
						use(props.children);
				}
				const C = class props {
					static children = 'class';
					static read = props.children;
				};
				class D {
					static {
						const props = { children: 'static' };
						use(props.children);
					}
				}
				use([C, D]);
				<div>{'x'}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('use(props.children);\n\t}');
		expect(code).toContain('static read = props.children;');
		expect(code).not.toContain('useSlots');
	});

	it('keeps props.children as written in Volar TSX', () => {
		const { code } = compile_to_volar_mappings(
			`function Card(props: { children?: JSX.Element }) @{
				<section>{props.children}</section>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('{props.children}');
		expect(code).not.toContain('useSlots');
	});

	it('accepts the destructured prop defaults vue-jsx-vapor keeps', () => {
		for (const fallback of [
			"'x'",
			'1',
			'true',
			'null',
			'undefined',
			'SIZE',
			'[]',
			'{ a: 1 }',
			'() => 1',
			'function () { return 1; }',
			'(2 as number)',
			'SIZE!',
		]) {
			const source = `const SIZE = 2;
export function Card({ s = ${fallback} }: { s?: unknown }) @{
	<div>{String(s)}</div>
}`;
			expect(() => compile(source, 'App.tsrx'), fallback).not.toThrow();
		}
	});

	it('reports a destructured prop default vue-jsx-vapor drops', () => {
		for (const fallback of [
			'cfg.size',
			'Math.max(3, 4)',
			'`t`',
			'-1',
			'SIZE + 1',
			'/x/',
			'10n',
			'SIZE ? 1 : 2',
			'(SIZE satisfies number)',
		]) {
			for (const source of [
				`const cfg = { size: 1 };
const SIZE = 2;
export function Card({ s = ${fallback} }: { s?: unknown }) @{
	<div>{String(s)}</div>
}`,
				// A component main left unwrapped, newly wrapped here.
				`const cfg = { size: 1 };
const SIZE = 2;
function Card({ s = ${fallback} }: { s?: unknown }) {
	const el = <div>{String(s)}</div>;
	return el;
}`,
			]) {
				/** @type {any} */
				let thrown = null;
				try {
					compile(source, 'App.tsrx');
				} catch (error) {
					thrown = error;
				}
				expect(thrown, `${fallback}\n${source}`).toBeInstanceOf(Error);
				expect(thrown.code).toBe('TSRX2029');
				expect(thrown.message).toContain("Vue TSRX cannot keep this default for 's'");
				expect(thrown.message).toContain('read the prop where you use it instead');
				expect(thrown.loc.start.line).toBe(3);
			}
		}

		const { errors } = compile_to_volar_mappings(
			`const cfg = { size: 1 };
export function Card({ s = cfg.size }: { s?: number }) @{
	<div>{s}</div>
}`,
			'App.tsrx',
		);
		expect(errors.map((error) => error.code)).toEqual(['TSRX2029']);
		expect(errors[0].message).toContain(
			'for example `{props.s === undefined ? cfg.size : props.s}`, or derive it in a `computed`.',
		);

		const renamed = compile_to_volar_mappings(
			`const cfg = { size: 1 };
export function Card({ s: size = cfg.size }: { s?: number }) @{
	<div>{size}</div>
}`,
			'App.tsrx',
		);
		expect(renamed.errors[0].message).toContain(
			'for example `{props.s === undefined ? cfg.size : props.s}`',
		);
	});

	it('reports a destructured prop key vue-jsx-vapor reads as another prop or leaves out', () => {
		for (const [params, key, message, example] of [
			// vue-jsx-vapor reads a computed name as the prop with that name.
			[
				'{ [k]: v = cfg.size }',
				'k',
				"reads `[k]` as the prop 'k'",
				'{props[k] === undefined ? cfg.size : props[k]}',
			],
			[
				'{ [k]: v = 3 }',
				'k',
				"reads `[k]` as the prop 'k'",
				'{props[k] === undefined ? 3 : props[k]}',
			],
			['{ [k]: v }', 'k', "reads `[k]` as the prop 'k'", '{props[k]}'],
			['{ t, [k]: v }', 'k', "reads `[k]` as the prop 'k'", '{props[k]}'],
			['{ [k]: { a: v } }', 'k', "reads `[k]` as the prop 'k'", null],
			['{ t: { [k]: v } }', 'k', "reads `[k]` as the prop 'k'", '{props.t?.[k]}'],
			['{ t: [{ [k]: v }] }', 'k', "reads `[k]` as the prop 'k'", '{props.t?.[0]?.[k]}'],
			// It leaves out any other key. With no key it reads, the component gets no
			// prop options, so Vue passes it no props.
			["{ ['s']: v = 3 }", "'s'", "the prop at `['s']`", '{props.s === undefined ? 3 : props.s}'],
			["{ ['s']: v, t }", "'s'", "the prop at `['s']`", '{props.s}'],
			["{ 's': v }", "'s'", "the prop at `'s'`", '{props.s}'],
			[
				"{ 'a-b': v = 1, t }",
				"'a-b'",
				"the prop at `'a-b'`",
				'{props.aB === undefined ? 1 : props.aB}',
			],
			['{ [1]: v }', '1', 'the prop at `[1]`', '{props[1]}'],
			['{ [`s`]: v, ...rest }', '`s`', 'the prop at `[`s`]`', '{props.s}'],
			['{ [obj.k]: v }', 'obj.k', 'the prop at `[obj.k]`', '{props[obj.k]}'],
			["{ [k + '']: v }", "k + ''", "the prop at `[k + '']`", "{props[k + '']}"],
			["{ t: { 's': v } }", "'s'", "the prop at `'s'`", '{props.t?.s}'],
			["{ t: { 'a-b': v } }", "'a-b'", "the prop at `'a-b'`", '{props.t?.["a-b"]}'],
		]) {
			const source = `const cfg = { size: 1 };
const k = 's';
const obj = { k: 's' };
export function Card(${params}: any) @{
	<div>{String(v)}</div>
}`;
			/** @type {any} */
			let thrown = null;
			try {
				compile(source, 'App.tsrx');
			} catch (error) {
				thrown = error;
			}
			expect(thrown, params).toBeInstanceOf(Error);
			expect(thrown.code, params).toBe('TSRX2031');
			expect(thrown.message, params).toContain(message);
			expect(thrown.message, params).toContain('read the prop where you use it instead');
			if (example) expect(thrown.message, params).toContain(`for example \`${example}\``);
			else expect(thrown.message, params).not.toContain('for example');
			expect(thrown.loc.start, params).toEqual({
				line: 4,
				column: 'export function Card('.length + params.indexOf(key),
			});

			const { errors } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(
				errors.map((error) => error.code),
				params,
			).toEqual(['TSRX2031']);
		}

		// A key that spans lines is shown on one line.
		const { errors } = compile_to_volar_mappings(
			`const k = 's';
export function Card({ t, [k +
	'']: v }: any) @{
	<div>{String(v)}</div>
}`,
			'App.tsrx',
		);
		expect(errors.map((error) => error.message)).toEqual([
			expect.stringContaining("the prop at `[k + '']`"),
		]);
	});

	it('reports a default inside a destructured prop, which vue-jsx-vapor applies only to a missing prop', () => {
		for (const [params, fallback, path, example] of [
			[
				'{ s: { a: v = cfg.size } }',
				'cfg.size',
				's.a',
				'{props.s?.a === undefined ? cfg.size : props.s?.a}',
			],
			['{ s: { a: v = 3 } }', '3', 's.a', '{props.s?.a === undefined ? 3 : props.s?.a}'],
			['{ s: [v = 1] }', '1', 's[0]', '{props.s?.[0] === undefined ? 1 : props.s?.[0]}'],
			['{ s: { t: { a } = {} } }', '{}', 's.t', null],
		]) {
			const source = `const cfg = { size: 1 };
export function Card(${params}: any) @{
	<div>{String(v)}</div>
}`;
			const { errors } = compile_to_volar_mappings(source, 'App.tsrx');
			expect(
				errors.map((error) => error.code),
				params,
			).toEqual(['TSRX2029']);
			expect(errors[0].message, params).toContain(
				`cannot keep this default for '${path}': vue-jsx-vapor applies a default inside a destructured prop only when the whole prop is missing`,
			);
			if (example) expect(errors[0].message, params).toContain(`for example \`${example}\``);
			else expect(errors[0].message, params).not.toContain('for example');
			expect(errors[0].loc.start, params).toEqual({
				line: 2,
				column: 'export function Card('.length + params.indexOf(fallback),
			});
		}
	});

	it('reports a props parameter with a default, which vue-jsx-vapor skips', () => {
		for (const [param, fallback] of [
			['{ s: v }: { s?: number } = {}', '{}'],
			['props: { s?: number } = { s: 1 }', '{ s: 1 }'],
		]) {
			const { errors } = compile_to_volar_mappings(
				`export function Card(${param}) @{
	<div>{String(v)}</div>
}`,
				'App.tsrx',
			);
			expect(
				errors.map((error) => error.code),
				param,
			).toEqual(['TSRX2031']);
			expect(errors[0].message, param).toContain(
				`cannot read a props parameter with a default: vue-jsx-vapor skips it, so this component gets no props. Remove \`= ${fallback}\`; Vue always passes a props object.`,
			);
			expect(errors[0].loc.start, param).toEqual({
				line: 1,
				column: 'export function Card('.length + param.lastIndexOf(fallback),
			});
		}
	});

	it("reports a rest element inside a prop that vue-jsx-vapor doesn't give the rest of it", () => {
		for (const [params, rests, path] of [
			// The last rest element of the pattern gets the component's attrs.
			['{ t: { a, ...r } }', ['...r'], 't'],
			['{ t: [a, ...r] }', ['...r'], 't'],
			// An array's rest element gets the whole array.
			['{ t: [a, ...r], ...rest }', ['...r'], 't'],
			// Any other gets the rest as it was at setup.
			['{ t: { a, ...r }, ...rest }', ['...r'], 't'],
			['{ t: [{ a, ...r }], ...rest }', ['...r'], 't[0]'],
			['{ t: { a, ...r }, u: { b, ...q } }', ['...r', '...q'], null],
		]) {
			const { errors } = compile_to_volar_mappings(
				`export function Card(${params}: any) @{
	<div>{String(a)}</div>
}`,
				'App.tsrx',
			);
			expect(
				errors.map((error) => error.code),
				params,
			).toEqual(rests.map(() => 'TSRX2031'));
			if (path) {
				expect(errors[0].message, params).toContain(
					`cannot read this rest element inside '${path}': vue-jsx-vapor doesn't keep it as the rest of '${path}'.`,
				);
			}
			expect(
				errors.map((error) => error.loc.start),
				params,
			).toEqual(
				rests.map((rest) => ({
					line: 1,
					column: 'export function Card('.length + params.indexOf(rest),
				})),
			);
		}
	});

	it('accepts destructured props vue-jsx-vapor reads as written', () => {
		for (const params of [
			'{ s: v, t = 1 }',
			'{ s: [v, w] }',
			'{ s: { a: v } }',
			// A prop's own default, which vue-jsx-vapor keeps for an object literal.
			'{ s: { a: v } = {} }',
			// The pattern's own rest element gets the attrs, which are the props it
			// doesn't declare.
			'{ s: v, ...rest }',
			'{ ...rest }',
		]) {
			const source = `export function Card(${params}: any) @{
	<div>{String(v)}</div>
}`;
			expect(() => compile(source, 'App.tsrx'), params).not.toThrow();
		}
	});

	it('rejects the removed `&{ ... }` lazy destructuring syntax', () => {
		expect(() =>
			compile(
				`function Child(&{ count }: { count: number }) @{
					<pre>{count}</pre>
				}`,
				'App.tsrx',
			),
		).toThrow();
	});

	it('keeps return-value branches in component callback props as plain conditionals', () => {
		const { code } = compile(
			`function Test() @{
				<Page
					params={{
						menuAlt: (isAdmin) => {
							if (isAdmin) {
								return ['Delete', 'Edit'];
							}
						},
						direct: () => {
							return ['View'];
						},
						bySwitch: (role) => {
							switch (role) {
								case 'admin':
									return ['Edit'];
								default:
									return ['View'];
							}
						},
						byForOf: (items) => {
							for (const item of items) {
								if (item.active) {
									return [item.label];
								}
							}

							return ['Empty'];
						},
						byTry: (load) => {
							try {
								return [load()];
							} catch (error) {
								return ['Error'];
							}
						},
					}}
				/>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('menuAlt: (isAdmin) => {');
		expect(code).toContain('if (isAdmin)');
		expect(code).toContain("return ['Delete', 'Edit'];");
		expect(code).toContain('direct: () => {');
		expect(code).toContain("return ['View'];");
		expect(code).toContain('bySwitch: (role) => {');
		expect(code).toContain('switch (role)');
		expect(code).toContain('byForOf: (items) => {');
		expect(code).toContain('for (const item of items)');
		expect(code).toContain("return ['Empty'];");
		expect(code).toContain('byTry: (load) => {');
		expect(code).toContain("return ['Error'];");
	});

	it('keeps expression child arrays in fragment and JSX callback props', () => {
		const { code } = compile(
			`function Child(props) @{
					<section />
				}

			function App() @{
					<Child
							fragment={() => <>{[<>Delete</>, <>Edit</>]}</>}
							native={() => <>{[<>Delete</>, <>Edit</>]}</>}
				/>
			}`,
			'App.tsrx',
		);

		expect(code).toMatch(/fragment={\(\) => {\s+return <>{\[<>Delete<\/>, <>Edit<\/>\]}<\/>;/);
		expect(code).toMatch(/native={\(\) => {\s+return <>{\[<>Delete<\/>, <>Edit<\/>\]}<\/>;/);
	});

	it('emits scoped CSS and applies the scope hash to host elements', () => {
		const { code, css, cssHash } = compile(
			`function App() @{
				<>
					<div class="card">{'Hi'}</div>

					<style>
						.card {
							color: red;
						}
					</style>
				</>
			}`,
			'App.tsrx',
		);

		expect(css).not.toBe('');
		expect(code).toContain(`class="card ${cssHash}"`);
		expect(css).toContain(`.card.${cssHash}`);
		expect(css).toContain('color: red;');
	});

	// Vue's `mergeProps` joins `class` across attributes and spreads itself.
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

	for (const [label, existing] of [
		['a namespace import', "import * as ref from '@tsrx/vue/ref';"],
		['a type-only import', "import type { RefValue } from '@tsrx/vue/ref';"],
	]) {
		it(`imports a scope class helper on its own beside ${label} of the same module`, () => {
			const { code } = compile(
				`${existing}

				export function App(props: { c?: string }) @{
					<>
						<style>span { color: red; }</style>
						<span class={props.c} />
					</>
				}`,
				'App.tsrx',
			);

			expect(code).toContain(existing);
			expect(code).toContain(
				"import { join_scope_class as __join_scope_class } from '@tsrx/vue/ref';",
			);
		});
	}

	it('leaves host spreads as written beside the scope classes', () => {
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

		expect(code).not.toContain('merge_spread_class');
		// The spread binds its ref bag in place, so it stays reactive (#864).
		expect(code).toMatch(
			new RegExp(
				`<span \\{\\.\\.\\.\\((\\w+) = __normalize_spread_props_for_ref_attr\\(props\\)\\)\\} ref=\\{\\1\\?\\.ref\\} class="${cssHash}" />`,
			),
		);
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

	it('lowers dynamic tag syntax to a scoped component alias', () => {
		const { code } = compile(
			`function App() @{
				const Tag = 'section';
				<{Tag} class="host">{'hello'}</{Tag}>
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import { element_tag as _$_element_tag } from '@tsrx/vue/element-tag';",
		);
		expect(code).toContain('const TsrxDynamic_1 = _$_element_tag(Tag);');
		expect(code).toContain(`<TsrxDynamic_1 class="host">{'hello'}</TsrxDynamic_1>`);
		expect(code).not.toContain('@tsrx/vue/dynamic');
	});

	it('imports element_tag from the runtime package with direct runtime imports', () => {
		const { code } = compile(
			`function App() @{
				const Tag = 'section';
				<{Tag} class="host">{'hello'}</{Tag}>
			}`,
			'App.tsrx',
			{ runtimeImports: 'direct' },
		);

		expect(code).toContain(
			"import { element_tag as _$_element_tag } from '@tsrx/vue-runtime/element-tag';",
		);
		expect(code).toContain('const TsrxDynamic_1 = _$_element_tag(Tag);');
		expect(code).not.toContain('@tsrx/vue/element-tag');
	});

	it("doesn't take a name an authored binding has for element_tag", () => {
		const { code } = compile(
			`const _tsrx_dynamic = 42;
			function App() @{
				const element_tag = 'x';
				<{'section'}>{element_tag + _tsrx_dynamic}</{'section'}>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("const TsrxDynamic_1 = _$_element_tag('section');");
		expect(code).toContain('const _tsrx_dynamic = 42;');

		const authored = compile(
			`function App() @{
				const _$_element_tag = 42;
				<{'section'}>{_$_element_tag}</{'section'}>
			}`,
			'App.tsrx',
		).code;
		expect(authored).toContain(
			"import { element_tag as _$_element_tag_1 } from '@tsrx/vue/element-tag';",
		);
		expect(authored).toContain("const TsrxDynamic_1 = _$_element_tag_1('section');");
	});

	it('imports element_tag only for a module with a dynamic tag', () => {
		const { code } = compile(
			`function App() @{
				<section class="host">{'hello'}</section>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('element-tag');
		expect(code).not.toContain('_$_element_tag');
	});

	it('declares dynamic tag aliases inside the owning control-flow scope', () => {
		const { code } = compile(
			`function App({ items }) @{
				@for (const item of items) {
					<{item.tag} class="row">{item.label}</{item.tag}>
				}
			}`,
			'App.tsrx',
		);

		const callback_start = code.indexOf('(item) =>');
		const declaration = code.indexOf('const TsrxDynamic_1 = _$_element_tag(item.tag);');
		expect(callback_start).toBeGreaterThan(-1);
		expect(declaration).toBeGreaterThan(callback_start);
	});

	it('keeps the Dynamic component shape in type-only output for dynamic tags', () => {
		const { code } = compile_to_volar_mappings(
			`function App() @{
				const Tag = 'section';
				<{Tag} class="host">{'hello'}</{Tag}>
			}`,
			'App.tsrx',
			{ loose: true },
		);

		expect(code).toContain(`import { Dynamic as TsrxDynamic } from '@tsrx/vue/dynamic';`);
		expect(code).toContain(`<TsrxDynamic is={Tag} class="host"`);
	});

	it('lowers reference-free dynamic tags in type-only output instead of hoisting them raw', () => {
		const { code } = compile_to_volar_mappings(
			`function Test() @{
				<{'div'} class="hello">{'Content'}</{'div'}>
			}`,
			'App.tsrx',
			{ loose: true },
		);

		expect(code).toContain(`<TsrxDynamic is={'div'} class="hello"`);
		expect(code).not.toContain('<{');
	});

	it('ref={fn} on a DOM element compiles to ref={fn}', () => {
		const { code } = compile(
			`function App() @{
				function capture(node: HTMLDivElement) {}
				<div ref={capture}>{'x'}</div>
			}`,
			'App.tsrx',
		);

		expect(code).toMatch(/ref=\{capture\}/);
	});

	it('keeps Vue host ref expressions clean in Volar TSX while disabling prop verification', () => {
		const source = `function App() @{
			<div ref={(node: HTMLDivElement) => {}}>{'x'}</div>
		}`;
		const result = compile_to_volar_mappings(source, 'App.tsrx');
		const generated_ref_offset = result.code.indexOf('ref=');
		const ref_mapping = result.mappings.find(
			(mapping) =>
				mapping.generatedOffsets[0] === generated_ref_offset &&
				mapping.generatedLengths[0] === 'ref'.length,
		);

		expect(result.code).toContain('ref={(node: HTMLDivElement) => {}}');
		expect(result.code).not.toContain('as any');
		expect(ref_mapping?.data.verification).toBe(false);
	});

	it('keeps named component ref props direct in Volar TSX for completions', () => {
		const source = `import { ref } from 'vue';

		function NamedForwardInput(props: { type: string; input_ref?: any }) @{
			<input type={props.type} ref={props.input_ref} />
		}

		const named_vue_ref_object = ref<HTMLInputElement | null>(null);

		function App() @{
			<NamedForwardInput type="text" input_ref={named_vue_ref_object} />
		}`;
		const result = compile_to_volar_mappings(source, 'App.tsrx');
		const source_prop_offset = source.indexOf('input_ref={named_vue_ref_object');
		const generated_prop_offset = result.code.indexOf('input_ref={named_vue_ref_object');
		const prop_mapping = result.mappings.find(
			(mapping) =>
				mapping.sourceOffsets[0] === source_prop_offset &&
				mapping.generatedOffsets[0] === generated_prop_offset &&
				mapping.generatedLengths[0] === 'input_ref'.length,
		);

		expect(result.code).toContain(
			'<NamedForwardInput type="text" input_ref={named_vue_ref_object} />',
		);
		expect(result.code).not.toContain('create_ref_prop');
		expect(prop_mapping?.data.completion).toBe(true);
		expect(prop_mapping?.data.verification).toBe(true);
	});

	it('maps Vue function components to the generated function in Volar TSX', () => {
		const source = `import { ref } from 'vue';

		function App() @{
			const count = ref(0);
			<button>{count.value}</button>
		}`;
		const result = compile_to_volar_mappings(source, 'App.tsrx');
		const source_function_offset = source.indexOf('function');
		const source_name_offset = source.indexOf('App');
		const generated_function_keyword_offset = result.code.indexOf('function App');
		const generated_function_name_offset = generated_function_keyword_offset + 'function '.length;
		const generated_define_offset = result.code.indexOf('defineVaporComponent(function App');
		const generated_outer_name_offset = result.code.indexOf('const App') + 'const '.length;
		const find_generated_mapping = (offset) =>
			result.mappings.find(
				(mapping) =>
					mapping.generatedOffsets[0] <= offset &&
					offset < mapping.generatedOffsets[0] + mapping.generatedLengths[0],
			);
		const name_mappings = result.mappings.filter(
			(mapping) =>
				mapping.sourceOffsets[0] === source_name_offset && mapping.lengths[0] === 'App'.length,
		);
		const function_keyword_mapping = result.mappings.find(
			(mapping) =>
				mapping.sourceOffsets[0] === source_function_offset &&
				mapping.lengths[0] === 'function'.length,
		);

		expect(name_mappings).toHaveLength(1);
		expect(name_mappings[0].generatedOffsets[0]).toBe(generated_function_name_offset);
		expect(function_keyword_mapping?.generatedOffsets[0]).toBe(generated_function_keyword_offset);
		expect(find_generated_mapping(generated_define_offset)).toBeUndefined();
		expect(find_generated_mapping(generated_outer_name_offset)).toBeUndefined();
	});

	it('allows ref={...} on composite components as normal Vue JSX', () => {
		const { code } = compile(
			`function Child(props) @{
					<input {...props} />
				}

				function App() @{
					function inputRef(node: HTMLInputElement | null) {}
					<Child ref={inputRef} />
				}`,
			'App.tsrx',
		);

		expect(code).toContain('ref={inputRef}');
	});

	it('preserves explicit mergeRefs calls', () => {
		const { code } = compile(
			`import { mergeRefs } from '@tsrx/vue/ref';

			function App() @{
				function a(node: HTMLInputElement | null) {}
				function b(node: HTMLInputElement | null) {}
				function c(node: HTMLInputElement | null) {}
				<input ref={mergeRefs(a, b, c)} />
			}`,
			'App.tsrx',
		);

		expect(code).toContain('ref={mergeRefs(a, b, c)}');
		expect(code).not.toContain('__mergeRefs');
	});

	it('allows named ref props through components and normalizes host spreads', () => {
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

		expect(code).toContain("from '@tsrx/vue/ref'");
		expect(code).toContain('{...{ input_ref: input }}');
		expect(code).toContain('let Child__spread_props1;');
		expect(code).toContain(
			'{...(Child__spread_props1 = __normalize_spread_props_for_ref_attr(props))}',
		);
		expect(code).toContain('ref={Child__spread_props1?.ref}');
		expect(code.match(/__normalize_spread_props_for_ref_attr\(/g)).toHaveLength(1);
	});

	it('keeps component ref-like props ordinary without host spreads', () => {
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

		expect(code).not.toContain("from '@tsrx/vue/ref'");
		expect(code).toContain('{...{ input_ref: input }}');
		expect(code).not.toContain('normalize_spread_props');
	});

	it('normalizes multiple host spreads once while merging one explicit ref', () => {
		const { code } = compile(
			`function App() @{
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

	it('merges a ref written before a host spread last, as vue-jsx-vapor applies it', () => {
		const { code } = compile(
			`function App() @{
			const bag = {};
			function cb(_node) {}
			<input ref={cb} {...bag} />
		}`,
			'App.tsrx',
		);

		expect(code).toContain(
			'<input {...(App__spread_props1 = __normalize_spread_props_for_ref_attr(bag))} ref={__mergeRefs(cb, App__spread_props1?.ref)} />',
		);
	});

	it('rejects multiple ref={...} attributes on the same element', () => {
		expect(() =>
			compile(
				`function App() @{
					function a(node: HTMLInputElement | null) {}
					function b(node: HTMLInputElement | null) {}
					<input ref={a} ref={b} />
				}`,
				'App.tsrx',
			),
		).toThrow(/multiple `ref=\{\.\.\.\}` attributes/);
	});

	it('rejects multiple ref={...} on the same composite component', () => {
		expect(() =>
			compile(
				`function Child(props) @{
					<input {...props} />
				}

				function App() @{
					function a(node: HTMLInputElement | null) {}
					function b(node: HTMLInputElement | null) {}
					<Child ref={a} ref={b} />
				}`,
				'App.tsrx',
			),
		).toThrow(/multiple `ref=\{\.\.\.\}` attributes/);
	});

	it('preserves host innerHTML props', () => {
		const { code } = compile(
			`function App() @{
				const markup = '<strong>safe enough</strong>';
				<div class="target" innerHTML={markup} />
			}`,
			'App.tsrx',
		);

		expect(code).toContain('innerHTML={markup}');
	});

	it('rejects removed {html expr} syntax', () => {
		expect(() =>
			compile(
				`function App() @{
					const markup = '<strong>safe enough</strong>';
					<div>{html markup}</div>
				}`,
				'App.tsrx',
			),
		).toThrow();
	});

	it('compiles a simple if block in component bodies', () => {
		const { code } = compile(
			`function App({ visible }) @{
				@if (visible) {
					<div>{'Visible'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain("return visible ? <div>{'Visible'}</div> : null;");
		expect(code).not.toContain('__static');
		expect(code).not.toContain('not yet supported in Vue TSRX');
	});

	it('compiles if/else chains in component bodies', () => {
		const { code } = compile(
			`function App({ visible }) @{
				@if (visible) {
					<div>{'Visible'}</div>
				} @else {
					<div>{'Hidden'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain("return visible ? <div>{'Visible'}</div> : <div>{'Hidden'}</div>;");
		expect(code).not.toContain('__static');
	});

	it('leaves a static @for row in place', () => {
		// Vapor JSX evaluates to a DOM node, so a module-level static would be one
		// node that every row moves (#1240).
		const { code } = compile(
			`function App(props: { items: string[] }) @{
				<ul>
					@for (const item of props.items) {
						<li>{'row'}</li>
					}
				</ul>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("{(item) => <li>{'row'}</li>}");
		expect(code).not.toContain('__static');
	});

	it('rejects return statements inside template @if branches', () => {
		expect(() =>
			compile(
				`function App() @{
					const count = 0;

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

	it('allows component-body guard returns before TSRX output', () => {
		const { code } = compile(
			`import { ref } from 'vue';

			function App() {
				const skip = ref(false);
				if (skip.value) {
					return null;
				}

				const count = ref(0);
				return <button>{count.value}</button>;
			}`,
			'App.tsrx',
		);

		expect(code).toContain('if (skip.value) {');
		expect(code).toContain('return null;');
		expect(code).toContain('const count = ref(0);');
		expect(code).toContain('<button>{count.value}</button>');
	});

	it('compiles for...of statements in component bodies', () => {
		const { code } = compile(
			`function App({ items }) @{
				@for (const item of items) {
					<div>{item}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			'<__VaporFor in={_$_for_items(items)}>{(item) => <div>{item}</div>}</__VaporFor>',
		);
		expect(code).toContain(
			"import { defineVaporComponent, VaporFor as __VaporFor } from 'vue-jsx-vapor';",
		);
		expect(code).not.toContain('not yet supported in Vue TSRX');
	});

	it('compiles keyed for...of statements in component bodies', () => {
		const { code } = compile(
			`function App({ items }: { items: { id: string, text: string }[] }) @{
				@for (const item of items; key item.id) {
					<div>{item.text}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__VaporFor in={_$_for_items(items)} getKey={(item) => item.id}>');
		expect(code).toContain('item.value.text');
	});

	it('does not rewrite shadowed loop params inside nested keyed slot functions', () => {
		const { code } = compile(
			`function App({ items, getNew, use }: { items: { id: string, text: string }[], getNew: () => unknown, use: (item: unknown) => void }) @{
				@for (const item of items; key item.id) {
					<button onClick={() => {
						const item = getNew();
						use(item);
					}}>{item.text}</button>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('const item = getNew();');
		expect(code).toContain('use(item);');
		expect(code).toContain('item.value.text');
		expect(code).not.toContain('use(item.value)');
	});

	it('leaves a keyed slot binding alone wherever a catch, loop, switch or class declares its name again', () => {
		const { code, errors } = compile(
			`function App({ items, use }: { items: { id: string }[], use: (value: unknown) => void }) @{
				@for (const item of items; index i; key item.id) {
					<button onClick={() => {
						try { use(item); } catch (item) { use(item); }
						try { use(i); } catch ({ i }) { use(i); }
						for (const item of [1]) use(item);
						for (let item = 0; item < 1; item++) { use(item); }
						for (const item in { a: 1 }) { use(item); }
						switch (item.id) { case 'a': const item = 2; use(item); }
						const C = class item { read() { return item; } };
						{ enum item { A } use(item.A); }
						class D { static { const item = 3; use(item); } }
						enum E { item = 1, Next = item + 1 }
						enum Q { "item" = 1, Next = item + 1 }
						const dec = (value: unknown) => (...args: unknown[]) => use([value, args]);
						class P { constructor(@dec(item) public item: unknown, @dec(i) other: unknown) { use(item, other); } }
						for (const item of item.children) use(item);
						use(new C());
						use(item.id + i);
					}}>{item.id}</button>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toMatch(/try \{\s*use\(item\.value\);\s*\} catch\(item\) \{\s*use\(item\);/);
		expect(code).toMatch(/try \{\s*use\(i\.value\);\s*\} catch\(\{ i \}\) \{\s*use\(i\);/);
		expect(code).toContain('for (const item of [1]) use(item);');
		expect(code).toContain('for (let item = 0; item < 1; item++) {');
		expect(code).toContain('for (const item in { a: 1 }) {');
		expect(code).toContain('switch (item.value.id) {');
		expect(code).toContain('const item = 2;');
		expect(code).toContain('class item {');
		expect(code).toContain('enum item {');
		expect(code).toContain('const item = 3;');
		// An enum's members and a constructor's parameter properties are its own.
		expect(code).toMatch(/\bitem = 1,\s*Next = item \+ 1/);
		expect(code).toMatch(/"item" = 1,\s*Next = item \+ 1/);
		// A parameter's decorators run outside the constructor, so they read the
		// row's item and index.
		expect(code).toMatch(
			/constructor\(\s*@dec\(item\.value\) public item: unknown,\s*@dec\(i\.value\) other: unknown\s*\) \{\s*use\(item, other\);/,
		);
		// The head's \`item\` is in its temporal dead zone on the right, as in
		// JavaScript, so that read stays as written.
		expect(code).toContain('for (const item of item.children) use(item);');
		expect(code).toContain('use(item.value.id + i.value);');
		expect(code).not.toContain('item.value =');
		expect(code).not.toContain('catch(item.value)');
	});

	it('leaves a destructured keyed slot binding alone where a catch or loop declares its name again', () => {
		const { code, errors } = compile(
			`function App({ items, use }: { items: { id: string }[], use: (value: unknown) => void }) @{
				@for (const { id } of items; key id) {
					<button onClick={() => {
						try { use(id); } catch (id) { use(id); }
						for (const id of [1]) use(id);
						use(id);
					}}>{id}</button>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toContain('catch(id) {');
		expect(code).toContain('for (const id of [1]) use(id);');
		expect(code).toContain('use(__vapor_item.value.id);');
		expect(code).not.toContain('catch(__vapor_item');
		expect(code).not.toContain('const __vapor_item');
	});

	it('compiles indexed keyed for...of statements in component bodies', () => {
		const { code } = compile(
			`function App({ items }: { items: { id: string, text: string }[] }) @{
				@for (const item of items; index i; key item.id) {
					<div>{i}{item.text}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__VaporFor in={_$_for_items(items)} getKey={(item, i) => item.id}>');
		expect(code).toContain('{(item, i) => <div>');
		expect(code).toContain('{i.value}');
		expect(code).toContain('item.value.text');
	});

	it('keeps explicit loop keys on single static for...of templates', () => {
		const { code } = compile(
			`function App({ items }: { items: string[] }) @{
				@for (const item of items; index i; key i) {
					<div>{'test'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__VaporFor in={_$_for_items(items)} getKey={(item, i) => i}>');
		expect(code).toContain("{(item, i) => <div>{'test'}</div>}");
		expect(code).toContain("<div>{'test'}</div>");
		expect(code).not.toContain('<div key={i}>');
		expect(code).not.toContain('<Fragment');
	});

	it('keeps implicit index keys on multi-child for...of templates', () => {
		const { code } = compile(
			`function App({ items }: { items: string[] }) @{
				@for (const item of items; index i) {
					<>
						<div>{'one'}</div>
						<div>{'two'}</div>
					</>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__VaporFor in={_$_for_items(items)} getKey={(item, i) => i}>');
		expect(code).toContain('{(item, i) => <>');
		expect(code).toContain("<div>{'one'}</div>");
		expect(code).toContain("<div>{'two'}</div>");
		expect(code).not.toContain('<Fragment');
	});

	it('destructures a keyed array pattern from the item, not by index (#938)', () => {
		const { code, errors } = compile(
			`function App({ rows }: { rows: Iterable<string>[] }) @{
				@for (const [first, second = 'none'] of rows; key first) {
					<p>{first}|{second}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toContain(
			"<__VaporFor in={_$_for_items(rows)} getKey={([first, second = 'none']) => first}>",
		);
		expect(code).toMatch(
			/const _\$_vapor_bindings_1 = _\$_vapor_computed\(\(\) => \{\s*const \[first, second = 'none'\] = __vapor_item\.value;\s*return \{ first, second \};/,
		);
		expect(code).toContain('{_$_vapor_bindings_1.value.first}|{_$_vapor_bindings_1.value.second}');
		expect(code).not.toContain('__vapor_item.value[0]');
		expect(code).toContain("import { computed as _$_vapor_computed } from 'vue';");
	});

	it('imports Fragment from vue for a keyed fragment row outside VaporFor (#179)', () => {
		// A body with setup statements doesn't render through `VaporFor`.
		const loop = `<ul>
			@for (const item of items; key item.id) {
				const id = item.id;
				<>
					<li>{id}</li>
				</>
			} @empty {
				<p>{'none'}</p>
			}
		</ul>`;
		/** @param {string} module_scope */
		const compile_with = (module_scope) =>
			compile(
				`${module_scope}
				export function App({ items }: { items: { id: number }[] }) @{
					${loop}
				}`,
				'App.tsrx',
			);

		// The tag is spelled `Fragment`, as vue-jsx-vapor's server build needs.
		for (const module_scope of [
			'',
			'const __Fragment = 1;',
			"import { Fragment } from 'vue';",
			'interface Fragment {}\nconst label = { Fragment: 1 }.Fragment;',
		]) {
			const { code, errors } = compile_with(module_scope);
			expect(errors, module_scope).toEqual([]);
			expect(code, module_scope).toMatch(/^import \{ Fragment \} from 'vue';$/m);
			expect(code, module_scope).toContain('<Fragment key={item.id}><li>{id}</li></Fragment>');
			expect(code, module_scope).not.toContain('Fragment as');
		}

		// A module that declares something else by that name, at any depth, keeps
		// it, and the row is an unkeyed fragment, which renders on the server too.
		for (const module_scope of [
			'function Fragment() @{ <b /> }',
			"import type { Fragment } from 'vue';",
			"import { Fragment } from 'vue';\nfunction Other() { const Fragment = 'section'; return Fragment; }",
			"const Fragm\\u0065nt = 'section';",
			'class Host { constructor(public Fragment: unknown) {} }',
			'declare function Fragment(): void;',
			"import * as Vue from 'vue';\nimport Fragment = Vue.Fragment;",
		]) {
			const { code, errors } = compile_with(module_scope);
			expect(errors, module_scope).toEqual([]);
			expect(code, module_scope).not.toContain('<Fragment key=');
			expect(code, module_scope).toContain('return <><li>{id}</li></>;');
			expect(code, module_scope).not.toContain('__Fragment');
		}
	});

	it('reads the index as a number in getKey and through its ref in the slot when a default reads it (#1312)', () => {
		const { code, errors } = compile(
			`function App({ rows }: { rows: [string | undefined, string][] }) @{
				@for (const [a = 'r' + i, b] of rows; index i; key a) {
					<p>{a}|{b}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toMatch(
			/getKey=\{\(_\$_item, i\) => \{\s*const \[a = 'r' \+ i, b\] = _\$_item;\s*return a;\s*\}\}/,
		);
		expect(code).toMatch(/const \[a = 'r' \+ i\.value, b\] = __vapor_item\.value;/);
	});

	it('imports computed for a keyed array pattern beside type and namespace imports of vue', () => {
		for (const authored of [
			"import type { Ref } from 'vue';",
			"import * as Vue from 'vue';",
			"import { type Ref, ref } from 'vue';",
		]) {
			const { code, errors } = compile(
				`${authored}
				function App({ rows }: { rows: string[][] }) @{
					@for (const [first] of rows; key first) {
						<p>{first}</p>
					}
				}`,
				'App.tsrx',
			);

			expect(errors, authored).toEqual([]);
			expect(code, authored).toContain(authored);
			expect(code, authored).toContain("import { computed as _$_vapor_computed } from 'vue';");
		}
	});

	it('imports Suspense once, as a value, beside the computed import and authored vue imports', () => {
		// The generated `Suspense` is imported privately, as `__Suspense`, so an
		// authored `Suspense` import stays as written beside it.
		const generated =
			"import { computed as _$_vapor_computed, Suspense as __Suspense } from 'vue';";
		for (const [authored, suspense_imports] of [
			["import { Suspense } from 'vue';", [generated, "import { Suspense } from 'vue';"]],
			["import type { Ref } from 'vue';", [generated]],
			["import * as Vue from 'vue';", [generated]],
			[
				"import { ref } from 'vue';\nimport { Suspense } from 'vue';",
				[generated, "import { Suspense } from 'vue';"],
			],
		]) {
			const { code, errors } = compile(
				`${authored}
				function Data() @{
					<i />
				}
				function App({ rows }: { rows: string[][] }) @{
					<div>
						@for (const [first] of rows; key first) {
							<p>{first}</p>
						}
						@try {
							<Data />
						} @pending {
							<p>{'loading'}</p>
						}
					</div>
				}`,
				'App.tsrx',
			);

			expect(errors, authored).toEqual([]);
			expect(code, authored).toContain(authored);
			expect(code.match(/^import .*\bSuspense\b.*$/gm), authored).toEqual(suspense_imports);
			expect(code, authored).toMatch(/^import \{ computed as _\$_vapor_computed\b/m);
		}
	});

	it('imports Suspense on its own beside a type-only or namespace import of vue', () => {
		for (const authored of [
			"import type { Ref } from 'vue';",
			"import * as Vue from 'vue';",
			"import type { Ref } from 'vue';\nimport * as Vue from 'vue';",
		]) {
			const { code, errors } = compile(
				`${authored}
				function Data() @{
					<i />
				}
				function App() @{
					@try {
						<Data />
					} @pending {
						<p>{'loading'}</p>
					}
				}`,
				'App.tsrx',
			);

			expect(errors, authored).toEqual([]);
			expect(code, authored).toContain(authored);
			expect(code.match(/^import .*\bSuspense\b.*$/gm), authored).toEqual([
				"import { Suspense as __Suspense } from 'vue';",
			]);
		}
	});

	it('leaves type parameters and type references in a keyed slot alone (#922)', () => {
		const { code, errors } = compile(
			`function List({ items }: { items: { id: string; label: string }[] }) @{
				<ul>
					@for (const item of items; key item.id) {
						<button onClick={function <item>(x: item, y: typeof item): item[] { return [x as item]; }}>{item.label}</button>
					}
				</ul>
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toContain('function <item>(x: item, y: typeof item.value): item[] {');
		expect(code).toContain('return [x as item];');
		expect(code).toContain('{item.value.label}');
		expect(code).not.toContain('<item.value>');
	});

	it('leaves type declarations and qualified type queries in a keyed slot alone (#922)', () => {
		const { code, errors } = compile(
			`function List({ items, Types }: { items: { id: string; label: string }[]; Types: { item: string } }) @{
				<ul>
					@for (const item of items; key item.id) {
						<button onClick={() => {
							type item = string;
							interface Row { label: item }
							const typed: typeof Types.item = item.label;
							return typed satisfies item;
						}}>{item.label}</button>
					}
				</ul>
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toContain('type item = string;');
		expect(code).toContain('interface Row {');
		expect(code).toContain('label: item');
		expect(code).toContain('const typed: typeof Types.item = item.value.label;');
		expect(code).toContain('return typed satisfies item;');
	});

	it('falls back without injecting VaporFor for keyed destructuring patterns it cannot rewrite', () => {
		const { code } = compile(
			`function App({ items, keyName }: { items: Array<Record<string, string>>, keyName: string }) @{
				@for (const { [keyName]: label } of items) {
					<div key={label}>{label}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('__map_iterable(items, ({ [keyName]: label }) => {');
		expect(code).toContain('<div key={label}>{label}</div>');
		expect(code).not.toContain('VaporFor');
	});

	describe('@for over a non-array iterable', () => {
		it('uses map_iterable instead of array methods when the loop has @empty', () => {
			const { code } = compile(
				`export function L(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items) {
							<li>{item}</li>
						} @empty {
							<li>none</li>
						}
					</ul>
				}`,
				'L.tsrx',
			);

			expect(code).toContain(
				"import { map_iterable as __map_iterable } from '@tsrx/vue/runtime/iterable';",
			);
			expect(code).toContain('__map_iterable(');
			expect(code).not.toContain('props.items.length');
			expect(code).not.toContain('props.items.map(');
		});

		it('uses map_iterable when the loop body can skip a row', () => {
			const { code } = compile(
				`export function C(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items) {
							@if (item.length > 1) {
								<li>{item}</li>
							}
						}
					</ul>
				}`,
				'C.tsrx',
			);

			expect(code).toContain('__map_iterable(props.items, (item) => {');
			expect(code).not.toContain('flatMap');
		});

		it('uses map_iterable when the loop body has statements', () => {
			const { code } = compile(
				`export function W(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items) {
							const label = item.toUpperCase();
							<li>{label}</li>
						}
					</ul>
				}`,
				'W.tsrx',
			);

			expect(code).toContain('__map_iterable(props.items, (item) => {');
			expect(code).not.toContain('props.items.map(');
		});

		it('keeps VaporFor for a single-element body', () => {
			const { code } = compile(
				`export function S(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items) {
							<li>{item}</li>
						}
					</ul>
				}`,
				'S.tsrx',
			);

			expect(code).toContain('<__VaporFor in={_$_for_items(props.items)}>');
			expect(code).not.toContain('__map_iterable');
		});

		it('hands VaporFor the source items from for_items (#1147)', () => {
			for (const [options, source] of [
				[undefined, '@tsrx/vue/runtime/iterable'],
				[{ runtimeImports: 'direct' }, '@tsrx/vue-runtime/iterable'],
			]) {
				const { code } = compile(
					`export function S(props: { items: Set<string> }) @{
						@for (const item of props.items; key item) {
							<li>{item}</li>
						}
					}`,
					'S.tsrx',
					/** @type {any} */ (options),
				);

				expect(code).toContain(`import { for_items as _$_for_items } from '${source}';`);
				expect(code).toContain(
					'<__VaporFor in={_$_for_items(props.items)} getKey={(item) => item}>',
				);
			}
		});

		it('renders a keyed loop whose body can skip a row through VaporFor (#178)', () => {
			const { code } = compile(
				`export function C(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items; key item) {
							@if (item.length > 1) {
								<li>{item}</li>
							}
						}
					</ul>
				}`,
				'C.tsrx',
			);

			// The choice is a fragment's child, so vue-jsx-vapor makes it a
			// `createIf`; a skipped row is an empty fragment.
			expect(code).toContain(
				'<__VaporFor in={_$_for_items(props.items)} getKey={(item) => item}>{(item) => <>{item.value.length > 1 ? <li>{item.value}</li> : <></>}</>}</__VaporFor>',
			);
			expect(code).not.toContain('__map_iterable');
		});

		it('wraps a keyed row that picks a branch in a fragment', () => {
			const { code } = compile(
				`export function B(props: { items: { id: string; on: boolean }[] }) @{
					<ul>
						@for (const item of props.items; key item.id) {
							@if (item.on) {
								<li>{'on'}</li>
							} @else {
								<li>{'off'}</li>
							}
						}
					</ul>
				}`,
				'B.tsrx',
			);

			expect(code).toContain(
				"{(item) => <>{item.value.on ? <li>{'on'}</li> : <li>{'off'}</li>}</>}",
			);
		});

		it('renders a keyed loop with @empty through VaporFor, walking the source once (#178)', () => {
			const { code } = compile(
				`export function E(props: { items: Set<string> }) @{
					<ul>
						@for (const item of props.items; key item) {
							<li>{item}</li>
						} @empty {
							const label = 'none';
							<li>{label}</li>
						}
					</ul>
				}`,
				'E.tsrx',
			);

			expect(code).toContain("import { computed as _$_vapor_computed } from 'vue';");
			expect(code).toContain(
				'const _$_vapor_items = _$_vapor_computed(() => _$_for_items(props.items));',
			);
			expect(code).toMatch(
				/return <>\{_\$_vapor_items\.value\.length === 0\s+\? \(\(\) => \{\s+const label = 'none';\s+return <li>\{label\}<\/li>;\s+\}\)\(\)\s+: <__VaporFor in=\{_\$_vapor_items\.value\} getKey=\{\(item\) => item\}>/,
			);
			expect(code).not.toContain('__map_iterable');
		});

		it('keeps map_iterable for a loop without a key that can skip a row or has @empty', () => {
			const { code } = compile(
				`export function U(props: { items: string[] }) @{
					<ul>
						@for (const item of props.items) {
							@if (item) {
								<li>{item}</li>
							}
						}
						@for (const item of props.items) {
							<li>{item}</li>
						} @empty {
							<li>{'none'}</li>
						}
					</ul>
				}`,
				'U.tsrx',
			);

			expect(code.match(/__map_iterable\(props\.items,/g)).toHaveLength(1);
			expect(code).toContain('__map_iterable(\n');
			expect(code).not.toContain('VaporFor');
		});

		it('keeps map_iterable_async for a keyed loop with @empty or a skipping body that awaits', () => {
			const { code, errors } = compile(
				`async function load(value: string) {
					return value;
				}
				export async function rows(items: string[]) {
					const empty = @{
						@for (const item of items; key item) {
							const value = await load(item);
							<li>{value}</li>
						} @empty {
							<p>{'none'}</p>
						}
					};
					const skip = @{
						@for (const item of items; key item) {
							@if (await load(item)) {
								<li>{item}</li>
							}
						}
					};
					const source = @{
						@for (const item of await load('a'); key item) {
							<li>{item}</li>
						} @empty {
							<p>{'none'}</p>
						}
					};
					return [empty, skip, source];
				}`,
				'rows.tsrx',
			);

			expect(errors).toEqual([]);
			expect(code.match(/await __map_iterable_async\(/g)).toHaveLength(2);
			expect(code).toContain("__map_iterable(\n\t\t\tawait load('a'),");
			expect(code).not.toContain('VaporFor');
		});

		it('keeps map_iterable for a keyed loop with @empty whose row is a @switch', () => {
			const { code } = compile(
				`export function S(props: { items: { id: string; kind: number }[] }) @{
					<ul>
						@for (const item of props.items; key item.id) {
							@switch (item.kind) {
								@case 1: {
									<li>{item.id}</li>
								}
							}
						} @empty {
							<li>{'none'}</li>
						}
					</ul>
				}`,
				'S.tsrx',
			);

			expect(code).toContain('__map_iterable(');
			expect(code).not.toContain('VaporFor');
		});

		it('keeps map_iterable for a keyed loop whose head destructures an array and can skip a row', () => {
			const { code } = compile(
				`export function P(props: { rows: [string, string][] }) @{
					<ul>
						@for (const [id, label] of props.rows; key id) {
							@if (label) {
								<li>{label}</li>
							}
						}
					</ul>
				}`,
				'P.tsrx',
			);

			expect(code).toContain('__map_iterable(props.rows, ([id, label]) => {');
			expect(code).not.toContain('VaporFor');
		});

		it('keeps for_items apart from an outer item named __for_items', () => {
			const { code, errors } = compile(
				`export function N(props: { groups: string[][] }) @{
					<ul>
						@for (const __for_items of props.groups; key __for_items) {
							<li>
								@for (const item of __for_items; key item) {
									<b>{item}</b>
								}
							</li>
						}
					</ul>
				}`,
				'N.tsrx',
			);

			expect(errors).toEqual([]);
			expect(code).toContain('in={_$_for_items(__for_items.value)}');
		});

		it('keeps map_iterable for a keyed loop with @empty whose source yields', () => {
			const { code, errors } = compile(
				`export function* rows(items: string[]) {
					const out = @{
						@for (const item of yield items; key item) {
							<li>{item}</li>
						} @empty {
							<p>{'none'}</p>
						}
					};
					return out;
				}`,
				'rows.tsrx',
			);

			expect(errors).toEqual([]);
			expect(code).toContain('__map_iterable(\n\t\t\tyield items,');
			expect(code).not.toContain('VaporFor');
		});

		it('imports map_iterable from @tsrx/vue-runtime with direct runtime imports', () => {
			const { code } = compile(
				`export function W(props: { items: Set<string> }) @{
					@for (const item of props.items) {
						const label = item.toUpperCase();
						<li>{label}</li>
					}
				}`,
				'W.tsrx',
				{ runtimeImports: 'direct' },
			);

			expect(code).toContain(
				"import { map_iterable as __map_iterable } from '@tsrx/vue-runtime/iterable';",
			);
		});

		it('imports map_iterable_async when a plain async function awaits inside @for', () => {
			const { code } = compile(
				`async function rows(items: Set<string>) {
					const out = @{
						@for (const item of items) {
							const v = await Promise.resolve(item.toUpperCase());
							<li>{v}</li>
						}
					};
					return out;
				}`,
				'rows.tsrx',
			);

			expect(code).toContain(
				"import { map_iterable_async as __map_iterable_async } from '@tsrx/vue/runtime/iterable';",
			);
			expect(code).toContain('await __map_iterable_async(');
			expect(code).not.toContain('map_iterable as __map_iterable');
		});

		it('imports map_iterable_async from @tsrx/vue-runtime with direct runtime imports', () => {
			const { code } = compile(
				`async function rows(items: Set<string>) {
					const out = @{
						@for (const item of items) {
							const v = await Promise.resolve(item.toUpperCase());
							<li>{v}</li>
						}
					};
					return out;
				}`,
				'rows.tsrx',
				{ runtimeImports: 'direct' },
			);

			expect(code).toContain(
				"import { map_iterable_async as __map_iterable_async } from '@tsrx/vue-runtime/iterable';",
			);
			expect(code).toContain('await __map_iterable_async(');
		});

		it('imports both iterable helpers when one @for awaits and another does not', () => {
			const { code } = compile(
				`async function rows(items: Set<string>, extra: Set<string>) {
					const sync = @{
						@for (const item of extra) {
							const label = item.toUpperCase();
							<li>{label}</li>
						}
					};
					const out = @{
						@for (const item of items) {
							const v = await Promise.resolve(item.toUpperCase());
							<li>{v}</li>
						}
					};
					return [sync, out];
				}`,
				'rows.tsrx',
			);

			expect(code).toContain('map_iterable as __map_iterable');
			expect(code).toContain('map_iterable_async as __map_iterable_async');
			expect(code).toContain("} from '@tsrx/vue/runtime/iterable';");
			expect(code).toContain('__map_iterable(extra,');
			expect(code).toContain('await __map_iterable_async(items,');
		});

		for (const [label, existing] of [
			['a namespace import', "import * as iterable from '@tsrx/vue/runtime/iterable';"],
			['a type-only import', "import type { IterationValue } from '@tsrx/vue/runtime/iterable';"],
		]) {
			it(`imports map_iterable on its own beside ${label} of the same module`, () => {
				const { code } = compile(
					`${existing}

					export function W(props: { items: Set<string> }) @{
						@for (const item of props.items) {
							const label = item.toUpperCase();
							<li>{label}</li>
						}
					}`,
					'W.tsrx',
				);

				expect(code).toContain(existing);
				expect(code).toContain(
					"import { map_iterable as __map_iterable } from '@tsrx/vue/runtime/iterable';",
				);
			});

			it(`imports map_iterable_async on its own beside ${label} of the same module`, () => {
				const { code } = compile(
					`${existing}

					async function rows(items: Set<string>) {
						const out = @{
							@for (const item of items) {
								const v = await Promise.resolve(item.toUpperCase());
								<li>{v}</li>
							}
						};
						return out;
					}`,
					'rows.tsrx',
				);

				expect(code).toContain(existing);
				expect(code).toContain(
					"import { map_iterable_async as __map_iterable_async } from '@tsrx/vue/runtime/iterable';",
				);
			});
		}

		it('re-exports map_iterable_async from the vue runtime packages', async () => {
			const from_vue = await import('@tsrx/vue/runtime/iterable');
			const from_runtime = await import('@tsrx/vue-runtime/iterable');
			const from_core = await import('@tsrx/core/runtime/iterable');
			expect(from_vue.map_iterable_async).toBe(from_core.map_iterable_async);
			expect(from_runtime.map_iterable_async).toBe(from_core.map_iterable_async);
			expect(
				await from_vue.map_iterable_async(new Set(['a', 'b']), (item) => item.toUpperCase()),
			).toEqual(['A', 'B']);
		});
	});

	it('compiles switch statements in component bodies', () => {
		const { code } = compile(
			`function App({ value }) @{
				@switch (value) {
					@case 'a': {
						<div>{'A'}</div>
					}
					@default: {
						<div>{'Fallback'}</div>
					}
				}
				}`,
			'App.tsrx',
		);

		expect(code).toContain('switch (value) {');
		expect(code).toContain("<div>{'A'}</div>");
		expect(code).toContain("<div>{'Fallback'}</div>");
		expect(code).toContain("return <div>{'A'}</div>;");
		expect(code).toContain("return <div>{'Fallback'}</div>;");
		expect(code).not.toContain('not yet supported in Vue TSRX');
	});

	it("gives an element's @if without @else v-if branches", () => {
		// The server's \`<!---->\` for a false condition hydrates as a \`createIf\`
		// from \`v-if\`; the shared lowering's \`createNodes(null)\` doesn't take it.
		const { code } = compile(
			`function App({ on, level, Item }: { on: boolean; level: number; Item: any }) @{
				<div>
					@if (on) {
						<b>{'on'}</b>
					}
					@if (level === 1) {
						<b>{'one'}</b>
					} @else if (level === 2) {
						<Item />
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("<b v-if={on}>{'on'}</b>");
		expect(code).toContain("<b v-if={level === 1}>{'one'}</b><Item v-else-if={level === 2} />");
	});

	it("gives an element's @else if chain and v-show branches v-if, v-else-if and v-else", () => {
		// Beside an expression child, the nested ternary would render its branch
		// again whenever what it reads changes (#1402), and alone its inner
		// \`createIf\` doesn't hydrate the fragment the server renders around a
		// later branch. \`v-show\` applies with \`v-if\` on the same element.
		const { code, errors } = compile(
			`function App({ on, away, shown, name, kind, Item }: { on: boolean; away: boolean; shown: boolean; name: string; kind: string; Item: any }) @{
				<div>
					@if (on) {
						<b>{'on'}</b>
					} @else if (away) {
						<i>{'away'}</i>
					} @else if (shown) {
						<Item />
					} @else {
						<u>{'off'}</u>
					}
					{name}
					@if (on) {
						<b>{'on'}</b>
					} @else {
						@if (away) {
							<i>{'away'}</i>
						}
					}
					@if (on) {
						<p v-show={shown}>{'shown'}</p>
					}
					@if (on) {
						<Item v-show={shown} />
					} @else if (away) {
						<i v-show={!shown}>{'away'}</i>
					}
					@switch (kind) {
						@case 'a': {
							<p v-show={shown}>{'case'}</p>
						}
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).toContain(
			"<b v-if={on}>{'on'}</b><i v-else-if={away}>{'away'}</i><Item v-else-if={shown} /><u v-else>{'off'}</u>{name}",
		);
		// An \`@else\` that renders only an \`@if\` is the same nested ternary.
		expect(code).toContain("{name}<b v-if={on}>{'on'}</b><i v-else-if={away}>{'away'}</i>");
		expect(code).toContain("<p v-if={on} v-show={shown}>{'shown'}</p>");
		expect(code).toContain(
			"<Item v-if={on} v-show={shown} /><i v-else-if={away} v-show={!shown}>{'away'}</i>",
		);
		expect(code).toMatch(
			/<p v-if=\{\(typeof _\$_case_1\.value[^]*?=== 0\} v-show=\{shown\}>\{'case'\}<\/p>/,
		);
		expect(code).not.toMatch(/\{(on|away)\s*\?/);
	});

	it("keeps the shared lowering for a component's @else if chain or v-show branch", () => {
		const { code } = compile(
			`function App({ on, away, shown, Wrap }: { on: boolean; away: boolean; shown: boolean; Wrap: any }) @{
				<div>
					<Wrap>
						@if (on) {
							<b>{'on'}</b>
						} @else if (away) {
							<i>{'away'}</i>
						}
					</Wrap>
					<Wrap>
						@if (on) {
							<p v-show={shown}>{'shown'}</p>
						}
					</Wrap>
					@if (on) {
						<b>{'on'}</b>
					} @else if (away) {
						<i>{'away'}</i>
					}
					<i v-else>{'authored else'}</i>
				</div>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor's server build would pass the branches to the component
		// as separate children.
		expect(code).toContain("<Wrap>{on ? <b>{'on'}</b> : away ? <i>{'away'}</i> : null}</Wrap>");
		expect(code).toContain("<Wrap>{on ? <p v-show={shown}>{'shown'}</p> : null}</Wrap>");
		// An authored \`v-else\` after the chain would join it.
		expect(code).toContain("{on ? <b>{'on'}</b> : away ? <i>{'away'}</i> : null}<i v-else>");
		expect(code).not.toContain('v-else-if');
	});

	it('keeps the shared lowering for an @if chain with a branch that is no element', () => {
		const { code } = compile(
			`function App({ on, away, k, shown }: { on: boolean; away: boolean; k: string; shown: boolean }) @{
				<div>
					@if (on) {
						<b>{'on'}</b>
					} @else {
						@switch (k) {
							@case 'a': {
								<i>{'a'}</i>
							}
						}
					}
					@if (on) {
						<b v-show:arg={shown}>{'on'}</b>
					}
					{k}
					@if (on) {
						<b>{'on'}</b>
					} @else if (away) {
						<i>{'away'}</i>
					}
					<u v-else-if={shown}>{'authored'}</u>
				</div>
			}`,
			'App.tsrx',
		);

		// An \`@else\` that renders a \`@switch\` keeps its IIFE.
		expect(code).toMatch(/\{on\s*\? <b>\{'on'\}<\/b>\s*: \(\(\) => \{\s*switch \(k\)/);
		// Only a plain \`v-show\` takes \`v-if\` with it.
		expect(code).toContain("{on ? <b v-show:arg={shown}>{'on'}</b> : null}");
		// An authored \`v-else-if\` after the chain would join it.
		expect(code).toContain(
			"{on ? <b>{'on'}</b> : away ? <i>{'away'}</i> : null}<u v-else-if={shown}>",
		);
		expect(code).not.toMatch(/<[bi] v-(if|else)/);
	});

	it("gives an element's @if / @else v-if and v-else branches", () => {
		// Alone, \`v-if\` / \`v-else\` is the same \`createIf\` as the ternary; beside
		// another expression child, the ternary would run in that child's
		// \`setNodes\` effect and render its branch again (#1402).
		const { code } = compile(
			`function App({ on, name, Item, Wrap }: { on: boolean; name: string; Item: any; Wrap: any }) @{
				<div>
					@if (on) {
						<b>{'on'}</b>
					} @else {
						<Item />
					}
					{name}
					@if (on) {
						<b>{'on'}</b>
					} @else {
						<Item v-slot={{ x }}><b>{x}</b></Item>
					}
					<strong v-if={on}>{'authored'}</strong>
					@if (on) {
						<b>{'before else'}</b>
					} @else {
						<i>{'off'}</i>
					}
					<i v-else>{'authored else'}</i>
					<Wrap>
						@if (on) {
							<b>{'in wrap'}</b>
						} @else {
							<i>{'off'}</i>
						}
					</Wrap>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain("<b v-if={on}>{'on'}</b><Item v-else />{name}");
		// A component's child stays one choice: vue-jsx-vapor's server build
		// would pass \`v-if\` / \`v-else\` to it as two children.
		expect(code).toContain("<Wrap>{on ? <b>{'in wrap'}</b> : <i>{'off'}</i>}</Wrap>");
		// A \`v-\` attribute of either branch's own keeps the ternary.
		expect(code).toMatch(
			/\{on\s*\? <b>\{'on'\}<\/b>\s*: <Item v-slot=\{\{ x \}\}><b>\{x\}<\/b><\/Item>\}/,
		);
		// An authored \`v-else\` after the choice would join it.
		expect(code).toContain("{on ? <b>{'before else'}</b> : <i>{'off'}</i>}");
	});

	it('keeps the shared lowering for other element @if children', () => {
		const { code } = compile(
			`function App({ on, kind, Item, Wrap }: { on: boolean; kind: string; Item: any; Wrap: any }) @{
				<div>
					<Wrap>
						@if (on) {
							<Item v-slot={{ x }}><b>{x}</b></Item>
						}
					</Wrap>
					<Wrap>
						@if (on) {
							<Item v-slot:header={{ x }}><b>{x}</b></Item>
						}
					</Wrap>
					@if (on) {
						<input v-focus />
					}
					@if (on) {
						<b>{'on'}</b>
					} @else {
						const off = 'off';
						<i>{off}</i>
					}
					@if (on) {
						const label = 'setup';
						<b>{label}</b>
					}
					@if (on) {
						<template><b>{'tpl'}</b></template>
					}
					<strong v-if={on}>{'authored'}</strong>
					@if (on) {
						<b>{'before else'}</b>
					}
					<i v-else>{'authored else'}</i>
					<strong v-if={on}>{'authored'}</strong>
					@if (on) {
						<b>{'before null'}</b>
					}
					{null}
					{false}
					{''}
					<i v-else-if={kind === 'x'}>{'authored else-if'}</i>
				</div>
			}`,
			'App.tsrx',
		);

		// A \`v-\` attribute of the branch's own keeps it: vue-jsx-vapor reads a
		// component's only child with \`v-if\` and \`v-slot\` as the parent's slot.
		expect(code).toContain('{on ? <Item v-slot={{ x }}><b>{x}</b></Item> : null}');
		expect(code).toContain('{on ? <Item v-slot:header={{ x }}><b>{x}</b></Item> : null}');
		expect(code).toContain('{on ? <input v-focus /> : null}');
		// A branch with setup statements renders through \`TsrxScope\`, which
		// takes \`v-if\` and \`v-else\`; a \`<template>\` can't.
		expect(flat(code)).toContain(
			flat(`<b v-if={on}>{'on'}</b><__TsrxScope v-else __content={_$_scope_content(() => {
				const off = 'off';
				return <i>{off}</i>;
			})} /><__TsrxScope v-if={on} __content={_$_scope_content(() => {
				const label = 'setup';
				return <b>{label}</b>;
			})} />`),
		);
		expect(code).toContain("{on ? <template><b>{'tpl'}</b></template> : null}");
		// An authored \`v-else\` or \`v-else-if\` after the choice, past \`{null}\`,
		// \`{false}\` or \`{''}\`, would join a new chain.
		expect(code).toContain("{on ? <b>{'before else'}</b> : null}");
		expect(code).toContain("{on ? <b>{'before null'}</b> : null}");
		// The two authored \`v-if\`s and the two scopes'.
		expect(code.match(/v-if/g)).toHaveLength(4);
	});

	it('marks the boundary inside a @pending Suspense as sharing its @catch', () => {
		// A @try with @pending renders its @catch from a boundary around the
		// Suspense and one inside it; an error that @catch throws goes past both.
		const { code } = compile(
			`export function App() @{
				@try {
					<p>{'x'}</p>
				} @pending {
					<i>{'wait'}</i>
				} @catch (err) {
					<b>{'caught'}</b>
				}
			}`,
			'App.tsrx',
		);

		expect(code.match(/<__TsrxErrorBoundary /g)).toHaveLength(2);
		expect(code.match(/ sharesCatch \/>/g)).toHaveLength(1);
		expect(code).toMatch(/default: \(\) => <__TsrxErrorBoundary [\s\S]*? sharesCatch \/>/);
	});

	it('compiles switch statements with inline case statements before JSX', () => {
		const { code } = compile(
			`function App({ value }) @{
					@switch (value) {
						@case 'a': {
							const label = 'A';
							<div>{label}</div>
						}
						@default: {
							<div>{'Fallback'}</div>
						}
					}
				}`,
			'App.tsrx',
		);

		expect(code).toContain('switch (value) {');
		expect(code).toContain("const label = 'A';");
		expect(code).toContain('return <div>{label}</div>;');
	});

	it('compiles try/catch into a Vue error boundary wrapper', () => {
		const { code } = compile(
			`function ThrowingChild() @{
				<div>{'might throw'}</div>
			}

			function App() @{
				@try {
					<ThrowingChild />
				} @catch (error) {
					<div>{error.message}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain("from '@tsrx/vue/error-boundary'");
		expect(code).toContain('fallback={');
		expect(code).toContain('error.message');
		expect(code).not.toContain('not yet supported in Vue TSRX');
		expect(code).not.toContain('Suspense');
	});

	it('renders a @try inside element children as a boundary component', () => {
		const { code } = compile(
			`function App() @{
				<div class="wrap">
					@try {
						<Child />
					} @catch (error) {
						<p>{'Failed'}</p>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// A component instance registers the boundary's error hook; a plain call
		// has none. It is a child element, not an expression child, so that it
		// hydrates.
		expect(code).toContain('<div class="wrap"><__TsrxErrorBoundary fallback=');
		expect(code).not.toContain('{<__TsrxErrorBoundary');
		expect(code).not.toContain('TsrxErrorBoundary({');
	});

	it('renders a @try among fragment children as a child element', () => {
		const { code } = compile(
			`function App() @{
				<>
					@try {
						<Child />
					} @catch (error) {
						<p>{'Failed'}</p>
					}
					<i />
				</>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<><__TsrxErrorBoundary fallback=');
		expect(code).not.toContain('{<__TsrxErrorBoundary');
	});

	it('renders a @try whose body is a fragment through TsrxFragmentErrorBoundary', () => {
		const source = `export function App() @{
			<div>
				@try {
					<>
						<Child />
						<p>{'b'}</p>
					</>
				} @catch (error) {
					<p>{'Failed'}</p>
				}
				@try {
					<Child />
				} @catch (error) {
					<p>{'Failed'}</p>
				}
				@try {
					const label = 'c';
					<>
						<Child />
						<p>{label}</p>
					</>
				} @pending {
					<i>{'wait'}</i>
				} @catch (error) {
					<p>{'Failed'}</p>
				}
			</div>
		}`;
		const { code, errors } = compile(source, 'App.tsrx');

		expect(errors).toEqual([]);
		expect(code).toContain('TsrxFragmentErrorBoundary as __TsrxFragmentErrorBoundary');
		// The first body and the one in the Suspense: a fragment each.
		expect(code.match(/<__TsrxFragmentErrorBoundary /g)).toHaveLength(2);
		expect(code).toMatch(/default: \(\) => <__TsrxFragmentErrorBoundary [\s\S]*? sharesCatch \/>/);
		// The second body, and the boundary around the Suspense.
		expect(code.match(/<__TsrxErrorBoundary /g)).toHaveLength(2);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain(
			'TsrxFragmentErrorBoundary',
		);
	});

	it('imports only TsrxFragmentErrorBoundary when every @try body is a fragment', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<>
						<Child />
						<p>{'b'}</p>
					</>
				} @catch (error) {
					<p>{'Failed'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import { TsrxFragmentErrorBoundary as __TsrxFragmentErrorBoundary } from '@tsrx/vue/error-boundary';",
		);
		expect(code).not.toMatch(/\bTsrxErrorBoundary\b/);
	});

	it.each([
		[
			'a parameter',
			`function custom(__TsrxErrorBoundary: any) {
				return <__TsrxErrorBoundary content={() => <><b /><i /></>} />;
			}`,
		],
		['a namespace', `namespace Widgets { export namespace __TsrxErrorBoundary {} }`],
		['a class expression', `const Widget = class __TsrxErrorBoundary {};`],
		["the fragment boundary's name", `const __TsrxFragmentErrorBoundary = 1;`],
	])('leaves a module that binds a boundary name in %s as written', (_name, declaration) => {
		const { code } = compile(
			`${declaration}
			export function App() @{
				@try {
					<>
						<p />
						<u />
					</>
				} @catch (e) {
					<em />
				}
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('TsrxFragmentErrorBoundary as');
	});

	it('leaves an authored element of the error boundary name in a module with no @catch', () => {
		const { code } = compile(
			`import { Widget as __TsrxErrorBoundary } from './widget';
			export function App() @{
				<__TsrxErrorBoundary content={() => <><b /><i /></>} />
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('TsrxFragmentErrorBoundary');
		expect(code).toContain('<__TsrxErrorBoundary content=');
	});

	it('renders a @try with @pending and no @catch inside element children as a child element', () => {
		const { code } = compile(
			`function App() @{
				<div class="wrap">
					{'before'}
					@try {
						<Child />
					} @pending {
						<p>{'Loading'}</p>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// Like a boundary: an expression child doesn't hydrate a component.
		expect(code).toContain("{'before'}<__Suspense v-slots=");
		expect(code).not.toContain('{<__Suspense');
	});

	it('keeps a @try with @pending and no @catch among fragment children an expression child', () => {
		const { code } = compile(
			`function App() @{
				<>
					@try {
						<Child />
					} @pending {
						<p>{'Loading'}</p>
					}
					<i />
				</>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor's client build flattens the fragment, its server build
		// keeps a range: a child component would hydrate and remove `<i />`.
		expect(code).toContain('<>{<__Suspense v-slots=');
	});

	it("keeps a @try with @pending and no @catch among Vue Fragment's children an expression child", () => {
		const { code } = compile(
			`import { Fragment } from 'vue';
			function App() @{
				<div>
					<Fragment>
						@try {
							<Child />
						} @pending {
							<p>{'Loading'}</p>
						}
						<i />
					</Fragment>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<Fragment>{<__Suspense v-slots=');
	});

	it("keeps a @try with @pending and no @catch among an aliased Fragment's children an expression child", () => {
		const { code } = compile(
			`import { Fragment as Group } from 'vue';
			function App() @{
				<div>
					<Group>
						@try {
							<Child />
						} @pending {
							<p>{'Loading'}</p>
						}
						<i />
					</Group>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<Group>{<__Suspense v-slots=');
	});

	it("keeps a @try with @pending and no @catch among a <template v-if>'s or plain <template>'s children an expression child", () => {
		for (const attributes of [
			' v-if={ok}',
			'',
			' v-if={ok} v-slotfoo',
			' v-for={n in [1]} v-if={ok}',
		]) {
			const { code } = compile(
				`function App(props) @{
					<div>
						<template${attributes.replace('ok', 'props.ok')}>
							@try {
								<Child />
							} @pending {
								<p>{'Loading'}</p>
							}
							<i />
						</template>
						<u />
					</div>
				}`,
				'App.tsrx',
			);

			expect(code).toContain('{<__Suspense v-slots=');
		}
	});

	it("renders a @try with @pending and no @catch among a <template v-for>'s children as a child element", () => {
		const { code } = compile(
			`function App() @{
				<div>
					<template v-for={n in [1]}>
						@try {
							<Child />
						} @pending {
							<p>{'Loading'}</p>
						}
						<i />
					</template>
				</div>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor renders the template's children in a range both its
		// builds agree on.
		expect(code).not.toContain('{<__Suspense');
	});

	it('leaves an authored component named __Suspense where it is', () => {
		const { code } = compile(
			`const __Suspense = Inner;
			function App() @{
				<div>
					{<__Suspense label="x" />}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<div>{<__Suspense label="x" />}</div>');
	});

	it('does not generate a catch fallback component without @pending', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @catch (error) {
					<span>{'Failed'}</span>
				}
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('StatementBodyHook');
		expect(code.match(/<span>\{'Failed'\}<\/span>/g)).toHaveLength(1);
		expect(code).toContain('<__TsrxErrorBoundary fallback={(error, _reset) =>');
	});

	it.each([
		[`import type { TsrxErrorBoundary } from '@tsrx/vue/error-boundary';`, ''],
		[`import { TsrxErrorBoundary } from './authored';`, ''],
		['', `const TsrxErrorBoundary = 'authored';`],
	])('imports the generated error boundary privately beside `%s%s`', (module_scope, setup) => {
		const { code } = compile(
			`${module_scope}

			export function App() @{
				${setup}
				@try {
					<span>{'Loaded'}</span>
				} @catch (error) {
					<span>{'Failed'}</span>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import { TsrxErrorBoundary as __TsrxErrorBoundary } from '@tsrx/vue/error-boundary';",
		);
		expect(code).toContain('<__TsrxErrorBoundary fallback=');
		expect(code).not.toContain('<TsrxErrorBoundary');
	});

	it.each([
		[
			`import { type Suspense } from 'vue';`,
			`import { type Suspense, Suspense as __Suspense } from 'vue';`,
		],
		[`import type { Suspense } from 'vue';`, `import { Suspense as __Suspense } from 'vue';`],
		[`import { Suspense } from './authored';`, `import { Suspense as __Suspense } from 'vue';`],
	])('imports the generated Suspense as a value beside `%s`', (authored, generated) => {
		const { code } = compile(
			`${authored}

			export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(generated);
		expect(code).toContain('<__Suspense v-slots=');
		expect(code).not.toContain('<Suspense');
	});

	it('keeps `import type { VaporFor }` type-only and imports the generated names as values', () => {
		const { code } = compile(
			`import type { VaporFor } from 'vue-jsx-vapor';

			export function App({ rows }: { rows: string[] }) @{
				<ul>@for (const row of rows; key row) { <li>{row}</li> }</ul>
			}`,
			'App.tsrx',
		);

		expect(code.split('\n').filter((line) => line.includes("from 'vue-jsx-vapor'"))).toEqual([
			"import { defineVaporComponent, VaporFor as __VaporFor } from 'vue-jsx-vapor';",
			"import type { VaporFor } from 'vue-jsx-vapor';",
		]);
		expect(code).toContain('const App = defineVaporComponent(function App(');
		expect(code).toContain('<__VaporFor in={_$_for_items(rows)} getKey={(row) => row}>');
	});

	describe('authored bindings named defineVaporComponent', () => {
		const component = `export function App() @{
	<p>{'text'}</p>
}`;
		const compile_modes = /** @type {const} */ ([
			['collect', (/** @type {string} */ source) => compile(source, 'App.tsrx', { collect: true })],
			['editor', (/** @type {string} */ source) => compile_to_volar_mappings(source, 'App.tsrx')],
		]);

		/** @param {string} code */
		const vue_jsx_vapor_imports = (code) =>
			code.split('\n').filter((line) => line.includes("from 'vue-jsx-vapor'"));

		it.each([
			[
				'an import from another module',
				`import { defineVaporComponent } from './helpers';\n\n${component}`,
			],
			[
				'a module function',
				`function defineVaporComponent<T>(component: T): T {\n\treturn component;\n}\n\n${component}`,
			],
			[
				'a declared function',
				`declare function defineVaporComponent<T>(component: T): T;\n\n${component}`,
			],
			[
				'a module const',
				`const defineVaporComponent = <T,>(component: T): T => component;\n\n${component}`,
			],
			[
				'a namespace with a value',
				`namespace defineVaporComponent {\n\texport const options = {};\n}\n\n${component}`,
			],
			[
				'a var in a top-level block',
				`if (Math.random() > 1) {\n\tvar defineVaporComponent = (component: unknown) => component;\n}\n\n${component}`,
			],
			[
				'a setup local in a component',
				`export function App() @{\n\tconst defineVaporComponent = 'mine';\n\t<p>{defineVaporComponent}</p>\n}`,
			],
		])('reports %s with TSRX2032', (_label, source) => {
			const start = source.indexOf('defineVaporComponent');
			const end = start + 'defineVaporComponent'.length;

			expect(() => compile(source, 'App.tsrx')).toThrow(
				expect.objectContaining({
					code: 'TSRX2032',
					message: TSRX_ERRORS.DEFINE_VAPOR_COMPONENT_BINDING.message,
					pos: start,
				}),
			);
			for (const [mode, compile_in_mode] of compile_modes) {
				const { code, errors } = compile_in_mode(source);
				expect(
					errors.map((error) => [error.code, error.pos, error.end]),
					mode,
				).toEqual([['TSRX2032', start, end]]);
				// After the error the compiler adds no import, which could declare
				// the name a second time.
				expect(vue_jsx_vapor_imports(code), mode).toEqual([]);
			}
		});

		it.each([
			[
				'a namespace of types only',
				`declare namespace defineVaporComponent {\n\ttype Options = { name: string };\n}`,
				["import { defineVaporComponent } from 'vue-jsx-vapor';"],
			],
			[
				'a quoted import from vue-jsx-vapor',
				`import { "defineVaporComponent" as defineVaporComponent } from 'vue-jsx-vapor';`,
				[`import { "defineVaporComponent" as defineVaporComponent } from 'vue-jsx-vapor';`],
			],
		])('does not report %s', (_label, declaration, imports) => {
			const source = `${declaration}\n\n${component}`;

			for (const result of [
				compile(source, 'App.tsrx'),
				...compile_modes.map(([, compile_in_mode]) => compile_in_mode(source)),
			]) {
				expect(result.errors).toEqual([]);
				expect(vue_jsx_vapor_imports(result.code)).toEqual(imports);
				expect(result.code).toContain('const App = defineVaporComponent(function App(');
			}
		});

		it.each([
			[
				`import type { defineVaporComponent } from 'vue-jsx-vapor';`,
				`import { defineVaporComponent } from 'vue-jsx-vapor';`,
			],
			[
				`import { type defineVaporComponent } from 'vue-jsx-vapor';`,
				`import { defineVaporComponent } from 'vue-jsx-vapor';`,
			],
			[
				`import type { defineVaporComponent, VaporForProps } from 'vue-jsx-vapor';`,
				`import { defineVaporComponent, type VaporForProps } from 'vue-jsx-vapor';`,
			],
		])('turns `%s` into the value import the compiler needs', (authored, value_import) => {
			const source = `${authored}\n\n${component}`;

			const { code } = compile(source, 'App.tsrx');
			expect(vue_jsx_vapor_imports(code)).toEqual([value_import]);
			expect(code).toContain('const App = defineVaporComponent(function App(');
			for (const [mode, compile_in_mode] of compile_modes) {
				const result = compile_in_mode(source);
				expect(result.errors, mode).toEqual([]);
				expect(vue_jsx_vapor_imports(result.code), mode).toEqual([value_import]);
			}
		});

		it('leaves a type-only import of defineVaporComponent alone in a module without components', () => {
			const source = `import type { defineVaporComponent } from 'vue-jsx-vapor';\n\nexport type Define = typeof defineVaporComponent;\n`;

			for (const result of [
				compile(source, 'App.tsrx'),
				...compile_modes.map(([, compile_in_mode]) => compile_in_mode(source)),
			]) {
				expect(result.errors).toEqual([]);
				expect(vue_jsx_vapor_imports(result.code)).toEqual([
					"import type { defineVaporComponent } from 'vue-jsx-vapor';",
				]);
			}
		});
	});

	it('compiles try/pending into a Vue Suspense slot boundary', () => {
		const { code } = compile(
			`function App() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
					<div>{'Loading...'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('Suspense');
		expect(code).toContain("from 'vue'");
		expect(code).toContain('v-slots=');
		expect(code).toContain('default: () =>');
		expect(code).toContain('fallback: () =>');
		expect(code).toContain("{'Loading...'}");
		expect(code).not.toContain('fallback={');
		expect(code).not.toContain('TsrxErrorBoundary');
	});

	it('compiles try/pending/catch into an error boundary around Suspense', () => {
		const { code } = compile(
			`function App() @{
				const suffix = '!';

				@try {
					<div>{'Async content'}</div>
				} @pending {
					<div>{'Loading...'}</div>
				} @catch (error, reset) {
					<button onClick={reset}>{error.message}{suffix}</button>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain("from '@tsrx/vue/error-boundary'");
		expect(code).toContain('Suspense');
		expect(code).toContain("from 'vue'");
		expect(code).toContain('v-slots=');
		expect(code).toContain('content={() => <__Suspense');
		expect(code).toContain('default: () =>');
		expect(code).toContain('content={() =>');
		expect(code).toContain('error.message');
		expect(code.match(/error\.message/g)).toHaveLength(1);
		expect(code).toContain('StatementBodyHook');
		expect(code).toContain('suffix={suffix}');
		// The Suspense default slot renders the body through its own boundary,
		// so `reset` works for errors thrown there.
		expect(code).toMatch(/default: \(\) => <__TsrxErrorBoundary fallback=\{\(error, reset\) => \{/);
		expect(code).not.toContain('reset={() => {}}');

		const error_boundary_index = code.indexOf('<__TsrxErrorBoundary');
		const suspense_index = code.indexOf('<__Suspense');
		expect(error_boundary_index).toBeLessThan(suspense_index);
	});

	it('renders a @pending body through TsrxPendingBody', () => {
		const source = `function App() @{
			@try {
				<div>{'Async content'}</div>
			} @pending {
				const label = 'Loading...';
				<div>{label}</div>
			}
		}`;

		const { code } = compile(source, 'App.tsrx');
		expect(code).toContain(
			"import { TsrxPendingBody as __TsrxPendingBody } from '@tsrx/vue/error-boundary';",
		);
		expect(code).toContain('fallback: () => <__TsrxPendingBody content={() => (() => {');
		expect(code).toContain("const label = 'Loading...';");

		const direct = compile(source, 'App.tsrx', { runtimeImports: 'direct' }).code;
		expect(direct).toContain(
			"import { TsrxPendingBody as __TsrxPendingBody } from '@tsrx/vue-runtime/error-boundary';",
		);
		expect(direct).not.toMatch(/from '@tsrx\/vue\//);
	});

	it('puts a @pending body that is only a choice, a @switch or a loop in a fragment', () => {
		// TsrxPendingBody calls its content once: in a fragment, vue-jsx-vapor
		// makes the choice a createIf and evaluates the rest in an effect.
		const { code } = compile(
			`function App() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
					const label = 'Loading...';
					@if (on.value) {
						<div>{label}</div>
					}
				}
			}
			function Switch() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
					@switch (n.value) {
						@case 1: {
							<i>{'one'}</i>
						}
					}
				}
			}
			function Element() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
					<div>{'Loading...'}</div>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"content={() => (() => {\n\t\t\tconst label = 'Loading...';\n\n\t\t\treturn <>{on.value ? <div>{label}</div> : null}</>;\n\t\t})()}",
		);
		expect(code).toMatch(
			/content=\{\(\) => \(\(\) => \{\n\t\t\treturn <>\{\(\(\) => \{\n\t+switch \(n\.value\)/,
		);
		// An element renders reactively as it is.
		expect(code).toContain(
			"content={() => (() => {\n\t\t\treturn <div>{'Loading...'}</div>;\n\t\t})()}",
		);
	});

	it('imports TsrxPendingBody beside TsrxErrorBoundary, and not for an empty @pending', () => {
		const { code } = compile(
			`function App() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
					<div>{'Loading...'}</div>
				} @catch (error) {
					<p>{'failed'}</p>
				}
			}`,
			'App.tsrx',
		);

		expect(code).toContain(
			"import {\n\tTsrxErrorBoundary as __TsrxErrorBoundary,\n\tTsrxPendingBody as __TsrxPendingBody\n} from '@tsrx/vue/error-boundary';",
		);
		expect(code.match(/<__TsrxPendingBody /g)).toHaveLength(1);

		const empty = compile(
			`function App() @{
				@try {
					<div>{'Async content'}</div>
				} @pending {
				}
			}`,
			'App.tsrx',
		).code;
		expect(empty).not.toContain('TsrxPendingBody');
		expect(empty).not.toContain('fallback:');
	});

	it('lowers a try/pending/catch catch body only into its fallback component', () => {
		const { code } = compile(
			`export function App() @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					<span>{'Failed'}</span>
				}
			}`,
			'App.tsrx',
		);

		expect(code.match(/<span>\{'Failed'\}<\/span>/g)).toHaveLength(1);
		expect(code).toMatch(
			/const App__StatementBodyHook1 = defineVaporComponent\(function App__StatementBodyHook1\(\) \{\n\treturn <span>\{'Failed'\}<\/span>;/,
		);
		expect(code).toContain('fallback={(error, _reset) => {');
		expect(code.match(/return <App__StatementBodyHook1 \/>;/g)).toHaveLength(2);
	});

	it('passes a try/pending/catch catch helper the slots and children prop of its component', () => {
		const { code } = compile(
			`export function Card(props) @{
				const my_value = 'mine';
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					<span>{my_value}{props.children ? <u>{props.children}</u> : null}</span>
				}
			}`,
			'Card.tsrx',
		);

		expect(code).toContain('const _$_Card_slots = _$_useSlots();');
		// The catch body reads the children as the component would: the slot,
		// tested or rendered, else the `children` prop.
		expect(code).toContain(
			'function Card__StatementBodyHook1({ props, my_value, _$_Card_slots, _$_Card_children })',
		);
		expect(code).toContain('{_$_Card_slots.default ?? _$_Card_children');
		expect(code).toContain('<u>{_$_Card_slots.default?.() ?? _$_Card_children}</u>');
		expect(code).not.toContain('props.children ?');
		// vue-jsx-vapor reads `_` in an attribute name as the start of
		// modifiers, so those names go through a spread.
		expect(
			code.match(
				/<Card__StatementBodyHook1 props=\{props\} \{\.\.\.\{\s*my_value,\s*_\$_Card_slots,\s*_\$_Card_children: props\.children\s*\}\} \/>/g,
			),
		).toHaveLength(2);
	});

	it('types the slots and children prop of a catch helper declared inside a function', () => {
		const { code } = compile(
			`function makeCard() {
				function Card(props) @{
					@try {
						<span>{'Loaded'}</span>
					} @pending {
						<span>{'Loading'}</span>
					} @catch (error) {
						<span>{props.children}</span>
					}
				}
				return Card;
			}`,
			'Card.tsrx',
		);

		expect(flat(code)).toContain(
			flat(`{ props, _$_Card_slots, _$_Card_children }: {
				props: typeof _tsrx_Card__StatementBodyHook1_props;
				_$_Card_slots: any;
				_$_Card_children: any
			}`),
		);
	});

	it('passes nothing for a children read of a binding the catch body declares', () => {
		const { code } = compile(
			`export function Card(props) @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					const read = (props) => props.children;
					<span>{props.label}{read({ children: 'local' })}</span>
				}
			}`,
			'Card.tsrx',
		);

		expect(code).not.toContain('_slots');
		expect(code).not.toContain('_children');
	});

	it("leaves a catch helper's destructuring writes to props.children as they are", () => {
		const { code } = compile(
			`export function Card(props) @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					const assign = (next) => {
						[props.children] = next;
						({ a: props.children } = next);
						for (props.children of next) {}
						(props.children as any) = next;
						props.children! = next;
						delete props?.children;
					};
					<span>{props.children}</span>
				}
			}`,
			'Card.tsrx',
		);

		expect(code).toContain('[props.children] = next;');
		expect(code).toContain('({ a: props.children } = next);');
		expect(code).toContain('for (props.children of next)');
		expect(code).toContain('(props.children as any) = next;');
		expect(code).toContain('props.children! = next;');
		expect(code).toContain('delete props?.children;');
		expect(code).toContain('<span>{_$_Card_slots.default?.() ?? _$_Card_children}</span>');
	});

	it('passes the children through nested catch helpers in linear time', () => {
		let body = '<p>{props.children}</p>';
		for (let i = 0; i < 18; i++) {
			body = `@try { <b>{'x'}</b> } @pending { <i /> } @catch (e${i}) { ${body} }`;
		}
		const { code } = compile(`export function Card(props) @{ <div>${body}</div> }`, 'Card.tsrx');

		// Each helper renders the next one from both of its boundaries.
		expect(code.match(/_\$_Card_slots: _\$_Card_slots|_\$_Card_slots,/g)?.length).toBeGreaterThan(
			18,
		);
		expect(code).toContain('<p>{_$_Card_slots.default?.() ?? _$_Card_children}</p>');
	});

	it('reads in setup the props only a try/pending/catch catch helper reads', () => {
		const { code } = compile(
			`export function Card(props) @{
				<div title={props.title}>
					@try {
						<span>{'Loaded'}</span>
					} @pending {
						<span>{'Loading'}</span>
					} @catch (error) {
						const read = (props) => props.hidden;
						<span>{props.label}{props['aria-label']}{props.title}{read({})}</span>
					}
				</div>
			}`,
			'Card.tsrx',
		);

		// vue-jsx-vapor declares the props a component reads in its own body.
		expect(code).toContain(
			'export const Card = defineVaporComponent(function Card(props) {\n\tprops.label;\n',
		);
		expect(code.match(/^\tprops\.\w+;$/gm)).toEqual(['\tprops.label;']);
		// A hyphenated name stays an attribute (Vue would camelize a declared one),
		// and so does what a function in the catch body reads on its own props.
		expect(code).not.toContain("props['aria-label'];");

		const shapes = compile(
			`function boom(): string { throw new Error('boom'); }
			export function Camel(props: any) @{
				<div>
					@try { <b>{boom()}</b> } @pending { <i /> } @catch (e) {
						<p>{props.dataTone}{props['data-tone']}</p>
					}
				</div>
			}
			export function Wrapped(props: any) @{
				<div>
					@try { <b>{boom()}</b> } @pending { <i /> } @catch (e) {
						<p>{props.dataTone}{(props as any)['data-tone']}{props[\`aria-label\`]}{props.ariaLabel}</p>
					}
				</div>
			}
			export function Typed(props: { id: 'target' }) @{
				<div>
					@try { <b>{'ok'}</b> } @pending { <i /> } @catch (e) {
						type Shape = { [props.id]: string };
						<p>{'failed'}</p>
					}
				</div>
			}
			export function Tagged(props: any) @{
				<div>
					@try { <b>{'ok'}</b> } @pending { <i /> } @catch (e) {
						<props.Tag />
					}
				</div>
			}
			export function Named(props: any) @{
				<div>
					@try { <b>{'ok'}</b> } @pending { <i /> } @catch (e) {
						<p>{props.étiquette}{props.count!}</p>
					}
				</div>
			}`,
			'Shapes.tsrx',
		).code;
		// \`dataTone\` would take the \`data-tone\` attribute the body reads too; a
		// read inside a type isn't one; a JSX member tag is; any identifier name.
		expect(shapes.match(/^\tprops\.[^;]+;$/gm)).toEqual([
			'\tprops.Tag;',
			'\tprops.étiquette;',
			'\tprops.count;',
		]);
		// Vue's reserved names and `$` names stay undeclared (declared, Vue warns
		// they are reserved), and so do Vue's own flags (Vapor answers `true`)
		// and the names every object has (`hasOwnProperty` would be an own
		// `undefined`).
		const reserved = compile(
			`export function Card(props: any) @{
				<div>
					@try { <b>{'ok'}</b> } @pending { <i /> } @catch (e) {
						<p>
							{String(props.key)}{props.ref}{props.ref_for}{props.ref_key}
							{props.onVnodeMounted}{props.$x}
							{String(props.hasOwnProperty('label'))}{props.toString}{props.constructor}
							{props.__proto__}{props.__v_isReactive}{props.label}
						</p>
					}
				</div>
			}`,
			'Card.tsrx',
		).code;
		expect(reserved.match(/^\tprops\.[^;]+;$/gm)).toEqual(['\tprops.label;']);
	});

	it('leaves a try/pending/catch catch helper that reads no children as it is', () => {
		const { code } = compile(
			`export function Card(props) @{
				@try {
					<span>{'Loaded'}</span>
				} @pending {
					<span>{'Loading'}</span>
				} @catch (error) {
					<span>{props.label}</span>
				}
			}`,
			'Card.tsrx',
		);

		expect(code).not.toContain('_slots');
		expect(code).toContain('function Card__StatementBodyHook1({ props })');
		expect(code.match(/<Card__StatementBodyHook1 props=\{props\} \/>/g)).toHaveLength(2);
	});

	describe('names the catch helper of a component inside another scope with its component prefix', () => {
		const try_block = `@try {
						<span>{'Loaded'}</span>
					} @pending {
						<span>{'Loading'}</span>
					} @catch (error) {
						<span>{StatementBodyHook1}</span>
					}`;

		it.each([
			[
				'a function',
				`export function makeApp() {
					function App() @{
						const StatementBodyHook1 = 'mine';
						${try_block}
					}
					return App;
				}`,
			],
			[
				'a namespace',
				`export namespace Views {
					export function App() @{
						const StatementBodyHook1 = 'mine';
						${try_block}
					}
				}`,
			],
		])('beside a setup local of the bare name, inside %s', (_label, source) => {
			const { code } = compile(source, 'App.tsrx');

			expect(code.match(/(?:const|let|var|function) StatementBodyHook1\b/g)).toEqual([
				'const StatementBodyHook1',
			]);
			expect(code).toContain(
				'const App__StatementBodyHook1 = defineVaporComponent(function App__StatementBodyHook1(',
			);
			expect(code).toContain('<App__StatementBodyHook1 StatementBodyHook1={StatementBodyHook1} />');
		});

		it('without shadowing a binding of the bare name in the enclosing function', () => {
			const { code } = compile(
				`export function makeApp() {
					const StatementBodyHook1 = 'mine';
					function App() @{
						${try_block}
					}
					return App;
				}`,
				'App.tsrx',
			);

			expect(code.match(/(?:const|let|var|function) StatementBodyHook1\b/g)).toEqual([
				'const StatementBodyHook1',
			]);
			expect(code).toContain(
				'const App__StatementBodyHook1 = defineVaporComponent(function App__StatementBodyHook1() {',
			);
			expect(code).toContain('return <App__StatementBodyHook1 />;');
		});

		it.each([
			[
				'inside a function',
				`export function makeApp() {
					const App__StatementBodyHook1 = 'mine';
					function App() @{
						${try_block.replace('{StatementBodyHook1}', '{App__StatementBodyHook1}')}
					}
					return App;
				}`,
			],
			[
				'at module level',
				`const App__StatementBodyHook1 = 'mine';
				export function App() @{
					${try_block.replace('{StatementBodyHook1}', '{App__StatementBodyHook1}')}
				}`,
			],
			[
				// The printer spells the name without the escape
				'written with a Unicode escape',
				`const App__St\\u0061tementBodyHook1 = 'mine';
				export function App() @{
					${try_block.replace('{StatementBodyHook1}', '{App__St\\u0061tementBodyHook1}')}
				}`,
			],
		])('skipping a prefixed name the source already uses, %s', (_label, source) => {
			const { code } = compile(source, 'App.tsrx');

			expect(code.match(/(?:const|let|var|function) App__StatementBodyHook1\b/g)).toEqual([
				'const App__StatementBodyHook1',
			]);
			expect(code).toContain(
				'const App__StatementBodyHook2 = defineVaporComponent(function App__StatementBodyHook2() {',
			);
			expect(code).toContain('return <span>{App__StatementBodyHook1}</span>;');
			expect(code).toContain('return <App__StatementBodyHook2 />;');
		});

		it('skipping a prefixed name the source already uses when the component name has a $', () => {
			const { code } = compile(
				`const App$__StatementBodyHook1 = 'mine';
				export function App$() @{
					${try_block.replace('{StatementBodyHook1}', '{App$__StatementBodyHook1}')}
				}`,
				'App.tsrx',
			);

			expect(code.match(/(?:const|let|var|function) App\$__StatementBodyHook1\b/g)).toEqual([
				'const App$__StatementBodyHook1',
			]);
			expect(code).toContain(
				'const App$__StatementBodyHook2 = defineVaporComponent(function App$__StatementBodyHook2() {',
			);
			expect(code).toContain('return <span>{App$__StatementBodyHook1}</span>;');
		});
	});

	describe('declares the catch helper of a component inside another scope', () => {
		/** @param {string} read */
		const try_block = (read) => `@try {
						<p>{'ready'}</p>
					} @pending {
						<p>{'loading'}</p>
					} @catch (error) {
						<p>{${read}}</p>
					}`;
		const helper =
			'const App__StatementBodyHook1 = defineVaporComponent(function App__StatementBodyHook1(';

		it.each([
			[
				'that reads only the enclosing function',
				`export function makeApp(label: string) {
					function App() @{
						${try_block('label')}
					}
					return App;
				}`,
				'\tconst App = defineVaporComponent(function App() {',
			],
			[
				'that reads its own catch parameter and locals',
				`export function makeApp() {
					function App() @{
						${try_block('(error as Error).message').replace(
							'<p>{(error as Error).message}</p>',
							'const message = (error as Error).message;\n<p>{message}</p>',
						)}
					}
					return App;
				}`,
				'\tconst App = defineVaporComponent(function App() {',
			],
			[
				'in a namespace',
				`export namespace Views {
					export function App() @{
						${try_block('(error as Error).message')}
					}
				}`,
				'\texport const App = defineVaporComponent(function App() {',
			],
		])('once, beside the component, when it captures nothing: %s', (_label, source, component) => {
			const { code } = compile(source, 'App.tsrx');

			expect(code).toContain(`\n\t${helper}`);
			expect(code.indexOf(helper)).toBeLessThan(code.indexOf(component));
			expect(code).not.toContain(`\t\t${helper}`);
		});

		it.each([
			[
				'a nested block',
				`export function makeApp(label: string) {
					{
						const tag = label + '!';
						function App() @{
							${try_block('tag')}
						}
						return App;
					}
				}`,
			],
			[
				'a switch case block',
				`export function makeApp(kind: string) {
					switch (kind) {
						case 'a': {
							const tag = kind + '!';
							function App() @{
								${try_block('tag')}
							}
							return App;
						}
					}
					return null;
				}`,
			],
		])('once, inside the block, for a component in %s', (_label, source) => {
			const { code } = compile(source, 'App.tsrx');

			expect(code.split(helper)).toHaveLength(2);
			// After the block's own bindings, which the helper can read.
			expect(code.indexOf('const tag')).toBeLessThan(code.indexOf(helper));
		});

		it.each([
			[
				'a setup local',
				`export function makeApp() {
					function App() @{
						const suffix = '!';
						${try_block('suffix')}
					}
					return App;
				}`,
			],
			[
				'a prop',
				`export function makeApp() {
					function App(props: { name: string }) @{
						${try_block('props.name')}
					}
					return App;
				}`,
			],
			[
				'a parameter of a callback in the component',
				`export function makeApp() {
					function App() @{
						const row = (x: string) => <div>${try_block('x')}</div>;
						<>{row('a')}</>
					}
					return App;
				}`,
			],
			[
				'the parameter of an expression-bodied arrow that holds the component',
				`export const makeApp = (label: string) =>
					function App() @{
						${try_block('label')}
					};`,
			],
			[
				'the name of the function expression that is the component',
				`export function makeApp() {
					return function App() @{
						${try_block('App.name')}
					};
				}`,
			],
			[
				'an enum declared in the component',
				`export function makeApp() {
					function App() @{
						enum Tone {
							Loud = 'loud',
						}
						${try_block('Tone.Loud')}
					}
					return App;
				}`,
			],
			[
				'a type alias declared in the component',
				`export function makeApp() {
					function App() @{
						type Label = string;
						${try_block('(error as Label)')}
					}
					return App;
				}`,
			],
			[
				'an interface declared in the component',
				`export function makeApp() {
					function App() @{
						interface Failure {
							message: string;
						}
						${try_block('(error as Failure).message')}
					}
					return App;
				}`,
			],
			[
				'a type parameter of the component',
				`export function makeApp() {
					function App<T>() @{
						${try_block('(error as T)')}
					}
					return App;
				}`,
			],
			[
				'nothing, in a loop body without braces',
				`export function makeApps(labels: string[]) {
					const apps: unknown[] = [];
					for (const label of labels) apps.push(function App() @{
						${try_block('label')}
					});
					return apps;
				}`,
			],
			[
				'nothing, in an if body without braces',
				`export function makeApps(apps: unknown[]) {
					if (apps.length === 0) apps.push(function App() @{
						${try_block('(error as Error).message')}
					});
				}`,
			],
			[
				'nothing, in a labeled statement',
				`export function makeApps(apps: unknown[]) {
					register: apps.push(function App() @{
						${try_block('(error as Error).message')}
					});
				}`,
			],
			[
				'nothing, in a switch case test',
				`export function pick(kind: unknown) {
					switch (kind) {
						case function App() @{
							${try_block('(error as Error).message')}
						}:
							break;
					}
				}`,
			],
			[
				'a setup local through a direct eval',
				`export function makeApp() {
					function App() @{
						const secret = 'secret';
						${try_block("eval('secret')")}
					}
					return App;
				}`,
			],
		])('in the setup when it reads %s', (_label, source) => {
			const { code } = compile(source, 'App.tsrx');

			// Declared after the component starts, so in its setup.
			const component_start = code.search(/defineVaporComponent\(function App[<(]/);
			expect(component_start).toBeGreaterThan(-1);
			expect(code.indexOf(helper)).toBeGreaterThan(component_start);
		});

		it.each([
			[
				'a static method that reads a private field',
				`export function make() {
					class Holder {
						static #m = 'boom';
						static App() @{
							${try_block('Holder.#m')}
						}
					}
					return Holder;
				}`,
				'class Holder {',
			],
			[
				'a method of a named class expression that reads the class name',
				`export function make() {
					const K = class Inner {
						static v = 'v';
						App = function App() @{
							${try_block('Inner.v')}
						};
					};
					return K;
				}`,
				'class Inner {',
			],
		])('inside the class for a component in %s', (_label, source, class_start) => {
			const { code } = compile(source, 'App.tsrx');

			// A helper before the class can't read its private names or its own name.
			expect(code.search(/const \w+__StatementBodyHook1 = /)).toBeGreaterThan(
				code.indexOf(class_start),
			);
		});

		it('beside the component in a static block of a class', () => {
			const { code } = compile(
				`export function make(label: string) {
					let App;
					class Holder {
						static {
							App = function App() @{
								${try_block('label')}
							};
						}
					}
					return [Holder, App];
				}`,
				'App.tsrx',
			);

			// The static block has its own statement list, inside the class.
			const helper_start = code.indexOf(helper);
			expect(helper_start).toBeGreaterThan(code.indexOf('static {'));
			expect(helper_start).toBeLessThan(code.indexOf('App = defineVaporComponent(function App('));
		});
	});

	it('keeps try/pending/catch Suspense lowering valid in type-only output', () => {
		const source = `import { defineVaporAsyncComponent } from 'vue';

			function AsyncResolvedChild(props: { value: string }) @{
				<p class="async-resolved">{props.value}</p>
			}

			function App(props: { promise: Promise<typeof AsyncResolvedChild> }) @{
				const suffix = '!';
				const AsyncChild = defineVaporAsyncComponent(() => props.promise);

				@try {
					<AsyncChild value="hello" />
				} @pending {
					<p class="async-pending">{'loading...'}</p>
				} @catch (err) {
					<p class="async-caught">{(err as Error).message}{suffix}</p>
				}
			}`;
		const { code, errors, mappings } = compile_to_volar_mappings(source, 'App.tsrx');

		expect(errors).toHaveLength(0);
		expect(code).toContain('TsrxErrorBoundary');
		expect(code).toContain('Suspense');
		expect(code).toContain('fallback={(err, _reset) =>');
		expect(code).toContain('default: () => (() => {');
		expect(code).toContain('return <AsyncChild value="hello" />');
		// The @pending body stays inline in the slot.
		expect(code).toContain(
			'fallback: () => (() => {\n\t\t\treturn <p class="async-pending">{\'loading...\'}</p>',
		);
		expect(code).not.toContain('TsrxPendingBody');
		expect(code).not.toContain('catch(_error)');
		expect(code).not.toContain('return ((err, _reset) =>');
		expect(code).not.toContain('err: any');
		expect(code).not.toContain('suffix: typeof');
		expect(code).not.toContain('StatementBodyHook');
		expect(code).not.toContain('let App__StatementBodyHook1');
		expect(code).not.toContain('_tsrx_StatementBodyHook1_err = err');

		const catch_param_offset = source.indexOf('catch (err)') + 'catch ('.length;
		expect(
			mappings.some((mapping) => {
				const start = mapping.sourceOffsets[0];
				const end = start + mapping.lengths[0];
				return start <= catch_param_offset && catch_param_offset < end;
			}),
		).toBe(true);
	});

	it('rejects finally clauses in component @try templates', () => {
		expect(() =>
			compile(
				`function App() @{
					@try {
						<div>{'content'}</div>
					} @catch (error) {
						<div>{error.message}</div>
					} finally {
						log(error)
					}
				}`,
				'App.tsrx',
			),
		).toThrow(expect.objectContaining({ code: TS_ERRORS.UNEXPECTED_TOKEN.code }));
	});

	it('rejects await in component bodies', () => {
		expect(() =>
			compile(
				`async function App() @{
						const data = await fetchData();
						<div>{data}</div>
					}`,
				'App.tsrx',
			),
		).toThrow(expect.objectContaining(TSRX_ERRORS.TARGET_COMPONENT_AWAIT_UNSUPPORTED('Vue')));
	});

	it('allows await in nested async functions inside component bodies', () => {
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

describe('@tsrx/vue @switch rows', () => {
	it('renders a keyed @switch row as a fragment around its cases', () => {
		const { code, errors } = compile(
			`export function List(props: { rows: { id: string; kind: string; title: string }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							@case 'a': {
								<li>{row.id}</li>
							}
							@case 'b': {
								<li>{row.title}</li>
							}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		);

		// The slot runs once, so a `computed` picks the case's index and the
		// cases sit in a fragment, which vue-jsx-vapor makes `createIf`s; no
		// matching case is an empty fragment.
		expect(errors).toEqual([]);
		// The `computed` returns what the `switch` throws, with the index it
		// held; the first choice throws it, in an effect that keeps following
		// the `computed`, and the others keep the case picked before.
		expect(flat(code)).toContain(
			flat(`<__VaporFor in={_$_for_items(props.rows)} getKey={(row) => row.id}>{(row) => (() => {
				const _$_case_1 = _$_instance_computed((_$_previous) => {
					try {
						switch (row.value.kind) {
							case 'a': return 0;
							case 'b': return 1;
						}
						return -1;
					} catch(_$_error) {
						return {
							error: _$_error,
							index: typeof _$_previous === 'object' ? _$_previous.index : _$_previous ?? -1
						};
					}
				});
				return <>{(typeof _$_case_1.value === 'object'
					? (() => {
						throw _$_case_1.value.error;
					})()
					: _$_case_1.value) === 0
					? <li>{row.value.id}</li>
					: (typeof _$_case_1.value === 'object' ? _$_case_1.value.index : _$_case_1.value) === 1
						? <li>{row.value.title}</li>
						: <></>}</>;
			})()}</__VaporFor>`),
		);
		expect(code).toContain(
			"import { instance_computed as _$_instance_computed } from '@tsrx/vue/instance-computed';",
		);
	});

	it('renders a keyed @switch row without cases as a fragment that runs its discriminant', () => {
		const { code } = compile(
			`declare function kind_of(row: { id: string }): string;
			export function List(props: { rows: { id: string }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (kind_of(row)) {
						}
					}
				</ul>
			}`,
			'List.tsrx',
		);

		expect(flat(code)).toContain(
			flat(`{(row) => <>{(() => {
				switch (kind_of(row.value)) {}
				return null;
			})()}</>}`),
		);
		expect(code).not.toContain('_$_instance_computed');
	});

	it('takes no computed or name for a @switch row in a loop that keeps the shared lowering', () => {
		const { code } = compile(
			`export function List(props: { rows: { id: string; kind: string }[] }) @{
				<>
				<ul>
					@for (const { id, kind = 'a' } of props.rows; key id) {
						@switch (kind) {
							@case 'a': {
								<li>{id}</li>
							}
						}
					}
				</ul>
				<ol>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							@case 'a': {
								<li>{row.id}</li>
							}
						}
					}
				</ol>
				</>
			}`,
			'List.tsrx',
		);

		expect(code).toContain('__map_iterable(');
		expect(code).toContain('const _$_case_1 = _$_instance_computed((_$_previous) => {');
		expect(code).not.toContain('_$_case_2');

		const { code: fallback_only } = compile(
			`export function List(props: { rows: { id: string; kind: string }[] }) @{
				<ul>
					@for (const { id, kind = 'a' } of props.rows; key id) {
						@switch (kind) {
							@case 'a': {
								<li>{id}</li>
							}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		);
		expect(fallback_only).not.toContain('_$_instance_computed');
	});

	it('keeps the shared lowering for a @switch row whose case is a nested @switch, or that has many cases', () => {
		// A case with setup statements renders through \`TsrxScope\`, so the row
		// takes the \`computed\`.
		const setup = compile(
			`export function List(props: { rows: { id: string; kind: string; title: string }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							@case 'a': {
								const label = row.title + '!';
								<li>{label}</li>
							}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		).code;
		expect(flat(setup)).toContain(
			flat(`? <__TsrxScope __content={_$_scope_content(() => {
				const label = row.value.title + '!';
				return <li>{label}</li>;
			})} />`),
		);
		expect(setup).toContain('const _$_case_1 = _$_instance_computed(');

		// A case whose output is a nested `@switch` would run it in an effect.
		const nested = compile(
			`export function List(props: { rows: { id: string; kind: string; title: string }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							@case 'a': {
								@switch (row.title) {
									@case 'A': {
										<li>{row.id}</li>
									}
								}
							}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		).code;
		expect(nested).not.toContain('_$_case');

		const cases = Array.from({ length: 2000 }, (_, i) => `@case ${i}: { <li>{row.id}</li> }`).join(
			'\n',
		);
		const { code: many, errors } = compile(
			`export function List(props: { rows: { id: string; kind: number }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							${cases}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		);
		expect(errors).toEqual([]);
		expect(many).not.toContain('_$_case');
	});

	it('gives each @switch row its own computed', () => {
		const { code } = compile(
			`export function List(props: { groups: { id: string; kind: string; rows: { id: string; kind: string }[] }[] }) @{
				<ul>
					@for (const group of props.groups; key group.id) {
						@switch (group.kind) {
							@case 'a': {
								<li>
									@for (const row of group.rows; key row.id) {
										@switch (row.kind) {
											@case 'b': {
												<b>{row.id}</b>
											}
										}
									}
								</li>
							}
						}
					}
				</ul>
			}`,
			'List.tsrx',
		);

		expect(code).toContain('const _$_case_1 = _$_instance_computed((_$_previous) => {');
		expect(code).toContain('const _$_case_2 = _$_instance_computed((_$_previous) => {');
	});

	it('keeps the shared lowering for a @switch in the type-only output', () => {
		const { code: type_only } = compile_to_volar_mappings(
			`export function List(props: { rows: { id: string; kind: string }[] }) @{
				<ul>
					@for (const row of props.rows; key row.id) {
						@switch (row.kind) {
							@case 'a': {
								<li>{row.id}</li>
							}
						}
					}
				</ul>
				<div>
					@switch (props.rows.length) {
						@case 0: {
							<b>{'none'}</b>
						}
					}
				</div>
			}`,
			'List.tsrx',
		);
		expect(type_only).toContain('switch (row.value.kind)');
		expect(type_only).toContain('switch (props.rows.length)');
		expect(type_only).not.toContain('_$_case');
		expect(type_only).not.toContain('v-if');
	});
});

describe("@tsrx/vue an element's @switch", () => {
	it('renders it as v-if / v-else-if elements, with a computed in the component setup', () => {
		const { code, errors } = compile(
			`function Item(props: { label: string }) @{
				<em>{props.label}</em>
			}
			export function Kind(props: { kind: string }) @{
				const label = 'b';
				<div>
					@switch (props.kind) {
						@case 'a': {
							<b>{'a'}</b>
						}
						@case 'none': {}
						@default: {
							<Item label={label} />
						}
					}
					{props.kind}
				</div>
			}`,
			'Kind.tsrx',
		);

		// vue-jsx-vapor renders an expression child with \`setNodes\`, which doesn't
		// hydrate (#1403); a \`v-if\` / \`v-else-if\` element is a \`createIf\`. The
		// component's setup runs once, so it holds the \`computed\`, which runs
		// the \`switch\` once per change; a case that renders nothing has no
		// element, and the first choice throws what the \`switch\` threw.
		expect(errors).toEqual([]);
		expect(flat(code)).toContain(
			flat(`const label = 'b';
			const _$_case_1 = _$_instance_computed((_$_previous) => {
				try {
					switch (props.kind) {
						case 'a': return 0;
						case 'none': return 1;
						default: return 2;
					}
					return -1;
				} catch(_$_error) {
					return {
						error: _$_error,
						index: typeof _$_previous === 'object' ? _$_previous.index : _$_previous ?? -1
					};
				}
			});
			return <div><b v-if={(typeof _$_case_1.value === 'object'
				? (() => {
					throw _$_case_1.value.error;
				})()
				: _$_case_1.value) === 0}>{'a'}</b><Item v-else-if={(typeof _$_case_1.value === 'object' ? _$_case_1.value.index : _$_case_1.value) === 2} label={label} />{props.kind}</div>;`),
		);
		expect(code).toContain(
			"import { instance_computed as _$_instance_computed } from '@tsrx/vue/instance-computed';",
		);
	});

	it('lowers one reached through host elements, in each kind of component', () => {
		const { code, errors } = compile(
			`export function Nested(props: { kind: string; on: boolean }) @{
				if (props.on) return;
				<section>
					<header v-show={props.on}>
						@switch (props.kind) {
							@case 'a': {
								<b>{'a'}</b>
							}
						}
					</header>
					<svg>
						@switch (props.kind) {
							@case 'a': {
								<circle r="1" />
							}
						}
					</svg>
				</section>
			}
			export const Arrow = (props: { kind: string }) => <p>
				@switch (props.kind) {
					@case 'a': {
						<b>{'a'}</b>
					}
				}
			</p>;
			export function Plain(props: { kind: string }) {
				return <p>
					@switch (props.kind) {
						@case 'a': {
							<b>{'a'}</b>
						}
					}
				</p>;
			}
			export function Local(props: { kind: string }) {
				const view = <p>
					@switch (props.kind) {
						@case 'a': {
							<b>{'a'}</b>
						}
					}
				</p>;
				return view;
			}
			export function Blocks(props: { kind: string; on: boolean }) {
				if (props.on) {
					const view = <p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'a'}</b>
							}
						}
					</p>;
					return view;
				}
				switch (props.kind) {
					case 'b':
						const other = <p>
							@switch (props.kind) {
								@case 'b': {
									<b>{'b'}</b>
								}
							}
						</p>;
						return other;
				}
				return <p>
					@switch (props.kind) {
						@case 'c': {
							<b>{'c'}</b>
						}
					}
				</p> as any;
			}
			export function Looped(props: { kinds: string[] }) {
				for (const kind of props.kinds) {
					return <p>
						@switch (kind) {
							@case 'a': {
								<b>{'a'}</b>
							}
						}
					</p>;
				}
			}
			export const Authored = defineVaporComponent((props: { kind: string }) => <p>
				@switch (props.kind) {
					@case 'a': {
						<b>{'a'}</b>
					}
				}
			</p>);`,
			'Kinds.tsrx',
		);

		expect(errors).toEqual([]);
		// Each \`@switch\` has a \`computed\` of its own, after an early \`return\`.
		expect(flat(code)).toContain(
			flat(`if (props.on) return;
			const _$_case_1 = _$_instance_computed(`),
		);
		expect(code).toContain('const _$_case_2 = _$_instance_computed(');
		expect(code).toMatch(/<circle v-if=\{/);
		// An arrow with an expression body takes a block.
		expect(flat(code)).toContain(
			flat(`export const Arrow = defineVaporComponent((props: { kind: string }) => {
				const _$_case_3 = _$_instance_computed(`),
		);
		expect(code).toContain('const _$_case_4 = _$_instance_computed(');
		// JSX a declaration in the body holds is created once too.
		expect(flat(code)).toMatch(
			/const _\$_case_5 = _\$_instance_computed\([^]*\}\); const view = <p><b v-if=/,
		);
		// Inside a block or a \`case\` of the setup, the \`computed\` joins the
		// declaration's scope.
		expect(flat(code)).toMatch(/if \(props\.on\) \{const _\$_case_6 = [^]*\}\); const view = <p>/);
		expect(flat(code)).toMatch(/case 'b': const _\$_case_7 = [^]*\}\); const other = <p>/);
		expect(code).toMatch(/const _\$_case_8 = [^]*return <p><b v-if=[^]*<\/p> as any;/);
		// A \`return\` in a loop runs once too.
		expect(flat(code)).toMatch(
			/for \(const kind of props\.kinds\) \{const _\$_case_9 = [^]*return <p><b v-if=/,
		);
		// An authored \`defineVaporComponent\` is a component too.
		expect(code).toContain('const _$_case_10 = _$_instance_computed(');
		expect(code.match(/<b v-if=\{/g)).toHaveLength(9);
		expect(code.match(/return null;/g)).toBeNull();
	});

	it("keeps the shared lowering for one its component's setup doesn't render once", () => {
		const { code, errors } = compile(
			`function Wrap(props: { children?: any }) @{
				<div>{props.children}</div>
			}
			function Item() @{
				<em>{'item'}</em>
			}
			function helper(kind: string) @{
				<p>
					@switch (kind) {
						@case 'a': {
							<b>{'helper'}</b>
						}
					}
				</p>
			}
			export function Kind(props: { kind: string; on: boolean; rows: string[] }) @{
				const items = [];
				for (const row of props.rows) {
					const item = <li>
						@switch (row) {
							@case 'a': {
								<b>{'setup loop'}</b>
							}
						}
					</li>;
					items.push(item);
				}
				const later = () => {
					return <p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'later'}</b>
							}
						}
					</p>;
				};
				<div>
					{later()}
					<Wrap>
						@switch (props.kind) {
							@case 'a': {
								<b>{'slot'}</b>
							}
						}
					</Wrap>
					<Wrap>
						<p>
							@switch (props.kind) {
								@case 'a': {
									<b>{'slot element'}</b>
								}
							}
						</p>
					</Wrap>
					<p v-once>
						@switch (props.kind) {
							@case 'a': {
								<b>{'once'}</b>
							}
						}
					</p>
					<p key={props.kind}>
						@switch (props.kind) {
							@case 'a': {
								<b>{'keyed'}</b>
							}
						}
					</p>
					<p>
						@switch (props.kind) {
							@case 'a': {
								<>
									<b>{'fragment'}</b>
									<i>{'two'}</i>
								</>
							}
						}
						@switch (props.kind) {
							@case 'a': {
								@if (props.on) {
									<b>{'choice'}</b>
								}
							}
						}
						@switch (props.kind) {
							@case 'a': {
								<Item v-slot={{}}>
									<b>{'slot prop'}</b>
								</Item>
							}
						}
						@switch (props.kind) {
							@case 'a': {
								<template>
									<b>{'template'}</b>
								</template>
							}
						}
						@switch (props.kind) {
							@case 'a': {}
						}
					</p>
					<p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'before else'}</b>
							}
						}
						{null}
						<i v-else>{'authored else'}</i>
					</p>
				</div>
			}
			export function Root(props: { kind: string }) @{
				<>
					<span />
					@switch (props.kind) {
						@case 'a': {
							<b>{'fragment child'}</b>
						}
					}
				</>
			}
			export function Only(props: { kind: string }) @{
				@switch (props.kind) {
					@case 'a': {
						<b>{'root'}</b>
					}
				}
			}`,
			'Kind.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).not.toContain('_$_instance_computed');
		expect(code).not.toContain('_$_case');
		// Each \`@switch\` keeps its IIFE.
		expect(code.match(/return null;/g)).toHaveLength(16);
	});

	it('lowers one in a @try, @catch or @pending body, declaring its computed in that body', () => {
		const source = `export function App(props: { kind: string }) @{
			<div>
				@try {
					const label = props.kind + '!';
					<p title={label}>
						@switch (props.kind) {
							@case 'a': {
								<b>{'try'}</b>
							}
						}
					</p>
				} @pending {
					<p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'pending'}</b>
							}
						}
					</p>
				} @catch (e) {
					<p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'caught'}</b>
							}
						}
					</p>
				}
				@try {
					@switch (props.kind) {
						@case 'a': {
							<b>{'body root'}</b>
						}
					}
				} @catch (e) {
					<p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'fallback'}</b>
							}
						}
					</p>
				}
			</div>
		}`;
		const { code, errors } = compile(source, 'App.tsrx');

		expect(errors).toEqual([]);
		// The body's function holds the statements and the \`computed\`, which
		// lives as long as one render of the body; the cases are \`v-if\` /
		// \`v-else-if\` elements.
		expect(flat(code)).toContain(
			flat(`content={() => {
				const label = props.kind + '!';
				const _$_case_`),
		);
		// With \`@pending\`, the \`@catch\` body is a component of its own,
		// lowered as one already; without, the boundary's \`fallback\`.
		expect(code).toMatch(
			/fallback=\{\(e, _reset\) => \{\n\t+const _\$_case_\d+ = _\$_instance_computed/,
		);
		expect(code.match(/_\$_instance_computed\(/g)).toHaveLength(4);
		for (const text of ['try', 'pending', 'caught', 'fallback']) {
			expect(code).toMatch(new RegExp(`<b v-if=\\{[^]*?\\}>\\{'${text}'\\}</b>`));
		}
		// A body whose output is the \`@switch\` itself keeps its IIFE: a
		// fragment's own child, as a component's whole output.
		expect(code.match(/return null;/g)).toHaveLength(1);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain('_$_case');
	});

	it("lowers one in a @try body beside @pending without @catch, in Suspense's default slot", () => {
		const source = `export function App(props: { kind: string }) @{
			<div>
				@try {
					const label = props.kind + '!';
					<p title={label}>
						@switch (props.kind) {
							@case 'a': {
								<b>{'body'}</b>
							}
						}
					</p>
				} @pending {
					<i>{'wait'}</i>
				}
			</div>
		}`;
		const { code, errors } = compile(source, 'App.tsrx');

		expect(errors).toEqual([]);
		expect(flat(code)).toContain(
			flat(`default: () => {
				const label = props.kind + '!';
				const _$_case_`),
		);
		expect(code.match(/_\$_instance_computed\(/g)).toHaveLength(1);
		expect(code).toMatch(/<b v-if=\{[^]*?\}>\{'body'\}<\/b>/);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain('_$_case');
	});

	it('renders a @try body beside @pending without @catch that is only a choice as v-if elements', () => {
		const source = `export function App(props: { kind: string }) @{
			<div>
				@try {
					@if (props.kind === 'a') {
						const label = props.kind + '!';
						<b>{label}</b>
					} @else {
						<i>{'other'}</i>
					}
				} @pending {
					<s>{'wait'}</s>
				}
				@try {
					@switch (props.kind) {
						@case 'a': {
							<b>{'a'}</b>
						}
					}
				} @pending {
					<s>{'wait'}</s>
				}
			</div>
		}`;
		const { code, errors } = compile(source, 'App.tsrx');

		expect(errors).toEqual([]);
		expect(flat(code)).toContain(
			flat(`return <><__TsrxScope v-if={props.kind === 'a'} __content={_$_scope_content(() => {
				const label = props.kind + '!';
				return <b>{label}</b>;
			})} /><i v-else>{'other'}</i></>;`),
		);
		expect(code.match(/_\$_instance_computed\(/g)).toHaveLength(1);
		expect(code).toMatch(/return <><b v-if=\{[^]*?\}>\{'a'\}<\/b><\/>;/);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain('v-if');
	});

	it('keeps the shared lowering for a @try body beside @pending whose choice has no v-if form', () => {
		const { code, errors } = compile(
			`export function App(props: { kind: string }) @{
				@try {
					@if (props.kind === 'a') {
						const label = props.kind + '!';
						<b>{label}</b>
					} @else if (props.kind === 'b') {
						<>
							<i>{'b'}</i>
							<i>{'b'}</i>
						</>
					} @else {
						<u>{'other'}</u>
					}
				} @pending {
					<s>{'wait'}</s>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).not.toContain('v-if');
		// The scope made for the first branch goes unused, and so does its import.
		expect(code).not.toContain('TsrxScope');
		expect(code).not.toContain('instance_computed');
		expect(flat(code)).toContain(
			flat(`return props.kind === 'a'
				? (() => {
					const label = props.kind + '!';
					return <b>{label}</b>;
				})()
				: props.kind === 'b'`),
		);
	});

	it.each([
		['an element with a v- directive', `<b v-if={props.on}>{'a'}</b>`],
		['a <template>', `<template><b>{'a'}</b></template>`],
		["Vue's <Fragment>", `<Fragment><b>{'a'}</b><i>{'b'}</i></Fragment>`],
		[
			"Vue's <Fragment> after setup statements",
			`const label = 'a';
			<Fragment><b>{label}</b><i>{'b'}</i></Fragment>`,
		],
	])(
		'keeps the shared lowering for a choice beside @pending with %s as a branch',
		(_name, branch) => {
			const { code, errors } = compile(
				`import { Fragment } from 'vue';
			export function App(props: { kind: string, on: boolean }) @{
				<div>
					@try {
						@if (props.kind === 'a') {
							${branch}
						} @else {
							<>
								<i />
								<u />
							</>
						}
					} @pending {
						<s>{'wait'}</s>
					}
					@try {
						@switch (props.kind) {
							@case 'a': {
								${branch}
							}
							@default: {
								<u />
							}
						}
					} @pending {
						<s>{'wait'}</s>
					}
				</div>
			}`,
				'App.tsrx',
			);

			expect(errors).toEqual([]);
			expect(code).toMatch(/return props\.kind === 'a'\s*\?/);
			expect(code).toContain('switch (props.kind)');
			expect(code).not.toContain('instance_computed');
			expect(code).not.toMatch(/v-else|<>\{props\.kind/);
		},
	);

	it('lowers nothing for a choice beside @pending and @catch, which a boundary renders', () => {
		const { code, errors } = compile(
			`export function App(props: { kind: string }) @{
				@try {
					@switch (props.kind) {
						@case 'a': {
							const label = 'one';
							<b>{label}</b>
						}
					}
				} @pending {
					<s>{'wait'}</s>
				} @catch (e) {
					<i>{String(e)}</i>
				}
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		expect(code).not.toContain('instance_computed');
		expect(code).not.toContain('TsrxScope');
		expect(code).not.toContain('scope_content');
	});

	it("leaves the default slot of an authored element named like the compiler's Suspense", () => {
		const { code, errors } = compile(
			`import { Widget as __Suspense } from './widget';
			export function App() @{
				<__Suspense v-slots={{ default: (kind: string) => (() => {
					const kind = 'a';
					return <p>
						@switch (kind) {
							@case 'a': {
								<b>{'a'}</b>
							}
						}
					</p>;
				})() }} />
			}`,
			'App.tsrx',
		);

		expect(errors).toEqual([]);
		// Unwrapped, the inner \`const kind\` would redeclare the slot's parameter.
		expect(code).toContain('default: (kind: string) => (() => {');
		expect(code).not.toContain('_$_instance_computed');

		// The boundary's own bodies take no parameters; one that does keeps its
		// inner function.
		const boundary = compile(
			`import { Widget as __TsrxErrorBoundary } from './widget';
			export function App() @{
				<__TsrxErrorBoundary content={(kind: string) => (() => {
					const kind = 'a';
					return <p>
						@switch (kind) {
							@case 'a': {
								<b>{'a'}</b>
							}
						}
					</p>;
				})()} />
			}`,
			'App.tsrx',
		).code;
		expect(boundary).toContain('content={(kind: string) => (() => {');
	});

	it('lowers one in an object-form component setup', () => {
		const { code } = compile(
			`import { defineVaporComponent } from 'vue-jsx-vapor';
			export const Method = defineVaporComponent({
				props: ['kind'],
				setup(props: { kind: string }) {
					return <p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'method'}</b>
							}
						}
					</p>;
				},
			});
			export const Arrow = defineVaporComponent({
				setup: (props: { kind: string }) => <p>
					@switch (props.kind) {
						@case 'a': {
							<b>{'arrow'}</b>
						}
					}
				</p>,
			});
			export const Keyed = defineVaporComponent({
				['setup'](props: { kind: string }) {
					return <p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'keyed'}</b>
							}
						}
					</p>;
				},
			});
			export const Render = defineVaporComponent({
				setup(props: { kind: string }) {
					return () => <p>
						@switch (props.kind) {
							@case 'a': {
								<b>{'render'}</b>
							}
						}
					</p>;
				},
			});`,
			'App.tsrx',
		);

		expect(code).toMatch(
			/setup\(props: \{ kind: string \}\) \{\n\t\tconst _\$_case_1 = _\$_instance_computed/,
		);
		expect(code).toMatch(
			/setup: \(props: \{ kind: string \}\) => \{\n\t\tconst _\$_case_2 = _\$_instance_computed/,
		);
		expect(code).toMatch(
			/\['setup'\]\(props: \{ kind: string \}\) \{\n\t\tconst _\$_case_3 = _\$_instance_computed/,
		);
		expect(code.match(/_\$_instance_computed\(/g)).toHaveLength(3);
		// A render function setup returns runs again: its \`@switch\` keeps
		// its IIFE.
		expect(code.match(/return null;/g)).toHaveLength(1);
	});

	it('runs every lowered one in instance_computed, whatever its discriminant calls', () => {
		// The runtime makes the component current while the getter runs, so a
		// discriminant or case test that needs it lowers like any other.
		const source = `import { inject, useAttrs } from 'vue';
			import { defineVaporComponent } from 'vue-jsx-vapor';
			import { useMode, inject as lookup } from './modes';
			function watch(value: number) {
				return value;
			}
			export function Attrs() @{
				<p>
					@switch (String(useAttrs().title)) {
						@case 'T': {
							<b>{'attrs'}</b>
						}
					}
				</p>
			}
			export function Mode() @{
				<p>
					@switch (useMode()) {
						@case 'M': {
							<b>{'composable'}</b>
						}
					}
				</p>
			}
			export function Case(props: { n: number }) @{
				<p>
					@switch (props.n) {
						@case inject('one', 0): {
							<b>{'case test'}</b>
						}
					}
				</p>
			}
			export function Local(props: { n: number }) @{
				<p>
					@switch (watch(props.n) + lookup('ab')) {
						@case 3: {
							<b>{'local watch, other inject'}</b>
						}
					}
				</p>
			}
			export const Obj = defineVaporComponent({
				setup() {
					return (
						<p>
							@switch (inject('mode', 'none')) {
								@case 'M': {
									<b>{'object setup'}</b>
								}
							}
						</p>
					);
				},
			});`;
		const { code } = compile(source, 'App.tsrx');

		expect(code.match(/_\$_instance_computed\(/g)).toHaveLength(5);
		expect(code).not.toContain('return null;');
		expect(code).not.toContain('_$_vapor_computed');
		expect(code).toContain(
			"import { instance_computed as _$_instance_computed } from '@tsrx/vue/instance-computed';",
		);
		expect(compile(source, 'App.tsrx', { runtimeImports: 'direct' }).code).toContain(
			"import { instance_computed as _$_instance_computed } from '@tsrx/vue-runtime/instance-computed';",
		);
	});

	it('keeps the shared lowering for one a later authored v-else would join', () => {
		// vue-jsx-vapor joins a \`v-else\` to the \`v-if\` before it past other
		// elements, text and expressions, so it would join the cases.
		const { code } = compile(
			`export function App(props: { kind: string; on: boolean }) @{
				<div>
					<b v-if={props.on}>{'before'}</b>
					@switch (props.kind) {
						@case 'a': {
							<i>{'switch'}</i>
						}
					}
					<u>{'separator'}</u>
					{props.kind}
					<s v-else>{'else'}</s>
					@switch (props.kind) {
						@case 'a': {
							<i v-show={props.on}>{'shown'}</i>
						}
					}
					<u>{'separator'}</u>
					<s v-else-if={props.on}>{'else if'}</s>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('_$_case');
		expect(code.match(/return null;/g)).toHaveLength(2);
	});

	it('lowers one whose later authored v-else has a v-if of its own first', () => {
		const { code } = compile(
			`export function App(props: { kind: string; on: boolean }) @{
				<div>
					@switch (props.kind) {
						@case 'a': {
							<i>{'switch'}</i>
						}
					}
					<u>{'separator'}</u>
					<b v-if={props.on}>{'own if'}</b>
					<s v-else>{'else'}</s>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('return null;');
		expect(code).toContain('<i v-if=');
	});

	it('keeps the shared lowering for one a later v-else-if with an argument would join', () => {
		// vue-jsx-vapor takes \`v-else-if:arg\` as \`v-else-if\`.
		const { code } = compile(
			`export function App(props: { kind: string; on: boolean }) @{
				<div>
					<b v-if={props.on}>{'before'}</b>
					@switch (props.kind) {
						@case 'a': {
							<i>{'switch'}</i>
						}
					}
					<s v-else-if:arg={props.on}>{'else if'}</s>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('_$_case');
		expect(code.match(/return null;/g)).toHaveLength(1);
	});

	it('keeps the shared lowering for one a later v-else would join past a v-if with an argument', () => {
		// vue-jsx-vapor takes \`v-if:arg\` as part of the chain before it.
		const { code } = compile(
			`export function App(props: { kind: string; on: boolean }) @{
				<div>
					<b v-if={props.on}>{'before'}</b>
					@switch (props.kind) {
						@case 'a': {
							<i>{'switch'}</i>
						}
					}
					<u v-if:arg={props.on}>{'separator'}</u>
					<s v-else>{'else'}</s>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('_$_case');
		expect(code.match(/return null;/g)).toHaveLength(1);
	});

	it('keeps the shared lowering for one a later v-else would join past a choice', () => {
		// vue-jsx-vapor's client build joins the \`v-else\` to the choice, but
		// its server build passes over the choice and would join the cases.
		const { code } = compile(
			`export function App(props: { kind: string; on: boolean }) @{
				<div>
					<b v-if={props.on}>{'before'}</b>
					@switch (props.kind) {
						@case 'a': {
							<i>{'switch'}</i>
						}
					}
					{props.on ? <em>{'choice'}</em> : null}
					<s v-else>{'else'}</s>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('_$_case');
		expect(code.match(/return null;/g)).toHaveLength(1);
	});
});

describe('@tsrx/vue setup statements in a branch or a case', () => {
	it('renders an @if branch with setup statements through TsrxScope', () => {
		const source = `function Wrap(props: { children?: any }) @{
			<div>{props.children}</div>
		}
		export function App(props: { on: boolean; away: boolean; name: string; attrs: object; rows: { id: string; on: boolean; title: string }[] }) @{
			<div>
				@if (props.on) {
					const label = props.name + '!';
					<b>{label}</b>
				} @else if (props.away) {
					<i>{'away'}</i>
				} @else {
					const off = 'off';
					<u>{off}</u>
				}
				{props.name}
				@if (props.on) {
					<p {...props.attrs}>{'spread'}</p>
				}
				<Wrap>
					@if (props.on) {
						const label = 'slot';
						<b>{label}</b>
					}
				</Wrap>
				<ul>
					@for (const row of props.rows; key row.id) {
						@if (row.on) {
							const label = row.title + '!';
							<li>{label}</li>
						} @else {
							<li>{row.title}</li>
						}
					}
				</ul>
			</div>
		}`;
		const { code, errors } = compile(source, 'App.tsrx');

		// The branch is a component, whose setup runs its statements once each
		// time it mounts; \`v-if\` / \`v-else-if\` / \`v-else\` take it.
		expect(errors).toEqual([]);
		expect(code).toContain(
			"import { TsrxScope as __TsrxScope, scope_content as _$_scope_content } from '@tsrx/vue/scope';",
		);
		expect(flat(code)).toContain(
			flat(`<__TsrxScope v-if={props.on} __content={_$_scope_content(() => {
				const label = props.name + '!';
				return <b>{label}</b>;
			})} /><i v-else-if={props.away}>{'away'}</i><__TsrxScope v-else __content={_$_scope_content(() => {
				const off = 'off';
				return <u>{off}</u>;
			})} />{props.name}`),
		);
		// The ref a spread host element reads is a statement of its branch.
		expect(flat(code)).toMatch(
			/<__TsrxScope v-if=\{props\.on\} __content=\{_\$_scope_content\(\(\) =>\{let App__spread_props\d+; return <p \{\.\.\./,
		);
		// A component's slot output keeps the shared lowering: the component
		// could be a \`KeepAlive\`, which would match the scope's name.
		expect(flat(code)).toContain(
			flat(`<Wrap>{props.on
				? (() => {
					const label = 'slot';
					return <b>{label}</b>;
				})()
				: null}</Wrap>`),
		);
		// So does a \`VaporFor\` row, in its fragment.
		expect(flat(code)).toContain(
			flat(`{(row) => <>{row.value.on ? <__TsrxScope __content={_$_scope_content(() => {
				const label = row.value.title + '!';
				return <li>{label}</li>;
			})} /> : <li>{row.value.title}</li>}</>}`),
		);

		const direct = compile(source, 'App.tsrx', { runtimeImports: 'direct' }).code;
		expect(direct).toContain(
			"import { TsrxScope as __TsrxScope, scope_content as _$_scope_content } from '@tsrx/vue-runtime/scope';",
		);
		expect(compile_to_volar_mappings(source, 'App.tsrx').code).not.toContain('TsrxScope');
	});

	it('renders a @switch case with setup statements through TsrxScope', () => {
		const { code } = compile(
			`export function App(props: { kind: string }) @{
				<div>
					@switch (props.kind) {
						@case 'a': {
							const label = props.kind + '!';
							<b>{label}</b>
						}
						@default: {
							<i>{'other'}</i>
						}
					}
				</div>
			}`,
			'App.tsrx',
		);

		// The case takes \`v-if\` like any element case.
		expect(flat(code)).toMatch(
			/<__TsrxScope v-if=\{\(typeof _\$_case_1\.value[^]*=== 0\} __content=\{_\$_scope_content\(\(\) =>\{const label = props\.kind \+ '!'; return <b>\{label\}<\/b>;\}\)\} \/><i v-else-if=/,
		);
	});

	it('lowers a @switch in a branch, a case or a row in a setup of its own', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; kind: string; rows: { id: string; kind: string }[] }) @{
				<div>
					@if (props.on) {
						<section>
							@switch (props.kind) {
								@case 'a': {
									<b>{'branch'}</b>
								}
							}
						</section>
					}
					@if (props.on) {
						const label = 'statements';
						<section class={label}>
							@switch (props.kind) {
								@case 'a': {
									<b>{'scope'}</b>
								}
							}
						</section>
					}
					@switch (props.on) {
						@case true: {
							<section>
								@switch (props.kind) {
									@case 'a': {
										<b>{'case'}</b>
									}
								}
							</section>
						}
					}
					<ul>
						@for (const row of props.rows; key row.id) {
							<li>
								@switch (row.kind) {
									@case 'a': {
										<b>{'row'}</b>
									}
								}
							</li>
						}
					</ul>
					@switch (props.kind) {
						@case 'b': {
							const text = 'case statements';
							<section class={text}>
								@switch (props.kind) {
									@case 'b': {
										<b>{'case switch'}</b>
									}
								}
							</section>
						}
					}
					@if (props.on) {
						<section>
							@if (props.kind) {
								<em>
									@switch (props.kind) {
										@case 'a': {
											<b>{'inner branch'}</b>
										}
									}
								</em>
							}
						</section>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toMatch(/\{\(\(\) => \{\s*switch/);
		// A case's scope declares the \`computed\` of a \`@switch\` it renders.
		expect(flat(code)).toMatch(
			/__content=\{_\$_scope_content\(\(\) =>\{const text = 'case statements'; const _\$_case_\d+ = _\$_instance_computed\(/,
		);
		// Only the inner branch of two needs a scope.
		expect(flat(code)).toMatch(
			/<section v-if=\{props\.on\}><__TsrxScope v-if=\{props\.kind\} __content=/,
		);
		// A branch element becomes a scope that declares the \`computed\`.
		expect(flat(code)).toMatch(
			/<__TsrxScope v-if=\{props\.on\} __content=\{_\$_scope_content\(\(\) =>\{const _\$_case_\d+ = _\$_instance_computed\([^]*\}\); return <section><b v-if=/,
		);
		// So does a scope's content, and a case element.
		expect(flat(code)).toMatch(
			/__content=\{_\$_scope_content\(\(\) =>\{const label = 'statements'; const _\$_case_\d+ = _\$_instance_computed\(/,
		);
		expect(flat(code)).toMatch(
			/=== 0\} __content=\{_\$_scope_content\(\(\) =>\{const _\$_case_\d+ = _\$_instance_computed\([^]*\}\); return <section><b v-if=/,
		);
		// A \`VaporFor\` row's slot runs once per row.
		expect(flat(code)).toMatch(
			/\{\(row\) =>\{const _\$_case_\d+ = _\$_instance_computed\([^]*switch \(row\.value\.kind\)[^]*return <li><b v-if=/,
		);
	});

	it('renders a statement branch through TsrxScope in a keyed host element or one with v-if', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; name: string }) @{
				<div>
					<p key="fixed">
						@if (props.on) {
							const label = props.name;
							<b>{label}</b>
						}
					</p>
					<p v-if={props.on}>
						@if (props.on) {
							const label = props.name;
							<i>{label}</i>
						}
					</p>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code.match(/<__TsrxScope v-if=\{props\.on\}/g)).toHaveLength(2);
	});

	it.each([
		['useSlots', 'useSlots()'],
		['useAttrs', 'useAttrs()'],
		['useModel', "useModel(props, 'modelValue')"],
		['useTemplateRef', "useTemplateRef('field')"],
		['useCssModule', 'useCssModule()'],
		['useVaporCssVars', "useVaporCssVars(() => ({ shade: 'red' }))"],
		['useHost', 'useHost()'],
		['useShadowRoot', 'useShadowRoot()'],
		['useInstanceOption', "useInstanceOption('type')"],
		['getCurrentInstance', 'getCurrentInstance()'],
		['resolveComponent', "resolveComponent('Local')"],
		['resolveDynamicComponent', "resolveDynamicComponent('Local')"],
		['resolveDirective', "resolveDirective('mark')"],
		['onErrorCaptured', 'onErrorCaptured(() => false)'],
		['createComponent', "createComponent('Local')"],
		['createDynamicComponent', "createDynamicComponent(() => 'Local')"],
		['createSlot', "createSlot('default')"],
		['createTemplateRefSetter', 'createTemplateRefSetter()'],
		['setStaticTemplateRef', "setStaticTemplateRef(null, 'field')"],
		['setTemplateRefBinding', "setTemplateRefBinding(null, () => 'field')"],
		['setCurrentInstance', 'setCurrentInstance(null)'],
		['createPlainElement', "createPlainElement('b')"],
		['h', "h('Local')"],
		['useProps', 'useProps()'],
		['useFullProps', 'useFullProps()'],
		['defineExpose', 'defineExpose({ focus() {} })'],
		['a member useAttrs', 'Vue.useAttrs()'],
		['a computed member useAttrs', "Vue['useAttrs']()"],
		['a template literal member useAttrs', 'Vue[`useAttrs`]()'],
		['a cast useAttrs', '(Vue.useAttrs as () => unknown)()'],
		['a non-null useAttrs', 'useAttrs!()'],
		['an optional useAttrs', 'Vue.useAttrs?.()'],
		['a cast computed member useAttrs', "Vue[('useAttrs' as const)]()"],
		['a sequence useAttrs', '(0, Vue.useAttrs)()'],
		['a read of currentInstance', 'Vue.currentInstance'],
		['a computed read of currentInstance', "Vue['currentInstance']"],
		['a tagged template useAttrs', 'useAttrs``'],
		['a member tagged template useAttrs', 'Vue.useAttrs``'],
		['a new useAttrs', 'new (useAttrs as any)()'],
	])('keeps the shared lowering for a branch that calls %s', (_name, call) => {
		// It acts on the component calling it, which a scope would replace.
		const { code } = compile(
			`import * as Vue from 'vue';
			export function App(props: { on: boolean; modelValue: string }) @{
				<div>
					@if (props.on) {
						const value = ${call};
						<b>{String(value)}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
		expect(code).toMatch(/\{props\.on\s*\? \(\(\) => \{/);
	});

	// What the module declares around the branches below: owner functions under
	// other names, functions of its own that call them, and look-alikes.
	const owner_module = `import * as Vue from 'vue';
		import { useAttrs, useSlots as slotsAlias, onMounted } from 'vue';
		import { useAttrs as attrs, getCurrentInstance as instance } from 'vue';
		import { inject as useHost } from 'vue';
		import { defineVaporComponent, useProps as vaporProps, h } from 'vue-jsx-vapor';
		import { helper } from './helper';
		import { h as hash } from './hash';
		const { useSlots: destructured } = Vue;
		const { ref: plainRef } = Vue;
		const stored = useAttrs;
		const bound = useAttrs.bind(null);
		let assigned = () => ({});
		assigned = useAttrs;
		const holder: { attrs?: unknown } = {};
		holder.attrs = useAttrs;
		function useField() { return useAttrs(); }
		const useArrow = () => useSlots();
		function useOuter() { return useField(); }
		function useLater() { return useHoisted(); }
		const api = { attrs: () => useAttrs() };
		const fns = [useAttrs];
		function ping(n: number): unknown { return n > 0 ? pong(n - 1) : useAttrs(); }
		function pong(n: number): unknown { return ping(n); }
		function renderSlot() { return <slot />; }
		class Controller { attrs = useAttrs(); }
		const double = (value: number) => value * 2;
		const factory = { h: () => 1, createComponent: () => 2 };
		const currentInstance = 1;
		function walk(n: number): number { return n > 0 ? walk(n - 1) : 0; }
		function Card() @{ const a = useAttrs(); <i>{String(a.title)}</i> }
		function useTheme() { return Vue.inject('theme'); }
		const reactiveApi = Vue.reactive({ useAttrs });
		const heldRef = Vue.shallowRef(useAttrs);
		const nestedApi = { nested: {} as any };
		nestedApi.nested.useAttrs = useAttrs;
		const aliasApi: any = {};
		const aliasOf = aliasApi;
		aliasOf.useAttrs = useAttrs;
		const assignedApi: any = {};
		Object.assign(assignedApi, { useAttrs });
		const pushed: any[] = [];
		pushed.push({ useAttrs });
		var redeclared = Vue.useAttrs;
		var redeclared: any;
		const [, holeAttrs] = [null, useAttrs];
		const getterApi = { get attrs() { return useAttrs(); } };
		class GetterController { get attrs() { return useAttrs(); } }
		const getterController = new GetterController();
		class BaseController { attrs = useAttrs(); }
		class ChildController extends BaseController {}
		const nowApi = { attrs: useAttrs, now: () => 42 };
		export const exported = { h: () => ({}) };
		const heldArrow = Vue.shallowRef(() => useAttrs());
		const rect = Vue.reactive({ h: 12 });
		const tools = { h: (n: number) => n * 2 };
		const instanceGetter = { get currentInstance() { return attrs().title; } };
		const useCssModule = Vue.inject;
		const nestedRead: any = { nested: {} };
		nestedRead.nested.read = attrs;
		const assignedRead: any = {};
		({ fn: assignedRead.read } = { fn: attrs });
		class Reader { label = 'ok'; read() { return attrs(); } }
		const reader = new Reader();
		function makeReader() { return attrs; }
		const madeReader = makeReader();
		const useSlots2 = () => madeReader();
		let instanceHolder = { get title() { return attrs().title; } };
		declare const useHost2: () => any;
		class Context { static get title() { return attrs().title; } }
		const configured = { get title() { return attrs().title; } };
		const titlesIter = { *[Symbol.iterator]() { yield attrs().title; } };
		const handedOn = attrs(useField as any);
		const titleComputed = Vue.computed(() => attrs().title);
		const { ref: refBesideRest, ...vueRest } = Vue;
		const namespaceBox = { Vue };
		declare const GlobalVue: any;
		function readGlobal() { return GlobalVue.useAttrs(); }
		let reassignedVue: any = Vue;
		reassignedVue = { read: Vue.useAttrs };
		const pushedFns: any[] = [];
		pushedFns.push(attrs);
		const { read: defaultRead = attrs } = (globalThis as any).options ?? {};
		const VueAlias = Vue;
		let LaterContext: any;
		LaterContext = class { static get title() { return attrs().title; } };
		const doubleHeight = (h: number) => h * 2;
		let nonNullAssigned: (() => any) | undefined = () => null;
		nonNullAssigned! = attrs;
		let readLater: any = () => null;
		readLater! = attrs;
		let reassignedGetter: any = {};
		reassignedGetter = { get title() { return attrs().title; } };
		const labels = { get title() { return attrs().title; } };
		const titleKey = 'title';
		const computedKey = { get [titleKey]() { return attrs().title; } };
		let setTitle: unknown;
		const setterModel = { set title(next: unknown) { setTitle = attrs().title; } };
		class BaseContext { static get title() { return attrs().title; } }
		class PageContext extends BaseContext {}
		const field = {
			get title() { return 1; },
			set title(value: unknown) { attrs(); },
		};
		var redeclaredGetter: any;
		var redeclaredGetter = { get title() { return attrs().title; } };
		const instanceBox: any = {};
		Object.defineProperty(instanceBox, 'currentInstance', { get: () => (Vue as any).currentInstance });
		function getReader() { return Vue.useAttrs; }
		const { h: twice } = tools;
		const Model = defineVaporComponent((props: { modelValue?: string }) => @{
			const model = Vue.useModel(props, 'modelValue');
			<i>{String(model.value)}</i>
		});`;
	const owner_module_end = `function useHoisted() { return useSlots(); }`;

	it.each([
		['an aliased import', 'attrs()'],
		["vue-jsx-vapor's useProps aliased", 'vaporProps()'],
		['getCurrentInstance aliased', 'instance()'],
		["a renamed destructure of Vue's namespace", 'destructured()'],
		[
			'a renamed destructure in the branch',
			'(() => { const { useAttrs: own } = Vue; return own(); })()',
		],
		['a stored owner function', 'stored()'],
		['a bound owner function', 'bound()'],
		['a reassigned binding', 'assigned()'],
		['a property assigned an owner function', '(holder.attrs as any)()'],
		['useAttrs.call', 'useAttrs.call(null)'],
		['an owner function in an array', '[useAttrs][0]()'],
		['an array of owner functions', 'fns[0]()'],
		['a function of the module that calls one', 'useField()'],
		['an arrow function of the module that calls one', 'useArrow()'],
		['a function that calls such a function', 'useOuter()'],
		['a function declared after the component', 'useLater()'],
		['two functions that call each other', 'pong(1)'],
		['a method that calls one', 'api.attrs()'],
		['a function handed to a call', '[1].map(useField)'],
		['a function that renders a <slot>', 'renderSlot()'],
		['a class whose field calls one', 'new Controller()'],
		['a function of the branch that calls one', '(() => attrs())()'],
		// An argument can't be seen, so a parameter counts by name, as before.
		['a parameter named h', '((h: (n: number) => number) => h(1))(double)'],
		['a catch parameter named h', '(() => { try { return 1; } catch (h: any) { return h(); } })()'],
		['a namespace handed to a parameter', '((ns: typeof Vue) => ns.useAttrs())(Vue)'],
		[
			'a namespace caught as an error',
			'(() => { try { throw Vue; } catch (ns: any) { return ns.useAttrs(); } })()',
		],
		// A member named like one counts unless nothing can have changed it.
		['an owner function in a reactive object', 'reactiveApi.useAttrs()'],
		['an owner function in a shallowRef', 'heldRef.value()'],
		['an owner function assigned to a nested member', 'nestedApi.nested.useAttrs()'],
		['an owner function assigned through an alias', 'aliasApi.useAttrs()'],
		['an owner function copied in by Object.assign', 'assignedApi.useAttrs()'],
		['an owner function pushed into an array', 'pushed[0].useAttrs()'],
		['a var declared again without a value', 'redeclared()'],
		['an array pattern with a hole', 'holeAttrs()'],
		['a getter that calls one', 'getterApi.attrs'],
		['a class getter that calls one', 'getterController.attrs'],
		['a class whose base class calls one', 'new ChildController()'],
		// A member named like one may be one, as before: the object's members
		// can't be proven plain, and a prop is the parent's value, which can be
		// Vue's \`useModel\`.
		['a member named h', 'factory.h()'],
		['a member named createComponent', 'factory.createComponent()'],
		['a plain method beside an owner function', 'nowApi.now()'],
		['a prop named useModel', '(props as any).useModel?.()'],
		['a prop named h', '(props as any).h()'],
		// Writes the seal check can't miss.
		[
			"currentInstance destructured from Vue's namespace",
			'(() => { const { currentInstance: own } = Vue as any; return own; })()',
		],
		['a function literal held by a shallowRef', 'heldArrow.value()'],
		["a plain object's currentInstance", 'instanceBox.currentInstance'],
		['a static getter of a class', 'Context.title'],
		['a getter of a let object', 'instanceHolder.title'],
		[
			"currentInstance destructured from what can't be seen",
			'(() => { const { currentInstance: own } = (globalThis as any).Vue; return own; })()',
		],
		[
			'a getter named currentInstance, destructured',
			'(() => { const { currentInstance: own } = instanceGetter; return own; })()',
		],
		// A binding of the module named like one counts by name, as before,
		// unless its value visibly can't hide one: a function that calls
		// something the compiler can't see might.
		['a spread of an object with a getter that calls one', '({ ...configured }).title'],
		[
			'a binding assigned through a non-null assertion',
			'(() => { const h = nonNullAssigned!; return h(); })()',
		],
		['a binding of another name assigned through a non-null assertion', 'readLater()'],
		[
			"typeof a member of Vue's namespace with a computed key that calls one",
			'typeof (Vue as any)[attrs().title]',
		],
		['a getter of an object literal assigned later', 'reassignedGetter.title'],
		['a getter read by a computed key', '(labels as any)[(props as any).field]'],
		['a getter defined with a computed key', 'computedKey.title'],
		[
			'a setter written by a destructuring assignment',
			"(() => { ({ title: setterModel.title } = { title: 'x' }); return setTitle; })()",
		],
		["a base class's static getter", 'PageContext.title'],
		['a setter that calls one, written', "(() => { field.title = 'x'; return 1; })()"],
		[
			'a rest of an object with a getter that calls one',
			'(() => { const { ...copy } = configured; return copy.title; })()',
		],
		['a getter of an object a var is declared again with', 'redeclaredGetter.title'],
		['an ambient declaration named like one', '(() => { const h = useHost2; return h(); })()'],
		// A Vue function other than these, under one of their names, as before.
		["a function of Vue's imported under an owner function's name", "useHost('theme')"],
		[
			"a function of Vue's namespace stored under an owner function's name",
			"useCssModule('theme')",
		],
		['a nested member assigned an owner function', 'nestedRead.nested.read()'],
		['a member assigned by destructuring', 'assignedRead.read()'],
		["a function that returns Vue's useAttrs", '(getReader() as any)()'],
		// A function handed to a call may be called there.
		[
			'the binding of a for…of',
			'(() => { let last: unknown; for (const own of fns) last = own(); return last; })()',
		],
		// What holds owner code counts wherever it's read, even only as a value.
		['a function that calls one, read as a value', 'useField'],
		['what an owner call returned, given one as an argument', 'handedOn'],
		['currentInstance read by a computed key', "(namespaceBox.Vue as any)['currentInstance']"],
		['an owner function pushed by a method', 'pushedFns[0]()'],
		["a pattern's default", 'defaultRead()'],
		['a function calling an owner member of a global namespace', 'readGlobal()'],
		["a let given Vue's namespace, then an object holding one", 'reassignedVue.read()'],
		["the rest of Vue's namespace", '(vueRest as any)[(props as any).key]()'],
		['a computed whose getter calls one', 'titleComputed.value'],
		['a class assigned after its declaration', 'LaterContext.title'],
		['what a function that returns one returned', 'madeReader()'],
		[
			'a getter read by the destructuring pattern of a for…of head',
			'(() => { let last: unknown; for (const { title } of [configured]) last = title; return last; })()',
		],
		["typeof a member of Vue's namespace", 'typeof Vue.useHost'],
		// Counted by name, as on main: a binding of the module's own, or a prop.
		['a binding of the branch named h', '(() => { const h = double; return h(1); })()'],
		['a binding named currentInstance', 'currentInstance + 1'],
		['a prop named currentInstance', "(props as any).currentInstance + ''"],
		// A member of what holds owner code may run a getter or a setter of it.
		['a plain field of an instance whose method calls one', 'reader.label'],
		['a getter destructured', '(() => { const { title } = configured; return title; })()'],
		[
			'a spread of an object with a getter, kept whole',
			'(() => { const copy = { ...configured }; return 1; })()',
		],
		[
			'an iterator that calls one, run by for…of',
			'(() => { let last: unknown; for (const item of titlesIter) last = item; return last; })()',
		],
		[
			'an iterator that calls one, run by array destructuring',
			'(() => { const [first] = titlesIter; return first; })()',
		],
		['a getter whose setter calls one, read', 'field.title'],
	])(
		'keeps the shared lowering for a branch that reaches an owner call through %s',
		(_name, call) => {
			// \`reads_owner\` resolves the name through the module's bindings.
			const { code } = compile(
				`${owner_module}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = ${call};
						<b>{value}</b>
					}
				</div>
			}
			${owner_module_end}`,
				'App.tsrx',
			);

			expect(code).not.toContain('<__TsrxScope ');
			expect(code).toMatch(/\{props\.on\s*\? \(\(\) => \{/);
		},
	);

	it.each([
		["a plain member of Vue's namespace", 'Vue.ref(0)', ''],
		["a plain function destructured from Vue's namespace", 'plainRef(0)', ''],
		["a plain function destructured from Vue's namespace beside the rest", 'refBesideRest(0)', ''],
		["a plain member of a constant given Vue's namespace", 'VueAlias.ref(0)', ''],
		['a component made by defineVaporComponent, handed to a call', 'String(Model)', ''],
		['a recursive function', 'walk(2)', ''],
		['a function whose parameter is named h', 'doubleHeight(2)', ''],
		['a plain member read named h', 'rect.h', ''],
		['a component read as a value', 'props.on ? Card : null', ''],
		['a component handed to a call', 'String(Card)', ''],
		['a parameter named h that is never called', '[1].map((h: number) => 1)', ''],
		['a function that calls inject', 'useTheme()', ''],
		['an import from another module', 'helper()', ''],
		["another module's h imported under another name", "hash('x')", ''],
		['the type of currentInstance', 'null as typeof currentInstance | null', ''],
	])('renders a branch that reads %s through TsrxScope', (_name, call, attributes) => {
		const { code } = compile(
			`${owner_module}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = ${call};
						<b${attributes}>{value}</b>
					}
				</div>
			}
			${owner_module_end}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it('keeps the shared lowering for each branch that reaches an owner call through a cycle', () => {
		// Working out \`first\` meets it again in \`second\`, which counts as
		// plain only until \`first\` comes out as an owner call.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			function first(n: number): unknown { return n > 0 ? second(n - 1) : useAttrs(); }
			function second(n: number): unknown { return first(n); }
			export function App(props: { on: boolean; off: boolean }) @{
				<div>
					@if (props.on) {
						const value = first(1);
						<b>{String(value)}</b>
					}
					@if (props.off) {
						const value = second(1);
						<i>{String(value)}</i>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering for a branch whose binding comes out of a cycle as an owner function', () => {
		// \`b\` is first worked out while \`a\` is, as a value of another module;
		// once \`a\` turns out to be \`useAttrs\`, \`b\` is worked out again.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			import { fallback } from './other';
			let a: any;
			let b: any = a || fallback;
			a = b;
			a = useAttrs;
			b = a;
			export function App(props: { on: boolean; off: boolean }) @{
				<div>
					@if (props.on) {
						const x = a();
						<b>{x.title}</b>
					}
					@if (props.off) {
						const x = b();
						<i>{x.title}</i>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering for a branch that calls into a cycle another function finished', () => {
		// Working out \`a\` meets it again in \`b\`, which counts as plain until
		// \`a\` comes out as a wrapper; \`b\` is then worked out again for \`read\`.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			function a(): unknown { return b() ?? useAttrs(); }
			function b(): unknown { return a(); }
			function read() { const kept = [a]; return [kept, b()]; }
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = read();
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("keeps the shared lowering for a host element's handler read from a getter that calls an owner function", () => {
		// The element reads \`handlers.click\` as it renders.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			export let seen: unknown;
			const handlers = { get click() { seen = useAttrs().title; return () => {}; } };
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = 1;
						<button onClick={handlers.click}>{value}</button>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it.each([
		['h', false],
		['reader', true],
	])('calls a function named %s taken from what useAttrs() returned in setup', (name, scoped) => {
		// What \`useAttrs()\` returned belongs to the component, so only the name
		// counts: \`h()\` does, as on main. A function the parent passes through
		// the attributes can't be followed (a documented limit).
		const { code } = compile(
			`import { useAttrs } from 'vue';
			export function App(props: { on: boolean }) @{
				const ${name} = useAttrs().reader as () => { title?: string };
				<div>
					@if (props.on) {
						const value = ${name}().title;
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		if (scoped) expect(code).toContain('<__TsrxScope v-if={props.on} ');
		else expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering, without a stack overflow, for a long chain of plain bindings', () => {
		// A local \`h\` counts by name, as on main; the 2,000 plain bindings it's
		// given through compile without a stack overflow.
		const names = Array.from({ length: 2001 }, (_, index) => `f${index}`);
		const { code } = compile(
			`const f0 = (n: number) => n * 2;
			${names
				.slice(1)
				.map((name, index) => `const ${name} = f${index};`)
				.join('\n')}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						${names.map((name) => `${name}(1);`).join('\n')}
						const h = f2000;
						const value = h(2);
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering for a branch that reads the end of a long chain of bindings', () => {
		const chain = Array.from({ length: 2000 }, (_, index) => `const f${index + 1} = f${index};`);
		const { code } = compile(
			`import { useAttrs } from 'vue';
			const f0 = useAttrs;
			${chain.join('\n')}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = f2000();
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('compiles a branch whose functions nest too deep for the stack', () => {
		// A hundred functions, each returning the next one's result plus three
		// hundred ones: the pass walks each once, without overflowing the stack.
		const functions = Array.from(
			{ length: 100 },
			(_, index) =>
				`function f${index}() { return ${index === 99 ? '0' : `f${index + 1}()`}${'+1'.repeat(300)}; }`,
		).join('\n');
		const source = `${functions}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = f0();
						<b>{value}</b>
					}
				</div>
			}`;

		expect(() => compile(source, 'App.tsrx')).not.toThrow();
	});

	it("keeps the shared lowering for a template helper's parameter named like an owner function", () => {
		// Only a component's first parameter is its props: a helper's can be
		// Vue's useAttrs.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			function renderCell(useAttrs: any) @{
				<div>
					@if (true) {
						const value = useAttrs().title;
						<b>{value}</b>
					}
				</div>
			}
			export function App() @{
				<main>{renderCell(useAttrs)}</main>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("renders a branch that reads a plain member of Vue's namespace imported as h through TsrxScope", () => {
		const { code } = compile(
			`import * as h from 'vue';
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = h.ref(0);
						<b>{value.value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it('keeps the shared lowering for a branch that reads what a function that calls one returned', () => {
		// What \`useTitle()\` returned could hold owner code.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			function useTitle() { return String(useAttrs().title); }
			export function App(props: { on: boolean }) @{
				const title = useTitle();
				<div>
					@if (props.on) {
						const label = title.toUpperCase();
						<b>{label}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('renders a branch through TsrxScope, quickly, whose twelve functions all call each other', () => {
		const names = Array.from({ length: 12 }, (_, index) => `f${index}`);
		const functions = names
			.map(
				(name) =>
					`function ${name}(n: number): number { return n > 0 ? ${names
						.filter((other) => other !== name)
						.map((other) => `${other}(n - 1)`)
						.join(' + ')} : 0; }`,
			)
			.join('\n');
		const started = performance.now();
		const { code } = compile(
			`${functions}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = f0(2);
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
		expect(performance.now() - started).toBeLessThan(5000);
	});

	it("keeps the shared lowering for a host element's handler that calls an owner function", () => {
		// A function ref, a directive or a mount hook can dispatch the event as
		// the branch mounts, under the branch's instance.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			export let seen: unknown;
			export function App(props: { on: boolean }) @{
				<main>
					@if (props.on) {
						const value = 1;
						<div>
							<input
								onFocus={() => { seen = useAttrs().title; }}
								ref={(el: HTMLInputElement | null) => el?.dispatchEvent(new Event('focus'))}
							/>
							<b>{value}</b>
						</div>
					}
				</main>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("keeps the shared lowering for a component's on… hook that calls an owner function", () => {
		// VaporTransition runs its hooks as the branch's element mounts, under
		// the branch's instance.
		const { code } = compile(
			`import { ref, VaporTransition, useAttrs } from 'vue';
			export const show = ref(false);
			export let title: unknown;
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const n = 1;
						<VaporTransition css={false} onBeforeEnter={() => { title = useAttrs().title; }}>
							<b v-if={show.value}>{n}</b>
						</VaporTransition>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering for a case or a row branch that calls an aliased useAttrs', () => {
		const { code } = compile(
			`import { useAttrs as attrs } from 'vue';
			export function App(props: { items: { id: string; on: boolean }[]; kind: number }) @{
				<div>
					<ul>
						@for (const item of props.items; key item.id) {
							@if (item.on) {
								const own = attrs();
								<li>{String(own.title)}</li>
							}
						}
					</ul>
					<p>
						@switch (props.kind) {
							@case 1: {
								const own = attrs();
								<b>{String(own.title)}</b>
							}
							@default: {
								<i>{'other'}</i>
							}
						}
					</p>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
		expect(code).not.toContain('_$_case');
		expect(code).toMatch(/\{item\.value\.on\s*\? \(\(\) => \{/);
	});

	it.each([
		[
			"hands an owner member of Vue's namespace to a call",
			'(globalThis as any).use(Vue.useAttrs);',
		],
	])('keeps the shared lowering for a branch statement that %s', (_name, statement) => {
		const { code } = compile(
			`import * as Vue from 'vue';
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						${statement}
						const value = 1;
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it('keeps the shared lowering for a global named like an owner function, read or stored', () => {
		// An auto-import fills the global in.
		const { code } = compile(
			`const read = useSlots;
			export function Stored(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const own = read();
						<b>{String(own)}</b>
					}
				</div>
			}
			export function Read(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						(globalThis as any).use(useSlots);
						const value = 1;
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("keeps the shared lowering for a branch that calls a component's parameter defaulting to one", () => {
		const { code } = compile(
			`import { useAttrs } from 'vue';
			export function App({ on, read = useAttrs }: { on: boolean; read?: () => any }) @{
				<div>
					@if (on) {
						const own = read();
						<b>{String(own.title)}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it.each([
		['useAttrs()', 'const own = useAttrs();', 'own.title'],
		['useSlots()', 'const own = useSlots();', 'Object.keys(own).join()'],
		['useModel()', "const own = useModel(props as any, 'modelValue');", 'own.value'],
		['getCurrentInstance()', 'const own = getCurrentInstance();', 'own?.uid'],
		["useAttrs() of Vue's namespace", 'const own = Vue.useAttrs();', 'own.title'],
		['an aliased useAttrs()', 'const own = attrsAlias();', 'own.title'],
		[
			"useAttrs() destructured from Vue's namespace",
			'const { useAttrs: fromVue } = Vue;\nconst own = fromVue();',
			'own.title',
		],
		[
			"useAttrs() taken from Vue's namespace",
			'const read = Vue.useAttrs;\nconst own = read();',
			'own.title',
		],
		[
			'a global useSlots(), as an auto-import fills in',
			'const own = (useSlots as any)();',
			'Object.keys(own).join()',
		],
	])(
		"renders a branch that reads what %s returned in its component's setup through TsrxScope",
		(_name, setup, read) => {
			// Vue's owner function got the component where it ran; what it returned
			// calls no owner function later.
			const { code } = compile(
				`${setup.includes('(useSlots as any)') ? '' : "import { useAttrs, useSlots, useModel, getCurrentInstance } from 'vue';\nimport * as Vue from 'vue';\nimport { useAttrs as attrsAlias } from 'vue';\n"}export function App(props: { on: boolean }) @{
				${setup}
				<div>
					@if (props.on) {
						const value = ${read};
						<b>{String(value)}</b>
					}
				</div>
			}`,
				'App.tsrx',
			);

			expect(code).toContain('<__TsrxScope v-if={props.on} ');
		},
	);

	it('renders a branch through TsrxScope that reads a component as a value, whatever the component calls', () => {
		const { code } = compile(
			`import { useAttrs } from 'vue';
			import { defineVaporComponent } from 'vue-jsx-vapor';
			function Plain() { const attrs = useAttrs(); return <input title={attrs.title as string} />; }
			const Defined = defineVaporComponent(() => { const attrs = useAttrs(); return <i title={attrs.title as string} />; });
			export function App(props: { on: boolean; plain: boolean }) @{
				<div>
					@if (props.on) {
						const Shown = props.plain ? Plain : Defined;
						<Shown />
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it.each([
		['a lowercase binding', 'const card = defineVaporComponent', 'card'],
		['an object', 'const views = { card: defineVaporComponent', 'views.card'],
	])(
		'renders a branch through TsrxScope that reads a component made by defineVaporComponent in %s',
		(_name, declare, read) => {
			const { code } = compile(
				`import { useAttrs } from 'vue';
			import { defineVaporComponent } from 'vue-jsx-vapor';
			${declare}(() => { const attrs = useAttrs(); return <b>{String(attrs.title)}</b>; })${declare.includes('{ card') ? ' }' : ''};
			export function App(props: { on: boolean; name: string }) @{
				<p>
					@if (props.on) {
						const Card = ${read};
						<Card title="child" />
					}
					{props.name}
				</p>
			}`,
				'App.tsrx',
			);

			expect(code).toContain('<__TsrxScope v-if={props.on} ');
		},
	);

	it.each([
		['resolveDirective', 'resolveDirective'],
		['resolveDirective imported under another name', 'resolveDirective as findDirective'],
	])(
		'keeps the shared lowering for a branch that applies a directive %s returned',
		(_name, specifier) => {
			// The directive can be the module's own code, which runs where it's applied.
			const call = specifier.includes(' as ') ? 'findDirective' : 'resolveDirective';
			const { code } = compile(
				`import { useAttrs, ${specifier}, withVaporDirectives } from 'vue';
			function paint(el: HTMLElement) { el.textContent = String(useAttrs().title ?? 'missing'); }
			export function App(props: { on: boolean }) @{
				const paintTitle = ${call}('paint');
				<div>
					@if (props.on) {
						const el = <b />;
						withVaporDirectives(el as any, [[paintTitle as any]]);
						<span>{el}</span>
					}
				</div>
			}`,
				'App.tsrx',
			);

			expect(code).not.toContain('<__TsrxScope ');
		},
	);

	it.each([
		[
			'maps them with a helper that calls an owner function',
			'const rows = props.items.map(rowLabel);',
			'rows.join()',
		],
		[
			'filters them with what useAttrs() returned',
			'const attrs = useAttrs();\nconst shown = props.items.filter((item) => item !== attrs.skip);',
			'shown.join()',
		],
		['renders them with a string ref', '', 'props.items.map((item) => <li ref="rows">{item}</li>)'],
		[
			'stores what it maps into the new array',
			"const labels = props.items.map((item) => item + String(useAttrs().suffix ?? '')).splice(0, 3);",
			'labels.join()',
		],
	])(
		'renders a branch that reads props through TsrxScope beside a component that %s',
		(_name, setup, list) => {
			// Only a storing method (\`push\`, \`set\`, \`add\`…) writes what it's given
			// into the binding it's called on.
			const { code } = compile(
				`import { useAttrs } from 'vue';
			function rowLabel(item: string) { return item + String(useAttrs().suffix ?? ''); }
			export function App(props: { on: boolean; items: string[]; name: string }) @{
				${setup}
				<div>
					<span>{${list}}</span>
					<p>
						@if (props.on) {
							const label = props.name + '!';
							<b>{label}</b>
						}
						{props.name}
					</p>
				</div>
			}`,
				'App.tsrx',
			);

			expect(code).toContain('<__TsrxScope v-if={props.on} ');
		},
	);

	it('renders a branch through TsrxScope that reads an arrow-function component as a value', () => {
		const { code } = compile(
			`import { useAttrs } from 'vue';
			const Card = () => { const attrs = useAttrs(); return <i title={attrs.title as string} />; };
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const Shown = props.on ? Card : null;
						<b>{Shown ? 'card' : ''}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it("renders a branch through TsrxScope that reads a defineComponent value whose options' functions call one", () => {
		// \`setup\` behind a cast and \`computed\` nested in the options are the
		// component's own code, which runs under its instance.
		const { code } = compile(
			`import { defineComponent, useAttrs } from 'vue';
			const views = {
				card: defineComponent({
					setup: (() => { const attrs = useAttrs(); return () => null; }) as any,
					render: (globalThis as any).flag ? () => useAttrs().title : null,
					mounted: (globalThis as any).hook ?? (() => useAttrs()),
					computed: { title() { return String(useAttrs().title); } },
				}),
			};
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const Shown = views.card;
						<Shown />
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it('renders a branch through TsrxScope that reads a component held as a function in an object', () => {
		// The component's own code runs under its instance, wherever it sits.
		const { code } = compile(
			`import { useAttrs } from 'vue';
			const api = { Read: () => { const attrs = useAttrs(); return <i title={attrs.title as string} />; } };
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const Shown = api.Read;
						<Shown />
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it.each([
		[
			"Vue's defineComponent, given options built with useAttrs()",
			"import { defineComponent } from 'vue';",
			'const View = defineComponent({ name: String(useAttrs().title), setup: () => () => null });\nconst value = View.name;',
		],
		[
			'a function of the module named defineComponent',
			'function defineComponent<T>(make: T) { return make; }',
			'const read = defineComponent(() => useAttrs());\nconst value = read().title;',
		],
		[
			"Vue's defineComponent, given options built by a function called on the spot",
			"import { defineComponent } from 'vue';",
			"const View = defineComponent({ name: (() => String(useAttrs().title))(), props: ['a'].map((key) => key + String(useAttrs().title)) });\nconst value = View.name;",
		],
		[
			'a member named defineComponent of an object of the module',
			'const kit = { defineComponent: <T,>(make: T) => make };',
			'const read = kit.defineComponent(() => useAttrs());\nconst value = read().title;',
		],
		[
			'a function named like a component, behind a cast',
			'const Read = (() => { const attrs = useAttrs(); return <b>{String(attrs.title)}</b>; }) as () => any;',
			'const value = Read();',
		],
		[
			'a function named like a component, whose own name is not',
			'const Read = function read() { const attrs = useAttrs(); return <b>{String(attrs.title)}</b>; };',
			'const value = Read();',
		],
		[
			'a component binding given an owner function later',
			"import { defineComponent } from 'vue';\nlet Read: any = defineComponent(() => () => null);\nRead = useAttrs;",
			'const value = Read();',
		],
	])(
		'keeps the shared lowering for a branch that reaches an owner call through %s',
		(_name, module, statements) => {
			const { code } = compile(
				`import { useAttrs } from 'vue';
			${module}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						${statements}
						<b>{String(value)}</b>
					}
				</div>
			}`,
				'App.tsrx',
			);

			expect(code).not.toContain('<__TsrxScope ');
		},
	);

	it('checks a component once, whatever reaches it', () => {
		// Eight thousand owner functions read in one plain-function component.
		const count = 8000;
		const declarations = Array.from({ length: count }, (_, index) => `const t${index} = useAttrs;`);
		const reads = Array.from({ length: count }, (_, index) => `t${index};`);
		const started = performance.now();
		const { code } = compile(
			`import { useAttrs } from 'vue';
			${declarations.join('\n')}
			function Card() { ${reads.join(' ')} return <b />; }
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = 1;
						<b>{value}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
		expect(performance.now() - started).toBeLessThan(5000);
	});

	it("keeps the shared lowering for a branch that calls one imported from a file of Vue's package", () => {
		const { code } = compile(
			`import { useAttrs as read } from 'vue/dist/vue.runtime-with-vapor.esm-browser.js';
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const own = read();
						<b>{String(own.title)}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("keeps the shared lowering for a row branch that calls the row's item, an owner function", () => {
		// The row's item comes from the items: an array of owner functions.
		const { code } = compile(
			`import { useAttrs as attrs, useSlots as slots } from 'vue';
			const readers = [attrs, slots];
			export function App(props: { on: boolean }) @{
				<ul>
					@for (const read of readers) {
						<li>
							@if (props.on) {
								const own = read();
								<b>{String(own)}</b>
							}
						</li>
					}
				</ul>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
	});

	it("leaves no trace of a branch's @switch lowering that it drops for a <slot>", () => {
		// The branch element's \`@switch\` lowers first; the \`<slot>\` then keeps
		// the branch, and its \`@switch\`, as before.
		const branch = `@if (props.on) {
			<p>
				@switch (props.k) {
					@case 1: {
						<b>{'one'}</b>
					}
					@default: {
						<i>{'other'}</i>
					}
				}
				<slot />
			</p>
		}`;
		const alone = compile(
			`export function App(props: { on: boolean; k: number }) @{
				<div>
					${branch}
				</div>
			}`,
			'App.tsrx',
		).code;
		expect(alone).not.toContain('_$_instance_computed');
		expect(alone).not.toContain('TsrxScope');
		expect(alone.match(/return null;/g)).toHaveLength(1);

		const beside = compile(
			`export function App(props: { on: boolean; k: number }) @{
				<div>
					${branch}
					<section>
						@switch (props.k) {
							@case 1: {
								<b>{'one'}</b>
							}
						}
					</section>
				</div>
			}`,
			'App.tsrx',
		).code;
		expect(beside).toContain('const _$_case_1 = _$_instance_computed(');
		expect(beside).not.toContain('_$_case_2');
	});

	it('keeps the shared lowering for a case or a row branch that calls useAttrs', () => {
		const { code } = compile(
			`import { useAttrs } from 'vue';
			export function App(props: { items: { id: string; on: boolean }[]; kind: number }) @{
				<div>
					<ul>
						@for (const item of props.items; key item.id) {
							@if (item.on) {
								const attrs = useAttrs();
								<li>{String(attrs.title)}</li>
							}
						}
					</ul>
					<p>
						@switch (props.kind) {
							@case 1: {
								const attrs = useAttrs();
								<b>{String(attrs.title)}</b>
							}
							@default: {
								<i>{'other'}</i>
							}
						}
					</p>
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).not.toContain('<__TsrxScope ');
		expect(code).not.toContain('_$_case');
		expect(code).toMatch(/\{item\.value\.on\s*\? \(\(\) => \{/);
	});

	it.each([
		['useId', 'useId()'],
		['inject', "inject('key')"],
		['onMounted', 'onMounted(() => {})'],
	])('renders a branch that calls %s through TsrxScope', (_name, call) => {
		const { code } = compile(
			`export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const value = ${call};
						<b>{String(value)}</b>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxScope v-if={props.on} ');
	});

	it("keeps the shared lowering for what a component's slot renders", () => {
		const { code } = compile(
			`import { VaporKeepAlive } from 'vue';
			function A() @{
				<b>{'a'}</b>
			}
			export function App(props: { on: boolean; kind: string; Cache: any }) @{
				const Cache = props.Cache;
				<div>
					<VaporKeepAlive exclude="A">
						@if (props.on) {
							const label = 'children';
							<A key={label} />
						}
					</VaporKeepAlive>
					<Cache {...{ exclude: 'A' }}>
						@switch (props.kind) {
							@case 'a': {
								const label = 'case';
								<A key={label} />
							}
						}
					</Cache>
					<VaporKeepAlive
						include="A"
						v-slots={{
							default: () => @{
								@if (props.on) {
									const label = 'v-slots';
									<A key={label} />
								}
							},
						}}
					/>
				</div>
			}`,
			'App.tsrx',
		);

		// A \`KeepAlive\`, under any name, matches its child component's name,
		// which a scope would replace.
		expect(code).not.toContain('<__TsrxScope ');
		expect(code).toMatch(/<VaporKeepAlive exclude="A">\{props\.on\s*\? \(\(\) => \{/);
		expect(code).toMatch(
			/<Cache \{\.\.\.\{ exclude: 'A' \}\}>\{\(\(\) => \{\s*switch[^]*case 'a':\s*\{/,
		);
	});

	it('keeps the shared lowering for a branch that renders no one element', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; items: string[] }) @{
				<div>
					@if (props.on) {
						const label = 'choice';
						@if (props.tag) {
							<b>{label}</b>
						}
					}
					@if (props.on) {
						const label = 'fragment';
						<>
							<b>{label}</b>
							<i>{label}</i>
						</>
					}
					{props.tag}
					@if (props.on) {
						const label = 'slot';
						<section class={label}>
							<slot />
						</section>
					}
					@if (props.on) {
						const label = 'ref';
						<input class={label} ref="field" />
					}
					@if (props.on) {
						<p ref={'field'}>
							@switch (props.tag) {
								@case 'a': {
									<b>{'ref'}</b>
								}
							}
						</p>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// A scope's content runs untracked: a choice there would render once. A
		// \`<slot>\` and a string \`ref\` resolve against the component rendering
		// them, which a scope would replace.
		expect(code).not.toContain('__TsrxScope');
		expect(code).not.toContain('_$_case');
	});

	it('renders a branch that is a dynamic tag through TsrxFragmentScope', () => {
		const { code } = compile(
			`import { Item } from './item';
			export function App(props: { on: boolean; away: boolean; tag: string; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<{props.tag} class="t">{'dynamic'}</{props.tag}>
						}
						{props.name}
						@if (props.away) {
							<i>{'away'}</i>
						} @else if (props.on) {
							<{props.tag}>{'chain'}</{props.tag}>
						}
					</div>
					<Item>
						@if (props.on) {
							<{props.tag}>{'child'}</{props.tag}>
						}
						{props.name}
					</Item>
				</>
			}`,
			'App.tsrx',
		);

		// The scope renders the fragment once per mount of the branch; the
		// alias stays in the fragment's expression child, an effect of its own,
		// so the element still follows the tag.
		expect(flat(code)).toContain(
			flat(`<__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <>{(() => {
				const TsrxDynamic_1 = _$_element_tag(props.tag);
				return <TsrxDynamic_1 class="t">{'dynamic'}</TsrxDynamic_1>;
			})()}</>)} />{props.name}<i v-if={props.away}>{'away'}</i><__TsrxFragmentScope v-else-if={props.on} __content={_$_scope_content(() => <>{(() => {
				const TsrxDynamic_2 = _$_element_tag(props.tag);
				return <TsrxDynamic_2>{'chain'}</TsrxDynamic_2>;
			})()}</>)} />`),
		);
		expect(flat(code)).toContain(
			flat(`import {
				TsrxFragmentScope as __TsrxFragmentScope,
				scope_content as _$_scope_content
			} from '@tsrx/vue/scope';`),
		);
		// No branch has setup statements.
		expect(code).not.toContain('TsrxScope as __TsrxScope');
		// A component's child keeps the shared lowering, as a statement branch
		// there does.
		expect(flat(code)).toContain(
			flat(`<Item>{props.on
				? <>{(() => {
					const TsrxDynamic_3 = _$_element_tag(props.tag);
					return <TsrxDynamic_3>{'child'}</TsrxDynamic_3>;
				})()}</>
				: null}{props.name}</Item>`),
		);
	});

	it("resolves a scope branch's custom directives with its component", () => {
		const { code } = compile(
			`import { Wrap, register } from './wrap';
			export function App(props: { on: boolean; name: string }) @{
				<Wrap>
					<div>
						@if (props.on) {
							register();
							const label = 'x';
							<section title={label}>
								@if (props.on) {
									const inner = 'y';
									<p title={inner}>
										<i v-paint={inner} v-my-dir:arg_mod v-on={{}} />
									</p>
								}
								<b v-show={props.on} />
							</section>
						}
						{props.name}
					</div>
				</Wrap>
			}`,
			'App.tsrx',
		);

		// The component keeps the instance current where its JSX starts (slot
		// content included); the scope's content resolves with it after its
		// own statements, as the binding vue-jsx-vapor applies in place of
		// resolving the directive in the scope.
		expect(flat(code)).toContain(
			flat(`export const App = defineVaporComponent(function App(props: { on: boolean; name: string }) {
				const _$_owner = _$_scope_owner();
				return <Wrap>`),
		);
		// Only the scope whose own JSX uses them, where that JSX renders: the
		// outer one, which may show while the inner one doesn't, resolves
		// nothing.
		expect(flat(code)).toContain(
			flat(`register();
				const label = 'x';
				return <section title={label}>`),
		);
		expect(flat(code)).toContain(
			flat(`let vPaint, vMyDir;
				const inner = 'y';
				return (
					vPaint = _$_owner_directive(_$_owner, 'paint'),
					vMyDir = _$_owner_directive(_$_owner, 'my-dir'),
					<p title={inner}>`),
		);
		expect(code).not.toContain("'show'");
		expect(code).not.toContain("'on'");
		expect(flat(code)).toContain(
			flat(`scope_owner as _$_scope_owner,
				owner_directive as _$_owner_directive`),
		);
	});

	it("resolves each of a scope's directives before its own first use", () => {
		const { code } = compile(
			`import { Caller, register } from './caller';
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const a = <b v-first />;
						register();
						const b = <i v-second />;
						<section>
							{a}
							{b}
						</section>
					}
					<Caller
						render={() => (
							<p>
								@if (props.on) {
									const x = 'r';
									<i v-third title={x} />
								}
								{'t'}
							</p>
						)}
					/>
				</div>
			}`,
			'App.tsrx',
		);

		expect(flat(code)).toContain(
			flat(`let vFirst, vSecond;
				const a = (vFirst = _$_owner_directive(_$_owner, 'first'), <b v-first />);
				register();
				const b = (vSecond = _$_owner_directive(_$_owner, 'second'), <i v-second />);`),
		);
		// A render prop renders when its caller calls it: its scope resolves
		// with what is current then, as its JSX does without the scope.
		expect(flat(code)).toContain(
			flat(`render={() => {
				const _$_owner_1 = _$_scope_owner();
				return <p>`),
		);
		expect(code).toContain("vThird = _$_owner_directive(_$_owner_1, 'third'),");
	});

	it('resolves a scoped directive only when and where its JSX renders', () => {
		const { code } = compile(
			`import { register } from './register';
			export function App(props: { on: boolean; shown: boolean }) @{
				<div>
					@if (props.on) {
						const late = (register(), <i v-late />);
						const maybe = props.shown && <u v-maybe />;
						<section>
							{late}
							{maybe}
						</section>
					}
					@if (props.on) {
						const x = ((n = <i v-param />) => n)();
						class View {
							node = <b v-member />;
						}
						<p>
							{x}
							{new View().node}
							<s v-param />
							<s v-member />
						</p>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// After what comes before it in the expression, and only if it renders.
		expect(flat(code)).toContain(
			flat(
				`const late = (register(), (vLate = _$_owner_directive(_$_owner, 'late'), <i v-late />));`,
			),
		);
		expect(flat(code)).toContain(
			flat(
				`const maybe = props.shown && (vMaybe = _$_owner_directive(_$_owner, 'maybe'), <u v-maybe />);`,
			),
		);
		// A parameter's default and a class member can't see the binding at the
		// right moment: those directives resolve as before.
		expect(code).not.toContain("'param'");
		expect(code).not.toContain("'member'");
	});

	it('resolves a scoped directive in an attribute where that attribute renders', () => {
		const { code } = compile(
			`import { Read, Caller, register } from './read';
			const PAINT = () => {};
			function make(n = <div>
				@if (true) {
					const x = 1;
					<i v-param title={String(x)} />
				}
				{'t'}
			</div>) {
				return n;
			}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						const x = 1;
						const iter = (function* () {
							yield <q v-gen />;
						})();
						<section title={String(x)}>
							<Read item={(register(), <i v-late />)} />
							<Caller render={() => iter.next().value} />
							<b v-PAINT />
						</section>
					}
					{make()}
				</div>
			}`,
			'App.tsrx',
		);

		expect(flat(code)).toContain(
			flat(
				`<Read item={(register(), (vLate = _$_owner_directive(_$_owner, 'late'), <i v-late />))} />`,
			),
		);
		// A scope in a parameter's default can't see an owner kept in the
		// body; a generator's body runs when something advances it; \`PAINT\`
		// is what vue-jsx-vapor applies for \`v-PAINT\`.
		expect(code).not.toContain("'param'");
		expect(code).not.toContain("'gen'");
		expect(code).not.toContain("'PAINT'");
	});

	it("leaves a scope in a component's slot expression to that component, not a Fragment's", () => {
		const { code } = compile(
			`import { Fragment } from 'vue';
			import { Holder } from './holder';
			export function App(props: { on: boolean }) @{
				<div>
					<Holder>
						{<div>
							@if (props.on) {
								const inner = 1;
								<b v-held title={String(inner)} />
							}
							{'tail'}
						</div>}
					</Holder>
					@if (props.on) {
						const n = 1;
						<Fragment>{<i v-frag title={String(n)} />}</Fragment>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// Holder renders the expression in its slot, so the scope there resolves
		// with Holder, as without the scope; a Fragment renders its children in
		// place.
		expect(code).not.toContain("'held'");
		expect(code).toContain("vFrag = _$_owner_directive(_$_owner, 'frag'),");
	});

	it('leaves a directive whose binding would reach something else', () => {
		const { code } = compile(
			`import { Wrap } from './wrap';
			const vPaint = { mounted() {} };
			export function App(props: { on: boolean; name: string }) @{
				<div>
					@if (props.on) {
						const label = 'x';
						function Child() @{
							<u v-mark />
						}
						const Pick = props.on ? () => <s v-pick /> : () => null;
						<section title={label}>
							<i v-paint v-foo-bar v-mark v-a--b v-pick v-held v-slot-held v-xY />
							<Child />
							<Wrap render={() => <q v-held />} />
							<Wrap><p>{props.on && <em v-slot-held />}</p></Wrap>
						</section>
					}
					@if (props.on) {
						const other = 'y';
						<b v-fooBar title={other} />
					}
					{props.name}
				</div>
			}`,
			'App.tsrx',
		);

		// Left alone: \`v-paint\` (an authored \`vPaint\`), and \`v-mark\`, \`v-pick\`
		// and \`v-held\`, which a function that renders apart uses too, and
		// \`v-slot-held\`, which an expression in \`Wrap\`'s slot uses too, and
		// \`v-xY\`, which vue-jsx-vapor applies as \`xY\` without resolving it.
		// \`v-a--b\` is \`vAB\`. \`v-foo-bar\` and \`v-fooBar\` share \`vFooBar\` but
		// sit in different scopes, so each resolves its own.
		expect(code).toContain("vAB = _$_owner_directive(_$_owner, 'a--b'),");
		expect(code).toContain("vFooBar = _$_owner_directive(_$_owner, 'foo-bar'),");
		expect(code).toContain("vFooBar = _$_owner_directive(_$_owner, 'fooBar'),");
		expect(code.match(/_\$_owner_directive\(_/g)).toHaveLength(3);
	});

	it('keeps the shared lowering for a dynamic tag branch that resolves against its component', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; name: string }) @{
				const fieldName = 'field';
				<div>
					@if (props.on) {
						<{props.tag} ref="field">{'ref'}</{props.tag}>
					}
					{props.name}
					@if (props.on) {
						<{props.tag}>
							<slot />
						</{props.tag}>
					}
					{props.name}
					@if (props.on) {
						<{props.tag} v-paint>{'directive'}</{props.tag}>
					}
					{props.name}
					@if (props.on) {
						<{props.tag}>
							<i v-paint>{'nested directive'}</i>
						</{props.tag}>
					}
					{props.name}
					@if (props.on) {
						<{props.tag}>
							<i ref={fieldName}>{'string ref'}</i>
						</{props.tag}>
					}
					{props.name}
					@if (props.on) {
						<{props.tag} ref={props.name}>{'prop ref'}</{props.tag}>
					}
					{props.name}
				</div>
			}`,
			'App.tsrx',
		);

		// A string \`ref\` registers in, and a \`<slot>\` renders, the template
		// refs and slots of the component rendering them, which a scope would
		// replace.
		expect(code).not.toContain('__TsrxFragmentScope');
		expect(code).toContain('<TsrxDynamic_1 ref="field">');
		expect(code).toContain('<TsrxDynamic_2><slot /></TsrxDynamic_2>');
		// So does a custom directive, which vue-jsx-vapor resolves on the
		// current instance.
		expect(code).toContain(`<TsrxDynamic_3 v-paint>{'directive'}</TsrxDynamic_3>`);
		// Anywhere in the branch: a custom directive, and a \`ref\` that may hold
		// a string, which registers in the component's \`useTemplateRef\`.
		expect(code).toContain(`<TsrxDynamic_4><i v-paint>{'nested directive'}</i></TsrxDynamic_4>`);
		expect(code).toContain(`<TsrxDynamic_5><i ref={fieldName}>{'string ref'}</i></TsrxDynamic_5>`);
		expect(code).toContain(`<TsrxDynamic_6 ref={props.name}>{'prop ref'}</TsrxDynamic_6>`);
	});

	it('scopes a dynamic tag branch whose refs are ref objects or functions', () => {
		const { code } = compile(
			`import { ref, useTemplateRef } from 'vue';
			export function App(props: { on: boolean; tag: string; name: string }) @{
				const el = useTemplateRef('el');
				const text = ref('');
				const input = ref(null);
				<div>
					@if (props.on) {
						<{props.tag} ref={el}>
							<input v-model={text.value} ref={input} />
							<i ref={(node: unknown) => void node}>{'fn'}</i>
						</{props.tag}>
					}
					{props.name}
				</div>
			}`,
			'App.tsrx',
		);

		expect(code).toContain('<__TsrxFragmentScope v-if={props.on}');
	});

	it('keeps the shared lowering for a dynamic tag branch outside a host element', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; items: { id: number }[] }) @{
				<div>
					@try {
						@if (props.on) {
							<{props.tag}>{'body'}</{props.tag}>
						} @else {
							<i>{'off'}</i>
						}
					} @pending {
						<p>{'wait'}</p>
					}
					<ul>
						@for (const item of props.items; key item.id) {
							@if (props.on) {
								<{props.tag}>{'row'}</{props.tag}>
							}
						}
					</ul>
					<section>
						@if (props.on) {
							<{props.tag}>{'alone'}</{props.tag}>
						}
						<hr />
						{props.tag}
					</section>
					<section>
						@if (props.on) {
							<{props.tag}>{'beside a ternary'}</{props.tag}>
						}
						{props.on ? <i>{'yes'}</i> : null}
					</section>
				</div>
			}`,
			'App.tsrx',
		);

		// A \`@try\` body's choice and a \`VaporFor\` row keep the fragment. So
		// does a branch with no expression child beside it, or only a ternary
		// (a \`createIf\` of its own), whose \`createIf\` already keeps it, and
		// where a component tag hydrates.
		expect(code).not.toContain('__TsrxFragmentScope');
		expect(code).toContain('const TsrxDynamic_1 = _$_element_tag(props.tag);');
		expect(code).toContain('const TsrxDynamic_2 = _$_element_tag(props.tag);');
		expect(code).toContain('const TsrxDynamic_3 = _$_element_tag(props.tag);');
		expect(code).toContain('const TsrxDynamic_4 = _$_element_tag(props.tag);');
	});

	it('keeps the shared lowering for a dynamic tag branch in an element with an element child', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<{props.tag}>{'after'}</{props.tag}>
						}
						{props.name}
						<b>{'element'}</b>
					</div>
					<div>
						@if (props.on) {
							<{props.tag}>{'before'}</{props.tag}>
						}
						{props.name}
						@if (props.on) {
							<i>{'v-if'}</i>
						}
					</div>
				</>
			}`,
			'App.tsrx',
		);

		// With an element among its children, vue-jsx-vapor gives each
		// expression child an anchor of its own, so the `@if` is a
		// `createIf`, where a component-valued tag hydrates.
		expect(code).not.toContain('__TsrxFragmentScope');
	});

	it('scopes a dynamic tag branch whose run of expression children holds a plain expression', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; name: string }) @{
				<div>
					@if (props.on) {
						<{props.tag}>{'run'}</{props.tag}>
					}
					{props.on ? <i>{'yes'}</i> : null}
					{props.name}
				</div>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor renders the three expression children in one
		// `setNodes` effect, so the ternary between the `@if` and
		// `{props.name}` doesn't make the `@if` a `createIf` of its own.
		expect(code).toContain('<__TsrxFragmentScope v-if={props.on}');
	});

	it('renders a branch of several nodes or text beside an expression child through TsrxFragmentScope', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; away: boolean; tag: string; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i>{'nodes'}</i>
							</>
						} @else {
							<>offline</>
						}
						{props.name}
					</div>
					<p>
						@if (props.away) {
							<i>{'away'}</i>
						} @else if (props.on) {
							const label = 'statements';
							<>
								<b>{label}</b>
								<i>{'and nodes'}</i>
							</>
						}
						Welcome back, {props.name}
					</p>
					<section>
						@if (props.on) {
							<>
								<b>{'first'}</b>
								<b>{'second'}</b>
							</>
						}
						@if (props.on) {
							const label = 'tag';
							<{props.tag} title={label}>{'dynamic'}</{props.tag}>
						}
						{props.name}
					</section>
				</>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor renders each element's expression children and text in
		// one `setNodes` call. Each branch renders once per mount in a scope,
		// so the `@if` takes `v-if` / `v-else-if` / `v-else`, and then each
		// expression child, and each other choice, is rendered on its own.
		expect(flat(code)).toContain(
			flat(
				`<div><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'several'}</b><i>{'nodes'}</i></>)} /><__TsrxFragmentScope v-else __content={_$_scope_content(() => <>offline</>)} />{props.name}</div>`,
			),
		);
		// A branch's setup statements run once per mount, in the scope.
		expect(flat(code)).toContain(
			flat(`<p><i v-if={props.away}>{'away'}</i><__TsrxFragmentScope v-else-if={props.on} __content={_$_scope_content(() => {
				const label = 'statements';
				return <><b>{label}</b><i>{'and nodes'}</i></>;
			})} />`),
		);
		expect(flat(code)).toContain(
			flat(`<section><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'first'}</b><b>{'second'}</b></>)} /><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => {
				const label = 'tag';
				return <>{(() => {
					const TsrxDynamic_1 = _$_element_tag(props.tag);
					return <TsrxDynamic_1 title={label}>{'dynamic'}</TsrxDynamic_1>;
				})()}</>;
			})} />{props.name}</section>`),
		);
		expect(code).not.toContain('TsrxScope as __TsrxScope');
	});

	it('keeps the shared lowering for a fragment branch that a scope would render differently', () => {
		const { code } = compile(
			`import { inject, provide as share } from 'vue';
			import * as Vue from 'vue';
			const Local = 'Local';
			let Later: unknown = null;
			Later = 'Local';
			const name = 'Named';
			const Named = props_tag() ? name : Local;
			function props_tag() {
				return true;
			}
			export function App(props: { on: boolean; name: string }) @{
				const fieldName = 'field';
				<>
					<div>
						@if (props.on) {
							<>
								<b>{'text'}</b>
								{props.name}
							</>
						} @else {
							<>{props.name}</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<b ref="field">{'string ref'}</b>
								<i ref={fieldName}>{'ref in a binding'}</i>
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<b v-paint>{'directive'}</b>
								<slot />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<input ref={(el, refs) => void (refs.field = el)} />
								<Local />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							const value = inject('key', 'fallback');
							<>
								<b>{value}</b>
								<i />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							share('key', 'branch');
							const value = Vue.inject('other');
							<>
								<b>{String(value)}</b>
								<i />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<i ref={(...args: unknown[]) => void args} />
								<b ref={function (el: unknown) { void arguments; void el; }} />
								<Named />
								<component is={props.name} />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<Later />
								<i />
							</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<b>{'beside a boundary'}</b>
								<i />
							</>
						} @else {
							<u />
						}
						@try {
							<i>{'body'}</i>
						} @catch (error) {
							<b>{'caught'}</b>
						}
					</div>
					<div>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						} @else {
							<>{props.name}</>
						}
						{props.name}
					</div>
					<div>
						@if (props.on) {
							<>
								<b>{'alone'}</b>
								<i />
							</>
						} @else {
							<>
								<u>{'other'}</u>
								<i />
							</>
						}
					</div>
					<div>
						@if (props.on) {
							<>
								<b>{'beside an element'}</b>
								<i />
							</>
						} @else {
							<>{'text'}</>
						}
						{props.name}
						<hr />
					</div>
					<div>
						@if (props.on) {
							const label = 'statements';
							<>
								<b>{label}</b>
								<i />
							</>
						}
						<hr />
					</div>
				</>
			}`,
			'App.tsrx',
		);

		// vue-jsx-vapor renders a fragment's own expression child with
		// `createNodes`, which doesn't take the server's nodes; a `ref` that may
		// be a string, a callback ref that may read its second argument (the
		// instance's refs), a component tag that may hold a string, a
		// `<component is>`, a custom directive and a `<slot>` resolve against
		// the component rendering them, and so do `inject` and `provide`,
		// under any local name. When one branch can't take `v-if`, the other
		// stays in the choice too. Alone, or beside an element or a `@try`'s
		// boundary, an `@if` / `@else` pair is a `createIf` of its own, which
		// keeps its branch and hydrates, and a branch with setup statements
		// keeps its IIFE, which runs them again when what they read changes.
		expect(code).not.toContain('__TsrxFragmentScope');
	});

	it('renders a branch of several nodes through TsrxFragmentScope where its @if has no @else or an @else if, alone or beside an element', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; away: boolean; other: boolean; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<b>{'alone'}</b>
								<i />
							</>
						}
					</div>
					<p>
						@if (props.on) {
							<>
								<b>{'beside an element'}</b>
								<i />
							</>
						}
						{props.name}
						<hr />
					</p>
					<section>
						@if (props.on) {
							<>
								<b>{'beside a boundary'}</b>
								<i />
							</>
						}
						@try {
							<i>{'body'}</i>
						} @catch (error) {
							<b>{'caught'}</b>
						}
					</section>
					<article>
						@if (props.on) {
							<>
								<b>{'chain'}</b>
								<i />
							</>
						} @else if (props.away) {
							<>away</>
						} @else {
							<u>{'off'}</u>
						}
					</article>
					<aside>
						@if (props.on) {
							<>text only</>
						}
						{props.other ? <em>{'yes'}</em> : null}
					</aside>
				</>
			}`,
			'App.tsrx',
		);

		// Without `@else`, the `createIf`'s empty branch doesn't take the
		// `<!---->` the server rendered for a false condition, and an
		// `@else if` chain's inner `createIf` doesn't take the fragment the
		// server renders around a later branch.
		expect(flat(code)).toContain(
			flat(
				`<div><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'alone'}</b><i /></>)} /></div>`,
			),
		);
		expect(flat(code)).toContain(
			flat(
				`<p><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'beside an element'}</b><i /></>)} />{props.name}<hr /></p>`,
			),
		);
		expect(flat(code)).toContain(
			flat(
				`<section><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'beside a boundary'}</b><i /></>)} />`,
			),
		);
		expect(flat(code)).toContain(
			flat(
				`<article><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <><b>{'chain'}</b><i /></>)} /><__TsrxFragmentScope v-else-if={props.away} __content={_$_scope_content(() => <>away</>)} /><u v-else>{'off'}</u></article>`,
			),
		);
		// Where the expression children don't merge, a choice left beside the
		// `v-if` is a `createIf` either way.
		expect(flat(code)).toContain(
			flat(
				`<aside><__TsrxFragmentScope v-if={props.on} __content={_$_scope_content(() => <>text only</>)} />{props.other ? <em>{'yes'}</em> : null}</aside>`,
			),
		);
	});

	it('keeps the createIf of an @if alone whose fragment branch may render differently in a scope', () => {
		const { code } = compile(
			`import { inject } from 'vue';
			import Plain from './names';
			const tools = { defineComponent: () => 'Local' };
			const Made = tools.defineComponent();
			function useThing() {
				return inject('key', 'none');
			}
			function choose() {
				return 'Local';
			}
			const Picked = choose();
			function Local() @{
				<b>{'local'}</b>
			}
			export function App(props: { on: boolean }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<b>{useThing()}</b>
								<i />
							</>
						}
					</div>
					<p>
						@if (props.on) {
							<>
								<Picked />
								<i />
							</>
						}
					</p>
					<section>
						@if (props.on) {
							<>
								<Missing />
								<i />
							</>
						}
					</section>
					<article>
						@if (props.on) {
							<>
								<Local />
								<button onClick={() => useThing()}>{String(props.on)}</button>
							</>
						}
					</article>
					<aside>
						@if (props.on) {
							<>
								<Plain />
								<Made />
							</>
						}
					</aside>
					<nav>
						@if (props.on) {
							<>
								<b title={(async () => useThing())() as any} />
								<i />
							</>
						}
					</nav>
					<header>
						@if (props.on) {
							<>
								<b title={[...(props as any).items] as any} />
								<i />
							</>
						}
					</header>
				</>
			}`,
			'App.tsrx',
		);

		// On the client the `createIf` renders these as the component does; in
		// a scope a call as the branch renders (a composable calling `inject`)
		// or a component tag that isn't a component's binding (a string
		// resolved by name) would resolve against the scope.
		expect(flat(code)).toContain(
			flat(`<div>{props.on ? <><b>{useThing()}</b><i /></> : null}</div>`),
		);
		expect(flat(code)).toContain(flat(`<p>{props.on ? <><Picked /><i /></> : null}</p>`));
		expect(flat(code)).toContain(
			flat(`<section>{props.on ? <><Missing /><i /></> : null}</section>`),
		);
		// A plain module's import, a method that happens to be named like a
		// component factory, and an async IIFE, whose body runs at once.
		expect(flat(code)).toContain(flat(`<aside>{props.on ? <><Plain /><Made /></> : null}</aside>`));
		expect(flat(code)).toContain(flat(`<nav>{props.on`));
		// An array's spread runs an iterator.
		expect(flat(code)).toContain(flat(`<header>{props.on`));
		// An event handler doesn't run as the branch renders, and `String()`
		// reads nothing of the instance.
		expect(flat(code)).toContain(flat(`<article><__TsrxFragmentScope v-if={props.on}`));
	});

	it("scopes an @if alone whose fragment branch's tags only ever hold components", () => {
		const { code } = compile(
			`import { defineComponent } from 'vue';
			import Card from './Card.tsrx';
			import { Button } from 'some-ui';
			function Child() @{
				<b>{'child'}</b>
			}
			function Other() @{
				<i>{'other'}</i>
			}
			const Alias = Child;
			const Made = defineComponent({});
			let Swapped: any = Child;
			export function swap() {
				for (Swapped of [Child, Other]) {
				}
				for (Swapped of [Math.random() > 0.5 ? Child : Other]) {
				}
				Swapped = Other;
			}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						<>
							<Alias />
							<Made />
							<Swapped />
							<Card />
							<Button />
						</>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
	});

	it('keeps the createIf of an @if alone whose tag only looks like a component', () => {
		const { code } = compile(
			`import { lookup as defineComponent } from './names.js';
			import Child from './Child.tsrx';
			import * as UI from 'some-ui';
			function Local() @{
				<b>{'local'}</b>
			}
			const { name: Destructured } = Local;
			let Renamed: any = Local;
			export function swap() {
				Renamed = defineComponent();
			}
			const _Under = 'Local';
			export let answer = '';
			export function App(props: { on: boolean }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<Destructured />
								<i />
							</>
						}
					</div>
					<p>
						@if (props.on) {
							<>
								<Renamed />
								<i />
							</>
						}
					</p>
					<section>
						@if (props.on) {
							<>
								<_Under />
								<i />
							</>
						}
					</section>
					<article>
						@if (props.on) {
							<>
								<Child.name />
								<UI.Button />
							</>
						}
					</article>
					<aside>
						@if (props.on) {
							<>
								<b ref={(node: unknown) => void (answer = String(defineComponent()))} />
								<i />
							</>
						}
					</aside>
					<nav>
						@if (props.on) {
							<>
								<b>{(([text]: any) => text)(props as any)}</b>
								<i />
							</>
						}
					</nav>
				</>
			}`,
			'App.tsrx',
		);

		// A name destructured out of a component, a function imported under a
		// factory's name, a tag that doesn't start with a capital letter, a
		// member of a default import, a callback `ref` (it runs as the
		// element mounts), and array destructuring (an iterator).
		expect(code).not.toContain('__TsrxFragmentScope');
	});

	it('scopes an @if alone whose tag a renamed Vue factory makes', () => {
		const { code } = compile(
			`import { defineVaporComponent as make } from 'vue-jsx-vapor';
			import * as UI from 'some-ui';
			function Counter() @{
				<b>{'counter'}</b>
			}
			const Other = make(() => null);
			let Tag: any = Counter;
			export function swap() {
				for (Tag of [Other]) {
				}
			}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						<>
							<Tag />
							<UI.Button />
						</>
					}
				</div>
			}`,
			'App.tsrx',
		);

		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
	});

	it('checks a long chain of component aliases once per binding', () => {
		const aliases = Array.from(
			{ length: 30 },
			(_, index) =>
				`let T${index + 1}: any = T${index};\n` +
				`export function w${index + 1}() { T${index + 1} = T${index}; }`,
		).join('\n');
		const { code } = compile(
			`function C() @{
				<b>{'c'}</b>
			}
			let T0: any = C;
			${aliases}
			export function App(props: { on: boolean }) @{
				<div>
					@if (props.on) {
						<>
							<T30 />
							<i />
						</>
					}
				</div>
			}`,
			'App.tsrx',
		);

		// Each alias reads the one before twice (its initializer and a write);
		// without remembering each binding's answer, this took exponential time.
		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
	});

	it('keeps the shared lowering for a fragment branch in a module that hooks onErrorCaptured', () => {
		const { code } = compile(
			`import * as Vue from 'vue';
			export function App(props: { on: boolean; name: string }) @{
				Vue['onErrorCaptured'](() => false);
				<div>
					@if (props.on) {
						<>
							<b>{'several'}</b>
							<i />
						</>
					}
					{props.name}
				</div>
			}`,
			'App.tsrx',
		);

		// What the branch throws would reach the component's own hook as a
		// child's error, where Vue skips that hook for the component's own.
		expect(code).not.toContain('__TsrxFragmentScope');
	});

	it("tells a fragment branch's string component tag by the binding the tag reads", () => {
		const { code } = compile(
			`function Child() @{
				<b>{'child'}</b>
			}
			function unrelated() {
				const Child = 'unused';
				return Child;
			}
			const Shadowed = 'Registered';
			let ByNonNull: any = Child;
			let ByForOf: any = Child;
			let ByAssertion: any = Child;
			let ReadOnly: any = Child;
			let ToComponent: any = null;
			export function swap(list: unknown[]) {
				ToComponent = Child;
				ByNonNull! = 'Registered';
				for (ByForOf of ['Registered']) {
				}
				(ByAssertion as any) = 'Registered';
				const [first = ReadOnly] = list;
				return first;
			}
			export function App(props: { on: boolean; name: string }) @{
				const Shadowed = Child;
				<>
					<div>
						@if (props.on) {
							<>
								<Child />
								<i />
							</>
						}
						{props.name}
					</div>
					<p>
						@if (props.on) {
							<>
								<Shadowed />
								<i />
							</>
						}
						{props.name}
					</p>
					<section>
						@if (props.on) {
							<>
								<ReadOnly />
								<ToComponent />
							</>
						}
						{props.name}
					</section>
					<article>
						@if (props.on) {
							<>
								<ByNonNull />
								<i />
							</>
						}
						{props.name}
					</article>
					<aside>
						@if (props.on) {
							<>
								<ByForOf />
								<i />
							</>
						}
						{props.name}
					</aside>
					<nav>
						@if (props.on) {
							<>
								<ByAssertion />
								<i />
							</>
						}
						{props.name}
					</nav>
				</>
			}`,
			'App.tsrx',
		);

		// A same-named string in another function, or in an outer scope the
		// component shadows, isn't what the tag reads; reading a binding in a
		// destructuring default doesn't assign it, and assigning a component
		// gives it no string.
		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
		expect(flat(code)).toContain(flat(`<p><__TsrxFragmentScope v-if={props.on}`));
		expect(flat(code)).toContain(flat(`<section><__TsrxFragmentScope v-if={props.on}`));
		// A write through `!`, `as` or a `for … of` head may give the binding a
		// string, which would resolve against the scope.
		expect(flat(code)).toContain(flat(`<article>{props.on ? <><ByNonNull /><i /></> : null}`));
		expect(flat(code)).toContain(flat(`<aside>{props.on ? <><ByForOf /><i /></> : null}`));
		expect(flat(code)).toContain(flat(`<nav>{props.on ? <><ByAssertion /><i /></> : null}`));
	});

	it("keeps main's lowering where scoping a fragment branch would leave another choice a createIf, and scopes a dynamic tag beside a @try as main does", () => {
		const { code } = compile(
			`export function App(props: { on: boolean; tag: string; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{props.on ? <em>{'yes'}</em> : null}
						{props.name}
					</div>
					<article>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{(props.on ? <em>{'wrapped'}</em> : null) as unknown}
						{props.name}
					</article>
					<p>
						@if (props.on) {
							<{props.tag}>{'tag'}</{props.tag}>
						}
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{props.name}
					</p>
					<section>
						@if (props.on) {
							<{props.tag}>{'tag'}</{props.tag}>
						}
						@try {
							<b>{props.name}</b>
						} @catch (e) {
							<i />
						}
					</section>
				</>
			}`,
			'App.tsrx',
		);

		// Converted, the fragment branch's `v-if` would make the authored
		// ternary, or the dynamic tag `@if` that isn't beside the expression
		// child, a `createIf` whose empty branch throws `insertBefore` on
		// server-off markup and stops the rest of the component hydrating.
		expect(flat(code)).toContain(
			flat(
				`<div>{props.on ? <><b>{'several'}</b><i /></> : null}{props.on ? <em>{'yes'}</em> : null}{props.name}</div>`,
			),
		);
		expect(flat(code)).toContain(
			flat(`: null}{props.on ? <><b>{'several'}</b><i /></> : null}{props.name}</p>`),
		);
		// A choice behind a type assertion too: vue-jsx-vapor drops the
		// assertion and makes it a `createIf`.
		expect(flat(code)).toContain(
			flat(
				`<article>{props.on ? <><b>{'several'}</b><i /></> : null}{(props.on ? <em>{'wrapped'}</em> : null) as unknown}`,
			),
		);
		// Beside a `@try`, an element tag hydrates from every server state in
		// the scope, as on main.
		expect(flat(code)).toContain(flat(`<section><__TsrxFragmentScope v-if={props.on}`));
	});

	it('keeps scoping a dynamic tag branch as main does past the fragment guards', () => {
		const { code } = compile(
			`function unrelated() {
				const Child = 'unused';
				return Child;
			}
			function Child() @{
				<b>{'child'}</b>
			}
			export function App(props: { on: boolean; tag: string; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<{props.tag}>
								<Child />
							</{props.tag}>
						}
						{props.name}
					</div>
					<p>
						@if (props.on) {
							<{props.tag} ref={(el: unknown, _refs: unknown) => void el}>{'ref'}</{props.tag}>
						}
						{props.name}
					</p>
				</>
			}`,
			'App.tsrx',
		);

		// The string-valued tag and two-parameter callback guards are for
		// fragment branches; a dynamic tag branch keeps #1589's rule, so a
		// same-named string elsewhere in the module, or an unread second
		// parameter, doesn't take it out of its scope.
		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
		expect(flat(code)).toContain(flat(`<p><__TsrxFragmentScope v-if={props.on}`));
	});

	it('scopes a fragment branch beside a choice whose branches are plain elements', () => {
		const { code } = compile(
			`export function App(props: { on: boolean; other: boolean; name: string }) @{
				<>
					<div>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{props.other ? <em>{'yes'}</em> : <strong>{'no'}</strong>}
						{props.name}
					</div>
					<p>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{(0, props.other ? 'Y' : 'N')}
					</p>
					<section>
						@if (props.on) {
							<>
								<b>{'several'}</b>
								<i />
							</>
						}
						{props.other ? 'yes' : 'no'}
						{props.name}
					</section>
				</>
			}`,
			'App.tsrx',
		);

		// A choice whose branches are all plain elements hydrates as the
		// `createIf` it becomes beside the `v-if`. A sequence ending in a
		// choice counts as a choice, as before, so the element doesn't merge
		// and the `@if` alone converts.
		expect(flat(code)).toContain(flat(`<div><__TsrxFragmentScope v-if={props.on}`));
		expect(flat(code)).toContain(flat(`<p><__TsrxFragmentScope v-if={props.on}`));
		// A text branch throws `insertBefore` as a `createIf`.
		expect(flat(code)).toContain(flat(`<section>{props.on ? <><b>{'several'}</b><i /></> : null}`));
	});
});
