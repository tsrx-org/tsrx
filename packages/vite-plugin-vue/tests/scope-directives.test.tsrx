import { createVaporApp, createVaporSSRApp, nextTick, ref } from 'vue';

// A branch that renders through `TsrxScope` resolves a custom directive its
// component registered itself (`directives: { paint }`), as the component's
// other content does. vue-jsx-vapor resolves a directive against the
// instance current where its JSX starts, which in the branch was the scope;
// the compiler now resolves it where the component renders.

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

// Slot content: the author's directive, not the slot component's own.
const wrapPaint = (el: HTMLElement) => {
	el.textContent = 'wrap';
};

function Wrap(props: { children?: unknown }) @{
	<div class="wrap">{props.children}</div>
}

Object.assign(Wrap, { directives: { paint: wrapPaint } });

function SlotBranch() @{
	<Wrap>
		<section>
			@if (on.value) {
				const label = 'slot';
				<p title={label}>
					<i v-paint={label} />
				</p>
			}
			{'tail'}
		</section>
	</Wrap>
}

Object.assign(SlotBranch, { directives: { paint } });

// Past a boundary and a loop's rows, which register nothing.
function TryBranch() @{
	<div class="scope-directive-try">
		@try {
			<span>
				@if (on.value) {
					const label = 'try';
					<p title={label}>
						<i v-paint={label} />
					</p>
				}
				{'tail'}
			</span>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}

Object.assign(TryBranch, { directives: { paint } });

const rows = [{ id: 1 }, { id: 2 }];

function RowBranch() @{
	<ul class="scope-directive-rows">
		@for (const row of rows; key row.id) {
			<li>
				@if (on.value) {
					const label = 'row' + row.id;
					<p title={label}>
						<i v-paint={label} />
					</p>
				}
				{row.id}
			</li>
		} @empty {
			<li>{'none'}</li>
		}
	</ul>
}

Object.assign(RowBranch, { directives: { paint } });

// A binding named after the directive is what vue-jsx-vapor applies.
const vMark = (el: HTMLElement) => {
	el.textContent = 'binding';
};

function BindingBranch() @{
	<div class="scope-directive-binding">
		@if (on.value) {
			const label = 'binding';
			<section title={label}>
				<i v-mark />
			</section>
		}
		{'tail'}
	</div>
}

// A component declared in the branch keeps its own directive. The branch's
// own `v-paint` then resolves in the scope, as before: one binding would
// reach both.
const childPaint = (el: HTMLElement) => {
	el.textContent = 'child';
};

function OwnerBranch() @{
	<div class="scope-directive-owner">
		@if (on.value) {
			const label = 'owner';
			function Child() @{
				<u v-paint />
			}
			Object.assign(Child, { directives: { paint: childPaint } });
			<section title={label}>
				<i v-paint={label} />
				<Child />
			</section>
		}
		{'tail'}
	</div>
}

Object.assign(OwnerBranch, { directives: { paint } });

// A render prop that another component calls resolves with that component,
// as on main.
function Caller(props: { render: () => unknown }) @{
	<div class="caller">{props.render()}</div>
}

Object.assign(Caller, { directives: { paint: childPaint } });

function RenderPropBranch() @{
	<div class="scope-directive-render">
		@if (on.value) {
			const label = 'render';
			<section title={label}>
				<Caller render={() => <q v-paint />} />
			</section>
		}
		{'tail'}
	</div>
}

Object.assign(RenderPropBranch, { directives: { paint } });

// JSX in an expression in a component's children renders in that
// component's slot, which resolves it with that component, as on main.
function Holder(props: { children?: unknown }) @{
	<div class="holder">{props.children}</div>
}

Object.assign(Holder, { directives: { paint: childPaint } });

function SlotExpressionBranch() @{
	<div class="scope-directive-slot-expression">
		@if (on.value) {
			const label = 'slot-expression';
			<section title={label}>
				<Holder>{<b v-paint />}</Holder>
			</section>
		}
		{'tail'}
	</div>
}

// A directive the branch's own statements register with the app.
let current_app: { directive(name: string, directive: unknown): unknown } | null = null;
const late = (el: HTMLElement) => {
	el.textContent = 'late';
};

function LateBranch() @{
	<div class="scope-directive-late">
		@if (on.value) {
			current_app?.directive('late', late);
			const label = 'late';
			<section title={label}>
				<i v-late />
			</section>
		}
		{'tail'}
	</div>
}

// A scope in a render prop resolves with the component that calls it, as
// the render prop's JSX does without the scope.
function RenderPropScope() @{
	<Caller
		render={() => (
			<div class="scope-directive-prop-scope">
				@if (on.value) {
					const label = 'prop';
					<i v-paint title={label} />
				}
				{'tail'}
			</div>
		)}
	/>
}

Object.assign(RenderPropScope, { directives: { paint } });

// A nested branch that doesn't show resolves nothing.
function HiddenNested() @{
	<div class="scope-directive-hidden">
		@if (on.value) {
			const shown = 1;
			<section title={String(shown)}>
				@if (shown < 0) {
					const hidden = 'h';
					<i v-unregistered title={hidden} />
				}
			</section>
		}
		{'tail'}
	</div>
}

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

	it("applies the author's directive in slot content, not the slot component's", async () => {
		const app = createVaporApp(SlotBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.wrap i')?.textContent).toBe('painted:slot');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it('applies it in a branch inside a @try body and in a loop row', async () => {
		for (const [Component, selector, text] of [
			[TryBranch, '.scope-directive-try i', 'painted:try'],
			[RowBranch, '.scope-directive-rows i', 'painted:row1'],
		] as const) {
			const app = createVaporApp(Component);
			const { warnings, errors } = track(app);
			app.mount(container);
			await nextTick();
			expect(container.querySelector(selector)?.textContent).toBe(text);
			expect(warnings).toEqual([]);
			expect(errors).toEqual([]);
			app.unmount();
		}
	});

	it('still applies a binding named after the directive', async () => {
		const app = createVaporApp(BindingBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive-binding i')?.textContent).toBe('binding');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it('leaves a component declared in the branch its own directive', async () => {
		const app = createVaporApp(OwnerBranch);
		const { errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive-owner u')?.textContent).toBe('child');
		expect(errors).toEqual([]);
		app.unmount();
	});

	it('leaves a render prop to the component that calls it', async () => {
		const app = createVaporApp(RenderPropBranch);
		const { errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.caller q')?.textContent).toBe('child');
		expect(errors).toEqual([]);
		app.unmount();
	});

	it("leaves JSX in a component's slot expression to that component", async () => {
		const app = createVaporApp(SlotExpressionBranch);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.holder b')?.textContent).toBe('child');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it("resolves after the branch's own statements", async () => {
		const app = createVaporApp(LateBranch);
		const { warnings, errors } = track(app);
		current_app = app;
		try {
			app.mount(container);
			await nextTick();
			expect(container.querySelector('.scope-directive-late i')?.textContent).toBe('late');
			expect(warnings).toEqual([]);
			expect(errors).toEqual([]);
		} finally {
			current_app = null;
			app.unmount();
		}
	});

	it('resolves a scope in a render prop with the component that calls it', async () => {
		const app = createVaporApp(RenderPropScope);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive-prop-scope i')?.textContent).toBe('child');
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});

	it("resolves nothing for a nested branch that doesn't show", async () => {
		const app = createVaporApp(HiddenNested);
		const { warnings, errors } = track(app);
		app.mount(container);
		await nextTick();
		expect(container.querySelector('.scope-directive-hidden section')).not.toBe(null);
		expect(warnings).toEqual([]);
		expect(errors).toEqual([]);
		app.unmount();
	});
});

// A branch of several nodes, or a dynamic tag, beside an expression child
// renders through `TsrxFragmentScope` (#1589, #1596), and resolves its
// directives as a `TsrxScope` branch does.
const shown = ref(true);
const tag = ref('section');
const name = ref('Ann');

function FragmentCounter() @{
	const count = ref(0);
	<button class="fragment-counter" onClick={() => count.value++}>
		{String(count.value)}
	</button>
}

function FragmentBranch() @{
	<div class="fragment-directive">
		@if (shown.value) {
			<>
				<FragmentCounter />
				<i v-paint={'fragment'} />
			</>
		}
		{name.value}
	</div>
}

Object.assign(FragmentBranch, { directives: { paint } });

function DynamicBranch() @{
	<div class="dynamic-directive">
		@if (shown.value) {
			<{tag.value} class="tag">
				<FragmentCounter />
				<i v-paint={'dynamic'} />
			</{tag.value}>
		}
		{name.value}
	</div>
}

Object.assign(DynamicBranch, { directives: { paint } });

describe('tsrx-vue a branch rendered through TsrxFragmentScope', () => {
	it.each([
		['FragmentBranch', FragmentBranch, '.fragment-directive', 'fragment'],
		['DynamicBranch', DynamicBranch, '.dynamic-directive', 'dynamic'],
	] as const)(
		'%s applies a directive its component registered and keeps its state',
		async (_, Component, host, label) => {
			shown.value = true;
			tag.value = 'section';
			name.value = 'Ann';
			const app = createVaporApp(Component);
			const { warnings, errors } = track(app);
			app.mount(container);
			await nextTick();
			expect(container.querySelector(host + ' i')?.textContent).toBe('painted:' + label);
			const button = container.querySelector('.fragment-counter') as HTMLElement;
			button.click();
			await nextTick();
			name.value = 'Bo';
			await nextTick();
			expect(container.querySelector('.fragment-counter')).toBe(button);
			expect(button.textContent).toBe('1');
			shown.value = false;
			await nextTick();
			shown.value = true;
			await nextTick();
			expect(container.querySelector(host + ' i')?.textContent).toBe('painted:' + label);
			expect(warnings).toEqual([]);
			expect(errors).toEqual([]);
			app.unmount();
		},
	);

	it.each([
		[
			'FragmentBranch',
			FragmentBranch,
			'<div class="fragment-directive"><!--[--><button class="fragment-counter">0</button><i></i><!--]-->Ann</div>',
			'.fragment-directive',
			'fragment',
		],
		[
			'DynamicBranch',
			DynamicBranch,
			'<div class="dynamic-directive"><!--[--><section class="tag"><button class="fragment-counter">0</button><i></i></section><!--]-->Ann</div>',
			'.dynamic-directive',
			'dynamic',
		],
	] as const)(
		'%s applies it as it hydrates server markup',
		async (_, Component, html, host, label) => {
			shown.value = true;
			tag.value = 'section';
			name.value = 'Ann';
			container.innerHTML = html;
			const button = container.querySelector('.fragment-counter');
			const app = createVaporSSRApp(Component);
			const { warnings, errors } = track(app);
			app.mount(container);
			await nextTick();
			expect(container.querySelector('.fragment-counter')).toBe(button);
			expect(container.querySelector(host + ' i')?.textContent).toBe('painted:' + label);
			expect(warnings).toEqual([]);
			expect(errors).toEqual([]);
			app.unmount();
		},
	);
});
