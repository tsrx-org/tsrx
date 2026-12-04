import { createVaporApp, createVaporSSRApp, nextTick, ref } from 'vue';
import { getCurrentInstance } from 'vue-jsx-vapor';

// A `<select v-model>` whose options sit in a branch that renders through
// `TsrxScope` or `TsrxFragmentScope` follows an option whose value changes,
// as it does when the component renders the option itself: Vapor applies
// the select's model again after its instance's effects run, and the scope
// shares that instance's select updates.

const on = ref(true);
const option_value = ref('A');
const selected = ref('B');

// #1596: a fragment branch in an element whose expression children merge.
function Merging() @{
	<main class="merging">
		<select v-model={selected.value}>
			{''}
			@if (on.value) {
				<>
					<option value={option_value.value}>{'first'}</option>
					<option value="C">{'second'}</option>
				</>
			}
		</select>
	</main>
}

// #1547: a branch with setup statements, whose option's value stays live.
function Statements() @{
	<main class="statements">
		<select v-model={selected.value}>
			<option value="C">{'second'}</option>
			@if (on.value) {
				const label = 'first';
				<option value={option_value.value}>{label}</option>
			}
		</select>
	</main>
}

// Options in an `<optgroup>` whose expression children merge.
function Grouped() @{
	<main class="grouped">
		<select v-model={selected.value}>
			<optgroup label="g">
				{''}
				@if (on.value) {
					<>
						<option value={option_value.value}>{'first'}</option>
						<option value="C">{'second'}</option>
					</>
				}
			</optgroup>
		</select>
	</main>
}

// The select and its options in one branch with setup statements.
function InBranch() @{
	<main class="in-branch">
		@if (on.value) {
			const label = 'first';
			<select v-model={selected.value}>
				<option value={option_value.value}>{label}</option>
				<option value="C">{'second'}</option>
			</select>
		}
	</main>
}

const count = ref(0);

// A select whose options share a value, in a branch with setup statements,
// beside text its component updates.
function Duplicates() @{
	<main class="duplicates">
		@if (on.value) {
			const label = 'first';
			<select v-model={selected.value}>
				<option value="B">{label}</option>
				<option value="B">{'second'}</option>
			</select>
		}
		<b>{String(count.value)}</b>
	</main>
}

let scope_updates: Set<() => void> | undefined;

// Reads the select updates of the scope it renders in, its parent.
function Peek() @{
	const instance = getCurrentInstance() as unknown as {
		parent?: { selectUpdates?: Set<() => void> };
	};
	scope_updates = instance.parent?.selectUpdates;
	<i />
}

// A select of the component whose options render in a scope.
function Reader() @{
	<main>
		<select v-model={selected.value}>
			{''}
			@if (on.value) {
				<>
					<option value="B">{'b'}</option>
					<Peek />
				</>
			}
		</select>
	</main>
}

// A select of the component whose options share a value, beside a branch
// with setup statements that renders no option.
function ParentDuplicates() @{
	<main class="parent-duplicates">
		<select v-model={selected.value}>
			<option value="B">{'first'}</option>
			<option value="B">{'second'}</option>
		</select>
		@if (on.value) {
			const label = 'count';
			<b>{label + count.value}</b>
		}
	</main>
}

const hosts = { Merging, Statements, Grouped, InBranch };
type Shape = keyof typeof hosts;

// What the server renders for each, with the branch on.
const server_markup: Record<Shape, string> = {
	Merging:
		'<main class="merging"><select><!--[--><option value="A">first</option><option value="C">second</option><!--]--></select></main>',
	Statements:
		'<main class="statements"><select><option value="C">second</option><option value="A">first</option></select></main>',
	Grouped:
		'<main class="grouped"><select><optgroup label="g"><!--[--><option value="A">first</option><option value="C">second</option><!--]--></optgroup></select></main>',
	InBranch:
		'<main class="in-branch"><select><option value="A">first</option><option value="C">second</option></select></main>',
};

let container: HTMLElement;

async function flush() {
	for (let i = 0; i < 5; i++) await nextTick();
}

function peek() {
	const select = container.querySelector('select') as HTMLSelectElement;
	return [select.value, select.selectedIndex];
}

describe('tsrx-vue a select whose options render in a scope', () => {
	beforeEach(() => {
		count.value = 0;
		on.value = true;
		option_value.value = 'A';
		selected.value = 'B';
		container = document.createElement('div');
		document.body.append(container);
	});

	afterEach(() => {
		container.remove();
	});

	for (const shape of Object.keys(hosts) as Shape[]) {
		const index = shape === 'Statements' ? 1 : 0;
		for (const hydrate of [false, true]) {
			it(`follows an option whose value changes: ${shape}, ${hydrate ? 'hydrated' : 'client-only'}`, async () => {
				const errors: unknown[] = [];
				const warnings: string[] = [];
				let app;
				if (hydrate) {
					container.innerHTML = server_markup[shape];
					app = createVaporSSRApp(hosts[shape]);
				} else {
					app = createVaporApp(hosts[shape]);
				}
				app.config.errorHandler = (error) => {
					errors.push(error);
				};
				app.config.warnHandler = (message) => {
					warnings.push(message);
				};
				app.mount(container);
				await flush();
				expect(peek()).toEqual(['', -1]);

				option_value.value = 'B';
				await flush();
				expect(peek()).toEqual(['B', index]);

				option_value.value = 'A';
				await flush();
				expect(peek()).toEqual(['', -1]);

				selected.value = 'C';
				await flush();
				expect(peek()).toEqual(['C', 1 - index]);

				expect(errors).toEqual([]);
				expect(warnings).toEqual([]);
				app.unmount();
			});
		}
	}

	it("keeps the choice made in a branch's select when its component updates", async () => {
		const app = createVaporApp(Duplicates);
		app.mount(container);
		await flush();
		const select = container.querySelector('select') as HTMLSelectElement;
		expect(select.selectedIndex).toBe(0);
		select.selectedIndex = 1;
		select.dispatchEvent(new Event('change'));
		await flush();
		count.value++;
		await flush();
		// The component's own effects apply only its own selects' models: this
		// one registered with the scope.
		expect(container.querySelector('b')?.textContent).toBe('1');
		expect(select.selectedIndex).toBe(1);
		app.unmount();
	});

	it("lists its component's select updates every way Vue may read them", async () => {
		const app = createVaporApp(Reader);
		app.mount(container);
		await flush();
		const updates = scope_updates as Set<() => void>;
		expect(updates.size).toBe(1);
		expect([...updates]).toHaveLength(1);
		expect([...updates.values()]).toHaveLength(1);
		expect([...updates.keys()]).toHaveLength(1);
		expect([...updates.entries()]).toHaveLength(1);
		let calls = 0;
		updates.forEach(() => calls++);
		expect(calls).toBe(1);
		app.unmount();
	});

	it("keeps the choice made in its component's select when a branch without options updates", async () => {
		const app = createVaporApp(ParentDuplicates);
		app.mount(container);
		await flush();
		const select = container.querySelector('select') as HTMLSelectElement;
		select.selectedIndex = 1;
		select.dispatchEvent(new Event('change'));
		await flush();
		count.value++;
		await flush();
		expect(container.querySelector('b')?.textContent).toBe('count1');
		expect(select.selectedIndex).toBe(1);
		app.unmount();
	});
});
