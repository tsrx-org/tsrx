import {
	createVaporApp,
	defineVaporAsyncComponent,
	onMounted,
	ref,
	Suspense,
	vaporInteropPlugin,
} from 'vue';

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
