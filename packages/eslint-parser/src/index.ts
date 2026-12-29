import type { Program } from 'estree';
import type { AST, Linter } from 'eslint';
import {
	analyzeTsrx as analyze_tsrx,
	DIAGNOSTIC_CODES,
	lowerComponents as lower_components,
	parseModule as parse_module,
	TS_ERRORS,
} from '@tsrx/core';
import { visitorKeys as typescript_visitor_keys } from '@typescript-eslint/visitor-keys';
import { Definition, Referencer, ScopeManager } from 'eslint-scope';

interface ParseResult {
	ast: Program;
	services?: Record<string, any>;
	scopeManager?: any;
	visitorKeys?: Record<string, readonly string[]>;
}

const visitorKeys: Record<string, string[]> = {
	Program: ['body'],
	JSXElement: ['openingElement', 'children', 'closingElement'],
	JSXOpeningElement: ['name', 'tagExpression', 'attributes'],
	JSXClosingElement: ['name', 'tagExpression'],
	JSXFragment: ['openingFragment', 'children', 'closingFragment'],
	JSXOpeningFragment: [],
	JSXClosingFragment: [],
	JSXExpressionContainer: ['expression'],
	JSXAttribute: ['name', 'value'],
	JSXSpreadAttribute: ['argument'],
	JSXIdentifier: [],
	JSXMemberExpression: ['object', 'property'],
	JSXNamespacedName: ['namespace', 'name'],
	JSXText: [],
	JSXStyleElement: ['openingElement', 'children', 'closingElement'],
	JSXIfExpression: ['statement'],
	JSXForExpression: ['index', 'key', 'loop', 'empty'],
	JSXSwitchExpression: ['discriminant', 'cases'],
	JSXSwitchCase: ['test', 'consequent'],
	JSXTryExpression: ['block', 'pending', 'handler', 'finalizer'],
	JSXCodeBlock: ['body', 'render'],
	ComponentParameter: ['local'],
	StyleSheet: [],
	ForOfStatement: ['left', 'right', 'body'],
	// eslint-scope's default keys leave out `pending`, so without this, scope
	// analysis would skip the `pending` block of a plain `try`.
	TryStatement: ['block', 'pending', 'handler', 'finalizer'],
};

const SIGNATURE_KEYS = ['typeParameters', 'parameters', 'typeAnnotation'];
const CLASS_KEYS = [
	'decorators',
	'id',
	'typeParameters',
	'superClass',
	'superTypeParameters',
	'implements',
	'body',
];

/**
 * The keys ESLint walks the tree with. For a type without keys, ESLint visits
 * the node's properties in the order the parser set them, which puts a label
 * after its statement, a switch case's test after its consequent, a call's
 * type arguments after its arguments and decorators last. Rules that follow
 * the code path, such as `no-useless-assignment`, then reported falsely even
 * in plain JavaScript. typescript-eslint's keys list each node's children in
 * source order. The TSRX parser names a few parts of TypeScript nodes as
 * Babel does (a function type's `parameters` and `typeAnnotation`, a class's
 * `superTypeParameters`), so those types list its names, and a `@catch` can
 * take a `reset` function. A function type's `params` is the same array as
 * its `parameters` and isn't listed, so each parameter is visited once. Scope
 * analysis keeps `visitorKeys` and its own fallback.
 */
const eslint_visitor_keys: Record<string, readonly string[]> = {
	...typescript_visitor_keys,
	CatchClause: ['param', 'resetParam', 'body'],
	ClassDeclaration: CLASS_KEYS,
	ClassExpression: CLASS_KEYS,
	MethodDefinition: ['decorators', 'key', 'typeParameters', 'value'],
	// The parser keeps the decorators of a static block, which TypeScript
	// rejects (TS1206), and of an index signature, which it accepts.
	StaticBlock: ['decorators', 'body'],
	TSIndexSignature: ['decorators', 'parameters', 'typeAnnotation'],
	TSCallSignatureDeclaration: SIGNATURE_KEYS,
	TSConstructSignatureDeclaration: SIGNATURE_KEYS,
	TSConstructorType: SIGNATURE_KEYS,
	TSFunctionType: SIGNATURE_KEYS,
	TSMethodSignature: ['key', ...SIGNATURE_KEYS],
	TSImportType: ['argument', 'options', 'qualifier', 'typeArguments'],
	TSMappedType: ['typeParameter', 'nameType', 'typeAnnotation'],
	...visitorKeys,
	// `<Box<Item> />`; a dynamic tag takes no type arguments.
	JSXOpeningElement: ['name', 'tagExpression', 'typeArguments', 'attributes'],
};

/**
 * eslint-scope's referencer, plus the `@for` parts: the loop's `index` and
 * `key` belong to the loop's scope, like its variable, and the `@empty` branch
 * runs outside it. TSRX gives every iteration its own index. A `@catch` can
 * also take a `reset` function after the error.
 */
class TSRXReferencer extends Referencer {
	#tsrx_for_by_loop = new Map<any, any>();
	#var_heads = new Set<any>();

	JSXOpeningElement(node: any): void {
		if (!node.tagExpression) {
			super.JSXOpeningElement(node);
			return;
		}
		// A dynamic tag's expression holds its references, with or without JSX
		// enabled. The name that mirrors it holds none.
		this.visit(node.tagExpression);
		node.attributes.forEach(this.visit, this);
	}

	// A closing tag repeats the opening tag's name, so it adds no references.
	// With JSX enabled, eslint-scope read the `</style>` of a `<style>` element
	// as one.
	JSXClosingElement(): void {}

	JSXForExpression(node: any): void {
		this.#tsrx_for_by_loop.set(node.loop, node);
		// TSRX runs each iteration in a callback, so the loop has a scope of its
		// own whatever its head declares. eslint-scope opens one only for a
		// `let` or `const` head.
		const head = node.loop.type === 'ForStatement' ? node.loop.init : node.loop.left;
		if (head?.type !== 'VariableDeclaration' || head.kind === 'var') {
			(this as any).scopeManager.__nestForScope(node.loop);
		}
		if (head?.kind === 'var') this.#var_heads.add(head);
		this.visit(node.loop);
		if (node.empty) this.visit(node.empty);
	}

	VariableDeclaration(node: any): void {
		if (!this.#var_heads.has(node)) {
			super.VariableDeclaration(node);
			return;
		}
		// A `var` head declares the variable in the loop's scope, as `let` does.
		node.declarations.forEach((declaration: any, index: number) => {
			this.visitVariableDeclaration(this.currentScope(), 'Variable', node, index);
			if (declaration.init) this.visit(declaration.init);
		});
	}

	CatchClause(node: any): void {
		if (!node.resetParam) {
			super.CatchClause(node);
			return;
		}
		// eslint-scope's `CatchClause`, with `reset` defined as the error is.
		(this as any).scopeManager.__nestCatchScope(node);
		for (const param of [node.param, node.resetParam]) {
			this.visitPattern(param, { processRightHandNodes: true }, (pattern: any, info: any) => {
				(this.currentScope() as any).__define(
					pattern,
					new (Definition as any)('CatchClause', pattern, node, null, null, null),
				);
				this.referencingDefaultValue(pattern, info.assignments, null, true);
			});
		}
		this.visit(node.body);
		this.close(node);
	}

	close(node: any): void {
		const tsrx_for = this.#tsrx_for_by_loop.get(node);
		if (tsrx_for?.index) {
			(this.currentScope() as any).__define(
				tsrx_for.index,
				new (Definition as any)('Variable', tsrx_for.index, tsrx_for, tsrx_for, null, null),
			);
		}
		if (tsrx_for?.key) this.visit(tsrx_for.key);
		super.close(node);
	}
}

/**
 * Scope analysis as ESLint runs it, with `TSRXReferencer`. A `.tsrx` file is
 * always a module.
 */
function analyze_scope(ast: any, options: Linter.ParserOptions | undefined): any {
	const ecma_features = options?.ecmaFeatures ?? {};
	const scope_options = {
		ignoreEval: true,
		nodejsScope: ecma_features.globalReturn,
		impliedStrict: ecma_features.impliedStrict,
		ecmaVersion: typeof options?.ecmaVersion === 'number' ? options.ecmaVersion : 6,
		sourceType: 'module',
		childVisitorKeys: visitorKeys,
		// eslint-visitor-keys' `getKeys`, which ESLint passes
		fallback: (node: any) =>
			Object.keys(node).filter(
				(key) =>
					key !== 'parent' &&
					key !== 'leadingComments' &&
					key !== 'trailingComments' &&
					key[0] !== '_',
			),
		jsx: ecma_features.jsx,
	};
	const scope_manager = new ScopeManager(scope_options as any);
	new TSRXReferencer(scope_options as any, scope_manager).visit(ast);
	return scope_manager;
}

const LOOP_FIELDS: Record<string, string[]> = {
	ForStatement: ['init', 'test', 'update', 'body'],
	ForInStatement: ['left', 'right', 'body'],
	ForOfStatement: ['await', 'left', 'right', 'body'],
};

const STATEMENT_FIELDS: Record<string, { keyword: string; fields: string[] }> = {
	JSXIfExpression: { keyword: 'if', fields: ['test', 'consequent', 'alternate'] },
};

const SIGNATURE_TYPES = new Set([
	'TSFunctionType',
	'TSConstructorType',
	'TSCallSignatureDeclaration',
	'TSConstructSignatureDeclaration',
	'TSMethodSignature',
]);

/** The name rules see for a dynamic tag that no JSX name can mirror. */
const DYNAMIC_TAG_NAME = 'tsrx-dynamic-tag';

/**
 * The JSX name rules see for a dynamic tag: a `JSXIdentifier` or
 * `JSXMemberExpression` that mirrors its expression (`<{as}>` is `as`,
 * `<{ui.Box}>` is `ui.Box`), or a synthetic `JSXIdentifier` for any other
 * expression (`<{'div'}>`, `<{icons[key]}>`, `<{pick()}>`). The name spans the
 * braces, so a rule that fixes the text before or after it keeps them.
 */
function dynamic_tag_name(container: any): any {
	const name = mirror_tag_expression(container.expression) ?? {
		type: 'JSXIdentifier',
		name: DYNAMIC_TAG_NAME,
	};
	return { ...name, start: container.start, end: container.end };
}

/** The JSX name for an identifier or a chain of `.name` accesses, or `null`. */
function mirror_tag_expression(node: any): any {
	if (node.type === 'Identifier') {
		return { type: 'JSXIdentifier', name: node.name, start: node.start, end: node.end };
	}
	if (node.type !== 'MemberExpression' || node.computed || node.property.type !== 'Identifier') {
		return null;
	}
	// `<this.Item>` is a JSX member name too.
	const object =
		node.object.type === 'ThisExpression'
			? { type: 'JSXIdentifier', name: 'this', start: node.object.start, end: node.object.end }
			: mirror_tag_expression(node.object);
	return (
		object && {
			type: 'JSXMemberExpression',
			object,
			property: mirror_tag_expression(node.property),
			start: node.start,
			end: node.end,
		}
	);
}

/**
 * Turns a `component` into the function it compiles to, so that ESLint's code
 * path and scope analysis and the rules for functions read it: a
 * `FunctionDeclaration` with `component: true`, and its `renders` clause as the
 * return type. The parameters keep their own nodes. As the object pattern they
 * compile to, they would crash the rules that look for its braces. As the
 * variables in them, they would lose their types to the fix of
 * `@typescript-eslint/no-inferrable-types`, and an unused one before a used one
 * wouldn't be reported. Their `name` becomes a string, as in an `Identifier`: some
 * rules, such as `jsdoc/require-param`, read it from any parameter that has one.
 */
function component_to_function(node: any): void {
	const { rendersType } = node;
	for (const param of node.params) {
		if (param.type === 'ComponentParameter') param.name = param.name.name ?? param.name.value;
	}
	delete node.rendersType;
	node.type = 'FunctionDeclaration';
	node.component = true;
	if (rendersType) {
		const { start, end } = rendersType;
		node.returnType = { type: 'TSTypeAnnotation', typeAnnotation: rendersType, start, end };
	}
}

/**
 * Keep this hook for small ESLint-only AST normalizations. Returns the `JSXText`
 * nodes, which each get a token of their own.
 */
function normalize_tsrx_ast_for_eslint(ast: any, code: string): Span[] {
	const texts: Span[] = [];
	const seen = new Set<any>();
	const visit = (node: any) => {
		if (!node || typeof node !== 'object') return;
		if (seen.has(node)) return;
		seen.add(node);

		// `<style apply={...} />` resolutions hold scope bindings whose reference
		// paths point back at AST ancestors. ESLint rules do not use them, and the
		// cycles break consumers that deep-clone or serialize the AST (RuleTester).
		if (node.type === 'JSXStyleElement' && node.metadata?.styleApplies) {
			delete node.metadata.styleApplies;
		}

		if (node.type === 'ComponentDeclaration') component_to_function(node);

		// ESLint's code path analysis handles every `SwitchCase` as a case of a
		// `switch` statement and throws on one inside `@switch`. `@case` bodies
		// never fall through, so they need no switch code paths.
		if (node.type === 'JSXSwitchExpression') {
			for (const switch_case of node.cases) switch_case.type = 'JSXSwitchCase';
		}

		// A comment in JSX text is a comment for ESLint, not a `{}` container:
		// drop the placeholder node the parser keeps for it.
		if (node.type === 'JSXElement' || node.type === 'JSXFragment') {
			node.children = node.children.filter(
				(child: any) =>
					child.type !== 'JSXExpressionContainer' ||
					child.expression.type !== 'JSXEmptyExpression' ||
					child.start !== child.expression.start,
			);
		}

		// The loop of a `@for` is a real for statement in `loop`, so rules such as
		// `semi` and `init-declarations` know its head. ESLint's code path analysis
		// allows a for statement no fields of its own, so `index`, `key` and the
		// `@empty` branch stay on `JSXForExpression`.
		if (node.type === 'JSXForExpression') {
			const loop: any = {
				type: node.statementType,
				start: code.indexOf('for', node.start),
				end: node.body.end,
			};
			for (const key of LOOP_FIELDS[node.statementType]) {
				loop[key] = node[key];
				delete node[key];
			}
			node.loop = loop;
		}

		// An `@if` likewise keeps its if statement in `statement`, so code path
		// analysis gives each arm a path of its own, as it does the branches of an
		// `if`. A `@try` keeps its blocks, in source order: as a `try` statement,
		// its body would be inside a `try`, though the React, Preact and Hono
		// output has none.
		// `react-hooks/rules-of-hooks` would then report as conditional every hook
		// after the body's first call, member access or identifier, except `use()`,
		// which 6.1.1 and 7.1.1 report anywhere in the body as inside a try/catch
		// block.
		// `@switch` keeps its cases: a `switch` would fall through from each case
		// into the next.
		if (node.type in STATEMENT_FIELDS) {
			const { keyword, fields } = STATEMENT_FIELDS[node.type];
			const statement: any = {
				type: node.statementType,
				start: code.indexOf(keyword, node.start),
				end: node.end,
			};
			for (const key of fields) {
				statement[key] = node[key];
				delete node[key];
			}
			node.statement = statement;
		}

		// The parser accepts a plain `try` with only a `pending` block. It compiles
		// to a `try` with neither a `catch` nor a `finally`, which isn't JavaScript,
		// and code path analysis throws on it.
		if (node.type === 'TryStatement' && !node.handler && !node.finalizer) {
			throw to_eslint_parse_error({
				message: 'Missing catch or finally clause',
				loc: node.loc,
				start: node.start,
			});
		}

		// Rules read a tag name as a JSX name, and crash on the expression
		// container of a dynamic tag. They see a name that mirrors it instead, and
		// the container moves to `tagExpression`, where rules still lint the code
		// and scope analysis reads the opening tag's (see `TSRXReferencer`).
		if (
			(node.type === 'JSXOpeningElement' || node.type === 'JSXClosingElement') &&
			node.name?.type === 'JSXExpressionContainer'
		) {
			node.tagExpression = node.name;
			node.name = dynamic_tag_name(node.name);
		}

		// typescript-eslint names the parameters of a function type or signature
		// `params`, and rules such as `max-params` read that name. It is not
		// enumerable, so traversal still visits each parameter once.
		if (SIGNATURE_TYPES.has(node.type) && node.parameters) {
			Object.defineProperty(node, 'params', { value: node.parameters, configurable: true });
		}

		// Like espree, a template element spans its delimiters: `` `a${ ``, `` }b` ``.
		if (node.type === 'TemplateElement') {
			const end_offset = node.tail ? 1 : 2;
			node.start -= 1;
			node.end += end_offset;
			node.range = [node.start, node.end];
			node.loc = {
				start: { line: node.loc.start.line, column: node.loc.start.column - 1 },
				end: { line: node.loc.end.line, column: node.loc.end.column + end_offset },
			};
		}

		if (node.type === 'JSXText' && node.end > node.start) {
			texts.push({ type: 'JSXText', start: node.start, end: node.end });
		}

		for (const key of Object.keys(node)) {
			if (key === 'parent' || key === 'loc' || key === 'range') continue;
			const value = node[key];
			if (Array.isArray(value)) {
				for (const child of value) visit(child);
			} else if (value && typeof value === 'object') {
				visit(value);
			}
		}
	};

	visit(ast);
	return texts.sort((a, b) => a.start - b.start);
}

/**
 * Recursively walks the AST and ensures all nodes have range and loc properties
 * ESLint's scope analyzer requires these properties on ALL nodes
 */
function ensure_node_properties(node: any, locate: Locate): void {
	if (!node || typeof node !== 'object') {
		return;
	}

	// Ensure range property exists
	if (node.start !== undefined && node.end !== undefined && !node.range) {
		node.range = [node.start, node.end];
	}

	// Ensure loc property exists
	if (!node.loc && node.start !== undefined && node.end !== undefined) {
		node.loc = locate(node.start, node.end);
	}

	for (const key in node) {
		if (key === 'parent' || key === 'loc' || key === 'range') {
			continue; // Skip these to avoid infinite loops
		}

		const value = node[key];
		if (Array.isArray(value)) {
			value.forEach((child) => ensure_node_properties(child, locate));
		} else if (value && typeof value === 'object' && value.type) {
			ensure_node_properties(value, locate);
		}
	}
}

/** The fields read from an acorn token recorded by the TSRX parser. */
interface LexerToken {
	type: { label: string; keyword?: string };
	value?: any;
	start: number;
	end: number;
}

/** A comment as the TSRX parser collects it. */
interface ParserComment {
	type: 'Line' | 'Block';
	start: number;
	end: number;
}

interface ESLintToken extends AST.Token {
	start: number;
	end: number;
	regex?: { pattern: string; flags: string };
}

interface ESLintComment {
	type: 'Line' | 'Block';
	value: string;
	start: number;
	end: number;
	range: AST.Range;
	loc: AST.SourceLocation;
}

interface Span {
	type: AST.TokenType;
	start: number;
	end: number;
	regex?: ESLintToken['regex'];
}

type Locate = (start: number, end: number) => AST.SourceLocation;

/**
 * Builds `loc` objects from offsets, with the line terminators acorn and ESLint
 * count.
 */
function create_locator(code: string): Locate {
	const line_starts = [0];
	for (const match of code.matchAll(/\r\n?|[\n\u2028\u2029]/g)) {
		line_starts.push(match.index + match[0].length);
	}
	const position = (offset: number) => {
		let low = 0;
		let high = line_starts.length - 1;
		while (low < high) {
			const middle = (low + high + 1) >> 1;
			if (line_starts[middle] <= offset) low = middle;
			else high = middle - 1;
		}
		return { line: low + 1, column: offset - line_starts[low] };
	};
	return (start, end) => ({ start: position(start), end: position(end) });
}

/**
 * Converts the parser's comments to ESLint comments, in source order. The value
 * is read from the source: the parser strips the indentation from the value of
 * a multi-line block comment.
 */
function to_eslint_comments(
	code: string,
	comments: ParserComment[],
	locate: Locate,
): ESLintComment[] {
	const result: ESLintComment[] = [];
	for (const { type, start, end } of [...comments].sort((a, b) => a.start - b.start)) {
		if (result.at(-1)?.start === start) continue;
		const value_end = type === 'Block' && code.startsWith('*/', end - 2) ? end - 2 : end;
		result.push({
			type,
			value: code.slice(start + 2, value_end),
			start,
			end,
			range: [start, end],
			loc: locate(start, end),
		});
	}
	return result;
}

/**
 * Converts the tokens the TSRX lexer reported into the token list ESLint
 * expects: in source order, without overlaps, in espree's token types, and
 * covering every character that is not whitespace or a comment.
 */
function to_eslint_tokens(
	code: string,
	lexer_tokens: LexerToken[],
	texts: Span[],
	comments: ESLintComment[],
	locate: Locate,
): ESLintToken[] {
	// The lexer reports a token again when it re-reads it after looking ahead.
	const lexed: LexerToken[] = [];
	for (const token of [...lexer_tokens].sort((a, b) => a.start - b.start || a.end - b.end)) {
		const last = lexed.at(-1);
		if (last?.start === token.start && last.end === token.end) {
			lexed[lexed.length - 1] = token;
		} else if (!last || token.start >= last.end) {
			lexed.push(token);
		}
	}

	const spans: Span[] = [];
	for (let i = 0; i < lexed.length; i++) {
		const token = lexed[i];
		const label = token.type.label;

		if (label === '`' || (label === '}' && is_template_part(lexed[i + 1]))) {
			// Like espree, one token per template chunk: `` `a${ ``, `` }b${ ``, `` }c` ``.
			let last = i + 1;
			while (is_template_part(lexed[last])) last++;
			const closer = lexed[last]?.type.label;
			if (closer !== '${' && closer !== '`') last--;
			spans.push({ type: 'Template', start: token.start, end: lexed[last].end });
			i = last;
			continue;
		}

		if (code.startsWith('</', token.start) && token.end > token.start + 1) {
			// The lexer skips the body of a raw `<style>` or `<script>` element and
			// reports its closing tag as one token.
			for (const match of code.slice(token.start, token.end).matchAll(/([</>])|[^\s</>]+/g)) {
				const start = token.start + match.index;
				spans.push({
					type: match[1] ? 'Punctuator' : 'JSXIdentifier',
					start,
					end: start + match[0].length,
				});
			}
			continue;
		}

		if (label === 'eof' || token.start === token.end) continue;
		spans.push({
			type: token_type(token, lexed[i - 1], lexed[i - 2]),
			start: token.start,
			end: token.end,
			regex:
				label === 'regexp' ? { pattern: token.value.pattern, flags: token.value.flags } : undefined,
		});
	}

	// Each JSX text node is one token. The lexer reports no token for
	// whitespace-only text, and reads text after a template directive's block
	// as code (`Identifier " hello"`).
	const with_texts = [...outside(spans, texts), ...texts].sort((a, b) => a.start - b.start);
	// Text the lexer read as part of a comment is left to the gap filling below.
	const kept = outside(with_texts, comments);

	const tokens: ESLintToken[] = [];
	const add = (span: Span) => {
		const token: ESLintToken = {
			type: span.type,
			value: code.slice(span.start, span.end),
			start: span.start,
			end: span.end,
			range: [span.start, span.end],
			loc: locate(span.start, span.end),
		};
		if (span.regex) token.regex = span.regex;
		tokens.push(token);
	};

	// The lexer reports no token for the `@` of a template directive or the
	// body of a raw `<style>` or `<script>` element.
	const fill = (start: number, end: number) => {
		const at = end > start && code[end - 1] === '@';
		if (at) end--;
		if (/\S/.test(code.slice(start, end))) add({ type: 'JSXText', start, end });
		if (at) add({ type: 'Punctuator', start: end, end: end + 1 });
	};

	const covered: Array<Span | ESLintComment> = [...kept, ...comments];
	let position = 0;
	for (const item of covered.sort((a, b) => a.start - b.start)) {
		fill(position, item.start);
		if (!('value' in item)) add(item);
		position = item.end;
	}
	fill(position, code.length);

	return tokens;
}

/** The spans that overlap none of the sorted, disjoint `ranges`. */
function outside(spans: Span[], ranges: Array<{ start: number; end: number }>): Span[] {
	let index = 0;
	return spans.filter((span) => {
		while (index < ranges.length && ranges[index].end <= span.start) index++;
		return index === ranges.length || ranges[index].start >= span.end;
	});
}

function is_template_part(token: LexerToken | undefined): boolean {
	return token?.type.label === 'template' || token?.type.label === 'invalidTemplate';
}

/** The espree token type of an acorn token. */
function token_type(
	token: LexerToken,
	previous: LexerToken | undefined,
	before_previous: LexerToken | undefined,
): AST.TokenType {
	const { label, keyword } = token.type;
	switch (label) {
		case 'name':
			return token.value === 'static' || token.value === 'yield' || token.value === 'let'
				? 'Keyword'
				: 'Identifier';
		case 'privateId':
			return 'PrivateIdentifier';
		case 'jsxName':
			return 'JSXIdentifier';
		case 'jsxText':
			return 'JSXText';
		case 'num':
			return 'Numeric';
		case 'regexp':
			return 'RegularExpression';
		case 'string':
			// A JSX attribute value, as in espree.
			return previous?.type.label === '=' && before_previous?.type.label === 'jsxName'
				? 'JSXText'
				: 'String';
	}
	if (keyword === 'true' || keyword === 'false') return 'Boolean';
	if (keyword === 'null') return 'Null';
	return keyword ? 'Keyword' : 'Punctuator';
}

/** TypeScript's codes for a `break` or `continue` with no target. */
const JUMP_TARGET_CODES = new Set([
	TS_ERRORS.JUMP_ACROSS_FUNCTION.code,
	TS_ERRORS.BREAK_OUTSIDE_LOOP.code,
	TS_ERRORS.CONTINUE_OUTSIDE_LOOP.code,
	TS_ERRORS.BREAK_LABEL_NOT_FOUND.code,
	TS_ERRORS.CONTINUE_LABEL_NOT_LOOP.code,
]);

/** The mistakes in a `component` declaration or a `renders` type. */
const COMPONENT_CODES = new Set<string>([
	DIAGNOSTIC_CODES.COMPONENT_DECLARATION,
	DIAGNOSTIC_CODES.COMPONENT_PARAMETER,
	DIAGNOSTIC_CODES.RENDERS_TYPE,
	DIAGNOSTIC_CODES.COMPONENT_NESTED,
	DIAGNOSTIC_CODES.COMPONENT_THIS,
]);

/**
 * The collected errors ESLint reports as a parse error: broken markup, a
 * directive's clause that no directive takes (TSRX1012), which the parser
 * reads as text and an expression container, as it throws a clause written
 * without its `@` (TSRX1009), a `break` or `return` right in an `@switch`
 * case (TSRX2008, TSRX2009), which the parser used to throw, and a JSX name
 * written with a Unicode escape (TS17021) or with a `-` in a member's part
 * (`<X.A-b />`, TS1003, or TS1005 in a closing tag, which the parser records
 * only there), which a build throws and Prettier rejects, and which
 * TypeScript reports as a syntax error.
 */
function is_fatal_parser_diagnostic(error: any): boolean {
	return (
		// A `break` or `continue` with no target, which the parser used to throw,
		// as espree does.
		JUMP_TARGET_CODES.has(error?.code) ||
		COMPONENT_CODES.has(error?.code) ||
		error?.code === TS_ERRORS.JSX_NAME_UNICODE_ESCAPE.code ||
		error?.code === TS_ERRORS.IDENTIFIER_EXPECTED.code ||
		error?.code === TS_ERRORS.TOKEN_EXPECTED.code ||
		error?.code === DIAGNOSTIC_CODES.UNCLOSED_TAG ||
		error?.code === DIAGNOSTIC_CODES.MISMATCHED_CLOSING_TAG ||
		error?.code === DIAGNOSTIC_CODES.DETACHED_DIRECTIVE_CLAUSE ||
		error?.code === DIAGNOSTIC_CODES.SWITCH_CASE_BREAK_STATEMENT ||
		error?.code === DIAGNOSTIC_CODES.SWITCH_CASE_RETURN_STATEMENT ||
		// A token that starts no statement where one in a list starts
		// (`export foo;`, TS1128, or TS1129 in a `case` clause), which the parser
		// used to throw, and which the tree leaves out.
		error?.code === TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED.code ||
		error?.code === TS_ERRORS.STATEMENT_EXPECTED.code
	);
}

/**
 * A parse error as ESLint reads one: `lineNumber` and a 1-based `column`. A
 * collected error's `loc` is a range, and a thrown one's is acorn's
 * `{ line, column }`, which its message ends with too, as `(line:column)`. With
 * `code`, an error with only `pos` gets its line and column from there.
 */
function to_eslint_parse_error(error: any, code?: string): SyntaxError {
	const index = error?.start ?? error?.pos;
	let loc = error?.loc?.start ?? error?.loc;
	if (typeof loc?.line !== 'number' || typeof loc?.column !== 'number') {
		loc =
			code !== undefined && typeof index === 'number'
				? create_locator(code)(index, index).start
				: null;
	}
	let message = error?.message || String(error);
	if (loc && message.endsWith(` (${loc.line}:${loc.column})`)) {
		message = message.slice(0, -` (${loc.line}:${loc.column})`.length);
	}
	const parse_error: any = new SyntaxError(message);
	if (loc) {
		parse_error.lineNumber = loc.line;
		parse_error.column = loc.column + 1;
	}
	if (typeof index === 'number') {
		parse_error.index = index;
	}
	return parse_error;
}

/**
 * ESLint parser for TSRX (.tsrx) files
 *
 * This parser uses the shared TSRX parser to parse .tsrx files
 * and returns an ESTree-compatible AST for ESLint to analyze.
 */
export function parseForESLint(code: string, options?: Linter.ParserOptions): ParseResult {
	try {
		const errors: any[] = [];
		const comments: any[] = [];
		// Parse the TSRX source code using the shared TSRX parser. ESLint passes
		// `<input>` for in-memory sources (e.g. RuleTester), so a real filename is
		// only missing when the parser is invoked directly.
		const ast = parse_module(code, options?.filePath || 'ESLintParser.tsrx', {
			collect: true,
			errors,
			comments,
			// Also records every token, as `tsrx_tokens`.
			keywordTokens: true,
		}) as any;
		if (!ast) throw new Error('Parser returned null or undefined AST');
		const lexer_tokens = ast.tsrx_tokens;
		delete ast.tsrx_tokens;
		delete ast.tsrx_keyword_tokens;
		const filename = options?.filePath || 'ESLintParser.tsrx';
		// The analysis takes components as functions. Lowering them checks their rules
		// and leaves `ast` as it is written.
		analyze_tsrx(lower_components(ast, filename, { errors, comments }), filename, {
			collect: true,
			errors,
			comments,
		});

		const fatal_error = errors.find(is_fatal_parser_diagnostic);
		if (fatal_error) {
			throw to_eslint_parse_error(fatal_error);
		}

		// Normalize for ESLint traversal (avoid duplicate node visits)
		const texts = normalize_tsrx_ast_for_eslint(ast, code);

		// Recursively ensure all nodes have range and loc properties
		const locate = create_locator(code);
		ensure_node_properties(ast, locate);

		const eslint_comments = to_eslint_comments(code, comments, locate);

		// Create a properly structured AST object ensuring all required properties exist
		const result: any = {
			type: ast.type || 'Program',
			start: ast.start !== undefined ? ast.start : 0,
			end: ast.end !== undefined ? ast.end : code.length,
			loc: ast.loc || {
				start: { line: 1, column: 0 },
				end: { line: code.split('\n').length, column: 0 },
			},
			range: ast.range || [0, code.length],
			body: ast.body || [],
			sourceType: ast.sourceType || 'module',
			comments: eslint_comments,
			tokens: to_eslint_tokens(code, lexer_tokens, texts, eslint_comments, locate),
		};

		return {
			ast: result,
			services: {
				tsrxDiagnostics: errors,
			},
			scopeManager: analyze_scope(result, options),
			visitorKeys: eslint_visitor_keys,
		};
	} catch (error: any) {
		if (error instanceof SyntaxError && (error as any).lineNumber != null) {
			throw error;
		}
		// A syntax error the parser throws, at its position.
		const parse_error: any = to_eslint_parse_error(error, code);
		if (parse_error.lineNumber != null) throw parse_error;
		// Transform TSRX parse errors to ESLint-compatible format
		throw new SyntaxError(`Failed to parse TSRX file: ${error.message || error}`);
	}
}

/**
 * Legacy parse function for older ESLint versions
 */
export function parse(code: string, options?: Linter.ParserOptions): Program {
	const result = parseForESLint(code, options);
	return result.ast;
}

export default {
	parseForESLint,
	parse,
};
