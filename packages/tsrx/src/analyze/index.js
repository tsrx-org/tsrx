/**
@import * as AST from 'estree';
@import * as ESTreeJSX from 'estree-jsx';
@import { TSRXAnalysisOptions, TSRXAnalysisResult, TSRXAnalysisState } from '../../types/index';
 */

import { walk } from 'zimmerframe';
import {
	is_code_block_function_body,
	is_statement_position,
	is_transparent_expression_wrapper,
	is_tsrx_render_output_node,
} from '../utils/ast.js';
import {
	validate_code_block_expression_only,
	validate_forgotten_statement_container,
	validate_jsx_spread_child,
	validate_strict_code_block_setup_statements,
	validate_strict_for_empty_output,
	validate_strict_form_button,
	validate_strict_logical_jsx,
} from './validation.js';
import { TSRX_ERRORS } from '../diagnostics.js';
import { error } from '../errors.js';
import { create_scopes, ScopeRoot } from '../scope.js';
import { analyze_styles } from './style-analyze.js';

/**
 * A template is unused only when it is itself the statement being executed.
 * Templates nested in assignments, returns, arguments, operands, or other
 * value-producing expressions may be consumed later and are valid.
 *
 * @param {AST.Node} node
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
function is_free_floating_template(node, path) {
	let child = node;

	for (let i = path.length - 1; i >= 0; i -= 1) {
		const parent = path[i];

		if (is_transparent_expression_wrapper(parent, child)) {
			child = parent;
			continue;
		}

		if (parent.type === 'ExpressionStatement' && parent.expression === child) {
			return true;
		}

		if (is_statement_position(parent, child)) {
			return true;
		}

		return false;
	}

	return false;
}

/**
 * @param {AST.Function} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, state: TSRXAnalysisState }} context
 */
function visit_function(node, { next, state }) {
	next({
		...state,
		function: node,
		function_body_is_code_block: is_code_block_function_body(node.body, node),
		inside_template_output: false,
	});
}

/**
 * @param {AST.Node} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, path: AST.Node[], state: TSRXAnalysisState }} context
 */
function visit_render_output(node, { next, path, state }) {
	if (!is_tsrx_render_output_node(node)) {
		next();
		return;
	}

	if (
		state.function &&
		!(state.function_body_is_code_block && state.function.body === node) &&
		!state.inside_template_output &&
		// The parser reported it as a second output (TSRX2011, TSRX2012).
		!node.metadata?.misplaced_output &&
		is_free_floating_template(node, path)
	) {
		validate_forgotten_statement_container(
			node,
			state.filename,
			state.collect ? state.errors : undefined,
			state.comments,
		);
	}

	// A JSXCodeBlock contains ordinary setup statements in `body` as well as
	// the retained output in `render`. Reset the template context while walking
	// both fields so free-floating output in setup is still diagnosed. The
	// render node itself is retained by the code block, and establishes template
	// context for its own descendants when this visitor reaches it.
	next({ ...state, inside_template_output: node.type !== 'JSXCodeBlock' });
}

/**
 * @param {AST.TSRXElementNode} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, path: AST.Node[], state: TSRXAnalysisState }} context
 */
function visit_jsx_element(node, context) {
	const { path, state } = context;
	if (state.strict) {
		validate_strict_form_button(
			node,
			path,
			state.filename,
			state.collect ? state.errors : undefined,
			state.comments,
		);
	}
	visit_render_output(node, context);
}

/**
 * @param {AST.JSXCodeBlock} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, path: AST.Node[], state: TSRXAnalysisState }} context
 */
function visit_code_block(node, context) {
	const { path, state } = context;
	const errors = state.collect ? state.errors : undefined;
	validate_code_block_expression_only(
		node,
		path.at(-1),
		state.filename,
		errors,
		state.comments,
		state.strict,
	);
	if (state.strict) {
		validate_strict_code_block_setup_statements(node, state.filename, errors, state.comments);
	}
	visit_render_output(node, context);
}

/**
 * @param {AST.JSXForExpression} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, path: AST.Node[], state: TSRXAnalysisState }} context
 */
function visit_for_expression(node, context) {
	const { state } = context;
	if (state.strict) {
		const errors = state.collect ? state.errors : undefined;
		validate_strict_for_empty_output(node, state.filename, errors, state.comments);
	}
	visit_render_output(node, context);
}

/**
 * @param {ESTreeJSX.JSXExpressionContainer} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, path: AST.Node[], state: TSRXAnalysisState }} context
 */
function visit_jsx_expression_container(node, { next, path, state }) {
	if (state.strict) {
		validate_strict_logical_jsx(
			node,
			path.at(-1),
			state.filename,
			state.collect ? state.errors : undefined,
			state.comments,
		);
	}
	next();
}

/**
 * @param {ESTreeJSX.JSXSpreadChild} node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, state: TSRXAnalysisState }} context
 */
function visit_jsx_spread_child(node, { next, state }) {
	validate_jsx_spread_child(
		node,
		state.filename,
		state.collect ? state.errors : undefined,
		state.comments,
	);
	next();
}

/**
 * @param {AST.ClassDeclaration | AST.ClassExpression} _node
 * @param {{ next: (state?: TSRXAnalysisState) => unknown, state: TSRXAnalysisState }} context
 */
function visit_class(_node, { next, state }) {
	next({
		...state,
		function: null,
		function_body_is_code_block: false,
		inside_template_output: false,
	});
}

/**
 * What `lowerComponents` leaves has no output to carry on with: a render type,
 * which no target compiles yet, and a `component` of a target that doesn't call
 * it. Throw, when collecting too. A mistake the parser recorded comes first.
 *
 * @param {AST.ComponentDeclaration | AST.TSTypeOperator} node
 * @param {{ state: TSRXAnalysisState }} context
 */
function visit_unsupported_component(node, { state }) {
	const recorded = state.errors.find((recorded) => recorded.severity !== 'warning');
	if (recorded) throw recorded;
	const syntax =
		node.type === 'ComponentDeclaration' ? "'component' declarations" : "'renders' types";
	error(TSRX_ERRORS.COMPONENT_UNSUPPORTED(syntax), state.filename, /** @type {AST.Node} */ (node));
}

/**
 * @param {AST.TSTypeOperator} node
 * @param {{ next: () => unknown, state: TSRXAnalysisState }} context
 */
function visit_type_operator(node, context) {
	if (node.operator.startsWith('renders')) visit_unsupported_component(node, context);
	context.next();
}

const visitors = {
	ComponentDeclaration: visit_unsupported_component,
	TSTypeOperator: visit_type_operator,

	FunctionDeclaration: visit_function,
	FunctionExpression: visit_function,
	ArrowFunctionExpression: visit_function,

	// A class body is not part of the surrounding function's execution context.
	// Method/function nodes establish their own context when reached.
	ClassDeclaration: visit_class,
	ClassExpression: visit_class,

	JSXElement: visit_jsx_element,
	JSXFragment: visit_render_output,
	JSXStyleElement: visit_render_output,
	JSXCodeBlock: visit_code_block,
	JSXIfExpression: visit_render_output,
	JSXForExpression: visit_for_expression,
	JSXSwitchExpression: visit_render_output,
	JSXTryExpression: visit_render_output,

	JSXExpressionContainer: visit_jsx_expression_container,
	JSXSpreadChild: visit_jsx_spread_child,
};

/**
 * Run target-neutral semantic validation over a parsed TSRX module. Parsing
 * remains syntax-only; every target invokes this pass before target analysis or
 * transformation. Type-only/Volar callers collect diagnostics and continue.
 *
 * @param {AST.Program} ast
 * @param {string | null | undefined} filename
 * @param {TSRXAnalysisOptions} [options]
 * @returns {TSRXAnalysisResult}
 */
export function analyze_tsrx(ast, filename, options = {}) {
	const errors = options.errors ?? [];
	const comments = options.comments ?? [];
	const collect = !!(options.collect || options.loose || options.typeOnly || options.to_ts);

	/** @type {TSRXAnalysisState} */
	const state = {
		filename: filename ?? null,
		collect,
		strict: !!options.strict,
		errors,
		comments,
		function: null,
		function_body_is_code_block: false,
		inside_template_output: false,
	};

	walk(ast, state, visitors);

	// Style `apply` targets resolve through real bindings. Scope diagnostics
	// (duplicate declarations, reserved names) stay with the compilers that
	// already report them, so this run collects into a private list.
	const { scope, scopes } = create_scopes(ast, new ScopeRoot(), null, {
		filename: /** @type {string} */ (filename ?? null),
		collect: true,
		errors: [],
		comments,
	});
	const styles = analyze_styles(ast, scopes, state);

	return { ast, errors, comments, scope, scopes, styles };
}
