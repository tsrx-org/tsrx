import type { MockInstance } from 'vitest';
import { createElement, useState, use } from 'react';
import { renderToString } from 'react-dom/server';
import { create_ref_prop, mergeRefs } from '@tsrx/react/ref';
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
import { runGeneratorSpreadRefRuntimeTests } from '@tsrx/core/test-harness/runtime/generator-spread-ref';
import { runSpreadRefOrderRuntimeTests } from '@tsrx/core/test-harness/runtime/spread-ref-order';
import { runStaticContainersRuntimeTests } from '@tsrx/core/test-harness/runtime/static-containers';
import {
	StaticContainers,
	counted,
} from '@tsrx/core/test-harness/runtime/static-containers-components.tsrx';
import { runStaticFragmentMarkupTests } from '@tsrx/core/test-harness/runtime/static-fragment-markup';
import * as StaticFragmentMarkup from '@tsrx/core/test-harness/runtime/static-fragment-markup-components.tsrx';
import { runAssignedImportMemberRuntimeTests } from '@tsrx/core/test-harness/runtime/assigned-import-member';
import { AssignedImportMember } from '@tsrx/core/test-harness/runtime/assigned-import-member-components.tsrx';
import { runGeneratedImportBindingsRuntimeTests } from '@tsrx/core/test-harness/runtime/generated-import-bindings';

const EXPECTED_ERROR_LOG_SNIPPETS = [
	'sync boom',
	'conditional boom',
	'async fail',
	'rejected',
	'inner error',
	'body boom',
	'pending boom',
	'The above error occurred in the <',
	'React will try to recreate this component tree from scratch using the error boundary you provided',
];

let console_error_spy: MockInstance | undefined;

function is_expected_error_log(args: unknown[]) {
	const message = args
		.map((arg) => {
			if (arg instanceof Error) {
				return `${arg.name}: ${arg.message}`;
			}
			return String(arg);
		})
		.join(' ');

	return EXPECTED_ERROR_LOG_SNIPPETS.some((snippet) => message.includes(snippet));
}

// ── Helpers ──

async function click(selector: string) {
	const btn = container.querySelector(selector) as HTMLElement;
	await act(async () => btn.click());
}

function text(selector: string): string | null {
	return container.querySelector(selector)?.textContent ?? null;
}

// ── Basic rendering ──

function BasicApp() @{
	<div className="greeting">{'Hello world'}</div>
}

function AtTextApp() @{
	<>@</>
}

function WhitespaceOnlyApp() @{
	// prettier-ignore
	<>
	</>
}

function JsxTextApp() @{
	<>
		<div className="jsx-text-entities">Rock &amp; &quot;Roll&quot;</div>
		<div className="jsx-text-backslash">line\nbreak</div>
		// prettier-ignore
		<pre className="jsx-text-multiline">
			first
second
		</pre>
	</>
}

function JsxTextIfElseTrueApp() @{
	@if (true) {
		<>Hello first branch</>
	} @else {
		<>Hello React</>
	}
}

function JsxTextIfElseFalseApp() @{
	@if (false) {
		<>Hello first branch</>
	} @else {
		<>Hello React</>
	}
}

function JsxTextIfElseApp() @{
	<>
		<div className="jsx-text-if-then">
			<JsxTextIfElseTrueApp />
		</div>
		<div className="jsx-text-if-else">
			<JsxTextIfElseFalseApp />
		</div>
	</>
}

function Child(props: { text: string }) @{
	<span className="child">{props.text}</span>
}

function NestedApp() @{
	<div>
		<Child text="nested" />
	</div>
}

function DynamicElementApp() @{
	const tag = 'section';
	<{tag} className="dynamic-host">{'dynamic element'}</{tag}>
}

function DynamicChild(props: { label: string }) @{
	<span className="dynamic-child">{props.label}</span>
}

function DynamicComponentApp() @{
	const component = DynamicChild;
	<{component} label="dynamic component" />
}

function DynamicSwitchApp() @{
	const [tag, setTag] = useState<'section' | 'article'>('section');
	<>
		<{tag} className="dynamic-switch">{tag}</{tag}>
		<button
			className="dynamic-switch-toggle"
			onClick={() => setTag(tag === 'section' ? 'article' : 'section')}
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
		<div className="explicit-text-markup">{String(markup)}</div>
		<div className="explicit-text-boolean">{String(hidden)}</div>
		<div className="explicit-text-null">{empty == null ? '' : String(empty)}</div>
		<div className="explicit-text-undefined">{missing == null ? '' : String(missing)}</div>
	</>
}

function ExplicitHtmlApp() @{
	const [markup, setMarkup] = useState('<span class="html-node">safe enough</span>');

	<>
		<div className="explicit-html-child" dangerouslySetInnerHTML={{ __html: markup }} />
		<button
			className="explicit-html-update"
			onClick={() => {
				setMarkup('<strong class="html-node">updated</strong>');
			}}
		>
			{'update'}
		</button>
	</>
}

function SpreadHtmlApp() @{
	const [spreadProps, setSpreadProps] = useState({
		dangerouslySetInnerHTML: { __html: '<em class="html-node">spread</em>' },
	});
	const [markup, setMarkup] = useState('<span class="html-node">safe enough</span>');

	<>
		<div
			className="spread-html-child"
			{...spreadProps}
			dangerouslySetInnerHTML={{ __html: markup }}
		/>
		<button
			className="spread-html-update-spread"
			onClick={() => {
				setSpreadProps({
					dangerouslySetInnerHTML: { __html: '<i class="html-node">spread update</i>' },
				});
			}}
		>
			{'spread'}
		</button>
		<button
			className="spread-html-update-markup"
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

	<section className="callable-block-runtime">
		<p className="decl-block">{readDeclaration()}</p>
		<p className="arrow-block">{readArrow()}</p>
		<p className="method-block">{reader.read()}</p>
	</section>
}

// ── Reactive counter ──

function CounterApp() @{
	const [count, setCount] = useState(0);

	<>
		<p className="count">{count}</p>
		<button className="inc" onClick={() => setCount(count + 1)}>
			{'+'}
		</button>
	</>
}

// ── Refs on elements ──

let element_ref_captured: HTMLDivElement | null = null;

function ElementRefApp() @{
	<div
		ref={(node: HTMLDivElement) => {
			element_ref_captured = node;
		}}
		className="ref-target"
	>
		{'ref test'}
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

// ── Multiple ref callbacks combined into one ──

let multi_ref1_node: HTMLDivElement | null = null;
let multi_ref2_node: HTMLDivElement | null = null;

function MultiRefApp() @{
	function firstRef(node: HTMLDivElement) {
		multi_ref1_node = node;
	}
	function secondRef(node: HTMLDivElement) {
		multi_ref2_node = node;
	}

	<div
		ref={(node: HTMLDivElement) => {
			firstRef(node);
			secondRef(node);
		}}
		className="multi-ref"
	>
		{'multi ref'}
	</div>
}

// ── Explicitly merged refs ──
// React's runtime treats duplicate `ref` props as a normal prop collision,
// so callers compose multiple refs with the target helper.

let auto_merged_a: HTMLDivElement | null = null;
let auto_merged_b: HTMLDivElement | null = null;
let auto_merged_c: HTMLDivElement | null = null;

function AutoMergedRefApp() @{
	function refA(node: HTMLDivElement) {
		auto_merged_a = node;
	}
	function refB(node: HTMLDivElement) {
		auto_merged_b = node;
	}
	function refC(node: HTMLDivElement) {
		auto_merged_c = node;
	}

	<div ref={mergeRefs(refA, refB, refC)} className="auto-merged">
		{'auto merged'}
	</div>
}

let mixed_keyword_node: HTMLDivElement | null = null;
let mixed_jsx_node: HTMLDivElement | null = null;

function AutoMergedMixedRefApp() @{
	function keywordRef(node: HTMLDivElement) {
		mixed_keyword_node = node;
	}
	function jsxRef(node: HTMLDivElement) {
		mixed_jsx_node = node;
	}

	<div ref={mergeRefs(keywordRef, jsxRef)} className="auto-merged-mixed">
		{'mixed merged'}
	</div>
}

// ── Mix callback refs and ref objects under mergeRefs ──
// `mergeRefs` accepts function refs and `{ current }` ref objects (e.g.
// the result of `useRef`). Both should be populated.

const ref_object: { current: HTMLDivElement | null } = { current: null };
let auto_ref_obj_callback_node: HTMLDivElement | null = null;

function AutoMergedRefObjectApp() @{
	function callbackRef(node: HTMLDivElement) {
		auto_ref_obj_callback_node = node;
	}

	<div ref={mergeRefs(ref_object, callbackRef)} className="auto-merged-objects">
		{'object merged'}
	</div>
}

// ── React 19 cleanup contract through mergeRefs ──
// `mergeRefs` always returns a cleanup function. Under React 19 the
// runtime calls the cleanup on unmount instead of re-invoking the merged
// ref with null. Per-ref behavior:
//   - a callback that returns a cleanup → its cleanup is invoked.
//   - a callback that returns nothing   → it is invoked with null
//     (legacy contract is preserved by mergeRefs).

let cleanup_log: string[] = [];

function legacyMountRef(node: HTMLDivElement | null) {
	cleanup_log.push(node === null ? 'legacy:null' : 'legacy:mount');
}

function modernMountRef(_node: HTMLDivElement) {
	cleanup_log.push('modern:mount');
	return () => {
		cleanup_log.push('modern:cleanup');
	};
}

function CleanupRefApp() @{
	const [show, setShow] = useState(true);

	<>
		@if (show) {
			<div ref={mergeRefs(legacyMountRef, modernMountRef)} className="cleanup-target">
				{'x'}
			</div>
		}
		<button className="cleanup-hide" onClick={() => setShow(false)}>
			{'hide'}
		</button>
	</>
}

// ── If-statement with reactivity ──

function IfReactiveApp() @{
	const [show, setShow] = useState(true);

	<>
		@if (show) {
			<span className="visible">{'shown'}</span>
		} @else {
			<span className="hidden">{'hidden'}</span>
		}
		<button className="toggle" onClick={() => setShow(!show)}>
			{'toggle'}
		</button>
	</>
}

// ── For-of loop with reactivity ──

function ForReactiveApp() @{
	const [items, setItems] = useState(['a', 'b', 'c']);

	<>
		@for (const item of items) {
			<li className="item" key={item}>
				{item}
			</li>
		}
		<button className="add" onClick={() => setItems([...items, 'd'])}>
			{'add'}
		</button>
		<button className="remove" onClick={() => setItems(items.slice(1))}>
			{'remove'}
		</button>
	</>
}

function ForFilteredApp() @{
	const items = ['a', '', 'c'];
	const visibleItems = items.filter(Boolean);

	@for (const item of visibleItems) {
		<li className="continue-item" key={item}>
			{item}
		</li>
	}
}

// ── Keyed for-of loops rendering through @if / @switch ──

type KeyedBranchItem = { id: string; visible: boolean };

function KeyedBranchRow({ item }: { item: KeyedBranchItem }) @{
	const [initial] = useState(item.id);

	<li className="keyed-branch-row">{`${item.id}:${initial}`}</li>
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
		<button className="reverse-keyed-if" onClick={() => setItems([...items].reverse())}>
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
		<button className="reverse-keyed-switch" onClick={() => setItems([...items].reverse())}>
			{'reverse'}
		</button>
	</>
}

let nested_row_mounts = 0;

function NestedRow({ id }: { id: string }) @{
	const [mount] = useState(() => ++nested_row_mounts);

	<li className="nested-row">{`${id}:${mount}`}</li>
}

function ForKeyedNestedForApp() @{
	const [groups, setGroups] = useState([
		{ id: 'a', children: ['a1', 'a2'] },
		{ id: 'b', children: ['b1'] },
	]);

	<>
		<ul>
			@for (const group of groups; key group.id) {
				@for (const child of group.children; index i) {
					<NestedRow id={child} />
				}
			}
		</ul>
		<button className="reverse-keyed-nested-for" onClick={() => setGroups([...groups].reverse())}>
			{'reverse'}
		</button>
	</>
}

// ── For-of over a Set ──

function ForOverSetApp() @{
	const items = new Set<string>(['x', 'y', 'z']);

	@for (const item of items) {
		<li className="set-item" key={item}>
			{item}
		</li>
	}
}

// ── For-of over a Map ──

function ForOverMapApp() @{
	const entries = new Map<string, number>([
		['a', 1],
		['b', 2],
		['c', 3],
	]);

	@for (const [key, value] of entries) {
		<li className="map-item" {key}>
			{key + ':' + value}
		</li>
	}
}

// ── For-of over a custom iterable ──

function ForOverCustomIterableApp() @{
	function* iter() {
		yield 'one';
		yield 'two';
		yield 'three';
	}
	const items = iter();

	@for (const item of items) {
		<li className="generator-item" key={item}>
			{item}
		</li>
	}
}

// ── Switch with reactivity ──

function SwitchReactiveApp() @{
	const [page, setPage] = useState('home');

	<>
		@switch (page) {
			@case 'home': {
				<div className="page">{'Home'}</div>
			}
			@case 'about': {
				<div className="page">{'About'}</div>
			}
			@default: {
				<div className="page">{'404'}</div>
			}
		}
		<button className="go-about" onClick={() => setPage('about')}>
			{'about'}
		</button>
		<button className="go-unknown" onClick={() => setPage('other')}>
			{'other'}
		</button>
	</>
}

// ── Composite children ──

function Wrapper(props: { children?: any }) @{
	<div className="wrapper">{props.children}</div>
}

function ChildrenApp() @{
	<Wrapper>
		<span>{'inside wrapper'}</span>
	</Wrapper>
}

// ── If-statement children through composite ──

function IfChildrenApp() @{
	const [show, setShow] = useState(false);

	<>
		<Wrapper>
			@if (show) {
				<span className="inner-visible">{'inner shown'}</span>
			}
		</Wrapper>
		<button className="toggle" onClick={() => setShow(!show)}>
			{'toggle'}
		</button>
	</>
}

// ── Scoped CSS ──

function StyledApp() @{
	<>
		<div className="styled">{'styled text'}</div>
		<style>
			.styled {
				color: red;
			}
		</style>
	</>
}

// ── Ref forwarding through spread ──

let spread_ref_captured: HTMLInputElement | null = null;

function SpreadInput(props: { id: string; [key: string]: any }) @{
	const { id, ...rest } = props;

	<input {id} {...rest} />
}

function SpreadRefApp() @{
	<SpreadInput
		id="spread-input"
		type="text"
		ref={(node: HTMLInputElement) => {
			spread_ref_captured = node;
		}}
	/>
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
		ref={mergeRefs(nativeRef, anonymousRef, (node: HTMLInputElement | null) => {
			named_direct_node = node;
		})}
		className="named-direct-ref"
		type="text"
	/>
}

let named_forward_node: HTMLInputElement | null = null;

function NamedForwardInput(props: { type: string; input_ref?: any }) @{
	<input type={props.type} ref={props.input_ref} className="named-forward-ref" />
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
	<input
		{...props}
		ref={mergeRefs(input_ref, namedSpreadBeforeNativeRef)}
		className="named-spread-before-ref"
	/>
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
	<input
		ref={mergeRefs(namedSpreadAfterNativeRef, input_ref)}
		{...props}
		className="named-spread-after-ref"
	/>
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
		className="multi-spread-explicit-ref"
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

// ── Refs beside a host spread across renders ──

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
		<input className="own-before" ref={own_before_ref} {...plain_bag} />
		<input className="own-after" {...plain_bag} ref={own_after_ref} />
		<input className="own-beside" ref={own_beside_ref} data-count={count} {...ref_bag} />
		<input
			className="swap"
			ref={swapped ? swap_second_ref : swap_first_ref}
			{...{ 'data-count': count }}
		/>
		<button className="spread-ref-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button className="spread-ref-swap" onClick={() => setSwapped(true)}>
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
			className="own-refs"
			ref={own_refs_ref}
			{...{ 'data-count': count, ref: bag_ref, extra: named_ref }}
		/>
		<input className="bag-refs" {...{ 'data-count': count, ref: bag_ref, extra: named_ref }} />
		<input
			className="ref-list"
			ref={own_refs_ref}
			{...{ 'data-count': count, ref: stable_ref_list }}
		/>
		<button className="spread-refs-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button className="spread-refs-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

function SpreadRefListRenderApp() @{
	const [count, setCount] = useState(0);
	const [replaced, setReplaced] = useState(false);
	const last_ref = replaced ? bag_replaced_ref : bag_second_ref;

	<>
		<input className="lone-ref-list" {...{ 'data-count': count, ref: [bag_first_ref, last_ref] }} />
		<button className="ref-list-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button className="ref-list-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

function ArrayRefRenderApp() @{
	const [count, setCount] = useState(0);
	const [replaced, setReplaced] = useState(false);
	const last_ref = replaced ? bag_replaced_ref : bag_second_ref;

	<>
		<input className="inline-ref-list" data-count={count} ref={[bag_first_ref, last_ref]} />
		<button className="inline-ref-list-rerender" onClick={() => setCount(count + 1)}>
			{count}
		</button>
		<button className="inline-ref-list-replace" onClick={() => setReplaced(true)}>
			{'replace'}
		</button>
	</>
}

const shared_bag_log: string[] = [];

function cleanup_ref(name: string) {
	return (node: HTMLElement | null) => {
		if (node === null) {
			shared_bag_log.push(`${name}:null`);
			return;
		}
		const id = node.id;
		shared_bag_log.push(`${name}:${id}`);
		return () => {
			shared_bag_log.push(`${name}-cleanup:${id}`);
		};
	};
}

const shared_own_ref = cleanup_ref('own');
const shared_bag_ref = cleanup_ref('bag');
const shared_swapped_ref = cleanup_ref('swapped');
const shared_named_ref = create_ref_prop(() => cleanup_ref('named'));
const shared_plain_ref = (node: HTMLElement | null) => {
	shared_bag_log.push(node ? `plain:${node.id}` : 'plain:null');
};

let set_shared_count: (count: number) => void = () => {};
let set_shared_second: (shown: boolean) => void = () => {};
let set_shared_mode: (mode: 'both' | 'swapped' | 'none' | 'list') => void = () => {};

function SharedRefBagApp() @{
	const [count, setCount] = useState(0);
	const [second, setSecond] = useState(true);
	const [mode, setMode] = useState<'both' | 'swapped' | 'none' | 'list'>('both');
	set_shared_count = setCount;
	set_shared_second = setSecond;
	set_shared_mode = setMode;
	const bag = { title: String(count), ref: shared_bag_ref, extra: shared_named_ref };
	const changing =
		mode === 'both'
			? { title: String(count), ref: shared_bag_ref, extra: shared_named_ref }
			: mode === 'swapped'
				? { title: String(count), ref: shared_swapped_ref, extra: shared_named_ref }
				: mode === 'none'
					? { title: String(count) }
					: {
							title: String(count),
							ref: [shared_plain_ref, shared_bag_ref],
							extra: shared_named_ref,
						};

	<>
		<input id="one" ref={shared_own_ref} {...bag} />
		@if (second) {
			<input id="two" ref={shared_own_ref} {...bag} />
		}
		<input id="three" {...bag} />
		@if (second) {
			<input id="four" {...bag} />
		}
		<input id="changing" {...changing} />
	</>
}

// ── Conditional host spreads ──

let conditional_spread_and_node: HTMLInputElement | null = null;
let conditional_spread_null_node: HTMLInputElement | null = null;

function ConditionalSpreadApp(props: { enabled: boolean }) @{
	<>
		<input className="conditional-spread" {...(props.enabled && { disabled: true })} />
		<input
			className="conditional-spread"
			ref={(node: HTMLInputElement | null) => {
				conditional_spread_and_node = node;
			}}
			{...(props.enabled && { disabled: true })}
		/>
		<input
			className="conditional-spread"
			ref={(node: HTMLInputElement | null) => {
				conditional_spread_null_node = node;
			}}
			{...(props.enabled ? { disabled: true } : null)}
		/>
	</>
}

const named_ref_object: { current: HTMLInputElement | null } = { current: null };

function NamedRefObjectApp() @{
	<NamedForwardInput type="text" input_ref={named_ref_object} />
}

let named_mutable_unmount_slot: HTMLInputElement | null | undefined;

function NamedMutableUnmountApp() @{
	const [show, setShow] = useState(true);

	<>
		@if (show) {
			<input
				type="text"
				className="named-mutable-unmount"
				defaultValue="keep"
				ref={(node: HTMLInputElement | null) => {
					named_mutable_unmount_slot = node;
				}}
			/>
		}
		<button className="named-mutable-unmount-hide" onClick={() => setShow(false)}>
			{'hide'}
		</button>
	</>
}

// ── Try/catch: synchronous error boundary ──

function ThrowingChild() @{
	throw new Error('sync boom');

	<p>{'unreachable'}</p>
}

function ErrorBoundaryApp() @{
	@try {
		<ThrowingChild />
	} @catch (err) {
		<p className="caught">{(err as Error).message}</p>
	}
}

// ── Try/catch with reactive toggle into/out of error ──

function MaybeThrow(props: { shouldThrow: boolean }) @{
	if (props.shouldThrow) {
		throw new Error('conditional boom');
	}

	<p className="ok">{'no error'}</p>
}

function ErrorToggleApp() @{
	const [fail, setFail] = useState(false);

	<>
		@try {
			<MaybeThrow shouldThrow={fail} />
		} @catch (err, reset: () => void) {
			<>
				<p className="caught">{(err as Error).message}</p>
				<button
					className="reset"
					onClick={() => {
						setFail(false);
						reset();
					}}
				>
					{'reset'}
				</button>
			</>
		}
		<button className="trigger-error" onClick={() => setFail(true)}>
			{'break'}
		</button>
	</>
}

// ── Try/pending: Suspense with use() ──

function AsyncChild(props: { promise: Promise<string> }) @{
	const data = use(props.promise);

	<p className="resolved">{data}</p>
}

function SuspenseApp(props: { promise: Promise<string> }) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		<p className="pending">{'loading...'}</p>
	}
}

function EmptyPendingSuspenseApp(props: { promise: Promise<string> }) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
	}
}

// ── Try/pending/catch: Suspense + ErrorBoundary ──

function SuspenseErrorApp(props: { promise: Promise<string> }) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		<p className="pending">{'loading...'}</p>
	} @catch (err) {
		<p className="caught">{(err as Error).message}</p>
	}
}

// ── Try/catch with reset: recover from error ──

function ErrorResetApp(props: { promise: Promise<string> }) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		<p className="pending">{'loading...'}</p>
	} @catch (err, reset: () => void) {
		<>
			<p className="caught">{(err as Error).message}</p>
			<button className="retry" onClick={() => reset()}>
				{'retry'}
			</button>
		</>
	}
}

// ── Nested try: inner catch handles inner error ──

function InnerThrow() @{
	throw new Error('inner error');

	<p>{'unreachable'}</p>
}

function NestedTryApp() @{
	@try {
		<div className="outer">
			@try {
				<InnerThrow />
			} @catch (err) {
				<p className="inner-caught">{(err as Error).message}</p>
			}
		</div>
	} @catch (err) {
		<p className="outer-caught">{(err as Error).message}</p>
	}
}

// ── Try/pending with reactive promise swap ──

function SwappableAsyncApp() @{
	const [promise, setPromise] = useState(() => Promise.resolve('first'));

	<>
		@try {
			<AsyncChild {promise} />
		} @pending {
			<p className="pending">{'loading...'}</p>
		}
		<button className="swap" onClick={() => setPromise(Promise.resolve('second'))}>
			{'swap'}
		</button>
	</>
}

// ── If inside try body ──

function IfInsideTryApp() @{
	const [show, setShow] = useState(true);

	<>
		@try {
			@if (show) {
				<p className="branch-a">{'visible'}</p>
			} @else {
				<p className="branch-b">{'alternate'}</p>
			}
		} @catch (err) {
			<p className="caught">{'error'}</p>
		}
		<button className="toggle" onClick={() => setShow(!show)}>
			{'toggle'}
		</button>
	</>
}

// ── For-of inside try body ──

function ForInsideTryApp() @{
	const [items, setItems] = useState(['x', 'y']);

	<>
		@try {
			@for (const item of items) {
				<span className="try-item" key={item}>
					{item}
				</span>
			}
		} @catch (err) {
			<p className="caught">{'error'}</p>
		}
		<button className="add" onClick={() => setItems([...items, 'z'])}>
			{'add'}
		</button>
	</>
}

// ── Setup statements inside the try body ──

function InlineUseApp(props: { promise: Promise<string> }) @{
	@try {
		const data = use(props.promise);
		<p className="resolved">{data}</p>
	} @pending {
		<p className="pending">{'loading...'}</p>
	}
}

function loadOrThrow(fail: boolean) {
	if (fail) throw new Error('body boom');
	return 'loaded';
}

function BodyThrowApp() @{
	const [fail, setFail] = useState(true);

	@try {
		const result = loadOrThrow(fail);
		<p className="ok">{result}</p>
	} @catch (err, reset: () => void) {
		<button
			className="reset"
			onClick={() => {
				setFail(false);
				reset();
			}}
		>
			{(err as Error).message}
		</button>
	}
}

// ── Distinct try sites rendered in one slot ──

function SameHookCountArmsApp() @{
	const [first, setFirst] = useState(true);

	<>
		<button className="flip" onClick={() => setFirst(!first)}>
			{'flip'}
		</button>
		@if (first) {
			@try {
				const [label] = useState('A');
				<p className="arm">{label}</p>
			} @catch (err) {
				<p className="caught">{(err as Error).message}</p>
			}
		} @else {
			@try {
				const [label] = useState('B');
				<p className="arm">{label}</p>
			} @catch (err) {
				<p className="caught">{(err as Error).message}</p>
			}
		}
	</>
}

function DifferentHookCountArmsApp() @{
	const [first, setFirst] = useState(true);

	<>
		<button className="flip" onClick={() => setFirst(!first)}>
			{'flip'}
		</button>
		@if (first) {
			@try {
				const [label] = useState('A');
				<p className="arm">{label}</p>
			} @catch (err) {
				<p className="caught">{(err as Error).message}</p>
			}
		} @else {
			@try {
				const [label] = useState('B');
				const [suffix] = useState('!');
				<p className="arm">{label + suffix}</p>
			} @catch (err) {
				<p className="caught">{(err as Error).message}</p>
			}
		}
	</>
}

function UnkeyedTryRowsApp() @{
	const [items, setItems] = useState(['a', 'b', 'c']);

	<>
		<button className="drop-first" onClick={() => setItems(items.slice(1))}>
			{'drop'}
		</button>
		<ul>
			@for (const item of items) {
				@try {
					<li className="try-row">{item}</li>
				} @catch (err) {
					<li className="caught">{(err as Error).message}</li>
				}
			}
		</ul>
	</>
}

// ── Try/catch with a thrown non-Error value ──

function ValueThrower(props: { value: unknown }): never {
	throw props.value;
}

function ThrownValueApp(props: { value: unknown }) @{
	const [fail, setFail] = useState(true);

	@try {
		@if (fail) {
			<ValueThrower value={props.value} />
		} @else {
			<p className="ok">{'recovered'}</p>
		}
	} @catch (err, reset: () => void) {
		<button
			className="reset"
			onClick={() => {
				setFail(false);
				reset();
			}}
		>
			{'caught ' + String(err)}
		</button>
	}
}

// ── The @pending body runs only while the try body suspends ──

let pendingBodyRuns = 0;

function pendingLabel(): string {
	pendingBodyRuns++;
	return 'loading';
}

function pendingBoom(): string {
	pendingBodyRuns++;
	throw new Error('pending boom');
}

function PendingSuspender(props: { promise: Promise<string> }) @{
	const value = use(props.promise);
	<p className="resolved">{value}</p>
}

function PendingNotSuspendedApp() @{
	const [count, setCount] = useState(0);

	<>
		<button className="bump" onClick={() => setCount(count + 1)}>
			{'bump'}
		</button>
		@try {
			<p className="ready">{'ready ' + count}</p>
		} @pending {
			const label = pendingLabel();
			<p className="pending">{label}</p>
		}
	</>
}

function PendingSuspendedApp(props: { promise: Promise<string> }) @{
	@try {
		<PendingSuspender promise={props.promise} />
	} @pending {
		const label = pendingLabel();
		<p className="pending">{label}</p>
	}
}

function ThrowingPendingNotSuspendedApp() @{
	@try {
		<p className="ready">{'ready'}</p>
	} @pending {
		const label = pendingBoom();
		<p className="pending">{label}</p>
	} @catch (err) {
		<p className="caught">{(err as Error).message}</p>
	}
}

function ThrowingPendingApp(props: { promise: Promise<string> }) @{
	@try {
		<PendingSuspender promise={props.promise} />
	} @pending {
		const label = pendingBoom();
		<p className="pending">{label}</p>
	} @catch (err) {
		<p className="caught">{(err as Error).message}</p>
	}
}

function ThrowingPendingOuterCatchApp(props: { promise: Promise<string> }) @{
	@try {
		<div className="outer">
			@try {
				<PendingSuspender promise={props.promise} />
			} @pending {
				const label = pendingBoom();
				<p className="pending">{label}</p>
			}
		</div>
	} @catch (err) {
		<p className="outer-caught">{(err as Error).message}</p>
	}
}

let pendingStateInits = 0;

function PendingHookApp(props: { promises: Promise<string>[] }) @{
	const [step, setStep] = useState(0);

	<>
		<button className="next" onClick={() => setStep(step + 1)}>
			{'next'}
		</button>
		@try {
			@if (step === 0) {
				<p className="ready">{'ready'}</p>
			} @else {
				<PendingSuspender promise={props.promises[step - 1]} />
			}
		} @pending {
			const [label] = useState(() => {
				pendingStateInits++;
				return 'waiting ' + pendingStateInits;
			});
			<p className="pending">{label}</p>
		}
	</>
}

import { createContext, useContext } from 'react';

const PendingThemeContext = createContext('light');

function PendingContextApp(props: { promise: Promise<string> }) @{
	<PendingThemeContext.Provider value="dark">
		@try {
			<PendingSuspender promise={props.promise} />
		} @pending {
			const theme = useContext(PendingThemeContext);
			<p className="pending">{theme}</p>
		}
	</PendingThemeContext.Provider>
}

function PendingParentStateApp(props: { promise: Promise<string> }) @{
	const [count, setCount] = useState(0);

	<>
		<button className="bump" onClick={() => setCount(count + 1)}>
			{'bump'}
		</button>
		@try {
			<PendingSuspender promise={props.promise} />
		} @pending {
			const label = 'waiting ' + count;
			<p className="pending">{label}</p>
		}
	</>
}

function StaticPendingApp(props: { promise: Promise<string> }) @{
	@try {
		<PendingSuspender promise={props.promise} />
	} @pending {
		<p className="pending">{'static loading'}</p>
	}
}

function PendingRowsApp(props: { rows: { id: string; promise: Promise<string> }[] }) @{
	<div className="rows">
		@for (const row of props.rows; key row.id) {
			@try {
				<PendingSuspender promise={row.promise} />
			} @pending {
				const label = 'loading ' + row.id;
				<p className="pending">{label}</p>
			}
		}
	</div>
}

function SuspendingPendingApp(props: { body: Promise<string>; label: Promise<string> }) @{
	@try {
		<div className="outer">
			@try {
				<PendingSuspender promise={props.body} />
			} @pending {
				const label = use(props.label);
				<p className="inner-pending">{label}</p>
			}
		</div>
	} @pending {
		<p className="outer-pending">{'outer loading'}</p>
	}
}

function deferred_promise(): { promise: Promise<string>; resolve: (value: string) => void } {
	let resolve!: (value: string) => void;
	const promise = new Promise<string>((r) => {
		resolve = r;
	});
	return { promise, resolve };
}

// ── Explicit hook component inside control flow ──

function ExplicitHookPanel(props: { multiplier: number }) {
	const [base, setBase] = useState(5);

	return (
		<>
			<p className="explicit-hook-result">{base * props.multiplier}</p>
			<button className="explicit-hook-inc" onClick={() => setBase(base + 1)}>
				{'inc base'}
			</button>
		</>
	);
}

function ExplicitHookBranchApp() @{
	const [show, setShow] = useState(true);
	const [multiplier, setMultiplier] = useState(2);

	<>
		@if (show) {
			<ExplicitHookPanel {multiplier} />
		} @else {
			<p className="explicit-hook-hidden">{'hidden'}</p>
		}
		<button className="explicit-hook-toggle" onClick={() => setShow(!show)}>
			{'toggle'}
		</button>
		<button className="explicit-hook-mult" onClick={() => setMultiplier(multiplier + 1)}>
			{'inc multiplier'}
		</button>
	</>
}

// ── Hook inside expression-position JSX fragments from a regular function ──

function TsrxExpressionHookPanel(props: { active: boolean; label: string }) @{
	const [count, setCount] = useState(0);

	if (!props.active) return null;

	<button className="tsrx-expression-hook-count" onClick={() => setCount(count + 1)}>
		{props.label + ':' + count}
	</button>
}

function TsrxExpressionHookApp() @{
	const [active, setActive] = useState(false);
	const [label, setLabel] = useState('first');

	<>
		<button className="tsrx-expression-hook-toggle" onClick={() => setActive(!active)}>
			{active ? 'hide' : 'show'}
		</button>
		<button className="tsrx-expression-hook-label" onClick={() => setLabel('second')}>
			{'label'}
		</button>
		<TsrxExpressionHookPanel {active} {label} />
	</>
}

// ── Static hoisting: mixed static and dynamic siblings ──

function StaticHoistMixedApp() @{
	const [count, setCount] = useState(0);

	<>
		<header className="static-header">
			<h1>{'Static Title'}</h1>
		</header>
		<p className="dynamic-count">{count}</p>
		<footer className="static-footer">{'Static Footer'}</footer>
		<button className="hoist-inc" onClick={() => setCount(count + 1)}>
			{'inc'}
		</button>
	</>
}

// ── Static hoisting: static element inside control flow ──

function StaticHoistInBranchApp() @{
	const [show, setShow] = useState(true);

	<>
		@if (show) {
			<div className="branch-static">
				<span>{'Always the same'}</span>
			</div>
		}
		<button className="hoist-toggle" onClick={() => setShow(!show)}>
			{'toggle'}
		</button>
	</>
}

// ── Static hoisting: static JSX in expression containers (#81) ──

function StaticContainersHost() @{
	const [on, setOn] = useState(false);
	const [count, setCount] = useState(0);

	<>
		<StaticContainers {on} {count} />
		<StaticContainers {on} {count} />
		<button className="static-containers-toggle" onClick={() => setOn(!on)}>
			{'toggle'}
		</button>
		<button className="static-containers-inc" onClick={() => setCount(count + 1)}>
			{'inc'}
		</button>
	</>
}

// ── Static hoisting: fully static component ──

function FullyStaticApp() @{
	<div className="all-static">
		<h2>{'Title'}</h2>
		<p>{'Paragraph'}</p>
	</div>
}

// ── Destructuring: object in props ──

function DestructuredPropsChild({ name, age }: { name: string; age: number }) @{
	<div className="destructured-props">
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

	<p className="destructured-pos">
		{x}
		{','}
		{y}
	</p>
}

function usePosition() {
	return { x: 10, y: 20 };
}

// An element whose only child is text with edge whitespace (#1368)
function OnlyTextHead() @{
	// prettier-ignore
	<>
		<title> My page </title>
		<pre>&#10;x </pre>
	</>
}

// The same over lines, and with an `&` before a name
function OnlyTextLinesHead() @{
	// prettier-ignore
	<>
		<title> My
			page </title>
		<pre>&#10;x
			y </pre>
		<textarea> R&D </textarea>
	</>
}

// ── Tests ──

describe('tsrx-react runtime', () => {
	beforeEach(() => {
		const original_console_error = console.error;
		console_error_spy = vi.spyOn(console, 'error').mockImplementation((...args) => {
			if (is_expected_error_log(args)) {
				return;
			}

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

	it('renders JSX text children as text', async () => {
		await render(JsxTextApp);
		expect(text('.jsx-text-entities')).toBe('Rock & "Roll"');
		expect(text('.jsx-text-backslash')).toBe('line\\nbreak');
		expect(text('.jsx-text-multiline')).toBe('first second');
	});

	it('renders a bare `@` root text child as literal text', async () => {
		await render(AtTextApp);
		expect(container.textContent).toBe('@');
	});

	it('renders nothing for a whitespace-only root fragment', async () => {
		await render(WhitespaceOnlyApp);
		expect(container.textContent).toBe('');
	});

	it('renders bare JSX text in if-else branches', async () => {
		await render(JsxTextIfElseApp);
		expect(text('.jsx-text-if-then')).toBe('Hello first branch');
		expect(text('.jsx-text-if-else')).toBe('Hello React');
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

	// ── Reactivity with useState ──

	it('increments a counter on click', async () => {
		await render(CounterApp);
		expect(text('.count')).toBe('0');
		await click('.inc');
		expect(text('.count')).toBe('1');
		await click('.inc');
		expect(text('.count')).toBe('2');
	});

	// ── Refs ──

	it('supports ref callback on elements', async () => {
		element_ref_captured = null;
		await render(ElementRefApp);
		expect(element_ref_captured).toBeInstanceOf(HTMLDivElement);
		expect(element_ref_captured!.textContent).toBe('ref test');
		expect(element_ref_captured!.className).toBe('ref-target');
	});

	it('supports ref on composite components via prop forwarding', async () => {
		composite_ref_captured = null;
		await render(CompositeRefApp);
		expect(composite_ref_captured).toBeInstanceOf(HTMLInputElement);
		expect(composite_ref_captured!.type).toBe('text');
	});

	it('supports multiple ref callbacks on the same element', async () => {
		multi_ref1_node = null;
		multi_ref2_node = null;
		await render(MultiRefApp);
		expect(multi_ref1_node).toBe(multi_ref2_node);
		expect(multi_ref1_node!.textContent).toBe('multi ref');
	});

	it('supports explicitly merged refs via mergeRefs', async () => {
		auto_merged_a = null;
		auto_merged_b = null;
		auto_merged_c = null;
		await render(AutoMergedRefApp);
		expect(auto_merged_a).toBeInstanceOf(HTMLDivElement);
		expect(auto_merged_a).toBe(auto_merged_b);
		expect(auto_merged_b).toBe(auto_merged_c);
		expect(auto_merged_a!.textContent).toBe('auto merged');
	});

	it('supports explicitly merged callback refs', async () => {
		mixed_keyword_node = null;
		mixed_jsx_node = null;
		await render(AutoMergedMixedRefApp);
		expect(mixed_keyword_node).toBeInstanceOf(HTMLDivElement);
		expect(mixed_keyword_node).toBe(mixed_jsx_node);
	});

	it('mergeRefs populates both ref objects and callback refs', async () => {
		ref_object.current = null;
		auto_ref_obj_callback_node = null;
		await render(AutoMergedRefObjectApp);
		expect(ref_object.current).toBeInstanceOf(HTMLDivElement);
		expect(ref_object.current).toBe(auto_ref_obj_callback_node);
	});

	it('mergeRefs honors React 19 cleanup contract and legacy null callbacks', async () => {
		cleanup_log = [];
		await render(CleanupRefApp);
		expect(cleanup_log).toContain('legacy:mount');
		expect(cleanup_log).toContain('modern:mount');
		expect(cleanup_log).not.toContain('legacy:null');
		expect(cleanup_log).not.toContain('modern:cleanup');

		await click('.cleanup-hide');
		// Element unmounted: each ref must have observed teardown.
		expect(cleanup_log).toContain('legacy:null');
		expect(cleanup_log).toContain('modern:cleanup');
	});

	it('supports ref forwarding through spread props', async () => {
		spread_ref_captured = null;
		await render(SpreadRefApp);
		expect(spread_ref_captured).toBeInstanceOf(HTMLInputElement);
		expect(spread_ref_captured!.id).toBe('spread-input');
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

	it('applies refs beside a host spread again only when a ref changes', async () => {
		spread_ref_render_log.length = 0;
		await render(SpreadRefRenderApp);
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
		expect(text('.spread-ref-rerender')).toBe('2');
		expect(container.querySelector('.own-beside')!.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.spread-ref-swap');
		expect(spread_ref_render_log).toEqual(['swap-first:detach', 'swap-second:attach']);
	});

	it("applies a spread bag's several refs again only when one of them changes", async () => {
		spread_ref_render_log.length = 0;
		await render(SpreadRefsRenderApp);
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
		expect(text('.spread-refs-rerender')).toBe('2');
		expect(container.querySelector('.bag-refs')!.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.spread-refs-replace');
		expect(spread_ref_render_log).toEqual([
			'own-refs:detach',
			'bag-first:detach',
			'named:detach',
			'bag-first:detach',
			'named:detach',
			'own-refs:attach',
			'bag-replaced:attach',
			'named:attach',
			'bag-replaced:attach',
			'named:attach',
		]);
	});

	it("applies a spread bag's lone ref list again only when one of its refs changes", async () => {
		spread_ref_render_log.length = 0;
		await render(SpreadRefListRenderApp);
		expect(spread_ref_render_log).toEqual(['bag-first:attach', 'bag-second:attach']);

		spread_ref_render_log.length = 0;
		await click('.ref-list-rerender');
		await click('.ref-list-rerender');
		expect(container.querySelector('.lone-ref-list')!.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.ref-list-replace');
		expect(spread_ref_render_log).toEqual([
			'bag-first:detach',
			'bag-second:detach',
			'bag-first:attach',
			'bag-replaced:attach',
		]);
	});

	it('applies an inline ref list again only when one of its refs changes', async () => {
		spread_ref_render_log.length = 0;
		await render(ArrayRefRenderApp);
		expect(spread_ref_render_log).toEqual(['bag-first:attach', 'bag-second:attach']);

		spread_ref_render_log.length = 0;
		await click('.inline-ref-list-rerender');
		await click('.inline-ref-list-rerender');
		expect(container.querySelector('.inline-ref-list')!.getAttribute('data-count')).toBe('2');
		expect(spread_ref_render_log).toEqual([]);

		await click('.inline-ref-list-replace');
		expect(spread_ref_render_log).toEqual([
			'bag-first:detach',
			'bag-second:detach',
			'bag-first:attach',
			'bag-replaced:attach',
		]);
	});

	it("keeps each element's ref cleanups when elements share a bag", async () => {
		shared_bag_log.length = 0;
		await render(SharedRefBagApp);
		expect(shared_bag_log).toEqual([
			'own:one',
			'bag:one',
			'named:one',
			'own:two',
			'bag:two',
			'named:two',
			'bag:three',
			'named:three',
			'bag:four',
			'named:four',
			'bag:changing',
			'named:changing',
		]);

		shared_bag_log.length = 0;
		await act(async () => set_shared_count(1));
		expect(shared_bag_log).toEqual([]);

		// Removing two elements runs only their own cleanups.
		await act(async () => set_shared_second(false));
		expect([...shared_bag_log].sort()).toEqual(
			[
				'own-cleanup:two',
				'bag-cleanup:two',
				'named-cleanup:two',
				'bag-cleanup:four',
				'named-cleanup:four',
			].sort(),
		);
	});

	it("applies a spread bag's refs again when one changes or the bag drops them", async () => {
		shared_bag_log.length = 0;
		await render(SharedRefBagApp);
		shared_bag_log.length = 0;

		await act(async () => set_shared_mode('swapped'));
		expect(shared_bag_log).toEqual([
			'bag-cleanup:changing',
			'named-cleanup:changing',
			'swapped:changing',
			'named:changing',
		]);

		shared_bag_log.length = 0;
		await act(async () => set_shared_mode('none'));
		expect(shared_bag_log).toEqual(['swapped-cleanup:changing', 'named-cleanup:changing']);

		// An inline ref list is applied once and kept across renders.
		shared_bag_log.length = 0;
		await act(async () => set_shared_mode('list'));
		expect(shared_bag_log).toEqual(['plain:changing', 'bag:changing', 'named:changing']);
		shared_bag_log.length = 0;
		await act(async () => set_shared_count(1));
		await act(async () => set_shared_count(2));
		expect(shared_bag_log).toEqual([]);
	});

	for (const enabled of [false, true]) {
		it(`renders conditional host spreads when the condition is ${enabled}`, async () => {
			conditional_spread_and_node = null;
			conditional_spread_null_node = null;
			await render(ConditionalSpreadApp, { enabled });
			const inputs = Array.from(
				container.querySelectorAll('.conditional-spread'),
			) as HTMLInputElement[];
			expect(inputs.map((input) => input.disabled)).toEqual([enabled, enabled, enabled]);
			expect(conditional_spread_and_node).toBe(inputs[1]);
			expect(conditional_spread_null_node).toBe(inputs[2]);
		});
	}

	it('assigns named ref props backed by React-style ref objects', async () => {
		named_ref_object.current = null;
		await render(NamedRefObjectApp);
		expect(named_ref_object.current).toBeInstanceOf(HTMLInputElement);
		expect(named_ref_object.current!.className).toBe('named-forward-ref');
	});

	it('clears named mutable ref props on unmount without mutating input.value', async () => {
		named_mutable_unmount_slot = undefined;
		await render(NamedMutableUnmountApp);
		expect(named_mutable_unmount_slot).toBeInstanceOf(HTMLInputElement);
		const previous_input = named_mutable_unmount_slot!;
		expect(previous_input.value).toBe('keep');

		await click('.named-mutable-unmount-hide');

		expect(named_mutable_unmount_slot).toBeNull();
		expect(previous_input.value).toBe('keep');
	});

	// ── Reactive control flow: if ──

	it('toggles if-else branches on state change', async () => {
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

	it('adds and removes items in a for-of loop', async () => {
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

	it('renders filtered for-of items', async () => {
		await render(ForFilteredApp);
		expect(
			Array.from(container.querySelectorAll('.continue-item'), (item) => item.textContent),
		).toEqual(['a', 'c']);
	});

	it('keeps row state with its group when a keyed loop renders a nested @for (#181)', async () => {
		const rows = () =>
			Array.from(container.querySelectorAll('.nested-row'), (row) => row.textContent);

		nested_row_mounts = 0;
		await render(ForKeyedNestedForApp);
		expect(rows()).toEqual(['a1:1', 'a2:2', 'b1:3']);

		// Each group's rows move with it: their keys only tell rows within a
		// group apart.
		await click('.reverse-keyed-nested-for');
		expect(rows()).toEqual(['b1:3', 'a1:1', 'a2:2']);
		expect(
			console_error_spy?.mock.calls.some((args) => String(args[0]).includes('unique "key"')),
		).toBe(false);
	});

	for (const [directive, App, reverse] of [
		['@if', ForKeyedIfApp, '.reverse-keyed-if'],
		['@switch', ForKeyedSwitchApp, '.reverse-keyed-switch'],
	] as const) {
		it(`keeps row state with its item when a keyed loop renders through ${directive}`, async () => {
			const rows = () =>
				Array.from(container.querySelectorAll('.keyed-branch-row'), (row) => row.textContent);

			await render(App);
			expect(rows()).toEqual(['a:a', 'b:b']);

			await click(reverse);
			expect(rows()).toEqual(['b:b', 'a:a']);
			expect(
				console_error_spy?.mock.calls.some((args) => String(args[0]).includes('unique "key"')),
			).toBe(false);
		});
	}

	it('renders for-of over a Set via map_iterable', async () => {
		await render(ForOverSetApp);
		expect(Array.from(container.querySelectorAll('.set-item'), (el) => el.textContent)).toEqual([
			'x',
			'y',
			'z',
		]);
	});

	it('renders for-of over a Map via map_iterable', async () => {
		await render(ForOverMapApp);
		expect(Array.from(container.querySelectorAll('.map-item'), (el) => el.textContent)).toEqual([
			'a:1',
			'b:2',
			'c:3',
		]);
	});

	it('renders for-of over a generator/iterator via map_iterable', async () => {
		await render(ForOverCustomIterableApp);
		expect(
			Array.from(container.querySelectorAll('.generator-item'), (el) => el.textContent),
		).toEqual(['one', 'two', 'three']);
	});

	// ── Reactive control flow: switch ──

	it('switches rendered branch on state change', async () => {
		await render(SwitchReactiveApp);
		expect(text('.page')).toBe('Home');

		await click('.go-about');
		expect(text('.page')).toBe('About');

		await click('.go-unknown');
		expect(text('.page')).toBe('404');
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

	it('catches synchronous child errors', async () => {
		await render(ErrorBoundaryApp);
		expect(text('.caught')).toBe('sync boom');
	});

	it('recovers from error via reset and re-triggers on state change', async () => {
		await render(ErrorToggleApp);
		expect(text('.ok')).toBe('no error');

		await click('.trigger-error');
		expect(text('.caught')).toBe('conditional boom');
		expect(container.querySelector('.ok')).toBeNull();

		await click('.reset');
		expect(text('.ok')).toBe('no error');
		expect(container.querySelector('.caught')).toBeNull();
	});

	// ── Try/pending: Suspense with use() ──

	it('shows pending fallback then resolves with use()', async () => {
		let resolve_fn: (value: string) => void;
		const promise = new Promise<string>((r) => {
			resolve_fn = r;
		});

		await render(SuspenseApp, { promise });
		expect(text('.pending')).toBe('loading...');
		expect(container.querySelector('.resolved')).toBeNull();

		await act(async () => {
			resolve_fn('hello');
		});
		expect(text('.resolved')).toBe('hello');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('renders nothing for an empty pending fallback then resolves with use()', async () => {
		let resolve_fn: (value: string) => void;
		const promise = new Promise<string>((r) => {
			resolve_fn = r;
		});

		await render(EmptyPendingSuspenseApp, { promise });
		expect(container.innerHTML).toBe('');
		expect(container.querySelector('.resolved')).toBeNull();

		await act(async () => {
			resolve_fn('hello');
		});
		expect(text('.resolved')).toBe('hello');
	});

	// ── Try/pending/catch: Suspense + ErrorBoundary ──

	it('shows pending then catches rejected promise', async () => {
		let reject_fn: (error: Error) => void;
		const promise = new Promise<string>((_, r) => {
			reject_fn = r;
		});

		await render(SuspenseErrorApp, { promise });
		expect(text('.pending')).toBe('loading...');

		await act(async () => {
			reject_fn(new Error('async fail'));
		});
		expect(text('.caught')).toBe('async fail');
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.resolved')).toBeNull();
	});

	it('resolves successfully through Suspense + ErrorBoundary', async () => {
		let resolve_fn: (value: string) => void;
		const promise = new Promise<string>((r) => {
			resolve_fn = r;
		});

		await render(SuspenseErrorApp, { promise });
		expect(text('.pending')).toBe('loading...');

		await act(async () => {
			resolve_fn('success');
		});
		expect(text('.resolved')).toBe('success');
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.caught')).toBeNull();
	});

	// ── Try/catch with reset ──

	it('catches rejected promise and provides reset', async () => {
		let reject_fn: (error: Error) => void;
		const promise = new Promise<string>((_, r) => {
			reject_fn = r;
		});

		await render(ErrorResetApp, { promise });
		expect(text('.pending')).toBe('loading...');

		await act(async () => {
			reject_fn(new Error('rejected'));
		});
		expect(text('.caught')).toBe('rejected');
		expect(container.querySelector('.retry')).not.toBeNull();
	});

	// ── Nested try blocks ──

	it('inner try/catch handles errors without propagating to outer', async () => {
		await render(NestedTryApp);
		expect(text('.inner-caught')).toBe('inner error');
		expect(container.querySelector('.outer-caught')).toBeNull();
		expect(container.querySelector('.outer')).not.toBeNull();
	});

	// ── Reactive promise swap under Suspense ──

	it('swaps resolved content when promise changes', async () => {
		await render(SwappableAsyncApp);
		// First promise resolves immediately
		await act(async () => {});
		expect(text('.resolved')).toBe('first');

		await click('.swap');
		await act(async () => {});
		expect(text('.resolved')).toBe('second');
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

	// ── Setup statements inside the try body ──

	it('shows pending fallback for use() called in the try body', async () => {
		let resolve_fn: (value: string) => void;
		const promise = new Promise<string>((r) => {
			resolve_fn = r;
		});

		await render(InlineUseApp, { promise });
		expect(text('.pending')).toBe('loading...');

		await act(async () => {
			resolve_fn('inline');
		});
		expect(text('.resolved')).toBe('inline');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('catches a synchronous throw from a try body setup statement', async () => {
		await render(BodyThrowApp);
		expect(text('.reset')).toBe('body boom');

		await click('.reset');
		expect(text('.ok')).toBe('loaded');
		expect(container.querySelector('.reset')).toBeNull();
	});

	// ── Distinct try sites rendered in one slot ──

	it('gives each try site in an if/else its own body state', async () => {
		await render(SameHookCountArmsApp);
		expect(text('.arm')).toBe('A');

		await click('.flip');
		expect(text('.arm')).toBe('B');
		expect(container.querySelector('.caught')).toBeNull();
	});

	it('switches between try sites whose bodies call different hooks', async () => {
		await render(DifferentHookCountArmsApp);
		expect(text('.arm')).toBe('A');

		await click('.flip');
		expect(text('.arm')).toBe('B!');
		expect(container.querySelector('.caught')).toBeNull();

		await click('.flip');
		expect(text('.arm')).toBe('A');
	});

	it('renders try sites in a loop without a key without duplicate keys', async () => {
		await render(UnkeyedTryRowsApp);
		expect([...container.querySelectorAll('.try-row')].map((row) => row.textContent)).toEqual([
			'a',
			'b',
			'c',
		]);

		await click('.drop-first');
		expect([...container.querySelectorAll('.try-row')].map((row) => row.textContent)).toEqual([
			'b',
			'c',
		]);
		const logged = console_error_spy!.mock.calls.map((args) => args.map(String).join(' '));
		expect(logged.filter((message) => message.includes('the same key'))).toEqual([]);
	});

	// ── Try/catch with a thrown non-Error value ──

	for (const value of [null, undefined, false, 0, 'boom']) {
		it(`catches a thrown ${String(value)} and recovers via reset`, async () => {
			await render(ThrownValueApp, { value });
			expect(text('.reset')).toBe('caught ' + String(value));

			await click('.reset');
			expect(text('.ok')).toBe('recovered');
		});
	}

	// ── The @pending body runs only while the try body suspends ──

	it('does not run the pending body when nothing suspends', async () => {
		pendingBodyRuns = 0;
		await render(PendingNotSuspendedApp);
		expect(text('.ready')).toBe('ready 0');
		expect(pendingBodyRuns).toBe(0);

		await click('.bump');
		expect(text('.ready')).toBe('ready 1');
		expect(pendingBodyRuns).toBe(0);
	});

	it('runs the pending body while the try body suspends', async () => {
		pendingBodyRuns = 0;
		let resolve_fn: (value: string) => void;
		const promise = new Promise<string>((resolve) => {
			resolve_fn = resolve;
		});

		await render(PendingSuspendedApp, { promise });
		expect(text('.pending')).toBe('loading');
		expect(pendingBodyRuns).toBeGreaterThan(0);

		await act(async () => {
			resolve_fn('hello');
		});
		expect(text('.resolved')).toBe('hello');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('does not throw from a pending body when nothing suspends', async () => {
		pendingBodyRuns = 0;
		await render(ThrowingPendingNotSuspendedApp);
		expect(text('.ready')).toBe('ready');
		expect(container.querySelector('.caught')).toBeNull();
		expect(pendingBodyRuns).toBe(0);
	});

	it('catches a throw from the pending body in the same try', async () => {
		await render(ThrowingPendingApp, { promise: new Promise<string>(() => {}) });
		expect(text('.caught')).toBe('pending boom');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('catches a throw from the pending body in an enclosing try', async () => {
		await render(ThrowingPendingOuterCatchApp, { promise: new Promise<string>(() => {}) });
		expect(text('.outer-caught')).toBe('pending boom');
		expect(container.querySelector('.outer')).toBeNull();
	});

	it('gives hooks in the pending body to the fallback, which each suspension mounts fresh', async () => {
		pendingStateInits = 0;
		let resolve_first: (value: string) => void;
		const promises = [
			new Promise<string>((resolve) => {
				resolve_first = resolve;
			}),
			new Promise<string>(() => {}),
		];

		await render(PendingHookApp, { promises });
		expect(text('.ready')).toBe('ready');
		expect(pendingStateInits).toBe(0);

		await click('.next');
		expect(text('.pending')).toBe('waiting 1');

		await act(async () => {
			resolve_first('first');
		});
		expect(text('.resolved')).toBe('first');
		expect(container.querySelector('.pending')).toBeNull();

		await click('.next');
		expect(text('.pending')).toBe('waiting 2');
	});

	it('reads context the same component provides around the try in the pending body', async () => {
		await render(PendingContextApp, { promise: new Promise<string>(() => {}) });
		expect(text('.pending')).toBe('dark');
	});

	it("re-renders the pending body with the parent's current state", async () => {
		await render(PendingParentStateApp, { promise: new Promise<string>(() => {}) });
		expect(text('.pending')).toBe('waiting 0');

		await click('.bump');
		expect(text('.pending')).toBe('waiting 1');
	});

	it('shows a static pending body while the try body suspends', async () => {
		const { promise, resolve } = deferred_promise();
		await render(StaticPendingApp, { promise });
		expect(text('.pending')).toBe('static loading');

		await act(async () => {
			resolve('hello');
		});
		expect(text('.resolved')).toBe('hello');
		expect(container.querySelector('.pending')).toBeNull();
	});

	it('shows each row its own pending body in a keyed loop', async () => {
		const a = deferred_promise();
		const b = deferred_promise();
		await render(PendingRowsApp, {
			rows: [
				{ id: 'a', promise: a.promise },
				{ id: 'b', promise: b.promise },
			],
		});
		expect(container.querySelector('.rows')?.textContent).toBe('loading aloading b');

		await act(async () => {
			b.resolve('b done');
		});
		expect(container.querySelector('.rows')?.textContent).toBe('loading ab done');

		await act(async () => {
			a.resolve('a done');
		});
		expect(container.querySelector('.rows')?.textContent).toBe('a doneb done');
	});

	it('falls back to the enclosing pending body while a pending body suspends', async () => {
		const body = deferred_promise();
		const label = deferred_promise();
		await render(SuspendingPendingApp, { body: body.promise, label: label.promise });
		expect(container.innerHTML).toBe('<p class="outer-pending">outer loading</p>');

		await act(async () => {
			label.resolve('inner loading');
		});
		expect(container.innerHTML).toBe(
			'<div class="outer"><p class="inner-pending">inner loading</p></div>',
		);

		await act(async () => {
			body.resolve('done');
		});
		expect(container.innerHTML).toBe('<div class="outer"><p class="resolved">done</p></div>');
	});

	// ── Explicit hook components inside control flow ──

	it('supports hooks inside explicit child components rendered by control flow', async () => {
		await render(ExplicitHookBranchApp);
		expect(text('.explicit-hook-result')).toBe('10');

		await click('.explicit-hook-inc');
		expect(text('.explicit-hook-result')).toBe('12');

		await click('.explicit-hook-mult');
		expect(text('.explicit-hook-result')).toBe('18');

		await click('.explicit-hook-toggle');
		expect(text('.explicit-hook-hidden')).toBe('hidden');
		expect(container.querySelector('.explicit-hook-result')).toBeNull();

		await click('.explicit-hook-toggle');
		expect(text('.explicit-hook-result')).toBe('15');
	});

	it('keeps <> expression hook state stable across regular function rerenders', async () => {
		await render(TsrxExpressionHookApp);
		expect(container.querySelector('.tsrx-expression-hook-count')).toBeNull();

		await click('.tsrx-expression-hook-toggle');
		expect(text('.tsrx-expression-hook-count')).toBe('first:0');

		await click('.tsrx-expression-hook-count');
		expect(text('.tsrx-expression-hook-count')).toBe('first:1');

		await click('.tsrx-expression-hook-label');
		expect(text('.tsrx-expression-hook-count')).toBe('second:1');
	});

	// ── Static hoisting ──

	it('hoists static elements while keeping dynamic siblings interactive', async () => {
		await render(StaticHoistMixedApp);
		expect(text('.static-header h1')).toBe('Static Title');
		expect(text('.dynamic-count')).toBe('0');
		expect(text('.static-footer')).toBe('Static Footer');

		await click('.hoist-inc');
		expect(text('.dynamic-count')).toBe('1');
		// Static elements remain unchanged
		expect(text('.static-header h1')).toBe('Static Title');
		expect(text('.static-footer')).toBe('Static Footer');
	});

	it('hoists static elements inside control flow branches', async () => {
		await render(StaticHoistInBranchApp);
		expect(text('.branch-static span')).toBe('Always the same');

		await click('.hoist-toggle');
		expect(container.querySelector('.branch-static')).toBeNull();

		await click('.hoist-toggle');
		expect(text('.branch-static span')).toBe('Always the same');
	});

	it('renders a fully static component correctly', async () => {
		await render(FullyStaticApp);
		expect(text('.all-static h2')).toBe('Title');
		expect(text('.all-static p')).toBe('Paragraph');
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

	// ── Only text with edge whitespace (#1368) ──

	it("server-renders an element's only text with edge whitespace as one string", () => {
		// `<title>` renders only a string, and a `<pre>` keeps its leading
		// newline only when it gets one
		expect(renderToString(createElement(OnlyTextHead))).toBe(
			'<title> My page </title><pre>\n\nx </pre>',
		);
	});

	it("server-renders an element's only text over lines as one string", () => {
		// JSX joins the lines with a space
		expect(renderToString(createElement(OnlyTextLinesHead))).toBe(
			'<title> My page </title><pre>\n\nx y </pre><textarea> R&amp;D </textarea>',
		);
	});
});

runSwitchFallthroughRuntimeTests();
runForOfSourcesRuntimeTests();
runComponentPropsRuntimeTests({
	async mount(Component, props) {
		let set_props: (props: Record<string, unknown>) => void;
		function Host() {
			const [current, set_current] = useState(props);
			set_props = set_current;
			return <Component {...current} />;
		}
		await render(Host);
		return (next) => act(async () => set_props(next));
	},
});
runForOfHeadScopeRuntimeTests();
runTsxExpressionTsrxRuntimeTests();
runJsxTextWhitespaceRuntimeTests({ nbsp: 'trimmed' });
runScriptBodyRuntimeTests();
runNullishSpreadRefRuntimeTests();
runExpressionSpreadRefRuntimeTests();
runArraySpreadRefRuntimeTests();
runArrayRefRuntimeTests();
runGeneratorSpreadRefRuntimeTests();
runSpreadRefOrderRuntimeTests();
runStaticContainersRuntimeTests({ Host: StaticContainersHost, click, counted });
runStaticFragmentMarkupTests({
	components: StaticFragmentMarkup,
	renderToString: (component, props) => renderToString(createElement(component, props)),
});
runAssignedImportMemberRuntimeTests({ AssignedImportMember });
runGeneratedImportBindingsRuntimeTests();
