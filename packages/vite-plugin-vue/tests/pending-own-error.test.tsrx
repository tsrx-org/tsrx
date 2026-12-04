import * as Vue from 'vue';
import {
	createApp,
	createVaporApp,
	defineComponent,
	defineVaporAsyncComponent,
	h,
	KeepAlive,
	onErrorCaptured,
	onMounted,
	ref,
	Suspense,
	Teleport,
	Transition,
	VaporKeepAlive,
	VaporTransition,
	vaporInteropPlugin,
	watch,
} from 'vue';
import { TsrxErrorBoundary, TsrxFragmentErrorBoundary } from '@tsrx/vue/error-boundary';

// A @try whose own inline code throws while its Suspense is pending: the
// error goes on as before, to the @try around it or the app handler. These
// shapes, from review RG of #1590, each end as on main.
async function wait(ms: number) {
	await new Promise((resolve) => setTimeout(resolve, ms));
	await flush();
}
const rendered: string[] = [];
function note(name: string, err: unknown): string {
	rendered.push(name + ' ' + (err as Error).message);
	return (err as Error).message;
}
function mount(component: unknown) {
	const handled: string[] = [];
	const app = createVaporApp(component as never);
	app.use(vaporInteropPlugin);
	app.config.errorHandler = (error) => handled.push(String(error));
	app.mount(container);
	return { app, handled };
}
function Done() @{
	<u class="done">{'done'}</u>
}

const broken = ref(false);
const hide = ref(false);
let finish: (component: unknown) => void = () => {};
function label(): string {
	if (broken.value) throw new Error('E');
	return 'ok';
}
function Loaded() @{
	onMounted(() => {
		hide.value = true;
	});
	<u class="loaded">{'loaded'}</u>
}
function R2Page() @{
	const Page = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish = resolve)));
	<div class="page">
		<Page />
		@if (!hide.value) {
			@try {
				<p>{label()}</p>
			} @catch (err) {
				<b class="d-caught">{note('D', err)}</b>
			}
		}
	</div>
}
function R2App() @{
	<Suspense v-slots={{ default: () => <R2Page />, fallback: () => <i>{'wait'}</i> }} />
}
function R2TPage() @{
	const Page = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish = resolve)));
	<div class="page">
		@try {
			<>
				<Page />
				@if (!hide.value) {
					@try {
						<p>{label()}</p>
					} @catch (err) {
						<b class="d-caught">{note('D', err)}</b>
					}
				}
			</>
		} @catch (err) {
			<b class="t-caught">{note('T', err)}</b>
		}
	</div>
}
function R2TApp() @{
	<Suspense v-slots={{ default: () => <R2TPage />, fallback: () => <i>{'wait'}</i> }} />
}

const shown = ref(true);
const c_broken = ref(false);
let finish_x: (component: unknown) => void = () => {};
let finish_y: (component: unknown) => void = () => {};
function C() @{
	<span>
		{c_broken.value
			? (() => {
					throw new Error('C');
				})()
			: 'c'}
	</span>
}
function R1Page() @{
	const X = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish_x = resolve)));
	const Y = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish_y = resolve)));
	<div class="page">
		@if (shown.value) {
			@try {
				<>
					<X />
					<C />
					@try {
						<p>{label()}</p>
					} @catch (err) {
						<b class="d-caught">{note('D', err)}</b>
					}
				</>
			} @catch (err) {
				<b class="t-caught">{note('T', err)}</b>
			}
		}
		<Y />
	</div>
}
function R1App() @{
	<Suspense v-slots={{ default: () => <R1Page />, fallback: () => <i>{'wait'}</i> }} />
}

describe('tsrx-vue a @try whose own inline code throws while its Suspense is pending', () => {
	beforeEach(() => {
		broken.value = false;
		hide.value = false;
		shown.value = true;
		c_broken.value = false;
		rendered.length = 0;
	});

	it('passes its error on as it comes, when a mounted hook of the settle removes the @try', async () => {
		const { app, handled } = mount(R2App);
		await wait(0);
		broken.value = true;
		await wait(0);
		finish(Loaded);
		await wait(120);
		expect(container.querySelector('.loaded')).not.toBeNull();
		expect(handled).toEqual(['Error: E']);
		app.unmount();
	});

	it('leaves its error to the @try around it whose swap waits, when a mounted hook removes the @try', async () => {
		const { app, handled } = mount(R2TApp);
		await wait(0);
		broken.value = true;
		await wait(0);
		finish(Loaded);
		await wait(120);
		expect(container.querySelector('.t-caught')?.textContent).toBe('E');
		expect(handled).toEqual([]);
		app.unmount();
	});

	// That @try takes it as it comes, so this one doesn't show it too.
	it('leaves its error to the @try around it whose swap waits, and shows no @catch of its own', async () => {
		const { app, handled } = mount(R2TApp);
		await wait(0);
		broken.value = true;
		await wait(0);
		finish(Done);
		await wait(120);
		expect(container.querySelector('.t-caught')?.textContent).toBe('E');
		expect(rendered).toEqual(['T E']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('lets the @try around show the error once its wait ends, before the Suspense settles, as before', async () => {
		const { app, handled } = mount(R1App);
		await wait(0);
		broken.value = true;
		await wait(0);
		finish_x(Done);
		await wait(120);
		expect(rendered).toEqual(['T E']);
		shown.value = false;
		await wait(120);
		finish_y(Done);
		await wait(120);
		expect(rendered).toEqual(['T E']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('keeps the error the @try around showed when a later error would come after the wait', async () => {
		const { app } = mount(R1App);
		await wait(0);
		broken.value = true;
		await wait(0);
		finish_x(Done);
		await wait(120);
		c_broken.value = true;
		await wait(120);
		finish_y(Done);
		await wait(120);
		expect(container.querySelector('.t-caught')?.textContent).toBe('E');
		app.unmount();
	});
});

// Each of these ends as on main, or with the @try's own @catch added where
// main only passed the error on.
describe('tsrx-vue a @try that holds its own error while its Suspense is pending', () => {
	const vapor = Vue as unknown as {
		createComponent: (component: unknown, props?: unknown, slots?: unknown) => unknown;
		defineVaporComponent: (setup: () => unknown) => unknown;
		createIf: (condition: () => unknown, yes: () => unknown, no?: () => unknown) => unknown;
		VaporKeepAlive: unknown;
	};
	const text = (tag: string, value: string) =>
		Object.assign(document.createElement(tag), { textContent: value });
	const html = () => container.innerHTML.replace(/<!--[^]*?-->/g, '');
	const catches: string[] = [];
	const caught = (name: string) => (error: unknown) => {
		catches.push(name + ' ' + (error as Error).message);
		return text('b', name + ' ' + (error as Error).message);
	};
	const boundary = (
		content: () => unknown,
		fallback: (error: unknown, reset: () => void) => unknown,
		fragment = false,
	) =>
		h((fragment ? TsrxFragmentErrorBoundary : TsrxErrorBoundary) as never, { content, fallback });
	const throws = (source: { value: unknown }, message: string) =>
		watch(
			source,
			() => {
				if (source.value) throw new Error(message);
			},
			{ flush: 'sync' },
		);
	let finish: () => void = () => {};
	const Load = defineComponent({
		async setup() {
			await new Promise<void>((resolve) => (finish = resolve));
			return () => h('u', 'ready');
		},
	});
	function mount(Root: unknown) {
		const handled: string[] = [];
		const app = createApp(Root as never).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => handled.push((error as Error).message);
		app.mount(container);
		return { app, handled };
	}

	beforeEach(() => {
		catches.length = 0;
	});

	it('shows the component error whose swap waited, not its own error after it', async () => {
		const component_bad = ref(false);
		const own_bad = ref(false);
		let resolve_load: (value: unknown) => void = () => {};
		const Blocking = vapor.defineVaporComponent(
			() => new Promise((resolve) => (resolve_load = resolve)),
		);
		const Child = defineComponent({
			setup() {
				throws(component_bad, 'component');
				return () => h('p', 'child');
			},
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						boundary(
							() => {
								throws(own_bad, 'own');
								return [
									vapor.createComponent(Blocking),
									vapor.createComponent(Child),
									text('p', 'body'),
								];
							},
							caught('catch'),
							true,
						),
					fallback: () => h('i', 'wait'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		component_bad.value = true;
		await flush();
		own_bad.value = true;
		await flush();
		resolve_load(text('u', 'ready'));
		await wait(70);
		expect(html()).toBe('<b>catch component</b>');
		expect(catches).toEqual(['catch component']);
		expect(handled).toEqual(['own']);
		app.unmount();
	});

	it('shows the component error it swapped in at once, not its own error before that render', async () => {
		const bad = ref(false);
		const Child = vapor.defineVaporComponent(() => {
			throws(bad, 'component');
			return text('p', 'child');
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('section', [
							h(Load),
							boundary(
								() => {
									const child = vapor.createComponent(Child);
									throws(bad, 'own');
									return [child, text('p', 'body')];
								},
								caught('catch'),
								true,
							),
						]),
					fallback: () => h('i', 'wait'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		finish();
		await wait(70);
		expect(html()).toBe('<section><u>ready</u><b>catch component</b></section>');
		expect(catches).toEqual(['catch component']);
		expect(handled).toEqual(['own']);
		app.unmount();
	});

	// A1_2: the @try around takes both, and puts first the one the hook set
	// off, which then shows here, as before.
	for (const outer of [true, false]) {
		it(`shows ${outer ? 'what the @try around puts first' : 'its first own error'} when a hook on the way sets off another as it renders`, async () => {
			const ping = ref(0);
			const seen: string[] = [];
			const Relay = defineComponent({
				setup() {
					onErrorCaptured((error) => {
						seen.push((error as Error).message);
						if ((error as Error).message === 'A') ping.value++;
					});
					return () =>
						h(Suspense, null, {
							default: () =>
								h('section', [
									h(Load),
									boundary(() => {
										throws(ping, 'B');
										watch(
											() => 1,
											() => {
												throw new Error('A');
											},
											{ immediate: true },
										);
										return text('p', 'body');
									}, caught('inner')),
								]),
							fallback: () => h('i', 'wait'),
						});
				},
			});
			const Root = {
				setup: () => () =>
					outer ? boundary(() => vapor.createComponent(Relay), caught('outer')) : h(Relay),
			};
			const { app, handled } = mount(Root);
			await flush();
			finish();
			await wait(70);
			expect(seen).toEqual(['A', 'B']);
			if (outer) {
				expect(html()).toBe('<section><u>ready</u><b>inner B</b></section>');
				expect(handled).toEqual([]);
			} else {
				expect(html()).toBe('<section><u>ready</u><b>inner A</b></section>');
				expect(handled).toEqual(['B', 'A']);
			}
			app.unmount();
		});
	}

	it('shows nothing on a page a KeepAlive put away before its Suspense settled', async () => {
		const bad = ref(false);
		const page = ref(true);
		const Page = defineComponent({
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('section', [
							h(Load),
							boundary(() => {
								throws(bad, 'A');
								return text('p', 'body');
							}, caught('inner')),
						]),
					fallback: () => h('i', 'wait'),
				}),
		});
		const Other = { render: () => h('p', 'other') };
		const Root = {
			setup: () => () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		finish();
		await wait(0);
		expect(catches).toEqual([]);
		page.value = true;
		await wait(70);
		expect(html()).toBe('<section><u>ready</u><p>body</p></section>');
		expect(catches).toEqual([]);
		expect(handled).toEqual(['A']);
		app.unmount();
	});

	// Vue sets `isDeactivated` in the Suspense's effects, after the check's.
	// Brought back before the settle, the page is a new one: the KeepAlive
	// caches it only once it has mounted.
	for (const back of [false, true]) {
		it(`shows nothing on a page a KeepAlive inside its Suspense put away${back ? ' and brought back' : ''} before it settled`, async () => {
			const bad = ref(false);
			const page = ref(true);
			const Page = defineComponent({
				setup: () => () =>
					boundary(() => {
						throws(bad, 'A');
						return text('p', 'body');
					}, caught('inner')),
			});
			const Other = { render: () => h('p', 'other') };
			const Root = {
				setup: () => () =>
					h(Suspense, null, {
						default: () =>
							h('section', [
								h(Load),
								h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
							]),
						fallback: () => h('i', 'wait'),
					}),
			};
			const { app, handled } = mount(Root);
			await flush();
			bad.value = true;
			await flush();
			page.value = false;
			await flush();
			if (back) {
				page.value = true;
				await flush();
			}
			finish();
			await wait(0);
			expect(catches).toEqual([]);
			page.value = true;
			await wait(70);
			expect(html()).toBe('<section><u>ready</u><p>body</p></section>');
			expect(catches).toEqual([]);
			expect(handled).toEqual(['A']);
			app.unmount();
		});
	}

	// It doesn't show its @catch inside the pending Suspense around its own
	// once that settles, before the @try around it swaps it out.
	it('leaves its error to the @try around it whose swap waits for the Suspense around that', async () => {
		const bad = ref(false);
		let finish_y: (value: unknown) => void = () => {};
		let finish_z: () => void = () => {};
		const Z = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_z = resolve));
				return () => h('u', 'z');
			},
		});
		const Y = vapor.defineVaporComponent(() => new Promise((resolve) => (finish_y = resolve)));
		const Inner = defineComponent({
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('section', [
							h(Z),
							boundary(() => {
								throws(bad, 'A');
								return text('p', 'body');
							}, caught('inner')),
						]),
					fallback: () => h('i', 'wait'),
				}),
		});
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('main', [
							h(Load),
							boundary(
								() => [vapor.createComponent(Y), vapor.createComponent(Inner)],
								caught('outer'),
								true,
							),
						]),
					fallback: () => h('i', 'wait'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		finish_z();
		await wait(120);
		expect(catches).toEqual([]);
		finish_y(text('u', 'y'));
		await wait(0);
		finish();
		await wait(70);
		expect(html()).toBe('<main><u>ready</u><b>outer A</b></main>');
		expect(catches).toEqual(['outer A']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	// The Suspense settles while a pending Suspense around it, or an out-in
	// transition, holds back its effects: its branch, and a KeepAlive's
	// deactivation, wait with them.
	for (const [mode, away] of [
		['nested', true],
		['nested', false],
		['transition', true],
	] as const) {
		it(`waits for the effects a ${mode === 'nested' ? 'pending Suspense around it' : 'transition'} holds back, then shows ${away ? 'nothing on a page put away' : 'its error'}`, async () => {
			const bad = ref(false);
			const page = ref(true);
			let finish_y: () => void = () => {};
			let leave: (() => void) | null = null;
			const Y = defineComponent({
				async setup() {
					await new Promise<void>((resolve) => (finish_y = resolve));
					return () => h('u', 'y');
				},
			});
			const Page = defineComponent({
				setup: () => () =>
					boundary(() => {
						throws(bad, 'A');
						return text('p', 'body');
					}, caught('inner')),
			});
			const Other = { render: () => h('p', 'other') };
			const Host = {
				setup: () => () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
			};
			const inner = () =>
				h(Suspense, null, {
					default: () => h('section', [h(Load), h(Host)]),
					fallback: () => h('i', 'wait'),
				});
			const Root =
				mode === 'nested'
					? {
							setup: () => () =>
								h(Suspense, null, {
									default: () => h('main', [h(Y), h({ setup: () => inner })]),
									fallback: () => h('i', 'outer wait'),
								}),
						}
					: {
							setup: () => () =>
								h(
									Transition,
									{
										mode: 'out-in',
										css: false,
										onLeave: (_el: unknown, done: () => void) => {
											leave = done;
										},
									},
									{ default: inner },
								),
						};
			const { app, handled } = mount(Root);
			await flush();
			bad.value = true;
			await flush();
			if (away) {
				page.value = false;
				await flush();
			}
			finish();
			await wait(120);
			expect(catches).toEqual([]);
			if (mode === 'nested') finish_y();
			else (leave as (() => void) | null)?.();
			await wait(70);
			const end = mode === 'nested' ? ['<main><u>y</u>', '</main>'] : ['', ''];
			expect(html()).toBe(
				`${end[0]}<section><u>ready</u>${away ? '<p>other</p>' : '<b>inner A</b>'}</section>${end[1]}`,
			);
			expect(catches).toEqual(away ? [] : ['inner A']);
			page.value = true;
			await wait(70);
			expect(catches).toEqual(away ? [] : ['inner A']);
			expect(handled).toEqual(['A']);
			app.unmount();
		});
	}

	// A KeepAlive inside the kept branch puts the page away, and its
	// deactivation is dropped with the round the Suspense goes back from. The
	// @try's own nodes stay in the document, in the Teleport's target.
	it('shows nothing on a page a KeepAlive put away, with its @try in a Teleport, when the Suspense goes back', async () => {
		const key = ref('old');
		const page = ref(true);
		const bad = ref(false);
		const target = document.createElement('aside');
		document.body.append(target);
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Page = {
			setup: () => () =>
				h(Teleport, { to: target }, [
					boundary(() => {
						throws(bad, 'E');
						return text('p', 'body');
					}, caught('inner')),
				]),
		};
		const Other = { render: () => h('u', 'other') };
		const Old = {
			setup: () => () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
		};
		const Root = {
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () => (key.value === 'old' ? h(Old, { key: 'old' }) : h(New, { key: 'new' })),
						fallback: () => h('i', 'wait'),
					},
				),
		};
		const { app, handled } = mount(Root);
		try {
			await flush();
			key.value = 'new';
			await flush();
			bad.value = true;
			await flush();
			page.value = false;
			await flush();
			key.value = 'old';
			await flush();
			await wait(120);
			expect(target.innerHTML.replace(/<!--[^]*?-->/g, '')).toBe('<p>body</p>');
			expect(catches).toEqual([]);
			// It dropped it then: the page that comes back shows its body.
			page.value = true;
			await wait(120);
			expect(target.innerHTML.replace(/<!--[^]*?-->/g, '')).toBe('<p>body</p>');
			expect(catches).toEqual([]);
			expect(handled).toEqual(['E']);
		} finally {
			app.unmount();
			target.remove();
		}
	});

	// The Suspense goes back to the branch it kept, which drops the effects;
	// the check waits for the app's container to be in the document.
	it('shows its error once the app it is in is back in the document', async () => {
		const key = ref('old');
		const bad = ref(false);
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Old = defineComponent({
			setup: () => () =>
				boundary(() => {
					throws(bad, 'E');
					return text('p', 'body');
				}, caught('inner')),
		});
		const Root = {
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () => (key.value === 'old' ? h(Old, { key: 'old' }) : h(New, { key: 'new' })),
						fallback: () => h('i', 'wait'),
					},
				),
		};
		const { app, handled } = mount(Root);
		try {
			await flush();
			key.value = 'new';
			await flush();
			bad.value = true;
			await flush();
			container.remove();
			key.value = 'old';
			await flush();
			await wait(100);
			expect(catches).toEqual([]);
			document.body.append(container);
			await wait(120);
			expect(html()).toBe('<b>inner E</b>');
			expect(catches).toEqual(['inner E']);
			expect(handled).toEqual(['E']);
		} finally {
			document.body.append(container);
			app.unmount();
		}
	});

	// The settle check finds a new round of its own Suspense, which a mounted
	// hook started, and goes on checking.
	it('shows its error once a round its settle started ends', async () => {
		const bad = ref(false);
		const key = ref('old');
		let finish_y: () => void = () => {};
		const Y = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_y = resolve));
				return () => h('u', 'y');
			},
		});
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Old = {
			setup() {
				Vue.onMounted(() => {
					key.value = 'new';
				});
				return () =>
					h('section', [
						h(Load),
						boundary(() => {
							throws(bad, 'E');
							return text('p', 'body');
						}, caught('inner')),
					]);
			},
		};
		const Inner = {
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () => (key.value === 'old' ? h(Old, { key: 'old' }) : h(New, { key: 'new' })),
						fallback: () => h('i', 'wait'),
					},
				),
		};
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () => h('main', [h(Y), h(Inner)]),
					fallback: () => h('i', 'outer wait'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		finish();
		await wait(120);
		finish_y();
		await wait(100);
		expect(catches).toEqual([]);
		key.value = 'old';
		await wait(120);
		expect(html()).toBe('<main><u>y</u><section><u>ready</u><b>inner E</b></section></main>');
		expect(catches).toEqual(['inner E']);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	// The KeepAlive's leave transition keeps the page in the document after
	// Vue has marked it deactivated.
	it('shows nothing on a page a KeepAlive put away while its leave transition holds it in the document', async () => {
		const bad = ref(false);
		const page = ref(true);
		const key = ref('old');
		const leaves: Array<() => void> = [];
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Old = {
			render: () =>
				boundary(() => {
					throws(bad, 'E');
					return text('p', 'body');
				}, caught('inner')),
		};
		const Page = defineComponent({
			setup: () => () =>
				h('article', [
					h(
						Suspense,
						{ timeout: -1 },
						{
							default: () =>
								key.value === 'old' ? h(Old, { key: 'old' }) : h(New, { key: 'new' }),
							fallback: () => h('i', 'wait'),
						},
					),
				]),
		});
		const Other = { render: () => h('u', 'other') };
		const Root = {
			render: () =>
				h(
					Transition,
					{ css: false, onLeave: (_el: unknown, done: () => void) => leaves.push(done) },
					{
						default: () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
					},
				),
		};
		const { app, handled } = mount(Root);
		await flush();
		key.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		key.value = 'old';
		await wait(120);
		expect(catches).toEqual([]);
		for (const done of leaves) done();
		await flush();
		page.value = true;
		await wait(80);
		expect(html()).toContain('<article><p>body</p></article>');
		expect(catches).toEqual([]);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	// Vue drops the deactivation with the round the Suspense goes back from,
	// and the leave transition keeps the page in the document.
	it('shows nothing on a page a KeepAlive no longer renders, while its leave transition holds it, when the Suspense goes back', async () => {
		const bad = ref(false);
		const page = ref(true);
		const key = ref('old');
		const leaves: Array<() => void> = [];
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Page = defineComponent({
			setup: () => () =>
				h('article', [
					boundary(() => {
						throws(bad, 'E');
						return text('p', 'body');
					}, caught('inner')),
				]),
		});
		const Other = defineComponent({ setup: () => () => h('u', 'other') });
		const Old = defineComponent({
			setup: () => () =>
				h(
					Transition,
					{ css: false, onLeave: (_el: unknown, done: () => void) => leaves.push(done) },
					{
						default: () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
					},
				),
		});
		const Root = {
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () => (key.value === 'old' ? h(Old, { key: 'old' }) : h(New, { key: 'new' })),
						fallback: () => h('i', 'wait'),
					},
				),
		};
		const { app, handled } = mount(Root);
		await flush();
		key.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		key.value = 'old';
		await wait(120);
		expect(catches).toEqual([]);
		for (const done of leaves) done();
		await flush();
		page.value = true;
		await wait(80);
		expect(html()).toContain('<article><p>body</p></article>');
		expect(catches).toEqual([]);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	// The KeepAlive renders the Suspense, which holds the page as its own.
	it('shows its error once its Suspense resolves, when a KeepAlive renders that Suspense', async () => {
		const bad = ref(false);
		const Page = defineComponent({
			setup: () => () =>
				h('section', [
					h(Load),
					boundary(() => {
						throws(bad, 'E');
						return text('p', 'body');
					}, caught('inner')),
				]),
		});
		const Root = {
			setup: () => () =>
				h(KeepAlive, null, {
					default: () =>
						h(Suspense, null, { default: () => h(Page), fallback: () => h('i', 'wait') }),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		bad.value = true;
		await flush();
		await wait(100);
		finish();
		await wait(100);
		expect(html()).toBe('<section><u>ready</u><b>inner E</b></section>');
		expect(catches).toEqual(['inner E']);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	// A VaporKeepAlive moves the page out of the document; Vue drops its
	// deactivation with the round the Suspense goes back from.
	it('shows nothing on a page a VaporKeepAlive put away, when the Suspense goes back, once the page comes back', async () => {
		const bad = ref(false);
		const page = ref(true);
		const key = ref('old');
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'new');
			},
		});
		const Page = vapor.defineVaporComponent(() =>
			vapor.createComponent(TsrxErrorBoundary, {
				content: () => () => {
					throws(bad, 'E');
					return text('p', 'body');
				},
				fallback: () => caught('inner'),
			}),
		);
		const Other = vapor.defineVaporComponent(() => text('u', 'other'));
		const Old = vapor.defineVaporComponent(() =>
			vapor.createComponent(vapor.VaporKeepAlive, null, {
				default: () =>
					vapor.createIf(
						() => page.value,
						() => vapor.createComponent(Page),
						() => vapor.createComponent(Other),
					),
			}),
		);
		const Root = {
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () =>
							key.value === 'old' ? h(Old as never, { key: 'old' }) : h(New, { key: 'new' }),
						fallback: () => h('i', 'wait'),
					},
				),
		};
		const { app, handled } = mount(Root);
		await flush();
		key.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		key.value = 'old';
		await wait(120);
		expect(catches).toEqual([]);
		page.value = true;
		await wait(120);
		expect(html()).toBe('<p>body</p>');
		expect(catches).toEqual([]);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	// The reset's render hasn't run yet: the old body's watcher still throws.
	it('shows an error that comes right after a reset, in place of the one held before it', async () => {
		const message = ref('');
		let seed = true;
		let retry: () => void = () => {};
		const Root = {
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('section', [
							h(Load),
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
								(error, reset) => {
									retry = reset;
									return caught('inner')(error);
								},
							),
						]),
					fallback: () => h('i', 'wait'),
				}),
		};
		const { app, handled } = mount(Root);
		await flush();
		seed = false;
		retry();
		await flush();
		message.value = 'A';
		await flush();
		message.value = '';
		retry();
		message.value = 'B';
		await flush();
		finish();
		await wait(70);
		expect(html()).toBe('<section><u>ready</u><b>inner B</b></section>');
		expect(catches).toEqual(['inner seed', 'inner B']);
		expect(handled).toEqual(['A', 'B']);
		app.unmount();
	});
});

// A VaporTransition keeps the page a VaporKeepAlive put away in the document
// while it leaves, and the page's deactivation waits in the effects of a
// pending Suspense around it (a navigation in progress), which can drop them.
describe('tsrx-vue a held own error on a page leaving a VaporKeepAlive', () => {
	const bad = ref(false);
	const page = ref(true);
	const route = ref('old');
	const leaves: Array<() => void> = [];
	let finish_x: (component: unknown) => void = () => {};
	function leave_label(): string {
		if (bad.value) throw new Error('E');
		return 'ok';
	}
	function Inner() @{
		const X = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish_x = resolve)));
		<section>
			<X />
			@try {
				<p class="leave-d">{leave_label()}</p>
			} @catch (err) {
				<b class="leave-caught">{note('D', err)}</b>
			}
		</section>
	}
	function Page() @{
		<article>
			<Suspense v-slots={{ default: () => <Inner />, fallback: () => <i>{'inner wait'}</i> }} />
		</article>
	}
	function FlatPage() @{
		<article>
			@try {
				<p class="leave-d">{leave_label()}</p>
			} @catch (err) {
				<b class="leave-caught">{note('D', err)}</b>
			}
		</article>
	}
	function Other() @{
		<u class="other">{'other'}</u>
	}
	function FlatOld() @{
		<VaporTransition css={false} onLeave={(_el: Element, done: () => void) => leaves.push(done)}>
			<VaporKeepAlive>
				@if (page.value) {
					<FlatPage />
				} @else {
					<Other />
				}
			</VaporKeepAlive>
		</VaporTransition>
	}
	function Old() @{
		<VaporTransition css={false} onLeave={(_el: Element, done: () => void) => leaves.push(done)}>
			<VaporKeepAlive>
				@if (page.value) {
					<Page />
				} @else {
					<Other />
				}
			</VaporKeepAlive>
		</VaporTransition>
	}
	function start(old: unknown = Old) {
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('p', 'new');
			},
		});
		const Root = defineComponent({
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () =>
							route.value === 'old' ? h(old as never, { key: 'old' }) : h(New, { key: 'new' }),
						fallback: () => h('i', 'loading'),
					},
				),
		});
		const handled: string[] = [];
		const app = createApp(Root).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => handled.push(String(error));
		app.mount(container);
		return { app, handled };
	}
	beforeEach(() => {
		bad.value = false;
		page.value = true;
		route.value = 'old';
		leaves.length = 0;
		rendered.length = 0;
	});

	it('shows nothing on the leaving page when its Suspense settles inside the pending round', async () => {
		const { app, handled } = start();
		await wait(0);
		route.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		expect(leaves.length).toBe(1);
		finish_x(Done);
		await wait(120);
		expect(container.querySelector('.leave-caught')).toBeNull();
		expect(rendered).toEqual([]);
		for (const done of leaves.splice(0)) done();
		await wait(60);
		page.value = true;
		await wait(120);
		expect(container.querySelector('.leave-d')?.textContent).toBe('ok');
		expect(rendered).toEqual([]);
		expect(handled).toEqual(['Error: E']);
		app.unmount();
	});

	it('shows nothing on the leaving page when the pending round goes back', async () => {
		const { app, handled } = start(FlatOld);
		await wait(0);
		route.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		expect(leaves.length).toBe(1);
		route.value = 'old';
		await wait(120);
		expect(container.querySelector('.leave-caught')).toBeNull();
		expect(rendered).toEqual([]);
		for (const done of leaves.splice(0)) done();
		await wait(60);
		page.value = true;
		await wait(120);
		expect(container.querySelector('.leave-d')?.textContent).toBe('ok');
		expect(rendered).toEqual([]);
		expect(handled).toEqual(['Error: E']);
		app.unmount();
	});
});

// Review RG3's Codex round: a hook that resets the @try for its own render
// error, and the poll's timer after the app unmounts.
describe('tsrx-vue a render-time own error and a reset, and the poll timer', () => {
	const text = (tag: string, value: string) =>
		Object.assign(document.createElement(tag), { textContent: value });
	const boundary = (
		content: () => unknown,
		fallback: (error: unknown, reset: () => void) => unknown,
	) => h(TsrxErrorBoundary as never, { content, fallback });
	function loader() {
		let finish: () => void = () => {};
		const Load = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish = resolve));
				return () => h('u', 'ready');
			},
		});
		return { Load, finish: () => finish() };
	}
	function start(Root: unknown) {
		const handled: string[] = [];
		const app = createApp(Root as never).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => handled.push((error as Error).message);
		app.mount(container);
		return { app, handled };
	}

	it('leaves a render-time own error behind when a hook resets the @try during that render', async () => {
		const catches: string[] = [];
		let seed = true;
		let once = true;
		let retry: () => void = () => {};
		const seen: string[] = [];
		const { Load, finish } = loader();
		const Host = defineComponent({
			setup() {
				onErrorCaptured((error) => {
					seen.push((error as Error).message);
					if ((error as Error).message === 'A') {
						retry();
						return false;
					}
				});
				return () =>
					h('section', [
						h(Load),
						boundary(
							() => {
								if (seed) throw new Error('seed');
								watch(
									() => 1,
									() => {
										if (once) {
											once = false;
											throw new Error('A');
										}
									},
									{ immediate: true },
								);
								return text('p', 'body');
							},
							(error, reset) => {
								retry = reset;
								catches.push((error as Error).message);
								return text('b', (error as Error).message);
							},
						),
					]);
			},
		});
		const { app, handled } = start({
			setup: () => () =>
				h(Suspense, null, { default: () => h(Host), fallback: () => h('i', 'wait') }),
		});
		await flush();
		seed = false;
		retry();
		await flush();
		finish();
		await wait(120);
		expect(container.innerHTML.replace(/<!--[^]*?-->/g, '')).toBe(
			'<section><u>ready</u><p>body</p></section>',
		);
		expect(catches).toEqual(['seed']);
		expect(seen).toEqual(['A']);
		expect(handled).toEqual([]);
		app.unmount();
	});

	it('shows nothing for a render-time own error on a page a KeepAlive put away', async () => {
		const catches: string[] = [];
		const bad = ref(false);
		const page = ref(true);
		const Never = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('u', 'never');
			},
		});
		const Page = defineComponent({
			setup: () => () =>
				h(Suspense, null, {
					default: () =>
						h('section', [
							boundary(
								() => {
									if (bad.value) {
										watch(
											() => 1,
											() => {
												throw new Error('E');
											},
											{ immediate: true },
										);
									}
									return text('p', 'body');
								},
								(error) => {
									catches.push((error as Error).message);
									return text('b', (error as Error).message);
								},
							),
							h(Never),
						]),
					fallback: () => h('i', 'wait'),
				}),
		});
		const Other = defineComponent({ setup: () => () => h('u', 'other') });
		const { app, handled } = start({
			setup: () => () => h(KeepAlive, null, { default: () => (page.value ? h(Page) : h(Other)) }),
		});
		await flush();
		page.value = false;
		await flush();
		bad.value = true;
		await flush();
		page.value = true;
		await wait(60);
		expect(catches).toEqual([]);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	it('shows nothing for a render-time own error on a page leaving a VaporKeepAlive', async () => {
		const vapor = Vue as unknown as {
			createComponent: (component: unknown, props?: unknown, slots?: unknown) => unknown;
			defineVaporComponent: (setup: () => unknown) => unknown;
			createIf: (condition: () => unknown, yes: () => unknown, no?: () => unknown) => unknown;
		};
		const catches: string[] = [];
		const bad = ref(false);
		const page = ref(true);
		const route = ref('old');
		const leaves: Array<() => void> = [];
		const Page = vapor.defineVaporComponent(() =>
			vapor.createComponent(TsrxErrorBoundary, {
				content: () => () => {
					if (bad.value) {
						watch(
							() => 1,
							() => {
								throw new Error('E');
							},
							{ immediate: true },
						);
					}
					return text('p', 'body');
				},
				fallback: () => (error: unknown) => {
					catches.push((error as Error).message);
					return text('b', (error as Error).message);
				},
			}),
		);
		const Other = vapor.defineVaporComponent(() => text('u', 'other'));
		const Old = vapor.defineVaporComponent(() =>
			vapor.createComponent(
				VaporTransition,
				{ css: () => false, onLeave: () => (_el: Element, done: () => void) => leaves.push(done) },
				{
					default: () =>
						vapor.createComponent(VaporKeepAlive, null, {
							default: () =>
								vapor.createIf(
									() => page.value,
									() => vapor.createComponent(Page),
									() => vapor.createComponent(Other),
								),
						}),
				},
			),
		);
		const New = defineComponent({
			async setup() {
				await new Promise(() => {});
				return () => h('p', 'new');
			},
		});
		const { app, handled } = start({
			setup: () => () =>
				h(
					Suspense,
					{ timeout: -1 },
					{
						default: () =>
							route.value === 'old' ? h(Old as never, { key: 'old' }) : h(New, { key: 'new' }),
						fallback: () => h('i', 'wait'),
					},
				),
		});
		await flush();
		route.value = 'new';
		await flush();
		page.value = false;
		await flush();
		expect(leaves.length).toBe(1);
		bad.value = true;
		await flush();
		expect(catches).toEqual([]);
		for (const done of leaves.splice(0)) done();
		await wait(60);
		expect(catches).toEqual([]);
		expect(handled).toEqual(['E']);
		app.unmount();
	});

	it('leaves no poll timer behind once the app unmounts', async () => {
		const bad = ref(false);
		const { Load } = loader();
		const live = new Set<unknown>();
		const original_set = globalThis.setTimeout;
		const original_clear = globalThis.clearTimeout;
		globalThis.setTimeout = ((fn: () => void, ms?: number, ...rest: unknown[]) => {
			const handle: unknown = original_set(
				() => {
					live.delete(handle);
					fn();
				},
				ms,
				...(rest as []),
			);
			if (ms === 50) live.add(handle);
			return handle;
		}) as typeof setTimeout;
		globalThis.clearTimeout = ((handle: unknown) => {
			live.delete(handle);
			return original_clear(handle as never);
		}) as typeof clearTimeout;
		try {
			const { app, handled } = start({
				setup: () => () =>
					h(Suspense, null, {
						default: () =>
							h('section', [
								h(Load),
								boundary(
									() => {
										watch(
											bad,
											() => {
												if (bad.value) throw new Error('E');
											},
											{ flush: 'sync' },
										);
										return text('p', 'body');
									},
									() => text('b', 'caught'),
								),
							]),
						fallback: () => h('i', 'wait'),
					}),
			});
			await flush();
			bad.value = true;
			await flush();
			expect(live.size).toBe(1);
			app.unmount();
			await flush();
			expect(live.size).toBe(0);
			expect(handled).toEqual(['E']);
		} finally {
			globalThis.setTimeout = original_set;
			globalThis.clearTimeout = original_clear;
		}
	});
});
