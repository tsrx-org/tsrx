import { ref } from 'vue';

export const on = ref(true);
export const name = ref('Ann');
export const tag = ref('section');
export const log: string[] = [];

export function reset(m?: string) {
	on.value = m !== 'off';
	name.value = 'Ann';
	tag.value = 'section';
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v.startsWith('tag=')) tag.value = v.slice(4);
	else if (v === 'click') h.querySelectorAll('.counter').forEach((b) => (b as HTMLElement).click());
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

export function HStmtDyn() @{
	<div>
		@if (on.value) {
			const x = 'x';
			<{tag.value} class={x}>
				<Counter />
			</{tag.value}>
		}
		{name.value}
	</div>
}
