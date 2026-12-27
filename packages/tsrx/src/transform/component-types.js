/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { Binding, ScopeInterface } from '../../types/index' */
/** @import { ComponentTypesPlatform, ComponentWrapper } from '../../types/jsx-platform' */

import { walk } from 'zimmerframe';
import { operand_names } from '../analyze/component-rules.js';
import { is_combined_expression_position } from '../analyze/validation.js';
import { should_preserve_jsx_tooling_comment } from '../comment-utils.js';
import { parse_ordinary_module } from '../parse/parse-module.js';
import { create_scopes, ScopeRoot } from '../scope.js';
import {
	child_nodes,
	extract_identifiers,
	has_location,
	is_function_node,
	is_layout_whitespace,
	is_template_directive,
	is_tsrx_render_output_node,
	render_children,
} from '../utils/ast.js';
import * as b from '../utils/builders.js';
import { clone_ast_node, keep_directives } from './jsx/ast-builders.js';
import { covered_span } from './jsx/helpers.js';
import { is_intrinsic_tag, jsx_tag_root } from './jsx/index.js';

/** The name `renders`, `renders?` and `renders*` have as a type, by operator. */
const RENDER_TYPES = /** @type {Record<string, string>} */ ({
	renders: '__Renders',
	'renders?': '__RendersMaybe',
	'renders*': '__RendersMany',
});

/** The same for `renders T`, where `T` is a type parameter: an element's type. */
const TYPE_PARAMETER_TYPES = /** @type {Record<string, string>} */ ({
	renders: '__RendersType',
	'renders?': '__RendersTypeMaybe',
});

/** How many elements a component renders, by the operator of its clause. */
const RENDER_COUNTS = /** @type {Record<string, 'one' | 'maybe' | 'many'>} */ ({
	renders: 'one',
	'renders?': 'maybe',
	'renders*': 'many',
});

/**
 * The declarations a module's component types use.
 *
 * What an element renders is a type with a key for each component it stands
 * for: the component's own key, then the ones its clause promises, each with
 * how many of it there are. `renders Header` asks for `Header`'s key, so an
 * element of a component that `renders Header` has it too.
 *
 * What is no component's has a key for its kind: `string`, or `object` for a
 * target's own element.
 *
 * A fragment or a block of such content keeps the target's type, since code can
 * put another element in its place: `let x = <>a</>; x = <p />`. Only where a
 * render type is expected (`R`), and takes both the content and an element that
 * renders it, is it of that type instead (`__TsrxFits`). Content of type `any` fits
 * each render type, and no other type.
 *
 * What is in a fragment or a block among a component's children is checked one
 * by one. So where the children are an array, each can be an item of it
 * (`__TsrxPiece`), and the whole is checked against the array after that.
 *
 * For one that doesn't fit, `__tsrx_piece` has the constraint of `V` as its type,
 * since TypeScript falls back to that. It has `__TsrxWrong` in it, and what holds
 * the piece then has the type its place asks for, so that it isn't reported as
 * well. It is no `any`, which would hide an error in what is next to it.
 *
 * A key is a string, and no type here is an interface, so TypeScript can write
 * out the type of an element in the declaration file of another module, where
 * these names and a `unique symbol` couldn't be used (TS4023, TS4058).
 *
 * @param {ComponentTypesPlatform} platform
 */
const helper_source = ({
	element,
	node,
	list = 'ReadonlyArray',
	binding,
	context = 'never',
	ref,
}) => `
type __TsrxElement = ${element};
type __TsrxNode = ${node};
type __TsrxOnlyJsx = { readonly 'Render a component as JSX, not with a call': never };
type __TsrxCount = 'one' | 'maybe' | 'many';
type __TsrxOther<K extends string> = { readonly names: { readonly any: true } & { readonly [P in K]?: never } };
type __TsrxOtherThan<K extends string> = 'svg' | undefined | __TsrxOther<K> | { readonly __tsrx: __TsrxOther<K> } | { readonly type: { readonly __tsrx: __TsrxOther<K> } } | { readonly _result: { readonly __tsrx: __TsrxOther<K> } };
type __TsrxPlain<K extends string> = { readonly key: K; readonly renders: readonly ['one', undefined]; readonly through: undefined; readonly names: { readonly any: true } & { readonly [P in K]: 'one' } };
type __TsrxComponent<K extends string, N extends __TsrxCount = 'one', R extends __TsrxOtherThan<K> = undefined, T = undefined> = {
	readonly key: K;
	readonly renders: readonly [N, R];
	readonly through: T;
	readonly names: { readonly any: true } & { readonly [P in K]: N } & ([R] extends [undefined] ? unknown : __TsrxKeys<R, N, K>);
};
type __TsrxIsAny<T> = 0 extends 1 & T ? true : false;
type __TsrxMost<A, B> = A extends unknown ? 'many' extends A | B ? 'many' : 'maybe' extends A | B ? 'maybe' : 'one' : never;
type __TsrxCounted<R, N> = R extends unknown ? { readonly [K in keyof R]: __TsrxMost<R[K], N> } : never;
type __TsrxKeys<C, N, S = never> = __TsrxIsAny<C> extends true ? any
	: C extends 'svg' ? { readonly svg: N }
	: C extends { readonly key: infer K extends string; readonly renders: readonly [infer M, infer R] }
		? K extends S ? unknown
			: { readonly [P in K]: N } & ([R] extends [undefined] ? unknown : __TsrxKeys<R, __TsrxMost<N, M>, S | K>)
	: C extends { readonly __tsrx: infer T extends __TsrxInfo } ? __TsrxKeys<T, N, S>
	: C extends { readonly type: infer T extends __TsrxBranded } ? __TsrxKeys<T, N, S>
	: C extends { readonly _result: infer T extends __TsrxBranded } ? __TsrxKeys<T, N, S>
	: never;
type __TsrxInfo = { readonly key: string; readonly renders: unknown };
type __TsrxBranded = { readonly __tsrx: __TsrxInfo };
type __TsrxInfoOf<C> = C extends { readonly __tsrx: infer I extends __TsrxInfo } ? I : C;
type __TsrxRenderable = 'svg' | __TsrxInfo | __TsrxBranded | { readonly type: __TsrxBranded } | { readonly _result: __TsrxBranded };
type __Rendered<C> = { readonly __tsrx_rendered: __TsrxKeys<C, 'one'> };
type __RenderedNothing = { readonly __tsrx_nothing: true };
type __Renders<C extends __TsrxRenderable> = __TsrxElement & { readonly __tsrx_rendered: __TsrxKeys<C, 'one'> };
type __RendersMaybe<C extends __TsrxRenderable, U = undefined> = (__TsrxElement & ({ readonly __tsrx_rendered: __TsrxKeys<C, 'one' | 'maybe'> } | __RenderedNothing)) | null | U | false;
type __RendersMany<C extends __TsrxRenderable, U = undefined> = (__TsrxElement & ({ readonly __tsrx_rendered: __TsrxKeys<C, __TsrxCount> } | __RenderedNothing)) | null | U | false | ${list}<__RendersMany<C>>;
type __TsrxOf<T, N, S = never> = T extends null | undefined | false | __RenderedNothing ? never
	: T extends { readonly __tsrx_rendered: infer R } ? __TsrxCounted<R, N>
	: T extends readonly (infer I)[] ? (<G>() => G extends T ? 1 : 2) extends S ? never : __TsrxOf<I, 'many', S | (<G>() => G extends T ? 1 : 2)>
	: { readonly [K in __TsrxKind<T>]: N };
type __TsrxKind<T> = T extends string ? 'string' : T extends number ? 'number' : T extends bigint ? 'bigint' : T extends boolean ? 'boolean' : 'object';
type __TsrxLeast<T> = Extract<T, null | undefined | false> extends never ? 'one' : 'maybe';
type __TsrxThrough<T> = [__TsrxOf<T, 'one'>] extends [never] ? __RenderedNothing : { readonly __tsrx_rendered: __TsrxOf<T, __TsrxLeast<T>> };
type __TsrxNotComponent<N> = N extends unknown ? object extends N ? N & { readonly __tsrx?: never } : N : never;
type __TsrxContent = __TsrxNotComponent<__TsrxNode> | void;
type __TsrxEach<T> = T extends unknown ? __TsrxThrough<T> : never;
type __RendersType<T extends __TsrxContent> = T | (__TsrxElement & (__TsrxThrough<T> | __TsrxEach<T>));
type __RendersTypeMaybe<T extends __TsrxContent> = T | (__TsrxElement & (__TsrxThrough<T> | __TsrxEach<T> | __TsrxThrough<T | null> | __RenderedNothing)) | null | undefined | false;
type __TsrxHas<T, W, D extends 0[] = []> = __TsrxIsAny<T> extends true ? false
	: T extends W ? true
	: T extends readonly (infer I)[] ? D['length'] extends 10 ? false : __TsrxHas<I, W, [...D, 0]> : false;
type __TsrxTyped<T> = true extends __TsrxHas<T, { readonly __tsrx_rendered: unknown } | __RenderedNothing> ? true : false;
type __TsrxWrong = { readonly __tsrx_wrong: true };
type __TsrxUnlessWrong<K, R, T> = true extends __TsrxHas<K, __TsrxWrong> ? unknown extends R ? any : R : T;
type __TsrxPiece<T> = __TsrxTyped<T> extends true ? T | (T extends readonly (infer I)[] ? I : never) : unknown;
type __TsrxSlot<C> = __TsrxIsAny<C> extends true ? unknown
	: C extends (props: infer P extends { readonly children?: unknown }, ...rest: never[]) => unknown
		? __TsrxPiece<P['children']>
	: C extends abstract new (...args: never) => { readonly $props: { readonly 'v-slots'?: infer P } }
		? __TsrxPiece<P>
	: unknown;
type __TsrxContext = ${context};
${ref ? `type __TsrxRefProp<T extends ${ref}> = T;` : ''}
declare const __tsrx_value: __TsrxElement;
declare const __tsrx_on: boolean;
declare function __tsrx_element<const C, E>(component: C, element: E):
	__TsrxIsAny<C> extends true ? __TsrxElement & { readonly __tsrx_rendered: any } : [__TsrxKeys<C, 'one'>] extends [never] ? E : __TsrxElement & (C extends { readonly __tsrx: { readonly through: 'maybe' } } ? __RenderedNothing & __Rendered<${binding ? '__TsrxInfoOf<C>' : 'C'}> : __Rendered<${binding ? '__TsrxInfoOf<C>' : 'C'}>);
declare function __tsrx_through<const C, E, const K>(component: C, element: E, children: K):
	__TsrxIsAny<C> extends true ? __TsrxElement & { readonly __tsrx_rendered: any }
	: C extends { readonly __tsrx: { readonly through: infer T extends __TsrxCount } } ? __TsrxElement & __TsrxThrough<T extends 'one' ? K : K | null> & __Rendered<${binding ? '__TsrxInfoOf<C>' : 'C'}>
	: C extends __TsrxContext ? __TsrxTyped<K> extends true ? __TsrxElement & __TsrxThrough<K> : E
	: [__TsrxKeys<C, 'one'>] extends [never] ? E : __TsrxElement & __Rendered<${binding ? '__TsrxInfoOf<C>' : 'C'}>;
type __TsrxFits<E, K, R> = [E] extends [R] ? E
	: __TsrxIsAny<K> extends true ? __TsrxTyped<R> extends true ? R : E
	: [(K extends readonly (infer I)[] ? I[] : K) | (__TsrxElement & __TsrxThrough<K>)] extends [R] ? R : E;
declare function __tsrx_fragment<E, const K, R>(element: E, children: K): __TsrxUnlessWrong<K, R, __TsrxTyped<K> extends true ? __TsrxElement & __TsrxThrough<K> : __TsrxFits<E, K, R>>;
declare function __tsrx_content<const K>(children: K): __TsrxUnlessWrong<K, __TsrxWrong, __TsrxTyped<K> extends true ? __TsrxElement & __TsrxThrough<K> : K>;
declare function __tsrx_result<const T>(value: T): T extends (...args: never) => infer R ? R : T;
type __TsrxChildren<N> = __TsrxElement & { readonly __tsrx_rendered: { readonly children: N } };
type __TsrxClause<T extends __TsrxContent> = T;
type __TsrxPasses<T> = T | __TsrxChildren<'one'> | (__TsrxElement & __TsrxThrough<T>);
type __TsrxPassesMaybe<T> = T | __TsrxChildren<'one' | 'maybe'> | (__TsrxElement & (__TsrxThrough<T> | __RenderedNothing)) | null | undefined | false;
declare function __tsrx_provider<const C>(context: C): C extends __TsrxContext ? C : C extends { readonly Provider: infer P } ? P : unknown;
declare function __tsrx_wrapped<const C, E>(component: C, wrapped: E): C extends __TsrxBranded ? E & Pick<C, '__tsrx'> : E;
declare function __tsrx_children<R>(outline: (children: __TsrxChildren<'one'>) => R): R;
declare function __tsrx_optional_children<R>(outline: (children: __TsrxChildren<'one'> | undefined) => R): R;
declare function __tsrx_returned(element: unknown, rendered: unknown): any;
declare function __tsrx_block<E, const K, R>(element: E, rendered: K): __TsrxUnlessWrong<K, R, __TsrxTyped<K> extends true ? K : __TsrxFits<E, K, R>>;
declare function __tsrx_slot<const C>(component: C): __TsrxSlot<C>;
declare function __tsrx_leaf<S, const V extends S>(slot: S, value: { readonly [name: string]: V }): V;
declare function __tsrx_piece<S, const V extends S | __TsrxWrong>(slot: S, value: { readonly [name: string]: [__TsrxWrong] extends [V] ? NoInfer<S> : V }): V;
declare function __tsrx_fitting<S, const V extends S | __TsrxWrong>(slot: S, value: [__TsrxWrong] extends [V] ? unknown : V): V;
declare function __tsrx_checked<E>(check: unknown, element: E): E;
declare function __tsrx_each<T, R>(items: Iterable<T> | ArrayLike<T> | null | undefined | false, render: (item: T, index: number) => R): readonly R[];
${
	binding
		? `type __TsrxSlots<P> = P extends { children: infer C } ? Omit<P, 'children'> & ({ 'v-slots': C, children?: undefined } | { 'v-slots'?: C, children: C })
	: P extends { children?: infer C } ? 'children' extends keyof P ? Omit<P, 'children'> & { 'v-slots'?: C, children?: C } : P
	: P;
type __TsrxBinding<P extends Record<string, any>, I> = ${binding}<P> & { readonly __tsrx: I };
type __TsrxProps<Checked, P> = P;
declare function __tsrx_component(setup: unknown): any;`
		: ''
}
`;

/**
 * Each target's helper declarations by name, each with the names it uses.
 *
 * @type {Map<string, Map<string, { text: string, uses: string[] }>>}
 */
const target_helpers = new Map();

/**
 * TypeScript's own types, by a name that a type of the module's can't shadow.
 *
 * @param {string} source
 */
function with_globals(source) {
	return source.replace(
		/(?<![\w.])(?:Array|ArrayLike|Exclude|Extract|InstanceType|Iterable|NoInfer|Omit|Pick|ReadonlyArray|Record)(?=<)/g,
		'globalThis.$&',
	);
}

const HELPER_NAME = /\b__(?:[Tt]srx_?|Render)\w+/g;

/**
 * The declarations `names` need, in the order `helper_source` has them. They are
 * text, which `Program` prints at the end of the module: as nodes, every pass
 * after this one would walk all of them again for each module.
 *
 * @param {ComponentTypesPlatform} platform
 * @param {Set<string>} names
 */
function helper_declarations(platform, names) {
	const key = `${platform.element}\n${platform.node}`;
	let helpers = target_helpers.get(key);
	if (!helpers) {
		helpers = new Map();
		for (const text of with_globals(helper_source(platform)).split(/^(?=type |declare )/m)) {
			const [name, ...uses] = text.match(HELPER_NAME) ?? [];
			if (name) helpers.set(name, { text: text.trim(), uses });
		}
		target_helpers.set(key, helpers);
	}
	const needed = new Set(names);
	for (const name of needed) for (const use of helpers.get(name)?.uses ?? []) needed.add(use);
	return [...helpers].flatMap(([name, { text }]) => (needed.has(name) ? [text] : [])).join('\n');
}

/**
 * What replaces a `renders` type in the type-only output: one of the helper
 * types, which names a component's value (`typeof Header`), or a type parameter.
 *
 * @param {AST.TSTypeOperator} type
 * @param {Set<string>} type_parameters the names of those in scope
 * @param {boolean} is_clause whether it is a component's clause, where a `T` has
 * `declare` pass the children's type along
 * @returns {AST.TypeNode}
 */
export function lower_render_type(type, type_parameters, is_clause) {
	const takes_type = !is_clause && operand_names(type).some((name) => type_parameters.has(name));
	const name = b.id((takes_type ? TYPE_PARAMETER_TYPES : RENDER_TYPES)[type.operator]);
	const operand = operand_type(/** @type {AST.TypeNode} */ (type.typeAnnotation), type_parameters);
	const reference = b.ts_type_reference(name, b.ts_type_parameter_instantiation([operand]));
	if (has_location(type)) b.set_location(reference, type);
	return reference;
}

/**
 * @param {AST.TypeNode} type
 * @param {Set<string>} type_parameters
 * @returns {AST.TypeNode}
 */
function operand_type(type, type_parameters) {
	switch (type.type) {
		case 'TSParenthesizedType':
			return operand_type(/** @type {any} */ (type).typeAnnotation, type_parameters);
		case 'TSUnionType':
			return b.ts_union_type(
				/** @type {any} */ (type).types.map((/** @type {AST.TypeNode} */ member) =>
					operand_type(member, type_parameters),
				),
			);
		case 'TSTypeReference': {
			const { typeName } = /** @type {AST.TSTypeReference} */ (type);
			if (typeName.type === 'Identifier' && type_parameters.has(typeName.name)) return type;
			const query = b.ts_type_query(/** @type {any} */ (typeName), null, /** @type {any} */ (type));
			query.metadata = { ...query.metadata, path: [], maps_errors: true };
			return query;
		}
		default:
			return type;
	}
}

/**
 * A `const` component's type has no name of its own, so an error would write it
 * out. Its info has one, so a render type names that instead.
 *
 * @param {any} operand
 * @returns {AST.TypeNode}
 */
function named_operand(operand) {
	if (operand.type === 'TSUnionType') {
		return b.ts_union_type(operand.types.map(named_operand));
	}
	if (operand.type !== 'TSTypeQuery') return operand;
	if (!has_location(operand)) {
		return b.ts_type_reference(b.id('__TsrxInfoOf'), b.ts_type_parameter_instantiation([operand]));
	}
	const named = b.ts_type_reference(
		/** @type {any} */ (anchor('__TsrxInfoOf', operand)),
		b.ts_type_parameter_instantiation([operand]),
	);
	b.set_location(named, operand);
	named.metadata = { ...named.metadata, path: [], maps_ends: '__TsrxInfoOf' };
	return named;
}

/**
 * @param {any} param
 * @returns {string}
 */
function type_parameter_name({ name }) {
	return typeof name === 'string' ? name : name.name;
}

/**
 * The type parameters of a declaration that `type` uses, itself or through the
 * constraint or default of another.
 *
 * @param {AST.Node} type
 * @param {any} declaration
 * @returns {any[]}
 */
function used_type_parameters(type, declaration) {
	const params = new Set(declaration?.params);
	const used = new Set();
	/** @param {any} node */
	const visit = (node) => {
		if (node.type === 'Identifier') {
			for (const param of params) {
				if (type_parameter_name(param) !== node.name || used.has(param)) continue;
				used.add(param);
				visit(param);
			}
		}
		child_nodes(node).forEach(visit);
	};
	visit(type);
	return [...params].filter((param) => used.has(param));
}

/**
 * A copy of the props' type for outside the function. A `typeof label` there
 * can't read the prop `label`, which is an error only that copy has.
 *
 * @param {AST.TypeNode} type
 * @param {AST.Pattern} props
 * @returns {AST.TypeNode}
 */
function outside_function(type, props) {
	const names = new Set(extract_identifiers(props).map(({ name }) => name));
	return /** @type {AST.TypeNode} */ (
		walk(/** @type {AST.Node} */ (clone_ast_node(type)), null, {
			TSTypeQuery(node, { next }) {
				/** @type {any} */
				let root = node.exprName;
				while (root.type === 'TSQualifiedName') root = root.left;
				if (!names.has(root.name)) return next();
				return { ...node, metadata: { ...node.metadata, path: [], checked: true } };
			},
		})
	);
}

/**
 * The type parameters in scope at the end of `path`: a declaration's, the key of
 * a mapped type, and what `infer` declares, which only the condition's true
 * branch can use.
 *
 * @param {AST.Node[]} path
 */
export function type_parameter_names(path) {
	/** @type {Set<string>} */
	const names = new Set();
	/** @param {any} param */
	const add = (param) => names.add(type_parameter_name(param));
	path.forEach((/** @type {any} */ node, i) => {
		node.typeParameters?.params.forEach(add);
		if (node.type === 'TSMappedType') add(node.typeParameter);
		if (node.type === 'TSConditionalType' && node.trueType === path[i + 1]) {
			inferred_type_parameters(node.extendsType).forEach(add);
		}
	});
	return names;
}

/**
 * The type parameters that `infer` declares for the condition that tests `type`.
 * One after the `extends` of a condition inside it is that condition's.
 *
 * @param {any} type
 * @returns {any[]}
 */
function inferred_type_parameters(type) {
	const inferred = child_nodes(
		type,
		type.type === 'TSConditionalType' ? 'extendsType' : undefined,
	).flatMap(inferred_type_parameters);
	return type.type === 'TSInferType' ? [type.typeParameter, ...inferred] : inferred;
}

/**
 * Adds what a type checker needs to check components and `renders` types to the
 * type-only output: each component's own type, and what each element renders.
 *
 * An element's type is the target's one `JSX.Element`, whatever its component.
 * So an element that can meet a render type is passed through a helper that
 * adds what it renders:
 *
 * ```
 * <Page header={<Header />} />
 * <Page header={__tsrx_element(Header, <Header />)} />
 * ```
 *
 * A directive block or a fragment gets a second argument, an outline of the
 * elements in it, since a target's own output can lose which ones they are
 * (`<Show>`, `<Suspense>`). The helper gives the type of the outline only when
 * a component in it takes part in render types, or where one is expected, and
 * the element's own type otherwise, so other modules check as they did.
 *
 * The added code has no mappings, except for the names an error should land on.
 * An error in the outline is on another line than its element, where a
 * `@ts-expect-error` comment over the element doesn't reach. So the outline
 * leaves out the check of such an element, which then goes next to it.
 *
 * Copy-on-write: a module with nothing to add is returned as it is.
 *
 * @param {AST.Program} ast
 * @param {ComponentTypesPlatform} platform
 * @param {string} module_id what tells the module's components from another's
 * @param {Set<number>} [covered_lines] the source lines a directive covers
 * @returns {AST.Program}
 */
export function add_component_types(ast, platform, module_id, covered_lines = new Set()) {
	if (platform.binding) ast = name_operands(ast);
	const { scopes } = create_scopes(
		ast,
		new ScopeRoot(),
		null,
		/** @type {any} */ ({ collect: true, errors: [], comments: [] }),
	);
	const types = new ComponentTypes(scopes, platform, module_id, covered_lines);
	const result = /** @type {AST.Program} */ (types.add(ast));
	let declarations = helper_declarations(platform, helper_names(result));
	if (!declarations) return result;
	// Without one, TypeScript 5.9 can take the file for a script, and crashes on
	// the imports in the helpers.
	if (!result.body.some(({ type }) => /Import|Export/.test(type))) declarations += '\nexport {};';
	return { ...result, metadata: { ...result.metadata, declarations } };
}

/**
 * Whether a place in a module can ask for a render type: the module writes one,
 * or it imports something, which can have one.
 *
 * @param {AST.Node} node
 * @returns {boolean}
 */
function can_expect_render_type(node) {
	return (
		/^(?:TS)?Import/.test(node.type) ||
		(node.type === 'Identifier' && node.name.startsWith('__Render')) ||
		child_nodes(node).some(can_expect_render_type)
	);
}

/**
 * @param {AST.Node} node
 * @param {Set<string>} [names]
 */
function helper_names(node, names = new Set()) {
	if (node.type === 'Identifier' && node.name.startsWith('__')) names.add(node.name);
	const component_type = /** @type {any} */ (node.metadata)?.component_type;
	if (component_type) helper_names(component_type, names.add('__tsrx_component'));
	for (const child of child_nodes(node)) helper_names(child, names);
	return names;
}

/**
 * @param {AST.Program} ast
 * @returns {AST.Program}
 */
function name_operands(ast) {
	return /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (ast), null, {
			TSTypeReference(node, { next }) {
				const type = /** @type {any} */ (next() ?? node);
				if (!Object.values(RENDER_TYPES).includes(type.typeName.name)) return type;
				const [operand, ...rest] = type.typeArguments.params;
				return {
					...type,
					typeArguments: b.ts_type_parameter_instantiation([named_operand(operand), ...rest]),
				};
			},
		})
	);
}

/** @param {string} source */
function parse_statements(source) {
	return /** @type {AST.Statement[]} */ (
		clone_ast_node(parse_ordinary_module(source, 'component-types.ts').body, false)
	);
}

/**
 * Marks generated code that an error can't be reported in: an error there would
 * repeat one in the code it was copied from.
 *
 * @template {AST.Node} T
 * @param {T} node
 * @returns {T}
 */
function unchecked(node) {
	node.metadata = { ...node.metadata, path: [], unchecked: true };
	return node;
}

/**
 * A generated name an error can land on: it maps to `source` for diagnostics
 * only.
 *
 * @param {string} name
 * @param {AST.Node | { start: number, end: number, loc: AST.SourceLocation }} source
 * @param {number} [length]
 */
function anchor(name, source, length) {
	const { start, end, loc } = /** @type {AST.NodeWithLocation} */ (source);
	const id = b.id(name);
	if (!loc) return id;
	id.loc = { start: loc.start, end: loc.start };
	id.start = start;
	id.end = start + (length ?? end - start);
	id.metadata = {
		path: [],
		verify_only: true,
		source_name: ' '.repeat(length ?? end - start),
		source_length: length ?? end - start,
	};
	return id;
}

/**
 * Give a new node the span of the authored code that an error on it lands on (see
 * `covered_span` in `helpers.js`).
 *
 * @param {any} node
 * @param {any} source
 */
function covering(node, { start, end }) {
	node.metadata = { path: [], ...node.metadata, covers: { start, end } };
	return node;
}

/**
 * The outline of what a node renders: an expression with its type, the names
 * the expression reads, and whether it reads a value and not only components.
 *
 * @typedef {{ expression: AST.Expression, names: Set<string>, reads: boolean }} Outline
 */

class ComponentTypes {
	/**
	 * @param {Map<AST.Node, ScopeInterface>} scopes
	 * @param {ComponentTypesPlatform} platform
	 * @param {string} module_id
	 * @param {Set<number>} covered_lines
	 */
	constructor(scopes, platform, module_id, covered_lines) {
		this.module_id = module_id;
		this.covered_lines = covered_lines;
		/**
		 * The checks an outline leaves out, by where their nodes start.
		 * @type {Map<number, AST.Expression>}
		 */
		this.checks = new Map();
		this.expects_render_types = false;
		this.scopes = scopes;
		this.platform = platform;
	}

	/** @param {AST.Program} ast */
	add(ast) {
		const names = new Map();
		const self = this;
		this.expects_render_types = can_expect_render_type(ast);

		/**
		 * @param {AST.Node} node
		 * @param {any} context
		 */
		const visit_list = (node, { next, path }) => {
			const visited = next() ?? node;
			const key = 'body' in node && Array.isArray(node.body) ? 'body' : null;
			if (!key) return visited;
			/** @type {AST.Node[] | null} */
			let body = null;
			const list = /** @type {AST.Node[]} */ (/** @type {any} */ (visited).body);
			for (let i = 0; i < list.length; i++) {
				const statement = /** @type {any} */ (list[i]);
				const fn = statement.type.startsWith('Export') ? statement.declaration : statement;
				if (fn?.type !== 'FunctionDeclaration' || !fn.metadata?.component) {
					body?.push(statement);
					continue;
				}
				body ??= list.slice(0, i);
				body.push(...self.declare(statement, fn, path.length === 0, names));
			}
			return body ? { ...visited, body } : visited;
		};

		return /** @type {AST.Program} */ (
			walk(
				/** @type {AST.Node} */ (ast),
				{ scope: /** @type {any} */ (this.scopes.get(ast)) },
				{
					_(node, { state, next }) {
						const scope = self.scopes.get(node);
						next(scope ? { scope } : state);
					},
					Program: visit_list,
					BlockStatement: visit_list,
					JSXCodeBlock(node, context) {
						const visited = visit_list(node, context);
						const fn = /** @type {any} */ (context.path.at(-1));
						if (!fn?.metadata?.component || fn.body !== node || !node.render) return visited;
						let render = visited.render;
						if (passes_children(fn)) {
							render = self.children_returned(node.render, render, context.state.scope, fn);
						} else if (returns_checked(fn)) {
							const slot = /** @type {AST.Expression} */ (clause_slot(fn));
							render = leaf(
								'__tsrx_leaf',
								slot,
								node.render,
								self.wrap(node.render, render, context.state.scope, slot),
							);
						}
						if (allows_undefined(fn)) render = self.defined(render);
						if (render === visited.render) return visited;
						render = keep_directives(render, node.render);
						return { ...visited, render: b.jsx_expression_container(render) };
					},
					ReturnStatement(node, { next, path }) {
						const visited = /** @type {AST.ReturnStatement} */ (next() ?? node);
						const fn = path.findLast(is_function_node);
						if (!visited.argument || !allows_undefined(fn)) return visited;
						const argument = self.defined(visited.argument);
						return argument === visited.argument ? visited : { ...visited, argument };
					},
					CallExpression: (node, context) => self.call(node, context),
					JSXElement: (node, context) => self.element(node, context),
					JSXFragment: (node, context) => self.element(node, context),
					JSXIfExpression: (node, context) => self.element(node, context),
					JSXForExpression: (node, context) => self.element(node, context),
					JSXSwitchExpression: (node, context) => self.element(node, context),
					JSXTryExpression: (node, context) => self.element(node, context),
				},
			)
		);
	}

	/**
	 * A returned value that can be `undefined`, asserted not to be. A component's
	 * return type leaves `undefined` out, so that TypeScript reports a path that
	 * returns nothing (TS2355, TS2366), but a component can return a value of the
	 * target's own node type, which has it.
	 *
	 * @param {any} value
	 * @returns {any}
	 */
	defined(value) {
		switch (value.type) {
			case 'ParenthesizedExpression': {
				const expression = this.defined(value.expression);
				return expression === value.expression ? value : { ...value, expression };
			}
			case 'ConditionalExpression': {
				const consequent = this.defined(value.consequent);
				const alternate = this.defined(value.alternate);
				if (consequent === value.consequent && alternate === value.alternate) return value;
				return { ...value, consequent, alternate };
			}
			case 'Literal':
			case 'TemplateLiteral':
				return value;
			case 'JSXElement':
			case 'JSXFragment':
			// A block's output is an element too.
			case 'JSXCodeBlock':
			case 'JSXIfExpression':
			case 'JSXForExpression':
			case 'JSXSwitchExpression':
			case 'JSXTryExpression':
				if (!this.platform.undefined_elements) return value;
		}
		const asserted = { type: 'TSNonNullExpression', expression: b.parenthesized(value) };
		return keep_directives(covering(asserted, covered_span(value) ?? value), value);
	}

	/**
	 * A component's declaration, with its type beside it.
	 *
	 * @param {any} statement the function, or its export
	 * @param {any} fn
	 * @param {boolean} top_level
	 * @param {Map<string, number>} names
	 */
	declare(statement, fn, top_level, names) {
		const { platform } = this;
		const name = fn.id.name;
		const count = names.get(name) ?? 0;
		names.set(name, count + 1);
		const key = JSON.stringify(`${this.module_id}#${name}${count ? `:${count + 1}` : ''}`);
		const clause = /** @type {any} */ (fn.returnType?.typeAnnotation);
		const [operator] = clause
			? (Object.entries(RENDER_TYPES).find(([, type]) => type === clause.typeName.name) ?? [])
			: [];
		const authored_operand = clause?.typeArguments.params[0];
		const through =
			authored_operand?.type === 'TSTypeReference' &&
			authored_operand.typeName.name !== '__TsrxInfoOf';
		const operand = through ? content_operand(authored_operand) : authored_operand;
		const args = through
			? `'one', undefined, '${children_param(fn).optional || operator === 'renders?' ? 'maybe' : 'one'}'`
			: operator
				? `'${RENDER_COUNTS[operator]}', __Operand`
				: '';
		const info = args ? `__TsrxComponent<${key}, ${args}>` : `__TsrxPlain<${key}>`;
		const fill = (
			/** @type {AST.Statement[]} */ nodes,
			/** @type {any} */ type_parameters = null,
		) =>
			nodes.map((node) =>
				unchecked(
					/** @type {AST.Statement} */ (
						walk(/** @type {AST.Node} */ (node), null, {
							TSTypeReference: (/** @type {any} */ reference, /** @type {any} */ { next }) =>
								reference.typeName.name === '__Operand' ? clause_operand(operand) : next(),
							TSConstructorType: (/** @type {any} */ type, /** @type {any} */ { next }) => ({
								...(next() ?? type),
								typeParameters: clone_ast_node(type_parameters, false),
							}),
							// The parser leaves `kind` out after `export declare`.
							TSModuleDeclaration: (/** @type {any} */ module, /** @type {any} */ { next }) => ({
								...(next() ?? module),
								kind: 'namespace',
								declare: true,
							}),
						})
					),
				),
			);

		// A missing return is reported on the component's name. Where none can be, the
		// return type maps to nothing: a directive above the component would cover the
		// lines of its props too, up to that type.
		const return_name = (/** @type {string} */ type) =>
			can_end(fn) ? anchor(type, fn.id) : b.id(type);
		const authored = platform.ref ? fn.params.map(checked_ref) : fn.params;
		const typed = {
			...fn,
			params: platform.binding ? authored : [this_param(), ...authored],
			returnType: b.ts_type_annotation(
				through
					? operator === 'renders'
						? operand
						: covering(
								b.ts_union_type([
									operand,
									b.ts_keyword_type('null'),
									b.ts_literal_type(b.literal(false)),
								]),
								operand,
							)
					: !clause
						? b.ts_type_reference(/** @type {any} */ (return_name('__TsrxNode')))
						: covering(
								{
									...clause,
									typeName: return_name(clause.typeName.name),
									typeArguments: b.ts_type_parameter_instantiation(
										operator === 'renders' ? [operand] : [operand, b.ts_keyword_type('never')],
									),
								},
								fn.id,
							),
			),
		};
		if (platform.binding) {
			const [props] = fn.params;
			// The function passes these to the props' type, which uses them. One that
			// nothing uses is left out, so that TypeScript reports it (TS6133).
			const type_parameters = props
				? used_type_parameters(props.typeAnnotation, fn.typeParameters)
				: [];
			const type_names = type_parameters.map(type_parameter_name);
			const props_type = props
				? `__${name}Props${type_names.length > 0 ? `<${type_names.join()}>` : ''}`
				: '{}';
			const { children, rest } = component_props(fn);
			const { optional } = children_param(fn);
			const slots = children
				? `Omit<${props_type}, 'children'> & (${
						optional
							? `{ 'v-slots'?: ${props_type}['children'], children?: ${props_type}['children'] }`
							: `{ 'v-slots': ${props_type}['children'], children?: undefined } | { 'v-slots'?: ${props_type}['children'], children: ${props_type}['children'] }`
					})`
				: rest
					? `__TsrxSlots<${props_type}>`
					: props_type;
			const [type] = fill(
				parse_statements(
					with_globals(
						fn.typeParameters
							? `type C = (new <T>() => InstanceType<${platform.binding}<${slots}>>) & { readonly __tsrx: ${info} };`
							: `type C = __TsrxBinding<${slots}, ${info}>;`,
					),
				),
				fn.typeParameters,
			);
			typed.metadata = {
				...typed.metadata,
				component_type: unchecked(/** @type {any} */ (type).typeAnnotation),
			};
			const declaration = statement === fn ? typed : { ...statement, declaration: typed };
			if (!props) return [declaration];
			const props_annotation = props.typeAnnotation.typeAnnotation;
			const [alias] = parse_statements(`type __${name}Props = {};`);
			const reference = b.ts_type_reference(
				b.id(`__${name}Props`),
				type_names.length > 0
					? b.ts_type_parameter_instantiation(
							type_names.map((type_name) => b.ts_type_reference(b.id(type_name))),
						)
					: undefined,
			);
			// The function reports the errors in the props' type, so that a directive
			// above the component covers them with the rest of its line.
			const checked = b.ts_type_reference(
				b.id('__TsrxProps'),
				b.ts_type_parameter_instantiation([props_annotation, unchecked(reference)]),
			);
			typed.params = [{ ...props, typeAnnotation: b.ts_type_annotation(checked) }];
			return [
				declaration,
				// The names in this one are what the editor finds from an element. It
				// comes last, since an error on a whole type maps to its first copy.
				unchecked({
					...alias,
					// A type alias can't have a `const` type parameter (TS1277).
					typeParameters:
						type_parameters.length > 0
							? {
									...clone_ast_node(fn.typeParameters, false),
									params: type_parameters.map((param) => ({
										...clone_ast_node(param, false),
										const: false,
									})),
								}
							: undefined,
					typeAnnotation: /** @type {any} */ (outside_function(props_annotation, props)),
				}),
			];
		}
		if (!top_level) {
			return [
				statement === fn ? typed : { ...statement, declaration: typed },
				...fill(parse_statements(`${name}.__tsrx = null! as ${info};`)),
			];
		}
		const exported = statement.type === 'ExportNamedDeclaration';
		const namespace = fill(
			parse_statements(
				`${exported ? 'export ' : ''}declare namespace ${name} { const __tsrx: ${info}; }`,
			),
		);
		if (statement.type === 'ExportDefaultDeclaration') {
			return [typed, ...namespace, b.export_default(b.id(name))];
		}
		return [statement === fn ? typed : { ...statement, declaration: typed }, ...namespace];
	}

	/**
	 * A call such as Hono's `memo(Header)`, whose type there doesn't say which
	 * component it was given.
	 *
	 * @param {any} node
	 * @param {any} context
	 */
	call(node, { next, state }) {
		const visited = next() ?? node;
		const [component] = node.arguments;
		if (component?.type !== 'Identifier') return visited;
		const imported = this.imported(node.callee, state.scope);
		if (!imported || !this.platform.keeps_component?.[imported.source]?.includes(imported.name))
			return visited;
		const binding = state.scope.get(component.name);
		if (!binding || !component_binding(binding)) return visited;
		return b.call(this.callee('__tsrx_wrapped', node), unchecked(b.id(component.name)), visited);
	}

	/**
	 * What an identifier, or a member of a namespace, is imported as.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @returns {{ source: string, name: string } | null}
	 */
	imported(node, scope) {
		const member = node.type === 'MemberExpression' || node.type === 'JSXMemberExpression';
		const root = member ? node.object : node;
		if (root.type !== 'Identifier' && root.type !== 'JSXIdentifier') return null;
		const binding = scope.get(root.name);
		if (binding?.declaration_kind !== 'import') return null;
		const { source, specifiers } = /** @type {any} */ (binding.initial);
		const specifier = specifiers.find((/** @type {any} */ { local }) => local.name === root.name);
		const name = member ? node.property : specifier?.imported;
		if (!name || (member && specifier?.imported)) return null;
		return { source: source.value, name: name.name ?? name.value };
	}

	/**
	 * @param {any} node
	 * @param {any} context
	 */
	element(node, { next, path, state }) {
		let visited = next() ?? node;
		if (node.type === 'JSXElement' && !is_host(node)) {
			visited = this.children(node, visited, state.scope);
		}
		if (!is_value_position(node, path)) return visited;
		if (!wants_type(node, path, state.scope)) return visited;
		const fn = returning_function(path);
		return keep_directives(
			passes_children(fn)
				? this.children_returned(node, visited, state.scope, fn)
				: this.wrap(node, visited, state.scope, clause_slot(fn), path.at(-1)),
			node,
		);
	}

	/**
	 * @param {any} node
	 * @param {any} visited
	 * @param {ScopeInterface} scope
	 */
	children(node, visited, scope) {
		if (!this.takes_part(node, scope)) {
			// A function in this module can have a `renders` type in its props.
			const root = jsx_tag_root(node.openingElement.name);
			const known = root && scope.get(root.name);
			if (!known || !node.children.some((/** @type {any} */ c) => this.can_fit(c, scope)))
				return visited;
		}
		const slot = b.call('__tsrx_slot', tag_expression(node.openingElement.name));
		/** @type {AST.Node[] | null} */
		let children = null;
		for (const [i, child] of node.children.entries()) {
			if (!is_tsrx_render_output_node(child) || child.type === 'JSXStyleElement') continue;
			const wrapped = this.wrap(child, visited.children[i], scope, slot);
			// The braces also place an error on the whole of a plain element.
			if (wrapped === visited.children[i] && !(child.type === 'JSXElement' && is_host(child)))
				continue;
			children ??= [...visited.children];
			children[i] = b.jsx_expression_container(wrapped);
			b.set_location(children[i], /** @type {AST.NodeWithLocation} */ (child));
			children[i].metadata = { path: [], wraps_child: true };
		}
		if (!children) return visited;
		return this.move_comments({ ...visited, children });
	}

	/**
	 * TypeScript counts the children after a `{/* comment *\/}` wrong, and would
	 * report an error on the one before. So a comment it reads, such as
	 * `@ts-expect-error`, goes at the end of what comes before it instead, where
	 * it still covers the next line. The others aren't needed.
	 *
	 * @param {any} element
	 */
	move_comments(element) {
		let { openingElement } = element;
		/** @type {any[]} */
		const children = [];
		/** The place in `children` of the child before, or -1 for the opening tag. */
		let before = -1;
		for (const child of element.children) {
			if (child.expression?.type !== 'JSXEmptyExpression') {
				if (!is_layout_whitespace(child)) before = children.length;
				children.push(child);
				continue;
			}
			const comments = (child.expression.innerComments ?? []).filter(
				should_preserve_jsx_tooling_comment,
			);
			if (!comments.length) continue;
			const owner = before < 0 ? openingElement : children[before];
			if (before >= 0 && owner.type !== 'JSXExpressionContainer') {
				// Text has no place for a comment.
				children.push(child);
				continue;
			}
			const moved = { ...owner, innerComments: [...(owner.innerComments ?? []), ...comments] };
			if (before < 0) openingElement = moved;
			else children[before] = moved;
			children.length = before + 1;
		}
		return { ...element, openingElement, children };
	}

	/**
	 * @param {any} node the authored node
	 * @param {any} visited the same node in the output
	 * @param {ScopeInterface} scope
	 * @param {AST.Expression | null} slot the type its elements have to fit
	 * @param {AST.Node} [parent] what holds the value, if it is one
	 */
	wrap(node, visited, scope, slot, parent) {
		if (node.type === 'ParenthesizedExpression') return visited;
		if (node.type === 'JSXElement') {
			if (
				node.openingElement.name.type === 'JSXIdentifier' &&
				node.openingElement.name.name === 'svg'
			) {
				return b.call(this.callee('__tsrx_element', node), unchecked(b.literal('svg')), visited);
			}
			if (!this.takes_part(node, scope)) return visited;
			const wrapper = this.wrapper(node, scope);
			if (wrapper) {
				const { expression } = this.wrapped(node, wrapper, scope);
				return b.call(this.callee('__tsrx_fragment', node), visited, unchecked(expression));
			}
			const kids = this.kids(node, scope, null);
			const tag = unchecked(provider_tag(node.openingElement.name));
			return kids
				? b.call(this.callee('__tsrx_through', node), tag, visited, unchecked(kids.expression))
				: b.call(this.callee('__tsrx_element', node), tag, visited);
		}
		if (node.type === 'JSXCodeBlock') return visited;
		if (!slot && !this.can_fit(node, scope)) return visited;
		if (node.type === 'JSXFragment') {
			const kids = this.kids(node, scope, slot);
			return b.call(
				this.callee('__tsrx_fragment', node),
				this.place_checks(visited),
				unchecked(kids?.expression ?? b.id('undefined')),
			);
		}
		const { expression } = this.outline(node, scope, slot);
		const block = this.place_checks(visited);
		// In an array or an object, the output puts a block in a fragment.
		const in_fragment = is_combined_expression_position(parent, node);
		return b.call(
			this.callee(in_fragment ? '__tsrx_fragment' : '__tsrx_block', node),
			in_fragment ? kept_fragment(block) : block,
			unchecked(expression),
		);
	}

	/**
	 * Puts each check the last outline left out next to its node.
	 *
	 * @param {any} visited what the outline is of, in the output
	 */
	place_checks(visited) {
		const { checks } = this;
		if (checks.size === 0) return visited;
		this.checks = new Map();
		/** @param {any} node @param {any} context */
		const place = (node, { next, path }) => {
			const check = checks.get(node.start);
			const inner = next() ?? node;
			if (!check) return inner;
			const container = node.type === 'JSXExpressionContainer';
			const checked = keep_directives(
				b.call('__tsrx_checked', check, container ? inner.expression : inner),
				node,
			);
			// `visited` itself becomes an argument, which takes no braces.
			const parent = path.at(-1);
			return !parent || (!container && parent.type === 'JSXExpressionContainer')
				? checked
				: b.jsx_expression_container(checked);
		};
		return walk(visited, null, { JSXElement: place, JSXExpressionContainer: place });
	}

	/**
	 * What a component that `renders T` returns. In the outline its children are
	 * an element of their own, so that anything else in their place is an error.
	 *
	 * @param {any} node
	 * @param {any} visited
	 * @param {ScopeInterface} scope
	 * @param {any} fn
	 */
	children_returned(node, visited, scope, fn) {
		const { name, undefined: can_be_undefined } = children_param(fn);
		const clause = fn.returnType.typeAnnotation;
		const maybe = clause.typeName.name === RENDER_TYPES['renders?'];
		const slot = b.ts_as(b.id('__tsrx_value'), children_type(clause, maybe));
		slot.metadata = { path: [], returned: true };
		const { expression } = this.outline(node, scope, slot);
		const outline = name
			? b.call(
					can_be_undefined ? '__tsrx_optional_children' : '__tsrx_children',
					b.arrow([b.id(name)], expression),
				)
			: expression;
		return b.call(
			this.callee('__tsrx_returned', node),
			this.place_checks(visited),
			unchecked(outline),
		);
	}

	/**
	 * How a target's own component passes its children on, such as `Suspense`.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @returns {ComponentWrapper | undefined}
	 */
	wrapper(node, scope) {
		const imported = this.imported(node.openingElement.name, scope);
		return imported ? this.platform.wrappers?.[imported.source]?.[imported.name] : undefined;
	}

	/**
	 * What such a component renders.
	 *
	 * @param {any} node
	 * @param {ComponentWrapper} options
	 * @param {ScopeInterface} scope
	 * @returns {Outline}
	 */
	wrapped(node, { many, maybe, fallback }, scope) {
		const kids = this.kids(node, scope, null) ?? nothing();
		/** @type {Outline} */
		let outline = { ...kids, expression: b.call('__tsrx_result', kids.expression) };
		if (many) outline = combine([outline], ([row]) => b.array([row]));
		const attribute = node.openingElement.attributes.find(
			(/** @type {any} */ { name }) => fallback && name?.name === fallback,
		);
		if (!attribute?.value && !maybe) return outline;
		const other = attribute?.value ? this.outline(attribute.value, scope, null) : nothing();
		return combine([outline, other], ([a, b_]) =>
			b.conditional(b.id('__tsrx_on'), a, b.call('__tsrx_result', b_)),
		);
	}

	/**
	 * The callee of a helper call around a node. An error on the call lands on the
	 * node: it starts where the callee does, and ends where the call does.
	 *
	 * @param {string} name
	 * @param {any} node
	 */
	callee(name, node) {
		return covering(anchor(name, node, anchor_length(node)), node);
	}

	/**
	 * Whether an element's component can take part in render types: a
	 * `component`, or one whose type is only known elsewhere.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 */
	takes_part(node, scope) {
		if (is_host(node)) return false;
		const { name } = node.openingElement;
		if (name.type === 'JSXExpressionContainer') return true;
		const root = jsx_tag_root(name);
		const binding = root && scope.get(root.name);
		if (!binding) return false;
		return component_binding(binding);
	}

	/**
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @returns {boolean}
	 */
	has_component(node, scope) {
		if (node.type === 'JSXElement')
			return this.takes_part(node, scope) || node.openingElement.name.name === 'svg';
		if (node.type === 'JSXExpressionContainer') {
			return !/^(?:Literal|TemplateLiteral|JSXEmptyExpression)$/.test(node.expression.type);
		}
		if (is_function_node(node)) return false;
		return child_nodes(node).some((child) => this.has_component(child, scope));
	}

	/**
	 * Whether the place of a node can need to know what it renders: it has a
	 * component in it, or is a fragment or a block, which can be a render type.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 */
	can_fit(node, scope) {
		const outlined = node.type === 'JSXFragment' || is_template_directive(node);
		return (outlined && this.expects_render_types) || this.has_component(node, scope);
	}

	/**
	 * The outline of an element's children, or `null` when it has none.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @param {AST.Expression | null} slot
	 * @returns {Outline | null}
	 */
	kids(node, scope, slot) {
		const children = render_children(node).filter(
			(/** @type {any} */ child) =>
				child.type !== 'JSXStyleElement' &&
				child.expression?.type !== 'JSXEmptyExpression' &&
				!is_layout_whitespace(child),
		);
		if (children.length === 0) {
			const attributes = node.openingElement?.attributes ?? [];
			const given = attributes.find((/** @type {any} */ a) => a.name?.name === 'children');
			if (given?.value) return this.outline(given.value, scope, slot);
			if (attributes.some((/** @type {any} */ a) => a.type === 'JSXSpreadAttribute'))
				return plain();
			return null;
		}
		const outlines = children.map((child) => this.outline(child, scope, slot));
		if (outlines.length === 1) return outlines[0];
		return combine(outlines, (list) => b.array(list));
	}

	/**
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @param {AST.Expression | null} slot
	 * @returns {Outline}
	 */
	outline(node, scope, slot) {
		scope = this.scopes.get(node) ?? scope;
		/** @param {Outline} outline @returns {Outline} */
		const checked = (outline) => {
			if (!slot) return outline;
			// Nothing uses the type of a check on what is returned. With a `T` in the slot,
			// `__tsrx_piece` couldn't tell whether the value fits.
			const { returned } = slot.metadata;
			const check = leaf(returned ? '__tsrx_leaf' : '__tsrx_piece', slot, node, outline.expression);
			if (node.type === 'JSXText' || !this.covered_lines.has(node.loc?.start.line)) {
				return { ...outline, expression: check };
			}
			this.checks.set(node.start, check);
			const asked = clone_ast_node(slot, false);
			if (returned) return { ...plain(), expression: asked };
			const value = clone_ast_node(outline.expression, false);
			return { ...outline, expression: b.call('__tsrx_fitting', asked, value) };
		};
		switch (node.type) {
			case 'JSXElement': {
				const { name } = node.openingElement;
				const text = name.type === 'JSXIdentifier' ? name.name : 'element';
				if (is_host(node)) {
					return checked(
						text === 'svg'
							? {
									...plain(),
									expression: b.call('__tsrx_element', b.literal('svg'), b.id('__tsrx_value')),
								}
							: plain(),
					);
				}
				if (!this.takes_part(node, scope)) return checked(plain());
				const wrapper = this.wrapper(node, scope);
				if (wrapper) {
					const outline = this.wrapped(node, wrapper, scope);
					return checked({
						...outline,
						expression: b.call('__tsrx_content', outline.expression),
					});
				}
				const tag = provider_tag(name);
				const kids = this.kids(node, scope, null);
				const outline = kids ?? { names: new Set(), reads: false };
				const root = jsx_tag_root(name);
				return checked({
					expression: kids
						? b.call('__tsrx_through', tag, b.id('__tsrx_value'), kids.expression)
						: b.call('__tsrx_element', tag, b.id('__tsrx_value')),
					names: root ? new Set([...outline.names, root.name]) : outline.names,
					reads: outline.reads || !root,
				});
			}
			case 'JSXFragment': {
				const kids = this.kids(node, scope, slot);
				return {
					names: new Set(),
					reads: false,
					...kids,
					expression: b.call('__tsrx_content', kids?.expression ?? b.id('undefined')),
				};
			}
			case 'JSXText':
				return checked({ ...plain(), expression: b.literal('') });
			case 'JSXExpressionContainer': {
				if (is_tsrx_render_output_node(node.expression))
					return this.outline(node.expression, scope, slot);
				return checked(this.value(node.expression, scope));
			}
			case 'JSXIfExpression':
			case 'IfStatement': {
				const outlines = [
					this.block(node.consequent, scope, slot),
					node.alternate
						? node.alternate.type === 'IfStatement'
							? this.outline(node.alternate, scope, slot)
							: this.block(node.alternate, scope, slot)
						: nothing(),
				];
				const reads = outlines.some((outline) => outline.reads);
				const test = reads ? this.value(node.test, scope) : condition();
				return combine([test, ...outlines], ([test, a, b_]) => b.conditional(test, a, b_));
			}
			case 'JSXForExpression': {
				const body = this.block(node.body, scope, slot);
				const pattern =
					node.left.type === 'VariableDeclaration' ? node.left.declarations[0].id : node.left;
				const declared = extract_identifiers(pattern).map(({ name }) => name);
				if (node.index) declared.push(node.index.name);
				/** @type {Outline} */
				let rows = { ...body, expression: b.array([body.expression]) };
				if (declared.some((name) => body.names.has(name))) {
					const items = this.value(node.right, scope);
					rows = combine([items, body], ([items, row]) =>
						b.call(
							'__tsrx_each',
							items,
							b.arrow(
								/** @type {any} */ ([
									clone_ast_node(pattern, false),
									...(node.index ? [clone_ast_node(node.index, false)] : []),
								]),
								row.type === 'ObjectExpression' ? b.parenthesized(row) : row,
							),
						),
					);
				}
				if (!node.empty) return rows;
				return combine([rows, this.block(node.empty, scope, slot)], ([a, b_]) =>
					b.conditional(b.id('__tsrx_on'), a, b_),
				);
			}
			case 'JSXSwitchExpression': {
				/** @type {Outline[]} */
				const outlines = [];
				const cases = node.cases.map((/** @type {any} */ branch) => {
					const list = branch.consequent;
					const block =
						list.length === 1 && list[0].type === 'BlockStatement' ? list[0] : b.block(list);
					const outline = this.block(block, scope, slot);
					outlines.push(outline);
					return b.switch_case(
						branch.test && clone_ast_node(branch.test, false),
						list.length === 0 ? [] : [b.return(outline.expression)],
					);
				});
				const outline = combine(outlines, () => b.literal(null));
				return {
					names: names_in(node.discriminant, outline.names),
					reads: true,
					expression: b.call(
						b.arrow(
							[],
							b.block([
								/** @type {any} */ (
									b.switch_builder(clone_ast_node(node.discriminant, false), cases)
								),
							]),
						),
					),
				};
			}
			case 'JSXTryExpression': {
				const outlines = [node.block, node.pending, node.handler?.body]
					.filter(Boolean)
					.map((block) => this.block(block, scope, slot));
				return combine(outlines, (list) =>
					list.reduceRight((rest, value) => b.conditional(b.id('__tsrx_on'), value, rest)),
				);
			}
			case 'JSXCodeBlock':
			case 'BlockStatement':
				return this.block(node, scope, slot);
			default:
				return this.value(node, scope);
		}
	}

	/**
	 * What a block renders. Its statements are part of the outline only when the
	 * outline reads something they declare.
	 *
	 * @param {any} block
	 * @param {ScopeInterface} scope
	 * @param {AST.Expression | null} slot
	 * @returns {Outline}
	 */
	block(block, scope, slot) {
		scope = this.scopes.get(block) ?? scope;
		const statements = [...block.body, ...(block.render ? [block.render] : [])].filter(
			(statement) => statement.type !== 'EmptyStatement' && statement.type !== 'JSXStyleElement',
		);
		const last = statements.at(-1);
		const has_output = !!last && is_tsrx_render_output_node(last);
		const output = has_output ? this.outline(last, scope, slot) : nothing();
		const setup = has_output ? statements.slice(0, -1) : statements;
		const returns = setup.some(has_return);
		const declared = setup.flatMap(declared_names);
		if (!returns && !declared.some((name) => output.names.has(name))) return output;
		return {
			names: names_in(block, output.names),
			reads: true,
			expression: b.call(
				b.arrow(
					[],
					b.block([
						...setup.map((statement) => this.copy(statement, scope, slot)),
						b.return(output.expression),
					]),
				),
			),
		};
	}

	/**
	 * @param {any} expression
	 * @param {ScopeInterface} scope
	 * @returns {Outline}
	 */
	value(expression, scope) {
		return {
			expression: this.copy(expression, scope, null),
			names: names_in(expression),
			reads: true,
		};
	}

	/**
	 * A copy of authored code, with each element as its outline.
	 *
	 * @param {any} node
	 * @param {ScopeInterface} scope
	 * @param {AST.Expression | null} slot
	 * @returns {any}
	 */
	copy(node, scope, slot) {
		const copied = walk(
			/** @type {AST.Node} */ (node),
			{ scope, slot },
			{
				_: (current, { state, next }) => {
					if (
						current !== node &&
						is_tsrx_render_output_node(current) &&
						current.type !== 'JSXStyleElement'
					) {
						return this.outline(current, this.scopes.get(current) ?? state.scope, null).expression;
					}
					next({ ...state, scope: this.scopes.get(current) ?? state.scope });
				},
			},
		);
		if (is_tsrx_render_output_node(node)) return this.outline(node, scope, slot).expression;
		return clone_ast_node(copied, false);
	}
}

/**
 * Checks what one element renders against the type its place asks for. An error
 * lands on `node`, and the value isn't reported again where it is used.
 *
 * @param {'__tsrx_leaf' | '__tsrx_piece'} callee
 * @param {AST.Expression} slot
 * @param {any} node
 * @param {AST.Expression} value
 */
function leaf(callee, slot, node, value) {
	const { openingElement } = node;
	const name = openingElement?.name.type === 'JSXIdentifier' ? openingElement.name.name : 'value';
	const key = /** @type {any} */ (
		anchor(/^[\w$]+$/.test(name) ? name : 'value', node, anchor_length(node))
	);
	key.metadata.checked = true;
	const check = b.object([b.prop('init', key, value)]);
	return b.call(callee, unchecked(clone_ast_node(slot, false)), check);
}

/**
 * A fragment the output keeps, as it does an authored one.
 *
 * @param {any} child
 */
function kept_fragment(child) {
	const fragment = b.jsx_fragment([child]);
	fragment.metadata = { ...fragment.metadata, native_tsrx: true };
	return fragment;
}

/**
 * The length of what an error on a node covers: `<Header`, `@if` or `<>`.
 *
 * @param {any} node
 */
function anchor_length(node) {
	if (node.type === 'JSXElement') return node.openingElement.name.end - node.start;
	return node.type === 'JSXFragment' ? '<>'.length : KEYWORD_LENGTHS[node.type];
}

const KEYWORD_LENGTHS = /** @type {Record<string, number>} */ ({
	JSXIfExpression: '@if'.length,
	JSXForExpression: '@for'.length,
	JSXSwitchExpression: '@switch'.length,
	JSXTryExpression: '@try'.length,
});

/** @returns {Outline} */
const plain = () => ({ expression: b.id('__tsrx_value'), names: new Set(), reads: false });
/** @returns {Outline} */
const nothing = () => ({ expression: b.literal(null), names: new Set(), reads: false });
/** @returns {Outline} */
const condition = () => ({ expression: b.id('__tsrx_on'), names: new Set(), reads: false });

/**
 * @param {Outline[]} outlines
 * @param {(expressions: AST.Expression[]) => AST.Expression} build
 * @returns {Outline}
 */
function combine(outlines, build) {
	return {
		expression: build(outlines.map(({ expression }) => expression)),
		names: new Set(outlines.flatMap(({ names }) => [...names])),
		reads: outlines.some(({ reads }) => reads),
	};
}

/**
 * @param {AST.Node} node
 * @param {Set<string>} [names]
 */
function names_in(node, names = new Set()) {
	const result = new Set(names);
	/** @param {any} current */
	const visit = (current) => {
		if (current.type === 'Identifier' || current.type === 'JSXIdentifier') result.add(current.name);
		child_nodes(current).forEach(visit);
	};
	visit(node);
	return result;
}

/** @param {any} statement @returns {string[]} */
function declared_names(statement) {
	if (statement.type === 'VariableDeclaration') {
		return statement.declarations.flatMap((/** @type {any} */ { id }) =>
			extract_identifiers(id).map(({ name }) => name),
		);
	}
	return statement.id?.name ? [statement.id.name] : [];
}

/** @param {any} node @returns {boolean} */
function has_return(node) {
	if (node.type === 'ReturnStatement') return true;
	if (is_function_node(node)) return false;
	return child_nodes(node).some(has_return);
}

/**
 * Whether a component can end without a `return` (TS2355, TS2366), as far as its
 * last statement tells.
 *
 * @param {any} fn
 */
function can_end({ body }) {
	return !body.render && !/^(?:Return|Throw)Statement$/.test(body.body.at(-1)?.type);
}

/** @param {any} node */
function is_host(node) {
	const { name } = node.openingElement;
	return name.type !== 'JSXExpressionContainer' && is_intrinsic_tag(name);
}

/**
 * @param {any} name
 * @returns {AST.Expression}
 */
function tag_expression(name) {
	if (name.type === 'JSXExpressionContainer') return clone_ast_node(name.expression, false);
	if (name.type === 'JSXMemberExpression')
		return b.member(tag_expression(name.object), b.id(name.property.name));
	return b.id(name.name);
}

/**
 * A tag's component, or the context whose `Provider` it is.
 *
 * @param {any} name
 */
function provider_tag(name) {
	if (name.type !== 'JSXMemberExpression' || name.property.name !== 'Provider')
		return tag_expression(name);
	return b.call('__tsrx_provider', tag_expression(name.object));
}

/**
 * The type of what a component that `renders T` can return: a `T`, or an element
 * that renders its children and nothing else.
 *
 * @param {any} clause
 * @param {boolean} maybe
 */
function children_type(clause, maybe) {
	const operand = clone_ast_node(clause.typeArguments.params[0], false);
	const name = maybe ? '__TsrxPassesMaybe' : '__TsrxPasses';
	return b.ts_type_reference(b.id(name), b.ts_type_parameter_instantiation([operand]));
}

function this_param() {
	const param = b.id('this');
	param.typeAnnotation = b.ts_type_annotation(b.ts_type_reference(b.id('__TsrxOnlyJsx')));
	return param;
}

/**
 * A copy of a clause's type, whose names an error can land on: TypeScript
 * reports a component that renders itself there.
 *
 * @param {any} operand
 */
function clause_operand(operand) {
	return /** @type {AST.TypeNode} */ (
		walk(clone_ast_node(operand), null, {
			TSTypeQuery(node, { next }) {
				const query = /** @type {any} */ (next() ?? node);
				return { ...query, metadata: { path: [], maps_errors: true, checked: true } };
			},
			Identifier: (node) =>
				/** @type {any} */ (has_location(node) ? anchor(node.name, node) : node),
		})
	);
}

/**
 * The `T` that a component which `renders T` returns, with the bound that a
 * `renders T` elsewhere has: `__TsrxClause<T> & T`, which is `T`. An error on the
 * return type lands on the clause's `T`, since it starts and ends there.
 *
 * @param {any} operand
 */
function content_operand(operand) {
	const bound = b.ts_type_reference(
		/** @type {any} */ (anchor('__TsrxClause', operand)),
		b.ts_type_parameter_instantiation([clause_operand(operand)]),
	);
	const { start, end } = operand;
	return { ...b.ts_intersection_type([bound, operand]), start, end };
}

/**
 * A component's props with the type of its `ref` in `__TsrxRefProp`, which only
 * takes one where the installed version of the target passes it to a component.
 *
 * @param {any} param
 */
function checked_ref(param) {
	/** @param {any} type @returns {any} */
	const visit = (type) => {
		if (type.type === 'TSIntersectionType') return { ...type, types: type.types.map(visit) };
		if (type.type !== 'TSTypeLiteral') return type;
		return {
			...type,
			members: type.members.map((/** @type {any} */ member) => {
				if ((member.key?.name ?? member.key?.value) !== 'ref' || !member.typeAnnotation) {
					return member;
				}
				const authored = member.typeAnnotation.typeAnnotation;
				const checked = b.ts_type_reference(
					b.id('__TsrxRefProp'),
					b.ts_type_parameter_instantiation([
						{ ...authored, metadata: { ...authored.metadata, maps_ends: '' } },
					]),
				);
				return { ...member, typeAnnotation: b.ts_type_annotation(checked) };
			}),
		};
	};
	const type = param.typeAnnotation?.typeAnnotation;
	return type ? { ...param, typeAnnotation: b.ts_type_annotation(visit(type)) } : param;
}

/**
 * Which props a component names itself.
 *
 * @param {any} fn
 */
function component_props(fn) {
	const { params } = fn.metadata.component;
	return {
		children: params.some(
			(/** @type {any} */ { name }) => (name?.name ?? name?.value) === 'children',
		),
		rest: params.some((/** @type {any} */ { type }) => type === 'RestElement'),
	};
}

/**
 * A component's `children`: whether an element can leave it out, and the name
 * its value has in the body, unless it's a pattern.
 *
 * @param {any} fn
 */
function children_param(fn) {
	const param = fn.metadata.component.params.find(
		(/** @type {any} */ { name }) => (name?.name ?? name?.value) === 'children',
	);
	const has_default = param?.local.type === 'AssignmentPattern';
	const binding = has_default ? param.local.left : param?.local;
	return {
		optional: has_default || !!binding?.optional,
		undefined: !has_default && !!binding?.optional,
		name: binding?.type === 'Identifier' ? /** @type {string} */ (binding.name) : undefined,
	};
}

/**
 * Whether a component passes its children through: `renders T`.
 *
 * @param {any} fn
 */
function passes_children(fn) {
	return !!fn?.metadata?.component && !!fn.returnType && !returns_checked(fn);
}

/**
 * Whether a tag's binding can be a component whose render types matter: a
 * `component`, an import, or a value that isn't a function written here.
 *
 * @param {any} binding
 */
function component_binding(binding) {
	const { declaration_kind, initial } = binding;
	if (declaration_kind === 'import') return initial?.importKind !== 'type';
	if (declaration_kind === 'function') return !!initial?.metadata?.component;
	if (initial?.type === 'ClassDeclaration') return false;
	return !initial || !(is_function_node(initial) || initial.type === 'ClassExpression');
}

/**
 * Whether a component's returned values are checked against its clause.
 *
 * @param {any} fn
 */
function returns_checked(fn) {
	const clause = fn?.metadata?.component && fn.returnType?.typeAnnotation;
	const operand = clause && clause.typeArguments?.params[0];
	return (
		!!operand && (operand.type !== 'TSTypeReference' || operand.typeName.name === '__TsrxInfoOf')
	);
}

/**
 * Whether a component can return `undefined` as a value.
 *
 * @param {any} fn
 */
function allows_undefined(fn) {
	if (!fn?.metadata?.component) return false;
	const clause = fn.returnType?.typeAnnotation;
	return !returns_checked(fn) || clause.typeName.name !== RENDER_TYPES.renders;
}

/** @param {any} fn */
function clause_slot(fn) {
	if (!returns_checked(fn)) return null;
	return b.ts_as(b.id('__tsrx_value'), clone_ast_node(fn.returnType.typeAnnotation, false));
}

/**
 * The function whose returned value a node is.
 *
 * @param {AST.Node[]} path
 */
function returning_function(path) {
	for (let i = path.length - 1; i > 0; i--) {
		const node = path[i];
		if (node.type === 'ReturnStatement') {
			return path.findLast((parent, at) => at < i && is_function_node(parent));
		}
		if (node.type !== 'ParenthesizedExpression' && node.type !== 'ConditionalExpression') break;
	}
	return null;
}

/**
 * Whether an element is the value of an expression, and not a child or the
 * output of a block, which the node that holds it takes care of.
 *
 * @param {any} node
 * @param {any[]} path
 */
function is_value_position(node, path) {
	const parent = path.at(-1);
	if (!parent) return false;
	switch (parent.type) {
		case 'JSXElement':
		case 'JSXFragment':
		case 'JSXCodeBlock':
		case 'BlockStatement':
		case 'SwitchCase':
		case 'Program':
		case 'ExpressionStatement':
			return false;
		case 'IfStatement':
		case 'JSXIfExpression':
			return node === parent.test;
		case 'JSXExpressionContainer': {
			const holder = path.at(-2);
			return holder?.type === 'JSXAttribute' || (holder?.type === 'JSXElement' && !is_host(holder));
		}
	}
	return true;
}

/**
 * Whether an element's value can need its type. What a function component
 * returns is only rendered. The type of a `const` component written here can
 * depend on the type of a function that returns its element, so such an
 * element keeps the target's type where a function's type would come from it.
 *
 * @param {any} node
 * @param {any[]} path
 * @param {ScopeInterface} scope
 */
function wants_type(node, path, scope) {
	for (let i = path.length - 1; i >= 0; i--) {
		const parent = path[i];
		if (parent.type === 'JSXAttribute' || parent.type === 'JSXExpressionContainer') return true;
		if (!is_function_node(parent)) continue;
		if (parent.metadata?.component)
			return returns_checked(parent) || path[i + 1]?.type !== 'ReturnStatement';
		return !is_function_component(parent, path.slice(0, i));
	}
	return true;
}

/**
 * @param {any} fn
 * @param {any[]} path
 */
function is_function_component(fn, path) {
	if (fn.id) return /^[A-Z]/.test(fn.id.name);
	for (let i = path.length - 1; i >= 0; i--) {
		const parent = path[i];
		if (parent.type === 'ExportDefaultDeclaration') return true;
		if (parent.type === 'VariableDeclarator') return /^[A-Z]/.test(parent.id.name ?? '');
		if (parent.type !== 'CallExpression' && !parent.type.startsWith('TS')) return false;
	}
	return false;
}
