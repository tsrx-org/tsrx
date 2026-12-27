/** @import * as AST from 'estree' */
/** @import { ComponentLoweringOptions, LivePropsHelper } from '../../types/index' */

import { walk } from 'zimmerframe';
import { is_ts_suppression_directive } from '../comment-utils.js';
import { TSRX_ERRORS } from '../diagnostics.js';
import { error } from '../errors.js';
import { parse_ordinary_module } from '../parse/parse-module.js';
import * as b from '../utils/builders.js';
import { check_prop_assignments, read_props_live, unique_names } from './component-props.js';
import { clone_ast_node, clone_identifier } from './jsx/ast-builders.js';
import { lower_render_type, type_parameter_names } from './component-types.js';
import {
	check_children_clause,
	check_component_place,
	check_function_return,
	check_type_parameter_operand,
	is_component_this,
} from '../analyze/component-rules.js';
import { insert_after_directives } from './jsx/index.js';

const REST_PROPS_TYPE = '__TsrxRestProps';

/**
 * The type of `...rest: P` beside the props `K`: `P` without them, since a
 * named prop wins over the same name in the rest. It keeps each member of a
 * union, and is `P` itself where the two have no name in common.
 */
const REST_PROPS_DECLARATION = `type ${REST_PROPS_TYPE}<P, K extends PropertyKey> = P extends unknown
	? K & keyof P extends never ? P : { [N in keyof P as globalThis.Exclude<N, K>]: P[N] }
	: never;`;

/** @type {AST.Statement | undefined} */
let rest_props_declaration;

/**
 * Lowers each `component` to the function a developer would write by hand:
 *
 * ```
 * component Field(label: string, 'aria-label' as name?: string) { … }
 * function Field({ label, 'aria-label': name }: { label: string; 'aria-label'?: string }) { … }
 * ```
 *
 * A target that compiles components calls this before `analyzeTsrx`, so the
 * analysis and the transform see function components only. `analyzeTsrx`
 * reports a component that is left (TSRX4007). It reports a render type too,
 * except in type-only output with `errors`: there each is reported here and
 * becomes `any`, so an editor still checks the rest of the file.
 *
 * A target whose own compiler keeps a destructured prop live passes
 * `liveProps`, so the props it drops stay live too (see `read_props_live`),
 * except in type-only output, which keeps the props as written. The function's
 * `metadata.component` is the authored declaration.
 *
 * Copy-on-write: a module with nothing to lower is returned as it is.
 *
 * @param {AST.Program} ast
 * @param {string | null | undefined} filename
 * @param {ComponentLoweringOptions} [options]
 * @returns {AST.Program}
 */
export function lower_components(ast, filename = null, options = {}) {
	const { typeOnly = false, liveProps, errors, comments } = options;
	let needs_rest_props = false;
	/** @type {Map<LivePropsHelper, AST.Identifier>} */
	const helpers = new Map();
	/** @type {((name: string) => string) | undefined} */
	let unique;

	/** @param {LivePropsHelper} helper */
	const use = (helper) => {
		let id = helpers.get(helper);
		if (!id) {
			unique ??= unique_names(ast);
			helpers.set(helper, (id = b.id(unique(`__${helper.name}`))));
		}
		return clone_identifier(id);
	};

	/**
	 * @param {AST.ComponentDeclaration} node with its children lowered
	 * @param {AST.ComponentDeclaration} component as authored
	 * @returns {AST.FunctionDeclaration}
	 */
	const to_function = (node, component) => {
		/** @type {ComponentProps} */
		const props = { properties: [], members: [], rest_type: null };
		for (const param of node.params) {
			if (param.type === 'ComponentParameter') {
				add_prop(param, props);
				continue;
			}
			const rest = without_default(param);
			if (rest.argument.type === 'ArrayPattern') {
				error(TSRX_ERRORS.COMPONENT_REST_ARRAY, filename, rest.argument, errors, comments);
			} else {
				add_rest(rest, props);
			}
		}
		if (typeOnly && props.rest_type && props.members.length > 0) needs_rest_props = true;

		const fn = b.function_declaration(
			node.id,
			node.params.length === 0 ? [] : [create_props_param(props, typeOnly)],
			/** @type {AST.BlockStatement} */ (node.body),
			false,
			node.typeParameters ?? undefined,
		);
		if (typeOnly && node.rendersType) {
			fn.returnType = b.ts_type_annotation(node.rendersType);
		}
		fn.metadata = { ...node.metadata, component };
		b.set_location(fn, /** @type {AST.NodeWithLocation} */ (node));
		if (liveProps && !typeOnly) {
			return read_props_live(fn, { platform: liveProps, use, filename, errors, comments });
		}
		check_prop_assignments(fn, { filename, errors, comments });
		return fn;
	};

	/**
	 * @param {ReturnType<typeof check_component_place>} rule the error, if any
	 * @param {AST.Node} node
	 */
	const report = (rule, node) => {
		if (rule) error(rule, filename, node, errors, comments);
	};

	/**
	 * @param {AST.Function | AST.TSDeclareFunction} node
	 * @param {{ next: () => AST.Node | void }} context
	 */
	const visit_function = (node, { next }) => {
		const rule = check_function_return(node);
		if (rule) report(rule.error, rule.node);
		return next();
	};

	const lowered = /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (ast), null, {
			ComponentDeclaration(node, { next, path }) {
				report(check_component_place(node, path), node.id);
				if (node.rendersType) {
					const type_parameters = type_parameter_names([...path, node]);
					report(check_children_clause(node, type_parameters), node.rendersType);
				}
				return to_function(/** @type {AST.ComponentDeclaration} */ (next() ?? node), node);
			},
			JSXIdentifier(node, { path }) {
				if (node.name !== 'this' || !is_component_this([...path, node])) return;
				const parent = path[path.length - 1];
				if (
					parent.type === 'JSXOpeningElement' ||
					(parent.type === 'JSXMemberExpression' && parent.object === node)
				) {
					report(TSRX_ERRORS.COMPONENT_THIS, node);
				}
			},
			ThisExpression(node, { path }) {
				if (!is_component_this([...path, node])) return;
				report(TSRX_ERRORS.COMPONENT_THIS, node);
				// Reported once: TypeScript would report what it reads from `this` too.
				return typeOnly ? b.ts_as(b.literal(null), b.ts_keyword_type('any')) : node;
			},
			FunctionDeclaration: visit_function,
			FunctionExpression: visit_function,
			ArrowFunctionExpression: visit_function,
			TSDeclareFunction: visit_function,
			TSTypeOperator(node, { next, path }) {
				const type = /** @type {AST.TSTypeOperator} */ (next() ?? node);
				if (!type.operator.startsWith('renders')) return type;
				const type_parameters = type_parameter_names([...path, node]);
				const is_clause = path[path.length - 1].type === 'ComponentDeclaration';
				const rule = is_clause ? null : check_type_parameter_operand(node, type_parameters);
				if (rule) {
					report(rule, node);
					return b.ts_keyword_type(typeOnly ? 'any' : 'unknown');
				}
				return typeOnly
					? lower_render_type(type, type_parameters, is_clause)
					: b.ts_keyword_type('unknown');
			},
		})
	);
	if (helpers.size > 0) {
		/** @type {Map<string, Array<[string, string, 'value']>>} */
		const sources = new Map();
		for (const [{ name, source }, id] of helpers) {
			sources.set(source, [...(sources.get(source) ?? []), [name, id.name, 'value']]);
		}
		const program = { ...lowered, body: [...lowered.body] };
		insert_after_directives(
			program,
			[...sources].map(([source, specifiers]) => b.imports(specifiers, source)),
		);
		return program;
	}
	if (!needs_rest_props) return lowered;
	rest_props_declaration ??= clone_ast_node(
		/** @type {AST.Statement} */ (
			parse_ordinary_module(REST_PROPS_DECLARATION, 'rest-props.ts').body[0]
		),
		false,
	);
	return { ...lowered, body: [...lowered.body, clone_ast_node(rest_props_declaration)] };
}

/**
 * @typedef {{
 *   properties: Array<AST.AssignmentProperty | AST.RestElement>,
 *   members: AST.TSPropertySignature[],
 *   rest_type: AST.TypeNode | null,
 *   rest_first?: boolean,
 * }} ComponentProps
 */

/**
 * Adds one prop: `name as local?: Type = value` is `name: local = value` in the
 * pattern and `name?: Type` in its type.
 *
 * @param {AST.ComponentParameter} param
 * @param {ComponentProps} props
 */
function add_prop({ name, local, shorthand, leadingComments }, { properties, members }) {
	const binding = local.type === 'AssignmentPattern' ? local.left : local;
	const { typeAnnotation, optional } = /** @type {AST.Identifier} */ (binding);
	const untyped = without_type(binding);
	const property = b.assignment_prop(
		clone_prop_name(name),
		local === binding
			? untyped
			: { .../** @type {AST.AssignmentPattern} */ (local), left: untyped },
		false,
		shorthand,
	);
	properties.push(property);
	const member = b.ts_property_signature(
		clone_prop_name(name),
		typeAnnotation ?? b.ts_type_annotation(b.ts_keyword_type('any')),
	);
	member.optional = !!optional || local !== binding;

	if (local.type === 'Identifier') {
		// Only the type of a name can have an error, so a directive goes over that.
		for (const node of [property.key, untyped]) {
			node.metadata = { ...node.metadata, directive_over_type: true };
		}
	} else if (has_directive(leadingComments)) {
		// The error can be in the pattern or in the type. The directive covers both when
		// the type comes right after the pattern.
		members.unshift(member);
		return;
	}
	members.push(member);
}

/** @param {AST.Comment[]} [comments] */
function has_directive(comments = []) {
	return /** @type {AST.CommentWithLocation[]} */ (comments).some(is_ts_suppression_directive);
}

/**
 * A rest parameter without its default, which the parser reported (TS1048). The
 * parser put the type on the pattern the default is for.
 *
 * @param {AST.RestElement} rest
 * @returns {AST.RestElement}
 */
function without_default(rest) {
	if (rest.argument.type !== 'AssignmentPattern') return rest;
	const { left } = rest.argument;
	const { typeAnnotation } = /** @type {AST.Identifier} */ (left);
	return /** @type {AST.RestElement} */ ({ ...rest, argument: without_type(left), typeAnnotation });
}

/**
 * Adds `...rest: Type`. A pattern can't follow the `...` of an object pattern,
 * so `...{ a, b }: Type` adds its own properties.
 *
 * @param {AST.RestElement} rest
 * @param {ComponentProps} props
 */
function add_rest(rest, props) {
	const { typeAnnotation, argument, ...element } =
		/** @type {AST.RestElement & { typeAnnotation?: AST.TSTypeAnnotation }} */ (rest);
	props.rest_type = typeAnnotation?.typeAnnotation ?? b.ts_keyword_type('any');
	if (argument.type === 'ObjectPattern') {
		props.properties.push(...argument.properties);
		props.rest_first = has_directive(rest.leadingComments);
		return;
	}
	// As for a name in `add_prop`, if the type is on the line that a directive covers.
	const metadata =
		props.rest_type.loc?.start.line === rest.loc?.start.line
			? { ...argument.metadata, directive_over_type: /** @type {const} */ (true) }
			: argument.metadata;
	props.properties.push({ ...element, argument: { ...argument, metadata }, metadata });
}

/**
 * The function's one parameter: a pattern for the props, and their type.
 *
 * @param {ComponentProps} props
 * @param {boolean} type_only
 * @returns {AST.Identifier | AST.ObjectPattern}
 */
function create_props_param({ properties, members, rest_type, rest_first }, type_only) {
	const [first] = properties;
	if (members.length === 0 && first?.type === 'RestElement') {
		// `...props: Props` alone is the props themselves.
		const props = /** @type {AST.Identifier} */ (first.argument);
		return {
			...props,
			typeAnnotation: b.ts_type_annotation(/** @type {AST.TypeNode} */ (rest_type)),
		};
	}
	/** @type {AST.TypeNode[]} */
	const types = [];
	if (members.length > 0) types.push(b.ts_type_literal(members));
	if (rest_type) {
		if (members.length === 0) types.push(rest_type);
		else if (type_only) types.push(create_rest_props_type(rest_type, members));
		else types.push(parenthesize_type(rest_type));
		// Right after the pattern, where a directive over `...{ a, b }` covers it too.
		if (rest_first) types.reverse();
	}
	const pattern = b.object_pattern(properties);
	pattern.typeAnnotation = b.ts_type_annotation(
		types.length === 1 ? types[0] : b.ts_intersection_type(types),
	);
	return pattern;
}

/**
 * `__TsrxRestProps<Rest, 'label' | 'aria-label'>`
 *
 * @param {AST.TypeNode} rest_type
 * @param {AST.TSPropertySignature[]} members
 * @returns {AST.TSTypeReference}
 */
function create_rest_props_type(rest_type, members) {
	const names = members.map(({ key }) =>
		b.ts_literal_type(
			b.literal(
				key.type === 'Identifier' ? key.name : String(/** @type {AST.Literal} */ (key).value),
			),
		),
	);
	return b.ts_type_reference(
		b.id(REST_PROPS_TYPE),
		b.ts_type_parameter_instantiation([
			rest_type,
			names.length === 1 ? names[0] : b.ts_union_type(names),
		]),
	);
}

/**
 * The prop's name appears in the pattern and in its type, both at the authored
 * name's position.
 *
 * @param {AST.ComponentParameter['name']} name
 * @returns {AST.ComponentParameter['name']}
 */
function clone_prop_name(name) {
	return name.type === 'Identifier' ? clone_identifier(name) : clone_ast_node(name);
}

/**
 * @param {AST.Pattern} binding
 * @returns {AST.Pattern}
 */
function without_type(binding) {
	const { typeAnnotation, optional, ...untyped } = /** @type {AST.Identifier} */ (binding);
	return /** @type {AST.Pattern} */ (untyped);
}

/**
 * A rest type as an operand of `&`, which binds tighter than these.
 *
 * @param {AST.TypeNode} type
 * @returns {AST.TypeNode}
 */
function parenthesize_type(type) {
	switch (type.type) {
		case 'TSUnionType':
		case 'TSFunctionType':
		case 'TSConstructorType':
		case 'TSConditionalType':
			return b.ts_parenthesized_type(type);
		default:
			return type;
	}
}
