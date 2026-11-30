/** @import * as AST from 'estree' */
/** @import { TSESTree } from '@typescript-eslint/types' */
/** @import { CompileError, NodeOfType, NodeTypeName, ParseOptions } from '../../types/index' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { ErrorKind } from '../shared/errors.js' */

import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import {
	acorn,
	analyzeTsrx,
	getCommentHandlers,
	isLayoutWhitespace,
	parseModule,
} from '../../src/index.js';
import {
	DIAGNOSTIC_CODES,
	TS_ERRORS,
	TSRX_ERRORS,
	UPSTREAM_ERRORS,
} from '../../src/diagnostics.js';
import { node_children } from '../../src/utils/ast.js';
import { code_of, error_with, line_column, thrown } from '../shared/errors.js';
import { as_type, assert_type } from '../shared/node-types.js';
import { parse_in_worker, parse_in_worker_with_ast } from '../shared/parse-in-worker.js';
import { STYLE_SYNTAX_CASES } from './fixtures/style-syntax.js';

/**
 * Walk every node reachable from `value`, stopping at the first one `match`
 * accepts.
 *
 * @param {unknown} value
 * @param {(node: AST.Node) => boolean} match
 * @returns {AST.Node | undefined}
 */
function find_first(value, match) {
	if (!value || typeof value !== 'object') return undefined;

	if (Array.isArray(value)) {
		for (const item of value) {
			const found = find_first(item, match);
			if (found) return found;
		}
		return undefined;
	}

	const node = /** @type {AST.Node & Record<string, unknown>} */ (value);
	if (typeof node.type === 'string' && match(node)) return node;

	for (const key of Object.keys(node)) {
		if (key === 'loc' || key === 'start' || key === 'end') continue;
		const found = find_first(node[key], match);
		if (found) return found;
	}

	return undefined;
}

/**
 * What a component returns, asserted to be JSX — the common case in these
 * tests. Use {@link getReturnedExpression} when the return value is something
 * else (a ternary, an array, a call).
 *
 * @param {string} source
 * @returns {AST.TSRXJSXElement | AST.TSRXJSXFragment | AST.JSXStyleElement | AST.JSXCodeBlock}
 */
function getReturned(source) {
	const returned = getReturnedExpression(source);
	if (
		returned.type !== 'JSXElement' &&
		returned.type !== 'JSXFragment' &&
		returned.type !== 'JSXStyleElement' &&
		returned.type !== 'JSXCodeBlock'
	) {
		throw new Error(`Expected the component to return JSX, got ${returned.type}`);
	}
	return returned;
}

/**
 * What a component returns, asserted to be a `@{ … }` code block.
 *
 * @param {string} source
 * @returns {AST.JSXCodeBlock}
 */
function getReturnedCodeBlock(source) {
	const returned = getReturnedExpression(source);
	assert_type(returned, 'JSXCodeBlock');
	return returned;
}

/**
 * What a component returns: the first statement of a top-level function when it
 * is a `return`, or — for components nested inside another function — the first
 * JSX-returning `return` anywhere in the tree.
 *
 * @param {string} source
 * @returns {AST.Expression}
 */
function getReturnedExpression(source) {
	const ast = parseModule(source, 'App.tsrx');
	const first = ast.body[0];
	if (first?.type === 'FunctionDeclaration') {
		const statement = first.body.body[0];
		if (statement?.type === 'ReturnStatement' && statement.argument) {
			return statement.argument;
		}
	}

	const found = find_first(
		ast,
		(node) => node.type === 'ReturnStatement' && is_jsx_output(node.argument),
	);
	const argument = found?.type === 'ReturnStatement' ? found.argument : null;
	if (!argument) {
		throw new Error('No `return` statement with a value found in source');
	}
	return argument;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSRXJSXElement | AST.TSRXJSXFragment}
 */
function is_jsx_output(node) {
	return node?.type === 'JSXFragment' || node?.type === 'JSXElement';
}

/**
 * Find the first node of `type` anywhere in the parsed tree.
 *
 * @template {NodeTypeName} T
 * @param {string} source
 * @param {T} type
 * @returns {NodeOfType<T>}
 */
function findNode(source, type) {
	const ast = parseModule(source, 'App.tsrx');
	const found = find_first(ast, (node) => node.type === type);
	if (!found) throw new Error(`No ${type} node found in source`);
	return /** @type {NodeOfType<T>} */ (found);
}

/**
 * Find the first JSXElement with the given tag name anywhere in the parsed tree.
 *
 * @param {string} source
 * @param {string} tagName
 * @returns {AST.TSRXJSXElement}
 */
function findElement(source, tagName) {
	const ast = parseModule(source, 'App.tsrx');
	const found = find_first(ast, (node) => {
		if (node.type !== 'JSXElement') return false;
		const name = /** @type {AST.TSRXJSXElement} */ (node).openingElement?.name;
		return (name?.type === 'JSXIdentifier' || name?.type === 'Identifier') && name.name === tagName;
	});
	if (!found) throw new Error(`No <${tagName}> element found in source`);
	return /** @type {AST.TSRXJSXElement} */ (found);
}

/**
 * The statements of the program's first top-level function declaration.
 *
 * @param {AST.Program} ast
 * @returns {AST.Statement[]}
 */
function functionBody(ast) {
	const [first] = ast.body;
	assert_type(first, 'FunctionDeclaration');
	return first.body.body;
}

/**
 * An element's tag name, asserted to be a plain JSX identifier.
 *
 * @param {AST.TSRXJSXElement | AST.JSXStyleElement} element
 * @returns {ESTreeJSX.JSXIdentifier}
 */
function openingName(element) {
	return as_type(element.openingElement.name, 'JSXIdentifier');
}

/**
 * The node's child at `index`, asserted to be `type`.
 *
 * @template {NodeTypeName} T
 * @param {AST.Node} node
 * @param {number} index
 * @param {T} type
 * @returns {NodeOfType<T>}
 */
function child(node, index, type) {
	return as_type(node_children(node)[index], type);
}

/**
 * The node's children without layout whitespace (see `isLayoutWhitespace`),
 * for tests about something other than the text between children.
 *
 * @param {AST.Node} node
 * @returns {AST.Node[]}
 */
function contentChildren(node) {
	return node_children(node).filter((child) => !isLayoutWhitespace(child));
}

/**
 * The node's child at `index` among {@link contentChildren}, asserted to be
 * `type`.
 *
 * @template {NodeTypeName} T
 * @param {AST.Node} node
 * @param {number} index
 * @param {T} type
 * @returns {NodeOfType<T>}
 */
function contentChild(node, index, type) {
	return as_type(contentChildren(node)[index], type);
}

/**
 * The statements of an `@case` or `@default` body: its `{ … }` block's (#842).
 *
 * @param {AST.SwitchCase} switch_case
 * @returns {AST.Node[]}
 */
function caseBody(switch_case) {
	expect(switch_case.consequent).toHaveLength(1);
	return as_type(switch_case.consequent[0], 'BlockStatement').body;
}

/**
 * The initializer of a variable declaration's first declarator.
 *
 * @param {AST.Node | null | undefined} statement
 * @returns {AST.Expression}
 */
function declaratorInit(statement) {
	const init = as_type(statement, 'VariableDeclaration').declarations[0]?.init;
	if (!init) throw new Error('variable declaration has no initializer');
	return init;
}

/**
 * The expression inside a JSX attribute's `{ … }` value.
 *
 * @param {AST.Node | null | undefined} attribute
 * @returns {AST.Expression}
 */
function attributeExpression(attribute) {
	const value = as_type(attribute, 'JSXAttribute').value;
	const expression = as_type(value, 'JSXExpressionContainer').expression;
	if (expression.type === 'JSXEmptyExpression') {
		throw new Error('attribute value container is empty');
	}
	return expression;
}

/**
 * The statements of a block.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Statement[]}
 */
function blockBody(node) {
	return as_type(node, 'BlockStatement').body;
}

/**
 * The `{ … }` expression a dynamic tag name (`<{Tag} />`) holds.
 *
 * @param {AST.TSRXJSXElement} element
 * @returns {AST.Expression}
 */
function dynamicName(element) {
	const container = as_type(element.openingElement.name, 'JSXExpressionContainer');
	const expression = container.expression;
	if (expression.type === 'JSXEmptyExpression') {
		throw new Error('dynamic tag name container is empty');
	}
	return expression;
}

/**
 * The setup statements and render output of a `@{ … }` code block.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.JSXCodeBlock}
 */
function codeBlock(node) {
	return as_type(node, 'JSXCodeBlock');
}

/**
 * A code block's render output, asserted to be present.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Node}
 */
function codeBlockRender(node) {
	const render = codeBlock(node).render;
	if (!render) throw new Error('code block has no render output');
	return render;
}

/** The elements of an array expression, with holes rejected.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Expression[]}
 */
function arrayElements(node) {
	return as_type(node, 'ArrayExpression').elements.map((element) => {
		if (!element || element.type === 'SpreadElement') {
			throw new Error('array element is a hole or a spread');
		}
		return element;
	});
}

/**
 * The program's first statement, asserted to be `type`.
 *
 * @template {NodeTypeName} T
 * @param {AST.Program} ast
 * @param {T} type
 * @returns {NodeOfType<T>}
 */
function firstStatement(ast, type) {
	return as_type(ast.body[0], type);
}

/**
 * The declaration an `export` statement carries.
 *
 * @param {AST.Program} ast
 * @returns {AST.Node}
 */
function exportedDeclaration(ast) {
	const declaration = firstStatement(ast, 'ExportNamedDeclaration').declaration;
	if (!declaration) throw new Error('export statement has no declaration');
	return declaration;
}

/**
 * The value of an optional lookup, asserted to exist.
 *
 * @template T
 * @param {T | null | undefined} value
 * @returns {T}
 */
function found(value) {
	assert_found(value);
	return /** @type {T} */ (value);
}

/**
 * Assert that an optional lookup found something, narrowing out `undefined`.
 *
 * @param {unknown} value
 * @returns {asserts value}
 */
function assert_found(value) {
	expect(value).toBeDefined();
	expect(value).not.toBeNull();
}

/**
 * The `regex` payload of a regular-expression literal.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {AST.RegExpLiteral['regex']}
 */
function regexLiteral(node) {
	const literal = as_type(node, 'Literal');
	if (!('regex' in literal) || !literal.regex) throw new Error('not a regular expression literal');
	return literal.regex;
}

/**
 * Every node reachable from `value`, in walk order.
 *
 * @param {unknown} value
 * @returns {AST.Node[]}
 */
function allNodes(value) {
	/** @type {AST.Node[]} */
	const nodes = [];
	find_first(value, (node) => {
		nodes.push(node);
		return false;
	});
	return nodes;
}

/** JavaScript's line terminators, by name. */
const LINE_TERMINATORS = [
	['LF', '\n'],
	['CR', '\r'],
	['CRLF', '\r\n'],
	['U+2028', '\u2028'],
	['U+2029', '\u2029'],
];

/**
 * Expect the `loc` of each node and comment in `value` to be the line and
 * column of its offsets. A StyleSheet's offsets are relative to the style
 * body, so it is skipped (its CSS nodes have no `loc`).
 *
 * @param {string} source
 * @param {unknown} value
 */
function expectLocations(source, value) {
	for (const node of allNodes(value)) {
		if (!node.loc || typeof node.start !== 'number') continue;
		if (/** @type {string} */ (node.type) === 'StyleSheet') continue;
		expect(node.loc.start, `${node.type} start`).toEqual(acorn.getLineInfo(source, node.start));
		expect(node.loc.end, `${node.type} end`).toEqual(acorn.getLineInfo(source, found(node.end)));
	}
}

describe('TSRX parser', () => {
	describe('deferred imports', () => {
		it('parses a deferred namespace import with its phase and source', () => {
			const [declaration] = parseModule(
				"import defer * as feature from './feature.js';",
				'App.tsrx',
			).body;

			assert_type(declaration, 'ImportDeclaration');
			expect(declaration.phase).toBe('defer');
			expect(declaration.specifiers).toHaveLength(1);
			expect(declaration.specifiers[0].type).toBe('ImportNamespaceSpecifier');
			expect(declaration.specifiers[0].local.name).toBe('feature');
			expect(declaration.source.value).toBe('./feature.js');
		});

		it('parses import attributes on a deferred namespace import', () => {
			const [declaration] = parseModule(
				"import defer * as feature from './feature.json' with { type: 'json' };",
				'App.tsrx',
			).body;

			expect(as_type(declaration, 'ImportDeclaration').phase).toBe('defer');
			expect(as_type(declaration, 'ImportDeclaration').attributes).toHaveLength(1);
			expect(
				as_type(as_type(declaration, 'ImportDeclaration').attributes[0].key, 'Identifier').name,
			).toBe('type');
			expect(as_type(declaration, 'ImportDeclaration').attributes[0].value.value).toBe('json');
		});

		it('parses a dynamic deferred import with options and trailing commas', () => {
			const expression = findNode(
				"const feature = import.defer('./feature.json', { with: { type: 'json' } },);",
				'ImportExpression',
			);

			expect(expression.phase).toBe('defer');
			expect(as_type(expression.source, 'Literal').value).toBe('./feature.json');
			expect(expression.options?.type).toBe('ObjectExpression');

			const trailing = findNode(
				"const feature = import.defer('./feature.js',);",
				'ImportExpression',
			);
			expect(trailing.phase).toBe('defer');
			expect(trailing.options).toBeNull();
		});

		it('keeps defer as a normal default import binding when followed by from', () => {
			const [declaration] = parseModule("import defer from './feature.js';", 'App.tsrx').body;

			expect(as_type(declaration, 'ImportDeclaration').phase).toBeUndefined();
			expect(as_type(declaration, 'ImportDeclaration').specifiers).toHaveLength(1);
			expect(as_type(declaration, 'ImportDeclaration').specifiers[0].type).toBe(
				'ImportDefaultSpecifier',
			);
			expect(as_type(declaration, 'ImportDeclaration').specifiers[0].local.name).toBe('defer');
		});

		it('gives an ordinary dynamic import the same `options` shape', () => {
			const expression = findNode(
				"const feature = import('./feature.json', { with: { type: 'json' } });",
				'ImportExpression',
			);

			expect(expression.phase).toBeUndefined();
			expect(expression.options?.type).toBe('ObjectExpression');
			expect(expression).not.toHaveProperty('arguments');
		});

		it('reports default and named bindings as TypeScript does, from a parse that goes on', () => {
			for (const [source, error] of /** @type {const} */ ([
				["import defer feature from './feature.js';", TS_ERRORS.IMPORT_DEFER_DEFAULT],
				["import defer feature, * as ns from './feature.js';", TS_ERRORS.IMPORT_DEFER_DEFAULT],
				["import defer feature, { other } from './feature.js';", TS_ERRORS.IMPORT_DEFER_DEFAULT],
				// `defer` before a second `from` is the phase, as in TypeScript.
				["import defer from from './feature.js';", TS_ERRORS.IMPORT_DEFER_DEFAULT],
				["import defer { feature } from './feature.js';", TS_ERRORS.IMPORT_DEFER_NAMED],
				["import defer {} from './feature.js';", TS_ERRORS.IMPORT_DEFER_NAMED],
			])) {
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(error_with(error, '1:7'));

				/** @type {CompileError[]} */
				const errors = [];
				const [declaration] = parseModule(source, 'App.tsrx', { collect: true, errors }).body;
				expect(
					errors.map((found) => found.code),
					source,
				).toEqual([error.code]);
				expect(as_type(declaration, 'ImportDeclaration').phase, source).toBe('defer');
			}
		});

		it('rejects a deferred import without bindings', () => {
			// The proposal allows only a namespace import. TypeScript reads it as an
			// ordinary import without an error, and leaves `defer` out of its output
			// (microsoft/TypeScript#64627), so the error has TSRX's code.
			for (const collect of [false, true]) {
				expect(() =>
					parseModule("import defer './feature.js';", 'App.tsrx', { collect, errors: [] }),
				).toThrow(error_with(TSRX_ERRORS.IMPORT_DEFER_NAMESPACE, '1:7'));
			}
		});

		it('reads `defer` or `source` written with an escape after `import.` as the phase, with TS1260', () => {
			// TypeScript reads the name as the phase (`parseImportMetaPropertyName`).
			for (const source of [
				"const feature = import.d\\u0065fer('./feature.js');",
				"const module = import.sour\\u0063e('./module.wasm');",
				'const feature = import.d\\u0065fer;',
			]) {
				const at = `1:${source.indexOf('import.') + 'import.'.length}`;
				for (const collect of [false, true]) {
					expect(() => parseModule(source, 'App.tsrx', { collect, errors: [] }), source).toThrow(
						error_with(TS_ERRORS.KEYWORD_ESCAPE, at),
					);
				}
			}
		});
	});

	describe('source phase imports', () => {
		it('parses a source phase import with its phase, binding, and source', () => {
			const [declaration] = parseModule(
				"import source module from './module.wasm';",
				'App.tsrx',
			).body;

			assert_type(declaration, 'ImportDeclaration');
			expect(declaration.phase).toBe('source');
			expect(declaration.specifiers).toHaveLength(1);
			expect(declaration.specifiers[0].type).toBe('ImportDefaultSpecifier');
			expect(declaration.specifiers[0].local.name).toBe('module');
			expect(declaration.source.value).toBe('./module.wasm');
		});

		it('parses import attributes on a source phase import', () => {
			const [declaration] = parseModule(
				"import source module from './module.wasm' with { type: 'wasm' };",
				'App.tsrx',
			).body;

			assert_type(declaration, 'ImportDeclaration');
			expect(declaration.phase).toBe('source');
			expect(declaration.attributes).toHaveLength(1);
			expect(declaration.attributes[0].value.value).toBe('wasm');
		});

		it('reads `source` before a second `from` as the phase, binding `from`', () => {
			const [declaration] = parseModule(
				"import source from from './module.wasm';",
				'App.tsrx',
			).body;

			assert_type(declaration, 'ImportDeclaration');
			expect(declaration.phase).toBe('source');
			expect(declaration.specifiers[0].local.name).toBe('from');
			expect(declaration.source.value).toBe('./module.wasm');
		});

		it('parses a dynamic source phase import with options and trailing commas', () => {
			const expression = findNode(
				"const module = import.source('./module.wasm', { with: { type: 'wasm' } },);",
				'ImportExpression',
			);

			expect(expression.phase).toBe('source');
			expect(as_type(expression.source, 'Literal').value).toBe('./module.wasm');
			expect(expression.options?.type).toBe('ObjectExpression');

			const trailing = findNode(
				"const module = import.source('./module.wasm',);",
				'ImportExpression',
			);
			expect(trailing.phase).toBe('source');
			expect(trailing.options).toBeNull();
		});

		it('keeps source as an ordinary import binding where it cannot be the phase', () => {
			for (const [source, names, from] of /** @type {const} */ ([
				["import source from './source.js';", ['source'], "'./source.js'"],
				["import source, { other } from './source.js';", ['source', 'other'], "'./source.js'"],
				// A default import from an inline module
				['import source from server;', ['source'], 'server'],
			])) {
				const [declaration] = parseModule(source, 'App.tsrx').body;

				assert_type(declaration, 'ImportDeclaration');
				expect(declaration.phase, source).toBeUndefined();
				expect(
					declaration.specifiers.map((specifier) => specifier.local.name),
					source,
				).toEqual(names);
				expect(source.slice(declaration.source.start, declaration.source.end), source).toBe(from);
			}

			const [equals] = parseModule("import source = require('./source.js');", 'App.tsrx').body;
			expect(equals).toMatchObject({ type: 'TSImportEqualsDeclaration', id: { name: 'source' } });
		});

		it('reports named, namespace, and missing bindings as TypeScript does, from a parse that goes on', () => {
			for (const [source, error] of /** @type {const} */ ([
				["import source { module } from './module.wasm';", TS_ERRORS.IMPORT_SOURCE_NAMED],
				["import source * as module from './module.wasm';", TS_ERRORS.IMPORT_SOURCE_NAMED],
				["import source module, { other } from './module.wasm';", TS_ERRORS.IMPORT_SOURCE_NAMED],
				["import source './module.wasm';", TS_ERRORS.IMPORT_SOURCE_BINDING],
			])) {
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(error_with(error, '1:7'));

				/** @type {CompileError[]} */
				const errors = [];
				const [declaration] = parseModule(source, 'App.tsrx', { collect: true, errors }).body;
				expect(
					errors.map((found) => found.code),
					source,
				).toEqual([error.code]);
				expect(as_type(declaration, 'ImportDeclaration').phase, source).toBe('source');
			}
		});

		it('reports a phase import from an inline module as TypeScript does, from a parse that goes on', () => {
			for (const source of [
				'import source module from server;',
				'import source { module } from server;',
				'import defer * as feature from server;',
				'import defer feature from server;',
			]) {
				const pos = source.indexOf('server');
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					error_with(TS_ERRORS.STRING_LITERAL_EXPECTED, `1:${pos}`),
				);

				// TypeScript's checker reports only this, and not the bindings.
				/** @type {CompileError[]} */
				const errors = [];
				const [declaration] = parseModule(source, 'App.tsrx', { collect: true, errors }).body;
				expect(
					errors.map((found) => [found.code, found.pos]),
					source,
				).toEqual([[TS_ERRORS.STRING_LITERAL_EXPECTED.code, pos]]);
				expect(as_type(declaration, 'ImportDeclaration').source, source).toMatchObject({
					type: 'Identifier',
					name: 'server',
				});
			}
		});

		it('never reads an import with a phase as an import-equals declaration', () => {
			// TypeScript expects `from` after the binding.
			for (const source of [
				"import source module = require('./module.wasm');",
				"import defer feature = require('./feature.js');",
			]) {
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					error_with(TS_ERRORS.TOKEN_EXPECTED('from'), `1:${source.indexOf('=')}`),
				);
			}
		});
	});

	// The parser accepts everything the installed acorn supports, not only ES2022.
	describe('syntax newer than ES2022', () => {
		/** @type {Array<[string, () => ParseOptions | undefined]>} */
		const option_sets = [
			['without options', () => undefined],
			['with the formatter options', () => ({ collect: true, comments: [] })],
			['in loose mode', () => ({ loose: true, errors: [], comments: [] })],
		];

		/**
		 * Every node of `type` in the parsed source, in source order.
		 *
		 * @template {NodeTypeName} T
		 * @param {string} source
		 * @param {T} type
		 * @param {ParseOptions} [options]
		 * @returns {NodeOfType<T>[]}
		 */
		function find_all(source, type, options) {
			/** @type {NodeOfType<T>[]} */
			const found = [];
			find_first(parseModule(source, 'App.tsrx', options), (node) => {
				if (node.type === type) found.push(/** @type {NodeOfType<T>} */ (node));
				return false;
			});
			return found;
		}

		describe.each(option_sets)('%s', (_, options) => {
			it('parses using and await using declarations with type annotations', () => {
				const declarations = find_all(
					`{
						using handle: Disposable = open();
					}
					async function load() {
						await using connection: AsyncDisposable = await connect(), other = g();
					}`,
					'VariableDeclaration',
					options(),
				);

				expect(declarations.map((declaration) => declaration.kind)).toEqual([
					'using',
					'await using',
				]);
				const handle = as_type(declarations[0].declarations[0].id, 'Identifier');
				expect(handle.name).toBe('handle');
				expect(handle.typeAnnotation?.typeAnnotation.type).toBe('TSTypeReference');
				expect(declarations[1].declarations).toHaveLength(2);
			});

			it('parses using and await using declarations in for...of heads', () => {
				const loops = find_all(
					`async function load(items, stream) {
						for (using item of items) {}
						for await (await using item of stream) {}
					}`,
					'ForOfStatement',
					options(),
				);

				expect(
					loops.map((loop) => [as_type(loop.left, 'VariableDeclaration').kind, loop.await]),
				).toEqual([
					['using', false],
					['await using', true],
				]);
			});

			it('parses using declarations in a component body', () => {
				const declarations = find_all(
					`function App() @{
						using handle = open();
						<div>{handle.name}</div>
					}`,
					'VariableDeclaration',
					options(),
				);

				expect(declarations.map((declaration) => declaration.kind)).toEqual(['using']);
			});

			it('parses a hashbang as the line comment at offset 0', () => {
				const parse_options = options();
				const ast = parseModule(
					'#!/usr/bin/env node\nconsole.log(1);\n',
					'App.tsrx',
					parse_options,
				);
				const hashbang = { type: 'Line', value: '/usr/bin/env node', start: 0, end: 19 };

				expect(ast.body.map((node) => node.type)).toEqual(['ExpressionStatement']);
				expect(ast.body[0].leadingComments).toEqual([expect.objectContaining(hashbang)]);
				if (parse_options?.comments) {
					expect(parse_options.comments).toEqual([expect.objectContaining(hashbang)]);
				}
			});

			it('parses the regex v flag and modifiers', () => {
				const literals = find_all(
					'const set = /[\\p{L}--[a-z]]/v;\nconst modified = /(?i:a)b/;',
					'Literal',
					options(),
				);

				expect(literals.map((literal) => 'regex' in literal && literal.regex)).toEqual([
					{ pattern: '[\\p{L}--[a-z]]', flags: 'v' },
					{ pattern: '(?i:a)b', flags: '' },
				]);
			});
		});

		it('rejects a hashbang that does not start the file', () => {
			for (const source of ['\n#!/usr/bin/env node\n', 'foo();\n#!/usr/bin/env node\n']) {
				expect(() => parseModule(source, 'App.tsrx')).toThrow();
			}
		});

		it('rejects a using declaration in a for...in head, as TypeScript does', () => {
			/** @type {Array<[source: string, error: ErrorKind]>} */
			const cases = [
				['for (using item in items) {}', TS_ERRORS.FOR_IN_USING],
				['async function f() { for (await using item in items) {} }', TS_ERRORS.FOR_IN_AWAIT_USING],
			];
			for (const [source, error] of cases) {
				expect(() => parseModule(source, 'App.tsrx')).toThrow(error_with(error));
			}
		});

		it('reads a using declaration where TypeScript does', () => {
			// `using x = y;` on the line after `await` is an `await using`
			// declaration, as TypeScript reads it, which compiles to `await using`.
			for (const source of [
				'async function f(y) {\n\tawait\n\tusing x = y;\n}',
				'async function f(y) {\n\tfor (await\n\tusing x of y) {}\n}',
				'await\nusing x = y;',
			]) {
				const [declaration] = find_all(source, 'VariableDeclaration');
				expect(declaration?.kind, source).toBe('await using');
			}
			// Without a name or `{` on the line of `using`, it's an expression: also
			// before `/`, a division, and before a reserved word.
			for (const source of [
				'await\nusing;',
				'await\nusing.x;',
				'await\nusing\nx = y;',
				'async function f(using, x) {\n\tawait using / x;\n}',
				'async function f(using, x) {\n\tawait\n\tusing / x;\n}',
			]) {
				expect(find_all(source, 'VariableDeclaration'), source).toEqual([]);
			}
			const reserved = 'async function f() {\n\tawait\n\tusing enum = null;\n}';
			expect(() => parseModule(reserved, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: 'TS1005', pos: reserved.indexOf('enum') }),
			);

			// A binding pattern, which TypeScript's checker reports at the pattern
			// (TS1492), and nothing else about the declarator: a strict parse throws
			// it, and a collecting one records it and keeps the pattern.
			/** @type {Array<[source: string, kind: string, at: string]>} */
			const patterns = [
				['using {x} = y;', 'using', '{x}'],
				['using {x}: T = y;', 'using', '{x}'],
				['using {x};', 'using', '{x}'],
				['using z = w, [x] = y;', 'using', '[x]'],
				['async function f() {\n\tawait using {x} = y;\n}', 'await using', '{x}'],
				['async function f() {\n\tawait\n\tusing {x} = y;\n}', 'await using', '{x}'],
				['for (using {x} of y) {}', 'using', '{x}'],
			];
			for (const [source, kind, at] of patterns) {
				const error = TS_ERRORS.USING_BINDING_PATTERN(kind);
				const pos = source.indexOf(at);
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					expect.objectContaining({
						code: 'TS1492',
						message: expect.stringContaining(error.message),
						pos,
					}),
				);
				/** @type {CompileError[]} */
				const errors = [];
				const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
				expect(
					errors.map((found) => [found.code, found.message, found.pos, found.end]),
					source,
				).toEqual([['TS1492', error.message, pos, pos + at.length]]);
				const ids = find_all(source, 'VariableDeclarator', { collect: true, errors: [] }).map(
					(declarator) => declarator.id.type,
				);
				expect(ids, source).toContain(at.startsWith('{') ? 'ObjectPattern' : 'ArrayPattern');
				expect(ast.body.length, source).toBeGreaterThan(0);
			}

			// After `declare`, TypeScript reports the modifier first.
			for (const [source, codes] of /** @type {Array<[string, string[]]>} */ ([
				['declare using {x} = y;', ['TS1491', 'TS1492']],
				['declare await using {x} = y;', ['TS1495', 'TS1492']],
				['declare await\nusing x = y;', ['TS1495']],
				['abstract using {x} = y;', ['TS1242', 'TS1492']],
			])) {
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					expect.objectContaining({ code: codes[0], pos: 0 }),
				);
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { collect: true, errors });
				expect(
					errors.map((found) => found.code),
					source,
				).toEqual(codes);
			}

			// TypeScript's checker reports a modifier, and a `using` declaration
			// before `in` (TS1493, TS1494, on the declaration), before TS1492, and
			// TS1492 before the errors in the pattern. The first is what a strict
			// parse throws.
			for (const [source, expected] of /** @type {Array<[string, Array<[string, string]>]>} */ ([
				[
					'export declare using {x} = y;',
					[
						['TS1491', 'export'],
						['TS1492', '{x}'],
					],
				],
				[
					'using { ...x, y } = z;',
					[
						['TS1492', '{ ...x, y }'],
						['TS2462', 'x'],
					],
				],
				[
					'using w = v, { ...x, y } = z;',
					[
						['TS1492', '{ ...x, y }'],
						['TS2462', 'x'],
					],
				],
				[
					'using {a = () => { using {b} = c; }} = y;',
					[
						['TS1492', '{a = () => { using {b} = c; }}'],
						['TS1492', '{b}'],
					],
				],
				['for (using x in y) {}', [['TS1493', 'using x']]],
				[
					'for (using {x} in y) {}',
					[
						['TS1493', 'using {x}'],
						['TS1492', '{x}'],
					],
				],
				[
					'async function f() {\n\tfor (await using {x} in y) {}\n}',
					[
						['TS1494', 'await using {x}'],
						['TS1492', '{x}'],
					],
				],
			])) {
				const ranges = expected.map(([code, at]) => {
					const pos = source.indexOf(at, at === 'x' ? source.indexOf('...') : 0);
					return [code, pos, pos + at.length];
				});
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					expect.objectContaining({ code: ranges[0][0], pos: ranges[0][1] }),
				);
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { collect: true, errors });
				expect(
					errors.map((found) => [found.code, found.pos, found.end]),
					source,
				).toEqual(ranges);
			}

			// TypeScript reports a syntax error in the statement, or in a `for` head's
			// declaration list, alone.
			for (const [source, code, at] of [
				['using {x} = ;', 'TS1012', ';'],
				['using {x} y;', 'TS1005', 'y'],
				['using {x} = y z;', 'TS1005', 'z'],
				['for (using {x} = y z;;) {}', 'TS1012', 'z'],
			]) {
				for (const options of [undefined, { collect: true, errors: [] }]) {
					expect(() => parseModule(source, 'App.tsrx', options), source).toThrow(
						expect.objectContaining({ code, pos: source.indexOf(at) }),
					);
				}
			}

			// In a namespace, TS2852 at `await` comes first, by position.
			const in_namespace = 'namespace N { await using { x } = y; }';
			expect(() => parseModule(in_namespace, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: 'TS2852', pos: in_namespace.indexOf('await') }),
			);
			/** @type {CompileError[]} */
			const namespace_errors = [];
			parseModule(in_namespace, 'App.tsrx', { collect: true, errors: namespace_errors });
			expect(namespace_errors.map((found) => found.code)).toEqual(['TS2852', 'TS1492']);

			// A declaration without a pattern reports its errors as they come, as a
			// `let` does: TS2451 with its range, before an error in a template after it.
			const redeclared = 'using x=1, x = () => @{ <a/>; <b/> };';
			expect(() => parseModule(redeclared, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: 'TS2451', pos: 11, end: 12 }),
			);
			/** @type {CompileError[]} */
			const redeclared_errors = [];
			parseModule(redeclared, 'App.tsrx', { collect: true, errors: redeclared_errors });
			expect(redeclared_errors.map((found) => found.code)).toEqual(['TS2451', 'TSRX2011']);
			const in_head = 'for (using x=1,x=2;;) {}';
			expect(() => parseModule(in_head, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: 'TS2451', pos: 15, end: 16 }),
			);

			// A syntax error that a collecting parse records and reads on after (a
			// JSX name with an escape, TS17021) is reported alone too.
			const B = String.fromCharCode(92);
			for (const source of [
				`using {x} = <Inn${B}u0065r />;`,
				`using {x = <Inn${B}u0065r />} = y;`,
			]) {
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { collect: true, errors });
				expect(
					errors.map((found) => found.code),
					source,
				).toEqual(['TS17021']);
			}
			// It comes first, before the modifier's error too.
			for (const source of [
				`declare using x = <Inn${B}u0065r />;`,
				`export declare using x = <Inn${B}u0065r />;`,
				`abstract using x = <Inn${B}u0065r />;`,
			]) {
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { collect: true, errors });
				expect(errors[0]?.code, source).toBe('TS17021');
			}
			// And a strict parse throws it, before a checker error after it in a
			// speculative parse, when the statement stops at a syntax error.
			const speculative = `declare using x = <T,>(a = <A${B}u0062 />, a) => 0 x;`;
			expect(() => parseModule(speculative, 'App.tsrx')).toThrow(
				expect.objectContaining({ code: 'TS17021', pos: speculative.indexOf('A') }),
			);

			// TypeScript checks no name in a pattern it reports (TS2480 for `let`).
			/** @type {CompileError[]} */
			const let_errors = [];
			parseModule('using {let} = null;', 'App.tsrx', { collect: true, errors: let_errors });
			expect(let_errors.map((found) => found.code)).toEqual(['TS1492', 'TS1214']);

			// In a `for` head, `await using of` is a declaration, as in TypeScript.
			const [head] = find_all(
				'async function f() {\n\tfor (await\n\tusing of = null; ; ) {}\n}',
				'VariableDeclaration',
			);
			expect([head?.kind, /** @type {any} */ (head?.declarations[0].id).name]).toEqual([
				'await using',
				'of',
			]);
			// And `using of` before `=`, `:` or `;` on any line, where acorn took it
			// only before `=` on its line.
			// The name it spells, written with an escape too, as TypeScript reads it.
			for (const source of [
				'for (using of: null = null; ; ) {}',
				'for (using\n\tof = null; ; ) {}',
				`for (using\n\t${B}u006ff = null; ; ) {}`,
				`for (using\n\t${B}u{6f}f: null = null; ; ) {}`,
			]) {
				const [typed] = find_all(source, 'VariableDeclaration');
				expect([typed?.kind, /** @type {any} */ (typed?.declarations[0].id).name], source).toEqual([
					'using',
					'of',
				]);
			}
		});
	});

	it('parses returned tags as JSXElement nodes', () => {
		const returned = getReturned('function MyApp() { return <div />; }');

		assert_type(returned, 'JSXElement');
		expect(openingName(returned).name).toBe('div');
		expect(as_type(returned, 'JSXElement').openingElement.selfClosing).toBe(true);
	});

	it('parses returned tags after comments as JSXElement return arguments', () => {
		const returned = getReturned('function MyApp() { return /* comment */ <div />; }');

		assert_type(returned, 'JSXElement');
		expect(openingName(returned).name).toBe('div');
	});

	it('parses self-closing dynamic element tags', () => {
		const source = 'function MyApp() { return <{Tag} class="card" />; }';
		const returned = getReturned(source);

		assert_type(returned, 'JSXElement');
		expect(as_type(returned, 'JSXElement').isDynamic).toBe(true);
		expect(as_type(returned, 'JSXElement').openingElement.isDynamic).toBe(true);
		expect(as_type(returned, 'JSXElement').openingElement.selfClosing).toBe(true);
		expect(as_type(returned, 'JSXElement').closingElement).toBeNull();
		expect(as_type(returned, 'JSXElement').openingElement.name.type).toBe('JSXExpressionContainer');
		expect(
			as_type(as_type(returned, 'JSXElement').openingElement.name, 'JSXExpressionContainer')
				.isDynamic,
		).toBe(true);
		expect(dynamicName(as_type(returned, 'JSXElement')).type).toBe('Identifier');
		expect(as_type(dynamicName(as_type(returned, 'JSXElement')), 'Identifier').name).toBe('Tag');
		expect(
			source.slice(
				dynamicName(as_type(returned, 'JSXElement')).start,
				dynamicName(as_type(returned, 'JSXElement')).end,
			),
		).toBe('Tag');
	});

	it('parses dynamic element tags with matching closing tags', () => {
		const source = `function MyApp() {
			return <{Child} class="card"><div>Hello</div></{Child}>;
		}`;
		const returned = getReturned(source);

		assert_type(returned, 'JSXElement');
		expect(as_type(returned, 'JSXElement').isDynamic).toBe(true);
		expect(as_type(dynamicName(as_type(returned, 'JSXElement')), 'Identifier').name).toBe('Child');
		expect(as_type(returned, 'JSXElement').closingElement?.isDynamic).toBe(true);
		expect(as_type(returned, 'JSXElement').closingElement?.name.type).toBe(
			'JSXExpressionContainer',
		);
		expect(
			as_type(
				as_type(as_type(returned, 'JSXElement').closingElement?.name, 'JSXExpressionContainer')
					.expression,
				'Identifier',
			).name,
		).toBe('Child');
		expect(returned.children.map((child) => child.type)).toEqual(['JSXElement']);
	});

	it('parses supported dynamic element name expressions', () => {
		const cases = [
			['<{Tag} />', 'Identifier', 'Tag'],
			['<{something.prop} />', 'MemberExpression', 'something.prop'],
			['<{Content.value.inner} />', 'MemberExpression', 'Content.value.inner'],
			['<{this.tag} />', 'MemberExpression', 'this.tag'],
			['<{arr[0]} />', 'MemberExpression', 'arr[0]'],
			['<{registry[name]} />', 'MemberExpression', 'registry[name]'],
			["<{registry['a-b']} />", 'MemberExpression', "registry['a-b']"],
			['<{registry[props.kind].tag} />', 'MemberExpression', 'registry[props.kind].tag'],
			["<{'div'} />", 'Literal', "'div'"],
			['<{/* c */ Tag /* d */} />', 'Identifier', 'Tag'],
		];

		for (const [tag, expressionType, expressionSource] of cases) {
			const source = `function MyApp() { return ${tag}; }`;
			for (const options of [undefined, { collect: true, errors: [] }]) {
				const ast = parseModule(source, 'App.tsrx', options);
				const returned = /** @type {AST.ReturnStatement} */ (
					/** @type {AST.FunctionDeclaration} */ (ast.body[0]).body.body[0]
				).argument;
				const expression = dynamicName(as_type(returned, 'JSXElement'));
				expect(as_type(returned, 'JSXElement').isDynamic, tag).toBe(true);
				expect(expression.type, tag).toBe(expressionType);
				expect(source.slice(expression.start, expression.end), tag).toBe(expressionSource);
				expect(options?.errors ?? [], tag).toEqual([]);
			}
		}
	});

	it('parses a return after a fragment variable initializer without an explicit semicolon', () => {
		const ast = parseModule(
			`function MyComponent() {
  const mySpan = <>
  </>

  return <>{mySpan}</>
}`,
			'App.tsrx',
		);

		const [declaration, statement] = functionBody(ast);
		expect(declaratorInit(declaration).type).toBe('JSXFragment');
		assert_type(statement, 'ReturnStatement');
		expect(statement.argument?.type).toBe('JSXFragment');
	});

	it('parses a return after a fragment initializer with style children without an explicit semicolon', () => {
		const ast = parseModule(
			`function MyComponent() {
  const mySpan = <>
    <span />
    <style>
      span { color: black; }
    </style>
  </>

  return <>{mySpan}</>
}`,
			'App.tsrx',
		);

		const [declaration, statement] = functionBody(ast);
		const fragment = declaratorInit(declaration);
		assert_type(fragment, 'JSXFragment');
		expect(fragment.children.some((child) => child.type === 'JSXStyleElement')).toBe(true);
		assert_type(statement, 'ReturnStatement');
		expect(statement.argument?.type).toBe('JSXFragment');
	});

	it('parses a return or throw of an element after a semicolon-less element with children', () => {
		for (const [previous, next] of [
			['const a = <span>x</span>', 'return <div />'],
			['const a = <span>{x}</span>', 'return <div />'],
			['a = <span>x</span>', 'return <div />'],
			['const a = <span>x</span>', 'return <div>{a}</div>'],
			['const a = <span>x</span>', 'throw <div />'],
		]) {
			for (const close of ['\n}', ' }']) {
				const ast = parseModule(
					`function MyComponent() {\n  ${previous}\n  ${next}${close}`,
					'App.tsrx',
				);
				const [first, statement] = functionBody(ast);
				expect(first.type).toBe(
					previous.startsWith('const') ? 'VariableDeclaration' : 'ExpressionStatement',
				);
				const argument =
					statement.type === 'ThrowStatement'
						? statement.argument
						: as_type(statement, 'ReturnStatement').argument;
				expect(argument?.type).toBe('JSXElement');
			}
		}
	});

	it('reads an element after an expression keyword that follows a semicolon-less element', () => {
		const ast = parseModule(
			`function* items(kind) {
  let a = <span>x</span>
  yield <li />
  switch (kind) {
    case 1: a = <span>y</span>
    case <li />: break
  }
  if (kind) a = <span>z</span>
  else <li />
}`,
			'App.tsrx',
		);

		const [, yielded, switched, branch] = functionBody(ast);
		const yield_expression = as_type(
			as_type(yielded, 'ExpressionStatement').expression,
			'YieldExpression',
		);
		expect(yield_expression.argument?.type).toBe('JSXElement');
		expect(as_type(switched, 'SwitchStatement').cases[1].test?.type).toBe('JSXElement');
		expect(as_type(branch, 'IfStatement').alternate?.type).toBe('JSXElement');
	});

	it('honors ASI for returned tags after a newline', () => {
		const ast = parseModule(
			`function MyApp() {
				return
				<div />;
			}`,
			'App.tsrx',
		);

		const body = functionBody(ast);
		expect(body[0].type).toBe('ReturnStatement');
		expect(as_type(body[0], 'ReturnStatement').argument).toBeNull();
		expect(body[1].type).toBe('JSXElement');
		expect(as_type(as_type(body[1], 'JSXElement').openingElement.name, 'JSXIdentifier').name).toBe(
			'div',
		);
	});

	it('starts an element after comments on the line after a semicolon-less statement', () => {
		for (const comment of [
			'/* render */',
			'/* a */ /* b */',
			'/* a /* b */',
			'// note\n  /* render */',
		]) {
			const block = findNode(
				`export function App() @{\n  const x = a\n  ${comment} <div />\n}`,
				'JSXCodeBlock',
			);
			expect(block.body.map((node) => node.type)).toEqual(['VariableDeclaration']);
			expect(declaratorInit(block.body[0]).type).toBe('Identifier');
			expect(codeBlockRender(block).type).toBe('JSXElement');

			const body = functionBody(
				parseModule(`function f() {\n  const x = a\n  ${comment} <div />\n}`, 'App.tsrx'),
			);
			expect(body.map((node) => node.type)).toEqual(['VariableDeclaration', 'JSXElement']);

			const program = parseModule(`a\n${comment} <div />\n`, 'App.tsrx');
			expect(program.body.map((node) => node.type)).toEqual(['ExpressionStatement', 'JSXElement']);
		}

		// A comment that spans lines separates the statements like a line break.
		const block = findNode(
			'export function App() @{\n  const x = a /* a\n  b */ <div />\n}',
			'JSXCodeBlock',
		);
		expect(codeBlockRender(block).type).toBe('JSXElement');
	});

	it('keeps a `<` after a comment on the same line as the previous value a comparison', () => {
		for (const source of ['x = a /* note */ < b', 'x = a\n/* note */ < b']) {
			const statement = firstStatement(parseModule(source, 'App.tsrx'), 'ExpressionStatement');
			const assignment = as_type(statement.expression, 'AssignmentExpression');
			expect(as_type(assignment.right, 'BinaryExpression').operator).toBe('<');
		}
		expect(() =>
			parseModule('export function App() @{\n  const x = a /* note */ <div />\n}', 'App.tsrx'),
		).toThrow();
	});

	it('reads an element with attributes after a semicolon-less element with children', () => {
		for (const previous of [
			'const render = (item) => <><Item /></>',
			'const render = <b>x</b>',
			'const render = <b>{x}</b>',
		]) {
			const body = functionBody(
				parseModule(
					`function Test(props) {\n  ${previous}\n  <List renderItem={render} key="a" />\n}`,
					'App.tsrx',
				),
			);
			const program = parseModule(
				`${previous}\n<List renderItem={render} key="a" />\n`,
				'App.tsrx',
			);
			for (const statements of [body, program.body]) {
				expect(statements.map((node) => node.type)).toEqual(['VariableDeclaration', 'JSXElement']);
				const list = as_type(statements[1], 'JSXElement');
				expect(
					list.openingElement.attributes.map(
						(attribute) => as_type(as_type(attribute, 'JSXAttribute').name, 'JSXIdentifier').name,
					),
				).toEqual(['renderItem', 'key']);
			}
		}
	});

	it('ends the statement at an element before a template literal on the next line', () => {
		for (const [element, type] of [
			['<b>x</b>', 'JSXElement'],
			['<>x</>', 'JSXFragment'],
			['<b />', 'JSXElement'],
		]) {
			const source = `const a = ${element}\n\`t\${a}\``;
			for (const ast of [
				parseModule(`function f() {\n  ${source}\n}`, 'App.tsrx'),
				parseModule(`${source}\n`, 'App.tsrx'),
			]) {
				const [declaration, statement] =
					ast.body[0].type === 'FunctionDeclaration' ? functionBody(ast) : ast.body;
				// An element isn't a left-hand-side expression, as in TypeScript, so
				// the template literal isn't a tagged template on it and starts the
				// next statement (#426). Babel reads a tagged template here.
				expect(declaratorInit(declaration).type).toBe(type);
				const template = as_type(
					as_type(statement, 'ExpressionStatement').expression,
					'TemplateLiteral',
				);
				expect(template.quasis.map((quasi) => quasi.value.raw)).toEqual(['t', '']);
				expect(template.expressions.map((node) => node.type)).toEqual(['Identifier']);
			}
		}
	});

	it('divides after an element outside a template', () => {
		for (const [element, type] of [
			['<span />', 'JSXElement'],
			['<span>x</span>', 'JSXElement'],
			['<>x</>', 'JSXFragment'],
			['<{tag}>\n  <b>x</b>\n</{tag}>', 'JSXElement'],
		]) {
			const declaration = firstStatement(
				parseModule(`const half = ${element} / 2\n`, 'App.tsrx'),
				'VariableDeclaration',
			);
			const [returned] = functionBody(
				parseModule(`function f() {\n  return ${element} / 2\n}`, 'App.tsrx'),
			);
			for (const expression of [
				declaratorInit(declaration),
				found(as_type(returned, 'ReturnStatement').argument),
			]) {
				const division = as_type(expression, 'BinaryExpression');
				expect(division.operator).toBe('/');
				expect(division.left.type).toBe(type);
				expect(as_type(division.right, 'Literal').value).toBe(2);
			}
		}

		// A regular expression on the next line divides too, as in TypeScript.
		const declaration = firstStatement(
			parseModule('const b = <b>x</b>\n/re/g\n', 'App.tsrx'),
			'VariableDeclaration',
		);
		const outer = as_type(declaratorInit(declaration), 'BinaryExpression');
		const inner = as_type(outer.left, 'BinaryExpression');
		expect([inner.left.type, inner.operator, outer.operator]).toEqual(['JSXElement', '/', '/']);
		expect(as_type(outer.right, 'Identifier').name).toBe('g');

		// Inside a template, a `/` after an element is still text.
		const container = firstStatement(
			parseModule('<div><span /> / 2<b>x</b>/3</div>\n', 'App.tsrx'),
			'JSXElement',
		);
		expect(
			container.children.map((node) =>
				node.type === 'JSXText' ? node.value : openingName(as_type(node, 'JSXElement')).name,
			),
		).toEqual(['span', ' / 2', 'b', '/3']);

		// The `}` after a code block's rendered dynamic element closes the block.
		const block = findNode(
			'export function Panel() @{\n  <{tag} class="panel">\n    <h2>{title}</h2>\n  </{tag}>\n}',
			'JSXCodeBlock',
		);
		expect(dynamicName(as_type(codeBlockRender(block), 'JSXElement')).type).toBe('Identifier');
	});

	it('reads an element after await as the awaited value', () => {
		const [declaration, statement] = functionBody(
			parseModule(
				'async function load() {\n  const view = await <div>a</div>\n  await <div />\n}',
				'App.tsrx',
			),
		);
		const top_level = firstStatement(
			parseModule('await <></>\n', 'App.tsrx'),
			'ExpressionStatement',
		);
		for (const [expression, type] of [
			[declaratorInit(declaration), 'JSXElement'],
			[as_type(statement, 'ExpressionStatement').expression, 'JSXElement'],
			[top_level.expression, 'JSXFragment'],
		]) {
			expect(as_type(expression, 'AwaitExpression').argument.type).toBe(type);
		}

		// Where `await` is a name, `<` after it still compares.
		const [returned] = functionBody(
			parseModule('async function f() {\n  return x.await < y\n}', 'App.tsrx'),
		);
		const comparison = as_type(
			found(as_type(returned, 'ReturnStatement').argument),
			'BinaryExpression',
		);
		expect(comparison.operator).toBe('<');
	});

	it('divides after the first token of a code block setup statement', () => {
		for (const statement of ['total / count > 1 && log();', 'a / b;', '(a) / b;']) {
			for (const setup of [[statement], ['const q = 1;', statement]]) {
				const block = findNode(
					`export function App() @{\n  ${setup.join('\n  ')}\n  <span />\n}`,
					'JSXCodeBlock',
				);
				const directive = findNode(
					`export function App() @{\n  <>\n    @if (x) {\n      ${setup.join('\n      ')}\n      <span />\n    }\n  </>\n}`,
					'JSXIfExpression',
				);
				const directive_body = blockBody(directive.consequent);
				expect(directive_body.at(-1)?.type).toBe('JSXElement');
				for (const body of [block.body, directive_body.slice(0, -1)]) {
					const division = find_first(
						as_type(body.at(-1), 'ExpressionStatement').expression,
						(node) => node.type === 'BinaryExpression' && node.operator === '/',
					);
					expect(as_type(division, 'BinaryExpression').left.type).toBe('Identifier');
				}
				expect(codeBlockRender(block).type).toBe('JSXElement');
			}
		}

		// A statement that starts with a regular expression still reads it.
		const block = findNode(
			'export function App() @{\n  /a/.test(s);\n  <span />\n}',
			'JSXCodeBlock',
		);
		const call = as_type(
			as_type(block.body[0], 'ExpressionStatement').expression,
			'CallExpression',
		);
		expect(regexLiteral(as_type(call.callee, 'MemberExpression').object).pattern).toBe('a');

		// A `/` after a name on the next line divides, as in a function body, so
		// `a / b / .test(s)` is a syntax error.
		expect(() =>
			parseModule('export function App() @{\n  a\n  /b/.test(s)\n  <span />\n}', 'App.tsrx'),
		).toThrow();

		// A code block used as a value divides after its `}`, with or without
		// setup statements before its render node.
		for (const setup of ['', 'const q = 1; ']) {
			const declaration = firstStatement(
				parseModule(`const a = @{ ${setup}<b /> } / 2\n`, 'App.tsrx'),
				'VariableDeclaration',
			);
			const division = as_type(declaratorInit(declaration), 'BinaryExpression');
			expect([division.left.type, division.operator]).toEqual(['JSXCodeBlock', '/']);
		}
	});

	it('starts an element after a semicolon-less statement that ends with a type', () => {
		for (const [statement, type] of [
			['const x = y as Foo', 'VariableDeclaration'],
			['const x = y satisfies Foo', 'VariableDeclaration'],
			['const x = y as Map<A, B>', 'VariableDeclaration'],
			['const x = y as () => void', 'VariableDeclaration'],
			['let x: Foo', 'VariableDeclaration'],
			['let x: Foo[]', 'VariableDeclaration'],
			['type T = Foo', 'TSTypeAliasDeclaration'],
		]) {
			const block = findNode(
				`export function App() @{\n  ${statement}\n  <Bar a={1} />\n}`,
				'JSXCodeBlock',
			);
			expect(block.body.map((node) => node.type)).toEqual([type]);
			expect(codeBlockRender(block).type).toBe('JSXElement');

			const body = functionBody(
				parseModule(`function f() {\n  ${statement}\n  <Bar a={1} />\n}`, 'App.tsrx'),
			);
			const program = parseModule(`${statement}\n/* note */ <Bar a={1} />\n`, 'App.tsrx');
			for (const statements of [body, program.body]) {
				expect(statements.map((node) => node.type)).toEqual([type, 'JSXElement']);
			}
		}
	});

	it('keeps a `<` that starts a line inside a type, or that a type can end at, a type operator', () => {
		const alias = firstStatement(
			parseModule('type F =\n  <T>(x: T) => T\n', 'App.tsrx'),
			'TSTypeAliasDeclaration',
		);
		expect(as_type(alias.typeAnnotation, 'TSFunctionType').typeParameters?.params).toHaveLength(1);

		const signatures = [
			firstStatement(
				parseModule('interface I {\n  a: Foo\n  <T>(x: T): void\n}\n', 'App.tsrx'),
				'TSInterfaceDeclaration',
			).body.body,
			as_type(
				firstStatement(
					parseModule('type L = {\n  a: Foo\n  <T>(x: T): void\n}\n', 'App.tsrx'),
					'TSTypeAliasDeclaration',
				).typeAnnotation,
				'TSTypeLiteral',
			).members,
		];
		for (const members of signatures) {
			expect(members.map((node) => node.type)).toEqual([
				'TSPropertySignature',
				'TSCallSignatureDeclaration',
			]);
		}

		const comparison = firstStatement(
			parseModule('const b = x as number\n< y\n', 'App.tsrx'),
			'VariableDeclaration',
		);
		expect(as_type(declaratorInit(comparison), 'BinaryExpression').operator).toBe('<');

		const program = parseModule('let x: Foo\n<T,>(a: T) => a\n', 'App.tsrx');
		const arrow = as_type(
			as_type(program.body[1], 'ExpressionStatement').expression,
			'ArrowFunctionExpression',
		);
		expect(arrow.typeParameters?.params).toHaveLength(1);
	});

	it('continues an expression after an element that starts a statement', () => {
		/** @type {Array<[string, NodeTypeName, string | null]>} */
		const cases = [
			['<div /> > 5;', 'BinaryExpression', '>'],
			['<div></div> >= 5;', 'BinaryExpression', '>='],
			['<div /> + 1;', 'BinaryExpression', '+'],
			['<div /> - 1;', 'BinaryExpression', '-'],
			['<div /> / 2;', 'BinaryExpression', '/'],
			['<div /> ** 2;', 'BinaryExpression', '**'],
			['<div /> === b;', 'BinaryExpression', '==='],
			['<div /> && b;', 'LogicalExpression', '&&'],
			['<></> ?? b;', 'LogicalExpression', '??'],
			['<div /> ? a : "b";', 'ConditionalExpression', null],
			['<div />, b;', 'SequenceExpression', null],
			['<div /> as any;', 'TSAsExpression', null],
		];
		for (const [source, type, operator] of cases) {
			for (const options of [undefined, { collect: true, comments: [] }]) {
				const program = parseModule(source, 'App.tsrx', options);
				const wrapped = `function f() {\n  ${source}\n}`;
				const body = functionBody(parseModule(wrapped, 'App.tsrx', options));
				for (const [statements, start] of /** @type {const} */ ([
					[program.body, 0],
					[body, wrapped.indexOf(source)],
				])) {
					expect(statements).toHaveLength(1);
					const statement = as_type(statements[0], 'ExpressionStatement');
					expect([statement.start, statement.end]).toEqual([start, start + source.length]);
					const expression = as_type(statement.expression, type);
					if (operator !== null) {
						expect(/** @type {AST.BinaryExpression} */ (expression).operator).toBe(operator);
					}
					// The element is the leftmost operand.
					const element = find_first(
						expression,
						(node) => node.type === 'JSXElement' || node.type === 'JSXFragment',
					);
					expect(element?.start).toBe(statement.start);
				}
			}
		}

		// The element is an operand like any other: operators bind by precedence.
		const [statement] = parseModule('<div /> > 5 && <b>x</b>;', 'App.tsrx').body;
		const logical = as_type(
			as_type(statement, 'ExpressionStatement').expression,
			'LogicalExpression',
		);
		expect(as_type(logical.left, 'BinaryExpression').left.type).toBe('JSXElement');
		expect(logical.right.type).toBe('JSXElement');

		// Without a semicolon, an element on the next line starts the next statement.
		expect(
			parseModule('<div /> > 5\n<span />\n', 'App.tsrx').body.map((node) => node.type),
		).toEqual(['ExpressionStatement', 'JSXElement']);
	});

	it('continues an expression after an element across a line break, as TSX does', () => {
		/** @type {Array<[string, NodeTypeName, string | null]>} */
		const cases = [
			['<div />\n> 5;', 'BinaryExpression', '>'],
			['<div></div>\n>= 5;', 'BinaryExpression', '>='],
			['<div />\n+ 1;', 'BinaryExpression', '+'],
			['<div />\n- -1;', 'BinaryExpression', '-'],
			['<div />\n/ 2;', 'BinaryExpression', '/'],
			['<div />\n** 2;', 'BinaryExpression', '**'],
			['<div />\n=== b;', 'BinaryExpression', '==='],
			['<div />\n<= 5;', 'BinaryExpression', '<='],
			['<div />\n<< 2;', 'BinaryExpression', '<<'],
			['<div />\ninstanceof X;', 'BinaryExpression', 'instanceof'],
			['<div />\n&& b;', 'LogicalExpression', '&&'],
			['<></>\n?? b;', 'LogicalExpression', '??'],
			['<div />\n? a : "b";', 'ConditionalExpression', null],
			['<div />\n, b;', 'SequenceExpression', null],
			['<div /> // note\n> 5;', 'BinaryExpression', '>'],
		];
		for (const [source, type, operator] of cases) {
			for (const options of [undefined, { collect: true, comments: [] }]) {
				const program = parseModule(source, 'App.tsrx', options);
				const wrapped = `function f() {\n  ${source}\n}`;
				const body = functionBody(parseModule(wrapped, 'App.tsrx', options));
				for (const [statements, start] of /** @type {const} */ ([
					[program.body, 0],
					[body, wrapped.indexOf(source)],
				])) {
					expect(statements).toHaveLength(1);
					const statement = as_type(statements[0], 'ExpressionStatement');
					expect([statement.start, statement.end]).toEqual([start, start + source.length]);
					const expression = as_type(statement.expression, type);
					if (operator !== null) {
						expect(/** @type {AST.BinaryExpression} */ (expression).operator).toBe(operator);
					}
					const element = find_first(
						expression,
						(node) => node.type === 'JSXElement' || node.type === 'JSXFragment',
					);
					expect(element?.start).toBe(statement.start);
				}
			}
		}

		// The statement before the element still ends where it did.
		const [declaration, statement] = parseModule('const a = 1;\n<div />\n=== x;', 'App.tsrx').body;
		expect(declaration.type).toBe('VariableDeclaration');
		expect(as_type(statement, 'ExpressionStatement').expression.type).toBe('BinaryExpression');
	});

	it('ends an element statement before `as` on the next line, a tag start, or a code block render node', () => {
		/** @param {string} source */
		const statementTypes = (source) =>
			parseModule(source, 'App.tsrx').body.map((node) =>
				node.type === 'ExpressionStatement' ? node.expression.type : node.type,
			);
		// TypeScript reads `as` and `satisfies` as operators only on the element's
		// line, and on the next line as a statement's name, before another token.
		expect(() => parseModule('<div />\nas any;', 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '2:0'),
		);
		expect(() => parseModule('<div />\nsatisfies any;', 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '2:0'),
		);
		// A tag start is the next element, not a comparison, and so is any `<`
		// that starts the next line.
		expect(statementTypes('<div /> <span />\n')).toEqual(['JSXElement', 'JSXElement']);
		expect(statementTypes('<div />\n<span />\n')).toEqual(['JSXElement', 'JSXElement']);
		expect(statementTypes('<div />\n<T,>(x: T) => x;\n')).toEqual([
			'JSXElement',
			'ArrowFunctionExpression',
		]);
		// Parentheses and `!` start the next statement, as in TypeScript.
		expect(statementTypes('<div />\n(a);\n')).toEqual(['JSXElement', 'Identifier']);
		expect(statementTypes('<div />\n!a;\n')).toEqual(['JSXElement', 'UnaryExpression']);

		// A code block's render node is an element, never an operand, on its line
		// or the next one.
		for (const source of [
			'export function App() @{ <div /> > 5 }',
			'export function App() @{\n  <div />\n  > 5\n}',
			'export function App() @{\n  @if (x) {\n    <div />\n    > 5\n  }\n}',
			'export function App() @{\n  @switch (x) {\n    @case 1: {\n      <div />\n      > 5\n    }\n  }\n}',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				error_with(TS_ERRORS.UNEXPECTED_TOKEN),
			);
		}
		for (const source of [
			'export function App() @{\n  const a = 1\n  <div /> + 1\n}',
			'export function App() @{\n  const a = 1\n  <div />\n  + 1\n}',
		]) {
			expect(() => parseModule(source, 'App.tsrx')).toThrow(
				error_with(TSRX_ERRORS.CODE_BLOCK_STATEMENT_AFTER_OUTPUT),
			);
			/** @type {CompileError[]} */
			const errors = [];
			const program = parseModule(source, 'App.tsrx', { loose: true, errors });
			const loose_block = codeBlock(
				as_type(
					as_type(
						firstStatement(program, 'ExportNamedDeclaration').declaration,
						'FunctionDeclaration',
					).body,
					'JSXCodeBlock',
				),
			);
			expect(loose_block.body.map((node) => node.type)).toEqual([
				'VariableDeclaration',
				'JSXElement',
				'ExpressionStatement',
			]);
			expect(errors.map((error) => error.code)).toEqual([
				TSRX_ERRORS.CODE_BLOCK_STATEMENT_AFTER_OUTPUT.code,
			]);
		}

		// A plain block in a setup statement holds statements, as a function body does.
		const setup = codeBlock(
			as_type(
				as_type(
					firstStatement(
						parseModule(
							'export function App() @{\n  if (x) {\n    <div />\n    > 5\n  }\n  <span />\n}',
							'App.tsrx',
						),
						'ExportNamedDeclaration',
					).declaration,
					'FunctionDeclaration',
				).body,
				'JSXCodeBlock',
			),
		);
		const [inner] = blockBody(as_type(setup.body[0], 'IfStatement').consequent);
		expect(as_type(inner, 'ExpressionStatement').expression.type).toBe('BinaryExpression');

		// Inside a template, what follows an element is text.
		for (const source of ['<div><span /> > 5</div>', '<div>\n  <span />\n  > 5\n</div>']) {
			const container = firstStatement(parseModule(source, 'App.tsrx'), 'JSXElement');
			expect(contentChildren(container).map((node) => node.type)).toEqual([
				'JSXElement',
				'JSXText',
			]);
		}
	});

	it('starts an element or fragment at its `<` when whitespace or a comment follows it', () => {
		const elements = [
			'< div>x</div>',
			'<  >x</>',
			'<\n  // note\n>\n  x\n</>',
			'</* note */div id="a" />',
			'<\n  /* note */\n  div\n>\n  x\n</div>',
		];
		/** @type {Array<(element: string) => string>} */
		const positions = [
			(element) => `const a = ${element};`,
			(element) => `${element};`,
			(element) => `function f() {\n  return ${element};\n}`,
			(element) => `function f() {\n  ${element}\n  > 5;\n}`,
			(element) => `export function App() @{\n  ${element}\n}`,
			(element) => `export function App() @{\n  @if (x) {\n    ${element}\n  }\n}`,
		];
		for (const element of elements) {
			for (const position of positions) {
				const source = position(element);
				const start = source.indexOf(element);
				for (const options of [undefined, { collect: true, comments: [] }]) {
					const node = find_first(
						parseModule(source, 'App.tsrx', options),
						(node) => node.type === 'JSXElement' || node.type === 'JSXFragment',
					);
					if (node?.type !== 'JSXElement' && node?.type !== 'JSXFragment') {
						throw new Error(`No element in ${JSON.stringify(source)}`);
					}
					const opening = node.type === 'JSXElement' ? node.openingElement : node.openingFragment;
					for (const located of [node, opening]) {
						expect(located.start, source).toBe(start);
						expect(located.loc?.start, source).toEqual(acorn.getLineInfo(source, start));
					}
				}
			}
		}
	});

	it('reads type parameters on the line after a declaration name', () => {
		/**
		 * @param {AST.Node} node
		 * @returns {unknown}
		 */
		const typeParameters = (node) =>
			/** @type {{ typeParameters?: { params: unknown[] } }} */ (node).typeParameters?.params;
		/** @type {Array<[string, (program: AST.Program) => AST.Node]>} */
		const cases = [
			['class G\n<T> {}', (program) => program.body[0]],
			['class G // comment\n<T> implements I<T> {}', (program) => program.body[0]],
			['const C = class\n<T> {};', (program) => declaratorInit(program.body[0])],
			['interface I\n<T> {}', (program) => program.body[0]],
			['type A\n<T> = T;', (program) => program.body[0]],
			['function f\n<T>() {}', (program) => program.body[0]],
			['const f = function\n<T>() {};', (program) => declaratorInit(program.body[0])],
			[
				'class A {\n  m\n  <T>() {}\n}',
				(program) => firstStatement(program, 'ClassDeclaration').body.body[0],
			],
			[
				'const o = {\n  m\n  <T>() {}\n};',
				(program) =>
					as_type(
						as_type(declaratorInit(program.body[0]), 'ObjectExpression').properties[0],
						'Property',
					).value,
			],
		];
		for (const [source, declaration] of cases) {
			for (const options of [undefined, { collect: true, comments: [] }]) {
				const program = parseModule(source, 'App.tsrx', options);
				expect(program.body).toHaveLength(1);
				expect(typeParameters(declaration(program))).toHaveLength(1);
			}
		}

		// After a declaration's body, an element on the next line starts a new statement.
		for (const source of ['class G {}\n<div />\n', 'function f() {}\n<div />\n']) {
			expect(parseModule(source, 'App.tsrx').body.map((node) => node.type)).toEqual([
				source.startsWith('class') ? 'ClassDeclaration' : 'FunctionDeclaration',
				'JSXElement',
			]);
		}
	});

	it('parses mixed scalar and JSX return branches', () => {
		const ast = parseModule(
			`function MyApp() {
				if (ready) {
					return "Ready";
				}
				if (empty) {
					return null;
				}
				return <div />;
			}`,
			'App.tsrx',
		);

		const [ready, empty, fallback] = functionBody(ast);
		expect(
			as_type(
				as_type(blockBody(as_type(ready, 'IfStatement').consequent)[0], 'ReturnStatement').argument,
				'Literal',
			).value,
		).toBe('Ready');
		expect(
			as_type(
				as_type(blockBody(as_type(empty, 'IfStatement').consequent)[0], 'ReturnStatement').argument,
				'Literal',
			).value,
		).toBeNull();
		expect(found(as_type(fallback, 'ReturnStatement').argument).type).toBe('JSXElement');
	});

	it('parses fragments as JSXFragment nodes', () => {
		const ast = parseModule('const x = <><div /></>;', 'App.tsrx');

		const value = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(value, 'JSXFragment');
		expect(value.openingFragment.type).toBe('JSXOpeningFragment');
		expect(value.closingFragment.type).toBe('JSXClosingFragment');
		expect(value.children.map((child) => child.type)).toEqual(['JSXElement']);
	});

	it('treats fragment text as JSXText', () => {
		const ast = parseModule(
			`export const FeatureCard = () => <>
				hello world
			</>;`,
			'App.tsrx',
		);

		const value = as_type(declaratorInit(exportedDeclaration(ast)), 'ArrowFunctionExpression').body;
		assert_type(value, 'JSXFragment');
		expect(value.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(value, 0, 'JSXText').value).toContain('hello world');
	});

	it('preserves JSX text whitespace around expression children', () => {
		const returned = getReturned(
			`function App() {
				return <div>{name} is visible</div>;
			}`,
		);

		expect(node_children(returned).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
		]);
		expect(child(returned, 1, 'JSXText').value).toBe(' is visible');
	});

	it('preserves same-line JSX whitespace text between expression children', () => {
		const returned = getReturned(
			`function App() {
				return <div>{first} {last}</div>;
			}`,
		);

		expect(node_children(returned).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(returned, 1, 'JSXText').value).toBe(' ');
	});

	// Regression: JSX text inside a `{ … }` expression container used to lose its
	// leading whitespace. A JSX element is parsed two different ways depending on
	// position — as native template raw text when it is a bare template child, and
	// through the JSX-expression reader when it is wrapped in `{ … }`. The latter
	// skipped leading whitespace before anchoring the JSXText token, so
	// `{<textarea>   a</textarea>}` came back as `a` while the bare
	// `<textarea>   a</textarea>` kept `   a`. Both paths must capture text identically.

	it('preserves leading whitespace in element text inside an expression container', () => {
		const returned = getReturned(
			`function App() {
				return <>{<textarea>   a</textarea>}</>;
			}`,
		);

		const textarea = child(returned, 0, 'JSXExpressionContainer').expression;
		assert_type(textarea, 'JSXElement');
		expect(textarea.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(textarea, 0, 'JSXText').value).toBe('   a');
	});

	it('captures element text identically for bare and expression-container elements', () => {
		const bare = findElement(`function App() { <textarea>   a</textarea> }`, 'textarea');
		const wrapped = findElement(
			`function App() { return <>{<textarea>   a</textarea>}</>; }`,
			'textarea',
		);

		expect(child(bare, 0, 'JSXText').value).toBe('   a');
		expect(child(wrapped, 0, 'JSXText').value).toBe(child(bare, 0, 'JSXText').value);
	});

	it('preserves leading newline-indented element text inside an expression container', () => {
		const textarea = findElement(
			`function App() {
				return <>{<textarea>
    C
abc
</textarea>}</>;
			}`,
			'textarea',
		);

		expect(textarea.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(textarea, 0, 'JSXText').value).toBe('\n    C\nabc\n');
	});

	it('preserves trailing and interior whitespace in expression-container element text', () => {
		const div = findElement(`function App() { return <>{<div>a   b   </div>}</>; }`, 'div');

		expect(div.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(div, 0, 'JSXText').value).toBe('a   b   ');
	});

	// The same preservation must hold for elements authored with TSRX template
	// syntax (`function … @{ … }`), both as bare native-template children and when
	// nested inside a `{ … }` expression container within the template body.

	it('preserves bare element text whitespace inside a TSRX template body', () => {
		const div = findElement(`function App() @{ <div>   a</div> }`, 'div');

		expect(div.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(div, 0, 'JSXText').value).toBe('   a');
	});

	it('preserves expression-container element text whitespace inside a TSRX template body', () => {
		const span = findElement(`function App() @{ <div>{<span>   x</span>}</div> }`, 'span');

		expect(span.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(span, 0, 'JSXText').value).toBe('   x');
	});

	it('preserves element text whitespace inside a TSRX @if block', () => {
		const textarea = findElement(
			`function App() @{
				@if (ok) {
					<textarea>   a</textarea>
				}
			}`,
			'textarea',
		);

		expect(textarea.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(textarea, 0, 'JSXText').value).toBe('   a');
	});

	it('preserves leading element text whitespace inside a TSRX @for block', () => {
		const li = findElement(
			`function App() @{
				@for (const item of items) {
					<li>   {item}</li>
				}
			}`,
			'li',
		);

		expect(li.children.map((child) => child.type)).toEqual(['JSXText', 'JSXExpressionContainer']);
		expect(child(li, 0, 'JSXText').value).toBe('   ');
	});

	it('treats backslashes in expression-container element text as literal text', () => {
		const bare = findElement(`function App() { <div>a\\nb</div> }`, 'div');
		const wrapped = findElement(`function App() { return <>{<div>a\\nb</div>}</>; }`, 'div');

		expect(bare.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(bare, 0, 'JSXText').value).toBe('a\\nb');
		expect(child(wrapped, 0, 'JSXText').value).toBe(child(bare, 0, 'JSXText').value);
	});

	// A `/` in element text must stay literal text — never the start of a regular
	// expression — including when the element is nested inside a `{ … }`
	// expression container.

	it('treats a slash in element text as literal text for bare and expression-container elements', () => {
		const bare = findElement(`function App() { return <a>x/y</a>; }`, 'a');
		const wrapped = findElement(`function App(p) { return <div>{p.c && <a>x/y</a>}</div>; }`, 'a');

		expect(bare.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(bare, 0, 'JSXText').value).toBe('x/y');
		expect(wrapped.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(wrapped, 0, 'JSXText').value).toBe('x/y');
	});

	it('treats a slash in element text inside a parenthesized expression container as literal text', () => {
		const a = findElement(`export function A(p) { return <div>{p.c && (<a>x/y</a>)}</div>; }`, 'a');

		expect(a.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(a, 0, 'JSXText').value).toBe('x/y');
	});

	it('parses a slash between adjacent expression children at the top level', () => {
		const span = findElement(`export function C(p) { return <span>{p.x}/{p.y}</span>; }`, 'span');

		expect(span.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(span, 1, 'JSXText').value).toBe('/');
	});

	it('parses a slash between adjacent expression children in a nested element', () => {
		const span = findElement(
			`export function B(p) { return <div><span>{p.x}/{p.y}</span></div>; }`,
			'span',
		);

		expect(span.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(span, 1, 'JSXText').value).toBe('/');
	});

	it('parses a slash between adjacent expression children inside an expression container', () => {
		const span = findElement(
			`export function B(p) { return <div>{p.c && <span>{p.x}/{p.y}</span>}</div>; }`,
			'span',
		);

		expect(span.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(span, 1, 'JSXText').value).toBe('/');
	});

	it('parses a slash between adjacent expression children in a parenthesized expression container', () => {
		const b = findElement(
			`export function E(p) { return <div>{p.a && (<b>{p.x}/{p.y}</b>)}</div>; }`,
			'b',
		);

		expect(b.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(b, 1, 'JSXText').value).toBe('/');
	});

	it('parses slashes in element text at deeper expression-container nesting', () => {
		const em = findElement(
			`export function F(p) {
				return <div>{p.a && (<section>{p.b ? (<em>{p.x}/{p.y} m/s</em>) : null}</section>)}</div>;
			}`,
			'em',
		);

		expect(em.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXExpressionContainer',
			'JSXText',
		]);
		expect(child(em, 1, 'JSXText').value).toBe('/');
		expect(child(em, 3, 'JSXText').value).toBe(' m/s');
	});

	it('still parses division inside an expression container after a nested element', () => {
		const container = findNode(
			`export function G(p) { return <div>{p.c ? (<a>x</a>) : p.a / p.b}</div>; }`,
			'ConditionalExpression',
		);

		expect(container.alternate.type).toBe('BinaryExpression');
		expect(as_type(container.alternate, 'BinaryExpression').operator).toBe('/');
	});

	/** @param {string} body */
	const inExpressionContainer = (body) => `function App() {
			return <>{<div>${body}</div>}</>;
		}`;

	it('parses an @{ } code block inside an element nested in an expression container', () => {
		const block = findNode(
			inExpressionContainer(`@{ const value = 1; <span>{value}</span> }`),
			'JSXCodeBlock',
		);

		expect(block?.type).toBe('JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('preserves significant whitespace before a code block in a fragment', () => {
		const fragment = findNode('let a = <>   @{<b>123</b>}   </>;', 'JSXFragment');

		expect(fragment.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXCodeBlock',
			'JSXText',
		]);
		expect(child(fragment, 0, 'JSXText').value).toBe('   ');
		expect(child(fragment, 2, 'JSXText').value).toBe('   ');
	});

	it('keeps layout whitespace before a code block in a fragment as text', () => {
		const fragment = findNode('let a = <>\n   @{<b>123</b>}\n</>;', 'JSXFragment');

		// As in TSX, the line breaks and indentation are text that renders nothing
		expect(fragment.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXCodeBlock',
			'JSXText',
		]);
		expect(child(fragment, 0, 'JSXText').value).toBe('\n   ');
		expect(child(fragment, 2, 'JSXText').value).toBe('\n');
		expect(isLayoutWhitespace(child(fragment, 0, 'JSXText'))).toBe(true);
		expect(isLayoutWhitespace(child(fragment, 2, 'JSXText'))).toBe(true);
	});

	it('parses an @if directive inside an element nested in an expression container', () => {
		const directive = findNode(
			inExpressionContainer(`@if (ok) { <span>x</span> }`),
			'JSXIfExpression',
		);

		expect(directive?.type).toBe('JSXIfExpression');
		expect(blockBody(directive.consequent).map((child) => child.type)).toEqual(['JSXElement']);
	});

	it('parses an @if/@else directive inside an element nested in an expression container', () => {
		const directive = findNode(
			inExpressionContainer(`@if (ok) { <span>a</span> } @else { <span>b</span> }`),
			'JSXIfExpression',
		);

		expect(directive?.type).toBe('JSXIfExpression');
		expect(directive.alternate?.type).toBe('BlockStatement');
	});

	it('spans a directive clause that follows the block, for every directive', () => {
		// A directive's range has to cover its trailing clause: consumers slice
		// source by it (editor position mappings, formatters, diagnostics), and a
		// range that stops at the first block truncates the statement.
		// `@else`/`@pending`/`@catch` come for free because the statement parse
		// consumes them; `@empty` is attached after the node is finished.
		const cases = [
			['JSXIfExpression', `@if (ok) { <b>a</b> } @else { <i>b</i> }`, '@else'],
			['JSXForExpression', `@for (const x of xs) { <b>{x}</b> } @empty { <i>none</i> }`, '@empty'],
			[
				'JSXTryExpression',
				`@try { <b>a</b> } @pending { <i>l</i> } @catch (e) { <u>e</u> }`,
				'@catch',
			],
		];
		for (const [type, template, clause] of /** @type {Array<[NodeTypeName, string, string]>} */ (
			cases
		)) {
			const source = `export default function App() @{\n\t<div>\n\t\t${template}\n\t</div>\n}\n`;
			const directive = findNode(source, type);
			expect(directive, type).toBeDefined();
			expect(source.slice(directive.start, directive.end), type).toContain(clause);
			expect(source.slice(directive.start, directive.end), type).toBe(template);
		}
	});

	it('parses an @for directive inside an element nested in an expression container', () => {
		const directive = findNode(
			inExpressionContainer(`@for (const item of items) { <li>{item}</li> }`),
			'JSXForExpression',
		);

		expect(directive?.type).toBe('JSXForExpression');
		expect(directive.statementType).toBe('ForOfStatement');
	});

	it('parses an @switch directive inside an element nested in an expression container', () => {
		const directive = findNode(
			inExpressionContainer(
				`@switch (k) { @case 1: { <span>a</span> } @default: { <span>b</span> } }`,
			),
			'JSXSwitchExpression',
		);

		expect(directive?.type).toBe('JSXSwitchExpression');
	});

	it('parses an @try/@catch directive inside an element nested in an expression container', () => {
		const directive = findNode(
			inExpressionContainer(`@try { <span>a</span> } @catch (e) { <span>b</span> }`),
			'JSXTryExpression',
		);

		expect(directive?.type).toBe('JSXTryExpression');
		expect(directive.handler?.type).toBe('CatchClause');
	});

	describe('a directive inside elements nested in an expression container (#1548)', () => {
		// The directive dropped the children contexts of the elements around it
		// from the tokenizer's stack and put one back (none outside a container),
		// so past the first element each closing tag popped one context too many:
		// from the container's `{` down, and the rest of the container read in the
		// host's opening tag.
		const directives = [
			'@for (const x of xs; key x) {<i />}',
			'@if (k) {<i />} @else {<u />}',
			'@switch (k) { @case 1: {<i />} @default: {<u />} }',
			'@try {<i />} @catch (e) {<u />}',
			'@for (const x of xs) {<i />} @empty {<u />}',
			'@try {<i />} @pending {<p />} @catch (e) {<u />}',
			't1 <s />{y}@if (k) {<i />}@for (const x of xs; key x) {<i />} t2 {y}',
			'@if (k) {<b><b>@for (const x of xs; key x) {<i />}</b></b>}',
			'@for (const y of [<b><b>@if (j) {<i />}</b></b>]; key y) {<i />}',
		];
		/**
		 * @param {number} depth
		 * @param {string} directive
		 */
		const nest = (depth, directive) => '<a>'.repeat(depth) + directive + '</a>'.repeat(depth);
		/** @param {unknown} node */
		const shape = (node) =>
			JSON.stringify(node, (key, value) =>
				key === 'start' || key === 'end' || key === 'loc' || key === 'range' ? undefined : value,
			);
		/**
		 * The value of the first attribute of `<Foo>`.
		 * @param {string} source
		 * @param {ParseOptions} [options]
		 */
		const attributeValue = (source, options) => {
			const ast = parseModule(source, 'App.tsrx', options);
			const element = find_first(
				ast,
				(node) =>
					node.type === 'JSXElement' &&
					/** @type {AST.TSRXJSXElement} */ (node).openingElement.name.type === 'JSXIdentifier' &&
					/** @type {ESTreeJSX.JSXIdentifier} */ (
						/** @type {AST.TSRXJSXElement} */ (node).openingElement.name
					).name === 'Foo',
			);
			assert_type(element, 'JSXElement');
			const [attribute] = element.openingElement.attributes;
			assert_type(attribute, 'JSXAttribute');
			assert_type(attribute.value, 'JSXExpressionContainer');
			return attribute.value.expression;
		};

		it("reads an element in an attribute conditional's `?` branch as in its `:` branch", () => {
			/** @type {Array<[string, () => ParseOptions | undefined]>} */
			const modes = [
				['strict', () => undefined],
				['collect', () => ({ collect: true, errors: [], comments: [] })],
				['loose', () => ({ loose: true, errors: [], comments: [] })],
			];
			for (const [mode, make_options] of modes) {
				for (const directive of directives) {
					for (const depth of [1, 2, 3, 4, 5]) {
						const element = nest(depth, directive);
						const label = `${mode} depth ${depth}: ${directive}`;
						const options = make_options();
						const first = attributeValue(
							`function App() @{\n  <Foo p={c ? ${element} : null} />\n}`,
							options,
						);
						const second = attributeValue(
							`function App() @{\n  <Foo p={c ? null : ${element}} />\n}`,
							options,
						);
						assert_type(first, 'ConditionalExpression');
						assert_type(second, 'ConditionalExpression');
						expect(options?.errors ?? [], label).toEqual([]);
						expect(first.alternate.type, label).toBe('Literal');
						expect(shape(first.consequent), label).toBe(shape(second.alternate));
					}
				}
			}
		});

		it('reads what follows the elements in the container as code', () => {
			const element = nest(3, '@if (k) {<i />}');
			const attributes = [
				`p={c ? ${element} : null}`,
				`p={c ? (${element}) : null}`,
				`p={(c ? ${element} : null)}`,
				`p={(c ? ${element} : null) as any}`,
				`p={c ? d ? ${element} : null : null}`,
				`p={() => c ? ${element} : null}`,
				`p={{ a: c ? ${element} : null, b: 1 / 2 }}`,
				`p={f(c ? ${element} : null, 1 / 2)}`,
				`p={\`\${c ? ${element} : null} / \${1 / 2}\`}`,
				`p={c && ${element}}`,
				`p={${element}}`,
				`p={@if (k) {${element}}}`,
				`p=${element}`,
			];
			for (const host of ['Foo', 'div']) {
				for (const attribute of attributes) {
					const source = `function App() @{\n  <${host} ${attribute} q={1}>{c ? ${element} : null}</${host}>\n}`;
					const parsed = findElement(source, host);
					const names = parsed.openingElement.attributes.map((attribute) =>
						attribute.type === 'JSXAttribute' ? attribute.name.name : attribute.type,
					);
					expect(names, source).toEqual(['p', 'q']);
					expect(
						parsed.children.map((child) => child.type),
						source,
					).toEqual(['JSXExpressionContainer']);
				}
			}
		});

		it('reads a spread attribute argument after the elements', () => {
			const element = nest(3, '@for (const x of xs; key x) {<i />}');
			const parsed = findElement(
				`function App() @{\n  <Foo {...(c ? { p: ${element} } : {})} q={1} />\n}`,
				'Foo',
			);
			expect(parsed.openingElement.attributes.map((attribute) => attribute.type)).toEqual([
				'JSXSpreadAttribute',
				'JSXAttribute',
			]);
		});

		it('reads what follows the elements in code outside a container', () => {
			// No `{ }` container here, so each closing tag after the directive
			// popped the context of the `(` or `${` around the elements.
			const element = nest(3, '@for (const x of xs; key x) {<i />}');
			const [parenthesized, template] = functionBody(
				parseModule(
					`function f() {\n  const v = (${element}, 1) / 2;\n  const w = \`\${${element}} / \${1 / 2}\`;\n}`,
					'App.tsrx',
				),
			);
			assert_type(parenthesized, 'VariableDeclaration');
			const division = parenthesized.declarations[0].init;
			assert_type(division, 'BinaryExpression');
			expect(division.operator).toBe('/');
			assert_type(division.left, 'SequenceExpression');
			expect(division.left.expressions.map((expression) => expression.type)).toEqual([
				'JSXElement',
				'Literal',
			]);
			assert_type(template, 'VariableDeclaration');
			const literal = template.declarations[0].init;
			assert_type(literal, 'TemplateLiteral');
			expect(literal.quasis.map((quasi) => quasi.value.raw)).toEqual(['', ' / ', '']);
			expect(literal.expressions.map((expression) => expression.type)).toEqual([
				'JSXElement',
				'BinaryExpression',
			]);
		});

		/** @param {string} source */
		const children_of_a = (source) =>
			findElement(source, 'a').children.map((child) =>
				child.type === 'JSXText' ? JSON.stringify(child.value) : child.type,
			);

		it('reads a `@{ }` child right after a directive as any other child', () => {
			// Reading the `@` after the directive's block pushed a statement
			// context, which the code block kept and put back after its `}`.
			const element = '<a>@if (k) {}@{ <i /> }{c && <i />}</a>';
			for (const source of [
				`function f() {\n  const v = (${element}) / 2;\n}`,
				`function f() {\n  const w = \`\${${element}} / \${1 / 2}\`;\n}`,
				`function App() @{\n  @if (f(${element}) / 2) {<i />}\n}`,
				`function App() @{\n  <Foo p={${element}} q={1} />\n}`,
				`function App() @{\n  <Foo p={c ? <b>${element}</b> : null} q={1} />\n}`,
			]) {
				expect(children_of_a(source), source).toEqual([
					'JSXIfExpression',
					'JSXCodeBlock',
					'JSXExpressionContainer',
				]);
			}
			for (const [text, value] of [
				[' 1st', ' 1st'],
				['#1', '#1'],
				['< b />', '< b />'],
			]) {
				const source = `function App() @{\n  <Foo p={<a>@if (k) {}@{}${text}</a>} q={1} />\n}`;
				expect(children_of_a(source), source).toEqual([
					'JSXIfExpression',
					'JSXCodeBlock',
					JSON.stringify(value),
				]);
			}
		});

		it('collects a clause of no directive after the elements, in every position', () => {
			// The `@` of the stray clause, read as code after the `@for` block,
			// pushed a statement context that its text kept, and the element
			// in the clause's `{ }` then popped the element's children context
			// with it.
			const element = nest(2, '@for (const x of xs; key x) {<i />}@else {<u />}');
			for (const mode of /** @type {const} */ (['collect', 'loose'])) {
				for (const source of [
					`function App() @{\n  <Foo p={c ? ${element} : null} q={1} />\n}`,
					`function App() @{\n  <Foo p={c ? null : ${element}} q={1}>x</Foo>\n}`,
					`function App() @{\n  <Foo p={${element}} q={1} />\n}`,
					`function App() @{\n  <Foo p=${element} q={1} />\n}`,
					`function App() @{\n  <div>{(${element}, 1) / 2} tail</div>\n}`,
					`function f() {\n  const v = (${element}, 1) / 2;\n}`,
					`function f() {\n  const w = \`\${${element}} / \${1 / 2}\`;\n}`,
				]) {
					/** @type {ParseOptions} */
					const options = { [mode]: true, errors: [], comments: [] };
					parseModule(source, 'App.tsrx', options);
					expect(
						options.errors?.map((error) => error.code),
						`${mode}: ${source}`,
					).toEqual(['TSRX1012']);
				}
			}
		});

		it('reads an element in the header of a directive in the first element of a container', () => {
			for (const source of [
				`function App() @{\n  <Foo p={<a><a>@if (<b />) {<i />}</a></a>} q={1} />\n}`,
				`function App() @{\n  <Foo p={<a>@if (<b />) {<i />}</a> satisfies X} q={1} />\n}`,
				`function App() @{\n  <Foo p=<a>@if (<b />) {<i />}</a> q={1} />\n}`,
			]) {
				const directive = findNode(source, 'JSXIfExpression');
				expect(directive.test.type, source).toBe('JSXElement');
				expect(
					findElement(source, 'Foo').openingElement.attributes.map((attribute) =>
						attribute.type === 'JSXAttribute' ? attribute.name.name : attribute.type,
					),
					source,
				).toEqual(['p', 'q']);
			}
		});
	});

	it('parses a directive attribute value on an element with children', () => {
		// The directive's block parse restores a context-stack snapshot taken
		// inside the attribute's `{ }` container; the stale entries it leaves
		// made the `>` that finishes the opening tag lex as a relational
		// operator (self-closing parents were unaffected because `/>` has its
		// own tokenizer repair).
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA prop={ @if (ok) { <div /> } }><ElementB /></ElementA>
			}`,
			'ElementA',
		);

		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(attribute.value?.type).toBe('JSXExpressionContainer');
		expect(attributeExpression(attribute).type).toBe('JSXIfExpression');
		expect(element.children.map((child) => child.type)).toEqual(['JSXElement']);
		expect(as_type(child(element, 0, 'JSXElement').openingElement.name, 'JSXIdentifier').name).toBe(
			'ElementB',
		);
	});

	it('parses a directive attribute value on a self-closing element', () => {
		// The self-closing form predates the container-baseline repair (the `/>`
		// tokenizer fix-up made it work); keep it covered so both tag endings
		// stay in sync, including a sibling after the tag, where stale contexts
		// would surface.
		const element = findElement(
			`export function FeatureCard() @{
				<><ElementA prop={ @if (ok) { <div /> } } /><ElementB /></>
			}`,
			'ElementA',
		);

		expect(element.openingElement.selfClosing).toBe(true);
		expect(element.closingElement).toBe(null);
		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(attributeExpression(attribute).type).toBe('JSXIfExpression');
		expect(element.children).toEqual([]);
	});

	it('parses a fragment-wrapped directive attribute value on an element with children', () => {
		// Unlike the bare-directive case, the container's first token here is the
		// fragment's `<`, whose tag contexts must not count toward the depth the
		// stack unwinds to when the container closes — otherwise the `>` after
		// `}` lexes as template text.
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA prop={<>@if (ok) { <div>1</div> } @else { <div>2</div> }</>}></ElementA>
			}`,
			'ElementA',
		);

		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(attribute.value?.type).toBe('JSXExpressionContainer');
		expect(attributeExpression(attribute).type).toBe('JSXFragment');
		const [directive] = node_children(attributeExpression(attribute));
		assert_type(directive, 'JSXIfExpression');
		expect(directive.alternate?.type).toBe('BlockStatement');
	});

	it('parses an element-wrapped directive attribute value', () => {
		// The host element's `templateMode` is still `'script'` while its opening
		// tag parses, which routed the attribute value's element to the vanilla
		// JSX parser — turning the directive into literal text. An inline template
		// value must parse the same as one assigned to a variable first.
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA prop={<h1>
					@if (ok) { <div>1</div> } @else { <div>2</div> }
				</h1>} />
			}`,
			'ElementA',
		);

		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(attribute.value?.type).toBe('JSXExpressionContainer');
		expect(attributeExpression(attribute).type).toBe('JSXElement');
		const directive = node_children(attributeExpression(attribute)).find(
			(child) => child.type === 'JSXIfExpression',
		);
		assert_type(directive, 'JSXIfExpression');
		expect(directive.alternate?.type).toBe('BlockStatement');
	});

	it('parses an element-wrapped directive attribute value with no whitespace around the directive', () => {
		// With no gap after `<h1>`, the vanilla-parsed text token began exactly at
		// the `@`, so the at-sign expression intercept re-parsed it as a directive
		// inside an otherwise untransformed subtree — crashing the printer.
		// Whether `@if` is a directive must not depend on leading whitespace.
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA prop={<h1>@if (ok) { <div>1</div> } @else { <div>2</div> }</h1>} />
			}`,
			'ElementA',
		);

		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(attributeExpression(attribute).type).toBe('JSXElement');
		const [directive] = node_children(attributeExpression(attribute));
		assert_type(directive, 'JSXIfExpression');
		expect(directive.alternate?.type).toBe('BlockStatement');
	});

	it('keeps text before and after a directive in an element-wrapped attribute value', () => {
		// The tokenizer's raw-text loop used to re-anchor at the directive's `@`
		// (and at `=`), silently dropping the text it had already accumulated —
		// container-nested elements lost everything before the directive.
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA prop={<h1>before @if (ok) { <div>1</div> } @else { <div>2</div> } after</h1>} />
			}`,
			'ElementA',
		);

		const [attribute] = element.openingElement.attributes;
		assert_type(attribute, 'JSXAttribute');
		expect(node_children(attributeExpression(attribute)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXIfExpression',
			'JSXText',
		]);
		const [before, , after] = node_children(attributeExpression(attribute));
		expect(as_type(before, 'JSXText').value).toBe('before ');
		expect(as_type(after, 'JSXText').value).toBe(' after');
	});

	it('keeps text before and after a directive in an element nested in an expression container', () => {
		const element = findElement(
			`export function FeatureCard() @{
				<div>{<h1>before @if (ok) { <div>1</div> } @else { <div>2</div> } after</h1>}</div>
			}`,
			'h1',
		);

		expect(element.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXIfExpression',
			'JSXText',
		]);
		const [before, , after] = element.children;
		expect(as_type(before, 'JSXText').value).toBe('before ');
		expect(as_type(after, 'JSXText').value).toBe(' after');
	});

	it('keeps a significant inline space between a sibling element and a directive in every position', () => {
		// Sibling whitespace is rendered by the browser (`<a></a> <li>` shows a
		// space), so it must not depend on which construct the template sits in.
		// The tokenizer used to drop it at the directive's `@` in container and
		// attribute positions, inside `@switch` bodies (JS switch label bail),
		// and inside value-position directives (template-script depth bail).
		const host = `<h1><a /> @if (ok) { <li>x</li> }</h1>`;
		const positions = [
			['template child', `function App({ ok }) @{ <div>${host}</div> }`],
			['directive render body', `function App({ ok }) @{ @if (ok) { ${host} } }`],
			[
				'directive value',
				`function App({ ok }) @{ const v = @if (ok) { ${host} }; <div>{v}</div> }`,
			],
			['@switch case body', `function App({ ok, c }) @{ @switch (c) { @case 1: { ${host} } } }`],
			['attribute value', `function App({ ok }) @{ <ElementA prop={${host}} /> }`],
			['expression container child', `function App({ ok }) @{ <div>{${host}}</div> }`],
		];

		for (const [position, source] of positions) {
			const element = findElement(source, 'h1');
			expect(
				element.children.map((child) => child.type),
				position,
			).toEqual(['JSXElement', 'JSXText', 'JSXIfExpression']);
			expect(child(element, 1, 'JSXText').value, position).toBe(' ');
		}
	});

	it('keeps layout indentation around a directive as text', () => {
		// Whitespace containing a newline is layout, not content: the parser keeps
		// it as text, as TSX parsers do, and the JSX significant-whitespace rule
		// renders nothing for it in every position.
		const element = findElement(
			`function App({ ok, c }) @{
				const v = @switch (c) { @case 1: { <h1><a />
					@if (ok) { <li>x</li> }
				</h1> } };
				<div>{v}</div>
			}`,
			'h1',
		);

		expect(element.children.map((child) => child.type)).toEqual([
			'JSXElement',
			'JSXText',
			'JSXIfExpression',
			'JSXText',
		]);
		expect(child(element, 1, 'JSXText').value).toBe('\n\t\t\t\t\t');
		expect(child(element, 3, 'JSXText').value).toBe('\n\t\t\t\t');
		expect(isLayoutWhitespace(child(element, 1, 'JSXText'))).toBe(true);
		expect(isLayoutWhitespace(child(element, 3, 'JSXText'))).toBe(true);
	});

	it('keeps text around `=` inside a container-nested element', () => {
		// `=` is a raw-text bail boundary like `@`; the accumulated run before it
		// used to be discarded in expression-container positions.
		for (const [position, source] of [
			['expression container child', `function App() @{ <div>{<h1>a = b</h1>}</div> }`],
			['attribute value', `function App() @{ <ElementA prop={<h1>a = b</h1>} /> }`],
		]) {
			const element = findElement(source, 'h1');
			expect(
				element.children.map((child) => child.type),
				position,
			).toEqual(['JSXText']);
			expect(child(element, 0, 'JSXText').value, position).toBe('a = b');
		}
	});

	it('parses an attribute that follows a directive attribute value', () => {
		const element = findElement(
			`export function FeatureCard() @{
				<ElementA a={ @if (ok) { <div /> } } b="x">text</ElementA>
			}`,
			'ElementA',
		);

		const [a, b] = element.openingElement.attributes;
		expect(attributeExpression(a).type).toBe('JSXIfExpression');
		expect(as_type(b, 'JSXAttribute').name.name).toBe('b');
		expect(as_type(as_type(b, 'JSXAttribute').value, 'Literal').value).toBe('x');
	});

	it('preserves element-text whitespace inside a directive in an expression container', () => {
		const span = findElement(inExpressionContainer(`@if (ok) { <span>   keep</span> }`), 'span');

		expect(span.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(span, 0, 'JSXText').value).toBe('   keep');
	});

	it('parses a multiline parenthesized self-closing element in an expression', () => {
		const ast = parseModule(
			`const value = (
				<Item />
			);
			const after = true;`,
			'App.tsrx',
		);

		const [valueDeclaration, afterDeclaration] = ast.body;
		const value = declaratorInit(valueDeclaration);
		assert_type(value, 'JSXElement');
		expect(openingName(value).name).toBe('Item');
		expect(as_type(declaratorInit(afterDeclaration), 'Literal').value).toBe(true);
	});

	it('parses a return ternary from a self-closing element to a fragment', () => {
		const returned = getReturnedExpression(
			`function App(condition) {
				return condition ? (
					<Item />
				) : (
					<>
						<Item />
					</>
				);
			}`,
		);

		assert_type(returned, 'ConditionalExpression');
		expect(returned.consequent.type).toBe('JSXElement');
		expect(returned.alternate.type).toBe('JSXFragment');
		expect(contentChildren(returned.alternate).map((child) => child.type)).toEqual(['JSXElement']);
	});

	it('parses a return ternary from a self-closing element to an array', () => {
		const returned = getReturnedExpression(
			`function App(condition) {
				return condition ? (
					<Item />
				) : (
					[<Item />]
				);
			}`,
		);

		assert_type(returned, 'ConditionalExpression');
		expect(returned.consequent.type).toBe('JSXElement');
		expect(returned.alternate.type).toBe('ArrayExpression');
		expect(arrayElements(returned.alternate).map((element) => element.type)).toEqual([
			'JSXElement',
		]);
	});

	it('parses same-line JSX elements in an array expression', () => {
		const ast = parseModule(
			'const fruits = [<Item key="apple">Apple</Item>, <Item key="banana">Banana</Item>];',
			'App.tsx',
		);

		const fruits = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(fruits, 'ArrayExpression');
		expect(arrayElements(fruits).map((element) => element.type)).toEqual([
			'JSXElement',
			'JSXElement',
		]);
		expect(arrayElements(fruits).map((element) => child(element, 0, 'JSXText').value)).toEqual([
			'Apple',
			'Banana',
		]);
	});

	it('parses a same-line JSX array inside an expression child', () => {
		const returned = getReturned(
			`function App() {
				return <Item title="Root">{[<Item key="c1">A</Item>, <Item key="c2">B</Item>] as any}</Item>;
			}`,
		);

		const array = as_type(
			child(returned, 0, 'JSXExpressionContainer').expression,
			'TSAsExpression',
		).expression;
		assert_type(array, 'ArrayExpression');
		expect(arrayElements(array).map((element) => element.type)).toEqual([
			'JSXElement',
			'JSXElement',
		]);
		expect(arrayElements(array).map((element) => child(element, 0, 'JSXText').value)).toEqual([
			'A',
			'B',
		]);
	});

	it('preserves template text after a self-closing child', () => {
		const returned = getReturned(
			`function App() {
				return <div>
					<Item />
					tail
				</div>;
			}`,
		);

		expect(contentChildren(returned).map((child) => child.type)).toEqual(['JSXElement', 'JSXText']);
		expect(contentChild(returned, 1, 'JSXText').value).toContain('tail');
	});

	it('parses a ternary with JSX element branches inside an expression container', () => {
		const returned = getReturned(
			`function App() {
				return <>{cond ? <div>yes</div> : <span>no</span>}</>;
			}`,
		);

		const expression = child(returned, 0, 'JSXExpressionContainer').expression;
		assert_type(expression, 'ConditionalExpression');
		expect(expression.consequent.type).toBe('JSXElement');
		expect(expression.alternate.type).toBe('JSXElement');
	});

	it('parses a ternary with JSX fragment branches inside an expression container', () => {
		const returned = getReturned(
			`function App() {
				return <>{cond ? <>yes</> : <>no</>}</>;
			}`,
		);

		const expression = child(returned, 0, 'JSXExpressionContainer').expression;
		assert_type(expression, 'ConditionalExpression');
		expect(expression.consequent.type).toBe('JSXFragment');
		expect(expression.alternate.type).toBe('JSXFragment');
	});

	it('parses a nested ternary with JSX element branches inside an expression container', () => {
		const returned = getReturned(
			`function App() {
				return <>{a ? <div>1</div> : b ? <div>2</div> : <div>3</div>}</>;
			}`,
		);

		const outer = child(returned, 0, 'JSXExpressionContainer').expression;
		assert_type(outer, 'ConditionalExpression');
		expect(outer.consequent.type).toBe('JSXElement');
		expect(outer.alternate.type).toBe('ConditionalExpression');
		expect(as_type(outer.alternate, 'ConditionalExpression').consequent.type).toBe('JSXElement');
		expect(as_type(outer.alternate, 'ConditionalExpression').alternate.type).toBe('JSXElement');
	});

	it('parses a parenthesized multiline element with nested children in a ternary branch', () => {
		const returned = getReturned(
			`function App({ cond }) {
				return <div>
					{cond
						? (<Outer>
								<Inner>hi</Inner>
							</Outer>)
						: null}
				</div>;
			}`,
		);

		const expression = as_type(
			found(node_children(returned).find((child) => child.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		).expression;
		assert_type(expression, 'ConditionalExpression');
		expect(expression.consequent.type).toBe('JSXElement');
		expect(openingName(as_type(expression.consequent, 'JSXElement')).name).toBe('Outer');
		const inner = node_children(expression.consequent).find((child) => child.type === 'JSXElement');
		expect(openingName(as_type(inner, 'JSXElement')).name).toBe('Inner');
		expect(child(found(inner), 0, 'JSXText').value).toBe('hi');
		expect(expression.alternate.type).toBe('Literal');
		expect(as_type(expression.alternate, 'Literal').value).toBeNull();
	});

	it('preserves element-text whitespace in ternary branches inside an expression container', () => {
		const span = findElement(
			`function App() {
				return <>{cond ? <div>a</div> : <span>   keep</span>}</>;
			}`,
			'span',
		);

		expect(span.children.map((child) => child.type)).toEqual(['JSXText']);
		expect(child(span, 0, 'JSXText').value).toBe('   keep');
	});

	it('keeps line comments out of plain JSX fragment output', () => {
		const ast = parseModule(
			`export const FeatureCard = () => <>
				// This is a JS comment, not text.
				<div />
			</>;`,
			'App.tsrx',
		);

		const value = as_type(declaratorInit(exportedDeclaration(ast)), 'ArrowFunctionExpression').body;
		// The comment is in an empty `{}` of its own, not in the text
		expect(contentChildren(value).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXElement',
		]);
		const comment = as_type(
			contentChild(value, 0, 'JSXExpressionContainer').expression,
			'JSXEmptyExpression',
		);
		expect(comment.innerComments?.map((c) => c.value)).toEqual([
			' This is a JS comment, not text.',
		]);
		expect(
			as_type(contentChild(value, 1, 'JSXElement').openingElement.name, 'JSXIdentifier').name,
		).toBe('div');
	});

	it('treats JS-looking fragment content as JSXText', () => {
		const ast = parseModule(
			`export const FeatureCard = () => <>
				const x = 1
			</>;`,
			'App.tsrx',
		);

		const value = as_type(declaratorInit(exportedDeclaration(ast)), 'ArrowFunctionExpression').body;
		expect(node_children(value).map((child) => child.type)).toEqual(['JSXText']);
		expect(child(value, 0, 'JSXText').value).toContain('const x = 1');
	});

	// Collect every JSXText value in the tree, and parse with `collect` so the
	// recorded comments can be asserted alongside the text they were removed from.
	/** @param {string} source */
	function parseTemplateTextsAndComments(source) {
		/** @type {import('estree').Comment[]} */
		/** @type {AST.CommentWithLocation[]} */
		const comments = [];
		const ast = parseModule(source, 'App.tsrx', { collect: true, comments });
		/** @type {string[]} */
		const texts = [];
		for (const node of allNodes(ast)) {
			if (node.type === 'JSXText') texts.push(node.value);
		}
		comments.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
		return { texts, comments };
	}

	it('strips block and line comments from template text and records them as comments', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function TodoList() @{
  <>
    /* world 0 */
    // hello
    /* world 1 */
    <ul>
    // hello
    /* world 2 */

    </ul>

    <ul>
    // hello
    /* world 3 */
    // hello
    </ul>
    /* world 4 */
  </>
  }`);

		for (const text of texts) {
			expect(text).not.toMatch(/world|hello|\/\*|\/\//);
		}
		expect(comments.filter((comment) => comment.type === 'Block').map((c) => c.value)).toEqual([
			' world 0 ',
			' world 1 ',
			' world 2 ',
			' world 3 ',
			' world 4 ',
		]);
		expect(comments.filter((comment) => comment.type === 'Line').map((c) => c.value)).toEqual([
			' hello',
			' hello',
			' hello',
			' hello',
		]);
	});

	it('splits template text at a block comment between words', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>hello /* note */ world</div>
}`);

		expect(texts).toEqual(['hello ', ' world']);
		expect(comments.map((comment) => comment.value)).toEqual([' note ']);
	});

	it('strips a block comment that is the only element content', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>/* note */</div>
}`);

		expect(texts).toEqual([]);
		expect(comments.map((comment) => comment.value)).toEqual([' note ']);
	});

	it('records a block comment before a closing fragment exactly once', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
<>
<ul></ul>
/* z */
</>
}`);

		for (const text of texts) {
			expect(text).not.toContain('z');
		}
		expect(comments.map((comment) => comment.type + ':' + comment.value)).toEqual(['Block: z ']);
	});

	it('keeps // inside template text when it is not at line start', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>visit https://x.com please</div>
}`);

		expect(texts).toEqual(['visit https://x.com please']);
		expect(comments).toEqual([]);
	});

	// A `//` that touches text is text; after whitespace, it's a comment that
	// runs to the end of the line.
	it('keeps // that touches text as literal text', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>see https://x.dev and a//b</div>
}`);

		expect(texts).toEqual(['see https://x.dev and a//b']);
		expect(comments).toEqual([]);
	});

	it('reads // after whitespace in text as a comment', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>hi // note
	</div>
}`);

		// The line break after it is text that renders nothing, as after
		// `{/* … */}` in TSX
		expect(texts).toEqual(['hi ', '\n\t']);
		expect(comments.map((comment) => comment.type + ':' + comment.value)).toEqual(['Line: note']);
	});

	it('parses a trailing line comment after a `@{ }` code block on the same line', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function StatusBadge0() @{
	<>
		@{@{@{<>hello @{222}</>}}}  // <-- depth 4
	</>
}`);

		// The spaces before the comment render, as before `{/* … */}` in TSX, and
		// the layout line breaks around the code block are text too.
		expect(texts).toEqual(['\n\t\t', 'hello ', '  ', '\n\t']);
		expect(comments.map((comment) => comment.type + ':' + comment.value)).toEqual([
			'Line: <-- depth 4',
		]);
	});

	it('parses a trailing line comment after an element on the same line', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div><b>z</b> // note
	tail</div>
}`);

		// The text starts at the closing tag, as after a self-closing tag, and
		// the comment splits it
		expect(texts).toEqual(['z', ' ', '\n\ttail']);
		expect(comments.map((comment) => comment.type + ':' + comment.value)).toEqual(['Line: note']);
	});

	it('parses a trailing line comment after an expression container on the same line', () => {
		const { texts, comments } = parseTemplateTextsAndComments(`function App() @{
	<div>{x} // note
	tail</div>
}`);

		expect(texts).toEqual([' ', '\n\ttail']);
		expect(comments.map((comment) => comment.type + ':' + comment.value)).toEqual(['Line: note']);
	});

	it('keeps ordinary tag names as JSX identifiers', () => {
		const ast = parseModule('const wrapper = <tsrx><div /></tsrx>;', 'App.tsrx');

		const value = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(value, 'JSXElement');
		expect(openingName(value).name).toBe('tsrx');
		expect(value.children[0].type).toBe('JSXElement');
	});

	it('parses style blocks as JSXStyleElement nodes', () => {
		const returned = getReturned(`function App() { return <style>
			.root {
				color: red;
			}
		</style>; }`);

		assert_type(returned, 'JSXStyleElement');
		expect(openingName(returned).name).toBe('style');
		expect(returned.children.map((child) => child.type)).toEqual(['StyleSheet']);
		expect(returned.css).toContain('color: red');
		expect(returned.metadata.styleScopeHash).toBe(returned.children[0].hash);
	});

	it('parses empty style blocks inside fragments', () => {
		const returned = getReturned('function App() { return <><style></style></>; }');

		assert_type(returned, 'JSXFragment');
		expect(returned.children.map((child) => child.type)).toEqual(['JSXStyleElement']);
		expect(child(returned, 0, 'JSXStyleElement').css).toBe('');
		expect(node_children(returned.children[0]).map((child) => child.type)).toEqual(['StyleSheet']);
	});

	it('recovers an unclosed style in loose mode and keeps later siblings', function () {
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(
			`export function App() @{
				<>
					<style>
					<div />
				</>
			}`,
			'App.tsrx',
			{ loose: true, collect: true, errors },
		);

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		expect(
			contentChildren(fragment).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement', 'JSXElement']);
		const style = contentChild(fragment, 0, 'JSXStyleElement');
		expect(style.css?.trim()).toBe('');
		expect(style.unclosed).toBe(true);
		expect(style.closingElement).toBeNull();
		expect(openingName(contentChild(fragment, 1, 'JSXElement')).name).toBe('div');
	});

	it('captures partial CSS after an unclosed style up to the next sibling', function () {
		const source = `export function App() @{
	<>
		<style>
			.foo { color: red; }
			.bar {
		<div />
	</>
}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		expect(
			contentChildren(fragment).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement', 'JSXElement']);

		const style = contentChild(fragment, 0, 'JSXStyleElement');
		expect(style.unclosed).toBe(true);
		expect(style.css).toBe('\n\t\t\t.foo { color: red; }\n\t\t\t.bar {\n\t\t');
		expect(style.end).toBe(source.indexOf('<div />'));
		expect(style.loc?.end.line).toBe(6);
		expect(style.loc?.end.column).toBe(2);
		const sheet = /** @type {{ type: string; children: Array<{ type: string }> }} */ (
			style.children[0]
		);
		expect(sheet.type).toBe('StyleSheet');
		expect(sheet.children.map((rule) => rule.type)).toEqual(['Rule']);

		const div = contentChild(fragment, 1, 'JSXElement');
		expect(openingName(div).name).toBe('div');
		expect(div.loc?.start.line).toBe(6);
		expect(div.loc?.start.column).toBe(2);
	});

	it('stops the unclosed style body at a dynamic tag start', function () {
		const source = `const Tag = 'b';
export function App() @{
	<>
		<style>
			.foo { color: red; }
		<{Tag} />
	</>
}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		expect(
			contentChildren(fragment).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement', 'JSXElement']);
		expect(contentChild(fragment, 0, 'JSXStyleElement').css).toBe(
			'\n\t\t\t.foo { color: red; }\n\t\t',
		);
		expect(contentChild(fragment, 1, 'JSXElement').isDynamic).toBe(true);
	});

	it('keeps a `<` inside CSS text in the unclosed style body', function () {
		const source = `export function App() @{
	<>
		<style>
			.foo::before { content: "<"; }
			/* < is not a tag */
		<div />
	</>
}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		expect(
			contentChildren(fragment).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement', 'JSXElement']);
		const style = contentChild(fragment, 0, 'JSXStyleElement');
		expect(style.css).toContain('content: "<";');
		expect(style.css).toContain('/* < is not a tag */');
		expect(style.end).toBe(source.indexOf('<div />'));
		expect(openingName(contentChild(fragment, 1, 'JSXElement')).name).toBe('div');
	});

	it('captures the rest of the file after an unclosed module-scope style', function () {
		const source = `const theme = <style>
	.card { color: red; }
export function App() @{ <div /> }`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);
		expect(ast.body.map((statement) => statement.type)).toEqual(['VariableDeclaration']);

		const style = find_first(ast, function (node) {
			return node.type === 'JSXStyleElement';
		});
		assert_type(style, 'JSXStyleElement');
		expect(style.unclosed).toBe(true);
		expect(style.css).toBe(source.slice(source.indexOf('>') + 1));
		expect(style.end).toBe(source.length);
	});

	it('recovers an unclosed script in loose mode and keeps later siblings', function () {
		const source = `export function App() @{
	<>
		<script>
			console.log(1);
		<div />
	</>
}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		expect(
			contentChildren(fragment).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXElement', 'JSXElement']);

		const script = contentChild(fragment, 0, 'JSXElement');
		expect(openingName(script).name).toBe('script');
		expect(script.unclosed).toBe(true);
		expect(script.content).toBe('\n\t\t\tconsole.log(1);\n\t\t');
		expect(script.end).toBe(source.indexOf('<div />'));
		expect(openingName(contentChild(fragment, 1, 'JSXElement')).name).toBe('div');
	});

	it('keeps an unclosed style inside an element so later siblings stay JSX children', function () {
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(
			`export function App() @{
				<section>
					<style>
					<span />
				</section>
			}`,
			'App.tsrx',
			{ loose: true, collect: true, errors },
		);

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const section = find_first(ast, function (node) {
			return (
				node.type === 'JSXElement' &&
				node.openingElement?.name?.type === 'JSXIdentifier' &&
				node.openingElement.name.name === 'section'
			);
		});
		assert_type(section, 'JSXElement');
		expect(
			contentChildren(section).map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement', 'JSXElement']);
		expect(contentChild(section, 0, 'JSXStyleElement').unclosed).toBe(true);
		expect(openingName(contentChild(section, 1, 'JSXElement')).name).toBe('span');
		expect(section.unclosed).toBeFalsy();
	});

	it('keeps same-line siblings after an unclosed style on the opening-tag line', function () {
		const source = `export function App() @{ <><style><span /></>
}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const fragment = find_first(ast, function (node) {
			return node.type === 'JSXFragment';
		});
		assert_type(fragment, 'JSXFragment');
		const style = child(fragment, 0, 'JSXStyleElement');
		const span = child(fragment, 1, 'JSXElement');
		expect(style.unclosed).toBe(true);
		expect(openingName(span).name).toBe('span');
		expect(span.loc?.start.line).toBe(style.loc?.end.line);
		expect(span.loc?.start.column).toBeGreaterThanOrEqual(0);
		expect(span.loc?.start.column).toBe(style.loc?.end.column);
	});

	it('recovers when an unclosed style is immediately followed by a parent close', function () {
		// `<style>` then `</div>` with no body: expect('>') has already
		// tokenized the parent `</` and pushed its tag contexts. Recovery
		// must not pop those frames (that used to read `/` as a regexp).
		const source = 'export function App() @{ <div><style></div> }';
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });

		assert_type(ast, 'Program');
		// A loose parse reports the unclosed tag too, as collecting does (#978).
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG.code]);

		const div = find_first(ast, function (node) {
			return (
				node.type === 'JSXElement' &&
				node.openingElement?.name?.type === 'JSXIdentifier' &&
				node.openingElement.name.name === 'div'
			);
		});
		assert_type(div, 'JSXElement');
		expect(
			div.children.map(function (child) {
				return child.type;
			}),
		).toEqual(['JSXStyleElement']);
		expect(child(div, 0, 'JSXStyleElement').unclosed).toBe(true);
		expect(div.unclosed).toBeFalsy();
		expect(div.closingElement).toBeTruthy();
	});

	// A loose parse, the editor's, recovers unclosed and mismatched markup and
	// reports it where a collecting parse does (#978).
	it.each([
		['export function C() @{\n\t<div>\n}\n', 'TSRX1001'],
		['export function C() @{\n\t<div><span></div>\n}\n', 'TSRX1002'],
		['export function C() {\n\treturn <div>;\n}\n', 'TSRX1001'],
		[
			'export function C() @{\n\t<main>\n\t\t<section>\n\t\t\t<p>x\n\t\t</section>\n\t</main>\n}\n',
			'TSRX1002',
		],
		['export const a = <><div>;\n', 'TSRX1001'],
	])('reports the broken markup of %j in a loose parse, as when collecting', (source, code) => {
		/** @type {CompileError[]} */
		const loose = [];
		/** @type {CompileError[]} */
		const collected = [];
		parseModule(source, 'App.tsrx', { loose: true, collect: true, errors: loose });
		parseModule(source, 'App.tsrx', { collect: true, errors: collected });

		/** @param {CompileError[]} errors */
		const reported = (errors) => errors.map((error) => [error.code, error.pos, error.end]);
		expect(new Set(loose.map((error) => error.code))).toEqual(new Set([code]));
		expect(reported(loose)).toEqual(reported(collected));
	});

	// A collecting or loose parse records each tag left open at the end of its
	// template at the tag's name (a fragment's `<>`), so the editor shows each
	// error on its own tag, and keeps `raisedAt` one past the token that ends the
	// template. A strict parse still throws the first one at that token (#1288).
	it.each([
		['export function C() @{\n\t<main><section>\n}\n', ['section', 'main'], '\n}'],
		['export function C() @{\n\t<ul><li>a\n}\n', ['li', 'ul'], '\n}'],
		['export function C() @{\n\t<a><b><c><d>\n}\n', ['d', 'c', 'b', 'a'], '\n}'],
		['export function C() @{\n\t<><div>\n}\n', ['div', '<>'], '\n}'],
		['export function C() @{\n\t<>\n}\n', ['<>'], '\n}'],
		['export function C() {\n\treturn <div>;\n}\n', ['div'], '\n}'],
		['export const a = <><div>;\n', ['div', '<>'], null],
		['export function C({ Tag }) @{\n\t<{Tag}>\n}\n', ['{Tag}'], '\n}'],
		['export function C() @{\n\t<a.b class="x">\n}\n', ['a.b'], '\n}'],
		['export function C() @{\n\t@if (x) {\n\t\t<div>\n\t}\n}\n', ['div'], '\n\t}'],
	])('records each unclosed tag of %j at its name', (source, tags, before_end) => {
		const end =
			before_end === null ? source.length : source.indexOf(before_end) + before_end.length - 1;
		for (const options of [{ collect: true }, { loose: true, collect: true }]) {
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'App.tsrx', { ...options, errors });
			expect(errors.map((error) => [error.code, source.slice(error.pos, error.end)])).toEqual(
				tags.map((tag) => [TSRX_ERRORS.UNCLOSED_TAG.code, tag]),
			);
			expect(errors.map((error) => error.raisedAt)).toEqual(tags.map(() => end + 1));
		}
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			error_with(TSRX_ERRORS.UNCLOSED_TAG, line_column(source, end)),
		);
	});

	// `<style>` and `<script>` read their body as raw text, so they report an
	// unclosed tag from their own path: on the opening tag in a loose parse,
	// and where the body starts when thrown. Only a loose parse goes on past
	// it; a collecting one records it, then throws its next error (#1288).
	it.each([
		['export const y = <style>.a {}\n', '<style>', '.a'],
		['export const y = <script>const a = 1;\n', '<script>', 'const a'],
	])('records the unclosed raw text tag of %j on its opening tag', (source, tag, body) => {
		const start = source.indexOf(body);
		/** @type {CompileError[]} */
		const errors = [];
		parseModule(source, 'App.tsrx', { loose: true, collect: true, errors });
		expect(errors.map((error) => [error.code, source.slice(error.pos, error.end)])).toEqual([
			[TSRX_ERRORS.UNCLOSED_TAG.code, tag],
		]);
		expect(errors[0].raisedAt).toBe(start + 1);
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			error_with(TSRX_ERRORS.UNCLOSED_TAG, line_column(source, start)),
		);
	});

	it('parses module-scope style expressions followed by JavaScript statements', () => {
		const source = `const styles = <style>
			.card {
				color: red;
			}
		</style>;

		describe('card', () => {});
		export function App() {
			return <div class={styles.card} />;
		}`;
		const ast = parseModule(source, 'App.tsrx');
		const style = declaratorInit(firstStatement(ast, 'VariableDeclaration'));

		expect(ast.body.map((node) => node.type)).toEqual([
			'VariableDeclaration',
			'ExpressionStatement',
			'ExportNamedDeclaration',
		]);
		assert_type(style, 'JSXStyleElement');
		expect(style.end).toBe(source.indexOf('</style>') + '</style>'.length);
		expect(style.css).toContain('.card');
	});

	it('ends an assigned style block declarator after the closing tag', () => {
		for (const terminator of ['', ';']) {
			const source = `const theme = <style>\n  .card {\n    color: red;\n  }\n</style>${terminator}\nexport { theme }\n`;
			const ast = parseModule(source, 'App.tsrx');
			const declaration = firstStatement(ast, 'VariableDeclaration');
			const [declarator] = declaration.declarations;
			const style = as_type(declarator.init, 'JSXStyleElement');
			const style_end = source.indexOf('</style>') + '</style>'.length;

			expect(style.end).toBe(style_end);
			expect(declarator.end).toBe(style_end);
			expect(found(declarator.loc).end).toEqual(found(style.loc).end);
			expect(declaration.end).toBe(style_end + terminator.length);
			expect(found(declaration.loc).end).toEqual({ line: 5, column: 8 + terminator.length });
		}

		const object = findNode(
			'const themes = {\n  card: <style>\n    .card { color: red; }\n  </style>,\n};',
			'Property',
		);
		expect(object.end).toBe(as_type(object.value, 'JSXStyleElement').end);
	});

	it('parses top-level markup holding a style or script block before a final newline', () => {
		for (const [tag, type] of [
			['style', 'JSXStyleElement'],
			['script', 'JSXElement'],
		]) {
			for (const body of ['p { color: red; }', '']) {
				for (const sibling of ['', '\n  <span>x</span>']) {
					const ast = parseModule(
						`<div>\n  <${tag}>${body}</${tag}>${sibling}\n</div>\n`,
						'App.tsrx',
					);
					const element = firstStatement(ast, 'JSXElement');
					expect(ast.body).toHaveLength(1);
					expect(
						element.children.filter((node) => node.type !== 'JSXText').map((node) => node.type),
					).toEqual(sibling ? [type, 'JSXElement'] : [type]);
				}
			}
		}
	});

	it('does not add component style scope metadata to head styles', () => {
		const returned = getReturned(`function App() { return <head>
			<style>
				body {
					margin: 0;
				}
			</style>
		</head>; }`);

		const style = node_children(returned).find((child) => child.type === 'JSXStyleElement');
		assert_found(style);
		expect(style.children.map((child) => child.type)).toEqual(['StyleSheet']);
		expect(style.metadata.styleScopeHash).toBeUndefined();
	});

	describe('style syntax spec table', () => {
		// Replays `tests/utils/fixtures/style-syntax.js`, the dependency-free table
		// that doubles as the porting spec for the Rust parser (`oxc-tsrx`). Each
		// case is plain data: a `locate(ast)` walk plus a structural `expected`
		// shape (see the fixture header for the shape vocabulary) or an `error`.

		/** @typedef {import('./fixtures/style-syntax.js').Shape} Shape */

		/**
		 * @param {unknown} node
		 * @param {Shape} shape
		 */
		function assert_shape(node, shape) {
			assert_found(node);
			const actual = /** @type {AST.Node} */ (node);
			expect(actual.type).toBe(shape.type);
			switch (shape.type) {
				case 'JSXStyleElement':
					assert_style_shape(as_type(actual, 'JSXStyleElement'), shape);
					break;
				case 'JSXElement': {
					const element = as_type(actual, 'JSXElement');
					expect(openingName(element).name).toBe(shape.name);
					if (shape.children) {
						assert_shapes(
							element.children.filter(
								(child) => child.type !== 'JSXText' || child.value.trim() !== '',
							),
							shape.children,
						);
					}
					break;
				}
				case 'JSXFragment':
					assert_shapes(contentChildren(as_type(actual, 'JSXFragment')), shape.children);
					break;
				case 'JSXCodeBlock': {
					const block = codeBlock(actual);
					assert_shapes(block.body, shape.body);
					if (shape.render === null) expect(block.render).toBeNull();
					else assert_shape(block.render, shape.render);
					break;
				}
				case 'JSXIfExpression': {
					const directive = as_type(actual, 'JSXIfExpression');
					assert_clause(directive.consequent, shape.consequent);
					assert_clause(directive.alternate, shape.alternate);
					break;
				}
				case 'JSXForExpression': {
					const directive = as_type(actual, 'JSXForExpression');
					assert_clause(directive.body, shape.body);
					assert_clause(directive.empty, shape.empty);
					break;
				}
				case 'JSXSwitchExpression': {
					const directive = as_type(actual, 'JSXSwitchExpression');
					expect(directive.cases.length).toBe(shape.cases.length);
					directive.cases.forEach((switch_case, index) => {
						const expected_case = shape.cases[index];
						expect(switch_case.test?.type ?? null).toBe(expected_case.test);
						assert_shapes(caseBody(switch_case), expected_case.consequent);
					});
					break;
				}
				case 'JSXTryExpression': {
					const directive = as_type(actual, 'JSXTryExpression');
					assert_clause(directive.block, shape.block);
					assert_clause(directive.pending, shape.pending);
					assert_clause(directive.handler?.body, shape.handler);
					break;
				}
				default:
					// Any other statement (setup code) is matched on `type` alone.
					break;
			}
		}

		/**
		 * @param {AST.JSXStyleElement} style
		 * @param {Extract<Shape, { type: 'JSXStyleElement' }>} shape
		 */
		function assert_style_shape(style, shape) {
			expect(openingName(style).name).toBe('style');
			expect(style.openingElement.selfClosing).toBe(shape.selfClosing);
			expect(
				style.openingElement.attributes.map((attribute) =>
					attribute.type === 'JSXAttribute' && attribute.name.type === 'JSXIdentifier'
						? attribute.name.name
						: attribute.type,
				),
			).toEqual(shape.attributes);
			if ('apply' in shape) {
				const apply = style.openingElement.attributes.find(
					(attribute) =>
						attribute.type === 'JSXAttribute' &&
						attribute.name.type === 'JSXIdentifier' &&
						attribute.name.name === 'apply',
				);
				expect(attributeExpression(apply).type).toBe(shape.apply);
			}
			expect(style.children.map((child) => child.type)).toEqual(shape.children);
			expect(style.css).toBe(shape.css);
			expect(style.metadata.styleScopeHash !== undefined).toBe(shape.hasScopeHash);
			if (shape.hasScopeHash) {
				expect(style.metadata.styleScopeHash).toBe(style.children[0]?.hash);
			}
			expect(style.closingElement !== null && style.closingElement !== undefined).toBe(
				shape.closingElement,
			);
		}

		/**
		 * A directive clause: `null` when the shape says it is absent, otherwise a
		 * block whose statements match the listed shapes in source order.
		 *
		 * @param {AST.Node | null | undefined} block
		 * @param {Shape[] | null} shapes
		 */
		function assert_clause(block, shapes) {
			if (shapes === null) {
				expect(block ?? null).toBeNull();
				return;
			}
			assert_shapes(blockBody(block), shapes);
		}

		/**
		 * @param {AST.Node[]} nodes
		 * @param {Shape[]} shapes
		 */
		function assert_shapes(nodes, shapes) {
			expect(nodes.map((node) => node.type)).toEqual(shapes.map((shape) => shape.type));
			nodes.forEach((node, index) => assert_shape(node, shapes[index]));
		}

		for (const spec of STYLE_SYNTAX_CASES) {
			it(spec.name, () => {
				/** @type {CompileError[]} */
				const errors = [];
				const ast = parseModule(spec.source, 'App.tsrx', { collect: true, errors, comments: [] });

				if ('error' in spec && spec.error) {
					expect(errors.map((error) => error.code)).toEqual([spec.error.code]);
					if (spec.error.start !== undefined) expect(errors[0].pos).toBe(spec.error.start);
					if (spec.error.end !== undefined) expect(errors[0].end).toBe(spec.error.end);
				} else {
					expect(errors).toEqual([]);
				}

				if ('expected' in spec && spec.expected) {
					assert_shape(spec.locate(ast), spec.expected);
				}
			});
		}
	});

	it('parses multiline self-closing meta tags inside head', () => {
		const returned = getReturned(`function App() { return <>
			<head>
				<title>Home</title>
				<meta
					name="description"
					content="Page description"
				/>
			</head>
		</>; }`);

		const head = node_children(returned).find(
			(child) => child.type === 'JSXElement' && openingName(child).name === 'head',
		);
		const meta = node_children(found(head)).find(
			(child) => child.type === 'JSXElement' && openingName(child).name === 'meta',
		);
		expect(as_type(meta, 'JSXElement').openingElement.selfClosing).toBe(true);
		expect(as_type(meta, 'JSXElement').closingElement).toBeNull();
	});

	it('splits setup code and render output with a `@{ }` code block', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = 1;
			<>Hello {x}</>
		}</div>; }`);

		expect(node_children(returned).map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXFragment');
		expect(node_children(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(codeBlockRender(block), 0, 'JSXText').value).toContain('Hello');
	});

	it('allows a code-only `@{ }` block with no render output', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = 1;
			effect(() => log(x));
		}</div>; }`);

		expect(node_children(returned).map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'ExpressionStatement',
		]);
		expect(codeBlock(block).render).toBeNull();
	});

	it('allows a `@{ }` block whose body is only a render node', () => {
		const returned = getReturned(`function App() { return <div>@{
			<span>{count}</span>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		assert_type(block, 'JSXCodeBlock');
		expect(block.body).toEqual([]);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('wraps multiple render nodes and text in a fragment', () => {
		const returned = getReturned(`function App() { return <div>@{
			const a = 5;
			<>
				for switching to if, continue and break
				<div>Hello</div>
			</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXFragment');
		expect(contentChildren(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXElement',
		]);
		expect(contentChild(codeBlockRender(block), 0, 'JSXText').value).toContain(
			'for switching to if',
		);
	});

	it('parses a nested element that earns its own `@{ }` block', () => {
		const returned = getReturned(`function App() { return <div>
			<div>@{
				const a = 5;
				<span>{a}</span>
			}</div>
		</div>; }`);

		const inner = node_children(returned).find((child) => child.type === 'JSXElement');
		assert_found(inner);
		expect(openingName(inner).name).toBe('div');
		expect(inner.children.map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = inner.children[0];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('parses a `@{ }` block as a fragment body', () => {
		const returned = getReturned(`function App() { return <>@{
			const a = 5;
			<div>{a}</div>
		}</>; }`);

		assert_type(returned, 'JSXFragment');
		expect(returned.children.map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = returned.children[0];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` block preceded by text as a code block, not text plus expression container', () => {
		const ast = parseModule(
			`function Foo(props) @{
				<>
					Hello @{props.username}
				</>
			}`,
			'App.tsrx',
		);
		const fragment = codeBlockRender(firstStatement(ast, 'FunctionDeclaration').body);

		expect(contentChildren(found(fragment)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXCodeBlock',
		]);
		expect(contentChild(found(fragment), 0, 'JSXText').value).toContain('Hello ');
		const block = contentChildren(found(fragment))[1];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['ExpressionStatement']);
		expect(
			as_type(
				as_type(
					as_type(as_type(block, 'JSXCodeBlock').body[0], 'ExpressionStatement').expression,
					'MemberExpression',
				).property,
				'Identifier',
			).name,
		).toBe('username');
		expect(codeBlock(block).render).toBeNull();
	});

	it('parses inline `@{ }` blocks between text siblings and keeps the surrounding spaces', () => {
		const returned = getReturned(`function App() { return <div>a @{x} b @{y} c</div>; }`);

		expect(node_children(returned).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXCodeBlock',
			'JSXText',
			'JSXCodeBlock',
			'JSXText',
		]);
		expect(child(returned, 0, 'JSXText').value).toBe('a ');
		expect(child(returned, 2, 'JSXText').value).toBe(' b ');
		expect(child(returned, 4, 'JSXText').value).toBe(' c');
	});

	it('parses a `@{ }` block preceded by text inside an element nested in an expression container', () => {
		const span = findElement(
			`function App() { return <div>{cond ? <span>p @{q}</span> : null}</div>; }`,
			'span',
		);

		expect(span.children.map((child) => child.type)).toEqual(['JSXText', 'JSXCodeBlock']);
		expect(child(span, 0, 'JSXText').value).toBe('p ');
	});

	it('keeps a lone `@` followed by a spaced expression container as text', () => {
		const returned = getReturned(`function App() { return <div>at @ {x}</div>; }`);

		expect(node_children(returned).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXExpressionContainer',
		]);
		expect(child(returned, 0, 'JSXText').value).toBe('at @ ');
	});

	it('keeps locations aligned for plain JSX expression children', () => {
		const source = `function App() {
	return <>
		<pre>
			{x}
		</pre>
	</>;
}
foo();`;
		const ast = parseModule(source, 'App.tsrx');
		const returned = as_type(functionBody(ast)[0], 'ReturnStatement').argument;
		const pre = node_children(found(returned)).find((child) => child.type === 'JSXElement');
		assert_found(pre);
		const container = node_children(pre).find((child) => child.type === 'JSXExpressionContainer');
		assert_found(container);
		const expression = as_type(container, 'JSXExpressionContainer').expression;

		expect(expression.start).toBe(source.indexOf('x}'));
		expect(ast.body[1].start).toBe(source.indexOf('foo()'));
	});

	// An `@case` or `@default` body is a block from its `{` to its `}`, as in
	// `case 1: { … }`, with a comment in an empty one as its inner comment (#842)
	it('gives each @case and @default arm a BlockStatement body', () => {
		const source = `function App() @{
  @switch (x) {
    @case 1: /* c */ {
      const y = 1;
      <b>{y}</b>
    }
    @default: {
      // only a comment
    }
  }
}`;
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors: [], comments: [] });
		const directive = as_type(
			find_first(ast, (node) => node.type === 'JSXSwitchExpression'),
			'JSXSwitchExpression',
		);
		const [first, fallback] = directive.cases.map((switch_case) => {
			expect(switch_case.consequent).toHaveLength(1);
			return as_type(switch_case.consequent[0], 'BlockStatement');
		});
		const firstOpen = source.indexOf('{\n      const');
		expect([first.start, first.end]).toEqual([
			firstOpen,
			source.indexOf('}', source.indexOf('</b>')) + 1,
		]);
		expect(first.body.map((node) => node.type)).toEqual(['VariableDeclaration', 'JSXElement']);
		const fallbackOpen = source.indexOf('{', source.indexOf('@default'));
		expect(source.slice(found(fallback.start), found(fallback.end))).toBe(
			'{\n      // only a comment\n    }',
		);
		expect(fallback.start).toBe(fallbackOpen);
		expect(fallback.body).toEqual([]);
		expect(
			/** @type {AST.NodeWithMaybeComments} */ (fallback).innerComments?.map(
				(comment) => comment.value,
			),
		).toEqual([' only a comment']);
	});

	it('parses switch cases with JSX children', () => {
		const switchExpression = findNode(
			`function App() { return <>@{
				const iconNodes = [['path', { d: 'x' }], ['circle', { cx: '1' }]];
				<svg>
					@for (const [tag, attrs] of iconNodes) {
						@switch (tag) {
							@case 'path': {
								<path {...attrs} />
							}
							@case 'circle': {
								<circle {...attrs} />
							}
						}
					}
				</svg>
			}</>; }`,
			'JSXSwitchExpression',
		);

		expect(switchExpression.cases).toHaveLength(2);
		const spread = as_type(caseBody(switchExpression.cases[0])[0], 'JSXElement').openingElement
			.attributes[0];
		expect(as_type(spread, 'JSXSpreadAttribute').argument.type).toBe('Identifier');
		expect(as_type(as_type(spread, 'JSXSpreadAttribute').argument, 'Identifier').name).toBe(
			'attrs',
		);
		expect(caseBody(switchExpression.cases[0]).map((node) => node.type)).toEqual(['JSXElement']);
		expect(caseBody(switchExpression.cases[1]).map((node) => node.type)).toEqual(['JSXElement']);
	});

	it('rejects break statements inside JSX switch cases', () => {
		expect(() =>
			parseModule(
				`function App() { return @switch (tag) {
					@case 'path': {
						<path />
						break;
					}
				}; }`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT));
	});

	it('rejects return statements inside JSX switch cases', () => {
		expect(() =>
			parseModule(
				`function App() { return @switch (tag) {
					@case 'path': {
						return;
					}
				}; }`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT));
		expect(() =>
			parseModule(
				`function App() { return @switch (tag) {
					@case 'path': {
						return <path />;
					}
				}; }`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT));
	});

	it('records a return right in a JSX switch case when collecting, and reads on', () => {
		for (const [statement, also] of [
			['return;', ''],
			['return <path />;', ''],
			['const d = 1; return d;', ''],
			['return null;', " @case 'g': { return; }"],
		]) {
			/** @type {any[]} */
			const errors = [];
			const source = `function App() { return @switch (tag) {
					@case 'path': {
						${statement}
					}${also}
				}; }
				export const after = 1;`;
			const program = parseModule(source, 'App.tsrx', { collect: true, loose: true, errors });
			const starts = [...source.matchAll(/\breturn\b/g)].map((match) => match.index).slice(1);
			expect(
				errors.map((error) => [error.code, error.pos, error.end]),
				statement,
			).toEqual(
				starts.map((start) => [
					TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT.code,
					start,
					start + 'return'.length,
				]),
			);
			expect(program.body.at(-1)?.type, statement).toBe('ExportNamedDeclaration');
		}
	});

	it('records a break right in a JSX switch case when collecting, and reads on', () => {
		for (const [statement, also] of [
			['break;', ''],
			['<path />\n\t\t\t\t\t\tbreak;', ''],
			['<path /> break;', ''],
			['const d = 1; break;', ''],
			['break', " @case 'g': { return; }"],
			['break;', " @case 'g': { <g /> break; }"],
			// acorn finds no target for these labels.
			['break foo;', ''],
			['<path /> break namespace;', ''],
		]) {
			/** @type {any[]} */
			const errors = [];
			const source = `function App() { return @switch (tag) {
					@case 'path': {
						${statement}
					}${also}
				}; }
				export const after = 1;`;
			const program = parseModule(source, 'App.tsrx', { collect: true, loose: true, errors });
			const jumps = [...source.matchAll(/\b(break|return)\b/g)].slice(1);
			expect(
				errors.map((error) => [error.code, error.pos, error.end]),
				statement,
			).toEqual(
				jumps.map(({ 1: keyword, index }) => [
					keyword === 'break'
						? TSRX_ERRORS.SWITCH_CASE_BREAK_STATEMENT.code
						: TSRX_ERRORS.SWITCH_CASE_RETURN_STATEMENT.code,
					index,
					index + keyword.length,
				]),
			);
			expect(program.body.at(-1)?.type, statement).toBe('ExportNamedDeclaration');
		}
	});

	it('reads the body of a loop or a label in an @switch case used as a value as a block', () => {
		// A `{` there was read as an expression container when the `@switch` was
		// in one (`{@switch …}`), as it isn't when the `@switch` is a child.
		/** @type {Array<[statement: string, type: string, body: string[]]>} */
		const cases = [
			['while (ready) { return <b />; }', 'WhileStatement', ['ReturnStatement']],
			['while (ready) { break; }', 'WhileStatement', ['BreakStatement']],
			[
				'while (ready) { const z = 1; f(z); }',
				'WhileStatement',
				['VariableDeclaration', 'ExpressionStatement'],
			],
			[
				'while (ready) { f(); f(); }',
				'WhileStatement',
				['ExpressionStatement', 'ExpressionStatement'],
			],
			['while (ready) { f(); }', 'WhileStatement', ['ExpressionStatement']],
			[
				'l: { const z = 1; f(z); }',
				'LabeledStatement',
				['VariableDeclaration', 'ExpressionStatement'],
			],
			['l: { break l; }', 'LabeledStatement', ['BreakStatement']],
			['l: while (ready) { break l; }', 'LabeledStatement', ['BreakStatement']],
			['m: l: { f(); }', 'LabeledStatement', ['ExpressionStatement']],
		];
		for (const [statement, type, body] of cases) {
			const arm = `@switch (n) { @case 1: { ${statement} <i /> } @default: { <u /> } }`;
			for (const template of [`{${arm}}`, `{<>${arm}</>}`, arm]) {
				const source = `export function App({ n, ready, f }) {\n\treturn <p>${template}</p>;\n}\n`;
				const label = `${template}`;
				const program = parseModule(source, 'App.tsrx');
				const found = /** @type {any} */ (find_first(program, (node) => node.type === type));
				expect(found?.start, label).toBe(source.indexOf(statement));
				// The innermost labeled or loop body.
				let block = found;
				while (block.type !== 'BlockStatement') block = block.body;
				expect(
					block.body.map((/** @type {AST.Node} */ node) => node.type),
					label,
				).toEqual(body);
			}
		}
	});

	it('reads code in an @switch case used as a value as it does when the @switch is a child', () => {
		// A `{` that starts a statement in other code in the case, such as a
		// block in a loop's body, was read as an expression container when the
		// `@switch` was in one.
		for (const statement of [
			'if (x) { { f(); g(); } }',
			'if (x) { {y} }',
			'while (ready) { { break; } }',
			'while (ready) { { f(); g(); } }',
			'l: { { f(); } }',
			'switch (x) { case 1: { f(); g(); } }',
			'for (;;) { { f(); } break; }',
			'do { { f(); g(); } } while (ready);',
		]) {
			const arm = `@switch (n) { @case 1: { ${statement} <i /> } @default: { <u /> } }`;
			const [value, fragment, child] = [`{${arm}}`, `{<>${arm}</>}`, arm].map((template) => {
				const source = `export function App({ n, x, y, ready, f, g }) {\n\treturn <p>${template}</p>;\n}\n`;
				const shift = source.indexOf(statement);
				const node = /** @type {any} */ (
					find_first(parseModule(source, 'App.tsrx'), (node) => node.type === 'JSXSwitchExpression')
				);
				return JSON.stringify(node.cases[0].consequent, (key, value) =>
					key === 'loc' || key === 'metadata' || key === 'range'
						? undefined
						: key === 'start' || key === 'end'
							? value - shift
							: value,
				);
			});
			expect(value, statement).toBe(child);
			expect(fragment, statement).toBe(child);
		}
	});

	it('reads a block in a class static block in markup as a block', () => {
		const source =
			'export const view = <p>{class {\n\tstatic { if (x) { { f(); g(); } } }\n}}</p>;';
		const program = parseModule(source, 'App.tsrx');
		const block = /** @type {any} */ (find_first(program, (node) => node.type === 'StaticBlock'));
		const consequent = block.body[0].consequent;
		expect(consequent.type).toBe('BlockStatement');
		expect(consequent.body.map((/** @type {AST.Node} */ node) => node.type)).toEqual([
			'BlockStatement',
		]);
		expect(consequent.body[0].body.map((/** @type {AST.Node} */ node) => node.type)).toEqual([
			'ExpressionStatement',
			'ExpressionStatement',
		]);
	});

	it('scopes switch case setup locals to their own case block', () => {
		expect(() =>
			parseModule(
				`function App({ tag }) @{
					const label = 'outer';
					@switch (tag) {
						@case 'a': {
							const label = 'A';
							<p>{label}</p>
						}
						@case 'b': {
							const label = 'B';
							<p>{label}</p>
						}
						@default: {
							const label = 'Other';
							<p>{label}</p>
						}
					}
				}`,
				'App.tsrx',
			),
		).not.toThrow();
		expect(() =>
			parseModule(
				`function App({ tag }) @{
					@switch (tag) {
						@case 'a': {
							const label = 'A';
							const label = 'B';
							<p>{label}</p>
						}
					}
				}`,
				'App.tsrx',
			),
		).toThrow(error_with(TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED));
	});

	it('parses regex, division, template literal, and parenthesized statements in case bodies', () => {
		const switchExpression = findNode(
			`export function App() @{
  <>
    @switch (x) {
      @case 1: {
        /a/.test(s);
        const half = total / 2;
        \`x\`;
        (a || b).run();
        <span />
      }
      @default: {
        \`y\${s}\`.trim();
        /b/g.test(s);
        <i />
      }
    }
  </>
}`,
			'JSXSwitchExpression',
		);

		const [first, fallback] = switchExpression.cases;
		expect(caseBody(first).map((node) => node.type)).toEqual([
			'ExpressionStatement',
			'VariableDeclaration',
			'ExpressionStatement',
			'ExpressionStatement',
			'JSXElement',
		]);
		const [regexTest, half, template] = caseBody(first);
		const regexCall = as_type(
			as_type(regexTest, 'ExpressionStatement').expression,
			'CallExpression',
		);
		expect(regexLiteral(as_type(regexCall.callee, 'MemberExpression').object).pattern).toBe('a');
		expect(as_type(declaratorInit(half), 'BinaryExpression').operator).toBe('/');
		expect(
			as_type(as_type(template, 'ExpressionStatement').expression, 'TemplateLiteral').quasis[0]
				.value.raw,
		).toBe('x');

		expect(caseBody(fallback).map((node) => node.type)).toEqual([
			'ExpressionStatement',
			'ExpressionStatement',
			'JSXElement',
		]);
		const trimCall = as_type(
			as_type(caseBody(fallback)[0], 'ExpressionStatement').expression,
			'CallExpression',
		);
		const trimmed = as_type(as_type(trimCall.callee, 'MemberExpression').object, 'TemplateLiteral');
		expect(trimmed.expressions.map((node) => node.type)).toEqual(['Identifier']);
	});

	it('reads a return in a template body in a class field or a static block, as at the top level', () => {
		// acorn allows a `return` only in a function or at the top level, so it
		// raised TS1108 (`'return' outside of function`) for one in a template
		// there, in every mode. The template checks report it instead.
		const templates = [
			'<div>@if (x) { return; }</div>',
			'<div>@switch (x) { @case 1: { if (x) return; <b /> } @default: { <i /> } }</div>',
			'<ul>@for (const z of y) { for (;;) { return; } <li /> }</ul>',
			'<div>@try { return <b />; } @catch (e) { <i /> }</div>',
			'<div>@{ if (x) return; <b /> }</div>',
			'@if (x) { return <b />; } @else { <i /> }',
		];
		/**
		 * The strict parse's error and the collecting parse's errors, with their
		 * offsets from the `return`.
		 * @param {string} source
		 */
		const outcome = (source) => {
			const at = source.indexOf('return');
			let strict = 'ok';
			try {
				parseModule(source, 'App.tsrx');
			} catch (error) {
				strict = `${/** @type {any} */ (error).code}@${/** @type {any} */ (error).pos - at}`;
			}
			/** @type {any[]} */
			const errors = [];
			const program = parseModule(source, 'App.tsrx', { collect: true, errors });
			return {
				strict,
				collected: errors.map((error) => `${error.code}@${error.pos - at}`),
				returned: find_first(program, (node) => node.type === 'ReturnStatement')?.start === at,
			};
		};
		for (const template of templates) {
			const top_level = outcome(`const v = ${template};`);
			expect(top_level.returned, template).toBe(true);
			for (const source of [
				`class A { v = ${template}; }`,
				`class A { static v = ${template}; }`,
				`class A { static { const v = ${template}; } }`,
			]) {
				expect(outcome(source), source).toEqual(top_level);
			}
		}
		// A `return` there outside a template, or in a class `static` block in
		// one, is TypeScript's checker error for a `return` in a `static` block
		// (TS18041).
		for (const source of [
			'class A { static { return; } }',
			'class A { v = <div>@if (x) { <b /> }</div>; static { return; } }',
			// After a template with a `return` in it, in the same block.
			'class A { static { const v = <div>@if (x) { return; }</div>; return; } }',
			'class A { static { const v = <div>@switch (x) { @case 1: { if (x) return; <b /> } @default: { <i /> } }</div>; if (y) return; } }',
			'class A { v = <div>@if (x) { class B { static { return; } } <b /> }</div>; }',
			'function App() @{ <div>@if (x) { class B { static { return; } } <b /> }</div> }',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: 'TS18041', pos: source.lastIndexOf('return') }),
			);
		}
	});

	it('requires switch case and default bodies to be blocks', () => {
		expect(() =>
			parseModule(
				`function App() { return @switch (tag) {
					@case 'path':
						<path />
				}; }`,
				'App.tsrx',
			),
		).toThrow();
		expect(() =>
			parseModule(
				`function App() { return @switch (tag) {
					@default:
						<path />
				}; }`,
				'App.tsrx',
			),
		).toThrow();
	});

	describe('input that ends inside an @switch arm', () => {
		// Parsed in a worker, so a parse that never returns fails the test instead
		// of stalling the run.
		/** @type {Array<ParseOptions | undefined>} */
		const modes = [undefined, { collect: true }, { loose: true }];

		it('reports the missing `}` at the end of the input in every parse mode', async () => {
			const sources = [
				'function App({ mode }) @{\n  @switch (mode) {\n    @case 1: {',
				'function App({ mode }) @{\n  @switch (mode) {\n    @default: {',
				"function App({ mode }) @{\n  @switch (mode) {\n    @case 1: {\n      const label = 'one';",
				'function App({ mode }) @{\n  @switch (mode) {\n    @case 1: {\n      <b>one</b>',
				'function App({ mode }) @{\n  @switch (mode) {\n    @case 1: {\n      <b>one</b>\n    }\n    @default: {\n      ',
				'function App({ mode }) @{\n  const node = @switch (mode) { @case 1: {',
				'function App({ mode }) { return <div>@switch (mode) { @case 1: {',
			];
			const inputs = sources.flatMap((source) => modes.map((options) => ({ source, options })));

			const outcomes = await parse_in_worker(inputs);

			expect(outcomes).toEqual(
				inputs.map(({ source }) => thrown(TS_ERRORS.TOKEN_EXPECTED, source.length)),
			);
		});

		it('reports an unclosed element before the missing `}`', async () => {
			const sources = [
				'function App({ mode }) @{\n  @switch (mode) {\n    @case 1: {\n      <section>',
				'function App({ mode }) @{\n  @switch (mode) {\n    @default: {\n      <section>',
			];
			const inputs = sources.flatMap((source) => modes.map((options) => ({ source, options })));

			const outcomes = await parse_in_worker(inputs);

			// As in an `@if` body: the default mode throws the unclosed tag, and
			// collect and loose mode, which keep parsing past it, then stop at the
			// missing `}` at the end of the input.
			expect(outcomes).toEqual(
				inputs.map(({ source, options }) =>
					thrown(options ? TS_ERRORS.TOKEN_EXPECTED : TSRX_ERRORS.UNCLOSED_TAG, source.length),
				),
			);
		});

		it('returns for every prefix of a template with @switch arms', async () => {
			const source = `function App({ mode, items }) @{
	const label = @switch (mode) { @case 'a': { <b>a</b> } @default: { <i>b</i> } };
	<div>
		@switch (mode) {
			@case 'list': {
				const first = items[0];
				<ul>
					@for (const item of items) {
						<li>{item}</li>
					}
				</ul>
			}
			@case 'one': {
				@if (items[0]) { <p>{items[0]}</p> }
			}
			@default: {
				doThing();
				<>{label} none</>
			}
		}
	</div>
}`;
			/** @type {Array<{ source: string, options: ParseOptions | undefined }>} */
			const inputs = [];
			for (let end = 0; end <= source.length; end++) {
				for (const options of modes) {
					inputs.push({ source: source.slice(0, end), options });
				}
			}

			const outcomes = await parse_in_worker(inputs);

			expect(outcomes).toHaveLength(inputs.length);
			expect(outcomes.slice(-modes.length)).toEqual([
				{ ok: true, errors: undefined },
				{ ok: true, errors: [] },
				{ ok: true, errors: [] },
			]);
		});
	});

	it('treats keyword and symbol-looking element children as JSXText', () => {
		const returned = getReturned(`function App() { return <div>
			<code>const</code>
			<code>@if</code>
			<code>@tsrx/react</code>
			<code>/mcp</code>
			<a>#1177</a>
		</div>; }`);

		const elements = node_children(returned).filter((child) => child.type === 'JSXElement');
		expect(elements[0].children[0].type).toBe('JSXText');
		expect(as_type(elements[0].children[0], 'JSXText').value).toBe('const');
		expect(elements[1].children[0].type).toBe('JSXText');
		expect(as_type(elements[1].children[0], 'JSXText').value).toBe('@if');
		expect(elements[2].children[0].type).toBe('JSXText');
		expect(as_type(elements[2].children[0], 'JSXText').value).toBe('@tsrx/react');
		expect(elements[3].children[0].type).toBe('JSXText');
		expect(as_type(elements[3].children[0], 'JSXText').value).toBe('/mcp');
		expect(elements[4].children[0].type).toBe('JSXText');
		expect(as_type(elements[4].children[0], 'JSXText').value).toBe('#1177');
	});

	it('allows a JSX value in the setup section of a code block', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = <div />
			<>
				<div />
				{x}
			</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(declaratorInit(block.body[0]).type).toBe('JSXElement');
		expect(contentChildren(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXElement',
			'JSXExpressionContainer',
		]);
	});

	it('allows JSX text children in a setup-section JSX value', () => {
		const returned = getReturned(`function App() { return <>@{
			const x = <div>hello</div>
			<>{x}</>
		}</>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(node_children(declaratorInit(block.body[0]))[0].type).toBe('JSXText');
		expect(child(declaratorInit(block.body[0]), 0, 'JSXText').value).toBe('hello');
	});

	it('does not treat closing-tag text inside setup strings as markup', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = "</div><div>"
			<>Hello</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(as_type(declaratorInit(block.body[0]), 'Literal').value).toBe('</div><div>');
		expect(codeBlockRender(block).type).toBe('JSXFragment');
	});

	it('parses string and regex literals in the setup section as ordinary TS', () => {
		const returned = getReturned(`function App() { return <div>@{
			const s = "---"
			const r = /---/
			<>Hello</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		expect(as_type(declaratorInit(block.body[0]), 'Literal').value).toBe('---');
		expect(declaratorInit(block.body[1]).type).toBe('Literal');
		expect(regexLiteral(declaratorInit(block.body[1])).pattern).toBe('---');
	});

	it('parses a template literal as the sole content of a `@{ }` code block', () => {
		const block = findNode('let c = @{ `a${x}b` };', 'JSXCodeBlock');

		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).render).toBeNull();
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['ExpressionStatement']);
		const template = as_type(block.body[0], 'ExpressionStatement').expression;
		assert_type(template, 'TemplateLiteral');
		expect(template.quasis.map((quasi) => quasi.value.raw)).toEqual(['a', 'b']);
		expect(
			template.expressions.map((expression) => as_type(expression, 'Identifier').name),
		).toEqual(['x']);
	});

	it('parses a template literal after another statement in a `@{ }` code block', () => {
		const block = findNode('let i = @{ const a = 1; `t${a}` };', 'JSXCodeBlock');

		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'ExpressionStatement',
		]);
		const template = as_type(block.body[1], 'ExpressionStatement').expression;
		assert_type(template, 'TemplateLiteral');
		expect(template.quasis.map((quasi) => quasi.value.raw)).toEqual(['t', '']);
		expect(
			template.expressions.map((expression) => as_type(expression, 'Identifier').name),
		).toEqual(['a']);
	});

	it('does not treat tag-looking text inside setup regex literals as markup', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = /<span>/
			<>{x}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(declaratorInit(block.body[0]).type).toBe('Literal');
		expect(regexLiteral(declaratorInit(block.body[0])).pattern).toBe('<span>');
	});

	it('reads `<value> < /…/` in the setup section as a less-than against a regex', () => {
		// Without the space, `</` starts a closing tag, as in TSX (#586).
		const returned = getReturned(`function App() { return <div>@{
			const x = 3 < /div>/
			<>{x}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('<');
		expect(as_type(init.left, 'Literal').value).toBe(3);
		expect(regexLiteral(init.right).pattern).toBe('div>');
	});

	it('reads a line-leading `<` against a number in the setup section as a comparison, not a tag', () => {
		const ast = parseModule(
			`const foo = @{
				const x =
					123
					< 456;
				<div/>
			};`,
			'App.tsrx',
		);

		const block = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('<');
		expect(as_type(init.left, 'Literal').value).toBe(123);
		expect(as_type(init.right, 'Literal').value).toBe(456);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('div');
	});

	it('parses array of objects in the setup section', () => {
		const returned = getReturned(`
			something(() => {
				function App() {
					return <>@{
						const items = [
							{ x: '10', y: '10', width: '20', height: '20' },
							{ x: '40', y: '40', width: '20', height: '20' },
						];
					}</>;
				}
			});`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'ArrayExpression');
		expect(init.elements).toHaveLength(2);
		expect(found(init.elements[0]).type).toBe('ObjectExpression');
		expect(as_type(init.elements[0], 'ObjectExpression').properties).toHaveLength(4);
	});

	it('parses functions returning fragments in the setup section', () => {
		const returned = getReturned(`
			function App() {
				return <>@{
					function Basic() {
						return <><div>{'Basic Component'}</div></>;
					}
					<Basic />
				}</>;
			}`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['FunctionDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		const declaration = block.body[0];
		expect(as_type(declaration, 'FunctionDeclaration').body.body[0].type).toBe('ReturnStatement');
		expect(
			found(
				as_type(as_type(declaration, 'FunctionDeclaration').body.body[0], 'ReturnStatement')
					.argument,
			).type,
		).toBe('JSXFragment');
	});

	it('parses native control flow in a component nested below the top level', () => {
		const returned = getReturned(`
			something(() => {
				function App() {
					return <>@{
						const items = ['a', '', 'c'];
						@for (const item of items) {
							if (!item) continue;
							<li>{item}</li>
						}
					}</>;
				}
			});`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXForExpression');
		const directive = codeBlockRender(block);
		assert_found(directive);
		expect(as_type(directive, 'JSXForExpression').statementType).toBe('ForOfStatement');
		expect(
			blockBody(as_type(directive, 'JSXForExpression').body).map((child) => child.type),
		).toEqual(['IfStatement', 'JSXElement']);
		expect(
			as_type(as_type(directive, 'JSXForExpression').body.body[0], 'IfStatement').consequent.type,
		).toBe('ContinueStatement');
	});

	it('parses a TSRX template returned from a `.map()` callback as a native template', () => {
		const tr = findElement(
			`export function App({ rows }) {
				return <table>
					{rows.map((row) => <tr>@{
						const cells = row.cells;
						@for (const cell of cells) { <td>{cell}</td> }
					}</tr>)}
				</table>;
			}`,
			'tr',
		);

		expect(tr.metadata.native_tsrx).toBe(true);
		expect(tr.children.map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = tr.children[0];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXForExpression');
		expect(as_type(codeBlockRender(block), 'JSXForExpression').statementType).toBe(
			'ForOfStatement',
		);
	});

	it('parses a TSRX element in a conditional expression as a native template', () => {
		const div = findElement(
			`export function App({ show }) {
				return <section>
					{show ? <div>@{
						const label = 'hi';
						<>{label}</>
					}</div> : null}
				</section>;
			}`,
			'div',
		);

		expect(div.metadata.native_tsrx).toBe(true);
		expect(div.children.map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = div.children[0];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(node_children(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
		]);
	});

	it('treats a generic call in the setup section as script, not markup', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = foo<T>(bar)
			<>{x}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(declaratorInit(block.body[0]).type).toBe('CallExpression');
		expect(
			as_type(as_type(declaratorInit(block.body[0]), 'CallExpression').callee, 'Identifier').name,
		).toBe('foo');
	});

	it('treats a generic arrow function in the setup section as script', () => {
		const returned = getReturned(`function App() { return <div>@{
			const id = <T,>(x: T) => x
			<>{id}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(declaratorInit(block.body[0]).type).toBe('ArrowFunctionExpression');
	});

	it('treats generic function expressions in the setup section as script', () => {
		const returned = getReturned(`function App() { return <div>@{
			function getBuilder() {
				return {
					build: function <T>() {
						return 'test';
					},
				};
			}
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['FunctionDeclaration']);
		const object = as_type(
			as_type(block.body[0], 'FunctionDeclaration').body.body[0],
			'ReturnStatement',
		).argument;
		expect(as_type(as_type(object, 'ObjectExpression').properties[0], 'Property').value.type).toBe(
			'FunctionExpression',
		);
		expect(
			as_type(
				as_type(as_type(object, 'ObjectExpression').properties[0], 'Property').value,
				'FunctionExpression',
			).typeParameters?.type,
		).toBe('TSTypeParameterDeclaration');
	});

	it('treats class methods and member calls with type arguments as script', () => {
		const returned = getReturned(`function App() { return <div>@{
			class List<T> {
				items: T[];
			}
			class Containers {
				static List<T>() {
					return new List<T>();
				}
			}
			const c = Containers.List<string>();
			<>{c}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'ClassDeclaration',
			'ClassDeclaration',
			'VariableDeclaration',
		]);
		const method = as_type(
			as_type(block.body[1], 'ClassDeclaration').body.body[0],
			'MethodDefinition',
		);
		expect(method.typeParameters?.type).toBe('TSTypeParameterDeclaration');
		const call = declaratorInit(block.body[2]);
		assert_type(call, 'CallExpression');
		expect(call.typeArguments?.type).toBe('TSTypeParameterInstantiation');
	});

	it('keeps whitespace-separated relational expressions out of the type-argument path', () => {
		const returned = getReturned(`function App() { return <div>@{
			const result = value < limit > floor;
			<>{result}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('>');
	});

	it('parses generic function expressions before render output', () => {
		const returned = getReturned(`function App() { return <div>@{
			const label = 'value';
			const builder = function <T>() {
				return label as T;
			};
			<T>{builder<string>()}</T>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		const builder = declaratorInit(block.body[1]);
		assert_type(builder, 'FunctionExpression');
		expect(builder.typeParameters?.type).toBe('TSTypeParameterDeclaration');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('T');
	});

	it('parses template text touching a following element as text, not a type-argument list', () => {
		const block = getReturnedCodeBlock(
			`function App() { return @{ <>hello<span>{a}</span></> }; }`,
		);

		const fragment = codeBlockRender(block);
		expect(node_children(found(fragment)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXElement',
		]);
		expect(child(found(fragment), 0, 'JSXText').value).toBe('hello');
		expect(
			as_type(child(found(fragment), 1, 'JSXElement').openingElement.name, 'JSXIdentifier').name,
		).toBe('span');
	});

	it('parses template text touching a following fragment as text, not a type-argument list', () => {
		const block = getReturnedCodeBlock(`function App() { return @{ <>hello<>{a}</></> }; }`);

		const fragment = codeBlockRender(block);
		expect(node_children(found(fragment)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXFragment',
		]);
		expect(child(found(fragment), 0, 'JSXText').value).toBe('hello');
		expect(node_children(node_children(found(fragment))[1]).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
		]);
	});

	it('keeps expressions as containers between touching text inside an expression container', () => {
		const block = getReturnedCodeBlock(
			`function App() { return @{ <>{<>x{a}y<>{b}</>z</>}</> }; }`,
		);

		const inner = child(codeBlockRender(block), 0, 'JSXExpressionContainer').expression;
		assert_type(inner, 'JSXFragment');
		expect(inner.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXExpressionContainer',
			'JSXText',
			'JSXFragment',
			'JSXText',
		]);
		expect(as_type(child(inner, 1, 'JSXExpressionContainer').expression, 'Identifier').name).toBe(
			'a',
		);
		expect(
			as_type(
				as_type(node_children(inner.children[3])[0], 'JSXExpressionContainer').expression,
				'Identifier',
			).name,
		).toBe('b');
	});

	it('parses expression containers at every level of nested fragments in expression position', () => {
		const ast = parseModule(
			`function StatusBadge() @{
				<>{<>{a} <>{<>{a}</>}</> </>}</>
			}`,
			'App.tsrx',
		);

		const outer = codeBlockRender(firstStatement(ast, 'FunctionDeclaration').body);
		assert_type(outer, 'JSXFragment');
		expect(outer.children.map((child) => child.type)).toEqual(['JSXExpressionContainer']);

		const level2 = child(outer, 0, 'JSXExpressionContainer').expression;
		assert_type(level2, 'JSXFragment');
		expect(level2.children.map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
			'JSXText',
			'JSXFragment',
			'JSXText',
		]);
		expect(as_type(child(level2, 0, 'JSXExpressionContainer').expression, 'Identifier').name).toBe(
			'a',
		);

		const level3 = level2.children[2];
		expect(node_children(level3).map((child) => child.type)).toEqual(['JSXExpressionContainer']);

		const level4 = child(level3, 0, 'JSXExpressionContainer').expression;
		assert_type(level4, 'JSXFragment');
		expect(level4.children.map((child) => child.type)).toEqual(['JSXExpressionContainer']);
		expect(as_type(child(level4, 0, 'JSXExpressionContainer').expression, 'Identifier').name).toBe(
			'a',
		);
	});

	it('parses sibling fragments separated by template text', () => {
		const withText = findNode('let a = <> <>123</> 2 <>456</> </>', 'JSXFragment');
		expect(withText.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXFragment',
			'JSXText',
			'JSXFragment',
			'JSXText',
		]);
		expect(child(withText, 0, 'JSXText').value).toBe(' ');
		expect(child(withText, 2, 'JSXText').value).toBe(' 2 ');
		expect(child(withText, 4, 'JSXText').value).toBe(' ');

		const emptySiblings = findNode('let b = <> <></> 2 <></> </>', 'JSXFragment');
		expect(emptySiblings.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXFragment',
			'JSXText',
			'JSXFragment',
			'JSXText',
		]);
		expect(child(withText, 0, 'JSXText').value).toBe(' ');
		expect(child(withText, 2, 'JSXText').value).toBe(' 2 ');
		expect(child(withText, 4, 'JSXText').value).toBe(' ');
	});

	it('keeps an inline space between adjacent sibling fragments', () => {
		const fragment = findNode('let c = <> <></>  <></>something </>', 'JSXFragment');
		expect(fragment.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXFragment',
			'JSXText',
			'JSXFragment',
			'JSXText',
		]);
		expect(child(fragment, 2, 'JSXText').value).toBe('  ');
		expect(child(fragment, 4, 'JSXText').value).toBe('something ');
	});

	it('keeps inline spaces around and between sibling elements', () => {
		const pre = findElement('const a = <pre> <b>1</b> <b>2</b> </pre>;', 'pre');
		expect(pre.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXElement',
			'JSXText',
			'JSXElement',
			'JSXText',
		]);
		expect(child(pre, 0, 'JSXText').value).toBe(' ');
		expect(child(pre, 2, 'JSXText').value).toBe(' ');
		expect(child(pre, 4, 'JSXText').value).toBe(' ');
	});

	it('parses a text-then-element sibling after newline-separated elements', () => {
		const pre = findElement('let a = <pre><b>2</b>\n<b>3</b>1<b>4</b></pre>;', 'pre');
		expect(contentChildren(pre).map((child) => child.type)).toEqual([
			'JSXElement',
			'JSXElement',
			'JSXText',
			'JSXElement',
		]);
		expect(contentChild(pre, 2, 'JSXText').value).toBe('1');
	});

	it('parses indented multi-line markup with a text-then-element sibling', () => {
		const source =
			'let a  = <pre> \n\n    <b>2</b>   \n    <b>3</b> \n    \n    1<b>4</b>\n</pre>;';
		const pre = findElement(source, 'pre');
		expect(pre.children.filter((child) => child.type === 'JSXElement')).toHaveLength(3);
		const text = pre.children.find(
			(child) => child.type === 'JSXText' && child.value.includes('1'),
		);
		// The text keeps the whitespace after the closing tag before it, which
		// JSX trims as layout
		expect(as_type(text, 'JSXText').value).toBe(' \n    \n    1');
	});

	it('parses parenthesized conditional JSX spread attributes in render output', () => {
		const returned = getReturned(`function App() { return <div>@{
			let [enabled] = track(true);
			<button {...(enabled ? { onClick: fn } : { title: 'disabled' })}>target</button>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		const spread = as_type(codeBlockRender(block), 'JSXElement').openingElement.attributes[0];
		assert_type(spread, 'JSXSpreadAttribute');
		expect(spread.argument.type).toBe('ConditionalExpression');
		expect(as_type(as_type(spread.argument, 'ConditionalExpression').test, 'Identifier').name).toBe(
			'enabled',
		);
	});

	it('parses parenthesized conditional spreads that swap ref-shaped props', () => {
		const returned = getReturned(`function App() { return <div>@{
			let [as_ref] = track(true);
			const props = { ref: input };
			<input {...(as_ref ? { ref: props.ref } : { input_ref: 'regular prop' })} />
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		const spread = as_type(codeBlockRender(block), 'JSXElement').openingElement.attributes[0];
		assert_type(spread, 'JSXSpreadAttribute');
		expect(spread.argument.type).toBe('ConditionalExpression');
		expect(
			as_type(
				as_type(
					as_type(as_type(spread.argument, 'ConditionalExpression').consequent, 'ObjectExpression')
						.properties[0],
					'Property',
				).key,
				'Identifier',
			).name,
		).toBe('ref');
		expect(
			as_type(
				as_type(
					as_type(as_type(spread.argument, 'ConditionalExpression').alternate, 'ObjectExpression')
						.properties[0],
					'Property',
				).key,
				'Identifier',
			).name,
		).toBe('input_ref');
	});

	it('does not let a relational `>` inside an attribute break tag scanning', () => {
		// The `>` in `value={foo > bar}` must not be mistaken for the end of the
		// `<Comp ...>` opening tag while parsing a JSX value in setup.
		const returned = getReturned(`function App() { return <div>@{
			const x = <Comp value={foo > bar} />
			<>{x}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(declaratorInit(block.body[0]).type).toBe('JSXElement');
		expect(openingName(as_type(declaratorInit(block.body[0]), 'JSXElement')).name).toBe('Comp');
	});

	it('parses template literals in the setup section', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = \`</div>
<div>\`
			<>Hello</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(declaratorInit(block.body[0]).type).toBe('TemplateLiteral');
	});

	it('parses line and block comments in the setup section', () => {
		const returned = getReturned(`function App() { return <div>@{
			// a line comment
			/* a block comment */
			const x = 1
			<>Hello</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
	});

	it('does not let a setup JSX value close the outer template', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = <section>
				<div>Script JSX</div>
			</section>
			<>{x}</>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const scriptJsx = declaratorInit(block.body[0]);
		assert_type(scriptJsx, 'JSXElement');
		expect(openingName(scriptJsx).name).toBe('section');
		expect(
			as_type(
				as_type(
					scriptJsx.children.find((child) => child.type === 'JSXElement'),
					'JSXElement',
				).openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('div');
	});

	it('parses style expressions in the setup section of a code block', () => {
		const returned = getReturned(`function App() { return <section>@{
			const styles = <style>
				.card {
					color: red;
				}
			</style>
			<div class={styles.card} />
		}</section>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const style = declaratorInit(block.body[0]);
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		assert_type(style, 'JSXStyleElement');
		expect(style.children[0].type).toBe('StyleSheet');
		expect(style.css).toContain('.card');
	});

	it('keeps markup-looking text inside style content as CSS source', () => {
		const returned = getReturned(`function App() { return <style>
			.root::before {
				content: "--- </div><div>";
			}
		</style>; }`);

		assert_type(returned, 'JSXStyleElement');
		expect(returned.css).toContain('--- </div><div>');
		expect(returned.children[0].source).toContain('--- </div><div>');
	});

	it('allows nested elements to have their own code block', () => {
		const returned = getReturned(`function App() { return <section>
			<Component>@{
				const label = 'Save'
				<button>{label}</button>
			}</Component>
		</section>; }`);

		const component = node_children(returned).find((child) => child.type === 'JSXElement');
		assert_found(component);
		expect(openingName(component).name).toBe('Component');
		expect(component.children.map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = component.children[0];
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('button');
	});

	it('parses @if as a JSXIfExpression', () => {
		const returned = getReturned(`function App() { return <div>
			@if (ready) {
				<>Ready</>
			} @else {
				<>Waiting</>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_type(directive, 'JSXIfExpression');
		expect(directive.statementType).toBe('IfStatement');
		expect(as_type(directive.test, 'Identifier').name).toBe('ready');
		expect(blockBody(directive.consequent)[0].type).toBe('JSXFragment');
		expect(
			as_type(node_children(blockBody(directive.consequent)[0])[0], 'JSXText').value,
		).toContain('Ready');
		expect(as_type(node_children(blockBody(directive.alternate)[0])[0], 'JSXText').value).toContain(
			'Waiting',
		);
	});

	it('parses a nested @for whose body contains an @if/@else, both nested inside an outer @if', () => {
		// Regression test: an `@if` directly containing an `@for`, whose own
		// body contains another control-flow directive (`@if`, `@if`/`@else`,
		// or a nested `@for`), previously fell through to plain statement
		// parsing for the `@for`'s body instead of the TSRX-aware control-flow
		// block parser. The inner directive was misparsed as a bare
		// `ExpressionStatement` wrapping a synthetic JSXFragment rather than a
		// proper `JSXIfExpression` — printers with no `JSXFragment` visitor
		// (such as esrap's `ts` language, used by SSR-target output) then fail
		// with "Not implemented: JSXFragment" when serializing that node.
		const returned = getReturned(`function App() { return <div>
			@if (a) {
				@for (const item of items) {
					@if (item.ok) {
						<span>{item.name}</span>
					} @else {
						<span>skip</span>
					}
				}
			} @else {
				<span>empty</span>
			}
		</div>; }`);

		const outerIf = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(outerIf);

		const forExpr = blockBody(outerIf.consequent).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXForExpression',
		);
		assert_found(forExpr);
		const forDirective = as_type(forExpr, 'JSXForExpression');
		expect(forDirective.statementType).toBe('ForOfStatement');

		const innerIf = blockBody(forDirective.body).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXIfExpression',
		);
		assert_found(innerIf);
		const innerIfDirective = as_type(innerIf, 'JSXIfExpression');
		expect(blockBody(innerIfDirective.consequent)[0]?.type).toBe('JSXElement');
		expect(blockBody(innerIfDirective.alternate)[0]?.type).toBe('JSXElement');
	});

	it('keeps a plain JS for loop inside an @if body as an ordinary statement', () => {
		// Guards the invariant `parseBlock` relies on when redirecting on
		// `#templateControlFlowBlockDepth` alone: the counter is set only for
		// `@for`, so a plain `for` loop in a directive body must fall through
		// to ordinary statement parsing, not become a directive or have its
		// body treated as a template control-flow block.
		const returned = getReturned(`function App() { return <div>
			@if (a) {
				let total = 0;
				for (const n of nums) { total += n; }
				<span>{total}</span>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(directive);
		const body = blockBody(as_type(directive, 'JSXIfExpression').consequent);
		const loop = as_type(
			body.find((child) => /** @type {AST.Node} */ (child).type === 'ForOfStatement'),
			'ForOfStatement',
		);
		const loopBody = as_type(loop.body, 'BlockStatement');
		expect(loopBody.metadata?.native_tsrx_template_block).toBeUndefined();
		expect(loopBody.body[0]?.type).toBe('ExpressionStatement');
	});

	it('parses a function body inside an @for header nested in an @if as plain code', () => {
		// `#templateControlFlowBlockDepth` is set for the `@for`'s body, not
		// its header, so an arrow body in the header is an ordinary block, not
		// a directive body, and the `@for` still gets its right-hand side and
		// body.
		const returned = getReturned(`function App() { return <div>
			@if (show) {
				@for (const item of items.filter((x) => { return x.keep; })) {
					<span>{item.name}</span>
				}
			}
		</div>; }`);

		const outerIf = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(outerIf);
		const forExpr = blockBody(as_type(outerIf, 'JSXIfExpression').consequent).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXForExpression',
		);
		const forDirective = as_type(forExpr, 'JSXForExpression');
		expect(forDirective.statementType).toBe('ForOfStatement');

		const arrow = find_first(forDirective, (node) => node.type === 'ArrowFunctionExpression');
		assert_found(arrow);
		const arrowBody = as_type(
			/** @type {AST.ArrowFunctionExpression} */ (arrow).body,
			'BlockStatement',
		);
		expect(arrowBody.body.map((child) => child.type)).toEqual(['ReturnStatement']);
		expect(arrowBody.metadata?.native_tsrx_template_block).toBeUndefined();

		expect(blockBody(forDirective.body)[0]?.type).toBe('JSXElement');
	});

	it('parses the blocks in an @for header in element children as code', () => {
		// Read as directive bodies, they were followed by template text, so the
		// `)` after one in element children was text and the head failed to
		// parse (TS1012).
		/** @type {Array<[head: string, ...statements: string[]]>} */
		const cases = [
			['const y of ys.filter((v) => { return v > 0; })', 'ReturnStatement'],
			['const y of ys.map(() => {})'],
			['const y of ys.filter(function (v) { return v > 0; })', 'ReturnStatement'],
			['const y of ys.map(async (v) => { await v; })', 'ExpressionStatement'],
			['const y of (function* () { yield 1; })()', 'ExpressionStatement'],
			[
				'const y of ys.filter((v) => { L: { if (v) { break L; } } return v; })',
				'LabeledStatement',
				'ReturnStatement',
			],
			['const y of [class { static { if (c) { d; } } }]', 'IfStatement'],
			['const y of [{ get a() { return 1; } }]', 'ReturnStatement'],
			['const y of ys; key ((() => { return y.id; })())', 'ReturnStatement'],
			['const y of ys; index i; key (() => { return i; })()', 'ReturnStatement'],
			['const y of ys.filter((v) => { return v; }); index i', 'ReturnStatement'],
		];
		for (const [head, ...statements] of cases) {
			const source = `export function App({ ys, c, d }) {\n\treturn <ul>@for (${head}) { <li>{y}</li> }</ul>;\n}`;
			for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
				const loop = /** @type {AST.JSXForOfExpression} */ (
					as_type(
						find_first(
							parseModule(source, 'App.tsrx', options),
							(node) => node.type === 'JSXForExpression',
						),
						'JSXForExpression',
					)
				);
				expect(loop.statementType).toBe('ForOfStatement');
				const block = find_first([loop.right, loop.key], (node) =>
					['BlockStatement', 'StaticBlock'].includes(node.type),
				);
				assert_found(block);
				expect(
					/** @type {AST.BlockStatement} */ (block).body.map((child) => child.type),
					source,
				).toEqual(statements);
				expect(block.metadata?.native_tsrx_template_block, source).toBeUndefined();
				expect(blockBody(loop.body).map((child) => child.type)).toEqual(['JSXElement']);
				if (options) expect(options.errors).toEqual([]);
			}
		}
	});

	it('parses a for…of or for…in loop in a directive header as code', () => {
		// Its body was read as if past the header, in the element children
		// around the directive: as template text (`w &gt; 1` in the output), the
		// rest of the function too, and a body without braces failed to parse
		// (TS1434).
		/** @type {Array<[label: string, directive: string]>} */
		const cases = [
			['@if', '@if (ys.some((v) => { LOOP return false; })) { <li /> }'],
			['@for', '@for (const y of ys.filter((v) => { LOOP return false; })) { <li>{y}</li> }'],
			['@for key', '@for (const y of ys; key ((() => { LOOP return y; })())) { <li>{y}</li> }'],
			['@switch', '@switch ((() => { LOOP return 1; })()) { @case 1: { <li /> } }'],
			['@case', '@switch (c) { @case ((() => { LOOP return 1; })()): { <li /> } }'],
		];
		/** @type {Array<[loop: string, body: string]>} */
		const loops = [
			['for (const w of v) { if (w > 1) return true; }', 'BlockStatement'],
			['for (const w of v) if (w > 1) return true;', 'IfStatement'],
			['for (const w in v) { w; }', 'BlockStatement'],
			['for (const w of v) w;', 'ExpressionStatement'],
		];
		for (const [label, directive] of cases) {
			for (const [loop, body] of loops) {
				const source = `export function App({ ys, c }) {\n\treturn <ul>${directive.replace('LOOP', loop)}</ul>;\n}`;
				for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
					const ast = parseModule(source, 'App.tsrx', options);
					const statement = /** @type {AST.ForOfStatement | AST.ForInStatement | undefined} */ (
						find_first(
							ast,
							(node) => node.type === 'ForOfStatement' || node.type === 'ForInStatement',
						)
					);
					assert_found(statement);
					expect(statement.body.type, `${label}: ${source}`).toBe(body);
					const fn = find_first(ast, (node) =>
						['ArrowFunctionExpression', 'FunctionExpression'].includes(node.type),
					);
					const fn_body = as_type(
						/** @type {AST.ArrowFunctionExpression} */ (fn).body,
						'BlockStatement',
					);
					expect(
						fn_body.body.map((child) => child.type),
						`${label}: ${source}`,
					).toEqual([statement.type, 'ReturnStatement']);
					expect(
						allNodes(fn_body).filter((node) => node.type === 'JSXText'),
						`${label}: ${source}`,
					).toEqual([]);
					if (options) expect(options.errors).toEqual([]);
				}
			}
		}
	});

	it('parses the code after a directive that is a value in a function in a directive header', () => {
		// The token after the inner directive's `}` was read as if past the
		// header, in the element children around it: the `;` was template text
		// (TS1005). In an `@for` header it parsed while the function's body was
		// read as a directive body.
		/** @type {Array<[header: string, after: string]>} */
		const cases = [
			['@if ((() => { return @if (c) { <b /> }; })())', 'ReturnStatement'],
			['@if ((() => { const v = @if (c) { <b /> }; return v; })())', 'ReturnStatement'],
			['@if ([{ f() { return @for (const y of ys) { <b /> }; } }].length)', 'ReturnStatement'],
			['@for (const x of [{ f() { return @for (const y of ys) { <b /> }; } }])', 'ReturnStatement'],
			[
				'@for (const x of [(() => { return @if (c) { <b /> } @else { <i /> }; })()])',
				'ReturnStatement',
			],
			['@for (const x of ys; key ({ f() { return @if (x) { <b /> }; } }).f())', 'ReturnStatement'],
			[
				'@for (const x of [(() => { const v = @for (const y of ys) { <b /> } @empty { <i /> }; return v; })()])',
				'ReturnStatement',
			],
			['@switch ((() => { return @if (c) { <b /> }; })())', 'ReturnStatement'],
		];
		for (const [header, after] of cases) {
			const body = header.startsWith('@switch') ? '{ @case 1: { <li /> } }' : '{ <li /> }';
			const source = `export function App({ ys, c }) {\n\treturn <ul>${header} ${body}</ul>;\n}`;
			for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
				const ast = parseModule(source, 'App.tsrx', options);
				const fn = find_first(ast, (node) =>
					['ArrowFunctionExpression', 'FunctionExpression'].includes(node.type),
				);
				const fn_body = as_type(
					/** @type {AST.ArrowFunctionExpression} */ (fn).body,
					'BlockStatement',
				);
				expect(fn_body.body.at(-1)?.type, source).toBe(after);
				expect(
					allNodes(fn_body.body).filter(
						(node) => node.type === 'JSXText' && /\S/.test(/** @type {any} */ (node).value),
					),
					source,
				).toEqual([]);
				if (options) expect(options.errors, source).toEqual([]);
			}
		}
	});

	it('reads markup in a function in a directive header as in other code, also when broken', () => {
		// When collecting, an element left open, or closed by a closing tag that
		// names an element around it, ended where the code goes on in a function,
		// but not in a directive header there: the rest of the function was the
		// element's text, or the parse failed (TS1012). So did a `<script>` or
		// `<style>` there, also a valid one, and a `</>` closing a fragment across
		// an open element closed the elements around the header too. In an `@for`
		// header some of these parsed while a function's body was read as a
		// directive body.
		/** @type {Array<(statement: string) => string>} */
		const contexts = [
			(statement) => `@if ((() => { ${statement}; return a; })()) { <i /> }`,
			(statement) => `@if ([{ f() { ${statement}; return a; } }].length) { <i /> }`,
			(statement) => `@for (const x of [{ f() { ${statement}; return a; } }]) { <i /> }`,
			(statement) => `@for (const x of [(() => { ${statement}; return a; })()]) { <i /> }`,
			(statement) => `@for (const x of xs; key (() => { ${statement}; return a; })()) { <i /> }`,
			(statement) => `@switch ((() => { ${statement}; return a; })()) { @case 1: { <i /> } }`,
		];
		for (const statement of [
			'const a = <p><b></p>',
			'const a = (<p>)',
			'const a = [<p>]',
			'const a = c ? <p> : 1',
			'const a = g(<p>, 1)',
			'const a = <div><span></div>',
			'const a = <p><b><i></p>',
			'const a = <p><b><i><u>t</p>',
			'const a = (<p><b>)',
			'const a = [<p><b>]',
			'const a = <><b></>',
			'const a = <><b><i></>',
			'const a = (<>)',
			'const a = <script>foo();</script>',
			'const a = <style>.x { color: red; }</style>',
			'const a = <p><script>f()</script></p>',
		]) {
			/**
			 * @param {string} source
			 * @param {string[]} types The function's node types
			 */
			const parse = (source, types) => {
				const options = { collect: true, errors: /** @type {CompileError[]} */ ([]), comments: [] };
				const ast = parseModule(source, 'App.tsrx', options);
				const fn = find_first(ast, (node) => types.includes(node.type));
				return {
					codes: options.errors.map((error) => error.code),
					statements: as_type(
						/** @type {AST.ArrowFunctionExpression} */ (fn).body,
						'BlockStatement',
					).body.map((child) => child.type),
				};
			};
			const expected = parse(`function f() { ${statement}; return a; }`, ['FunctionDeclaration']);
			expect(expected.statements).toEqual(['VariableDeclaration', 'ReturnStatement']);
			for (const context of contexts) {
				const source = `export function App() {\n\treturn <div>${context(statement)}</div>;\n}`;
				expect(parse(source, ['ArrowFunctionExpression', 'FunctionExpression']), source).toEqual(
					expected,
				);
				// Valid markup parses strictly too.
				if (expected.codes.length === 0) parseModule(source, 'App.tsrx');
			}
		}
	});

	it('parses a directive inside an @empty clause of an @for nested in an @if', () => {
		// The `@empty` clause redirects through a second, independent
		// `#templateControlFlowBlockDepth` increment (separate from the one
		// around the `@for` body), so it needs its own regression coverage for
		// the nested-in-@if shape.
		const returned = getReturned(`function App() { return <div>
			@if (show) {
				@for (const item of items) {
					<span>{item}</span>
				} @empty {
					@if (fallback) {
						<b>none</b>
					}
				}
			}
		</div>; }`);

		const outerIf = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(outerIf);
		const forExpr = blockBody(as_type(outerIf, 'JSXIfExpression').consequent).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXForExpression',
		);
		const forDirective = as_type(forExpr, 'JSXForExpression');

		const emptyIf = blockBody(forDirective.empty).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXIfExpression',
		);
		assert_found(emptyIf);
		expect(blockBody(as_type(emptyIf, 'JSXIfExpression').consequent)[0]?.type).toBe('JSXElement');
	});

	it('parses @else if as a chained JSXIfExpression alternate', () => {
		const returned = getReturned(`function App() { return <div>
				@if (status === 'loading') {
					<>Loading</>
			} @else if (status === 'success') {
				<>Success</>
			} @else {
				<>Failed</>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(directive);
		expect(directive.alternate?.type).toBe('IfStatement');
		expect(
			as_type(
				as_type(as_type(directive.alternate, 'IfStatement').test, 'BinaryExpression').right,
				'Literal',
			).value,
		).toBe('success');
		expect(
			as_type(
				node_children(blockBody(as_type(directive.alternate, 'IfStatement').consequent)[0])[0],
				'JSXText',
			).value,
		).toContain('Success');
		expect(
			as_type(
				node_children(blockBody(as_type(directive.alternate, 'IfStatement').alternate)[0])[0],
				'JSXText',
			).value,
		).toContain('Failed');
	});

	it('parses bare else text after an @if directive', () => {
		const returned = getReturned(`function App() { return <>
				@if (ready) {
					<b>123</b>
				} else
			</>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		const text = node_children(returned).find(
			(child) => child.type === 'JSXText' && child.value.includes('else'),
		);

		assert_type(directive, 'JSXIfExpression');
		expect(directive.alternate).toBe(null);
		expect(as_type(text, 'JSXText').value).toMatch(/^ else/);
	});

	it('keeps the whitespace before bare else text in a @{ ... } block', () => {
		const fragment = findNode(
			`function Test() @{
<>
@if(a){<b>123</b>} else
</>
}`,
			'JSXFragment',
		);

		expect(fragment.children.map((child) => child.type)).toEqual([
			'JSXText',
			'JSXIfExpression',
			'JSXText',
		]);
		const directive = child(fragment, 1, 'JSXIfExpression');

		expect(directive.alternate).toBe(null);
		expect(child(fragment, 0, 'JSXText').value).toBe('\n');
		expect(child(fragment, 2, 'JSXText').value).toBe(' else\n');
	});

	it('parses same-line trailing text after an @if block closed by a tag', () => {
		// Regression: the closing `</>` arrives as a relational `<` token because the
		// control-flow block left the tokenizer in JS mode. The manual closing-tag
		// re-entry used to underflow the tokenizer context stack (`context.length -=
		// 2`), throwing "Invalid array length". Trailing text directly before the
		// closing tag (no intervening element) is the trigger.
		const returned = getReturned(`function App() { return <>@if (a) {<b />} done</>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		const text = node_children(returned).find((child) => child.type === 'JSXText');
		assert_found(text);

		assert_type(directive, 'JSXIfExpression');
		expect(text.value).toBe(' done');
	});

	it('parses same-line trailing text after an @for block closed by a tag', () => {
		const returned = getReturned(
			`function App() { return <>@for (const x of xs) {<b />} done</>; }`,
		);

		const directive = node_children(returned).find((child) => child.type === 'JSXForExpression');
		const text = node_children(returned).find((child) => child.type === 'JSXText');
		assert_found(text);

		assert_type(directive, 'JSXForExpression');
		expect(text.value).toBe(' done');
	});

	it('parses same-line trailing text after an @if block inside a named element', () => {
		const element = findElement(
			`function App() { return <div>@if (a) {<b />} done</div>; }`,
			'div',
		);

		const directive = element.children.find((child) => child.type === 'JSXIfExpression');
		const text = element.children.find((child) => child.type === 'JSXText');
		assert_found(text);

		assert_type(directive, 'JSXIfExpression');
		expect(text.value).toBe(' done');
	});

	it('rejects braceless @if JSX output', () => {
		expect(() =>
			getReturned(`function App() { return <div>
					@if (visible) <div class="status">Visible: {String(visible)}</div>
			</div>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED));
	});

	it('rejects unprefixed template continuation clauses', () => {
		expect(() =>
			getReturned(`function App() { return <div>
				@if (ready) {
					<>Ready</>
				} else {
					<>Waiting</>
				}
			</div>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED));

		expect(() =>
			getReturned(`function App() { return <ul>
				@for (const item of items) {
					<li>{item}</li>
				} empty {
					<li>Empty</li>
				}
			</ul>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED));

		expect(() =>
			getReturned(`function App() { return <div>
				@switch (value) {
					case 'a': {
						<>A</>
					}
					default: {
						<>B</>
					}
				}
			</div>; }`),
		).toThrow(error_with(TS_ERRORS.UNEXPECTED_TOKEN));

		expect(() =>
			getReturned(`function App() { return <div>
				@try {
					<AsyncThing />
				} pending {
					<>Loading</>
				}
			</div>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED));

		expect(() =>
			getReturned(`function App() { return <div>
				@try {
					<AsyncThing />
				} @pending {
					<>Loading</>
				} catch (error) {
					<>Failed</>
				}
			</div>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BRANCH_EXPECTED));
	});

	it('parses code-only @if bodies', () => {
		const returned = getReturned(`function App() { return <div>
			@if (ready) {
				calls++;
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(directive);
		expect(blockBody(directive.consequent).map((child) => child.type)).toEqual([
			'ExpressionStatement',
		]);
		expect(
			as_type(
				as_type(blockBody(directive.consequent)[0], 'ExpressionStatement').expression,
				'UpdateExpression',
			).operator,
		).toBe('++');
	});

	it('parses assignment-only @if body content as a statement', () => {
		const returned = getReturned(`function App() { return <div>
			@if (ready) {
				x = 123
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(directive);
		expect(blockBody(directive.consequent).map((child) => child.type)).toEqual([
			'ExpressionStatement',
		]);
		expect(as_type(blockBody(directive.consequent)[0], 'ExpressionStatement').expression.type).toBe(
			'AssignmentExpression',
		);
	});

	it('does not treat closing-tag text inside directive setup strings as markup', () => {
		const returned = getReturned(`function App() { return <div>
			@if (ready) {
				const x = "</div><div>"
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		expect(blockBody(directive?.consequent).map((child) => child.type)).toEqual([
			'VariableDeclaration',
		]);
		expect(as_type(declaratorInit(blockBody(directive?.consequent)[0]), 'Literal').value).toBe(
			'</div><div>',
		);
	});

	it('parses @for as a JSXForExpression', () => {
		const returned = getReturned(`function App() { return <ul>
			@for (const item of items; key item.id) {
				<li>{item.label}</li>
			}
		</ul>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXForExpression');
		assert_type(directive, 'JSXForExpression');
		expect(directive.statementType).toBe('ForOfStatement');
		if (directive.statementType !== 'ForOfStatement') throw new Error('expected a `for … of`');
		expect(
			as_type(as_type(directive.left, 'VariableDeclaration').declarations[0].id, 'Identifier').name,
		).toBe('item');
		expect(as_type(directive.right, 'Identifier').name).toBe('items');
		expect(as_type(as_type(directive.key, 'MemberExpression').property, 'Identifier').name).toBe(
			'id',
		);
		expect(directive.body.body[0].type).toBe('JSXElement');
		expect(directive.empty).toBeNull();
	});

	it('parses an element with 20,000 children without running out of stack (#1188)', () => {
		const count = 20_000;
		// Elements, text, expressions, and code blocks: all but the text are a
		// child each
		const children = Array.from(
			{ length: count },
			(_, i) => [`<i>${i}</i>`, `t${i}`, `{${i}}`, `@{ const v = ${i}; <b>{v}</b> }`][i % 4],
		).join('\n');
		/** @type {Array<[label: string, source: string]>} */
		const cases = [
			['a returned element', `export function App() {\n\treturn <div>\n${children}\n</div>;\n}`],
			['an element in a code block', `export function App() @{\n\t<div>\n${children}\n</div>\n}`],
			[
				'a fragment in a directive body',
				`export function App() @{\n\t<main>@if (a) {\n<>\n${children}\n</>\n}</main>\n}`,
			],
			[
				'an element in a child container',
				`export function App() @{\n\t<main>{<div>\n${children}\n</div>}</main>\n}`,
			],
		];
		for (const [label, source] of cases) {
			for (const options of [
				undefined,
				{ collect: true, errors: [], comments: [] },
				{ loose: true, errors: [], comments: [] },
			]) {
				const parent = /** @type {any} */ (
					find_first(
						parseModule(source, 'App.tsrx', options),
						(node) =>
							(node.type === 'JSXElement' || node.type === 'JSXFragment') &&
							/** @type {any} */ (node).children.length > count,
					)
				);
				expect(
					parent?.children.filter((/** @type {AST.Node} */ child) => child.type !== 'JSXText')
						.length,
					label,
				).toBe((count / 4) * 3);
				expect(options?.errors ?? [], label).toEqual([]);
			}
		}
	});

	it('ends an element body of if, else, a loop or a label at its `;` (#924)', () => {
		/** @type {Array<[source: string, types: string[]]>} */
		const cases = [
			[
				`function f(x) {
	if (x) <div />;
	else <b />;
}`,
				['IfStatement'],
			],
			[
				`function f(x) {
	do <i />; while (x);
	label: <i />;
	g();
}`,
				['DoWhileStatement', 'LabeledStatement', 'ExpressionStatement'],
			],
			[
				`const a = 1;
if (x) <div />;
else <b />;`,
				['VariableDeclaration', 'IfStatement'],
			],
			// In a statement list, a `;` after an element is still an empty statement.
			[
				`function f(x) {
	if (x) <div />;;
}`,
				['IfStatement', 'EmptyStatement'],
			],
		];
		for (const [source, types] of cases) {
			for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
				const ast = parseModule(source, 'App.tsrx', options);
				const last = /** @type {any} */ (ast.body.at(-1));
				const body = last.type === 'FunctionDeclaration' ? last.body.body : ast.body;
				expect(
					body.map((/** @type {AST.Node} */ node) => node.type),
					source,
				).toEqual(types);
			}
		}

		const template = parseModule(
			`export function C({ x }) @{
	if (x) <div />;
	else <b />;
	<span />
}`,
			'App.tsrx',
		);
		const statement = find_first(template, (node) => node.type === 'IfStatement');
		expect(statement).toMatchObject({
			consequent: { type: 'JSXElement' },
			alternate: { type: 'JSXElement' },
		});
	});

	it("reads `index` and `key` only in @for's own head (#896)", () => {
		// A regular `for…of` has no such clauses: TypeScript reports the `;` as
		// `')' expected.` (TS1005), in every mode. That includes a regular loop in
		// an @for's body or in a function in its head.
		/** @type {Array<[source: string, at: string]>} */
		const cases = [
			[
				`const test = () => {
	for (const item of []; index i) {}
};`,
				'; index i',
			],
			['for (const item of items; key item.id) {}', '; key'],
			[
				`export function App() @{
	<ul>
		@for (const item of items; index i) {
			@{
				for (const x of item.list; index j) {}
				<li>{i}</li>
			}
		}
	</ul>
}`,
				'; index j',
			],
			[
				`export function App() @{
	<ul>
		@for (const item of items.filter((x) => {
			for (const y of x; index k) {}
			return true;
		}); index i) {
			<li>{i}</li>
		}
	</ul>
}`,
				'; index k',
			],
		];
		for (const [source, at] of cases) {
			for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
				/** @type {any} */
				let error;
				try {
					parseModule(source, 'App.tsrx', options);
				} catch (caught) {
					error = caught;
				}
				// `')' expected.`
				expect(error?.code, source).toBe(TS_ERRORS.TOKEN_EXPECTED.code);
				expect(error.pos, source).toBe(source.indexOf(at));
			}
		}

		const loop = find_first(
			parseModule(
				`export function App() @{
	<ul>
		@for (const item of items; index i; key item.id) {
			<li>{i}</li>
		}
	</ul>
}`,
				'App.tsrx',
			),
			(node) => node.type === 'JSXForExpression',
		);
		expect(loop).toMatchObject({ index: { name: 'i' }, key: { type: 'MemberExpression' } });
	});

	it('reads an element right after `key` in an @for head (#1146)', () => {
		/** @type {Array<[head: string, key: string]>} */
		const cases = [
			['key <b />', 'JSXElement'],
			['index i; key <b />', 'JSXElement'],
			['key<b />', 'JSXElement'],
			['key <b>{x}</b>', 'JSXElement'],
			['key <></>', 'JSXFragment'],
			['key <T,>(x: T) => x', 'ArrowFunctionExpression'],
			['key /a/.source + x', 'BinaryExpression'],
		];
		for (const [head, key] of cases) {
			for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
				const loop = find_first(
					parseModule(
						`export function A(props: { xs: string[] }) @{
	<ul>
		@for (const x of props.xs; ${head}) {
			<li>{x}</li>
		}
	</ul>
}`,
						'A.tsrx',
						options,
					),
					(node) => node.type === 'JSXForExpression',
				);
				expect(loop, head).toMatchObject({ key: { type: key } });
				expect(options?.errors ?? [], head).toEqual([]);
			}
		}
	});

	it('parses @for inside a statement-container fragment output with JSX siblings', () => {
		const ast = parseModule(
			`export function App({ items }: { items: string[] }) @{
				<>
					<h3>head</h3>
					<p>text</p>
					@for (const item of items) {
						<div>{item}</div>
					}
				</>
			}`,
			'App.tsrx',
		);

		const block = as_type(
			found(as_type(ast.body[0], 'ExportNamedDeclaration').declaration),
			'FunctionDeclaration',
		).body;
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlockRender(block).type).toBe('JSXFragment');
		expect(contentChildren(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXElement',
			'JSXElement',
			'JSXForExpression',
		]);
		expect(contentChild(codeBlockRender(block), 2, 'JSXForExpression').body.body[0].type).toBe(
			'JSXElement',
		);
	});

	it('parses @for empty fallbacks as template blocks', () => {
		const returned = getReturned(`function App() { return <ul>
			@for (const item of items; key item.id) {
				<li>{item.label}</li>
			} @empty {
				const message = 'No items';
				<li>{message}</li>
			}
		</ul>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXForExpression');
		assert_type(directive, 'JSXForExpression');
		expect(directive.empty?.type).toBe('BlockStatement');
		expect(blockBody(directive.empty).map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'JSXElement',
		]);
		expect(
			as_type(
				as_type(blockBody(directive.empty)[1], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('li');
	});

	it('rejects braceless @for empty fallbacks', () => {
		expect(() =>
			getReturned(`function App() { return <ul>
				@for (const item of items) {
					<li>{item.label}</li>
				} @empty <li>No items</li>
			</ul>; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED));
	});

	it('parses code-only @for bodies', () => {
		const returned = getReturned(`function App() { return <ul>
			@for (const item of items) {
				calls++;
			}
		</ul>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXForExpression');
		expect(blockBody(directive?.body).map((child) => child.type)).toEqual(['ExpressionStatement']);
	});

	it('parses @switch as a JSXSwitchExpression with fragment case bodies', () => {
		const returned = getReturned(`function App() { return <div>
			@switch (value) {
				@case 'a': {
					<>Case A</>
				}
				@case 'b': {
					<>Case B</>
				}
				@default: {
					<>Fallback</>
				}
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXSwitchExpression');
		assert_type(directive, 'JSXSwitchExpression');
		expect(directive.statementType).toBe('SwitchStatement');
		expect(as_type(directive.discriminant, 'Identifier').name).toBe('value');
		expect(directive.cases).toHaveLength(3);
		expect(as_type(directive.cases[0].test, 'Literal').value).toBe('a');
		expect(caseBody(directive.cases[0])[0].type).toBe('JSXFragment');
		expect(as_type(node_children(caseBody(directive.cases[0])[0])[0], 'JSXText').value).toContain(
			'Case A',
		);
		expect(directive.cases[2].test).toBeNull();
		expect(as_type(node_children(caseBody(directive.cases[2])[0])[0], 'JSXText').value).toContain(
			'Fallback',
		);
	});

	it('parses @try as a JSXTryExpression', () => {
		const returned = getReturned(`function App() { return <div>
			@try {
				<ComponentThatSuspends />
			} @pending {
				<>Loading</>
			} @catch (error, reset) {
				<>Failed</>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXTryExpression');
		assert_type(directive, 'JSXTryExpression');
		expect(directive.statementType).toBe('TryStatement');
		expect(directive.block.body[0].type).toBe('JSXElement');
		expect(blockBody(directive.pending)[0].type).toBe('JSXFragment');
		expect(as_type(node_children(blockBody(directive.pending)[0])[0], 'JSXText').value).toContain(
			'Loading',
		);
		expect(as_type(found(found(directive.handler).param), 'Identifier').name).toBe('error');
		expect(as_type(found(found(directive.handler).resetParam), 'Identifier').name).toBe('reset');
		expect(
			as_type(node_children(blockBody(directive.handler?.body)[0])[0], 'JSXText').value,
		).toContain('Failed');
	});

	it('parses code-only @try bodies', () => {
		const returned = getReturned(`function App() { return <div>
			@try {
				calls++;
			} @pending {
				<>Loading</>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXTryExpression');
		expect(blockBody(directive?.block).map((child) => child.type)).toEqual(['ExpressionStatement']);
		expect(blockBody(directive?.pending)[0].type).toBe('JSXFragment');
	});

	it('parses a `@{ }` block returned directly from an arrow body', () => {
		const ast = parseModule(
			`const G = () => @{
				const a = 5;
				<div>{a}</div>
			};`,
			'App.tsrx',
		);
		const block = as_type(
			declaratorInit(firstStatement(ast, 'VariableDeclaration')),
			'ArrowFunctionExpression',
		).body;
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` block assigned to a variable', () => {
		const ast = parseModule(
			`const x = @{
				const a = 5;
				<div>{a}</div>
			};`,
			'App.tsrx',
		);
		const block = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(block, 'JSXCodeBlock');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('div');
	});

	it('parses an @if directive returned from a `.map()` callback', () => {
		const directive = findNode(
			`const H = items.map((i) => @if (i.ok) { <li>{i.name}</li> });`,
			'JSXIfExpression',
		);
		assert_type(directive, 'JSXIfExpression');
		expect(blockBody(directive.consequent)[0].type).toBe('JSXElement');
		expect(
			as_type(
				as_type(blockBody(directive.consequent)[0], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('li');
	});

	it('parses an arrow component whose whole body is a `@{ }` block', () => {
		const ast = parseModule(
			`const Something = () => @{
				const a = 5;
				<div>a: {a}</div>
			};`,
			'App.tsrx',
		);
		const block = as_type(
			declaratorInit(firstStatement(ast, 'VariableDeclaration')),
			'ArrowFunctionExpression',
		).body;
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('div');
		expect(node_children(found(block.render)).map((child) => child.type)).toEqual([
			'JSXText',
			'JSXExpressionContainer',
		]);
	});

	it('parses a function declaration whose whole body is a `@{ }` block', () => {
		const ast = parseModule(
			`function Something() @{
				const a = 5;
				<div>a: {a}</div>
			}`,
			'App.tsrx',
		);
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
		expect(codeBlock(fn.body).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(fn.body), 'JSXElement')).name).toBe('div');
	});

	it('parses an empty `@{}` function declaration body', () => {
		const ast = parseModule(`function Something() @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
		expect(codeBlock(fn.body).body).toEqual([]);
		expect(codeBlock(fn.body).render).toBeNull();
	});

	it('parses a `@{ }` block as an object property arrow body', () => {
		const ast = parseModule(`const obj = { Prop: () => @{ <div/> } };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'ArrowFunctionExpression');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(openingName(as_type(codeBlockRender(value.body), 'JSXElement')).name).toBe('div');
	});

	it('parses an empty `@{}` object property arrow body', () => {
		const ast = parseModule(`const obj = { Prop: () => @{} };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		expect(as_type(value, 'ArrowFunctionExpression').body.type).toBe('JSXCodeBlock');
		expect(as_type(as_type(value, 'ArrowFunctionExpression').body, 'JSXCodeBlock').body).toEqual(
			[],
		);
		expect(
			as_type(as_type(value, 'ArrowFunctionExpression').body, 'JSXCodeBlock').render,
		).toBeNull();
	});

	it('parses a `@{ }` block as a method shorthand body', () => {
		const ast = parseModule(`const obj = { Render() @{ <div/> } };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'FunctionExpression');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(openingName(as_type(codeBlockRender(value.body), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` block as a function body following a return type', () => {
		const ast = parseModule(`function App(): JSX.Element @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
		expect(codeBlock(fn.body).body).toEqual([]);
		expect(codeBlock(fn.body).render).toBeNull();
		expect(found(fn.returnType).type).toBe('TSTypeAnnotation');
		expect(found(fn.returnType).typeAnnotation.type).toBe('TSTypeReference');
	});

	it('splits setup and render in a `@{ }` body after a return type', () => {
		const ast = parseModule(
			`function App(): JSX.Element @{
				const a = 5;
				<div>a: {a}</div>
			}`,
			'App.tsrx',
		);
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(found(as_type(fn, 'FunctionDeclaration').returnType).typeAnnotation.type).toBe(
			'TSTypeReference',
		);
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
		expect(codeBlock(fn.body).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(fn.body), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` block as an arrow concise body after a return type', () => {
		const ast = parseModule(`const App = (): JSX.Element => @{ <div/> };`, 'App.tsrx');
		const value = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(value, 'ArrowFunctionExpression');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(value.returnType?.typeAnnotation.type).toBe('TSTypeReference');
		expect(openingName(as_type(codeBlockRender(value.body), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` block as an anonymous function-expression body', () => {
		const ast = parseModule(`const obj = { render: function() @{} };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'FunctionExpression');
		expect(value.id).toBeNull();
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(value.body.body).toEqual([]);
		expect(codeBlock(value.body).render).toBeNull();
	});

	it('parses a `@{ }` anonymous function-expression body after a return type', () => {
		const ast = parseModule(`const obj = { render: function(): JSX.Element @{} };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'FunctionExpression');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(value.returnType?.typeAnnotation.type).toBe('TSTypeReference');
	});

	it('parses a `@{ }` method shorthand body after a return type', () => {
		const ast = parseModule(`const obj = { Render(): JSX.Element @{ <div/> } };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'FunctionExpression');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(value.returnType?.typeAnnotation.type).toBe('TSTypeReference');
		expect(openingName(as_type(codeBlockRender(value.body), 'JSXElement')).name).toBe('div');
	});

	it('parses a `@{ }` body on a generic function with a return type', () => {
		const ast = parseModule(`function Test<T>(value: T): T @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(found(fn.typeParameters).params.map((p) => p.name.name)).toEqual(['T']);
		expect(found(fn.returnType).typeAnnotation.type).toBe('TSTypeReference');
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
	});

	it('parses a `@{ }` body with multiple type parameters and a tuple return type', () => {
		const ast = parseModule(`function Test<T, U>(first: T, second: U): [T, U] @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(found(as_type(fn, 'FunctionDeclaration').typeParameters).params).toHaveLength(2);
		expect(found(as_type(fn, 'FunctionDeclaration').returnType).typeAnnotation.type).toBe(
			'TSTupleType',
		);
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
	});

	it('parses a `@{ }` body with a constrained type parameter', () => {
		const ast = parseModule(
			`function Test<T extends { id: string }>(item: T): string @{}`,
			'App.tsrx',
		);
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(
			found(found(as_type(fn, 'FunctionDeclaration').typeParameters).params[0].constraint).type,
		).toBe('TSTypeLiteral');
		expect(found(as_type(fn, 'FunctionDeclaration').returnType).typeAnnotation.type).toBe(
			'TSStringKeyword',
		);
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
	});

	it('parses a `@{ }` body with a defaulted type parameter', () => {
		const ast = parseModule(`function Test<T = string>(value: T): T @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(
			found(found(as_type(fn, 'FunctionDeclaration').typeParameters).params[0].default).type,
		).toBe('TSStringKeyword');
		expect(found(as_type(fn, 'FunctionDeclaration').returnType).typeAnnotation.type).toBe(
			'TSTypeReference',
		);
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
	});

	it('parses a `@{ }` body on a generic function with a union return type', () => {
		const ast = parseModule(`function Test<T>(items: T[]): T | undefined @{}`, 'App.tsrx');
		const fn = firstStatement(ast, 'FunctionDeclaration');
		expect(
			found(as_type(fn, 'FunctionDeclaration').typeParameters).params.map((p) => p.name.name),
		).toEqual(['T']);
		const union = found(as_type(fn, 'FunctionDeclaration').returnType).typeAnnotation;
		assert_type(union, 'TSUnionType');
		expect(
			union.types.map((t) =>
				t.type === 'TSTypeReference' ? as_type(t.typeName, 'Identifier').name : t.type,
			),
		).toEqual(['T', 'TSUndefinedKeyword']);
		expect(codeBlock(fn.body).type).toBe('JSXCodeBlock');
	});

	it('rejects an arrow token between a function return type and a `@{ }` body', () => {
		expect(() => parseModule(`function App(): JSX.Element => @{}`, 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.UNEXPECTED_TOKEN),
		);
	});

	it('parses a typed arrow property whose concise body is a `@{ }` block', () => {
		const ast = parseModule(`const obj = { Render: (): JSX.Element => @{ <div/> } };`, 'App.tsrx');
		const value = as_type(
			as_type(declaratorInit(firstStatement(ast, 'VariableDeclaration')), 'ObjectExpression')
				.properties[0],
			'Property',
		).value;
		assert_type(value, 'ArrowFunctionExpression');
		expect(value.returnType?.typeAnnotation.type).toBe('TSTypeReference');
		expect(value.body.type).toBe('JSXCodeBlock');
		expect(openingName(as_type(codeBlockRender(value.body), 'JSXElement')).name).toBe('div');
	});

	it('rejects duplicate params in a `@{ }` function body after a return type', () => {
		expect(() => parseModule(`function App(a, a): JSX.Element @{}`, 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.ARGUMENT_NAME_CLASH),
		);
	});

	it('rejects non-code-block directives as function bodies after a return type', () => {
		expect(() =>
			parseModule(`function App(): JSX.Element @if (show) { <div/> }`, 'App.tsrx'),
		).toThrow(error_with(TS_ERRORS.UNEXPECTED_TOKEN));
	});

	it('assigns each @-control directive directly to a variable', () => {
		const cases = [
			['const x = @if (c) { <a/> };', 'JSXIfExpression'],
			['const x = @for (const i of items) { <li>{i}</li> };', 'JSXForExpression'],
			["const x = @switch (v) { @case 'a': { <a/> } };", 'JSXSwitchExpression'],
			['const x = @try { <a/> } @catch (e) { <b/> };', 'JSXTryExpression'],
		];
		for (const [source, type] of cases) {
			const init = declaratorInit(parseModule(source, 'App.tsrx').body[0]);
			expect(init.type, source).toBe(type);
		}
	});

	it('returns a `@{ }` block and each @-control directive directly', () => {
		const cases = [
			['function App() { return @{ const a = 5; <div>{a}</div> }; }', 'JSXCodeBlock'],
			['function App() { return @if (c) { <a/> }; }', 'JSXIfExpression'],
			['function App() { return @for (const i of xs) { <li>{i}</li> }; }', 'JSXForExpression'],
			["function App() { return @switch (v) { @case 'a': { <a/> } }; }", 'JSXSwitchExpression'],
			['function App() { return @try { <a/> } @catch (e) { <b/> }; }', 'JSXTryExpression'],
		];
		for (const [source, type] of cases) {
			const statement = as_type(parseModule(source, 'App.tsrx').body[0], 'FunctionDeclaration').body
				.body[0];
			expect(statement.type, source).toBe('ReturnStatement');
			expect(as_type(statement, 'ReturnStatement').argument?.type, source).toBe(type);
		}
	});

	it('parses a `@{ }` block and each @-control directive as expression statements', () => {
		const cases = [
			['function App() { @{ const a = 5; <div>{a}</div> }; }', 'JSXCodeBlock'],
			['function App() { @if (c) { <a/> }; }', 'JSXIfExpression'],
			['function App() { @for (const i of xs) { <li>{i}</li> }; }', 'JSXForExpression'],
			["function App() { @switch (v) { @case 'a': { <a/> } }; }", 'JSXSwitchExpression'],
			['function App() { @try { <a/> } @catch (e) { <b/> }; }', 'JSXTryExpression'],
		];
		for (const [source, type] of cases) {
			const statement = as_type(parseModule(source, 'App.tsrx').body[0], 'FunctionDeclaration').body
				.body[0];
			expect(statement.type, source).toBe('ExpressionStatement');
			expect(as_type(statement, 'ExpressionStatement').expression.type, source).toBe(type);
		}
	});

	it('keeps a decorated class expression parsing as a decorator, not a code block', () => {
		const ast = parseModule(`const X = @dec class {};`, 'App.tsrx');
		const init = declaratorInit(firstStatement(ast, 'VariableDeclaration'));
		assert_type(init, 'ClassExpression');
		expect(as_type(init.decorators[0].expression, 'Identifier').name).toBe('dec');
	});

	it('gives every class and class member an ESTree decorators array', () => {
		const ast = parseModule(
			`class Plain { method() {} field = 1; accessor stored = 1; }
			const Expression = class { method() {} };
			@dec class Decorated { @member method() {} field = 1; }`,
			'App.tsrx',
		);
		/** @param {AST.ClassDeclaration | AST.ClassExpression} node */
		const decorator_names = (node) =>
			[node, ...node.body.body].map((part) =>
				'decorators' in part
					? part.decorators.map((decorator) => as_type(decorator.expression, 'Identifier').name)
					: null,
			);

		expect(decorator_names(as_type(ast.body[0], 'ClassDeclaration'))).toEqual([[], [], [], []]);
		expect(
			decorator_names(
				as_type(declaratorInit(as_type(ast.body[1], 'VariableDeclaration')), 'ClassExpression'),
			),
		).toEqual([[], []]);
		expect(decorator_names(as_type(ast.body[2], 'ClassDeclaration'))).toEqual([
			['dec'],
			['member'],
			[],
		]);
	});

	it("reads a trailing comma in a decorator's arguments, as in any call (#773)", () => {
		/** @type {Array<[source: string, pick: (ast: AST.Program) => AST.Decorator]>} */
		const cases = [
			['@dec(a,)\nclass A {}', (ast) => as_type(ast.body[0], 'ClassDeclaration').decorators[0]],
			[
				'class A {\n\t@dec(a,)\n\tm() {}\n}',
				(ast) =>
					as_type(as_type(ast.body[0], 'ClassDeclaration').body.body[0], 'MethodDefinition')
						.decorators[0],
			],
			[
				'class A {\n\tm(@dec(a,) b) {}\n}',
				(ast) =>
					/** @type {AST.Identifier & { decorators: AST.Decorator[] }} */ (
						as_type(as_type(ast.body[0], 'ClassDeclaration').body.body[0], 'MethodDefinition').value
							.params[0]
					).decorators[0],
			],
			['@dec<T>(a,)\nclass A {}', (ast) => as_type(ast.body[0], 'ClassDeclaration').decorators[0]],
		];
		for (const [source, pick] of cases) {
			const call = as_type(pick(parseModule(source, 'App.tsrx')).expression, 'CallExpression');
			expect(
				call.arguments.map((argument) => as_type(argument, 'Identifier').name),
				source,
			).toEqual(['a']);
			expect(source.slice(/** @type {number} */ (call.end) - 3, call.end), source).toBe('a,)');
		}
		for (const source of ['@dec(,)\nclass A {}', '@dec(a,,)\nclass A {}']) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				error_with(TS_ERRORS.UNEXPECTED_TOKEN),
			);
		}
	});

	it('reports an error for two bare render nodes in a code block', () => {
		expect(() =>
			parseModule(
				`function App() { return <div>@{ const a = 5; <span/> <b/> }</div>; }`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT));
	});

	it('reports an error for a statement after the render node', () => {
		expect(() =>
			parseModule(
				`function App() { return <div>@{ const a = 5; <span/> doThing(); }</div>; }`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.CODE_BLOCK_STATEMENT_AFTER_OUTPUT));
	});

	it('reports an error for bare text inside a code block', () => {
		expect(() =>
			parseModule(`function App() { return <div>@{ hello world }</div>; }`, 'App.tsrx'),
		).toThrow();
	});

	it('leaves forgotten statement-container validation to semantic analysis', () => {
		const source = `export function UserBadge({ user }: UserBadgeProps): JSX.Element {
			const initials = user.name.slice(0, 2).toUpperCase();

			<button title={user.name}>{initials}</button>
		}`;

		expect(() => parseModule(source, 'App.tsrx')).not.toThrow();

		/** @type {CompileError[]} */
		const errors = [];
		parseModule(source, 'App.tsrx', { collect: true, errors });
		expect(errors).toEqual([]);
	});

	it('keeps node locations in sync after re-reading a setup statement mis-read as JSX text', () => {
		// A setup statement following a render node can be mis-tokenized as JSX text
		// that swallows the following blank line(s). Re-reading it must rewind the
		// line counter along with `pos`, otherwise every node from there on (and the
		// code block's own end, which lands past the file when there is no trailing
		// newline) gets a `loc` inflated by the swallowed newlines — crashing
		// downstream source-map mapping. No trailing newline reproduces the worst case.
		const source =
			`export function App() @{\n` +
			`\tfunction children() @{\n` +
			`\t\t<p>{'x'}</p>\n` +
			`\t}\n` +
			`\n` +
			`\t<Card {children} />\n` +
			`\n` +
			`\tconst test = 5;\n` +
			`\n` +
			`\t<div>{test}</div>\n` +
			`}`;
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
		const total_lines = source.split('\n').length;

		// Every node's reported line must match the line its byte offset actually sits on.
		/** @param {number} offset */
		const line_of = (offset) => source.slice(0, offset).split('\n').length;
		for (const node of allNodes(ast)) {
			if (!node.loc || typeof node.start !== 'number') continue;
			expect(node.loc.start.line, `${node.type} start`).toBe(line_of(node.start));
			expect(node.loc.end.line, `${node.type} end`).toBe(line_of(found(node.end)));
			expect(node.loc.end.line).toBeLessThanOrEqual(total_lines);
		}

		// Both authoring-rule diagnostics still land on the correct source lines.
		const lines = errors.map((e) => `${e.loc?.start?.line}:${e.code}`);
		expect(lines).toContain(`8:${TSRX_ERRORS.CODE_BLOCK_STATEMENT_AFTER_OUTPUT.code}`);
		expect(lines).toContain(`10:${TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT.code}`);
	});

	// An enum's members are in a TSEnumBody that spans its braces, as in
	// typescript-estree, after any comments between the name and the `{`
	it.each([
		['enum E { A, B = 2 }', 2],
		['enum E /* c */ { A }', 1],
		['enum E // c\n{ A }', 1],
		['declare const enum E {}', 0],
	])('gives %j a TSEnumBody', (source, count) => {
		const declaration = as_type(parseModule(source, 'App.ts').body[0], 'TSEnumDeclaration');
		const body = declaration.body;
		expect(body.type).toBe('TSEnumBody');
		expect(source.slice(found(body.start), found(body.end))).toBe(
			source.slice(source.indexOf('{')),
		);
		expect(body.loc?.start).toEqual(acorn.getLineInfo(source, source.indexOf('{')));
		expect(body.members).toHaveLength(count);
		expect('members' in declaration).toBe(false);
	});

	// A type parameter's name is the Identifier acorn-typescript reads, with its
	// position, as in typescript-estree (#873)
	it.each([
		['a type parameter', 'function f<T>(x: T) {}', 'T'],
		['a type parameter after modifiers and a comment', 'class A<in /* c */ out T> {}', 'T'],
		['a const type parameter with a constraint', 'function f<const T extends string>() {}', 'T'],
		['a mapped type key', 'type M = { [K in keyof X]: X[K] };', 'K'],
		['an infer type', 'type I = X extends Array<infer U> ? U : never;', 'U'],
	])('gives %s its name as an Identifier', (_label, source, name) => {
		const parameter = find_first(
			parseModule(source, 'App.tsrx'),
			(node) => node.type === 'TSTypeParameter',
		);
		assert_type(parameter, 'TSTypeParameter');
		const identifier = as_type(parameter.name, 'Identifier');
		const start = source.lastIndexOf(
			name,
			source.indexOf(name === 'T' ? '>' : name === 'K' ? ' in' : ' ?'),
		);
		expect(identifier.name).toBe(name);
		expect([identifier.start, identifier.end]).toEqual([start, start + name.length]);
		expect(identifier.loc?.start).toEqual(acorn.getLineInfo(source, start));
	});

	// The comments around a type parameter's name stay on the type parameter,
	// which prints them around the name, as when the name was a string (#873)
	it.each([
		'function f<const /* c */ T extends string>() {}',
		'function h<T /* c */ extends string>() {}',
		'type M = { [/* c */ K in keyof X]: X[K] };',
		'type I = X extends Array<infer /* c */ U> ? U : never;',
	])('gives no comment to the type parameter name in %j', (source) => {
		const parameter = find_first(
			parseModule(source, 'App.tsrx', { collect: true, errors: [], comments: [] }),
			(node) => node.type === 'TSTypeParameter',
		);
		assert_type(parameter, 'TSTypeParameter');
		const name = /** @type {AST.Identifier & AST.NodeWithMaybeComments} */ (parameter.name);
		expect(name.leadingComments ?? []).toEqual([]);
		expect(name.trailingComments ?? []).toEqual([]);
	});

	it('keeps shorthand attribute locations aligned across every JavaScript line terminator', () => {
		const source =
			'export function App() @{\r\n' +
			'\tconst first = 1;\r' +
			'\tconst second = 2;\u2028' +
			'\tconst total = first + second;\u2029' +
			'\t<main {total} />\n' +
			'}';
		const ast = parseModule(source, 'App.tsrx');
		const shorthand = find_first(
			ast,
			(node) => node.type === 'JSXAttribute' && node.shorthand === true,
		);
		assert_type(shorthand, 'JSXAttribute');
		const located = [
			shorthand,
			shorthand.name,
			as_type(shorthand.value, 'JSXExpressionContainer'),
			as_type(as_type(shorthand.value, 'JSXExpressionContainer').expression, 'Identifier'),
		];
		for (const node of located) {
			expect(node.loc?.start, `${node.type} start`).toEqual(
				acorn.getLineInfo(source, found(node.start)),
			);
			expect(node.loc?.end, `${node.type} end`).toEqual(acorn.getLineInfo(source, found(node.end)));
		}
	});

	it.each(LINE_TERMINATORS)(
		'keeps JSXText and the locations after it aligned across %s',
		(_name, newline) => {
			const first = 'a🚀' + newline + 'b';
			const second = 'c' + newline + 'd🚀';
			const element = '<div>' + first + '<span/>' + second + '</div>';
			for (const source of ['const view = ' + element + ';', 'function F() @{ ' + element + ' }']) {
				const program = parseModule(source, 'App.tsrx');
				expectLocations(source, program);
				const texts = allNodes(program)
					.filter((node) => node.type === 'JSXText')
					.map((node) => as_type(node, 'JSXText'));
				expect(texts.map((text) => text.raw)).toEqual([first, second]);
				expect(texts.map((text) => text.value)).toEqual(
					[first, second].map((value) => value.replace(/\r\n/g, '\n')),
				);
				for (const text of texts) {
					expect(source.slice(found(text.start), found(text.end))).toBe(text.raw);
				}
			}
		},
	);

	it.each([
		['U+2028', '\u2028'],
		['U+2029', '\u2029'],
	])('keeps %s in JSXText as text', (_name, newline) => {
		for (const value of [newline, 'a' + newline + 'b']) {
			const source = 'const view = <div>' + value + '</div>;';
			const text = findNode(source, 'JSXText');
			expect(text.value).toBe(value);
			expect(text.raw).toBe(value);
			expect(source.slice(text.start, text.end)).toBe(value);
			expect([text.start, text.end]).toEqual([18, 18 + value.length]);
			expectLocations(source, parseModule(source, 'App.tsrx'));
		}
	});

	it.each(LINE_TERMINATORS)(
		'keeps raw <style> content and the locations after it aligned across %s',
		(_name, newline) => {
			const content = '/*🚀' + newline + 'x*/' + newline + '.a { color: red }';
			for (const closed of [false, true]) {
				const source =
					'const view = <style>' + content + (closed ? '</style>; const after = 1;' : '');
				const program = parseModule(
					source,
					'App.tsrx',
					closed ? undefined : { loose: true, errors: [] },
				);
				expectLocations(source, program);
				const style = as_type(
					find_first(program, (node) => node.type === 'JSXStyleElement'),
					'JSXStyleElement',
				);
				expect(style.css).toBe(content);
				expect(style.children.map((child) => child.type)).toEqual(['StyleSheet']);
			}
		},
	);

	it.each(LINE_TERMINATORS)(
		'keeps raw <script> content and the locations after it aligned across %s',
		(_name, newline) => {
			const content = '🚀' + newline + 'x' + newline + 'y';
			for (const closed of [false, true]) {
				const source =
					'const view = <script>' + content + (closed ? '</script>; const after = 1;' : '');
				const program = parseModule(
					source,
					'App.tsrx',
					closed ? undefined : { loose: true, errors: [] },
				);
				expectLocations(source, program);
				const script = as_type(
					find_first(program, (node) => node.type === 'JSXElement'),
					'JSXElement',
				);
				expect(script.content).toBe(content);
				// A `<script>` element has no children: `content` is its only body.
				expect(script.children).toEqual([]);
			}
		},
	);

	// A comment in a shorthand attribute's braces is inside them, as in the
	// long form's `name={…}`: the braces end at the `}` (#592)
	it.each([
		['a block comment after the name', 'const a = <div {name /* c */} />;', 'trailing'],
		['a line comment after the name', 'const a = <div {name\n// c\n} x="1" />;', 'trailing'],
		['a block comment on its own line', 'const a = <div {name\n/* c */\n} x="1" />;', 'trailing'],
		['a block comment before the name', 'const a = <div {/* c */ name} />;', 'leading'],
	])('ends a shorthand attribute at its `}` with %s', (_label, source, side) => {
		const attribute = find_first(
			parseModule(source, 'App.tsrx', { collect: true, errors: [], comments: [] }),
			(node) => node.type === 'JSXAttribute' && node.shorthand === true,
		);
		assert_type(attribute, 'JSXAttribute');
		const container = as_type(attribute.value, 'JSXExpressionContainer');
		const expression = as_type(container.expression, 'Identifier');
		const open = source.indexOf('{');
		const close = source.indexOf('}') + 1;
		expect([attribute.start, attribute.end]).toEqual([open, close]);
		expect([container.start, container.end]).toEqual([open, close]);
		expect(source.slice(found(expression.start), found(expression.end))).toBe('name');
		const comments = side === 'trailing' ? expression.trailingComments : expression.leadingComments;
		expect(comments?.map((comment) => comment.value.trim())).toEqual(['c']);
		expect(container.trailingComments ?? []).toEqual([]);
	});

	it.each([
		['LF', '\n'],
		['CRLF', '\r\n'],
	])('keeps every node location aligned around multiline spread attributes (%s)', (_, eol) => {
		// A spread whose `...` is read from raw template text rewinds `pos` before
		// tokenizing the argument. The lexer line state must rewind with it,
		// otherwise the line breaks inside the spread are counted twice and every
		// node from the argument onward reports an inflated line.
		const source = [
			'function Demo(props, extra) @{',
			'\tconst id = props.id;',
			'\t<div {...',
			'\t\tprops',
			'\t} {...extra} {...merge(',
			'\t\tprops,',
			'\t\textra,',
			'\t)} id={id}>',
			'\t\t<span {...',
			'\t\t\textra',
			'\t\t} />',
			'\t</div>',
			'}',
		].join(eol);
		const ast = parseModule(source, 'App.tsrx');
		const total_lines = source.split(eol).length;

		for (const node of allNodes(ast)) {
			if (!node.loc || typeof node.start !== 'number') continue;
			expect(node.loc.start, `${node.type} start`).toEqual(
				acorn.getLineInfo(source, found(node.start)),
			);
			expect(node.loc.end, `${node.type} end`).toEqual(acorn.getLineInfo(source, found(node.end)));
			expect(node.loc.end.line).toBeLessThanOrEqual(total_lines);
		}

		const element = as_type(as_type(ast.body[0], 'FunctionDeclaration').body, 'JSXCodeBlock');
		const opening = as_type(codeBlock(element).render, 'JSXElement').openingElement;
		const [first, second, third, id] = opening.attributes;
		assert_type(first, 'JSXSpreadAttribute');
		assert_type(second, 'JSXSpreadAttribute');
		assert_type(third, 'JSXSpreadAttribute');
		assert_type(id, 'JSXAttribute');
		expect(source.slice(found(first.argument.start), found(first.argument.end))).toBe('props');
		expect(first.argument.loc?.start).toEqual({ line: 4, column: 2 });
		expect(first.argument.loc?.end).toEqual({ line: 4, column: 7 });
		expect(first.loc?.start).toEqual({ line: 3, column: 6 });
		expect(first.loc?.end).toEqual({ line: 5, column: 2 });
		expect(second.argument.loc?.start).toEqual({ line: 5, column: 7 });
		expect(third.argument.loc?.start).toEqual({ line: 5, column: 18 });
		expect(third.argument.loc?.end).toEqual({ line: 8, column: 2 });
		expect(id.loc?.start).toEqual({ line: 8, column: 4 });
		expect(id.loc?.end).toEqual({ line: 8, column: 11 });
	});

	it('keeps single-line spread attribute locations unchanged', () => {
		const source = 'function Demo(props) @{\n\t<div {...props} id={props.id} />\n}';
		const ast = parseModule(source, 'App.tsrx');
		const spread = find_first(ast, (node) => node.type === 'JSXSpreadAttribute');
		assert_type(spread, 'JSXSpreadAttribute');
		expect(spread.argument.start).toBe(source.indexOf('props}'));
		expect(spread.argument.loc?.start).toEqual({ line: 2, column: 10 });
		expect(spread.argument.loc?.end).toEqual({ line: 2, column: 15 });
		expect(spread.loc?.end).toEqual({ line: 2, column: 16 });
	});

	it.each([
		['a block comment', 'function Demo(props) @{\n\t<div {/* c */ ...props} id={props.id} />\n}'],
		[
			'a multiline block comment',
			'function Demo(props) @{\n\t<div {/* c\n\t*/ ...props} id={props.id} />\n}',
		],
		[
			'a line comment',
			'function Demo(props) @{\n\t<div {// c\n\t\t...props\n\t} id={props.id} />\n}',
		],
		['a non-ASCII space', 'function Demo(props) @{\n\t<div {\u00a0...props} id={props.id} />\n}'],
		[
			'a block comment in plain TSX',
			'function Demo(props) {\n\treturn <div {/* c */ ...props} id={props.id} />;\n}',
		],
	])('parses a spread attribute with %s before the ellipsis', (_, source) => {
		// Only ASCII whitespace is peeked past before deciding how to tokenize the
		// brace; comments and Unicode whitespace are left to acorn's `skipSpace`,
		// so the token after `{` must never be read as raw template text.
		const ast = parseModule(source, 'App.tsrx');
		const spread = find_first(ast, (node) => node.type === 'JSXSpreadAttribute');
		assert_type(spread, 'JSXSpreadAttribute');
		const argument_start = source.indexOf('...') + '...'.length;
		expect(spread.argument.start).toBe(argument_start);
		expect(spread.argument.end).toBe(argument_start + 'props'.length);
		expect(spread.argument.loc).toEqual({
			start: acorn.getLineInfo(source, argument_start),
			end: acorn.getLineInfo(source, argument_start + 'props'.length),
		});
		expect(spread.end).toBe(source.indexOf('}', argument_start) + 1);
		const id = find_first(
			ast,
			(node) =>
				node.type === 'JSXAttribute' &&
				/** @type {ESTreeJSX.JSXAttribute} */ (node).name.name === 'id',
		);
		assert_type(id, 'JSXAttribute');
		expect(id.loc?.start).toEqual(acorn.getLineInfo(source, found(id.start)));
		for (const node of allNodes(ast)) {
			if (!node.loc || typeof node.start !== 'number') continue;
			expect(node.loc.start, `${node.type} start`).toEqual(
				acorn.getLineInfo(source, found(node.start)),
			);
			expect(node.loc.end, `${node.type} end`).toEqual(acorn.getLineInfo(source, found(node.end)));
		}
	});

	it.each([
		['a block comment', 'function Demo(id) @{\n\t<div {/* c */ id} />\n}'],
		['a non-ASCII space', 'function Demo(id) @{\n\t<div {\u00a0id} />\n}'],
	])('parses a shorthand attribute with %s before the name', (_, source) => {
		const ast = parseModule(source, 'App.tsrx');
		const attribute = find_first(ast, (node) => node.type === 'JSXAttribute');
		assert_type(attribute, 'JSXAttribute');
		expect(attribute.shorthand).toBe(true);
		expect(attribute.name.name).toBe('id');
		expect(attribute.end).toBe(source.indexOf('id}') + 'id}'.length);
		expect(attribute.loc?.end).toEqual(acorn.getLineInfo(source, found(attribute.end)));
	});

	it('parses a code-only `@{ }` block (no render) as a function body', () => {
		const ast = parseModule(
			`function App() @{
				const a = 5;
				const b = 6;
			}`,
			'App.tsrx',
		);

		const block = as_type(ast.body[0], 'FunctionDeclaration').body;
		expect(ast.body[0].type).toBe('FunctionDeclaration');
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		expect(codeBlock(block).render).toBeNull();
	});

	it('reads the strings that start a `@{ }` function body as its directive prologue', () => {
		const ast = parseModule(
			`function App() @{
				'use strict';
				"use dom bindings";
				('parenthesized');
				'after the prologue';
				<div />
			}
			const Arrow = () => @{
				'use client';
				const a = 1;
				'after a statement';
				<div>{a}</div>
			};
			class A {
				render() @{
					'use x';
					<div />
				}
			}`,
			'App.tsrx',
		);
		/** @param {AST.Node | null | undefined} node */
		const directives = (node) =>
			codeBlock(node).body.map(
				(statement) => /** @type {{ directive?: string }} */ (statement).directive,
			);

		expect(directives(as_type(ast.body[0], 'FunctionDeclaration').body)).toEqual([
			'use strict',
			'use dom bindings',
			undefined,
			undefined,
		]);
		expect(
			directives(as_type(declaratorInit(ast.body[1]), 'ArrowFunctionExpression').body),
		).toEqual(['use client', undefined, undefined]);
		const method = as_type(ast.body[2], 'ClassDeclaration').body.body[0];
		expect(directives(as_type(method, 'MethodDefinition').value.body)).toEqual(['use x']);
	});

	it("reads no directive prologue in a `@{ }` block that isn't a function's body", () => {
		const ast = parseModule(
			`function App() {
				const value = @{
					'use a';
					<div />
				};
				return value;
			}`,
			'App.tsrx',
		);
		const body = blockBody(as_type(ast.body[0], 'FunctionDeclaration').body);
		const statement = codeBlock(declaratorInit(body[0])).body[0];

		expect(statement.type).toBe('ExpressionStatement');
		expect(/** @type {{ directive?: string }} */ (statement).directive).toBeUndefined();
	});

	it("rejects `'use strict'` in a `@{ }` function body with a parameter list that isn't simple", () => {
		for (const source of [
			`function App(a = 1) @{ 'use strict'; <div /> }`,
			`const App = ({ a }) => @{ 'use strict'; <div /> };`,
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				error_with(TS_ERRORS.USE_STRICT_NON_SIMPLE_PARAMETERS),
			);
		}
		expect(() =>
			parseModule(`function App(a: string) @{ 'use strict'; <div /> }`, 'App.tsrx'),
		).not.toThrow();
	});

	it('parses two sibling `@{ }` blocks as separate element children', () => {
		const returned = getReturned(`function App() {
			return <main>
				@{
					const foo = props.foo();
					<span>{foo}</span>
				}
				@{
					const bar = props.bar();
					<span>{bar}</span>
				}
			</main>;
		}`);

		expect(contentChildren(returned).map((child) => child.type)).toEqual([
			'JSXCodeBlock',
			'JSXCodeBlock',
		]);
		const [first, second] = contentChildren(returned);
		expect(codeBlock(first).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(first), 'JSXElement')).name).toBe('span');
		expect(codeBlock(second).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(openingName(as_type(codeBlockRender(second), 'JSXElement')).name).toBe('span');
	});

	it('parses two sibling `@if` directives as separate element children', () => {
		const returned = getReturned(`function App() {
			return <main>
				@if (props.foo()) {
					<span>{props.foo()}</span>
				}
				@if (props.bar()) {
					<span>{props.bar()}</span>
				}
			</main>;
		}`);

		const directives = node_children(returned).filter((child) => child.type === 'JSXIfExpression');
		expect(directives).toHaveLength(2);
		expect(
			as_type(
				as_type(as_type(directives[0].test, 'CallExpression').callee, 'MemberExpression').object,
				'Identifier',
			).name,
		).toBe('props');
		expect(
			as_type(
				as_type(as_type(directives[0].test, 'CallExpression').callee, 'MemberExpression').property,
				'Identifier',
			).name,
		).toBe('foo');
		expect(
			as_type(
				as_type(blockBody(directives[0].consequent)[0], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('span');
		expect(
			as_type(
				as_type(as_type(directives[1].test, 'CallExpression').callee, 'MemberExpression').property,
				'Identifier',
			).name,
		).toBe('bar');
		expect(
			as_type(
				as_type(blockBody(directives[1].consequent)[0], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('span');
	});

	it('reports an error for setup plus two render nodes in an `@if` body', () => {
		expect(() =>
			parseModule(
				`function App() {
					return <main>
						@if (props.foo()) {
							const a = 5;
							<span>{props.foo()} {a}</span>

							@if (props.bar()) {
								const b = 6;
								<span>{props.bar()} {b}</span>
							}
						}
					</main>;
				}`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT));
	});

	it('reports an error for a nested `@{ }` block following a render node', () => {
		expect(() =>
			parseModule(
				`function App() {
					return <main>
						@{
							const a = 5;
							<span>{a}</span>

							@{
								const b = 6;
								<span>{b}</span>
							}
						}
					</main>;
				}`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT));
	});

	it('parses a nested `@if` with its own setup when siblings are wrapped in a fragment', () => {
		const returned = getReturned(`function App() {
			return <main>
				@if (props.foo()) {
					const a = 5;
					<>
						<span>{props.foo()} {a}</span>
						@if (props.bar()) {
							const b = 6;
							<span>{props.bar()} {b}</span>
						}
					</>
				}
			</main>;
		}`);

		const outer = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		assert_found(outer);
		expect(blockBody(outer.consequent).map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'JSXFragment',
		]);
		const fragment = blockBody(outer.consequent).find(
			(child) => /** @type {AST.Node} */ (child).type === 'JSXFragment',
		);
		assert_found(fragment);
		expect(contentChildren(fragment).map((child) => child.type)).toEqual([
			'JSXElement',
			'JSXIfExpression',
		]);
		const inner = node_children(fragment).find((child) => child.type === 'JSXIfExpression');
		expect(blockBody(inner?.consequent).map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'JSXElement',
		]);
		expect(
			as_type(
				as_type(blockBody(inner?.consequent)[1], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('span');
	});

	it('reports an error for nested `@{ }` blocks directly inside a code block body', () => {
		expect(() =>
			parseModule(
				`function App() {
					return <main>@{
						const hey = 10;
						@{
							const foo = props.foo();
							<span>{foo} {hey}</span>
						}
						@{
							const bar = props.bar();
							<span>{bar} {hey}</span>
						}
					}</main>;
				}`,
				'App.tsrx',
			),
		).toThrow(error_with(TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT));
	});

	it('parses a single nested `@{ }` block as a code block render output', () => {
		const returned = getReturned(`function App() {
			return <main>@{
				const hey = 10;
				@{
					const foo = props.foo();
					<span>{foo} {hey}</span>
				}
			}</main>;
		}`);

		const block = child(returned, 0, 'JSXCodeBlock');
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXCodeBlock');
		expect(openingName(as_type(codeBlockRender(codeBlockRender(block)), 'JSXElement')).name).toBe(
			'span',
		);
	});

	it('reports the one-child violation recoverably in loose mode', () => {
		/** @type {CompileError[]} */
		const errors = [];
		const ast = parseModule(
			`function App() {
				return <main>@{
					const hey = 10;
					@{ const foo = props.foo(); <span>{foo} {hey}</span> }
					@{ const bar = props.bar(); <span>{bar} {hey}</span> }
				}</main>;
			}`,
			'App.tsrx',
			{ loose: true, errors },
		);

		// Non-fatal: parsing still produces an AST.
		assert_type(ast, 'Program');
		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT.code]);
	});

	it('parses nested `@{ }` blocks when wrapped in a fragment render output', () => {
		const returned = getReturned(`function App() {
			return <main>@{
				const hey = 10;
				<>
					@{
						const foo = props.foo();
						<span>{foo} {hey}</span>
					}
					@{
						const bar = props.bar();
						<span>{bar} {hey}</span>
					}
				</>
			}</main>;
		}`);

		const block = child(returned, 0, 'JSXCodeBlock');
		assert_type(block, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXFragment');
		expect(contentChildren(found(block.render)).map((child) => child.type)).toEqual([
			'JSXCodeBlock',
			'JSXCodeBlock',
		]);
		const [first, second] = contentChildren(found(block.render));
		expect(openingName(as_type(codeBlockRender(first), 'JSXElement')).name).toBe('span');
		expect(openingName(as_type(codeBlockRender(second), 'JSXElement')).name).toBe('span');
	});

	it('parses a code-only `@{ }` block (no render) as an element body', () => {
		const returned = getReturned(`function App() {
			return <div>@{
				const a = 5
				const b = 6
			}</div>;
		}`);

		expect(node_children(returned).map((child) => child.type)).toEqual(['JSXCodeBlock']);
		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		expect(codeBlock(block).render).toBeNull();
	});

	// The boundary between a block's setup section and its single render node hinges
	// on where the render node's `<` sits. A `<tag` that begins a new line (or follows
	// a statement separator that opens an expression position) starts the render
	// output; a `<` that merely continues a value on the same line stays a relational
	// operator. This keeps badly spaced comparisons such as `aaa <b` from being
	// mistaken for a `<b>` tag.
	it('starts the render node when a bare `<tag` begins a new line after a value', () => {
		const returned = getReturned(`function App() { return <div>@{
			const x = aaa
			<b>hi</b>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(declaratorInit(block.body[0]).type).toBe('Identifier');
		expect(codeBlockRender(block).type).toBe('JSXElement');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('b');
	});

	it('keeps a same-line `value < tag-like` as a comparison, with render on the next line', () => {
		const returned = getReturned(`function App() { return <div>@{
			const r = aaa < b
			<span>{r}</span>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('<');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('keeps a no-space same-line `aaa <b` as a comparison, not a `<b>` tag', () => {
		const returned = getReturned(`function App() { return <div>@{
			const r = aaa <b
			<span>{r}</span>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		const init = declaratorInit(block.body[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('<');
		expect(as_type(init.left, 'Identifier').name).toBe('aaa');
		expect(as_type(init.right, 'Identifier').name).toBe('b');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('treats a trailing `aaa <b` with no following node as a comparison, never a render node', () => {
		const returned = getReturned(`function App() { return <div>@{
			const r = aaa <b
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).render).toBeNull();
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(as_type(declaratorInit(block.body[0]), 'BinaryExpression').operator).toBe('<');
	});

	it('still starts the render node when a `<tag` follows a `;` on the same line', () => {
		const returned = getReturned(`function App() { return <div>@{
			const a = 5; <span/>
		}</div>; }`);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('parses a one-line `@{ }` block whose render follows the setup `;` (fragment)', () => {
		const returned = getReturned(
			`function App() { return <div>@{ const foo = 123; <>{foo}</> }</div>; }`,
		);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(as_type(declaratorInit(block.body[0]), 'Literal').value).toBe(123);
		expect(codeBlockRender(block).type).toBe('JSXFragment');
		expect(node_children(codeBlockRender(block)).map((child) => child.type)).toEqual([
			'JSXExpressionContainer',
		]);
	});

	it('parses a one-line `@{ }` block whose render follows the setup `;` (element)', () => {
		const returned = getReturned(
			`function App() { return <div>@{ const foo = 123; <span>{foo}</span> }</div>; }`,
		);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXElement');
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('parses a one-line `@{ }` block with multiple `;`-separated setup statements before the render', () => {
		const returned = getReturned(
			`function App() { return <div>@{ const a = 1; const b = 2; <span>{a}{b}</span> }</div>; }`,
		);

		const block = child(returned, 0, 'JSXCodeBlock');
		expect(codeBlock(block).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'VariableDeclaration',
		]);
		expect(openingName(as_type(codeBlockRender(block), 'JSXElement')).name).toBe('span');
	});

	it('parses a one-line `@{ }` block returned directly', () => {
		const ast = parseModule(
			`function App() { return @{ const foo = 123; <>{foo}</> }; }`,
			'App.tsrx',
		);
		const statement = functionBody(ast)[0];

		assert_type(statement, 'ReturnStatement');
		expect(statement.argument?.type).toBe('JSXCodeBlock');
		expect(codeBlock(statement.argument).body.map((child) => child.type)).toEqual([
			'VariableDeclaration',
		]);
		expect(codeBlockRender(statement.argument).type).toBe('JSXFragment');
	});

	it('applies the setup-to-render `<` disambiguation inside an `@if` consequent', () => {
		const returned = getReturned(`function App() { return <div>
			@if (ready) {
				const r = aaa <b
				<span>{r}</span>
			}
		</div>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXIfExpression');
		expect(blockBody(directive?.consequent).map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'JSXElement',
		]);
		const init = declaratorInit(blockBody(directive?.consequent)[0]);
		assert_type(init, 'BinaryExpression');
		expect(init.operator).toBe('<');
		expect(
			as_type(
				as_type(blockBody(directive?.consequent)[1], 'JSXElement').openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('span');
	});

	it('applies the setup-to-render `<` disambiguation inside an `@for` body', () => {
		const returned = getReturned(`function App() { return <ul>
			@for (const item of items) {
				const r = item <count
				<li>{r}</li>
			}
		</ul>; }`);

		const directive = node_children(returned).find((child) => child.type === 'JSXForExpression');
		expect(blockBody(directive?.body).map((child) => child.type)).toEqual([
			'VariableDeclaration',
			'JSXElement',
		]);
		expect(as_type(declaratorInit(directive?.body.body[0]), 'BinaryExpression').operator).toBe('<');
		expect(
			as_type(as_type(directive?.body.body[1], 'JSXElement').openingElement.name, 'JSXIdentifier')
				.name,
		).toBe('li');
	});

	// U+2028 and U+2029 end a line, as LF and CR do, so markup on the line
	// after the setup is the render node.
	it.each(LINE_TERMINATORS)(
		'splits setup and render on lines that end with %s',
		(_name, newline) => {
			for (const setup of [
				"const a = '🚀'",
				"const a = '🚀';",
				"const a = '🚀' // comment",
				"const a = '🚀' /* comment */",
				'a()',
			]) {
				for (const tag of ['<div/>', '<{Tag}/>']) {
					const source = 'function F() @{' + newline + setup + newline + '  ' + tag + newline + '}';
					const block = findNode(source, 'JSXCodeBlock');
					expect(block.body).toHaveLength(1);
					const render = codeBlockRender(block);
					expect(render.type).toBe('JSXElement');
					expect([render.start, render.end]).toEqual([
						source.indexOf(tag),
						source.indexOf(tag) + tag.length,
					]);
					expect(render.loc?.start).toMatchObject({ line: 3, column: 2 });
				}
			}
		},
	);

	it.each([
		['U+2028', '\u2028'],
		['U+2029', '\u2029'],
	])('reads literals and a `<` across a %s line break as TypeScript does', (_name, newline) => {
		const value = 'x' + newline + 'y';
		const literal = findNode("const a = '" + value + "';", 'Literal');
		expect(literal.value).toBe(value);
		const template = findNode('const a = `' + value + '`;', 'TemplateLiteral');
		expect(template.quasis[0].value.raw).toBe(value);
		const comparison = findNode('const a = 1' + newline + '< 2;', 'BinaryExpression');
		expect(comparison.operator).toBe('<');
		expect(() => parseModule('const a = (' + newline + '<div/>);', 'App.tsrx')).not.toThrow();
		expect(() => parseModule('const a = f<' + newline + 'T>();', 'App.tsrx')).not.toThrow();
	});

	// The render node of a one-line block can be an `@if`/`@for`/`@switch`/`@try`
	// directive, not just a `<tag`. Directive bodies are implicit statement
	// containers, so they must use `{ }`.
	it('rejects a braceless `@if` render after the setup `;`', () => {
		expect(() =>
			getReturned(`function App() { return @{ const foo = 123; @if (foo) <div>{foo}</div> }; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED));
	});

	it('rejects a braceless `@if` render whose consequent begins on the next line', () => {
		expect(() =>
			getReturned(`function App() { return @{ const foo = 123; @if (foo)
				<div>{foo}</div> }; }`),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED));
	});

	it('parses a braced `@if` render after the setup `;` on the same line', () => {
		const block = getReturnedCodeBlock(
			`function App() { return @{ const foo = 123; @if (foo) { <div>{foo}</div> } }; }`,
		);

		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXIfExpression');
		expect(as_type(codeBlockRender(block), 'JSXIfExpression').consequent.type).toBe(
			'BlockStatement',
		);
		expect(
			blockBody(as_type(codeBlockRender(block), 'JSXIfExpression').consequent).map(
				(child) => child.type,
			),
		).toEqual(['JSXElement']);
		expect(
			as_type(
				as_type(
					blockBody(as_type(codeBlockRender(block), 'JSXIfExpression').consequent)[0],
					'JSXElement',
				).openingElement.name,
				'JSXIdentifier',
			).name,
		).toBe('div');
	});

	it('parses a braced `@if` render whose body begins on the next line', () => {
		const block = getReturnedCodeBlock(`function App() { return @{ const foo = 123; @if (foo) {
			<div>{foo}</div>} }; }`);

		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXIfExpression');
		expect(
			blockBody(as_type(codeBlockRender(block), 'JSXIfExpression').consequent).map(
				(child) => child.type,
			),
		).toEqual(['JSXElement']);
	});

	it('parses a braced `@for` render after the setup `;` on the same line', () => {
		const block = getReturnedCodeBlock(
			`function App() { return @{ const xs = [1, 2]; @for (const x of xs) { <li>{x}</li> } }; }`,
		);

		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXForExpression');
		const loop = as_type(codeBlockRender(block), 'JSXForExpression');
		expect(blockBody(loop.body).map((child) => child.type)).toEqual(['JSXElement']);
		expect(openingName(as_type(blockBody(loop.body)[0], 'JSXElement')).name).toBe('li');
	});

	it('rejects a braceless `@for` render after the setup `;`', () => {
		expect(() =>
			getReturned(
				`function App() { return @{ const xs = [1, 2]; @for (const x of xs) <li>{x}</li> }; }`,
			),
		).toThrow(error_with(TSRX_ERRORS.DIRECTIVE_BODY_EXPECTED));
	});

	it('rejects a braceless `@try` render after the setup `;`', () => {
		expect(() =>
			getReturned(
				`function App() { return @{ const foo = 123; @try <div>{foo}</div> catch (e) { <span /> } }; }`,
			),
		).toThrow(error_with('TS1359', '1:45'));
	});

	it('allows and ignores a trailing `;` after a render node', () => {
		const block = getReturnedCodeBlock(
			`function App() { return @{ const foo = 123; @if (foo) { <div>{foo}</div> }; }; }`,
		);

		// The stray `;` is a meaningless empty statement; it is skipped rather than
		// captured as a body statement, so the render node still parses cleanly.
		expect(codeBlock(block).body.map((child) => child.type)).toEqual(['VariableDeclaration']);
		expect(codeBlockRender(block).type).toBe('JSXIfExpression');
	});

	it('allows and ignores a trailing `;` after a fragment render node', () => {
		const block = getReturnedCodeBlock(`function App() { return @{ <><div>{'hi'}</div></>; }; }`);

		expect(block.body).toEqual([]);
		expect(codeBlockRender(block).type).toBe('JSXFragment');
	});
});

// A dynamic tag expression is an identifier, a member access, or a string
// literal (#737). Any other expression parses, and is reported at the part that
// isn't one of those: thrown in a strict parse, recorded when collecting.
describe('dynamic tag expression rule (#737)', () => {
	const modes = [
		undefined,
		{ collect: true },
		{ collect: true, preserveParens: true },
		{ loose: true },
	];

	/** @type {Array<[string, string]>} Each tag expression, and the part reported. */
	const reported = [
		['c ? A : B', 'c ? A : B'],
		['c ? Child : null', 'c ? Child : null'],
		["props.as ?? 'div'", "props.as ?? 'div'"],
		['a || b', 'a || b'],
		['c && Tag', 'c && Tag'],
		['(tag)', '(tag)'],
		['((tag) /* c */)', '((tag) /* c */)'],
		['tag as any', 'tag as any'],
		['tag satisfies Tag', 'tag satisfies Tag'],
		['tag!', 'tag!'],
		['(a).b', '(a)'],
		['a!.b', 'a!'],
		['props?.as', 'props?.as'],
		['registry[getName()]', 'getName()'],
		['registry[(name)]', '(name)'],
		['registry[`a`]', '`a`'],
		['items[-1]', '-1'],
		['items[0n]', '0n'],
		['getTag().x', 'getTag()'],
		['({ tag }).tag', '({ tag })'],
		['[Tag][0]', '[Tag]'],
		['import.meta.tag', 'import.meta'],
		['this', 'this'],
		['null', 'null'],
		['undefined', 'undefined'],
		['true', 'true'],
		['1', '1'],
		['{}', '{}'],
		['[]', '[]'],
		['/div/', '/div/'],
		['() => <b>x</b>', '() => <b>x</b>'],
		['function () {}', 'function () {}'],
		['class {}', 'class {}'],
		['<b>x</b>', '<b>x</b>'],
		['<>x</>', '<>x</>'],
		["c ? () => <b>x</b> : 'i'", "c ? () => <b>x</b> : 'i'"],
		['c || <b>x</b>', 'c || <b>x</b>'],
		['getTag()', 'getTag()'],
		['condition ? tagName() : Tag', 'condition ? tagName() : Tag'],
		['new TagName()', 'new TagName()'],
		['[...tags][0]', '[...tags]'],
		["'h' + level", "'h' + level"],
		['`div`', '`div`'],
		['`d${kind}`', '`d${kind}`'],
		['tag`div`', 'tag`div`'],
		['Tag = A', 'Tag = A'],
		['a, Tag', 'a, Tag'],
		['!tag', '!tag'],
		['await tag', 'await tag'],
	];

	it.each(reported)('reports <{%s} /> at %s', async (tag, part) => {
		const prefix = 'export async function App() @{\n\t<{';
		const source = `${prefix}${tag}} />\n}`;
		const start = prefix.length + tag.indexOf(part);
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		const [strict, ...collected] = outcomes;
		expect(strict).toEqual(thrown(TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION, start));
		for (const [index, outcome] of collected.entries()) {
			const label = JSON.stringify(modes[index + 1]);
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors, label).toEqual([
				{ code: TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code, pos: start, end: start + part.length },
			]);
			const element = /** @type {AST.Node} */ (
				find_first(
					outcome.ast,
					(node) =>
						node.type === 'JSXElement' &&
						/** @type {AST.TSRXJSXElement} */ (node).isDynamic === true,
				)
			);
			expect(element, label).toBeDefined();
		}
	});

	it('records the error in `collect` mode and parses the rest of the file', async () => {
		const source = `export function App({ c, A, B }) @{
	<main>
		<{c ? A : B}>
			<p>{c}</p>
		</{c ? A : B}>
		<{getTag()} />
		<{Tag} />
	</main>
}

export const after = <{props?.as}>x</{props?.as}>;

export function Later() @{
	<p>later</p>
}`;
		const outcomes = await parse_in_worker_with_ast(
			[{ collect: true }, { loose: true }].map((options) => ({ source, options })),
		);

		for (const outcome of outcomes) {
			if (!outcome.ok) throw new Error(outcome.message);
			// Once per element: the closing tag repeats the expression.
			expect(outcome.errors?.map(({ code, pos, end }) => [code, source.slice(pos, end)])).toEqual([
				[TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code, 'c ? A : B'],
				[TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code, 'getTag()'],
				[TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code, 'props?.as'],
			]);
			expect(outcome.ast.body.map((node) => node.type)).toEqual([
				'ExportNamedDeclaration',
				'ExportNamedDeclaration',
				'ExportNamedDeclaration',
			]);
			const main = /** @type {AST.Node} */ (
				find_first(
					outcome.ast,
					(node) =>
						node.type === 'JSXElement' &&
						/** @type {{ name?: string }} */ (
							/** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name
						).name === 'main',
				)
			);
			expect(
				node_children(main)
					.filter((node) => node.type !== 'JSXText')
					.map((node) => source.slice(node.start, node.end).split('\n')[0]),
			).toEqual(['<{c ? A : B}>', '<{getTag()} />', '<{Tag} />']);
		}
	});

	it('reports a dynamic tag in a dynamic tag once for each element', async () => {
		const source = 'const x = <{c ? <{d ? X : Y} /> : B} />;';
		const [outcome] = await parse_in_worker_with_ast([{ source, options: { collect: true } }]);

		if (!outcome.ok) throw new Error(outcome.message);
		expect(outcome.errors?.map(({ pos, end }) => source.slice(pos, end))).toEqual([
			'd ? X : Y',
			'c ? <{d ? X : Y} /> : B',
		]);
	});

	it.each([
		['const x = <{...a} />;', 11],
		['const x = <{} />;', 12],
		['const x = <{/* c */} />;', 12],
	])('rejects %s in every mode, which is no expression', async (source, pos) => {
		const outcomes = await parse_in_worker(modes.map((options) => ({ source, options })));

		for (const outcome of outcomes) {
			expect(outcome).toEqual(thrown(TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION, pos));
		}
	});

	// TSX takes type arguments after a tag name (`<List<Item> />`). After a
	// dynamic tag they would type the helper the tag lowers to, not the tag, so
	// they parse and are reported (#1243).
	it.each([
		['export function App() @{\n\t<{Tag}<T> />\n}', '<T>'],
		['export function App() @{\n\t<{props.as}<Item> a={1}>x</{props.as}>\n}', '<Item>'],
		['export function App() @{\n\t<{Tag} <Array<T>> />\n}', '<Array<T>>'],
		['const a = <{Tag}<T> />;', '<T>'],
		["const a = <{'div'}<T>>x</{'div'}>;", '<T>'],
	])('reports the type arguments of %j', async (source, part) => {
		const start = source.indexOf(part);
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		const [strict, ...collected] = outcomes;
		expect(strict).toEqual(thrown(TSRX_ERRORS.DYNAMIC_TAG_TYPE_ARGUMENTS, start));
		for (const [index, outcome] of collected.entries()) {
			const label = JSON.stringify(modes[index + 1]);
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors, label).toEqual([
				{ code: TSRX_ERRORS.DYNAMIC_TAG_TYPE_ARGUMENTS.code, pos: start, end: start + part.length },
			]);
			const element = /** @type {AST.TSRXJSXElement} */ (
				find_first(
					outcome.ast,
					(node) =>
						node.type === 'JSXElement' &&
						/** @type {AST.TSRXJSXElement} */ (node).isDynamic === true,
				)
			);
			const type_arguments = /** @type {AST.Node} */ (
				/** @type {any} */ (element.openingElement).typeArguments
			);
			expect(source.slice(type_arguments.start, type_arguments.end), label).toBe(part);
		}
	});
});

describe('division and private fields in template JS positions', () => {
	// `/` and `#` in template TEXT are literal characters, which the tokenizer
	// special-cases. That special case must not swallow the JS positions that sit
	// under a template element on the node path: expression containers (attribute
	// and child) and control-flow directive headers, where `/` is division and
	// `#` is a private-field access.

	it('parses `/` as division in a NESTED element attribute expression', () => {
		const rect = findElement(
			`function App(p) { return @{ <g id={p.id}><rect x={p.left - p.dotSize / 2} /></g> }; }`,
			'rect',
		);
		const x = attributeExpression(rect.openingElement.attributes[0]);
		assert_type(x, 'BinaryExpression');
		expect(x.operator).toBe('-');
		expect(x.right.type).toBe('BinaryExpression');
		expect(as_type(x.right, 'BinaryExpression').operator).toBe('/');
	});

	it('parses `/` as division in a child expression container', () => {
		const g = findElement(`function App(p) { return @{ <g>{p.a / 2}</g> }; }`, 'g');
		const expr = as_type(
			found(node_children(g).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		).expression;
		assert_type(expr, 'BinaryExpression');
		expect(expr.operator).toBe('/');
	});

	it('parses `#` as a private-field access in a child expression container', () => {
		const g = findElement(`class C { #x = 1; m() { return @{ <g>{this.#x}</g> }; } }`, 'g');
		const expr = as_type(
			found(node_children(g).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		).expression;
		assert_type(expr, 'MemberExpression');
		expect(expr.property.type).toBe('PrivateIdentifier');
		expect(as_type(expr.property, 'PrivateIdentifier').name).toBe('x');
	});

	it('parses `/` as division in a directive header nested inside an element', () => {
		const node = findNode(
			`function App(p) { return @{ <g>@if (p.a / 2 > 1) { <rect /> }</g> }; }`,
			'JSXIfExpression',
		);
		expect(node.test.type).toBe('BinaryExpression');
		expect(as_type(node.test, 'BinaryExpression').operator).toBe('>');
		expect(as_type(node.test, 'BinaryExpression').left.type).toBe('BinaryExpression');
		expect(as_type(as_type(node.test, 'BinaryExpression').left, 'BinaryExpression').operator).toBe(
			'/',
		);
	});

	it('parses a regex literal inside a nested element attribute expression', () => {
		const rect = findElement(
			`function App(p) { return @{ <g><rect x={String(p.a).replace(/x/g, String(2 / p.b))} /></g> }; }`,
			'rect',
		);
		const x = attributeExpression(rect.openingElement.attributes[0]);
		assert_type(x, 'CallExpression');
		expect(x.arguments[0].type).toBe('Literal');
		expect(regexLiteral(x.arguments[0])).toEqual({ pattern: 'x', flags: 'g' });
	});

	it('still reads a literal `/` and `#` in template text as text', () => {
		const div = findElement(
			`function App(p) { return @{ <div>5/2 #tag {p.a}/{p.b}</div> }; }`,
			'div',
		);
		const text = div.children
			.filter((c) => c.type === 'JSXText')
			.map((c) => c.value)
			.join('|');
		expect(text).toContain('5/2 #tag ');
		expect(text).toContain('/');
	});
});

describe('raw-text <style> elements', () => {
	// A closing tag can have whitespace before its `>` in JSX, as `</script >`
	// ends a script (#793).
	it('ends the body at `</style`, optional whitespace, and `>`', async () => {
		const closings = ['</style>', '</style >', '</style\n\t\t>', '</style\t\f\r >'];
		const sources = closings.map(
			(closing) => `export function App() @{
	<>
		<style>.a { color: red; }${closing}
		<div class="a" />
	</>
}`,
		);
		const outcomes = await parse_in_worker_with_ast(sources.map((source) => ({ source })));

		for (const [index, outcome] of outcomes.entries()) {
			const closing = closings[index];
			if (!outcome.ok) throw new Error(`${JSON.stringify(closing)} threw ${outcome.message}`);
			const style = /** @type {AST.JSXStyleElement & AST.NodeWithLocation} */ (
				find_first(outcome.ast, (node) => node.type === 'JSXStyleElement')
			);
			const closing_element = /** @type {AST.NodeWithLocation} */ (
				/** @type {unknown} */ (style.closingElement)
			);
			expect(sources[index].slice(closing_element.start, closing_element.end)).toBe(closing);
			expect(
				find_first(outcome.ast, (node) => node.type === 'JSXElement'),
				closing,
			).toMatchObject({ openingElement: { name: { name: 'div' } } });
		}
	});
});

// A CSS syntax error is TSRX3013 at the CSS that fails: where the CSS parser
// stopped (#1306).
describe('a CSS syntax error in a <style> body', () => {
	/** @type {Array<[label: string, source: string, at: string, message: string, rules: number]>} */
	const cases = [
		[
			'a stray `}`',
			'export function App() @{\n\t<div>\n\t\t<style>\n\t\t\t.a { color: red; }\n\t\t\t}\n\t\t</style>\n\t\t<p>x</p>\n\t</div>\n}\n',
			'\t\t\t}\n',
			'Expected identifier',
			1,
		],
		[
			'a missing `}`',
			'export function App() @{\n\t<div>\n\t\t<style>\n\t\t\t.a { color: red;\n\t\t</style>\n\t\t<p>x</p>\n\t</div>\n}\n',
			'\n\t\t</style>',
			'Expected }',
			0,
		],
		[
			'a stray `}` outside a template',
			'export const a = <style>.a { color: red; } }</style>;\n',
			'}</style>',
			'Expected identifier',
			1,
		],
	];
	/** @param {string} source @param {string} at */
	const offset_of = (source, at) => source.indexOf(at) + at.search(/[^\t]/);

	it.each(cases)('throws %s at its place, collecting too', (_label, source, at, message) => {
		const pos = offset_of(source, at);
		for (const options of [{}, { collect: true }]) {
			expect(() => parseModule(source, 'App.tsrx', options)).toThrow(
				expect.objectContaining({
					code: DIAGNOSTIC_CODES.CSS_SYNTAX,
					pos,
					loc: expect.objectContaining(
						/** @type {{ line: number, column: number }} */ (acorn.getLineInfo(source, pos)),
					),
					message: `${message} (${line_column(source, pos)})`,
				}),
			);
		}
	});

	// The editor's parse reports it and keeps the rules before it.
	it.each(cases)('records %s in a loose parse', (_label, source, at, message, rules) => {
		const pos = offset_of(source, at);
		/** @type {import('../../types/index').CompileError[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', {
			loose: true,
			errors: /** @type {any} */ (errors),
		});

		expect(errors).toEqual([
			expect.objectContaining({ code: DIAGNOSTIC_CODES.CSS_SYNTAX, message, pos, end: pos + 1 }),
		]);
		const style = /** @type {AST.JSXStyleElement} */ (
			find_first(ast, (node) => node.type === 'JSXStyleElement')
		);
		expect(style.children[0].children.map((rule) => rule.type)).toEqual(Array(rules).fill('Rule'));
	});

	// Its body is still being typed, so its TSRX1001 is enough.
	it('records only TSRX1001 for an unclosed <style> in a loose parse', () => {
		const source =
			'export function App() @{\n\t<div>\n\t\t<style>.a {\n\t\t<p>x</p>\n\t</div>\n}\n';
		/** @type {import('../../types/index').CompileError[]} */
		const errors = [];
		parseModule(source, 'App.tsrx', { loose: true, errors: /** @type {any} */ (errors) });

		expect(errors.map((error) => error.code)).toEqual([TSRX_ERRORS.UNCLOSED_TAG('style').code]);
	});
});

describe("a closing tag that doesn't match the open element", () => {
	it("names a fragment's closing tag `</>` in the mismatch it reports (#712)", () => {
		for (const source of [
			'const a = <b>x</>;',
			'export function App() @{\n\t<div><b>x</></div>\n}',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				"Expected closing tag to match opening tag. Expected '</b>' but found '</>'",
			);
		}
	});
});

describe('raw-text <script> elements', () => {
	it('captures the body verbatim as `content`, with no children', () => {
		const script = findElement(
			`function App() @{ <head><script>const x = 1; foo();</script></head> }`,
			'script',
		);
		assert_type(script, 'JSXElement');
		expect(script.content).toBe('const x = 1; foo();');
		// `content` is the only body: a JSXText child would be read with JSX
		// text's rules, which join its lines and decode its references (#708).
		expect(script.children).toEqual([]);
	});

	// The body is raw text, in templates and in plain JSX: no comments, no
	// character references, no `{…}` expressions, and its line breaks stay.
	it('reads comments, character references, and braces in the body as text', async () => {
		const body = `
	// c
	{code}
	/* d */ x = "&amp;" < 1;
`;
		const sources = [
			`export function App() @{
	<div><script>${body}</script></div>
}`,
			`export function App() {
	return <div><script>${body}</script></div>;
}`,
			`export const s = <script>${body}</script>;`,
		];
		const outcomes = await parse_in_worker_with_ast(
			sources.map((source) => ({ source, options: { collect: true } })),
		);

		for (const [index, outcome] of outcomes.entries()) {
			if (!outcome.ok) throw new Error(`${sources[index]} threw ${outcome.message}`);
			const script = /** @type {AST.TSRXJSXElement | undefined} */ (
				find_first(
					outcome.ast,
					(node) =>
						node.type === 'JSXElement' &&
						/** @type {AST.TSRXJSXElement} */ (node).openingElement.name.type === 'JSXIdentifier' &&
						/** @type {ESTreeJSX.JSXIdentifier} */ (
							/** @type {AST.TSRXJSXElement} */ (node).openingElement.name
						).name === 'script',
				)
			);
			expect(script?.content, sources[index]).toBe(body);
			expect(script?.children, sources[index]).toEqual([]);
			expect(outcome.errors, sources[index]).toEqual([]);
			// The comments in the body are text, attached to no node.
			const commented = find_first(outcome.ast, (node) =>
				['leadingComments', 'trailingComments', 'innerComments'].some(
					(key) =>
						/** @type {Record<string, unknown[] | undefined>} */ (/** @type {unknown} */ (node))[
							key
						]?.length,
				),
			);
			expect(commented, sources[index]).toBeUndefined();
		}
	});

	// HTML ends a script at `</script`, optional whitespace, and `>`, and at any
	// other `</script`, in any letter case, too. So a body ends at the first,
	// and every other `</script` is an error.
	it('ends the body where HTML does', async () => {
		/** @type {Array<[string, string]>} */
		const closings = [
			['</script>', 'a = 1;'],
			['</script >', 'a = 1;'],
			['</script\n\t>', 'a = 1;'],
			['</script\t\f\r >', 'a = 1;'],
		];
		const sources = closings.map(
			([closing]) => `export function App() @{
	<div><script>a = 1;${closing}</div>
}`,
		);
		const outcomes = await parse_in_worker_with_ast(sources.map((source) => ({ source })));

		for (const [index, outcome] of outcomes.entries()) {
			const [closing, content] = closings[index];
			if (!outcome.ok) throw new Error(`${JSON.stringify(closing)} threw ${outcome.message}`);
			const script = /** @type {AST.TSRXJSXElement} */ (
				find_first(
					outcome.ast,
					(node) => node.type === 'JSXElement' && node !== null && 'content' in node,
				)
			);
			expect(script.content).toBe(content);
			const source = sources[index];
			const closing_element = /** @type {AST.NodeWithLocation} */ (
				/** @type {unknown} */ (script.closingElement)
			);
			expect(source.slice(closing_element.start, closing_element.end)).toBe(closing);
			expect(source.slice(/** @type {AST.NodeWithLocation} */ (script).end - 1)).toMatch(/^>/);
		}
	});

	it('reports every other `</script` in the body, in any letter case', async () => {
		/** @type {Array<[string, string]>} */
		const cases = [
			['a = 1;</SCRIPT>b = 2;', '</SCRIPT'],
			['a = 1;</Script >b = 2;', '</Script'],
			['a = 1;</script/>b = 2;', '</script'],
			['a = 1;</script foo>b = 2;', '</script'],
			['s = "</scripts>";', '</script'],
		];
		const sources = cases.map(
			([body]) => `export function App() @{
	<script>${body}</script>
}`,
		);
		const collected = await parse_in_worker_with_ast(
			sources.map((source) => ({ source, options: { collect: true } })),
		);
		const strict = await parse_in_worker(sources.map((source) => ({ source })));

		for (const [index, [body, written]] of cases.entries()) {
			const pos = sources[index].indexOf(written, sources[index].indexOf('a = 1;') - 10);
			const outcome = collected[index];
			if (!outcome.ok) throw new Error(`${body} threw ${outcome.message}`);
			expect(outcome.errors, body).toEqual([
				{ code: TSRX_ERRORS.SCRIPT_END_TAG_IN_BODY.code, pos, end: pos + 8 },
			]);
			const script = /** @type {AST.TSRXJSXElement} */ (
				find_first(outcome.ast, (node) => node.type === 'JSXElement' && 'content' in node)
			);
			expect(script.content, body).toBe(body);
			expect(strict[index], body).toEqual(thrown(TSRX_ERRORS.SCRIPT_END_TAG_IN_BODY, pos));
		}
	});

	it('reads `<\\/script` in the body as text', () => {
		const script = findElement(
			`function App() @{ <script>const tag = "<\\/script>";</script> }`,
			'script',
		);
		expect(script.content).toBe('const tag = "<\\/script>";');
	});

	it('reads JS with markup-significant characters (`<`, `{`, `}`) that would otherwise break parsing', () => {
		const script = findElement(
			`function App() @{ <head><script>if (a < b) { arr.map(x => x < 2); }</script></head> }`,
			'script',
		);
		expect(script.content).toBe('if (a < b) { arr.map(x => x < 2); }');
	});

	it('preserves TypeScript syntax and the `type` attribute', () => {
		const script = findElement(
			`function App() @{ <head><script type="text/typescript">const n: number = 1;</script></head> }`,
			'script',
		);
		expect(script.content).toBe('const n: number = 1;');
		const typeAttr = script.openingElement.attributes.find(
			(a) => as_type(a, 'JSXAttribute').name?.name === 'type',
		);
		expect(as_type(found(as_type(found(typeAttr), 'JSXAttribute').value), 'Literal').value).toBe(
			'text/typescript',
		);
	});

	it('exposes body offsets that match `content` (opening tag end -> closing tag start)', () => {
		const source = `function App() @{ <head><script>const y = 2;</script></head> }`;
		const script = findElement(source, 'script');
		const start = script.openingElement.end;
		const end = script.closingElement?.start;
		expect(source.slice(start, end)).toBe(script.content);
	});

	it('leaves self-closing `<script src=... />` as an ordinary element with no raw content', () => {
		const script = findElement(`function App() @{ <head><script src={url} /></head> }`, 'script');
		expect(script.openingElement.selfClosing).toBe(true);
		expect(script.content).toBeUndefined();
	});

	it('keeps a multi-line body verbatim including newlines', () => {
		const script = findElement(
			`function App() @{ <head><script>\nconst a = 1;\nconst b = a < 2;\n</script></head> }`,
			'script',
		);
		expect(script.content).toBe('\nconst a = 1;\nconst b = a < 2;\n');
	});
});

describe('acorn-typescript ≥1.0.11 constructs parse through the TSRX parser', () => {
	// Pins for upstream fixes the tsrx parser inherits (the plugin overrides
	// parseForStatement for indexed for-of, but paren/expression parsing is
	// inherited, so these verify the fixes actually reach us).

	it('allows the `in` operator inside a parenthesized `for` initializer', () => {
		const ast = parseModule(`for ((('a' in {}) ? 1 : 2);;) break;`, 'App.ts');
		const [statement] = ast.body;
		assert_type(statement, 'ForStatement');
		expect(statement.init?.type).toBe('ConditionalExpression');
	});

	it('allows a const initializer in an ambient context', () => {
		const ast = parseModule(`declare const VERSION = '1.0';`, 'App.ts');
		const [statement] = ast.body;
		assert_type(statement, 'VariableDeclaration');
		expect(statement.declare).toBe(true);
		expect(as_type(declaratorInit(statement), 'Literal').value).toBe('1.0');
	});

	it('collects each comment exactly once', () => {
		/** @type {AST.CommentWithLocation[]} */
		const comments = [];
		parseModule(
			`// leading
interface Point {
	// inside
	x: number;
}
const p: Point = { x: 1 }; // trailing`,
			'App.ts',
			{ collect: true, comments },
		);
		const starts = comments.map((comment) => comment.start);
		expect(new Set(starts).size).toBe(starts.length);
		expect(comments.length).toBe(3);
	});

	it('attaches parameter comments according to their parser locations', () => {
		const ast = parseModule(
			`function f(
	a /* a */,
	b,
	/* before c */ c /* c */
) {}`,
			'App.ts',
		);
		const [declaration] = ast.body;
		assert_type(declaration, 'FunctionDeclaration');
		const [a, b, c] = declaration.params;

		expect(a.trailingComments?.map((comment) => comment.value)).toEqual([' a ']);
		expect(b.leadingComments).toBeUndefined();
		expect(b.trailingComments).toBeUndefined();
		expect(c.leadingComments?.map((comment) => comment.value)).toEqual([' before c ']);
		expect(c.trailingComments?.map((comment) => comment.value)).toEqual([' c ']);
	});
});

// The import attributes of an import type go on `options`, as acorn's
// `ImportExpression` and typescript-estree store them, and as
// sveltejs/acorn-typescript#110 does upstream (#422).
describe('import attributes in import types', () => {
	/** @type {Array<[string, () => ParseOptions | undefined]>} */
	const option_sets = [
		['without options', () => undefined],
		[
			'with the formatter options',
			() => ({ collect: true, errors: [], comments: [], preserveParens: true }),
		],
		['in loose mode', () => ({ loose: true, errors: [], comments: [] })],
	];

	/**
	 * Every import type in the parsed source, in source order, with the source
	 * text of its import attributes.
	 *
	 * @param {string} source
	 * @param {ParseOptions} [options]
	 */
	function import_types(source, options) {
		/** @type {AST.TSImportType[]} */
		const found = [];
		find_first(parseModule(source, 'App.tsrx', options), (node) => {
			if (node.type === 'TSImportType') found.push(/** @type {AST.TSImportType} */ (node));
			return false;
		});
		return found.map((node) => ({
			node,
			options:
				node.options &&
				source.slice(
					/** @type {number} */ (node.options.start),
					/** @type {number} */ (node.options.end),
				),
		}));
	}

	describe.each(option_sets)('%s', (_, options) => {
		it('parses import attributes as an object expression on `options`', () => {
			const [a, b, c] = import_types(
				`type A = import("foo", { with: { type: "json" } });
type B = import("foo", { with: { "resolution-mode": "import" } }).Bar;
let c: typeof import("foo", { with: { type: "json" } });`,
				options(),
			);

			expect(a.options).toBe('{ with: { type: "json" } }');
			expect(as_type(a.node.argument, 'Literal').value).toBe('foo');
			const attributes = as_type(a.node.options, 'ObjectExpression');
			const with_property = as_type(attributes.properties[0], 'Property');
			expect(as_type(with_property.key, 'Identifier').name).toBe('with');
			const type_property = as_type(
				as_type(with_property.value, 'ObjectExpression').properties[0],
				'Property',
			);
			expect(as_type(type_property.key, 'Identifier').name).toBe('type');
			expect(as_type(type_property.value, 'Literal').value).toBe('json');
			expect(a.node.qualifier).toBeUndefined();

			expect(b.options).toBe('{ with: { "resolution-mode": "import" } }');
			const resolution_mode = as_type(
				as_type(
					as_type(as_type(b.node.options, 'ObjectExpression').properties[0], 'Property').value,
					'ObjectExpression',
				).properties[0],
				'Property',
			);
			expect(as_type(resolution_mode.key, 'Literal').value).toBe('resolution-mode');
			expect(as_type(b.node.qualifier, 'Identifier').name).toBe('Bar');

			expect(c.options).toBe('{ with: { type: "json" } }');
		});

		it('parses import attributes with trailing commas and line breaks inside them', () => {
			const [single, multiple] = import_types(
				`type A = import("foo", { with: { type: "json", }, });
type B = import("foo", {
  with: {
    type: "json",
  },
});`,
				options(),
			);

			expect(single.options).toBe('{ with: { type: "json", }, }');
			expect(multiple.options).toBe('{\n  with: {\n    type: "json",\n  },\n}');
		});

		it('parses a qualifier and type arguments after the import attributes', () => {
			const [qualified, query] = import_types(
				`type A = import("foo", { with: { "resolution-mode": "require" } }).ns.Bar<string, number>;
type B = typeof import("foo", { with: { type: "json" } }).value;`,
				options(),
			);

			expect(qualified.options).toBe('{ with: { "resolution-mode": "require" } }');
			const qualifier = as_type(qualified.node.qualifier, 'TSQualifiedName');
			expect(as_type(qualifier.left, 'Identifier').name).toBe('ns');
			expect(as_type(qualifier.right, 'Identifier').name).toBe('Bar');
			expect(qualified.node.typeArguments?.params.map((param) => param.type)).toEqual([
				'TSStringKeyword',
				'TSNumberKeyword',
			]);

			expect(query.options).toBe('{ with: { type: "json" } }');
			expect(as_type(query.node.qualifier, 'Identifier').name).toBe('value');
		});

		it('parses import attributes in a template body', () => {
			const [data] = import_types(
				`export function App() @{
	const data: import("./data.json", { with: { type: "json" } }).Data = load();
	<div>{data.name}</div>
}`,
				options(),
			);

			expect(data.options).toBe('{ with: { type: "json" } }');
		});

		it('gives an import type without import attributes `options: null`', () => {
			const [plain, qualified] = import_types(
				`type A = import("foo");
type B = import("foo").Bar<string>;`,
				options(),
			);

			expect(plain.node.options).toBeNull();
			expect(plain.node.qualifier).toBeUndefined();
			expect(qualified.node.options).toBeNull();
			expect(as_type(qualified.node.qualifier, 'Identifier').name).toBe('Bar');
			expect(qualified.node.typeArguments?.params.map((param) => param.type)).toEqual([
				'TSStringKeyword',
			]);
		});

		// Like TypeScript (microsoft/TypeScript#61489), unlike `import()`. Where
		// the options' `{` is missing, TypeScript reports it (TS1005, #717).
		it.each([
			['type A = import("foo",);', TS_ERRORS.TOKEN_EXPECTED],
			['type A = import("foo", { with: { type: "json" } },);', TS_ERRORS.UNEXPECTED_TOKEN],
			['type A = import("foo", attributes);', TS_ERRORS.TOKEN_EXPECTED],
		])('rejects what TypeScript rejects: %s', (source, error) => {
			expect(() => parseModule(source, 'App.tsrx', options())).toThrow(error_with(error));
		});
	});
});

describe('comments in statement lists', () => {
	// A block comment on the next statement's line leads that statement, so a
	// JSDoc cast stays with the parentheses it casts. The semicolon-less form
	// is what the formatter prints with `semi: false`.
	it.each([
		['a function body', 'function f() { a; /** @type {Foo} */ (x).y(); }'],
		['a static block', 'class C { static { a; /** @type {Foo} */ (x).y(); } }'],
		['a namespace', 'namespace N { a; /** @type {Foo} */ (x).y(); }'],
		['a code block', 'function App() @{ const a = 1; /** @type {Foo} */ (x).y(); <div /> }'],
		['a semicolon-less static block', 'class C { static { a\n;/** @type {Foo} */ (x).y() } }'],
		['a semicolon-less namespace', 'namespace N { a\n;/** @type {Foo} */ (x).y() }'],
		[
			'a semicolon-less code block',
			'function App() @{ const a = 1\n;/** @type {Foo} */ (x).y()\n<div /> }',
		],
	])('leads the next statement with a block comment on its line in %s', (_, source) => {
		const ast = parseModule(source, 'App.tsrx');
		const block = /** @type {AST.Node & { body: AST.Node[] }} */ (
			find_first(
				ast,
				(node) =>
					node.type === 'BlockStatement' ||
					node.type === 'StaticBlock' ||
					node.type === 'TSModuleBlock' ||
					node.type === 'JSXCodeBlock',
			)
		);
		const [previous, cast] = block.body;

		expect(source.slice(cast.start, cast.end)).toMatch(/^\(x\)\.y\(\);?$/);
		expect(previous.trailingComments).toBeUndefined();
		expect(cast.leadingComments?.map((comment) => comment.value)).toEqual(['* @type {Foo} ']);
	});

	it('leads the render output of a code block with a block comment on its line', () => {
		const ast = parseModule('function App() @{ const a = 1; /* output */ <div /> }', 'App.tsrx');
		const block = find_first(ast, (node) => node.type === 'JSXCodeBlock');
		assert_type(block, 'JSXCodeBlock');

		expect(block.body[0].trailingComments).toBeUndefined();
		expect(block.render?.leadingComments?.map((comment) => comment.value)).toEqual([' output ']);
	});

	it('keeps comments after the last statement inside a static block or namespace', () => {
		const ast = parseModule(
			`class C {
	static {
		a; // a
		// after a
	}
}
namespace N {
	a; // a
	// after a
}`,
			'App.ts',
		);
		const staticBlock = find_first(ast, (node) => node.type === 'StaticBlock');
		const moduleBlock = find_first(ast, (node) => node.type === 'TSModuleBlock');
		assert_type(staticBlock, 'StaticBlock');
		assert_type(moduleBlock, 'TSModuleBlock');

		for (const block of [staticBlock, moduleBlock]) {
			expect(block.body[0].trailingComments?.map((comment) => comment.value)).toEqual([
				' a',
				' after a',
			]);
		}
	});

	it('keeps the comments of an empty static block or namespace as inner comments', () => {
		const ast = parseModule(
			`class C {
	static {
		// static
	}
	x = 1;
}
namespace N {
	// namespace
}`,
			'App.ts',
		);
		const staticBlock = find_first(ast, (node) => node.type === 'StaticBlock');
		const moduleBlock = find_first(ast, (node) => node.type === 'TSModuleBlock');

		expect(staticBlock?.innerComments?.map((comment) => comment.value)).toEqual([' static']);
		expect(moduleBlock?.innerComments?.map((comment) => comment.value)).toEqual([' namespace']);
	});

	/**
	 * Count the characters that string scans examine while `run` runs. It
	 * covers `RegExp#exec`, which `test` and the string methods that take a
	 * regex (`match`, `matchAll`, `replace`, `replaceAll`, `search`, `split`)
	 * call once it is replaced, and `String#includes`, `indexOf`,
	 * `lastIndexOf`, and `split` by a string. A scan is charged from where it
	 * starts to the end of its match, or to the end of the input when it fails;
	 * `split` by a string is charged the whole input. A failing regex that can
	 * match only where it starts (`^` without `m`, or sticky) is charged the
	 * rest of the input as well, unless it is one repeated character class, as
	 * in `/^\s*$/`, which stops at the first character outside the class.
	 * Loops written by hand are not counted.
	 * @param {() => void} run
	 * @returns {number}
	 */
	function count_scanned_characters(run) {
		const { exec } = RegExp.prototype;
		const { includes, indexOf, lastIndexOf, split } = String.prototype;
		const one_class_run = /^\^(\\[sSdDwW]|\[(?:\\.|[^\]\\])*\])[*+]\$?$/;
		let scanned = 0;
		RegExp.prototype.exec = function (/** @type {string} */ input) {
			const text = String(input);
			const start = this.global || this.sticky ? this.lastIndex : 0;
			const match = exec.call(this, text);
			if (match) {
				scanned += match.index + match[0].length - start;
			} else if ((this.source.startsWith('^') && !this.multiline) || this.sticky) {
				const one_class = exec.call(one_class_run, this.source);
				const run = one_class
					? exec.call(
							new RegExp(
								`^${one_class[1]}*`,
								[...this.flags].filter((flag) => flag !== 'g' && flag !== 'y').join(''),
							),
							text.slice(start),
						)
					: null;
				scanned += run ? Math.min(run[0].length + 1, text.length - start) : text.length - start;
			} else {
				scanned += text.length - start;
			}
			return match;
		};
		/**
		 * @param {string} text
		 * @param {string} search
		 * @param {number} from
		 * @param {number} found
		 */
		const charge = (text, search, from, found) => {
			scanned += found < 0 ? text.length - from : found + search.length - from;
		};
		String.prototype.includes = function (/** @type {string} */ search, position = 0) {
			const found = indexOf.call(this, search, position);
			charge(String(this), search, position, found);
			return found >= 0;
		};
		String.prototype.indexOf = function (/** @type {string} */ search, position = 0) {
			const found = indexOf.call(this, search, position);
			charge(String(this), search, position, found);
			return found;
		};
		String.prototype.lastIndexOf = function (/** @type {string} */ search, position = Infinity) {
			const found = lastIndexOf.call(this, search, position);
			const from = Math.min(position, this.length);
			scanned += found < 0 ? from : from - found;
			return found;
		};
		String.prototype.split = function (/** @type {any} */ separator, /** @type {any} */ limit) {
			// A regex separator splits through `exec`, which counts it
			if (!(separator instanceof RegExp)) scanned += this.length;
			return split.call(this, separator, limit);
		};
		try {
			run();
		} finally {
			RegExp.prototype.exec = exec;
			String.prototype.includes = includes;
			String.prototype.indexOf = indexOf;
			String.prototype.lastIndexOf = lastIndexOf;
			String.prototype.split = split;
		}
		return scanned;
	}

	it.each([
		[
			'functions',
			(/** @type {number} */ i) => `export function f${i}(value) { return value + ${i}; }`,
		],
		['assignments without parentheses', (/** @type {number} */ i) => `x${i} = ${i};`],
	])(
		'scans the code before a distant comment once, not once per statement, after %s (#990)',
		(_, statement) => {
			/** @param {number} count */
			const scan = (count) => {
				const source =
					Array.from({ length: count }, (_, i) => statement(i)).join('\n') +
					'\n// A final comment\n';
				/** @type {AST.Program | undefined} */
				let ast;
				const scanned = count_scanned_characters(() => {
					ast = parseModule(source, 'App.ts');
				});
				expect(ast?.body.at(-1)?.trailingComments?.map((comment) => comment.value)).toEqual([
					' A final comment',
				]);
				return scanned;
			};

			// Twice the statements is about twice the work; rescanning the rest of
			// the file from every statement is four times the work
			expect(scan(800)).toBeLessThan(3 * scan(400));
		},
	);

	/**
	 * Count the elements that `Array#indexOf`, `Array#includes`, and
	 * `Array#some` look at while `run` runs: from where a search starts to its
	 * match, or to the end of the array when there is none.
	 * @param {() => void} run
	 * @returns {number}
	 */
	function count_array_searches(run) {
		const { indexOf, includes, some } = Array.prototype;
		let compared = 0;
		/**
		 * @param {unknown[]} array
		 * @param {unknown} search
		 * @param {number} from
		 */
		const charge = (array, search, from) => {
			const found = indexOf.call(array, search, from);
			compared += found < 0 ? array.length - from : found + 1 - from;
		};
		Array.prototype.indexOf = function (search, from = 0) {
			charge(this, search, from);
			return indexOf.call(this, search, from);
		};
		Array.prototype.includes = function (search, from = 0) {
			charge(this, search, from);
			return includes.call(this, search, from);
		};
		Array.prototype.some = function (predicate, this_arg) {
			return some.call(this, (...args) => {
				compared++;
				return predicate.apply(this_arg, args);
			});
		};
		try {
			run();
		} finally {
			Array.prototype.indexOf = indexOf;
			Array.prototype.includes = includes;
			Array.prototype.some = some;
		}
		return compared;
	}

	/** @type {Array<[string, (i: number) => string, (entries: string) => string]>} */
	const long_lists = [
		['statements', (i) => `x${i} = ${i};`, (entries) => entries],
		['array elements', (i) => `x${i} = ${i},`, (entries) => `[\n${entries}\n];`],
		['object properties', (i) => `k${i}: ${i},`, (entries) => `({\n${entries}\n});`],
		[
			'code block statements',
			(i) => `x${i} = ${i};`,
			(entries) => `export function App() @{\n${entries}\n<div />\n}`,
		],
		['parameters', (i) => `a${i},`, (entries) => `function f(\n${entries}\n) {}`],
		['call arguments', (i) => `${i},`, (entries) => `f(\n${entries}\n);`],
		[
			'attributes',
			(i) => `a${i}="${i}"`,
			(entries) => `export function App() @{\n<div\n${entries}\n/>\n}`,
		],
		['specifiers', (i) => `a${i},`, (entries) => `export {\n${entries}\n} from './a';`],
		['template literal expressions', (i) => `\${${i}}`, (entries) => `const t = \`${entries}\`;`],
		[
			'children before a comment in an element',
			(i) => `<b>${i}</b>`,
			(entries) => `export function App() @{\n<div>\n${entries}\n{/* c */}\n</div>\n}`,
		],
	];

	it.each(long_lists)(
		'finds each of many %s among its siblings without searching them (#1163)',
		(_, entry, list) => {
			/** @param {number} count */
			const search = (count) => {
				const source =
					list(Array.from({ length: count }, (_, i) => entry(i)).join('\n')) +
					'\n// A final comment\n';
				/** @type {AST.Program | undefined} */
				let ast;
				const compared = count_array_searches(() => {
					ast = parseModule(source, 'App.tsrx');
				});
				expect(ast?.body.at(-1)?.trailingComments?.map((comment) => comment.value)).toEqual([
					' A final comment',
				]);
				return compared;
			};

			// Searching a list for each of its entries is four times the work
			expect(search(800)).toBeLessThan(3 * search(400));
		},
	);

	it('leaves a comment after a root node with no parent where it is', () => {
		const source = 'a + b; // c';
		/** @type {AST.CommentWithLocation[]} */
		const comments = [];
		const { onComment, add_comments } = getCommentHandlers(source, comments);
		const program = acorn.parse(source, {
			ecmaVersion: 'latest',
			locations: true,
			// It reads the locations, which `locations: true` always passes
			onComment: /** @type {import('acorn').Options['onComment']} */ (onComment),
		});
		const expression = /** @type {AST.ExpressionStatement} */ (program.body[0]).expression;

		add_comments(expression);
		expect(expression.trailingComments).toBeUndefined();
		expect(comments.map((comment) => comment.value)).toEqual([' c']);
	});
});

describe('comments in member lists', () => {
	/**
	 * @param {AST.Node | undefined} node
	 * @returns {AST.Node[]}
	 */
	function members(node) {
		if (node?.type === 'TSInterfaceDeclaration') return node.body.body;
		if (node?.type === 'TSEnumDeclaration') return node.body.members;
		if (node?.type === 'TSTypeAliasDeclaration') {
			return as_type(node.typeAnnotation, 'TSTypeLiteral').members;
		}
		throw new Error(`No member list in ${node?.type}`);
	}

	// A JSDoc tag on the next member's line documents that member, not the one
	// before it.
	it.each([
		['an interface', 'interface I { a: 1; /** @deprecated */ b: 2; }'],
		['an enum', 'enum E { A, /** @deprecated */ B }'],
		['a type literal', 'type T = { a: 1; /** @deprecated */ b: 2; };'],
	])('leads the next member with a block comment on its line in %s', (_, source) => {
		const [previous, next] = members(parseModule(source, 'App.ts').body[0]);

		expect(previous.trailingComments).toBeUndefined();
		expect(next.leadingComments?.map((comment) => comment.value)).toEqual(['* @deprecated ']);
	});

	it.each([
		['an interface', 'interface I {\n\ta: 1; // a\n\t// after a\n}'],
		['an enum', 'enum E {\n\tA, // a\n\t// after a\n}'],
		['a type literal', 'type T = {\n\ta: 1; // a\n\t// after a\n};'],
	])('keeps comments after the last member inside %s', (_, source) => {
		const [last] = members(parseModule(source, 'App.ts').body[0]);

		expect(last.trailingComments?.map((comment) => comment.value)).toEqual([' a', ' after a']);
	});

	it('keeps the comments of an empty interface, enum, or type literal as inner comments', () => {
		const ast = parseModule(
			`interface I {
	// interface
}
enum E {
	// enum
}
type T = {
	// type
};`,
			'App.ts',
		);
		const iface = as_type(ast.body[0], 'TSInterfaceDeclaration');
		const enumeration = as_type(ast.body[1], 'TSEnumDeclaration');
		const alias = as_type(ast.body[2], 'TSTypeAliasDeclaration');

		expect(iface.body.innerComments?.map((comment) => comment.value)).toEqual([' interface']);
		// The enum's name is not in its body, so it doesn't take the body's comments.
		expect(enumeration.id.trailingComments).toBeUndefined();
		expect(enumeration.body.innerComments?.map((comment) => comment.value)).toEqual([' enum']);
		expect(alias.typeAnnotation.innerComments?.map((comment) => comment.value)).toEqual([' type']);
	});
});

describe('comments after the `<` of an element or fragment', () => {
	it('keeps them inside the opening tag, as Prettier attaches them', () => {
		for (const source of [
			'</* note */>x</>;',
			'</* note */></>;',
			'const a = <\n  // note\n>\n  x\n</>;',
			'function f() {\n  return </* note */>\n    <b />\n  </>;\n}',
		]) {
			const fragment = find_first(
				parseModule(source, 'App.tsrx'),
				(node) => node.type === 'JSXFragment',
			);
			assert_type(fragment, 'JSXFragment');
			expect(fragment.leadingComments, source).toBeUndefined();
			// Between the `<` and the `>`, they dangle on the opening fragment.
			expect(
				fragment.openingFragment.innerComments?.map((comment) => comment.value.trim()),
				source,
			).toEqual(['note']);
		}

		const element = find_first(
			parseModule('</* a */ /* b */div id="a" />;', 'App.tsrx'),
			(node) => node.type === 'JSXElement',
		);
		assert_type(element, 'JSXElement');
		expect(element.leadingComments).toBeUndefined();
		// Before the tag name, they lead it.
		expect(element.openingElement.name.leadingComments?.map((comment) => comment.value)).toEqual([
			' a ',
			' b ',
		]);
	});
});

describe('comments in element bodies and closing tags', () => {
	/**
	 * @param {unknown} node
	 * @returns {{ leading?: string[], trailing?: string[], inner?: string[] }}
	 */
	function commentsOf(node) {
		const withComments = /** @type {AST.NodeWithMaybeComments | undefined} */ (node);
		/** @param {AST.Comment[] | undefined} list */
		const values = (list) => list?.map((comment) => comment.value);
		return {
			leading: values(withComments?.leadingComments),
			trailing: values(withComments?.trailingComments),
			inner: values(withComments?.innerComments),
		};
	}

	/**
	 * @param {string} source
	 * @returns {any}
	 */
	function firstTemplate(source) {
		return find_first(
			parseModule(source, 'App.tsrx'),
			(node) => node.type === 'JSXElement' || node.type === 'JSXFragment',
		);
	}

	/**
	 * The comments in `node` when it is an empty `{}`, the `{}` every comment
	 * between children gets.
	 *
	 * @param {any} node
	 * @returns {string[] | undefined}
	 */
	function emptyContainerComments(node) {
		expect(node?.type).toBe('JSXExpressionContainer');
		expect(node.expression.type).toBe('JSXEmptyExpression');
		expect(commentsOf(node)).toEqual({});
		return commentsOf(node.expression).inner;
	}

	it('gives a comment right after an opening tag its own `{}` in the body, not the tag', () => {
		for (const source of [
			'<div>/* note */x</div>;',
			'<>/* note */ x</>;',
			'const a = <p>/* note */{name}</p>;',
		]) {
			const element = firstTemplate(source);
			expect(commentsOf(element.openingElement ?? element.openingFragment), source).toEqual({});
			expect(emptyContainerComments(element.children[0]), source).toEqual([' note ']);
			expect(commentsOf(element.children[1]), source).toEqual({});
		}
	});

	it('gives a comment in JSX text its own `{}`, not the text or the closing tag', () => {
		// As `{/* note */}` is in TSX, whether text renders around it or not
		for (const source of [
			'const a = <div>\n  /* note */\n  text\n</div>;',
			'const a = <div>\n  text\n  // note\n  more\n</div>;',
			'const a = <div>text /* note */ more</div>;',
		]) {
			const element = firstTemplate(source);
			expect(commentsOf(element.closingElement), source).toEqual({});
			expect(commentsOf(element.children[0]), source).toEqual({});
			expect(
				emptyContainerComments(element.children[1])?.map((value) => value.trim()),
				source,
			).toEqual(['note']);
			expect(commentsOf(element.children[2]), source).toEqual({});
		}
	});

	it("gives a comment between two children its own `{}`, even on a child's line", () => {
		for (const source of [
			'const a = <div>{a} /* note */ text</div>;',
			'const a = <div><b /> /* note */ <i /></div>;',
		]) {
			const element = firstTemplate(source);
			expect(commentsOf(element.children[0]), source).toEqual({});
			expect(emptyContainerComments(element.children[2]), source).toEqual([' note ']);
		}

		// With nothing that renders on one side, it still has its own `{}`
		const touching = firstTemplate('const a = <div><b />/* note */text</div>;');
		expect(touching.children.map((/** @type {AST.Node} */ node) => node.type)).toEqual([
			'JSXElement',
			'JSXExpressionContainer',
			'JSXText',
		]);
		expect(commentsOf(touching.children[0])).toEqual({});
		expect(emptyContainerComments(touching.children[1])).toEqual([' note ']);

		const ignored = firstTemplate(
			'const a = <div>\n  text\n  // prettier-ignore\n  <b />\n</div>;',
		);
		expect(commentsOf(ignored.children[0])).toEqual({});
		expect(emptyContainerComments(ignored.children[1])).toEqual([' prettier-ignore']);
		expect(commentsOf(ignored.children[3])).toEqual({});

		// After a `{" "}`, too
		const element = firstTemplate('const a = <div>x{" "}/* note */ y</div>;');
		expect(commentsOf(element.children[1])).toEqual({});
		expect(emptyContainerComments(element.children[2])).toEqual([' note ']);
	});

	// Inside a `{…}` container, the parser recorded a comment in an element's
	// body as before its first child until a child was finished, which a `{…}`
	// child isn't until the token after its `}` is read. The comment went to the
	// element's body, which the formatter printed before the closing tag (#637).
	// Now it is in its own `{}` where it is written.
	it('gives a comment in the body of an element in a container its own `{}`', () => {
		for (const source of [
			'export function App() @{\n  <main>{x && <div>{" "}\n/* c */ <i /></div>}</main>\n}',
			'export function App() @{\n  <main a={<div>{" "}\n/* c */ <i /></div>} />\n}',
			'export function App() @{\n  <main>{x && <div>{y}\n/* c */\n<i /></div>}</main>\n}',
			'export function App() @{\n  <main>{x && <div>\n/* c */\n<i /></div>}</main>\n}',
			'export function App() @{\n  <main>{x && <p>{y && <div>{z}\n/* c */\n<i /></div>}</p>}</main>\n}',
		]) {
			const div = findElement(source, 'div');
			const comment_start = source.indexOf('/* c */');
			const container = div.children.find((node) => node.start === comment_start);
			expect(container?.end, source).toBe(comment_start + '/* c */'.length);
			expect(emptyContainerComments(container), source).toEqual([' c ']);
			for (const node of div.children) {
				if (node !== container) expect(commentsOf(node), source).toEqual({});
			}
		}

		// After the last child, too, not on the closing tag
		const source = 'export function App() @{\n  {x && <div>{y}\n// c\n</div>}\n}';
		const div = findElement(source, 'div');
		expect(commentsOf(div.closingElement)).toEqual({});
		expect(emptyContainerComments(div.children[2])).toEqual([' c']);
	});

	it("keeps a comment between a closing fragment's `</` and `>` on it, as Prettier does", () => {
		const program = parseModule('<>x</ /* note */>;\nfoo();', 'App.tsrx');
		const fragment = find_first(program, (node) => node.type === 'JSXFragment');
		assert_type(fragment, 'JSXFragment');
		expect(commentsOf(fragment.closingFragment).inner).toEqual([' note ']);
		expect(commentsOf(program.body.at(-1))).toEqual({});
	});
});

describe('comments in empty arrays and objects', () => {
	it('keeps the comments of an empty array or object as inner comments', () => {
		const ast = parseModule(
			`const a = [
	// array
];
const o = {/* object */};
const [/* pattern */] = a;
foo({
	// argument
});`,
			'App.ts',
		);
		const [array, object, pattern, argument] = [
			find_first(ast, (node) => node.type === 'ArrayExpression'),
			find_first(ast, (node) => node.type === 'ObjectExpression'),
			find_first(ast, (node) => node.type === 'ArrayPattern'),
			find_first(ast, (node) => node.type === 'CallExpression'),
		];

		expect(array?.innerComments?.map((comment) => comment.value)).toEqual([' array']);
		expect(object?.innerComments?.map((comment) => comment.value)).toEqual([' object ']);
		expect(pattern?.innerComments?.map((comment) => comment.value)).toEqual([' pattern ']);
		const [objectArgument] = as_type(argument, 'CallExpression').arguments;
		expect(objectArgument.innerComments?.map((comment) => comment.value)).toEqual([' argument']);
	});

	it("keeps an empty container's comments inside it after a comment before it (#741)", () => {
		// The comment before the container leads it, and the walk reached that
		// comment as a node and gave it the container's comments as trailing ones.
		/** @type {Array<[source: string, container: (node: AST.Node) => boolean]>} */
		const cases = [
			['class A /* e */ {\n\t// c\n}', (node) => node.type === 'ClassBody'],
			['function f() /* e */ {\n\t// c\n}', (node) => node.type === 'BlockStatement'],
			['x = () => /* e */ {\n\t// c\n};', (node) => node.type === 'BlockStatement'],
			['if (a) /* e */ {\n\t// c\n}', (node) => node.type === 'BlockStatement'],
			['// e\n{\n\t// c\n}', (node) => node.type === 'BlockStatement'],
			['interface I /* e */ {\n\t// c\n}', (node) => node.type === 'TSInterfaceBody'],
			['namespace N /* e */ {\n\t// c\n}', (node) => node.type === 'TSModuleBlock'],
			['type T = /* e */ {\n\t// c\n};', (node) => node.type === 'TSTypeLiteral'],
			['const a = /* e */ [/* c */];', (node) => node.type === 'ArrayExpression'],
			['f(a, /* e */ [\n\t// c\n]);', (node) => node.type === 'ArrayExpression'],
			['x = // e\n[\n\t// c\n];', (node) => node.type === 'ArrayExpression'],
		];
		for (const [source, is_container] of cases) {
			const container = find_first(parseModule(source, 'App.ts'), is_container);
			expect(
				container?.innerComments?.map((comment) => comment.value.trim()),
				source,
			).toEqual(['c']);
			const [before] = /** @type {Array<AST.Comment & AST.NodeWithMaybeComments>} */ (
				container?.leadingComments ?? []
			);
			expect(before?.trailingComments, source).toBeUndefined();
		}
	});

	it('leaves a comment before an empty array in a template child to its attribute', () => {
		const ast = parseModule(
			`export function App() @{
	<div title={/* title */ title}>{[]}</div>
}`,
			'App.tsrx',
		);
		const array = find_first(ast, (node) => node.type === 'ArrayExpression');

		expect(array?.innerComments).toBeUndefined();
	});
});

describe('comments in import and export specifier lists', () => {
	/**
	 * @param {string} source
	 * @returns {AST.ImportDeclaration | AST.ExportNamedDeclaration}
	 */
	function lastDeclaration(source) {
		const declaration = parseModule(source, 'App.ts').body.at(-1);
		if (
			declaration?.type !== 'ImportDeclaration' &&
			declaration?.type !== 'ExportNamedDeclaration'
		) {
			throw new Error(`Expected an import or export, got ${declaration?.type}`);
		}
		return declaration;
	}

	// Like the last element of an array or object, the last specifier keeps the
	// comments before `}`, so the formatter prints them inside the braces.
	it.each([
		['an import', "import {\n\ta,\n\tb,\n\t// after b\n} from 'mod';"],
		['a re-export', "export {\n\ta,\n\tb,\n\t// after b\n} from 'mod';"],
		['a local export list', 'const a = 1;\nconst b = 2;\nexport {\n\ta,\n\tb,\n\t// after b\n};'],
	])('keeps a comment after the last specifier of %s with that specifier', (_, source) => {
		const declaration = lastDeclaration(source);
		const [first, last] = declaration.specifiers;

		expect(first.trailingComments).toBeUndefined();
		expect(last.trailingComments?.map((comment) => comment.value)).toEqual([' after b']);
		expect(declaration.source?.leadingComments).toBeUndefined();
	});

	it('keeps a comment before `from` with the last specifier and one after it with the source', () => {
		const declaration = lastDeclaration("import def, { a } /* before */ from /* after */ 'mod';");

		expect(declaration.specifiers[1].trailingComments?.map((comment) => comment.value)).toEqual([
			' before ',
		]);
		expect(declaration.source?.leadingComments?.map((comment) => comment.value)).toEqual([
			' after ',
		]);
	});

	// Like Prettier, which trails the node before a comment at the end of a
	// line, a comment after the `{` of the named imports trails the default one
	it('trails the default import with a line comment after the brace of the named ones', () => {
		const declaration = lastDeclaration("import d, { // first\n\t// second\n\ta,\n} from 'mod';");

		expect(declaration.specifiers[0].trailingComments?.map((comment) => comment.value)).toEqual([
			' first',
		]);
		expect(declaration.specifiers[1].leadingComments?.map((comment) => comment.value)).toEqual([
			' second',
		]);
	});

	it('leaves a block comment before a comma with the specifier before it', () => {
		const declaration = lastDeclaration("import def /* d */, { a } from 'mod';");

		expect(declaration.specifiers[0].trailingComments?.map((comment) => comment.value)).toEqual([
			' d ',
		]);
		expect(declaration.specifiers[1].leadingComments).toBeUndefined();
	});

	// Like Prettier, which ends the declaration before its `;`
	it('gives the comments after the module source to the declaration', () => {
		const declaration = lastDeclaration("import { a } from 'mod' /* source */; // declaration");

		expect(declaration.specifiers[0].trailingComments).toBeUndefined();
		expect(declaration.source?.trailingComments).toBeUndefined();
		expect(declaration.trailingComments?.map((comment) => comment.value)).toEqual([
			' source ',
			' declaration',
		]);
	});
});

describe('comments around the commas of a list', () => {
	/**
	 * @param {string} source
	 * @returns {any}
	 */
	function firstStatement(source) {
		return parseModule(source, 'App.ts').body[0];
	}

	/** @type {Array<[string, string, (statement: any) => AST.Node[]]>} */
	const lists = [
		['an array', 'x = [a /* c */, b];', (statement) => statement.expression.right.elements],
		['call arguments', 'foo(a /* c */, b);', (statement) => statement.expression.arguments],
		['new arguments', 'new Foo(a /* c */, b);', (statement) => statement.expression.arguments],
		[
			'an object',
			'x = { a: 1 /* c */, b: 2 };',
			(statement) => statement.expression.right.properties,
		],
		['parameters', 'function f(a /* c */, b) {}', (statement) => statement.params],
		[
			'an object pattern',
			'const { a /* c */, b } = o;',
			(statement) => statement.declarations[0].id.properties,
		],
		['an enum', 'enum E { A /* c */, B }', (statement) => statement.body.members],
		[
			'import specifiers',
			"import { a /* c */, b } from 'mod';",
			(statement) => statement.specifiers,
		],
		[
			'type arguments',
			'type X = Foo<A /* c */, B>;',
			(statement) => statement.typeAnnotation.typeArguments.params,
		],
		[
			'type parameters',
			'function f<A /* c */, B>() {}',
			(statement) => statement.typeParameters.params,
		],
		[
			'a tuple type',
			'type X = [A /* c */, B];',
			(statement) => statement.typeAnnotation.elementTypes,
		],
		[
			'a tuple type with a type in parentheses',
			'type X = [(A) /* c */, B];',
			(statement) => statement.typeAnnotation.elementTypes,
		],
	];

	it.each(lists)(
		'keeps a comment before the comma with the element before it in %s',
		(_, source, list) => {
			const [first, second] = list(firstStatement(source));

			expect(first.trailingComments?.map((comment) => comment.value)).toEqual([' c ']);
			expect(second.leadingComments).toBeUndefined();
		},
	);

	it.each(lists)(
		'leads the next element with a comment after the comma in %s',
		(_, source, list) => {
			const [first, second] = list(firstStatement(source.replace(' /* c */,', ', /* c */')));

			expect(first.trailingComments).toBeUndefined();
			expect(second.leadingComments?.map((comment) => comment.value)).toEqual([' c ']);
		},
	);

	it('keeps every comment before the comma with the element before it', () => {
		/** @type {AST.Node[]} */
		const [first, second] = firstStatement('x = [a /* c */ /* d */, b];').expression.right.elements;

		expect(first.trailingComments?.map((comment) => comment.value)).toEqual([' c ', ' d ']);
		expect(second.leadingComments).toBeUndefined();
	});

	// A callee or a function's name isn't in the argument or parameter list, so
	// a comment before the first element stays with that element.
	it('leads the first argument or parameter with a comment before it', () => {
		/** @type {AST.CallExpression} */
		const call = firstStatement('foo(/** @type {T} */ (x), y);').expression;
		expect(call.callee.trailingComments).toBeUndefined();
		expect(call.arguments[0].leadingComments?.map((comment) => comment.value)).toEqual([
			'* @type {T} ',
		]);

		/** @type {AST.FunctionDeclaration} */
		const fn = firstStatement('function f(\n\t// first\n\ta,\n) {}');
		expect(fn.id.trailingComments).toBeUndefined();
		expect(fn.params[0].leadingComments?.map((comment) => comment.value)).toEqual([' first']);
	});

	// The cast's `(` is on the comment's line, but the element it casts starts
	// on the next one. The comment used to trail the element before the comma
	// (#579).
	/** @type {Array<[string, string, (statement: any) => AST.Node[]]>} */
	const castLists = [
		[
			'an array',
			'x = [a, /** @type {T} */ (\n\tb\n)];',
			(statement) => statement.expression.right.elements,
		],
		[
			'call arguments',
			'foo(a, /** @type {T} */ (\n\tb\n));',
			(statement) => statement.expression.arguments,
		],
	];

	it.each(castLists)(
		'leads the next element with a JSDoc cast whose parentheses break in %s',
		(_, source, list) => {
			const [first, second] = list(firstStatement(source));

			expect(first.trailingComments).toBeUndefined();
			expect(second.leadingComments?.map((comment) => comment.value)).toEqual(['* @type {T} ']);
		},
	);
});

// Ports of Prettier's comment handlers (`handle-comments.js`)
describe('comments placed like Prettier', () => {
	/**
	 * @param {AST.Node | undefined} node
	 * @returns {{ leading?: string[], trailing?: string[], inner?: string[] }}
	 */
	function commentsOf(node) {
		const withComments = /** @type {AST.NodeWithMaybeComments | undefined} */ (node);
		/** @param {AST.Comment[] | undefined} list */
		const values = (list) => list?.map((comment) => comment.value);
		return {
			leading: values(withComments?.leadingComments),
			trailing: values(withComments?.trailingComments),
			inner: values(withComments?.innerComments),
		};
	}

	/**
	 * The first statement of `source`, read as a `.tsx` file, since some hold
	 * elements, which a `.ts` file has none of.
	 * @param {string} source
	 * @returns {any}
	 */
	function firstStatement(source) {
		return parseModule(source, 'App.tsx').body[0];
	}

	it('trails the operand before a comment at the end of an operator line', () => {
		const { init } = firstStatement('const x =\n  a || // c\n  b;').declarations[0];

		expect(commentsOf(init.left).trailing).toEqual([' c']);
		expect(commentsOf(init.right).leading).toBeUndefined();
	});

	it('trails the last operand with a comment below it in the parentheses of a unary', () => {
		const statement = firstStatement('x = !(\n  (\n    a ||\n    b\n  ) // c\n);');

		expect(commentsOf(statement.expression.right.argument).trailing).toEqual([' c']);
		expect(commentsOf(statement).trailing).toBeUndefined();
	});

	it('trails the condition with a comment before the ) of an if statement', () => {
		const statement = firstStatement('if (\n  a\n  // c\n) {\n  b();\n}');

		expect(commentsOf(statement.test).trailing).toEqual([' c']);
		expect(commentsOf(statement.consequent).leading).toBeUndefined();
	});

	// Prettier reads CR, U+2028 and U+2029 as line breaks, as it reads LF (#1035)
	it.each(LINE_TERMINATORS)(
		'places a comment at the end of a line that ends with %s',
		(_name, newline) => {
			/**
			 * @param {string} source
			 * @returns {any[]}
			 */
			const statements = (source) => parseModule(source.replaceAll('\n', newline), 'App.ts').body;

			const [first, second] = statements('const a = 1 // c\nconst b = 2');
			expect(commentsOf(first).trailing).toEqual([' c']);
			expect(commentsOf(second).leading).toBeUndefined();

			const [block] = statements('const a = 1 /* c */\nconst b = 2');
			expect(commentsOf(block).trailing).toEqual([' c ']);

			const [call] = statements('f(a, // c\nb);');
			expect(commentsOf(call.expression.arguments[0]).trailing).toEqual([' c']);

			const [object] = statements('const o = {\n  a: 1, // c\n  b: 2,\n};');
			expect(commentsOf(object.declarations[0].init.properties[0]).trailing).toEqual([' c']);

			const [named] = statements('import { a, // c\n  b } from "x";');
			expect(commentsOf(named.specifiers[0]).trailing).toEqual([' c']);

			const [template] = statements('const t = `a\nb` // c\nconst u = 1');
			expect(commentsOf(template).trailing).toEqual([' c']);

			const [declare] = statements('declare // c\nnamespace A {}');
			expect(commentsOf(declare).trailing).toEqual([' c']);

			// A comment with blank lines on both sides stays with the code before it.
			const [before, after] = statements('const a = 1\n\n// c\n\nconst b = 2');
			expect(commentsOf(before).trailing).toEqual([' c']);
			expect(commentsOf(after).leading).toBeUndefined();
		},
	);

	it.each(LINE_TERMINATORS)(
		'removes the indentation of a block comment over lines that end with %s',
		(_name, newline) => {
			const source = 'class A {\n  /**\n   * doc\n   */\n  m() {}\n}'.replaceAll('\n', newline);
			const [declaration] = /** @type {any[]} */ (parseModule(source, 'App.ts').body);

			expect(commentsOf(declaration.body.body[0]).leading).toEqual([
				['*', ' * doc', ' '].join(newline),
			]);
		},
	);

	/**
	 * Parse each source in a worker, and fail on any that throws
	 * @param {string[]} sources
	 * @returns {Promise<any[]>} Each source's AST
	 */
	async function parseAllInWorker(sources) {
		const outcomes = await parse_in_worker_with_ast(sources.map((source) => ({ source })));
		return outcomes.map((outcome, index) => {
			if (!outcome.ok) {
				throw new Error(`${JSON.stringify(sources[index])} threw ${outcome.message}`);
			}
			return outcome.ast;
		});
	}

	// Like typescript-estree, the function starts at the type parameters. It
	// started at its `(`, so the comment trailed the key or led the function
	// (#458).
	it('starts an object method at its type parameters, which keep the comments in them', async () => {
		const sources = [
			'const o = { m</* c */ T>(b: T) {} };',
			'const o = { async m</* c */ T>(b: T) {} };',
			'const o = { *m</* c */ T>(b: T) {} };',
			'const o = { get m</* c */ T>() {} };',
			'const o = { set m</* c */ T>(v: T) {} };',
			'const o = { m<\n  // c\n  T,\n>(b: T) {} };',
			'const o = { m\n  <T /* c */>(b: T) {} };',
		];
		const asts = await parseAllInWorker(sources);

		for (const [index, ast] of asts.entries()) {
			const property = ast.body[0].declarations[0].init.properties[0];
			const { value } = property;
			const { typeParameters } = value;
			const [parameter] = typeParameters.params;
			const label = sources[index];
			expect(value.start, label).toBe(typeParameters.start);
			expect(value.loc.start, label).toEqual(typeParameters.loc.start);
			expect(value.end, label).toBe(sources[index].indexOf('{} }') + '{}'.length);
			expect(
				[...(parameter.leadingComments ?? []), ...(parameter.trailingComments ?? [])].map(
					(/** @type {AST.Comment} */ comment) => comment.value.trim(),
				),
				label,
			).toEqual(['c']);
			expect(commentsOf(property.key).trailing, label).toBeUndefined();
			expect(commentsOf(value).leading, label).toBeUndefined();
		}
	});

	it('keeps a method function that has no type parameters, and a class method, where they start', async () => {
		const [object, classDeclaration] = await parseAllInWorker([
			'const o = { m(b) {}, async n(b) {}, get g() { return 1; } };',
			'class A { m<T>(a: T) {} }',
		]);
		const source = 'const o = { m(b) {}, async n(b) {}, get g() { return 1; } };';

		expect(
			object.body[0].declarations[0].init.properties.map(
				(/** @type {any} */ property) => property.value.start,
			),
		).toEqual([source.indexOf('(b)'), source.lastIndexOf('(b)'), source.indexOf('()')]);
		const [method] = classDeclaration.body[0].body.body;
		expect(method.value.start).toBe('class A { m<T>'.length);
		expect(method.typeParameters.start).toBe('class A { m'.length);
	});

	// With no line break after the `;` that ends the file, the program ends at
	// the `;`, and neither it nor the statement took the comment (#488)
	it('trails the last statement with a comment before the ; that ends the file', async () => {
		const sources = [
			'const x = 1\n// c\n;',
			'foo()\n// c\n;',
			'if (a) b()\n// c\n;',
			'a();\nconst x = 1\n/* c */\n;',
		];
		const asts = await parseAllInWorker([...sources, ...sources.map((source) => `${source}\n`)]);

		for (const [index, source] of sources.entries()) {
			const ast = asts[index];
			const statement = ast.body.at(-1);
			expect(
				commentsOf(statement).trailing?.map((/** @type {string} */ value) => value.trim()),
				JSON.stringify(source),
			).toEqual(['c']);
			expect(commentsOf(ast).inner, JSON.stringify(source)).toBeUndefined();
			// As when a line break follows the `;`
			expect(commentsOf(asts[index + sources.length].body.at(-1))).toEqual(commentsOf(statement));
		}
	});

	// Like Prettier, the comment leads the argument, which the spread prints
	// before its `...`. It trailed the spread, or led the next attribute (#489).
	it('leads the argument of a spread attribute with a comment in its braces before it', async () => {
		const sources = [
			'x = <div {.../* c */b} />;',
			'x = <div {/* c */ ...b} />;',
			'x = <div {... /* c */ b} d="1" />;',
			'x = <div {...\n  // c\n  b} />;',
			'function App(b) @{\n  <div {.../* c */b} d="1" />\n}',
		];
		const asts = await parseAllInWorker(sources);

		for (const [index, ast] of asts.entries()) {
			const statement = ast.body[0];
			const { attributes } = (
				statement.type === 'FunctionDeclaration'
					? statement.body.render
					: statement.expression.right
			).openingElement;
			const label = sources[index];
			expect(
				commentsOf(attributes[0].argument).leading?.map((/** @type {string} */ value) =>
					value.trim(),
				),
				label,
			).toEqual(['c']);
			expect(commentsOf(attributes[0]).trailing, label).toBeUndefined();
			expect(commentsOf(attributes[1]?.name).leading, label).toBeUndefined();
		}
	});

	// The next attribute's name took it, and the printer dropped it (#517)
	it('trails the argument of a spread with a comment on its own line before its }', () => {
		/** @param {string} source */
		const element = (source) =>
			/** @type {any} */ (parseModule(source, 'App.tsrx').body[0]).expression.right;
		const { openingElement } = element('x = <div {...a\n  // c\n} b="1" />;');
		const { children, closingElement } = element('x = <div>{...a\n  // c\n}</div>;');

		expect(commentsOf(openingElement.attributes[0].argument).trailing).toEqual([' c']);
		expect(commentsOf(openingElement.attributes[0]).trailing).toBeUndefined();
		expect(commentsOf(openingElement.attributes[1].name).leading).toBeUndefined();
		expect(commentsOf(children[0].expression).trailing).toEqual([' c']);
		expect(commentsOf(closingElement).leading).toBeUndefined();
	});

	// The next child or attribute took it, and the printer moved it out of the
	// braces (#574)
	it('trails the expression of a {…} with a comment on its own line before its }', () => {
		/** @param {string} source */
		const element = (source) =>
			/** @type {any} */ (parseModule(source, 'App.tsrx').body[0]).expression.right;
		const { openingElement } = element('x = <div b={a\n  // c\n} d="1" />;');
		const { children } = element('x = <div>{a\n  // c\n}text</div>;');
		const dynamic = element('x = <{A\n  // c\n}>text</{A\n  // d\n}>;');

		expect(commentsOf(openingElement.attributes[0].value.expression).trailing).toEqual([' c']);
		expect(commentsOf(openingElement.attributes[1].name).leading).toBeUndefined();
		expect(commentsOf(children[0].expression).trailing).toEqual([' c']);
		expect(commentsOf(children[1]).leading).toBeUndefined();
		expect(commentsOf(dynamic.openingElement.name.expression).trailing).toEqual([' c']);
		expect(commentsOf(dynamic.children[0]).leading).toBeUndefined();
		expect(commentsOf(dynamic.closingElement.name.expression).trailing).toEqual([' d']);
	});

	// Prettier's `canAttachComment` rejects a template element, and its
	// `findExpressionIndexForComment` keeps a comment in its `${…}`
	it('trails the expression with a comment after it in the ${…} of a template literal', () => {
		const { expression } = firstStatement('x = `a ${\n  b\n  // c\n  /* d */\n} e ${f}`;');
		const template = expression.right;

		expect(commentsOf(template.expressions[0]).trailing).toEqual([' c', ' d ']);
		expect(commentsOf(template.expressions[1]).leading).toBeUndefined();
		expect(template.quasis.map(/** @param {any} quasi */ (quasi) => commentsOf(quasi))).toEqual([
			{},
			{},
			{},
		]);
	});

	it('leads the next type with a comment on its own line in a template literal type', () => {
		const { literal } = firstStatement(
			'type A = `${\n  B // b\n  // c\n}x${C}${\n  D\n  // d\n}`;',
		).typeAnnotation;

		expect(commentsOf(literal.expressions[0]).trailing).toEqual([' b']);
		expect(commentsOf(literal.expressions[1]).leading).toEqual([' c']);
		expect(commentsOf(literal.expressions[2]).trailing).toEqual([' d']);
	});

	it('leads the lookup with a comment on its own line before its name', () => {
		const statement = firstStatement('item\n  // c\n  .foo();');
		const member = statement.expression.callee;

		expect(commentsOf(member).leading).toEqual([' c']);
		expect(commentsOf(member.property).leading).toBeUndefined();
	});

	it('trails the union member before a comment on its own line', () => {
		const union = firstStatement('type K =\n  | A\n  // c\n  | B;').typeAnnotation;

		expect(commentsOf(union.types[0]).trailing).toEqual([' c']);
		expect(commentsOf(union.types[1]).leading).toBeUndefined();
	});

	it('marks the union member after a prettier-ignore comment on its own line', () => {
		const union = firstStatement('type K =\n  | A\n  // prettier-ignore\n  | B;').typeAnnotation;
		const [comment] = /** @type {any[]} */ (union.types[0].trailingComments);

		expect(comment.value).toBe(' prettier-ignore');
		expect(comment.unignore).toBe(true);
		expect(union.types[0].metadata?.prettierIgnore).toBeUndefined();
		expect(union.types[1].metadata.prettierIgnore).toBe(true);
	});

	it('marks the first member of a union after a prettier-ignore comment on its own line', () => {
		const union = firstStatement('type K =\n  // prettier-ignore\n  | A\n  | B;').typeAnnotation;

		expect(commentsOf(union).leading).toEqual([' prettier-ignore']);
		expect(union.types[0].metadata.prettierIgnore).toBe(true);
		expect(union.types[1].metadata?.prettierIgnore).toBeUndefined();
	});

	// Prettier's parsers keep no node for a type's parentheses
	it('marks the first member of a union in parentheses after a prettier-ignore comment on its own line', () => {
		const type = firstStatement('type K =\n  // prettier-ignore\n  ((A | B));').typeAnnotation;
		const union = type.typeAnnotation.typeAnnotation;

		expect(type.leadingComments[0].unignore).toBe(true);
		expect(union.types[0].metadata.prettierIgnore).toBe(true);
		expect(union.types[1].metadata?.prettierIgnore).toBeUndefined();
	});

	it('leaves a prettier-ignore comment that ends a union member on that member', () => {
		const union = firstStatement('type K =\n  | A // prettier-ignore\n  | B;').typeAnnotation;
		const [comment] = /** @type {any[]} */ (union.types[0].trailingComments);

		expect(comment.unignore).toBeUndefined();
		expect(union.types[1].metadata?.prettierIgnore).toBeUndefined();
	});

	it('leads the first member of a union with a block comment right before it', () => {
		const union = firstStatement('type K = /* c */ A | B;').typeAnnotation;

		expect(commentsOf(union.types[0]).leading).toEqual([' c ']);
		expect(commentsOf(union).leading).toBeUndefined();
	});

	it('moves a comment between a class heading and its body into the body', () => {
		const withMember = firstStatement('class A extends B // c\n{\n  x = 1;\n}');
		const empty = firstStatement('interface I extends J // c\n{}');

		expect(commentsOf(withMember.superClass).trailing).toBeUndefined();
		expect(commentsOf(withMember.body.body[0]).leading).toEqual([' c']);
		expect(commentsOf(empty.extends[0]).trailing).toBeUndefined();
		expect(commentsOf(empty.body).inner).toEqual([' c']);
	});

	it('trails the class name with a comment before the first implements type', () => {
		const declaration = firstStatement('class C implements\n  // c\n  D, E {}');

		expect(commentsOf(declaration.id).trailing).toEqual([' c']);
		expect(commentsOf(declaration.implements[0]).leading).toBeUndefined();
	});

	// Prettier's dangling comment marked `implements`
	it('keeps a comment before implements in a class with no name on the class', () => {
		const { init } = firstStatement('const X = class\n  // c\n  implements D, E {};')
			.declarations[0];

		expect(commentsOf(init).inner).toEqual([' c']);
		expect(commentsOf(init.implements[0]).leading).toBeUndefined();
	});

	// Without a `;`, the declaration ends at the `)`, and the parenthesized
	// value ends before it
	it('trails the declaration with a comment after the ) that ends it', () => {
		const [first, second] = /** @type {any[]} */ (
			parseModule('const x = a | (b >> 6) // c\nconst y = (a >> 6) // d\n', 'App.ts').body
		);

		expect(commentsOf(first).trailing).toEqual([' c']);
		expect(commentsOf(first.declarations[0].init.right).trailing).toBeUndefined();
		expect(commentsOf(second).trailing).toEqual([' d']);
		expect(commentsOf(second.declarations[0].init).trailing).toBeUndefined();
	});

	// Like Prettier's `getSortedChildNodes`, the walker visits a node's
	// children in source order, whatever order the parser adds their keys in
	it.each([
		['the type arguments of a call', 'f<\n  // c\n  A\n>(1);', 'expression.typeArguments.params.0'],
		[
			'the type arguments of a tagged template',
			'tag</* c */ T>`x`;',
			'expression.typeArguments.params.0',
		],
		['the test of a switch case', 'switch (x) {\n  case /* c */ 1:\n    y;\n}', 'cases.0.test'],
		[
			'the type parameters of an arrow function',
			'const f = </* c */ T,>(a: T): T => a;',
			'declarations.0.init.typeParameters.params.0',
		],
		[
			'the parameters of a generic arrow function',
			'const f = <T,>(/* c */ a: T): T => a;',
			'declarations.0.init.params.0',
		],
	])('leads the node after a comment in %s', (_, source, path) => {
		const statement = firstStatement(source);
		const node = path.split('.').reduce((parent, key) => parent[key], statement);

		expect(commentsOf(node).leading).toEqual([source.includes('//') ? ' c' : ' c ']);
	});

	it('keeps a comment in the type arguments of a call off its arguments', () => {
		const { expression } = firstStatement('dual<\n  /** a */\n  A,\n  /** b */\n  B\n>(2, f);');

		expect(commentsOf(expression.typeArguments.params[0]).leading).toEqual(['* a ']);
		expect(commentsOf(expression.typeArguments.params[1]).leading).toEqual(['* b ']);
		expect(commentsOf(expression.arguments[0]).leading).toBeUndefined();
	});

	// Prettier's `handleTryStatementComments`
	it('moves a comment between the blocks of a try statement into the next block', () => {
		const statement = firstStatement(
			'try {\n  a();\n} // c\ncatch (e) {\n  b();\n}\n// d\nfinally {}',
		);

		expect(commentsOf(statement.block).trailing).toBeUndefined();
		expect(commentsOf(statement.handler).leading).toBeUndefined();
		expect(commentsOf(statement.handler.body.body[0]).leading).toEqual([' c']);
		expect(commentsOf(statement.finalizer).inner).toEqual([' d']);
	});

	it('trails the catch parameter with a comment before the catch body', () => {
		const statement = firstStatement('try {\n  a();\n} catch (e) // c\n{\n  b();\n}');

		expect(commentsOf(statement.handler.param).trailing).toEqual([' c']);
		expect(commentsOf(statement.handler.body.body[0]).leading).toBeUndefined();
	});

	it('moves a comment before a template @pending block into it', () => {
		const [fn] = /** @type {any[]} */ (
			parseModule(
				'function A() @{\n  @try {\n    <B />\n  } // c\n  @pending {\n    <p />\n  }\n}',
				'App.tsrx',
			).body
		);
		const directive = fn.body.render;

		expect(commentsOf(directive.block).trailing).toBeUndefined();
		expect(commentsOf(directive.pending.body[0]).leading).toEqual([' c']);
	});

	it('trails the last parameter with the comments before a trailing comma', () => {
		const [fn] = /** @type {any[]} */ (
			parseModule('function f(\n  a,\n  b /* c */, /* d */\n) {}', 'App.ts').body
		);

		expect(commentsOf(fn.params[1]).trailing).toEqual([' c ', ' d ']);
		expect(commentsOf(fn).inner).toBeUndefined();
	});

	// Prettier's `handleConditionalExpressionComments` and its default for a
	// comment at the end of a line
	it('trails the node before a comment at the end of the line of a ? or :', () => {
		const { init } = firstStatement('const x = cond ? // a\n  b : // c\n  d;').declarations[0];
		const type = firstStatement('type X = A extends B ? // a\n  C : D;').typeAnnotation;

		expect(commentsOf(init.test).trailing).toEqual([' a']);
		expect(commentsOf(init.consequent).trailing).toEqual([' c']);
		expect(commentsOf(init.consequent).leading).toBeUndefined();
		expect(commentsOf(type.extendsType).trailing).toEqual([' a']);
	});

	it('leads the branch after a comment on its own line in a conditional', () => {
		const { init } = firstStatement('const x = cond ?\n  // a\n  b : c;').declarations[0];

		expect(commentsOf(init.consequent).leading).toEqual([' a']);
	});

	// Prettier's export starts at the decorators written before it
	it('trails the last decorator with a comment before the class keyword of an export', () => {
		const [named, other] = /** @type {any[]} */ (
			parseModule('@dec export /* c */ class A {}\n@dec\n// d\nexport class B {}', 'App.ts').body
		);

		expect(commentsOf(named.declaration.decorators[0]).trailing).toEqual([' c ']);
		expect(commentsOf(named.declaration.id).leading).toBeUndefined();
		expect(commentsOf(other.declaration.decorators[0]).trailing).toEqual([' d']);
		expect(commentsOf(other).leading).toBeUndefined();
	});

	// Prettier's `handleMethodNameComments`
	it('trails the decorator of a class member with a comment before its modifiers', () => {
		const [field, accessor, method, inline] = firstStatement(
			'class A {\n  @a\n  // b\n  static b;\n  @c\n  /* d */\n  accessor d;\n  @e // f\n  public static f() {}\n  @g /* h */ static h;\n}',
		).body.body;

		expect(commentsOf(field.decorators[0]).trailing).toEqual([' b']);
		expect(commentsOf(field.key).leading).toBeUndefined();
		expect(commentsOf(accessor.decorators[0]).trailing).toEqual([' d ']);
		expect(commentsOf(method.decorators[0]).trailing).toEqual([' f']);
		// A comment with code on both sides trails the decorator by the tie-break
		expect(commentsOf(inline.decorators[0]).trailing).toEqual([' h ']);
		expect(commentsOf(inline.key).leading).toBeUndefined();
	});

	it('leads the key of a class member with a comment between its modifiers and the key', () => {
		const [field] = firstStatement('class A {\n  @a static /* b */ b;\n}').body.body;

		expect(commentsOf(field.decorators[0]).trailing).toBeUndefined();
		expect(commentsOf(field.key).leading).toEqual([' b ']);
	});

	// Prettier's `locStart` starts a node at its first decorator, which the
	// parser keeps outside a parameter's span
	it('keeps the comments after a parameter decorator in the parameter', () => {
		const [method, ctor] = firstStatement(
			'class A {\n  m(@a(/* a */ x) /* b */ y) {}\n  constructor(\n    @c\n    // c\n    private c: T,\n    @d /* d */ readonly d = 1,\n  ) {}\n}',
		).body.body;
		const [parameter] = method.value.params;
		const [property, withDefault] = ctor.value.params;

		expect(commentsOf(parameter.decorators[0].expression.arguments[0]).leading).toEqual([' a ']);
		expect(commentsOf(parameter.decorators[0]).trailing).toEqual([' b ']);
		expect(commentsOf(parameter).leading).toBeUndefined();
		expect(commentsOf(property.parameter.decorators[0]).trailing).toEqual([' c']);
		expect(commentsOf(property).leading).toBeUndefined();
		expect(commentsOf(withDefault.parameter.decorators[0]).trailing).toEqual([' d ']);
		expect(commentsOf(withDefault).leading).toBeUndefined();
	});

	// Prettier's tie-break, with the name after the comment
	it('leads the parameter of a parameter property with a comment between its modifiers and name', () => {
		const [ctor] = firstStatement(
			'class A {\n  constructor(@a /* a */ private /* b */ readonly /* c */ x: T, @d private /* d */ y) {}\n}',
		).body.body;
		const [first, second] = ctor.value.params;

		expect(commentsOf(first.parameter.decorators[0]).trailing).toEqual([' a ', ' b ']);
		expect(commentsOf(first.parameter).leading).toEqual([' c ']);
		expect(commentsOf(second.parameter.decorators[0]).trailing).toBeUndefined();
		expect(commentsOf(second.parameter).leading).toEqual([' d ']);
	});

	it('leads the type annotation of an object pattern with a comment before its colon', () => {
		const { id } = firstStatement('const { a } /* c */ : T = o;').declarations[0];

		expect(commentsOf(id.typeAnnotation).leading).toEqual([' c ']);
		expect(commentsOf(id.properties[0]).trailing).toBeUndefined();
	});

	// Prettier's `breakTies`: a comment with code on both sides leads the node
	// after it when only whitespace or `(` sits between them, and trails the
	// node before it otherwise
	it('leads the node after a comment with only whitespace between them', () => {
		const tagged = firstStatement('tag<T>/* c */`x`;').expression;
		const sequence = firstStatement('x = (a, /* c */ b);').expression.right;
		const property = firstStatement('class A {\n  x /* c */ : T;\n}').body.body[0];
		const rest = firstStatement('function f(...x /* c */ : T) {}').params[0];
		const signature = firstStatement('type F = (a: T) /* c */ => void;').typeAnnotation;

		expect(commentsOf(tagged.quasi).leading).toEqual([' c ']);
		expect(commentsOf(tagged.typeArguments).trailing).toBeUndefined();
		expect(commentsOf(sequence.expressions[1]).leading).toEqual([' c ']);
		expect(commentsOf(sequence.expressions[0]).trailing).toBeUndefined();
		expect(commentsOf(property.typeAnnotation).leading).toEqual([' c ']);
		expect(commentsOf(rest.typeAnnotation).leading).toEqual([' c ']);
		expect(commentsOf(signature.typeAnnotation).leading).toEqual([' c ']);
		expect(commentsOf(signature.parameters[0]).trailing).toBeUndefined();
	});

	it('trails the node before a comment with other code between it and the next node', () => {
		const [def, named] = firstStatement("import def, /* c */ { b } from 'mod';").specifiers;
		const { expression } = firstStatement('a /* a */ + /* b */ b;');
		const property = firstStatement('interface I {\n  x /* c */ : T;\n}').body.body[0];

		expect(commentsOf(def).trailing).toEqual([' c ']);
		expect(commentsOf(named).leading).toBeUndefined();
		expect(commentsOf(expression.left).trailing).toEqual([' a ']);
		expect(commentsOf(expression.right).leading).toEqual([' b ']);
		// Like Prettier's `canAttachComment`, the type annotation of a property
		// signature takes no comments, so the next node is its type
		expect(commentsOf(property.key).trailing).toEqual([' c ']);
	});

	// Like Prettier, whose `printCommentsForFunction` prints the comment inside
	// the parentheses of a function called right away or used as a tag
	it('trails a function called right away or used as a tag with a comment before its )', () => {
		const arrow = firstStatement('(m => m /* c */)(x);').expression;
		const fn = firstStatement('(function () {} /* a */ /* b */)(x);').expression;
		const tag = firstStatement('(m => m /* c */)`x`;').expression;
		const plain = firstStatement('(a /* c */)(x);').expression;

		expect(commentsOf(arrow.callee).trailing).toEqual([' c ']);
		expect(commentsOf(arrow.arguments[0]).leading).toBeUndefined();
		expect(commentsOf(fn.callee).trailing).toEqual([' a ', ' b ']);
		expect(commentsOf(tag.tag).trailing).toEqual([' c ']);
		expect(commentsOf(tag.quasi).leading).toBeUndefined();
		// Any other callee keeps the comment's place (see `breakTies`)
		expect(commentsOf(plain.arguments[0]).leading).toEqual([' c ']);
	});

	it('trails the name of a function or method with a comment before its (', () => {
		const fn = firstStatement('function f /* c */ (a) {}');
		const { init } = firstStatement('const o = { m /* c */ (a) {} };').declarations[0];

		expect(commentsOf(fn.id).trailing).toEqual([' c ']);
		expect(commentsOf(fn.params[0]).leading).toBeUndefined();
		expect(commentsOf(init.properties[0].key).trailing).toEqual([' c ']);
	});

	// Prettier's `handleAssignmentPatternComments` and its default for a
	// comment at the end of a line
	it('leads a default value pattern with a comment on its own line in it', () => {
		const fn = firstStatement(
			'function f(\n  a = (\n    // c\n    1\n  ),\n  b = // d\n  2,\n) {}',
		);
		const [first, second] = fn.params;

		expect(commentsOf(first).leading).toEqual([' c']);
		expect(commentsOf(first.right).leading).toBeUndefined();
		expect(commentsOf(second.left).trailing).toEqual([' d']);
		expect(commentsOf(second.right).leading).toBeUndefined();
	});

	it('leads a parameter property with a comment on its own line in its default value', () => {
		const constructor = firstStatement(
			'class A {\n  constructor(\n    private a = (\n      // c\n      1\n    ),\n  ) {}\n}',
		).body.body[0];
		const [param] = constructor.value.params;

		expect(commentsOf(param).leading).toEqual([' c']);
		expect(commentsOf(param.parameter).leading).toBeUndefined();
	});

	it('leaves the comments around the key of a shorthand property with a default value to the default', () => {
		const { id } = firstStatement('const { a /* c */ = 1 } = x;').declarations[0];
		const [property] = id.properties;

		expect(commentsOf(property.key).trailing).toBeUndefined();
		expect(commentsOf(property.value.left).trailing).toEqual([' c ']);
	});

	it('trails an arrow function body that is an element with a comment below it', () => {
		const element = firstStatement('const f = () => (\n  <Note />\n  // c\n);').declarations[0];
		const other = firstStatement('const f = () => (\n  a\n  // c\n);\n');

		expect(commentsOf(element.init.body).trailing).toEqual([' c']);
		expect(commentsOf(other.declarations[0].init.body).trailing).toBeUndefined();
		expect(commentsOf(other).trailing).toEqual([' c']);
	});

	// Prettier's default for a comment at the end of a line
	it('trails the last parameter with a comment at the end of the line after its )', () => {
		const fn = firstStatement('function f(a) // c\n  : T {}');
		const signature = firstStatement('interface I {\n  m(a: T) // c\n  : void;\n}').body.body[0];
		const noParams = firstStatement('function f() // c\n  : T {}');

		expect(commentsOf(fn.params[0]).trailing).toEqual([' c']);
		expect(commentsOf(fn.returnType).leading).toBeUndefined();
		expect(commentsOf(signature.parameters[0]).trailing).toEqual([' c']);
		expect(commentsOf(noParams.id).trailing).toEqual([' c']);
	});

	// Prettier's `babel` parser keeps a JSDoc cast's parentheses as a
	// `ParenthesizedExpression`, and the comments after its expression inside
	// it trail that expression
	it('trails the cast value with the comments inside the parentheses of its cast', () => {
		const declaration = firstStatement('const a = /** @type {X} */ (foo /* c */) /* d */;');
		const stacked = firstStatement(
			'x = /** @type {A} */ (/** @type {B} */ (foo /* b */) /* a */);',
		);
		const awaited = firstStatement('x = /** @type {X} */ (await foo // c\n);');
		const superClass = firstStatement('class A extends /** @type {X} */ (B // c\n) {}');

		expect(commentsOf(declaration.declarations[0].init).trailing).toEqual([' c ']);
		expect(commentsOf(declaration).trailing).toEqual([' d ']);
		expect(commentsOf(stacked.expression.right).trailing).toEqual([' b ', ' a ']);
		expect(commentsOf(awaited.expression.right).trailing).toEqual([' c']);
		expect(commentsOf(awaited.expression.right.argument).trailing).toBeUndefined();
		expect(commentsOf(awaited).trailing).toBeUndefined();
		expect(commentsOf(superClass.superClass).trailing).toEqual([' c']);
		expect(commentsOf(superClass.body).inner).toBeUndefined();
	});

	// Prettier's `handleCommentInEmptyParens`
	it('keeps a comment in empty parameter parentheses on the function or signature', () => {
		const fn = firstStatement('function f(/* c */): T {}');
		const type = firstStatement('type F = (/* c */) => void;').typeAnnotation;
		const signature = firstStatement('interface I {\n  m(/* c */);\n}').body.body[0];

		expect(commentsOf(fn).inner).toEqual([' c ']);
		expect(commentsOf(fn.returnType).leading).toBeUndefined();
		expect(commentsOf(type).inner).toEqual([' c ']);
		expect(commentsOf(signature).inner).toEqual([' c ']);
		expect(commentsOf(signature.key).trailing).toBeUndefined();
	});

	it('trails the type parameter of a mapped type with a comment after the type its key ranges over', () => {
		const type = firstStatement('type M = { [K in keyof T /* c */]: T[K] };').typeAnnotation;
		const endOfLine = firstStatement('type M = {\n  [K in T] // c\n  : T[K];\n};').typeAnnotation;

		expect(commentsOf(type.typeParameter).trailing).toEqual([' c ']);
		const ownLine = firstStatement('type M = {\n  [K in T\n  // c\n  ]: T[K];\n};').typeAnnotation;

		expect(commentsOf(endOfLine.typeParameter).trailing).toEqual([' c']);
		expect(commentsOf(endOfLine.typeAnnotation).leading).toBeUndefined();
		expect(commentsOf(ownLine.typeParameter).trailing).toEqual([' c']);
	});

	// Prettier's parsers keep a type parameter's name as a node, which takes
	// the comments around it; this parser keeps it as a string
	it('keeps the comments around the name of a type parameter on the type parameter', () => {
		const [constrained, defaulted] = firstStatement(
			'function f<const /* a */ T /* b */ extends /* c */ U, K // d\n  = V>() {}',
		).typeParameters.params;
		const [modifier] = firstStatement('type A<in out /* a */ T> = T;').typeParameters.params;
		const mapped = firstStatement('type M = { [K /* a */ in /* b */ T]: T[K] };').typeAnnotation;

		expect(commentsOf(constrained).inner).toEqual([' a ', ' b ']);
		expect(commentsOf(constrained.constraint).leading).toEqual([' c ']);
		expect(commentsOf(defaulted).inner).toEqual([' d']);
		expect(commentsOf(defaulted.default).leading).toBeUndefined();
		expect(commentsOf(modifier).inner).toEqual([' a ']);
		expect(commentsOf(modifier).trailing).toBeUndefined();
		expect(commentsOf(mapped.typeParameter).inner).toEqual([' a ']);
		expect(commentsOf(mapped.typeParameter.constraint).leading).toEqual([' b ']);
	});

	it('leads the constraint with a block comment on its own line before the extends of a type parameter', () => {
		const [parameter] = firstStatement('function f<\n  T\n  /* a */ extends U,\n>() {}')
			.typeParameters.params;
		const [lineComment] = firstStatement('function f<\n  T\n  // a\n  extends U,\n>() {}')
			.typeParameters.params;

		expect(commentsOf(parameter).inner).toBeUndefined();
		expect(commentsOf(parameter.constraint).leading).toEqual([' a ']);
		// Prettier moves a line comment there after the name on its next pass
		expect(commentsOf(lineComment).inner).toEqual([' a']);
		expect(commentsOf(lineComment.constraint).leading).toBeUndefined();
	});

	// Prettier prints the arrow function's body without its parentheses, and
	// the comment after it before the `;`, where its next pass moves it after
	it('trails the statement with a comment after a parenthesized arrow function body', () => {
		const statement = firstStatement('const f = () => (\n  a /* c */\n);');
		const conditional = firstStatement('const f = () => (a ? b : c /* c */);');

		expect(commentsOf(statement).trailing).toEqual([' c ']);
		expect(commentsOf(statement.declarations[0].init.body).trailing).toBeUndefined();
		expect(commentsOf(conditional).trailing).toBeUndefined();
	});

	// Prettier's `handleParenthesizedExpressionTrailingComment`
	it('trails the last expression of a parenthesized sequence or the right side of an assignment with a comment after it', () => {
		const arrow = firstStatement('const f = () => (a = b /* c */);').declarations[0].init;
		const declarator = firstStatement('const x = (a, b /* c */);').declarations[0];
		const returned = firstStatement('function f() {\n  return (a, b /* c */);\n}').body.body[0];
		const assigned = firstStatement('x = (a, b /* c */);');
		const statement = firstStatement('(a, b /* c */);');

		expect(commentsOf(arrow.body.right).trailing).toEqual([' c ']);
		expect(commentsOf(declarator.init.expressions[1]).trailing).toEqual([' c ']);
		expect(commentsOf(declarator.init).trailing).toBeUndefined();
		expect(commentsOf(returned.argument.expressions[1]).trailing).toEqual([' c ']);
		expect(commentsOf(assigned.expression.right.expressions[1]).trailing).toEqual([' c ']);
		expect(commentsOf(statement).trailing).toEqual([' c ']);
		expect(commentsOf(statement.expression).trailing).toBeUndefined();
	});

	// Prettier prints these after the parentheses, or the value without them,
	// and its next pass moves them after the `;`
	it('trails the statement with a comment after a parenthesized throw argument or chained assignment', () => {
		const thrown = firstStatement('throw (a, b /* c */);');
		const chained = firstStatement('x = (y = z /* c */);');
		const lineComment = firstStatement('const x = (a, b // c\n);');

		expect(commentsOf(thrown).trailing).toEqual([' c ']);
		expect(commentsOf(chained).trailing).toEqual([' c ']);
		expect(commentsOf(lineComment).trailing).toEqual([' c']);
	});

	// Prettier prints these before the `;`, after the parentheses around the
	// operand, and its next pass moves them after it (#622)
	it('trails the statement with a comment in the parentheses at the end of a binary or logical value', () => {
		const declared = firstStatement('const x = a || (b /* c */);');
		const nested = firstStatement('x = a * (b + (c /* c */));');
		const lineComment = firstStatement('x = a + (b // c\n);');
		const withoutSemicolon = firstStatement('const x = a || (b /* c */)\nfoo()');

		expect(commentsOf(declared).trailing).toEqual([' c ']);
		expect(commentsOf(declared.declarations[0].init.right).trailing).toBeUndefined();
		expect(commentsOf(nested).trailing).toEqual([' c ']);
		expect(commentsOf(lineComment).trailing).toEqual([' c']);
		expect(commentsOf(withoutSemicolon).trailing).toEqual([' c ']);
	});

	// The printer prints these in the parentheses around the argument when it
	// breaks, and after the `;` when it doesn't
	it('trails a binary or logical return argument with a comment in the parentheses at its end', () => {
		const returned = firstStatement('function f() {\n  return a || (b /* c */);\n}').body.body[0];
		const own = firstStatement('function f() {\n  return (a || b /* c */) /* d */;\n}').body
			.body[0];

		expect(commentsOf(returned.argument).trailing).toEqual([' c ']);
		expect(commentsOf(returned).trailing).toBeUndefined();
		expect(commentsOf(own.argument).trailing).toEqual([' c ']);
		expect(commentsOf(own).trailing).toEqual([' d ']);
	});

	it('keeps a comment in the parentheses of a JSDoc cast or an element at the end of a value', () => {
		const cast = firstStatement('x = a || /** @type {T} */ (b /* c */);');
		const element = firstStatement('x = a && (\n  <Note /> // c\n);');

		expect(commentsOf(cast).trailing).toBeUndefined();
		expect(commentsOf(element).trailing).toBeUndefined();
		expect(commentsOf(element.expression.right.right).trailing).toEqual([' c']);
	});

	// Prettier's next passes find it after the parentheses, and a line
	// comment after the operator that follows them (#626)
	it('trails the left operand of the next operator with a comment before the ) of its last operand', () => {
		const statement = firstStatement('x = 30 * (month - 1 // c\n) + day;');
		const block = firstStatement('x = (a && (b /* c */)) || d;');
		const call = firstStatement('x = f(a // c\n) + d;');

		expect(commentsOf(statement.expression.right.left).trailing).toEqual([' c']);
		expect(commentsOf(statement.expression.right.left.right).trailing).toBeUndefined();
		expect(commentsOf(block.expression.right.left).trailing).toEqual([' c ']);
		expect(commentsOf(call.expression.right.left.arguments[0]).trailing).toEqual([' c']);
	});

	// Prettier prints these before the `;`, after the parentheses around the
	// alternate, and its next pass moves them after it (#674)
	it('trails the statement with a comment in the parentheses at the end of a conditional value', () => {
		const declared = firstStatement('const x = a ? b : (c /* c */);');
		const lineComment = firstStatement('const x = a ? b : (c // c\n);');
		const operand = firstStatement('x = a || (b ? c : (d /* c */));');
		const arrow = firstStatement('const f = () => a ? b : (c // c\n);');

		expect(commentsOf(declared).trailing).toEqual([' c ']);
		expect(commentsOf(declared.declarations[0].init.alternate).trailing).toBeUndefined();
		expect(commentsOf(lineComment).trailing).toEqual([' c']);
		expect(commentsOf(operand).trailing).toEqual([' c ']);
		expect(commentsOf(arrow).trailing).toEqual([' c']);
	});

	// Prettier prints a conditional arrow function body in parentheses when it
	// doesn't break, and a JSX mode branch when it does
	it('keeps a comment in the parentheses a conditional prints around its alternate or itself', () => {
		const arrow = firstStatement('const f = () => a ? b : (c /* c */);');
		const after = firstStatement('const f = () => a ? b : (c /* c */) // d\n;');
		const jsx = firstStatement('const x = a ? <div /> : (c // c\n);');

		expect(commentsOf(arrow).trailing).toBeUndefined();
		expect(commentsOf(arrow.declarations[0].init.body.alternate).trailing).toEqual([' c ']);
		expect(commentsOf(after).trailing).toEqual([' d']);
		expect(commentsOf(after.declarations[0].init.body.alternate).trailing).toEqual([' c ']);
		expect(commentsOf(jsx).trailing).toBeUndefined();
		expect(commentsOf(jsx.declarations[0].init.alternate).trailing).toEqual([' c']);
	});

	// Prettier prints it after the `;`, on a line of its own, and its next
	// pass joins the value it breaks (#691)
	it('trails the statement with a comment on its own line in the parentheses at the end of its value', () => {
		const declared = firstStatement('const x = a || (b\n/* c */);');
		const both = firstStatement('x = a + (b // c\n// d\n);');
		const returned = firstStatement('function f() {\n  return a || (b\n  // c\n  );\n}').body
			.body[0];
		const element = firstStatement('(<div />\n// c\n);');

		expect(commentsOf(declared).trailing).toEqual([' c ']);
		expect(commentsOf(declared.declarations[0].init.right).trailing).toBeUndefined();
		expect(commentsOf(both).trailing).toEqual([' c', ' d']);
		expect(commentsOf(returned.argument).trailing).toEqual([' c']);
		expect(commentsOf(element).trailing).toBeUndefined();
		expect(commentsOf(element.expression).trailing).toEqual([' c']);
	});

	// Prettier prints it after the `,`, and its next pass joins the value it
	// breaks (#677)
	it('trails a declarator with a line comment in the parentheses at the end of its value before a ,', () => {
		const statement = firstStatement('const x = (a, b /* c */ // d\n), y = 1;');
		const operand = firstStatement('const x = 1, y = a || (b // d\n), z = 2;');
		const ownLine = firstStatement('const x = a || (b\n// d\n), y = 1;');

		expect(commentsOf(statement.declarations[0]).trailing).toEqual([' d']);
		expect(commentsOf(statement.declarations[0].init.expressions[1]).trailing).toEqual([' c ']);
		expect(commentsOf(operand.declarations[1]).trailing).toEqual([' d']);
		expect(commentsOf(ownLine.declarations[0]).trailing).toBeUndefined();
	});

	// Prettier's next pass moves the line comment alone after the `;` (#624)
	it('trails the statement with a line comment after block comments at the end of a parenthesized sequence', () => {
		const statement = firstStatement('const x = (a, b /* c */ // d\n);');

		expect(commentsOf(statement.declarations[0].init.expressions[1]).trailing).toEqual([' c ']);
		expect(commentsOf(statement).trailing).toEqual([' d']);
	});

	// Prettier's next pass finds it before the `)` around the arrow function,
	// which takes it (#634)
	it('trails an arrow function called right away with a comment after its parenthesized body', () => {
		const called = firstStatement('((a) => (b /* c */))(1);');
		const conditional = firstStatement('((a) => (a ? b : c /* c */))(1);');

		expect(commentsOf(called.expression.callee).trailing).toEqual([' c ']);
		expect(commentsOf(called.expression.callee.body).trailing).toBeUndefined();
		expect(commentsOf(conditional.expression.callee.body).trailing).toEqual([' c ']);
		expect(commentsOf(conditional.expression.callee).trailing).toBeUndefined();
	});

	// Prettier's next passes put it on a line of its own after the body, and
	// then give it to the first argument, or, with no argument, never end
	// (#676)
	it('leads the first argument with a comment after the last body of a chain called right away', () => {
		const called = firstStatement('((a) => (b) => (c /* c */))(1);').expression;
		const unparenthesized = firstStatement('(\n  (a) => (b) =>\n    c /* c */\n)(1);').expression;
		const bare = firstStatement('((a) => (b) => (c /* c */))();').expression;
		const object = firstStatement('((a) => (b) => ({} /* c */))(1);').expression;

		expect(commentsOf(called.arguments[0]).leading).toEqual([' c ']);
		expect(called.arguments[0].leadingComments?.[0]?.ownLine).toBe(true);
		expect(commentsOf(called.callee.body.body).trailing).toBeUndefined();
		expect(commentsOf(unparenthesized.arguments[0]).leading).toEqual([' c ']);
		expect(commentsOf(unparenthesized.callee).trailing).toBeUndefined();
		expect(commentsOf(bare.callee.body).trailing).toEqual([' c ']);
		expect(commentsOf(object.callee).trailing).toEqual([' c ']);
	});

	// Prettier's next pass finds it before the `)` around the arrow function,
	// which prints it after its parentheses, where the pass after that gives
	// it to the first argument of a `new` (#683, #760)
	it('trails an arrow function in parentheses with a comment after its parenthesized body', () => {
		const constructed = firstStatement('new ((a) => (b /* c */))(1);').expression;
		const bare = firstStatement('new ((a) => (b /* c */))();').expression;
		const member = firstStatement('((a) => (b /* c */)).call(x);').expression;
		const chain = firstStatement('((a) => (b) => (c /* c */)).call(x);').expression;
		const operand = firstStatement('((a) => (b /* c */)) || x;').expression;
		const line = firstStatement('((a) => (b // c\n)).call(x);').expression;

		expect(commentsOf(constructed.arguments[0]).leading).toEqual([' c ']);
		expect(constructed.arguments[0].leadingComments?.[0]?.ownLine).toBeUndefined();
		expect(commentsOf(bare.callee).trailing).toEqual([' c ']);
		expect(commentsOf(member.callee.object).trailing).toEqual([' c ']);
		expect(commentsOf(member.callee.object.body).trailing).toBeUndefined();
		expect(commentsOf(chain.callee.object).trailing).toEqual([' c ']);
		expect(commentsOf(operand.left).trailing).toEqual([' c ']);
		expect(commentsOf(line.callee.object.body).trailing).toEqual([' c']);
	});

	// Like Prettier, which ends these statements before their `;`
	it('trails the statement with a comment after a statement that is only its keyword, before its ;', () => {
		const loop = firstStatement('for (;;) continue // c\n;\nfoo();');
		const [, next] = parseModule('while (a) break /* c */\n;\nfoo();', 'App.ts').body;
		const returned = firstStatement('function f() {\n  return // c\n  ;\n  foo();\n}').body.body[0];
		const debug = firstStatement('debugger /* c */ /* d */\n;');

		expect(commentsOf(loop).trailing).toEqual([' c']);
		expect(commentsOf(loop.body).trailing).toBeUndefined();
		expect(commentsOf(next).leading).toBeUndefined();
		expect(commentsOf(returned).trailing).toEqual([' c']);
		expect(commentsOf(debug).trailing).toEqual([' c ', ' d ']);
	});

	it('trails the constraint of a type parameter with a comment at the end of the line of its =', () => {
		const [parameter] = firstStatement('type A<B extends C = // c\n  D> = R;').typeParameters
			.params;
		const [ignored] = firstStatement('type A<B extends C = // prettier-ignore\n  D> = R;')
			.typeParameters.params;

		expect(commentsOf(parameter.constraint).trailing).toEqual([' c']);
		expect(commentsOf(parameter.default).leading).toBeUndefined();
		expect(commentsOf(ignored.default).leading).toEqual([' prettier-ignore']);
	});

	// Prettier moves these after the constraint on its next pass
	it('trails the constraint of a type parameter with a line comment on its own line around its =', () => {
		const [after] = firstStatement('type A<B extends C =\n  // c\n  D> = R;').typeParameters.params;
		const [second] = firstStatement('type A<B extends C = // a\n  // b\n  D> = R;').typeParameters
			.params;

		expect(commentsOf(after.constraint).trailing).toEqual([' c']);
		expect(commentsOf(after.default).leading).toBeUndefined();
		expect(commentsOf(second.constraint).trailing).toEqual([' a']);
		expect(commentsOf(second.default).leading).toEqual([' b']);
	});

	// Prettier's `handleAssignmentLikeComments`
	it('leads an object, array, or template value, or a type alias value, with a comment that ends the line of its =', () => {
		const object = firstStatement('const a = // c\n  { a: 1 };').declarations[0];
		const before = firstStatement('let a // c\n= [1];').declarations[0];
		const assigned = firstStatement('a = // c\n  `x`;').expression;
		const block = firstStatement('const a = /* c */\n  b;').declarations[0];
		const alias = firstStatement('type A = // c\n  B;');
		const aliasBefore = firstStatement('type A<T> // c\n= B;');
		const aliasName = firstStatement('type A // c\n<T> = B;');
		const union = firstStatement('type A = /* c */ B | C;');

		expect(commentsOf(object.init).leading).toEqual([' c']);
		expect(commentsOf(object.id).trailing).toBeUndefined();
		expect(commentsOf(before.init).leading).toEqual([' c']);
		expect(commentsOf(before.id).trailing).toBeUndefined();
		expect(commentsOf(assigned.right).leading).toEqual([' c']);
		expect(commentsOf(block.init).leading).toEqual([' c ']);
		expect(commentsOf(alias.typeAnnotation).leading).toEqual([' c']);
		// Prettier's default gives these to the name first, and its next pass
		// to the value
		expect(commentsOf(aliasBefore.typeAnnotation).leading).toEqual([' c']);
		expect(commentsOf(aliasName.typeAnnotation).leading).toEqual([' c']);
		expect(commentsOf(aliasName.id).trailing).toBeUndefined();
		expect(commentsOf(union.typeAnnotation.types[0]).leading).toEqual([' c ']);
	});

	it('trails the left side with a line comment at the end of the line of an = before any other value', () => {
		const call = firstStatement('const a = // c\n  foo();').declarations[0];
		const logical = firstStatement('a = // c\n  b || c;').expression;
		const cast = firstStatement('const a = // c\n  /** @type {X} */ ({});').declarations[0];
		const both = firstStatement('const a = /* a */ // b\n  value;').declarations[0];
		const field = firstStatement('class A {\n  f = // c\n    1;\n  g = /* c */\n    2;\n}').body
			.body;

		expect(commentsOf(call.id).trailing).toEqual([' c']);
		expect(commentsOf(call.init).leading).toBeUndefined();
		expect(commentsOf(logical.left).trailing).toEqual([' c']);
		expect(commentsOf(cast.id).trailing).toEqual([' c']);
		expect(commentsOf(both.id).trailing).toEqual([' b']);
		expect(commentsOf(both.init).leading).toEqual([' a ']);
		expect(commentsOf(field[0].key).trailing).toEqual([' c']);
		expect(commentsOf(field[1].key).trailing).toEqual([' c ']);
		expect(commentsOf(field[1].value).leading).toBeUndefined();
	});

	// Prettier's `handlePropertyComments`
	it('leads an object property with a comment that ends a line inside it', () => {
		const [line, block, method] = firstStatement(
			'const o = {\n  a: // c\n    1,\n  b: /* c */\n    2,\n  m // c\n  () {},\n};',
		).declarations[0].init.properties;
		const [pattern] = firstStatement('const { a: // c\n  b } = x;').declarations[0].id.properties;
		const [kept] = firstStatement('const o = { a: /* c */ 1 };').declarations[0].init.properties;

		expect(commentsOf(line).leading).toEqual([' c']);
		expect(commentsOf(line.value).leading).toBeUndefined();
		expect(commentsOf(block).leading).toEqual([' c ']);
		expect(commentsOf(method).leading).toBeUndefined();
		expect(commentsOf(pattern).leading).toEqual([' c']);
		expect(commentsOf(kept).leading).toBeUndefined();
		expect(commentsOf(kept.value).leading).toEqual([' c ']);
	});

	it('trails an import attribute key or a for header clause with a comment that ends the line after it', () => {
		const [attribute] = firstStatement(
			'import a from "a" with { type: // c\n  "json" };',
		).attributes;
		const loop = firstStatement('for (let i = 0; // a\n  i < 1; // b\n  i++) {}');

		expect(commentsOf(attribute.key).trailing).toEqual([' c']);
		expect(commentsOf(attribute.value).leading).toBeUndefined();
		expect(commentsOf(loop.init).trailing).toEqual([' a']);
		expect(commentsOf(loop.test).leading).toBeUndefined();
		expect(commentsOf(loop.test).trailing).toEqual([' b']);
		expect(commentsOf(loop.update).leading).toBeUndefined();
	});
});

describe('keywordTokens parse option', () => {
	it('collects async/function keyword tokens from the lexer', () => {
		const source = `async function load() {}\nfunction plain() {}`;
		const ast = parseModule(source, 'App.ts', { keywordTokens: true });
		const tokens = ast.tsrx_keyword_tokens;
		assert_found(tokens);
		expect(tokens.map((t) => [t.value, t.start])).toEqual([
			['async', source.indexOf('async')],
			['function', source.indexOf('function')],
			['function', source.lastIndexOf('function')],
		]);
	});

	it('is immune to comments and irregular spacing between keywords', () => {
		// Offset arithmetic assumed one space; text search would match the
		// keyword inside the comment. The lexer sees through both.
		const source = `async /* function */   function load() {}`;
		const ast = parseModule(source, 'App.ts', { keywordTokens: true });
		const tokens = ast.tsrx_keyword_tokens;
		assert_found(tokens);
		expect(tokens.map((t) => [t.value, t.start])).toEqual([
			['async', 0],
			['function', source.lastIndexOf('function')],
		]);
	});

	it('does not collect tokens without the option', () => {
		const ast = parseModule(`function f() {}`, 'App.ts');
		expect(ast.tsrx_keyword_tokens).toBeUndefined();
	});
});

describe('multi-line JSX elements as attribute values', () => {
	// A paired element with element children spread over multiple lines inside an
	// attribute's `{ … }` container used to unbalance the tokenizer context stack:
	// the stale-text fixup before its closing tag popped the element's own
	// children context, so the token after the container's `}` (the tag's `>`,
	// `/>`, or a following attribute) tokenized as template text and failed.

	/**
	 * The `prop` attribute's value, asserted to be a `<div>` wrapping a `<span>`.
	 *
	 * @param {AST.TSRXJSXElement} element
	 */
	function expectDivSpanValue(element) {
		const value = as_type(attributeExpression(element.openingElement.attributes[0]), 'JSXElement');
		expect(openingName(value).name).toBe('div');
		expect(node_children(value).some((c) => c.type === 'JSXElement')).toBe(true);
	}

	it('parses one before other attributes of a self-closing tag', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div>
			<span>x</span>
		</div>}
		other={1}
	/>
}`,
			'Child',
		);
		expectDivSpanValue(element);
		const other = as_type(attributeExpression(element.openingElement.attributes[1]), 'Literal');
		expect(other.value).toBe(1);
	});

	it('parses one as the sole attribute of a self-closing tag', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div>
			<span>x</span>
		</div>}
	/>
}`,
			'Child',
		);
		expectDivSpanValue(element);
		expect(as_type(element.openingElement, 'JSXOpeningElement').selfClosing).toBe(true);
	});

	it('parses one on a paired tag with children', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div id="a">
			<span>x</span>
		</div>}
	>
		<i>child</i>
	</Child>
}`,
			'Child',
		);
		expectDivSpanValue(element);
		const child_element = as_type(
			found(node_children(element).find((c) => c.type === 'JSXElement')),
			'JSXElement',
		);
		expect(as_type(child_element.openingElement.name, 'JSXIdentifier').name).toBe('i');
	});

	// The stale-text fixup must keep one `tc_expr` context per element still open
	// inside the container — not a fixed count. Two levels of paired nesting and
	// a sibling element after a nested close each caught a wrong quota.

	it('parses two levels of paired nesting before another attribute', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div>
			<section>
				<span>x</span>
			</section>
		</div>}
		other={1}
	/>
}`,
			'Child',
		);
		expectDivSpanValue(element);
		const other = as_type(attributeExpression(element.openingElement.attributes[1]), 'Literal');
		expect(other.value).toBe(1);
	});

	it('parses two levels of paired nesting on a paired tag with children', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div>
			<section>
				<span>x</span>
			</section>
		</div>}
	>
		<i>child</i>
	</Child>
}`,
			'Child',
		);
		expectDivSpanValue(element);
		const child_element = as_type(
			found(node_children(element).find((c) => c.type === 'JSXElement')),
			'JSXElement',
		);
		expect(as_type(child_element.openingElement.name, 'JSXIdentifier').name).toBe('i');
	});

	it('parses a sibling element after a nested close inside the value', () => {
		const element = findElement(
			`export function App() @{
	<Child
		prop={<div>
			<span>x</span>
			<b>y</b>
		</div>}
		other={1}
	/>
}`,
			'Child',
		);
		const value = as_type(attributeExpression(element.openingElement.attributes[0]), 'JSXElement');
		const tags = node_children(value)
			.filter((c) => c.type === 'JSXElement')
			.map((c) => as_type(as_type(c, 'JSXElement').openingElement.name, 'JSXIdentifier').name);
		expect(tags).toEqual(['span', 'b']);
		const other = as_type(attributeExpression(element.openingElement.attributes[1]), 'Literal');
		expect(other.value).toBe(1);
	});
});

describe('casts around JSX in attribute values', () => {
	// A balanced element inside nested parens leaves the token-context stack
	// already unwound below the enclosing expression's depth, so the
	// after-element fixup must not pop the still-open outer `(` — doing so made
	// the outer `)` pop the attribute container's brace instead, and the `as`
	// that followed tokenized as a JSX name, never reaching the cast parse.

	/**
	 * The attribute value's `… as any` cast, asserted and unwrapped.
	 *
	 * @param {AST.TSRXJSXElement} element
	 * @param {number} index
	 * @returns {AST.Expression}
	 */
	function attributeCastExpression(element, index) {
		const cast = as_type(
			attributeExpression(element.openingElement.attributes[index]),
			'TSAsExpression',
		);
		return cast.expression;
	}

	it('parses a cast parenthesized arrow returning parenthesized JSX', () => {
		const element = findElement(
			`export function App() {
	return <Host prop={((c: any) => (<Col id={c.id} />)) as any} />;
}`,
			'Host',
		);
		const arrow = as_type(attributeCastExpression(element, 0), 'ArrowFunctionExpression');
		const body = as_type(arrow.body, 'JSXElement');
		expect(as_type(body.openingElement.name, 'JSXIdentifier').name).toBe('Col');
	});

	it('parses a cast arrow returning a paired element with an expression child', () => {
		const element = findElement(
			`export function App() {
	return <Host prop={((c: any) => (<Col a={c.a}>{c.name}</Col>)) as any} />;
}`,
			'Host',
		);
		const arrow = as_type(attributeCastExpression(element, 0), 'ArrowFunctionExpression');
		const body = as_type(arrow.body, 'JSXElement');
		const container = as_type(
			found(node_children(body).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		);
		assert_type(container.expression, 'MemberExpression');
	});

	it('parses a cast call whose argument is an arrow returning JSX', () => {
		const element = findElement(
			`export function App() {
	return <Host prop={fn((c: any) => (<Col id={c.id} />)) as any} />;
}`,
			'Host',
		);
		const call = as_type(attributeCastExpression(element, 0), 'CallExpression');
		const arrow = as_type(call.arguments[0], 'ArrowFunctionExpression');
		assert_type(arrow.body, 'JSXElement');
	});

	it('parses a cast around doubly parenthesized JSX', () => {
		const element = findElement(
			`export function App() {
	return <Host prop={((<Col id={c.id} />)) as any} />;
}`,
			'Host',
		);
		const value = as_type(attributeCastExpression(element, 0), 'JSXElement');
		expect(as_type(value.openingElement.name, 'JSXIdentifier').name).toBe('Col');
	});

	it('parses a multi-line cast arrow inside a cast element array', () => {
		const element = findElement(
			`export function Table() {
	const state = useTableState({
		children: [
			<TableHeader
				key="head"
				columns={columns}
				children={
					((c: any) => (
						<Column key={c.id} isRowHeader={c.isRowHeader}>
							{c.name}
						</Column>
					)) as any
				}
			/>,
		] as any,
		selectionMode: 'multiple',
	});
	return <div>{state.collection.size}</div>;
}`,
			'TableHeader',
		);
		const arrow = as_type(attributeCastExpression(element, 2), 'ArrowFunctionExpression');
		const body = as_type(arrow.body, 'JSXElement');
		expect(as_type(body.openingElement.name, 'JSXIdentifier').name).toBe('Column');
		const container = as_type(
			found(node_children(body).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		);
		assert_type(container.expression, 'MemberExpression');
	});
});

describe('expression-container children inside JSX attribute values', () => {
	// After an element parsed inside a child `{ … }` container of a JSX-valued
	// attribute, the container's closing `}` has already popped its own brace
	// context, leaving the tail [tc_oTag, b_expr, tc_expr] — the same shape a
	// statement-bodied attribute leaks when the attribute's own container
	// closes. The after-element fixup treated it as that leak and stripped the
	// attribute container's brace plus the outer element's children context, so
	// the `=` of the following attribute tokenized as template text and failed.
	// In the child-container case the stack sits below the enclosing
	// expression's depth, which now gates the strip.

	/**
	 * Name of a `JSXElement`'s opening tag.
	 *
	 * @param {AST.Node} node
	 * @returns {string}
	 */
	function elementName(node) {
		return as_type(as_type(node, 'JSXElement').openingElement.name, 'JSXIdentifier').name;
	}

	it('parses a ternary of elements in the value before another attribute', () => {
		const element = findElement(
			`export function App({ ok }: any) {
	return (
		<Host
			slot={
				<button>
					{ok ? <X /> : <Y />}
				</button>
			}
			onChange={(d: any) => go(d)}
		/>
	);
}`,
			'Host',
		);
		const value = as_type(attributeExpression(element.openingElement.attributes[0]), 'JSXElement');
		expect(openingName(value).name).toBe('button');
		const container = as_type(
			found(node_children(value).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		);
		const conditional = as_type(container.expression, 'ConditionalExpression');
		expect(elementName(conditional.consequent)).toBe('X');
		expect(elementName(conditional.alternate)).toBe('Y');
		const handler = as_type(
			attributeExpression(element.openingElement.attributes[1]),
			'ArrowFunctionExpression',
		);
		expect(handler.params).toHaveLength(1);
	});

	it('parses a lone element in a child container before another attribute', () => {
		const element = findElement(
			`export function App() {
	return <Host slot={<button>{<X />}</button>} onChange={(d: any) => go(d)} />;
}`,
			'Host',
		);
		const value = as_type(attributeExpression(element.openingElement.attributes[0]), 'JSXElement');
		expect(openingName(value).name).toBe('button');
		const container = as_type(
			found(node_children(value).find((c) => c.type === 'JSXExpressionContainer')),
			'JSXExpressionContainer',
		);
		expect(elementName(container.expression)).toBe('X');
		assert_type(
			attributeExpression(element.openingElement.attributes[1]),
			'ArrowFunctionExpression',
		);
	});

	it('still strips the leak for a directive-bodied attribute value', () => {
		const element = findElement(
			`export function App() {
	return <Card
		content={
			<div>
				@if (foo) {
					<span />
				}
			</div>
		}
	/>;
}`,
			'Card',
		);
		const value = as_type(attributeExpression(element.openingElement.attributes[0]), 'JSXElement');
		expect(openingName(value).name).toBe('div');
		expect(as_type(element.openingElement, 'JSXOpeningElement').selfClosing).toBe(true);
	});
});

describe('JSX spread children', () => {
	/** @type {Array<ParseOptions | undefined>} */
	const parse_options = [undefined, { collect: true, comments: [] }];

	/**
	 * Every `JSXSpreadChild` in the parsed tree, in source order.
	 *
	 * @param {string} source
	 * @param {ParseOptions} [options]
	 * @returns {ESTreeJSX.JSXSpreadChild[]}
	 */
	function spreadChildren(source, options) {
		const ast = parseModule(source, 'App.tsrx', options);
		return allNodes(ast)
			.filter((node) => node.type === 'JSXSpreadChild')
			.map((node) => as_type(node, 'JSXSpreadChild'));
	}

	it.each(parse_options)(
		'parses a spread child in statement, initializer, and return position (%o)',
		(options) => {
			for (const [source, text] of [
				['<div>{...a}</div>;', '{...a}'],
				['const x = <div>{...a}</div>;', '{...a}'],
				['function f() {\n  return <div>{...children}</div>;\n}', '{...children}'],
			]) {
				const [spread, ...rest] = spreadChildren(source, options);
				expect(rest, source).toEqual([]);
				expect(source.slice(spread.start, spread.end), source).toBe(text);
				const expression = as_type(spread.expression, 'Identifier');
				expect(source.slice(expression.start, expression.end)).toBe(text.slice(4, -1));
			}
		},
	);

	it.each(parse_options)(
		'parses spread children in template bodies next to other children (%o)',
		(options) => {
			const source = `export function App({ items, more }: { items: any[]; more: any[] }) @{
	<div>
		{...items}
		text
		{...more.map((item) => <b>{item}</b>)}
		<span />
	</div>
}`;
			const [first, second] = spreadChildren(source, options);
			expect(source.slice(first.start, first.end)).toBe('{...items}');
			expect(source.slice(second.start, second.end)).toBe('{...more.map((item) => <b>{item}</b>)}');
			assert_type(second.expression, 'CallExpression');

			const div = findElement(source, 'div');
			expect(
				node_children(div)
					.filter((node) => node.type !== 'JSXText' || node.value.trim())
					.map((node) => node.type),
			).toEqual(['JSXSpreadChild', 'JSXText', 'JSXSpreadChild', 'JSXElement']);
		},
	);

	it('parses spread children in fragments, nested containers, and attribute-value elements', () => {
		for (const source of [
			'function App({ items }: any) @{\n\t<>{...items}</>\n}',
			'function App({ items }: any) @{\n\t<div>{<span>{...items}</span>}</div>\n}',
			'function App({ items }: any) @{\n\t<Card content={<i>{...items}</i>} />\n}',
			'const x = <ul>{...items}{...items}</ul>;',
		]) {
			const spreads = spreadChildren(source);
			expect(spreads.length, source).toBeGreaterThan(0);
			for (const spread of spreads) {
				expect(source.slice(spread.start, spread.end), source).toBe('{...items}');
			}
		}
	});

	it('keeps a comment inside the braces on the spread expression', () => {
		const source = 'const x = <div>{... /* c */ a}</div>;';
		const [spread] = spreadChildren(source);
		const expression = as_type(spread.expression, 'Identifier');
		expect(expression.leadingComments?.map((comment) => comment.value)).toEqual([' c ']);
	});

	it.each(parse_options)('rejects a spread without an argument (%o)', (options) => {
		expect(() => parseModule('const x = <div>{...}</div>;', 'App.tsrx', options)).toThrow(
			error_with(TS_ERRORS.UNEXPECTED_TOKEN, '1:19'),
		);
	});

	it.each(parse_options)('rejects a spread as an attribute value (%o)', (options) => {
		for (const [source, position] of [
			['const x = <a b={...c} />;', '1:15'],
			['function App() @{\n\t<a b={...c} />\n}', '2:6'],
		]) {
			expect(() => parseModule(source, 'App.tsrx', options), source).toThrow(
				error_with(TSRX_ERRORS.ATTRIBUTE_VALUE_SPREAD, position),
			);
		}
	});

	it.each(parse_options)('rejects a spread as a dynamic tag name (%o)', (options) => {
		expect(() => parseModule('const x = <{...a} />;', 'App.tsrx', options)).toThrow(
			error_with(TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION, '1:11'),
		);
	});
});

// TypeScript's checker reports an attribute's empty value (`a={}`) as TS17000
// at its braces (#1311).
describe('an empty attribute value', () => {
	/** @type {Array<[source: string, braces: string, at: string]>} */
	const cases = [
		['export function App(bag: any) @{\n\t<div {...bag} title={} />\n}', '{}', '2:21'],
		['export function App() @{\n\t<div title={/* c */} />\n}', '{/* c */}', '2:12'],
		['export function App() {\n\treturn <div title={} />;\n}', '{}', '2:19'],
		['export function App({ C }: any) @{\n\t<C value={\n\t} />\n}', '{\n\t}', '2:10'],
	];

	it('throws it in a strict parse', () => {
		for (const [source, , at] of cases) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				error_with(TS_ERRORS.JSX_ATTRIBUTE_EMPTY_EXPRESSION, at),
			);
		}
	});

	it.each([{ collect: true }, { loose: true }])(
		'records it at the braces and keeps the attribute (%o)',
		(options) => {
			for (const [source, braces] of cases) {
				/** @type {CompileError[]} */
				const errors = [];
				const ast = parseModule(source, 'App.tsrx', { ...options, errors, comments: [] });
				expect(
					errors.map((error) => [error.code, source.slice(error.pos, error.end)]),
					source,
				).toEqual([['TS17000', braces]]);
				const attribute = find_first(
					ast,
					(node) => node.type === 'JSXAttribute' && node.value?.type === 'JSXExpressionContainer',
				);
				expect(attribute, source).toMatchObject({
					value: { expression: { type: 'JSXEmptyExpression' } },
				});
			}
		},
	);
});

// A `<` in markup child position only opens a tag when the next character can
// begin one. Anything else — a digit, an operator, an emoji, whitespace — is a
// literal `<` in the text, the same rule the HTML tokenizer uses. Every case
// below throws `Unexpected token` before this rule.
describe('literal `<` in markup text', () => {
	it('reads a `<` that cannot start a tag as text', () => {
		for (const [label, source, text] of [
			['digit', `function App() { return <span><3</span>; }`, '<3'],
			['operator', `function App() { return <span><= arrow</span>; }`, '<= arrow'],
			['non-ASCII', `function App() { return <span><\u{1F600}</span>; }`, '<\u{1F600}'],
			['surrounding spaces', `function App() { return <span>a < b</span>; }`, 'a < b'],
			['template body', `function App() @{ <span><3</span> }`, '<3'],
		]) {
			const span = findElement(source, 'span');

			expect(
				span.children.map((child) => child.type),
				label,
			).toEqual(['JSXText']);
			expect(child(span, 0, 'JSXText').value, label).toBe(text);
		}
	});

	it('keeps a literal `<` as text when a real tag follows it', () => {
		const div = findElement(`function App() { return <div><3<span>x</span></div>; }`, 'div');

		expect(div.children.map((child) => child.type)).toEqual(['JSXText', 'JSXElement']);
		expect(child(div, 0, 'JSXText').value).toBe('<3');
		expect(openingName(child(div, 1, 'JSXElement')).name).toBe('span');
	});

	// An element nested in a `{ … }` expression container reads its children
	// through `jsx_readToken` rather than the raw-text token path, so the rule
	// has to hold there too.
	it('reads a `<` that cannot start a tag as text inside an expression container', () => {
		for (const [label, source, text] of [
			['digit', `function App() @{ <div>{<span><3</span>}</div> }`, '<3'],
			['operator', `function App() @{ <div>{<span><= x</span>}</div> }`, '<= x'],
			['surrounding spaces', `function App() @{ <div>{<span>a < b</span>}</div> }`, 'a < b'],
			['JSX return', `function App() { return <div>{<span><3</span>}</div>; }`, '<3'],
			['before `/>`', `function App() @{ <Foo p={<span>< b /></span>} /> }`, '< b />'],
			['`/>` after text', `function App() @{ <div>{<span>x /> y</span>}</div> }`, 'x /> y'],
		]) {
			const span = findElement(source, 'span');

			expect(
				span.children.map((child) => child.type),
				label,
			).toEqual(['JSXText']);
			expect(child(span, 0, 'JSXText').value, label).toBe(text);
		}
	});

	it('keeps the text before a `/>` inside an expression container', () => {
		// The `x` was dropped: the run was read again from the `/`.
		const span = findElement(`function App() @{ <Foo p={<span>x/><b /></span>} /> }`, 'span');

		expect(span.children.map((child) => child.type)).toEqual(['JSXText', 'JSXElement']);
		expect(child(span, 0, 'JSXText').value).toBe('x/>');
	});

	// After a directive's block outside a container, and after a code block
	// with statements that follows one inside a container, the token after the
	// `}` was read as code, so `< b />` there was an element. It is text, as
	// after any other child: only a `<` right before a name starts a tag.
	it('reads a `<` that cannot start a tag as text right after a directive or a code block', () => {
		for (const before of [
			'@if (c) {<i />}',
			'@if (c) {<i />}@{}',
			'@if (c) {<i />}@{ foo(); }',
			'@{}',
			'<i />',
		]) {
			for (const text of ['< b />', '<3', '<\tb />']) {
				for (const source of [
					`function App() @{\n  <div><span>${before}${text}</span></div>\n}`,
					`function App() {\n  return <span>${before}${text}</span>;\n}`,
					`function App() @{\n  <Foo p={<span>${before}${text}</span>} />\n}`,
					`const v = (<span>${before}${text}</span>, 1) / 2;`,
				]) {
					const span = findElement(source, 'span');
					const last = span.children.at(-1);
					assert_type(last, 'JSXText');
					expect(last.value, source).toBe(text);
				}
			}
		}
	});
});

describe('function types in JSX attribute values', () => {
	// Deciding whether `(` opens a function type scans ahead, and that scan is
	// only supposed to be a query. Its state snapshot aliased the tokenizer's
	// context stack, so for an EMPTY parameter list — where the scan consumes
	// `(` and returns the moment it sees `)` — the context that `(` pushed was
	// never popped. Every later token then sat one frame out of phase, and the
	// `>` closing the element's opening tag was tokenized as JSX text:
	// "Unexpected token `>`. Did you mean `&gt;`?".
	//
	// A non-empty list (`(n: number) => void`) scans far enough to balance, so
	// only the empty-parens spellings below ever broke.

	it('parses a callback prop whose parameter is a no-argument function type', () => {
		const element = findElement(
			`export function App(props: { failed: boolean }) @{
	<Boundary fallback={(reset: () => void) => <button onClick={() => reset()}>{'retry'}</button>}>
		<Child failed={props.failed} />
	</Boundary>
}`,
			'Boundary',
		);
		const arrow = as_type(
			attributeExpression(element.openingElement.attributes[0]),
			'ArrowFunctionExpression',
		);
		expect(as_type(arrow.params[0], 'Identifier').name).toBe('reset');
		// The element's own children still parse — the stale context used to
		// swallow the opening tag's `>` and everything after it.
		expect(contentChild(element, 0, 'JSXElement')).toBeTruthy();
	});

	it('parses the no-argument function type in every spelling that leaked a context', () => {
		for (const [label, type] of [
			['bare', '() => void'],
			['returning a value', '() => string'],
			['returning a generic', '() => Promise<void>'],
			['as an object member', '{ go: () => void }'],
		]) {
			const element = findElement(
				`export function App() @{ <Host on={(cb: ${type}) => 'x'}>{'c'}</Host> }`,
				'Host',
			);
			const arrow = as_type(
				attributeExpression(element.openingElement.attributes[0]),
				'ArrowFunctionExpression',
			);
			expect(as_type(arrow.params[0], 'Identifier').name, label).toBe('cb');
		}
	});

	it('keeps a following attribute and a sibling element in the same tag', () => {
		// The leak was positional, so what comes AFTER the offending attribute is
		// what a narrower fix could still get wrong.
		const element = findElement(
			`export function App() @{
	<Host on={(cb: () => void) => 'x'} id="after">
		<Sibling />
	</Host>
}`,
			'Host',
		);
		const [, id] = element.openingElement.attributes;
		expect(as_type(as_type(id, 'JSXAttribute').name, 'JSXIdentifier').name).toBe('id');
		expect(
			as_type(contentChild(element, 0, 'JSXElement').openingElement.name, 'JSXIdentifier').name,
		).toBe('Sibling');
	});
});

describe('`<` operators beside type-argument lookahead', () => {
	// The tokenizer splits a lone `<` off when the source after it looks like
	// type parameters or arguments. It must leave `<=`, `<<`, and `<<=` whole,
	// both when the operator is compact (`value<=1`) and when a later arrow
	// gives the generic-arrow lookahead a `<...>() =>` shape to pair with.

	/**
	 * @param {string} source
	 * @returns {{ type: string, operator: string | undefined }}
	 */
	function ifTest(source) {
		const test = findNode(source, 'IfStatement').test;
		return { type: test.type, operator: 'operator' in test ? test.operator : undefined };
	}

	/**
	 * Binary operators in source order.
	 *
	 * @param {string} source
	 * @returns {string[]}
	 */
	function binaryOperators(source) {
		/** @type {AST.BinaryExpression[]} */
		const binaries = [];
		find_first(parseModule(source, 'App.tsrx'), (node) => {
			if (node.type === 'BinaryExpression') binaries.push(node);
			return false;
		});
		return binaries
			.sort((a, b) => /** @type {number} */ (a.start) - /** @type {number} */ (b.start))
			.map((node) => node.operator);
	}

	it('keeps comparison and shift operators whole', () => {
		for (const [operator, type] of [
			['<', 'BinaryExpression'],
			['<=', 'BinaryExpression'],
			['<<', 'BinaryExpression'],
			['<<=', 'AssignmentExpression'],
			['>=', 'BinaryExpression'],
			['>>', 'BinaryExpression'],
			['>>>', 'BinaryExpression'],
		]) {
			for (const operand of ['0', 'n']) {
				for (const expression of [
					`value ${operator} ${operand}`,
					`value${operator}${operand}`,
					`value ${operator}${operand}`,
					`value${operator} ${operand}`,
				]) {
					for (const rest of ['', ' const release = () => () => value; return release;']) {
						const source = `function compare(value: number, n: number) { if (${expression}) return;${rest} }`;
						expect(ifTest(source), source).toEqual({ type, operator });
					}
				}
			}
		}
	});

	it('keeps a compact shift whole after any operand', () => {
		for (const expression of ['1<<n', 'value<<n', '(value)<<1', 'value[0]<<1']) {
			const source = `function shift(value: number[], n: number) { if (${expression}) return; }`;
			expect(ifTest(source), source).toEqual({ type: 'BinaryExpression', operator: '<<' });
		}
	});

	it('keeps `<=` whole in loop headers and beside JSX', () => {
		for (const source of [
			'for (let i = 0; i<=n; i++) {}',
			'for (let i = 0; i <= n; i++) { const f = () => (y) => y; }',
		]) {
			expect(binaryOperators(source), source).toEqual(['<=']);
		}

		const conditional = findNode('const a = b<=c ? <div /> : null;', 'ConditionalExpression');
		expect(as_type(conditional.test, 'BinaryExpression').operator).toBe('<=');
		expect(conditional.consequent.type).toBe('JSXElement');
	});

	it('keeps `<=` and `<<` whole in template bodies, headers, and attributes', () => {
		/** @type {Array<[source: string, operators: string[]]>} */
		const cases = [
			[
				`function App({ n }: { n: number }) @{
	@if (n<=1) {
		<button disabled={n<=0} onClick={() => () => n}>{n<<1}</button>
	}
}`,
				['<=', '<=', '<<'],
			],
			[
				`function App({ n }: { n: number }) @{
	const flags = 1<<n;
	<>{flags <= 4 && <b />}</>
}`,
				['<<', '<='],
			],
		];
		for (const [source, operators] of cases) {
			expect(binaryOperators(source), source).toEqual(operators);
		}
	});

	it('still reads type arguments, including a generic function type after `<<`', () => {
		/** @type {Array<[source: string, params: string[]]>} */
		const cases = [
			['const result = f<T>(1);', ['TSTypeReference']],
			['const result = x<y>(z);', ['TSTypeReference']],
			['const result = f<<T,>(x: T) => T>(g);', ['TSFunctionType']],
			['const result = f<<T extends () => void>() => T>(g);', ['TSFunctionType']],
			['const result = f < <T,>(x: T) => T > (g);', ['TSFunctionType']],
		];
		for (const [source, params] of cases) {
			const call = findNode(source, 'CallExpression');
			expect(
				call.typeArguments?.params.map((param) => param.type),
				source,
			).toEqual(params);
		}

		for (const source of [
			'type List = Array<<T>() => T>;',
			'let list: Array<<T>(x: T) => T> = [];',
		]) {
			expect(findNode(source, 'TSFunctionType').typeParameters?.params, source).toHaveLength(1);
		}
	});

	it('still recognizes generic arrows and generic function expressions', () => {
		for (const source of [
			'const id = <T,>(x: T) => x;',
			'const id = < T,>(x: T) => x;',
			'const id = <T extends object = {}>(x: T): T => x;',
			'const run = <T extends () => void>(task: T) => task;',
		]) {
			expect(
				findNode(source, 'ArrowFunctionExpression').typeParameters?.params,
				source,
			).toHaveLength(1);
		}

		expect(
			findNode('const id = function <T>(x: T) { return x; };', 'FunctionExpression').typeParameters
				?.params,
		).toHaveLength(1);

		const source = 'const a = x < y; const id = <T,>(x: T) => x;';
		expect(binaryOperators(source)).toEqual(['<']);
		expect(findNode(source, 'ArrowFunctionExpression').typeParameters?.params).toHaveLength(1);
	});

	it('keeps a tag with an arrow attribute and arrow-shaped text as JSX', () => {
		for (const source of [
			'const a = <div onClick={() => a}>(b) => c</div>;',
			'function App() @{ <Foo cb={(x) => x}>(b) => c</Foo> }',
		]) {
			expect(findNode(source, 'JSXElement').openingElement.attributes, source).toHaveLength(1);
		}
	});

	it('reads type parameters inside types instead of a JSX tag', () => {
		expect(
			findNode('type C = { new <T>(x: T): T };', 'TSConstructSignatureDeclaration').typeParameters
				?.params,
		).toHaveLength(1);
		expect(
			findNode('interface A { f?<T>(x: T): T; }', 'TSMethodSignature').typeParameters?.params,
		).toHaveLength(1);
		expect(
			findNode('type F = new <T>(x: T) => T;', 'TSConstructorType').typeParameters?.params,
		).toHaveLength(1);
	});

	it('keeps a tag whose generic arrow prop has a function-type constraint as JSX (#164)', () => {
		for (const source of [
			'const node = <Box fn={<T extends () => void,>(x: T) => x} />;',
			'const node = <Box fn={<T extends () => void>(x: T) => x} />;',
			'const node = <Box fn={<T extends (a: T) => T = () => void,>(x: T) => x} />;',
			'const node = <Box fn={<T,>(x: T) => x}>(b) => c</Box>;',
			'const node = <Box fn={<T,>(x: T) => x}>(b): T => c</Box>;',
			'function App() @{ <Box fn={<T extends () => void,>(x: T) => x}>{1}</Box> }',
		]) {
			const attributes = findNode(source, 'JSXElement').openingElement.attributes;
			expect(attributes, source).toHaveLength(1);
			const value = as_type(attributes[0], 'JSXAttribute').value;
			const arrow = as_type(
				as_type(value, 'JSXExpressionContainer').expression,
				'ArrowFunctionExpression',
			);
			expect(arrow.typeParameters?.params, source).toHaveLength(1);
		}
	});

	it('recognizes generic arrows whose type parameters hold arrows, defaults, modifiers, and comments', () => {
		for (const source of [
			'const run = <T extends () => void,>(task: T) => task;',
			'const run = <T extends (x: number) => void = () => void>(task: T) => task;',
			'const run = <const T extends readonly unknown[]>(x: T) => x;',
			'const run = <T, U extends Map<string, Array<T>>>(x: T, y: U) => x;',
			'const run = <T /* first */, U // second\n>(x: T, y: U) => x;',
			'const run = <T extends { fn(): void; key: "a" | \'b\' }>(x: T) => x;',
			'const run = <T,>(x: T): { value: T } => ({ value: x });',
			'const run = <T,>(x: T): (y: T) => T => (y) => y;',
		]) {
			const arrow = findNode(source, 'ArrowFunctionExpression');
			expect(arrow.typeParameters?.params.length, source).toBeGreaterThan(0);
			expect(arrow.params, source).not.toHaveLength(0);
		}
	});

	it('recognizes generic arrows whose parameters hold comments, regex literals, and division (#175)', () => {
		for (const [source, param_count] of /** @type {[string, number][]} */ ([
			['const fn = <T extends object>(x: T /* ) */) => x;', 1],
			['const fn = <T extends object>(x: T // )\n) => x;', 1],
			['const fn = <T extends object>(x: T, re = /[)]/) => x;', 2],
			['const fn = <T extends object>(x: T, re = /\\)/gu, y = 1) => x;', 3],
			['const fn = <T extends object>(x: T, y = (1) / 2, z = a / b) => x;', 3],
			['const fn = <T extends object>(x: T, y = "(", z = `)`) => x;', 3],
			['const fn = <T,>(x: T /* ) */): T /* ) */ => x;', 1],
			['const fn = <T extends object>(x: T, y = a! / 2, z = b!.c / 3) => x;', 3],
			['const fn = <T extends object>(x: T, y = i++ / 2, z = --j / 3) => x;', 3],
			['const fn = <T extends object>(x: T, y = 1. / 2, z = .5 / 3) => x;', 3],
			['const fn = <T extends object>(x: T, y = typeof /[)]/, z = !/[)]/.test("")) => x;', 3],
			['const fn = <T extends object>(x: T, y = c ? /[)]/ : /\\)/) => x;', 2],
			[
				'const fn = <T extends object>(x: T, y = a.in / 2, z = b.typeof / 3, w = c?.d / 4) => x;',
				4,
			],
			['const fn = <T extends object>(x: T, of = 1, y = of / 2) => x;', 3],
			['const fn = <T extends object>(x: T, y = [...typeof /[)]/.source, ...void /\\)/]) => x;', 2],
			['const fn = <T extends object>(x: T, ...rest: [y?: RegExp]) => rest[0] ?? /[)]/;', 2],
			[
				'const fn = <T extends object>(x: T, y = (s) => { for (const c of /[)]/.exec(s) ?? []) c; }) => x;',
				2,
			],
		])) {
			const arrow = findNode(source, 'ArrowFunctionExpression');
			expect(arrow.typeParameters?.params, source).toHaveLength(1);
			expect(arrow.params, source).toHaveLength(param_count);
		}
	});

	it('keeps a tag whose generic arrow prop has parentheses in comments or regex literals as JSX (#175)', () => {
		for (const source of [
			'const node = <Box fn={<T extends () => void,>(x: T /* ) */) => x} />;',
			'const node = <Box fn={<T,>(x: T, re = /[)]/) => x}>(b) => c</Box>;',
		]) {
			const attributes = findNode(source, 'JSXElement').openingElement.attributes;
			expect(attributes, source).toHaveLength(1);
			const value = as_type(attributes[0], 'JSXAttribute').value;
			const arrow = as_type(
				as_type(value, 'JSXExpressionContainer').expression,
				'ArrowFunctionExpression',
			);
			expect(arrow.typeParameters?.params, source).toHaveLength(1);
		}
	});

	it('reads type parameters after an optional class member name', () => {
		for (const source of [
			'abstract class A { abstract m?<T>(x: T): T; }',
			'class A { m?<T>(x: T): T { return x; } }',
			'class A { m? <T>(x: T): T; }',
		]) {
			const method = findNode(source, 'MethodDefinition');
			expect(method.optional, source).toBe(true);
			expect(method.typeParameters?.params, source).toHaveLength(1);
		}
	});
});

// A `<` starts a generic arrow function by TypeScript's rule for `.tsx` files
// (`isParenthesizedArrowFunctionExpression`): `<[const] T` followed by `,` or
// `=`, or by `extends` and anything but `=`, `>`, or `/`. Nothing after the type
// parameters is read, and everything else is a tag (#183).
describe('generic arrows by the TSX rule', () => {
	/**
	 * The type parameter count of the first arrow function in `source`.
	 * @param {string} source
	 */
	function arrowTypeParameterCount(source) {
		return findNode(source, 'ArrowFunctionExpression').typeParameters?.params.length;
	}

	it('reads `<T extends …>` as a generic arrow whatever the constraint is', () => {
		for (const source of [
			'const f = <T extends U>(x: T) => x;',
			'const f = <T extends keyof U>(x: T) => x;',
			'const f = <T extends { a: 1 }>(x: T) => x;',
			'const f = <T extends [U]>(x: T) => x;',
			"const f = <T extends 'a' | 'b'>(x: T) => x;",
			'const f = <T extends (a: U) => U>(x: T) => x;',
			'const f = <T extends /* c */ U>(x: T) => x;',
			'const f = <T extends U>(x: T): T => x;',
			'const f = async <T extends U>(x: T) => x;',
			'const a = <Box fn={<T extends U>(x: T) => x} />;',
			'function App() @{ const f = <T extends U>(x: T) => x; <b>{f}</b> }',
		]) {
			expect(arrowTypeParameterCount(source), source).toBe(1);
		}
		expect(arrowTypeParameterCount('const f = <const T extends U, V>(x: T, y: V) => x;')).toBe(2);
	});

	it('reads `<T,>` and `<T = …>` as a generic arrow', () => {
		for (const source of [
			'const f = <T,>(x: T) => x;',
			'const f = <const T,>(x: T) => x;',
			'const f = <T = unknown>(x: T) => x;',
			'const f = <const T = unknown>(x: T) => x;',
			'const f = <T /* c */,>(x: T) => x;',
		]) {
			expect(arrowTypeParameterCount(source), source).toBe(1);
		}
		expect(arrowTypeParameterCount('const f = <T, U>(x: T, y: U) => x;')).toBe(2);
	});

	it('never reads the parameters, so nothing in them can hide the arrow', () => {
		for (const source of [
			// #164: the `=>` of a constraint's function type
			`declare function Box(props: { fn: <T extends () => void>(x: T) => T }): any;
export const node = <Box fn={<T extends () => void,>(x: T) => x} />;`,
			// #175: a `)` in a comment or a regular expression
			'export const fn = <T extends object>(x: T /* ) */) => x;',
			'export const fn = <T extends object>(x: T, re = /[)]/) => x;',
			'export const fn = <T extends object,>(x: T /* ) */) => x;',
			// A `)` in a nested template literal, and a regular expression after `if (…)`
			'export const fn = <T extends object>(x: T, y = `${`)`}`) => x;',
			'export const fn = <T extends object>(x: T, y = (s: string) => { if (s) /[)]/.exec(s); }) => x;',
		]) {
			expect(arrowTypeParameterCount(source), source).toBe(1);
		}
	});

	it('keeps `<T extends>`, `<T extends/>`, and `<T extends=…>` as tags', () => {
		for (const source of [
			'const a = <T extends>text</T>;',
			'const a = <T extends/>;',
			'const a = <T extends />;',
			'const a = <T extends="a">text</T>;',
			'const a = <T extends={1} />;',
			// `enum` is reserved, so it names no type parameter
			'const a = <enum extends foo>ok</enum>;',
		]) {
			const [attribute] = findNode(source, 'JSXElement').openingElement.attributes;
			expect(as_type(attribute, 'JSXAttribute').name.name, source).toBe('extends');
		}
	});

	it('reads a `<` between children as a tag, as TypeScript does', () => {
		for (const source of [
			'const a = <main><a extends b>x</a></main>;',
			'const a = <main>{1}<a extends b>x</a></main>;',
			'function App() @{ <main><a extends b>x</a></main> }',
		]) {
			const attributes = findElement(source, 'a').openingElement.attributes;
			expect(
				attributes.map((attribute) => as_type(attribute, 'JSXAttribute').name.name),
				source,
			).toEqual(['extends', 'b']);
		}
	});

	// The rule decides only where an expression starts. A template's render
	// node and its children are tags wherever they start, as before the rule.
	it('reads a template render node or child as a tag, an `extends` attribute included', () => {
		/** @type {Array<[shape: string, tag: string]>} */
		const shapes = [
			['<Foo extends bar>x</Foo>', 'Foo'],
			['<Foo extends bar />', 'Foo'],
			['<Foo extends {...p} />', 'Foo'],
			['<div extends className="a">x</div>', 'div'],
			['<const T extends x />', 'const'],
		];
		/** @type {Array<(shape: string) => string>} */
		const positions = [
			(shape) => `export function App() @{\n\t${shape}\n}`,
			(shape) => `export function App() @{\n\tconst a = 1;\n\t${shape}\n}`,
			(shape) => `export function App() @{\n\tconst a = 1\n\t${shape}\n}`,
			(shape) => `export function App() @{ ${shape} }`,
			(shape) => `export function App() @{ const a = 1; /* c */ ${shape} }`,
			(shape) => `export function App(p) @{\n\tif (p) { p = 1 }\n\t${shape}\n}`,
			(shape) => `export function App() { return <div>@{\n\tconst a = 1;\n\t${shape}\n}</div>; }`,
			(shape) =>
				`export function App(p) @{\n\t<div>@if (p.a) {\n\t\tconst b = 1\n\t\t${shape}\n\t}</div>\n}`,
			(shape) =>
				`export function App(p) @{\n\t<ul>@for (const i of p.xs) {\n\t\t${shape}\n\t}</ul>\n}`,
			(shape) =>
				`export function App(p) @{\n\t<div>@switch (p.a) {\n\t\t@case 1: {\n\t\t\tconst b = 1\n\t\t\t${shape}\n\t\t}\n\t}</div>\n}`,
			(shape) =>
				`export function App(p) @{\n\t<div>@try {\n\t\t${shape}\n\t} @catch (e) {\n\t\t<b />\n\t}</div>\n}`,
			(shape) => `export const App = (p) => @if (p.a) {\n\t${shape}\n}`,
			(shape) => `export function App(p) @{\n\t<div>@if (p.a) {\n\t\t<b />\n\t}${shape}</div>\n}`,
		];
		for (const position of positions) {
			for (const [shape, tag] of shapes) {
				const source = position(shape);
				for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
					const ast = parseModule(source, 'App.tsrx', options);
					const label = `${source} ${options ? 'collecting' : 'strict'}`;
					// The element named `tag` with an `extends` attribute
					const element = find_first(ast, (node) => {
						if (node.type !== 'JSXElement') return false;
						const opening = /** @type {AST.TSRXJSXElement} */ (node).openingElement;
						return (
							'name' in opening.name &&
							opening.name.name === tag &&
							opening.attributes.some(
								(attribute) =>
									attribute.type === 'JSXAttribute' &&
									attribute.name.type === 'JSXIdentifier' &&
									attribute.name.name === 'extends',
							)
						);
					});
					expect(element, label).toBeDefined();
					expect(options?.errors ?? [], label).toEqual([]);
				}
			}
		}
	});

	it('keeps an element whose text starts like an arrow function as an element (#734)', () => {
		for (const source of [
			'export const f = <b>(i) => i</b>;',
			'export const f = <b>(i): x => i</b>;',
			'export function App() {\n\treturn <main><b>(i) => i</b></main>;\n}',
			'export function App() @{\n\t<main><b>(i) => i</b></main>\n}',
			'export function App() @{\n\t<main><b>(i): x => i</b></main>\n}',
			'export function App() @{\n\t<main>\n\t\t<b>(i) => i</b>\n\t</main>\n}',
		]) {
			const [text] = findElement(source, 'b').children;
			expect(as_type(text, 'JSXText').value, source).toMatch(/^\(i\)(: x)? => i$/);
		}
		for (const source of [
			'export const f = <script>(i) => i</script>;',
			'export function App() {\n\treturn <div><script>(i) => i</script></div>;\n}',
			'export function App() @{\n\t<main><script>(i) => i</script></main>\n}',
		]) {
			expect(findElement(source, 'script').content, source).toBe('(i) => i');
		}
	});

	describe('a lone type parameter without a comma', () => {
		/** @type {Array<[source: string, tag: string, parameter: string]>} */
		const cases = [
			['const f = <T>(x: T) => x;', 'T', 'T'],
			['const f = <T>(x: T): T => x;\nconst g = 1;', 'T', 'T'],
			['const f = <Value> (value: Value) => value;', 'Value', 'Value'],
			['const f = <const T>(x: T) => x;', 'const', 'const T'],
			['function App() @{\n\tconst f = <T>(x: T) => x;\n\t<b>{f}</b>\n}', 'T', 'T'],
			// Nested, where acorn-typescript would otherwise try a generic arrow
			// function once the element failed
			['const a = <Box fn={<T>(x: T) => x} />;', 'T', 'T'],
			['const a = <div>{<T>(x: T) => x}</div>;', 'T', 'T'],
			['export function App() @{\n\t<Box fn={<T>(x: T) => x} />\n}', 'T', 'T'],
			['export function App() @{\n\t<Box onClick={<T>(x: T) => x} />\n}', 'T', 'T'],
			['export function App() @{\n\t<Box fn={<const T>(x: T) => x} />\n}', 'const', 'const T'],
			[
				'export function App(p) @{\n\t<div>@if (p.a) {\n\t\t<Box fn={<T>(x: T) => x} />\n\t}</div>\n}',
				'T',
				'T',
			],
		];

		/**
		 * A matcher for the trailing-comma diagnostic at the lone type parameter's
		 * `<` in `source`.
		 * @param {string} source
		 * @param {string} tag
		 * @param {string} parameter
		 */
		function trailingCommaError(source, tag, parameter) {
			return expect.objectContaining({
				code: TSRX_ERRORS.UNCLOSED_TAG_GENERIC_ARROW.code,
				message: expect.stringContaining(
					TSRX_ERRORS.UNCLOSED_TAG_GENERIC_ARROW(tag, parameter).message,
				),
				pos: source.search(/<(const )?[A-Z]\w*> ?\(/),
			});
		}

		it('throws the trailing-comma diagnostic at the tag', () => {
			for (const [source, tag, parameter] of cases) {
				expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
					trailingCommaError(source, tag, parameter),
				);
			}
		});

		it.each([
			['when collecting', { collect: true }],
			['in loose mode', { loose: true }],
		])('reports the trailing-comma diagnostic %s', (_, options) => {
			for (const [source, tag, parameter] of cases) {
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { ...options, errors, comments: [] });
				expect(errors, source).toEqual([trailingCommaError(source, tag, parameter)]);
			}
		});

		it('never reads it as a generic arrow function, whether strict or collecting', () => {
			for (const source of [
				...cases.map(([source]) => source),
				'export const f = <T>(x: T) => "</T>";',
				'export function App() @{ <Box fn={<T>(x: T) => { return x; }} /> }',
			]) {
				for (const options of [undefined, { collect: true, errors: [], comments: [] }]) {
					const label = `${source} ${options ? 'collecting' : 'strict'}`;
					let ast;
					try {
						ast = parseModule(source, 'App.tsrx', options);
					} catch {
						continue;
					}
					expect(options?.errors, label).not.toEqual([]);
					expect(
						find_first(
							ast,
							(node) => node.type === 'ArrowFunctionExpression' && 'typeParameters' in node,
						),
						label,
					).toBeUndefined();
				}
			}
		});

		it('keeps the plain unclosed-tag error for a tag that is not a lone type parameter', () => {
			for (const source of [
				'const a = <T>text;',
				'const a = <T x>(text);',
				'const a = <T.U>(x);',
				// An HTML element's lowercase name, and `const` without a name
				'const a = <div>(hello);',
				'const a = <const>(x);',
			]) {
				/** @type {unknown} */
				let thrown_error;
				try {
					parseModule(source, 'App.tsrx');
				} catch (error) {
					thrown_error = error;
				}
				expect(thrown_error, source).toEqual(error_with(TSRX_ERRORS.UNCLOSED_TAG));
				expect(thrown_error, source).not.toEqual(
					expect.objectContaining({ message: expect.stringContaining('trailing comma') }),
				);
			}
		});
	});

	it('reports `async <T>(x) => x`, which TypeScript reads as a call, with the trailing comma', () => {
		const source = 'const f = async <T>(x: T) => x;';
		// At the type parameter, as TS7060 is reported
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER, '1:17'),
		);
		/** @type {CompileError[]} */
		const errors = [];
		parseModule(source, 'App.tsrx', { collect: true, errors, comments: [] });
		expect(errors).toEqual([
			expect.objectContaining({ code: TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER.code, pos: 17 }),
		]);
		for (const allowed of [
			'const f = async <T,>(x: T) => x;',
			'const f = async <T extends U>(x: T) => x;',
		]) {
			expect(arrowTypeParameterCount(allowed), allowed).toBe(1);
		}
	});

	// A `@{ … }` body hands a `<` that starts a line to `parseElement`; the rule
	// only decides whether a `<` reads as a tag or a generic arrow there.
	it('reads `@{ … }` bodies as before', () => {
		const element = findElement(
			'function App() @{\n\t<div onClick={() => a}>(b) => c</div>\n}',
			'div',
		);
		expect(element.openingElement.attributes).toHaveLength(1);
		expect(as_type(element.children[0], 'JSXText').value).toBe('(b) => c');

		const block = child(
			getReturned(
				'function App() { return <div>@{\n\tconst id = <T,>(x: T) => x;\n\t<>{id}</>\n}</div>; }',
			),
			0,
			'JSXCodeBlock',
		);
		expect(declaratorInit(block.body[0]).type).toBe('ArrowFunctionExpression');
		expect(block.render?.type).toBe('JSXFragment');

		expect(
			findElement('function App() @{\n\t<Box fn={<T extends U>(x: T) => x}>{1}</Box>\n}', 'Box')
				.openingElement.attributes,
		).toHaveLength(1);
		expect(
			arrowTypeParameterCount('function App() @{\n\t<b>{1}</b>\n}\nconst f = <T,>(x: T) => x;'),
		).toBe(1);
	});
});

// TypeScript reads a `.ts`, `.mts`, or `.cts` file without JSX: a `<` where an
// expression starts is a generic arrow function's type parameters, or else a
// type assertion's type, never a tag. In a `.mts` or `.cts` file it reports
// the forms a JSX file would read as a tag (TS7059, TS7060).
describe('a `<` in a file without JSX', () => {
	/**
	 * What TypeScript reads the initializer of the first declaration in `source`
	 * as in a file named `filename`, and the codes of the TS7059 and TS7060
	 * errors it reports there.
	 * @param {string} source
	 * @param {string} filename
	 */
	function typescript(source, filename) {
		const path = `/${filename}`;
		const host = ts.createCompilerHost({});
		const get_source_file = host.getSourceFile;
		host.getSourceFile = (name, version) =>
			name === path ? ts.createSourceFile(name, source, version) : get_source_file(name, version);
		const options = {
			noLib: true,
			types: [],
			module: ts.ModuleKind.NodeNext,
			moduleResolution: ts.ModuleResolutionKind.NodeNext,
		};
		const program = ts.createProgram([path], options, host);
		const file = /** @type {ts.SourceFile} */ (program.getSourceFile(path));
		const statement = /** @type {ts.VariableStatement} */ (file.statements[0]);
		const init = statement.declarationList.declarations[0].initializer;
		const codes = [
			...program.getSyntacticDiagnostics(file),
			...program.getSemanticDiagnostics(file),
		]
			.filter((diagnostic) => diagnostic.code === 7059 || diagnostic.code === 7060)
			.map((diagnostic) => `TS${diagnostic.code}`);
		return {
			type: init && ts.isArrowFunction(init) ? 'ArrowFunctionExpression' : 'TSTypeAssertion',
			codes,
		};
	}

	/**
	 * The operator of the binary expression that `program` starts with: the
	 * first declaration's initializer, or a `for` loop's test.
	 * @param {AST.Program} program
	 */
	function binaryOperator(program) {
		const [statement] = program.body;
		const expression =
			statement.type === 'ForStatement'
				? statement.test
				: as_type(statement, 'VariableDeclaration').declarations[0].init;
		return as_type(expression, 'BinaryExpression').operator;
	}

	const sources = [
		'let f = <T>() => 1;',
		'let f = <T>(x: T): T => x;',
		'let f = <T extends object>(x: T) => x;',
		'let f = <T = unknown>(x: T) => x;',
		'let f = <const T>(x: T) => x;',
		'let f = <T,>(x: T) => x;',
		'let f = async <T>(x: T) => x;',
		'let a = <T>x;',
		'let a = <string>(x as any);',
	];

	// TS7060 for a generic arrow function is `reportReservedArrowTypeParam`'s
	// (#880), which the comparison leaves out.
	it.each(['a.ts', 'a.mts', 'a.cts'])('reads %s as TypeScript does', (filename) => {
		for (const source of sources) {
			const label = `${filename}: ${source}`;
			const expected = typescript(source, filename);
			const codes = expected.codes.filter((code) => code !== 'TS7060');
			/** @type {CompileError[]} */
			const errors = [];
			const ast = parseModule(source, filename, { collect: true, errors, comments: [] });
			const declaration = as_type(ast.body[0], 'VariableDeclaration');
			expect(declaration.declarations[0].init?.type, label).toBe(expected.type);
			expect(
				errors.map((error) => error.code).filter((code) => code !== 'TS7060'),
				label,
			).toEqual(codes);
			// A strict parse throws the first, and nothing TypeScript doesn't report.
			/** @type {unknown} */
			let thrown_error = null;
			try {
				parseModule(source, filename);
			} catch (error) {
				thrown_error = error;
			}
			if (codes.length > 0) {
				expect(thrown_error, label).toEqual(expect.objectContaining({ code: codes[0] }));
			} else if (thrown_error) {
				expect(expected.codes, label).toContain(/** @type {CompileError} */ (thrown_error).code);
			}
		}
	});

	it('keeps `<=`, `<<`, and `<<=` whole, and reads a type assertion on a parenthesized function', () => {
		for (const filename of ['a.ts', 'a.mts', 'a.cts', 'a.d.ts']) {
			for (const [source, operator] of [
				['let x = a <= b;', '<='],
				['let x = a << 2;', '<<'],
				['let x = 1 << 2 <= 3;', '<='],
				['for (let i = 0; i <= n; i++) {}', '<='],
			]) {
				expect(binaryOperator(parseModule(source, filename)), `${filename}: ${source}`).toBe(
					operator,
				);
			}
			const assignment = as_type(
				as_type(parseModule('a <<= 1;', filename).body[0], 'ExpressionStatement').expression,
				'AssignmentExpression',
			);
			expect(assignment.operator, filename).toBe('<<=');
		}
		for (const source of [
			'const h = <Handler>((e) => e.x);',
			'const h = <Handler>(async (e) => e.x);',
			'const h = <Handler>(a => a);',
			'const h = <Handler>((e) => e)(1);',
		]) {
			expect(typescript(source, 'a.ts').type, source).toBe('TSTypeAssertion');
			for (const options of [
				undefined,
				{ collect: true, errors: [], comments: [], preserveParens: true },
			]) {
				const declaration = as_type(
					parseModule(source, 'a.ts', options).body[0],
					'VariableDeclaration',
				);
				expect(declaration.declarations[0].init?.type, source).toBe('TSTypeAssertion');
			}
		}
	});

	// TypeScript reports TS7060 when its checker checks the arrow function, and
	// it doesn't check a parameter's default that is TS2371, unless it needs the
	// parameter's type: for an overload, to compare it with the implementation,
	// and for a rest parameter (#1315). With `strict`, as the issue ran tsc: it
	// checks a binding pattern's default with a type annotation only then.
	it('reports TS7060 in a parameter default only where tsc checks the default', () => {
		const codes = [7060, 2371, 2369, 2300, 1354, 1048];
		for (const filename of ['a.mts', 'a.cts']) {
			for (const source of [
				'type F = (q = <T>(y: T) => y) => void;',
				'let x: (q = <T>(y: T) => y) => void;',
				'type C = new (q = <T>(y: T) => y) => object;',
				'interface I { m(q = <T>(y: T) => y): void }',
				'type L = { (q = <T>(y: T) => y): void; new (r = <U>(z: U) => z): object };',
				'declare function f(q = <T>(y: T) => y): void;',
				'declare class D { m(q = <T>(y: T) => y): void; constructor(public r = <U>(z: U) => z) }',
				'abstract class A { abstract m(q = <T>(y: T) => y): void }',
				'abstract class A { abstract m(q = <T>(y: T) => y, public a): void }',
				'const a = async <U,>(b = (x as (q = <T>(y: T) => y) => void), 1);',
				'type F = (q = (r = <T>(y: T) => y) => r, s: (t = <U>(z: U) => z) => void) => void;',
				'declare function f(q = <T>(y: T) => y): readonly string;',
				// Checked: a function with a body, an overload, a rest parameter, a
				// binding pattern, and a parameter whose type a `typeof` needs.
				'const g = <T>(y: T) => y;',
				'const h = (q = <T>(y = <U>(z: U) => z) => y) => q;',
				'function f(q = <T>(y: T) => y, a, a): readonly string { return q; }',
				'function k(q = <T>(y: T) => y): void; function k() {}',
				'class E { m(q = <T>(y: T) => y): void; m() {} }',
				'class B { constructor(public q = <T>(y: T) => y); constructor() {} }',
				'type F = (...q = <T>(y: T) => y) => void;',
				'type F = ({ x } = <T>(y: T) => y) => void;',
				'abstract class A { abstract m([x] = <T>(y: T) => y): void }',
				'type G = (q = <T>(y: T) => y, r?: typeof q) => void;',
				'declare function f(q = <T>(y: T) => y): typeof q.x;',
				'type F = (q = <T>(x: T) => x, r: (s: number) => typeof q) => void;',
				'type F = ({ x }: {} = <T>(y: T) => y) => void;',
				'type F = (q = <T>(x: T) => x) => q is any;',
				'type F = (q = <T>(x: T) => x, r: <U extends typeof q>(q: number) => U) => void;',
				'type F = (q = <T>(x: T) => x, r: { [k: string]: typeof q }) => void;',
				// Not checked: a type annotation gives the parameter's type, and a
				// `typeof` in another default or of another parameter doesn't count.
				'type F = (q: number = <T>(x: T) => x, r?: typeof q) => void;',
				'type F = (...q: any[] = <T>(y: T) => y) => void;',
				'declare function f(q = <T>(y: T) => y, r = null as typeof q): void;',
				'type F = (q = <T>(x: T) => x, r: (q: number) => typeof q) => void;',
				'declare function f(q = <T>(x: T) => x): asserts q;',
				'type F = (q = <T>(x: T) => x, r: (x: unknown) => q is number) => void;',
				// An index signature's parameter is the name `typeof` reads in it, and
				// a signature's own parameters aren't in scope in its type parameters.
				'type F = (q = <T>(x: T) => x, r: { [q: string]: typeof q }) => void;',
				'type F = <U extends typeof q>(q = <T>(x: T) => x) => void;',
				'declare function f<U = typeof q>(q = <T>(x: T) => x): void;',
			]) {
				const label = `${filename}: ${source}`;
				const path = `/${filename}`;
				const host = ts.createCompilerHost({});
				const get_source_file = host.getSourceFile;
				host.getSourceFile = (name, version) =>
					name === path
						? ts.createSourceFile(name, source, version)
						: get_source_file(name, version);
				const program = ts.createProgram(
					[path],
					{ noLib: true, strict: true, types: [], module: ts.ModuleKind.NodeNext },
					host,
				);
				const file = /** @type {ts.SourceFile} */ (program.getSourceFile(path));
				const expected = ts
					.sortAndDeduplicateDiagnostics([...program.getSemanticDiagnostics(file)])
					.filter((diagnostic) => codes.includes(diagnostic.code))
					.map((diagnostic) => [`TS${diagnostic.code}`, diagnostic.start]);
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, filename, { collect: true, errors, comments: [] });
				expect(
					errors.map((error) => [error.code, error.pos]),
					label,
				).toEqual(expected);
				expect(() => parseModule(source, filename), label).toThrow(
					expect.objectContaining({ code: expected[0][0], pos: expected[0][1] }),
				);
			}
			// A syntax error in the return type, which tsc reports alone, keeps none.
			const source = 'declare function f(q = <T>(y: T) => y): ;';
			const thrown = expect.objectContaining({ code: 'TS1012', pos: source.indexOf(';') });
			expect(() => parseModule(source, filename), source).toThrow(thrown);
			/** @type {CompileError[]} */
			const errors = [];
			expect(() => parseModule(source, filename, { collect: true, errors }), source).toThrow(
				thrown,
			);
			expect(errors, source).toEqual([]);
		}
	});

	it('records TS7059 once for each type assertion when collecting in a .mts or .cts file', () => {
		for (const filename of ['a.mts', 'a.cts']) {
			/** @type {CompileError[]} */
			const errors = [];
			parseModule('let x = <T>(<U>y);', filename, { collect: true, errors, comments: [] });
			expect(
				errors.map((error) => [error.code, error.pos]).sort((a, b) => Number(a[1]) - Number(b[1])),
				filename,
			).toEqual([
				[TS_ERRORS.RESERVED_TYPE_ASSERTION.code, 8],
				[TS_ERRORS.RESERVED_TYPE_ASSERTION.code, 12],
			]);
		}
	});

	// TypeScript's checker reports an assertion's TS7059 before it checks the
	// operand (#1326).
	it('reports an outer type assertion before the errors in its operand, as tsc does', () => {
		for (const filename of ['a.mts', 'a.cts']) {
			for (const source of [
				'const v = <A>(<B>x);',
				'const v = <A><B>x;',
				'const v = <A>(<B>(<C>x));',
				'const h = <Handler>((e) => <number>e.x);',
				'const v = <A>((a, a) => <B>a);',
				'const v = <A>{ m() { return <B>x; } };',
				'const v = <A>(<B>x); const w = <C>y;',
				// The parenthesized operand is tried as an arrow function's parameters
				// first, which threw TS1012 in a strict parse.
				'const v = <A>((x ? <B>y : z));',
			]) {
				const label = `${filename}: ${source}`;
				const path = `/${filename}`;
				const host = ts.createCompilerHost({});
				const get_source_file = host.getSourceFile;
				host.getSourceFile = (name, version) =>
					name === path
						? ts.createSourceFile(name, source, version)
						: get_source_file(name, version);
				const program = ts.createProgram(
					[path],
					{ noLib: true, types: [], module: ts.ModuleKind.NodeNext },
					host,
				);
				const file = /** @type {ts.SourceFile} */ (program.getSourceFile(path));
				const expected = ts
					.sortAndDeduplicateDiagnostics([...program.getSemanticDiagnostics(file)])
					.filter((diagnostic) => [7059, 2300].includes(diagnostic.code))
					.map((diagnostic) => [`TS${diagnostic.code}`, diagnostic.start]);
				expect(expected.length, label).toBeGreaterThan(1);
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, filename, { collect: true, errors, comments: [] });
				expect(
					errors.map((error) => [error.code, error.pos]),
					label,
				).toEqual(expected);
				expect(() => parseModule(source, filename), label).toThrow(
					expect.objectContaining({ code: expected[0][0], pos: expected[0][1] }),
				);
			}
		}
	});

	// While a `<` is tried as a generic arrow function's, a strict parse holds
	// its TS7059 and TS7060. Thrown there, a type assertion in the parameters
	// ended the attempt, and the `<` was read as a type assertion's, which
	// failed at its `,`; and a type assertion on a parenthesized function kept
	// the TS7060 of the generic arrow function it was tried as.
	it('reports TS7059 and TS7060 in a .mts or .cts file where the `<` is read', () => {
		for (const filename of ['a.mts', 'a.cts']) {
			for (const [source, code, pos] of /** @type {Array<[string, string, number]>} */ ([
				['const f = <T,>(x = <number>y) => x;', 'TS7059', 19],
				['const f = <T,>(x = () => <number>y) => x;', 'TS7059', 25],
				['const f = <T,>(x = <U,>(z = <string>w) => z) => x;', 'TS7059', 28],
				['const f = <T,>(f = async <U>(x: U) => x) => f;', 'TS7060', 26],
				['const h = <Handler>((e) => e.x);', 'TS7059', 10],
			])) {
				const label = `${filename}: ${source}`;
				/** @type {unknown} */
				let thrown_error = null;
				try {
					parseModule(source, filename);
				} catch (error) {
					thrown_error = error;
				}
				expect(thrown_error, label).toEqual(expect.objectContaining({ code, pos }));
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, filename, { collect: true, errors, comments: [] });
				expect(
					errors.map((error) => [error.code, error.pos]),
					label,
				).toEqual([[code, pos]]);
			}
		}
	});

	// A declaration file's `export const x: T;`, which only a `declare` context
	// reads yet, keeps `.d.ts` files out.
	it("parses this repository's own .ts, .mts, and .cts sources", () => {
		const root = new URL('../../../../', import.meta.url);
		/** @param {URL} directory @returns {string[]} */
		const sources = (directory) =>
			readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
				if (entry.isDirectory()) {
					return entry.name.startsWith('.') ||
						['node_modules', 'dist', 'build'].includes(entry.name)
						? []
						: sources(new URL(`${entry.name}/`, directory));
				}
				return /(?<!\.d)\.[cm]?ts$/.test(entry.name)
					? [new URL(entry.name, directory).pathname]
					: [];
			});
		const files = sources(root);
		expect(files.length).toBeGreaterThan(20);
		for (const file of files) {
			expect(() => parseModule(readFileSync(file, 'utf8'), file), file).not.toThrow();
		}
	});

	it('reads a tag where a file has JSX', () => {
		for (const filename of ['App.tsrx', 'a.tsx', 'a.jsx', 'a.js']) {
			expect(() => parseModule('let a = <T>x;', filename), filename).toThrow(
				error_with(TSRX_ERRORS.UNCLOSED_TAG),
			);
			expect(
				find_first(
					parseModule('let a = <b>x</b>;', filename),
					(node) => node.type === 'JSXElement',
				),
				filename,
			).toBeDefined();
		}
	});
});

describe('lazy destructuring is not supported', () => {
	it('rejects `&{ ... }` and `&[ ... ]` binding patterns as parse errors', () => {
		for (const source of [
			'function f(&{ a }) {}',
			'const &[x] = y;',
			'let &{ a } = b;',
			'for (const &{ v } of items) {}',
			'&[x] = expr;',
			'(&{ a }) => a;',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow();
		}
	});

	it('still parses `&` followed by an object or array literal as a bitwise AND', () => {
		const object_ast = parseModule('a & { b: 1 };', 'App.tsrx');
		const object_and = as_type(
			firstStatement(object_ast, 'ExpressionStatement').expression,
			'BinaryExpression',
		);
		expect(object_and.operator).toBe('&');
		expect(object_and.left.type).toBe('Identifier');
		expect(object_and.right.type).toBe('ObjectExpression');

		const array_ast = parseModule('x & [1];', 'App.tsrx');
		const array_and = as_type(
			firstStatement(array_ast, 'ExpressionStatement').expression,
			'BinaryExpression',
		);
		expect(array_and.operator).toBe('&');
		expect(array_and.right.type).toBe('ArrayExpression');
	});
});

describe('wrapped destructuring assignment targets', () => {
	// acorn-typescript only unwraps `as` / `!` / `satisfies` wrappers around
	// simple targets; the TSRX parser's `checkLValPattern` override extends
	// that to nested patterns so they take the pattern lane instead of
	// failing with "Assigning to rvalue".
	it('accepts TypeScript wrappers around nested destructuring patterns', () => {
		for (const source of [
			'[{ a } as T] = arr;',
			'[[b]!] = arr;',
			'[{ a } satisfies T] = arr;',
			'[b as any] = arr;',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
		}

		const ast = parseModule('[{ a } as T] = arr;', 'App.tsrx');
		const assignment = as_type(
			firstStatement(ast, 'ExpressionStatement').expression,
			'AssignmentExpression',
		);
		expect(assignment.left.type).toBe('ArrayPattern');
	});
});

describe('`var` redeclaring a catch parameter', () => {
	// Annex B lets `var` in a catch block redeclare a catch parameter that is a
	// plain name, as acorn and TypeScript allow. Parsed in a worker, so a parse
	// that never returns fails the test instead of stalling the run.
	const modes = [
		undefined,
		{ collect: true, comments: [], preserveParens: true },
		{ loose: true, comments: [] },
	];
	/** @param {string[]} sources */
	const in_every_mode = (sources) =>
		sources.flatMap((source) => modes.map((options) => ({ source, options })));

	it('lets `var` redeclare a catch parameter that is a plain name', async () => {
		const sources = [
			'export function read() {\n\ttry { throw 1; }\n\tcatch (error) { var error = 2; return error; }\n}',
			'try {} catch (e: unknown) { var e; }',
			'try {} catch (e) { for (var e of []) {} }',
			'try {} catch (e) { { var e; } }',
			'try {} catch (e) { try {} catch (e) { var e; } }',
			'function App() @{ @try { <div /> } @catch (e) { var e = 1; <span>{e}</span> } }',
			'function App() { return @try { <div /> } @catch (e) { var e = 1; <span>{e}</span> }; }',
		];

		const outcomes = await parse_in_worker(in_every_mode(sources));

		expect(outcomes).toEqual(
			sources.flatMap(() => [
				{ ok: true, errors: undefined },
				{ ok: true, errors: [] },
				{ ok: true, errors: [] },
			]),
		);
	});

	it('still rejects the redeclarations Annex B does not allow', async () => {
		// A destructured parameter and a function declaration are ECMAScript early
		// errors that TypeScript doesn't report; `let` conflicts in TypeScript too
		// (TS2492).
		/** @type {Array<[source: string, name: string, error: ErrorKind]>} */
		const sources = [
			['try {} catch ({ e }) { var e; }', 'e', UPSTREAM_ERRORS.REDECLARED],
			['try {} catch ([e]) { var e; }', 'e', UPSTREAM_ERRORS.REDECLARED],
			['try {} catch (e) { let e; }', 'e', TS_ERRORS.CATCH_PARAMETER_REDECLARED],
			['try {} catch (e) { function e() {} }', 'e', UPSTREAM_ERRORS.REDECLARED],
			[
				'function App() @{ @try { <div /> } @catch (e, reset) { var reset; <span /> } }',
				'reset',
				UPSTREAM_ERRORS.REDECLARED,
			],
		];

		const outcomes = await parse_in_worker(in_every_mode(sources.map(([source]) => source)));

		expect(outcomes).toEqual(
			sources.flatMap(([source, name, error]) => [
				thrown(error, source.lastIndexOf(name)),
				{ ok: true, errors: [code_of(error)] },
				{ ok: true, errors: [code_of(error)] },
			]),
		);
	});
});

describe('a redeclared name (#948, #952)', () => {
	// TypeScript reports a name declared twice in one symbol table as TS2451
	// where the first declaration bound is a `let`, `const`, or `using` one, and
	// as TS2300 otherwise. It binds the function declarations of a list that
	// aren't exported before the other statements. An enum with another
	// declaration of its name is TS2567, a `let`, `const`, or `using` declaration
	// of a `catch` clause's parameter in its block TS2492, and a `var` in a block
	// below one that declares its name that way TS2481. Each is reported at the
	// later declaration, and a strict parse throws it.
	const modes = [undefined, { collect: true, comments: [] }];

	/**
	 * Where `name` is last declared in `source`.
	 * @param {string} source
	 * @param {string} name
	 */
	const last = (source, name) =>
		source.search(new RegExp(`\\b${name}\\b(?![\\s\\S]*\\b${name}\\b)`));

	/**
	 * Each source's error, at the last `a` unless `at` says where.
	 * @type {Array<[source: string, error: ErrorKind, at?: number]>}
	 */
	const cases = [
		['let a;\nlet a;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['const a = 1;\nconst a = 2;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['let a, a;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['let [b, { a }] = c;\nlet a;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['using a = null;\nlet a;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['let a;\nvar a;', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['let a;\n{\n\tvar a;\n}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['function f() {\n\tconst a = 1;\n\tvar a;\n}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['namespace N {\n\tlet a;\n\tvar a;\n}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['let a;\nclass a {}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		['{\n\tlet a;\n\tclass a {}\n}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED],
		// A function declaration in a block below is in that block's table.
		['let a;\nlet a;\n{\n\tfunction a() {}\n}', TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 11],
		['var a;\nlet a;', UPSTREAM_ERRORS.REDECLARED],
		['class a {}\nlet a;', UPSTREAM_ERRORS.REDECLARED],
		['let a;\nfunction a() {}', UPSTREAM_ERRORS.REDECLARED],
		['function a() {}\nlet a;', UPSTREAM_ERRORS.REDECLARED],
		['{\n\tlet a;\n\tfunction a() {}\n}', UPSTREAM_ERRORS.REDECLARED],
		['function f(a) {\n\tlet a;\n}', UPSTREAM_ERRORS.REDECLARED],
		['{\n\tlet a;\n\tvar a;\n}', TS_ERRORS.OUTER_SCOPED_VARIABLE_INITIALIZED],
		['{\n\tconst a = 1;\n\tvar [a] = b;\n}', TS_ERRORS.OUTER_SCOPED_VARIABLE_INITIALIZED],
		['{\n\tlet a;\n\t{\n\t\tvar a;\n\t}\n}', TS_ERRORS.OUTER_SCOPED_VARIABLE_INITIALIZED],
		['for (let a; ; ) {\n\tvar a;\n}', TS_ERRORS.OUTER_SCOPED_VARIABLE_INITIALIZED],
		['try {\n} catch (a) {\n\tlet a;\n}', TS_ERRORS.CATCH_PARAMETER_REDECLARED],
		['try {\n} catch ({ a }) {\n\tconst a = 1;\n}', TS_ERRORS.CATCH_PARAMETER_REDECLARED],
		['try {\n} catch (a: unknown) {\n\tusing a = null;\n}', TS_ERRORS.CATCH_PARAMETER_REDECLARED],
		['enum a {}\nlet a;', TS_ERRORS.ENUM_REDECLARED],
		['let a;\nenum a {}', TS_ERRORS.ENUM_REDECLARED],
		['enum a {}\nvar a;', TS_ERRORS.ENUM_REDECLARED],
		['enum a {}\nfunction a() {}', TS_ERRORS.ENUM_REDECLARED],
		['const enum a {}\nclass a {}', TS_ERRORS.ENUM_REDECLARED],
		// TypeScript reports nothing for these, whose tables differ, but acorn
		// raises an ECMAScript early error.
		['{\n\tclass a {}\n\tvar a;\n}', UPSTREAM_ERRORS.REDECLARED],
		['try {\n} catch (a) {\n\tclass a {}\n}', UPSTREAM_ERRORS.REDECLARED],
	];

	it('reports the code TypeScript reports for each kind of redeclaration', async () => {
		const outcomes = await parse_in_worker(
			cases.flatMap(([source]) => modes.map((options) => ({ source, options }))),
		);

		expect(outcomes).toEqual(
			cases.flatMap(([source, error, at = last(source, 'a')]) => [
				thrown(error, at),
				{ ok: true, errors: [code_of(error)] },
			]),
		);
	});

	it('reports TS2300 where a function declaration later in the list comes first', async () => {
		// A strict parse throws the first. An exported function isn't bound first.
		/** @type {Array<[source: string, errors: Array<[ErrorKind, at: number]>]>} */
		const cases = [
			[
				'let a;\nlet a;\nfunction a() {}',
				[
					[UPSTREAM_ERRORS.REDECLARED, 11],
					[UPSTREAM_ERRORS.REDECLARED, 23],
				],
			],
			[
				'let a;\nfunction a() {}\nlet a;',
				[
					[UPSTREAM_ERRORS.REDECLARED, 16],
					[UPSTREAM_ERRORS.REDECLARED, 27],
				],
			],
			[
				'{\n\tlet a;\n\tlet a;\n\tfunction a() {}\n}',
				[
					[UPSTREAM_ERRORS.REDECLARED, 15],
					[UPSTREAM_ERRORS.REDECLARED, 28],
				],
			],
			// A comment or an escaped name between `function` and the name
			[
				'let a;\nlet a;\nfunction /* c */ a() {}',
				[
					[UPSTREAM_ERRORS.REDECLARED, 11],
					[UPSTREAM_ERRORS.REDECLARED, 31],
				],
			],
			[
				'let a;\nlet a;\nfunction \\u0061() {}',
				[
					[UPSTREAM_ERRORS.REDECLARED, 11],
					[UPSTREAM_ERRORS.REDECLARED, 23],
				],
			],
			[
				'let a;\nlet a;\nexport function a() {}',
				[
					[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 11],
					[UPSTREAM_ERRORS.REDECLARED, 30],
				],
			],
		];
		const outcomes = await parse_in_worker(
			cases.flatMap(([source]) => modes.map((options) => ({ source, options }))),
		);

		expect(outcomes).toEqual(
			cases.flatMap(([, errors]) => [
				thrown(errors[0][0], errors[0][1]),
				{ ok: true, errors: errors.map(([error]) => code_of(error)) },
			]),
		);
		for (const [source, errors] of cases) {
			for (const [, at] of errors) expect(source.slice(at), source).toMatch(/^(?:a|\\u0061)/);
		}
	});

	it('finds the earlier declaration among thousands of names (#1163)', async () => {
		const names = Array.from({ length: 3000 }, (_, index) => `let a${index};`).join('\n');
		const redeclared = `${names}\nlet a0;`;
		const before_function = `${names}\nlet a1500;\nfunction a1500() {}`;
		const outcomes = await parse_in_worker(
			[redeclared, before_function].flatMap((source) =>
				modes.map((options) => ({ source, options })),
			),
		);

		const at = before_function.lastIndexOf('let a1500') + 4;
		expect(outcomes).toEqual([
			thrown(TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, redeclared.lastIndexOf('a0')),
			{ ok: true, errors: [code_of(TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED)] },
			thrown(UPSTREAM_ERRORS.REDECLARED, at),
			{
				ok: true,
				errors: [code_of(UPSTREAM_ERRORS.REDECLARED), code_of(UPSTREAM_ERRORS.REDECLARED)],
			},
		]);
	});
});

// A directive's clause written where no directive takes it, after text, an
// element or an expression container, or with no directive before it, is
// TSRX1012 at its keyword in every mode (#1330).
describe('a clause that no directive takes', () => {
	/** @type {Array<[children: string, keyword: string]>} */
	const cases = [
		['@if (ok) {<i />} note\n\t\t@else {<b />}', '@else'],
		['@if (ok) {<i />}\n\t\tnote @else {<b />}', '@else'],
		['@if (ok) {<i />} note @else if (ok) {<b />}', '@else'],
		['@if (ok) {<i />} {x}\n\t\t@else {<b />}', '@else'],
		['@if (ok) {<i />} <em />\n\t\t@else {<b />}', '@else'],
		['@if (ok) {<i />}/* c */// note\n\t\t@else {<b />}', '@else'],
		['@for (const y of xs) {<i />} note\n\t\t@empty {<b />}', '@empty'],
		['@try {<i />} @catch (e) {<b />} note\n\t\t@pending {<u />}', '@pending'],
		['@try {<i />} @pending {<u />} note\n\t\t@catch (e) {<b />}', '@catch'],
		['@try {<i />} @catch (e) {<b />} @pending {<u />}', '@pending'],
		['@switch (x) {\n\t\t\t@case 1: {<i />}\n\t\t} note\n\t\t@case 2: {<b />}', '@case 2'],
		['@switch (x) {\n\t\t\t@case 1: {<i />}\n\t\t} note\n\t\t@default: {<b />}', '@default'],
		['@else {<b />}', '@else'],
		['<i />@else {<b />}', '@else'],
		['note @catch {<b />}', '@catch'],
		// A `<` that starts no tag, and one in a string, in a `@case` label
		['note @case x < 2: {<b />}', '@case'],
		['note @case "<": {<b />}', '@case'],
		['note @case "a\\"b": {<b />}', '@case'],
		// A block comment on the label's line, even with a `{` in it
		['note @case value /* { */: {<b />}', '@case'],
	];
	/** @param {string} children */
	const source_of = (children) =>
		`export function App({ ok, x, xs }: any) @{\n\t<p>\n\t\t${children}\n\t</p>\n}`;

	it('throws TSRX1012 at the keyword in a strict parse', () => {
		for (const [children, at] of cases) {
			const source = source_of(children);
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({
					code: TSRX_ERRORS.DETACHED_DIRECTIVE_CLAUSE.code,
					pos: source.indexOf(at),
				}),
			);
		}
	});

	it.each([{ collect: true }, { loose: true }])(
		'records it once at the keyword (%o)',
		(options) => {
			for (const [children, at] of cases) {
				const source = source_of(children);
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, 'App.tsrx', { ...options, errors, comments: [] });
				const keyword = at.split(' ')[0];
				expect(
					errors.map((error) => [error.code, source.slice(error.pos, error.end)]),
					source,
				).toEqual([[TSRX_ERRORS.DETACHED_DIRECTIVE_CLAUSE.code, keyword]]);
			}
		},
	);

	it('leaves a clause right after its block, an escaped one, and other text alone', () => {
		for (const children of [
			'@if (ok) {<i />}\n\t\t@else {<b />}',
			'@if (ok) {<i />} /* c */ @else if (x) {<b />} // c\n\t\t@else {<u />}',
			'@for (const y of xs) {<i />} @empty {<b />}',
			'@try {<i />} @pending {<u />} @catch (e) {<b />}',
			"&#64;else {'literal'}",
			'mail me@else.dev, or @else, @catch me, @casework, @default',
			// No `:` on the label's line, before a comment
			'@case value /* note: prose */ text',
			'@case value // note: prose\n\t\ttext',
			'@case value /* note\n\t\t*/: prose',
			'@case "a\\": prose" text',
			'@case\n\t\tvalue: description',
			// A keyword that goes on with a letter that isn't ASCII
			'@caseé: prose, @else ifé prose, @elseé {x}',
		]) {
			const source = source_of(children);
			/** @type {CompileError[]} */
			const errors = [];
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
			parseModule(source, 'App.tsrx', { collect: true, errors, comments: [] });
			expect(errors, source).toEqual([]);
		}
	});
});

describe('comments around empty statements', () => {
	/**
	 * @param {AST.Comment[] | undefined} comments
	 * @returns {string[] | undefined}
	 */
	const values = (comments) => comments?.map((comment) => comment.value);

	// Like Prettier, a `;` in a statement list prints as nothing, so the
	// statements around it take its comments.
	it('gives a comment after an empty statement to the statement before it', () => {
		const ast = parseModule('a; ; // c\nb;', 'App.tsrx');
		const [a, empty, b] = ast.body;
		assert_type(empty, 'EmptyStatement');

		expect(values(a.trailingComments)).toEqual([' c']);
		expect(empty.leadingComments).toBeUndefined();
		expect(empty.trailingComments).toBeUndefined();
		expect(b.leadingComments).toBeUndefined();
	});

	it('gives a comment on its own line before an empty statement to the next statement', () => {
		const ast = parseModule('a;\n// c\n;\nb;', 'App.tsrx');
		const [a, empty, b] = ast.body;
		assert_type(empty, 'EmptyStatement');

		expect(a.trailingComments).toBeUndefined();
		expect(empty.leadingComments).toBeUndefined();
		expect(values(b.leadingComments)).toEqual([' c']);
	});

	it('gives the last statement the comments after the empty statements that end a list', () => {
		const ast = parseModule('function f() {\n\ta; ; // c\n\t;\n\t// d\n}', 'App.tsrx');
		const declaration = firstStatement(ast, 'FunctionDeclaration');
		const [a] = declaration.body.body;

		expect(values(a.trailingComments)).toEqual([' c', ' d']);
	});

	it('keeps the comments of a list with only empty statements in its container', () => {
		const block_ast = parseModule('function f() {\n\t; // c\n}\nb;', 'App.tsrx');
		const declaration = firstStatement(block_ast, 'FunctionDeclaration');
		const [, b] = block_ast.body;

		expect(values(declaration.body.innerComments)).toEqual([' c']);
		expect(b.leadingComments).toBeUndefined();

		const program_ast = parseModule('; // c\n;', 'App.tsrx');
		expect(values(program_ast.innerComments)).toEqual([' c']);
	});

	it('keeps the comments of an empty statement body', () => {
		const ast = parseModule('if (x) ; // c\nelse y;', 'App.tsrx');
		const statement = firstStatement(ast, 'IfStatement');
		assert_type(statement.consequent, 'EmptyStatement');

		expect(values(statement.consequent.trailingComments)).toEqual([' c']);
	});

	// Static blocks and namespace bodies are statement lists like a function
	// body (#286), so their empty statements take no comments either.
	it('gives the comments of empty statements in static blocks and namespaces to their neighbors', () => {
		const class_ast = parseModule(
			'class A {\n\tstatic {\n\t\ta; ; // c\n\t}\n\tstatic {\n\t\t; // d\n\t}\n\tb() {}\n}',
			'App.tsrx',
		);
		const [static_block, empty_block, method] = firstStatement(class_ast, 'ClassDeclaration').body
			.body;
		assert_type(static_block, 'StaticBlock');
		assert_type(empty_block, 'StaticBlock');
		const [a, empty] = static_block.body;

		expect(values(a.trailingComments)).toEqual([' c']);
		expect(empty.trailingComments).toBeUndefined();
		expect(values(empty_block.innerComments)).toEqual([' d']);
		expect(empty_block.body[0].trailingComments).toBeUndefined();
		expect(method.leadingComments).toBeUndefined();

		const namespace_ast = parseModule(
			'namespace N {\n\ta; ; // c\n}\nnamespace M {\n\t; // d\n}\nb;',
			'App.tsrx',
		);
		const namespace = as_type(namespace_ast.body[0], 'TSModuleDeclaration');
		const empty_namespace = as_type(namespace_ast.body[1], 'TSModuleDeclaration');
		const block = as_type(namespace.body, 'TSModuleBlock');

		expect(values(block.body[0].trailingComments)).toEqual([' c']);
		expect(block.body[1].trailingComments).toBeUndefined();
		expect(values(as_type(empty_namespace.body, 'TSModuleBlock').innerComments)).toEqual([' d']);
		expect(namespace_ast.body[2].leadingComments).toBeUndefined();
	});
});

describe('parenthesized expression metadata', () => {
	/**
	 * @param {string} source
	 * @param {string} name
	 * @returns {AST.Identifier & { metadata?: { paren_start?: number } }}
	 */
	function findIdentifier(source, name) {
		const ast = parseModule(source, 'App.tsrx');
		const found = find_first(ast, (node) => node.type === 'Identifier' && node.name === name);
		if (!found) throw new Error(`No identifier ${name} found in source`);
		return /** @type {AST.Identifier & { metadata?: { paren_start?: number } }} */ (found);
	}

	// The formatter finds a node's own parentheses from here, one pair per
	// stacked JSDoc cast.
	it('records the outermost grouping paren of a parenthesized expression', () => {
		const source = 'x = /** @type {A} */ ((/** @type {B} */ (n)));';
		expect(findIdentifier(source, 'n').metadata?.paren_start).toBe(source.indexOf('(('));
	});

	it('leaves out the parens of a call or statement around the expression', () => {
		for (const source of ['foo /** @type {A} */ ((n));', 'if ((n)) {}', 'while ((n)) {}']) {
			expect(findIdentifier(source, 'n').metadata?.paren_start, source).toBe(
				source.indexOf('((') + 1,
			);
		}
		expect(findIdentifier('foo(n);', 'n').metadata?.paren_start).toBeUndefined();
	});
});

describe('mistakes that TypeScript reports only from its checker', () => {
	// TypeScript's parser accepts these and reports them as checker diagnostics.
	// `collect` and `loose` mode record them and keep parsing; a strict parse
	// throws them. Parsed in a worker, so a parse that never returns fails the
	// test instead of stalling the run.

	/**
	 * @typedef {{
	 *   source: string,
	 *   errors: Array<[error: ErrorKind, at: string]>,
	 *   throws: [error: ErrorKind, at: string],
	 *   valid?: string,
	 *   pick?: (program: AST.Program) => unknown,
	 *   pickValid?: (program: AST.Program) => unknown,
	 *   match?: Record<string, unknown> | unknown[],
	 * }} CheckerLevelCase
	 * `errors` pairs each collected error with the source text at its position,
	 * and `throws` the error a strict parse throws with its `line:column`.
	 * The node that `pick` takes from the AST is the node that `pickValid` (or
	 * `pick`) takes from the AST of the `valid` source, apart from locations, or
	 * matches `match`.
	 */

	/** @param {AST.Program} program */
	const first = (program) => program.body[0];
	/** @param {AST.Program} program */
	const last = (program) => program.body[program.body.length - 1];
	/** @param {AST.Program} program */
	const first_member = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'ClassDeclaration').body.body[0];
	/** @param {AST.Program} program */
	const first_parameter = (program) => {
		const fn = /** @type {AST.Node} */ (first(program));
		if (fn.type !== 'FunctionDeclaration' && fn.type !== 'TSDeclareFunction') {
			throw new Error(`Expected a function, got ${fn.type}`);
		}
		return fn.params[0];
	};
	/** @param {AST.Program} program */
	const constructor_parameter = (program) =>
		as_type(/** @type {AST.Node} */ (first_member(program)), 'MethodDefinition').value.params[0];
	/** @param {AST.Program} program */
	const namespace_statement = (program) =>
		as_type(
			as_type(/** @type {AST.Node} */ (first(program)), 'TSModuleDeclaration').body,
			'TSModuleBlock',
		).body[0];
	/** @param {AST.Program} program */
	const class_method_statement = (program) =>
		as_type(
			/** @type {AST.Node} */ (
				as_type(/** @type {AST.Node} */ (first(program)), 'ClassDeclaration').body.body.at(-1)
			),
			'MethodDefinition',
		).value.body?.body[0];
	/** @param {AST.Program} program */
	const function_statements = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'FunctionDeclaration').body.body;
	/** @param {AST.Program} program */
	const function_statement = (program) => function_statements(program)[0];
	/** @param {AST.Program} program */
	const block_statement = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'BlockStatement').body[0];
	/** @param {AST.Program} program */
	const interface_member = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'TSInterfaceDeclaration').body.body[0];
	/** @param {AST.Program} program */
	const first_type_parameter = (program) => {
		const declaration = /** @type {AST.Node & { typeParameters?: { params: unknown[] } }} */ (
			first(program)
		);
		return declaration.typeParameters?.params[0];
	};
	/** @param {AST.Program} program */
	const constructor_parameters = (program) =>
		as_type(/** @type {AST.Node} */ (first_member(program)), 'MethodDefinition').value.params;
	/** @param {AST.Program} program */
	const declarator_init = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0].init;
	/** @param {AST.Program} program */
	const arrow_parameters = (program) =>
		as_type(declarator_init(program), 'ArrowFunctionExpression').params;
	/** @param {AST.Program} program */
	const type_alias_type = (program) =>
		as_type(/** @type {AST.Node} */ (first(program)), 'TSTypeAliasDeclaration').typeAnnotation;
	/**
	 * `pick`, with each rest element that has a default (#726, #770) replaced by
	 * its argument, the `AssignmentPattern`: the tree that the source without the
	 * `...` gives. There must be one.
	 * @param {(program: AST.Program) => unknown} pick
	 */
	const rest_defaults_as_elements = (pick) => (/** @type {AST.Program} */ program) => {
		let found = false;
		/** @param {unknown} value @returns {unknown} */
		const unwrap = (value) => {
			if (Array.isArray(value)) return value.map(unwrap);
			if (!value || typeof value !== 'object') return value;
			const node = /** @type {{ type?: string, argument?: { type?: string } }} */ (value);
			if (node.type === 'RestElement' && node.argument?.type === 'AssignmentPattern') {
				found = true;
				return unwrap(node.argument);
			}
			return Object.fromEntries(
				Object.entries(value).map(([key, child]) => [
					key,
					key === 'metadata' ? child : unwrap(child),
				]),
			);
		};
		const node = unwrap(pick(program));
		if (!found) throw new Error('Expected a rest element with a default');
		return node;
	};

	/** @type {CheckerLevelCase[]} */
	const cases = [
		{
			source: 'type T = 1;\ntype T = 2;',
			errors: [[UPSTREAM_ERRORS.REDECLARED, 'T = 2']],
			throws: [UPSTREAM_ERRORS.REDECLARED, '2:5'],
			valid: 'type U = 1;\ntype T = 2;',
			pick: last,
		},
		{
			source: "import a from 'a';\nimport a from 'b';",
			errors: [[UPSTREAM_ERRORS.REDECLARED, "a from 'b'"]],
			throws: [UPSTREAM_ERRORS.REDECLARED, '2:7'],
			valid: "import b from 'a';\nimport a from 'b';",
			pick: last,
		},
		// Exports TypeScript's binder declares twice (#882).
		{
			source: 'export default 1;\nexport default 2;',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 1'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 2'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:0'],
			pick: last,
			match: { type: 'ExportDefaultDeclaration', declaration: { value: 2 } },
		},
		{
			// At the name of a declaration or of an exported name. The function comes
			// first, so `export { b as default }` merges with it (#1161).
			source: 'export default a;\nlet b;\nexport { b as default };\nexport default function f() {}',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'a;'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'f() {}'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:15'],
		},
		{
			source: 'let a, b;\nexport { a as default };\nexport { b as default };',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'default };\nexport'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'default };'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '2:14'],
		},
		{
			source: 'let a, c;\nexport { a as b, c as b };\nexport * as b from "m";',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'b, c'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'b };'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'b from'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '2:14'],
			pick: (program) => program.body[1],
			match: {
				type: 'ExportNamedDeclaration',
				specifiers: [{ exported: { name: 'b' } }, { exported: { name: 'b' } }],
			},
		},
		// `export =` declares the name `export=` (#1161).
		{
			source: 'let x = 1, y = 2;\nexport = x;\nexport = y;',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'x;'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'y;'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '2:9'],
		},
		// A string name is the name it spells.
		{
			source: 'let a = 1, c = 2;\nexport { a as "b" };\nexport { c as b };',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, '"b"'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'b };'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '2:14'],
		},
		// `export * as default` exports a name, which isn't a default export.
		{
			source: 'export * as default from "m";\nexport * as default from "n";',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'default from "m"'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'default from "n"'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:12'],
		},
		// TypeScript's binder declares a function before the other statements.
		{
			source: 'declare const x: unknown;\nexport default x;\nexport default function f() {}',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'x;'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'f()'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '2:15'],
		},
		// A parenthesized name is an expression to TypeScript, reported at `export`.
		{
			source: 'let a = 1, c = 1;\nexport default (a);\nexport default c;',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default (a)'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'c;'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '2:0'],
		},
		// Each namespace and ambient module has exports of its own.
		{
			source: 'declare namespace N { const a: number; export { a }; export { a }; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; export'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:48'],
		},
		{
			source: 'declare module "m" {\n\texport default 1;\n\texport default 2;\n}',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 1'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 2'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '2:1'],
		},
		// The blocks of one namespace, and of one ambient module, share their
		// exports (#1213).
		{
			source:
				'declare namespace N { const a: number; export { a }; }\ndeclare namespace N { const b: number; export { b as a }; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }\ndeclare'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:48'],
		},
		{
			source:
				'declare module \'m\' { const a: number; export { a }; }\ndeclare module "m" { const b: number; export { b as a }; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }\ndeclare'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:47'],
		},
		{
			source: "declare module 'm' { export default 1; }\ndeclare module 'm' { export default 2; }",
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 1'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 2'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:21'],
		},
		{
			// `A.B` exports `B` from `A`, as an ambient `A` without export
			// declarations exports each of its declarations.
			source:
				'declare namespace A.B { const a: number; export { a }; }\ndeclare namespace A { namespace B { const b: number; export { b as a }; } }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; }\n'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a }; } }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:50'],
		},
		// So do the declarations they export.
		{
			source:
				'declare namespace N { export const a: number; }\ndeclare namespace N { export const a: number; }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: number; }\n'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: number; }'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:35'],
		},
		{
			// Each block's functions first, and the first declaration's kind sets
			// the code.
			source:
				'declare namespace N { let a: 1; function f(): void; }\ndeclare namespace N { const f: 1; var a: 1; }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: 1; f'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'f(): void'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'f: 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: 1; }'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:26'],
		},
		{
			source: 'namespace N { export enum E {} }\nnamespace N { export const E = 1; }',
			errors: [
				[TS_ERRORS.ENUM_REDECLARED, 'E {}'],
				[TS_ERRORS.ENUM_REDECLARED, 'E = 1'],
			],
			throws: [TS_ERRORS.ENUM_REDECLARED, '1:26'],
		},
		{
			source:
				'namespace N { export const [a, { b }] = [1, { b: 2 }]; }\nnamespace N { export let b = 1; }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'b }'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'b = 1'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:33'],
		},
		{
			source: 'namespace N { export import A = X.Y; }\nnamespace N { export import A = X.Z; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'A = X.Y'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'A = X.Z'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:28'],
		},
		{
			// Within one block, the scope check reports the second declaration as
			// it reads it. Those of two blocks come by position with it, as tsc
			// sorts them, and a strict parse throws the first (#1263).
			source:
				'namespace N { export const a = 1; }\nnamespace N { export const a = 2; export const a = 3; }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 2'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 3'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:27'],
		},
		{
			source:
				'namespace N { export const a = 1; }\nnamespace N { export const a = 2; function f(x, x) {} }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 2'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'x, x'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'x) {}'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:27'],
		},
		{
			source: 'namespace N { export const a = 1; const z; }\nnamespace N { export const a = 2; }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 1'],
				[TS_ERRORS.DECLARATION_NOT_INITIALIZED, 'z;'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 2'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:27'],
		},
		{
			source:
				'namespace O { export namespace N { export const a = 1; } export namespace N { export const a = 2; export const a = 3; } }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 2'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 3'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:48'],
		},
		{
			source:
				"declare module 'm' { export const a: number; }\ndeclare module 'm' { export const a: number; export const a: string; }",
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: number; }\n'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: number; export'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a: string'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:34'],
		},
		{
			// So do the module's own.
			source: 'export default 1; let q = 1; let q = 2; export default 2;',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'q = 2'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 2'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:0'],
		},
		{
			// A strict parse that also tells a redeclaration's code from the rest of
			// the input (see `#declaresFunctionLater`) parses it once for both.
			source: 'export default 1;\nlet a;\nlet a;\nfunction a() {}\nexport default 2;',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 1'],
				[UPSTREAM_ERRORS.REDECLARED, 'a;\nfunction'],
				[UPSTREAM_ERRORS.REDECLARED, 'a() {}'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'export default 2'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:0'],
		},
		// A namespace's name is a value when the namespace is instantiated, and
		// shares the name with anything otherwise (#1263).
		{
			source:
				'declare namespace N { var X: number; }\ndeclare namespace N { let X: number; }\ndeclare namespace N { namespace X {} }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'X: number; }\ndeclare namespace N { let'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'X: number; }\ndeclare namespace N { namespace'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:26'],
		},
		{
			source:
				'namespace N { export namespace a { export const x = 1; } }\nnamespace N { export const a = 1; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a { export'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a = 1'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:31'],
		},
		{
			// An exported name whose declaration is a value makes it instantiated.
			source:
				'declare namespace N { namespace a { const x: number; export { x }; } }\ndeclare namespace N { const a: number; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a { const'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a: number; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:32'],
		},
		{
			source:
				'namespace N { export const a = 1; }\nnamespace N { export namespace a { export const enum E {} } }',
			errors: [
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a = 1'],
				[TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, 'a { export const enum'],
			],
			throws: [TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED, '1:27'],
		},
		// An export specifier and `export import` are both aliases (#1263).
		{
			source:
				'declare namespace N { export import A = Y.Z; }\ndeclare namespace N { const b: number; export { b as A }; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'A = Y.Z'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'A }; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:36'],
		},
		// At one position, by code, as tsc sorts them (#1263).
		{
			source:
				'namespace N { export var a = 1; }\nnamespace N { export enum a {} }\nnamespace N { export let a = 1; }',
			errors: [
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a = 1; }\nnamespace N { export enum'],
				[TS_ERRORS.ENUM_REDECLARED, 'a = 1; }\nnamespace N { export enum'],
				[TS_ERRORS.ENUM_REDECLARED, 'a {}'],
				[TS_ERRORS.DUPLICATE_IDENTIFIER, 'a = 1; }'],
			],
			throws: [TS_ERRORS.DUPLICATE_IDENTIFIER, '1:25'],
		},
		// A default-exported class's name is the default export's, so a second
		// one is another default export, not a redeclaration (#1213).
		{
			source: 'export default class C {}\nexport default class C {}',
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'C {}\nexport'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'C {}'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '1:21'],
		},
		{
			source:
				"declare module 'm' {\n\texport default abstract class C {}\n\texport default class C {}\n}",
			errors: [
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'C {}\n\texport'],
				[TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, 'C {}\n}'],
			],
			throws: [TS_ERRORS.MULTIPLE_DEFAULT_EXPORTS, '2:31'],
		},
		// A type-only import with a default and named bindings (#881).
		{
			source: "import type a, { b } from 'a';",
			errors: [[TS_ERRORS.TYPE_IMPORT_DEFAULT_AND_NAMED, 'type a']],
			throws: [TS_ERRORS.TYPE_IMPORT_DEFAULT_AND_NAMED, '1:7'],
			pick: first,
			match: {
				type: 'ImportDeclaration',
				importKind: 'type',
				specifiers: [{ type: 'ImportDefaultSpecifier' }, { type: 'ImportSpecifier' }],
			},
		},
		{
			// Empty named bindings too (#1161).
			source: "import type a, {} from 'a';",
			errors: [[TS_ERRORS.TYPE_IMPORT_DEFAULT_AND_NAMED, 'type a']],
			throws: [TS_ERRORS.TYPE_IMPORT_DEFAULT_AND_NAMED, '1:7'],
			pick: first,
			match: { type: 'ImportDeclaration', specifiers: [{ type: 'ImportDefaultSpecifier' }] },
		},
		// `import type` on an import alias, at the declaration (#785).
		{
			source: 'import type A = B.C;',
			errors: [[TS_ERRORS.IMPORT_ALIAS_IMPORT_TYPE, 'import type']],
			throws: [TS_ERRORS.IMPORT_ALIAS_IMPORT_TYPE, '1:0'],
			pick: first,
			match: { type: 'TSImportEqualsDeclaration', importKind: 'type' },
		},
		{
			source: 'export import type A = B.C;',
			errors: [[TS_ERRORS.IMPORT_ALIAS_IMPORT_TYPE, 'export import']],
			throws: [TS_ERRORS.IMPORT_ALIAS_IMPORT_TYPE, '1:0'],
		},
		// A function body in an ambient context, at the body (#784).
		{
			source: 'declare function f(): void {}',
			errors: [[TS_ERRORS.AMBIENT_IMPLEMENTATION, '{}']],
			throws: [TS_ERRORS.AMBIENT_IMPLEMENTATION, '1:27'],
			pick: first,
			match: { declare: true, id: { name: 'f' }, body: { type: 'BlockStatement' } },
		},
		{
			source: 'declare namespace N {\n\tfunction f() {\n\t\treturn 1;\n\t}\n}',
			errors: [[TS_ERRORS.AMBIENT_IMPLEMENTATION, '{\n\t\treturn']],
			throws: [TS_ERRORS.AMBIENT_IMPLEMENTATION, '2:14'],
			pick: namespace_statement,
			match: { type: 'FunctionDeclaration', body: { body: [{ type: 'ReturnStatement' }] } },
		},
		{
			source: 'class A { abstract m(): void; }',
			errors: [[UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS, 'abstract m']],
			throws: [UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS, '1:10'],
			valid: 'abstract class A { abstract m(): void; }',
			pick: first_member,
		},
		{
			source: 'declare class A { x = 1; }',
			errors: [[UPSTREAM_ERRORS.AMBIENT_INITIALIZER, '= 1']],
			throws: [UPSTREAM_ERRORS.AMBIENT_INITIALIZER, '1:20'],
			valid: 'class A { x = 1; }',
			pick: first_member,
		},
		{
			source: 'declare let x = 1;',
			errors: [[UPSTREAM_ERRORS.AMBIENT_INITIALIZER, '1;']],
			throws: [UPSTREAM_ERRORS.AMBIENT_INITIALIZER, '1:16'],
			valid: 'let x = 1;',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations,
		},
		{
			source: 'abstract class A { static abstract x: number; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'abstract x']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:26'],
			pick: first_member,
			match: { static: true, abstract: true, key: { name: 'x' } },
		},
		{
			source: 'class A {\n\tconstructor(readonly public x: number) {}\n}',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'public x']],
			// At the modifier, not at its column on the first line (#735).
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '2:22'],
			valid: 'class A {\n\tconstructor(public readonly x: number) {}\n}',
			pick: constructor_parameter,
		},
		{
			source: 'class A { constructor(readonly readonly x: number) {} }',
			// At the repeated modifier (sveltejs/acorn-typescript#129).
			errors: [[UPSTREAM_ERRORS.DUPLICATE_MODIFIER, 'readonly x']],
			throws: [UPSTREAM_ERRORS.DUPLICATE_MODIFIER, '1:31'],
			valid: 'class A { constructor(readonly x: number) {} }',
			pick: constructor_parameter,
		},
		{
			source: 'class A { private private x = 1; }',
			errors: [[TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, 'private x']],
			throws: [TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, '1:18'],
			valid: 'class A { private x = 1; }',
			pick: first_member,
		},
		{
			source: 'class A { public protected x = 1; }',
			// The first one stays.
			errors: [[TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, 'protected']],
			throws: [TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, '1:17'],
			valid: 'class A { public x = 1; }',
			pick: first_member,
		},
		{
			source: 'class A {\n\tconstructor(private public readonly x: number) {}\n}',
			errors: [[TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, 'public']],
			throws: [TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN, '2:21'],
			valid: 'class A {\n\tconstructor(private readonly x: number) {}\n}',
			pick: constructor_parameter,
		},
		// An `accessor` property's modifiers that acorn-typescript doesn't check,
		// which the output keeps in the source's order, where esbuild and Babel
		// reject them (#235).
		{
			source: 'class A { accessor static x = 1; }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'static x']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:19'],
			valid: 'class A { static accessor x = 1; }',
			pick: first_member,
		},
		{
			source: 'class A { accessor static #x = 1; }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'static #x']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:19'],
			valid: 'class A { static accessor #x = 1; }',
			pick: first_member,
		},
		{
			source: 'class A { accessor readonly x = 1; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'readonly x']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:19'],
			pick: first_member,
			match: { accessor: true, readonly: true },
		},
		{
			source: 'class A { declare accessor x: number; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'accessor x']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:18'],
			pick: first_member,
			match: { accessor: true, declare: true },
		},
		{
			source: 'abstract class A { private accessor abstract x: number; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'abstract x']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:36'],
			pick: first_member,
			match: { accessibility: 'private', accessor: true, abstract: true },
		},
		// The same for the modifiers of any other member: an access modifier with
		// `abstract`, and `accessor` on a method, which acorn-typescript doesn't
		// check either.
		{
			source: 'abstract class A { private abstract m(): void; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'abstract m']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:27'],
			pick: first_member,
			match: { accessibility: 'private', abstract: true, kind: 'method' },
		},
		{
			source: 'abstract class A { abstract private x: number; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'private x']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:28'],
			pick: first_member,
			match: { accessibility: 'private', abstract: true },
		},
		{
			source: 'abstract class A { abstract public m(): void; }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'public m']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:28'],
			valid: 'abstract class A { public abstract m(): void; }',
			pick: first_member,
		},
		{
			source: 'abstract class A { abstract protected get g(): number; }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'protected get']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:28'],
			valid: 'abstract class A { protected abstract get g(): number; }',
			pick: first_member,
		},
		{
			// With decorators too: TypeScript reports a method's modifiers first.
			source: 'class B { m() {} }\nclass A extends B { @dec override accessor m() {} }',
			errors: [[TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, 'accessor m']],
			throws: [TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, '2:34'],
			pick: last,
			match: { body: { body: [{ override: true, kind: 'method' }] } },
		},
		{
			source: 'class B { m() {} }\nclass A extends B { override accessor m() {} }',
			errors: [[TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, 'accessor m']],
			throws: [TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, '2:29'],
			pick: last,
			match: { body: { body: [{ override: true, kind: 'method', value: { body: {} } }] } },
		},
		// `abstract` on a constructor is TS1242, where acorn-typescript threw TS1245
		// for its body, or reported TS1244 outside an abstract class, and nothing
		// for one without a body.
		{
			source: 'abstract class A { abstract constructor() {} }',
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract constructor']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '1:19'],
			pick: first_member,
			match: { kind: 'constructor', abstract: true, value: { body: { type: 'BlockStatement' } } },
		},
		{
			source: "class A { public abstract 'constructor'(public x: number) {} }",
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '1:17'],
			pick: first_member,
			match: { kind: 'constructor', abstract: true, accessibility: 'public' },
		},
		{
			source: 'abstract class A { abstract constructor(); }',
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract constructor']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '1:19'],
			pick: first_member,
			match: { kind: 'constructor', abstract: true },
		},
		// Also before an `async`, where acorn's error for an `async` constructor
		// goes too, and with a line continuation in the name.
		{
			source: 'class A { abstract async constructor() {} }',
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract async']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '1:10'],
			pick: first_member,
			match: { kind: 'constructor', abstract: true, value: { async: true } },
		},
		{
			source: "abstract class A { abstract 'construc\\\ntor'() {} }",
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '1:19'],
			pick: first_member,
			match: { kind: 'constructor', abstract: true },
		},
		// The first error of the modifiers of a `static` constructor, which
		// TypeScript reports instead of TS1089 for `static`.
		{
			source: 'class A { static accessor constructor() {} }',
			errors: [[TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, 'accessor constructor']],
			throws: [TS_ERRORS.ACCESSOR_MODIFIER_NOT_ALLOWED, '1:17'],
			pick: first_member,
			match: { static: true },
		},
		{
			source: 'class A { static public constructor() {} }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'public constructor']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:17'],
			pick: first_member,
			match: { static: true, accessibility: 'public' },
		},
		// An `async` constructor, at the `async`, where acorn threw `Constructor
		// can't be an async method` at the name. It stays async, as TypeScript
		// reads it.
		{
			source: 'class A { async constructor() { await 1; } }',
			errors: [[TS_ERRORS.MODIFIER_ON_CONSTRUCTOR, 'async']],
			throws: [TS_ERRORS.MODIFIER_ON_CONSTRUCTOR, '1:10'],
			pick: first_member,
			match: {
				kind: 'constructor',
				value: { async: true, body: { body: [{ expression: { type: 'AwaitExpression' } }] } },
			},
		},
		// TypeScript reads an `async` before a method's other modifiers as a
		// modifier too, which acorn read as the name (#235).
		{
			source: 'abstract class A { async abstract m(): Promise<void>; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'async abstract']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:19'],
			pick: first_member,
			match: { abstract: true, key: { name: 'm' }, value: { async: true } },
		},
		{
			source: 'class A { async static *m() { await 1; } }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'static *m']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:16'],
			valid: 'class A { static async *m() { await 1; } }',
			pick: first_member,
		},
		{
			source: 'class B { m() {} }\nclass A extends B { async override m() {} }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'override m']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '2:26'],
			valid: 'class B { m() {} }\nclass A extends B { override async m() {} }',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (last(program)), 'ClassDeclaration').body.body[0],
		},
		// TypeScript reports only the first error of the modifiers: not also
		// `public` after `static`, or `static` with `abstract`.
		{
			source: 'class A { async static public m() {} }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'static public']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:16'],
			pick: first_member,
			match: { static: true, accessibility: 'public', value: { async: true } },
		},
		{
			source: 'abstract class A { abstract async static m(): Promise<void>; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'async static']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:28'],
			pick: first_member,
			match: { static: true, abstract: true, value: { async: true } },
		},
		// Nor acorn-typescript's errors of the modifiers that it raises at the
		// member's start, after them: TS1244 for `abstract` in a class that isn't
		// abstract.
		{
			source: 'class A { async static abstract m(): void; }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'static abstract']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:16'],
			pick: first_member,
			match: { static: true, abstract: true, value: { async: true } },
		},
		{
			source: 'class A { async public public m() {} }',
			errors: [[TS_ERRORS.MODIFIER_MUST_PRECEDE, 'public public']],
			throws: [TS_ERRORS.MODIFIER_MUST_PRECEDE, '1:16'],
			pick: first_member,
			match: { accessibility: 'public', value: { async: true } },
		},
		// One that acorn-typescript doesn't report.
		{
			source: 'abstract class A { private async abstract m(): Promise<void>; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'abstract m']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:33'],
			pick: first_member,
			match: { accessibility: 'private', abstract: true, value: { async: true } },
		},
		// An error before the `async`, once: acorn-typescript's TS1030, or the
		// TS1243 it doesn't report.
		{
			source: 'abstract class A { abstract abstract async public m(): Promise<void>; }',
			errors: [[UPSTREAM_ERRORS.DUPLICATE_MODIFIER, 'abstract async']],
			throws: [UPSTREAM_ERRORS.DUPLICATE_MODIFIER, '1:28'],
			pick: first_member,
			match: { abstract: true, value: { async: true } },
		},
		{
			source: 'abstract class A { abstract private async static m(): Promise<void>; }',
			errors: [[TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, 'private async']],
			throws: [TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH, '1:28'],
			pick: first_member,
			match: { abstract: true, static: true, value: { async: true } },
		},
		{
			source: 'class A { async async m() {} }',
			errors: [[TS_ERRORS.MODIFIER_ALREADY_SEEN, 'async m']],
			throws: [TS_ERRORS.MODIFIER_ALREADY_SEEN, '1:16'],
			valid: 'class A { async m() {} }',
			pick: first_member,
		},
		// acorn-typescript's error for another of its modifiers, which it raises
		// at the member's start, is at that modifier.
		{
			source: 'class A { async abstract m(): Promise<void>; }',
			errors: [[UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS, 'abstract m']],
			throws: [UPSTREAM_ERRORS.ABSTRACT_METHOD_IN_CLASS, '1:16'],
			pick: first_member,
			match: { abstract: true, key: { name: 'm' }, value: { async: true } },
		},
		{
			source: 'function f(...a?: number[]) {}',
			errors: [[TS_ERRORS.OPTIONAL_REST_PARAMETER, '?']],
			throws: [TS_ERRORS.OPTIONAL_REST_PARAMETER, '1:15'],
			valid: 'declare function f(...a?: number[]): void;',
			pick: first_parameter,
		},
		{
			source: 'function f(a: string, ...b?: number[]): void;\nfunction f() {}',
			errors: [[TS_ERRORS.OPTIONAL_REST_PARAMETER, '?:']],
			throws: [TS_ERRORS.OPTIONAL_REST_PARAMETER, '1:26'],
			valid: 'declare function f(a: string, ...b?: number[]): void;',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSDeclareFunction').params,
		},
		{
			source: 'class A { constructor(public ...rest: number[]) {} }',
			errors: [[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public']],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:22'],
			valid: 'class A { constructor(...rest: number[]) {} }',
			pick: constructor_parameter,
		},
		{
			// On a method, TS2369 too.
			source: 'class A { m(a: string, readonly ...rest: number[]) {} }',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'readonly'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'readonly'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:23'],
			valid: 'class A { m(a: string, ...rest: number[]) {} }',
			pick: first_member,
		},
		{
			source: 'class A { constructor(@dec public ...rest: number[]) {} }',
			errors: [[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public']],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:27'],
			valid: 'class A { constructor(@dec ...rest: number[]) {} }',
			pick: constructor_parameter,
		},
		{
			source: 'class A { constructor(private readonly ...rest: number[], b) {} }',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'private readonly ...'],
				[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...rest'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:22'],
			pick: first_member,
			match: {
				value: {
					params: [
						{ type: 'RestElement', argument: { name: 'rest' } },
						{ type: 'Identifier', name: 'b' },
					],
				},
			},
		},
		{
			source: '@dec function f() {}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: 'function f() {}',
			pick: first,
		},
		{
			source: '@a @b(1) const x = 1;',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@a']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: 'const x = 1;',
			pick: first,
		},
		{
			source: '@dec interface I {}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: 'interface I {}',
			pick: first,
		},
		{
			source: "@dec import a from 'a';",
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: "import a from 'a';",
			pick: first,
		},
		{
			source: 'export @dec function f() {}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:7'],
			valid: 'export function f() {}',
			pick: first,
		},
		{
			source: 'export default @dec async function f() {}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:15'],
			valid: 'export default async function f() {}',
			pick: first,
		},
		{
			// No other class takes the decorators written before `export`.
			source: '@dec export const A = class {};',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: 'export const A = class {};',
			pick: first,
		},
		{
			source: 'function f() {\n\t@dec const x = 1;\n}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '2:1'],
			valid: 'function f() {\n\tconst x = 1;\n}',
			pick: first,
		},
		{
			// No other class takes the decorators.
			source: '@dec function f() {}\nclass A {}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '1:0'],
			valid: 'function f() {}\nclass A {}',
			pick: (program) => program.body,
		},
		{
			source: 'export function App() @{\n\t@dec const x = 1;\n\t<div>{x}</div>\n}',
			errors: [[TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec']],
			throws: [TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '2:1'],
		},
		{
			source: 'class A { @dec constructor() {} }',
			errors: [[UPSTREAM_ERRORS.DECORATED_CONSTRUCTOR, '@dec']],
			throws: [UPSTREAM_ERRORS.DECORATED_CONSTRUCTOR, '1:10'],
			pick: first_member,
			match: {
				type: 'MethodDefinition',
				kind: 'constructor',
				decorators: [{ type: 'Decorator', expression: { name: 'dec' } }],
			},
		},
		{
			source: 'class A { private #x = 1; }',
			errors: [[UPSTREAM_ERRORS.PRIVATE_ELEMENT_ACCESSIBILITY, 'private']],
			throws: [UPSTREAM_ERRORS.PRIVATE_ELEMENT_ACCESSIBILITY, '1:10'],
			pick: first_member,
			match: { type: 'PropertyDefinition', accessibility: 'private', key: { name: 'x' } },
		},
		{
			source: 'abstract class A { abstract #x: number; }',
			errors: [[UPSTREAM_ERRORS.PRIVATE_ELEMENT_ABSTRACT, 'abstract #x']],
			throws: [UPSTREAM_ERRORS.PRIVATE_ELEMENT_ABSTRACT, '1:19'],
			pick: first_member,
			match: { abstract: true, key: { type: 'PrivateIdentifier', name: 'x' } },
		},
		{
			source: 'interface I { private x: number }',
			errors: [[UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, 'private x']],
			throws: [UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, '1:14'],
			pick: interface_member,
			match: { type: 'TSPropertySignature', accessibility: 'private', key: { name: 'x' } },
		},
		{
			source: 'type T = { static m(): void };',
			errors: [[UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, 'static m']],
			throws: [UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, '1:11'],
			pick: (program) =>
				as_type(
					as_type(/** @type {AST.Node} */ (first(program)), 'TSTypeAliasDeclaration')
						.typeAnnotation,
					'TSTypeLiteral',
				).members[0],
			match: { type: 'TSMethodSignature', static: true, key: { name: 'm' } },
		},
		{
			source: 'interface I {\n\tstatic\n\tx: number;\n}',
			errors: [[UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, 'static\n']],
			throws: [UPSTREAM_ERRORS.TYPE_MEMBER_MODIFIER, '2:1'],
			pick: interface_member,
			match: { type: 'TSPropertySignature', static: true, key: { name: 'x' } },
		},
		{
			source: 'interface I<public T> {}',
			errors: [[UPSTREAM_ERRORS.TYPE_PARAMETER_MODIFIER, 'public T']],
			throws: [UPSTREAM_ERRORS.TYPE_PARAMETER_MODIFIER, '1:12'],
			pick: first_type_parameter,
			match: { type: 'TSTypeParameter', accessibility: 'public', name: { name: 'T' } },
		},
		{
			source: 'function f<in T>() {}',
			errors: [[UPSTREAM_ERRORS.VARIANCE_MODIFIER, 'in T']],
			throws: [UPSTREAM_ERRORS.VARIANCE_MODIFIER, '1:11'],
			valid: 'interface I<in T> {}',
			pick: first_type_parameter,
		},
		{
			source: 'class A { out x = 1; }',
			errors: [[UPSTREAM_ERRORS.VARIANCE_MODIFIER, 'out x']],
			throws: [UPSTREAM_ERRORS.VARIANCE_MODIFIER, '1:10'],
			pick: first_member,
			match: { type: 'PropertyDefinition', out: true, key: { name: 'x' } },
		},
		{
			source: 'function f({ a }?: { a: number }) {}',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '{ a }?']],
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:11'],
			valid: 'declare function f({ a }?: { a: number }): void;',
			pick: first_parameter,
		},
		{
			source: 'const o = { m([a]?: number[]) {} };',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '[a]?']],
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:14'],
			valid: 'declare function m([a]?: number[]): void;',
			pick: (program) =>
				as_type(
					/** @type {AST.Property} */ (
						as_type(
							as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration')
								.declarations[0].init,
							'ObjectExpression',
						).properties[0]
					).value,
					'FunctionExpression',
				).params[0],
			pickValid: first_parameter,
		},
		{
			source: 'export function App({ a }?: { a: number }) @{\n\t<div />\n}',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '{ a }?']],
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:20'],
			pick: (program) =>
				as_type(
					as_type(/** @type {AST.Node} */ (first(program)), 'ExportNamedDeclaration').declaration,
					'FunctionDeclaration',
				).params[0],
			match: { type: 'ObjectPattern', optional: true },
		},
		{
			source: 'function f(...a: number[],) {}',
			errors: [[TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, ',)']],
			throws: [TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, '1:25'],
			valid: 'function f(...a: number[]) {}',
			pick: first,
		},
		{
			// TS1014 at the rest parameter (#956).
			source: 'function f(...a: number[], b: string) {}',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:11'],
			pick: first,
			match: { params: [{ type: 'RestElement' }, { type: 'Identifier', name: 'b' }] },
		},
		{
			// TS2462 at an assignment pattern's rest element (#956).
			source: '[...a, b] = c;',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:1'],
		},
		{
			source: '({ ...a, b } = c);',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:3'],
		},
		{
			// TS1014 at an async arrow function's rest parameter.
			source: 'const f = async (x, ...a: string[], y) => x;',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:20'],
		},
		{
			// TS2462 at the rest element's target (#956).
			source: 'const [...a, b] = c;',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, b']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:10'],
			pick: first,
			match: {
				declarations: [
					{ id: { elements: [{ type: 'RestElement' }, { type: 'Identifier', name: 'b' }] } },
				],
			},
		},
		{
			source: 'function f(...a: number[], /* last */\n) {}',
			errors: [[TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, ', /*']],
			throws: [TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, '1:25'],
			valid: 'function f(...a: number[] /* last */\n) {}',
			pick: first,
		},
		{
			source: 'const f = (...a: number[],) => a;',
			errors: [[TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, ',)']],
			throws: [TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, '1:25'],
			valid: 'const f = (...a: number[]) => a;',
			pick: first,
		},
		{
			source: "import j from './a.json' with { type: 'json', type: 'x' };",
			// acorn-typescript reports it after the repeated attribute's value.
			errors: [[TSRX_ERRORS.DUPLICATED_ATTRIBUTE_KEY, ' };']],
			throws: [TSRX_ERRORS.DUPLICATED_ATTRIBUTE_KEY, '1:55'],
			pick: first,
			match: { attributes: [{ value: { value: 'json' } }, { value: { value: 'x' } }] },
		},
		{
			source: 'export { missing };',
			errors: [[UPSTREAM_ERRORS.EXPORT_NOT_DEFINED, 'missing }']],
			throws: [UPSTREAM_ERRORS.EXPORT_NOT_DEFINED, '1:9'],
			valid: 'const missing = 1;\nexport { missing };',
			pick: last,
		},
		{
			source: 'a?.b = c;',
			errors: [[UPSTREAM_ERRORS.OPTIONAL_CHAIN_ASSIGNMENT, 'a?.b']],
			throws: [UPSTREAM_ERRORS.OPTIONAL_CHAIN_ASSIGNMENT, '1:0'],
			pick: first,
			match: {
				expression: { type: 'AssignmentExpression', left: { type: 'ChainExpression' } },
			},
		},
		{
			source: 'a?.b += c;',
			errors: [[UPSTREAM_ERRORS.OPTIONAL_CHAIN_ASSIGNMENT, 'a?.b']],
			throws: [UPSTREAM_ERRORS.OPTIONAL_CHAIN_ASSIGNMENT, '1:0'],
			pick: first,
			match: {
				expression: {
					type: 'AssignmentExpression',
					operator: '+=',
					left: { type: 'ChainExpression' },
				},
			},
		},
		{
			// Not called, TS17012 (#966).
			source: 'import.foo`x`;',
			errors: [[UPSTREAM_ERRORS.IMPORT_META_PROPERTY, 'foo`']],
			throws: [UPSTREAM_ERRORS.IMPORT_META_PROPERTY, '1:7'],
		},
		{
			source: 'import.foo?.<T>();',
			errors: [[TS_ERRORS.IMPORT_META_PROPERTY_CALL, 'foo?.']],
			throws: [TS_ERRORS.IMPORT_META_PROPERTY_CALL, '1:7'],
		},
		{
			// With an escape in the name, only that (see below).
			source: 'import.f\\u006fo();',
			errors: [[TS_ERRORS.IMPORT_META_PROPERTY_CALL, 'f\\u006fo(']],
			throws: [TS_ERRORS.IMPORT_META_PROPERTY_CALL, '1:7'],
		},
		{
			// Called, it's TS18061 (#966).
			source: "import.foo('x');",
			errors: [[TS_ERRORS.IMPORT_META_PROPERTY_CALL, "foo('x')"]],
			throws: [TS_ERRORS.IMPORT_META_PROPERTY_CALL, '1:7'],
			pick: first,
			match: {
				expression: {
					type: 'CallExpression',
					callee: { type: 'MetaProperty', meta: { name: 'import' }, property: { name: 'foo' } },
				},
			},
		},
		{
			source: 'const x = new.target;',
			errors: [[UPSTREAM_ERRORS.NEW_TARGET_OUTSIDE_FUNCTION, 'new.target']],
			throws: [UPSTREAM_ERRORS.NEW_TARGET_OUTSIDE_FUNCTION, '1:10'],
			valid: 'function f() {\n\tconst x = new.target;\n}',
			pick: first,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'FunctionDeclaration').body.body[0],
		},
		{
			source: 'super();',
			errors: [
				[UPSTREAM_ERRORS.SUPER_OUTSIDE_METHOD, 'super'],
				[UPSTREAM_ERRORS.SUPER_CALL_OUTSIDE_CONSTRUCTOR, 'super'],
			],
			throws: [UPSTREAM_ERRORS.SUPER_OUTSIDE_METHOD, '1:0'],
			valid: 'class A extends B {\n\tconstructor() {\n\t\tsuper();\n\t}\n}',
			pick: first,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first_member(program)), 'MethodDefinition').value.body
					?.body[0],
		},
		{
			source: 'class A {\n\tconstructor() {\n\t\tsuper();\n\t}\n}',
			errors: [[UPSTREAM_ERRORS.SUPER_CALL_OUTSIDE_CONSTRUCTOR, 'super']],
			throws: [UPSTREAM_ERRORS.SUPER_CALL_OUTSIDE_CONSTRUCTOR, '3:2'],
			valid: 'class A extends B {\n\tconstructor() {\n\t\tsuper();\n\t}\n}',
			pick: class_method_statement,
		},
		{
			source: 'namespace N {\n\tconst x = await 42;\n}',
			errors: [[TS_ERRORS.AWAIT_EXPRESSION_NOT_ALLOWED, 'await 42']],
			throws: [TS_ERRORS.AWAIT_EXPRESSION_NOT_ALLOWED, '2:11'],
			valid: 'const x = await 42;',
			pick: namespace_statement,
			pickValid: first,
		},
		{
			source: 'namespace N {\n\tfor await (const x of y) {}\n}',
			errors: [[TS_ERRORS.FOR_AWAIT_NOT_ALLOWED, 'await (']],
			throws: [TS_ERRORS.FOR_AWAIT_NOT_ALLOWED, '2:5'],
			valid: 'for await (const x of y) {}',
			pick: namespace_statement,
			pickValid: first,
		},
		{
			source: 'namespace N {\n\tawait using x = y;\n}',
			errors: [[TS_ERRORS.AWAIT_USING_NOT_ALLOWED, 'await using']],
			throws: [TS_ERRORS.AWAIT_USING_NOT_ALLOWED, '2:1'],
			valid: 'await using x = y;',
			pick: namespace_statement,
			pickValid: first,
		},
		{
			// A private name that no class around it declares (#883).
			source: 'class A {\n\tm() {\n\t\treturn this.#x;\n\t}\n}',
			errors: [['TS1111', '#x;']],
			throws: ['TS1111', '3:14'],
			pick: class_method_statement,
			match: { argument: { property: { type: 'PrivateIdentifier', name: 'x' } } },
		},
		{
			// Not one an outer class declares.
			source:
				'class A {\n\t#y;\n\tm() {\n\t\treturn class {\n\t\t\tn() {\n\t\t\t\treturn this.#y + this.#z;\n\t\t\t}\n\t\t};\n\t}\n}',
			errors: [['TS1111', '#z;']],
			throws: ['TS1111', '6:26'],
		},
		{
			// `readonly` on a type other than an array or a tuple (#963).
			source: 'type A = readonly string;',
			errors: [[TS_ERRORS.READONLY_TYPE_MODIFIER, 'readonly']],
			throws: [TS_ERRORS.READONLY_TYPE_MODIFIER, '1:9'],
			pick: type_alias_type,
			match: { type: 'TSTypeOperator', operator: 'readonly' },
		},
		{
			// An empty declaration list after `let` in a `for` head (#963).
			source: 'for (let;;) {}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ';;']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:8'],
			pick: first,
			match: { type: 'ForStatement', init: { kind: 'let', declarations: [] } },
		},
		{
			source: '#x in obj;',
			errors: [[TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS, '#x in']],
			throws: [TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS, '1:0'],
			valid: 'class A {\n\t#x;\n\tm() {\n\t\t#x in obj;\n\t}\n}',
			pick: first,
			pickValid: class_method_statement,
		},
		{
			source: 'obj.#x;',
			errors: [[TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS, '#x;']],
			throws: [TS_ERRORS.PRIVATE_IDENTIFIER_OUTSIDE_CLASS, '1:4'],
			valid: 'class A {\n\t#x;\n\tm() {\n\t\tobj.#x;\n\t}\n}',
			pick: first,
			pickValid: class_method_statement,
		},
		{
			source: 'export const v: string;',
			errors: [[TS_ERRORS.DECLARATION_NOT_INITIALIZED, 'v: string']],
			throws: [TS_ERRORS.DECLARATION_NOT_INITIALIZED, '1:13'],
			valid: 'export declare const v: string;',
			pick: (program) =>
				as_type(
					as_type(/** @type {AST.Node} */ (first(program)), 'ExportNamedDeclaration').declaration,
					'VariableDeclaration',
				).declarations,
		},
		{
			source: 'const a = 1,\n\tb: number;',
			errors: [[TS_ERRORS.DECLARATION_NOT_INITIALIZED, 'b: number']],
			throws: [TS_ERRORS.DECLARATION_NOT_INITIALIZED, '2:1'],
			valid: 'declare const a = 1,\n\tb: number;',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations,
		},
		{
			source: 'function f() {\n\texport const a = 1;\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'export const']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'export const a = 1;',
			pick: function_statement,
			pickValid: first,
		},
		// `abstract` before a declaration other than a class in a block (#783).
		{
			source: 'function f() {\n\tabstract interface I {}\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'abstract interface']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'function f() {\n\tinterface I {}\n}',
			pick: function_statement,
		},
		{
			source: '{\n\tabstract let x = 1;\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'abstract let']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: '{\n\tlet x = 1;\n}',
			pick: block_statement,
		},
		{
			// At the first modifier only, as TypeScript reports it (#961).
			source: '{\n\tdeclare abstract function f(): void;\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare abstract']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'declare function f(): void;',
			pick: block_statement,
			pickValid: first,
		},
		// `declare` on a declaration in a block (#1264).
		{
			source: 'function f() {\n\tdeclare const x: number;\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare const']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'declare const x: number;',
			pick: function_statement,
			pickValid: first,
		},
		{
			source: '{\n\tdeclare let x: number;\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare let']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'declare let x: number;',
			pick: block_statement,
			pickValid: first,
		},
		{
			source: 'if (a) declare const x: number;',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare const']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '1:7'],
		},
		{
			source:
				'function f() {\n\tdeclare function g(): void;\n\tdeclare class C {}\n\tdeclare enum E {}\n\tdeclare type T = 1;\n\tdeclare interface I {}\n}',
			errors: [
				[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare function'],
				[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare class'],
				[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare enum'],
				[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare type'],
				[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare interface'],
			],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid:
				'declare function g(): void;\ndeclare class C {}\ndeclare enum E {}\ndeclare type T = 1;\ndeclare interface I {}',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'FunctionDeclaration').body.body,
			pickValid: (program) => program.body,
		},
		{
			// Not in a list: the body of an `if` or a label.
			source: 'if (a) abstract interface I {}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'abstract interface']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '1:7'],
		},
		{
			source: 'label: abstract type T = 1;',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'abstract type']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '1:7'],
		},
		// TypeScript reports the first of `abstract` and `declare` in an ambient
		// namespace, TS1242 or TS1038, and only that one (#961).
		{
			source: 'declare namespace N {\n\tdeclare abstract function f(): void;\n}',
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare abstract']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '2:1'],
		},
		{
			source: 'declare namespace N {\n\tabstract declare interface I {}\n}',
			errors: [[TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract declare']],
			throws: [TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, '2:1'],
		},
		{
			source: 'declare namespace N {\n\texport declare abstract function f(): void;\n}',
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare abstract']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '2:8'],
		},
		{
			// TypeScript reads a constructor, which takes parameter properties.
			source: 'class A {\n\tstatic constructor(public a: number) {}\n}',
			errors: [[TS_ERRORS.MODIFIER_ON_CONSTRUCTOR, 'static']],
			throws: [TS_ERRORS.MODIFIER_ON_CONSTRUCTOR, '2:1'],
		},
		{
			// A static accessor named `constructor` is a member, which doesn't.
			source: 'class A {\n\tstatic set constructor(public v) {}\n}',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '2:24'],
		},
		// `declare` directly in an ambient namespace or module (#961).
		{
			source: 'declare namespace N {\n\tdeclare class A {}\n}',
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare class']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '2:1'],
			pick: namespace_statement,
			match: { type: 'ClassDeclaration', declare: true, id: { name: 'A' } },
		},
		{
			source: "declare module 'm' {\n\texport declare function f(): void;\n}",
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare function']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '2:8'],
			pick: namespace_statement,
			match: {
				type: 'ExportNamedDeclaration',
				declaration: { type: 'TSDeclareFunction', declare: true },
			},
		},
		{
			source: 'declare namespace N {\n\tnamespace M {\n\t\tabstract declare class A {}\n\t}\n}',
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare class']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '3:11'],
		},
		{
			// Without the error for `abstract`, as TypeScript reports the first only.
			source: 'declare global {\n\tdeclare abstract interface I {}\n}',
			errors: [[TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, 'declare abstract']],
			throws: [TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT, '2:1'],
		},
		// Modifiers or decorators before a class `static` block (#885).
		{
			source: 'class A {\n\tpublic static {}\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'public static']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'class A {\n\tstatic {}\n}',
			pick: first_member,
		},
		{
			source: 'class A {\n\tprivate readonly static {\n\t\tA.x = 1;\n\t}\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'private readonly']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
			valid: 'class A {\n\tstatic {\n\t\tA.x = 1;\n\t}\n}',
			pick: first_member,
		},
		{
			source: 'class A {\n\t@a @b() public static {}\n}',
			errors: [[TS_ERRORS.DECORATORS_NOT_VALID_HERE, '@a @b']],
			throws: [TS_ERRORS.DECORATORS_NOT_VALID_HERE, '2:1'],
			pick: first_member,
			match: { type: 'StaticBlock', decorators: [{ type: 'Decorator' }, { type: 'Decorator' }] },
		},
		{
			source: 'function f() {\n\texport default 1;\n}',
			errors: [[TS_ERRORS.NESTED_DEFAULT_EXPORT, 'export default']],
			throws: [TS_ERRORS.NESTED_DEFAULT_EXPORT, '2:1'],
			valid: 'export default 1;',
			pick: function_statement,
			pickValid: first,
		},
		{
			source: "{\n\timport a from 'a';\n}",
			errors: [[TS_ERRORS.NESTED_IMPORT, 'import a']],
			throws: [TS_ERRORS.NESTED_IMPORT, '2:1'],
			valid: "import a from 'a';",
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'BlockStatement').body[0],
			pickValid: first,
		},
		{
			source: "function f() {\n\timport x = require('a');\n}",
			errors: [[TS_ERRORS.NESTED_IMPORT, 'import x']],
			throws: [TS_ERRORS.NESTED_IMPORT, '2:1'],
			valid: "import x = require('a');",
			pick: function_statement,
			pickValid: first,
		},
		// TypeScript's error for each other kind of export in a block.
		{
			source: 'function f() {\n\texport { f };\n}',
			errors: [[TS_ERRORS.NESTED_EXPORT, 'export {']],
			throws: [TS_ERRORS.NESTED_EXPORT, '2:1'],
		},
		{
			source: "function f() {\n\texport * from 'a';\n}",
			errors: [[TS_ERRORS.NESTED_EXPORT, 'export *']],
			throws: [TS_ERRORS.NESTED_EXPORT, '2:1'],
		},
		{
			source: 'function f() {\n\texport = f;\n}',
			errors: [[TS_ERRORS.NESTED_EXPORT_ASSIGNMENT, 'export =']],
			throws: [TS_ERRORS.NESTED_EXPORT_ASSIGNMENT, '2:1'],
		},
		{
			source: 'function f() {\n\texport as namespace A;\n}',
			errors: [[TS_ERRORS.NESTED_GLOBAL_EXPORT, 'export as']],
			throws: [TS_ERRORS.NESTED_GLOBAL_EXPORT, '2:1'],
		},
		{
			source: 'function f() {\n\texport /* a */ default class {}\n}',
			errors: [[TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'export /*']],
			throws: [TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, '2:1'],
		},
		{
			source: 'function f() {\n\texport declare namespace N {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'export declare']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: "function f() {\n\texport module 'm' {}\n}",
			errors: [[TS_ERRORS.NESTED_AMBIENT_MODULE, 'export module']],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			source: 'function f() {\n\texport declare global {}\n}',
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'export declare'],
				[TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION, 'export declare'],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		// `global` written with an escape, which TypeScript reads as `global`:
		// TS1234, where the parser reported TS1184 for the `export`.
		{
			source: 'function f() {\n\texport declare glo\\u0062al {}\n}',
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'export declare'],
				[TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION, 'export declare'],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			// A string's contents aren't read as words.
			source: '{\n\timport "\\\\u{110000}";\n}',
			errors: [[TS_ERRORS.NESTED_IMPORT, 'import']],
			throws: [TS_ERRORS.NESTED_IMPORT, '2:1'],
		},
		{
			source: '{\n\texport \\u0067lobal {}\n}',
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'export \\u0067lobal'],
				[TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION, 'export \\u0067lobal'],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			source: 'function f() {\n\texport abstract namespace N {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'export abstract']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		// A namespace or module outside the module's or a namespace's body:
		// TypeScript's checker reports its place at its first token, and nothing
		// else about it (TS1235, or TS1234 for an ambient module or a global
		// augmentation).
		{
			source: 'function f() {\n\tnamespace N {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
			valid: 'namespace N {}',
			pick: function_statement,
			pickValid: first,
		},
		{
			source: '{\n\tmodule A.B {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'module A.B']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
			valid: 'module A.B {}',
			pick: block_statement,
			pickValid: first,
		},
		{
			source: 'function f() {\n\tdeclare namespace N {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'declare namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: "function f() {\n\tdeclare module 'm' {}\n\tmodule 'n' {}\n}",
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'declare module'],
				[TS_ERRORS.NESTED_AMBIENT_MODULE, "module 'n'"],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			// Not TS1184 for `declare`, as for another declaration there (#1264).
			source: 'if (a) declare global {}',
			errors: [[TS_ERRORS.NESTED_AMBIENT_MODULE, 'declare global']],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '1:7'],
		},
		{
			source: 'L: namespace N {}\nfor (;;) namespace M {}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace N'],
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace M'],
			],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '1:3'],
		},
		{
			source:
				'switch (a) {\n\tcase 1:\n\t\tnamespace N {}\n}\nclass A {\n\tstatic {\n\t\tnamespace M {}\n\t}\n}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace N'],
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace M'],
			],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '3:2'],
		},
		{
			// Not TS1242 for `abstract`, nor TS1184 for `declare`. After a leading
			// `abstract`, which the output leaves out, at the token after it, where
			// TypeScript reports it on the output, which the editor shows.
			source:
				'function f() {\n\tabstract namespace N {}\n}\nif (a) declare abstract namespace M {}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace N'],
				[TS_ERRORS.NESTED_NAMESPACE, 'declare abstract'],
			],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:10'],
		},
		{
			// Its place comes first after an escape in the keyword too.
			source: 'function f() {\n\tglo\\u0062al {\n\t\tconst x;\n\t}\n}',
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'glo'],
				[TS_ERRORS.DECLARATION_NOT_INITIALIZED, 'x;'],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			// An ambient module without a body.
			source: '{\n\tdeclare module "m";\n}',
			errors: [[TS_ERRORS.NESTED_AMBIENT_MODULE, 'declare module']],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '2:1'],
		},
		{
			// Recorded first, but a strict parse throws an error it can't read past
			// as it comes, as it does without the namespace.
			source: '{\n\tnamespace N {\n\t\tfunction f(...x, y) {}\n\t}\n}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace'],
				[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...x'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '3:13'],
		},
		{
			// After `declare` on the line before, which TypeScript reads as a name
			// (the statement `declare;`), at the token after `abstract`, as above.
			source: 'let declare: any;\nfunction f() {\n\tdeclare\n\tabstract namespace N {}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '4:10'],
		},
		{
			// Errors held in a parameter's default are still corrected to TS2300.
			source: 'export function f(p = () => {\n\tlet x;\n\tlet x;\n\tfunction x() {}\n}) {}',
			errors: [
				[UPSTREAM_ERRORS.REDECLARED, 'x;\n\tfunction'],
				[UPSTREAM_ERRORS.REDECLARED, 'x() {}'],
			],
			throws: [UPSTREAM_ERRORS.REDECLARED, '3:5'],
		},
		{
			// A redeclaration before a function declaration of the name is still
			// TS2300, in a namespace as outside one (#952).
			source:
				'function f() {\n\tnamespace N {\n\t\tlet x;\n\t\tlet x;\n\t\tfunction x() {}\n\t}\n}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace'],
				[UPSTREAM_ERRORS.REDECLARED, 'x;\n\t\tfunction'],
				[UPSTREAM_ERRORS.REDECLARED, 'x() {}'],
			],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			// `global` and `module` as names start no declaration.
			source:
				'function f() {\n\tglobal.x = () => {\n\t\tlet x;\n\t\tlet x;\n\t\tfunction x() {}\n\t};\n}',
			errors: [
				[UPSTREAM_ERRORS.REDECLARED, 'x;\n\t\tfunction'],
				[UPSTREAM_ERRORS.REDECLARED, 'x() {}'],
			],
			throws: [UPSTREAM_ERRORS.REDECLARED, '4:6'],
		},
		{
			// Before the errors in it, which TypeScript reports too.
			source:
				'function f() {\n\tnamespace A.B {\n\t\tfunction g() {\n\t\t\tmodule "m" {}\n\t\t}\n\t}\n}',
			errors: [
				[TS_ERRORS.NESTED_NAMESPACE, 'namespace A.B'],
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'module "m"'],
			],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: 'export function App() @{\n\tnamespace N {}\n\t<div />\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source:
				"export function App() @{\n\t@try {\n\t\tdeclare module 'm' {}\n\t\t<b />\n\t} @catch (e) {\n\t\tdeclare global {}\n\t\t<i />\n\t}\n}",
			errors: [
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'declare module'],
				[TS_ERRORS.NESTED_AMBIENT_MODULE, 'declare global'],
			],
			throws: [TS_ERRORS.NESTED_AMBIENT_MODULE, '3:2'],
		},
		{
			// The `await` after it is in the function, not the namespace (no TS1308).
			source: 'async function f() {\n\tnamespace N {}\n\tawait g();\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			// An `await` in it is in the async function too, as TypeScript reads it:
			// TS1308, TS1103 and TS2852 are only for a namespace outside any
			// function.
			source:
				'async function f() {\n\tnamespace N {\n\t\tawait g();\n\t\tfor await (const x of y) {}\n\t\tnamespace M {\n\t\t\tawait using z = w;\n\t\t}\n\t}\n}',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace N']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: 'const f = async () => {\n\tnamespace N {\n\t\texport const x = await g();\n\t}\n};',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: 'export const view = @{\n\tnamespace N {}\n\t<b />\n};',
			errors: [[TS_ERRORS.NESTED_NAMESPACE, 'namespace']],
			throws: [TS_ERRORS.NESTED_NAMESPACE, '2:1'],
		},
		{
			source: "export function App() @{\n\timport a from 'a';\n\t<div>{a}</div>\n}",
			errors: [[TS_ERRORS.NESTED_IMPORT, 'import a']],
			throws: [TS_ERRORS.NESTED_IMPORT, '2:1'],
		},
		{
			source: 'function f() {\n\tconst\n}',
			// Right after `const`, as TypeScript reports it.
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '\n}']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '2:6'],
			pick: function_statement,
			match: { type: 'VariableDeclaration', kind: 'const', declarations: [] },
		},
		{
			source: 'var;',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ';']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:3'],
			pick: first,
			match: { type: 'VariableDeclaration', kind: 'var', declarations: [] },
		},
		{
			source: 'function f() {\n\tconst\n\treturn 1;\n}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '\n\treturn']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '2:6'],
			pick: (program) => ({ statements: function_statements(program) }),
			match: {
				statements: [
					{ type: 'VariableDeclaration', kind: 'const', declarations: [] },
					{ type: 'ReturnStatement' },
				],
			},
		},
		{
			source: 'export function App() @{\n\tconst\n\t<div />\n}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '\n\t<div']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '2:6'],
		},
		{
			source: 'function f() {\n\tlet\n}',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '2:1'],
			pick: function_statement,
			match: { type: 'ExpressionStatement', expression: { type: 'Identifier', name: 'let' } },
		},
		{
			// acorn also reports the binding name at the same place, which is the
			// same mistake. TypeScript reports TS2480 for a `let` or `const`
			// declaration's name too (#962).
			source: 'const { a: let } = b;',
			errors: [
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let }'],
				[TS_ERRORS.LET_DECLARATION_NAME, 'let }'],
			],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:11'],
			pick: first,
			match: {
				type: 'VariableDeclaration',
				declarations: [{ id: { properties: [{ value: { type: 'Identifier', name: 'let' } }] } }],
			},
		},
		{
			source: 'var let = 1;',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let =']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:4'],
			pick: first,
			match: { type: 'VariableDeclaration', declarations: [{ id: { name: 'let' } }] },
		},
		{
			// A function's name isn't a `let` or `const` declaration's (TS2480).
			source: 'function let() {}',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let(']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:9'],
		},
		{
			source: 'async function* let() {}',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let(']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:16'],
		},
		{
			// In an ambient context, TypeScript checks no strict mode reserved word,
			// but still a `let` declaration's name.
			source: 'declare let let: number;',
			errors: [[TS_ERRORS.LET_DECLARATION_NAME, 'let:']],
			throws: [TS_ERRORS.LET_DECLARATION_NAME, '1:12'],
		},
		// There, a parameter property modifier on a function's parameter is
		// TS2369 at the modifier in a strict parse too, not a reserved word.
		{
			source: 'declare function h(private x: number): void;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'private']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:19'],
		},
		{
			source: 'declare namespace N {\n\tfunction f(protected x: number): void;\n}',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'protected']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '2:12'],
		},
		{
			source: 'declare function h(public ...x: number[]): void;',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:19'],
		},
		// TypeScript reads a `let`, `const` or `using` declaration after `if (…)`
		// or a loop head, and its checker reports TS1156 there. acorn read `let`
		// as a name, and rejected the others.
		{
			source: 'if (a) let x = 1;',
			errors: [[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'let x']],
			throws: [TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, '1:7'],
			pick: first,
			match: { type: 'IfStatement', consequent: { type: 'VariableDeclaration', kind: 'let' } },
		},
		{
			source: 'if (a) {} else let\n[x] = b;',
			errors: [[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'let\n']],
			throws: [TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, '1:15'],
			pick: first,
			match: { alternate: { type: 'VariableDeclaration', kind: 'let' } },
		},
		{
			source: 'while (a) const { x } = b;',
			errors: [[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'const']],
			throws: [TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, '1:10'],
			pick: first,
			match: { body: { type: 'VariableDeclaration', kind: 'const' } },
		},
		{
			source: 'for (;;) using x = f();',
			errors: [[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'using']],
			throws: [TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, '1:9'],
			pick: first,
			match: { body: { type: 'VariableDeclaration', kind: 'using' } },
		},
		// After a label, its binder reports TS1344 at the label, and its checker
		// TS1156 only when the label is the body of an `if` or a loop.
		{
			source: 'l: let x = 1;',
			errors: [[TS_ERRORS.LABEL_NOT_ALLOWED, 'l:']],
			throws: [TS_ERRORS.LABEL_NOT_ALLOWED, '1:0'],
			pick: first,
			match: { type: 'LabeledStatement', body: { type: 'VariableDeclaration', kind: 'let' } },
		},
		{
			source: 'if (a) l: m: const [x] = b;',
			errors: [
				[TS_ERRORS.LABEL_NOT_ALLOWED, 'm:'],
				[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'const'],
			],
			throws: [TS_ERRORS.LABEL_NOT_ALLOWED, '1:10'],
			pick: first,
			match: {
				consequent: {
					type: 'LabeledStatement',
					body: { type: 'LabeledStatement', body: { type: 'VariableDeclaration', kind: 'const' } },
				},
			},
		},
		{
			source: 'for (;;) l: using x = f();',
			errors: [
				[TS_ERRORS.LABEL_NOT_ALLOWED, 'l:'],
				[TS_ERRORS.BLOCK_SCOPED_DECLARATION_OUTSIDE_BLOCK, 'using'],
			],
			throws: [TS_ERRORS.LABEL_NOT_ALLOWED, '1:9'],
		},
		// A rest element that isn't last in an arrow function's parameters is
		// TS2462 at its target, as in a binding pattern, and TypeScript reports
		// each one.
		{
			source: '([...a, b]) => 1;',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, b']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:5'],
		},
		{
			source: 'async ({ ...a, b }: T) => 1;',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, b']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:12'],
		},
		{
			source: '([...a, b, ...c, d]) => 1;',
			errors: [
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, b'],
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'c, d'],
			],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:5'],
		},
		{
			// In an assignment pattern, at each `...`.
			source: '[...a, b, [...c, d]] = e;',
			errors: [
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, '...a'],
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, '...c'],
			],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:1'],
		},
		{
			// In a class, TS1213 (#962).
			source: 'class let {}',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, 'let {']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, '1:6'],
			pick: first,
			match: { type: 'ClassDeclaration', id: { name: 'let' } },
		},
		{
			source: "import let from 'a';",
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let from']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:7'],
			pick: first,
			match: { type: 'ImportDeclaration', specifiers: [{ local: { name: 'let' } }] },
		},
		// The other words reserved in strict mode (#786).
		{
			source: 'let interface = 1;',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'interface']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:4'],
			valid: 'let iface = 1;',
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0]
					.init,
		},
		{
			source: 'function f(static) {\n\tprivate;\n}',
			errors: [
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'static)'],
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'private;'],
			],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:11'],
			pick: first,
			match: {
				params: [{ type: 'Identifier', name: 'static' }],
				body: { body: [{ expression: { type: 'Identifier', name: 'private' } }] },
			},
		},
		{
			source: 'class public {\n\tm(yield) {\n\t\tpackage = 1;\n\t}\n}',
			errors: [
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, 'public'],
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, 'yield'],
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, 'package'],
			],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, '1:6'],
			pick: first,
			match: { type: 'ClassDeclaration', id: { name: 'public' } },
		},
		{
			// acorn reads `implements` as the class's name, where TypeScript reads a
			// class without one.
			source: 'class implements {}',
			errors: [[TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, 'implements']],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS, '1:6'],
			pick: first,
			match: { type: 'ClassDeclaration', id: { name: 'implements' } },
		},
		{
			source: 'function f(let) {\n\tlet = 1;\n}',
			errors: [
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let)'],
				[TS_ERRORS.STRICT_MODE_RESERVED_WORD, 'let ='],
			],
			throws: [TS_ERRORS.STRICT_MODE_RESERVED_WORD, '1:11'],
			pick: first,
			match: {
				params: [{ type: 'Identifier', name: 'let' }],
				body: {
					body: [
						{
							expression: {
								type: 'AssignmentExpression',
								left: { type: 'Identifier', name: 'let' },
							},
						},
					],
				},
			},
		},
		{
			source: 'for (var; ;) {}',
			// Right after `var`, as for a statement.
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '; ;)']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:8'],
			pick: first,
			match: {
				type: 'ForStatement',
				init: { type: 'VariableDeclaration', kind: 'var', declarations: [] },
				test: null,
				update: null,
			},
		},
		{
			source: 'for (const of x) {}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ' of x']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:10'],
			pick: first,
			match: {
				type: 'ForOfStatement',
				left: { type: 'VariableDeclaration', kind: 'const', declarations: [] },
				right: { type: 'Identifier', name: 'x' },
			},
		},
		{
			source: 'for (let of x) {}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ' of x']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:8'],
			pick: first,
			match: {
				type: 'ForOfStatement',
				left: { type: 'VariableDeclaration', kind: 'let', declarations: [] },
			},
		},
		{
			source: 'for (const in x) {}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ' in x']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '1:10'],
			pick: first,
			match: {
				type: 'ForInStatement',
				left: { type: 'VariableDeclaration', kind: 'const', declarations: [] },
			},
		},
		{
			source: 'async function f() {\n\tfor await (var\n\t\tof x) {}\n}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '\n\t\tof']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '2:15'],
			pick: function_statement,
			match: {
				type: 'ForOfStatement',
				await: true,
				left: { type: 'VariableDeclaration', kind: 'var', declarations: [] },
			},
		},
		{
			source:
				'export function App() @{\n\t<ul>\n\t\t@for (const of items) {\n\t\t\t<li />\n\t\t}\n\t</ul>\n}',
			errors: [[TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, ' of items']],
			throws: [TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY, '3:13'],
		},
		{
			source: 'class A { constructor(public [a]: number[]) {} }',
			errors: [[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public [a]']],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '1:22'],
			pick: constructor_parameter,
			match: {
				type: 'TSParameterProperty',
				accessibility: 'public',
				parameter: { type: 'ArrayPattern', elements: [{ type: 'Identifier', name: 'a' }] },
			},
		},
		{
			source: 'class A {\n\tconstructor(readonly { a }?: { a: number }) {}\n}',
			errors: [
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'readonly {'],
				// As for any other optional pattern parameter of a constructor with a body.
				[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '{ a }?'],
			],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '2:13'],
			pick: constructor_parameter,
			match: {
				type: 'TSParameterProperty',
				readonly: true,
				parameter: { type: 'ObjectPattern', optional: true },
			},
		},
		{
			source: 'function f(public x: number) {}',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:11'],
			valid: 'class A { constructor(public x: number) {} }',
			pick: first_parameter,
			pickValid: constructor_parameter,
		},
		{
			// At the first modifier, not at its column.
			source: 'const g = function (\n\tprivate readonly x: number,\n\tprotected y: number,\n) {};',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'private readonly'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'protected y'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '2:1'],
			valid:
				'class A {\n\tconstructor(\n\t\tprivate readonly x: number,\n\t\tprotected y: number,\n\t) {}\n}',
			pick: (program) =>
				as_type(
					as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0]
						.init,
					'FunctionExpression',
				).params,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first_member(program)), 'MethodDefinition').value.params,
		},
		{
			source: 'declare function f(readonly x: number): void;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'readonly x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:19'],
			valid: 'class A { constructor(readonly x: number) {} }',
			pick: first_parameter,
			pickValid: constructor_parameter,
		},
		{
			source: 'export function App(override x: number) @{\n\t<div>{x}</div>\n}',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'override']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:20'],
		},
		{
			// TypeScript reports both.
			source: 'function f(public ...rest: number[]) {}',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:11'],
			valid: 'function f(...rest: number[]) {}',
			pick: first_parameter,
		},
		{
			source: 'function f(public [a]: number[]) {}',
			errors: [
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '1:11'],
			pick: first_parameter,
			match: { type: 'TSParameterProperty', parameter: { type: 'ArrayPattern' } },
		},
		// A parameter property with a pattern and a default (#665).
		{
			source: 'class A {\n\tconstructor(public [a] = [1]) {}\n}',
			errors: [[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public [a]']],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '2:13'],
			pick: constructor_parameter,
			match: {
				type: 'TSParameterProperty',
				accessibility: 'public',
				parameter: { type: 'AssignmentPattern', left: { type: 'ArrayPattern' } },
			},
		},
		{
			source: 'class A { constructor(readonly { a }: { a: number } = { a: 1 }) {} }',
			errors: [[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'readonly {']],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '1:22'],
			pick: constructor_parameter,
			match: {
				type: 'TSParameterProperty',
				readonly: true,
				parameter: {
					type: 'AssignmentPattern',
					left: { type: 'ObjectPattern', typeAnnotation: { type: 'TSTypeAnnotation' } },
				},
			},
		},
		{
			source: 'function f(public [a] = [1]) {}',
			errors: [
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '1:11'],
			pick: first_parameter,
			match: {
				type: 'TSParameterProperty',
				parameter: { type: 'AssignmentPattern', left: { type: 'ArrayPattern' } },
			},
		},
		// A parameter property modifier on a signature's parameter (#664).
		{
			source: 'type F = (public x: number) => void;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:10'],
			valid: 'class A { constructor(public x: number) {} }',
			pick: (program) => as_type(type_alias_type(program), 'TSFunctionType').parameters,
			pickValid: constructor_parameters,
		},
		{
			source: 'type C = new (protected x: number) => object;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'protected x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:14'],
			valid: 'class A { constructor(protected x: number) {} }',
			pick: (program) => as_type(type_alias_type(program), 'TSConstructorType').parameters,
			pickValid: constructor_parameters,
		},
		{
			source:
				'interface I {\n\tm(private readonly x: number): void;\n\t(override y: number): void;\n\tnew (readonly z: number): I;\n}',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'private readonly'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'override y'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'readonly z'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '2:3'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSInterfaceDeclaration').body.body,
			match: [
				{
					type: 'TSMethodSignature',
					parameters: [{ type: 'TSParameterProperty', accessibility: 'private', readonly: true }],
				},
				{
					type: 'TSCallSignatureDeclaration',
					parameters: [{ type: 'TSParameterProperty', override: true }],
				},
				{
					type: 'TSConstructSignatureDeclaration',
					parameters: [{ type: 'TSParameterProperty', readonly: true }],
				},
			],
		},
		{
			source: 'type T = { m?(public [a]: number[]): void };',
			errors: [
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.PATTERN_PARAMETER_PROPERTY, '1:14'],
			pick: (program) =>
				as_type(as_type(type_alias_type(program), 'TSTypeLiteral').members[0], 'TSMethodSignature')
					.parameters,
			match: [
				{
					type: 'TSParameterProperty',
					accessibility: 'public',
					parameter: { type: 'ArrayPattern', typeAnnotation: { type: 'TSTypeAnnotation' } },
				},
			],
		},
		{
			source: 'type T = { (public ...rest: number[]): void };',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:12'],
			valid: 'type T = { (...rest: number[]): void };',
			pick: type_alias_type,
		},
		{
			// A signature's parameters now go through `parseBindingList`, which reads
			// the parameters after a rest parameter, as for a function.
			source: 'type F = (...a: number[], b: string) => void;',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:10'],
			pick: (program) => as_type(type_alias_type(program), 'TSFunctionType').parameters,
			match: [{ type: 'RestElement' }, { type: 'Identifier', name: 'b' }],
		},
		// A name bound twice in a signature, which has no body for `checkParams`
		// (#1264).
		{
			source: 'declare function f(a, a): void;',
			errors: [
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, a'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a)'],
			],
			throws: [TS_ERRORS.ARGUMENT_NAME_CLASH, '1:19'],
		},
		{
			source: 'function f<T>(a: T, a: T): void;\nfunction f() {}',
			errors: [
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a: T,'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a: T)'],
			],
			throws: [TS_ERRORS.ARGUMENT_NAME_CLASH, '1:14'],
		},
		{
			source:
				'abstract class A {\n\tabstract m(a, a): void;\n}\ndeclare class C {\n\tconstructor([b], { b });\n}',
			errors: [
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, a'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'b]'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'b }'],
			],
			throws: [TS_ERRORS.ARGUMENT_NAME_CLASH, '2:12'],
		},
		{
			source:
				'interface I {\n\tm(a, a): void;\n\t(b, b): void;\n\tnew (c, ...c): I;\n}\ntype F = (d?, d?) => void;\ntype G = new (e, e) => object;\nlet o: { m(f, f): void };',
			errors: [
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, a'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'b, b'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'b)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'c, ...'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'c)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'd?,'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'd?)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'e, e'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'e)'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'f, f'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'f)'],
			],
			throws: [TS_ERRORS.ARGUMENT_NAME_CLASH, '2:3'],
		},
		{
			// With a parameter property, by position.
			source: 'interface I {\n\tm(public a, a): void;\n}',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public a'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, a'],
				[TS_ERRORS.ARGUMENT_NAME_CLASH, 'a)'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '2:3'],
		},
		// A parameter property modifier on an arrow function's parameter (#663).
		{
			source: 'const k = (public x: number) => x;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:11'],
			valid: 'class A { constructor(public x: number) {} }',
			pick: arrow_parameters,
			pickValid: constructor_parameters,
		},
		{
			source: 'const m = async (readonly x: number) => x;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'readonly x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:17'],
			valid: 'class A { constructor(readonly x: number) {} }',
			pick: arrow_parameters,
			pickValid: constructor_parameters,
		},
		{
			// After type parameters, a modifier can come before a pattern too.
			source: 'const n = <T,>(a: T, private readonly b?: T, protected [c]: T[] = []) => a;',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'private readonly'],
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'protected'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'protected'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:21'],
			pick: arrow_parameters,
			match: [
				{ type: 'Identifier', name: 'a' },
				{
					type: 'TSParameterProperty',
					accessibility: 'private',
					readonly: true,
					parameter: { type: 'Identifier', name: 'b', optional: true },
				},
				{
					type: 'TSParameterProperty',
					accessibility: 'protected',
					parameter: {
						type: 'AssignmentPattern',
						left: { type: 'ArrayPattern', typeAnnotation: { type: 'TSTypeAnnotation' } },
						right: { type: 'ArrayExpression' },
					},
				},
			],
		},
		{
			source: 'const o = async <T,>(override x: T) => x;',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'override']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:21'],
			valid: 'class A { constructor(override x: T) {} }',
			pick: arrow_parameters,
			pickValid: constructor_parameters,
		},
		{
			source:
				'const g = (\n\ta: number,\n\treadonly b = 1,\n\tpublic { c }: { c: number },\n): number => a;',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'readonly b'],
				[TS_ERRORS.PATTERN_PARAMETER_PROPERTY, 'public {'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public {'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '3:1'],
			pick: declarator_init,
			match: {
				type: 'ArrowFunctionExpression',
				params: [
					{ type: 'Identifier', name: 'a' },
					{
						type: 'TSParameterProperty',
						readonly: true,
						parameter: { type: 'AssignmentPattern', left: { name: 'b' } },
					},
					{
						type: 'TSParameterProperty',
						accessibility: 'public',
						parameter: { type: 'ObjectPattern', typeAnnotation: { type: 'TSTypeAnnotation' } },
					},
				],
				returnType: { type: 'TSTypeAnnotation' },
			},
		},
		{
			// TypeScript reports both, as for a function's parameter.
			source: 'const f = (a: number, public ...rest: number[]) => a;',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:22'],
			valid: 'const f = (a: number, ...rest: number[]) => a;',
			pick: arrow_parameters,
		},
		{
			source: 'const f = (a, public ...r,) => a;',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
				[TS_ERRORS.REST_ELEMENT_TRAILING_COMMA, ',)'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:14'],
			valid: 'const f = (a, ...r) => a;',
			pick: arrow_parameters,
		},
		{
			source: 'export const App = (public x: number) => @{\n\t<div>{x}</div>\n};',
			errors: [[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public x']],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:20'],
		},
		// An arrow function's optional rest or pattern parameter (#663), as other
		// functions' (#616, #557).
		{
			source: 'const f = (...a?: number[]) => a;',
			errors: [[TS_ERRORS.OPTIONAL_REST_PARAMETER, '?:']],
			throws: [TS_ERRORS.OPTIONAL_REST_PARAMETER, '1:15'],
			valid: 'declare function f(...a?: number[]): void;',
			pick: arrow_parameters,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSDeclareFunction').params,
		},
		{
			source: 'const f = ({ a }?: { a: number }) => a;',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '{ a }?']],
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:11'],
			valid: 'declare function f({ a }?: { a: number }): void;',
			pick: arrow_parameters,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSDeclareFunction').params,
		},
		{
			source: 'const f = async (x, [a]?: number[]) => a;',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '[a]?']],
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:20'],
			pick: arrow_parameters,
			match: [{ type: 'Identifier' }, { type: 'ArrayPattern', optional: true }],
		},
		{
			source: 'const f = <T,>({ a }?: T) => a;',
			errors: [[TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '{ a }?']],
			// The arrow function's own error, past its `=>` (#703).
			throws: [TS_ERRORS.OPTIONAL_BINDING_PATTERN_PARAMETER, '1:15'],
			pick: arrow_parameters,
			match: [{ type: 'ObjectPattern', optional: true }],
		},
		// An async arrow function's optional rest parameter (#702), which acorn
		// reads as a spread among the arguments of `async (…)`.
		{
			source: 'const f = async (...a?: number[]) => a;',
			errors: [[TS_ERRORS.OPTIONAL_REST_PARAMETER, '?:']],
			throws: [TS_ERRORS.OPTIONAL_REST_PARAMETER, '1:21'],
			valid: 'declare function f(...a?: number[]): void;',
			pick: arrow_parameters,
			pickValid: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSDeclareFunction').params,
		},
		{
			source: `const g = async (
	x,
	...[a] /* rest */ ?
) => x;`,
			errors: [[TS_ERRORS.OPTIONAL_REST_PARAMETER, '?\n']],
			throws: [TS_ERRORS.OPTIONAL_REST_PARAMETER, '3:19'],
			pick: arrow_parameters,
			match: [
				{ type: 'Identifier', name: 'x' },
				{ type: 'RestElement', argument: { type: 'ArrayPattern' }, optional: true },
			],
		},
		// A parameter's default in a function or constructor type, or in a
		// method, call, or construct signature (#705, TS2371). The tree keeps it,
		// as typescript-estree's does.
		{
			source: 'type F = (a = 1) => void;',
			errors: [[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, 'a = 1']],
			throws: [TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '1:10'],
			pick: (program) => as_type(type_alias_type(program), 'TSFunctionType').parameters,
			match: [
				{
					type: 'AssignmentPattern',
					left: { type: 'Identifier', name: 'a' },
					right: { type: 'Literal', value: 1 },
				},
			],
		},
		{
			source: `interface I {
	m(a: number = 1): void;
	(b = 2): void;
	new ({ c }: { c: number } = { c: 3 }): I;
}`,
			errors: [
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, 'a: number = 1'],
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, 'b = 2'],
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '{ c }'],
			],
			throws: [TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '2:3'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSInterfaceDeclaration').body.body,
			match: [
				{
					type: 'TSMethodSignature',
					parameters: [
						{
							type: 'AssignmentPattern',
							left: { type: 'Identifier', name: 'a', typeAnnotation: { type: 'TSTypeAnnotation' } },
						},
					],
				},
				{
					type: 'TSCallSignatureDeclaration',
					parameters: [{ type: 'AssignmentPattern', left: { name: 'b' } }],
				},
				{
					type: 'TSConstructSignatureDeclaration',
					parameters: [{ type: 'AssignmentPattern', left: { type: 'ObjectPattern' } }],
				},
			],
		},
		{
			source: 'let f: new ([a]?: number[], b = 2) => object;',
			errors: [[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, 'b = 2']],
			throws: [TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '1:28'],
		},
		{
			// TypeScript reports both at the parameter.
			source: 'type F = (public x = 1) => void;',
			errors: [
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, 'public x = 1'],
			],
			throws: [TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, '1:10'],
			pick: (program) => as_type(type_alias_type(program), 'TSFunctionType').parameters,
			match: [
				{
					type: 'TSParameterProperty',
					accessibility: 'public',
					parameter: { type: 'AssignmentPattern', left: { name: 'x' } },
				},
			],
		},
		// A rest parameter's default (#726, TS1048, at the parameter's name). The
		// rest element's argument is an `AssignmentPattern`, with the `?` and the
		// type annotation on its target, as for a parameter with a default.
		{
			source: 'function f(...a = []) {}',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a =']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:14'],
			valid: 'function f(a = []) {}',
			pick: rest_defaults_as_elements(first_parameter),
			pickValid: first_parameter,
		},
		{
			source: 'function f(...[a, b] = []) {}',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, '[a, b]']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:14'],
			valid: 'function f([a, b] = []) {}',
			pick: rest_defaults_as_elements(first_parameter),
			pickValid: first_parameter,
		},
		{
			source: 'const g = (...a: number[] = []) => a;',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a:']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:14'],
			valid: 'const g = (a: number[] = []) => a;',
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: `const h = async (
	x,
	...a = [1]
) => a;`,
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a = [1]']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '3:4'],
			valid: `const h = async (
	x,
	a = [1]
) => a;`,
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: 'const i = async (...a: number[] = []) => a;',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a:']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:20'],
			valid: 'const i = async (a: number[] = []) => a;',
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: 'const k = <T,>(...a: T[] = []) => a;',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a:']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:18'],
			valid: 'const k = <T,>(a: T[] = []) => a;',
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: 'const l = async <T,>(...a = []) => a;',
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a =']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '1:24'],
			valid: 'const l = async <T,>(a = []) => a;',
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: `export function App() @{
	const m = (...a = []) => a;
	<div>{m.length}</div>
}`,
			errors: [[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a =']],
			throws: [TS_ERRORS.REST_PARAMETER_INITIALIZER, '2:15'],
		},
		{
			// TypeScript reports TS2371 too, at the parameter, which comes first
			// (#964).
			source: 'type H = (...a = []) => void;',
			errors: [
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '...a = []'],
				[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a ='],
			],
			throws: [TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '1:10'],
			pick: (program) => as_type(type_alias_type(program), 'TSFunctionType').parameters,
			match: [
				{
					type: 'RestElement',
					argument: { type: 'AssignmentPattern', left: { name: 'a' }, right: { elements: [] } },
				},
			],
		},
		{
			source: `interface I {
	m(...a = []): void;
	new (...b: string[] = []): I;
}`,
			errors: [
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '...a = []'],
				[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a ='],
				[TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '...b: string[] = []'],
				[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'b:'],
			],
			throws: [TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER, '2:3'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'TSInterfaceDeclaration').body.body,
			match: [
				{
					parameters: [
						{ type: 'RestElement', argument: { type: 'AssignmentPattern', left: { name: 'a' } } },
					],
				},
				{
					parameters: [
						{
							type: 'RestElement',
							argument: {
								type: 'AssignmentPattern',
								left: { name: 'b', typeAnnotation: { type: 'TSTypeAnnotation' } },
							},
						},
					],
				},
			],
		},
		{
			source: 'class A { constructor(public ...a = []) {} }',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.REST_PARAMETER_INITIALIZER, 'a ='],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:22'],
			valid: 'class A { constructor(a = []) {} }',
			pick: rest_defaults_as_elements(constructor_parameters),
			pickValid: constructor_parameters,
		},
		// A rest element's default in a destructuring pattern (#770, TS1186, at
		// the `=`). The rest element's argument is an `AssignmentPattern`, as
		// typescript-estree gives `[...a = 1] = b`.
		{
			source: 'const [...a = 1] = b;',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:12'],
			valid: 'const [a = 1] = b;',
			pick: rest_defaults_as_elements(first),
			pickValid: first,
		},
		{
			source: 'const { x, ...a = f() } = b;',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= f()']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:16'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0].id,
			match: {
				type: 'ObjectPattern',
				properties: [
					{ type: 'Property' },
					{
						type: 'RestElement',
						argument: {
							type: 'AssignmentPattern',
							left: { name: 'a' },
							right: { type: 'CallExpression' },
						},
					},
				],
			},
		},
		{
			source: 'function f([...a = 1], { ...b = {} }) {}',
			errors: [
				[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1'],
				[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= {}'],
			],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:17'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'FunctionDeclaration').params,
			match: [
				{ elements: [{ type: 'RestElement', argument: { type: 'AssignmentPattern' } }] },
				{ properties: [{ type: 'RestElement', argument: { type: 'AssignmentPattern' } }] },
			],
		},
		{
			source: 'const f = ([...a = 1]) => a;',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:17'],
			valid: 'const f = ([a = 1]) => a;',
			pick: rest_defaults_as_elements(arrow_parameters),
			pickValid: arrow_parameters,
		},
		{
			source: '[...a = 1] = b;',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:6'],
			valid: '[a = 1] = b;',
			pick: rest_defaults_as_elements(first),
			pickValid: first,
		},
		{
			source: '({ ...a = 1 } = b);',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:8'],
			pick: (program) => {
				let expression = as_type(
					/** @type {AST.Node} */ (first(program)),
					'ExpressionStatement',
				).expression;
				if (expression.type === 'ParenthesizedExpression') expression = expression.expression;
				return as_type(expression, 'AssignmentExpression').left;
			},
			match: {
				type: 'ObjectPattern',
				properties: [{ type: 'RestElement', argument: { type: 'AssignmentPattern' } }],
			},
		},
		{
			// The `=` past a comment.
			source: 'for ([...a /* = */ = 1] of c) {}',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:19'],
			pick: (program) => as_type(/** @type {AST.Node} */ (first(program)), 'ForOfStatement').left,
			match: {
				type: 'ArrayPattern',
				elements: [
					{
						type: 'RestElement',
						argument: { type: 'AssignmentPattern', left: { name: 'a' }, right: { value: 1 } },
					},
				],
			},
		},
		{
			// And past the parentheses around the target.
			source: '[...(a) = 1] = b;',
			errors: [[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1']],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:8'],
			valid: '[(a) = 1] = b;',
			pick: rest_defaults_as_elements(first),
			pickValid: first,
		},
		// A property after an object binding pattern's rest element (#771,
		// TypeScript's TS2462 from its checker), at the rest element's target as
		// for an array binding pattern (#956).
		{
			source: 'const { ...a, b } = c;',
			errors: [[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, b']],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:11'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0].id,
			match: {
				type: 'ObjectPattern',
				properties: [
					{ type: 'RestElement', argument: { name: 'a' } },
					{ type: 'Property', key: { name: 'b' } },
				],
			},
		},
		{
			source: 'function f({ ...a, ...b, c = 1 }) {}',
			errors: [
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a, ...b'],
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'b, c'],
			],
			throws: [TS_ERRORS.REST_ELEMENT_NOT_LAST, '1:16'],
			pick: first_parameter,
			match: {
				type: 'ObjectPattern',
				properties: [
					{ type: 'RestElement', argument: { name: 'a' } },
					{ type: 'RestElement', argument: { name: 'b' } },
					{ type: 'Property', value: { type: 'AssignmentPattern' } },
				],
			},
		},
		{
			// And after a rest element's default (#770).
			source: 'const { ...a = 1, b } = c;',
			errors: [
				[TS_ERRORS.REST_ELEMENT_INITIALIZER, '= 1'],
				[TS_ERRORS.REST_ELEMENT_NOT_LAST, 'a = 1'],
			],
			throws: [TS_ERRORS.REST_ELEMENT_INITIALIZER, '1:13'],
			pick: (program) =>
				as_type(/** @type {AST.Node} */ (first(program)), 'VariableDeclaration').declarations[0].id,
			match: {
				type: 'ObjectPattern',
				properties: [
					{ type: 'RestElement', argument: { type: 'AssignmentPattern' } },
					{ type: 'Property', key: { name: 'b' } },
				],
			},
		},
		// A parameter after an arrow function's rest parameter (#727, TS1014),
		// at the rest parameter as for other functions' parameters (#956).
		{
			source: 'const f = (...a, b) => [a, b];',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:11'],
			pick: arrow_parameters,
			match: [
				{ type: 'RestElement', argument: { name: 'a' } },
				{ type: 'Identifier', name: 'b' },
			],
		},
		{
			// TypeScript reports the first rest parameter that isn't last.
			source: 'const g = (...a, ...b, c,) => c;',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:11'],
			pick: arrow_parameters,
			match: [
				{ type: 'RestElement', argument: { name: 'a' } },
				{ type: 'RestElement', argument: { name: 'b' } },
				{ type: 'Identifier', name: 'c' },
			],
		},
		{
			source: 'const h = (...a, b = 1, { c }): void => c;',
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '1:11'],
			pick: arrow_parameters,
			match: [
				{ type: 'RestElement' },
				{ type: 'AssignmentPattern', left: { name: 'b' } },
				{ type: 'ObjectPattern' },
			],
		},
		{
			source: `export function App() @{
	const m = (
		...a: string[],
		b: string
	) => b;
	<div>{m()}</div>
}`,
			errors: [[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a']],
			throws: [TS_ERRORS.REST_PARAMETER_NOT_LAST, '3:2'],
		},
		{
			// After a rest parameter with modifiers, async too.
			source: 'const i = (x, public ...a, b) => b;',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
				[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:14'],
			pick: arrow_parameters,
			match: [{ name: 'x' }, { type: 'RestElement' }, { name: 'b' }],
		},
		{
			source: 'const j = async (x, public ...a, b) => b;',
			errors: [
				[TS_ERRORS.REST_PARAMETER_PROPERTY, 'public'],
				[TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR, 'public'],
				[TS_ERRORS.REST_PARAMETER_NOT_LAST, '...a'],
			],
			throws: [TS_ERRORS.REST_PARAMETER_PROPERTY, '1:20'],
			pick: arrow_parameters,
			match: [{ name: 'x' }, { type: 'RestElement' }, { name: 'b' }],
		},
	];

	/** @type {Array<ParseOptions>} */
	const collect_modes = [{ collect: true, preserveParens: true }, { loose: true }];

	/**
	 * A node without its locations.
	 * @param {unknown} node
	 */
	function without_locations(node) {
		return JSON.parse(
			JSON.stringify(node, (key, value) =>
				key === 'start' ||
				key === 'end' ||
				key === 'loc' ||
				key === 'range' ||
				key === 'metadata' ||
				key === 'extra'
					? undefined
					: typeof value === 'bigint'
						? `${value}n`
						: value,
			),
		);
	}

	it('records them and keeps parsing in collect and loose mode', async () => {
		const inputs = cases.flatMap(({ source }) =>
			collect_modes.map((options) => ({ source, options })),
		);
		const valid_inputs = cases.flatMap(({ valid }) =>
			valid ? collect_modes.map((options) => ({ source: valid, options })) : [],
		);
		const outcomes = await parse_in_worker_with_ast([...inputs, ...valid_inputs]);
		const valid_outcomes = outcomes.slice(inputs.length);

		for (const [index, { source, options }] of inputs.entries()) {
			const test_case = cases[Math.floor(index / collect_modes.length)];
			const outcome = outcomes[index];
			const label = `${JSON.stringify(source)} with ${JSON.stringify(options)}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(
				outcome.errors?.map(({ code, pos }, i) => [
					code,
					source.slice(pos, (pos ?? 0) + (test_case.errors[i]?.[1].length ?? 0)),
				]),
				label,
			).toEqual(test_case.errors.map(([error, at]) => [code_of(error), at]));

			const node = test_case.pick?.(outcome.ast);
			if (test_case.match) {
				expect(node, label).toMatchObject(test_case.match);
			}
			if (test_case.valid) {
				const valid_outcome = valid_outcomes.shift();
				if (!valid_outcome?.ok) throw new Error(`${JSON.stringify(test_case.valid)} threw`);
				const valid_node = (test_case.pickValid ?? test_case.pick)?.(valid_outcome.ast);
				expect(valid_node, label).toBeDefined();
				expect(without_locations(node), label).toEqual(without_locations(valid_node));
			}
		}
	});

	it("expects a namespace's `{` and a type alias's `=` as TypeScript does (TS1005)", async () => {
		// acorn reported `Unexpected token` (TS1012) at the token in their place.
		/** @type {Array<[source: string, token: string, at: string]>} */
		const cases = [
			['namespace N export const x = 1;', '{', 'export'],
			['module N export {};', '{', 'export'],
			['declare namespace N const x: number;', '{', 'const'],
			['namespace A.B const x = 1;', '{', 'const'],
			['namespace N;', '{', ';'],
			['export namespace N\nconst x = 1;', '{', 'const'],
			['export {};\nnamespace N', '{', ''],
			['type T number;', '=', 'number'],
			['type T<U> U;', '=', 'U;'],
			['declare type T number;', '=', 'number'],
			['export type T number;', '=', 'number'],
			['type T\n= 1; type U;', '=', ';'],
		];
		const outcomes = await parse_in_worker(
			cases.flatMap(([source]) => [{ source }, { source, options: { collect: true } }]),
		);
		expect(outcomes).toEqual(
			cases.flatMap(([source, token, at]) => {
				const pos = at === '' ? source.length : source.lastIndexOf(at);
				return [
					thrown(TS_ERRORS.TOKEN_EXPECTED(token), pos),
					thrown(TS_ERRORS.TOKEN_EXPECTED(token), pos),
				];
			}),
		);
	});

	it('records an error of a modifier over the whole modifier, as TypeScript reports it', async () => {
		// The parser finds these at the modifier's start, and recorded them over
		// its first character.
		/** @type {Array<[source: string, error: ErrorKind, modifier: string]>} */
		const modifier_cases = [
			[
				'declare namespace O { declare const x: number; }',
				TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT,
				'declare const',
			],
			[
				'declare module "m" { declare function f(): void; }',
				TS_ERRORS.DECLARE_MODIFIER_IN_AMBIENT_CONTEXT,
				'declare function',
			],
			[
				'function f() { declare const x: number; }',
				TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE,
				'declare',
			],
			[
				'function f() { if (x) declare let y: number; }',
				TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE,
				'declare',
			],
			['{ declare class C {} }', TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE, 'declare'],
			['abstract namespace N {}', TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract'],
			[
				'namespace O { abstract namespace N {} }',
				TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED,
				'abstract',
			],
			['abstract function f() {}', TS_ERRORS.ABSTRACT_MODIFIER_NOT_ALLOWED, 'abstract'],
			['{ export global {} }', TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION, 'export'],
			[
				'declare module "m" { export global {} }',
				TS_ERRORS.EXPORT_MODIFIER_ON_AUGMENTATION,
				'export',
			],
			['class A { static public x = 1; }', TS_ERRORS.MODIFIER_MUST_PRECEDE, 'public'],
			[
				'abstract class A { static abstract x: number; }',
				TS_ERRORS.MODIFIER_CANNOT_BE_USED_WITH,
				'abstract x',
			],
			[
				'class A { protected public x = 1; }',
				TS_ERRORS.ACCESSIBILITY_MODIFIER_ALREADY_SEEN,
				'public',
			],
			['public class A {}', TS_ERRORS.MODIFIER_ON_MODULE_ELEMENT, 'public'],
			['class A { async constructor() {} }', TS_ERRORS.MODIFIER_ON_CONSTRUCTOR, 'async'],
		];
		const outcomes = await parse_in_worker_with_ast(
			modifier_cases.flatMap(([source]) => collect_modes.map((options) => ({ source, options }))),
		);
		for (const [index, outcome] of outcomes.entries()) {
			const [source, error, modifier] = modifier_cases[Math.floor(index / collect_modes.length)];
			if (!outcome.ok) throw new Error(`${JSON.stringify(source)} threw ${outcome.message}`);
			const pos = source.indexOf(modifier);
			const end = pos + modifier.split(' ')[0].length;
			expect(
				outcome.errors?.filter((other) => other.code === code_of(error)),
				source,
			).toEqual([{ code: code_of(error), pos, end }]);
		}
	});

	it('reports the syntax error in a namespace named `as`, and not its place', () => {
		// TypeScript reads a namespace named `as` and reports a syntax error in it
		// instead (TS1005 `'{' expected.` at `any`).
		const source = '{\n\tnamespace as any;\n}';
		expect(() => parseModule(source, 'App.tsrx', { collect: true, errors: [] }), source).toThrow(
			expect.objectContaining({
				code: TS_ERRORS.TOKEN_EXPECTED('{').code,
				pos: source.indexOf('any'),
			}),
		);
		// A modifier that starts no statement in it (TS1128) is thrown by a strict
		// parse, and recorded by a collecting one, which reads on.
		const modifier = '{\n\tnamespace as { readonly r: number };\n}';
		const pos = modifier.indexOf('readonly');
		expect(() => parseModule(modifier, 'App.tsrx'), modifier).toThrow(
			expect.objectContaining({ code: 'TS1128', pos }),
		);
		/** @type {ParseOptions & { errors: CompileError[] }} */
		const options = { collect: true, errors: [] };
		parseModule(modifier, 'App.tsrx', options);
		expect(options.errors.map(({ code, pos }) => ({ code, pos }))).toContainEqual({
			code: 'TS1128',
			pos,
		});
	});

	it("reports a `return` right in a class `static` block with TypeScript's code for it", async () => {
		// acorn reports `'return' outside of function` (TS1108) and stops;
		// TypeScript's parser reads it and its checker reports TS18041 at the
		// keyword, also in a block or a loop in the `static` block.
		const sources = [
			'class A { static { return; } }',
			'class A { static { if (x) return 1; } }',
			'class A { static { for (;;) { return; } } }',
			'function f() { class A { static { return; } } return A; }',
			'function App() @{ class A { static { return; } } <div /> }',
		];
		const outcomes = await parse_in_worker_with_ast(
			sources.flatMap((source) => {
				const full = `${source}\nexport const after = 1;`;
				return [{ source: full }, { source: full, options: { collect: true } }];
			}),
		);
		// A collecting parse records it over the keyword, and reads on.
		expect(
			outcomes.map((outcome) =>
				outcome.ok ? { errors: outcome.errors, last: outcome.ast.body.at(-1)?.type } : outcome,
			),
		).toEqual(
			sources.flatMap((source) => {
				const pos = source.indexOf('return');
				return [
					thrown(TS_ERRORS.STATIC_BLOCK_RETURN, pos),
					{
						errors: [{ code: TS_ERRORS.STATIC_BLOCK_RETURN.code, pos, end: pos + 'return'.length }],
						last: 'ExportNamedDeclaration',
					},
				];
			}),
		);
		// Each one, as TypeScript reports each.
		const errors = /** @type {CompileError[]} */ ([]);
		parseModule('class A { static { return; return; } }', 'App.tsrx', { collect: true, errors });
		expect(errors.map((error) => [error.code, error.pos])).toEqual([
			['TS18041', 19],
			['TS18041', 27],
		]);
		// One in a function in the block is the function's.
		expect(
			parseModule('class A { static { const f = () => { return 1; }; } }', 'App.tsrx').body,
		).toHaveLength(1);
		// TypeScript's checker doesn't check the operand of one it reports, and in
		// an ambient class reports any statement in a `static` block as TS1036,
		// which TSRX leaves to it, as for any other statement there.
		for (const [source, at] of /** @type {Array<[string, number[]]>} */ ([
			['class A { static { return class { static { return; } }; } }', [19]],
			['declare class A { static { return; } }', []],
			['declare class A { static { x; } }', []],
			// TS1036 is the first statement's in each block, so a later one, or one
			// in an `if`, is still TS18041.
			['declare class A { static { return; return; } }', [35]],
			['declare class A { static { if (x) return; } }', [34]],
			['declare class A { static { { return; } } }', []],
			// Nor does TypeScript check a default it doesn't check (TS2371), or the
			// operand of a `return` outside a function, which TSRX allows (TS1108).
			['type F = (x = class { static { return; } }) => void;', []],
			['interface I { m(x = class { static { return; } }): void; }', []],
			['return class { static { return; } };', []],
			// An overload's default is checked.
			['function f(x = class { static { return; } }): void;\nfunction f() {}', [32]],
			// Nor the operand of a `return` TypeScript reports as TS1036.
			['declare class A { static { return class { static { return; return; } }; } }', []],
			// A namespace's scope isn't a `static` block's, though acorn-typescript
			// gives it the same flag; a class's in a namespace is.
			['namespace N { class A { static { return; } } }', [33]],
		])) {
			const collected = /** @type {CompileError[]} */ ([]);
			parseModule(source, 'App.tsrx', { collect: true, errors: collected });
			expect(
				collected
					.filter((error) => error.code === 'TS18041')
					.map((error) => [error.code, error.pos]),
				source,
			).toEqual(at.map((pos) => ['TS18041', pos]));
		}
		// One right in a namespace is still TS1108, as on main.
		expect(() => parseModule('namespace N { return; }', 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS1108', pos: 14 }),
		);
		// One in a class in a template is the class's, not the template's (TSRX2001).
		const in_template = /** @type {CompileError[]} */ ([]);
		parseModule(
			'class A { static { const t = @{ class B { static { return; } } <b /> }; } }',
			'App.tsrx',
			{ collect: true, errors: in_template },
		);
		expect(in_template.map((error) => error.code)).toEqual(['TS18041']);
	});

	it("reports a `break` or `continue` with no target with TypeScript's code for it", async () => {
		// acorn reports `Unsyntactic break` or `Unsyntactic continue` (TS1105,
		// TS1104 for any of them). TypeScript looks for the target up to the
		// function or class `static` block around the statement.
		/** @type {Array<[source: string, error: ErrorKind, at: string]>} */
		const cases = [
			['break;', TS_ERRORS.BREAK_OUTSIDE_LOOP, 'break'],
			['continue;', TS_ERRORS.CONTINUE_OUTSIDE_LOOP, 'continue'],
			['switch (a) { case 1: continue; }', TS_ERRORS.CONTINUE_OUTSIDE_LOOP, 'continue'],
			['L: for (;;) { break M; }', TS_ERRORS.BREAK_LABEL_NOT_FOUND, 'break'],
			['for (;;) { continue M; }', TS_ERRORS.CONTINUE_LABEL_NOT_LOOP, 'continue'],
			['L: { continue L; }', TS_ERRORS.CONTINUE_LABEL_NOT_LOOP, 'continue'],
			['M: { L: for (;;) { continue M; } }', TS_ERRORS.CONTINUE_LABEL_NOT_LOOP, 'continue'],
			['namespace N { break; }', TS_ERRORS.BREAK_OUTSIDE_LOOP, 'break'],
			['function f() { break; }', TS_ERRORS.JUMP_ACROSS_FUNCTION, 'break'],
			['function f() { L: for (;;) { break M; } }', TS_ERRORS.JUMP_ACROSS_FUNCTION, 'break'],
			['L: for (;;) { const g = () => { break L; }; }', TS_ERRORS.JUMP_ACROSS_FUNCTION, 'break'],
			[
				'L: for (;;) { class K { static { continue L; } } }',
				TS_ERRORS.JUMP_ACROSS_FUNCTION,
				'continue',
			],
			['function f() { L: { continue L; } }', TS_ERRORS.CONTINUE_LABEL_NOT_LOOP, 'continue'],
			['function f() { continue\n}', TS_ERRORS.JUMP_ACROSS_FUNCTION, 'continue'],
		];
		const sources = cases.map(([source]) => `${source}\nexport const after = 1;`);
		const outcomes = await parse_in_worker_with_ast(
			sources.flatMap((source) => [
				{ source },
				{ source, options: { collect: true } },
				{ source, options: { loose: true } },
			]),
		);
		// A collecting parse records it over the keyword, and reads on.
		expect(
			outcomes.map((outcome) =>
				outcome.ok ? { errors: outcome.errors, last: outcome.ast.body.at(-1)?.type } : outcome,
			),
		).toEqual(
			cases.flatMap(([source, error, at]) => {
				const pos = source.indexOf(at);
				const collected = {
					errors: [{ code: code_of(error), pos, end: pos + at.length }],
					last: 'ExportNamedDeclaration',
				};
				return [thrown(error, pos), collected, collected];
			}),
		);
	});

	it("reports a `using` declaration's missing initializer at the name, as a `const` one's", async () => {
		// TypeScript's checker reports TS1155 on the name, without its type, for
		// `using` and `await using` as for `const`, and not after `declare`, which
		// makes the declaration ambient. acorn threw it at the token after the
		// name in every mode.
		/** @type {Array<[source: string, errors: Array<[code: string, at: string, length: number]>]>} */
		const cases = [
			['using x;', [['TS1155', 'x;', 1]]],
			['using x: T, y = 1;', [['TS1155', 'x:', 1]]],
			['async function f() {\n\tawait using x;\n}', [['TS1155', 'x;', 1]]],
			['for (using of;;) {}', [['TS1155', 'of;', 2]]],
			[`using ${'x'.repeat(70)};`, [['TS1155', 'x', 70]]],
			['const \\u0078: number;', [['TS1155', '\\u0078', 6]]],
			['declare using x;', [['TS1491', 'declare', 7]]],
			['export declare await using x;', [['TS1495', 'export', 6]]],
			// Not the declarations in a statement after `declare` that isn't a
			// `using` declaration to acorn, as when the `using` has an escape
			// (TypeScript reports TS1260 there first, not changed here).
			[
				'declare \\u0075sing as any + (() => { using x; })();',
				[
					['TS1155', 'x;', 1],
					['TS1079', 'declare', 7],
				],
			],
			[
				'declare \\u0075sing as any + (() => { const x; const y; })();',
				[
					['TS1155', 'x;', 1],
					['TS1155', 'y;', 1],
					['TS1079', 'declare', 7],
				],
			],
			// After a binding pattern's TS1492, and a modifier's error.
			[
				'using { x = (() => { using y; })() } = z;',
				[
					['TS1492', '{ x', 30],
					['TS1155', 'y;', 1],
				],
			],
			[
				'abstract using { x } = y, z;',
				[
					['TS1242', 'abstract', 8],
					['TS1492', '{ x }', 5],
					['TS1155', 'z;', 1],
				],
			],
		];
		const outcomes = await parse_in_worker_with_ast(
			cases.flatMap(([source]) =>
				[undefined, { collect: true }, { loose: true }].map((options) => ({ source, options })),
			),
		);
		expect(
			outcomes.map((outcome) =>
				outcome.ok ? outcome.errors : { code: outcome.code, pos: outcome.pos },
			),
		).toEqual(
			cases.flatMap(([source, errors]) => {
				const recorded = errors.map(([code, at, length]) => {
					const pos = source.indexOf(at);
					return { code, pos, end: pos + length };
				});
				const [first] = recorded;
				return [{ code: first.code, pos: first.pos }, recorded, recorded];
			}),
		);
	});

	it('reports `export global` before anything but `{` in a block as an export, not a global', () => {
		// `global` is a global augmentation only before `{` (or a name or
		// `export`), so `export` starts no declaration there: TS1128, as in
		// TypeScript.
		for (const source of [
			'let global: any;\n{\n\texport global;\n}',
			'let global: any;\n{\n\texport global.x;\n}',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({
					code: TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED.code,
					pos: source.indexOf('export'),
				}),
			);
		}
	});

	it('throws a syntax error in a misplaced namespace before its place, as TypeScript reports it', () => {
		const source = '{\n\tnamespace N {\n\t\treadonly r = 1;\n\t}\n}';
		const pos = source.indexOf('readonly');
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS1128', pos }),
		);
		// A collecting parse records it, and reads on.
		/** @type {ParseOptions & { errors: CompileError[] }} */
		const options = { collect: true, errors: [] };
		parseModule(source, 'App.tsrx', options);
		expect(options.errors.map(({ code, pos }) => ({ code, pos }))).toContainEqual({
			code: 'TS1128',
			pos,
		});
	});

	it("throws TS1260 for an escape in a misplaced namespace's keyword before its place", () => {
		// TypeScript's parser reports the escape, before its checker reports the place.
		for (const source of [
			'function f() {\n\tn\\u0061mespace N {}\n}',
			'function f() {\n\td\\u0065clare namespace N {}\n}',
			"function f() {\n\tm\\u006fdule 'm' {}\n}",
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: 'TS1260', pos: source.indexOf('\\') - 1 }),
			);
		}
	});

	it('names the property of `import.<name>` without its escapes, as TypeScript does', () => {
		expect(() => parseModule('import.f\\u006fo();', 'App.tsrx')).toThrow(
			"'foo' is not a valid meta-property for keyword 'import'.",
		);
	});

	it('reports a duplicate export as TypeScript names it, once for each conflict', () => {
		// Each declaration by its name as written, a string name in its quotes.
		// The third export conflicts with the first as a default export, after the
		// second conflicted with it as a name (#1161).
		/** @type {Array<[source: string, errors: Array<[message: string, at: string]>]>} */
		const cases = [
			[
				"let a = 1, c = 2;\nexport { a as 'b' };\nexport { c as b };",
				[
					["Duplicate identifier ''b''.", "'b'"],
					["Duplicate identifier 'b'.", 'b };'],
				],
			],
			[
				'let x = 1;\nexport { x as default };\nexport * as default from "m";\nexport default 1;',
				[
					["Duplicate identifier 'default'.", 'default };'],
					['A module cannot have multiple default exports.', 'default };'],
					["Duplicate identifier 'default'.", 'default from'],
					['A module cannot have multiple default exports.', 'export default 1'],
				],
			],
			[
				// Declarations that two blocks of a namespace export (#1213).
				'declare namespace N { let a: 1; function f(): void; enum E {} }\ndeclare namespace N { const f: 1; var a: 1; const E: 1; }',
				[
					["Cannot redeclare block-scoped variable 'a'.", 'a: 1; f'],
					["Duplicate identifier 'f'.", 'f(): void'],
					['Enum declarations can only merge with namespace or other enum declarations.', 'E {}'],
					["Duplicate identifier 'f'.", 'f: 1'],
					["Cannot redeclare block-scoped variable 'a'.", 'a: 1; const'],
					['Enum declarations can only merge with namespace or other enum declarations.', 'E: 1'],
				],
			],
		];
		for (const [source, expected] of cases) {
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'a.ts', { collect: true, errors });
			expect(
				errors.map(({ message, pos }, i) => [
					message,
					source.slice(pos, (pos ?? 0) + (expected[i]?.[1].length ?? 0)),
				]),
				source,
			).toEqual(expected);
		}
	});

	it("leaves to TypeScript's checker the duplicate exports its binder allows", async () => {
		// A default export of an expression that isn't a name (TS2323 from the
		// checker), and a name that a function declaration exports too.
		const sources = [
			'let a = 1, c = 1;\nexport default (a);\nexport { c as default };',
			'let a = { b: 1 }, c = 1;\nexport default a!.b;\nexport { c as default };',
			'export default 1;\nexport * as default from "m";',
			'export * as default from "m";\nexport default function f() {}',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);

		expect(outcomes).toEqual(
			sources.flatMap(() => [
				{ ok: true, errors: undefined },
				...collect_modes.map(() => ({ ok: true, errors: [] })),
			]),
		);
	});

	it('keeps apart the exports of blocks that TypeScript does not merge', async () => {
		// Other names or specifiers; a namespace local to each block, or exported
		// from one and local to the other; an ambient block with an export
		// declaration, which exports only what it names; and declarations the
		// binder merges (#1213).
		const sources = [
			'declare namespace N { const a: number; export { a }; }\ndeclare namespace M { const b: number; export { b as a }; }',
			"declare module 'm' { const a: number; export { a }; }\ndeclare module 'n' { const b: number; export { b as a }; }",
			'declare namespace N { namespace M { const a: number; export { a }; } export {}; }\ndeclare namespace N { namespace M { const b: number; export { b as a }; } export {}; }',
			'namespace A.B { export const a = 1; }\nnamespace A { namespace B { export const a = 1; } }',
			'namespace N { declare namespace M { const a: number; } }\nnamespace N { declare namespace M { const a: number; } }',
			'export namespace N { export const a = 1; }\nnamespace N { export const a = 1; }',
			'declare namespace N { const a: number; export {}; }\ndeclare namespace N { const a: number; }',
			'namespace N { export interface I {} }\nnamespace N { export interface I {} export class I {} }',
			'namespace N { export function f(): void; export function f() {} }\nnamespace N { export function f() {} }',
			'namespace N { export var a = 1; }\nnamespace N { export var a = 2; }',
			'namespace N { export enum E { A } }\nnamespace N { export enum E { B = 1 } }',
			'namespace N { export const [a, { b }] = [1, { b: 2 }]; }\nnamespace N { export import b = X.Y; }',
			'export default class C {}\nexport default interface C {}',
			// A namespace that declares no value shares its name (#1263).
			'namespace N { export const a = 1; }\nnamespace N { export namespace a {} }',
			'namespace N { export class a {} }\nnamespace N { export namespace a { export const x = 1; } }',
			'declare namespace N { namespace a { interface I {} export { I }; } }\ndeclare namespace N { const a: number; }',
			'declare namespace N { interface J {} namespace a { export { J }; } }\ndeclare namespace N { const a: number; }',
			'namespace N { export namespace a { export namespace b { export type T = 1; } } }\nnamespace N { export const a = 1; }',
			'namespace N { export enum a {} }\nnamespace N { export namespace a { export const x = 1; } }',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);

		expect(outcomes).toEqual(
			sources.flatMap(() => [
				{ ok: true, errors: undefined },
				...collect_modes.map(() => ({ ok: true, errors: [] })),
			]),
		);
	});

	it('records no strict mode reserved word where TypeScript checks none', async () => {
		// In an ambient context, or as the name an export specifier exports.
		const sources = [
			'declare const public: number;\nexport { public };',
			'declare class public {}',
			'declare function f(static: number): void;',
			'declare namespace N {\n\tconst { yield }: T;\n}',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);
		expect(
			outcomes.map((outcome) => (outcome.ok ? (outcome.errors ?? []) : outcome.message)),
		).toEqual(outcomes.map(() => []));
	});

	it('still throws them without collecting', async () => {
		const outcomes = await parse_in_worker(cases.map(({ source }) => ({ source })));

		expect(
			outcomes.map((outcome, index) =>
				outcome.ok ? 'parsed' : [outcome.code, line_column(cases[index].source, outcome.pos)],
			),
		).toEqual(cases.map(({ throws: [error, at] }) => [code_of(error), at]));
	});

	it("leaves the errors of an async method's modifiers that acorn reads to TypeScript (#235)", async () => {
		const sources = [
			// TS1243, TS18019
			'abstract class A { abstract async m(): Promise<void>; }',
			'abstract class A { abstract async #m(): Promise<void>; }',
			// TS1040, which Prettier's `typescript` parser accepts.
			'declare class A { async m(): Promise<void>; }',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);
		expect(
			outcomes.map((outcome) => (outcome.ok ? (outcome.errors ?? []) : outcome.message)),
		).toEqual(outcomes.map(() => []));
	});

	it("keeps the errors in an accessor property's initializer with its modifiers' error (#235)", async () => {
		const source = 'class A { accessor static x = class { public #y = 1; }; }';
		const [outcome] = await parse_in_worker([{ source, options: { collect: true } }]);
		expect(outcome).toEqual({ ok: true, errors: ['TS1029', 'TS18010'] });
	});

	it('reports a syntax error in a method with a leading `async` first (#235)', async () => {
		const source = 'abstract class A { async abstract m(,): void; }';
		const [outcome] = await parse_in_worker([{ source }]);
		expect(outcome).toMatchObject({ ok: false, pos: source.indexOf(',') });
	});

	it('reports a repeated modifier after a leading `async` where acorn did (#235)', async () => {
		const source = 'class A { async static static m() {} }';
		const [outcome] = await parse_in_worker([{ source }]);
		expect(outcome).toMatchObject({ ok: false, code: 'TS1012', pos: source.indexOf('static m') });
	});

	it("keeps acorn's syntax error for an async after a modifier a method can't take (#235)", async () => {
		const source = 'class A { accessor async static m() {} }';
		const outcomes = await parse_in_worker(
			[undefined, ...collect_modes].map((options) => ({ source, options })),
		);
		for (const outcome of outcomes) {
			expect(outcome).toMatchObject({ ok: false, code: 'TS1012', pos: source.indexOf(' m(') + 1 });
		}
	});

	it("keeps acorn's error for a decorated async constructor in an async constructor (#235)", async () => {
		const source =
			'declare function dec(...a: unknown[]): any;\nclass A { async constructor() { class B { @dec async constructor() {} } } }';
		const [outcome] = await parse_in_worker([{ source, options: { collect: true } }]);
		expect(outcome).toMatchObject({ ok: false, pos: source.lastIndexOf('constructor') });
	});

	it("reads the words before a member's name in linear time (#235)", async () => {
		const source = `class A { async${' '.repeat(64)}"constructor"() {} }`;
		const [outcome] = await parse_in_worker([{ source, options: { collect: true } }]);
		expect(outcome).toEqual({ ok: true, errors: ['TS1089'] });
	});

	it('keeps TS1368 for an async generator constructor, which TypeScript reports first (#235)', async () => {
		const source = 'class A { async *constructor() {} }';
		const outcomes = await parse_in_worker(
			[undefined, ...collect_modes].map((options) => ({ source, options })),
		);
		for (const outcome of outcomes) {
			expect(outcome).toMatchObject({
				ok: false,
				code: 'TS1368',
				pos: source.indexOf('constructor'),
			});
		}
	});

	it('reads an `async` that no modifier follows on its line as the name (#235)', () => {
		/** @param {string} source */
		const members = (source) =>
			without_locations(
				as_type(
					/** @type {AST.Node} */ (first(parseModule(source, 'App.tsrx'))),
					'ClassDeclaration',
				).body.body,
			);
		// A method named `static`, and a field named `async` before a static method.
		expect(members('class A { async static() {} }')).toEqual(
			members('class A { async ["static"]() {} }').map((/** @type {any} */ member) => ({
				...member,
				computed: false,
				key: { type: 'Identifier', name: 'static' },
			})),
		);
		expect(members('class A { async\n\tstatic m() {} }')).toEqual(
			members('class A { async;\n\tstatic m() {} }'),
		);
	});

	it('throws in a strict parse the first error that a collecting parse records (#1162)', async () => {
		// TypeScript reports a duplicate parameter name at its first binding too,
		// decorators before something other than a class at the first one, and a
		// parameter property modifier on an arrow function or a function type at
		// the first modifier.
		/** @type {Array<[source: string, error: ErrorKind, at: string]>} */
		const cases = [
			['function f(a, a) {}', TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, a'],
			['const f = async (a, b, a) => a;', TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, b'],
			['class A {\n\tm(...[b, b]: any[]) {}\n}', TS_ERRORS.ARGUMENT_NAME_CLASH, 'b, b'],
			[
				'function App({ a: b, b }: { a: string, b: string }) @{\n\t<>{b}</>\n}',
				TS_ERRORS.ARGUMENT_NAME_CLASH,
				'b, b }',
			],
			['@dec export { a };', TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec'],
			['@dec function f() {\n\t@inner x;\n}', TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@dec'],
			// TS1187 for a binding pattern first, at the same position (#1264).
			[
				'let f: (override { a }: { a: number }, b: string) => void;',
				TS_ERRORS.PATTERN_PARAMETER_PROPERTY,
				'override',
			],
			[
				'const f = async (a, readonly [b]: number[]) => a;',
				TS_ERRORS.PATTERN_PARAMETER_PROPERTY,
				'readonly',
			],
			[
				'const h = async <T,>(a, public x: T): Promise<T> => x;',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public',
			],
		];
		const outcomes = await parse_in_worker_with_ast(
			cases.flatMap(([source]) => [{ source }, { source, options: { collect: true } }]),
		);

		for (const [index, [source, error, at]] of cases.entries()) {
			const strict = outcomes[2 * index];
			const collected = outcomes[2 * index + 1];
			expect(strict, source).toEqual(thrown(error, source.indexOf(at)));
			// A collecting parse goes on past the decorators before `@inner x;`,
			// which it throws at.
			const first = collected.ok
				? [...(collected.errors ?? [])].sort((a, b) => (a.pos ?? 0) - (b.pos ?? 0))[0]
				: undefined;
			if (first)
				expect([first.code, first.pos], source).toEqual([code_of(error), source.indexOf(at)]);
		}
	});

	it('throws first, and records first, the error TypeScript reports first (#1214)', async () => {
		// Each duplicate parameter at every binding, the first first; a parameter
		// property outside a constructor before its modifiers' own errors and the
		// errors in the body, and after a duplicate name before it; decorators
		// written before `export` and after it at the first; and a static block's
		// decorators or modifiers before the checker errors in the block, but not
		// before a syntax error there.
		// A collecting parse records an unclosed tag at its name, and a strict one
		// throws it at the end of its template (#1288): `collected_at`.
		/** @type {Array<[source: string, error: ErrorKind, at: string, collected_at?: string]>} */
		const cases = [
			['function f(a, b, b, a) {}', TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, b, b'],
			['class A { m(x, public x) {} }', TS_ERRORS.ARGUMENT_NAME_CLASH, 'x, public'],
			['function f(x, public x) {}', TS_ERRORS.ARGUMENT_NAME_CLASH, 'x, public'],
			[
				'class A { m(public x, x) {} }',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public x',
			],
			['const f = (a, b, b, a) => 1;', TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, b, b'],
			['class A { m([a, b], { b, a }) {} }', TS_ERRORS.ARGUMENT_NAME_CLASH, 'a, b]'],
			[
				'const k = (public public x: number) => x;',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public public',
			],
			[
				'const k = (readonly public x: number) => x;',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'readonly',
			],
			[
				'function f(public public x: number) {}',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public public',
			],
			[
				'class A { m(public public x: number) {} }',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public public',
			],
			[
				'class A { m(public a) { let let = 1; } }',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public a',
			],
			[
				'const o = { m(readonly a) { let let = 1; } };',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'readonly a',
			],
			[
				'const g = async <T,>(public public x: T) => x;',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public public',
			],
			[
				'const g = async <T,>(public [a]: T[]) => a;',
				TS_ERRORS.PATTERN_PARAMETER_PROPERTY,
				'public [a]',
			],
			['@a export @b function f() {}', TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@a'],
			['@a @c export @b const x = 1;', TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, '@a'],
			[
				'class A { @dec static { abstract interface I {} } }',
				TS_ERRORS.DECORATORS_NOT_VALID_HERE,
				'@dec',
			],
			[
				'class A { public static { abstract interface I {} } }',
				TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE,
				'public',
			],
			[
				'class A { @dec public static { let let = 1; } }',
				TS_ERRORS.DECORATORS_NOT_VALID_HERE,
				'@dec',
			],
			['class A { public static { <div> } }', TSRX_ERRORS.UNCLOSED_TAG, '} }', 'div'],
			[
				'function f(public x, y = (() => { const q; })()) {}',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public x',
			],
			[
				'function f(public x, y = class { m(z, public z) {} }) {}',
				TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR,
				'public x',
			],
		];
		const outcomes = await parse_in_worker_with_ast(
			cases.flatMap(([source]) => [{ source }, { source, options: { collect: true } }]),
		);

		for (const [index, [source, error, at, collected_at = at]] of cases.entries()) {
			const strict = outcomes[2 * index];
			const collected = outcomes[2 * index + 1];
			expect(strict, source).toEqual(thrown(error, source.indexOf(at)));
			if (!collected.ok) throw new Error(`${source} threw ${collected.message}`);
			const first = collected.errors?.[0];
			expect([first?.code, first?.pos], source).toEqual([
				code_of(error),
				source.indexOf(collected_at),
			]);
		}
	});

	it('reports an arrow function’s TS7060 before the errors in it in a .mts file (#1214)', () => {
		// Those of the arrow functions in its parameters and body, and the
		// checker errors in its parameters and body, in the order TypeScript
		// reports them.
		const reserved = code_of(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER);
		const reserved_word = code_of(TS_ERRORS.STRICT_MODE_RESERVED_WORD);
		const let_name = code_of(TS_ERRORS.LET_DECLARATION_NAME);
		const uninitialized = code_of(TS_ERRORS.DECLARATION_NOT_INITIALIZED);
		const optional_rest = code_of(TS_ERRORS.OPTIONAL_REST_PARAMETER);
		/** @type {Array<[source: string, errors: Array<[code: string | undefined, at: string]>]>} */
		const cases = [
			[
				'const f = <T>(a = <U>(b: U) => b) => a;',
				[
					[reserved, 'T>'],
					[reserved, 'U>'],
				],
			],
			[
				'const f = async <T>(a = <U>(b: U) => b) => a;',
				[
					[reserved, 'T>'],
					[reserved, 'U>'],
				],
			],
			[
				'const f = <A>(a = <B>(b = <C>(c: C) => c) => b) => a;',
				[
					[reserved, 'A>'],
					[reserved, 'B>'],
					[reserved, 'C>'],
				],
			],
			[
				'const f = <T>(x: T) => <U>(y: U) => y;',
				[
					[reserved, 'T>'],
					[reserved, 'U>'],
				],
			],
			[
				'const f = <T>(x: T) => { let let = 1; };',
				[
					[reserved, 'T>'],
					[reserved_word, 'let ='],
					[let_name, 'let ='],
				],
			],
			[
				'const f = <T>(x = <U>(u: U) => u, y = () => { const z; }) => x;',
				[
					[reserved, 'T>'],
					[reserved, 'U>'],
					[uninitialized, 'z;'],
				],
			],
			[
				'const f = async <T>(x = () => { const z; }, y = <U>(u: U) => u) => x;',
				[
					[reserved, 'T>'],
					[uninitialized, 'z;'],
					[reserved, 'U>'],
				],
			],
			// Not after a mistake in its parameter list (`checkGrammarParameterList`).
			['const f = <T>(...a?: number[]) => a;', [[optional_rest, '?:']]],
			['const f = async <T>(...a?: number[]) => a;', [[optional_rest, '?:']]],
		];
		for (const [source, expected] of cases) {
			const [code, at] = expected[0];
			expect(() => parseModule(source, 'a.mts'), source).toThrow(
				expect.objectContaining({ code, pos: source.indexOf(at) }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'a.mts', { collect: true, errors });
			expect(
				errors.map(({ code, pos }) => [code, pos]),
				source,
			).toEqual(expected.map(([code, at]) => [code, source.indexOf(at)]));
		}
	});

	it('reports a method’s pattern parameter property before the errors in its body (#1214)', () => {
		// TS1187 and TS2369 at its start, then the errors in the body and the
		// duplicate names after it, as TypeScript reports them. TS2369 came after
		// the body's errors when collecting, and a strict parse threw TS1187
		// before an earlier duplicate name.
		const pattern = code_of(TS_ERRORS.PATTERN_PARAMETER_PROPERTY);
		const parameter_property = code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
		const reserved_word = code_of(TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS);
		const reserved_word_in_module = code_of(TS_ERRORS.STRICT_MODE_RESERVED_WORD);
		const let_name = code_of(TS_ERRORS.LET_DECLARATION_NAME);
		const uninitialized = code_of(TS_ERRORS.DECLARATION_NOT_INITIALIZED);
		const clash = code_of(TS_ERRORS.ARGUMENT_NAME_CLASH);
		/** @type {Array<[source: string, errors: Array<[code: string | undefined, at: string]>]>} */
		const cases = [
			[
				'class A { m(public [a]) { let let = 1; } }',
				[
					[pattern, 'public'],
					[parameter_property, 'public'],
					[reserved_word, 'let ='],
					[let_name, 'let ='],
				],
			],
			[
				'class A { m(public [a] = [1]) { const q; } }',
				[
					[pattern, 'public'],
					[parameter_property, 'public'],
					[uninitialized, 'q;'],
				],
			],
			[
				'const o = { m(readonly { a }) { let let = 1; } };',
				[
					[pattern, 'readonly'],
					[parameter_property, 'readonly'],
					[reserved_word_in_module, 'let ='],
					[let_name, 'let ='],
				],
			],
			[
				'class A { m(x, public [x]) {} }',
				[
					[clash, 'x,'],
					[pattern, 'public'],
					[parameter_property, 'public'],
					[clash, 'x]'],
				],
			],
		];
		for (const [source, expected] of cases) {
			const [code, at] = expected[0];
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code, pos: source.indexOf(at) }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'App.tsrx', { collect: true, errors });
			expect(
				errors.map(({ code, pos }) => [code, pos]),
				source,
			).toEqual(expected.map(([code, at]) => [code, source.indexOf(at)]));
		}
	});

	it('holds no errors after an abandoned parse that held some (#1214)', () => {
		// acorn-typescript tries `async <U>(…)` and `f<U>(…)` as a generic arrow
		// function first, and abandons the attempt. The errors held in a parameter
		// list or a `static` block in it, around a reserved arrow function, aren't
		// held anymore after it: a strict parse throws the first, and a collecting
		// one records the errors after it too.
		const parameter_property = code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
		const reserved = code_of(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER);
		const modifiers = code_of(TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE);
		const after = '\nconst k = (public x: number) => x;';
		/** @type {Array<[source: string, errors: Array<[code: string | undefined, at: string]>]>} */
		const cases = [
			[
				`const a = async <U>(function (public p, q = <T>(y: T) => y) {});${after}`,
				[
					[parameter_property, 'public p'],
					[reserved, 'T>'],
					[parameter_property, 'public x'],
				],
			],
			[
				`const a = f<U>(class { public static { const g = <T>(y: T) => y; } });${after}`,
				[
					[modifiers, 'public static'],
					[reserved, 'T>'],
					[parameter_property, 'public x'],
				],
			],
		];
		for (const [source, expected] of cases) {
			const [code, at] = expected[0];
			expect(() => parseModule(source, 'a.mts'), source).toThrow(
				expect.objectContaining({ code, pos: source.indexOf(at) }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'a.mts', { collect: true, errors });
			expect(
				errors.map(({ code, pos }) => [code, pos]),
				source,
			).toEqual(expected.map(([code, at]) => [code, source.indexOf(at)]));
		}
		// A collecting parse recorded none of them here.
		const source = `const a = async <U,>(b = function (public p, q = <T>(y: T) => y) {}, 1);${after}`;
		/** @type {CompileError[]} */
		const errors = [];
		parseModule(source, 'a.mts', { collect: true, errors });
		expect(errors.map(({ code, pos }) => [code, pos])).toEqual([
			[parameter_property, source.indexOf('public p')],
			[reserved, source.indexOf('T>')],
			[parameter_property, source.indexOf('public x')],
		]);
		// Nor those of a signature's parameter list, which are held from its
		// start (#964).
		const initializer = code_of(TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER);
		for (const signature of [
			'x as (q = <T>(y: T) => y) => void',
			'x as { m(q = <T>(y: T) => y): void }',
			'(z: (q = <T>(y: T) => y) => void) => 1',
		]) {
			const source = `const a = async <U,>(b = (${signature}), 1);${after}`;
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, 'a.mts', { collect: true, errors });
			const recorded = errors.map(({ code, pos }) => [code, pos]);
			expect(recorded, source).toContainEqual([initializer, source.indexOf('q =')]);
			expect(recorded, source).toContainEqual([parameter_property, source.indexOf('public x')]);
		}
	});

	it('keeps the held errors that come before a syntax error, and drops the later ones (#1214)', () => {
		// A strict parse throws what it threw before holding them, and a collecting
		// one records them before it throws the syntax error. A method's TS2369
		// comes once the method is read, and a generic arrow function's TS7060
		// once it's read (an async one's at its `=>`).
		const unexpected = code_of(TS_ERRORS.UNEXPECTED_TOKEN);
		const parameter_property = code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
		const reserved = code_of(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER);
		/** @type {Array<[filename: string, source: string, strict: [code: string | undefined, at: string], collected: Array<[code: string | undefined, at: string]>, thrown: [code: string | undefined, at: string]]>} */
		const cases = [
			[
				'a.ts',
				'function f(public x y) {}',
				[parameter_property, 'public x'],
				[[parameter_property, 'public x']],
				[unexpected, 'y)'],
			],
			[
				'a.ts',
				'function f(public x, :) {}',
				[parameter_property, 'public x'],
				[[parameter_property, 'public x']],
				[unexpected, ':)'],
			],
			[
				'a.ts',
				'class A { m(public a, public b = ) {} }',
				[unexpected, ') {}'],
				[],
				[unexpected, ') {}'],
			],
			[
				'a.ts',
				'class A { public static { class B { m(public x) {} } const y = ; } }',
				[parameter_property, 'public x'],
				[[parameter_property, 'public x']],
				[unexpected, '; } }'],
			],
			[
				'a.mts',
				'const f = <T>(x: T) => { const y = ; };',
				[unexpected, '; };'],
				[],
				[unexpected, '; };'],
			],
			// A `.mts` file has no JSX (#183): after the generic arrow function, the
			// type assertion fails at the same `)`, where TypeScript reports its error.
			[
				'a.mts',
				'const f = <T>(x = <U>(u: U) => u, y = ) => x;',
				[reserved, 'U>'],
				[[reserved, 'U>']],
				[unexpected, ') => x'],
			],
		];
		for (const [filename, source, [code, at], collected, [thrown_code, thrown_at]] of cases) {
			expect(() => parseModule(source, filename), source).toThrow(
				expect.objectContaining({ code, pos: source.indexOf(at) }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			expect(() => parseModule(source, filename, { collect: true, errors }), source).toThrow(
				expect.objectContaining({ code: thrown_code, pos: source.indexOf(thrown_at) }),
			);
			expect(
				errors.map(({ code, pos }) => [code, pos]),
				source,
			).toEqual(collected.map(([code, at]) => [code, source.indexOf(at)]));
		}
	});

	it('throws first the error a collecting parse records first (#1264)', () => {
		// The errors in a parameter list come by position. A strict parse reads a
		// generic arrow function's parameters past a mistake that acorn-typescript
		// would take for a sign that it isn't one. A syntax error, which TypeScript
		// reports alone, drops the checker errors reported only after it: a
		// method's TS2369, a signature's errors and a generic async arrow
		// function's parameters' errors, which come once it's read.
		const unexpected = code_of(TS_ERRORS.UNEXPECTED_TOKEN);
		const parameter_property = code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR);
		const rest_property = code_of(TS_ERRORS.REST_PARAMETER_PROPERTY);
		const rest_comma = code_of(TS_ERRORS.REST_ELEMENT_TRAILING_COMMA);
		const rest_not_last = code_of(TS_ERRORS.REST_PARAMETER_NOT_LAST);
		const rest_pattern_not_last = code_of(TS_ERRORS.REST_ELEMENT_NOT_LAST);
		const modifiers = code_of(TS_ERRORS.MODIFIERS_CANNOT_APPEAR_HERE);
		const ambient_implementation = code_of(TS_ERRORS.AMBIENT_IMPLEMENTATION);
		// `'}' expected.`, `';' expected.`
		const expected = 'TS1005';
		const clash = code_of(TS_ERRORS.ARGUMENT_NAME_CLASH);
		const reserved = code_of(TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER);
		const uninitialized = code_of(TS_ERRORS.DECLARATION_NOT_INITIALIZED);
		/** @type {Array<[filename: string, source: string, collected: Array<[code: string | undefined, at: string]>, thrown?: [code: string | undefined, at: string]]>} */
		const cases = [
			[
				'a.ts',
				'class A { m(public x, ...z,) {} }',
				[
					[parameter_property, 'public x'],
					[rest_comma, ',)'],
				],
			],
			['a.ts', 'class A { m(public x) { +; } }', [], [unexpected, '; }']],
			// Errors TSRX throws in every mode but TypeScript reports from its
			// binder or checker, with TS2369, aren't syntax errors (see
			// `TS_SYNTAX_ERROR_CODES`).
			...[
				['class A { m(public x) { label: label: ; } }', 'TS1114', 'label: ;'],
				['class A { m(public x) { delete y; } }', 'TS1102', 'delete'],
				['class A { m(public x) { arguments = 1; } }', 'TS1100', 'arguments'],
				["class A { m(public x) { 'use strict'; } }", 'TS1347', '(public'],
				[
					'class A { m(public x) { switch (0) { default: ; default: ; } } }',
					'TS1113',
					'default: ; }',
				],
				['class A { m(public x) { for (var a = 1 in b) {} } }', 'TS1189', 'var a'],
				['class A { m(public x) { with (a) {} } }', 'TS1101', 'with'],
				['class A { m(public x) { ({ __proto__: 1, __proto__: 2 }); } }', 'TS1117', '__proto__: 2'],
				['class A { m(public x) { for (const a = 1 of b) {} } }', 'TS1190', 'const a'],
				['class A { m(public x) { /a/gg; } }', 'TS1500', 'a/gg'],
				[
					'class A { m(public x) { class B { constructor() {} constructor() {} } } }',
					'TS2392',
					'constructor() {} }',
				],
				['class A { m(public x) { throw\nx; } }', 'TS1142', '\nx'],
				// Codes TypeScript's parser reports too, but its checker reports here.
				['class A { async m(public x) { let await; } }', 'TS1359', 'await;'],
				['class A { m(public x) { /(/; } }', 'TS1005', '(/;'],
				['class A { m(public x) { /[[a]/v; } }', 'TS1005', '[[a]/v'],
				['class A { m(public x) { ({ get a() {} } = y); } }', 'TS1136', 'a() {}'],
			].map(
				([source, code, at]) =>
					/** @type {[string, string, Array<[string | undefined, string]>, [string, string]]} */ ([
						'a.ts',
						source,
						[[parameter_property, 'public x']],
						[code, at],
					]),
			),
			// A jump with no target, which a collecting parse records (TS1107).
			...['break', 'continue'].map(
				(keyword) =>
					/** @type {[string, string, Array<[string | undefined, string]>]} */ ([
						'a.ts',
						`class A { m(public x) { ${keyword}; } }`,
						[
							[parameter_property, 'public x'],
							['TS1107', keyword],
						],
					]),
			),
			[
				'a.ts',
				'class A { m(public x) { yield; await; } }',
				[
					[parameter_property, 'public x'],
					[code_of(TS_ERRORS.STRICT_MODE_RESERVED_WORD_IN_CLASS('yield')), 'yield'],
				],
				['TS1262', 'await'],
			],
			['a.ts', 'type F = (a, a) => ;', [], [unexpected, ';']],
			['a.ts', 'const f = async <T,>(...a, b) => { +; };', [], [unexpected, '; };']],
			[
				'a.ts',
				'f<(a, a) => void>();',
				[
					[clash, 'a, a'],
					[clash, 'a)'],
				],
			],
			['a.ts', 'a < (b, b) => c;', [], [expected, '=> c;']],
			[
				'a.ts',
				'{ declare function f() {} }',
				[
					[modifiers, 'declare'],
					[ambient_implementation, '{} }'],
				],
			],
			[
				'a.ts',
				'if (a) declare function f() {}',
				[
					[modifiers, 'declare'],
					[ambient_implementation, '{}'],
				],
			],
			[
				'a.ts',
				'class A { m(x, public ...x) {} }',
				[
					[clash, 'x, public'],
					[rest_property, 'public ...x'],
					[parameter_property, 'public ...x'],
					[clash, 'x) {}'],
				],
			],
			[
				'a.ts',
				'declare class C { constructor(public a, a); }',
				[
					[parameter_property, 'public a'],
					[clash, 'a, a'],
					[clash, 'a); }'],
				],
			],
			[
				'a.ts',
				'class A { constructor(x, public ...x) {} }',
				[
					[clash, 'x, public'],
					[rest_property, 'public ...x'],
					[clash, 'x) {}'],
				],
			],
			[
				'a.mts',
				'const f = <T>(x: T) => { const z; return x +; };',
				[[uninitialized, 'z;']],
				[unexpected, '; };'],
			],
			// Any generic arrow function, whose errors acorn-typescript's undo log
			// dropped with its attempt at it (#1327).
			.../** @type {Array<[string, string]>} */ ([
				['a.tsrx', 'const f = <T,>(x: T) => { const z; return x +; };'],
				['a.tsx', 'const f = <T,>(x: T) => { const z; return x +; };'],
				['a.ts', 'const f = <T,>(x: T) => { const z; return x +; };'],
				['a.mts', 'const f = <T,>(x: T) => { const z; return x +; };'],
				['a.ts', 'const f = <T>(x: T) => { const z; return x +; };'],
				['a.mts', 'const f = <T extends string>(x: T) => { const z; return x +; };'],
				['a.tsrx', 'const f = async <T,>(x: T) => { const z; return x +; };'],
				['a.ts', 'const f = async <T>(x: T) => { const z; return x +; };'],
				['a.tsrx', 'const f = <T,>(x: T): T => { const z; return x +; };'],
				['a.ts', 'const f = <T,>(x: T) => <U,>(y: U) => { const z; return y +; };'],
				['a.ts', 'type G = (q = <T,>(x: T) => { const z; return x +; }) => void;'],
				[
					'App.tsrx',
					'export function A() @{ <b onClick={<T,>(x: T) => { const z; return x +; }} /> }',
				],
			]).map(
				([filename, source]) =>
					/** @type {[string, string, Array<[string | undefined, string]>, [string, string]]} */ ([
						filename,
						source,
						[[uninitialized, 'z;']],
						[unexpected, '; }'],
					]),
			),
			[
				'a.ts',
				'const f = <T extends (...q: any[], x: any) => void,>(x: T) => { const z; return x +; };',
				[
					[rest_not_last, '...q'],
					[uninitialized, 'z;'],
				],
				[unexpected, '; }'],
			],
			[
				'a.ts',
				'const f = <T,>(...a?: T[]) => { const z; return a +; };',
				[
					[code_of(TS_ERRORS.OPTIONAL_REST_PARAMETER), '?:'],
					[uninitialized, 'z;'],
				],
				[unexpected, '; }'],
			],
			['a.ts', 'const f = <T,>(...a, b) => a;', [[rest_not_last, '...a']]],
			['a.mts', 'const f = <T>(...a, b) => a;', [[rest_not_last, '...a']]],
			['a.ts', 'const f = async <T,>(...a,) => a;', [[rest_comma, ',)']]],
			['a.ts', 'const f = async <T,>([...a, b]) => a;', [[rest_pattern_not_last, 'a, b]']]],
			[
				'a.ts',
				'const f = async <T,>(public x, ...a, b) => a;',
				[
					[parameter_property, 'public x'],
					[rest_not_last, '...a'],
				],
			],
			[
				'a.mts',
				'const f = <A>(x = <B>(...b: B[],) => b) => x;',
				[
					[reserved, 'A>'],
					[reserved, 'B>'],
					[rest_comma, ',)'],
				],
			],
			[
				'a.mts',
				'const f = <T>(x, public x: T) => { const q = ; };',
				[
					[clash, 'x, public'],
					[parameter_property, 'public x'],
					[clash, 'x: T'],
				],
				[unexpected, '; };'],
			],
		];
		for (const [filename, source, collected, thrown_at] of cases) {
			const [code, at] = collected[0] ?? /** @type {[string, string]} */ (thrown_at);
			expect(() => parseModule(source, filename), source).toThrow(
				expect.objectContaining({ code, pos: source.indexOf(at) }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			const parse = () => parseModule(source, filename, { collect: true, errors });
			if (thrown_at) {
				expect(parse, source).toThrow(
					expect.objectContaining({ code: thrown_at[0], pos: source.indexOf(thrown_at[1]) }),
				);
			} else {
				parse();
			}
			expect(
				errors.map(({ code, pos }) => [code, pos]),
				source,
			).toEqual(collected.map(([code, at]) => [code, source.indexOf(at)]));
		}
		// At the end of the input.
		for (const source of ['async <T,>(...a, b) => {', 'class A { m(public x) {']) {
			const at = expect.objectContaining({ code: expected, pos: source.length });
			expect(() => parseModule(source, 'a.ts'), source).toThrow(at);
			/** @type {CompileError[]} */
			const errors = [];
			expect(() => parseModule(source, 'a.ts', { collect: true, errors }), source).toThrow(at);
			expect(errors, source).toEqual([]);
		}
		// Calls, which acorn-typescript tries as generic async arrow functions
		// first, and comparisons, whose right side it tries as type arguments with
		// a function type first.
		for (const [filename, source] of [
			['a.ts', 'async <T>(...a, b);'],
			['a.ts', 'async<number>(...a,);'],
			['a.ts', 'async<T>([...a, 1]);'],
			['a.ts', 'let x = y < (a, a);'],
			['a.ts', 'if (a < (b, b)) {}'],
			['a.ts', 'for (let i = 0; i < (n, n); i++) {}'],
			['a.ts', 'let r = a < (b, b) > c;'],
			['a.ts', 'f(a < b, (c, c) > d)'],
			['App.tsrx', 'function App() @{\n\tconst r = a < (b, b);\n\t<>{r}</>\n}'],
		]) {
			expect(() => parseModule(source, filename), source).not.toThrow();
			for (const options of [{ collect: true }, { loose: true }]) {
				/** @type {CompileError[]} */
				const errors = [];
				parseModule(source, filename, { ...options, errors });
				expect(errors, `${source} ${JSON.stringify(options)}`).toEqual([]);
			}
		}
	});

	it('compares them with valid code', async () => {
		const sources = cases.flatMap(({ valid }) => (valid ? [valid] : []));
		const outcomes = await parse_in_worker(sources.map((source) => ({ source })));

		expect(outcomes).toEqual(sources.map(() => ({ ok: true, errors: undefined })));
	});

	it('still throws input that only TypeScript error recovery accepts', async () => {
		const sources = [
			'type B = {\n\t[a: string, b: string]: string;\n};',
			'let a: *;',
			'function b(x: ?) {}',
			'let c: ?string;',
			'let d: string?;',
			'let f: !string;',
			'let g: string!;',
			// TypeScript's parser reads a declarator here, or expects one.
			'const 1;',
			'const if (a) {}',
			'var\n#x;',
			'export function App() @{ const <div /> }',
			// Decorators before a statement that isn't a declaration, in a function
			// that has decorators of its own.
			'@dec function f() {\n\t@inner x;\n}',
			// TypeScript's parser reads a declarator named `of` in these `for` heads.
			'for (const of []) {}',
			'for (const of x.y) {}',
			// Modifiers on the line before a parameter's name are its name.
			'function f(readonly\n\tx: number) {}',
			'const f = (public\n\tx) => x;',
			// TypeScript reads `(` and a modifier as an arrow function's parameters
			// only before a name other than `as`, and as a parenthesized expression
			// otherwise.
			'const f = (public [a]) => a;',
			'const f = async (readonly { a }) => a;',
			'const f = (public ...r) => r;',
			'const f = (readonly as) => 1;',
			// Modifiers where no arrow function follows.
			'(public x);',
			'(a, readonly b);',
			'f(public x);',
			'async (a, public b);',
			'const f = (a, public b)\n=> a;',
			// TypeScript reads a parenthesized type here.
			'type F = (public ...rest: number[]) => void;',
			// TypeScript reads `x` as the name after the modifiers, then fails.
			'const f = (a, public x y) => a;',
		];
		const modes = [undefined, ...collect_modes];
		const inputs = sources.flatMap((source) => modes.map((options) => ({ source, options })));

		const outcomes = await parse_in_worker(inputs);

		for (const [index, outcome] of outcomes.entries()) {
			expect(outcome.ok, JSON.stringify(inputs[index])).toBe(false);
		}
	});

	it('still throws decorators before anything but a declaration', async () => {
		// TypeScript's parser expects a declaration after decorators (TS1146), or
		// an expression after `=` (TS1109). Each throws where acorn-typescript
		// raises it: after the decorators. A word that can start a declaration
		// (`type`) has a collecting parse record the decorators' error first,
		// which a strict parse throws (#1162).
		/** @type {Array<[source: string, at: string, strict_at?: string]>} */
		const sources = [
			['@dec x;', 'x;'],
			['@dec if (a) {}', 'if'],
			['@dec type;', 'type', '@dec'],
			['export @dec x;', 'x;'],
			['const y = @dec 1;', '1'],
			['const y = @dec function () {};', 'function'],
		];
		const modes = [undefined, ...collect_modes];
		const inputs = sources.flatMap(([source]) => modes.map((options) => ({ source, options })));

		const outcomes = await parse_in_worker(inputs);

		expect(outcomes).toEqual(
			sources.flatMap(([source, at, strict_at = at]) =>
				modes.map((options) =>
					thrown(TS_ERRORS.UNEXPECTED_LEADING_DECORATOR, source.indexOf(options ? at : strict_at)),
				),
			),
		);
	});

	it("still throws a rest parameter's default, or a parameter after it, where no arrow function follows", async () => {
		// Only a parameter can have these (#726, #727). A rest element without an
		// arrow function fails at its `...`, as before.
		/** @type {Array<[source: string, error: ErrorKind, at: string]>} */
		const sources = [
			['const a = (...b, c);', TS_ERRORS.REST_PARAMETER_NOT_LAST, '...b'],
			[
				`const a = (...b, c)
=> 1;`,
				TS_ERRORS.REST_PARAMETER_NOT_LAST,
				'...b',
			],
			['const a = (...b, c()) => 1;', TS_ERRORS.REST_PARAMETER_NOT_LAST, '...b'],
			['const a = x || (...b, c) => b;', TS_ERRORS.REST_PARAMETER_NOT_LAST, '...b'],
			['const a = (...b = []);', TS_ERRORS.UNEXPECTED_TOKEN, '...'],
			['const a = x || (...b = []) => b;', TS_ERRORS.UNEXPECTED_TOKEN, '= []'],
			['const a = async(...b: T = []);', TS_ERRORS.UNEXPECTED_TYPE_ANNOTATION, ': T'],
		];
		const modes = [undefined, ...collect_modes];
		const inputs = sources.flatMap(([source]) => modes.map((options) => ({ source, options })));

		const outcomes = await parse_in_worker(inputs);

		expect(outcomes).toEqual(
			sources.flatMap(([source, error, at]) => modes.map(() => thrown(error, source.indexOf(at)))),
		);
	});

	it('still reads an assignment as the argument of a spread in a call of `async`', async () => {
		// `async (...a = []) => a` has a rest parameter with a default (#726), but
		// without the `=>` it's a call, whose argument is the assignment.
		const outcomes = await parse_in_worker_with_ast(
			['const a = async(...b = []);', 'const a = async(...(b = [])) => b;'].flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);

		expect(outcomes.slice(0, 3).map((outcome) => outcome.ok && outcome.errors)).toEqual([
			undefined,
			[],
			[],
		]);
		for (const outcome of outcomes.slice(0, 3)) {
			if (!outcome.ok) throw new Error(outcome.message);
			expect(declarator_init(outcome.ast)).toMatchObject({
				type: 'CallExpression',
				arguments: [{ type: 'SpreadElement', argument: { type: 'AssignmentExpression' } }],
			});
		}
		// A parenthesized pattern isn't a parameter.
		// acorn's `Parenthesized pattern` (TS1005).
		expect(outcomes.slice(3)).toEqual([
			thrown('TS1005', 19),
			thrown('TS1005', 19),
			thrown('TS1005', 19),
		]);
	});

	it('records no error where TypeScript reports none', async () => {
		const sources = [
			// A rest parameter may have a trailing comma in an ambient context.
			'declare function f(...a: number[],): void;',
			'declare function g(...a: number[],\n\t// last\n): void;',
			'declare const v: string;',
			'for (const x of y) {}',
			'class A {\n\t#x;\n\tm() {\n\t\treturn #x in this;\n\t}\n}',
			// `declare` and `global` as names: TypeScript reads `global` as a global
			// augmentation only before `{`.
			'let declare: any, global: any;\nexport function f() {\n\tdeclare global;\n}',
			'let declare: any, global: any;\n{\n\tdeclare global\n}',
			'let declare: any, global: any;\nexport function App() @{\n\tdeclare global;\n\t<b />\n}',
			// A declarator on the line after `const`.
			'const\n\t[a] = b;',
			// An overload signature may have an optional binding pattern.
			'function f({ a }?: { a: number }): void;\nfunction f(options?: { a: number }) {}',
			'namespace N {\n\texport const a = 1;\n}',
			// Decorators on a class, and on a parameter (TS1206 only without
			// `experimentalDecorators`), which the parser can't know.
			'@dec export class A {}',
			'export @dec abstract class A {}',
			'@dec declare class A {}',
			'const A = @dec class {};',
			'class A {\n\tconstructor(@dec private x: number) {}\n\tm(@dec y: number) {}\n}',
			// Parameter properties and parameters named after modifiers.
			'class A {\n\tconstructor(public x: number, readonly: number, ...rest: number[]) {}\n}',
			'function f(readonly, override?: number) {}',
			// A declarator named `of`.
			'for (const of of x) {}',
			'for (var of = 1; ; ) {}',
			// Names and expressions that start with a modifier's name.
			'const f = (readonly, override = 1, public$: number) => readonly;',
			'const g = (a, readonly [b]);',
			'const h = async (readonly) => readonly;',
			'f(readonly, readonly[0], override * 2);',
			'type P = (readonly [string]) | (readonly string[]);',
			'type Q = (readonly: number) => void;',
			// A parameter property with a default that isn't a pattern.
			'class A {\n\tconstructor(public x = 1, readonly y: number[] = []) {}\n}',
			// A default before a rest element, and a spread of an assignment.
			'const [a = 1, ...b] = c;',
			'f(...a = 1, ...(b = 2));',
			// A private method without a body declares its name (#883).
			'declare class A {\n\t#m(): void;\n\tget #a(): number;\n\tset #a(v: number);\n\tstatic #s(): void;\n}',
			'class B {\n\t#m(): void;\n\t#m(a?: number) {}\n\tn() {\n\t\treturn this.#m();\n\t}\n}',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) => collect_modes.map((options) => ({ source, options }))),
		);

		expect(outcomes).toEqual(
			sources.flatMap(() => collect_modes.map(() => ({ ok: true, errors: [] }))),
		);
		// A strict parse too, where acorn's private-name checks are on.
		const private_methods = sources.slice(-2);
		expect(await parse_in_worker(private_methods.map((source) => ({ source })))).toEqual(
			private_methods.map(() => ({ ok: true, errors: undefined })),
		);
	});

	it("records TS1354 over `readonly`, as TypeScript's span is", async () => {
		const [outcome] = await parse_in_worker_with_ast([
			{ source: 'type A = readonly string;', options: collect_modes[0] },
		]);
		if (!outcome.ok) throw new Error(outcome.message);
		expect(outcome.errors).toEqual([
			{ code: TS_ERRORS.READONLY_TYPE_MODIFIER.code, pos: 9, end: 17 },
		]);
	});

	it('reads a static accessor or generator named `constructor` as a member', async () => {
		// TypeScript reads these as members, not constructors, so not TS1089: its
		// checker reports TS1341 or TS1368 at the name, from the emitted code.
		const sources = [
			'class A {\n\tstatic get constructor() {\n\t\treturn 1;\n\t}\n}',
			'class A {\n\tstatic set constructor(v) {}\n}',
			'class A {\n\tstatic *constructor() {}\n}',
			'class A {\n\tstatic async *constructor() {}\n}',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) =>
				[undefined, ...collect_modes].map((options) => ({ source, options })),
			),
		);

		expect(outcomes).toEqual(
			sources.flatMap(() => [
				{ ok: true, errors: undefined },
				...collect_modes.map(() => ({ ok: true, errors: [] })),
			]),
		);
	});

	it('records an empty declaration list with no width, right after its keyword', async () => {
		/** @type {Array<[source: string, keyword_end: number]>} */
		const cases = [
			['function f() {\n\tconst\n}', 21],
			['var /* none */;', 3],
			['const', 5],
		];
		const outcomes = await parse_in_worker_with_ast(
			cases.map(([source]) => ({ source, options: collect_modes[0] })),
		);

		expect(outcomes.map((outcome) => (outcome.ok ? outcome.errors : outcome.message))).toEqual(
			cases.map(([, keyword_end]) => [
				{
					code: TS_ERRORS.VARIABLE_DECLARATION_LIST_EMPTY.code,
					pos: keyword_end,
					end: keyword_end,
				},
			]),
		);
	});

	it('still throws a const pattern without an initializer', async () => {
		const outcomes = await parse_in_worker(
			[undefined, ...collect_modes].map((options) => ({ source: 'const { a };', options })),
		);

		expect(outcomes).toEqual(
			[undefined, ...collect_modes].map(() => thrown(TS_ERRORS.UNEXPECTED_TOKEN, 11)),
		);
	});
});

describe('JSX whitespace in template text', () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/**
	 * The children of the first `<div>` or fragment: each text by its value,
	 * each element by its tag.
	 *
	 * @param {unknown} ast
	 * @returns {string[]}
	 */
	function children(ast) {
		const container = find_first(
			ast,
			(node) =>
				node.type === 'JSXFragment' ||
				(node.type === 'JSXElement' &&
					/** @type {AST.TSRXJSXElement} */ (node).openingElement.name.type === 'JSXIdentifier' &&
					/** @type {{ name: string }} */ (
						/** @type {AST.TSRXJSXElement} */ (node).openingElement.name
					).name === 'div'),
		);
		return node_children(/** @type {AST.Node} */ (container)).map((child) =>
			child.type === 'JSXText'
				? child.value
				: child.type === 'JSXElement'
					? `<${/** @type {{ name: string }} */ (child.openingElement.name).name}>`
					: is_empty_container(child)
						? '{}'
						: child.type,
		);
	}

	/** @type {Array<[string, string, string[]]>} */
	const cases = [
		// The text after a closing tag starts at the tag, so a space there stays
		// in it whatever the closed element's body ends with (#442)
		[
			'a space after a closing tag whose body ends in a line break',
			'export function App() @{\n\t<div>\n\t\t<span>\n\t\t\t<b>1</b>\n\t\t</span> 2\n\t</div>\n}',
			['\n\t\t', '<span>', ' 2\n\t'],
		],
		[
			'the same in a fragment',
			'export function App() @{\n\t<>\n\t\t<span>\n\t\t\t<b>1</b>\n\t\t</span> 2\n\t</>\n}',
			['\n\t\t', '<span>', ' 2\n\t'],
		],
		// As after a self-closing tag, the text keeps the line break that JSX
		// trims as layout
		[
			'text on the line after a closing tag',
			'<div>\n\t<b>1</b>\n\ttwo\n</div>;',
			['\n\t', '<b>', '\n\ttwo\n'],
		],
		[
			'text on the line after a self-closing tag',
			'<div>\n\t<b />\n\ttwo\n</div>;',
			['\n\t', '<b>', '\n\ttwo\n'],
		],
		// A comment is an empty `{}` of its own, as `{/* c */}` is in TSX: the
		// text on each side of it follows JSX's whitespace rules on its own, so a
		// space on the comment's line renders, and the line break on its other
		// side is layout
		[
			'a block comment on the line after a closing tag',
			'<div>\n\t<b>t</b>\n\t/* c */ <i />\n</div>;',
			['\n\t', '<b>', '\n\t', '{}', ' ', '<i>', '\n'],
		],
		[
			'a block comment on the line after a self-closing tag',
			'<div>\n\t<b />\n\t/* c */ <i />\n</div>;',
			['\n\t', '<b>', '\n\t', '{}', ' ', '<i>', '\n'],
		],
		[
			'a line comment after a closing tag',
			'<div>\n\t<b>t</b> // c\n\t<i />\n</div>;',
			['\n\t', '<b>', ' ', '{}', '\n\t', '<i>', '\n'],
		],
		[
			'a block comment between children on one line',
			'<div><b>t</b> /* c */ <i /></div>;',
			['<b>', ' ', '{}', ' ', '<i>'],
		],
		// JSX whitespace is ASCII: a non-breaking space is text (#444)
		[
			'a non-breaking space at the start of a line',
			'<div>\n\t\u00a0<b>x</b>\n</div>;',
			['\n\t\u00a0', '<b>', '\n'],
		],
		[
			'a non-breaking space on its own line',
			'<div>\n\t<b>x</b>\n\t\u00a0\n</div>;',
			['\n\t', '<b>', '\n\t\u00a0\n'],
		],
		[
			'a non-breaking space between children',
			'<div><b>x</b>\u00a0<i /></div>;',
			['<b>', '\u00a0', '<i>'],
		],
		['a tab on its own line', '<div>\n\t<b>x</b>\n\t\t\n</div>;', ['\n\t', '<b>', '\n\t\t\n']],
		// An element in a `{…}` container reads its text as anywhere else (#612)
		[
			'a space after a closing tag in an element in a child container',
			'export function App() @{\n\t<main>\n\t\t{x && <div><b>1</b> 2</div>}\n\t</main>\n}',
			['<b>', ' 2'],
		],
		[
			'a space after a closing tag in an element in an attribute value',
			'export function App() @{\n\t<main slot={<div><b>1</b> 2</div>} />\n}',
			['<b>', ' 2'],
		],
		[
			'a space after a closing tag in an element in a container in TSX',
			'const a = <main>{x && <div><b>1</b> 2</div>}</main>;',
			['<b>', ' 2'],
		],
		[
			'a non-breaking space after a closing tag in an element in a container',
			'export function App() @{\n\t<main>\n\t\t{x && <div><b>1</b> 2</div>}\n\t</main>\n}',
			['<b>', ' 2'],
		],
		[
			'a space after a closing tag in an element in a directive body in a container',
			'export function App() @{\n\t<main>\n\t\t{x && <section>@if (y) { <div><b>1</b> 2</div> }</section>}\n\t</main>\n}',
			['<b>', ' 2'],
		],
		[
			'a space after a child container in an element in a directive body in a container',
			'export function App() @{\n\t<main>\n\t\t{x && <section>@if (y) { <div>{a} 2</div> }</section>}\n\t</main>\n}',
			['JSXExpressionContainer', ' 2'],
		],
		[
			'text after a closing tag, when the container goes on after the element',
			'export function App() @{\n\t<main>\n\t\t{x ? <div><b>1</b> 2</div> : <p />}\n\t</main>\n}',
			['<b>', ' 2'],
		],
		// So does an element in a `switch` case (#613)
		[
			'a space after an opening tag in an @switch case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@case 1: {\n\t\t\t\t<div> 1</div>\n\t\t\t}\n\t\t\t@case 2: {\n\t\t\t\t<p />\n\t\t\t}\n\t\t}\n\t</main>\n}',
			[' 1'],
		],
		[
			'a space after a closing tag in an @switch case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@case 1: {\n\t\t\t\t<div><b>3</b> 4</div>\n\t\t\t}\n\t\t}\n\t</main>\n}',
			['<b>', ' 4'],
		],
		[
			'a non-breaking space after a closing tag in an @switch case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@case 1: {\n\t\t\t\t<div><b>3</b> 4</div>\n\t\t\t}\n\t\t}\n\t</main>\n}',
			['<b>', ' 4'],
		],
		[
			'a non-breaking space after a nested closing tag in an @switch case',
			'export function App() @{\n\t@switch (x) {\n\t\t@case 1: {\n\t\t\t<div>\n\t\t\t\t<span>\n\t\t\t\t\t<b>1</b>\n\t\t\t\t</span> 2\n\t\t\t</div>\n\t\t}\n\t}\n}',
			['\n\t\t\t\t', '<span>', ' 2\n\t\t\t'],
		],
		[
			'text before a tag in an @switch case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@case 1: {\n\t\t\t\t<div>1<b /></div>\n\t\t\t}\n\t\t}\n\t</main>\n}',
			['1', '<b>'],
		],
		[
			'a space after a child container in an @default case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@default: {\n\t\t\t\t<div>{a} 1</div>\n\t\t\t}\n\t\t}\n\t</main>\n}',
			['JSXExpressionContainer', ' 1'],
		],
		[
			'text before a tag in a switch case',
			'function A() {\n\tswitch (x) {\n\t\tcase 1:\n\t\t\treturn <div> 1<b /></div>;\n\t}\n}',
			[' 1', '<b>'],
		],
		[
			'a space after a closing tag in a switch case in a container',
			'export function App() @{\n\t<main>\n\t\t{(() => {\n\t\t\tswitch (x) {\n\t\t\t\tcase 1:\n\t\t\t\t\treturn <div><b>1</b> 2</div>;\n\t\t\t}\n\t\t})()}\n\t</main>\n}',
			['<b>', ' 2'],
		],
		// So does an element in a setup statement, wherever the statement holds it (#636)
		[
			'text before a tag in an element in a setup statement',
			'export function App() @{\n\tconst a = <div>Hello<b /></div>;\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'a space after an opening tag in an element in a setup statement',
			'export function App() @{\n\tlet a = <div> 1</div>;\n\t<main>{a}</main>\n}',
			[' 1'],
		],
		[
			'a space after a closing tag in an element in a setup statement',
			'export function App() @{\n\tconst a = <div><b>1</b> 2</div>;\n\t<main>{a}</main>\n}',
			['<b>', ' 2'],
		],
		[
			'a non-breaking space after a closing tag in an element in a setup statement',
			'export function App() @{\n\tconst a = <div><b>1</b>\u00a02</div>;\n\t<main>{a}</main>\n}',
			['<b>', '\u00a02'],
		],
		[
			'a space after a child container in an element in a setup statement',
			'export function App() @{\n\tconst a = <div>{x} 2</div>;\n\t<main>{a}</main>\n}',
			['JSXExpressionContainer', ' 2'],
		],
		[
			'text before a tag in a function declared in a setup statement',
			'export function App() @{\n\tfunction f() {\n\t\treturn <div>Hello<b /></div>;\n\t}\n\t<main>{f()}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a return in a setup statement',
			'export function App() @{\n\tif (x) {\n\t\treturn <div>Hello<b /></div>;\n\t}\n\t<main />\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a call argument in a setup statement',
			'export function App() @{\n\tconst a = f(<div>Hello<b /></div>);\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an array in a setup statement',
			'export function App() @{\n\tconst a = [<div>Hello<b /></div>];\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an object in a setup statement',
			'export function App() @{\n\tconst a = { k: <div>Hello<b /></div> };\n\t<main>{a.k}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a conditional in a setup statement',
			'export function App() @{\n\tconst a = x ? <div>Hello<b /></div> : null;\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an arrow body in a setup statement',
			'export function App() @{\n\tconst a = () => <div>Hello<b /></div>;\n\t<main>{a()}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an @if in a setup statement',
			'export function App() @{\n\tconst a = @if (x) {\n\t\t<div>Hello<b /></div>\n\t};\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an @for in a setup statement',
			'export function App() @{\n\tconst a = @for (const i of xs) {\n\t\t<div>Hello<b /></div>\n\t};\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in an @switch in a setup statement',
			'export function App() @{\n\tconst a = @switch (x) {\n\t\t@case 1: {\n\t\t\t<div>Hello<b /></div>\n\t\t}\n\t};\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a setup statement of a @{ … } in a setup statement',
			'export function App() @{\n\tconst a = @{\n\t\tconst b = <div>Hello<b /></div>;\n\t\t<p>{b}</p>\n\t};\n\t<main>{a}</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a component declared in a setup statement',
			'export function App() @{\n\tfunction B() @{\n\t\t<div>Hello<b /></div>\n\t}\n\t<main><B /></main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a switch case in a setup statement',
			'export function App() @{\n\tswitch (y) {\n\t\tcase 1: {\n\t\t\tconst a = <div>Hello<b /></div>;\n\t\t}\n\t}\n\t<main />\n}',
			['Hello', '<b>'],
		],
		[
			'a space after a closing tag in an element in a container in a setup statement',
			'export function App() @{\n\tconst a = <p>{x && <div><b>1</b> 2</div>}</p>;\n\t<main>{a}</main>\n}',
			['<b>', ' 2'],
		],
		[
			'a space after a closing tag in an element in an attribute value in a setup statement',
			'export function App() @{\n\tconst a = <p slot={<div><b>1</b> 2</div>} />;\n\t<main>{a}</main>\n}',
			['<b>', ' 2'],
		],
		[
			'text before a tag in a setup statement of an @if body',
			'export function App() @{\n\t<main>\n\t\t@if (x) {\n\t\t\tconst a = <div>Hello<b /></div>;\n\t\t\t<p>{a}</p>\n\t\t}\n\t</main>\n}',
			['Hello', '<b>'],
		],
		[
			'text before a tag in a setup statement of a @{ … } child',
			'export function App() @{\n\t<main>\n\t\t@{\n\t\t\tconst a = <div>Hello<b /></div>;\n\t\t\t<p>{a}</p>\n\t\t}\n\t</main>\n}',
			['Hello', '<b>'],
		],
		[
			'a space after a closing tag in a setup statement of an @case',
			'export function App() @{\n\t<main>\n\t\t@switch (x) {\n\t\t\t@case 1: {\n\t\t\t\tconst a = <div><b>1</b> 2<i /></div>;\n\t\t\t\t<p>{a}</p>\n\t\t\t}\n\t\t}\n\t</main>\n}',
			['<b>', ' 2', '<i>'],
		],
		// An element in a directive header reads its text as anywhere else (#649)
		[
			'text before an element in an element in an @for header',
			'export const App = () => @for (const item of [<div>Hello<b /></div>]) { <>{item}</> };',
			['Hello', '<b>'],
		],
		[
			'text before an element in an element in an @for header inside an element',
			'export const App = () => <main>@for (const item of [<div>Hello<b /></div>]) { <>{item}</> }</main>;',
			['Hello', '<b>'],
		],
		[
			'a space after a closing tag in an element in an @for header inside an element',
			'export const App = () => <main>@for (const item of [<div><b>1</b> 2</div>]) { <>{item}</> }</main>;',
			['<b>', ' 2'],
		],
		[
			'text before an element in an element in an @if header inside an element',
			'export const App = () => <main>@if ([<div>Hello<b /></div>].length) { <p /> }</main>;',
			['Hello', '<b>'],
		],
		[
			'text before an element in an element in an @case test',
			'export const App = () => <main>@switch (x) { @case <div>Hello<b /></div>: { <p /> } }</main>;',
			['Hello', '<b>'],
		],
		[
			'a `/` and a `#` in an element in an @for header inside an element',
			'export const App = () => <main>@for (const item of [<div>5/2 #x<b /></div>]) { <>{item}</> }</main>;',
			['5/2 #x', '<b>'],
		],
		// The code after a self-closing element in a header stays the header's
		[
			'text after an @for whose header holds a self-closing element',
			'export const App = () => <div>@for (const item of [<b />]) { <>{item}</> } after</div>;',
			['JSXForExpression', ' after'],
		],
		[
			'text after an @if whose header holds a self-closing element',
			'export const App = () => <div>@if (<b /> != null) { <p /> } after</div>;',
			['JSXIfExpression', ' after'],
		],
		// A spread attribute's argument stays code
		[
			'text in an element with a spread attribute',
			'export function App() @{\n\t<main>\n\t\t<div {...{ a: b ? c : d, e: <i>1</i> }}> 3</div>\n\t</main>\n}',
			[' 3'],
		],
	];

	it.each(cases)('reads %s like JSX', async (_label, source, expected) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors ?? [], label).toEqual([]);
			expect(children(outcome.ast), label).toEqual(expected);
		}
	});

	it('reads `<T,>` between children as a tag, as TypeScript does, and reports its `,`', async () => {
		// Only where an expression can start does `<T,>` start a generic arrow
		// function (#183), so its `<` never leaves the text of `<b>` reading nothing
		const source = 'const f = <b><T,>() => 1;';
		const outcomes = await parse_in_worker(modes.map((options) => ({ source, options })));

		for (const outcome of outcomes) {
			expect(outcome).toEqual(thrown(TS_ERRORS.UNEXPECTED_TOKEN, 15));
		}
	});

	it('reads the token after a self-closing tag with a space before its `>` as code', async () => {
		const sources = [
			'const a = <div / >;\nconst b = 1;',
			'export function App() @{\n\tconst a = <b / >;\n\tconst c = 1;\n\t<main>{a}</main>\n}',
		];
		const inputs = sources.flatMap((source) => modes.map((options) => ({ source, options })));
		const outcomes = await parse_in_worker(inputs);

		expect(outcomes).toEqual(inputs.map(({ options }) => ({ ok: true, errors: options && [] })));
	});
});

describe('syntax errors in an element that is a value', () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	// acorn-typescript first parses a value that starts with `<` as an element,
	// in an attempt that is undone when it fails. A syntax error in the element
	// still reports as that error, where TypeScript reports it (#638).
	/** @type {Array<[label: string, source: string, error: [ErrorKind, at: string]]>} */
	const cases = [
		[
			'a closing tag without its `>`',
			'const el = <div>x</div;',
			[TS_ERRORS.TOKEN_EXPECTED, '1:22'],
		],
		['the same in parentheses', 'const el = (<div>x</div);', [TS_ERRORS.TOKEN_EXPECTED, '1:23']],
		[
			'the same at the end of the input',
			'const a = cond ? <span>a</span',
			[TS_ERRORS.TOKEN_EXPECTED, '1:30'],
		],
		[
			'the same in a default export',
			'export default <div>B</div',
			[TS_ERRORS.TOKEN_EXPECTED, '1:26'],
		],
		['a self-closing tag without its `>`', 'const el = <div/;', [TS_ERRORS.TOKEN_EXPECTED, '1:16']],
		[
			'a closing tag without its `>` in a setup statement',
			'export function App() @{\n\tconst a = <div><b>1</b</div>;\n\t<p>{a}</p>\n}',
			[TS_ERRORS.TOKEN_EXPECTED, '2:23'],
		],
		// A closing tag where an element starts is reported at its `<`, where
		// TypeScript expects an expression (#653)
		['a closing tag as an argument', 'x = import(</>);', [TS_ERRORS.UNEXPECTED_TOKEN, '1:11']],
		['a closing tag as an index', 'x = a[(</>)];', [TS_ERRORS.UNEXPECTED_TOKEN, '1:7']],
		['a closing tag as an operand', 'x = -(< />);', [TS_ERRORS.UNEXPECTED_TOKEN, '1:6']],
		[
			'a closing tag after yield',
			'function* g() {\n\tyield </>;\n}',
			[TS_ERRORS.UNEXPECTED_TOKEN, '2:7'],
		],
		['a closing tag in parentheses', 'x = (</>);', [TS_ERRORS.UNEXPECTED_TOKEN, '1:5']],
		['a closing tag where a statement starts', 'a;\n</div>', [TS_ERRORS.UNEXPECTED_TOKEN, '2:0']],
		// `<T,>` between children is a tag, as in TypeScript (#183)
		[
			'a type parameter list as a child in a setup statement',
			'export function App() @{\n\tconst f = <b><T,>() => 1;\n\t<main />\n}',
			[TS_ERRORS.UNEXPECTED_TOKEN, '2:16'],
		],
	];

	it.each(cases)('reports %s as a syntax error', async (_label, source, [error, at]) => {
		const outcomes = await parse_in_worker(modes.map((options) => ({ source, options })));

		for (const outcome of outcomes) {
			expect(outcome.ok ? 'parsed' : [outcome.code, line_column(source, outcome.pos)]).toEqual([
				code_of(error),
				at,
			]);
		}
	});
});

/**
 * The comments attached in `node`, by their values.
 *
 * @param {unknown} node
 * @returns {string[]}
 */
function comments_in(node) {
	/** @type {string[]} */
	const values = [];
	JSON.stringify(node, (key, value) => {
		if (
			(key === 'leadingComments' || key === 'trailingComments' || key === 'innerComments') &&
			Array.isArray(value)
		) {
			values.push(...value.map((/** @type {{ value: string }} */ comment) => comment.value));
		}
		return value;
	});
	return values;
}

/**
 * Whether a child is an empty `{}`, such as the one the parser gives each
 * comment between children.
 * @param {AST.Node} child
 */
function is_empty_container(child) {
	return child.type === 'JSXExpressionContainer' && child.expression.type === 'JSXEmptyExpression';
}

/**
 * The children of `node`: each text by its value, each element by its tag and
 * children, an empty `{}` as `{}`, and anything else by its type.
 *
 * @param {AST.Node} node
 * @returns {unknown[]}
 */
function read_children(node) {
	return node_children(node).map((child) =>
		child.type === 'JSXText'
			? child.value
			: child.type === 'JSXElement'
				? {
						[/** @type {{ name: string }} */ (child.openingElement.name).name]:
							read_children(child),
					}
				: is_empty_container(child)
					? '{}'
					: child.type,
	);
}

describe('an element as an attribute value without braces (#654)', () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/**
	 * The value of the `attr` attribute.
	 *
	 * @param {unknown} ast
	 * @returns {AST.Node}
	 */
	function attr_value(ast) {
		const attribute = /** @type {ESTreeJSX.JSXAttribute} */ (
			find_first(
				ast,
				(node) =>
					node.type === 'JSXAttribute' &&
					/** @type {ESTreeJSX.JSXAttribute} */ (node).name.name === 'attr',
			)
		);
		return /** @type {AST.Node} */ (/** @type {unknown} */ (attribute.value));
	}

	// acorn-typescript's JSX parser read the element, taking each text token as
	// a child. Its text was read as a template's, which ends at a comment, so
	// the parser read the same empty text there until memory ran out. The
	// element is template markup now, as in a braced value (#656), so a comment
	// is a comment, in an empty `{}` of its own.
	/** @type {Array<[string, string, unknown[], string[]]>} */
	const cases = [
		['a block comment', 'const el = <div attr=<b>/* c */</b> />;', ['{}'], [' c ']],
		[
			'a block comment after text',
			'const el = <div attr=<b>a /* c */ b</b> />;',
			['a ', '{}', ' b'],
			[' c '],
		],
		['a line comment', 'const el = <div attr=<b>// c\n</b> />;', ['{}', '\n'], [' c']],
		[
			'a line comment after a space',
			'const el = <div attr=<b> // c\n</b> />;',
			[' ', '{}', '\n'],
			[' c'],
		],
		[
			'a line comment on its own line',
			'const el = <div attr=<b>\n// c\n</b> />;',
			['\n', '{}', '\n'],
			[' c'],
		],
		['a comment in a fragment', 'const el = <div attr=<>/* c */</> />;', ['{}'], [' c ']],
		[
			'a comment in a nested element',
			'const el = <div attr=<b>a<i>/* c */</i></b> />;',
			['a', { i: ['{}'] }],
			[' c '],
		],
		[
			'a comment in an element in a template',
			'export function App() @{\n\t<main>\n\t\t<div attr=<b>/* c */</b> />\n\t</main>\n}',
			['{}'],
			[' c '],
		],
		[
			'a comment in an element in a setup statement',
			'export function App() @{\n\tconst el = <div attr=<b>/* c */</b> />;\n\t<main>{el}</main>\n}',
			['{}'],
			[' c '],
		],
		[
			'a comment in an element in a function',
			'function App() {\n\treturn <div attr=<b>// c\n</b> />;\n}',
			['{}', '\n'],
			[' c'],
		],
		['an @if', 'const el = <div attr=<b>@if (x) { <i /> }</b> />;', ['JSXIfExpression'], []],
		// The other children read as they did
		['text', 'const el = <div attr=<b>text</b> />;', ['text'], []],
		['an element', 'const el = <div attr=<b><i /></b> />;', [{ i: [] }], []],
		['a container', 'const el = <div attr=<b>{x}</b> />;', ['JSXExpressionContainer'], []],
	];

	it.each(cases)('reads %s', async (_label, source, children, comments) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors ?? [], label).toEqual([]);
			expect(read_children(attr_value(outcome.ast)), label).toEqual(children);
			expect(comments_in(attr_value(outcome.ast)), label).toEqual(comments);
		}
	});

	it('reports a closing tag that does not match it as in a braced value', async () => {
		const sources = [
			'const el = <div attr= <b>// c\n"foo">text</div>;',
			'const el = <div attr={<b>// c\n"foo">text</div>};',
		];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) => modes.map((options) => ({ source, options }))),
		);

		// Both at the `</div>` (2:10)
		const pos = sources[0].indexOf('</div>');
		expect(outcomes).toEqual(
			sources.flatMap(() => [
				thrown(TSRX_ERRORS.MISMATCHED_CLOSING_TAG, pos),
				thrown(TSRX_ERRORS.UNEXPECTED_CLOSING_TAG, pos),
				thrown(TSRX_ERRORS.UNEXPECTED_CLOSING_TAG, pos),
			]),
		);
	});

	// An element in a dynamic tag name is reported (#737), but collecting still
	// parses it, with acorn-typescript's JSX parser (see `jsx_parseElement`),
	// where a comment is text
	it('reads a comment in an element in a reported dynamic tag name as text', async () => {
		const source = 'const el = <{c ? <b>/* c */</b> : "div"} />;';
		const [strict, ...collected] = await parse_in_worker_with_ast(
			modes.map((options) => ({ source, options })),
		);

		expect(strict).toEqual(thrown(TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION, 13));
		for (const outcome of collected) {
			if (!outcome.ok) throw new Error(outcome.message);
			expect(outcome.errors?.map(({ code }) => code)).toEqual([
				TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code,
			]);
			const b = /** @type {AST.Node} */ (
				find_first(
					outcome.ast,
					(node) =>
						node.type === 'JSXElement' &&
						/** @type {{ name: string }} */ (
							/** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name
						).name === 'b',
				)
			);
			expect(read_children(b)).toEqual(['/* c */']);
		}
	});
});

describe("an element in a spread attribute's argument (#656)", () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/**
	 * The element `<i>`.
	 *
	 * @param {unknown} ast
	 * @returns {AST.Node}
	 */
	function element_i(ast) {
		return /** @type {AST.Node} */ (
			find_first(
				ast,
				(node) =>
					node.type === 'JSXElement' &&
					/** @type {{ name?: string }} */ (
						/** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name
					).name === 'i',
			)
		);
	}

	// acorn-typescript's JSX parser read the element as plain JSX: a comment was
	// text, and `@if` was text and a container. It is template markup, as in a
	// braced value.
	/** @type {Array<[string, string, unknown[], string[]]>} */
	const cases = [
		[
			'a comment in an object',
			'export function App() @{\n\t<div {...{ k: <i><b /> /* c */ 2</i> }} />\n}',
			[{ b: [] }, ' ', '{}', ' 2'],
			[' c '],
		],
		[
			'an @if in an object',
			'export function App() @{\n\t<div {...{ k: <i>@if (x) { <b /> }</i> }} />\n}',
			['JSXIfExpression'],
			[],
		],
		[
			'a comment in a conditional',
			'export function App() @{\n\t<main>\n\t\t<div {...(c ? <i><b /> /* c */ 2</i> : null)}>t</div>\n\t</main>\n}',
			[{ b: [] }, ' ', '{}', ' 2'],
			[' c '],
		],
		[
			'an @for in a setup statement',
			'export function App() @{\n\tconst a = <div {...{ k: <i>@for (const y of ys) { <b>{y}</b> }</i>, j: 1 }} />;\n\t<main>{a}</main>\n}',
			['JSXForExpression'],
			[],
		],
		[
			'a line comment in a function',
			'function App() {\n\treturn <div {...{ k: <i><b />\n\t\t// c\n\t\ttwo</i> }} />;\n}',
			[{ b: [] }, '\n\t\t', '{}', '\n\t\ttwo'],
			[' c'],
		],
		[
			'text in an array',
			'function App() {\n\treturn <div {...[<i>  a  <b />  </i>]}>t</div>;\n}',
			['  a  ', { b: [] }, '  '],
			[],
		],
		[
			'an @switch in an arrow',
			'const a = <div {...{ r: () => <i>@switch (x) { @case 1: { <b /> } }</i> }} />;',
			['JSXSwitchExpression'],
			[],
		],
		[
			'a code block',
			'export function App() @{\n\t<main>\n\t\t<div {...{ k: <i>@{ const y = 1; <b>{y}</b> }</i> }}>t</div>\n\t</main>\n}',
			['JSXCodeBlock'],
			[],
		],
		[
			'an @try in a container',
			'export function App() @{\n\t<main>\n\t\t{x && <div {...{ k: <i>@try { <b /> } @catch (e) { <u /> }</i> }} />}\n\t</main>\n}',
			['JSXTryExpression'],
			[],
		],
	];

	it.each(cases)('reads %s', async (_label, source, children, comments) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors ?? [], label).toEqual([]);
			const i = element_i(outcome.ast);
			expect(i.metadata?.native_tsrx, label).toBe(true);
			expect(read_children(i), label).toEqual(children);
			expect(comments_in(i), label).toEqual(comments);
		}
	});

	/**
	 * A node without its locations and metadata.
	 * @param {unknown} node
	 */
	function without_locations(node) {
		return JSON.parse(
			JSON.stringify(node, (key, value) =>
				key === 'start' || key === 'end' || key === 'loc' || key === 'range' || key === 'metadata'
					? undefined
					: value,
			),
		);
	}

	// Each spread, and an attribute value without braces, against the same
	// expression in a braced value
	/** @type {Array<[string, (element: string) => string, (element: string) => string]>} */
	const forms = [
		['an object', (x) => `{...{ k: ${x} }}`, (x) => `k={{ k: ${x} }}`],
		['a conditional', (x) => `{...(c ? ${x} : null)}`, (x) => `k={(c ? ${x} : null)}`],
		['an array', (x) => `{...[${x}]}`, (x) => `k={[${x}]}`],
		['an object with more', (x) => `{...{ k: ${x}, j: 1 }}`, (x) => `k={{ k: ${x}, j: 1 }}`],
		['an arrow', (x) => `{...{ r: () => ${x} }}`, (x) => `k={{ r: () => ${x} }}`],
		['an attribute value without braces', (x) => `k=${x}`, (x) => `k={${x}}`],
	];
	const contents = [
		'<b>t</b> /* c */ <u />',
		'<b>t</b>\n\t\t// c\n\t\ttwo',
		'@if (x) { <b /> } @else { <u /> } 2',
		'@switch (x) { @case 1: { <b /> } }',
		'{x} /* c */ {y}',
		'<b k=<u>n /* c */</u> {...{ j: <u>@if (y) { <s /> }</u> }} />',
	];
	/** @type {Array<(host: string) => string>} */
	const places = [
		(host) => `const a = ${host};`,
		(host) => `export function App() @{\n\t<main>\n\t\t${host}\n\t</main>\n}`,
		(host) => `export function App() @{\n\tconst a = ${host};\n\t<main>{a}</main>\n}`,
		(host) => `export function App() @{\n\t<main>\n\t\t{x && ${host}}\n\t</main>\n}`,
	];
	const ends = [' />', '>t</p>', ' j="1" {...y}>t</p>'];

	it.each(forms)(
		'reads an element in %s like one in a braced value',
		async (_label, form, braced) => {
			const pairs = contents.flatMap((content) =>
				places.flatMap((place) =>
					ends.map((end) => [
						place(`<p ${form(`<i>${content}</i>`)}${end}`),
						place(`<p ${braced(`<i>${content}</i>`)}${end}`),
					]),
				),
			);
			const outcomes = await parse_in_worker_with_ast(
				pairs.flatMap((pair) =>
					pair.flatMap((source) => modes.map((options) => ({ source, options }))),
				),
			);

			for (const [index, [source]] of pairs.entries()) {
				for (const [mode_index, options] of modes.entries()) {
					const outcome = outcomes[index * 2 * modes.length + mode_index];
					const reference = outcomes[(index * 2 + 1) * modes.length + mode_index];
					const label = `${JSON.stringify(source)} with ${JSON.stringify(options)}`;
					if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
					if (!reference.ok) throw new Error(`the braced value of ${label} threw`);
					expect(outcome.errors ?? [], label).toEqual([]);
					const [i, reference_i] = [outcome, reference].map(({ ast }) => element_i(ast));
					expect(i.metadata?.native_tsrx, label).toBe(true);
					expect(without_locations(i), label).toEqual(without_locations(reference_i));
					const [p, reference_p] = [outcome, reference].map(({ ast }) =>
						read_children(
							/** @type {AST.Node} */ (
								find_first(
									ast,
									(node) =>
										node.type === 'JSXElement' &&
										/** @type {{ name?: string }} */ (
											/** @type {ESTreeJSX.JSXElement} */ (node).openingElement.name
										).name === 'p',
								)
							),
						),
					);
					expect(p, label).toEqual(reference_p);
				}
			}
		},
	);
});

describe('a `/` in the opening tag of an element in a template (#655)', () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/**
	 * A node without its locations.
	 * @param {unknown} node
	 */
	function without_locations(node) {
		return JSON.parse(
			JSON.stringify(node, (key, value) =>
				key === 'start' || key === 'end' || key === 'loc' || key === 'range' || key === 'metadata'
					? undefined
					: value,
			),
		);
	}

	// While an opening tag is read, its element isn't on the path yet, so the
	// rule that reads a `/` or `#` in a template's text as text took the tag's
	// `/` and a spread argument's for text.
	/** @type {Array<[string, string, string]>} */
	const self_closing = [
		[
			'a space before the `>`',
			'export function App() @{\n\t<main>\n\t\t<div / >\n\t</main>\n}',
			'export function App() @{\n\t<main>\n\t\t<div />\n\t</main>\n}',
		],
		[
			'a line break before the `>`',
			'export function App() @{\n\t<main>\n\t\t<div a="1" /\n\t\t>\n\t</main>\n}',
			'export function App() @{\n\t<main>\n\t\t<div a="1" />\n\t</main>\n}',
		],
		[
			'a comment before the `/`',
			'export function App() @{\n\t<main>\n\t\t<div /* c */ / >\n\t</main>\n}',
			'export function App() @{\n\t<main>\n\t\t<div /* c */ />\n\t</main>\n}',
		],
		[
			'text after the tag',
			'export function App() @{\n\t<main><div / >/path #tag</main>\n}',
			'export function App() @{\n\t<main><div />/path #tag</main>\n}',
		],
		[
			'an element in a function',
			'function App() {\n\treturn <main><div {...a} / ></main>;\n}',
			'function App() {\n\treturn <main><div {...a} /></main>;\n}',
		],
		[
			'an element in a setup statement',
			'export function App() @{\n\tconst el = <main><div / ></main>;\n\t<p>{el}</p>\n}',
			'export function App() @{\n\tconst el = <main><div /></main>;\n\t<p>{el}</p>\n}',
		],
		[
			'an element in an attribute value',
			'export function App() @{\n\t<main>\n\t\t<div a=<b / > />\n\t</main>\n}',
			'export function App() @{\n\t<main>\n\t\t<div a=<b /> />\n\t</main>\n}',
		],
	];

	it.each(self_closing)(
		'reads a self-closing tag with %s like one without',
		async (_label, source, valid) => {
			const outcomes = await parse_in_worker_with_ast(
				[source, valid].flatMap((input) => modes.map((options) => ({ source: input, options }))),
			);

			for (const [index, options] of modes.entries()) {
				const outcome = outcomes[index];
				const valid_outcome = outcomes[modes.length + index];
				const label = `${JSON.stringify(source)} with ${JSON.stringify(options)}`;
				if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
				if (!valid_outcome.ok) throw new Error(`${JSON.stringify(valid)} threw`);
				expect(outcome.errors ?? [], label).toEqual([]);
				expect(without_locations(outcome.ast), label).toEqual(without_locations(valid_outcome.ast));
			}
		},
	);

	/** @type {Array<[string, string, object]>} */
	const spread_arguments = [
		[
			'a division',
			'export function App() @{\n\t<main>\n\t\t<div {...{ a: b / 2 }} />\n\t</main>\n}',
			{
				type: 'ObjectExpression',
				properties: [{ value: { type: 'BinaryExpression', operator: '/' } }],
			},
		],
		[
			'a division in an element in a function',
			'function App() {\n\treturn <main><div {...[b / 2]} /></main>;\n}',
			{ type: 'ArrayExpression', elements: [{ type: 'BinaryExpression', operator: '/' }] },
		],
		[
			'a division in a setup statement',
			'export function App() @{\n\tconst el = <main><div {...[b / 2]} /></main>;\n\t<p>{el}</p>\n}',
			{ type: 'ArrayExpression', elements: [{ type: 'BinaryExpression', operator: '/' }] },
		],
		[
			'a regular expression',
			'export function App() @{\n\t<main>\n\t\t<div {...{ a: /re/.test(s) }} />\n\t</main>\n}',
			{ type: 'ObjectExpression', properties: [{ value: { type: 'CallExpression' } }] },
		],
		[
			'a private name',
			'class C {\n\t#p = {};\n\trender() @{\n\t\t<main>\n\t\t\t<div {...this.#p} />\n\t\t</main>\n\t}\n}',
			{ type: 'MemberExpression', property: { type: 'PrivateIdentifier', name: 'p' } },
		],
	];

	it.each(spread_arguments)(
		"reads %s in a spread attribute's argument as code",
		async (_label, source, argument) => {
			const outcomes = await parse_in_worker_with_ast(
				modes.map((options) => ({ source, options })),
			);

			for (const [index, outcome] of outcomes.entries()) {
				const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
				if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
				expect(outcome.errors ?? [], label).toEqual([]);
				const spread = /** @type {ESTreeJSX.JSXSpreadAttribute} */ (
					find_first(outcome.ast, (node) => node.type === 'JSXSpreadAttribute')
				);
				expect(spread.argument, label).toMatchObject(argument);
			}
		},
	);

	it('still reads a `/` and a `#` that start a child as text', async () => {
		const source = 'export function App() @{\n\t<main><div>/path #tag</div> / 2</main>\n}';
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const outcome of outcomes) {
			if (!outcome.ok) throw new Error(outcome.message);
			const main = /** @type {ESTreeJSX.JSXElement} */ (
				find_first(outcome.ast, (node) => node.type === 'JSXElement')
			);
			expect(
				node_children(/** @type {AST.Node} */ (/** @type {unknown} */ (main))).map((child) =>
					child.type === 'JSXText'
						? child.value
						: node_children(child).map((c) => c.type === 'JSXText' && c.value),
				),
			).toEqual([['/path #tag'], ' / 2']);
		}
	});
});

describe('the text of an element in a template', () => {
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/**
	 * The children of the first element named `name`: each text by its `raw` or
	 * `value`, each element by its tag, anything else by its type.
	 *
	 * @param {unknown} ast
	 * @param {string} name
	 * @param {'raw' | 'value'} [form]
	 * @returns {string[]}
	 */
	function children(ast, name, form = 'raw') {
		const element = find_first(
			ast,
			(node) =>
				node.type === 'JSXElement' &&
				/** @type {{ name?: string }} */ (
					/** @type {AST.TSRXJSXElement} */ (node).openingElement.name
				).name === name,
		);
		if (!element) throw new Error(`No <${name}>`);
		return node_children(element).map((child) =>
			child.type === 'JSXText'
				? child[form]
				: child.type === 'JSXElement'
					? `<${/** @type {{ name: string }} */ (child.openingElement.name).name}>`
					: is_empty_container(child)
						? '{}'
						: child.type,
		);
	}

	/**
	 * @param {string} body
	 */
	const component = (body) => `export function App() @{
	<main>${body}</main>
}`;

	// In a template a `>` is text. In an element in a `{…}` container, the `>`
	// right after a tag was read as code, dropping the text before it, and
	// after a child container it failed (#694).
	/** @type {Array<[string, string, string[], string?]>} */
	const greater_than = [
		['in a container', component('{c && <b>a > b</b>}'), ['a > b']],
		['first in a container', component('{c && <b>> b</b>}'), ['> b']],
		['in an arrow in a container', component('{c && <b>a => b</b>}'), ['a => b']],
		['in operators in a container', component('{c && <b>a >= b >> c</b>}'), ['a >= b >> c']],
		['after a tag in a container', component('{c && <b><i />a > b</b>}'), ['<i>', 'a > b']],
		[
			'after a child container in a container',
			component('{c && <b>{y} a > b</b>}'),
			['JSXExpressionContainer', ' a > b'],
		],
		[
			'on its own line in a container',
			component(`{c && <b>
		a > b
	</b>}`),
			[
				`
		a > b
	`,
			],
		],
		[
			'after type arguments in a container',
			component('{c && <List<string>>a > b</List>}'),
			['a > b'],
			'List',
		],
		['in an attribute value', component('<div title={<b>a > b</b>} />'), ['a > b']],
		[
			'in an @if body in a container',
			component('{c && <p>@if (d) { <b>a > b</b> }</p>}'),
			['a > b'],
		],
		[
			'in a container in a function',
			`function App() {
	return <main>{c && <b>a > b</b>}</main>;
}`,
			['a > b'],
		],
		// Template text since #656
		[
			"in a spread attribute's argument",
			`export function App() @{
	<div {...{ title: <b>a > b</b> }} />
}`,
			['a > b'],
		],
		['first in an unbraced attribute value', component('<div title=<b>> b</b> />'), ['> b']],
		[
			'in an unbraced attribute value in a container',
			component('{c && <div title=<b>a > b</b> />}'),
			['a > b'],
		],
		// It was text here before
		['in a template', component('<b>a > b</b>'), ['a > b']],
		['after a tag in a template', component('<b><i />a > b</b>'), ['<i>', 'a > b']],
	];

	it.each(greater_than)('reads a `>` %s as text', async (_label, source, expected, name = 'b') => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors ?? [], label).toEqual([]);
			expect(children(outcome.ast, name), label).toEqual(expected);
		}
	});

	// Where the `>` is code, it stays code
	/** @type {Array<[string, string, string]>} */
	const code = [
		['a comparison in a container', component('{a > b ? <b /> : null}'), 'BinaryExpression'],
		[
			'a comparison in an element in a container',
			component('{c && <b>{a > b}</b>}'),
			'BinaryExpression',
		],
		[
			'a comparison in an attribute in a container',
			component('{c && <b title={a > b} />}'),
			'BinaryExpression',
		],
		[
			'an arrow in a container',
			component('{items.map((i) => <b>{i}</b>)}'),
			'ArrowFunctionExpression',
		],
	];

	it.each(code)('reads %s as code', async (_label, source, type) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(outcome.errors ?? [], label).toEqual([]);
			expect(
				find_first(outcome.ast, (node) => node.type === type),
				label,
			).toBeDefined();
		}
	});

	// A text's `raw` is the text as written, which the printers print, with its
	// character references, and its `value` is the text JSX reads, with them
	// decoded and each CRLF line break read as LF, as in every JSX parser (#710).
	// Printing `value` compiled `&#123;x&#125;` to the expression `{x}` (#693).
	// acorn-typescript's JSX parser reads an element in a dynamic tag name, which
	// is reported (#737) but parsed when collecting, and TSRX reads the others.
	/** @type {Array<[string, string, string[], string[]]>} */
	const references = [
		[
			'in an element in a reported dynamic tag name',
			`export function App() @{
	<{c ? <b>&#123;x&#125; &amp;lt; &gt;</b> : 'i'} />
}`,
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'across a line break in an element in a reported dynamic tag name',
			`export function App() @{
	<{c ? <b>&#123;x&#125;
&amp;lt;</b> : 'i'} />
}`.replaceAll('\n', '\r\n'),
			['&#123;x&#125;\r\n&amp;lt;'],
			['{x}\n&lt;'],
		],
		[
			"in a spread attribute's argument",
			`export function App() @{
	<div {...{ title: <b>&#123;x&#125; &amp;lt; &gt;</b> }} />
}`,
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'in an unbraced attribute value in a container',
			component('{c && <div title=<b>&#123;x&#125; &amp;lt; &gt;</b> />}'),
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'in a template',
			component('<b>&#123;x&#125; &amp;lt; &gt;</b>'),
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'across a line break in a template',
			component(`<b>&#123;x&#125;
&amp;lt;</b>`).replaceAll('\n', '\r\n'),
			['&#123;x&#125;\r\n&amp;lt;'],
			['{x}\n&lt;'],
		],
		[
			'around a comment in a template',
			component('<b>&amp;lt; /* c */ &gt;</b>'),
			['&amp;lt; ', '{}', ' &gt;'],
			['&lt; ', '{}', ' >'],
		],
		[
			'in an attribute value',
			component('<div title={<b>&#123;x&#125; &amp;lt; &gt;</b>} />'),
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'in the setup code of a template',
			`export function App() @{
	const b = <b>&#123;x&#125; &amp;lt; &gt;</b>;
	<main>{b}</main>
}`,
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'in a function',
			`export function App() {
	return <b>&#123;x&#125; &amp;lt; &gt;</b>;
}`,
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'at the top level',
			'export const b = <b>&#123;x&#125; &amp;lt; &gt;</b>;',
			['&#123;x&#125; &amp;lt; &gt;'],
			['{x} &lt; >'],
		],
		[
			'by name, in decimal and in hexadecimal',
			component('<b>&nbsp;&copy; &#128512; &#x1F600; &#X41;</b>'),
			['&nbsp;&copy; &#128512; &#x1F600; &#X41;'],
			[' © 😀 😀 A'],
		],
		// Like acorn-typescript's, which reads the same text in a dynamic tag name
		[
			'that are not character references',
			component('<b>&bogus; &amp &#xZZ; &#1114112; &#; & b &</b>'),
			['&bogus; &amp &#xZZ; &#1114112; &#; & b &'],
			['&bogus; &amp &#xZZ; &#1114112; &#; & b &'],
		],
	];

	it.each(references)(
		'keeps the character references %s in `raw` and decodes them in `value`',
		async (_label, source, raw, value) => {
			const outcomes = await parse_in_worker_with_ast(
				modes.map((options) => ({ source, options })),
			);

			const reported = source.includes('<{c ?');
			for (const [index, outcome] of outcomes.entries()) {
				const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
				if (reported && !modes[index]) {
					expect(outcome, label).toMatchObject({
						ok: false,
						code: TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code,
					});
					continue;
				}
				if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
				expect(
					(outcome.errors ?? []).map(({ code }) => code),
					label,
				).toEqual(reported ? [TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.code] : []);
				expect(children(outcome.ast, 'b'), label).toEqual(raw);
				expect(children(outcome.ast, 'b', 'value'), label).toEqual(value);
			}
		},
	);

	// A reference that ends past its text is text: the `;` after a comment or
	// an element is not the reference's
	it.each([
		['a comment', component('<b>&amp/* c */;</b>'), ['&amp', '{}', ';']],
		['an element', component('<b>&amp<i />;</b>'), ['&amp', '<i>', ';']],
	])('reads a reference cut off by %s as text', async (_label, source, texts) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(children(outcome.ast, 'b'), label).toEqual(texts);
			expect(children(outcome.ast, 'b', 'value'), label).toEqual(texts);
		}
	});

	// A comment between children is a comment, not text as in TSX, so it is in
	// neither form of the text, and doesn't print as text. It is an empty `{}`
	// of its own, as `{/* c */}` is in TSX, so it splits the text
	/** @type {Array<[string, string, string[]]>} */
	const comments = [
		['a block comment', component('<b>a /* c */ b</b>'), ['a ', '{}', ' b']],
		[
			'a block comment in a container',
			component('{c && <b>a /* c */ > b</b>}'),
			['a ', '{}', ' > b'],
		],
		[
			'a line comment',
			component(`<b>
		// c
		a
	</b>`),
			[
				'\n\t\t',
				'{}',
				`
		a
	`,
			],
		],
	];

	it.each(comments)('leaves %s out of the text', async (_label, source, texts) => {
		const outcomes = await parse_in_worker_with_ast(modes.map((options) => ({ source, options })));

		for (const [index, outcome] of outcomes.entries()) {
			const label = `${JSON.stringify(source)} with ${JSON.stringify(modes[index])}`;
			if (!outcome.ok) throw new Error(`${label} threw ${outcome.message}`);
			expect(children(outcome.ast, 'b'), label).toEqual(texts);
			expect(children(outcome.ast, 'b', 'value'), label).toEqual(texts);
		}
	});
});

describe('an at-sign construct after `export` (#607)', () => {
	/** @type {Array<ParseOptions | undefined>} */
	const modes = [undefined, { collect: true }, { loose: true }];

	// acorn-typescript takes every `@` after `export` for decorators, and the
	// construct was parsed as a statement whose `id` the parser then read.
	it('reports it like another token that starts no declaration, instead of crashing', async () => {
		/** @type {Array<[source: string, error: ErrorKind, at: string]>} */
		const cases = [
			['export @if (a) { <div /> };', TS_ERRORS.UNEXPECTED_TOKEN, '@'],
			['export @{ <div /> };', TS_ERRORS.UNEXPECTED_TOKEN, '@'],
			['export @for (const a of b) { <div /> }', TS_ERRORS.UNEXPECTED_TOKEN, '@'],
			['export @switch (a) { @case 1: { <div /> } }', TS_ERRORS.UNEXPECTED_TOKEN, '@'],
			['export @try { <div /> } @catch (e) { <b /> }', TS_ERRORS.UNEXPECTED_TOKEN, '@'],
		];
		const outcomes = await parse_in_worker(
			cases.flatMap(([source]) => modes.map((options) => ({ source, options }))),
		);
		expect(outcomes).toEqual(
			cases.flatMap(([source, error, at]) => modes.map(() => thrown(error, source.indexOf(at)))),
		);
		// `export declare` before no declaration, as TypeScript reports it: TS1128
		// at `export`, which a collecting parse records and reads on after, as
		// after `export foo;`.
		const skipped = ['export foo;', 'export declare @if (a) { <div /> }'];
		const recovered = await parse_in_worker(
			skipped.flatMap((source) => modes.map((options) => ({ source, options }))),
		);
		expect(recovered).toEqual(
			skipped.flatMap(() => [
				thrown(TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 0),
				{ ok: true, errors: ['TS1128'] },
				{ ok: true, errors: ['TS1128'] },
			]),
		);
	});

	it('still exports a decorated class, and a default at-sign construct', async () => {
		const sources = ['export @dec class A {}', 'export default @if (a) { <div /> };'];
		const outcomes = await parse_in_worker_with_ast(
			sources.flatMap((source) => modes.map((options) => ({ source, options }))),
		);
		expect(
			outcomes.map((outcome) => {
				if (!outcome.ok) return outcome.message;
				const [statement] = outcome.ast.body;
				return [
					...(outcome.errors ?? []).map((error) => error.code),
					/** @type {any} */ (statement).declaration.type,
				];
			}),
		).toEqual(
			[['ClassDeclaration'], ['JSXIfExpression']].flatMap((expected) => modes.map(() => expected)),
		);
	});
});

describe('`const` type parameters on an object method (#631)', () => {
	/** @type {Array<ParseOptions | undefined>} */
	const modes = [undefined, { collect: true }, { loose: true }];

	it('reads them like those of an async method, a class method, or a function', async () => {
		const sources = [
			'const o = { m<const T>(x: T) { return x; } };',
			'const o = { m<T, const U extends readonly unknown[]>(x: T, y: U) {} };',
			'const o = { m\n  <const T>(x: T) {} };',
			'const o = { async m<const T>(x: T) { return x; } };',
			'class A { m<const T>(x: T) { return x; } }',
		];
		const outcomes = await parse_in_worker_with_ast(
			sources.flatMap((source) => modes.map((options) => ({ source, options }))),
		);
		expect(
			outcomes.map((outcome) => {
				if (!outcome.ok) return outcome.message;
				const parameters = /** @type {any} */ (
					find_first(outcome.ast, (node) => node.type === 'TSTypeParameterDeclaration')
				).params;
				return [
					...(outcome.errors ?? []).map((error) => error.code),
					parameters.map((/** @type {any} */ parameter) => Boolean(parameter.const)),
				];
			}),
		).toEqual(
			[[[true]], [[false, true]], [[true]], [[true]], [[true]]].flatMap((expected) =>
				modes.map(() => expected),
			),
		);
	});

	it('still reports `in` and `out` there, as for a function', async () => {
		const source = 'const o = { m<in T>(x: T) {} };';
		const outcomes = await parse_in_worker(modes.map((options) => ({ source, options })));
		expect(outcomes).toEqual([
			thrown(UPSTREAM_ERRORS.VARIANCE_MODIFIER, 14),
			{ ok: true, errors: [UPSTREAM_ERRORS.VARIANCE_MODIFIER.code] },
			{ ok: true, errors: [UPSTREAM_ERRORS.VARIANCE_MODIFIER.code] },
		]);
	});
});

// A comment between children renders like `{/* … */}` in TSX, so the parser
// gives text with comments the children TSX has for it: the text between the
// comments, each piece exactly as written, and an empty `{}` for each comment,
// spanning it. A piece that is whitespace with a line break renders nothing,
// but is kept as text, as TSX parsers keep such text anywhere.
describe("TypeScript's syntax error where acorn reports another", () => {
	// Thrown in every mode, at TypeScript's position.
	const modes = [undefined, { collect: true, preserveParens: true }, { loose: true }];

	/** @param {Array<[source: string, error: ErrorKind, at: string]>} cases */
	async function expect_thrown(cases) {
		const outcomes = await parse_in_worker(
			cases.flatMap(([source]) => modes.map((options) => ({ source, options }))),
		);
		expect(outcomes).toEqual(
			cases.flatMap(([source, error, at]) => modes.map(() => thrown(error, source.indexOf(at)))),
		);
	}

	/**
	 * A token that starts no statement in a list, `at`: a strict parse throws
	 * `error` at it. A collecting one records it over the token and reads on
	 * from the next token, as TypeScript's parser does, with the module's
	 * statements `body` (an empty statement for the token).
	 * @param {Array<[source: string, error: ErrorKind, at: string, body: string[]]>} cases
	 */
	async function expect_skipped(cases) {
		const outcomes = await parse_in_worker_with_ast(
			cases.flatMap(([source]) => modes.map((options) => ({ source, options }))),
		);
		expect(
			outcomes.map((outcome) =>
				outcome.ok
					? { errors: outcome.errors, body: outcome.ast.body.map((node) => node.type) }
					: outcome,
			),
		).toEqual(
			cases.flatMap(([source, error, at, body]) => {
				const pos = source.indexOf(at);
				const recorded = { errors: [{ code: code_of(error), pos, end: pos + at.length }], body };
				return [thrown(error, pos), recorded, recorded];
			}),
		);
	}

	it('reports a missing `;`, or `,` in a declaration list (#1053)', async () => {
		await expect_thrown([
			['import "m" x;', TS_ERRORS.TOKEN_EXPECTED, 'x;'],
			['export * from "m" x;', TS_ERRORS.TOKEN_EXPECTED, 'x;'],
			['const a = 1;\nexport { a } x;', TS_ERRORS.TOKEN_EXPECTED, 'x;'],
			['x = 1 2;', TS_ERRORS.TOKEN_EXPECTED, '2;'],
			['f() g();', TS_ERRORS.TOKEN_EXPECTED, 'g('],
			['type T = string number;', TS_ERRORS.TOKEN_EXPECTED, 'number'],
			['debugger x;', TS_ERRORS.TOKEN_EXPECTED, 'x;'],
			['function f() {\n\treturn 1 2;\n}', TS_ERRORS.TOKEN_EXPECTED, '2;'],
			['this x;', TS_ERRORS.TOKEN_EXPECTED, 'x;'],
			['let a = 1 2;', TS_ERRORS.TOKEN_EXPECTED, '2;'],
			['var v = 1 + 2 3;', TS_ERRORS.TOKEN_EXPECTED, '3;'],
			['const q = 1, r = 2 s;', TS_ERRORS.TOKEN_EXPECTED, 's;'],
			// `=>` ends a declaration list too, and so does `in`.
			['const k = async(a)(b) => 1;', TS_ERRORS.TOKEN_EXPECTED, '=>'],
			['let a: T in x;', TS_ERRORS.TOKEN_EXPECTED, 'in x'],
		]);
		expect(() => parseModule('let a: T in x;', 'App.tsrx')).toThrow("';' expected.");
	});

	it('reports a modifier that starts no statement as TS1128', async () => {
		const expression = ['EmptyStatement', 'ExpressionStatement'];
		await expect_skipped([
			['accessor x;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'accessor', expression],
			['readonly x = 1;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'readonly', expression],
			['static accessor;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'static', expression],
			[
				'function f() {\n\tpublic x;\n}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'public',
				['FunctionDeclaration'],
			],
		]);
		// Before a line break or another token, it's a name.
		for (const source of ['accessor\nx;', 'accessor = 1;', 'readonly;']) {
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
		}
	});

	it('records a token that starts no statement when collecting, and reads on after it', async () => {
		await expect_skipped([
			// An export of a declared class that a decorator follows, which compiled
			// before TS1128 was reported for it: the editor keeps the file, and the
			// class after the name `declare`, as TypeScript reads them.
			[
				'export declare @dec class A {}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['EmptyStatement', 'ExpressionStatement', 'ClassDeclaration'],
			],
			[
				'{\n\texport declare @dec class A {}\n}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['BlockStatement'],
			],
			// At the end of the input, or of a block.
			['export', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export', ['EmptyStatement']],
			['{\n\texport\n}', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export', ['BlockStatement']],
			// The next token starts a statement: an element, or a regular expression.
			[
				'export <div />;',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['EmptyStatement', 'JSXElement', 'EmptyStatement'],
			],
			[
				'export /x/.test(a);',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['EmptyStatement', 'ExpressionStatement'],
			],
			// Written with an escape: TypeScript reports the escape at the same place,
			// so not at all.
			[
				'\\u0065xport foo;',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'\\u0065xport',
				['EmptyStatement', 'ExpressionStatement'],
			],
			// In a `case` clause, TypeScript reports TS1129 `Statement expected.`
			// there, and TS1128 in a block in it.
			[
				'switch (a) {\n\tcase 1:\n\t\texport foo;\n}',
				TS_ERRORS.STATEMENT_EXPECTED,
				'export',
				['SwitchStatement'],
			],
			[
				'switch (a) {\n\tdefault:\n\t\taccessor x;\n}',
				TS_ERRORS.STATEMENT_EXPECTED,
				'accessor',
				['SwitchStatement'],
			],
			[
				'switch (a) {\n\tcase 1: {\n\t\texport foo;\n\t}\n}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['SwitchStatement'],
			],
		]);
		expect(() => parseModule('switch (a) { case 1: export foo; }', 'App.tsrx')).toThrow(
			'Statement expected.',
		);
		// Each token that starts no statement gets its error, as in TypeScript.
		const outcomes = await parse_in_worker_with_ast(
			['export export foo;', 'export accessor x;'].map((source) => ({
				source,
				options: { collect: true },
			})),
		);
		expect(outcomes.map((outcome) => outcome.ok && outcome.errors)).toEqual([
			[
				{ code: 'TS1128', pos: 0, end: 6 },
				{ code: 'TS1128', pos: 7, end: 13 },
			],
			[
				{ code: 'TS1128', pos: 0, end: 6 },
				{ code: 'TS1128', pos: 7, end: 15 },
			],
		]);
	});

	it('records a token that starts no statement before the checker errors held around it', async () => {
		// TypeScript reports the syntax error first, or alone. It isn't held with
		// a misplaced namespace's or a method's checker errors, or dropped with a
		// signature's when the signature fails later.
		const outcomes = await parse_in_worker_with_ast(
			[
				'{namespace N{export foo;}}',
				'class A { m(public x) {export foo;} }',
				'type F = (x = () => { export foo; }) => ;',
				'for (let x = () => { export foo; } in y) {}',
				'try { export foo; } } catch {}',
				// In a generic arrow function that acorn-typescript then abandons, or
				// in the parameters of an async one whose body fails.
				'function f(x = <T,>() => { export foo;',
				'async <T,>(x = () => { export foo; }) => ;',
			].map((source) => ({ source, options: { collect: true } })),
		);
		expect(
			outcomes.map((outcome) =>
				outcome.ok
					? outcome.errors?.[0]
					: { code: outcome.code, pos: outcome.pos, end: undefined, ok: false },
			),
		).toEqual([
			{ code: 'TS1128', pos: 13, end: 19 },
			{ code: 'TS1128', pos: 23, end: 29 },
			// When the rest fails, the first is thrown.
			{ code: 'TS1128', pos: 22, end: undefined, ok: false },
			{ code: 'TS1128', pos: 21, end: undefined, ok: false },
			{ code: 'TS1128', pos: 6, end: undefined, ok: false },
			{ code: 'TS1128', pos: 27, end: undefined, ok: false },
			{ code: 'TS1128', pos: 23, end: undefined, ok: false },
		]);
		// Only this parse's: a list of errors from an earlier one isn't thrown.
		/** @type {CompileError[]} */
		const shared = [];
		expect(() =>
			parseModule('export foo; a b;', 'One.tsrx', { collect: true, errors: shared }),
		).toThrow(expect.objectContaining({ code: 'TS1128', pos: 0 }));
		expect(() => parseModule('const =', 'Two.tsrx', { collect: true, errors: shared })).toThrow(
			expect.objectContaining({ code: 'TS1012', pos: 6 }),
		);
		// The syntax errors held there come first, by position, as TypeScript
		// reports them: an escape in a JSX name (TS17021) too.
		const held = await parse_in_worker_with_ast(
			['{namespace N{let x = <A\\u0042 />; export foo;}}', '{namespace N{<Inn\\u0065r />;}}'].map(
				(source) => ({ source, options: { collect: true } }),
			),
		);
		expect(
			held.map((outcome) => outcome.ok && outcome.errors?.map(({ code, pos }) => `${code}@${pos}`)),
		).toEqual([
			['TS17021@22', 'TS1128@34', 'TS1235@1'],
			['TS17021@14', 'TS1235@1'],
		]);
		// And a strict parse throws the one held in a generic arrow function's
		// parameters before a syntax error in its body, which a collecting parse
		// recorded first, where it dropped it.
		const parameter = 'const f = async <T,>(x = <A\\u0062 />) => ;';
		expect(() => parseModule(parameter, 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS17021', pos: parameter.indexOf('A\\') }),
		);
	});

	it('keeps the error a strict parse throws where it reads ahead as a collecting one', () => {
		// A strict parse reads the input, or what follows, as a collecting one to
		// tell what it throws first (`#declaresFunctionLater`, `#asCollecting`):
		// there, a token that starts no statement still ends the read, as before.
		for (const [source, code, pos] of /** @type {const} */ ([
			['let x; let x; export foo; function x(){}', 'TS2451', 11],
			['const f = (public x = () => {export foo;})=>x;', 'TS1214', 11],
		])) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code, pos }),
			);
		}
	});

	it('leaves a token that starts no statement in a template out, as a `;`', async () => {
		const outcomes = await parse_in_worker_with_ast(
			['function A() @{ <div /> export }', 'function A() @{ export <div /> }'].map((source) => ({
				source,
				options: { collect: true },
			})),
		);
		expect(
			outcomes.map((outcome) => {
				if (!outcome.ok) return outcome;
				const body = /** @type {any} */ (outcome.ast.body[0]).body;
				return {
					errors: outcome.errors?.map((error) => error.code),
					render: body.render?.type,
					statements: body.body.length,
				};
			}),
		).toEqual([
			{ errors: ['TS1128'], render: 'JSXElement', statements: 0 },
			{ errors: ['TS1128'], render: 'JSXElement', statements: 0 },
		]);
	});

	it('keeps a checker error first before a token that starts no statement', () => {
		// A strict parse that throws a checker error finds the exports declared
		// twice before it with a collecting parse, which records TS1128 at
		// `export` and reads on. That's a syntax error still, after which the
		// exports don't come first, so it throws the checker error, as when the
		// collecting parse threw TS1128.
		const source =
			'export const a = 1;\nexport { a as b, a as b };\nlet x = 1;\nlet x = 2;\nexport foo;';
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			expect.objectContaining({
				code: TS_ERRORS.BLOCK_SCOPED_VARIABLE_REDECLARED.code,
				pos: source.lastIndexOf('x ='),
			}),
		);
	});

	it('reports `export`, `async` and `abstract` before no declaration as TypeScript does', async () => {
		// `export` starts no statement before what TypeScript reads no declaration
		// from: TS1128 at `export`, where acorn failed after it.
		const expression = ['EmptyStatement', 'ExpressionStatement'];
		await expect_skipped([
			['export foo;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export', expression],
			['export 1;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export', expression],
			['export\nfoo;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export', expression],
			[
				'export declare foo;',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['EmptyStatement', 'ExpressionStatement', 'ExpressionStatement'],
			],
			[
				'{\n\texport foo;\n}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['BlockStatement'],
			],
			[
				'namespace N {\n\texport foo;\n}',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['TSModuleDeclaration'],
			],
			// After `declare`, which is a name there with no error after it, the
			// next statement starts at the word.
			[
				'declare export foo;',
				TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED,
				'export',
				['ExpressionStatement', 'EmptyStatement', 'ExpressionStatement'],
			],
		]);
		await expect_thrown([
			// A collecting parse that fails after it still throws TS1128 at
			// `export`, which TypeScript reports first.
			['export async foo;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export'],
			['export abstract foo;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export'],
			['export declare abstract foo;', TS_ERRORS.DECLARATION_OR_STATEMENT_EXPECTED, 'export'],
			// `async` and `abstract` are names before anything else: TS1434 at the
			// name, where acorn failed at the token after it (`async`) or reported
			// `Unexpected token` (`abstract`).
			['async foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'async'],
			['async foo();', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'async'],
			['async foo\n=> 1;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'async'],
			['async await;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'async'],
			['abstract foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'abstract'],
			['abstract foo = 1;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'abstract'],
			['abstract interface;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'abstract'],
			[
				'function f() {\n\tabstract foo;\n}',
				TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER,
				'abstract',
			],
			// After `declare`, which is a name there with no error after it, the
			// next statement starts at the word.
			['declare async foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'async'],
			['declare abstract foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'abstract'],
			// A name written with an escape is the name it spells (`idText`).
			['\\u0061bstract foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['\\u0061sync foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['a\\u0062 c;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'a'],
			// Except a keyword that TypeScript reads as the keyword there: `global`
			// starts a global augmentation. Where it reads a name, it's a name.
			['\\u0067lobal foo;', TS_ERRORS.TOKEN_EXPECTED, 'foo'],
			['throw \\u0067lobal foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['\\u0067lobal async;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['\\u0067lobal type;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['\\u0061ccessor {}', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['label: \\u0061ccessor foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
			['if (x) \\u0072eadonly foo;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, '\\'],
		]);
		expect(() => parseModule('declare export foo;', 'App.tsrx')).toThrow(
			'Declaration or statement expected.',
		);
		expect(() => parseModule('async foo;', 'App.tsrx')).toThrow(
			'Unexpected keyword or identifier.',
		);
		// TS1434 covers the name, as in TypeScript.
		for (const [source, name] of [
			['async foo;', 'async'],
			['abstract foo;', 'abstract'],
			['\\u0061sync foo;', '\\u0061sync'],
			['a b;', 'a'],
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: 'TS1434', pos: 0, end: name.length }),
			);
		}
		// So do TS1435 and TS1440.
		expect(() => parseModule('cosnt x = 1;', 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS1435', pos: 0, end: 5 }),
		);
		expect(() => parseModule('throw let foo;', 'App.tsrx', { collect: true, errors: [] })).toThrow(
			expect.objectContaining({ code: 'TS1440', pos: 6, end: 9 }),
		);
		// An escaped keyword that TypeScript reads as the keyword there isn't a
		// name: TypeScript reports its escape (TS1260) on it, or TS1128 for a
		// modifier that starts no statement in a list, where it starts a
		// declaration (`isDeclaration`), an async arrow function, a `let` or
		// `using` declaration, or a `yield` expression. A strict parse throws
		// TS1214 first for a word reserved in strict mode, as it reads the name.
		/** @type {Array<[source: string, strict: [string, string], collect: [string, string, number]]>} */
		const escaped_keywords = [
			['\\u0061sync function f() {}', ['TS1260', '\\'], ['TS1260', '\\', 10]],
			['\\u0061sync foo => foo;', ['TS1260', '\\'], ['TS1260', '\\', 10]],
			['if (x) \\u0061ccessor class C {}', ['TS1260', '\\'], ['TS1260', '\\', 13]],
			['\\u0061ccessor export {};', ['TS1260', '\\'], ['TS1260', '\\', 13]],
			['\\u0075sing foo;', ['TS1260', '\\'], ['TS1260', '\\', 10]],
			['\\u006cet foo;', ['TS1214', '\\'], ['TS1260', '\\', 8]],
			['\\u0079ield foo;', ['TS1214', '\\'], ['TS1260', '\\', 10]],
			['\\u0061ccessor foo;', ['TS1128', '\\'], ['TS1128', '\\', 13]],
			['{\n\t\\u0073tatic foo;\n}', ['TS1214', '\\'], ['TS1128', '\\', 11]],
			// `enum` after `const` is the keyword of a `const enum`, and a string is
			// no name.
			['if (x) \\u0061sync const enum E {}', ['TS1260', '\\'], ['TS1260', '\\', 10]],
			['if (x) \\u0061sync module "await" {}', ['TS1260', '\\'], ['TS1260', '\\', 10]],
			['{ \\u0061ccessor module "await" {} }', ['TS1260', '\\'], ['TS1260', '\\', 13]],
		];
		for (const [source, [strict_code, strict_at], [code, at, length]] of escaped_keywords) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: strict_code, pos: source.indexOf(strict_at) }),
			);
			const pos = source.indexOf(at);
			expect(() => parseModule(source, 'App.tsrx', { collect: true, errors: [] }), source).toThrow(
				expect.objectContaining({ code, pos, end: pos + length }),
			);
		}
		// Where TypeScript reads a name, it's a name (TS1434), as `\\u0061sync foo;`
		// above: a modifier before no declaration after `if (…)`, and before what
		// TypeScript reads as no name there (`enum`, `await` in an async function,
		// `yield` in a generator).
		for (const source of [
			'if (x) \\u0061ccessor foo;',
			'\\u0075sing enum E {}',
			'if (x) \\u0061ccessor interface enum {}',
			'async function f() { \\u0061sync await => x; }',
			'function* f() { \\u0061sync yield => x; }',
			// TypeScript's await and yield contexts reach through a namespace, and
			// a class `static` block is an await context.
			'function* f() { namespace N { \\u0061sync yield => x; } }',
			'class C { static { \\u0061sync await => x; } }',
			// Nor where a declaration's name is `await` or `yield`, after any
			// modifiers, or a scanner error comes after it.
			'async function f() { \\u0061sync export declare namespace await {} }',
			'async function f() { \\u0061sync defer await; }',
			'if (x) \\u0061sync foo "',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: 'TS1434', pos: source.indexOf('\\') }),
			);
		}
		// Before a declaration TypeScript reads (a global augmentation named
		// `foo`, TS1005 at `foo`; a repeated modifier, TS1030), `abstract` isn't a
		// name.
		for (const source of ['abstract global foo;', 'if (x) abstract abstract class C {}']) {
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow(
				'Unexpected keyword or identifier.',
			);
		}
		// Before a declaration they stay modifiers, and `async` before a name and
		// `=>` on its line starts an arrow function.
		for (const source of [
			'export async function f() {}',
			'export abstract class A {}',
			'export declare const x: number;',
			'export\nconst x = 1;',
			'declare abstract class A {}',
			'const f = async foo => foo;',
			'async foo => foo;',
			'const g = async\nfoo => foo;',
			'async function* g() {}',
			// acorn's reading of `async of` in a `for` head stays.
			'async function f(xs) {\n\tfor await (async of xs) {}\n}',
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
		}
		// And so does its error without `await`, after the arrow function it reads.
		expect(() => parseModule('for (async of xs) {}', 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS1012', pos: 'for (async of '.length }),
		);
	});

	it('reads a long run of modifiers before a declaration in linear time', () => {
		// The tokens after an escaped modifier, and after modifiers that start a
		// statement, are read once each, not again for each of them: 5,000 took
		// seconds.
		const words = 'async '.repeat(5000);
		for (const [source, code] of [
			[`if (x) \\u0061sync ${words}function f() {}`, 'TS1260'],
			[`if (x) \\u0061sync function ${words}f() {}`, 'TS1260'],
			[`\\u0061ccessor ${words}x;`, 'TS1128'],
			[`accessor ${words}x;`, 'TS1128'],
		]) {
			const start = performance.now();
			expect(() => parseModule(source, 'App.tsrx', { collect: true, errors: [] })).toThrow(
				expect.objectContaining({ code }),
			);
			expect(performance.now() - start, source.slice(0, 24)).toBeLessThan(1000);
		}
		// And a run of `declare` in a block, read for a namespace declaration's
		// place too.
		const source = `{ ${'declare '.repeat(1500)}let x; }`;
		/** @type {CompileError[]} */
		const errors = [];
		const start = performance.now();
		parseModule(source, 'App.tsrx', { collect: true, errors });
		expect(performance.now() - start).toBeLessThan(1000);
		expect(errors.map((error) => [error.code, error.pos])).toEqual([['TS1184', 2]]);
	});

	it('reads a long run of `declare` before no declaration in linear time', () => {
		// Each `declare` is a statement there, the name `declare`, and the reads
		// of the modifiers from each read the rest of the run again: 1,500 took
		// seconds.
		const words = 'declare '.repeat(3000);
		for (const source of [`{ ${words}x; }`, `${words}x;`, `declare namespace N { ${words}x; }`]) {
			for (const options of [
				undefined,
				{ collect: true, errors: [] },
				{ loose: true, errors: [] },
			]) {
				const start = performance.now();
				const program = parseModule(source, 'App.tsrx', options);
				expect(performance.now() - start, source.slice(0, 24)).toBeLessThan(1000);
				expect(options?.errors ?? [], source.slice(0, 24)).toEqual([]);
				/** @type {any} */
				const first = program.body[0];
				const statements = source.startsWith('{')
					? first.body
					: source.startsWith('declare namespace')
						? first.body.body
						: program.body;
				expect(statements.length, source.slice(0, 24)).toBe(3001);
			}
		}
	});

	it('reads thousands of `declare` and `abstract` without overflowing the stack', () => {
		// Before a declaration or a name, where a call for each word read the
		// rest of the run: `Not enough stack space to parse input`.
		for (const [source, code] of [
			[`{ ${'declare '.repeat(20000)}let x; }`, 'TS1184'],
			[`{ ${'declare abstract '.repeat(10000)}x; }`, 'TS1434'],
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source.slice(0, 24)).toThrow(
				expect.objectContaining({ code }),
			);
		}
	});

	it('reports `import` after `new` as a missing expression', async () => {
		await expect_thrown([
			['new import.foo();', TS_ERRORS.EXPRESSION_EXPECTED, 'import'],
			['new import.meta;', TS_ERRORS.EXPRESSION_EXPECTED, 'import'],
			['new import("m");', TS_ERRORS.EXPRESSION_EXPECTED, 'import'],
		]);
	});

	it("reports a lone name before another token as TypeScript's parser does (#1053)", async () => {
		await expect_thrown([
			['a b;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'a b'],
			['throw a b;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'a b'],
			['label: b c;', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'b c'],
			// A misspelled keyword, or one without its space.
			['cosnt x = 1;', TS_ERRORS.UNKNOWN_KEYWORD_OR_IDENTIFIER, 'cosnt'],
			['asyncfunction f() {}', TS_ERRORS.UNKNOWN_KEYWORD_OR_IDENTIFIER, 'asyncfunction'],
		]);
		expect(() => parseModule('cosnt x = 1;', 'App.tsrx')).toThrow(
			"Unknown keyword or identifier. Did you mean 'const'?",
		);
		expect(() => parseModule('asyncfunction f() {}', 'App.tsrx')).toThrow(
			"Unknown keyword or identifier. Did you mean 'async function'?",
		);
		expect(() => parseModule('constructr x;', 'App.tsrx')).toThrow(
			"Unknown keyword or identifier. Did you mean 'constructor'?",
		);
	});

	it('reads `let` in a `for` head as a declaration list, as TypeScript does (#963)', async () => {
		await expect_thrown([
			['for (let.a of b) {}', TS_ERRORS.VARIABLE_DECLARATION_EXPECTED, '.a'],
			['for (let(a);;) {}', TS_ERRORS.VARIABLE_DECLARATION_EXPECTED, '(a)'],
		]);
	});

	it('ends a return type at `asserts` before a line break, as TypeScript does (#682)', async () => {
		await expect_thrown([
			['function f(x): asserts\n  x {}', TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER, 'x {}'],
			[
				'function f(x): asserts\n  x is string {}',
				TS_ERRORS.UNEXPECTED_KEYWORD_OR_IDENTIFIER,
				'x is',
			],
			['function f(this: A): asserts\n  this {}', TS_ERRORS.TOKEN_EXPECTED, '{}'],
		]);
	});

	it('reports an element that is a superclass without parentheses (#745)', async () => {
		await expect_thrown([
			['class A extends <div /> {}', TS_ERRORS.EXPRESSION_EXPECTED, '<div'],
			['const B = class extends <></> {};', TS_ERRORS.EXPRESSION_EXPECTED, '<>'],
		]);
		expect(
			as_type(parseModule('class C extends (<div />) {}', 'App.tsrx').body[0], 'ClassDeclaration')
				.superClass,
		).toMatchObject({ type: 'JSXElement' });
	});

	it('reports type arguments after `?.` without a call at the token after them (#884)', async () => {
		await expect_thrown([
			['a?.<T>`c`;', TS_ERRORS.OPTIONAL_CHAIN_TAGGED_TEMPLATE, '`c`'],
			['a?.<T>\n`c`;', TS_ERRORS.OPTIONAL_CHAIN_TAGGED_TEMPLATE, '`c`'],
			['a?.<T>;', TS_ERRORS.TOKEN_EXPECTED, ';'],
			['a?.<T>.b;', TS_ERRORS.TOKEN_EXPECTED, '.b'],
			['a?.<T> == b;', TS_ERRORS.TOKEN_EXPECTED, '=='],
			// Before what TypeScript doesn't read after type arguments, it reads
			// none, and expects a name after `?.`.
			['a?.<T>[0];', TS_ERRORS.IDENTIFIER_EXPECTED, '<'],
			['a?.<T>b;', TS_ERRORS.IDENTIFIER_EXPECTED, '<'],
			['a?.<T>-1;', TS_ERRORS.IDENTIFIER_EXPECTED, '<'],
		]);
	});
});

describe('a `const` type parameter in a function type or a signature (#731)', () => {
	it('parses it as TypeScript does', () => {
		for (const source of [
			'type F = <const T>(value: T) => T;',
			'type C = new <const T>(value: T) => T;',
			'interface I { <const T>(value: T): T }',
			'interface I { new <const T>(value: T): T }',
			'interface I { m<const T>(value: T): T }',
			'type O = { m<const T>(value: T): T };',
			'class A { m<const T, U>(value: T): T { return value; } }',
		]) {
			/** @type {CompileError[]} */
			const errors = [];
			const ast = parseModule(source, 'App.tsrx', { collect: true, errors, comments: [] });
			expect(errors, source).toEqual([]);
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
			expect(
				find_first(ast, (node) => node.type === 'TSTypeParameter'),
				source,
			).toMatchObject({ const: true, name: { name: 'T' } });
		}
	});

	it("still rejects one inside a method's parentheses", async () => {
		// acorn-typescript reads type parameters after a method's `(`, which
		// TypeScript doesn't (TS1003); `const` there stays unexpected.
		const sources = [
			'class A { m(<const T>x) {} }',
			'let o = { m(<const T>x) {} };',
			'class B { constructor(<const T>x) {} }',
		];
		const modes = [undefined, { collect: true, comments: [] }, { loose: true }];
		const outcomes = await parse_in_worker(
			sources.flatMap((source) => modes.map((options) => ({ source, options }))),
		);
		expect(outcomes).toEqual(
			sources.flatMap((source) => modes.map(() => thrown('TS1359', source.indexOf('<const') + 1))),
		);
	});
});

describe('a generic arrow function with one type parameter (#880)', () => {
	it('reports TS7060 in a .mts or .cts file, as TypeScript does, and not in a .ts file', () => {
		const source = 'let f = <T>() => 1;';
		/** @type {CompileError[]} */
		const ts_errors = [];
		parseModule(source, 'a.ts');
		parseModule(source, 'a.ts', { collect: true, errors: ts_errors, comments: [] });
		expect(ts_errors).toEqual([]);
		// A default doesn't keep TypeScript from reporting it there, and an async
		// arrow function gets it too.
		for (const [other, at] of /** @type {const} */ ([
			['let g = <T = 1>() => 1;', 9],
			['let h = async <T>(x: T) => x;', 15],
		])) {
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(other, 'a.mts', { collect: true, errors, comments: [] });
			expect(
				errors.map((error) => [error.code, error.pos]),
				other,
			).toEqual([[TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER.code, at]]);
			/** @type {CompileError[]} */
			const ts_other_errors = [];
			parseModule(other, 'a.ts', { collect: true, errors: ts_other_errors, comments: [] });
			expect(ts_other_errors, other).toEqual([]);
		}
		for (const filename of ['a.mts', 'a.cts']) {
			expect(() => parseModule(source, filename), filename).toThrow(
				expect.objectContaining({ code: TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER.code, pos: 9 }),
			);
			/** @type {CompileError[]} */
			const errors = [];
			parseModule(source, filename, { collect: true, errors, comments: [] });
			expect(
				errors.map((error) => [error.code, error.pos]),
				filename,
			).toEqual([[TS_ERRORS.RESERVED_ARROW_TYPE_PARAMETER.code, 9]]);
		}
	});
});

describe('comments between template children', () => {
	/** @type {Array<ParseOptions | undefined>} */
	const modes = [undefined, { collect: true, errors: [], comments: [] }, { loose: true }];

	/**
	 * The first `<p>` in `source`, parsed with `options`.
	 * @param {string} source
	 * @param {ParseOptions} [options]
	 * @returns {AST.TSRXJSXElement}
	 */
	function paragraph(source, options) {
		const ast = parseModule(source, 'App.tsrx', options);
		return /** @type {AST.TSRXJSXElement} */ (
			find_first(
				ast,
				(node) =>
					node.type === 'JSXElement' &&
					/** @type {{ name?: string }} */ (
						/** @type {AST.TSRXJSXElement} */ (node).openingElement.name
					).name === 'p',
			)
		);
	}

	/**
	 * Each child: text by its `raw`, an empty `{}` as `{}`, an element by its tag.
	 * @param {AST.TSRXJSXElement} element
	 */
	function read(element) {
		return element.children.map((/** @type {any} */ child) =>
			child.type === 'JSXText'
				? child.raw
				: is_empty_container(child)
					? '{}'
					: child.type === 'JSXElement'
						? `<${child.openingElement.name.name}>`
						: child.type,
		);
	}

	/** @type {Array<[string, string, string[]]>} */
	const cases = [
		['a block comment between words', '<p>a /* c */ b</p>;', ['a ', '{}', ' b']],
		[
			'a line comment between lines of text',
			'<p>\n\ta\n\t// c\n\tb\n</p>;',
			['\n\ta\n\t', '{}', '\n\tb\n'],
		],
		[
			'a comment between elements on one line',
			'<p><b /> /* c */ <i /></p>;',
			['<b>', ' ', '{}', ' ', '<i>'],
		],
		[
			'comments with only line breaks between them',
			'<p>a /* c */\n\t// d\n\t/* e */ b</p>;',
			['a ', '{}', '\n\t', '{}', '\n\t', '{}', ' b'],
		],
		['a comment before the first text', '<p>/* c */ a</p>;', ['{}', ' a']],
		['a line comment after the last text', '<p>a // c\n</p>;', ['a ', '{}', '\n']],
		[
			'a comment on its own line between elements',
			'<p>\n\t<b />\n\t// c\n\t<i />\n</p>;',
			['\n\t', '<b>', '\n\t', '{}', '\n\t', '<i>', '\n'],
		],
		['only a comment', '<p>\n\t// c\n</p>;', ['\n\t', '{}', '\n']],
		['a `//` that touches text', '<p>a//b https://x.dev</p>;', ['a//b https://x.dev']],
		[
			'comments touching tags',
			'<p><b />/* c */text<i />/* d */<u /></p>;',
			['<b>', '{}', 'text', '<i>', '{}', '<u>'],
		],
		[
			'the whitespace and comments after a directive block',
			'function App() @{\n\t<p>\n\t\t@if (a) {\n\t\t\t<b />\n\t\t} // c\n\t\t// d\n\t\t<i />\n\t</p>\n}',
			['\n\t\t', 'JSXIfExpression', ' ', '{}', '\n\t\t', '{}', '\n\t\t', '<i>', '\n\t'],
		],
		[
			'text after a directive block, from the block on',
			'function App() @{\n\t<p>\n\t\t@if (a) {\n\t\t\t<b />\n\t\t} /* c */ else\n\t</p>\n}',
			['\n\t\t', 'JSXIfExpression', ' ', '{}', ' else\n\t'],
		],
		[
			'text and a comment before the closing tag, in a container',
			'function App() @{\n\t<main>{x && <p>a /* c */</p>}</main>\n}',
			['a ', '{}'],
		],
		[
			'text and a comment before the closing tag, in an attribute value',
			'<b k=<p>n /* c */</p> />;',
			['n ', '{}'],
		],
		[
			'only a comment, in a container',
			'function App() @{\n\t<main>{x && <p>/* c */</p>}</main>\n}',
			['{}'],
		],
		[
			'layout whitespace between elements',
			'<p>\n\t<b />\n\n\t<i />\n</p>;',
			['\n\t', '<b>', '\n\n\t', '<i>', '\n'],
		],
		[
			'a comment in a template body',
			'function App() @{\n\t<p>a /* c */ {b}</p>\n}',
			['a ', '{}', ' ', 'JSXExpressionContainer'],
		],
	];

	it.each(cases)('reads %s', (_label, source, expected) => {
		for (const options of modes) {
			expect(read(paragraph(source, options)), JSON.stringify(options)).toEqual(expected);
		}
	});

	// A `//` that touches a block comment is text (`/* c */// c`), as it is
	// without a directive, also where the tokenizer skipped it as code: right
	// after a directive's block, or after a child that follows one (#1278).
	it('reads a `//` right after a block comment as text after a directive too', () => {
		const directives = [
			'@if (ok) {<i />}',
			'@for (const y of xs) {<i />} @empty {<u />}',
			'@switch (k) { @case 1: {<i />} }',
			'@try {<i />} @catch (e) {<u />}',
		];
		const children = [
			'%s<b />/* c */// c\n\t',
			'%s/* c */// c\n\t',
			'%s /* c */// c\n\t',
			'%s\n\t\t/* c */// c\n\t',
			'%s<b />/* a */// b /* c */\n\t',
			'%s<b />/* c */// c\n\t\ttext\n\t',
			'%s<b />/* c */// c\n\t\t{x}\n\t',
			'%s<b />\n\t\t/* c */\n\t\t// d\n\t',
			// The next line isn't code: it must not be read as a token.
			'%s/* c */// c\n\t\t1st prize\n\t',
			"%s/* c */// c\n\t\t's fine\n\t",
			'%s/* c */// c\n\t\t"open\n\t',
			// JavaScript whitespace and line terminators before the comment.
			'%s\u2028/* c */// c\n\t\t1st prize\n\t',
			'%s\u00a0/* c */// c\n\t\t1st prize\n\t',
			// A line comment before the comment, on its own line or after the block.
			'%s\n\t\t// note\n\t\t/* c */// c\n\t\t1st prize\n\t',
			"%s // note\n\t\t/* c */// c\n\t\t's fine\n\t",
		];
		/** @type {Array<(children: string) => string>} */
		const positions = [
			(content) => `function App() @{\n\t<p>${content}</p>\n}`,
			(content) => `function App() @{\n\t<main>{ok && <p>${content}</p>}</main>\n}`,
			(content) => `const e = <p>${content}</p>;`,
		];
		/** @type {Array<[string, (children: string) => string]>} */
		const cases = positions.flatMap((position) =>
			children.map(
				(child) => /** @type {[string, (children: string) => string]} */ ([child, position]),
			),
		);
		// An unclosed `<p>` in a container, whose next line is the container's `}`.
		for (const child of [
			'%s/* c */// c\n',
			'%s<b />/* c */// c\n',
			'%s<b />/* a */// b /* c */\n',
			// A comment in the text line that holds a tag or a brace.
			'%s/* c */// c /* <b> */\n',
			'%s<b />/* c */// c /* { */\n',
			'%s<b />/* c */// c // <b> {\n',
		]) {
			cases.push([child, (content) => `const e = <main>{ok && <p>${content}}</main>;`]);
		}
		for (const [child, position] of cases) {
			for (const options of modes) {
				/**
				 * The children of the `<p>`, and the source of each comment.
				 * @param {string} value
				 */
				const outline = (value) => {
					const source = position(child.replace('%s', value));
					/** @type {AST.CommentWithLocation[]} */
					const comments = [];
					const element = paragraph(source, { ...options, collect: true, comments });
					return {
						children: read(element).map((part) => (/^JSX\w+Expression$/.test(part) ? '<z>' : part)),
						comments: comments.map((comment) => source.slice(comment.start, comment.end)),
					};
				};
				const expected = outline('<z />');
				for (const directive of directives) {
					expect(outline(directive), `${directive} in ${position(child)}`).toEqual(expected);
				}
			}
		}
	});

	// In an unclosed `<p>` before its container's `}`, the line the tokenizer
	// skipped is added as text when it holds only text and comments. A tag or a
	// brace inside a comment there is part of the comment, not a child.
	it('reads a `//` after a block comment as text when a later comment holds a tag or a brace', () => {
		for (const tail of ['/* <b> */', '/* { */', '// <b> {']) {
			const source = `const e = <main>{ok && <p>@if (ok) {<i />}<b />/* c */// c ${tail}\n}</main>;`;
			for (const options of modes) {
				/** @type {AST.CommentWithLocation[]} */
				const comments = [];
				const element = paragraph(source, { ...options, collect: true, comments });
				expect(read(element), tail).toEqual(['JSXIfExpression', '<b>', '{}', '// c ', '{}', '\n']);
				expect(comments.map((comment) => source.slice(comment.start, comment.end))).toEqual([
					'/* c */',
					tail,
				]);
			}
		}
	});

	// A line comment ends at the first line terminator, whichever it is, and
	// the children after it are read as usual.
	it.each(LINE_TERMINATORS)('ends a line comment at %s', (_name, newline) => {
		/** @type {Array<[string, string[]]>} */
		const before_comment = [
			['', [newline, '{}', newline, '<span>']],
			['hello🚀', ['hello🚀' + newline, '{}', newline, '<span>']],
			['<b />', ['<b>', newline, '{}', newline, '<span>']],
		];
		for (const [before, expected] of before_comment) {
			const source =
				'function F() @{ <p>' + before + newline + '// note🚀' + newline + '<span /></p> }';
			/** @type {AST.CommentWithLocation[]} */
			const comments = [];
			const program = parseModule(source, 'App.tsrx', { collect: true, comments });
			expectLocations(source, program);
			expectLocations(source, comments);
			expect(
				comments.map((comment) => [comment.value, source.slice(comment.start, comment.end)]),
			).toEqual([[' note🚀', '// note🚀']]);
			const element = /** @type {AST.TSRXJSXElement} */ (
				find_first(program, (node) => node.type === 'JSXElement')
			);
			expect(read(element)).toEqual(expected);
			const container = /** @type {any} */ (element.children.find(is_empty_container));
			expect(
				container.expression.innerComments.map((/** @type {any} */ c) => [
					c.value,
					source.slice(c.start, c.end),
				]),
			).toEqual([[' note🚀', '// note🚀']]);
		}
	});

	it('gives each piece and the `{}` their source positions, with the comment in the `{}`', () => {
		const element = paragraph('<p>\n\ta /* c */ b\n</p>;');
		const [first, container, last] = /** @type {any[]} */ (element.children);

		expect(first).toMatchObject({
			type: 'JSXText',
			value: '\n\ta ',
			raw: '\n\ta ',
			start: 3,
			end: 7,
			loc: { start: { line: 1, column: 3 }, end: { line: 2, column: 3 } },
		});
		expect(container).toMatchObject({
			type: 'JSXExpressionContainer',
			start: 7,
			end: 14,
			loc: { start: { line: 2, column: 3 }, end: { line: 2, column: 10 } },
			expression: {
				type: 'JSXEmptyExpression',
				start: 7,
				end: 14,
				loc: { start: { line: 2, column: 3 }, end: { line: 2, column: 10 } },
			},
		});
		expect(container.expression.innerComments.map((/** @type {any} */ c) => c.value)).toEqual([
			' c ',
		]);
		expect(last).toMatchObject({
			type: 'JSXText',
			value: ' b\n',
			raw: ' b\n',
			start: 14,
			end: 17,
			loc: { start: { line: 2, column: 10 }, end: { line: 3, column: 0 } },
		});
	});

	it('gives each of several comments between two pieces its own `{}`', () => {
		const source = '<p>a /* c */\n\t// d\n\t/* e */ b</p>;';
		const children = /** @type {any[]} */ (paragraph(source).children);

		for (const [index, comment, value] of /** @type {const} */ ([
			[1, '/* c */', ' c '],
			[3, '// d', ' d'],
			[5, '/* e */', ' e '],
		])) {
			const container = children[index];
			expect(container.start, comment).toBe(source.indexOf(comment));
			expect(container.end, comment).toBe(source.indexOf(comment) + comment.length);
			expect(
				container.expression.innerComments.map((/** @type {any} */ c) => c.value),
				comment,
			).toEqual([value]);
		}
	});

	// A tooling comment, like every comment, gets a `{}` of its own, which holds
	// it for the editor's TypeScript, and the text around it keeps its line
	// breaks, so that the comment stays on the line before the child it's about
	it.each([
		['// @ts-expect-error', ' @ts-expect-error'],
		['/* @ts-ignore */', ' @ts-ignore '],
		['/** @ts-expect-error */', '* @ts-expect-error '],
		['// @jsxImportSource preact', ' @jsxImportSource preact'],
	])('keeps the layout around %s', (comment, value) => {
		const source = `<p>\n\t${comment}\n\t<b x />\n</p>;`;
		for (const options of modes) {
			const element = paragraph(source, options);
			expect(read(element), JSON.stringify(options)).toEqual(['\n\t', '{}', '\n\t', '<b>', '\n']);
			const start = source.indexOf(comment);
			expect(element.children[1], JSON.stringify(options)).toMatchObject({
				start,
				end: start + comment.length,
			});
			expect(
				/** @type {any} */ (element.children[1]).expression.innerComments?.map(
					(/** @type {AST.Comment} */ c) => c.value,
				),
				JSON.stringify(options),
			).toEqual([value]);
		}
	});

	it('gives a plain comment its own `{}` too, where nothing renders around it', () => {
		const element = paragraph('<p>\n\t// c\n\t<b x />\n</p>;');
		expect(read(element)).toEqual(['\n\t', '{}', '\n\t', '<b>', '\n']);
		expect(
			/** @type {any} */ (element.children[1]).expression.innerComments?.map(
				(/** @type {AST.Comment} */ c) => c.value,
			),
		).toEqual([' c']);
	});

	it('leaves the children to the analyzer as the parser gives them', () => {
		const source = 'export function App() @{\n\t<p>a /* c */ b // d\n\t</p>\n}';
		const ast = parseModule(source, 'App.tsrx');
		const element = /** @type {AST.TSRXJSXElement} */ (
			find_first(ast, (node) => node.type === 'JSXElement')
		);
		const children = [...element.children];
		analyzeTsrx(ast, 'App.tsrx');
		expect(element.children).toEqual(children);
		expect(read(element)).toEqual(['a ', '{}', ' b ', '{}', '\n\t']);
	});
});

describe('isLayoutWhitespace', () => {
	/**
	 * A text node: `raw` as written, and `value` as JSX reads it.
	 * @param {string} raw
	 * @param {string} [value]
	 */
	const text = (raw, value = raw) => ({ type: 'JSXText', value, raw });

	// It reads the text as written: a character reference is text, though its
	// `value` may be whitespace (#710)
	/** @type {Array<[string, unknown, boolean]>} */
	const cases = [
		['empty text', text(''), true],
		['a line break with indentation', text('\n\t\t'), true],
		['a blank line', text('\n\n  '), true],
		['a carriage return', text('\r\n', '\n'), true],
		['a space between children', text(' '), false],
		['a tab between children', text('\t'), false],
		['a non-breaking space on its own line', text('\n\u00a0\n'), false],
		['a reference to a line break', text('&#10;', '\n'), false],
		[
			'a reference to a non-breaking space on its own line',
			text('\n&nbsp;\n', '\n\u00a0\n'),
			false,
		],
		['text with words', text('\n  a\n'), false],
		['a node that is not text', { type: 'JSXElement', value: '\n', raw: '\n' }, false],
		['nothing', undefined, false],
	];

	it.each(cases)('reads %s', (_label, node, expected) => {
		expect(isLayoutWhitespace(node)).toBe(expected);
	});
});

describe('TypeScript-coded errors that had no source (#964)', () => {
	/**
	 * The strict parse's throw, and the collecting parse's errors and throw, as
	 * `[code, position]` pairs.
	 * @param {string} source
	 * @param {string} [filename]
	 */
	const outcome = (source, filename = 'App.tsrx') => {
		/** @param {unknown} error */
		const pair = (error) => {
			const { code, pos } = /** @type {CompileError} */ (error);
			return [code, pos];
		};
		/** @type {unknown} */
		let strict = null;
		try {
			parseModule(source, filename);
		} catch (error) {
			strict = pair(error);
		}
		/** @type {CompileError[]} */
		const errors = [];
		/** @type {unknown} */
		let thrown = null;
		try {
			parseModule(source, filename, { collect: true, errors });
		} catch (error) {
			thrown = pair(error);
		}
		return { strict, collected: errors.map(pair), thrown };
	};
	const unclosed = code_of(TSRX_ERRORS.UNCLOSED_TAG);
	const unexpected = code_of(TS_ERRORS.UNEXPECTED_TOKEN);

	it('reports a parameter that a `let` or `const` in a `@{ … }` body redeclares, as in a `{ … }` body', () => {
		// The parameters are declared before the body, whose declarations share
		// the function's scope. It's TS2300 at the later declaration, which the
		// scope analysis reported before, in TSRX's own words (`DECLARED_IN_SCOPE`).
		const redeclared = code_of(UPSTREAM_ERRORS.REDECLARED);
		for (const source of [
			'export function C(props) @{\n\tconst props = 1;\n\t<p />\n}',
			'export const C = ({ a }) => @{\n\tlet a = 1;\n\t<p />\n}',
			'function C(props) {\n\tconst props = 1;\n}',
		]) {
			const at = source.lastIndexOf(source.includes('props') ? 'props' : 'a = 1');
			expect(outcome(source), source).toEqual({
				strict: [redeclared, at],
				collected: [[redeclared, at]],
				thrown: null,
			});
		}
		// A `var` may share a parameter's name, as in a `{ … }` body.
		const shared = 'export function C(props) @{\n\tvar props = 1;\n\t<p>{props}</p>\n}';
		expect(outcome(shared)).toEqual({ strict: null, collected: [], thrown: null });
	});

	it("reports a function that shares a name in a function's scope, as in a module", () => {
		// TypeScript reports TS2300 at both names (TS2393 for two functions, which
		// TSRX reports as TS2300 in a module too). TSRX reports the later, in a
		// `{ … }` body and a `@{ … }` body alike.
		const redeclared = code_of(UPSTREAM_ERRORS.REDECLARED);
		for (const [source, at] of [
			['export function C() @{\n\tfunction a() {}\n\tvar a = 1;\n\t<p />\n}', 'a = 1'],
			['export function C() @{\n\tfunction a() {}\n\tfunction a() {}\n\t<p />\n}', 'a() {}\n\t<p'],
			['function C() {\n\tvar a = 1;\n\tfunction a() {}\n}', 'a() {}\n}'],
			['function C() {\n\tfunction a() {}\n\tfunction a() {}\n}', 'a() {}\n}'],
			['function C(a) {\n\tfunction a() {}\n}', 'a() {}'],
			['const f = () => {\n\tfunction a() {}\n\t{\n\t\tvar a;\n\t}\n};', 'a;'],
		]) {
			const pos = source.lastIndexOf(at);
			expect(outcome(source), source).toEqual({
				strict: [redeclared, pos],
				collected: [[redeclared, pos]],
				thrown: null,
			});
		}
		// Overloads, and a function used before its declaration, share nothing.
		for (const source of [
			'function C() {\n\tfunction g(): void;\n\tfunction g() {}\n}',
			'function C() {\n\tvar a;\n\tvar a;\n\treturn f;\n\tfunction f() {}\n}',
		]) {
			expect(outcome(source, 'a.ts'), source).toEqual({
				strict: null,
				collected: [],
				thrown: null,
			});
		}
	});

	it("reads the text of the JSX in a dynamic tag's expression as in a template", () => {
		// A `>` is text (#711), so the tag expression's own error is the only one.
		const greater = "const el = <{c ? <b>a > b</b> : 'i'} />;";
		const tag_expression = code_of(TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION);
		const at = greater.indexOf('c ?');
		expect(outcome(greater)).toEqual({
			strict: [tag_expression, at],
			collected: [[tag_expression, at]],
			thrown: null,
		});
		// A `}` is TS1381, as TypeScript reports it.
		const brace = "const el = <{c ? <b>a } b</b> : 'i'} />;";
		const closing_brace = code_of(TS_ERRORS.JSX_UNESCAPED_CLOSING_BRACE);
		expect(outcome(brace)).toEqual({
			strict: [closing_brace, brace.indexOf('} b')],
			collected: [],
			thrown: [closing_brace, brace.indexOf('} b')],
		});
		// The element left open at the end of the input is TSRX1001.
		const open = 'export function C() @{ <{c ? <b><i>abc';
		expect(outcome(open)).toEqual({
			strict: [unclosed, open.length],
			collected: [[unclosed, open.length]],
			thrown: [unexpected, open.length],
		});
	});

	it("reports the element left open at the end of the input in an attribute's JSX as TSRX1001", () => {
		const source = 'export function C() @{ <p title={<i>abc';
		// A collecting parse records it at the tag's name (#1288).
		expect(outcome(source)).toEqual({
			strict: [unclosed, source.length],
			collected: [[unclosed, source.indexOf('i>abc')]],
			thrown: [code_of(TS_ERRORS.TOKEN_EXPECTED), source.length],
		});
	});

	it('reports a default in a signature without a body as TS2371, as in a function type', () => {
		const initializer = code_of(TS_ERRORS.SIGNATURE_PARAMETER_INITIALIZER);
		for (const [source, at] of [
			['declare function f(a = 1): void;', 'a = 1'],
			['function f(a = 1): void;\nfunction f(a?: number) {}', 'a = 1'],
			['abstract class A {\n\tabstract m({ a } = {}): void;\n}', '{ a }'],
			['class C {\n\tconstructor(a = 1);\n\tconstructor(a?: number) {}\n}', 'a = 1'],
		]) {
			const pos = source.indexOf(at);
			expect(outcome(source, 'a.ts'), source).toEqual({
				strict: [initializer, pos],
				collected: [[initializer, pos]],
				thrown: null,
			});
		}
		// By position, and at one position by code, with the list's other errors.
		const rest_initializer = code_of(TS_ERRORS.REST_PARAMETER_INITIALIZER);
		for (const [source, positions] of [
			['declare function f(a = 1, ...b = []): void;', [19, 26, 29]],
			['type F = (a = 1, ...b = []) => void;', [10, 17, 20]],
		]) {
			const [first, second, third] = /** @type {number[]} */ (positions);
			expect(
				outcome(/** @type {string} */ (source), 'a.ts'),
				/** @type {string} */ (source),
			).toEqual({
				strict: [initializer, first],
				collected: [
					[initializer, first],
					[initializer, second],
					[rest_initializer, third],
				],
				thrown: null,
			});
		}
		const property = 'declare function f(public a = 1, a): void;';
		expect(outcome(property, 'a.ts')).toEqual({
			strict: [code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR), 19],
			collected: [
				[code_of(TS_ERRORS.PARAMETER_PROPERTY_OUTSIDE_CONSTRUCTOR), 19],
				[initializer, 19],
				[code_of(TS_ERRORS.ARGUMENT_NAME_CLASH), 26],
				[code_of(TS_ERRORS.ARGUMENT_NAME_CLASH), 33],
			],
			thrown: null,
		});
		// A `this` parameter takes no default, as TypeScript's parser reads none.
		for (const source of [
			'type F = (this: number = 1) => void;',
			'function f(this: number = 1) {}',
			'function f(this: number /*=*/ = 1) {}',
		]) {
			const comma = code_of(TS_ERRORS.TOKEN_EXPECTED);
			const at = source.indexOf('= 1');
			expect(outcome(source, 'a.ts'), source).toEqual({
				strict: [comma, at],
				collected: [],
				thrown: [comma, at],
			});
		}
		const source = 'declare function f(a = 1, a = 2): void;';
		const clash = code_of(TS_ERRORS.ARGUMENT_NAME_CLASH);
		expect(outcome(source, 'a.ts')).toEqual({
			strict: [clash, 19],
			collected: [
				[clash, 19],
				[initializer, 19],
				[clash, 26],
				[initializer, 26],
			],
			thrown: null,
		});
	});

	it("reads no hole in a signature's parameters, as in a function's", () => {
		for (const source of [
			'type F = (a, , b) => void;',
			'interface I {\n\tm(a, , b): void;\n}',
			'function f(a, , b) {}',
		]) {
			const at = source.indexOf(', b');
			expect(outcome(source, 'a.ts'), source).toEqual({
				strict: [unexpected, at],
				collected: [],
				thrown: [unexpected, at],
			});
		}
	});
});

// TypeScript's scanner reports a Unicode escape in a JSX name as TS17021, on
// the name, or on the part of a member or namespaced name that has the escape,
// and reads the name as the one the escapes spell.
describe('a JSX name written with a Unicode escape', () => {
	const backslash = String.fromCharCode(92);
	/** @param {string} hex */
	const escape = (hex) => `${backslash}u${hex}`;
	const lines = [
		`export const a = <Inn${escape('0065')}r n={1} />;`,
		`export const b = <Inn${escape('0065')}r n={2}></Inn${escape('0065')}r>;`,
		`export const c = <Inn${escape('0065')}r n={3}></Inner>;`,
		`export const d = <${escape('0049')}nner n={4} />;`,
		`export const e = <div data-${escape('0061')}="1" ${escape('0061')}ria-label="x" ${escape('0074')}itle="t" />;`,
		`export const f = <ns.Inn${escape('0065')}r n={5} />;`,
		`export const g = <n${escape('0073')}.Inner n={6} />;`,
		`export const h = <div x:t${escape('0069')}tle="1" />;`,
		`export const i = <Inn${escape('{65}')}r n={7} />;`,
		`export const j = <In${escape('006e')}${escape('0065')}r n={8} />;`,
		`export const k = <div title="t">{'text'}</div>;`,
	];
	const source = `function Inner(props: { n: number; children?: unknown }) { return null; }
const ns = { Inner };
${lines.join('\n')}
`;

	/** TypeScript's TS17021 errors on `source` as a `.tsx` file, as `[start, end]`. */
	function typescript_errors() {
		const file = ts.createSourceFile('/App.tsx', source, ts.ScriptTarget.Latest, true);
		const diagnostics = /** @type {ts.DiagnosticWithLocation[]} */ (
			/** @type {any} */ (file).parseDiagnostics
		);
		return diagnostics
			.filter((diagnostic) => diagnostic.code === 17021)
			.map((diagnostic) => [diagnostic.start, diagnostic.start + diagnostic.length]);
	}

	it('records TS17021 where TypeScript reports it, and reads the names', () => {
		/** @type {any[]} */
		const errors = [];
		const ast = parseModule(source, 'App.tsrx', { collect: true, errors });
		expect(errors.map((error) => [error.code, error.message, error.pos, error.end])).toEqual(
			typescript_errors().map(([start, end]) => [
				'TS17021',
				'Unicode escape sequence cannot appear here.',
				start,
				end,
			]),
		);
		expect(errors.length).toBe(13);
		/** @type {string[]} */
		const names = [];
		walk_names(ast, names);
		expect(names).toEqual(expect.arrayContaining(['Inner', 'data-a', 'aria-label', 'title', 'ns']));
		expect(names).not.toContain('Inn');
	});

	it('records it in a loose parse too, and a strict parse throws the first', () => {
		/** @type {any[]} */
		const errors = [];
		parseModule(source, 'App.tsrx', { collect: true, loose: true, errors });
		expect(errors.map((error) => error.pos)).toEqual(typescript_errors().map(([start]) => start));
		const [first] = typescript_errors();
		expect(() => parseModule(source, 'App.tsrx')).toThrow(
			error_with(TS_ERRORS.JSX_NAME_UNICODE_ESCAPE, line_column(source, first[0])),
		);
	});

	it('reports it only where TypeScript reads a JSX name, also in speculative parses', () => {
		// After type arguments and in a generic call or arrow function, which the
		// parser reads speculatively first, on a member's part up to a `-`, on a
		// name before a malformed escape, and not on an attribute's unquoted
		// value, which isn't a name.
		const snippets = [
			`const x = <A<T> a${escape('0062')} />;`,
			`const x = f<T,>(x = <A${escape('0062')} />, 1);`,
			`const f = async <T,>(x = <A${escape('0062')} />) => { const y = 1; };`,
			`const x = <X.A${escape('0062')}-c />;`,
			`const x = <X.A-${escape('0062')} />;`,
			`const x = <X a=A${escape('0062')} />;`,
			// A name ends before an escape that can't go on with it.
			`const x = <A${escape('0062')}${escape('002d')} />;`,
			// Thrown as a syntax error, before an export declared twice before it,
			// which TypeScript reports only after its syntax errors, and before a
			// checker error later in the speculative parse it's held in.
			`const a = 1, b = 2;\nexport { a as x };\nexport { b as x };\nfunction f(y = <A${escape('0062')} />) {}`,
			`const f = <T,>() => {\n\tconst x = <A${escape('0062')} />;\n\tconst y;\n};`,
			`const g = f<T,>(() => { <A${escape('0062')} />; const y; }, 1);`,
			`const a = 1, b = 2;\nexport { a as x };\nexport { b as x };\nconst f = async <T,>(x = <A${escape('0062')} />) => x;`,
			// And before a syntax error later in the arrow function's body, or one
			// found after the name, at its closing tag's `</`.
			`const f = <T,>() => { <A${escape('0062')} />; const y = ; };`,
			`const f = <T,>() => <A></B${escape('0063')}>;`,
			// In an async generic arrow function's default, read ahead in another's,
			// also in a function's default there.
			`const f = <T,>(x = async <U,>(y = <A${escape('0062')} />) => y) => x;`,
			`const f = <T,>(x = async <U,>(y = function (z = <A${escape('0062')} />) {}) => 0) => 0;`,
			// In a parameter's default, where checker errors are held: before them,
			// and in a function's or a method's in a speculative parse.
			`function h(x = <A${escape('0062')} />, x) {}`,
			`const r = (a ? function (x = <A${escape('0062')} />) {} : 0);`,
			`const r = (a ? { m(x = <A${escape('0062')} />) {} } : 0);`,
			// And from a speculative parse kept in a default, before them.
			`function h(x = f<T>(<A${escape('0062')} />), x) {}`,
			`declare function h(x = f<T>(<A${escape('0062')} />));`,
			// The first of two, held in parameters and queued in the body.
			`const f = async <T,>(x = <A${escape('0062')} />) => <C${escape('0064')} />;`,
		];
		for (const snippet of snippets) {
			const file = ts.createSourceFile('/App.tsx', snippet, ts.ScriptTarget.Latest, true);
			const diagnostics = /** @type {ts.DiagnosticWithLocation[]} */ (
				/** @type {any} */ (file).parseDiagnostics
			);
			const expected = diagnostics
				.filter((diagnostic) => diagnostic.code === 17021)
				.map((diagnostic) => [diagnostic.start, diagnostic.start + diagnostic.length]);
			/** @type {any[]} */
			const errors = [];
			let stopped = Infinity;
			try {
				parseModule(snippet, 'App.tsrx', { collect: true, errors });
			} catch (error) {
				// Another error stops the parse; the ones before it are recorded.
				stopped = /** @type {any} */ (error).pos;
			}
			expect(
				errors.filter((error) => error.code === 'TS17021').map((error) => [error.pos, error.end]),
				snippet,
			).toEqual(expected.filter(([start]) => start < stopped));
			// A strict parse throws TypeScript's first error when it's this one.
			const strict = (() => {
				try {
					parseModule(snippet, 'App.tsrx');
					return null;
				} catch (error) {
					return /** @type {any} */ (error);
				}
			})();
			if (diagnostics[0]?.code === 17021) {
				expect([strict?.code, strict?.pos], snippet).toEqual(['TS17021', diagnostics[0].start]);
			} else {
				expect(strict?.code, snippet).not.toBe('TS17021');
			}
		}
	});

	it('ends the part of a member name after a `.` at a `-`, as TypeScript does', () => {
		// TypeScript reads a member name's part after a `.` as an identifier,
		// which a `-` ends, where a tag's or an attribute's own name goes on: TS1003
		// at the `-` in an opening tag, TS1005 `'>' expected.` in a closing one.
		/** @type {Array<[string, string]>} */
		const scripts = [
			[`const x = <X.A-b />;`, 'TS1003'],
			[`const x = <X.A-b c="1" />;`, 'TS1003'],
			[`const x = <X.A-b></X.A-b>;`, 'TS1003'],
			[`const x = <X.A.B-c />;`, 'TS1003'],
			[`const x = <X.A-b.C />;`, 'TS1003'],
			[`const x = <X.A- />;`, 'TS1003'],
			[`const x = <X.A-${escape('0062')} />;`, 'TS1003'],
			[`const x = <X.A>x</X.A-b>;`, 'TS1005'],
			// In a speculative parse, which goes on.
			[`const x = f<T,>(<X.A-b />);`, 'TS1003'],
		];
		// After an escape in a name in a speculative parse's parameters, which
		// comes first.
		const after_escape = `const f = async <T,>(x = <A${escape('0062')} />) => <X.A-b />;`;
		expect(() => parseModule(after_escape, 'App.tsrx')).toThrow(
			expect.objectContaining({ code: 'TS17021', pos: after_escape.indexOf('A') }),
		);
		for (const [snippet, code] of scripts) {
			const file = ts.createSourceFile('/App.tsx', snippet, ts.ScriptTarget.Latest, true);
			const [first] = /** @type {ts.DiagnosticWithLocation[]} */ (
				/** @type {any} */ (file).parseDiagnostics
			);
			expect(['TS' + first.code, first.start], snippet).toEqual([code, snippet.indexOf('-')]);
		}
		/** @type {Array<[string, string]>} */
		const templates = [
			[`export function App() @{\n\t<X.A-b />\n}`, 'TS1003'],
			[`export function App() @{\n\t<div><X.A-b /></div>\n}`, 'TS1003'],
			[`export function App() @{\n\t<X.A>x</X.A-b>\n}`, 'TS1005'],
		];
		// A strict parse throws it; a collecting one records it and reads on, as
		// for an escape in a name, so the editor keeps the file.
		for (const [source, code] of [...scripts, ...templates]) {
			const at = source.indexOf('-');
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code, pos: at }),
			);
			for (const options of [{ collect: true }, { loose: true }]) {
				/** @type {any[]} */
				const errors = [];
				try {
					parseModule(source, 'App.tsrx', { ...options, errors });
				} catch {
					// A closing tag's name that differs from the opening tag's.
				}
				expect(errors[0] && [errors[0].code, errors[0].pos, errors[0].end], source).toEqual([
					code,
					at,
					at + 1,
				]);
			}
		}
		// On the whole token TypeScript reads at the `-`.
		for (const source of [
			`const x = <X.A--b />;`,
			`const x = <X.A-=b />;`,
			`const x = <X.A></X.A--b>;`,
		]) {
			/** @type {any[]} */
			const errors = [];
			try {
				parseModule(source, 'App.tsrx', { collect: true, errors });
			} catch {
				// A closing tag's name that differs from the opening tag's.
			}
			const file = ts.createSourceFile('/App.tsx', source, ts.ScriptTarget.Latest, true);
			const [first] = /** @type {ts.DiagnosticWithLocation[]} */ (
				/** @type {any} */ (file).parseDiagnostics
			);
			expect([errors[0]?.code, errors[0]?.pos, errors[0]?.end], source).toEqual([
				'TS' + first.code,
				first.start,
				first.start + first.length,
			]);
		}
		// A `-` in the first part, or in a tag's or attribute's own name, is part
		// of it; a dynamic tag can take any name.
		for (const source of [
			`const x = <a-b.c />;`,
			`const x = <X.A b-c="1" />;`,
			`const x = <my-element data-x="1" />;`,
			`const x = <{X['A-b']} />;`,
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).not.toThrow();
		}
	});

	it('reports a `-` in a member name before the token after it, and reads on past it', async () => {
		// TypeScript reports it before the scanner's error at the next token.
		for (const [source, at] of [
			['const x = <X.A-b # />;', '-'],
			['const x = <X.A-b " />;', '-'],
			[`const x = <X.A-${escape('ZZZZ')} />;`, '-'],
		]) {
			expect(() => parseModule(source, 'App.tsrx'), source).toThrow(
				expect.objectContaining({ code: 'TS1003', pos: source.indexOf(at) }),
			);
		}
		// A collecting parse reads on: past the `=` of TypeScript's `-=` token, and
		// a closing tag matches by the name TypeScript reads, up to the `-`.
		const sources = [
			'const x = <X.A-=b />;',
			'const x = <X.A-= c="1"></X.A>;',
			'const x = <X.A></X.A-b>;',
			'const x = <X.A-b></X.A>;',
			'const x = <X.A-b></X.A-c>;',
			'export function App() @{\n\t<X.A>x</X.A-b>\n}',
		];
		const outcomes = await parse_in_worker_with_ast(
			sources.flatMap((source) =>
				[{ collect: true }, { loose: true }].map((options) => ({ source, options })),
			),
		);
		expect(
			outcomes.map((outcome) =>
				outcome.ok ? outcome.errors?.map(({ code, pos }) => `${code}@${pos}`) : outcome.message,
			),
		).toEqual(
			[
				['TS1003@14'],
				['TS1003@14'],
				['TS1005@20'],
				['TS1003@14'],
				['TS1003@14', 'TS1005@22'],
				['TS1005@37'],
			].flatMap((expected) => [expected, expected]),
		);
	});

	it('reads a tag in children that starts with an escape or a letter outside ASCII, as TypeScript does', () => {
		// A `<` in children opens a tag before an escape for a character a name
		// starts with, and before a letter outside ASCII. Not before an escape for
		// another character, which stays text, as before (TypeScript reports
		// TS1127 there).
		/** @type {Array<[string, string[]]>} */
		const snippets = [
			[`const x = <div><${escape('0049')}nner n={5} /></div>;`, ['Inner']],
			[`const x = <div>a <${escape('0061')}bbr>x</${escape('0061')}bbr></div>;`, ['abbr', 'abbr']],
			[`const x = <div><${escape('{49}')}nner /></div>;`, ['Inner']],
			[`const x = <div><é /><日本 /><Ω>x</Ω></div>;`, ['é', '日本', 'Ω', 'Ω']],
		];
		for (const [snippet, expected] of snippets) {
			const file = ts.createSourceFile('/App.tsx', snippet, ts.ScriptTarget.Latest, true);
			const diagnostics = /** @type {ts.DiagnosticWithLocation[]} */ (
				/** @type {any} */ (file).parseDiagnostics
			);
			/** @type {any[]} */
			const errors = [];
			const ast = parseModule(snippet, 'App.tsrx', { collect: true, errors });
			expect(
				errors.map((error) => [error.code, error.pos, error.end]),
				snippet,
			).toEqual(
				diagnostics.map((diagnostic) => [
					`TS${diagnostic.code}`,
					diagnostic.start,
					diagnostic.start + diagnostic.length,
				]),
			);
			/** @type {string[]} */
			const names = [];
			walk_names(ast, names);
			expect(
				names.filter((name) => name !== 'div' && name !== 'n'),
				snippet,
			).toEqual(expected);
			if (diagnostics.length > 0) {
				expect(() => parseModule(snippet, 'App.tsrx'), snippet).toThrow(
					error_with(TS_ERRORS.JSX_NAME_UNICODE_ESCAPE, line_column(snippet, diagnostics[0].start)),
				);
			}
		}
		// In a template's children, too.
		const template = `export function App() @{\n\t<div><${escape('0049')}nner n={5} /></div>\n}\n`;
		/** @type {any[]} */
		const errors = [];
		parseModule(template, 'App.tsrx', { collect: true, errors });
		const at = template.indexOf(backslash);
		expect(errors.map((error) => [error.code, error.pos, error.end])).toEqual([
			['TS17021', at, at + 10],
		]);
		/** @type {any[]} */
		const text_errors = [];
		parseModule(`const x = <div>1 <${escape('0031')} 2</div>;`, 'App.tsrx', {
			collect: true,
			errors: text_errors,
		});
		expect(text_errors).toEqual([]);
	});

	it('reads a generic arrow function whose type parameter is written with an escape, as TypeScript does', () => {
		// The lookahead that tells a generic arrow function from a tag reads the
		// name with its escapes, as TypeScript's scanner does, so these aren't
		// tags, which a `<` before an escape for a name's start now opens.
		const snippets = [
			`const g = <${escape('0054')},>(x: T) => x;`,
			`const g = <${escape('{54}')},>(x: T) => x;`,
			`const g = <${escape('0054')} extends unknown>(x: T) => x;`,
			`const g = <T${escape('0061')},>(x: Ta) => x;`,
		];
		for (const snippet of snippets) {
			const file = ts.createSourceFile('/App.tsx', snippet, ts.ScriptTarget.Latest, true);
			expect(/** @type {any} */ (file).parseDiagnostics, snippet).toEqual([]);
			/** @type {any[]} */
			const errors = [];
			const ast = parseModule(snippet, 'App.tsrx', { collect: true, errors });
			expect(errors, snippet).toEqual([]);
			expect(JSON.stringify(ast.body), snippet).toContain('"ArrowFunctionExpression"');
			expect(() => parseModule(snippet, 'App.tsrx'), snippet).not.toThrow();
		}
		// And as an `@for` key, which reads a `<` after `key` again as a tag start.
		const keyed = `export function App() @{\n\t@for (const n of [1]; key <${escape('0054')},>(x: T) => x) {\n\t\t<div />\n\t}\n}\n`;
		/** @type {any[]} */
		const errors = [];
		parseModule(keyed, 'App.tsrx', { collect: true, errors });
		expect(errors).toEqual([]);
		expect(() => parseModule(keyed, 'App.tsrx')).not.toThrow();
	});

	/**
	 * The names of the JSX identifiers in `node`.
	 * @param {unknown} node
	 * @param {string[]} names
	 */
	function walk_names(node, names) {
		if (!node || typeof node !== 'object') return;
		if (Array.isArray(node)) {
			for (const child of node) walk_names(child, names);
			return;
		}
		const record = /** @type {Record<string, unknown>} */ (node);
		if (record.type === 'JSXIdentifier') names.push(/** @type {string} */ (record.name));
		for (const [key, value] of Object.entries(record)) {
			if (key !== 'loc' && key !== 'metadata') walk_names(value, names);
		}
	}
});
