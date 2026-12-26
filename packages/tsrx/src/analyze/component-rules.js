/** @import * as AST from 'estree' */

import { TSRX_ERRORS } from '../diagnostics.js';
import { is_function_node } from '../utils/ast.js';

/**
 * @typedef {ReturnType<typeof TSRX_ERRORS.COMPONENT_NESTED> | typeof TSRX_ERRORS.COMPONENT_THIS} RuleError
 */

/**
 * The rules for declaring a component that TypeScript can't check on the
 * function it compiles to. Each returns the error, or `null`.
 */

/**
 * A component declared in another component, or in a hook, would be a new
 * component on each render. Only the nearest function counts: one that creates
 * a component can be declared anywhere.
 *
 * @param {AST.ComponentDeclaration} node
 * @param {AST.Node[]} path
 */
export function check_component_place({ id }, path) {
	const at = path.findLastIndex(is_component_or_function);
	if (at === -1) return null;
	const owner = path[at];
	const is_hook = owner.type !== 'ComponentDeclaration' && is_hook_name(function_name(path, at));
	return owner.type === 'ComponentDeclaration' || is_hook
		? TSRX_ERRORS.COMPONENT_NESTED(id.name, is_hook ? 'hook' : 'component')
		: null;
}

/**
 * Whether `this`, or a tag that starts with it, is a component's.
 *
 * @param {AST.Node[]} path with the node itself last
 */
export function is_component_this(path) {
	for (let i = path.length - 1; i >= 0; i--) {
		const node = path[i];
		if (node.type === 'ComponentDeclaration') return true;
		if (node.type === 'StaticBlock') return false;
		if (is_function_node(node) && node.type !== 'ArrowFunctionExpression') return false;
		// A field's value has the class's own `this`, and its computed key doesn't.
		if (node.type === 'PropertyDefinition' && node.value === path[i + 1]) return false;
	}
	return false;
}

/**
 * `renders T` is what an element's children render, so `T` has to be their
 * type.
 *
 * @param {AST.ComponentDeclaration} node
 * @param {Set<string>} type_parameters the names of those in scope
 */
export function check_children_clause({ params, rendersType }, type_parameters) {
	if (!rendersType) return null;
	const operands = operand_names(rendersType);
	const used = operands.find((name) => type_parameters.has(name));
	if (!used) return null;
	const children = params.find(
		(param) =>
			param.type === 'ComponentParameter' &&
			(param.name.type === 'Identifier' ? param.name.name : param.name.value) === 'children',
	);
	const type = children && parameter_type(/** @type {AST.ComponentParameter} */ (children));
	return operands.length > 1 ||
		/** @type {string} */ (rendersType.operator) === 'renders*' ||
		!type ||
		reference_name(without_parentheses(type)) !== used
		? TSRX_ERRORS.RENDERS_TYPE_PARAMETER(used)
		: null;
}

/**
 * Outside a component's clause, `renders T` is an element that renders what a
 * `T` does. That leaves nothing for `renders*`, or a component beside it, to
 * say, and Flow has no such type either.
 *
 * @param {AST.TSTypeOperator} type a `renders` type
 * @param {Set<string>} type_parameters the names of those in scope
 */
export function check_type_parameter_operand(type, type_parameters) {
	const operands = operand_names(type);
	const used = operands.find((name) => type_parameters.has(name));
	if (!used) return null;
	const is_many = /** @type {string} */ (type.operator) === 'renders*';
	return is_many || !operands.every((name) => type_parameters.has(name))
		? TSRX_ERRORS.RENDERS_TYPE_PARAMETER_OPERAND(used)
		: null;
}

/**
 * Only a component declares what it renders. A function that returns one
 * element or another still can: its type is inferred.
 *
 * @param {AST.Function | AST.TSDeclareFunction} node
 */
export function check_function_return({ returnType }) {
	const type = returnType && without_parentheses(returnType.typeAnnotation);
	return type?.type === 'TSTypeOperator' && type.operator.startsWith('renders')
		? { node: type, error: TSRX_ERRORS.RENDERS_FUNCTION_RETURN }
		: null;
}

/** @param {AST.Node} node */
function is_component_or_function(node) {
	return node.type === 'ComponentDeclaration' || is_function_node(node);
}

/**
 * The name a function is declared with, or given by what it is assigned to: a
 * variable, a property, a method or a class field.
 *
 * @param {AST.Node[]} path
 * @param {number} at
 */
function function_name(path, at) {
	const fn = /** @type {AST.Function} */ (path[at]);
	if ('id' in fn && fn.id) return fn.id.name;
	const parent = /** @type {any} */ (path[at - 1]);
	switch (parent?.type) {
		case 'VariableDeclarator':
			return plain_name(parent.id);
		case 'AssignmentExpression':
			return plain_name(parent.left);
		case 'Property':
		case 'MethodDefinition':
		case 'PropertyDefinition':
			return parent.computed ? null : plain_name(parent.key);
		default:
			return null;
	}
}

/**
 * @param {any} node
 * @returns {string | null}
 */
function plain_name(node) {
	if (node.type === 'MemberExpression') return node.computed ? null : plain_name(node.property);
	return node.type === 'Identifier' || node.type === 'PrivateIdentifier' ? node.name : null;
}

/** @param {string | null} name */
function is_hook_name(name) {
	return name !== null && /^use(?:[A-Z0-9]|$)/.test(name);
}

/**
 * @param {AST.TypeNode} type
 * @returns {AST.TypeNode}
 */
function without_parentheses(type) {
	return type.type === 'TSParenthesizedType'
		? without_parentheses(/** @type {any} */ (type).typeAnnotation)
		: type;
}

/** @param {AST.TypeNode} type */
function reference_name(type) {
	return type.type === 'TSTypeReference' && type.typeName.type === 'Identifier'
		? type.typeName.name
		: '';
}

/**
 * The name of each operand of a `renders` type, empty for one that is no name,
 * such as `'svg'` or `UI.Header`.
 *
 * @param {AST.TSTypeOperator} type
 * @returns {string[]}
 */
export function operand_names(type) {
	/** @param {AST.TypeNode} operand @returns {string[]} */
	const names = (operand) => {
		const inner = without_parentheses(operand);
		return inner.type === 'TSUnionType' ? inner.types.flatMap(names) : [reference_name(inner)];
	};
	return names(/** @type {AST.TypeNode} */ (type.typeAnnotation));
}

/**
 * @param {AST.ComponentParameter} param
 * @returns {AST.TypeNode | undefined}
 */
function parameter_type({ local }) {
	const binding = local.type === 'AssignmentPattern' ? local.left : local;
	return /** @type {AST.Identifier} */ (binding).typeAnnotation?.typeAnnotation;
}
