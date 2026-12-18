/** @import * as AST from 'estree' */
/** @import { CompileError } from '../../types/index' */
import { describe, expect, it } from 'vitest';
import { parseModule } from '../../src/index.js';

const FUNCTION_TYPES = new Set([
	'FunctionDeclaration',
	'FunctionExpression',
	'ArrowFunctionExpression',
	'TSDeclareFunction',
	'TSDeclareMethod',
	'TSFunctionType',
	'TSMethodSignature',
]);

/**
 * The functions in `source`, in source order, with their names and modifiers:
 * `impure f`, `impure suspends m`, or `f` for a function with none.
 * @param {string} source
 * @param {string} [filename]
 * @returns {string[]}
 */
function modified_functions(source, filename = 'App.tsrx') {
	const ast = /** @type {AST.Program} */ (parseModule(source, filename));
	/** @type {Array<{ start: number, text: string }>} */
	const found = [];
	/**
	 * @param {any} node
	 * @param {any} parent
	 */
	const visit = (node, parent) => {
		if (node === null || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const child of node) visit(child, parent);
			return;
		}
		if (FUNCTION_TYPES.has(node.type)) {
			const name = node.id?.name ?? node.key?.name ?? parent?.key?.name ?? '<anonymous>';
			const modifiers = [
				node.impure && 'impure',
				node.suspends && 'suspends',
				node.owned && 'owned',
			].filter(Boolean);
			found.push({ start: node.start, text: [...modifiers, name].join(' ') });
		}
		for (const [key, value] of Object.entries(node)) {
			if (key !== 'loc' && key !== 'metadata') visit(value, node);
		}
	};
	visit(ast.body, null);
	return found.sort((a, b) => a.start - b.start).map((entry) => entry.text);
}

/**
 * The code and message `source` throws when it is parsed.
 * @param {string} source
 * @param {string} [filename]
 * @returns {string}
 */
function parse_error(source, filename = 'App.tsrx') {
	try {
		parseModule(source, filename);
	} catch (error) {
		const { code, message } = /** @type {CompileError} */ (error);
		return `${code} ${message.replace(/ \(\d+:\d+\)$/, '')}`;
	}
	throw new Error(`Parsed without an error: ${source}`);
}

/**
 * The errors a collecting parse of `source` records, as `code@pos message`.
 * @param {string} source
 * @returns {string[]}
 */
function collected_errors(source) {
	/** @type {CompileError[]} */
	const errors = [];
	parseModule(source, 'App.tsrx', { collect: true, errors });
	return errors.map((error) => `${error.code}@${error.pos} ${error.message}`);
}

describe('function modifiers', () => {
	it('modify function declarations and expressions', () => {
		expect(
			modified_functions(`impure function a() {}
export impure function b() {}
export default impure function () {}
impure suspends async function c() {}
suspends function d() {}
const e = impure function () {};
declare impure function f(): void;
impure function g(a: string): void;
impure function g(a: unknown) {}`),
		).toEqual([
			'impure a',
			'impure b',
			'impure <anonymous>',
			'impure suspends c',
			'suspends d',
			'impure <anonymous>',
			'impure f',
			'impure g',
			'impure g',
		]);
	});

	it('modify arrow functions', () => {
		expect(
			modified_functions(`const a = impure (x: number) => x;
const b = impure x => x;
const c = impure async (x) => x;
const d = impure async x => x;
const e = impure suspends <T,>(x: T) => x;
const f = suspends (x): number => x;
const g = impure () => @{ <p /> };`),
		).toEqual([
			'impure <anonymous>',
			'impure <anonymous>',
			'impure <anonymous>',
			'impure <anonymous>',
			'impure suspends <anonymous>',
			'suspends <anonymous>',
			'impure <anonymous>',
		]);
	});

	it('modify `@{ … }` functions and functions in templates', () => {
		expect(
			modified_functions(`export suspends function Profile({ id }) @{
	const user = use(load(id));
	<List render={impure (item) => item} />
}`),
		).toEqual(['suspends Profile', 'impure <anonymous>']);
	});

	it('modify class and object methods, on their functions', () => {
		expect(
			modified_functions(`class Cart extends Base {
	impure add(item: Item): void {}
	static impure reset(): void {}
	public override impure async save() {}
	suspends get total(): number { return 1; }
	impure set value(v: number) {}
	impure #secret() {}
	impure get() {}
	impure constructor() { super(); }
}
abstract class Store {
	abstract impure save(): void;
}
const helpers = { impure save() {}, suspends async load() {}, impure get size() { return 1; } };`),
		).toEqual([
			'impure add',
			'impure reset',
			'impure save',
			'suspends total',
			'impure value',
			'impure secret',
			'impure get',
			'impure constructor',
			'impure save',
			'impure save',
			'suspends load',
			'impure size',
		]);
	});

	it('modify function types and method signatures', () => {
		expect(
			modified_functions(`type Save = impure (item: Item) => void;
type Load = suspends <T,>(id: string) => T;
interface Store {
	impure save(item: Item): void;
	suspends load?(id: string): Item;
	callback: impure (item: Item) => void;
}`),
		).toEqual([
			'impure <anonymous>',
			'suspends <anonymous>',
			'impure save',
			'suspends load',
			'impure <anonymous>',
		]);
	});

	it('mark owned functions, alone and after suspends', () => {
		expect(
			modified_functions(`export owned function useMenu() {}
suspends owned function useUser(id: string) {}
declare owned function useTheme(): Theme;
const useCount = owned () => useState(0);
const useItem = suspends owned (id) => use(load(id));
const useLabel = owned x => x;
const useMatch = owned (re = /\\)/) => re;
type UseMenu = owned () => Menu;
interface Hooks { owned useCart(): Cart }
class Store { owned useAll() {} static owned useOne() {} owned get size() { return 1; } }
const hooks = { owned useTotal() {} };`),
		).toEqual([
			'owned useMenu',
			'suspends owned useUser',
			'owned useTheme',
			'owned <anonymous>',
			'suspends owned <anonymous>',
			'owned <anonymous>',
			'owned <anonymous>',
			'owned <anonymous>',
			'owned useCart',
			'owned useAll',
			'owned useOne',
			'owned size',
			'owned useTotal',
		]);
	});

	it('modify arrow functions the parser reads speculatively', () => {
		expect(
			modified_functions(`const a = <T,>(cb = impure (x: T) => x) => cb;
const b = flag ? impure (x) => x : suspends (y) => y;
const c = (first, impure (x) => x);
const d = async (x = impure () => 1) => x;
const e = (impure) => impure;`),
		).toEqual([
			'<anonymous>',
			'impure <anonymous>',
			'impure <anonymous>',
			'suspends <anonymous>',
			'impure <anonymous>',
			'<anonymous>',
			'impure <anonymous>',
			'<anonymous>',
		]);
	});

	it('modify arrow functions whose parameters hold a bracket or quote in a regular expression or JSX text', () => {
		expect(
			modified_functions(`const a = impure (re = /[)'"]/) => re;
const b = suspends ({ label = <p>Don't (yet</p> }) => label;
const c = flag ? impure (x = /\\)/) => x : null;
const d = impure <T,>(x: T, re = /\\(/): T => x;
const e = impure (x = /\\)/) + 1;`),
		).toEqual([
			'impure <anonymous>',
			'suspends <anonymous>',
			'impure <anonymous>',
			'impure <anonymous>',
		]);
		expect(parse_error('const f = flag ? impure (x = /\\)/): number => x : null;')).toBe(
			"TS1005 ',' expected.",
		);
	});

	it('modify such an arrow function after more than one modifier', () => {
		expect(
			modified_functions(`const a = impure suspends (re = /\\)/) => re;
const b = impure suspends <T,>(x: T, label = <p>Don't</p>): T => x;`),
		).toEqual(['impure suspends <anonymous>', 'impure suspends <anonymous>']);
		expect(parse_error('const f = impure suspends (x = /\\)/);')).toBe("TS1005 ',' expected.");
	});

	it('modify an arrow function with a return type in a conditional only in parentheses', () => {
		// `flag ? impure (a) : b => b` calls `impure`, so after `?` a `:` after the
		// parameters ends the operand.
		expect(modified_functions('const a = flag ? (impure (x): number => x) : b;')).toEqual([
			'impure <anonymous>',
		]);
		expect(modified_functions('const a = flag ? impure (x) : (y) => y;')).toEqual(['<anonymous>']);
	});

	it('stay names before parameters and a return type whose `=>` is another function’s', () => {
		// The `=>` is of the method's return type, or starts the conditional's
		// other operand.
		expect(
			modified_functions(`class C { impure(): () => number { return () => 1 } }
interface I { suspends(): (x: number) => number; impure<T>(x: T): () => T; }
const o = { impure(): () => number { return () => 1 } };
const a = flag ? !impure(x) : (y) => y;
const b = flag ? c && suspends(x) : (y) => y;
const d = impure suspends (x): () => number => () => x;`),
		).toEqual([
			'impure',
			'<anonymous>',
			'<anonymous>',
			'suspends',
			'<anonymous>',
			'impure',
			'<anonymous>',
			'impure',
			'<anonymous>',
			'<anonymous>',
			'<anonymous>',
			'<anonymous>',
			'impure suspends <anonymous>',
			'<anonymous>',
			'<anonymous>',
		]);
	});

	it('give every function all three flags, false when unwritten', () => {
		const ast = /** @type {any} */ (
			parseModule(
				`function a() {}
const b = () => 1;
type C = () => void;
interface D { e(): void }
class F { g() {} }`,
				'App.tsrx',
			)
		);
		const [a, b, c, d, f] = ast.body;
		for (const fn of [
			a,
			b.declarations[0].init,
			c.typeAnnotation,
			d.body.body[0],
			f.body.body[0].value,
		]) {
			expect({ impure: fn.impure, suspends: fn.suspends, owned: fn.owned }).toEqual({
				impure: false,
				suspends: false,
				owned: false,
			});
		}
	});

	it('start the function, and the nodes that started with it, at the first modifier', () => {
		const source = `impure suspends (x) => x;
const a = impure <T,>(x: T) => x;
class C { impure m() {} static impure n() {} }`;
		const ast = /** @type {any} */ (parseModule(source, 'App.tsrx'));
		const [statement, declaration, cls] = ast.body;
		expect(statement.start).toBe(0);
		expect(statement.expression.start).toBe(0);
		expect(statement.expression.loc.start).toEqual({ line: 1, column: 0 });
		const arrow = declaration.declarations[0].init;
		expect(source.slice(arrow.start, arrow.end)).toBe('impure <T,>(x: T) => x');
		expect(arrow.loc.start).toEqual({ line: 2, column: 10 });
		const [m, n] = cls.body.body;
		expect(source.slice(m.start, m.end)).toBe('impure m() {}');
		// A method starts at its own modifiers, before `impure`.
		expect(source.slice(n.start, n.end)).toBe('static impure n() {}');
	});

	it('leave `impure` and `suspends` as names where no function follows', () => {
		expect(
			modified_functions(`impure(x);
suspends (x);
const impure = 1;
let suspends: number;
({ impure, suspends });
type T = impure;
obj.impure(x);
obj?.suspends(x);
const c = flag ? impure : suspends;
const d = flag ? impure (a) : (b) => b;
const e = impure as (A);
for (const impure of (list)) {}
type U = impure extends (x: any) => any ? 1 : 2;
const f = impure < a && b > (c);
impure
function g() {}
class H {
	impure() {}
	suspends = 1;
	impure?(): void;
	impure<T>(a: T): T { return a; }
	get impure() { return 1; }
}
<p>impure function and suspends function</p>;`),
			// The arrow function in `d` and the function type in `U`
		).toEqual(['<anonymous>', '<anonymous>', 'g', 'impure', 'impure', 'impure', 'impure']);
	});

	it('leave `owned` as a name where no function follows', () => {
		expect(
			modified_functions(`const owned = new Set<Item>();
owned.add(item);
owned(x);
({ owned });
const a = flag ? owned : (y) => y;
type T = owned;
class C { owned() {} owned = 1; }
owned
function g() {}`),
		).toEqual(['<anonymous>', 'owned', 'g']);
	});

	it('leave `impure` as a name in a file that is not TSRX', () => {
		expect(modified_functions('const impure = (x: number) => x; impure(1);', 'helpers.ts')).toEqual(
			['<anonymous>'],
		);
		expect(modified_functions('const owned = (x: number) => x; owned(1);', 'hooks.ts')).toEqual([
			'<anonymous>',
		]);
		expect(parse_error('impure function f() {}', 'helpers.ts')).toBe(
			'TS1434 Unexpected keyword or identifier.',
		);
	});

	it('report a modifier that modifies nothing', () => {
		expect(parse_error('impure foo(x);')).toBe(
			'TSRX4004 `impure` must be followed by a function on the same line.',
		);
		expect(parse_error('suspends async (x);')).toBe(
			'TSRX4004 `suspends` must be followed by a function on the same line.',
		);
		expect(parse_error('type C = impure new () => T;')).toBe(
			'TSRX4004 `impure` must be followed by a function on the same line.',
		);
		expect(parse_error('owned useMenu(x);')).toBe(
			'TSRX4004 `owned` must be followed by a function on the same line.',
		);
	});

	it('report a modifier that is repeated or out of order', () => {
		expect(parse_error('impure impure function f() {}')).toBe(
			'TSRX4004 `impure` modifier already seen.',
		);
		expect(parse_error('suspends impure function f() {}')).toBe(
			'TSRX4004 `impure` modifier must precede `suspends` modifier.',
		);
		expect(parse_error('async impure function f() {}')).toBe(
			'TSRX4004 `impure` modifier must precede `async` modifier.',
		);
		expect(parse_error('export async suspends impure function f() {}')).toBe(
			'TSRX4004 `suspends` modifier must precede `async` modifier.',
		);
		// A regular expression in the parameters hides the `=>` from the text scan.
		expect(parse_error('const f = suspends impure (re = /\\)/) => re;')).toBe(
			'TSRX4004 `impure` modifier must precede `suspends` modifier.',
		);
		expect(parse_error('const f = async impure (re = /\\)/) => re;')).toBe(
			'TSRX4004 `impure` modifier must precede `async` modifier.',
		);
		expect(parse_error('class C { async suspends m() {} }')).toBe(
			'TSRX4004 `suspends` modifier must precede `async` modifier.',
		);
		expect(parse_error('class C { get impure x() { return 1; } }')).toBe(
			'TSRX4004 `impure` modifier must precede `get` modifier.',
		);
		expect(parse_error('owned owned function useA() {}')).toBe(
			'TSRX4004 `owned` modifier already seen.',
		);
		expect(parse_error('owned suspends function useA() {}')).toBe(
			'TSRX4004 `suspends` modifier must precede `owned` modifier.',
		);
	});

	it('report `owned` with `impure`, `async`, or a setter, at the later word', () => {
		expect(parse_error('impure owned function useA() {}')).toBe(
			'TSRX4004 `owned` modifier cannot be used with `impure` modifier.',
		);
		expect(parse_error('owned impure function useA() {}')).toBe(
			'TSRX4004 `impure` modifier cannot be used with `owned` modifier.',
		);
		expect(parse_error('const useA = impure suspends owned () => 1;')).toBe(
			'TSRX4004 `owned` modifier cannot be used with `impure` modifier.',
		);
		expect(parse_error('owned async function useA() {}')).toBe(
			'TSRX4004 `async` modifier cannot be used with `owned` modifier.',
		);
		expect(parse_error('const useA = suspends owned async (x) => x;')).toBe(
			'TSRX4004 `async` modifier cannot be used with `owned` modifier.',
		);
		expect(parse_error('class C { owned async useA() {} }')).toBe(
			'TSRX4004 `async` modifier cannot be used with `owned` modifier.',
		);
		expect(parse_error('async owned function useA() {}')).toBe(
			'TSRX4004 `owned` modifier cannot be used with `async` modifier.',
		);
		expect(parse_error('const useA = async owned (re = /\\)/) => re;')).toBe(
			'TSRX4004 `owned` modifier cannot be used with `async` modifier.',
		);
		expect(parse_error('class C { owned set value(v: number) {} }')).toBe(
			'TSRX4004 `owned` modifier cannot appear on a setter.',
		);
		expect(parse_error('const o = { owned set value(v: number) {} };')).toBe(
			'TSRX4004 `owned` modifier cannot appear on a setter.',
		);
		expect(
			collected_errors(`suspends impure owned function a() {}
owned async function b() {}
class C { owned set v(x) {} }`),
		).toEqual([
			'TSRX4004@9 `impure` modifier must precede `suspends` modifier.',
			'TSRX4004@16 `owned` modifier cannot be used with `impure` modifier.',
			'TSRX4004@44 `async` modifier cannot be used with `owned` modifier.',
			'TSRX4004@76 `owned` modifier cannot appear on a setter.',
		]);
	});

	it('record the errors once each when collecting, and keep the module', () => {
		expect(
			collected_errors(`impure foo(x);
async impure function f() {}
impure impure function g() {}
export impure function ok() {}
export async suspends function h() {}
const k = async suspends (re = /\\)/) => { async impure function inner() {} };`),
		).toEqual([
			'TSRX4004@0 `impure` must be followed by a function on the same line.',
			'TSRX4004@21 `impure` modifier must precede `async` modifier.',
			'TSRX4004@51 `impure` modifier already seen.',
			'TSRX4004@118 `suspends` modifier must precede `async` modifier.',
			'TSRX4004@159 `suspends` modifier must precede `async` modifier.',
			'TSRX4004@191 `impure` modifier must precede `async` modifier.',
		]);
	});
});
