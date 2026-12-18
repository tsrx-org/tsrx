/**
 * Type definitions for TSRX's extended Acorn parser
 *
 * These types cover internal properties and static class members that aren't
 * included in Acorn's official type definitions but are used by the TSRX parser.
 *
 * Based on acorn source code: https://github.com/acornjs/acorn
 * and @sveltejs/acorn-typescript: https://github.com/sveltejs/acorn-typescript
 *
 * Usage in JSDoc: @type {Parse.Parser}
 */

import type * as acorn from 'acorn';
import type * as AST from 'estree';
import type * as ESTreeJSX from 'estree-jsx';
import type * as ESRap from 'esrap';
import type * as CoreCompiler from './index.js';
import type { RawSourceMap } from 'source-map';

type ForInit = boolean | 'await';

declare module 'acorn' {
	// Helper type for readToken method
	type ReadToken = Parse.Parser['readToken'];

	const tokContexts: Parse.TokContexts;
	class Position implements AST.Position {
		line: number;
		column: number;
		constructor(line: number, column: number);
		offset(offset: number): Position;
	}
	function isNewLine(code: number): boolean;
	/** A line break: CRLF, CR, LF, U+2028 or U+2029. */
	const lineBreak: RegExp;
	/** {@link lineBreak} with the `g` flag. */
	const lineBreakG: RegExp;

	interface Parser {
		readToken(...args: Parameters<ReadToken>): ReturnType<ReadToken>;
		parseDynamicImport(
			...args: Parameters<Parse.Parser['parseDynamicImport']>
		): ReturnType<Parse.Parser['parseDynamicImport']>;
	}

	interface Token {
		/** The tokenizer records a token's value; acorn's own types omit it. */
		value: string | number | RegExp | bigint | null;
	}
}

declare module 'esrap' {
	export function print<State, V extends CoreCompiler.Visitors<AST.Node, State>>(
		ast: AST.Node,
		visitors: V,
		options?: ESRap.PrintOptions,
	): { code: string; map: RawSourceMap };
}

declare module 'esrap/languages/tsx' {
	export default function tsx<State, V extends CoreCompiler.Visitors<AST.Node, State>>(
		options: Parse.ESRapTSOptions,
	): V;
}

declare module 'zimmerframe' {
	export function walk<State>(
		node: AST.Node,
		state: NoInfer<State>,
		visitors: CoreCompiler.Visitors<AST.Node, State>,
	): AST.Node;

	export function walk<State>(
		node: AST.CSS.Node,
		state: NoInfer<State>,
		visitors: CoreCompiler.Visitors<AST.CSS.Node, State>,
	): AST.CSS.Node;
}

export namespace Parse {
	export interface ESRapTSOptions {
		quotes?: 'double' | 'single';
		comments?: AST.Comment[];
	}

	/**
	 * Destructuring errors object used during expression parsing
	 * See: https://github.com/acornjs/acorn/blob/main/acorn/src/parseutil.js
	 */
	export interface DestructuringErrors {
		shorthandAssign: number;
		trailingComma: number;
		parenthesizedAssign: number;
		parenthesizedBind: number;
		doubleProto: number;
	}

	/**
	 * Binding type constants used in checkLVal* and declareName
	 * to determine the type of a binding
	 */
	export interface BindingType {
		/** Not a binding */
		BIND_NONE: 0;
		/** Var-style binding */
		BIND_VAR: 1;
		/** Let- or const-style binding */
		BIND_LEXICAL: 2;
		/** Function declaration */
		BIND_FUNCTION: 3;
		/** Simple (identifier pattern) catch binding */
		BIND_SIMPLE_CATCH: 4;
		/** Special case for function names as bound inside the function */
		BIND_OUTSIDE: 5;
	}

	/**
	 * Branch ID for tracking disjunction structure in regular expressions
	 * Used to determine whether a duplicate capture group name is allowed
	 * because it is in a separate branch.
	 */
	export interface BranchID {
		/** Parent disjunction branch */
		parent: BranchID | null;
		/** Identifies this set of sibling branches */
		base: BranchID;
		/** Check if this branch is separated from another branch */
		separatedFrom(alt: BranchID): boolean;
		/** Create a sibling branch */
		sibling(): BranchID;
	}

	/**
	 * Regular expression validation state
	 * Used by the parser to validate regular expression literals
	 * See: https://github.com/acornjs/acorn/blob/main/acorn/src/regexp.js
	 */
	export interface RegExpValidationState {
		/** Reference to the parser instance */
		parser: Parser;
		/** Valid flags for the current ECMAScript version */
		validFlags: string;
		/** Unicode properties data for the current ECMAScript version */
		unicodeProperties: unknown;
		/** Source pattern string of the regular expression */
		source: string;
		/** Flags string of the regular expression */
		flags: string;
		/** Start position of the regular expression in the source */
		start: number;
		/** Whether unicode flag (u) is enabled */
		switchU: boolean;
		/** Whether unicode sets flag (v) is enabled (ES2024+) */
		switchV: boolean;
		/** Whether named capture groups are enabled */
		switchN: boolean;
		/** Current position in the pattern */
		pos: number;
		/** Last integer value parsed */
		lastIntValue: number;
		/** Last string value parsed */
		lastStringValue: string;
		/** Whether the last assertion can be quantified */
		lastAssertionIsQuantifiable: boolean;
		/** Number of capturing parentheses */
		numCapturingParens: number;
		/** Maximum back reference number */
		maxBackReference: number;
		/** Map of group names to their information */
		groupNames: Record<string, BranchID[]>;
		/** Array of back reference names */
		backReferenceNames: string[];
		/** Current branch ID for tracking disjunction structure */
		branchID: BranchID | null;

		/** Reset state for a new pattern */
		reset(start: number, pattern: string, flags: string): void;
		/** Raise a validation error */
		raise(message: string): void;
		/** Get code point at position i (handles surrogate pairs if unicode mode) */
		at(i: number, forceU?: boolean): number;
		/** Get next index after position i (handles surrogate pairs if unicode mode) */
		nextIndex(i: number, forceU?: boolean): number;
		/** Get code point at current position */
		current(forceU?: boolean): number;
		/** Get code point at next position */
		lookahead(forceU?: boolean): number;
		/** Advance position to next character */
		advance(forceU?: boolean): void;
		/** Try to eat a specific character */
		eat(ch: number, forceU?: boolean): boolean;
		/** Try to eat a sequence of characters */
		eatChars(chs: number[], forceU?: boolean): boolean;
	}

	export interface Options extends Omit<acorn.Options, 'onComment' | 'ecmaVersion'> {
		tsrxOptions?: {
			collect: boolean;
			loose: boolean;
			errors: CoreCompiler.CompileError[] | undefined;
			filename: string | undefined;
			/**
			 * Collects the `[start, end]` of each line comment the tokenizer
			 * recorded that template text reads as text, which the caller drops
			 * after the parse.
			 */
			textComments?: Array<[number, number]>;
			/**
			 * Collects the `[start, end]` of the template text an element left
			 * open read that the parser reads again as code, whose comments the
			 * caller keeps as the code reads them.
			 */
			textReadAsCode?: Array<[number, number]>;
			/**
			 * Throw at a token that starts no statement where a statement in a list
			 * starts, as a strict parse does, instead of recording it and reading
			 * on: the collecting parse of the input that a strict parse reads its
			 * errors from.
			 */
			stopAtStatementStart?: boolean;
		};
		// The type has "latest" but it's converted to 1e8 at runtime
		// and if (ecmaVersion >= 2015) { ecmaVersion -= 2009 }
		// so we're making it always a number to reflect the runtime values
		ecmaVersion: number;
		onComment(
			block: boolean,
			value: string,
			start: number,
			end: number,
			start_loc: AST.Position,
			end_loc: AST.Position,
		): void;
	}

	/**
	 * `Options` as passed to the static `parse`, which takes any `ecmaVersion`
	 * acorn accepts (such as `'latest'`); acorn normalizes it to the number that
	 * the parser then reads from `options`.
	 */
	export interface ParseInputOptions extends Omit<Options, 'ecmaVersion'> {
		ecmaVersion: acorn.Options['ecmaVersion'];
	}

	/**
	 * The slots the parser stamps onto a native template node while it is still
	 * being built. The node is started before its opening tag is read, so only
	 * then does it learn whether it is an element, a style element, or a fragment;
	 * the discriminant and the opening/closing slots are written through this view
	 * rather than through the finished node types, which pin the discriminant and
	 * require a closing tag.
	 */
	export interface NativeTemplateNodeSlots {
		type: AST.NativeTSRXTemplateNode['type'];
		openingElement?: ESTreeJSX.TSRXJSXOpeningElement;
		closingElement?: ESTreeJSX.TSRXJSXClosingElement | null;
		openingFragment?: ESTreeJSX.JSXOpeningFragment;
		closingFragment?: ESTreeJSX.JSXClosingFragment | null;
		isDynamic?: boolean;
		unclosed?: boolean;
	}

	/**
	 * The two fields the parser rewrites when it retypes a parsed control-flow
	 * statement as its directive expression form (`IfStatement` ->
	 * `JSXIfExpression`, …). Rewriting a discriminant in place has no assignable
	 * cast, so the reinterpretation is confined to this shape.
	 */
	export interface JSXControlFlowDirectiveSlots {
		type: AST.JSXTemplateDirective['type'];
		statementType: AST.JSXTemplateDirective['statementType'];
	}

	/**
	 * Token context - controls how tokens are interpreted in different syntactic contexts
	 */
	export interface TokContext {
		token: string;
		isExpr: boolean;
		preserveSpace?: boolean;
		override?: ((parser: Parser) => acorn.Token) | null;
	}

	/**
	 * Token type definition
	 */
	export interface TokenType {
		label: string;
		keyword: string | undefined;
		beforeExpr?: boolean;
		startsExpr?: boolean;
		isLoop?: boolean;
		isAssign?: boolean;
		prefix?: boolean;
		postfix?: boolean;
		binop?: number | null;
		updateContext?: ((prevType: TokenType) => void) | null;
	}

	/**
	 * Acorn's built-in token contexts
	 */
	export interface TokContexts {
		/** Block statement context - `{` in statement position */
		b_stat: TokContext & { token: '{' };
		/** Block expression context - `{` in expression position (object literals) */
		b_expr: TokContext & { token: '{' };
		/** Template literal context - `${` inside template */
		b_tmpl: TokContext & { token: '${' };
		/** Parenthesized statement context - `(` in statement position */
		p_stat: TokContext & { token: '(' };
		/** Parenthesized expression context - `(` in expression position */
		p_expr: TokContext & { token: '(' };
		/** Quasi/template context - `` ` `` backtick */
		q_tmpl: TokContext & { token: '`' };
		/** Function statement context - `function` keyword in statement */
		f_stat: TokContext & { token: 'function' };
		/** Function expression context - `function` keyword in expression */
		f_expr: TokContext & { token: 'function' };
		/** Generator function expression context - `function*` in expression */
		f_expr_gen: TokContext & { token: 'function' };
		/** Generator function context - `function*` in statement */
		f_gen: TokContext & { token: 'function' };
	}

	/**
	 * Acorn's built-in token types
	 */
	export interface TokTypes {
		// Literal tokens
		num: TokenType & { label: 'num' };
		regexp: TokenType & { label: 'regexp' };
		string: TokenType & { label: 'string' };
		name: TokenType & { label: 'name' };
		privateId: TokenType & { label: 'privateId' };
		eof: TokenType & { label: 'eof' };

		// Punctuation tokens
		bracketL: TokenType & { label: '[' };
		bracketR: TokenType & { label: ']' };
		braceL: TokenType & { label: '{' };
		braceR: TokenType & { label: '}' };
		parenL: TokenType & { label: '(' };
		parenR: TokenType & { label: ')' };
		comma: TokenType & { label: ',' };
		semi: TokenType & { label: ';' };
		colon: TokenType & { label: ':' };
		dot: TokenType & { label: '.' };
		question: TokenType & { label: '?' };
		questionDot: TokenType & { label: '?.' };
		arrow: TokenType & { label: '=>' };
		template: TokenType & { label: 'template' };
		invalidTemplate: TokenType & { label: 'invalidTemplate' };
		ellipsis: TokenType & { label: '...' };
		backQuote: TokenType & { label: '`' };
		dollarBraceL: TokenType & { label: '${' };

		// Operators
		eq: TokenType & { label: '='; isAssign: true };
		assign: TokenType & { label: '_='; isAssign: true };
		incDec: TokenType & { label: '++/--'; prefix: true; postfix: true };
		prefix: TokenType & { label: '!/~'; prefix: true };
		logicalOR: TokenType & { label: '||'; binop: 1 };
		logicalAND: TokenType & { label: '&&'; binop: 2 };
		bitwiseOR: TokenType & { label: '|'; binop: 3 };
		bitwiseXOR: TokenType & { label: '^'; binop: 4 };
		bitwiseAND: TokenType & { label: '&'; binop: 5 };
		equality: TokenType & { label: '==/!=/===/!=='; binop: 6 };
		relational: TokenType & { label: '</>/<=/>='; binop: 7 };
		bitShift: TokenType & { label: '<</>>/>>>'; binop: 8 };
		plusMin: TokenType & { label: '+/-'; binop: 9; prefix: true };
		modulo: TokenType & { label: '%'; binop: 10 };
		star: TokenType & { label: '*'; binop: 10 };
		slash: TokenType & { label: '/'; binop: 10 };
		starstar: TokenType & { label: '**' };
		coalesce: TokenType & { label: '??'; binop: 1 };

		// Keywords (label matches keyword name)
		_break: TokenType & { label: 'break'; keyword: 'break' };
		_case: TokenType & { label: 'case'; keyword: 'case' };
		_catch: TokenType & { label: 'catch'; keyword: 'catch' };
		_continue: TokenType & { label: 'continue'; keyword: 'continue' };
		_debugger: TokenType & { label: 'debugger'; keyword: 'debugger' };
		_default: TokenType & { label: 'default'; keyword: 'default' };
		_do: TokenType & { label: 'do'; keyword: 'do'; isLoop: true };
		_else: TokenType & { label: 'else'; keyword: 'else' };
		_finally: TokenType & { label: 'finally'; keyword: 'finally' };
		_for: TokenType & { label: 'for'; keyword: 'for'; isLoop: true };
		_function: TokenType & { label: 'function'; keyword: 'function' };
		_if: TokenType & { label: 'if'; keyword: 'if' };
		_return: TokenType & { label: 'return'; keyword: 'return' };
		_switch: TokenType & { label: 'switch'; keyword: 'switch' };
		_throw: TokenType & { label: 'throw'; keyword: 'throw' };
		_try: TokenType & { label: 'try'; keyword: 'try' };
		_var: TokenType & { label: 'var'; keyword: 'var' };
		_const: TokenType & { label: 'const'; keyword: 'const' };
		_while: TokenType & { label: 'while'; keyword: 'while'; isLoop: true };
		_with: TokenType & { label: 'with'; keyword: 'with' };
		_new: TokenType & { label: 'new'; keyword: 'new' };
		_this: TokenType & { label: 'this'; keyword: 'this' };
		_super: TokenType & { label: 'super'; keyword: 'super' };
		_class: TokenType & { label: 'class'; keyword: 'class' };
		_extends: TokenType & { label: 'extends'; keyword: 'extends' };
		_export: TokenType & { label: 'export'; keyword: 'export' };
		_import: TokenType & { label: 'import'; keyword: 'import' };
		_null: TokenType & { label: 'null'; keyword: 'null' };
		_true: TokenType & { label: 'true'; keyword: 'true' };
		_false: TokenType & { label: 'false'; keyword: 'false' };
		_in: TokenType & { label: 'in'; keyword: 'in'; binop: 7 };
		_instanceof: TokenType & { label: 'instanceof'; keyword: 'instanceof'; binop: 7 };
		_typeof: TokenType & { label: 'typeof'; keyword: 'typeof'; prefix: true };
		_void: TokenType & { label: 'void'; keyword: 'void'; prefix: true };
		_delete: TokenType & { label: 'delete'; keyword: 'delete'; prefix: true };
	}

	/**
	 * TypeScript-specific token types added by @sveltejs/acorn-typescript
	 */
	export interface AcornTypeScriptTokTypes {
		// JSX tokens
		jsxTagStart: TokenType & { label: 'jsxTagStart' };
		jsxTagEnd: TokenType & { label: 'jsxTagEnd' };
		jsxText: TokenType & { label: 'jsxText' };
		jsxName: TokenType & { label: 'jsxName' };

		// Decorator token
		at: TokenType & { label: '@' };

		// TypeScript keyword tokens
		abstract: TokenType & { label: 'abstract' };
		as: TokenType & { label: 'as' };
		asserts: TokenType & { label: 'asserts' };
		assert: TokenType & { label: 'assert' };
		bigint: TokenType & { label: 'bigint' };
		declare: TokenType & { label: 'declare' };
		enum: TokenType & { label: 'enum' };
		global: TokenType & { label: 'global' };
		implements: TokenType & { label: 'implements' };
		infer: TokenType & { label: 'infer' };
		interface: TokenType & { label: 'interface' };
		intrinsic: TokenType & { label: 'intrinsic' };
		is: TokenType & { label: 'is' };
		keyof: TokenType & { label: 'keyof' };
		module: TokenType & { label: 'module' };
		namespace: TokenType & { label: 'namespace' };
		never: TokenType & { label: 'never' };
		out: TokenType & { label: 'out' };
		override: TokenType & { label: 'override' };
		private: TokenType & { label: 'private' };
		protected: TokenType & { label: 'protected' };
		public: TokenType & { label: 'public' };
		readonly: TokenType & { label: 'readonly' };
		require: TokenType & { label: 'require' };
		satisfies: TokenType & { label: 'satisfies' };
		symbol: TokenType & { label: 'symbol' };
		type: TokenType & { label: 'type' };
		unique: TokenType & { label: 'unique' };
		unknown: TokenType & { label: 'unknown' };
	}

	/**
	 * TypeScript-specific token contexts added by @sveltejs/acorn-typescript
	 */
	export interface AcornTypeScriptTokContexts {
		/** JSX opening tag context - `<` starting a JSX tag */
		tc_oTag: TokContext & { token: '<' };
		/** JSX closing tag context - `</` closing a JSX tag */
		tc_cTag: TokContext & { token: '</' };
		/** JSX expression context - `{` inside JSX for expressions */
		tc_expr: TokContext & { token: '{' };
	}

	/**
	 * Combined TypeScript extensions object
	 */
	export interface AcornTypeScriptExtensions {
		tokTypes: AcornTypeScriptTokTypes;
		tokContexts: AcornTypeScriptTokContexts;
		/** Whether a token type can start/continue an identifier (incl. TS soft keywords) */
		tokenIsIdentifier(token: TokenType): boolean;
		/** Whether a token type can be a literal property name: a name, a keyword, a string or a number */
		tokenIsLiteralPropertyName(token: TokenType): boolean;
		/** Whether a token type is a name or a keyword (incl. TS soft keywords) */
		tokenIsKeywordOrIdentifier(token: TokenType): boolean;
		/** Whether a token type is a type operator: `keyof`, `readonly` or `unique` */
		tokenIsTSTypeOperator(token: TokenType): boolean;
	}

	export interface AcornTypeScriptFunctionBodyConfig {
		isFunctionDeclaration?: boolean | number;
		isClassMethod?: boolean;
	}

	/**
	 * Snapshot of tokenizer state returned by `lookahead()`, mirroring
	 * @sveltejs/acorn-typescript's saved lookahead state. Callers inspect the
	 * upcoming token (`type`/`value`/`start`/`containsEsc`) without consuming it,
	 * and pass the snapshot to the `*WithState` contextual helpers.
	 */
	export interface LookaheadState {
		pos: number;
		type: TokenType;
		value: string | number | RegExp | bigint | null;
		start: number;
		end: number;
		startLoc: AST.Position;
		endLoc: AST.Position;
		lastTokEnd: number;
		lastTokStart: number;
		lastTokStartLoc: AST.Position;
		lastTokEndLoc: AST.Position;
		context: TokContext[];
		curLine: number;
		lineStart: number;
		curPosition: () => AST.Position;
		containsEsc: boolean;
	}

	interface Scope {
		flags: number;
		var: string[];
		lexical: string[];
		functions: string[];
		/** acorn-typescript: the type aliases and interfaces declared in the scope. */
		types: string[];
		/** acorn-typescript: the enums declared in the scope. */
		enums: string[];
		/**
		 * acorn-typescript: names that can merge with a value of the same name,
		 * such as namespaces and top-level ambient functions.
		 */
		exportOnlyBindings: string[];
	}

	type Exports = Record<string, boolean>;

	/**
	 * Extended Parser instance with internal properties
	 *
	 * These properties are used internally by Acorn but not exposed in official types.
	 * They are accessed by the TSRX parser plugin for whitespace handling,
	 * JSX parsing, and other advanced features.
	 */
	export interface Parser {
		// ============================================================
		// Position and Location Tracking
		// ============================================================
		/** Start position of the current token (0-indexed) */
		start: number;
		/** End position of the current token (0-indexed) */
		end: number;
		/** Current parsing position in input string (0-indexed) */
		pos: number;
		/** Current line number (1-indexed) */
		curLine: number;
		/** Position where the current line starts (0-indexed) */
		lineStart: number;

		/** Start location of current token */
		startLoc: AST.Position;
		/** End location of current token */
		endLoc: AST.Position;
		/** End position of the last token */
		lastTokEnd: number;
		/** Start position of the last token */
		lastTokStart: number;
		/** End location of the last token */
		lastTokEndLoc: AST.Position;
		/** Start location of the last token */
		lastTokStartLoc: AST.Position;

		// ============================================================
		// Current Token State
		// ============================================================
		/** Current token type */
		type: TokenType;
		/** Current token value (string for names, number for nums, etc.) */
		value: string | number | RegExp | bigint | null;

		// ============================================================
		// Parser State
		// ============================================================
		/** The source code being parsed */
		input: string;
		/** Whether the current position expects an expression */
		exprAllowed: boolean;
		/** Whether the parser is in strict mode */
		strict: boolean;
		/** Whether we're inside a generator function */
		inGenerator: boolean;
		/** Whether we're inside an async function */
		inAsync: boolean;
		/** Whether we're inside a function */
		inFunction: boolean;
		/** Whether @sveltejs/acorn-typescript is currently parsing a TypeScript type */
		inType: boolean;
		/** Whether @sveltejs/acorn-typescript is parsing an ambient (`declare`) context */
		isAmbientContext: boolean;
		/** Whether @sveltejs/acorn-typescript is parsing the body of an abstract class */
		inAbstractClass: boolean;
		/**
		 * Whether @sveltejs/acorn-typescript is reading a list that can be an arrow
		 * function's parameters: a parenthesized expression or a call's arguments
		 */
		maybeInArrowParameters: boolean;
		/**
		 * @sveltejs/acorn-typescript's record of the state a speculative parse
		 * changes, undone when the parse is abandoned
		 */
		parseEffects?: {
			/** Whether a speculative parse is being read */
			readonly active: boolean;
			/** Record `target`'s length, to restore if the current speculative parse is abandoned */
			willAppend(target: unknown[]): void;
			/** Record `target[key]`, to restore if the current speculative parse is abandoned */
			willSet(target: object, key: string): void;
			/** Pop `target`'s last entry, recording it to restore if the current speculative parse is abandoned */
			pop<T>(target: T[]): T | undefined;
			/** Shorten `target` to `length`, recording what it removes to restore if the current speculative parse is abandoned */
			truncate(target: unknown[], length: number): void;
		};
		/**
		 * The decorators read and not yet taken by a class, one list per nesting
		 * level (@sveltejs/acorn-typescript)
		 */
		decoratorStack: AST.Decorator[][];
		/**
		 * `value`/`type` kind of the import or export declaration currently being
		 * parsed (@sveltejs/acorn-typescript). `undefined` when not inside one.
		 */
		importOrExportOuterKind?: 'value' | 'type';
		/** Stack of label names for break/continue statements */
		labels: Array<{ kind: string | null; name?: string; statementStart?: number }>;
		/** Current scope flags stack */
		scopeStack: Scope[];
		/** Regular expression validation state */
		regexpState: RegExpValidationState | null;
		/** Whether we can use await keyword */
		canAwait: boolean;
		/** Position of await keyword (0 if not in async context) */
		awaitPos: number;
		/** Position of yield keyword (0 if not in generator context) */
		yieldPos: number;
		/** Position of await used as identifier (for error reporting) */
		awaitIdentPos: number;
		/** Whether current identifier contains escape sequences */
		containsEsc: boolean;
		/** Potential arrow function position */
		potentialArrowAt: number;
		/** Potential arrow in for-await position */
		potentialArrowInForAwait: boolean;
		/** Previous token type */
		preToken: TokenType | null;
		/** Previous token value */
		preValue: string | number | RegExp | bigint | null;
		/** Private name stack for class private fields validation */
		privateNameStack: Array<{ declared: Record<string, string>; used: Array<AST.Node> }>;
		/** Undefined exports for module validation */
		undefinedExports: Record<string, AST.Node>;

		// ============================================================
		// Context Stack
		// ============================================================
		/** Token context stack for tokenizer state */
		context: TokContext[];
		/** Whether to preserve spaces in current context */
		preserveSpace?: boolean;

		// ============================================================
		// Parser Configuration
		// ============================================================
		/** Parser options (from constructor) */
		options: Options;
		/** ECMAScript version being parsed */
		ecmaVersion: number;
		/** Keywords regex for current ecmaVersion */
		keywords: RegExp;
		/** Reserved words regex */
		reservedWords: RegExp;
		/** Whether we're parsing a module */
		inModule: boolean;

		// ============================================================
		// Token Methods
		// ============================================================
		/**
		 * Finish current token with given type and optional value
		 * @see https://github.com/acornjs/acorn/blob/main/acorn/src/tokenize.js
		 */
		finishToken(type: TokenType, val?: string | number | RegExp | bigint): void;

		/**
		 * Read a token based on character code
		 * Called by nextToken() for each character
		 */
		readToken(code: number): void;

		/**
		 * Read a word (identifier or keyword)
		 * @returns Token type (name or keyword)
		 */
		readWord(): TokenType;

		/**
		 * Read word starting from current position
		 * @returns The word string
		 */
		readWord1(): string;

		/** The code point at the current position, a surrogate pair read as one */
		fullCharCodeAtPos(): number;

		/** Read the code point of a `\uXXXX` or `\u{X}` escape, after its `\u` */
		readCodePoint(): number;

		/** Raise an error for a malformed token at `pos` */
		invalidStringToken(pos: number, message: string): void;

		/** Read a number literal */
		readNumber(startsWithDot: boolean): void;

		/** Read a string literal */
		readString(quote: number): void;

		/** Read a template token */
		readTmplToken(): void;

		/** Read a regular expression literal */
		readRegexp(): void;

		/** Skip block comment, tracking line positions */
		skipBlockComment(): void;

		/** Skip line comment */
		skipLineComment(startSkip: number): void;

		/** Skip whitespace and comments */
		skipSpace(): void;

		/** Read and return the next token */
		nextToken(): void;

		/**
		 * Advance to next token (wrapper around nextToken). Passing `true` lets
		 * the next token be a keyword written with escapes.
		 */
		next(ignoreEscapeSequenceInKeyword?: boolean): void;

		/**
		 * Get token from character code
		 * Main tokenizer dispatch based on first character
		 */
		getTokenFromCode(code: number): void;

		/**
		 * Get token from character code while in a TypeScript type context
		 * Added by @sveltejs/acorn-typescript
		 */
		getTokenFromCodeInType(code: number): void;

		/**
		 * Get the current tokenizer state used by lookahead parsing.
		 * Added by @sveltejs/acorn-typescript.
		 */
		getCurLookaheadState(): LookaheadState;

		/**
		 * Get current position as Position object
		 * @returns { line: number, column: number, index: number }
		 */
		curPosition(): AST.Position;

		/**
		 * Finish building an operator token
		 * @param type Token type
		 * @param size Number of characters consumed
		 */
		finishOp(type: TokenType, size: number): TokenType;

		// ============================================================
		// Node Creation Methods
		// ============================================================
		/**
		 * Finish a node, setting its end position and type
		 * @template T Node type extending AST.Node
		 * @param node The node to finish
		 * @param type The node type string (e.g., "Identifier", "BinaryExpression")
		 * @returns The finished node
		 */
		finishNode<T extends AST.Node>(node: T, type: T['type']): T;

		/**
		 * Finish a node at a specific position
		 */
		finishNodeAt<T extends AST.Node>(node: T, type: T['type'], pos: number, loc: AST.Position): T;

		/**
		 * Start a new node at current position
		 */
		startNode(): AST.Node;

		/**
		 * Start a new node at a specific position
		 * @param pos Start position
		 * @param loc Start location
		 * @returns A new node with specified start position
		 */
		startNodeAt(pos: number, loc: AST.Position): AST.Node;

		/**
		 * Start a node at the same position as another node
		 * @param node The node to copy position from
		 * @returns A new node with copied start position
		 */
		startNodeAtNode(node: AST.Node): AST.Node;

		/**
		 * Copy a node's position info
		 * @template T Node type
		 * @param node The node to copy
		 * @returns A shallow copy of the node
		 */
		copyNode<T extends AST.Node>(node: T): T;

		/**
		 * Reset end location from another node
		 * @param node Node to update
		 */
		resetEndLocation(node: AST.Node): void;

		/**
		 * Start a node at `start` and `startLoc`
		 * @param node Node to update
		 */
		resetStartLocation(node: AST.Node, start: number, startLoc: AST.Position): void;

		/**
		 * Reset start location from another node
		 * @param node Node to update
		 * @param locationNode Node to copy from
		 */
		resetStartLocationFromNode(node: AST.Node, locationNode: AST.Node): void;

		// ============================================================
		// Error Handling
		// ============================================================
		/**
		 * Raise a fatal error at given position
		 * @throws SyntaxError
		 */
		raise(pos: number, message: string): never;

		/**
		 * Raise a recoverable error (warning that doesn't stop parsing)
		 */
		raiseRecoverable(pos: number, message: string): void;

		/**
		 * Throw unexpected token error
		 * @param pos Optional position (defaults to current)
		 */
		unexpected(pos?: number): never;

		// ============================================================
		// Token Consumption Methods
		// ============================================================
		/**
		 * Expect a specific token type, raise error if not found
		 * @param type Expected token type
		 */
		expect(type: TokenType): void;

		/**
		 * Consume token if it matches, return true if consumed
		 * @param type Token type to eat
		 * @returns true if token was consumed
		 */
		eat(type: TokenType): boolean;

		/**
		 * Check if current token matches type (alias for this.type === type)
		 * @param type Token type to match
		 */
		match(type: TokenType): boolean;

		/**
		 * Peek at character at position
		 * @deprecated Use charCodeAt instead
		 */
		charAt(pos: number): string;

		/**
		 * Get character code at position in input
		 */
		charCodeAt(pos: number): number;

		/**
		 * Check if current token is a contextual keyword
		 * @param name Keyword to check (e.g., "async", "of")
		 */
		isContextual(name: string): boolean;

		/**
		 * Consume if current token is a contextual keyword
		 * @param name Keyword to consume
		 * @returns true if consumed
		 */
		eatContextual(name: string): boolean;

		/**
		 * Expect a contextual keyword, raise error if not found
		 * @param name Expected keyword
		 */
		expectContextual(name: string): void;

		/**
		 * Like `isContextual`, but tests a `lookahead()` snapshot instead of the
		 * current token (@sveltejs/acorn-typescript).
		 * @param keyword Keyword to check (e.g. "from", "defer")
		 * @param state Lookahead snapshot to test
		 */
		isContextualWithState(keyword: string, state: LookaheadState): boolean;

		/**
		 * If `state` is the contextual keyword `name`, consume `nextCount` tokens
		 * and return true (@sveltejs/acorn-typescript).
		 * @param name Contextual keyword to eat (e.g. "type", "defer")
		 * @param nextCount Number of tokens to advance when it matches
		 * @param state Lookahead snapshot to test
		 */
		ts_eatContextualWithState(name: string, nextCount: number, state: LookaheadState): boolean;

		/**
		 * Check if semicolon can be inserted at current position (ASI)
		 */
		canInsertSemicolon(): boolean;

		/**
		 * Whether a line break separates the current token from the previous one
		 * (@sveltejs/acorn-typescript)
		 */
		hasPrecedingLineBreak(): boolean;

		/**
		 * Insert a semicolon if allowed by ASI rules
		 * returns true if semicolon was inserted
		 */
		insertSemicolon(): boolean;

		/**
		 * Consume semicolon or insert via ASI
		 */
		semicolon(): void;

		/**
		 * Handle trailing comma in lists
		 */
		afterTrailingComma(type: TokenType, notNext?: boolean): boolean;

		// ============================================================
		// Scope Management
		// ============================================================
		/**
		 * Enter a new scope
		 * @param flags Scope flags (SCOPE_* constants)
		 */
		enterScope(flags: number): void;

		/** Exit current scope */
		exitScope(): void;

		/**
		 * Declare a name in current scope
		 */
		declareName(name: string, bindingType: BindingType[keyof BindingType], pos: number): void;

		/** Get current scope */
		currentScope(): Scope;

		/** Get current variable scope (for var declarations) */
		currentVarScope(): Scope;

		/** Get current "this" scope */
		currentThisScope(): Scope;

		/** Check if treating functions as var in current scope */
		treatFunctionsAsVarInScope(scope: Scope): boolean;

		// ============================================================
		// Context Management
		// ============================================================
		/**
		 * Get current token context
		 * @returns Current context from stack
		 */
		curContext(): TokContext;

		/**
		 * Update token context based on previous token
		 * @param prevType Previous token type
		 */
		updateContext(prevType: TokenType): void;

		/**
		 * Override the current context
		 * @param context New context to push
		 */
		overrideContext(context: TokContext): void;

		// ============================================================
		// Lookahead
		// ============================================================
		/**
		 * Look ahead `number` tokens (default 1) without consuming, returning a
		 * snapshot of the tokenizer state at that position.
		 * @param number How many tokens to look ahead (default 1)
		 */
		lookahead(number?: number): LookaheadState;

		/**
		 * Restore the token fields of a `lookahead()` snapshot, without `context`.
		 * Added by @sveltejs/acorn-typescript.
		 */
		setLookaheadTokenState(state: LookaheadState): void;

		/** Whether tokens are being read by `lookahead`, which updates no context. */
		isLookahead: boolean;

		/**
		 * Get next token start position
		 */
		nextTokenStart(): number;

		/**
		 * Get next token start since given position
		 */
		nextTokenStartSince(pos: number): number;

		/**
		 * Look ahead at character code
		 */
		lookaheadCharCode(): number;

		// ============================================================
		// Expression Parsing
		// ============================================================
		/**
		 * Parse an expression
		 */
		parseExpression(
			forInit?: ForInit,
			refDestructuringErrors?: DestructuringErrors,
		): AST.Expression;

		/**
		 * Parse maybe-assignment expression (handles = and op=)
		 */
		parseMaybeAssign(
			forInit?: ForInit,
			refDestructuringErrors?: DestructuringErrors,
			afterLeftParse?: (node: AST.Node, startPos: number, startLoc: AST.Position) => AST.Node,
		): AST.Expression;

		/**
		 * Parse maybe-conditional expression (?:)
		 */
		parseMaybeConditional(
			forInit?: ForInit,
			refDestructuringErrors?: DestructuringErrors,
		): AST.Expression;

		/**
		 * Finish a conditional expression (`test ? a : b`) whose test is already
		 * parsed, or return the test when no `?` follows (acorn-typescript)
		 */
		parseConditional(
			expr: AST.Expression,
			startPos: number,
			startLoc: AST.Position,
			forInit?: ForInit,
			refDestructuringErrors?: DestructuringErrors,
		): AST.Expression;

		/**
		 * Parse expression with operators (handles precedence)
		 */
		parseExprOps(forInit?: ForInit, refDestructuringErrors?: DestructuringErrors): AST.Expression;

		/**
		 * Parse expression with operator at given precedence
		 */
		parseExprOp(
			left: AST.Expression,
			leftStartPos: number,
			leftStartLoc: AST.Position,
			minPrec: number,
			forInit?: ForInit,
		): AST.Expression;

		/**
		 * Finish a binary or logical expression from its parsed operands
		 */
		buildBinary(
			startPos: number,
			startLoc: AST.Position,
			left: AST.Expression,
			right: AST.Expression,
			op: string,
			logical: boolean,
		): AST.BinaryExpression | AST.LogicalExpression;

		/**
		 * Parse maybe-unary expression (prefix operators)
		 */
		parseMaybeUnary(
			refDestructuringErrors?: DestructuringErrors | null,
			sawUnary?: boolean,
			incDec?: boolean,
			forInit?: ForInit,
		): AST.Expression;

		/**
		 * Parse expression subscripts (member access, calls)
		 */
		parseExprSubscripts(
			refDestructuringErrors?: DestructuringErrors,
			forInit?: ForInit,
		): AST.Expression;

		/**
		 * Parse subscripts (., [], (), ?.)
		 */
		parseSubscripts(
			base: AST.Expression,
			startPos: number,
			startLoc: AST.Position,
			noCalls?: boolean,
			forInit?: ForInit,
		): AST.Expression;

		parseSubscript(
			base: AST.Expression,
			startPos: number,
			startLoc: AST.Position,
			noCalls?: boolean,
			maybeAsyncArrow?: boolean,
			optionalChained?: boolean,
			forInit?: ForInit,
		): AST.Expression;

		/**
		 * Parse expression atom (literals, identifiers, etc.)
		 */
		parseExprAtom(
			refDestructuringErrors?: DestructuringErrors,
			forInit?: ForInit,
			forNew?: boolean,
		): AST.Expression;

		/** Default handler for parseExprAtom when no other case matches */
		parseExprAtomDefault(): AST.Expression;

		/**
		 * Parse a literal value (string, number, boolean, null, regex)
		 * @param value The literal value
		 * @returns Literal node
		 */
		parseLiteral(value: string | number | boolean | null | RegExp | bigint): AST.Literal;

		/**
		 * Parse parenthesized expression, distinguishing arrow functions
		 */
		parseParenAndDistinguishExpression(canBeArrow?: boolean, forInit?: ForInit): AST.Expression;

		/** Parse parenthesized expression (just the expression) */
		parseParenExpression(): AST.Expression;

		/**
		 * Parse item in parentheses (can be overridden for flow/ts)
		 */
		parseParenItem(item: AST.Node): AST.Node;

		/**
		 * Parse arrow expression

		 */
		parseArrowExpression(
			node: AST.Node,
			params: AST.Node[],
			isAsync?: boolean,
			forInit?: ForInit,
		): AST.ArrowFunctionExpression;

		/**
		 * Check if arrow should be parsed
		 */
		shouldParseArrow(exprList: AST.Node[]): boolean;

		/**
		 * Parse an arrow function whose parameters are the items of a
		 * parenthesized expression, after its `=>`
		 */
		parseParenArrowList(
			startPos: number,
			startLoc: AST.Position,
			exprList: AST.Node[],
			forInit?: ForInit,
		): AST.ArrowFunctionExpression;

		/**
		 * Parse an async arrow function whose parameters are the arguments of
		 * `async (…)`, after its `=>` (@sveltejs/acorn-typescript)
		 */
		parseSubscriptAsyncArrow(
			startPos: number,
			startLoc: AST.Position,
			exprList: AST.Node[],
			forInit?: ForInit,
		): AST.ArrowFunctionExpression;

		/**
		 * Raise the errors recorded for an expression that becomes a pattern
		 * @param refDestructuringErrors Error collector
		 * @param isAssign Whether the pattern is an assignment target
		 */
		checkPatternErrors(refDestructuringErrors: DestructuringErrors | null, isAssign: boolean): void;

		/**
		 * Parse spread element (...expr)
		 */
		parseSpread(refDestructuringErrors?: DestructuringErrors): AST.SpreadElement;

		/**
		 * Parse rest binding pattern (...pattern)
		 * @returns RestElement node
		 */
		parseRestBinding(): AST.RestElement;

		/**
		 * Parse 'new' expression
		 * @returns NewExpression or MetaProperty (new.target)
		 */
		parseNew(): AST.NewExpression | AST.MetaProperty;

		/**
		 * Parse dynamic import expression
		 * @param forNew Whether in new expression context
		 */
		parseExprImport(forNew?: boolean): AST.ImportExpression | AST.MetaProperty;

		/**
		 * Parse dynamic import call
		 * @param node Import expression node
		 */
		parseDynamicImport(node: AST.Node): AST.ImportExpression;

		/**
		 * Parse import.meta
		 * @param node MetaProperty node
		 */
		parseImportMeta(node: AST.Node): AST.MetaProperty;

		/** Check if an import exists in current module scope
		 * @param name Import name to check
		 * @param allowShadow Whether to allow shadowed imports
		 */
		hasImport(name: string, allowShadow?: boolean): boolean;

		/** Parse yield expression */
		parseYield(forInit?: ForInit): AST.YieldExpression;

		/** Parse await expression */
		parseAwait(forInit?: ForInit): AST.AwaitExpression;

		/**
		 * Parse template literal
		 * @param isTagged Whether this is a tagged template
		 */
		parseTemplate(isTagged?: { start: number }): AST.TemplateLiteral;

		/**
		 * Parse template element
		 * @param options { isTagged: boolean }
		 */
		parseTemplateElement(options: { isTagged: boolean }): AST.TemplateElement;

		// ============================================================
		// Identifier Parsing
		// ============================================================
		/**
		 * Parse an identifier
		 */
		parseIdent(liberal?: boolean): AST.Identifier;

		/**
		 * Parse identifier node (internal, doesn't consume token)
		 * @returns Partial identifier node
		 */
		parseIdentNode(): AST.Node;

		/**
		 * Parse private identifier (#name)
		 * @returns PrivateIdentifier node
		 */
		parsePrivateIdent(): AST.PrivateIdentifier;

		/**
		 * Check if identifier is unreserved
		 * @param ref Node with name, start, end
		 */
		checkUnreserved(ref: { name: string; start: number; end: number }): void;

		// ============================================================
		// Object/Array Parsing
		// ============================================================
		/**
		 * Parse object expression or pattern
		 * @param isPattern Whether parsing a pattern
		 * @param refDestructuringErrors Error collector
		 * @returns ObjectExpression or ObjectPattern
		 */
		parseObj(
			isPattern?: boolean,
			refDestructuringErrors?: DestructuringErrors,
		): AST.ObjectExpression | AST.ObjectPattern;

		/**
		 * Parse property in object literal
		 * @param isPattern Whether parsing a pattern
		 * @param refDestructuringErrors Error collector
		 * @returns Property node
		 */
		parseProperty(
			isPattern: boolean,
			refDestructuringErrors?: DestructuringErrors,
		): AST.Property | AST.SpreadElement;

		/**
		 * Parse property name (identifier, string, number, computed)
		 * @param prop Property node to update
		 * @returns The key expression
		 */
		parsePropertyName(prop: AST.Node): AST.Expression | AST.PrivateIdentifier;

		/**
		 * Consume the optional `?` after a class member name (acorn-typescript)
		 * @param methodOrProp Class member node to mark optional
		 */
		parsePostMemberNameModifiers(methodOrProp: AST.Node): void;

		/**
		 * Parse property value
		 * @param prop Property node
		 * @param isPattern Whether parsing pattern
		 * @param isGenerator Whether generator method
		 * @param isAsync Whether async method
		 * @param startPos Start position
		 * @param startLoc Start location
		 * @param refDestructuringErrors Error collector
		 * @param containsEsc Whether key contains escapes
		 */
		parsePropertyValue(
			prop: AST.Node,
			isPattern: boolean,
			isGenerator: boolean,
			isAsync: boolean,
			startPos: number,
			startLoc: AST.Position,
			refDestructuringErrors?: DestructuringErrors,
			containsEsc?: boolean,
		): void;

		tsTryParseTypeParameters(
			parseModifiers?: (node: AST.Node) => void | null,
		): AST.TSTypeParameterDeclaration;

		/**
		 * Parse type parameters, the current token being their `<`
		 * (@sveltejs/acorn-typescript)
		 */
		tsParseTypeParameters(
			parseModifiers?: (node: AST.Node) => void | null,
		): AST.TSTypeParameterDeclaration;

		/**
		 * Parse the parameters of a function or constructor type, or of a method,
		 * call, or construct signature, after their `(` (@sveltejs/acorn-typescript)
		 */
		tsParseBindingListForSignature(): AST.Pattern[];

		/**
		 * Skip the start of a parameter, for the lookahead that tells a function
		 * type from a parenthesized type; whether one was there
		 * (@sveltejs/acorn-typescript)
		 */
		tsSkipParameterStart(): boolean;

		/**
		 * Run a parser callback and restore the tokenizer and parser state
		 * afterwards (@sveltejs/acorn-typescript)
		 */
		tsLookAhead<T>(fn: () => T): T;

		/**
		 * The expression of a `TSTypeCastExpression` in an arrow function's
		 * parameters, with the cast's type annotation (@sveltejs/acorn-typescript)
		 */
		typeCastToParameter(node: AST.Node): AST.Node;

		/**
		 * Read a type parameter's `const` modifier, reporting `in` and `out`: the
		 * modifier parser acorn-typescript gives `tsTryParseTypeParameters` for
		 * functions, methods and classes (@sveltejs/acorn-typescript)
		 */
		tsParseConstModifier: (node: AST.Node) => void;

		tsCheckTypeAnnotationForReadOnly(node: AST.TSTypeOperator): void;

		/**
		 * Run a parser callback with @sveltejs/acorn-typescript's type-context flag enabled
		 */
		tsInType<T>(cb: () => T): T;

		/**
		 * Parse a TypeScript return type or type predicate annotation
		 */
		tsParseTypeOrTypePredicateAnnotation(returnToken: TokenType): AST.TSTypeAnnotation;

		/**
		 * Parse a type annotation, from its `:`
		 */
		tsParseTypeAnnotation(): AST.TSTypeAnnotation;

		tsParseTypeArguments(): AST.TSTypeParameterInstantiation;

		/**
		 * Parse an import type, `import('mod', { with: { … } }).Name<T>`
		 * (@sveltejs/acorn-typescript)
		 */
		tsParseImportType(): AST.TSImportType;

		/**
		 * Parse a type name, dotted or not (`A`, `A.B.C`) (@sveltejs/acorn-typescript)
		 */
		tsParseEntityName(allowReservedWords?: boolean): AST.Identifier | AST.TSQualifiedName;

		/**
		 * Whether the current token is a `<` (@sveltejs/acorn-typescript)
		 */
		tsMatchLeftRelational(): boolean;

		/**
		 * Read the `const` of a const assertion written `<const>x`, after its `<`,
		 * or `null` when another type follows (@sveltejs/acorn-typescript)
		 */
		tsTryNextParseConstantContext(): AST.TypeNode | null;

		/**
		 * Read the next token, then a type (@sveltejs/acorn-typescript)
		 */
		tsNextThenParseType(): AST.TypeNode;

		/**
		 * acorn's own `parseMaybeAssign`, without the attempts that
		 * acorn-typescript's makes at an expression that starts with `<`: an
		 * element, then a generic arrow function (@sveltejs/acorn-typescript)
		 */
		parseMaybeAssignOrigin(
			forInit?: ForInit,
			refDestructuringErrors?: DestructuringErrors,
			afterLeftParse?: (node: AST.Node, startPos: number, startLoc: AST.Position) => AST.Node,
		): AST.Expression;

		/**
		 * Parse type arguments in an expression position, rescanning the `<` that was
		 * tokenized outside a type context (@sveltejs/acorn-typescript). `undefined`
		 * when the rescan does not yield a `<`.
		 */
		tsParseTypeArgumentsInExpression(): AST.TSTypeParameterInstantiation | undefined;

		/**
		 * Parse the list of types after a class's `implements`, the current token
		 * being the first of them (@sveltejs/acorn-typescript)
		 */
		tsParseHeritageClause(token: 'implements'): AST.TSClassImplements[];

		/**
		 * Run a parser callback, restoring the tokenizer and returning `undefined`
		 * when it aborts or throws (@sveltejs/acorn-typescript).
		 */
		tsTryParseAndCatch<T>(fn: () => T): T | undefined;

		/**
		 * Run a parser callback, keeping what it read when it returns something
		 * other than `undefined` or `false`, and restoring the tokenizer otherwise
		 * (@sveltejs/acorn-typescript).
		 */
		tsTryParse<T>(fn: () => T | undefined | false): T | undefined;

		tsTryParseTypeAnnotation(): AST.TSTypeAnnotation;

		/**
		 * Read TypeScript modifiers (`static`, `readonly`, `public`, …) into
		 * `options.modified` (@sveltejs/acorn-typescript).
		 */
		tsParseModifiers(options: {
			modified: Record<string, unknown>;
			allowedModifiers: readonly string[];
			disallowedModifiers?: readonly string[];
			stopOnStartOfClassStaticBlock?: boolean;
			errorTemplate?: unknown;
		}): Record<string, unknown>;

		/**
		 * Read one modifier named in `allowedModifiers`, or return `undefined`
		 * when the current token isn't one (@sveltejs/acorn-typescript).
		 */
		tsParseModifier(
			allowedModifiers: readonly string[],
			stopOnStartOfClassStaticBlock?: boolean,
		): string | undefined;

		/** Whether the current token is `static` followed by `{` (@sveltejs/acorn-typescript). */
		tsIsStartOfStaticBlocks(): boolean;
		/** Whether the tokens from a `[` are an index signature's, not a computed name */
		tsIsUnambiguouslyIndexSignature(): boolean;

		/** Whether the current token can be a literal property name (@sveltejs/acorn-typescript). */
		isLiteralPropertyName(): boolean;

		/** Parse an interface's `{ … }` and return its members (@sveltejs/acorn-typescript). */
		tsParseInterfaceBody(): AST.Node[];

		/** Parse list elements until the `kind` list ends (@sveltejs/acorn-typescript). */
		tsParseList<T>(kind: string, parseElement: () => T): T[];

		/** Parse one interface or type literal member (@sveltejs/acorn-typescript). */
		tsParseTypeMember(): AST.Node;

		/** Parse one enum member (@sveltejs/acorn-typescript). */
		tsParseEnumMember(): AST.TSEnumMember;

		/** Parse one decorator, `@expression` (@sveltejs/acorn-typescript). */
		parseDecorator(): AST.Decorator;

		/**
		 * Parse the decorators before a class or a class declaration's `export`,
		 * which the class they decorate takes (@sveltejs/acorn-typescript).
		 * @param allowExport Whether `export` may follow them
		 */
		parseDecorators(allowExport?: boolean): void;

		/** Whether the current token is `abstract` before `class` (@sveltejs/acorn-typescript). */
		isAbstractClass(): boolean;

		/**
		 * Whether the current token is `declare` before `class` or `abstract class`
		 * (@sveltejs/acorn-typescript).
		 */
		isDeclareClass(): boolean;

		/**
		 * Whether the current token can start what decorators before a statement
		 * decorate: a class, with its modifiers (@sveltejs/acorn-typescript).
		 */
		canHaveLeadingDecorator(): boolean;

		/**
		 * Whether a line break comes between the current token and the next one
		 * (@sveltejs/acorn-typescript).
		 */
		hasFollowingLineBreak(): boolean;

		/**
		 * Whether a declaration can follow the TypeScript word just checked: with
		 * `next`, read the current token and require the next one on the same line;
		 * without it, require no line terminator here, without reading a `;`
		 * (@sveltejs/acorn-typescript, which reads one; see the override).
		 */
		tsCheckLineTerminator(next: boolean): boolean;

		/**
		 * Parse the declaration that `value` (`abstract`, `module`, `namespace` or
		 * `type`) starts, into `node`, or return `undefined` when it starts none.
		 * With `next`, `value` is the current token; without it, it was just read
		 * as the statement's expression (@sveltejs/acorn-typescript).
		 */
		tsParseDeclaration(node: AST.Node, value: string, next: boolean): AST.Node | undefined;

		/**
		 * Parse the class or interface after `abstract`, which has been read
		 * (@sveltejs/acorn-typescript).
		 */
		tsParseAbstractDeclaration(node: AST.Node): AST.Node | undefined;

		/**
		 * Parse the ambient declaration after `declare`, which has been read, into
		 * `node`, or return `undefined` when none follows
		 * (@sveltejs/acorn-typescript).
		 */
		tsTryParseDeclare(node: AST.Node): AST.Node | undefined;

		/** Parse a type alias after `type`, which has been read (@sveltejs/acorn-typescript). */
		tsParseTypeAliasDeclaration(node: AST.Node): AST.TSTypeAliasDeclaration;

		/**
		 * Parse the declaration that the name `expr`, read as the expression of
		 * the statement `node`, starts (`declare`, `global`, `abstract`,
		 * `module`, `namespace` or `type`), or return `undefined`
		 * (@sveltejs/acorn-typescript).
		 */
		tsParseExpressionStatement(node: AST.Node, expr: AST.Identifier): AST.Node | undefined;

		/** Run a parser callback in an ambient context (@sveltejs/acorn-typescript). */
		tsInAmbientContext<T>(cb: () => T): T;

		/** Parse a type (@sveltejs/acorn-typescript). */
		tsParseType(): AST.TypeNode;

		/**
		 * Read the `in` and `out` modifiers of a type parameter: the modifier
		 * parser acorn-typescript gives `tsTryParseTypeParameters` for a type
		 * alias (@sveltejs/acorn-typescript)
		 */
		tsParseInOutModifiers: (node: AST.Node) => void;

		/**
		 * Mark `name` as defined in `scope` for the check of exported names
		 * (@sveltejs/acorn-typescript).
		 */
		maybeExportDefined(scope: Scope, name: string): void;

		/**
		 * Parse a namespace or module with a name after `namespace` or `module`,
		 * which has been read, or the rest of a dotted name after its `.`
		 * (`nested`) (@sveltejs/acorn-typescript).
		 */
		tsParseModuleOrNamespaceDeclaration(node: AST.Node, nested?: boolean): AST.TSModuleDeclaration;

		/**
		 * Parse the `{ … }` body of a namespace or module, in a scope of its own
		 * (@sveltejs/acorn-typescript).
		 */
		tsParseModuleBlock(): AST.TSModuleBlock;

		/**
		 * Parse a global augmentation from `global`, or a module named by the
		 * string after `module`, which has been read (@sveltejs/acorn-typescript).
		 */
		tsParseAmbientExternalModuleDeclaration(node: AST.Node): AST.TSModuleDeclaration;

		/** Parse a type operator (`keyof`, `unique`, `readonly`), `infer`, or what they apply to (@sveltejs/acorn-typescript). */
		tsParseTypeOperatorOrHigher(): AST.TypeNode;

		/** Parse a type that isn't an array or indexed access type (@sveltejs/acorn-typescript). */
		tsParseNonArrayType(): AST.TypeNode;

		/**
		 * Read a type predicate's name and the `is` after it, or return
		 * `undefined` when no `is` follows (@sveltejs/acorn-typescript).
		 */
		tsParseTypePredicatePrefix(): AST.Identifier | undefined;

		/** Read `asserts` before a type predicate's name or `this`, or return `false`. */
		tsParseTypePredicateAsserts(): boolean;

		/**
		 * Read a signature's type parameters, parameters and return type into
		 * `signature`, its return type after `returnToken` (@sveltejs/acorn-typescript).
		 */
		tsFillSignature(returnToken: TokenType, signature: AST.Node): void;

		/** Parse `this` in a type, or a `this is T` predicate (@sveltejs/acorn-typescript). */
		tsParseThisTypeOrThisTypePredicate(): AST.TSThisType | AST.TSTypePredicate;

		/** Parse a mapped type's `K in T` (@sveltejs/acorn-typescript). */
		tsParseMappedTypeParameter(): AST.TSTypeParameter;
		tsParseTypeParameterName(): AST.Identifier;
		tsParseEnumDeclaration(
			node: AST.TSEnumDeclaration,
			properties?: { const?: boolean; declare?: boolean },
		): AST.TSEnumDeclaration;

		/** Whether the current token is `abstract` before `new` in a type (@sveltejs/acorn-typescript). */
		isAbstractConstructorSignature(): boolean;

		/** Whether the current token is `require` before `(` (@sveltejs/acorn-typescript). */
		tsIsExternalModuleReference(): boolean;

		/**
		 * Get property kind from name
		 * @param prop Property node
		 * @returns "init", "get", or "set"
		 */
		getPropertyKind(prop: AST.Node): 'init' | 'get' | 'set';

		/**
		 * Parse expression list (array elements, call arguments)
		 * @param close Closing token type
		 * @param allowTrailingComma Whether trailing comma allowed
		 * @param allowEmpty Whether empty slots allowed
		 * @param refDestructuringErrors Error collector
		 * @returns Array of expressions
		 */
		parseExprList(
			close: TokenType,
			allowTrailingComma?: boolean,
			allowEmpty?: boolean,
			refDestructuringErrors?: DestructuringErrors,
		): (AST.Expression | null)[];

		/**
		 * Parse binding list (pattern elements)
		 * @param close Closing token type
		 * @param allowEmpty Whether empty slots allowed
		 * @param allowTrailingComma Whether trailing comma allowed
		 * @param allowModifiers Whether modifiers allowed (TS)
		 */
		parseBindingList(
			close: TokenType,
			allowEmpty?: boolean,
			allowTrailingComma?: boolean,
			allowModifiers?: boolean,
		): AST.Pattern[];

		/**
		 * Parse binding atom (identifier or pattern)
		 * @returns Pattern node
		 */
		parseBindingAtom(): AST.Pattern;

		/**
		 * Parse a binding list element, with its default value
		 * @param allowModifiers Whether modifiers allowed (TS parameter properties)
		 */
		parseAssignableListItem(allowModifiers?: boolean): AST.Pattern;

		/** Finish a binding list element: TypeScript's `?` and type annotation */
		parseBindingListItem(param: AST.Pattern): AST.Pattern;

		// ============================================================
		// Statement Parsing
		// ============================================================
		/**
		 * Parse top level program
		 * @param node Program node to populate
		 * @returns Completed Program node
		 */
		parseTopLevel(node: AST.Program): AST.Program;

		parseElement(): ESTreeJSX.JSXElement | ESTreeJSX.JSXFragment | AST.JSXStyleElement;

		parseTemplateBody(
			body: (AST.Statement | AST.Node | ESTreeJSX.JSXText | ESTreeJSX.JSXElement['children'])[],
		): void;

		/**
		 * Parse a statement
		 * @param context Statement context ("for", "if", "label", etc.)
		 * @param topLevel Whether at top level
		 * @param exports Export set for module
		 * @returns Statement node
		 */
		parseStatement(
			context?: string | null,
			topLevel?: boolean,
			exports?: AST.ExportSpecifier,
		):
			| ESTreeJSX.JSXExpressionContainer
			| ESTreeJSX.JSXElement
			| ESTreeJSX.JSXFragment
			| AST.JSXStyleElement
			| ESTreeJSX.JSXText
			| AST.ExpressionStatement
			| ReturnType<Parser['parseElement']>
			| AST.Statement;

		parseBlock(
			createNewLexicalScope?: boolean,
			node?: AST.BlockStatement,
			exitStrict?: boolean,
		): AST.BlockStatement;

		/** Parse empty statement (;) */
		parseEmptyStatement(node: AST.Node): AST.EmptyStatement;

		/** Parse expression statement */
		parseExpressionStatement(node: AST.Node, expr: AST.Expression): AST.ExpressionStatement;

		/** Parse labeled statement */
		parseLabeledStatement(
			node: AST.Node,
			maybeName: string,
			expr: AST.Expression,
			context?: string,
		): AST.LabeledStatement;

		/** Parse if statement */
		parseIfStatement(node: AST.Node): AST.IfStatement;

		/** Parse switch statement */
		parseSwitchStatement(node: AST.Node): AST.SwitchStatement;

		/** Parse while statement */
		parseWhileStatement(node: AST.Node): AST.WhileStatement;

		/** Parse do-while statement */
		parseDoStatement(node: AST.Node): AST.DoWhileStatement;

		/** Parse for statement (all variants) */
		parseForStatement(
			node: AST.ForStatement | AST.ForInStatement | AST.ForOfStatement,
		): AST.ForStatement | AST.ForInStatement | AST.ForOfStatement;

		parseForAfterInitWithIndex(
			node: AST.ForStatement | AST.ForInStatement | AST.ForOfStatement,
			init: AST.VariableDeclaration,
			awaitAt: number,
		): AST.ForStatement | AST.ForInStatement | AST.ForOfStatement;

		parseForInWithIndex(
			node: AST.ForInStatement | AST.ForOfStatement,
			init: AST.VariableDeclaration | AST.Pattern,
		): AST.ForInStatement | AST.ForOfStatement;

		/**
		 * Parse regular for loop
		 * @param node For statement node
		 * @param init Initializer expression
		 */
		parseFor(node: AST.Node, init: AST.Node | null): AST.ForStatement;

		/**
		 * Parse for-in loop
		 * @param node For statement node
		 * @param init Left-hand binding
		 */
		parseForIn(node: AST.Node, init: AST.Node): AST.ForInStatement;

		/** Parse break statement */
		parseBreakContinueStatement(
			node: AST.Node,
			keyword: string,
		): AST.BreakStatement | AST.ContinueStatement;

		/** Parse return statement */
		parseReturnStatement(node: AST.Node): AST.ReturnStatement;

		/** Parse throw statement */
		parseThrowStatement(node: AST.Node): AST.ThrowStatement;

		/** Parse try statement */
		parseTryStatement(node: AST.TryStatement): AST.TryStatement;

		/**
		 * Parse catch clause parameter
		 * @returns Pattern node for catch param
		 */
		parseCatchClauseParam(): AST.Pattern;

		/** Parse with statement */
		parseWithStatement(node: AST.Node): AST.WithStatement;

		/** Parse debugger statement */
		parseDebuggerStatement(node: AST.Node): AST.DebuggerStatement;

		// ============================================================
		// Variable Declaration Parsing
		// ============================================================
		/** Parse variable statement (var, let, const) */
		parseVarStatement(
			node: AST.Node,
			kind: string,
			allowMissingInitializer?: boolean,
		): AST.VariableDeclaration;

		/**
		 * Parse variable declarations
		 * @param node Declaration node
		 * @param isFor Whether in for-loop initializer
		 * @param kind "var", "let", "const", "using", or "await using"
		 * @param allowMissingInitializer Whether declarators may omit the initializer
		 * @returns VariableDeclaration node
		 */
		parseVar(
			node: AST.Node,
			isFor: boolean,
			kind: string,
			allowMissingInitializer?: boolean,
		): AST.VariableDeclaration;

		/**
		 * Parse variable ID (identifier or pattern)
		 * @param decl Declarator node
		 * @param kind Variable kind
		 */
		parseVarId(decl: AST.Node, kind: string): void;

		/** Check if current token starts 'let' declaration */
		isLet(context?: string): boolean;

		/** Check if current token starts 'using' declaration */
		isUsing?(isFor?: boolean): boolean;

		/** Check if current token starts 'await using' declaration */
		isAwaitUsing?(isFor?: boolean): boolean;

		/** Check if current token starts 'using' or 'await using' declaration */
		isUsingKeyword(isAwaitUsing: boolean, isFor: boolean): boolean;

		// ============================================================
		// Function Parsing
		// ============================================================
		/**
		 * Parse function declaration or expression
		 */
		parseFunction(
			node: AST.Node,
			statement: number,
			allowExpressionBody?: boolean,
			isAsync?: boolean,
			forInit?: ForInit,
		): AST.FunctionDeclaration | AST.FunctionExpression;

		/** Parse function statement */
		parseFunctionStatement(
			node: AST.Node,
			isAsync?: boolean,
			declarationPosition?: boolean,
		): AST.FunctionDeclaration;

		/**
		 * Parse function parameters into node.params
		 * @param node Function node to populate
		 */
		parseFunctionParams(node: AST.Node): void;

		/**
		 * Parse function body
		 */
		parseFunctionBody(
			node: AST.FunctionDeclaration | AST.FunctionExpression | AST.ArrowFunctionExpression,
			isArrowFunction: boolean,
			isMethod: boolean,
			forInit?: ForInit,
			tsConfig?: AcornTypeScriptFunctionBodyConfig,
		): AST.Node;

		/** Check function parameters for duplicate names and invalid bindings */
		checkParams(node: AST.Node, allowDuplicates: boolean): void;

		/** Whether every parameter is a plain identifier (no default, pattern, or rest) */
		isSimpleParamList(params: AST.Node[]): boolean;

		/** Mark the leading string statements of a body as its directive prologue */
		adaptDirectivePrologue(statements: AST.Node[]): void;

		/** Initialize function node properties */
		initFunction(node: AST.Node): void;

		/** Check for yield/await in default parameters */
		checkYieldAwaitInDefaultParams(): void;

		/** Check if async function */
		isAsyncFunction(): boolean;

		// ============================================================
		// Class Parsing
		// ============================================================
		/**
		 * Parse class declaration or expression
		 * @param node Class node
		 * @param isStatement true, "nullableID", or false
		 */
		parseClass(
			node: AST.Node,
			isStatement: boolean | 'nullableID',
		): AST.ClassDeclaration | AST.ClassExpression;

		/** Parse class ID (name) */
		parseClassId(node: AST.Node, isStatement: boolean | 'nullableID'): void;

		/** Parse class superclass */
		parseClassSuper(node: AST.Node): void;

		/** Enter class body scope */
		enterClassBody(): Record<string, string>;

		/** Exit class body scope */
		exitClassBody(): void;

		/**
		 * Parse class element (method, field, static block)
		 * @param constructorAllowsSuper Whether constructor can call super
		 */
		parseClassElement(
			constructorAllowsSuper: boolean,
		): AST.MethodDefinition | AST.PropertyDefinition | AST.StaticBlock | null;

		/** Parse class element name */
		parseClassElementName(element: AST.Node): void;

		/** Parse class static block */
		parseClassStaticBlock(node: AST.Node): AST.StaticBlock;

		/** Parse class method */
		parseClassMethod(
			method: AST.Node,
			isGenerator: boolean,
			isAsync: boolean,
			allowDirectSuper: boolean,
		): AST.MethodDefinition;

		/** Parse class field */
		parseClassField(field: AST.Node): AST.PropertyDefinition;

		/** Check if class element name start */
		isClassElementNameStart(): boolean;

		/**
		 * Parse method definition
		 * @param isGenerator Whether generator method
		 * @param isAsync Whether async method
		 * @param allowDirectSuper Whether super() allowed
		 * @param inClassScope Whether a class member (@sveltejs/acorn-typescript)
		 * @param method The class member, for a class method (@sveltejs/acorn-typescript)
		 */
		parseMethod(
			isGenerator: boolean,
			isAsync?: boolean,
			allowDirectSuper?: boolean,
			inClassScope?: boolean,
			method?: AST.MethodDefinition,
		): AST.FunctionExpression;

		// ============================================================
		// Module Parsing (Import/Export)
		// ============================================================
		/** Parse import declaration */
		parseImport(node: AST.TSRXImportDeclaration): AST.TSRXImportDeclaration;

		/**
		 * Parse a TypeScript import-equals declaration, `import x = require('y')`
		 * or `import x = A.B` (@sveltejs/acorn-typescript). Typed as
		 * `ImportDeclaration` because estree has no `TSImportEqualsDeclaration`.
		 */
		tsParseImportEqualsDeclaration(node: AST.Node, isExport?: boolean): AST.ImportDeclaration;

		/** Parse an optional import-attributes clause (`with { … }` / `assert { … }`) */
		parseMaybeImportAttributes(node: AST.Node): void;

		/**
		 * Parse the entries between the braces of an import-attributes clause
		 * (@sveltejs/acorn-typescript)
		 */
		parseWithEntries(): AST.ImportAttribute[];

		/** Parse import specifiers */
		parseImportSpecifiers(): AST.ImportSpecifier[];

		/** Parse single import specifier */
		parseImportSpecifier(): AST.ImportSpecifier;

		/** Parse module export name (identifier or string) */
		parseModuleExportName(): AST.Identifier | AST.Literal;

		/** Parse export declaration */
		parseExport(
			node: AST.Node,
			exports?: Exports,
		): AST.ExportNamedDeclaration | AST.ExportDefaultDeclaration | AST.ExportAllDeclaration;

		/** Parse `export * from …` or `export * as name from …` after the `*` */
		parseExportAllDeclaration(node: AST.Node, exports?: Exports): AST.ExportAllDeclaration;

		/** Parse export specifiers */
		parseExportSpecifiers(exports?: Exports): AST.ExportSpecifier[];

		/** Parse single export specifier */
		parseExportSpecifier(exports?: Exports): AST.ExportSpecifier;

		/** Parse export default declaration */
		parseExportDefaultDeclaration(): AST.Declaration | AST.Expression;

		/** Check if export statement should be parsed */
		shouldParseExportStatement(): boolean;

		/** Parse export declaration body */
		parseExportDeclaration(node: AST.Node): AST.Declaration;

		// ============================================================
		// LValue and Pattern Checking
		// ============================================================
		/**
		 * Convert expression to assignable pattern
		 * @param node Expression to convert
		 * @param isBinding Whether binding pattern
		 * @param refDestructuringErrors Error collector
		 * @param preserveTypeScriptWrapper Keep TS wrapper nodes (acorn-typescript extension)
		 */
		toAssignable(
			node: AST.Node,
			isBinding?: boolean,
			refDestructuringErrors?: DestructuringErrors,
			preserveTypeScriptWrapper?: boolean,
		): AST.Pattern;

		/**
		 * Convert expression list to assignable list
		 * @param exprList Expression list
		 * @param isBinding Whether binding patterns
		 */
		toAssignableList(exprList: AST.Node[], isBinding: boolean): AST.Pattern[];

		/**
		 * Parse maybe-default pattern (pattern = defaultValue)
		 * @param startPos Start position
		 * @param startLoc Start location
		 * @param left Left-hand pattern
		 */
		parseMaybeDefault(startPos: number, startLoc: AST.Position, left?: AST.Node): AST.Pattern;

		/**
		 * Check left-value pattern (for destructuring)
		 */
		checkLValPattern(
			node: AST.Node,
			bindingType?: BindingType[keyof BindingType],
			checkClashes?: Record<string, boolean>,
		): void;

		/**
		 * Check left-value simple (identifier or member expression)
		 */
		checkLValSimple(
			expr: AST.Node,
			bindingType?: BindingType[keyof BindingType],
			checkClashes?: Record<string, boolean>,
		): void;

		/**
		 * Check left-value inner pattern
		 * @param node Pattern node
		 * @param bindingType Binding type constant
		 * @param checkClashes Clash detection object
		 */
		checkLValInnerPattern(
			node: AST.Node,
			bindingType?: BindingType[keyof BindingType],
			checkClashes?: Record<string, boolean>,
		): void;

		/**
		 * Check if a local export refers to a defined variable.
		 * Acorn's default implementation only checks the top-level module scope,
		 * but TSRX overrides this to check all scopes (for submodules).
		 * @param id The identifier being exported
		 */
		checkLocalExport(id: AST.Identifier): void;

		/**
		 * Check expression errors
		 * @param refDestructuringErrors Error collector
		 * @param andThrow Whether to throw on error
		 * @returns Whether there were errors
		 */
		checkExpressionErrors(
			refDestructuringErrors: DestructuringErrors | null,
			andThrow?: boolean,
		): boolean;

		/**
		 * Check if expression is simple assign target
		 * @param expr Expression to check
		 */
		isSimpleAssignTarget(expr: AST.Node): boolean;

		// ============================================================
		// JSX Methods (from @sveltejs/acorn-typescript)
		// ============================================================
		/**
		 * Read JSX contents token
		 */
		jsx_readToken(): void;

		/**
		 * Read JSX word (element/attribute name)
		 */
		jsx_readWord(): void;

		/**
		 * Read JSX string
		 * @param quote Quote character code
		 */
		jsx_readString(quote: number): void;

		/**
		 * Read JSX entity (e.g., &amp; &lt;)
		 * @returns Decoded entity string
		 */
		jsx_readEntity(): string;

		/**
		 * Read JSX new line (handles CRLF normalization)
		 * @param normalizeCRLF Whether to normalize CRLF to LF
		 * @returns Newline string
		 */
		jsx_readNewLine(normalizeCRLF?: boolean): string;

		/**
		 * Parse JSX identifier
		 * @returns JSXIdentifier node
		 */
		jsx_parseIdentifier(): ESTreeJSX.JSXIdentifier;

		/**
		 * Parse JSX namespaced name (ns:name)
		 */
		jsx_parseNamespacedName():
			ESTreeJSX.JSXNamespacedName | ReturnType<Parser['jsx_parseIdentifier']>;

		/**
		 * Parse JSX element name (identifier, member, namespaced, or a dynamic
		 * `{expression}` container)
		 */
		jsx_parseElementName():
			| ESTreeJSX.JSXMemberExpression
			| ReturnType<Parser['jsx_parseNamespacedName']>
			| ESTreeJSX.JSXExpressionContainer
			| '';

		/**
		 * Parse JSX attribute value
		 * @returns Attribute value (expression, string, or element)
		 */
		jsx_parseAttributeValue():
			ESTreeJSX.JSXExpressionContainer | ReturnType<Parser['parseExprAtom']>;

		/**
		 * Parse JSX empty expression (for {})
		 */
		jsx_parseEmptyExpression(): ESTreeJSX.JSXEmptyExpression;

		jsx_parseTupleContainer(): ESTreeJSX.JSXExpressionContainer;

		/**
		 * Parse JSX expression container ({...})
		 * @returns JSXExpressionContainer node
		 */
		jsx_parseExpressionContainer(): AST.Node;

		/**
		 * Parse JSX attribute (name="value" or {spread})
		 * @returns JSXAttribute or JSXSpreadAttribute
		 */
		jsx_parseAttribute(): ESTreeJSX.JSXAttribute | ESTreeJSX.JSXSpreadAttribute;

		/**
		 * Parse JSX opening element at position
		 * @param startPos Start position
		 * @param startLoc Start location
		 * @returns JSXOpeningElement (widened to TSRX's dynamic `<{expr}>` name) or,
		 * for `<>`, JSXOpeningFragment
		 */
		jsx_parseOpeningElementAt(
			startPos?: number,
			startLoc?: AST.Position,
		): ESTreeJSX.TSRXJSXOpeningElement | ESTreeJSX.JSXOpeningFragment;

		/**
		 * Parse JSX closing element at position
		 * @param startPos Start position
		 * @param startLoc Start location
		 * @returns JSXClosingElement or JSXClosingFragment
		 */
		jsx_parseClosingElementAt(
			startPos: number,
			startLoc: AST.Position,
		): ESTreeJSX.JSXClosingElement;

		/**
		 * Parse JSX element at position
		 * @param startPos Start position
		 * @param startLoc Start location
		 * @returns JSXElement or JSXFragment
		 */
		jsx_parseElementAt(startPos: number, startLoc: AST.Position): ESTreeJSX.JSXElement;

		/**
		 * Parse JSX text node
		 * @returns JSXText node
		 */
		jsx_parseText(): ESTreeJSX.JSXText;

		/**
		 * Parse complete JSX element
		 * @returns JSXElement or JSXFragment
		 */
		jsx_parseElement(): ESTreeJSX.JSXElement | AST.JSXStyleElement;

		// ============================================================
		// Try-Parse for Recovery
		// ============================================================
		/**
		 * Try to parse, returning result with error info if failed
		 * @param fn Parsing function to try, given the function that abandons it
		 * @returns Result with node, error, thrown, aborted, failState
		 */
		tryParse<T>(fn: (abort: () => never) => T): {
			node: T | null;
			error: Error | null;
			thrown: boolean;
			aborted: boolean;
			/** Opaque tokenizer state snapshot the parser restores on failure. */
			failState: unknown;
		};
		parse(input: string, options: Options): AST.Program;

		getElementName(node?: AST.Node): string | null;
	}

	/**
	 * An acorn parser plugin: given the parser class built so far, returns a
	 * subclass that overrides the hooks it needs.
	 */
	export type AcornPlugin = (BaseParser: ParserConstructor) => ParserConstructor;

	/**
	 * Options accepted by a parse function built with `createParser`. Everything
	 * beyond `filename` is opt-in behaviour of the compile pipeline.
	 */
	export interface ParseFunctionOptions {
		/** Collect non-fatal errors instead of throwing. */
		collect?: boolean;
		/** Loose (error-recovering) parse; implies `collect`. */
		loose?: boolean;
		/** Destination for collected errors when `collect`/`loose` is set. */
		errors?: CoreCompiler.CompileError[];
		/** Destination for the comments collected during the parse. */
		comments?: AST.CommentWithLocation[];
		/** Keep `ParenthesizedExpression` nodes in the output. */
		preserveParens?: boolean;
		/**
		 * Record the source spans of `async`/`function` keywords on the program as
		 * `tsrx_keyword_tokens` — the mapping collector needs them and no AST node
		 * carries them — and every token as `tsrx_tokens`, for esrap's `tokens`
		 * print option.
		 */
		keywordTokens?: boolean;
	}

	/** A keyword span recorded by the `keywordTokens` parse option. */
	export interface KeywordToken {
		value: string;
		start: number;
		end: number;
		loc: AST.SourceLocation;
	}

	/** A token recorded by the `keywordTokens` parse option. */
	export type Token = acorn.Token;

	/**
	 * The constructor/class type for the extended TSRX parser.
	 * This represents the static side of the parser class after extending with plugins.
	 */
	export interface ParserConstructor {
		new (options: Options, input: string): Parser;
		/** Built-in token types */
		tokTypes: TokTypes;
		/** Built-in token contexts */
		tokContexts: TokContexts;
		/** TypeScript extensions when using acorn-typescript */
		acornTypeScript: AcornTypeScriptExtensions;
		/** Static parse method that returns TSRX's extended Program type */
		parse(input: string, options: ParseInputOptions): AST.Program;
		/** Static parseExpressionAt method */
		parseExpressionAt(input: string, pos: number, options: Options): AST.Expression;
		/** Extend with plugins */
		extend(...plugins: ((BaseParser: ParserConstructor) => ParserConstructor)[]): ParserConstructor;
	}
}
