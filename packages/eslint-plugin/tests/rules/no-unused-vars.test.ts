import { describe, expect, it } from 'vitest';
import { Linter, RuleTester } from 'eslint';
import rule from '../../src/rules/no-unused-vars.js';
import * as parser from '@tsrx/eslint-parser';

const ruleTester = new RuleTester({ languageOptions: { parser } });

const list = (head: string) => `export function List({ items }) @{
	<ul>
		@for (${head}) { <li>{item.name}</li> }
	</ul>
}`;

const field = (params: string) =>
	`export component Field(${params}) @{ <b {...rest}>{label}{max}</b> }`;

ruleTester.run('no-unused-vars', rule, {
	valid: [
		{
			code: field('label: string, max: number, variant: string, ...rest: Props'),
			options: [{ ignoreRestSiblings: true }],
		},
		{
			code: field('variant: string, ...{ label, max, ...rest }: Props'),
			options: [{ ignoreRestSiblings: true }],
		},
		list('const item of items; index i; key i'),
		`export function List({ items }) @{
	<ul>
		@for (const item of items; index i) { <li>{i}: {item}</li> }
	</ul>
}`,
	],
	invalid: [
		{
			code: list('const item of items; index i'),
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [
						{
							messageId: 'removeVar',
							data: { varName: 'i' },
							output: list('const item of items'),
						},
					],
				},
			],
		},
		{
			code: list('const item of items; index i; key item.id'),
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [
						{ messageId: 'removeVar', output: list('const item of items; key item.id') },
					],
				},
			],
		},
		{
			code: list('const item of items; /* row */ index i'),
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [{ messageId: 'removeVar', output: list('const item of items') }],
				},
			],
		},
		// A `component` parameter goes whole, with a comma.
		...[
			["hint: string = 'x', label: string", ' label: string'],
			["label: string, 'data-hint' as hint: string", 'label: string'],
			['label: string, hint: string, max: number', 'label: string, max: number'],
			["label: string, hint: string = 'x', max: number", 'label: string, max: number'],
			['label: string, ...hint: Props', 'label: string'],
			["'data-hint' as hint: string,", ''],
			["'data-hint' as hint: string", ''],
			// Inside a pattern, the core rule's suggestion holds.
			['range as { hint, max }: Range', 'range as {  max }: Range'],
		].map(([params, output]) => ({
			code: field(params),
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [{ messageId: 'removeVar', output: field(output) }],
				},
			],
		})),
		// `ignoreRestSiblings` covers the props beside a rest, not one with a default,
		// as in a function.
		{
			code: field("label: string, hint: string = 'x', ...rest: Props"),
			options: [{ ignoreRestSiblings: true }],
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [{ messageId: 'removeVar', output: field('label: string, ...rest: Props') }],
				},
			],
		},
		// `...{ label, max }` names two more props, so nothing takes the rest.
		...['...{ label, max }: Props', '...{}: Props'].map((others) => ({
			code: field(`hint: string, ${others}`),
			options: [{ ignoreRestSiblings: true }],
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [{ messageId: 'removeVar', output: field(` ${others}`) }],
				},
			],
		})),
		{
			code: field('_label: string, ...rest: Props').replace('{label}', '{_label}'),
			options: [
				{ ignoreRestSiblings: true, argsIgnorePattern: '^_', reportUsedIgnorePattern: true },
			],
			errors: [{ messageId: 'usedIgnoredVar' }],
		},
		// Every other variable gets the core rule's report and suggestion.
		{
			code: `const unused = 1;
export function App() @{
	<p />
}`,
			errors: [
				{
					messageId: 'unusedVar',
					suggestions: [
						{
							messageId: 'removeVar',
							output: `
export function App() @{
	<p />
}`,
						},
					],
				},
			],
		},
	],
});

describe('no-unused-vars', () => {
	it('reports what the core rule reports, with its suggestions, outside @for indexes', () => {
		const code = `import { a, b } from './x';
export function f(unused, used) { return used + a; }
const { c, ...rest } = obj; let d = 1; d = 2;
try { f(); } catch (e) {}
export function List({ items, extra }) @{
	<ul>
		@for (const item of items; index i) { <li>{i}</li> }
		@if (items.length) { const local = 1; <p /> }
		@try { <b /> } @catch (error, reset) { <i /> }
	</ul>
}`;
		const options = { args: 'all', ignoreRestSiblings: false };
		const lint = (config: Linter.Config) =>
			new Linter()
				.verify(code, { files: ['**/*.tsrx'], languageOptions: { parser }, ...config }, 'App.tsrx')
				.map(({ ruleId, ...message }) => message);
		const messages = lint({ rules: { 'no-unused-vars': ['error', options] } });

		expect(messages.length).toBeGreaterThan(5);
		expect(
			lint({
				plugins: { tsrx: { rules: { 'no-unused-vars': rule } } },
				rules: { 'tsrx/no-unused-vars': ['error', options] },
			}),
		).toEqual(messages);
	});
});
