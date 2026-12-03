import { createVaporApp, createVaporSSRApp, ref } from 'vue';

// In its own file, as if-chain-hydration.test.tsrx is. The components are the
// ones `vapor-for-ssr.test.js` renders on the server, and `server_markup` is
// what it renders for each state.

type State = { on: boolean; away: boolean; name: string };

// Apart from `state`: the tag's alias renders again whenever what the tag
// expression reads changes, as it does outside a branch.
const tag = ref('section');

function BranchCounter(props: { label: string }) @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function Beside({ state }: { state: State }) @{
	<div>
		@if (state.on) {
			<{tag.value} class="tag">
				<BranchCounter label="on" />
			</{tag.value}>
		}
		{state.name}
	</div>
}

function Else({ state }: { state: State }) @{
	<div>
		{state.name}
		@if (state.on) {
			<{tag.value} class="tag">
				<BranchCounter label="on" />
			</{tag.value}>
		} @else {
			<i>{'off'}</i>
		}
	</div>
}

function Chain({ state }: { state: State }) @{
	<div>
		@if (state.away) {
			<i>{'away'}</i>
		} @else if (state.on) {
			<{tag.value} class="tag">
				<BranchCounter label="on" />
			</{tag.value}>
		} @else {
			<b>{'off'}</b>
		}
		{state.name}
	</div>
}

function Alone({ state }: { state: State }) @{
	<div>
		@if (state.on) {
			<{tag.value} class="tag">
				<BranchCounter label="on" />
			</{tag.value}>
		}
	</div>
}

// The issue's shape: the condition and the expression child read one ref.
const user = ref({ name: 'Ann', online: true });

function Header() @{
	<div>
		@if (user.value.online) {
			<{tag.value} class="tag">
				<BranchCounter label="on" />
			</{tag.value}>
		}
		{user.value.name}
	</div>
}

const state = ref<State>({ on: true, away: false, name: 'Ann' });

const states = {
	on: { on: true, away: false, name: 'Ann' },
	away: { on: false, away: true, name: 'Ann' },
	off: { on: false, away: false, name: 'Ann' },
} as const;

type StateName = keyof typeof states;

function BesideHost() @{
	<Beside state={state.value} />
}

function ElseHost() @{
	<Else state={state.value} />
}

function ChainHost() @{
	<Chain state={state.value} />
}

function AloneHost() @{
	<Alone state={state.value} />
}

const hosts = {
	Beside: BesideHost,
	Else: ElseHost,
	Chain: ChainHost,
	Alone: AloneHost,
} as const;

type Shape = keyof typeof hosts;

/** What each state renders, as text, with the counter at `0`. */
const shown: Record<Shape, Record<StateName, string>> = {
	Beside: { on: 'on:0Ann', away: 'Ann', off: 'Ann' },
	Else: { on: 'Annon:0', away: 'Annoff', off: 'Annoff' },
	Chain: { on: 'on:0Ann', away: 'awayAnn', off: 'offAnn' },
	Alone: { on: 'on:0', away: '', off: '' },
};

const section =
	'<!--[--><section class="tag"><button class="counter">on:0</button></section><!--]-->';

const server_markup: Record<Shape, Record<StateName, string>> = {
	Beside: {
		on: `<div>${section}Ann</div>`,
		away: '<div><!---->Ann</div>',
		off: '<div><!---->Ann</div>',
	},
	Else: {
		on: `<div>Ann${section}</div>`,
		away: '<div>Ann<i>off</i></div>',
		off: '<div>Ann<i>off</i></div>',
	},
	Chain: {
		on: `<div>${section}Ann</div>`,
		away: '<div><i>away</i>Ann</div>',
		off: '<div><b>off</b>Ann</div>',
	},
	Alone: {
		on: `<div>${section}</div>`,
		away: '<div><!----></div>',
		off: '<div><!----></div>',
	},
};

const cases = (Object.keys(hosts) as Shape[]).flatMap((shape) =>
	(Object.keys(states) as StateName[]).map((start) => [shape, start] as const),
);

describe('tsrx-vue hydrating an @if branch that is a dynamic tag (#1402)', () => {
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

			// The branch stays while its condition does, with its state, and
			// follows the tag.
			const counter = container.querySelector('.counter') as HTMLElement;
			counter.click();
			await flush();
			state.value = { ...state.value, name: 'Bo' };
			await flush();
			expect(container.querySelector('.counter')).toBe(counter);
			expect(counter.textContent).toBe('on:1');
			tag.value = 'article';
			await flush();
			expect(container.querySelector('section')).toBe(null);
			expect(container.querySelector('article.tag > .counter')?.textContent).toBe('on:0');
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
		} finally {
			app.unmount();
		}
	});

	it('keeps the branch mounted beside an expression child on the client', async () => {
		user.value = { name: 'Ann', online: true };
		tag.value = 'section';
		const app = createVaporApp(Header);
		try {
			app.mount(container);
			await flush();
			const counter = container.querySelector('.counter') as HTMLElement;
			counter.click();
			await flush();
			// The condition still holds; the choice no longer renders in the
			// expression child's effect, which runs again for the new object.
			user.value = { ...user.value };
			await flush();
			expect(container.querySelector('.counter')).toBe(counter);
			expect(container.textContent).toBe('on:1Ann');
			user.value = { ...user.value, online: false };
			await flush();
			expect(container.textContent).toBe('Ann');
		} finally {
			app.unmount();
		}
	});
});
