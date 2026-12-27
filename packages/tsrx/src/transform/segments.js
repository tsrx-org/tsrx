/**
@import * as AST from 'estree';
@import * as ESTreeJSX from 'estree-jsx';
@import { DocumentHighlightKind } from 'vscode-languageserver-types';
@import { RawSourceMap } from 'source-map';
@import {
	CustomMappingData,
	PluginActionOverrides,
	CodeMapping,
	VolarMappingsResult,
	PostProcessingChanges,
	LineOffsets,
	CompileError,
	CssElementInfo,
	CssSourceRegion,
	MappingToken,
	ScriptSourceRegion,
	TokenClass,
} from '../../types/index';
@import { CodeMapping as VolarCodeMapping } from '@volar/language-core';
@import { Parse } from '../../types/parse';
 */

import * as acorn from 'acorn';
import { walk } from 'zimmerframe';
import { covered_span, unchecked_marker_line } from './jsx/helpers.js';
import {
	build_src_to_gen_map,
	get_generated_position,
	offset_to_line_col,
	loc_to_offset,
	mapping_data,
	mapping_data_verify_only,
	mapping_data_verify_complete,
	mapping_data_this_parameter,
	mapping_data_reference_directive,
	mapping_data_completion_only,
	mapping_data_string_span,
	build_line_offsets,
	build_source_line_offsets,
	get_mapping_from_node,
} from '../source-map-utils.js';
import {
	should_preserve_jsx_tooling_comment,
	format_comment,
	get_line_comments_after,
} from '../comment-utils.js';
import {
	child_nodes,
	has_location,
	is_layout_whitespace,
	is_organized_import,
} from '../utils/ast.js';
import { regex_whitespace, regex_whitespaces_strict } from '../utils/patterns.js';
import { get_source_tokens } from '../parse/source-tokens.js';
import {
	escape_jsx_text,
	member_modifiers,
	prints_both_names,
	regex_jsx_text_escaped,
} from './jsx/helpers.js';
import { DIAGNOSTIC_CODES } from '../diagnostics.js';

const RETURN_KEYWORD = 'return';
/** The longest node whose whole text `start_at_own_text` compares. */
const OWN_TEXT_MAX_LENGTH = 1000;
// A Unicode escape in a name as written, `\uXXXX` or `\u{X}`.
const regex_escape_at = /\\u(?:[\da-fA-F]{4}|\{[\da-fA-F]+\})/y;
/**
 * acorn's own identifier test, which the parser reads names with, so a name
 * is measured with the characters the parser took for it. acorn's types
 * don't declare it.
 */
const { isIdentifierChar: is_identifier_char } =
	/** @type {{ isIdentifierChar(code: number, astral?: boolean): boolean }} */ (
		/** @type {unknown} */ (acorn)
	);
const regex_name_escape = /\\u(?:\{([\da-fA-F]+)\}|([\da-fA-F]{4}))/g;
/** A fragment's `<>`, with any whitespace or comments between its `<` and `>`. */
const regex_opening_fragment = /^<(?:\s|\/\*[\s\S]*?\*\/|\/\/.*)*>$/;
const EXPORT_KEYWORD = 'export';
/** The word a type starts with, or its first character. An escape prints as another. */
const regex_type_start = /[\p{ID_Continue}$]+|[^\\]/uy;
/**
 * Types of more than one token. A type literal and an import type have
 * mappings of their own.
 */
const COMPOUND_TYPES = new Set([
	'TSArrayType',
	'TSConditionalType',
	'TSConstructorType',
	'TSFunctionType',
	'TSIndexedAccessType',
	'TSInferType',
	'TSIntersectionType',
	'TSMappedType',
	'TSNamedTupleMember',
	'TSOptionalType',
	'TSParenthesizedType',
	'TSQualifiedName',
	'TSRestType',
	'TSTupleType',
	'TSTypeOperator',
	'TSTypePredicate',
	'TSTypeQuery',
	'TSUnionType',
]);
const BLOCK_DECLARATION_TYPES = new Set([
	'FunctionDeclaration',
	'ClassDeclaration',
	'TSInterfaceDeclaration',
	'TSEnumDeclaration',
	'TSModuleDeclaration',
]);

/**
 * @param {string} [hash]
 * @param {string} [fallback]
 * @returns `style-${hash | fallback}`
 */
function get_style_region_id(hash, fallback) {
	return `style-${hash || fallback}`;
}

/**
 * The `type` of a `<script>` whose body is code: one that runs as
 * JavaScript, as HTML decides it
 * (https://html.spec.whatwg.org/multipage/scripting.html#prepare-the-script-element),
 * so empty, `module` or a JavaScript MIME type, and the TypeScript and JSX
 * types that in-browser compilers run. Any other type (`application/json`,
 * `importmap`, `text/template`) makes the body a data block, not code.
 */
const CODE_SCRIPT_TYPES = new Set([
	'',
	'module',
	'application/ecmascript',
	'application/javascript',
	'application/x-ecmascript',
	'application/x-javascript',
	'text/ecmascript',
	'text/javascript',
	'text/javascript1.0',
	'text/javascript1.1',
	'text/javascript1.2',
	'text/javascript1.3',
	'text/javascript1.4',
	'text/javascript1.5',
	'text/jscript',
	'text/livescript',
	'text/x-ecmascript',
	'text/x-javascript',
	'text/typescript',
	'application/typescript',
	'application/x-typescript',
	'text/babel',
	'text/jsx',
]);

/**
 * Whether a `<script>` element's body is code: it has no `type`, or one of
 * {@link CODE_SCRIPT_TYPES} once its ASCII whitespace is trimmed and its ASCII
 * case ignored, as HTML does, or one that is only known at run time
 * (`type={t}`).
 * @param {AST.Node} element
 * @returns {boolean}
 */
function is_code_script(element) {
	const attributes = /** @type {ESTreeJSX.JSXOpeningElement} */ (
		/** @type {ESTreeJSX.JSXElement} */ (element).openingElement
	).attributes;
	const type = attributes.find(
		(attribute) =>
			attribute.type === 'JSXAttribute' &&
			attribute.name.type === 'JSXIdentifier' &&
			attribute.name.name === 'type',
	);
	if (!type || type.type !== 'JSXAttribute' || type.value == null) return true;
	if (type.value.type !== 'Literal' || typeof type.value.value !== 'string') return true;
	return CODE_SCRIPT_TYPES.has(
		type.value.value
			.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
			.replace(/[A-Z]/g, (letter) => letter.toLowerCase()),
	);
}

/**
 * Extract CSS source regions from style elements in the AST, and record the
 * author's calls and parenthesized expressions, each keyed by its type and span
 * and mapped to the same key for its callee or wrapped expression.
 * @param {AST.Node} ast - The parsed AST
 * @param {number[]} src_line_offsets
 * @param {{
 * 	regions: CssSourceRegion[],
 * 	css_element_info: CssElementInfo,
 * 	script_regions: ScriptSourceRegion[],
 * 	authored_span_nodes: Map<string, string>,
 * }} param2
 * @returns {void}
 */
function visit_source_ast(
	ast,
	src_line_offsets,
	{ regions, css_element_info, script_regions, authored_span_nodes },
) {
	let region_id = 0;
	let script_region_id = 0;
	walk(ast, null, {
		JSXElement(node, context) {
			// Raw-text `<script>` elements carry their body verbatim on `node.content`
			// (see the parser's `#parseScriptElement`). Expose a body of code as an
			// embedded TypeScript region so the editor can offer intellisense inside it,
			// mirroring how `<style>` bodies become embedded CSS regions below. The
			// editor checks it as TypeScript (a superset of JS, matching the
			// TextMate/tree-sitter/prettier treatment). A data block (`application/json`,
			// `importmap`) isn't code, so it gets no region (#846).
			const element_name = node.openingElement?.name;
			const content = node.content;
			if (
				element_name?.type === 'JSXIdentifier' &&
				element_name.name === 'script' &&
				typeof content === 'string' &&
				is_code_script(node)
			) {
				const start = /** @type {AST.NodeWithLocation} */ (node.openingElement).end;
				script_regions.push({
					start,
					end: start + content.length,
					content,
					id: `script_${script_region_id++}`,
				});
			}

			context.next();
		},
		JSXStyleElement(node, context) {
			if (node.css) {
				const openLoc = /** @type {ESTreeJSX.JSXOpeningElement & AST.NodeWithLocation} */ (
					node.openingElement
				).loc;
				const cssStart = loc_to_offset(openLoc.end.line, openLoc.end.column, src_line_offsets);

				const closeLoc =
					/** @type {(ESTreeJSX.JSXClosingElement & AST.NodeWithLocation) | null} */ (
						node.closingElement
					)?.loc;
				// An unclosed block recovered in loose mode has no closing tag; its
				// body ends where the captured CSS ends.
				const cssEnd = closeLoc
					? loc_to_offset(closeLoc.start.line, closeLoc.start.column, src_line_offsets)
					: cssStart + node.css.length;

				regions.push({
					start: cssStart,
					end: cssEnd,
					content: node.css,
					id: get_style_region_id(node.metadata.styleScopeHash, `head-${region_id++}`),
				});
			}

			context.next();
		},
		JSXAttribute(node, context) {
			const element = context.path?.findLast(
				(n) => n.type === 'JSXElement' && n.metadata?.native_tsrx,
			);
			if (element?.metadata?.css?.scopedClasses) {
				// we don't need to check is_element_dom_element(node)
				// since scopedClasses are added during pruning only to DOM elements
				const css = element.metadata.css;
				const { line, column } = node.value?.loc?.start ?? {};

				if (line !== undefined && column !== undefined) {
					css_element_info.set(`${line}:${column}`, css);
				}
			}

			context.next();
		},
		CallExpression(node, context) {
			if (has_location(node) && has_location(node.callee)) {
				authored_span_nodes.set(span_key(node), span_key(node.callee));
			}
			context.next();
		},
		ParenthesizedExpression(node, context) {
			if (has_location(node) && has_location(node.expression)) {
				authored_span_nodes.set(span_key(node), span_key(node.expression));
			}
			context.next();
		},
	});
}

/**
 * @param {AST.Node & AST.NodeWithLocation} node
 */
function span_key(node) {
	return `${node.type}:${node.start}:${node.end}`;
}

/**
 * The text from `offset` to the end of its line, without the spaces and tabs
 * at the end, and the offset of the next line. Undefined on the last line.
 * @param {string} text
 * @param {number} offset
 * @returns {{ text: string, next: number } | undefined}
 */
function rest_of_line(text, offset) {
	const line_break = text.indexOf('\n', offset);
	if (line_break === -1) return;
	let end = line_break;
	if (end > offset && text[end - 1] === '\r') end--;
	while (end > offset && (text[end - 1] === ' ' || text[end - 1] === '\t')) end--;
	return { text: text.slice(offset, end), next: line_break + 1 };
}

/**
 * Extract individual class names and their offsets from class attribute values
 * Handles: "foo bar", { foo: true }, ['foo', { bar: true }], etc.
 *
 * @param {AST.Node} node - The attribute value node
 * @param {ReturnType<typeof build_src_to_gen_map>[0]} src_to_gen_map
 * @param {number[]} gen_line_offsets
 * @param {number[]} src_line_offsets
 * @returns {TokenClass[]}
 */
function extract_classes(node, src_to_gen_map, gen_line_offsets, src_line_offsets) {
	/** @type {TokenClass[]} */
	const classes = [];

	switch (node.type) {
		case 'Literal': {
			// Static: class="foo bar baz"

			const content = node.raw ?? '';
			let text = content;
			let textOffset = 0;

			// Remove quotes
			if (
				(content.startsWith(`'`) && content.endsWith(`'`)) ||
				(content.startsWith(`"`) && content.endsWith(`"`)) ||
				(content.startsWith('`') && content.endsWith('`'))
			) {
				text = content.slice(1, -1);
				textOffset = 1;
			}

			// Split on ASCII whitespace only, as HTML does for class tokens
			const classNames = text.split(regex_whitespaces_strict).filter((c) => c.length > 0);
			const nodeSrcStart = /** @type {AST.Position} */ (node.loc?.start);

			let currentPos = 0;
			const nodeGenStart = get_generated_position(
				nodeSrcStart.line,
				nodeSrcStart.column,
				src_to_gen_map,
			);
			const offset = loc_to_offset(nodeGenStart.line, nodeGenStart.column, gen_line_offsets);
			const sourceOffset = loc_to_offset(nodeSrcStart.line, nodeSrcStart.column, src_line_offsets);

			for (const name of classNames) {
				const classStart = text.indexOf(name, currentPos);
				const classOffset = offset + textOffset + classStart;
				const classSourceOffset = sourceOffset + textOffset + classStart;
				const { line, column } = offset_to_line_col(classOffset, gen_line_offsets);

				classes.push({
					name,
					line,
					column,
					offset: classOffset,
					length: name.length,
					sourceOffset: classSourceOffset,
				});

				currentPos = classStart + name.length;
			}
			break;
		}

		case 'ObjectExpression': {
			// Dynamic: class={{ foo: true, bar: @show }}
			for (const prop of node.properties) {
				if (prop.type === 'Property' && prop.key) {
					const key = prop.key;
					if (key.type === 'Identifier' && key.name && key.loc) {
						const nodeSrcStart = /** @type {AST.Position} */ (key.loc?.start);
						const nodeGenStart = get_generated_position(
							nodeSrcStart.line,
							nodeSrcStart.column,
							src_to_gen_map,
						);
						const offset = loc_to_offset(nodeGenStart.line, nodeGenStart.column, gen_line_offsets);
						const sourceOffset = loc_to_offset(
							nodeSrcStart.line,
							nodeSrcStart.column,
							src_line_offsets,
						);
						const { line, column } = offset_to_line_col(offset, gen_line_offsets);

						classes.push({
							name: key.name,
							line,
							column,
							offset,
							length: key.name.length,
							sourceOffset,
						});
					}
				}
			}
			break;
		}

		case 'ArrayExpression': {
			// Dynamic: class={['foo', { bar: true }]}
			for (const el of node.elements) {
				if (el) {
					classes.push(...extract_classes(el, src_to_gen_map, gen_line_offsets, src_line_offsets));
				}
			}
			break;
		}

		case 'ConditionalExpression': {
			// Conditional: class={@show ? 'active' : 'inactive'}
			if (node.consequent) {
				classes.push(
					...extract_classes(node.consequent, src_to_gen_map, gen_line_offsets, src_line_offsets),
				);
			}
			if (node.alternate) {
				classes.push(
					...extract_classes(node.alternate, src_to_gen_map, gen_line_offsets, src_line_offsets),
				);
			}
			break;
		}

		case 'LogicalExpression': {
			// Logical: class={[@show && 'active']}
			if (node.operator === '&&' && node.right) {
				classes.push(
					...extract_classes(node.right, src_to_gen_map, gen_line_offsets, src_line_offsets),
				);
			} else if (node.operator === '||') {
				if (node.left) {
					classes.push(
						...extract_classes(node.left, src_to_gen_map, gen_line_offsets, src_line_offsets),
					);
				}
				if (node.right) {
					classes.push(
						...extract_classes(node.right, src_to_gen_map, gen_line_offsets, src_line_offsets),
					);
				}
			}
			break;
		}
	}

	return classes;
}

/**
 * Create Volar mappings by walking the transformed AST
 * @param {AST.Node} ast - The transformed AST
 * @param {AST.Program} ast_from_source - The original AST from source
 * @param {string} source - Original source code
 * @param {string} generated_code - Generated code (returned in output, not used for searching)
 * @param {RawSourceMap} source_map - Esrap source map for accurate position lookup
 * @param {PostProcessingChanges } post_processing_changes - Optional post-processing changes
 * @param {number[]} line_offsets - Pre-computed line offsets array for generated code
 * @param {CompileError[]} [errors]
 * @returns {Omit<VolarMappingsResult, 'errors' | 'sourceAst'>}
 */
export function convert_source_map_to_mappings(
	ast,
	ast_from_source,
	source,
	generated_code,
	source_map,
	post_processing_changes,
	line_offsets,
	errors = [],
) {
	/** @type {CodeMapping[]} */
	const mappings = [];
	let isImportDeclarationPresent = false;

	const src_line_offsets = build_source_line_offsets(source);
	const gen_line_offsets = build_line_offsets(generated_code);

	const [src_to_gen_map, , source_line_generated_map] = build_src_to_gen_map(
		source_map,
		post_processing_changes,
		line_offsets,
		generated_code,
		errors.length > 0,
	);

	const marker_line = unchecked_marker_line(source);
	/**
	 * @param {number} column
	 * @param {number} [line]
	 */
	const markers = (column, line = marker_line) =>
		(src_to_gen_map.get(`${line}:${column}`) ?? []).map(({ line, column }) =>
			loc_to_offset(line, column, gen_line_offsets),
		);
	const uncheckedRanges = unchecked_ranges(markers(0), markers(1), markers(2), markers(3));

	/** @type {MappingToken[]} */
	const tokens = [];
	const source_tokens = get_source_tokens(ast_from_source, source);
	/** @type {CssSourceRegion[]} */
	const css_regions = [];
	/** @type {CssElementInfo} */
	const css_element_info = new Map();
	/** @type {ScriptSourceRegion[]} */
	const script_regions = [];
	/** @type {Map<string, string>} */
	const authored_span_nodes = new Map();

	visit_source_ast(ast_from_source, src_line_offsets, {
		regions: css_regions,
		css_element_info,
		script_regions,
		authored_span_nodes,
	});

	/**
	 * TypeScript reports some errors on a whole call or parenthesized expression
	 * (TS2349 on a callee, TS2488 on a spread argument, TS1345 on a `void`
	 * condition), and Volar drops a diagnostic whose end no mapping covers.
	 * Only the author's nodes get this mapping: the compiler also generates
	 * calls and parentheses with source locations (Vue's `defineVaporComponent`
	 * wrapper, the parentheses around a compiled `@if`), and errors in those
	 * would otherwise be reported on the author's code. A node counts as the
	 * author's when the source has one of the same type and span, and its
	 * callee or wrapped expression matches too.
	 *
	 * What is in the author's parentheses can be a node the compiler put around
	 * authored code (see {@link covered_span}), as in `on && (<Bar />)`. That code
	 * prints longer than it is, so only the parentheses are mapped.
	 * @param {AST.Node} node
	 * @param {AST.Node} inner the callee or the wrapped expression
	 */
	function push_authored_span_mapping(node, inner) {
		const covers = covered_span(inner);
		if (covers) {
			const authored = has_location(node) ? authored_span_nodes.get(span_key(node)) : undefined;
			if (authored?.endsWith(`:${covers.start}:${covers.end}`)) {
				push_literal_mappings(node, '(', ')');
			}
			return;
		}
		if (
			!has_location(node) ||
			!has_location(inner) ||
			authored_span_nodes.get(span_key(node)) !== span_key(inner) ||
			!has_source_map_boundaries(node, src_to_gen_map)
		) {
			return;
		}
		mappings.push(
			start_at_own_text(
				get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, mapping_data_verify_only),
				node,
			),
		);
	}

	/**
	 * The leftmost names `start_at_own_text` looked up in this conversion.
	 * @type {Map<AST.Node, string | undefined>}
	 */
	const leftmost_names = new Map();

	/**
	 * Start a node's mapping where the node's own text is printed. A platform's
	 * AST pass can wrap a node in a call that has the node's location, so that
	 * hover and diagnostics on the call land on the authored text (Octane wraps
	 * a template read in a type-only helper). The call starts at the same source
	 * position and is printed first, so the node's first generated position is
	 * the call's callee, and the mapping covered `read(` too (#1392). Used for
	 * member expressions, `new` expressions, and authored calls and parentheses.
	 *
	 * Of the generated positions for the node's start inside the mapping, take
	 * the last where the printed code has the node's whole source text, apart
	 * from whitespace, or else the last where it has the node's leftmost
	 * identifier as the printer spells it (`\u0061` as `a`). The last, since a
	 * wrapper comes before the node, even one whose callee starts with the node's
	 * text (`a.b(a.b)`), and the positions after the node's own are those of its
	 * leftmost parts, whose text is shorter and doesn't start with the name
	 * either, since the printer never puts an identifier there in parentheses.
	 * A node printed otherwise keeps its mapping: its printed text can start with
	 * parentheses of its own (`/x/.test(s)` prints `(/x/).test(s)`), and only the
	 * whole text tells them from a wrapper's. A node longer than
	 * `OWN_TEXT_MAX_LENGTH` isn't compared, so a long member chain doesn't
	 * compare its whole text for each of its members.
	 * @param {CodeMapping} mapping
	 * @param {AST.Node} node
	 * @returns {CodeMapping}
	 */
	function start_at_own_text(mapping, node) {
		const positions =
			node.loc && src_to_gen_map.get(`${node.loc.start.line}:${node.loc.start.column}`);
		if (!positions || positions.length < 2) return mapping;
		const generated_start = mapping.generatedOffsets[0];
		const generated_end = generated_start + mapping.generatedLengths[0];
		const offsets = positions
			.map((position) => loc_to_offset(position.line, position.column, gen_line_offsets))
			.filter((offset) => offset >= generated_start && offset < generated_end);
		const node_start = /** @type {number} */ (node.start);
		const node_end = /** @type {number} */ (node.end);
		let start =
			node_end - node_start <= OWN_TEXT_MAX_LENGTH
				? offsets.findLast((offset) => prints_source(offset, node_start, node_end))
				: undefined;
		if (start === undefined) {
			const name = leftmost_name(node, leftmost_names);
			if (name !== undefined) {
				start = offsets.findLast((offset) => generated_code.startsWith(name, offset));
			}
		}
		if (start !== undefined && start > generated_start) {
			mapping.generatedOffsets = [start];
			mapping.generatedLengths = [generated_end - start];
		}
		return mapping;
	}

	/**
	 * Whether the printed code at `offset` has the source text from `start` to
	 * `end`, apart from whitespace.
	 * @param {number} offset
	 * @param {number} start
	 * @param {number} end
	 * @returns {boolean}
	 */
	function prints_source(offset, start, end) {
		let generated = offset;
		for (let index = start; index < end; index++) {
			if (regex_whitespace.test(source[index])) continue;
			while (regex_whitespace.test(generated_code[generated] ?? '')) generated++;
			if (generated_code[generated] !== source[index]) return false;
			generated++;
		}
		return true;
	}

	/** @type {Map<string, number>} */
	const generated_position_indexes = new Map();
	/**
	 * How many tokens start at each source position with each text, counted
	 * before the tokens are mapped. A token with a `generatedLoc` stands for
	 * another source position of a name printed once (a dynamic tag's closing
	 * name), so it isn't counted.
	 * @type {Map<string, number>}
	 */
	const token_counts = new Map();

	/**
	 * How often the literal that starts at a source offset has been mapped.
	 * @type {Map<number, number>}
	 */
	const literal_counts = new Map();

	/**
	 * @param {MappingToken} token
	 * @returns {string}
	 */
	function token_key(token) {
		const { start } = token.generatedLoc ?? token.loc;
		return `${start.line}:${start.column}:${token.generated}`;
	}

	/**
	 * When a transform expands one source identifier into multiple generated
	 * identifiers (e.g. `import { foo } from server` -> `const foo =
	 * _$_server_$_.foo`), esrap records multiple generated positions for the
	 * same source location. Keep token mappings in generated-order by consuming
	 * the next matching generated token instead of always using the first one.
	 *
	 * A call printed around a node with the node's location, as a platform's
	 * AST pass can make (#1392), starts at the same source position, and its
	 * callee can start with the token's text: `read(re)`, `count(count)`,
	 * `a.read(a.re)` for `a`. The node itself also maps its end there, so the
	 * positions whose text ends where the token's source ends are taken first,
	 * for a token that no other token shares its start and text with. Tokens
	 * that do keep taking the positions in order, one each.
	 * @param {MappingToken} token
	 * @returns {{ line: number; column: number }}
	 */
	function get_generated_position_for_token(token) {
		const generated_loc = token.generatedLoc ?? token.loc;
		const key = `${generated_loc.start.line}:${generated_loc.start.column}`;
		const positions = src_to_gen_map.get(key);
		if (!positions || positions.length === 0) {
			throw new Error(`No source map entry for position "${key}"`);
		}

		const matching_positions = positions.filter((position) => {
			const offset = loc_to_offset(position.line, position.column, gen_line_offsets);
			return generated_code.startsWith(token.generated, offset);
		});
		const end = generated_loc.end;
		const end_offsets =
			matching_positions.length > 1 && end && (token_counts.get(token_key(token)) ?? 0) <= 1
				? new Set(
						(src_to_gen_map.get(`${end.line}:${end.column}`) ?? []).map((position) =>
							loc_to_offset(position.line, position.column, gen_line_offsets),
						),
					)
				: null;
		const own_positions = end_offsets
			? matching_positions.filter((position) =>
					end_offsets.has(
						loc_to_offset(position.line, position.column, gen_line_offsets) +
							token.generated.length,
					),
				)
			: [];
		const candidates =
			own_positions.length > 0
				? own_positions
				: matching_positions.length > 0
					? matching_positions
					: positions;
		const index_key = token_key(token);
		const index = generated_position_indexes.get(index_key) ?? 0;
		generated_position_indexes.set(index_key, index + 1);

		return candidates[Math.min(index, candidates.length - 1)];
	}

	/**
	 * A comment's end can share a source coordinate with the next declaration,
	 * and synthetic file pragmas can share offset zero with the first export.
	 * Select the position that actually prints this node's opening text instead
	 * of treating the first source-map entry as an unambiguous boundary.
	 * @param {AST.Position} position
	 * @param {string} text
	 * @param {number} [skip] how many positions that print the text to pass over,
	 *   as long as another follows
	 * @returns {number | undefined}
	 */
	function generated_offset_for_text(position, text, skip = 0) {
		const positions = src_to_gen_map.get(`${position.line}:${position.column}`);
		/** @type {number | undefined} */
		let found;
		for (const generated of positions ?? []) {
			const offset = loc_to_offset(generated.line, generated.column, gen_line_offsets);
			if (!generated_code.startsWith(text, offset)) continue;
			found = offset;
			if (skip-- === 0) break;
		}
		return found;
	}

	/**
	 * @param {AST.NodeWithLocation} node
	 * @param {string} start_text
	 * @returns {CodeMapping | undefined}
	 */
	function declaration_mapping(node, start_text) {
		const start = generated_offset_for_text(node.loc.start, start_text);
		if (start === undefined) return;
		const positions = src_to_gen_map.get(`${node.loc.end.line}:${node.loc.end.column}`);
		for (const generated of positions ?? []) {
			const end = loc_to_offset(generated.line, generated.column, gen_line_offsets);
			if (end < start) continue;
			return {
				sourceOffsets: [node.start],
				lengths: [node.end - node.start],
				generatedOffsets: [start],
				generatedLengths: [end - start],
				data: { ...mapping_data_verify_only, customData: {} },
			};
		}
	}

	/**
	 * Map an import declaration as a whole: its start, its end, and the start of
	 * the line after it, as points of one mapping. Volar maps a range only when
	 * both ends fall in one mapping. TypeScript reports an import whose names are
	 * all unused on the whole declaration, and Organize Imports replaces or
	 * deletes imports up to the start of the next line. The points have no
	 * length, so the names inside keep their own mappings, and an unused name is
	 * still reported on the name. An import that the printer could not write as
	 * written ends with `;`, and the end point includes it, with or without a `;`
	 * in the source.
	 *
	 * The editor output writes an import as written (`ImportDeclaration` in
	 * `tsx_with_ts_locations`), and then the start point is the whole import
	 * instead: a quick fix that removes one name also deletes the text between
	 * the names, which no token covers, in an edit of its own (#1025). The text
	 * is the same in both files, so every offset in it maps to itself.
	 *
	 * An import gets the mapping only when its names are the source's: a name
	 * the compiler adds has no location, and Organize Imports would copy it into
	 * the source.
	 * @param {(AST.ImportDeclaration | AST.TSRXImportDeclaration) & AST.NodeWithLocation} node
	 */
	function add_import_mapping(node) {
		if (!node.specifiers.every((specifier) => has_location(specifier))) return;
		const generated_start = generated_offset_for_text(node.loc.start, 'import');
		if (generated_start === undefined) return;
		const generated_end = generated_import_end(node, generated_start);
		if (generated_end === undefined) return;

		/** @type {CodeMapping} */
		const mapping = {
			sourceOffsets: [node.start, node.end],
			generatedOffsets: [generated_start, generated_end],
			lengths: [0, 0],
			generatedLengths: [0, 0],
			data: { ...mapping_data_verify_only, customData: {} },
		};
		add_line_point(mapping);
		const text = source.slice(node.start, node.end);
		if (
			generated_end === generated_start + text.length &&
			generated_code.startsWith(text, generated_start)
		) {
			mapping.lengths[0] = text.length;
			/** @type {number[]} */ (mapping.generatedLengths)[0] = text.length;
		}
		mappings.push(mapping);
	}

	/**
	 * Map a re-export's module string and an authored `;`, as an import's are.
	 * TypeScript 7 (`@tsrx/content-mapper`) applies an Organize Imports edit only
	 * inside one span of identical text, and joins neighbouring spans only when
	 * their features match, so a re-export written as it is then has one span,
	 * like an import (#1029).
	 * @param {AST.ExportAllDeclaration | AST.ExportNamedDeclaration} node
	 * @param {(node: AST.Node) => void} visit
	 */
	function add_re_export_source_mappings(node, visit) {
		if (!has_location(node) || !node.source) return;
		visit(node.source);
		if (source[node.end - 1] === ';') {
			tokens.push({
				source: ';',
				generated: ';',
				loc: {
					start: { line: node.loc.end.line, column: node.loc.end.column - 1 },
					end: node.loc.end,
				},
				metadata: {},
			});
		}
	}

	/**
	 * Add the start of the next line to the points of a whole-statement mapping,
	 * when the rest of the line after the statement is the same in both files:
	 * only spaces, or the comments the type-only print writes after an import
	 * or a re-export as written. Organize Imports replaces or deletes imports and
	 * re-exports up to the start of the next line. Other text there, such as
	 * code, or a comment a printer leaves out, is not the same in the generated
	 * code, and an edit up to the next line would delete it.
	 * @param {CodeMapping} mapping Points: the statement's start, then its end.
	 */
	function add_line_point(mapping) {
		const source_rest = rest_of_line(source, mapping.sourceOffsets[1]);
		const generated_rest = rest_of_line(generated_code, mapping.generatedOffsets[1]);
		if (!source_rest || !generated_rest || source_rest.text !== generated_rest.text) return;
		mapping.sourceOffsets.push(source_rest.next);
		mapping.generatedOffsets.push(generated_rest.next);
		mapping.lengths.push(0);
		mapping.generatedLengths?.push(0);
	}

	/**
	 * The generated offset where an import ends, after its `;`. The printer
	 * records the import's end after the `;`. When the printer adds a `;` that
	 * the source does not have, the end of the module string maps to the
	 * generated position before it, and esrap (2.4.2) records that position
	 * first. An import the editor's code doesn't print as written, such as one
	 * with an escaped name, ends that way.
	 * @param {(AST.ImportDeclaration | AST.TSRXImportDeclaration) & AST.NodeWithLocation} node
	 * @param {number} generated_start
	 * @returns {number | undefined}
	 */
	function generated_import_end(node, generated_start) {
		const { line, column } = node.loc.end;
		for (const generated of src_to_gen_map.get(`${line}:${column}`) ?? []) {
			const end = loc_to_offset(generated.line, generated.column, gen_line_offsets);
			if (end <= generated_start) continue;
			return generated_code[end] === ';' ? end + 1 : end;
		}
	}

	/** @param {AST.ExportNamedDeclaration | AST.ExportDefaultDeclaration | AST.ExportAllDeclaration | AST.TSImportEqualsDeclaration} node */
	function add_export_mapping(node) {
		if (!has_location(node)) return;
		const mapping = declaration_mapping(node, EXPORT_KEYWORD);
		if (mapping) {
			const declaration =
				node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration'
					? node.declaration
					: null;
			const end = mapping.generatedOffsets[0] + mapping.generatedLengths[0];
			// A semicolon-free source declaration shares its end with its last
			// expression. The first map entry then precedes the statement's emitted
			// semicolon. Block declarations are different: a following `;` is an
			// empty statement, not part of TypeScript's declaration range.
			if (
				generated_code[end] === ';' &&
				(!declaration || !BLOCK_DECLARATION_TYPES.has(declaration.type))
			) {
				mapping.generatedLengths[0]++;
			}
			// Full declaration queries need both endpoints in the same Volar
			// mapping, not a linear claim over the generated body. A transformed
			// component can contain synthetic imports, tags, and helper calls that
			// must not acquire source locations merely because it is exported.
			const generated_start = mapping.generatedOffsets[0];
			const generated_end = generated_start + mapping.generatedLengths[0];
			mapping.sourceOffsets = [node.start, node.end];
			mapping.generatedOffsets = [generated_start, generated_end];
			mapping.lengths = [0, 0];
			mapping.generatedLengths = [0, 0];
			// Organize Imports also sorts and joins re-exports.
			if (
				node.type === 'ExportAllDeclaration' ||
				(node.type === 'ExportNamedDeclaration' && node.source)
			) {
				add_line_point(mapping);
			}
			mappings.push(mapping);
		}
		tokens.push({
			source: EXPORT_KEYWORD,
			generated: EXPORT_KEYWORD,
			loc: {
				start: node.loc.start,
				end: {
					line: node.loc.start.line,
					column: node.loc.start.column + EXPORT_KEYWORD.length,
				},
			},
			metadata: {},
		});
	}

	/**
	 * Needed for a mapping that includes the computed brackets for diagnostics.
	 * @param {AST.MethodDefinition | AST.PropertyDefinition | AST.Property} node
	 * @returns {void}
	 */
	function set_bracket_computed_mapping(node) {
		if (!has_location(node.key)) return;
		const open = find_source_token(source_tokens, '[', node.key.start, 'before');
		const close = find_source_token(source_tokens, ']', node.key.end, 'after');
		if (!open?.loc || !close?.loc) return;
		push_verify_only_span_mapping({
			start: open.start,
			end: close.end,
			loc: { start: open.loc.start, end: close.loc.end },
		});
	}

	/** @type {Set<number>} */
	const type_queries = new Set();

	/**
	 * Map the `typeof` of each `typeof Header` that stands for a `Header` in a
	 * `renders` type, where TypeScript reports on it (TS2344), to its start.
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_type_query_mapping(node) {
		if (!has_location(node)) return;
		const { line, column } = node.loc.start;
		for (const position of src_to_gen_map.get(`${line}:${column}`) ?? []) {
			const start =
				loc_to_offset(position.line, position.column, gen_line_offsets) - 'typeof '.length;
			if (type_queries.has(start) || !generated_code.startsWith('typeof ', start)) continue;
			type_queries.add(start);
			mappings.push({
				sourceOffsets: [node.start],
				generatedOffsets: [start],
				lengths: [node.end - node.start],
				generatedLengths: ['typeof'.length],
				data: { ...mapping_data_verify_only, customData: {} },
			});
		}
	}

	/**
	 * Map the braces around a child that the type-only output passes through a
	 * helper (see `add_component_types`) to the child: TypeScript reports a child
	 * its component doesn't take on the braces.
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_wrapped_child_mapping(node) {
		if (!has_location(node)) return;
		const at = (
			/** @type {AST.Position} */ { line, column },
			/** @type {string} */ text,
			shift = 0,
		) =>
			(src_to_gen_map.get(`${line}:${column}`) ?? [])
				.map((position) => loc_to_offset(position.line, position.column, gen_line_offsets) + shift)
				.find((offset) => generated_code.startsWith(text, offset));
		const start = at(node.loc.start, '{');
		const end = at(node.loc.end, '}', -1);
		if (start === undefined || end === undefined) return;
		const data = { ...mapping_data_verify_only, customData: {} };
		mappings.push(
			node.innerComments
				? // Only the ends: the comment in the braces has a place of its own.
					{
						sourceOffsets: [node.start, node.end],
						lengths: [0, 0],
						generatedOffsets: [start, end + 1],
						generatedLengths: [0, 0],
						data,
					}
				: {
						sourceOffsets: [node.start],
						lengths: [node.end - node.start],
						generatedOffsets: [start],
						generatedLengths: [end + 1 - start],
						data,
					},
		);
		// The `{` and the helper after it start at the same place in the source, so
		// the TypeScript 7 content mapper would leave the `{` out, and an error on
		// it would go to the end of the child before. Volar ignores this mapping.
		mappings.push({
			sourceOffsets: [node.start],
			lengths: [1],
			generatedOffsets: [start],
			generatedLengths: [1],
			data: { customData: {} },
		});
	}

	/**
	 * Map the start and the end of each node the compiler put around authored code
	 * (see {@link covered_span}) to that code's, as the points of one mapping (see
	 * {@link push_points_mapping}). Volar drops an error unless both of its ends
	 * map, and code that ends with such a node ends where it does: `[<Bar />]`,
	 * `[() => <Bar />]`. The TypeScript 7 mapper needs text to map instead: a call
	 * has its callee, and the `(` and `!` of `(value)!` get a mapping with no Volar
	 * feature.
	 * @returns {void}
	 */
	function push_cover_mappings() {
		const start_line = marker_line + 1;
		/** @type {Array<{ source: number, generated: number, is_start: boolean }>} */
		const points = [];
		for (const [key, positions] of src_to_gen_map) {
			const line = Number.parseInt(key);
			if (line < start_line) continue;
			const at = Number(key.slice(key.indexOf(':') + 1));
			for (const { line: generated_line, column } of positions) {
				const generated = loc_to_offset(generated_line, column, gen_line_offsets);
				points.push({ source: at, generated, is_start: line === start_line });
			}
		}
		points.sort((a, b) => a.generated - b.generated);
		/** @type {typeof points} */
		const starts = [];
		for (const point of points) {
			if (point.is_start) {
				starts.push(point);
				continue;
			}
			const start = starts.pop();
			if (!start) continue;
			mappings.push({
				sourceOffsets: [start.source, point.source],
				generatedOffsets: [start.generated, point.generated],
				lengths: [0, 0],
				generatedLengths: [0, 0],
				data: { ...mapping_data_verify_only, customData: {} },
			});
			if (generated_code[start.generated] !== '(') continue;
			const length = point.source - start.source;
			mappings.push({
				sourceOffsets: [start.source, start.source],
				generatedOffsets: [start.generated, point.generated - 1],
				lengths: [length, length],
				generatedLengths: [1, 1],
				data: { customData: {} },
			});
		}
	}

	/**
	 * Map the keyword after a node the compiler put around authored code. esrap
	 * locates a keyword only after a node with a location, which such a node lacks.
	 * @param {string} text
	 * @param {number} end where the authored code ends
	 * @returns {void}
	 */
	function push_keyword_after_cover(text, end) {
		const keyword = find_source_token(source_tokens, text, end, 'after');
		const cover_end = markers(end, marker_line + 2).find((offset) =>
			generated_code.startsWith(` ${text} `, offset),
		);
		if (!keyword || cover_end === undefined) return;
		mappings.push({
			sourceOffsets: [keyword.start],
			generatedOffsets: [cover_end + 1],
			lengths: [text.length],
			generatedLengths: [text.length],
			data: { ...mapping_data, customData: {} },
		});
	}

	/**
	 * A verify-only mapping over a node's whole span, for a diagnostic
	 * TypeScript reports on all of it.
	 * @param {AST.Node | AST.NodeWithLocation | null | undefined} node
	 * @returns {void}
	 */
	function push_verify_only_span_mapping(node) {
		if (!has_location(node) || !has_source_map_boundaries(node, src_to_gen_map)) return;
		mappings.push(
			get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, mapping_data_verify_only),
		);
	}

	/**
	 * Map a `typeof __this` that stands for an authored `this` type (see
	 * `type_this_in_generated_generators`) from its `typeof`, where TypeScript
	 * reports on a type that starts with it (TS2536 on `this['missing']`).
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_this_type_mapping(node) {
		if (!has_location(node)) return;
		const { line, column } = node.loc.start;
		const text = `typeof ${/** @type {any} */ (node).exprName.name}`;
		for (const position of src_to_gen_map.get(`${line}:${column}`) ?? []) {
			const start =
				loc_to_offset(position.line, position.column, gen_line_offsets) - 'typeof '.length;
			if (start < 0 || !generated_code.startsWith(text, start)) continue;
			mappings.push({
				sourceOffsets: [node.start],
				generatedOffsets: [start],
				lengths: [node.end - node.start],
				generatedLengths: [text.length],
				data: { ...mapping_data_verify_only, customData: {} },
			});
			return;
		}
	}

	/**
	 * Map the start and the end of a node as the two points of one mapping, for
	 * diagnostics only. Volar maps a range only when both of its ends fall in one
	 * mapping, and points have no length, so a range inside the node still maps
	 * through its own tokens.
	 * @param {AST.Node} node
	 * @param {string} start_text The text the node starts with.
	 * @returns {CodeMapping | undefined}
	 */
	function push_points_mapping(node, start_text) {
		if (!has_location(node)) return;
		const mapping = declaration_mapping(node, start_text);
		if (!mapping) return;
		const generated_start = mapping.generatedOffsets[0];
		mapping.sourceOffsets = [node.start, node.end];
		mapping.generatedOffsets = [generated_start, generated_start + mapping.generatedLengths[0]];
		mapping.lengths = [0, 0];
		mapping.generatedLengths = [0, 0];
		mappings.push(mapping);
		return mapping;
	}

	/**
	 * The text a type is printed with at its start.
	 * @param {AST.NodeWithLocation} node
	 * @returns {string}
	 */
	function type_start_text(node) {
		const { types } = /** @type {{ types?: AST.NodeWithLocation[] }} */ (
			/** @type {unknown} */ (node)
		);
		// The printer leaves out the `|` before a union's first type.
		const start = /[|&]/.test(source[node.start]) && types?.[0] ? types[0].start : node.start;
		regex_type_start.lastIndex = start;
		return regex_type_start.exec(source)?.[0] ?? '';
	}

	/**
	 * Map a type of more than one token for errors TypeScript reports on all of it
	 * (TS2536 on `T['x']`): its start and its end as the points of one mapping (see
	 * {@link push_points_mapping}). Its last token can be one that nothing maps,
	 * as the `]` here, and Volar drops an error unless both of its ends map.
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_type_mapping(node) {
		if (has_location(node)) push_points_mapping(node, type_start_text(node));
	}

	/**
	 * Map a list of type parameters or type arguments, for diagnostics only: its
	 * start, the start and the end of each type in it, and its end, as the points
	 * of one mapping (see {@link push_points_mapping}). TypeScript reports on one
	 * type (TS2344), on all the arguments (TS2558) and on the whole list (TS6205),
	 * and each starts and ends at one of these. A mapping over the list would map
	 * by offset, and the printer writes a list over several lines on one.
	 *
	 * The TypeScript 7 content mapper drops points. It gets the list and each type
	 * in it as spans with no Volar feature, and maps the tokens in them first.
	 * @param {AST.TSTypeParameterDeclaration | AST.TSTypeParameterInstantiation} node
	 * @returns {void}
	 */
	function push_type_list_mappings(node) {
		const list = has_location(node) && declaration_mapping(node, '<');
		if (!list) return;
		const spans = [list];
		for (const type of node.params) {
			const span = has_location(type) && declaration_mapping(type, type_start_text(type));
			if (span) spans.push(span);
		}
		for (const span of spans) mappings.push({ ...span, data: { customData: {} } });

		const points = spans
			.flatMap(
				({ sourceOffsets: [at], generatedOffsets: [generated], lengths, generatedLengths }) => [
					{ at, generated },
					{ at: at + lengths[0], generated: generated + generatedLengths[0] },
				],
			)
			.sort((a, b) => a.at - b.at);
		mappings.push({
			sourceOffsets: points.map(({ at }) => at),
			generatedOffsets: points.map(({ generated }) => generated),
			lengths: points.map(() => 0),
			generatedLengths: points.map(() => 0),
			data: list.data,
		});
	}

	/**
	 * Map a literal for errors TypeScript reports on all of it (TS2344 on the
	 * `{}` of `g<{}>()`, TS2322 on the `[]` of `[ {}, [] ]`), which the printer
	 * respaces. A mapping over the whole literal would also map every position
	 * inside it by offset, which is wrong wherever the printed text differs,
	 * for example after a comment the printer leaves out. Instead:
	 *
	 * - Its start and its end are the two points of one diagnostics-only
	 *   mapping (see {@link push_points_mapping}).
	 * - Its brackets are mapped with no Volar feature at all. The TypeScript 7
	 *   content mapper drops points, which have no length, but turns any
	 *   mapping into a span that places diagnostics, and joins a span without
	 *   features to its neighbours. Volar ignores a mapping without features;
	 *   with diagnostics on, a bracket's end would also catch a range that
	 *   starts right after it.
	 * @param {AST.Node} node
	 * @param {string} open
	 * @param {string} close
	 * @returns {void}
	 */
	function push_literal_mappings(node, open, close) {
		if (!has_location(node)) return;
		if (!push_points_mapping(node, open)) return;
		const opening = find_source_token(source_tokens, open, node.start, 'after');
		const closing = find_source_token(source_tokens, close, node.end, 'before');
		if (opening?.start !== node.start || closing?.end !== node.end) return;
		push_position_only_token(opening, open);
		push_position_only_token(closing, close);
	}

	/**
	 * Map a source token where the printer writes it, with no Volar feature, as
	 * a place for TypeScript 7 diagnostics (see {@link push_literal_mappings}).
	 * @param {Parse.Token} token
	 * @param {string} text
	 * @returns {void}
	 */
	function push_position_only_token(token, text) {
		if (!token.loc || generated_offset_for_text(token.loc.start, text) === undefined) return;
		tokens.push({ source: text, generated: text, loc: token.loc, metadata: {}, mappingData: {} });
	}

	/**
	 * Map a statement TypeScript reports on as a whole (TS7027 on an unreachable
	 * `break;`) like a literal: its start and its end, `;` included, as the
	 * points of one diagnostics-only mapping, and its keyword for TypeScript 7.
	 * Separate token mappings for the keyword and the `;` would lose to a mapping
	 * around the statement, such as an arrow function's, which holds both ends
	 * and maps them by offset.
	 * @param {AST.Node} node
	 * @param {string} keyword
	 * @returns {void}
	 */
	function push_statement_mappings(node, keyword) {
		if (!has_location(node)) return;
		const mapping = push_points_mapping(node, keyword);
		if (!mapping) return;
		if (source[node.end - 1] !== ';' && generated_code[mapping.generatedOffsets[1]] === ';') {
			mapping.generatedOffsets[1]++;
		}
		const token = find_source_token(source_tokens, keyword, node.start, 'after');
		if (token && token.start === node.start) push_position_only_token(token, keyword);
	}

	/**
	 * Map a type member TypeScript reports on as a whole (TS2374 on a duplicate
	 * index signature, TS7010 on a method without a return type) the same way: its
	 * start and its end as the points of one diagnostics-only mapping, and its
	 * first token for TypeScript 7, unless that is its name, which maps itself. The
	 * printer writes a `;` after each member, which TypeScript counts in the member.
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_member_mappings(node) {
		if (!has_location(node)) return;
		const first = source_tokens?.find((token) => token.start === node.start);
		if (!first) return;
		const text = source.slice(first.start, first.end);
		const mapping = push_points_mapping(node, text);
		if (!mapping) return;
		if (generated_code[mapping.generatedOffsets[1]] === ';') mapping.generatedOffsets[1]++;
		if (/** @type {{ key?: AST.Node }} */ (node).key?.start !== node.start) {
			push_position_only_token(first, text);
		}
	}

	/**
	 * Map the first `text` token at or after `from` that lies inside `node`.
	 * @param {string} text
	 * @param {number} from
	 * @param {AST.NodeWithLocation} node
	 * @returns {void}
	 */
	function push_source_keyword_token(text, from, node) {
		const keyword = find_source_token(source_tokens, text, from, 'after');
		if (keyword?.loc && keyword.start < node.end) {
			tokens.push({ source: text, generated: text, loc: keyword.loc, metadata: {} });
		}
	}

	/**
	 * Map a source token to the same text where the printer writes it. A token
	 * the printer leaves out or writes differently gets no mapping.
	 * @param {AST.SourceLocation | null | undefined} loc
	 * @param {string} text
	 * @param {Partial<CodeMapping['data']>} [data]
	 * @param {string} [written] The token in the source, if `text` differs from it.
	 * @returns {void}
	 */
	function push_printed_token(loc, text, data = mapping_data, written = text) {
		if (!loc || generated_offset_for_text(loc.start, text) === undefined) return;
		tokens.push({ source: written, generated: text, loc, metadata: {}, mappingData: data });
	}

	/**
	 * TypeScript reports unreachable code (TS7027) from the start of the first
	 * unreachable statement to the end of the last. Map the keyword that starts
	 * a statement, for diagnostics only.
	 * @param {AST.Node} node
	 * @param {string} keyword
	 * @returns {void}
	 */
	function push_statement_keyword_token(node, keyword) {
		if (!has_location(node)) return;
		const token = find_source_token(source_tokens, keyword, node.start, 'after');
		if (token?.start === node.start) {
			push_printed_token(token.loc, keyword, mapping_data_verify_only);
		}
	}

	/**
	 * Map the loop the output gives a reported jump that nothing can take
	 * (`do break; while (false);`, see `contain_reported_jumps_without_target`),
	 * at the jump's place: its start and end, as the two points of one mapping,
	 * to the jump's. TypeScript reports unreachable code (TS7027) from the
	 * loop's start, so the editor shows it from the jump, also when the loop
	 * is the last unreachable statement. The jump maps its own tokens.
	 * @param {AST.DoWhileStatement} node
	 * @returns {void}
	 */
	function push_contained_jump_mapping(node) {
		if (!has_location(node)) return;
		const start = generated_offset_for_text(node.loc.start, 'do');
		if (start === undefined) return;
		// The jump's keyword, its `;` and the loop's tail follow, with only
		// whitespace and comments between them.
		const keyword = node.body.type === 'BreakStatement' ? 'break' : 'continue';
		let at = skip_trivia(generated_code, start + 'do'.length);
		if (!generated_code.startsWith(keyword, at)) return;
		at = skip_trivia(generated_code, at + keyword.length);
		if (generated_code[at] === ';') at = skip_trivia(generated_code, at + 1);
		const tail = 'while (false);';
		if (!generated_code.startsWith(tail, at)) return;
		mappings.push({
			sourceOffsets: [node.start, node.end],
			lengths: [0, 0],
			generatedOffsets: [start, at + tail.length],
			generatedLengths: [0, 0],
			data: { ...mapping_data_verify_only, customData: {} },
		});
	}

	/**
	 * Map the start and the end of a statement as the two points of one
	 * mapping, for diagnostics only. TypeScript reports unreachable code
	 * (TS7027) on a whole loop, and Volar maps a range only when both of its
	 * ends fall in one mapping. A mapping over the whole statement would also
	 * contain every range inside it and map them by offset, which is wrong when
	 * the printed statement differs from the source (`for (;;)` is printed
	 * `for (; ; )`). The points have no length, so a diagnostic inside the
	 * statement maps through its own tokens.
	 * @param {AST.Node} node
	 * @param {string} keyword
	 * @returns {void}
	 */
	function push_statement_points_mapping(node, keyword) {
		if (!has_location(node)) return;
		const mapping = declaration_mapping(node, keyword);
		if (!mapping) return;
		const generated_start = mapping.generatedOffsets[0];
		mapping.sourceOffsets = [node.start, node.end];
		mapping.generatedOffsets = [generated_start, generated_start + mapping.generatedLengths[0]];
		mapping.lengths = [0, 0];
		mapping.generatedLengths = [0, 0];
		mappings.push(mapping);
	}

	/**
	 * Map a case clause's head, `case 1:` or `default:`, as the two points of
	 * one mapping, for diagnostics only: TypeScript reports a fallthrough
	 * (TS7029) from the clause's start to the end of its `:`, and the points
	 * hold no range inside the test.
	 * @param {AST.SwitchCase} node
	 * @returns {void}
	 */
	function push_case_head_mapping(node) {
		if (!has_location(node)) return;
		const keyword = node.test ? 'case' : 'default';
		const generated_start = generated_offset_for_text(node.loc.start, keyword);
		if (generated_start === undefined) return;
		const colon = find_source_token(source_tokens, ':', node.test?.end ?? node.start, 'after');
		if (!colon || colon.end > node.end) return;
		let generated_after = generated_start + keyword.length;
		if (node.test) {
			if (!has_location(node.test)) return;
			const { line, column } = node.test.loc.end;
			const end = (src_to_gen_map.get(`${line}:${column}`) ?? [])
				.map((position) => loc_to_offset(position.line, position.column, gen_line_offsets))
				.find((offset) => offset >= generated_start);
			if (end === undefined) return;
			generated_after = end;
		}
		const generated_colon = generated_code.indexOf(':', generated_after);
		if (generated_colon < 0 || generated_code.slice(generated_after, generated_colon).trim())
			return;
		mappings.push({
			sourceOffsets: [node.start, colon.end],
			generatedOffsets: [generated_start, generated_colon + 1],
			lengths: [0, 0],
			generatedLengths: [0, 0],
			data: { ...mapping_data_verify_only, customData: {} },
		});
	}

	/**
	 * How many comparisons of each case `push_case_comparison_mappings` has
	 * mapped, by the case's start: a switch inside a discriminant has a copy
	 * of each of its comparisons in every copy of that discriminant.
	 * @type {Map<number, number>}
	 */
	const case_comparison_counts = new Map();

	/**
	 * Map a comparison the compiler writes for a case of a template switch,
	 * `(d) === test` with a copy of the discriminant `d` (Solid's
	 * `<Match when>`), to the case's test. TypeScript reports a test that the
	 * discriminant can never equal (TS2367) on the whole comparison, and
	 * without this its start mapped to the discriminant, so the error covered
	 * everything from the `@switch` to the test.
	 *
	 * The `(` has the case's start as an empty location, so it is where the
	 * source map puts that position: the n-th time this case's comparison is
	 * visited, at the n-th such `(`. The comparison ends after the test and any
	 * parentheses the printer writes around it (`(d) === (t as T)`).
	 *
	 * - Its start and its end are the two points of one diagnostics-only
	 *   mapping to the test's ends (see {@link push_points_mapping}).
	 * - Its `(` maps to the test with no Volar feature, for TypeScript 7 (see
	 *   {@link push_literal_mappings}).
	 * @param {AST.BinaryExpression} node
	 * @returns {void}
	 */
	function push_case_comparison_mappings(node) {
		const { left, right: test } = node;
		if (left.type !== 'ParenthesizedExpression' || !has_location(left) || !has_location(test)) {
			return;
		}
		/** @param {AST.Position} position */
		const offsets = (position) =>
			[
				...new Set(
					(src_to_gen_map.get(`${position.line}:${position.column}`) ?? []).map((generated) =>
						loc_to_offset(generated.line, generated.column, gen_line_offsets),
					),
				),
			].sort((a, b) => a - b);
		const index = case_comparison_counts.get(left.start) ?? 0;
		case_comparison_counts.set(left.start, index + 1);
		const open = offsets(left.loc.start).filter((offset) => generated_code[offset] === '(')[index];
		if (open === undefined) return;
		const test_start = offsets(test.loc.start).find((offset) => offset > open);
		if (test_start === undefined || generated_code.lastIndexOf('===', test_start) <= open) return;
		const ends = offsets(test.loc.end);
		let index_of_end = ends.findIndex((offset) => offset > test_start);
		if (index_of_end < 0) return;
		// The source map puts the test's end both before and after each `)` the
		// printer adds around it.
		while (
			ends[index_of_end + 1] === ends[index_of_end] + 1 &&
			generated_code[ends[index_of_end]] === ')'
		) {
			index_of_end++;
		}
		const end = ends[index_of_end];
		mappings.push({
			sourceOffsets: [test.start, test.end],
			generatedOffsets: [open, end],
			lengths: [0, 0],
			generatedLengths: [0, 0],
			data: { ...mapping_data_verify_only, customData: {} },
		});
		mappings.push({
			sourceOffsets: [test.start],
			lengths: [test.end - test.start],
			generatedOffsets: [open],
			generatedLengths: [1],
			data: { customData: {} },
		});
		// Its last character maps to the test's as well where nothing else may: in
		// a later copy of a switch inside a discriminant, whose literal tests have
		// no mapping of their own, and at a bracket the printer writes (a `)` it
		// adds, the `}` of a function it reformats). A span this short would take
		// the place of the test's own last token. A character outside the BMP
		// takes both of its UTF-16 units.
		if (index > 0 || /[)\]}]/.test(generated_code[end - 1])) {
			const generated_length = is_low_surrogate(generated_code.charCodeAt(end - 1)) ? 2 : 1;
			const source_length = is_low_surrogate(source.charCodeAt(test.end - 1)) ? 2 : 1;
			mappings.push({
				sourceOffsets: [test.end - source_length],
				lengths: [source_length],
				generatedOffsets: [end - generated_length],
				generatedLengths: [generated_length],
				data: { customData: {} },
			});
		}
	}

	/** @param {number} code */
	function is_low_surrogate(code) {
		return code >= 0xdc00 && code <= 0xdfff;
	}

	/**
	 * Map the `}` that ends a block, for diagnostics only, so that unreachable
	 * code (TS7027) that ends with the block keeps its end.
	 * @param {AST.Node | null | undefined} node
	 * @returns {void}
	 */
	function push_block_end_token(node) {
		if (!has_location(node) || source[node.end - 1] !== '}') return;
		const token = find_source_token(source_tokens, '}', node.end, 'before');
		if (token?.end === node.end) push_printed_token(token.loc, '}', mapping_data_verify_only);
	}

	/**
	 * TypeScript reports some errors on a whole declaration, from its keyword
	 * (TS6199 when all its variables are unused, TS7027), and on a whole binding
	 * pattern, from its bracket (TS6198 when all its elements are unused).
	 * In a `@{` body these start where no other mapping covers (#1062).
	 * @param {AST.VariableDeclaration & AST.NodeWithLocation} node
	 * @returns {void}
	 */
	function push_declaration_keyword_tokens(node) {
		const keywords = node.declare ? ['declare', node.kind] : [node.kind];
		const bound = node.declarations[0]?.start ?? node.end;
		let from = node.start;
		for (const keyword of keywords) {
			// The printer writes `await using` as one piece.
			const [first, second] = keyword.split(' ');
			const token = find_source_token(source_tokens, first, from, 'after');
			if (!token?.loc) return;
			// The first keyword starts the declaration, which a declaration the
			// compiler adds with the location of other code does not.
			if (keyword === keywords[0] ? token.start !== node.start : token.start >= bound) return;
			if (second && !source.startsWith(keyword, token.start)) {
				push_split_keyword_mappings(token, second, bound, keyword);
				return;
			}
			if (!source.startsWith(keyword, token.start)) return;
			const { line, column } = token.loc.start;
			push_printed_token(
				{ start: token.loc.start, end: { line, column: column + keyword.length } },
				keyword,
			);
			from = token.start + keyword.length;
		}
	}

	/** @type {Map<number, number>} */
	const split_keyword_visits = new Map();

	/**
	 * Map the two words of `await using`, written apart (on two lines, or with
	 * a comment between them), each to its own place in the `await using` that
	 * the printer writes.
	 * @param {Parse.Token} first The first word's token
	 * @param {string} second The second word
	 * @param {number} bound Where the second word must start before
	 * @param {string} keyword Both words, as printed
	 * @returns {void}
	 */
	function push_split_keyword_mappings(first, second, bound, keyword) {
		const token = find_source_token(source_tokens, second, first.end, 'after');
		if (!token || token.start >= bound || !first.loc) return;
		// A declaration printed more than once (Solid prints an `@switch`
		// discriminant twice) is visited once for each copy, in order.
		const { line, column } = first.loc.start;
		const copies = (src_to_gen_map.get(`${line}:${column}`) ?? [])
			.map((position) => loc_to_offset(position.line, position.column, gen_line_offsets))
			.filter((offset) => generated_code.startsWith(keyword, offset));
		const visit = split_keyword_visits.get(first.start) ?? 0;
		split_keyword_visits.set(first.start, visit + 1);
		const generated = copies[Math.min(visit, copies.length - 1)];
		if (generated === undefined) return;
		for (const word of [first, token]) {
			const length = word.end - word.start;
			mappings.push({
				sourceOffsets: [word.start],
				lengths: [length],
				generatedOffsets: [word === first ? generated : generated + keyword.length - length],
				generatedLengths: [length],
				data: { ...mapping_data, customData: {} },
			});
		}
	}

	/**
	 * Map the modifiers of a class member or a parameter property, which the
	 * printer writes in the source's order (see `member_modifiers`), or of a type
	 * parameter. TypeScript reports an error in their combination at one of them:
	 * TS1243 at `async` in `abstract async m()`, TS1029 at `static` in
	 * `accessor static x`, TS1274 at the `in` of a function's `<in T>`.
	 * @param {AST.Node} node
	 * @returns {void}
	 */
	function push_modifier_tokens(node) {
		for (const modifier of member_modifiers(node, source) ?? []) {
			const start = offset_to_line_col(modifier.start, src_line_offsets);
			push_printed_token(
				{ start, end: { line: start.line, column: start.column + modifier.text.length } },
				modifier.text,
			);
		}
	}

	/**
	 * Map the opening or the closing bracket of a binding pattern.
	 * @param {AST.ObjectPattern | AST.ArrayPattern} node
	 * @param {'open' | 'close'} side
	 * @returns {void}
	 */
	function push_pattern_bracket_token(node, side) {
		if (!has_location(node)) return;
		const [open, close] = node.type === 'ObjectPattern' ? ['{', '}'] : ['[', ']'];
		const opening = find_source_token(source_tokens, open, node.start, 'after');
		if (opening?.start !== node.start) return;
		if (side === 'open') {
			push_printed_token(opening.loc, open);
			return;
		}
		const children = node.type === 'ObjectPattern' ? node.properties : node.elements;
		const last = children.findLast((child) => has_location(child));
		const closing = find_source_token(source_tokens, close, last?.end ?? opening.end, 'after');
		if (closing && closing.end <= node.end) push_printed_token(closing.loc, close);
	}

	/**
	 * TypeScript reports some errors on a whole statement, up to its `;` (TS7027
	 * on unreachable code), and Volar drops a diagnostic whose end no mapping
	 * covers. Map the `;` the printer writes after a statement: an authored one
	 * to itself, and one the printer adds to the end of the statement, after
	 * its last expression, or, where nothing printed in the statement ends there
	 * (`return <div></div>` printed as `return b__static1;`), before the end of
	 * the printed statement. The statement's last expression can be printed
	 * elsewhere too, as an element hoisted out of a `return` is: only a `;` after
	 * `after`, where the statement is printed, is the statement's (#1324).
	 * @param {AST.Node} node
	 * @param {number} [after] A generated offset the statement's `;` comes after
	 * @param {Partial<CodeMapping['data']>} [data]
	 * @returns {void}
	 */
	function push_statement_end_mapping(node, after = -1, data = mapping_data_verify_only) {
		if (!has_location(node)) return;
		const authored = source[node.end - 1] === ';';
		const { line, column } = node.loc.end;
		const ends = (src_to_gen_map.get(`${line}:${column}`) ?? []).map((generated) =>
			loc_to_offset(generated.line, generated.column, gen_line_offsets),
		);
		/** @param {number} offset */
		const is_semicolon = (offset) => offset > after && generated_code[offset] === ';';
		const semicolon = authored
			? ends.map((end) => end - 1).find(is_semicolon)
			: (ends.find(is_semicolon) ?? ends.map((end) => end - 1).find(is_semicolon));
		if (semicolon !== undefined) {
			mappings.push({
				sourceOffsets: [authored ? node.end - 1 : node.end],
				lengths: [authored ? 1 : 0],
				generatedOffsets: [semicolon],
				generatedLengths: [1],
				data: { ...data, customData: {} },
			});
		}
	}

	/**
	 * A quick fix that adds a declaration before a statement, such as Add
	 * missing function declaration, inserts it at the start of the statement's
	 * line. A `return` the compiler adds around a template's output has no
	 * source text, so map the start of its line to the start of the output's
	 * line, when the output starts its line (#1027). The indentation maps too
	 * when it is the same text in both files.
	 * @param {AST.ReturnStatement} node
	 * @returns {void}
	 */
	function push_output_line_start_mapping(node) {
		const output = node.argument;
		if (!has_location(output)) return;
		const source_line_start = src_line_offsets[output.loc.start.line - 1];
		const source_indent = source.slice(source_line_start, output.start);
		if (!/^[ \t]*$/.test(source_indent)) return;
		const { line, column } = output.loc.start;
		for (const generated of src_to_gen_map.get(`${line}:${column}`) ?? []) {
			const line_start = gen_line_offsets[generated.line - 1];
			const before = generated_code.slice(line_start, line_start + generated.column);
			const match = /^([ \t]*)return[ \t]+$/.exec(before);
			if (!match) continue;
			const length = match[1] === source_indent ? source_indent.length : 0;
			mappings.push({
				sourceOffsets: [source_line_start],
				lengths: [length],
				generatedOffsets: [line_start],
				generatedLengths: [length],
				data: { ...mapping_data_verify_only, customData: {} },
			});
			return;
		}
	}

	/** @type {Set<string>} */
	const mapped_comments = new Set();

	/** @type {number | undefined} */
	let header_end;

	/**
	 * Whether a comment printed as written is a `/// <reference …/>` that
	 * TypeScript reads as one in the source: a file's leading comments are its
	 * directives. After a statement it is an ordinary comment, yet the output can
	 * still print it first (`;` prints nothing, and a platform guard can be
	 * specialized away), where it would be read as a directive. Read from the
	 * source text, which the specialized tree doesn't keep.
	 * @param {AST.CommentWithLocation} comment
	 * @returns {boolean}
	 */
	function is_source_reference_directive(comment) {
		if (comment.type !== 'Line' || !/^\/\s*<reference\s.*\/>/.test(comment.value)) return false;
		header_end ??= leading_comments_end();
		return comment.end <= header_end;
	}

	/**
	 * Where the source's leading comments end: past a hashbang, whitespace and
	 * comments, at its first token.
	 * @returns {number}
	 */
	function leading_comments_end() {
		let at = source.startsWith('#!') ? line_end(2) : 0;
		while (at < source.length) {
			if (regex_whitespace.test(source[at])) {
				at++;
			} else if (source.startsWith('//', at)) {
				at = line_end(at + 2);
			} else if (source.startsWith('/*', at)) {
				const close = source.indexOf('*/', at + 2);
				if (close === -1) return at;
				at = close + 2;
			} else {
				break;
			}
		}
		return at;
	}

	/**
	 * Where the line holding `at` ends.
	 * @param {number} at
	 * @returns {number}
	 */
	function line_end(at) {
		while (at < source.length && !'\n\r\u2028\u2029'.includes(source[at])) at++;
		return at;
	}

	/**
	 * @param {Partial<Pick<AST.Node, 'leadingComments' | 'trailingComments' | 'innerComments' | 'comments'>> | null | undefined} node
	 * @returns {void}
	 */
	function add_preserved_comment_mappings(node) {
		if (!node) return;

		for (const comments of [
			node.leadingComments,
			node.trailingComments,
			node.innerComments,
			node.comments,
		]) {
			if (!Array.isArray(comments)) continue;

			for (const comment of comments) {
				if (!has_location(comment) || !should_preserve_jsx_tooling_comment(comment)) continue;

				const comment_key = `${comment.start}:${comment.end}`;
				if (mapped_comments.has(comment_key)) continue;
				mapped_comments.add(comment_key);

				const text = format_comment(comment);
				const start = generated_offset_for_text(comment.loc.start, text);
				// A stripped or moved comment must not claim another node's shared
				// source coordinate. The printer writes this exact formatted text.
				if (start === undefined) continue;
				// TypeScript completes inside a comment printed as written, such as
				// the `/** */` template after `/**` and JSDoc tags (#1066), and
				// navigates from the path of a triple-slash directive printed as
				// written (`mapping_data_reference_directive`).
				const as_written = text === source.slice(comment.start, comment.end);
				mappings.push({
					sourceOffsets: [comment.start],
					lengths: [comment.end - comment.start],
					generatedOffsets: [start],
					generatedLengths: [text.length],
					data: {
						...(!as_written
							? mapping_data_verify_only
							: is_source_reference_directive(comment)
								? mapping_data_reference_directive
								: mapping_data_verify_complete),
						customData: {},
					},
				});
			}
		}
	}

	/**
	 * Map the comments after an import or a re-export on its line, which the
	 * type-only print writes as written, with the mapping data of the import's
	 * tokens. TypeScript 7 (`@tsrx/content-mapper`) applies an edit only inside
	 * one span of identical text, and joins neighbouring spans only when their
	 * features match, so the whole line of such an import is then one span.
	 * The comments then do not also get a verification-only mapping.
	 * @param {AST.Node} node
	 */
	function add_line_comments_mapping(node) {
		if (!is_organized_import(node)) return;
		const comments = get_line_comments_after(node, source);
		if (comments.length === 0) return;
		const start = comments[0].start;
		const text = source.slice(start, comments[comments.length - 1].end);
		const generated_start = generated_offset_for_text(comments[0].loc.start, text);
		if (generated_start === undefined) return;
		for (const comment of comments) {
			mapped_comments.add(`${comment.start}:${comment.end}`);
		}
		mappings.push({
			sourceOffsets: [start],
			lengths: [text.length],
			generatedOffsets: [generated_start],
			generatedLengths: [text.length],
			data: { ...mapping_data, customData: {} },
		});
	}

	/**
	 * A literal that starts a sequence expression shares its source start with
	 * the generated `(` before it, as `0` does in `(0, plain)`, so map from where
	 * the literal's own text is printed when the printer kept it as written. One
	 * printed more than once, as the name of a `component`'s prop is in its
	 * pattern and in its type, takes the positions in order.
	 * @param {AST.Literal} node
	 */
	function handle_literal(node) {
		if (has_location(node)) {
			const mapping = get_mapping_from_node(node, src_to_gen_map, gen_line_offsets);
			const raw = source.slice(node.start, node.end);
			const printed = literal_counts.get(node.start) ?? 0;
			literal_counts.set(node.start, printed + 1);
			const start = generated_offset_for_text(node.loc.start, raw, printed);
			if (start !== undefined && start !== mapping.generatedOffsets[0]) {
				mapping.generatedOffsets = [start];
				mapping.generatedLengths = [raw.length];
			}
			mappings.push(mapping);
		}
	}

	/**
	 * An element's only text prints as one literal, `{' @if '}`, in a container
	 * that has the text's location (`wrap_edge_whitespace`). Map the text to
	 * the container, where TypeScript reports a type error on the literal. As
	 * for JSX text, a text whose first character after its whitespace is `@`
	 * is an in-progress directive: map it from the `@` to where the literal
	 * prints it, for completions. The literal escapes quotes and backslashes,
	 * prints a character reference as its character, and joins a text's lines
	 * or escapes its line breaks, so that mapping stops before the first of
	 * them, and before the spaces and tabs a join trims at a line break. The
	 * text's start can map to more than one place, such as the `return` a
	 * template body adds before its output, so the container is the one there
	 * that prints the literal of the text.
	 * @param {ESTreeJSX.JSXExpressionContainer & AST.NodeWithLocation} container
	 */
	function push_text_literal_mappings(container) {
		const { value } = /** @type {AST.Literal} */ (container.expression);
		const { line, column } = container.loc.start;
		let start = -1;
		let end = -1;
		for (const position of src_to_gen_map.get(`${line}:${column}`) ?? []) {
			start = loc_to_offset(position.line, position.column, gen_line_offsets);
			end = text_literal_end(start, value);
			if (end !== -1) break;
		}
		if (end === -1) return;
		mappings.push({
			sourceOffsets: [container.start],
			lengths: [container.end - container.start],
			generatedOffsets: [start],
			generatedLengths: [end - start],
			data: { ...mapping_data_verify_only, customData: {} },
		});
		const text = source.slice(container.start, container.end);
		const at = text.length - text.trimStart().length;
		if (text[at] !== '@') return;
		const lines = text.slice(at).split(/\r?\n/);
		let verbatim = lines[0].split(/[\\'"&]/)[0];
		if (lines.length > 1 && verbatim === lines[0]) {
			// From the end: a regular expression ending in `$` tries each start in
			// a long run of spaces
			let length = verbatim.length;
			while (verbatim[length - 1] === ' ' || verbatim[length - 1] === '\t') length--;
			verbatim = verbatim.slice(0, length);
		}
		const offset = generated_code.indexOf(verbatim, start);
		if (offset === -1 || offset + verbatim.length > end) return;
		mappings.push({
			sourceOffsets: [container.start + at],
			lengths: [verbatim.length],
			generatedOffsets: [offset],
			generatedLengths: [verbatim.length],
			data: { ...mapping_data_completion_only, customData: {} },
		});
	}

	/**
	 * The end of the `{'…'}` that starts at `offset` in the generated code and
	 * holds a string literal of `value`, or -1.
	 * @param {number} offset
	 * @param {unknown} value
	 * @returns {number}
	 */
	function text_literal_end(offset, value) {
		const quote = generated_code[offset + 1];
		if (generated_code[offset] !== '{' || (quote !== "'" && quote !== '"')) return -1;
		let printed = '';
		for (let i = offset + 2; i < generated_code.length; i++) {
			let char = generated_code[i];
			if (char === quote) {
				return printed === value && generated_code[i + 1] === '}' ? i + 2 : -1;
			}
			if (char === '\\') {
				char = generated_code[++i];
				char = char === 'n' ? '\n' : char === 'r' ? '\r' : char === 't' ? '\t' : char;
			}
			printed += char;
		}
		return -1;
	}

	/**
	 * A lowered dynamic tag, `<{expr} … />`, prints as `<TsrxDynamic is={expr} … />`.
	 * TypeScript reports a component's missing or unknown props (TS2769) on
	 * the generated name, which has no source of its own, so it maps to the
	 * authored `{expr}` (the `is` attribute's location) for diagnostics.
	 * @param {ESTreeJSX.JSXOpeningElement | ESTreeJSX.TSRXJSXOpeningElement} opening
	 * @returns {void}
	 */
	function add_dynamic_tag_name_mapping(opening) {
		const name = opening.name;
		if (!has_location(opening) || name.type !== 'JSXIdentifier' || has_location(name)) return;
		const is = opening.attributes.find(
			(attribute) =>
				attribute.type === 'JSXAttribute' &&
				attribute.name.type === 'JSXIdentifier' &&
				attribute.name.name === 'is',
		);
		if (!has_location(is)) return;
		const generated = generated_offset_for_text(opening.loc.start, `<${name.name}`);
		if (generated === undefined) return;
		mappings.push({
			sourceOffsets: [is.start],
			lengths: [is.end - is.start],
			generatedOffsets: [generated + 1],
			generatedLengths: [name.name.length],
			data: { ...mapping_data_verify_only, customData: {} },
		});
	}

	/**
	 * The length of a name as the source writes it at `loc`, when it spells a
	 * character with a Unicode escape (`\u0061` for `a`). The printer writes
	 * the name itself, so its token maps all of the escaped spelling: a rename
	 * then replaces the whole name, and a diagnostic on it covers all of it.
	 * @param {AST.SourceLocation} loc
	 * @param {string} name The authored name, decoded: `#a` for a private name,
	 *   `className` for an attribute a target prints as `class`.
	 * @param {boolean} [jsx] A JSX name, which can have `-` in it.
	 * @returns {number | undefined} `undefined` for a name written without escapes.
	 */
	function escaped_name_length(loc, name, jsx = false) {
		const start = loc_to_offset(loc.start.line, loc.start.column, src_line_offsets);
		if (source.startsWith(name, start)) return;
		const written = written_name_at(start, jsx);
		if (!written.includes('\\')) return;
		const decoded = written.replace(regex_name_escape, (escape, braced, short) => {
			const code = Number.parseInt(braced ?? short, 16);
			return code <= 0x10ffff ? String.fromCodePoint(code) : escape;
		});
		return decoded === name ? written.length : undefined;
	}

	/**
	 * A name as written at `start`: identifier characters and escapes, after a
	 * `#` for a private name, and also `-` for a JSX name (`data-\u0061`).
	 * @param {number} start
	 * @param {boolean} jsx
	 * @returns {string}
	 */
	function written_name_at(start, jsx) {
		let end = !jsx && source[start] === '#' ? start + 1 : start;
		while (end < source.length) {
			const code = /** @type {number} */ (source.codePointAt(end));
			if (is_identifier_char(code, true) || (jsx && code === 45)) {
				end += code > 0xffff ? 2 : 1;
				continue;
			}
			regex_escape_at.lastIndex = end;
			const escape = regex_escape_at.exec(source);
			if (!escape) break;
			end += escape[0].length;
		}
		return source.slice(start, end);
	}

	/**
	 * @param {AST.Identifier | ESTreeJSX.JSXIdentifier} generated_node
	 * @returns {void}
	 */
	function add_extra_source_mapping_tokens(generated_node) {
		if (
			!has_location(generated_node) ||
			!Array.isArray(generated_node.metadata?.extra_source_mappings)
		) {
			return;
		}

		for (const source_node of generated_node.metadata.extra_source_mappings) {
			if (!has_location(source_node)) continue;

			tokens.push({
				source: source_node.name ?? generated_node.name,
				generated: generated_node.name,
				loc: source_node.loc,
				generatedLoc: generated_node.loc,
				metadata: {},
				sourceLength: source_node.end - source_node.start,
			});
		}
	}

	/**
	 * TypeScript reports private-name diagnostics (e.g. TS2322 on an
	 * incompatible initializer, TS2564 on a missing one) on the whole `#name`.
	 * Extra sources (a dynamic tag's closing `</{this.#Tag}>`) share that range.
	 * @param {AST.PrivateIdentifier} node
	 * @returns {void}
	 */
	function add_private_identifier_tokens(node) {
		if (!has_location(node)) return;

		const text = `#${node.name}`;
		tokens.push({
			source: text,
			generated: text,
			loc: node.loc,
			metadata: {},
			sourceLength: escaped_name_length(node.loc, text),
		});
		for (const source_node of node.metadata?.extra_source_mappings ?? []) {
			if (!has_location(source_node)) continue;
			tokens.push({
				source: text,
				generated: text,
				loc: source_node.loc,
				generatedLoc: node.loc,
				metadata: {},
				sourceLength: source_node.end - source_node.start,
			});
		}
	}

	// We have to visit everything in generated order to maintain correct indices

	walk(ast, null, {
		_(node, { visit, path }) {
			add_line_comments_mapping(node);
			add_preserved_comment_mappings(node);
			add_preserved_comment_mappings(node.metadata?.comments_from);
			if (COMPOUND_TYPES.has(node.type)) push_type_mapping(node);
			if (node.metadata?.wraps_child) push_wrapped_child_mapping(node);
			if (node.metadata?.maps_errors) push_type_query_mapping(node);
			if (node.metadata?.maps_ends !== undefined) {
				const mapping = push_points_mapping(node, node.metadata.maps_ends);
				// A helper around an operand ends after the operand's end, at its `>`.
				if (mapping && node.metadata.maps_ends) mapping.generatedOffsets[1] += '>'.length;
			}

			// Collect key node types: Identifiers, Literals, and JSX Elements
			if (node.type === 'Identifier') {
				// Only create mappings for identifiers with location info (from source)
				// Synthesized identifiers (created by builders) don't have .loc and are skipped
				if (node.name && node.loc) {
					/** @type {MappingToken} */
					let token;
					// Check if this identifier was changed in metadata (for example, #Map -> ReactiveMap)
					// Or if it was capitalized during transformation
					if (node.metadata?.source_name) {
						token = {
							source: node.metadata.source_name,
							generated: node.name,
							loc: node.loc,
							metadata: {},
							sourceLength:
								escaped_name_length(node.loc, node.metadata.source_name) ??
								node.metadata.source_length,
						};
					} else {
						token = {
							source: node.name,
							generated: node.name,
							loc: node.loc,
							metadata: {},
							sourceLength:
								node.metadata?.source_length ?? escaped_name_length(node.loc, node.name),
						};
					}

					if (node.metadata && 'hover' in node.metadata) {
						token.metadata.hover = node.metadata.hover;
					}
					if (node.metadata?.disable_verification) {
						token.mappingData = { ...mapping_data, verification: false };
					}
					// A synthesized identifier that borrows an authored span so
					// diagnostics land on it (e.g. the `$class` read of a type-only
					// `apply` target): map for verification only, so hover and
					// navigation on the authored token are not polluted by it.
					if (node.metadata?.verify_only) {
						token.mappingData = mapping_data_verify_only;
					}
					// A generated identifier whose source span sits inside a string
					// literal (e.g. a server-module lowering's namespace reference
					// carrying the authored `'server'` import specifier): serve
					// hover/navigation but never semantic tokens, so the span keeps
					// its TextMate string coloring.
					if (node.metadata?.string_literal_source_span) {
						token.mappingData = mapping_data_string_span;
					}
					// An authored `this` that reads a generated parameter (see
					// `type_this_in_generated_generators`)
					if (node.metadata?.this_parameter) {
						token.mappingData = mapping_data_this_parameter;
					}
					tokens.push(token);
					add_extra_source_mapping_tokens(node);
				}
				return; // Leaf node, don't traverse further
			} else if (node.type === 'JSXIdentifier') {
				// JSXIdentifiers can also be capitalized (for dynamic components)
				if (node.loc && node.name) {
					/** @type {MappingToken} */
					const token = {
						source: node.metadata?.source_name ?? node.name,
						generated: node.name,
						loc: node.loc,
						metadata: {},
						sourceLength:
							escaped_name_length(node.loc, node.metadata?.source_name ?? node.name, true) ??
							node.metadata?.source_length,
					};
					if (node.metadata?.disable_verification) {
						token.mappingData = { ...mapping_data, verification: false };
					}
					if (node.metadata?.this_parameter) {
						token.mappingData = mapping_data_this_parameter;
					}
					tokens.push(token);
					add_extra_source_mapping_tokens(node);
				}
				return; // Leaf node, don't traverse further
			} else if (node.type === 'Literal') {
				handle_literal(node);
				return; // Leaf node, don't traverse further
			} else if (node.type === 'ImportDeclaration') {
				isImportDeclarationPresent = true;

				// Map the 'import' keyword and an authored `;` as tokens. The whole
				// statement (TypeScript reports an import whose names are all
				// unused on it) maps through `add_import_mapping`. The printer's
				// source map has both tokens, but only these make them mappings,
				// with every feature, and TypeScript 7 applies an Organize Imports
				// edit only inside spans of the same text whose features match
				// (see `add_re_export_source_mappings`).
				if (has_location(node)) {
					tokens.push({
						source: 'import',
						generated: 'import',
						loc: {
							start: node.loc.start,
							end: {
								line: node.loc.start.line,
								column: node.loc.start.column + 'import'.length,
							},
						},
						metadata: {},
					});

					if (source[node.end - 1] === ';') {
						tokens.push({
							source: ';',
							generated: ';',
							loc: {
								start: {
									line: node.loc.end.line,
									column: node.loc.end.column - 1,
								},
								end: node.loc.end,
							},
							metadata: {},
						});
					}

					add_import_mapping(node);
				}

				// Visit specifiers in source order
				if (node.specifiers) {
					for (const specifier of node.specifiers) {
						visit(specifier);
					}
				}
				visit(node.source);
				return;
			} else if (node.type === 'ImportSpecifier') {
				// A name written once (`{ a }`, `{ type a }`) is both the imported and
				// the local name, printed once: visit it once. `{ a as a }` writes two.
				if (node.imported && node.local && prints_both_names(node.imported, node.local)) {
					visit(node.imported);
					visit(node.local);
				} else if (node.local) {
					visit(node.local);
				}
				return;
			} else if (
				node.type === 'ImportDefaultSpecifier' ||
				node.type === 'ImportNamespaceSpecifier'
			) {
				// Just visit local
				if (node.local) {
					visit(node.local);
				}
				return;
			} else if (node.type === 'ExportSpecifier') {
				// A name written once (`{ a }`) is both the local and the exported
				// name, printed once: visit it once. `{ a as a }` writes two.
				if (node.local && node.exported && prints_both_names(node.local, node.exported)) {
					visit(node.local);
					visit(node.exported);
				} else if (node.local) {
					visit(node.local);
				}
				return;
			} else if (node.type === 'ExportNamedDeclaration') {
				add_export_mapping(node);
				if (node.specifiers && node.specifiers.length > 0) {
					for (const specifier of node.specifiers) {
						visit(specifier);
					}
				}
				if (node.declaration) {
					// The declaration will be visited with proper ordering
					visit(node.declaration);
				}
				if (node.source) add_re_export_source_mappings(node, visit);
				return;
			} else if (node.type === 'ExportDefaultDeclaration') {
				add_export_mapping(node);
				// Visit the declaration
				if (node.declaration) {
					visit(/** @type {AST.Node} */ (node.declaration));
				}
				return;
			} else if (node.type === 'ExportAllDeclaration') {
				add_export_mapping(node);
				if (node.exported) visit(node.exported);
				add_re_export_source_mappings(node, visit);
				return;
			} else if (node.type === 'JSXOpeningElement') {
				// Visit name, type arguments, and attributes in source order
				visit(node.name);
				if (node.typeArguments) {
					visit(node.typeArguments);
				}
				for (const attr of node.attributes) {
					visit(attr);
				}
				return;
			} else if (node.type === 'JSXClosingElement') {
				visit(node.name);
				return;
			} else if (node.type === 'JSXAttribute') {
				// Visit name and value in source order
				// For shorthand attributes ({ count }), key and value are the same node, only visit once
				if (node.shorthand) {
					if (node.value) {
						visit(node.value);
					}
				} else {
					const is_class_attribute =
						node.name?.type === 'JSXIdentifier' &&
						(node.name.name === 'class' || node.name.name === 'className');
					const attr =
						is_class_attribute && node.value?.type === 'JSXExpressionContainer'
							? node.value.expression
							: node.value;

					const css =
						is_class_attribute && attr
							? css_element_info.get(`${attr.loc?.start.line}:${attr.loc?.start.column}`)
							: null;

					if (attr && css) {
						if (node.name) {
							visit(node.name);
						}

						// Extract class names from the attribute value
						const classes = extract_classes(
							attr,
							src_to_gen_map,
							gen_line_offsets,
							src_line_offsets,
						);

						// For each class name, look up CSS location and create token
						for (const { name, line, column, offset, sourceOffset, length } of classes) {
							const cssLocation = css.scopedClasses.get(name);

							if (!cssLocation) {
								continue;
							}

							mappings.push({
								sourceOffsets: [sourceOffset],
								generatedOffsets: [offset],
								lengths: [length],
								generatedLengths: [length],
								data: {
									...mapping_data,
									customData: {
										hover:
											'```css\n.' +
											name +
											'\n```\n\nCSS class selector.\n\nUse **Cmd+Click** (macOS) or **Ctrl+Click** (Windows/Linux) to navigate to its definition.',
										definition: {
											description: `CSS class selector for '.${name}'`,
											location: {
												embeddedId: get_style_region_id(cssLocation.regionHash ?? css.hash),
												start: cssLocation.start,
												end: cssLocation.end,
											},
										},
									},
								},
							});
						}
					} else {
						if (node.name) {
							visit(node.name);
						}

						if (node.value) {
							visit(node.value);
						}
					}
				}
				return;
			} else if (node.type === 'JSXSpreadAttribute') {
				// Visit the spread argument
				if (node.argument) {
					visit(node.argument);
				}
				return;
			} else if (node.type === 'JSXExpressionContainer' || node.type === 'JSXSpreadChild') {
				if (node.type === 'JSXExpressionContainer' && node.metadata?.text_literal) {
					if (has_location(node)) push_text_literal_mappings(node);
					return;
				}
				if (has_location(node)) {
					let mapping = get_mapping_from_node(
						node,
						src_to_gen_map,
						gen_line_offsets,
						mapping_data_verify_only,
					);
					// A container the compiler makes around an expression can have the
					// expression's location (Solid's `when={…}` from an `@if` test, or
					// `keyed={(item) => …}` from a `@for` key). Its first generated
					// position is then the `{`, or the arrow before the expression, so
					// the mapping starts where the expression is printed instead, and
					// an error on the expression doesn't shift by that prefix. A
					// container the author wrote, whose expression starts after its
					// `{`, keeps its mapping: one printed as a dynamic tag's `is={…}`
					// maps the `is` that TypeScript reports a wrong tag type on.
					const expression_start = /** @type {AST.NodeWithLocation} */ (node.expression)?.start;
					if (
						source[node.start] !== '{' ||
						!(typeof expression_start === 'number' && expression_start > node.start)
					) {
						mapping = start_at_own_text(mapping, node);
					}
					if (errors.length > 0 && holds_recovered_closing(node)) {
						// A mapping of the whole container would cover the closing tag
						// that loose recovery adds to a tag left unclosed in it (#978),
						// and TypeScript's errors on that tag would show again at its
						// end. Map its braces alone, so that an error on the code in it
						// still has the end it reaches.
						const [source_start] = mapping.sourceOffsets;
						const [generated_start] = mapping.generatedOffsets;
						const source_end = source_start + mapping.lengths[0] - 1;
						const generated_end = generated_start + mapping.generatedLengths[0] - 1;
						for (const [source_offset, generated_offset] of [
							[source_start, generated_start],
							[source_end, generated_end],
						]) {
							mappings.push({
								sourceOffsets: [source_offset],
								lengths: [1],
								generatedOffsets: [generated_offset],
								generatedLengths: [1],
								data: { ...mapping_data_verify_only, customData: {} },
							});
						}
					} else {
						mappings.push(mapping);
					}
				}
				// Visit the expression inside {}
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'JSXText') {
				// A text node whose first non-whitespace char is `@` is an in-progress template
				// directive (`@`, `@i`, `@if …`) the parser recovered as text; emit a completion-only
				// mapping so the editor can still offer `@if`/`@for`/`@switch`/`@try` completions there.
				//
				// Use a token (resolved by matching generated CONTENT) rather than get_mapping_from_node.
				// At a control-flow boundary the text node's source start maps to several generated
				// positions — e.g. a preceding `@switch` value-IIFE's `return null; })()` tail AND the
				// text itself — and get_mapping_from_node just takes the first, so its generated length
				// spans the wrong region and the editor can't map a completion's edit back to source
				// (it then drops the item). The token resolves to the position whose generated text
				// matches the node's text as written, giving a well-formed same-length mapping. TSRX
				// prints that text verbatim in to_ts, except for the characters JSX text can't hold,
				// which it writes as character references (`escape_jsx_text`), so the token stops
				// before the first of them.
				const text = node.raw;
				if (node.loc && typeof text === 'string' && text.trimStart().startsWith('@')) {
					const escaped_at = text.search(regex_jsx_text_escaped);
					const verbatim = escaped_at === -1 ? text : text.slice(0, escaped_at);
					tokens.push({
						source: verbatim,
						generated: verbatim,
						loc: node.loc,
						metadata: {},
						mappingData: mapping_data_completion_only,
					});
				}
				// TypeScript reports text its element doesn't take on all of it (TS2747), so map
				// the whole text for diagnostics. Whitespace that renders nothing has no errors.
				if (typeof text === 'string' && !is_layout_whitespace(node)) {
					push_printed_token(node.loc, escape_jsx_text(text), mapping_data_verify_only, text);
				}
				return;
			} else if (node.type === 'JSXCodeBlock') {
				for (const statement of node.body) {
					visit(statement);
				}
				if (node.render) {
					visit(node.render);
				}
				return;
			} else if (node.type === 'JSXElement') {
				// Manually visit in source order: opening element, children, closing element

				// 1. Visit opening element (name and attributes)
				// Add tokens for '<' and '>' brackets to ensure auto-close feature works
				const opening = node.openingElement;
				const closing = node.closingElement;

				if (opening.loc) {
					// Add tokens for '<' and '>' brackets to ensure auto-close feature works
					tokens.push({
						source: '<',
						generated: '<',
						loc: {
							start: { line: opening.loc.start.line, column: opening.loc.start.column },
							end: { line: opening.loc.start.line, column: opening.loc.start.column + 1 },
						},
						metadata: {},
						mappingData: mapping_data_verify_only,
					});

					if (!opening.selfClosing) {
						tokens.push({
							source: '>',
							generated: '>',
							loc: {
								start: { line: opening.loc.end.line, column: opening.loc.end.column - 1 },
								end: { line: opening.loc.end.line, column: opening.loc.end.column },
							},
							metadata: {},
							// we need the completion only on the closing tag `>`
							// to cause the closing tag to be auto-added
							mappingData: mapping_data_verify_complete,
						});
					}
				}

				if (node.metadata?.dynamicElement) {
					add_dynamic_tag_name_mapping(opening);
				}

				visit(opening);

				// 2. Visit children in order
				if (node.children) {
					for (const child of node.children) {
						visit(/** @type {AST.Node} */ (child));
					}
				}

				const target_node = closing ?? opening;
				if (has_location(target_node) && (closing || opening.selfClosing)) {
					// Add the whole closing tag or the self-closing.
					const mapping = get_mapping_from_node(
						target_node,
						src_to_gen_map,
						gen_line_offsets,
						closing ? mapping_data_verify_only : mapping_data_verify_complete,
					);
					if (!closing && opening.selfClosing) {
						const close_length = '/>'.length;
						mapping.sourceOffsets = [target_node.end - close_length];
						mapping.lengths = [close_length];
						mapping.generatedOffsets = [
							mapping.generatedOffsets[0] + mapping.generatedLengths[0] - close_length,
						];
						mapping.generatedLengths = [close_length];
					}
					// Loose recovery adds a closing tag, with no source position, to a tag
					// left unclosed (#978), and the closing tags around it can then be
					// printed after children that follow them in the source. The first
					// generated position of this closing tag's start can be an added tag,
					// or the end of a child before one, so the span would cover it, and
					// TypeScript's errors on the added tag would show here again. Start
					// the span at this tag's own `</`, the last generated position of its
					// start, and end it at its own `>`, keeping the extension above.
					/** @param {any} element */
					const has_recovered_closing = (element) =>
						element.children?.some(
							(/** @type {any} */ child) =>
								(child.type === 'JSXElement' || child.type === 'JSXFragment') &&
								(child.closingElement?.metadata?.recovered || has_recovered_closing(child)),
						);
					if (closing && has_recovered_closing(node)) {
						const { start, end } = /** @type {AST.SourceLocation} */ (closing.loc);
						const offsets = (/** @type {AST.Position} */ position) =>
							(src_to_gen_map.get(`${position.line}:${position.column}`) ?? []).map((generated) =>
								loc_to_offset(generated.line, generated.column, gen_line_offsets),
							);
						const own_start = offsets(start)
							.filter((offset) => generated_code.startsWith('</', offset))
							.at(-1);
						const first_end = offsets(end)[0];
						if (
							own_start !== undefined &&
							first_end !== undefined &&
							own_start >= mapping.generatedOffsets[0]
						) {
							const extension =
								mapping.generatedOffsets[0] + mapping.generatedLengths[0] - first_end;
							mapping.generatedOffsets = [own_start];
							mapping.generatedLengths = [
								generated_code.indexOf('>', own_start) + 1 - own_start + extension,
							];
						}
					}
					mappings.push(mapping);
				}

				if (closing) {
					visit(closing);
				}

				return;
			} else if (
				node.type === 'FunctionDeclaration' ||
				node.type === 'FunctionExpression' ||
				node.type === 'ArrowFunctionExpression'
			) {
				const is_method = node.metadata?.is_method;

				if (node.type === 'ArrowFunctionExpression' && has_location(node)) {
					// The printer emits node-level boundary markers for arrows (their
					// span can start at a bare `(`), so the strict lookup always
					// resolves — no defensive has() guard.
					mappings.push(
						get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, mapping_data_verify_only),
					);
				}

				// Add the function keyword token.
				if (
					(node.type === 'FunctionDeclaration' || node.type === 'FunctionExpression') &&
					!is_method &&
					node.loc
				) {
					const node_fn = /** @type (typeof node) & AST.NodeWithLocation */ (node);
					// Keyword SOURCE spans come from the LEXER (parse-time
					// `tsrx_keyword_tokens`, opt-in via ParseOptions.keywordTokens):
					// no AST node records them, offset arithmetic breaks on extra
					// whitespace, and text search breaks on comments. Fall back to
					// node-start-anchored arithmetic when tokens were not collected.
					const keyword_bound =
						node_fn.id?.start ?? node_fn.params?.[0]?.start ?? node_fn.body?.start ?? node_fn.end;
					const lexer_tokens = ast_from_source.tsrx_keyword_tokens;
					/**
					 * @param {'async' | 'function'} keyword
					 * @param {number} from
					 * @returns {AST.SourceLocation | null}
					 */
					const keyword_loc = (keyword, from) => {
						// An empty collected list means the file has no such keyword,
						// not that tokens were skipped: a method value starts at `(`.
						if (lexer_tokens) {
							const token = lexer_tokens.find(
								(candidate) =>
									candidate.value === keyword &&
									candidate.start >= from &&
									candidate.start < keyword_bound,
							);
							return token?.loc ?? null;
						}
						// Arithmetic fallback (callers that do not collect tokens):
						// assumes the historical `async` + one-space + `function`
						// single-line layout.
						const offset =
							keyword === 'function' && node_fn.async
								? node_fn.start + 'async '.length
								: node_fn.start;
						if (!source.startsWith(keyword, offset)) return null;
						const start_pos = offset_to_line_col(offset, src_line_offsets);
						const end_pos = offset_to_line_col(offset + keyword.length, src_line_offsets);
						return { start: start_pos, end: end_pos };
					};

					let function_from = node_fn.start;
					if (node_fn.async) {
						const async_loc = keyword_loc('async', node_fn.start);
						if (async_loc) {
							tokens.push({
								source: 'async',
								generated: 'async',
								loc: async_loc,
								metadata: {},
							});
							function_from = loc_to_offset(
								async_loc.end.line,
								async_loc.end.column,
								src_line_offsets,
							);
						}
					}

					const function_loc = keyword_loc('function', function_from);
					if (function_loc) {
						tokens.push({
							source: 'function',
							generated: 'function',
							loc: function_loc,
							metadata: {},
						});
					}
				}

				// Visit in source order: id, params, body
				// If it's a part of a method, skip visiting id
				// as the name was already covered by the key in MethodDefinition or Property
				if (
					/** @type {AST.FunctionDeclaration | AST.FunctionExpression} */ (node).id &&
					!is_method
				) {
					const id = /** @type {AST.Identifier} */ (
						/** @type {AST.FunctionDeclaration | AST.FunctionExpression} */ (node).id
					);
					visit(/** @type {AST.Node} */ (id));
				}

				if (node.typeParameters) {
					visit(node.typeParameters);
				}

				if (node.params) {
					for (const param of node.params) {
						visit(param);
						if (param.typeAnnotation) {
							visit(param.typeAnnotation);
						}
					}
				}

				if (node.returnType) {
					visit(node.returnType);
					// TypeScript reports a missing return (TS2355) on the whole return
					// type. A keyword type is already mapped as a token.
					const type = node.returnType.typeAnnotation;
					if (!type.type.endsWith('Keyword') && type.type !== 'TSThisType') {
						push_verify_only_span_mapping(type);
					}
				}

				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'VariableDeclaration') {
				if (has_location(node)) {
					push_declaration_keyword_tokens(node);
				}
				// Visit declarators in order
				if (node.declarations) {
					for (const declarator of node.declarations) {
						visit(declarator);
					}
				}
				// The head of a `for` loop has no `;` of its own.
				if (!/^For(?:In|Of)?Statement$/.test(path.at(-1)?.type ?? '')) {
					push_statement_end_mapping(node);
				}
				return;
			} else if (node.type === 'VariableDeclarator') {
				// Visit in source order: id, typeAnnotation, init
				if (node.id) {
					visit(node.id);
					// Visit type annotation if present
					if (node.id.typeAnnotation) {
						visit(node.id.typeAnnotation);
					}
				}
				if (node.init) {
					visit(node.init);
				}
				return;
			} else if (node.type === 'IfStatement') {
				push_statement_keyword_token(node, 'if');
				// Visit in source order: test, consequent, alternate
				if (node.test) {
					visit(node.test);
				}

				if (node.consequent) {
					if (node.consequent.type === 'BlockStatement' && node.consequent.loc) {
						// We're mapping only the brackets because mapping the whole thing
						// would be way too broad and causes
						// issues with partial mapping of something inside the body that we need
						tokens.push(
							{
								source: '{',
								generated: '{',
								loc: {
									start: {
										line: node.consequent.loc.start.line,
										column: node.consequent.loc.start.column,
									},
									end: {
										line: node.consequent.loc.start.line,
										column: node.consequent.loc.start.column + 1,
									},
								},
								metadata: {},
								mappingData: mapping_data_verify_only,
							},
							{
								source: '}',
								generated: '}',
								loc: {
									start: {
										line: node.consequent.loc.end.line,
										column: node.consequent.loc.end.column - 1,
									},
									end: {
										line: node.consequent.loc.end.line,
										column: node.consequent.loc.end.column,
									},
								},
								metadata: {},
								mappingData: mapping_data_verify_only,
							},
						);
					}

					visit(node.consequent);
				}

				if (node.alternate) {
					if (node.alternate.type === 'BlockStatement' && node.alternate.loc) {
						tokens.push(
							{
								source: '{',
								generated: '{',
								loc: {
									start: {
										line: node.alternate.loc.start.line,
										column: node.alternate.loc.start.column,
									},
									end: {
										line: node.alternate.loc.start.line,
										column: node.alternate.loc.start.column + 1,
									},
								},
								metadata: {},
								mappingData: mapping_data_verify_only,
							},
							{
								source: '}',
								generated: '}',
								loc: {
									start: {
										line: node.alternate.loc.end.line,
										column: node.alternate.loc.end.column - 1,
									},
									end: { line: node.alternate.loc.end.line, column: node.alternate.loc.end.column },
								},
								metadata: {},
								mappingData: mapping_data_verify_only,
							},
						);
					}

					visit(node.alternate);
				}

				return;
			} else if (node.type === 'ForStatement') {
				push_statement_keyword_token(node, 'for');
				// Visit in source order: init, test, update, body
				if (node.init) {
					visit(node.init);
				}
				if (node.test) {
					visit(node.test);
				}
				if (node.update) {
					visit(node.update);
				}
				if (node.body) {
					visit(node.body);
				}
				push_statement_points_mapping(node, 'for');
				return;
			} else if (node.type === 'ForOfStatement' || node.type === 'ForInStatement') {
				push_statement_keyword_token(node, 'for');
				// Visit in source order: left, right, TSRX index extension, body
				if (node.left) {
					visit(node.left);
				}
				if (node.right) {
					visit(node.right);
				}
				// TSRX index extension: index variable
				if (/** @type {AST.ForOfStatement} */ (node).index) {
					visit(/** @type {AST.Node} */ (/** @type {AST.ForOfStatement} */ (node).index));
				}
				if (node.body) {
					visit(node.body);
				}

				if (node.type === 'ForOfStatement' && node.empty) {
					mappings.push(
						get_mapping_from_node(
							node.empty,
							src_to_gen_map,
							gen_line_offsets,
							mapping_data_verify_only,
						),
					);

					visit(node.empty);
				}

				// A TSRX loop with an `index` or `@empty` keeps its mapping over the
				// whole loop, which target printers may rely on. A plain loop maps
				// only its ends, as a `for (;;)` does.
				if (
					/** @type {AST.ForOfStatement} */ (node).index ||
					(node.type === 'ForOfStatement' && node.empty)
				) {
					if (has_location(node)) {
						mappings.push(
							get_mapping_from_node(
								node,
								src_to_gen_map,
								gen_line_offsets,
								mapping_data_verify_only,
							),
						);
					}
				} else {
					push_statement_points_mapping(node, 'for');
				}

				return;
			} else if (node.type === 'WhileStatement' || node.type === 'DoWhileStatement') {
				// Visit in source order: test, body (while) or body, test (do-while)
				if (node.type === 'WhileStatement') {
					push_statement_keyword_token(node, 'while');
					if (node.test) {
						visit(node.test);
					}
					if (node.body) {
						visit(node.body);
						push_block_end_token(node.body);
					}
				} else if (node.metadata?.contained_jump) {
					push_contained_jump_mapping(node);
					visit(node.body);
				} else {
					push_statement_keyword_token(node, 'do');
					if (node.body) {
						visit(node.body);
					}
					if (node.test) {
						visit(node.test);
					}
					push_statement_end_mapping(node);
				}
				return;
			} else if (node.type === 'TryStatement') {
				push_statement_keyword_token(node, 'try');
				// Visit in source order: block, pending, handler, finalizer
				if (node.block) {
					mappings.push(
						get_mapping_from_node(
							node.block,
							src_to_gen_map,
							gen_line_offsets,
							mapping_data_verify_only,
						),
					);
					visit(node.block);
				}
				if (node.pending) {
					mappings.push(
						get_mapping_from_node(
							node.pending,
							src_to_gen_map,
							gen_line_offsets,
							mapping_data_verify_only,
						),
					);

					visit(node.pending);
				}
				if (node.handler) {
					visit(node.handler);
					if (!node.finalizer) push_block_end_token(node.handler.body);
				}
				if (node.finalizer) {
					visit(node.finalizer);
					push_block_end_token(node.finalizer);
				}
				return;
			} else if (node.type === 'CatchClause') {
				// Visit in source order: param, resetParam, body
				if (node.param) {
					visit(node.param);
				}
				if (node.resetParam) {
					visit(node.resetParam);
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'CallExpression' || node.type === 'NewExpression') {
				if (node.type === 'NewExpression' && has_location(node)) {
					mappings.push(
						start_at_own_text(
							get_mapping_from_node(
								node,
								src_to_gen_map,
								gen_line_offsets,
								mapping_data_verify_only,
							),
							node,
						),
					);
					push_statement_keyword_token(node, 'new');
				}

				if (node.arguments) {
					for (const arg of node.arguments) {
						visit(arg);
					}
				}

				if (node.typeArguments) {
					visit(node.typeArguments);
				}

				if (node.callee) {
					visit(node.callee);
				}

				if (node.type === 'CallExpression') {
					push_authored_span_mapping(node, node.callee);
				}
				return;
			} else if (node.type === 'LogicalExpression' || node.type === 'BinaryExpression') {
				// Visit in source order: left, right
				if (node.left) {
					visit(node.left);
				}
				if (node.right) {
					visit(node.right);
				}
				if (node.type === 'BinaryExpression' && node.metadata?.case_comparison) {
					push_case_comparison_mappings(node);
				}
				return;
			} else if (node.type === 'MemberExpression') {
				if (node.metadata?.spread_ref_read && has_location(node)) {
					// The read of a spread's `ref` (`bag?.ref`) carries the spread's
					// location, which the JSX spread printed from the same spread starts
					// at too. The token picks the occurrence that prints the read, so
					// TypeScript's error on the whole read maps to the spread alone.
					const bag = node.object.type === 'Identifier' ? node.object.name : '';
					tokens.push({
						source: source.slice(node.start, node.end),
						generated: `${bag}?.ref`,
						loc: node.loc,
						metadata: {},
						mappingData: mapping_data_verify_only,
					});
				} else if (has_location(node)) {
					const mapping = get_mapping_from_node(
						node,
						src_to_gen_map,
						gen_line_offsets,
						mapping_data_verify_only,
					);

					mappings.push(start_at_own_text(mapping, node));
				}

				if (node.object) {
					visit(node.object);
				}
				if (node.property) {
					visit(node.property);

					if (node.computed && has_location(node.property)) {
						mappings.push(
							get_mapping_from_node(
								node.property,
								src_to_gen_map,
								gen_line_offsets,
								mapping_data_verify_only,
							),
						);
					}
				}
				return;
			} else if (node.type === 'AssignmentExpression' || node.type === 'AssignmentPattern') {
				// Visit in source order: left, typeAnnotation, right
				if (node.left) {
					visit(node.left);
					// Visit type annotation if present (for AssignmentPattern)
					if (node.left.typeAnnotation) {
						visit(node.left.typeAnnotation);
					}
				}
				if (node.right) {
					visit(node.right);
				}

				if (node.type === 'AssignmentPattern') {
					// We need a mapping for the whole AssignmentPattern for diagnostics
					// Only enable diagnostic verification here to avoid duplicate mappings
					// that can cause things like double definitions.
					mappings.push(
						get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, mapping_data_verify_only),
					);
				}

				return;
			} else if (node.type === 'ObjectExpression' || node.type === 'ObjectPattern') {
				if (node.type === 'ObjectExpression') push_literal_mappings(node, '{', '}');
				if (node.type === 'ObjectPattern') {
					push_pattern_bracket_token(node, 'open');
				}

				// Visit properties in order
				if (node.properties) {
					for (const prop of node.properties) {
						visit(prop);
					}
				}
				if (node.type === 'ObjectPattern') {
					push_pattern_bracket_token(node, 'close');
				}
				return;
			} else if (node.type === 'Property') {
				// Visit in source order: key, value
				// For shorthand properties ({ count }), key and value are the same node, only visit once
				if (node.shorthand) {
					if (node.value) {
						visit(node.value);
					}
				} else {
					if (node.computed) {
						set_bracket_computed_mapping(node);
					}

					if (node.key.type === 'Literal') {
						handle_literal(node.key);
					} else {
						visit(node.key);
					}

					if (node.value) {
						visit(node.value);
					}
				}
				return;
			} else if (node.type === 'ArrayExpression' || node.type === 'ArrayPattern') {
				if (node.type === 'ArrayExpression') push_literal_mappings(node, '[', ']');
				if (node.type === 'ArrayPattern') {
					push_pattern_bracket_token(node, 'open');
				}
				// Visit elements in order
				if (node.elements) {
					for (const element of node.elements) {
						if (element) visit(element);
					}
				}
				if (node.type === 'ArrayPattern') {
					push_pattern_bracket_token(node, 'close');
				}
				return;
			} else if (node.type === 'ConditionalExpression') {
				// Visit in source order: test, consequent, alternate
				if (node.test) {
					visit(node.test);
				}
				if (node.consequent) {
					visit(node.consequent);
				}
				if (node.alternate) {
					visit(node.alternate);
				}
				return;
			} else if (node.type === 'UnaryExpression' || node.type === 'UpdateExpression') {
				// TypeScript reports some errors on a whole `typeof x` (TS2367 when it
				// is compared with a string it can never be) or on a statement that
				// starts with the keyword (TS7027).
				if (node.type === 'UnaryExpression' && /^[a-z]/.test(node.operator)) {
					push_statement_keyword_token(node, node.operator);
				}
				// Visit argument
				if (node.argument) {
					visit(node.argument);
				}
				return;
			} else if (node.type === 'TemplateLiteral') {
				let has_quasi_mapping = false;

				// Visit quasis and expressions in order
				for (let i = 0; i < node.quasis.length; i++) {
					const quasi = node.quasis[i];
					if (has_location(quasi)) {
						// The tooling printer preserves the source text of located quasis.
						// Include the backtick/brace and the following `${`/backtick, just
						// as TypeScript's template tokens do. The printer anchors each token;
						// its position never depends on the size of an earlier interpolation.
						const start = quasi.start - 1;
						const end = quasi.end + (quasi.tail ? 1 : 2);
						const text = source.slice(start, end);
						const loc = {
							start: offset_to_line_col(start, src_line_offsets),
							end: offset_to_line_col(end, src_line_offsets),
						};
						// Other callers of createVolarMappingsResult may use a printer that
						// normalizes line endings. Only map tokens actually emitted verbatim;
						// the general token lookup can fall back to a non-matching position.
						if (generated_offset_for_text(loc.start, text) !== undefined) {
							tokens.push({ source: text, generated: text, loc, metadata: {} });
							has_quasi_mapping = true;
						}
					}
					if (i < node.expressions.length && node.expressions[i]) {
						visit(node.expressions[i]);
					}
				}
				// Omit the whole-literal fallback only when a no-substitution token
				// supplies its diagnostics and editor features. Keep it when another
				// printer changes the text and the exact token mapping was skipped.
				if (has_location(node) && (node.expressions.length > 0 || !has_quasi_mapping)) {
					mappings.push(
						get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, mapping_data_verify_only),
					);
				}
				return;
			} else if (node.type === 'TaggedTemplateExpression') {
				// Visit in source order: tag, quasi
				if (node.tag) {
					visit(node.tag);
				}
				if (node.quasi) {
					visit(node.quasi);
				}
				return;
			} else if (node.type === 'ReturnStatement' || node.type === 'ThrowStatement') {
				if (node.type === 'ThrowStatement') {
					push_statement_keyword_token(node, 'throw');
				}
				// Visit argument
				if (node.argument) {
					visit(node.argument);
				}

				// Map only the `return` KEYWORD: a whole-statement mapping is too broad
				// and shadows the finer mappings of everything inside it.
				//
				// That clamp is only meaningful when the author actually wrote the
				// keyword there. A SYNTHESIZED return — every template arm in a
				// `.tsrx` file (`@case`/`@default`/`@empty`/`@else` bodies, a `@{ … }`
				// body) — carries the arm's authored range instead, whose text is the
				// arm's own syntax. Clamping that to six characters pairs an arbitrary
				// slice of source (`@defau`) with an arbitrary slice of output
				// (`defaul`), which then wins any narrowest-match lookup. A
				// synthesized return has no authored keyword to point at, so it
				// contributes no mapping.
				if (
					node.type === 'ReturnStatement' &&
					has_location(node) &&
					source.startsWith(RETURN_KEYWORD, node.start)
				) {
					const mapping = get_mapping_from_node(
						node,
						src_to_gen_map,
						gen_line_offsets,
						mapping_data_verify_only,
					);
					mapping.lengths = [RETURN_KEYWORD.length];
					mapping.generatedLengths = [RETURN_KEYWORD.length];

					mappings.push(mapping);
					push_statement_end_mapping(node, mapping.generatedOffsets[0]);
				} else if (node.type === 'ThrowStatement') {
					push_statement_end_mapping(node);
				} else {
					// A return the compiler adds, around a template's output.
					push_output_line_start_mapping(node);
				}
				return;
			} else if (node.type === 'ExpressionStatement') {
				if (node.expression) {
					visit(node.expression);
				}
				// TypeScript 7 adds an import after a `'use client';` only inside spans
				// of the same text whose features match (see
				// `add_re_export_source_mappings`).
				push_statement_end_mapping(node, -1, 'directive' in node ? mapping_data : undefined);
				return;
			} else if (node.type === 'BlockStatement' || node.type === 'Program') {
				// Visit body statements in order
				if (node.body) {
					for (const statement of node.body) {
						visit(statement);
					}
				}
				return;
			} else if (node.type === 'SwitchStatement') {
				push_statement_keyword_token(node, 'switch');
				// Visit in source order: discriminant, cases
				if (node.discriminant) {
					visit(node.discriminant);
				}
				if (node.cases) {
					for (const caseNode of node.cases) {
						visit(caseNode);
					}
				}

				// For diagnostics, only its ends, as a loop's: a mapping over the whole
				// statement would map every range inside it by offset, which is wrong
				// where the printed switch differs from the source (an `@switch` or
				// `@case` loses its `@`, a case body its braces), and it would hold
				// both ends of an expression inside it, such as `props.n as string`,
				// before the expression's own tokens do.
				push_statement_points_mapping(node, 'switch');
				// TypeScript 7 reads no points. Its content mapper keeps the edges of
				// a mapping over the whole statement, which Volar ignores when it has
				// no feature at all (see `push_literal_mappings`).
				if (has_location(node)) {
					mappings.push(get_mapping_from_node(node, src_to_gen_map, gen_line_offsets, {}));
				}

				return;
			} else if (node.type === 'SwitchCase') {
				// Visit in source order: test, consequent
				if (node.test) {
					visit(node.test);
				}
				if (node.consequent) {
					for (const statement of node.consequent) {
						visit(statement);
					}
				}
				// Its ends, as the switch's, for unreachable code (TS7027) that ends
				// with the clause, and its head for a fallthrough (TS7029). An `@case`
				// or `@default` arm of a template doesn't fall through, and its body
				// is the compiler's: it claims no source.
				if (has_location(node) && source[node.start] !== '@') {
					push_statement_points_mapping(node, node.test ? 'case' : 'default');
					push_case_head_mapping(node);
				}
				return;
			} else if (node.type === 'ClassDeclaration' || node.type === 'ClassExpression') {
				if (has_location(node)) {
					push_source_keyword_token('class', node.decorators?.at(-1)?.end ?? node.start, node);
				}

				// Visit in source order: decorators, id, typeParameters, superClass,
				// superTypeParameters, implements, body
				if (node.decorators) {
					for (const decorator of node.decorators) {
						visit(decorator);
					}
				}
				if (node.id) {
					visit(node.id);
				}
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.superClass) {
					visit(node.superClass);

					// TypeScript reports base-class errors (TS2507 on a value that is
					// not a constructor, TS2509, TS2510) on the whole superclass
					// expression, and Volar drops a diagnostic whose end it cannot map.
					// Identifiers, member expressions, calls and parenthesized
					// expressions map their whole span, but an array literal and a
					// non-null assertion (`maybe!`) don't.
					if (
						node.superClass.type === 'ArrayExpression' ||
						node.superClass.type === 'TSNonNullExpression'
					) {
						push_verify_only_span_mapping(node.superClass);
					}
				}
				if (node.superTypeParameters) {
					visit(node.superTypeParameters);
				}
				if (node.implements) {
					for (const heritage of node.implements) {
						visit(heritage);
					}
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'ClassBody') {
				// Visit body in order
				if (node.body) {
					for (const member of node.body) {
						visit(member);
					}
				}
				return;
			} else if (node.type === 'MethodDefinition') {
				if (node.decorators) {
					for (const decorator of node.decorators) {
						visit(decorator);
					}
				}
				push_modifier_tokens(node);

				if (node.computed) {
					set_bracket_computed_mapping(node);
				}

				if (node.key.type === 'Literal') {
					handle_literal(node.key);
				} else {
					visit(node.key);
				}

				// The parser stores a class method's type parameters on the
				// MethodDefinition, not on its FunctionExpression / TSDeclareMethod value.
				if (node.typeParameters) {
					visit(node.typeParameters);
				}

				if (node.value) {
					visit(node.value);
				}
				return;
			} else if (node.type === 'SequenceExpression') {
				// Visit expressions in order
				if (node.expressions) {
					for (const expr of node.expressions) {
						visit(expr);
					}
				}
				return;
			} else if (node.type === 'SpreadElement' || node.type === 'RestElement') {
				// TypeScript reports some errors on a whole rest parameter (TS2370 on a
				// type that is not an array), which starts at the `...`.
				if (node.type === 'RestElement' && has_location(node)) {
					push_source_keyword_token('...', node.start, node);
					push_points_mapping(node, '...');
				}
				// TypeScript reports some errors on a whole spread (TS2698 on
				// `{ ...value }` when the value is not an object), so it maps like a
				// literal: its ends as points, and its `...` for TypeScript 7.
				if (
					node.type === 'SpreadElement' &&
					has_location(node) &&
					push_points_mapping(node, '...')
				) {
					const ellipsis = find_source_token(source_tokens, '...', node.start, 'after');
					if (ellipsis && ellipsis.start === node.start) push_position_only_token(ellipsis, '...');
				}
				// Visit the argument
				if (node.argument) {
					visit(node.argument);
					// Visit type annotation if present (for RestElement)
					if (/** @type {AST.Pattern} */ (node.argument).typeAnnotation) {
						visit(
							/** @type {AST.Node} */ (/** @type {AST.Pattern} */ (node.argument).typeAnnotation),
						);
					}
				}
				// RestElement itself can have typeAnnotation
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'YieldExpression' || node.type === 'AwaitExpression') {
				// Visit the argument if present
				if (node.argument) {
					visit(node.argument);
				}

				// An `await` the compiler added around a generated closure, or a
				// `yield*` that delegates to a generated generator, has no authored
				// keyword to map. The keyword maps for diagnostics only, from where
				// its own text is printed: a lowered `@if (yield 1)` prints the
				// expression in parentheses that share its start.
				if (has_location(node)) {
					const text = node.type === 'AwaitExpression' ? 'await' : 'yield';
					const keyword = find_source_token(source_tokens, text, node.start, 'after');
					if (keyword?.loc && keyword.start < node.end) {
						tokens.push({
							source: text,
							generated: text,
							loc: keyword.loc,
							metadata: {},
							mappingData: mapping_data_verify_only,
						});
					}
				}
				return;
			} else if (node.type === 'ChainExpression') {
				// Visit the expression
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'Super' || node.type === 'ThisExpression') {
				// Leaf nodes, no children. TypeScript reports on the bare keyword
				// (e.g. TS2683 implicit `this`, TS17009 `this` before `super()`),
				// so map it like an identifier.
				if (has_location(node)) {
					const keyword = source.slice(node.start, node.end);
					tokens.push({ source: keyword, generated: keyword, loc: node.loc, metadata: {} });
				}
				return;
			} else if (node.type === 'MetaProperty') {
				// Visit meta and property (e.g., new.target, import.meta)
				if (node.meta) {
					visit(node.meta);
				}
				if (node.property) {
					visit(node.property);
				}
				return;
			} else if (node.type === 'EmptyStatement' || node.type === 'DebuggerStatement') {
				if (node.type === 'DebuggerStatement') {
					push_statement_keyword_token(node, 'debugger');
					push_statement_end_mapping(node);
				}
				return;
			} else if (node.type === 'LabeledStatement') {
				// Visit label and statement
				if (node.label) {
					visit(node.label);
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'BreakStatement' || node.type === 'ContinueStatement') {
				const keyword = node.type === 'BreakStatement' ? 'break' : 'continue';
				push_statement_mappings(node, keyword);
				push_statement_keyword_token(node, keyword);
				// Visit label if present
				if (node.label) {
					visit(node.label);
				}
				push_statement_end_mapping(node);
				return;
			} else if (node.type === 'WithStatement') {
				// Visit object and body
				if (node.object) {
					visit(node.object);
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'JSXFragment') {
				// Visit children in order
				if (node.children) {
					for (const child of node.children) {
						visit(/** @type {AST.Node} */ (child));
					}
				}
				return;
			} else if (node.type === 'JSXClosingFragment' || node.type === 'JSXOpeningFragment') {
				// These are handled by their parent nodes
				return;
			} else if (node.type === 'JSXMemberExpression') {
				// Visit object and property (e.g., <Foo.Bar>)
				if (node.object) {
					visit(node.object);
				}
				if (node.property) {
					visit(node.property);
				}
				return;
			} else if (node.type === 'JSXNamespacedName') {
				// Visit namespace and name (e.g., <svg:circle>)
				if (node.namespace) {
					visit(node.namespace);
				}
				if (node.name) {
					visit(node.name);
				}
				return;
			} else if (node.type === 'JSXEmptyExpression') {
				// No children
				return;
			} else if (node.type === 'TemplateElement') {
				// Leaf node, no children to visit
				return;
			} else if (node.type === 'PrivateIdentifier') {
				add_private_identifier_tokens(node);
				return; // Leaf node, don't traverse further
			} else if (node.type === 'PropertyDefinition') {
				// Visit in source order: decorators, modifiers, key, typeAnnotation, value
				if (node.decorators) {
					for (const decorator of node.decorators) {
						visit(decorator);
					}
				}
				push_modifier_tokens(node);
				if (node.computed) {
					set_bracket_computed_mapping(node);
				}
				if (node.key) {
					visit(node.key);
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				if (node.value) {
					visit(node.value);
				}
				return;
			} else if (node.type === 'Decorator') {
				// `@expr` on a class or class member
				visit(node.expression);
				return;
			} else if (node.type === 'StaticBlock') {
				// Visit body
				if (node.body) {
					for (const statement of node.body) {
						visit(statement);
					}
				}
				return;
			} else if (node.type === 'ImportExpression') {
				// Visit in source order: source, then the options of
				// `import(source, options)` and `import.defer(source, options)`
				if (node.source) {
					visit(node.source);
				}
				if (node.options) {
					visit(node.options);
				}
				return;
			} else if (node.type === 'ParenthesizedExpression') {
				// The parser does not give parentheses metadata, so a cloned one
				// that the transform never visited has none.
				if (node.metadata?.forceMapping && has_location(node)) {
					const mapping = get_mapping_from_node(node, src_to_gen_map, gen_line_offsets);
					if (node.metadata.skipParenthesisMapping) {
						mapping.generatedOffsets[0] = mapping.generatedOffsets[0] + 1; // Skip the opening parenthesis
						mapping.generatedLengths[0] = mapping.generatedLengths[0] - 2; // Skip both parentheses
					}
					mappings.push(mapping);
				} else {
					push_authored_span_mapping(node, node.expression);
				}
				// Visit the wrapped expression
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'TSAsExpression' || node.type === 'TSSatisfiesExpression') {
				// Type assertion: value as Type
				if (node.expression) {
					visit(node.expression);
				}
				// TypeScript reports a failed check (TS1360) on the `satisfies` keyword.
				if (node.type === 'TSSatisfiesExpression' && has_location(node)) {
					const covers = covered_span(node.expression);
					if (covers) {
						push_keyword_after_cover('satisfies', covers.end);
					} else if (has_location(node.expression)) {
						push_source_keyword_token('satisfies', node.expression.end, node);
					}
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSNonNullExpression') {
				// Non-null assertion: value!
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'TSTypeAssertion') {
				// Type assertion: <Type>value
				if (node.expression) {
					visit(node.expression);
				}
				// Skip typeAnnotation
				return;
			} else if (
				node.type === 'TSTypeParameterInstantiation' ||
				node.type === 'TSTypeParameterDeclaration'
			) {
				push_type_list_mappings(node);
				// Generic type parameters - visit to collect type variable names
				if (node.params) {
					for (const param of node.params) {
						visit(param);
					}
				}
				return;
			} else if (node.type === 'TSTypeParameter') {
				// Type parameter like T in <T> or key in mapped types
				push_modifier_tokens(node);
				visit(node.name);
				if (node.constraint) {
					visit(node.constraint);
				}
				if (node.default) {
					visit(node.default);
				}
				return;
			} else if (node.type === 'TSTypeAnnotation') {
				// Type annotation - visit the type
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSTypeReference') {
				// Type reference like "string" or "Array<T>"
				if (node.typeName) {
					visit(node.typeName);
				}

				// typeParameters and typeArguments (different parsers use different names)
				// tsTypeParameters is a bug in the estree-typescript
				// but we fixed in the analyzer to typeArguments.

				if (node.typeArguments) {
					push_type_mapping(node);
					visit(node.typeArguments);
				}
				return;
			} else if (node.type === 'TSQualifiedName') {
				// Qualified name (e.g., Foo.Bar in types)
				if (node.left) {
					visit(node.left);
				}
				if (node.right) {
					visit(node.right);
				}
				return;
			} else if (node.type === 'TSArrayType') {
				// Array type like T[]
				if (node.elementType) {
					visit(node.elementType);
				}
				return;
			} else if (node.type === 'TSTupleType') {
				// Tuple type like [string, number]
				if (node.elementTypes) {
					for (const type of node.elementTypes) {
						visit(type);
					}
				}
				return;
			} else if (node.type === 'TSUnionType' || node.type === 'TSIntersectionType') {
				// Union (A | B) or Intersection (A & B) types
				if (node.types) {
					for (const type of node.types) {
						visit(type);
					}
				}
				return;
			} else if (node.type === 'TSFunctionType' || node.type === 'TSConstructorType') {
				// Function or constructor type
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.parameters) {
					for (const param of node.parameters) {
						visit(param);
						// Visit type annotation on the parameter
						if (
							/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param).typeAnnotation
						) {
							visit(
								/** @type {AST.Node} */ (
									/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
										.typeAnnotation
								),
							);
						}
					}
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSTypeLiteral') {
				push_literal_mappings(node, '{', '}');
				// Object type literal { foo: string }
				if (node.members) {
					for (const member of node.members) {
						visit(member);
					}
				}
				return;
			} else if (node.type === 'TSPropertySignature') {
				if (has_location(node)) {
					const start_text = node.readonly
						? 'readonly'
						: node.computed
							? '['
							: node.key.type === 'Identifier'
								? node.key.name
								: source.slice(node.start, node.key.end);
					const mapping = declaration_mapping(node, start_text);
					if (mapping) {
						const end = mapping.generatedOffsets[0] + mapping.generatedLengths[0];
						// esrap's containing type/interface prints member separators
						// after the property's own end marker. TS includes that `;`
						// in its PropertySignature range, even when it was not authored.
						if (generated_code[end] === ';') mapping.generatedLengths[0]++;
						mappings.push(mapping);
					}
				}
				// Property signature in type
				if (node.key) {
					visit(node.key);
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSMethodSignature') {
				push_member_mappings(node);
				// Method signature in type
				if (node.key) {
					visit(node.key);
				}
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.parameters) {
					for (const param of node.parameters) {
						visit(param);
						// Visit type annotation on the parameter
						if (
							/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param).typeAnnotation
						) {
							visit(
								/** @type {AST.Node} */ (
									/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
										.typeAnnotation
								),
							);
						}
					}
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSIndexSignature') {
				push_member_mappings(node);
				// Index signature [key: string]: Type
				if (node.parameters) {
					for (const param of node.parameters) {
						visit(param);
						// Visit type annotation on the parameter
						if (
							/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param).typeAnnotation
						) {
							visit(
								/** @type {AST.Node} */ (
									/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
										.typeAnnotation
								),
							);
						}
					}
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (
				node.type === 'TSCallSignatureDeclaration' ||
				node.type === 'TSConstructSignatureDeclaration'
			) {
				push_member_mappings(node);
				// Call or construct signature
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.parameters) {
					for (const param of node.parameters) {
						visit(param);
						// Visit type annotation on the parameter
						if (
							/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param).typeAnnotation
						) {
							visit(
								/** @type {AST.Node} */ (
									/** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
										.typeAnnotation
								),
							);
						}
					}
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSConditionalType') {
				// Conditional type: T extends U ? X : Y
				if (node.checkType) {
					visit(node.checkType);
				}
				if (node.extendsType) {
					visit(node.extendsType);
				}
				if (node.trueType) {
					visit(node.trueType);
				}
				if (node.falseType) {
					visit(node.falseType);
				}
				return;
			} else if (node.type === 'TSInferType') {
				// Infer type: infer T
				if (node.typeParameter) {
					visit(node.typeParameter);
				}
				return;
			} else if (node.type === 'TSParenthesizedType') {
				// Parenthesized type: (T)
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSTypeOperator') {
				// Type operator: keyof T, readonly T
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSIndexedAccessType') {
				// Indexed access: T[K]
				if (node.objectType) {
					visit(node.objectType);
				}
				if (node.indexType) {
					visit(node.indexType);
				}
				return;
			} else if (node.type === 'TSMappedType') {
				// Mapped type: { [K in keyof T as N]: ... }
				if (node.typeParameter) {
					visit(node.typeParameter);
				}
				if (node.nameType) {
					// TypeScript reports a key type that is not a property key (TS2322) on
					// the whole remapping type, which can have no mapped token, as `{}`.
					push_verify_only_span_mapping(node.nameType);
					visit(node.nameType);
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSLiteralType') {
				// Literal type: "foo" | 123 | true
				if (node.literal) {
					// `-1` and a template have more than one token
					if (node.literal.type !== 'Literal') push_type_mapping(node);
					visit(node.literal);
				}
				return;
			} else if (node.type === 'TSExpressionWithTypeArguments') {
				// Expression with type arguments: Foo<Bar>
				if (node.expression) {
					visit(node.expression);
				}
				if (node.typeParameters) {
					push_type_mapping(node);
					visit(node.typeParameters);
				}
				return;
			} else if (node.type === 'TSImportType') {
				// Import type: import("module", { with: { … } }).Type<Args>
				// TypeScript reports some errors on the whole import type (TS1340 on
				// a module used as a type without `typeof`).
				push_verify_only_span_mapping(node);
				if (node.argument) {
					visit(node.argument);
				}
				if (node.options) {
					visit(node.options);
				}
				if (node.qualifier) {
					visit(node.qualifier);
				}
				if (node.typeArguments) {
					visit(node.typeArguments);
				}
				return;
			} else if (node.type === 'TSTypeQuery') {
				// Type query: typeof x
				if (node.metadata?.this_parameter) push_this_type_mapping(node);
				if (node.exprName) {
					visit(node.exprName);
				}
				if (node.typeArguments) {
					visit(node.typeArguments);
				}
				return;
			} else if (node.type === 'TSInterfaceDeclaration') {
				// Interface declaration
				if (node.id) {
					visit(node.id);
				}
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.extends) {
					for (const ext of node.extends) {
						visit(ext);
					}
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'TSInterfaceBody') {
				// Interface body
				if (node.body) {
					for (const member of node.body) {
						visit(member);
					}
				}
				return;
			} else if (node.type === 'TSTypeAliasDeclaration') {
				// Type alias
				if (node.id) {
					visit(node.id);
				}
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSEnumDeclaration') {
				if (has_location(node)) {
					const start = node.start;
					const keyword = ['declare', 'const', 'enum'].find((text) =>
						source.startsWith(text, start),
					);
					if (keyword) push_statement_keyword_token(node, keyword);
				}
				// Visit id and members
				if (node.id) {
					visit(node.id);
				}
				for (const member of node.body.members) {
					visit(member);
				}
				push_block_end_token(node);
				return;
			} else if (node.type === 'TSEnumMember') {
				// Visit id and initializer
				if (node.id) {
					visit(node.id);
				}
				if (node.initializer) {
					visit(node.initializer);
				}
				return;
			} else if (node.type === 'TSModuleDeclaration') {
				// Namespace/module declaration. TypeScript reports one outside a module
				// body at its first token (TS1235, TS1234), as the parser does.
				// A dotted name's inner part (`B` in `namespace A.B`) starts at its
				// name, which may spell a keyword.
				if (has_location(node) && node.id?.start !== node.start) {
					const start = node.start;
					const keyword = ['declare', 'namespace', 'module', 'global'].find((text) =>
						source.startsWith(text, start),
					);
					if (keyword) push_statement_keyword_token(node, keyword);
				}
				if (node.id) {
					visit(node.id);
				}
				if (node.body) {
					visit(node.body);
				}
				return;
			} else if (node.type === 'TSModuleBlock') {
				// Module body
				if (node.body) {
					for (const statement of node.body) {
						visit(statement);
					}
				}
				return;
			} else if (node.type === 'TSNamedTupleMember') {
				// Named tuple member: [name: Type]
				if (node.label) {
					visit(node.label);
				}
				if (node.elementType) {
					visit(node.elementType);
				}
				return;
			} else if (node.type === 'TSRestType') {
				// Rest type: ...T[]
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (node.type === 'TSOptionalType') {
				// Optional type: T?
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			} else if (
				node.type === 'TSAnyKeyword' ||
				node.type === 'TSUnknownKeyword' ||
				node.type === 'TSNumberKeyword' ||
				node.type === 'TSObjectKeyword' ||
				node.type === 'TSBooleanKeyword' ||
				node.type === 'TSBigIntKeyword' ||
				node.type === 'TSStringKeyword' ||
				node.type === 'TSSymbolKeyword' ||
				node.type === 'TSVoidKeyword' ||
				node.type === 'TSUndefinedKeyword' ||
				node.type === 'TSNullKeyword' ||
				node.type === 'TSNeverKeyword' ||
				node.type === 'TSThisType' ||
				node.type === 'TSIntrinsicKeyword'
			) {
				// Primitive type keywords - leaf nodes, no children. TypeScript
				// reports on the whole keyword (e.g. TS2355 on a `number` return
				// type), so map it like an identifier.
				if (has_location(node)) {
					const keyword = source.slice(node.start, node.end);
					tokens.push({ source: keyword, generated: keyword, loc: node.loc, metadata: {} });
				}
				return;
			} else if (node.type === 'TSDeclareFunction') {
				// TypeScript declare function: declare function foo(): void;
				// Visit in source order: id, typeParameters, params, returnType
				if (node.id) {
					visit(node.id);
				}
				if (node.typeParameters) {
					visit(node.typeParameters);
				}
				for (const param of node.params) {
					visit(param);
					const annotation = /** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
						.typeAnnotation;
					if (annotation) {
						visit(annotation);
					}
				}
				if (node.returnType) {
					visit(node.returnType);
				}
				return;
			} else if (node.type === 'TSExportAssignment') {
				// TypeScript export assignment: export = foo;
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'TSNamespaceExportDeclaration') {
				// TypeScript namespace export: export as namespace foo;
				if (has_location(node)) {
					// TypeScript reports a nested one (TS1316) on the whole statement,
					// up to the `;` the printer writes whether or not the source has one.
					const mapping = declaration_mapping(node, EXPORT_KEYWORD);
					if (mapping) {
						const end = mapping.generatedOffsets[0] + mapping.generatedLengths[0];
						if (generated_code[end] === ';') mapping.generatedLengths[0]++;
						mappings.push(mapping);
					}
					push_source_keyword_token('export', node.start, node);
					push_source_keyword_token('as', node.start, node);
					push_source_keyword_token('namespace', node.start, node);
				}
				if (node.id) {
					visit(node.id);
				}
				return;
			} else if (node.type === 'TSExternalModuleReference') {
				// TypeScript external module reference: import foo = require('bar');
				if (node.expression) {
					visit(node.expression);
				}
				return;
			} else if (node.type === 'TSImportEqualsDeclaration') {
				// TypeScript import alias: import foo = ns.bar;
				// Visit in source order: id, then the referenced entity name
				if (node.isExport) {
					add_export_mapping(node);
				}
				if (node.id) {
					visit(node.id);
				}
				if (node.moduleReference) {
					visit(node.moduleReference);
				}
				return;
			} else if (node.type === 'TSInstantiationExpression') {
				// TypeScript instantiation expression: new Foo<T>()
				if (node.expression) {
					visit(node.expression);
				}
				if (node.typeArguments) {
					visit(node.typeArguments);
				}
				return;
			} else if (node.type === 'TSParameterProperty') {
				// Constructor parameter property: `private readonly x: T` / `public y = 1`.
				// The modifiers have no child nodes. The parameter is an Identifier
				// (annotation on it) or an AssignmentPattern (which visits its own
				// left-hand annotation).
				push_modifier_tokens(node);
				const parameter = /** @type {AST.Pattern} */ (/** @type {unknown} */ (node.parameter));
				visit(parameter);
				if (parameter.type === 'Identifier' && parameter.typeAnnotation) {
					visit(parameter.typeAnnotation);
				}
				return;
			} else if (/** @type {string} */ (node.type) === 'TSDeclareMethod') {
				// Bodyless class method value: an overload signature, `abstract m(): T;`,
				// or optional `m?(): T;`. The key was visited by MethodDefinition.
				// Visit in source order: typeParameters, params, returnType
				const method = /** @type {AST.TSDeclareFunction} */ (/** @type {unknown} */ (node));
				if (method.typeParameters) {
					visit(method.typeParameters);
				}
				for (const param of method.params) {
					visit(param);
					const annotation = /** @type {Exclude<AST.Parameter, AST.TSParameterProperty>} */ (param)
						.typeAnnotation;
					if (annotation) {
						visit(annotation);
					}
				}
				if (method.returnType) {
					visit(method.returnType);
				}
				return;
			} else if (node.type === 'TSTypePredicate') {
				// Type predicate: `x is T` / `asserts x is T` / `asserts x`
				if (node.parameterName) {
					visit(node.parameterName);
				}
				if (node.typeAnnotation) {
					visit(node.typeAnnotation);
				}
				return;
			}

			throw new Error(`Unhandled AST node type in mapping walker: ${node.type}`);
		},
	});

	add_preserved_comment_mappings({ comments: ast.metadata?.directives });

	for (const token of tokens) {
		if (token.generatedLoc) continue;
		const key = token_key(token);
		token_counts.set(key, (token_counts.get(key) ?? 0) + 1);
	}
	for (const token of tokens) {
		const source_text = token.source ?? '';
		const gen_text = token.generated;
		const source_start = loc_to_offset(
			token.loc.start.line,
			token.loc.start.column,
			src_line_offsets,
		);
		const source_length = token.sourceLength ?? source_text.length;
		const gen_length = gen_text.length;
		let gen_line_col;
		try {
			gen_line_col = get_generated_position_for_token(token);
		} catch {
			continue;
		}
		const gen_start = loc_to_offset(gen_line_col.line, gen_line_col.column, gen_line_offsets);

		/** @type {CustomMappingData} */
		const customData = {};

		// Add optional metadata from token if present
		if ('wordHighlight' in token.metadata) {
			customData.wordHighlight = token.metadata.wordHighlight;
		}
		if ('hover' in token.metadata) {
			customData.hover = token.metadata.hover;
		}
		if ('definition' in token.metadata) {
			customData.definition = token.metadata.definition;
		}

		mappings.push({
			sourceOffsets: [source_start],
			generatedOffsets: [gen_start],
			lengths: [source_length],
			generatedLengths: [gen_length],
			data: {
				...(token.mappingData ?? mapping_data),
				customData,
			},
		});
	}

	push_cover_mappings();
	add_diagnostic_mappings(
		mappings,
		errors,
		source,
		generated_code,
		src_to_gen_map,
		source_line_generated_map,
		gen_line_offsets,
	);

	if (uncheckedRanges.length > 0) {
		for (const mapping of mappings) {
			const start = mapping.sourceOffsets[0];
			// A directive that nothing uses is reported on its comment.
			if (mapped_comments.has(`${start}:${start + mapping.lengths[0]}`)) continue;
			if (mapping.data.verification && is_unchecked(mapping, uncheckedRanges)) {
				mapping.data = { ...mapping.data, verification: false };
			}
		}
	}

	// Sort mappings by start position, but prioritize narrower ranges that are fully contained
	// within wider ones. This ensures that specific tokens (like identifiers) take precedence
	// over broader ranges (like `if` consequent blocks) during language server lookups.
	// Otherwise, volar may pick the wrong mapping for diagnostics or other features.
	mappings.sort((a, b) => {
		const aStart = a.sourceOffsets[0];
		const aEnd = aStart + a.lengths[0];
		const bStart = b.sourceOffsets[0];
		const bEnd = bStart + b.lengths[0];

		if (aStart === bStart && aEnd === bEnd) {
			// ranges are identical
			return 0;
		}

		// Check if one range is fully contained within the other
		const bInsideA = bStart >= aStart && bEnd <= aEnd;
		const aInsideB = aStart >= bStart && aEnd <= bEnd;

		if (bInsideA) {
			// B (narrower) should come first
			return 1;
		}
		if (aInsideB) {
			// A (narrower) should come first
			return -1;
		}

		// Neither contains the other - sort by start position
		return aStart - bStart;
	});

	// Add a mapping for the very beginning of the file to handle import additions
	// This ensures that code actions adding imports at the top work correctly.
	// A completion maps its import edit only through a mapping with completions,
	// so a keyword mapped for diagnostics only does not replace it.
	if (
		!isImportDeclarationPresent &&
		mappings.length > 0 &&
		!mappings.some(
			(mapping) =>
				mapping.sourceOffsets[0] === 0 &&
				mapping.generatedOffsets[0] === 0 &&
				mapping.data.completion,
		)
	) {
		mappings.unshift({
			sourceOffsets: [0],
			generatedOffsets: [0],
			lengths: [1],
			generatedLengths: [1],
			data: {
				...mapping_data,
				customData: {},
			},
		});
	}

	/** @type {CodeMapping[]} */
	const cssMappings = [];
	for (let i = 0; i < css_regions.length; i++) {
		const region = css_regions[i];
		cssMappings.push({
			sourceOffsets: [region.start],
			generatedOffsets: [0],
			lengths: [region.content.length],
			generatedLengths: [region.content.length],
			data: {
				...mapping_data,
				customData: {
					embeddedId: region.id,
					content: region.content,
				},
			},
		});
	}

	/** @type {CodeMapping[]} */
	const scriptMappings = [];
	for (let i = 0; i < script_regions.length; i++) {
		const region = script_regions[i];
		scriptMappings.push({
			sourceOffsets: [region.start],
			generatedOffsets: [0],
			lengths: [region.content.length],
			generatedLengths: [region.content.length],
			data: {
				...mapping_data,
				customData: {
					embeddedId: region.id,
					content: region.content,
				},
			},
		});
	}

	return {
		code: generated_code,
		mappings,
		cssMappings,
		scriptMappings,
		...(uncheckedRanges.length > 0 ? { uncheckedRanges } : null),
	};
}

/**
 * The generated ranges errors can't be reported in, without the names in them
 * that errors can land on.
 *
 * @param {number[]} starts
 * @param {number[]} ends
 * @param {number[]} name_starts
 * @param {number[]} name_ends
 * @returns {Array<[start: number, end: number]>}
 */
function unchecked_ranges(starts, ends, name_starts, name_ends) {
	const events = [
		...starts.map((at) => [at, 1]),
		...ends.map((at) => [at, -1]),
		...name_starts.map((at) => [at, -1000]),
		...name_ends.map((at) => [at, 1000]),
	].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	/** @type {Array<[number, number]>} */
	const ranges = [];
	let depth = 0;
	let start = 0;
	for (const [at, change] of events) {
		if (depth <= 0 && depth + change > 0) start = at;
		else if (depth > 0 && depth + change <= 0 && at > start) ranges.push([start, at]);
		depth += change;
	}
	return ranges;
}

/**
 * Whether all of a mapping's code is in a range errors can't be reported in.
 *
 * @param {CodeMapping} mapping
 * @param {Array<[start: number, end: number]>} ranges in order, without overlaps
 * @returns {boolean}
 */
function is_unchecked({ generatedOffsets, generatedLengths }, ranges) {
	let low = 0;
	let high = ranges.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (ranges[middle][1] > generatedOffsets[0]) high = middle;
		else low = middle + 1;
	}
	const range = ranges[low];
	return (
		range !== undefined &&
		range[0] <= generatedOffsets[0] &&
		generatedOffsets.every((start, i) => start + generatedLengths[i] <= range[1])
	);
}

/**
 * Build a `VolarMappingsResult` from generated code plus source-map metadata.
 *
 * Framework packages are responsible for producing the generated AST/code/map.
 * Core owns the generic mapping conversion and result envelope so the editor
 * integration is not coupled to any specific framework package.
 *
 * @param {{
 * 	ast: AST.Program,
 * 	ast_from_source: AST.Program,
 * 	source: string,
 * 	generated_code: string,
 * 	source_map: RawSourceMap,
 * 	errors?: CompileError[],
 * 	post_processing_changes?: PostProcessingChanges,
 * 	line_offsets?: LineOffsets,
 * }} params
 * @returns {VolarMappingsResult}
 */
export function create_volar_mappings_result({
	ast,
	ast_from_source,
	source,
	generated_code,
	source_map,
	errors = [],
	post_processing_changes,
	line_offsets,
}) {
	const result = convert_source_map_to_mappings(
		ast,
		ast_from_source,
		source,
		generated_code,
		source_map,
		/** @type {PostProcessingChanges} */ (post_processing_changes),
		line_offsets ?? build_line_offsets(generated_code),
		errors,
	);

	return {
		...result,
		sourceAst: ast_from_source,
		errors,
	};
}

/**
 * Whether `node` holds an element with the closing tag that loose recovery
 * adds to a tag left unclosed (#978).
 * @param {AST.Node} node
 * @returns {boolean}
 */
function holds_recovered_closing(node) {
	if (
		node.type === 'JSXElement' &&
		/** @type {AST.TSRXJSXElement} */ (node).closingElement?.metadata?.recovered
	) {
		return true;
	}
	return child_nodes(node).some(holds_recovered_closing);
}

/**
 * Parser diagnostics can point at source-only tokens that are intentionally
 * omitted or rewritten away in generated TSX. Add a narrow mapping so the
 * language-server diagnostic plugin can translate those exact source ranges.
 *
 * @param {CodeMapping[]} mappings
 * @param {CompileError[]} errors
 * @param {string} source
 * @param {string} generated_code
 * @param {Map<string, Array<{ line: number, column: number }>>} src_to_gen_map
 * @param {Map<number, Array<{ column: number, position: { line: number, column: number } }>> | null} source_line_generated_map
 * @param {LineOffsets} gen_line_offsets
 */
function add_diagnostic_mappings(
	mappings,
	errors,
	source,
	generated_code,
	src_to_gen_map,
	source_line_generated_map,
	gen_line_offsets,
) {
	if (errors.length === 0 || !source_line_generated_map) {
		return;
	}

	/** @type {CodeMapping[]} */
	const diagnostic_mappings = [];

	for (const error of errors) {
		const start = error.pos;
		if (start === undefined) continue;
		const end = error.end && error.end > start ? error.end : start + 1;
		if (has_exact_source_map_position(error, src_to_gen_map)) {
			if (!is_unclosed_fragment_error(error, source)) {
				// An error on code that no mapping covers any of, at the start of a
				// printed node, gets an anchor: on the word itself where the editor's
				// code prints it as written without mapping it, and otherwise on the
				// whitespace before the node (`accessor` before a method's name).
				if (!maps_any_of(mappings, start, end)) {
					const loc = /** @type {{ line: number, column: number }} */ (error.loc?.start);
					const positions = (src_to_gen_map.get(`${loc.line}:${loc.column}`) ?? []).map(
						(position) => loc_to_offset(position.line, position.column, gen_line_offsets),
					);
					// The word printed as written and not mapped (`async` in `declare
					// async function f(): void;`): an anchor on it, as a mapping of it.
					const text = source.slice(start, end);
					const printed = positions.find((generated) => generated_code.startsWith(text, generated));
					/** @type {CodeMapping | null | undefined} */
					const anchor =
						printed !== undefined
							? {
									sourceOffsets: [start],
									generatedOffsets: [printed],
									lengths: [text.length],
									generatedLengths: [text.length],
									data: {
										...mapping_data_verify_only,
										customData: { diagnosticAnchor: true },
									},
								}
							: positions
									.map((generated) =>
										anchor_before(start, end, generated, mappings, generated_code),
									)
									.find(Boolean);
					if (anchor) diagnostic_mappings.push(anchor);
				}
				continue;
			}
			// The mapping walker gives a fragment's `<>` no mapping, so an unclosed
			// `<>` that the editor's code prints, where esrap records its position,
			// gets an anchor on that `<>`, and one it leaves out gets an anchor as
			// any error does (#1322).
			const fragment = unclosed_fragment_anchor(
				error,
				generated_code,
				src_to_gen_map,
				gen_line_offsets,
			);
			if (fragment) {
				diagnostic_mappings.push(fragment);
				continue;
			}
		}

		const length = end - start;
		const generated_start = get_nearest_generated_offset_from_source_line_map(
			error,
			source_line_generated_map,
			gen_line_offsets,
			generated_code,
		);
		if (generated_start === null) {
			// Nothing before it on its line is printed, as for a modifier the
			// editor's code leaves out at the start of a statement (`abstract` in
			// `abstract namespace N {}`): an anchor on the space before the code
			// after it on the line.
			const loc = error.loc?.start;
			const following = loc
				? get_following_source_line_generated_position(
						source_line_generated_map,
						loc.line,
						loc.column,
					)
				: null;
			const anchor =
				following &&
				anchor_before(
					start,
					end,
					loc_to_offset(following.line, following.column, gen_line_offsets),
					mappings,
					generated_code,
				);
			if (anchor) diagnostic_mappings.push(anchor);
			continue;
		}

		// On code that no mapping covers any of, an anchor on the whitespace
		// before the code after it on its line, where there is one (see
		// `anchor_before`).
		const loc = error.loc?.start;
		const following =
			loc && !maps_any_of(mappings, start, end)
				? get_following_source_line_generated_position(
						source_line_generated_map,
						loc.line,
						loc.column,
					)
				: null;
		const before =
			following &&
			anchor_before(
				start,
				end,
				loc_to_offset(following.line, following.column, gen_line_offsets),
				mappings,
				generated_code,
			);
		if (before) {
			diagnostic_mappings.push(before);
			continue;
		}

		// The anchor covers one character of the generated code: the source
		// token isn't in it, so any more would map unrelated code, which
		// TypeScript's errors on that code would then show at the token. The
		// editor maps the error's one character back to its whole range.
		diagnostic_mappings.push({
			sourceOffsets: [start],
			generatedOffsets: [generated_start],
			lengths: [length],
			generatedLengths: [generated_code.length === 0 ? 0 : 1],
			data: {
				...mapping_data_verify_only,
				customData: { diagnosticAnchor: true },
			},
		});
	}

	// Anchors on code, of errors with other ranges, at one generated character
	// would map each error back through the first: each takes as much of its
	// line as its range then, as such an anchor did before. One on whitespace
	// stays there.
	for (const anchor of diagnostic_mappings) {
		const generated = anchor.generatedOffsets[0];
		if (
			anchor.generatedLengths?.[0] !== 1 ||
			regex_whitespace.test(generated_code[generated]) ||
			!diagnostic_mappings.some(
				(other) =>
					other !== anchor &&
					other.generatedOffsets[0] === generated &&
					other.lengths[0] !== anchor.lengths[0],
			)
		) {
			continue;
		}
		const line_end = generated_code.indexOf('\n', generated);
		const room = (line_end === -1 ? generated_code.length : line_end) - generated;
		anchor.generatedLengths = [Math.max(1, Math.min(anchor.lengths[0], room))];
	}

	mappings.unshift(...diagnostic_mappings);
}

/**
 * The offset of the first character at or after `offset` in `code` that is
 * neither whitespace nor in a comment.
 * @param {string} code
 * @param {number} offset
 * @returns {number}
 */
function skip_trivia(code, offset) {
	let at = offset;
	while (at < code.length) {
		if (regex_whitespace.test(code[at])) {
			at++;
		} else if (code.startsWith('//', at)) {
			const line_end = code.slice(at).search(/[\n\r\u2028\u2029]/);
			at = line_end === -1 ? code.length : at + line_end;
		} else if (code.startsWith('/*', at)) {
			const close = code.indexOf('*/', at + 2);
			at = close === -1 ? code.length : close + 2;
		} else {
			break;
		}
	}
	return at;
}

/**
 * Whether a mapping that reports diagnostics covers any of the source range.
 * @param {CodeMapping[]} mappings
 * @param {number} start
 * @param {number} end
 * @returns {boolean}
 */
function maps_any_of(mappings, start, end) {
	return mappings.some(
		(mapping) =>
			mapping.data?.verification &&
			mapping.sourceOffsets.some(
				(offset, i) => offset < end && start < offset + mapping.lengths[i],
			),
	);
}

/**
 * An anchor from the source range of an error on code that the editor's code
 * leaves out or doesn't map to whitespace before `generated`, where the code
 * after it starts in the editor's code, or `null` when there isn't two
 * characters of whitespace there or code is mapped there. Volar maps a
 * diagnostic that starts where a mapping ends through that mapping, so the
 * anchor goes on the first of the two: TypeScript reports no error at
 * whitespace, so its errors on the code after it still show on that code.
 * @param {number} start
 * @param {number} end
 * @param {number} generated
 * @param {CodeMapping[]} mappings
 * @param {string} generated_code
 * @returns {CodeMapping | null}
 */
function anchor_before(start, end, generated, mappings, generated_code) {
	const before = generated - 2;
	if (
		before < 0 ||
		!regex_whitespace.test(generated_code[before]) ||
		!regex_whitespace.test(generated_code[before + 1])
	) {
		return null;
	}
	const taken = mappings.some((mapping) =>
		mapping.generatedOffsets.some(
			(offset, i) =>
				offset <= before + 1 && before < offset + (mapping.generatedLengths ?? mapping.lengths)[i],
		),
	);
	if (taken) return null;
	return {
		sourceOffsets: [start],
		generatedOffsets: [before],
		lengths: [end - start],
		generatedLengths: [1],
		data: {
			...mapping_data_verify_only,
			customData: { diagnosticAnchor: true },
		},
	};
}

/**
 * Whether `error` is an unclosed `<>`'s TSRX1001, recorded over the `<>`.
 * @param {CompileError} error
 * @param {string} source
 * @returns {boolean}
 */
function is_unclosed_fragment_error(error, source) {
	return (
		error.code === DIAGNOSTIC_CODES.UNCLOSED_TAG &&
		error.pos !== undefined &&
		regex_opening_fragment.test(source.slice(error.pos, error.end ?? error.pos))
	);
}

/**
 * An anchor from an unclosed `<>`'s TSRX1001 to the `<>` the editor's code
 * prints at the position esrap records for it, or `null`.
 * @param {CompileError} error
 * @param {string} generated_code
 * @param {Map<string, Array<{ line: number, column: number }>>} src_to_gen_map
 * @param {LineOffsets} gen_line_offsets
 * @returns {CodeMapping | null}
 */
function unclosed_fragment_anchor(error, generated_code, src_to_gen_map, gen_line_offsets) {
	const loc = error.loc?.start;
	if (!loc || error.pos === undefined) return null;
	const end = error.end ?? error.pos;
	for (const position of src_to_gen_map.get(`${loc.line}:${loc.column}`) ?? []) {
		const generated = loc_to_offset(position.line, position.column, gen_line_offsets);
		if (generated_code.startsWith('<>', generated)) {
			return {
				sourceOffsets: [error.pos],
				generatedOffsets: [generated],
				lengths: [end - error.pos],
				generatedLengths: ['<>'.length],
				data: {
					...mapping_data_verify_only,
					customData: { diagnosticAnchor: true },
				},
			};
		}
	}
	return null;
}

/**
 * @param {CompileError} error
 * @param {Map<string, Array<{ line: number, column: number }>>} src_to_gen_map
 */
function has_exact_source_map_position(error, src_to_gen_map) {
	const loc = error.loc?.start;
	return !!loc && src_to_gen_map.has(`${loc.line}:${loc.column}`);
}

/**
 * @param {AST.NodeWithLocation} node
 * @param {Map<string, Array<{ line: number, column: number }>>} src_to_gen_map
 */
function has_source_map_boundaries(node, src_to_gen_map) {
	const { start, end } = node.loc;
	return (
		src_to_gen_map.has(`${start.line}:${start.column}`) &&
		src_to_gen_map.has(`${end.line}:${end.column}`)
	);
}

/**
 * The name of the authored identifier a member expression or call starts
 * with, through objects, callees, tags and `!`, as the printer writes it.
 * Undefined for one that starts with other code, such as `this`, parentheses,
 * a literal, a `new` or a call a pass added. Each node's name is kept in
 * `names`, so the members of a long chain don't each walk the whole chain.
 * @param {AST.Node} node
 * @param {Map<AST.Node, string | undefined>} names the names found so far in
 * one mapping conversion; a node's name can change between conversions
 * @returns {string | undefined}
 */
function leftmost_name(node, names) {
	/** @type {AST.Node[]} */
	const chain = [];
	/** @type {AST.Node | undefined} */
	let current = node;
	/** @type {string | undefined} */
	let name;
	while (current) {
		if (names.has(current)) {
			name = names.get(current);
			break;
		}
		chain.push(current);
		if (current.type === 'Identifier') {
			// A name a pass added, such as a wrapper's callee, isn't the node's.
			name = current.loc ? current.name : undefined;
			break;
		}
		current =
			current.type === 'MemberExpression'
				? current.object
				: current.type === 'CallExpression'
					? current.callee
					: current.type === 'TaggedTemplateExpression'
						? current.tag
						: current.type === 'TSNonNullExpression'
							? current.expression
							: undefined;
	}
	for (const part of chain) names.set(part, name);
	return name;
}

/**
 * The parser token for `text` nearest to `offset`: the last one ending at or
 * before it (`before`), or the first one starting at or after it (`after`).
 * Acorn keeps a keyword or punctuator in its type and leaves `value` unset for
 * punctuators; a name, contextual keywords like `satisfies` included, carries
 * its text in `value`. A backtracking parser can record tokens out of order,
 * so the search compares offsets rather than trusting array order.
 * @param {Parse.Token[] | undefined} tokens
 * @param {string} text
 * @param {number} offset
 * @param {'before' | 'after'} direction
 * @returns {Parse.Token | undefined}
 */
function find_source_token(tokens, text, offset, direction) {
	/** @type {Parse.Token | undefined} */
	let found;
	for (const token of tokens ?? []) {
		const token_text =
			token.type.keyword ?? (token.type.label === 'name' ? token.value : token.type.label);
		if (token_text !== text) continue;
		if (direction === 'before') {
			if (token.end <= offset && (!found || token.end > found.end)) found = token;
		} else if (token.start >= offset && (!found || token.start < found.start)) {
			found = token;
		}
	}
	return found;
}

/**
 * @param {CompileError} error
 * @param {Map<number, Array<{ column: number, position: { line: number, column: number } }>>} source_line_generated_map
 * @param {LineOffsets} gen_line_offsets
 * @param {string} generated_code
 */
function get_nearest_generated_offset_from_source_line_map(
	error,
	source_line_generated_map,
	gen_line_offsets,
	generated_code,
) {
	const loc = error.loc?.start;
	if (!loc || generated_code.length === 0) {
		return null;
	}

	const position = get_nearest_source_line_generated_position(
		source_line_generated_map,
		loc.line,
		loc.column,
	);
	if (!position) {
		return null;
	}

	const generated_offset =
		loc_to_offset(position.line, position.column, gen_line_offsets) +
		('sourceColumn' in position ? loc.column - position.sourceColumn : 0);
	// The column only carries over on the generated line of the code it's from.
	const next_line = gen_line_offsets[position.line] ?? generated_code.length;
	return Math.max(0, Math.min(generated_offset, next_line - 1, generated_code.length - 1));
}

/**
 * @param {Map<number, Array<{ column: number, position: { line: number, column: number } }>>} source_line_generated_map
 * @param {number} line
 * @param {number} column
 * @returns {{ line: number, column: number, sourceColumn: number } | null}
 */
function get_nearest_source_line_generated_position(source_line_generated_map, line, column) {
	const line_positions = source_line_generated_map.get(line);
	if (!line_positions?.length) {
		return null;
	}
	line_positions.sort((a, b) => a.column - b.column);

	let low = 0;
	let high = line_positions.length - 1;
	let best = -1;
	while (low <= high) {
		const mid = (low + high) >> 1;
		if (line_positions[mid].column <= column) {
			best = mid;
			low = mid + 1;
		} else {
			high = mid - 1;
		}
	}

	if (best === -1) {
		return null;
	}

	const entry = line_positions[best];
	const position = entry.position;
	return { line: position.line, column: position.column, sourceColumn: entry.column };
}

/**
 * The generated position of the first code printed after `column` on the
 * source line, or `null`.
 * @param {Map<number, Array<{ column: number, position: { line: number, column: number } }>>} source_line_generated_map
 * @param {number} line
 * @param {number} column
 * @returns {{ line: number, column: number } | null}
 */
function get_following_source_line_generated_position(source_line_generated_map, line, column) {
	let found = null;
	for (const entry of source_line_generated_map.get(line) ?? []) {
		if (entry.column > column && (!found || entry.column < found.column)) found = entry;
	}
	return found?.position ?? null;
}

/**
 * Remove byte-for-byte duplicate mappings. Framework compilers that extract
 * shared helpers or replay JSX can emit identical mapping entries for the
 * same source and generated span; Volar merges duplicates into a single
 * hover/navigation result, so deduping upstream avoids a stutter.
 *
 * @param {CodeMapping[]} mappings
 * @returns {CodeMapping[]}
 */
export function dedupe_mappings(mappings) {
	// keep for now more for testing and maybe logging later.
	// We should not use deduping and instead should be
	// fixing source map generation or mapping generation
	return mappings;
	// const deduped = [];
	// const seen = new Set();

	// for (const mapping of mappings) {
	// 	const key = JSON.stringify(serialize_mapping_value(mapping));

	// 	if (seen.has(key)) {
	// 		continue;
	// 	}

	// 	seen.add(key);
	// 	deduped.push(mapping);
	// }

	// return deduped;
}

/**
 * Serialize a mapping (or any nested value) into a stable JSON-friendly
 * shape so {@link dedupe_mappings} can compare two entries by content.
 * Object keys are sorted and functions are reduced to their source so
 * structurally-identical entries produce the same string.
 *
 * @param {unknown} value
 * @returns {unknown}
 */
export function serialize_mapping_value(value) {
	if (typeof value === 'function') {
		return value.toString();
	}

	if (Array.isArray(value)) {
		return value.map(serialize_mapping_value);
	}

	if (value && typeof value === 'object') {
		return Object.fromEntries(
			Object.entries(value)
				.sort(([left], [right]) => left.localeCompare(right))
				.map(([key, nested_value]) => [key, serialize_mapping_value(nested_value)]),
		);
	}

	return value;
}
