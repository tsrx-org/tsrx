import * as Vue from 'vue';
import {
	computed,
	createVaporApp,
	getCurrentScope,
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
import { instance_computed } from '@tsrx/vue/instance-computed';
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

// A cleanup the discriminant registered that throws, once, for the run
// with `v = 2`.
function risky(v: number) {
	onScopeDispose(() => {
		if (v === 2) throw new Error('cleanup ' + v);
	});
	return v;
}

function Risky() @{
	<p>
		@switch (risky(n.value)) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other ' + n.value}</b>
			}
		}
	</p>
}

function TryRisky() @{
	<div>
		@try {
			<p>
				@switch (risky(n.value)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<b>{'other'}</b>
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

// The run for `v = 2` registers a cleanup that throws, and the
// discriminant throws itself for `v = 9`.
function both(v: number) {
	onScopeDispose(() => {
		if (v === 2) throw new Error('cleanup ' + v);
	});
	if (v === 9) throw new Error('disc ' + v);
	return v;
}

function Both() @{
	<p>
		@switch (both(n.value)) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other ' + n.value}</b>
			}
		}
	</p>
}

function TryBoth() @{
	<div>
		@try {
			<p>
				@switch (both(n.value)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<b>{'other'}</b>
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

const users = ref(0);
const users_source = ref(1);
let users_made = 0;
const users_held = computed(() => ({ made: ++users_made, of: users_source.value }));
let cleanup_reads: () => void = () => {};
let user_runs = 0;

// A composable that counts its users, say.
function use_counted(value: number) {
	user_runs++;
	onScopeDispose(() => cleanup_reads());
	return value;
}

let cleanup_scope: ReturnType<typeof getCurrentScope>;

function CleanupReads() @{
	cleanup_scope = getCurrentScope();
	<p>
		@switch (use_counted(n.value)) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other'}</b>
			}
		}
	</p>
}

let held_before: unknown;

// Reads in the discriminant what only an earlier run's cleanup read.
function same_as_held() {
	const value = n.value;
	onScopeDispose(() => {
		if (value === 1) held_before = users_held.value;
	});
	return value < 3 || users_held.value === held_before;
}

function CleanupReadsThenGetter() @{
	<p>
		@switch (same_as_held()) {
			@case true: {
				<i>{'same'}</i>
			}
			@default: {
				<b>{'changed'}</b>
			}
		}
	</p>
}

let failing: { value: unknown } | null = null;

function Failing() @{
	failing = instance_computed((): number => {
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

	it.each([
		['reads', () => void users.value, 0],
		['writes', () => void users.value--, -1],
	])("doesn't follow a ref that the last run's cleanup %s", async (_, cleanup, change) => {
		n.value = 1;
		users.value = 10;
		user_runs = 0;
		cleanup_reads = cleanup;
		await render(CleanupReads);
		expect(user_runs).toBe(1);
		n.value = 2;
		await flush();
		expect(container.textContent).toBe('other');
		expect(user_runs).toBe(2);
		expect(users.value).toBe(10 + change);
		users.value = 20;
		await flush();
		expect(user_runs).toBe(2);
		n.value = 1;
		await flush();
		expect(container.textContent).toBe('one');
		expect(user_runs).toBe(3);
		expect(users.value).toBe(20 + change);
	});

	it("keeps the value of a computed that only the last run's cleanup reads", async () => {
		n.value = 1;
		// It's made again when it's next read.
		users_source.value++;
		users_made = 0;
		cleanup_reads = () => void users_held.value;
		await render(CleanupReads);
		for (const value of [2, 3, 4]) {
			n.value = value;
			await flush();
		}
		expect(users_made).toBe(1);
	});

	it("keeps that value for a run that reads it after an earlier run's cleanup did", async () => {
		n.value = 1;
		// It's made again when it's next read.
		users_source.value++;
		users_made = 0;
		await render(CleanupReadsThenGetter);
		for (const value of [2, 3]) {
			n.value = value;
			await flush();
		}
		expect(container.textContent).toBe('same');
		expect(users_made).toBe(1);
	});

	it('leaves nothing following what a cleanup read when the last one throws as the component unmounts', async () => {
		n.value = 1;
		let throws = false;
		cleanup_reads = () => {
			void users.value;
			if (throws) throw new Error('unmount cleanup');
		};
		const app = createVaporApp(CleanupReads);
		app.config.errorHandler = () => {};
		app.mount(container);
		n.value = 2;
		await flush();
		const followers = () => (users as unknown as { subs?: unknown }).subs;
		expect(followers()).toBeDefined();
		throws = true;
		expect(() => app.unmount()).toThrow('unmount cleanup');
		expect(followers()).toBeUndefined();
	});

	it("keeps one effect for the last run's cleanup, however often it runs", async () => {
		n.value = 1;
		cleanup_reads = () => void users.value;
		await render(CleanupReads);
		const held = () => {
			let count = 0;
			let link = (cleanup_scope as unknown as { deps?: { nextDep?: unknown } }).deps;
			for (; link; link = link.nextDep as typeof link) count++;
			return count;
		};
		n.value = 2;
		await flush();
		const after_one = held();
		expect(after_one).toBeGreaterThan(0);
		for (let value = 3; value < 20; value++) {
			n.value = value;
			await flush();
		}
		expect(held()).toBe(after_one);
	});

	it("handles a throw from the last run's cleanup as a throw in the switch", async () => {
		n.value = 1;
		const errors: string[] = [];
		const app = createVaporApp(Risky);
		app.config.errorHandler = (error) => {
			errors.push((error as Error).message);
		};
		app.mount(container);
		const seen: string[] = [];
		try {
			for (const value of [2, 3, 4, 1, 5]) {
				n.value = value;
				await flush();
				seen.push(container.textContent ?? '');
			}
		} finally {
			app.unmount();
		}
		// The throw goes to the app's handler, the case picked before stays for
		// that run, and the switch keeps following `n`.
		expect(errors).toEqual(['cleanup 2']);
		expect(seen).toEqual(['other 2', 'other 3', 'other 4', 'one', 'other 5']);
	});

	it("sends a throw from the last run's cleanup in a @try body to its @catch", async () => {
		n.value = 1;
		await render(TryRisky);
		for (const value of [2, 3]) {
			n.value = value;
			await flush();
		}
		expect(container.textContent).toBe('caught cleanup 2');
	});

	it("reports both a throw from the last run's cleanup and one in the switch", async () => {
		n.value = 1;
		const errors: string[] = [];
		const app = createVaporApp(Both);
		app.config.errorHandler = (error) => {
			errors.push((error as Error).message);
		};
		app.mount(container);
		const seen: string[] = [];
		try {
			for (const value of [2, 9, 1]) {
				n.value = value;
				await flush();
				seen.push(container.textContent ?? '');
			}
		} finally {
			app.unmount();
		}
		expect(errors).toEqual(['cleanup 2', 'disc 9']);
		expect(seen).toEqual(['other 2', 'other 9', 'one']);
	});

	it("sends a @try body's cleanup throw and switch throw in the same run to its @catch", async () => {
		n.value = 1;
		const errors: string[] = [];
		const app = createVaporApp(TryBoth);
		app.config.errorHandler = (error) => {
			errors.push((error as Error).message);
		};
		app.mount(container);
		try {
			for (const value of [2, 9]) {
				n.value = value;
				await flush();
			}
			// Both reach the `@catch`, which shows the last.
			expect(container.textContent).toBe('caught disc 9');
			expect(errors).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('keeps following its value when nothing handles the two throws', async () => {
		n.value = 1;
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
		const thrown: string[] = [];
		const app = createVaporApp(Both);
		app.mount(container);
		try {
			for (const value of [2, 9, 1]) {
				n.value = value;
				await flush().catch((error: Error) => thrown.push(error.message));
			}
			// Vue throws the switch's, unhandled, in development, and logs the
			// cleanup's, which can't leave the getter.
			expect(thrown).toEqual(['disc 9']);
			expect(logged.mock.calls.some((call) => (call[0] as Error)?.message === 'cleanup 2')).toBe(
				true,
			);
			expect(container.textContent).toBe('one');
		} finally {
			app.unmount();
			logged.mockRestore();
			warned.mockRestore();
		}
	});
});
