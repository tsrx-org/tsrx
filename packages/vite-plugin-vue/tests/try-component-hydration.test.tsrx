import {
	createVaporSSRApp,
	defineComponent,
	h,
	ref,
	Suspense,
	VaporTeleport,
	vaporInteropPlugin,
} from 'vue';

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
});
