import {
	createComponent,
	createSSRApp,
	createVaporApp,
	createVaporSSRApp,
	defineVaporComponent as vapor_component,
	Transition,
	defineComponent,
	h,
	KeepAlive,
	onMounted,
	ref,
	Suspense,
	VaporKeepAlive,
	VaporTeleport,
	vaporInteropPlugin,
} from 'vue';
import { TsrxErrorBoundary } from '@tsrx/vue/error-boundary';

// In its own file: vue-jsx-vapor caches the component proxies it makes with
// the instance of the first app that renders them (see
// try-inline-hydration.test.tsrx).

const hydrated_n = ref(1);

function checked(value: number): number {
	if (value === 9) throw new Error('nine');
	return value;
}

function Shown(props: { n: number }) @{
	<p class="shown">{String(props.n)}</p>
}

function Counted(props: { n: number }) @{
	const count = ref(0);
	<button class="counted" onClick={() => count.value++}>
		{props.n + ':' + count.value}
	</button>
}

function CountedBody() @{
	<div>
		@try {
			<Counted n={checked(hydrated_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

function ComponentBody() @{
	<div>
		@try {
			<Shown n={checked(hydrated_n.value)} />
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					hydrated_n.value = 1;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<button class="after">{'after'}</button>
	</div>
}

function RootComponentBody() @{
	@try {
		<Shown n={checked(hydrated_n.value)} />
	} @catch (err) {
		<b class="caught">{String(err)}</b>
	}
}

// A VDOM component whose output starts with a fragment: its range runs from
// the fragment's opening comment to its closing one.
const Throws = defineComponent({
	setup: () => () => [
		h(
			'button',
			{
				class: 'throws',
				onClick() {
					throw new Error('clicked');
				},
			},
			'fail',
		),
		h('i', 'tail'),
	],
});

const SuspenseHost = defineComponent({
	setup: () => () => h(Suspense, null, { default: () => h(Throws) }),
});

function VdomBody() @{
	<div>
		@try {
			<SuspenseHost />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<em>{'after'}</em>
	</div>
}

// A component whose block is a Vapor teleport: its nodes are in the target,
// its placeholder where it renders.
function Teleported(props: { n: number }) @{
	<VaporTeleport to="#teleport-target">
		<p class="teleported">{String(props.n)}</p>
	</VaporTeleport>
}

function TeleportBody() @{
	<div>
		@try {
			<Teleported n={checked(hydrated_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<em>{'after'}</em>
	</div>
}

// The boundary's host is cached by a `VaporKeepAlive`, which moves it to its
// storage before the boundary first swaps.
const host_shown = ref(true);

function KeptHost() @{
	<section>
		@try {
			<Shown n={checked(hydrated_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</section>
}

function Other() @{
	<span class="other">{'other'}</span>
}

function KeptBody() @{
	<div>
		<VaporKeepAlive>
			@if (host_shown.value) {
				<KeptHost />
			} @else {
				<Other />
			}
		</VaporKeepAlive>
		<em>{'after'}</em>
	</div>
}

// The boundary is the branch a `VaporKeepAlive` caches: its `@if` hydrates
// its own anchor right after the end of the branch's block.
function KeptBoundary() @{
	<div>
		<VaporKeepAlive>
			@if (host_shown.value) {
				@try {
					<Counted n={checked(hydrated_n.value)} />
				} @catch (err) {
					<b class="caught">{String(err)}</b>
				}
			} @else {
				<Other />
			}
		</VaporKeepAlive>
		<em>{'after'}</em>
	</div>
}

function BoundaryOutput() @{
	@try {
		<Counted n={checked(hydrated_n.value)} />
	} @catch (err) {
		<b class="caught">{String(err)}</b>
	}
}

function KeptBoundaryOutput() @{
	<div>
		<VaporKeepAlive>
			@if (host_shown.value) {
				<BoundaryOutput />
			} @else {
				<Other />
			}
		</VaporKeepAlive>
		<em>{'after'}</em>
	</div>
}

// The boundary is the branch of a plain `@if`, with no `KeepAlive`: the
// `@if` hydrates its anchor right after the end of the branch's block too.
function IfBoundary() @{
	<div>
		@if (host_shown.value) {
			@try {
				<Counted n={checked(hydrated_n.value)} />
			} @catch (err) {
				<b class="caught">{String(err)}</b>
			}
		} @else {
			<Other />
		}
		<em>{'after'}</em>
	</div>
}

// Boundaries called as plain functions, one inside the other, in a VDOM
// `KeepAlive` inside a `Transition`: the outer one wraps the inner one's block.
function PlainBody() @{
	<p class="plain">{'body'}</p>
}

const NestedCalls = vapor_component(() =>
	TsrxErrorBoundary({
		content: () =>
			TsrxErrorBoundary({
				content: () => createComponent(PlainBody as any),
				fallback: () => document.createElement('b'),
			}),
		fallback: () => document.createElement('i'),
	}),
);

const OtherVdom = defineComponent({ setup: () => () => h('b', { class: 'other' }, 'other') });

const KeptCalls = defineComponent({
	setup: () => () =>
		h(
			Transition,
			{ css: false },
			{
				default: () => h(KeepAlive, null, [host_shown.value ? h(NestedCalls) : h(OtherVdom)]),
			},
		),
});

// Client-only, a body whose component renders no nodes: the boundary's
// fragment keeps its anchor, the only node the `@catch` can replace.
const empty_n = ref(1);

function NoNodes(props: { n: number }) {
	void props.n;
	return [] as any;
}

function NoNodesBody() @{
	<div>
		@try {
			<NoNodes n={checked(empty_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// Client-only, a body that is a fragment of Vue's own keeps its anchor.
const late_shown = ref(false);

function LateIfBody() @{
	<div>
		@try {
			<p v-if={late_shown.value} class="late">
				{'late'}
			</p>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

function TeleportedBody() @{
	<div>
		@try {
			<VaporTeleport to="#late-target">
				<p class="teleported">{'teleported'}</p>
			</VaporTeleport>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

// A VDOM host whose own VDOM child changes its root element before the
// boundary first swaps: the nodes the host's fragment holds go stale.
const child_root_p = ref(true);

const SwitchingChild = defineComponent({
	setup: () => () =>
		child_root_p.value ? h('p', { class: 'vp' }, 'P') : h('span', { class: 'vs' }, 'S'),
});

const StaleHost = defineComponent({
	props: ['n'],
	setup: () => () => h(SwitchingChild),
});

// The same, with the child changing its root as it mounts.
const mounted_root_p = ref(true);

const MountSwitchingChild = defineComponent({
	setup() {
		onMounted(() => {
			mounted_root_p.value = false;
		});
		return () =>
			mounted_root_p.value ? h('p', { class: 'vp' }, 'P') : h('span', { class: 'vs' }, 'S');
	},
});

const MountStaleHost = defineComponent({
	props: ['n'],
	setup: () => () => h(MountSwitchingChild),
});

function MountStaleBody() @{
	<div>
		@try {
			<MountStaleHost n={checked(hydrated_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<em>{'after'}</em>
	</div>
}

function StaleBody() @{
	<div>
		@try {
			<StaleHost n={checked(hydrated_n.value)} />
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
		<em>{'after'}</em>
	</div>
}

// A pending `Suspense` holds the boundary's mounted hook back until an async
// sibling resolves; by then the VDOM host's child has cached the server's
// node in its `KeepAlive`'s storage.
const keep_shown = ref(true);
const async_resolvers: Array<() => void> = [];

const KeptA = defineComponent({ setup: () => () => h('p', { class: 'va' }, 'A') });
const KeptB = defineComponent({ setup: () => () => h('span', { class: 'vb' }, 'B') });
const InnerKeep = defineComponent({
	setup: () => () => h(KeepAlive, null, [keep_shown.value ? h(KeptA) : h(KeptB)]),
});
const KeepingHost = defineComponent({
	props: ['n'],
	setup: () => () => h(InnerKeep),
});
const AsyncSibling = defineComponent({
	async setup() {
		await new Promise<void>((resolve) => async_resolvers.push(resolve));
		return () => h('u', 'done');
	},
});

function PendingKeepBody() @{
	@try {
		<section>
			<AsyncSibling />
			<div class="inner">
				@try {
					<KeepingHost n={checked(hydrated_n.value)} />
				} @catch (err) {
					<b class="caught">{String(err)}</b>
				}
			</div>
		</section>
	} @pending {
		<s>{'wait'}</s>
	}
}

function text(selector: string): string | null | undefined {
	return container.querySelector(selector)?.textContent;
}

async function hydrate(component: any, html: string, interop = false) {
	container.innerHTML = html;
	const handled: string[] = [];
	const app = createVaporSSRApp(component);
	if (interop) app.use(vaporInteropPlugin);
	app.config.errorHandler = (error) => {
		handled.push(String(error));
	};
	app.mount(container);
	await flush();
	return { app, handled };
}

describe('tsrx-vue a component that is a @try body’s whole output, after hydration', () => {
	it('follows its props, shows the @catch, and renders it again after a reset', async () => {
		hydrated_n.value = 1;
		const { app, handled } = await hydrate(
			ComponentBody,
			'<div><p class="shown">1</p><button class="after">after</button></div>',
		);
		const after = container.querySelector('.after');
		try {
			expect(text('.shown')).toBe('1');

			hydrated_n.value = 2;
			await flush();
			expect(container.innerHTML).toBe(
				'<div><p class="shown">2</p><button class="after">after</button></div>',
			);

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML).toBe(
				'<div><b class="caught">Error: nine</b><button class="after">after</button></div>',
			);

			(container.querySelector('.caught') as HTMLElement).click();
			await flush();
			expect(container.innerHTML).toBe(
				'<div><p class="shown">1</p><button class="after">after</button></div>',
			);
			expect(container.querySelector('.after')).toBe(after);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('follows its props at the root of the component', async () => {
		hydrated_n.value = 1;
		const { app, handled } = await hydrate(RootComponentBody, '<p class="shown">1</p>');
		try {
			hydrated_n.value = 2;
			await flush();
			expect(container.innerHTML).toBe('<p class="shown">2</p>');

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML).toBe('<b class="caught">Error: nine</b>');
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('replaces a VDOM component whose output is a fragment', async () => {
		const { app, handled } = await hydrate(
			VdomBody,
			'<div><!--[--><button class="throws">fail</button><i>tail</i><!--]--><em>after</em></div>',
			true,
		);
		try {
			(container.querySelector('.throws') as HTMLElement).click();
			await flush();
			expect(container.innerHTML).toBe(
				'<div><b class="caught">Error: clicked</b><em>after</em></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('renders the @catch where a teleported component was, not in its target', async () => {
		hydrated_n.value = 1;
		const target = document.createElement('div');
		target.id = 'teleport-target';
		target.innerHTML =
			'<!--teleport start anchor--><p class="teleported">1</p><!--teleport anchor-->';
		document.body.append(target);
		const { app, handled } = await hydrate(
			TeleportBody,
			'<div><!--teleport start--><!--teleport end--><em>after</em></div>',
		);
		try {
			hydrated_n.value = 2;
			await flush();
			expect(target.innerHTML.replace(/<!--.*?-->/g, '')).toBe('<p class="teleported">2</p>');

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
				'<div><b class="caught">Error: nine</b><em>after</em></div>',
			);
			expect(target.innerHTML.replace(/<!--.*?-->/g, '')).toBe('');
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
			target.remove();
		}
	});

	it('updates its props in place, keeping its state', async () => {
		hydrated_n.value = 1;
		const { app, handled } = await hydrate(
			CountedBody,
			'<div><button class="counted">1:0</button></div>',
		);
		const button = container.querySelector('.counted');
		try {
			(button as HTMLElement).click();
			await flush();
			hydrated_n.value = 2;
			await flush();
			expect(container.innerHTML).toBe('<div><button class="counted">2:1</button></div>');
			expect(container.querySelector('.counted')).toBe(button);

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML).toBe('<div><b class="caught">Error: nine</b></div>');
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("swaps in a KeepAlive's storage when its host was put away before the first swap", async () => {
		hydrated_n.value = 1;
		host_shown.value = true;
		const { app, handled } = await hydrate(
			KeptBody,
			'<div><section><p class="shown">1</p></section><em>after</em></div>',
		);
		try {
			host_shown.value = false;
			await flush();
			hydrated_n.value = 2;
			await flush();
			host_shown.value = true;
			await flush();
			expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
				'<div><section><p class="shown">2</p></section><em>after</em></div>',
			);

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe(
				'<div><section><b class="caught">Error: nine</b></section><em>after</em></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	// As client-only, the boundary that is the branch itself renders its body
	// again as the branch comes back (`1` clicks then `0`).
	it.each([
		['a VaporKeepAlive branch', KeptBoundary, '0'],
		['an @if branch', IfBoundary, '0'],
		["the whole output of a VaporKeepAlive branch's component", KeptBoundaryOutput, '1'],
	] as const)(
		'hydrates a boundary that is %s, then switches it',
		async (_name, component, clicks) => {
			hydrated_n.value = 1;
			host_shown.value = true;
			const { app, handled } = await hydrate(
				component,
				'<div><button class="counted">1:0</button><em>after</em></div>',
				true,
			);
			const counted = container.querySelector('.counted');
			const strip = () => container.innerHTML.replace(/<!--.*?-->/g, '');
			try {
				expect(handled).toEqual([]);
				(counted as HTMLElement).click();
				hydrated_n.value = 2;
				await flush();
				expect(container.querySelector('.counted')).toBe(counted);
				expect(strip()).toBe('<div><button class="counted">2:1</button><em>after</em></div>');

				host_shown.value = false;
				await flush();
				expect(strip()).toBe('<div><span class="other">other</span><em>after</em></div>');

				host_shown.value = true;
				await flush();
				expect(strip()).toBe(
					`<div><button class="counted">2:${clicks}</button><em>after</em></div>`,
				);

				hydrated_n.value = 9;
				await flush();
				expect(strip()).toBe('<div><b class="caught">Error: nine</b><em>after</em></div>');
				expect(handled).toEqual([]);
			} finally {
				app.unmount();
			}
		},
	);

	it('switches a VDOM KeepAlive away from nested plain-function boundaries it hydrated', async () => {
		host_shown.value = true;
		container.innerHTML = '<p class="plain">body</p>';
		const handled: string[] = [];
		const app = createSSRApp(KeptCalls).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		try {
			app.mount(container);
			await flush();
			host_shown.value = false;
			await flush();
			expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe('<b class="other">other</b>');
			host_shown.value = true;
			await flush();
			expect(container.innerHTML.replace(/<!--.*?-->/g, '')).toBe('<p class="plain">body</p>');
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it("leaves a client-only body that is Vue's own fragment its anchor", async () => {
		late_shown.value = false;
		const target = document.createElement('div');
		target.id = 'late-target';
		document.body.append(target);
		const handled: string[] = [];
		for (const component of [LateIfBody, TeleportedBody]) {
			const app = createVaporApp(component);
			app.config.errorHandler = (error) => {
				handled.push(String(error));
			};
			try {
				app.mount(container);
				await flush();
				late_shown.value = true;
				await flush();
			} finally {
				app.unmount();
			}
		}
		target.remove();
		expect(handled).toEqual([]);
	});

	it('shows the @catch of a client-only body whose component renders no nodes', async () => {
		empty_n.value = 1;
		const app = createVaporApp(NoNodesBody);
		try {
			app.mount(container);
			await flush();
			empty_n.value = 9;
			await flush();
			expect(text('.caught')).toBe('Error: nine');
		} finally {
			app.unmount();
		}
	});

	it('shows a v-if body that a client-only mount rendered empty once it turns true', async () => {
		late_shown.value = false;
		const app = createVaporApp(LateIfBody);
		try {
			app.mount(container);
			await flush();
			late_shown.value = true;
			await flush();
			expect(text('.late')).toBe('late');
		} finally {
			app.unmount();
		}
	});

	it('replaces a VDOM host whose child changed its root before the first swap', async () => {
		hydrated_n.value = 1;
		child_root_p.value = true;
		const { app, handled } = await hydrate(
			StaleBody,
			'<div><p class="vp">P</p><em>after</em></div>',
			true,
		);
		try {
			child_root_p.value = false;
			await flush();
			expect(container.innerHTML).toBe('<div><span class="vs">S</span><em>after</em></div>');

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML).toBe(
				'<div><b class="caught">Error: nine</b><em>after</em></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('replaces a VDOM host whose child changes its root as it mounts', async () => {
		hydrated_n.value = 1;
		mounted_root_p.value = true;
		const { app, handled } = await hydrate(
			MountStaleBody,
			'<div><p class="vp">P</p><em>after</em></div>',
			true,
		);
		try {
			expect(container.innerHTML).toBe('<div><span class="vs">S</span><em>after</em></div>');

			hydrated_n.value = 9;
			await flush();
			expect(container.innerHTML).toBe(
				'<div><b class="caught">Error: nine</b><em>after</em></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
		expect(container.childNodes.length).toBe(0);
	});

	it('swaps in a container that is not in the document', async () => {
		hydrated_n.value = 1;
		const detached = document.createElement('div');
		detached.innerHTML = '<div><p class="shown">1</p><button class="after">after</button></div>';
		const app = createVaporSSRApp(ComponentBody);
		const handled: string[] = [];
		app.config.errorHandler = (error) => {
			handled.push(String(error));
		};
		app.mount(detached);
		await flush();
		try {
			hydrated_n.value = 9;
			await flush();
			expect(detached.innerHTML).toBe(
				'<div><b class="caught">Error: nine</b><button class="after">after</button></div>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('swaps where the nodes are after a pending Suspense held its mount back', async () => {
		hydrated_n.value = 1;
		keep_shown.value = true;
		const { app, handled } = await hydrate(
			PendingKeepBody,
			'<section><u>done</u><div class="inner"><p class="va">A</p></div></section>',
			true,
		);
		try {
			keep_shown.value = false;
			await flush();
			for (const resolve of async_resolvers.splice(0)) resolve();
			await flush();
			expect(text('.inner')).toBe('B');

			hydrated_n.value = 9;
			await flush();
			expect(container.querySelector('.inner')?.innerHTML).toBe(
				'<b class="caught">Error: nine</b>',
			);
			expect(handled).toEqual([]);
		} finally {
			app.unmount();
		}
	});
});
