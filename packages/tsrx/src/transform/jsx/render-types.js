/** @import * as AST from 'estree' */
/** @import * as ESTreeJSX from 'estree-jsx' */
/** @import { JsxTransformContext as TransformContext } from '@tsrx/core/types' */

import { walk } from 'zimmerframe';
import { error } from '../../errors.js';
import { TSRX_ERRORS } from '../../diagnostics.js';
import { parse_module } from '../../parse/parse-module.js';
import { extract_identifiers, is_template_directive } from '../../utils/ast.js';
import * as b from '../../utils/builders.js';
import { is_reference } from '../../utils/is-reference.js';

/**
 * `renders C` types, in two passes.
 *
 * `analyze_render_types` reads the source. It reports what TypeScript can't
 * see: a `renders` type that names no component, and a function declared
 * `renders C` with a path that doesn't end in one component element. It also
 * finds the module's components, and the root element of each such path.
 *
 * `project_render_types` rewrites the printed program. Every output keeps
 * TypeScript types, and `renders C` isn't TypeScript, so a build gets
 * `unknown` in its place. The type-only output instead lets TypeScript check
 * it, adding nothing at runtime:
 *
 * - Each component gets a private brand, a `unique symbol`: its
 *   `__tsrx_brand`. A component declared `renders C` also points at `C`, as
 *   its `__tsrx_renders` (see `brand_components`).
 * - An element of a component, where it can reach a prop, carries the brands
 *   of that component and of everything it renders: `__tsrx_element`.
 * - `renders C` is `__TsrxRenders<typeof C>`, an element carrying `C`'s brand.
 * - Each root of a function declared `renders C` checks that its component
 *   renders `C`, and the declared return type goes: a target can wrap a root
 *   (Solid's `<Show>`, a boundary), so the root itself is checked instead.
 *
 * A returned element isn't branded, so a brand from another module never ends
 * up in an inferred return type, where declaration emit couldn't name it.
 */

/**
 * @typedef {object} RenderComponent
 * @property {AST.TypeNode | null} renders the `C` of a `renders C` return type
 */

/**
 * @typedef {object} RenderTypes
 * @property {boolean} mentions whether the source has a `renders` type at all
 * @property {Map<string, RenderComponent>} components module-level components, by name
 * @property {Set<string>} values every name the module binds to a value, in any scope
 * @property {Set<string>} referenced every name the module uses, beyond declaring it
 * @property {Map<number, { target: AST.TypeNode, tag: string }>} roots for each root element, by
 *   its start, the `C` it must render, and its tag
 */

/**
 * The helpers the type-only output can use, each emitted only where it is used,
 * so `noUnusedLocals` has nothing to report. A piece lists the pieces it needs.
 * @type {Record<string, { needs: string[], code: string }>}
 */
const HELPERS = {
	brands: {
		needs: [],
		code: `type __TsrxBrands<C> = C extends { readonly __tsrx_brand: infer B }
	? B & (C extends { readonly __tsrx_renders: infer R } ? __TsrxBrands<R> : unknown)
	: unknown;`,
	},
	element: {
		needs: ['brands'],
		code: `declare function __tsrx_element<C, E>(
	component: C,
	element: E,
): E & (C extends { readonly __tsrx_brand: unknown } ? { readonly __tsrx_renders: __TsrxBrands<C> } : unknown);`,
	},
	renders: {
		needs: ['brands'],
		code: `type __TsrxElement = ReturnType<typeof __tsrx_jsx>;
function __tsrx_jsx() {
	return <></>;
}
type __TsrxRenders<C extends { readonly __tsrx_brand: unknown }> = __TsrxElement & {
	readonly __tsrx_renders: __TsrxBrands<C>;
};`,
	},
	target: {
		needs: [],
		code: 'type __TsrxComponent<C extends { readonly __tsrx_brand: unknown }> = C;',
	},
	root: {
		needs: [],
		code: `type __TsrxChain<B> = { readonly __tsrx_brand: B } | { readonly __tsrx_renders: __TsrxChain<B> };
type __TsrxRendersOf<C extends { readonly __tsrx_brand: unknown }> = __TsrxChain<C['__tsrx_brand']>;
declare function __tsrx_root<T>(component: T): void;`,
	},
	component: {
		needs: [],
		code: 'declare function __tsrx_component<I, C>(info: I, component: C): C & I;',
	},
};

/** @type {Map<string, AST.Statement[]>} */
const parsed_helpers = new Map();

/**
 * The statements of the helpers in `used`, and of the helpers they need, with
 * no source positions, so nothing maps to them.
 * @param {Set<string>} used
 * @returns {AST.Statement[]}
 */
function helper_statements(used) {
	/** @type {Set<string>} */
	const all = new Set();
	/** @param {string} name */
	const add = (name) => {
		if (all.has(name)) return;
		all.add(name);
		for (const need of HELPERS[name].needs) add(need);
	};
	for (const name of used) add(name);
	/** @type {AST.Statement[]} */
	const statements = [];
	for (const name of Object.keys(HELPERS)) {
		if (!all.has(name)) continue;
		let parsed = parsed_helpers.get(name);
		if (!parsed) {
			parsed = /** @type {AST.Statement[]} */ (
				without_positions(parse_module(HELPERS[name].code, '__tsrx_render_types.tsrx').body)
			);
			parsed_helpers.set(name, parsed);
		}
		statements.push(...without_positions(parsed));
	}
	return statements;
}

/**
 * A deep copy without positions or comments.
 * @param {any} value
 * @returns {any}
 */
function without_positions(value) {
	if (Array.isArray(value)) return value.map(without_positions);
	if (!value || typeof value !== 'object') return value;
	/** @type {Record<string, any>} */
	const copy = {};
	for (const key in value) {
		if (
			key === 'loc' ||
			key === 'start' ||
			key === 'end' ||
			key === 'range' ||
			key === 'leadingComments' ||
			key === 'trailingComments' ||
			key === 'innerComments'
		) {
			continue;
		}
		copy[key] = key === 'metadata' ? { path: [] } : without_positions(value[key]);
	}
	return copy;
}

/**
 * @param {AST.Node | null | undefined} node
 * @returns {node is AST.TSTypeOperator}
 */
function is_render_type(node) {
	return node?.type === 'TSTypeOperator' && /** @type {string} */ (node.operator) === 'renders';
}

/**
 * @param {string} name
 * @returns {boolean}
 */
function is_component_name(name) {
	return /^[A-Z]/.test(name);
}

/**
 * Whether a JSX element's tag is a component: a capitalized name or a member
 * expression, as JSX reads it.
 * @param {any} element
 * @returns {boolean}
 */
function is_component_element(element) {
	const name = element?.openingElement?.name;
	if (name?.type === 'JSXMemberExpression') return true;
	return name?.type === 'JSXIdentifier' && is_component_name(name.name);
}

/**
 * @param {any} node
 * @returns {any}
 */
function unwrap_expression(node) {
	while (
		node?.type === 'ParenthesizedExpression' ||
		node?.type === 'TSAsExpression' ||
		node?.type === 'TSSatisfiesExpression' ||
		node?.type === 'TSNonNullExpression'
	) {
		node = node.expression;
	}
	return node;
}

/**
 * The names a `renders` type points at: a name, or a union of names.
 * @param {AST.TypeNode} type
 * @returns {AST.TSTypeReference[] | null}
 */
function render_targets(type) {
	/** @type {any} */
	let node = type;
	while (node?.type === 'TSParenthesizedType') node = node.typeAnnotation;
	if (node?.type === 'TSTypeReference') {
		return node.typeArguments || node.typeParameters ? null : [node];
	}
	if (node?.type === 'TSUnionType') {
		/** @type {AST.TSTypeReference[]} */
		const targets = [];
		for (const member of node.types) {
			const inner = render_targets(member);
			if (!inner) return null;
			targets.push(...inner);
		}
		return targets;
	}
	return null;
}

/**
 * Whether a function's own code has JSX, a directive, or an `@{ … }`. It can
 * return one directly or through a variable, so where it is doesn't matter.
 * @param {any} fn
 * @returns {boolean}
 */
function has_jsx_output(fn) {
	let found = false;
	walk(/** @type {AST.Node} */ (fn.body), null, {
		_(node, { next }) {
			if (
				found ||
				node.type === 'FunctionDeclaration' ||
				node.type === 'FunctionExpression' ||
				node.type === 'ArrowFunctionExpression' ||
				node.type === 'ClassBody'
			) {
				return;
			}
			found =
				node.type === 'JSXElement' ||
				node.type === 'JSXFragment' ||
				node.type === 'JSXCodeBlock' ||
				is_template_directive(node);
			if (!found) next();
		},
	});
	return found;
}

/**
 * The function a module-level declaration declares, and its name.
 * @param {AST.Node} statement
 * @returns {Array<{ name: string, fn: any }>}
 */
function declared_functions(statement) {
	/** @type {any} */
	let node = statement;
	if (node.type === 'ExportNamedDeclaration' || node.type === 'ExportDefaultDeclaration') {
		node = node.declaration;
	}
	if (node?.type === 'FunctionDeclaration' && node.id) {
		return [{ name: node.id.name, fn: node }];
	}
	if (node?.type === 'VariableDeclaration' && node.kind === 'const') {
		/** @type {Array<{ name: string, fn: any }>} */
		const found = [];
		for (const declarator of node.declarations) {
			const init = unwrap_expression(declarator.init);
			if (
				declarator.id.type === 'Identifier' &&
				(init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression')
			) {
				found.push({ name: declarator.id.name, fn: init });
			}
		}
		return found;
	}
	return [];
}

/**
 * `values` is every name a declaration, parameter or import binds to a value, in
 * any scope. The type-only output repeats a component's tag as an expression,
 * which would report an undefined or type-only tag a second time, so it repeats
 * only these. `referenced` is every name used beyond its declaration: a brand
 * assigned to a constant nothing refers to would hide that it is unused.
 * @param {AST.Program} program
 * @returns {{ values: Set<string>, referenced: Set<string> }}
 */
function collect_names(program) {
	/** @type {Set<string>} */
	const names = new Set();
	/** @type {Set<AST.Node>} */
	const bindings = new Set();
	/** @type {Set<string>} */
	const referenced = new Set();
	/** @param {any} pattern */
	const add = (pattern) => {
		if (!pattern) return;
		for (const id of extract_identifiers(pattern)) {
			names.add(id.name);
			bindings.add(id);
		}
	};
	walk(/** @type {AST.Node} */ (program), null, {
		/** @param {any} node */
		_(node, { next, path }) {
			switch (node.type) {
				case 'Identifier':
				case 'JSXIdentifier':
					if (!bindings.has(node) && is_name_use(node, path.at(-1))) referenced.add(node.name);
					break;
				case 'ImportDeclaration':
					if (node.importKind === 'type') break;
					for (const specifier of node.specifiers) {
						if (specifier.importKind !== 'type') names.add(specifier.local.name);
					}
					break;
				case 'VariableDeclarator':
				case 'ClassDeclaration':
				case 'ClassExpression':
				case 'TSEnumDeclaration':
					add(node.id);
					break;
				case 'TSModuleDeclaration':
				case 'TSImportEqualsDeclaration':
					if (node.id.type === 'Identifier') names.add(node.id.name);
					break;
				case 'FunctionDeclaration':
				case 'FunctionExpression':
				case 'ArrowFunctionExpression':
					add(node.id);
					for (const param of node.params)
						add(param.type === 'TSParameterProperty' ? param.parameter : param);
					break;
				case 'CatchClause':
					add(node.param);
					break;
			}
			next();
		},
	});
	return { values: names, referenced };
}

/**
 * Whether an identifier that declares no binding uses one, as a value, a type,
 * or a tag, rather than naming a property, an attribute, or a label.
 * @param {any} node
 * @param {any} parent
 * @returns {boolean}
 */
function is_name_use(node, parent) {
	switch (parent?.type) {
		case 'JSXAttribute':
		case 'JSXNamespacedName':
		case 'TSInterfaceDeclaration':
		case 'TSTypeAliasDeclaration':
			return false;
		case 'JSXMemberExpression':
			return node === parent.object;
		case 'TSQualifiedName':
			return node === parent.left;
		case 'TSEnumMember':
			return node === parent.initializer;
		case 'TSPropertySignature':
		case 'TSMethodSignature':
			return parent.computed;
		default:
			return node.type === 'JSXIdentifier' || is_reference(node, parent);
	}
}

/**
 * Finds the module's components and the roots of every function declared
 * `renders C`, and reports the mistakes TypeScript can't see.
 * @param {AST.Program} program the source program
 * @param {TransformContext} transform_context
 * @returns {RenderTypes}
 */
export function analyze_render_types(program, transform_context) {
	const source = transform_context.source ?? '';
	/** @type {RenderTypes} */
	const result = {
		mentions: /\brenders\b/.test(source),
		components: new Map(),
		...(transform_context.typeOnly
			? collect_names(program)
			: { values: new Set(), referenced: new Set() }),
		roots: new Map(),
	};

	for (const statement of program.body) {
		for (const { name, fn } of declared_functions(statement)) {
			if (is_component_name(name) && has_jsx_output(fn)) {
				result.components.set(name, { renders: null });
			}
		}
	}
	if (!result.mentions) return result;

	/** @param {any} node @param {any} diagnostic */
	const report = (node, diagnostic) =>
		error(
			diagnostic,
			transform_context.filename,
			node,
			transform_context.errors,
			transform_context.comments,
		);

	/** @type {Map<any, string>} */
	const declared = new Map();
	for (const statement of program.body) {
		for (const { name, fn } of declared_functions(statement)) declared.set(fn, name);
	}

	walk(/** @type {AST.Node} */ (program), null, {
		/** @param {any} node */
		_(node, { next }) {
			if (
				is_render_type(node) &&
				!render_targets(/** @type {AST.TypeNode} */ (node.typeAnnotation))
			) {
				report(node.typeAnnotation ?? node, TSRX_ERRORS.RENDER_TYPE_TARGET);
			}
			const return_type = node.returnType?.typeAnnotation;
			if (
				return_type &&
				(node.type === 'FunctionDeclaration' ||
					node.type === 'FunctionExpression' ||
					node.type === 'ArrowFunctionExpression')
			) {
				if (is_render_type(return_type)) {
					const target = /** @type {AST.TypeNode} */ (return_type.typeAnnotation);
					if (render_targets(target)) {
						const name = declared.get(node);
						const component = name && result.components.get(name);
						if (component) component.renders = target;
						collect_roots(node, target, source, result, report);
					}
				} else {
					walk(return_type, null, {
						/** @param {any} inner */
						_(inner, { next }) {
							if (is_render_type(inner)) report(inner, TSRX_ERRORS.RENDER_TYPE_RETURN);
							else next();
						},
					});
				}
			}
			next();
		},
	});

	report_cycles(result, report);
	return result;
}

/**
 * Records the root element of every path through `fn`, which is declared
 * `renders target`, and reports a path whose root isn't one component element.
 * @param {any} fn
 * @param {AST.TypeNode} target
 * @param {string} source
 * @param {RenderTypes} result
 * @param {(node: any, diagnostic: any) => void} report
 */
function collect_roots(fn, target, source, result, report) {
	const target_text = source.slice(
		/** @type {any} */ (target).start,
		/** @type {any} */ (target).end,
	);

	/** @param {any} node */
	const root = (node) => {
		if (node.type === 'JSXElement' && is_component_element(node)) {
			result.roots.set(node.start, { target, tag: tag_text(node.openingElement.name) });
		} else {
			report(node, TSRX_ERRORS.RENDER_TYPE_ROOT(target_text));
		}
	};

	/** @param {any} node @param {any} empty_at */
	const output = (node, empty_at) => {
		if (!node) {
			report(empty_at, TSRX_ERRORS.RENDER_TYPE_EMPTY(target_text));
			return;
		}
		switch (node.type) {
			case 'JSXCodeBlock':
				output(node.render, node);
				return;
			case 'JSXIfExpression':
				block(node.consequent);
				if (node.alternate?.type === 'JSXIfExpression') output(node.alternate, node);
				else if (node.alternate) block(node.alternate);
				else report(node, TSRX_ERRORS.RENDER_TYPE_EMPTY(target_text));
				return;
			case 'JSXSwitchExpression':
				for (const switch_case of node.cases) {
					for (const consequent of switch_case.consequent) block(consequent);
				}
				if (!node.cases.some((/** @type {any} */ switch_case) => switch_case.test === null)) {
					report(node, TSRX_ERRORS.RENDER_TYPE_EMPTY(target_text));
				}
				return;
			case 'JSXTryExpression':
				block(node.block);
				if (node.pending) block(node.pending);
				if (node.handler) block(node.handler.body);
				return;
			default:
				root(node);
		}
	};

	/** @param {any} node */
	const block = (node) => {
		if (node?.type !== 'BlockStatement') {
			output(node, node);
			return;
		}
		const outputs = node.body.filter(is_output_node);
		if (outputs.length > 1) {
			report(outputs[1], TSRX_ERRORS.RENDER_TYPE_ROOT(target_text));
			return;
		}
		output(outputs[0], node);
	};

	/** @param {any} node @param {any} empty_at */
	const returned = (node, empty_at) => {
		const value = unwrap_expression(node);
		if (!value) {
			report(empty_at, TSRX_ERRORS.RENDER_TYPE_EMPTY(target_text));
		} else if (value.type === 'ConditionalExpression') {
			returned(value.consequent, value);
			returned(value.alternate, value);
		} else {
			output(value, value);
		}
	};

	if (fn.body?.type === 'JSXCodeBlock') {
		output(fn.body.render, fn.body);
	} else if (fn.expression) {
		returned(fn.body, fn.body);
	} else {
		walk(/** @type {AST.Node} */ (fn.body), null, {
			/** @param {any} node */
			_(node, { next }) {
				if (
					node.type === 'FunctionDeclaration' ||
					node.type === 'FunctionExpression' ||
					node.type === 'ArrowFunctionExpression' ||
					node.type === 'ClassBody'
				) {
					return;
				}
				if (node.type === 'ReturnStatement') {
					returned(node.argument, node);
					return;
				}
				next();
			},
		});
		// TypeScript would report this on the return type, which the output drops.
		if (fn.body && completes(fn.body)) {
			report(fn.returnType.typeAnnotation, TSRX_ERRORS.RENDER_TYPE_EMPTY(target_text));
		}
	}
}

/**
 * Whether code after a statement can run: whether it can end without a
 * `return`, a `throw`, or a jump.
 * @param {any} node
 * @returns {boolean}
 */
function completes(node) {
	switch (node.type) {
		case 'ReturnStatement':
		case 'ThrowStatement':
		case 'BreakStatement':
		case 'ContinueStatement':
			return false;
		case 'BlockStatement':
			return node.body.every(completes);
		case 'IfStatement':
			return !node.alternate || completes(node.consequent) || completes(node.alternate);
		case 'TryStatement':
			if (node.finalizer && !completes(node.finalizer)) return false;
			return completes(node.block) || (node.handler !== null && completes(node.handler.body));
		case 'SwitchStatement': {
			const { cases } = node;
			return (
				!cases.some((/** @type {any} */ switch_case) => switch_case.test === null) ||
				cases.some(has_break) ||
				cases[cases.length - 1].consequent.every(completes)
			);
		}
		case 'WhileStatement':
		case 'DoWhileStatement':
			return node.test.value !== true || has_break(node.body);
		case 'ForStatement':
			return (node.test !== null && node.test.value !== true) || has_break(node.body);
		case 'LabeledStatement':
			return completes(node.body) || has_break(node.body, node.label.name);
		default:
			return true;
	}
}

/**
 * Whether a `break` in `node` leaves the loop or `switch` around it, or the
 * statement labelled `label`.
 * @param {any} node
 * @param {string} [label]
 * @returns {boolean}
 */
function has_break(node, label) {
	let found = false;
	walk(node, null, {
		/** @param {any} inner */
		_(inner, { next }) {
			if (found || /Function|ClassBody/.test(inner.type)) return;
			if (inner.type === 'BreakStatement') {
				found = label === undefined ? !inner.label : inner.label?.name === label;
				return;
			}
			// An unlabelled `break` in here leaves this loop or `switch` instead.
			if (
				label === undefined &&
				inner !== node &&
				/^(For|ForIn|ForOf|While|DoWhile|Switch)Statement$/.test(inner.type)
			) {
				return;
			}
			next();
		},
	});
	return found;
}

/**
 * A JSX tag as written, without spaces: `Header`, `ui.Header`.
 * @param {any} name
 * @returns {string}
 */
function tag_text(name) {
	return name.type === 'JSXMemberExpression'
		? `${tag_text(name.object)}.${tag_text(name.property)}`
		: name.name;
}

/**
 * Whether a node in a template block renders, rather than sets up.
 * @param {any} node
 * @returns {boolean}
 */
function is_output_node(node) {
	if (node.type === 'JSXText') return node.value.trim() !== '';
	return node.type.startsWith('JSX') && node.type !== 'JSXStyleElement';
}

/**
 * Reports a component that, through the `renders` types of this module's
 * components, is declared to render itself.
 * @param {RenderTypes} result
 * @param {(node: any, diagnostic: any) => void} report
 */
function report_cycles(result, report) {
	for (const [name, component] of result.components) {
		/** @type {Set<string>} */
		const seen = new Set();
		/** @type {string | null} */
		let current = name;
		while (current && !seen.has(current)) {
			seen.add(current);
			const targets = /** @type {any[] | null} */ (
				result.components.get(current)?.renders
					? render_targets(/** @type {any} */ (result.components.get(current)).renders)
					: null
			);
			const next = targets?.length === 1 ? targets[0].typeName : null;
			current = next?.type === 'Identifier' ? next.name : null;
			if (current === name) {
				report(component.renders, TSRX_ERRORS.RENDER_TYPE_CYCLE(name));
				break;
			}
		}
	}
}

/**
 * `typeof A | typeof B` for the names a `renders` type points at, keeping
 * their positions when `mapped`, so hover and errors land on them.
 * @param {AST.TypeNode} target
 * @param {boolean} mapped
 * @returns {AST.TypeNode}
 */
function type_queries(target, mapped) {
	const queries = /** @type {AST.TSTypeReference[]} */ (render_targets(target)).map((reference) =>
		b.ts_type_query(
			/** @type {any} */ (mapped ? reference.typeName : without_positions(reference.typeName)),
		),
	);
	return queries.length === 1
		? queries[0]
		: /** @type {AST.TypeNode} */ ({ type: 'TSUnionType', types: queries, metadata: { path: [] } });
}

/**
 * @param {string} name
 * @param {AST.TypeNode} argument
 * @returns {AST.TSTypeReference}
 */
function type_reference(name, argument) {
	return b.ts_type_reference(b.id(name), b.ts_type_parameter_instantiation([argument]));
}

/**
 * `null! as type`
 * @param {AST.TypeNode} type
 * @returns {AST.Expression}
 */
function value_of(type) {
	return b.ts_as(
		/** @type {any} */ ({
			type: 'TSNonNullExpression',
			expression: b.literal(null),
			metadata: { path: [] },
		}),
		type,
	);
}

/**
 * `{ readonly [symbol]: true }`
 * @param {string} symbol
 * @returns {AST.TypeNode}
 */
function brand_type(symbol) {
	return /** @type {any} */ ({
		type: 'TSTypeLiteral',
		members: [
			{
				type: 'TSPropertySignature',
				key: b.id(symbol),
				computed: true,
				readonly: true,
				optional: false,
				typeAnnotation: b.ts_type_annotation(b.ts_literal_type(b.literal(true))),
				metadata: { path: [] },
			},
		],
		metadata: { path: [] },
	});
}

/**
 * The tag of a JSX element as an expression, which borrows the tag's position
 * for errors only.
 * @param {any} name
 * @returns {AST.Expression}
 */
function tag_expression(name) {
	if (name.type === 'JSXMemberExpression') {
		return b.member(tag_expression(name.object), tag_expression(name.property));
	}
	const id = b.id(name.name);
	if (name.loc) {
		id.loc = name.loc;
		/** @type {any} */ (id).start = name.start;
		/** @type {any} */ (id).end = name.end;
		id.metadata = { path: [], verify_only: true, source_length: name.end - name.start };
	}
	return id;
}

/**
 * Rewrites the printed program's `renders` types: to `unknown` in a build, and
 * in the type-only output to the brands TypeScript checks them with.
 * @param {AST.Program} program the printed program, which this doesn't change
 * @param {RenderTypes} render_types
 * @param {TransformContext} transform_context
 * @returns {AST.Program}
 */
export function project_render_types(program, render_types, transform_context) {
	if (!transform_context.typeOnly && !render_types.mentions) return program;
	if (render_types.components.size === 0 && !render_types.mentions) return program;
	const type_only = transform_context.typeOnly;
	/** @type {Set<string>} the helpers the output uses */
	const used = new Set();

	/**
	 * A function declared `renders C` loses its return type: a build has no
	 * use for it, and in the type-only output its roots are checked instead.
	 * Specific visitors, not `_`: only theirs get the rewritten node from `next`.
	 * @param {any} node
	 * @param {{ next: () => any }} context
	 */
	const function_visitor = (node, { next }) => {
		const changed = next() ?? node;
		return is_render_type(node.returnType?.typeAnnotation)
			? { ...changed, returnType: null }
			: changed === node
				? undefined
				: changed;
	};

	const projected = /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (program), null, {
			/** @param {any} node */
			TSTypeOperator(node, { next, path }) {
				if (!is_render_type(node)) return next();
				// `function_visitor` removes a function's own return type.
				const annotation = /** @type {any} */ (path.at(-1));
				if (annotation && /** @type {any} */ (path.at(-2))?.returnType === annotation) return;
				// A target the analysis reported is `unknown`, so it adds no errors of its own.
				const target = /** @type {AST.TypeNode} */ (node.typeAnnotation);
				if (!type_only || !render_targets(target)) return b.ts_keyword_type('unknown');
				used.add('renders');
				return type_reference('__TsrxRenders', type_queries(target, true));
			},
			FunctionDeclaration: function_visitor,
			FunctionExpression: function_visitor,
			ArrowFunctionExpression: function_visitor,
			/** @param {any} node */
			JSXElement(node, { next, path }) {
				const changed = next() ?? node;
				if (
					type_only &&
					typeof node.start === 'number' &&
					is_component_element(node) &&
					render_types.values.has(tag_text(node.openingElement.name).split('.', 1)[0])
				) {
					const root = render_types.roots.get(node.start);
					const target =
						root && root.tag === tag_text(node.openingElement.name) ? root.target : undefined;
					const branded = brand_element(changed, target, path, used);
					if (branded) return branded;
				}
				return changed === node ? undefined : changed;
			},
		})
	);
	if (!type_only) return projected;

	// What this adds goes at the end, so the authored code keeps its lines, and
	// the first `function` or `<>` in the output is still an authored one.
	/** @type {AST.Statement[]} */
	const added = [];
	const body = projected.body.map((statement) =>
		brand_components(statement, render_types, added, used, transform_context.isolatedDeclarations),
	);
	return { ...projected, body: [...body, ...helper_statements(used), ...added] };
}

/**
 * Brands an element of a component where its value can reach a prop, and
 * checks a root of a function declared `renders C`.
 * @param {any} element
 * @param {AST.TypeNode | undefined} target the `C` this element is a root for
 * @param {AST.Node[]} path
 * @param {Set<string>} used the helpers the output uses
 * @returns {any}
 */
function brand_element(element, target, path, used) {
	const parent = /** @type {any} */ (path.at(-1));
	const in_children = parent?.type === 'JSXElement' || parent?.type === 'JSXFragment';
	/** @type {AST.Expression | null} */
	let expression = null;

	if (target) {
		// `__tsrx_root<__TsrxRendersOf<typeof C>>(Tag)`: TypeScript reports a
		// mismatch on the argument, which borrows the tag's position.
		const check = {
			...b.call('__tsrx_root', tag_expression(element.openingElement.name)),
			typeArguments: b.ts_type_parameter_instantiation([
				type_reference('__TsrxRendersOf', type_queries(target, false)),
			]),
		};
		expression = b.parenthesized(b.sequence([check, element]));
		used.add('root');
	} else if (in_children ? is_component_element(parent) : reaches_prop(path)) {
		expression = b.call('__tsrx_element', tag_expression(element.openingElement.name), element);
		used.add('element');
	}

	if (!expression) return null;
	return in_children
		? { type: 'JSXExpressionContainer', expression, metadata: { path: [] } }
		: expression;
}

/**
 * Whether an element at the end of `path` is a prop's value, a component's
 * child, or a local constant's value, rather than a value a function returns.
 * @param {AST.Node[]} path
 * @returns {boolean}
 */
function reaches_prop(path) {
	for (let i = path.length - 1; i >= 0; i -= 1) {
		const node = /** @type {any} */ (path[i]);
		switch (node.type) {
			case 'ConditionalExpression':
			case 'LogicalExpression':
			case 'ParenthesizedExpression':
			case 'TSAsExpression':
			case 'TSSatisfiesExpression':
			case 'TSNonNullExpression':
				continue;
			case 'JSXExpressionContainer': {
				const parent = /** @type {any} */ (path[i - 1]);
				return parent?.type === 'JSXAttribute' || is_component_element(parent);
			}
			case 'VariableDeclarator': {
				const declaration = /** @type {any} */ (path[i - 1]);
				return declaration?.kind === 'const' && path[i - 2]?.type !== 'ExportNamedDeclaration';
			}
			default:
				return false;
		}
	}
	return false;
}

/**
 * Brands the components a module-level statement declares. What that adds goes
 * to `added`, for the end of the module, except that a constant that isn't a
 * function (Vue's `defineVaporComponent(…)`) is wrapped in place.
 *
 * - A function gets a `namespace` that merges with it. An assignment would
 *   count as a use, so TypeScript would no longer report an unused function.
 * - No namespace can merge with a default export or a constant, so those get
 *   an assignment, as in `App.__tsrx_brand = …`.
 * - `isolatedDeclarations` rejects that assignment, so there they get no brand,
 *   and neither does a constant with a type annotation.
 * @param {any} statement
 * @param {RenderTypes} render_types
 * @param {AST.Statement[]} added
 * @param {Set<string>} used the helpers the output uses
 * @param {boolean} isolated_declarations
 * @returns {any}
 */
function brand_components(statement, render_types, added, used, isolated_declarations) {
	const exported = statement.type === 'ExportNamedDeclaration';
	const wrapper = exported || statement.type === 'ExportDefaultDeclaration' ? statement : null;
	/** @type {any} */
	const declaration = wrapper ? wrapper.declaration : statement;

	/**
	 * Declares the component's `unique symbol`, and returns the types of its
	 * brand properties: `__tsrx_brand`, and `__tsrx_renders` for a component
	 * declared `renders C`.
	 * @param {string} name
	 * @returns {[string, AST.TypeNode][]}
	 */
	const brand = (name) => {
		const symbol = `__tsrx_brand_${name}`;
		added.push(
			declare_constant(
				symbol,
				/** @type {any} */ ({
					type: 'TSTypeOperator',
					operator: 'unique',
					typeAnnotation: b.ts_keyword_type('symbol'),
					metadata: { path: [] },
				}),
				true,
			),
		);
		/** @type {[string, AST.TypeNode][]} */
		const properties = [['__tsrx_brand', brand_type(symbol)]];
		const renders = render_types.components.get(name)?.renders;
		if (renders) {
			used.add('target');
			properties.push([
				'__tsrx_renders',
				type_reference('__TsrxComponent', type_queries(renders, true)),
			]);
		}
		return properties;
	};

	/** @param {string} name */
	const assign_brand = (name) => {
		for (const [property, type] of brand(name)) {
			added.push(b.stmt(b.assignment('=', b.member(b.id(name), b.id(property)), value_of(type))));
		}
	};

	if (declaration?.type === 'FunctionDeclaration') {
		const name = declaration.id?.name;
		if (!render_types.components.has(name)) return statement;
		if (wrapper && !exported) {
			if (!isolated_declarations) assign_brand(name);
			return statement;
		}
		const namespace = /** @type {any} */ ({
			type: 'TSModuleDeclaration',
			id: b.id(name),
			kind: 'namespace',
			declare: true,
			body: {
				type: 'TSModuleBlock',
				body: brand(name).map(([property, type]) => declare_constant(property, type, false)),
				metadata: { path: [] },
			},
			metadata: { path: [] },
		});
		added.push(
			exported
				? /** @type {any} */ ({
						type: 'ExportNamedDeclaration',
						declaration: namespace,
						specifiers: [],
						source: null,
						attributes: [],
						metadata: { path: [] },
					})
				: namespace,
		);
		return statement;
	}
	if (declaration?.type !== 'VariableDeclaration') return statement;

	let changed = false;
	const declarators = declaration.declarations.map((/** @type {any} */ declarator) => {
		const name = declarator.id.name;
		if (
			declarator.id.type !== 'Identifier' ||
			declarator.id.typeAnnotation ||
			isolated_declarations ||
			!render_types.components.has(name)
		) {
			return declarator;
		}
		const init = unwrap_expression(declarator.init);
		if (init?.type === 'ArrowFunctionExpression' || init?.type === 'FunctionExpression') {
			if (exported || render_types.referenced.has(name)) assign_brand(name);
			return declarator;
		}
		// An interface, which declaration emit can name.
		const info = `__tsrx_${name}`;
		const members = brand(name).map(([property, type]) => ({
			...b.ts_property_signature(b.id(property), b.ts_type_annotation(type)),
			readonly: true,
		}));
		added.push(
			/** @type {any} */ ({
				type: 'TSInterfaceDeclaration',
				id: b.id(info),
				typeParameters: null,
				extends: [],
				body: { type: 'TSInterfaceBody', body: members, metadata: { path: [] } },
				metadata: { path: [] },
			}),
		);
		changed = true;
		used.add('component');
		return {
			...declarator,
			// The component goes last, where it keeps its indentation.
			init: b.call('__tsrx_component', value_of(b.ts_type_reference(b.id(info))), declarator.init),
		};
	});

	if (!changed) return statement;
	const next_declaration = { ...declaration, declarations: declarators };
	return wrapper ? { ...wrapper, declaration: next_declaration } : next_declaration;
}

/**
 * `const name: type;`, in a `declare` statement of its own when `declared`.
 * @param {string} name
 * @param {AST.TypeNode} type
 * @param {boolean} declared
 * @returns {any}
 */
function declare_constant(name, type, declared) {
	const id = b.id(name);
	id.typeAnnotation = b.ts_type_annotation(type);
	return { ...b.declaration('const', [b.declarator(id)]), declare: declared };
}
