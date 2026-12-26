/**
@import * as AST from 'estree';
@import * as ESTreeJSX from 'estree-jsx';
@import { AnalysisContext, CompileError, DiagnosticSuggestion } from '../../types/index';
@import { Diagnostic } from '../diagnostics.js';
 */

import { error } from '../errors.js';
import { TSRX_ERRORS } from '../diagnostics.js';
import { get_control_flow_branches, is_tsrx_render_output_node } from '../utils/ast.js';

// The messages of `TSRX_ERRORS` entries, under the names `@tsrx/core` exports
// them by, for matching an error that has no code, such as one from an older
// compiler. Report an error with its entry, which carries its code too.
export const TSRX_RETURN_STATEMENT_ERROR = TSRX_ERRORS.TEMPLATE_RETURN_STATEMENT.message;
export const TSRX_LOOP_RETURN_ERROR = TSRX_ERRORS.FOR_RETURN_STATEMENT.message;
export const TSRX_LOOP_BREAK_ERROR = TSRX_ERRORS.FOR_BREAK_STATEMENT.message;
export const TSRX_LOOP_CONTINUE_ERROR = TSRX_ERRORS.FOR_CONTINUE_STATEMENT.message;
export const TSRX_IF_RETURN_ERROR = TSRX_ERRORS.IF_RETURN_STATEMENT.message;
export const TSRX_IF_BREAK_ERROR = TSRX_ERRORS.IF_BREAK_STATEMENT.message;
export const TSRX_IF_CONTINUE_ERROR = TSRX_ERRORS.IF_CONTINUE_STATEMENT.message;
export const TSRX_FOR_STATEMENT_ERROR = TSRX_ERRORS.FOR_STATEMENT.message;
export const TSRX_FOR_IN_STATEMENT_ERROR = TSRX_ERRORS.FOR_IN_STATEMENT.message;
export const TSRX_WHILE_STATEMENT_ERROR = TSRX_ERRORS.WHILE_STATEMENT.message;
export const TSRX_DO_WHILE_STATEMENT_ERROR = TSRX_ERRORS.DO_WHILE_STATEMENT.message;
export const TSRX_FORGOTTEN_STATEMENT_CONTAINER_ERROR =
	TSRX_ERRORS.FORGOTTEN_STATEMENT_CONTAINER.message;
export const TSRX_JSX_SPREAD_CHILD_ERROR = TSRX_ERRORS.JSX_SPREAD_CHILD.message;
export const TSRX_DYNAMIC_TAG_EXPRESSION_ERROR = TSRX_ERRORS.DYNAMIC_TAG_EXPRESSION.message;
export const TSRX_STYLE_APPLY_VALUE_ERROR = TSRX_ERRORS.STYLE_APPLY_VALUE.message;
export const TSRX_STYLE_APPLY_DUPLICATE_ERROR = TSRX_ERRORS.STYLE_APPLY_DUPLICATE.message;
export const TSRX_STYLE_APPLY_UNSUPPORTED_HOST_ERROR =
	TSRX_ERRORS.STYLE_APPLY_UNSUPPORTED_HOST.message;
export const TSRX_STYLE_RESERVED_CLASS_KEY_ERROR = TSRX_ERRORS.STYLE_RESERVED_CLASS_KEY.message;
export const TSRX_STYLE_STANDALONE_AT_MODULE_SCOPE_ERROR =
	TSRX_ERRORS.STYLE_STANDALONE_AT_MODULE_SCOPE.message;
export const TSRX_STYLE_STANDALONE_NEEDS_FRAGMENT_ERROR =
	TSRX_ERRORS.STYLE_STANDALONE_NEEDS_FRAGMENT.message;
export const TSRX_STYLE_STANDALONE_OUTSIDE_TEMPLATE_ERROR =
	TSRX_ERRORS.STYLE_STANDALONE_OUTSIDE_TEMPLATE.message;
export const TSRX_CSS_GLOBAL_NESTED_IN_PSEUDOCLASS_ERROR =
	TSRX_ERRORS.CSS_GLOBAL_IN_PSEUDOCLASS.message;
export const TSRX_CSS_GLOBAL_MIDDLE_PLACEMENT_ERROR = TSRX_ERRORS.CSS_GLOBAL_IN_MIDDLE.message;
export const TSRX_CSS_GLOBAL_SELECTOR_LIST_ERROR = TSRX_ERRORS.CSS_GLOBAL_SELECTOR_LIST.message;
export const TSRX_CSS_GLOBAL_COMBINATOR_IN_COMPOUND_ERROR =
	TSRX_ERRORS.CSS_GLOBAL_COMBINATOR_IN_COMPOUND.message;
export const TSRX_CSS_GLOBAL_BLOCK_IN_MIXED_LIST_ERROR =
	TSRX_ERRORS.CSS_GLOBAL_BLOCK_IN_MIXED_LIST.message;
export const TSRX_CSS_GLOBAL_BLOCK_NOT_ALONE_ERROR = TSRX_ERRORS.CSS_GLOBAL_BLOCK_NOT_ALONE.message;
export const TSRX_CSS_NESTING_SELECTOR_WITHOUT_RULE_ERROR =
	TSRX_ERRORS.CSS_NESTING_SELECTOR_WITHOUT_RULE.message;
export const TSRX_CSS_GLOBAL_BLOCK_DECLARATION_ERROR =
	TSRX_ERRORS.CSS_GLOBAL_BLOCK_DECLARATION.message;
export const TSRX_CSS_IMPORT_ERROR = TSRX_ERRORS.CSS_IMPORT.message;
export const TSRX_STYLE_IN_EXPRESSION_CONTAINER_ERROR =
	TSRX_ERRORS.STYLE_IN_EXPRESSION_CONTAINER.message;

/**
 * The message of `TSRX_ERRORS.STYLE_APPLY_TARGET(name)`.
 * @param {string} name
 * @returns {string}
 */
export function tsrx_style_apply_target_error(name) {
	return TSRX_ERRORS.STYLE_APPLY_TARGET(name).message;
}

/**
 * The message of `TSRX_ERRORS.STYLE_APPLY_BEFORE_DECLARATION(name)`.
 * @param {string} name
 * @returns {string}
 */
export function tsrx_style_apply_before_declaration_error(name) {
	return TSRX_ERRORS.STYLE_APPLY_BEFORE_DECLARATION(name).message;
}

/**
 * The message of `TSRX_ERRORS.STYLE_UNKNOWN_ATTRIBUTE(name)`.
 * @param {string} name
 * @returns {string}
 */
export function tsrx_style_unknown_attribute_error(name) {
	return TSRX_ERRORS.STYLE_UNKNOWN_ATTRIBUTE(name).message;
}

const invalid_nestings = {
	// <p> cannot contain block-level elements
	p: new Set([
		'address',
		'article',
		'aside',
		'blockquote',
		'details',
		'div',
		'dl',
		'fieldset',
		'figcaption',
		'figure',
		'footer',
		'form',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'header',
		'hgroup',
		'hr',
		'main',
		'menu',
		'nav',
		'ol',
		'p',
		'pre',
		'section',
		'table',
		'ul',
	]),
	// <span> cannot contain block-level elements
	span: new Set([
		'address',
		'article',
		'aside',
		'blockquote',
		'details',
		'div',
		'dl',
		'fieldset',
		'figcaption',
		'figure',
		'footer',
		'form',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
		'header',
		'hgroup',
		'hr',
		'main',
		'menu',
		'nav',
		'ol',
		'p',
		'pre',
		'section',
		'table',
		'ul',
	]),
	// Interactive elements cannot be nested
	a: new Set(['a', 'button']),
	button: new Set(['a', 'button']),
	// Form elements
	label: new Set(['label']),
	form: new Set(['form']),
	// Headings cannot be nested within each other
	h1: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	h2: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	h3: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	h4: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	h5: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	h6: new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
	// Table structure
	table: new Set(['table', 'tr', 'td', 'th']), // Can only contain caption, colgroup, thead, tbody, tfoot
	thead: new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'td', 'th']), // Can only contain tr
	tbody: new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'td', 'th']), // Can only contain tr
	tfoot: new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'td', 'th']), // Can only contain tr
	tr: new Set(['caption', 'colgroup', 'thead', 'tbody', 'tfoot', 'tr']), // Can only contain td and th
	td: new Set(['td', 'th']), // Cannot nest td/th elements
	th: new Set(['td', 'th']), // Cannot nest td/th elements
	// Media elements
	picture: new Set(['picture']),
	// Main landmark - only one per document, cannot be nested
	main: new Set(['main']),
	// Other semantic restrictions
	figcaption: new Set(['figcaption']),
	dt: new Set([
		'header',
		'footer',
		'article',
		'aside',
		'nav',
		'section',
		'h1',
		'h2',
		'h3',
		'h4',
		'h5',
		'h6',
	]),
	// No interactive content inside summary
	summary: new Set(['summary']),
};

/**
 * @param {AST.TSRXElementNode} element
 * @returns {string | null}
 */
function get_element_tag(element) {
	const name = element.openingElement.name;
	return name.type === 'JSXIdentifier' || name.type === 'Identifier' ? name.name : null;
}

/**
 * @param {AST.ReturnStatement} node
 * @returns {AST.ReturnStatement}
 */
export function get_return_keyword_node(node) {
	return get_statement_keyword_node(node, 'return');
}

/**
 * @template {AST.Node} T
 * @param {T} node
 * @param {string} keyword
 * @returns {T}
 */
export function get_statement_keyword_node(node, keyword) {
	const keyword_length = keyword.length;
	const start = /** @type {AST.NodeWithLocation} */ (node).start ?? 0;
	const loc = /** @type {AST.NodeWithLocation} */ (node).loc;

	return /** @type {T} */ ({
		...node,
		end: start + keyword_length,
		loc: loc
			? {
					start: loc.start,
					end: {
						line: loc.start.line,
						column: loc.start.column + keyword_length,
					},
				}
			: undefined,
	});
}

/**
 * @param {AST.ReturnStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_return_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.TEMPLATE_RETURN_STATEMENT,
		filename ?? null,
		get_return_keyword_node(node),
		errors,
		comments,
	);
}

/**
 * @param {AST.Node} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_forgotten_statement_container(node, filename, errors, comments) {
	error(TSRX_ERRORS.FORGOTTEN_STATEMENT_CONTAINER, filename ?? null, node, errors, comments);
}

/**
 * JSX spread children parse, as in TypeScript, but no target supports them:
 * Babel's React transform and vue-jsx-vapor reject or drop them, and Solid's
 * JSX compiler misplaces them.
 * @param {ESTreeJSX.JSXSpreadChild} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_jsx_spread_child(node, filename, errors, comments) {
	error(TSRX_ERRORS.JSX_SPREAD_CHILD, filename ?? null, node, errors, comments);
}

/**
 * The wrappers an expression's value passes through unchanged.
 * @param {AST.Node} node
 * @returns {node is AST.Node & { expression: AST.Expression }}
 */
function is_value_wrapper(node) {
	return (
		node.type === 'ParenthesizedExpression' ||
		node.type === 'ChainExpression' ||
		node.type === 'TSAsExpression' ||
		node.type === 'TSSatisfiesExpression' ||
		node.type === 'TSNonNullExpression' ||
		node.type === 'TSInstantiationExpression' ||
		node.type === 'TSTypeAssertion'
	);
}

/**
 * Whether `node`, run as a statement, is there only for its value, which the
 * statement throws away. This judges the outermost operation, as ESLint's
 * `no-unused-expressions` does with its `allowShortCircuit`, `allowTernary` and
 * `allowTaggedTemplates` options on: `a.b` or `f() + 1` may still run a getter
 * or a call, but the statement adds nothing to what it computes. A call, `new`,
 * an assignment, `++`, `--`, `delete`, `void`, `await`, `yield` or `import()`
 * may be there for its effect, and so may an `&&`, `||`, `??` or `?:` that can
 * end in one. Render output (an element, a fragment, a `<style>` block, a
 * `@{ … }` block or a directive) is a value too: a statement throws it away.
 * Output that runs statements of its own may be there for them, as a call may.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function is_value_only(node) {
	if (is_tsrx_render_output_node(node)) return !runs_statements(node);
	switch (node.type) {
		case 'Identifier':
		case 'Literal':
		case 'TemplateLiteral':
		case 'ThisExpression':
		case 'MetaProperty':
		case 'MemberExpression':
		case 'BinaryExpression':
		case 'ArrayExpression':
		case 'ObjectExpression':
		case 'FunctionExpression':
		case 'ArrowFunctionExpression':
		case 'ClassExpression':
			return true;
		case 'UnaryExpression':
			return node.operator !== 'void' && node.operator !== 'delete';
		case 'LogicalExpression':
			return is_value_only(node.right);
		case 'ConditionalExpression':
			return is_value_only(node.consequent) && is_value_only(node.alternate);
		case 'SequenceExpression':
			return node.expressions.every(is_value_only);
		default:
			return is_value_wrapper(node) && is_value_only(node.expression);
	}
}

/**
 * Whether evaluating render output `node` runs statements of its own: the setup
 * code of a `@{ … }` block, or statements in a body of a directive, nested
 * output included. An element's children are left out, as `is_value_only`
 * judges only the outermost operation.
 * @param {AST.Node} node
 * @returns {boolean}
 */
function runs_statements(node) {
	switch (node.type) {
		case 'JSXCodeBlock':
			return node.body.length > 0 || (!!node.render && runs_statements(node.render));
		case 'BlockStatement':
			return node.body.some(statement_runs);
		case 'SwitchCase':
			return node.consequent.some(statement_runs);
		default:
			return !!get_control_flow_branches(node)?.some(
				(branch) => !!branch && runs_statements(branch),
			);
	}
}

/**
 * Whether `statement`, in a body of a directive, runs code: any statement that
 * isn't render output, or output that runs statements.
 * @param {AST.Node} statement
 * @returns {boolean}
 */
function statement_runs(statement) {
	return statement.type === 'BlockStatement' || is_tsrx_render_output_node(statement)
		? runs_statements(statement)
		: true;
}

/**
 * Warn about a `@{ … }` with no output whose only statement is an expression
 * there only for its value, such as `<p>@{user.name}</p>`: the block runs the
 * expression, throws its value away and renders nothing. In a child list the
 * `@` was likely meant as text, so the warning says how to write that. An
 * expression that may be there for its effect, such as `@{log(user)}`, is left
 * alone, and so is a directive (`@{ 'use server' }` as a function body) and
 * JSX, which `validate_forgotten_statement_container` reports.
 *
 * It is only a warning outside strict mode, so a compile that doesn't collect drops it.
 * In strict mode it is reported as an error.
 * @param {AST.JSXCodeBlock} node
 * @param {AST.Node | undefined} parent
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 * @param {boolean} [strict]
 */
export function validate_code_block_expression_only(
	node,
	parent,
	filename,
	errors,
	comments,
	strict = false,
) {
	if (node.render || node.body.length !== 1) return;
	const [statement] = node.body;
	if (
		statement.type !== 'ExpressionStatement' ||
		typeof (/** @type {{ directive?: unknown }} */ (statement).directive) === 'string'
	) {
		return;
	}
	/** @type {AST.Node} */
	let expression = statement.expression;
	while (is_value_wrapper(expression)) {
		expression = expression.expression;
	}
	if (is_tsrx_render_output_node(expression) || !is_value_only(expression)) return;
	const is_child =
		(parent?.type === 'JSXElement' || parent?.type === 'JSXFragment') &&
		/** @type {AST.Node[]} */ (parent.children).includes(node);
	error(
		is_child ? TSRX_ERRORS.CODE_BLOCK_EXPRESSION_CHILD : TSRX_ERRORS.CODE_BLOCK_EXPRESSION_ONLY,
		filename ?? null,
		node,
		errors,
		comments,
		undefined,
		strict ? 'error' : 'warning',
	);
}

const STRICT_NESTED_BOUNDARY_TYPES = new Set([
	'FunctionDeclaration',
	'FunctionExpression',
	'ArrowFunctionExpression',
	'ClassDeclaration',
	'ClassExpression',
	'MethodDefinition',
	'PropertyDefinition',
]);

/**
 * Unwrap transparent value wrappers (`(a)`, `a as T`, `a!`, `a satisfies T`, ...).
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Node | null | undefined}
 */
function unwrap_value(node) {
	let current = node;
	while (current && is_value_wrapper(current)) {
		current = current.expression;
	}
	return current;
}

/**
 * Whether `node` evaluates directly to JSX / template output without crossing a
 * nested function or class boundary.
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function expression_contains_direct_jsx(node) {
	const value = unwrap_value(node);
	if (!value || STRICT_NESTED_BOUNDARY_TYPES.has(value.type)) return false;
	if (is_tsrx_render_output_node(value)) return true;
	switch (value.type) {
		case 'ConditionalExpression':
			return (
				expression_contains_direct_jsx(value.consequent) ||
				expression_contains_direct_jsx(value.alternate)
			);
		case 'LogicalExpression':
			return (
				expression_contains_direct_jsx(value.left) || expression_contains_direct_jsx(value.right)
			);
		case 'SequenceExpression':
			return expression_contains_direct_jsx(value.expressions.at(-1));
		default:
			return false;
	}
}

/**
 * Unwrap only explicit `ParenthesizedExpression` nodes (kept in typeOnly ASTs).
 * @param {AST.Node | null | undefined} node
 * @returns {AST.Node | null | undefined}
 */
function unwrap_parens(node) {
	let current = node;
	while (current?.type === 'ParenthesizedExpression') {
		current = current.expression;
	}
	return current;
}

/**
 * Whether any comment overlaps `[start, end)`.
 * @param {AST.CommentWithLocation[] | undefined} comments
 * @param {number} start
 * @param {number} end
 * @returns {boolean}
 */
function has_comment_in_range(comments, start, end) {
	if (!comments || comments.length === 0) return false;
	for (const comment of comments) {
		if (
			typeof comment.start === 'number' &&
			typeof comment.end === 'number' &&
			comment.start < end &&
			comment.end > start
		) {
			return true;
		}
	}
	return false;
}

/**
 * Build deterministic source edits converting `{cond && <El />}` to
 * `@if (cond) { <El /> }` when safe (direct render output on the RHS, no
 * type-assertion wrappers around the `&&`, and no comments inside the replaced
 * operator/delimiter gaps).
 * @param {ESTreeJSX.JSXExpressionContainer} container
 * @param {AST.LogicalExpression} expression
 * @param {AST.CommentWithLocation[] | undefined} comments
 * @returns {DiagnosticSuggestion[] | undefined}
 */
function build_logical_jsx_suggestions(container, expression, comments) {
	if (unwrap_parens(container.expression) !== expression) return undefined;
	const body = unwrap_parens(expression.right);
	if (!body || !is_tsrx_render_output_node(body) || body.type === 'JSXStyleElement') {
		return undefined;
	}
	const c_start = /** @type {AST.NodeWithLocation} */ (container).start;
	const c_end = /** @type {AST.NodeWithLocation} */ (container).end;
	const l_start = /** @type {AST.NodeWithLocation} */ (expression.left).start;
	const l_end = /** @type {AST.NodeWithLocation} */ (expression.left).end;
	const r_start = /** @type {AST.NodeWithLocation} */ (body).start;
	const r_end = /** @type {AST.NodeWithLocation} */ (body).end;
	if (
		typeof c_start !== 'number' ||
		typeof c_end !== 'number' ||
		typeof l_start !== 'number' ||
		typeof l_end !== 'number' ||
		typeof r_start !== 'number' ||
		typeof r_end !== 'number' ||
		!(
			c_start <= l_start &&
			l_start <= l_end &&
			l_end <= r_start &&
			r_start <= r_end &&
			r_end <= c_end
		)
	) {
		return undefined;
	}
	if (
		has_comment_in_range(comments, c_start, l_start) ||
		has_comment_in_range(comments, l_end, r_start) ||
		has_comment_in_range(comments, r_end, c_end)
	) {
		return undefined;
	}
	return [
		{
			code: TSRX_ERRORS.STRICT_LOGICAL_JSX.code,
			message: 'Replace with `@if`',
			edits: [
				{ start: c_start, end: l_start, text: '@if (' },
				{ start: l_end, end: r_start, text: ') { ' },
				{ start: r_end, end: c_end, text: ' }' },
			],
		},
	];
}

/**
 * Strict mode: reject `{expr && <El />}` falsy short-circuit JSX in template
 * child slots.
 * @param {ESTreeJSX.JSXExpressionContainer} container
 * @param {AST.Node | undefined} parent
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_strict_logical_jsx(container, parent, filename, errors, comments) {
	if (
		(parent?.type !== 'JSXElement' && parent?.type !== 'JSXFragment') ||
		!(/** @type {AST.Node[]} */ (parent.children).includes(container))
	) {
		return;
	}
	const expression = unwrap_value(container.expression);
	if (
		expression?.type === 'LogicalExpression' &&
		expression.operator === '&&' &&
		expression_contains_direct_jsx(expression.right)
	) {
		const suggestions = build_logical_jsx_suggestions(container, expression, comments);
		error(
			TSRX_ERRORS.STRICT_LOGICAL_JSX,
			filename ?? null,
			expression,
			errors,
			comments,
			undefined,
			undefined,
			suggestions,
		);
	}
}

/**
 * Strict mode: require an explicit `type` attribute on `<button>` elements
 * inside `<form>` (unless attributes are spread) so buttons do not silently
 * default to `type="submit"`.
 * @param {AST.TSRXElementNode} element
 * @param {AST.Node[]} path
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_strict_form_button(element, path, filename, errors, comments) {
	if (get_element_tag(element) !== 'button') return;

	for (const attr of element.openingElement.attributes) {
		if (attr.type === 'JSXSpreadAttribute') return;
		if (
			attr.type === 'JSXAttribute' &&
			attr.name.type === 'JSXIdentifier' &&
			attr.name.name === 'type'
		) {
			return;
		}
	}

	let inside_form = false;
	for (let i = path.length - 1; i >= 0; i -= 1) {
		const ancestor = path[i];
		if (STRICT_NESTED_BOUNDARY_TYPES.has(ancestor.type)) {
			return;
		}
		if (ancestor.type === 'JSXElement' && get_element_tag(ancestor) === 'form') {
			inside_form = true;
			break;
		}
	}
	if (!inside_form) return;

	const name_end = /** @type {AST.NodeWithLocation} */ (element.openingElement.name).end;
	/** @type {DiagnosticSuggestion[] | undefined} */
	const suggestions =
		typeof name_end === 'number'
			? [
					{
						code: TSRX_ERRORS.STRICT_FORM_BUTTON_MISSING_TYPE.code,
						message: 'Add `type="button"`',
						edits: [{ start: name_end, end: name_end, text: ' type="button"' }],
					},
				]
			: undefined;

	error(
		TSRX_ERRORS.STRICT_FORM_BUTTON_MISSING_TYPE,
		filename ?? null,
		element.openingElement,
		errors,
		comments,
		undefined,
		undefined,
		suggestions,
	);
}

/**
 * Whether `node` produces direct template render output in statement position
 * (ignoring JSX in value positions such as variable initializers or call
 * arguments, and requiring nested template control-flow blocks to actually
 * render output in at least one branch).
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
function contains_template_output(node) {
	if (!node || typeof node !== 'object') return false;

	switch (node.type) {
		case 'JSXElement':
		case 'JSXFragment':
			return true;
		case 'JSXCodeBlock':
			return !!node.render && contains_template_output(node.render);
		case 'BlockStatement':
			return node.body.some(contains_template_output);
		case 'SwitchCase':
			return node.consequent.some(contains_template_output);
		case 'ExpressionStatement': {
			const expr = unwrap_parens(node.expression);
			return !!expr && expr.type !== 'JSXStyleElement' && contains_template_output(expr);
		}
		case 'LabeledStatement':
			return contains_template_output(node.body);
		case 'ForOfStatement':
			return contains_template_output(node.body);
		case 'SwitchStatement':
			return node.cases.some(contains_template_output);
		case 'TryStatement':
			return (
				contains_template_output(node.block) ||
				contains_template_output(node.handler?.body) ||
				contains_template_output(node.finalizer)
			);
		default: {
			const branches = get_control_flow_branches(node);
			return !!branches && branches.some(contains_template_output);
		}
	}
}

/**
 * Strict mode: require template render output inside `@for` bodies.
 * @param {AST.JSXForExpression} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_strict_for_empty_output(node, filename, errors, comments) {
	if (node.statementType !== 'ForOfStatement' || !node.body) return;
	if (!contains_template_output(node.body)) {
		error(TSRX_ERRORS.STRICT_FOR_EMPTY_OUTPUT, filename ?? null, node, errors, comments);
	}
}

/**
 * Strict mode: reject value-only expression statements in `@{ … }` setup that
 * discard their computed value. Single-statement output-less blocks are already
 * handled by `validate_code_block_expression_only` (upgraded to an error in
 * strict mode).
 * @param {AST.JSXCodeBlock} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_strict_code_block_setup_statements(node, filename, errors, comments) {
	if (!node.render && node.body.length === 1) return;
	for (const statement of node.body) {
		if (
			statement.type !== 'ExpressionStatement' ||
			typeof (/** @type {{ directive?: unknown }} */ (statement).directive) === 'string'
		) {
			continue;
		}
		const expression = unwrap_value(statement.expression);
		if (!expression || is_tsrx_render_output_node(expression) || !is_value_only(expression)) {
			continue;
		}
		error(
			TSRX_ERRORS.STRICT_CODE_BLOCK_SETUP_STATEMENT,
			filename ?? null,
			statement,
			errors,
			comments,
		);
	}
}

/**
 * @param {AST.ReturnStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_loop_return_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.FOR_RETURN_STATEMENT,
		filename ?? null,
		get_return_keyword_node(node),
		errors,
		comments,
	);
}

/**
 * @param {AST.BreakStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_loop_break_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.FOR_BREAK_STATEMENT,
		filename ?? null,
		get_statement_keyword_node(node, 'break'),
		errors,
		comments,
	);
}

/**
 * @param {AST.ContinueStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_loop_continue_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.FOR_CONTINUE_STATEMENT,
		filename ?? null,
		get_statement_keyword_node(node, 'continue'),
		errors,
		comments,
	);
}

/**
 * @param {AST.ReturnStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_if_return_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.IF_RETURN_STATEMENT,
		filename ?? null,
		get_return_keyword_node(node),
		errors,
		comments,
	);
}

/**
 * @param {AST.BreakStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_if_break_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.IF_BREAK_STATEMENT,
		filename ?? null,
		get_statement_keyword_node(node, 'break'),
		errors,
		comments,
	);
}

/**
 * @param {AST.ContinueStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_if_continue_statement(node, filename, errors, comments) {
	error(
		TSRX_ERRORS.IF_CONTINUE_STATEMENT,
		filename ?? null,
		get_statement_keyword_node(node, 'continue'),
		errors,
		comments,
	);
}

/**
 * @param {AST.ForStatement | AST.ForInStatement | AST.WhileStatement | AST.DoWhileStatement} node
 * @param {string | null | undefined} filename
 * @param {CompileError[]} [errors]
 * @param {AST.CommentWithLocation[]} [comments]
 */
export function validate_tsrx_unsupported_loop_statement(node, filename, errors, comments) {
	let diagnostic;
	if (node.type === 'ForStatement') {
		diagnostic = TSRX_ERRORS.FOR_STATEMENT;
	} else if (node.type === 'ForInStatement') {
		diagnostic = TSRX_ERRORS.FOR_IN_STATEMENT;
	} else if (node.type === 'WhileStatement') {
		diagnostic = TSRX_ERRORS.WHILE_STATEMENT;
	} else {
		diagnostic = TSRX_ERRORS.DO_WHILE_STATEMENT;
	}

	error(diagnostic, filename ?? null, node, errors, comments);
}

/**
 * Returns `true` when `child` occupies a value slot of `parent` — i.e. it is
 * being captured as a value (assigned to a binding, pushed into an array,
 * passed as an argument, used as an operand, …) rather than rendered as a
 * statement-position template child.
 *
 * Target analyzers use this to tell apart direct template output from a TSRX
 * element that merely happens to be a value, so that a value-position element
 * nested inside plain JavaScript control flow does not get mistaken for direct
 * output that would require a `@for`/`@if`/`@switch`/`@try` directive.
 * @param {AST.Node} parent
 * @param {AST.Node} child
 * @returns {boolean}
 */
export function is_template_value_position(parent, child) {
	switch (parent.type) {
		case 'VariableDeclarator':
			return parent.init === child;
		case 'AssignmentExpression':
			return parent.right === child;
		case 'Property':
		case 'PropertyDefinition':
			return parent.value === child;
		case 'ArrayExpression':
			return parent.elements.some((element) => element === child);
		case 'CallExpression':
		case 'NewExpression':
			return parent.callee === child || parent.arguments.some((argument) => argument === child);
		case 'ConditionalExpression':
			return parent.test === child || parent.consequent === child || parent.alternate === child;
		case 'LogicalExpression':
		case 'BinaryExpression':
			return parent.left === child || parent.right === child;
		case 'UnaryExpression':
		case 'AwaitExpression':
		case 'SpreadElement':
		case 'YieldExpression':
			return parent.argument === child;
		case 'TemplateLiteral':
		case 'SequenceExpression':
			return parent.expressions.some((expression) => expression === child);
		case 'TSAsExpression':
		case 'TSNonNullExpression':
		case 'TSSatisfiesExpression':
			return parent.expression === child;
		default:
			return false;
	}
}

/**
 * A `<> … </>` is combined INTO a surrounding expression (an operator operand, a
 * conditional branch, an array element, a template-literal hole) — as opposed to
 * being the sole value of a render-output slot, where its single-child collapse
 * is invisible because the value is only rendered. In a combined position the
 * collapse is NOT invisible: a fragment is always a truthy element, but its
 * collapsed content may be falsy, so `<>{0}</> || 'x'` (renders `0`) must not turn
 * into `0 || 'x'` (renders `'x'`). Keep the fragment in these positions.
 * @param {AST.Node | null | undefined} parent
 * @param {AST.Node} child
 * @returns {boolean}
 */
export function is_combined_expression_position(parent, child) {
	if (!parent || !is_template_value_position(parent, child)) return false;
	switch (parent.type) {
		// Sole-value render-output slots: the collapse is invisible, keep it.
		case 'VariableDeclarator':
			return parent.init !== child;
		case 'AssignmentExpression':
			return parent.right !== child;
		case 'CallExpression':
		case 'NewExpression':
			return !parent.arguments.some((argument) => argument === child);
		default:
			return true;
	}
}

/**
 * @param {AST.TSRXElementNode} element
 * @param {AnalysisContext} context
 * @param {CompileError[]} [errors]
 */
export function validate_nesting(element, context, errors) {
	const tag = get_element_tag(element);

	if (tag === null) {
		return;
	}

	for (let i = context.path.length - 1; i >= 0; i--) {
		const parent = context.path[i];
		if (parent.type === 'JSXElement' || parent.type === 'JSXStyleElement') {
			const parent_tag = get_element_tag(parent);
			if (parent_tag === null) {
				continue;
			}

			if (parent_tag in invalid_nestings) {
				const validation_set =
					invalid_nestings[/** @type {keyof typeof invalid_nestings} */ (parent_tag)];
				if (validation_set.has(tag)) {
					error(
						TSRX_ERRORS.INVALID_HTML_NESTING(tag, parent_tag),
						context.state.analysis.module.filename,
						element,
						errors,
						context.state.analysis.comments,
					);
				} else {
					// if my parent has a set of invalid children
					// and i'm not in it, then i'm valid
					return;
				}
			}
		}
	}
}

/**
 * Report a style diagnostic through the shared error channel so editors get
 * positions and `@tsrx-ignore` applies.
 *
 * @param {Diagnostic} diagnostic
 * @param {AST.Node} node
 * @param {string | null} filename
 * @param {CompileError[] | undefined} errors
 * @param {AST.CommentWithLocation[] | undefined} comments
 */
export function validate_style(diagnostic, node, filename, errors, comments) {
	error(diagnostic, filename, node, errors, comments);
}
