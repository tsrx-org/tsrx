import type { Rule } from 'eslint';
import { get_core_rule, with_report, wrapper_meta } from '../utils/core-rule.js';

const core = get_core_rule('no-unused-vars');

/**
 * Core `no-unused-vars`. Its suggestion for an unused `@for` index deleted
 * only the name, which left `index )`: here it deletes the `; index i` clause.
 * Likewise for a parameter of a `component`, where it left `'aria-label' as `.
 * `ignoreRestSiblings` covers those parameters too, as it does the props a
 * function destructures.
 */
const rule: Rule.RuleModule = {
	meta: wrapper_meta(
		core,
		'Disallow unused variables, with a suggestion that removes an unused `@for` index clause or `component` parameter',
	),
	create(context) {
		return core.create(
			with_report(context, (descriptor) => {
				const { node, messageId } = descriptor as { node?: any; messageId?: string };
				const parameter = component_parameter(node);
				if (
					messageId === 'unusedVar' &&
					context.options[0]?.ignoreRestSiblings &&
					parameter?.local === node &&
					has_rest(parameter.parent.params)
				) {
					return;
				}
				const is_index = node?.parent?.type === 'JSXForExpression' && node.parent.index === node;
				if (!parameter && !is_index) {
					context.report(descriptor);
					return;
				}
				const { sourceCode } = context;
				context.report({
					...descriptor,
					suggest: descriptor.suggest?.map((suggestion) => ({
						...suggestion,
						fix: (fixer) =>
							parameter
								? remove_parameter(sourceCode, fixer, parameter)
								: remove_index_clause(sourceCode, fixer, node),
					})),
				});
			}),
		);
	},
};

/**
 * The parameter of a `component` whose whole binding `name` is, or `null`.
 */
function component_parameter(name: any): any {
	const parent = name?.parent;
	const parameter = parent?.type === 'AssignmentPattern' ? parent.parent : parent;
	return parameter?.parent?.component ? parameter : null;
}

/**
 * Whether a variable takes the props that no parameter names: `...rest`, or
 * `...{ a, ...rest }`, but not `...{ a }`.
 */
function has_rest(params: any[]): boolean {
	const last = params.at(-1);
	if (last?.type !== 'RestElement') return false;
	return last.argument.type !== 'ObjectPattern' || has_rest(last.argument.properties);
}

/**
 * Removes a parameter with the comma before it, or for the first one the comma
 * after it.
 */
function remove_parameter(
	source_code: Rule.RuleContext['sourceCode'],
	fixer: Rule.RuleFixer,
	parameter: Rule.Node,
): Rule.Fix {
	const before = source_code.getTokenBefore(parameter)!;
	const after = source_code.getTokenAfter(parameter)!;
	return fixer.removeRange([
		(before.value === ',' ? before : parameter).range![0],
		(before.value !== ',' && after.value === ',' ? after : parameter).range![1],
	]);
}

/**
 * Removes `; index i`, from the `;` before `index` to the end of the name.
 */
function remove_index_clause(
	source_code: Rule.RuleContext['sourceCode'],
	fixer: Rule.RuleFixer,
	index: Rule.Node,
): Rule.Fix | null {
	const keyword = source_code.getTokenBefore(index);
	const semicolon = keyword && source_code.getTokenBefore(keyword);
	if (keyword?.value !== 'index' || semicolon?.value !== ';') {
		return null;
	}
	return fixer.removeRange([semicolon.range[0], index.range![1]]);
}

export default rule;
