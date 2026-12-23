import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHighlighter } from 'shiki';
import { createOnigurumaEngine } from 'shiki/engine/oniguruma';
import { beforeAll, describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));

/**
 * The extension ships a copy of this grammar in `syntaxes/` (written by
 * `pnpm regenerate-textmate` at package time and not checked in), so the
 * assertions run against the source grammar.
 */
const grammar = JSON.parse(
	readFileSync(resolve(__dirname, '../../../grammars/textmate/tsrx.tmLanguage.json'), 'utf8'),
);

/** @typedef {{ content: string, scopes: string[] }} ScopedToken */

/** @type {import('shiki').Highlighter} */
let highlighter;

/**
 * Loads only the TSRX grammar, without the CSS and TypeScript grammars that
 * `<style>` and `<script>` bodies embed, as Shiki's grammar registry does when it
 * tests each language on its own.
 *
 * @type {import('shiki').Highlighter}
 */
let tsrxOnlyHighlighter;

beforeAll(async () => {
	highlighter = await createHighlighter({
		themes: ['nord'],
		langs: ['css', 'typescript', { ...grammar, name: 'tsrx' }],
		engine: createOnigurumaEngine(import('shiki/wasm')),
	});
	tsrxOnlyHighlighter = await createHighlighter({
		themes: ['nord'],
		langs: [{ ...grammar, name: 'tsrx' }],
		engine: createOnigurumaEngine(import('shiki/wasm')),
	});
});

/**
 * Tokenize TSRX source and return every non-blank token with its scope stack
 * (the root `source.tsrx` scope is omitted).
 *
 * @param {string} code
 * @param {import('shiki').Highlighter} [using]
 * @returns {ScopedToken[]}
 */
function tokenize(code, using = highlighter) {
	const lines = using.codeToTokensBase(code, {
		// The TSRX grammar is registered at runtime, not one of shiki's bundled ids.
		lang: /** @type {import('shiki').BundledLanguage} */ (/** @type {unknown} */ ('tsrx')),
		theme: 'nord',
		includeExplanation: 'scopeName',
	});
	/** @type {ScopedToken[]} */
	const tokens = [];
	for (const line of lines) {
		for (const token of line) {
			for (const explanation of token.explanation ?? []) {
				if (explanation.content.trim() === '') continue;
				tokens.push({
					content: explanation.content,
					scopes: explanation.scopes.map((scope) => scope.scopeName).slice(1),
				});
			}
		}
	}
	return tokens;
}

/**
 * @param {ScopedToken[]} tokens
 * @param {string} content
 * @param {number} [occurrence]
 * @returns {ScopedToken}
 */
function find(tokens, content, occurrence = 0) {
	const matches = tokens.filter((token) => token.content === content);
	const token = matches[occurrence];
	if (!token) {
		throw new Error(
			`Token ${JSON.stringify(content)} #${occurrence} not found in:\n${tokens
				.map((entry) => `${JSON.stringify(entry.content)} ${entry.scopes.join(' ')}`)
				.join('\n')}`,
		);
	}
	return token;
}

describe('TSRX TextMate grammar: <style> blocks', () => {
	it('highlights a self-closing <style apply={…} /> as a style tag with a JS expression', () => {
		const tokens = tokenize(
			['function App() @{', '  <style apply={theme} />', '  <div />', '}'].join('\n'),
		);

		expect(find(tokens, '<').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.begin.js']),
		);
		expect(find(tokens, 'style').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'apply').scopes).toEqual(
			expect.arrayContaining(['meta.tag.attributes.js', 'entity.other.attribute-name.js']),
		);
		expect(find(tokens, 'theme').scopes).toEqual(
			expect.arrayContaining(['meta.embedded.expression.js', 'variable.other.readwrite.js']),
		);
		expect(find(tokens, '/>').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		// The tag closes at `/>`: the following element is a regular JSX tag.
		expect(find(tokens, 'div').scopes).toContain('meta.tag.js');
		expect(find(tokens, 'div').scopes).not.toContain('style.tag.js');
		expect(tokens.some((token) => token.scopes.includes('source.css'))).toBe(false);
	});

	it('highlights an array apply value as JS inside a self-closing style', () => {
		const tokens = tokenize('<style apply={[base, theme]} />');

		expect(find(tokens, '[').scopes).toEqual(
			expect.arrayContaining([
				'style.tag.js',
				'meta.embedded.expression.js',
				'meta.array.literal.js',
			]),
		);
		expect(find(tokens, 'base').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, '/>').scopes).toContain('punctuation.definition.tag.end.js');
	});

	it('scopes the body of <style apply={…}>…</style> as CSS', () => {
		const tokens = tokenize(
			[
				'function App() @{',
				'  <style apply={theme}>',
				'    .card { color: red; }',
				'  </style>',
				'  <div />',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'theme').scopes).toEqual(
			expect.arrayContaining(['meta.tag.attributes.js', 'variable.other.readwrite.js']),
		);
		expect(find(tokens, '>').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, 'card').scopes).toEqual(
			expect.arrayContaining(['source.css', 'entity.other.attribute-name.class.css']),
		);
		expect(find(tokens, 'color').scopes).toEqual(
			expect.arrayContaining(['source.css', 'support.type.property-name.css']),
		);
		expect(find(tokens, '</').scopes).toContain('punctuation.definition.tag.begin.js');
		expect(find(tokens, 'style', 1).scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'div').scopes).toContain('meta.tag.js');
	});

	it('does not end the tag at a `>` inside the apply expression', () => {
		const tokens = tokenize(
			['<style apply={(x) => x > 1 ? big : small}>', '  div { color: red; }', '</style>'].join(
				'\n',
			),
		);

		expect(find(tokens, '=>').scopes).toEqual(
			expect.arrayContaining(['meta.embedded.expression.js', 'storage.type.function.arrow.js']),
		);
		expect(find(tokens, '>').scopes).toEqual(
			expect.arrayContaining(['meta.embedded.expression.js', 'keyword.operator.relational.js']),
		);
		expect(find(tokens, '>', 1).scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, 'div').scopes).toEqual(
			expect.arrayContaining(['source.css', 'entity.name.tag.css']),
		);
	});

	it('closes a self-closing style whose apply expression contains `>`', () => {
		const tokens = tokenize('<style apply={(x) => x > 1 ? big : small} />\n<div />');

		expect(find(tokens, '/>').scopes).toContain('style.tag.js');
		expect(find(tokens, 'div').scopes).toContain('meta.tag.js');
		expect(find(tokens, 'div').scopes).not.toContain('style.tag.js');
	});

	it('keeps the plain <style>…</style> form scoped as CSS', () => {
		const tokens = tokenize('<style>\n  div { color: red; }\n</style>');

		expect(find(tokens, 'div').scopes).toEqual(
			expect.arrayContaining(['source.css', 'entity.name.tag.css']),
		);
		expect(find(tokens, '</').scopes).toContain('style.tag.js');
	});

	it('closes a <style> block at a closing tag with whitespace before its >, as the compiler does', () => {
		const tokens = tokenize(
			[
				'export function App() @{',
				'  <div>',
				'    <style>.a { color: red; }</style >',
				'    <p class="a">{text}</p>',
				'  </div>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'color').scopes).toContain('source.css');
		expect(find(tokens, 'style', 1).scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, '>', 2).scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain('style.tag.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, 'text').scopes).not.toContain('style.tag.js');
	});

	it('closes a <style> block whose closing tag has a line break before its >', () => {
		const tokens = tokenize(
			[
				'export function App() @{',
				'  <div>',
				'    <style>',
				'      .a { color: red; }',
				'    </style',
				'    >',
				'    <p class="a">{text}</p>',
				'  </div>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'style', 1).scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain('style.tag.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, 'text').scopes).not.toContain('style.tag.js');
	});
});

describe('TSRX TextMate grammar: without the CSS and TypeScript grammars', () => {
	/**
	 * @param {ScopedToken[]} tokens
	 * @returns {ScopedToken[]}
	 */
	const invalid = (tokens) =>
		tokens.filter((token) => token.scopes.some((scope) => scope.startsWith('invalid.')));

	it('closes an assigned <style> block and highlights the code after it', () => {
		const tokens = tokenize(
			[
				'const theme = <style>',
				'  .done { color: red; }',
				'</style>;',
				'',
				'export function App() @{',
				'  <p class={theme.done} />',
				'}',
			].join('\n'),
			tsrxOnlyHighlighter,
		);

		expect(find(tokens, '>').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, '</').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.begin.js']),
		);
		expect(find(tokens, 'export').scopes).toContain('keyword.control.export.js');
		expect(find(tokens, 'export').scopes).not.toContain('style.tag.js');
		expect(find(tokens, 'p').scopes).toEqual(
			expect.arrayContaining(['meta.tag.js', 'entity.name.tag.js']),
		);
		expect(invalid(tokens)).toEqual([]);
	});

	it('closes an assigned <style> block in parentheses', () => {
		const tokens = tokenize(
			[
				'const theme = (',
				'  <style>',
				'    .done {',
				'      color: red;',
				'    }',
				'  </style>',
				');',
				'',
				'export function App() @{',
				'  <p class={theme.done} />',
				'}',
			].join('\n'),
			tsrxOnlyHighlighter,
		);

		expect(find(tokens, '>').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, '</').scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'punctuation.definition.tag.begin.js']),
		);
		expect(find(tokens, ')').scopes).toContain('meta.brace.round.js');
		expect(find(tokens, ')').scopes).not.toContain('style.tag.js');
		expect(find(tokens, 'export').scopes).toContain('keyword.control.export.js');
		expect(invalid(tokens)).toEqual([]);
	});

	it('closes a <style> block in a template before its siblings', () => {
		const tokens = tokenize(
			[
				'function App() @{',
				'  <section>',
				'    <style>',
				'      li { color: red; }',
				'    </style>',
				'    <ul />',
				'  </section>',
				'}',
			].join('\n'),
			tsrxOnlyHighlighter,
		);

		expect(find(tokens, 'style', 1).scopes).toEqual(
			expect.arrayContaining(['style.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'ul').scopes).toContain('meta.tag.js');
		expect(find(tokens, 'ul').scopes).not.toContain('style.tag.js');
		expect(invalid(tokens)).toEqual([]);
	});

	it('closes a <script> block before its siblings', () => {
		const tokens = tokenize(
			[
				'function App() @{',
				'  <>',
				'    <script>',
				'      if (a < b) go();',
				'    </script>',
				'    <p>{text}</p>',
				'  </>',
				'}',
			].join('\n'),
			tsrxOnlyHighlighter,
		);

		expect(find(tokens, 'script', 1).scopes).toEqual(
			expect.arrayContaining(['script.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain('script.tag.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		expect(invalid(tokens)).toEqual([]);
	});
});

describe('TSRX TextMate grammar: <script> closing tags', () => {
	it('closes a <script> block at a closing tag with whitespace before its >, as the compiler does', () => {
		const tokens = tokenize(
			[
				'export function App() @{',
				'  <div>',
				'    <script>go();</script >',
				'    <p>{text}</p>',
				'  </div>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'go').scopes).toContain('source.ts');
		expect(find(tokens, 'script', 1).scopes).toEqual(
			expect.arrayContaining(['script.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, '>', 2).scopes).toEqual(
			expect.arrayContaining(['script.tag.js', 'punctuation.definition.tag.end.js']),
		);
		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain('script.tag.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, 'text').scopes).not.toContain('script.tag.js');
	});

	it('closes a <script> block whose closing tag has a line break before its >', () => {
		const tokens = tokenize(
			[
				'export function App() @{',
				'  <div>',
				'    <script>',
				'      go();',
				'    </script',
				'    >',
				'    <p>{text}</p>',
				'  </div>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'script', 1).scopes).toEqual(
			expect.arrayContaining(['script.tag.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain('script.tag.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, 'text').scopes).not.toContain('script.tag.js');
	});
});

describe('TSRX TextMate grammar: whitespace in <style> and <script> closing tags', () => {
	/**
	 * The compiler ends a raw-text body at `</style` or `</script`, then HTML
	 * whitespace (tab, line feed, form feed, carriage return, space), then `>`.
	 * Oniguruma's `\s` also matches a non-breaking space and a vertical tab.
	 */
	const bodies = {
		style: {
			first: '.a { color: red; }',
			next: '.b { color: blue; }',
			word: 'blue',
			scope: 'source.css',
		},
		script: { first: 'go();', next: 'stop();', word: 'stop', scope: 'source.ts' },
	};

	it.each([
		['style', 'a tab', '\t'],
		['style', 'a form feed', '\f'],
		['script', 'a tab', '\t'],
		['script', 'a form feed', '\f'],
	])('ends a <%s> body at a closing tag with %s before its >', (tag, _name, space) => {
		const body = bodies[/** @type {keyof typeof bodies} */ (tag)];
		const tokens = tokenize(
			[
				'export function App() @{',
				'  <div>',
				`    <${tag}>${body.first}</${tag}${space}>`,
				'    <p>{text}</p>',
				'  </div>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'p').scopes).not.toContain(`${tag}.tag.js`);
		expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
	});

	it.each([
		['style', 'a non-breaking space before its >', '\u00a0>'],
		['style', 'a vertical tab before its >', '\v>'],
		['style', 'a non-breaking space at the end of the line', '\u00a0'],
		['script', 'a non-breaking space before its >', '\u00a0>'],
		['script', 'a vertical tab before its >', '\v>'],
		['script', 'a non-breaking space at the end of the line', '\u00a0'],
	])(
		'keeps a <%s> body open past a closing tag with %s, as the compiler does',
		(tag, _name, closer) => {
			const body = bodies[/** @type {keyof typeof bodies} */ (tag)];
			const tokens = tokenize(
				[
					'export function App() @{',
					'  <div>',
					`    <${tag}>${body.first}</${tag}${closer}`,
					`    ${body.next}`,
					`    </${tag}>`,
					'    <p>{text}</p>',
					'  </div>',
					'}',
				].join('\n'),
			);

			expect(find(tokens, body.word).scopes).toContain(body.scope);
			expect(find(tokens, 'p').scopes).toContain('entity.name.tag.js');
			expect(find(tokens, 'p').scopes).not.toContain(`${tag}.tag.js`);
			expect(find(tokens, 'text').scopes).toContain('variable.other.readwrite.js');
		},
	);
});

describe('TSRX TextMate grammar: using declarations', () => {
	it('highlights using and await using in an @for head as declaration keywords', () => {
		const tokens = tokenize(
			[
				'function List() @{',
				'  <ul>',
				'    @for (using item of items) {',
				'      <li>{item}</li>',
				'    }',
				'    @for (await using conn of conns; index i) {',
				'      <li>{i}</li>',
				'    }',
				'    @for (using of items) {',
				'      <li />',
				'    }',
				'  </ul>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'using').scopes).toContain('storage.type.js');
		expect(find(tokens, 'await using').scopes).toContain('storage.type.js');
		// `using` followed by `of` is the loop variable, not a declaration keyword.
		expect(find(tokens, 'using', 1).scopes).toContain('variable.other.readwrite.js');
	});

	it('keeps using a variable in a directive head that is not a for…of declaration', () => {
		const tokens = tokenize(
			[
				'function List() @{',
				'  <ul>',
				'    @for (using item in items) {',
				'      <li />',
				'    }',
				'    @if (using instanceof Foo) {',
				'      <li />',
				'    }',
				'  </ul>',
				'}',
			].join('\n'),
		);

		expect(find(tokens, 'using').scopes).toContain('variable.other.readwrite.js');
		expect(find(tokens, 'using', 1).scopes).toContain('variable.other.readwrite.js');
	});
});

describe('TSRX TextMate grammar: components and render types (#1648)', () => {
	const COMPONENT = 'storage.type.function.js';
	const RENDERS = 'keyword.operator.expression.renders.js';

	it('highlights a component as a function, with its render type', () => {
		const tokens = tokenize(
			[
				'export default component Card<T>(title: string, children?: renders* Item) renders Panel @{',
				'  component Inner() renders? (A | B) { return null; }',
				'  <Panel>component Text renders Text</Panel>',
				'}',
				'component Chart()',
				"  renders 'svg'",
				'{}',
			].join('\n'),
		);

		expect(find(tokens, 'export').scopes).toContain('keyword.control.export.js');
		expect(find(tokens, 'default').scopes).toContain('keyword.control.default.js');
		for (const occurrence of [0, 1, 2]) {
			expect(find(tokens, 'component', occurrence).scopes).toContain(COMPONENT);
		}
		for (const name of ['Card', 'Inner', 'Chart']) {
			expect(find(tokens, name).scopes).toContain('entity.name.function.js');
		}
		expect(find(tokens, 'title').scopes).toContain('variable.parameter.js');
		for (const operator of ['renders*', 'renders', 'renders?']) {
			expect(find(tokens, operator).scopes).toContain(RENDERS);
		}
		expect(find(tokens, 'renders', 1).scopes).toContain(RENDERS);
		for (const type of ['Item', 'Panel', 'A', 'B']) {
			expect(find(tokens, type).scopes).toContain('entity.name.type.js');
		}
		expect(find(tokens, '@').scopes).toContain('keyword.control.directive.tsrx');
		expect(find(tokens, 'component Text renders Text').scopes).toContain('meta.jsx.children.js');
	});

	it('highlights what a prop is named and what the component calls it', () => {
		const tokens = tokenize(
			"component A('data-x' as id: string, class as cls: T, range as { min }: R, ...rest: P) {}",
		);

		expect(find(tokens, 'data-x').scopes).toContain('string.quoted.single.js');
		for (const prop of ['class', 'range']) {
			expect(find(tokens, prop).scopes).toContain('variable.object.property.js');
		}
		for (const occurrence of [0, 1, 2]) {
			expect(find(tokens, 'as', occurrence).scopes).toContain('keyword.control.as.js');
		}
		for (const name of ['id', 'cls', 'min', 'rest']) {
			expect(find(tokens, name).scopes).toContain('variable.parameter.js');
		}
	});

	it('highlights a render type wherever a type goes', () => {
		const tokens = tokenize(
			[
				'type T = { a: renders A; b: (renders A)[] } | renders A;',
				'let x: Array<renders A> = y as renders A;',
				'f<renders A>(x);',
			].join('\n'),
		);

		for (const occurrence of [0, 1, 2, 3, 4, 5]) {
			expect(find(tokens, 'renders', occurrence).scopes).toContain(RENDERS);
			expect(find(tokens, 'A', occurrence).scopes).toContain('entity.name.type.js');
		}
	});

	it('needs no space after `renders` in the type arguments of a call', () => {
		const tokens = tokenize(
			[
				'f<renders(A)>(x);',
				'f<renders?A>(x);',
				'f<renders*(A | B)>(x);',
				"f<renders'svg'>(x);",
			].join('\n'),
		);

		for (const occurrence of [0, 1, 2, 3]) {
			expect(find(tokens, 'f', occurrence).scopes).toContain('entity.name.function.js');
		}
		for (const operator of ['renders', 'renders?', 'renders*']) {
			expect(find(tokens, operator).scopes).toContain(RENDERS);
		}
		expect(find(tokens, 'renders', 1).scopes).toContain(RENDERS);
	});

	it('allows a comment after `component`, `renders` and a prop', () => {
		const tokens = tokenize(
			[
				'const a = 1',
				'component /* c */ Card(range /* c */ as /* c */ { min }: R) renders /* c */ B {}',
				'export default /* c */ component Panel() {}',
				'component /* c */ Chart',
				'(id: string) {}',
				'type T = renders? /* c */ A;',
			].join('\n'),
		);

		for (const occurrence of [0, 1, 2]) {
			expect(find(tokens, 'component', occurrence).scopes).toContain(COMPONENT);
		}
		for (const name of ['Card', 'Panel', 'Chart']) {
			expect(find(tokens, name).scopes).toContain('entity.name.function.js');
		}
		expect(find(tokens, 'range').scopes).toContain('variable.object.property.js');
		expect(find(tokens, 'as').scopes).toContain('keyword.control.as.js');
		for (const operator of ['renders', 'renders?']) {
			expect(find(tokens, operator).scopes).toContain(RENDERS);
		}
	});

	// As the parser reads it: in parentheses, `renders?` is the operator. After
	// `extends`, also in a union, the `?` is the condition's, and before `:` it's
	// a parameter's.
	it('tells `renders?` from a name before a `?`', () => {
		const tokens = tokenize(
			[
				'type A = X extends (renders? B) ? 1 : 2;',
				'type C = X extends renders? D : E;',
				'type F = (renders?: G) => void;',
				'type H = X extends I | renders? J : K;',
			].join('\n'),
		);

		expect(find(tokens, 'renders?').scopes).toContain(RENDERS);
		expect(find(tokens, 'renders').scopes).toContain('entity.name.type.js');
		expect(find(tokens, 'renders', 1).scopes).toContain('variable.parameter.js');
		expect(find(tokens, 'renders', 2).scopes).toContain('entity.name.type.js');
	});

	it('keeps `component` and `renders` names elsewhere', () => {
		const tokens = tokenize(
			[
				'const component = 1;',
				'component(x);',
				'component as T;',
				'component',
				'renders;',
				'renders ? a : b;',
				'type A = renders | renders[];',
				'interface B { renders(a: A): void }',
			].join('\n'),
		);

		const highlighted = tokens.filter(
			(token) => token.scopes.includes(COMPONENT) || token.scopes.includes(RENDERS),
		);
		expect(highlighted).toEqual([]);
	});

	it('does not take a reserved word for a component name', () => {
		const tokens = tokenize(
			[
				'component if (ready) {}',
				'component /* c */ return',
				'export component class {}',
				'const a = 1',
				'component function b() {}',
			].join('\n'),
		);

		expect(find(tokens, 'if').scopes).toContain('keyword.control.conditional.js');
		expect(find(tokens, 'return').scopes).toContain('keyword.control.flow.js');
		for (const occurrence of [0, 1, 2, 3]) {
			expect(find(tokens, 'component', occurrence).scopes).not.toContain(COMPONENT);
		}
	});

	it('starts a component on the line after a statement with no semicolon', () => {
		const tokens = tokenize(['const a = 1', 'component A() {}'].join('\n'));

		expect(find(tokens, 'component').scopes).toContain(COMPONENT);
		expect(find(tokens, 'component').scopes).not.toContain('meta.var.expr.js');
	});
});

describe('TSRX TextMate grammar: JSX expression boundaries', () => {
	it('highlights the issue #100 JSX structure and embedded expressions independently', () => {
		const tokens = tokenize(
			[
				'const output = (',
				'  <ul>',
				'    {visibleItems.length > 0',
				'      ? visibleItems.map((item) => (',
				'          <li key={item.text}>{item.text}</li>',
				'        ))',
				'      : (',
				'          <li className="no-todos">No todos</li>',
				'        )}',
				'  </ul>',
				');',
			].join('\n'),
		);

		// Tag names and delimiters are separate evidence categories.
		expect(find(tokens, 'ul').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'ul', 1).scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'li').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'li', 1).scopes).toContain('entity.name.tag.js');
		expect(find(tokens, '<').scopes).toContain('punctuation.definition.tag.begin.js');
		expect(find(tokens, '</').scopes).toContain('punctuation.definition.tag.begin.js');
		expect(find(tokens, '>').scopes).toContain('punctuation.definition.tag.end.js');

		// Attribute names are asserted independently from their values.
		expect(find(tokens, 'key').scopes).toContain('entity.other.attribute-name.js');
		expect(find(tokens, 'className').scopes).toContain('entity.other.attribute-name.js');

		// Embedded expression objects, methods, and properties keep distinct roles.
		expect(find(tokens, 'visibleItems').scopes).toContain('variable.other.object.js');
		expect(find(tokens, 'length').scopes).toContain('support.variable.property.js');
		expect(find(tokens, 'visibleItems', 1).scopes).toContain('variable.other.object.js');
		expect(find(tokens, 'map').scopes).toContain('entity.name.function.js');
		expect(find(tokens, 'text').scopes).toContain('variable.other.property.js');
		expect(find(tokens, 'text', 1).scopes).toContain('variable.other.property.js');
	});

	it.each([
		['return', ['function view() {', '  return (', '    <div />', '  );', '}'].join('\n')],
		['arrow body', ['const view = () => (', '  <div />', ');'].join('\n')],
		['initializer', ['const view = (', '  <div />', ');'].join('\n')],
	])('recognizes JSX after a multiline %s boundary', (_name, code) => {
		const tokens = tokenize(code);

		expect(find(tokens, 'div').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, '<').scopes).toContain('punctuation.definition.tag.begin.js');
		expect(find(tokens, '/>').scopes).toContain('punctuation.definition.tag.end.js');
	});

	it.each([
		['items.map(renderItem)', 'map', true],
		['items?.map(renderItem)', 'map', true],
		['items.map?.(renderItem)', 'map', true],
		['items . map(renderItem)', 'map', true],
		['model.items.map(renderItem)', 'map', true],
		['items.map<string>(renderItem)', 'map', true],
		['format(item)', 'format', false],
		['format?.(item)', 'format', false],
		['format<string>(item)', 'format', false],
		['items.map(item => format(item))', 'format', false],
	])('distinguishes member calls in %s', (expression, name, isMethod) => {
		const tokens = tokenize(`const view = <p>{${expression}}</p>;`);
		const scopes = find(tokens, name).scopes;

		expect(scopes).toContain('entity.name.function.js');
		expect(scopes.includes('meta.method-call.js')).toBe(isMethod);
	});

	it.each([
		['<div {...getProps()} />', false],
		['<div {... getProps()} />', false],
		['<p>{[...getProps()]}</p>', false],
		['<p>{render(...getProps())}</p>', false],
		['<div {...model.getProps()} />', true],
		['<div {...model?.getProps()} />', true],
	])('distinguishes spread operands in %s', (expression, isMethod) => {
		const tokens = tokenize(`const view = ${expression};`);
		const scopes = find(tokens, 'getProps').scopes;

		expect(scopes).toContain('entity.name.function.js');
		expect(scopes.includes('meta.method-call.js')).toBe(isMethod);
	});

	it('does not reclassify relational, shift, generic, or type syntax as JSX', () => {
		const tokens = tokenize(
			[
				'const less = a < b;',
				'const lessOrEqual = a <= b;',
				'const shifted = a << b;',
				'const chained = a < b && c > d;',
				'const arithmetic = a < b + c;',
				'const between = a < b > c;',
				'const called = fn<T>(x);',
				'const identity = <T,>(value: T): T => value;',
				'type Box<T> = { value: T };',
				'const next = value.method();',
			].join('\n'),
		);

		for (const token of tokens) {
			expect(token.scopes).not.toContain('meta.tag.js');
			expect(token.scopes).not.toContain('punctuation.definition.tag.begin.js');
			expect(token.scopes).not.toContain('entity.name.tag.js');
			expect(token.scopes).not.toContain('meta.jsx.children.js');
		}
		expect(find(tokens, 'method').scopes).toContain('entity.name.function.js');
	});

	it('keeps tag-shaped comparisons in directive conditions outside JSX', () => {
		const tokens = tokenize(
			['function App() @{', '  @if (a < b && c > d) {', '    <div />', '  }', '}'].join('\n'),
		);

		expect(find(tokens, 'b').scopes).not.toContain('meta.tag.js');
		expect(find(tokens, 'b').scopes).not.toContain('entity.name.tag.js');
		expect(find(tokens, 'div').scopes).toContain('entity.name.tag.js');
	});

	it('preserves representative @if and @for directive scopes', () => {
		const tokens = tokenize(
			[
				'function App(items) @{',
				'  @if (items.length > 0) {',
				'    <div />',
				'  }',
				'  @for (const item of items) {',
				'    <span>{item}</span>',
				'  }',
				'}',
			].join('\n'),
		);

		expect(find(tokens, '@').scopes).toContain('keyword.control.directive.tsrx');
		expect(find(tokens, 'if').scopes).toContain('keyword.control.directive.tsrx');
		expect(find(tokens, '@', 1).scopes).toContain('keyword.control.directive.tsrx');
		expect(find(tokens, 'for').scopes).toContain('keyword.control.directive.tsrx');
		expect(find(tokens, 'item', 1).scopes).toContain('meta.embedded.expression.js');
	});
});

describe('TSRX TextMate grammar: element attribute values', () => {
	it('highlights an element or fragment as an attribute value without braces', () => {
		const tokens = tokenize(
			[
				'function App() @{',
				'  <Slot content=<span class="note"><b>t</b> 2</span> fallback=<>none</> />',
				'}',
			].join('\n'),
		);

		expect(find(tokens, '=').scopes).toContain('keyword.operator.assignment.js');
		expect(find(tokens, 'span').scopes).toEqual(
			expect.arrayContaining(['meta.tag.attributes.js', 'entity.name.tag.js']),
		);
		expect(find(tokens, 'b').scopes).toContain('entity.name.tag.js');
		expect(find(tokens, 'fallback').scopes).toContain('entity.other.attribute-name.js');
		expect(find(tokens, 'none').scopes).toContain('meta.tag.fragment.js');
		expect(find(tokens, '/>').scopes).toContain('punctuation.definition.tag.end.js');
		expect(
			tokens.filter((token) => token.scopes.some((scope) => scope.startsWith('invalid.'))),
		).toEqual([]);
	});
});

describe('TSRX TextMate grammar: dynamic tags', () => {
	it('scopes the expression of a dynamic closing tag as JS', () => {
		const tokens = tokenize(
			['function App(props) @{', '  <{props.as} className="x">text</{props.as}>', '}'].join('\n'),
		);

		const closing = tokens.slice(tokens.findIndex((token) => token.content === '</')).slice(0, 7);
		expect(closing.map((token) => [token.content, token.scopes.at(-1)])).toEqual([
			['</', 'punctuation.definition.tag.begin.js'],
			['{', 'punctuation.definition.tag.begin.js'],
			['props', 'variable.other.object.js'],
			['.', 'punctuation.accessor.js'],
			['as', 'variable.other.property.js'],
			['}', 'punctuation.definition.tag.end.js'],
			['>', 'punctuation.definition.tag.end.js'],
		]);
		for (const token of closing) expect(token.scopes).toContain('meta.tag.js');
		for (const token of closing.slice(2, 5)) {
			expect(token.scopes).toEqual(
				expect.arrayContaining(['meta.embedded.expression.js', 'source.js.embedded.tsrx']),
			);
		}
	});

	it('closes a dynamic tag before the next sibling starts', () => {
		const tokens = tokenize(
			['function App(p) @{', '  <>', '    <{p.a}>a</{p.a}><{p.b}>b</{p.b}>', '  </>', '}'].join(
				'\n',
			),
		);

		// The children `a` and `b` (the second `a` and `b` tokens) are siblings.
		expect(find(tokens, 'b', 1).scopes).toEqual(find(tokens, 'a', 1).scopes);
		expect(find(tokens, 'b', 1).scopes).toContain('meta.jsx.children.js');
	});

	it('scopes a component name in a dynamic closing tag', () => {
		const tokens = tokenize(['function App() @{', '  <{UI.Item}>x</{UI.Item}>', '}'].join('\n'));

		expect(find(tokens, 'UI.Item', 1).scopes).toEqual(
			expect.arrayContaining(['meta.tag.js', 'support.class.component.js']),
		);
	});

	it('has no capture with patterns, which makes Sublime Text reject the whole grammar (#1021)', () => {
		/**
		 * @param {unknown} node
		 * @param {string} at
		 * @returns {string[]}
		 */
		const captures_with_patterns = (node, at) => {
			if (!node || typeof node !== 'object') return [];
			return Object.entries(node).flatMap(([key, value]) => [
				...(/^(?:begin|end|while)?[cC]aptures$/.test(key)
					? Object.entries(value)
							.filter(([, capture]) => 'patterns' in capture)
							.map(([group]) => `${at}/${key}/${group}`)
					: []),
				...captures_with_patterns(value, `${at}/${key}`),
			]);
		};

		expect(captures_with_patterns(grammar, '')).toEqual([]);
	});
});
