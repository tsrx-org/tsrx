import { createVaporSSRApp, ref } from 'vue';

// In its own file, as element-switch-hydration.test.tsrx is. The components
// are the ones `vapor-for-ssr.test.js` renders on the server, and
// `server_markup` is what it renders for each of them.

const k = ref(0);

function Box(props: { name?: string; children?: any }) @{
	<div class="box">
		<span>{'head'}</span>
		{props.children}
		{props.name}
	</div>
}

function DefaultBox({ children = <em>{'none'}</em> }: { children?: any }) @{
	<div class="box">{children}</div>
}

function Forward(props: { children?: any }) @{
	<section>
		<Box name="inner">{props.children}</Box>
	</section>
}

function ScopeBox(props: { children?: any }) @{
	<div class="box">
		@if (true) {
			const label = 'head';
			<p>
				<span>{label}</span>
				{props.children}
			</p>
		}
	</div>
}

function Nested() @{
	<Box name={'n' + k.value}>
		<button class="kid" onClick={() => k.value++}>
			{'k=' + k.value}
		</button>
	</Box>
}

function None() @{
	<Box name={'n' + k.value} />
}

function Text() @{
	<Box name={'n' + k.value} children={'text ' + k.value} />
}

function Default() @{
	<DefaultBox />
}

function DefaultNested() @{
	<DefaultBox>
		<button class="kid" onClick={() => k.value++}>
			{'k=' + k.value}
		</button>
	</DefaultBox>
}

function Forwarded() @{
	<Forward>
		<button class="kid" onClick={() => k.value++}>
			{'k=' + k.value}
		</button>
	</Forward>
}

function Scope() @{
	<ScopeBox>
		<button class="kid" onClick={() => k.value++}>
			{'k=' + k.value}
		</button>
	</ScopeBox>
}

const rows = ref([{ id: 'a' }, { id: 'b' }]);

// A keyed row renders through `VaporFor`, which vue-jsx-vapor can't render on
// the server: on the client its slot outlet renders this component's slot.
function RowsBox(props: { children?: any }) @{
	<ul>
		@for (const row of rows.value; key row.id) {
			<li>
				{row.id + ':'}
				{props.children}
			</li>
		}
	</ul>
}

function Rows() @{
	<RowsBox>
		<button class="kid" onClick={() => k.value++}>
			{'k=' + k.value}
		</button>
	</RowsBox>
}

const hosts = { Nested, None, Text, Default, DefaultNested, Forwarded, Scope } as const;

type Shape = keyof typeof hosts;

const server_markup: Record<Shape, string> = {
	Nested:
		'<div class="box"><span>head</span><!--[--><button class="kid">k=0</button><!--]-->n0</div>',
	None: '<div class="box"><span>head</span><!--(--><!----><!--)-->n0</div>',
	Text: '<div class="box"><span>head</span><!--(-->text 0<!--)-->n0</div>',
	Default: '<div class="box"><!--(--><em>none</em><!--)--></div>',
	DefaultNested: '<div class="box"><!--[--><button class="kid">k=0</button><!--]--></div>',
	Forwarded:
		'<section><div class="box"><span>head</span><!--[--><!--[--><button class="kid">k=0</button><!--]--><!--]-->inner</div></section>',
	Scope:
		'<div class="box"><p><span>head</span><!--[--><button class="kid">k=0</button><!--]--></p></div>',
};

/** The text after a click on the nested children's button, then `k = 5`. */
const shown: Record<Shape, [string, string, string]> = {
	Nested: ['headk=0n0', 'headk=1n1', 'headk=5n5'],
	None: ['headn0', 'headn0', 'headn5'],
	Text: ['headtext 0n0', 'headtext 0n0', 'headtext 5n5'],
	Default: ['none', 'none', 'none'],
	DefaultNested: ['k=0', 'k=1', 'k=5'],
	Forwarded: ['headk=0inner', 'headk=1inner', 'headk=5inner'],
	Scope: ['headk=0', 'headk=1', 'headk=5'],
};

function comments_removed(html: string) {
	return html.replace(/<!--[^]*?-->/g, '');
}

describe('tsrx-vue hydrating the children a component renders', () => {
	beforeEach(() => {
		k.value = 0;
	});

	it.each(Object.keys(hosts) as Shape[])(
		'hydrates %s as the server rendered it, then follows it',
		async (shape) => {
			container.innerHTML = server_markup[shape];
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
				expect(container.textContent).toBe(shown[shape][0]);

				// The nested children's handler and effects work.
				(container.querySelector('.kid') as HTMLElement | null)?.click();
				await flush();
				expect(container.textContent).toBe(shown[shape][1]);
				k.value = 5;
				await flush();
				expect(container.textContent).toBe(shown[shape][2]);
				expect(errors).toEqual([]);
				expect(warnings).toEqual([]);
			} finally {
				app.unmount();
			}
		},
	);

	it("renders the component's children in each keyed row", async () => {
		rows.value = [{ id: 'a' }, { id: 'b' }];
		await render(Rows);
		expect(container.textContent).toBe('a:k=0b:k=0');
		(container.querySelector('.kid') as HTMLElement).click();
		await flush();
		expect(container.textContent).toBe('a:k=1b:k=1');
		rows.value = [{ id: 'b' }, { id: 'c' }, { id: 'a' }];
		await flush();
		expect(container.textContent).toBe('b:k=1c:k=1a:k=1');
	});
});
