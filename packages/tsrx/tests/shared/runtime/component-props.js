import { describe, expect, it } from 'vitest';
import Page, {
	AllProps,
	ChildrenDefault,
	Defaults,
	Names,
	Patterns,
	Rest,
	RestPattern,
	Scopes,
	Tags,
	tags,
} from './component-props-components.tsrx';

/**
 * The component, the props it mounts with, the text it shows, and pairs of
 * the props it is then passed and the text it shows for them.
 *
 * @type {Array<[any, Record<string, unknown>, string, ...Array<[Record<string, unknown>, string]>]>}
 */
const cases = [
	[
		Names,
		{ title: 'a', 'aria-label': 'b' },
		'a undefined b none',
		[{ title: 'c', hint: 'd', 'aria-label': 'e', 'data-tone': 'f' }, 'c d e f'],
		[{ title: 'c' }, 'c undefined undefined none'],
	],
	[
		Defaults,
		{},
		'm false -1 plain 0',
		[{ size: 'l' }, 'l true -1 plain 0'],
		[{ size: 'l', wide: false, step: 2, tone: 'loud', items: ['a'] }, 'l false 2 loud 1'],
		[{ size: undefined, step: undefined, tone: undefined }, 'm false -1 plain 0'],
	],
	[
		Patterns,
		{ point: { x: 1, at: { y: 2 } } },
		'1 2 1 2  a a 0',
		[
			{ point: { x: 3, at: { y: 4 } }, range: { min: 5, a: 0, b: 0 }, pair: ['c', 'd', 'e'] },
			'3 4 5 8 a,b c d 1',
		],
		[{ point: { x: 3, at: { y: 4 } }, range: { min: 5, max: 6 } }, '3 4 5 6  a a 0'],
	],
	[
		Rest,
		{ title: 'a', id: 'b' },
		'a id',
		[{ title: 'c', id: 'd', lang: 'en' }, 'c id,lang'],
		[{ title: 'c' }, 'c '],
	],
	[
		RestPattern,
		{ title: 'a', id: 'b', name: {} },
		'a b a ',
		[{ title: 'c', id: 'd', name: { first: 'e' }, lang: 'en' }, 'c d e lang'],
	],
	[AllProps, { title: 'a', count: 1 }, 'a 1', [{ title: 'b', count: 2 }, 'b 2']],
	[
		Scopes,
		{ title: 'a', size: 1, items: [{ name: 'x' }, { name: 'y' }] },
		'0x1yaa-x',
		[{ title: 'b', size: 2, items: [{ name: 'z' }] }, '0zbigb-x'],
	],
	[Tags, { text: 'a', tags }, 'aa!', [{ text: 'b', tags }, 'bb!']],
	[
		ChildrenDefault,
		{ 'data-tone': 'a' },
		'plain 1 a',
		[{ label: 'b', range: { min: 2 }, 'data-tone': 'c' }, 'b 2 c'],
		[{ 'data-tone': 'c', children: 'd' }, 'd'],
	],
	[Page, { title: 'a' }, 'a?a', [{ title: 'b' }, 'b?b']],
];

/**
 * Shared runtime suite for the props of `component` declarations across the
 * JSX targets.
 *
 * @param {{
 *   mount: (component: any, props: Record<string, unknown>) =>
 *     Promise<(props: Record<string, unknown>) => Promise<void>>,
 *   container?: () => HTMLElement,
 *   follows?: boolean,
 * }} options `mount` renders the component and returns how to pass it other
 * props. `follows` is whether a component shows those: one that runs once with
 * destructured props, as on Solid, keeps the first.
 */
export function runComponentPropsRuntimeTests({
	mount,
	container = () => /** @type {any} */ (globalThis).container,
	follows = true,
}) {
	describe('component props at runtime', () => {
		it.each(cases)('reads the props of %o', async (Component, props, text, ...updates) => {
			const update = await mount(Component, props);
			expect(container().textContent).toBe(text);
			for (const [next, next_text] of follows ? updates : []) {
				await update(next);
				expect(container().textContent).toBe(next_text);
			}
		});

		it.runIf(follows)('keeps the attributes of the rest up to date', async () => {
			const update = await mount(Rest, { title: 'a', id: 'b' });
			const attributes = () => {
				const element = container().querySelector('p');
				return [element?.id, element?.lang, element?.title];
			};
			expect(attributes()).toEqual(['b', '', '']);
			await update({ title: 'a', id: 'c', lang: 'en' });
			expect(attributes()).toEqual(['c', 'en', '']);
		});
	});
}
