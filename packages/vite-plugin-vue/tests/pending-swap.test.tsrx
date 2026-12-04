import {
	createApp,
	createVaporApp,
	defineComponent,
	defineVaporAsyncComponent,
	defineVaporComponent as makeVaporComponent,
	getCurrentInstance,
	h,
	KeepAlive,
	onBeforeUnmount,
	onBeforeUpdate,
	onErrorCaptured,
	onMounted,
	onScopeDispose,
	ref,
	Suspense,
	vaporInteropPlugin,
	watch,
} from 'vue';
import * as Vue from 'vue';
import { TsrxErrorBoundary, TsrxFragmentErrorBoundary } from '@tsrx/vue/error-boundary';

const active_broken = ref(false);

function active_label(): string {
	if (active_broken.value) throw new Error('active body');
	return 'ok';
}

function ActiveThrower() @{
	<p class="active-body">{active_label()}</p>
}

function ActiveTry() @{
	@try {
		<ActiveThrower />
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

// The same, where the body's own inline code throws beside a component
// that appears in the new round inside an element.
function ActiveInlineInElement() @{
	const Counted = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (finish_counted = resolve)),
	);
	@try {
		<div>
			@if (counted_shown.value) {
				<Counted />
			}
			<p class="active-body">{active_label()}</p>
		</div>
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

const late_shown = ref(false);
let finish_late: (component: unknown) => void = () => {};

function LateFine() @{
	<p class="late-ready">{'late ready'}</p>
}

// After the Suspense has resolved, the @try's body shows an async component
// that the Suspense doesn't wait for.
function ActiveTryWithLate() @{
	const Late = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (finish_late = resolve)),
	);
	@try {
		<>
			@if (late_shown.value) {
				<Late />
			}
			<ActiveThrower />
		</>
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

const counted_shown = ref(false);
let finish_counted: (component: unknown) => void = () => {};

// The same, where the async component appears while the new branch loads, so
// the Suspense counts it.
function ActiveTryWithCounted() @{
	const Counted = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (finish_counted = resolve)),
	);
	@try {
		<>
			<ActiveThrower />
			@if (counted_shown.value) {
				<Counted />
			}
		</>
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

const order_first = ref(false);
const order_second = ref(false);
const order_one = ref(false);
const order_two = ref(false);
const order_release: Array<() => void> = [];
const order_finish: Array<(component: unknown) => void> = [];

function OrderThrower() @{
	watch(order_first, async () => {
		await new Promise<void>((resolve) => (order_release[0] = resolve));
		throw new Error('first');
	});
	watch(order_second, async () => {
		await new Promise<void>((resolve) => (order_release[1] = resolve));
		throw new Error('second');
	});
	<p>{'ok'}</p>
}

function OrderLoading(props: { id: number }) @{
	const Async = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (order_finish[props.id] = resolve)),
	);
	<Async />
}

// Two errors wait for loading components; the first waits longer.
function OrderTry() @{
	@try {
		<>
			<OrderThrower />
			@if (order_one.value) {
				<OrderLoading id={0} />
			}
			@if (order_two.value) {
				<OrderLoading id={1} />
			}
		</>
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

const shared_one = ref(false);
const shared_two = ref(false);
let shared_work: Promise<unknown> = Promise.resolve();
let release_shared: (block: unknown) => void = () => {};

// A Vapor component whose async setup returns a promise others share.
const SharedSetup = makeVaporComponent(() => shared_work as never);

// Two components with the same setup promise appear in different rounds.
function SharedTry() @{
	@try {
		<>
			<ActiveThrower />
			@if (shared_one.value) {
				<SharedSetup />
			}
			@if (shared_two.value) {
				<SharedSetup />
			}
		</>
	} @catch (err) {
		<b class="active-caught">{String(err)}</b>
	}
}

/**
 * Mounts `component` as the first branch of a keyed `Suspense` that keeps it
 * on screen while a second branch loads, and switches to that branch.
 */
async function mount_kept(component: unknown, before_switch?: () => Promise<void>) {
	const key = ref('old');
	const finish_new: Array<() => void> = [];
	const New = defineComponent({
		async setup() {
			await new Promise<void>((resolve) => finish_new.push(resolve));
			return () => h('p', 'new');
		},
	});
	const Root = defineComponent({
		setup() {
			return () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () =>
							key.value === 'old'
								? h(component as never, { key: 'old' })
								: h(New, { key: key.value }),
						fallback: () => h('i', 'loading'),
					},
				);
		},
	});
	const handled: string[] = [];
	const app = createApp(Root).use(vaporInteropPlugin);
	app.config.errorHandler = (error) => {
		handled.push(String(error));
	};
	app.mount(container);
	await flush();
	await before_switch?.();
	key.value = 'new';
	await flush();
	return { app, handled, key, finish: () => finish_new.forEach((finish) => finish()) };
}

// A Suspense keeps showing a @try while a new branch loads: the @try isn't in
// the branch the Suspense waits for, so its @catch shows at once.
describe('tsrx-vue a @try in the branch a pending Suspense still shows', () => {
	it('shows its @catch at once, also beside an async component the Suspense does not wait for', async () => {
		active_broken.value = false;
		late_shown.value = false;
		const { app, handled, key, finish } = await mount_kept(ActiveTryWithLate, async () => {
			late_shown.value = true;
			await flush();
		});
		active_broken.value = true;
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		key.value = 'old';
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		expect(handled).toEqual([]);
		finish_late(LateFine);
		finish();
		app.unmount();
	});

	// Swapping in the @catch while the new round waits could unmount the
	// component it counts, inside an element: the @try waits for the round.
	it('shows its @catch for its own inline code once the Suspense goes back to it', async () => {
		active_broken.value = false;
		counted_shown.value = false;
		const { app, handled, key, finish } = await mount_kept(ActiveInlineInElement);
		counted_shown.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		expect(container.querySelector('.active-caught')).toBeNull();
		key.value = 'old';
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 120));
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		expect(handled).toEqual([]);
		finish_counted(LateFine);
		finish();
		app.unmount();
	});

	// The @try goes with the branch it is in before the round ends: the error
	// goes on, as before.
	it('lets the new branch resolve while its own inline error waits for the round', async () => {
		active_broken.value = false;
		counted_shown.value = false;
		const { app, handled, finish } = await mount_kept(ActiveInlineInElement);
		counted_shown.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		finish();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		// `Counted` still loads, and the round waits for it.
		expect(container.querySelector('.active-body')).not.toBeNull();
		expect(container.querySelector('.active-caught')).toBeNull();
		finish_counted(LateFine);
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		expect(container.textContent).toBe('new');
		expect(handled).toEqual(['Error: active body']);
		app.unmount();
	});

	it('shows its @catch once the Suspense goes back to it, though a counted component still loads', async () => {
		active_broken.value = false;
		counted_shown.value = false;
		const { app, handled, key, finish } = await mount_kept(ActiveTryWithCounted);
		counted_shown.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		key.value = 'old';
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 120));
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		expect(handled).toEqual([]);
		finish_counted(LateFine);
		finish();
		app.unmount();
	});

	it('waits for each component that shares a setup promise, also in a later round', async () => {
		active_broken.value = false;
		shared_one.value = false;
		shared_two.value = false;
		shared_work = new Promise((resolve) => (release_shared = resolve));
		const { app, handled, key, finish } = await mount_kept(SharedTry);
		shared_one.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		key.value = 'third';
		await flush();
		shared_two.value = true;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 120));
		await flush();
		finish();
		await flush();
		release_shared(document.createTextNode('shared'));
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		expect(container.textContent).toBe('new');
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('stops checking a waiting @catch once a KeepAlive puts its Suspense away', async () => {
		active_broken.value = false;
		counted_shown.value = false;
		const key = ref('old');
		const kept = ref(true);
		let finish_new: () => void = () => {};
		const New = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_new = resolve));
				return () => h('p', 'new');
			},
		});
		const Other = defineComponent({ setup: () => () => h('p', 'other') });
		const Root = defineComponent({
			setup() {
				return () =>
					h(KeepAlive, null, {
						default: () =>
							kept.value
								? h(
										Suspense,
										{ timeout: -1 },
										{
											default: () =>
												key.value === 'old'
													? h(ActiveTryWithCounted as never, { key: 'old' })
													: h(New, { key: 'new' }),
											fallback: () => h('i', 'loading'),
										},
									)
								: h(Other, { key: 'other' }),
					});
			},
		});
		const handled: string[] = [];
		const app = createApp(Root).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		key.value = 'new';
		await flush();
		counted_shown.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		kept.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 80));
		const set_timeout = vi.spyOn(globalThis, 'setTimeout');
		await new Promise((resolve) => setTimeout(resolve, 200));
		const checks = set_timeout.mock.calls.filter((call) => call[1] === 50);
		set_timeout.mockRestore();
		expect(checks).toEqual([]);
		expect(handled).toEqual([]);
		app.unmount();
		finish_counted(LateFine);
		finish_new();
	});

	it('stops checking a waiting @catch once the app unmounts', async () => {
		active_broken.value = false;
		counted_shown.value = false;
		const { app, finish } = await mount_kept(ActiveTryWithCounted);
		counted_shown.value = true;
		await flush();
		active_broken.value = true;
		await flush();
		finish();
		app.unmount();
		await flush();
		const set_timeout = vi.spyOn(globalThis, 'setTimeout');
		await new Promise((resolve) => setTimeout(resolve, 200));
		const checks = set_timeout.mock.calls.filter((call) => call[1] === 50);
		set_timeout.mockRestore();
		expect(checks).toEqual([]);
		finish_counted(LateFine);
	});

	it('shows the later of two errors that wait for loading components', async () => {
		order_first.value = false;
		order_second.value = false;
		order_one.value = false;
		order_two.value = false;
		const { app, handled, finish } = await mount_kept(OrderTry);
		order_one.value = true;
		await flush();
		order_first.value = true;
		order_second.value = true;
		await flush();
		order_release[0]();
		await flush();
		order_two.value = true;
		await flush();
		order_release[1]();
		await flush();
		order_finish[0](LateFine);
		await flush();
		order_finish[1]?.(LateFine);
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: second');
		expect(handled).toEqual([]);
		finish();
		app.unmount();
	});

	it('shows its @catch at once, and keeps it when that branch comes back', async () => {
		active_broken.value = false;
		const key = ref('old');
		let finish_new: () => void = () => {};
		const New = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_new = resolve));
				return () => h('p', 'new');
			},
		});
		const Root = defineComponent({
			setup() {
				return () =>
					h(
						Suspense,
						{ timeout: -1 },
						{
							default: () =>
								key.value === 'old'
									? h(ActiveTry as never, { key: 'old' })
									: h(New, { key: 'new' }),
							fallback: () => h('i', 'loading'),
						},
					);
			},
		});
		const handled: string[] = [];
		const app = createApp(Root).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		key.value = 'new';
		await flush();
		active_broken.value = true;
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		key.value = 'old';
		await flush();
		expect(container.querySelector('.active-caught')?.textContent).toBe('Error: active body');
		expect(handled).toEqual([]);
		finish_new();
		app.unmount();
	});
});

const sibling_n = ref(1);
let finish_sibling: (component: unknown) => void = () => {};
let finish_inner: (component: unknown) => void = () => {};

function nine_check(value: number): number {
	if (value === 9) throw new Error('nine');
	return value;
}

function SiblingDone() @{
	<u class="sibling-done">{'done'}</u>
}

function SiblingCard(props: { n: number }) @{
	<button class="sibling-card">{String(props.n)}</button>
}

function load_sibling() {
	return new Promise<any>((resolve) => (finish_sibling = resolve));
}

// A @try beside an async component that the Suspense of an outer @pending
// waits for, whose body passes a prop that throws on an update.
function SiblingComponent() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<div class="inner">
					@try {
						<SiblingCard n={nine_check(sibling_n.value)} />
					} @catch (err) {
						<b class="inner-caught">{(err as Error).message}</b>
					}
				</div>
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

// The same, with the component inside an element.
function SiblingElement() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<div class="inner">
					@try {
						<em>
							<SiblingCard n={nine_check(sibling_n.value)} />
						</em>
					} @catch (err) {
						<b class="inner-caught">{(err as Error).message}</b>
					}
				</div>
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

// The same, with an expression in an element.
function SiblingExpression() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<div class="inner">
					@try {
						<p class="sibling-text">{String(nine_check(sibling_n.value))}</p>
					} @catch (err) {
						<b class="inner-caught">{(err as Error).message}</b>
					}
				</div>
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

// The same, where the inner body also holds, inside an element, an async
// component that the Suspense counts.
function SiblingCountedInElement() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	const Inner = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (finish_inner = resolve)),
	);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<div class="inner">
					@try {
						<div>
							<Inner />
							<p class="sibling-text">{String(nine_check(sibling_n.value))}</p>
						</div>
					} @catch (err) {
						<b class="inner-caught">{(err as Error).message}</b>
					}
				</div>
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

let finish_nested: () => void = () => {};

// A VDOM component whose own suspensible Suspense waits for an async setup:
// that Suspense counts towards the one around it.
const NestedSuspensible = defineComponent({
	setup() {
		const Loading = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_nested = resolve));
				return () => h('u', { class: 'nested-done' }, 'nested');
			},
		});
		return () =>
			h(
				Suspense,
				{ suspensible: true },
				{ default: () => h(Loading), fallback: () => h('i', 'nested loading') },
			);
	},
});

function SiblingSuspensible() @{
	<div>
		@try {
			<div>
				<NestedSuspensible />
				<p class="sibling-text">{String(nine_check(sibling_n.value))}</p>
			</div>
		} @catch (err) {
			<b class="inner-caught">{(err as Error).message}</b>
		}
	</div>
}

function OuterSuspense() @{
	<Suspense
		v-slots={{
			default: () => <SiblingSuspensible />,
			fallback: () => <s class="sibling-wait">{'wait'}</s>,
		}}
	/>
}

const watcher_broken = ref(false);

function throw_at_once() {
	watch(
		watcher_broken,
		(broken) => {
			if (broken) throw new Error('watcher');
		},
		{ immediate: true },
	);
}

// A @try inside an authored Suspense whose body's own watcher throws as the
// body first renders, around a component that never loads.
function RenderThrowTry() @{
	const Never = defineVaporAsyncComponent(() => new Promise<any>(() => {}));
	@try {
		throw_at_once();
		<Never />
	} @catch (err) {
		<b class="render-caught">{String(err)}</b>
	}
}

function RenderThrowApp() @{
	@try {
		<Suspense
			v-slots={{
				default: () => <RenderThrowTry />,
				fallback: () => <i class="render-loading">{'loading'}</i>,
			}}
		/>
	} @catch (err) {
		<b class="render-outer">{String(err)}</b>
	}
}

// As `RenderThrowApp`, with no @try around the Suspense.
function RenderThrowBare() @{
	<Suspense
		v-slots={{
			default: () => <RenderThrowTry />,
			fallback: () => <i class="render-loading">{'loading'}</i>,
		}}
	/>
}

const sibling_shown = ref(true);

// As `SiblingExpression`, where an @if around the inner @try can remove it.
function SiblingRemovable() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				@if (sibling_shown.value) {
					<div class="inner">
						@try {
							<p class="sibling-text">{String(nine_check(sibling_n.value))}</p>
						} @catch (err) {
							<b class="inner-caught">{(err as Error).message}</b>
						}
					</div>
				}
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

function label_or_throw(value: number): string {
	if (value >= 8) throw new Error('at ' + value);
	return String(value);
}

// As `SiblingExpression`, throwing a different error for each value from 8.
function SiblingLatest() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<div class="inner">
					@try {
						<p class="sibling-text">{label_or_throw(sibling_n.value)}</p>
					} @catch (err) {
						<b class="inner-caught">{(err as Error).message}</b>
					}
				</div>
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

function InnerDone() @{
	<i class="inner-done">{'inner'}</i>
}

const held_broken = ref(false);
const held_shown = ref(false);
let held_finish: (component: unknown) => void = () => {};
let held_reset: () => void = () => {};

function held_label(): string {
	if (held_broken.value) throw new Error('held');
	return 'ok';
}

function HeldTry() @{
	@try {
		<p class="held-body">{held_label()}</p>
	} @catch (err) {
		<b class="held-caught">{String(err)}</b>
	}
}

// Beside an async component, with a @catch that hands out its `reset`.
function HeldBesideAsync() @{
	const AsyncSibling = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (held_finish = resolve)),
	);
	<>
		<AsyncSibling />
		@try {
			<p class="held-body">{held_label()}</p>
		} @catch (err, reset) {
			held_reset = reset;
			<b class="held-caught">{String(err)}</b>
		}
	</>
}

const outer_broken = ref(false);
let outer_finish: (component: unknown) => void = () => {};

function outer_label(): string {
	if (outer_broken.value) throw new Error('outer');
	return 'ok';
}

function OuterThrower() @{
	<p class="outer-body">{outer_label()}</p>
}

// A @try around the held one, whose own swap for a later error removes it.
function HeldInsideOuter() @{
	const AsyncSibling = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (outer_finish = resolve)),
	);
	@try {
		<>
			<AsyncSibling />
			<OuterThrower />
			<HeldTry />
		</>
	} @catch (err) {
		<b class="outer-caught">{(err as Error).message}</b>
	}
}

function HeldInsideOuterApp() @{
	<Suspense
		v-slots={{
			default: () => <HeldInsideOuter />,
			fallback: () => <i class="outer-loading">{'loading'}</i>,
		}}
	/>
}

const Never = defineComponent({
	async setup() {
		await new Promise(() => {});
		return () => null;
	},
});

const inner_shown = ref(true);

// A @try whose body's own statement reads `inner_shown`, so it renders its
// body again when that changes, and drops the @try holding the error.
function OuterUpdating() @{
	@try {
		const shown = inner_shown.value;
		<div class="outer-body">
			@if (shown) {
				<HeldTry />
			} @else {
				<p class="inner-gone">{'gone'}</p>
			}
		</div>
	} @catch (err) {
		<b class="outer-caught">{String(err)}</b>
	}
}

const outer_failed = ref(true);
let outer_reset: () => void = () => {};

function outer_first(): string {
	if (outer_failed.value) throw new Error('first');
	return 'ok';
}

// A @try whose @catch holds the @try holding the error; its reset drops it.
function OuterResetting() @{
	@try {
		<p class="outer-ok">{outer_first()}</p>
	} @catch (_err, reset) {
		outer_reset = reset;
		<div class="outer-fallback">
			<HeldTry />
		</div>
	}
}

function UpdatingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<OuterUpdating />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

function ResettingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<OuterResetting />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const outer_step = ref(1);

function newer_label(step: number): string {
	if (step === 2) throw new Error('newer');
	return 'step ' + step;
}

// A @try whose body's own statement reads `outer_step`, so it renders its body
// again, dropping the @try holding the error, and throws a newer error there.
function OuterThrowing() @{
	@try {
		const label = newer_label(outer_step.value);
		<div class="outer-body">
			<span>{label}</span>
			<HeldTry />
		</div>
	} @catch (err) {
		<b class="outer-caught">{String(err)}</b>
	}
}

function ThrowingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<OuterThrowing />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const twin_failed = ref(false);
let twin_reset: () => void = () => {};
let twin_finish: (component: unknown) => void = () => {};

function twin_body(): string {
	if (twin_failed.value) throw new Error('body');
	return 'body ok';
}

// In a @catch: a Suspense that never resolves around the @try holding the
// error.
function HeldInCatch() @{
	<Suspense
		v-slots={{
			default: () => (
				<>
					<Never />
					<HeldTry />
				</>
			),
			fallback: () => <i class="twin-catch-loading">{'loading'}</i>,
		}}
	/>
}

// A @try with @pending: the boundary inside its Suspense shows the @catch for
// an error of the resolved body, and its reset drops the held @try.
function TwinResetting() @{
	const AsyncBody = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (twin_finish = resolve)),
	);
	@try {
		<>
			<AsyncBody />
			<p class="twin-body">{twin_body()}</p>
		</>
	} @pending {
		<s class="twin-wait">{'wait'}</s>
	} @catch (err, reset) {
		twin_reset = reset;
		<div class="twin-caught">
			{(err as Error).message}
			<HeldInCatch />
		</div>
	}
}

function TwinResettingApp() @{
	@try {
		<TwinResetting />
	} @catch (err) {
		<b class="twin-outer">{String(err)}</b>
	}
}

const ping = ref(0);
let relay_armed = false;

// Its watcher throws an error that has nothing to do with the held one.
function UnrelatedBody() @{
	watch(
		ping,
		() => {
			throw new Error('unrelated');
		},
		{ flush: 'sync' },
	);
	<p class="outer-ok">{outer_first()}</p>
}

// A user error hook that, armed, sets off `UnrelatedBody`'s watcher when it
// sees the held error.
function Relay() @{
	onErrorCaptured((error) => {
		if (relay_armed && (error as Error).message === 'held') {
			relay_armed = false;
			ping.value++;
		}
	});
	<HeldTry />
}

function OuterRelay() @{
	@try {
		<UnrelatedBody />
	} @catch (err, reset) {
		outer_reset = reset;
		<div class="outer-fallback">
			<b class="outer-err">{String(err)}</b>
			<Relay />
		</div>
	}
}

function RelayApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<OuterRelay />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

let release_later: () => void = () => {};

function Later() @{
	watch(
		ref(0),
		async () => {
			await new Promise<void>((resolve) => (release_later = resolve));
			throw new Error('third');
		},
		{ immediate: true },
	);
	<i />
}

// Its first render throws while the Suspense waits, so it keeps that body,
// with the @try that holds the error, until it renders again.
function Mixed() @{
	@try {
		<div>
			<HeldTry />
			<Later />
			<p>{outer_first()}</p>
		</div>
	} @catch (err) {
		<b class="outer-caught">{String(err)}</b>
	}
}

function MixedApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<Mixed />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

// An @if inside its @catch can remove the @try holding the error.
function OuterResettingIf() @{
	@try {
		<p class="outer-ok">{outer_first()}</p>
	} @catch (_err, reset) {
		outer_reset = reset;
		<div class="outer-fallback">
			@if (inner_shown.value) {
				<HeldTry />
			}
		</div>
	}
}

function ResettingIfApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<OuterResettingIf />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

let other_app: { unmount(): void } | null = null;

function Cleanup() @{
	onBeforeUnmount(() => other_app?.unmount());
	<i />
}

// Its @catch swap unmounts `Cleanup`, which unmounts another app.
function OtherAppTry() @{
	@try {
		<>
			<Cleanup />
			<OuterThrower />
		</>
	} @catch (err) {
		<b class="outer-caught">{(err as Error).message}</b>
	}
}

function HeldPendingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<HeldTry />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const k_x = ref(false);
const k_y = ref(false);
let k_finish: (component: unknown) => void = () => {};

function k_xval(): string {
	if (k_x.value) throw new Error('X');
	return 'x-ok';
}

function k_yval(): string {
	if (k_y.value) throw new Error('Y');
	return 'y-ok';
}

function KThrower() @{
	<p class="k-x">{k_xval()}</p>
}

// Its swap for `X` waits for `KAsync`; meanwhile the inner @try holds `Y`.
function KOuter() @{
	const KAsync = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (k_finish = resolve)),
	);
	@try {
		<>
			<KAsync />
			<KThrower />
			<div class="inner">
				@try {
					<p class="k-y">{k_yval()}</p>
				} @catch (err) {
					<b class="k-inner-caught">{(err as Error).message}</b>
				}
			</div>
		</>
	} @catch (err) {
		<b class="k-outer-caught">{(err as Error).message}</b>
	}
}

function KApp() @{
	<Suspense
		v-slots={{
			default: () => <KOuter />,
			fallback: () => <i class="k-loading">{'loading'}</i>,
		}}
	/>
}

const retry_failed = ref(false);
let retry_started = false;

function retry_label(): string {
	if (retry_failed.value) throw new Error('later');
	return 'ok';
}

function RetryThrower() @{
	<p class="retry-body">{retry_label()}</p>
}

// A @catch that resets at once, once.
function RetryAtOnce(props: { reset: () => void }) @{
	if (!retry_started) {
		retry_started = true;
		setTimeout(() => {
			retry_failed.value = false;
			retry_step.value = 1;
			props.reset();
		}, 0);
	}
	<i class="retrying">{'retrying'}</i>
}

// A @try that swaps in its @catch for a later error, which removes the @try
// holding the error, and retries before that error is passed on.
function RetryingOuter() @{
	@try {
		<div class="retry-outer">
			<RetryThrower />
			<HeldTry />
		</div>
	} @catch (err, reset) {
		<b class="retry-caught">
			{(err as Error).message}
			<RetryAtOnce reset={reset} />
		</b>
	}
}

function RetryingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<RetryingOuter />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const retry_step = ref(1);

function retry_step_label(step: number): string {
	if (step === 2) throw new Error('newer');
	return 'step ' + step;
}

// As `RetryingOuter`, where the later error comes from rendering the body
// again (a body statement reads `retry_step`).
function RetryingThrowingOuter() @{
	@try {
		const text = retry_step_label(retry_step.value);
		<div class="retry-outer">
			<span class="retry-step">{text}</span>
			<HeldTry />
		</div>
	} @catch (err, reset) {
		<b class="retry-caught">
			{(err as Error).message}
			<RetryAtOnce reset={reset} />
		</b>
	}
}

function RetryingThrowingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<RetryingThrowingOuter />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

// A @try inside a @try inside a pending Suspense, which an @if in a third
// @try removes.
const gone_shown = ref(true);
const NeverVapor = defineVaporAsyncComponent(() => new Promise<any>(() => {}));

function GoneParent() @{
	@try {
		<div class="gone-parent">
			<NeverVapor />
			<HeldTry />
		</div>
	} @catch (err) {
		<b class="gone-parent-caught">{(err as Error).message}</b>
	}
}

function GoneGrand() @{
	@try {
		<div class="gone-grand">
			@if (gone_shown.value) {
				<Suspense
					v-slots={{
						default: () => <GoneParent />,
						fallback: () => <i class="gone-wait">{'wait'}</i>,
					}}
				/>
			} @else {
				<p class="gone-else">{'gone'}</p>
			}
		</div>
	} @catch (err) {
		<b class="gone-grand-caught">{(err as Error).message}</b>
	}
}

const held_message = ref('');
let message_reset: () => void = () => {};

function message_label(): string {
	if (held_message.value) throw new Error(held_message.value);
	return 'ok';
}

// Throws the message it is given, and hands out its `reset`.
function MessageApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				@try {
					<p class="message-body">{message_label()}</p>
				} @catch (err, reset) {
					message_reset = reset;
					<b class="message-caught">{(err as Error).message}</b>
				}
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const kept_page = ref(true);
let page_finish: ((component: unknown) => void) | null = null;

// A page whose Suspense waits for an async component, for good unless
// `page_finish` is set up first.
function KeptPage() @{
	const Async =
		page_finish === null
			? NeverVapor
			: defineVaporAsyncComponent(() => new Promise<any>((resolve) => (page_finish = resolve)));
	<div>
		@try {
			<section>
				<Async />
				<HeldTry />
			</section>
		} @pending {
			<s class="page-wait">{'wait'}</s>
		}
	</div>
}

function OtherPage() @{
	<p class="other-page">{'other'}</p>
}

const KeptRoot = defineComponent({
	setup() {
		return () =>
			h(KeepAlive, null, {
				default: () =>
					kept_page.value
						? h(KeptPage as never, { key: 'page' })
						: h(OtherPage as never, { key: 'other' }),
			});
	},
});

// A page whose @try holds the held one, for Vue's default `Suspense`, which
// keeps the old page on screen while a new one loads.
function OldPage() @{
	@try {
		<div class="old-body">
			<HeldTry />
		</div>
	} @catch (err) {
		<b class="old-caught">{String(err)}</b>
	}
}

const page_key = ref('old');
let new_page_finish: () => void = () => {};
const NewPage = defineComponent({
	async setup() {
		await new Promise<void>((resolve) => (new_page_finish = resolve));
		return () => h('p', { class: 'new-page' }, 'new');
	},
});
const PageSwitch = defineComponent({
	setup() {
		return () =>
			h(Suspense, null, {
				default: () =>
					page_key.value === 'old'
						? h(OldPage as never, { key: 'old' })
						: h(NewPage, { key: 'new' }),
				fallback: () => h('i', 'loading'),
			});
	},
});

const nested_inner = ref(true);
let nested_finish: () => void = () => {};
let nested_outer: { suspense?: { effects: Array<{ name?: string }> } } | null = null;

const NestedLoading = defineComponent({
	async setup() {
		await new Promise<void>((resolve) => (nested_finish = resolve));
		return () => h('u', 'loaded');
	},
});

// A suspensible Suspense holding the @try, inside a Suspense that waits for
// good.
const NestedRoot = defineComponent({
	setup() {
		return () =>
			(nested_outer = h(Suspense, null, {
				default: () =>
					h('div', [
						h(Never),
						nested_inner.value
							? h(
									Suspense,
									{ suspensible: true },
									{
										default: () => h('div', [h(NestedLoading), h(HeldTry as never)]),
										fallback: () => h('i', 'inner loading'),
									},
								)
							: null,
					]),
				fallback: () => h('i', 'outer loading'),
			}));
	},
});

let release_newer: () => void = () => {};
let removing_reset: () => void = () => {};

// Throws `newer` from an async watcher once released.
const NewerLater = defineComponent({
	setup() {
		watch(
			ref(0),
			async () => {
				await new Promise<void>((resolve) => (release_newer = resolve));
				throw new Error('newer');
			},
			{ immediate: true },
		);
		return () => h('i', { class: 'newer-later' }, 'later');
	},
});

// A @try around the held one and a component that throws a later error.
function RemovingOuter() @{
	@try {
		<div class="removing-body">
			@if (inner_shown.value) {
				<HeldTry />
			}
			<NewerLater />
		</div>
	} @catch (err, reset) {
		removing_reset = reset;
		<b class="removing-caught">{(err as Error).message}</b>
	}
}

function RemovingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<RemovingOuter />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const k_shown = ref(true);

// As `KOuter`, with an @if that can remove the inner @try.
function KOuterIf() @{
	const KAsync = defineVaporAsyncComponent(
		() => new Promise<any>((resolve) => (k_finish = resolve)),
	);
	@try {
		<>
			<KAsync />
			<KThrower />
			@if (k_shown.value) {
				<div class="inner">
					@try {
						<p class="k-y">{k_yval()}</p>
					} @catch (err) {
						<b class="k-inner-caught">{(err as Error).message}</b>
					}
				</div>
			}
		</>
	} @catch (err) {
		<b class="k-outer-caught">{(err as Error).message}</b>
	}
}

function KIfApp() @{
	<Suspense
		v-slots={{
			default: () => <KOuterIf />,
			fallback: () => <i class="k-loading">{'loading'}</i>,
		}}
	/>
}

// As `Relay`, with an @if that can remove the held @try.
function RelayIf() @{
	onErrorCaptured((error) => {
		if (relay_armed && (error as Error).message === 'held') {
			relay_armed = false;
			ping.value++;
		}
	});
	<div>
		@if (inner_shown.value) {
			<HeldTry />
		}
	</div>
}

// The held error's hook sets off a watcher of the body of the @try that
// takes it.
function RelayTaking() @{
	@try {
		<div>
			<UnrelatedBody />
			<RelayIf />
		</div>
	} @catch (err) {
		<b class="relay-caught">{String(err)}</b>
	}
}

function RelayTakingApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				<RelayTaking />
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

const seed_broken = ref(false);
const twin_records: string[] = [];
let twin_saved_reset: () => void = () => {};
let twin_seed_finish: (component: unknown) => void = () => {};
const twin_seed_loaded = new Promise<any>((resolve) => (twin_seed_finish = resolve));
const TwinSeedAsync = defineVaporAsyncComponent(() => twin_seed_loaded);

function seed_label(): string {
	if (seed_broken.value) throw new Error('seed');
	return 'seed ok';
}

function SeedThrower() @{
	<i class="seed-body">{seed_label()}</i>
}

function record_twin(err: unknown, reset: () => void): string {
	twin_records.push((err as Error).message);
	twin_saved_reset = reset;
	return (err as Error).message;
}

// A @try with @pending whose @catch hands out its `reset`, around the held
// @try.
function TwinRecording() @{
	<div>
		@try {
			<section>
				<TwinSeedAsync />
				<SeedThrower />
				<HeldTry />
			</section>
		} @pending {
			<s class="twin-wait">{'wait'}</s>
		} @catch (err, reset) {
			<b class="twin-recorded">{record_twin(err, reset)}</b>
		}
	</div>
}

const other_broken = ref(false);

function other_label(): string {
	if (other_broken.value) throw new Error('other');
	return 'ok';
}

function OtherThrower() @{
	<i class="other-body">{other_label()}</i>
}

// The held @try, with a component in its body that throws later.
function HeldWithOtherApp() @{
	const AsyncSibling = defineVaporAsyncComponent(load_sibling);
	<div>
		@try {
			<section>
				<AsyncSibling />
				@try {
					<div>
						<p class="held-body">{held_label()}</p>
						<OtherThrower />
					</div>
				} @catch (err) {
					<b class="held-caught">{String(err)}</b>
				}
			</section>
		} @pending {
			<s class="sibling-wait">{'wait'}</s>
		}
	</div>
}

describe('tsrx-vue a @try whose own inline code throws while an outer @pending waits', () => {
	async function settle() {
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
	}

	function mount_sibling(component: unknown) {
		const handled: string[] = [];
		const app = createVaporApp(component as never);
		app.use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		return { app, handled };
	}

	it.each([
		['a component', SiblingComponent],
		['a component in an element', SiblingElement],
		['an expression in an element', SiblingExpression],
	])('shows its @catch once the Suspense resolves, for %s', async (_name, App) => {
		sibling_n.value = 1;
		const { app, handled } = mount_sibling(App);
		await flush();
		expect(container.querySelector('.sibling-wait')?.textContent).toBe('wait');
		sibling_n.value = 2;
		await flush();
		sibling_n.value = 9;
		await flush();
		expect(handled).toEqual([]);
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.sibling-done')?.textContent).toBe('done');
		expect(container.querySelector('.inner-caught')?.textContent).toBe('nine');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// It holds one error: the later ones go on as they went before. With
	// nothing pending, the first would have shown the @catch, and the later
	// ones never come.
	it('shows the first of the errors its own inline code threw while the Suspense waited', async () => {
		sibling_n.value = 1;
		const { app, handled } = mount_sibling(SiblingLatest);
		await flush();
		for (const value of [8, 9, 10]) {
			sibling_n.value = value;
			await flush();
		}
		expect(handled).toEqual(['Error: at 9', 'Error: at 10']);
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.inner-caught')?.textContent).toBe('at 8');
		expect(handled).toEqual(['Error: at 9', 'Error: at 10']);
		app.unmount();
	});

	// The error comes while the @try renders: it shows the @catch then, as
	// before, rather than waiting for a Suspense that waits for the body.
	it('shows its @catch at once for its own error while it renders', async () => {
		watcher_broken.value = true;
		const { app, handled } = mount_sibling(RenderThrowApp);
		await settle();
		expect(container.querySelector('.render-caught')?.textContent).toBe('Error: watcher');
		expect(container.querySelector('.render-loading')).toBeNull();
		expect(handled).toEqual([]);
		watcher_broken.value = false;
		app.unmount();
	});

	it('shows its @catch at once for its own error while it renders, with no @try around the Suspense', async () => {
		watcher_broken.value = true;
		const { app, handled } = mount_sibling(RenderThrowBare);
		await settle();
		expect(container.querySelector('.render-caught')?.textContent).toBe('Error: watcher');
		expect(container.querySelector('.render-loading')).toBeNull();
		expect(handled).toEqual([]);
		watcher_broken.value = false;
		app.unmount();
	});

	// It went on at once before: it still reaches someone.
	it('passes its own inline error on if it goes away before the Suspense resolves', async () => {
		sibling_n.value = 1;
		sibling_shown.value = true;
		const { app, handled } = mount_sibling(SiblingRemovable);
		await flush();
		sibling_n.value = 9;
		await flush();
		expect(handled).toEqual([]);
		sibling_shown.value = false;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.sibling-done')?.textContent).toBe('done');
		expect(container.querySelector('.inner-caught')).toBeNull();
		expect(handled).toEqual(['Error: nine']);
		app.unmount();
	});

	// It went on to the @try around it before: it still does.
	it('passes its held error on when a @try around it renders its body again without it', async () => {
		held_broken.value = false;
		inner_shown.value = true;
		const { app, handled } = mount_sibling(UpdatingApp);
		await flush();
		held_broken.value = true;
		await flush();
		inner_shown.value = false;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.outer-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		inner_shown.value = true;
		app.unmount();
	});

	// It went on past the @catch that held it before: it still does.
	it('passes its held error on when the @try around it resets and drops its @catch', async () => {
		held_broken.value = false;
		outer_failed.value = true;
		const { app, handled } = mount_sibling(ResettingApp);
		await flush();
		held_broken.value = true;
		await flush();
		outer_failed.value = false;
		outer_reset();
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.outer-ok')?.textContent).toBe('ok');
		expect(handled).toEqual(['Error: held']);
		held_broken.value = false;
		app.unmount();
	});

	// That @try's swap doesn't wait: it shows the held error at once, as
	// before, and its body doesn't render again.
	it('leaves its error to a @try around it that shows it at once, before that body renders again and throws', async () => {
		held_broken.value = false;
		outer_step.value = 1;
		const { app, handled } = mount_sibling(ThrowingApp);
		await flush();
		held_broken.value = true;
		await flush();
		outer_step.value = 2;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.outer-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		outer_step.value = 1;
		app.unmount();
	});

	// A route switch: the old page's @try around the held one swaps at once,
	// so it shows the error then, as before, and it stays until the new page
	// shows.
	it('leaves its error to a @try around it that shows it at once, while Vue’s Suspense keeps the old page', async () => {
		held_broken.value = false;
		page_key.value = 'old';
		const handled: string[] = [];
		const app = createApp(PageSwitch).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		page_key.value = 'new';
		await flush();
		held_broken.value = true;
		await flush();
		expect(container.querySelector('.old-caught')?.textContent).toBe('Error: held');
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.old-caught')?.textContent).toBe('Error: held');
		new_page_finish();
		await settle();
		expect(container.querySelector('.new-page')?.textContent).toBe('new');
		expect(handled).toEqual([]);
		held_broken.value = false;
		page_key.value = 'old';
		app.unmount();
	});

	// An error from the @catch of a @try with @pending went past both of its
	// boundaries before: it still does.
	it.each([
		['to the app handler', TwinResetting],
		['to the @try around it', TwinResettingApp],
	])(
		'passes its held error past a @try with @pending whose @catch it was in, after a reset, %s',
		async (name, App) => {
			twin_failed.value = false;
			held_broken.value = false;
			const { app, handled } = mount_sibling(App);
			await flush();
			twin_finish(SiblingDone);
			await settle();
			twin_failed.value = true;
			await flush();
			expect(container.querySelector('.twin-caught')).not.toBeNull();
			held_broken.value = true;
			await flush();
			twin_failed.value = false;
			twin_reset();
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 70));
			await flush();
			expect(container.querySelector('.twin-caught')).toBeNull();
			if (name === 'to the app handler') {
				expect(container.querySelector('.twin-body')?.textContent).toBe('body ok');
				expect(handled).toEqual(['Error: held']);
			} else {
				expect(container.querySelector('.twin-outer')?.textContent).toBe('Error: held');
				expect(handled).toEqual([]);
			}
			held_broken.value = false;
			app.unmount();
		},
	);

	// The hooks on the way see it as it comes, as they did: one armed later
	// doesn't see it as it goes past the @catch it was in.
	it('has the hooks on the way see its held error as it comes, not as it goes on', async () => {
		held_broken.value = false;
		outer_failed.value = true;
		relay_armed = false;
		const { app, handled } = mount_sibling(RelayApp);
		await flush();
		held_broken.value = true;
		await flush();
		outer_failed.value = false;
		relay_armed = true;
		outer_reset();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.outer-err')).toBeNull();
		expect(container.querySelector('.outer-ok')?.textContent).toBe('ok');
		expect(relay_armed).toBe(true);
		expect(handled).toEqual(['Error: held']);
		held_broken.value = false;
		relay_armed = false;
		app.unmount();
	});

	// It came from the body the @try around it kept as its first render threw:
	// that @try took it, then a later one.
	it('drops its held error when the @try around it drops the body it kept for a later error', async () => {
		held_broken.value = false;
		outer_failed.value = true;
		const { app, handled } = mount_sibling(MixedApp);
		await flush();
		held_broken.value = true;
		await flush();
		release_later();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.outer-caught')?.textContent).toBe('Error: third');
		expect(handled).toEqual([]);
		held_broken.value = false;
		outer_failed.value = false;
		app.unmount();
	});

	// It went past the @catch it was in when it was thrown, though an @if
	// removed it before that @try reset.
	it('passes its held error past the @catch it was in, after an @if removed it and the @try reset', async () => {
		held_broken.value = false;
		outer_failed.value = true;
		inner_shown.value = true;
		const { app, handled } = mount_sibling(ResettingIfApp);
		await flush();
		held_broken.value = true;
		await flush();
		inner_shown.value = false;
		await flush();
		outer_failed.value = false;
		outer_reset();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.outer-ok')?.textContent).toBe('ok');
		expect(handled).toEqual(['Error: held']);
		held_broken.value = false;
		inner_shown.value = true;
		app.unmount();
	});

	// It went past the @catch it was in when it was thrown, though that @try
	// now shows its @catch again, for the error its reset threw.
	it('passes its held error past the @catch it was in when a reset shows that @catch again', async () => {
		held_broken.value = false;
		outer_failed.value = true;
		const { app, handled } = mount_sibling(ResettingApp);
		await flush();
		held_broken.value = true;
		await flush();
		outer_reset();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.outer-fallback')).not.toBeNull();
		expect(handled).toEqual(['Error: held']);
		held_broken.value = false;
		outer_failed.value = false;
		app.unmount();
	});

	// A @catch swap in another app that unmounts this one doesn't count.
	it('passes its held error on when another app’s @try unmounts its app', async () => {
		held_broken.value = false;
		outer_broken.value = false;
		const other = mount_sibling(HeldPendingApp);
		other_app = other.app;
		await flush();
		held_broken.value = true;
		await flush();
		const host = document.createElement('div');
		document.body.append(host);
		const app = createVaporApp(OtherAppTry);
		app.use(vaporInteropPlugin);
		app.mount(host);
		await flush();
		outer_broken.value = true;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(host.querySelector('.outer-caught')?.textContent).toBe('outer');
		expect(other.handled).toEqual(['Error: held']);
		held_broken.value = false;
		outer_broken.value = false;
		other_app = null;
		app.unmount();
		host.remove();
	});

	// The held error came after the one the @try around it waited to show:
	// that @try shows it, the latest.
	it('passes its held error to a @try around it whose swap for an earlier error waited', async () => {
		k_x.value = false;
		k_y.value = false;
		const { app, handled } = mount_sibling(KApp);
		await flush();
		k_x.value = true;
		await flush();
		k_y.value = true;
		await flush();
		k_finish(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 120));
		await flush();
		expect(container.querySelector('.k-outer-caught')?.textContent).toBe('Y');
		expect(handled).toEqual([]);
		k_x.value = false;
		k_y.value = false;
		app.unmount();
	});

	// The later error the @try around it shows stays.
	// The later error counts though the @try around it reset since.
	it('drops its held error when a @try around it removes it for a later error and resets at once', async () => {
		held_broken.value = false;
		retry_failed.value = false;
		retry_started = false;
		const { app, handled } = mount_sibling(RetryingApp);
		await flush();
		held_broken.value = true;
		await flush();
		retry_failed.value = true;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.retry-caught')).toBeNull();
		expect(container.querySelector('.retry-body')?.textContent).toBe('ok');
		expect(container.querySelector('.held-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		app.unmount();
	});

	it('drops its held error when a @try around it renders its body again, throws a later error and resets at once', async () => {
		held_broken.value = false;
		retry_step.value = 1;
		retry_started = false;
		const { app, handled } = mount_sibling(RetryingThrowingApp);
		await flush();
		held_broken.value = true;
		await flush();
		retry_step.value = 2;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.retry-caught')).toBeNull();
		expect(container.querySelector('.retry-step')?.textContent).toBe('step 1');
		expect(container.querySelector('.held-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		app.unmount();
	});

	it('drops its held error when a @try around it removes it for a later error', async () => {
		held_broken.value = false;
		outer_broken.value = false;
		const { app, handled } = mount_sibling(HeldInsideOuterApp);
		await flush();
		held_broken.value = true;
		await flush();
		outer_broken.value = true;
		await flush();
		outer_finish(InnerDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.outer-caught')?.textContent).toBe('outer');
		expect(handled).toEqual([]);
		held_broken.value = false;
		outer_broken.value = false;
		app.unmount();
	});

	// A Suspense that stays pending keeps nothing of a @try that went away.
	it('lets go of a @try that went away while its Suspense stays pending', async () => {
		held_broken.value = false;
		held_shown.value = false;
		let suspense_vnode: { suspense?: { effects: unknown[] } } | null = null;
		const Root = defineComponent({
			setup() {
				return () =>
					(suspense_vnode = h(Suspense, null, {
						default: () => h('div', [h(Never), held_shown.value ? h(HeldTry as never) : null]),
						fallback: () => h('i', 'loading'),
					}));
			},
		});
		const handled: string[] = [];
		const app = createApp(Root).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		for (let i = 0; i < 3; i++) {
			held_broken.value = false;
			held_shown.value = true;
			await flush();
			held_broken.value = true;
			await flush();
			held_shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 70));
			await flush();
		}
		expect(suspense_vnode!.suspense!.effects).toEqual([]);
		expect(handled).toEqual(['Error: held', 'Error: held', 'Error: held']);
		held_broken.value = false;
		app.unmount();
	});

	// The check that took the first error ends: it doesn't also wait for the
	// next one.
	it('keeps one check for an error held after an earlier one was taken', async () => {
		held_broken.value = false;
		vi.useFakeTimers();
		const counts: number[] = [];
		let app: ReturnType<typeof createApp> | undefined;
		try {
			const key = ref('old');
			const Root = defineComponent({
				setup() {
					return () =>
						h(
							Suspense,
							{ timeout: -1 },
							{
								default: () =>
									key.value === 'old'
										? h(HeldBesideAsync as never, { key: 'old' })
										: h(Never, { key: 'new' }),
								fallback: () => h('i', 'loading'),
							},
						);
				},
			});
			app = createApp(Root).use(vaporInteropPlugin);
			// With none, the error it holds as the app unmounts is thrown, as it
			// was as it came.
			app.config.errorHandler = () => {};
			app.mount(container);
			await flush();
			const before = vi.getTimerCount();
			held_broken.value = true;
			await flush();
			held_finish(InnerDone);
			await flush();
			await flush();
			expect(container.querySelector('.held-caught')?.textContent).toBe('Error: held');
			held_broken.value = false;
			held_reset();
			await flush();
			key.value = 'new';
			await flush();
			held_broken.value = true;
			await flush();
			for (let i = 0; i < 3; i++) {
				vi.advanceTimersByTime(50);
				await flush();
				counts.push(vi.getTimerCount() - before);
			}
		} finally {
			vi.useRealTimers();
		}
		expect(counts).toEqual([1, 1, 1]);
		held_broken.value = false;
		app?.unmount();
	});

	// Main gave the error to the @try around it, which went away with it.
	it('drops its held error with the @try that would have taken it, when both go', async () => {
		held_broken.value = false;
		gone_shown.value = true;
		const { app, handled } = mount_sibling(GoneGrand);
		await flush();
		held_broken.value = true;
		await flush();
		gone_shown.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.gone-else')?.textContent).toBe('gone');
		expect(container.querySelector('.gone-grand-caught')).toBeNull();
		expect(handled).toEqual([]);
		held_broken.value = false;
		gone_shown.value = true;
		app.unmount();
	});

	// Each still reaches the app handler: the later one as it comes, as before.
	it('passes on the error it held if it goes away first, after a later one went on', async () => {
		held_message.value = '';
		const { app, handled } = mount_sibling(MessageApp);
		await flush();
		held_message.value = 'one';
		await flush();
		held_message.value = 'two';
		await flush();
		expect(handled).toEqual(['Error: two']);
		app.unmount();
		await flush();
		expect(handled).toEqual(['Error: two', 'Error: one']);
		held_message.value = '';
	});

	it('passes its held error on if it resets before the Suspense resolves', async () => {
		held_message.value = 'first';
		const { app, handled } = mount_sibling(MessageApp);
		await flush();
		held_message.value = '';
		message_reset();
		await flush();
		held_message.value = 'held';
		await flush();
		held_message.value = '';
		message_reset();
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.message-body')?.textContent).toBe('ok');
		expect(handled).toEqual(['Error: held']);
		app.unmount();
	});

	it('passes its held error on if it shows another error first', async () => {
		held_broken.value = false;
		other_broken.value = false;
		const { app, handled } = mount_sibling(HeldWithOtherApp);
		await flush();
		held_broken.value = true;
		await flush();
		other_broken.value = true;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.held-caught')?.textContent).toBe('Error: other');
		expect(handled).toEqual(['Error: held']);
		held_broken.value = false;
		other_broken.value = false;
		app.unmount();
	});

	// A Suspense in a cached page can wait for as long as it stays cached.
	it('passes its held error on, and stops checking, once a KeepAlive puts it away', async () => {
		held_broken.value = false;
		kept_page.value = true;
		page_finish = null;
		const handled: string[] = [];
		const app = createApp(KeptRoot).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		held_broken.value = true;
		await flush();
		expect(handled).toEqual([]);
		kept_page.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(handled).toEqual(['Error: held']);
		const set_timeout = vi.spyOn(globalThis, 'setTimeout');
		await new Promise((resolve) => setTimeout(resolve, 200));
		const checks = set_timeout.mock.calls.filter((call) => call[1] === 50);
		set_timeout.mockRestore();
		expect(checks).toEqual([]);
		held_broken.value = false;
		app.unmount();
		kept_page.value = true;
	});

	// Back before the next check: it never left, as far as the @try can tell.
	it('shows its held error once its Suspense resolves, if a KeepAlive brings it back before the next check', async () => {
		held_broken.value = false;
		kept_page.value = true;
		page_finish = () => {};
		const handled: string[] = [];
		const app = createApp(KeptRoot).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		held_broken.value = true;
		await flush();
		kept_page.value = false;
		await flush();
		kept_page.value = true;
		await flush();
		page_finish(SiblingDone);
		await settle();
		expect(container.querySelector('.held-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		page_finish = null;
		app.unmount();
	});

	// Vue moves the effects of a suspensible Suspense that resolves into the
	// pending one around it.
	it('lets go of its check in the pending Suspense around the one that resolved', async () => {
		held_broken.value = false;
		nested_inner.value = true;
		const handled: string[] = [];
		const app = createApp(NestedRoot).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		held_broken.value = true;
		await flush();
		nested_finish();
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		const effects = nested_outer!.suspense!.effects;
		expect(effects.some((effect) => effect.name === 'settled')).toBe(false);
		nested_inner.value = false;
		await flush();
		expect(nested_outer!.suspense!.effects.some((effect) => effect.name === 'settled')).toBe(false);
		expect(handled).toEqual([]);
		held_broken.value = false;
		app.unmount();
		nested_inner.value = true;
	});

	// Main gave the error to the @try around it at once, which then showed the
	// later one.
	it('drops its held error when an @if removes it and a later error reaches the @try that would have taken it', async () => {
		held_broken.value = false;
		inner_shown.value = true;
		const { app, handled } = mount_sibling(RemovingApp);
		await flush();
		held_broken.value = true;
		await flush();
		inner_shown.value = false;
		await flush();
		release_newer();
		await settle();
		finish_sibling(SiblingDone);
		await settle();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(container.querySelector('.removing-caught')?.textContent).toBe('newer');
		expect(handled).toEqual([]);
		held_broken.value = false;
		inner_shown.value = true;
		app.unmount();
	});

	// That @catch shows it at once, as before; the reset then shows the body
	// again.
	it('leaves its error to the @try around it that shows it at once, which then resets', async () => {
		held_broken.value = false;
		seed_broken.value = false;
		twin_records.length = 0;
		const { app, handled } = mount_sibling(TwinRecording);
		await flush();
		seed_broken.value = true;
		await flush();
		expect(twin_records).toEqual(['seed']);
		seed_broken.value = false;
		twin_saved_reset();
		await flush();
		held_broken.value = true;
		await flush();
		held_broken.value = false;
		twin_saved_reset();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		twin_seed_finish(SiblingDone);
		await settle();
		expect(container.querySelector('.twin-recorded')).toBeNull();
		expect(container.querySelector('.held-body')?.textContent).toBe('ok');
		expect(twin_records).toEqual(['seed', 'held']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	// The @try around it shows the latest error, as it would have: one whose
	// swap still waits counts.
	it.each([
		['held first', 'X'],
		['held last', 'Y'],
	])(
		'gives the @try around it the latest error, when it goes away with its error %s',
		async (order, latest) => {
			k_x.value = false;
			k_y.value = false;
			k_shown.value = true;
			const { app, handled } = mount_sibling(KIfApp);
			await flush();
			for (const flag of order === 'held first' ? [k_y, k_x] : [k_x, k_y]) {
				flag.value = true;
				await flush();
			}
			k_shown.value = false;
			await flush();
			k_finish(SiblingDone);
			await settle();
			await new Promise((resolve) => setTimeout(resolve, 120));
			await flush();
			expect(container.querySelector('.k-outer-caught')?.textContent).toBe(latest);
			expect(handled).toEqual([]);
			k_x.value = false;
			k_y.value = false;
			k_shown.value = true;
			app.unmount();
		},
	);

	// On main the hook ran as the error came, so the error it set off reached
	// that @try first.
	it('gives the @try that takes its held error that error, over one a hook on the way sets off', async () => {
		held_broken.value = false;
		inner_shown.value = true;
		outer_failed.value = false;
		relay_armed = true;
		const { app, handled } = mount_sibling(RelayTakingApp);
		await flush();
		held_broken.value = true;
		await flush();
		inner_shown.value = false;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.relay-caught')?.textContent).toBe('Error: held');
		expect(handled).toEqual([]);
		held_broken.value = false;
		inner_shown.value = true;
		relay_armed = false;
		app.unmount();
	});

	// Swapping before the Suspense resolves would unmount the nested Suspense,
	// whose count the outer one would then wait for for good.
	it('waits for a nested suspensible Suspense in its body', async () => {
		sibling_n.value = 1;
		const { app, handled } = mount_sibling(OuterSuspense);
		await flush();
		expect(container.querySelector('.sibling-wait')?.textContent).toBe('wait');
		sibling_n.value = 9;
		await flush();
		finish_nested();
		await settle();
		expect(container.querySelector('.sibling-wait')).toBeNull();
		expect(container.querySelector('.inner-caught')?.textContent).toBe('nine');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// Swapping at once would unmount `Inner`, which the Suspense then waits for
	// for good.
	it('waits for an async component in an element of its body that the Suspense counts', async () => {
		sibling_n.value = 1;
		const { app, handled } = mount_sibling(SiblingCountedInElement);
		await flush();
		sibling_n.value = 9;
		await flush();
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.sibling-wait')?.textContent).toBe('wait');
		finish_inner(InnerDone);
		await settle();
		expect(container.querySelector('.sibling-done')?.textContent).toBe('done');
		expect(container.querySelector('.inner-caught')?.textContent).toBe('nine');
		expect(handled).toEqual([]);
		app.unmount();
	});
});

const vdom_broken = ref(false);
let vdom_disposals = 0;

// A VDOM component whose async setup waits on work that its disposal
// releases, and whose watcher throws.
const CancelledOnDispose = defineComponent({
	async setup() {
		watch(vdom_broken, () => {
			throw new Error('watcher failed');
		});
		let release: () => void = () => {};
		const work = new Promise<void>((resolve) => (release = resolve));
		onScopeDispose(() => {
			vdom_disposals++;
			release();
		});
		await work;
		return () => null;
	},
});

function VdomTry() @{
	@try {
		<CancelledOnDispose />
	} @catch (err) {
		<b class="vdom-caught">{String(err)}</b>
	}
}

function VdomPending() @{
	<Suspense
		v-slots={{
			default: () => <VdomTry />,
			fallback: () => <i class="vdom-loading">{'loading'}</i>,
		}}
	/>
}

const first_error = ref(false);
const newer_error = ref(false);
let finish_work: (value: unknown) => void = () => {};
let work: Promise<unknown> = Promise.resolve();

// A Vapor component with an async setup and a watcher that throws.
const LoadingWithWatcher = makeVaporComponent(() => {
	watch(
		first_error,
		() => {
			throw new Error('first async');
		},
		{ flush: 'sync' },
	);
	work = new Promise((resolve) => (finish_work = resolve));
	return work as never;
});

function throw_newer() {
	watch(
		newer_error,
		() => {
			throw new Error('newer error');
		},
		{ flush: 'sync' },
	);
}

function NewerLocal() @{
	@try {
		throw_newer();
		<LoadingWithWatcher />
	} @catch (err) {
		<b class="newer-caught">{String(err)}</b>
	}
}

function NewerApp() @{
	@try {
		throw new Error('outer');
		<p />
	} @catch (_err) {
		<Suspense
			v-slots={{
				default: () => <NewerLocal />,
				fallback: () => <i class="newer-loading">{'loading'}</i>,
			}}
		/>
	}
}

describe('tsrx-vue a @try whose body throws while its Suspense is pending, again', () => {
	async function settle() {
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
	}

	it('swaps at once for a loading VDOM component, which Vue counts down as it unmounts', async () => {
		vdom_broken.value = false;
		vdom_disposals = 0;
		const handled: string[] = [];
		const app = createVaporApp(VdomPending);
		app.use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		expect(container.querySelector('.vdom-loading')?.textContent).toBe('loading');
		vdom_broken.value = true;
		await settle();
		expect(container.querySelector('.vdom-caught')?.textContent).toBe('Error: watcher failed');
		expect(vdom_disposals).toBe(1);
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('shows a newer error over one that waited for a loading component', async () => {
		first_error.value = false;
		newer_error.value = false;
		const handled: string[] = [];
		const app = createVaporApp(NewerApp);
		app.use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
		await flush();
		expect(container.querySelector('.newer-loading')?.textContent).toBe('loading');
		work.then(() => queueMicrotask(() => (newer_error.value = true)));
		first_error.value = true;
		finish_work(document.createTextNode('loaded'));
		await settle();
		expect(container.querySelector('.newer-caught')?.textContent).toBe('Error: newer error');
		expect(handled).toEqual([]);
		app.unmount();
	});
});

// TsrxErrorBoundary used directly, so each case can set up what the
// boundary's own inline code does (Codex's fixtures for #1590).
describe('tsrx-vue a held @try error, delivered where it went before', () => {
	const vapor = Vue as unknown as {
		renderEffect: (fn: () => void) => void;
		createComponent: (component: unknown) => unknown;
		defineVaporComponent: (setup: () => unknown) => unknown;
	};
	const text = (tag: string, value: string) =>
		Object.assign(document.createElement(tag), { textContent: value });
	const caught = (name: string) => (error: unknown) =>
		text('b', `${name} ${(error as Error).message}`);
	const boundary = (
		content: () => unknown,
		fallback: (error: unknown) => unknown,
		fragment = false,
	) =>
		h((fragment ? TsrxFragmentErrorBoundary : TsrxErrorBoundary) as never, { content, fallback });
	const own = (broken: { value: boolean }, error: unknown) => () => {
		const p = text('p', 'body');
		vapor.renderEffect(() => {
			if (broken.value) throw error;
		});
		return p;
	};
	const pending = (child: unknown, Wait: unknown = Never) =>
		h(Suspense, null, {
			default: () => h('section', [h(Wait as never), child as never]),
			fallback: () => h('i', 'loading'),
		});

	function mount(Root: unknown) {
		const handled: string[] = [];
		const app = createApp(Root as never).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
		};
		app.mount(container);
		return { app, handled };
	}

	const html = () => container.innerHTML.replace(/<!--[^]*?-->/g, '');

	// Holding it doesn't cancel the swap for an earlier error that waits.
	it('keeps the swap for an earlier component error when it delivers a held one', async () => {
		const component_bad = ref(false);
		const own_bad = ref(false);
		const page = ref(true);
		let finish: (value: unknown) => void = () => {};
		const Load = vapor.defineVaporComponent(() => new Promise((resolve) => (finish = resolve)));
		const Child = defineComponent({
			setup() {
				watch(component_bad, () => {
					throw new Error('component');
				});
				return () => h('p', 'child');
			},
		});
		const Page = defineComponent({
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => {
								const p = text('p', 'own');
								vapor.renderEffect(() => {
									if (own_bad.value) throw new Error('own');
								});
								return [vapor.createComponent(Load), vapor.createComponent(Child), p];
							},
							caught('caught'),
							true,
						),
					fallback: () => h('i', 'loading'),
				}),
		});
		const Other = { render: () => h('u', 'other') };
		const Root = {
			setup: () => () =>
				h(KeepAlive, null, {
					default: () => (page.value ? h(Page, { key: 'page' }) : h(Other, { key: 'other' })),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		component_bad.value = true;
		await flush();
		own_bad.value = true;
		await flush();
		page.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(handled).toEqual(['own']);
		finish(text('u', 'loaded'));
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		page.value = true;
		await flush();
		expect(html()).toBe('<b>caught component</b>');
		expect(handled).toEqual(['own']);
		app.unmount();
	});

	// A teardown error, as `capture` lets it go on.
	it('lets a cleanup that throws as it swaps in its @catch go on', async () => {
		const broken = ref(false);
		let finish: () => void = () => {};
		const Wait = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish = resolve));
				return () => h('u', 'ready');
			},
		});
		const Child = defineComponent({
			setup() {
				watch(broken, () => {
					throw new Error('primary');
				});
				return () => h('p', 'body');
			},
		});
		const Root = {
			setup: () => () =>
				pending(
					boundary(() => {
						onScopeDispose(() => {
							throw new Error('cleanup');
						});
						return vapor.createComponent(Child);
					}, caught('caught')),
					Wait,
				),
		};
		const { app, handled } = mount(Root);
		await flush();
		broken.value = true;
		await flush();
		finish();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(html()).toBe('<section><u>ready</u><b>caught primary</b></section>');
		expect(handled).toEqual(['cleanup']);
		app.unmount();
	});

	it('leaves the same error thrown elsewhere as a hook on the way sees it to its own @try', async () => {
		const broken = ref(false);
		const shown = ref(true);
		const ping = ref(0);
		const shared = new Error('shared');
		let armed = true;
		const OtherTry = defineComponent({
			setup: () => () =>
				boundary(() => {
					watch(
						ping,
						() => {
							throw shared;
						},
						{ flush: 'sync' },
					);
					return text('p', 'other body');
				}, caught('other catch')),
		});
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					if (armed && error === shared) {
						armed = false;
						ping.value++;
					}
				});
				return () =>
					h('div', [
						h(OtherTry),
						pending(shown.value ? boundary(own(broken, shared), caught('inner')) : null),
					]);
			},
		};
		const { app, handled } = mount(Root);
		await flush();
		broken.value = true;
		await flush();
		shown.value = false;
		await flush();
		await flush();
		expect(html()).toBe('<div><b>other catch shared</b><i>loading</i></div>');
		expect(handled).toEqual(['shared']);
		app.unmount();
	});

	it('gives the @try that takes its held error that error, over one a hook on the way throws', async () => {
		const broken = ref(false);
		const shown = ref(true);
		const original = new Error('original');
		let armed = true;
		const Relay = defineComponent({
			setup() {
				onErrorCaptured((error) => {
					if (armed && error === original) {
						armed = false;
						throw new Error('nested');
					}
				});
				return () => pending(shown.value ? boundary(own(broken, original), caught('inner')) : null);
			},
		});
		const Root = {
			setup: () => () => boundary(() => vapor.createComponent(Relay), caught('outer')),
		};
		const { app, handled } = mount(Root);
		await flush();
		broken.value = true;
		await flush();
		shown.value = false;
		await flush();
		await flush();
		expect(html()).toBe('<b>outer original</b>');
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('passes the error hooks on the way the info string Vue gave it', async () => {
		const broken = ref(false);
		const shown = ref(true);
		const seen: string[] = [];
		const Root = {
			setup() {
				onErrorCaptured((_error, _source, info) => {
					seen.push(info);
					if (info === 'component update') return false;
				});
				return () =>
					pending(
						shown.value
							? boundary(() => {
									watch(broken, () => {
										throw new Error('watch failure');
									});
									return text('p', 'body');
								}, caught('inner'))
							: null,
					);
			},
		};
		const { app, handled } = mount(Root);
		await flush();
		broken.value = true;
		await flush();
		shown.value = false;
		await flush();
		await flush();
		expect(seen).toEqual(['watcher callback']);
		expect(handled).toEqual(['watch failure']);
		app.unmount();
	});
	// The hooks see the held error as it comes, so what they set off comes
	// before it; the second error goes on as it comes.
	it('gives the @try around it the latest of two errors, after one a hook set off for the first', async () => {
		const message = ref('');
		const shown = ref(true);
		const ping = ref(0);
		let armed = true;
		let finish: (value: unknown) => void = () => {};
		const Load = vapor.defineVaporComponent(() => new Promise((resolve) => (finish = resolve)));
		const Watcher = defineComponent({
			setup() {
				watch(
					ping,
					() => {
						throw new Error('nested');
					},
					{ flush: 'sync' },
				);
				return () => h('u', 'watcher');
			},
		});
		const Relay = defineComponent({
			setup() {
				onErrorCaptured((error) => {
					if (armed && (error as Error).message === 'A') {
						armed = false;
						ping.value++;
					}
				});
				return () =>
					shown.value
						? boundary(() => {
								watch(
									message,
									() => {
										if (message.value) throw new Error(message.value);
									},
									{ flush: 'sync' },
								);
								return text('p', 'body');
							}, caught('inner'))
						: null;
			},
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => [
								vapor.createComponent(Load),
								vapor.createComponent(Watcher),
								vapor.createComponent(Relay),
							],
							caught('outer'),
							true,
						),
					fallback: () => h('i', 'loading'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		message.value = 'A';
		await flush();
		message.value = 'B';
		await flush();
		shown.value = false;
		await flush();
		finish(text('u', 'ready'));
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(html()).toBe('<b>outer B</b>');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// A reset came after the first: it goes on then; the @try shows the second.
	it('passes on an error it held before it reset, and shows the one it held after', async () => {
		const message = ref('');
		let seed = true;
		let retry: () => void = () => {};
		let finish: () => void = () => {};
		const Wait = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish = resolve));
				return () => h('u', 'ready');
			},
		});
		const Root = {
			setup: () => () =>
				pending(
					boundary(
						() => {
							if (seed) throw new Error('seed');
							watch(
								message,
								() => {
									if (message.value) throw new Error(message.value);
								},
								{ flush: 'sync' },
							);
							return text('p', 'body');
						},
						(error: unknown, reset?: () => void) => {
							retry = reset!;
							return caught('inner')(error);
						},
					),
					Wait,
				),
		};
		const { app, handled } = mount(Root);
		await flush();
		seed = false;
		retry();
		await flush();
		message.value = 'E1';
		await flush();
		message.value = '';
		retry();
		await flush();
		expect(handled).toEqual(['E1']);
		message.value = 'E2';
		await flush();
		finish();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		expect(html()).toBe('<section><u>ready</u><b>inner E2</b></section>');
		expect(handled).toEqual(['E1']);
		app.unmount();
	});

	it('routes its held error past a @try that a hook on the way unmounts, as it comes', async () => {
		const broken = ref(false);
		const shown = ref(true);
		let app: ReturnType<typeof createApp> | null = null;
		const Relay = defineComponent({
			setup() {
				onErrorCaptured(() => {
					app?.unmount();
				});
				return () =>
					pending(shown.value ? boundary(own(broken, new Error('held')), caught('inner')) : null);
			},
		});
		const Root = {
			setup: () => () => boundary(() => vapor.createComponent(Relay), caught('outer')),
		};
		const mounted = mount(Root);
		app = mounted.app;
		await flush();
		broken.value = true;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(mounted.handled).toEqual(['held']);
	});

	it('keeps its held error stopped by a hook that stopped it as it came', async () => {
		const broken = ref(false);
		const shown = ref(true);
		const Relay = defineComponent({
			setup() {
				onErrorCaptured(() => {
					if (shown.value) return false;
				});
				return () =>
					pending(shown.value ? boundary(own(broken, new Error('held')), caught('inner')) : null);
			},
		});
		const Root = {
			setup: () => () => boundary(() => vapor.createComponent(Relay), caught('outer')),
		};
		const { app, handled } = mount(Root);
		await flush();
		broken.value = true;
		await flush();
		shown.value = false;
		await flush();
		await flush();
		expect(html()).toBe('<i>loading</i>');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// It holds A; B goes on as it comes, as before.
	it('delivers its held error after a later one went on, though the app handler throws for it', async () => {
		const a = ref(false);
		const b = ref(false);
		const shown = ref(true);
		const seen: string[] = [];
		const thrown: unknown[] = [];
		const Root = {
			setup: () => () =>
				pending(
					shown.value
						? boundary(() => {
								watch(
									a,
									() => {
										throw new Error('A');
									},
									{ flush: 'sync' },
								);
								watch(
									b,
									() => {
										throw new Error('B');
									},
									{ flush: 'sync' },
								);
								return text('p', 'body');
							}, caught('inner'))
						: null,
				),
		};
		const { app } = mount(Root);
		app.config.errorHandler = (error) => {
			seen.push((error as Error).message);
			if ((error as Error).message === 'A') throw new Error('handler failed');
		};
		const listener = (event: ErrorEvent) => {
			thrown.push(event.error);
			event.preventDefault();
		};
		const on_uncaught = (error: unknown) => thrown.push(error);
		window.addEventListener('error', listener);
		process.on('uncaughtException', on_uncaught);
		try {
			await flush();
			// On main, the handler's error escapes from where each error comes.
			for (const flag of [a, b]) {
				try {
					flag.value = true;
				} catch (error) {
					thrown.push(error);
				}
				await flush();
			}
			shown.value = false;
			await flush();
			await flush();
		} finally {
			window.removeEventListener('error', listener);
			process.off('uncaughtException', on_uncaught);
		}
		// What the handler throws goes on to Vue's handling, as from the job
		// the error came from.
		expect(seen).toEqual(['B', 'A', 'handler failed']);
		expect(thrown).toEqual([]);
		app.unmount();
	});

	// A Suspense that stays pending keeps nothing of a @try that went away.
	it('keeps nothing on the KeepAlive or the Suspense of a @try that went away', async () => {
		const broken = ref(false);
		const shown = ref(false);
		let page: { da?: unknown[] | null } | null = null;
		let suspense_vnode: { suspense?: { effects: unknown[] } } | null = null;
		const Page = defineComponent({
			setup() {
				page = getCurrentInstance() as never;
				return () =>
					(suspense_vnode = pending(
						shown.value ? boundary(own(broken, new Error('held')), caught('inner')) : null,
					) as never);
			},
		});
		const Root = { setup: () => () => h(KeepAlive, null, { default: () => h(Page) }) };
		const { app } = mount(Root);
		await flush();
		const lengths: number[][] = [];
		for (let i = 0; i < 3; i++) {
			broken.value = false;
			shown.value = true;
			await flush();
			broken.value = true;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 70));
			await flush();
			lengths.push([page!.da?.length ?? 0, suspense_vnode!.suspense!.effects.length]);
		}
		expect(lengths).toEqual([
			[0, 0],
			[0, 0],
			[0, 0],
		]);
		app.unmount();
	});
	// Vue reads the handler before the hooks run.
	it('gives its held error to the app handler there was as it came', async () => {
		const bad = ref(false);
		const shown = ref(true);
		let app: ReturnType<typeof createApp> | null = null;
		const Root = {
			setup() {
				onErrorCaptured(() => {
					app!.config.errorHandler = undefined;
				});
				return () =>
					pending(shown.value ? boundary(own(bad, new Error('A')), caught('inner')) : null);
			},
		};
		const mounted = mount(Root);
		app = mounted.app;
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			bad.value = true;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 70));
			await flush();
		} finally {
			logged.mockRestore();
			warned.mockRestore();
		}
		expect(mounted.handled).toEqual(['A']);
		app.unmount();
	});

	// An error the hooks set off, which the @try takes, came after the held one.
	it('passes on its held error when it takes one a hook on the way set off', async () => {
		const bad = ref(false);
		const ping = ref(0);
		const first = new Error('A');
		let finish: () => void = () => {};
		const Wait = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish = resolve));
				return () => h('u', 'ready');
			},
		});
		const Child = defineComponent({
			setup() {
				watch(
					ping,
					() => {
						throw new Error('B');
					},
					{ flush: 'sync' },
				);
				return () => h('p', 'child');
			},
		});
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					if (error === first) ping.value++;
				});
				return () =>
					pending(
						boundary(() => {
							vapor.renderEffect(() => {
								if (bad.value) throw first;
							});
							return vapor.createComponent(Child);
						}, caught('inner')),
						Wait,
					);
			},
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		finish();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(html()).toBe('<section><u>ready</u><b>inner B</b></section>');
		expect(handled).toEqual(['A']);
		app.unmount();
	});

	// What the handler throws escapes from where the error came, as it did,
	// and Vue hands it to the hooks and the handler there.
	it('runs a hook that throws, and an app handler that throws for that, as before', async () => {
		const bad = ref(false);
		const first = new Error('A');
		const second = new Error('B');
		const failure = new Error('handler failure');
		const seen: string[] = [];
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					seen.push((error as Error).message);
					if (error === first) throw second;
				});
				return () =>
					pending(
						boundary(() => {
							watch(bad, () => {
								throw first;
							});
							return text('p', 'body');
						}, caught('inner')),
					);
			},
		};
		const { app, handled } = mount(Root);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
			if (error === second) throw failure;
		};
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push(error);
		process.on('uncaughtException', on_uncaught);
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			try {
				bad.value = true;
			} catch (error) {
				thrown.push(error);
			}
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			logged.mockRestore();
			warned.mockRestore();
		}
		expect(handled).toEqual(['B', 'handler failure']);
		expect(seen).toEqual(['A', 'handler failure']);
		expect(thrown).toEqual([]);
		app.unmount();
	});

	// It holds the error it routes before the hooks run, so one that a hook on
	// the way sets off from the @try's own code goes on, as it did.
	it('lets an error a hook sets off from its own code, as it routes the held one, go on as before', async () => {
		const first = ref(false);
		const second = ref(false);
		const seen: string[] = [];
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					seen.push((error as Error).message);
					if ((error as Error).message === 'A') second.value = true;
				});
				return () =>
					pending(
						boundary(() => {
							watch(first, () => {
								throw new Error('A');
							});
							watch(
								second,
								() => {
									throw new Error('A2');
								},
								{ flush: 'sync' },
							);
							return text('p', 'body');
						}, caught('inner')),
					);
			},
		};
		const { app, handled } = mount(Root);
		await flush();
		first.value = true;
		await flush();
		expect(seen).toEqual(['A', 'A2']);
		expect(handled).toEqual(['A2']);
		app.unmount();
		await flush();
		expect(handled).toEqual(['A2', 'A']);
	});

	// Vue runs a resolving Suspense's effects together, with the mounted hooks
	// of what it waited for: a handler that throws for the held error, as it
	// goes on from there, doesn't keep them from running.
	it('lets the effects of its Suspense run, though the app handler throws for its held error', async () => {
		const bad = ref(false);
		const other = ref(false);
		const mounted: string[] = [];
		let finish: (value: unknown) => void = () => {};
		const Child = defineComponent({
			setup() {
				onMounted(() => mounted.push('child'));
				return () => h('u', 'ready');
			},
		});
		const Load = defineComponent({
			async setup() {
				await new Promise((resolve) => (finish = resolve));
				return () => h(Child);
			},
		});
		const Other = defineComponent({
			setup() {
				watch(other, () => {
					throw new Error('X');
				});
				return () => h('i', 'other');
			},
		});
		const Root = {
			setup: () => () =>
				pending(
					boundary(() => {
						watch(bad, () => {
							throw new Error('A');
						});
						return [text('p', 'body'), vapor.createComponent(Other)];
					}, caught('inner')),
					Load,
				),
		};
		const { app, handled } = mount(Root);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
			// For its own error too, which Vue then throws.
			throw new Error('handler failure: ' + (error as Error).message);
		};
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push((error as Error).message);
		process.on('uncaughtException', on_uncaught);
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			bad.value = true;
			await flush();
			other.value = true;
			await flush();
			finish(undefined);
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			warned.mockRestore();
		}
		expect(html()).toBe('<section><u>ready</u><b>inner X</b></section>');
		expect(handled).toEqual(['A', 'handler failure: A']);
		expect(mounted).toEqual(['child']);
		expect(thrown).toEqual(['handler failure: handler failure: A']);
		app.unmount();
	});

	// The @try around it swaps for its error once the loading component has
	// loaded, as for the earlier error it waits to show, which it replaces.
	it('replaces a swap the @try around it still waits to show, rather than holding its error', async () => {
		const x = ref(false);
		const y = ref(false);
		const shown: string[] = [];
		let finish: (value: unknown) => void = () => {};
		const Load = vapor.defineVaporComponent(() => new Promise((resolve) => (finish = resolve)));
		const Thrower = defineComponent({
			setup() {
				watch(x, () => {
					throw new Error('X');
				});
				return () => h('u', 'thrower');
			},
		});
		const Inner = defineComponent({
			setup: () => () =>
				boundary(() => {
					watch(y, () => {
						throw new Error('Y');
					});
					return text('p', 'body');
				}, caught('inner')),
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => [
								vapor.createComponent(Load),
								vapor.createComponent(Thrower),
								vapor.createComponent(Inner),
							],
							(error: unknown) => {
								shown.push((error as Error).message);
								return text('b', 'outer ' + (error as Error).message);
							},
							true,
						),
					fallback: () => h('i', 'loading'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		x.value = true;
		await flush();
		y.value = true;
		await flush();
		finish(text('u', 'ready'));
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(html()).toBe('<b>outer Y</b>');
		expect(shown).toEqual(['Y']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	// Each holds its own, ordered as the @try around would have taken them:
	// one that goes first, which that @try's swap for the later one replaced,
	// goes nowhere.
	it('drops the earlier of two held errors for the @try around them, when its @try goes first', async () => {
		const w = ref(false);
		const y = ref(false);
		const first_shown = ref(true);
		const shown: string[] = [];
		let finish: (value: unknown) => void = () => {};
		const Load = vapor.defineVaporComponent(() => new Promise((resolve) => (finish = resolve)));
		const own_try = (flag: { value: boolean }, message: string) =>
			boundary(() => {
				watch(flag, () => {
					throw new Error(message);
				});
				return text('p', message + ' body');
			}, caught('inner'));
		const First = defineComponent({
			setup: () => () => (first_shown.value ? own_try(w, 'W') : null),
		});
		const Second = defineComponent({ setup: () => () => own_try(y, 'Y') });
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => [
								vapor.createComponent(Load),
								vapor.createComponent(First),
								vapor.createComponent(Second),
							],
							(error: unknown) => {
								shown.push((error as Error).message);
								return text('b', 'outer ' + (error as Error).message);
							},
							true,
						),
					fallback: () => h('i', 'loading'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		w.value = true;
		await flush();
		y.value = true;
		await flush();
		first_shown.value = false;
		await flush();
		await flush();
		finish(text('u', 'ready'));
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(shown).toEqual([]);
		expect(html()).toBe('<u>ready</u><b>inner Y</b>');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// As from the job the error came from, Vue hands what the handler throws to
	// the hooks and the handler.
	it('hands on what the app handler throws for its held error, as before', async () => {
		const bad = ref(false);
		const shown = ref(true);
		const seen: string[] = [];
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					seen.push((error as Error).message);
				});
				return () =>
					pending(
						shown.value
							? boundary(() => {
									watch(bad, () => {
										throw new Error('A');
									});
									return text('p', 'body');
								}, caught('inner'))
							: null,
					);
			},
		};
		const { app, handled } = mount(Root);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
			if ((error as Error).message === 'A') throw new Error('F');
		};
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push(error);
		process.on('uncaughtException', on_uncaught);
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			bad.value = true;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			warned.mockRestore();
		}
		expect(handled).toEqual(['A', 'F']);
		expect(seen).toEqual(['A', 'F']);
		expect(thrown).toEqual([]);
		app.unmount();
	});

	// Thrown as it renders, by an immediate watcher: the hooks on the way see
	// it, and the @try shows its @catch, as before with a @try around.
	it.each([
		['with a @try around', true],
		['with none', false],
	])(
		'has the hooks see an error it throws as it renders while pending, %s',
		async (_name, outer) => {
			const seen: string[] = [];
			let finish: (value: unknown) => void = () => {};
			const Load = defineComponent({
				async setup() {
					await new Promise((resolve) => (finish = resolve));
					return () => h('u', 'ready');
				},
			});
			const Relay = defineComponent({
				setup() {
					onErrorCaptured((error) => {
						seen.push((error as Error).message);
					});
					return () =>
						pending(
							boundary(() => {
								watch(
									() => 1,
									() => {
										throw new Error('now');
									},
									{ immediate: true },
								);
								return text('p', 'body');
							}, caught('inner')),
							Load,
						);
				},
			});
			const Root = outer
				? { setup: () => () => boundary(() => vapor.createComponent(Relay), caught('outer')) }
				: Relay;
			const { app, handled } = mount(Root);
			await flush();
			finish(undefined);
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
			await flush();
			expect(seen).toEqual(['now']);
			expect(html()).toBe('<section><u>ready</u><b>inner now</b></section>');
			expect(handled).toEqual([]);
			app.unmount();
		},
	);

	// A hook on the way has the @try's own code throw the same error object
	// again: that goes through Vue's handling on its own, as before, and the
	// @try around it takes both.
	it('lets the same error, thrown again as a hook sees it, go on to the @try around it', async () => {
		const first = ref(false);
		const again = ref(false);
		const error = new Error('E');
		let armed = true;
		let finish: (value: unknown) => void = () => {};
		const Load = vapor.defineVaporComponent(() => new Promise((resolve) => (finish = resolve)));
		const Relay = defineComponent({
			setup() {
				onErrorCaptured(() => {
					if (armed) {
						armed = false;
						again.value = true;
					}
				});
				return () =>
					boundary(() => {
						watch(
							first,
							() => {
								throw error;
							},
							{ flush: 'sync' },
						);
						watch(
							again,
							() => {
								throw error;
							},
							{ flush: 'sync' },
						);
						return text('p', 'body');
					}, caught('inner'));
			},
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => [vapor.createComponent(Load), vapor.createComponent(Relay)],
							caught('outer'),
							true,
						),
					fallback: () => h('i', 'loading'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		first.value = true;
		await flush();
		finish(text('u', 'ready'));
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(html()).toBe('<b>outer E</b>');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// From a render effect, what the handler throws escaped Vue's handling, as
	// Vue's scheduler doesn't hand it on: it still does.
	it('throws on what the app handler throws for a held render error', async () => {
		const broken = ref(false);
		const shown = ref(true);
		const seen: string[] = [];
		const Root = {
			setup() {
				onErrorCaptured((error) => {
					seen.push((error as Error).message);
				});
				return () =>
					pending(shown.value ? boundary(own(broken, new Error('A')), caught('inner')) : null);
			},
		};
		const { app, handled } = mount(Root);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
			if ((error as Error).message === 'A') throw new Error('F');
		};
		const thrown: string[] = [];
		const on_uncaught = (error: unknown) => thrown.push((error as Error).message);
		process.on('uncaughtException', on_uncaught);
		process.on('unhandledRejection', on_uncaught);
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			broken.value = true;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			process.off('unhandledRejection', on_uncaught);
			warned.mockRestore();
		}
		expect(handled).toEqual(['A']);
		expect(seen).toEqual(['A']);
		expect(thrown).toEqual(['F']);
		app.unmount();
	});

	// From a `beforeUpdate` hook, Vue's scheduler handed what the handler threw
	// to Vue's handling again: it still does.
	it('hands on what the app handler throws for a held beforeUpdate error', async () => {
		const bad = ref(false);
		const count = ref(0);
		const shown = ref(true);
		const Root = {
			setup: () => () =>
				pending(
					shown.value
						? boundary(() => {
								onBeforeUpdate(() => {
									if (bad.value) throw new Error('A');
								});
								const p = text('p', 'body');
								vapor.renderEffect(() => {
									p.textContent = String(count.value);
								});
								return p;
							}, caught('inner'))
						: null,
				),
		};
		const { app, handled } = mount(Root);
		app.config.errorHandler = (error) => {
			handled.push((error as Error).message);
			if ((error as Error).message === 'A') throw new Error('F');
		};
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push(error);
		process.on('uncaughtException', on_uncaught);
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			await flush();
			bad.value = true;
			count.value++;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			warned.mockRestore();
		}
		expect(handled).toEqual(['A', 'F']);
		expect(thrown).toEqual([]);
		app.unmount();
	});

	// Vue's warning for an error nothing handles names the component and goes
	// to the app's warn handler.
	it('warns through the app warn handler as it throws its held error with no app handler', async () => {
		const bad = ref(false);
		const shown = ref(true);
		const Root = {
			setup: () => () =>
				pending(
					shown.value
						? boundary(() => {
								watch(bad, () => {
									throw new Error('A');
								});
								return text('p', 'body');
							}, caught('inner'))
						: null,
				),
		};
		const app = createApp(Root as never).use(vaporInteropPlugin);
		const warnings: string[] = [];
		app.config.warnHandler = (message) => warnings.push(message);
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push(error);
		process.on('uncaughtException', on_uncaught);
		try {
			app.mount(container);
			await flush();
			bad.value = true;
			await flush();
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
		}
		expect(warnings).toEqual(['Unhandled error during execution of watcher callback']);
		expect(thrown.map((error) => (error as Error).message)).toEqual(['A']);
		app.unmount();
	});

	// With no app handler, Vue threw it in development as it came: it still
	// throws it, as it goes on.
	it('throws its held error on with no app handler, if it goes away first', async () => {
		const bad = ref(false);
		const shown = ref(true);
		const first = new Error('A');
		const Root = {
			setup: () => () =>
				pending(
					shown.value
						? boundary(() => {
								watch(bad, () => {
									throw first;
								});
								return text('p', 'body');
							}, caught('inner'))
						: null,
				),
		};
		const app = createApp(Root as never).use(vaporInteropPlugin);
		const thrown: unknown[] = [];
		const on_uncaught = (error: unknown) => thrown.push(error);
		process.on('uncaughtException', on_uncaught);
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			app.mount(container);
			await flush();
			bad.value = true;
			await flush();
			expect(thrown).toEqual([]);
			shown.value = false;
			await flush();
			await new Promise((resolve) => setTimeout(resolve, 0));
		} finally {
			process.off('uncaughtException', on_uncaught);
			warned.mockRestore();
		}
		expect(thrown).toEqual([first]);
		app.unmount();
	});

	// Vue calls each hook once, from where its walk is.
	it('routes its held error on from its own hook among its parent’s', async () => {
		const bad = ref(false);
		const shown = ref(true);
		let visits = 0;
		const Root = {
			setup() {
				const root = getCurrentInstance() as unknown as { ec: unknown[] };
				onErrorCaptured(() => {
					if (++visits === 2) return false;
				});
				Vue.onMounted(() => {
					root.ec.unshift(root.ec.pop());
				});
				return () =>
					pending(shown.value ? boundary(own(bad, new Error('A')), caught('inner')) : null);
			},
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		shown.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 70));
		await flush();
		expect(visits).toBe(1);
		expect(handled).toEqual(['A']);
		app.unmount();
	});

	// The KeepAlive's deactivation waits in the pending Suspense, which then
	// goes: the @try stays, with nowhere to show its @catch.
	it('passes its held error on if its Suspense goes while it stays', async () => {
		const bad = ref(false);
		const page = ref(true);
		const visible = ref(true);
		const catches: string[] = [];
		const Page = defineComponent({
			setup: () => () =>
				boundary(own(bad, new Error('A')), (error: unknown) => {
					catches.push((error as Error).message);
					return caught('inner')(error);
				}),
		});
		const Other = { render: () => h('p', 'other') };
		const Root = {
			setup: () => () =>
				visible.value
					? h(Suspense, null, {
							default: () =>
								h('section', [
									h(Never),
									h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
								]),
							fallback: () => h('i', 'loading'),
						})
					: h('u', 'done'),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		visible.value = false;
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 80));
		await flush();
		expect(html()).toBe('<u>done</u>');
		expect(catches).toEqual([]);
		expect(handled).toEqual(['A']);
		app.unmount();
	});
});
