/**
 * @import { ParserOptions } from 'prettier'
 */

import { DIAGNOSTIC_CODES, parseModule, TS_ERRORS, TSRX_ERRORS } from '@tsrx/core';
import { parsers as acornParsers } from 'prettier/plugins/acorn';

/**
 * A loosely typed AST node. The parser's acorn-typescript output is reshaped in
 * place, so the adapter reads and writes properties that the core types don't
 * declare.
 * @typedef {Record<string, any> & { type: string, start: number, end: number }} Node
 */

/**
 * @typedef {{ type: 'Line' | 'Block', value: string, start: number, end: number }} Comment
 */

/** TSRX template directives, printed by `printer.js`. */
export const TSRX_DIRECTIVES = new Set([
	'JSXIfExpression',
	'JSXForExpression',
	'JSXSwitchExpression',
	'JSXTryExpression',
]);

/**
 * Markup that breaks TSRX's grammar: an unclosed or mismatched tag, after which
 * the parser guessed at the markup's structure, a dynamic tag whose expression
 * isn't an identifier, a member access or a string literal (`<{getTag()} />`,
 * TSRX2014, decision 58 of #852), and a dynamic tag with type arguments
 * (`<{Tag}<T> />`, TSRX2033).
 */
const BROKEN_MARKUP_CODES = new Set([
	DIAGNOSTIC_CODES.UNCLOSED_TAG,
	DIAGNOSTIC_CODES.MISMATCHED_CLOSING_TAG,
	DIAGNOSTIC_CODES.DYNAMIC_TAG_EXPRESSION,
	DIAGNOSTIC_CODES.DYNAMIC_TAG_TYPE_ARGUMENTS,
]);

/**
 * The codes of the mistakes the parser records when collecting that Prettier's
 * `typescript` parser rejects: a token that starts no statement where one in a
 * list starts (`export foo;`, `accessor x;`, TS1128, or TS1129 in a `case`
 * clause), which the tree leaves out, a declaration list without a declarator
 * (`const` on its own, `for (const of x)`), a modifier on a type member or type
 * parameter or where only a type parameter takes one, a second accessibility
 * modifier, a parameter property outside a constructor, with a binding pattern
 * or on a rest parameter, decorators before anything but a class or a class
 * member other than a constructor, `abstract` before anything but a class or a
 * class member, a class member's modifier before a module element
 * (`public class A {}`), `readonly`, `accessor` or `async` where they can't
 * appear, `async` with `declare` or in a `declare` context (TS1040),
 * `declare` before a `using` declaration (TS1491, TS1495; in a block, see
 * `isDeclareUsingInBlock`), a binding pattern in one (TS1492),
 * one before `in` (`for (using x in y)`, TS1493 and TS1494),
 * `import.<name>` other than `import.meta`, or a call of it other than
 * `import.defer()` or `import.source()` (TS17012, TS18061), a default or
 * named binding in a deferred import (`import defer a from "m"`, TS18058 and
 * TS18059), a type-only import with both (`import type a, { b } from "m"`,
 * TS1363), `import type` on an import alias (TS1392), a JSX name written with
 * a Unicode escape (`<Inn\u0065r />`, TS17021) or with a `-` in a member's
 * part (`<X.A-b />`, TS1003 at the `-`, TS1005 in a closing tag, which the
 * parser records only there), and a function body in an
 * ambient context (TS1183). Prettier rejects that one after `declare`
 * (`declare function f() {}`, which its tree prints wrong), and the plugin in
 * a `declare namespace` too.
 *
 * It formats the others, and leaves out what its tree has no place for, as the
 * output does: a repeated modifier, a modifier in a block, `declare` before an
 * import. TS1039 isn't here: Prettier rejects an
 * initializer in an ambient variable declaration (`declare let x = 1`), but not
 * in an ambient class (`declare class A { x = 1 }`).
 */
const REJECTED_CODES = new Set([
	'TS1128',
	'TS1129',
	'TS1123',
	'TS1070',
	'TS1273',
	'TS1274',
	'TS1028',
	'TS1187',
	'TS1317',
	'TS2369',
	'TS1206',
	'TS1242',
	'TS1044',
	'TS1024',
	'TS1040',
	'TS1275',
	'TS1042',
	'TS1491',
	'TS1495',
	'TS1492',
	'TS1493',
	'TS1494',
	'TS17012',
	'TS18061',
	'TS18058',
	'TS18059',
	'TS1363',
	'TS1392',
	'TS17021',
	'TS1003',
	'TS1005',
	'TS1183',
]);

/**
 * Whether `error` is for a modifier before `export` (`abstract export class A
 * {}`): TS1029 at the `export`. Prettier's `typescript` parser drops the
 * `export` there (`abstract class A {}`), which only its own tree gives, so the
 * plugin rejects it (decision 60 of #852). A class member's modifiers out of
 * order (`static public x`) are TS1029 too, and Prettier prints them in order,
 * as the plugin does.
 * @param {ParseError} error
 * @param {string} text
 * @returns {boolean}
 */
function isModifierBeforeExport(error, text) {
	return error.code === 'TS1029' && error.pos !== undefined && text.startsWith('export', error.pos);
}

/**
 * Whether `error` is for `abstract` before a declaration other than a class in
 * a block (`function f() { abstract interface I {} }`): TS1184, which TypeScript
 * reports there before TS1242. Prettier's `typescript` parser rejects
 * `abstract` before anything but a class wherever it is, as the plugin does
 * outside a block (TS1242).
 * @param {ParseError} error
 * @param {string} text
 * @returns {boolean}
 */
function isAbstractInBlock(error, text) {
	return (
		error.code === 'TS1184' &&
		error.pos !== undefined &&
		text.startsWith('abstract', error.pos) &&
		// Not modifiers before a class `static` block, which the tree leaves out,
		// as Prettier's does.
		!startsStaticBlock(text, error.pos)
	);
}

/**
 * Whether `text` from `position` is modifiers, each followed by whitespace or
 * comments, then a class `static` block's `static {`. One `static` before
 * anything else is one of the modifiers (`abstract static static {}`), and a
 * second one is the member's name, as TypeScript reads them. A block comment
 * ends at its first end and a line comment at the end of its line, each read
 * once: a pattern with comments in a repeated group tried every later end of a
 * block comment, in time exponential in their number, and read the code
 * between two comments as one comment, or a line comment's text as code.
 * @param {string} text
 * @param {number} position
 * @returns {boolean}
 */
function startsStaticBlock(text, position) {
	let start = position;
	let modifier_static = false;
	for (let count = 0; ; count++) {
		const word = wordAt(text, start);
		const end = gapEnd(text, start + word.length);
		if (word === 'static' && count > 0) {
			if (text[end] === '{') return true;
			if (modifier_static) return false;
			modifier_static = true;
		} else if (!STATIC_BLOCK_MODIFIERS.has(word)) {
			return false;
		}
		if (end === start + word.length) return false;
		start = end;
	}
}

/** The modifiers before a class `static` block, which its tree leaves out. */
const STATIC_BLOCK_MODIFIERS = new Set([
	'abstract',
	'accessor',
	'declare',
	'override',
	'private',
	'protected',
	'public',
	'readonly',
]);

/**
 * Whether `error` is for modifiers that include `declare` before a `using` or
 * `await using` declaration in a block (`{ declare using x = y; }`): TS1184 at
 * the first one, which TypeScript reports there before TS1491 or TS1495.
 * Prettier's `typescript` parser rejects `declare` on a `using` declaration
 * wherever it is, as the plugin does outside a block (TS1491, TS1495), where
 * the tree would leave it out, and print a declaration without an initializer
 * that needs one (`{ using x; }`).
 * @param {ParseError} error
 * @param {string} text
 * @param {ModifierRun} run The modifiers read last in `text`, which each
 *   dropped modifier's TS1184 in a declaration reads again
 * @returns {boolean}
 */
function isDeclareUsingInBlock(error, text, run) {
	if (error.code !== 'TS1184' || error.pos === undefined) return false;
	if (error.pos < run.start || error.pos >= run.end) readModifierRun(text, error.pos, run);
	return run.using && run.declare >= error.pos;
}

/**
 * Modifiers read from `start` to `end`, where the word after them starts: where
 * the last `declare` among them is (or -1), and whether `using` or
 * `await using` follows them.
 * @typedef {{ start: number, end: number, declare: number, using: boolean }} ModifierRun
 */

/** @returns {ModifierRun} */
function createModifierRun() {
	return { start: 0, end: 0, declare: -1, using: false };
}

/**
 * Read the modifiers from `position` into `run`.
 * @param {string} text
 * @param {number} position
 * @param {ModifierRun} run
 */
function readModifierRun(text, position, run) {
	run.start = position;
	run.declare = -1;
	let start = position;
	let word = wordAt(text, start);
	while (STATEMENT_MODIFIERS.has(word)) {
		if (word === 'declare') run.declare = start;
		start = gapEnd(text, start + word.length);
		word = wordAt(text, start);
	}
	run.end = start;
	if (word === 'await') word = wordAt(text, gapEnd(text, start + word.length));
	run.using = word === 'using';
}

/** The modifiers that TypeScript reads before a declaration in a block. */
const STATEMENT_MODIFIERS = new Set([
	'abstract',
	'accessor',
	'async',
	'declare',
	'export',
	'private',
	'protected',
	'public',
	'readonly',
	'static',
]);

/** Whitespace and comments, from where they start. */
const regex_gap = /(?:\s|\/\*[\s\S]*?\*\/|\/\/.*)*/y;
/** A word, with any escapes in it, from where it starts. */
const regex_word = /[\p{ID_Continue}$\u200c\u200d\\]*/uy;

/**
 * Where the whitespace and comments from `position` end.
 * @param {string} text
 * @param {number} position
 * @returns {number}
 */
function gapEnd(text, position) {
	regex_gap.lastIndex = position;
	regex_gap.test(text);
	return regex_gap.lastIndex;
}

/**
 * The word at `position`, or `''`.
 * @param {string} text
 * @param {number} position
 * @returns {string}
 */
function wordAt(text, position) {
	regex_word.lastIndex = position;
	return regex_word.exec(text)?.[0] ?? '';
}

/**
 * Whether `error` is for an `async` constructor (`async constructor() {}`,
 * TS1089), which Prettier's `typescript` parser rejects, where it formats a
 * `static` constructor (`static constructor() {}`, TS1089 too).
 * @param {ParseError} error
 * @returns {boolean}
 */
function isAsyncConstructor(error) {
	const { code, message } = TS_ERRORS.MODIFIER_ON_CONSTRUCTOR('async');
	return error.code === code && error.message === message;
}

/**
 * Whether `error` is for a function modifier that the tree leaves out
 * (TSRX4004): one with no function after it, which formatting would delete, and
 * one after `async`, where the parser reads the function without it. A
 * repeated or misordered one is printed once, in order, and one used with what
 * it can't be is printed as written.
 * @param {ParseError} error
 * @returns {boolean}
 */
function isLostFunctionModifier(error) {
	return [
		...['impure', 'suspends', 'owned'].flatMap((name) => [
			TSRX_ERRORS.FUNCTION_MODIFIER_TARGET(name),
			TSRX_ERRORS.FUNCTION_MODIFIER_ORDER(name, 'async'),
		]),
		TSRX_ERRORS.FUNCTION_MODIFIER_CONFLICT('owned', 'async'),
	].some(({ code, message }) => error.code === code && error.message === message);
}

/**
 * Whether `error` is for a `using` or `await using` declaration's name without
 * an initializer (`using x;`, TS1155), which Prettier's `typescript` parser
 * rejects, where it formats a `const` one's (`const x;`, TS1155 too).
 * @param {ParseError} error
 * @returns {boolean}
 */
function isUsingWithoutInitializer(error) {
	return ['using', 'await using'].some((kind) => {
		const { code, message } = TS_ERRORS.DECLARATION_NOT_INITIALIZED(kind);
		return error.code === code && error.message === message;
	});
}

/**
 * Whether `error` is for decorators on a class `static` block (`@dec static
 * {}`, TS1206), which Prettier's `typescript` parser leaves out, as the plugin
 * does, instead of rejecting them as it does decorators elsewhere.
 * @param {ParseError} error
 * @returns {boolean}
 */
function isStaticBlockDecorator(error) {
	return (
		error.code === TS_ERRORS.DECORATORS_NOT_VALID_HERE.code &&
		error.message === TS_ERRORS.DECORATORS_NOT_VALID_HERE.message
	);
}

/**
 * @param {ParseError} error
 * @param {string} text
 * @param {ModifierRun} run See `isDeclareUsingInBlock`
 * @returns {boolean}
 */
function isRejected(error, text, run) {
	return (
		!!error.code &&
		(BROKEN_MARKUP_CODES.has(error.code) ||
			(REJECTED_CODES.has(error.code) && !isStaticBlockDecorator(error)) ||
			isModifierBeforeExport(error, text) ||
			isAbstractInBlock(error, text) ||
			isDeclareUsingInBlock(error, text, run) ||
			isAsyncConstructor(error) ||
			isUsingWithoutInitializer(error) ||
			isLostFunctionModifier(error))
	);
}

/** The statements whose `__contentEnd` Prettier's comment handling reads. */
const CONTENT_END_STATEMENTS = new Set([
	'ExpressionStatement',
	'ImportDeclaration',
	'ExportDefaultDeclaration',
	'ExportNamedDeclaration',
	'ExportAllDeclaration',
	'ReturnStatement',
	'ThrowStatement',
	'DoWhileStatement',
]);

/** Nodes that can be the output of a `@{ … }` or directive body. */
const TSRX_OUTPUT = new Set(['JSXElement', 'JSXFragment', 'JSXStyleElement', ...TSRX_DIRECTIVES]);

/**
 * Parse a `.tsrx` module into the ESTree shape that Prettier's own estree
 * printer expects (the `typescript` parser's typescript-estree shape), plus
 * the TSRX nodes that `printer.js` prints itself.
 * @param {string} text
 * @param {ParserOptions} options
 * @returns {Node}
 */
export function parse(text, options) {
	/** @type {Comment[]} */
	const comments = [];
	/** @type {ParseError[]} */
	const errors = [];
	/** @type {Node} */
	let ast;
	try {
		ast = /** @type {Node} */ (
			/** @type {unknown} */ (
				parseModule(text, options.filepath || 'Component.tsrx', {
					// Collecting keeps parsing past mistakes TypeScript reports only as
					// diagnostics, such as a redeclared variable, which don't change the
					// tree. Recovered markup does, so it is still an error here, and so
					// are the mistakes Prettier's own parser rejects.
					collect: true,
					errors: /** @type {any} */ (errors),
					comments: /** @type {any} */ (comments),
				})
			)
		);
	} catch (error) {
		throw createParseError(/** @type {ParseError} */ (error));
	}
	const run = createModifierRun();
	const rejected = errors.find((error) => isRejected(error, text, run));
	if (rejected) throw createParseError(rejected);
	const adapter = new Adapter(text, comments);
	const program = adapter.visit(ast);
	program.comments = mergeNestledJsdocComments(
		comments
			.filter((comment) => !adapter.jsxComments.has(comment))
			.map(({ type, value, start, end }) => ({ type, value, start, end })),
	);
	return program;
}

/**
 * @typedef {Error & {
 *   code?: string,
 *   pos?: number,
 *   loc?: { line: number, column: number } | { start: { line: number, column: number } },
 * }} ParseError
 */

/**
 * A parse error as Prettier's own parsers report one: at a 1-based column in
 * `loc.start`, which Prettier's code frame marks, and in the message.
 * @param {ParseError} error A thrown error (acorn's `loc`) or a collected one
 *   (`loc.start`).
 * @returns {Error}
 */
function createParseError(error) {
	const start = error.loc && ('start' in error.loc ? error.loc.start : error.loc);
	if (!start) return error;
	const loc = { start: { line: start.line, column: start.column + 1 } };
	const message = error.message.replace(/ \(\d+:\d+\)$/u, '');
	return Object.assign(new SyntaxError(`${message} (${loc.start.line}:${loc.start.column})`), {
		loc,
		cause: error,
	});
}

/**
 * Prettier's parsers join JSDoc-style block comments that touch
 * (`/** a *\//** b *\/`) into one comment.
 * @param {Comment[]} comments
 * @returns {Comment[]}
 */
function mergeNestledJsdocComments(comments) {
	for (let i = comments.length - 2; i >= 0; i--) {
		const comment = comments[i];
		const following = comments[i + 1];
		if (
			comment.end === following.start &&
			isIndentableBlockComment(comment) &&
			isIndentableBlockComment(following)
		) {
			comment.value += `*//*${following.value}`;
			comment.end = following.end;
			comments.splice(i + 1, 1);
		}
	}
	return comments;
}

/**
 * A block comment whose every line starts with `*`, like a JSDoc comment.
 * @param {Comment} comment
 * @returns {boolean}
 */
function isIndentableBlockComment(comment) {
	if (comment.type !== 'Block') return false;
	const lines = `*${comment.value}*`.split('\n');
	return lines.length > 1 && lines.every((line) => line.trimStart()[0] === '*');
}

/**
 * Prettier's own location and pragma functions for JavaScript parsers.
 * `locEnd` reads the `__contentEnd` the adapter sets on statements.
 */
export const { locStart, locEnd, hasPragma, hasIgnorePragma } = acornParsers.acorn;

class Adapter {
	/**
	 * @param {string} text
	 * @param {Comment[]} comments
	 */
	constructor(text, comments) {
		this.text = text;
		this.comments = comments;
		// The core parser dedents a multi-line block comment's value for its own
		// printer; Prettier prints comments from their source text.
		for (const comment of comments) {
			comment.value =
				comment.type === 'Block'
					? text.slice(comment.start + 2, comment.end - 2)
					: text.slice(comment.start + 2, comment.end);
		}
		/**
		 * Comments between JSX children, which are `{…}` children instead of
		 * comments for Prettier to attach.
		 * @type {Set<Comment>}
		 */
		this.jsxComments = new Set();
		/** See `isDeclareUsingInBlock`. */
		this.modifierRun = createModifierRun();
	}

	/**
	 * The source with every comment blanked out, to find a token without
	 * matching one inside a comment.
	 * @type {string | undefined}
	 */
	#blankedText;

	get textWithoutComments() {
		this.#blankedText ??= this.comments.reduce(
			(text, comment) =>
				text.slice(0, comment.start) +
				' '.repeat(comment.end - comment.start) +
				text.slice(comment.end),
			this.text,
		);
		return this.#blankedText;
	}

	/**
	 * Prettier's parsers record where a statement's content ends when comments
	 * separate it from its semicolon (`foo // c` + newline + `;`); Prettier's
	 * comment handling reads it.
	 * @param {Node} node
	 */
	setContentEnd(node) {
		const end = node.end - 1;
		if (this.text[end] !== ';') return;
		const content = this.textWithoutComments.slice(node.start, end);
		node.__contentEnd = end - (content.length - content.trimEnd().length);
	}

	/**
	 * The parser gives an element's children as TSX's parsers do, text exactly
	 * as written, and a TSRX comment between children (`// …` or `/* … *\/`,
	 * which TSX would read as text) as the `{…}` child that `{/* … *\/}` is in
	 * TSX, with no braces in the source. That child becomes the plugin's comment
	 * child: Prettier lays it out as `{/* … *\/}`, and `printer.js` prints the
	 * comment without the braces.
	 * @param {Node} node
	 */
	markJsxComments(node) {
		let marked = false;
		node.children = node.children.map((/** @type {Node} */ child) => {
			if (
				child.type !== 'JSXExpressionContainer' ||
				child.expression.type !== 'JSXEmptyExpression' ||
				this.text[child.start] === '{'
			) {
				return child;
			}
			const comment = this.comments.find(({ start }) => start === child.start);
			if (!comment) return child;
			this.jsxComments.add(comment);
			marked = true;
			return this.jsxComment(comment);
		});
		// `jsx.js` prints a line comment where it stays a comment.
		if (marked) node.tsrxPrintsChildren = true;
	}

	/**
	 * A comment between children, as the `{…}` child that `{/* … *\/}` is in
	 * TSX. It spans only the comment, which `printer.js` prints. A
	 * `prettier-ignore` comment keeps the next child as written, as
	 * `{/* prettier-ignore *\/}` does in Prettier.
	 * @param {Comment} comment
	 * @returns {Node}
	 */
	jsxComment(comment) {
		const { start, end } = comment;
		return {
			type: 'JSXExpressionContainer',
			start,
			end,
			expression: {
				type: 'JSXEmptyExpression',
				start,
				end,
				prettierIgnore: comment.value.trim() === 'prettier-ignore',
			},
			tsrxComment: { type: comment.type, value: comment.value, start, end },
		};
	}

	/**
	 * @param {any} value
	 * @returns {any}
	 */
	visit(value) {
		if (Array.isArray(value)) {
			return value.map((item) => this.visit(item));
		}
		if (!value || typeof value !== 'object' || typeof value.type !== 'string') {
			return value;
		}
		/** @type {Node} */
		const node = value;

		if (node.type === 'TSParenthesizedType') {
			return this.visit(node.typeAnnotation);
		}

		// A modifier the core parser's tree leaves out, which Prettier's own
		// parser rejects (`declare public class A {}` in a `declare namespace`).
		// TypeScript reports only the declaration's first modifier error, which
		// the parser records, and keeps the others in the metadata.
		const dropped = node.metadata?.dropped_modifiers?.find((/** @type {ParseError} */ error) =>
			isRejected(error, this.text, this.modifierRun),
		);
		if (dropped) throw createParseError(dropped);

		// The core parser attaches comments itself; Prettier attaches them again
		// from `program.comments`.
		delete node.leadingComments;
		delete node.trailingComments;
		delete node.innerComments;
		delete node.comments;
		delete node.metadata;

		if (node.type === 'JSXStyleElement' || isRawScriptElement(node)) {
			// `embed()` prints the CSS or `<script>` body from `node.css` or
			// `node.content`. (A stylesheet's own positions are CSS offsets.)
			// A body `embed()` doesn't format is printed from this text.
			if (node.closingElement) {
				node.tsrxRawText = this.text.slice(node.openingElement.end, node.closingElement.start);
			}
			if (node.type === 'JSXStyleElement') node.children = [];
		}

		for (const key of Object.keys(node)) {
			if (key === 'loc' || key === 'range') continue;
			node[key] = this.visit(node[key]);
		}

		return this.reshape(node);
	}

	/**
	 * Rename acorn-typescript shapes to typescript-estree ones and wrap the TSRX
	 * nodes so Prettier's layout rules treat them like their closest JS
	 * relatives.
	 * @param {Node} node
	 * @returns {Node}
	 */
	reshape(node) {
		if (CONTENT_END_STATEMENTS.has(node.type)) {
			this.setContentEnd(node);
		}

		switch (node.type) {
			// Prettier's parsers rebalance `a || (b || c)` into `(a || b) || c`.
			case 'LogicalExpression':
				return rebalanceLogicalTree(node);

			// …and drop a union or intersection of one type.
			case 'TSUnionType':
			case 'TSIntersectionType':
				if (node.types.length === 1) return node.types[0];
				break;

			case 'JSXElement':
			case 'JSXFragment':
				if (!isRawScriptElement(node)) this.markJsxComments(node);
				break;

			// A JSX statement outside a template body is a plain expression
			// statement, printed as Prettier prints it (`<div />;`): at module
			// level, in a `static` block or a namespace, and as the single-statement
			// body of an `if`, a loop or a label (#923).
			case 'Program':
			case 'StaticBlock':
			case 'TSModuleBlock':
				// Prettier's `typescript` parser leaves out a `static` block's
				// decorators (see `isStaticBlockDecorator`).
				if (node.type === 'StaticBlock') delete node.decorators;
				node.body = node.body.map(plainStatement);
				break;
			case 'IfStatement':
				node.consequent = plainStatement(node.consequent);
				if (node.alternate) node.alternate = plainStatement(node.alternate);
				break;
			case 'ForStatement':
			case 'ForInStatement':
			case 'ForOfStatement':
			case 'WhileStatement':
			case 'DoWhileStatement':
			case 'LabeledStatement':
				node.body = plainStatement(node.body);
				break;

			// `@{ … }` is a block whose last statement is the output node. Prettier
			// prints it like any block; `printer.js` adds the `@`.
			case 'JSXCodeBlock': {
				const body = (node.render ? [...node.body, node.render] : node.body).map(templateStatement);
				keepStatementParens(body, true);
				return {
					type: 'BlockStatement',
					tsrxCodeBlock: true,
					start: node.start,
					end: node.end,
					body,
				};
			}

			// Directive and case bodies hold bare JSX output as statements.
			case 'BlockStatement':
				node.body = node.body.map(templateStatement);
				keepStatementParens(node.body, false);
				break;
			case 'SwitchCase':
				node.consequent = node.consequent.map(templateStatement);
				break;

			// `<style>` is a JSX element whose body `embed()` prints as CSS.
			case 'JSXStyleElement':
				node.tsrxType = node.type;
				node.type = 'JSXElement';
				break;

			case 'JSXIfExpression': {
				keepStatementParens(node.consequent.body, true);
				let alternate = node.alternate;
				for (; alternate?.type === 'IfStatement'; alternate = alternate.alternate) {
					alternate.tsrxElseIf = true;
					keepStatementParens(alternate.consequent.body, true);
				}
				if (alternate) keepStatementParens(alternate.body, true);
				break;
			}

			case 'JSXForExpression':
				keepStatementParens(node.body.body, true);
				if (node.empty) keepStatementParens(node.empty.body, true);
				break;

			case 'JSXTryExpression':
				for (const block of [node.block, node.pending, node.handler?.body, node.finalizer]) {
					if (block) keepStatementParens(block.body, true);
				}
				break;

			case 'JSXSwitchExpression':
				for (const switchCase of node.cases) {
					keepStatementParens(switchCase.consequent, true);
					for (const statement of switchCase.consequent) {
						if (statement.type === 'BlockStatement') keepStatementParens(statement.body, true);
					}
				}
				break;

			case 'PropertyDefinition':
				// typescript-estree names an abstract member's type, and Prettier
				// checks it: it unquotes an abstract field's key (#903).
				if (node.accessor) {
					node.type = node.abstract ? 'TSAbstractAccessorProperty' : 'AccessorProperty';
					delete node.accessor;
				} else if (node.abstract) {
					node.type = 'TSAbstractPropertyDefinition';
				}
				break;

			case 'TSImportEqualsDeclaration':
				if (node.isExport) {
					delete node.isExport;
					const exportDeclaration = {
						type: 'ExportNamedDeclaration',
						start: node.start,
						end: node.end,
						declaration: node,
						specifiers: [],
						source: null,
						exportKind: 'value',
						attributes: [],
					};
					node.start = this.textWithoutComments.indexOf('import', node.start);
					this.setContentEnd(exportDeclaration);
					return exportDeclaration;
				}
				break;

			case 'TSModuleDeclaration':
				// `namespace A.B {}` is one declaration named by a qualified name.
				while (node.body?.type === 'TSModuleDeclaration') {
					const inner = node.body;
					node.id = {
						type: 'TSQualifiedName',
						start: node.id.start,
						end: inner.id.end,
						left: node.id,
						right: inner.id,
					};
					node.body = inner.body;
				}
				break;

			case 'MethodDefinition':
				if (node.abstract) node.type = 'TSAbstractMethodDefinition';
				// A method without a body (an overload, an abstract method, a method
				// of a `declare class`): Prettier reads `TSDeclareMethod` as babel's
				// whole method and prints its `async`, `*` and key again (#916).
				if (node.value.type === 'TSDeclareMethod')
					node.value.type = 'TSEmptyBodyFunctionExpression';
				if (node.typeParameters) {
					// The function starts at its type parameters, as in typescript-estree,
					// so a comment inside them belongs to the function.
					node.value.typeParameters = node.typeParameters;
					node.value.start = node.typeParameters.start;
					if (node.value.range) node.value.range = [node.value.start, node.value.range[1]];
					delete node.typeParameters;
				}
				break;

			case 'ClassDeclaration':
			case 'ClassExpression':
				rename(node, 'superTypeParameters', 'superTypeArguments');
				for (const heritage of node.implements ?? []) heritage.type = 'TSClassImplements';
				break;

			case 'TSInterfaceDeclaration':
				for (const heritage of node.extends ?? []) heritage.type = 'TSInterfaceHeritage';
				break;

			case 'TSExpressionWithTypeArguments':
				rename(node, 'typeParameters', 'typeArguments');
				// `extends a.b.C` names an expression, not a type.
				node.expression = qualifiedNameToMemberExpression(node.expression);
				break;

			case 'TSParameterProperty':
				// `constructor(@d private x)`: the decorators belong to the property.
				if (node.parameter.decorators?.length) {
					node.decorators = node.parameter.decorators;
					node.parameter.decorators = [];
				}
				break;

			case 'TSFunctionType':
			case 'TSConstructorType':
			case 'TSCallSignatureDeclaration':
			case 'TSConstructSignatureDeclaration':
			case 'TSMethodSignature':
				rename(node, 'parameters', 'params');
				rename(node, 'typeAnnotation', 'returnType');
				break;

			// typescript-estree gives a template literal type its own node, with its
			// `${…}` types in `types`. Prettier's comment handling keeps a comment in
			// a `TemplateLiteral`'s `${…}`, but moves one in a type's (#904).
			case 'TSLiteralType':
				if (node.literal.type === 'TemplateLiteral') {
					node.type = 'TSTemplateLiteralType';
					node.quasis = node.literal.quasis;
					node.types = node.literal.expressions;
					delete node.literal;
				}
				break;

			case 'TSImportType':
				if (node.argument) {
					// Older Prettier printers read `argument` with its TSLiteralType
					// wrapper; newer ones read `source`. Keep both: each printer's
					// visitor keys select the shape it uses for comments and printing.
					node.source =
						node.argument.type === 'TSLiteralType' ? node.argument.literal : node.argument;
				}
				break;

			case 'TSMappedType':
				if (node.typeParameter) {
					node.key = node.typeParameter.name;
					node.constraint = node.typeParameter.constraint;
					delete node.typeParameter;
				}
				break;
		}

		// Directives are block-shaped expressions. Prettier's closest relative is
		// `do { … }`, so layout decisions (hugging an arrow body, a JSX expression
		// container, a last call argument) treat them the same way. `printer.js`
		// prints each directive's head as its statement (`node.statementType`).
		if (TSRX_DIRECTIVES.has(node.type)) {
			node.tsrxType = node.type;
			node.type = 'DoExpression';
		}

		return node;
	}
}

/**
 * @param {Node} node
 * @returns {Node}
 */
function qualifiedNameToMemberExpression(node) {
	if (node.type !== 'TSQualifiedName') return node;
	return {
		type: 'MemberExpression',
		start: node.start,
		end: node.end,
		object: qualifiedNameToMemberExpression(node.left),
		property: node.right,
		computed: false,
		optional: false,
	};
}

/**
 * @param {Node} node
 * @returns {Node}
 */
function rebalanceLogicalTree(node) {
	const { left, right, operator } = node;
	if (right.type !== 'LogicalExpression' || right.operator !== operator) {
		return node;
	}
	return rebalanceLogicalTree({
		type: 'LogicalExpression',
		operator,
		left: rebalanceLogicalTree({
			type: 'LogicalExpression',
			operator,
			left,
			right: right.left,
			start: locStart(left),
			end: locEnd(right.left),
		}),
		right: right.right,
		start: locStart(node),
		end: locEnd(node),
	});
}

/**
 * @param {Node | null | undefined} node
 * @returns {boolean}
 */
export function isRawScriptElement(node) {
	return (
		node?.type === 'JSXElement' &&
		node.openingElement?.name?.type === 'JSXIdentifier' &&
		node.openingElement.name.name === 'script' &&
		typeof node.content === 'string'
	);
}

/**
 * @param {Node} node
 * @returns {boolean}
 */
function isTsrxOutput(node) {
	return TSRX_OUTPUT.has(node.tsrxType ?? node.type);
}

/**
 * @param {Node} node
 * @returns {Node}
 */
function expressionStatement(node) {
	return { type: 'ExpressionStatement', expression: node, start: node.start, end: node.end };
}

/**
 * Mark the element that starts a statement where it has parentheses TSRX needs:
 * without them, an element that starts a statement is a template's output, as
 * `{` starts a block and `function` a declaration in JavaScript, where
 * Prettier keeps the parentheses too (decision 63 of #852). In a template body
 * (`template`), an element that starts a statement ends it, so
 * `(<hr />) + 1;` keeps its parentheses; in any other block, only a statement
 * that is just the element does (`(<div />);`), since `<hr /> + 1` reads the
 * same there.
 * @param {Node[]} statements
 * @param {boolean} template
 */
function keepStatementParens(statements, template) {
	for (const statement of statements) {
		if (statement.type !== 'ExpressionStatement' || statement.tsrxOutput) continue;
		const start = template ? leftmostExpression(statement.expression) : statement.expression;
		if (start.type === 'JSXElement' || start.type === 'JSXFragment') start.tsrxKeepParens = true;
	}
}

/**
 * The expression a printed expression starts with, as Prettier's
 * `startsWithNoLookaheadToken` walks it.
 * @param {Node} node
 * @returns {Node}
 */
function leftmostExpression(node) {
	for (;;) {
		switch (node.type) {
			case 'BinaryExpression':
			case 'LogicalExpression':
			case 'AssignmentExpression':
				node = node.left;
				break;
			case 'ConditionalExpression':
				node = node.test;
				break;
			case 'SequenceExpression':
				node = node.expressions[0];
				break;
			case 'MemberExpression':
				node = node.object;
				break;
			case 'CallExpression':
				node = node.callee;
				break;
			case 'TaggedTemplateExpression':
				node = node.tag;
				break;
			case 'TSAsExpression':
			case 'TSSatisfiesExpression':
			case 'TSNonNullExpression':
			case 'ChainExpression':
				node = node.expression;
				break;
			case 'UpdateExpression':
				if (node.prefix) return node;
				node = node.argument;
				break;
			default:
				return node;
		}
	}
}

/**
 * A JSX statement outside a template body, printed with a semicolon.
 * @param {Node} node
 * @returns {Node}
 */
function plainStatement(node) {
	return isTsrxOutput(node) ? expressionStatement(node) : node;
}

/**
 * A template body's output node, printed without a semicolon.
 * @param {Node} node
 * @returns {Node}
 */
function templateStatement(node) {
	if (!isTsrxOutput(node)) return node;
	return { ...expressionStatement(node), tsrxOutput: true };
}

/**
 * @param {Node} node
 * @param {string} from
 * @param {string} to
 */
function rename(node, from, to) {
	if (node[from] !== undefined) {
		node[to] ??= node[from];
		delete node[from];
	}
}
