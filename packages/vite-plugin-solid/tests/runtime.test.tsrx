import type { MockInstance } from 'vitest';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, createStore, lazy } from 'solid-js';
import { create_ref_prop } from '@tsrx/solid/ref';
import { runSwitchFallthroughRuntimeTests } from '@tsrx/core/test-harness/runtime/switch-fallthrough';
import { runForOfSourcesRuntimeTests } from '@tsrx/core/test-harness/runtime/for-of-sources';
import { runComponentPropsRuntimeTests } from '@tsrx/core/test-harness/runtime/component-props';
import { runForOfHeadScopeRuntimeTests } from '@tsrx/core/test-harness/runtime/for-of-head-scope';
import { runTsxExpressionTsrxRuntimeTests } from '@tsrx/core/test-harness/runtime/tsx-expression-tsrx';
import { runJsxTextWhitespaceRuntimeTests } from '@tsrx/core/test-harness/runtime/jsx-text-whitespace';
import { runScriptBodyRuntimeTests } from '@tsrx/core/test-harness/runtime/script-body';
import { runNullishSpreadRefRuntimeTests } from '@tsrx/core/test-harness/runtime/nullish-spread-ref';
import { runExpressionSpreadRefRuntimeTests } from '@tsrx/core/test-harness/runtime/expression-spread-ref';
import { runArraySpreadRefRuntimeTests } from '@tsrx/core/test-harness/runtime/array-spread-ref';
import { runArrayRefRuntimeTests } from '@tsrx/core/test-harness/runtime/array-ref';

const EXPECTED_ERROR_LOG_SNIPPETS = [
	'sync boom',
	'conditional boom',
	'async fail',
	'rejected',
	'inner error',
];

let console_error_spy: MockInstance | undefined;

function is_expected_error_log(args: unknown[]) {
	const message = args
		.map((arg) => {
			if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
			return String(arg);
		})
		.join(' ');
	return EXPECTED_ERROR_LOG_SNIPPETS.some((snippet) => message.includes(snippet));
}

// ── Helpers ──

async function click(selector: string) {
	const btn = container.querySelector(selector) as HTMLElement;
	btn.click();
	await flush();
}

function text(selector: string): string | null {
	return container.querySelector(selector)?.textContent ?? null;
}

// ── Basic rendering ──

function BasicApp() @{
	<div class="greeting">{'Hello world'}</div>
}

function Child(props: { text: string }) @{
	<span class="child">{props.text}</span>
}

function NestedApp() @{
	<div>
		<Child text="nested" />
	</div>
}

function DynamicElementApp() @{
	const tag = 'section';
	<{tag} class="dynamic-host">{'dynamic element'}</{tag}>
}

function DynamicChild(props: { label: string }) @{
	<span class="dynamic-child">{props.label}</span>
}

function DynamicComponentApp() @{
	const component = DynamicChild;
	<{component} label="dynamic component" />
}

function DynamicSwitchHost(props: { tag: 'section' | 'article' }) @{
	<{props.tag} class="dynamic-switch">{props.tag}</{props.tag}>
}

function DynamicSwitchApp() @{
	const [tag, setTag] = createSignal<'section' | 'article'>('section');
	<>
		<DynamicSwitchHost tag={tag()} />
		<button
			class="dynamic-switch-toggle"
			onClick={() => setTag(tag() === 'section' ? 'article' : 'section')}
		>
			{'toggle'}
		</button>
	</>
}

function ExplicitTextApp() @{
	const markup = '<span>Not HTML</span>';
	const hidden = false;
	const empty = null;
	const missing = undefined;
	<>
		<div class="explicit-text-markup">{String(markup)}</div>
		<div class="explicit-text-boolean">{String(hidden)}</div>
		<div class="explicit-text-null">{empty == null ? '' : String(empty)}</div>
		<div class="explicit-text-undefined">{missing == null ? '' : String(missing)}</div>
	</>
}

function ExplicitHtmlApp() @{
	const [markup, setMarkup] = createSignal('<span class="html-node">safe enough</span>');
	<>
		<div class="explicit-html-child" innerHTML={markup()} />
		<button
			class="explicit-html-update"
			onClick={() => {
				setMarkup('<strong class="html-node">updated</strong>');
			}}
		>
			{'update'}
		</button>
	</>
}

function SpreadHtmlApp() @{
	const [spreadProps, setSpreadProps] = createSignal({
		innerHTML: '<em class="html-node">spread</em>',
	});
	const [markup, setMarkup] = createSignal('<span class="html-node">safe enough</span>');
	<>
		<div class="spread-html-child" {...spreadProps()} innerHTML={markup()} />
		<button
			class="spread-html-update-spread"
			onClick={() => {
				setSpreadProps({ innerHTML: '<i class="html-node">spread update</i>' });
			}}
		>
			{'spread'}
		</button>
		<button
			class="spread-html-update-markup"
			onClick={() => {
				setMarkup('<strong class="html-node">updated</strong>');
			}}
		>
			{'markup'}
		</button>
	</>
}

function CallableBlockRuntimeApp() @{
	function readDeclaration() {
		const marker = 'decl-outer';
		let selected = marker;

		{
			const marker = 'decl-inner';
			selected = marker;
		}

		return `${selected}/${marker}`;
	}
	const readArrow = () => {
		const base = 10;
		let total = base;

		{
			const base = 32;
			total += base;
		}

		return total;
	};
	class MethodReader {
		read() {
			const marker = 'method-outer';
			let selected = marker;

			{
				const marker = 'method-inner';
				selected = marker;
			}

			return `${selected}/${marker}`;
		}
	}
	const reader = new MethodReader();
	<section class="callable-block-runtime">
		<p class="decl-block">{readDeclaration()}</p>
		<p class="arrow-block">{readArrow()}</p>
		<p class="method-block">{reader.read()}</p>
	</section>
}

// ── Reactive counter (signals) ──

function CounterApp() @{
	const [count, setCount] = createSignal(0);
	<>
		<p class="count">{count()}</p>
		<button class="inc" onClick={() => setCount(count() + 1)}>
			{'+'}
		</button>
	</>
}

// ── Refs on elements via ref={expr} assignment sugar ──

let element_ref_captured: HTMLDivElement | null = null;

function ElementRefApp() @{
	let el: HTMLDivElement | undefined;
	queueMicrotask(() => {
		element_ref_captured = el ?? null;
	});
	<div ref={el} class="ref-target">
		{'ref test'}
	</div>
}

// ── Ref callback via plain ref={callback} on elements ──

let callback_ref_captured: HTMLDivElement | null = null;

function ElementRefCallbackApp() @{
	<div
		ref={(node: HTMLDivElement) => {
			callback_ref_captured = node;
		}}
		class="ref-callback"
	>
		ref callback
	</div>
}

// ── Ref on composite components via prop forwarding ──

let composite_ref_captured: HTMLInputElement | null = null;

function InputComp(props: { type: string; ref?: (node: HTMLInputElement) => void }) @{
	<input type={props.type} ref={props.ref} />
}

function CompositeRefApp() @{
	<InputComp
		type="text"
		ref={(node: HTMLInputElement) => {
			composite_ref_captured = node;
		}}
	/>
}

// ── ref={expr} on composite components forwards through `props.ref` ──
// Solid's spread runtime applies `props.ref` automatically when the child
// spreads `{...props}` onto a DOM element, so `ref={fn}` on a composite
// travels down without any explicit plumbing in the child.

let spread_ref_captured: HTMLInputElement | null = null;

function SpreadRefChild(props: { type: string }) @{
	<input {...props} />
}

function SpreadRefApp() @{
	function onMount(node: HTMLInputElement) {
		spread_ref_captured = node;
	}
	<SpreadRefChild type="text" ref={onMount} />
}

// ── Multiple refs on the same DOM element ──
// Solid's applyRef iterates array refs and invokes each with the element.

let multi_dom_a: HTMLInputElement | null = null;
let multi_dom_b: HTMLInputElement | null = null;

function MultiDomRefApp() @{
	function refA(node: HTMLInputElement) {
		multi_dom_a = node;
	}
	function refB(node: HTMLInputElement) {
		multi_dom_b = node;
	}
	<input type="text" ref={[refA, refB]} />
}

let mixed_keyword_node: HTMLInputElement | null = null;
let mixed_jsx_node: HTMLInputElement | null = null;

function MixedDomRefApp() @{
	function keywordRef(node: HTMLInputElement) {
		mixed_keyword_node = node;
	}
	function jsxRef(node: HTMLInputElement) {
		mixed_jsx_node = node;
	}
	<input type="text" ref={[keywordRef, jsxRef]} />
}

// ── Multiple ref={...} on the same composite component ──
// Each ref sees the same underlying DOM node once the child spreads props.

let multi_comp_a: HTMLInputElement | null = null;
let multi_comp_b: HTMLInputElement | null = null;
let multi_comp_c: HTMLInputElement | null = null;

function MultiCompRefApp() @{
	function refA(node: HTMLInputElement) {
		multi_comp_a = node;
	}
	function refB(node: HTMLInputElement) {
		multi_comp_b = node;
	}
	function refC(node: HTMLInputElement) {
		multi_comp_c = node;
	}
	<SpreadRefChild type="text" ref={[refA, refB, refC]} />
}

// ── Deep ref propagation through nested composite components ──

let deep_ref_captured: HTMLInputElement | null = null;

function DeepInner(props: { type: string }) @{
	<input {...props} />
}

function DeepOuter(props: { type: string }) @{
	<DeepInner {...props} />
}

function DeepRefApp() @{
	function onMount(node: HTMLInputElement) {
		deep_ref_captured = node;
	}
	<DeepOuter type="text" ref={onMount} />
}

// ── Named ref props merged with native and anonymous refs ──

let named_direct_node: HTMLInputElement | null = null;
let named_direct_native_node: HTMLInputElement | null = null;
let named_direct_anonymous_node: HTMLInputElement | null = null;

function NamedDirectRefApp() @{
	function nativeRef(node: HTMLInputElement | null) {
		named_direct_native_node = node;
	}
	function anonymousRef(node: HTMLInputElement | null) {
		named_direct_anonymous_node = node;
	}
	<input
		ref={[
			nativeRef,
			anonymousRef,
			(node: HTMLInputElement | null) => {
				named_direct_node = node;
			},
		]}
		class="named-direct-ref"
		type="text"
	/>
}

let named_forward_node: HTMLInputElement | null = null;

function NamedForwardInput(props: { type: string; input_ref?: any }) @{
	<input type={props.type} ref={props.input_ref} class="named-forward-ref" />
}

function NamedForwardRefApp() @{
	<NamedForwardInput
		type="text"
		input_ref={(node: HTMLInputElement | null) => {
			named_forward_node = node;
		}}
	/>
}

let named_spread_before_node: HTMLInputElement | null = null;
let named_spread_before_native_node: HTMLInputElement | null = null;

function namedSpreadBeforeNativeRef(node: HTMLInputElement | null) {
	named_spread_before_native_node = node;
}

function NamedSpreadBeforeRefInput({ input_ref, ...props }: { type: string; input_ref?: any }) @{
	<input {...props} ref={[input_ref, namedSpreadBeforeNativeRef]} class="named-spread-before-ref" />
}

function NamedSpreadBeforeRefApp() @{
	<NamedSpreadBeforeRefInput
		type="text"
		input_ref={(node: HTMLInputElement | null) => {
			named_spread_before_node = node;
		}}
	/>
}

let named_spread_after_node: HTMLInputElement | null = null;
let named_spread_after_native_node: HTMLInputElement | null = null;

function namedSpreadAfterNativeRef(node: HTMLInputElement | null) {
	named_spread_after_native_node = node;
}

function NamedSpreadAfterRefInput({ input_ref, ...props }: { type: string; input_ref?: any }) @{
	<input ref={[namedSpreadAfterNativeRef, input_ref]} {...props} class="named-spread-after-ref" />
}

function NamedSpreadAfterRefApp() @{
	<NamedSpreadAfterRefInput
		type="text"
		input_ref={(node: HTMLInputElement | null) => {
			named_spread_after_node = node;
		}}
	/>
}

let multi_spread_first_node: HTMLInputElement | null = null;
let multi_spread_second_node: HTMLInputElement | null = null;
let multi_spread_native_node: HTMLInputElement | null = null;
let multi_spread_native_calls = 0;

function multiSpreadExplicitNativeRef(node: HTMLInputElement | null) {
	if (node) {
		multi_spread_native_calls += 1;
	}
	multi_spread_native_node = node;
}

function MultiSpreadExplicitRefInput(props: { type: string; first_ref?: any; second_ref?: any }) @{
	const first = { type: props.type, ref: props.first_ref };
	const second = { ref: props.second_ref };
	<input
		{...first}
		{...second}
		ref={multiSpreadExplicitNativeRef}
		class="multi-spread-explicit-ref"
	/>
}

function MultiSpreadExplicitRefApp() @{
	<MultiSpreadExplicitRefInput
		type="text"
		first_ref={(node: HTMLInputElement | null) => {
			multi_spread_first_node = node;
		}}
		second_ref={(node: HTMLInputElement | null) => {
			multi_spread_second_node = node;
		}}
	/>
}

// ── A host spread beside the element's own ref ──

let spread_assigned_ref_node: HTMLInputElement | null = null;

function SpreadAssignedRefApp() @{
	let input: HTMLInputElement | undefined;
	const rest = { title: 'assigned' };
	<>
		<input ref={input} {...rest} class="spread-assigned-ref" />
		<button
			class="spread-assigned-ref-check"
			onClick={() => {
				spread_assigned_ref_node = input ?? null;
			}}
		>
			{'check'}
		</button>
	</>
}

const spread_ref_calls: string[] = [];

function spreadBagRef(node: HTMLInputElement | null) {
	if (node) spread_ref_calls.push('bag');
}

function spreadOwnRef(node: HTMLInputElement | null) {
	if (node) spread_ref_calls.push('own');
}

function SpreadRefOnceApp() @{
	<>
		<input {...{ ref: spreadBagRef }} ref={spreadOwnRef} />
		@if (true) {
			<input {...{ ref: spreadBagRef }} ref={spreadOwnRef} />
		}
	</>
}

function SpreadRefReactiveApp() @{
	const [bag, setBag] = createSignal({ title: 'before', disabled: false });
	<>
		<button
			class="spread-ref-reactive-update"
			onClick={() => setBag({ title: 'after', disabled: true })}
		>
			{'update'}
		</button>
		<button {...bag()} ref={() => {}} class="spread-ref-reactive-target">
			{'target'}
		</button>
	</>
}

// ── Several host spreads beside the element's own ref ──

const spreads_ref_calls: string[] = [];
let spreads_assigned_node: HTMLInputElement | undefined;

function spreadsRef(name: string) {
	return (node: HTMLInputElement | null) => {
		if (node) spreads_ref_calls.push(name);
	};
}

function SpreadsRefOnceApp() @{
	let input: HTMLInputElement | undefined;
	const first = { title: 'first', ref: spreadsRef('first') };
	const second = { 'data-second': 'second', ref: spreadsRef('second') };
	<>
		<input ref={spreadsRef('own')} {...first} {...second} class="spreads-ref-once" />
		@if (true) {
			<input ref={input} {...first} {...second} class="spreads-ref-assigned" />
		}
		<button
			class="spreads-ref-check"
			onClick={() => {
				spreads_assigned_node = input;
			}}
		>
			{'check'}
		</button>
	</>
}

let set_spreads_first: (bag: Record<string, unknown>) => void = () => {};
let set_spreads_second: (bag: Record<string, unknown>) => void = () => {};

function SpreadsRefReactiveApp() @{
	const [first, setFirst] = createSignal<Record<string, unknown>>({ title: 'before' });
	const [second, setSecond] = createSignal<Record<string, unknown>>({
		disabled: false,
		ref: spreadsRef('second'),
	});
	set_spreads_first = setFirst;
	set_spreads_second = setSecond;
	<button ref={spreadsRef('own')} {...first()} {...second()} class="spreads-ref-reactive">
		{'target'}
	</button>
}

// ── Refs of several host spreads across bag updates ──

let set_spreads_churn_first: (bag: Record<string, unknown>) => void = () => {};
let set_spreads_churn_second: (bag: Record<string, unknown>) => void = () => {};
const spreads_churn_first_ref = spreadsRef('first');
const spreads_churn_second_ref = spreadsRef('second');

function SpreadsRefChurnApp() @{
	const [first, setFirst] = createSignal<Record<string, unknown>>({
		title: 'a',
		ref: spreads_churn_first_ref,
	});
	const [second, setSecond] = createSignal<Record<string, unknown>>({
		'data-x': '1',
		ref: spreads_churn_second_ref,
	});
	set_spreads_churn_first = setFirst;
	set_spreads_churn_second = setSecond;
	<input ref={spreadsRef('own')} {...first()} {...second()} class="spreads-ref-churn" />
}

let set_spreads_refs_first: (bag: Record<string, unknown>) => void = () => {};
let set_spreads_refs_second: (bag: Record<string, unknown>) => void = () => {};
const spreads_refs_named = create_ref_prop(() => spreadsRef('named'));
const spreads_refs_list = [spreadsRef('list-a'), spreadsRef('list-b')];

function SpreadsRefsChurnApp() @{
	const [first, setFirst] = createSignal<Record<string, unknown>>({
		title: 'a',
		ref: spreads_churn_first_ref,
		extra: spreads_refs_named,
	});
	const [second, setSecond] = createSignal<Record<string, unknown>>({
		'data-x': '1',
		ref: spreads_refs_list,
	});
	set_spreads_refs_first = setFirst;
	set_spreads_refs_second = setSecond;
	<input ref={spreadsRef('own')} {...first()} {...second()} class="spreads-refs-churn" />
}

// ── A spread wrapper creates its children once ──

let spread_wrapper_child_runs = 0;
let set_spread_wrapper_title: (title: string) => void = () => {};

function SpreadWrapperChild() @{
	spread_wrapper_child_runs += 1;
	<span class="spread-wrapper-child">{'child'}</span>
}

function SpreadWrapper(props: { title: string; children?: JSX.Element }) @{
	<div {...props} class="spread-wrapper" />
}

function SpreadWrapperApp() @{
	const [title, setTitle] = createSignal('a');
	set_spread_wrapper_title = setTitle;
	<SpreadWrapper title={title()}>
		<SpreadWrapperChild />
	</SpreadWrapper>
}

// ── A spread host keeps its children across prop changes ──

function SpreadChildHost(props: { title: string; children?: JSX.Element }) @{
	<div {...props} ref={() => {}} class="spread-child-host" />
}

function SpreadsChildHost(props: {
	title: string;
	children?: JSX.Element;
	ref?: (node: HTMLDivElement) => void;
}) @{
	const extra = { 'data-extra': 'extra' };
	<div {...props} {...extra} ref={() => {}} class="spreads-child-host" />
}

let set_spread_child_title: (title: string) => void = () => {};

function SpreadChildApp() @{
	const [title, setTitle] = createSignal('before');
	set_spread_child_title = setTitle;
	<>
		<SpreadChildHost title={title()}>
			<span class="spread-child">{'child'}</span>
		</SpreadChildHost>
		{/* A `ref` prop puts a `ref` in the bag, which the runtime leaves out of its spread. */}
		<SpreadsChildHost title={title()} ref={spreadsRef('prop')}>
			<span class="spreads-child">{'child'}</span>
		</SpreadsChildHost>
	</>
}

// ── Conditional host spreads ──

let conditional_spread_and_node: HTMLInputElement | null = null;
let conditional_spread_null_node: HTMLInputElement | null = null;
let conditional_spread_if_node: HTMLInputElement | null = null;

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
		{/* Solid lowers a spread inside control flow through the plain normalizer. */}
		@if (true) {
			<input
				class="conditional-spread"
				ref={(node: HTMLInputElement | null) => {
					conditional_spread_if_node = node;
				}}
				{...(props.enabled && { disabled: true })}
			/>
		}
	</>
}

const named_ref_object: { value: HTMLInputElement | null } = { value: null };

function NamedRefObjectApp() @{
	<NamedForwardInput
		type="text"
		input_ref={(node: HTMLInputElement | null) => {
			named_ref_object.value = node;
		}}
	/>
}

// ── If-statement with reactivity ──

function IfReactiveApp() @{
	const [show, setShow] = createSignal(true);
	<>
		@if (show()) {
			<span class="visible">{'shown'}</span>
		} @else {
			<span class="hidden">{'hidden'}</span>
		}
		<button class="toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</>
}

// ── For-of loop with reactivity ──

function ForReactiveApp() @{
	const [items, setItems] = createSignal(['a', 'b', 'c']);
	<>
		@for (const item of items(); index i) {
			<li class="item">{item()}</li>
		}
		<button class="add" onClick={() => setItems([...items(), 'd'])}>
			{'add'}
		</button>
		<button class="remove" onClick={() => setItems(items().slice(1))}>
			{'remove'}
		</button>
	</>
}

function ForKeyedByIndexApp() @{
	const [items, setItems] = createSignal(['a', 'b']);
	<>
		<ul>
			@for (const item of items(); index i; key i) {
				<li class="keyed-index-item">{`${i()}:${item()}`}</li>
			}
		</ul>
		<button class="reverse" onClick={() => setItems(['b', 'a', 'c'])}>
			{'reverse'}
		</button>
	</>
}

function ForKeyedByItemAndIndexApp() @{
	const [items, setItems] = createSignal([{ id: 'a' }, { id: 'b' }]);
	<>
		<ul>
			@for (const { id } of items(); index i; key `${id}-${i}`) {
				<li class="keyed-pair-item">{id}</li>
			}
		</ul>
		<button class="reverse" onClick={() => setItems([{ id: 'b' }, { id: 'a' }])}>
			{'reverse'}
		</button>
	</>
}

function ForPatternKeyedByIndexApp() @{
	const [items, setItems] = createSignal([{ name: 'a' }, { name: 'b' }]);
	<>
		<ul>
			@for (const { name } of items(); index i; key i) {
				<li class="pattern-index-item">{name}</li>
			}
		</ul>
		<button class="reverse" onClick={() => setItems([{ name: 'b' }, { name: 'a' }])}>
			{'reverse'}
		</button>
	</>
}

function ForPatternReplacedUnderKeyApp() @{
	const [items, setItems] = createSignal([{ id: 'a', n: 1 }]);
	<>
		<ul>
			@for (const { id, n } of items(); index i; key `${id}-${i}`) {
				<li class="pattern-replaced-item">{`${id}${n}`}</li>
			}
		</ul>
		<button class="replace" onClick={() => setItems([{ id: 'a', n: 2 }])}>
			{'replace'}
		</button>
	</>
}

function ForPatternKeyedByItemApp() @{
	const [items, setItems] = createSignal([
		{ id: 'a', n: 1 },
		{ id: 'b', n: 1 },
	]);
	<>
		<ul>
			@for (const { id, n } of items(); key id) {
				<li class="pattern-item-key">{`${id}${n}`}</li>
			}
		</ul>
		<button
			class="replace"
			onClick={() =>
				setItems([
					{ id: 'b', n: 2 },
					{ id: 'a', n: 1 },
				])
			}
		>
			{'replace'}
		</button>
	</>
}

function ForPatternIndexOnlyApp() @{
	const [items, setItems] = createSignal([{ id: 'a' }, { id: 'b' }]);
	<>
		<ul>
			@for (const { id } of items(); index i) {
				<li class="pattern-index-only">{`${i}${id}`}</li>
			}
		</ul>
		<button class="reverse" onClick={() => setItems([{ id: 'b' }, { id: 'a' }])}>
			{'reverse'}
		</button>
	</>
}

function ForNestedPatternApp() @{
	const [groups] = createSignal([{ id: 'p', kids: [{ name: 'x' }, { name: 'y' }] }]);
	<ul>
		@for (const { id, kids } of groups(); key id) {
			@for (const { name } of kids; key name) {
				<li class="nested-pattern-item">{`${id}-${name}`}</li>
			}
		}
	</ul>
}

function StarIcon(props: { label: string }) @{
	<b class="icon">{`star:${props.label}`}</b>
}

function DotIcon(props: { label: string }) @{
	<i class="icon">{`dot:${props.label}`}</i>
}

function ForPatternComponentTagApp() @{
	const [items, setItems] = createSignal([{ Icon: StarIcon, label: 'a' }]);
	<>
		<ul>
			@for (const { Icon, label } of items(); key label) {
				<li>
					<Icon label={label} />
				</li>
			}
		</ul>
		<button class="swap" onClick={() => setItems([{ Icon: DotIcon, label: 'a' }])}>
			{'swap'}
		</button>
	</>
}

function ForSparseKeyedByIndexApp() @{
	const [items, setItems] = createSignal<(string | undefined)[]>(['a', , 'c']);
	<>
		<ul>
			@for (const item of items(); index i; key i) {
				<li class="sparse-item">{`${i()}:${String(item())}`}</li>
			}
		</ul>
		<button class="reverse" onClick={() => setItems(['c', 'b'])}>
			{'reverse'}
		</button>
	</>
}

function ForSetSignalApp() @{
	const [tags, setTags] = createSignal(new Set(['x', 'y']));
	<>
		<ul>
			@for (const tag of tags()) {
				<li class="tag">{tag.toUpperCase()}</li>
			} @empty {
				<li class="tag">{'none'}</li>
			}
		</ul>
		<button class="add" onClick={() => setTags(new Set([...tags(), 'z']))}>
			{'add'}
		</button>
		<button class="clear" onClick={() => setTags(new Set<string>())}>
			{'clear'}
		</button>
	</>
}

function ForStoreApp() @{
	const [store, setStore] = createStore({ items: ['a', 'b'] });
	<>
		<ul>
			@for (const item of store.items) {
				<li class="store-item">{item}</li>
			}
		</ul>
		<button
			class="add"
			onClick={() =>
				setStore((draft) => {
					draft.items.push('c');
				})
			}
		>
			{'add'}
		</button>
	</>
}

function ForFilteredApp() @{
	const items = ['a', '', 'c'];
	const visibleItems = items.filter(Boolean);
	@for (const item of visibleItems) {
		const item_value = item;
		<li class="continue-item">{item_value}</li>
	}
}

function ForContinueAfterPriorJsxApp() @{
	const items = ['a', '', 'c'];
	@for (const item of items) {
		const item_value = item;
		<>
			<span class="continue-before">{`before-${item_value || 'empty'}`}</span>
			@if (item_value) {
				<span class="continue-after">{`after-${item_value}`}</span>
			}
		</>
	}
}

// ── Switch with reactivity ──

function SwitchReactiveApp() @{
	const [page, setPage] = createSignal('home');
	<>
		@switch (page()) {
			@case 'home': {
				<div class="page">{'Home'}</div>
			}
			@case 'about': {
				<div class="page">{'About'}</div>
			}
			@default: {
				<div class="page">{'404'}</div>
			}
		}
		<button class="go-about" onClick={() => setPage('about')}>
			{'about'}
		</button>
		<button class="go-unknown" onClick={() => setPage('other')}>
			{'other'}
		</button>
	</>
}

// ── Static control flow in a component rendered twice ──
// Each subtree reads no binding, so only the generated control-flow component
// keeps it from being hoisted to one module-level node that both instances
// would share.

function StaticIf() @{
	<div class="static-if">
		@if (true) {
			<span>{'if'}</span>
		}
	</div>
}

function StaticFor() @{
	<ul class="static-for">
		@for (const item of ['for']) {
			<li>{item}</li>
		}
	</ul>
}

function StaticSwitch() @{
	<div class="static-switch">
		@switch ('a') {
			@case 'a': {
				<span>{'switch'}</span>
			}
		}
	</div>
}

function StaticPending() @{
	<div class="static-pending">
		@try {
			<span>{'pending'}</span>
		} @pending {
			<span>{'loading'}</span>
		}
	</div>
}

function StaticCatch() @{
	<div class="static-catch">
		@try {
			<span>{'catch'}</span>
		} @catch (_error) {
			<span>{'failed'}</span>
		}
	</div>
}

function StaticControlFlowTwiceApp() @{
	<>
		<StaticIf />
		<StaticIf />
		<StaticFor />
		<StaticFor />
		<StaticSwitch />
		<StaticSwitch />
		<StaticPending />
		<StaticPending />
		<StaticCatch />
		<StaticCatch />
	</>
}

// ── Bindings named like generated control-flow components ──

function LoopVariableMatchNameApp() @{
	const rows = [
		['a', 'A'],
		['b', 'B'],
	];
	<ul class="match-rows">
		@for (const Match of rows) {
			@switch (Match[0]) {
				@case 'a': {
					<li>{`a:${Match[1]}`}</li>
				}
				@default: {
					<li>{'other'}</li>
				}
			}
		}
	</ul>
}

function LocalShowNameApp() @{
	const Show = (props: { children?: JSX.Element }) => (
		<section class="local-show">{props.children}</section>
	);
	const [on, setOn] = createSignal(true);
	<div>
		<Show>
			<p class="authored-show-child">{'authored'}</p>
		</Show>
		@if (on()) {
			<p class="generated-show-child">{'on'}</p>
		} @else {
			<p class="generated-show-child">{'off'}</p>
		}
		<button class="toggle-local-show" onClick={() => setOn(!on())}>
			{'toggle'}
		</button>
	</div>
}

function GuardTrailingReturnApp() @{
	const [kind, setKind] = createSignal('skip');
	if (kind() === 'done') {
		return (
			<>
				<p class="guard-result">{'done'}</p>
			</>
		);
	}
	<>
		<p class="guard-rest">{'rest'}</p>
		<button class="guard-done" onClick={() => setKind('done')}>
			{'done'}
		</button>
	</>
}

// ── Composite children ──

function Wrapper(props: { children?: any }) @{
	<div class="wrapper">{props.children}</div>
}

function ChildrenApp() @{
	<Wrapper>
		<span>{'inside wrapper'}</span>
	</Wrapper>
}

// ── If-statement children through composite ──

function IfChildrenApp() @{
	const [show, setShow] = createSignal(false);
	<>
		<Wrapper>
			@if (show()) {
				<span class="inner-visible">{'inner shown'}</span>
			}
		</Wrapper>
		<button class="toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</>
}

// ── Scoped CSS ──

function StyledApp() @{
	<>
		<div class="styled">{'styled text'}</div>
		<style>
			.styled {
				color: red;
			}
		</style>
	</>
}

// ── Try/catch: synchronous error boundary ──

function ThrowingChild(): JSX.Element @{
	throw new Error('sync boom');
	<p>{'unreachable'}</p>
}

function ErrorBoundaryApp() @{
	@try {
		<ThrowingChild />
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function DestructuredErrorApp() @{
	@try {
		<ThrowingChild />
	} @catch ({ message }) {
		<p class="caught">{message}</p>
	}
}

function ReassignedErrorApp() @{
	@try {
		<ThrowingChild />
	} @catch (err) {
		err = 'reassigned: ' + (err as Error).message;
		<p class="caught">{err as string}</p>
	}
}

function AccessorNamedErrorApp() @{
	@try {
		<ThrowingChild />
	} @catch (_tsrx_error) {
		<p class="caught">{(_tsrx_error as Error).message}</p>
	}
}

function StringThrower(): JSX.Element @{
	throw 'string boom';
	<p>{'unreachable'}</p>
}

function ThrownStringApp() @{
	@try {
		<StringThrower />
	} @catch (err) {
		<p class="caught">{typeof err + ' ' + String(err)}</p>
	}
}

// ── Try/catch with reset: recover from error ──

function MaybeThrow(props: { shouldThrow: boolean }) @{
	if (props.shouldThrow) {
		throw new Error('conditional boom');
	}
	<p class="ok">{'no error'}</p>
}

function ErrorToggleApp() @{
	const [fail, setFail] = createSignal(false);
	<>
		@try {
			<MaybeThrow shouldThrow={fail()} />
		} @catch (err, reset) {
			<>
				<p class="caught">{(err as Error).message}</p>
				<button
					class="reset"
					onClick={() => {
						setFail(false);
						reset();
					}}
				>
					{'reset'}
				</button>
			</>
		}
		<button class="trigger-error" onClick={() => setFail(true)}>
			{'break'}
		</button>
	</>
}

// ── Try/pending: Loading boundary with lazy() ──

function ResolvedChild(props: { value: string }) @{
	<p class="resolved">{props.value}</p>
}

function SuspenseApp(props: { loader: () => Promise<{ default: typeof ResolvedChild }> }) @{
	const LazyChild = lazy(props.loader);
	@try {
		<LazyChild value="hello" />
	} @pending {
		<p class="pending">{'loading...'}</p>
	}
}

function EmptyPendingSuspenseApp(props: {
	loader: () => Promise<{ default: typeof ResolvedChild }>;
}) @{
	const LazyChild = lazy(props.loader);
	@try {
		<LazyChild value="hello" />
	} @pending {
	}
}

// ── Try/pending/catch: Loading + Errored ──

function SuspenseErrorApp(props: { loader: () => Promise<{ default: typeof ResolvedChild }> }) @{
	const LazyChild = lazy(props.loader);
	@try {
		<LazyChild value="hello" />
	} @pending {
		<p class="pending">{'loading...'}</p>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

// ── Nested try: inner catch handles inner error ──

function InnerThrow(): JSX.Element @{
	throw new Error('inner error');
	<p>{'unreachable'}</p>
}

function NestedTryApp() @{
	@try {
		<div class="outer">
			@try {
				<InnerThrow />
			} @catch (err) {
				<p class="inner-caught">{(err as Error).message}</p>
			}
		</div>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

// ── If inside try body ──

function IfInsideTryApp() @{
	const [show, setShow] = createSignal(true);
	<>
		@try {
			@if (show()) {
				<p class="branch-a">{'visible'}</p>
			} @else {
				<p class="branch-b">{'alternate'}</p>
			}
		} @catch (err) {
			<p class="caught">{'error'}</p>
		}
		<button class="toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</>
}

// ── For-of inside try body ──

function ForInsideTryApp() @{
	const [items, setItems] = createSignal(['x', 'y']);
	<>
		@try {
			@for (const item of items(); index i) {
				<span class="try-item">{item()}</span>
			}
		} @catch (err) {
			<p class="caught">{'error'}</p>
		}
		<button class="add" onClick={() => setItems([...items(), 'z'])}>
			{'add'}
		</button>
	</>
}

// ── Signal inside if-branch ──

function SignalInIfApp() @{
	const [show, setShow] = createSignal(true);
	<>
		@if (show()) {
			const [count, setCount] = createSignal(0);
			<>
				<p class="sig-if-count">{count()}</p>
				<button class="sig-if-inc" onClick={() => setCount(count() + 1)}>
					{'inc'}
				</button>
			</>
		} @else {
			<p class="sig-if-hidden">{'hidden'}</p>
		}
		<button class="sig-if-toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</>
}

// ── Signal inside both if-else branches ──

function SignalInBothBranchesApp() @{
	const [mode, setMode] = createSignal('a');
	<>
		@if (mode() === 'a') {
			const [x, setX] = createSignal(10);
			<>
				<p class="branch-val">{x()}</p>
				<button class="branch-inc" onClick={() => setX(x() + 1)}>
					{'inc'}
				</button>
			</>
		} @else {
			const [y, setY] = createSignal(20);
			<>
				<p class="branch-val">{y()}</p>
				<button class="branch-inc" onClick={() => setY(y() + 1)}>
					{'inc'}
				</button>
			</>
		}
		<button class="branch-toggle" onClick={() => setMode(mode() === 'a' ? 'b' : 'a')}>
			{'toggle'}
		</button>
	</>
}

// ── Signal inside if closing over parent scope ──

function SignalClosingOverScopeApp() @{
	const [multiplier, setMultiplier] = createSignal(2);
	<>
		@if (multiplier() > 0) {
			const [base, setBase] = createSignal(5);
			<>
				<p class="scope-result">{base() * multiplier()}</p>
				<button class="scope-inc-base" onClick={() => setBase(base() + 1)}>
					{'inc base'}
				</button>
			</>
		}
		<button class="scope-inc-mult" onClick={() => setMultiplier(multiplier() + 1)}>
			{'inc multiplier'}
		</button>
	</>
}

// ── Signal inside for-of loop body ──
// NOTE: Solid's <For keyed={false}> passes each item as an accessor (`() => T`)
// and the index as a raw number. This differs from the React runtime tests.

function SignalInForApp() @{
	const [items, setItems] = createSignal(['a', 'b']);
	<>
		@for (const item of items(); index i) {
			const item_value = (item as unknown as () => string)();
			const [clicked, setClicked] = createSignal(false);
			<div class="sig-for-item">
				<span>{item_value + (clicked() ? '!' : '')}</span>
				<button class={'sig-for-click-' + item_value} onClick={() => setClicked(true)}>
					{'click'}
				</button>
			</div>
		}
		<button class="sig-for-add" onClick={() => setItems([...items(), 'c'])}>
			{'add'}
		</button>
	</>
}

// ── Signal inside switch case ──

function SignalInSwitchApp() @{
	const [page, setPage] = createSignal('home');
	<>
		@switch (page()) {
			@case 'home': {
				const [homeCount, setHomeCount] = createSignal(0);
				<>
					<p class="sig-switch-val">{homeCount()}</p>
					<button class="sig-switch-inc" onClick={() => setHomeCount(homeCount() + 1)}>
						{'inc'}
					</button>
				</>
			}
			@case 'about': {
				<p class="sig-switch-val">{'about page'}</p>
			}
		}
		<button class="sig-switch-go" onClick={() => setPage('about')}>
			{'about'}
		</button>
	</>
}

// ── Component guard return before signals with parent scope ──

function GuardReturnWithSignalsApp() @{
	const [count, setCount] = createSignal(0);
	const [skip, setSkip] = createSignal(false);
	if (skip()) {
		return null;
	}
	const [doubled, setDoubled] = createSignal(0);

	<>
		<p class="early-count">{count()}</p>
		<p class="early-doubled">{doubled()}</p>
		<button
			class="early-inc"
			onClick={() => {
				setCount(count() + 1);
				setDoubled((count() + 1) * 2);
			}}
		>
			{'inc'}
		</button>
		<button class="early-skip" onClick={() => setSkip(true)}>
			{'skip'}
		</button>
	</>
}

function ConditionalBranchTemplateApp() @{
	const [guard, setGuard] = createSignal(false);
	<>
		<button class="template-return-toggle" onClick={() => setGuard(!guard())}>
			{'toggle'}
		</button>
		@if (!guard()) {
			<p class="template-return-rest">{'rest'}</p>
		} @else {
			<p class="template-return-guard">{'guard'}</p>
		}
	</>
}

// ── Static structure inside control flow ──

function StaticInBranchApp() @{
	const [show, setShow] = createSignal(true);
	<>
		@if (show()) {
			<div class="branch-static">
				<span>{'Always the same'}</span>
			</div>
		}
		<button class="static-toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</>
}

// ── Mixed static + dynamic siblings ──

function MixedStaticDynamicApp() @{
	const [count, setCount] = createSignal(0);
	<>
		<header class="static-header">
			<h1>{'Static Title'}</h1>
		</header>
		<p class="dynamic-count">{count()}</p>
		<footer class="static-footer">{'Static Footer'}</footer>
		<button class="mixed-inc" onClick={() => setCount(count() + 1)}>
			{'inc'}
		</button>
	</>
}

// ── Fully static component ──

function FullyStaticApp() @{
	<div class="all-static">
		<h2>{'Title'}</h2>
		<p>{'Paragraph'}</p>
	</div>
}

// ── Static output rendered more than once ──
// Solid JSX evaluates to DOM nodes, so each use of a static subtree needs a
// node of its own.

function StaticBadge() @{
	<p class="static-badge">
		<b>{'plain'}</b>
	</p>
}

function StaticTwiceApp() @{
	<div class="static-twice">
		<StaticBadge />
		<StaticBadge />
	</div>
}

function StaticThriceApp() @{
	<div class="static-thrice">
		<StaticBadge />
		<StaticBadge />
		<StaticBadge />
	</div>
}

function StaticHeaderPanel() @{
	const [open, setOpen] = createSignal(false);
	<>
		<h3 class="static-panel-title">{'Panel'}</h3>
		<button class="static-panel-toggle" onClick={() => setOpen(!open())}>
			{open() ? 'open' : 'closed'}
		</button>
	</>
}

function StaticPanelsApp() @{
	<>
		<div class="static-panel">
			<StaticHeaderPanel />
		</div>
		<div class="static-panel">
			<StaticHeaderPanel />
		</div>
	</>
}

function StaticInIfApp() @{
	const [show, setShow] = createSignal(false);
	<div class="static-if">
		<StaticBadge />
		@if (show()) {
			<>
				<StaticBadge />
				<span class="static-if-text">
					<i>{'shown'}</i>
				</span>
			</>
		}
		<button class="static-if-toggle" onClick={() => setShow(!show())}>
			{'toggle'}
		</button>
	</div>
}

function StaticInForApp() @{
	const [items, setItems] = createSignal(['a', 'b', 'c']);
	<div class="static-for">
		<ul>
			@for (const item of items()) {
				<li class="static-for-row">
					<StaticBadge />
					<em>{'row'}</em>
				</li>
			}
		</ul>
		<button class="static-for-add" onClick={() => setItems([...items(), 'd'])}>
			{'add'}
		</button>
	</div>
}

function StaticForBodyApp() @{
	<ul class="static-for-body">
		@for (const item of ['a', 'b', 'c']) {
			<li class="static-for-body-row">
				<b>{'row'}</b>
			</li>
		}
	</ul>
}

function StaticIfBranch(props: { show: boolean }) @{
	<div class="static-if-branch">
		@if (props.show) {
			<p class="static-if-branch-yes">
				<b>{'yes'}</b>
			</p>
		} @else {
			<p class="static-if-branch-no">{'no'}</p>
		}
	</div>
}

function StaticIfBranchesApp() @{
	<>
		<StaticIfBranch show={true} />
		<StaticIfBranch show={true} />
		<StaticIfBranch show={false} />
		<StaticIfBranch show={false} />
	</>
}

// ── Mid-template locals + interleaved statements inside element children ──
// `.tsrx` lets you declare locals and run plain statements between JSX
// children. The Solid transform wraps the block in an IIFE so the statements
// execute as JS during render, their locals stay scoped to the enclosing
// element, and no source code leaks through as literal text.

const mid_template_log: string[] = [];

function MidTemplateLocalsApp() @{
	<div class="mid-template-shell">@{
		const [count, setCount] = createSignal(0);
		mid_template_log.push('ran');
		<>
			@for (const item of ['a', 'b']; index i) {
				<span class="mid-template-item">{item()}</span>
			}
			<p class="mid-template-count">{count()}</p>
			<button class="mid-template-inc" onClick={() => setCount(count() + 1)}>
				{'inc'}
			</button>
			<div class="mid-template-side"></div>
		</>
	}</div>
}

// ── Destructuring: object in props ──

function DestructuredPropsChild({ name, age }: { name: string; age: number }) @{
	<div class="destructured-props">
		{name}
		{' is '}
		{age}
	</div>
}

function DestructuredPropsApp() @{
	<DestructuredPropsChild name="Alice" age={30} />
}

// ── Destructuring: object in variable ──

function DestructuredObjVarApp() @{
	const { x, y } = usePosition();
	<p class="destructured-pos">
		{x}
		{','}
		{y}
	</p>
}

function usePosition() {
	return { x: 10, y: 20 };
}

// ── Tests ──

describe('tsrx-solid runtime', () => {
	beforeEach(() => {
		const original_console_error = console.error;
		console_error_spy = vi.spyOn(console, 'error').mockImplementation((...args) => {
			if (is_expected_error_log(args)) return;
			original_console_error(...args);
		});
	});

	afterEach(() => {
		console_error_spy?.mockRestore();
		console_error_spy = undefined;
	});

	// ── Basic rendering ──

	it('renders a basic component into the DOM', async () => {
		await render(BasicApp);
		expect(text('.greeting')).toBe('Hello world');
	});

	it('renders nested components', async () => {
		await render(NestedApp);
		expect(text('.child')).toBe('nested');
	});

	it('renders dynamic host elements', async () => {
		await render(DynamicElementApp);
		const element = container.querySelector('.dynamic-host');
		expect(element?.tagName).toBe('SECTION');
		expect(element?.textContent).toBe('dynamic element');
	});

	it('renders dynamic components', async () => {
		await render(DynamicComponentApp);
		expect(text('.dynamic-child')).toBe('dynamic component');
	});

	it('updates when the dynamic is prop changes', async () => {
		await render(DynamicSwitchApp);
		let element = container.querySelector('.dynamic-switch');
		expect(element?.tagName).toBe('SECTION');
		expect(element?.textContent).toBe('section');

		await click('.dynamic-switch-toggle');
		element = container.querySelector('.dynamic-switch');
		expect(element?.tagName).toBe('ARTICLE');
		expect(element?.textContent).toBe('article');
	});

	it('renders explicit text interpolation as text', async () => {
		await render(ExplicitTextApp);
		expect(text('.explicit-text-markup')).toBe('<span>Not HTML</span>');
		expect(container.querySelector('.explicit-text-markup span')).toBeNull();
		expect(text('.explicit-text-boolean')).toBe('false');
		expect(text('.explicit-text-null')).toBe('');
		expect(text('.explicit-text-undefined')).toBe('');
	});

	it('renders explicit html interpolation as html', async () => {
		await render(ExplicitHtmlApp);
		expect(text('.explicit-html-child')).toBe('safe enough');
		expect(container.querySelector('.explicit-html-child .html-node')?.tagName).toBe('SPAN');

		await click('.explicit-html-update');
		expect(text('.explicit-html-child')).toBe('updated');
		expect(container.querySelector('.explicit-html-child .html-node')?.tagName).toBe('STRONG');
	});

	it('lets native runtime resolve spread props before explicit html interpolation', async () => {
		await render(SpreadHtmlApp);
		expect(text('.spread-html-child')).toBe('safe enough');
		expect(container.querySelector('.spread-html-child .html-node')?.tagName).toBe('SPAN');

		await click('.spread-html-update-spread');
		expect(text('.spread-html-child')).toBe('safe enough');
		expect(container.querySelector('.spread-html-child .html-node')?.tagName).toBe('SPAN');

		await click('.spread-html-update-markup');
		expect(text('.spread-html-child')).toBe('updated');
		expect(container.querySelector('.spread-html-child .html-node')?.tagName).toBe('STRONG');
	});

	it('runs nested JavaScript blocks inside component-local callables', async () => {
		await render(CallableBlockRuntimeApp);
		expect(text('.decl-block')).toBe('decl-inner/decl-outer');
		expect(text('.arrow-block')).toBe('42');
		expect(text('.method-block')).toBe('method-inner/method-outer');
	});

	// ── Reactivity ──

	it('increments a counter on click (createSignal)', async () => {
		await render(CounterApp);
		expect(text('.count')).toBe('0');
		await click('.inc');
		expect(text('.count')).toBe('1');
		await click('.inc');
		expect(text('.count')).toBe('2');
	});

	// ── Refs ──

	it('supports ref={el} assignment sugar on elements', async () => {
		element_ref_captured = null;
		await render(ElementRefApp);
		await flush();
		expect(element_ref_captured).toBeInstanceOf(HTMLDivElement);
		expect(element_ref_captured!.textContent).toBe('ref test');
		expect(element_ref_captured!.className).toBe('ref-target');
	});

	it('supports ref={callback} on elements', async () => {
		callback_ref_captured = null;
		await render(ElementRefCallbackApp);
		expect(callback_ref_captured).toBeInstanceOf(HTMLDivElement);
		expect(callback_ref_captured!.textContent).toBe('ref callback');
	});

	it('supports ref on composite components via prop forwarding', async () => {
		composite_ref_captured = null;
		await render(CompositeRefApp);
		expect(composite_ref_captured).toBeInstanceOf(HTMLInputElement);
		expect(composite_ref_captured!.type).toBe('text');
	});

	it('ref={expr} on a composite component forwards through {...props} to the DOM element', async () => {
		spread_ref_captured = null;
		await render(SpreadRefApp);
		expect(spread_ref_captured).toBeInstanceOf(HTMLInputElement);
		expect(spread_ref_captured!.type).toBe('text');
	});

	it('supports multiple ref={...} on the same DOM element', async () => {
		multi_dom_a = null;
		multi_dom_b = null;
		await render(MultiDomRefApp);
		expect(multi_dom_a).toBeInstanceOf(HTMLInputElement);
		expect(multi_dom_b).toBeInstanceOf(HTMLInputElement);
		expect(multi_dom_a).toBe(multi_dom_b);
	});

	it('mixes TSRX ref={expr} and TSX-style ref={expr} on the same DOM element', async () => {
		mixed_keyword_node = null;
		mixed_jsx_node = null;
		await render(MixedDomRefApp);
		expect(mixed_keyword_node).toBeInstanceOf(HTMLInputElement);
		expect(mixed_keyword_node).toBe(mixed_jsx_node);
	});

	it('supports multiple ref={...} on the same composite component', async () => {
		multi_comp_a = null;
		multi_comp_b = null;
		multi_comp_c = null;
		await render(MultiCompRefApp);
		expect(multi_comp_a).toBeInstanceOf(HTMLInputElement);
		expect(multi_comp_b).toBeInstanceOf(HTMLInputElement);
		expect(multi_comp_c).toBeInstanceOf(HTMLInputElement);
		expect(multi_comp_a).toBe(multi_comp_b);
		expect(multi_comp_b).toBe(multi_comp_c);
	});

	it('ref={expr} propagates through nested composite components', async () => {
		deep_ref_captured = null;
		await render(DeepRefApp);
		expect(deep_ref_captured).toBeInstanceOf(HTMLInputElement);
		expect(deep_ref_captured!.type).toBe('text');
	});

	it('merges explicit callback refs with native refs', async () => {
		named_direct_node = null;
		named_direct_native_node = null;
		named_direct_anonymous_node = null;
		await render(NamedDirectRefApp);
		expect(named_direct_node).toBeInstanceOf(HTMLInputElement);
		expect(named_direct_node).toBe(named_direct_native_node);
		expect(named_direct_node).toBe(named_direct_anonymous_node);
		expect(container.querySelector('.named-direct-ref')!.hasAttribute('input_ref')).toBe(false);
	});

	it('supports explicit forwarding of named ref props into host ref', async () => {
		named_forward_node = null;
		await render(NamedForwardRefApp);
		expect(named_forward_node).toBeInstanceOf(HTMLInputElement);
		expect(named_forward_node!.className).toBe('named-forward-ref');
	});

	it('merges explicitly forwarded ref props with native ref after the spread', async () => {
		named_spread_before_node = null;
		named_spread_before_native_node = null;
		await render(NamedSpreadBeforeRefApp);
		expect(named_spread_before_node).toBeInstanceOf(HTMLInputElement);
		expect(named_spread_before_node).toBe(named_spread_before_native_node);
	});

	it('merges explicitly forwarded ref props with native ref before the spread', async () => {
		named_spread_after_node = null;
		named_spread_after_native_node = null;
		await render(NamedSpreadAfterRefApp);
		expect(named_spread_after_node).toBeInstanceOf(HTMLInputElement);
		expect(named_spread_after_node).toBe(named_spread_after_native_node);
	});

	it('merges ref props from multiple host spreads with one explicit ref', async () => {
		multi_spread_first_node = null;
		multi_spread_second_node = null;
		multi_spread_native_node = null;
		multi_spread_native_calls = 0;
		await render(MultiSpreadExplicitRefApp);
		expect(multi_spread_first_node).toBeInstanceOf(HTMLInputElement);
		expect(multi_spread_first_node).toBe(multi_spread_second_node);
		expect(multi_spread_first_node).toBe(multi_spread_native_node);
		expect(multi_spread_native_calls).toBe(1);
		expect(container.querySelector('.multi-spread-explicit-ref')!.hasAttribute('ref')).toBe(false);
	});

	it('assigns a variable ref on an element with a spread', async () => {
		spread_assigned_ref_node = null;
		await render(SpreadAssignedRefApp);
		await click('.spread-assigned-ref-check');
		const input = container.querySelector('.spread-assigned-ref');
		expect(input).toBeInstanceOf(HTMLInputElement);
		expect(spread_assigned_ref_node).toBe(input);
		expect(input!.getAttribute('title')).toBe('assigned');
	});

	it("calls a spread's ref and the element's own ref once each", async () => {
		spread_ref_calls.length = 0;
		await render(SpreadRefOnceApp);
		await flush();
		expect(spread_ref_calls).toEqual(['own', 'bag', 'own', 'bag']);
	});

	it('updates a reactive host spread beside a ref', async () => {
		await render(SpreadRefReactiveApp);
		const target = container.querySelector('.spread-ref-reactive-target') as HTMLButtonElement;
		expect(target.title).toBe('before');
		expect(target.disabled).toBe(false);
		await click('.spread-ref-reactive-update');
		expect(target.title).toBe('after');
		expect(target.disabled).toBe(true);
	});

	it("applies every spread's ref and the element's own ref once each", async () => {
		spreads_ref_calls.length = 0;
		spreads_assigned_node = undefined;
		await render(SpreadsRefOnceApp);
		await flush();
		expect(spreads_ref_calls).toEqual(['own', 'first', 'second', 'first', 'second']);

		const input = container.querySelector('.spreads-ref-once')!;
		expect(input.getAttribute('title')).toBe('first');
		expect(input.getAttribute('data-second')).toBe('second');
		expect(input.hasAttribute('ref')).toBe(false);

		await click('.spreads-ref-check');
		expect(spreads_assigned_node).toBe(container.querySelector('.spreads-ref-assigned'));
	});

	it('updates several reactive host spreads and their refs beside a ref', async () => {
		spreads_ref_calls.length = 0;
		await render(SpreadsRefReactiveApp);
		await flush();
		const target = container.querySelector('.spreads-ref-reactive') as HTMLButtonElement;
		expect(spreads_ref_calls).toEqual(['own', 'second']);
		expect([target.title, target.disabled]).toEqual(['before', false]);

		set_spreads_second({ disabled: true, ref: spreadsRef('second') });
		await flush();
		expect([target.title, target.disabled]).toEqual(['before', true]);

		// A bag that gains a ref applies it; one that loses it no longer does.
		spreads_ref_calls.length = 0;
		set_spreads_first({ title: 'after', ref: spreadsRef('gained') });
		await flush();
		expect(target.title).toBe('after');
		expect(spreads_ref_calls).toContain('gained');
		expect(spreads_ref_calls).not.toContain('own');

		spreads_ref_calls.length = 0;
		set_spreads_first({ title: 'last' });
		await flush();
		expect(target.title).toBe('last');
		expect(spreads_ref_calls).not.toContain('gained');
		expect(spreads_ref_calls).not.toContain('own');
		expect(target.hasAttribute('ref')).toBe(false);
	});

	it("applies a spread's ref again only when that ref changes", async () => {
		spreads_ref_calls.length = 0;
		await render(SpreadsRefChurnApp);
		await flush();
		const input = container.querySelector('.spreads-ref-churn') as HTMLInputElement;
		expect(spreads_ref_calls).toEqual(['own', 'first', 'second']);

		spreads_ref_calls.length = 0;
		set_spreads_churn_second({ 'data-x': '2', ref: spreads_churn_second_ref });
		await flush();
		set_spreads_churn_first({ title: 'b', ref: spreads_churn_first_ref });
		await flush();
		expect([input.title, input.getAttribute('data-x')]).toEqual(['b', '2']);
		expect(spreads_ref_calls).toEqual([]);

		set_spreads_churn_second({ 'data-x': '3', ref: spreadsRef('replaced') });
		await flush();
		expect(input.getAttribute('data-x')).toBe('3');
		expect(spreads_ref_calls).toEqual(['replaced']);
	});

	it("applies a spread bag's several refs again only when one of them changes", async () => {
		spreads_ref_calls.length = 0;
		await render(SpreadsRefsChurnApp);
		await flush();
		const input = container.querySelector('.spreads-refs-churn') as HTMLInputElement;
		expect(spreads_ref_calls).toEqual(['own', 'first', 'named', 'list-a', 'list-b']);

		spreads_ref_calls.length = 0;
		set_spreads_refs_first({ title: 'b', ref: spreads_churn_first_ref, extra: spreads_refs_named });
		await flush();
		set_spreads_refs_second({ 'data-x': '2', ref: spreads_refs_list });
		await flush();
		set_spreads_refs_first({ title: 'c', ref: spreads_churn_first_ref, extra: spreads_refs_named });
		await flush();
		expect([input.title, input.getAttribute('data-x')]).toEqual(['c', '2']);
		expect(spreads_ref_calls).toEqual([]);

		set_spreads_refs_first({ title: 'd', ref: spreadsRef('replaced'), extra: spreads_refs_named });
		await flush();
		expect(input.title).toBe('d');
		expect(spreads_ref_calls).toEqual(['replaced', 'named']);
	});

	it('creates the children of a spread wrapper once', async () => {
		spread_wrapper_child_runs = 0;
		await render(SpreadWrapperApp);
		await flush();
		const child = container.querySelector('.spread-wrapper-child');
		expect(child).not.toBeNull();
		expect(spread_wrapper_child_runs).toBe(1);

		for (const title of ['b', 'c', 'd']) {
			set_spread_wrapper_title(title);
			await flush();
		}
		expect(container.querySelector('.spread-wrapper')!.getAttribute('title')).toBe('d');
		expect(container.querySelector('.spread-wrapper-child')).toBe(child);
		expect(spread_wrapper_child_runs).toBe(1);
	});

	it('keeps the children of a spread host across prop changes', async () => {
		spreads_ref_calls.length = 0;
		await render(SpreadChildApp);
		await flush();
		const child = container.querySelector('.spread-child');
		const children = container.querySelector('.spreads-child');
		expect(child).not.toBeNull();
		expect(children).not.toBeNull();

		set_spread_child_title('after');
		await flush();
		expect(container.querySelector('.spread-child-host')!.getAttribute('title')).toBe('after');
		expect(container.querySelector('.spreads-child-host')!.getAttribute('title')).toBe('after');
		expect(container.querySelector('.spreads-child-host')!.getAttribute('data-extra')).toBe(
			'extra',
		);
		expect(container.querySelector('.spread-child')).toBe(child);
		expect(container.querySelector('.spreads-child')).toBe(children);
		expect(spreads_ref_calls).toEqual(['prop']);
	});

	for (const enabled of [false, true]) {
		it(`renders conditional host spreads when the condition is ${enabled}`, async () => {
			conditional_spread_and_node = null;
			conditional_spread_null_node = null;
			conditional_spread_if_node = null;
			await render(ConditionalSpreadApp, { enabled });
			const inputs = Array.from(
				container.querySelectorAll('.conditional-spread'),
			) as HTMLInputElement[];
			expect(inputs.map((input) => input.disabled)).toEqual([enabled, enabled, enabled, enabled]);
			expect(conditional_spread_and_node).toBe(inputs[1]);
			expect(conditional_spread_null_node).toBe(inputs[2]);
			expect(conditional_spread_if_node).toBe(inputs[3]);
		});
	}

	it('assigns explicitly adapted named ref props backed by value-like objects', async () => {
		named_ref_object.value = null;
		await render(NamedRefObjectApp);
		expect(named_ref_object.value).toBeInstanceOf(HTMLInputElement);
		expect(named_ref_object.value!.className).toBe('named-forward-ref');
	});

	// ── Reactive control flow: if ──

	it('toggles if-else branches on signal change (<Show>)', async () => {
		await render(IfReactiveApp);
		expect(text('.visible')).toBe('shown');
		expect(container.querySelector('.hidden')).toBeNull();

		await click('.toggle');
		expect(container.querySelector('.visible')).toBeNull();
		expect(text('.hidden')).toBe('hidden');

		await click('.toggle');
		expect(text('.visible')).toBe('shown');
	});

	// ── Reactive control flow: for-of ──

	it('adds and removes items in a for-of loop (<For>)', async () => {
		await render(ForReactiveApp);
		expect(container.querySelectorAll('.item').length).toBe(3);

		await click('.add');
		const items = container.querySelectorAll('.item');
		expect(items.length).toBe(4);
		expect(items[3].textContent).toBe('d');

		await click('.remove');
		const after = container.querySelectorAll('.item');
		expect(after.length).toBe(3);
		expect(after[0].textContent).toBe('b');
	});

	it('updates a for-of loop keyed by its declared index (#933)', async () => {
		await render(ForKeyedByIndexApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.keyed-index-item'), (item) => item.textContent);
		expect(rows()).toEqual(['0:a', '1:b']);

		await click('.reverse');
		expect(rows()).toEqual(['0:b', '1:a', '2:c']);
	});

	it('updates a for-of loop keyed by its item and declared index (#933)', async () => {
		await render(ForKeyedByItemAndIndexApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.keyed-pair-item'), (item) => item.textContent);
		expect(rows()).toEqual(['a', 'b']);

		await click('.reverse');
		expect(rows()).toEqual(['b', 'a']);
	});

	it('keeps destructured names current in a loop keyed by its index (#933)', async () => {
		await render(ForPatternKeyedByIndexApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.pattern-index-item'), (item) => item.textContent);
		expect(rows()).toEqual(['a', 'b']);

		await click('.reverse');
		expect(rows()).toEqual(['b', 'a']);
	});

	it('keeps destructured names current when an item is replaced under its key', async () => {
		await render(ForPatternReplacedUnderKeyApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.pattern-replaced-item'), (item) => item.textContent);
		expect(rows()).toEqual(['a1']);

		await click('.replace');
		expect(rows()).toEqual(['a2']);
	});

	it('destructures the item, not its accessor, in a loop keyed by the item', async () => {
		await render(ForPatternKeyedByItemApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.pattern-item-key'), (item) => item.textContent);
		expect(rows()).toEqual(['a1', 'b1']);

		await click('.replace');
		expect(rows()).toEqual(['b2', 'a1']);
	});

	it('destructures the item, not its accessor, in a loop with only an index', async () => {
		await render(ForPatternIndexOnlyApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.pattern-index-only'), (item) => item.textContent);
		expect(rows()).toEqual(['0a', '1b']);

		await click('.reverse');
		expect(rows()).toEqual(['0b', '1a']);
	});

	it('reads the destructured names of each loop in nested keyed loops', async () => {
		await render(ForNestedPatternApp);
		expect(
			Array.from(container.querySelectorAll('.nested-pattern-item'), (item) => item.textContent),
		).toEqual(['p-x', 'p-y']);
	});

	it('renders a destructured component as a tag and follows the row', async () => {
		await render(ForPatternComponentTagApp);
		expect(text('.icon')).toBe('star:a');

		await click('.swap');
		expect(text('.icon')).toBe('dot:a');
	});

	it('renders the holes of a sparse array in a loop keyed by its index', async () => {
		await render(ForSparseKeyedByIndexApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.sparse-item'), (item) => item.textContent);
		expect(rows()).toEqual(['0:a', '1:undefined', '2:c']);

		await click('.reverse');
		expect(rows()).toEqual(['0:c', '1:b']);
	});

	it('renders and updates a for-of loop over a Set (#1070)', async () => {
		await render(ForSetSignalApp);
		const rows = () => Array.from(container.querySelectorAll('.tag'), (item) => item.textContent);
		expect(rows()).toEqual(['X', 'Y']);

		await click('.add');
		expect(rows()).toEqual(['X', 'Y', 'Z']);

		await click('.clear');
		expect(rows()).toEqual(['none']);
	});

	it('tracks a store array a for-of loop walks', async () => {
		await render(ForStoreApp);
		const rows = () =>
			Array.from(container.querySelectorAll('.store-item'), (item) => item.textContent);
		expect(rows()).toEqual(['a', 'b']);

		await click('.add');
		expect(rows()).toEqual(['a', 'b', 'c']);
	});

	it('renders filtered for-of items', async () => {
		await render(ForFilteredApp);
		expect(
			Array.from(container.querySelectorAll('.continue-item'), (item) => item.textContent),
		).toEqual(['a', 'c']);
	});

	it('keeps prior JSX children when conditional output skips a for-of continuation', async () => {
		await render(ForContinueAfterPriorJsxApp);
		expect(
			Array.from(container.querySelectorAll('.continue-before'), (item) => item.textContent),
		).toEqual(['before-a', 'before-empty', 'before-c']);
		expect(
			Array.from(container.querySelectorAll('.continue-after'), (item) => item.textContent),
		).toEqual(['after-a', 'after-c']);
	});

	// ── Reactive control flow: switch ──

	it('switches rendered branch on signal change (<Switch>/<Match>)', async () => {
		await render(SwitchReactiveApp);
		expect(text('.page')).toBe('Home');

		await click('.go-about');
		expect(text('.page')).toBe('About');

		await click('.go-unknown');
		expect(text('.page')).toBe('404');
	});

	it('renders @switch arms when the loop variable is named Match', async () => {
		await render(LoopVariableMatchNameApp);
		expect(
			Array.from(container.querySelectorAll('.match-rows > li'), (item) => item.textContent),
		).toEqual(['a:A', 'other']);
	});

	it('renders @if through the generated Show beside a setup local Show', async () => {
		await render(LocalShowNameApp);
		expect(text('.local-show .authored-show-child')).toBe('authored');
		expect(text('.generated-show-child')).toBe('on');
		expect(container.querySelector('.local-show .generated-show-child')).toBeNull();

		await click('.toggle-local-show');
		expect(text('.generated-show-child')).toBe('off');
	});

	it.each(['static-if', 'static-for', 'static-switch', 'static-pending', 'static-catch'])(
		'renders each instance of a component whose %s subtree reads no binding',
		async (class_name) => {
			await render(StaticControlFlowTwiceApp);
			expect(container.querySelectorAll(`.${class_name}`).length).toBe(2);
		},
	);

	it('evaluates a plain guard return once at setup (non-reactive)', async () => {
		await render(GuardTrailingReturnApp);
		expect(text('.guard-rest')).toBe('rest');
		expect(container.querySelector('.guard-result')).toBeNull();

		// `if (kind() === 'done') return …` is plain JS that runs once during
		// component setup, exactly like any Solid component body. Flipping the
		// signal does not re-run the guard, so the trailing output stays put.
		// Reactive conditional rendering is done with `@if`.
		await click('.guard-done');
		expect(text('.guard-rest')).toBe('rest');
		expect(container.querySelector('.guard-result')).toBeNull();
	});

	// ── Composite children ──

	it('passes children through composite components', async () => {
		await render(ChildrenApp);
		expect(container.querySelector('.wrapper span')!.textContent).toBe('inside wrapper');
	});

	it('toggles if-statement children inside composite components', async () => {
		await render(IfChildrenApp);
		expect(container.querySelector('.inner-visible')).toBeNull();

		await click('.toggle');
		expect(text('.inner-visible')).toBe('inner shown');

		await click('.toggle');
		expect(container.querySelector('.inner-visible')).toBeNull();
	});

	// ── Scoped CSS ──

	it('applies scoped CSS class', async () => {
		await render(StyledApp);
		expect(container.querySelector('div')!.className).toContain('styled');
	});

	// ── Try/catch: error boundary ──

	it('catches synchronous child errors (<Errored>)', async () => {
		await render(ErrorBoundaryApp);
		expect(text('.caught')).toBe('sync boom');
	});

	it('binds a destructured @catch pattern to the thrown value', async () => {
		await render(DestructuredErrorApp);
		expect(text('.caught')).toBe('sync boom');
	});

	it('lets the @catch body reassign its binding', async () => {
		await render(ReassignedErrorApp);
		expect(text('.caught')).toBe('reassigned: sync boom');
	});

	it('binds a @catch parameter named like the generated accessor', async () => {
		await render(AccessorNamedErrorApp);
		expect(text('.caught')).toBe('sync boom');
	});

	it('binds @catch to a thrown non-Error value', async () => {
		await render(ThrownStringApp);
		expect(text('.caught')).toBe('string string boom');
	});

	it('recovers from error via reset and re-triggers on signal change', async () => {
		await render(ErrorToggleApp);
		expect(text('.ok')).toBe('no error');

		await click('.trigger-error');
		expect(text('.caught')).toBe('conditional boom');
		expect(container.querySelector('.ok')).toBeNull();

		await click('.reset');
		expect(text('.ok')).toBe('no error');
		expect(container.querySelector('.caught')).toBeNull();
	});

	// ── Try/pending: Loading ──

	it('shows pending fallback then resolves (<Loading> + lazy)', async () => {
		let resolve_fn: (mod: { default: typeof ResolvedChild }) => void;
		const loader = () =>
			new Promise<{ default: typeof ResolvedChild }>((r) => {
				resolve_fn = r;
			});

		await render(SuspenseApp, { loader });
		expect(text('.pending')).toBe('loading...');
		expect(container.querySelector('.resolved')).toBeNull();

		resolve_fn!({ default: ResolvedChild });
		await flush();
		await flush();
		expect(text('.resolved')).toBe('hello');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('renders nothing for an empty pending fallback then resolves (<Loading> + lazy)', async () => {
		let resolve_fn: (mod: { default: typeof ResolvedChild }) => void;
		const loader = () =>
			new Promise<{ default: typeof ResolvedChild }>((r) => {
				resolve_fn = r;
			});

		await render(EmptyPendingSuspenseApp, { loader });
		expect(container.innerHTML).toBe('');
		expect(container.querySelector('.resolved')).toBeNull();

		resolve_fn!({ default: ResolvedChild });
		await flush();
		await flush();
		expect(text('.resolved')).toBe('hello');
	});

	// ── Try/pending/catch: Loading + Errored ──

	it('shows pending then catches rejected promise (<Errored>)', async () => {
		let reject_fn: (error: Error) => void;
		const loader = () => {
			const p = new Promise<{ default: typeof ResolvedChild }>((_, r) => {
				reject_fn = r;
			});
			// Attach a no-op catch so the rejection isn't reported as unhandled
			// before Solid's lazy() observes it.
			p.catch(() => {});
			return p;
		};

		await render(SuspenseErrorApp, { loader });
		expect(text('.pending')).toBe('loading...');

		reject_fn!(new Error('async fail'));
		await flush();
		await flush();
		expect(text('.caught')).toBe('async fail');
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.resolved')).toBeNull();
	});

	it('resolves successfully through Loading + Errored', async () => {
		let resolve_fn: (mod: { default: typeof ResolvedChild }) => void;
		const loader = () =>
			new Promise<{ default: typeof ResolvedChild }>((r) => {
				resolve_fn = r;
			});

		await render(SuspenseErrorApp, { loader });
		expect(text('.pending')).toBe('loading...');

		resolve_fn!({ default: ResolvedChild });
		await flush();
		await flush();
		expect(text('.resolved')).toBe('hello');
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.caught')).toBeNull();
	});

	// ── Nested try blocks ──

	it('inner try/catch handles errors without propagating to outer', async () => {
		await render(NestedTryApp);
		expect(text('.inner-caught')).toBe('inner error');
		expect(container.querySelector('.outer-caught')).toBeNull();
		expect(container.querySelector('.outer')).not.toBeNull();
	});

	// ── Control flow inside try bodies ──

	it('toggles if-else branches inside a try block', async () => {
		await render(IfInsideTryApp);
		expect(text('.branch-a')).toBe('visible');

		await click('.toggle');
		expect(text('.branch-b')).toBe('alternate');
		expect(container.querySelector('.branch-a')).toBeNull();

		await click('.toggle');
		expect(text('.branch-a')).toBe('visible');
	});

	it('adds items in a for-of loop inside a try block', async () => {
		await render(ForInsideTryApp);
		expect(container.querySelectorAll('.try-item').length).toBe(2);

		await click('.add');
		expect(container.querySelectorAll('.try-item').length).toBe(3);
		expect(container.querySelectorAll('.try-item')[2].textContent).toBe('z');
	});

	// ── Signals inside control flow ──

	it('supports createSignal inside an if-branch', async () => {
		await render(SignalInIfApp);
		expect(text('.sig-if-count')).toBe('0');

		await click('.sig-if-inc');
		expect(text('.sig-if-count')).toBe('1');

		await click('.sig-if-toggle');
		expect(text('.sig-if-hidden')).toBe('hidden');
		expect(container.querySelector('.sig-if-count')).toBeNull();
	});

	it('supports createSignal inside a for-of loop body', async () => {
		await render(SignalInForApp);
		const items = container.querySelectorAll('.sig-for-item');
		expect(items.length).toBe(2);

		await click('.sig-for-click-a');
		expect(container.querySelector('.sig-for-item span')!.textContent).toBe('a!');
	});

	it('supports createSignal inside a switch case', async () => {
		await render(SignalInSwitchApp);
		expect(text('.sig-switch-val')).toBe('0');

		await click('.sig-switch-inc');
		expect(text('.sig-switch-val')).toBe('1');

		await click('.sig-switch-go');
		expect(text('.sig-switch-val')).toBe('about page');
	});

	it('supports signals in both if-else branches independently', async () => {
		await render(SignalInBothBranchesApp);
		expect(text('.branch-val')).toBe('10');

		await click('.branch-inc');
		expect(text('.branch-val')).toBe('11');

		await click('.branch-toggle');
		expect(text('.branch-val')).toBe('20');

		await click('.branch-inc');
		expect(text('.branch-val')).toBe('21');
	});

	// ── Signals closing over parent scope ──

	it('signal in if-branch correctly closes over parent scope variables', async () => {
		await render(SignalClosingOverScopeApp);
		// base=5, multiplier=2 → 10
		expect(text('.scope-result')).toBe('10');

		await click('.scope-inc-base');
		// base=6, multiplier=2 → 12
		expect(text('.scope-result')).toBe('12');

		await click('.scope-inc-mult');
		// base=6, multiplier=3 → 18
		expect(text('.scope-result')).toBe('18');
	});

	it('keeps reactive expressions after a plain guard return, but the guard is setup-once', async () => {
		await render(GuardReturnWithSignalsApp);
		expect(text('.early-count')).toBe('0');
		expect(text('.early-doubled')).toBe('0');

		// Reactive JSX expressions in the trailing output still update...
		await click('.early-inc');
		expect(text('.early-count')).toBe('1');
		expect(text('.early-doubled')).toBe('2');

		// ...but `if (skip()) return null` ran once at setup, so flipping `skip`
		// does not unmount the early output.
		await click('.early-skip');
		expect(text('.early-count')).toBe('1');
		expect(text('.early-doubled')).toBe('2');
	});

	it('conditional branch template updates reactively', async () => {
		await render(ConditionalBranchTemplateApp);
		expect(text('.template-return-toggle')).toBe('toggle');
		expect(text('.template-return-rest')).toBe('rest');
		expect(container.querySelector('.template-return-guard')).toBeNull();

		await click('.template-return-toggle');
		expect(text('.template-return-toggle')).toBe('toggle');
		expect(text('.template-return-guard')).toBe('guard');
		expect(container.querySelector('.template-return-rest')).toBeNull();
	});

	// ── Static structure ──

	it('renders static elements inside control flow branches', async () => {
		await render(StaticInBranchApp);
		expect(text('.branch-static span')).toBe('Always the same');

		await click('.static-toggle');
		expect(container.querySelector('.branch-static')).toBeNull();

		await click('.static-toggle');
		expect(text('.branch-static span')).toBe('Always the same');
	});

	it('renders mixed static and dynamic siblings correctly', async () => {
		await render(MixedStaticDynamicApp);
		expect(text('.static-header h1')).toBe('Static Title');
		expect(text('.dynamic-count')).toBe('0');
		expect(text('.static-footer')).toBe('Static Footer');

		await click('.mixed-inc');
		expect(text('.dynamic-count')).toBe('1');
		expect(text('.static-header h1')).toBe('Static Title');
		expect(text('.static-footer')).toBe('Static Footer');
	});

	it('renders a fully static component correctly', async () => {
		await render(FullyStaticApp);
		expect(text('.all-static h2')).toBe('Title');
		expect(text('.all-static p')).toBe('Paragraph');
	});

	it('renders a static component used twice as two nodes', async () => {
		await render(StaticTwiceApp);
		const badges = container.querySelectorAll('.static-twice > .static-badge');
		expect(badges.length).toBe(2);
		expect([...badges].map((badge) => badge.textContent)).toEqual(['plain', 'plain']);
	});

	it('renders a static component used three times as three nodes', async () => {
		await render(StaticThriceApp);
		const badges = container.querySelectorAll('.static-thrice > .static-badge');
		expect(badges.length).toBe(3);
		expect([...badges].map((badge) => badge.textContent)).toEqual(['plain', 'plain', 'plain']);
	});

	it('gives each instance of a component its own static output', async () => {
		await render(StaticPanelsApp);
		const panels = container.querySelectorAll('.static-panel');
		expect(panels.length).toBe(2);
		for (const panel of panels) {
			expect(panel.querySelector('.static-panel-title')?.textContent).toBe('Panel');
			expect(panel.querySelector('.static-panel-toggle')?.textContent).toBe('closed');
		}
	});

	it('renders a static component inside @if beside one outside it', async () => {
		const badge_count = () => container.querySelectorAll('.static-if .static-badge').length;
		await render(StaticInIfApp);
		expect(badge_count()).toBe(1);
		expect(container.querySelector('.static-if-text')).toBeNull();

		await click('.static-if-toggle');
		expect(badge_count()).toBe(2);
		expect(text('.static-if-text i')).toBe('shown');

		await click('.static-if-toggle');
		expect(badge_count()).toBe(1);
		expect(container.querySelector('.static-if-text')).toBeNull();

		await click('.static-if-toggle');
		expect(badge_count()).toBe(2);
		expect(text('.static-if-text i')).toBe('shown');
	});

	it('renders a static component in every @for row', async () => {
		const expect_rows = (count: number) => {
			const rows = container.querySelectorAll('.static-for-row');
			expect(rows.length).toBe(count);
			for (const row of rows) {
				expect(row.querySelector('.static-badge')?.textContent).toBe('plain');
				expect(row.querySelector('em')?.textContent).toBe('row');
			}
		};
		await render(StaticInForApp);
		expect_rows(3);

		await click('.static-for-add');
		expect_rows(4);
	});

	it('renders a static @for body in every row', async () => {
		await render(StaticForBodyApp);
		const rows = container.querySelectorAll('.static-for-body > .static-for-body-row');
		expect([...rows].map((row) => row.textContent)).toEqual(['row', 'row', 'row']);
	});

	it('renders the static @if branch of each instance', async () => {
		await render(StaticIfBranchesApp);
		const branches = container.querySelectorAll('.static-if-branch');
		expect(branches.length).toBe(4);
		expect([...branches].map((branch) => branch.textContent)).toEqual(['yes', 'yes', 'no', 'no']);
	});

	// ── Mid-template locals + interleaved statements ──

	it('executes mid-template statements and keeps locals scoped to the element', async () => {
		mid_template_log.length = 0;
		await render(MidTemplateLocalsApp);

		// The inner <div> body is a pure statement (`mid_template_log.push('ran')`).
		// If the transform emitted it as a JSX text child the source code would
		// render as literal text; the IIFE wrapping lets the side effect fire
		// and leaves the element visually empty.
		expect(mid_template_log).toEqual(['ran']);
		expect(container.querySelector('.mid-template-side')!.textContent).toBe('');

		// Siblings around the local declaration render normally.
		const items = container.querySelectorAll('.mid-template-item');
		expect(items.length).toBe(2);
		expect(items[0].textContent).toBe('a');
		expect(items[1].textContent).toBe('b');

		// The locally-declared signal stays reactive across clicks — declared
		// mid-template yet closed over by sibling JSX in the same IIFE scope.
		expect(text('.mid-template-count')).toBe('0');
		await click('.mid-template-inc');
		expect(text('.mid-template-count')).toBe('1');
		await click('.mid-template-inc');
		expect(text('.mid-template-count')).toBe('2');

		// Re-rendering shouldn't duplicate the side-effect — the IIFE runs
		// once during setup, not on every reactive update.
		expect(mid_template_log).toEqual(['ran']);
	});

	// ── Destructuring ──

	it('object destructuring in props works at runtime', async () => {
		await render(DestructuredPropsApp);
		expect(text('.destructured-props')).toBe('Alice is 30');
	});

	it('object destructuring in variables works at runtime', async () => {
		await render(DestructuredObjVarApp);
		expect(text('.destructured-pos')).toBe('10,20');
	});
});

// ── Element `@{ }` children inside control-flow bodies ──

function BlockChildControlFlowApp() @{
	const [on, setOn] = createSignal(false);
	const kind = 'a';
	<div>
		@if (on()) {
			<p class="if-block">@{
				const v = 'if';
				<b>{v}</b>
			}</p>
		}
		@for (const item of ['x', 'y']) {
			<p class="for-block">@{
				const v = `for-${item}`;
				<b>{v}</b>
			}</p>
		}
		@switch (kind) {
			@case 'a': {
				<p class="switch-block">@{
					const v = 'switch';
					<b>{v}</b>
				}</p>
			}
		}
		@try {
			<p class="try-block">@{
				const v = 'try';
				<b>{v}</b>
			}</p>
		} @catch (error) {
			<p>{'failed'}</p>
		}
		<button class="show-if-block" onClick={() => setOn(true)}>
			{'show'}
		</button>
	</div>
}

// ── Switch discriminant with a side effect ──

const switch_queue: string[] = [];

function SwitchQueueApp() @{
	@switch (switch_queue.shift()) {
		@case 'loading': {
			<p class="queue-branch">{'Loading'}</p>
		}
		@case 'ready': {
			<p class="queue-branch">{'Ready'}</p>
		}
		@default: {
			<p class="queue-branch">{'Unknown'}</p>
		}
	}
}

// ── Whole-body `@{ }` blocks ──

const block_runs = { if: 0, elseIf: 0, case: 0 };

function WholeBodyBlockApp() @{
	const [k, setK] = createSignal(0);
	const [on] = createSignal(true);
	const [off] = createSignal(false);
	const kind = 'a';
	const other = 'z';
	<div>
		@if (on()) {
			@{
				const value = (block_runs.if++, k());
				<i class="whole-if">{`if ${value}`}</i>
			}
		}
		@if (off()) {
			<b />
		} @else if (on()) {
			@{
				const value = (block_runs.elseIf++, k());
				<i class="whole-else-if">{`else-if ${value}`}</i>
			}
		}
		@switch (kind) {
			@case 'a': {
				@{
					const value = (block_runs.case++, k());
					<i class="whole-case">{`case ${value}`}</i>
				};
			}
		}
		@switch (other) {
			@case 'a': {
				<b />
			}
			@default: {
				@{
					const value = 'default';
					<i class="whole-default">{value}</i>
				};
			}
		}
		<button class="bump-k" onClick={() => setK(k() + 1)}>
			{'bump'}
		</button>
	</div>
}

// ── Switch discriminant that is a promise ──

const switch_promise: Promise<string> = Promise.resolve('a');

function SwitchPromiseApp() @{
	const read = (): unknown => switch_promise;
	@switch (read()) {
		@case 'a': {
			<p class="promise-branch">{'a'}</p>
		}
		@default: {
			<p class="promise-branch">{'default'}</p>
		}
	}
}

// ── Fallback bodies with setup ──

const fallback_runs: string[] = [];

function FallbackSetupApp() @{
	const [n, setN] = createSignal(0);
	const [show] = createSignal(false);
	const [mode] = createSignal('z');
	const [items] = createSignal<string[]>([]);
	<div>
		@if (show()) {
			<b />
		} @else {
			fallback_runs.push('else');
			const label = `else ${n()}`;
			<p class="else-fallback">{label}</p>
		}
		@if (show()) {
			<b />
		} @else if (show()) {
			<i />
		} @else {
			fallback_runs.push('else-chain');
			const label = `else-chain ${n()}`;
			<p class="else-chain-fallback">{label}</p>
		}
		@switch (mode()) {
			@case 'a': {
				<b />
			}
			@default: {
				fallback_runs.push('default');
				const label = `default ${n()}`;
				<p class="default-fallback">{label}</p>
			}
		}
		<ul>
			@for (const item of items()) {
				<li>{item}</li>
			} @empty {
				fallback_runs.push('empty');
				const label = `empty ${n()}`;
				<li class="empty-fallback">{label}</li>
			}
		</ul>
		<button class="bump-fallback" onClick={() => setN(n() + 1)}>
			{'bump'}
		</button>
	</div>
}

const pending_runs: string[] = [];

function PendingSetupApp() @{
	const [n, setN] = createSignal(0);
	const NeverChild = lazy(() => new Promise<{ default: typeof ResolvedChild }>(() => {}));
	<div>
		@try {
			<NeverChild value="never" />
		} @pending {
			pending_runs.push('pending');
			const label = `pending ${n()}`;
			<p class="pending-fallback">{label}</p>
		}
		<button class="bump-pending" onClick={() => setN(n() + 1)}>
			{'bump'}
		</button>
	</div>
}

// ── @try and @catch bodies with setup ──

const try_runs = { body: 0, catch: 0 };
let try_should_throw = false;

function TrySetupApp() @{
	const [k, setK] = createSignal(0);
	<div>
		@try {
			try_runs.body++;
			if (try_should_throw) {
				throw new Error(`boom ${k()}`);
			}
			const label = `body ${k()}`;
			<p class="try-body">
				{label}
				<i class="try-live">{k()}</i>
			</p>
		} @catch (err, reset) {
			try_runs.catch++;
			const label = `caught ${k()}`;
			<>
				<p class="try-caught">{label}</p>
				<p class="try-caught-live">{`${(err as Error).message} / ${k()}`}</p>
				<button
					class="try-reset"
					onClick={() => {
						try_should_throw = false;
						reset();
					}}
				>
					{'reset'}
				</button>
			</>
		}
		<button class="try-bump" onClick={() => setK(k() + 1)}>
			{'bump'}
		</button>
	</div>
}

let resolve_try_async: (value: string) => void = () => {};

function TryAsyncSetupApp() @{
	const value = createMemo(
		() =>
			new Promise<string>((resolve) => {
				resolve_try_async = resolve;
			}),
	);
	<div>
		@try {
			const v = value();
			<p class="try-async">{v}</p>
		} @pending {
			<p class="try-async-pending">{'loading'}</p>
		}
	</div>
}

describe('tsrx-solid control-flow bodies', () => {
	it('renders a whole-body @{ } block and runs its setup once', async () => {
		block_runs.if = block_runs.elseIf = block_runs.case = 0;
		await render(WholeBodyBlockApp);
		expect(text('.whole-if')).toBe('if 0');
		expect(text('.whole-else-if')).toBe('else-if 0');
		expect(text('.whole-case')).toBe('case 0');
		expect(text('.whole-default')).toBe('default');
		const nodes = Array.from(container.querySelectorAll('i'));

		await click('.bump-k');
		await click('.bump-k');
		// The setup reads `k()` but runs untracked, as a body without `@{ }` does.
		expect(block_runs).toEqual({ if: 1, elseIf: 1, case: 1 });
		expect(Array.from(container.querySelectorAll('i'))).toEqual(nodes);
	});

	it('runs the setup of a fallback body once', async () => {
		fallback_runs.length = 0;
		await render(FallbackSetupApp);
		const labels = () =>
			['.else-fallback', '.else-chain-fallback', '.default-fallback', '.empty-fallback'].map(text);
		expect(labels()).toEqual(['else 0', 'else-chain 0', 'default 0', 'empty 0']);
		expect([...fallback_runs].sort()).toEqual(['default', 'else', 'else-chain', 'empty']);
		const nodes = Array.from(container.querySelectorAll('p, li'));

		await click('.bump-fallback');
		await click('.bump-fallback');
		// The setup reads `n()` but runs untracked, as in the other branch bodies.
		expect([...fallback_runs].sort()).toEqual(['default', 'else', 'else-chain', 'empty']);
		expect(labels()).toEqual(['else 0', 'else-chain 0', 'default 0', 'empty 0']);
		expect(Array.from(container.querySelectorAll('p, li'))).toEqual(nodes);
	});

	it('runs the setup of a @pending body once', async () => {
		pending_runs.length = 0;
		await render(PendingSetupApp);
		await flush();
		expect(text('.pending-fallback')).toBe('pending 0');
		expect(pending_runs).toEqual(['pending']);
		const node = container.querySelector('.pending-fallback');

		await click('.bump-pending');
		await click('.bump-pending');
		expect(pending_runs).toEqual(['pending']);
		expect(text('.pending-fallback')).toBe('pending 0');
		expect(container.querySelector('.pending-fallback')).toBe(node);
	});

	it('runs the setup of a @try body once', async () => {
		try_runs.body = try_runs.catch = 0;
		try_should_throw = false;
		await render(TrySetupApp);
		expect(text('.try-body')).toBe('body 00');
		const node = container.querySelector('.try-body');

		await click('.try-bump');
		await click('.try-bump');
		// The setup reads `k()` but runs untracked; the rendered `k()` updates.
		expect(try_runs).toEqual({ body: 1, catch: 0 });
		expect(text('.try-body')).toBe('body 02');
		expect(container.querySelector('.try-body')).toBe(node);
	});

	it('runs the setup of a @catch body once, and reset() runs the @try body again', async () => {
		try_runs.body = try_runs.catch = 0;
		try_should_throw = true;
		await render(TrySetupApp);
		expect(try_runs).toEqual({ body: 1, catch: 1 });
		expect(text('.try-caught')).toBe('caught 0');
		expect(text('.try-caught-live')).toBe('boom 0 / 0');
		const node = container.querySelector('.try-caught');

		await click('.try-bump');
		await click('.try-bump');
		expect(try_runs).toEqual({ body: 1, catch: 1 });
		expect(text('.try-caught')).toBe('caught 0');
		expect(text('.try-caught-live')).toBe('boom 0 / 2');
		expect(container.querySelector('.try-caught')).toBe(node);

		await click('.try-reset');
		expect(try_runs).toEqual({ body: 2, catch: 1 });
		expect(container.querySelector('.try-caught')).toBeNull();
		expect(text('.try-body')).toBe('body 22');
	});

	it('shows a @try body whose setup reads an async value once it resolves', async () => {
		await render(TryAsyncSetupApp);
		await flush();
		expect(text('.try-async-pending')).toBe('loading');

		resolve_try_async('ready');
		await flush();
		expect(text('.try-async')).toBe('ready');
		expect(container.querySelector('.try-async-pending')).toBeNull();
	});

	it('compares a promise discriminant as a value, as a JavaScript switch does', async () => {
		await render(SwitchPromiseApp);
		await flush();
		expect(text('.promise-branch')).toBe('default');
	});

	it("renders an element's @{ } child inside @if, @for, @switch and @try bodies", async () => {
		await render(BlockChildControlFlowApp);
		expect(Array.from(container.querySelectorAll('.for-block'), (node) => node.innerHTML)).toEqual([
			'<b>for-x</b>',
			'<b>for-y</b>',
		]);
		expect(text('.switch-block')).toBe('switch');
		expect(text('.try-block')).toBe('try');
		expect(container.querySelector('.if-block')).toBeNull();

		await click('.show-if-block');
		expect(container.querySelector('.if-block')?.innerHTML).toBe('<b>if</b>');
	});

	it('reads a @switch discriminant once for all cases', async () => {
		switch_queue.splice(0, switch_queue.length, 'ready', 'loading');
		await render(SwitchQueueApp);
		expect(text('.queue-branch')).toBe('Ready');
		expect(switch_queue).toEqual(['loading']);
	});
});

// ── Static @if conditions ──

function StaticIfApp() @{
	<div>
		@if (true) {
			<p class="static-true">{'shown'}</p>
		} @else {
			<p class="static-true">{'hidden'}</p>
		}
		@if (false) {
			<p class="static-false">{'shown'}</p>
		}
		@if (import.meta.env.MODE) {
			<p class="static-env">{'env'}</p>
		}
	</div>
}

describe('tsrx-solid static @if conditions', () => {
	it('renders the branch a static condition selects', async () => {
		await render(StaticIfApp);
		expect(text('.static-true')).toBe('shown');
		expect(container.querySelector('.static-false')).toBeNull();
		expect(text('.static-env')).toBe('env');
	});
});

runSwitchFallthroughRuntimeTests();
runForOfSourcesRuntimeTests();
runComponentPropsRuntimeTests({
	async mount(Component, props) {
		const [current, set_current] = createSignal(props);
		await render(() => <Component {...current()} />);
		return async (next) => {
			set_current(next);
			await flush();
		};
	},
});
describe('tsrx-solid component props with a computed name', () => {
	component Field(name: string = 'a', ...{ [name]: value, ...others }: Record<string, string>) @{
		<p>
			@for (const name of ['row']) {
				<i>{`${name} ${value} ${Object.keys(others)}`}</i>
			}
		</p>
	}

	it('follows the name and the other props', async () => {
		const [props, set_props] = createSignal<Record<string, string>>({ a: 'x', b: 'y' });
		await render(() => <Field {...props()} />);
		expect(container.textContent).toBe('row x b');
		set_props({ name: 'b', a: 'x', b: 'y' });
		await flush();
		expect(container.textContent).toBe('row y a');
	});
});
runForOfHeadScopeRuntimeTests();
runTsxExpressionTsrxRuntimeTests();
runJsxTextWhitespaceRuntimeTests({ nbsp: 'trimmed', references: 'html' });
runScriptBodyRuntimeTests();
runNullishSpreadRefRuntimeTests();
runExpressionSpreadRefRuntimeTests();
runArraySpreadRefRuntimeTests({ refObjects: false, ownRef: false });
runArrayRefRuntimeTests({ refObjects: false, falsyEntries: false, spreadRef: false });
