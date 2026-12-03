import { createVaporApp, createVaporSSRApp, nextTick, ref } from 'vue';

// A branch that renders through `TsrxScope` resolves a custom directive its
// component registered itself (`directives: { paint }`), as the component's
// other content does: vue-jsx-vapor resolves it against the current
// instance, which in the branch is the scope.

const on = ref(true);
const painted: string[] = [];

// A Vapor directive: a function of the element and a getter of its value.
const paint = (el: HTMLElement, value?: () => string) => {
	el.textContent = 'painted:' + (value?.() ?? '');
	painted.push(el.localName);
};

function DirectiveBranch() @{
	<div class="scope-directive">
		@if (on.value) {
			const label = 'in';
			<section title={label}>
				<i v-paint={label} />
			</section>
		}
		{'tail'}
	</div>
}

Object.assign(DirectiveBranch, { directives: { paint } });

function NestedDirectiveBranch() @{
	<div class="scope-directive-nested">
		@if (on.value) {
			const outer = 'outer';
			<section title={outer}>
				@if (on.value) {
					const inner = 'inner';
					<p title={inner}>
						<b v-paint={inner} />
					</p>
				}
			</section>
		}
		{'tail'}
	</div>
}

Object.assign(NestedDirectiveBranch, { directives: { paint } });

let container: HTMLElement;

beforeEach(() => {
	on.value = true;
	painted.length = 0;
	container = document.createElement('div');
	document.body.append(container);
});

afterEach(() => {
	container.remove();
});

function track(app: { config: { warnHandler?: unknown; errorHandler?: unknown } }) {
	const warnings: string[] = [];
	const errors: unknown[] = [];
	app.config.warnHandler = (message: string) => warnings.push(message);
	app.config.errorHandler = (error: unknown) => errors.push(error);
	return { warnings, errors };
}

describe('tsrx-vue a branch rendered through TsrxScope', () => {
	it("applies a directive its component registered, and doesn't warn", async () => {
		const app = createVaporApp(DirectiveBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive i')?.textContent).toBe('painted:in');
		on.value = false;
		await nextTick();
		on.value = true;
		await nextTick();
		expect(container.querySelector('.scope-directive i')?.textContent).toBe('painted:in');
		expect(painted).toEqual(['i', 'i']);
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it('applies it from a scope inside a scope', async () => {
		const app = createVaporApp(NestedDirectiveBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive-nested b')?.textContent).toBe('painted:inner');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it('applies it as it hydrates server markup', async () => {
		// What the server renders for it: the directive has no `getSSRProps`.
		container.innerHTML =
			'<div class="scope-directive"><section title="in"><i></i></section>tail</div>';
		const section = container.querySelector('section');
		const app = createVaporSSRApp(DirectiveBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		// The server's nodes are kept.
		expect(container.querySelector('section')).toBe(section);
		expect(container.querySelector('.scope-directive i')?.textContent).toBe('painted:in');
		expect(container.querySelector('.scope-directive')?.textContent).toBe('painted:intail');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});
});
