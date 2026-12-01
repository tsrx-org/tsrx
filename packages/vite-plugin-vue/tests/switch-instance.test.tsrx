import * as Vue from 'vue';
import {
	createVaporApp,
	inject,
	onScopeDispose,
	onMounted,
	onUnmounted,
	provide,
	ref,
	useAttrs,
	watchEffect,
} from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';
import { instance_computed } from '@tsrx/vue/error-boundary';
import { useMode } from './switch-instance-modes.ts';

// A lowered `@switch` runs in a `computed` whose getter Vue runs again, when
// something it read changes, before the effect that reads it makes its
// instance current. `instance_computed` makes the component current while it
// runs, so `useAttrs()`, `inject()` and another module's composable that
// calls `inject` keep working after the first update: in a component
// function (wrong since 0.5.0), an object-form setup and a `@try` body.

const n = ref(1);
const log: string[] = [];
let runs = 0;

function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="counter" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function FnAttrs() @{
	<p>
		@switch (String(useAttrs().title) + n.value) {
			@case 'T1': {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="fnattrs" />
			}
		}
	</p>
}

function FnInject() @{
	<p>
		@switch (inject('mode', 'none') + n.value) {
			@case 'M1': {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="fninject" />
			}
		}
	</p>
}

function FnMode() @{
	<p>
		@switch (useMode() + n.value) {
			@case 'M1': {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="fnmode" />
			}
		}
	</p>
}

function FnCase() @{
	<p>
		@switch (n.value) {
			@case inject('one', 0): {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="fncase" />
			}
		}
	</p>
}

const ObjAttrs = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (String(useAttrs().title) + n.value) {
					@case 'T1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="objattrs" />
					}
				}
			</p>
		);
	},
});

const ObjInject = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (inject('mode', 'none') + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="objinject" />
					}
				}
			</p>
		);
	},
});

const ObjMode = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (useMode() + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="objmode" />
					}
				}
			</p>
		);
	},
});

const ObjCase = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (n.value) {
					@case inject('one', 0): {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="objcase" />
					}
				}
			</p>
		);
	},
});

// In a `@try` body, `useAttrs()` reads the boundary's attrs, which are
// empty, as on main.
function TryAttrs() @{
	<div>
		@try {
			<p>
				@switch (Object.keys(useAttrs()).length + n.value) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="tryattrs" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

function TryInject() @{
	<div>
		@try {
			<p>
				@switch (inject('mode', 'none') + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="tryinject" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

function TryMode() @{
	<div>
		@try {
			<p>
				@switch (useMode() + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="trymode" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

function TryCase() @{
	<div>
		@try {
			<p>
				@switch (n.value) {
					@case inject('one', 0): {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="trycase" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

function counted(value: number) {
	runs++;
	return inject('mode', 'none') + value;
}

function Counted() @{
	<p>
		@switch (counted(n.value)) {
			@case 'M1': {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other'}</b>
			}
		}
	</p>
}

function Provider() @{
	provide('mode', 'M');
	provide('one', 1);
	<div>
		<FnAttrs title="T" />
		<FnInject title="T" />
		<FnMode title="T" />
		<FnCase title="T" />
		<ObjAttrs title="T" />
		<ObjInject title="T" />
		<ObjMode title="T" />
		<ObjCase title="T" />
		<TryAttrs title="T" />
		<TryInject title="T" />
		<TryMode title="T" />
		<TryCase title="T" />
	</div>
}

const rows = ref(['a', 'b']);
const disposed: string[] = [];

function disposing(row: string) {
	onScopeDispose(() => disposed.push(row));
	return n.value;
}

// Each run of the getter has an effect scope of its own, under the one the
// `computed` was made in (a row's here), stopped when it runs again.
function Rows() @{
	<ul>
		@for (const row of rows.value; key row) {
			<li>
				@switch (disposing(row)) {
					@case 1: {
						<i>{row + ' one'}</i>
					}
					@default: {
						<b>{row + ' other'}</b>
					}
				}
			</li>
		}
	</ul>
}

const tick = ref(0);
const calls: number[] = [];

function watching() {
	watchEffect(() => calls.push(tick.value));
	return n.value;
}

// A watcher the discriminant makes lives until it runs again, as in an
// expression child.
function Watching() @{
	<div>
		@try {
			<p>
				@switch (watching()) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<b>{'other'}</b>
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}

let failing: { value: unknown } | null = null;

function Failing() @{
	failing = instance_computed(() => {
		throw new Error('getter');
	});
	<i>{'failing'}</i>
}

function CountedProvider() @{
	provide('mode', 'M');
	<Counted />
}

const names = [
	'FnAttrs',
	'FnInject',
	'FnMode',
	'FnCase',
	'ObjAttrs',
	'ObjInject',
	'ObjMode',
	'ObjCase',
	'TryAttrs',
	'TryInject',
	'TryMode',
	'TryCase',
];

describe('tsrx-vue @switch whose discriminant or case test needs the component', () => {
	it('follows its value after the first update', async () => {
		n.value = 1;
		await render(Provider);
		const texts = () => Array.from(container.querySelectorAll('p'), (p) => p.textContent);
		const one = names.map(() => 'one');
		const other = names.map((name) => name.toLowerCase() + ':0');
		expect(texts()).toEqual(one);
		for (const [value, expected] of [
			[2, other],
			[3, other],
			[1, one],
			[2, other],
		] as const) {
			n.value = value;
			await flush();
			expect(texts()).toEqual(expected);
		}
		expect(container.textContent).not.toContain('caught');
	});

	it('tracks what the getter reads, restores the instance after it, and stops with the component', async () => {
		n.value = 1;
		runs = 0;
		const app = createVaporApp(CountedProvider);
		app.mount(container);
		await flush();
		expect(container.textContent).toBe('one');
		const after_mount = runs;
		n.value = 2;
		await flush();
		expect(container.textContent).toBe('other');
		expect(runs).toBe(after_mount + 1);
		// What was current before the getter ran is current again.
		expect((Vue as unknown as { currentInstance: unknown }).currentInstance).toBe(null);
		app.unmount();
		n.value = 3;
		await flush();
		expect(runs).toBe(after_mount + 1);
	});

	it("runs the getter in a scope of its own under its row's", async () => {
		n.value = 1;
		rows.value = ['a', 'b'];
		disposed.length = 0;
		await render(Rows);
		n.value = 2;
		await flush();
		expect(container.textContent).toBe('a otherb other');
		expect(disposed.sort()).toEqual(['a', 'b']);
		rows.value = ['a'];
		await flush();
		expect(disposed.sort()).toEqual(['a', 'b', 'b']);
	});

	it('restores the instance when the getter throws', async () => {
		await render(Failing);
		expect(() => failing?.value).toThrow('getter');
		expect((Vue as unknown as { currentInstance: unknown }).currentInstance).toBe(null);
	});

	it('stops what the last run of the getter made', async () => {
		n.value = 1;
		await render(Watching);
		for (const value of [2, 3]) {
			n.value = value;
			await flush();
		}
		calls.length = 0;
		tick.value++;
		await flush();
		expect(calls).toEqual([1]);
	});
});
