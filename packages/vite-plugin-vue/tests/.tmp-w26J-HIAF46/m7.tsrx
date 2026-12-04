import { ref } from 'vue';

export const tag = ref('section');
export const user = ref({ name: 'Ann', online: true });
export const log: string[] = [];

export function reset(mode?: string) {
	tag.value = 'section';
	user.value = { name: 'Ann', online: mode !== 'off' };
}

export function act(v: string, h: HTMLElement) {
	if (v === 'copy') user.value = { ...user.value };
	else if (v === 'off') user.value = { ...user.value, online: false };
	else if (v === 'on') user.value = { ...user.value, online: true };
	else if (v === 'click') h.querySelectorAll('.counter').forEach((b) => (b as HTMLElement).click());
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

export function HTwo() @{
	<div>
		@if (user.value.online) {
			<{tag.value} class="a">
				<Counter />
			</{tag.value}>
		}
		@if (user.value.online) {
			<{tag.value} class="b">
				<Counter />
			</{tag.value}>
		}
	</div>
}

export function HAlone() @{
	<div>
		@if (user.value.online) {
			<{tag.value} class="a">
				<Counter />
			</{tag.value}>
		}
	</div>
}
