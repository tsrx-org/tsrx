import { createVaporSSRApp, inject, onMounted, onUnmounted, provide, ref } from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';
import { inject as lookup } from './switch-instance-modes.ts';

// In its own file, as element-switch-hydration.test.tsrx is. The components
// are the ones `vapor-for-ssr.test.js` renders on the server, and
// `server_markup` is what it renders for each value of `n`.

const n = ref(1);
const life = { mounted: 0, unmounted: 0 };

function CaseCounter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => life.mounted++);
	onUnmounted(() => life.unmounted++);
	<button class="counter" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function pick(value: number) {
	if (value === 9) throw new Error('nine');
	return value;
}

function Tried(props: { n: number }) @{
	<div>
		@try {
			const label = 'try';
			<p title={label}>
				@switch (pick(props.n)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<CaseCounter label="other" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}

const Obj = defineVaporComponent({
	props: ['n'],
	setup(props: { n: number }) {
		return (
			<p>
				@switch (props.n) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<CaseCounter label="other" />
					}
				}
			</p>
		);
	},
});

// `inject()` in the discriminant of a component function's `@switch`: the
// getter runs with the component current, also after an update.
function Injected(props: { n: number }) @{
	<p>
		@switch (inject('mode', 'none') + props.n) {
			@case 'M1': {
				<i>{'one'}</i>
			}
			@default: {
				<CaseCounter label="other" />
			}
		}
	</p>
}

// A local function named `watch` and an `inject` that isn't Vue's lower as
// any other call does.
function watch(value: number) {
	return value;
}

function Local(props: { n: number }) @{
	<p>
		@switch (watch(props.n) + lookup('')) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<CaseCounter label="other" />
			}
		}
	</p>
}

function InjectedHost() @{
	provide('mode', 'M');
	<Injected n={n.value} />
}

function LocalHost() @{
	<Local n={n.value} />
}

function TriedHost() @{
	<Tried n={n.value} />
}

function ObjHost() @{
	<Obj n={n.value} />
}

const hosts = {
	Tried: TriedHost,
	Obj: ObjHost,
	Injected: InjectedHost,
	Local: LocalHost,
} as const;

type Shape = keyof typeof hosts;

const server_markup = {
	Tried: {
		1: '<div><p title="try"><i>one</i></p></div>',
		2: '<div><p title="try"><button class="counter">other:0</button></p></div>',
	},
	Obj: { 1: '<p><i>one</i></p>', 2: '<p><button class="counter">other:0</button></p>' },
	Injected: { 1: '<p><i>one</i></p>', 2: '<p><button class="counter">other:0</button></p>' },
	Local: { 1: '<p><i>one</i></p>', 2: '<p><button class="counter">other:0</button></p>' },
} as const;

const shown = {
	Tried: { 1: 'one', 2: 'other:0', 3: 'other:0' },
	Obj: { 1: 'one', 2: 'other:0', 3: 'other:0' },
	Injected: { 1: 'one', 2: 'other:0', 3: 'other:0' },
	Local: { 1: 'one', 2: 'other:0', 3: 'other:0' },
} as const;

const cases = (Object.keys(hosts) as Shape[]).flatMap((shape) =>
	([1, 2] as const).map((start) => [shape, start] as const),
);

describe('tsrx-vue hydrating a lowered @switch', () => {
	beforeEach(() => {
		life.mounted = 0;
		life.unmounted = 0;
	});

	it.each(cases)('hydrates %s rendered for n = %i, then follows n', async (shape, start) => {
		n.value = start;
		container.innerHTML = server_markup[shape][start];
		const server_nodes = Array.from(container.querySelectorAll('*'));
		const errors: unknown[] = [];
		const warnings: string[] = [];
		const app = createVaporSSRApp(hosts[shape]);
		app.config.errorHandler = (error) => {
			errors.push(error);
		};
		app.config.warnHandler = (message) => {
			warnings.push(message);
		};
		try {
			app.mount(container);
			await flush();
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
			// The server's nodes are kept.
			const hydrated_nodes = Array.from(container.querySelectorAll('*'));
			expect(hydrated_nodes.length).toBe(server_nodes.length);
			hydrated_nodes.forEach((node, index) => expect(node).toBe(server_nodes[index]));
			expect(container.textContent).toBe(shown[shape][start]);

			for (const next of [1, 2, 3, 1] as const) {
				n.value = next;
				await flush();
				expect(container.textContent).toBe(shown[shape][next]);
			}
			// The case keeps its state while it stays picked.
			n.value = 2;
			await flush();
			(container.querySelector('.counter') as HTMLElement).click();
			await flush();
			const button = container.querySelector('.counter');
			n.value = 3;
			await flush();
			expect(container.querySelector('.counter')).toBe(button);
			expect(container.textContent).toBe('other:1');
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('sends a throw in the @switch to the @catch around it', async () => {
		n.value = 2;
		container.innerHTML = server_markup.Tried[2];
		const errors: unknown[] = [];
		const app = createVaporSSRApp(TriedHost);
		app.config.errorHandler = (error) => {
			errors.push(error);
		};
		try {
			app.mount(container);
			await flush();
			n.value = 9;
			await flush();
			expect(container.textContent).toBe('caught');
			expect(errors).toEqual([]);
			expect(life).toEqual({ mounted: 1, unmounted: 1 });
		} finally {
			app.unmount();
		}
	});
});
