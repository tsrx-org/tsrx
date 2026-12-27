/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { CompileError, LivePropsHelper, LivePropsPlatform } from '../../types/index' */

import { TSRX_ERRORS } from '../diagnostics.js';
import { error } from '../errors.js';
import * as b from '../utils/builders.js';
import { child_nodes, has_location, is_ast_node, unwrap_pattern } from '../utils/ast.js';
import { is_reference } from '../utils/is-reference.js';
import { identifier_to_jsx_name } from './jsx/ast-builders.js';
import {
	is_directive_statement,
	is_intrinsic_tag,
	jsx_tag_root,
	scope_names,
	unwrap_expression,
} from './jsx/index.js';

/**
 * How a component's body reads one of its names, with the name at `at`, the
 * authored reference.
 *
 * @typedef {(at?: AST.NodeWithLocation) => AST.Expression} ReadName
 */

/**
 * @typedef {{
 *   platform: LivePropsPlatform,
 *   use: (helper: LivePropsHelper) => AST.Identifier,
 *   filename: string | null,
 *   errors?: CompileError[],
 *   comments?: AST.CommentWithLocation[],
 * }} LivePropsContext
 */

/**
 * @typedef {Pick<LivePropsContext, 'filename' | 'errors' | 'comments'> & {
 *   reads: Map<string, ReadName>,
 *   names: Set<string>,
 * }} ReadsContext `names` are all the component's parameters bind
 */

/**
 * Keeps the props of a lowered component live, for a target that runs a
 * component once and whose own compiler keeps a destructured prop live. That
 * compiler gets the pattern without what it drops, which the body reads from
 * the prop instead:
 *
 * ```
 * function Field({ label, size = label }) { return <b class={size}>{label}</b>; }
 *
 * function Field({ label, size: __size }) {
 *   const size = computed(() => __size === undefined ? label : __size);
 *   return <b class={size.value}>{label}</b>;
 * }
 * ```
 *
 * A default or a pattern is evaluated once per change, as `platform.derive`
 * does it.
 *
 * Copy-on-write.
 *
 * @param {AST.FunctionDeclaration} fn
 * @param {LivePropsContext} context
 * @returns {AST.FunctionDeclaration}
 */
export function read_props_live(fn, context) {
	const param = fn.params[0];
	// Nothing to read, or the props as they are (`...props: Props`).
	if (param?.type !== 'ObjectPattern' || param.properties.length === 0) {
		check_prop_assignments(fn, context);
		return fn;
	}
	const { platform } = context;
	const unique = unique_names(fn);
	const names = new Set(pattern_names(param));
	/** @type {Map<string, ReadName>} */
	const reads = new Map();
	/** @type {Array<[AST.Identifier, AST.Expression]>} */
	const setup = [];
	const { key: pattern_key, keeps } = platform.pattern;
	/** @type {AST.ObjectPattern} */
	const props = {
		...param,
		properties: param.properties.map((property) => {
			if (property.type === 'RestElement') return property;
			const key = pattern_key(property);
			if (keeps(property, names)) {
				return key === property.key ? property : { ...property, key, shorthand: false };
			}
			const local = unique(`__${/** @type {AST.Identifier} */ (key).name}`);
			bind(property.value, (at) => b.id(local, at));
			return b.assignment_prop(/** @type {AST.Expression} */ (key), b.id(local));
		}),
	};

	/** @type {ReadsContext} */
	const state = { ...context, reads, names };
	const body = /** @type {AST.BlockStatement} */ (rewrite_reads(fn.body, state));
	const declarations = setup.map(([id, init]) =>
		b.const(id, /** @type {AST.Expression} */ (rewrite_reads(init, state))),
	);
	return {
		...fn,
		// A default the pattern keeps can read a prop that it doesn't.
		params: [/** @type {AST.Pattern} */ (rewrite_reads(props, state))],
		body: declarations.length > 0 ? with_setup(body, declarations) : body,
	};

	/**
	 * Binds the names of one prop, whose value `read` reads.
	 *
	 * @param {AST.Pattern} binding
	 * @param {ReadName} read
	 */
	function bind(binding, read) {
		if (binding.type === 'Identifier') {
			reads.set(binding.name, read);
			return;
		}
		const target = binding.type === 'AssignmentPattern' ? binding.left : binding;
		const fallback = binding.type === 'AssignmentPattern' ? binding.right : null;
		const value = fallback
			? b.conditional(b.binary('===', read(), b.id('undefined')), fallback, read())
			: read();

		if (target.type === 'Identifier') {
			if (is_primitive(fallback)) {
				// Reading it again gives the same value, so there is nothing to keep.
				setup.push([target, b.arrow([], value)]);
				reads.set(target.name, (at) => b.call(b.id(target.name, at)));
			} else {
				setup.push([target, b.call(context.use(platform.derive), b.arrow([], value))]);
				reads.set(target.name, (at) => platform.derive.read(b.id(target.name, at)));
			}
			return;
		}

		const derived = unique('__bindings');
		const bound = pattern_names(target);
		setup.push([
			b.id(derived),
			b.call(
				context.use(platform.derive),
				b.arrow(
					[],
					b.block([
						b.const(target, value),
						b.return(
							b.object(bound.map((name) => b.prop('init', b.id(name), b.id(name), false, true))),
						),
					]),
				),
			),
		]);
		for (const name of bound) {
			reads.set(name, (at) => b.member(platform.derive.read(b.id(derived)), b.id(name, at)));
		}
	}
}

/**
 * Reports what `read_props_live` does, for output that keeps the props as
 * written.
 *
 * @param {AST.FunctionDeclaration} fn
 * @param {Pick<LivePropsContext, 'filename' | 'errors' | 'comments'>} context
 */
export function check_prop_assignments({ params: [param], body }, context) {
	if (!param) return;
	const state = {
		...context,
		reads: new Map(),
		names: new Set(pattern_names(param)),
	};
	rewrite_reads(param, state);
	rewrite_reads(body, state);
}

/**
 * Replaces each reference to a name in `reads`, outside a scope that declares
 * the name again. Assigning to one of `names` is an error: a prop is the
 * caller's.
 *
 * @param {AST.Node} root
 * @param {ReadsContext} context
 * @returns {AST.Node}
 */
function rewrite_reads(root, context) {
	const { reads, names } = context;
	return visit(root, null, new Set());

	/**
	 * @param {AST.Node} node
	 * @param {AST.Node | null} parent
	 * @param {Set<string>} hidden the names a scope around `node` declares again
	 * @returns {AST.Node}
	 */
	function visit(node, parent, hidden) {
		if (node.type.startsWith('TS') && !TS_VALUES.has(node.type)) return node;

		if (node.type === 'Identifier') {
			const read = hidden.has(node.name) ? undefined : reads.get(node.name);
			return read && is_reference(node, parent) ? read_at(node, read) : node;
		}

		const targets =
			node.type === 'UpdateExpression'
				? [node.argument]
				: node.type === 'AssignmentExpression' ||
					  ((node.type === 'ForOfStatement' || node.type === 'ForInStatement') &&
							node.left.type !== 'VariableDeclaration')
					? unwrap_pattern(/** @type {AST.Pattern} */ (unwrap_expression(node.left)))
					: [];
		for (const target of targets) {
			const id = unwrap_expression(target);
			if (id.type !== 'Identifier' || hidden.has(id.name) || !names.has(id.name)) continue;
			error(
				TSRX_ERRORS.COMPONENT_PROP_ASSIGNMENT(id.name),
				context.filename,
				id,
				context.errors,
				context.comments,
			);
			return node;
		}

		const declared = scope_names(node);
		const inner = declared ? new Set([...hidden, ...declared]) : hidden;
		const source = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (node));
		let result = source;
		for (const key of Object.keys(source)) {
			if (key === 'metadata' || key === 'loc') continue;
			const value = source[key];
			// What a loop goes over and a `switch` tests is outside the names they
			// declare: `@for (const node of node.children)`.
			const scope = key === 'right' || key === 'discriminant' ? hidden : inner;
			/** @type {unknown} */
			let next = value;
			if (Array.isArray(value)) {
				next = value.map((item) => (is_ast_node(item) ? visit(item, node, scope) : item));
				if (value.every((item, index) => item === /** @type {unknown[]} */ (next)[index])) continue;
			} else if (is_ast_node(value)) {
				next = visit(value, node, scope);
			}
			if (next === value) continue;
			if (result === source) result = { ...source };
			result[key] = next;
		}
		const copy = /** @type {AST.Node} */ (/** @type {unknown} */ (result));
		// `{ title }` and `<Card {title} />` now read something else than the name.
		if (copy !== node && 'shorthand' in copy && copy.shorthand) {
			/** @type {{ shorthand: boolean }} */ (copy).shorthand = false;
		}
		return copy.type === 'JSXElement' ? rewrite_tag(copy, hidden) : copy;
	}

	/**
	 * A component tag that names a prop (`<Icon />`, `<icons.Star />`) reads it
	 * as any other reference does.
	 *
	 * @param {AST.TSRXJSXElement | ESTreeJSX.JSXElement} element
	 * @param {Set<string>} hidden
	 * @returns {AST.Node}
	 */
	function rewrite_tag(element, hidden) {
		const { openingElement: opening, closingElement: closing } = element;
		if (is_intrinsic_tag(opening.name)) return element;
		const root = jsx_tag_root(opening.name);
		const read = root && !hidden.has(root.name) ? reads.get(root.name) : undefined;
		if (!read) return element;
		/** @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name */
		const rewrite = (name) => {
			const component = /** @type {AST.MemberExpression} */ (tag_expression(name, read));
			return identifier_to_jsx_name(component);
		};
		return /** @type {AST.Node} */ ({
			...element,
			openingElement: { ...opening, name: rewrite(opening.name) },
			closingElement: closing && { ...closing, name: rewrite(closing.name) },
		});
	}
}

/** The TypeScript nodes that hold a value: any other is a type, which is erased. */
const TS_VALUES = new Set([
	'TSAsExpression',
	'TSSatisfiesExpression',
	'TSNonNullExpression',
	'TSInstantiationExpression',
	'TSTypeAssertion',
	'TSParameterProperty',
]);

/**
 * @param {ESTreeJSX.TSRXJSXOpeningElement['name']} name
 * @param {ReadName} read
 * @returns {AST.Expression}
 */
function tag_expression(name, read) {
	if (name.type !== 'JSXMemberExpression') {
		return read_at(/** @type {ESTreeJSX.JSXIdentifier} */ (name), read);
	}
	const property = b.id(name.property.name, /** @type {AST.NodeWithLocation} */ (name.property));
	return b.member(tag_expression(name.object, read), property);
}

/**
 * What `id` is read as, at the authored name's position.
 *
 * @param {AST.Identifier | ESTreeJSX.JSXIdentifier} id
 * @param {ReadName} read
 * @returns {AST.Expression}
 */
function read_at(id, read) {
	return has_location(id) ? b.set_location(read(id), id, true) : read();
}

/**
 * @param {AST.Expression | null} node
 * @returns {boolean}
 */
function is_primitive(node) {
	return node?.type === 'Literal' && !('regex' in node && node.regex);
}

/**
 * The component's body with `declarations` first, after its directives.
 *
 * @param {AST.BlockStatement | AST.JSXCodeBlock} body
 * @param {AST.Statement[]} declarations
 * @returns {AST.BlockStatement}
 */
function with_setup(body, declarations) {
	const statements = /** @type {AST.Statement[]} */ (body.body);
	const first = statements.findIndex((statement) => !is_directive_statement(statement));
	const index = first === -1 ? statements.length : first;
	return /** @type {AST.BlockStatement} */ ({
		...body,
		body: [...statements.slice(0, index), ...declarations, ...statements.slice(index)],
	});
}

/**
 * @param {AST.Pattern} pattern
 * @returns {string[]}
 */
function pattern_names(pattern) {
	return unwrap_pattern(pattern).map((id) => /** @type {AST.Identifier} */ (id).name);
}

/**
 * Makes names that nothing inside `root` uses, so a generated one can't
 * capture a reference of the author's, or one an enclosing component's reads
 * were given.
 *
 * @param {AST.Node} root
 * @returns {(name: string) => string}
 */
export function unique_names(root) {
	/** @type {Set<string>} */
	const taken = new Set();
	/** @param {AST.Node} node */
	const collect = (node) => {
		if (node.type === 'Identifier' || node.type === 'JSXIdentifier') taken.add(node.name);
		for (const child of child_nodes(node)) collect(child);
	};
	collect(root);
	return (name) => {
		let result = name;
		for (let index = 1; taken.has(result); index += 1) result = `${name}_${index}`;
		taken.add(result);
		return result;
	};
}
