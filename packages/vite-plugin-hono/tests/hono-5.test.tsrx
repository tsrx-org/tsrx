import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, useState } from 'hono/jsx/dom';
import { computed, signal } from 'hono/jsx/signal';

// `hono/jsx/signal` is new in Hono 5. Hono DOM follows a signal it gets as a
// child or an attribute, without rendering the component again.
const tone = signal<string | undefined>('red');
const label = signal('one');
let renders = 0;

function ScopedClass() @{
	renders++;
	<>
		<style>
			.red {
				color: red;
			}
			.blue {
				color: blue;
			}
		</style>
		<p class={tone}>{label}</p>
	</>
}

function ScopedSpreadClass() @{
	const rest = { class: tone, title: label };
	renders++;
	<>
		<style>
			.red {
				color: red;
			}
			.blue {
				color: blue;
			}
		</style>
		<p class="base" {...rest}>
			{'text'}
		</p>
	</>
}

let set_plain: (plain: boolean) => void;
function SwitchingClass() @{
	const [plain, set] = useState(false);
	set_plain = set;
	<>
		<style>
			.red {
				color: red;
			}
		</style>
		<p class={plain ? 'plain' : tone}>{'text'}</p>
	</>
}

let follows = 0;
// A signal that counts the times Hono starts to follow it.
const counted_tone = {
	...tone,
	get value() {
		return tone.value;
	},
	subscribe(fn: (value: string | undefined) => void) {
		follows++;
		return tone.subscribe(fn);
	},
};

let rerender: (count: number) => void;
function RendersAgain() @{
	const [count, set] = useState(0);
	rerender = set;
	<>
		<style>
			.red {
				color: red;
			}
		</style>
		<p class={counted_tone}>{count}</p>
	</>
}

// `any`: the types see a class with a scope class as a string.
function WritesClass(props: { class: any }) @{
	<button class={props.class} onClick={() => (props.class.value = 'blue')}>
		{'write'}
	</button>
}

// Type-checked too: the attributes of a dynamic tag take a signal as a static tag's do.
function DynamicTags(props: { tag: 'p' | 'b' }) @{
	const Part = WritesClass;
	<>
		<style>
			.red {
				color: red;
			}
		</style>
		<{props.tag} class={tone} title={label}>
			{label}
		</{props.tag}>
		<{Part} class={tone} />
	</>
}

function ControlFlow() @{
	<section>
		@if (label.value === 'one') {
			<b>{label}</b>
		} @else {
			<i>{label}</i>
		}
		@for (const item of [tone, label]; index i; key i) {
			<u>{item}</u>
		}
		@try {
			<em title={tone}>{label}</em>
		} @catch (error) {
			<q>{String(error)}</q>
		}
		<button disabled={computed(() => label.value === 'two')}>{'go'}</button>
	</section>
}

describe('Hono 5 signals in TSRX', () => {
	let root: HTMLElement;

	beforeEach(() => {
		root = document.createElement('div');
		tone.value = 'red';
		label.value = 'one';
		renders = 0;
	});

	afterEach(() => {
		render(null, root);
	});

	const flush = () => new Promise((resolve) => setTimeout(resolve));
	const class_names = () => root.querySelector('p')!.className.replace(/tsrx-\w+/, 'tsrx-hash');

	it('follows a signal class in an element with scoped styles', async () => {
		render(<ScopedClass />, root);
		expect(class_names()).toBe('red tsrx-hash');
		expect(root.textContent).toBe('one');

		tone.value = 'blue';
		label.value = 'two';
		await flush();
		expect(class_names()).toBe('blue tsrx-hash');
		expect(root.textContent).toBe('two');

		tone.value = undefined;
		await flush();
		expect(class_names()).toBe('tsrx-hash');
		expect(renders).toBe(1);
	});

	it('follows a signal class that a spread passes', async () => {
		render(<ScopedSpreadClass />, root);
		expect(class_names()).toBe('red tsrx-hash');

		tone.value = 'blue';
		label.value = 'two';
		await flush();
		expect(class_names()).toBe('blue tsrx-hash');
		expect(root.querySelector('p')!.title).toBe('two');
		expect(renders).toBe(1);
	});

	it('stops following a signal class once a string replaces it', async () => {
		render(<SwitchingClass />, root);
		expect(class_names()).toBe('red tsrx-hash');

		set_plain(true);
		await flush();
		expect(class_names()).toBe('plain tsrx-hash');
		tone.value = 'blue';
		await flush();
		expect(class_names()).toBe('plain tsrx-hash');

		set_plain(false);
		await flush();
		expect(class_names()).toBe('blue tsrx-hash');
	});

	it('keeps following the same signal class when the component renders again', async () => {
		follows = 0;
		render(<RendersAgain />, root);
		rerender(1);
		await flush();
		expect(root.textContent).toBe('1');
		expect(follows).toBe(1);
		tone.value = 'blue';
		await flush();
		expect(class_names()).toBe('blue tsrx-hash');
	});

	it('follows signals on dynamic tags, and lets a component write the class it gets', async () => {
		render(<DynamicTags tag="p" />, root);
		expect(class_names()).toBe('red tsrx-hash');
		expect(root.querySelector('p')!.title).toBe('one');

		root.querySelector('button')!.click();
		await flush();
		expect(tone.value).toBe('blue');
		expect(class_names()).toBe('blue tsrx-hash');
		expect(root.querySelector('button')!.className).toMatch(/^blue tsrx-/);
	});

	it('follows signals in @if, @for and @try', async () => {
		render(<ControlFlow />, root);
		expect(root.innerHTML).toBe(
			'<section><b>one</b><u>red</u><u>one</u><em title="red">one</em><button>go</button></section>',
		);

		tone.value = 'blue';
		label.value = 'two';
		await flush();
		expect(root.innerHTML).toBe(
			'<section><i>two</i><u>blue</u><u>two</u><em title="blue">two</em><button disabled="">go</button></section>',
		);
	});
});
