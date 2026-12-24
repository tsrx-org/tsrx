/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */

import { is_ts_suppression_directive } from '../../comment-utils.js';
import * as b from '../../utils/builders.js';
import { has_location, is_ast_node } from '../../utils/ast.js';
import { IDENTIFIER_OBFUSCATION_PREFIX } from '../../identifier-utils.js';

/**
 * AST-building utilities shared across every JSX target (React, Preact,
 * Solid). These are pure, platform-agnostic helpers — anything that ends up
 * branching on target semantics belongs elsewhere.
 */

/**
 * Attach `source_node`'s `loc` to `node` (deep), defaulting `node.metadata`
 * so downstream walks / serializers don't trip on it being undefined.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @param {AST.Node | AST.NodeWithLocation | null | undefined} source_node
 * @returns {T}
 */
export function set_loc(node, source_node) {
	node.metadata ??= { path: [] };
	if (has_location(source_node)) {
		return b.set_location(node, source_node, true);
	}
	return node;
}

/**
 * What the compiler made of a template node, or of what it made before, with the
 * node's leading comments if one is a directive (`// @ts-expect-error`), which
 * the type-only print puts before it (see `get_directive_owner` in `helpers.js`).
 *
 * @template {AST.Node} T
 * @param {T} result
 * @param {AST.Node} node
 * @returns {T}
 */
export function keep_directives(result, node) {
	if (result === /** @type {AST.Node} */ (node)) return result;
	const owner = node.metadata?.comments_from ?? node;
	if (!has_leading_directive(owner)) return result;
	if (result.type === 'JSXExpressionContainer') {
		return { ...result, expression: keep_directives(result.expression, node) };
	}
	const path = result.metadata?.path ?? [];
	return { ...result, metadata: { ...result.metadata, path, comments_from: owner } };
}

/**
 * Whether a directive (`// @ts-expect-error`) is among a node's leading comments.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
export function has_leading_directive(node) {
	return !!node.leadingComments?.filter(has_location).some(is_ts_suppression_directive);
}

/**
 * Shallow-clone an Identifier (keeps name, copies loc via `set_loc`, fresh
 * metadata). Used when the same identifier must appear in both a declaration
 * and a reference without sharing mutable metadata.
 *
 * @param {AST.Identifier} identifier
 * @returns {AST.Identifier}
 */
export function clone_identifier(identifier) {
	return set_loc(b.id(identifier.name), identifier);
}

/**
 * Clone a JSX element name (handles `JSXIdentifier`, `JSXMemberExpression`,
 * and plain `Identifier`).
 *
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @param {AST.Node} [source_node]
 * @returns {ESTreeJSX.TSRXJSXOpeningElement['name']}
 */
export function clone_jsx_name(name, source_node = name) {
	if (name.type === 'JSXIdentifier') {
		return clone_jsx_identifier(name, source_node);
	}
	if (name.type === 'JSXMemberExpression') {
		return clone_jsx_member_expression(name, source_node);
	}
	if (name.type === 'Identifier') {
		const clone = b.jsx_id(name.name);
		clone.metadata = name.metadata || { path: [] };
		return set_loc(clone, source_node);
	}
	return name;
}

/**
 * @param {ESTreeJSX.JSXIdentifier} name
 * @param {AST.Node} source_node
 * @returns {ESTreeJSX.JSXIdentifier}
 */
function clone_jsx_identifier(name, source_node) {
	const clone = b.jsx_id(name.name);
	clone.metadata = name.metadata || { path: [] };
	return set_loc(clone, source_node);
}

/**
 * @param {ESTreeJSX.JSXMemberExpression} name
 * @param {AST.Node} source_node
 * @returns {ESTreeJSX.JSXMemberExpression}
 */
function clone_jsx_member_expression(name, source_node) {
	const member_source = source_node.type === 'JSXMemberExpression' ? source_node : name;
	const object =
		name.object.type === 'JSXIdentifier'
			? clone_jsx_identifier(
					name.object,
					member_source.object.type === 'JSXIdentifier' ? member_source.object : name.object,
				)
			: clone_jsx_member_expression(
					name.object,
					member_source.object.type === 'JSXMemberExpression' ? member_source.object : name.object,
				);
	const property = clone_jsx_identifier(name.property, member_source.property);
	const clone = b.jsx_member(object, property);
	clone.metadata = name.metadata || { path: [] };
	return set_loc(clone, source_node);
}

/**
 * Record extra source positions on a generated expression so one generated
 * range can map back to several source ranges. Used for dynamic tags, where
 * the generated `is={expr}` value stands in for both `<{expr}` and `</{expr}>`;
 * segments.js turns each recorded node into an additional mapping token.
 * @param {AST.Node} generated
 * @param {AST.Node | null | undefined} source
 * @returns {void}
 */
export function add_extra_source_mappings_from_matching_expression(generated, source) {
	if (!generated || !source || generated.type !== source.type) return;

	if (
		(generated.type === 'Identifier' && source.type === 'Identifier') ||
		(generated.type === 'PrivateIdentifier' && source.type === 'PrivateIdentifier')
	) {
		if (!has_location(source)) return;
		generated.metadata ??= { path: [] };
		generated.metadata.extra_source_mappings ??= [];
		generated.metadata.extra_source_mappings.push(source);
		return;
	}

	const generated_node = /** @type {AST.TraversableAstNode} */ (generated);
	const source_node = /** @type {AST.TraversableAstNode} */ (source);
	for (const key of ['expression', 'object', 'property']) {
		const generated_child = generated_node[key];
		const source_child = source_node[key];
		if (is_ast_node(generated_child) && is_ast_node(source_child)) {
			add_extra_source_mappings_from_matching_expression(generated_child, source_child);
		}
	}
}

/**
 * @returns {AST.Literal}
 */
export function create_null_literal() {
	return b.literal(null, 'null');
}

/**
 * @param {string} name
 * @returns {AST.Identifier}
 */
export function create_generated_identifier(name) {
	return b.id(name);
}

/**
 * @param {AST.BaseNode} node
 * @param {string} message
 * @returns {Error & { pos: number, end: number }}
 */
export function create_compile_error(node, message) {
	const error = /** @type {Error & { pos: number, end: number }} */ (new Error(message));
	error.pos = node.start ?? 0;
	error.end = node.end ?? error.pos + 1;
	return error;
}

/**
 * Convert an Identifier / MemberExpression into a JSX element name. The
 * top-level `Identifier` → `JSXIdentifier` case flags capitalised names as
 * `is_component` so `segments.js` can extend the JSX element name's source
 * mapping backwards to cover the `component ` keyword and attach the
 * component hover label — without that flag those source-map adjustments
 * and editor hover features silently drop for any composite element.
 *
 * @param {AST.Identifier | AST.MemberExpression} id
 * @returns {ESTreeJSX.JSXIdentifier | ESTreeJSX.JSXMemberExpression}
 */
export function identifier_to_jsx_name(id) {
	if (id.type === 'Identifier') {
		return identifier_to_jsx_identifier(id);
	}
	const object =
		id.object.type === 'Identifier'
			? identifier_to_jsx_name(id.object)
			: identifier_to_jsx_name(/** @type {AST.MemberExpression} */ (id.object));
	const property = identifier_to_jsx_identifier(/** @type {AST.Identifier} */ (id.property));
	const name = b.jsx_member(object, property);
	name.metadata = id.metadata || { path: [] };
	return set_loc(name, id);
}

/**
 * @param {AST.Identifier} id
 * @returns {ESTreeJSX.JSXIdentifier}
 */
export function identifier_to_jsx_identifier(id) {
	const name = b.jsx_id(id.name);
	name.metadata = {
		...(id.metadata || {}),
		path: [],
		is_component: /^[A-Z]/.test(id.name),
	};
	return set_loc(name, id);
}

/**
 * A JSX tag name refers to a *component* (rather than a host/DOM tag) iff:
 * - it's a `JSXIdentifier` whose first character isn't a lowercase ASCII
 *   letter, as JSX itself decides (`<div>` is a host element; `<Foo>`, and the
 *   compiler's own `<__Show>`, are components), or
 * - it's a `JSXMemberExpression` (e.g. `<Icons.Button />`).
 *
 * Used by platforms that veto static-hoisting of component JSX (Vue, Solid)
 * and by core's narrower bare-component-invocation predicate.
 *
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name'] | AST.Identifier} name
 * @returns {boolean}
 */
export function is_component_jsx_name(name) {
	if (!name || typeof name !== 'object') {
		return false;
	}

	if (name.type === 'JSXIdentifier') {
		const first = name.name?.[0];
		return first != null && !(first >= 'a' && first <= 'z');
	}

	if (name.type === 'JSXMemberExpression') {
		return true;
	}

	return false;
}

/**
 * Does this JSX subtree contain any component-shaped element (anywhere —
 * including nested under host elements or inside expression containers)?
 * No built-in target calls it: Solid and Vue don't hoist static JSX at all,
 * since their JSX evaluates to DOM nodes (#1236, #1240). It stays exported as
 * part of `@tsrx/core`'s public API.
 *
 * @param {AST.Node | AST.Node[]} node
 * @returns {boolean}
 */
export function contains_component_jsx(node) {
	if (!node || typeof node !== 'object') {
		return false;
	}
	if ('type' in node && node.type === 'JSXElement') {
		if (is_component_jsx_name(node.openingElement?.name)) {
			return true;
		}
		return node.children?.some(contains_component_jsx) ?? false;
	}

	if ('type' in node && node.type === 'JSXFragment') {
		return node.children?.some(contains_component_jsx) ?? false;
	}

	if ('type' in node && node.type === 'JSXExpressionContainer') {
		return contains_component_jsx(node.expression);
	}

	if (Array.isArray(node)) {
		return node.some(contains_component_jsx);
	}

	return false;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {boolean}
 */
export function is_jsx_child(node) {
	if (!node) return false;
	const t = node.type;
	return (
		t === 'JSXElement' ||
		t === 'JSXFragment' ||
		t === 'JSXExpressionContainer' ||
		t === 'JSXSpreadChild' ||
		t === 'JSXText' ||
		t === 'JSXIfExpression' ||
		t === 'JSXForExpression' ||
		t === 'JSXSwitchExpression' ||
		t === 'JSXTryExpression' ||
		t === 'IfStatement' ||
		t === 'ForOfStatement' ||
		t === 'SwitchStatement' ||
		t === 'TryStatement'
	);
}

/**
 * Expression-position lowering unwraps single-expression native fragments to
 * the inner expression.
 * When such a node appears directly in a component or statement render body,
 * the unwrapped expression is still render output rather than an executable
 * statement.
 *
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.Expression}
 */
export function is_bare_render_expression(node) {
	if (!node || typeof node !== 'object') {
		return false;
	}

	switch (node.type) {
		case 'ArrayExpression':
		case 'ArrowFunctionExpression':
		case 'AssignmentExpression':
		case 'AwaitExpression':
		case 'BinaryExpression':
		case 'CallExpression':
		case 'ChainExpression':
		case 'ClassExpression':
		case 'ConditionalExpression':
		case 'FunctionExpression':
		case 'Identifier':
		case 'ImportExpression':
		case 'Literal':
		case 'LogicalExpression':
		case 'MemberExpression':
		case 'MetaProperty':
		case 'NewExpression':
		case 'ObjectExpression':
		case 'ParenthesizedExpression':
		case 'SequenceExpression':
		case 'TaggedTemplateExpression':
		case 'TemplateLiteral':
		case 'ThisExpression':
		case 'TSAsExpression':
		case 'TSSatisfiesExpression':
		case 'TSNonNullExpression':
		case 'UnaryExpression':
		case 'UpdateExpression':
		case 'YieldExpression':
			return true;
		default:
			return false;
	}
}

/**
 * The name of a loop callback's item parameter when the head's pattern can't
 * be the parameter itself. Authored code can't use the prefix.
 */
export const FOR_OF_ITEM_PARAM_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'item';

/**
 * The name a loop callback reads its head's key into before a body that
 * declares a name the key reads. Authored code can't use the prefix.
 */
export const FOR_OF_KEY_NAME = IDENTIFIER_OBFUSCATION_PREFIX + 'key';

/**
 * The parameters of a loop callback that takes its item whole, under a
 * generated name, and the declaration that destructures the head's pattern
 * from it as the callback's first statement.
 *
 * @param {AST.Pattern[]} loop_params The head's pattern, then the index if any.
 * @param {'const' | 'let' | 'var'} [kind]
 * @returns {{ params: AST.Pattern[], declaration: AST.VariableDeclaration }}
 */
export function destructure_for_of_item(loop_params, kind = 'const') {
	return {
		params: [b.id(FOR_OF_ITEM_PARAM_NAME), ...loop_params.slice(1)],
		declaration: b.declaration(kind, [b.declarator(loop_params[0], b.id(FOR_OF_ITEM_PARAM_NAME))]),
	};
}

/**
 * Gather the params a `for (x of y; index i)` loop should expose to its body
 * JSX (value first, optional index second).
 *
 * @param {AST.ForOfStatement['left']} left
 * @param {AST.Identifier | null} [index]
 * @param {AST.Expression | null} [key]
 * @returns {AST.Pattern[]}
 */
export function get_for_of_iteration_params(left, index, key) {
	/** @type {AST.Pattern[]} */
	const params = [];
	if (left?.type === 'VariableDeclaration' && left.declarations[0]) {
		params.push(left.declarations[0].id);
	} else if (index || key) {
		// A declaration list with no name, which `collect` and `loose` mode parse
		// (`@for (const of items)`), and an assignment target, which is reported
		// (`@for (state.item of items)`), give the loop no item, but the index
		// still comes second and a key callback still takes one.
		params.push(b.id(FOR_OF_ITEM_PARAM_NAME));
	}
	if (index) {
		params.push(index);
	}
	return params;
}

/**
 * Flatten a switch case's `consequent` so statements inside a top-level
 * `BlockStatement` are treated as siblings of statements declared directly
 * under the case. This lets `case` arms use `{ ... }` for readability
 * without the block becoming a fresh scope at the JSX level.
 *
 * @param {AST.Statement[]} consequent
 * @returns {AST.Statement[]}
 */
export function flatten_switch_consequent(consequent) {
	const result = [];
	for (const node of consequent) {
		if (node.type === 'BlockStatement') {
			result.push(...node.body);
		} else {
			result.push(node);
		}
	}
	return result;
}

/**
 * A `@switch` case's own body: its flattened consequent up to the first
 * `return`. A `return <expr>;` stays in the body as the case's terminal
 * return; a bare `return;` only ends it. Cases are isolated and do not fall
 * through, so `break` is not part of the template switch model.
 *
 * @param {AST.SwitchCase} switch_case
 * @returns {{ own_body: AST.Statement[], has_terminator: boolean }}
 */
export function summarize_switch_case(switch_case) {
	/** @type {AST.Statement[]} */
	const own_body = [];
	let has_terminator = false;
	for (const child of flatten_switch_consequent(switch_case.consequent || [])) {
		// A `break` the parser reported (TSRX2008) is left out, and the code after
		// it kept: in Solid's case function TypeScript would report it again.
		if (child.type === 'BreakStatement' && child.metadata?.invalid_tsrx_switch_case_break) {
			continue;
		}
		// A `return` the parser reported (TSRX2009) stays a statement, so the
		// code after it is still in a collecting compile's output.
		if (child.type === 'ReturnStatement' && child.metadata?.invalid_tsrx_template_return) {
			own_body.push(child);
			continue;
		}
		if (child.type === 'ReturnStatement' && child.argument == null) {
			has_terminator = true;
			break;
		}
		own_body.push(child);
		if (child.type === 'ReturnStatement') {
			has_terminator = true;
			break;
		}
	}
	return { own_body, has_terminator };
}

/**
 * Deep-clone an AST subtree.
 *
 * @template T
 * @param {T} node
 * @param {boolean} with_locations
 * @returns {T}
 */
export function clone_ast_node(node, with_locations = true) {
	if (!node || typeof node !== 'object') return node;
	if (Array.isArray(node)) {
		const clone = new Array(node.length);
		for (let i = 0; i < node.length; i++) {
			clone[i] = clone_ast_node(node[i], with_locations);
		}
		return /** @type {T} */ (clone);
	}
	const clone = /** @type {T} */ (with_locations ? { ...node } : {});
	const clone_record = /** @type {Record<string, unknown>} */ (clone);

	for (const key of Object.keys(node)) {
		if (!with_locations && (key === 'loc' || key === 'start' || key === 'end')) {
			continue;
		}
		if (key === 'metadata') {
			const metadata = /** @type {Record<string, unknown>} */ (node).metadata;
			clone_record.metadata =
				metadata && typeof metadata === 'object' ? { ...metadata } : { path: [] };
			continue;
		}
		clone_record[key] = clone_ast_node(
			/** @type {Record<string, unknown>} */ (node)[key],
			with_locations,
		);
	}
	return clone;
}
