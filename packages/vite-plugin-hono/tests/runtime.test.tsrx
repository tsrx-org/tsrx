import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { use, useState } from 'hono/jsx';
import { createContext, render, useContext } from 'hono/jsx/dom';
import { Style, createCssContext, css } from 'hono/css';
import { create_ref_prop } from '@tsrx/hono/ref';
import { Suspense as ServerSuspense } from '@tsrx/hono/suspense';
import {
	NullishSpreadRefApp,
	NullishSpreadRefInIfApp,
	nullish_spread_ref_nodes,
} from '@tsrx/core/test-harness/runtime/nullish-spread-ref-components.tsrx';
import {
	NestedSpreadRefOrderApp,
	RefBeforeAttributeApp,
	RefBeforeSpreadApp,
	SpreadClearsRefApp,
	SpreadGetterApp,
	SpreadGetterOwnRefApp,
	SpreadGetterRefApp,
	SpreadRefOrderApp,
	SpreadsRefOrderApp,
	spread_ref_order_nodes,
} from '@tsrx/core/test-harness/runtime/spread-ref-order-components.tsrx';
import {
	CallbackSpreadRefApp,
	DeclaratorSpreadRefApp,
	SpreadArgumentSpreadRefApp,
	TemplateCallbackSpreadRefApp,
	TernarySpreadRefApp,
	expression_spread_ref_nodes,
} from '@tsrx/core/test-harness/runtime/expression-spread-ref-components.tsrx';
import {
	GeneratorSpreadRefApp,
	generator_spread_ref_nodes,
} from '@tsrx/core/test-harness/runtime/generator-spread-ref-components.tsrx';
import {
	ArraySecondSpreadRefApp,
	ArraySpreadOwnRefApp,
	ArraySpreadRefApp,
	ArraySpreadRefPropsApp,
	LoneObjectArraySpreadRefApp,
	NestedArraySpreadRefApp,
	ObjectArraySpreadRefApp,
	SingleArraySpreadRefApp,
	array_spread_ref_log,
	array_spread_ref_object,
	array_spread_ref_value,
} from '@tsrx/core/test-harness/runtime/array-spread-ref-components.tsrx';
import {
	ArrayRefApp,
	ArrayRefSpreadApp,
	ArrayRefSpreadRefApp,
	EmptyArrayRefApp,
	FalsyArrayRefApp,
	NestedArrayRefApp,
	ObjectArrayRefApp,
	SingleArrayRefApp,
	SpreadArrayRefApp,
	array_ref_log,
	array_ref_object,
	array_ref_value,
} from '@tsrx/core/test-harness/runtime/array-ref-components.tsrx';
import {
	JsxTextCharactersApp,
	JsxTextEdgeApp,
	JsxTextOnlyApp,
	JsxTextWhitespaceApp,
	jsx_text_braced_value_cases,
	jsx_text_character_cases,
	jsx_text_edge_cases,
	jsx_text_edge_places,
	jsx_text_nbsp_cases,
	jsx_text_whitespace_cases,
} from '@tsrx/core/test-harness/runtime/jsx-text-whitespace-components.tsrx';
import {
	ScriptBodyApp,
	ScriptBracesApp,
	script_body_cases,
} from '@tsrx/core/test-harness/runtime/script-body-components.tsrx';
import {
	ForOfSourceApp,
	ForOfSourceEmptyApp,
	for_of_source_cases,
} from '@tsrx/core/test-harness/runtime/for-of-sources-components.tsrx';
import { runComponentPropsRuntimeTests } from '@tsrx/core/test-harness/runtime/component-props';
import { for_of_head_scope_cases } from '@tsrx/core/test-harness/runtime/for-of-head-scope-components.tsrx';

let container: HTMLDivElement;
let resolveValue: (value: string) => void;
let valuePromise: Promise<string>;

beforeEach(() => {
	container = document.createElement('div');
	document.body.appendChild(container);
	valuePromise = new Promise((resolve) => {
		resolveValue = resolve;
	});
});

afterEach(() => {
	render(null, container);
	document.body.removeChild(container);
});

function Counter() @{
	const [count, setCount] = useState(0);

	<button class="count" onClick={() => setCount((current) => current + 1)}>
		{count}
	</button>
}

function ConditionalLabel() @{
	const [label] = useState('visible');

	<span class="conditional">{label}</span>
}

function ConditionalHook({ visible }: { visible: boolean }) @{
	@if (visible) {
		<ConditionalLabel />
	}
}

type KeyedBranchItem = { id: string; visible: boolean };

function KeyedBranchRow({ item }: { item: KeyedBranchItem }) @{
	const [initial] = useState(item.id);

	<li class="keyed-branch-row">{`${item.id}:${initial}`}</li>
}

function ForKeyedIfApp() @{
	const [items, setItems] = useState<KeyedBranchItem[]>([
		{ id: 'a', visible: true },
		{ id: 'b', visible: true },
	]);

	<>
		<ul>
			@for (const item of items; key item.id) {
				@if (item.visible) {
					<KeyedBranchRow item={item} />
				}
			}
		</ul>
		<button class="reverse-keyed-if" onClick={() => setItems([...items].reverse())}>
			{'reverse'}
		</button>
	</>
}

function ForKeyedSwitchApp() @{
	const [items, setItems] = useState<KeyedBranchItem[]>([
		{ id: 'a', visible: true },
		{ id: 'b', visible: true },
	]);

	<>
		<ul>
			@for (const item of items; key item.id) {
				@switch (item.visible) {
					@case true: {
						<KeyedBranchRow item={item} />
					}
					@default: {
						<li>{'hidden'}</li>
					}
				}
			}
		</ul>
		<button class="reverse-keyed-switch" onClick={() => setItems([...items].reverse())}>
			{'reverse'}
		</button>
	</>
}

function AsyncContent() @{
	const value = use(valuePromise);
	<span class="resolved">{value}</span>
}

function SuspendedApp() @{
	@try {
		<AsyncContent />
	} @pending {
		<p class="pending">{'Loading'}</p>
	}
}

function Broken(): never @{
	throw new Error('boom');
}

function BoundaryApp() @{
	@try {
		<Broken />
	} @catch (error) {
		<p class="error">{error instanceof Error ? error.message : String(error)}</p>
	}
}

function loadOrThrow(): string {
	throw new Error('body boom');
}

function BodyThrowBoundaryApp() @{
	@try {
		const value = loadOrThrow();
		<p class="ok">{value}</p>
	} @catch (error) {
		<p class="error">{error instanceof Error ? error.message : String(error)}</p>
	}
}

function pendingBoom(): string {
	throw new Error('pending boom');
}

function ThrowingPendingOuterCatchApp() @{
	@try {
		<div class="outer">
			@try {
				<AsyncContent />
			} @pending {
				const label = pendingBoom();
				<p class="pending">{label}</p>
			}
		</div>
	} @catch (error) {
		<p class="outer-caught">{(error as Error).message}</p>
	}
}

function EmptyPendingApp() @{
	<div class="empty-pending">
		@try {
			<AsyncContent />
		} @pending {
		} @catch (error) {
			<p class="error">{(error as Error).message}</p>
		}
	</div>
}

const showPending = false;

function NothingPendingApp() @{
	<div class="nothing-pending">
		@try {
			<AsyncContent />
		} @pending {
			@if (showPending) {
				<p class="pending">{'Loading'}</p>
			}
		} @catch (error) {
			<p class="error">{(error as Error).message}</p>
		}
	</div>
}

const ThemeContext = createContext('light');

function ThemeLabel() @{
	<span class="theme">{useContext(ThemeContext)}</span>
}

function ContextApp() @{
	<ThemeContext.Provider value="dark">
		<ThemeLabel />
	</ThemeContext.Provider>
}

function StyledApp() @{
	<div>
		<Style />
		<div
			class={css`
				color: red;
			`}
		>
			{'styled'}
		</div>
	</div>
}

const spread_ref_render_log: string[] = [];

function log_spread_ref(name: string) {
	return (node: HTMLInputElement | null) => {
		spread_ref_render_log.push(`${name}:${node ? 'attach' : 'detach'}`);
	};
}

const own_before_ref = log_spread_ref('own-before');
const own_after_ref = log_spread_ref('own-after');
const own_beside_ref = log_spread_ref('own-beside');
const bag_beside_ref = log_spread_ref('bag-beside');
const swap_first_ref = log_spread_ref('swap-first');
const swap_second_ref = log_spread_ref('swap-second');
const plain_bag = { title: 'bag' };
const ref_bag = { title: 'bag', ref: bag_beside_ref };

function SpreadRefRenderApp() @{
	const [count, setCount] = useState(0);
	const [swapped, setSwapped] = useState(false);

	<>
		<input class="own-before" ref={own_before_ref} {...plain_bag} />
		<input class="own-after" {...plain_bag} ref={own_after_ref} />
		<input class="own-beside" ref={own_beside_ref} data-count={count} {...ref_bag} />
		<input
			class="swap"
			ref={swapped ? swap_second_ref : swap_first_ref}
			{...{ 'data-count': count }}
		/>
		<button class="spread-ref-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button class="spread-ref-swap" onClick={() => setSwapped(true)}>
			{'swap'}
		</button>
	</>
}

const bag_first_ref = log_spread_ref('bag-first');
const bag_second_ref = log_spread_ref('bag-second');
const bag_replaced_ref = log_spread_ref('bag-replaced');
const own_refs_ref = log_spread_ref('own-refs');
const named_ref = create_ref_prop(() => log_spread_ref('named'));
const stable_ref_list = [bag_first_ref, bag_second_ref];

function SpreadRefsRenderApp() @{
	const [count, setCount] = useState(0);
	const [replaced, setReplaced] = useState(false);
	const bag_ref = replaced ? bag_replaced_ref : bag_first_ref;

	<>
		<input
			class="own-refs"
			ref={own_refs_ref}
			{...{ 'data-count': count, ref: bag_ref, extra: named_ref }}
		/>
		<input class="bag-refs" {...{ 'data-count': count, ref: bag_ref, extra: named_ref }} />
		<input class="ref-list" ref={own_refs_ref} {...{ 'data-count': count, ref: stable_ref_list }} />
		<button class="spread-refs-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button class="spread-refs-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

function SpreadRefListRenderApp() @{
	const [count, setCount] = useState(0);
	const [replaced, setReplaced] = useState(false);
	const last_ref = replaced ? bag_replaced_ref : bag_second_ref;

	<>
		<input class="lone-ref-list" {...{ 'data-count': count, ref: [bag_first_ref, last_ref] }} />
		<button class="ref-list-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button class="ref-list-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

function ArrayRefRenderApp() @{
	const [count, setCount] = useState(0);
	const [replaced, setReplaced] = useState(false);
	const last_ref = replaced ? bag_replaced_ref : bag_second_ref;

	<>
		<input class="inline-ref-list" data-count={count} ref={[bag_first_ref, last_ref]} />
		<button class="inline-ref-list-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button class="inline-ref-list-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

let conditional_spread_and_node: HTMLInputElement | null = null;
let conditional_spread_null_node: HTMLInputElement | null = null;

function ConditionalSpreadApp(props: { enabled: boolean }) @{
	<>
		<input class="conditional-spread" {...(props.enabled && { disabled: true })} />
		<input
			class="conditional-spread"
			ref={(node: HTMLInputElement | null) => {
				conditional_spread_and_node = node;
			}}
			{...(props.enabled && { disabled: true })}
		/>
		<input
			class="conditional-spread"
			ref={(node: HTMLInputElement | null) => {
				conditional_spread_null_node = node;
			}}
			{...(props.enabled ? { disabled: true } : null)}
		/>
	</>
}

const SCOPE_HASH = expect.stringMatching(/^tsrx-[0-9a-f]+$/);

type SpreadBag = Record<string, unknown> | null | undefined;

function SpreadClassApp({ bag }: { bag?: SpreadBag }) @{
	<>
		<style>
			span {
				color: rgb(0, 128, 0);
			}
		</style>
		<span data-probe="spread" {...bag} />
		<span data-probe="class-before" class="base" {...bag} />
		<span data-probe="class-name-before" className="base" {...bag} />
		<span data-probe="class-after" {...bag} class="last" />
		<span data-probe="class-name-after" {...bag} className="last" />
	</>
}

function ReactiveSpreadClassApp({ bags }: { bags: SpreadBag[] }) @{
	const [index, setIndex] = useState(0);

	<>
		<style>
			span {
				color: rgb(0, 128, 0);
			}
		</style>
		<span data-probe="spread" {...bags[index]} />
		<span data-probe="class-before" class="base" {...bags[index]} />
		<button data-probe="next" onClick={() => setIndex(index + 1)} />
	</>
}

// Hono DOM applies the last of several class attributes.
function NativeClassAttrs() @{
	<>
		<span data-probe="native-class-class-name" class="a" className="b" />
		<span data-probe="native-class-name-class" className="a" class="b" />
	</>
}

function ScopedClassAttrs() @{
	<>
		<style>
			span {
				color: rgb(0, 128, 0);
			}
		</style>
		<span data-probe="class-class-name" class="a" className="b" />
		<span data-probe="class-name-class" className="a" class="b" />
	</>
}

function ClassAttrsApp() @{
	<>
		<NativeClassAttrs />
		<ScopedClassAttrs />
	</>
}

// Hono types `class` as a string, but untyped code can pass any of these.
type ClassValue = string | number | boolean | null | undefined;

function NativeClassValue({ value }: { value?: ClassValue }) @{
	<span data-probe="native" class={value as string | undefined} />
}

function ScopedClassValue({ value }: { value?: ClassValue }) @{
	<>
		<style>
			span {
				color: rgb(0, 128, 0);
			}
		</style>
		<span data-probe="scoped" class={value as string | undefined} />
	</>
}

function ClassValueApp({ value }: { value?: ClassValue }) @{
	<>
		<NativeClassValue value={value} />
		<ScopedClassValue value={value} />
	</>
}

// Its own context, so its style sheet isn't one an earlier test cached.
const css_context = createCssContext({ id: 'tsrx-scoped-css' });
const css_red = () => css_context.css`
	color: rgb(255, 0, 0);
`;

function NativeCssClasses() @{
	<div>
		<span data-probe="native-css-attribute" class={css_red()} />
		<span data-probe="native-css-spread" {...{ class: css_red() }} />
		<span data-probe="native-css-cx" class={css_context.cx(css_red(), 'extra')} />
	</div>
}

function ScopedCssClasses() @{
	<div>
		<style>
			span {
				margin: 0;
			}
		</style>
		<span data-probe="css-attribute" class={css_red()} />
		<span data-probe="css-spread" {...{ class: css_red() }} />
		<span data-probe="css-cx" class={css_context.cx(css_red(), 'extra')} />
	</div>
}

function CssClassesApp() @{
	<div>
		<css_context.Style />
		<NativeCssClasses />
		<ScopedCssClasses />
	</div>
}

function class_list(probe: string): string[] {
	return Array.from((container.querySelector(`[data-probe="${probe}"]`) as HTMLElement).classList);
}

function classes(probe: string): string[] {
	const element = container.querySelector(`[data-probe="${probe}"]`) as HTMLElement;
	return element.className.split(' ');
}

describe('@tsrx/vite-plugin-hono DOM runtime', () => {
	it('renders and updates Hono DOM state', async () => {
		render(<Counter />, container);

		expect(container.innerHTML).toBe('<button class="count">0</button>');
		container.querySelector('button')?.click();
		await Promise.resolve();
		expect(container.innerHTML).toBe('<button class="count">1</button>');
		const button = container.querySelector('button');
		button?.click();
		await Promise.resolve();
		expect(container.querySelector('button')).toBe(button);
		expect(container.textContent).toBe('2');
	});

	it('supports Hono hooks imported from hono/jsx with the DOM renderer', () => {
		render(<ContextApp />, container);

		expect(container.innerHTML).toBe('<span class="theme">dark</span>');
	});

	it('composes Hono css and Style with the DOM target', async () => {
		render(<StyledApp />, container);

		expect(container.querySelector('style')?.id).toBe('hono-css');
		expect(container.textContent).toBe('styled');
		await Promise.resolve();
		expect(container.querySelector('style')?.sheet?.cssRules[0].cssText).toContain('color: red');
	});

	it('keeps a hook component in a TSRX branch stable across renders', async () => {
		render(<ConditionalHook visible={true} />, container);

		expect(container.innerHTML).toBe('<span class="conditional">visible</span>');
		render(<ConditionalHook visible={false} />, container);
		render(<ConditionalHook visible={true} />, container);
		await Promise.resolve();
		expect(container.innerHTML).toBe('<span class="conditional">visible</span>');
	});

	it('uses Hono use and Suspense for @pending', async () => {
		render(<SuspendedApp />, container);

		expect(container.innerHTML).toBe('<p class="pending">Loading</p>');
		resolveValue('ready');
		await Promise.resolve();
		await Promise.resolve();
		expect(container.innerHTML).toBe('<span class="resolved">ready</span>');
	});

	// Like `Suspense` from `hono/jsx`, the server compiler's `Suspense` renders
	// as Hono's DOM `Suspense` under the DOM renderer.
	it('renders the server Suspense as the DOM Suspense', async () => {
		render(
			<ServerSuspense fallback={<p class="pending">{'Loading'}</p>}>
				<AsyncContent />
			</ServerSuspense>,
			container,
		);

		expect(container.innerHTML).toBe('<p class="pending">Loading</p>');
		resolveValue('ready');
		await Promise.resolve();
		await Promise.resolve();
		expect(container.innerHTML).toBe('<span class="resolved">ready</span>');
	});

	it.each([
		['an empty @pending', EmptyPendingApp, 'empty-pending'],
		['a @pending that renders nothing', NothingPendingApp, 'nothing-pending'],
	])('shows nothing for %s while the body suspends', async (_name, App, name) => {
		render(<App />, container);

		expect(container.innerHTML).toBe(`<div class="${name}"></div>`);
		resolveValue('ready');
		await Promise.resolve();
		await Promise.resolve();
		expect(container.innerHTML).toBe(
			`<div class="${name}"><span class="resolved">ready</span></div>`,
		);
	});

	// Hono keeps the @pending body inline, so it throws while the outer @try
	// body renders, before anything suspends. A component fallback would
	// throw inside Hono DOM's Suspense instead, which crashes its renderer.
	it('catches a throw from a @pending body in an enclosing @catch', () => {
		render(<ThrowingPendingOuterCatchApp />, container);

		expect(container.innerHTML).toBe('<p class="outer-caught">pending boom</p>');
	});

	it('renders @catch through Hono DOM ErrorBoundary', () => {
		render(<BoundaryApp />, container);

		expect(container.innerHTML).toBe('<p class="error">boom</p>');
	});

	it('catches a throw from a @try body setup statement', () => {
		render(<BodyThrowBoundaryApp />, container);

		expect(container.innerHTML).toBe('<p class="error">body boom</p>');
	});

	// oxc, which compiles the target's JSX, trims a non-breaking space at the
	// edge of a line, like TypeScript
	for (const [label, selector, html] of [
		...jsx_text_whitespace_cases,
		...jsx_text_nbsp_cases.map(
			([label, selector, , trimmed]) => [label, selector, trimmed] as const,
		),
	]) {
		it(`renders ${label} like TSX`, () => {
			render(<JsxTextWhitespaceApp />, container);

			expect(container.querySelector(selector)?.innerHTML).toBe(html);
		});
	}

	for (const [label, selector, braced] of jsx_text_braced_value_cases) {
		it(`renders ${label} like the same markup in a braced value`, () => {
			render(<JsxTextWhitespaceApp />, container);

			const html = container.querySelector(selector)?.innerHTML;
			expect(html).toBeTypeOf('string');
			expect(html).toBe(container.querySelector(braced)?.innerHTML);
		});
	}

	for (const [label, selector, text] of jsx_text_character_cases) {
		it(`renders ${label} like TSX`, () => {
			render(<JsxTextCharactersApp />, container);

			expect(container.querySelector(selector)?.textContent).toBe(text);
		});
	}

	// Edge whitespace renders as written in a children list and in each place
	// a `{…}` holds the element (#1351)
	for (const [label, name, text] of jsx_text_edge_cases) {
		for (const [place, suffix] of jsx_text_edge_places) {
			it(`renders ${label} at the edges of ${place} as written`, () => {
				render(<JsxTextEdgeApp />, container);

				expect(container.querySelector(`.${name}-${suffix}`)?.textContent).toBe(text);
			});
		}
	}

	// An element's only text, with edge whitespace, is one child (#1368)
	it('gives a `<textarea>` its edge whitespace as one child', () => {
		render(<JsxTextOnlyApp />, container);

		expect(container.querySelector<HTMLTextAreaElement>('.only-text-textarea')?.value).toBe(' a ');
	});

	it('gives a `<textarea>` its text over lines as one child, with its lines joined', () => {
		render(<JsxTextOnlyApp />, container);

		expect(container.querySelector<HTMLTextAreaElement>('.only-text-textarea-lines')?.value).toBe(
			' a b ',
		);
	});

	it('gives a `<textarea>` an `&` before a name as one child', () => {
		render(<JsxTextOnlyApp />, container);

		expect(
			container.querySelector<HTMLTextAreaElement>('.only-text-textarea-ampersand')?.value,
		).toBe(' R&D ');
	});

	it("reads a name the parser doesn't decode as TypeScript does", () => {
		render(<JsxTextOnlyApp />, container);

		expect(container.querySelector('.only-text-html-name')?.textContent).toBe(' &check; ');
	});

	it('reads its character references as TypeScript does', () => {
		render(<JsxTextOnlyApp />, container);

		expect(container.querySelector('.only-text-references')?.textContent).toBe(' \u2329\n ');
	});

	it('gives a component its edge whitespace as one string', () => {
		render(<JsxTextOnlyApp />, container);

		expect(container.querySelector('.only-text-component')?.textContent).toBe(' A ');
	});

	it('gives a component its text over lines as one string', () => {
		render(<JsxTextOnlyApp />, container);

		expect(
			container.querySelector('.only-text-component-lines .only-text-component')?.textContent,
		).toBe(' A B ');
	});

	// `@for` walks its source the way `for...of` does.
	for (const [label, make, rows] of for_of_source_cases) {
		it(`renders the items of ${label} in @for`, () => {
			render(<ForOfSourceApp items={make()} />, container);
			expect(
				Array.from(container.querySelectorAll('.for-of-source li'), (li) => li.textContent),
			).toEqual(rows);
		});

		it(`renders ${label} in @for with @empty`, () => {
			render(<ForOfSourceEmptyApp items={make()} />, container);
			expect(
				Array.from(container.querySelectorAll('.for-of-source-empty li'), (li) => li.textContent),
			).toEqual(rows.length > 0 ? rows : ['empty']);
		});
	}

	// An `@for` body can declare the head's names again (#1325), and a default
	// in the item's pattern can read the index (#1312).
	for (const [label, App, list, rows, expected] of for_of_head_scope_cases) {
		it(`renders @for with ${label}`, () => {
			const Component = App as (props: { rows: unknown[] }) => any;
			render(<Component rows={rows} />, container);
			expect(Array.from(container.querySelectorAll(`.${list} li`), (li) => li.textContent)).toEqual(
				expected,
			);
		});
	}

	// A raw-text `<script>` body renders as written (#708).
	for (const [label, selector, text] of script_body_cases) {
		it(`renders a script with ${label} as written`, () => {
			render(selector === '.script-braces' ? <ScriptBracesApp /> : <ScriptBodyApp />, container);

			const script = container.querySelector(`${selector} > script`);
			expect(script?.textContent).toBe(text);
			expect(script?.childNodes.length).toBe(1);
		});
	}

	for (const [label, App, selector] of [
		['', NullishSpreadRefApp, '.nullish-spread-ref'],
		[' inside @if', NullishSpreadRefInIfApp, '.nullish-spread-ref-if'],
	] as const) {
		it(`spreads a nullish props bag beside an explicit ref${label}`, () => {
			for (const bag of [undefined, null]) {
				nullish_spread_ref_nodes.length = 0;
				render(<App bag={bag} />, container);

				const input = container.querySelector(selector);
				expect(input).toBeInstanceOf(HTMLInputElement);
				expect(nullish_spread_ref_nodes).toEqual([input]);
				render(null, container);
			}
		});
	}

	for (const [label, App, selector, refCalls] of [
		['a spread between attributes', SpreadRefOrderApp, '.spread-ref-order', 1],
		['a spread on a nested element', NestedSpreadRefOrderApp, '.nested-spread-ref-order', 1],
		['two spreads, one carrying a ref', SpreadsRefOrderApp, '.spreads-ref-order', 2],
	] as const) {
		it(`keeps authored attribute order beside a ref: ${label}`, () => {
			spread_ref_order_nodes.length = 0;
			render(<App />, container);

			const element = container.querySelector(selector);
			const values = ['data-first', 'data-second', 'data-third'].map(
				(name) => element?.closest(`[${name}]`)?.getAttribute(name) ?? null,
			);
			expect(values).toEqual(['1', '2', '3']);
			expect(spread_ref_order_nodes).toEqual(Array(refCalls).fill(element));
		});
	}

	for (const [label, App, selector, refCalls] of [
		['without a ref', SpreadGetterApp, '.spread-getter', 0],
		['beside a ref', SpreadGetterRefApp, '.spread-getter-ref', 1],
		['whose bag carries a ref', SpreadGetterOwnRefApp, '.spread-getter-own-ref', 1],
	] as const) {
		it(`reads a spread getter once ${label}`, () => {
			spread_ref_order_nodes.length = 0;
			render(<App />, container);

			const element = container.querySelector(selector);
			expect(element?.getAttribute('title')).toBe('1');
			expect(element?.getAttribute('data-reads')).toBe('1');
			expect(spread_ref_order_nodes).toEqual(Array(refCalls).fill(element));
		});
	}

	it("lets a later spread's `ref: undefined` clear an earlier spread's ref", () => {
		spread_ref_order_nodes.length = 0;
		render(<SpreadClearsRefApp />, container);

		expect(container.querySelector('.spread-clears-ref')).not.toBeNull();
		expect(spread_ref_order_nodes).toEqual([]);
	});

	for (const [label, App, selector, refCalls] of [
		['a spread', RefBeforeSpreadApp, '.ref-before-spread', 2],
		['a later attribute', RefBeforeAttributeApp, '.ref-before-attribute', 1],
	] as const) {
		it(`evaluates a ref before ${label} in authored order`, () => {
			spread_ref_order_nodes.length = 0;
			render(<App />, container);

			const element = container.querySelector(selector);
			expect(element?.getAttribute('data-ready')).toBe('true');
			expect(spread_ref_order_nodes).toEqual(Array(refCalls).fill(element));
		});
	}

	it('applies refs beside a host spread again only when a ref changes', async () => {
		async function click(selector: string) {
			(container.querySelector(selector) as HTMLButtonElement).click();
			await Promise.resolve();
		}

		spread_ref_render_log.length = 0;
		render(<SpreadRefRenderApp />, container);
		expect(spread_ref_render_log).toEqual([
			'own-before:attach',
			'own-after:attach',
			'own-beside:attach',
			'bag-beside:attach',
			'swap-first:attach',
		]);

		spread_ref_render_log.length = 0;
		await click('.spread-ref-rerender');
		await click('.spread-ref-rerender');
		expect(container.querySelector('.spread-ref-rerender')?.textContent).toBe('2');
		expect(container.querySelector('.own-beside')?.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.spread-ref-swap');
		expect(spread_ref_render_log).toEqual(['swap-first:detach', 'swap-second:attach']);
	});

	it("applies a spread bag's several refs again only when one of them changes", async () => {
		async function click(selector: string) {
			(container.querySelector(selector) as HTMLButtonElement).click();
			await Promise.resolve();
		}

		spread_ref_render_log.length = 0;
		render(<SpreadRefsRenderApp />, container);
		expect(spread_ref_render_log).toEqual([
			'own-refs:attach',
			'bag-first:attach',
			'named:attach',
			'bag-first:attach',
			'named:attach',
			'own-refs:attach',
			'bag-first:attach',
			'bag-second:attach',
		]);

		spread_ref_render_log.length = 0;
		await click('.spread-refs-rerender');
		await click('.spread-refs-rerender');
		expect(container.querySelector('.spread-refs-rerender')?.textContent).toBe('2');
		expect(container.querySelector('.bag-refs')?.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.spread-refs-replace');
		expect(spread_ref_render_log).toEqual([
			'own-refs:detach',
			'bag-first:detach',
			'named:detach',
			'own-refs:attach',
			'bag-replaced:attach',
			'named:attach',
			'bag-first:detach',
			'named:detach',
			'bag-replaced:attach',
			'named:attach',
		]);
	});

	it("applies a spread bag's lone ref list again only when one of its refs changes", async () => {
		async function click(selector: string) {
			(container.querySelector(selector) as HTMLButtonElement).click();
			await Promise.resolve();
		}

		spread_ref_render_log.length = 0;
		render(<SpreadRefListRenderApp />, container);
		expect(spread_ref_render_log).toEqual(['bag-first:attach', 'bag-second:attach']);

		spread_ref_render_log.length = 0;
		await click('.ref-list-rerender');
		await click('.ref-list-rerender');
		expect(container.querySelector('.lone-ref-list')?.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.ref-list-replace');
		expect(spread_ref_render_log).toEqual([
			'bag-first:detach',
			'bag-second:detach',
			'bag-first:attach',
			'bag-replaced:attach',
		]);
	});

	for (const [label, App, selector, title, calls] of [
		["the bag's only ref", ArraySpreadRefApp, '.array-spread-ref', null, ['first', 'second']],
		[
			'beside other props',
			ArraySpreadRefPropsApp,
			'.array-spread-ref-props',
			'bag',
			['first', 'second'],
		],
		[
			'in a second spread',
			ArraySecondSpreadRefApp,
			'.array-second-spread-ref',
			'bag',
			['first', 'second'],
		],
		[
			'nested in a list',
			NestedArraySpreadRefApp,
			'.nested-array-spread-ref',
			null,
			['first', 'second'],
		],
		['of one ref', SingleArraySpreadRefApp, '.single-array-spread-ref', null, ['first']],
		[
			"beside the element's own ref",
			ArraySpreadOwnRefApp,
			'.array-spread-own-ref',
			null,
			['own', 'first', 'second'],
		],
	] as const) {
		it(`calls every ref in a spread's ref list: ${label}`, () => {
			array_spread_ref_log.length = 0;
			render(<App />, container);

			const element = container.querySelector(selector);
			expect(element).toBeInstanceOf(HTMLInputElement);
			expect(element?.getAttribute('title')).toBe(title);
			expect(array_spread_ref_log).toEqual(calls);
		});
	}

	it("calls every ref in a spread's ref list: with a ref object", () => {
		array_spread_ref_log.length = 0;
		array_spread_ref_object.current = null;
		render(<ObjectArraySpreadRefApp />, container);

		const element = container.querySelector('.object-array-spread-ref');
		expect(array_spread_ref_log).toEqual(['first']);
		expect(array_spread_ref_object.current).toBe(element);
	});

	it('applies an inline ref list again only when one of its refs changes', async () => {
		async function click(selector: string) {
			(container.querySelector(selector) as HTMLButtonElement).click();
			await Promise.resolve();
		}

		spread_ref_render_log.length = 0;
		render(<ArrayRefRenderApp />, container);
		expect(spread_ref_render_log).toEqual(['bag-first:attach', 'bag-second:attach']);

		spread_ref_render_log.length = 0;
		await click('.inline-ref-list-rerender');
		await click('.inline-ref-list-rerender');
		expect(container.querySelector('.inline-ref-list')?.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.inline-ref-list-replace');
		expect(spread_ref_render_log).toEqual([
			'bag-first:detach',
			'bag-second:detach',
			'bag-first:attach',
			'bag-replaced:attach',
		]);
	});

	for (const [label, App, selector, title, calls] of [
		['a list of two', ArrayRefApp, '.array-ref', null, ['first', 'second']],
		['a nested list', NestedArrayRefApp, '.nested-array-ref', null, ['first', 'second', 'third']],
		['a list of one', SingleArrayRefApp, '.single-array-ref', null, ['first']],
		['an empty list', EmptyArrayRefApp, '.empty-array-ref', null, []],
		['with falsy entries', FalsyArrayRefApp, '.falsy-array-ref', null, ['first', 'third']],
		['before a spread', ArrayRefSpreadApp, '.array-ref-spread', 'bag', ['first', 'second']],
		['after a spread', SpreadArrayRefApp, '.spread-array-ref', 'bag', ['first', 'second']],
		[
			"beside a spread's ref",
			ArrayRefSpreadRefApp,
			'.array-ref-spread-ref',
			'bag',
			['first', 'second', 'third'],
		],
	] as const) {
		it(`calls every ref in a ref list written on the element: ${label}`, () => {
			array_ref_log.length = 0;
			render(<App />, container);

			const element = container.querySelector(selector);
			expect(element).toBeInstanceOf(HTMLInputElement);
			expect(element?.getAttribute('title')).toBe(title);
			expect(array_ref_log).toEqual(calls);
		});
	}

	it('calls every ref in a ref list written on the element: with ref objects', () => {
		array_ref_log.length = 0;
		array_ref_object.current = null;
		array_ref_value.value = null;
		render(<ObjectArrayRefApp />, container);

		expect(array_ref_log).toEqual(['first']);
		expect(array_ref_object.current).toBe(container.querySelector('.object-array-ref'));
		expect(array_ref_value.value).toBe(container.querySelector('.lone-value-array-ref'));
	});

	it("calls every ref in a spread's ref list: a lone ref object", () => {
		array_spread_ref_object.current = null;
		array_spread_ref_value.value = null;
		render(<LoneObjectArraySpreadRefApp />, container);

		expect(array_spread_ref_object.current).toBe(
			container.querySelector('.lone-current-array-spread-ref'),
		);
		expect(array_spread_ref_value.value).toBe(
			container.querySelector('.lone-value-array-spread-ref'),
		);
	});

	const spread_bag = { id: 'first', title: 'First' };
	const spread_bags = [spread_bag, { id: 'second', title: 'Second' }];
	for (const [label, app, selector, rendered] of [
		[
			'a ternary arm',
			() => <TernarySpreadRefApp enabled bag={spread_bag} />,
			'.expression-spread-ref-ternary',
			[spread_bag],
		],
		[
			'a declarator init',
			() => <DeclaratorSpreadRefApp bag={spread_bag} />,
			'.expression-spread-ref-declarator',
			[spread_bag],
		],
		[
			'a callback in a plain function',
			() => <CallbackSpreadRefApp bags={spread_bags} />,
			'.expression-spread-ref-callback',
			spread_bags,
		],
		[
			'a callback in a native template',
			() => <TemplateCallbackSpreadRefApp bags={spread_bags} />,
			'.expression-spread-ref-template-callback',
			spread_bags,
		],
		[
			'a callback in a spread argument',
			() => <SpreadArgumentSpreadRefApp bags={spread_bags} />,
			'.expression-spread-ref-spread-argument',
			spread_bags,
		],
	] as const) {
		it(`spreads the bag and attaches the ref in expression position: ${label}`, () => {
			expression_spread_ref_nodes.length = 0;
			render(app(), container);

			const elements = Array.from(container.querySelectorAll(selector));
			expect(elements.map((element) => [element.id, element.getAttribute('title')])).toEqual(
				rendered.map((item) => [item.id, item.title]),
			);
			expect(expression_spread_ref_nodes).toEqual(elements);
		});
	}

	it('spreads the bag and attaches the ref in a generator that yields', () => {
		generator_spread_ref_nodes.length = 0;
		render(<GeneratorSpreadRefApp enabled bag={spread_bag} />, container);

		const elements = Array.from(container.querySelectorAll('.generator-spread-ref'));
		expect(elements.map((element) => [element.id, element.getAttribute('title')])).toEqual([
			[spread_bag.id, `${spread_bag.title} (resumed)`],
		]);
		expect(generator_spread_ref_nodes).toEqual(elements);
	});

	for (const [directive, App, reverse] of [
		['@if', ForKeyedIfApp, '.reverse-keyed-if'],
		['@switch', ForKeyedSwitchApp, '.reverse-keyed-switch'],
	] as const) {
		it(`keeps row state with its item when a keyed loop renders through ${directive}`, async () => {
			const rows = () =>
				Array.from(container.querySelectorAll('.keyed-branch-row'), (row) => row.textContent);

			render(<App />, container);
			expect(rows()).toEqual(['a:a', 'b:b']);

			(container.querySelector(reverse) as HTMLButtonElement).click();
			await Promise.resolve();
			expect(rows()).toEqual(['b:b', 'a:a']);
		});
	}

	for (const enabled of [false, true]) {
		it(`renders conditional host spreads when the condition is ${enabled}`, () => {
			conditional_spread_and_node = null;
			conditional_spread_null_node = null;
			render(<ConditionalSpreadApp enabled={enabled} />, container);
			const inputs = Array.from(
				container.querySelectorAll('.conditional-spread'),
			) as HTMLInputElement[];
			expect(inputs.map((input) => input.disabled)).toEqual([enabled, enabled, enabled]);
			expect(conditional_spread_and_node).toBe(inputs[1]);
			expect(conditional_spread_null_node).toBe(inputs[2]);
		});
	}

	for (const key of ['class', 'className'] as const) {
		it(`keeps the class a host spread supplies as \`${key}\` beside the scope hash`, () => {
			render(<SpreadClassApp bag={{ [key]: 'from-spread', id: 'spread-id' }} />, container);

			expect(classes('spread')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-before')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-name-before')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-after')).toEqual(['last', SCOPE_HASH]);
			expect(classes('class-name-after')).toEqual(['last', SCOPE_HASH]);
			expect(container.querySelector('[data-probe="spread"]')?.id).toBe('spread-id');
		});

		it(`updates the class a host spread supplies as \`${key}\``, async () => {
			render(
				<ReactiveSpreadClassApp bags={[{ [key]: 'one' }, { [key]: 'two' }, { id: 'none' }]} />,
				container,
			);
			const next = container.querySelector('[data-probe="next"]') as HTMLButtonElement;

			expect(classes('spread')).toEqual(['one', SCOPE_HASH]);
			expect(classes('class-before')).toEqual(['one', SCOPE_HASH]);
			next.click();
			await Promise.resolve();
			expect(classes('spread')).toEqual(['two', SCOPE_HASH]);
			expect(classes('class-before')).toEqual(['two', SCOPE_HASH]);
			next.click();
			await Promise.resolve();
			expect(classes('spread')).toEqual([SCOPE_HASH]);
			expect(classes('class-before')).toEqual(['base', SCOPE_HASH]);
		});
	}

	// Hono renders the class prop with a value.
	for (const bag of [
		{ class: 'from-spread', className: undefined },
		{ className: 'from-spread', class: undefined },
	]) {
		it(`keeps the class a host spread supplies beside an undefined ${Object.keys(bag)[1]}`, () => {
			render(<SpreadClassApp bag={bag} />, container);

			expect(classes('spread')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-before')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-name-before')).toEqual(['from-spread', SCOPE_HASH]);
			expect(classes('class-after')).toEqual(['last', SCOPE_HASH]);
			expect(classes('class-name-after')).toEqual(['last', SCOPE_HASH]);
		});
	}

	for (const [label, value] of [
		['an undefined', undefined],
		['a null', null],
		['a false', false],
		['an empty', ''],
		['a true', true],
		['a zero', 0],
		['a string', 'a b'],
	] as const) {
		it(`renders ${label} class as Hono does, beside the scope hash`, () => {
			render(<ClassValueApp value={value} />, container);

			expect(class_list('scoped')).toEqual([...class_list('native'), SCOPE_HASH]);
		});
	}

	// Hono DOM's `css` value turns into its class name when stringified, and
	// inserts its rule.
	it("keeps the scope hash on a class from Hono's css helper", async () => {
		render(<CssClassesApp />, container);
		await Promise.resolve();

		for (const probe of ['css-attribute', 'css-spread', 'css-cx']) {
			expect(class_list(`native-${probe}`)[0]).toMatch(/^css-\d+$/);
			expect(class_list(probe)).toEqual([...class_list(`native-${probe}`), SCOPE_HASH]);
		}
		const sheet = (document.querySelector('style#tsrx-scoped-css') as HTMLStyleElement).sheet;
		const selectors = Array.from(
			sheet?.cssRules ?? [],
			(rule) => (rule as CSSStyleRule).selectorText,
		);
		expect(selectors).toContain(`.${class_list('css-attribute')[0]}`);
	});

	// Like the object Hono DOM's `css` returns.
	it('joins a class object with a toString beside the scope hash', () => {
		render(<SpreadClassApp bag={{ class: { toString: () => 'from-object' } }} />, container);

		expect(classes('spread')).toEqual(['from-object', SCOPE_HASH]);
		expect(classes('class-name-before')).toEqual(['from-object', SCOPE_HASH]);
	});

	for (const [label, bag] of [
		['without a class', { id: 'spread-id' }],
		['with an undefined class', { class: undefined }],
		['of an omitted bag', undefined],
	] as const) {
		it(`keeps the scope hash beside a host spread ${label}`, () => {
			render(<SpreadClassApp bag={bag} />, container);

			const base = bag && 'class' in bag ? [] : ['base'];
			expect(classes('spread')).toEqual([SCOPE_HASH]);
			expect(classes('class-before')).toEqual([...base, SCOPE_HASH]);
			expect(classes('class-name-before')).toEqual([...base, SCOPE_HASH]);
			expect(classes('class-after')).toEqual(['last', SCOPE_HASH]);
			expect(classes('class-name-after')).toEqual(['last', SCOPE_HASH]);
		});
	}

	it('stamps the class attribute Hono DOM applies when an element has several', () => {
		render(<ClassAttrsApp />, container);

		for (const probe of ['class-class-name', 'class-name-class']) {
			expect(class_list(probe)).toEqual([...class_list(`native-${probe}`), SCOPE_HASH]);
		}
	});
});

runComponentPropsRuntimeTests({
	container: () => container,
	async mount(Component, props) {
		const show = async (current: Record<string, unknown>) => {
			render(<Component {...current} />, container);
			await Promise.resolve();
		};
		await show(props);
		return show;
	},
});
