import { ref, useTemplateRef } from 'vue';

export const tag = ref('section');
export const user = ref({ name: 'Ann', online: true });
export const log: string[] = [];
export const text = ref('t');

export function reset(mode?: string) {
	tag.value = 'section';
	user.value = { name: 'Ann', online: mode !== 'off' };
	text.value = 't';
}

export function act(v: string, h: HTMLElement) {
	if (v === 'copy') user.value = { ...user.value };
	else if (v === 'off') user.value = { ...user.value, online: false };
	else if (v === 'on') user.value = { ...user.value, online: true };
	else if (v === 'click') h.querySelectorAll('.counter').forEach((b) => (b as HTMLElement).click());
	else if (v === 'type') { const i = h.querySelector('input') as HTMLInputElement | null; if (i) { i.value = 'typed'; i.dispatchEvent(new Event('input')); } }
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

export function HRefs() @{
	const el = useTemplateRef<HTMLElement>('el');
	const input = ref<HTMLInputElement | null>(null);
	const seen = ref('');
	<div>
		@if (user.value.online) {
			<{tag.value} class="a" ref={el}>
				<Counter />
				<input v-model={text.value} ref={input} />
				<i ref={(n: any) => { seen.value = n ? n.tagName : 'null'; }}>{'f'}</i>
			</{tag.value}>
		}
		{user.value.name}
		<b>{'el=' + (el.value?.tagName ?? 'null') + ' input=' + (input.value?.tagName ?? 'null') + ' fn=' + seen.value + ' text=' + text.value}</b>
	</div>
}
