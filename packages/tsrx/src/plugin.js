/**
@import * as AST from 'estree'
@import * as ESTreeJSX from 'estree-jsx'
@import { Parse } from '@tsrx/core/types'
@import { Diagnostic } from './diagnostics.js'
@import { CompileError } from '../types/index'
 */

import * as acorn from 'acorn';
import { isWhitespaceTextNode, BINDING_TYPES, DestructuringErrors } from './parse/index.js';
import { parse_style } from './parse/style.js';
import { regex_newline_characters, regex_not_whitespace } from './utils/patterns.js';
import { error } from './errors.js';
import {
	DIAGNOSTIC_CODES,
	TS_ERRORS,
	TS_SYNTAX_ERROR_CODES,
	TSRX_ERRORS,
	UPSTREAM_ERRORS,
	get_upstream_error,
} from './diagnostics.js';
import { extract_identifiers, is_tsrx_render_output_node } from './utils/ast.js';
import { keyword_suggestion } from './utils/keyword-suggestion.js';

/** Whitespace and comments from `lastIndex` on, like acorn's `skipSpace` */
const regex_space_and_comments = /(?:\s|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/)*/y;

/** A character acorn's `skipSpace` skips as whitespace or a line terminator */
const regex_whitespace_character = /\s/;

/** An identifier character at the start, ASCII or not */
const regex_identifier_part = /^[\p{ID_Continue}$\u200C\u200D]/u;

/**
 * Where each directive clause belongs, as TSRX1012 says it.
 * @type {Record<string, string>}
 */
const CLAUSE_PLACEMENT = {
	else: 'right after an `@if` block',
	empty: 'right after an `@for` block',
	pending: 'right after an `@try` block',
	catch: 'right after an `@try` or `@pending` block',
	case: 'directly inside an `@switch` body',
	default: 'directly inside an `@switch` body',
};

/**
 * A comment between template children, as `#parseTemplateRawText` reads it.
 * @typedef {{ type: 'Line' | 'Block', value: string, start: number, end: number }} TemplateTextComment
 */

/**
 * An error the parser reports: TSRX's own ({@link Diagnostic}), or acorn's or
 * acorn-typescript's message, with the code the lookup has for it.
 * @typedef {{ code: string | undefined, message: string }} ReportedError
 */

/**
 * An expression being read that can be a generic arrow function (see
 * `#parseGenericArrowFunction`): where its type parameters start, where its
 * parameter list starts (known once the type parameters are read), where the
 * arrow function starts (its `(`, or `async`), whether an arrow function was
 * read from there, and the error that the arrow function threw after its `=>`.
 * In a `.mts` or `.cts` file, while it's read as an arrow function whose type
 * parameters are TS7060 (`reserved`), the checker errors in it, which come
 * after its own (`held`, see `#reportReservedArrowTypeParameters`), the errors
 * held around it (`outerHeld`), and the arrow function once its `=>` is read
 * (`node`). Otherwise, where its errors are recorded or held, when they
 * aren't thrown, from the length the list had when its type parameters were
 * read (`recorded`), and those its attempt recorded before the error it threw
 * after its `=>` (`kept`, see `parseArrowExpression`).
 * @typedef {{
 *   typeParametersStart: number,
 *   parametersStart: number,
 *   arrowStart: number,
 *   arrowRead: boolean,
 *   error: SyntaxError | null,
 *   reserved: AST.TSTypeParameterDeclaration | null,
 *   held: CompileError[],
 *   outerHeld: CompileError[] | null,
 *   node?: AST.ArrowFunctionExpression,
 *   recorded: { errors: CompileError[], length: number } | null,
 *   kept: CompileError[],
 * }} GenericArrowFunction
 */

/**
 * The modifiers TypeScript's parser reads before a declaration (see
 * `#readDeclarationModifiers`): their tokens, the word that starts the
 * declaration, and where a second `static` is, or -1.
 * @typedef {{
 *   modifiers: Parse.LookaheadState[],
 *   declaration: string,
 *   declaration_expected: number,
 * }} DeclarationModifiers
 */

/**
 * Where a declaration with modifiers is, for TypeScript's checks of them (see
 * `#modifierContext`).
 * @typedef {{ block: boolean, ambient: boolean }} ModifierContext
 */

/**
 * The `impure`, `suspends`, and `owned` modifiers written before a function,
 * as `readWord` read them: each with where it starts, and the first's location
 * (see `#noteFunctionModifier`). `misplaced` marks them as already reported
 * out of order (see `#checkModifierAfterWord`).
 * @typedef {{
 *   words: Array<{ name: FunctionModifier, start: number }>,
 *   startLoc: AST.Position | undefined,
 *   misplaced: boolean,
 * }} FunctionModifiers
 */

/** @typedef {'impure' | 'suspends' | 'owned'} FunctionModifier */

/**
 * The modifiers a function took, for `#checkFunctionModifiers`: `asyncAt` is
 * where the `async` after an `owned` starts, or -1, and `setter` whether it
 * is an `owned` setter.
 * @typedef {{
 *   words: FunctionModifiers['words'],
 *   asyncAt: number,
 *   setter: boolean,
 * }} TakenFunctionModifiers
 */

/**
 * An open namespace or module body, at `depth` in the scope stack, and the
 * export specifiers in it that name what it hasn't declared yet (see
 * `tsParseModuleBlock`). `scope` is the body's scope, kept once it has one.
 * @typedef {{ depth: number, scope: Parse.Scope | null, ids: AST.Identifier[] }} ModuleBodyExports
 */

/**
 * The kinds of declaration TypeScript's checker tells apart when it checks
 * their modifiers.
 * @typedef {'class' | 'function' | 'variable' | 'using' | 'await using' | 'enum' | 'interface' | 'type' | 'module' | 'import'} ModifiedDeclarationKind
 */

/**
 * A list of expressions being read: the items of a parenthesized expression,
 * or a list that `parseExprList` reads, such as a call's arguments. Whether it
 * can be an arrow function's parameters, and where the first `?` or type
 * annotation that only a parameter can have is in it, with its error (-1 and
 * `null` when there is none). See `#checkParameterSyntax`.
 * @typedef {{ parameters: boolean, position: number, error: Diagnostic | null }} ExpressionList
 */

/**
 * The statements of a module or of a namespace's block, whose exports TypeScript
 * declares in one table with the other blocks of the namespace (see
 * `#findExportBlocks`): a key of its own, whether it exports each of its
 * declarations, as an ambient block without export declarations does, and the
 * statement lists around it, innermost first.
 * @typedef {{ body: AST.Node[], block: string, exports_all: boolean, parents: AST.Node[][] }} ExportBlock
 */

/**
 * When collecting, a list being read that can be an arrow function's
 * parameters (see `#parseArrowParameterList`): where its `(` is, whether type
 * parameters come before it, how many `parseMaybeAssign` calls deep the parser
 * is in one of its items, and the items read after a rest element, with their
 * destructuring errors (see `#readArrowParametersPastRestElement`).
 * @typedef {{
 *   parenStart: number,
 *   generic: boolean,
 *   depth: number,
 *   pastRest: {
 *     items: AST.Expression[],
 *     refDestructuringErrors: Parse.DestructuringErrors,
 *   } | null,
 * }} ArrowParameterList
 */

const CharCode = Object.freeze({
	tab: 9,
	lineFeed: 10,
	carriageReturn: 13,
	space: 32,
	doubleQuote: 34,
	numberSign: 35,
	dollar: 36,
	ampersand: 38,
	singleQuote: 39,
	openParen: 40,
	closeParen: 41,
	comma: 44,
	hyphen: 45,
	asterisk: 42,
	dot: 46,
	slash: 47,
	colon: 58,
	semicolon: 59,
	lessThan: 60,
	equals: 61,
	greaterThan: 62,
	questionMark: 63,
	at: 64,
	digit0: 48,
	digit9: 57,
	uppercaseA: 65,
	uppercaseZ: 90,
	openBracket: 91,
	backslash: 92,
	closeBracket: 93,
	underscore: 95,
	backtick: 96,
	lowercaseA: 97,
	lowercaseI: 105,
	lowercaseO: 111,
	lowercaseS: 115,
	lowercaseZ: 122,
	openBrace: 123,
	closeBrace: 125,
});

const TYPE_PARAMETER_MODIFIERS = new Set(['const']);
// The reserved words, which never name a type parameter: acorn's keywords and
// `enum`, as TypeScript's `isIdentifier` has them.
const RESERVED_WORDS = new Set([
	...Object.values(acorn.tokTypes).flatMap((type) => type.keyword ?? []),
	'enum',
]);

// Nodes that ESTree's decorators extension gives a `decorators` array.
const DECORATABLE_NODE_TYPES = new Set([
	'ClassDeclaration',
	'ClassExpression',
	'MethodDefinition',
	'PropertyDefinition',
]);
const regex_identifier = /[$_\p{ID_Start}][$_\u200c\u200d\p{ID_Continue}]*/uy;
/** An identifier that may be written with Unicode escapes, as TypeScript's scanner reads one. */
const regex_escaped_identifier =
	/(?:[$_\p{ID_Start}]|\\u(?:[\da-fA-F]{4}|\{[\da-fA-F]+\}))(?:[$_\u200c\u200d\p{ID_Continue}]|\\u(?:[\da-fA-F]{4}|\{[\da-fA-F]+\}))*/uy;
/** A Unicode escape at a position, `\uXXXX` or `\u{X}`, with its hex digits. */
const regex_name_escape_at = /\\u(?:([\da-fA-F]{4})|\{([\da-fA-F]+)\})/y;
/**
 * acorn's own identifier tests, which acorn-typescript uses to decide that a
 * JSX name starts: the JSX name reader must take every character they take,
 * or a name could stop before its first character. acorn's types don't
 * declare them.
 */
const { isIdentifierChar: is_identifier_char, isIdentifierStart: is_identifier_start } =
	/** @type {{ isIdentifierChar(code: number, astral?: boolean): boolean, isIdentifierStart(code: number, astral?: boolean): boolean }} */ (
		/** @type {unknown} */ (acorn)
	);
// The files TypeScript reads without JSX, and the ones where it reserves the
// syntax a JSX file would read as a tag (TS7059, TS7060).
const regex_file_without_jsx = /\.[cm]?ts$/;
// The files the parser reads as TypeScript or JavaScript, where `impure`,
// `suspends`, `owned`, and `renders` are always names: they mark a function
// with a directive instead.
const regex_file_without_function_modifiers = /\.[cm]?[jt]sx?$/;
const regex_reserved_jsx_like_file = /\.[cm]ts$/;

const regex_line_break = /\r\n?|[\n\u2028\u2029]/;
// A word written with an escape, from `lastIndex`.
const regex_escaped_word = /[$_\p{ID_Continue}\u200c\u200d]*\\/uy;

// The expressions that assert a type, which an assignment target can be.
const TYPE_ASSERTIONS = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSTypeAssertion',
]);
/**
 * A list of expressions that can't be an arrow function's parameters (see
 * `#checkParameterSyntax`), which nothing notes anything in.
 * @type {Readonly<ExpressionList>}
 */
const NON_PARAMETER_LIST = Object.freeze({ parameters: false, position: -1, error: null });
// The words besides `export` that TypeScript's parser reads as modifiers before
// a declaration (`isDeclaration`), on the line of the next token (`static` on
// any line).
// The modifiers that start no statement in a list before a name or keyword on
// their line, unless they start a declaration (TypeScript's
// `isStartOfStatement`).
// The declarations whose names TypeScript's checker checks for `let`
// (`checkGrammarNameInLetOrConstDeclarations`).
const LEXICAL_DECLARATION_KINDS = new Set(['let', 'const', 'using', 'await using']);
const STATEMENT_START_MODIFIERS = new Set([
	'accessor',
	'private',
	'protected',
	'public',
	'readonly',
	'static',
]);
// The words before a declaration's name: modifiers and the keywords that start
// one (see `#escapedModifierStartsDeclaration`).
const DECLARATION_PREFIX_WORDS = new Set([
	'abstract',
	'accessor',
	'async',
	'class',
	'const',
	'declare',
	'defer',
	'enum',
	'function',
	'global',
	'interface',
	'let',
	'module',
	'namespace',
	'override',
	'private',
	'protected',
	'public',
	'readonly',
	'static',
	'type',
	'using',
	'var',
]);
// The keywords a declaration's name follows.
const NAMED_AFTER_WORDS = new Set([
	'class',
	'const',
	'defer',
	'enum',
	'function',
	'interface',
	'let',
	'module',
	'namespace',
	'type',
	'using',
	'var',
]);
const DECLARATION_MODIFIERS = new Set([
	'abstract',
	'accessor',
	'async',
	'declare',
	'private',
	'protected',
	'public',
	'readonly',
	'static',
]);
// The modifiers that only a class member takes, which the tree of a declaration
// has no place for.
const CLASS_MEMBER_MODIFIERS = new Set([
	'accessor',
	'private',
	'protected',
	'public',
	'readonly',
	'static',
]);
// The words TypeScript's parser reads as keyword types (`parseKeywordAndNoDot`).
const KEYWORD_TYPES = new Set([
	'any',
	'bigint',
	'boolean',
	'never',
	'number',
	'object',
	'string',
	'symbol',
	'undefined',
	'unknown',
]);
// The modifiers acorn-typescript reads before a parameter.
const PARAMETER_MODIFIERS = ['public', 'private', 'protected', 'override', 'readonly'];
// The statements TypeScript's parser reads after decorators, as declarations
// (`parseDeclarationWorker`). Before anything else it expects a declaration.
const DECORATED_DECLARATION_TYPES = new Set([
	'VariableDeclaration',
	'FunctionDeclaration',
	'TSDeclareFunction',
	'ClassDeclaration',
	'TSInterfaceDeclaration',
	'TSTypeAliasDeclaration',
	'TSEnumDeclaration',
	'TSModuleDeclaration',
	'ImportDeclaration',
	'TSImportEqualsDeclaration',
	'ExportNamedDeclaration',
	'ExportDefaultDeclaration',
	'ExportAllDeclaration',
	'TSExportAssignment',
	'TSNamespaceExportDeclaration',
]);
// The words besides reserved words that start one of those declarations.
const DECLARATION_KEYWORDS = new Set([
	'abstract',
	'async',
	'await',
	'declare',
	'enum',
	'global',
	'interface',
	'let',
	'module',
	'namespace',
	'type',
	'using',
]);

/**
 * Errors that acorn and `@sveltejs/acorn-typescript` raise while parsing, but that
 * TypeScript's parser accepts and reports only as checker (type-check) diagnostics
 * (#415). In `collect` and `loose` mode the parser records them in `errors` and
 * keeps parsing, as TypeScript does; a strict parse still throws them. Every other
 * error still throws.
 *
 * `raise` and `raiseRecoverable` return for these errors, so each one is listed
 * only after checking that the code raising it upstream goes on to build the same
 * node it builds for valid code. Mistakes whose raise site can't continue are
 * handled by narrow overrides instead: a comma after a rest element
 * (`#collectCheckerLevelError`, `parseBindingList`,
 * `#readArrowParametersPastRestElement`, `#parseObjectPatternRest`), a rest parameter's or rest element's
 * default (`#readRestParameterDefault`, `#readRestElementDefault`,
 * `#toRestElementWithDefault`), `const` without an
 * initializer (`parseVarId`), a declaration list without a declarator
 * (`parseVarStatement`, `parseForStatement`), `await` in a namespace
 * (`canAwait`), a private name outside a class (the constructor and
 * `parsePrivateIdent`), a word reserved in strict mode used as a name
 * (`raiseRecoverable`), a modifier on a rest parameter
 * (`#parseRestParameterProperty`), a modifier on an arrow function's parameter
 * (`#parseArrowParameterProperty`), and decorators before a declaration other
 * than a class (`parseDecorators`, `#parseDecoratedStatement`).
 *
 * acorn's errors here are ECMAScript early errors, which acorn rightly raises;
 * acorn-typescript's are TypeScript checker diagnostics.
 * UPSTREAM(sveltejs/acorn-typescript#89): whether acorn-typescript should report
 * TypeScript diagnostics as parse errors at all.
 *
 * Each is an entry of `TS_ERRORS` or `TSRX_ERRORS`, which TSRX raises and the
 * lookup gives for upstream's message in the same words, or an entry of
 * `UPSTREAM_ERRORS`, for an upstream message TSRX doesn't write.
 * @type {Set<unknown>}
 */
const CHECKER_LEVEL_ERRORS = new Set([
	// acorn and acorn-typescript: a redeclared variable, import, type alias, or
	// private name (TS2300), and a repeated parameter name (TS2300).
	UPSTREAM_ERRORS.REDECLARED,
	TS_ERRORS.ARGUMENT_NAME_CLASH,
	// acorn: `export { missing }` (TS2304).
	UPSTREAM_ERRORS.EXPORT_NOT_DEFINED,
	// acorn: `a?.b = c` (TS2779).
	UPSTREAM_ERRORS.OPTIONAL_CHAIN_ASSIGNMENT,
	// acorn: `import.foo` (TS17012), or `import.foo('x')` (TS18061, see
	// `raiseRecoverable`).
	UPSTREAM_ERRORS.IMPORT_META_PROPERTY,
	// acorn: `new.target` outside a function (TS17013).
	UPSTREAM_ERRORS.NEW_TARGET_OUTSIDE_FUNCTION,
	// acorn: `super` outside a method, or `super()` outside a derived class's
	// constructor (TS2337, TS2335).
	UPSTREAM_ERRORS.SUPER_OUTSIDE_METHOD,
	UPSTREAM_ERRORS.SUPER_CALL_OUTSIDE_CONSTRUCTOR,
	// acorn: `function f(...a,) {}` (TS1013).
	TS_ERRORS.REST_ELEMENT_TRAILING_COMMA,
	// acorn-typescript: `abstract` members in a class that isn't abstract (TS1244).
	UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS,
	// `abstract function f() {}`, `export abstract let x = 1;` (TS1242), raised
	// by `tsParseDeclaration` and `tsTryParseDeclare`.
	TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED,
	// `export global {}` (TS2668), raised by `parseExportDeclaration`.
	TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION,
	// acorn-typescript: `declare class A { x = 1 }`, `declare let x = 1` (TS1039).
	UPSTREAM_ERRORS.AMBIENT_INITIALIZER,
	// acorn-typescript: modifiers out of order, incompatible, or repeated
	// (TS1029, TS1243, TS1030, TS1028). See `raise` for the repeated ones.
	TS_ERRORS.MODIFIER_MUST_PRECEDE,
	TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH,
	TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN,
	UPSTREAM_ERRORS.DUPLICATE_MODIFIER,
	// acorn-typescript: a modifier where TypeScript doesn't allow one, on a type
	// member (TS1070) or a type parameter (TS1273), or `in` or `out` outside the
	// type parameters of a class, interface, or type alias (TS1274). See `raise`.
	UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER,
	UPSTREAM_ERRORS.TYPE_PARAMETER_MODIFIER,
	UPSTREAM_ERRORS.VARIANCE_MODIFIER,
	// acorn-typescript: a parameter property with a binding pattern,
	// `constructor(public [a]: T) {}` (TS1187), also with a default (see
	// `#parseAssignableListItem`).
	TS_ERRORS.PATTERN_PARAMETER_PROPERTY,
	// acorn-typescript: a parameter property modifier on a function's or a
	// signature's parameter, `function f(public x) {}` (TS2369). See
	// `parseBindingList` and `tsParseBindingListForSignature`.
	TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
	// A parameter's default in a signature, `type F = (a = 1) => void` (TS2371),
	// raised by `tsParseBindingListForSignature`.
	TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER,
	// acorn-typescript: `private #x` (TS18010), `abstract #x` (TS18019).
	UPSTREAM_ERRORS.PRIVATE_ELEMENT_ACCESSIBILITY,
	UPSTREAM_ERRORS.PRIVATE_ELEMENT_ABSTRACT,
	// `function f({ a }?: T) {}` (TS2463), raised by `parseFunctionBody` for a
	// function with a body.
	TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER,
	// `function f(...a?: T[]) {}` (TS1047), raised by `parseBindingListItem`.
	TS_ERRORS.OPTIONAL_REST_PARAMETER,
	// `function f(...a = []) {}` (TS1048), raised by `parseBindingListItem`, or
	// by `parseFunctionBody` for an arrow function. See
	// `#readRestParameterDefault`.
	TS_ERRORS.REST_PARAMETER_INITIALIZER,
	// acorn-typescript: `class A { @dec constructor() {} }` (TS1206).
	UPSTREAM_ERRORS.DECORATED_CONSTRUCTOR,
	// acorn-typescript: `with { type: 'json', type: 'json' }`, an ECMAScript early
	// error that TypeScript doesn't report at all.
	TSRX_ERRORS.DUPLICATED_ATTRIBUTE_KEY,
]);

/** See `#isSyntaxError`. */
const SYNTAX_ERROR_CODES = new Set(TS_SYNTAX_ERROR_CODES);

/** The codes of `CHECKER_LEVEL_ERRORS` (see `#isSyntaxError`). */
const CHECKER_LEVEL_CODES = new Set(
	[...CHECKER_LEVEL_ERRORS].map((kind) => /** @type {{ code: string }} */ (kind).code),
);

/**
 * @param {string | { message?: string }} message
 * @returns {string}
 */
function get_error_message(message) {
	return typeof message === 'string'
		? message
		: typeof message?.message === 'string'
			? message.message
			: String(message);
}

/**
 * Whether a `@{ … }` block renders anything, through any chain of blocks in
 * its render position.
 * @param {AST.JSXCodeBlock} block
 * @returns {boolean}
 */
function has_code_block_render(block) {
	const render = block.render;
	if (render == null) return false;
	return render.type === 'JSXCodeBlock' ? has_code_block_render(render) : true;
}

/**
 * The `@{ … }` blocks every target inlines before a `return` of `argument`, in
 * the same function: a returned code-only block, and each code-only child of a
 * returned fragment. The lowering returns what a fragment's `{ … }` holds, and
 * a render-only block's output, the same way (`build_return_expression`), so
 * this follows `{ … }` containers and render-only blocks too. It follows every
 * container, so it also takes in a few blocks that the lowering runs in a
 * function of their own, such as `<>{@{ … }}<b /></>`, which TS1114 was
 * reported for before too.
 * @param {AST.Node | null | undefined} argument
 * @returns {AST.JSXCodeBlock[]}
 */
function get_inlined_code_blocks(argument) {
	/** @type {AST.JSXCodeBlock[]} */
	const blocks = [];
	collect_returned_code_blocks(argument, true, blocks);
	return blocks;
}

/**
 * Add to `blocks` the code-only blocks inlined from `node`, a returned value or
 * a part of one (see `get_inlined_code_blocks`). A fragment's code-only
 * children are inlined when the fragment is returned or in a `{ … }`
 * container, and not when it is a child of another fragment or a render-only
 * block's output, whose containers are still followed.
 * @param {AST.Node | null | undefined} node
 * @param {boolean} inline whether a code-only block here is inlined
 * @param {AST.JSXCodeBlock[]} blocks
 * @returns {void}
 */
function collect_returned_code_blocks(node, inline, blocks) {
	let value = node;
	while (value?.type === 'ParenthesizedExpression') value = value.expression;
	if (value?.type === 'JSXExpressionContainer') {
		collect_returned_code_blocks(value.expression, true, blocks);
	} else if (value?.type === 'JSXFragment') {
		for (const child of value.children) {
			if (child.type === 'JSXExpressionContainer') {
				collect_returned_code_blocks(child, true, blocks);
			} else if (child.type === 'JSXFragment') {
				collect_returned_code_blocks(child, false, blocks);
			} else if (child.type === 'JSXCodeBlock') {
				collect_returned_code_blocks(child, inline, blocks);
			}
		}
	} else if (value?.type === 'JSXCodeBlock') {
		if (!has_code_block_render(value)) {
			if (inline) blocks.push(/** @type {AST.JSXCodeBlock} */ (value));
		} else if ((value.body ?? []).length === 0) {
			collect_returned_code_blocks(value.render, false, blocks);
		}
	}
}

/**
 * The labeled statements a code-only `@{ … }` block runs in its own function's
 * code once inlined: those in its statements and in the blocks chained in its
 * render position.
 * @param {AST.JSXCodeBlock} block
 * @param {AST.Node[]} labels
 * @returns {void}
 */
function collect_inlined_labels(block, labels) {
	collect_statement_labels(block.body, labels);
	if (block.render?.type === 'JSXCodeBlock') collect_inlined_labels(block.render, labels);
}

/**
 * The labeled statements in `node`, leaving out functions, classes and
 * template output (elements, fragments, `@{ … }` blocks and directives), which
 * run in functions of their own, but taking in the blocks a `return` inlines.
 * @param {unknown} node
 * @param {AST.Node[]} labels
 * @returns {void}
 */
function collect_statement_labels(node, labels) {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const child of node) collect_statement_labels(child, labels);
		return;
	}
	const type = /** @type {{ type?: unknown }} */ (node).type;
	if (typeof type !== 'string') return;
	if (type === 'ReturnStatement') {
		const argument = /** @type {AST.ReturnStatement} */ (node).argument;
		for (const block of get_inlined_code_blocks(argument)) {
			collect_inlined_labels(block, labels);
		}
		return;
	}
	if (
		type === 'FunctionDeclaration' ||
		type === 'FunctionExpression' ||
		type === 'ArrowFunctionExpression' ||
		type === 'ClassDeclaration' ||
		type === 'ClassExpression' ||
		type.startsWith('JSX')
	) {
		return;
	}
	if (type === 'LabeledStatement') labels.push(/** @type {AST.Node} */ (node));
	for (const [key, value] of Object.entries(node)) {
		if (key === 'metadata' || key === 'loc' || key === 'range') continue;
		collect_statement_labels(value, labels);
	}
}

/**
 * Mark `node`, a `@{ … }` body's output, as one that a later output or
 * statement displaced, whose mistake TSRX2011 or TSRX2012 reports. The
 * analysis doesn't report it again as unused output (TSRX2010, #981).
 * @param {AST.Node} node
 */
function mark_misplaced_output(node) {
	node.metadata ??= { path: [] };
	node.metadata.misplaced_output = true;
}

/**
 * Whether an arrow function's parameter, read as an expression before `=>`,
 * becomes a binding pattern, with or without a type annotation and a default.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_pattern_parameter_expression(node) {
	/** @typedef {{ type: string, left?: unknown, expression?: unknown }} ParameterExpression */
	let target = /** @type {ParameterExpression} */ (node);
	// A default: acorn makes the left side of `=` a pattern already.
	if (target.type === 'AssignmentExpression') {
		target = /** @type {ParameterExpression} */ (target.left);
	}
	// A type annotation.
	if (target.type === 'TSTypeCastExpression') {
		target = /** @type {ParameterExpression} */ (target.expression);
	}
	return (
		target.type === 'ArrayExpression' ||
		target.type === 'ObjectExpression' ||
		target.type === 'ArrayPattern' ||
		target.type === 'ObjectPattern'
	);
}

// acorn's one error for an import or export inside a block.
const NESTED_IMPORT_EXPORT = "'import' and 'export' may only appear at the top level";
// acorn-typescript's error for `import type A = B.C` (see `raise`).
const IMPORT_ALIAS_IMPORT_TYPE = "An import alias can not use 'import type'.";
// TypeScript's binder flags for what an export declares, and the flags of the
// declarations each can't share a symbol with (see `#reportDuplicateExports`).
const SYMBOL_FUNCTION_SCOPED_VARIABLE = 1;
const SYMBOL_BLOCK_SCOPED_VARIABLE = 1 << 1;
const SYMBOL_PROPERTY = 1 << 2;
const SYMBOL_FUNCTION = 1 << 4;
const SYMBOL_CLASS = 1 << 5;
const SYMBOL_INTERFACE = 1 << 6;
const SYMBOL_CONST_ENUM = 1 << 7;
const SYMBOL_REGULAR_ENUM = 1 << 8;
const SYMBOL_VALUE_MODULE = 1 << 9;
const SYMBOL_NAMESPACE_MODULE = 1 << 10;
const SYMBOL_TYPE_ALIAS = 1 << 19;
const SYMBOL_ALIAS = 1 << 21;
// `SymbolFlags.Value` and `SymbolFlags.Type`, as TypeScript 5.9 computes them.
const SYMBOL_VALUE = 111551;
const SYMBOL_TYPE = 788968;
// acorn-typescript's error for modifiers before a class `static` block, and the
// properties its modifiers set on the block's node.
const STATIC_BLOCK_MODIFIERS = 'Static class blocks cannot have any modifier.';
const STATIC_BLOCK_MODIFIER_KEYS = [
	'declare',
	'accessibility',
	'accessor',
	'override',
	'abstract',
	'readonly',
];
// The modifiers acorn-typescript reads before a class member
// (`parseClassElement`).
const CLASS_ELEMENT_MODIFIERS = [
	'declare',
	'private',
	'public',
	'protected',
	'accessor',
	'override',
	'abstract',
	'readonly',
	'static',
];
// acorn's errors for a word reserved only in strict mode used as a name, and
// for `let` as the name of a `let` or `const` declaration (see
// `raiseRecoverable`).
const regex_strict_mode_reserved_word =
	/^(?:The keyword '(implements|interface|let|package|private|protected|public|static|yield)' is reserved|(?:Binding|Assigning to) (implements|interface|let|package|private|protected|public|static|yield) in strict mode)$/;
const LET_LEXICAL_BINDING = 'let is disallowed as a lexically bound name';
// acorn's error for `import.<name>` with an escape in it (see `raiseRecoverable`).
const IMPORT_META_ESCAPE = "'import.meta' must not contain escaped characters";
const regex_identifier_escape = /\\u(?:\{([\da-f]+)\}|([\da-f]{4}))/giu;

/**
 * `name`, a name as written, with its escapes (`\u0061`, `\u{61}`) decoded.
 * @param {string} name
 * @returns {string}
 */
function decode_identifier_escapes(name) {
	return name.replace(regex_identifier_escape, (_, braced, plain) =>
		String.fromCodePoint(Number.parseInt(braced ?? plain, 16)),
	);
}

/**
 * `word`, a word with escapes in it, decoded, or `null` when an escape is out
 * of range or a surrogate, or the decoded word isn't a name.
 * @param {string} word
 * @returns {string | null}
 */
function decode_identifier_name(word) {
	for (const [, braced, plain] of word.matchAll(regex_identifier_escape)) {
		const code = Number.parseInt(braced ?? plain, 16);
		// A surrogate isn't a character of a name on its own.
		if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
	}
	const decoded = decode_identifier_escapes(word);
	return regex_plain_name.test(decoded) ? decoded : null;
}

// A name, without escapes, that TypeScript's parser reads as an identifier
// where an expression starts: not one of the reserved words acorn reads as
// one (see `semicolon`).
const regex_plain_name = /^[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*$/u;
// The words that TypeScript's scanner reads as keywords, not identifiers, and
// acorn-typescript as names (`tt.name`); see `#declarationAfterDeclare`.
const TYPESCRIPT_KEYWORD_NAMES = new Set([
	'accessor',
	'any',
	'as',
	'async',
	'await',
	'bigint',
	'boolean',
	'constructor',
	'defer',
	'from',
	'get',
	'implements',
	'infer',
	'intrinsic',
	'is',
	'let',
	'never',
	'number',
	'object',
	'of',
	'out',
	'override',
	'package',
	'private',
	'protected',
	'public',
	'require',
	'satisfies',
	'set',
	'static',
	'string',
	'symbol',
	'undefined',
	'unknown',
	'using',
	'yield',
]);
// The names after which TypeScript's parser reports another error than TS1434
// for a missing `;`, or none (`parseErrorForMissingSemicolonAfter`), which
// keep TS1005 here.
const NAMES_WITH_OWN_MISSING_SEMICOLON_ERROR = new Set([
	'declare',
	'interface',
	'is',
	'module',
	'namespace',
	'type',
]);
// The start of a word that `regex_next_token` reads.
const regex_word_start = /^(?:[\p{ID_Start}$_]|\\u)/u;
// The syntax errors in a JSX name that a parse reads on after (see
// `#reportJSXNameError`): an escape (TS17021), and a `-` in a member name's
// part after a `.` (TS1003, or TS1005 in a closing tag).
const JSX_NAME_SYNTAX_ERROR_CODES = new Set(['TS17021', 'TS1003', 'TS1005']);
// A word, or any other character, after whitespace and comments. A word may
// have identifier escapes in it, and is read up to 64 characters at a time.
const regex_next_token =
	/(?:\s|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/)*((?:[\p{ID_Start}$_]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]{1,6}\})(?:[\p{ID_Continue}$\u200c\u200d]|\\u[\da-fA-F]{4}|\\u\{[\da-fA-F]{1,6}\}){0,63}|\S)/uy;

/**
 * TypeScript's error for the import or export at `position` inside a block,
 * where acorn raises `NESTED_IMPORT_EXPORT`: TS1232 for an import, and for an
 * export TS1231 (`export =`), TS1316 (`export as namespace`), TS1233 (a list
 * or `*`), TS1258 (a default expression), TS1235 or TS1234 (a namespace or an
 * ambient module, see `module_declaration_place_error`), and otherwise TS1184
 * at the `export` modifier.
 * @param {string} input
 * @param {number} position
 * @returns {Diagnostic}
 */
function nested_import_export_error(input, position) {
	/** @type {string[]} */
	const tokens = [];
	regex_next_token.lastIndex = position;
	for (let match; tokens.length < 6 && (match = regex_next_token.exec(input));) {
		let word = match[1];
		const escape = word.indexOf('\\');
		if (escape !== -1) {
			// TypeScript reads `glo\u0062al` as `global`. An escape that doesn't
			// make a name (`as\u0020`) ends the word before it, as without escapes.
			const decoded = decode_identifier_name(word);
			if (decoded === null) {
				word = word.slice(0, escape) || '\\';
				regex_next_token.lastIndex = match.index + match[0].length - match[1].length + word.length;
			} else {
				word = decoded;
			}
		}
		tokens.push(word);
	}
	const [keyword, first, second, third] = tokens;
	if (keyword === 'import' || first === 'import') return TS_ERRORS.NESTED_IMPORT;
	if (first === '=') return TS_ERRORS.NESTED_EXPORT_ASSIGNMENT;
	if (first === 'as') return TS_ERRORS.NESTED_GLOBAL_EXPORT;
	if (first === '{' || first === '*' || (first === 'type' && (second === '{' || second === '*'))) {
		return TS_ERRORS.NESTED_EXPORT;
	}
	if (
		first === 'default' &&
		!(
			second === 'function' ||
			second === 'class' ||
			second === 'interface' ||
			(second === 'async' && third === 'function') ||
			(second === 'abstract' && third === 'class')
		)
	) {
		return TS_ERRORS.NESTED_DEFAULT_EXPORT;
	}
	// The declaration after `declare` and `abstract`, which TypeScript reports
	// there only for its place.
	let declared = 1;
	while (tokens[declared] === 'declare' || tokens[declared] === 'abstract') declared++;
	// `global` is a global augmentation only before `{`.
	if (tokens[declared] === 'global' && tokens[declared + 1] === '{') {
		return TS_ERRORS.NESTED_AMBIENT_MODULE;
	}
	if (tokens[declared] === 'namespace' || tokens[declared] === 'module') {
		const name = tokens[declared + 1];
		return name === '"' || name === "'"
			? TS_ERRORS.NESTED_AMBIENT_MODULE
			: TS_ERRORS.NESTED_NAMESPACE;
	}
	return TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE;
}

/** The words a namespace or module declaration's statement can start with. */
const MODULE_DECLARATION_START_WORDS = new Set([
	'abstract',
	'declare',
	'global',
	'module',
	'namespace',
]);
// A word, from where it starts.
const regex_word = /[\p{ID_Continue}$\u200c\u200d]+/uy;

/**
 * The end of the word at `position`, or the position after it.
 * @param {string} input
 * @param {number} position
 * @returns {number}
 */
function word_end(input, position) {
	regex_word.lastIndex = position;
	return regex_word.test(input) ? regex_word.lastIndex : position + 1;
}

/**
 * TypeScript's checker error for a namespace or module declaration that isn't
 * directly in the module's or a namespace's body
 * (`checkGrammarModuleElementContext`): TS1234 for an ambient module
 * (`module "m"`) or a global augmentation, and TS1235 for any other.
 * @param {AST.TSModuleDeclaration} declaration
 * @returns {Diagnostic}
 */
function module_declaration_place_error(declaration) {
	return declaration.kind === 'global' || declaration.id.type === 'Literal'
		? TS_ERRORS.NESTED_AMBIENT_MODULE
		: TS_ERRORS.NESTED_NAMESPACE;
}

/**
 * The kind of `declaration`, a statement parsed after modifiers, for
 * TypeScript's checks of them.
 * @param {AST.Node} declaration
 * @returns {ModifiedDeclarationKind}
 */
function modified_declaration_kind(declaration) {
	switch (declaration.type) {
		case 'ClassDeclaration':
			return 'class';
		case 'FunctionDeclaration':
		case 'TSDeclareFunction':
			return 'function';
		case 'VariableDeclaration': {
			const kind = /** @type {string} */ (
				/** @type {AST.VariableDeclaration} */ (declaration).kind
			);
			return kind === 'using' || kind === 'await using' ? kind : 'variable';
		}
		case 'TSEnumDeclaration':
			return 'enum';
		case 'TSInterfaceDeclaration':
			return 'interface';
		case 'TSTypeAliasDeclaration':
			return 'type';
		case 'TSModuleDeclaration':
			return 'module';
		default:
			return 'import';
	}
}

/**
 * The error TypeScript's checker reports for a modifier of a declaration of
 * `kind` that the tree leaves out, once the modifiers before it are right: in a
 * block, TS1184 (or TS1030 for a repeated `abstract` on a class or `async` on a
 * function), and otherwise TS1044, TS1024, TS1275, TS1030, TS1242, TS1042,
 * TS1079, TS1491 or TS1495.
 * @param {string} modifier
 * @param {ModifiedDeclarationKind} kind
 * @param {boolean} block
 * @param {boolean} duplicate Whether the same modifier comes before it
 * @returns {Diagnostic}
 */
function dropped_modifier_error(modifier, kind, block, duplicate) {
	if (block) {
		return (modifier === 'abstract' && kind === 'class') ||
			(modifier === 'async' && kind === 'function')
			? TS_ERRORS.MODIFIER_ALREADY_SEEN(modifier)
			: TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE;
	}
	switch (modifier) {
		case 'public':
		case 'protected':
		case 'private':
		case 'static':
			return TS_ERRORS.MODIFIER_ON_MODULE_ELEMENT(modifier);
		case 'readonly':
			return TS_ERRORS.READONLY_MODIFIER_NOT_ALLOWED;
		case 'accessor':
			return TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED;
	}
	if (duplicate) return TS_ERRORS.MODIFIER_ALREADY_SEEN(modifier);
	switch (modifier) {
		case 'abstract':
			return TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED;
		case 'async':
			return TS_ERRORS.MODIFIER_CANNOT_BE_USED_HERE(modifier);
	}
	// `declare`, on an import or a `using` declaration.
	return kind === 'import'
		? TS_ERRORS.MODIFIER_ON_IMPORT('declare')
		: using_modifier_error(/** @type {'using' | 'await using'} */ (kind), modifier);
}

/**
 * TypeScript's error for `modifier` on a `using` or `await using` declaration
 * (TS1491, TS1495).
 * @param {'using' | 'await using'} kind
 * @param {string} modifier
 * @returns {Diagnostic}
 */
function using_modifier_error(kind, modifier) {
	return kind === 'using'
		? TS_ERRORS.MODIFIER_ON_USING(modifier)
		: TS_ERRORS.MODIFIER_ON_AWAIT_USING(modifier);
}

/**
 * The kind of error an error being raised is, for `CHECKER_LEVEL_ERRORS` and
 * `raise`: the entry TSRX raises, or the lookup's entry for acorn's or
 * acorn-typescript's message.
 * @param {string | Diagnostic} error
 * @returns {unknown}
 */
function error_kind(error) {
	return typeof error === 'string' ? get_upstream_error(error) : error;
}

/**
 * The diagnostic of an error being raised: TSRX's own, or acorn's or
 * acorn-typescript's message with its code from the lookup.
 * @param {string | Diagnostic} error
 * @param {unknown} [kind] Its kind, from `error_kind`
 * @returns {ReportedError}
 */
function to_diagnostic(error, kind = error_kind(error)) {
	if (typeof error !== 'string') return error;
	return { code: /** @type {{ code?: string } | undefined} */ (kind)?.code, message: error };
}

// acorn's scope flags and acorn-typescript's namespace scope flag, which neither
// package exports.
const SCOPE_TOP = 1;
const SCOPE_FUNCTION = 2;
const SCOPE_ASYNC = 4;
// The scope of a catch clause whose parameter is a plain name, where Annex B lets
// `var` redeclare that name.
const SCOPE_SIMPLE_CATCH = 32;
const SCOPE_CLASS_STATIC_BLOCK = 256;
const SCOPE_CLASS_FIELD_INIT = 512;
// A `switch` statement's body, where its `case` clauses' statements are read.
const SCOPE_SWITCH = 1024;
const TS_SCOPE_OTHER = 1 << 20;
const TS_SCOPE_TS_MODULE = 1 << 21;
// The scopes whose names are one symbol table in TypeScript's binder, where a
// `var` in a block below them is declared: a module or script, a function, and
// a class static block. A namespace's body is one too (see `#isSymbolTable`).
const TABLE_SCOPE_FLAGS = SCOPE_TOP | SCOPE_FUNCTION | SCOPE_CLASS_STATIC_BLOCK;
// acorn-typescript's binding type for a type alias's name, its flag for an
// enum's, and its flag for a name that only an export specifier can see.
const BIND_TS_TYPE = 6;
const BIND_FLAGS_TS_ENUM = 256;
const BIND_FLAGS_TS_EXPORT_ONLY = 1024;
// acorn's flags for `parseFunction`: a function declaration, whose name is
// optional (after `export default`).
const FUNC_STATEMENT = 1;
const FUNC_NULLABLE_ID = 4;

/**
 * The names each scope declares with `let`, `const`, `using`, or `await using`,
 * which acorn keeps in `lexical` with the names of classes (see
 * `declareName`).
 * @type {WeakMap<Parse.Scope, string[]>}
 */
const block_scoped_names = new WeakMap();

/**
 * @param {Parse.Scope} scope
 * @returns {string[]}
 */
function block_scoped_names_of(scope) {
	let names = block_scoped_names.get(scope);
	if (!names) block_scoped_names.set(scope, (names = []));
	return names;
}

/**
 * The names each scope declares with a function declaration that isn't
 * exported, which TypeScript's binder binds before the other statements of
 * the list (see `declareName`).
 * @type {WeakMap<Parse.Scope, string[]>}
 */
const function_names = new WeakMap();

/**
 * @param {Parse.Scope} scope
 * @returns {string[]}
 */
function function_names_of(scope) {
	let names = function_names.get(scope);
	if (!names) function_names.set(scope, (names = []));
	return names;
}

/**
 * The index each name of a `block_scoped_names` or `function_names` list was
 * first appended at, so that `has_name` doesn't scan the list (#1163).
 * @type {WeakMap<string[], Map<string, number>>}
 */
const name_indexes = new WeakMap();

/**
 * Whether `names` has `name`. The lists only grow, but an abandoned parse
 * truncates them (see `parseEffects`), so the index recorded for a name counts
 * only while the list still holds the name there; `append_name` records the
 * name again once it doesn't.
 * @param {string[]} names
 * @param {string} name
 * @returns {boolean}
 */
function has_name(names, name) {
	const index = name_indexes.get(names)?.get(name);
	return index !== undefined && names[index] === name;
}

/**
 * Append `name` to a `block_scoped_names` or `function_names` list.
 * @param {string[]} names
 * @param {string} name
 * @param {Parse.Parser['parseEffects']} effects
 */
function append_name(names, name, effects) {
	effects?.willAppend(names);
	if (!has_name(names, name)) {
		let indexes = name_indexes.get(names);
		if (!indexes) name_indexes.set(names, (indexes = new Map()));
		indexes.set(name, names.length);
	}
	names.push(name);
}

/**
 * The names of a `catch` clause's parameter, by the scope of the clause, which
 * acorn shares with its block (see `parseTryStatement`).
 * @type {WeakMap<Parse.Scope, string[]>}
 */
const catch_parameter_names = new WeakMap();

/**
 * The held errors that a strict parse throws with acorn's `raise`, as a
 * `SyntaxError`, when it doesn't hold them (see `#releaseErrors`).
 * @type {WeakSet<CompileError>}
 */
const raised_errors = new WeakSet();

/**
 * The held errors that are syntax errors, held for their position as the
 * checker errors are, which a strict parse throws as syntax errors still (see
 * `#isSyntaxError`): a JSX name written with an escape (TS17021).
 * @type {WeakSet<CompileError>}
 */
const held_syntax_errors = new WeakSet();

/**
 * The errors a collecting parse records for a token that starts no statement
 * in a list, and reads on after (see `#checkStatementStart`).
 * @type {WeakSet<CompileError>}
 */
const statement_start_errors = new WeakSet();

/**
 * The empty statements a collecting parse reads a token that starts no
 * statement as (see `#checkStatementStart`), which a template's body leaves out
 * as it does a `;`.
 * @type {WeakSet<AST.Node>}
 */
const skipped_statement_starts = new WeakSet();

/**
 * The held errors that a strict parse raises later than where they're held,
 * when it doesn't hold them (see `#holdingErrors`).
 * @type {WeakSet<CompileError>}
 */
const deferred_errors = new WeakSet();

/**
 * The held errors that a collecting parse records outside acorn-typescript's
 * undo log when it doesn't hold them, so that they stay when it abandons a parse
 * (see `#releaseErrors`).
 * @type {WeakSet<CompileError>}
 */
const unlogged_errors = new WeakSet();

/**
 * The checker errors a strict parse throws: those it raises with
 * `#raiseCheckerError`, records with `#report_recoverable_error_range` when
 * collecting, or held (see `#isSyntaxError`).
 * @type {WeakSet<object>}
 */
const checker_errors_thrown = new WeakSet();

/**
 * Errors by position, and at one position by code, as tsc sorts them.
 * @param {CompileError} a
 * @param {CompileError} b
 */
function compare_errors(a, b) {
	return (
		(a.pos ?? 0) - (b.pos ?? 0) || Number(a.code?.slice(2) ?? 0) - Number(b.code?.slice(2) ?? 0)
	);
}

/**
 * The names that a `typeof` type query in `nodes`, the parameters and return
 * type of a signature, starts with, or the signature's own type predicate with
 * a type (`q is T`): in a type, not in a parameter's default, which isn't
 * checked there, and not a name that a signature in it declares as a parameter
 * of its own, outside its type parameters. A predicate in a signature in it is
 * that signature's.
 * @param {Array<AST.Node | null | undefined>} nodes
 * @returns {Set<string>}
 */
function type_query_names(nodes) {
	/** @type {Set<string>} */
	const names = new Set();
	/** @typedef {{ value: unknown, shadowed: Set<string>, nested: boolean }} Item */
	/** @type {Item[]} */
	const stack = nodes.map((value) => ({ value, shadowed: new Set(), nested: false }));
	while (stack.length > 0) {
		const { value, shadowed, nested } = /** @type {Item} */ (stack.pop());
		if (!value || typeof value !== 'object') continue;
		if (Array.isArray(value)) {
			for (const item of value) stack.push({ value: item, shadowed, nested });
			continue;
		}
		const node = /** @type {Record<string, unknown> & { type?: unknown }} */ (value);
		if (node.type === 'AssignmentPattern') {
			stack.push({ value: node.left, shadowed, nested });
			continue;
		}
		if (
			node.type === 'TSTypeQuery' ||
			(node.type === 'TSTypePredicate' && node.typeAnnotation && !nested)
		) {
			let name = /** @type {{ type: string, name?: string, left?: unknown }} */ (
				node.type === 'TSTypeQuery' ? node.exprName : node.parameterName
			);
			while (name?.type === 'TSQualifiedName') {
				name = /** @type {{ type: string, name?: string, left?: unknown }} */ (name.left);
			}
			if (name?.type === 'Identifier' && name.name && !shadowed.has(name.name)) {
				names.add(name.name);
			}
		}
		let inner = shadowed;
		const signature = Array.isArray(node.parameters);
		if (signature) {
			inner = new Set(shadowed);
			for (const param of /** @type {AST.Node[]} */ (node.parameters)) {
				const pattern = param.type === 'TSParameterProperty' ? param.parameter : param;
				for (const id of extract_identifiers(/** @type {AST.Pattern} */ (pattern))) {
					inner.add(id.name);
				}
			}
		}
		for (const key in node) {
			if (key === 'loc' || key === 'metadata') continue;
			stack.push({
				value: node[key],
				shadowed: key === 'typeParameters' ? shadowed : inner,
				nested: nested || signature,
			});
		}
	}
	return names;
}

/**
 * The deferred errors of a method's parameter list, which come once the method
 * is read (see `parseMethod`).
 * @type {WeakMap<unknown[], CompileError[]>}
 */
const deferred_parameter_errors = new WeakMap();

/**
 * The parameter lists whose duplicate names are reported as they're read (see
 * `#reportParameterList`), which `checkParams` then leaves out.
 * @type {WeakSet<unknown[]>}
 */
const parameter_lists_with_clashes = new WeakSet();

/**
 * The errors held in the parameter list of a function or method, which
 * `parseFunctionBody` reports once it knows whether there is a body: without
 * one, with the TS2371 of each default (see `parseBindingList`).
 * @type {WeakMap<unknown[], CompileError[]>}
 */
const function_parameter_errors = new WeakMap();

/**
 * The parameter lists of abstract methods, which have no implementation, so
 * TypeScript's checker never checks a default in one (see `parseFunctionBody`).
 * @type {WeakSet<unknown[]>}
 */
const abstract_method_parameters = new WeakSet();

/**
 * The errors a strict parse recorded in a generic async arrow function's
 * parameters, which it reports once the arrow function is read (see
 * `parseBindingList` and `parseFunctionBody`).
 * @type {WeakMap<unknown[], CompileError[]>}
 */
const generic_arrow_parameter_errors = new WeakMap();

/**
 * The names each scope declares first with a default-exported class (see
 * `declareName`).
 * @type {WeakMap<Parse.Scope, string[]>}
 */
const default_class_names = new WeakMap();

/**
 * When collecting, the redeclarations each scope has recorded as TS2451: the
 * name, where it's recorded, and acorn's error, TS2300, which a function
 * declaration of the name later in the scope's list makes it (see
 * `declareName`).
 * @type {WeakMap<Parse.Scope, Array<{ name: string, pos: number, fallback: ReportedError }>>}
 */
const block_scoped_redeclarations = new WeakMap();

/**
 * The errors for the exports declared twice, which a collecting parse records
 * once the module is read (see `#reportDuplicateExports`), for a strict parse
 * to tell them (see `parseTopLevel`).
 * @type {WeakSet<CompileError>}
 */
const duplicate_export_errors = new WeakSet();

/**
 * The methods with an `async` before another modifier, which TypeScript reads
 * as a modifier too: the errors acorn-typescript raised for the modifiers
 * after it, held, and the first error of the modifiers (see
 * `tsParseModifiers`).
 * @type {WeakMap<object, { held: CompileError[], found: { start: number, error: Diagnostic } | 'acorn' | null }>}
 */
const leading_async_modifiers = new WeakMap();

/**
 * The class members whose modifiers acorn-typescript reported an error for,
 * as it read them (see `parseClassField`).
 * @type {WeakSet<object>}
 */
const members_with_modifier_errors = new WeakSet();

/** The access modifiers. */
const ACCESSIBILITY_MODIFIERS = new Set(['public', 'protected', 'private']);

/** The modifiers that a method takes. */
const METHOD_MODIFIERS = new Set([
	'public',
	'protected',
	'private',
	'static',
	'override',
	'abstract',
]);

/** The codes of the errors of a combination of modifiers. */
const MODIFIER_ERROR_CODES = new Set(['TS1028', 'TS1029', 'TS1030', 'TS1243']);

/**
 * The codes of the errors TypeScript's checker reports on a modifier, over all
 * of it (`grammarErrorOnNode`, `grammarErrorOnFirstToken`), where the parser
 * finds them at its start (see `#recordCheckerLevelError`).
 */
const MODIFIER_KEYWORD_ERROR_CODES = new Set([
	...MODIFIER_ERROR_CODES,
	'TS1024',
	'TS1031',
	'TS1038',
	'TS1040',
	'TS1042',
	'TS1044',
	'TS1079',
	'TS1089',
	'TS1184',
	'TS1242',
	'TS1275',
	'TS1491',
	'TS1495',
	'TS2668',
]);

/**
 * The codes of the errors of a method's modifiers that acorn-typescript
 * raises at the method's start, once it has read them: `abstract` outside an
 * abstract class (TS1244).
 */
const MEMBER_MODIFIER_ERROR_CODES = new Set(['TS1244']);

/** The modifiers of a class member, with `async`. */
const MEMBER_MODIFIERS_WITH_ASYNC = new Set([
	'public',
	'protected',
	'private',
	'static',
	'override',
	'declare',
	'abstract',
	'readonly',
	'accessor',
	'async',
]);

/** acorn's error for an `async` constructor (see `parseClassMethod`). */
const ASYNC_CONSTRUCTOR = "Constructor can't be an async method";

/**
 * acorn-typescript's error for an `abstract` method with a body (TS1245), which
 * TypeScript reports on a constructor as TS1242 instead (see
 * `parseClassMethod`).
 */
const regex_abstract_implementation =
	/^Method '.+' cannot have an implementation because it is marked abstract\.$/s;

/**
 * acorn-typescript's errors for two modifiers that TypeScript's checker words
 * another way or allows (see `raise`).
 */
const ACCESSOR_WITH_OVERRIDE = TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH('accessor', 'override');
const DECLARE_WITH_OVERRIDE = TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH('declare', 'override');

/**
 * A word, after any spaces and comments. Each space, and each comment to its
 * end, is matched one way only, so a failed match takes linear time.
 */
const regex_word_after_comments =
	/(?:\s|\/\/[^\n\r\u2028\u2029]*(?![^\n\r\u2028\u2029])|\/\*(?:[^*]|\*(?!\/))*\*\/)*([\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*)/uy;

/** @type {WeakMap<Parse.Parser, number[]>} */
const parser_line_starts = new WeakMap();

/**
 * Resolve an offset without rescanning the source from the beginning on every
 * TSRX tokenizer rewind. Acorn's `getLineInfo` is linear in the offset; the
 * parser calls this path often enough that large modules otherwise pay a
 * quadratic location-tracking cost.
 *
 * @param {Parse.Parser} parser
 * @param {number} offset
 * @returns {acorn.Position}
 */
function get_line_info(parser, offset) {
	let starts = parser_line_starts.get(parser);
	if (starts === undefined) {
		starts = [0];
		for (let i = 0; i < parser.input.length; i++) {
			const ch = parser.input.charCodeAt(i);
			if (ch === CharCode.carriageReturn && parser.input.charCodeAt(i + 1) === CharCode.lineFeed) {
				i++;
				starts.push(i + 1);
			} else if (
				ch === CharCode.lineFeed ||
				ch === CharCode.carriageReturn ||
				ch === 0x2028 ||
				ch === 0x2029
			) {
				starts.push(i + 1);
			}
		}
		parser_line_starts.set(parser, starts);
	}

	let low = 0;
	let high = starts.length;
	while (low + 1 < high) {
		const middle = (low + high) >>> 1;
		if (starts[middle] <= offset) low = middle;
		else high = middle;
	}
	// `getLineInfo(input, offset)` treats a CR as a complete line break when
	// `offset` points at the LF of a CRLF pair, even though later offsets treat
	// the pair as one terminator. Preserve that boundary behavior exactly.
	if (
		offset > 0 &&
		parser.input.charCodeAt(offset) === CharCode.lineFeed &&
		parser.input.charCodeAt(offset - 1) === CharCode.carriageReturn
	) {
		return new acorn.Position(low + 2, 0);
	}
	return new acorn.Position(low + 1, offset - starts[low]);
}

/**
 * The part of a dynamic tag expression (`<{expr}>`) that isn't one of the
 * allowed forms, or `null` when the whole expression is one: an identifier, a
 * member access (`props.as`, `this.tag`, `registry[name]`, `items[0]`), or a
 * string literal. A non-self-closing element repeats the expression in its
 * closing tag, so anything more, parentheses and type-only wrappers included,
 * is computed above the element instead (`const Tag = c ? A : B;`).
 * @param {AST.Node} node
 * @returns {AST.Node | null}
 */
function find_invalid_dynamic_tag_part(node) {
	if (node.metadata?.parenthesized) return node;
	if (node.type === 'Identifier') return node.name === 'undefined' ? node : null;
	if (node.type === 'Literal') return typeof node.value === 'string' ? null : node;
	// `a?.b` is a `ChainExpression`, so a member access here is never optional.
	if (node.type !== 'MemberExpression') return node;
	// A chain starts at an identifier or `this`.
	const object = node.object;
	const invalid_object =
		object.type === 'Identifier' || object.type === 'MemberExpression'
			? find_invalid_dynamic_tag_part(object)
			: object.type !== 'ThisExpression' || object.metadata?.parenthesized
				? object
				: null;
	if (invalid_object || !node.computed) return invalid_object;
	// A computed key is an identifier, a string or number literal, or a member
	// access.
	const key = node.property;
	if (key.metadata?.parenthesized) return key;
	if (key.type === 'Identifier') return null;
	if (key.type === 'Literal') {
		return typeof key.value === 'string' || typeof key.value === 'number' ? null : key;
	}
	if (key.type === 'MemberExpression') return find_invalid_dynamic_tag_part(key);
	return key;
}

/**
 * Where `node` ends, after the parentheses around it that a parse without
 * `preserveParens` leaves out of its range (see
 * `parseParenAndDistinguishExpression`).
 * @param {string} input
 * @param {AST.Node & AST.NodeWithLocation} node
 */
function end_after_parentheses(input, node) {
	let end = node.end;
	const paren_start = node.metadata?.paren_start;
	if (paren_start === undefined) return end;
	for (let i = paren_start; i !== -1 && i < node.start;) {
		if (input.charCodeAt(i) !== CharCode.openParen) break;
		i = skip_space_and_comments_from(input, i + 1);
		const close = skip_space_and_comments_from(input, end);
		if (close === -1 || input.charCodeAt(close) !== CharCode.closeParen) break;
		end = close + 1;
	}
	return end;
}

/**
 * Whether `node` is a function declaration, or an overload's signature.
 * @param {AST.Node} node
 */
function is_function_declaration(node) {
	return node.type === 'FunctionDeclaration' || node.type === 'TSDeclareFunction';
}

// The declarations whose name a `declare global` block adds to the global
// scope (see `global_augmentation_names`)
const GLOBAL_DECLARATION_TYPES = new Set([
	'ClassDeclaration',
	'FunctionDeclaration',
	'TSDeclareFunction',
	'TSInterfaceDeclaration',
	'TSTypeAliasDeclaration',
	'TSEnumDeclaration',
	'TSModuleDeclaration',
	'TSImportEqualsDeclaration',
]);

/**
 * The names a statement of a `declare global` block adds to the global scope,
 * as TypeScript's binder reads it: a declaration's name, the names a `var`
 * declares (a destructuring one too, which upstream's fix leaves out), and an
 * `import … =` alias of a name only when exported. In a block with an export list or
 * `export =` (`exported_only`), only exported declarations add theirs. A nested
 * `global {}` and `export as namespace` add none, and neither does an export
 * list, which TypeScript doesn't allow in the block (TS2666): its names could
 * otherwise settle an export of a name nothing declares.
 * @param {AST.Node} statement
 * @param {boolean} exported_only
 * @returns {Array<AST.Node | null | undefined>}
 */
function global_augmentation_names(statement, exported_only) {
	/** @type {AST.Node | null | undefined} */
	let declaration = statement;
	let exported = /** @type {{ isExport?: boolean }} */ (statement).isExport === true;
	if (statement.type === 'ExportNamedDeclaration') {
		declaration = statement.declaration;
		exported = true;
	}
	if (!declaration || (exported_only && !exported)) return [];
	if (declaration.type === 'VariableDeclaration') {
		return declaration.declarations.flatMap((declarator) => extract_identifiers(declarator.id));
	}
	const named = /** @type {{ type: string, id?: AST.Node | null, kind?: string }} */ (declaration);
	if (!GLOBAL_DECLARATION_TYPES.has(named.type) || named.kind === 'global') return [];
	// TypeScript doesn't allow an import of a module there (TS2667)
	if (
		named.type === 'TSImportEqualsDeclaration' &&
		(!exported ||
			/** @type {{ moduleReference?: AST.Node }} */ (declaration).moduleReference?.type ===
				'TSExternalModuleReference')
	) {
		return [];
	}
	return [named.id];
}

/**
 * Whether `statement` is an export declaration or an export assignment to
 * TypeScript (`hasExportDeclarations`): `export { … }`, `export * from`,
 * `export =`, or a default export of an expression. An ambient namespace or
 * module without one exports each of its declarations.
 * @param {AST.Node} statement
 */
function is_export_declaration(statement) {
	switch (statement.type) {
		case 'ExportNamedDeclaration':
			return !statement.declaration;
		case 'ExportAllDeclaration':
		case 'TSExportAssignment':
			return true;
		case 'ExportDefaultDeclaration': {
			const declaration = /** @type {AST.Node} */ (statement.declaration);
			return !(
				is_function_declaration(declaration) ||
				declaration.type === 'ClassDeclaration' ||
				declaration.type === 'TSInterfaceDeclaration'
			);
		}
		default:
			return false;
	}
}

// TypeScript's `ModuleInstanceState` (see `module_instance_state`).
const MODULE_NON_INSTANTIATED = 0;
const MODULE_INSTANTIATED = 1;
const MODULE_CONST_ENUM_ONLY = 2;

/**
 * TypeScript's `getModuleInstanceState` for `module`, a namespace: whether it
 * declares a value (`MODULE_INSTANTIATED`), only const enums
 * (`MODULE_CONST_ENUM_ONLY`), or only types (`MODULE_NON_INSTANTIATED`), which
 * decides whether its binder declares its name as a value. `visited` holds the
 * nodes being or already checked, as TypeScript's cache does, where one being
 * checked counts as not instantiated.
 * @param {AST.Node} module
 * @param {AST.Node[][]} bodies The statement lists around it, innermost first
 * @param {Map<AST.Node, number | undefined>} visited
 * @returns {number}
 */
function module_instance_state(module, bodies, visited) {
	if (visited.has(module)) return visited.get(module) ?? MODULE_NON_INSTANTIATED;
	visited.set(module, undefined);
	const body = /** @type {AST.TSModuleDeclaration} */ (module).body;
	let state = MODULE_INSTANTIATED;
	if (body?.type === 'TSModuleDeclaration') {
		state = module_instance_state(body, bodies, visited);
	} else if (body?.type === 'TSModuleBlock') {
		state = MODULE_NON_INSTANTIATED;
		const inner = [body.body, ...bodies];
		for (const statement of body.body) {
			const child = statement_instance_state(statement, inner, visited);
			if (child === MODULE_INSTANTIATED) {
				state = MODULE_INSTANTIATED;
				break;
			}
			if (child === MODULE_CONST_ENUM_ONLY) state = MODULE_CONST_ENUM_ONLY;
		}
	}
	visited.set(module, state);
	return state;
}

/**
 * The instance state of `statement` in a namespace's body, as
 * `getModuleInstanceStateWorker` gives it: a type, an import that isn't
 * exported, or a namespace of types declares no value, a const enum only a
 * const enum, and anything else a value. `export { … }` declares what the names
 * it exports declare (`getModuleInstanceStateForAliasTarget`).
 * @param {AST.Node} statement
 * @param {AST.Node[][]} bodies The statement lists around it, innermost first
 * @param {Map<AST.Node, number | undefined>} visited
 * @returns {number}
 */
function statement_instance_state(statement, bodies, visited) {
	switch (statement.type) {
		case 'TSInterfaceDeclaration':
		case 'TSTypeAliasDeclaration':
		case 'ImportDeclaration':
			return MODULE_NON_INSTANTIATED;
		case 'TSEnumDeclaration':
			return statement.const ? MODULE_CONST_ENUM_ONLY : MODULE_INSTANTIATED;
		case 'TSImportEqualsDeclaration':
			return statement.isExport ? MODULE_INSTANTIATED : MODULE_NON_INSTANTIATED;
		case 'TSModuleDeclaration':
			return module_instance_state(statement, bodies, visited);
		case 'ExportDefaultDeclaration':
			return /** @type {AST.Node} */ (statement.declaration).type === 'TSInterfaceDeclaration'
				? MODULE_NON_INSTANTIATED
				: MODULE_INSTANTIATED;
		case 'ExportNamedDeclaration': {
			// `export` is a modifier of the declaration in TypeScript's tree.
			if (statement.declaration) {
				return statement_instance_state(statement.declaration, bodies, visited);
			}
			if (statement.source) return MODULE_INSTANTIATED;
			let state = MODULE_NON_INSTANTIATED;
			for (const specifier of statement.specifiers) {
				const local = /** @type {AST.Identifier | AST.Literal} */ (specifier.local);
				const target =
					local.type === 'Identifier'
						? alias_target_instance_state(local.name, bodies, visited)
						: MODULE_INSTANTIATED;
				if (target > state) state = target;
				if (state === MODULE_INSTANTIATED) return state;
			}
			return state;
		}
		default:
			return MODULE_INSTANTIATED;
	}
}

/**
 * The instance state of what `name`, exported from a namespace's body, names:
 * the declarations of the name in the nearest of `bodies` that has one, where
 * an import alias counts as a value, or a value when none does.
 * @param {string} name
 * @param {AST.Node[][]} bodies
 * @param {Map<AST.Node, number | undefined>} visited
 * @returns {number}
 */
function alias_target_instance_state(name, bodies, visited) {
	for (const [index, body] of bodies.entries()) {
		/** @type {number | undefined} */
		let found;
		for (const statement of body) {
			if (!statement_declares_name(statement, name)) continue;
			const state = statement_instance_state(statement, bodies.slice(index), visited);
			if (found === undefined || state > found) found = state;
			if (found === MODULE_INSTANTIATED) return found;
			if (statement.type === 'TSImportEqualsDeclaration') found = MODULE_INSTANTIATED;
		}
		if (found !== undefined) return found;
	}
	return MODULE_INSTANTIATED;
}

/**
 * Whether `statement` declares `name` (TypeScript's `nodeHasName`): a named
 * declaration, or a variable declaration with a declarator of that name.
 * @param {AST.Node} statement
 * @param {string} name
 */
function statement_declares_name(statement, name) {
	const declaration =
		statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
			? /** @type {AST.Node | null | undefined} */ (statement.declaration)
			: statement;
	if (!declaration) return false;
	if (declaration.type === 'VariableDeclaration') {
		return declaration.declarations.some(
			(declarator) => declarator.id.type === 'Identifier' && declarator.id.name === name,
		);
	}
	const id = /** @type {{ id?: AST.Node | null }} */ (declaration).id;
	return id?.type === 'Identifier' && id.name === name;
}

/**
 * What TypeScript's binder declares in a namespace's exports for `declaration`,
 * when the namespace exports it: the names, their flags, and the flags of the
 * declarations they can't share a symbol with. `null` for a statement that
 * declares no name there, and for a namespace, which can share its name or not
 * as what it declares decides.
 * @param {AST.Node} declaration
 * @returns {{ names: AST.Identifier[], includes: number, excludes: number } | null}
 */
function exported_declaration_symbols(declaration) {
	/**
	 * @param {AST.Identifier | null | undefined} id
	 * @param {number} includes
	 * @param {number} excludes
	 */
	const named = (id, includes, excludes) => (id ? { names: [id], includes, excludes } : null);
	switch (declaration.type) {
		case 'VariableDeclaration': {
			const names = declaration.declarations.flatMap((declarator) =>
				extract_identifiers(declarator.id),
			);
			return declaration.kind === 'var'
				? {
						names,
						includes: SYMBOL_FUNCTION_SCOPED_VARIABLE,
						excludes: SYMBOL_VALUE & ~SYMBOL_FUNCTION_SCOPED_VARIABLE,
					}
				: { names, includes: SYMBOL_BLOCK_SCOPED_VARIABLE, excludes: SYMBOL_VALUE };
		}
		case 'FunctionDeclaration':
		case 'TSDeclareFunction':
			return named(
				declaration.id,
				SYMBOL_FUNCTION,
				SYMBOL_VALUE & ~(SYMBOL_FUNCTION | SYMBOL_VALUE_MODULE | SYMBOL_CLASS),
			);
		case 'ClassDeclaration':
			return named(
				declaration.id,
				SYMBOL_CLASS,
				(SYMBOL_VALUE | SYMBOL_TYPE) & ~(SYMBOL_VALUE_MODULE | SYMBOL_INTERFACE | SYMBOL_FUNCTION),
			);
		case 'TSInterfaceDeclaration':
			return named(
				declaration.id,
				SYMBOL_INTERFACE,
				SYMBOL_TYPE & ~(SYMBOL_INTERFACE | SYMBOL_CLASS),
			);
		case 'TSTypeAliasDeclaration':
			return named(declaration.id, SYMBOL_TYPE_ALIAS, SYMBOL_TYPE);
		case 'TSEnumDeclaration':
			return declaration.const
				? named(
						declaration.id,
						SYMBOL_CONST_ENUM,
						(SYMBOL_VALUE | SYMBOL_TYPE) & ~SYMBOL_CONST_ENUM,
					)
				: named(
						declaration.id,
						SYMBOL_REGULAR_ENUM,
						(SYMBOL_VALUE | SYMBOL_TYPE) & ~(SYMBOL_REGULAR_ENUM | SYMBOL_VALUE_MODULE),
					);
		case 'TSImportEqualsDeclaration':
			return named(declaration.id, SYMBOL_ALIAS, SYMBOL_ALIAS);
		default:
			return null;
	}
}

/**
 * Whether TypeScript's binder takes the expression of a default export or
 * `export =` for an alias of what it names (`exportAssignmentIsAlias`): a name,
 * a property of one (`a.b`, `a?.b`), or a class. TypeScript reads parentheses
 * as a node of their own, so a parenthesized name isn't one.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_alias_expression(node) {
	return (
		(node.type === 'ClassExpression' && !node.metadata?.parenthesized) ||
		is_entity_name_expression(node)
	);
}

/**
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_entity_name_expression(node) {
	if (node.metadata?.parenthesized) return false;
	if (node.type === 'Identifier') return true;
	if (node.type === 'ChainExpression') return is_entity_name_expression(node.expression);
	return (
		node.type === 'MemberExpression' &&
		!node.computed &&
		node.property.type === 'Identifier' &&
		is_entity_name_expression(node.object)
	);
}

/** @type {WeakMap<Record<string, boolean>, Map<string, number>>} */
const argument_clash_first_positions = new WeakMap();
/** @type {WeakMap<Record<string, boolean>, Set<string>>} */
const argument_clash_reported_names = new WeakMap();

/**
 * @param {Record<string, boolean>} check_clashes
 * @returns {Map<string, number>}
 */
function get_argument_clash_first_positions(check_clashes) {
	let first_positions = argument_clash_first_positions.get(check_clashes);
	if (!first_positions) {
		first_positions = new Map();
		argument_clash_first_positions.set(check_clashes, first_positions);
	}
	return first_positions;
}

/**
 * @param {Record<string, boolean>} check_clashes
 * @returns {Set<string>}
 */
function get_argument_clash_reported_names(check_clashes) {
	let reported_names = argument_clash_reported_names.get(check_clashes);
	if (!reported_names) {
		reported_names = new Set();
		argument_clash_reported_names.set(check_clashes, reported_names);
	}
	return reported_names;
}

/**
 * A `<` opens a tag only when the character after it can begin one: `/` for a
 * closing tag, `>` for a fragment, `{` for a dynamic tag, or an element or
 * component name start, as TypeScript reads one: also a letter outside ASCII
 * (`<é />`), or a Unicode escape for one (`<\u0049nner />`), whose name
 * then gets TS17021 (see `#reportJSXNameEscape`). Any other character, or end
 * of input, leaves the `<` as literal text.
 * @param {string} input
 * @param {number} index Index of the `<`.
 */
function can_start_tag_after_lt(input, index) {
	const next = index + 1 < input.length ? input.charCodeAt(index + 1) : -1;
	return (
		next === CharCode.slash ||
		next === CharCode.greaterThan ||
		next === CharCode.openBrace ||
		next === CharCode.at ||
		next === CharCode.dollar ||
		next === CharCode.underscore ||
		(next >= CharCode.uppercaseA && next <= CharCode.uppercaseZ) ||
		(next >= CharCode.lowercaseA && next <= CharCode.lowercaseZ) ||
		(next > 0x7f &&
			is_identifier_start(/** @type {number} */ (input.codePointAt(index + 1)), true)) ||
		(next === CharCode.backslash &&
			is_identifier_start(escaped_code_point_at(input, index + 1), true))
	);
}

/**
 * The code point that the well-formed Unicode escape at `index` spells
 * (`\uXXXX` or `\u{X}`), or -1.
 * @param {string} input
 * @param {number} index
 */
function escaped_code_point_at(input, index) {
	regex_name_escape_at.lastIndex = index;
	const match = regex_name_escape_at.exec(input);
	if (!match) return -1;
	const code = Number.parseInt(match[1] ?? match[2], 16);
	return code <= 0x10ffff ? code : -1;
}

/** The start of an end tag for a script, in any letter case. */
const regex_script_end_tag_start = /<\/script/giu;

/** A style's end tag: `</style`, optional whitespace, then `>`. */
const regex_style_end_tag = /<\/style[\t\n\f\r ]*>/u;

/**
 * HTML's whitespace: tab, line feed, form feed, carriage return, and space.
 * @param {number} code
 */
function is_html_whitespace(code) {
	return (
		code === CharCode.tab ||
		code === CharCode.lineFeed ||
		code === 0x0c ||
		code === CharCode.carriageReturn ||
		code === CharCode.space
	);
}

/**
 * @param {string} input
 * @param {number} i
 */
function skip_whitespace_from(input, i) {
	while (i < input.length) {
		const ch = input.charCodeAt(i);
		if (ch !== CharCode.space && ch !== CharCode.tab && !acorn.isNewLine(ch)) break;
		i++;
	}
	return i;
}

/**
 * The index of the first `}` in a `<style>` or `<script>` body that closes no
 * `{` in it, or -1. Braces in strings and comments, and in a script's template
 * literals (but not their `${…}`) and line comments, don't count; a regular
 * expression's do.
 * @param {string} text
 * @param {boolean} script
 * @returns {number}
 */
function unmatched_closing_brace(text, script) {
	// The brace depth outside each template literal `${…}` that is open
	/** @type {number[]} */
	const substitutions = [];
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		const ch = text[i];
		let template_part = -1;
		if (ch === '"' || ch === "'") {
			i = string_end(text, i);
		} else if (script && ch === '`') {
			template_part = i + 1;
		} else if (text.startsWith('/*', i)) {
			const end = text.indexOf('*/', i + 2);
			if (end === -1) return -1;
			i = end + 1;
		} else if (script && text.startsWith('//', i)) {
			while (i < text.length && text[i] !== '\n' && text[i] !== '\r') i++;
		} else if (ch === '{') {
			depth++;
		} else if (ch === '}') {
			if (depth > 0) {
				depth--;
			} else if (substitutions.length > 0) {
				depth = /** @type {number} */ (substitutions.pop());
				template_part = i + 1;
			} else {
				return i;
			}
		}
		if (template_part !== -1) {
			// To the end of the literal, or into its next `${…}`
			i = template_part;
			while (i < text.length && text[i] !== '`' && !text.startsWith('${', i)) {
				i += text[i] === '\\' ? 2 : 1;
			}
			if (text.startsWith('${', i)) {
				substitutions.push(depth);
				depth = 0;
				i++;
			}
		}
	}
	return -1;
}

/**
 * The index of the quote that ends the string starting at `start`, past
 * escaped characters and escaped line breaks, or of the line break that ends
 * it unclosed.
 * @param {string} text
 * @param {number} start
 */
function string_end(text, start) {
	let i = start + 1;
	for (; i < text.length && text[i] !== text[start]; i++) {
		if (text[i] === '\\') {
			i++;
			if (text[i] === '\r' && text[i + 1] === '\n') i++;
		} else if (text[i] === '\n' || text[i] === '\r') {
			break;
		}
	}
	return i;
}

/**
 * Skip whitespace and comments starting at `i`. Returns -1 when a block
 * comment is left open at the end of the input.
 * @param {string} input
 * @param {number} i
 */
function skip_space_and_comments_from(input, i) {
	while (i < input.length) {
		const ch = input.charCodeAt(i);
		if (ch === CharCode.space || ch === CharCode.tab || acorn.isNewLine(ch)) {
			i++;
			continue;
		}
		if (ch !== CharCode.slash) break;
		const next = input.charCodeAt(i + 1);
		if (next === CharCode.slash) {
			i += 2;
			while (i < input.length) {
				const c = input.charCodeAt(i);
				if (acorn.isNewLine(c)) break;
				i++;
			}
		} else if (next === CharCode.asterisk) {
			const end = input.indexOf('*/', i + 2);
			if (end === -1) return -1;
			i = end + 2;
		} else break;
	}
	return i;
}

/**
 * Scan an identifier starting at `i`. Returns the index after it, or -1 when
 * no identifier starts there.
 * @param {string} input
 * @param {number} i
 */
function scan_identifier_from(input, i) {
	regex_identifier.lastIndex = i;
	const match = regex_identifier.exec(input);
	return match === null ? -1 : i + match[0].length;
}

/**
 * `scan_identifier_from`, for an identifier that may be written with Unicode
 * escapes (`\u0054`), as TypeScript's scanner reads one.
 * @param {string} input
 * @param {number} i
 */
function scan_escaped_identifier_from(input, i) {
	regex_escaped_identifier.lastIndex = i;
	const match = regex_escaped_identifier.exec(input);
	return match === null ? -1 : i + match[0].length;
}

/**
 * Whether the `<` at `pos` starts a generic arrow function rather than a JSX
 * tag, by TypeScript's rule for `.tsx` files (`isParenthesizedArrowFunctionExpression`).
 * It reads four tokens and never the parameters: `<[const] T` followed by `,`
 * or `=`, or by `extends` and anything but `=`, `>`, or `/`. Everything else,
 * `<T>(x) => x` included, is a tag. A name may be written with escapes
 * (`<\u0054,>`), as TypeScript's scanner reads it.
 * @param {string} input
 * @param {number} pos
 */
function looks_like_generic_arrow(input, pos) {
	let i = skip_space_and_comments_from(input, pos + 1);
	let name_end = i === -1 ? -1 : scan_escaped_identifier_from(input, i);
	if (name_end === -1) return false;
	const name = input.slice(i, name_end);
	if (TYPE_PARAMETER_MODIFIERS.has(name)) {
		// A `const` modifier precedes the parameter name.
		i = skip_space_and_comments_from(input, name_end);
		name_end = i === -1 ? -1 : scan_escaped_identifier_from(input, i);
		if (name_end === -1) return false;
	} else if (RESERVED_WORDS.has(name)) {
		return false;
	}

	i = skip_space_and_comments_from(input, name_end);
	if (i === -1) return false;
	if (input.charCodeAt(i) === CharCode.comma) return true;
	if (input.startsWith('extends', i) && scan_identifier_from(input, i) === i + 7) {
		i = skip_space_and_comments_from(input, i + 7);
		const next = i === -1 ? -1 : input.charCodeAt(i);
		if (next === CharCode.equals) return !is_lone_equals(input, i);
		if (next === CharCode.slash) return input.charCodeAt(i + 1) === CharCode.equals;
		return next !== CharCode.greaterThan;
	}
	return is_lone_equals(input, i);
}

/**
 * Whether a `=` token starts at `i`, rather than `==`, `===`, or `=>`.
 * @param {string} input
 * @param {number} i
 */
function is_lone_equals(input, i) {
	if (input.charCodeAt(i) !== CharCode.equals) return false;
	const next = input.charCodeAt(i + 1);
	return next !== CharCode.equals && next !== CharCode.greaterThan;
}

// The words after an operand that a `(` or `<` can follow. After a function
// modifier, they make it a name: `impure as (A)`, `impure extends (B) ? C : D`.
const OPERAND_FOLLOWING_WORDS = new Set([
	'as',
	'extends',
	'in',
	'instanceof',
	'is',
	'of',
	'satisfies',
]);

// The function modifiers, in the order they are written.
/** @type {readonly FunctionModifier[]} */
const FUNCTION_MODIFIERS = ['impure', 'suspends', 'owned'];

/**
 * The function modifier, `impure`, `suspends`, or `owned`, that is the word
 * at `i`, or null, as for a longer word (`impurely`, `impure\u0078`).
 * @param {string} input
 * @param {number} i
 * @returns {FunctionModifier | null}
 */
function function_modifier_at(input, i) {
	const modifier = FUNCTION_MODIFIERS.find((name) => input.startsWith(name, i));
	if (modifier === undefined) return null;
	const after = /** @type {number} */ (input.codePointAt(i + modifier.length));
	return is_identifier_char(after, true) || after === CharCode.backslash ? null : modifier;
}

/**
 * Whether the `renders` that ends at `end` is a render type's operator: a
 * type follows it on its line, a name or a `(`. Anything else makes it a type
 * name, as in `renders[]`, `renders<T>`, `renders | null`, or
 * `renders extends X ? A : B`.
 * @param {string} input
 * @param {number} end
 */
function is_renders_operator(input, end) {
	const next = skip_inline_space_and_comments_from(input, end);
	if (next === -1) return false;
	const code = /** @type {number} */ (input.codePointAt(next));
	if (code === CharCode.openParen) return true;
	if (next === end || !is_identifier_start(code, true)) return false;
	const word_end = scan_identifier_from(input, next);
	return word_end !== -1 && !OPERAND_FOLLOWING_WORDS.has(input.slice(next, word_end));
}

/**
 * The error for the `modifier` written after `word` (`async`, `get`, or
 * `set`), which come after it: an `owned` function can't be `async` at all.
 * @param {FunctionModifier} modifier
 * @param {string} word
 */
function modifier_after_word_error(modifier, word) {
	return modifier === 'owned' && word === 'async'
		? TSRX_ERRORS.FUNCTION_MODIFIER_CONFLICT(modifier, word)
		: TSRX_ERRORS.FUNCTION_MODIFIER_ORDER(modifier, word);
}

/**
 * `skip_space_and_comments_from`, within a line: -1 when a line break, in a
 * comment or not, comes before the next token.
 * @param {string} input
 * @param {number} i
 */
function skip_inline_space_and_comments_from(input, i) {
	const end = skip_space_and_comments_from(input, i);
	return end === -1 || regex_line_break.test(input.slice(i, end)) ? -1 : end;
}

/**
 * The index after the string, template literal, or comment that starts at
 * `i`; `i` when none does, and -1 when it isn't closed.
 * @param {string} input
 * @param {number} i
 */
function skip_literal_or_comment(input, i) {
	const ch = input.charCodeAt(i);
	if (ch === CharCode.doubleQuote || ch === CharCode.singleQuote) {
		const end = string_end(input, i);
		return input.charCodeAt(end) === ch ? end + 1 : -1;
	}
	if (ch === CharCode.backtick) {
		for (let j = i + 1; j < input.length; j++) {
			const c = input.charCodeAt(j);
			if (c === CharCode.backslash) {
				j++;
			} else if (c === CharCode.backtick) {
				return j + 1;
			} else if (c === CharCode.dollar && input.charCodeAt(j + 1) === CharCode.openBrace) {
				j = skip_balanced(input, j + 1);
				if (j === -1) return -1;
				j--;
			}
		}
		return -1;
	}
	return ch === CharCode.slash ? skip_space_and_comments_from(input, i) : i;
}

/**
 * The index after the `)`, `]`, or `}` that closes the bracket at `i`, or -1.
 * It counts brackets of any kind, past strings, template literals, and
 * comments, but not regular expressions.
 * @param {string} input
 * @param {number} i
 */
function skip_balanced(input, i) {
	let depth = 0;
	while (i < input.length) {
		const skipped = skip_literal_or_comment(input, i);
		if (skipped === -1) return -1;
		if (skipped !== i) {
			i = skipped;
			continue;
		}
		const ch = input.charCodeAt(i);
		if (ch === CharCode.openParen || ch === CharCode.openBracket || ch === CharCode.openBrace) {
			depth++;
		} else if (
			ch === CharCode.closeParen ||
			ch === CharCode.closeBracket ||
			ch === CharCode.closeBrace
		) {
			if (--depth === 0) return i + 1;
		}
		i++;
	}
	return -1;
}

/**
 * The index after the type parameters whose `<` is at `i`, or -1.
 * @param {string} input
 * @param {number} i
 */
function skip_type_parameters(input, i) {
	let depth = 0;
	while (i < input.length) {
		const skipped = skip_literal_or_comment(input, i);
		if (skipped === -1) return -1;
		if (skipped !== i) {
			i = skipped;
			continue;
		}
		const ch = input.charCodeAt(i);
		if (ch === CharCode.openParen || ch === CharCode.openBracket || ch === CharCode.openBrace) {
			i = skip_balanced(input, i);
			if (i === -1) return -1;
			continue;
		}
		if (ch === CharCode.lessThan) {
			depth++;
		} else if (ch === CharCode.greaterThan) {
			if (--depth === 0) return i + 1;
		} else if (ch === CharCode.equals && input.charCodeAt(i + 1) === CharCode.greaterThan) {
			// A function type's `=>`, in a constraint or a default
			i++;
		} else if (
			ch === CharCode.semicolon ||
			ch === CharCode.closeParen ||
			ch === CharCode.closeBracket ||
			ch === CharCode.closeBrace
		) {
			return -1;
		}
		i++;
	}
	return -1;
}

/**
 * Whether the `(` at `i` starts an arrow function's parameters: `=>` follows
 * them. Not before a return type (`impure (x): T => x`), which the parser
 * reads (see `#parseModifiedArrow`): the `=>` after `(…):` can be another
 * function's, of a method's return type (`impure(): () => T`) or the other
 * operand of a conditional (`c ? !impure(x) : y => y`).
 * @param {string} input
 * @param {number} i
 */
function is_arrow_head(input, i) {
	const close = skip_balanced(input, i);
	const next = close === -1 ? -1 : skip_space_and_comments_from(input, close);
	return next !== -1 && input.startsWith('=>', next);
}

/**
 * Where the function that the function modifier at `start` modifies
 * starts, or -1 when the word is a name there. It is a modifier when what
 * follows it on its line starts a function: `function`; `async` and a name,
 * `(`, or `<`; another modifier; an arrow function's parameters, with any type
 * parameters, and `=>`; a parameter name and `=>`; or a
 * method's name, after any `get` or `set`, and its `(` or `<`. Like
 * `looks_like_generic_arrow`, it reads the text, not tokens. A word that has
 * no function after it, as in `impure foo(x)`, is reported when the module is
 * read (see `#checkFunctionModifiers`).
 * @param {string} input
 * @param {number} start
 * @param {FunctionModifier} modifier The modifier there
 * @returns {number}
 */
function function_modifier_target(input, start, modifier) {
	const target = skip_inline_space_and_comments_from(input, start + modifier.length);
	if (target === -1) return -1;
	const ch = input.charCodeAt(target);
	if (ch === CharCode.openParen) {
		return is_arrow_head(input, target) ? target : -1;
	}
	if (ch === CharCode.lessThan) {
		const parameters_end = skip_type_parameters(input, target);
		const paren = parameters_end === -1 ? -1 : skip_space_and_comments_from(input, parameters_end);
		return paren !== -1 &&
			input.charCodeAt(paren) === CharCode.openParen &&
			is_arrow_head(input, paren)
			? target
			: -1;
	}
	// A private method's name
	const name = ch === CharCode.numberSign ? target + 1 : target;
	const word_end = scan_identifier_from(input, name);
	if (word_end === -1) return -1;
	const word = input.slice(target, word_end);
	if (word === 'function') return target;
	const modifier_word = function_modifier_at(input, target);
	if (modifier_word !== null) {
		return function_modifier_target(input, target, modifier_word) === -1 ? -1 : target;
	}
	const next = (
		word === 'async' ? skip_inline_space_and_comments_from : skip_space_and_comments_from
	)(input, word_end);
	if (next === -1) return -1;
	const code = /** @type {number} */ (input.codePointAt(next));
	if (
		(word === 'async' || word === 'get' || word === 'set') &&
		(code === CharCode.numberSign || is_identifier_start(code, true))
	) {
		return target;
	}
	if (OPERAND_FOLLOWING_WORDS.has(word)) return -1;
	return code === CharCode.openParen ||
		code === CharCode.lessThan ||
		(code === CharCode.questionMark && input.charCodeAt(next + 1) === CharCode.openParen) ||
		(code === CharCode.equals && input.charCodeAt(next + 1) === CharCode.greaterThan)
		? target
		: -1;
}

/**
 * The type parameter that the opening tag `open` reads as in a `.ts` file,
 * where `<T>(x) => x` is a generic arrow function: `T` for `<T>` and `const T`
 * for `<const T>`, when a `(` follows. Null for any other tag, and for an HTML
 * element's lowercase name (`<div>(hello)`).
 * @param {string} input
 * @param {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} open
 * @param {string} tag_name
 * @returns {string | null}
 */
function lone_type_parameter(input, open, tag_name) {
	if (open.selfClosing || scan_identifier_from(tag_name, 0) !== tag_name.length) return null;
	let parameter = tag_name;
	if (TYPE_PARAMETER_MODIFIERS.has(tag_name) && open.attributes.length === 1) {
		const [attribute] = open.attributes;
		if (
			attribute.type !== 'JSXAttribute' ||
			attribute.value ||
			attribute.name.type !== 'JSXIdentifier'
		) {
			return null;
		}
		parameter += ` ${attribute.name.name}`;
	} else {
		const first = tag_name.charCodeAt(0);
		if (
			open.attributes.length > 0 ||
			(first >= CharCode.lowercaseA && first <= CharCode.lowercaseZ)
		) {
			return null;
		}
	}
	const next = skip_space_and_comments_from(input, open.end);
	return next !== -1 && input.charCodeAt(next) === CharCode.openParen ? parameter : null;
}

/**
 * Whether a closing tag for `name` (`</name`) comes anywhere after `index`.
 * @param {string} input
 * @param {string} name
 * @param {number} index
 */
function has_closing_tag(input, name, index) {
	const closing = `</${name}`;
	for (let at = input.indexOf(closing, index); at !== -1; at = input.indexOf(closing, at + 1)) {
		if (scan_identifier_from(input, at + 2) === at + closing.length) return true;
	}
	return false;
}

/**
 * Acorn parser plugin for TSRX syntax extensions.
 * Adds support for: native TSRX templates, submodule imports, TSRX directives,
 * and enhanced JSX handling.
 *
 * @param {import('../types/index').TSRXPluginConfig} [config] - Plugin configuration
 * @returns {(Parser: Parse.ParserConstructor) => Parse.ParserConstructor} Parser extension function
 */
export function TSRXPlugin(config) {
	return (/** @type {Parse.ParserConstructor} */ Parser) => {
		const original = acorn.Parser.prototype;
		const tt = Parser.tokTypes || acorn.tokTypes;
		const tc = Parser.tokContexts || acorn.tokContexts;
		// Some parser constructors (e.g. via TS plugins) expose `tokContexts` without `b_stat`.
		// If we push an undefined context, Acorn's tokenizer will later crash reading `.override`.
		const b_stat = tc.b_stat || acorn.tokContexts.b_stat;
		const b_expr = tc.b_expr || acorn.tokContexts.b_expr;
		const q_tmpl = tc.q_tmpl || acorn.tokContexts.q_tmpl;
		const b_tmpl = tc.b_tmpl || acorn.tokContexts.b_tmpl;
		const tstt = Parser.acornTypeScript.tokTypes;
		const tstc = Parser.acornTypeScript.tokContexts;

		class TSRXParser extends Parser {
			/** @type {AST.Node[]} */
			#path = [];
			#collect = false;
			#loose = false;
			// Whether a collecting parse records a token that starts no statement
			// and reads on (see `#checkStatementStart`), which neither a strict one
			// nor its lookaheads (see `#asCollecting`) do.
			#recoversStatementStart = false;
			// Where the caller collects the line comments the tokenizer recorded that
			// template text reads as text, to drop them after the parse (see
			// `#readSkippedTemplateText`).
			/** @type {Array<[number, number]> | undefined} */
			#textComments;
			// Where the caller collects the template text read again as code, whose
			// comments it keeps as the code reads them (see
			// `#rereadTrailingCodeOfUnclosedElement`).
			/** @type {Array<[number, number]> | undefined} */
			#textReadAsCode;
			// Set while `parseVarStatement` or `parseVar` lets `const` declarators omit
			// the initializer (see `#parseConstWithoutInitializer`).
			#readingConstWithoutInitializer = false;
			// Where the `using` or `await using` declaration with `declare` before it
			// that is being read starts, or -1 (see `#parseConstWithoutInitializer`).
			#declaredUsingStart = -1;
			/** @type {import('../types/index').CompileError[] | undefined} */
			#errors = undefined;
			/** @type {string | null} */
			#filename = null;
			// Whether the file has JSX, as TypeScript reads every file but a `.ts`,
			// `.mts`, or `.cts` file. Without JSX, a `<` where an expression starts
			// is a generic arrow function's or a type assertion's.
			#jsxFile = true;
			// Whether `impure`, `suspends`, and `owned` can modify a function, and
			// `renders` starts a render type, as in a `.tsrx` file (see `readWord`
			// and `tsParseTypeOperatorOrHigher`).
			#functionModifiers = true;
			// The function modifiers that `readWord` has read and no function has
			// taken, by where what follows them starts (see `#noteFunctionModifier`).
			// Changed through acorn-typescript's undo log, so an abandoned parse
			// forgets what it read.
			/** @type {Record<number, FunctionModifiers | undefined>} */
			#pendingFunctionModifiers = {};
			// The function modifiers that functions have taken, for
			// `#checkFunctionModifiers`, and where the function after each starts,
			// for the nodes around it that start there too (see
			// `#takeFunctionModifiers`).
			/** @type {TakenFunctionModifiers[]} */
			#takenFunctionModifiers = [];
			/** @type {Record<number, { modifiers: FunctionModifiers, end: number } | undefined>} */
			#movedFunctionStarts = {};
			// Whether `readWord` has read a function modifier, so that `finishNode`
			// looks for one.
			#functionModifierRead = false;
			// Where a `<` must not start a type assertion, while
			// `#parseArrowOrTypeAssertion` reads it as a generic arrow function's.
			#arrowFirstAt = -1;
			/** @type {WeakMap<object, { names: Set<string>, lengths: number[] }>} */
			#localExportNamesByScope = new WeakMap();
			/** @type {ModuleBodyExports[]} */
			#moduleBodyExports = [];
			// Whether an export or a namespace or module body, and the whole module,
			// have been read, and what a collecting parse of the input records (see
			// `parseTopLevel`).
			#exportRead = false;
			#moduleBodyRead = false;
			#moduleRead = false;
			/** @type {{ errors: CompileError[], threw: boolean } | null} */
			#inputCollected = null;
			#functionBodyDepth = 0;
			#allowExpressionContainerTrailingSemicolon = false;
			#jsxAttributeValueExpressionDepth = 0;
			#jsxExpressionContainerDepth = 0;
			// Context-stack length at the start of each open `{ … }` expression container.
			// A control-flow directive (`@if`/`@for`/…) parsed inside a container strips
			// JSX contexts so its header/body tokenize as JS; without a floor it would also
			// strip the enclosing element's and container's contexts (which nothing rebuilds),
			// underflowing the context stack when the surrounding markup closes. The directive
			// filter preserves everything below the innermost baseline. See
			// `#filterTemplateScriptContexts`.
			/** @type {number[]} */
			#expressionContainerContextBaselines = [];
			// `#path` and its length at the start of each open `{ … }` expression
			// container. Raw template text inside a container belongs only to an
			// element opened inside it (`{<div>   a</div>}`); at the container's own
			// expression level (`{cond ? (<Outer>…</Outer>) : null}` after the `)`)
			// the next characters are JS, and reading them as raw text would swallow
			// tokens like `: null`. See `#containerPathBaseline`.
			/** @type {Array<{ path: AST.Node[], length: number }>} */
			#expressionContainerPathBaselines = [];
			#consumeContainerBraceAfterScope = false;
			#scriptJSXElementDepth = 0;
			// The names of the script JSX elements being read, innermost last (see
			// `#readScriptJSXToken`).
			/** @type {string[]} */
			#scriptJSXOpenNames = [];
			#forceScriptJSXElementDepth = 0;
			#suppressTemplateRawTextToken = false;
			// Set while the `?` of an optional class member (`m?<T>()`) is consumed:
			// `?` allows an expression next, so the tokenizer would otherwise read the
			// `<` of the type parameters as a JSX tag.
			#afterOptionalMemberName = false;
			// Set while a `<` known to start a tag, a template's render node or
			// child, is re-read (see `#rereadAsTagStart`), so the generic-arrow rule
			// doesn't apply to it.
			#rereadingTagStart = false;
			// The node `tsParseModifiers` is reading modifiers for, so that
			// `tsParseModifier` can tell whether it has already read `static`.
			/** @type {{ static?: unknown } | null} */
			#modifiersNode = null;
			// The closing token of the binding list being read (see
			// `parseBindingListItem`).
			/** @type {Parse.TokenType | null} */
			#bindingListClose = null;
			// Where the binding list item being read starts, after its decorators (see
			// `#parseAssignableListItem`).
			#assignableListItemStart = -1;
			// From `parseFunctionParams`, `parseMethod` or
			// `tsParseBindingListForSignature` until the parameter list is read: where
			// its `(` is (once its type parameters are read, after their `<`), whether
			// a parameter property on it is TS2369 whatever follows the list, as on
			// any function or method but a constructor, and what reads it (see
			// `parseBindingList`).
			/** @type {{ start: number, typeParametersStart?: number, outside: boolean, kind: 'function' | 'method' | 'signature', abstract?: boolean } | null} */
			#ownParameterList = null;
			// While a method is read whose TS2369 comes once it's read, from the end
			// of its parameter list: its held errors, with its body's, and the errors
			// held around it (see `parseBindingList` and `parseMethod`).
			/** @type {{ held: CompileError[], outer: CompileError[] | null } | null} */
			#methodHeld = null;
			// While a function's or method's parameters are read: whether a parameter
			// property is TS2369 on them whatever follows the list, and the errors
			// held until the list is read (see `#parseAssignableListItem`).
			/** @type {{ outside: boolean, held: CompileError[], deferred: CompileError[] } | null} */
			#parameterList = null;
			// While checker errors are held, to be reported in the order TypeScript
			// reports them, where they're recorded, by a strict parse as by a
			// collecting one (see `#holdingErrors`). An object of its own, which
			// acorn-typescript's undo log restores when it abandons a parse (see
			// `#setHeld`).
			/** @type {{ held: CompileError[] | null }} */
			#hold = { held: null };
			// While `checkParams` checks a parameter list, the bindings of the names
			// it binds twice (see `checkLValSimple`).
			/** @type {Array<{ start: number, end: number }> | null} */
			#parameterClashes = null;
			// When collecting, the list being read that can be an arrow function's
			// parameters: a parenthesized expression or the arguments of `async (…)`
			// (see `#parseArrowParameterProperty`).
			/** @type {ArrowParameterList | null} */
			#arrowParameterList = null;
			// The innermost list of expressions being read (see
			// `#checkParameterSyntax`).
			/** @type {ExpressionList | null} */
			#expressionList = null;
			// The `?` of each optional rest parameter whose default
			// `#readRestParameterDefault` read, where `#reportRestParameterMistakes`
			// reports TS1047 for an arrow function's.
			/** @type {WeakMap<AST.Node, number>} */
			#restParameterQuestions = new WeakMap();
			// Where the last type parameter list ended (see `tsParseTypeParameters`).
			#typeParametersEnd = -1;
			// The innermost expression being read that can be a generic arrow
			// function (see `#parseGenericArrowFunction`).
			/** @type {GenericArrowFunction | null} */
			#genericArrowFunction = null;
			// Whether the binding list being read is the parameters of the generic
			// arrow function being read (see `parseBindingListItem`).
			#readingGenericArrowParameters = false;
			// While the arguments of `async (…)` are read: where the `(` is, and the
			// list of them (see `#parseAsyncArguments`).
			/** @type {ExpressionList & { start: number } | null} */
			#asyncArguments = null;
			// While `parseVarId` reads a declaration's names, or `parseClassId` a class
			// declaration's, the kind of declaration and the scope it declares them
			// in (see `declareName`).
			// `usingPattern` while it reads a `using` declaration's binding pattern.
			/** @type {{ kind: string, scope: Parse.Scope, usingPattern?: boolean } | null} */
			#declaration = null;
			// While `parseClassId` reads the name of a class after `export default`,
			// where the name starts (see `declareName`).
			#defaultClassNameStart = -1;
			// While `declareName` declares a name that TypeScript reports as a
			// redeclaration with another code than acorn's TS2300, the name and the
			// error, which `raiseRecoverable` reports in place of acorn's, and for
			// TS2451 the scope it's in (see `#redeclarationError`).
			/** @type {{ name: string, error: Diagnostic, table: Parse.Scope | null } | null} */
			#redeclaration = null;
			// While `parseExportDeclaration` reads the declaration after `export`,
			// where it starts (-1 otherwise).
			#exportedDeclarationStart = -1;
			// When collecting, where the leading decorators of the statement being read
			// start, while `parseDecorators` reads them (-1 otherwise), and the error
			// recorded for them when no class follows (see `parseDecorators`).
			#leadingDecoratorsStart = -1;
			/** @type {{ position: number, error: Diagnostic } | null} */
			#droppedDecoratorsError = null;
			// Set when `parseExportDefaultDeclaration` reads the decorators after
			// `export default`, which are the declaration's leading decorators.
			#readingDefaultExportDecorators = false;
			#templateScriptParsingDepth = 0;
			#controlFlowBlockAllowsNativeReturn = false;
			#parsingJSXSwitchCaseScriptStatementDepth = 0;
			// Set while the statement that is a `@for`'s body or the block of its
			// `@empty` clause is read: `parseBlock` reads that block as a directive
			// body.
			#templateControlFlowBlockDepth = 0;
			/** @type {AST.NodeWithLocation | null}	*/
			#lastClauseKeywordSpan = null;
			#templateControlFlowTryDepth = 0;
			// Where the statement being read starts: the depth of the tokenizer's
			// context stack, and how many `[` are open (see `#parseJSXControlFlowValue`).
			#statementContextDepth = 0;
			#statementOpenBrackets = 0;
			// How many `[` of array literals, array patterns and computed members are
			// open. Unlike `(`, `{` and `${`, a `[` pushes no tokenizer context.
			#openBrackets = 0;
			// While a directive in brackets is read, the depth of the context stack
			// that its bodies close at (see `#parseJSXControlFlowValue`), or -1.
			#bracketedDirectiveDepth = -1;
			/** @type {Parse.Parser['context']} */
			context = [b_stat];
			/** @type {AST.NativeTSRXTemplateNode | null} */
			#openingNativeTemplateNode = null;
			#closingNativeTemplateNode = false;
			// Tokenizer context depth before each element's opening `<` (see
			// `parseElement`), for its closing tag to restore.
			/** @type {WeakMap<AST.Node, number>} */
			#elementContextDepths = new WeakMap();
			// The context depth before the `<` of an element that is an attribute
			// value without braces, for `parseElement` to keep: the host's opening
			// tag contexts. -1 otherwise.
			#tagValueContextDepth = -1;
			// The end of the token before the `<` of an element that starts in an
			// expression, for `parseElement` to take (see
			// `#rereadTrailingCodeOfUnclosedElement`). -1 otherwise.
			#tokenEndBeforeTag = -1;
			// The elements that are attribute values without braces: each closes in
			// its host's opening tag, not in a template.
			/** @type {WeakSet<AST.Node>} */
			#tagValueElements = new WeakSet();
			// What enclosed each element when it started: `this.labels` and its length
			// (see `#insideSwitchStartedAfter`), and the setup-statement depths (see
			// `#elementStart`).
			/** @type {WeakMap<AST.Node, { labels: Parse.Parser['labels'], labelsLength: number, scriptDepth: number, switchCaseScriptDepth: number, scriptJSXDepth: number, header: number | false }>} */
			#elementStarts = new WeakMap();
			#readingJSXControlFlowDirectiveKeyword = false;
			// While a directive header (`@if (…)`, `@for (…)`, a `@case` test, …) is
			// read, a number that tells that header apart from any other: an element
			// opened in a header records it (see `#elementStart`), so the element's
			// own children are still read as template text. `false` otherwise.
			/** @type {number | false} */
			#readingJSXControlFlowHeader = false;
			#controlFlowHeaders = 0;
			// While a directive is read, `#readingJSXControlFlowHeader` where it
			// started: a header around it, in code there such as a function, or
			// `false`.
			/** @type {number | false} */
			#directiveOuterHeader = false;
			// While a directive is read, the tokenizer context stack as it was at its
			// `@`, before the directive dropped the template contexts from it (see
			// `#resumeTemplateChildren`). `null` otherwise.
			/** @type {Parse.Parser['context'] | null} */
			#directiveEnclosingContext = null;
			// Set while `@for` reads its statement, until `parseForStatement` takes it:
			// the loop whose head may end with `index` and `key` clauses.
			#readingForDirective = false;
			/** @type {WeakSet<AST.Node>} */
			#forDirectiveLoops = new WeakSet();
			// The `this.labels` entries of those loops, which is on top when the
			// loop's body is read (see `parseStatement`).
			/** @type {WeakSet<Parse.Parser['labels'][number]>} */
			#forDirectiveLabels = new WeakSet();
			// Where the last element of a `{ … }` list ended, so that `expect` can
			// tell a comma expected after it at the end of the input is the list's
			// missing `}`.
			#braceListElementEnd = -1;
			// Where the last decorator ended: a class member missing after one is not
			// a missing `}`.
			#decoratorEnd = -1;
			// Where the decorators that ended there start.
			#decoratorsStart = -1;
			// Whether acorn-typescript raised its error for modifiers before the class
			// `static` block being read (see `parseClassElement`).
			#staticBlockModifiers = false;
			// Set while the `return` in a class `static` block that TS18041 was
			// raised for is read (see `raise`).
			#readingStaticBlockReturn = false;
			// Whether decorators come before the class member being read.
			#memberDecorated = false;
			// Where the methods with an `async` before another modifier start, and
			// the first error of their modifiers (see `tsParseModifiers`).
			/** @type {Map<number, { start: number, error: Diagnostic } | 'acorn' | null>} */
			#leadingAsyncMembers = new Map();
			// Where the name of the `async` constructor being read starts, where
			// acorn raises its error for it (see `parseClassMethod`).
			#asyncConstructorAt = -1;
			// Where the `abstract` constructor being read starts, where
			// acorn-typescript raises its error for its body (see `parseClassMethod`).
			#abstractConstructorAt = -1;
			// The private names of a class's methods without a body, by the class's
			// private-name scope (see `exitClassBody`).
			/** @type {WeakMap<object, string[]>} */
			#bodilessPrivateMethods = new WeakMap();
			// How many classes the parser is in (see `parseClass`).
			#classDepth = 0;
			// Set while `tsFillSignature` reads a signature's type parameters (see
			// `tsTryParseTypeParameters`).
			#readingSignatureTypeParameters = false;
			// While `tsFillSignature` reads a signature: the errors of its parameter
			// list and of the signatures in it, reported once it's read.
			/** @type {CompileError[] | null} */
			#signatureErrors = null;
			// The signatures' errors that a strict parse reports when the speculative
			// parse they're in is kept (see `tryParse`).
			/** @type {CompileError[]} */
			#speculativeErrors = [];
			// Where the import alias being read starts (see `raise`).
			#importEqualsStart = -1;
			// Where the last variable declarator ended, and where the expression of
			// the last expression statement or `throw` started (see `semicolon`).
			#declaratorEnd = -1;
			#statementExpressionStart = -1;
			// Where the expression of the last `throw` started (see `semicolon`).
			#throwArgumentStart = -1;
			// The rest elements that a comma follows, by where the comma is (see
			// `#restElementCommaError`).
			/** @type {Map<number, { start: number, target: number, kind: 'parameter' | 'binding' | 'assignment' }>} */
			#restElementsBeforeComma = new Map();
			// Where the `interface` after `export default` starts, which starts an
			// interface declaration wherever its name is (see `hasFollowingLineBreak`).
			#defaultExportInterfaceStart = -1;
			// The modifiers `#parseModifiedStatement` read before `export`, for
			// `#parseModifiedExport` to read the declaration after it with.
			/** @type {{ read: DeclarationModifiers, context: ModifierContext } | null} */
			#pendingModifiers = null;
			// The modifiers (and `export`s) from which `#declarationAfterModifier`,
			// `#readDeclarationModifiers` or `#startsDeclaration` read no declaration,
			// by where they start: a read that comes to one reads the same tokens
			// from it to the same end, and reads none again. A statement starts at
			// each word of a run of modifiers before no declaration
			// (`{ declare declare … x; }`), and these reads from each word read the
			// rest of the run only once, where they took time quadratic in its length.
			#noDeclarationFrom = {
				/** @type {Set<number>} */
				after_modifier: new Set(),
				/** @type {Set<number>} */
				modifiers: new Set(),
				/** @type {Set<number>} */
				starts: new Set(),
			};
			// Where the declaration after an `abstract` that `tsParseDeclaration`
			// reports starts, which keeps acorn-typescript's reading of modifiers.
			#declarationAfterAbstractStart = -1;
			// Where the `declare` that `tsTryParseDeclare` reads the declaration after
			// is, when it's directly in an ambient namespace or module (TS1038), or -1.
			#ambientDeclareStart = -1;
			// Where a `declare` after `abstract` is, whose TS1038 TypeScript doesn't
			// report after `abstract`'s error (see `tsParseDeclaration`), or -1.
			#declareAfterAbstract = -1;
			// Where the name `declare` is that a statement ends after without a `;`
			// before a token on its line (see `tsParseExpressionStatement`), or -1.
			#nameDeclareStart = -1;
			// Where the binding pattern of a `using` or `await using` declarator ends,
			// after which TypeScript reports no missing initializer (see
			// `parseVarId`), or -1.
			#usingPatternEnd = -1;
			// The rest parameters read after parameter property modifiers on a
			// method's parameter, with where the modifiers start (see `parseMethod`).
			/** @type {WeakMap<AST.Node, number>} */
			#restParameterProperties = new WeakMap();
			// Where the last type arguments in an expression started (see
			// `unexpected`).
			#typeArgumentsStart = -1;
			// The local names of export specifiers, and whether `checkUnreserved`
			// checks one (see `checkUnreserved`).
			/** @type {WeakSet<AST.Node>} */
			#exportSpecifierLocals = new WeakSet();
			#checkingExportSpecifier = false;
			// The `context` of the statement being read: `if`, a loop or a label for
			// a statement that isn't in a list (see `#inStatementList`).
			/** @type {string | null} */
			#statementContext = null;
			// Where the labels around the statement being read start, innermost last.
			/** @type {number[]} */
			#labelStarts = [];
			// The labels outside the template body being read: `this.labels` then,
			// and how many it held (see `#parseCodeBlockBody`). A function body
			// starts a new `this.labels`, where none are outside. `varScope` is
			// acorn's `currentVarScope()` then (see `raise`).
			/** @type {{ labels: Parse.Parser['labels'], length: number, varScope: Parse.Scope } | null} */
			#labelFloor = null;
			// The `break` or `continue` statement being read (see `raise`).
			/** @type {AST.BreakStatement | AST.ContinueStatement | null} */
			#jumpStatement = null;
			// Where the `break` right in an `@switch` case that a collecting parse
			// last recorded (TSRX2008) starts (see `#reportSwitchCaseJump`).
			#reportedSwitchCaseBreak = -1;

			/**
			 * @type {Parse.Parser['finishNode']}
			 */
			finishNode(node, type) {
				const finished = super.finishNode(node, type);
				// See `semicolon`.
				if (type === 'VariableDeclarator') this.#declaratorEnd = this.lastTokEnd;
				if (type === 'TSFunctionType' || type === 'TSMethodSignature') {
					// `initFunction` gives the other function nodes theirs.
					const signature = /** @type {AST.TSFunctionType | AST.TSMethodSignature} */ (finished);
					signature.impure = false;
					signature.suspends = false;
					signature.owned = false;
				}
				if (this.#functionModifierRead) this.#takeFunctionModifiers(finished, type);
				if (type === 'Program') {
					if (this.#functionModifierRead) this.#checkFunctionModifiers();
					this.#reportDuplicateExports(/** @type {AST.Program} */ (finished));
				}
				this.#reportAwaitInNamespace(finished);
				if (DECORATABLE_NODE_TYPES.has(type)) {
					// acorn-typescript sets `decorators` only when there is one. Give every
					// class and class member the array ESTree specifies; a member's
					// decorators are attached after it finishes and replace this one.
					const decoratable = /** @type {{ decorators?: AST.Decorator[] }} */ (
						/** @type {unknown} */ (finished)
					);
					decoratable.decorators ??= [];
				}
				if (type === 'TSModuleDeclaration') {
					const declaration = /** @type {AST.TSModuleDeclaration} */ (finished);
					const start = /** @type {number} */ (declaration.start);
					// acorn-typescript still exposes the legacy `global` flag without
					// TSESTree's replacement `kind`; replace it at the parser boundary
					// so downstream consumers only receive the current discriminator.
					const legacy = /** @type {{ global?: boolean }} */ (declaration);
					const prefix = this.input
						.slice(start, declaration.id.start)
						.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, ' ')
						.trim();
					const kind =
						declaration.kind ??
						(legacy.global ? 'global' : prefix.endsWith('namespace') ? 'namespace' : 'module');
					/** @type {AST.TSModuleDeclaration | null} */
					let current = declaration;
					while (current !== null) {
						const current_legacy = /** @type {{ global?: boolean }} */ (current);
						current.kind = kind;
						delete current_legacy.global;
						current.metadata ??= { path: [] };
						current.metadata.module_keyword = kind;
						current = current.body?.type === 'TSModuleDeclaration' ? current.body : null;
					}
				}
				return finished;
			}

			/**
			 * Give every function `impure`, `suspends`, and `owned` flags, `false`
			 * unless `#takeFunctionModifiers` sets them, as acorn gives it `async`.
			 * @type {Parse.Parser['initFunction']}
			 */
			initFunction(node) {
				super.initFunction(node);
				const fn = /** @type {AST.Function} */ (node);
				fn.impure = false;
				fn.suspends = false;
				fn.owned = false;
			}

			/**
			 * Read a word, skipping an `impure`, `suspends`, or `owned` that modifies
			 * a function (see `function_modifier_target`), so that acorn reads the
			 * function as it reads one without it. The function takes it when it
			 * finishes (see `#takeFunctionModifiers`). Escaped, after `.` or `?.`, or
			 * in a file that isn't TSRX, the word is a name.
			 * @type {Parse.Parser['readWord']}
			 */
			readWord() {
				const start = this.pos;
				const ch = this.input.charCodeAt(start);
				const modifier =
					(ch === CharCode.lowercaseI ||
						ch === CharCode.lowercaseS ||
						ch === CharCode.lowercaseO) &&
					this.#functionModifiers &&
					this.type !== tt.dot &&
					this.type !== tt.questionDot
						? function_modifier_at(this.input, start)
						: null;
				if (modifier !== null) {
					const target = function_modifier_target(this.input, start, modifier);
					if (target !== -1) {
						if (!this.isLookahead) {
							this.#noteFunctionModifier(
								modifier,
								start,
								target,
								this.#checkModifierAfterWord(modifier, start),
							);
						}
						this.pos = start + modifier.length;
						this.nextToken();
						return this.type;
					}
				}
				return super.readWord();
			}

			/**
			 * `async` before function modifiers and `function` on its line, out of
			 * order (`async impure function f() {}`), starts an async function as
			 * `async function` does. acorn looks for `function` right after `async`,
			 * so it read a declaration after `export` as an export list and failed at
			 * `async`. The modifiers are reported as they are read (see
			 * `#checkModifierAfterWord`).
			 * @type {Parse.Parser['isAsyncFunction']}
			 */
			isAsyncFunction() {
				if (super.isAsyncFunction()) return true;
				if (!this.#functionModifiers || !this.isContextual('async')) return false;
				let at = skip_inline_space_and_comments_from(this.input, this.pos);
				let modifier = at === -1 ? null : function_modifier_at(this.input, at);
				while (modifier !== null) {
					const target = function_modifier_target(this.input, at, modifier);
					if (target === -1) return false;
					if (this.input.slice(target, scan_identifier_from(this.input, target)) === 'function') {
						return true;
					}
					at = target;
					modifier = function_modifier_at(this.input, at);
				}
				return false;
			}

			/**
			 * Report the `modifier` at `start` when it follows `async`, `get`, or
			 * `set` on its line, which come after it: TSRX4004. It is reported here,
			 * as it is read, because acorn reads `async impure function f() {}` as
			 * `async` and a function without it, and a method takes it either way.
			 * @param {FunctionModifier} modifier
			 * @param {number} start
			 * @returns {boolean} Whether it was reported
			 */
			#checkModifierAfterWord(modifier, start) {
				const word = this.type === tt.name ? /** @type {string} */ (this.value) : '';
				if (word !== 'async' && word !== 'get' && word !== 'set') return false;
				if (regex_line_break.test(this.input.slice(this.end, start))) return false;
				this.#raiseCheckerError(
					start,
					modifier_after_word_error(modifier, word),
					start + modifier.length,
				);
				return true;
			}

			/**
			 * Note the `modifier` at `start`, which modifies the function at
			 * `target`: after any noted before it, which modify it (at `start`).
			 * @param {FunctionModifier} modifier
			 * @param {number} start
			 * @param {number} target
			 * @param {boolean} misplaced See `FunctionModifiers`
			 */
			#noteFunctionModifier(modifier, start, target, misplaced) {
				const pending = this.#pendingFunctionModifiers;
				const before = pending[start];
				const word = { name: modifier, start };
				/** @type {FunctionModifiers} */
				const modifiers = before
					? { ...before, words: [...before.words, word], misplaced: before.misplaced || misplaced }
					: {
							words: [word],
							startLoc: this.options.locations ? this.curPosition() : undefined,
							misplaced,
						};
				if (before) this.#setEffect(pending, start, undefined);
				this.#setEffect(pending, target, modifiers);
				this.#functionModifierRead = true;
			}

			/**
			 * Set `target[key]` through acorn-typescript's undo log.
			 * @template T
			 * @param {Record<number, T>} target
			 * @param {number} key
			 * @param {T} value
			 */
			#setEffect(target, key, value) {
				this.parseEffects?.willSet(target, String(key));
				target[key] = value;
			}

			/**
			 * Give `node`, a function, method, or function type that has just
			 * finished, the modifiers written before it, and start it, and the nodes
			 * around it that start where it did, at the first modifier. A
			 * method's modifiers are its function's, and come after its own
			 * modifiers (`static impure m() {}`), so they can start inside it.
			 * @param {AST.Node} node
			 * @param {string} type
			 */
			#takeFunctionModifiers(node, type) {
				const pending = this.#pendingFunctionModifiers;
				const start = /** @type {number} */ (node.start);
				/** @type {any} */
				const written = node;
				/** @type {any} */
				let flagged = node;
				// Where what follows the modifiers can start: at the node, or after
				// the modifiers of a method or a `declare function`.
				let last = start;
				switch (type) {
					case 'FunctionDeclaration':
					case 'FunctionExpression':
					case 'ArrowFunctionExpression':
					case 'TSFunctionType':
						break;
					case 'TSDeclareFunction':
						if (written.declare && written.id) last = written.id.start;
						break;
					case 'MethodDefinition':
					case 'TSAbstractMethodDefinition':
					case 'Property':
					case 'TSMethodSignature':
						if (type === 'Property' && !written.method && written.kind === 'init') return;
						if (type !== 'TSMethodSignature') flagged = written.value;
						last = written.key.start;
						break;
					default:
						last = -1;
				}
				/** @type {number | undefined} */
				let key;
				if (last === -1) {
					// Not a function
				} else if (pending[start]) {
					key = start;
				} else if (last > start) {
					for (const pending_key in pending) {
						const at = Number(pending_key);
						if (pending[at] && at >= start && at <= last) key = at;
					}
				}
				if (key === undefined) {
					// A node around a function whose start moved to its modifiers.
					const moved = this.#movedFunctionStarts[start];
					if (moved && /** @type {number} */ (node.end) >= moved.end) {
						this.#moveNodeStart(node, moved.modifiers);
					}
					return;
				}
				const modifiers = /** @type {FunctionModifiers} */ (pending[key]);
				this.#setEffect(pending, key, undefined);
				flagged.impure = modifiers.words.some((word) => word.name === 'impure');
				flagged.suspends = modifiers.words.some((word) => word.name === 'suspends');
				flagged.owned = modifiers.words.some((word) => word.name === 'owned');
				const owned = flagged.owned && !modifiers.misplaced;
				const last_word = modifiers.words[modifiers.words.length - 1];
				const asyncAt =
					owned && flagged.async
						? skip_inline_space_and_comments_from(
								this.input,
								last_word.start + last_word.name.length,
							)
						: -1;
				const setter = owned && written.kind === 'set';
				if (modifiers.words.length > 1 || asyncAt !== -1 || setter) {
					// Checked for repeats, their order, and what they can't be used with
					// (see `#checkFunctionModifiers`)
					this.parseEffects?.willAppend(this.#takenFunctionModifiers);
					this.#takenFunctionModifiers.push({ words: modifiers.words, asyncAt, setter });
				}
				if (modifiers.words[0].start < start) {
					this.#moveNodeStart(node, modifiers);
					this.#setEffect(this.#movedFunctionStarts, start, {
						modifiers,
						end: /** @type {number} */ (node.end),
					});
				}
			}

			/**
			 * acorn-typescript finishes a generic arrow function at its `(`, then
			 * starts it at its type parameters, where the modifiers before it lead.
			 * @type {Parse.Parser['resetStartLocation']}
			 */
			resetStartLocation(node, start, startLoc) {
				super.resetStartLocation(node, start, startLoc);
				if (this.#functionModifierRead) this.#takeFunctionModifiers(node, node.type);
			}

			/**
			 * Start `node` at the first of `modifiers`.
			 * @param {AST.Node} node
			 * @param {FunctionModifiers} modifiers
			 */
			#moveNodeStart(node, modifiers) {
				const { start } = modifiers.words[0];
				node.start = start;
				if (node.loc && modifiers.startLoc) node.loc.start = modifiers.startLoc;
				if (node.range) node.range[0] = start;
			}

			/**
			 * Report the modifiers that no function took, and the ones written again,
			 * out of order, or with one they can't be used with, once the module is
			 * read: TSRX4004. `owned` can't be used with `impure` or `async`, which
			 * are reported at the later of the two words, or on a setter, which is
			 * reported at `owned`.
			 */
			#checkFunctionModifiers() {
				/** @type {Array<{ name: string, start: number, error: Diagnostic }>} */
				const found = [];
				for (const modifiers of Object.values(this.#pendingFunctionModifiers)) {
					if (!modifiers || modifiers.misplaced) continue;
					const [first] = modifiers.words;
					found.push({ ...first, error: TSRX_ERRORS.FUNCTION_MODIFIER_TARGET(first.name) });
				}
				for (const { words, asyncAt, setter } of this.#takenFunctionModifiers) {
					words.forEach((word, i) => {
						const before = words.slice(0, i);
						const rank = FUNCTION_MODIFIERS.indexOf(word.name);
						const conflict = before.find(
							(other) =>
								(other.name === 'impure' && word.name === 'owned') ||
								(other.name === 'owned' && word.name === 'impure'),
						);
						const later = before.find((other) => FUNCTION_MODIFIERS.indexOf(other.name) > rank);
						if (before.some((other) => other.name === word.name)) {
							found.push({ ...word, error: TSRX_ERRORS.FUNCTION_MODIFIER_REPEATED(word.name) });
						} else if (conflict) {
							found.push({
								...word,
								error: TSRX_ERRORS.FUNCTION_MODIFIER_CONFLICT(word.name, conflict.name),
							});
						} else if (later) {
							found.push({
								...word,
								error: TSRX_ERRORS.FUNCTION_MODIFIER_ORDER(word.name, later.name),
							});
						}
					});
					if (asyncAt !== -1) {
						found.push({
							name: 'async',
							start: asyncAt,
							error: TSRX_ERRORS.FUNCTION_MODIFIER_CONFLICT('async', 'owned'),
						});
					}
					const owned = words.find((word) => word.name === 'owned');
					if (setter && owned) {
						found.push({ ...owned, error: TSRX_ERRORS.FUNCTION_MODIFIER_SETTER(owned.name) });
					}
				}
				found.sort((a, b) => a.start - b.start);
				for (const { name, start, error } of found) {
					const errors = this.#errors;
					const length = errors?.length ?? 0;
					this.#raiseCheckerError(start, error, start + name.length);
					if (errors && errors.length > length) this.#placeLateError(errors, length);
				}
			}

			/**
			 * @param {Parse.Options} options
			 * @param {string} input
			 */
			constructor(options, input) {
				super(options, input);
				this.context ??= [b_stat];
				const tsrx_options = options?.tsrxOptions;
				this.#collect = tsrx_options?.collect === true || tsrx_options?.loose === true;
				this.#loose = tsrx_options?.loose === true;
				this.#recoversStatementStart = this.#collect && tsrx_options?.stopAtStatementStart !== true;
				this.#errors = tsrx_options?.errors;
				this.#filename = tsrx_options?.filename || null;
				this.#jsxFile = !regex_file_without_jsx.test(this.#filename ?? '');
				this.#functionModifiers = !regex_file_without_function_modifiers.test(this.#filename ?? '');
				this.#textComments = tsrx_options?.textComments;
				this.#textReadAsCode = tsrx_options?.textReadAsCode;
				if (this.#collect) {
					// With private-field checks on, acorn rejects `#x in obj` outside a class
					// with `Unexpected token`. TypeScript parses it and reports TS18016 from
					// the checker. `parsePrivateIdent` records a private name outside a class
					// instead; one a class uses without declaring it TypeScript reports as
					// TS2339.
					this.options.checkPrivateFields = false;
				}
			}

			/** @this {Parse.Parser} */
			#resetTokenStartToCurrentPosition() {
				if (this.start !== this.pos) {
					this.start = this.pos;
					this.startLoc = this.curPosition();
				}
			}

			/**
			 * Native TSRX template bodies share one grammar across elements and fragments.
			 * This helper keeps the parser-state setup in one place while callers keep
			 * ownership of their distinct closing delimiter handling (`}` vs `</tag>`).
			 *
			 * @param {AST.Node & { body?: AST.Node }} node
			 * @param {AST.Node[]} body
			 * @param {{
			 *   enterScope?: boolean,
			 *   pushPath?: boolean,
			 *   resetFunctionBodyDepth?: boolean,
			 * }} [options]
			 */
			#parseNativeTemplateBody(
				node,
				body,
				{ enterScope = false, pushPath = false, resetFunctionBodyDepth = false } = {},
			) {
				const parent_function_body_depth = this.#functionBodyDepth;

				if (resetFunctionBodyDepth) {
					this.#functionBodyDepth = 0;
				}
				if (enterScope) {
					this.enterScope(0);
				}
				if (pushPath) {
					this.#path.push(node);
				}

				try {
					this.parseTemplateBody(body);
				} finally {
					if (pushPath) {
						this.#path.pop();
					}
					if (enterScope) {
						this.exitScope();
					}
					if (resetFunctionBodyDepth) {
						this.#functionBodyDepth = parent_function_body_depth;
					}
				}
			}

			/**
			 * @param {boolean} [createNewLexicalScope]
			 * @param {AST.BlockStatement} [node]
			 * @param {boolean} [exitStrict]
			 * @returns {AST.BlockStatement}
			 */
			#parseTemplateControlFlowBlock(createNewLexicalScope = true, node, exitStrict) {
				node ??= /** @type {AST.BlockStatement} */ (this.startNode());
				// Consume the flag for this block only; nested control-flow blocks
				// parsed inside the body must not inherit it.
				const allows_native_return = this.#controlFlowBlockAllowsNativeReturn;
				this.#controlFlowBlockAllowsNativeReturn = false;
				node.body = [];
				node.metadata = {
					...node.metadata,
					path: [],
					native_tsrx_template_block: true,
					templateMode: 'script',
					allows_native_return,
				};

				// A directive's `{ }` IS a code block (§2 rule 8): setup statements then
				// at most one render node. Code-only blocks are allowed (§2 rule 6). Hide
				// the enclosing template from `#path` so the body tokenizes as code (not
				// JSX raw text); render nodes re-establish their own path via `parseElement`.
				const enclosing_context = this.context;
				// How deep the stack was before the `{`, already read, pushed its context.
				const depth_before_brace = enclosing_context.length - this.#currentTokenContextCount();
				const enclosing_path = this.#path;
				this.context = enclosing_context.filter(
					(context) =>
						context !== tstc.tc_expr && context !== tstc.tc_oTag && context !== tstc.tc_cTag,
				);
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				this.#path = [];
				if (createNewLexicalScope) {
					this.enterScope(0);
				}
				try {
					this.expect(tt.braceL);
					this.#parseCodeBlockBody(node.body);
					// The body stops at the end of the input too.
					if (this.type !== tt.braceR) {
						this.#raiseClosingBraceExpected();
					}
				} finally {
					if (createNewLexicalScope) {
						this.exitScope();
					}
					this.#path = enclosing_path;
				}

				if (exitStrict) {
					this.strict = false;
				}
				// After the last body of a directive in brackets, the next token is an
				// operator (`(@if (c) {} / 2)`). After any other body of it, the next
				// token is its clause's `@`, which reads the same either way.
				this.exprAllowed = depth_before_brace !== this.#bracketedDirectiveDepth;
				// The `}` popped the context of the `{` from the body's copy of the
				// stack, so drop it from the enclosing stack too. Left there, every
				// directive body would leave one entry behind, and each later sibling
				// directive would copy a longer stack (#1194).
				this.context = enclosing_context;
				this.#truncateContext(depth_before_brace);
				this.#resumeTemplateChildren();
				if (this.#readsTemplateTextAfterBlock()) {
					this.#readEmptyTemplateTextToken();
				} else {
					const previous_reading_header = this.#readingJSXControlFlowHeader;
					this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
					try {
						this.next();
					} finally {
						this.#readingJSXControlFlowHeader = previous_reading_header;
					}
				}
				return this.finishNode(node, 'BlockStatement');
			}

			/**
			 * Whether template text comes right after the current token, a
			 * directive's closing `}`, in element children: anything but what starts
			 * a clause or a child (`@`, `<`, `{`), the `}` that ends the children, or
			 * the end of the input. That text can't be read as code: it may not be a
			 * token (`'s`, `1st`, `#1`), and a `//` touching a block comment
			 * (`}/* c *\/// text`) is text, not a comment (#1323). A clause written
			 * without its `@` (`} else {`) is found in the input, after the empty text
			 * token read instead.
			 */
			#readsTemplateTextAfterBlock() {
				const after = this.end;
				let index = after;
				// Whitespace and line terminators as the tokenizer skips them (`\s`, as
				// `regex_space_and_comments`), block comments, and the line comments
				// template text reads as comments, to the end of their line.
				while (index < this.input.length) {
					if (regex_whitespace_character.test(this.input[index])) {
						index++;
					} else if (this.input.startsWith('/*', index)) {
						const close = this.input.indexOf('*/', index + 2);
						if (close === -1) return false;
						index = close + 2;
					} else if (this.#isTemplateLineCommentStart(index, after)) {
						index += 2;
						while (index < this.input.length && !this.#isNewlineCharCode(index)) index++;
					} else {
						break;
					}
				}
				if (index >= this.input.length || '@<{}'.includes(this.input[index])) {
					return false;
				}
				const pos = this.pos;
				const reading_header = this.#readingJSXControlFlowHeader;
				this.pos = after;
				// Past the directive: in a header, where a directive can be a value
				// in a function (`@if ((() => { return @if (c) { … }; })())`), the
				// `;` after it is code.
				this.#readingJSXControlFlowHeader = this.#directiveOuterHeader;
				try {
					return this.#shouldReadTemplateRawTextToken(true, true);
				} finally {
					this.pos = pos;
					this.#readingJSXControlFlowHeader = reading_header;
				}
			}

			/**
			 * After a directive's closing `}` in an element's children, the stack is
			 * the one the directive read its blocks with: the statement context that
			 * reading the directive pushed is on top, and the children contexts of the
			 * elements around the directive are gone (see
			 * `#filterTemplateScriptContexts`; in a `{ … }` container, those of the
			 * elements opened in it). Put the stack back as it was at the directive's
			 * `@`, without the statement context, as after a child that isn't a
			 * directive. In a container, the text after a later child (`<b /> 1st`,
			 * `</b> 1st`, `{x} 1st`) was read as code, which the tokenizer can reject
			 * (#1323). And each closing tag of those elements popped one context more
			 * than was left for it, so what follows the outermost one was read in the
			 * wrong mode: in the host's opening tag past an attribute's `{`
			 * (`p={c ? <a><b>@if (d) {}</b></a> : null}` read `null` as a tag name),
			 * or as an expression's start past a `(`
			 * (`(<a><b>@if (d) {}</b></a>, 1) / 2` read `/ 2` as a regular expression)
			 * (#1548).
			 */
			#resumeTemplateChildren() {
				const pos = this.pos;
				const reading_header = this.#readingJSXControlFlowHeader;
				this.pos = this.end;
				this.#readingJSXControlFlowHeader = this.#directiveOuterHeader;
				try {
					if (!this.#shouldReadTemplateRawTextToken(true, true)) return;
				} finally {
					this.pos = pos;
					this.#readingJSXControlFlowHeader = reading_header;
				}
				if (this.#directiveEnclosingContext) {
					this.context = this.#directiveEnclosingContext.slice();
				}
				if (this.curContext() === b_stat) this.#popContext();
				if (this.curContext() !== tstc.tc_expr) this.context.push(tstc.tc_expr);
			}

			/**
			 * Read past the current token as `next()` does, to an empty text token
			 * at its end, which `#parseTemplateRawText` then reads as the start of a
			 * text run.
			 */
			#readEmptyTemplateTextToken() {
				// acorn makes an `onToken` array a function that pushes to it.
				const on_token = /** @type {((token: acorn.Token) => void) | undefined} */ (
					this.options.onToken
				);
				on_token?.(new /** @type {any} */ (acorn.Token)(this));
				this.lastTokEnd = this.end;
				this.lastTokStart = this.start;
				this.lastTokEndLoc = this.endLoc;
				this.lastTokStartLoc = this.startLoc;
				this.pos = this.end;
				this.start = this.pos;
				this.startLoc = this.curPosition();
				this.finishToken(tstt.jsxText, '');
			}

			/**
			 * @param {AST.Node | undefined} node
			 */
			#isNativeTemplateNode(node) {
				return (
					node?.metadata?.native_tsrx_template_block ||
					(node?.type === 'JSXElement' && node.metadata?.native_tsrx) ||
					(node?.type === 'JSXFragment' && node.metadata?.native_tsrx) ||
					(node?.type === 'JSXStyleElement' && node.metadata?.native_tsrx)
				);
			}

			#currentNativeTemplateNode() {
				return (
					this.#openingNativeTemplateNode ??
					this.#path.findLast((node) => this.#isNativeTemplateNode(node))
				);
			}

			/**
			 * Whether a `switch` (`@switch` or JS) started after `node`: the position is
			 * then in the switch's own body, between its cases, which is code. In an
			 * element opened in a case, it is that element's children. A function body
			 * starts a new `this.labels`, so a switch in it started after any element
			 * outside it.
			 * @param {AST.Node} node
			 */
			#insideSwitchStartedAfter(node) {
				const at_start = this.#elementStarts.get(node);
				const from = at_start?.labels === this.labels ? at_start.labelsLength : 0;
				for (let i = from; i < this.labels.length; i++) {
					if (this.labels[i].kind === 'switch') return true;
				}
				return false;
			}

			/**
			 * The setup-statement depths when `node` started, to compare with the
			 * current ones: a depth above its value there means a setup statement
			 * started after `node`, and the position is in that statement's code. In
			 * an element opened in the statement, it is that element's children.
			 * `scriptDepth` is `#templateScriptParsingDepth`, raised by a setup
			 * statement of a `@{ … }` or directive body; `switchCaseScriptDepth` is
			 * `#parsingJSXSwitchCaseScriptStatementDepth`, raised by one of an `@case`.
			 * `scriptJSXDepth` is `#scriptJSXElementDepth` (see
			 * `#insideScriptJSXElement`). `header` is the directive header being read
			 * (see `#readingJSXControlFlowHeader`). A node that no element start
			 * recorded counts from 0.
			 * @param {AST.Node} node
			 */
			#elementStart(node) {
				return (
					this.#elementStarts.get(node) ?? {
						labels: null,
						labelsLength: 0,
						scriptDepth: 0,
						switchCaseScriptDepth: 0,
						scriptJSXDepth: 0,
						header: false,
					}
				);
			}

			/**
			 * Whether a directive header is being read that started after `node`, so
			 * the position is in that header's code. In an element opened in the
			 * header (`@for (const x of [<b>a<i /></b>])`), it is that element's
			 * children.
			 * @param {AST.Node | undefined} node
			 */
			#readingHeaderStartedAfter(node) {
				const header = this.#readingJSXControlFlowHeader;
				return header !== false && (!node || header !== this.#elementStart(node).header);
			}

			/**
			 * Whether the position is in an element that acorn-typescript's JSX parser
			 * reads (see `jsx_parseElement`) and that started after the innermost TSRX
			 * element: an element in a dynamic tag name (`<{c ? <b>…</b> : 'i'}>`).
			 * Its children are read as template text, but that parser takes each text
			 * token as a child as it is, so a template's comments are text there, as
			 * in TSX.
			 */
			#insideScriptJSXElement() {
				const node = this.#path.findLast((node) => this.#isNativeTemplateNode(node));
				return this.#scriptJSXElementDepth > (node ? this.#elementStart(node).scriptJSXDepth : 0);
			}

			/**
			 * Where the nodes opened inside the innermost `{ … }` expression container
			 * start in `#path`: after the nodes around the container, or at 0 once a
			 * directive body or a setup statement in the container has replaced
			 * `#path`, since every node on it opened inside the container.
			 */
			#containerPathBaseline() {
				const baseline = this.#expressionContainerPathBaselines.at(-1);
				return baseline?.path === this.#path ? baseline.length : 0;
			}

			/**
			 * @param {AST.Node | undefined} node
			 * @param {string} name
			 */
			#isNativeElementNamed(node, name) {
				return (
					(node?.type === 'JSXElement' || node?.type === 'JSXStyleElement') &&
					node.metadata?.native_tsrx &&
					this.getElementName(node.openingElement?.name) === name
				);
			}

			#isInsideNativeTemplateScriptSection() {
				const node = this.#currentNativeTemplateNode();
				return !!node && node.metadata?.templateMode !== 'template';
			}

			/**
			 * Whether the `<` token at `this.start` opens the given raw-text element
			 * (`<style` or `<script` followed by `>`, `/`, or whitespace).
			 * @param {string} tagName
			 */
			#isRawTextOpeningTagStart(tagName) {
				let index = this.start + 1;
				if (this.input.charCodeAt(index) === CharCode.slash) return false;
				if (this.input.slice(index, index + tagName.length) !== tagName) return false;

				const after = this.input.charCodeAt(index + tagName.length);
				return (
					after === CharCode.greaterThan ||
					after === CharCode.slash ||
					after === CharCode.space ||
					after === CharCode.tab ||
					after === CharCode.lineFeed ||
					after === CharCode.carriageReturn
				);
			}

			/**
			 * @param {number} index
			 */
			#isLineStartPosition(index) {
				for (let i = index - 1; i >= 0; i--) {
					const ch = this.input.charCodeAt(i);
					if (acorn.isNewLine(ch)) return true;
					if (ch !== CharCode.space && ch !== CharCode.tab) return false;
				}
				return true;
			}

			/**
			 * @param {number} index
			 */
			#previousNonSpaceTabIndex(index) {
				let cursor = index - 1;
				while (
					cursor >= 0 &&
					(this.input.charCodeAt(cursor) === CharCode.space ||
						this.input.charCodeAt(cursor) === CharCode.tab)
				) {
					cursor--;
				}
				return cursor;
			}

			/**
			 * Like `#previousNonSpaceTabIndex`, but also skips the comments between
			 * the previous token and `index`. When that gap holds a line break
			 * (including one inside a block comment, which separates tokens as for
			 * ASI), returns the index of its last line break; otherwise the index of
			 * the previous token's last character.
			 *
			 * The gap starts at `lastTokEnd` and is scanned forward, so comments read
			 * exactly as the tokenizer read them (`/* a /* b *\/` is one comment).
			 * When `lastTokEnd` doesn't mark the gap, because a token was re-read
			 * after a rewind, comments are not skipped.
			 * @param {number} index
			 */
			#previousNonSpaceTabCommentIndex(index) {
				const gap_start = this.lastTokEnd;
				if (gap_start > index || skip_space_and_comments_from(this.input, gap_start) !== index) {
					return this.#previousNonSpaceTabIndex(index);
				}
				for (let i = index - 1; i >= gap_start; i--) {
					if (this.#isNewlineCharCode(i)) return i;
				}
				return gap_start - 1;
			}

			/**
			 * @param {number} end_index Inclusive index of the keyword's last character.
			 * @param {string} keyword
			 */
			#keywordEndsAt(end_index, keyword) {
				const start = end_index - keyword.length + 1;
				if (start < 0) return false;
				if (this.input.slice(start, end_index + 1) !== keyword) return false;
				return !this.#isIdentifierChar(this.input.charCodeAt(start - 1));
			}

			/**
			 * Whether the `}` at `index` ends the name token just read, a name that
			 * ends with a braced escape (`<Bo\u{78}<T> />`), rather than a block,
			 * which a tag can follow.
			 * @param {number} index
			 */
			#endsEscapedName(index) {
				return (
					(this.type === tt.name || this.type === tstt.jsxName) &&
					index === this.lastTokEnd - 1 &&
					this.input.charCodeAt(index) === CharCode.closeBrace
				);
			}

			/**
			 * Returns true when a `<` at `index` can start TypeScript type
			 * parameters/arguments in expression-like code rather than a JSX tag.
			 * Most type argument lists are adjacent to the previous token (`foo<T>`,
			 * `build<T>()`, `Map<K, V>`). The whitespace-separated form is valid for
			 * anonymous generic function expressions (`function <T>() {}`); generic
			 * arrows are handled separately by `looks_like_generic_arrow`.
			 *
			 * Returning true splits a lone `<` off whatever follows, so `<=`, `<<`,
			 * and `<<=` must be left whole. acorn-typescript re-scans a `<<` token
			 * as `<` when type arguments open with a generic function type
			 * (`f<<T>() => T>()`), so `<<` never needs splitting here.
			 *
			 * @param {number} index
			 */
			#canStartTypeParameterOrArgumentList(index) {
				const next = this.input.charCodeAt(index + 1);
				if (next === CharCode.equals || next === CharCode.lessThan) return false;
				if (this.#endsEscapedName(this.#previousNonSpaceTabCommentIndex(index))) return true;
				const previous = this.#previousNonSpaceTabIndex(index);
				if (previous < 0) return false;
				if (previous === index - 1) {
					return this.#canPrecedeTypeArgumentList(this.input.charCodeAt(previous));
				}
				return this.#keywordEndsAt(previous, 'function');
			}

			/**
			 * Read template text up to the next child or closing tag, and add it to
			 * `body` (see `#addTemplateText`). Returns where the text ends.
			 * @param {any[]} body
			 * @returns {number}
			 */
			#parseTemplateRawText(body) {
				const start = this.start;
				const start_loc = this.startLoc;
				// The current jsxText token spans `[start, token_end]`. Comments inside
				// that span were already consumed and recorded by the tokenizer
				// (`jsx_readToken`); only comments at/after `token_end` (e.g. a body that
				// opens with a comment, where the raw-text token stops before it) still
				// need recording here. Either way we always advance past them so the scan
				// can't re-tokenize the same spot.
				const token_end = this.end;
				let index = start;
				// The text between the comments, which render like `{/* … */}` in TSX:
				// each piece follows JSX's whitespace rules on its own.
				/** @type {Array<[number, number]>} */
				const pieces = [];
				/** @type {TemplateTextComment[]} */
				const comments = [];
				let piece_start = start;
				while (index < this.input.length) {
					if (this.#isTemplateLineCommentStart(index, start)) {
						const comment_start = index;
						pieces.push([piece_start, comment_start]);
						index += 2;
						while (index < this.input.length && !acorn.isNewLine(this.input.charCodeAt(index))) {
							index++;
						}

						if (comment_start >= token_end) {
							this.#emitTemplateLineComment(comment_start, index);
						}
						comments.push({
							type: 'Line',
							value: this.input.slice(comment_start + 2, index),
							start: comment_start,
							end: index,
						});
						piece_start = index;
						continue;
					}
					if (this.#isTemplateBlockCommentStart(index)) {
						const comment_start = index;
						pieces.push([piece_start, comment_start]);
						const comment_start_loc = get_line_info(this, comment_start);
						const close = this.input.indexOf('*/', index + 2);
						const value_end = close === -1 ? this.input.length : close;
						index = close === -1 ? this.input.length : close + 2;
						if (this.options.onComment && comment_start >= token_end) {
							const comment_end_loc = get_line_info(this, index);
							this.options.onComment(
								true,
								this.input.slice(comment_start + 2, value_end),
								comment_start,
								index,
								new acorn.Position(comment_start_loc.line, comment_start_loc.column),
								new acorn.Position(comment_end_loc.line, comment_end_loc.column),
							);
						}
						comments.push({
							type: 'Block',
							value: this.input.slice(comment_start + 2, value_end),
							start: comment_start,
							end: index,
						});
						piece_start = index;
						continue;
					}
					const ch = this.input.charCodeAt(index);
					if (
						(ch === CharCode.lessThan && can_start_tag_after_lt(this.input, index)) ||
						ch === CharCode.openBrace ||
						ch === CharCode.closeBrace ||
						this.#isCodeBlockStart(index) ||
						this.#isJSXControlFlowDirectiveAt(index)
					) {
						break;
					}
					if (ch === CharCode.at) this.#reportDetachedClause(index);
					index++;
				}

				const endLoc = get_line_info(this, index);
				this.curLine = endLoc.line;
				this.lineStart = index - endLoc.column;
				this.pos = index;
				this.#popTemplateLiteralTokenContext();
				// The token after text is read as after text, even when the text's first
				// token was read as code (after a directive's `}`), so the `<` of
				// `}a<br />` starts a tag, not type arguments after `a`.
				this.type = tstt.jsxText;
				this.next();

				if (comments.length > 0) {
					pieces.push([piece_start, index]);
					this.#addTemplateText(body, pieces, comments);
				} else {
					const node = /** @type {ESTreeJSX.JSXText} */ (this.startNodeAt(start, start_loc));
					// The text as written, which the printers print.
					node.raw = this.input.slice(start, index);
					node.value = this.#readJSXTextValue(start, index);
					this.finishNodeAt(node, 'JSXText', index, endLoc);
					if (node.raw !== '') body.push(node);
				}
				return index;
			}

			/**
			 * A directive's clause at `index` in template text: a clause keyword and
			 * what starts its clause (`@else {`, `@else if`, `@empty {`, `@pending {`,
			 * `@catch {` or `(`, `@case …:`, `@default:`). The directive takes its
			 * clause only right after its block (`@case` and `@default` only in its
			 * body), so this one is text, and its `{ … }` would render whatever the
			 * directive does: TSRX1012, in every mode (#1330). `&#64;else` is the text.
			 * @param {number} index
			 */
			#reportDetachedClause(index) {
				const word = /^(?:else|empty|pending|catch|case|default)/.exec(
					this.input.slice(index + 1, index + 8),
				)?.[0];
				const keyword_end = index + 1 + (word?.length ?? 0);
				// A keyword ends where no identifier character, ASCII or not, follows.
				/** @param {number} at */
				const word_ends_at = (at) => !regex_identifier_part.test(this.input.slice(at, at + 2));
				if (!word || !word_ends_at(keyword_end)) return;
				let detached;
				if (word === 'case') {
					detached = this.#caseLabelColonAhead(keyword_end);
				} else {
					const next = skip_space_and_comments_from(this.input, keyword_end);
					if (next === -1) return;
					const ch = this.input[next];
					detached =
						word === 'else'
							? ch === '{' || (this.input.startsWith('if', next) && word_ends_at(next + 2))
							: word === 'catch'
								? ch === '{' || ch === '('
								: word === 'default'
									? ch === ':'
									: ch === '{';
				}
				if (!detached) return;
				const error = TSRX_ERRORS.DETACHED_DIRECTIVE_CLAUSE(word, CLAUSE_PLACEMENT[word]);
				// Once, though the text may be read again.
				if (this.#errors?.some((other) => other.pos === index && other.code === error.code)) return;
				this.#report_recoverable_error_range(index, keyword_end, error);
			}

			/**
			 * Whether a `:` comes after `index` on the same line, before a `{`, a `}`
			 * or a tag: the end of an `@case …:` label. Strings and block comments on
			 * the line are skipped; a `//`, which template text reads as a comment,
			 * ends the line.
			 * @param {number} index
			 */
			#caseLabelColonAhead(index) {
				for (let i = index; i < this.input.length; i++) {
					const ch = this.input[i];
					if (ch === ':') return true;
					if (
						ch === '{' ||
						ch === '}' ||
						(ch === '<' && can_start_tag_after_lt(this.input, i)) ||
						this.input.startsWith('//', i) ||
						this.#isNewlineCharCode(i)
					) {
						return false;
					}
					let close = -1;
					if (this.input.startsWith('/*', i)) {
						close = this.input.indexOf('*/', i + 2) + 1;
					} else if (ch === '"' || ch === "'" || ch === '`') {
						// To the closing quote, past escapes
						for (close = i + 1; close < this.input.length; close++) {
							if (this.input[close] === '\\') close++;
							else if (this.input[close] === ch) break;
						}
					} else {
						continue;
					}
					if (
						close <= 0 ||
						close >= this.input.length ||
						/[\n\r\u2028\u2029]/.test(this.input.slice(i, close))
					) {
						return false;
					}
					i = close;
				}
				return false;
			}

			/**
			 * Add text with comments to `body`. A comment between children renders
			 * like `{/* … *\/}` in TSX, so the text becomes the children TSX has for
			 * it: the text before, between and after the comments, each piece exactly
			 * as written, and an empty `{}` for each comment. Each piece follows JSX's
			 * whitespace rules on its own, and a piece that is only layout whitespace
			 * renders nothing (see `isLayoutWhitespace`).
			 * @param {any[]} body
			 * @param {Array<[number, number]>} pieces The text before, between and
			 *   after the comments, one more than the comments
			 * @param {TemplateTextComment[]} comments
			 */
			#addTemplateText(body, pieces, comments) {
				for (const [index, [start, end]] of pieces.entries()) {
					if (end > start) {
						const node = /** @type {ESTreeJSX.JSXText} */ (
							this.startNodeAt(start, this.#positionAt(start))
						);
						node.raw = this.input.slice(start, end);
						node.value = this.#readJSXTextValue(start, end);
						body.push(this.finishNodeAt(node, 'JSXText', end, this.#positionAt(end)));
					}
					if (index < comments.length) {
						body.push(this.#emptyTemplateContainer(comments[index].start, comments[index].end));
					}
				}
			}

			/**
			 * A `JSXText` node's `value`: the text from `start` to `end` as acorn's
			 * JSX parser reads an element's text, with its character references
			 * decoded (`&amp;` is `&`) by the reader it uses for them, and each CRLF
			 * line break read as LF. `raw` is the text as written. A `&` that starts
			 * no character reference is text.
			 * @param {number} start
			 * @param {number} end
			 * @returns {string}
			 */
			#readJSXTextValue(start, end) {
				const pos = this.pos;
				let value = '';
				let chunk_start = start;
				let index = start;
				while (index < end) {
					const ch = this.input.charCodeAt(index);
					if (ch === CharCode.ampersand) {
						value += this.input.slice(chunk_start, index);
						this.pos = index;
						const entity = this.jsx_readEntity();
						// A reference ends with its `;` inside the text
						if (this.pos > end) {
							value += '&';
							this.pos = index + 1;
						} else {
							value += entity;
						}
						index = chunk_start = this.pos;
					} else if (
						ch === CharCode.carriageReturn &&
						index + 1 < end &&
						this.input.charCodeAt(index + 1) === CharCode.lineFeed
					) {
						value += this.input.slice(chunk_start, index) + '\n';
						index = chunk_start = index + 2;
					} else {
						index++;
					}
				}
				this.pos = pos;
				return value + this.input.slice(chunk_start, end);
			}

			/**
			 * Add the whitespace and comments from `start` to `end`, which the
			 * tokenizer skipped as code, as the text and comments they are between
			 * children (see `#addTemplateText`). The tokenizer has already recorded the
			 * comments. With `record`, a `//` that touches a block comment is text, as
			 * in a text run (`/* c *\/// c`, see `#isTemplateLineCommentStart`), and the
			 * comments are recorded again (the parser keeps one copy of each), since
			 * the tokenizer read some as part of that `//`.
			 * @param {any[]} body
			 * @param {number} start
			 * @param {number} end
			 * @param {boolean} [record]
			 */
			#addSkippedTemplateText(body, start, end, record = false) {
				/** @type {Array<[number, number]>} */
				const pieces = [];
				/** @type {TemplateTextComment[]} */
				const comments = [];
				let piece_start = start;
				let index = start;
				while (index < end) {
					const block = this.input.startsWith('/*', index);
					if (!block && !this.input.startsWith('//', index)) {
						index++;
						continue;
					}
					if (record && !block && !this.#isTemplateLineCommentStart(index, start)) {
						index += 2;
						continue;
					}
					const close = block ? this.input.indexOf('*/', index + 2) : -1;
					let comment_end = block ? (close === -1 ? end : close + 2) : index + 2;
					while (!block && comment_end < end && !this.#isNewlineCharCode(comment_end)) {
						comment_end++;
					}
					const value = this.input.slice(index + 2, block ? comment_end - 2 : comment_end);
					if (record && this.options.onComment) {
						this.options.onComment(
							block,
							value,
							index,
							comment_end,
							this.#positionAt(index),
							this.#positionAt(comment_end),
						);
					}
					pieces.push([piece_start, index]);
					comments.push({ type: block ? 'Block' : 'Line', value, start: index, end: comment_end });
					index = piece_start = comment_end;
				}
				pieces.push([piece_start, end]);
				this.#addTemplateText(body, pieces, comments);
			}

			/**
			 * The tokenizer skips what is between two children when it reads the
			 * next token as code (after a control-flow block's `}`, where `skipSpace()`
			 * runs) or skips a comment where a text run would start (`<b />/* c *\/`).
			 * In an element's or fragment's children, that whitespace and those
			 * comments are the text and comments TSX has there: when text follows,
			 * the text starts where the previous child ends, so it is read as one run
			 * with them (`@if (x) { … } else` is the text " else"); otherwise they are
			 * added before the next child.
			 * @param {any[]} body
			 */
			#readSkippedTemplateText(body) {
				const parent = this.#path.at(-1);
				if (parent?.type !== 'JSXElement' && parent?.type !== 'JSXFragment') return;
				const opening =
					parent.type === 'JSXElement'
						? /** @type {AST.TSRXJSXElement} */ (parent).openingElement
						: /** @type {AST.TSRXJSXFragment} */ (parent).openingFragment;
				const previous = body.at(-1) ?? opening;
				const start = previous?.end;
				if (typeof start !== 'number' || this.start <= start) return;
				if (!/^(?:\s|\/\/[^\n\r]*|\/\*[\s\S]*?\*\/)*$/.test(this.input.slice(start, this.start))) {
					return;
				}
				const next = this.input.charCodeAt(this.start);
				// The tokenizer read a `//` that touches a block comment as a comment,
				// where it is text (`/* c */// c`, see `#isTemplateLineCommentStart`),
				// and the comment ran to the end of its line, tags and all. Read the span
				// again as text and comments from where the previous child ends, as
				// without the skipped code. A `}` popped a context when it was read, so
				// the span before one can't be read again: there a text line that holds
				// only text is added as it is (an unclosed tag in a container).
				const skipped_text = this.#skippedTemplateLineCommentText(start);
				const reread = skipped_text.length > 0 && this.type !== tt.braceR;
				const add_text =
					skipped_text.length > 0 &&
					this.type === tt.braceR &&
					skipped_text.every(([text_start, text_end]) =>
						this.#isPlainTemplateText(text_start, text_end),
					);
				if ((reread || add_text) && this.#textComments) {
					// The tokenizer's comments that are text are dropped after the parse
					// (`drop_text_comments`), and the span's comments are recorded again.
					this.parseEffects?.willAppend(this.#textComments);
					this.#textComments.push(...skipped_text);
				}
				const starts_text =
					reread ||
					this.type === tstt.jsxText ||
					(this.type !== tt.eof &&
						this.type !== tt.braceR &&
						next !== CharCode.lessThan &&
						next !== CharCode.openBrace &&
						next !== CharCode.closeBrace &&
						!this.#atCodeBlockStart() &&
						!this.#isJSXControlFlowDirectiveStart());
				if (starts_text) {
					if (reread) {
						// Drop the contexts the token after the span pushed, and have
						// `#parseTemplateRawText` record every comment of the run again.
						this.#truncateContext(this.context.length - this.#currentTokenContextCount());
						this.type = tstt.jsxText;
						this.end = start;
					}
					const loc = get_line_info(this, start);
					this.pos = start;
					this.start = start;
					this.startLoc = new acorn.Position(loc.line, loc.column);
				} else {
					this.#addSkippedTemplateText(body, start, this.start, add_text);
				}
			}

			/**
			 * Whether the source from `start` to `end` holds only text and comments:
			 * no tag, container, code block or directive starts in it. As in
			 * `#parseTemplateRawText`, a comment isn't text, so a `<` or a brace in
			 * one doesn't count.
			 * @param {number} start
			 * @param {number} end
			 */
			#isPlainTemplateText(start, end) {
				for (let index = start; index < end; index++) {
					if (this.#isTemplateBlockCommentStart(index)) {
						const close = this.input.indexOf('*/', index + 2);
						// The comment runs to `end` or past it.
						if (close === -1 || close + 2 >= end) return true;
						index = close + 1;
						continue;
					}
					// The rest of the line is a comment.
					if (this.#isTemplateLineCommentStart(index)) return true;
					const ch = this.input.charCodeAt(index);
					if (
						(ch === CharCode.lessThan && can_start_tag_after_lt(this.input, index)) ||
						ch === CharCode.openBrace ||
						ch === CharCode.closeBrace ||
						this.#isCodeBlockStart(index) ||
						this.#isJSXControlFlowDirectiveAt(index)
					) {
						return false;
					}
				}
				return true;
			}

			/**
			 * The line comments the tokenizer skipped from `start` to the current
			 * token that template text reads as text: each `//` that touches a block
			 * comment (`/* c *\/// c`), with the line after it. As `[start, end]`.
			 * @param {number} start
			 * @returns {Array<[number, number]>}
			 */
			#skippedTemplateLineCommentText(start) {
				/** @type {Array<[number, number]>} */
				const text = [];
				let index = start;
				while (index < this.start) {
					if (this.input.startsWith('/*', index)) {
						const close = this.input.indexOf('*/', index + 2);
						index = close === -1 ? this.start : close + 2;
						continue;
					}
					if (this.input.startsWith('//', index)) {
						const comment_start = index;
						while (index < this.start && !this.#isNewlineCharCode(index)) index++;
						if (!this.#isTemplateLineCommentStart(comment_start, start)) {
							text.push([comment_start, index]);
						}
						continue;
					}
					index++;
				}
				return text;
			}

			/**
			 * An empty `{}` child, which renders nothing, for the comment from
			 * `start` to `end`, which the comment attachment puts in its
			 * `JSXEmptyExpression`. There are no braces in the source.
			 * @param {number} start
			 * @param {number} end
			 */
			#emptyTemplateContainer(start, end) {
				const start_loc = this.#positionAt(start);
				const end_loc = this.#positionAt(end);
				const expression = /** @type {ESTreeJSX.JSXEmptyExpression} */ (
					this.startNodeAt(start, start_loc)
				);
				this.finishNodeAt(expression, 'JSXEmptyExpression', end, end_loc);
				const container = /** @type {ESTreeJSX.JSXExpressionContainer} */ (
					this.startNodeAt(start, start_loc)
				);
				container.expression = expression;
				return this.finishNodeAt(container, 'JSXExpressionContainer', end, end_loc);
			}

			/**
			 * @param {number} index
			 */
			#positionAt(index) {
				const { line, column } = get_line_info(this, index);
				return new acorn.Position(line, column);
			}

			/**
			 * @param {number} index
			 */
			#isNewlineCharCode(index) {
				const ch = this.input.charCodeAt(index);
				return acorn.isNewLine(ch);
			}

			/**
			 * @param {number} start
			 * @param {number} end
			 */
			#emitTemplateLineComment(start, end) {
				if (!this.options.onComment) return;
				this.options.onComment(
					false,
					this.input.slice(start + 2, end),
					start,
					end,
					get_line_info(this, start),
					get_line_info(this, end),
				);
			}

			#isSwitchCaseScriptStatementStart() {
				let index = skip_whitespace_from(this.input, this.start);

				const first = this.input.charCodeAt(index);

				if (first === CharCode.openBracket || first === CharCode.openBrace) {
					let depth = 0;
					let i = index;
					for (; i < this.input.length; i++) {
						const ch = this.input.charCodeAt(i);
						if (
							ch === CharCode.openBracket ||
							ch === CharCode.openBrace ||
							ch === CharCode.openParen
						) {
							depth++;
						} else if (
							ch === CharCode.closeBracket ||
							ch === CharCode.closeBrace ||
							ch === CharCode.closeParen
						) {
							depth--;
							if (depth === 0) {
								i++;
								break;
							}
						}
					}
					if (depth !== 0) return false;
					i = skip_whitespace_from(this.input, i);
					if (this.input.charCodeAt(i) !== CharCode.equals) return false;
					const next = this.input.charCodeAt(i + 1);
					return next !== CharCode.equals && next !== CharCode.greaterThan;
				}

				if (
					!this.#isIdentifierChar(first) ||
					(first >= CharCode.digit0 && first <= CharCode.digit9)
				) {
					return false;
				}

				const word_start = index;
				index++;
				while (this.#isIdentifierChar(this.input.charCodeAt(index))) {
					index++;
				}
				const word = this.input.slice(word_start, index);
				if (
					word === 'const' ||
					word === 'let' ||
					word === 'var' ||
					word === 'function' ||
					word === 'class' ||
					word === 'if' ||
					word === 'for' ||
					word === 'switch' ||
					word === 'try' ||
					word === 'throw'
				) {
					return true;
				}

				index = skip_whitespace_from(this.input, index);
				if (this.input.charCodeAt(index) !== CharCode.equals) return false;
				const next = this.input.charCodeAt(index + 1);
				return next !== CharCode.equals && next !== CharCode.greaterThan;
			}

			#switchCaseLabelStart(index = this.start) {
				while (index < this.input.length) {
					const ch = this.input.charCodeAt(index);
					if (
						ch !== CharCode.space &&
						ch !== CharCode.tab &&
						ch !== CharCode.lineFeed &&
						ch !== CharCode.carriageReturn
					) {
						break;
					}
					index++;
				}
				if (!this.#isLineStartPosition(index)) return -1;
				if (this.input.charCodeAt(index) !== CharCode.at) return -1;
				index++;
				if (
					this.input.slice(index, index + 4) === 'case' &&
					!this.#isIdentifierChar(this.input.charCodeAt(index + 4))
				) {
					return index;
				}
				if (
					this.input.slice(index, index + 7) === 'default' &&
					!this.#isIdentifierChar(this.input.charCodeAt(index + 7))
				) {
					return index;
				}
				return -1;
			}

			#rewindToSwitchCaseLabel() {
				const start = this.#switchCaseLabelStart();
				if (start === -1) return false;
				while (this.curContext() === tstc.tc_expr) {
					this.#popContext();
				}
				this.pos = start;
				this.start = start;
				this.startLoc = get_line_info(this, start);
				this.exprAllowed = true;
				this.#suppressTemplateRawTextToken = true;
				this.next();
				return true;
			}

			/**
			 * @param {number} index
			 */
			#switchCaseBoundaryStart(index) {
				if (!this.#isLineStartPosition(index)) return -1;
				let wordStart = index;
				while (wordStart < this.input.length) {
					const ch = this.input.charCodeAt(wordStart);
					if (ch !== CharCode.space && ch !== CharCode.tab) break;
					wordStart++;
				}

				const ch = this.input.charCodeAt(wordStart);
				if (ch === CharCode.closeBrace) return index;
				if (ch === CharCode.at) {
					const keywordStart = wordStart + 1;
					if (
						this.input.slice(keywordStart, keywordStart + 4) === 'case' &&
						!this.#isIdentifierChar(this.input.charCodeAt(keywordStart + 4))
					) {
						return index;
					}

					if (
						this.input.slice(keywordStart, keywordStart + 7) === 'default' &&
						!this.#isIdentifierChar(this.input.charCodeAt(keywordStart + 7))
					) {
						return index;
					}
				}

				for (const keyword of ['break', 'continue', 'return', 'throw']) {
					if (
						this.input.slice(wordStart, wordStart + keyword.length) === keyword &&
						!this.#isIdentifierChar(this.input.charCodeAt(wordStart + keyword.length))
					) {
						return index;
					}
				}

				return -1;
			}

			/**
			 * @param {number} ch
			 */
			#isIdentifierChar(ch) {
				return (
					(ch >= CharCode.uppercaseA && ch <= CharCode.uppercaseZ) ||
					(ch >= CharCode.lowercaseA && ch <= CharCode.lowercaseZ) ||
					(ch >= CharCode.digit0 && ch <= CharCode.digit9) ||
					ch === CharCode.underscore ||
					ch === CharCode.dollar
				);
			}

			/**
			 * @param {number} ch
			 */
			#canPrecedeTypeArgumentList(ch) {
				return this.#isIdentifierChar(ch) || ch === CharCode.closeParen;
			}

			/** @this {TSRXParser & Parse.Parser} */
			#parseJSXSwitchCaseRawText() {
				const start = this.start;
				let index = start;
				let found_boundary = false;
				while (index < this.input.length) {
					const boundary = this.#switchCaseBoundaryStart(index);
					if (boundary !== -1) {
						index = boundary;
						found_boundary = true;
						break;
					}

					const ch = this.input.charCodeAt(index);
					if (
						ch === CharCode.lessThan ||
						ch === CharCode.openBrace ||
						ch === CharCode.closeBrace ||
						ch === CharCode.at
					) {
						break;
					}
					index++;
				}

				const endLoc = get_line_info(this, index);
				const node = /** @type {ESTreeJSX.JSXText} */ (this.startNodeAt(start, this.startLoc));
				node.raw = this.input.slice(start, index);
				node.value = this.#readJSXTextValue(start, index);

				if (node.raw.match(regex_newline_characters)) {
					this.curLine = endLoc.line;
					this.lineStart = index - endLoc.column;
				}
				this.pos = index;
				if (found_boundary) {
					this.#filterTemplateScriptContexts();
					if (this.curContext() !== b_stat) {
						this.context.push(b_stat);
					}
					this.exprAllowed = true;
					this.#suppressTemplateRawTextToken = true;
				}
				this.next();

				return this.finishNodeAt(node, 'JSXText', index, endLoc);
			}

			/**
			 * @param {boolean} [allow_inside_expression_container] When set, do not bail
			 *   purely because we are inside a `{ … }` expression container. A JSX
			 *   element nested in a container (e.g. `{<div>   a</div>}`) is still a
			 *   template-mode element whose text children are raw JSX text; the rest of
			 *   the directive/comment/boundary checks below still apply, so a directive
			 *   body inside an expression container is correctly excluded.
			 * @param {boolean} [ignore_directive_start] Skip the directive-start bail —
			 *   used to ask whether the position is template text APART from starting a
			 *   directive, so whitespace directly before the directive can be kept. Also
			 *   skips the value-position (`#templateScriptParsingDepth`) and `@switch`
			 *   (JS switch label) bails: those describe the surrounding construct, not
			 *   this position, and significant whitespace between template siblings must
			 *   not depend on which construct the template sits in.
			 * @param {boolean} [after_text] The position is in a run of text already
			 *   read, so a `/>` there is text, not the end of a tag.
			 */
			#shouldReadTemplateRawTextToken(
				allow_inside_expression_container = false,
				ignore_directive_start = false,
				after_text = false,
			) {
				if (
					this.#closingNativeTemplateNode ||
					// A type is never text. acorn-typescript reads type arguments with
					// the context stack emptied (`tsInNoContext`), so without this a tag's
					// `<T, U>` read as text after `T`.
					this.inType ||
					this.#readingJSXControlFlowDirectiveKeyword ||
					(!allow_inside_expression_container && this.#jsxExpressionContainerDepth > 0)
				) {
					return false;
				}
				const current_context_token = this.curContext()?.token;
				if (current_context_token === '<tag' || current_context_token === '</tag') {
					return false;
				}
				const current_template_node = this.#currentNativeTemplateNode();
				if (!current_template_node || this.#readingHeaderStartedAfter(current_template_node)) {
					return false;
				}
				// Code that started after the innermost element, a setup statement, isn't
				// its text. An element opened in that code reads its own children as text
				// (`const a = <b> 1</b>;` in a `@{ … }` body).
				const element_start = this.#elementStart(current_template_node);
				if (
					this.#parsingJSXSwitchCaseScriptStatementDepth > element_start.switchCaseScriptDepth ||
					(!ignore_directive_start &&
						(this.#templateScriptParsingDepth > element_start.scriptDepth ||
							this.#insideSwitchStartedAfter(current_template_node) ||
							this.#isJSXControlFlowDirectiveAt(this.pos)))
				) {
					return false;
				}
				// Inside an expression container (only reachable with
				// `allow_inside_expression_container`), raw text belongs to an element
				// opened inside the container. When the innermost native template element
				// sits below the container's path baseline we are at the container's own
				// expression level — e.g. after `(<Outer>…</Outer>)` in
				// `{cond ? (<Outer>…</Outer>) : null}` — and the following characters are
				// JS tokens, not template text.
				if (this.#jsxExpressionContainerDepth > 0 && !this.#openingNativeTemplateNode) {
					const path_baseline = this.#containerPathBaseline();
					let inside_container = false;
					for (let i = this.#path.length - 1; i >= path_baseline; i--) {
						if (this.#isNativeTemplateNode(this.#path[i])) {
							inside_container = true;
							break;
						}
					}
					if (!inside_container) {
						return false;
					}
				}
				if (this.#isTemplateLineCommentStart(this.pos)) {
					return false;
				}
				if (this.#switchCaseLabelStart(this.pos) !== -1) {
					return false;
				}
				if (this.input.charCodeAt(this.pos - 1) === CharCode.lessThan) {
					return false;
				}
				if (
					this.input.charCodeAt(this.pos - 1) === CharCode.slash &&
					this.input.charCodeAt(this.pos - 2) === CharCode.lessThan
				) {
					return false;
				}
				if (
					!after_text &&
					this.input.charCodeAt(this.pos) === CharCode.slash &&
					this.input.charCodeAt(this.pos + 1) === CharCode.greaterThan
				) {
					return false;
				}
				if (
					this.input.charCodeAt(this.pos) === CharCode.greaterThan &&
					this.input.charCodeAt(this.pos - 1) === CharCode.slash &&
					this.input.charCodeAt(this.pos - 2) === CharCode.lessThan
				) {
					return false;
				}
				// Just past a self-closing tag's `/>`: that element has no body, so any
				// following raw text belongs to an enclosing template, not to it. With no
				// enclosing template (e.g. a top-level `return <div />`), or one opened
				// before the directive header the element is in (`@for (…; key <b />)`),
				// the trailing text is plain JS and must not be read as template raw text.
				// Inter-token whitespace has already advanced `pos`; `lastTokEnd` still
				// identifies the consumed `>`, which whitespace or a comment can separate
				// from the `/` (`<div / >`).
				const opening = this.#openingNativeTemplateNode;
				if (
					opening &&
					current_template_node === opening &&
					opening.type !== 'JSXFragment' &&
					opening.openingElement?.selfClosing &&
					this.input.charCodeAt(this.lastTokEnd - 1) === CharCode.greaterThan
				) {
					const enclosing = this.#path.findLast(
						(node) => node !== opening && this.#isNativeTemplateNode(node),
					);
					if (!enclosing || this.#readingHeaderStartedAfter(enclosing)) {
						return false;
					}
					return true;
				}
				return true;
			}

			/**
			 * At a raw-text bail boundary in `jsx_readToken`, decides whether the
			 * accumulated run is template text that must be finished as a jsxText
			 * token rather than silently discarded by the token-start reset. True
			 * when the run contains non-whitespace (whitespace accumulates without
			 * consulting the raw-text gate, so a whitespace-only run can be plain JS
			 * layout — a newline before a `return`, indentation before `: null`), or
			 * when it is significant whitespace directly before a directive in an
			 * open template element (`<><a /> @for (…) { … }</>`).
			 * @param {string} accumulated
			 */
			#shouldFinishAccumulatedTemplateText(accumulated) {
				if (!accumulated) return false;
				if (regex_not_whitespace.test(accumulated)) return true;
				return (
					this.#isJSXControlFlowDirectiveAt(this.pos) &&
					this.#shouldReadTemplateRawTextToken(true, true)
				);
			}

			#readTemplateRawTextToken() {
				const start = this.pos;
				const index = this.#templateRawTextEnd(start, this.#insideScriptJSXElement());

				const endLoc = get_line_info(this, index);
				const value = this.input.slice(start, index);
				this.curLine = endLoc.line;
				this.lineStart = index - endLoc.column;
				this.pos = index;
				return this.finishToken(tstt.jsxText, value);
			}

			/**
			 * A `//` is a comment when whitespace comes right before it, it starts a
			 * line, or — given `run_start`, the position where the current text run
			 * began (right after a tag, an expression container, a code block, or a
			 * directive's block) — it starts the run. A `//` that touches other text
			 * or a block comment is text: `https://…`, `a//b`, and `/* a *\/// b`.
			 * The comment runs to the end of the line, a closing tag on it included.
			 * @param {number} index
			 * @param {number} [run_start]
			 */
			#isTemplateLineCommentStart(index, run_start = -1) {
				if (
					this.input.charCodeAt(index) !== CharCode.slash ||
					this.input.charCodeAt(index + 1) !== CharCode.slash
				) {
					return false;
				}
				if (this.#isLineStartPosition(index)) return true;
				if (index === run_start) return true;
				const before = this.input.charCodeAt(index - 1);
				return (
					before === CharCode.space ||
					before === CharCode.tab ||
					before === CharCode.lineFeed ||
					before === CharCode.carriageReturn
				);
			}

			/**
			 * Unlike `//` (which is only a comment at line-start so inline text like
			 * `https://…` stays text), `/*` starts a comment anywhere in template
			 * text, matching `jsx_readToken`.
			 * @param {number} index
			 */
			#isTemplateBlockCommentStart(index) {
				return (
					this.input.charCodeAt(index) === CharCode.slash &&
					this.input.charCodeAt(index + 1) === CharCode.asterisk
				);
			}

			/**
			 * @param {number} start
			 * @param {boolean} comments_are_text Whether a comment is part of the text
			 *   (see `#insideScriptJSXElement`) instead of ending it.
			 */
			#templateRawTextEnd(start, comments_are_text) {
				let index = start;
				while (index < this.input.length) {
					const ch = this.input.charCodeAt(index);
					if (
						(ch === CharCode.lessThan && can_start_tag_after_lt(this.input, index)) ||
						ch === CharCode.openBrace ||
						ch === CharCode.closeBrace ||
						this.#isJSXControlFlowDirectiveAt(index) ||
						(!comments_are_text &&
							(this.#isTemplateLineCommentStart(index, start) ||
								this.#isTemplateBlockCommentStart(index)))
					) {
						break;
					}
					index++;
				}
				return index;
			}

			/**
			 * The `@` and the keyword touch, but after the keyword (and after the
			 * `await` of `@for await`) the header is code, where a comment is
			 * whitespace: a block comment before the `{` of `@try` or the `(` of
			 * `@if`, or `@if // c` with the `(` on the next line.
			 * @param {number} index
			 */
			#isJSXControlFlowDirectiveAt(index) {
				if (this.input.charCodeAt(index) !== CharCode.at) return false;

				let cursor = index + 1;
				if (!this.#isIdentifierChar(this.input.charCodeAt(cursor))) return false;

				const word_start = cursor;
				cursor++;
				while (this.#isIdentifierChar(this.input.charCodeAt(cursor))) {
					cursor++;
				}

				const word = this.input.slice(word_start, cursor);
				const next_token_start = skip_space_and_comments_from(this.input, cursor);
				if (next_token_start === -1) return false;
				const next = this.input.charCodeAt(next_token_start);
				if (this.#isIdentifierChar(this.input.charCodeAt(cursor))) {
					return false;
				}
				if (word === 'try') {
					return next === CharCode.openBrace;
				}
				if (word === 'for') {
					if (next === CharCode.openParen) return true;
					if (
						this.input.slice(next_token_start, next_token_start + 5) === 'await' &&
						!this.#isIdentifierChar(this.input.charCodeAt(next_token_start + 5))
					) {
						const after_await = skip_space_and_comments_from(this.input, next_token_start + 5);
						return after_await !== -1 && this.input.charCodeAt(after_await) === CharCode.openParen;
					}
					return false;
				}
				return (word === 'if' || word === 'switch') && next === CharCode.openParen;
			}

			#isJSXControlFlowDirectiveStart() {
				return this.#isJSXControlFlowDirectiveAt(this.start);
			}

			/**
			 * `@{ … }` code block: an `@` immediately followed by `{` at child/body
			 * position. This is the marker that switches a body from plain JSX to a JS
			 * code block (§2). Whitespace between `@` and `{` is not allowed — they must
			 * be adjacent so it can never be confused with an `@directive` or a literal
			 * `@` followed by an expression container.
			 * @param {number} index
			 */
			#isCodeBlockStart(index) {
				return (
					this.input.charCodeAt(index) === CharCode.at &&
					this.input.charCodeAt(index + 1) === CharCode.openBrace
				);
			}

			/**
			 * True when the body position starting at `this.start` opens a `@{ … }`
			 * code block, skipping leading whitespace.
			 */
			#atCodeBlockStart() {
				const index = skip_whitespace_from(this.input, this.start);
				return this.#isCodeBlockStart(index);
			}

			/**
			 * Inside a code block (`@{ … }` or a directive's `{ }`), decides whether the
			 * next thing is the single bare render node (`<tag …>`, `<>…</>`, or an
			 * `@if`/`@for`/`@switch`/`@try` directive) rather than a setup statement.
			 *
			 * Render output that begins with `<` is recognized by the tokenizer
			 * (`getTokenFromCode`): it emits `jsxTagStart` for a `<` that opens a tag — at
			 * the start of a line, or in an expression position such as after `;`/`{`/`=>` —
			 * which the `jsxTagStart` fast path below covers. The char-based fallback for a
			 * raw `<` therefore only treats it as render output when the tag starts its own
			 * line or follows a `;`, `{`, or `}` on the same line (so one-liners such as
			 * `@{ const foo = 1; <>{foo}</> }` work, and `@{ <Foo extends bar /> }`, whose
			 * `<` the tokenizer reads as a generic arrow's by TypeScript's rule for an
			 * expression). A `<` the tokenizer left as a
			 * relational operator while trailing a value on the same line is the comparison
			 * it looks like (`aaa <b` is `aaa < b`, never a `<b>` tag), so it stays setup
			 * code rather than being mistaken for render output.
			 */
			#atRenderNodeStart() {
				if (this.type === tstt.jsxTagStart) return true;
				const index = skip_whitespace_from(this.input, this.start);
				const ch = this.input.charCodeAt(index);
				if (ch === CharCode.lessThan) {
					if (this.input.charCodeAt(index + 1) === CharCode.slash) return false;
					const tagLike = can_start_tag_after_lt(this.input, index);
					const previous = this.#previousNonSpaceTabCommentIndex(index);
					const before = previous >= 0 ? this.input.charCodeAt(previous) : -1;
					const afterStatement =
						before === CharCode.semicolon ||
						before === CharCode.openBrace ||
						before === CharCode.closeBrace;
					return tagLike && (this.#isLineStartPosition(index) || afterStatement);
				}
				return this.#isCodeBlockStart(index) || this.#isJSXControlFlowDirectiveAt(index);
			}

			/**
			 * Parse one setup statement inside a code block as ordinary TS, with the
			 * native-template path hidden so `<` reads as a relational/type operator
			 * (`value < limit`, `foo<T>()`) rather than a JSX tag, and any JSX value
			 * (`const x = <div/>`) parses as a plain JSX expression.
			 */
			#parseCodeBlockSetupStatement() {
				const previous_context = this.context;
				const at_template_literal = this.type === tt.backQuote;
				// The statement's first token is already read, and a `(`, `{`, `function`,
				// or `class` has pushed its own context. The statement context goes under
				// it, so the token that closes it (`)` of `(a) / b`) pops its own context.
				const first_token_context_depth =
					previous_context.length - this.#currentTokenContextCount();
				if (at_template_literal) {
					if (this.curContext() !== q_tmpl) {
						this.context.push(q_tmpl);
					}
				} else {
					this.context = previous_context
						.slice(0, first_token_context_depth)
						.filter(
							(context) =>
								context !== tstc.tc_expr && context !== tstc.tc_oTag && context !== tstc.tc_cTag,
						);
					if (this.curContext() !== b_stat) {
						this.context.push(b_stat);
					}
					this.context.push(...previous_context.slice(first_token_context_depth));
				}
				const previous_path = this.#path;
				this.#path = [];
				this.#templateScriptParsingDepth++;
				let node;
				try {
					if (this.type === tstt.jsxText || this.type === tstt.jsxName) {
						// Read as template text; re-read it as the code token that starts a
						// statement. Only this re-read gets `exprAllowed`: for a token already
						// read as code, it decides how the token after it reads.
						const loc = get_line_info(this, this.start);
						this.pos = this.start;
						this.curLine = loc.line;
						this.lineStart = this.start - loc.column;
						this.exprAllowed = true;
						this.nextToken();
					}
					node = this.parseStatement(null);
				} finally {
					this.#templateScriptParsingDepth--;
					this.#path = previous_path;
					if (!at_template_literal) {
						// The token after the statement is already read too: keep the
						// contexts it pushed (the `(` that starts the next statement).
						const next_token_contexts = this.context.slice(
							this.context.length - this.#currentTokenContextCount(),
						);
						this.context = previous_context.slice(0, first_token_context_depth);
						this.context.push(...next_token_contexts);
					}
				}
				if (this.curContext() === tstc.tc_expr) {
					this.#popContext();
				}
				return node;
			}

			/**
			 * Whether the parser is reading a setup statement of a template's code
			 * block, directive body, or `@case` arm.
			 */
			#readingTemplateSetupStatement() {
				return (
					this.#templateScriptParsingDepth > 0 || this.#parsingJSXSwitchCaseScriptStatementDepth > 0
				);
			}

			/**
			 * Re-read the `<` at `index`, where a template's render node or child
			 * starts, so its `jsxTagStart` pushes the opening-tag contexts in place
			 * of the ones it pushed when it was first read. A tag starts there, so
			 * the generic-arrow rule that may have read it as a `<` operator
			 * (`<Foo extends bar />`) doesn't apply.
			 * @param {number} index
			 */
			#rereadAsTagStart(index) {
				this.#truncateContext(this.context.length - this.#currentTokenContextCount());
				this.pos = index;
				this.exprAllowed = true;
				this.#rereadingTagStart = true;
				try {
					this.next();
				} finally {
					this.#rereadingTagStart = false;
				}
			}

			/**
			 * Parse the single bare render node of a code block — a JSX element/fragment
			 * (parsed as a native TSRX element so its own body may again be plain JSX or
			 * a nested `@{ … }`) or an `@if`/`@for`/`@switch`/`@try` directive.
			 * @returns {AST.TSRXRenderOutput}
			 */
			#parseCodeBlockRenderNode() {
				const at_index = skip_whitespace_from(this.input, this.start);
				// Reposition onto the render token so it re-tokenizes in a clean context
				// (a preceding setup statement's context restore can strip the JSX tag
				// contexts the trailing `<`/`@` token first pushed).
				if (this.start !== at_index) {
					const loc = get_line_info(this, at_index);
					this.pos = at_index;
					this.start = at_index;
					this.startLoc = new acorn.Position(loc.line, loc.column);
					this.curLine = loc.line;
					this.lineStart = at_index - loc.column;
				}

				if (this.#isCodeBlockStart(at_index)) {
					return this.#parseCodeBlock();
				}

				if (this.#isJSXControlFlowDirectiveAt(at_index)) {
					return this.#parseJSXControlFlowExpression();
				}

				this.#rereadAsTagStart(at_index);
				if (this.type !== tstt.jsxTagStart) {
					this.unexpected();
				}
				this.next();
				if (this.value === '/' || this.type === tt.slash) {
					this.unexpected();
				}
				const node = this.parseElement();
				if (!node) {
					this.unexpected();
				}
				if (this.curContext() === tstc.tc_expr) {
					this.#popContext();
				}
				return node;
			}

			/**
			 * Shared `Statement* RenderOutput?` grammar for the body of a `@{ … }` code
			 * block and the `{ }` of an `@if`/`@for`/`@switch`/`@try` directive (§2
			 * rules 4–8). Fills `flat` with the setup statements followed by at most one
			 * trailing render node. Leaves the tokenizer positioned at the closing `}`.
			 * @param {AST.Node[]} flat
			 */
			#parseCodeBlockBody(flat) {
				// Every target runs a template body in a function of its own, apart
				// from a returned code-only block or a code-only block in a returned
				// fragment (see `#checkInlinedCodeBlockLabels`), so a label in it may
				// reuse the name of one outside it, as in a nested function. A `break`
				// or `continue` can still name a label outside, for the transform to
				// report.
				const outer_label_floor = this.#labelFloor;
				this.#labelFloor = {
					labels: this.labels,
					length: this.labels.length,
					varScope: this.currentVarScope(),
				};
				try {
					this.#parseCodeBlockBodyStatements(flat);
				} finally {
					this.#labelFloor = outer_label_floor;
				}
			}

			/**
			 * @param {AST.Node[]} flat
			 */
			#parseCodeBlockBodyStatements(flat) {
				/** @type {AST.Node | null} */
				let last_render = null;
				while (this.type !== tt.braceR && this.type !== tt.eof) {
					// A bare `;` is an empty statement carrying no meaning. JSX render
					// output does not consume a trailing `;`, so one written after the
					// render node (`<>…</>;`) would otherwise parse as a statement and
					// trip the "statements cannot follow the rendered output" rule. Skip
					// stray semicolons silently here; prettier strips them on format.
					if (this.type === tt.semi) {
						this.next();
						continue;
					}
					if (this.#atRenderNodeStart()) {
						const render_node = this.#parseCodeBlockRenderNode();
						if (last_render) {
							this.#report_recoverable_error_range(
								/** @type {number} */ (render_node.start),
								/** @type {number} */ (render_node.end),
								TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT,
							);
							mark_misplaced_output(last_render);
						}
						flat.push(render_node);
						last_render = render_node;
						continue;
					}
					const statement = this.#parseCodeBlockSetupStatement();
					// A token that starts no statement, as a `;` (see `#checkStatementStart`).
					if (statement && skipped_statement_starts.has(statement)) continue;
					if (statement) {
						if (last_render) {
							// A statement after the rendered output: code must come first.
							this.#report_recoverable_error_range(
								/** @type {number} */ (statement.start),
								/** @type {number} */ (statement.end),
								TSRX_ERRORS.CODE_BLOCK_STATEMENT_AFTER_OUTPUT,
							);
							mark_misplaced_output(last_render);
						}
						flat.push(statement);
					}
				}
			}

			/**
			 * Parse an explicit `@{ … }` code block (`this.start` at `@`). Returns a
			 * `JSXCodeBlock` whose `body` holds the setup statements and `render` the
			 * single optional render output (§9).
			 */
			#parseCodeBlock({ allowReturnStatements = false, functionBody = false } = {}) {
				const start = this.start;
				const startLoc = this.startLoc;
				const node = /** @type {AST.JSXCodeBlock} */ (this.startNodeAt(start, startLoc));
				node.body = [];
				node.render = null;
				node.metadata = { path: [] };

				// The body parses as JS, so swap the surrounding JSX/template token
				// contexts for a clean statement context and hide the enclosing template
				// from `#path` so the body tokenizes as code (not JSX raw text). Both are
				// restored before the closing `}` is consumed so the following `</tag>`
				// tokenizes against the same template context the body opened in.
				const enclosing_context = this.context;
				const enclosing_path = this.#path;
				const braceStart = start + 1;
				this.context = enclosing_context.filter(
					(context) =>
						context !== tstc.tc_expr && context !== tstc.tc_oTag && context !== tstc.tc_cTag,
				);
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				const braceLoc = get_line_info(this, braceStart);
				this.pos = braceStart;
				this.start = braceStart;
				this.startLoc = new acorn.Position(braceLoc.line, braceLoc.column);
				this.curLine = braceLoc.line;
				this.lineStart = braceStart - braceLoc.column;
				this.exprAllowed = true;
				this.#path = [];
				this.next();
				this.expect(tt.braceL);

				/** @type {AST.Node[]} */
				const flat = [];
				// A function's body shares its scope, as acorn reads a `{ … }` body.
				if (!functionBody) this.enterScope(0);
				try {
					this.#parseCodeBlockBody(flat);
				} finally {
					if (!functionBody) this.exitScope();
					this.#path = enclosing_path;
				}
				// The body stops at the end of the input too.
				if (this.type !== tt.braceR) {
					this.#raiseClosingBraceExpected();
				}

				const last = flat[flat.length - 1];
				if (is_tsrx_render_output_node(last)) {
					node.render = last;
					node.body = /** @type {AST.Statement[]} */ (flat.slice(0, -1));
				} else {
					node.body = /** @type {AST.Statement[]} */ (flat);
				}
				if (!allowReturnStatements) {
					this.#report_invalid_template_return_statements(node.body);
				}

				// Restore the enclosing template context, then consume `}` and read the
				// following token (typically the parent's `</tag>`) against it. Finish the
				// node after the `}` so its range spans the whole `@{ … }` (this is what
				// lets trailing comments before `}` attach to the block, not the parent's
				// closing tag).
				const brace_close_end = this.end;
				const brace_close_end_loc = this.endLoc;
				this.context = enclosing_context;
				this.next();
				this.finishNodeAt(node, 'JSXCodeBlock', brace_close_end, brace_close_end_loc);
				return node;
			}

			/**
			 * At-sign constructs are expressions (§6a, §2 rule 9): code blocks and the
			 * if/for/switch/try directive forms may be returned, assigned, or passed
			 * anywhere an expression is expected. Only code blocks and the four reserved
			 * control-flow keywords are intercepted; any other at-sign form, such as a
			 * decorated class expression, falls through so decorators keep working.
			 * @type {Parse.Parser['parseExprAtom']}
			 */
			parseExprAtom(refDestructuringErrors, forInit, forNew) {
				// A token already consumed as JSX text (a script-mode element child) must
				// stay text even when it happens to begin at an `@` — otherwise whether
				// `@if` parses as a directive would depend on leading whitespace.
				if (this.input.charCodeAt(this.start) === CharCode.at && this.type !== tstt.jsxText) {
					if (this.#isCodeBlockStart(this.start)) {
						return this.#parseCodeBlock();
					}
					if (this.#isJSXControlFlowDirectiveAt(this.start)) {
						return this.#parseJSXControlFlowValue();
					}
				}
				if (
					this.type === tt.name &&
					this.value === 'async' &&
					!this.containsEsc &&
					this.potentialArrowAt === this.start &&
					!this.#lineBreakAfter(this.end)
				) {
					const atom = this.#parseAsyncBeforeWord(refDestructuringErrors, forInit, forNew);
					if (atom) return atom;
				}
				if (
					this.type === tt.name &&
					FUNCTION_MODIFIERS.includes(/** @type {FunctionModifier} */ (this.value)) &&
					this.#functionModifiers &&
					!this.containsEsc &&
					this.potentialArrowAt === this.start
				) {
					const arrow = this.#parseModifiedArrow(forInit);
					if (arrow) return arrow;
				}
				return super.parseExprAtom(refDestructuringErrors, forInit, forNew);
			}

			/**
			 * The arrow function that the modifiers from `first` on modify, when
			 * `readWord` read the first as a name: the current token, or after the
			 * `async` that is (`async impure (…) => …`, out of order), where an
			 * assignment expression starts (`potentialArrowAt`). The text scan leaves
			 * an arrow function with a return type to it (`impure (x): T => x`, see
			 * `is_arrow_head`), and misses the `=>` that a bracket or quote in a
			 * regular expression or JSX text in the parameters hides
			 * (`impure (re = /\)/) => re`). The parser reads them here instead, on
			 * from the `(` or `<` after the modifiers, which it notes as `readWord`
			 * does, and reports after `async` as `#checkModifierAfterWord` does once
			 * the arrow function is read. `null` when no arrow function starts there,
			 * as in `impure (x)`, or, after `?` or `case`, one with a return type,
			 * where `(a): b` is the operand before the `:`.
			 * @param {Parameters<Parse.Parser['parseExprAtom']>[1]} forInit
			 * @param {number} [first] Where the first modifier starts
			 * @returns {AST.ArrowFunctionExpression | null}
			 */
			#parseModifiedArrow(forInit, first = this.start) {
				const start = this.start;
				const after_async = first !== start;
				/** @type {Array<{ modifier: FunctionModifier, at: number }>} */
				const words = [];
				let target = first;
				for (
					let modifier = function_modifier_at(this.input, target);
					modifier !== null;
					modifier = target === -1 ? null : function_modifier_at(this.input, target)
				) {
					words.push({ modifier, at: target });
					target = skip_inline_space_and_comments_from(this.input, target + modifier.length);
				}
				const ch = target === -1 ? -1 : this.input.charCodeAt(target);
				if (words.length === 0 || (ch !== CharCode.openParen && ch !== CharCode.lessThan)) {
					return null;
				}
				const colon_ends_operand = this.preToken === tt.question || this.preToken === tt._case;
				const result = this.tryParse((abort) => {
					for (const [i, { modifier, at }] of words.entries()) {
						// `#noteFunctionModifier` locates the first modifier at `pos`.
						this.pos = at;
						this.#noteFunctionModifier(modifier, at, words[i + 1]?.at ?? target, after_async);
					}
					this.pos = target;
					if (!after_async) {
						// The token before the modifiers, which an expression can follow.
						this.type = /** @type {Parse.TokenType} */ (this.preToken);
						this.value = this.preValue;
						this.exprAllowed = true;
						this.nextToken();
					}
					// After `async`, the current token, the next one is read at `target`.
					const node = this.parseMaybeAssign(forInit);
					if (
						node.type !== 'ArrowFunctionExpression' ||
						node.start !== start ||
						(colon_ends_operand && node.returnType)
					) {
						abort();
					}
					return /** @type {AST.ArrowFunctionExpression} */ (node);
				});
				if (result.aborted || result.thrown) return null;
				for (const { modifier, at } of after_async ? words : []) {
					const errors = this.#errors;
					const length = errors?.length ?? 0;
					this.#raiseCheckerError(
						at,
						modifier_after_word_error(modifier, 'async'),
						at + modifier.length,
					);
					// Among the errors in the arrow function, which were read first.
					if (errors && errors.length > length) this.#placeLateError(errors, length);
				}
				return result.node;
			}

			// UPSTREAM(sveltejs/acorn-typescript#175): remove once a release includes the fix
			/**
			 * `async` before a word on its line, where an arrow function can start: a
			 * TypeScript word and then `=>` on its line are an async arrow function's
			 * parameter (`async type => type`), and before any other word without a
			 * `=>` after it on its line `async` is a name, as in TypeScript
			 * (`isUnParenthesizedAsyncArrowFunctionWorker`): `as` or `satisfies` is
			 * an operator on it (`async as T`), and another word is a missing `;`
			 * after it (`async foo;`, TS1434 `Unexpected keyword or identifier.`, see
			 * `semicolon`). acorn-typescript took the parameter only from a name
			 * token, and any name token for one, so the first failed at the word and
			 * the others at the token after it (`Unexpected token`). `undefined` for
			 * any other word, which acorn-typescript reads.
			 * @param {Parameters<Parse.Parser['parseExprAtom']>[0]} refDestructuringErrors
			 * @param {Parameters<Parse.Parser['parseExprAtom']>[1]} forInit
			 * @param {Parameters<Parse.Parser['parseExprAtom']>[2]} forNew
			 */
			#parseAsyncBeforeWord(refDestructuringErrors, forInit, forNew) {
				const word = this.lookahead();
				// Not past a token that isn't a word, which could start a template.
				if (!Parser.acornTypeScript.tokenIsIdentifier(word.type)) return undefined;
				if (word.type === tt.name && this.#functionModifiers) {
					const arrow = this.#parseModifiedArrow(forInit, word.start);
					if (arrow) return arrow;
				}
				const after = this.lookahead(2);
				if (
					word.type !== tt.name &&
					word.type !== tstt.enum &&
					Parser.acornTypeScript.tokenIsIdentifier(word.type) &&
					after.type === tt.arrow &&
					!this.#lineBreakAfter(word.end)
				) {
					const node = this.startNode();
					this.next(); // `async`
					const parameter = this.parseIdent(false);
					this.expect(tt.arrow);
					return this.parseArrowExpression(node, [parameter], true, forInit);
				}
				if (
					word.type === tt.name &&
					(after.type !== tt.arrow || this.#lineBreakAfter(word.end)) &&
					// acorn's own reading of `for (async of …)`.
					!(forInit && word.value === 'of')
				) {
					// acorn-typescript reads an async arrow function only where one can
					// start (`potentialArrowAt`).
					const potential_arrow_at = this.potentialArrowAt;
					this.potentialArrowAt = -1;
					try {
						return super.parseExprAtom(refDestructuringErrors, forInit, forNew);
					} finally {
						this.potentialArrowAt = potential_arrow_at;
					}
				}
				return undefined;
			}

			/**
			 * A directive in expression position: in parentheses (`(@if … {}) / 2`),
			 * an argument, a property value, or a template literal's `${ }`. The
			 * directive reads its keyword, header and bodies with a statement context
			 * on top of the stack, and pushes one when the enclosing `(`, `{` or `${`
			 * context is on top instead. The token after the directive's last `}` is
			 * read before the directive returns, with that statement context still
			 * there, so a `)` or `}` pops it in place of its own context. What follows
			 * then reads in the wrong mode: a `/` as a regular expression, a `<` as a
			 * tag, the rest of a template literal as code (#1217). Put the enclosing
			 * stack back and read that token again.
			 *
			 * In brackets opened in the statement being read (`(`, `[`, `{` or `${`),
			 * the statement can't end right after the directive, so the token after
			 * it is an operator, as after an element: `(a = @if (c) {} / 2) => a`,
			 * `foo(@if (c) {} < y)`, `[@if (c) {} / 2]`. Elsewhere a semicolon can be
			 * inserted after the directive, and a `/` or `<` on the next line starts
			 * the next statement (`const x = @if (c) { <b /> }\n/re/.test(s);`), so
			 * that token is read as the start of an expression, as after a block.
			 * @returns {AST.JSXTemplateDirective}
			 */
			#parseJSXControlFlowValue() {
				const enclosing_context = this.context;
				const in_brackets =
					enclosing_context.length > this.#statementContextDepth ||
					this.#openBrackets > this.#statementOpenBrackets;
				// The directive filters the stack before it checks the top, and filtering
				// again changes nothing.
				this.#filterTemplateScriptContexts();
				const pushes_statement_context = this.curContext() !== b_stat;
				const outer_bracketed_directive_depth = this.#bracketedDirectiveDepth;
				this.#bracketedDirectiveDepth = in_brackets
					? this.context.length + (pushes_statement_context ? 1 : 0)
					: -1;
				let node;
				try {
					node = this.#parseJSXControlFlowExpression();
				} finally {
					this.#bracketedDirectiveDepth = outer_bracketed_directive_depth;
				}
				if (pushes_statement_context) {
					const loc = get_line_info(this, this.start);
					this.context = enclosing_context;
					this.pos = this.start;
					this.curLine = loc.line;
					this.lineStart = this.start - loc.column;
					// As it was read, after the `}`.
					this.type = tt.braceR;
					this.exprAllowed = !in_brackets;
					const previous_reading_header = this.#readingJSXControlFlowHeader;
					this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
					try {
						this.nextToken();
					} finally {
						this.#readingJSXControlFlowHeader = previous_reading_header;
					}
				}
				return node;
			}

			/**
			 * `yield` takes an argument that starts with `@`, like any other
			 * expression: `yield @{ … }`, `yield @if (…) { … }`, or a decorated class.
			 * TypeScript reads `@` as the start of an expression, but acorn-typescript's
			 * `parseYield` reads an argument only when the next token has
			 * `startsExpr`, which its `@` token doesn't, so it ended the `yield`
			 * before the `@`. A line break after `yield` still ends it.
			 * @type {Parse.Parser['parseYield']}
			 */
			parseYield(forInit) {
				// UPSTREAM(sveltejs/acorn-typescript#128): remove once a release includes the fix
				const next = skip_space_and_comments_from(this.input, this.end);
				if (next === -1 || this.input.charCodeAt(next) !== CharCode.at) {
					return super.parseYield(forInit);
				}
				// As acorn records the first `yield` of a function's parameters.
				const parser = /** @type {Parse.Parser} */ (this);
				if (!parser.yieldPos) parser.yieldPos = this.start;
				const node = /** @type {AST.YieldExpression} */ (this.startNode());
				this.next();
				node.delegate = false;
				node.argument = this.canInsertSemicolon() ? null : this.parseMaybeAssign(forInit);
				return this.finishNode(node, 'YieldExpression');
			}

			/**
			 * An element or fragment isn't a left-hand-side expression, as in
			 * TypeScript's TSX parser, and neither is a TSRX value that lays out like
			 * one (`@{ … }`, `@if`, `@for`, `@switch`, `@try`). Unless it's
			 * parenthesized, no call, member access, index, non-null assertion, or
			 * tagged template follows it: a `(`, `[`, or template literal on the next
			 * line starts a new statement, and `<b />.foo` fails at the `.`.
			 * `(<b />).foo` and `(<b />)(x)` are still a member access and a call.
			 *
			 * A class or function expression is one, and takes type arguments right
			 * after its body, as in TypeScript: `class<T> {}<string>` and
			 * `function <T>() {}<string>()`. A `<` after a `}` reads as a tag start
			 * (see `getTokenFromCode`), so read it again as `<` when it's on the same
			 * line. On the next line it still starts an element (the line-start `<`
			 * rule), and a closing tag's `</` stays a tag start.
			 * @type {Parse.Parser['parseSubscripts']}
			 */
			parseSubscripts(base, startPos, startLoc, noCalls, forInit) {
				if (is_tsrx_render_output_node(base) && !base.metadata?.parenthesized) {
					return base;
				}
				if (
					(base.type === 'ClassExpression' || base.type === 'FunctionExpression') &&
					!this.hasPrecedingLineBreak()
				) {
					this.#readTagStartAsTypeArgumentStart();
				}
				return super.parseSubscripts(base, startPos, startLoc, noCalls, forInit);
			}

			/**
			 * Retype a parsed control-flow statement in place as its directive
			 * expression form (`IfStatement` -> `JSXIfExpression`, …), keeping the
			 * original statement type in `statementType`.
			 *
			 * @param {AST.Node} node
			 * @param {AST.JSXTemplateDirective['type']} type
			 * @param {number} start
			 * @param {AST.Position} startLoc
			 * @returns {AST.JSXTemplateDirective}
			 */
			#finishJSXControlFlowExpression(node, type, start, startLoc) {
				node.start = start;
				/** @type {AST.NodeWithLocation} */ (node).loc.start = startLoc;
				node.metadata ??= { path: [] };
				const directive = /** @type {Parse.JSXControlFlowDirectiveSlots} */ (
					/** @type {unknown} */ (node)
				);
				directive.statementType = /** @type {AST.JSXTemplateDirective['statementType']} */ (
					node.type
				);
				directive.type = type;
				return /** @type {AST.JSXTemplateDirective} */ (directive);
			}

			/**
			 * Drop the JSX tokenizer contexts (`tc_expr`/`tc_oTag`/`tc_cTag`) so the
			 * directive header/body tokenizes as JavaScript, while preserving every
			 * context below the innermost open `{ … }` expression container. Those lower
			 * contexts belong to the enclosing markup (the container brace, the element
			 * that holds the `{ … }`, any outer fragment); a plain filter would drop them
			 * too and underflow the context stack when that markup later closes. Outside
			 * any expression container the baseline is 0, so this matches the original
			 * "strip everything" behavior the bare-template path relies on. A directive
			 * puts back what it dropped after its blocks (see `#resumeTemplateChildren`).
			 */
			#filterTemplateScriptContexts() {
				const baseline = this.#expressionContainerContextBaselines.at(-1) ?? 0;
				this.context = this.context.filter(
					(context, index) =>
						index < baseline ||
						(context !== tstc.tc_expr && context !== tstc.tc_oTag && context !== tstc.tc_cTag),
				);
			}

			#parseJSXControlFlowExpression() {
				// What reads the token after one of the directive's blocks (see
				// `#readsTemplateTextAfterBlock`): the directive ends there, so it
				// is read as the code around the directive is.
				const outer_header = this.#directiveOuterHeader;
				const outer_enclosing_context = this.#directiveEnclosingContext;
				this.#directiveOuterHeader = this.#readingJSXControlFlowHeader;
				this.#directiveEnclosingContext = this.context.slice();
				try {
					return this.#readJSXControlFlowExpression();
				} finally {
					this.#directiveOuterHeader = outer_header;
					this.#directiveEnclosingContext = outer_enclosing_context;
				}
			}

			#readJSXControlFlowExpression() {
				const start = this.start;
				const startLoc = this.startLoc;
				const keywordStart = start + 1;
				this.pos = keywordStart;
				this.start = keywordStart;
				this.startLoc = get_line_info(this, keywordStart);
				this.curLine = this.startLoc.line;
				this.lineStart = keywordStart - this.startLoc.column;
				this.#filterTemplateScriptContexts();
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				this.exprAllowed = true;
				this.#readingJSXControlFlowDirectiveKeyword = true;
				try {
					this.nextToken();
				} finally {
					this.#readingJSXControlFlowDirectiveKeyword = false;
				}

				const label = this.type.keyword || this.type.label || this.value;
				if (label === 'if') {
					return this.#finishJSXControlFlowExpression(
						this.#parseTemplateIfStatement(),
						'JSXIfExpression',
						start,
						startLoc,
					);
				}

				if (label === 'for') {
					let node;
					const previous_reading_header = this.#readingJSXControlFlowHeader;
					this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
					this.#readingForDirective = true;
					try {
						node = /** @type {AST.JSXForExpression} */ (
							this.#finishJSXControlFlowExpression(
								this.parseStatement(null),
								'JSXForExpression',
								start,
								startLoc,
							)
						);
					} finally {
						this.#readingJSXControlFlowHeader = previous_reading_header;
					}
					if (node.body?.type !== 'BlockStatement') {
						this.raise(node.body?.start ?? start, TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED);
					}
					if (this.#eatJSXForEmptyKeyword()) {
						if (this.type !== tt.braceL) {
							this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED);
						}
						const emptyKeyword = this.#lastClauseKeywordSpan;
						let empty;
						this.#templateControlFlowBlockDepth++;
						try {
							empty = this.parseBlock();
						} finally {
							this.#templateControlFlowBlockDepth--;
						}
						node.empty = empty;
						node.emptyKeyword = emptyKeyword;
						// `@empty { … }` is part of the `@for` statement, but the node was
						// already finished at the end of the for BODY (the clause is parsed
						// after `#finishJSXControlFlowExpression`, unlike `@else`/`@catch`,
						// which their own `parseStatement` consumes first). Extend it, or
						// every consumer that slices by range — editor mappings, the
						// playground's AST/position tracking, formatters, diagnostics —
						// truncates the statement before its `@empty` clause.
						node.end = empty.end;
						/** @type {AST.NodeWithLocation} */ (node).loc.end =
							/** @type {AST.NodeWithLocation} */ (empty).loc.end;
						if (node.range) node.range[1] = /** @type {number} */ (empty.end);
					} else if (this.#isUnprefixedDirectiveClauseContinuation('empty', ['{'])) {
						this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED('empty', 'for'));
					} else {
						node.empty = null;
					}
					return node;
				}

				if (label === 'switch') {
					return this.#parseJSXSwitchExpression(start, startLoc);
				}

				if (label === 'try') {
					this.#templateControlFlowTryDepth++;
					try {
						return this.#finishJSXControlFlowExpression(
							this.parseStatement(null),
							'JSXTryExpression',
							start,
							startLoc,
						);
					} finally {
						this.#templateControlFlowTryDepth--;
					}
				}

				// The caller reads a directive only after one of these words.
				throw new Error(`Unexpected template directive '@${label}'.`);
			}

			/**
			 * @param {string} keyword
			 */
			#eatJSXDirectiveClauseKeyword(keyword) {
				this.#lastClauseKeywordSpan = null;
				const keywordStart = skip_whitespace_from(this.input, this.start);
				if (this.input.charCodeAt(keywordStart) !== CharCode.at) {
					return false;
				}
				const wordStart = keywordStart + 1;
				if (
					this.input.slice(wordStart, wordStart + keyword.length) !== keyword ||
					this.#isIdentifierChar(this.input.charCodeAt(wordStart + keyword.length))
				) {
					return false;
				}

				// The clause keyword is the only authored spelling of `@empty`/`@else`/
				// `@catch` and friends: the clause node itself starts at its `{`, so
				// without this span nothing in the tree points at the keyword and
				// tooling cannot resolve a cursor placed on it.
				const keywordEnd = wordStart + keyword.length;
				this.#lastClauseKeywordSpan = {
					start: keywordStart,
					end: keywordEnd,
					loc: {
						start: get_line_info(this, keywordStart),
						end: get_line_info(this, keywordEnd),
					},
				};
				this.pos = wordStart;
				this.start = wordStart;
				this.startLoc = get_line_info(this, wordStart);
				this.curLine = this.startLoc.line;
				this.lineStart = wordStart - this.startLoc.column;
				this.#filterTemplateScriptContexts();
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				this.exprAllowed = true;
				this.#readingJSXControlFlowDirectiveKeyword = true;
				try {
					this.nextToken();
				} finally {
					this.#readingJSXControlFlowDirectiveKeyword = false;
				}
				this.next();
				return true;
			}

			#eatJSXForEmptyKeyword() {
				return this.#eatJSXDirectiveClauseKeyword('empty');
			}

			/**
			 * @param {string} keyword
			 */
			#eatJSXDirectiveBareClauseKeyword(keyword) {
				const wordStart = skip_whitespace_from(this.input, this.start);
				if (
					this.input.slice(wordStart, wordStart + keyword.length) !== keyword ||
					this.#isIdentifierChar(this.input.charCodeAt(wordStart + keyword.length))
				) {
					return false;
				}

				this.pos = wordStart;
				this.start = wordStart;
				this.startLoc = get_line_info(this, wordStart);
				this.curLine = this.startLoc.line;
				this.lineStart = wordStart - this.startLoc.column;
				this.#filterTemplateScriptContexts();
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				this.exprAllowed = true;
				this.#readingJSXControlFlowDirectiveKeyword = true;
				try {
					this.nextToken();
				} finally {
					this.#readingJSXControlFlowDirectiveKeyword = false;
				}
				return true;
			}

			/**
			 * @param {string} keyword
			 * @param {string[]} continuations
			 */
			#isUnprefixedDirectiveClauseContinuation(keyword, continuations) {
				const keywordStart = skip_whitespace_from(this.input, this.start);
				if (
					this.input.slice(keywordStart, keywordStart + keyword.length) !== keyword ||
					this.#isIdentifierChar(this.input.charCodeAt(keywordStart + keyword.length))
				) {
					return false;
				}

				// A comment is whitespace here too (`} else /* c */ {`).
				const continuationStart = skip_space_and_comments_from(
					this.input,
					keywordStart + keyword.length,
				);
				if (continuationStart === -1) return false;
				for (const continuation of continuations) {
					if (continuation.length === 1 && this.input[continuationStart] === continuation) {
						return true;
					}
					if (
						this.input.slice(continuationStart, continuationStart + continuation.length) ===
							continuation &&
						!this.#isIdentifierChar(this.input.charCodeAt(continuationStart + continuation.length))
					) {
						return true;
					}
				}
				return false;
			}

			/**
			 * @returns {'case' | 'default' | null}
			 */
			#eatJSXSwitchCaseClauseKeyword() {
				if (this.#eatJSXDirectiveClauseKeyword('case')) {
					return 'case';
				}
				if (this.#eatJSXDirectiveClauseKeyword('default')) {
					return 'default';
				}
				return null;
			}

			#parseTemplateControlFlowStatement() {
				if (this.type !== tt.braceL) {
					this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED);
				}
				return this.#parseTemplateControlFlowBlock();
			}

			#parseTemplateIfStatement() {
				const node = /** @type {AST.IfStatement} */ (this.startNode());
				const previous_reading_header = this.#readingJSXControlFlowHeader;
				this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
				try {
					this.next();
					node.test = this.parseParenExpression();
				} finally {
					this.#readingJSXControlFlowHeader = previous_reading_header;
				}
				node.consequent = /** @type {AST.Statement} */ (this.#parseTemplateControlFlowStatement());
				node.alternate = null;

				if (this.#eatJSXDirectiveClauseKeyword('else')) {
					node.alternateKeyword = this.#lastClauseKeywordSpan;
					node.alternate = this.#eatJSXDirectiveBareClauseKeyword('if')
						? this.#parseTemplateIfStatement()
						: /** @type {AST.Statement} */ (this.#parseTemplateControlFlowStatement());
				} else if (this.#isUnprefixedDirectiveClauseContinuation('else', ['{', 'if'])) {
					this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED('else', 'if'));
				}

				return this.finishNode(node, 'IfStatement');
			}

			/**
			 * @param {number} start
			 * @param {AST.Position} startLoc
			 */
			#parseJSXSwitchExpression(start, startLoc) {
				const node = /** @type {AST.SwitchStatement} */ (this.startNodeAt(start, startLoc));
				const previous_reading_header = this.#readingJSXControlFlowHeader;
				this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
				try {
					this.next();
					node.discriminant = this.parseParenExpression();
				} finally {
					this.#readingJSXControlFlowHeader = previous_reading_header;
				}
				node.cases = [];
				this.expect(tt.braceL);
				this.labels.push({ kind: 'switch' });
				this.enterScope(0);

				let sawDefault = false;
				while (this.type !== tt.braceR) {
					if (this.type === tstt.jsxText && this.#rewindToSwitchCaseLabel()) {
						continue;
					}

					const clauseStart = this.start;
					const clauseStartLoc = this.startLoc;
					const clause = this.#eatJSXSwitchCaseClauseKeyword();
					if (clause) {
						const isCase = clause === 'case';
						const current = /** @type {AST.SwitchCase} */ (
							this.startNodeAt(clauseStart, clauseStartLoc)
						);
						current.consequent = [];
						// `@case`/`@default` is the arm's only authored keyword; the node
						// itself starts before the leading whitespace.
						current.keyword = this.#lastClauseKeywordSpan;
						const previous_reading_header = this.#readingJSXControlFlowHeader;
						this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
						try {
							if (isCase) {
								current.test = this.parseExpression();
							} else {
								if (sawDefault) {
									this.raise(this.lastTokStart, TS_ERRORS.MULTIPLE_DEFAULT_CLAUSES);
								}
								sawDefault = true;
								current.test = null;
							}
							this.expect(tt.colon);
						} finally {
							this.#readingJSXControlFlowHeader = previous_reading_header;
						}
						// Like an `@if` body, the arm's `{ }` is code: hide the enclosing
						// template from `#path` while its tokens are read, so a `/` reads as
						// a regex or division and a `#` as a private name instead of template
						// text. Render nodes re-establish their own path via `parseElement`.
						const enclosing_path = this.#path;
						this.#path = [];
						// The arm's `{ … }` is its body, a block as in `case 1: { … }` and
						// as the `@if`, `@for` and `@try` bodies are (#842)
						const body = /** @type {AST.BlockStatement} */ (this.startNode());
						body.body = [];
						body.metadata = {
							...body.metadata,
							path: [],
							native_tsrx_template_block: true,
							templateMode: 'script',
							allows_native_return: false,
						};
						try {
							this.expect(tt.braceL);
							// Each arm's braces are its own template block, so setup locals
							// in separate arms may share names, like `@if`/`@else` branches.
							this.enterScope(0);
							// Stop at the end of the input too, like a code block body, so an
							// unterminated arm reaches the `expect(tt.braceR)` below and reports
							// the missing `}` instead of reading nothing forever.
							// A label in the arm may reuse an outer one's name, as in a
							// template body (see `#parseCodeBlockBody`).
							const outer_label_floor = this.#labelFloor;
							this.#labelFloor = {
								labels: this.labels,
								length: this.labels.length,
								varScope: this.currentVarScope(),
							};
							try {
								while (this.type !== tt.braceR && this.type !== tt.eof) {
									this.#parseJSXSwitchCaseConsequent(body.body);
								}
							} finally {
								this.#labelFloor = outer_label_floor;
							}
							this.exitScope();
						} finally {
							this.#path = enclosing_path;
						}
						this.expect(tt.braceR);
						current.consequent.push(this.finishNode(body, 'BlockStatement'));
						node.cases.push(this.finishNode(current, 'SwitchCase'));
						continue;
					}

					if (this.type === tt.eof) {
						this.#raiseClosingBraceExpected();
					}
					this.unexpected();
				}

				this.exitScope();
				// As after a directive body (see `#parseTemplateControlFlowBlock`).
				if (this.context.length === this.#bracketedDirectiveDepth) {
					this.exprAllowed = false;
				}
				this.#resumeTemplateChildren();
				if (this.#readsTemplateTextAfterBlock()) {
					this.#readEmptyTemplateTextToken();
				} else {
					this.next();
				}
				this.labels.pop();
				return this.#finishJSXControlFlowExpression(
					this.finishNode(node, 'SwitchStatement'),
					'JSXSwitchExpression',
					start,
					startLoc,
				);
			}

			/**
			 * @param {AST.Node[]} consequent
			 * @this {TSRXParser & Parse.Parser}
			 */
			#parseJSXSwitchCaseConsequent(consequent) {
				if (this.type === tt.braceL) {
					consequent.push(this.#parseNativeTemplateExpressionContainer());
					return;
				}

				// A non-whitespace, non-directive case consequent that the tokenizer read
				// as raw text is a setup statement (in the new design bare text must be
				// wrapped in `<>`, so anything left here is code, e.g.
				// `props.status satisfies never`, `doThing()`, `x = 1`). Re-tokenize it as
				// JS and parse it as a statement instead of treating it as text.
				if (
					this.type === tstt.jsxText &&
					String(this.value ?? '').trim() !== '' &&
					!this.#isJSXControlFlowDirectiveStart() &&
					this.#switchCaseLabelStart(this.start) === -1
				) {
					const raw = String(this.value ?? '').trimStart();
					const direct_jump = /^break\b/.test(raw)
						? 'break'
						: /^return\b/.test(raw)
							? 'return'
							: null;
					if (direct_jump) {
						this.#reportSwitchCaseJump(
							this.start + String(this.value ?? '').length - raw.length,
							direct_jump,
						);
					}
					this.#filterTemplateScriptContexts();
					this.pos = this.start;
					this.startLoc = this.curPosition();
					if (this.curContext() !== b_stat) {
						this.context.push(b_stat);
					}
					this.exprAllowed = true;
					this.#parsingJSXSwitchCaseScriptStatementDepth++;
					try {
						this.#suppressTemplateRawTextToken = true;
						this.next();
						consequent.push(this.#markSwitchCaseJump(this.parseStatement(null), direct_jump));
					} finally {
						this.#parsingJSXSwitchCaseScriptStatementDepth--;
					}
					return;
				}

				if (this.type === tstt.jsxText) {
					const text = this.#parseJSXSwitchCaseRawText();
					if (!isWhitespaceTextNode(text)) {
						consequent.push(text);
					}
					return;
				}

				if (
					this.type === tstt.jsxTagStart ||
					this.input.charCodeAt(this.start) === CharCode.lessThan
				) {
					const startPos = this.start;
					const startLoc = this.startLoc;
					if (this.type === tt.relational && this.value === '<') {
						this.#rereadAsTagStart(startPos);
					}
					if (this.type === tstt.jsxTagStart) {
						this.next();
					} else {
						this.pos = startPos + 1;
						this.type = tstt.jsxTagStart;
						this.start = startPos;
						this.startLoc = startLoc;
						this.exprAllowed = false;
						this.next();
					}
					if (this.value === '/' || this.type === tt.slash) {
						this.unexpected();
					}
					const node = this.parseElement();
					if (!node) {
						this.unexpected();
					}
					consequent.push(node);
					return;
				}

				if (this.#isJSXControlFlowDirectiveStart()) {
					consequent.push(this.#parseJSXControlFlowExpression());
					return;
				}

				if (this.#isSwitchCaseScriptStatementStart()) {
					this.#parsingJSXSwitchCaseScriptStatementDepth++;
					try {
						consequent.push(this.parseStatement(null));
					} finally {
						this.#parsingJSXSwitchCaseScriptStatementDepth--;
					}
					return;
				}

				const label = this.type.keyword || this.type.label;
				const direct_jump = label === 'break' || label === 'return' ? label : null;
				if (direct_jump) {
					this.#reportSwitchCaseJump(this.start, direct_jump);
				}
				if (label === 'continue' || label === 'throw') {
					consequent.push(this.parseStatement(null));
					return;
				}

				// Anything else here is JS read as ordinary tokens (e.g.
				// `props.status satisfies never`, `doThing()`): a setup statement, not text
				// (bare text in a case must be wrapped in `<>`, and text tokens returned
				// above). The arm loop stops at the end of the input, and `parseStatement`
				// rejects it, so this call always moves forward or throws. Clear the
				// JSX/template token contexts so the statement and the following
				// `}`/`case` tokenize as code.
				this.#filterTemplateScriptContexts();
				// The statement's first token is already read. A template literal's
				// backtick or an opening paren pushed its own context, which must stay
				// on top, or the rest of the template reads as code and the closing
				// paren pops the statement context instead.
				const token_context =
					this.type === tt.backQuote || this.type === tt.parenL ? this.#popContext() : undefined;
				if (this.curContext() !== b_stat) {
					this.context.push(b_stat);
				}
				if (token_context) {
					this.context.push(token_context);
				}
				this.#parsingJSXSwitchCaseScriptStatementDepth++;
				try {
					consequent.push(this.#markSwitchCaseJump(this.parseStatement(null), direct_jump));
				} finally {
					this.#parsingJSXSwitchCaseScriptStatementDepth--;
				}
			}

			/**
			 * @param {ESTreeJSX.TSRXJSXOpeningElement} openingElement
			 * @returns {ESTreeJSX.JSXOpeningFragment}
			 */
			#toOpeningFragment(openingElement) {
				const element = /** @type {Partial<ESTreeJSX.TSRXJSXOpeningElement>} */ (openingElement);
				delete element.name;
				delete element.attributes;
				delete element.selfClosing;
				const openingFragment = /** @type {ESTreeJSX.JSXOpeningFragment} */ (
					/** @type {unknown} */ (openingElement)
				);
				openingFragment.type = 'JSXOpeningFragment';
				return openingFragment;
			}

			/**
			 * @param {ESTreeJSX.TSRXJSXClosingElement} closingElement
			 * @returns {ESTreeJSX.JSXClosingFragment}
			 */
			#toClosingFragment(closingElement) {
				delete (/** @type {Partial<ESTreeJSX.TSRXJSXClosingElement>} */ (closingElement).name);
				const closingFragment = /** @type {ESTreeJSX.JSXClosingFragment} */ (
					/** @type {unknown} */ (closingElement)
				);
				closingFragment.type = 'JSXClosingFragment';
				return closingFragment;
			}

			/**
			 * Read a raw-text element body: capture everything between the opening `>`
			 * and the closing tag verbatim (never as template markup), synthesize the
			 * closing element, and restore the tokenizer state past it. Shared by
			 * `<style>` and `<script>`. A `<style>` body ends at `</style`, optional
			 * whitespace, then `>`, as a closing tag can be written in JSX; a
			 * `<script>` body ends where HTML ends it (see `#findScriptBodyEnd`).
			 *
			 * Without a closing tag the element is unclosed (TSRX1001, which a strict
			 * parse throws). A collecting or loose parse then ends the body where what
			 * is around the element goes on: inside a template at the next tag start
			 * (`<x`, `</x>`, `</>`), and anywhere at a `}` that closes the block the
			 * element is in (`@{ <style>.a {} }`), so the tokenizer resumes there and
			 * the rest of the file keeps its mappings (#1305). While `<style>` is being
			 * typed, partial CSS reaches the loose CSS parser. Without either, the
			 * body runs to the end of the input.
			 *
			 * @param {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} open
			 * @param {AST.JSXStyleElement | AST.TSRXJSXElement} node
			 * @param {'style' | 'script'} tagName
			 * @param {number} [contextDepth] tokenizer context depth to restore before
			 *   reading the token after the closing tag when the element sits outside
			 *   a template (see parseElement)
			 * @returns {string} The raw body text
			 */
			#parseRawTextElement(open, node, tagName, contextDepth) {
				const contentStart = open.end;
				const input = this.input.slice(contentStart);
				const parent = this.#path.at(-2);
				// Not in a directive header that started after the parent: code there,
				// such as a function's body, goes on after the element.
				const insideTemplate =
					this.#isNativeTemplateNode(parent) && !this.#readingHeaderStartedAfter(parent);
				let relativeCloseStart = -1;
				let closeTagLength = 0;
				if (tagName === 'script') {
					const close = this.#findScriptBodyEnd(contentStart);
					if (close) {
						relativeCloseStart = close.start - contentStart;
						closeTagLength = close.end - close.start;
					}
				} else {
					const close = regex_style_end_tag.exec(input);
					if (close) {
						relativeCloseStart = close.index;
						closeTagLength = close[0].length;
					}
				}
				const unclosed = relativeCloseStart === -1;

				if (unclosed) {
					// The whole opening tag: the editor's code has no reporting mapping
					// for a `<style>`'s name alone, so a diagnostic there wouldn't show.
					this.#report_broken_markup_error(open.end, TSRX_ERRORS.UNCLOSED_TAG(tagName), [
						/** @type {number} */ (open.start),
						/** @type {number} */ (open.end),
					]);
					node.unclosed = true;
					relativeCloseStart = input.length;
					if (insideTemplate) {
						// A `<` inside CSS text (`content: "<"`, `<!--`) is not a tag start.
						let lt = input.indexOf('<');
						while (lt !== -1 && !can_start_tag_after_lt(input, lt)) {
							lt = input.indexOf('<', lt + 1);
						}
						if (lt !== -1) relativeCloseStart = lt;
					}
					const brace = unmatched_closing_brace(input, tagName === 'script');
					if (brace !== -1 && brace < relativeCloseStart) relativeCloseStart = brace;
				}

				const content = input.slice(0, relativeCloseStart);
				const newLines = content.match(regex_newline_characters)?.length;
				if (newLines) {
					this.curLine = open.loc.end.line + newLines;
					this.lineStart = contentStart + content.lastIndexOf('\n') + 1;
				}

				const closingStart = contentStart + content.length;
				let closingEnd = closingStart;
				if (!unclosed) {
					const closingLineInfo = get_line_info(this, closingStart);
					const closingStartLoc = new acorn.Position(closingLineInfo.line, closingLineInfo.column);
					const nameStart = closingStart + 2;
					const nameEnd = nameStart + tagName.length;
					const nameStartInfo = get_line_info(this, nameStart);
					const nameEndInfo = get_line_info(this, nameEnd);
					const name = /** @type {ESTreeJSX.JSXIdentifier} */ (
						this.startNodeAt(
							nameStart,
							new acorn.Position(nameStartInfo.line, nameStartInfo.column),
						)
					);
					name.name = tagName;
					this.finishNodeAt(
						name,
						'JSXIdentifier',
						nameEnd,
						new acorn.Position(nameEndInfo.line, nameEndInfo.column),
					);
					closingEnd = closingStart + closeTagLength;
					const closingEndInfo = get_line_info(this, closingEnd);
					const closingElement =
						/** @type {ESTreeJSX.TSRXJSXClosingElement & AST.NodeWithLocation} */ (
							this.startNodeAt(closingStart, closingStartLoc)
						);
					closingElement.name = name;
					this.finishNodeAt(
						closingElement,
						'JSXClosingElement',
						closingEnd,
						new acorn.Position(closingEndInfo.line, closingEndInfo.column),
					);
					node.closingElement = closingElement;
				}

				if (this.curContext() === tstc.tc_expr && !insideTemplate) {
					this.#popContext();
				}
				this.exprAllowed = false;
				this.pos = closingEnd;
				const closingEndInfo = get_line_info(this, closingEnd);
				this.curLine = closingEndInfo.line;
				this.lineStart = closingEnd - closingEndInfo.column;
				// The current token is still the first one read after the opening tag,
				// inside the raw body. `next()` below records it as the last token, and
				// nodes that finish after this element (the declarator and declaration
				// of `const theme = <style>…</style>`) end at the last token's end, so
				// make the closing tag the current token first.
				const closingStartInfo = get_line_info(this, closingStart);
				this.start = closingStart;
				this.startLoc = new acorn.Position(closingStartInfo.line, closingStartInfo.column);
				this.end = closingEnd;
				this.endLoc = new acorn.Position(closingEndInfo.line, closingEndInfo.column);
				if (insideTemplate && relativeCloseStart === 0) {
					// Acorn has already tokenized the adjacent tag start (this element's
					// closing tag, or, when unclosed, the next sibling or parent close);
					// the element resumes there manually, so drop the stale tag context.
					if (this.curContext() === tstc.tc_oTag) {
						this.#popContext();
					}
					if (this.curContext() === tstc.tc_expr) {
						this.#popContext();
					}
				}
				if (insideTemplate && this.curContext() === tstc.tc_expr) {
					// This element's own children context, pushed by its opening tag. Its
					// closing tag is never tokenized, so nothing else pops it.
					this.#popContext();
				}
				if (!insideTemplate && this.#path.at(-1) === node) {
					// Outside a template (a `@{ … }` body, a `@case` body, a statement),
					// the element must leave the tokenizer context exactly where it
					// began — like a balanced element does after its closing tag — so
					// the following `}`, `@case`, or sibling tokenizes as code, not as
					// JSX text of a children context this element's `<` opened.
					if (contextDepth !== undefined) {
						this.#truncateContext(contextDepth);
					}
					this.#path.pop();
					try {
						this.next();
					} finally {
						this.#path.push(node);
					}
				} else {
					this.next();
				}

				return content;
			}

			/**
			 * Where a `<script>` body ends: at `</script`, optional whitespace, then
			 * `>`. HTML ends a script at any `</script` followed by whitespace, `/`, or
			 * `>`, in any letter case, and reads the rest as markup, so every other
			 * `</script` in the body is reported, whatever follows it. Writing it
			 * `<\/script` keeps the same code (a string, a regular expression, or
			 * JSON) and doesn't end the script.
			 *
			 * @param {number} contentStart the offset after the opening tag's `>`
			 * @returns {{ start: number, end: number } | null} the closing tag's span,
			 *   or `null` when the body is unclosed
			 */
			#findScriptBodyEnd(contentStart) {
				const input = this.input;
				regex_script_end_tag_start.lastIndex = contentStart;
				/** @type {RegExpExecArray | null} */
				let match;
				while ((match = regex_script_end_tag_start.exec(input))) {
					const start = match.index;
					const written = match[0];
					if (written === '</script') {
						let index = start + written.length;
						while (index < input.length && is_html_whitespace(input.charCodeAt(index))) {
							index++;
						}
						if (input.charCodeAt(index) === CharCode.greaterThan) {
							return { start, end: index + 1 };
						}
					}
					this.#report_recoverable_error_range(
						start,
						start + written.length,
						TSRX_ERRORS.SCRIPT_END_TAG_IN_BODY(written),
					);
				}
				return null;
			}

			/**
			 * Whether the first non-whitespace character after an opening tag is
			 * `{`: the element's children start with an expression container.
			 *
			 * @param {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} open
			 * @returns {boolean}
			 */
			#hasExpressionChildStart(open) {
				if (open.selfClosing) return false;
				const index = skip_whitespace_from(this.input, open.end);
				return this.input.charCodeAt(index) === CharCode.openBrace;
			}

			/**
			 * @param {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} open
			 * @param {AST.JSXStyleElement} node
			 * @param {boolean} insideHead
			 * @param {number} [contextDepth] see #parseRawTextElement
			 */
			#parseStyleElement(open, node, insideHead, contextDepth) {
				const filename = this.#filename;
				if (!filename) {
					throw new Error(
						'<style> elements require a filename: pass one to parse so style scope hashes are unique per file.',
					);
				}
				const content = this.#parseRawTextElement(open, node, 'style', contextDepth);
				const bodyLoc = get_line_info(this, open.end);
				const location = {
					filename,
					line: open.loc.start.line,
					column: open.loc.start.column,
					body: { start: open.end, line: bodyLoc.line, column: bodyLoc.column },
				};
				let parsedCss;
				try {
					parsedCss = parse_style(content, location, { loose: false });
				} catch (error) {
					const css_error = /** @type {{ code?: string, pos?: number, message: string }} */ (error);
					if (css_error?.code !== DIAGNOSTIC_CODES.CSS_SYNTAX || css_error.pos === undefined) {
						throw error;
					}
					const reported = { code: css_error.code, message: css_error.message };
					// An unclosed `<style>`'s body is partial CSS (see `#parseRawTextElement`):
					// it gets its TSRX1001 alone, in every mode. A loose parse, the
					// editor's, reports the error and keeps the rules before it.
					if (!this.#loose && !node.unclosed) {
						this.#throwError(css_error.pos, reported);
					}
					if (!node.unclosed) {
						this.#report_recoverable_error(css_error.pos, reported);
					}
					parsedCss = parse_style(content, location, { loose: true });
				}

				if (!insideHead) {
					node.metadata.styleScopeHash = parsedCss.hash;
				}

				node.css = content;
				node.children = [parsedCss];
			}

			/**
			 * Parse a `<script>` element as a raw-text element, like `<style>`: the
			 * body is everything up to the closing tag, kept as written on
			 * `node.content`. None of JSX text's rules apply to it: it has no comments,
			 * no character references, and no `{…}` expressions, and its line breaks
			 * stay. So authors write real JS/TS (with `<`, `{`, `}`), and the editor
			 * treats the body as an embedded TypeScript/JavaScript document.
			 *
			 * The element has no children: `content` is its only body, and each target
			 * prints it in the form that renders it exactly.
			 *
			 * @param {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} open
			 * @param {AST.TSRXJSXElement} node
			 * @param {number} [contextDepth] see #parseRawTextElement
			 */
			#parseScriptElement(open, node, contextDepth) {
				node.content = this.#parseRawTextElement(open, node, 'script', contextDepth);
				node.children = [];
			}

			#parseNativeTemplateExpressionContainer() {
				const allow_trailing_semicolon = this.#allowExpressionContainerTrailingSemicolon;
				this.#allowExpressionContainerTrailingSemicolon = true;
				// One-shot: marks this as a template *child* container (not an attribute
				// value or script-mode JSX child), so `jsx_parseExpressionContainer`
				// consumes the closing `}` after leaving container scope.
				this.#consumeContainerBraceAfterScope = true;
				let node;
				try {
					node = this.jsx_parseExpressionContainer();
				} finally {
					this.#allowExpressionContainerTrailingSemicolon = allow_trailing_semicolon;
					this.#consumeContainerBraceAfterScope = false;
				}
				return /** @type {ESTreeJSX.JSXExpressionContainer} */ (/** @type {unknown} */ (node));
			}

			#popTemplateTokenContextBeforeExpressionChild() {
				let index = this.pos;
				let has_newline = false;

				// JSXText-only template fragments can leave the tokenizer in JSX text mode.
				// Only unwind it for ASI before a following TSRX `{expr}` child;
				// fragment props like `content={<></>}` still need the JSX context.
				while (index < this.input.length) {
					const ch = this.input.charCodeAt(index);
					if (ch === CharCode.space || ch === CharCode.tab) {
						index++;
					} else if (ch === CharCode.lineFeed || ch === CharCode.carriageReturn) {
						has_newline = true;
						index++;
					} else if (
						ch === CharCode.slash &&
						this.input.charCodeAt(index + 1) === CharCode.asterisk
					) {
						const end = this.input.indexOf('*/', index + 2);
						const comment_end = end === -1 ? this.input.length : end + 2;
						if (this.input.slice(index, comment_end).match(regex_newline_characters)) {
							has_newline = true;
						}
						index = comment_end;
					} else if (ch === CharCode.slash && this.input.charCodeAt(index + 1) === CharCode.slash) {
						has_newline = true;
						index += 2;
						while (index < this.input.length) {
							const comment_ch = this.input.charCodeAt(index);
							if (comment_ch === CharCode.lineFeed || comment_ch === CharCode.carriageReturn) break;
							index++;
						}
					} else {
						break;
					}
				}

				if (!has_newline || this.input.charCodeAt(index) !== CharCode.openBrace) {
					return;
				}

				const context_index = this.context.lastIndexOf(tstc.tc_expr);
				if (context_index !== -1) {
					this.#truncateContext(context_index);
				}
			}

			#popTemplateLiteralTokenContext() {
				while (this.curContext()?.token === '`') {
					this.#popContext();
				}
			}

			/**
			 * Pop the token context stack's top. acorn-typescript parses some
			 * values speculatively (a `<` in `parseMaybeAssign` first tries an
			 * element), recording what the parse changes so that a failed attempt
			 * can be undone. It treats the stack as append-only unless a shortening
			 * goes through `parseEffects`, and a failed attempt that finds the stack
			 * shorter than it recorded throws its own error in place of the syntax
			 * error. Outside an attempt, this is a plain pop.
			 * @returns {Parse.Parser['context'][number] | undefined}
			 */
			#popContext() {
				return this.parseEffects ? this.parseEffects.pop(this.context) : this.context.pop();
			}

			/**
			 * Shorten the token context stack to `length`, if it is longer, as
			 * `#popContext` does.
			 * @param {number} length
			 */
			#truncateContext(length) {
				if (length >= this.context.length) return;
				if (this.parseEffects) {
					this.parseEffects.truncate(this.context, length);
				} else {
					this.context.length = length;
				}
			}

			/**
			 * How many contexts the current token's own `updateContext` pushed on top
			 * of the stack: two for a tag start (`tc_expr` and `tc_oTag`), one for
			 * `(`, `{`, `${`, `function`, `class`, and an opening backquote. Code that
			 * resets the stack after this token was read keeps these on top.
			 */
			#currentTokenContextCount() {
				if (this.type === tstt.jsxTagStart) return 2;
				if (
					this.type === tt.parenL ||
					this.type === tt.braceL ||
					this.type === tt.dollarBraceL ||
					this.type === tt._function ||
					this.type === tt._class
				) {
					return 1;
				}
				// A closing backquote pops the template's context instead.
				if (this.type === tt.backQuote && this.curContext() === q_tmpl) return 1;
				return 0;
			}

			/**
			 * @param {number} index
			 * @returns {number}
			 */
			#skipWhitespaceAndComments(index) {
				while (index < this.input.length) {
					const ch = this.input.charCodeAt(index);
					if (
						ch === CharCode.space ||
						ch === CharCode.tab ||
						ch === CharCode.lineFeed ||
						ch === CharCode.carriageReturn
					) {
						index++;
					} else if (
						ch === CharCode.slash &&
						this.input.charCodeAt(index + 1) === CharCode.asterisk
					) {
						const end = this.input.indexOf('*/', index + 2);
						index = end === -1 ? this.input.length : end + 2;
					} else if (ch === CharCode.slash && this.input.charCodeAt(index + 1) === CharCode.slash) {
						index += 2;
						while (index < this.input.length) {
							const comment_ch = this.input.charCodeAt(index);
							if (comment_ch === CharCode.lineFeed || comment_ch === CharCode.carriageReturn) break;
							index++;
						}
					} else {
						break;
					}
				}
				return index;
			}

			/** @returns {number} */
			#countFollowingRightBraces() {
				let index = this.end;
				let count = 0;
				while (index < this.input.length) {
					index = this.#skipWhitespaceAndComments(index);
					if (this.input.charCodeAt(index) !== CharCode.closeBrace) break;
					count++;
					index++;
				}
				return count;
			}

			/**
			 * @param {ESTreeJSX.JSXElement | ESTreeJSX.JSXFragment} node
			 * @returns {boolean}
			 */
			#hasDirectStatementChild(node) {
				const children = /** @type {AST.Node[]} */ (/** @type {unknown} */ (node.children ?? []));
				return children.some(
					(child) => child.type.endsWith('Statement') || child.type === 'VariableDeclaration',
				);
			}

			/**
			 * @param {ESTreeJSX.JSXElement | ESTreeJSX.JSXFragment} node
			 * @param {number} enclosing_context_depth
			 */
			#popTokenContextsAfterTemplateExpressionElement(node, enclosing_context_depth) {
				// The token after the element (`;`, `:`, `,`, `return`, …) is already
				// read, and its own context update set `exprAllowed` for the token after
				// it.
				const ctx = this.context;
				const ci = ctx.length - 1;
				const top = ctx[ci];
				const second = ctx[ci - 1];

				// Expression-bodied templates (no statement child) followed by `,`
				// in an object/array literal need surgical fixups; statement-bodied
				// templates fall through to the JSX-expression-container strip.
				const has_stmt_child = this.#hasDirectStatementChild(node);
				if (this.type === tt.comma && !has_stmt_child) {
					// Tail `..., (b_expr)+, tc_expr, b_stat`: the JSX expression
					// container leaks an extra `tc_expr, b_stat`. Pop them, and if
					// the JSX container also closes immediately (`}}` ahead), drop
					// one of the doubled-up `b_expr` contexts too.
					if (top === b_stat && second === tstc.tc_expr) {
						let expr_count = 0;
						for (let i = ci - 2; ctx[i] === b_expr; i--) expr_count++;
						const following_braces = this.#countFollowingRightBraces();
						if (expr_count === 2 || following_braces > 1) {
							if (following_braces > 1 && expr_count > 1) {
								ctx.splice(ci - 2, expr_count - 1);
								ctx.pop();
								this.exprAllowed = false;
								return;
							}
							if (expr_count === 2 && following_braces === 0) {
								// Fragment expression value followed by another
								// object/array entry inside a JSX expression
								// container (`{ a: <></>, b: ... }` or
								// `[<></>, ...]`): strip both the leaked tc_expr
								// and b_stat so the next entry parses as an
								// expression, and leave exprAllowed alone so a
								// following `<` still tokenizes as jsxTagStart.
								ctx.length = ci - 1;
								return;
							}
							ctx.pop();
							this.exprAllowed = false;
							return;
						}
					}
					// Tail `..., b_expr, b_expr` for fragments-with-children
					// inside an array or object literal: re-arm expression mode
					// so the next item parses as an expression value, not a JSX
					// child. If the surrounding b_expr chain has already been
					// consumed, push one back so the subsequent item still has
					// a literal context. Leave exprAllowed alone so a following
					// `<` still tokenizes as jsxTagStart.
					if (top === b_expr && second === b_expr) {
						if (ctx[ci - 2] !== b_expr && ctx[ci - 2] !== tstc.tc_oTag) {
							ctx.push(b_expr);
						}
						return;
					}
				}

				// Inside a native template JSX expression container — strip
				// both the leaked `b_stat` and the container's `tc_expr`. Not once
				// the stack is below the enclosing expression's depth: there they
				// belong to what is around this element, a statement context over
				// the children context of an element that holds it (this one is in
				// a directive's header, or in the `{ }` of a clause that belongs to
				// no directive), and stay (#1548).
				if (top === b_stat && second === tstc.tc_expr && ctx.length >= enclosing_context_depth) {
					ctx.length = ci - 1;
					return;
				}
				// Statement-bodied native template attributes can leave the attribute's
				// expression contexts above the still-open JSX tag context. Strip
				// those so a following `/>` stays in JSX opening-tag mode. Once the
				// stack has unwound below the enclosing expression's depth the same
				// tail shape means something else: the `}` closed an inner child
				// container (its own brace context already popped) and the tc_expr
				// belongs to a still-open element between the attribute brace and
				// this one — stripping would drop the attribute container's brace.
				if (
					this.type === tt.braceR &&
					ctx.length >= enclosing_context_depth &&
					top === tstc.tc_expr &&
					second === b_expr &&
					ctx[ci - 2] === tstc.tc_oTag
				) {
					ctx.length = ci - 1;
					return;
				}
				// Closing token after the template at expression position. For `}`
				// only pop if it actually closes this `b_expr` — otherwise the
				// brace targets an inner callback/object body that should pop it
				// naturally on the next token step. Only compensate while the stack
				// has not unwound below the enclosing expression's depth: a balanced
				// element leaves the stack at that depth and the closing token's own
				// `updateContext` then pops its real opener (going one below), so a
				// remaining `(`/`[`/b_expr on top belongs to a still-open outer
				// group — popping it would make the group's own closer pop the
				// context underneath it (e.g. an attribute container's brace).
				if (
					ctx.length >= enclosing_context_depth &&
					((this.type === tt.braceR &&
						top === b_expr &&
						(this.#countFollowingRightBraces() === 0 || second === b_expr)) ||
						(this.type === tt.parenR && top?.token === '(') ||
						(this.type === tt.bracketR && top?.token === '['))
				) {
					ctx.pop();
					this.exprAllowed = false;
				}
			}

			/**
			 * A `break` or `return` right in an `@switch` case body (TSRX2008,
			 * TSRX2009). A collecting or loose parse records it over the keyword and
			 * reads the statement on, as it does a `return` in an `@try` body, so the
			 * editor keeps the rest of the file.
			 * @param {number} start the keyword's offset
			 * @param {'break' | 'return'} keyword
			 */
			#reportSwitchCaseJump(start, keyword) {
				this.#report_recoverable_error_range(
					start,
					start + keyword.length,
					keyword === 'break'
						? TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT
						: TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT,
				);
				if (keyword === 'break') this.#reportedSwitchCaseBreak = start;
			}

			/**
			 * Marks a jump `#reportSwitchCaseJump` reported, so the template checks
			 * (here and in the transform) don't report it again.
			 * @template {AST.Node} T
			 * @param {T} statement
			 * @param {'break' | 'return' | null} reported the jump's keyword, if reported
			 * @returns {T}
			 */
			#markSwitchCaseJump(statement, reported) {
				if (reported === 'return' && statement.type === 'ReturnStatement') {
					statement.metadata = { ...statement.metadata, invalid_tsrx_template_return: true };
				} else if (reported === 'break' && statement.type === 'BreakStatement') {
					statement.metadata = { ...statement.metadata, invalid_tsrx_switch_case_break: true };
				}
				return statement;
			}

			/**
			 * @param {number} position
			 * @param {number} end
			 * @param {ReportedError} message
			 * @param {CompileError[] | undefined} [errors] Where to record it, or
			 *   `undefined` to throw it
			 */
			#report_recoverable_error_range(
				position,
				end,
				message,
				errors = this.#collect ? this.#errors : undefined,
			) {
				const start = Math.max(0, Math.min(position, this.input.length));
				const range_end = Math.max(start, Math.min(end, this.input.length));
				const start_loc = get_line_info(this, start);
				const end_loc = get_line_info(this, range_end);

				try {
					error(
						message,
						this.#filename,
						/** @type {AST.NodeWithLocation} */ ({
							start,
							end: range_end,
							loc: {
								start: start_loc,
								end: end_loc,
							},
						}),
						errors,
					);
				} catch (thrown) {
					// An error a collecting parse records (see `#isSyntaxError`).
					checker_errors_thrown.add(/** @type {object} */ (thrown));
					throw thrown;
				}
			}

			/**
			 * @param {number} position
			 * @param {ReportedError} message
			 */
			#report_recoverable_error(position, message) {
				this.#report_recoverable_error_range(position, position + 1, message);
			}

			/**
			 * An unclosed or mismatched tag (TSRX1001, TSRX1002). A strict parse
			 * throws it at `position`. Collecting records it, and so does a loose
			 * parse (the editor's), which also goes on to recover the markup. It is
			 * recorded at `range` when given, such as an unclosed tag's name, and its
			 * `raisedAt` stays one past `position`, even at the end of the input, so
			 * the error still says where the parser stopped.
			 * @param {number} position
			 * @param {Diagnostic} message
			 * @param {[number, number]} [range]
			 */
			#report_broken_markup_error(position, message, range) {
				if (!this.#collect) {
					this.raise(position, message);
				} else if (range) {
					this.#report_recoverable_error_range(range[0], range[1], message);
					const recorded = /** @type {import('../types/index').CompileError} */ (
						this.#errors?.at(-1)
					);
					recorded.raisedAt = position + 1;
				} else {
					this.#report_recoverable_error(position, message);
				}
			}

			/**
			 * An element left open in code, outside any template, in a collecting
			 * parse, after TSRX1001: when the text after its last child starts with
			 * what the code around it goes on with, that text is the code after the
			 * element (`(<div>)`, `c ? <b> : d`, `[<div>]`), which the children read
			 * to the end of the template. Drop it from the children and read it again
			 * as code, so that the code around the element still parses and TSRX1001
			 * is the error the tools report (#1305). The code goes on with `)` or `,`
			 * in parentheses, `]` or `,` after an element right after `[` or `,`, `:`
			 * after a conditional's `?`, and `}` in a template literal's `${…}`; other
			 * text stays the element's (`@{ <div>: label }`). The code records its
			 * comments again, and the parser keeps them as the code reads them,
			 * dropping those the text read where the code has none, in a string, for
			 * one (see `drop_text_comments`).
			 * @param {AST.NativeTSRXTemplateNode} node
			 * @param {number} context_depth The tokenizer context depth where the
			 *   element began
			 * @param {number} token_end_before The end of the token before the
			 *   element's `<`, where the element started in an expression; -1
			 *   otherwise
			 */
			#rereadTrailingCodeOfUnclosedElement(node, context_depth, token_end_before) {
				let closers = '';
				const context = this.context[context_depth - 1]?.token;
				if (context === '(') closers += '),';
				else if (context === '${') closers += '}';
				// The token right before the element, as the tokenizer read it: a scan
				// back from the element can't tell a line comment from code
				// (`c ? // note`, a line break, then `<b>`; #1366). Only whitespace and
				// comments, as the tokenizer skips them, come between.
				let before = -1;
				if (token_end_before > 0) {
					regex_space_and_comments.lastIndex = token_end_before;
					regex_space_and_comments.exec(this.input);
					if (regex_space_and_comments.lastIndex === node.start) before = token_end_before - 1;
				}
				const previous = this.input[before];
				if (previous === '[' || previous === ',') closers += '],';
				if (previous === '?' && this.input[before - 1] !== '?') closers += ':';
				/** @param {number} start */
				const goes_on_at = (start) => {
					const code_start = skip_whitespace_from(this.input, start);
					return closers.includes(this.input[code_start] || '\0') ? code_start : -1;
				};
				// The code goes on right after the opening tag (`f(<div>, x)`), and
				// what the children read is code, or after the last child: in the last
				// text child, in what a container's element read before its body and
				// left out of its children, or, where a comment splits the text after
				// the last child into pieces, where that text starts, past whitespace
				// and comments (`<b />);` and a comment after it). The element now ends
				// at its opening tag.
				const children = /** @type {any[]} */ (node.children);
				const last = children.at(-1);
				let keep = 0;
				let code_start = goes_on_at(/** @type {number} */ (node.end));
				if (code_start === -1 && last) {
					keep = last.type === 'JSXText' ? children.length - 1 : children.length;
					code_start = goes_on_at(last.type === 'JSXText' ? last.start : last.end);
				}
				if (code_start === -1 && last) {
					keep = children.length;
					while (
						keep > 0 &&
						(children[keep - 1].type === 'JSXText' ||
							children[keep - 1].expression?.type === 'JSXEmptyExpression')
					) {
						keep--;
					}
					while (
						keep < children.length &&
						!(children[keep].type === 'JSXText' && /\S/.test(children[keep].raw))
					) {
						keep++;
					}
					if (keep < children.length) code_start = goes_on_at(children[keep].start);
				}
				if (code_start === -1) return;
				// What the dropped children recorded is reported again as the code is
				// read again, held (in a parameter's default) or not.
				for (const errors of new Set([this.#errors, this.#hold.held])) {
					if (!errors) continue;
					const kept = errors.filter(
						(error) =>
							!(
								/** @type {number} */ (error.pos) >= code_start &&
								/** @type {number} */ (error.pos) < this.start
							),
					);
					if (kept.length < errors.length) {
						// Through the undo log, which an enclosing speculative parse rolls
						// back (see `#truncateContext`).
						if (this.parseEffects) this.parseEffects.truncate(errors, 0);
						else errors.length = 0;
						this.parseEffects?.willAppend(errors);
						errors.push(...kept);
					}
				}
				// And so are the comments in it, which the caller keeps as the code
				// reads them.
				if (this.#textReadAsCode) {
					this.parseEffects?.willAppend(this.#textReadAsCode);
					this.#textReadAsCode.push([code_start, this.start]);
				}
				const text = children[keep];
				// The whitespace before the code stays the element's text.
				children.length = keep;
				if (text?.type === 'JSXText' && text.start < code_start) {
					text.value = text.raw = this.input.slice(text.start, code_start);
					text.end = code_start;
					/** @type {AST.SourceLocation} */ (text.loc).end = get_line_info(this, code_start);
					children.push(text);
				}
				this.#truncateContext(context_depth);
				const loc = get_line_info(this, code_start);
				this.pos = code_start;
				this.curLine = loc.line;
				this.lineStart = code_start - loc.column;
				this.exprAllowed = false;
				this.nextToken();
			}

			/**
			 * @param {AST.Node | AST.Node[] | unknown} maybe_node
			 * @param {boolean} [inside_nested_function]
			 * @param {boolean} [inside_loop]
			 */
			#report_invalid_template_return_statements(
				maybe_node,
				inside_nested_function = false,
				inside_loop = false,
			) {
				if (!maybe_node || typeof maybe_node !== 'object') {
					return;
				}

				let node = /** @type {AST.Node} */ (maybe_node);
				if (
					node.type === 'FunctionDeclaration' ||
					node.type === 'FunctionExpression' ||
					node.type === 'ArrowFunctionExpression' ||
					// A `return` in a class `static` block is TS18041 (see `raise`).
					node.type === 'StaticBlock'
				) {
					inside_nested_function = true;
				}

				if (
					node.type === 'ForStatement' ||
					node.type === 'ForInStatement' ||
					node.type === 'ForOfStatement' ||
					node.type === 'WhileStatement' ||
					node.type === 'DoWhileStatement'
				) {
					inside_loop = true;
				}

				if (
					!inside_nested_function &&
					!inside_loop &&
					node.type === 'ReturnStatement' &&
					!node.metadata?.invalid_tsrx_template_return
				) {
					node.metadata = {
						...node.metadata,
						invalid_tsrx_template_return: true,
					};
					this.#report_recoverable_error_range(
						/** @type {AST.NodeWithLocation} */ (node).start ?? this.start,
						/** @type {AST.NodeWithLocation} */ (node).end ?? this.start + 1,
						TSRX_ERRORS.TEMPLATE_RETURN_STATEMENT,
					);
					return;
				}

				if (Array.isArray(node)) {
					for (const child of /** @type {AST.Node[]} */ (node)) {
						this.#report_invalid_template_return_statements(
							child,
							inside_nested_function,
							inside_loop,
						);
					}
					return;
				}

				for (const key of Object.keys(node)) {
					if (key === 'loc' || key === 'start' || key === 'end' || key === 'metadata') {
						continue;
					}
					this.#report_invalid_template_return_statements(
						/** @type {Record<string, unknown>} */ (node)[key],
						inside_nested_function,
						inside_loop,
					);
				}
			}

			/**
			 * When collecting, record a checker-level error (`CHECKER_LEVEL_ERRORS`) and
			 * keep parsing, so editor tooling and the formatter still get an AST.
			 * @param {number} position
			 * @param {string | Diagnostic | ((values: { modifier: string }) => string)} message
			 *   TSRX's own error, or acorn's or acorn-typescript's message
			 * @returns {never}
			 */
			raise(position, message) {
				// See `parseClassMethod`.
				if (position === this.#asyncConstructorAt && message === ASYNC_CONSTRUCTOR) {
					return /** @type {never} */ (undefined);
				}
				if (
					position === this.#abstractConstructorAt &&
					typeof message === 'string' &&
					regex_abstract_implementation.test(message)
				) {
					return /** @type {never} */ (undefined);
				}
				let kind = typeof message === 'function' ? undefined : error_kind(message);
				if (typeof message === 'function') {
					// UPSTREAM(sveltejs/acorn-typescript#123): remove once a release includes
					// the fix. `tsParseModifiers` raises a disallowed modifier's error with
					// the error template itself, which would make the function's source
					// the message, at the token after the modifier. It is the only raise
					// site that passes a template; the modifier is the token just read.
					message = message({
						modifier: this.input.slice(this.lastTokStart, this.lastTokEnd),
					});
					position = this.lastTokStart;
					kind = error_kind(message);
				} else if (
					kind === UPSTREAM_ERRORS.DUPLICATE_MODIFIER ||
					kind === TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN
				) {
					// UPSTREAM(sveltejs/acorn-typescript#129): remove once a release includes
					// the fix. `tsParseModifiers` raises a repeated modifier's error at the
					// token after it, collected or thrown; the modifier is the token just
					// read.
					position = this.lastTokStart;
					if (kind === UPSTREAM_ERRORS.DUPLICATE_MODIFIER && typeof message === 'string') {
						// UPSTREAM(sveltejs/acorn-typescript, not reported yet): remove once a
						// release words it as TypeScript's checker does.
						message = TS_ERRORS.MODIFIER_ALREADY_SEEN(
							/** @type {RegExpExecArray} */ (/'(\w+)'/.exec(message))[1],
						);
					}
				} else if (
					typeof message === 'string' &&
					(kind === TS_ERRORS.MODIFIER_MUST_PRECEDE ||
						kind === TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH)
				) {
					// UPSTREAM(sveltejs/acorn-typescript#122): remove once a release includes
					// the fix. `tsParseModifiers` passes the modifier's column as the
					// position, collected or thrown; the modifier is the token just read.
					position = this.lastTokStart;
					// UPSTREAM(sveltejs/acorn-typescript, not reported yet): remove once a
					// release checks these two as TypeScript's checker does.
					if (message === ACCESSOR_WITH_OVERRIDE.message) {
						// TypeScript allows `override accessor x`. Its error for `accessor
						// override x` (TS1029) is `#memberModifierError`'s.
						return /** @type {never} */ (undefined);
					}
					if (message === DECLARE_WITH_OVERRIDE.message) {
						// `declare override x` is TS1243 at `override`, in the other order,
						// and `override declare x` TS1040 at `declare`.
						message =
							this.input.slice(this.lastTokStart, this.lastTokEnd) === 'override'
								? TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH('override', 'declare')
								: TS_ERRORS.MODIFIER_IN_AMBIENT_CONTEXT('override');
					}
				} else if (
					kind === UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS &&
					!this.#memberDecorated &&
					this.#atConstructorName(position)
				) {
					// TypeScript reports `abstract` on a constructor as TS1242 before it
					// checks the class (see `#memberModifierError`), and the decorators
					// of a decorated one (TS1206) first.
					return /** @type {never} */ (undefined);
				} else if (kind === TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR) {
					// UPSTREAM(sveltejs/acorn-typescript#136): remove once a release includes
					// the fix. `parseAssignableListItem` raises it at the first modifier's
					// column, where `#parseAssignableListItem` started reading.
					position = this.#assignableListItemStart;
				} else if (
					kind === TS_ERRORS.KEYWORD_ESCAPE_SEQUENCE &&
					message === TS_ERRORS.KEYWORD_ESCAPE_SEQUENCE('asserts').message
				) {
					// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release
					// includes the fix. acorn-typescript's wording of TypeScript's TS1260 for
					// an escaped `asserts` in a type predicate, the only escaped TypeScript
					// keyword it reports.
					message = kind = TS_ERRORS.KEYWORD_ESCAPE;
				} else if (
					kind === TS_ERRORS.UNEXPECTED_LEADING_DECORATOR &&
					this.#dropLeadingDecorators(position)
				) {
					// See `parseDecorators`.
					return /** @type {never} */ (undefined);
				} else if (
					position === this.#usingPatternEnd &&
					/^Missing initializer in (?:await )?using declaration$/.test(get_error_message(message))
				) {
					// See `parseVarId`.
					return /** @type {never} */ (undefined);
				} else if (message === STATIC_BLOCK_MODIFIERS) {
					// See `parseClassElement`.
					this.#staticBlockModifiers = true;
					return /** @type {never} */ (undefined);
				} else if (message === IMPORT_ALIAS_IMPORT_TYPE) {
					// TypeScript's checker error, at the declaration (#785).
					this.#raiseCheckerError(this.#importEqualsStart, TS_ERRORS.IMPORT_ALIAS_IMPORT_TYPE);
					return /** @type {never} */ (undefined);
				} else if (kind === TS_ERRORS.AMBIENT_IMPLEMENTATION) {
					// TypeScript's checker error, at the body, where acorn-typescript raises
					// it at the function's start; acorn-typescript goes on to read the
					// body (#784).
					this.#raiseCheckerError(this.start, TS_ERRORS.AMBIENT_IMPLEMENTATION);
					return /** @type {never} */ (undefined);
				} else if (
					message === "'return' outside of function" &&
					this.#labelFloor?.varScope === this.currentVarScope()
				) {
					// A `return` in a template body in a class field's initializer or a
					// class `static` block, outside any function there: acorn allows one
					// only in a function or at the top level. The template checks report
					// it, as they do at the top level.
					return /** @type {never} */ (undefined);
				} else if (message === "'return' outside of function" && this.#inClassStaticBlock()) {
					// One right in a class `static` block, which TypeScript's parser reads
					// and its checker reports at the keyword (TS18041): a strict parse
					// throws it, and a collecting one records it and reads on, where acorn
					// stopped. TypeScript's checker doesn't check the operand of a
					// `return` it reports (see `parseReturnStatement`), and in an ambient
					// class reports the first statement of a block as TS1036 instead,
					// which TSRX leaves to it, as for any statement there.
					const first_in_ambient_block =
						this.isAmbientContext &&
						this.lastTokStart !== -1 &&
						this.input[this.lastTokStart] === '{' &&
						this.lastTokEnd === this.lastTokStart + 1;
					const reported = !first_in_ambient_block && !this.#readingStaticBlockReturn;
					this.#readingStaticBlockReturn = true;
					if (reported) {
						this.#raiseCheckerError(
							position,
							TS_ERRORS.STATIC_BLOCK_RETURN,
							position + 'return'.length,
						);
					}
					return /** @type {never} */ (undefined);
				} else if (
					message === 'Unsyntactic break' &&
					this.#jumpStatement?.start === this.#reportedSwitchCaseBreak
				) {
					// A labeled `break` right in an `@switch` case, already recorded as
					// TSRX2008, where acorn finds no target.
					return /** @type {never} */ (undefined);
				} else if (
					(message === 'Unsyntactic break' || message === 'Unsyntactic continue') &&
					this.#jumpStatement
				) {
					// TypeScript's checker error for the jump (see `#jumpError`): a
					// collecting parse records it and reads on, where acorn finishes the
					// statement. TypeScript reports it on the statement; it covers the
					// keyword here, which the editor's code maps wherever the statement
					// is. The template checks leave the jump to it.
					const statement = this.#jumpStatement;
					statement.metadata = { ...statement.metadata, invalid_jump_target: true };
					this.#raiseCheckerError(
						position,
						this.#jumpError(statement, message === 'Unsyntactic break'),
						word_end(this.input, position),
					);
					return /** @type {never} */ (undefined);
				} else if (message === NESTED_IMPORT_EXPORT) {
					// TypeScript reports each kind of import or export with its own error,
					// on the `import` or `export` (`grammarErrorOnFirstToken`).
					this.#raiseCheckerError(
						position,
						nested_import_export_error(this.input, position),
						word_end(this.input, position),
					);
					return /** @type {never} */ (undefined);
				}
				let error = to_diagnostic(message, kind);
				const leading_async = this.#leadingAsyncMembers.get(position);
				if (leading_async !== undefined) {
					// See `tsParseModifiers`.
					if (
						leading_async &&
						leading_async !== 'acorn' &&
						MEMBER_MODIFIER_ERROR_CODES.has(error.code ?? '')
					) {
						return /** @type {never} */ (undefined);
					}
					position = this.#leadingAsyncModifierPosition(position, message);
				}
				if (kind === TS_ERRORS.REST_ELEMENT_TRAILING_COMMA) {
					({ position, error } = this.#restElementCommaError(position));
				}
				if (this.#collectCheckerLevelError(position, error, kind)) {
					// The raise site goes on parsing (see `CHECKER_LEVEL_ERRORS`).
					return /** @type {never} */ (undefined);
				}
				return this.#throwError(
					position,
					error,
					/** @type {{ checker?: boolean } | undefined} */ (kind)?.checker,
				);
			}

			/**
			 * Throw acorn's error for `error` at `position`, with its code: TSRX's
			 * own, or TypeScript's for a mistake TypeScript also reports. `checker`
			 * marks one TypeScript reports from its checker (see `#isSyntaxError`).
			 * @param {number} position
			 * @param {ReportedError} error
			 * @param {boolean} [checker]
			 * @returns {never}
			 */
			#throwError(position, error, checker = false) {
				try {
					return super.raise(position, error.message);
				} catch (thrown) {
					/** @type {{ code?: string }} */ (thrown).code = error.code;
					if (checker) checker_errors_thrown.add(/** @type {object} */ (thrown));
					throw thrown;
				}
			}

			/**
			 * Where acorn-typescript's error for one of a class member's modifiers
			 * is, which it raises at the member's start: at the modifier, as in
			 * TypeScript, where the member starts with an `async` before its other
			 * modifiers (see `tsParseModifiers`). `Abstract methods can only appear
			 * within an abstract class.` is at `abstract`, `Class methods cannot
			 * have the 'readonly' modifier.` at `readonly`.
			 * @param {number} position The member's start
			 * @param {string | { message?: string }} message
			 * @returns {number}
			 */
			#leadingAsyncModifierPosition(position, message) {
				const text = get_error_message(message);
				const modifier = /^Abstract /.test(text) ? 'abstract' : /'(\w+)' modifier/.exec(text)?.[1];
				if (modifier === undefined) return position;
				regex_word_after_comments.lastIndex = position;
				for (;;) {
					const match = regex_word_after_comments.exec(this.input);
					if (!match || !MEMBER_MODIFIERS_WITH_ASYNC.has(match[1])) return position;
					if (match[1] === modifier) return regex_word_after_comments.lastIndex - modifier.length;
				}
			}

			/**
			 * @param {number} position
			 * @param {string | { message?: string }} message acorn's or
			 *   acorn-typescript's message
			 */
			raiseRecoverable(position, message) {
				const text = get_error_message(message);
				const reserved = regex_strict_mode_reserved_word.exec(text);
				if (reserved) {
					this.#raiseStrictModeReservedWord(position, reserved[1] ?? reserved[2]);
					return;
				}
				if (
					text === IMPORT_META_ESCAPE &&
					decode_identifier_escapes(this.input.slice(this.lastTokStart, this.lastTokEnd)) !== 'meta'
				) {
					// TypeScript reports only the name, which isn't `meta` (TS18061 or
					// TS17012).
					return;
				}
				if (text === LET_LEXICAL_BINDING) {
					// TypeScript's checker reports it only for a `let`, `const` or `using`
					// declaration, after the reserved word, which acorn reports first, and
					// not in a `using` declaration's binding pattern, which it reports
					// instead (TS1492, see `parseVarId`).
					const kind = this.#declaration?.kind;
					if (kind && LEXICAL_DECLARATION_KINDS.has(kind) && !this.#declaration?.usingPattern) {
						this.#raiseCheckerError(position, TS_ERRORS.LET_DECLARATION_NAME);
					}
					return;
				}
				const kind = error_kind(text);
				/** @type {ReportedError} */
				let fallback = to_diagnostic(text, kind);
				if (kind === UPSTREAM_ERRORS.IMPORT_META_PROPERTY && this.#atCallArguments()) {
					fallback = TS_ERRORS.IMPORT_META_PROPERTY_CALL(
						decode_identifier_escapes(this.input.slice(position, this.lastTokEnd)),
					);
				} else if (kind === TS_ERRORS.REST_ELEMENT_TRAILING_COMMA) {
					({ position, error: fallback } = this.#restElementCommaError(position));
				}
				const redeclaration = kind === UPSTREAM_ERRORS.REDECLARED ? this.#redeclaration : null;
				const error =
					redeclaration &&
					!(redeclaration.table && !this.#collect && this.#declaresFunctionLater(position))
						? redeclaration.error
						: fallback;
				if (this.#collectCheckerLevelError(position, error, kind)) {
					if (redeclaration?.table) {
						const records = block_scoped_redeclarations.get(redeclaration.table) ?? [];
						block_scoped_redeclarations.set(redeclaration.table, records);
						this.parseEffects?.willAppend(records);
						records.push({ name: redeclaration.name, pos: position, fallback });
					}
					return;
				}
				if (kind === UPSTREAM_ERRORS.REDECLARED || kind === TS_ERRORS.ARGUMENT_NAME_CLASH) {
					// A strict parse throws these as a `CompileError`, without acorn's
					// location suffix.
					this.#report_recoverable_error(position, error);
					return;
				}
				// acorn's `raiseRecoverable` is its `raise`.
				return this.#throwError(
					position,
					error,
					/** @type {{ checker?: boolean } | undefined} */ (kind)?.checker,
				);
			}

			/**
			 * A word reserved only in strict mode (`let`, `static`, `yield`, …) used
			 * as a name. TypeScript's parser reads it as a name, and its binder reports
			 * TS1214, or TS1213 inside a class, so it's a checker error (see
			 * `CHECKER_LEVEL_ERRORS`): a strict parse throws it, and a collecting one
			 * records it at the word once, as acorn reports a binding name or an
			 * assignment target again after it. acorn reported it as TS1212 and threw
			 * it in every mode for any word but `let`.
			 * @param {number} position
			 * @param {string} word
			 */
			#raiseStrictModeReservedWord(position, word) {
				const error = (
					this.#classDepth > 0
						? TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS
						: TS_ERRORS.STRICT_MODE_RESERVED_WORD
				)(word);
				if (this.#errors?.some((other) => other.pos === position && other.code === error.code)) {
					return;
				}
				if (
					word === 'implements' &&
					this.#declaration?.kind === 'class' &&
					(Parser.acornTypeScript.tokenIsIdentifier(this.type) || this.type.keyword !== undefined)
				) {
					// TypeScript reads `class implements I {}` as a class without a name,
					// which acorn can't, so it stays an error in every mode.
					this.#throwError(position, error);
				}
				// TypeScript's binder doesn't check names in an ambient context
				// (`checkStrictModeIdentifier`), or the names an export specifier
				// exports (see `checkUnreserved`).
				if (this.isAmbientContext || this.#checkingExportSpecifier) return;
				this.#raiseCheckerError(position, error);
			}

			/**
			 * Whether the current token starts the arguments of a call of the
			 * expression just read: `(`, after `?.` or type arguments, or both. A
			 * call of `import.<name>` is TypeScript's TS18061, and otherwise TS17012.
			 */
			#atCallArguments() {
				const errors = this.#errors;
				const errors_length = errors?.length ?? 0;
				const held = this.#hold.held;
				this.#setHeld(null);
				try {
					return this.tsLookAhead(() => {
						try {
							if (this.type === tt.questionDot) this.next();
							if (this.tsMatchLeftRelational()) this.tsParseTypeArgumentsInExpression();
							return this.type === tt.parenL;
						} catch {
							return false;
						}
					});
				} finally {
					if (errors) errors.length = errors_length;
					this.#setHeld(held);
				}
			}

			/**
			 * Record `error` in `errors` when collecting and it is a checker-level
			 * error (`CHECKER_LEVEL_ERRORS`), or hold it while checker errors are held
			 * (see `#holdingErrors`).
			 * @param {number} position
			 * @param {ReportedError} error
			 * @param {unknown} kind Its kind, from `error_kind`
			 * @returns {boolean} Whether the error was recorded, and parsing goes on
			 */
			#collectCheckerLevelError(position, error, kind) {
				if (!CHECKER_LEVEL_ERRORS.has(kind)) return false;
				if (!this.#collect) {
					if (kind === TS_ERRORS.REST_ELEMENT_TRAILING_COMMA && this.type === tt.comma) {
						return this.#strictRestElementComma(position, error);
					}
					// A strict parse that holds the checker errors holds it, as one after
					// a pattern's rest element when acorn converts the pattern, past it.
					if (!this.#hold.held) return false;
					this.#recordCheckerLevelError(position, position + 1, error, true);
					return true;
				}

				if (kind === TS_ERRORS.REST_ELEMENT_TRAILING_COMMA && this.type === tt.comma) {
					// acorn raises this at the comma, then expects the list to close. Skip a
					// trailing comma, as acorn-typescript does in ambient contexts (where
					// it's allowed after a rest parameter); a comma that another element
					// follows is still an error, unless it's an arrow function's parameter.
					// `raiseRecoverable` has moved the error to TypeScript's position.
					if (this.#isAmbientRestParameterTrailingComma()) return false;
					const next = this.lookaheadCharCode();
					if (
						next !== CharCode.closeParen &&
						next !== CharCode.closeBracket &&
						next !== CharCode.closeBrace
					) {
						return this.#readArrowParametersPastRestElement(position, error);
					}
					this.#recordCheckerLevelError(position, position + 1, error);
					this.next();
					return true;
				}

				this.#recordCheckerLevelError(position, position + 1, error);
				return true;
			}

			/**
			 * The comma after a rest element in a strict parse. While checker errors
			 * are held, or in a generic arrow function's parameters, which
			 * acorn-typescript abandons at a `SyntaxError`, read on past it as a
			 * collecting parse does, when it can (see `#collectCheckerLevelError`):
			 * the error is held, or thrown as it is. Otherwise acorn can't read on,
			 * so it's thrown, after the first held error when that comes first, as a
			 * collecting parse records it first (#1264).
			 * @param {number} position
			 * @param {ReportedError} error
			 * @returns {boolean} Whether parsing goes on
			 */
			#strictRestElementComma(position, error) {
				const held = this.#hold.held;
				const list = this.#arrowParameterList;
				if (this.#isAmbientRestParameterTrailingComma()) return false;
				if (held || (list?.generic && list.depth === 0)) {
					const next = this.lookaheadCharCode();
					if (
						next !== CharCode.closeParen &&
						next !== CharCode.closeBracket &&
						next !== CharCode.closeBrace
					) {
						if (this.#readArrowParametersPastRestElement(position, error)) return true;
					} else {
						this.#recordCheckerLevelError(position, position + 1, error, true);
						this.next();
						return true;
					}
				}
				const first = held?.slice().sort(compare_errors)[0];
				if (first && (first.pos ?? 0) < position) this.#throwHeldError(first);
				return false;
			}

			/**
			 * Whether the current token is a comma between a rest parameter and `)` in
			 * an ambient context, which TypeScript allows and acorn-typescript skips.
			 */
			#isAmbientRestParameterTrailingComma() {
				return (
					this.isAmbientContext &&
					this.type === tt.comma &&
					this.lookaheadCharCode() === CharCode.closeParen
				);
			}

			/**
			 * Record a checker-level error once: acorn checks an assignment target
			 * both when converting it and when validating it. An error recorded while
			 * acorn-typescript tries a parse that it then abandons is dropped with the
			 * rest of that parse's effects. While checker errors are held, it goes in
			 * the held ones (see `#holdingErrors`). An error at a modifier that ends
			 * after the modifier's first character ends at its end, as TypeScript
			 * reports it (see `MODIFIER_KEYWORD_ERROR_CODES`).
			 * @param {number} start
			 * @param {number} end
			 * @param {ReportedError} error
			 * @param {boolean} [raised] Whether a strict parse throws it with acorn's
			 *   `raise`, as a `SyntaxError` (see `#releaseErrors`)
			 */
			#recordCheckerLevelError(start, end, error, raised = false) {
				if (end === start + 1 && MODIFIER_KEYWORD_ERROR_CODES.has(error.code ?? '')) {
					end = word_end(this.input, start);
				}
				const held = this.#hold.held;
				const errors = held ?? this.#errors;
				if (errors) {
					if (errors.some((other) => other.pos === start && other.message === error.message)) {
						return;
					}
					this.parseEffects?.willAppend(errors);
				}
				if (!held) {
					this.#report_recoverable_error_range(start, end, error);
					return;
				}
				this.#report_recoverable_error_range(start, end, error, held);
				if (raised) raised_errors.add(held[held.length - 1]);
			}

			/**
			 * A private name outside any class, which TypeScript reports as TS18016.
			 * A strict parse throws it where acorn raises its own error. When
			 * collecting, private-field checks are off (see the constructor), and it
			 * is recorded. One inside a class is noted for `exitClassBody`, as acorn
			 * notes it with the checks on.
			 * @type {Parse.Parser['parsePrivateIdent']}
			 */
			parsePrivateIdent() {
				const outside_class = this.privateNameStack.length === 0;
				if (outside_class && this.options.checkPrivateFields) {
					this.raise(this.start, TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS);
				}
				const node = super.parsePrivateIdent();
				if (outside_class && this.#collect) {
					this.#recordCheckerLevelError(
						/** @type {number} */ (node.start),
						/** @type {number} */ (node.end),
						TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS,
					);
				} else if (this.#collect) {
					const { used } = this.privateNameStack[this.privateNameStack.length - 1];
					this.parseEffects?.willAppend(used);
					used.push(node);
				}
				return node;
			}

			/**
			 * A private name that no class around it declares, which acorn reports
			 * with its private-field checks on, a strict parse throws as TS1111 (for
			 * TypeScript's checker error TS2339 on the property, whose message names
			 * the object's type). When collecting, those checks are off (see the
			 * constructor): record it the same way, at the name (#883).
			 * @type {Parse.Parser['exitClassBody']}
			 */
			exitClassBody() {
				const scope = this.privateNameStack[this.privateNameStack.length - 1];
				const parent = this.privateNameStack.at(-2);
				// acorn-typescript declares no private name for a method without a body
				// (`declare class A { #m(): void; }`), which declares it in TypeScript.
				for (const name of this.#bodilessPrivateMethods.get(scope) ?? []) {
					if (!Object.hasOwn(scope.declared, name)) scope.declared[name] = 'true';
				}
				super.exitClassBody();
				if (!this.#collect) return;
				for (const used of scope.used) {
					const name = /** @type {AST.PrivateIdentifier} */ (used);
					if (Object.hasOwn(scope.declared, name.name)) continue;
					if (parent) {
						// acorn-typescript's `exitClassBody` notes the append.
						parent.used.push(name);
					} else {
						this.#recordCheckerLevelError(
							/** @type {number} */ (name.start),
							/** @type {number} */ (name.end),
							to_diagnostic(`Private field '#${name.name}' must be declared in an enclosing class`),
						);
					}
				}
			}

			/**
			 * `#x in obj` outside any class, which acorn fails at `#x` as an unexpected
			 * token before `parsePrivateIdent` reads it. A strict parse throws
			 * TypeScript's TS18016 instead, as for any other private name there.
			 * @type {Parse.Parser['parseMaybeUnary']}
			 */
			parseMaybeUnary(refDestructuringErrors, sawUnary, incDec, forInit) {
				if (!this.#jsxFile && this.tsMatchLeftRelational() && this.start !== this.#arrowFirstAt) {
					return /** @type {AST.Expression} */ (
						/** @type {unknown} */ (this.#parseTypeAssertion())
					);
				}
				if (
					!sawUnary &&
					!forInit &&
					this.type === tt.privateId &&
					this.privateNameStack.length === 0 &&
					this.options.checkPrivateFields
				) {
					this.raise(this.start, TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS);
				}
				return super.parseMaybeUnary(refDestructuringErrors, sawUnary, incDec, forInit);
			}

			/**
			 * TypeScript reports a name its binder declares twice in one symbol table
			 * as TS2451 where the first declaration bound is a `let`, `const`, or
			 * `using` one, and otherwise as TS2300, which acorn's `Identifier '…' has
			 * already been declared` stands for. Its binder binds the function
			 * declarations of a list that aren't exported before the other
			 * statements. acorn keeps the names of `let`, `const`, and `using`
			 * declarations with those of classes (`lexical`), and a module's or
			 * function's function declarations with its `var`s, so the parser keeps
			 * the kinds apart, and has `raiseRecoverable` report TypeScript's code
			 * (see `#redeclarationError`). The name of a default-exported class
			 * declares the default export in TypeScript, and the name only locally,
			 * where another default-exported class can share it: the two are
			 * multiple default exports (TS2528, see `#reportDuplicateExports`), not a
			 * redeclaration (#1213).
			 * @type {Parse.Parser['declareName']}
			 */
			declareName(name, bindingType, pos) {
				const scope = this.currentScope();
				if (pos === this.#defaultClassNameStart) {
					let names = default_class_names.get(scope);
					if (names?.includes(name)) return;
					if (
						!scope.lexical.includes(name) &&
						!scope.var.includes(name) &&
						!scope.functions.includes(name)
					) {
						if (!names) default_class_names.set(scope, (names = []));
						this.parseEffects?.willAppend(names);
						names.push(name);
					}
				}
				const kind =
					this.#declaration?.scope === scope &&
					(bindingType === BINDING_TYPES.BIND_LEXICAL || bindingType === BINDING_TYPES.BIND_VAR)
						? this.#declaration.kind
						: null;
				const outer = this.#redeclaration;
				this.#redeclaration = this.#redeclarationError(name, bindingType, kind);
				try {
					super.declareName(name, bindingType, pos);
				} finally {
					this.#redeclaration = outer;
				}
				if (kind === 'function') {
					append_name(function_names_of(scope), name, this.parseEffects);
					this.#reportRedeclarationsBeforeFunction(scope, name);
				} else if (kind !== null && kind !== 'var' && kind !== 'class') {
					append_name(block_scoped_names_of(scope), name, this.parseEffects);
				}
			}

			/**
			 * acorn takes a function declaration in a function's body for a `var`,
			 * which may share its name with another function, a `var` or a
			 * parameter. TypeScript's binder reports those, as in a module (TS2300,
			 * or TS2393 for two functions, which TSRX reports as TS2300 in a module
			 * too). Read a function declaration in a function's scope as acorn reads
			 * one at a module's top level, as a lexical one, in a `{ … }` body and a
			 * `@{ … }` body alike (#964).
			 * @type {Parse.Parser['treatFunctionsAsVarInScope']}
			 */
			treatFunctionsAsVarInScope(scope) {
				if (this.inModule && scope.flags & SCOPE_FUNCTION) return false;
				return super.treatFunctionsAsVarInScope(scope);
			}

			/**
			 * The error TypeScript reports for declaring `name` with `bindingType`
			 * here, where acorn finds it declared already, when its code isn't
			 * acorn's TS2300: TS2567 when an enum is either declaration, TS2492 for a
			 * `let`, `const`, or `using` declaration of the parameter of the `catch`
			 * clause whose block it's in, TS2481 for a `var` in a block below one that
			 * declares the name with those, and TS2451 for a variable or class that
			 * redeclares such a name in the same symbol table, unless a function
			 * declaration of the name comes first there.
			 * @param {string} name
			 * @param {number} bindingType
			 * @param {string | null} kind The kind of declaration (see `#declaration`)
			 * @returns {{ name: string, error: Diagnostic, table: Parse.Scope | null } | null}
			 */
			#redeclarationError(name, bindingType, kind) {
				if (bindingType & BIND_FLAGS_TS_ENUM) {
					return { name, error: TS_ERRORS.ENUM_REDECLARED, table: null };
				}
				if (kind === null) return null;
				const found = this.#findDeclaringScope(name, bindingType);
				if (!found) return null;
				const { scope, table } = found;
				if (scope.enums?.includes(name)) {
					return { name, error: TS_ERRORS.ENUM_REDECLARED, table: null };
				}
				const block_scoped = kind !== 'var' && kind !== 'class' && kind !== 'function';
				if (block_scoped && catch_parameter_names.get(scope)?.includes(name)) {
					return { name, error: TS_ERRORS.CATCH_PARAMETER_REDECLARED(name), table: null };
				}
				if (kind === 'function' || !has_name(block_scoped_names_of(scope), name)) return null;
				if (!table) {
					return kind === 'var'
						? { name, error: TS_ERRORS.OUTER_SCOPED_VARIABLE_INITIALIZED(name, name), table: null }
						: null;
				}
				if (has_name(function_names_of(scope), name)) return null;
				return { name, error: TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED(name), table: scope };
			}

			/**
			 * The scope where acorn finds `name` declared when it declares it with
			 * `bindingType` here, and whether that scope is the symbol table the
			 * declaration goes in: the current scope, or for a `var`-style one the
			 * first from there up to its symbol table whose lexical names have it.
			 * @param {string} name
			 * @param {number} bindingType
			 * @returns {{ scope: Parse.Scope, table: boolean } | null}
			 */
			#findDeclaringScope(name, bindingType) {
				if (bindingType !== BINDING_TYPES.BIND_VAR) {
					return { scope: this.currentScope(), table: true };
				}
				for (let i = this.scopeStack.length - 1; i >= 0; i--) {
					const scope = this.scopeStack[i];
					const table = this.#isSymbolTable(i);
					if (scope.lexical.includes(name)) return { scope, table };
					if (table) return null;
				}
				return null;
			}

			/**
			 * Report the exports that TypeScript's binder declares twice, in the module
			 * and in each namespace or ambient module, whose exports are its own: a
			 * name that two export specifiers, `export * as` or `export =` export,
			 * TS2300 `Duplicate identifier '…'.`, and a default export that can't merge
			 * with an earlier one, TS2528 `A module cannot have multiple default
			 * exports.`, as `export default 1; export default 2;` (#882, #1161).
			 * The blocks of one namespace or ambient module share its exports, so
			 * two of them can also declare a name twice (#1213). acorn-typescript
			 * turned acorn's check off, since TypeScript merges some declarations of a
			 * name. They are checker errors: a strict parse throws the first, and a
			 * collecting one records them.
			 * @param {AST.Program} program
			 */
			#reportDuplicateExports(program) {
				/** @type {Array<{ position: number, error: Diagnostic }>} */
				const found = [];
				/** @type {Map<string, ExportBlock[]>} */
				const tables = new Map();
				this.#findExportBlocks(program.body, '', false, tables);
				for (const blocks of tables.values()) {
					this.#findDuplicateExports(blocks, found);
					if (blocks.length > 1) this.#findDuplicateExportedDeclarations(blocks, found);
				}
				// At one position, by code, as tsc sorts them (#1263).
				found.sort(
					(a, b) =>
						a.position - b.position ||
						Number(a.error.code?.slice(2)) - Number(b.error.code?.slice(2)),
				);
				this.#moduleRead = true;
				for (const { position, error } of found) {
					if (!this.#collect) this.#throwError(position, error);
					const errors = this.#errors;
					const length = errors?.length ?? 0;
					this.#recordCheckerLevelError(position, position + 1, error);
					if (!errors || errors.length === length) continue;
					duplicate_export_errors.add(errors[length]);
					// Not after a redeclaration that comes later in the second block of
					// a namespace, say (#1263).
					this.#placeLateError(errors, length);
				}
			}

			/**
			 * Move the error recorded at `length` in `errors`, once the module is
			 * read, among the errors recorded as it was read, by position, as tsc
			 * sorts them.
			 * @param {CompileError[]} errors
			 * @param {number} length
			 */
			#placeLateError(errors, length) {
				const recorded = errors[length];
				const at = errors.findIndex(
					(other, index) => index < length && compare_errors(other, recorded) > 0,
				);
				if (at === -1) return;
				errors.pop();
				errors.splice(at, 0, recorded);
			}

			/**
			 * A strict parse throws a checker error as it reads it, before the module
			 * is read and the exports declared twice are found (see
			 * `#reportDuplicateExports`), such as by two blocks of one namespace.
			 * When one of those comes before it, TypeScript reports that first: throw
			 * it instead (#1263). Only a parse of the whole input can tell, as for
			 * `#declaresFunctionLater`; it's made only once an export or a namespace
			 * or module body has been read, which the first of two declarations of an
			 * export is in, and when the error isn't a syntax error, which TypeScript
			 * reports alone.
			 *
			 * A collecting parse that throws after it recorded a token that starts
			 * no statement (see `#checkStatementStart`) throws the first such error
			 * instead, as it did before it read on after them: a syntax error, which
			 * TypeScript reports before a checker error, and before the syntax
			 * errors after it. Only a parse that reads to the end keeps the file.
			 * @type {Parse.Parser['parseTopLevel']}
			 */
			parseTopLevel(node) {
				// The errors this parse records, after any the caller's list holds.
				const recorded_before = this.#errors?.length ?? 0;
				try {
					return super.parseTopLevel(node);
				} catch (error) {
					const skipped = this.#collect
						? this.#errors
								?.slice(recorded_before)
								.find((recorded) => statement_start_errors.has(recorded))
						: undefined;
					if (skipped) {
						skipped.type = 'fatal';
						throw skipped;
					}
					if (
						!this.#collect &&
						!this.#moduleRead &&
						(this.#exportRead || this.#moduleBodyRead) &&
						!this.#isSyntaxError(error)
					) {
						const before = this.#duplicateExportErrorBefore(
							/** @type {{ pos?: number }} */ (error)?.pos ?? Infinity,
						);
						if (before) {
							this.#throwError(/** @type {number} */ (before.pos), {
								code: before.code,
								message: before.message,
							});
						}
					}
					throw error;
				}
			}

			/**
			 * The first error for an export declared twice
			 * (`duplicate_export_errors`) that a collecting parse of the input
			 * records before `position`, or `undefined`.
			 * @param {number} position
			 * @returns {CompileError | undefined}
			 */
			#duplicateExportErrorBefore(position) {
				const { errors, threw } = this.#parseInputCollecting();
				// A syntax error comes before the module is read, and before them.
				if (threw) return undefined;
				return errors
					.filter((error) => duplicate_export_errors.has(error) && (error.pos ?? 0) < position)
					.sort(compare_errors)[0];
			}

			/**
			 * Add `body`, the statements of a module or of a namespace's block, to
			 * `tables` under `key`, the symbol whose exports it declares, and the
			 * block of each namespace in it under that namespace's key. TypeScript's
			 * binder merges the namespaces of one name in a symbol table, and the
			 * ambient modules of one specifier, so their blocks share one table of
			 * exports. A namespace is in its parent's exports when the parent exports
			 * it: with `export`, as the inner names of `A.B`, or in an ambient block
			 * without export declarations, which exports each of its declarations.
			 * Otherwise it's local to the block, as are ambient modules and
			 * `declare global`.
			 * @param {AST.Node[]} body
			 * @param {string} key
			 * @param {boolean} ambient Whether `body` is in an ambient context
			 * @param {Map<string, ExportBlock[]>} tables
			 * @param {AST.Node[][]} [parents] The statement lists around `body`,
			 *   innermost first
			 */
			#findExportBlocks(body, key, ambient, tables, parents = []) {
				let blocks = tables.get(key);
				if (!blocks) tables.set(key, (blocks = []));
				const block = `${key}#${blocks.length}`;
				const exports_all = ambient && !body.some(is_export_declaration);
				blocks.push({ body, block, exports_all, parents });
				for (const statement of body) {
					const exported = statement.type === 'ExportNamedDeclaration';
					/** @type {AST.Node | null | undefined} */
					let module = exported ? statement.declaration : statement;
					if (module?.type !== 'TSModuleDeclaration') continue;
					const id = /** @type {AST.Identifier | AST.Literal} */ (module.id);
					let module_key =
						module.kind === 'global'
							? `${block} global`
							: id.type === 'Literal'
								? `${block} ${JSON.stringify(id.value)}`
								: `${exported || exports_all ? key : block}.${id.name}`;
					const module_ambient = ambient || module.declare === true;
					while (module.body?.type === 'TSModuleDeclaration') {
						module = module.body;
						module_key += `.${/** @type {AST.Identifier} */ (module.id).name}`;
					}
					if (module.body?.type === 'TSModuleBlock') {
						this.#findExportBlocks(module.body.body, module_key, module_ambient, tables, [
							body,
							...parents,
						]);
					}
				}
			}

			/**
			 * Add to `found` the declarations that two of `blocks`, the blocks of one
			 * namespace or ambient module, export with one name, where TypeScript's
			 * binder declares it twice in their shared exports: TS2567 when an enum is
			 * among them, TS2451 `Cannot redeclare block-scoped variable '…'.` when a
			 * `let` or `const` declaration comes before, and otherwise TS2300
			 * `Duplicate identifier '…'.`, at each name, as written. The binder
			 * declares each block's functions first. Two declarations in one block
			 * are the scope check's (see `declareName`), which reports the second as
			 * it reads it, so they're left to it. A namespace declares its name as a
			 * value only when it's instantiated (`module_instance_state`), and
			 * otherwise shares it with anything (#1263). An export specifier and
			 * `export * as` are aliases, as `export import` is: two of them are
			 * `#findDuplicateExports`'s, and one with an `export import` is reported
			 * here.
			 * @param {ExportBlock[]} blocks
			 * @param {Array<{ position: number, error: Diagnostic }>} found
			 */
			#findDuplicateExportedDeclarations(blocks, found) {
				/** @typedef {{ name: string, written: string, position: number, block: string, includes: number, excludes: number, specifier: boolean }} Entry */
				/** @type {Entry[]} */
				const entries = [];
				for (const { body, block, exports_all, parents } of blocks) {
					/** @type {Entry[]} */
					const functions = [];
					/** @type {Entry[]} */
					const others = [];
					for (const statement of body) {
						if (
							(statement.type === 'ExportNamedDeclaration' && !statement.declaration) ||
							(statement.type === 'ExportAllDeclaration' && statement.exported)
						) {
							const names =
								statement.type === 'ExportAllDeclaration'
									? [statement.exported]
									: statement.specifiers.map((specifier) => specifier.exported);
							for (const exported of /** @type {Array<AST.Identifier | AST.Literal>} */ (names)) {
								const name =
									exported.type === 'Identifier' ? exported.name : String(exported.value);
								if (name === 'default') continue;
								others.push({
									name,
									written: this.input.slice(/** @type {number} */ (exported.start), exported.end),
									position: /** @type {number} */ (exported.start),
									block,
									includes: SYMBOL_ALIAS,
									excludes: SYMBOL_ALIAS,
									specifier: true,
								});
							}
							continue;
						}
						/** @type {AST.Node | null | undefined} */
						let declaration = null;
						if (statement.type === 'ExportNamedDeclaration') {
							declaration = statement.declaration;
						} else if (statement.type === 'TSImportEqualsDeclaration') {
							// Only `export` exports an import alias.
							if (statement.isExport) declaration = statement;
						} else if (exports_all) {
							declaration = statement;
						}
						if (!declaration) continue;
						if (declaration.type === 'TSModuleDeclaration') {
							if (declaration.id.type !== 'Identifier') continue;
							const instantiated =
								module_instance_state(declaration, [body, ...parents], new Map()) !==
								MODULE_NON_INSTANTIATED;
							others.push({
								name: declaration.id.name,
								written: declaration.id.name,
								position: /** @type {number} */ (declaration.id.start),
								block,
								includes: instantiated ? SYMBOL_VALUE_MODULE : SYMBOL_NAMESPACE_MODULE,
								excludes: instantiated
									? SYMBOL_VALUE &
										~(SYMBOL_FUNCTION | SYMBOL_CLASS | SYMBOL_REGULAR_ENUM | SYMBOL_VALUE_MODULE)
									: 0,
								specifier: false,
							});
							continue;
						}
						const symbols = exported_declaration_symbols(declaration);
						if (!symbols) continue;
						for (const id of symbols.names) {
							(is_function_declaration(declaration) ? functions : others).push({
								name: id.name,
								written: id.name,
								position: /** @type {number} */ (id.start),
								block,
								includes: symbols.includes,
								excludes: symbols.excludes,
								specifier: false,
							});
						}
					}
					entries.push(...functions, ...others);
				}
				/** @type {Map<string, { flags: number, declarations: Entry[] }>} */
				const symbols = new Map();
				/** @type {Set<string>} */
				const reported = new Set();
				for (const entry of entries) {
					const symbol = symbols.get(entry.name);
					if (!symbol) {
						symbols.set(entry.name, { flags: entry.includes, declarations: [entry] });
						continue;
					}
					if ((symbol.flags & entry.excludes) === 0) {
						symbol.flags |= entry.includes;
						symbol.declarations.push(entry);
						continue;
					}
					if (symbol.declarations.every((other) => other.block === entry.block)) continue;
					if (entry.specifier && symbol.declarations.every((other) => other.specifier)) continue;
					for (const other of [...symbol.declarations, entry]) {
						const error =
							(symbol.flags | entry.includes) & (SYMBOL_CONST_ENUM | SYMBOL_REGULAR_ENUM)
								? TS_ERRORS.ENUM_REDECLARED
								: symbol.flags & SYMBOL_BLOCK_SCOPED_VARIABLE
									? TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED(other.written)
									: TS_ERRORS.DUPLICATE_IDENTIFIER(other.written);
						const id = `${other.position} ${error.message}`;
						if (reported.has(id) || this.#redeclarationRecorded(other.position)) continue;
						reported.add(id);
						found.push({ position: other.position, error });
					}
				}
			}

			/**
			 * Whether the scope check has recorded a redeclaration at `position`.
			 * @param {number} position
			 */
			#redeclarationRecorded(position) {
				return (
					this.#errors?.some(
						(error) =>
							error.pos === position &&
							(error.code === UPSTREAM_ERRORS.REDECLARED.code ||
								error.code === TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED.code ||
								error.code === TS_ERRORS.ENUM_REDECLARED.code),
					) ?? false
				);
			}

			/**
			 * Add to `found` the exports of `blocks`, the statements of a module or of
			 * the blocks of one namespace, that TypeScript's binder declares twice.
			 * Like the binder, this declares each block's function declarations
			 * first, then its other statements in order. A declaration that can't share
			 * the symbol of its name with the ones before it reports each of them and
			 * itself, at its name, or at `export`: TS2528 when it's a default export
			 * (not `export * as default`), and otherwise TS2300, with each one's name as
			 * written. A declaration reports a message once.
			 * @param {ExportBlock[]} blocks
			 * @param {Array<{ position: number, error: Diagnostic }>} found
			 */
			#findDuplicateExports(blocks, found) {
				/** @type {Map<string, { flags: number, declarations: Array<{ position: number, name: string }> }>} */
				const symbols = new Map();
				/** @type {Set<string>} */
				const reported = new Set();
				/**
				 * @param {string} key The name it declares: `default` for a default
				 *   export, `export=` for `export =`
				 * @param {string} name The name as written, for TS2300
				 * @param {number} position
				 * @param {number} includes
				 * @param {number} excludes
				 * @param {boolean} default_export
				 */
				const declare = (key, name, position, includes, excludes, default_export) => {
					const declaration = { position, name };
					const symbol = symbols.get(key);
					if (!symbol) {
						symbols.set(key, { flags: includes, declarations: [declaration] });
						return;
					}
					if ((symbol.flags & excludes) === 0) {
						symbol.flags |= includes;
						symbol.declarations.push(declaration);
						return;
					}
					for (const other of [...symbol.declarations, declaration]) {
						const error = default_export
							? TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS
							: TS_ERRORS.DUPLICATE_IDENTIFIER(other.name);
						const id = `${other.position} ${error.message}`;
						if (reported.has(id)) continue;
						reported.add(id);
						found.push({ position: other.position, error });
					}
				};
				/**
				 * The name an export specifier or `export * as` exports. A string name is
				 * the name it spells.
				 * @param {AST.Identifier | AST.Literal} exported
				 * @param {boolean} specifier Whether an export specifier exports it, which
				 *   as `default` is a default export
				 */
				const declare_alias = (exported, specifier) => {
					const start = /** @type {number} */ (exported.start);
					const key = exported.type === 'Identifier' ? exported.name : String(exported.value);
					const name = this.input.slice(start, exported.end);
					declare(key, name, start, SYMBOL_ALIAS, SYMBOL_ALIAS, specifier && key === 'default');
				};
				/**
				 * The expression of a default export or `export =`, which can't share its
				 * symbol: an alias when it's a name or a class (see `is_alias_expression`),
				 * reported at a name, and otherwise at `export`.
				 * @param {string} key
				 * @param {AST.Node} statement
				 * @param {AST.Node} expression
				 */
				const declare_expression = (key, statement, expression) => {
					const named = expression.type === 'Identifier' && !expression.metadata?.parenthesized;
					declare(
						key,
						key,
						/** @type {number} */ ((named ? expression : statement).start),
						is_alias_expression(expression) ? SYMBOL_ALIAS : SYMBOL_PROPERTY,
						~0,
						key === 'default',
					);
				};
				/** @param {AST.Node} statement */
				const declare_statement = (statement) => {
					if (statement.type === 'ExportDefaultDeclaration') {
						const declaration = /** @type {AST.Node} */ (statement.declaration);
						const id = /** @type {{ id?: AST.Identifier | null }} */ (declaration).id;
						const at = /** @type {number} */ ((id ?? statement).start);
						if (is_function_declaration(declaration)) {
							declare(
								'default',
								'default',
								at,
								SYMBOL_FUNCTION,
								SYMBOL_VALUE & ~(SYMBOL_FUNCTION | SYMBOL_VALUE_MODULE | SYMBOL_CLASS),
								true,
							);
						} else if (declaration.type === 'ClassDeclaration') {
							declare(
								'default',
								'default',
								at,
								SYMBOL_CLASS,
								(SYMBOL_VALUE | SYMBOL_TYPE) &
									~(SYMBOL_VALUE_MODULE | SYMBOL_INTERFACE | SYMBOL_FUNCTION),
								true,
							);
						} else if (declaration.type === 'TSInterfaceDeclaration') {
							declare(
								'default',
								'default',
								at,
								SYMBOL_INTERFACE,
								SYMBOL_TYPE & ~(SYMBOL_INTERFACE | SYMBOL_CLASS),
								true,
							);
						} else {
							declare_expression('default', statement, declaration);
						}
					} else if (statement.type === 'TSExportAssignment') {
						declare_expression('export=', statement, statement.expression);
					} else if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) {
						for (const specifier of statement.specifiers) {
							declare_alias(/** @type {AST.Identifier | AST.Literal} */ (specifier.exported), true);
						}
					} else if (statement.type === 'ExportAllDeclaration' && statement.exported) {
						declare_alias(/** @type {AST.Identifier | AST.Literal} */ (statement.exported), false);
					}
				};
				/** @param {AST.Node} statement */
				const exports_function = (statement) =>
					statement.type === 'ExportDefaultDeclaration' &&
					is_function_declaration(/** @type {AST.Node} */ (statement.declaration));
				for (const { body } of blocks) {
					for (const statement of body) {
						if (exports_function(statement)) declare_statement(statement);
					}
					for (const statement of body) {
						if (!exports_function(statement)) declare_statement(statement);
					}
				}
			}

			/**
			 * When collecting, a function declaration of `name` in `scope` comes first
			 * in TypeScript's binder, so the redeclarations of the name recorded
			 * there as TS2451 are TS2300, acorn's error.
			 * @param {Parse.Scope} scope
			 * @param {string} name
			 */
			#reportRedeclarationsBeforeFunction(scope, name) {
				const records = block_scoped_redeclarations.get(scope);
				if (!records || !this.#errors) return;
				// Also an error held while the statement around it is read (see
				// `#holdingErrors`).
				const errors = this.#hold.held ? [...this.#hold.held, ...this.#errors] : this.#errors;
				for (const record of records) {
					if (record.name !== name) continue;
					const error = errors.find(
						(error) =>
							error.pos === record.pos &&
							error.code === TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED.code,
					);
					if (!error) continue;
					this.parseEffects?.willSet(error, 'code');
					this.parseEffects?.willSet(error, 'message');
					error.code = record.fallback.code;
					error.message = record.fallback.message;
				}
			}

			/**
			 * Whether a strict parse throwing TS2451 at `position` has a function
			 * declaration of the name later in the list, which TypeScript binds
			 * first, so that it's TS2300. Only a parse of the rest can tell: it
			 * collects the errors of the input, which `#reportRedeclarationsBeforeFunction`
			 * corrects, and gives the code it records at `position`. It's needed only
			 * where a `function` keyword follows, which can't be written with an
			 * escape; a comment or an escaped name can come between it and the name.
			 * @param {number} position
			 */
			#declaresFunctionLater(position) {
				if (!/\bfunction\b/.test(this.input.slice(position))) return false;
				// The errors recorded before a syntax error still tell.
				const { errors } = this.#parseInputCollecting();
				return (
					errors.find((error) => error.pos === position)?.code === UPSTREAM_ERRORS.REDECLARED.code
				);
			}

			/**
			 * The errors a collecting parse of the input records, and whether it
			 * throws, for a strict parse to tell what it throws (see
			 * `#declaresFunctionLater` and `parseTopLevel`).
			 * @returns {{ errors: CompileError[], threw: boolean }}
			 */
			#parseInputCollecting() {
				if (this.#inputCollected) return this.#inputCollected;
				/** @type {CompileError[]} */
				const errors = [];
				try {
					/** @type {typeof acorn.Parser} */ (/** @type {unknown} */ (this.constructor)).parse(
						this.input,
						/** @type {acorn.Options} */ ({
							sourceType: this.options.sourceType,
							ecmaVersion: this.options.ecmaVersion,
							allowReturnOutsideFunction: this.options.allowReturnOutsideFunction,
							locations: true,
							preserveParens: this.options.preserveParens,
							tsrxOptions: {
								filename: this.#filename,
								collect: true,
								errors,
								stopAtStatementStart: true,
							},
						}),
					);
				} catch {
					return (this.#inputCollected = { errors, threw: true });
				}
				return (this.#inputCollected = { errors, threw: false });
			}

			/**
			 * See `parseTopLevel`.
			 * @type {Parse.Parser['parseExport']}
			 */
			parseExport(node, exports) {
				this.#exportRead = true;
				return super.parseExport(node, exports);
			}

			/**
			 * Whether the scope at `index` in `scopeStack` is a symbol table of its own
			 * in TypeScript's binder, where a `var` in a block below it is declared: a
			 * module, a function, a class static block, or a namespace's body.
			 * @param {number} index
			 */
			#isSymbolTable(index) {
				const flags = this.scopeStack[index].flags;
				if (flags & TABLE_SCOPE_FLAGS) return true;
				return (
					flags === TS_SCOPE_OTHER &&
					index > 0 &&
					(this.scopeStack[index - 1].flags & TS_SCOPE_TS_MODULE) !== 0
				);
			}

			/**
			 * acorn throws `Unexpected token` for a `const` without an initializer
			 * outside an ambient context. TypeScript parses it and reports TS1155 from
			 * the checker. `parseVarStatement` and `parseVar` (a `for` head) let
			 * `const` declarators omit the initializer, and `parseVarId` reports the
			 * error for a name, which a strict parse throws and a collecting one
			 * records (#963), or throws acorn's error for a pattern.
			 * @template T
			 * @param {AST.VariableDeclaration} node
			 * @param {string} kind
			 * @param {boolean | undefined} allowMissingInitializer
			 * @param {(allowMissingInitializer: boolean) => T} parse
			 * @returns {T}
			 */
			#parseConstWithoutInitializer(node, kind, allowMissingInitializer, parse) {
				const outer = this.#readingConstWithoutInitializer;
				// That declaration, not one inside it.
				const declared = node.start === this.#declaredUsingStart;
				this.#readingConstWithoutInitializer =
					(kind === 'const' || kind === 'using' || kind === 'await using') &&
					!allowMissingInitializer &&
					!this.isAmbientContext &&
					!declared;
				try {
					return parse(
						!!allowMissingInitializer || declared || this.#readingConstWithoutInitializer,
					);
				} finally {
					this.#readingConstWithoutInitializer = outer;
				}
			}

			/**
			 * acorn-typescript's `parseVarStatement` calls acorn's `parseVar` itself
			 * (`super.parseVar`), not the `parseVar` below, so the two never apply to
			 * the same declaration.
			 * @param {AST.VariableDeclaration} node
			 * @param {string} kind
			 * @param {boolean} [allowMissingInitializer]
			 */
			parseVarStatement(node, kind, allowMissingInitializer) {
				if ((kind === 'const' || kind === 'var') && this.#isEmptyDeclarationList()) {
					return this.#parseEmptyVarStatement(node, kind);
				}
				return this.#parseConstWithoutInitializer(node, kind, allowMissingInitializer, (allow) =>
					super.parseVarStatement(node, kind, allow),
				);
			}

			/**
			 * Whether no declarator follows the `const` or `var` at the current token
			 * where TypeScript's parser ends an empty declaration list: the next token
			 * can't start a declarator, and it is `;`, `}`, or the end of the input,
			 * or a line break comes before it (`isVariableDeclaratorListTerminator`).
			 */
			#isEmptyDeclarationList() {
				const next = this.lookahead();
				if (
					Parser.acornTypeScript.tokenIsIdentifier(next.type) ||
					next.type === tt.braceL ||
					next.type === tt.bracketL ||
					next.type === tt.privateId
				) {
					return false;
				}
				return (
					next.type === tt.semi ||
					next.type === tt.braceR ||
					next.type === tt.eof ||
					regex_line_break.test(this.input.slice(this.end, next.start))
				);
			}

			/**
			 * Whether no declarator follows the `var`, `let`, or `const` of a `for`
			 * head at the current token, where TypeScript's parser ends an empty
			 * declaration list: as in a statement (`#isEmptyDeclarationList`), before
			 * `in`, or before `of` when a name and `)` follow it
			 * (`canFollowContextualOfKeyword`), as in `for (const of x)`. Otherwise
			 * `of` is the declarator's name, as in `for (const of of x)`.
			 */
			#isEmptyForDeclarationList() {
				if (this.#isEmptyDeclarationList()) return true;
				const next = this.lookahead();
				return (
					next.type === tt._in ||
					(this.isContextualWithState('of', next) &&
						Parser.acornTypeScript.tokenIsIdentifier(this.lookahead(2).type) &&
						this.lookahead(3).type === tt.parenR)
				);
			}

			/**
			 * acorn reads a declarator right after `const` or `var`, and throws
			 * `Unexpected token` when none follows, as while a declaration is being
			 * typed. TypeScript parses an empty declaration list and reports TS1123
			 * from the checker. Finish the declaration with no declarators, as
			 * acorn-typescript's `parseVarStatement` would, and report TS1123, which a
			 * strict parse throws and a collecting one records (#963).
			 * @param {AST.VariableDeclaration} node
			 * @param {'const' | 'var'} kind
			 */
			#parseEmptyVarStatement(node, kind) {
				this.#parseEmptyDeclarationList(node, kind);
				this.semicolon();
				return this.finishNode(node, 'VariableDeclaration');
			}

			/**
			 * Read the keyword of a declaration that has no declarators, and report
			 * TS1123 right after it, where TypeScript reports it (see
			 * `#recordCheckerLevelError`, which throws it in a strict parse).
			 * @param {AST.VariableDeclaration} node
			 * @param {AST.VariableDeclaration['kind']} kind
			 */
			#parseEmptyDeclarationList(node, kind) {
				this.next();
				node.declarations = [];
				node.kind = kind;
				this.#recordCheckerLevelError(
					this.lastTokEnd,
					this.lastTokEnd,
					TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY,
				);
			}

			/**
			 * @param {AST.VariableDeclaration} node
			 * @param {boolean} isFor
			 * @param {string} kind
			 * @param {boolean} [allowMissingInitializer]
			 */
			parseVar(node, isFor, kind, allowMissingInitializer) {
				return this.#parseConstWithoutInitializer(node, kind, allowMissingInitializer, (allow) =>
					super.parseVar(node, isFor, kind, allow),
				);
			}

			/**
			 * Whether a `using` or `await using` declaration starts at the current
			 * token, as TypeScript's parser reads one (`isUsingDeclaration`,
			 * `isAwaitUsingDeclaration`): `using` before a name or `{` on its line,
			 * after `await` on any line. acorn reads one only before a name, with
			 * `using` on the line of `await`, so `using {x} = y;` was the name
			 * `using` (TS1434), and `await` with `using x = y;` on the next line,
			 * which TypeScript compiles to `await using x = y;`, an `await`
			 * expression (`';' expected.`). A binding pattern is TypeScript's checker
			 * error (see `parseVarId`). In a `for` head, `await using of` is a
			 * declaration too, as in TypeScript, and as acorn reads it with `using` on
			 * the line of `await`: `for (await` with `using of = x;;)` on the next line;
			 * and so is `using of` before `=`, `:` or `;`, on any line.
			 * @param {boolean} isAwaitUsing
			 * @param {boolean} isFor
			 */
			isUsingKeyword(isAwaitUsing, isFor) {
				if (super.isUsingKeyword(isAwaitUsing, isFor)) return true;
				if (!this.isContextual(isAwaitUsing ? 'await' : 'using')) return false;
				const using = isAwaitUsing ? this.lookahead() : this.getCurLookaheadState();
				if (using.type !== tt.name || this.input.slice(using.start, using.end) !== 'using') {
					return false;
				}
				// What follows `using` is read from the text, as acorn reads it: a
				// token read ahead there would take a `/` for a regular expression's
				// (`await using / x`).
				const next = this.#wordAt(using.end);
				if (!next) return false;
				if (isFor && !isAwaitUsing && next.name === 'of') {
					// acorn reads `using of` as a declaration in a `for` head only before
					// `=` on its line, and TypeScript before `=`, `:` or `;` on any line
					// (`nextTokenIsBindingIdentifierOrStartOfDestructuringOnSameLine`).
					const after = this.#wordAt(next.end);
					return (
						after !== null &&
						(after.word === ':' ||
							after.word === ';' ||
							(after.word === '=' && !/[=>]/.test(this.input[after.end] ?? '')))
					);
				}
				if (regex_line_break.test(this.input.slice(using.end, next.start))) return false;
				if (next.word === '{') return true;
				// A name, not a reserved word (TypeScript's `isBindingIdentifier`).
				return (
					isAwaitUsing &&
					next.name !== null &&
					!this.keywords.test(next.name) &&
					next.name !== 'enum'
				);
			}

			/**
			 * The word, or other character, after whitespace and comments from
			 * `position`, where it starts and ends, and the name it spells, if any.
			 * @param {number} position
			 * @returns {{ word: string, name: string | null, start: number, end: number } | null}
			 */
			#wordAt(position) {
				regex_next_token.lastIndex = position;
				const match = regex_next_token.exec(this.input);
				if (!match) return null;
				const word = match[1];
				const end = match.index + match[0].length;
				const name = !regex_word_start.test(word)
					? null
					: word.includes('\\')
						? decode_identifier_name(word)
						: word;
				return { word, name, start: end - word.length, end };
			}

			/**
			 * A `using` or `await using` declarator's name can be a binding pattern
			 * where TypeScript's parser reads one (see `isUsingKeyword`, and any
			 * declarator after the first), which its checker reports, TS1492
			 * `'using' declarations may not have binding patterns.`, at the pattern,
			 * and nothing else about the declarator: a strict parse throws it, and a
			 * collecting one records it and keeps the pattern. It comes before the
			 * errors in the pattern, which are held until it's read, and TypeScript
			 * doesn't report it after a syntax error (see `parseStatement`). acorn
			 * read only a name there.
			 * @param {AST.VariableDeclarator} decl
			 * @param {AST.VariableDeclaration['kind']} kind
			 */
			parseVarId(decl, kind) {
				const outer = this.#declaration;
				const pattern =
					(kind === 'using' || kind === 'await using') &&
					(this.type === tt.braceL || this.type === tt.bracketL);
				this.#declaration = { kind, scope: this.currentScope(), usingPattern: pattern };
				try {
					if (!pattern) {
						super.parseVarId(decl, kind);
					} else {
						// acorn's and acorn-typescript's reading of a `let` declarator's
						// name, whose binding is lexical too.
						const start = this.start;
						/** @type {CompileError[]} */
						const held = [];
						decl.id = this.#holdingErrors(held, () => {
							const id = this.parseBindingAtom();
							this.checkLValPattern(id, BINDING_TYPES.BIND_LEXICAL);
							this.#recordCheckerLevelError(
								start,
								this.lastTokEnd,
								TS_ERRORS.USING_BINDING_PATTERN(kind),
							);
							return id;
						});
						// Dropped after a syntax error.
						for (const error of held) if (error.code === 'TS1492') deferred_errors.add(error);
						this.#releaseUsingErrors(held);
						const type = this.tsTryParseTypeAnnotation();
						if (type) {
							/** @type {AST.Pattern} */ (decl.id).typeAnnotation = type;
							this.resetEndLocation(decl.id);
						}
						// TypeScript reports nothing else about the declarator, so not a
						// missing initializer, which acorn's `parseVar` checks next.
						this.#usingPatternEnd = this.lastTokEnd;
						return;
					}
				} finally {
					this.#declaration = outer;
				}
				// acorn's check in `parseVar`, which reads the initializer next.
				if (
					!this.#readingConstWithoutInitializer ||
					this.type === tt.eq ||
					this.type === tt._in ||
					this.isContextual('of')
				) {
					return;
				}
				if (decl.id.type !== 'Identifier') this.unexpected();
				const start = /** @type {number} */ (decl.id.start);
				// The name as written, escapes and all, without its type.
				regex_escaped_identifier.lastIndex = start;
				const end = regex_escaped_identifier.test(this.input)
					? regex_escaped_identifier.lastIndex
					: start + 1;
				this.#recordCheckerLevelError(start, end, TS_ERRORS.DECLARATION_NOT_INITIALIZED(kind));
			}

			/**
			 * Records the list's closing token for `parseBindingListItem`: `)` for
			 * parameters, `]` for an array pattern. A function's, method's or
			 * signature's own parameters (see `#ownParameterList`) hold their checker
			 * errors until it's known whether there is a body (see `parseFunctionBody`
			 * and `tsFillSignature`).
			 * @type {Parse.Parser['parseBindingList']}
			 */
			parseBindingList(close, allowEmpty, allowTrailingComma, allowModifiers) {
				const outer = this.#bindingListClose;
				const outer_generic_arrow = this.#readingGenericArrowParameters;
				const outer_list = this.#parameterList;
				const own = this.#ownParameterList;
				/** @type {{ outside: boolean, held: CompileError[], deferred: CompileError[] } | null} */
				const list =
					own && close === tt.parenR && this.lastTokStart === own.start
						? { outside: own.outside, held: [], deferred: [] }
						: null;
				const kind = list ? own?.kind : null;
				if (list) this.#ownParameterList = null;
				this.#parameterList = list;
				this.#bindingListClose = close;
				// acorn-typescript reads the parameters of `async <T,>(…) =>` with
				// `parseBindingList` (see `parseBindingListItem`).
				this.#readingGenericArrowParameters =
					close === tt.parenR && this.#genericArrowFunction?.parametersStart === this.lastTokStart;
				if (close === tt.parenR && allowModifiers === undefined) {
					// UPSTREAM(sveltejs/acorn-typescript#136): remove once a release includes the fix
					// A function's parameters, which acorn's `parseFunctionParams` reads
					// with no `allowModifiers` (a method's pass `true`). TypeScript's
					// parser reads parameter property modifiers before them too, and its
					// checker reports them (TS2369). Pass `false`, so that
					// acorn-typescript reads the modifiers and raises TS2369, which `raise`
					// records when collecting, instead of failing at them: `public` as a
					// reserved word, or the name after `readonly` (#963). A strict parse
					// of a generic async arrow function's parameters passes `true`:
					// acorn-typescript takes an error in them for a sign that it isn't
					// one, and `parseFunctionBody` reports TS2369 (#1162).
					allowModifiers = !this.#collect && this.#readingGenericArrowParameters;
				}
				const outer_hold = this.#hold.held;
				// A signature's, or a function's or method's, which can have no body:
				// their errors come with the TS2371 of a default, which is found once it's
				// known that there is no body (see `#checkSignatureParameter` and
				// `parseFunctionBody`), so hold them all from the start (#964). Without a
				// body, TypeScript's checker doesn't check a default, so the TS7060 in it
				// goes (#1315).
				if (list) this.#setHeld(list.held);
				/** @type {AST.Pattern[]} */
				let params;
				/** @type {CompileError[] | null} */
				const recorded = !this.#collect && this.#readingGenericArrowParameters ? [] : null;
				const array = close === tt.bracketR;
				if (array) this.#openBrackets++;
				try {
					params = recorded
						? // A strict parse of a generic async arrow function's parameters reads
							// them as a collecting one does: acorn-typescript takes an error in
							// them for a sign that it isn't one, which `async <T>(...a, b)`, a
							// call, isn't. `parseFunctionBody` reports them once the arrow
							// function is read (#1162, #1264).
							this.#asCollecting(
								() =>
									this.#parseBindingListPastRestElement(
										close,
										allowEmpty,
										allowTrailingComma,
										allowModifiers,
									),
								recorded,
							)
						: this.#collect
							? this.#parseBindingListPastRestElement(
									close,
									allowEmpty,
									allowTrailingComma,
									allowModifiers,
								)
							: super.parseBindingList(close, allowEmpty, allowTrailingComma, allowModifiers);
				} catch (error) {
					this.#hold.held = outer_hold;
					if (list?.held.length) this.#abandonHeldErrors(list.held, error);
					const arrow = this.#genericArrowFunction;
					if (this.#readingGenericArrowParameters && arrow?.reserved) {
						this.#abandonReservedArrow(arrow, error);
					}
					throw error;
				} finally {
					this.#bindingListClose = outer;
					this.#readingGenericArrowParameters = outer_generic_arrow;
					this.#parameterList = outer_list;
					this.#setHeld(outer_hold);
					if (array) this.#openBrackets--;
				}
				if (recorded) generic_arrow_parameter_errors.set(params, recorded);
				if (list?.deferred.length) deferred_parameter_errors.set(params, list.deferred);
				if (list && own?.abstract) abstract_method_parameters.add(params);
				let method_held = false;
				if (list && kind === 'method') {
					// `parseMethod` raises TS2369 for a rest parameter property, and for a
					// parameter property on a constructor without a body, once the method
					// is read. Raise it with the errors held here, to come by position with
					// the duplicate names (#1264).
					const bodiless = !list.outside && this.type !== tt.braceL && this.type !== tt.colon;
					for (const param of params) {
						const property = /** @type {AST.Node} */ (param).type === 'TSParameterProperty';
						const start = property
							? /** @type {number} */ (param.start)
							: this.#restParameterProperties.get(param);
						if (start === undefined || (list.outside ? property : !bodiless)) continue;
						const length = list.held.length;
						this.#hold.held = list.held;
						this.#recordCheckerLevelError(
							start,
							start + 1,
							TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
							true,
						);
						this.#hold.held = outer_hold;
						if (list.outside && list.held.length > length) {
							const error = list.held[list.held.length - 1];
							deferred_errors.add(error);
							list.deferred.push(error);
						}
					}
					if (list.deferred.length > 0) {
						// A method's TS2369 comes once the method is read, after the errors
						// in its body before it, and not after a syntax error in its body,
						// which TypeScript reports alone. Hold the body's errors with it
						// until then (see `parseMethod`) (#1264).
						list.held.push(...this.#parameterClashErrors(params));
						this.#methodHeld = { held: list.held, outer: outer_hold };
						this.#hold.held = list.held;
						method_held = true;
					}
				}
				if (method_held) {
					// See above.
				} else if (list && kind === 'signature' && this.#signatureErrors) {
					// A signature's duplicate names too, which `checkParams` doesn't
					// check, once the signature is read (see `tsFillSignature`) (#1264).
					this.#signatureErrors.push(...list.held, ...this.#parameterClashErrors(params, true));
				} else if (list) {
					// With the TS2371 of each default, from `parseFunctionBody` (#964).
					function_parameter_errors.set(params, [
						...list.held,
						...this.#parameterClashErrors(params),
					]);
				}
				return params;
			}

			/**
			 * Report the errors held while `params`, a function's, a method's or a
			 * signature's own parameters, were read, with the duplicate names in them,
			 * in the order TypeScript reports them: by position, so `m(x, public x)`
			 * gives TS2300 at the first `x` before TS2369. `checkParams` then leaves
			 * the duplicates out (#1214).
			 * @param {AST.Pattern[]} params
			 * @param {CompileError[]} held
			 * @param {boolean} [logged] See `#parameterClashErrors`
			 */
			#reportParameterList(params, held, logged = false) {
				this.#releaseErrors([...held, ...this.#parameterClashErrors(params, logged)]);
			}

			/**
			 * The errors for the names that `params` bind twice, as `checkParams`
			 * finds them, which it then leaves out. A collecting parse records them
			 * outside acorn-typescript's undo log, as `checkParams` does, unless
			 * `logged`: a signature's, which can be in type arguments that
			 * acorn-typescript tries and abandons (`a < (b, b) => c`).
			 * @param {AST.Pattern[]} params
			 * @param {boolean} [logged]
			 * @returns {CompileError[]}
			 */
			#parameterClashErrors(params, logged = false) {
				/** @type {CompileError[]} */
				const clashes = [];
				const records = this.#findParameterClashes(params);
				if (!records) return clashes;
				parameter_lists_with_clashes.add(params);
				for (const { start, end } of records) {
					this.#report_recoverable_error_range(start, end, TS_ERRORS.ARGUMENT_NAME_CLASH, clashes);
					if (!logged) unlogged_errors.add(clashes[clashes.length - 1]);
				}
				return clashes;
			}

			/**
			 * The bindings of the names that `params` bind twice, as `checkParams`
			 * finds them, without declaring the names or reporting anything, or
			 * `null` when checking them throws.
			 * @param {AST.Pattern[]} params
			 * @returns {Array<{ start: number, end: number }> | null}
			 */
			#findParameterClashes(params) {
				/** @type {Array<{ start: number, end: number }>} */
				const records = [];
				const collect = this.#collect;
				const errors = this.#errors;
				const held = this.#hold.held;
				const clashes = this.#parameterClashes;
				this.#collect = true;
				this.#errors = [];
				this.#setHeld(null);
				this.#parameterClashes = records;
				try {
					/** @type {Record<string, boolean>} */
					const check_clashes = Object.create(null);
					for (const param of params) {
						this.checkLValInnerPattern(param, BINDING_TYPES.BIND_OUTSIDE, check_clashes);
					}
					return records;
				} catch {
					return null;
				} finally {
					this.#collect = collect;
					this.#errors = errors;
					this.#setHeld(held);
					this.#parameterClashes = clashes;
				}
			}

			/**
			 * acorn ends a binding list at its rest element: it raises for a comma
			 * after it and expects the list to close. TypeScript parses the elements
			 * after a rest element and reports them from the checker (TS1014, TS2462).
			 * When collecting, record acorn's error at the comma and keep parsing the
			 * list; this is acorn's `parseBindingList` with that one change.
			 * @type {Parse.Parser['parseBindingList']}
			 */
			#parseBindingListPastRestElement(close, allowEmpty, allowTrailingComma, allowModifiers) {
				/** @type {AST.Pattern[]} */
				const elements = [];
				let first = true;
				// TypeScript reports the first rest parameter that isn't last, and every
				// such rest element of a pattern.
				let rest_reported = false;
				while (!this.eat(close)) {
					if (first) first = false;
					else this.expect(tt.comma);
					if (allowEmpty && this.type === tt.comma) {
						elements.push(/** @type {AST.Pattern} */ (/** @type {unknown} */ (null)));
					} else if (allowTrailingComma && this.afterTrailingComma(close)) {
						break;
					} else if (this.type === tt.ellipsis) {
						const rest = this.parseRestBinding();
						this.parseBindingListItem(rest);
						elements.push(rest);
						if (
							this.type === tt.comma &&
							!this.#isAmbientRestParameterTrailingComma() &&
							!(rest_reported && close === tt.parenR)
						) {
							const { position, error } = this.#restElementCommaError(this.start);
							this.#recordCheckerLevelError(position, position + 1, error);
							rest_reported = true;
						}
					} else {
						elements.push(this.parseAssignableListItem(allowModifiers));
					}
				}
				return elements;
			}

			// UPSTREAM(sveltejs/acorn-typescript#136): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#89)
			/**
			 * The parameters of a function or constructor type, or of a method, call,
			 * or construct signature. TypeScript's parser reads parameter property
			 * modifiers before them too, and its checker reports them (TS2369).
			 * acorn-typescript reads them with acorn's `parseBindingList`, past
			 * `parseBindingList` above, with no `allowModifiers`, so `public` failed as
			 * a reserved word and the name after `readonly` as unexpected. Read them
			 * through `parseBindingList`, which reads the modifiers there and raises
			 * TS2369 at the first one, as for a function's parameters: a collecting
			 * parse records it, and a strict one throws it (#1162, and see
			 * `tsSkipParameterStart`).
			 *
			 * TypeScript's parser reads a default there too, and its checker reports it
			 * (TS2371). acorn-typescript rejected the `AssignmentPattern` with its own
			 * message, in every mode. Raise TS2371 at the parameter instead, which
			 * `raise` records when collecting, keeping the default as typescript-estree
			 * does. A strict parse throws it. So is a rest parameter's default (see
			 * `#readRestParameterDefault`), after TS1048.
			 *
			 * This is acorn-typescript's method with those changes. Its check of each
			 * parameter looks through a parameter property to its parameter, and
			 * leaves out acorn-typescript's error for a parameter other than a name,
			 * a pattern or a rest element, which the list reads as nothing else; the
			 * list takes no holes (#964). A strict parse reads the list through
			 * `parseBindingList` too, for `parseBindingListItem` to know it's a
			 * parameter list.
			 * @type {Parse.Parser['tsParseBindingListForSignature']}
			 */
			tsParseBindingListForSignature() {
				// Its `(` is read: a signature's own parameters, whose duplicate names
				// it reports (see `parseBindingList`).
				const outer_own = this.#ownParameterList;
				this.#ownParameterList = { start: this.lastTokStart, outside: true, kind: 'signature' };
				/** @type {AST.Pattern[]} */
				let params;
				try {
					// No holes: `(a, , b)` is an unexpected `,`, as in a function's
					// parameters (#964).
					params = this.parseBindingList(tt.parenR, false, true);
				} finally {
					this.#ownParameterList = outer_own;
				}
				// TS2371 comes with the list's errors, once the signature is read (see
				// `tsFillSignature`).
				const outer_hold = this.#hold.held;
				if (this.#signatureErrors) this.#hold.held = this.#signatureErrors;
				try {
					return params.map((item) => this.#checkSignatureParameter(item));
				} finally {
					this.#hold.held = outer_hold;
				}
			}

			/**
			 * TS2371 for each parameter of `params`, a signature's, with a default,
			 * at the parameter, as `#checkSignatureParameter` raises it for a
			 * function type's.
			 * @param {AST.Pattern[]} params
			 * @returns {CompileError[]}
			 */
			#signatureInitializerErrors(params) {
				/** @type {CompileError[]} */
				const errors = [];
				for (const param of params) {
					const node = /** @type {AST.Node} */ (param);
					const parameter = node.type === 'TSParameterProperty' ? node.parameter : node;
					if (
						parameter.type !== 'AssignmentPattern' &&
						!this.#isRestParameterWithDefault(/** @type {AST.Node} */ (parameter))
					) {
						continue;
					}
					const start = /** @type {number} */ (param.start);
					this.#report_recoverable_error_range(
						start,
						start + 1,
						TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER,
						errors,
					);
					raised_errors.add(errors[errors.length - 1]);
				}
				return errors;
			}

			/**
			 * A `this` parameter takes no default: TypeScript's parser reads none
			 * after it, and expects a `,` at the `=` (#964).
			 * @type {Parse.Parser['parseMaybeDefault']}
			 */
			parseMaybeDefault(startPos, startLoc, left) {
				const node = super.parseMaybeDefault(startPos, startLoc, left);
				if (
					node.type === 'AssignmentPattern' &&
					node.left.type === 'Identifier' &&
					node.left.name === 'this'
				) {
					// The `=`, past any comment before it.
					const after = /** @type {AST.Node} */ (node.left.typeAnnotation ?? node.left);
					this.raise(
						skip_space_and_comments_from(this.input, /** @type {number} */ (after.end)),
						TS_ERRORS.TOKEN_EXPECTED(','),
					);
				}
				return node;
			}

			/**
			 * See `tsParseBindingListForSignature`.
			 * @param {AST.Pattern} item
			 * @returns {AST.Pattern}
			 */
			#checkSignatureParameter(item) {
				const node = /** @type {AST.Node} */ (item);
				const parameter = /** @type {AST.Node & AST.NodeWithLocation} */ (
					node.type === 'TSParameterProperty' ? node.parameter : node
				);
				if (parameter.type === 'AssignmentPattern' || this.#isRestParameterWithDefault(parameter)) {
					this.raise(parameter.start, TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER);
				}
				return item;
			}

			// UPSTREAM(sveltejs/acorn-typescript#139): remove once a release includes the fix
			/**
			 * Whether a parameter starts at the current token, for the lookahead that
			 * tells a function type from a parenthesized type. TypeScript's
			 * `skipParameterStart` skips modifiers first, so
			 * `(public x: number) => void` is a function type, with TS2369 from its
			 * checker. Skip parameter property modifiers too, so that
			 * `tsParseBindingListForSignature` reads them, and a strict parse throws
			 * TS2369 at the first, as a collecting one records it (#1162).
			 * @type {Parse.Parser['tsSkipParameterStart']}
			 */
			tsSkipParameterStart() {
				this.#asCollecting(() =>
					this.tsParseModifiers({ modified: {}, allowedModifiers: PARAMETER_MODIFIERS }),
				);
				return super.tsSkipParameterStart();
			}

			/**
			 * acorn-typescript gives a namespace body acorn's class static block scope
			 * flag, so acorn reads `await` there as an identifier and throws `Cannot use
			 * await in class static initialization block`. TypeScript parses an `await`
			 * expression, `for await` loop, or `await using` declaration there and
			 * reports it from the checker (TS1308, TS1103, TS2852). Look through
			 * namespaces as TypeScript does; `finishNode` reports the error, which a
			 * strict parse throws and a collecting one records (#963).
			 * UPSTREAM(sveltejs/acorn-typescript#89)
			 */
			get canAwait() {
				const can_await = super.canAwait;
				if (can_await) return can_await;
				return this.#awaitContext() !== 'none';
			}

			/**
			 * Whether `await` may be used here, going by acorn's `canAwait` with
			 * namespace scopes looked through. TypeScript allows it where the
			 * function around it is async, in a namespace in that function too, and
			 * reports one in a namespace outside any function (TS1308), where the
			 * namespace's body isn't the module's top level.
			 * @returns {'none' | 'allowed' | 'namespace'} `namespace` when it is read
			 * only because a namespace scope was looked through, outside any
			 * function, for TypeScript's error
			 */
			#awaitContext() {
				let in_namespace = false;
				for (let i = this.scopeStack.length - 1; i >= 0; i--) {
					const { flags } = this.scopeStack[i];
					if (flags & TS_SCOPE_TS_MODULE) {
						in_namespace = true;
					} else if (flags & (SCOPE_CLASS_STATIC_BLOCK | SCOPE_CLASS_FIELD_INIT)) {
						return 'none';
					} else if (flags & SCOPE_FUNCTION) {
						return flags & SCOPE_ASYNC ? 'allowed' : 'none';
					}
				}
				const allowed =
					(this.inModule && this.options.ecmaVersion >= 13) ||
					this.options.allowAwaitOutsideFunction;
				return !allowed ? 'none' : in_namespace ? 'namespace' : 'allowed';
			}

			/**
			 * Report TypeScript's error for an `await` that only parses because
			 * `canAwait` looks through namespaces.
			 * @param {AST.Node} node
			 */
			#reportAwaitInNamespace(node) {
				/** @type {Diagnostic | null} */
				let error = null;
				if (node.type === 'AwaitExpression') {
					error = TS_ERRORS.AWAIT_EXPRESSION_NOT_ALLOWED;
				} else if (node.type === 'ForOfStatement' && node.await) {
					error = TS_ERRORS.FOR_AWAIT_NOT_ALLOWED;
				} else if (node.type === 'VariableDeclaration' && node.kind === 'await using') {
					error = TS_ERRORS.AWAIT_USING_NOT_ALLOWED;
				}
				if (error === null || this.#awaitContext() !== 'namespace') return;
				// The `await` keyword, after `for` in a loop.
				const start =
					node.type === 'ForOfStatement'
						? skip_space_and_comments_from(this.input, /** @type {number} */ (node.start) + 3)
						: /** @type {number} */ (node.start);
				if (this.#throwsCheckerErrors()) this.#throwError(start, error);
				this.#recordCheckerLevelError(start, start + 'await'.length, error, true);
			}

			/**
			 * Override to allow single-parameter generic arrow functions without trailing comma.
			 * By default, @sveltejs/acorn-typescript throws an error for `<T>() => {}` when JSX is enabled
			 * because it can't disambiguate from JSX. However, the parser still parses it correctly
			 * using tryParse - it just throws afterwards. By overriding this to do nothing, we allow
			 * the valid parse to succeed.
			 *
			 * A collecting parse still records TS7060 for one, where a `.tsx` file
			 * would read it as an element. TypeScript reports TS7060 in a `.mts` or
			 * `.cts` file, where a strict parse throws it too, and nothing in a `.ts`
			 * file, where neither does (#880).
			 * @param {AST.TSTypeParameterDeclaration} node
			 */
			reportReservedArrowTypeParam(node) {
				this.#reportReservedArrowTypeParameters(node, false);
			}

			/**
			 * TS7060 for the type parameters of an arrow function (`async` or not):
			 * one, without a trailing comma or a constraint, as TypeScript reports it
			 * in a `.mts` or `.cts` file. Elsewhere, a collecting parse records it for
			 * one without a default either, unless the arrow function is async or the
			 * file a `.ts` one (see `reportReservedArrowTypeParam`).
			 * @param {AST.TSTypeParameterDeclaration} node
			 * @param {boolean} async
			 */
			#reportReservedArrowTypeParameters(node, async) {
				const filename = this.#filename ?? '';
				const reserved = /\.[cm]ts$/.test(filename);
				if (!reserved && (async || !this.#collect || filename.endsWith('.ts'))) return;
				if (!this.#isReservedArrowTypeParameters(node, reserved)) return;
				if (!reserved) {
					// At the type parameter, as TypeScript reports it.
					error(
						TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER,
						this.#filename,
						node.params[0],
						this.#collect ? this.#errors : undefined,
					);
					return;
				}
				// In a `.mts` or `.cts` file, TypeScript reports an arrow function's
				// TS7060 before the checker errors in it, which are read first, those of
				// the arrow functions in it among them: while it's read as an arrow
				// function, they're held on it (see `tsParseTypeParameters`), and
				// reported after its own, by position, once it's read, or for an async
				// one at its `=>`, where a strict parse threw it before (see
				// `parseArrowExpression`). TypeScript doesn't report it after an error
				// in the parameter list (`checkGrammarParameterList`), such as TS1047
				// for `<T>(...a?: T[]) => a` (#1214).
				const own =
					this.#genericArrowFunction?.typeParametersStart === node.start
						? this.#genericArrowFunction
						: null;
				// Reported already.
				if (own && !own.reserved) return;
				/** @type {CompileError[]} */
				const reported = [];
				if (!own?.node || !this.#hasParameterListError(own.node.params)) {
					error(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER, this.#filename, node.params[0], reported);
					unlogged_errors.add(reported[0]);
				}
				if (own) {
					this.parseEffects?.willSet(own, 'reserved');
					own.reserved = null;
					this.#setHeld(own.outerHeld);
					reported.push(...own.held);
				}
				this.#releaseErrors(reported);
			}

			/**
			 * Whether `params` have a mistake that TypeScript's grammar check of a
			 * parameter list reports, and the parser reports too (see
			 * `#reportRestParameterMistakes`): a rest parameter before another
			 * (TS1014), optional (TS1047) or with a default (TS1048).
			 * @param {AST.Pattern[]} params
			 */
			#hasParameterListError(params) {
				return params.some(
					(param, index) =>
						param.type === 'RestElement' &&
						(index < params.length - 1 ||
							(!this.isAmbientContext &&
								(this.#restParameterQuestions.has(param) ||
									!!(/** @type {{ optional?: boolean }} */ (param).optional))) ||
							this.#isRestParameterWithDefault(param)),
				);
			}

			/**
			 * Whether `node`, an arrow function's type parameters, is TS7060: one,
			 * without a trailing comma or a constraint, and in a `.tsx` or `.tsrx`
			 * file without a default either (`reserved` is `false`).
			 * @param {AST.TSTypeParameterDeclaration} node
			 * @param {boolean} reserved Whether the file is a `.mts` or `.cts` one
			 */
			#isReservedArrowTypeParameters(node, reserved) {
				const [parameter] = node.params;
				return (
					node.params.length === 1 &&
					node.extra?.trailingComma === undefined &&
					!parameter.constraint &&
					// A default disambiguates it from JSX, which TypeScript doesn't read in a
					// `.mts` or `.cts` file.
					(reserved || !parameter.default)
				);
			}

			/**
			 * `readonly` on a type other than an array or a tuple type is TypeScript's
			 * checker error TS1354, at the operator: a strict parse throws it, and a
			 * collecting one records it and keeps the type (#963). acorn-typescript
			 * throws it at the type in every mode.
			 * @param {AST.TSTypeOperator} node
			 */
			tsCheckTypeAnnotationForReadOnly(node) {
				const typeAnnotation = /** @type {AST.TypeNode} */ (node.typeAnnotation);
				if (typeAnnotation.type === 'TSTupleType' || typeAnnotation.type === 'TSArrayType') {
					// Valid readonly usage, no error needed
					return;
				}
				// Over `readonly`, as TypeScript reports it.
				const start = /** @type {number} */ (node.start);
				if (this.#throwsCheckerErrors()) this.#throwError(start, TS_ERRORS.READONLY_TYPE_MODIFIER);
				this.#recordCheckerLevelError(
					start,
					start + 'readonly'.length,
					TS_ERRORS.READONLY_TYPE_MODIFIER,
					true,
				);
			}

			/**
			 * A `<` that starts its own line reads as a tag start (see
			 * `getTokenFromCode`), so an element there can begin a new statement. After
			 * the name of a class, interface, type alias, function, or method only type
			 * parameters can follow (`class G\n<T> {}`): read the tag start again as
			 * `<`, without the tag contexts it pushed.
			 */
			#readTagStartAsTypeParameterStart() {
				if (this.type !== tstt.jsxTagStart) return;
				this.#truncateContext(this.context.length - this.#currentTokenContextCount());
				this.finishToken(tt.relational, '<');
			}

			/**
			 * The same where a tag can't start but type arguments can: after a
			 * superclass, and after a class or function expression on its line. A
			 * closing tag's `</` stays a tag start, so an error stays at it, but not
			 * a comment right after the `<` (`</* c *\/ T>`, `<// c`), as for a `</`
			 * after an operand (see `getTokenFromCode`). Returns whether the token is
			 * now `<`.
			 */
			#readTagStartAsTypeArgumentStart() {
				if (this.type !== tstt.jsxTagStart) return false;
				if (this.input.charCodeAt(this.start + 1) === CharCode.slash) {
					const after_slash = this.input.charCodeAt(this.start + 2);
					if (after_slash !== CharCode.slash && after_slash !== CharCode.asterisk) return false;
				}
				this.#readTagStartAsTypeParameterStart();
				return true;
			}

			/**
			 * The reverse where an expression starts after a name: `key` in an `@for`
			 * head is a name, so the `<` after it reads as less-than, or as the start
			 * of type arguments. Read it again as a tag start (as acorn reads a
			 * `/` there again as a regular expression), so `key <b />` is an element,
			 * unless it opens a generic arrow function (`key <T,>(x: T) => x`).
			 */
			#readLessThanAsTagStart() {
				if (this.type !== tt.relational || this.value !== '<') return;
				if (
					!can_start_tag_after_lt(this.input, this.start) ||
					looks_like_generic_arrow(this.input, this.start)
				) {
					return;
				}
				this.finishToken(tstt.jsxTagStart);
			}

			/**
			 * acorn-typescript reads the type parameters of a function type, a
			 * constructor type, or a call, construct or method signature
			 * (`tsFillSignature`) without the `const` modifier, which TypeScript takes
			 * on each, so `type F = <const T>(x: T) => T;` failed with `Unexpected
			 * keyword 'const'` (#731). Read it there.
			 * @type {Parse.Parser['tsTryParseTypeParameters']}
			 */
			tsTryParseTypeParameters(parseModifiers) {
				const signature = this.#readingSignatureTypeParameters;
				this.#readingSignatureTypeParameters = false;
				this.#readTagStartAsTypeParameterStart();
				return super.tsTryParseTypeParameters(
					parseModifiers ?? (signature ? this.tsParseConstModifier : undefined),
				);
			}

			/**
			 * See `tsTryParseTypeParameters`, which this reads first.
			 *
			 * The errors of the signature's parameter list, with those of the
			 * signatures in it, come once the signature is read, by position: not
			 * after a syntax error in it, as TypeScript reports a syntax error alone
			 * (`type F = (a, a) => ;`). In a speculative parse, a strict parse reports
			 * them only if it's kept (see `tryParse`), as acorn-typescript reads
			 * `(b, b)` in `a < (b, b)` as type arguments first (#1264).
			 * @type {Parse.Parser['tsFillSignature']}
			 */
			tsFillSignature(returnToken, signature) {
				const outer = this.#signatureErrors;
				/** @type {CompileError[]} */
				const errors = [];
				this.#signatureErrors = errors;
				this.#readingSignatureTypeParameters = true;
				try {
					super.tsFillSignature(returnToken, signature);
				} catch (error) {
					this.#signatureErrors = outer;
					if (errors.length > 0) this.#abandonHeldErrors(errors, error, false, true);
					throw error;
				} finally {
					this.#readingSignatureTypeParameters = false;
				}
				this.#signatureErrors = outer;
				const { parameters, typeAnnotation } =
					/** @type {{ parameters?: AST.Node[], typeAnnotation?: AST.Node | null }} */ (signature);
				const kept = this.#withoutUncheckedDefaults(errors, parameters ?? [], typeAnnotation);
				if (kept.length === 0) return;
				if (outer) {
					outer.push(...kept);
				} else if (!this.#collect && !this.#hold.held && this.parseEffects?.active) {
					for (const error of kept) {
						this.parseEffects.willAppend(this.#speculativeErrors);
						this.#speculativeErrors.push(error);
					}
				} else {
					this.#releaseErrors(kept);
				}
			}

			/**
			 * `errors` without the TS7060 of an arrow function in the default of a
			 * parameter of `params`, a signature's or a function's without an
			 * implementation, whose default is TS2371 (see `#checkSignatureParameter`
			 * and `#signatureInitializerErrors`). TypeScript reports TS7060 when its
			 * checker checks the arrow function, and it doesn't check a default it
			 * reports TS2371 for (`checkVariableLikeDeclaration`), unless something
			 * needs the type it gives a parameter: an implementation of an overload,
			 * a binding pattern, whose elements it checks first, and without a type
			 * annotation, a rest parameter (TS2370), or `typeof` the parameter or a
			 * type predicate of it with a type in the signature (#1315).
			 * @param {CompileError[]} errors
			 * @param {AST.Node[]} params
			 * @param {AST.Node | null | undefined} return_type
			 * @returns {CompileError[]}
			 */
			#withoutUncheckedDefaults(errors, params, return_type) {
				// The checker errors in a default it doesn't check.
				const codes = new Set([
					TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER.code,
					TS_ERRORS.STATIC_BLOCK_RETURN.code,
				]);
				if (!errors.some((error) => codes.has(/** @type {string} */ (error.code)))) return errors;
				const queried = type_query_names([...params, return_type]);
				/** @type {Array<[number, number]>} */
				const unchecked = [];
				for (const param of params) {
					const node = param.type === 'TSParameterProperty' ? param.parameter : param;
					const rest = node.type === 'RestElement';
					const parameter = rest ? node.argument : node;
					if (parameter.type !== 'AssignmentPattern') continue;
					const { left } = parameter;
					if (
						left.type === 'Identifier' &&
						(!!left.typeAnnotation || (!rest && !queried.has(left.name)))
					) {
						unchecked.push([
							/** @type {number} */ (parameter.right.start),
							/** @type {number} */ (parameter.right.end),
						]);
					}
				}
				return errors.filter(
					(error) =>
						!codes.has(/** @type {string} */ (error.code)) ||
						!unchecked.some(
							([start, end]) => start <= (error.pos ?? -1) && (error.pos ?? -1) < end,
						),
				);
			}

			/**
			 * Whether the function or method whose parameters are `params`, which has
			 * no body, has no implementation either: an ambient one, or an abstract
			 * method. Otherwise it's an overload (see `#withoutUncheckedDefaults`).
			 * @param {unknown[]} params
			 */
			#hasNoImplementation(params) {
				return this.isAmbientContext || abstract_method_parameters.has(params);
			}

			/**
			 * Report the signatures' errors held in a speculative parse once the
			 * outermost one is kept (see `tsFillSignature`). acorn-typescript's undo
			 * log drops them with an abandoned one. When the parse throws, it throws
			 * the first syntax error held in it instead, as a parse that doesn't
			 * hold it throws that first (see `#speculativeSyntaxError`).
			 * @type {Parse.Parser['tryParse']}
			 */
			tryParse(fn) {
				// acorn-typescript passes `fn` the function that aborts the parse.
				/** @typedef {(abort: () => never) => ReturnType<typeof fn>} Attempt */
				/** @type {Attempt} */
				const attempt = (abort) => {
					const start = this.start;
					try {
						return /** @type {Attempt} */ (fn)(abort);
					} catch (thrown) {
						throw this.#speculativeSyntaxError(start, thrown) ?? thrown;
					}
				};
				const result = super.tryParse(/** @type {typeof fn} */ (attempt));
				this.#reportSpeculativeErrors();
				return result;
			}

			/**
			 * The error that a strict speculative parse of the code from `start`
			 * that throws `thrown`, an error the parser reports, throws instead, or
			 * `null`: the first syntax error held in it (`held_syntax_errors`), which
			 * a parse that doesn't hold it throws as it reads it, so before anything
			 * the parse throws once it's read it, wherever that is: a closing tag
			 * that doesn't match, found after its name, is at its `</`. It's thrown
			 * as `thrown` is: with acorn's `raise`, as a sign that the code isn't
			 * what the parse tried, which an abandoned parse that the parser goes on
			 * past drops with the rest of its effects, or as it is, which
			 * acorn-typescript doesn't catch, as a checker error is thrown.
			 * @param {number} start
			 * @param {unknown} thrown
			 * @returns {unknown}
			 */
			#speculativeSyntaxError(start, thrown) {
				if (this.#collect || !(thrown instanceof Error)) return null;
				if (typeof (/** @type {{ code?: unknown }} */ (thrown).code) !== 'string') return null;
				const first = this.#speculativeErrors
					.filter((error) => held_syntax_errors.has(error) && (error.pos ?? 0) >= start)
					.sort(compare_errors)[0];
				if (!first) return null;
				// Of two, the first is thrown, such as one an async generic arrow
				// function's parameters held before one in its body, whichever of a
				// JSX name's errors they are (see `#reportJSXNameError`).
				const { code, pos } = /** @type {{ code?: string, pos?: number }} */ (thrown);
				if (
					(code === first.code || JSX_NAME_SYNTAX_ERROR_CODES.has(code ?? '')) &&
					(pos ?? 0) <= (first.pos ?? 0)
				) {
					return null;
				}
				if (thrown instanceof SyntaxError) {
					try {
						this.#throwHeldError(first);
					} catch (raised) {
						return raised;
					}
				}
				first.type = 'fatal';
				return first;
			}

			/**
			 * See `tryParse`.
			 * @type {Parse.Parser['tsTryParse']}
			 */
			tsTryParse(fn) {
				const result = super.tsTryParse(fn);
				this.#reportSpeculativeErrors();
				return result;
			}

			#reportSpeculativeErrors() {
				if (this.#speculativeErrors.length === 0 || this.parseEffects?.active) return;
				const errors = this.#speculativeErrors;
				this.#speculativeErrors = [];
				this.#releaseErrors(errors);
			}

			/**
			 * TypeScript reads `asserts` in a return type as the modifier of a type
			 * predicate only before a name or `this` on its line
			 * (`nextTokenIsIdentifierOrKeywordOnSameLine`), and otherwise as a type
			 * named `asserts`, so `asserts` with `x` on the next line ends the return
			 * type there. acorn-typescript read the predicate across the line break,
			 * and the formatter joined the lines into code TypeScript accepts (#682).
			 * @type {Parse.Parser['tsParseTypePredicateAsserts']}
			 */
			tsParseTypePredicateAsserts() {
				if (this.type === tstt.asserts && this.#lineBreakAfter(this.end)) return false;
				return super.tsParseTypePredicateAsserts();
			}

			// UPSTREAM(sveltejs/acorn-typescript#119): remove once a release includes the fix
			/**
			 * Records the node whose modifiers are being read, so that
			 * `tsParseModifier` can tell whether it has already read `static`.
			 *
			 * TypeScript reads a class member's `async` as a modifier wherever it
			 * is, and reports one in the wrong place as an error of the modifiers:
			 * `async static m()` is TS1029 at `static`, `async abstract m()` TS1243
			 * at `async`. acorn reads `async` only right before the name, so an
			 * `async` before another modifier was the method's name, and the
			 * modifier after it a syntax error. A method's is read as a modifier
			 * here, and the method is async (see `parseClassMethod`).
			 *
			 * TypeScript reports only the first error of a member's modifiers, which
			 * the parser reports for such a method (see `#leadingAsyncError`) in
			 * place of acorn-typescript's: those for the modifiers after the `async`,
			 * which are held, and those it raises later, at the member's start (see
			 * `raise`).
			 * @type {Parse.Parser['tsParseModifiers']}
			 */
			tsParseModifiers(options) {
				const outer = this.#modifiersNode;
				this.#modifiersNode = options.modified;
				try {
					const recorded = this.#hold.held ?? this.#errors;
					const count = recorded?.length ?? 0;
					let modifiers = super.tsParseModifiers(options);
					if (!options.stopOnStartOfClassStaticBlock) return modifiers;
					// See `parseClassField`.
					if ((recorded?.length ?? 0) > count) members_with_modifier_errors.add(options.modified);
					/** @type {CompileError[]} */
					const held = [];
					let leading = false;
					while (this.#atAsyncBeforeModifier(options.allowedModifiers)) {
						leading = true;
						this.next();
						modifiers = {
							...modifiers,
							...this.#holdingErrors(held, () => super.tsParseModifiers(options)),
						};
					}
					if (leading) {
						const member = /** @type {AST.Node} */ (/** @type {unknown} */ (options.modified));
						// The modifiers end after an `async` that acorn reads, unless that
						// is the name.
						const end = this.tsLookAhead(() => {
							if (!this.isContextual('async')) return this.start;
							const async_end = this.end;
							this.next();
							return this.type === tt.parenL || this.tsMatchLeftRelational()
								? this.lastTokStart
								: async_end;
						});
						const found = this.#leadingAsyncError(member, end);
						leading_async_modifiers.set(member, { held, found });
						this.#leadingAsyncMembers.set(/** @type {number} */ (member.start), found);
					}
					return modifiers;
				} finally {
					this.#modifiersNode = outer;
				}
			}

			/**
			 * Whether the token is an `async` that TypeScript reads as a modifier
			 * before another modifier of a method: one on its line that is a
			 * modifier there, or another `async`, with the method's name and
			 * parameters after the modifiers. Only for the modifiers a method takes
			 * (an access modifier, `static`, `override`, `abstract`), outside an
			 * ambient context, and for a method without decorators whose name is a
			 * plain one, where TypeScript's first error of the modifiers is known
			 * from them (see `#leadingAsyncError`). A property, an accessor, an
			 * index signature, a constructor and any other method keep acorn's
			 * syntax error.
			 * @param {readonly string[]} allowed The modifiers of a class member.
			 * @returns {boolean}
			 */
			#atAsyncBeforeModifier(allowed) {
				const member = /** @type {Record<string, unknown> | null} */ (this.#modifiersNode);
				if (
					!this.isContextual('async') ||
					this.#memberDecorated ||
					this.isAmbientContext ||
					member?.accessor ||
					member?.readonly ||
					member?.declare
				) {
					return false;
				}
				return this.tsLookAhead(() => {
					this.next();
					if (this.hasPrecedingLineBreak()) return false;
					let modifiers = 0;
					let static_seen = false;
					while (
						Parser.acornTypeScript.tokenIsIdentifier(this.type) &&
						!this.containsEsc &&
						allowed.includes(/** @type {string} */ (this.value)) &&
						// As in TypeScript, `static` after `static` is the name.
						!(static_seen && this.value === 'static')
					) {
						const modifier = this.tsParseModifier(allowed, true);
						if (modifier === undefined) break;
						if (!METHOD_MODIFIERS.has(modifier)) return false;
						static_seen ||= modifier === 'static';
						modifiers++;
					}
					// An `async` that acorn reads, before the name, or the name.
					if (this.isContextual('async')) {
						this.next();
						if (this.type === tt.parenL || this.tsMatchLeftRelational()) return modifiers > 0;
						if (this.hasPrecedingLineBreak()) return false;
					} else if (modifiers === 0) {
						return false;
					}
					if (this.type === tt.star) this.next();
					if (!this.isLiteralPropertyName() || this.value === 'constructor') return false;
					this.next();
					if (this.type === tt.question) this.next();
					return this.type === tt.parenL || this.tsMatchLeftRelational();
				});
			}

			/**
			 * The first error TypeScript's checker reports for the modifiers of a
			 * method with an `async` before another modifier
			 * (`checkGrammarModifiers`), the modifiers written before `end`: access
			 * modifiers, `static`, `override`, `abstract` and `async` (see
			 * `#atAsyncBeforeModifier`). `'acorn'` for `abstract` outside an abstract
			 * class (TS1244), which acorn-typescript reports, and `null` when there
			 * is none.
			 * @param {AST.Node} member
			 * @param {number} end
			 * @returns {{ start: number, error: Diagnostic } | 'acorn' | null}
			 */
			#leadingAsyncError(member, end) {
				/** @type {Set<string>} */
				const flags = new Set();
				let async_start = -1;
				regex_word_after_comments.lastIndex = /** @type {number} */ (member.start);
				for (;;) {
					const match = regex_word_after_comments.exec(this.input);
					if (!match || regex_word_after_comments.lastIndex > end) return null;
					const value = match[1];
					const start = regex_word_after_comments.lastIndex - value.length;
					/** @param {Diagnostic} error */
					const at = (error, position = start) => ({ start: position, error });
					switch (value) {
						case 'public':
						case 'protected':
						case 'private':
							if (flags.has('accessibility'))
								return at(TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN);
							for (const other of ['override', 'static', 'async']) {
								if (flags.has(other)) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, other));
							}
							if (flags.has('abstract')) {
								return at(
									(value === 'private'
										? TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH
										: TS_ERRORS.MODIFIER_MUST_PRECEDE)(value, 'abstract'),
								);
							}
							flags.add('accessibility');
							break;
						case 'static':
							if (flags.has(value)) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (flags.has('async')) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, 'async'));
							if (flags.has('abstract')) {
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, 'abstract'));
							}
							if (flags.has('override')) {
								return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, 'override'));
							}
							break;
						case 'override':
							if (flags.has(value)) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (flags.has('async')) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, 'async'));
							break;
						case 'abstract':
							if (flags.has(value)) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (!this.inAbstractClass) return 'acorn';
							for (const other of ['static', 'private']) {
								if (flags.has(other)) {
									return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(other, value));
								}
							}
							if (flags.has('async')) {
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH('async', value), async_start);
							}
							if (flags.has('override')) {
								return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, 'override'));
							}
							break;
						case 'async':
							if (flags.has(value)) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (flags.has('abstract')) {
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, 'abstract'));
							}
							async_start = start;
							break;
					}
					if (value === 'private') flags.add(value);
					flags.add(value);
				}
			}

			/**
			 * TypeScript's error for an `async` constructor (TS1089), at the `async`,
			 * when it's the first error of the modifiers: with no modifier but an
			 * access modifier before the `async`, outside an ambient context and
			 * without decorators, where TypeScript reports another first.
			 * @param {AST.MethodDefinition} constructor
			 * @returns {{ start: number, error: Diagnostic } | null}
			 */
			#asyncConstructorError(constructor) {
				if (this.#memberDecorated || this.isAmbientContext) return null;
				let accessibility = false;
				regex_word_after_comments.lastIndex = /** @type {number} */ (constructor.start);
				for (;;) {
					const match = regex_word_after_comments.exec(this.input);
					if (
						!match ||
						regex_word_after_comments.lastIndex > /** @type {number} */ (constructor.key.start)
					) {
						return null;
					}
					const start = regex_word_after_comments.lastIndex - match[1].length;
					if (match[1] === 'async') {
						return { start, error: TS_ERRORS.MODIFIER_ON_CONSTRUCTOR('async') };
					}
					if (accessibility || !['public', 'protected', 'private'].includes(match[1])) return null;
					accessibility = true;
				}
			}

			/**
			 * Whether the token, after a class member's modifiers, starts the name of
			 * a constructor that acorn reads: `constructor` or `'constructor'` before
			 * its parameters, after no `static`, and after an `async` on its line.
			 * @param {number} member_start
			 * @returns {boolean}
			 */
			#atConstructorName(member_start) {
				regex_word_after_comments.lastIndex = member_start;
				for (;;) {
					const match = regex_word_after_comments.exec(this.input);
					if (!match || regex_word_after_comments.lastIndex > this.start) break;
					if (match[1] === 'static') return false;
				}
				return this.tsLookAhead(() => {
					if (this.isContextual('async')) {
						this.next();
						if (this.hasPrecedingLineBreak()) return false;
					}
					const named =
						this.type === tt.string
							? this.value === 'constructor'
							: this.isContextual('constructor');
					if (!named) return false;
					this.next();
					return this.type === tt.parenL || this.tsMatchLeftRelational();
				});
			}

			/**
			 * TypeScript's error for the modifiers of a property that acorn-typescript
			 * reports nothing for (see `#memberModifierError`), such as `accessor`
			 * before `static`, `override`, `abstract` or `readonly` (TS1029), or with
			 * `readonly` or `declare` (TS1243). The output keeps the source's order
			 * (see `member_modifiers` in `transform/jsx/helpers.js`), which esbuild and
			 * Babel reject there, where esrap's order compiled: a strict parse throws
			 * it at the source instead.
			 *
			 * It's reported before the field is read, as acorn-typescript reports the
			 * modifiers' errors it checks. So a syntax error in the initializer comes
			 * after it, where TypeScript reports only that one, and acorn-typescript's
			 * error for a private name (TS18010, TS18019), an ambient initializer
			 * (TS1039) or an abstract one (TS1267) is also recorded, where TypeScript
			 * reports only the first. Holding those until the field is read reorders
			 * the errors of the code in the initializer instead, and some of those
			 * can't be held.
			 *
			 * On a decorated `declare` or `abstract` property, TypeScript reports the
			 * decorators first (TS1206) unless `experimentalDecorators` is on, which
			 * the parser can't tell: it reports the modifiers' error, TypeScript's
			 * first with `experimentalDecorators`.
			 * @type {Parse.Parser['parseClassField']}
			 */
			parseClassField(field) {
				if (!members_with_modifier_errors.has(field)) {
					const member = /** @type {AST.PropertyDefinition} */ (field);
					const found = this.#memberModifierError(member, 'property');
					if (found) this.#raiseCheckerError(found.start, found.error);
				}
				return super.parseClassField(field);
			}

			/**
			 * The first error TypeScript's checker reports for the modifiers of a
			 * class member (`checkGrammarModifiers`), the words before its name, for a
			 * member whose modifiers acorn-typescript reported no error for as it read
			 * them (see `members_with_modifier_errors`), or `null`. acorn-typescript
			 * checks some pairs of modifiers, but not an access modifier with
			 * `abstract` (TS1029, or TS1243 for `private`), most pairs with `accessor`,
			 * `accessor` on a method (TS1275), or `abstract` on a constructor (TS1242).
			 *
			 * `null` also where TypeScript reports none, or one of a kind this leaves
			 * to acorn-typescript (TS1244 and TS1253 for `abstract` outside an
			 * abstract class, TS18010 and TS18019 for a private name), or where a
			 * modifier this doesn't check comes first, such as `async`.
			 * @param {AST.PropertyDefinition | AST.MethodDefinition} member
			 * @param {'property' | 'method' | 'constructor'} kind
			 * @returns {{ start: number, error: Diagnostic } | null}
			 */
			#memberModifierError(member, kind) {
				if (kind !== 'constructor' && !this.inAbstractClass && member.abstract) return null;
				// TS18010 and TS18019 for an access modifier, `declare` or `abstract`
				const private_name = member.key.type === 'PrivateIdentifier';
				/** @type {Set<string>} */
				const flags = new Set();
				const end = /** @type {number} */ (member.key.start);
				regex_word_after_comments.lastIndex = /** @type {number} */ (member.start);
				for (;;) {
					const match = regex_word_after_comments.exec(this.input);
					if (!match || regex_word_after_comments.lastIndex > end) return null;
					const value = match[1];
					const start = regex_word_after_comments.lastIndex - value.length;
					/** @param {Diagnostic} error */
					const at = (error) => ({ start, error });
					/** @param {string} other */
					const precede = (other) => at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, other));
					/** @param {string} first @param {string} second */
					const together = (first, second) =>
						at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(first, second));
					if (flags.has(value) && !ACCESSIBILITY_MODIFIERS.has(value)) {
						return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
					}
					switch (value) {
						case 'public':
						case 'protected':
						case 'private':
							if (flags.has('accessibility')) {
								return at(TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN);
							}
							for (const other of ['override', 'static', 'accessor', 'readonly']) {
								if (flags.has(other)) return precede(other);
							}
							if (flags.has('abstract')) {
								return value === 'private' ? together(value, 'abstract') : precede('abstract');
							}
							if (private_name) return null;
							flags.add('accessibility');
							break;
						case 'static':
							for (const other of ['readonly', 'accessor']) {
								if (flags.has(other)) return precede(other);
							}
							if (flags.has('abstract')) return together(value, 'abstract');
							if (flags.has('override')) return precede('override');
							break;
						case 'accessor':
							for (const other of ['readonly', 'declare']) {
								if (flags.has(other)) return together(value, other);
							}
							if (kind !== 'property') return at(TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED);
							break;
						case 'readonly':
							if (flags.has('accessor')) return together(value, 'accessor');
							break;
						case 'override':
							if (flags.has('declare')) return together(value, 'declare');
							for (const other of ['readonly', 'accessor']) {
								if (flags.has(other)) return precede(other);
							}
							break;
						case 'declare':
							if (flags.has('override')) {
								return at(TS_ERRORS.MODIFIER_IN_AMBIENT_CONTEXT('override'));
							}
							if (private_name) return null;
							if (flags.has('accessor')) return together(value, 'accessor');
							break;
						case 'abstract':
							if (kind === 'constructor') return at(TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED);
							if (flags.has('static')) return together('static', value);
							if (flags.has('private')) return together('private', value);
							if (flags.has('override')) return precede('override');
							if (flags.has('accessor')) return precede('accessor');
							if (private_name) return null;
							break;
						default:
							return null;
					}
					flags.add(value);
				}
			}

			/**
			 * A method with an `async` before another modifier is async (see
			 * `tsParseModifiers`). Once it's read, so that a syntax error in it
			 * comes first, as in TypeScript, the first error of its modifiers, or
			 * else acorn-typescript's, which were held.
			 *
			 * An `async` constructor is TypeScript's TS1089 at the `async`, a
			 * checker error, where acorn threw `Constructor can't be an async method`
			 * at the name, and stays async, as TypeScript reads it. acorn's error
			 * stays where TypeScript reports another first: in an ambient class, or
			 * after decorators.
			 * @type {Parse.Parser['parseClassMethod']}
			 */
			parseClassMethod(method, isGenerator, isAsync, allowsDirectSuper) {
				const leading = leading_async_modifiers.get(method);
				if (leading) {
					const result = super.parseClassMethod(method, isGenerator, true, allowsDirectSuper);
					const { held, found } = leading;
					// acorn-typescript reported most errors of the modifiers before the
					// `async` as it read them.
					const recorded = this.#hold.held ?? this.#errors;
					if (
						found &&
						found !== 'acorn' &&
						!recorded?.some((error) => error.pos === found.start && error.code === found.error.code)
					) {
						this.#raiseCheckerError(found.start, found.error);
					}
					this.#releaseErrors(
						found ? held.filter((error) => !MODIFIER_ERROR_CODES.has(error.code ?? '')) : held,
					);
					this.#leadingAsyncMembers.delete(
						/** @type {number} */ (/** @type {AST.Node} */ (method).start),
					);
					return result;
				}
				const member = /** @type {AST.MethodDefinition} */ (method);
				// TypeScript reads `'constructor'?()` as a method (and `constructor?()`
				// as a syntax error), where acorn reads a constructor, and raises its
				// error for an `async` one (see `#asyncConstructorError`).
				const acorn_constructor = member.kind === 'constructor';
				const constructor = acorn_constructor && !member.optional;
				// TS1368 for a generator constructor comes first, and TS1260 for
				// `constructor` written with an escape, `static` or not (see
				// `parseClassElement` and `parseMethod`).
				const checked =
					!(acorn_constructor && isGenerator) &&
					!(
						member.key.type === 'Identifier' &&
						member.key.name === 'constructor' &&
						this.input.slice(
							/** @type {number} */ (member.key.start),
							/** @type {number} */ (member.key.end),
						) !== 'constructor'
					);
				// TypeScript reports a constructor's decorators first (TS1206). A
				// decorated method without a body is TS1249 first, which the parser
				// doesn't report: it gets the modifiers' error instead. acorn-typescript
				// reads a property with an `async` modifier as a method, which then
				// fails at the token after the name.
				const method_read =
					checked &&
					!members_with_modifier_errors.has(method) &&
					!(constructor && this.#memberDecorated) &&
					(this.type === tt.parenL || this.tsMatchLeftRelational());
				const found =
					(method_read
						? this.#memberModifierError(member, constructor ? 'constructor' : 'method')
						: null) ??
					(checked && acorn_constructor && isAsync ? this.#asyncConstructorError(member) : null);
				if (found) {
					// TypeScript reports no more of its modifiers' errors (see
					// `parseMethod`).
					members_with_modifier_errors.add(method);
					this.#raiseCheckerError(found.start, found.error);
				}
				// Where TypeScript reports another error first, acorn's error for an
				// `async` constructor goes, and acorn-typescript's for the body of an
				// `abstract` one, which TypeScript reports as TS1242 (see `raise`).
				const outer_async = this.#asyncConstructorAt;
				const outer_abstract = this.#abstractConstructorAt;
				if (found && acorn_constructor && isAsync) {
					this.#asyncConstructorAt = /** @type {number} */ (member.key.start);
				}
				if (constructor && member.abstract) {
					this.#abstractConstructorAt = /** @type {number} */ (member.start);
				}
				try {
					return super.parseClassMethod(method, isGenerator, isAsync, allowsDirectSuper);
				} finally {
					this.#asyncConstructorAt = outer_async;
					this.#abstractConstructorAt = outer_abstract;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#119): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `static` is a modifier even when the next token is on a later line, as
			 * in TypeScript (`nextTokenCanFollowModifier`) and acorn: `static` with
			 * `count = 0` on the next line is one static field. acorn-typescript
			 * requires the token after every modifier to be on the same line, so it
			 * read `static` as a field name and made the next member an instance
			 * member. Other modifiers keep that rule (`readonly` with `x` on the next
			 * line is two fields). As in TypeScript, `static` after a `static`
			 * modifier is a name, so `static` / `static` / `a() {}` on three lines
			 * is a static field named `static` and an instance method
			 * (sveltejs/acorn-typescript#119).
			 *
			 * A modifier written with an escape is still one: TypeScript's parser
			 * reads it where it reads the modifier and reports TS1260 `Keywords
			 * cannot contain escape characters.` at it. acorn-typescript read it as
			 * a name, so `static` in `class A { \u0073tatic x = 1; }` was a field
			 * name followed by an unexpected `x` (sveltejs/acorn-typescript#147).
			 * @type {Parse.Parser['tsParseModifier']}
			 */
			tsParseModifier(allowedModifiers, stopOnStartOfClassStaticBlock) {
				if (
					this.containsEsc &&
					Parser.acornTypeScript.tokenIsIdentifier(this.type) &&
					allowedModifiers.includes(/** @type {string} */ (this.value))
				) {
					// Read it as the word written out, and report it if that's a modifier.
					const start = this.start;
					const parser = /** @type {Parse.Parser} */ (this);
					parser.containsEsc = false;
					const modifier = this.tsParseModifier(allowedModifiers, stopOnStartOfClassStaticBlock);
					if (modifier !== undefined) this.raise(start, TS_ERRORS.KEYWORD_ESCAPE);
					parser.containsEsc = true;
					return undefined;
				}
				if (!this.isContextual('static') || !allowedModifiers.includes('static')) {
					return super.tsParseModifier(allowedModifiers, stopOnStartOfClassStaticBlock);
				}
				if (this.#modifiersNode?.static) return undefined;
				if (stopOnStartOfClassStaticBlock && this.tsIsStartOfStaticBlocks()) return undefined;
				const is_modifier = this.tsTryParse(() => {
					this.next(true);
					// TypeScript's `canFollowModifier`: acorn-typescript's
					// `tsTokenCanFollowModifier` without the same-line check.
					return (
						this.type === tt.bracketL ||
						this.type === tt.braceL ||
						this.type === tt.star ||
						this.type === tt.ellipsis ||
						this.type === tt.privateId ||
						this.isLiteralPropertyName()
					);
				});
				return is_modifier ? 'static' : undefined;
			}

			// UPSTREAM(sveltejs/acorn-typescript#120): remove once a release includes the fix
			/**
			 * Reads the token after an interface's `{` inside the type, like the
			 * tokens of later members. acorn-typescript enters the type only after
			 * `{`, so with JSX the `<` of a generic call signature that is the first
			 * member (`interface I { <T>(x: T): T }`) was read as a tag start. The
			 * token after the closing `}` is still read outside the type, as
			 * acorn-typescript does.
			 * @type {Parse.Parser['tsParseInterfaceBody']}
			 */
			tsParseInterfaceBody() {
				const members = this.tsInType(() => {
					this.expect(tt.braceL);
					return this.tsParseList('TypeMembers', this.tsParseTypeMember.bind(this));
				});
				this.expect(tt.braceR);
				return members;
			}

			// UPSTREAM(sveltejs/acorn-typescript#110): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#113): remove once a release includes the fix
			/**
			 * Two fixes to the class name, each with the AST of its upstream fix:
			 *
			 * - A class can be named after a TypeScript contextual keyword
			 *   (`class global {}`, `class type {}`), as in TypeScript and acorn.
			 *   acorn-typescript gives these words their own token types, which
			 *   acorn's `parseClassId` doesn't take as a name, so read the word as a
			 *   plain name (sveltejs/acorn-typescript#110).
			 * - Where the name is optional, `implements` starts the heritage clause
			 *   and the class has no name (`id: null`). acorn-typescript checked for
			 *   that only in a class expression, so acorn read `implements` as the
			 *   name of `export default class implements I {}`, whose name is also
			 *   optional (`'nullableID'`), and rejected it as reserved. A class
			 *   statement still rejects it (sveltejs/acorn-typescript#113).
			 *
			 * The rest stays with acorn-typescript, including type parameters.
			 * @type {Parse.Parser['parseClassId']}
			 */
			parseClassId(node, isStatement) {
				if (isStatement !== true && this.isContextual('implements')) {
					/** @type {AST.ClassDeclaration | AST.ClassExpression} */ (node).id = null;
					return;
				}
				if (this.type !== tt.name && Parser.acornTypeScript.tokenIsIdentifier(this.type)) {
					this.type = tt.name;
				}
				const outer = this.#declaration;
				const outer_default = this.#defaultClassNameStart;
				// A class declaration, not one after `export default` (`'nullableID'`),
				// which TypeScript reports as another default export (TS2528).
				if (isStatement === true) {
					this.#declaration = { kind: 'class', scope: this.currentScope() };
				} else if (isStatement === 'nullableID') {
					this.#defaultClassNameStart = this.start;
				}
				try {
					super.parseClassId(node, isStatement);
				} finally {
					this.#declaration = outer;
					this.#defaultClassNameStart = outer_default;
				}
			}

			/**
			 * A function declaration that isn't exported: TypeScript binds it before
			 * the other statements of its list (see `declareName`). One after
			 * `export default` (`FUNC_NULLABLE_ID`) or `export` is exported.
			 *
			 * acorn-typescript declares the name of an ambient function declaration,
			 * which has no body, only at the top level, so in a `declare namespace` or
			 * `declare module` body no scope had it and `export { f }` there failed as
			 * undefined. Declare it in the scope it's in, as acorn-typescript does at
			 * the top level, where only an export specifier sees it. Upstream's fix,
			 * sveltejs/acorn-typescript#110, skips its own `checkLocalExport` in a
			 * nested scope instead, which TSRX's override replaces.
			 * @type {Parse.Parser['parseFunction']}
			 */
			parseFunction(node, statement, allowExpressionBody, isAsync, forInit) {
				const outer = this.#declaration;
				if (
					statement & FUNC_STATEMENT &&
					!(statement & FUNC_NULLABLE_ID) &&
					node.start !== this.#exportedDeclarationStart
				) {
					this.#declaration = { kind: 'function', scope: this.currentScope() };
				}
				/** @type {AST.FunctionDeclaration | AST.FunctionExpression} */
				let parsed;
				try {
					parsed = super.parseFunction(node, statement, allowExpressionBody, isAsync, forInit);
				} finally {
					this.#declaration = outer;
				}
				if (
					statement & FUNC_STATEMENT &&
					this.isAmbientContext &&
					parsed.id &&
					!(this.currentScope().flags & SCOPE_TOP)
				) {
					this.declareName(
						parsed.id.name,
						/** @type {Parse.BindingType[keyof Parse.BindingType]} */ (BIND_FLAGS_TS_EXPORT_ONLY),
						/** @type {number} */ (parsed.id.start),
					);
				}
				return parsed;
			}

			/**
			 * A superclass's type arguments belong to the class heading, as in
			 * TypeScript, whatever follows them and on whichever line they start:
			 *
			 * - A `<` that starts its own line reads as a tag start (see
			 *   `getTokenFromCode`), but after the superclass only type arguments can
			 *   follow (`class A extends B` with `<T> {}` on the next line), so the
			 *   heading stopped before the `<`. Read it again as `<`, then the type
			 *   arguments and the `implements` clause as acorn-typescript does.
			 * - acorn-typescript reads the superclass with the subscript parser, which
			 *   makes `Base<T>` an instantiation expression when a line break follows
			 *   it (`class D extends Base<T>` with the `{` or `implements` on the next
			 *   line), so the class had no `superTypeParameters`. Take an
			 *   unparenthesized one apart, as acorn-typescript's `parseNew` does for
			 *   `new A<T>`: the heading then has the AST it has on one line
			 *   (sveltejs/acorn-typescript#131).
			 * @type {Parse.Parser['parseClassSuper']}
			 */
			parseClassSuper(node) {
				super.parseClassSuper(node);
				const heading = /** @type {AST.ClassDeclaration | AST.ClassExpression} */ (node);
				// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
				// `implements` written with an escape is TypeScript's TS1260: its parser
				// reads the clause. acorn-typescript failed at it with `Unexpected
				// token`.
				if (this.containsEsc && this.type === tt.name && this.value === 'implements') {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				const superClass = heading.superClass;
				if (!superClass) return;
				// TypeScript reads a left-hand-side expression there, which an element
				// isn't without parentheses: `Expression expected.` at its `<` (#745).
				if (is_tsrx_render_output_node(superClass) && !superClass.metadata?.parenthesized) {
					this.raise(/** @type {number} */ (superClass.start), TS_ERRORS.EXPRESSION_EXPECTED);
				}
				if (
					this.type === tstt.jsxTagStart &&
					superClass.type !== 'TSInstantiationExpression' &&
					!heading.superTypeParameters &&
					!heading.implements &&
					this.#readTagStartAsTypeArgumentStart()
				) {
					heading.superTypeParameters = this.tsParseTypeArgumentsInExpression();
					if (this.eatContextual('implements')) {
						heading.implements = this.tsParseHeritageClause('implements');
					}
				}
				// UPSTREAM(sveltejs/acorn-typescript#131): remove once a release includes the fix
				if (
					superClass.type === 'TSInstantiationExpression' &&
					!superClass.metadata?.parenthesized &&
					!heading.superTypeParameters
				) {
					heading.superClass = superClass.expression;
					heading.superTypeParameters = superClass.typeArguments;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#137): remove once a release includes the fix
			/**
			 * TypeScript reads `abstract` as a modifier only before a token on the same
			 * line. acorn-typescript's check for an abstract class ignored a line break
			 * after `abstract`, so `export default abstract` with `class A {}` on the
			 * next line parsed as one abstract class, the default export, where
			 * TypeScript exports the value of `abstract` and declares the class `A`
			 * on its own. After decorators (`canHaveLeadingDecorator`), such as
			 * `@dec abstract` with the class on the next line, the decorators went to
			 * the class, where TypeScript reports TS1146 `Declaration expected.`.
			 * @type {Parse.Parser['isAbstractClass']}
			 */
			isAbstractClass() {
				return super.isAbstractClass() && !this.#lineBreakAfter(this.end);
			}

			// UPSTREAM(sveltejs/acorn-typescript#137): remove once a release includes the fix
			/**
			 * `declare`, and `abstract` after it, are modifiers only before a token on
			 * the same line too. acorn-typescript's check, which only
			 * `canHaveLeadingDecorator` uses, ignored line breaks, so `@dec declare`
			 * with `class A {}` on the next line gave the decorators to the class,
			 * where TypeScript reports TS1146.
			 * @type {Parse.Parser['isDeclareClass']}
			 */
			isDeclareClass() {
				if (!super.isDeclareClass() || this.#lineBreakAfter(this.end)) return false;
				const next = this.nextTokenStart();
				// `class`, or `abstract` and then `class`.
				return (
					this.input.startsWith('class', next) || !this.#lineBreakAfter(next + 'abstract'.length)
				);
			}

			/**
			 * Whether a line break comes between `end` and the next token, which
			 * ends a modifier: TypeScript reads a word as one only before a token on
			 * the same line.
			 * @param {number} end
			 */
			#lineBreakAfter(end) {
				return regex_line_break.test(this.input.slice(end, this.nextTokenStartSince(end)));
			}

			// UPSTREAM(sveltejs/acorn-typescript#143): remove once a release includes the fix
			/**
			 * Decorators can come before `abstract declare class A {}`, as before
			 * `declare abstract class A {}` (see `tsParseDeclaration`).
			 * @type {Parse.Parser['canHaveLeadingDecorator']}
			 */
			canHaveLeadingDecorator() {
				return super.canHaveLeadingDecorator() || this.#isAbstractDeclareClass();
			}

			/**
			 * Whether the current token is `abstract` before `declare class` on its
			 * line (see `tsParseDeclaration`).
			 */
			#isAbstractDeclareClass() {
				if (this.type !== tstt.abstract || this.containsEsc || this.#lineBreakAfter(this.end)) {
					return false;
				}
				const declaration = this.#declarationAfterModifier(1);
				return (
					declaration?.length === 2 && declaration[0] === 'declare' && declaration[1] === 'class'
				);
			}

			// UPSTREAM(sveltejs/acorn-typescript, not reported yet): remove once a release
			// includes the fix
			/**
			 * Whether a declaration can follow the TypeScript word that a statement
			 * starts with, read as its expression (`next` false), without reading the
			 * `;` after it. acorn-typescript's `isLineTerminator` read that `;`, and
			 * the statement, which then isn't a declaration, needed another `;` or a
			 * line break: `type; foo;`, `namespace; foo;` or `abstract;foo;` failed
			 * with `';' expected.` at `foo`, where TypeScript reads two statements.
			 * @type {Parse.Parser['tsCheckLineTerminator']}
			 */
			tsCheckLineTerminator(next) {
				if (next) return super.tsCheckLineTerminator(next);
				return this.type !== tt.semi && !this.canInsertSemicolon();
			}

			// UPSTREAM(sveltejs/acorn-typescript#143): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * TypeScript's parser reads `abstract` as a modifier before any
			 * declaration that it reads after one on the same line (`isDeclaration`),
			 * and reports it from its checker (TS1242 `'abstract' modifier can only
			 * appear on a class, method, or property declaration.`) unless that's a
			 * class. acorn-typescript's `tsParseAbstractDeclaration` took only a class
			 * or an interface after it: it gave the interface `abstract` without an
			 * error (`abstract interface I {}`), rejected `abstract declare class A {}`,
			 * which is valid, and before anything else raised `Unexpected token`, or
			 * declined, in every mode (`abstract function f() {}`,
			 * `export abstract let x = 1;`) (sveltejs/acorn-typescript#143).
			 *
			 * Read `abstract` at the start of a statement, after `export` (see also
			 * `#checkExportDeclarationStart`) and after `declare` (see also
			 * `tsTryParseDeclare`) as TypeScript does:
			 *
			 * - before a class, or before `declare` and a class, it makes the class
			 *   abstract;
			 * - before any other declaration it's TS1242, a checker error (see
			 *   `CHECKER_LEVEL_ERRORS`): a strict parse throws it, and a collecting
			 *   one records it and parses the declaration without the modifier,
			 *   which the formatter then refuses;
			 * - written with an escape, before a declaration, it's TypeScript's
			 *   parser error TS1260 `Keywords cannot contain escape characters.`, in
			 *   every mode. acorn-typescript read `\u0061bstract class A {}` as an
			 *   abstract class (sveltejs/acorn-typescript#147).
			 *
			 * At the start of a statement, before what TypeScript reads no
			 * declaration from (see `#startsDeclaration`), `abstract` is a name, as
			 * in TypeScript: before a token on its line, TS1434 `Unexpected keyword
			 * or identifier.` (see `semicolon`), where acorn-typescript raised
			 * `Unexpected token` (`abstract foo;`). Before anything else, a repeated
			 * modifier (`abstract abstract class A {}`), or a modifier this parser
			 * doesn't keep on a declaration (`abstract public class A {}`),
			 * acorn-typescript's reading stays.
			 * @type {Parse.Parser['tsParseDeclaration']}
			 */
			tsParseDeclaration(node, value, next) {
				if (value !== 'abstract') return super.tsParseDeclaration(node, value, next);
				// `next` says whether `abstract` is the current token or was just read,
				// as the statement's expression.
				const start = next ? this.start : this.lastTokStart;
				const escaped = next ? this.containsEsc : this.#lastWordEscaped();
				// After `declare` (`declare abstract class A {}`), where a second
				// `declare` would be repeated.
				const after_declare =
					next && this.input.slice(this.lastTokStart, this.lastTokEnd) === 'declare';
				const declare_start = after_declare ? this.lastTokStart : -1;
				if (!this.tsCheckLineTerminator(next)) return undefined;
				let declaration = this.#declarationAfterModifier(0);
				if (
					declaration?.includes('abstract') ||
					(after_declare && declaration?.[0] === 'declare')
				) {
					declaration = null;
				}
				if (declaration === null) {
					// A name where TypeScript reads no declaration after it.
					if (!next && !this.#startsDeclaration()) return undefined;
					return Parser.acornTypeScript.tokenIsIdentifier(this.type)
						? this.tsParseAbstractDeclaration(node)
						: undefined;
				}
				if (escaped) this.raise(start, TS_ERRORS.KEYWORD_ESCAPE);
				const abstract_class = /** @type {AST.ClassDeclaration} */ (node);
				if (declaration.length === 1 && declaration[0] === 'class') {
					abstract_class.abstract = true;
					return this.parseClass(abstract_class, true);
				}
				if (declaration.length === 2 && declaration[1] === 'class') {
					// `declare class`.
					abstract_class.abstract = true;
					if (this.#inAmbientModuleBlock()) this.#ambientDeclareStart = this.start;
					this.next();
					return this.tsTryParseDeclare(abstract_class);
				}
				// The declaration without `abstract`, the statement that acorn-typescript
				// parses after `export` when this returns nothing. TypeScript's checker
				// reports `abstract` only without syntax errors in it.
				this.#declarationAfterAbstractStart = this.start;
				const block = !this.#inStatementList();
				const ambient = this.#inAmbientModuleBlock();
				// TypeScript reports `abstract` there, not a `declare` after it (TS1038).
				if (declaration[0] === 'declare') this.#declareAfterAbstract = this.start;
				const read = () => {
					const statement = this.parseStatement(null, this.#atTopLevel());
					this.#raiseAbstractModifierError(start, statement, block, declare_start, ambient);
					return statement;
				};
				if (
					(declaration[0] !== 'using' && declaration[0] !== 'await') ||
					!this.#usingPatternAhead()
				) {
					return read();
				}
				// A `using` declaration's errors come after its modifier's (see
				// `#parseModifiedStatement`).
				/** @type {CompileError[]} */
				const held = [];
				const statement = this.#holdingErrors(held, read);
				this.#releaseUsingErrors(held);
				return statement;
			}

			/**
			 * Report `abstract` at `start` before `declaration`, which isn't a class:
			 * TS1242, or in a block (`block`) TS1184 `Modifiers cannot appear here.`
			 * (`reportObviousModifierErrors`, see `#modifierError`). TypeScript's
			 * checker reports a `declare` before it first: TS1038 in an ambient
			 * namespace or module (`ambient`), or TS1184 in a block, at the `declare`.
			 * Then the declaration's metadata keeps `abstract`'s own error, as the
			 * tree leaves it out, so that the formatter refuses the code (see
			 * `#raiseModifierErrors`). These are checker errors: a strict parse throws
			 * the first, and a collecting one records it.
			 * @param {number} start
			 * @param {AST.Node | undefined} declaration
			 * @param {boolean} block
			 * @param {number} [declare_start] Where a `declare` before `abstract` is, or -1
			 * @param {boolean} [ambient]
			 */
			#raiseAbstractModifierError(start, declaration, block, declare_start = -1, ambient = false) {
				const kind = declaration && modified_declaration_kind(declaration);
				const in_block = !!(block && kind && kind !== 'module' && kind !== 'import');
				const error = in_block
					? TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE
					: TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED;
				// In a block, TypeScript reports a namespace or module only for its place
				// (see `parseStatement`, and `nested_import_export_error` after `export`).
				const place_only = block && kind === 'module';
				const first =
					place_only || declare_start === -1
						? null
						: ambient
							? TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT
							: in_block
								? TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE
								: null;
				if (!first && !place_only) {
					this.#raiseCheckerError(start, error);
					return;
				}
				if (first) this.#raiseCheckerError(declare_start, first);
				// `abstract`'s own error, which TypeScript doesn't report beside the
				// first or the place, for the formatter (see `#raiseModifierErrors`)
				// (#961).
				if (this.#collect && declaration) {
					/** @type {CompileError[]} */
					const dropped = [];
					this.#report_recoverable_error_range(start, start + 1, error, dropped);
					declaration.metadata = {
						...declaration.metadata,
						dropped_modifiers: [...(declaration.metadata?.dropped_modifiers ?? []), ...dropped],
					};
				}
			}

			/**
			 * Whether the statement being read is an item of a statement list at the
			 * top level of the module or of a namespace's body, where TypeScript's
			 * checker takes modifiers on a declaration (`reportObviousModifierErrors`),
			 * and not in a block or the body of an `if`, a loop or a label.
			 */
			#inStatementList() {
				return this.#atTopLevel() && this.#statementContext === null;
			}

			/**
			 * Whether the statement being read is at the top level of the module or
			 * of a namespace's body, where acorn reads an import declaration: acorn's
			 * `parseTopLevel` and acorn-typescript's `tsParseModuleBlock` pass
			 * `topLevel` to `parseStatement`.
			 */
			#atTopLevel() {
				if (this.scopeStack.length === 1) return true;
				const parent = /** @type {Parse.Scope} */ (this.scopeStack.at(-2));
				return (
					this.currentScope().flags === TS_SCOPE_OTHER && (parent.flags & TS_SCOPE_TS_MODULE) !== 0
				);
			}

			// UPSTREAM(sveltejs/acorn-typescript#143): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * Reads the declaration after `declare` at the start of a statement, as
			 * acorn-typescript does, and reports what TypeScript reports there:
			 *
			 * - `abstract` before a declaration other than a class
			 *   (`declare abstract function f(): void;`), TS1242, as in
			 *   `tsParseDeclaration`. acorn-typescript's `tsParseDeclaration` read
			 *   `abstract`, declined, and failed with `Unexpected token`, or gave the
			 *   interface `abstract` without an error
			 *   (sveltejs/acorn-typescript#143).
			 * - `declare` written with an escape before a declaration, TS1260:
			 *   TypeScript's parser reads it as the modifier. acorn-typescript read
			 *   `\u0064eclare class A {}` as an ambient class without an error
			 *   (sveltejs/acorn-typescript#147). So is `enum` or `interface` after
			 *   `declare` (see `#checkEscapedDeclarationKeyword`).
			 * - `declare` directly in an ambient namespace or module, which
			 *   `tsParseExpressionStatement` or `tsParseDeclaration` found
			 *   (`#ambientDeclareStart`), TS1038, a checker error, before any other
			 *   error in the modifiers, as TypeScript's checker reports it. A strict
			 *   parse throws it, and a collecting one records it and keeps the
			 *   `declare`, as Prettier's `typescript` parser does. So is `declare`
			 *   after `export` there (see `parseExportDeclaration`).
			 * @type {Parse.Parser['tsTryParseDeclare']}
			 */
			tsTryParseDeclare(node) {
				const ambient_declare = this.#ambientDeclareStart;
				this.#ambientDeclareStart = -1;
				this.#checkEscapedDeclarationKeyword();
				if (
					this.#lastWordEscaped() &&
					!this.hasPrecedingLineBreak() &&
					(this.type === tstt.type || this.#declarationAfterModifier(0) !== null)
				) {
					this.raise(this.lastTokStart, TS_ERRORS.KEYWORD_ESCAPE);
				}
				if (this.type === tstt.abstract && !this.#lineBreakAfter(this.end)) {
					const declaration = this.#declarationAfterModifier(1);
					if (
						declaration !== null &&
						declaration.at(-1) !== 'class' &&
						!declaration.includes('abstract') &&
						!declaration.includes('declare')
					) {
						const start = this.start;
						if (this.containsEsc) this.raise(start, TS_ERRORS.KEYWORD_ESCAPE);
						// The declaration without `abstract`, then its error.
						const block = !this.#inStatementList();
						const declare_start = this.lastTokStart;
						this.next();
						const declared = super.tsTryParseDeclare(node);
						this.#raiseAbstractModifierError(
							start,
							declared,
							block,
							declare_start,
							ambient_declare !== -1,
						);
						return declared;
					}
				}
				const declared =
					this.type === tstt.type
						? this.#parseDeclaredTypeAlias(node)
						: super.tsTryParseDeclare(node);
				if (declared && ambient_declare !== -1) {
					this.#raiseCheckerError(ambient_declare, TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT);
				}
				return declared;
			}

			// UPSTREAM(sveltejs/acorn-typescript, not reported yet): remove once a release
			// includes the fix
			/**
			 * The type alias after `declare type`, which TypeScript's parser reads
			 * whatever follows `type` (`isDeclaration`), and reports TS1142
			 * `Line break not permitted here.` at a name on the next line, or TS1003
			 * `Identifier expected.` at the token in its place, as after
			 * `export declare type` (see `#checkExportDeclarationStart`).
			 * acorn-typescript read `type` and then took nothing without a name on
			 * its line: `declare type;` compiled to `declare;`, and
			 * `declare type\nT = 1;` failed with `';' expected.`.
			 * @param {AST.Node} node
			 */
			#parseDeclaredTypeAlias(node) {
				return this.tsInAmbientContext(() => {
					this.next(); // `type`
					this.#checkKeywordJustRead();
					if (this.hasPrecedingLineBreak()) {
						this.raise(this.start, TS_ERRORS.LINE_BREAK_NOT_PERMITTED);
					}
					if (!Parser.acornTypeScript.tokenIsIdentifier(this.type)) {
						this.#raiseIdentifierExpected(this.getCurLookaheadState());
					}
					return this.tsParseTypeAliasDeclaration(node);
				});
			}

			/**
			 * Whether the statement being read is directly in an ambient namespace or
			 * module (or a global augmentation), where `declare` is TypeScript's
			 * checker error TS1038 `A 'declare' modifier cannot be used in an already
			 * ambient context.` (`checkGrammarModifiers`).
			 */
			#inAmbientModuleBlock() {
				return this.isAmbientContext && this.scopeStack.length > 1 && this.#atTopLevel();
			}

			/**
			 * What TypeScript's parser reads from the token `ahead` tokens on (the
			 * current one for 0), after a modifier on the same line: TypeScript's
			 * `isDeclaration`, for the modifiers this parser keeps on a declaration
			 * that isn't a class member (`abstract`, `declare`, and `async` before
			 * `function`). Returns those modifiers and the word that starts the
			 * declaration (`['declare', 'class']`), or `null` where TypeScript reads
			 * no declaration, or another modifier (`public`) comes first.
			 * @param {number} ahead
			 * @param {Parse.LookaheadState} [token] That token, when the caller has it
			 *   (see `#tokenAfter`)
			 * @returns {string[] | null}
			 */
			#declarationAfterModifier(
				ahead,
				token = ahead === 0 ? this.getCurLookaheadState() : this.lookahead(ahead),
			) {
				const is_identifier = Parser.acornTypeScript.tokenIsIdentifier;
				const none = this.#noDeclarationFrom.after_modifier;
				// The `abstract`s and `declare`s before it, read in a loop, where a call
				// for each overflowed the stack for thousands (see `#noDeclarationFrom`).
				/** @type {string[]} */
				const words = [];
				/** @type {number[]} */
				const starts = [];
				for (;;) {
					if (none.has(token.start)) break;
					const word = is_identifier(token.type) ? /** @type {string} */ (token.value) : '';
					if (word !== 'abstract' && word !== 'declare') {
						const declaration = this.#declarationAt(token);
						if (declaration) return [...words, ...declaration];
						break;
					}
					starts.push(token.start);
					const next = this.#tokenAfter(token);
					if (regex_line_break.test(this.input.slice(token.end, next.start))) break;
					words.push(word);
					token = next;
				}
				for (const start of starts) none.add(start);
				return null;
			}

			/**
			 * The word that starts the declaration TypeScript's parser reads from
			 * `token` (see `#declarationAfterModifier`), after any `async` before
			 * `function`, or `null`. Not `abstract` or `declare`, which are read
			 * before.
			 * @param {Parse.LookaheadState} token
			 * @returns {string[] | null}
			 */
			#declarationAt(token) {
				const is_identifier = Parser.acornTypeScript.tokenIsIdentifier;
				switch (token.type) {
					case tt._class:
					case tt._function:
					case tt._var:
					case tt._const:
						return [/** @type {string} */ (token.type.keyword)];
					case tt._import: {
						// An import declaration, not `import(…)` or `import.meta`.
						const after = this.#tokenAfter(token).type;
						return after === tt.string ||
							after === tt.star ||
							after === tt.braceL ||
							after.keyword !== undefined ||
							is_identifier(after)
							? ['import']
							: null;
					}
				}
				if (!is_identifier(token.type)) return null;
				const word = /** @type {string} */ (token.value);
				const next = this.#tokenAfter(token);
				const same_line = !regex_line_break.test(this.input.slice(token.end, next.start));
				switch (word) {
					case 'let':
					case 'enum':
						return [word];
					case 'interface':
					case 'type':
					case 'namespace':
						return same_line && is_identifier(next.type) ? [word] : null;
					case 'using':
						// Before an object pattern too (see `isUsingKeyword`).
						return same_line && (is_identifier(next.type) || next.type === tt.braceL)
							? [word]
							: null;
					case 'module':
						return same_line && (is_identifier(next.type) || next.type === tt.string)
							? [word]
							: null;
					case 'global':
						return next.type === tt.braceL ? [word] : null;
					case 'await': {
						// `await using x = y;`, with `using` on the line or a later one (see
						// `isUsingKeyword`).
						if (next.type !== tt.name || next.value !== 'using') return null;
						const after = this.#tokenAfter(next);
						return !regex_line_break.test(this.input.slice(next.end, after.start)) &&
							(is_identifier(after.type) || after.type === tt.braceL)
							? ['await']
							: null;
					}
					case 'async':
						return same_line && next.type === tt._function ? [word, 'function'] : null;
				}
				return null;
			}

			/**
			 * Where TypeScript's checker reports the namespace or module declaration
			 * that the current token starts, as TypeScript's parser reads one (see
			 * `#declarationAfterModifier`), when it isn't directly in the module's or
			 * a namespace's body (`checkGrammarModuleElementContext`), and the error:
			 * TS1234 for an ambient module (`module "m"`) or a global augmentation,
			 * and TS1235 for any other. It's the first token, after an `abstract`,
			 * which the output leaves out, so the editor shows TypeScript's own error
			 * on the output in its place. `null` when the token starts none.
			 * @returns {{ start: number, end: number, error: Diagnostic } | null}
			 */
			#moduleDeclarationPlace() {
				if (
					!Parser.acornTypeScript.tokenIsIdentifier(this.type) ||
					!MODULE_DECLARATION_START_WORDS.has(/** @type {string} */ (this.value))
				) {
					return null;
				}
				const words = this.#declarationAfterModifier(0);
				const keyword = words?.at(-1);
				if (!words || (keyword !== 'namespace' && keyword !== 'module' && keyword !== 'global')) {
					return null;
				}
				const tokens = [this.getCurLookaheadState()];
				while (tokens.length < words.length) {
					tokens.push(this.#tokenAfter(/** @type {Parse.LookaheadState} */ (tokens.at(-1))));
				}
				// An escape in a keyword but `global` is TS1260, which the parse throws
				// as TypeScript's parser reports it, before anything else.
				if (
					tokens.some(
						(token, i) =>
							words[i] !== 'global' && this.input.slice(token.start, token.end).includes('\\'),
					)
				) {
					return null;
				}
				const first = words[0] === 'abstract' ? tokens[1] : tokens[0];
				const ambient =
					keyword === 'global' ||
					(keyword === 'module' && this.lookahead(words.length).type === tt.string);
				return {
					start: first.start,
					end: first.end,
					error: ambient ? TS_ERRORS.NESTED_AMBIENT_MODULE : TS_ERRORS.NESTED_NAMESPACE,
				};
			}

			/**
			 * The token after `token`, which is the current token's lookahead state
			 * or one this gave, read as `lookahead` reads the tokens after the
			 * current one. A loop over the tokens ahead that steps with this reads
			 * each token once, where `this.lookahead(ahead)` for each `ahead` reads
			 * them all again every time, which is quadratic in a long run of words.
			 * @param {Parse.LookaheadState} token
			 * @returns {Parse.LookaheadState}
			 */
			#tokenAfter(token) {
				const state = this.getCurLookaheadState();
				const context = this.context;
				const pre_value = this.preValue;
				const pre_token = this.preToken;
				const is_lookahead = this.isLookahead;
				try {
					this.setLookaheadTokenState(token);
					// `lookahead`'s context from the current token, which it starts with
					// the current context alone, and carries from token to token.
					this.context = token.context === context ? [this.curContext()] : token.context.slice();
					this.isLookahead = true;
					this.nextToken();
					return this.getCurLookaheadState();
				} finally {
					this.setLookaheadTokenState(state);
					this.context = context;
					this.preValue = pre_value;
					this.preToken = pre_token;
					this.isLookahead = is_lookahead;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#155): remove once a release includes the fix
			/**
			 * The modifiers TypeScript's parser reads before a declaration from the
			 * token `ahead` tokens on (`isDeclaration`, `parseModifiers`), and the
			 * word that starts the declaration (see `#declarationAfterModifier`), or
			 * `null` where it reads no declaration: the words in
			 * `DECLARATION_MODIFIERS` on the line of the next token (`static` on any
			 * line), and `export` other than before `=`, `*`, `as`, decorators or
			 * the braces of an export. After `export`, `default` is one before a
			 * class, a function or an interface, or `abstract class` or
			 * `async function` on one line (`nextTokenCanFollowDefaultKeyword`).
			 * After a second `static` TypeScript reads no modifier but expects a
			 * declaration there (TS1146), whose position this gives.
			 * @param {number} ahead
			 * @returns {DeclarationModifiers | null}
			 */
			#readDeclarationModifiers(ahead) {
				const is_identifier = Parser.acornTypeScript.tokenIsIdentifier;
				/** @type {Parse.LookaheadState[]} */
				const modifiers = [];
				let declaration_expected = -1;
				// Each token read once (see `#tokenAfter`), and the words from which a
				// read found no declaration not again (see `#noDeclarationFrom`).
				const none = this.#noDeclarationFrom.modifiers;
				/** @type {number[]} */
				const starts = [];
				let token = ahead === 0 ? this.getCurLookaheadState() : this.lookahead(ahead);
				for (;;) {
					if (none.has(token.start)) break;
					const word = is_identifier(token.type) ? /** @type {string} */ (token.value) : '';
					if (DECLARATION_MODIFIERS.has(word)) {
						starts.push(token.start);
						if (word === 'static') {
							// TypeScript reports it where the modifiers before it end.
							if (declaration_expected === -1 && modifiers.some((m) => m.value === 'static')) {
								declaration_expected = /** @type {Parse.LookaheadState} */ (modifiers.at(-1)).end;
							}
						} else if (this.#lineBreakAfter(token.end)) {
							break;
						}
						if (declaration_expected === -1) modifiers.push(token);
						ahead++;
						token = this.#tokenAfter(token);
						continue;
					}
					if (token.type === tt._export) {
						starts.push(token.start);
						const next = this.#tokenAfter(token);
						if (next.type === tt._default) {
							const exported = this.#defaultExportedDeclaration(ahead + 2);
							if (exported === null) break;
							modifiers.push(token, next, ...exported.modifiers);
							return { modifiers, declaration: exported.declaration, declaration_expected };
						}
						const after = next.type === tstt.type ? this.#tokenAfter(next) : next;
						if (
							after.type === tt.eq ||
							after.type === tt.star ||
							after.type === tt.braceL ||
							after.type === tstt.at ||
							(after.type === tt.name && after.value === 'as')
						) {
							break;
						}
						if (declaration_expected === -1) modifiers.push(token);
						ahead++;
						token = next;
						continue;
					}
					if (modifiers.length === 0) return null;
					const declaration = this.#declarationAfterModifier(ahead, token);
					if (declaration?.length === 1) {
						return { modifiers, declaration: declaration[0], declaration_expected };
					}
					break;
				}
				for (const start of starts) none.add(start);
				return null;
			}

			/**
			 * The declaration TypeScript's parser reads after `export default` with
			 * modifiers (`nextTokenCanFollowDefaultKeyword`), from the token `ahead`
			 * tokens on: a class, a function or an interface, or `abstract` before
			 * `class` or `async` before `function` on one line, which are modifiers.
			 * @param {number} ahead
			 * @returns {{ modifiers: Parse.LookaheadState[], declaration: string } | null}
			 */
			#defaultExportedDeclaration(ahead) {
				const token = this.lookahead(ahead);
				if (
					token.type === tt._class ||
					token.type === tt._function ||
					token.type === tstt.interface
				) {
					return { modifiers: [], declaration: /** @type {string} */ (token.value) };
				}
				const next = this.lookahead(ahead + 1);
				if (
					!this.#lineBreakAfter(token.end) &&
					((token.type === tstt.abstract && next.type === tt._class) ||
						(token.type === tt.name && token.value === 'async' && next.type === tt._function))
				) {
					return { modifiers: [token], declaration: /** @type {string} */ (next.value) };
				}
				return null;
			}

			/**
			 * Whether to read the modifiers `read` gives with
			 * `#parseModifiedDeclaration`, after `export` (`exported`) or not: they
			 * include a modifier only a class member takes, a repeated one, `export`
			 * after another one, `async` anywhere but right before `function`, `async`
			 * with `declare`, `declare` before an import or a `using` declaration,
			 * `declare` in a block, where TypeScript reports TS1184 (#1264), or a
			 * second `static`. acorn-typescript reads none of these, or reads them
			 * without an error, and the other modifiers keep its reading and the
			 * overrides above.
			 *
			 * Not read here: modifiers before a namespace, a module, a global
			 * augmentation or an import inside a block, where TypeScript reports
			 * something else first; and where the tree has no place for them,
			 * `export default` after another `export`, outside the module's top
			 * level, or with `declare` (which the tree would print after `default`),
			 * and `export` before an import (which `parseExport` would read as an
			 * import alias).
			 * @param {DeclarationModifiers} read
			 * @param {boolean} exported
			 */
			#readsModifiedDeclaration(read, exported) {
				const values = read.modifiers.map((modifier) => /** @type {string} */ (modifier.value));
				if (exported) values.unshift('export');
				const word = read.declaration;
				if (
					(word === 'namespace' || word === 'module' || word === 'global' || word === 'import') &&
					!this.#atTopLevel()
				) {
					return false;
				}
				if (word === 'import' && values.includes('export')) return false;
				if (
					values.includes('default') &&
					(values.indexOf('export') !== values.lastIndexOf('export') ||
						this.scopeStack.length !== 1 ||
						values.includes('declare'))
				) {
					return false;
				}
				const async_index = values.indexOf('async');
				return (
					read.declaration_expected !== -1 ||
					new Set(values).size !== values.length ||
					values.some((value) => CLASS_MEMBER_MODIFIERS.has(value)) ||
					values.lastIndexOf('export') > 0 ||
					(async_index !== -1 &&
						(word !== 'function' ||
							async_index !== values.length - 1 ||
							values.includes('declare'))) ||
					(values.includes('declare') &&
						(word === 'import' || word === 'using' || word === 'await' || !this.#inStatementList()))
				);
			}

			/**
			 * The modifiers at the current token that `#parseModifiedDeclaration`
			 * reads, after `export` (`exported`) or at the start of a statement, or
			 * `null`.
			 * @param {boolean} exported
			 */
			#readModifiedDeclaration(exported) {
				const starts_modifier =
					(Parser.acornTypeScript.tokenIsIdentifier(this.type) &&
						DECLARATION_MODIFIERS.has(/** @type {string} */ (this.value))) ||
					(exported && this.type === tt._export);
				if (!starts_modifier) return null;
				const read = this.#readDeclarationModifiers(0);
				return read && this.#readsModifiedDeclaration(read, exported) ? read : null;
			}

			// UPSTREAM(sveltejs/acorn-typescript#155): remove once a release includes the fix
			/**
			 * TypeScript's parser reads the modifiers before a declaration greedily
			 * (`isDeclaration`, `parseModifiers`), whatever they are, and its checker
			 * reports the ones the declaration can't take (`checkGrammarModifiers`):
			 * a class member's modifier (`public class A {}`, TS1044; TS1024 for
			 * `readonly`, TS1275 for `accessor`), a repeated one
			 * (`declare declare class A {}`, TS1030), one out of order
			 * (`abstract export class A {}`, TS1029), `async` on anything but a
			 * function (TS1042) or with `declare` (TS1040), `declare` on an import
			 * (TS1079), and in a block any but `abstract` on a class or `async` on a
			 * function (TS1184). acorn-typescript reads only `abstract` and `declare`
			 * there, each once and in that order, and before these the statement
			 * failed to parse in every mode (sveltejs/acorn-typescript#155).
			 *
			 * Read the modifiers `#readsModifiedDeclaration` takes at the start of a
			 * statement. Before `export`, they go to `parseExport`, which reads the
			 * export, and `parseExportDeclaration` or
			 * `parseExportDefaultDeclaration` the declaration after it.
			 * @param {DeclarationModifiers} read
			 * @param {Record<string, boolean> | undefined} exports
			 * @returns {AST.Statement}
			 */
			#parseModifiedStatement(read, exports) {
				const context = this.#modifierContext();
				this.#checkModifiersRead(read.modifiers, read.declaration_expected);
				const export_index = read.modifiers.findIndex((modifier) => modifier.type === tt._export);
				if (export_index === -1) {
					const parse = () => {
						const declaration = this.#parseModifiedDeclaration(
							read.modifiers,
							read.modifiers.length,
							read.declaration,
							false,
						);
						this.#raiseModifierErrors(read.modifiers, declaration, context, null);
						return declaration;
					};
					const using =
						(read.declaration === 'using' || read.declaration === 'await') &&
						this.#usingPatternAhead();
					if (!context.block && !using) return /** @type {AST.Statement} */ (parse());
					// In a block, the errors in the declaration come after TS1184 at its
					// first modifier (#1264), and anywhere a `using` declaration's with a
					// binding pattern first come after its modifier's (TS1492 after TS1491
					// at `declare`), as TypeScript's checker reports a variable
					// statement's modifiers before its declarations
					// (`checkVariableStatement`).
					/** @type {CompileError[]} */
					const held = [];
					const declaration = this.#holdingErrors(held, parse);
					if (using) this.#releaseUsingErrors(held);
					else this.#releaseErrors(held);
					return /** @type {AST.Statement} */ (declaration);
				}
				const node = this.startNode();
				for (let index = 0; index < export_index; index++) this.next();
				this.#pendingModifiers = { read, context };
				return /** @type {AST.Statement} */ (
					/** @type {unknown} */ (this.parseExport(node, exports))
				);
			}

			/**
			 * Parse the declaration after `export` (or `export default`) when
			 * `#parseModifiedStatement` read modifiers before it, or when
			 * `#readModifiedDeclaration` reads some after it, and report them.
			 * @param {AST.ExportNamedDeclaration | null} node The export, unless it's a default one
			 * @returns {AST.Node | null}
			 */
			#parseModifiedExport(node) {
				const pending = this.#pendingModifiers;
				this.#pendingModifiers = null;
				/** @type {Parse.LookaheadState[]} */
				let modifiers;
				let read;
				let context;
				let skip;
				if (pending) {
					({ read, context } = pending);
					modifiers = read.modifiers;
					// `parseExport` has read the modifiers up to `export`, and `default`.
					const index = modifiers.findIndex((modifier) => modifier.type === tt._export);
					skip = modifiers.length - index - (modifiers[index + 1]?.type === tt._default ? 2 : 1);
				} else {
					read = this.#readModifiedDeclaration(true);
					if (!read) return null;
					context = this.#modifierContext();
					// `parseExport` has just read `export`.
					const exported = /** @type {Parse.LookaheadState} */ ({
						type: tt._export,
						value: 'export',
						start: this.lastTokStart,
						end: this.lastTokEnd,
						containsEsc: false,
					});
					this.#checkModifiersRead(read.modifiers, read.declaration_expected);
					modifiers = [exported, ...read.modifiers];
					skip = read.modifiers.length;
				}
				const parse = () => {
					const declaration = this.#parseModifiedDeclaration(
						modifiers,
						skip,
						read.declaration,
						node === null,
					);
					if (
						node &&
						(declaration.type === 'TSInterfaceDeclaration' ||
							declaration.type === 'TSTypeAliasDeclaration' ||
							/** @type {{ declare?: boolean }} */ (declaration).declare)
					) {
						node.exportKind = 'type';
					}
					this.#raiseModifierErrors(modifiers, declaration, context, pending ? 'inner' : 'outer');
					return declaration;
				};
				if (
					(read.declaration !== 'using' && read.declaration !== 'await') ||
					!this.#usingPatternAhead()
				) {
					return parse();
				}
				// A `using` declaration's errors come after its modifiers' (see
				// `#parseModifiedStatement`).
				/** @type {CompileError[]} */
				const held = [];
				const declaration = this.#holdingErrors(held, parse);
				this.#releaseUsingErrors(held);
				return declaration;
			}

			/**
			 * Where the statement being read is, for TypeScript's checks of its
			 * modifiers: inside a block rather than at the top level of the module or
			 * a namespace, and inside an ambient namespace or module.
			 * @returns {ModifierContext}
			 */
			#modifierContext() {
				return { block: !this.#inStatementList(), ambient: this.isAmbientContext };
			}

			/**
			 * Report TypeScript's parser errors in the modifiers read, whichever comes
			 * first: TS1260 for one written with an escape, or TS1146
			 * `Declaration expected.` at a second `static`.
			 * @param {Parse.LookaheadState[]} modifiers
			 * @param {number} declaration_expected
			 */
			#checkModifiersRead(modifiers, declaration_expected) {
				const escaped = modifiers.find((modifier) => modifier.containsEsc);
				if (escaped && (declaration_expected === -1 || escaped.start < declaration_expected)) {
					this.raise(escaped.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				if (declaration_expected !== -1)
					this.raise(declaration_expected, TS_ERRORS.DECLARATION_EXPECTED);
			}

			/**
			 * Read the last `skip` of `modifiers`, then the declaration that
			 * `declaration` starts, with the ones the tree keeps: `declare` (not on an
			 * import or a `using` declaration), `abstract` on a class and `async` on a
			 * function. The declaration starts at the first of these after `export`,
			 * or at its keyword, as when acorn-typescript reads them, and a class or
			 * function after `export default` needs no name.
			 * @param {Parse.LookaheadState[]} modifiers
			 * @param {number} skip
			 * @param {string} declaration
			 * @param {boolean} is_default
			 * @returns {AST.Node}
			 */
			#parseModifiedDeclaration(modifiers, skip, declaration, is_default) {
				const has = (/** @type {string} */ value) =>
					modifiers.some((modifier) => modifier.value === value);
				const declare =
					has('declare') &&
					declaration !== 'import' &&
					declaration !== 'using' &&
					declaration !== 'await';
				const abstract = has('abstract') && declaration === 'class';
				const async = has('async') && declaration === 'function';
				let start = -1;
				let start_loc = this.startLoc;
				for (let index = 0; index < skip; index++) {
					const value = this.value;
					if (
						start === -1 &&
						((value === 'declare' && declare) ||
							(value === 'abstract' && abstract) ||
							(value === 'async' && async))
					) {
						start = this.start;
						start_loc = this.startLoc;
					}
					this.next();
				}
				if (start === -1) {
					start = this.start;
					start_loc = this.startLoc;
				}
				const name = is_default ? 'nullableID' : true;
				if (declaration === 'class') {
					const node = /** @type {AST.ClassDeclaration} */ (this.startNodeAt(start, start_loc));
					if (abstract) node.abstract = true;
					if (!declare) return this.parseClass(node, name);
					node.declare = true;
					return this.tsInAmbientContext(() => this.parseClass(node, name));
				}
				if (declaration === 'function') {
					const node = /** @type {AST.FunctionDeclaration} */ (this.startNodeAt(start, start_loc));
					if (declare) /** @type {{ declare?: boolean }} */ (node).declare = true;
					const parse = () => {
						if (!is_default) return this.parseFunctionStatement(node, async, true);
						this.next(); // `function`
						return this.parseFunction(node, FUNC_STATEMENT | FUNC_NULLABLE_ID, false, async);
					};
					return declare ? this.tsInAmbientContext(parse) : parse();
				}
				if (is_default) {
					// `interface`, wherever its name is (see `hasFollowingLineBreak`).
					this.#defaultExportInterfaceStart = this.start;
					return /** @type {AST.Node} */ (super.parseExportDefaultDeclaration());
				}
				if (declare) {
					const node = this.startNodeAt(start, start_loc);
					const ambient = this.tsTryParseDeclare(node);
					if (!ambient) this.unexpected();
					/** @type {{ declare?: boolean }} */ (ambient).declare = true;
					return /** @type {AST.Node} */ (ambient);
				}
				if (has('declare') && (declaration === 'using' || declaration === 'await')) {
					// An ambient declaration to TypeScript, whose names need no
					// initializer (see `#parseConstWithoutInitializer`), when the
					// statement is one: not an escaped `using` read as a name, with a
					// declaration inside it.
					const outer = this.#declaredUsingStart;
					this.#declaredUsingStart = this.start;
					try {
						return this.parseStatement(null, this.#atTopLevel());
					} finally {
						this.#declaredUsingStart = outer;
					}
				}
				return this.parseStatement(null, this.#atTopLevel());
			}

			/**
			 * Report the modifiers of `declaration` as TypeScript's checker does, after
			 * it's parsed, as TypeScript reports syntax errors in it first. A strict
			 * parse throws the error TypeScript reports (`#modifierError`), and a
			 * collecting parse records it, and nothing more, as TypeScript reports one
			 * error for a declaration's modifiers (#961). For each modifier the tree
			 * leaves out, the declaration's metadata keeps the error TypeScript
			 * reports for that one once the first is fixed (`dropped_modifier_error`),
			 * so that the formatter refuses the code instead of printing it without
			 * the modifier.
			 *
			 * An exported global augmentation is TS2668 first, at the first modifier,
			 * as `parseExportDeclaration` reports it without modifiers. A statement
			 * that starts with `export` (`exported` is `'outer'`) inside a block has
			 * acorn's error for an export there already, which stands for TS1184 at
			 * `export`.
			 * @param {Parse.LookaheadState[]} modifiers
			 * @param {AST.Node} declaration
			 * @param {ModifierContext} context
			 * @param {'inner' | 'outer' | null} exported Where the export is, if any
			 */
			#raiseModifierErrors(modifiers, declaration, context, exported) {
				const kind = modified_declaration_kind(declaration);
				let found = this.#modifierError(modifiers, kind, context);
				if (
					exported &&
					declaration.type === 'TSModuleDeclaration' &&
					/** @type {AST.TSModuleDeclaration} */ (declaration).kind === 'global'
				) {
					// After a modifier error at the same position, as TypeScript orders
					// its errors by position and then by code.
					if (found && found.start <= modifiers[0].start) {
						this.#raiseCheckerError(found.start, found.error);
						found = null;
					}
					this.raise(modifiers[0].start, TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION);
				}
				if (
					exported === 'outer' &&
					context.block &&
					found?.start === modifiers[0].start &&
					found.error === TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE
				) {
					found = null;
				}
				if (found) this.#raiseCheckerError(found.start, found.error);
				if (!this.#collect) return;
				/** @type {CompileError[]} */
				const dropped = [];
				/** @type {Set<string>} */
				const kept = new Set();
				for (const modifier of modifiers) {
					const value = /** @type {string} */ (modifier.value);
					const keeps =
						!kept.has(value) &&
						(value === 'export' ||
							value === 'default' ||
							(value === 'declare' &&
								kind !== 'import' &&
								kind !== 'using' &&
								kind !== 'await using') ||
							(value === 'abstract' && kind === 'class') ||
							(value === 'async' && kind === 'function'));
					if (keeps) {
						kept.add(value);
						continue;
					}
					const duplicate = modifiers.some(
						(other) => other.start < modifier.start && other.value === value,
					);
					this.#report_recoverable_error_range(
						modifier.start,
						modifier.start + 1,
						dropped_modifier_error(value, kind, context.block, duplicate),
						dropped,
					);
				}
				if (dropped.length > 0) {
					declaration.metadata = { ...declaration.metadata, dropped_modifiers: dropped };
				}
			}

			/**
			 * Raise a checker error (see `CHECKER_LEVEL_ERRORS`) at `position`: a
			 * strict parse throws it, and a collecting one records it. Unlike `raise`,
			 * this keeps the position of the modifier errors that `raise` moves for
			 * acorn-typescript.
			 * @param {number} position
			 * @param {Diagnostic} error
			 * @param {number} [end] Where a collected error ends
			 */
			#raiseCheckerError(position, error, end = position + 1) {
				if (this.#throwsCheckerErrors()) {
					try {
						this.#throwError(position, error);
					} catch (thrown) {
						checker_errors_thrown.add(/** @type {object} */ (thrown));
						throw thrown;
					}
				}
				this.#recordCheckerLevelError(position, end, error, true);
			}

			/**
			 * Whether a checker error raised now is thrown: in a strict parse, unless
			 * checker errors are held (see `#holdingErrors`).
			 */
			#throwsCheckerErrors() {
				return !this.#collect && this.#hold.held === null;
			}

			/**
			 * Hold checker errors in `held` from here, or stop holding them (`null`),
			 * through acorn-typescript's undo log, as every change of `#hold` goes:
			 * an abandoned parse puts back what it held before. A change it didn't
			 * log would be undone to the value that a later logged one found, which
			 * could be a list of the abandoned parse's, where the errors after it
			 * would be held and never reported. (A `catch` that sets back the outer
			 * value before its `finally` sets it again needn't log it.)
			 * @param {CompileError[] | null} held
			 */
			#setHeld(held) {
				this.parseEffects?.willSet(this.#hold, 'held');
				this.#hold.held = held;
			}

			/**
			 * The error TypeScript's checker reports for the modifiers of a
			 * declaration of `kind` (`checkGrammarModifiers`), for the modifiers this
			 * parser reads before one, or `null`.
			 * @param {Parse.LookaheadState[]} modifiers
			 * @param {ModifiedDeclarationKind} kind
			 * @param {ModifierContext} context
			 * @returns {{ start: number, error: Diagnostic } | null}
			 */
			#modifierError(modifiers, kind, { block, ambient }) {
				if (block && kind !== 'module' && kind !== 'import') {
					// `reportObviousModifierErrors`, which checks the first modifier.
					const allowed = kind === 'class' ? 'abstract' : kind === 'function' ? 'async' : '';
					if (modifiers[0].value !== allowed) {
						return { start: modifiers[0].start, error: TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE };
					}
				}
				/** @type {Set<string>} */
				const flags = new Set();
				/** @type {Parse.LookaheadState | undefined} */
				let last_declare;
				/** @type {Parse.LookaheadState | undefined} */
				let last_async;
				for (const modifier of modifiers) {
					const value = /** @type {string} */ (modifier.value);
					/** @param {Diagnostic} error */
					const at = (error) => ({ start: modifier.start, error });
					/** @param {string[]} others */
					const precedes = (...others) => others.find((other) => flags.has(other));
					switch (value) {
						case 'public':
						case 'protected':
						case 'private': {
							if (precedes('public', 'protected', 'private')) {
								return at(TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN);
							}
							const other = precedes('static', 'accessor', 'readonly', 'async');
							if (other) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, other));
							if (!block) return at(TS_ERRORS.MODIFIER_ON_MODULE_ELEMENT(value));
							if (flags.has('abstract')) {
								return at(
									(value === 'private'
										? TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH
										: TS_ERRORS.MODIFIER_MUST_PRECEDE)(value, 'abstract'),
								);
							}
							break;
						}
						case 'static': {
							const other = precedes('readonly', 'async', 'accessor');
							if (other) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, other));
							if (!block) return at(TS_ERRORS.MODIFIER_ON_MODULE_ELEMENT(value));
							if (flags.has('abstract'))
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, 'abstract'));
							break;
						}
						case 'accessor': {
							if (flags.has('accessor')) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							const other = precedes('readonly', 'declare');
							if (other) return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, other));
							return at(TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED);
						}
						case 'readonly':
							return at(
								flags.has('readonly')
									? TS_ERRORS.MODIFIER_ALREADY_SEEN(value)
									: TS_ERRORS.READONLY_MODIFIER_NOT_ALLOWED,
							);
						case 'export': {
							if (flags.has('export')) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							const other = precedes('declare', 'abstract', 'async');
							if (other) return at(TS_ERRORS.MODIFIER_MUST_PRECEDE(value, other));
							if (kind === 'using' || kind === 'await using') {
								return at(using_modifier_error(kind, value));
							}
							break;
						}
						case 'declare':
							if (flags.has('declare')) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (flags.has('async')) return at(TS_ERRORS.MODIFIER_IN_AMBIENT_CONTEXT('async'));
							if (kind === 'using' || kind === 'await using') {
								return at(using_modifier_error(kind, value));
							}
							if (ambient && !block) return at(TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT);
							if (flags.has('accessor'))
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, 'accessor'));
							last_declare = modifier;
							break;
						case 'abstract':
							if (flags.has('abstract')) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (kind !== 'class') return at(TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED);
							break;
						case 'async':
							if (flags.has('async')) return at(TS_ERRORS.MODIFIER_ALREADY_SEEN(value));
							if (flags.has('declare') || ambient)
								return at(TS_ERRORS.MODIFIER_IN_AMBIENT_CONTEXT(value));
							if (flags.has('abstract'))
								return at(TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH(value, 'abstract'));
							last_async = modifier;
							break;
					}
					flags.add(value);
				}
				if (kind === 'import' && last_declare) {
					return { start: last_declare.start, error: TS_ERRORS.MODIFIER_ON_IMPORT('declare') };
				}
				if (last_async && kind !== 'function') {
					return {
						start: last_async.start,
						error: TS_ERRORS.MODIFIER_CANNOT_BE_USED_HERE('async'),
					};
				}
				return null;
			}

			// UPSTREAM(sveltejs/acorn-typescript#151): remove once a release includes the fix
			/**
			 * A TypeScript word in parentheses at the start of a statement is an
			 * expression, as in TypeScript: `(abstract) class A {}` is the
			 * expression `(abstract)` with a missing `;` (TS1005) before `class`.
			 * acorn-typescript's `parseExpressionStatement` passes any statement
			 * whose expression is a name to this method, and without
			 * `preserveParens` acorn gives the name in `(abstract)` itself, so the
			 * word was read as the keyword: `(abstract) class A {}` compiled as an
			 * abstract class, `(declare) class A {}` as an ambient one, and
			 * `(type) T = 1;` as a type alias, where a collecting parse (which
			 * keeps the parentheses) failed. A parenthesized name starts after the
			 * statement does.
			 *
			 * UPSTREAM(sveltejs/acorn-typescript, not reported yet): `declare` before
			 * a token that starts no declaration is the name `declare`, as in
			 * TypeScript (see `#declarationAfterDeclare`). acorn-typescript read the
			 * `;` after it (`declare; foo;` then failed at `foo`), and a word that
			 * starts a declaration only before a name, which it then dropped:
			 * `declare namespace;` compiled to `declare;`, and `declare global;` to
			 * a global augmentation without a body, which esbuild rejects.
			 * @type {Parse.Parser['tsParseExpressionStatement']}
			 */
			tsParseExpressionStatement(node, expr) {
				if (expr.start !== node.start) return undefined;
				if (expr.name === 'declare' && !this.#declarationAfterDeclare()) {
					// TypeScript ends the statement after the name, without an error
					// before a token on its line (see `semicolon`).
					this.#nameDeclareStart = /** @type {number} */ (expr.start);
					return undefined;
				}
				if (
					expr.name === 'declare' &&
					expr.start !== this.#declareAfterAbstract &&
					this.#inAmbientModuleBlock()
				) {
					// See `tsTryParseDeclare`.
					this.#ambientDeclareStart = /** @type {number} */ (expr.start);
				}
				return super.tsParseExpressionStatement(node, expr);
			}

			/**
			 * Whether TypeScript's parser reads a declaration after the `declare` just
			 * read, from the current token (`isDeclaration`): on its line, `type`, or
			 * what `#startsDeclaration` takes. Where it reads none, `declare` is a
			 * name, and TypeScript reports no missing `;` after it
			 * (`parseErrorForMissingSemicolonAfter`).
			 */
			#declarationAfterDeclare() {
				if (this.type === tt.semi || this.canInsertSemicolon()) return false;
				if (this.type === tstt.type) return true;
				return this.#startsDeclaration();
			}

			/**
			 * Whether `token` is a name TypeScript's parser reads as a binding's
			 * (`isBindingIdentifier`): not `enum`, a reserved word, which
			 * acorn-typescript's `tokenIsIdentifier` takes.
			 * @param {Parse.LookaheadState} token
			 */
			#isBindingName(token) {
				return Parser.acornTypeScript.tokenIsIdentifier(token.type) && token.value !== 'enum';
			}

			/**
			 * Whether TypeScript's parser reads a declaration from the current token
			 * (`isDeclaration`): a word or keyword that starts one there (see
			 * `#declarationAfterModifier`), `export` before `=`, `*`, `{`, `default`,
			 * `as` or `@` (after `type`, too), or a modifier, `export`, or one on its
			 * line (`static` on any line), and then one of these.
			 */
			#startsDeclaration() {
				/** @type {number[]} */
				const starts = [];
				if (this.#readsDeclaration(starts)) return true;
				for (const start of starts) this.#noDeclarationFrom.starts.add(start);
				return false;
			}

			/**
			 * `#startsDeclaration`, which adds where the modifiers and `export`s it
			 * comes to start to `starts`.
			 * @param {number[]} starts
			 */
			#readsDeclaration(starts) {
				const is_identifier = Parser.acornTypeScript.tokenIsIdentifier;
				// Each token read once (see `#tokenAfter`), and the words from which a
				// read found no declaration not again (see `#noDeclarationFrom`).
				let token = this.getCurLookaheadState();
				for (;;) {
					if (this.#noDeclarationFrom.starts.has(token.start)) return false;
					if (!is_identifier(token.type)) {
						if (token.type === tt._import) {
							// An import declaration, not `import(…)` or `import.meta`.
							const after = this.#tokenAfter(token).type;
							return (
								after === tt.string ||
								after === tt.star ||
								after === tt.braceL ||
								after.keyword !== undefined ||
								is_identifier(after)
							);
						}
						if (token.type === tt._export) {
							starts.push(token.start);
							const next = this.#tokenAfter(token);
							const after = next.type === tstt.type ? this.#tokenAfter(next) : next;
							if (
								after.type === tt.eq ||
								after.type === tt.star ||
								after.type === tt.braceL ||
								after.type === tt._default ||
								after.type === tstt.at ||
								(after.type === tt.name && after.value === 'as')
							) {
								return true;
							}
							token = next;
							continue;
						}
						return (
							token.type === tt._var ||
							token.type === tt._const ||
							token.type === tt._function ||
							token.type === tt._class
						);
					}
					const word = /** @type {string} */ (token.value);
					const next = this.#tokenAfter(token);
					const same_line = !regex_line_break.test(this.input.slice(token.end, next.start));
					switch (word) {
						case 'let':
						case 'enum':
							return true;
						case 'using':
							return same_line && (is_identifier(next.type) || next.type === tt.braceL);
						case 'await': {
							// `await using x = y;`, with `using` on the line or the next.
							if (next.type !== tt.name || next.value !== 'using') return false;
							const after = this.#tokenAfter(next);
							return (
								!regex_line_break.test(this.input.slice(next.end, after.start)) &&
								(is_identifier(after.type) || after.type === tt.braceL)
							);
						}
						case 'interface':
						case 'type':
						case 'defer':
							return same_line && is_identifier(next.type);
						case 'namespace':
						case 'module':
							return same_line && (is_identifier(next.type) || next.type === tt.string);
						case 'global':
							// Before an identifier, on any line, which no keyword is: after
							// `declare global` and a line break, `async as T;` is a statement.
							return (
								next.type === tt.braceL ||
								next.type === tt._export ||
								(next.type === tt.name &&
									!TYPESCRIPT_KEYWORD_NAMES.has(/** @type {string} */ (next.value)))
							);
						case 'static':
							starts.push(token.start);
							token = next;
							continue;
						case 'abstract':
						case 'accessor':
						case 'async':
						case 'declare':
						case 'private':
						case 'protected':
						case 'public':
						case 'readonly':
							starts.push(token.start);
							if (!same_line) return false;
							// `declare type` starts a type alias.
							if (word === 'declare' && next.type === tstt.type) return true;
							token = next;
							continue;
					}
					return false;
				}
			}

			/**
			 * Whether the last token, a word, was written with an escape.
			 */
			#lastWordEscaped() {
				return this.input.slice(this.lastTokStart, this.lastTokEnd).includes('\\');
			}

			/**
			 * Report TS1260 `Keywords cannot contain escape characters.` at the word
			 * just read, if it was written with an escape: TypeScript's parser reads
			 * an escaped keyword as the keyword and reports it.
			 */
			#checkKeywordJustRead() {
				if (this.#lastWordEscaped()) this.raise(this.lastTokStart, TS_ERRORS.KEYWORD_ESCAPE);
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#152): remove once a release includes the fix
			/**
			 * The word `intrinsic` right after the alias's `=` is the `intrinsic`
			 * keyword (`TSIntrinsicKeyword`), unless a `.` follows, as in
			 * TypeScript's `parseTypeAliasDeclaration`; written with an escape, it's
			 * TS1260 `Keywords cannot contain escape characters.`. acorn-typescript
			 * checked for the `interface` token there instead, so
			 * `type T = intrinsic;` was a reference to a type named `intrinsic`, and
			 * `type T = interface;` the keyword, which compiled to
			 * `type T = intrinsic;` (sveltejs/acorn-typescript#152). This is
			 * acorn-typescript's method with that check changed.
			 *
			 * `type` before a type alias's name, written with an escape, is
			 * TypeScript's TS1260 (see `#checkKeywordJustRead`). acorn-typescript
			 * read `\u0074ype T = 1;` as a type alias without an error.
			 * @type {Parse.Parser['tsParseTypeAliasDeclaration']}
			 */
			tsParseTypeAliasDeclaration(node) {
				// `type` has just been read.
				this.#checkKeywordJustRead();
				const alias = /** @type {AST.TSTypeAliasDeclaration} */ (node);
				alias.id = this.parseIdent();
				this.checkLValSimple(
					alias.id,
					/** @type {Parse.BindingType[keyof Parse.BindingType]} */ (BIND_TS_TYPE),
				);
				this.maybeExportDefined(this.currentScope(), alias.id.name);
				alias.typeAnnotation = this.tsInType(() => {
					alias.typeParameters = this.tsTryParseTypeParameters(
						this.tsParseInOutModifiers.bind(this),
					);
					// TS1005 `'=' expected.`, as TypeScript's parser reports it, where
					// acorn reported `Unexpected token`.
					if (this.type !== tt.eq) this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('='));
					this.next();
					if (
						this.type === tt.name &&
						this.value === 'intrinsic' &&
						this.lookahead().type !== tt.dot
					) {
						if (this.containsEsc) this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
						const keyword = this.startNode();
						this.next();
						return /** @type {AST.TypeNode} */ (
							this.finishNode(
								keyword,
								/** @type {AST.TSIntrinsicKeyword['type']} */ ('TSIntrinsicKeyword'),
							)
						);
					}
					return this.tsParseType();
				});
				this.semicolon();
				return /** @type {AST.TSTypeAliasDeclaration} */ (
					this.finishNode(
						alias,
						/** @type {AST.TSTypeAliasDeclaration['type']} */ ('TSTypeAliasDeclaration'),
					)
				);
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `module` or `namespace` before a name, written with an escape, is
			 * TypeScript's TS1260 (see `#checkKeywordJustRead`). acorn-typescript
			 * read `n\u0061mespace N {}` as a namespace without an error.
			 * @type {Parse.Parser['tsParseModuleOrNamespaceDeclaration']}
			 */
			tsParseModuleOrNamespaceDeclaration(node, nested) {
				// `module` or `namespace` has just been read, or the `.` of a dotted
				// name.
				if (!nested) this.#checkKeywordJustRead();
				return super.tsParseModuleOrNamespaceDeclaration(node, nested);
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `module` before a string, written with an escape, is TypeScript's
			 * TS1260 (see `#checkKeywordJustRead`); acorn-typescript read
			 * `\u006dodule "m" {}` without an error. `global` is the declaration's
			 * name, which TypeScript reads as an identifier, so an escape there is
			 * no error, where acorn-typescript rejected `declare \u0067lobal {}`.
			 * @type {Parse.Parser['tsParseAmbientExternalModuleDeclaration']}
			 */
			tsParseAmbientExternalModuleDeclaration(node) {
				if (this.type === tt.string) {
					// `module` has just been read.
					this.#checkKeywordJustRead();
				} else if (this.type === tstt.global) {
					// acorn-typescript takes `global` only without an escape.
					/** @type {Parse.Parser} */ (this).containsEsc = false;
				}
				const declaration = super.tsParseAmbientExternalModuleDeclaration(node);
				// UPSTREAM(sveltejs/acorn-typescript#110): this port differs from the
				// upstream fix on purpose, to follow TypeScript (see
				// `global_augmentation_names`), so don't just delete it once a release
				// includes that fix. Upstream then declares every name the block
				// declares itself, and its `maybeExportDefined` also clears the pending
				// undefined exports, before this runs. Either keep upstream from
				// declaring them here (and restore the exports it clears) or send these
				// rules upstream first.
				// What a `declare global` block declares merges into the global scope,
				// so the file can export it: `declare global { class Model {} }` then
				// `export { Model };`. acorn-typescript declared none of its names
				// outside the block, so the export failed as undefined (#601). Declare
				// each one in the enclosing scope, where only an export specifier sees
				// it, as upstream's fix does. Only a block at the top level adds
				// globals; see `global_augmentation_names` for the names.
				if (
					declaration.kind === 'global' &&
					declaration.body?.type === 'TSModuleBlock' &&
					this.currentScope().flags & SCOPE_TOP
				) {
					const body = /** @type {AST.Node[]} */ (declaration.body.body);
					const exported_only = body.some(is_export_declaration);
					for (const statement of body) {
						for (const id of global_augmentation_names(statement, exported_only)) {
							if (id?.type !== 'Identifier') continue;
							this.declareName(
								id.name,
								/** @type {Parse.BindingType[keyof Parse.BindingType]} */ (
									BIND_FLAGS_TS_EXPORT_ONLY
								),
								/** @type {number} */ (id.start),
							);
						}
					}
				}
				return declaration;
			}

			// UPSTREAM(sveltejs/acorn-typescript#144): remove once a release includes the fix
			/**
			 * After `export default`, TypeScript reads `interface` as the start of an
			 * interface declaration wherever the name is (`nextTokenCanFollowDefaultKeyword`),
			 * as `interface` is a reserved word there. acorn-typescript's
			 * `tsParseInterfaceDeclaration` declines `interface` before a line break,
			 * which is TypeScript's rule at the start of a statement, and
			 * `export default interface` with `I {}` on the next line failed with
			 * `The keyword 'interface' is reserved`. `parseExportDefaultDeclaration`
			 * marks that `interface`, for which there's no line break to check.
			 * @type {Parse.Parser['hasFollowingLineBreak']}
			 */
			hasFollowingLineBreak() {
				return this.start !== this.#defaultExportInterfaceStart && super.hasFollowingLineBreak();
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `as` or `satisfies` after an operand, written with an escape, is
			 * TypeScript's TS1260: its parser reads the operator and reports the
			 * escape. acorn-typescript read a name there, which failed as
			 * `Unexpected token` at it.
			 * @type {Parse.Parser['parseExprOp']}
			 */
			parseExprOp(left, leftStartPos, leftStartLoc, minPrec, forInit) {
				if (
					this.containsEsc &&
					this.type === tt.name &&
					(this.value === 'as' || this.value === 'satisfies') &&
					/** @type {number} */ (tt._in.binop) > minPrec &&
					!this.hasPrecedingLineBreak()
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				return super.parseExprOp(left, leftStartPos, leftStartLoc, minPrec, forInit);
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `keyof`, `readonly`, `unique` or `infer` where a type starts, written
			 * with an escape, is TypeScript's TS1260: its parser reads the operator
			 * and reports the escape. acorn-typescript read a type name there, and
			 * failed at the type after it.
			 * @type {Parse.Parser['tsParseTypeOperatorOrHigher']}
			 */
			tsParseTypeOperatorOrHigher() {
				if (
					this.containsEsc &&
					(Parser.acornTypeScript.tokenIsTSTypeOperator(this.type) ||
						(this.type === tt.name && this.value === 'infer'))
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				if (
					this.type === tt.name &&
					this.value === 'renders' &&
					this.#functionModifiers &&
					!this.containsEsc &&
					is_renders_operator(this.input, this.end)
				) {
					return this.#parseRendersType();
				}
				return super.tsParseTypeOperatorOrHigher();
			}

			/**
			 * A render type, `renders C` (#1639): a type operator, as `keyof T` is,
			 * that binds as tightly, so `renders A | B` is `(renders A) | B`. Only
			 * in a `.tsrx` file, where a type follows it on its line (see
			 * `is_renders_operator`).
			 * @returns {AST.TSTypeOperator}
			 */
			#parseRendersType() {
				const node = /** @type {AST.TSTypeOperator} */ (this.startNode());
				this.next();
				node.operator = 'renders';
				node.typeAnnotation = this.tsParseTypeOperatorOrHigher();
				return this.finishNode(node, /** @type {AST.TSTypeOperator['type']} */ ('TSTypeOperator'));
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * A keyword type written with an escape (`\u0073tring`) is TypeScript's
			 * TS1260, unless a `.` follows, where it's the start of a type name.
			 * acorn-typescript read the keyword type without an error.
			 * @type {Parse.Parser['tsParseNonArrayType']}
			 */
			tsParseNonArrayType() {
				if (
					this.containsEsc &&
					this.type === tt.name &&
					KEYWORD_TYPES.has(/** @type {string} */ (this.value)) &&
					this.lookaheadCharCode() !== CharCode.dot
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				return super.tsParseNonArrayType();
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `is` after a type predicate's name, written with an escape, is
			 * TypeScript's TS1260: its parser reads the predicate and reports the
			 * escape. acorn-typescript read the name as the type, then failed at `is`
			 * with `Unexpected token`.
			 * @type {Parse.Parser['tsParseTypePredicatePrefix']}
			 */
			tsParseTypePredicatePrefix() {
				const name = super.tsParseTypePredicatePrefix();
				if (name === undefined) this.#checkEscapedPredicateIs();
				return name;
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `is` after `this` in a type, written with an escape, is TypeScript's
			 * TS1260, as after a name (see `tsParseTypePredicatePrefix`).
			 * @type {Parse.Parser['tsParseThisTypeOrThisTypePredicate']}
			 */
			tsParseThisTypeOrThisTypePredicate() {
				const type = super.tsParseThisTypeOrThisTypePredicate();
				if (type.type === 'TSThisType') this.#checkEscapedPredicateIs();
				return type;
			}

			/**
			 * Report TS1260 at the current token if it's `is` written with an escape,
			 * on the line of a type predicate's name or `this`, which acorn-typescript
			 * has read.
			 */
			#checkEscapedPredicateIs() {
				if (
					this.containsEsc &&
					this.type === tt.name &&
					this.value === 'is' &&
					!this.hasPrecedingLineBreak()
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#158): remove once a release gives the body as a node
			/**
			 * An enum's members in a `TSEnumBody` that spans its braces, as in
			 * typescript-estree and Babel 8. acorn-typescript keeps them on the
			 * declaration, Babel 7's shape.
			 * @type {Parse.Parser['tsParseEnumDeclaration']}
			 */
			tsParseEnumDeclaration(node, properties) {
				const declaration = /** @type {any} */ (super.tsParseEnumDeclaration(node, properties));
				// The body starts at the `{`, after the whitespace and comments after the name
				regex_space_and_comments.lastIndex = declaration.id.end;
				const start =
					declaration.id.end +
					/** @type {RegExpExecArray} */ (regex_space_and_comments.exec(this.input))[0].length;
				const body = /** @type {any} */ (this.startNodeAt(start, this.#positionAt(start)));
				body.members = declaration.members;
				delete declaration.members;
				declaration.body = this.finishNodeAt(
					body,
					'TSEnumBody',
					declaration.end,
					declaration.loc.end,
				);
				return declaration;
			}

			// UPSTREAM(sveltejs/acorn-typescript#7): remove once a release gives the name as a node
			/**
			 * A type parameter's name (`T` in `<T>`, a mapped type's key, `infer U`)
			 * as the `Identifier` acorn-typescript reads, with its position, as in
			 * typescript-estree. acorn-typescript keeps only its string, Babel 7's
			 * shape (#873).
			 * @type {Parse.Parser['tsParseTypeParameterName']}
			 */
			tsParseTypeParameterName() {
				return /** @type {any} */ (this.parseIdent());
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `as` after a mapped type's type parameter, written with an escape, is
			 * TypeScript's TS1260: its parser reads the `as` clause. acorn-typescript
			 * failed at `as` with `Unexpected token`.
			 * @type {Parse.Parser['tsParseMappedTypeParameter']}
			 */
			tsParseMappedTypeParameter() {
				const parameter = super.tsParseMappedTypeParameter();
				if (this.containsEsc && this.type === tt.name && this.value === 'as') {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				return parameter;
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `abstract` before `new` in a type, written with an escape, is
			 * TypeScript's TS1260: its parser reads an abstract constructor type.
			 * acorn-typescript read a type named `abstract` and failed at `new`.
			 * @type {Parse.Parser['isAbstractConstructorSignature']}
			 */
			isAbstractConstructorSignature() {
				if (this.type === tstt.abstract && this.containsEsc && this.lookahead().type === tt._new) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				return super.isAbstractConstructorSignature();
			}

			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `require` before `(` in an import-equals declaration, written with an
			 * escape, is TypeScript's TS1260: its parser reads an external module
			 * reference. acorn-typescript read a name and failed at `(`.
			 * @type {Parse.Parser['tsIsExternalModuleReference']}
			 */
			tsIsExternalModuleReference() {
				if (
					this.containsEsc &&
					this.type === tt.name &&
					this.value === 'require' &&
					this.lookaheadCharCode() === CharCode.openParen
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				return super.tsIsExternalModuleReference();
			}

			/**
			 * Report TS1260 at `enum`, or at `interface` before a name on its line,
			 * written with an escape where a statement starts, or after `const`:
			 * TypeScript's parser reads the keyword there, where acorn reported a
			 * reserved word or acorn-typescript `Unexpected token` at it
			 * (sveltejs/acorn-typescript#147).
			 */
			#checkEscapedDeclarationKeyword() {
				if (this.type === tt._const) {
					regex_escaped_word.lastIndex = this.nextTokenStart();
					if (!regex_escaped_word.test(this.input)) return;
					const next = this.lookahead();
					if (next.type === tstt.enum) this.raise(next.start, TS_ERRORS.KEYWORD_ESCAPE);
					return;
				}
				if (
					this.containsEsc &&
					(this.type === tstt.enum ||
						(this.type === tstt.interface && this.#declarationAfterModifier(0) !== null))
				) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#113): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#124): remove once a release includes the fix
			/**
			 * A class after `export default` is a declaration whose name is optional,
			 * with or without `abstract` and decorators, as in TypeScript:
			 *
			 * - `export default abstract class {}`: acorn-typescript parsed the
			 *   abstract class with a required name (sveltejs/acorn-typescript#113,
			 *   also in #110).
			 * - `export default @dec class B {}` and
			 *   `export default @dec abstract class {}`: acorn-typescript left the `@`
			 *   to acorn, which parses an expression there, so the class became a
			 *   class expression, and `abstract` an identifier followed by an
			 *   unexpected `class`. Read the decorators first, as `parseStatement`
			 *   does, then parse the class declaration, which takes them and starts at
			 *   the first one (sveltejs/acorn-typescript#124).
			 *
			 * A class after `export default (` stays an expression, and so do the
			 * at-sign constructs (`export default @if (a) { … }`), which aren't
			 * decorators (see `parseExprAtom`).
			 *
			 * `interface` starts an interface declaration there wherever its name is
			 * (see `hasFollowingLineBreak`, sveltejs/acorn-typescript#144).
			 * `interface`, and `abstract` before a class, written with an escape, are
			 * TypeScript's TS1260 `Keywords cannot contain escape characters.`: its
			 * parser reads them as the keywords, where acorn-typescript failed at the
			 * name or the class (sveltejs/acorn-typescript#147).
			 *
			 * After decorators, `declare`, with `abstract` before or after it, is a
			 * modifier of an ambient class on its line, whose name is optional:
			 * `export default @dec declare class A {}`, as TypeScript reads it
			 * (after `export default`, `@` starts a declaration, and its modifiers
			 * follow the decorators). It failed at `class`, as acorn-typescript read
			 * `declare` as the exported expression (sveltejs/acorn-typescript#156).
			 * Without decorators, `declare` there is the exported value, as in
			 * TypeScript.
			 * @type {Parse.Parser['parseExportDefaultDeclaration']}
			 */
			parseExportDefaultDeclaration() {
				if (this.#pendingModifiers) {
					// Modifiers before `export` (see `#parseModifiedStatement`).
					return /** @type {AST.Declaration} */ (this.#parseModifiedExport(null));
				}
				const decorated =
					this.type === tstt.at &&
					!this.#isCodeBlockStart(this.start) &&
					!this.#isJSXControlFlowDirectiveStart();
				const parse = () => {
					if (decorated) {
						// Throws unless a class follows, as for decorators before a
						// statement, which they are (see `parseDecorators`).
						this.#readingDefaultExportDecorators = true;
						this.parseDecorators();
					}
					if (this.type === tstt.interface) {
						if (this.containsEsc) this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
						this.#defaultExportInterfaceStart = this.start;
					} else if (
						this.type === tstt.abstract &&
						this.containsEsc &&
						this.lookahead().type === tt._class &&
						!this.#lineBreakAfter(this.end)
					) {
						this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
					}
					if (this.isAbstractClass()) {
						const node = /** @type {AST.ClassDeclaration} */ (this.startNode());
						this.next(); // `abstract`
						node.abstract = true;
						return this.parseClass(node, 'nullableID');
					}
					if (decorated && this.type === tt._class) {
						return this.parseClass(this.startNode(), 'nullableID');
					}
					if (decorated && (this.isDeclareClass() || this.#isAbstractDeclareClass())) {
						// UPSTREAM(sveltejs/acorn-typescript#156): remove once a release includes the fix
						const node = /** @type {AST.ClassDeclaration} */ (this.startNode());
						while (this.type !== tt._class) {
							// `declare` and `abstract`, in either order.
							if (this.type === tstt.abstract) node.abstract = true;
							this.next();
						}
						node.declare = true;
						return this.tsInAmbientContext(() => this.parseClass(node, 'nullableID'));
					}
					return super.parseExportDefaultDeclaration();
				};
				return decorated && this.#collect ? this.#parseDecoratedStatement(parse) : parse();
			}

			/**
			 * TypeScript's parser takes decorators before any declaration and reports
			 * those before something other than a class from its checker (TS1206,
			 * whatever `experimentalDecorators` says): `@dec function f() {}`,
			 * `@dec const x = 1;`, `export @dec function f() {}`,
			 * `export default @dec function f() {}`, `@dec export function f() {}`.
			 * acorn-typescript throws `Leading decorators must be attached to a class
			 * declaration.` for them. When a declaration follows, a strict parse
			 * throws it at the decorators instead, and a collecting one records it
			 * there (see `raise`) and takes them off the decorator stack, so that no
			 * later class takes them, and the statement is parsed without them.
			 * Before anything else it still throws, as TypeScript's parser expects a
			 * declaration there: `#parseDecoratedStatement` throws it if the
			 * statement after all isn't one (`@dec type;`). Decorators in an
			 * expression (`const y = @dec 1;`) still throw.
			 * UPSTREAM(sveltejs/acorn-typescript#89)
			 * @type {Parse.Parser['parseDecorators']}
			 */
			parseDecorators(allowExport) {
				const outer = this.#leadingDecoratorsStart;
				// A statement's own decorators: acorn-typescript's `parseStatement` is
				// the only caller that allows `export` after them, and
				// `parseExportDefaultDeclaration` reads those after `export default`.
				const leading = allowExport || this.#readingDefaultExportDecorators;
				this.#readingDefaultExportDecorators = false;
				this.#leadingDecoratorsStart = leading ? this.start : -1;
				try {
					super.parseDecorators(allowExport);
					this.#checkDecoratorsBeforeExport();
				} finally {
					this.#leadingDecoratorsStart = outer;
				}
			}

			/**
			 * An at-sign construct (`@{ … }`, `@if`, `@for`, `@switch`, `@try`) after
			 * `export` isn't a declaration, though acorn-typescript takes any `@` there
			 * for the decorators of one. It's then `Unexpected token`, as any other
			 * token that starts neither a declaration nor the braces of an export
			 * (`export foo`), and after `export declare` acorn-typescript's error for
			 * a missing ambient declaration. It used to be parsed as a statement, and
			 * the parser crashed with a TypeError when `parseExport` read its `id`.
			 *
			 * `global` before `{` starts a global augmentation, which TypeScript's
			 * parser reads after `export` (or `export declare`), and reports from its
			 * checker (see `parseExportDeclaration`). acorn-typescript didn't take
			 * `global` for the start of a declaration, and failed at it
			 * (sveltejs/acorn-typescript#146).
			 * @type {Parse.Parser['shouldParseExportStatement']}
			 */
			shouldParseExportStatement() {
				if (
					this.type === tstt.at &&
					(this.#isCodeBlockStart(this.start) || this.#isJSXControlFlowDirectiveStart())
				) {
					return false;
				}
				// UPSTREAM(sveltejs/acorn-typescript#146): remove once a release includes the fix
				if (this.type === tstt.global && this.lookahead().type === tt.braceL) return true;
				// UPSTREAM(sveltejs/acorn-typescript#155): remove once a release includes the fix
				if (this.#pendingModifiers || this.#readModifiedDeclaration(true)) return true;
				return super.shouldParseExportStatement();
			}

			// UPSTREAM(sveltejs/acorn-typescript#132): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#137): remove once a release includes the fix
			/**
			 * What follows `export` has to be a declaration. Where TypeScript's parser
			 * finds none, report its error, TS1128 `Declaration or statement
			 * expected.` at `export`:
			 *
			 * - `abstract`, `module`, `namespace` or `type` before a line break
			 *   (`export abstract` with `class A {}` on the next line), or before a
			 *   token that starts no declaration (`export abstract;`).
			 *   acorn-typescript's `shouldParseExportStatement` takes these words for
			 *   the start of one, but its `tsParseDeclaration` declines them, as
			 *   TypeScript does. `parseExportDeclaration` then parsed a statement,
			 *   which read the word as an expression, and `parseExport` crashed with
			 *   a TypeError reading that statement's `id`
			 *   (sveltejs/acorn-typescript#132).
			 * - `export declare` with a declaration on the next line, which
			 *   acorn-typescript read as an ambient declaration: TypeScript reads a
			 *   word as a modifier only before a token on the same line (see
			 *   `isAbstractClass`), so `declare` is an expression there
			 *   (sveltejs/acorn-typescript#137).
			 *
			 * `#checkExportDeclarationStart` reports the second before
			 * acorn-typescript reads `declare`, and the words that the declaration
			 * after them used to lose.
			 *
			 * A global augmentation after `export` (see `shouldParseExportStatement`)
			 * is TypeScript's checker error TS2668 `'export' modifier cannot be
			 * applied to ambient modules and module augmentations since they are
			 * always visible.`: a strict parse throws it, and a collecting one records
			 * it and keeps the export, as Prettier's `typescript` parser does
			 * (sveltejs/acorn-typescript#146). An export of an ambient declaration
			 * whose `declare` follows `abstract` (`export abstract declare class A
			 * {}`) is a type export, as after `export declare`
			 * (sveltejs/acorn-typescript#143).
			 * @type {Parse.Parser['parseExportDeclaration']}
			 */
			parseExportDeclaration(node) {
				// UPSTREAM(sveltejs/acorn-typescript#155): remove once a release includes the fix
				const modified = this.#parseModifiedExport(
					/** @type {AST.ExportNamedDeclaration} */ (node),
				);
				if (modified) return /** @type {AST.Declaration} */ (modified);
				// `parseExport` has just read `export`.
				const export_start = this.lastTokStart;
				this.#checkExportDeclarationStart(export_start);
				// acorn-typescript reads the declaration after `export declare` outside an
				// ambient context by calling this method again in one, from the same
				// token.
				const ambient_declare =
					this.type === tstt.declare &&
					!this.containsEsc &&
					this.#exportedDeclarationStart !== this.start &&
					this.#inAmbientModuleBlock()
						? this.start
						: -1;
				const outer_exported_start = this.#exportedDeclarationStart;
				this.#exportedDeclarationStart = this.start;
				let declaration;
				try {
					declaration = super.parseExportDeclaration(node);
				} finally {
					this.#exportedDeclarationStart = outer_exported_start;
				}
				if (
					declaration?.type !== 'VariableDeclaration' &&
					!(/** @type {{ id?: unknown } | null} */ (declaration)?.id)
				) {
					this.raise(export_start, TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED);
				}
				if (/** @type {{ declare?: boolean }} */ (declaration).declare) {
					/** @type {AST.ExportNamedDeclaration} */ (node).exportKind = 'type';
					if (ambient_declare !== -1) {
						// See `tsTryParseDeclare`.
						this.#raiseCheckerError(ambient_declare, TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT);
					}
				}
				const module = /** @type {AST.Node} */ (declaration);
				if (module.type === 'TSModuleDeclaration' && module.kind === 'global') {
					this.raise(export_start, TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION);
				}
				return declaration;
			}

			// UPSTREAM(sveltejs/acorn-typescript#132): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#137): remove once a release includes the fix
			/**
			 * Report `export declare` before a line break (see
			 * `parseExportDeclaration`) before acorn-typescript reads `declare` as a
			 * modifier.
			 *
			 * acorn-typescript's `tsParseDeclaration` reads `abstract`, `module`,
			 * `namespace` or `type` after `export` (or `export declare`) before it
			 * checks what follows on the same line. When that isn't a class or a name
			 * (or a string after `module`), it declines, and `parseExportDeclaration`
			 * parses the rest as a statement without the word: `export abstract
			 * function f() {}`, `export type const x = 1;` and `export namespace
			 * class A {}` gave the plain exported declaration. Report the word
			 * before it's lost, as TypeScript's parser does:
			 *
			 * - `abstract` before a declaration is a modifier of that declaration,
			 *   which `tsParseDeclaration` reads, reporting TS1242 from TypeScript's
			 *   checker unless it's a class.
			 * - `type` after `declare`, or before `default` or `@`, starts a type
			 *   alias, whose name is missing (TS1003, or TS1359 for a reserved word),
			 *   or on the next line (TS1142). Before `=` or `as`, TypeScript expects
			 *   the braces of `export type { … }` (TS1005), where acorn-typescript
			 *   read a type alias named `as` (sveltejs/acorn-typescript#145).
			 * - `namespace` before a string starts a namespace without a name
			 *   (TS1003).
			 * - Otherwise the word starts no declaration (TS1128).
			 *
			 * Where TypeScript reads the word as the keyword, the word written with
			 * an escape is TS1260 first (sveltejs/acorn-typescript#147); before a
			 * name, `tsParseTypeAliasDeclaration` and
			 * `tsParseModuleOrNamespaceDeclaration` report it. A word before any
			 * other line break starts no declaration either, which
			 * `parseExportDeclaration` reports.
			 * @param {number} export_start
			 */
			#checkExportDeclarationStart(export_start) {
				const is_identifier = Parser.acornTypeScript.tokenIsIdentifier;
				let ahead = 0;
				let word = this.getCurLookaheadState();
				const declared = word.type === tstt.declare && !word.containsEsc;
				if (declared) {
					if (this.#lineBreakAfter(word.end)) {
						this.raise(export_start, TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED);
					}
					word = this.lookahead(++ahead);
				}
				const value = word.value;
				if (
					!is_identifier(word.type) ||
					(value !== 'abstract' && value !== 'type' && value !== 'namespace' && value !== 'module')
				) {
					return;
				}
				const next = this.lookahead(++ahead);
				const line_break = regex_line_break.test(this.input.slice(word.end, next.start));
				if (value === 'type') {
					// TypeScript's parser reads `export type` before `=`, `as`, `{` or `*`
					// as the start of `export type { … }` or `export type * …` (before `{`
					// or `*` only an escaped `type` gets here), and a type alias after
					// `declare type` or before `default` or `@`, on the same line or not.
					const braces =
						!declared &&
						(next.type === tt.eq ||
							next.type === tt.braceL ||
							next.type === tt.star ||
							(next.type === tt.name && next.value === 'as'));
					const alias = declared || next.type === tt._default || next.type === tstt.at;
					if ((braces || alias) && word.containsEsc)
						this.raise(word.start, TS_ERRORS.KEYWORD_ESCAPE);
					if (braces) this.raise(next.start, TS_ERRORS.TOKEN_EXPECTED('{'));
					if (alias && line_break) this.raise(next.start, TS_ERRORS.LINE_BREAK_NOT_PERMITTED);
					if (alias && !is_identifier(next.type)) this.#raiseIdentifierExpected(next);
				}
				if (line_break) return;
				if (value === 'abstract') {
					const declaration = this.#declarationAfterModifier(ahead);
					if (
						declaration === null ||
						declaration.includes('abstract') ||
						(declared && declaration[0] === 'declare')
					) {
						// No declaration, or a repeated modifier, which acorn-typescript's
						// `tsParseAbstractDeclaration` rejects at `abstract` after a name
						// (`export abstract abstract class A {}`).
						if (is_identifier(next.type)) return;
						this.raise(export_start, TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED);
					}
					// `tsParseDeclaration` reads the declaration, and reports `abstract`
					// before one that isn't a class.
					if (word.containsEsc) this.raise(word.start, TS_ERRORS.KEYWORD_ESCAPE);
					return;
				}
				// What `tsParseDeclaration` reads after the word, which keeps the word.
				if (is_identifier(next.type) || (value === 'module' && next.type === tt.string)) return;
				if (value === 'namespace' && next.type === tt.string) {
					if (word.containsEsc) this.raise(word.start, TS_ERRORS.KEYWORD_ESCAPE);
					this.#raiseIdentifierExpected(next);
				}
				this.raise(export_start, TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED);
			}

			/**
			 * Report TypeScript's error for a missing name at `token`: TS1359 for a
			 * reserved word, TS1003 for anything else.
			 * @param {Parse.LookaheadState} token
			 */
			#raiseIdentifierExpected(token) {
				this.raise(
					token.start,
					token.type.keyword
						? TS_ERRORS.RESERVED_WORD_AS_IDENTIFIER(String(token.value))
						: TS_ERRORS.IDENTIFIER_EXPECTED,
				);
			}

			// UPSTREAM(sveltejs/acorn-typescript#125): remove once a release includes the fix
			/**
			 * Decorators written before `export` decorate the class it exports, so
			 * only a class declaration can follow: `@dec export class A {}`,
			 * `@dec export default abstract class {}`. acorn-typescript checks what
			 * follows other leading decorators, but accepted any export after them,
			 * and the next class parsed took them: the class expression in
			 * `@dec export default (class {})` or `@dec export const A = class {}`.
			 * With no class, as in `@dec export function f() {}`, they were dropped.
			 * Report them at the exported declaration with acorn-typescript's error
			 * for leading decorators before something else (TypeScript's TS1206).
			 */
			#checkDecoratorsBeforeExport() {
				if (this.type !== tt._export) return;
				let ahead = 1;
				let next = this.lookahead(ahead);
				const is_default = next.type === tt._default;
				if (is_default) next = this.lookahead(++ahead);
				const declaration_start = next.start;
				// Decorators after `export` as well are checked when they are read. An
				// at-sign construct (`@if (a) { … }`, `@{ … }`) is no decorator.
				if (
					next.type === tstt.at &&
					!this.#isCodeBlockStart(declaration_start) &&
					!this.#isJSXControlFlowDirectiveAt(declaration_start)
				) {
					return;
				}
				// `declare` and `abstract` are modifiers only before a token on the same
				// line (see `isAbstractClass`): `@dec export default abstract` with
				// `class A {}` on the next line exports the value of `abstract`.
				/** @param {typeof next} modifier */
				const modifies = (modifier) => !modifier.containsEsc && !this.#lineBreakAfter(modifier.end);
				const declared = !is_default && next.type === tstt.declare && modifies(next);
				if (declared) next = this.lookahead(++ahead);
				if (next.type === tstt.abstract && modifies(next)) {
					next = this.lookahead(++ahead);
					// `abstract declare class A {}` (see `tsParseDeclaration`).
					if (!declared && !is_default && next.type === tstt.declare && modifies(next)) {
						next = this.lookahead(++ahead);
					}
				}
				if (next.type !== tt._class) {
					this.raise(declaration_start, TS_ERRORS.UNEXPECTED_LEADING_DECORATOR);
				}
			}

			/**
			 * When the decorators before a statement are being read and a declaration
			 * follows them, report their error at the first decorator, as TypeScript
			 * does: a strict parse throws it there (#1162). When collecting, record it
			 * and take them off the decorator stack (see `parseDecorators`). An
			 * at-sign construct after `export` (`@dec export @if (a) { … }`) is no
			 * declaration. With decorators before `export` too, as in
			 * `@a export @b function f() {}`, the first of those is the first
			 * decorator (#1214).
			 * @param {number} position Where acorn-typescript raises the error
			 * @returns {boolean} Whether the error was recorded, and parsing goes on
			 */
			#dropLeadingDecorators(position) {
				let start = this.#leadingDecoratorsStart;
				if (
					start === -1 ||
					!this.#atDeclarationKeyword() ||
					this.#isCodeBlockStart(position) ||
					this.#isJSXControlFlowDirectiveAt(position)
				) {
					return false;
				}
				const first = this.decoratorStack[this.decoratorStack.length - 1]?.[0]?.start;
				if (first != null && first < start) start = first;
				if (this.#throwsCheckerErrors()) {
					this.#throwError(start, TS_ERRORS.UNEXPECTED_LEADING_DECORATOR);
				}
				this.#recordCheckerLevelError(
					start,
					start + 1,
					TS_ERRORS.UNEXPECTED_LEADING_DECORATOR,
					true,
				);
				this.#droppedDecoratorsError = { position, error: TS_ERRORS.UNEXPECTED_LEADING_DECORATOR };
				const index = this.decoratorStack.length - 1;
				this.parseEffects?.willSet(this.decoratorStack, String(index));
				this.decoratorStack[index] = [];
				return true;
			}

			/**
			 * Whether the current token starts a declaration in TypeScript's parser
			 * after decorators (`parseDeclarationWorker`, and the modifiers
			 * `parseModifiers` reads before one). Some of these words start an
			 * expression here (`type;`), which `#parseDecoratedStatement` checks.
			 */
			#atDeclarationKeyword() {
				switch (this.type) {
					case tt._var:
					case tt._const:
					case tt._function:
					case tt._class:
					case tt._import:
					case tt._export:
						return true;
				}
				return (
					Parser.acornTypeScript.tokenIsIdentifier(this.type) &&
					!this.containsEsc &&
					DECLARATION_KEYWORDS.has(/** @type {string} */ (this.value))
				);
			}

			/**
			 * Parse a statement, or the declaration after `export default`, that
			 * starts with decorators, when collecting, and throw the error
			 * `#dropLeadingDecorators` recorded for them, where acorn-typescript
			 * raises it, unless it is a declaration.
			 * @template {{ type: string }} T
			 * @param {() => T} parse
			 * @returns {T}
			 */
			#parseDecoratedStatement(parse) {
				const outer = this.#droppedDecoratorsError;
				this.#droppedDecoratorsError = null;
				try {
					const node = parse();
					// Set by `#dropLeadingDecorators` while `parse` runs.
					const dropped = /** @type {{ position: number, error: Diagnostic } | null} */ (
						this.#droppedDecoratorsError
					);
					if (dropped && !DECORATED_DECLARATION_TYPES.has(node.type)) {
						this.#throwError(dropped.position, dropped.error);
					}
					return node;
				} finally {
					this.#droppedDecoratorsError = outer;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#126): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#133): remove once a release includes the fix
			/**
			 * Only a parameter can have decorators. acorn-typescript read them on the
			 * elements of an array pattern too (`const [@dec x] = y;`), since acorn
			 * parses those with this method, and they were dropped from the output.
			 * TypeScript rejects them (TS1181), so a decorator there is
			 * `Unexpected token`, as in an object pattern, before a rest element too
			 * (sveltejs/acorn-typescript#133).
			 *
			 * A rest parameter can have decorators, as in TypeScript:
			 * `m(@dec ...rest: T[]) {}`. TypeScript's parser reads them like the
			 * decorators of any other parameter, which this parser takes too, and
			 * its checker decides whether they are allowed (TS1206 unless
			 * `experimentalDecorators` allows parameter decorators). acorn's
			 * `parseBindingList` checks for `...` before it calls this method, where
			 * acorn-typescript reads the decorators, so a `...` after them reached
			 * `parseMaybeDefault`, which rejects it. Read the decorators here, and
			 * before `...` hang them off the `RestElement`, as typescript-estree
			 * does. Like other parameters, the element's range leaves them out. The
			 * list takes the rest element for an ordinary one, so report a comma
			 * after it here as acorn does (TS1013, TS1014), recording it when
			 * collecting as `parseBindingList` does. Modifiers before a rest parameter
			 * are `#parseRestParameterProperty`'s.
			 * @type {Parse.Parser['parseAssignableListItem']}
			 */
			parseAssignableListItem(allowModifiers) {
				if (this.type !== tstt.at) return this.#parseAssignableListItem(allowModifiers);
				if (this.#bindingListClose === tt.bracketR) this.unexpected();
				/** @type {AST.Decorator[]} */
				const decorators = [];
				while (this.type === tstt.at) decorators.push(this.parseDecorator());
				if (this.type !== tt.ellipsis) {
					const item = this.#parseAssignableListItem(allowModifiers);
					// As in acorn-typescript, a parameter property's decorators hang off
					// its parameter.
					const node = /** @type {AST.Node} */ (item);
					const decorated = /** @type {AST.Node & { decorators?: AST.Decorator[] }} */ (
						node.type === 'TSParameterProperty' ? node.parameter : node
					);
					decorated.decorators = decorators;
					return item;
				}
				const rest = /** @type {AST.RestElement & { decorators?: AST.Decorator[] }} */ (
					this.parseRestBinding()
				);
				this.parseBindingListItem(rest);
				rest.decorators = decorators;
				this.#reportCommaAfterRestParameter();
				return rest;
			}

			/**
			 * acorn-typescript's `parseAssignableListItem`, after any decorators, or
			 * the rest element after parameter property modifiers
			 * (`#parseRestParameterProperty`). Records where the item starts for
			 * `raise`.
			 *
			 * acorn-typescript raises TS1187 for a parameter property whose parameter
			 * is a binding pattern, but not for one with a default
			 * (`constructor(public [a] = [1])`), whose output then keeps the pattern
			 * after the modifier. TypeScript's checker reports both. Raise it for the
			 * pattern before the default too, at the same place.
			 *
			 * A parameter property outside a constructor implementation is TS2369 at
			 * its first modifier, which TypeScript reports before a modifier's own
			 * error (`public public x`, TS1028) and before any error in the method's
			 * body. Where it's TS2369 whatever follows, on a function's or a method's
			 * parameter, raise it before the modifiers are read: a strict parse
			 * throws it, and a collecting one records it first, after the duplicate
			 * names before it in the list (#1214). A strict parse
			 * of a generic async arrow function's parameters, which
			 * `parseFunctionBody` reports once the arrow function is read (see
			 * `#arrowParameterErrors`), reads the parameter as a
			 * collecting one does, and drops what it records: acorn-typescript takes
			 * an error there for a sign that the code isn't an arrow function.
			 * @param {boolean | undefined} allowModifiers
			 * @returns {AST.Pattern}
			 */
			#parseAssignableListItem(allowModifiers) {
				const start = this.start;
				this.#assignableListItemStart = start;
				const property = allowModifiers === undefined ? null : this.#parameterPropertyStart();
				const list = this.#parameterList;
				// A rest parameter property on a function's or method's own parameters:
				// its errors are held until the list is read, for the duplicate names
				// before it (see `#reportParameterList`) (#1264).
				if (property === 'rest' && list) this.#hold.held = list.held;
				const modified = property === 'rest' ? null : property;
				const read = () => {
					const item = /** @type {AST.Node} */ (
						(allowModifiers !== undefined && this.#parseRestParameterProperty(allowModifiers)) ||
							super.parseAssignableListItem(allowModifiers)
					);
					if (
						item.type === 'TSParameterProperty' &&
						item.parameter.type === 'AssignmentPattern' &&
						item.parameter.left.type !== 'Identifier'
					) {
						// UPSTREAM(sveltejs/acorn-typescript#138): remove once a release includes the fix
						this.raise(/** @type {number} */ (item.start), TS_ERRORS.PATTERN_PARAMETER_PROPERTY);
					}
					return /** @type {AST.Pattern} */ (item);
				};
				if (modified && !this.#collect && this.#readingGenericArrowParameters) {
					return this.#asCollecting(read);
				}
				// A binding pattern's parameter is held as well, so that TS2369 on a
				// method's comes before the errors in its body too. Its TS1187, raised as
				// the parameter is read, still comes first there, at the same place.
				if (!modified || !(allowModifiers === false || list?.outside)) {
					return read();
				}
				if (!list) {
					// At one position, TypeScript reports TS1187 for a binding pattern
					// first, by code (#1264).
					if (modified === 'pattern') {
						this.#raiseCheckerError(start, TS_ERRORS.PATTERN_PARAMETER_PROPERTY);
					}
					this.#raiseCheckerError(start, TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
					return read();
				}
				// A function's or method's own parameter: its errors, and the checker
				// errors in the rest of the list, are held until the list is read, for
				// the duplicate names before it (see `#reportParameterList`), and
				// TS2369 at its start comes first then (see `parseBindingList`).
				this.#setHeld(list.held);
				const item = read();
				const held_length = list.held.length;
				this.#raiseCheckerError(start, TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
				// On a method's parameter, a strict parse threw it after the body (see
				// `parseMethod`).
				if (allowModifiers) {
					for (const error of list.held.slice(held_length)) {
						deferred_errors.add(error);
						list.deferred.push(error);
					}
				}
				return item;
			}

			/**
			 * Whether the parameter here starts with parameter property modifiers,
			 * as `tsParseModifiers` reads them, and what follows them: a binding
			 * pattern (`'pattern'`), a name (`'name'`), or a rest element
			 * (`'rest'`), whose modifiers are TS1317 first (see
			 * `#parseRestParameterProperty`). `null` without them.
			 * @returns {'pattern' | 'name' | 'rest' | null}
			 */
			#parameterPropertyStart() {
				if (
					this.containsEsc ||
					!PARAMETER_MODIFIERS.includes(/** @type {string} */ (this.value)) ||
					!Parser.acornTypeScript.tokenIsIdentifier(this.type)
				) {
					return null;
				}
				return this.#asCollecting(() => {
					const errors = this.#errors;
					const errors_length = errors?.length ?? 0;
					try {
						return this.tsLookAhead(() => {
							/** @type {{ accessibility?: string, readonly?: boolean, override?: boolean }} */
							const modified = {};
							this.tsParseModifiers({ modified, allowedModifiers: PARAMETER_MODIFIERS });
							if (!(modified.accessibility || modified.readonly || modified.override)) return null;
							if (this.type === tt.ellipsis) return 'rest';
							return this.type === tt.bracketL || this.type === tt.braceL ? 'pattern' : 'name';
						});
					} catch {
						return null;
					} finally {
						if (errors) errors.length = errors_length;
					}
				});
			}

			/**
			 * TypeScript's parser reads parameter property modifiers before a rest
			 * parameter too (`constructor(public ...rest: T[]) {}`), and its checker
			 * reports TS1317. acorn-typescript reads the modifiers and then a name or
			 * a pattern, and fails at the `...`. Read the rest element after the
			 * modifiers, report TS1317 at them, which a strict parse throws (#963),
			 * and when collecting keep the rest element as the parameter, without
			 * them: typescript-estree rejects a rest parameter property, so there is
			 * no node to mirror. Returns `null`, having read nothing, when no rest
			 * element follows the modifiers. On a function's parameter
			 * (`allowModifiers` is `false`), the modifiers are TS2369 too.
			 * UPSTREAM(sveltejs/acorn-typescript#89)
			 * @param {boolean} allowModifiers
			 * @returns {AST.RestElement | null}
			 */
			#parseRestParameterProperty(allowModifiers) {
				if (!PARAMETER_MODIFIERS.includes(/** @type {string} */ (this.value))) return null;
				const start = this.start;
				const modifiers_end = this.tsTryParse(() => {
					this.tsParseModifiers({ modified: {}, allowedModifiers: PARAMETER_MODIFIERS });
					return this.type === tt.ellipsis && this.lastTokEnd;
				});
				if (modifiers_end === undefined) return null;
				this.#recordCheckerLevelError(start, modifiers_end, TS_ERRORS.REST_PARAMETER_PROPERTY);
				if (!allowModifiers) {
					this.#recordCheckerLevelError(
						start,
						start + 1,
						TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
					);
				}
				const rest = this.parseRestBinding();
				this.parseBindingListItem(rest);
				this.#reportCommaAfterRestParameter();
				// On a method's parameter, `parseMethod` reports TS2369 too.
				if (allowModifiers) this.#restParameterProperties.set(rest, start);
				return rest;
			}

			/**
			 * A rest element that `parseAssignableListItem` reads is an ordinary
			 * element to the list, so report a comma after it here as acorn does
			 * (TS1013, TS1014, see `#restElementCommaError`), recording it when
			 * collecting as `parseBindingList` does. A trailing comma is allowed in an
			 * ambient context.
			 */
			#reportCommaAfterRestParameter() {
				if (this.type !== tt.comma || this.#isAmbientRestParameterTrailingComma()) return;
				const { position, error } = this.#restElementCommaError(this.start);
				this.#raiseCheckerError(position, error);
			}

			/**
			 * Note `rest`, a rest element just read, when a comma follows it, for the
			 * error that comma is (see `#restElementCommaError`): a parameter, an
			 * element of a binding pattern, or a spread in an array or object literal
			 * that can become an assignment pattern.
			 * @param {AST.Node} rest A `RestElement` or `SpreadElement`
			 * @param {'parameter' | 'binding' | 'assignment'} kind
			 */
			#noteRestElement(rest, kind) {
				if (this.type !== tt.comma) return;
				const { argument } = /** @type {AST.RestElement} */ (rest);
				this.#restElementsBeforeComma.set(this.start, {
					start: /** @type {number} */ (rest.start),
					target: /** @type {number} */ (/** @type {AST.Node} */ (argument).start),
					kind,
				});
			}

			/**
			 * TypeScript's error for the comma at `position` after a rest element,
			 * which acorn reports as `Comma is not permitted after the rest element`:
			 * TS1013 for a comma before the list's end. For an item after the rest
			 * element, TypeScript's checker reports TS1014 at a rest parameter, or
			 * TS2462 at the target of a binding pattern's rest element or at an
			 * assignment pattern's rest element (#956).
			 * @param {number} position
			 * @returns {{ position: number, error: Diagnostic }}
			 */
			#restElementCommaError(position) {
				const rest = this.#restElementsBeforeComma.get(position);
				regex_space_and_comments.lastIndex = position + 1;
				regex_space_and_comments.exec(this.input);
				const next = this.input.charCodeAt(regex_space_and_comments.lastIndex);
				if (
					!rest ||
					next === CharCode.closeParen ||
					next === CharCode.closeBracket ||
					next === CharCode.closeBrace
				) {
					return { position, error: TS_ERRORS.REST_ELEMENT_TRAILING_COMMA };
				}
				if (rest.kind === 'parameter') {
					return { position: rest.start, error: TS_ERRORS.REST_PARAMETER_NOT_LAST };
				}
				const binding = rest.kind === 'binding' || this.#readingArrowParameters();
				return {
					position: binding ? rest.target : rest.start,
					error: TS_ERRORS.REST_ELEMENT_NOT_LAST,
				};
			}

			/**
			 * Whether acorn is making the list it just read an arrow function's
			 * parameters, which it does once it has read the `=>`. Its array and
			 * object literals become binding patterns there, and assignment patterns
			 * elsewhere (acorn-typescript passes `isBinding` for both).
			 */
			#readingArrowParameters() {
				return (
					this.lastTokEnd - this.lastTokStart === 2 &&
					this.input.startsWith('=>', this.lastTokStart)
				);
			}

			/**
			 * TS2462 at each rest element of `pattern`, an array or object literal
			 * just made a destructuring pattern, that isn't last, when collecting:
			 * at its target in a binding pattern (an arrow function's parameters), or
			 * at the `...`. acorn reports only the first one, at the comma after it
			 * (see `#restElementCommaError`).
			 * @param {AST.ArrayPattern | AST.ObjectPattern} pattern
			 */
			#reportRestElementsNotLast(pattern) {
				const binding = this.#readingArrowParameters();
				const items = pattern.type === 'ArrayPattern' ? pattern.elements : pattern.properties;
				for (let i = 0; i < items.length - 1; i++) {
					const item = /** @type {AST.Node | null} */ (items[i]);
					if (item?.type !== 'RestElement') continue;
					const position = /** @type {number} */ (
						binding ? /** @type {AST.Node} */ (item.argument).start : item.start
					);
					this.#recordCheckerLevelError(position, position + 1, TS_ERRORS.REST_ELEMENT_NOT_LAST);
				}
			}

			/**
			 * acorn-typescript takes a `?` after any element of a binding list and
			 * raises TS2463's message for anything but a name. TypeScript's parser
			 * takes it only after a parameter:
			 *
			 * - A parameter that is a binding pattern can be optional (`{ a }?: T`).
			 *   acorn-typescript raises TS2463 for it while it reads the parameter,
			 *   before it knows whether a body follows, so an overload signature got
			 *   the error too. Accept the `?` as sveltejs/acorn-typescript#110 does,
			 *   with the same AST; `parseFunctionBody` reports it for a function with a
			 *   body.
			 * - An optional rest parameter (`...a?: T[]`) is TypeScript's TS1047, from
			 *   its checker. Report that where acorn-typescript raised TS2463's message
			 *   (not in a type or an ambient context), at the `?`, and keep the node
			 *   #110 gives it (`optional: true`).
			 * - An element of an array pattern (`[a?]`, `[{ a }?]`, `[...a?]`) takes no
			 *   `?`: TypeScript's parser expects a `,` there, and this throws acorn's
			 *   `Unexpected token` at the `?` in every mode
			 *   (sveltejs/acorn-typescript#130, where #110 accepts it with no error).
			 *
			 * A rest parameter can have a default in TypeScript's parser too
			 * (`function f(...a = []) {}`), and its checker reports TS1048 at the
			 * parameter's name. acorn expects the list to close after a rest element,
			 * and failed at the `=`. Raise TS1048 there, which `raise` records when
			 * collecting, and read the default (see `#readRestParameterDefault`). A
			 * strict parse throws it. `parseFunctionBody` raises it for an arrow
			 * function, after its `=>`. An array pattern's rest element can have one
			 * too, TS1186 (see `#readRestElementDefault`).
			 * @type {Parse.Parser['parseBindingListItem']}
			 */
			parseBindingListItem(param) {
				const item = this.#parseBindingListItem(param);
				// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
				if (item.type === 'RestElement' && this.type === tt.eq) {
					if (this.#bindingListClose === tt.parenR) {
						if (!this.#readingGenericArrowParameters) {
							this.raise(
								/** @type {number} */ (item.argument.start),
								TS_ERRORS.REST_PARAMETER_INITIALIZER,
							);
						}
						this.#readRestParameterDefault(item);
					} else if (this.#bindingListClose === tt.bracketR) {
						this.#readRestElementDefault(item);
					}
				}
				if (item.type === 'RestElement') {
					this.#noteRestElement(
						item,
						this.#bindingListClose === tt.parenR ? 'parameter' : 'binding',
					);
				}
				return item;
			}

			/**
			 * `parseBindingListItem`, before any default of a rest parameter.
			 * @type {Parse.Parser['parseBindingListItem']}
			 */
			#parseBindingListItem(param) {
				if (this.type === tt.question) {
					if (this.#bindingListClose === tt.bracketR) {
						// UPSTREAM(sveltejs/acorn-typescript#130): remove once a release includes the fix
						this.unexpected();
					}
					if (this.#bindingListClose === tt.parenR) {
						const optional = /** @type {AST.Pattern & { optional?: boolean }} */ (param);
						if (param.type === 'ObjectPattern' || param.type === 'ArrayPattern') {
							// UPSTREAM(sveltejs/acorn-typescript#110): remove once a release includes the fix
							this.next();
							optional.optional = true;
						} else if (param.type === 'RestElement' && !this.isAmbientContext && !this.inType) {
							const question = this.start;
							this.next();
							optional.optional = true;
							// acorn-typescript reads a generic async arrow function's
							// parameters in a `tsTryParseAndCatch`, before its `=>`, and takes
							// an error there to mean that it isn't one. `parseFunctionBody`
							// raises it after the `=>`, as for other arrow functions (see
							// `#parseGenericArrowFunction`).
							// UPSTREAM(sveltejs/acorn-typescript#141): remove once a release includes the fix
							if (!this.#readingGenericArrowParameters) {
								this.raise(question, TS_ERRORS.OPTIONAL_REST_PARAMETER);
							}
						}
					}
				}
				return super.parseBindingListItem(param);
			}

			// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
			/**
			 * Reads the default after a rest parameter, from its `=`: TypeScript's
			 * parser reads one, and its checker reports TS1048. The rest element's
			 * argument becomes an `AssignmentPattern`, as for a rest element's
			 * default (`#readRestElementDefault`), so the tree keeps the default. Its
			 * `?` and type annotation move to the pattern's target, where a
			 * parameter with a default has them (`a?: T = 1`), for them to print
			 * before the default. The errors are reported where the rest element is
			 * known to be a parameter's (see `parseFunctionBody` and
			 * `tsParseBindingListForSignature`).
			 * @param {AST.Node} rest The rest parameter, a `RestElement`, or the
			 * `SpreadElement` that becomes one
			 */
			#readRestParameterDefault(rest) {
				const node =
					/** @type {AST.Node & { argument: AST.Node & AST.NodeWithLocation, optional?: boolean, typeAnnotation?: AST.TSTypeAnnotation }} */ (
						rest
					);
				const argument =
					/** @type {AST.Node & AST.NodeWithLocation & { optional?: boolean, typeAnnotation?: AST.TSTypeAnnotation }} */ (
						node.argument
					);
				if (node.optional) {
					this.#restParameterQuestions.set(
						rest,
						skip_space_and_comments_from(this.input, argument.end),
					);
					argument.optional = true;
					delete node.optional;
				}
				if (node.typeAnnotation) {
					argument.typeAnnotation = node.typeAnnotation;
					delete node.typeAnnotation;
				}
				if (argument.optional || argument.typeAnnotation) {
					this.resetEndLocation(argument);
				}
				node.argument = /** @type {AST.Node & AST.NodeWithLocation} */ (
					this.parseMaybeDefault(argument.start, argument.loc?.start, /** @type {any} */ (argument))
				);
				this.resetEndLocation(rest);
			}

			/**
			 * Whether `node` is a rest parameter with a default
			 * (`#readRestParameterDefault`).
			 * @param {AST.Node} node
			 */
			#isRestParameterWithDefault(node) {
				return node.type === 'RestElement' && node.argument.type === 'AssignmentPattern';
			}

			// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
			/**
			 * Reads the default after the rest element of an array or object binding
			 * pattern, from its `=` (`const [...a = 1] = b`, `const { ...a = 1 } =
			 * b`). acorn expects the pattern to end after a rest element, and failed
			 * at the `=`. TypeScript's parser reads the default, and its checker
			 * reports TS1186 at the `=`: record it there when collecting, while a
			 * strict parse throws it. The rest element's argument becomes an
			 * `AssignmentPattern`, as acorn and typescript-estree make it for
			 * `[...a = 1] = b`, so the tree keeps the default (see
			 * `checkLValInnerPattern`).
			 * @param {AST.RestElement} rest
			 */
			#readRestElementDefault(rest) {
				this.#raiseCheckerError(this.start, TS_ERRORS.REST_ELEMENT_INITIALIZER);
				const argument = /** @type {AST.Pattern & AST.NodeWithLocation} */ (rest.argument);
				rest.argument = this.parseMaybeDefault(argument.start, argument.loc?.start, argument);
				this.resetEndLocation(rest);
			}

			// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
			/**
			 * A rest element with a default (`#readRestElementDefault`,
			 * `#toRestElementWithDefault`): acorn checks a rest element's argument as
			 * a target, which an `AssignmentPattern` isn't (`Binding rvalue`). Check
			 * it as a pattern's element instead, which checks its target.
			 * @type {Parse.Parser['checkLValInnerPattern']}
			 */
			checkLValInnerPattern(expr, bindingType, checkClashes) {
				if (expr.type === 'RestElement' && expr.argument.type === 'AssignmentPattern') {
					expr = expr.argument;
				}
				super.checkLValInnerPattern(expr, bindingType, checkClashes);
			}

			// UPSTREAM(sveltejs/acorn-typescript#121): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
			/**
			 * `assert` starts import assertions only on the line the import or
			 * export ends on, as in TypeScript and the import assertions grammar.
			 * After a line break it starts the next statement: `import "x"` with
			 * `assert(ok)` on the next line is an import and a call. `with` has no
			 * such rule (sveltejs/acorn-typescript#121).
			 *
			 * `assert` written with an escape is TypeScript's TS1260 `Keywords cannot
			 * contain escape characters.`: its parser reads it as the keyword, where
			 * acorn-typescript read the assertions without an error
			 * (sveltejs/acorn-typescript#147).
			 * @type {Parse.Parser['parseMaybeImportAttributes']}
			 */
			parseMaybeImportAttributes(node) {
				if (this.type === tstt.assert) {
					if (this.hasPrecedingLineBreak()) return;
					if (this.containsEsc) this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				super.parseMaybeImportAttributes(node);
			}

			// UPSTREAM(sveltejs/acorn-typescript#116): remove once a release includes the fix
			/**
			 * Reads the entries of import attributes, `with { … }`, comparing keys by
			 * their value, as ECMAScript and acorn do: `'type'` is the same key as
			 * `type`. acorn-typescript compared `key.name`, which a quoted key doesn't
			 * have, so a second quoted key was a duplicate and `type` never matched
			 * `'type'`. Otherwise this is acorn-typescript's method, as fixed in
			 * sveltejs/acorn-typescript#116 (and #110), error message included.
			 * @type {Parse.Parser['parseWithEntries']}
			 */
			parseWithEntries() {
				/** @type {AST.ImportAttribute[]} */
				const attributes = [];
				/** @type {Set<unknown>} */
				const keys = new Set();
				do {
					if (this.type === tt.braceR) break;
					const node = this.startNode();
					// estree's `Node` types leave out `ImportAttribute`.
					const attribute = /** @type {AST.ImportAttribute} */ (/** @type {unknown} */ (node));
					attribute.key =
						this.type === tt.string ? this.parseLiteral(this.value) : this.parseIdent(true);
					this.next();
					const key = attribute.key.type === 'Literal' ? attribute.key.value : attribute.key.name;
					if (keys.has(key)) {
						this.raise(this.pos, TSRX_ERRORS.DUPLICATED_ATTRIBUTE_KEY);
					}
					keys.add(key);
					if (this.type !== tt.string) {
						this.raise(this.pos, TS_ERRORS.ONLY_STRING_ATTRIBUTE_VALUE);
					}
					attribute.value = this.parseLiteral(this.value);
					this.finishNode(
						node,
						/** @type {AST.Node['type']} */ (/** @type {string} */ ('ImportAttribute')),
					);
					attributes.push(attribute);
				} while (this.eat(tt.comma));
				return attributes;
			}

			/**
			 * Override parsePropertyValue to support TypeScript generic methods in object literals.
			 * By default, acorn-typescript doesn't handle `{ method<T>() {} }` syntax.
			 * This override checks for type parameters before parsing the method.
			 * @type {Parse.Parser['parsePropertyValue']}
			 */
			parsePropertyValue(
				prop,
				isPattern,
				isGenerator,
				isAsync,
				startPos,
				startLoc,
				refDestructuringErrors,
				containsEsc,
			) {
				// A method's type parameters on the line after its name (`m\n<T>() {}`).
				if (!isPattern) {
					this.#readTagStartAsTypeParameterStart();
				}
				// Check if this is a method with type parameters (e.g., `method<T>() {}`)
				// We need to parse type parameters before the parentheses
				if (
					!isPattern &&
					!isGenerator &&
					!isAsync &&
					this.type === tt.relational &&
					this.value === '<'
				) {
					// Try to parse type parameters, `const` ones too (`m<const T>() {}`), as
					// acorn-typescript does for the methods it parses.
					const typeParameters = this.tsTryParseTypeParameters(this.tsParseConstModifier);
					if (typeParameters && this.type === tt.parenL) {
						// This is a method with type parameters
						/** @type {AST.Property} */ (prop).method = true;
						/** @type {AST.Property} */ (prop).kind = 'init';
						/** @type {AST.Property} */ (prop).value = this.parseMethod(false, false);
						/** @type {AST.FunctionExpression} */ (
							/** @type {AST.Property} */ (prop).value
						).typeParameters = typeParameters;
						this.#startMethodAtTypeParameters(/** @type {AST.Property} */ (prop));
						return;
					}
				}

				super.parsePropertyValue(
					prop,
					isPattern,
					isGenerator,
					isAsync,
					startPos,
					startLoc,
					refDestructuringErrors,
					containsEsc,
				);
				// UPSTREAM(sveltejs/acorn-typescript#127): remove once a release includes the fix
				// A generic `async` or generator method, getter, or setter, which
				// acorn-typescript parses (its `parsePropertyValue` and
				// `parseGetterSetter`)
				this.#startMethodAtTypeParameters(/** @type {AST.Property} */ (prop));
			}

			/**
			 * Like typescript-estree, an object method's function starts at its type
			 * parameters, not at its `(`, so that they lie inside it: a comment in
			 * them (`m</* c *\/ T>() {}`) leads or trails a type parameter rather than
			 * the whole function or the key before it. A class method keeps its type
			 * parameters on the method definition instead.
			 * @param {AST.Property} prop
			 */
			#startMethodAtTypeParameters(prop) {
				const value = /** @type {AST.FunctionExpression} */ (prop.value);
				const typeParameters = /** @type {AST.Node | undefined} */ (value?.typeParameters);
				if (
					value?.type === 'FunctionExpression' &&
					typeParameters &&
					/** @type {AST.NodeWithLocation} */ (typeParameters).start <
						/** @type {AST.NodeWithLocation} */ (value).start
				) {
					this.resetStartLocationFromNode(value, typeParameters);
				}
			}

			/**
			 * Acorn expects `this.context` to always contain at least one tokContext.
			 * Some of our template/JSX escape hatches can pop contexts aggressively;
			 * if the stack becomes empty, Acorn will crash reading `curContext().override`.
			 * @type {Parse.Parser['nextToken']}
			 */
			nextToken() {
				while (this.context.length && this.context[this.context.length - 1] == null) {
					this.#popContext();
				}
				if (this.context.length === 0) {
					this.context.push(b_stat);
				}
				return super.nextToken();
			}

			/**
			 * Helper method to get the element name from a JSX identifier or member expression
			 * @type {Parse.Parser['getElementName']}
			 */
			getElementName(node) {
				if (!node) return null;
				if (node.type === 'Identifier' || node.type === 'JSXIdentifier') {
					return node.name;
				} else if (node.type === 'MemberExpression' || node.type === 'JSXMemberExpression') {
					// For components like <Foo.Bar>, return "Foo.Bar". TypeScript reads a
					// part after a `.` up to a `-` (see `#parseJSXMemberProperty`), so
					// the name ends there: `</X.A-b>` closes `<X.A>`.
					const name = this.#writtenElementName(node);
					const hyphen = name.indexOf('-', name.indexOf('.'));
					return hyphen === -1 ? name : name.slice(0, hyphen);
				} else if (this.#isDynamicJSXElementName(node)) {
					// Dynamic tags (`<{Tag}>`) name by expression source. The braces keep
					// them from colliding with static tag names ('style', 'head', ...) and
					// read as source syntax in error messages (`</{Tag}>`).
					const expression = node.expression;
					return `{${this.input.slice(expression.start, expression.end).trim()}}`;
				}
				return null;
			}

			/**
			 * A member name's parts as written, `Foo.Bar-baz`.
			 * @param {any} node
			 * @returns {string}
			 */
			#writtenElementName(node) {
				return node.type === 'MemberExpression' || node.type === 'JSXMemberExpression'
					? this.#writtenElementName(node.object) + '.' + this.#writtenElementName(node.property)
					: String(this.getElementName(node));
			}

			/**
			 * @param {AST.Node | '' | null | undefined} name
			 * @returns {name is ESTreeJSX.JSXExpressionContainer}
			 */
			#isDynamicJSXElementName(name) {
				return (
					!!name &&
					typeof name !== 'string' &&
					name.type === 'JSXExpressionContainer' &&
					name.isDynamic === true
				);
			}

			/**
			 * Acorn allows an expression after a name only for `of` and `yield`.
			 * Where `await` is a keyword (an async function, or the module top level),
			 * it is a unary operator like `yield`, so the token after it starts an
			 * expression: `await <div />` awaits an element instead of comparing.
			 *
			 * acorn-typescript takes a `/` right after a tag start for a closing tag's
			 * and drops the two contexts the tag start pushed. When an element attempt
			 * fails, `parseMaybeAssign` drops them itself and tries a generic arrow
			 * from the same `<`, which reads that `/` again: the second drop goes below
			 * the stack's start at the top of a statement (`x = </>;`), and the
			 * `RangeError` replaces the element attempt's syntax error. Without the
			 * tag start's `tc_oTag` on top, the `/` is no closing tag's and updates the
			 * context as acorn's does.
			 * @type {Parse.Parser['updateContext']}
			 */
			updateContext(prevType) {
				if (
					this.type === tt.slash &&
					prevType === tstt.jsxTagStart &&
					this.curContext() !== tstc.tc_oTag
				) {
					// UPSTREAM(sveltejs/acorn-typescript#134): remove once a release includes the fix
					// acorn's own `updateContext` for `/`, which is `beforeExpr`.
					this.exprAllowed = true;
					return;
				}
				super.updateContext(prevType);
				if (
					this.type === tt.name &&
					this.value === 'await' &&
					prevType !== tt.dot &&
					prevType !== tt.questionDot &&
					this.canAwait
				) {
					this.exprAllowed = true;
				}
			}

			/**
			 * Parse an import type, `import("./data.json", { with: { type: "json" } }).Data`.
			 * acorn-typescript expects the `)` right after the module specifier, so
			 * it rejects the import attributes TypeScript 5.3 allows as a second
			 * argument. They go on `options`, the name acorn's `ImportExpression` and
			 * typescript-estree use: the object expression, or `null` without one.
			 * TypeScript requires `{ with: … }` or `{ assert: … }` there (see
			 * `#parseImportTypeOptions`), and unlike `import()` it takes no trailing
			 * comma after either argument (microsoft/TypeScript#61489), so neither
			 * does this.
			 * @type {Parse.Parser['tsParseImportType']}
			 */
			tsParseImportType() {
				// UPSTREAM(sveltejs/acorn-typescript#110): remove once a release includes the fix
				const node = /** @type {AST.TSImportType} */ (this.startNode());
				this.expect(tt._import);
				this.expect(tt.parenL);
				if (!this.match(tt.string)) {
					this.raise(this.start, TS_ERRORS.TYPE_IMPORT_ARGUMENT);
				}
				// For estree compatibility the specifier is a `Literal`, as in acorn-typescript.
				node.argument = /** @type {AST.TSImportType['argument']} */ (this.parseExprAtom());
				node.options = null;
				if (this.eat(tt.comma)) {
					if (!this.match(tt.braceL)) this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('{'));
					node.options = this.#parseImportTypeOptions();
				}
				this.expect(tt.parenR);
				if (this.eat(tt.dot)) {
					node.qualifier = this.tsParseEntityName();
				}
				if (this.tsMatchLeftRelational()) {
					node.typeArguments = this.tsParseTypeArguments();
				}
				return this.finishNode(node, /** @type {AST.TSImportType['type']} */ ('TSImportType'));
			}

			// UPSTREAM(sveltejs/acorn-typescript#153): remove once a release includes the fix
			/**
			 * Read an import type's options, `{ with: { type: "json" } }`, as
			 * TypeScript's `parseImportType` does: `{`, then `with` or `assert`
			 * without an escape, `:`, the import attributes in braces (each a name or
			 * a string, `:`, and a value), an optional comma and `}`. Reports
			 * TypeScript's errors at its positions: TS1005 (`'with' expected.`,
			 * `':' expected.`, `'{' expected.`, `',' expected.`, `'}' expected.`),
			 * TS1478 `Identifier or string literal expected.` for another attribute
			 * name, and TS1260 for an escaped `with` or `assert`. They were read as
			 * any object literal, so `import("m", { foo: {} })`,
			 * `import("m", { with: {}, foo: 1 })` and `import("m", { ...o })`
			 * compiled to code TypeScript rejects. The tree is the object expression
			 * the object literal gave, as typescript-estree has it.
			 * @returns {AST.ObjectExpression}
			 */
			#parseImportTypeOptions() {
				const options = /** @type {AST.ObjectExpression} */ (this.startNode());
				options.properties = [];
				this.next(); // `{`
				if (this.type !== tt._with && this.type !== tstt.assert) {
					this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('with'));
				}
				if (this.containsEsc) this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				options.properties.push(
					this.#parseImportTypeOption(() => {
						const attributes = /** @type {AST.ObjectExpression} */ (this.startNode());
						attributes.properties = [];
						this.#expectImportTypeToken(tt.braceL, TS_ERRORS.TOKEN_EXPECTED('{'));
						const is_name = Parser.acornTypeScript.tokenIsKeywordOrIdentifier;
						while (this.type !== tt.braceR && this.type !== tt.eof) {
							if (!is_name(this.type) && this.type !== tt.string) {
								this.raise(this.start, TS_ERRORS.IDENTIFIER_OR_STRING_EXPECTED);
							}
							attributes.properties.push(
								this.#parseImportTypeOption(() => this.parseMaybeAssign(false)),
							);
							if (this.eat(tt.comma)) continue;
							if (this.type !== tt.braceR && this.type !== tt.eof) {
								this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED(','));
							}
						}
						this.#expectImportTypeToken(tt.braceR, TS_ERRORS.TOKEN_EXPECTED('}'));
						return this.finishNode(attributes, 'ObjectExpression');
					}),
				);
				this.eat(tt.comma);
				this.#expectImportTypeToken(tt.braceR, TS_ERRORS.TOKEN_EXPECTED('}'));
				return this.finishNode(options, 'ObjectExpression');
			}

			/**
			 * Read a name or a string, `:` and what `parse_value` reads, as a
			 * property of an import type's options, as acorn reads a property of an
			 * object literal.
			 * @param {() => AST.Expression} parse_value
			 * @returns {AST.Property}
			 */
			#parseImportTypeOption(parse_value) {
				const property = /** @type {AST.Property} */ (this.startNode());
				property.method = false;
				property.shorthand = false;
				this.parsePropertyName(property);
				this.#expectImportTypeToken(tt.colon, TS_ERRORS.TOKEN_EXPECTED(':'));
				property.value = parse_value();
				property.kind = 'init';
				return this.finishNode(property, 'Property');
			}

			/**
			 * Read a token of an import type's options, or report TypeScript's
			 * error for it where it's missing.
			 * @param {acorn.TokenType} type
			 * @param {Diagnostic} error
			 */
			#expectImportTypeToken(type, error) {
				if (this.type !== type) this.raise(this.start, error);
				this.next();
			}

			/**
			 * The token after a type is read while still inside the type, where `<`
			 * is always a type operator. Once the outermost type has ended, a `<` that
			 * starts its own line is read again by the rules for code, so an element
			 * there starts a new statement after `const x = y as T` or `let x: T`, as
			 * it does after `const x = y`. Inside a type (`type F =\n  <T>() => T`,
			 * a call signature after a member) the `<` stays a type operator.
			 * @type {Parse.Parser['tsInType']}
			 */
			tsInType(cb) {
				if (this.inType) return super.tsInType(cb);
				const type = super.tsInType(cb);
				if (
					this.type === tt.relational &&
					this.value === '<' &&
					this.hasPrecedingLineBreak() &&
					can_start_tag_after_lt(this.input, this.start)
				) {
					this.pos = this.start;
					// As after the value that ends `const x = y`.
					this.exprAllowed = false;
					this.nextToken();
				}
				return type;
			}

			/**
			 * `<T,>(x: T) => x` and `<T extends U>(x: T) => x` should parse as
			 * generic arrow functions, not JSX elements. acorn-typescript's
			 * `readToken` can otherwise tokenize `<` as `jsxTagStart` when
			 * expression parsing allows JSX, bypassing our `getTokenFromCode`
			 * override. We intercept only where TypeScript's TSX rule reads a
			 * generic arrow (see `looks_like_generic_arrow`), so JSX like `<div>`
			 * and `<T>` keeps parsing normally.
			 *
			 * @type {Parse.Parser['readToken']}
			 */
			readToken(code) {
				const suppressTemplateRawTextToken = this.#suppressTemplateRawTextToken;
				this.#suppressTemplateRawTextToken = false;
				const afterOptionalMemberName = this.#afterOptionalMemberName;
				this.#afterOptionalMemberName = false;
				const context = this.curContext();
				if (
					(code !== CharCode.lessThan || !can_start_tag_after_lt(this.input, this.pos)) &&
					code !== CharCode.greaterThan &&
					code !== CharCode.openBrace &&
					code !== CharCode.closeBrace &&
					!suppressTemplateRawTextToken &&
					this.#shouldReadTemplateRawTextToken()
				) {
					return this.#readTemplateRawTextToken();
				}
				if (
					code === CharCode.greaterThan &&
					this.input.charCodeAt(this.pos - 1) === CharCode.equals
				) {
					const start = this.pos - 1;
					const loc = get_line_info(this, start);
					this.start = start;
					this.startLoc = loc;
					this.pos++;
					return this.finishToken(tt.arrow);
				}
				if (code === CharCode.lessThan && this.type !== tstt.jsxText) {
					// After a JSX text token a `<` can only open a tag; without this guard
					// text ending in an identifier character (`hello<div>`) would read as
					// the start of a type argument list (`hello<T>`).
					const next = this.input.charCodeAt(this.pos + 1);
					// `</` starts a closing tag, unless its `/` starts a comment
					// (`</* c */ T,>`).
					const after_slash = this.input.charCodeAt(this.pos + 2);
					const closing_tag =
						next === CharCode.slash &&
						after_slash !== CharCode.slash &&
						after_slash !== CharCode.asterisk;
					if (
						afterOptionalMemberName ||
						(!closing_tag &&
							// The rule applies only where an expression can start, as in
							// TypeScript: not between JSX children, nor where a template's
							// render node or child starts, where a `<` only opens a tag. In a
							// template's setup code, that includes a `<` after an operand,
							// which starts the render node on its line.
							((this.#jsxFile &&
								(this.exprAllowed || !this.#readingTemplateSetupStatement()) &&
								context !== tstc.tc_expr &&
								!this.#rereadingTagStart &&
								looks_like_generic_arrow(this.input, this.pos)) ||
								// Without JSX, a `<` where an expression starts begins type
								// parameters or a type assertion, unless it is `<=`, `<<`, or `<<=`.
								(!this.#jsxFile &&
									this.exprAllowed &&
									next !== CharCode.equals &&
									next !== CharCode.lessThan) ||
								(next !== CharCode.slash && this.#canStartTypeParameterOrArgumentList(this.pos))))
					) {
						++this.pos;
						return this.finishToken(tt.relational, '<');
					}
					// Elsewhere a file without JSX reads it as JavaScript does: `<`, `<=`,
					// `<<`, or `<<=`, never a tag.
					if (!this.#jsxFile && !this.inType) {
						return /** @type {Parse.Parser} */ (
							/** @type {unknown} */ (original)
						).getTokenFromCode.call(this, code);
					}
				}
				// A name in a tag can start with an escape (`<\u0061ria-label>`), which
				// acorn-typescript reads as a JavaScript name, without the `-` part.
				if (
					code === CharCode.backslash &&
					(context === tstc.tc_oTag || context === tstc.tc_cTag) &&
					!this.inType
				) {
					return this.jsx_readWord();
				}
				if (context === tstc.tc_expr || context === tstc.tc_oTag || context === tstc.tc_cTag) {
					return super.readToken(code);
				}
				if (code === CharCode.lessThan && !this.inType) {
					if (this.exprAllowed && can_start_tag_after_lt(this.input, this.pos)) {
						++this.pos;
						return this.finishToken(tstt.jsxTagStart);
					}
				}
				return super.readToken(code);
			}

			/**
			 * Get token from character code - handles TSRX-specific tokens
			 * @type {Parse.Parser['getTokenFromCode']}
			 */
			getTokenFromCode(code) {
				// acorn-typescript only recognizes `@` as the at-token when it is not
				// reading a type. A return-type annotation (`function f(): T @{ … }`)
				// finishes while still `inType`, so its trailing `@` reaches the base
				// tokenizer, which throws "Unexpected character '@'". Emit the at-token
				// here so the `@{ … }` code block that follows the type can be parsed.
				if (code === CharCode.at && this.inType) {
					++this.pos;
					return this.finishToken(tstt.at);
				}

				if (
					code === CharCode.greaterThan &&
					this.input.charCodeAt(this.pos - 1) === CharCode.equals
				) {
					const start = this.pos - 1;
					const loc = get_line_info(this, start);
					this.start = start;
					this.startLoc = loc;
					this.pos++;
					return this.finishToken(tt.arrow);
				}

				// Callback props that return native templates without a semicolon can
				// leave the attribute expression context above the still-open tag. Drop
				// it before tokenizing `/>`, otherwise Acorn treats `/` as a regexp.
				// Where an expression may start outside a tag (`const re = />/g`,
				// `f(/>/)`, `{/>/.test(s)}`), the `/` starts that regexp instead. Right
				// after a tag start, it is the `/` of a closing tag (`</>`).
				if (
					code === CharCode.slash &&
					this.input.charCodeAt(this.pos + 1) === CharCode.greaterThan &&
					this.type !== tstt.jsxTagStart &&
					(!this.exprAllowed || this.curContext() === tstc.tc_oTag)
				) {
					while (
						this.context.length > 0 &&
						this.curContext() !== tstc.tc_oTag &&
						this.curContext() !== tstc.tc_expr
					) {
						this.#popContext();
					}
					if (this.curContext() !== tstc.tc_oTag) {
						this.context.push(tstc.tc_oTag);
					}
					this.exprAllowed = false;
				}

				// A `/` or `#` in template TEXT position joins the text run as a
				// literal character (`<div>5/2</div>`, `<div>#tag</div>`). This must
				// not fire in the JS positions that can sit under a template element
				// on the path: inside a `{ … }` expression container (an attribute or
				// child expression — `<rect x={a / 2}/>`, `{this.#x}`) or a spread
				// attribute's argument, read as one (`{...(a / 2)}`), inside a
				// control-flow directive header (`@if (a / 2 > 1)`), or in an opening
				// tag (`<div / >`), where `/` is division or a self-closing tag's and
				// `#` is a private-field access.
				// The element being opened goes on `#path` only for the token after
				// its `>`, which is its first child.
				const template_parent = this.#path.at(-1);
				if (
					(code === CharCode.numberSign || code === CharCode.slash) &&
					this.#functionBodyDepth === 0 &&
					this.#jsxExpressionContainerDepth === 0 &&
					this.#isNativeTemplateNode(template_parent) &&
					!this.#readingHeaderStartedAfter(template_parent) &&
					(!this.#openingNativeTemplateNode ||
						this.#openingNativeTemplateNode === template_parent) &&
					!(
						code === CharCode.slash &&
						(this.input.charCodeAt(this.pos - 1) === CharCode.lessThan ||
							this.input.charCodeAt(this.pos + 1) === CharCode.greaterThan)
					)
				) {
					++this.pos;
					return this.finishToken(tt.name, this.input.slice(this.start, this.pos));
				}

				// Inside a type (`new <T>()`, `f?<T>()`, the re-scanned `<<` of
				// `f<<T>() => T>()`) a `<` is never a JSX tag; acorn-typescript reads it
				// as a lone `<` there, so the JSX heuristics below only run outside types.
				if (code === CharCode.lessThan && !this.inType) {
					// < character
					const parent = this.#path.at(-1);
					const inNativeTemplate =
						this.#functionBodyDepth === 0 && this.#isNativeTemplateNode(parent);
					/** @type {number | null} */
					let prevNonWhitespaceChar = null;
					// Whether that is the `}` of a name's braced escape, not a block's.
					let after_escaped_name = false;
					const nextChar =
						this.pos + 1 < this.input.length ? this.input.charCodeAt(this.pos + 1) : -1;

					// As in TSX, `</` starts a closing tag even after an operand, where a
					// `<` is otherwise less-than and a `/` after it would start a regular
					// expression. The expression ends there, so `<p>{count</p>` reports
					// the missing `}` at the `</`. `a < /re/` with a space is less-than.
					if (!this.exprAllowed && nextChar === CharCode.slash) {
						const after_slash = this.input.charCodeAt(this.pos + 2);
						if (after_slash !== CharCode.slash && after_slash !== CharCode.asterisk) {
							++this.pos;
							return this.finishToken(tstt.jsxTagStart);
						}
					}

					// Check if this could be TypeScript generics instead of JSX
					// TypeScript generics usually appear adjacent to an expression token,
					// for example: Array<T>, func<T>(), new Map<K,V>(), method<T>().
					// This check applies everywhere, not just inside components

					// Look back to see what precedes the <
					const lookback = this.#previousNonSpaceTabIndex(this.pos);

					// Check what character/token precedes the <
					if (lookback >= 0) {
						// Comments are skipped, so `/* note */ <div />` on its own line still
						// starts a tag after a statement without a semicolon.
						const previous = this.#previousNonSpaceTabCommentIndex(this.pos);
						prevNonWhitespaceChar = previous >= 0 ? this.input.charCodeAt(previous) : null;
						after_escaped_name = this.#endsEscapedName(previous);

						if (
							nextChar !== CharCode.slash &&
							this.#canStartTypeParameterOrArgumentList(this.pos)
						) {
							++this.pos;
							return this.finishToken(tt.relational, '<');
						}
					}

					// Support parsing standalone template markup at the top-level
					// for tooling like Prettier, e.g.:
					// <Something>...</Something>\n\n<Child />
					// <head><style>...</style></head>
					// We only do this when '<' is in a tag-like position.
					const isTagLikeAfterLt = can_start_tag_after_lt(this.input, this.pos);
					const prevAllowsTagStart =
						prevNonWhitespaceChar === null ||
						acorn.isNewLine(prevNonWhitespaceChar) ||
						prevNonWhitespaceChar === CharCode.openBrace ||
						(prevNonWhitespaceChar === CharCode.closeBrace && !after_escaped_name) ||
						prevNonWhitespaceChar === CharCode.greaterThan;

					if (!inNativeTemplate && this.exprAllowed && isTagLikeAfterLt) {
						++this.pos;
						return this.finishToken(tstt.jsxTagStart);
					}

					if (!inNativeTemplate && prevAllowsTagStart && isTagLikeAfterLt) {
						++this.pos;
						return this.finishToken(tstt.jsxTagStart);
					}

					if (inNativeTemplate) {
						// Inside native template bodies, allow adjacent tags without requiring
						// a newline/indentation before the next '<'. This is important for inputs
						// like `<div />` and `</div><style>...</style>` which Prettier formats.
						if (
							prevNonWhitespaceChar === CharCode.openBrace ||
							prevNonWhitespaceChar === CharCode.greaterThan
						) {
							if (isTagLikeAfterLt) {
								++this.pos;
								return this.finishToken(tstt.jsxTagStart);
							}
						}

						// `<` inside a nested function body is intercepted earlier in
						// `readToken` so it never reaches this path.

						// Check if everything before this position on the current line is whitespace
						let lineStart = this.pos - 1;
						while (lineStart >= 0 && !acorn.isNewLine(this.input.charCodeAt(lineStart))) {
							lineStart--;
						}
						lineStart++; // Move past the newline character

						// Check if all characters from line start to current position are whitespace
						let allWhitespace = true;
						for (let i = lineStart; i < this.pos; i++) {
							const ch = this.input.charCodeAt(i);
							if (ch !== CharCode.space && ch !== CharCode.tab) {
								allWhitespace = false;
								break;
							}
						}

						// At the start of a line inside template bodies, only treat `<` as
						// a tag start when the following character can actually begin a tag.
						if (allWhitespace && isTagLikeAfterLt) {
							++this.pos;
							return this.finishToken(tstt.jsxTagStart);
						}
					}
				}

				return super.getTokenFromCode(code);
			}

			/**
			 * TypeScript reports each binding of a duplicate parameter name, in the
			 * order they're written, and acorn only the second. While `checkParams`
			 * checks the parameters, note both for it to report once the list is
			 * checked. Otherwise, when collecting, record the first one too so editor
			 * diagnostics can underline both binding sites, and in a strict parse
			 * throw the first one (#1162).
			 *
			 * @type {Parse.Parser['checkParams']}
			 */
			checkParams(node, allowDuplicates) {
				const outer = this.#parameterClashes;
				/** @type {Array<{ start: number, end: number }>} */
				const clashes = [];
				this.#parameterClashes = clashes;
				/** @type {{ pos?: number } | null} */
				let failure = null;
				try {
					super.checkParams(node, allowDuplicates);
				} catch (error) {
					failure = /** @type {{ pos?: number }} */ (error);
				} finally {
					this.#parameterClashes = outer;
				}
				// Reported as the list was read (see `#reportParameterList`).
				if (parameter_lists_with_clashes.has(/** @type {AST.Function} */ (node).params)) {
					clashes.length = 0;
				}
				// The first binding of a name bound twice comes first, as TypeScript
				// reports them: `a` in `function f(a, b, b, a) {}` (#1214). A strict
				// parse throws the first, unless the error the check threw comes first.
				clashes.sort((a, b) => a.start - b.start);
				const held = this.#hold.held;
				for (const { start, end } of clashes) {
					if (failure && this.#throwsCheckerErrors() && !(start < (failure.pos ?? -1))) break;
					if (held) this.parseEffects?.willAppend(held);
					this.#report_recoverable_error_range(
						start,
						end,
						TS_ERRORS.ARGUMENT_NAME_CLASH,
						held ?? (this.#collect ? this.#errors : undefined),
					);
					if (held) unlogged_errors.add(held[held.length - 1]);
				}
				if (failure) throw failure;
			}

			/**
			 * See `checkParams`.
			 * @type {Parse.Parser['checkLValSimple']}
			 */
			checkLValSimple(expr, bindingType = BINDING_TYPES.BIND_NONE, checkClashes) {
				if (expr.type === 'Identifier' && bindingType !== BINDING_TYPES.BIND_NONE && checkClashes) {
					const first_positions = get_argument_clash_first_positions(checkClashes);
					const reported_names = get_argument_clash_reported_names(checkClashes);
					const first_position = first_positions.get(expr.name);

					if (Object.prototype.hasOwnProperty.call(checkClashes, expr.name)) {
						const clashes = this.#parameterClashes;
						/**
						 * @param {number} start
						 * @param {number} end
						 */
						const report = (start, end) =>
							clashes
								? clashes.push({ start, end })
								: this.#report_recoverable_error_range(start, end, TS_ERRORS.ARGUMENT_NAME_CLASH);
						if (!clashes && !this.#collect && first_position != null) {
							report(first_position, first_position + expr.name.length);
						}
						if (first_position != null && !reported_names.has(expr.name)) {
							report(first_position, first_position + expr.name.length);
							reported_names.add(expr.name);
						}
						const start = /** @type {number} */ (expr.start);
						report(start, /** @type {number} */ (expr.end ?? start + expr.name.length));
						return;
					}

					const result = super.checkLValSimple(expr, bindingType, checkClashes);
					first_positions.set(expr.name, /** @type {number} */ (expr.start));
					return result;
				}

				return super.checkLValSimple(expr, bindingType, checkClashes);
			}

			/**
			 * Override to track parenthesized expressions in metadata
			 * This allows the prettier plugin to preserve parentheses where they existed
			 *
			 * The items can be an arrow function's parameters, and when they aren't,
			 * a `?` or a type annotation in them is an error (see
			 * `#checkParameterSyntax`).
			 * @type {Parse.Parser['parseParenAndDistinguishExpression']}
			 */
			parseParenAndDistinguishExpression(canBeArrow, forInit) {
				const startPos = this.start;
				const outer_list = this.#expressionList;
				/** @type {ExpressionList} */
				const list = canBeArrow
					? { parameters: true, position: -1, error: null }
					: NON_PARAMETER_LIST;
				this.#expressionList = list;
				// The parameters and body of a generic arrow function whose errors are
				// held (see `#reportReservedArrowTypeParameters`).
				const reserved =
					this.#genericArrowFunction?.reserved &&
					this.#genericArrowFunction.parametersStart === startPos
						? this.#genericArrowFunction
						: null;
				/** @type {AST.Expression} */
				let expr;
				try {
					expr = canBeArrow
						? this.#parseArrowParameterList(
								// `<T,>(`: type parameters make it an arrow function.
								this.#typeParametersEnd === this.lastTokEnd,
								() => super.parseParenAndDistinguishExpression(canBeArrow, forInit),
							)
						: super.parseParenAndDistinguishExpression(canBeArrow, forInit);
				} catch (error) {
					if (reserved) this.#abandonReservedArrow(reserved, error);
					throw error;
				} finally {
					this.#expressionList = outer_list;
				}
				// UPSTREAM(sveltejs/acorn-typescript#149): remove once a release includes the fix
				if (list.position !== -1 && expr.type !== 'ArrowFunctionExpression') {
					this.raise(list.position, /** @type {Diagnostic} */ (list.error));
				}

				// If the expression's start position is after the opening paren,
				// it means it was wrapped in parentheses. Mark it in metadata.
				if (expr && /** @type {AST.NodeWithLocation} */ (expr).start > startPos) {
					expr.metadata ??= { path: [] };
					expr.metadata.parenthesized = true;
					// Nested parens finish outermost last, so this ends on the outermost `(`
					expr.metadata.paren_start = startPos;
				}

				return expr;
			}

			/**
			 * A subscript, which can start an async arrow function after `async`:
			 * the arguments of `async (…)` can be its parameters (see
			 * `#parseAsyncArguments`), and acorn-typescript reads `async <T,>(…) =>`
			 * as a generic one (see `#parseGenericArrowFunction`).
			 *
			 * acorn's `parseSubscripts` works out once, for the `async` identifier,
			 * whether a call can be an async arrow function's head, and passes that
			 * to every subscript in its loop. So an `=>` after a later call made the
			 * whole chain an async arrow function with that call's arguments for
			 * parameters, and `async(a)(b) => 1` compiled to `async (b) => 1`. Only
			 * the first subscript, while the base is still `async`, can be one, as in
			 * TypeScript, which fails at the `=>`.
			 * @type {Parse.Parser['parseSubscript']}
			 */
			parseSubscript(base, startPos, startLoc, noCalls, maybeAsyncArrow, optionalChained, forInit) {
				// UPSTREAM(acornjs/acorn#1460): remove once a release includes the fix
				if (base.type !== 'Identifier') maybeAsyncArrow = false;
				if (maybeAsyncArrow && !noCalls) {
					const parse = () =>
						super.parseSubscript(
							base,
							startPos,
							startLoc,
							noCalls,
							maybeAsyncArrow,
							optionalChained,
							forInit,
						);
					if (this.type === tt.parenL) return this.#parseAsyncArguments(parse);
					if (this.tsMatchLeftRelational()) {
						const type_parameters_start = this.start;
						const node = this.#parseGenericArrowFunction(startPos, parse);
						// In a `.tsx` file TypeScript reads `async <T>(x) => x` as a call:
						// only the type parameters its rule reads as a generic arrow
						// function's are one (see `looks_like_generic_arrow`). Reported at
						// the type parameter, as TS7060 is. A file without JSX has the
						// generic arrow function.
						if (
							this.#jsxFile &&
							node.type === 'ArrowFunctionExpression' &&
							node.typeParameters &&
							!looks_like_generic_arrow(this.input, type_parameters_start)
						) {
							const parameter = node.typeParameters.params[0];
							if (this.#collect) {
								this.#recordCheckerLevelError(
									/** @type {number} */ (parameter.start),
									/** @type {number} */ (parameter.end),
									TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER,
								);
							} else {
								this.raise(
									/** @type {number} */ (parameter.start),
									TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER,
								);
							}
						}
						return node;
					}
				}
				// The `[` of a computed member (`a[i]`, `a?.[i]`).
				const computed =
					this.type === tt.bracketL ||
					(this.type === tt.questionDot && this.lookaheadCharCode() === CharCode.openBracket);
				if (computed) this.#openBrackets++;
				try {
					return super.parseSubscript(
						base,
						startPos,
						startLoc,
						noCalls,
						maybeAsyncArrow,
						optionalChained,
						forInit,
					);
				} finally {
					if (computed) this.#openBrackets--;
				}
			}

			/**
			 * Reads, with `parse`, `async (…)`, whose arguments can be an async arrow
			 * function's parameters (see `#parseArrowParameterProperty` and
			 * `parseSpread`). When no `=>` follows them, it fails at the first `?` or
			 * type annotation in them, which only a parameter can have (see
			 * `#checkParameterSyntax`).
			 * @param {() => AST.Expression} parse
			 * @returns {AST.Expression}
			 */
			#parseAsyncArguments(parse) {
				const outer = this.#asyncArguments;
				/** @type {ExpressionList & { start: number }} */
				const async_arguments = { start: this.start, parameters: true, position: -1, error: null };
				this.#asyncArguments = async_arguments;
				try {
					const node = this.#parseArrowParameterList(false, parse);
					// UPSTREAM(sveltejs/acorn-typescript#140): remove once a release includes the fix
					// UPSTREAM(sveltejs/acorn-typescript#149): remove once a release includes the fix
					if (async_arguments.position !== -1 && node.type !== 'ArrowFunctionExpression') {
						this.raise(async_arguments.position, /** @type {Diagnostic} */ (async_arguments.error));
					}
					return node;
				} finally {
					this.#asyncArguments = outer;
				}
			}

			/**
			 * The list of expressions being read, for `#checkParameterSyntax`: the
			 * arguments of `async (…)` can be an async arrow function's parameters
			 * (see `#parseAsyncArguments`), and no other list that this reads can be.
			 * @type {Parse.Parser['parseExprList']}
			 */
			parseExprList(close, allowTrailingComma, allowEmpty, refDestructuringErrors) {
				const outer = this.#expressionList;
				const async_arguments = this.#asyncArguments;
				this.#expressionList =
					close === tt.parenR && async_arguments?.start === this.lastTokStart
						? async_arguments
						: NON_PARAMETER_LIST;
				const array = close === tt.bracketR;
				if (array) this.#openBrackets++;
				try {
					return super.parseExprList(close, allowTrailingComma, allowEmpty, refDestructuringErrors);
				} finally {
					this.#expressionList = outer;
					if (array) this.#openBrackets--;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#109): remove once a release includes the fix
			/**
			 * A decorator's arguments, read as acorn-typescript reads them, but with a
			 * trailing comma, as in any call (`@dec(a,)`): acorn-typescript passes
			 * `allowTrailingComma: false`. TypeScript and Babel accept it, and Prettier
			 * prints one when the arguments break.
			 * @param {AST.Expression} expr
			 * @returns {AST.Expression}
			 */
			parseMaybeDecoratorArguments(expr) {
				const typeArguments =
					this.tsMatchLeftRelational() || this.match(tt.bitShift)
						? this.tsParseTypeArgumentsInExpression()
						: undefined;
				if (this.eat(tt.parenL)) {
					const node = /** @type {AST.CallExpression & { typeArguments?: unknown }} */ (
						this.startNodeAtNode(expr)
					);
					node.callee = expr;
					node.arguments = /** @type {AST.CallExpression['arguments']} */ (
						this.parseExprList(tt.parenR, this.options.ecmaVersion >= 8)
					);
					if (typeArguments) node.typeArguments = typeArguments;
					return this.finishNode(node, 'CallExpression');
				}
				if (typeArguments) {
					const node = /** @type {AST.TSInstantiationExpression} */ (
						/** @type {unknown} */ (this.startNodeAtNode(expr))
					);
					node.expression = expr;
					node.typeArguments = typeArguments;
					return /** @type {AST.Expression} */ (
						/** @type {unknown} */ (
							this.finishNode(
								node,
								/** @type {AST.TSInstantiationExpression['type']} */ ('TSInstantiationExpression'),
							)
						)
					);
				}
				return expr;
			}

			// UPSTREAM(sveltejs/acorn-typescript#140): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#149): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript#150): remove once a release includes the fix
			/**
			 * A spread among the arguments of `async (…)` can be an async arrow
			 * function's rest parameter. TypeScript's parser reads a `?` after it, as
			 * after any rest parameter, and its checker reports TS1047.
			 * acorn-typescript's `parseExprList` reads a type annotation after the
			 * spread there, but not the `?`, which failed as unexpected. Take it, as
			 * `parseParenItem` does for the items of a parenthesized list, so that
			 * the rest parameter is `optional` and `parseFunctionBody` reports TS1047
			 * (sveltejs/acorn-typescript#140).
			 *
			 * Read the type annotation here too, before `parseExprList` does, and move
			 * the spread's end past the `?` and the annotation, as a rest parameter's
			 * is elsewhere. acorn-typescript set the annotation without moving the
			 * end, so the rest parameter ended before it
			 * (sveltejs/acorn-typescript#150). A default can follow them
			 * (`#readRestParameterDefault`, #726).
			 *
			 * When no `=>` follows the arguments, `#parseAsyncArguments` fails at the
			 * `?` or the annotation. acorn-typescript read the annotation after a
			 * spread in any other list too, where it now fails
			 * (sveltejs/acorn-typescript#149, see `#checkParameterSyntax`).
			 * @type {Parse.Parser['parseSpread']}
			 */
			parseSpread(refDestructuringErrors) {
				/** @type {AST.SpreadElement & { optional?: boolean, typeAnnotation?: AST.TSTypeAnnotation }} */
				const node = super.parseSpread(refDestructuringErrors);
				const list = this.#expressionList;
				const rest_parameter = list !== null && list === this.#asyncArguments;
				if (rest_parameter && this.type === tt.question) {
					this.#checkParameterSyntax(this.start, TS_ERRORS.UNEXPECTED_TOKEN);
					this.next();
					node.optional = true;
					this.resetEndLocation(node);
				}
				// Where acorn-typescript's `parseExprList` reads it.
				if (this.maybeInArrowParameters && this.type === tt.colon) {
					this.#checkParameterSyntax(this.start, TS_ERRORS.UNEXPECTED_TYPE_ANNOTATION);
					node.typeAnnotation = this.tsParseTypeAnnotation();
					this.resetEndLocation(node);
				}
				// After a `?` or an annotation: `...a = []` is the spread's argument.
				if (rest_parameter && this.type === tt.eq) this.#readRestParameterDefault(node);
				this.#noteRestElement(node, rest_parameter ? 'parameter' : 'assignment');
				return node;
			}

			// UPSTREAM(sveltejs/acorn-typescript#149): remove once a release includes the fix
			/**
			 * acorn-typescript reads a `?` and a type annotation after each item of a
			 * parenthesized expression, and of each list that `parseExprList` reads,
			 * for an arrow function's parameters, whose `optional` and
			 * `typeAnnotation` they become. When the list wasn't an arrow function's
			 * parameters, the item kept them: `(x: number)` crashed the compile, and
			 * `f(x?)` was printed back. TypeScript's parser rejects them there. See
			 * `#checkParameterSyntax`.
			 *
			 * TypeScript's parser reads a default after an arrow function's rest
			 * parameter too, `(...a = []) => a`, and its checker reports TS1048. acorn
			 * expects a parenthesized list to close after its rest element, and
			 * failed at the `=`. Where the list can be an arrow function's parameters,
			 * read it (`#readRestParameterDefault`), for `parseFunctionBody` to report
			 * TS1048 once the arrow function is read (#726). When no `=>` follows,
			 * the rest element still fails.
			 * @type {Parse.Parser['parseParenItem']}
			 */
			parseParenItem(node) {
				const question = this.type === tt.question ? this.start : -1;
				let item = super.parseParenItem(node);
				const type_cast = /** @type {string} */ (item.type) === 'TSTypeCastExpression';
				if (question !== -1) {
					this.#checkParameterSyntax(question, TS_ERRORS.UNEXPECTED_TOKEN);
				} else if (type_cast) {
					const annotation = /** @type {{ typeAnnotation: AST.NodeWithLocation }} */ (
						/** @type {unknown} */ (item)
					).typeAnnotation;
					this.#checkParameterSyntax(annotation.start, TS_ERRORS.UNEXPECTED_TYPE_ANNOTATION);
				}
				if (
					node.type === 'RestElement' &&
					this.type === tt.eq &&
					this.#expressionList?.parameters
				) {
					if (type_cast) item = this.typeCastToParameter(item);
					this.#readRestParameterDefault(item);
				}
				if (node.type === 'RestElement') this.#noteRestElement(node, 'parameter');
				return item;
			}

			/**
			 * A `?` or a type annotation after an item of the list being read, or a
			 * type annotation after a spread, at `position`. Only an arrow function's
			 * parameters can have them: TypeScript's parser rejects them anywhere
			 * else, and @babel/parser reports `error`. Raise it now when the list
			 * can't be an arrow function's parameters, and otherwise note the first
			 * one, for the list to raise when it isn't one (see
			 * `parseParenAndDistinguishExpression` and `#parseAsyncArguments`).
			 * @param {number} position
			 * @param {Diagnostic} error
			 */
			#checkParameterSyntax(position, error) {
				const list = this.#expressionList;
				if (list === null || !list.parameters) {
					this.raise(position, error);
				} else if (list.position === -1) {
					// Undone with an abandoned speculative parse that noted it.
					this.parseEffects?.willSet(list, 'position');
					this.parseEffects?.willSet(list, 'error');
					list.position = position;
					list.error = error;
				}
			}

			/**
			 * `async (...a = []) => a`: acorn read the rest parameter's default as
			 * part of the spread's argument among the arguments of `async (…)`, and
			 * failed as it made them the parameters (`Rest elements cannot have a
			 * default value`). TypeScript's parser reads the default, and its checker
			 * reports TS1048. Make the assignment an `AssignmentPattern`, as
			 * `#readRestParameterDefault` does, for `parseFunctionBody` to report
			 * TS1048 (#726). A parenthesized assignment, `...(a = [])`, isn't a
			 * parameter.
			 * @type {Parse.Parser['parseSubscriptAsyncArrow']}
			 */
			parseSubscriptAsyncArrow(startPos, startLoc, exprList, forInit) {
				for (const item of exprList) {
					if (item?.type !== 'SpreadElement') continue;
					const spread = /** @type {AST.SpreadElement} */ (item);
					const argument = spread.argument;
					if (
						argument.type === 'AssignmentExpression' &&
						argument.operator === '=' &&
						!argument.metadata?.parenthesized
					) {
						spread.argument = /** @type {AST.Expression} */ (
							/** @type {unknown} */ (this.toAssignable(argument, true))
						);
					}
				}
				return super.parseSubscriptAsyncArrow(startPos, startLoc, exprList, forInit);
			}

			/**
			 * Records where type parameters end: after them, a parenthesized list is
			 * an arrow function's parameters (`<T,>(public x: T) => x`), and the
			 * parameters of the generic arrow function that
			 * `#parseGenericArrowFunction` reads start there.
			 * @type {Parse.Parser['tsParseTypeParameters']}
			 */
			tsParseTypeParameters(parseModifiers) {
				const start = this.start;
				const arrow = this.#genericArrowFunction;
				// Where the errors of the generic arrow function read from here go, from
				// its type parameters on (see `parseArrowExpression`).
				const errors =
					arrow?.typeParametersStart === start
						? (this.#hold.held ?? (this.#collect ? this.#errors : undefined))
						: undefined;
				const recorded = errors ? { errors, length: errors.length } : null;
				const node = super.tsParseTypeParameters(parseModifiers);
				this.#typeParametersEnd = this.lastTokEnd;
				const own = this.#ownParameterList;
				if (own?.start === -1 && own.typeParametersStart === start && this.type === tt.parenL) {
					own.start = this.start;
				}
				if (arrow?.typeParametersStart === start) {
					arrow.recorded = recorded;
					arrow.parametersStart = this.start;
					// Without `async`, the arrow function starts at its `(`.
					if (arrow.arrowStart === -1) arrow.arrowStart = this.start;
					// acorn-typescript reads it as an arrow function from here, and undoes
					// this if it isn't one (see `#reportReservedArrowTypeParameters`).
					if (
						/\.[cm]ts$/.test(this.#filename ?? '') &&
						this.#isReservedArrowTypeParameters(node, true)
					) {
						this.parseEffects?.willSet(arrow, 'reserved');
						arrow.reserved = node;
						this.parseEffects?.willSet(arrow, 'outerHeld');
						arrow.outerHeld = this.#hold.held;
						this.#setHeld(arrow.held);
					}
				}
				return node;
			}

			// UPSTREAM(sveltejs/acorn-typescript#141): remove once a release includes the fix
			/**
			 * Reads, with `parse`, an expression that can be a generic arrow
			 * function, and throws the arrow function's own error once it was read
			 * past its `=>`, where TypeScript reads an arrow function.
			 *
			 * acorn-typescript reads an expression that starts with `<` as an element
			 * first, then as a generic arrow function, and when both fail it throws
			 * the element's error (see `#parseMaybeAssign`). It reads
			 * `async <T,>(…) => …` in a `tsTryParseAndCatch` that takes any error to
			 * mean "not an arrow function", and reads `async < T` as a comparison
			 * instead (see `parseSubscript`). Either way, an error in the arrow
			 * function's parameters or body was reported as `Unexpected token` at its
			 * type parameters, or after them. `parseArrowExpression` records the error
			 * here, and it's thrown instead. An error before the `=>` is still
			 * acorn-typescript's.
			 * @param {number} arrowStart Where the arrow function starts: `async`, or
			 * -1 for its `(`, which comes after the type parameters at the current
			 * token
			 * @param {() => AST.Expression} parse
			 * @returns {AST.Expression}
			 */
			#parseGenericArrowFunction(arrowStart, parse) {
				const outer = this.#genericArrowFunction;
				/** @type {GenericArrowFunction} */
				const arrow = {
					typeParametersStart: this.start,
					parametersStart: -1,
					arrowStart,
					arrowRead: false,
					error: null,
					reserved: null,
					held: [],
					outerHeld: null,
					recorded: null,
					kept: [],
				};
				this.#genericArrowFunction = arrow;
				/** @type {AST.Expression | undefined} */
				let node;
				try {
					node = parse();
				} catch (error) {
					if (!arrow.error || !(error instanceof SyntaxError)) throw error;
				} finally {
					this.#genericArrowFunction = outer;
				}
				if (!arrow.error) return /** @type {AST.Expression} */ (node);
				// The errors before it, which acorn-typescript's undo log dropped with
				// its attempt at the arrow function (see `parseArrowExpression`).
				const errors = this.#hold.held ?? (this.#collect ? this.#errors : undefined);
				for (const kept of arrow.kept) {
					if (!errors || errors.some((e) => e.pos === kept.pos && e.message === kept.message)) {
						continue;
					}
					this.parseEffects?.willAppend(errors);
					errors.push(kept);
				}
				throw arrow.error;
			}

			/**
			 * Records the error that the generic arrow function
			 * `#parseGenericArrowFunction` reads throws after its `=>`.
			 * @type {Parse.Parser['parseArrowExpression']}
			 */
			parseArrowExpression(node, params, isAsync, forInit) {
				const type_parameters = /** @type {{ typeParameters?: AST.TSTypeParameterDeclaration }} */ (
					node
				).typeParameters;
				const arrow = this.#genericArrowFunction;
				// See `#reportReservedArrowTypeParameters`.
				if (arrow?.reserved && arrow.arrowStart === node.start) {
					this.parseEffects?.willSet(arrow, 'node');
					arrow.node = /** @type {AST.ArrowFunctionExpression} */ (node);
				}
				if (isAsync && type_parameters) {
					this.#reportReservedArrowTypeParameters(type_parameters, true);
				}
				if (arrow === null || arrow.arrowStart !== node.start) {
					return super.parseArrowExpression(node, params, isAsync, forInit);
				}
				arrow.arrowRead = true;
				// The parameters' errors of a generic async arrow function come once
				// it's read, so not after a syntax error in its body (see
				// `parseFunctionBody`): only its body's are kept.
				if (isAsync && arrow.recorded) {
					arrow.recorded = {
						errors: arrow.recorded.errors,
						length: arrow.recorded.errors.length,
					};
				}
				try {
					return super.parseArrowExpression(node, params, isAsync, forInit);
				} catch (thrown) {
					// A syntax error held before it in the arrow function, which comes
					// first (see `tryParse`).
					const error = this.#speculativeSyntaxError(arrow.typeParametersStart, thrown) ?? thrown;
					if (error instanceof SyntaxError) {
						arrow.error = error;
						// Once its `=>` is read, TypeScript reads an arrow function whatever
						// follows, and a collecting parse records the checker errors in it
						// before a syntax error, as for an arrow function without type
						// parameters. acorn-typescript reads it in an attempt, whose undo
						// log drops them when it fails, so they're recorded again once it's
						// abandoned (see `#parseGenericArrowFunction`). Those an arrow
						// function holds are kept with them (see `#abandonReservedArrow`)
						// (#1327).
						// A syntax error in its parameters stays too (`held_syntax_errors`),
						// which TypeScript reports whatever follows.
						const recorded = arrow.recorded;
						if (recorded && !arrow.reserved) {
							const at = /** @type {{ pos?: number }} */ (error).pos ?? Infinity;
							arrow.kept = recorded.errors.filter(
								(kept, index) =>
									(index >= recorded.length || held_syntax_errors.has(kept)) &&
									(kept.pos ?? 0) < at,
							);
						}
					}
					throw error;
				}
			}

			/**
			 * Reads, with `parse`, a list that can be an arrow function's parameters,
			 * for `#parseArrowParameterProperty` and
			 * `#readArrowParametersPastRestElement`.
			 * @template T
			 * @param {boolean} generic Whether type parameters come before its `(`
			 * @param {() => T} parse
			 * @returns {T}
			 */
			#parseArrowParameterList(generic, parse) {
				const outer = this.#arrowParameterList;
				this.#arrowParameterList = { parenStart: this.start, generic, depth: 0, pastRest: null };
				try {
					return parse();
				} finally {
					this.#arrowParameterList = outer;
				}
			}

			/**
			 * Adds the parameters that `#readArrowParametersPastRestElement` read
			 * after a rest parameter to the arrow function's.
			 * @type {Parse.Parser['parseParenArrowList']}
			 */
			parseParenArrowList(startPos, startLoc, exprList, forInit) {
				const list = this.#arrowParameterList;
				const past_rest = list?.pastRest;
				if (list && past_rest) {
					list.pastRest = null;
					exprList.push(...past_rest.items);
					this.checkPatternErrors(past_rest.refDestructuringErrors, false);
				}
				return super.parseParenArrowList(startPos, startLoc, exprList, forInit);
			}

			/**
			 * Tracks how deep the parser is in an item of the list that
			 * `#parseArrowParameterList` reads. acorn reads each item with
			 * `parseParenItem` after it; before one, read parameter property
			 * modifiers (`#parseArrowParameterProperty`).
			 * @type {Parse.Parser['parseMaybeAssign']}
			 */
			parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse) {
				const list = this.#arrowParameterList;
				if (list === null) {
					return this.#parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse);
				}
				if (list.depth === 0 && afterLeftParse === this.parseParenItem) {
					const item = this.#parseArrowParameterProperty(list, refDestructuringErrors);
					if (item) return item;
				}
				list.depth++;
				try {
					return this.#parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse);
				} finally {
					list.depth--;
				}
			}

			/**
			 * acorn-typescript reads an expression that starts with `<` as an element
			 * first, then as a generic arrow function (see
			 * `#parseGenericArrowFunction`). A `jsxTagStart` is a `<` that TypeScript's
			 * TSX rule reads as a tag (see `looks_like_generic_arrow`), so it is read
			 * only as an element: an element that fails to parse is the error, as in
			 * TSX, not a generic arrow function such as `<T>(x) => x`.
			 * @type {Parse.Parser['parseMaybeAssign']}
			 */
			#parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse) {
				if (this.type === tstt.jsxTagStart) {
					return this.parseMaybeAssignOrigin(forInit, refDestructuringErrors, afterLeftParse);
				}
				if (!this.tsMatchLeftRelational()) {
					return super.parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse);
				}
				return this.#parseGenericArrowFunction(-1, () =>
					this.#jsxFile
						? super.parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse)
						: this.#parseArrowOrTypeAssertion(forInit, refDestructuringErrors, afterLeftParse),
				);
			}

			/**
			 * A `<` where an expression starts in a file without JSX, as TypeScript
			 * reads it there: a generic arrow function's type parameters when an
			 * arrow function follows them, and a type assertion's type otherwise
			 * (`<T>x`). acorn-typescript reads it as an element first, which fails at
			 * the `<` here, then as a generic arrow function; the type assertion,
			 * which it reads only without JSX, comes after.
			 * @type {Parse.Parser['parseMaybeAssign']}
			 */
			#parseArrowOrTypeAssertion(forInit, refDestructuringErrors, afterLeftParse) {
				const outer = this.#arrowFirstAt;
				const outer_hold = this.#hold.held;
				// The checker errors read while the `<` is tried as a generic arrow
				// function's, TS7059 and TS7060 among them, are held (see
				// `#holdingErrors`). Thrown there, one ended the attempt, and the `<` was
				// read as a type assertion's, which failed at the type parameters
				// (`<T,>(x = <number>y) => x`). An attempt that fails drops them with
				// its other effects, such as the TS7060 of `<Handler>((e) => e.x)`, a
				// type assertion.
				/** @type {CompileError[]} */
				const held = [];
				this.#arrowFirstAt = this.start;
				this.#setHeld(held);
				const generic_arrow = this.#genericArrowFunction;
				let arrow;
				try {
					arrow = this.tryParse(() => {
						const node = super.parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse);
						// acorn-typescript reads `<T>((x) => x)` as a generic arrow function
						// whose parentheses go unseen; TypeScript reads a type assertion on a
						// parenthesized arrow function, which doesn't start at their `(`.
						if (
							node.type === 'ArrowFunctionExpression' &&
							node.typeParameters &&
							generic_arrow &&
							!generic_arrow.arrowRead
						) {
							this.unexpected(/** @type {number} */ (node.typeParameters.end));
						}
						return node;
					});
				} finally {
					this.#arrowFirstAt = outer;
					this.#setHeld(outer_hold);
				}
				if (arrow.error) {
					// Once its `=>` is read, TypeScript reads a generic arrow function
					// whatever follows, so an error after it, such as a syntax error in its
					// body, is the arrow function's, after the checker errors before it
					// (#1264). Read it again, not as an attempt, for that error.
					if (generic_arrow?.arrowRead) {
						this.#arrowFirstAt = this.start;
						try {
							return super.parseMaybeAssign(forInit, refDestructuringErrors, afterLeftParse);
						} finally {
							this.#arrowFirstAt = outer;
						}
					}
					return this.parseMaybeAssignOrigin(forInit, refDestructuringErrors, afterLeftParse);
				}
				// It is a generic arrow function: what it held is reported, by position,
				// or held around it.
				this.#releaseErrors(held);
				return /** @type {AST.Expression} */ (arrow.node);
			}

			/**
			 * A type assertion, `<T>x`, which only a file without JSX has. TypeScript
			 * reserves it in a `.mts` or `.cts` file (TS7059), where a strict parse
			 * throws that and a collecting one records it, or either holds it while
			 * checker errors are held (see `#parseArrowOrTypeAssertion`).
			 *
			 * TypeScript's checker reports an assertion's TS7059 before it checks the
			 * operand, so before the errors in it, such as an inner assertion's
			 * TS7059 (`<A>(<B>x)`). The operand is read first, so its checker errors
			 * are held until the assertion is read, and reported after its TS7059, by
			 * position (#1326). An operand that doesn't parse gets no TS7059, as
			 * TypeScript reports its syntax error alone (`<A>(;`); its held errors go
			 * as `#holdingErrors` lets them.
			 * @returns {AST.TSTypeAssertion}
			 */
			#parseTypeAssertion() {
				const node = /** @type {AST.TSTypeAssertion} */ (this.startNode());
				const constant = this.tsTryNextParseConstantContext();
				node.typeAnnotation = /** @type {any} */ (constant || this.tsNextThenParseType());
				this.expect(tt.relational);
				const reserved = regex_reserved_jsx_like_file.test(this.#filename ?? '');
				/** @type {CompileError[]} */
				const held = [];
				node.expression = reserved
					? this.#holdingErrors(held, () => this.parseMaybeUnary())
					: this.parseMaybeUnary();
				const assertion = this.finishNode(
					node,
					/** @type {AST.TSTypeAssertion['type']} */ ('TSTypeAssertion'),
				);
				if (reserved) {
					// Dropped with an attempt that fails (`#parseArrowOrTypeAssertion`), as
					// `#releaseErrors` notes it where it goes.
					const outer_hold = this.#hold.held;
					this.#hold.held = held;
					this.#recordCheckerLevelError(
						/** @type {number} */ (assertion.start),
						/** @type {number} */ (assertion.end),
						TS_ERRORS.RESERVED_TYPE_ASSERTION,
						true,
					);
					this.#hold.held = outer_hold;
					this.#releaseErrors(held);
				}
				return assertion;
			}

			// UPSTREAM(sveltejs/acorn-typescript#136): remove once a release includes the fix
			/**
			 * TypeScript's parser reads parameter property modifiers before an arrow
			 * function's parameters too, and its checker reports them: TS2369, and
			 * TS1187 or TS1317 as for other parameters. acorn reads an arrow
			 * function's parameters as the items of a parenthesized expression, or as
			 * the arguments of `async (…)`, and makes them patterns once `=>` follows,
			 * so `public` failed as a reserved word and the name after `readonly` as
			 * unexpected.
			 *
			 * Where TypeScript reads the list as an arrow function's parameters with
			 * modifiers here (`#startsArrowParameterProperty`), read them before the
			 * item, record the errors, which a strict parse throws (#1162), and build
			 * the `TSParameterProperty` that a function's parameter gets (see
			 * `parseBindingList`). Its parameter is an expression until `toAssignable`
			 * makes it a pattern. Before a rest element, keep the rest element without
			 * them, as `#parseRestParameterProperty` does, and record a comma after it
			 * as that does, for the list to go on. Anywhere else, return `null`,
			 * having read nothing, so that the item reads as before.
			 * @param {ArrowParameterList} list
			 * @param {Parse.DestructuringErrors | undefined} refDestructuringErrors
			 * @returns {AST.Expression | null}
			 */
			#parseArrowParameterProperty(list, refDestructuringErrors) {
				if (
					this.containsEsc ||
					!PARAMETER_MODIFIERS.includes(/** @type {string} */ (this.value)) ||
					!Parser.acornTypeScript.tokenIsIdentifier(this.type) ||
					!this.#startsArrowParameterProperty(
						!list.generic && this.lastTokStart === list.parenStart,
					)
				) {
					return null;
				}
				const start = this.start;
				const startLoc = this.startLoc;
				// TS2369 comes before the modifiers' own errors (#1214, see
				// `#parseAssignableListItem`).
				const property = this.#parameterPropertyStart();
				// TS1187 for a binding pattern first, at the same position (#1264).
				if (property === 'pattern') {
					this.#recordCheckerLevelError(start, start + 1, TS_ERRORS.PATTERN_PARAMETER_PROPERTY);
				}
				if (property && property !== 'rest') {
					this.#recordCheckerLevelError(
						start,
						start + 1,
						TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
					);
				}
				/** @type {{ accessibility?: AST.TSParameterProperty['accessibility'], readonly?: boolean, override?: boolean }} */
				const modified = {};
				this.tsParseModifiers({ modified, allowedModifiers: PARAMETER_MODIFIERS });
				if (this.type === tt.ellipsis) {
					this.#recordCheckerLevelError(start, this.lastTokEnd, TS_ERRORS.REST_PARAMETER_PROPERTY);
					this.#recordCheckerLevelError(
						start,
						start + 1,
						TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
					);
					const rest = this.parseParenItem(this.parseRestBinding());
					// The list goes on after it: a parameter after it is TS1014 (#727).
					this.#reportCommaAfterRestParameter();
					return /** @type {AST.Expression} */ (/** @type {unknown} */ (rest));
				}
				this.#recordCheckerLevelError(
					start,
					start + 1,
					TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				);
				/** @type {AST.Expression} */
				let parameter;
				list.depth++;
				try {
					parameter = super.parseMaybeAssign(false, refDestructuringErrors, this.parseParenItem);
				} finally {
					list.depth--;
				}
				if (is_pattern_parameter_expression(parameter)) {
					this.#recordCheckerLevelError(start, start + 1, TS_ERRORS.PATTERN_PARAMETER_PROPERTY);
				}
				const node = /** @type {AST.TSParameterProperty} */ (this.startNodeAt(start, startLoc));
				if (modified.accessibility) node.accessibility = modified.accessibility;
				if (modified.readonly) node.readonly = true;
				if (modified.override) node.override = true;
				node.parameter = /** @type {AST.TSParameterProperty['parameter']} */ (
					/** @type {unknown} */ (parameter)
				);
				return /** @type {AST.Expression} */ (
					/** @type {unknown} */ (
						this.finishNode(
							node,
							/** @type {AST.TSParameterProperty['type']} */ ('TSParameterProperty'),
						)
					)
				);
			}

			/**
			 * Whether TypeScript reads the list as an arrow function's parameters, with
			 * parameter property modifiers from the current token: the rest of the
			 * list reads as parameters, the first of them with modifiers, and `=>`
			 * follows it (after a return type). At the list's first item, TypeScript
			 * reads `(` and a modifier as an arrow function's parameters only when a
			 * name other than `as` follows the modifier
			 * (`isParenthesizedArrowFunctionExpressionWorker`), and as a
			 * parenthesized expression otherwise, as in `(public [a]) => a`. After
			 * another item, or after type parameters, it reads parameters.
			 * @param {boolean} first Whether the item is the list's first, with no
			 * type parameters before the list
			 * @returns {boolean}
			 */
			#startsArrowParameterProperty(first) {
				if (first) {
					const next = this.lookahead();
					if (
						!Parser.acornTypeScript.tokenIsIdentifier(next.type) ||
						this.isContextualWithState('as', next)
					) {
						return false;
					}
				}
				const start = this.start;
				return this.#readsAsArrowParameters(() => {
					const [item] = /** @type {AST.Node[]} */ (
						this.parseBindingList(tt.parenR, false, true, false)
					);
					// Modifiers leave a parameter property, or a rest element after them.
					return !!item && (item.type === 'TSParameterProperty' || item.start !== start);
				});
			}

			/**
			 * Whether the rest of the list reads as an arrow function's parameters:
			 * `read` reads them, up to the list's `)`, and returns whether they can
			 * be, and `=>` follows (after a return type). Reads nothing.
			 * @param {() => boolean} read
			 * @returns {boolean}
			 */
			#readsAsArrowParameters(read) {
				return this.#asCollecting(() => {
					const errors = this.#errors;
					const errors_length = errors?.length ?? 0;
					try {
						return this.tsLookAhead(() => {
							try {
								if (!read()) return false;
								if (this.type === tt.colon) this.tsParseTypeOrTypePredicateAnnotation(tt.colon);
								return this.type === tt.arrow && !this.canInsertSemicolon();
							} catch {
								return false;
							}
						});
					} finally {
						// `error` records some errors outside the lookahead's undo log.
						if (errors) errors.length = errors_length;
					}
				});
			}

			/**
			 * Runs `read`, a lookahead that decides how to read what follows, as a
			 * collecting parse runs it, recording what it reports and then dropping
			 * it. A checker-level error (`CHECKER_LEVEL_ERRORS`) then doesn't end the
			 * lookahead in a strict parse, which decides as a collecting one does and
			 * throws the error when it reads the code for real (#1162). It also reads
			 * code whose errors an earlier one throws anyway (see
			 * `#parseAssignableListItem`). Errors held around it aren't held there.
			 * A strict parse records the errors in `recorded`.
			 * @template T
			 * @param {() => T} read
			 * @param {CompileError[]} [recorded]
			 * @returns {T}
			 */
			#asCollecting(read, recorded = []) {
				const held = this.#hold.held;
				this.#setHeld(null);
				try {
					if (this.#collect) return read();
					const errors = this.#errors;
					this.#collect = true;
					this.#errors = recorded;
					try {
						return read();
					} finally {
						this.#collect = false;
						this.#errors = errors;
					}
				} finally {
					this.#setHeld(held);
				}
			}

			/**
			 * Runs `read` holding the checker errors it raises (`CHECKER_LEVEL_ERRORS`)
			 * in `held`, for `#releaseErrors` to report in the order TypeScript
			 * reports them, after one that it reports first. A strict parse reads on
			 * past them as a collecting one does. Any other error still throws, or is
			 * recorded, as it comes: TypeScript reports a syntax error before them.
			 * When `read` throws, see `#abandonHeldErrors`.
			 * @template T
			 * @param {CompileError[]} held
			 * @param {() => T} read
			 * @returns {T}
			 */
			#holdingErrors(held, read) {
				const outer = this.#hold.held;
				this.#setHeld(held);
				try {
					return read();
				} catch (error) {
					this.#hold.held = outer;
					this.#abandonHeldErrors(held, error);
					throw error;
				} finally {
					this.#setHeld(outer);
				}
			}

			/**
			 * When code whose checker errors were held throws `thrown`, keep the held
			 * errors that a parse that doesn't hold them reports before that: a
			 * collecting parse records them before the error, and a strict parse
			 * throws the first by position, when it comes before `thrown` if that's a
			 * syntax error, as a collecting parse records it first, unless errors are
			 * held around the
			 * code, where they go. After a syntax error (one that isn't a checker
			 * error, see `#isSyntaxError`), which TypeScript reports alone, those it
			 * reports only later go (`deferred_errors`, such as a method's TS2369,
			 * after its body, or all of them, `deferred`, such as a signature's, once
			 * it's read), but not a held syntax error (`held_syntax_errors`), which
			 * came first. In a generic arrow function that acorn-typescript abandons
			 * (`abandoned`), a collecting parse records them where the abandoned parse
			 * doesn't drop them, and a strict parse throws one as it is, which
			 * acorn-typescript doesn't take for a sign that the code isn't an arrow
			 * function (#1264).
			 * @param {CompileError[]} held
			 * @param {unknown} thrown
			 * @param {boolean} [abandoned]
			 * @param {boolean} [deferred]
			 */
			#abandonHeldErrors(held, thrown, abandoned = false, deferred = false) {
				const syntax_error = this.#isSyntaxError(thrown);
				const kept = held
					.filter(
						(error) =>
							held_syntax_errors.has(error) ||
							!(syntax_error && (deferred || deferred_errors.has(error))),
					)
					.sort(compare_errors);
				if (this.#collect) {
					if (abandoned) {
						for (const error of kept) unlogged_errors.add(error);
					}
					this.#releaseErrors(kept);
					return;
				}
				const outer = this.#hold.held;
				if (!outer) {
					const first = kept[0];
					const at = /** @type {{ pos?: number }} */ (thrown)?.pos;
					// After a checker error, a collecting parse records the kept errors
					// first, wherever it is: TS1347 is at the function's start.
					if (first && (at === undefined || !syntax_error || (first.pos ?? 0) < at)) {
						if (!abandoned) this.#throwHeldError(first);
						first.type = 'fatal';
						throw first;
					}
					return;
				}
				for (const error of kept) {
					if (outer.some((other) => other.pos === error.pos && other.message === error.message)) {
						continue;
					}
					this.parseEffects?.willAppend(outer);
					outer.push(error);
				}
			}

			/**
			 * Whether `error`, which the parser threw, is a syntax error, which
			 * TypeScript reports alone: not a checker error that a strict parse
			 * throws (see `checker_errors_thrown`), and, with a TypeScript code, one
			 * TypeScript reports from its scanner or parser
			 * (`TS_SYNTAX_ERROR_CODES`), as opposed to its binder or checker, which
			 * report a grammar error such as a repeated label (TS1114) with the other
			 * checker errors. A TSRX error is one unless it's a checker error
			 * (`CHECKER_LEVEL_ERRORS`).
			 * @param {unknown} error
			 */
			#isSyntaxError(error) {
				if (checker_errors_thrown.has(/** @type {object} */ (error))) return false;
				const code = /** @type {{ code?: unknown }} */ (error)?.code;
				if (typeof code !== 'string') return true;
				if (/^TS\d/.test(code)) return SYNTAX_ERROR_CODES.has(code);
				return !CHECKER_LEVEL_CODES.has(code);
			}

			/**
			 * When the generic arrow function `arrow`, whose errors are held, throws,
			 * stop holding them, and keep the held errors that come before, as
			 * `#abandonHeldErrors` does, before acorn-typescript abandons the arrow
			 * function.
			 * @param {GenericArrowFunction} arrow
			 * @param {unknown} thrown
			 */
			#abandonReservedArrow(arrow, thrown) {
				this.parseEffects?.willSet(arrow, 'reserved');
				arrow.reserved = null;
				this.parseEffects?.willSet(this.#hold, 'held');
				this.#hold.held = arrow.outerHeld;
				this.#abandonHeldErrors(arrow.held, thrown, true);
			}

			/**
			 * Report the errors that `#holdingErrors` held, by position: while
			 * checker errors are held, hold them there, and otherwise a strict parse
			 * throws the first, and a collecting one records them.
			 * @param {CompileError[]} held
			 */
			#releaseErrors(held) {
				const sorted = held.slice().sort(compare_errors);
				// A syntax error held for its position (`held_syntax_errors`), which
				// TypeScript reports before the checker errors: a strict parse throws
				// it first, rather than hold it among them, and a collecting one
				// records the syntax errors first.
				const syntax_error = this.#collect
					? undefined
					: sorted.find((error) => held_syntax_errors.has(error));
				if (syntax_error) this.#throwHeldError(syntax_error);
				const ordered = this.#collect
					? [
							...sorted.filter((error) => held_syntax_errors.has(error)),
							...sorted.filter((error) => !held_syntax_errors.has(error)),
						]
					: sorted;
				for (const error of ordered) {
					const outer = this.#hold.held;
					const errors = outer ?? (this.#collect ? this.#errors : undefined);
					if (!errors) this.#throwHeldError(error);
					if (errors.some((other) => other.pos === error.pos && other.message === error.message)) {
						continue;
					}
					// Recorded where acorn-typescript's undo log drops it with an
					// abandoned parse, unless it's recorded outside it when not held.
					if (outer || !unlogged_errors.has(error)) this.parseEffects?.willAppend(errors);
					errors.push(error);
				}
			}

			/**
			 * Throw `error`, a held error, as a strict parse throws it when it doesn't
			 * hold it: with acorn's `raise`, or as it is.
			 * @param {CompileError} error
			 * @returns {never}
			 */
			#throwHeldError(error) {
				const checker = !held_syntax_errors.has(error);
				if (raised_errors.has(error)) {
					try {
						this.#throwError(error.pos ?? 0, { code: error.code, message: error.message });
					} catch (thrown) {
						if (checker) checker_errors_thrown.add(/** @type {object} */ (thrown));
						throw thrown;
					}
				}
				error.type = 'fatal';
				if (checker) checker_errors_thrown.add(error);
				throw error;
			}

			/**
			 * Whether a class `static` block starts here after modifiers, or after the
			 * decorators just read (`decorated`), which are TypeScript's checker
			 * errors (see `parseClassElement`).
			 * @param {boolean} decorated
			 */
			#startsStaticBlockWithModifiers(decorated) {
				if (!decorated && !CLASS_ELEMENT_MODIFIERS.includes(/** @type {string} */ (this.value))) {
					return false;
				}
				return this.#asCollecting(() => {
					const errors = this.#errors;
					const errors_length = errors?.length ?? 0;
					try {
						return this.tsLookAhead(() => {
							const start = this.start;
							this.tsParseModifiers({
								modified: {},
								allowedModifiers: CLASS_ELEMENT_MODIFIERS,
								disallowedModifiers: ['in', 'out'],
								stopOnStartOfClassStaticBlock: true,
							});
							return this.tsIsStartOfStaticBlocks() && (decorated || this.start !== start);
						});
					} catch {
						return false;
					} finally {
						if (errors) errors.length = errors_length;
					}
				});
			}

			/**
			 * TypeScript's parser reads the parameters after an arrow function's rest
			 * parameter, `(...a, b) => 1`, and its checker reports TS1014. acorn's
			 * `parseParenAndDistinguishExpression` ends a parenthesized list at its
			 * rest element: it raises `Comma is not permitted after the rest element`
			 * at a comma after it and expects the `)`. A function's parameters, and
			 * an async arrow function's, which are a call's arguments, go on (see
			 * `#parseBindingListPastRestElement`).
			 *
			 * When collecting, at that comma in a list that can be an arrow function's
			 * parameters, where the rest of the list reads as parameters and `=>`
			 * follows it, record the error at the comma and read the items after it,
			 * as `#parseBindingListPastRestElement` does, for `parseParenArrowList` to
			 * add them to the parameters (#727). Otherwise the error is thrown, as
			 * before. It's raised in a strict parse.
			 * @param {number} position Where TypeScript reports the error
			 * @param {ReportedError} error TypeScript's error (see `#restElementCommaError`)
			 * @returns {boolean} Whether the items were read, and parsing goes on
			 */
			#readArrowParametersPastRestElement(position, error) {
				const list = this.#arrowParameterList;
				if (
					list === null ||
					list.depth !== 0 ||
					!this.#readsAsArrowParameters(() => {
						this.next();
						this.parseBindingList(tt.parenR, false, true, false);
						return true;
					})
				) {
					return false;
				}
				this.#recordCheckerLevelError(position, position + 1, error);
				const refDestructuringErrors = new /** @type {new () => Parse.DestructuringErrors} */ (
					/** @type {unknown} */ (DestructuringErrors)
				)();
				/** @type {AST.Expression[]} */
				const items = [];
				while (this.eat(tt.comma) && this.type !== tt.parenR) {
					if (this.type === tt.ellipsis) {
						// TypeScript reports only the first rest parameter that isn't last.
						items.push(
							/** @type {AST.Expression} */ (this.parseParenItem(this.parseRestBinding())),
						);
					} else {
						items.push(this.parseMaybeAssign(false, refDestructuringErrors, this.parseParenItem));
					}
				}
				list.pastRest = { items, refDestructuringErrors };
				return true;
			}

			/**
			 * A parameter property that `#parseArrowParameterProperty` reads holds
			 * its parameter as an expression: make that a pattern, as for any other
			 * parameter of the arrow function. One that `parseBindingList` reads for
			 * a generic async arrow function holds a pattern already.
			 * UPSTREAM(sveltejs/acorn-typescript#136)
			 *
			 * A type assertion in the head of a `for…in` or `for…of` loop,
			 * `for ((a as T) of x)` or `for ([a!] of x)`, is an assignment target,
			 * which TypeScript accepts. acorn converts the head with `isBinding:
			 * false`, and acorn-typescript raised `Unexpected type cast in parameter
			 * position.` for an assertion then. The code comes from @babel/parser,
			 * whose flag means the opposite: it raises for an arrow function's
			 * parameters, which acorn converts with `isBinding: true`, as
			 * acorn-typescript does an assignment target. Convert the assertion's
			 * expression as acorn-typescript does for an assignment target, without
			 * the error, and keep the assertion where it keeps it. `checkLValPattern`
			 * rejects an assertion in an arrow function's parameters (#706).
			 * UPSTREAM(sveltejs/acorn-typescript#148): remove once a release includes the fix
			 * @type {Parse.Parser['toAssignable']}
			 */
			toAssignable(node, isBinding, refDestructuringErrors, preserveTypeScriptWrapper) {
				if (node?.type === 'SpreadElement' && this.#toRestElementWithDefault(node, isBinding)) {
					return /** @type {AST.Pattern} */ (/** @type {unknown} */ (node));
				}
				if (!isBinding && node && TYPE_ASSERTIONS.has(node.type)) {
					const assertion = /** @type {AST.Node & { expression: AST.Node }} */ (
						/** @type {unknown} */ (node)
					);
					const expression = this.toAssignable(
						assertion.expression,
						isBinding,
						refDestructuringErrors,
						preserveTypeScriptWrapper,
					);
					if (!preserveTypeScriptWrapper) return expression;
					assertion.expression = /** @type {AST.Node} */ (expression);
					return /** @type {AST.Pattern} */ (/** @type {unknown} */ (node));
				}
				if (node?.type !== 'TSParameterProperty') {
					const literal = node?.type === 'ArrayExpression' || node?.type === 'ObjectExpression';
					const pattern = super.toAssignable(
						node,
						isBinding,
						refDestructuringErrors,
						preserveTypeScriptWrapper,
					);
					if (
						literal &&
						this.#collect &&
						(pattern.type === 'ArrayPattern' || pattern.type === 'ObjectPattern')
					) {
						this.#reportRestElementsNotLast(pattern);
					}
					return pattern;
				}
				let parameter = /** @type {AST.Node} */ (/** @type {unknown} */ (node.parameter));
				if (/** @type {string} */ (parameter.type) === 'TSTypeCastExpression') {
					parameter = this.typeCastToParameter(parameter);
				}
				node.parameter = /** @type {AST.TSParameterProperty['parameter']} */ (
					/** @type {unknown} */ (this.toAssignable(parameter, isBinding, refDestructuringErrors))
				);
				return /** @type {AST.Pattern} */ (/** @type {unknown} */ (node));
			}

			// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
			/**
			 * An array or object literal that becomes a destructuring pattern
			 * (`[...a = 1] = b`, `({ ...a = 1 } = b)`) holds a rest element's
			 * default as the spread's argument, an assignment. acorn raised `Rest
			 * elements cannot have a default value` at the assignment when making it
			 * the rest element. TypeScript's parser reads it, and its checker reports
			 * TS1186 at the `=`: record that there when collecting, while a strict
			 * parse throws it. Make the spread the rest element, with the assignment
			 * as an `AssignmentPattern`, as acorn does without the error. A
			 * parenthesized assignment, `...(a = 1)`, isn't a default.
			 * @param {AST.SpreadElement} spread
			 * @param {boolean | undefined} isBinding
			 * @returns {boolean} Whether the spread had a default and is converted
			 */
			#toRestElementWithDefault(spread, isBinding) {
				const argument = spread.argument;
				if (/** @type {string} */ (argument.type) === 'AssignmentPattern') {
					// A rest parameter's default, which `#readRestParameterDefault` or
					// `parseSubscriptAsyncArrow` read, and `parseFunctionBody` reports.
					/** @type {AST.Node} */ (spread).type = 'RestElement';
					return true;
				}
				if (
					argument.type !== 'AssignmentExpression' ||
					argument.operator !== '=' ||
					argument.metadata?.parenthesized
				) {
					return false;
				}
				// The `=`, past any comments and the `)` of a parenthesized target.
				let position = /** @type {number} */ (argument.left.end);
				for (;;) {
					position = skip_space_and_comments_from(this.input, position);
					if (this.input.charCodeAt(position) !== CharCode.closeParen) break;
					position++;
				}
				this.#raiseCheckerError(position, TS_ERRORS.REST_ELEMENT_INITIALIZER);
				/** @type {AST.Node} */ (spread).type = 'RestElement';
				spread.argument = /** @type {AST.Expression} */ (
					/** @type {unknown} */ (this.toAssignable(argument, isBinding))
				);
				return true;
			}

			/**
			 * acorn-typescript unwraps TS expression wrappers in checkLValSimple,
			 * which is only right for simple targets (`[b as any] = arr`). A wrapped
			 * destructuring pattern (`[{ a } as T] = arr`) reaches checkLValPattern
			 * still wrapped — toAssignableList ignores return values, so the wrapper
			 * survives conversion — and would fall through to checkLValSimple's
			 * "Assigning to rvalue". Unwrap here so wrapped patterns take the
			 * pattern lane.
			 *
			 * A binding is different: TypeScript's parser doesn't read a type
			 * assertion as an arrow function's parameter (`(x as number) => x`,
			 * `(x!) => x`, `async ([a satisfies number]) => a`), so it's a syntax
			 * error there (TS1005). acorn reads the parameters as expressions, and
			 * acorn-typescript's `toAssignable` accepted a type assertion in them where
			 * @babel/parser reports it, so the parameter kept the assertion. Raise
			 * @babel/parser's error at the assertion, in every mode. A binding type
			 * tells a parameter from an assignment target: acorn-typescript's
			 * `toAssignable` gets `isBinding` for an assignment target too.
			 *
			 * @type {Parse.Parser['checkLValPattern']}
			 */
			checkLValPattern(expr, bindingType, checkClashes) {
				let node = expr;
				while (
					node.type === 'TSNonNullExpression' ||
					node.type === 'TSAsExpression' ||
					node.type === 'TSSatisfiesExpression' ||
					node.type === 'TSTypeAssertion'
				) {
					if (bindingType !== undefined && bindingType !== BINDING_TYPES.BIND_NONE) {
						// UPSTREAM(sveltejs/acorn-typescript#142): remove once a release includes the fix
						this.raise(/** @type {number} */ (node.start), TS_ERRORS.TYPE_CAST_IN_PARAMETER);
					}
					node = /** @type {AST.Node} */ (
						/** @type {{ expression: AST.Node }} */ (/** @type {unknown} */ (node)).expression
					);
				}
				return super.checkLValPattern(node, bindingType, checkClashes);
			}

			/**
			 * Override checkLocalExport to check all scopes in the scope stack.
			 * This is needed because submodules create nested scopes, but exports
			 * from within submodules should still be valid if the identifier is
			 * declared in the submodule scope (not just the top-level module scope).
			 * In a namespace or module body, a name that isn't declared yet is
			 * checked again when the body ends (see `tsParseModuleBlock`).
			 * @type {Parse.Parser['checkLocalExport']}
			 */
			checkLocalExport(id) {
				if (this.#isExportDeclared(id.name)) return;
				const body = this.#moduleBodyExports.at(-1);
				if (body && body.depth === this.scopeStack.length - 1) {
					body.scope = this.currentScope();
					body.ids.push(id);
					return;
				}
				// Not found in any scope, add to undefinedExports for later error
				this.undefinedExports[id.name] = id;
			}

			/**
			 * Whether an export specifier can name `name` here: an import, or a name
			 * declared in a scope on the stack or in `body`, a namespace or module
			 * body that has ended.
			 * @param {string} name
			 * @param {Parse.Scope | null} [body]
			 */
			#isExportDeclared(name, body = null) {
				if (this.hasImport(name)) return true;
				if (body && this.#scopeDeclaredNames(body).has(name)) return true;
				for (let i = this.scopeStack.length - 1; i >= 0; i--) {
					if (this.#scopeDeclaredNames(this.scopeStack[i]).has(name)) return true;
				}
				return false;
			}

			/**
			 * The `{ … }` body of a namespace or module. An export list in it can
			 * name a declaration that comes later in the body, as in TypeScript, so
			 * a name that `checkLocalExport` can't see yet is checked again when the
			 * body ends. acorn-typescript leaves the body's scope with acorn's own
			 * `exitScope`, past any override, so the check is made here. A name still
			 * not declared is checked again at the end of the enclosing body, if
			 * there is one, whose later declarations it can name too. Otherwise it's
			 * recorded as undefined, and acorn reports it at the end of the program,
			 * at the specifier.
			 * @type {Parse.Parser['tsParseModuleBlock']}
			 */
			tsParseModuleBlock() {
				// TypeScript's parser expects the body's `{` (TS1005 `'{' expected.`),
				// where acorn reported `Unexpected token`.
				if (this.type !== tt.braceL) this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('{'));
				// See `parseTopLevel`.
				this.#moduleBodyRead = true;
				/** @type {ModuleBodyExports} */
				const body = { depth: this.scopeStack.length, scope: null, ids: [] };
				this.#moduleBodyExports.push(body);
				let block;
				try {
					block = super.tsParseModuleBlock();
				} finally {
					this.#moduleBodyExports.pop();
				}
				const outer = this.#moduleBodyExports.at(-1);
				for (const id of body.ids) {
					if (this.#isExportDeclared(id.name, body.scope)) continue;
					if (outer) {
						outer.scope ??= this.scopeStack[outer.depth];
						outer.ids.push(id);
					} else {
						this.undefinedExports[id.name] = id;
					}
				}
				return block;
			}

			/**
			 * The names declared in `scope`, as a cached Set: acorn's `lexical` and
			 * `var` names, and the ones acorn-typescript keeps apart, in `types`
			 * (type aliases and interfaces) and `exportOnlyBindings` (namespaces and
			 * top-level ambient functions). An export specifier can name any of them,
			 * as acorn-typescript's own `checkLocalExport` allows. Names are appended
			 * to these arrays as they are declared, so syncing from the last-seen
			 * lengths keeps the Set current.
			 *
			 * @param {Parse.Scope} scope
			 * @returns {Set<string>}
			 */
			#scopeDeclaredNames(scope) {
				let cached = this.#localExportNamesByScope.get(scope);
				if (!cached) {
					cached = { names: new Set(), lengths: [0, 0, 0, 0] };
					this.#localExportNamesByScope.set(scope, cached);
				}
				const lists = [scope.lexical, scope.var, scope.types, scope.exportOnlyBindings];
				for (let list = 0; list < lists.length; list++) {
					const declared = lists[list];
					for (let i = cached.lengths[list]; i < declared.length; i++) {
						cached.names.add(declared[i]);
					}
					cached.lengths[list] = declared.length;
				}
				return cached.names;
			}

			/** @type {Parse.Parser['parseForStatement']} */
			parseForStatement(node) {
				const directive = this.#readingForDirective;
				if (directive) {
					this.#readingForDirective = false;
					this.#forDirectiveLoops.add(node);
				}
				this.next();
				let awaitAt =
					this.options.ecmaVersion >= 9 && this.canAwait && this.eatContextual('await')
						? this.lastTokStart
						: -1;
				this.labels.push({ kind: 'loop' });
				if (directive) this.#forDirectiveLabels.add(this.labels[this.labels.length - 1]);
				this.enterScope(0);
				this.expect(tt.parenL);

				if (this.type === tt.semi) {
					if (awaitAt > -1) this.unexpected(awaitAt);
					return this.parseFor(node, null);
				}

				// @ts-ignore — acorn internal: isLet accepts 0 args at runtime
				let isLet = this.isLet();
				// TypeScript's parser reads `let` as a declaration list wherever it
				// starts a `for` head, where acorn reads `let.a` or `let;` as an
				// expression.
				const bare_let = !isLet && this.isContextual('let');
				if (this.type === tt._var || this.type === tt._const || isLet || bare_let) {
					let init = /** @type {AST.VariableDeclaration} */ (this.startNode()),
						kind =
							isLet || bare_let
								? 'let'
								: /** @type {AST.VariableDeclaration['kind']} */ (this.value);
					if (this.#isEmptyForDeclarationList()) {
						// As `parseVarStatement` does for a statement (TS1123). The loop takes
						// the empty list as its one declaration.
						this.#parseEmptyDeclarationList(init, kind);
					} else if (bare_let) {
						// TypeScript's parser error where no declarator follows (#963).
						this.raise(this.lookahead().start, TS_ERRORS.VARIABLE_DECLARATION_EXPECTED);
					} else {
						this.next();
						this.parseVar(init, true, kind);
					}
					this.finishNode(init, 'VariableDeclaration');
					return this.parseForAfterInitWithIndex(
						/** @type {AST.ForInStatement | AST.ForOfStatement} */ (node),
						init,
						awaitAt,
					);
				}

				// Handle other cases like using declarations if they exist
				let isForOf = false;
				let usingKind =
					this.isUsing && this.isUsing(true)
						? 'using'
						: this.isAwaitUsing && this.isAwaitUsing(true)
							? 'await using'
							: null;
				if (usingKind) {
					let init = /** @type {AST.VariableDeclaration} */ (this.startNode());
					this.next();
					if (usingKind === 'await using') {
						if (!this.canAwait) {
							this.raise(this.start, TS_ERRORS.AWAIT_USING_OUTSIDE_ASYNC);
						}
						this.next();
					}
					const read = () => {
						this.parseVar(init, true, usingKind);
						this.finishNode(init, 'VariableDeclaration');
						this.#reportForInUsing(init);
					};
					if (this.type !== tt.braceL) {
						read();
					} else {
						// With a binding pattern first, its errors are held until the
						// declaration list ends, as in a statement (see `parseStatement`):
						// TypeScript's checker reports the declaration before `in` (TS1493,
						// TS1494) before TS1492 at the pattern (see `parseVarId`), and a
						// syntax error after the list alone.
						/** @type {CompileError[]} */
						const held = [];
						this.#holdingErrors(held, () => {
							read();
							if (
								awaitAt === -1 &&
								this.type !== tt.semi &&
								this.type !== tt._in &&
								!this.isContextual('of')
							) {
								// What `parseFor` throws.
								this.expect(tt.semi);
							}
						});
						this.#releaseUsingErrors(held);
					}
					return this.parseForAfterInitWithIndex(
						/** @type {AST.ForInStatement | AST.ForOfStatement} */ (node),
						init,
						awaitAt,
					);
				}

				let containsEsc = this.containsEsc;
				let refDestructuringErrors = new /** @type {new () => Parse.DestructuringErrors} */ (
					/** @type {unknown} */ (DestructuringErrors)
				)();
				let initPos = this.start;
				let init_expr =
					awaitAt > -1
						? this.parseExprSubscripts(refDestructuringErrors, 'await')
						: this.parseExpression(true, refDestructuringErrors);
				// UPSTREAM(sveltejs/acorn-typescript#157): remove once a release includes the fix
				// A `for await` head is a left-hand-side expression, which acorn reads
				// with `parseExprSubscripts`, but acorn-typescript reads `as` and
				// `satisfies` only in `parseExprOp`. TypeScript reads the head as an
				// expression, so `for await (a as T of x)` is a loop over an assertion,
				// as `for (a as T of x)` is.
				if (
					awaitAt > -1 &&
					!this.hasPrecedingLineBreak() &&
					(this.isContextual('as') || this.isContextual('satisfies'))
				) {
					init_expr = this.parseExprOp(
						init_expr,
						/** @type {number} */ (init_expr.start),
						/** @type {AST.NodeWithLocation} */ (init_expr).loc.start,
						-1,
						'await',
					);
				}

				if (
					this.type === tt._in ||
					(isForOf = this.options.ecmaVersion >= 6 && this.isContextual('of'))
				) {
					if (awaitAt > -1) {
						// implies `ecmaVersion >= 9`
						if (this.type === tt._in) this.unexpected(awaitAt);
						/** @type {AST.ForOfStatement} */ (node).await = true;
					} else if (isForOf && this.options.ecmaVersion >= 8) {
						if (
							init_expr.start === initPos &&
							!containsEsc &&
							init_expr.type === 'Identifier' &&
							init_expr.name === 'async'
						)
							this.unexpected();
						else if (this.options.ecmaVersion >= 9)
							/** @type {AST.ForOfStatement} */ (node).await = false;
					}
					// Keep a type assertion, and the parentheses around it, as for an
					// assignment target (see `toAssignable`).
					const init = this.toAssignable(init_expr, false, refDestructuringErrors, true);
					this.checkLValPattern(init);
					return this.parseForInWithIndex(
						/** @type {AST.ForInStatement | AST.ForOfStatement} */ (node),
						init,
					);
				} else {
					this.checkExpressionErrors(refDestructuringErrors, true);
				}

				if (awaitAt > -1) this.unexpected(awaitAt);
				return this.parseFor(node, init_expr);
			}

			/**
			 * A `using` or `await using` declaration before `in`, which TypeScript's
			 * checker reports on the declaration, TS1493 or TS1494
			 * (`checkGrammarForInOrForOfStatement`): a strict parse throws it, and a
			 * collecting one records it and reads on. acorn raised it at `in`, so a
			 * collecting parse stopped there.
			 * @param {AST.VariableDeclaration} init
			 */
			#reportForInUsing(init) {
				if (this.type !== tt._in || init.declarations.length !== 1 || init.declarations[0].init) {
					return;
				}
				this.#recordCheckerLevelError(
					/** @type {number} */ (init.start),
					/** @type {number} */ (init.end),
					init.kind === 'using' ? TS_ERRORS.FOR_IN_USING : TS_ERRORS.FOR_IN_AWAIT_USING,
				);
			}

			/** @type {Parse.Parser['parseForAfterInitWithIndex']} */
			parseForAfterInitWithIndex(node, init, awaitAt) {
				if (
					(this.type === tt._in || (this.options.ecmaVersion >= 6 && this.isContextual('of'))) &&
					// When collecting, a declaration list can be empty (`parseForStatement`).
					init.declarations.length <= 1
				) {
					// Like Acorn's `parseForAfterInit`, which this replaces (a `using`
					// declaration before `in` is reported in `parseForStatement`).
					if (this.options.ecmaVersion >= 9) {
						if (this.type === tt._in) {
							if (awaitAt > -1) {
								this.unexpected(awaitAt);
							}
						} else {
							/** @type {AST.ForOfStatement} */ (node).await = awaitAt > -1;
						}
					}
					return this.parseForInWithIndex(
						/** @type {AST.ForInStatement | AST.ForOfStatement} */ (node),
						init,
					);
				}
				if (awaitAt > -1) {
					this.unexpected(awaitAt);
				}
				return this.parseFor(node, init);
			}

			/** @type {Parse.Parser['parseForInWithIndex']} */
			parseForInWithIndex(node, init) {
				const isForIn = this.type === tt._in;
				this.next();

				if (
					init.type === 'VariableDeclaration' &&
					init.declarations[0]?.init != null &&
					(!isForIn ||
						this.options.ecmaVersion < 8 ||
						this.strict ||
						init.kind !== 'var' ||
						init.declarations[0].id.type !== 'Identifier')
				) {
					this.raise(
						/** @type {AST.NodeWithLocation} */ (init).start,
						isForIn ? TS_ERRORS.FOR_IN_INITIALIZER : TS_ERRORS.FOR_OF_INITIALIZER,
					);
				}

				node.left = init;
				node.right = isForIn ? this.parseExpression() : this.parseMaybeAssign();

				// `@for`'s `index` and `key` clauses. A regular `for…of` has none, and
				// TypeScript reports the `;` as `')' expected.` (TS1005).
				if (!isForIn && this.type === tt.semi && !this.#forDirectiveLoops.has(node)) {
					this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED(')'));
				}
				if (!isForIn && this.type === tt.semi) {
					this.next(); // consume ';'

					if (this.isContextual('index')) {
						this.next(); // consume 'index'
						/** @type {AST.ForOfStatement} */ (node).index = /** @type {AST.Identifier} */ (
							this.parseExpression()
						);
						if (
							/** @type {AST.Identifier} */ (/** @type {AST.ForOfStatement} */ (node).index)
								.type !== 'Identifier'
						) {
							this.raise(this.start, TSRX_ERRORS.FOR_INDEX_NAME_EXPECTED);
						}
						this.eat(tt.semi);
					}

					if (this.isContextual('key')) {
						this.next(); // consume 'key'
						this.#readLessThanAsTagStart();
						/** @type {AST.ForOfStatement} */ (node).key = this.parseExpression();
					}

					if (this.isContextual('index')) {
						this.raise(this.start, TSRX_ERRORS.FOR_INDEX_AFTER_KEY);
					}
				} else if (!isForIn) {
					// Set index to null for standard for-of loops
					/** @type {AST.ForOfStatement} */ (node).index = null;
				}

				this.expect(tt.parenR);
				// A `@for`'s body is past its header. A loop in a directive's header,
				// in a function there (`@if (xs.some((x) => { for (const y of x) … }))`),
				// is code in that header, and so is its body.
				const directive_body = this.#forDirectiveLoops.has(node);
				const previous_reading_header = this.#readingJSXControlFlowHeader;
				if (directive_body) this.#readingJSXControlFlowHeader = false;
				try {
					node.body = /** @type {AST.BlockStatement} */ (this.parseStatement('for'));
				} finally {
					this.#readingJSXControlFlowHeader = previous_reading_header;
				}
				this.exitScope();
				this.labels.pop();
				return this.finishNode(node, isForIn ? 'ForInStatement' : 'ForOfStatement');
			}

			/**
			 * acorn-typescript eats the optional `?` of a class member here; the
			 * token read right after it is the `<` of `m?<T>()`, never a JSX tag.
			 * Neither is a `<` right after the name that starts the next line
			 * (`m\n<T>() {}`).
			 *
			 * @type {Parse.Parser['parsePostMemberNameModifiers']}
			 */
			parsePostMemberNameModifiers(methodOrProp) {
				this.#readTagStartAsTypeParameterStart();
				this.#afterOptionalMemberName = this.type === tt.question;
				super.parsePostMemberNameModifiers(methodOrProp);
			}

			/**
			 * @type {Parse.Parser['parseFunctionBody']}
			 */
			parseFunctionBody(node, isArrowFunction, isMethod, forInit, ...args) {
				this.#functionBodyDepth++;
				// A body isn't part of a list that can be an arrow function's parameters,
				// though an arrow function's is read before that list is done.
				const arrow_parameter_list = this.#arrowParameterList;
				this.#arrowParameterList = null;
				const outer_hold = this.#hold.held;
				/** @type {CompileError[] | null} */
				let arrow_held = null;
				/** @returns {AST.Node} */
				const read = () => {
					// Allow a `@{ … }` code block as the body of a function, method, or
					// arrow function, so components can be written as `function Something()
					// @{ … }`, `{ Render() @{ … } }`, or `const Something = () => @{ … }`.
					//
					// A return-type annotation sits between the params and the body
					// (`function f(): T @{ … }`). acorn-typescript parses it inside
					// `super.parseFunctionBody` and then demands a `{` block, so the `@{ … }`
					// would never be seen. Parse the return type here first (exactly as
					// acorn-typescript does) so `this.start` lands on the `@` that follows.
					if (!isArrowFunction && this.match(tt.colon)) {
						// Its errors come by position with the parameters' (see
						// `parseBindingList`).
						const held = function_parameter_errors.get(node.params);
						const outer_held = this.#hold.held;
						if (held) this.#setHeld(held);
						try {
							node.returnType = this.tsParseTypeOrTypePredicateAnnotation(tt.colon);
						} catch (error) {
							this.#hold.held = outer_held;
							// See `#holdingErrors`, without the TS7060 that a function without
							// an implementation never has.
							if (held) {
								this.#abandonHeldErrors(
									this.#hasNoImplementation(node.params)
										? this.#withoutUncheckedDefaults(held, node.params, null)
										: held,
									error,
								);
							}
							throw error;
						} finally {
							if (held) this.#setHeld(outer_held);
						}
					}
					const is_code_block = this.#isCodeBlockStart(this.start);
					if (isArrowFunction) {
						// A generic async arrow function's parameters' errors, in a strict
						// parse, come once it's read, by position with its body's, and not
						// after a syntax error in its body, which TypeScript reports alone,
						// as a collecting parse drops them with acorn-typescript's attempt at
						// it (#1264).
						arrow_held = this.#arrowParameterErrors(node);
						if (arrow_held) {
							for (const error of arrow_held) deferred_errors.add(error);
							this.#hold.held = arrow_held;
						}
						this.#reportRestParameterMistakes(/** @type {AST.ArrowFunctionExpression} */ (node));
						this.#reportOptionalPatternParameters(node);
					} else if (is_code_block || !this.#isBodilessSignature(args[0])) {
						const held = function_parameter_errors.get(node.params);
						if (held?.length) this.#releaseErrors(held);
						this.#reportOptionalPatternParameters(node);
					} else {
						// A signature without a body: `checkParams` doesn't check its
						// duplicate names (#1264), and a parameter's default is TS2371, as
						// in a function type (#964). TypeScript's checker checks the
						// defaults of an overload, to compare it with the implementation,
						// but not of an ambient function or an abstract method, which have
						// none (#1315).
						const held = function_parameter_errors.get(node.params) ?? [];
						const initializers = [
							...(this.#hasNoImplementation(node.params)
								? this.#withoutUncheckedDefaults(held, node.params, node.returnType)
								: held),
							...this.#signatureInitializerErrors(node.params),
						];
						if (!parameter_lists_with_clashes.has(node.params)) {
							this.#reportParameterList(node.params, initializers);
						} else if (initializers.length > 0) {
							this.#releaseErrors(initializers);
						}
					}
					if (is_code_block) {
						// As for a `{ … }` body, the parameters are declared before the body,
						// whose declarations share the function's scope, so a `let` or
						// `const` that redeclares a parameter is TS2300 (#964).
						this.checkParams(node, false);
						// As acorn does for a `{ … }` body, a `break` or `continue` in the
						// body can't reach a loop, `switch` or label outside the function.
						const outer_labels = this.labels;
						this.labels = [];
						/** @type {AST.JSXCodeBlock} */
						let body;
						try {
							body = this.#parseCodeBlock({ allowReturnStatements: true, functionBody: true });
						} finally {
							this.labels = outer_labels;
						}
						node.body = body;
						// A `@{ … }` body compiles to the function's body, so its leading
						// strings are its directive prologue, as acorn reads a `{ … }` body's.
						// A module is strict already, so `'use strict'` only matters with a
						// parameter list that isn't simple (TS1347).
						this.adaptDirectivePrologue(body.body);
						if (
							!this.isSimpleParamList(node.params) &&
							body.body.some(
								(statement) => /** @type {AST.Directive} */ (statement).directive === 'use strict',
							)
						) {
							this.raiseRecoverable(
								/** @type {number} */ (node.start),
								TS_ERRORS.USE_STRICT_NON_SIMPLE_PARAMETERS,
							);
						}
						this.exitScope();
						return node;
					}
					return super.parseFunctionBody(node, isArrowFunction, isMethod, forInit, ...args);
				};
				/** @type {AST.Node} */
				let result;
				try {
					result = read();
				} catch (error) {
					const held = /** @type {CompileError[] | null} */ (arrow_held);
					if (held) {
						this.#hold.held = outer_hold;
						this.#abandonHeldErrors(held, error, true);
					}
					throw error;
				} finally {
					this.#functionBodyDepth--;
					this.#arrowParameterList = arrow_parameter_list;
				}
				const held = /** @type {CompileError[] | null} */ (arrow_held);
				if (held) {
					this.#hold.held = outer_hold;
					for (const error of held) deferred_errors.delete(error);
					this.#releaseErrors(held);
				}
				return result;
			}

			/**
			 * The errors in a generic async arrow function's parameters in a strict
			 * parse, which `parseBindingList` recorded, and TS2369 for a parameter
			 * property modifier there, at the first modifier, which it reads without
			 * the error (see `parseFunctionBody`), or `null`. A collecting parse
			 * records them there, and other arrow functions' parameters report them
			 * when read (see `#parseArrowParameterProperty`).
			 * @param {AST.Function} node
			 * @returns {CompileError[] | null}
			 */
			#arrowParameterErrors(node) {
				if (this.#collect) return null;
				const recorded = generic_arrow_parameter_errors.get(node.params);
				/** @type {CompileError[]} */
				const errors = recorded ? [...recorded] : [];
				for (const param of node.params) {
					if (/** @type {AST.Node} */ (param).type !== 'TSParameterProperty') continue;
					const start = /** @type {number} */ (param.start);
					const target = /** @type {AST.TSParameterProperty} */ (/** @type {unknown} */ (param))
						.parameter;
					// TS1187 for a binding pattern first, at the same position, which
					// acorn-typescript records as it reads the parameter (#1264).
					if (
						!recorded &&
						target.type !== 'Identifier' &&
						!(target.type === 'AssignmentPattern' && target.left.type === 'Identifier')
					) {
						this.#report_recoverable_error_range(
							start,
							start + 1,
							TS_ERRORS.PATTERN_PARAMETER_PROPERTY,
							errors,
						);
						raised_errors.add(errors[errors.length - 1]);
					}
					this.#report_recoverable_error_range(
						start,
						start + 1,
						TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
						errors,
					);
					raised_errors.add(errors[errors.length - 1]);
				}
				return errors.length > 0 ? errors : null;
			}

			/**
			 * Raise TS1047 for an optional rest parameter of an arrow function, at its
			 * `?`, outside an ambient context, and TS1048 for one with a default, at
			 * its name (see `#readRestParameterDefault`), as `parseBindingListItem`
			 * does for other functions. An arrow function's parameters are read as
			 * expressions, which acorn-typescript never checked.
			 * @param {AST.ArrowFunctionExpression} node
			 */
			#reportRestParameterMistakes(node) {
				for (const param of node.params) {
					if (param.type !== 'RestElement') continue;
					const question = this.#restParameterQuestions.get(param);
					if (!this.isAmbientContext && question !== undefined) {
						this.raise(question, TS_ERRORS.OPTIONAL_REST_PARAMETER);
					} else if (
						!this.isAmbientContext &&
						/** @type {{ optional?: boolean }} */ (param).optional
					) {
						this.raise(
							skip_space_and_comments_from(this.input, /** @type {number} */ (param.argument.end)),
							TS_ERRORS.OPTIONAL_REST_PARAMETER,
						);
					}
					if (this.#isRestParameterWithDefault(param)) {
						this.raise(
							/** @type {number} */ (param.argument.start),
							TS_ERRORS.REST_PARAMETER_INITIALIZER,
						);
					}
				}
			}

			/**
			 * Whether acorn-typescript's `parseFunctionBody` finishes a function
			 * declaration or class method here as a signature without a body
			 * (`TSDeclareFunction`, `TSDeclareMethod`): its condition, without eating
			 * the `;`. Its `isLineTerminator` calls acorn's `canInsertSemicolon`, which
			 * `super` reaches too.
			 * @param {Parse.AcornTypeScriptFunctionBodyConfig | undefined} tsConfig
			 */
			#isBodilessSignature(tsConfig) {
				return (
					!!(tsConfig?.isFunctionDeclaration || tsConfig?.isClassMethod) &&
					this.type !== tt.braceL &&
					(this.type === tt.semi || super.canInsertSemicolon())
				);
			}

			/**
			 * Raise TS2463 for each optional binding pattern parameter of a function
			 * that has a body, outside an ambient context, with the message and
			 * position acorn-typescript gave it while reading the parameter (see
			 * `parseBindingListItem`). A signature without a body, such as an
			 * overload, may have one. An arrow function always has a body; its
			 * parameters are read as expressions, which acorn-typescript never
			 * checked.
			 * @param {AST.FunctionDeclaration | AST.FunctionExpression | AST.ArrowFunctionExpression} node
			 */
			#reportOptionalPatternParameters(node) {
				if (this.isAmbientContext) return;
				for (const item of node.params) {
					// When collecting, a parameter property can have a pattern (TS1187).
					const item_node = /** @type {AST.Node} */ (item);
					const param = /** @type {AST.Pattern} */ (
						item_node.type === 'TSParameterProperty' ? item_node.parameter : item
					);
					// A default comes after the `?` and the type annotation.
					const pattern = /** @type {AST.Pattern & { optional?: boolean }} */ (
						param.type === 'AssignmentPattern' ? param.left : param
					);
					if (
						pattern.optional &&
						(pattern.type === 'ObjectPattern' || pattern.type === 'ArrayPattern')
					) {
						this.raise(
							/** @type {number} */ (pattern.start),
							TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER,
						);
					}
				}
			}

			/**
			 * Parses `{ … }`, or a spread child `{...children}` like acorn-typescript
			 * does. Callers outside child position (attribute values, dynamic tag
			 * names) reject the `JSXSpreadChild`.
			 * @return {ESTreeJSX.JSXExpressionContainer | ESTreeJSX.JSXSpreadChild}
			 */
			jsx_parseExpressionContainer() {
				// Template child containers consume `}` after leaving container scope, so
				// the following sibling — which may be raw template text — tokenizes
				// normally (acorn already preserves whitespace in the surrounding
				// `tc_expr` context). Attribute-value and script-mode JSX containers keep
				// consuming `}` in scope: their following token is part of the tag or JS,
				// never template text.
				const consumeBraceAfterScope = this.#consumeContainerBraceAfterScope;
				this.#consumeContainerBraceAfterScope = false;
				let node = /** @type {ESTreeJSX.JSXExpressionContainer | ESTreeJSX.JSXSpreadChild} */ (
					this.startNode()
				);
				let is_spread = false;
				this.#jsxExpressionContainerDepth++;
				let pushed_context_baseline = false;
				// The stack depth with the container's `{` brace context on top, taken
				// before `next()` so the first expression token's own context pushes
				// (e.g. a fragment's `<` pushing its tag contexts) are not counted.
				// This is the depth the stack must return to when the container's
				// closing `}` is the current token.
				const container_context_depth = this.context.length;
				try {
					this.next();
					// A spread child, `{...children}`. The `...` pushes no token context,
					// so the baseline below still lands on the first expression token.
					is_spread = this.eat(tt.ellipsis);

					// Record the context-stack depth now that the first expression token
					// has been read. A control-flow directive parsed inside this
					// container must not strip anything below this floor (see
					// `#filterTemplateScriptContexts`).
					this.#expressionContainerContextBaselines.push(this.context.length);
					this.#expressionContainerPathBaselines.push({
						path: this.#path,
						length: this.#path.length,
					});
					pushed_context_baseline = true;

					node.expression =
						!is_spread && this.type === tt.braceR
							? this.jsx_parseEmptyExpression()
							: this.parseExpression();
					if (this.#allowExpressionContainerTrailingSemicolon && this.type === tt.semi) {
						if (this.#collect) {
							this.#report_recoverable_error(
								this.start,
								TSRX_ERRORS.TEMPLATE_EXPRESSION_TRAILING_SEMICOLON,
							);
						}
						this.next();
					}
					if (!consumeBraceAfterScope) {
						// A control-flow directive expression restores the context stack from
						// a snapshot taken inside this container
						// (`#parseTemplateControlFlowBlock`), so the container's closing `}`
						// — read while that stale snapshot was active — pops the wrong entry
						// and leaves stale contexts above the enclosing tag's contexts (the
						// directive's statement brace, or a wrapping fragment's child
						// context). Once the `}` has been read the stack must be back at one
						// below the container's depth (its own brace context popped); drop
						// anything above that so the token after `}` (e.g. the `>` finishing
						// the enclosing opening tag) tokenizes in the right context.
						if (this.type === tt.braceR) {
							this.#truncateContext(container_context_depth - 1);
						}
						this.#expectContainerClosingBrace();
					}
				} finally {
					this.#jsxExpressionContainerDepth--;
					if (pushed_context_baseline) {
						this.#expressionContainerContextBaselines.pop();
						this.#expressionContainerPathBaselines.pop();
					}
				}

				if (consumeBraceAfterScope) {
					this.#expectContainerClosingBrace();
				}

				return this.finishNode(node, is_spread ? 'JSXSpreadChild' : 'JSXExpressionContainer');
			}

			/**
			 * @type {Parse.Parser['jsx_parseEmptyExpression']}
			 */
			jsx_parseEmptyExpression() {
				// Override to properly handle the range for JSXEmptyExpression
				// The range should be from after { to before }
				const node = /** @type {ESTreeJSX.JSXEmptyExpression} */ (
					this.startNodeAt(this.lastTokEnd, this.lastTokEndLoc)
				);
				node.end = this.start;
				node.loc.end = this.startLoc;
				return this.finishNodeAt(node, 'JSXEmptyExpression', this.start, this.startLoc);
			}

			/**
			 * @type {Parse.Parser['jsx_parseTupleContainer']}
			 */
			jsx_parseTupleContainer() {
				const t = /** @type {ESTreeJSX.JSXExpressionContainer} */ (this.startNode());
				return (
					this.next(),
					(t.expression =
						this.type === tt.bracketR ? this.jsx_parseEmptyExpression() : this.parseExpression()),
					this.expect(tt.bracketR),
					this.finishNode(t, 'JSXExpressionContainer')
				);
			}

			/**
			 * @type {Parse.Parser['jsx_parseAttribute']}
			 */
			jsx_parseAttribute() {
				let node = /** @type {ESTreeJSX.JSXAttribute | ESTreeJSX.JSXSpreadAttribute} */ (
					this.startNode()
				);

				if (this.type === tt.braceL) {
					// Inside a native element `next()` would otherwise read whatever follows
					// the brace as raw template text, scanning (and counting line breaks) up
					// to the closing brace. An attribute brace is only ever followed by
					// JavaScript (a spread or a shorthand name), so suppress that one token
					// and let acorn's `skipSpace` handle any comments or Unicode whitespace
					// before it.
					this.#suppressTemplateRawTextToken = true;
					this.next();
					if (this.type === tt.ellipsis || this.lookahead().type === tt.ellipsis) {
						// The brace's context is on top
						const brace_context_depth = this.context.length;
						this.#suppressTemplateRawTextToken = true;
						this.expect(tt.ellipsis);
						/** @type {ESTreeJSX.JSXSpreadAttribute} */ (node).argument = this.#parseOpeningTagCode(
							() => this.parseMaybeAssign(),
						);
						// A control-flow directive in an element in the argument can leave
						// contexts above the brace's, as in a container (see
						// `jsx_parseExpressionContainer`). The `}` read pops the brace's.
						if (this.type === tt.braceR) {
							this.#truncateContext(brace_context_depth - 1);
						}
						this.#expectContainerClosingBrace();
						return this.finishNode(node, 'JSXSpreadAttribute');
					} else {
						if (!(this.type === tt.name || this.type.keyword || this.type === tstt.jsxName)) {
							this.unexpected();
						}
						const name_start = this.start;
						const name_start_loc = this.startLoc;
						const name_end = this.end;
						const name_end_loc = this.endLoc;
						const name_value = /** @type {string} */ (this.value);
						const id = /** @type {ESTreeJSX.JSXIdentifier} */ (
							this.startNodeAt(name_start, name_start_loc)
						);
						id.name = name_value;
						this.finishNodeAt(id, 'JSXIdentifier', name_end, name_end_loc);
						const name = /** @type {AST.Identifier} */ (
							this.startNodeAt(name_start, name_start_loc)
						);
						name.name = name_value;
						this.finishNodeAt(name, 'Identifier', name_end, name_end_loc);
						const expression = /** @type {ESTreeJSX.JSXExpressionContainer} */ (
							this.startNodeAt(
								/** @type {number} */ (node.start),
								/** @type {AST.NodeWithLocation} */ (node).loc.start,
							)
						);
						expression.expression = name;
						/** @type {ESTreeJSX.JSXAttribute} */ (node).name = id;
						/** @type {ESTreeJSX.JSXAttribute} */ (node).shorthand = true;
						this.next();
						this.#expectContainerClosingBrace();
						// The braces end at the `}`, after any comments before it (#592)
						/** @type {ESTreeJSX.JSXAttribute} */ (node).value = this.finishNodeAt(
							expression,
							'JSXExpressionContainer',
							this.lastTokEnd,
							this.lastTokEndLoc,
						);
						return this.finishNode(node, 'JSXAttribute');
					}
				}
				/** @type {ESTreeJSX.JSXAttribute} */ (node).name = this.jsx_parseNamespacedName();
				const value = /** @type {ESTreeJSX.JSXAttribute['value'] | null} */ (
					this.eat(tt.eq) ? this.jsx_parseAttributeValue() : null
				);
				/** @type {ESTreeJSX.JSXAttribute} */ (node).value = value;
				return this.finishNode(node, 'JSXAttribute');
			}

			/**
			 * @type {Parse.Parser['jsx_parseNamespacedName']}
			 */
			jsx_parseNamespacedName() {
				const base = this.jsx_parseIdentifier();
				if (!this.eat(tt.colon)) return base;
				const node = /** @type {ESTreeJSX.JSXNamespacedName} */ (
					this.startNodeAt(
						/** @type {AST.NodeWithLocation} */ (base).start,
						/** @type {AST.NodeWithLocation} */ (base).loc.start,
					)
				);
				node.namespace = base;
				node.name = this.jsx_parseIdentifier();
				return this.finishNode(node, 'JSXNamespacedName');
			}

			/**
			 * A JSX name: a tag's, an attribute's, or a part of a member or namespaced
			 * one. acorn-typescript reads identifier characters and `-` and stops at
			 * an escape, so `<Inn\u0065r />` read as the tag `Inn` with an attribute
			 * `\u0065r`, and `<Inn\u0065r></Inn\u0065r>` didn't parse. TypeScript
			 * reads the escape as part of the name, as in an identifier; so does
			 * this, and `jsx_parseIdentifier` reports it as TypeScript does. The name
			 * is the one the escapes spell.
			 * @type {Parse.Parser['jsx_readWord']}
			 */
			jsx_readWord() {
				const start = this.pos;
				let word = '';
				let chunk_start = this.pos;
				let first = true;
				while (this.pos < this.input.length) {
					const ch = this.fullCharCodeAtPos();
					if (is_identifier_char(ch, true) || ch === CharCode.hyphen) {
						this.pos += ch <= 0xffff ? 1 : 2;
					} else if (ch === CharCode.backslash) {
						// A name read so far ends before an escape that can't go on with
						// it, as TypeScript's does: its error (TS17021) is reported on the
						// name, and the escape's own error then on the next token.
						if (this.pos > start && !this.#escapeContinuesName(this.pos)) break;
						word += this.input.slice(chunk_start, this.pos);
						const escape_start = this.pos;
						if (this.input.charCodeAt(++this.pos) !== 117) {
							this.invalidStringToken(this.pos, 'Expecting Unicode escape sequence \\uXXXX');
						}
						++this.pos;
						const escaped = this.readCodePoint();
						if (!(first ? is_identifier_start : is_identifier_char)(escaped, true)) {
							this.invalidStringToken(escape_start, 'Invalid Unicode escape');
						}
						word += String.fromCodePoint(escaped);
						chunk_start = this.pos;
					} else {
						break;
					}
					first = false;
				}
				// acorn-typescript reads a name here only where acorn's tables say one
				// starts, so this has read at least one character; if not, its reader
				// does, rather than this one returning an empty name forever.
				if (this.pos === start) return super.jsx_readWord();
				return this.finishToken(tstt.jsxName, word + this.input.slice(chunk_start, this.pos));
			}

			/**
			 * Whether the escape at `index` is a well-formed one for a character an
			 * identifier can go on with.
			 * @param {number} index
			 */
			#escapeContinuesName(index) {
				const code = escaped_code_point_at(this.input, index);
				return code !== -1 && is_identifier_char(code, true);
			}

			/**
			 * A JSX name written with a Unicode escape (`<Inn\u0065r />`), which
			 * TypeScript reports as TS17021 on the name as it reads it
			 * (`parseIdentifierNameErrorOnUnicodeEscapeSequence`): a tag's or an
			 * attribute's name, or a part of a member or namespaced one. Not an
			 * attribute's unquoted value, nor a name a lookahead only tokenizes.
			 *
			 * A strict parse throws it as it reads it, as a syntax error, which
			 * TypeScript reports before the checker errors held around it (see
			 * `#holdingErrors`), unless the parse is a speculative one, which
			 * reports it once kept, or instead of what it throws (see `tryParse`),
			 * so that an abandoned attempt doesn't fail on it. A collecting or loose
			 * parse records it, once, and reads on with the name the escapes spell.
			 * @param {number} start
			 * @param {number} end
			 */
			#reportJSXNameEscape(start, end) {
				this.#reportJSXNameError(start, end, TS_ERRORS.JSX_NAME_UNICODE_ESCAPE);
			}

			/**
			 * A syntax error in a JSX name that TypeScript reads on after, reported
			 * as `#reportJSXNameEscape` describes: thrown by a strict parse, held by
			 * a speculative one, and recorded by a collecting one, which reads on.
			 * @param {number} start
			 * @param {number} end
			 * @param {Diagnostic} error
			 */
			#reportJSXNameError(start, end, error) {
				if (this.#collect) {
					// Where it's recorded, which a strict parse that reads ahead as a
					// collecting one (see `#asCollecting`) reports later.
					const errors = this.#hold.held ?? this.#errors;
					const count = errors?.length ?? 0;
					// Not raised: a strict parse that reads ahead throws it as it is once
					// read, which an attempt it's read in doesn't take for a sign that
					// the code isn't what it tried.
					this.#recordCheckerLevelError(start, end, error);
					if (errors && errors.length > count) held_syntax_errors.add(errors[errors.length - 1]);
					return;
				}
				if (this.parseEffects?.active) {
					/** @type {CompileError[]} */
					const recorded = [];
					this.#report_recoverable_error_range(start, end, error, recorded);
					raised_errors.add(recorded[0]);
					held_syntax_errors.add(recorded[0]);
					this.parseEffects.willAppend(this.#speculativeErrors);
					this.#speculativeErrors.push(recorded[0]);
					return;
				}
				this.#throwError(start, error);
			}

			/**
			 * @type {Parse.Parser['jsx_parseIdentifier']}
			 */
			jsx_parseIdentifier() {
				return this.#parseJSXIdentifier(null);
			}

			/**
			 * `jsx_parseIdentifier`, which calls `before_next`, when given, once the
			 * name is read and before the token after it is, so that an error
			 * reported there comes before the scanner's at that token.
			 * @param {(() => void) | null} before_next
			 * @returns {ESTreeJSX.JSXIdentifier}
			 */
			#parseJSXIdentifier(before_next) {
				const node = /** @type {ESTreeJSX.JSXIdentifier} */ (this.startNode());

				if (this.type === tt.name || this.type.keyword || this.type === tstt.jsxName) {
					node.name = /** @type {string} */ (this.value);
					if (this.input.slice(this.start, this.end).includes('\\')) {
						// A member's property is an identifier, which ends at a `-`, which
						// only a tag's or an attribute's name has.
						const after_dot =
							this.lastTokEnd - this.lastTokStart === 1 &&
							this.input.charCodeAt(this.lastTokStart) === CharCode.dot;
						const hyphen = after_dot ? this.input.indexOf('-', this.start) : -1;
						const end = hyphen !== -1 && hyphen < this.end ? hyphen : this.end;
						if (this.input.slice(this.start, end).includes('\\')) {
							this.#reportJSXNameEscape(this.start, end);
						}
					}
					before_next?.();
					this.next();
				} else {
					return super.jsx_parseIdentifier();
				}

				return this.finishNode(node, 'JSXIdentifier');
			}

			/**
			 * A dynamic tag name, `{ AssignmentExpression }`. A spread or an empty
			 * container is no expression, so it can't be read as a tag at all. Which
			 * expressions make a valid tag is checked once per element, at the
			 * opening tag (see `#reportInvalidDynamicTag`).
			 */
			#parseJSXDynamicElementName() {
				const container = this.jsx_parseExpressionContainer();
				if (
					container.type === 'JSXSpreadChild' ||
					container.expression.type === 'JSXEmptyExpression'
				) {
					this.raise(
						/** @type {number} */ (
							container.type === 'JSXSpreadChild'
								? container.start
								: (container.expression.start ?? container.start)
						),
						TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION,
					);
				}
				container.isDynamic = true;
				return container;
			}

			/**
			 * Report a dynamic tag expression that isn't an allowed form (see
			 * `find_invalid_dynamic_tag_part`) at its invalid part. The check doesn't
			 * change the parse: collecting records the error and goes on, and a
			 * strict parse throws it. The closing tag repeats the expression, so only
			 * the opening tag is checked.
			 * @param {ESTreeJSX.JSXExpressionContainer} name
			 */
			#reportInvalidDynamicTag(name) {
				const invalid = find_invalid_dynamic_tag_part(/** @type {AST.Node} */ (name.expression));
				if (!invalid) return;
				const node = /** @type {AST.Node & AST.NodeWithLocation} */ (invalid);
				this.#report_recoverable_error_range(
					node.metadata?.paren_start ?? node.start,
					end_after_parentheses(this.input, node),
					TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION,
				);
			}

			/**
			 * A part of a JSX member name after a `.`, which TypeScript reads as an
			 * identifier (`parseRightSideOfDot`), and which a `-` ends, where a tag's
			 * or an attribute's own name goes on. TypeScript then expects an
			 * attribute or the tag's end there: it reports TS1003 `Identifier
			 * expected.` at the `-` in an opening tag, and TS1005 `'>' expected.` in
			 * a closing one. acorn-typescript read `<X.A-b />` with the part `A-b`,
			 * which compiled to a tag that esbuild, oxc, Bun and vue-jsx-vapor
			 * reject, and SWC reads as `X.A - b`. It's reported as an escape in a
			 * name is (see `#reportJSXNameError`): a collecting parse records it and
			 * reads on with the part as written, which TypeScript then reports on the
			 * editor's code too. An escape before the `-` is TypeScript's TS17021
			 * first (see `jsx_parseIdentifier`).
			 * @param {boolean} closing Whether the name is a closing tag's
			 * @returns {ESTreeJSX.JSXIdentifier}
			 */
			#parseJSXMemberProperty(closing) {
				const start = this.start;
				const hyphen =
					this.type === tstt.jsxName ? this.input.slice(start, this.end).indexOf('-') : -1;
				if (hyphen === -1) return this.jsx_parseIdentifier();
				// On the token TypeScript reads there: `-`, or `--` or `-=`. It's
				// reported before the next token is read, which the scanner can fail
				// at (`<X.A-b # />`), as TypeScript reports it first.
				const at = start + hyphen;
				const after = this.input[at + 1];
				// The name ends at the `-` of a `-=`.
				const assignment = after === '=' && at + 1 === this.end;
				const property = this.#parseJSXIdentifier(() =>
					this.#reportJSXNameError(
						at,
						at + (after === '-' || after === '=' ? 2 : 1),
						closing ? TS_ERRORS.TOKEN_EXPECTED('>') : TS_ERRORS.IDENTIFIER_EXPECTED,
					),
				);
				// TypeScript skips the `-=` in an opening tag, where it reads
				// attributes, and reads on: so does a collecting parse, past the `=`.
				if (assignment && !closing && this.#collect && this.type === tt.eq) this.next();
				return property;
			}

			/**
			 * @type {Parse.Parser['jsx_parseElementName']}
			 */
			jsx_parseElementName() {
				if (this.type === tstt.jsxTagEnd) {
					return '';
				}
				// After `</`, not `<`.
				const closing =
					this.lastTokEnd - this.lastTokStart === 1 &&
					this.input.charCodeAt(this.lastTokStart) === CharCode.slash;

				if (this.type === tt.braceL) {
					return this.#parseJSXDynamicElementName();
				}

				let node = this.jsx_parseNamespacedName();

				if (node.type === 'JSXNamespacedName') {
					return node;
				}

				if (this.eat(tt.dot)) {
					let memberExpr = /** @type {ESTreeJSX.JSXMemberExpression} */ (
						this.startNodeAt(
							/** @type {AST.NodeWithLocation} */ (node).start,
							/** @type {AST.NodeWithLocation} */ (node).loc.start,
						)
					);
					memberExpr.object = node;
					memberExpr.property = this.#parseJSXMemberProperty(closing);
					memberExpr.computed = false;
					memberExpr = this.finishNode(memberExpr, 'JSXMemberExpression');
					while (this.eat(tt.dot)) {
						let newMemberExpr = /** @type {ESTreeJSX.JSXMemberExpression} */ (
							this.startNodeAt(
								/** @type {AST.NodeWithLocation} */ (memberExpr).start,
								/** @type {AST.NodeWithLocation} */ (memberExpr).loc.start,
							)
						);
						newMemberExpr.object = memberExpr;
						newMemberExpr.property = this.#parseJSXMemberProperty(closing);
						newMemberExpr.computed = false;
						memberExpr = this.finishNode(newMemberExpr, 'JSXMemberExpression');
					}
					return memberExpr;
				}
				return node;
			}

			/** @type {Parse.Parser['jsx_parseAttributeValue']} */
			jsx_parseAttributeValue() {
				switch (this.type) {
					case tt.braceL: {
						// The host element's `templateMode` is still `'script'` while its
						// opening tag parses, which would route JSX inside the value
						// container to the vanilla (non-TSRX) element parser. Clear the
						// opening node so the container parses exactly like a child-position
						// `{ … }` container — an inline template value must behave the same
						// as one assigned to a variable and passed by name.
						const opening_node = this.#openingNativeTemplateNode;
						this.#openingNativeTemplateNode = null;
						this.#jsxAttributeValueExpressionDepth++;
						try {
							const value = this.jsx_parseExpressionContainer();
							if (value.type === 'JSXSpreadChild') {
								this.raise(/** @type {number} */ (value.start), TSRX_ERRORS.ATTRIBUTE_VALUE_SPREAD);
							} else if (value.expression.type === 'JSXEmptyExpression') {
								// `a={}`, which TypeScript's checker reports at the braces.
								this.#raiseCheckerError(
									/** @type {number} */ (value.start),
									TS_ERRORS.JSX_ATTRIBUTE_EMPTY_EXPRESSION,
									/** @type {number} */ (value.end),
								);
							}
							return value;
						} finally {
							this.#jsxAttributeValueExpressionDepth--;
							this.#openingNativeTemplateNode = opening_node;
						}
					}
					case tstt.jsxTagStart:
						return this.#parseOpeningTagCode(() => {
							// The element's `<` pushed its contexts on the opening tag's, which
							// the tag goes on in after the element.
							this.#tagValueContextDepth = this.context.length - 2;
							try {
								return this.parseExprAtom();
							} finally {
								this.#tagValueContextDepth = -1;
							}
						});
					case tt.string:
						return this.parseExprAtom();
					default:
						this.raise(this.start, TS_ERRORS.JSX_ATTRIBUTE_VALUE);
				}
			}

			/**
			 * Parses code in an opening tag outside a `{ … }` container: a spread
			 * attribute's argument, whose first token is read, or an element that is an
			 * attribute value without braces (`<div a=<b>…</b> />`). While the tag is
			 * read, the element it opens is `#openingNativeTemplateNode`, still in
			 * script mode, so `jsx_parseElement` would hand an element in that code to
			 * acorn-typescript's JSX parser. Hide it and read the code as a container's
			 * (see `jsx_parseExpressionContainer`), as a braced value is read: its
			 * elements are template markup, and the code around them is not template
			 * text. The token after the code is read in the tag again.
			 * @template T
			 * @param {() => T} parse
			 * @returns {T}
			 */
			#parseOpeningTagCode(parse) {
				const opening_node = this.#openingNativeTemplateNode;
				this.#openingNativeTemplateNode = null;
				this.#jsxExpressionContainerDepth++;
				this.#expressionContainerContextBaselines.push(this.context.length);
				this.#expressionContainerPathBaselines.push({
					path: this.#path,
					length: this.#path.length,
				});
				try {
					return parse();
				} finally {
					this.#jsxExpressionContainerDepth--;
					this.#expressionContainerContextBaselines.pop();
					this.#expressionContainerPathBaselines.pop();
					this.#openingNativeTemplateNode = opening_node;
				}
			}

			/**
			 * `@try`/`@pending`/`@catch` blocks are template control-flow blocks like
			 * `@if`/`@for`/`@switch`: `return` is not allowed inside them. A `return`
			 * is only valid in the JS setup at the top of a `@{ … }` code block, never
			 * inside a `@`-directive block. Report any direct `return` with the same
			 * template-return diagnostic used elsewhere.
			 * @returns {AST.BlockStatement}
			 */
			#parseTemplateControlFlowReturnBlock(createNewLexicalScope = true) {
				const block = this.#parseTemplateControlFlowBlock(createNewLexicalScope);
				this.#report_invalid_template_return_statements(block.body);
				return block;
			}

			/**
			 * @type {Parse.Parser['parseTryStatement']}
			 */
			parseTryStatement(node) {
				if (this.#templateControlFlowTryDepth > 0) {
					this.#templateControlFlowTryDepth--;
					try {
						this.next();
						node.block = this.#parseTemplateControlFlowReturnBlock();
						node.handler = null;

						if (this.#eatJSXDirectiveClauseKeyword('pending')) {
							node.pendingKeyword = this.#lastClauseKeywordSpan;
							node.pending = this.#parseTemplateControlFlowReturnBlock();
						} else if (this.#isUnprefixedDirectiveClauseContinuation('pending', ['{'])) {
							this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED('pending', 'try'));
						} else {
							node.pending = null;
						}

						const clauseStart = this.start;
						const clauseStartLoc = this.startLoc;
						if (this.#eatJSXDirectiveClauseKeyword('catch')) {
							node.handlerKeyword = this.#lastClauseKeywordSpan;
							if (this.type === tt._catch || this.value === 'catch') {
								this.next();
							}
							const paramStart = skip_whitespace_from(this.input, this.start);
							if (this.input.charCodeAt(paramStart) === CharCode.openParen) {
								// Read as code, the `(` pushed its context. Drop it, or reading the
								// `(` again leaves a second one and a statement context under it.
								this.#truncateContext(this.context.length - this.#currentTokenContextCount());
								this.pos = paramStart;
								this.start = paramStart;
								this.startLoc = get_line_info(this, paramStart);
								this.curLine = this.startLoc.line;
								this.lineStart = paramStart - this.startLoc.column;
								this.#filterTemplateScriptContexts();
								if (this.curContext() !== b_stat) {
									this.context.push(b_stat);
								}
								this.exprAllowed = true;
								this.#suppressTemplateRawTextToken = true;
								try {
									this.nextToken();
								} finally {
									this.#suppressTemplateRawTextToken = false;
								}
							}
							const clause = /** @type {AST.CatchClause} */ (
								this.startNodeAt(clauseStart, clauseStartLoc)
							);
							const previous_reading_header = this.#readingJSXControlFlowHeader;
							this.#readingJSXControlFlowHeader = ++this.#controlFlowHeaders;
							try {
								if (this.eat(tt.parenL)) {
									const param = this.parseBindingAtom();
									const simple = param.type === 'Identifier';
									this.enterScope(simple ? SCOPE_SIMPLE_CATCH : 0);
									this.checkLValPattern(
										param,
										simple ? BINDING_TYPES.BIND_SIMPLE_CATCH : BINDING_TYPES.BIND_LEXICAL,
									);
									const type = this.tsTryParseTypeAnnotation();
									if (type) {
										param.typeAnnotation = type;
										this.resetEndLocation(param);
									}
									clause.param = param;

									if (this.eat(tt.comma)) {
										const reset_param = this.parseBindingAtom();
										this.checkLValSimple(reset_param, BINDING_TYPES.BIND_LEXICAL);
										const reset_type = this.tsTryParseTypeAnnotation();
										if (reset_type) {
											reset_param.typeAnnotation = reset_type;
											this.resetEndLocation(reset_param);
										}
										clause.resetParam = reset_param;
									} else {
										clause.resetParam = null;
									}

									this.expect(tt.parenR);
								} else {
									clause.param = null;
									clause.resetParam = null;
									this.enterScope(0);
								}
							} finally {
								this.#readingJSXControlFlowHeader = previous_reading_header;
							}
							clause.body = this.#parseTemplateControlFlowReturnBlock(false);
							this.exitScope();
							node.handler = this.finishNode(clause, 'CatchClause');
						} else if (this.#isUnprefixedDirectiveClauseContinuation('catch', ['{', '('])) {
							this.raise(this.start, TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED('catch', 'try'));
						}
						node.finalizer = null;

						if (!node.handler && !node.pending) {
							this.raise(
								/** @type {AST.NodeWithLocation} */ (node).start,
								TSRX_ERRORS.TRY_HANDLER_MISSING,
							);
						}
						return this.finishNode(node, 'TryStatement');
					} finally {
						this.#templateControlFlowTryDepth++;
					}
				}

				this.next();
				node.block = this.parseBlock();
				node.handler = null;

				if (this.value === 'pending') {
					// `@tsrx/ripple` compiles a `pending` block on a plain `try`; the JSX
					// targets report it at the keyword (see `createJsxTransform`).
					node.pendingKeyword = {
						start: this.start,
						end: this.end,
						loc: { start: this.startLoc, end: this.endLoc },
					};
					this.next();
					node.pending = this.parseBlock();
				} else {
					node.pending = null;
				}

				if (this.type === tt._catch) {
					const clause = /** @type {AST.CatchClause} */ (this.startNode());
					this.next();
					if (this.eat(tt.parenL)) {
						// Parse first param (error) manually to support optional second param (reset).
						// We can't use parseCatchClauseParam() because it eats the closing paren.
						const param = this.parseBindingAtom();
						const simple = param.type === 'Identifier';
						this.enterScope(simple ? SCOPE_SIMPLE_CATCH : 0);
						this.checkLValPattern(
							param,
							simple ? BINDING_TYPES.BIND_SIMPLE_CATCH : BINDING_TYPES.BIND_LEXICAL,
						);
						// acorn shares the clause's scope with its block: the names of the
						// parameter, which TypeScript reports a `let`, `const`, or `using`
						// declaration of in the block as TS2492 (see `#redeclarationError`).
						catch_parameter_names.set(this.currentScope(), [...this.currentScope().lexical]);
						const type = this.tsTryParseTypeAnnotation();
						if (type) {
							param.typeAnnotation = type;
							this.resetEndLocation(param);
						}
						clause.param = param;

						// Optional second parameter: reset function
						if (this.eat(tt.comma)) {
							const reset_param = this.parseBindingAtom();
							this.checkLValSimple(reset_param, BINDING_TYPES.BIND_LEXICAL);
							const reset_type = this.tsTryParseTypeAnnotation();
							if (reset_type) {
								reset_param.typeAnnotation = reset_type;
								this.resetEndLocation(reset_param);
							}
							clause.resetParam = reset_param;
						} else {
							clause.resetParam = null;
						}

						this.expect(tt.parenR);
					} else {
						clause.param = null;
						clause.resetParam = null;
						this.enterScope(0);
					}
					clause.body = this.parseBlock(false);
					this.exitScope();
					node.handler = this.finishNode(clause, 'CatchClause');
				}
				node.finalizer = this.eat(tt._finally) ? this.parseBlock() : null;

				if (!node.handler && !node.finalizer && !node.pending) {
					this.raise(
						/** @type {AST.NodeWithLocation} */ (node).start,
						TS_ERRORS.MISSING_CATCH_OR_FINALLY,
					);
				}
				return this.finishNode(node, 'TryStatement');
			}

			/**
			 * acorn-typescript's `jsx_readToken`, for the JSX that TSRX reads as
			 * script, such as an element in a dynamic tag's expression
			 * (`<{c ? <b>a</b> : 'i'} />`), with TSRX's rules for template text: a
			 * `>` is text (#711), and an element left open at the end of the input
			 * is TSRX1001. A `}` is TS1381, as TypeScript reports it (#964).
			 * @returns {void}
			 */
			#readScriptJSXToken() {
				let out = '';
				let chunk_start = this.pos;
				for (;;) {
					if (this.pos >= this.input.length) {
						// acorn reads the end of the input itself after this text.
						const name = this.#scriptJSXOpenNames.at(-1);
						const error = name === undefined ? null : TSRX_ERRORS.UNCLOSED_TAG(name);
						// Once, though acorn may read the text again.
						if (
							error &&
							!this.#errors?.some(
								(other) => other.pos === this.pos && other.message === error.message,
							)
						) {
							this.#report_broken_markup_error(this.pos, error);
						}
						if (this.pos === this.start) return this.finishToken(tt.eof);
						out += this.input.slice(chunk_start, this.pos);
						return this.finishToken(tstt.jsxText, out);
					}
					const ch = this.input.charCodeAt(this.pos);
					switch (ch) {
						case CharCode.lessThan:
						case CharCode.openBrace:
							if (this.pos === this.start) {
								if (ch === CharCode.lessThan && this.exprAllowed) {
									++this.pos;
									return this.finishToken(tstt.jsxTagStart);
								}
								return this.getTokenFromCode(ch);
							}
							out += this.input.slice(chunk_start, this.pos);
							return this.finishToken(tstt.jsxText, out);
						case CharCode.ampersand:
							out += this.input.slice(chunk_start, this.pos);
							out += this.jsx_readEntity();
							chunk_start = this.pos;
							break;
						case CharCode.closeBrace:
							this.raise(this.pos, TS_ERRORS.JSX_UNESCAPED_CLOSING_BRACE);
							break;
						default:
							if (acorn.isNewLine(ch)) {
								out += this.input.slice(chunk_start, this.pos);
								out += this.jsx_readNewLine(true);
								chunk_start = this.pos;
							} else {
								++this.pos;
							}
					}
				}
			}

			/**
			 * Note the name of each script JSX element while it's read (see
			 * `#readScriptJSXToken`).
			 * @type {Parse.Parser['jsx_parseElementAt']}
			 */
			jsx_parseElementAt(startPos, startLoc) {
				const depth = this.#scriptJSXOpenNames.length;
				try {
					return super.jsx_parseElementAt(startPos, startLoc);
				} finally {
					this.#scriptJSXOpenNames.length = depth;
				}
			}

			/** @type {Parse.Parser['jsx_readToken']} */
			jsx_readToken() {
				if (this.#scriptJSXElementDepth > 0 || this.#path.length === 0) {
					if (
						this.input.charCodeAt(this.pos) === CharCode.closeBrace &&
						this.context.includes(tstc.tc_expr)
					) {
						this.#resetTokenStartToCurrentPosition();
						return original.readToken.call(this, CharCode.closeBrace);
					}

					let index = this.pos;
					while (
						this.input.charCodeAt(index) === CharCode.space ||
						this.input.charCodeAt(index) === CharCode.tab ||
						this.input.charCodeAt(index) === CharCode.lineFeed ||
						this.input.charCodeAt(index) === CharCode.carriageReturn
					) {
						index++;
					}
					if (
						index !== this.pos &&
						this.input.charCodeAt(index) === CharCode.slash &&
						this.input.charCodeAt(index + 1) === CharCode.greaterThan &&
						this.context.includes(tstc.tc_expr)
					) {
						const loc = get_line_info(this, index);
						this.pos = index;
						this.start = index;
						this.startLoc = loc;
						this.curLine = loc.line;
						this.lineStart = index - loc.column;
						this.exprAllowed = false;
						if (this.curContext() !== tstc.tc_oTag) {
							this.context.push(tstc.tc_oTag);
						}
						return original.readToken.call(this, CharCode.slash);
					}
				}
				if (this.#scriptJSXElementDepth > 0 || this.#path.length === 0) {
					return this.#readScriptJSXToken();
				}

				let out = '',
					chunkStart = this.pos;

				while (true) {
					if (this.pos >= this.input.length) {
						const inside_open_template = this.#path.findLast((n) => this.#isNativeTemplateNode(n));
						if (!inside_open_template) {
							while (this.curContext() === tstc.tc_expr) {
								this.#popContext();
							}
							return this.finishToken(tt.eof);
						}
						// The text up to the end of the input, after which acorn reads the
						// end itself, and the element left open reports it (TSRX1001), as
						// in a template (#964).
						if (this.pos === this.start) return this.finishToken(tt.eof);
						out += this.input.slice(chunkStart, this.pos);
						return this.finishToken(tstt.jsxText, out);
					}
					let ch = this.input.charCodeAt(this.pos);

					switch (ch) {
						case CharCode.equals:
							// The `allow_inside_expression_container` form keeps `=` (and `=>`)
							// as text inside a container-nested element's children, matching the
							// bare-template path — see the default case below.
							if (
								!this.#shouldReadTemplateRawTextToken(true) &&
								this.input.charCodeAt(this.pos + 1) === CharCode.greaterThan
							) {
								this.#resetTokenStartToCurrentPosition();
								this.pos += 2;
								return this.finishToken(tt.arrow);
							}
							if (this.#shouldReadTemplateRawTextToken(true)) {
								++this.pos;
								break;
							}
							{
								const accumulated = out + this.input.slice(chunkStart, this.pos);
								if (this.#shouldFinishAccumulatedTemplateText(accumulated)) {
									return this.finishToken(tstt.jsxText, accumulated);
								}
							}
							this.#resetTokenStartToCurrentPosition();
							this.context.push(b_stat);
							this.exprAllowed = true;
							return original.readToken.call(this, ch);

						case CharCode.lessThan:
						case CharCode.openBrace:
							// This path reads the children of an element nested in a `{ … }`
							// expression container, where the raw-text intercept in `readToken`
							// is off, so the literal-`<` rule has to be applied here too. Keep
							// scanning rather than finishing the token: the `<` belongs to the
							// text run, and finishing here would emit an empty text token when
							// it is the run's first character.
							if (ch === CharCode.lessThan && !can_start_tag_after_lt(this.input, this.pos)) {
								++this.pos;
								break;
							}
							if (out || this.pos > chunkStart) {
								return this.finishToken(tstt.jsxText, out + this.input.slice(chunkStart, this.pos));
							}
							// In JSX text mode, '<' and '{' always start a tag/expression container.
							// `exprAllowed` can be false here due to surrounding parser state, but
							// throwing breaks valid templates (e.g. sibling tags after a close).
							this.start = this.pos;
							this.startLoc = this.curPosition();
							if (ch === CharCode.lessThan) {
								++this.pos;
								return this.finishToken(tstt.jsxTagStart);
							}
							return this.getTokenFromCode(ch);

						case CharCode.slash:
							// Check if this is a comment (// or /*)
							if (this.#isTemplateLineCommentStart(this.pos, this.start)) {
								// '//'
								// Line comment - handle it properly
								const commentStart = this.pos;
								const startLoc = this.curPosition();
								this.pos += 2;

								let commentText = '';
								while (this.pos < this.input.length) {
									const nextCh = this.input.charCodeAt(this.pos);
									if (acorn.isNewLine(nextCh)) break;
									commentText += this.input[this.pos];
									this.pos++;
								}

								const commentEnd = this.pos;
								const endLoc = this.curPosition();

								// Call onComment if it exists
								if (this.options.onComment) {
									this.options.onComment(
										false,
										commentText,
										commentStart,
										commentEnd,
										startLoc,
										endLoc,
									);
								}

								// The text before the comment is part of the run, which
								// `#parseTemplateRawText` reads again from its start
								out += this.input.slice(chunkStart, commentStart);
								chunkStart = this.pos;
								break;
							} else if (this.input.charCodeAt(this.pos + 1) === CharCode.asterisk) {
								// '/*'
								// Block comment - handle it properly
								const commentStart = this.pos;
								const startLoc = this.curPosition();
								this.pos += 2;

								let commentText = '';
								while (this.pos < this.input.length - 1) {
									if (
										this.input.charCodeAt(this.pos) === CharCode.asterisk &&
										this.input.charCodeAt(this.pos + 1) === CharCode.slash
									) {
										this.pos += 2;
										break;
									}
									commentText += this.input[this.pos];
									this.pos++;
								}

								const commentEnd = this.pos;
								const endLoc = this.curPosition();

								// Call onComment if it exists
								if (this.options.onComment) {
									this.options.onComment(
										true,
										commentText,
										commentStart,
										commentEnd,
										startLoc,
										endLoc,
									);
								}

								// The text before the comment is part of the run, which
								// `#parseTemplateRawText` reads again from its start
								out += this.input.slice(chunkStart, commentStart);
								chunkStart = this.pos;
								break;
							}
							// Like the default case below, a slash joins the raw text run even
							// when the element is nested inside a `{ … }` expression container
							// (`{cond && (<a>x/y</a>)}`, `{a}/{b}` between child expressions).
							// Bailing to JS tokenization here would read the `/` as the start
							// of a regular expression. So would a `/>` after text in the run
							// (`x />`, `< b />`, which can't start a tag): only a tag ends
							// there, and a tag's `/>` isn't read as children text.
							if (
								this.#shouldReadTemplateRawTextToken(true) ||
								(this.input.charCodeAt(this.pos + 1) === CharCode.greaterThan &&
									(out !== '' || this.pos > chunkStart) &&
									this.#shouldReadTemplateRawTextToken(true, false, true))
							) {
								++this.pos;
								break;
							}
							this.#resetTokenStartToCurrentPosition();
							this.context.push(b_stat);
							this.exprAllowed = true;
							return original.readToken.call(this, ch);

						case CharCode.ampersand:
							out += this.input.slice(chunkStart, this.pos);
							out += this.jsx_readEntity();
							chunkStart = this.pos;
							break;

						case CharCode.greaterThan:
						case CharCode.closeBrace: {
							// Where template text is read, a `>` is text, as it is outside a
							// container: the text of `{c && <b>a > b</b>}` is `a > b`, which
							// the printer writes as `a &gt; b`. Like the default case below,
							// keep scanning. Right after a tag the element is still being
							// opened, and reading the `>` as code dropped the text before it;
							// after a child container it was an error.
							if (ch === CharCode.greaterThan && this.#shouldReadTemplateRawTextToken(true)) {
								++this.pos;
								break;
							}
							if (
								ch === CharCode.greaterThan &&
								this.input.charCodeAt(this.pos - 1) === CharCode.equals &&
								!this.#shouldReadTemplateRawTextToken()
							) {
								const start = this.pos - 1;
								const loc = get_line_info(this, start);
								this.start = start;
								this.startLoc = loc;
								this.pos++;
								return this.finishToken(tt.arrow);
							}
							if (
								this.#isInsideNativeTemplateScriptSection() ||
								(ch === CharCode.closeBrace &&
									(this.#path.length === 0 || this.#isNativeTemplateNode(this.#path.at(-1))))
							) {
								this.#resetTokenStartToCurrentPosition();
								return original.readToken.call(this, ch);
							}
							// A `>` is text (#711), and a `}` is TS1381, as TypeScript reports
							// it (#964).
							if (ch === CharCode.greaterThan) {
								++this.pos;
								break;
							}
							this.raise(this.pos, TS_ERRORS.JSX_UNESCAPED_CLOSING_BRACE);
						}

						default:
							if (acorn.isNewLine(ch)) {
								out += this.input.slice(chunkStart, this.pos);
								out += this.jsx_readNewLine(true);
								chunkStart = this.pos;
							} else if (ch === CharCode.space || ch === CharCode.tab) {
								++this.pos;
							} else {
								// A JSX element nested inside a `{ … }` expression container is
								// still a template-mode element whose text children are raw JSX
								// text (e.g. `{<div>   a</div>}`). The default raw-text check bails
								// for everything inside an expression container, so without the
								// `allow_inside_expression_container` form the first non-space char
								// would re-anchor the token start and drop the leading whitespace
								// this loop already skipped. Keep scanning so the full run —
								// leading indentation included — is captured, matching the
								// bare-template path. Directive bodies (`@if`/`@for`/…) inside the
								// element still fall through to JS tokenization via the other
								// checks in `#shouldReadTemplateRawTextToken`.
								if (this.#shouldReadTemplateRawTextToken(true)) {
									++this.pos;
									break;
								}
								// Like `<` and `{` above, a bail boundary (e.g. a directive's `@`)
								// must first finish accumulated template text — resetting the token
								// start here would silently drop it from the template. See
								// `#shouldFinishAccumulatedTemplateText` for which runs qualify.
								{
									const accumulated = out + this.input.slice(chunkStart, this.pos);
									if (this.#shouldFinishAccumulatedTemplateText(accumulated)) {
										return this.finishToken(tstt.jsxText, accumulated);
									}
								}
								this.#resetTokenStartToCurrentPosition();
								this.context.push(b_stat);
								this.exprAllowed = true;
								return original.readToken.call(this, ch);
							}
					}
				}
			}

			/**
			 * acorn-typescript's JSX parser reads an element's children until its
			 * closing tag and takes each text token as a child. A text token that
			 * reads nothing leaves the next token where it was, so the loop would read
			 * it again until memory runs out; report it instead, as `parseTemplateBody`
			 * does for template text.
			 * @type {Parse.Parser['jsx_parseText']}
			 */
			jsx_parseText() {
				const start = this.start;
				const node = super.jsx_parseText();
				if (node.end === start && this.start === start && this.type === tstt.jsxText) {
					this.unexpected(start);
				}
				return node;
			}

			/**
			 * Override jsx_parseElement to use TSRX template parsing only where the
			 * fragment/element body can contain TSRX-only syntax.
			 * @type {Parse.Parser['jsx_parseElement']}
			 */
			jsx_parseElement() {
				if (this.#forceScriptJSXElementDepth > 0 || this.#isInsideNativeTemplateScriptSection()) {
					if (this.#isRawTextOpeningTagStart('style') || this.#isRawTextOpeningTagStart('script')) {
						this.next();
						return /** @type {ESTreeJSX.JSXElement | AST.JSXStyleElement} */ (
							/** @type {unknown} */ (this.parseElement())
						);
					}

					this.#scriptJSXElementDepth++;
					try {
						return super.jsx_parseElement();
					} finally {
						this.#scriptJSXElementDepth--;
					}
				}

				// This element's `jsxTagStart` has already pushed its own `tc_expr` and
				// `tc_oTag`, so everything below them is the enclosing expression's
				// stack — the depth a balanced element parse must return to.
				const enclosing_context_depth = this.context.length - 2;
				const tag_start = this.start;
				// The `<` is the current token, so this ends the one before it.
				const token_end_before_tag = this.lastTokEnd;
				this.next();
				// A closing tag where an element starts (`x = (</>);`) is no expression.
				// TypeScript reports it at the `<`.
				if (this.type === tt.slash) this.unexpected(tag_start);
				this.#tokenEndBeforeTag = token_end_before_tag;
				const parsed = /** @type {import('estree-jsx').JSXElement} */ (
					/** @type {unknown} */ (this.parseElement())
				);
				this.#popTokenContextsAfterTemplateExpressionElement(parsed, enclosing_context_depth);
				return parsed;
			}

			/**
			 * @type {Parse.Parser['jsx_parseOpeningElementAt']}
			 */
			jsx_parseOpeningElementAt(startPos, startLoc) {
				const node = /** @type {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} */ (
					this.startNodeAt(/** @type {number} */ (startPos), /** @type {AST.Position} */ (startLoc))
				);
				node.attributes = [];
				const nodeName = this.jsx_parseElementName();
				if (nodeName) node.name = nodeName;
				if (this.#scriptJSXElementDepth > 0 || this.#path.length === 0) {
					this.#scriptJSXOpenNames.push(nodeName ? String(this.getElementName(nodeName)) : '');
				}
				if (this.#isDynamicJSXElementName(nodeName)) {
					node.isDynamic = true;
					this.#reportInvalidDynamicTag(nodeName);
					// A `<` after the name's `}` reads as a tag start, and no tag starts
					// here.
					this.#readTagStartAsTypeArgumentStart();
				}
				if (this.match(tt.relational) || this.match(tt.bitShift)) {
					const typeArguments = this.tsTryParseAndCatch(() =>
						this.tsParseTypeArgumentsInExpression(),
					);
					if (typeArguments) {
						node.typeArguments = typeArguments;
						// On the helper a dynamic tag lowers to, they would type the tag,
						// not its props. The check doesn't change the parse.
						if (node.isDynamic) {
							this.#report_recoverable_error_range(
								/** @type {number} */ (typeArguments.start),
								/** @type {number} */ (typeArguments.end),
								TSRX_ERRORS.DYNAMIC_TAG_TYPE_ARGUMENTS,
							);
						}
					}
				}
				while (this.type !== tt.slash && this.type !== tstt.jsxTagEnd) {
					node.attributes.push(this.jsx_parseAttribute());
				}
				node.selfClosing = this.eat(tt.slash);

				const opening_template_node = this.#openingNativeTemplateNode;
				let pushed_opening_template_node = false;
				// `>` reads the next token: the first child, or, after `/>`, the token
				// after the element. Outside a template, or in a directive header that
				// started after the enclosing element (`@for (…; key <b />)`), that token
				// is code, so a self-closing element stays off `#path` (`<span /> / 2`
				// divides).
				const enclosing_node = this.#path.at(-1);
				const reads_next_token_as_code =
					node.selfClosing &&
					(!this.#isNativeTemplateNode(enclosing_node) ||
						this.#readingHeaderStartedAfter(enclosing_node));
				if (opening_template_node) {
					// The enclosing `parseElement` started this node before the opening tag
					// said what it is; stamp its shape now that the tag has been read.
					const template_node = /** @type {Parse.NativeTemplateNodeSlots} */ (
						opening_template_node
					);
					if (nodeName) {
						template_node.type =
							this.getElementName(nodeName) === 'style' ? 'JSXStyleElement' : 'JSXElement';
						template_node.openingElement = node;
						template_node.closingElement = null;
						if (this.#isDynamicJSXElementName(nodeName)) {
							template_node.isDynamic = true;
						}
					} else {
						template_node.type = 'JSXFragment';
						template_node.openingFragment = this.#toOpeningFragment(node);
						template_node.closingFragment = null;
					}
					if (!reads_next_token_as_code) {
						this.#path.push(opening_template_node);
						pushed_opening_template_node = true;
					}
				}

				try {
					this.expect(tstt.jsxTagEnd);
				} finally {
					if (pushed_opening_template_node) {
						this.#path.pop();
					}
				}
				if (nodeName) {
					return this.finishNode(node, 'JSXOpeningElement');
				}
				// `<>` reuses the opening-element node, so finishing it also retypes it.
				return this.finishNode(
					/** @type {ESTreeJSX.JSXOpeningFragment} */ (/** @type {unknown} */ (node)),
					'JSXOpeningFragment',
				);
			}

			/**
			 * @type {Parse.Parser['parseElement']}
			 */
			parseElement() {
				// Depth the tokenizer context must return to once this element closes:
				// the stack with the element's own opening `<` contexts (a trailing
				// tc_oTag/tc_expr) stripped off. A balanced element should leave the
				// stack here; the body (especially a control-flow block) can otherwise
				// leave residue that breaks tokenizing the following JS token when the
				// element is in expression position. The token after `<` is already read,
				// so the `{` of a dynamic tag name (`<{tag}>`) doesn't count. An element
				// that is an attribute value without braces keeps its host's opening tag
				// contexts below it (see `jsx_parseAttributeValue`).
				const tag_value_context_depth = this.#tagValueContextDepth;
				this.#tagValueContextDepth = -1;
				const token_end_before_tag = this.#tokenEndBeforeTag;
				this.#tokenEndBeforeTag = -1;
				let pre_element_context_depth = this.context.length - this.#currentTokenContextCount();
				while (pre_element_context_depth > Math.max(0, tag_value_context_depth)) {
					const ctx = this.context[pre_element_context_depth - 1];
					if (ctx === tstc.tc_expr || ctx === tstc.tc_oTag || ctx === tstc.tc_cTag) {
						pre_element_context_depth--;
					} else {
						break;
					}
				}

				// The element and its opening tag start at the `<`, the token just
				// consumed. Whitespace or a comment can separate it from the tag name
				// (`< div>`, `<\n  // c\n>`), so this can't be derived from the current
				// token.
				const start = this.lastTokStart;
				const position = new acorn.Position(this.lastTokStartLoc.line, this.lastTokStartLoc.column);

				const node =
					/** @type {ESTreeJSX.JSXElement | ESTreeJSX.JSXFragment | AST.JSXStyleElement} */ (
						/** @type {unknown} */ (this.startNodeAt(start, position))
					);
				node.metadata = {
					path: [],
					native_tsrx: true,
					templateMode: 'script',
				};
				node.children = [];
				this.#elementStarts.set(node, {
					labels: this.labels,
					labelsLength: this.labels.length,
					scriptDepth: this.#templateScriptParsingDepth,
					switchCaseScriptDepth: this.#parsingJSXSwitchCaseScriptStatementDepth,
					scriptJSXDepth: this.#scriptJSXElementDepth,
					header: this.#readingJSXControlFlowHeader,
				});
				if (tag_value_context_depth >= 0) {
					this.#tagValueElements.add(node);
				}

				const previous_opening_native_template_node = this.#openingNativeTemplateNode;
				this.#openingNativeTemplateNode = node;
				let open;
				try {
					open = /** @type {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} */ (
						this.jsx_parseOpeningElementAt(start, position)
					);
				} finally {
					this.#openingNativeTemplateNode = previous_opening_native_template_node;
				}
				const tag_name = open.name ? this.getElementName(open.name) : null;
				const is_dynamic = this.#isDynamicJSXElementName(open.name);
				// `<style>` holds raw CSS text (a JSXStyleElement) unless its first
				// child is an expression container: `<style>{css}</style>` is the
				// ordinary TSX element, parsed like any other host element.
				const is_style = tag_name === 'style' && !this.#hasExpressionChildStart(open);
				const is_script = tag_name === 'script';
				const inside_head = this.#path.findLast((n) => this.#isNativeElementNamed(n, 'head'));

				// Fragments (<>) produce JSXOpeningFragment with no `name` property
				const is_fragment = !open.name;
				const parent_template_node = this.#currentNativeTemplateNode();
				const parent_is_template_output =
					parent_template_node?.metadata?.templateMode === 'template';
				node.metadata.templateMode =
					is_fragment && parent_is_template_output ? 'template' : 'script';
				if (!is_fragment && open.name.type === 'JSXNamespacedName') {
					const namespace_node = /** @type {ESTreeJSX.JSXNamespacedName} */ (open.name);
					const tagName = namespace_node.namespace.name + ':' + namespace_node.name.name;
					this.raise(open.start, TSRX_ERRORS.NAMESPACED_ELEMENT(tagName));
				}

				// The node was started before its opening tag was read, so its shape is
				// stamped through the under-construction view.
				const slots = /** @type {Parse.NativeTemplateNodeSlots} */ (node);
				if (is_fragment) {
					slots.type = 'JSXFragment';
					slots.openingFragment = this.#toOpeningFragment(open);
					slots.closingFragment = null;
				} else {
					if (is_style) {
						slots.type = 'JSXStyleElement';
						slots.openingElement = open;
						slots.closingElement = null;
					} else {
						slots.type = 'JSXElement';
						slots.openingElement = open;
						slots.closingElement = null;
						if (is_dynamic) {
							slots.isDynamic = true;
						}
					}
				}

				this.#path.push(node);

				if (!is_fragment && open.selfClosing) {
					if (is_style) {
						// `<style apply={theme} />` has no CSS body and no scope hash of
						// its own; it only contributes its `apply` targets to the scope.
						const style = /** @type {AST.JSXStyleElement} */ (node);
						style.css = '';
						style.children = [];
					}
					this.#path.pop();
				} else if (is_style) {
					this.#parseStyleElement(
						open,
						/** @type {AST.JSXStyleElement} */ (node),
						!!inside_head,
						pre_element_context_depth,
					);
					this.#path.pop();
				} else if (is_script) {
					this.#parseScriptElement(
						open,
						/** @type {AST.TSRXJSXElement} */ (node),
						pre_element_context_depth,
					);
					this.#path.pop();
				} else {
					this.#elementContextDepths.set(node, pre_element_context_depth);
					// `<T>(x) => x` is a tag, as in a `.tsx` file; unclosed, it gets the fix.
					const type_parameter =
						is_fragment || is_dynamic
							? null
							: lone_type_parameter(this.input, open, String(tag_name));
					try {
						this.#parseNativeTemplateBody(node, /** @type {AST.Node[]} */ (node.children), {
							enterScope: true,
							resetFunctionBodyDepth: true,
						});
					} catch (error) {
						// An arrow body such as `{ return x; }` fails as markup first.
						if (
							type_parameter !== null &&
							!has_closing_tag(this.input, String(tag_name), open.end)
						) {
							this.raise(
								open.start,
								TSRX_ERRORS.UNCLOSED_TAG_GENERIC_ARROW(String(tag_name), type_parameter),
							);
						}
						throw error;
					}

					if (this.#path[this.#path.length - 1] === node) {
						const displayTag = is_fragment
							? ''
							: this.getElementName(/** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name);
						if (type_parameter === null) {
							// Recorded at the tag's name (a fragment's `<>`), so that each tag
							// left open shows on itself, not all of them at the token that ends
							// the template (#1288).
							const tag = is_fragment
								? /** @type {ESTreeJSX.JSXFragment} */ (node).openingFragment
								: /** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name;
							this.#report_broken_markup_error(
								this.start,
								TSRX_ERRORS.UNCLOSED_TAG(String(displayTag)),
								[/** @type {number} */ (tag.start), /** @type {number} */ (tag.end)],
							);
						} else {
							// Reported in loose mode too: only this error names the fix.
							const error = TSRX_ERRORS.UNCLOSED_TAG_GENERIC_ARROW(
								String(displayTag),
								type_parameter,
							);
							if (this.#collect) {
								this.#report_recoverable_error_range(open.start, open.end, error);
							} else {
								this.raise(open.start, error);
							}
						}
						slots.unclosed = true;
						/** @type {AST.SourceLocation} */ (node.loc).end = {
							.../** @type {AST.SourceLocation} */ (
								is_fragment
									? /** @type {ESTreeJSX.JSXFragment} */ (node).openingFragment.loc
									: /** @type {ESTreeJSX.JSXElement} */ (node).openingElement.loc
							).end,
						};
						node.end = is_fragment
							? /** @type {ESTreeJSX.JSXFragment} */ (node).openingFragment.end
							: /** @type {ESTreeJSX.JSXElement} */ (node).openingElement.end;
						this.#path.pop();
						// In code: no template parent, none opened in the `{ … }` container
						// the element is in, or code that started after the parent opened (a
						// `@{ … }` body's setup statement, or a directive header).
						const parent_index = this.#path.length - 1;
						const parent = this.#path[parent_index];
						if (
							type_parameter === null &&
							(parent_index < this.#containerPathBaseline() ||
								!this.#isNativeTemplateNode(parent) ||
								this.#templateScriptParsingDepth > this.#elementStart(parent).scriptDepth ||
								this.#readingHeaderStartedAfter(parent))
						) {
							this.#rereadTrailingCodeOfUnclosedElement(
								/** @type {AST.NativeTSRXTemplateNode} */ (node),
								pre_element_context_depth,
								token_end_before_tag,
							);
						}
					}

					// A balanced element must leave the tokenizer context exactly where it
					// began. The body can leave residue above the children context, such as
					// the children tc_expr, which the old single tc_expr pop missed when
					// another context sat on top of it. In expression position,
					// unwind back to the pre-element depth so the following JS token (e.g. a
					// comma/brace closing an enclosing object) tokenizes as code, not text.
					// So is the position in a directive header that started after the
					// element on `#path`, such as after one that a closing tag naming an
					// element around it closed (`<p><b><i></p>`; see `parseTemplateBody`).
					const parent = this.#path.at(-1);
					const insideTemplate =
						this.#isNativeTemplateNode(parent) && !this.#readingHeaderStartedAfter(parent);

					// The token after the closing tag is already read, so only the residue
					// under the contexts it pushed goes (a sibling's `<`, a template
					// literal's backquote).
					const token_context_depth = this.context.length - this.#currentTokenContextCount();
					if (!insideTemplate && token_context_depth > pre_element_context_depth) {
						const token_contexts = this.context.slice(token_context_depth);
						this.#truncateContext(pre_element_context_depth);
						this.context.push(...token_contexts);
					}
				}

				if (is_style || is_script) {
					const raw_text = /** @type {AST.JSXStyleElement} */ (node);
					if (raw_text.closingElement) {
						const closing = /** @type {ESTreeJSX.JSXClosingElement & AST.NodeWithLocation} */ (
							raw_text.closingElement
						);
						return this.finishNodeAt(node, node.type, closing.end, closing.loc.end);
					}
					if (raw_text.unclosed && this.#loose) {
						// Loose recovery captured a body without a closing tag: the element
						// ends where its body ends, not at whatever token was read next.
						const script = /** @type {AST.TSRXJSXElement} */ (/** @type {unknown} */ (node));
						const body = (is_style ? raw_text.css : script.content) ?? '';
						const body_end =
							/** @type {ESTreeJSX.TSRXJSXOpeningElement & AST.NodeWithLocation} */ (open).end +
							body.length;
						const body_end_info = get_line_info(this, body_end);
						return this.finishNodeAt(
							node,
							node.type,
							body_end,
							new acorn.Position(body_end_info.line, body_end_info.column),
						);
					}
				}

				return this.finishNode(node, node.type);
			}

			/**
			 * @type {Parse.Parser['parseTemplateBody']}
			 */
			parseTemplateBody(body) {
				// One child per turn: a loop rather than recursion, so that the stack
				// grows with the nesting of elements, not the number of children
				while (true) {
					const current_template_node = this.#currentNativeTemplateNode();
					// Also done once a closing tag that names an element around this one
					// closed both (`<p><b></p>`), where the element left on `#path` is
					// one the directive header the code is in started after: the code
					// goes on (`@if ((() => { const a = <p><b></p>; return a; })())`).
					if (!current_template_node || this.#readingHeaderStartedAfter(current_template_node)) {
						return;
					}
					current_template_node.metadata ??= { path: [] };
					current_template_node.metadata.templateMode = 'template';
					this.#readSkippedTemplateText(body);

					if (this.#atCodeBlockStart()) {
						const at_index = skip_whitespace_from(this.input, this.start);
						if (this.start !== at_index) {
							this.#addSkippedTemplateText(body, this.start, at_index);
							const loc = get_line_info(this, at_index);
							const at_position = new acorn.Position(loc.line, loc.column);
							this.pos = at_index;
							this.start = at_index;
							this.startLoc = at_position;
							this.curLine = loc.line;
							this.lineStart = at_index - loc.column;
						}
						// After a directive's block the token after it is read as code,
						// since it may be the directive's clause, and an `@` there pushed
						// a statement context over the element's children context (see
						// `jsx_readToken`). A directive the `@` starts drops it after its
						// blocks (see `#resumeTemplateChildren`). A code block puts back
						// the stack it starts with, so drop it first: left there, what
						// follows the block is read as code (a `{ }` child's brace as a
						// block's), and the element's closing tag pops it in place of the
						// element's context (#1548).
						if (this.curContext() === b_stat && this.context.at(-2) === tstc.tc_expr) {
							this.#popContext();
						}
						body.push(this.#parseCodeBlock());
						continue;
					}

					// A child's `<` starts a tag, even where the generic-arrow rule read it
					// as an operator (`}<Foo extends bar />` after a directive).
					if (
						this.type === tt.relational &&
						this.value === '<' &&
						can_start_tag_after_lt(this.input, this.start)
					) {
						this.#rereadAsTagStart(this.start);
					}

					if (this.type === tt.braceL) {
						body.push(this.#parseNativeTemplateExpressionContainer());
					} else if (this.type === tstt.jsxText) {
						this.#parseTemplateRawText(body);
					} else if (this.#isJSXControlFlowDirectiveStart()) {
						body.push(this.#parseJSXControlFlowExpression());
					} else if (this.type === tt.braceR) {
						// Leaving a native template body. We may still be in TSX/JSX tokenization
						// context (e.g. after parsing markup), but the closing `}` is a JS token.
						// If we don't reset this here, the following `next()` can read EOF using
						// `jsx_readToken()` and report an unclosed element.
						while (this.curContext() === tstc.tc_expr) {
							this.#popContext();
						}
						return;
					} else if (this.type === tstt.jsxTagStart) {
						const startPos = this.start;
						const startLoc = this.startLoc;
						this.next();
						if (this.value === '/' || this.type === tt.slash) {
							// Consume '/'
							this.next();

							const closingNode = this.startNodeAt(startPos, startLoc);
							// Whether the element's parent is a template node, so that the token
							// after the `>` is the parent's text. In a `{ … }` container only a
							// parent opened in the container counts: above it, the container's
							// expression goes on. Nor does a parent opened before the code the
							// element is in (see `#elementStart`), whose text that code isn't, or
							// before the directive header it is in.
							const parent_template_node = this.#path
								.slice(this.#containerPathBaseline(), -1)
								.findLast((node) => this.#isNativeTemplateNode(node));
							const inside_parent_template =
								!!parent_template_node &&
								this.#templateScriptParsingDepth <=
									this.#elementStart(parent_template_node).scriptDepth &&
								!this.#readingHeaderStartedAfter(parent_template_node);
							this.#closingNativeTemplateNode = true;
							/** @type {ReturnType<Parse.Parser['jsx_parseElementName']>} */
							let closingName;
							try {
								closingName = this.jsx_parseElementName();
							} finally {
								this.#closingNativeTemplateNode = false;
							}
							if (closingName) {
								/** @type {ESTreeJSX.TSRXJSXClosingElement} */ (closingNode).name = closingName;
							}
							const current = /** @type {ESTreeJSX.JSXFragment | ESTreeJSX.JSXElement} */ (
								this.#path[this.#path.length - 1]
							);
							const current_name = this.#isNativeTemplateNode(current)
								? current.type === 'JSXFragment'
									? ''
									: current.openingElement?.name
										? this.getElementName(current.openingElement.name)
										: null
								: null;
							const closing_name_str = !closingName
								? ''
								: closingName.type === 'JSXNamespacedName'
									? closingName.namespace.name + ':' + closingName.name.name
									: this.getElementName(closingName);
							if (!(inside_parent_template && current_name === closing_name_str)) {
								this.#closingNativeTemplateNode = true;
							}
							// `>` reads the token after the element. When the element closes and no
							// template encloses it, or in its host's opening tag as an attribute
							// value without braces, that token is code: the element leaves `#path`
							// (`<b>x</b> / 2` divides; it is popped for good below), and the
							// tokenizer context returns to where the element began, as after a
							// balanced closing tag, dropping residue its body left (a control-flow
							// block's contexts). parseElement keeps the contexts the token pushes.
							const parent_node = this.#path.at(-2);
							const closes_outside_template =
								this.#isNativeTemplateNode(current) &&
								current_name === closing_name_str &&
								(!this.#isNativeTemplateNode(parent_node) ||
									this.#readingHeaderStartedAfter(parent_node) ||
									this.#tagValueElements.has(current));
							if (closes_outside_template) {
								this.#path.pop();
								const context_depth = this.#elementContextDepths.get(current);
								if (context_depth !== undefined && this.context.length > context_depth) {
									this.#truncateContext(context_depth);
									this.exprAllowed = false;
								}
							}
							try {
								this.expect(tstt.jsxTagEnd);
							} finally {
								if (closes_outside_template) {
									this.#path.push(current);
								}
							}
							this.#closingNativeTemplateNode = false;
							const closingElement =
								/** @type {ESTreeJSX.TSRXJSXClosingElement & AST.NodeWithLocation} */ (
									this.finishNode(
										closingNode,
										closingName ? 'JSXClosingElement' : 'JSXClosingFragment',
									)
								);
							if (this.#isDynamicJSXElementName(closingElement.name)) {
								closingElement.isDynamic = true;
							}

							// Validate that the closing tag matches the opening tag
							const currentElement = /** @type {AST.NativeTSRXTemplateNode} */ (
								this.#path[this.#path.length - 1]
							);
							if (!this.#isNativeTemplateNode(currentElement)) {
								this.raise(this.start, TSRX_ERRORS.UNEXPECTED_CLOSING_TAG);
							}

							/** @type {string | null} */
							let openingTagName;
							/** @type {string | null} */
							let closingTagName;

							if (currentElement.type === 'JSXFragment') {
								openingTagName = '';
								closingTagName = !closingElement.name
									? ''
									: closingElement.name.type === 'JSXNamespacedName'
										? closingElement.name.namespace.name + ':' + closingElement.name.name.name
										: this.getElementName(closingElement.name);
							} else {
								openingTagName = currentElement.openingElement?.name
									? this.getElementName(currentElement.openingElement.name)
									: null;
								// A closing tag without a name is a fragment's (`</>`), which closes
								// the innermost open fragment below, as a fragment's name is `''`.
								closingTagName = closingElement.name
									? closingElement.name?.type === 'JSXNamespacedName'
										? closingElement.name.namespace.name + ':' + closingElement.name.name.name
										: this.getElementName(closingElement.name)
									: '';
							}

							if (openingTagName !== closingTagName) {
								// A closing tag that matches no open element on the path is not a
								// mismatch we can recover from by marking ancestors unclosed — it is
								// simply an unexpected closing tag (e.g. `<div></span>`).
								const normalized_closing_name = closingTagName ?? '';
								const matches_open_element = this.#path.some((node) => {
									const elem = /** @type {AST.NativeTSRXTemplateNode} */ (node);
									if (!this.#isNativeTemplateNode(elem)) return false;
									const elemName =
										elem.type === 'JSXFragment'
											? ''
											: elem.openingElement?.name
												? this.getElementName(elem.openingElement.name)
												: null;
									return elemName === normalized_closing_name;
								});
								if (!matches_open_element && this.#collect) {
									this.raise(closingElement.start, TSRX_ERRORS.UNEXPECTED_CLOSING_TAG);
								}
								// this will throw if not collecting errors
								this.#report_broken_markup_error(
									closingElement.start,
									TSRX_ERRORS.MISMATCHED_CLOSING_TAG(
										String(openingTagName),
										normalized_closing_name,
									),
								);
								// Loop through all unclosed elements on the stack
								while (this.#path.length > 0) {
									const elem = /** @type {AST.NativeTSRXTemplateNode} */ (
										this.#path[this.#path.length - 1]
									);

									// Stop at non-template boundaries.
									if (!this.#isNativeTemplateNode(elem)) {
										break;
									}

									const elemName =
										elem.type === 'JSXFragment'
											? ''
											: elem.openingElement?.name
												? this.getElementName(elem.openingElement.name)
												: null;

									// Found matching opening tag
									if (elemName === closingTagName) {
										break;
									}

									// Mark as unclosed and adjust location
									elem.unclosed = true;
									/** @type {AST.NodeWithLocation} */ (elem).loc.end = {
										.../** @type {AST.SourceLocation} */ (
											elem.type === 'JSXFragment'
												? elem.openingFragment.loc
												: elem.openingElement.loc
										).end,
									};
									elem.end =
										elem.type === 'JSXFragment'
											? elem.openingFragment.end
											: elem.openingElement.end;

									this.#path.pop(); // Remove from stack
								}
							}

							const elementToClose = /** @type {AST.NativeTSRXTemplateNode} */ (
								this.#path[this.#path.length - 1]
							);
							if (this.#isNativeTemplateNode(elementToClose)) {
								const elementToCloseName =
									elementToClose.type === 'JSXFragment'
										? ''
										: elementToClose.openingElement?.name
											? this.getElementName(elementToClose.openingElement.name)
											: null;
								if (elementToCloseName === closingTagName) {
									if (elementToClose.type === 'JSXFragment') {
										elementToClose.closingFragment = this.#toClosingFragment(closingElement);
									} else {
										elementToClose.closingElement = closingElement;
									}
								}
							}

							this.#path.pop();
							return;
						}
						const node = this.parseElement();
						if (node !== null) {
							body.push(node);
						}
					} else if (this.type === tt.eof) {
						return;
					} else {
						const start = this.start;
						const type = this.type;
						const end = this.#parseTemplateRawText(body);
						// Text that reads nothing and leaves the same token would be read
						// again until the stack runs out.
						if (end === start && this.start === start && this.type === type) {
							this.unexpected(start);
						}
					}
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#110): remove once a release includes the fix
			/**
			 * Parse the arguments of `import(…)` and `import.defer(…)` with acorn's
			 * own grammar, starting at the `(`. acorn-typescript replaces it with an
			 * older one that rejected a trailing comma after either argument
			 * (`import("./a.js",)`), read `import(a, b, c)` as `import(a, (b, c))`,
			 * and put the options on `arguments`. acorn puts them on `options`, the
			 * name typescript-estree and import types here use, or `null` without
			 * them, and rejects a third argument.
			 *
			 * sveltejs/acorn-typescript#110 defers to acorn the same way, but also
			 * copies `options` onto `arguments`, and esrap prints both. If the
			 * release still does, drop `arguments` from the AST when removing this.
			 * @type {Parse.Parser['parseDynamicImport']}
			 */
			parseDynamicImport(node) {
				return original.parseDynamicImport.call(this, node);
			}

			/**
			 * TypeScript's parser reads no `import` after `new`
			 * (`parsePrimaryExpression`), and reports TS1109 `Expression expected.`
			 * there, before `(` (where acorn-typescript reported `Cannot use new with
			 * import()`) or `.` (`new import.meta`, which acorn read).
			 * @type {Parse.Parser['parseNew']}
			 */
			parseNew() {
				const callee = this.lookahead();
				if (callee.type === tt._import) this.raise(callee.start, TS_ERRORS.EXPRESSION_EXPECTED);
				return super.parseNew();
			}

			/**
			 * Recognize the dynamic-import forms with a phase,
			 * `import.defer(specifier, options?)` and
			 * `import.source(specifier, options?)`, before Acorn parses
			 * `import.<name>` as an `import.meta` member access. Ordinary `import()`
			 * and `import.meta` fall through to Acorn unchanged, so the proposals
			 * never alter their existing AST shape.
			 * @type {Parse.Parser['parseExprImport']}
			 */
			parseExprImport(forNew) {
				// The name written with an escape is the phase too, as TypeScript's
				// `parseImportMetaPropertyName` reads it, and TS1260 at it.
				const phase =
					!forNew && this.lookahead().type === tt.dot
						? this.#importPhase(this.lookahead(2), true)
						: null;
				if (phase !== null) {
					const node = /** @type {AST.ImportExpression} */ (this.startNode());
					if (this.containsEsc) {
						this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE_SEQUENCE('import'));
					}
					this.next(); // `import`
					this.next(); // `.`
					if (this.containsEsc) this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
					this.next(); // `defer` or `source`
					node.phase = phase;
					if (this.type !== tt.parenL) this.unexpected();
					return this.parseDynamicImport(node);
				}

				return super.parseExprImport(forNew);
			}

			/**
			 * True when `type` after `import` makes the import type-only, with
			 * `ahead` the token after `type`. As in TypeScript
			 * (`parseImportDeclarationOrImportEqualsDeclaration`), a name, `*` or `{`
			 * must follow it, and a `from` only when `from` or `=` comes next
			 * (`import type from from "m"`). Otherwise `type` is the imported name:
			 * `import type "m"` and `import type;` start an import-equals declaration
			 * and expect `=`. acorn-typescript read `type` before anything but `,`,
			 * `from` and `=` as the modifier, so `import type "m"` parsed
			 * (sveltejs/acorn-typescript#166).
			 * @param {Parse.LookaheadState} ahead
			 */
			#typeModifiesImport(ahead) {
				if (
					ahead.type !== tt.star &&
					ahead.type !== tt.braceL &&
					!Parser.acornTypeScript.tokenIsIdentifier(ahead.type)
				) {
					return false;
				}
				if (!this.#isWord(ahead, 'from')) return true;
				const next = this.lookahead(3);
				return next.type === tt.eq || this.#isWord(next, 'from');
			}

			/**
			 * The import phase that `token` names, `defer` or `source`, or `null`.
			 * @param {Parse.LookaheadState} token
			 * @param {boolean} [escaped] whether the name written with an escape
			 *   names it too
			 * @returns {'defer' | 'source' | null}
			 */
			#importPhase(token, escaped = false) {
				if (token.type !== tt.name || (token.containsEsc && !escaped)) return null;
				return token.value === 'defer' || token.value === 'source' ? token.value : null;
			}

			/**
			 * Parse proposal-style imports from an inline module declaration:
			 * `import { foo } from server;`
			 *
			 * Acorn's import parser currently requires a string literal source. TSRX
			 * extends only the source position; all specifier parsing stays delegated
			 * to Acorn/@sveltejs/acorn-typescript.
			 * @type {Parse.Parser['parseImport']}
			 */
			parseImport(node) {
				const tokenIsIdentifier = Parser.acornTypeScript.tokenIsIdentifier;
				let enterHead = this.lookahead();
				/** @type {'defer' | 'source' | null} */
				let phase = null;
				let phase_start = -1;
				let type_start = -1;
				node.importKind = 'value';
				this.importOrExportOuterKind = 'value';
				if (tokenIsIdentifier(enterHead.type) || this.match(tt.star) || this.match(tt.braceL)) {
					let ahead = this.lookahead(2);
					// `defer` and `source` are only phases when the following token cannot
					// continue a default import (`, `/`from`) or an import-equals
					// declaration (`=`); otherwise they are ordinary bindings. `type`
					// follows TypeScript's own rule (`#typeModifiesImport`).
					const head_modifies =
						ahead.type !== tt.comma &&
						!this.isContextualWithState('from', ahead) &&
						ahead.type !== tt.eq;
					const head_phase = this.#importPhase(enterHead);
					// The bindings each phase allows are checked after parsing the clause,
					// which also gives invalid ones a focused diagnostic. A phase can bind
					// the name `from` (`import source from from './a.wasm'`). TypeScript
					// reads the phase before a `from` that no string follows
					// (`shouldParseImportPhaseModifier`), but an inline module's name can
					// follow it here (`import source from server`), so only a second
					// `from` makes it a phase.
					if (
						head_phase !== null &&
						(head_modifies ||
							(this.isContextualWithState('from', ahead) &&
								this.isContextualWithState('from', this.lookahead(3))))
					) {
						phase = head_phase;
						phase_start = enterHead.start;
						node.phase = phase;
						this.ts_eatContextualWithState(phase, 1, enterHead);
						enterHead = this.lookahead();
						ahead = this.lookahead(2);
					} else if (enterHead.type === tstt.type && this.#typeModifiesImport(ahead)) {
						// UPSTREAM(sveltejs/acorn-typescript#154): remove once a release includes the fix
						// `type`, also written with an escape: TypeScript reads the word as a
						// name and compares its text (`parseImportDeclarationOrImportEqualsDeclaration`),
						// without TS1260. acorn-typescript's `ts_eatContextualWithState`
						// declined an escaped `type`, and the name after it was unexpected.
						type_start = enterHead.start;
						this.next();
						this.importOrExportOuterKind = 'type';
						node.importKind = 'type';
						enterHead = this.lookahead();
						ahead = this.lookahead(2);
					}
					// A phase never starts an import-equals declaration: like TypeScript,
					// `import defer x = require('y')` expects `from` after `x`.
					if (phase === null && tokenIsIdentifier(enterHead.type)) {
						if (ahead.type === tt.eq) {
							this.next();
							const importNode = this.tsParseImportEqualsDeclaration(node);
							this.importOrExportOuterKind = 'value';
							return importNode;
						}
						// TypeScript also reads an import-equals declaration when neither
						// `,` nor `from` follows the name
						// (`tokenAfterImportedIdentifierDefinitelyProducesImportDeclaration`),
						// so `import a "x"` expects `=` after `a`, not `from`.
						if (ahead.type !== tt.comma && !this.#isWord(ahead, 'from')) {
							this.raise(ahead.start, TS_ERRORS.TOKEN_EXPECTED('='));
						}
					}
				}
				this.next();
				const has_clause = this.type !== tt.string;
				// Named bindings or a namespace import follow a default import, which
				// `{}` leaves no specifier for.
				let bindings_after_default = false;
				if (!has_clause) {
					node.specifiers = [];
					node.source = /** @type {AST.Literal} */ (this.parseExprAtom());
				} else {
					bindings_after_default =
						tokenIsIdentifier(this.type) && this.lookahead().type === tt.comma;
					node.specifiers = this.parseImportSpecifiers();
					this.expectContextual('from');
					if (this.type === tt.string) {
						node.source = /** @type {AST.Literal} */ (this.parseExprAtom());
					} else if (tokenIsIdentifier(this.type)) {
						const source = this.parseIdent(false);
						source.metadata ??= { path: [] };
						node.source = source;
					} else {
						this.#raiseModuleSpecifierError(this);
					}
				}
				// TypeScript reports a phase import from an inline module, or else the
				// bindings its phase doesn't allow, from the checker, so a collecting
				// parse goes on.
				if (phase !== null && node.source.type !== 'Literal') {
					this.#raiseCheckerError(
						/** @type {number} */ (node.source.start),
						TS_ERRORS.STRING_LITERAL_EXPECTED,
					);
				} else if (phase === 'defer') {
					const [first] = node.specifiers;
					if (!has_clause) {
						this.raise(phase_start, TSRX_ERRORS.IMPORT_DEFER_NAMESPACE);
					} else if (first?.type === 'ImportDefaultSpecifier') {
						this.#raiseCheckerError(phase_start, TS_ERRORS.IMPORT_DEFER_DEFAULT);
					} else if (first?.type !== 'ImportNamespaceSpecifier') {
						// Also `import defer {} from "m"`.
						this.#raiseCheckerError(phase_start, TS_ERRORS.IMPORT_DEFER_NAMED);
					}
				} else if (phase === 'source') {
					if (node.specifiers.length === 0) {
						this.#raiseCheckerError(phase_start, TS_ERRORS.IMPORT_SOURCE_BINDING);
					} else if (
						node.specifiers.length !== 1 ||
						node.specifiers[0].type !== 'ImportDefaultSpecifier'
					) {
						this.#raiseCheckerError(phase_start, TS_ERRORS.IMPORT_SOURCE_NAMED);
					}
				} else if (node.importKind === 'type' && bindings_after_default) {
					// TypeScript's checker error for `import type a, { b } from "m"`, at
					// `type` (#881), and for `import type a, {} from "m"` (#1161).
					// acorn-typescript's `parseImport`, which this replaces, raised it.
					this.#raiseCheckerError(type_start, TS_ERRORS.TYPE_IMPORT_DEFAULT_AND_NAMED);
				}
				this.parseMaybeImportAttributes(node);
				this.semicolon();
				this.finishNode(node, 'ImportDeclaration');
				this.importOrExportOuterKind = 'value';
				return node;
			}

			// UPSTREAM(sveltejs/acorn-typescript#165): remove once a release includes the fix
			/**
			 * Report a missing contextual keyword as TypeScript does: `from` after
			 * import bindings or `export *`, and `namespace` after `export as`.
			 * TypeScript reads each with `parseExpected`, which reports TS1005
			 * `'from' expected.` at the token in its place, where acorn raised
			 * `Unexpected token`. The word written with an escape is TS1260, since
			 * TypeScript's parser reads it as the keyword and acorn's
			 * `eatContextual` declines it.
			 * @type {Parse.Parser['expectContextual']}
			 */
			expectContextual(name) {
				if (this.containsEsc && this.#isWord(this, name)) {
					this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
				}
				if (!this.eatContextual(name)) {
					this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED(name));
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#165): remove once a release includes the fix
			/**
			 * `export { … }` followed by a string on the same line is missing its
			 * `from`, as TypeScript reports (`parseExportDeclaration`): after a line
			 * break, the string is the next statement. acorn's `semicolon` raised
			 * `Unexpected token` at the string. A `from` written with an escape is
			 * TS1260 (see `expectContextual`).
			 * @type {Parse.Parser['parseExportSpecifiers']}
			 */
			parseExportSpecifiers(exports) {
				const specifiers = super.parseExportSpecifiers(exports);
				if (
					(this.type === tt.string && !this.hasPrecedingLineBreak()) ||
					(this.containsEsc && this.#isWord(this, 'from'))
				) {
					this.expectContextual('from');
				}
				// UPSTREAM(sveltejs/acorn-typescript#167): remove once a release includes the fix
				if (this.isContextual('from')) {
					const specifier = this.lookahead();
					if (specifier.type !== tt.string) this.#raiseModuleSpecifierError(specifier);
				}
				return specifiers;
			}

			// UPSTREAM(sveltejs/acorn-typescript#167): remove once a release includes the fix
			/**
			 * Report the module specifier of `export * from` or `export * as ns from`
			 * when it isn't a string (see `#raiseModuleSpecifierError`), where
			 * acorn-typescript raised `Unexpected token`. A missing `from` is
			 * `expectContextual`'s.
			 * @type {Parse.Parser['parseExportAllDeclaration']}
			 */
			parseExportAllDeclaration(node, exports) {
				// `as` and the exported name come before the `from`.
				const from_index = this.isContextual('as') ? 2 : 0;
				if (
					from_index === 0
						? this.isContextual('from')
						: this.isContextualWithState('from', this.lookahead(from_index))
				) {
					const specifier = this.lookahead(from_index + 1);
					if (specifier.type !== tt.string) this.#raiseModuleSpecifierError(specifier);
				}
				return super.parseExportAllDeclaration(node, exports);
			}

			/**
			 * Report a module specifier that isn't a string as TypeScript does. It
			 * reads any expression after `from` (`parseModuleSpecifier`), and its
			 * checker reports TS1141 `String literal expected.` at it, or its parser
			 * TS1109 `Expression expected.` where no expression starts. The tree has
			 * no place for another expression, so a collecting parse stops here too.
			 * An import's name after `from` is an inline module instead.
			 * @param {{ type: Parse.TokenType, start: number }} token the current
			 *   token or a `lookahead()` snapshot
			 * @returns {never}
			 */
			#raiseModuleSpecifierError(token) {
				const starts_expression =
					token.type.startsExpr || Parser.acornTypeScript.tokenIsIdentifier(token.type);
				return this.raise(
					token.start,
					starts_expression ? TS_ERRORS.STRING_LITERAL_EXPECTED : TS_ERRORS.EXPRESSION_EXPECTED,
				);
			}

			/**
			 * True when `token`, the current token or a `lookahead()` snapshot, is
			 * the word `name`, also when written with an escape.
			 * @param {{ type: Parse.TokenType, value: unknown }} token
			 * @param {string} name
			 */
			#isWord(token, name) {
				return Parser.acornTypeScript.tokenIsIdentifier(token.type) && token.value === name;
			}

			/**
			 * True when the token after an element that starts a statement continues
			 * an expression with it, as in TSX: a binary, logical, or relational
			 * operator, `**`, `?`, or `,`, on the element's line or a later one
			 * (`<div /> > 5;`, `<div />\n+ 1;`), and `as` or `satisfies` only on the
			 * element's line, since TypeScript stops at a line break before them. A
			 * tag start is the next element (`<div /> <span />`), and so is any `<`
			 * that starts a later line, which TypeScript reads as a tag start after
			 * an element too.
			 */
			#continuesElementExpression() {
				if (
					this.type.binop != null ||
					this.type === tt.starstar ||
					this.type === tt.question ||
					this.type === tt.comma
				) {
					return (
						!this.hasPrecedingLineBreak() || !(this.type === tt.relational && this.value === '<')
					);
				}
				return (
					!this.hasPrecedingLineBreak() &&
					(this.isContextual('as') || this.isContextual('satisfies'))
				);
			}

			/**
			 * Finish the expression statement that an element starts, with the element
			 * as the leftmost operand, as `parseExpression` would have from its atom.
			 * @param {AST.Node} element
			 * @returns {AST.ExpressionStatement}
			 */
			#parseElementExpressionStatement(element) {
				const start = /** @type {number} */ (element.start);
				const start_loc = /** @type {AST.SourceLocation} */ (element.loc).start;
				let expression = /** @type {AST.Expression} */ (element);
				// Acorn reads `**` with the unary operand before it, not as a binop.
				if (this.eat(tt.starstar)) {
					expression = this.buildBinary(
						start,
						start_loc,
						expression,
						this.parseMaybeUnary(null, false, false, false),
						'**',
						false,
					);
				}
				expression = this.parseExprOp(expression, start, start_loc, -1, false);
				expression = this.parseConditional(expression, start, start_loc, false);
				if (this.type === tt.comma) {
					const sequence = /** @type {AST.SequenceExpression} */ (
						this.startNodeAt(start, start_loc)
					);
					sequence.expressions = [expression];
					while (this.eat(tt.comma)) {
						sequence.expressions.push(this.parseMaybeAssign(false));
					}
					expression = this.finishNode(sequence, 'SequenceExpression');
				}
				const statement = /** @type {AST.ExpressionStatement} */ (
					this.startNodeAt(start, start_loc)
				);
				return /** @type {AST.ExpressionStatement} */ (
					this.parseExpressionStatement(statement, expression)
				);
			}

			/**
			 * The `let`, `const`, `using` or `await using` declaration that TypeScript's
			 * parser reads where a statement starts, or `null`. acorn reads `let`
			 * before a name as one only in a statement list, and rejects the others
			 * after `if (…)`, a loop head or `else`, where TypeScript's checker
			 * reports TS1156 `'let' declarations can only be declared inside a
			 * block.`
			 * @returns {string | null}
			 */
			#blockScopedDeclarationKind() {
				if (this.containsEsc) return null;
				if (this.isContextual('let')) return this.isLet() ? 'let' : null;
				if (this.type === tt._const) {
					const next = this.lookahead();
					return next.type === tt.braceL ||
						next.type === tt.bracketL ||
						(Parser.acornTypeScript.tokenIsIdentifier(next.type) && next.value !== 'enum')
						? 'const'
						: null;
				}
				return this.isAwaitUsing?.(false) ? 'await using' : this.isUsing?.(false) ? 'using' : null;
			}

			/**
			 * A token that starts no statement where a statement in a list starts
			 * (`isStartOfStatement`), and an empty statement for it when collecting,
			 * or `null`:
			 *
			 * - a modifier before a name or keyword on its line, where TypeScript's
			 *   parser reads no declaration (`accessor x;`), where acorn read a name
			 *   and failed after it;
			 * - `export` before anything TypeScript's parser reads no declaration
			 *   from (`export foo;`, `export declare @dec class A {}`), where acorn
			 *   failed after it.
			 *
			 * TypeScript reports the list's error at the token
			 * (`parsingContextErrors`), TS1129 `Statement expected.` in a `case`
			 * clause and TS1128 `Declaration or statement expected.` elsewhere, skips
			 * it, and reads on from the next token
			 * (`abortParsingListOrMoveToNextToken`). A strict parse throws the
			 * error. A collecting one records it over the token, as a syntax error,
			 * and reads the token as an empty statement, so the list reads on from
			 * the next token as TypeScript's does, and the editor keeps the file.
			 * The declaration after `export` that `parseExportDeclaration` reads is
			 * no item of a list, so a mistake there still throws.
			 * @returns {AST.EmptyStatement | null}
			 */
			#checkStatementStart() {
				if (!this.#startsNoStatement()) return null;
				const error =
					(this.currentScope().flags & SCOPE_SWITCH) !== 0
						? TS_ERRORS.STATEMENT_EXPECTED
						: TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED;
				const errors = this.#errors;
				if (
					!errors ||
					!this.#recoversStatementStart ||
					this.start === this.#exportedDeclarationStart
				) {
					this.raise(this.start, error);
				}
				// Held with the checker errors around it, as a syntax error, which
				// comes before them (see `#releaseErrors`), and stays when they go (see
				// `#abandonHeldErrors`).
				const record = this.#hold.held ?? errors;
				const count = record.length;
				this.#recordCheckerLevelError(this.start, this.end, error);
				if (record.length > count) {
					held_syntax_errors.add(record[record.length - 1]);
					statement_start_errors.add(record[record.length - 1]);
				}
				const node = /** @type {AST.EmptyStatement} */ (this.startNode());
				// The next token starts a statement, where an expression can start (a
				// regular expression, an element), as after a `;`. An escaped `export`
				// gets this error alone: TypeScript reports its escape at the same
				// place, and so not at all.
				this.exprAllowed = true;
				this.next(true);
				const statement = this.finishNode(node, 'EmptyStatement');
				skipped_statement_starts.add(statement);
				return statement;
			}

			/**
			 * Whether the current token starts no statement in a list (see
			 * `#checkStatementStart`).
			 */
			#startsNoStatement() {
				if (this.type === tt._export) return !this.#startsDeclaration();
				if (
					!Parser.acornTypeScript.tokenIsIdentifier(this.type) ||
					this.containsEsc ||
					!STATEMENT_START_MODIFIERS.has(/** @type {string} */ (this.value))
				) {
					return false;
				}
				const next = this.lookahead();
				return (
					(Parser.acornTypeScript.tokenIsIdentifier(next.type) ||
						next.type.keyword !== undefined) &&
					!this.#lineBreakAfter(this.end) &&
					this.#readDeclarationModifiers(0) === null
				);
			}

			/**
			 * Records the statement's `context` (see `#inStatementList`), and where it
			 * starts, for `#parseJSXControlFlowValue`. Its first token is already
			 * read, and may have pushed a context.
			 * @type {Parse.Parser['parseStatement']}
			 */
			parseStatement(context, topLevel, exports) {
				const outer = this.#statementContext;
				const outer_context_depth = this.#statementContextDepth;
				const outer_open_brackets = this.#statementOpenBrackets;
				const start = this.start;
				// An item of the module's or a namespace's body: acorn's `parseTopLevel`
				// and acorn-typescript's `tsParseModuleBlock` pass `topLevel`, which the
				// body of an `if`, a loop or a label never has. The declaration after a
				// modifier that `tsParseDeclaration` reads, or after `export` or `export
				// declare` (see `parseExportDeclaration`), is part of the statement that
				// holds the modifier, reported with it.
				const nested_module_allowed =
					topLevel === true ||
					start === this.#declarationAfterAbstractStart ||
					(this.#exportedDeclarationStart !== -1 &&
						(start === this.#exportedDeclarationStart ||
							this.lastTokStart === this.#exportedDeclarationStart));
				// TypeScript's checker reports a namespace or module there, and nothing
				// else about it (`checkModuleDeclaration`), before the errors in it,
				// which are held until it's read. A syntax error still comes first.
				const place = nested_module_allowed ? null : this.#moduleDeclarationPlace();
				// A `using` declaration with a binding pattern: TS1492 at the pattern
				// goes after a syntax error in the statement, which TypeScript reports
				// alone (`using {x} y;`), and after TS2852 at an `await` in a namespace,
				// which `finishNode` reports (see `parseVarId`).
				const using_pattern = this.#startsUsingPattern();
				this.#statementContext = context ?? null;
				this.#statementContextDepth = this.context.length - this.#currentTokenContextCount();
				this.#statementOpenBrackets = this.#openBrackets;
				// A `@for`'s body is a directive body (see `parseBlock`). Its head is
				// code: a block there, such as a function's body, is a block.
				const for_directive_body =
					context === 'for' && this.#forDirectiveLabels.has(this.labels[this.labels.length - 1]);
				if (for_directive_body) this.#templateControlFlowBlockDepth++;
				const read = () => {
					const statement = this.#parseStatement(context, topLevel, exports);
					const node = /** @type {AST.Node | undefined} */ (statement);
					if (
						!nested_module_allowed &&
						node?.type === 'TSModuleDeclaration' &&
						// acorn-typescript reads `declare global;` as a global augmentation
						// without a body, where TypeScript reads two names.
						(node.kind !== 'global' || node.body)
					) {
						if (place) {
							this.#raiseCheckerError(place.start, place.error, place.end);
						} else {
							// One the tokens don't show, such as one after decorators, or
							// one acorn-typescript reads after `declare` on the line before.
							const at = /** @type {number} */ (node.start);
							this.#raiseCheckerError(
								at,
								module_declaration_place_error(node),
								word_end(this.input, at),
							);
						}
					}
					return statement;
				};
				try {
					if (!place && !using_pattern) return read();
					/** @type {CompileError[]} */
					const held = [];
					const statement = this.#holdingErrors(held, read);
					if (using_pattern) this.#releaseUsingErrors(held);
					else this.#releaseErrors(held);
					return statement;
				} finally {
					if (for_directive_body) this.#templateControlFlowBlockDepth--;
					this.#statementContext = outer;
					this.#statementContextDepth = outer_context_depth;
					this.#statementOpenBrackets = outer_open_brackets;
				}
			}

			/**
			 * Report the errors held while a `using` declaration was read. A syntax
			 * error that a collecting parse records and reads on after (TS17021,
			 * `held_syntax_errors`) comes first, and without TS1492 at a binding
			 * pattern (see `parseVarId`): TypeScript reports a syntax error alone.
			 * A strict parse throws it. Otherwise they come by position.
			 * @param {CompileError[]} held
			 */
			#releaseUsingErrors(held) {
				const syntax = held.filter((error) => held_syntax_errors.has(error));
				if (syntax.length === 0) {
					this.#releaseErrors(held);
					return;
				}
				this.#releaseErrors(syntax);
				this.#releaseErrors(
					held.filter(
						(error) =>
							!held_syntax_errors.has(error) &&
							!(error.code === 'TS1492' && deferred_errors.has(error)),
					),
				);
			}

			/**
			 * Whether the `using` of a declaration after modifiers (see
			 * `#readModifiedDeclaration`) comes in the next few tokens before a
			 * binding pattern, its first declarator's.
			 */
			#usingPatternAhead() {
				for (let ahead = 0; ahead < 8; ahead++) {
					const token = ahead === 0 ? this.getCurLookaheadState() : this.lookahead(ahead);
					if (token.type === tt.name && token.value === 'using') {
						return this.lookahead(ahead + 1).type === tt.braceL;
					}
					if (token.type === tt.eof) return false;
				}
				return false;
			}

			/**
			 * Whether a `using` or `await using` declaration whose first declarator
			 * is a binding pattern starts at the current token.
			 */
			#startsUsingPattern() {
				if (this.isContextual('using')) {
					return !!this.isUsing?.(false) && this.lookahead().type === tt.braceL;
				}
				return (
					this.isContextual('await') &&
					!!this.isAwaitUsing?.(false) &&
					this.lookahead(2).type === tt.braceL
				);
			}

			/**
			 * Whether the var scope is a class `static` block's: acorn-typescript
			 * gives a namespace's scope `SCOPE_CLASS_STATIC_BLOCK` too.
			 */
			#inClassStaticBlock() {
				const { flags } = this.currentVarScope();
				return (flags & SCOPE_CLASS_STATIC_BLOCK) !== 0 && (flags & TS_SCOPE_TS_MODULE) === 0;
			}

			/**
			 * @type {Parse.Parser['parseReturnStatement']}
			 */
			parseReturnStatement(node) {
				const reading_static_block_return = this.#readingStaticBlockReturn;
				// TypeScript reports a `return` outside a function, which TSRX allows
				// at the top level (TS1108), and doesn't check its operand either.
				if (!this.inFunction && !this.#inClassStaticBlock()) {
					this.#readingStaticBlockReturn = true;
				}
				let statement;
				try {
					statement = super.parseReturnStatement(node);
				} finally {
					this.#readingStaticBlockReturn = reading_static_block_return;
				}
				this.#checkInlinedCodeBlockLabels(/** @type {AST.ReturnStatement} */ (statement).argument);
				return statement;
			}

			/**
			 * Every target inlines a returned code-only `@{ … }`, and a code-only
			 * `@{ … }` child of a returned fragment, before the `return`, in the same
			 * function, so a label in it can't reuse the name of a label around the
			 * `return`, as in any block (TS1114). In every other template body it can
			 * (see `#parseCodeBlockBody`).
			 * @param {AST.Node | null | undefined} argument
			 */
			#checkInlinedCodeBlockLabels(argument) {
				// Only the labels in the same template body as the `return` share its
				// function once lowered. A `return` inlined in turn takes in this one's
				// blocks, and checks them against the labels around it.
				const outer = new Set(
					this.labels
						.slice(this.#outerLabelCount())
						.map((label) => label.name)
						.filter(Boolean),
				);
				if (outer.size === 0) return;
				/** @type {AST.Node[]} */
				const labels = [];
				for (const block of get_inlined_code_blocks(argument)) {
					collect_inlined_labels(block, labels);
				}
				for (const label of labels) {
					const name = /** @type {AST.LabeledStatement} */ (label).label.name;
					if (outer.has(name)) {
						this.raise(
							/** @type {number} */ (/** @type {AST.LabeledStatement} */ (label).label.start),
							`Label '${name}' is already declared`,
						);
					}
				}
			}

			/**
			 * How many of `this.labels` are outside the template body being read.
			 * @returns {number}
			 */
			#outerLabelCount() {
				return this.#labelFloor?.labels === this.labels ? this.#labelFloor.length : 0;
			}

			// UPSTREAM(sveltejs/acorn-typescript#175): remove once a release includes the fix
			/**
			 * A TypeScript word after `break` or `continue` on its line is a label, as
			 * any other name (see `#parseStatement`): acorn takes one only from a name
			 * token, so `break namespace;` failed with `Unexpected token`. This is
			 * acorn's method for these words.
			 * @type {Parse.Parser['parseBreakContinueStatement']}
			 */
			parseBreakContinueStatement(node, keyword) {
				const outer = this.#jumpStatement;
				const statement = /** @type {AST.BreakStatement | AST.ContinueStatement} */ (node);
				this.#jumpStatement = statement;
				try {
					return this.#parseBreakContinueStatement(statement, keyword);
				} finally {
					this.#jumpStatement = outer;
				}
			}

			/**
			 * TypeScript's checker error for a `break` or `continue` with no target
			 * (`checkGrammarBreakOrContinueStatement`), which acorn reports as
			 * `Unsyntactic break` or `Unsyntactic continue` (TS1105, TS1104 for any
			 * of them). TypeScript looks for the target in the statements around it
			 * up to the function or class `static` block it's in, if any: past one,
			 * TS1107; a `continue`'s label on a statement that isn't a loop, TS1115;
			 * a label no statement around has, TS1116 for `break` and TS1115 for
			 * `continue`; and none at all, TS1105 and TS1104. acorn's `labels` are
			 * those up to the function or `static` block, and a namespace isn't one.
			 * @param {AST.BreakStatement | AST.ContinueStatement} statement
			 * @param {boolean} is_break
			 * @returns {Diagnostic}
			 */
			#jumpError(statement, is_break) {
				const label = statement.label?.name;
				if (label !== undefined && !is_break && this.labels.some((other) => other.name === label)) {
					return TS_ERRORS.CONTINUE_LABEL_NOT_LOOP;
				}
				for (let i = this.scopeStack.length - 1; i >= 0; i--) {
					const { flags } = this.scopeStack[i];
					if (flags & TS_SCOPE_TS_MODULE) continue;
					if (flags & (SCOPE_FUNCTION | SCOPE_CLASS_STATIC_BLOCK)) {
						return TS_ERRORS.JUMP_ACROSS_FUNCTION;
					}
				}
				if (label !== undefined) {
					return is_break ? TS_ERRORS.BREAK_LABEL_NOT_FOUND : TS_ERRORS.CONTINUE_LABEL_NOT_LOOP;
				}
				return is_break ? TS_ERRORS.BREAK_OUTSIDE_LOOP : TS_ERRORS.CONTINUE_OUTSIDE_LOOP;
			}

			/**
			 * @param {AST.BreakStatement | AST.ContinueStatement} node
			 * @param {string} keyword
			 * @returns {AST.BreakStatement | AST.ContinueStatement}
			 */
			#parseBreakContinueStatement(node, keyword) {
				const label = this.lookahead();
				if (
					label.type === tt.name ||
					label.type === tstt.enum ||
					!Parser.acornTypeScript.tokenIsIdentifier(label.type) ||
					this.#lineBreakAfter(this.end)
				) {
					return super.parseBreakContinueStatement(node, keyword);
				}
				const is_break = keyword === 'break';
				const statement = /** @type {AST.BreakStatement | AST.ContinueStatement} */ (node);
				this.next();
				this.type = tt.name;
				const name = this.parseIdent();
				statement.label = name;
				this.semicolon();
				if (
					!this.labels.some(
						(label) => label.name === name.name && (is_break || label.kind === 'loop'),
					)
				) {
					this.raise(/** @type {number} */ (statement.start), `Unsyntactic ${keyword}`);
				}
				return this.finishNode(statement, is_break ? 'BreakStatement' : 'ContinueStatement');
			}

			/**
			 * Records where the label starts, for the statement it labels (see
			 * `#parseStatement`).
			 * @type {Parse.Parser['parseLabeledStatement']}
			 */
			parseLabeledStatement(node, maybeName, expr, context) {
				this.#labelStarts.push(/** @type {number} */ (expr.start));
				// acorn reports a label that one around it already has; a label outside
				// the template body being read isn't around it once lowered, so it
				// can't see that one while it checks.
				/** @type {Array<{ name: string }>} */
				const hidden = [];
				const floor = this.#outerLabelCount();
				for (let i = 0; i < floor; i++) {
					const label = /** @type {{ name: string }} */ (this.labels[i]);
					if (label.name === maybeName) {
						hidden.push(label);
						label.name = '';
					}
				}
				try {
					return super.parseLabeledStatement(node, maybeName, expr, context);
				} finally {
					for (const label of hidden) label.name = maybeName;
					this.#labelStarts.pop();
				}
			}

			/**
			 * @type {Parse.Parser['parseStatement']}
			 */
			#parseStatement(context, topLevel, exports) {
				// A statement without a `context` is the next one in a block, `case`, or
				// module body (the program's own loop stops at the end of the input): at
				// the end of the input, the body's `}` is missing. A statement that
				// follows `if (…)`, `else`, a loop head, or a label (`context`) keeps
				// acorn's `Unexpected token`, where TypeScript reports a missing
				// expression.
				if (context == null && this.type === tt.eof) {
					this.#raiseClosingBraceExpected();
				}
				if (context == null) {
					const skipped = this.#checkStatementStart();
					if (skipped) return /** @type {AST.Statement} */ (/** @type {unknown} */ (skipped));
				} else {
					const kind = this.#blockScopedDeclarationKind();
					if (kind !== null) {
						// TypeScript's parser reads the declaration. After a label, its
						// binder reports TS1344 at the label (`checkStrictModeLabeledStatement`).
						// Its checker reports TS1156, also after a label that is itself the
						// body of an `if` or a loop (`iflabel`), but not after one in a list
						// (`checkGrammarForDisallowedBlockScopedVariableStatement`).
						if (context.includes('label')) {
							this.#raiseCheckerError(
								/** @type {number} */ (this.#labelStarts.at(-1)),
								TS_ERRORS.LABEL_NOT_ALLOWED,
							);
						}
						if (context !== 'label') {
							this.#raiseCheckerError(
								this.start,
								TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK(kind),
							);
						}
						context = undefined;
					}
				}
				if (this.type === tstt.jsxTagStart) {
					if (this.#forceScriptJSXElementDepth > 0) {
						return /** @type {AST.Statement} */ (
							/** @type {unknown} */ (super.parseStatement(context, topLevel, exports))
						);
					}

					const tag_start = this.start;
					this.next();
					// A closing tag where a statement starts, reported at its `<` as in an
					// expression (see `jsx_parseElement`).
					if (this.value === '/') this.unexpected(tag_start);
					const node = this.parseElement();

					if (!node) {
						this.unexpected();
					}
					if (
						this.#functionBodyDepth > 0 &&
						node.type === 'JSXFragment' &&
						this.curContext() === b_stat
					) {
						this.#popContext();
						if (this.curContext() === tstc.tc_expr) {
							this.#popContext();
						}
						if (this.curContext() === b_stat) {
							this.#popContext();
						}
					}
					if (this.#continuesElementExpression()) {
						return this.#parseElementExpressionStatement(node);
					}
					// The body of an `if`, `else`, loop or label (a `context`) ends at its
					// `;`, as an expression statement's does, so `if (x) <a />; else <b />;`
					// and `do <a />; while (x);` read as in TSX (#924). In a statement list,
					// a `;` after an element stays an empty statement.
					if (context != null) this.eat(tt.semi);
					return node;
				}

				if (
					this.input.charCodeAt(this.start) === CharCode.at &&
					(this.#isCodeBlockStart(this.start) || this.#isJSXControlFlowDirectiveStart())
				) {
					const node = /** @type {AST.ExpressionStatement} */ (this.startNode());
					node.expression = /** @type {AST.Expression} */ (this.parseExpression());
					this.semicolon();
					return /** @type {AST.ExpressionStatement} */ (
						this.finishNode(node, 'ExpressionStatement')
					);
				}

				if (this.#collect && this.type === tstt.at) {
					// Decorators (see `parseDecorators`).
					return this.#parseDecoratedStatement(() =>
						super.parseStatement(context, topLevel, exports),
					);
				}

				if (context == null && this.start !== this.#declarationAfterAbstractStart) {
					// Modifiers before a declaration that acorn-typescript doesn't read (see
					// `#parseModifiedStatement`), unless they follow the `abstract` that
					// `tsParseDeclaration` reports.
					const read = this.#readModifiedDeclaration(false);
					if (read) {
						return this.#parseModifiedStatement(
							read,
							/** @type {Record<string, boolean> | undefined} */ (/** @type {unknown} */ (exports)),
						);
					}
				}

				this.#checkEscapedDeclarationKeyword();

				if (
					(this.type === tstt.type || this.type === tstt.namespace || this.type === tstt.module) &&
					this.#isDeclarationNamedOperator()
				) {
					const node = this.startNode();
					const alias = this.type === tstt.type;
					this.next(); // `type`, `namespace` or `module`
					return /** @type {AST.Statement} */ (
						/** @type {unknown} */ (
							alias
								? this.tsParseTypeAliasDeclaration(node)
								: this.tsParseModuleOrNamespaceDeclaration(node)
						)
					);
				}

				// UPSTREAM(sveltejs/acorn-typescript#175): remove once a release includes the fix
				// A TypeScript word before `:` is a label, as any other name: acorn
				// takes a label only from a name token, and acorn-typescript gives
				// these words their own, so `namespace: for (;;) {}` failed with
				// `';' expected.` at the `:`. `enum` is a reserved word.
				if (
					this.type !== tt.name &&
					this.type !== tstt.enum &&
					Parser.acornTypeScript.tokenIsIdentifier(this.type) &&
					this.lookahead().type === tt.colon
				) {
					this.type = tt.name;
				}

				const start = this.start;
				const read = () => {
					const statement = super.parseStatement(context, topLevel, exports);
					// The body of an `if`, a loop or a label: `declare` there is TS1184, as
					// in a block (see `#readsModifiedDeclaration`), which acorn-typescript
					// reads without an error (#1264).
					if (
						context != null &&
						/** @type {{ declare?: boolean }} */ (statement).declare &&
						statement.start === start &&
						// A namespace or module there is reported only for its place (see
						// `parseStatement`).
						/** @type {AST.Node} */ (statement).type !== 'TSModuleDeclaration'
					) {
						this.#raiseCheckerError(start, TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE);
					}
					return statement;
				};
				if (context == null || this.value !== 'declare') return read();
				// The errors in the declaration come after TS1184 at its start.
				/** @type {CompileError[]} */
				const held = [];
				const statement = this.#holdingErrors(held, read);
				this.#releaseErrors(held);
				return statement;
			}

			// UPSTREAM(sveltejs/acorn-typescript#145): remove once a release includes the fix
			// UPSTREAM(sveltejs/acorn-typescript, not reported yet): remove once a release
			// includes the fix
			/**
			 * Whether the current token, `type`, `namespace` or `module`, starts a
			 * type alias or a namespace named `as` or `satisfies`. TypeScript reads
			 * these words before a name on the same line as a declaration
			 * (`isDeclaration`), and these are names. acorn-typescript reads the
			 * start of a statement as an expression first and makes a declaration of
			 * the word and the name after it, but it read `as` or `satisfies` after
			 * the expression `type` as an operator, so `type as = 1;` failed at `=`,
			 * and `type as number;` parsed as an expression, where TypeScript expects
			 * the alias's `=` (TS1005) (sveltejs/acorn-typescript#145). So did
			 * `namespace as {}`, which compiled to the expression `namespace as {};`,
			 * and inside a function had no error where TypeScript reports the
			 * namespace there (TS1235).
			 */
			#isDeclarationNamedOperator() {
				const next = this.lookahead();
				return (
					next.type === tt.name &&
					(next.value === 'as' || next.value === 'satisfies') &&
					!this.#lineBreakAfter(this.end)
				);
			}

			/**
			 * @type {Parse.Parser['parseBlock']}
			 */
			parseBlock(createNewLexicalScope, node, exitStrict) {
				const parent = this.#path.at(-1);

				// `#templateControlFlowBlockDepth` alone decides here — don't also
				// require `#isNativeTemplateNode(parent)`: a directive body's own
				// parsing (`#parseTemplateControlFlowBlock`) empties `#path`, so for
				// a `@for` nested inside another directive's branch, `parent` is
				// `undefined` and that check would skip this redirect, dropping the
				// `@for`'s body into plain statement parsing (nested directives then
				// land in expression position instead of template position). The
				// depth counter is set only around a `@for`'s own body and `@empty`
				// clause, not its head, so plain JS `for` loops and the blocks in the
				// head (`@for (const x of xs.filter((x) => { … }))`) can't
				// false-positive.
				if (this.#templateControlFlowBlockDepth > 0) {
					this.#templateControlFlowBlockDepth--;
					try {
						return this.#parseTemplateControlFlowBlock(createNewLexicalScope, node, exitStrict);
					} finally {
						this.#templateControlFlowBlockDepth++;
					}
				}

				if (this.#functionBodyDepth > 0 && this.#isNativeTemplateNode(parent)) {
					let pushed_statement_context = false;
					if (this.curContext() !== b_stat) {
						this.context.push(b_stat);
						pushed_statement_context = true;
					}
					try {
						return super.parseBlock(createNewLexicalScope, node, exitStrict);
					} finally {
						if (pushed_statement_context && this.curContext() === b_stat) {
							this.#popContext();
						}
					}
				}

				return super.parseBlock(createNewLexicalScope, node, exitStrict);
			}

			/**
			 * Report a missing `}` at the current token as TypeScript does, with
			 * `'}' expected.` instead of acorn's `Unexpected token`.
			 * @returns {never}
			 */
			#raiseClosingBraceExpected() {
				return this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('}'));
			}

			/**
			 * Consume the `}` of an expression container (`{value}`, `{...spread}`, or
			 * a `{name}` attribute), which holds a single expression: whatever token
			 * is in its place, the `}` is missing, as TypeScript reports.
			 */
			#expectContainerClosingBrace() {
				if (!this.eat(tt.braceR)) {
					this.#raiseClosingBraceExpected();
				}
			}

			/**
			 * Parse an element of a `{ … }` list: a property, a named import or
			 * export, or an enum, interface, or type literal member. At the end of the
			 * input, the list's `}` is missing. Records where the element ends for
			 * `expect`.
			 * @template T
			 * @param {() => T} parse
			 * @returns {T}
			 */
			#parseBraceListElement(parse) {
				if (this.type === tt.eof) {
					this.#raiseClosingBraceExpected();
				}
				const element = parse();
				this.#braceListElementEnd = this.lastTokEnd;
				return element;
			}

			/**
			 * Type arguments after `?.` with no `(` after them: acorn-typescript's
			 * `parseSubscript` passes a line and column where acorn's `unexpected`
			 * takes a position, so the error said `Unexpected token (1:NaN)` (#884).
			 * Report TypeScript's error instead: TS1358 before a template literal
			 * (`` a?.<T>`c` ``), TS1003 `Identifier expected.` at the `<` where
			 * TypeScript reads no type arguments there (`a?.<T>[0]`, see
			 * `#canFollowTypeArguments`), and otherwise TS1005 `'(' expected.` at
			 * the token after them.
			 * @param {number | AST.Position} [pos]
			 * @returns {never}
			 */
			unexpected(pos) {
				if (pos !== undefined && typeof pos === 'object') {
					if (this.type === tt.backQuote) {
						this.raise(this.start, TS_ERRORS.OPTIONAL_CHAIN_TAGGED_TEMPLATE);
					}
					if (!this.#canFollowTypeArguments()) {
						this.raise(this.#typeArgumentsStart, TS_ERRORS.IDENTIFIER_EXPECTED);
					}
					this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('('));
				}
				return super.unexpected(pos);
			}

			/**
			 * Records where type arguments in an expression start (see `unexpected`).
			 * @type {Parse.Parser['tsParseTypeArgumentsInExpression']}
			 */
			tsParseTypeArgumentsInExpression() {
				this.#typeArgumentsStart = this.start;
				return super.tsParseTypeArgumentsInExpression();
			}

			/**
			 * Whether TypeScript's parser takes `<…>` before the current token, other
			 * than `(` or a template literal, as type arguments
			 * (`canFollowTypeArgumentsInExpression`): not before `<`, `>`, `+` or
			 * `-`, and otherwise after a line break, before a binary operator, or
			 * before a token that doesn't start an expression.
			 */
			#canFollowTypeArguments() {
				const value = typeof this.value === 'string' ? this.value : '';
				if (
					this.type === tt.plusMin ||
					this.type === tstt.jsxTagStart ||
					((this.type === tt.relational || this.type === tt.bitShift || this.type === tt.assign) &&
						(value === '<' || value.startsWith('>')))
				) {
					return false;
				}
				return (
					this.hasPrecedingLineBreak() ||
					this.type.binop != null ||
					this.isContextual('as') ||
					this.isContextual('satisfies') ||
					!this.type.startsExpr
				);
			}

			/**
			 * A statement followed by another token on its line, where acorn throws
			 * `Unexpected token` (#1053). TypeScript's parser reports TS1005
			 * `';' expected.` at the token, or `',' expected.` after a variable
			 * declaration's declarator, which a `,` would continue, unless the token
			 * is `=>`, `in` or `of`. After an
			 * expression statement's or a `throw`'s lone name it reports TS1434
			 * `Unexpected keyword or identifier.` at the name, TS1435 with the keyword
			 * it takes the name for (`cosnt x = 1;`), or TS1440 after `let`
			 * (`parseErrorForMissingSemicolonAfter`). After the name `declare` it
			 * reports nothing, and the next statement starts at the token (see
			 * `tsParseExpressionStatement`).
			 * @type {Parse.Parser['semicolon']}
			 */
			semicolon() {
				if (this.eat(tt.semi) || this.insertSemicolon()) return;
				if (this.lastTokStart === this.#nameDeclareStart) return;
				// `=>`, `in` and `of` end a declaration list too (`isListTerminator`).
				if (
					this.lastTokEnd === this.#declaratorEnd &&
					this.type !== tt.arrow &&
					this.type !== tt._in &&
					!this.isContextual('of')
				) {
					this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED(','));
				}
				// TypeScript reads a name with the escapes in it decoded (`idText`),
				// except a keyword that starts another statement there.
				const raw = this.input.slice(this.lastTokStart, this.lastTokEnd);
				const decoded = raw.includes('\\') ? decode_identifier_name(raw) : null;
				let keyword_error = null;
				if (decoded && this.lastTokStart === this.#statementExpressionStart) {
					try {
						keyword_error = this.#escapedKeywordError(decoded);
					} catch {
						// A scanner error ahead, which the statement's own error comes
						// before.
					}
				}
				if (keyword_error) {
					// On the word, as TypeScript reports it.
					try {
						this.raise(this.lastTokStart, keyword_error);
					} catch (thrown) {
						/** @type {{ end?: number }} */ (thrown).end = this.lastTokEnd;
						throw thrown;
					}
				}
				const name = decoded && !this.#escapedKeywordStartsStatement(decoded) ? decoded : raw;
				if (
					this.lastTokStart === this.#statementExpressionStart &&
					regex_plain_name.test(name) &&
					!this.keywords.test(name) &&
					!NAMES_WITH_OWN_MISSING_SEMICOLON_ERROR.has(name)
				) {
					// On the name, as TypeScript reports them.
					const raise_at_name = (/** @type {Diagnostic} */ error) => {
						try {
							this.raise(this.lastTokStart, error);
						} catch (thrown) {
							/** @type {{ end?: number }} */ (thrown).end = this.lastTokEnd;
							throw thrown;
						}
					};
					if (name === 'let') raise_at_name(TS_ERRORS.VARIABLE_DECLARATION_NOT_ALLOWED);
					const suggestion = keyword_suggestion(name);
					raise_at_name(
						suggestion
							? TS_ERRORS.UNKNOWN_KEYWORD_OR_IDENTIFIER(suggestion)
							: TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER,
					);
				}
				this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED(';'));
			}

			/**
			 * TypeScript's error for `word`, the name a statement starts with,
			 * written with an escape and followed by the current token, where its
			 * parser reads the escaped keyword as the keyword, or `null`: TS1260
			 * `Keywords cannot contain escape characters.` for a modifier before a
			 * declaration on its line (`isDeclaration`: `async function f() {}`,
			 * `if (x) accessor class C {}`), `async` before a name and `=>` on its
			 * line (`isUnParenthesizedAsyncArrowFunctionWorker`), and `let`, `using`
			 * or `yield` where they start a declaration or a `yield`; and TS1128
			 * for a class member's modifier that starts no statement in a list (see
			 * `#checkStatementStart`). A `global` before a name starts a global
			 * augmentation, whose missing `{` TypeScript reports (TS1005), as here.
			 * @param {string} word
			 * @returns {Diagnostic | null}
			 */
			#escapedKeywordError(word) {
				if (this.lastTokStart === this.#throwArgumentStart) return null;
				if (word === 'let' || word === 'using') {
					return this.#escapedKeywordStartsStatement(word) ? TS_ERRORS.KEYWORD_ESCAPE : null;
				}
				if (word === 'yield') {
					// Before a name, keyword or literal on its line, which a `yield`
					// expression is outside a generator too (`isYieldExpression`).
					return (Parser.acornTypeScript.tokenIsIdentifier(this.type) ||
						this.type.keyword !== undefined ||
						this.type === tt.num ||
						this.type === tt.string) &&
						!this.hasPrecedingLineBreak()
						? TS_ERRORS.KEYWORD_ESCAPE
						: null;
				}
				if (!DECLARATION_MODIFIERS.has(word) || this.hasPrecedingLineBreak()) return null;
				// Not before `await` or `yield`, which TypeScript reads as no name, and
				// so as no arrow function's parameter, in its await or yield context.
				if (
					word === 'async' &&
					this.#isBindingName(this.getCurLookaheadState()) &&
					this.value !== 'await' &&
					this.value !== 'yield' &&
					this.lookahead().type === tt.arrow &&
					!this.#lineBreakAfter(this.end)
				) {
					return TS_ERRORS.KEYWORD_ESCAPE;
				}
				if (this.#escapedModifierStartsDeclaration()) return TS_ERRORS.KEYWORD_ESCAPE;
				// Not in a `case` clause, where TypeScript reports TS1129.
				return STATEMENT_START_MODIFIERS.has(word) &&
					this.#escapedKeywordStartsStatement(word) &&
					(this.currentScope().flags & SCOPE_SWITCH) === 0
					? TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED
					: null;
			}

			/**
			 * Whether TypeScript reads a declaration after an escaped modifier from
			 * the current token (`#startsDeclaration`), leaving out what it can't
			 * tell: a declaration named `await` or `yield`, after its modifiers and
			 * keywords, which TypeScript reads as no name in its await or yield
			 * context.
			 */
			#escapedModifierStartsDeclaration() {
				// The modifiers and keywords before the declaration's name, and the
				// name, which TypeScript doesn't read as one when it's `await` or
				// `yield`, or `enum` after a keyword that a name follows (not after
				// `const`, where it's the keyword of `const enum`). A string's value
				// isn't a name (`module "await"`). Each token read once (see
				// `#tokenAfter`).
				let previous = '';
				for (let token = this.getCurLookaheadState(); ; token = this.#tokenAfter(token)) {
					const word =
						Parser.acornTypeScript.tokenIsIdentifier(token.type) || token.type.keyword
							? /** @type {string} */ (token.value)
							: '';
					if (word === 'await' || word === 'yield') return false;
					if (word === 'enum' && previous !== 'const' && NAMED_AFTER_WORDS.has(previous)) {
						return false;
					}
					if (
						token.type === tt.eof ||
						(!(token.type === tt._export || token.type === tt._default) &&
							!DECLARATION_PREFIX_WORDS.has(word))
					) {
						break;
					}
					previous = word;
				}
				return this.#startsDeclaration();
			}

			/**
			 * Whether `word`, the name a statement starts with, written with an
			 * escape and followed by the current token, is a keyword that starts
			 * something other than an expression statement in TypeScript, which
			 * reads an escaped keyword as the keyword: a declaration (`global foo;`,
			 * `let x;`, `using x = y;`), no statement for a class member's modifier
			 * in a statement list (TS1128, see `#checkStatementStart`), or `yield`.
			 * acorn reads a name. TypeScript then reports the escape (TS1260) or
			 * TS1128, which this doesn't, so the name keeps TS1005 at the next
			 * token, as on main, and not TS1434, which TypeScript reports where it
			 * reads a name (`throw \u0067lobal foo;`, `label: \u0061ccessor foo;`).
			 * @param {string} word
			 */
			#escapedKeywordStartsStatement(word) {
				if (this.lastTokStart === this.#throwArgumentStart) return false;
				const name = Parser.acornTypeScript.tokenIsIdentifier(this.type);
				const binding = this.#isBindingName(this.getCurLookaheadState());
				switch (word) {
					case 'global':
						// Not before a keyword's name, as in `#startsDeclaration`.
						return (
							(this.type === tt.name &&
								!TYPESCRIPT_KEYWORD_NAMES.has(/** @type {string} */ (this.value))) ||
							this.type === tt.braceL ||
							this.type === tt._export
						);
					case 'let':
						return binding || this.type === tt.braceL || this.type === tt.bracketL;
					case 'using':
						return binding || this.type === tt.braceL;
					case 'yield':
						return true;
				}
				return (
					STATEMENT_START_MODIFIERS.has(word) &&
					(name || this.type.keyword !== undefined) &&
					// In a block, `case` or module body, not after `if (…)` or a label.
					this.#statementContext === null
				);
			}

			/**
			 * See `semicolon`.
			 * @type {Parse.Parser['parseExpressionStatement']}
			 */
			parseExpressionStatement(node, expr) {
				this.#statementExpressionStart = /** @type {number} */ (expr.start);
				return super.parseExpressionStatement(node, expr);
			}

			/**
			 * See `semicolon`. TypeScript reports no missing `;` after the name
			 * `declare` there either (`throw declare foo;`).
			 * @type {Parse.Parser['parseThrowStatement']}
			 */
			parseThrowStatement(node) {
				const argument = this.lookahead();
				this.#statementExpressionStart = argument.start;
				this.#throwArgumentStart = argument.start;
				if (argument.type === tstt.declare) this.#nameDeclareStart = argument.start;
				return super.parseThrowStatement(node);
			}

			/**
			 * Report a missing `}` like TypeScript wherever acorn expects one: at
			 * the end of the input, and at any token after the expression of a
			 * template literal's `${ … }`. Elsewhere a token in place of the `}` is
			 * one TypeScript reads differently (another member of a mapped type, or
			 * an import attribute without its comma) and keeps `Unexpected token`.
			 * At the end of the input, the comma expected after an element of a
			 * comma-separated `{ … }` list, and the first element of a list opened
			 * by an expected `{`, are the list's missing `}` too. A tag's `>`, expected
			 * after a closing tag's name or a self-closing tag's `/`, is missing
			 * whatever token is in its place, as TypeScript reports too.
			 * @param {Parse.TokenType} type
			 */
			expect(type) {
				if (this.type !== type) {
					if (type === tstt.jsxTagEnd) {
						this.raise(this.start, TS_ERRORS.TOKEN_EXPECTED('>'));
					}
					if (
						type === tt.braceR &&
						(this.type === tt.eof ||
							this.context.at(-1 - this.#currentTokenContextCount()) === b_tmpl)
					) {
						this.#raiseClosingBraceExpected();
					}
					if (
						type === tt.comma &&
						this.type === tt.eof &&
						this.lastTokEnd === this.#braceListElementEnd
					) {
						this.#raiseClosingBraceExpected();
					}
				}
				super.expect(type);
				// Every `{` that acorn expects opens a list, such as a `switch` body,
				// which would otherwise read its first `case` at the end of the input.
				if (type === tt.braceL && this.type === tt.eof) {
					this.#raiseClosingBraceExpected();
				}
			}

			/**
			 * @type {Parse.Parser['parseProperty']}
			 */
			parseProperty(isPattern, refDestructuringErrors) {
				// UPSTREAM(sveltejs/acorn-typescript#135): remove once a release includes the fix
				// A member of an object literal takes no decorators: TypeScript's
				// parser expects a property at the `@` (TS1136), as acorn does in an
				// object pattern. acorn-typescript reads them and hangs them off the
				// property, which the output leaves out. Throw acorn's `Unexpected
				// token` at the `@` in every mode.
				if (this.type === tstt.at) this.unexpected();
				return this.#parseBraceListElement(() => {
					if (isPattern && this.type === tt.ellipsis) {
						return /** @type {AST.Property} */ (
							/** @type {unknown} */ (this.#parseObjectPatternRest())
						);
					}
					const property = super.parseProperty(isPattern, refDestructuringErrors);
					// See `#restElementCommaError`.
					if (/** @type {AST.Node} */ (property).type === 'SpreadElement') {
						this.#noteRestElement(property, 'assignment');
					}
					return property;
				});
			}

			// UPSTREAM(sveltejs/acorn-typescript#159): remove once a release includes the fix
			/**
			 * An object binding pattern's rest element, as acorn's `parseProperty`
			 * reads it, and then what TypeScript's parser reads after it, which its
			 * checker reports:
			 * - A default (`const { ...a = 1 } = b`), TS1186 (see
			 *   `#readRestElementDefault`).
			 * - A comma, before another property (`const { ...a, b } = c`, TS2462)
			 *   or the `}`. acorn raises `Comma is not permitted after the rest
			 *   element` at it and goes on reading the properties. `raise` records
			 *   that only for a comma before the `}`, since elsewhere a rest element
			 *   ends its list. Record it at any comma here when collecting, as
			 *   `#parseBindingListPastRestElement` does for an array binding pattern
			 *   (#771), and leave the comma for `parseObj`. A strict parse throws it.
			 */
			#parseObjectPatternRest() {
				const rest = /** @type {AST.RestElement} */ (this.startNode());
				this.next();
				rest.argument = this.parseIdent(false);
				this.finishNode(rest, 'RestElement');
				if (this.type === tt.eq) this.#readRestElementDefault(rest);
				if (this.type === tt.comma) {
					this.#noteRestElement(rest, 'binding');
					const { position, error } = this.#restElementCommaError(this.start);
					this.#raiseCheckerError(position, error);
				}
				return rest;
			}

			/**
			 * A specifier that starts with `type` written with an escape is
			 * type-only, as without one (see `#readEscapedTypeModifier`).
			 * @type {Parse.Parser['parseImportSpecifier']}
			 */
			parseImportSpecifier() {
				this.#readEscapedTypeModifier();
				return this.#parseBraceListElement(() => super.parseImportSpecifier());
			}

			/**
			 * A specifier that starts with `type` written with an escape is
			 * type-only, as without one (see `#readEscapedTypeModifier`).
			 * @type {Parse.Parser['parseExportSpecifier']}
			 */
			parseExportSpecifier(exports) {
				this.#readEscapedTypeModifier();
				const specifier = this.#parseBraceListElement(() => super.parseExportSpecifier(exports));
				this.#exportSpecifierLocals.add(specifier.local);
				return specifier;
			}

			/**
			 * A word reserved only in strict mode as the local name of an export
			 * specifier (`export { public }`) is no error to TypeScript, which reads
			 * an identifier name there. acorn checks it once it knows no `from`
			 * follows (see `#raiseStrictModeReservedWord`).
			 * @type {Parse.Parser['checkUnreserved']}
			 */
			checkUnreserved(node) {
				if (!this.#exportSpecifierLocals.has(/** @type {AST.Node} */ (node))) {
					return super.checkUnreserved(node);
				}
				this.#checkingExportSpecifier = true;
				try {
					return super.checkUnreserved(node);
				} finally {
					this.#checkingExportSpecifier = false;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#154): remove once a release includes the fix
			/**
			 * Read `type` written with an escape at the start of an import or export
			 * specifier as `type`: TypeScript reads the word as a name there and
			 * compares its text (`parseImportOrExportSpecifier`), without TS1260.
			 * acorn-typescript's `parseImportSpecifier` and `parseExportSpecifier`
			 * check for `type` with `ts_isContextual`, which declines a word with an
			 * escape, and read it as the imported or exported name, so the name after
			 * it was unexpected (`import { \u0074ype a } from "m";`).
			 */
			#readEscapedTypeModifier() {
				if (this.type === tstt.type && this.containsEsc) {
					/** @type {Parse.Parser} */ (this).containsEsc = false;
				}
			}

			// UPSTREAM(sveltejs/acorn-typescript#154): remove once a release includes the fix
			/**
			 * `export import` with `type` written with an escape before the alias's
			 * name (`export import \u0074ype a = require("m");`) is a type-only
			 * import alias, as TypeScript reads it without TS1260. acorn-typescript's
			 * `parseExport` checks for `type` there with `ts_isContextual`, which
			 * declines a word with an escape, and the alias's name was unexpected.
			 * @type {Parse.Parser['tsParseImportEqualsDeclaration']}
			 */
			tsParseImportEqualsDeclaration(node, isExport) {
				if (
					isExport &&
					this.type === tstt.type &&
					this.containsEsc &&
					this.lookaheadCharCode() !== CharCode.equals
				) {
					/** @type {AST.ImportDeclaration} */ (node).importKind = 'type';
					this.importOrExportOuterKind = 'type';
					this.next();
				}
				// See `raise`.
				const outer = this.#importEqualsStart;
				this.#importEqualsStart = /** @type {number} */ (node.start);
				try {
					return super.tsParseImportEqualsDeclaration(node, isExport);
				} finally {
					this.#importEqualsStart = outer;
				}
			}

			/**
			 * @type {Parse.Parser['tsParseEnumMember']}
			 */
			tsParseEnumMember() {
				return this.#parseBraceListElement(() => super.tsParseEnumMember());
			}

			/**
			 * `get` or `set` before a property name, written with an escape, is
			 * TypeScript's TS1260 `Keywords cannot contain escape characters.`: its
			 * parser reads an accessor signature there, as acorn-typescript did,
			 * without an error (sveltejs/acorn-typescript#147).
			 * @type {Parse.Parser['tsParseTypeMember']}
			 */
			tsParseTypeMember() {
				// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
				if (
					this.containsEsc &&
					this.type === tt.name &&
					(this.value === 'get' || this.value === 'set')
				) {
					// TypeScript's `canFollowGetOrSetKeyword`.
					const next = this.lookahead().type;
					if (next === tt.bracketL || Parser.acornTypeScript.tokenIsLiteralPropertyName(next)) {
						this.raise(this.start, TS_ERRORS.KEYWORD_ESCAPE);
					}
				}
				return this.#parseBraceListElement(() => super.tsParseTypeMember());
			}

			/**
			 * Count the classes being read, for the error of a word reserved in strict
			 * mode used as a name in one (see `#raiseStrictModeReservedWord`).
			 * @type {Parse.Parser['parseClass']}
			 */
			parseClass(node, isStatement) {
				this.#classDepth++;
				try {
					return super.parseClass(node, isStatement);
				} finally {
					this.#classDepth--;
				}
			}

			/**
			 * @type {Parse.Parser['parseDecorator']}
			 */
			parseDecorator() {
				if (this.lastTokEnd !== this.#decoratorEnd) this.#decoratorsStart = this.start;
				const decorator = super.parseDecorator();
				this.#decoratorEnd = this.lastTokEnd;
				return decorator;
			}

			/**
			 * A class member at the end of the input: the class body's `}` is
			 * missing, unless a decorator came right before it, where TypeScript
			 * reports the member as missing instead.
			 *
			 * Decorators before a `;` decorate no member. TypeScript reports the
			 * member as missing right after the decorators, before any comment or
			 * space (TS1146 `Declaration expected.`), where acorn-typescript threw a
			 * TypeError.
			 *
			 * A constructor named with an escape (`\u0063onstructor() {}`) is
			 * TypeScript's TS1260 `Keywords cannot contain escape characters.`: its
			 * parser reads the `constructor` keyword there, and so a constructor
			 * even after `static`. acorn reads the constructor, or a static method,
			 * as ECMAScript does, without an error (sveltejs/acorn-typescript#147).
			 *
			 * Decorators or modifiers before a `static` block are TypeScript's checker
			 * errors, TS1206 `Decorators are not valid here.` at the first decorator,
			 * or else TS1184 `Modifiers cannot appear here.` at the first modifier
			 * (`reportObviousDecoratorErrors`, `reportObviousModifierErrors`), after
			 * any syntax error in the block, and before the checker errors in it,
			 * which are held until it's read (#1214). A strict parse
			 * throws them, and a collecting one records them and keeps the block
			 * without the modifiers, as Prettier's `typescript` parser does.
			 * acorn-typescript threw its own error for modifiers after the block's `{`
			 * in every mode, and accepted decorators.
			 * @type {Parse.Parser['parseClassElement']}
			 */
			parseClassElement(constructorAllowsSuper) {
				if (this.type === tt.eof && this.lastTokEnd !== this.#decoratorEnd) {
					this.#raiseClosingBraceExpected();
				}
				// acorn-typescript reads a `;` as no member and gives the decorators
				// before it to that `null`.
				if (this.type === tt.semi && this.lastTokEnd === this.#decoratorEnd) {
					this.raise(this.lastTokEnd, TS_ERRORS.DECLARATION_EXPECTED);
				}
				const start = this.start;
				const decorators_start =
					this.lastTokEnd === this.#decoratorEnd ? this.#decoratorsStart : -1;
				const outer_static_block_modifiers = this.#staticBlockModifiers;
				this.#staticBlockModifiers = false;
				const outer_member_decorated = this.#memberDecorated;
				this.#memberDecorated = decorators_start !== -1;
				/** @type {CompileError[] | null} */
				const held = this.#startsStaticBlockWithModifiers(decorators_start !== -1) ? [] : null;
				/** @type {ReturnType<Parse.Parser['parseClassElement']>} */
				let element;
				let modifiers;
				try {
					element = held
						? this.#holdingErrors(held, () => super.parseClassElement(constructorAllowsSuper))
						: super.parseClassElement(constructorAllowsSuper);
					modifiers = this.#staticBlockModifiers;
				} finally {
					this.#staticBlockModifiers = outer_static_block_modifiers;
					this.#memberDecorated = outer_member_decorated;
				}
				if (element?.type === 'StaticBlock') {
					if (decorators_start !== -1) {
						this.#raiseCheckerError(decorators_start, TS_ERRORS.DECORATORS_NOT_VALID_HERE);
					} else if (modifiers) {
						this.#raiseCheckerError(start, TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE);
					}
					for (const modifier of STATIC_BLOCK_MODIFIER_KEYS) {
						delete (
							/** @type {Record<string, unknown>} */ (/** @type {unknown} */ (element))[modifier]
						);
					}
				}
				if (held) this.#releaseErrors(held);
				// acorn-typescript gives a method without a body this type.
				const method_type = /** @type {string | undefined} */ (
					element?.type === 'MethodDefinition' ? element.value.type : undefined
				);
				if (
					element?.type === 'MethodDefinition' &&
					element.key.type === 'PrivateIdentifier' &&
					method_type === 'TSDeclareMethod'
				) {
					// See `exitClassBody`.
					const scope = this.privateNameStack[this.privateNameStack.length - 1];
					const names = this.#bodilessPrivateMethods.get(scope) ?? [];
					this.#bodilessPrivateMethods.set(scope, names);
					names.push(element.key.name);
				}
				// UPSTREAM(sveltejs/acorn-typescript#147): remove once a release includes the fix
				if (
					element?.type === 'MethodDefinition' &&
					!element.computed &&
					element.kind !== 'get' &&
					element.kind !== 'set' &&
					!element.value.generator &&
					element.key.type === 'Identifier' &&
					element.key.name === 'constructor' &&
					this.input.slice(element.key.start, element.key.end) !== 'constructor'
				) {
					this.raise(/** @type {number} */ (element.key.start), TS_ERRORS.KEYWORD_ESCAPE);
				}
				return element;
			}

			/**
			 * A function's own parameters (see `#ownParameterList`).
			 * @type {Parse.Parser['parseFunctionParams']}
			 */
			parseFunctionParams(node) {
				this.#readingOwnParameters(true, () => super.parseFunctionParams(node));
			}

			/**
			 * Run `read`, which reads a function or a method from its parameter list,
			 * noting the list's `(` for `parseBindingList`, and whether a parameter
			 * property on it is TS2369 whatever follows it (`outside`), what reads it
			 * (`kind`, see `parseBindingList`), and whether it's an abstract method's.
			 * @template T
			 * @param {boolean} outside
			 * @param {() => T} read
			 * @param {'function' | 'method'} [kind]
			 * @param {boolean} [abstract]
			 * @returns {T}
			 */
			#readingOwnParameters(outside, read, kind = 'function', abstract = false) {
				// After type parameters, the list starts where they end (see
				// `tsParseTypeParameters`).
				this.#ownParameterList =
					this.type === tt.parenL
						? { start: this.start, outside, kind, abstract }
						: this.tsMatchLeftRelational()
							? { start: -1, typeParametersStart: this.start, outside, kind, abstract }
							: null;
				try {
					return read();
				} finally {
					this.#ownParameterList = null;
				}
			}

			/**
			 * A parameter property anywhere but a constructor implementation is
			 * TypeScript's checker error TS2369, for each one: on a method, an
			 * accessor, an object literal's method, or a constructor without a body
			 * (an overload, or one in an ambient class). acorn-typescript reads every
			 * method's parameters with the modifiers allowed
			 * (`parseClassFunctionParams`), and reported none of these. A strict parse
			 * throws it, and a collecting one records it, as for a function's
			 * parameter (see `parseBindingList`). On a method other than a
			 * constructor, it's reported as the parameter is read, before any error
			 * in the body, which TypeScript reports after it (#1214, see
			 * `#parseAssignableListItem`).
			 * @type {Parse.Parser['parseMethod']}
			 */
			parseMethod(isGenerator, isAsync, allowDirectSuper, inClassScope, method) {
				// TypeScript reads `static constructor() {}` as a constructor, with
				// TS1089 at `static`, where acorn reads a static method. Not an
				// accessor or a generator, which it reads as a member named
				// `constructor`, as `parseClassElement` does.
				const static_constructor =
					method?.static === true &&
					method.kind === 'method' &&
					!isGenerator &&
					!method.computed &&
					method.key.type === 'Identifier' &&
					method.key.name === 'constructor';
				const outer_method_held = this.#methodHeld;
				this.#methodHeld = null;
				/** @type {AST.FunctionExpression} */
				let node;
				try {
					node = this.#readingOwnParameters(
						!(method?.kind === 'constructor' || static_constructor),
						() => super.parseMethod(isGenerator, isAsync, allowDirectSuper, inClassScope, method),
						'method',
						/** @type {{ abstract?: boolean } | undefined} */ (method)?.abstract === true,
					);
				} catch (error) {
					const held =
						/** @type {{ held: CompileError[], outer: CompileError[] | null } | null} */ (
							this.#methodHeld
						);
					this.#methodHeld = outer_method_held;
					if (held) {
						this.#hold.held = held.outer;
						this.#abandonHeldErrors(held.held, error);
					}
					throw error;
				}
				const held = /** @type {{ held: CompileError[], outer: CompileError[] | null } | null} */ (
					this.#methodHeld
				);
				this.#methodHeld = outer_method_held;
				// A strict parse that doesn't hold them throws its parameters' TS2369
				// from here (see `#parseAssignableListItem`).
				for (const error of deferred_parameter_errors.get(node.params) ?? []) {
					deferred_errors.delete(error);
				}
				if (held) {
					this.#hold.held = held.outer;
					// Without a body, as in `parseFunctionBody` (#1315).
					this.#releaseErrors(
						!node.body && this.#hasNoImplementation(node.params)
							? this.#withoutUncheckedDefaults(held.held, node.params, node.returnType)
							: held.held,
					);
				}
				// Written with an escape, TS1260 is a syntax error first (see
				// `parseClassElement`).
				// After an error of the modifiers before it, TypeScript reports none.
				const key = /** @type {AST.Identifier} */ (method?.key);
				if (
					static_constructor &&
					!members_with_modifier_errors.has(method) &&
					this.input.slice(/** @type {number} */ (key.start), key.end) === 'constructor'
				) {
					const static_start = this.input.lastIndexOf(
						'static',
						/** @type {number} */ (method.key.start),
					);
					if (static_start >= /** @type {number} */ (method.start)) {
						this.#raiseCheckerError(static_start, TS_ERRORS.MODIFIER_ON_CONSTRUCTOR('static'));
					}
				}
				if ((method?.kind === 'constructor' || static_constructor) && node.body) return node;
				for (const parameter of node.params) {
					const start =
						/** @type {AST.Node} */ (parameter).type === 'TSParameterProperty'
							? /** @type {number} */ (parameter.start)
							: this.#restParameterProperties.get(parameter);
					if (start !== undefined) {
						this.#raiseCheckerError(start, TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
					}
				}
				return node;
			}
		}

		return /** @type {Parse.ParserConstructor} */ (TSRXParser);
	};
}
