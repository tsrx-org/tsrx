/** @import * as AST from 'estree' */
/** @import * as ESRap from 'esrap' */
/** @import * as ESTreeJSX from 'estree-jsx' */

import tsx from 'esrap/languages/tsx';
import {
	format_comment,
	get_line_comments_after,
	is_file_level_pragma,
	is_ts_suppression_directive,
	should_preserve_comment,
	should_preserve_jsx_tooling_comment,
} from '../../comment-utils.js';
import { build_source_line_offsets } from '../../source-map-utils.js';
import {
	child_nodes,
	has_location,
	is_layout_whitespace,
	is_organized_import,
} from '../../utils/ast.js';
import * as b from '../../utils/builders.js';
import { with_deferred_imports } from '../imports.js';
import { get_directive_line, print_on_directive_line, UNCHECKED_RANGE } from './directive-line.js';

/**
 * Zimmerframe provides `path` as the ancestor chain. A native template node in
 * the children list of any JSX element/fragment renders as a JSX child;
 * anywhere else it renders as a standalone expression (e.g. a return value).
 * The parent may be a parsed native template node or a synthetic fragment the
 * transform built around render children — either way a bare expression in a
 * child slot would print as JSX text.
 *
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
export function in_jsx_child_context(path) {
	const parent = path[path.length - 1];
	return !!parent && (parent.type === 'JSXElement' || parent.type === 'JSXFragment');
}

/** @type {Record<string, string>} */
const JSX_TEXT_ESCAPES = { '<': '&lt;', '>': '&gt;' };

/** The characters that `escape_jsx_text` writes as character references. */
export const regex_jsx_text_escaped = /[<>]/g;

/**
 * JSX text as the output writes it. A `JSXText` node's `raw` is its text as
 * written, character references included (`&amp;`), and JSX reads it the same
 * way; `value` is what it renders, with the references decoded. TSRX text can
 * also hold characters that JSX text can't: a `<` or `>` in template text
 * (`<span><3</span>`, `a > b`). The target's JSX toolchain rejects a bare `<`
 * or `>` (esbuild, oxc, TypeScript) or gives no output (vue-jsx-vapor), so each
 * is written as a character reference, which JSX decodes back to the same
 * character. The references already in the text stay as written. A raw-text
 * `<script>` body is never JSX text (see `create_script_body`).
 *
 * @param {string} raw
 * @returns {string}
 */
export function escape_jsx_text(raw) {
	return raw.replace(regex_jsx_text_escaped, (ch) => JSX_TEXT_ESCAPES[ch]);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
export function is_empty_jsx_fragment(node) {
	return (
		node?.type === 'JSXFragment' &&
		!(node.children || []).some(
			(child) => child && (child.type !== 'JSXText' || child.raw.trim() !== ''),
		)
	);
}

/**
 * Maintain TSRX transform path metadata: every node seen by the walker
 * carries its current ancestor path for downstream CSS pruning and mapping
 * helpers.
 *
 * @param {AST.Node} node
 * @param {AST.Node[]} path
 * @returns {void}
 */
export function set_node_path_metadata(node, path) {
	if (!node.metadata) {
		node.metadata = { path: [...path] };
	} else {
		node.metadata.path = [...path];
	}
}

/**
 * Wrap esrap's `tsx()` printer with TSRX's printing fixes and comment handling.
 *
 * Shared across all JSX-producing targets (React, Preact, Solid).
 *
 * @param {boolean} [type_only] A typeOnly/volar print, whose comments
 * stay with their owners; build prints stay sparse.
 * @param {AST.CommentWithLocation[]} [comments] Source comments. In type-only
 * output, file-wide pragmas lead the program while documentation and scoped
 * annotations stay with their declarations, members, or statements. A sparse
 * print with explicitly supplied comments retains its existing leading-pragma
 * behavior. Ordinary build callers supply no comments.
 * @param {string | null} [hashbang] The source's hashbang line (`#!…`, see
 * `get_hashbang`), printed as the output's first line. The parser also reports
 * it as the `Line` comment at offset 0, which is then never printed as `//…`.
 * @param {string} [source] The source text. In type-only output, the comments
 * and spaces after an import or a re-export on its line print after it as
 * written.
 */
export function tsx_with_ts_locations(
	type_only = false,
	comments = undefined,
	hashbang = null,
	source = undefined,
) {
	const base = with_deferred_imports(/** @type {ESRap.Visitors<AST.Node>} */ (tsx({})));
	const { _: base_visitor, ...base_visitors } = base;
	const preserve_comments = comments !== undefined;
	const preserve_owner_comments = type_only && preserve_comments;
	/** @type {Set<string> | null} */
	const emitted_comments = preserve_comments ? new Set() : null;
	/**
	 * The statements that the editor output ends without a `;`, as the source
	 * does. TypeScript writes the code of an edit with or without `;` as most
	 * statements of the file do, and TypeScript 7 offers a completion at the end
	 * of a name only inside text that is the same in both files (#1064). A `;`
	 * stays where the next line could continue the statement.
	 * @type {WeakSet<AST.Node>}
	 */
	const semicolon_free = new WeakSet();

	/**
	 * Find the statements of `node`'s statement list that end without `;`.
	 * @param {AST.Node} node
	 */
	const mark_semicolon_free = (node) => {
		if (!type_only || source === undefined) return;
		const statements =
			node.type === 'SwitchCase'
				? node.consequent
				: STATEMENT_LISTS.has(node.type)
					? /** @type {AST.Program | AST.BlockStatement} */ (node).body
					: null;
		if (!Array.isArray(statements)) return;
		/** @type {AST.Node | null} */
		let next = null;
		for (let index = statements.length - 1; index >= 0; index--) {
			const statement = statements[index];
			const owner = semicolon_free_statement(statement, source);
			// A statement the compiler prints in two places is decided for each.
			if (owner && (!next || starts_with_word(next))) semicolon_free.add(owner);
			else if (owner) semicolon_free.delete(owner);
			// The printer leaves out empty statements.
			if (statement.type !== 'EmptyStatement') next = statement;
		}
	};

	/**
	 * @param {AST.CommentWithLocation} comment
	 * @param {ESRap.Context} context
	 * @param {boolean} [inline] Follow the comment with a space, not a line break.
	 * @param {boolean} [kept] The caller keeps a comment the policy would drop.
	 */
	const write_preserved_comment = (comment, context, inline = false, kept = false) => {
		if (
			!emitted_comments ||
			(hashbang !== null && comment.start === 0) ||
			!(
				kept ||
				(preserve_owner_comments
					? should_preserve_jsx_tooling_comment(comment)
					: should_preserve_comment(comment))
			)
		) {
			return;
		}
		const key = comment_key(comment);
		if (emitted_comments.has(key)) return;
		emitted_comments.add(key);
		if (comment.loc) context.location(comment.loc.start.line, comment.loc.start.column);
		context.write(format_comment(comment));
		if (comment.loc) context.location(comment.loc.end.line, comment.loc.end.column);
		if (inline) {
			context.write(' ');
		} else {
			context.newline();
		}
	};

	/**
	 * Write the tooling comments between two JSX children, in block form.
	 * @param {any} node
	 * @param {ESRap.Context} context
	 */
	const write_inner_comments = (node, context) => {
		if (!emitted_comments || !preserve_owner_comments) return;
		for (const comment of /** @type {AST.CommentWithLocation[]} */ (node.innerComments ?? [])) {
			if (!should_preserve_jsx_tooling_comment(comment) || comment.value.includes('*/')) continue;
			const key = comment_key(comment);
			if (emitted_comments.has(key)) continue;
			emitted_comments.add(key);
			if (comment.loc) context.location(comment.loc.start.line, comment.loc.start.column);
			context.write(
				comment.type === 'Line' ? `/* ${comment.value.trim()} */` : `/*${comment.value}*/`,
			);
			if (comment.loc) context.location(comment.loc.end.line, comment.loc.end.column);
		}
	};

	/**
	 * Write the rest of the line after an import or a re-export as written, when
	 * it has only comments and spaces. TypeScript then keeps a comment with its
	 * import when Organize Imports moves the import. The line is then the same
	 * text up to the next line in both files, which TypeScript 7 needs to apply
	 * an edit (see also `add_line_point` in `segments.js`).
	 * @param {AST.Node} node
	 * @param {ESRap.Context} context
	 */
	const write_rest_of_line = (node, context) => {
		if (!emitted_comments || source === undefined || !is_organized_import(node)) return;
		let end = /** @type {number} */ (node.end);
		for (const comment of get_line_comments_after(node, source)) {
			emitted_comments.add(comment_key(comment));
			context.write(source.slice(end, comment.start));
			context.location(comment.loc.start.line, comment.loc.start.column);
			context.write(source.slice(comment.start, comment.end));
			context.location(comment.loc.end.line, comment.loc.end.column);
			end = comment.end;
		}
		let spaces_end = end;
		while (source[spaces_end] === ' ' || source[spaces_end] === '\t') spaces_end++;
		if (
			spaces_end === source.length ||
			source[spaces_end] === '\n' ||
			source[spaces_end] === '\r'
		) {
			context.write(source.slice(end, spaces_end));
		}
	};

	/**
	 * Write the leading comments the type view keeps so that each TypeScript
	 * directive covers the same code as in the source. TypeScript applies a
	 * directive to the first line after the one where it ends that is neither
	 * blank nor a line comment. So comments that share a line stay on one line,
	 * a block comment after a directive stays, since it ends the directive's
	 * reach, and a directive on the line where the node starts is left out: it
	 * covers the source line after it, which the printer may split or join.
	 * @param {AST.Node} node
	 * @param {ESRap.Context} context
	 * @returns {boolean} Whether a directive written here covers the line where
	 * the node starts.
	 */
	const write_leading_comments = (node, context) => {
		if (!node.leadingComments || !node.loc) return false;
		const start_line = node.loc.start.line;
		/** @type {Array<{ comment: AST.CommentWithLocation, kept: boolean }>} */
		const written = [];
		let after_directive = false;
		for (const comment of node.leadingComments) {
			if (!has_location(comment)) continue;
			const directive = is_ts_suppression_directive(comment);
			if (directive && comment.loc.end.line === start_line) continue;
			const kept = after_directive && comment.type === 'Block';
			if (kept || should_preserve_jsx_tooling_comment(comment)) written.push({ comment, kept });
			after_directive ||= directive;
		}
		let covers_node = false;
		for (let i = 0; i < written.length; i++) {
			const { comment, kept } = written[i];
			const next_line = written[i + 1]?.comment.loc.start.line ?? start_line;
			write_preserved_comment(comment, context, comment.loc.end.line === next_line, kept);
			covers_node ||=
				source !== undefined &&
				is_ts_suppression_directive(comment) &&
				get_directive_line(comment, source) === start_line;
		}
		return covers_node;
	};

	/** Whether the type view has a directive, so that its lines matter. */
	const has_directives =
		preserve_owner_comments &&
		source !== undefined &&
		/** @type {AST.CommentWithLocation[]} */ (comments).some(is_ts_suppression_directive);

	/**
	 * The directives over each source line.
	 * @type {Map<number, AST.CommentWithLocation[]>}
	 */
	const line_directives = new Map();
	if (has_directives) {
		for (const comment of /** @type {AST.CommentWithLocation[]} */ (comments)) {
			if (!is_ts_suppression_directive(comment)) continue;
			const line = get_directive_line(comment, source);
			line_directives.set(line, [...(line_directives.get(line) ?? []), comment]);
		}
	}

	/**
	 * The nodes that a directive leads in the middle of the statement that is being
	 * printed, which lays out their lines.
	 * @type {AST.Node[]}
	 */
	let led_nodes = [];

	/** @type {WeakSet<AST.Node>} */
	const jsx_children = new WeakSet();

	/**
	 * Write the directives over the line of `node` that are not in the output yet:
	 * those in the middle of a statement, such as over an argument, an attribute or
	 * a type. The first node of the line writes them. The source has a line break
	 * there, so the output can too. They are found by line, since the parser can
	 * attach one to the code before it, or to all of `a.b` when it is over `.b`.
	 * @param {AST.Node} node
	 * @param {ESRap.Context} context
	 * @returns {boolean}
	 */
	const write_line_directives = (node, context) => {
		const directives = (node.loc && line_directives.get(node.loc.start.line))?.filter(
			(comment) => !emitted_comments?.has(comment_key(comment)),
		);
		if (
			!directives?.length ||
			// Between JSX children, a comment is in braces (see `write_inner_comments`).
			jsx_children.has(node) ||
			// The expression in it writes them.
			node.type === 'JSXExpressionContainer' ||
			node.metadata?.directive_over_type
		) {
			return false;
		}
		// A comment right after a `<` would make it `</` in TSX.
		context.newline();
		write_leading_comments({ ...node, leadingComments: directives }, context);
		return true;
	};

	/**
	 * Whether a directive can cover a line of a statement after its first.
	 * @param {AST.Node} node
	 */
	const holds_directives = (node) => {
		if (!has_directives || shares_line(node)) return false;
		const { loc } = node;
		return (
			!loc ||
			[...line_directives.keys()].some((line) => line > loc.start.line && line <= loc.end.line)
		);
	};

	/**
	 * The template node whose leading directive `node` prints: an element, a
	 * fragment, what the compiler made of one or of a block
	 * (`metadata.comments_from`), or a `return` the compiler added to one.
	 * @param {AST.Node} node
	 * @returns {AST.NodeWithLocation & AST.Node | null}
	 */
	const get_directive_owner = (node) => {
		if (node.type === 'ReturnStatement') {
			if (!node.argument || keyword_node(node, 'return', source).loc) return null;
			node = node.argument;
		}
		const owner =
			node.metadata?.comments_from ??
			(node.type === 'JSXElement' || node.type === 'JSXFragment' ? node : null);
		if (!owner?.leadingComments || !has_location(owner)) return null;
		const leads = owner.leadingComments.some(
			(comment) =>
				has_location(comment) &&
				is_ts_suppression_directive(comment) &&
				comment.loc.end.line !== owner.loc.start.line &&
				!emitted_comments?.has(comment_key(comment)),
		);
		return leads ? owner : null;
	};

	/**
	 * Print a node after the directive that leads `owner`, which the node stands
	 * for, with nothing after it on the line the directive covers.
	 * @param {AST.Node} node
	 * @param {AST.Node & AST.NodeWithLocation} owner
	 * @param {ESRap.Context} context
	 */
	const print_after_directive = (node, owner, context) => {
		// A line break can go before a statement, but not before any expression.
		const wrap = node.type !== 'ReturnStatement';
		if (wrap) {
			context.write('(');
			context.newline();
		}
		write_leading_comments(owner, context);
		print_on_line(node, owner, owner.loc.start.line, context);
		if (wrap) {
			context.newline();
			context.write(')');
		}
	};

	/**
	 * The source line of the code printed last, for a tag without a location.
	 * @type {number | undefined}
	 */
	let printed_line;

	/**
	 * @param {AST.Node} node
	 * @param {AST.Node} owner the authored node on the line that `node` stands for
	 * @param {number} start
	 * @param {ESRap.Context} context
	 */
	const print_on_line = (node, owner, start, context) => {
		if (!base_visitor || source === undefined) return;
		printed_line = start;
		const covered = { start, end: get_last_covered_line(owner, start) };
		print_on_directive_line(node, context, covered, [], source, visitors, base_visitor);
	};

	/**
	 * An element the compiler made, with its code in the order of the source: an
	 * attribute such as `fallback` can hold a later branch than the children or
	 * the next attribute, and a directive over the first covers only that one.
	 * @param {AST.TSRXJSXElement} node
	 * @returns {AST.TSRXJSXElement}
	 */
	const in_source_order = (node) => {
		const { openingElement, children } = node;
		let { attributes } = openingElement;
		if (has_location(node) || attributes.some(has_location)) return node;

		let line = 0;
		const lines = new Map(attributes.map((item) => [item, (line = get_code_line(item) ?? line)]));
		const fragment = b.jsx_fragment(children);
		const [child] = children;
		const expression =
			children.length === 1 && child.type === 'JSXExpressionContainer' ? child.expression : null;
		const is_value = expression !== null && expression.type !== 'JSXEmptyExpression';
		// A loop's names come before what it loops over, which gives them their types
		// when it also comes first in the output.
		const first = get_code_line(
			expression?.type === 'ArrowFunctionExpression' ? expression.body : fragment,
		);
		const is_moved = first !== undefined && Math.max(...lines.values()) > first;
		if (is_moved) {
			const value = is_value
				? /** @type {ESTreeJSX.JSXExpressionContainer} */ (child)
				: b.jsx_expression_container(fragment);
			const attribute = b.jsx_attribute(b.jsx_id('children'), value);
			lines.set(attribute, first);
			attributes = [...attributes, attribute];
		}
		attributes = [...attributes].sort((x, y) => (lines.get(x) ?? 0) - (lines.get(y) ?? 0));
		return {
			...node,
			openingElement: {
				...openingElement,
				attributes,
				selfClosing: is_moved || openingElement.selfClosing,
			},
			...(is_moved ? { children: [], closingElement: null } : null),
		};
	};

	/**
	 * Print an element or a fragment with each child that starts a line in the
	 * source at the start of a line, since TypeScript applies a directive to all
	 * of the next line. The compilers drop the line breaks between children,
	 * which render nothing.
	 * @param {AST.TSRXJSXElement | AST.TSRXJSXFragment} node
	 * @param {ESRap.Context} context
	 */
	const print_children_on_lines = (node, context) => {
		if (node.type === 'JSXElement') node = in_source_order(node);
		const [opening, closing] =
			node.type === 'JSXElement'
				? [node.openingElement, node.closingElement]
				: [node.openingFragment, node.closingFragment];
		let line = get_line(opening, 'end') ?? printed_line;
		context.visit(opening);
		context.indent();
		/** @type {AST.Node} */
		let previous = opening;
		for (const child of /** @type {AST.Node[]} */ (node.children)) {
			if (is_layout_whitespace(child)) continue;
			jsx_children.add(child);
			const start = get_line(child, 'start');
			if (start !== line) {
				context.newline();
				printed_line = start ?? printed_line;
			}
			const directive = get_inner_directive(previous);
			if (
				directive &&
				start !== undefined &&
				start === get_directive_line(directive, /** @type {string} */ (source))
			) {
				print_on_line(child, child, start, context);
			} else if (get_directive_owner(child)) {
				context.write('{');
				context.visit(child);
				context.write('}');
			} else {
				context.visit(child);
			}
			previous = child;
			line = get_line(child, 'end');
		}
		context.dedent();
		if (!closing) return;
		if ((get_line(closing, 'start') ?? node.loc?.end.line ?? line) !== line) context.newline();
		context.visit(closing);
	};

	/**
	 * Elements and fragments that print in parentheses. TSX reads an element
	 * only as a unary operand: `<b>ok</b>.type` is the element followed by a
	 * separate `.type` statement, and `class A extends <div /> {}` doesn't
	 * parse. So an element needs its parentheses as the object of a member,
	 * call, tagged-template, `!` or type-argument suffix (an instantiation
	 * expression), a `new` callee, or a superclass. TSX also reads a `<` right
	 * after an element as the start of another element, so an element that
	 * ends the left operand of `<` needs them too (see
	 * `element_before_less_than`). The build parse drops the source's
	 * parentheses, and esrap ranks an element as a primary expression, which
	 * it never wraps there. The editor parse keeps them as a
	 * `ParenthesizedExpression`, which prints them.
	 * @type {WeakSet<AST.Node>}
	 */
	const parenthesized_elements = new WeakSet();

	/**
	 * @template {AST.Node} T
	 * @param {((node: T, context: ESRap.Context) => void) | undefined} print
	 * @param {T} node
	 * @param {AST.Node | null | undefined} operand
	 * @param {ESRap.Context} context
	 */
	const print_with_element_operand = (print, node, operand, context) => {
		const wrap = operand?.type === 'JSXElement' || operand?.type === 'JSXFragment';
		if (wrap) parenthesized_elements.add(operand);
		/** @type {NonNullable<typeof print>} */ (print)(node, context);
		if (wrap) parenthesized_elements.delete(operand);
	};

	/**
	 * @template {AST.Node} T
	 * @param {((node: T, context: ESRap.Context) => void) | undefined} print
	 * @param {T} node
	 * @param {ESRap.Context} context
	 */
	const print_element = (print, node, context) => {
		const wrap = parenthesized_elements.has(node);
		if (wrap) context.write('(');
		/** @type {NonNullable<typeof print>} */ (print)(node, context);
		if (wrap) context.write(')');
	};

	const leading_preserved = (/** @type {AST.Program} */ program) => {
		if (!preserve_comments || !comments?.length) return [];
		// Injected statements (dynamic-import/try-import prepends) carry no
		// loc; anchor "leading" on the first statement that maps to source,
		// else every preserved comment in the file would hoist to the top.
		const first = program.body.find((node) => node.loc);
		return comments.filter(
			(comment) =>
				(preserve_owner_comments
					? is_file_level_pragma(comment)
					: should_preserve_comment(comment)) &&
				(first?.loc == null ||
					(comment.loc &&
						(comment.loc.end.line < first.loc.start.line ||
							(comment.loc.end.line === first.loc.start.line &&
								comment.loc.end.column <= first.loc.start.column)))),
		);
	};

	/**
	 * Print an import or a re-export as it is in the source, through its names,
	 * when the compiler did not change it, else with `print`.
	 * @template {AST.Node} T
	 * @param {T} node
	 * @param {ESRap.Context} context
	 * @param {((node: T, context: ESRap.Context) => void) | undefined} print
	 */
	const print_as_written = (node, context, print) => {
		const names =
			type_only && source !== undefined && is_organized_import(node)
				? import_names_as_written(
						/** @type {AST.ImportDeclaration | AST.ExportAllDeclaration | AST.ExportNamedDeclaration} */ (
							/** @type {unknown} */ (node)
						),
						source,
					)
				: null;
		if (!names || source === undefined) {
			/** @type {NonNullable<typeof print>} */ (print)(node, context);
			return;
		}
		let offset = /** @type {number} */ (node.start);
		for (const comment of comments ?? []) {
			if (comment.start >= offset && comment.end <= /** @type {number} */ (node.end)) {
				emitted_comments?.add(comment_key(comment));
			}
		}
		for (const name of names) {
			write_source_text(source.slice(offset, name.start), context);
			context.visit(name);
			offset = name.end;
		}
		write_source_text(source.slice(offset, node.end), context);
	};

	const marker_line = type_only && source !== undefined ? unchecked_marker_line(source) : 0;

	/** @type {ESRap.Visitors<AST.Node>} */
	const wrappers = {
		// esrap prints `import { a as a }` and `export { a as a }` as `{ a }`,
		// which the editor's output keeps as written, as it keeps `a: a`.
		ImportSpecifier: (node, context) => {
			if (!type_only || !written_twice(node.imported, node.local)) {
				/** @type {NonNullable<typeof base.ImportSpecifier>} */ (base.ImportSpecifier)(
					node,
					context,
				);
				return;
			}
			if (node.importKind === 'type') context.write('type ');
			context.visit(node.imported);
			context.write(' as ');
			context.visit(node.local);
		},
		ExportSpecifier: (node, context) => {
			if (!type_only || !written_twice(node.local, node.exported)) {
				/** @type {NonNullable<typeof base.ExportSpecifier>} */ (base.ExportSpecifier)(
					node,
					context,
				);
				return;
			}
			if (node.exportKind === 'type') context.write('type ');
			context.visit(node.local);
			context.write(' as ');
			context.visit(node.exported);
		},
		TemplateLiteral: (node, context) => {
			if (!type_only) {
				/** @type {NonNullable<typeof base.TemplateLiteral>} */ (base.TemplateLiteral)(
					node,
					context,
				);
				return;
			}
			// esrap writes quasis directly, without visiting or locating them. Anchor
			// each literal token independently of expressions whose printed size changes.
			// Located quasis retain their authored text; transforms must create unlocated
			// quasis when replacing it. Read the source to preserve CR/CRLF spelling,
			// which the parser normalizes to LF in value.raw.
			for (let index = 0; index < node.quasis.length; index++) {
				const quasi = node.quasis[index];
				let raw = quasi.value.raw;
				let loc;
				if (source !== undefined && has_location(quasi)) {
					raw = source.slice(quasi.start, quasi.end);
					loc = quasi.loc;
				}
				const suffix = quasi.tail ? '`' : '${';
				if (loc) context.location(loc.start.line, loc.start.column - 1);
				context.write((index === 0 ? '`' : '}') + raw + suffix);
				if (loc) context.location(loc.end.line, loc.end.column + suffix.length);
				if (/[\r\n\u2028\u2029]/.test(raw)) context.multiline = true;
				if (index < node.expressions.length) context.visit(node.expressions[index]);
			}
		},
		Program: (node, context) => {
			// A hashbang is only valid as the very first line of a module.
			if (hashbang !== null) {
				context.location(1, 0);
				context.write(hashbang);
				context.newline();
			}
			for (const comment of leading_preserved(node)) {
				write_preserved_comment(comment, context);
			}
			const program = type_only && source !== undefined ? with_import_blocks(node, source) : node;
			/** @type {NonNullable<typeof base.Program>} */ (base.Program)(program, context);
			// The declarations `add_component_types` gives the module.
			const { declarations } = node.metadata ?? {};
			if (!type_only || !declarations) return;
			context.newline();
			context.location(marker_line, UNCHECKED_RANGE.start);
			context.newline();
			context.write(declarations);
			context.location(marker_line, UNCHECKED_RANGE.end);
		},
		// The editor output writes an import or a re-export as it is in the
		// source: TypeScript 7 applies an Organize Imports edit only to text that
		// is the same in both files. One the compiler changed prints in esrap's
		// layout, which writes `export *  from` with two spaces.
		ImportDeclaration: (node, context) => {
			print_as_written(node, context, base.ImportDeclaration);
		},
		ExportAllDeclaration: (node, context) => {
			print_as_written(node, context, base.ExportAllDeclaration);
		},
		ExportNamedDeclaration: (node, context) => {
			print_as_written(node, context, base.ExportNamedDeclaration);
		},
		ExpressionStatement: (node, context) => {
			if (semicolon_free.has(node)) {
				context.visit(node.expression);
				return;
			}
			/** @type {NonNullable<typeof base.ExpressionStatement>} */ (base.ExpressionStatement)(
				node,
				context,
			);
		},
		// esrap's printers of these statements end them with `;`.
		VariableDeclaration: (node, context) => {
			const keyword = keyword_node(node, node.declare ? 'declare' : node.kind, source);
			if (!semicolon_free.has(node)) {
				/** @type {NonNullable<typeof base.VariableDeclaration>} */ (base.VariableDeclaration)(
					keyword,
					context,
				);
				return;
			}
			if (node.declare) {
				write_keyword('declare', keyword, context);
				context.write(' ');
				context.write(node.kind);
			} else {
				write_keyword(node.kind, keyword, context);
			}
			context.write(' ');
			context.visit(node.declarations[0]);
		},
		ReturnStatement: (node, context) => {
			const keyword = keyword_node(node, 'return', source);
			if (!semicolon_free.has(node)) {
				/** @type {NonNullable<typeof base.ReturnStatement>} */ (base.ReturnStatement)(
					keyword,
					context,
				);
				return;
			}
			write_keyword('return', keyword, context);
			if (node.argument) {
				context.write(' ');
				context.visit(node.argument);
			}
		},
		SwitchStatement: (node, context) => {
			/** @type {NonNullable<typeof base.SwitchStatement>} */ (base.SwitchStatement)(
				keyword_node(node, 'switch', source),
				context,
			);
		},
		SwitchCase: (node, context) => {
			/** @type {NonNullable<typeof base.SwitchCase>} */ (base.SwitchCase)(
				keyword_node(node, node.test ? 'case' : 'default', source),
				context,
			);
		},
		BlockStatement: (node, context) => {
			/** @type {NonNullable<typeof base.BlockStatement>} */ (base.BlockStatement)(
				keyword_node(node, '{', source),
				context,
			);
		},
		// esrap writes a delegating `yield*` as one token and maps its end to the
		// keyword's start plus six, which is past the `*` only when the source
		// writes `yield*`. With a space or a comment before the `*`, the `*` maps
		// from where the source has it, and what follows from after it.
		YieldExpression: (node, context) => {
			const star = delegate_star_position(node, source);
			if (!star) {
				/** @type {NonNullable<typeof base.YieldExpression>} */ (base.YieldExpression)(
					node,
					context,
				);
				return;
			}
			context.write('yield');
			context.location(star.line, star.column);
			context.write('*');
			context.location(star.line, star.column + 1);
			if (node.argument) {
				context.write(' ');
				context.visit(node.argument);
			}
		},
		// esrap's tsx printer writes `<T,>` for every one-parameter list, but
		// only an arrow needs it: TSX reads `<T>(…) => …` as a JSX tag. Other
		// lists print as written.
		ArrowFunctionExpression: (node, context) => {
			if (node.typeParameters?.params.length === 1) {
				arrow_type_parameters.add(node.typeParameters);
			}
			/** @type {NonNullable<typeof base.ArrowFunctionExpression>} */ (
				base.ArrowFunctionExpression
			)(node, context);
		},
		TSTypeParameterDeclaration: (node, context) => {
			if (arrow_type_parameters.has(node)) {
				/** @type {NonNullable<typeof base.TSTypeParameterDeclaration>} */ (
					base.TSTypeParameterDeclaration
				)(node, context);
				return;
			}
			context.write('<');
			for (let i = 0; i < node.params.length; i++) {
				if (i > 0) context.write(', ');
				context.visit(node.params[i]);
			}
			context.write('>');
		},
		// esrap writes an interface's `{` and `}` around the body it visits, so the
		// body's end, after the `}` in the source, would map before the generated
		// `}`. Without the body's location the braces map through their tokens.
		TSInterfaceDeclaration: (node, context) => {
			/** @type {NonNullable<typeof base.TSInterfaceDeclaration>} */ (base.TSInterfaceDeclaration)(
				{ ...node, body: { ...node.body, loc: undefined } },
				context,
			);
		},
		// esrap writes `readonly` but not `static` before an index signature (up to
		// at least esrap 2.4.0), which would turn a static signature into an
		// instance one (#1253).
		// UPSTREAM(sveltejs/esrap, not reported yet): remove once a release prints `static`
		TSIndexSignature: (node, context) => {
			if (/** @type {{ static?: boolean }} */ (node).static) context.write('static ');
			/** @type {NonNullable<typeof base.TSIndexSignature>} */ (base.TSIndexSignature)(
				node,
				context,
			);
		},
		// A class member and a parameter property print their modifiers in the
		// source's order, which esrap doesn't keep (see `member_modifiers`).
		MethodDefinition: (node, context) => {
			const print = /** @type {NonNullable<typeof base.MethodDefinition>} */ (
				base.MethodDefinition
			);
			const modifiers = reordered_modifiers(node, source);
			if (!modifiers) {
				print(node, context);
				return;
			}
			print_member_decorators(node, node.decorators, context, true);
			for (const modifier of modifiers) context.write(modifier.text + ' ');
			print(
				{
					...node,
					decorators: [],
					abstract: false,
					accessibility: undefined,
					override: false,
					static: false,
					value: { ...node.value, async: false },
				},
				context,
			);
		},
		PropertyDefinition: (node, context) => {
			const print = /** @type {NonNullable<typeof base.PropertyDefinition>} */ (
				base.PropertyDefinition
			);
			const modifiers = reordered_modifiers(node, source);
			if (!modifiers) {
				print(node, context);
				return;
			}
			print_member_decorators(node, node.decorators, context, true);
			for (const modifier of modifiers) context.write(modifier.text + ' ');
			print(
				{
					...node,
					decorators: [],
					abstract: false,
					accessibility: undefined,
					accessor: false,
					declare: false,
					override: false,
					readonly: false,
					static: false,
				},
				context,
			);
		},
		TSParameterProperty: (node, context) => {
			const modifiers = reordered_modifiers(node, source);
			if (!modifiers) {
				/** @type {NonNullable<typeof base.TSParameterProperty>} */ (base.TSParameterProperty)(
					node,
					context,
				);
				return;
			}
			// As esrap prints it: the parser gives the decorators to the parameter.
			const parameter = node.parameter;
			const parameter_decorators = parameter.decorators;
			const decorators = /** @type {AST.Node[] | undefined} */ (
				/** @type {unknown} */ (
					parameter_decorators?.length ? parameter_decorators : node.decorators
				)
			);
			print_member_decorators(node, decorators, context, false);
			for (const modifier of modifiers) context.write(modifier.text + ' ');
			if (parameter_decorators?.length) {
				parameter.decorators = [];
				context.visit(parameter);
				parameter.decorators = parameter_decorators;
			} else {
				context.visit(parameter);
			}
		},
		TSNamedTupleMember: (node, context) => {
			context.visit(node.label);
			if (node.optional) {
				context.write('?');
			}
			context.write(': ');
			context.visit(node.elementType);
		},
		// esrap's Property printer for method shorthand (`{ foo<T>() {} }`)
		// does not visit `value.typeParameters`, so the `<T>` is dropped from
		// the output and segments.js can't resolve the TSTypeParameterDeclaration's
		// source position. Override only the actual method-shorthand branch —
		// `{ foo: function() {} }` (`node.method === false`) and getters/setters
		// must fall through to base.Property to preserve their printed form.
		Property: (node, context) => {
			// esrap prints `a: a` as the shorthand `a`. In the editor's output that
			// leaves one of the two names without text of its own: TypeScript 7
			// drops the second's mapping, and TypeScript renames the shorthand by
			// adding the property, so renaming `a` turned `{ a: a }` into
			// `{ a: a: renamed }`.
			const name = node.value.type === 'AssignmentPattern' ? node.value.left : node.value;
			if (
				type_only &&
				!node.shorthand &&
				!node.computed &&
				!node.method &&
				node.kind === 'init' &&
				node.key.type === 'Identifier' &&
				written_twice(node.key, name)
			) {
				context.visit(node.key);
				context.write(': ');
				context.visit(node.value);
				return;
			}
			if (!node.method || node.value.type !== 'FunctionExpression') {
				/** @type {NonNullable<typeof base.Property>} */ (base.Property)(node, context);
				return;
			}
			const value = node.value;
			if (value.async) context.write('async ');
			if (value.generator) context.write('*');
			if (node.computed) context.write('[');
			context.visit(node.key);
			if (node.computed) context.write(']');
			if (value.typeParameters) {
				context.visit(value.typeParameters);
			}
			context.write('(');
			for (let i = 0; i < value.params.length; i++) {
				if (i > 0) context.write(', ');
				context.visit(value.params[i]);
			}
			context.write(')');
			if (value.returnType) context.visit(value.returnType);
			context.write(' ');
			context.visit(value.body);
		},

		// A comment between children is in an empty `{}` (see `#addTemplateText`
		// in `plugin.js`). In the editor's TypeScript, a tooling comment there
		// prints inside it in block form, `{/* @ts-expect-error */}`, which
		// TypeScript applies to the next line, as in TSX.
		JSXEmptyExpression: write_inner_comments,

		// `component-types.js` puts the comment between two children at the end of
		// the braces of the first one.
		JSXExpressionContainer: (node, context) => {
			if (!node.innerComments?.length) return base.JSXExpressionContainer?.(node, context);
			context.write('{');
			context.visit(node.expression);
			context.write(' ');
			write_inner_comments(node, context);
			context.write('}');
		},

		// Text prints from `raw`, as JSX printers do: `value` has its character
		// references decoded, so `&#123;x&#125;` would print as the expression
		// `{x}`.
		JSXText: (node, context) => {
			context.write(escape_jsx_text(node.raw), node);
		},

		// esrap's JSXOpeningElement printer doesn't emit `typeArguments`, so generic
		// component tags like `<RenderProp<User>>` lose the `<User>` in the output.
		JSXOpeningElement: (node, context) => {
			// A generated name (a lowered `<{tag}>`) follows no source token, so a
			// lone `<` would map the end of the source `<` to the generated name.
			if (node.name.type === 'JSXIdentifier' && !has_location(node.name)) {
				context.write(`<${node.name.name}`);
			} else {
				context.write('<');
				context.visit(node.name);
			}
			if (node.typeArguments) {
				context.visit(node.typeArguments);
			}
			/** @type {number | undefined} */
			let line;
			for (const attribute of node.attributes) {
				// One the compiler made can hold a later branch (see `in_source_order`).
				const start =
					has_directives && !has_location(attribute) ? get_code_line(attribute) : undefined;
				if (start && line && start !== line) context.newline();
				else context.write(' ');
				context.visit(attribute);
				if (has_directives) line = get_line(attribute, 'end') ?? line;
			}
			if (node.innerComments?.length) {
				context.write(' ');
				write_inner_comments(node, context);
			}
			if (node.selfClosing) {
				context.write(' /');
			}
			context.write('>');
		},
		JSXElement: (node, context) =>
			print_element(has_directives ? print_children_on_lines : base.JSXElement, node, context),
		JSXFragment: (node, context) =>
			print_element(has_directives ? print_children_on_lines : base.JSXFragment, node, context),
		MemberExpression: (node, context) =>
			print_with_element_operand(base.MemberExpression, node, node.object, context),
		CallExpression: (node, context) =>
			print_with_element_operand(base.CallExpression, node, node.callee, context),
		NewExpression: (node, context) =>
			print_with_element_operand(base.NewExpression, node, node.callee, context),
		TaggedTemplateExpression: (node, context) =>
			print_with_element_operand(base.TaggedTemplateExpression, node, node.tag, context),
		BinaryExpression: (node, context) =>
			print_with_element_operand(
				base.BinaryExpression,
				node,
				node.operator === '<' ? element_before_less_than(node.left) : null,
				context,
			),
		TSNonNullExpression: (node, context) =>
			print_with_element_operand(base.TSNonNullExpression, node, node.expression, context),
		TSInstantiationExpression: (node, context) =>
			print_with_element_operand(base.TSInstantiationExpression, node, node.expression, context),
		ClassDeclaration: (node, context) =>
			print_with_element_operand(base.ClassDeclaration, node, node.superClass, context),
		ClassExpression: (node, context) =>
			print_with_element_operand(base.ClassExpression, node, node.superClass, context),
		// esrap's TSExpressionWithTypeArguments printer only emits `expression`,
		// dropping interface heritage arguments such as the `<T>` in
		// `interface Foo<T> extends Bar<T> {}`. Besides changing the declaration's
		// semantics, that leaves segments.js unable to map the omitted node.
		TSExpressionWithTypeArguments: (node, context) => {
			context.visit(node.expression);
			if (node.typeParameters) {
				context.visit(node.typeParameters);
			}
		},
		// acorn-typescript marks `export import A = B` with `isExport` instead of
		// wrapping it in an ExportNamedDeclaration, and esrap's printer ignores
		// the flag, so the compiled module silently lost the alias's export.
		// Tooling prints mark both ends, as for an ExportNamedDeclaration, so
		// the whole exported statement maps back to its source.
		TSImportEqualsDeclaration: (node, context) => {
			const print = /** @type {NonNullable<typeof base.TSImportEqualsDeclaration>} */ (
				base.TSImportEqualsDeclaration
			);
			if (!node.isExport) {
				print(node, context);
				return;
			}
			const loc = type_only ? node.loc : undefined;
			if (loc) context.location(loc.start.line, loc.start.column);
			context.write('export ');
			print(node, context);
			if (loc) context.location(loc.end.line, loc.end.column);
		},
		TSModuleDeclaration: (node, context) => {
			// `declare global` is represented as a TSModuleDeclaration whose id is
			// `global`; adding `module` changes it into an unrelated named module.
			// Ambient `declare module '…' { … }` must still keep its `declare` —
			// the typeOnly/volar output is real TS and `module '…' { … }` alone is
			// a syntax error (TS1035).
			if (node.declare) context.write('declare ');
			if (node.kind !== 'global') {
				context.write(node.kind);
				context.write(' ');
			}
			context.visit(node.id);
			// A dotted name (`namespace A.B { … }`) parses as nested declarations
			// whose body is the next name part; print one qualified name instead
			// of repeating the keyword (`namespace Anamespace B`).
			let body = node.body;
			while (body?.type === 'TSModuleDeclaration') {
				context.write('.');
				context.visit(body.id);
				body = body.body;
			}
			if (body) {
				context.visit(body);
			} else {
				// Shorthand ambient module: `declare module '…';`
				context.write(';');
			}
		},
		_(node, context, visit) {
			const range = type_only && source !== undefined ? get_unchecked_range(node) : null;
			if (range) context.location(marker_line, range.start);
			const covers = marker_line ? covered_span(node) : undefined;
			if (covers) context.location(marker_line + 1, covers.start);
			mark_semicolon_free(node);
			// A rebuilt fragment can have the location of its children.
			if (
				has_directives &&
				node.loc &&
				!(node.type === 'JSXFragment' && !node.openingFragment.loc)
			) {
				printed_line = node.loc.start.line;
			}
			const owner = has_directives ? get_directive_owner(node) : null;
			const is_statement = !owner && preserve_owner_comments && is_comment_owner(node);
			let covered = is_statement && write_leading_comments(node, context);
			if (!owner && write_line_directives(node, context)) covered = true;
			if (covered && (!is_statement || shares_line(node))) {
				led_nodes.push(node);
				covered = false;
			}
			// esrap's `_` maps the start and end of every located node. A program's
			// start would map the source's first character to an import a target
			// adds before the first statement.
			if (owner) {
				print_after_directive(node, owner, context);
			} else if (
				base_visitor &&
				source !== undefined &&
				(covered || (is_statement && holds_directives(node)))
			) {
				const line = covered && node.loc?.start.line;
				const lines = line ? { start: line, end: line } : null;
				const outer = led_nodes;
				/** @type {AST.Node[]} */
				const led = [];
				led_nodes = led;
				print_on_directive_line(node, context, lines, led, source, visitors, base_visitor);
				led_nodes = outer;
			} else if (base_visitor && node.type !== 'Program') {
				base_visitor(node, context, visit);
			} else {
				visit(node);
			}
			if (node.loc) printed_line = node.loc.end.line;
			if (preserve_owner_comments) write_rest_of_line(node, context);
			if (range) context.location(marker_line, range.end);
			if (covers) context.location(marker_line + 2, covers.end);
		},
	};

	/** @type {ESRap.Visitors<AST.Node>} */
	const visitors = { ...base_visitors, ...wrappers };
	// A block of imports and re-exports, as `with_import_blocks` groups them:
	// one per line, without the blank line esrap puts between statements of
	// different types.
	Object.assign(visitors, {
		[IMPORT_BLOCK]: (
			/** @type {{ body: AST.Node[] }} */ node,
			/** @type {ESRap.Context} */ context,
		) => {
			node.body.forEach((statement, index) => {
				const previous = node.body[index - 1];
				if (previous && source !== undefined) {
					// Statements on one line in the source stay on one line, with the
					// same whitespace between them.
					const between = source.slice(
						/** @type {number} */ (previous.end),
						/** @type {number} */ (statement.start),
					);
					if (regex_same_line_space.test(between)) context.write(between);
					else context.newline();
				}
				context.visit(statement);
			});
			// esrap's statement printer puts a blank line after a multiline
			// statement and before the next one, so the block gets one on either
			// side, as the source has between blocks.
			context.multiline = true;
		},
	});
	return visitors;
}

/** @param {AST.CommentWithLocation} comment */
function comment_key(comment) {
	return `${comment.start}:${comment.end}:${comment.type}:${comment.value}`;
}

/**
 * The source line where a node starts or ends. A container the compiler made
 * has no location, so the code in it gives the line.
 * @param {AST.Node} node
 * @param {'start' | 'end'} side
 * @returns {number | undefined}
 */
function get_line(node, side) {
	if (node.loc) return node.loc[side].line;
	if (side === 'start') return get_code_line(node);
	const lines = child_nodes(node)
		.map((child) => get_line(child, side))
		.filter((line) => line !== undefined);
	return lines.length > 0 ? Math.max(...lines) : undefined;
}

/**
 * The source line of the first token that prints for a node's code. A block or a
 * container can start on an earlier one. An element the compiler made prints in
 * the order of the source (see `in_source_order`), and other code as it is.
 * @param {AST.Node} node
 * @returns {number | undefined}
 */
function get_code_line(node) {
	const lines = child_nodes(node)
		.map(get_code_line)
		.filter((line) => line !== undefined);
	const is_sorted = !node.loc && (node.type === 'JSXElement' || node.type === 'JSXOpeningElement');
	return is_sorted && lines.length > 0 ? Math.min(...lines) : (lines[0] ?? node.loc?.start.line);
}

/**
 * The directive between two JSX children, or at the end of what comes before
 * one (see `move_comments` in `component-types.js`).
 * @param {AST.Node} node
 * @returns {AST.CommentWithLocation | undefined}
 */
function get_inner_directive(node) {
	const { innerComments } =
		node.type === 'JSXExpressionContainer' && node.expression.type === 'JSXEmptyExpression'
			? node.expression
			: node;
	return innerComments?.filter(has_location).findLast(is_ts_suppression_directive);
}

/**
 * The last source line of what a directive over `line` covers: an opening tag
 * prints on one line, so a directive before an element covers all of its tag.
 * @param {AST.Node} node an element, or code that holds the one on that line
 * @param {number} line
 * @returns {number}
 */
function get_last_covered_line(node, line) {
	if (node.type === 'JSXElement') {
		const { loc } = node.openingElement;
		return loc && node.loc?.start.line === line ? loc.end.line : line;
	}
	return Math.max(line, ...child_nodes(node).map((child) => get_last_covered_line(child, line)));
}

/**
 * The generated code of a node an error can't be reported in, or of a name in
 * such code that one can, marked in the source map on a line after the
 * source's last.
 *
 * @param {AST.Node} node
 */
function get_unchecked_range(node) {
	const { unchecked, checked } = node.metadata ?? {};
	return checked ? { start: 2, end: 3 } : unchecked ? UNCHECKED_RANGE : null;
}

/**
 * The span of the authored code that a node the compiler made is around, where
 * an error on the node lands. A helper call has it on its callee. The source map
 * marks the node's start and its end on two lines of their own, after the line of
 * `get_unchecked_range`: a location in the source would also be one of the code
 * inside the node.
 *
 * @param {AST.Node} node
 */
export function covered_span(node) {
	if (node.type === 'Identifier') return undefined;
	const { covers } = (node.type === 'CallExpression' ? node.callee : node).metadata ?? {};
	return covers?.end === undefined ? undefined : covers;
}

/** @param {string} source */
export function unchecked_marker_line(source) {
	return build_source_line_offsets(source).length + 1;
}

/**
 * A newline is safe before a statement/declaration or a member, but not before
 * an arbitrary expression: `return /** @type {number} *\/ 1` must not become a
 * bare return, and `throw` forbids a line terminator before its argument.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_comment_owner(node) {
	return (
		node.type.endsWith('Declaration') ||
		node.type.endsWith('Statement') ||
		COMMENT_OWNER_NODE_TYPES.has(node.type)
	);
}

const COMMENT_OWNER_NODE_TYPES = new Set([
	'VariableDeclarator',
	'Property',
	'PropertyDefinition',
	'AccessorProperty',
	'MethodDefinition',
	'TSAbstractPropertyDefinition',
	'TSAbstractAccessorProperty',
	'TSAbstractMethodDefinition',
	'TSPropertySignature',
	'TSMethodSignature',
	'TSIndexSignature',
	'TSEnumMember',
	'TSExportAssignment',
]);

/**
 * Whether other code can follow `node` on its last line, as another member can.
 * What is around the node then lays out that line.
 * @param {AST.Node} node
 */
function shares_line({ type }) {
	return (
		type === 'TSTypeParameterDeclaration' ||
		(type !== 'TSExportAssignment' && COMMENT_OWNER_NODE_TYPES.has(type))
	);
}

/** @type {WeakSet<AST.Node>} */
const arrow_type_parameters = new WeakSet();

const STATEMENT_LISTS = new Set(['Program', 'BlockStatement', 'StaticBlock', 'TSModuleBlock']);

/**
 * Statements that print starting with a keyword or a name, which no statement
 * before them continues into across a line break. Not a block: TypeScript
 * reads `(c)` and a `{` on the next line as an arrow function without `=>`.
 */
const WORD_STATEMENTS = new Set([
	'BreakStatement',
	'ClassDeclaration',
	'ContinueStatement',
	'DebuggerStatement',
	'DoWhileStatement',
	'ExportAllDeclaration',
	'ExportDefaultDeclaration',
	'ExportNamedDeclaration',
	'ForInStatement',
	'ForOfStatement',
	'ForStatement',
	'FunctionDeclaration',
	'IfStatement',
	'ImportDeclaration',
	'LabeledStatement',
	'ReturnStatement',
	'SwitchStatement',
	'ThrowStatement',
	'TryStatement',
	'TSDeclareFunction',
	'TSEnumDeclaration',
	'TSExportAssignment',
	'TSImportEqualsDeclaration',
	'TSInterfaceDeclaration',
	'TSModuleDeclaration',
	'TSNamespaceExportDeclaration',
	'TSTypeAliasDeclaration',
	'VariableDeclaration',
	'WhileStatement',
]);

/**
 * The node whose printer writes the `;` of `statement`, when the source ends
 * the statement without one: a statement whose source ends with its last
 * expression or declarator, or the `return` the compiler adds around a
 * template's output. An expression statement keeps its `;` unless it starts
 * with a name or keyword, which the printer never wraps in parentheses.
 * @param {AST.Node} statement
 * @param {string} source
 * @returns {AST.Node | null}
 */
function semicolon_free_statement(statement, source) {
	if (statement.type === 'ReturnStatement') {
		if (has_location(statement) && source.startsWith('return', statement.start)) {
			const end = statement.argument ? statement.argument.end : statement.start + 'return'.length;
			return statement.end === end ? statement : null;
		}
		return has_location(statement) || has_location(statement.argument) ? statement : null;
	}
	if (!has_location(statement)) return null;
	switch (statement.type) {
		case 'ExpressionStatement':
			return has_location(statement.expression) &&
				statement.end === statement.expression.end &&
				expression_starts_with_word(statement.expression)
				? statement
				: null;
		case 'VariableDeclaration':
			return ends_with_declarator(statement, source) ? statement : null;
		case 'ExportNamedDeclaration':
			return statement.declaration?.type === 'VariableDeclaration' &&
				ends_with_declarator(statement.declaration, source)
				? statement.declaration
				: null;
	}
	return null;
}

/**
 * Whether an authored declaration of one variable ends with its declarator.
 * A declaration the compiler adds can carry the location of other code.
 * @param {AST.VariableDeclaration} node
 * @param {string} source
 * @returns {boolean}
 */
function ends_with_declarator(node, source) {
	const [declarator] = node.declarations;
	return (
		node.declarations.length === 1 &&
		has_location(node) &&
		has_location(declarator) &&
		node.end === declarator.end &&
		source.startsWith(node.declare ? 'declare' : node.kind, node.start)
	);
}

/**
 * @param {AST.Node} node a statement
 * @returns {boolean}
 */
function starts_with_word(node) {
	if (node.type === 'ExpressionStatement') {
		return (
			typeof (/** @type {{ directive?: unknown }} */ (node).directive) !== 'string' &&
			expression_starts_with_word(node.expression)
		);
	}
	// The `void <style></style>` of a scoped block is an expression in a
	// statement's place.
	return WORD_STATEMENTS.has(node.type) || expression_starts_with_word(node);
}

/**
 * Whether the printed expression starts with a keyword or a name: `new`,
 * `await`, `typeof`, `true`, or a chain of member accesses and calls on a
 * name, also as the left operand of an operator.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function expression_starts_with_word(node) {
	switch (node.type) {
		case 'NewExpression':
		case 'AwaitExpression':
		case 'YieldExpression':
			return true;
		case 'UnaryExpression':
			return /^[a-z]/.test(node.operator);
		case 'AssignmentExpression':
		case 'BinaryExpression':
		case 'LogicalExpression':
			return is_name_chain(node.left);
		case 'ConditionalExpression':
			return is_name_chain(node.test);
		case 'TSAsExpression':
		case 'TSSatisfiesExpression':
			return is_name_chain(node.expression);
		case 'UpdateExpression':
			return !node.prefix && is_name_chain(node.argument);
		case 'ChainExpression':
		case 'TSInstantiationExpression':
			return is_name_chain(node.expression);
		case 'Literal':
			return /^(?:true|false|null)$/.test(node.raw ?? '');
	}
	return is_name_chain(node);
}

/**
 * A name, `this`, `super`, `import(…)` or `import.meta`, or member accesses
 * and calls on one: the printer never wraps them in parentheses.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_name_chain(node) {
	while (true) {
		switch (node.type) {
			case 'Identifier':
			case 'ThisExpression':
			case 'Super':
			case 'ImportExpression':
			case 'MetaProperty':
				return true;
			case 'MemberExpression':
				node = node.object;
				break;
			case 'CallExpression':
				node = node.callee;
				break;
			case 'TaggedTemplateExpression':
				node = node.tag;
				break;
			case 'TSNonNullExpression':
				node = node.expression;
				break;
			default:
				return false;
		}
	}
}

/**
 * Write a keyword the way esrap's `token` does: mapped to the source token
 * when there is one, with the end of the keyword after it. Pass the node from
 * `keyword_node`.
 * @param {string} keyword
 * @param {AST.Node} node
 * @param {ESRap.Context} context
 */
function write_keyword(keyword, node, context) {
	context.write(keyword);
	if (node.loc) context.location(node.loc.start.line, node.loc.start.column + keyword.length);
}

/**
 * A class member or a parameter property, whose parameter has the decorators.
 * @typedef {{ decorators?: AST.Node[], parameter?: { decorators?: AST.Node[] } }} MemberWithDecorators
 */

/**
 * The modifiers of each node type, in the order esrap writes them. For a
 * method, `async` is its value's.
 * @type {Record<string, string[]>}
 */
const PRINTED_MODIFIER_ORDER = {
	MethodDefinition: ['abstract', 'accessibility', 'override', 'static', 'async'],
	PropertyDefinition: [
		'declare',
		'accessibility',
		'abstract',
		'static',
		'override',
		'readonly',
		'accessor',
	],
	TSParameterProperty: ['accessibility', 'override', 'readonly'],
	TSTypeParameter: ['const', 'in', 'out'],
};

/**
 * A modifier word, after any spaces and comments. Each space, and each comment
 * to its end, is matched one way only, so a failed match takes linear time.
 */
const regex_modifier =
	/(?:\s|\/\/[^\n\r\u2028\u2029]*(?![^\n\r\u2028\u2029])|\/\*(?:[^*]|\*(?!\/))*\*\/)*([a-z]+)(?![\p{ID_Continue}$\u200c\u200d\\])/uy;

/**
 * The modifiers of a class member, a parameter property or a type parameter, in
 * the order the source writes them, each with its source offset. esrap writes
 * them in an order of its own: `static override m()` as `override static m()` and
 * `public abstract m()` as `abstract public m()`, which TypeScript reports
 * (TS1029) and Babel rejects, and `abstract private m()` for `private
 * abstract m()`, which TypeScript reports at another modifier. The printer
 * keeps the source's order, so that the editor output has the same modifier
 * errors as the source, at the same modifiers, which `segments.js` maps
 * (#235). `null` when the node has no modifiers, or when the source doesn't
 * have them between its decorators and its name, as for a node the compiler
 * builds or a modifier written with an escape.
 * @param {AST.Node} node
 * @param {string | undefined} source
 * @returns {Array<{ text: string, start: number }> | null}
 */
export function member_modifiers(node, source) {
	const order = PRINTED_MODIFIER_ORDER[node.type];
	if (!order || source === undefined || !has_location(node)) return null;
	const written = new Set(printed_modifiers(node, order));
	if (written.size === 0) return null;
	const member = /** @type {MemberWithDecorators} */ (node);
	const decorators = [...(member.decorators ?? []), ...(member.parameter?.decorators ?? [])];
	regex_modifier.lastIndex = Math.max(
		node.start,
		...decorators.map((decorator) => decorator.end ?? 0),
	);
	/** @type {Array<{ text: string, start: number }>} */
	const modifiers = [];
	while (written.size > 0) {
		const match = regex_modifier.exec(source);
		if (!match || !written.delete(match[1])) return null;
		modifiers.push({ text: match[1], start: regex_modifier.lastIndex - match[1].length });
	}
	return modifiers;
}

/**
 * The modifiers of a class member, a parameter property or a type parameter, in
 * the order esrap writes them.
 * @param {AST.Node} node
 * @param {string[]} order
 * @returns {string[]}
 */
function printed_modifiers(node, order) {
	const flags = /** @type {Record<string, unknown> & { value?: { async?: boolean } }} */ (
		/** @type {unknown} */ (node)
	);
	/** @type {string[]} */
	const modifiers = [];
	for (const flag of order) {
		if (flag === 'accessibility') {
			if (typeof flags.accessibility === 'string') modifiers.push(flags.accessibility);
		} else if (flag === 'async' ? flags.value?.async : flags[flag]) {
			modifiers.push(flag);
		}
	}
	return modifiers;
}

/**
 * The source's modifiers of a class member or a parameter property (see
 * `member_modifiers`), when esrap would write them in another order.
 * @param {AST.Node} node
 * @param {string | undefined} source
 * @returns {Array<{ text: string, start: number }> | null}
 */
function reordered_modifiers(node, source) {
	const modifiers = member_modifiers(node, source);
	if (!modifiers) return null;
	const printed = printed_modifiers(node, PRINTED_MODIFIER_ORDER[node.type]);
	return modifiers.some((modifier, index) => modifier.text !== printed[index]) ? modifiers : null;
}

/**
 * Print the decorators of a class member or a parameter property as esrap's
 * `block_decorators` and `inline_decorators` do: each on a line of its own, or
 * each followed by a space.
 * @param {AST.Node} node
 * @param {ReadonlyArray<AST.Node> | undefined} decorators
 * @param {ESRap.Context} context
 * @param {boolean} block
 */
function print_member_decorators(node, decorators, context, block) {
	if (!decorators?.length) return;
	for (const decorator of decorators) {
		context.visit(decorator);
		if (block) context.newline();
		else context.write(' ');
	}
	const first = decorators[0].loc?.start;
	const start = node.loc?.start;
	if (
		first &&
		start &&
		(first.line < start.line || (first.line === start.line && first.column < start.column))
	) {
		context.location(start.line, start.column);
	}
}

const regex_identifier_char = /[\p{ID_Continue}$\u200c\u200d]/u;
const regex_line_terminator = /\r\n?|[\n\u2028\u2029]/g;

/** @type {{ source: string, line_starts: number[] } | null} */
let line_starts_of = null;

/**
 * The offset of a location's position in the source, or -1 when the source
 * has no such position.
 * @param {string} source
 * @param {AST.Position} position
 * @returns {number}
 */
function source_offset(source, position) {
	if (line_starts_of?.source !== source) {
		const line_starts = [0];
		for (const match of source.matchAll(regex_line_terminator)) {
			line_starts.push(match.index + match[0].length);
		}
		line_starts_of = { source, line_starts };
	}
	const line_start = line_starts_of.line_starts[position.line - 1];
	const offset = line_start === undefined ? -1 : line_start + position.column;
	return offset <= source.length ? offset : -1;
}

/** Spaces and comments with no line break in them */
const regex_inline_gap = /(?:[^\S\n\r\u2028\u2029]|\/\*(?:(?!\*\/)[^\n\r\u2028\u2029])*\*\/)*/y;

/**
 * Where the source has the `*` of a delegating `yield` that spaces or a
 * comment part from the keyword (`yield * it`), or `null` for any other
 * `yield`. A line break can't stand there.
 * @param {AST.YieldExpression} node
 * @param {string | undefined} source
 * @returns {AST.Position | null}
 */
function delegate_star_position(node, source) {
	if (!node.delegate || !node.loc || source === undefined) return null;
	const start = source_offset(source, node.loc.start);
	if (start < 0 || !source.startsWith('yield', start)) return null;
	regex_inline_gap.lastIndex = start + 5;
	const star = start + 5 + (regex_inline_gap.exec(source)?.[0].length ?? 0);
	if (star === start + 5 || source[star] !== '*') return null;
	const { line, column } = node.loc.start;
	return { line, column: column + star - start };
}

/**
 * The node to print a statement's first keyword (or a block's `{`) from.
 * esrap's `token` and `write_keyword` map the keyword's end to the node's
 * start plus the keyword's length, which is where the keyword ends only if the
 * source has it there. A node the compiler builds with the location of other
 * code doesn't: the `return` of a template's output (`<p>…`, `@if …`), a
 * `const` with a component function's location, or a `switch`, `case` or `{`
 * from `@switch`, `@case` or `@{`. Its keyword's end would map into that code:
 * into a string, another keyword or past the node (#1391).
 *
 * So the node itself when the source starts with the keyword; a copy that
 * starts after the `@` of a directive, so the keyword ends where the
 * directive's does; and otherwise a copy without a location, so the keyword
 * maps no end. esrap's `_` visitor maps the node's start and end from the
 * node itself, before and after its printer runs. These printers read the
 * location only for the keyword, and a block's also for its `}`, which then
 * maps with the text before it.
 * @template {AST.Node} T
 * @param {T} node
 * @param {string} keyword
 * @param {string | undefined} source
 * @returns {T}
 */
function keyword_node(node, keyword, source) {
	if (!node.loc || source === undefined) return node;
	const node_start = source_offset(source, node.loc.start);
	const directive = node_start >= 0 && source[node_start] === '@';
	const start = directive ? node_start + 1 : node_start;
	const next = source.codePointAt(start + keyword.length);
	if (
		node_start >= 0 &&
		source.startsWith(keyword, start) &&
		!(
			regex_identifier_char.test(keyword.at(-1) ?? '') &&
			next !== undefined &&
			(next === 92 || regex_identifier_char.test(String.fromCodePoint(next)))
		)
	) {
		if (!directive) return node;
		const { line, column } = node.loc.start;
		return { ...node, loc: { ...node.loc, start: { line, column: column + 1 } } };
	}
	return { ...node, loc: undefined };
}

/**
 * The text of an import or a re-export around its names: spaces, comments, and
 * the keywords and punctuation of the import syntax.
 */
const regex_import_text_token =
	/\s+|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/|[{},*:;]|[\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*|[^]/gu;
const regex_spaces_or_comment = /^(?:\s|\/\/|\/\*)/;
const regex_line_break = /[\n\r\u2028\u2029]/;
const IMPORT_SYNTAX = new Set([
	'{',
	'}',
	',',
	'*',
	':',
	';',
	'import',
	'export',
	'defer',
	'source',
	'type',
	'typeof',
	'as',
	'from',
	'with',
	'assert',
]);

/**
 * Whether two names are the same, as esrap compares the names of a
 * specifier: the same identifier or the same string.
 * @param {AST.Node} first
 * @param {AST.Node} second
 * @returns {boolean}
 */
function same_name(first, second) {
	if (first.type !== second.type) return false;
	if (first.type === 'Identifier')
		return first.name === /** @type {AST.Identifier} */ (second).name;
	return first.type === 'Literal' && first.value === /** @type {AST.Literal} */ (second).value;
}

/**
 * Whether the source writes the same name twice, as two names: `a: a`,
 * `a as a` or `"a" as "a"`, not the shorthand `a`. esrap prints such a pair
 * as the shorthand, and the editor's output as written.
 * @param {AST.Node} first
 * @param {AST.Node} second
 * @returns {boolean}
 */
export function written_twice(first, second) {
	return (
		has_location(first) &&
		has_location(second) &&
		first.start !== second.start &&
		same_name(first, second)
	);
}

/**
 * Whether the editor's output prints both names of an import or export
 * specifier: names that differ, or the same name written twice.
 * @param {AST.Node} first The imported or the local name.
 * @param {AST.Node} second The local or the exported name.
 * @returns {boolean}
 */
export function prints_both_names(first, second) {
	return !same_name(first, second) || written_twice(first, second);
}

/**
 * The names, module string and attribute keys and values of an import or a
 * re-export that the compiler did not change, in source order, or `null` when
 * it changed it: a name has no location or another spelling, or the text
 * between two names holds more than the import syntax, as after a removed name.
 * @param {AST.ImportDeclaration | AST.TSRXImportDeclaration | AST.ExportAllDeclaration | AST.ExportNamedDeclaration} node
 * @param {string} source
 * @returns {Array<AST.Node & AST.NodeWithLocation> | null}
 */
function import_names_as_written(node, source) {
	if (!has_location(node) || !node.source) return null;
	/** @type {AST.Node[]} */
	const nodes = [];
	if (node.type === 'ExportAllDeclaration') {
		if (node.exported) nodes.push(node.exported);
	} else {
		for (const specifier of node.specifiers) {
			if (!has_location(specifier)) return null;
			if (specifier.type === 'ImportSpecifier') nodes.push(specifier.imported);
			nodes.push(specifier.local);
			if (specifier.type === 'ExportSpecifier') nodes.push(specifier.exported);
		}
	}
	nodes.push(node.source);
	for (const attribute of node.attributes ?? []) nodes.push(attribute.key, attribute.value);

	/** @type {Array<AST.Node & AST.NodeWithLocation>} */
	const names = [];
	for (const name of nodes) {
		if (!has_location(name)) return null;
		const text = source.slice(name.start, name.end);
		const printed =
			name.type === 'Identifier' ? name.name : name.type === 'Literal' ? name.raw : undefined;
		if (printed !== text) return null;
		// A name written once (`{ a }`) is both the imported and the local name.
		if (!names.some((other) => other.start === name.start)) names.push(name);
	}
	names.sort((a, b) => a.start - b.start);

	let offset = /** @type {number} */ (node.start);
	for (const name of [...names, null]) {
		const end = name ? name.start : /** @type {number} */ (node.end);
		if (end < offset) return null;
		let line_break = false;
		for (const [token] of source.slice(offset, end).matchAll(regex_import_text_token)) {
			if (!IMPORT_SYNTAX.has(token) && !regex_spaces_or_comment.test(token)) return null;
			// TypeScript reads `with` or `assert` after a line break as a new
			// statement.
			if ((token === 'with' || token === 'assert') && line_break) return null;
			line_break ||= regex_line_break.test(token);
		}
		if (name) offset = name.end;
	}
	return names;
}

/** The type of the node that `with_import_blocks` puts a block of imports in. */
const IMPORT_BLOCK = 'TSRXImportBlock';

/**
 * A program whose imports and re-exports are grouped into blocks as
 * TypeScript groups them: a blank line ends a block, that is two line breaks
 * between statements outside comments, as TypeScript counts `NewLineTrivia`.
 * TypeScript sorts each block on its own in Organize Imports. The printer
 * writes a block one statement per line, with a blank line around it, so the
 * editor code has the source's blocks: esrap puts a blank line between
 * statements of different types and none between two of the same type.
 * @param {AST.Program} program
 * @param {string} source
 * @returns {AST.Program}
 */
function with_import_blocks(program, source) {
	/** @type {AST.Node[]} */
	const body = [];
	/** @type {AST.Node[]} */
	let block = [];
	let grouped = false;
	const end_block = () => {
		if (block.length > 0) {
			grouped = true;
			body.push(
				/** @type {AST.Node} */ (/** @type {unknown} */ ({ type: IMPORT_BLOCK, body: block })),
			);
		}
		block = [];
	};
	// Where the last statement of the block ends, or an empty statement after
	// it, which esrap leaves out.
	let block_end = 0;
	for (const statement of program.body) {
		if (statement.type === 'EmptyStatement' && block.length > 0 && has_location(statement)) {
			block_end = statement.end;
			continue;
		}
		const organized = is_organized_import(statement) && has_location(statement);
		if (!organized || (block.length > 0 && line_breaks_between(block_end, statement, source) > 1)) {
			end_block();
		}
		if (organized) {
			block.push(statement);
			block_end = statement.end;
		} else {
			body.push(statement);
		}
	}
	end_block();
	return grouped ? { ...program, body: /** @type {AST.Program['body']} */ (body) } : program;
}

/**
 * The line breaks from an offset to a statement, outside comments.
 * @param {number} from
 * @param {AST.Node} next
 * @param {string} source
 * @returns {number}
 */
function line_breaks_between(from, next, source) {
	const between = source.slice(from, next.start).replace(regex_comment, '');
	return between.match(regex_line_breaks)?.length ?? 0;
}

/** Whitespace with no line break, or nothing. */
const regex_same_line_space = /^[^\S\n\r\u2028\u2029]*$/;
const regex_comment = /\/\*[\s\S]*?\*\/|\/\/[^\n\r\u2028\u2029]*/g;
const regex_line_breaks = /\r\n?|[\n\u2028\u2029]/g;

/**
 * Write source text one token at a time, so that each keyword and punctuation
 * maps to its source token.
 * @param {string} text
 * @param {ESRap.Context} context
 */
function write_source_text(text, context) {
	for (const [token] of text.matchAll(regex_import_text_token)) {
		context.write(token);
	}
}

/**
 * The precedence esrap gives each binary operator that binds at least as
 * tightly as `<`. esrap wraps any looser operand of these in parentheses.
 * @type {Record<string, number>}
 */
const TIGHT_BINARY_PRECEDENCE = {
	'<': 9,
	'>': 9,
	'<=': 9,
	'>=': 9,
	in: 9,
	instanceof: 9,
	'<<': 10,
	'>>': 10,
	'>>>': 10,
	'+': 11,
	'-': 11,
	'*': 12,
	'/': 12,
	'%': 12,
	'**': 13,
};

/**
 * The element or fragment that `node` ends with when esrap prints it as the
 * left operand of `<`, with no parentheses after it: `<b />` in `<b /> < x`
 * and `x + <b /> < y`. A unary operand (`!<b /> < y`) is fine, as is an
 * operand esrap wraps (`(x == <b />) < y`).
 * @param {AST.Node} node
 * @param {number} [min_precedence] The precedence below which esrap wraps
 * `node`.
 * @returns {AST.Node | null}
 */
function element_before_less_than(node, min_precedence = TIGHT_BINARY_PRECEDENCE['<']) {
	if (node.type === 'JSXElement' || node.type === 'JSXFragment') return node;
	if (node.type !== 'BinaryExpression') return null;
	const precedence = TIGHT_BINARY_PRECEDENCE[node.operator];
	if (precedence === undefined || precedence < min_precedence) return null;
	// A right operand needs to bind more tightly to go unwrapped, except in
	// right-associative `**`.
	return element_before_less_than(node.right, node.operator === '**' ? precedence : precedence + 1);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.JSXIfExpression | (AST.IfStatement & { statementType: 'IfStatement' })}
 */
export function is_template_if_node(node) {
	return (
		node?.type === 'JSXIfExpression' ||
		(node?.type === 'IfStatement' && node?.statementType === 'IfStatement')
	);
}

/**
 * A `@for … of …` directive, in either the expression or the retyped statement
 * form. `JSXForExpression` also covers `@for … in …` and plain `@for (;;)`, so
 * both arms must check `statementType` — callers read for-of-only fields such
 * as `await` off the result.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.JSXForOfExpression | (AST.ForOfStatement & { statementType: 'ForOfStatement' })}
 */
export function is_template_for_of_node(node) {
	return (
		(node?.type === 'JSXForExpression' || node?.type === 'ForOfStatement') &&
		node.statementType === 'ForOfStatement'
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.JSXSwitchExpression | (AST.SwitchStatement & { statementType: 'SwitchStatement' })}
 */
export function is_template_switch_node(node) {
	return (
		node?.type === 'JSXSwitchExpression' ||
		(node?.type === 'SwitchStatement' && node?.statementType === 'SwitchStatement')
	);
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.JSXTryExpression | (AST.TryStatement & { statementType: 'TryStatement' })}
 */
export function is_template_try_node(node) {
	return (
		node?.type === 'JSXTryExpression' ||
		(node?.type === 'TryStatement' && node?.statementType === 'TryStatement')
	);
}
