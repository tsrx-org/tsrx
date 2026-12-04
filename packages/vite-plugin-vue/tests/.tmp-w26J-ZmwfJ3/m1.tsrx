import { ref } from 'vue';

export const on = ref(true);
export const other = ref(false);
export const tag = ref('section');
export const user = ref({ name: 'Ann' });
export const items = ref([1, 2]);
export const log: string[] = [];

export function reset(mode?: string) {
	on.value = mode !== 'off' && mode !== 'other';
	other.value = mode === 'other';
	tag.value = 'section';
	user.value = { name: 'Ann' };
	items.value = [1, 2];
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'other') other.value = !other.value;
	else if (v === 'copy') user.value = { ...user.value };
	else if (v === 'name') user.value = { name: user.value.name + '!' };
	else if (v.startsWith('tag=')) tag.value = v.slice(4);
	else if (v === 'click') (h.querySelector('.counter') as HTMLElement | null)?.click();
	else if (v === 'push') items.value = [...items.value, items.value.length + 1];
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

function Child() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'k' + count.value}</button>
}

const Comp = Child;

export function HBeside() @{
	<div>
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		}
		{user.value.name}
	</div>
}

export function HBefore() @{
	<div>
		{user.value.name}
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		}
	</div>
}

export function HElseFrag() @{
	<div>
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		} @else {
			<>
				<i>{'a'}</i>
				<b>{'b'}</b>
			</>
		}
		{user.value.name}
	</div>
}

export function HElseText() @{
	<div>
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		} @else {
			{'off'}
		}
		{user.value.name}
	</div>
}

export function HElseDyn() @{
	<div>
		@if (on.value) {
			<i>{'i'}</i>
		} @else {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		}
		{user.value.name}
	</div>
}

export function HChain() @{
	<div>
		@if (other.value) {
			<i>{'other'}</i>
		} @else if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		} @else {
			<b>{'off'}</b>
		}
		{user.value.name}
	</div>
}

export function HComp() @{
	<div>
		@if (on.value) {
			<{Comp} />
		}
		{user.value.name}
	</div>
}

export function HFor() @{
	<div>
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		}
		@for (const i of items.value) {
			<i>{i}</i>
		}
	</div>
}

export function HTwoDyn() @{
	<div>
		@if (on.value) {
			<{tag.value} class="tag">
				<Counter />
			</{tag.value}>
		}
		@if (user.value.name.length > 0) {
			<{tag.value} class="t2">
				<Child />
			</{tag.value}>
		}
	</div>
}

export function HRow() @{
	<ul>
		@for (const i of items.value) {
			<li>
				@if (on.value) {
					<{tag.value} class="tag">
						<Counter />
					</{tag.value}>
				}
				{user.value.name + i}
			</li>
		}
	</ul>
}
