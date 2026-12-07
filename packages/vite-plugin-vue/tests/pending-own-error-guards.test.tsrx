import {
	createApp,
	defineComponent,
	defineVaporAsyncComponent,
	h,
	KeepAlive,
	ref,
	Suspense,
	VaporKeepAlive,
	vaporInteropPlugin,
} from 'vue';

// What keeps a @try from showing its own error, which it holds while its
// Suspense is pending (#1590), each where no other check does: the error is
// another @try's (`took`), or a KeepAlive has put the page away (`deactivated`,
// `placement`). Each ends as before #1590.
async function wait(ms: number) {
	await new Promise((resolve) => setTimeout(resolve, ms));
	await flush();
}
let unmount = () => {};
const rendered: string[] = [];
function note(name: string, err: unknown): string {
	rendered.push(name + ' ' + (err as Error).message);
	return (err as Error).message;
}
const bad = ref(false);
const page = ref(true);
const route = ref('old');
const nav = ref(false);
let finish: (component: unknown) => void = () => {};
let finish_spinner: (component: unknown) => void = () => {};
function label(): string {
	if (bad.value) throw new Error('E');
	return 'ok';
}
function Done() @{
	<u class="done">{'done'}</u>
}
function Waits() @{
	const X = defineVaporAsyncComponent(() => new Promise<any>((resolve) => (finish = resolve)));
	<section>
		<X />
		@try {
			<p class="body">{label()}</p>
		} @catch (err) {
			<b class="caught">{note('D', err)}</b>
		}
	</section>
}
function Page() @{
	<article>
		<Suspense v-slots={{ default: () => <Waits />, fallback: () => <i>{'wait'}</i> }} />
	</article>
}
function FlatPage() @{
	<article>
		@try {
			<p class="body">{label()}</p>
		} @catch (err) {
			<b class="caught">{note('D', err)}</b>
		}
	</article>
}
function Other() @{
	<u class="other">{'other'}</u>
}

function mount(root: unknown) {
	const handled: string[] = [];
	const app = createApp(root as never).use(vaporInteropPlugin);
	app.config.errorHandler = (error) => handled.push(String(error));
	app.mount(container);
	unmount = () => app.unmount();
	return { handled };
}

/** A `Suspense` that keeps showing `old` while the page it navigates to loads. */
function mount_router(old: unknown) {
	const New = defineComponent({
		async setup() {
			await new Promise(() => {});
			return () => h('p', 'new');
		},
	});
	return mount(
		defineComponent({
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
		}),
	);
}

describe('tsrx-vue a held own error that only one check keeps from showing', () => {
	beforeEach(() => {
		bad.value = false;
		page.value = true;
		route.value = 'old';
		nav.value = false;
		rendered.length = 0;
	});
	afterEach(() => unmount());

	// The navigation's round counts the spinner, so the outer `@try` waits for
	// it with the error it took. The inner one's `Suspense` settles first.
	it('leaves an error the @try around it took to that one, also when its own Suspense settles first', async () => {
		function Old() @{
			const Spinner = defineVaporAsyncComponent(
				() => new Promise<any>((resolve) => (finish_spinner = resolve)),
			);
			@try {
				<>
					@if (nav.value) {
						<Spinner />
					}
					<div>
						<Suspense v-slots={{ default: () => <Waits />, fallback: () => <i>{'wait'}</i> }} />
					</div>
				</>
			} @catch (err) {
				<b class="outer-caught">{note('T', err)}</b>
			}
		}
		const { handled } = mount_router(Old);
		await wait(0);
		route.value = 'new';
		nav.value = true;
		await flush();
		bad.value = true;
		await flush();
		finish(Done);
		await wait(120);
		expect(container.querySelector('.caught')).toBeNull();
		finish_spinner(Done);
		await wait(120);
		expect(container.querySelector('.outer-caught')?.textContent).toBe('E');
		expect(rendered).toEqual(['T E']);
		expect(handled).toEqual([]);
	});

	// The `KeepAlive` renders nothing now, so nothing there tells the page it
	// put away from the one it shows.
	it('shows nothing on a page a KeepAlive put away for nothing, once it comes back', async () => {
		const Old = defineComponent({
			setup: () => () =>
				h('main', [h(KeepAlive, null, { default: () => (page.value ? h(Page as never) : null) })]),
		});
		const { handled } = mount(Old);
		await wait(0);
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		finish(Done);
		await wait(120);
		page.value = true;
		await wait(120);
		expect(container.querySelector('.body')?.textContent).toBe('ok');
		expect(rendered).toEqual([]);
		expect(handled).toEqual(['Error: E']);
	});

	// The deactivation waits in the effects of the round that is still pending.
	it('shows nothing on a page a VaporKeepAlive moved away in a pending round, once it comes back', async () => {
		function Old() @{
			<VaporKeepAlive>
				@if (page.value) {
					<Page />
				} @else {
					<Other />
				}
			</VaporKeepAlive>
		}
		const { handled } = mount_router(Old);
		await wait(0);
		route.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		page.value = false;
		await flush();
		finish(Done);
		await wait(120);
		page.value = true;
		await wait(120);
		expect(container.querySelector('.body')?.textContent).toBe('ok');
		expect(rendered).toEqual([]);
		expect(handled).toEqual(['Error: E']);
	});

	// The `Suspense` the `KeepAlive` renders settles on the next page while the
	// round around them is still pending. That one holds the deactivation, then
	// goes back, and drops it.
	it('shows nothing on a page a KeepAlive put away as the Suspense it renders settled, once it comes back', async () => {
		let finish_next: () => void = () => {};
		const Next = defineComponent({
			async setup() {
				await new Promise<void>((resolve) => (finish_next = resolve));
				return () => h('u', { class: 'next' }, 'next');
			},
		});
		const Old = defineComponent({
			setup: () => () =>
				h('main', [
					h(KeepAlive, null, {
						default: () =>
							h(
								Suspense,
								{ timeout: -1 },
								{ default: () => (page.value ? h(FlatPage as never) : h(Next)) },
							),
					}),
				]),
		});
		const { handled } = mount_router(Old);
		await wait(0);
		page.value = false;
		await flush();
		route.value = 'new';
		await flush();
		bad.value = true;
		await flush();
		finish_next();
		await wait(120);
		expect(container.querySelector('.next')).not.toBeNull();
		route.value = 'old';
		await wait(120);
		page.value = true;
		await wait(120);
		expect(container.querySelector('.body')?.textContent).toBe('ok');
		expect(rendered).toEqual([]);
		expect(handled).toEqual(['Error: E']);
	});
});
