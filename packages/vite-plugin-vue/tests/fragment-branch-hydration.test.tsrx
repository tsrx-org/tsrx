import { createVaporApp, createVaporSSRApp, ref, useTemplateRef } from 'vue';

// In its own file, as dynamic-tag-branch-hydration.test.tsrx is. The components
// are the ones `vapor-for-ssr.test.js` renders on the server, and
// `server_markup` is what it renders for each state.

type State = { on: boolean; away: boolean; name: string };

const tag = ref('section');

function BranchCounter(props: { label: string }) @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function Several({ state }: { state: State }) @{
	<div>
		@if (state.on) {
			<>
				<BranchCounter label="on" />
				<b>{'x'}</b>
			</>
		}
		{state.name}
	</div>
}

function ElseSeveral({ state }: { state: State }) @{
	<div>
		{state.name}
		@if (state.on) {
			<BranchCounter label="on" />
		} @else if (state.away) {
			<>away</>
		} @else {
			<>
				<i>{'o'}</i>
				<i>{'ff'}</i>
			</>
		}
	</div>
}

function Statements({ state }: { state: State }) @{
	<div>
		@if (state.on) {
			const label = 'on';
			<>
				<BranchCounter {label} />
				<b>{'x'}</b>
			</>
		}
		@if (state.away) {
			const label = 'away';
			<{tag.value} class="tag" title={label}>
				<BranchCounter label="away" />
			</{tag.value}>
		}
		{state.name}
	</div>
}

// The issue's shape, with a branch of several nodes and with text between the
// `@if` and the expression child: the condition and the expression child read
// one ref.
const user = ref({ name: 'Ann', online: true });

function Header() @{
	<div>
		@if (user.value.online) {
			<>
				<BranchCounter label="on" />
				<b>{'x'}</b>
			</>
		}
		Welcome back, {user.value.name}
	</div>
}

// A string ref keeps the branch unscoped, registered with its component.
// The `<div>` has no element child, so without the `ref` the branch would
// scope.
function RefHost() @{
	const field = useTemplateRef<HTMLElement>('field');
	<>
		<div>
			@if (user.value.online) {
				<>
					<BranchCounter label="on" />
					<i ref="field">{'x'}</i>
				</>
			}
			{user.value.name}
		</div>
		<b class="seen">{field.value ? 'set:' + field.value.tagName : 'missing'}</b>
	</>
}

const state = ref<State>({ on: true, away: false, name: 'Ann' });

const states = {
	on: { on: true, away: false, name: 'Ann' },
	away: { on: false, away: true, name: 'Ann' },
	off: { on: false, away: false, name: 'Ann' },
} as const;

type StateName = keyof typeof states;

function SeveralHost() @{
	<Several state={state.value} />
}

function ElseSeveralHost() @{
	<ElseSeveral state={state.value} />
}

function StatementsHost() @{
	<Statements state={state.value} />
}

const hosts = {
	Several: SeveralHost,
	ElseSeveral: ElseSeveralHost,
	Statements: StatementsHost,
} as const;

type Shape = keyof typeof hosts;

/** What each state renders, as text, with each counter at `0`. */
const shown: Record<Shape, Record<StateName, string>> = {
	Several: { on: 'on:0xAnn', away: 'Ann', off: 'Ann' },
	ElseSeveral: { on: 'Annon:0', away: 'Annaway', off: 'Annoff' },
	Statements: { on: 'on:0xAnn', away: 'away:0Ann', off: 'Ann' },
};

const counter = (label: string) => `<button class="counter">${label}:0</button>`;

const server_markup: Record<Shape, Record<StateName, string>> = {
	Several: {
		on: `<div><!--[-->${counter('on')}<b>x</b><!--]-->Ann</div>`,
		away: '<div><!---->Ann</div>',
		off: '<div><!---->Ann</div>',
	},
	ElseSeveral: {
		on: `<div>Ann${counter('on')}</div>`,
		away: '<div>Ann<!--[-->away<!--]--></div>',
		off: '<div>Ann<!--[--><i>o</i><i>ff</i><!--]--></div>',
	},
	Statements: {
		on: `<div><!--[-->${counter('on')}<b>x</b><!--]--><!---->Ann</div>`,
		away: `<div><!----><!--[--><section class="tag" title="away">${counter('away')}</section><!--]-->Ann</div>`,
		off: '<div><!----><!---->Ann</div>',
	},
};

const cases = (Object.keys(hosts) as Shape[]).flatMap((shape) =>
	(Object.keys(states) as StateName[]).map((start) => [shape, start] as const),
);

describe('tsrx-vue hydrating an @if branch of several nodes or text beside an expression child (#1402)', () => {
	it.each(cases)('hydrates %s rendered %s, keeps its state, then follows', async (shape, start) => {
		state.value = { ...states[start] };
		tag.value = 'section';
		container.innerHTML = server_markup[shape][start];
		const server_nodes = Array.from(container.querySelectorAll('b, i, section, button'));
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
			const hydrated_nodes = Array.from(container.querySelectorAll('b, i, section, button'));
			expect(hydrated_nodes.length).toBe(server_nodes.length);
			hydrated_nodes.forEach((node, index) => expect(node).toBe(server_nodes[index]));
			expect(container.textContent).toBe(shown[shape][start]);

			for (const next of ['off', 'away', 'on', 'off', 'on'] as const) {
				state.value = { ...states[next] };
				await flush();
				expect(container.textContent).toBe(shown[shape][next]);
			}

			// The branch stays while its condition does, with its state.
			const button = container.querySelector('.counter') as HTMLElement;
			button.click();
			await flush();
			state.value = { ...state.value, name: 'Bo' };
			await flush();
			expect(container.querySelector('.counter')).toBe(button);
			expect(button.textContent).toBe('on:1');
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('keeps the branch mounted beside text and an expression child on the client', async () => {
		user.value = { name: 'Ann', online: true };
		const app = createVaporApp(Header);
		try {
			app.mount(container);
			await flush();
			const button = container.querySelector('.counter') as HTMLElement;
			button.click();
			await flush();
			// The condition still holds; the choice no longer renders in the
			// expression child's effect, which runs again for the new object.
			user.value = { ...user.value };
			await flush();
			expect(container.querySelector('.counter')).toBe(button);
			expect(container.textContent).toBe('on:1xWelcome back, Ann');
			user.value = { ...user.value, online: false };
			await flush();
			expect(container.textContent).toBe('Welcome back, Ann');
			user.value = { ...user.value, online: true };
			await flush();
			expect(container.textContent).toBe('on:0xWelcome back, Ann');
		} finally {
			app.unmount();
		}
	});

	it("registers a string ref in the branch in its component's template refs", async () => {
		user.value = { name: 'Ann', online: true };
		const app = createVaporApp(RefHost);
		try {
			app.mount(container);
			await flush();
			expect(container.querySelector('.seen')?.textContent).toBe('set:I');
		} finally {
			app.unmount();
		}
	});
});
