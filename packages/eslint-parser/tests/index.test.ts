import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import { DIAGNOSTIC_CODES } from '@tsrx/core';
import * as parser from '../src/index.ts';
import { parseForESLint } from '../src/index.ts';

function lint(code: string, config: Linter.Config = {}) {
	return new Linter()
		.verify(code, { files: ['**/*.tsrx'], languageOptions: { parser }, ...config }, 'App.tsrx')
		.map((message) => `${message.line}: ${message.ruleId}: ${message.message}`);
}

describe('eslint-parser', () => {
	it('throws collected broken-markup diagnostics as ESLint parse errors', () => {
		expect(() =>
			parseForESLint(`export function App() { return <div><span></div>; }`, {
				filePath: 'App.tsrx',
			}),
		).toThrow(/Expected closing tag to match opening tag/);
	});

	it('reports an unclosed tag at its name, the innermost one first', () => {
		let thrown: any;
		try {
			parseForESLint('export function App() @{\n\t<main><section>\n}\n', {
				filePath: 'App.tsrx',
			});
		} catch (error) {
			thrown = error;
		}

		expect(thrown).toBeInstanceOf(SyntaxError);
		expect(thrown.message).toContain("Unclosed tag '<section>'");
		expect([thrown.lineNumber, thrown.column]).toEqual([2, 9]);
	});

	it('reports an unclosed tag, not an error in the code after it (#1305)', () => {
		for (const [code, line] of [
			['export function App() {\n\treturn (\n\t\t<div>\n\t);\n}\n', '3'],
			['export function App(props: any) {\n\treturn <div>{props.x ? <b> : null}</div>;\n}\n', '2'],
			[
				'export function App(props: any) {\n\treturn <div>{props.x ? // c\n\t\t<b> : null}</div>;\n}\n',
				'3',
			],
			['export function App() {\n\treturn [<div>];\n}\n', '2'],
			// With a comment in the code after it
			['export function App() {\n\treturn (\n\t\t<div>\n\t);\n\t// later\n}\n', '3'],
			['export function App() {\n\treturn [<div>];\n\t/* later */\n}\n', '2'],
			['export function App() @{\n\t<div>\n\t\t<style>.a { color: red; }</div>\n}\n', '3'],
			['export function App() @{\n\t<script>const a = 1;\n}\n', '2'],
		]) {
			expect(lint(code), code).toEqual([
				expect.stringMatching(new RegExp(`^${line}: null: Parsing error: Unclosed tag '<\\w+>'`)),
			]);
		}
	});

	// At its line and 1-based column, and without the `(line:column)` that
	// acorn adds to its message (#1308).
	it.each([
		['export function App() {\n\tconst a = ;\n\treturn <div />;\n}\n', 2, 12, 'Unexpected token'],
		['export function App() {\n\tlet b = 1 +;\n\treturn <div />;\n}\n', 2, 13, 'Unexpected token'],
		['export const x = {\n\ta: 1\n\tb: 2,\n};\n', 3, 2, 'Unexpected token'],
		['export function App() {\n\tif (a {\n\t}\n}\n', 2, 8, 'Unexpected token'],
		[
			'export function App() @{\n\t<div>\n\t\t<style>\n\t\t\t.a { color: red; }\n\t\t\t}\n\t\t</style>\n\t</div>\n}\n',
			5,
			4,
			'Expected identifier',
		],
	])('reports a parse error the parser throws at its place: %j', (code, line, column, message) => {
		const messages = new Linter().verify(
			code,
			{ files: ['**/*.tsrx'], languageOptions: { parser } },
			'App.tsrx',
		);

		expect(messages).toEqual([
			expect.objectContaining({ fatal: true, line, column, message: `Parsing error: ${message}` }),
		]);
	});

	it('gives a thrown parse error its offset', () => {
		const code = 'export function App() {\n\tconst a = ;\n\treturn <div />;\n}\n';
		let thrown: any;
		try {
			parseForESLint(code, { filePath: 'App.tsrx' });
		} catch (error) {
			thrown = error;
		}

		expect(thrown).toBeInstanceOf(SyntaxError);
		expect(thrown.index).toBe(code.indexOf(';'));
	});

	it('keeps forgotten statement-container hints available to ESLint rules', () => {
		const result = parseForESLint(
			`export function UserBadge({ user }: UserBadgeProps): JSX.Element {
				const initials = user.name.slice(0, 2).toUpperCase();

				<button title={user.name}>{initials}</button>
			}`,
			{ filePath: 'App.tsrx' },
		);

		expect(result.ast.type).toBe('Program');
		expect(result.services?.tsrxDiagnostics).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					code: DIAGNOSTIC_CODES.FORGOTTEN_STATEMENT_CONTAINER,
				}),
			]),
		);
	});

	it('parses a file with a warning and keeps the warning for ESLint rules', () => {
		const result = parseForESLint(
			`export function UserName({ user }: { user: { name: string } }) @{
				<p>@{user.name}</p>
			}`,
			{ filePath: 'App.tsrx' },
		);

		expect(result.ast.body).toHaveLength(1);
		expect(result.services?.tsrxDiagnostics).toEqual([
			expect.objectContaining({
				code: DIAGNOSTIC_CODES.CODE_BLOCK_EXPRESSION_ONLY,
				severity: 'warning',
			}),
		]);
	});

	it('lints @switch cases with no rules enabled', () => {
		expect(
			lint(`export function App(n) @{
				@switch (n) {
					@case 1: { <div /> }
					@case 2: { <p /> }
				}
			}`),
		).toEqual([]);
		expect(
			lint(`export function App(n) @{
				@switch (n) {
					@default: { <div /> }
				}
			}`),
		).toEqual([]);
	});

	it('gives ESLint the comments, so directive comments apply', () => {
		let comment_count = 0;
		const messages = lint(
			`// eslint-disable-next-line no-unused-vars
const unused = 1;
/* eslint-disable-next-line no-unused-vars */
const alsoUnused = 2;
const reported = 3;

export function App() @{
	<div />
}
`,
			{
				plugins: {
					probe: {
						rules: {
							comments: {
								create: (context) => ({
									Program() {
										comment_count = context.sourceCode.getAllComments().length;
									},
								}),
							},
						},
					},
				},
				rules: { 'no-unused-vars': 'error', 'probe/comments': 'error' },
			},
		);

		expect(messages).toEqual(["5: no-unused-vars: 'reported' is assigned a value but never used."]);
		expect(comment_count).toBe(2);
	});

	it('gives ESLint tokens, so no-unused-vars reports an unused parameter', () => {
		expect(lint(`export function f(unused) {}`, { rules: { 'no-unused-vars': 'error' } })).toEqual([
			"1: no-unused-vars: 'unused' is defined but never used.",
		]);
	});

	it('gives ESLint espree-style tokens for TSRX syntax', () => {
		const code = `export function App(n) @{
	<p class="a">
		{\`#\${n}\`} // note
		@if (n) { <><style>.b {}</style><b /></> }
	</p>
}`;
		const { tokens, comments } = parseForESLint(code, { filePath: 'App.tsrx' }).ast as any;

		expect(tokens.map((token: any) => `${token.type} ${token.value}`)).toEqual([
			'Keyword export',
			'Keyword function',
			'Identifier App',
			'Punctuator (',
			'Identifier n',
			'Punctuator )',
			'Punctuator @',
			'Punctuator {',
			'Punctuator <',
			'JSXIdentifier p',
			'JSXIdentifier class',
			'Punctuator =',
			'JSXText "a"',
			'Punctuator >',
			'JSXText \n\t\t',
			'Punctuator {',
			'Template `#${',
			'Identifier n',
			'Template }`',
			'Punctuator }',
			'JSXText  ',
			'JSXText \n\t\t',
			'Punctuator @',
			'Keyword if',
			'Punctuator (',
			'Identifier n',
			'Punctuator )',
			'Punctuator {',
			'Punctuator <',
			'Punctuator >',
			'Punctuator <',
			'JSXIdentifier style',
			'Punctuator >',
			'JSXText .b {}',
			'Punctuator <',
			'Punctuator /',
			'JSXIdentifier style',
			'Punctuator >',
			'Punctuator <',
			'JSXIdentifier b',
			'Punctuator /',
			'Punctuator >',
			'Punctuator <',
			'Punctuator /',
			'Punctuator >',
			'Punctuator }',
			'JSXText \n\t',
			'Punctuator <',
			'Punctuator /',
			'JSXIdentifier p',
			'Punctuator >',
			'Punctuator }',
		]);
		const comment_start = code.indexOf('// note');
		expect(comments).toEqual([
			expect.objectContaining({
				type: 'Line',
				value: ' note',
				range: [comment_start, comment_start + '// note'.length],
			}),
		]);

		// Every character outside whitespace and comments is in a token, and each
		// `loc` matches its `range`.
		const lines = code.split('\n');
		let position = 0;
		for (const item of [...tokens, ...comments].sort((a, b) => a.range[0] - b.range[0])) {
			expect(code.slice(position, item.range[0]).trim()).toBe('');
			const text = code.slice(item.range[0], item.range[1]);
			const { start, end } = item.loc;
			expect(lines[start.line - 1].startsWith(text.split('\n')[0], start.column)).toBe(true);
			expect(lines[end.line - 1].slice(0, end.column).endsWith(text.split('\n').at(-1)!)).toBe(
				true,
			);
			position = item.range[1];
		}
		expect(code.slice(position).trim()).toBe('');
	});

	it('starts and ends template elements and JSX children on tokens', () => {
		const spacing = { rules: { 'template-curly-spacing': 'error' } } as const;
		expect(lint('export const s = (y) => `x${y}z`;', spacing)).toEqual([]);
		expect(lint('export const s = (y) => `x${ y }z`;', spacing)).toEqual([
			"1: template-curly-spacing: Unexpected space(s) after '${'.",
			"1: template-curly-spacing: Unexpected space(s) before '}'.",
		]);

		const code = `export function A(x) @{
	<div>
		@if (x) { <span /> }
		// note
		<b />
		{/* empty */}
	</div>
}`;
		const indent = { rules: { indent: ['error', 'tab'] } } as const;
		expect(lint(code, indent)).toEqual([]);
		expect(lint(code.replace('\t\t<b />', '  <b />'), indent)).toEqual([
			'5: indent: Expected indentation of 2 tabs but found 2 spaces.',
		]);
	});

	it('gives text after a template directive block one JSXText token', () => {
		for (const text of [' hello', ' 2', ' if (a) b']) {
			const code = `export function A(x) @{
	<span>@if (x) { <b /> }${text}</span>
}`;
			const { tokens } = parseForESLint(code, { filePath: 'App.tsrx' }).ast as any;
			const start = code.indexOf(text);
			expect(
				tokens
					.filter((token: any) => token.range[0] >= start && token.range[0] < start + text.length)
					.map((token: any) => `${token.type} ${token.value}`),
			).toEqual([`JSXText ${text}`]);
		}
	});

	it('leaves @for heads alone under semi --fix', () => {
		for (const head of [
			'const item of items',
			'let item of items',
			'using item of items',
			'const item of items; index i; key item.id',
			'let n = 0; n < items.length; n++',
		]) {
			const code = `export function A({ items }) @{
	@for (${head}) { <li /> }
}
export const x = 1
`;
			const { output } = new Linter().verifyAndFix(
				code,
				{ files: ['**/*.tsrx'], languageOptions: { parser }, rules: { semi: 'error' } },
				'App.tsrx',
			);
			expect(output).toBe(code.replace('= 1\n', '= 1;\n'));
		}
	});

	it('resolves a @for index, key and @empty branch in their scopes', () => {
		const code = `import { prefix, emptyText, unused } from './x';
export function A({ items }) @{
	<ul>
		@for (const item of items; index i; key prefix + i) { <li>{i}: {item}</li> } @empty { <p>{emptyText}</p> }
		@for (const unusedItem of items; index unusedIndex) { <li /> }
		@for (const item of items) { <li>{item}</li> } @empty { <p>{item}</p> }
	</ul>
}`;
		expect(
			lint(code, {
				rules: { 'no-undef': 'error', 'no-unused-vars': 'error', 'init-declarations': 'error' },
			}),
		).toEqual([
			"1: no-unused-vars: 'unused' is defined but never used.",
			"5: no-unused-vars: 'unusedItem' is assigned a value but never used.",
			"5: no-unused-vars: 'unusedIndex' is defined but never used.",
			"6: no-undef: 'item' is not defined.",
		]);
	});

	it('scopes a @for with a var or bare head to the loop', () => {
		const code = `export function A({ items }) @{
	let target;
	<ul>
		@for (var item of items; index i) { <li>{item}{i}</li> } @empty { <p>{item}{i}</p> }
		@for (var other of items; index i) { <li>{other}{i}</li> }
		@for (target of items; index j) { <li>{j}</li> } @empty { <p>{target}{j}</p> }
	</ul>
}`;
		expect(lint(code, { rules: { 'no-undef': 'error', 'no-redeclare': 'error' } })).toEqual([
			"4: no-undef: 'item' is not defined.",
			"4: no-undef: 'i' is not defined.",
			"6: no-undef: 'j' is not defined.",
		]);
	});

	it('defines the reset function of a @catch in its scope, as the error is', () => {
		const code = `export function A() @{
	<div>
		@try { <b /> } @catch (e, reset) { <button onClick={() => reset()}>{e.message}</button> }
		@try { <b /> } @catch (error, unusedReset) { <p>{error.message}</p> }
		@try { <b /> } @catch (e) { <p>{e.message}</p> }
		<p>{reset}</p>
	</div>
}`;
		expect(lint(code, { rules: { 'no-undef': 'error', 'no-unused-vars': 'error' } })).toEqual([
			"4: no-unused-vars: 'unusedReset' is defined but never used.",
			"6: no-undef: 'reset' is not defined.",
		]);
	});

	it('resolves names in the pending block of a plain try', () => {
		const code = `export function App() {
	try { foo(); } pending { bar(); } catch (e) { baz(e); }
}`;
		expect(lint(code, { rules: { 'no-undef': 'error' } })).toEqual([
			"2: no-undef: 'foo' is not defined.",
			"2: no-undef: 'bar' is not defined.",
			"2: no-undef: 'baz' is not defined.",
		]);
	});

	it('locates the loop of a @for with any line break', () => {
		for (const line_break of ['\n', '\r\n', '\r', ' ']) {
			const code = [
				'export function A({ items }) @{',
				'\t<ul>',
				'\t\t@for (const item of items) { <li>{item}</li> }',
				'\t</ul>',
				'}',
			].join(line_break);
			const tsrx_for = (parseForESLint(code, { filePath: 'App.tsrx' }).ast as any).body[0]
				.declaration.body.render.children[1];
			expect(tsrx_for.loc.start).toEqual({ line: 3, column: 2 });
			expect(tsrx_for.loop.loc).toEqual({
				start: { line: 3, column: 3 },
				end: { line: 3, column: 48 },
			});
		}
	});

	it('reports a clause that no directive takes as a parse error (#1330)', () => {
		expect(
			lint('export function App({ ok }) @{\n\t<p>@if (ok) {<i />} note @else {<b />}</p>\n}\n'),
		).toEqual([
			'2: null: Parsing error: `@else` must come right after an `@if` block. To write it as text, write `&#64;else`.',
		]);
	});

	it('reports a JSX name written with a Unicode escape as a parse error at the escape', () => {
		const code = `export const x = <b ${String.fromCharCode(92)}u0074itle="t" />;\n`;
		const messages = new Linter().verify(
			code,
			{ files: ['**/*.tsrx'], languageOptions: { parser } },
			'App.tsrx',
		);

		expect(messages).toEqual([
			expect.objectContaining({
				fatal: true,
				line: 1,
				column: code.indexOf(String.fromCharCode(92)) + 1,
				message: 'Parsing error: Unicode escape sequence cannot appear here.',
			}),
		]);
	});

	it('reports a `-` in a JSX member name as a parse error', () => {
		// The parser records it when collecting, and reads the part as written.
		expect(lint('export const x = <X.A-b />;\n')).toEqual([
			'1: null: Parsing error: Identifier expected.',
		]);
		expect(lint('export const x = <X.A></X.A-b>;\n')).toEqual([
			"1: null: Parsing error: '>' expected.",
		]);
	});

	it('reports a return right in an @switch case as a parse error', () => {
		expect(
			lint(
				'export function App({ s }) @{\n\t<div>@switch (s) { @case 1: { return null; } @default: { <i /> } }</div>\n}\n',
			),
		).toEqual(['2: null: Parsing error: `return` is invalid inside `@switch` cases.']);
	});

	it('reports a break right in an @switch case as a parse error', () => {
		expect(
			lint(
				'export function App({ s }) @{\n\t<div>@switch (s) { @case 1: { <b /> break; } @default: { <i /> } }</div>\n}\n',
			),
		).toEqual(['2: null: Parsing error: `break` is invalid inside `@switch` cases.']);
	});

	it('reports a token that starts no statement as a parse error', () => {
		// The parser records it when collecting, and the tree leaves it out.
		expect(lint('export declare @dec class A {}\n')).toEqual([
			'1: null: Parsing error: Declaration or statement expected.',
		]);
		expect(lint('switch (a) {\n\tcase 1:\n\t\taccessor x;\n}\n')).toEqual([
			'3: null: Parsing error: Statement expected.',
		]);
	});

	it('reports a break or continue with no target as a parse error, as espree does', () => {
		expect(lint('function f() {\n\tcontinue;\n}\n')).toEqual([
			'2: null: Parsing error: Jump target cannot cross function boundary.',
		]);
		expect(lint('break;\n')).toEqual([
			"1: null: Parsing error: A 'break' statement can only be used within an enclosing iteration or switch statement.",
		]);
		expect(
			lint(
				'export function App({ s }) @{\n\t<div>@switch (s) { @case 1: { continue; } @default: { <i /> } }</div>\n}\n',
			),
		).toEqual(['2: null: Parsing error: Jump target cannot cross function boundary.']);
	});

	it('reports a plain try with only a pending block as a parse error', () => {
		const code = `export function App() @{
	try { <p>a</p> } pending { <p>loading</p> }
}`;
		expect(lint(code)).toEqual(['2: null: Parsing error: Missing catch or finally clause']);
		const [message] = new Linter().verify(
			code,
			{ files: ['**/*.tsrx'], languageOptions: { parser } },
			'App.tsrx',
		);
		expect([message.line, message.column]).toEqual([2, 2]);
	});

	it('accepts a plain try with a pending block and a catch or finally', () => {
		for (const clause of ['catch (e) { baz(e); }', 'finally { baz(); }']) {
			const code = `export function App() {
	try { foo(); } pending { bar(); } ${clause}
}`;
			expect(lint(code)).toEqual([]);
		}
	});

	it('gives each arm of an @if its own code path', () => {
		const code = `export function A({ n }) @{
	let x = 0;
	<div>
		@if (n) { throw new Error('a'); } @else if (n > 1) { <i /> } @else { <u /> }
		@if (n > 2) { x = 1; <b /> } @else { x = 2; <s /> }
		@if (n > 3) { throw new Error('c'); const late = 1; <p>{late}</p> }
		{x}
	</div>
}
export const B = ({ ok }) => @if (ok) { throw new Error('d'); } @else { <i /> };`;
		// Only `x = 0` is overwritten on every path, and only `late` follows a
		// `throw` in its own arm. (ESLint 9 words the first message differently.)
		expect(
			lint(code, {
				rules: { 'no-unreachable': 'error', 'no-useless-assignment': 'error' },
			}).map((message) => message.split(': ', 2).join(': ')),
		).toEqual(['2: no-useless-assignment', '6: no-unreachable']);
	});

	it('runs the blocks of a @try one after another', () => {
		// The README's known limitation: code path analysis doesn't know that
		// `@pending` and `@catch` run only when the body suspends or throws, so it
		// reports them, and the `@if` after them.
		const code = `export function A({ n }) @{
	<div>
		@try { throw new Error('b'); } @pending { <p /> } @catch (e) { <p>{String(e)}</p> }
		@if (n) { <i /> }
	</div>
}`;
		expect(
			lint(code, { rules: { 'no-unreachable': 'error' } }).map((message) =>
				message.split(': ', 2).join(': '),
			),
		).toEqual(['3: no-unreachable', '3: no-unreachable', '4: no-unreachable']);
	});

	it('visits the blocks of a @try in source order', () => {
		const names: string[] = [];
		lint(
			`export function A() @{
	@try { <a /> } @pending { <p /> } @catch (e) { <b /> }
}`,
			{
				plugins: {
					probe: {
						rules: {
							order: {
								create: () => ({
									'JSXOpeningElement > JSXIdentifier'(node: any) {
										names.push(node.name);
									},
								}),
							},
						},
					},
				},
				rules: { 'probe/order': 'error' },
			},
		);
		expect(names).toEqual(['a', 'p', 'b']);
	});

	it('visits the code in source order, with typescript-eslint keys', () => {
		const starts: number[] = [];
		lint(
			`export function F(log: any, n: number) {
	L: {
		log(n);
	}
	switch (n) {
		case n:
			log(n);
	}
	log<typeof n>(n);
	log<number>\`x\${n}\`;
}
class C {
	@dec m<T>(this: C, value: T) {}
	@dec static p = 1;
}
type Fn = <T>(value: T) => T;
type Mapped<T> = { [K in keyof T]: T[K] };`,
			{
				plugins: {
					probe: {
						rules: {
							order: {
								create: () => ({
									Identifier(node: any) {
										starts.push(node.range[0]);
									},
								}),
							},
						},
					},
				},
				rules: { 'probe/order': 'error' },
			},
		);
		expect(starts.length).toBeGreaterThan(20);
		expect(starts).toEqual([...starts].sort((a, b) => a - b));
	});

	it('gives no-useless-assignment a case test, a label and type arguments in order', () => {
		// The core rule reported each of these, since ESLint visited a label after
		// its statement, a case's test after its consequent and a call's type
		// arguments after its arguments. Espree reports none of the first two.
		const reported = (code: string) =>
			new Linter()
				.verify(
					code,
					{
						files: ['**/*.tsrx'],
						languageOptions: { parser },
						rules: { 'no-useless-assignment': 'error' },
					},
					'App.tsrx',
				)
				.map((message) => `${message.line}:${message.column}`);
		expect(
			reported(
				`export function f(n, log) { let x = 0; switch (n) { case x: return 1; default: return 2; } }`,
			),
		).toEqual([]);
		expect(
			reported(`export function f(n, log) { let x = 0; L: { log(x); const v = 1; log(v); } }`),
		).toEqual([]);
		// `c = 0` is overwritten; `c = g()` is read.
		expect(
			reported(`export function f(g: any, log: any) { let c = 0; c = g(); log<typeof c>(c); }`),
		).toEqual(['1:43']);
	});

	it('lints the decorator of an index signature', () => {
		// ESLint gives every node it visits a parent, and no-undef reads the parent
		// of each reference scope analysis finds, so a decorator ESLint skipped
		// crashed it.
		expect(
			lint(`export class C { @missing [key: string]: unknown; }`, {
				rules: { 'no-undef': 'error' },
			}),
		).toContain("1: no-undef: 'missing' is not defined.");
	});

	it('visits no comment as a node', () => {
		// ESLint leaves alone a comment that is all a JSX expression container
		// holds, but only when it finds the container's empty expression there.
		expect(
			lint(
				`export function A() {
	return (
		<div>
			{/* note */}
			<b />
		</div>
	);
}`,
				{ rules: { 'no-inline-comments': 'error' } },
			),
		).toEqual([]);
	});

	it('lists every child of the TypeScript nodes it shapes, once', () => {
		const code = `type Fn = <T>(a: T, ...rest: T[]) => T;
type Ctor = abstract new (a: string) => object;
interface Api<T> extends Base<T> {
	(a: T): void;
	new (a: T): Api<T>;
	method<U>(a: U): U;
}
type Mapped<T> = { readonly [K in keyof T as \`k\${string & K}\`]-?: T[K] };
type Imported = import('./types').Foo<string>;
type Json = typeof import('./data.json', { with: { type: 'json' } });
class Box<T> extends Base<T> implements Api<T> {
	@dec method<U>(this: Box<T>, value: U): U {
		return value;
	}
}
const Anonymous = class extends Base<string> {};
const typed = <Box<string> label="a" />;
class Recovered {
	@dec static {}
	@dec [key: string]: unknown;
}
export function App() @{
	@try { <b /> } @catch (error, reset) { <i onClick={reset}>{String(error)}</i> }
}`;
		const { ast, visitorKeys } = parseForESLint(code, { filePath: 'App.tsrx' });
		const is_node = (value: any) =>
			value && typeof value === 'object' && typeof value.type === 'string';
		const seen = new Set<any>();
		const missing: string[] = [];
		const visit = (node: any) => {
			if (!is_node(node)) return;
			expect(seen.has(node)).toBe(false);
			seen.add(node);
			const keys = visitorKeys![node.type];
			for (const [key, value] of Object.entries(node)) {
				if (
					key === 'parent' ||
					key.endsWith('Comments') ||
					key === 'comments' ||
					key === 'tokens'
				) {
					continue;
				}
				const children = Array.isArray(value)
					? value.filter(is_node)
					: is_node(value)
						? [value]
						: [];
				if (keys && children.length && !keys.includes(key)) missing.push(`${node.type}.${key}`);
			}
			for (const key of keys ?? Object.keys(node).filter((key) => key !== 'parent')) {
				const value = node[key];
				for (const child of Array.isArray(value) ? value : [value]) visit(child);
			}
		};
		visit(ast);
		expect(missing).toEqual([]);
		expect(seen.size).toBeGreaterThan(100);
	});

	it('keeps hooks in a @try body on one path, outside any try', () => {
		// Test doubles for two checks in eslint-plugin-react-hooks, which isn't a
		// dependency here: `use()` under a `TryStatement` or `CatchClause`, and a hook
		// that some path to the end skips.
		const seen: string[] = [];
		const code = `export function A({ p }) @{
	<div>
		@try {
			const data = use(p);
			const b = useB();
			<p>{data}{b}</p>
		} @pending {
			const s = use(p);
			<s>{s}</s>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`;
		lint(code, {
			plugins: {
				probe: {
					rules: {
						hooks: {
							create: () => {
								const paths: Set<any>[] = [];
								return {
									onCodePathStart: () => paths.push(new Set()),
									onCodePathEnd: () => paths.pop(),
									onCodePathSegmentStart: (segment: any) => paths.at(-1)!.add(segment),
									onCodePathSegmentEnd: (segment: any) => paths.at(-1)!.delete(segment),
									'CallExpression[callee.name=/^use/]'(node: any) {
										let in_try = false;
										for (let parent = node.parent; parent; parent = parent.parent) {
											if (parent.type === 'TryStatement' || parent.type === 'CatchClause')
												in_try = true;
										}
										seen.push(
											`${node.callee.name} in a try: ${in_try}, segments: ${[...paths.at(-1)!].map((segment) => segment.id)}`,
										);
									},
								};
							},
						},
					},
				},
			},
			rules: { 'probe/hooks': 'error' },
		});
		expect(seen).toEqual([
			'use in a try: false, segments: s2_1',
			'useB in a try: false, segments: s2_1',
			'use in a try: false, segments: s2_1',
		]);
	});

	it('shows ESLint the if statement of an @if, and the blocks of a @try', () => {
		const code = `export function A({ n }) @{
	<div>
		@if (n) { <i /> } @else { <u /> }
		@try { <b /> } @pending { <p /> } @catch (e) { <s /> }
		@try { <b /> } @pending { <p /> }
	</div>
}`;
		const [, tsrx_if, , tsrx_try, , pending_only] = (
			parseForESLint(code, { filePath: 'App.tsrx' }).ast as any
		).body[0].declaration.body.render.children;
		expect(tsrx_if.type).toBe('JSXIfExpression');
		expect(tsrx_if.statement).toMatchObject({
			type: 'IfStatement',
			loc: { start: { line: 3, column: 3 }, end: { line: 3, column: 35 } },
			test: { name: 'n' },
			consequent: { type: 'BlockStatement' },
			alternate: { type: 'BlockStatement' },
		});
		for (const tsrx_try_node of [tsrx_try, pending_only]) {
			expect(tsrx_try_node.type).toBe('JSXTryExpression');
			expect(tsrx_try_node.statement).toBeUndefined();
			expect(tsrx_try_node.block.type).toBe('BlockStatement');
			expect(tsrx_try_node.pending.type).toBe('BlockStatement');
		}
		expect(tsrx_try.handler.type).toBe('CatchClause');
	});

	it('gives TypeScript function types the params ESLint reads', () => {
		const code = `type Fn = (a: number, b: string, c: boolean) => void;
type Ctor = new (a, b, c) => object;
interface Api {
	(a, b, c): void;
	new (a, b, c): Api;
	method(a, b, c): void;
}
export function Button(props: { onPress?: () => void }) @{
	<button onClick={props.onPress}>{'ok'}</button>
}`;
		expect(lint(code, { rules: { 'max-params': ['error', 2] } })).toEqual([
			'1: max-params: Function has too many parameters (3). Maximum allowed is 2.',
		]);
		const [fn, ctor, api] = (parseForESLint(code, { filePath: 'App.tsrx' }).ast as any).body;
		for (const node of [fn.typeAnnotation, ctor.typeAnnotation, ...api.body.body]) {
			expect(node.params.map((param: any) => param.name)).toEqual(['a', 'b', 'c']);
		}
	});

	it('leaves indent to skip a {name} shorthand attribute, as the README says (#1153)', () => {
		const code = `export function App({ fetchProject }) @{
	<Child
		{fetchProject}
		label="a"
	/>
}`;
		// `indent` looks for the `=` between an attribute's name and value.
		expect(() => lint(code, { rules: { indent: ['error', 'tab'] } })).toThrow(
			/Cannot read properties of null \(reading 'range'\)/,
		);
		expect(
			lint(code, {
				rules: { indent: ['error', 'tab', { ignoredNodes: ['JSXAttribute[shorthand=true]'] }] },
			}),
		).toEqual([]);
	});

	it('gives jsx-ast-utils a {name} shorthand attribute as a JSXAttribute', () => {
		// jsx-ast-utils' `propName` and `getPropValue`, which eslint-plugin-react
		// and eslint-plugin-jsx-a11y call on every attribute that is not a spread.
		const prop_name = (prop: any) => {
			if (prop.type !== 'JSXAttribute') {
				throw new Error('The prop must be a JSXAttribute collected by the AST parser.');
			}
			return prop.name.name;
		};
		const prop_value = (prop: any) => {
			if (prop.value === null) return true;
			const value =
				prop.value.type === 'JSXExpressionContainer' ? prop.value.expression : prop.value;
			return value.type === 'Identifier' ? value.name : value.value;
		};
		const props: string[] = [];
		const messages = lint(
			`export function App({ onClick }) @{
	<button {onClick} type="submit" />
}`,
			{
				plugins: {
					probe: {
						rules: {
							props: {
								create: (context) => ({
									JSXOpeningElement(node: any) {
										for (const prop of node.attributes) {
											props.push(`${prop_name(prop)}=${prop_value(prop)}`);
										}
									},
								}),
							},
						},
					},
				},
				rules: { 'no-unused-vars': 'error', 'probe/props': 'error' },
			},
		);

		expect(messages).toEqual([]);
		expect(props).toEqual(['onClick=onClick', 'type=submit']);
	});

	it('shows rules the name of a dynamic tag as the JSX name it mirrors', () => {
		// jsx-ast-utils' `elementType`, which eslint-plugin-react and
		// eslint-plugin-jsx-a11y use for the tag name, and the tag that
		// eslint-plugin-react's `no-danger` reads for each attribute.
		const element_type = (name: any): string =>
			name.type === 'JSXMemberExpression'
				? `${element_type(name.object)}.${name.property.name}`
				: name.name;
		const no_danger_tag = (name: any) => name.name || `${name.object.name}.${name.property.name}`;
		const names: string[] = [];
		lint(
			`export function App({ as, ui, icons, key, pick }) @{
	<>
		<{as} class="box">{'hi'}</{as}>
		<{ ui.Box } class="box" />
		<{this.items.Item} class="box" />
		<{'div'} class="box" />
		<{icons[key]} class="box" />
		<{pick()} class="box"></{pick()}>
	</>
}`,
			{
				plugins: {
					probe: {
						rules: {
							names: {
								create: (context) => {
									const text = (node: any) => context.sourceCode.getText(node);
									const record = (node: any) => {
										const { name } = node;
										const parts =
											name.type === 'JSXMemberExpression'
												? ` (${text(name.object)} . ${text(name.property)})`
												: '';
										names.push(
											`${node.type === 'JSXOpeningElement' ? '<' : '</'}${element_type(name)} ` +
												`${name.type} ${text(name)}${parts}`,
										);
										if (node.attributes?.length) no_danger_tag(name);
									};
									return { JSXOpeningElement: record, JSXClosingElement: record };
								},
							},
						},
					},
				},
				rules: { 'probe/names': 'error' },
			},
		);

		expect(names).toEqual([
			'<as JSXIdentifier {as}',
			'</as JSXIdentifier {as}',
			'<ui.Box JSXMemberExpression { ui.Box } (ui . Box)',
			'<this.items.Item JSXMemberExpression {this.items.Item} (this.items . Item)',
			// Shapes JSX names can't show get a synthetic name.
			"<tsrx-dynamic-tag JSXIdentifier {'div'}",
			'<tsrx-dynamic-tag JSXIdentifier {icons[key]}',
			'<tsrx-dynamic-tag JSXIdentifier {pick()}',
			'</tsrx-dynamic-tag JSXIdentifier {pick()}',
		]);
	});

	it('resolves the expression of a dynamic tag once per element', () => {
		const code = `import { icons, pick, unused } from './x';
export function App({ as, ui, key }) @{
	<>
		<{as} />
		<{ui.Box}>{'x'}</{ui.Box}>
		<{icons[key]} />
		<{pick()} />
		<{Missing} />
		<{missing.Box}>{'y'}</{missing.Box}>
	</>
}`;
		// eslint-scope adds JSX references of its own when JSX is enabled.
		for (const jsx of [false, true]) {
			const messages = new Linter().verify(
				code,
				{
					files: ['**/*.tsrx'],
					languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx } } },
					rules: { 'no-undef': 'error', 'no-unused-vars': 'error' },
				},
				'App.tsrx',
			);
			expect(messages.map((m) => `${m.line}:${m.column} ${m.ruleId}: ${m.message}`)).toEqual([
				"1:23 no-unused-vars: 'unused' is defined but never used.",
				"8:5 no-undef: 'Missing' is not defined.",
				"9:5 no-undef: 'missing' is not defined.",
			]);
		}
	});

	it('reads no reference from a closing tag', () => {
		const code = `export function App() @{
	<>
		<style>.a { color: red; }</style>
		<div class="a" />
	</>
}`;
		for (const jsx of [false, true]) {
			expect(
				lint(code, {
					languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx } } },
					rules: { 'no-undef': 'error' },
				}),
			).toEqual([]);
		}
	});

	it('keeps the expression of a dynamic tag in view of rules', () => {
		const code = `export class List {
	Item = 'li';
	render() @{
		<{this.Item}>{'a'}</{this.Item}>
	}
}
export function Icon({ icons }) @{
	<{icons['Home']} class="icon"></{icons['Home']}>
}
`;
		const { output, messages } = new Linter().verifyAndFix(
			code,
			{
				files: ['**/*.tsrx'],
				languageOptions: { parser },
				rules: { 'class-methods-use-this': 'error', 'dot-notation': 'error' },
			},
			'App.tsrx',
		);

		expect(messages).toEqual([]);
		expect(output).toBe(code.replaceAll("icons['Home']", 'icons.Home'));
	});

	it('keeps the braces of a dynamic tag when a rule fixes around its name', () => {
		// Fixes as eslint-plugin-react's `jsx-tag-spacing`, `jsx-first-prop-new-line`
		// and `jsx-closing-bracket-location` make them, from the name's range.
		const code = `export function App({ as }) @{
	< { as }
		class="box"  >{'hi'}</{ as }>
}`;
		const { output, messages } = new Linter().verifyAndFix(
			code,
			{
				files: ['**/*.tsrx'],
				languageOptions: { parser },
				plugins: {
					probe: {
						rules: {
							spacing: {
								meta: { fixable: 'whitespace' },
								create: (context) => ({
									JSXOpeningElement(node: any) {
										const opening = context.sourceCode.getTokenBefore(node.name)!;
										const [first] = node.attributes;
										const edits: Array<[number, number, string]> = [
											[opening.range[1], node.name.range[0], ''],
											[node.name.range[1], first.range[0], ' '],
											[first.range[1], node.range[1], '>'],
										];
										const { text } = context.sourceCode;
										if (edits.every(([start, end, value]) => text.slice(start, end) === value)) {
											return;
										}
										context.report({
											node,
											message: 'spacing',
											fix: (fixer) =>
												edits.map(([start, end, value]) =>
													fixer.replaceTextRange([start, end], value),
												),
										});
									},
								}),
							},
						},
					},
				},
				rules: { 'probe/spacing': 'error' },
			},
			'App.tsrx',
		);

		expect(messages).toEqual([]);
		expect(output).toBe(`export function App({ as }) @{
	<{ as } class="box">{'hi'}</{ as }>
}`);
	});

	it('gives ESLint a component as a function, at the places in the source', () => {
		const code = `export default component Field<T extends Item>(
	label: string,
	hint?: string,
	size: 'm' | 'l' = 'm',
	'aria-label' as ariaLabel?: string,
	range as { min, max }: Range,
	...rest: InputProps
) renders? (Header | ui.Banner) {
	return <input title={label} {...rest} />;
}`;
		const { ast, visitorKeys } = parseForESLint(code, { filePath: 'App.tsrx' });
		const text = (node: any) => code.slice(...(node.range as [number, number]));
		const component = (ast as any).body[0].declaration;
		expect(component).toMatchObject({
			type: 'FunctionDeclaration',
			component: true,
			id: { name: 'Field' },
			returnType: { typeAnnotation: { type: 'TSTypeOperator', operator: 'renders?' } },
			body: { type: 'BlockStatement' },
		});
		expect(text(component)).toBe(code.slice('export default '.length));
		expect(text(component.returnType)).toBe('renders? (Header | ui.Banner)');

		expect(component.params.map((param: any) => [param.type, text(param)])).toEqual([
			['ComponentParameter', 'label: string'],
			['ComponentParameter', 'hint?: string'],
			['ComponentParameter', "size: 'm' | 'l' = 'm'"],
			['ComponentParameter', "'aria-label' as ariaLabel?: string"],
			['ComponentParameter', 'range as { min, max }: Range'],
			['RestElement', '...rest: InputProps'],
		]);
		// Strings, since rules such as `jsdoc/require-param` read `name` as in an `Identifier`.
		expect(component.params.map((param: any) => param.name)).toEqual([
			'label',
			'hint',
			'size',
			'aria-label',
			'range',
			undefined,
		]);

		// ESLint visits each word once, inside its parent.
		const names: string[] = [];
		const visit = (node: any, parent: any) => {
			if (typeof node?.type !== 'string') return;
			expect(node.range[0]).toBeGreaterThanOrEqual(parent.range[0]);
			expect(node.range[1]).toBeLessThanOrEqual(parent.range[1]);
			const [before] = code.slice(0, node.range[0]).split('\n').slice(-1);
			expect(node.loc.start).toMatchObject({
				line: code.slice(0, node.range[0]).split('\n').length,
				column: before.length,
			});
			if (node.type === 'Identifier') names.push(node.name);
			for (const key of visitorKeys![node.type] ?? Object.keys(node)) {
				for (const child of [node[key]].flat()) visit(child, node);
			}
		};
		visit(component, component);
		expect(names.join(' ')).toBe(
			'Field T Item label hint size ariaLabel min min max max Range rest InputProps ' +
				'Header ui Banner label rest',
		);
	});

	it('resolves the names of a component as those of a function', () => {
		const code = `import { Header, Unused, SIZE } from './header';
component Local(title: string) @{ <h2>{title}</h2> }
component Dead() @{ <i /> }
export component Field<T extends Node>(
	label: string,
	hint?: string,
	size: number = SIZE,
	'aria-label' as ariaLabel?: string,
	range as { min, max }: Range,
	children: T,
	...rest: InputProps
) renders T {
	const list = [1].map((label) => label + min);
	return <Header {label} aria-label={ariaLabel} {...rest}><Local title={list} />{children}</Header>;
}`;
		expect(
			lint(code, {
				languageOptions: { parser, parserOptions: { ecmaFeatures: { jsx: true } } },
				rules: {
					'no-undef': 'error',
					'no-unused-vars': 'error',
					'no-shadow': 'error',
					'no-redeclare': 'error',
				},
			}),
		).toEqual([
			"1: no-unused-vars: 'Unused' is defined but never used.",
			"3: no-unused-vars: 'Dead' is defined but never used.",
			// Unlike a function's own parameters, whatever follows them.
			"6: no-unused-vars: 'hint' is defined but never used.",
			"7: no-unused-vars: 'size' is assigned a value but never used.",
			"9: no-unused-vars: 'max' is defined but never used.",
			"13: no-shadow: 'label' is already declared in the upper scope on line 5 column 2.",
		]);
		// As for a function, rules report a name declared twice.
		const twice = `export component A(a: string, a: string) @{ <b title={missing}>{a}</b> }`;
		expect(lint(twice, { rules: { 'no-redeclare': 'error', 'no-undef': 'error' } })).toEqual([
			"1: no-redeclare: 'a' is already defined.",
			"1: no-undef: 'missing' is not defined.",
		]);
	});

	it('gives a component the code path of a function', () => {
		const code = `export component A(a: string, b: string = 'b', c: string) {
	if (a) return null;
	return <b title={b}>{c}</b>;
	c();
}
export const after = 1;`;
		expect(
			lint(code, {
				rules: {
					'no-unreachable': 'error',
					'consistent-return': 'error',
					'default-param-last': 'error',
				},
			}),
		).toEqual(['4: no-unreachable: Unreachable code.']);
	});

	it('lets rules fix the parameters of a component without breaking it', () => {
		// As an object pattern, the parameters crashed rules that look for its braces,
		// and others took the parentheses for them.
		const code = `export component Header(title: string) renders Title @{
	<Title {title} />
}
export component Field(
	'aria-label' as label: string,
	hint: string
) @{
	<b title={label}>{hint}</b>
}`;
		const { output, messages } = new Linter().verifyAndFix(
			code,
			{
				files: ['**/*.tsrx'],
				languageOptions: { parser },
				rules: {
					indent: ['error', 'tab', { ignoredNodes: ['JSXAttribute[shorthand=true]'] }],
					'object-curly-newline': 'error',
					'object-curly-spacing': ['error', 'always'],
					'no-extra-parens': 'error',
					'function-paren-newline': 'error',
					'comma-dangle': ['error', 'always-multiline'],
				},
			},
			'App.tsrx',
		);
		expect(messages).toEqual([]);
		expect(output).toBe(code.replace('hint: string\n', 'hint: string,\n'));
	});

	it('adds no comma after the rest parameter of a component', () => {
		const code = `export component Link(
	href: string,
	...rest: LinkProps
) @{
	<a {href} {...rest} />
}`;
		for (const option of ['always', 'always-multiline']) {
			expect(lint(code, { rules: { 'comma-dangle': ['error', option] } }), option).toEqual([]);
		}
	});

	it.each([
		['component header() @{ <b /> }', 11, "A component's name starts with a capital letter"],
		["component A(a: string, 'a' as b: string) @{ <b /> }", 24, "already has a prop named 'a'"],
		['component A(a) @{ <b /> }', 13, 'A component parameter needs a type.'],
		['component A({ a }: Props) @{ <b /> }', 13, 'Each parameter of a component is one prop.'],
		['component A(class: string) @{ <b /> }', 13, "'class' can't be a variable's name."],
		['component A(...[a]: string[]) @{ <b /> }', 16, "The other props aren't a list."],
		["component A(a: string) { a = 'b'; return a; }", 26, "'a' is a prop"],
		['async component A() @{ <b /> }', 1, "'async' can't be used on a component."],
		['component A(): Node @{ <b /> }', 14, 'A component has no return type.'],
		["component A() renders 'b' @{ <b /> }", 23, "'renders' takes a component's name"],
		['component A() renders B | C @{ <b /> }', 25, "A union after 'renders' needs parentheses"],
		[
			'function a(): renders B { return <B />; }',
			15,
			'Only a component can declare what it renders.',
		],
		['component A() { component B() @{ <b /> } return <B />; }', 27, "'B' is declared in another"],
		['component A() @{ <b>{this.a}</b> }', 22, "A component has no 'this'."],
	])('reports a mistake in a component as a parse error: %s', (code, column, message) => {
		expect(
			new Linter().verify(
				`\n${code}`,
				{ files: ['**/*.tsrx'], languageOptions: { parser } },
				'App.tsrx',
			),
		).toEqual([
			expect.objectContaining({
				fatal: true,
				line: 2,
				column,
				message: expect.stringContaining(message),
			}),
		]);
	});

	it('reads renders types outside a component', () => {
		expect(lint('export type Slot = renders? (Header | Banner);')).toEqual([]);
	});
});
