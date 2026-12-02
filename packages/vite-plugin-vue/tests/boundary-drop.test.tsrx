import { createVaporApp, onScopeDispose, onUnmounted, ref, template, watch } from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';
import { TsrxErrorBoundary } from '@tsrx/vue/error-boundary';

// What a `@try` body set up before it threw, or before a component in it
// threw, goes with the body: the @catch shows alone.

const log: string[] = [];
const n = ref(1);
const signal = ref(0);

function pick(): number {
	log.push('eval ' + n.value);
	if (n.value === 9) throw new Error('nine');
	return n.value;
}

function Counter(props: { label: string }) @{
	onUnmounted(() => log.push('unmount ' + props.label));
	log.push('mount ' + props.label);
	<i>{props.label}</i>
}

function Watcher() @{
	watch(signal, () => log.push('watch ' + signal.value), { flush: 'sync' });
	<u />
}

function html(selector: string): string | undefined {
	return container.querySelector(selector)?.innerHTML.replace(/<!--[^]*?-->/g, '');
}

function fail(message: string): never {
	throw new Error(message);
}

// A sibling throws as the body first renders.
function SiblingThrows() @{
	<div>
		@try {
			<section>
				<p>
					@switch (pick()) {
						@case 1: {
							<b>{'one'}</b>
						}
						@default: {
							<Counter label="other" />
						}
					}
				</p>
				<Watcher />
				<span>{fail('sibling')}</span>
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// The body's own `@switch` throws as it first renders; `reset` renders it again.
function SwitchThrows() @{
	<div>
		@try {
			<p class="body">
				@switch (pick()) {
					@case 1: {
						<b>{'one'}</b>
					}
					@default: {
						<Counter label="other" />
					}
				}
			</p>
		} @catch (err, reset) {
			<button class="caught" onClick={reset}>
				{String(err)}
			</button>
		}
	</div>
}

let open!: () => void;

const Slow = defineVaporComponent({
	setup() {
		log.push('slow setup');
		onUnmounted(() => log.push('slow unmounted'));
		return new Promise<void>((resolve) => (open = resolve)).then(() => {
			log.push('slow settled');
			return template('<i class="slow">slow</i>')();
		});
	},
});

// A component the pending `Suspense` waits for, then a throw, in one element.
function PendingThrows() @{
	<div>
		@try {
			<section>
				<Slow />
				<p>
					@switch (pick()) {
						@case 1: {
							<b>{'one'}</b>
						}
						@default: {
							<Counter label="other" />
						}
					}
				</p>
				<span>{fail('pending sibling')}</span>
			</section>
		} @pending {
			<s class="wait">{'wait'}</s>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// A boundary called as a plain function has no instance of its own: what
// stopping its dropped body throws is reported from the component around it.
const PlainCallCleanup = defineVaporComponent(() =>
	TsrxErrorBoundary({
		content() {
			onScopeDispose(() => {
				throw new Error('plain cleanup');
			});
			throw new Error('plain body');
		},
		fallback: (error: unknown) => <p class="plain-caught">{String(error)}</p>,
	}),
);

describe('tsrx-vue a @try body dropped for its @catch', () => {
	let handled: string[];
	let app: ReturnType<typeof createVaporApp> | null;

	function start(component: unknown) {
		handled = [];
		app = createVaporApp(component as Parameters<typeof createVaporApp>[0]);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(container);
	}

	beforeEach(() => {
		log.length = 0;
		n.value = 1;
		signal.value = 0;
		app = null;
	});

	afterEach(() => {
		app?.unmount();
	});

	it('stops what the body set up before a sibling threw', async () => {
		start(SiblingThrows);
		await flush();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: sibling');
		expect(log).toEqual(['eval 1']);
		log.length = 0;

		n.value = 2;
		await flush();
		signal.value++;
		await flush();
		n.value = 9;
		await flush();
		expect(log).toEqual([]);
		expect(html('div')).toBe('<b class="caught">Error: sibling</b>');
		expect(handled).toEqual([]);
	});

	it("stops the body's own @switch after it threw, until reset renders it again", async () => {
		n.value = 9;
		start(SwitchThrows);
		await flush();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: nine');
		log.length = 0;

		n.value = 2;
		await flush();
		n.value = 9;
		await flush();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);

		n.value = 2;
		(container.querySelector('.caught') as HTMLElement).click();
		await flush();
		expect(html('.body')).toBe('<i>other</i>');
		expect(log).toEqual(['eval 2', 'mount other']);
		log.length = 0;
		n.value = 1;
		await flush();
		expect(html('.body')).toBe('<b>one</b>');
		expect(log).toEqual(['eval 1', 'unmount other']);
		expect(handled).toEqual([]);
	});

	// Stopping the body would unmount `Slow`, which the Suspense then never
	// counts down: the body is paused, and stops when the boundary goes.
	it('lets a pending Suspense count down a component of the dropped body', async () => {
		start(PendingThrows);
		await flush();
		expect(container.querySelector('.wait')?.textContent).toBe('wait');
		expect(log).toEqual(['slow setup', 'eval 1']);
		log.length = 0;

		// Paused while the Suspense waits.
		n.value = 2;
		await flush();
		expect(log).toEqual([]);

		open();
		await flush();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await flush();
		expect(container.querySelector('.caught')?.textContent).toBe('Error: pending sibling');
		expect(container.querySelector('.slow')).toBeNull();
		expect(log).toEqual(['slow settled']);
		log.length = 0;

		n.value = 3;
		await flush();
		expect(log).toEqual([]);
		expect(handled).toEqual([]);

		app?.unmount();
		app = null;
		expect(log).toEqual(['slow unmounted']);
	});

	it('reports what stopping the body of a boundary called as a plain function throws', async () => {
		start(PlainCallCleanup);
		await flush();
		expect(container.querySelector('.plain-caught')?.textContent).toBe('Error: plain body');
		expect(handled).toEqual(['Error: plain cleanup']);
	});
});
