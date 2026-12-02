import { createVaporSSRApp, ref } from 'vue';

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

function text(selector: string): string | null | undefined {
	return container.querySelector(selector)?.textContent;
}

async function hydrate(component: any, html: string) {
	container.innerHTML = html;
	const handled: string[] = [];
	const app = createVaporSSRApp(component);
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
		expect(container.innerHTML).toBe('');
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
		expect(container.innerHTML).toBe('');
	});
});
