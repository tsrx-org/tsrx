import { createVaporSSRApp, ref } from 'vue';

// A @try body that is a fragment renders through `TsrxFragmentErrorBoundary`,
// which Vapor's hydration lets claim the `<!--[-->` range the server renders
// around the fragment. In its own file: vue-jsx-vapor caches the component
// proxies it makes with the instance of the first app that renders them (see
// try-inline-hydration.test.tsrx).

const n = ref(1);

function checked(value: number): number {
	if (value === 9) throw new Error('nine');
	return value;
}

function Counted(props: { n: number }) @{
	const count = ref(0);
	<button class="counted" onClick={() => count.value++}>
		{props.n + ':' + count.value}
	</button>
}

function Components() @{
	<div>
		@try {
			<>
				<Counted n={checked(n.value)} />
				<Counted n={n.value + 10} />
			</>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					n.value = 1;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<em>{'after'}</em>
	</div>
}

function Elements() @{
	<div>
		@try {
			<>
				<p class="first">{String(checked(n.value))}</p>
				<Counted n={n.value + 10} />
			</>
		} @catch (err, reset) {
			<b
				class="caught"
				onClick={() => {
					n.value = 1;
					reset();
				}}
			>
				{String(err)}
			</b>
		}
		<em>{'after'}</em>
	</div>
}

function Nested() @{
	<div>
		@try {
			<>
				@try {
					<>
						<Counted n={checked(n.value)} />
						<i>{'in'}</i>
					</>
				} @catch (err, reset) {
					<b
						class="caught"
						onClick={() => {
							n.value = 1;
							reset();
						}}
					>
						{String(err)}
					</b>
				}
				<p class="out">{'out'}</p>
			</>
		} @catch (err) {
			<b class="outer">{String(err)}</b>
		}
		<em>{'after'}</em>
	</div>
}

const cases = [
	[
		'components',
		Components,
		'<!--[--><button class="counted">1:0</button><button class="counted">11:0</button><!--]-->',
		'<button class="counted">2:1</button><button class="counted">12:0</button>',
		'<button class="counted">1:0</button><button class="counted">11:0</button>',
	],
	[
		'an element and a component',
		Elements,
		'<!--[--><p class="first">1</p><button class="counted">11:0</button><!--]-->',
		'<p class="first">2</p><button class="counted">12:1</button>',
		'<p class="first">1</p><button class="counted">11:0</button>',
	],
	[
		'a @try with a fragment body, and an element',
		Nested,
		'<!--[--><!--[--><button class="counted">1:0</button><i>in</i><!--]--><p class="out">out</p><!--]-->',
		'<button class="counted">2:1</button><i>in</i><p class="out">out</p>',
		'<button class="counted">1:0</button><i>in</i><p class="out">out</p>',
	],
] as const;

describe('tsrx-vue a @try body that is a fragment, after hydration', () => {
	it.each(cases)(
		'hydrates a fragment of %s, follows it, shows the @catch and resets',
		async (_name, component, markup, updated, reset) => {
			n.value = 1;
			container.innerHTML = `<div>${markup}<em>after</em></div>`;
			const first = container.querySelector('div')?.querySelector('button, p');
			const after = container.querySelector('em');
			const errors: unknown[] = [];
			const warnings: string[] = [];
			const app = createVaporSSRApp(component);
			app.config.errorHandler = (error) => {
				errors.push(error);
			};
			app.config.warnHandler = (message) => {
				warnings.push(message);
			};
			const strip = () => container.innerHTML.replace(/<!--.*?-->/g, '');
			try {
				app.mount(container);
				await flush();
				(container.querySelector('.counted') as HTMLElement).click();
				n.value = 2;
				await flush();
				expect(container.querySelector('div')?.querySelector('button, p')).toBe(first);
				expect(strip()).toBe(`<div>${updated}<em>after</em></div>`);

				n.value = 9;
				await flush();
				expect(strip()).toContain('<b class="caught">Error: nine</b>');

				(container.querySelector('.caught') as HTMLElement).click();
				await flush();
				expect(strip()).toBe(`<div>${reset}<em>after</em></div>`);
				expect(container.querySelector('em')).toBe(after);
				expect(errors).toEqual([]);
				expect(warnings).toEqual([]);
			} finally {
				app.unmount();
			}
		},
	);
});
