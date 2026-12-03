import {
	createApp,
	createVaporApp,
	defineComponent,
	defineVaporAsyncComponent,
	defineVaporComponent as makeVaporComponent,
	h,
	KeepAlive,
	onScopeDispose,
	ref,
	Suspense,
	vaporInteropPlugin,
	watch,
} from 'vue';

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

	it('shows the latest of the errors its own inline code threw while the Suspense waited', async () => {
		sibling_n.value = 1;
		const { app, handled } = mount_sibling(SiblingLatest);
		await flush();
		for (const value of [8, 9, 10]) {
			sibling_n.value = value;
			await flush();
		}
		finish_sibling(SiblingDone);
		await settle();
		expect(container.querySelector('.inner-caught')?.textContent).toBe('at 10');
		expect(handled).toEqual([]);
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

	// The later error the @try around it shows stays.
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
