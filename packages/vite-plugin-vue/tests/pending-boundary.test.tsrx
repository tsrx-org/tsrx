import {
	createVaporApp,
	defineComponent,
	defineVaporAsyncComponent,
	h,
	nextTick,
	onMounted,
	ref,
	shallowRef,
	Suspense,
} from 'vue';
import { TsrxErrorBoundary, TsrxPendingBody } from '@tsrx/vue/error-boundary';

// A `@pending` body runs only while the `@try` body suspends, and a throw in
// it reaches the nearest `@catch`: the same `@try`'s, or an enclosing one.

let pending_runs = 0;

function pending_label() {
	pending_runs++;
	return 'loading';
}

function boom_label(): string {
	pending_runs++;
	throw new Error('pending boom');
}

function Resolved(props: { value: string }) @{
	<p class="resolved">{props.value}</p>
}

type Loader = Promise<typeof Resolved>;

function never(): Loader {
	return new Promise(() => {});
}

function deferred() {
	let resolve!: (component: typeof Resolved) => void;
	const promise: Loader = new Promise((r) => (resolve = r));
	return { promise, resolve };
}

function NoSuspendApp() @{
	const n = ref(0);
	<>
		<button class="bump" onClick={() => n.value++}>
			{'bump'}
		</button>
		@try {
			<p class="ready">{'ready ' + n.value}</p>
		} @pending {
			const label = pending_label();
			<p class="pending">{label}</p>
		}
	</>
}

function SuspendApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = pending_label();
		<p class="pending">{label}</p>
	}
}

function ThrowingPendingNoSuspendApp() @{
	@try {
		<p class="ready">{'ready'}</p>
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function ThrowingPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function OuterCatchApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		@try {
			<AsyncChild value="hello" />
		} @pending {
			const label = boom_label();
			<p class="pending">{label}</p>
		}
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

function OuterCatchElementApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<div class="outer">
			@try {
				<AsyncChild value="hello" />
			} @pending {
				const label = boom_label();
				<p class="pending">{label}</p>
			}
		</div>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

function BoomBody() @{
	const label = boom_label();
	<p class="pending">{label}</p>
}

function ThrowingPendingComponentApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<BoomBody />
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function UncaughtPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	}
}

const reset_state = { fail: true };

function ResetPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = reset_state.fail ? boom_label() : pending_label();
		<p class="pending">{label}</p>
	} @catch (err, reset) {
		<button
			class="reset"
			onClick={() => {
				reset_state.fail = false;
				reset();
			}}
		>
			{(err as Error).message}
		</button>
	}
}

function RetryPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (err, reset) {
		<button class="retry" onClick={reset}>
			{(err as Error).message}
		</button>
	}
}

function RejectApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<p class="pending">{'loading'}</p>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

// Renders a text node, then an array, which borrows the text node as its
// anchor, then the same text node again, alone or in an array.
function TextReuseApp() @{
	const mode = ref(0);
	const text = document.createTextNode('ready');
	const content = () => {
		if (mode.value % 2 === 1) return [document.createElement('p')];
		text.data = 'ready';
		return mode.value === 4 ? [text] : text;
	};
	<>
		<button class="step" onClick={() => mode.value++}>
			{'step'}
		</button>
		<TsrxErrorBoundary content={content} fallback={() => null} />
	</>
}

let retry_empty_catch: () => void = () => {};

function ThrowingButton() @{
	<button
		class="fail"
		onClick={() => {
			throw new Error('click boom');
		}}
	>
		{'fail'}
	</button>
}

function EmptyCatchApp() @{
	const visible = ref(true);
	@try {
		<ThrowingButton v-if={visible.value} />
	} @catch (error, reset) {
		retry_empty_catch = reset;
	}
}

function EmptyPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		@if (pending_runs < 0) {
			<p class="pending">{'loading'}</p>
		}
	}
}

// A VDOM component with its own state, rendered by the same block on every
// render of the boundary.
const Counter = defineComponent({
	setup() {
		const count = ref(0);
		return () => h('button', { class: 'count', onClick: () => count.value++ }, String(count.value));
	},
});
const refresh = ref(0);

function CachedBlockApp() @{
	const cached = <Counter />;
	<TsrxErrorBoundary
		content={() => {
			void refresh.value;
			return cached;
		}}
		fallback={() => null}
	/>
}

function PrimitivePendingApp(props: { value: unknown }) @{
	<TsrxPendingBody content={() => props.value} />
}

const live_pending = shallowRef<unknown>('loading');

function LivePendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<>{live_pending.value}</>
	}
}

function AsyncContentApp() @{
	<Suspense
		v-slots={{
			default: () => <TsrxPendingBody content={async () => document.createTextNode('ready')} />,
			fallback: () => <span>{'waiting'}</span>,
		}}
	/>
}

// Both @try's have a @catch: the inner one's @pending throws while an outer
// boundary is still rendering, so the inner @catch must take it.
function NestedCatchElementApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<div class="outer">
			@try {
				<AsyncChild value="hello" />
			} @pending {
				const label = boom_label();
				<p class="pending">{label}</p>
			} @catch (err) {
				<p class="inner-caught">{(err as Error).message}</p>
			}
		</div>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

function Section(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	<section>
		@try {
			<AsyncChild value="hello" />
		} @pending {
			const label = boom_label();
			<p class="pending">{label}</p>
		} @catch (err) {
			<p class="inner-caught">{(err as Error).message}</p>
		}
	</section>
}

function NestedCatchComponentApp(props: { promise: Loader }) @{
	@try {
		<Section promise={props.promise} />
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

// Keyed rows, each with its own @try, inside an outer @try. Row 2's @pending
// throws.
const row_loaders = new Map<number, ReturnType<typeof deferred>>();

function row_loader(id: number) {
	let entry = row_loaders.get(id);
	if (!entry) {
		entry = deferred();
		row_loaders.set(id, entry);
	}
	return entry.promise;
}

function row_label(id: number) {
	if (id === 2) throw new Error('row boom ' + id);
	return 'loading ' + id;
}

function PendingRow(props: { id: number }) @{
	const AsyncChild = defineVaporAsyncComponent(() => row_loader(props.id));
	<li class={'row-' + props.id}>
		@try {
			<AsyncChild value={'row ' + props.id} />
		} @pending {
			const label = row_label(props.id);
			<span class="pending">{label}</span>
		} @catch (err) {
			<span class="row-caught">{(err as Error).message}</span>
		}
	</li>
}

function RowComponentsApp(props: { ids: number[] }) @{
	@try {
		<ul>
			@for (const id of props.ids; key id) {
				<PendingRow id={id} />
			}
		</ul>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

function InlineRowsApp(props: { ids: number[] }) @{
	@try {
		<ul>
			@for (const id of props.ids; key id) {
				const AsyncChild = defineVaporAsyncComponent(() => row_loader(id));
				<li class={'row-' + id}>
					@try {
						<AsyncChild value={'row ' + id} />
					} @pending {
						const label = row_label(id);
						<span class="pending">{label}</span>
					} @catch (err) {
						<span class="row-caught">{(err as Error).message}</span>
					}
				</li>
			}
		</ul>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

// Errors a showing @pending body raises after its render: a reactive
// expression on an update, an event handler, and onMounted.
const reactive_n = ref(0);

function check_n(n: number) {
	if (n === 1) throw new Error('reactive boom');
	return 'n=' + n;
}

function ReactivePendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<p class="pending">{check_n(reactive_n.value)}</p>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function HandlerPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<button
			class="pending-btn"
			onClick={() => {
				throw new Error('handler boom');
			}}
		>
			{'x'}
		</button>
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

function MountedBoom() @{
	onMounted(() => {
		throw new Error('mounted boom');
	});
	<p class="pending">{'loading'}</p>
}

function MountedPendingApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		<MountedBoom />
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

// A @try whose body is only a keyed @for, with a row that throws on click.
function ThrowOnClick(props: { id: number }) @{
	<button
		class={'b' + props.id}
		onClick={() => {
			throw new Error('click ' + props.id);
		}}
	>
		{String(props.id)}
	</button>
}

function BareForApp(props: { ids: number[] }) @{
	@try {
		@for (const id of props.ids; key id) {
			<ThrowOnClick id={id} />
		}
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

async function mount_and_unmount(
	App: unknown,
	props: Record<string, unknown>,
	steps: () => Promise<void>,
) {
	const app = createVaporApp(App as typeof BareForApp, props as { ids: number[] });
	try {
		app.mount(container);
		await flush();
		await steps();
	} finally {
		app.unmount();
		await nextTick();
	}
	expect(container.childNodes.length).toBe(0);
}

// An inner @try without @pending inside an element: its @catch renders a
// component that throws, which the outer @catch shows.
function ThrowingBody() @{
	throw new Error('body boom');
	<p>{'unreachable'}</p>
}

function ThrowingFallback() @{
	throw new Error('fallback boom');
	<p>{'unreachable'}</p>
}

function ThrowingCatchInElementApp() @{
	@try {
		<div class="outer">
			@try {
				<ThrowingBody />
			} @catch (err) {
				<ThrowingFallback />
			}
		</div>
	} @catch (err) {
		<p class="outer-caught">{(err as Error).message}</p>
	}
}

// A @pending body that is only a choice, a @switch or a loop: `TsrxPendingBody`
// renders it once, so it must still follow what it reads.
const pending_on = ref(false);
const pending_case = ref(1);
const pending_items = ref([1, 2]);

function PendingCounter(props: { label: string }) @{
	const count = ref(0);
	<button class="pending-count" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function PendingIfApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		const label = pending_label();
		@if (pending_on.value) {
			<PendingCounter label={label + ' ' + pending_case.value} />
		} @else {
			<i class="off">{'off'}</i>
		}
	}
}

function PendingSwitchApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		@switch (pending_case.value) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other'}</b>
			}
		}
	}
}

function PendingLoopApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		@for (const item of pending_items.value) {
			@if (item > 1) {
				<i>{item}</i>
			}
		}
	}
}

function PendingIfThrowsApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<AsyncChild value="hello" />
	} @pending {
		@if (pending_on.value) {
			<BoomBody />
		} @else {
			<i class="off">{'off'}</i>
		}
	} @catch (err) {
		<p class="caught">{(err as Error).message}</p>
	}
}

const body_case = ref(1);

let body_counter_setups = 0;

function BodyCounter() @{
	body_counter_setups++;
	const count = ref(0);
	<button class="count" onClick={() => count.value++}>
		{'count ' + count.value}
	</button>
}

function BodySwitchApp() @{
	@try {
		<p>
			@switch (body_case.value) {
				@case 1: {
					<i>{'one'}</i>
				}
				@default: {
					<BodyCounter />
				}
			}
		</p>
	} @pending {
		<s>{'wait'}</s>
	}
}

function BodySwitchSuspendsApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		<p>
			<AsyncChild value="loaded" />
			@switch (body_case.value) {
				@case 1: {
					<i>{'one'}</i>
				}
				@default: {
					<BodyCounter />
				}
			}
		</p>
	} @pending {
		<s>{'wait'}</s>
	}
}

let branch_setups = 0;

function WholeIfApp() @{
	@try {
		@if (body_case.value === 1) {
			<i>{'one'}</i>
		} @else if (body_case.value === 2) {
			<b>{'two'}</b>
		} @else {
			<BodyCounter />
		}
	} @pending {
		<s>{'wait'}</s>
	}
}

function WholeIfStatementsApp() @{
	@try {
		@if (body_case.value > 1) {
			const picked = body_case.value;
			branch_setups++;
			<p class="picked">
				{'picked ' + picked}
				<BodyCounter />
			</p>
		}
	} @pending {
		<s>{'wait'}</s>
	}
}

function WholeSwitchApp() @{
	@try {
		@switch (body_case.value) {
			@case 1: {
				<i>{'one'}</i>
			}
			@case 2: {
				const picked = body_case.value;
				branch_setups++;
				<p class="picked">{'picked ' + picked}</p>
			}
			@default: {
				<BodyCounter />
			}
		}
	} @pending {
		<s>{'wait'}</s>
	}
}

function WholeFragmentIfApp() @{
	@try {
		@if (body_case.value === 1) {
			<>
				<i>{'one'}</i>
				<b>{'b'}</b>
			</>
		} @else {
			<BodyCounter />
		}
	} @pending {
		<s>{'wait'}</s>
	}
}

function WholeIfSuspendsApp(props: { promise: Loader }) @{
	const AsyncChild = defineVaporAsyncComponent(() => props.promise);
	@try {
		@if (body_case.value === 1) {
			<AsyncChild value="loaded" />
		} @else {
			<BodyCounter />
		}
	} @pending {
		<s>{'wait'}</s>
	}
}

const kid_count = ref(0);

function throw_now(): string {
	throw new Error('caught');
}

function Kid() @{
	<b class="kid">{'kid ' + kid_count.value}</b>
}

function ChildrenCatch(props: any) @{
	const my_value = 'mine';
	<div class="card">
		@try {
			<p>{throw_now()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">
				{my_value}
				{props.children ? <u>{props.children}</u> : 'none'}
			</p>
		}
	</div>
}

function AliasCatch(props: any) @{
	const { children: kids } = props;
	@try {
		<b>{throw_now()}</b>
	} @pending {
		<i />
	} @catch (e) {
		<section>
			<i class="alias">{kids}</i>
			<b class="member">{props.children}</b>
		</section>
	}
}

function DestructuredCatch(props: any) @{
	@try {
		<b>{throw_now()}</b>
	} @pending {
		<i />
	} @catch (e) {
		const { children: kids = 'none' } = props;
		<p class="destructured">{kids}</p>
	}
}

function DestructuredCatchApp() @{
	<>
		<DestructuredCatch>
			<u>{'kid'}</u>
		</DestructuredCatch>
		<DestructuredCatch />
		<DestructuredCatch children="prop" />
	</>
}

function NestedCatch(props: any) @{
	@try {
		<b>{throw_now()}</b>
	} @pending {
		<i />
	} @catch (outer_error) {
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (inner_error) {
			<p class="inner">{props.children}</p>
		}
	}
}

function RowCatch(props: any) @{
	<ul>
		@for (const { id, details: props } of props.rows; key id) {
			<li>
				@try {
					<b>{throw_now()}</b>
				} @pending {
					<i />
				} @catch (e) {
					<span>{props.children}</span>
				}
			</li>
		}
	</ul>
}

function UnderscoreCatch() @{
	@try {
		<b>{throw_now()}</b>
	} @pending {
		<i />
	} @catch (_) {
		<p>{(_ as Error).message}</p>
	}
}

function make_local_catch() {
	function LocalCatch(props: any) @{
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (e) {
			function InnerCatch(p: any) @{
				@try {
					<b>{throw_now()}</b>
				} @pending {
					<i />
				} @catch (inner_error) {
					<b class="inner">{p.children}</b>
				}
			}
			<section>
				{props.children}
				<InnerCatch>
					<u>{'inner'}</u>
				</InnerCatch>
			</section>
		}
	}
	return LocalCatch;
}

const LocalCatch = make_local_catch();

function LocalCatchApp() @{
	<LocalCatch>
		<u>{'outer'}</u>
	</LocalCatch>
}

function SameName(outer: any) @{
	function SameName(inner: any) @{
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (e) {
			<p class="same">
				{outer.children}
				{inner.children}
			</p>
		}
	}
	<section>
		<SameName children="inner" />
	</section>
}

function SameNameSlots(outer: any) @{
	function SameNameSlots(inner: any) @{
		<div>
			<b class="own">{inner.children}</b>
			@try {
				<span>{throw_now()}</span>
			} @pending {
				<i />
			} @catch (e) {
				<u class="outer">{outer.children}</u>
			}
		</div>
	}
	<section>
		<SameNameSlots>
			<i>{'inner'}</i>
		</SameNameSlots>
	</section>
}

function SameNameSlotsApp() @{
	<SameNameSlots children="outer" />
}

function UnderscoreNested(props: any) @{
	@try {
		<b>{throw_now()}</b>
	} @pending {
		<i />
	} @catch (outer_error) {
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (_) {
			<p class="under">{props.children}</p>
		}
	}
}

function UnderscoreNestedApp() @{
	<UnderscoreNested>
		<u>{'kid'}</u>
	</UnderscoreNested>
}

function SameNameDirect(outer: any) @{
	const initial = outer.children;
	@try {
		<b>
			{initial}
			{throw_now()}
		</b>
	} @pending {
		<i />
	} @catch (e) {
		function SameNameDirect(inner: any) @{
			<section>
				<b class="own">{inner.children}</b>
				<u class="outer">{outer.children}</u>
			</section>
		}
		<SameNameDirect>
			<i>{'inner'}</i>
		</SameNameDirect>
	}
}

function SameNameDirectApp() @{
	<SameNameDirect children="outer" />
}

function SameNameBody(outer: any) @{
	function SameNameBody(inner: any) @{
		<section>
			<b class="own">{inner.children}</b>
			<u class="outer">{outer.children}</u>
		</section>
	}
	<SameNameBody>
		<i>{'inner'}</i>
	</SameNameBody>
}

function SameNameBodyApp() @{
	<SameNameBody>
		<i>{'outer'}</i>
	</SameNameBody>
}

function SameNameApp() @{
	<SameName children="outer" />
}

const catch_label = ref('L0');
let label_card_mounts = 0;

function LabelCatch(props: any) @{
	onMounted(() => label_card_mounts++);
	<div class="labelled">
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (e) {
			@try {
				<b>{throw_now()}</b>
			} @pending {
				<i />
			} @catch (inner) {
				<p class="label">{props.label}</p>
			}
		}
	</div>
}

function LabelCatchApp() @{
	<LabelCatch label={catch_label.value} />
}

// Reads a method every object has, and names Vue reserves.
function ReservedCatch(props: any) @{
	<div class="reserved">
		@try {
			<b>{throw_now()}</b>
		} @pending {
			<i />
		} @catch (e) {
			<p class="label">
				{String(props.hasOwnProperty('label')) +
					'|' +
					props.label +
					'|' +
					String(props.key) +
					'|' +
					String(props.$x)}
			</p>
		}
	</div>
}

function ReservedCatchApp() @{
	<ReservedCatch label={catch_label.value} />
}

function AliasCatchApp() @{
	<AliasCatch>
		<u>{'kid'}</u>
	</AliasCatch>
}

function NestedCatchApp() @{
	<NestedCatch>
		<u>{'kid'}</u>
	</NestedCatch>
}

function RowCatchApp() @{
	<RowCatch rows={[{ id: 1, details: { children: 'row' } }]} children="outer" />
}

function NestedChildrenCatchApp() @{
	<ChildrenCatch>
		<Kid />
	</ChildrenCatch>
}

function PropChildrenCatchApp() @{
	<ChildrenCatch children="prop" />
}

function NoChildrenCatchApp() @{
	<ChildrenCatch />
}

function row_texts() {
	return Array.from(
		container.querySelectorAll('li'),
		(row) => `${row.className}: ${row.textContent}`,
	);
}

function html() {
	return container.innerHTML;
}

describe('tsrx-vue @pending', () => {
	beforeEach(() => {
		pending_runs = 0;
	});

	it('does not run the @pending body when nothing suspends, also after an update', async () => {
		await render(NoSuspendApp);
		expect(pending_runs).toBe(0);
		expect(html()).toBe('<button class="bump">bump</button><p class="ready">ready 0</p>');

		(container.querySelector('.bump') as HTMLElement).click();
		await flush();
		expect(pending_runs).toBe(0);
		expect(html()).toBe('<button class="bump">bump</button><p class="ready">ready 1</p>');
	});

	it('runs the @pending body once while the body suspends, then shows the body', async () => {
		const { promise, resolve } = deferred();
		await render(SuspendApp, { promise });
		expect(pending_runs).toBe(1);
		expect(html()).toBe('<p class="pending">loading</p>');

		resolve(Resolved);
		await flush();
		expect(pending_runs).toBe(1);
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.resolved')?.textContent).toBe('hello');
	});

	it('renders the body when the @pending body would throw but nothing suspends', async () => {
		await render(ThrowingPendingNoSuspendApp);
		expect(pending_runs).toBe(0);
		expect(html()).toBe('<p class="ready">ready</p>');
	});

	it('shows the same @try’s @catch when the @pending body throws while suspended', async () => {
		const { promise, resolve } = deferred();
		await render(ThrowingPendingApp, { promise });
		await flush();
		expect(pending_runs).toBe(1);
		expect(html()).toBe('<p class="caught">pending boom</p>');

		// The @catch stays after the body's async child resolves.
		resolve(Resolved);
		await flush();
		expect(html()).toBe('<p class="caught">pending boom</p>');
	});

	it('shows an enclosing @catch when the @try has none', async () => {
		await render(OuterCatchApp, { promise: never() });
		await flush();
		expect(pending_runs).toBe(1);
		expect(html()).toBe('<p class="outer-caught">pending boom</p>');
	});

	it('shows an enclosing @catch when the @try has none, inside an element', async () => {
		await render(OuterCatchElementApp, { promise: never() });
		await flush();
		expect(pending_runs).toBe(1);
		expect(html()).toBe('<p class="outer-caught">pending boom</p>');
	});

	it('shows the inner @catch, not the outer one, when the inner @try is inside an element', async () => {
		await render(NestedCatchElementApp, { promise: never() });
		await flush();
		expect(html()).toBe('<div class="outer"><p class="inner-caught">pending boom</p></div>');
	});

	it('shows the inner @catch when the inner @try is inside a child component', async () => {
		await render(NestedCatchComponentApp, { promise: never() });
		await flush();
		expect(html()).toBe('<section><p class="inner-caught">pending boom</p></section>');
	});

	it('shows the outer @catch when an inner @catch inside an element throws', async () => {
		await render(ThrowingCatchInElementApp);
		await flush();
		expect(html()).toBe('<p class="outer-caught">fallback boom</p>');
	});

	it.each([
		['row components', RowComponentsApp],
		['inline rows', InlineRowsApp],
	])('keeps the list when one keyed row’s @pending throws (%s)', async (_name, App) => {
		row_loaders.clear();
		await render(App as typeof RowComponentsApp, { ids: [1, 2, 3] });
		await flush();
		expect(container.querySelector('.outer-caught')).toBeNull();
		expect(row_texts()).toEqual(['row-1: loading 1', 'row-2: row boom 2', 'row-3: loading 3']);

		row_loaders.get(1)!.resolve(Resolved);
		await flush();
		expect(row_texts()).toEqual(['row-1: row 1', 'row-2: row boom 2', 'row-3: loading 3']);
	});

	it('shows the @catch when a reactive expression in the @pending body throws on an update', async () => {
		reactive_n.value = 0;
		await mount_and_unmount(ReactivePendingApp, { promise: never() }, async () => {
			expect(html()).toBe('<p class="pending">n=0</p>');
			reactive_n.value = 1;
			await flush();
			expect(html()).toBe('<p class="caught">reactive boom</p>');
		});
	});

	it('shows the @catch when an event handler in the @pending body throws', async () => {
		await mount_and_unmount(HandlerPendingApp, { promise: never() }, async () => {
			(container.querySelector('.pending-btn') as HTMLElement).click();
			await flush();
			expect(html()).toBe('<p class="caught">handler boom</p>');
		});
	});

	it('shows the @catch when onMounted throws in a component in the @pending body', async () => {
		await mount_and_unmount(MountedPendingApp, { promise: never() }, async () => {
			expect(html()).toBe('<p class="caught">mounted boom</p>');
		});
	});

	it('leaves no DOM nodes behind after a row of a bare keyed @for throws and unmounts', async () => {
		await mount_and_unmount(BareForApp, { ids: [1, 2, 3] }, async () => {
			(container.querySelector('.b2') as HTMLElement).click();
			await flush();
			expect(html()).toBe('<p class="caught">click 2</p>');
		});
	});

	it('shows the @catch when a component in the @pending body throws in setup', async () => {
		await render(ThrowingPendingComponentApp, { promise: never() });
		await flush();
		expect(pending_runs).toBe(1);
		expect(html()).toBe('<p class="caught">pending boom</p>');
	});

	it('hands a @pending throw with no @catch to the app error handler', async () => {
		const handled: unknown[] = [];
		const app = createVaporApp(UncaughtPendingApp, { promise: never() });
		app.config.errorHandler = (error) => {
			handled.push(error);
		};
		try {
			app.mount(container);
			await flush();
			expect(handled.map((error) => (error as Error).message)).toEqual(['pending boom']);
			expect(container.querySelector('.pending')).toBeNull();
		} finally {
			app.unmount();
			await nextTick();
		}
	});

	it('leaves no extra DOM nodes behind after each reset, nor after unmount', async () => {
		const app = createVaporApp(RetryPendingApp, { promise: never() });
		try {
			app.mount(container);
			await flush();
			expect(html()).toBe('<button class="retry">pending boom</button>');
			const nodes = container.childNodes.length;

			for (let i = 0; i < 3; i++) {
				(container.querySelector('.retry') as HTMLElement).click();
				await flush();
				expect(html()).toBe('<button class="retry">pending boom</button>');
			}
			expect(pending_runs).toBe(4);
			expect(container.childNodes.length).toBe(nodes);
		} finally {
			app.unmount();
			await nextTick();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('leaves no DOM nodes behind after a rejected async component is caught and unmounted', async () => {
		let reject!: (error: Error) => void;
		const promise: Loader = new Promise((_resolve, r) => (reject = r));
		const app = createVaporApp(RejectApp, { promise });
		try {
			app.mount(container);
			await flush();
			reject(new Error('async reject boom'));
			await flush();
			expect(html()).toBe('<p class="caught">async reject boom</p>');
		} finally {
			app.unmount();
			await nextTick();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('keeps a text node that the content renders again after an array borrowed it', async () => {
		await render(TextReuseApp);
		expect(container.textContent).toBe('stepready');
		for (let step = 1; step <= 4; step++) {
			(container.querySelector('.step') as HTMLElement).click();
			await flush();
			expect(container.textContent).toBe(step % 2 === 1 ? 'step' : 'stepready');
		}
	});

	it('leaves no DOM nodes behind after resetting an empty @catch to a v-if root', async () => {
		const app = createVaporApp(EmptyCatchApp);
		try {
			app.mount(container);
			await flush();
			for (let i = 0; i < 3; i++) {
				(container.querySelector('.fail') as HTMLElement).click();
				await flush();
				retry_empty_catch();
				await flush();
			}
			expect(container.querySelector('.fail')).not.toBeNull();
		} finally {
			app.unmount();
			await nextTick();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('renders an empty @pending body without a Vue warning', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await render(EmptyPendingApp, { promise: never() });
			// The anchor of the `@if`'s `createIf`.
			expect(html()).toBe('<!--if-->');
			expect(warn.mock.calls.map((args) => String(args[0]))).toEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	it.each([
		['loading', 'loading'],
		[42, '42'],
	])('renders %j from TsrxPendingBody as text, without a Vue warning', async (value, text) => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await render(PrimitivePendingApp, { value });
			expect(html()).toBe(text);
			expect(warn.mock.calls.map((args) => String(args[0]))).toEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	it('removes a @pending body that changed while it showed', async () => {
		live_pending.value = 'loading';
		const { promise, resolve } = deferred();
		const app = createVaporApp(LivePendingApp, { promise });
		try {
			app.mount(container);
			await flush();
			expect(html()).toBe('loading');

			live_pending.value = Object.assign(document.createElement('b'), { textContent: 'updated' });
			await flush();
			expect(html()).toBe('<b>updated</b>');

			resolve(Resolved);
			await flush();
			expect(container.querySelector('b')).toBeNull();
			expect(container.querySelector('.resolved')?.textContent).toBe('hello');
		} finally {
			app.unmount();
			await nextTick();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('lets Vue wait for a promise that TsrxPendingBody content returns', async () => {
		await render(AsyncContentApp);
		await flush();
		expect(html()).toBe('ready');
	});

	it('keeps a block the content renders again in place, with its state', async () => {
		const app = createVaporApp(CachedBlockApp);
		try {
			app.mount(container);
			await flush();
			(container.querySelector('.count') as HTMLElement).click();
			await flush();
			expect(html()).toBe('<button class="count">1</button>');

			refresh.value++;
			await flush();
			expect(html()).toBe('<button class="count">1</button>');
		} finally {
			app.unmount();
			await nextTick();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('renders the @try again on reset, with the @pending body while it suspends', async () => {
		reset_state.fail = true;
		const { promise, resolve } = deferred();
		await render(ResetPendingApp, { promise });
		await flush();
		expect(html()).toBe('<button class="reset">pending boom</button>');

		(container.querySelector('.reset') as HTMLElement).click();
		await flush();
		expect(html()).toBe('<p class="pending">loading</p>');

		resolve(Resolved);
		await flush();
		expect(container.querySelector('.pending')).toBeNull();
		expect(container.querySelector('.resolved')?.textContent).toBe('hello');
	});

	it('follows a @pending body that is only an @if, and keeps its branch while it stays chosen', async () => {
		pending_on.value = false;
		pending_case.value = 1;
		const { promise, resolve } = deferred();
		await render(PendingIfApp, { promise });
		expect(html()).toBe('<i class="off">off</i><!--if-->');

		pending_on.value = true;
		await flush();
		expect(html()).toBe('<button class="pending-count">loading 1:0</button><!--if-->');

		(container.querySelector('.pending-count') as HTMLElement).click();
		await flush();
		pending_case.value = 2;
		await flush();
		expect(html()).toBe('<button class="pending-count">loading 2:1</button><!--if-->');

		pending_on.value = false;
		await flush();
		expect(html()).toBe('<i class="off">off</i><!--if-->');
		// The body's statements ran once, as before.
		expect(pending_runs).toBe(1);

		resolve(Resolved);
		await flush();
		expect(container.querySelector('.resolved')?.textContent).toBe('hello');
	});

	it('follows a @pending body that is only a @switch', async () => {
		pending_case.value = 1;
		await render(PendingSwitchApp, { promise: never() });
		expect(html()).toBe('<i>one</i>');

		pending_case.value = 2;
		await flush();
		expect(html()).toBe('<b>other</b>');
	});

	it('follows a @pending body that is only a loop through map_iterable', async () => {
		pending_items.value = [1, 2];
		await render(PendingLoopApp, { promise: never() });
		expect(html()).toBe('<i>2</i>');

		pending_items.value = [1, 2, 3];
		await flush();
		expect(html()).toBe('<i>2</i><i>3</i>');
	});

	it('shows the @catch when a @pending @if switches to a branch that throws', async () => {
		pending_on.value = false;
		await render(PendingIfThrowsApp, { promise: never() });
		expect(html()).toBe('<i class="off">off</i><!--if-->');

		pending_on.value = true;
		await flush();
		expect(html()).toBe('<p class="caught">pending boom</p>');
	});
});

describe('tsrx-vue @try body beside @pending, without @catch', () => {
	// `Suspense` calls the body once, as its default slot.
	it("keeps an element @switch's case mounted while it stays picked", async () => {
		body_case.value = 1;
		await render(BodySwitchApp);
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe('<p><i>one</i></p>');

		body_case.value = 2;
		await flush();
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
			'<p><button class="count">count 1</button></p>',
		);

		body_case.value = 3;
		await flush();
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
			'<p><button class="count">count 1</button></p>',
		);

		body_case.value = 1;
		await flush();
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe('<p><i>one</i></p>');
	});

	it('keeps the case it picks while the body suspends, and after it resolves', async () => {
		body_case.value = 2;
		body_counter_setups = 0;
		const { promise, resolve } = deferred();
		await render(BodySwitchSuspendsApp, { promise });
		expect(html()).toBe('<s>wait</s>');
		const setups_while_pending = body_counter_setups;

		body_case.value = 3;
		await flush();
		expect(html()).toBe('<s>wait</s>');
		// A same-case change while the body suspends doesn't set the case up again.
		expect(body_counter_setups).toBe(setups_while_pending);

		resolve(Resolved);
		await flush();
		expect(body_counter_setups).toBe(1);
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		body_case.value = 4;
		await flush();
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
			'<p><p class="resolved">loaded</p><button class="count">count 1</button></p>',
		);
		expect(body_counter_setups).toBe(1);

		body_case.value = 1;
		await flush();
		expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
			'<p><p class="resolved">loaded</p><i>one</i></p>',
		);
	});
});

describe('tsrx-vue @try body beside @pending, without @catch, that is only a choice', () => {
	// `Suspense` calls the body once: a lone `@if` or `@switch` renders as
	// `v-if` / `v-else-if` / `v-else` elements in a fragment, which follow it.
	function text() {
		return container.innerHTML.replace(/<!--.*?-->/g, '');
	}

	beforeEach(() => {
		body_case.value = 1;
		body_counter_setups = 0;
		branch_setups = 0;
	});

	it('follows an @if / @else if / @else, and keeps the branch while it stays chosen', async () => {
		await render(WholeIfApp);
		expect(text()).toBe('<i>one</i>');

		body_case.value = 2;
		await flush();
		expect(text()).toBe('<b>two</b>');

		body_case.value = 3;
		await flush();
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		body_case.value = 4;
		await flush();
		expect(text()).toBe('<button class="count">count 1</button>');
		expect(body_counter_setups).toBe(1);

		body_case.value = 1;
		await flush();
		expect(text()).toBe('<i>one</i>');
	});

	it("runs a branch's setup statements once each time it mounts", async () => {
		await render(WholeIfStatementsApp);
		expect(text()).toBe('');

		body_case.value = 2;
		await flush();
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		body_case.value = 3;
		await flush();
		expect(text()).toBe('<p class="picked">picked 2<button class="count">count 1</button></p>');
		expect(branch_setups).toBe(1);

		body_case.value = 1;
		await flush();
		expect(text()).toBe('');

		body_case.value = 3;
		await flush();
		expect(text()).toBe('<p class="picked">picked 3<button class="count">count 0</button></p>');
		expect(branch_setups).toBe(2);
	});

	it('follows a @switch, and keeps the case while it stays picked', async () => {
		await render(WholeSwitchApp);
		expect(text()).toBe('<i>one</i>');

		body_case.value = 2;
		await flush();
		expect(text()).toBe('<p class="picked">picked 2</p>');
		expect(branch_setups).toBe(1);

		body_case.value = 3;
		await flush();
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		body_case.value = 4;
		await flush();
		expect(text()).toBe('<button class="count">count 1</button>');
		expect(body_counter_setups).toBe(1);

		body_case.value = 2;
		await flush();
		expect(text()).toBe('<p class="picked">picked 2</p>');
		expect(branch_setups).toBe(2);
	});

	it('follows an @if / @else whose branch is a fragment', async () => {
		await render(WholeFragmentIfApp);
		expect(text()).toBe('<i>one</i><b>b</b>');

		body_case.value = 2;
		await flush();
		(container.querySelector('.count') as HTMLElement).click();
		await flush();
		body_case.value = 3;
		await flush();
		expect(text()).toBe('<button class="count">count 1</button>');

		body_case.value = 1;
		await flush();
		expect(text()).toBe('<i>one</i><b>b</b>');
	});

	it('shows the @pending body while the chosen branch suspends, then follows', async () => {
		const { promise, resolve } = deferred();
		await render(WholeIfSuspendsApp, { promise });
		expect(html()).toBe('<s>wait</s>');

		resolve(Resolved);
		await flush();
		expect(text()).toBe('<p class="resolved">loaded</p>');

		body_case.value = 2;
		await flush();
		expect(text()).toBe('<button class="count">count 0</button>');

		body_case.value = 1;
		await flush();
		expect(text()).toBe('<p class="resolved">loaded</p>');
	});
});

describe('tsrx-vue @catch beside @pending', () => {
	// The @catch body renders through a helper component, which reads the
	// component's children and bindings as the component does.
	it('renders the nested children the @catch body reads, and follows them', async () => {
		kid_count.value = 0;
		await render(NestedChildrenCatchApp);
		expect(html()).toBe(
			'<div class="card"><p class="caught">mine<u><b class="kid">kid 0</b></u></p></div>',
		);

		kid_count.value = 1;
		await flush();
		expect(html()).toBe(
			'<div class="card"><p class="caught">mine<u><b class="kid">kid 1</b></u></p></div>',
		);
	});

	it('renders a children prop the @catch body reads, which stays off the root element', async () => {
		await render(PropChildrenCatchApp);
		expect(html()).toBe('<div class="card"><p class="caught">mine<u>prop</u></p></div>');
	});

	it('renders the @catch body without children', async () => {
		await render(NoChildrenCatchApp);
		expect(html()).toBe('<div class="card"><p class="caught">minenone</p></div>');
	});

	it('renders the children through a destructured alias and a props read side by side', async () => {
		await render(AliasCatchApp);
		expect(html()).toBe(
			'<section><i class="alias"><u>kid</u></i><b class="member"><u>kid</u></b></section>',
		);
	});

	it('renders the children destructured from props in the @catch body, or its default', async () => {
		await render(DestructuredCatchApp);
		expect(html()).toBe(
			'<p class="destructured"><u>kid</u></p><p class="destructured">none</p><p class="destructured">prop</p>',
		);
	});

	it('passes the children on to a @catch beside @pending inside one', async () => {
		await render(NestedCatchApp);
		expect(html()).toBe('<p class="inner"><u>kid</u></p>');
	});

	it("reads a @for row's own binding named like the component's props", async () => {
		await render(RowCatchApp);
		expect(container.querySelector('span')?.textContent).toBe('row');
	});

	it('reads the children in a helper declared inside another, in a component inside a function', async () => {
		await render(LocalCatchApp);
		expect(html()).toBe('<section><u>outer</u><b class="inner"><u>inner</u></b></section>');
	});

	it('keeps the children of a component apart from those of one of the same name inside it', async () => {
		await render(SameNameApp);
		expect(container.querySelector('.same')?.textContent).toBe('outerinner');
	});

	it('reads the outer children, not the slots of an inner component of the same name', async () => {
		await render(SameNameSlotsApp);
		expect(container.querySelector('.own')?.textContent).toBe('inner');
		expect(container.querySelector('.outer')?.textContent).toBe('outer');
	});

	it('passes the children on through a @catch whose parameter is `_`', async () => {
		await render(UnderscoreNestedApp);
		expect(container.querySelector('.under')?.innerHTML).toBe('<u>kid</u>');
	});

	it('reads the outer children in a component of the same name declared in the @catch', async () => {
		await render(SameNameDirectApp);
		expect(container.querySelector('.outer')?.textContent).toBe('outer');
	});

	it("reads a component's children in a component of the same name inside it", async () => {
		await render(SameNameBodyApp);
		expect(container.querySelector('.own')?.textContent).toBe('inner');
		expect(container.querySelector('.outer')?.textContent).toBe('outer');
	});

	it('keeps a prop only a nested @catch body reads off the root element, and follows it', async () => {
		catch_label.value = 'L0';
		label_card_mounts = 0;
		await render(LabelCatchApp);
		expect(html()).toBe('<div class="labelled"><p class="label">L0</p></div>');

		catch_label.value = 'L1';
		await flush();
		expect(html()).toBe('<div class="labelled"><p class="label">L1</p></div>');
		// Read once in setup, untracked: the component isn't set up again.
		expect(label_card_mounts).toBe(1);
	});

	it('leaves the names every object has and the ones Vue reserves undeclared', async () => {
		catch_label.value = 'L0';
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await render(ReservedCatchApp);
			expect(html()).toBe(
				'<div class="reserved"><p class="label">true|L0|undefined|undefined</p></div>',
			);

			catch_label.value = 'L1';
			await flush();
			expect(container.querySelector('.label')?.textContent).toBe('true|L1|undefined|undefined');
			expect(warn.mock.calls.map((args) => String(args[0]))).toEqual([]);
		} finally {
			warn.mockRestore();
		}
	});

	it('gets a binding named `_`', async () => {
		await render(UnderscoreCatch);
		expect(html()).toBe('<p>caught</p>');
	});
});
