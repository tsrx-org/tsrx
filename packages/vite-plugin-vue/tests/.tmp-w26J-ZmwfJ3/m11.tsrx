import { ref, useTemplateRef } from 'vue';

export const tag = ref('section');
export const user = ref({ name: 'Ann', online: true });
export const log: string[] = [];
const fieldName = 'field';

export function reset(mode?: string) {
	tag.value = 'section';
	user.value = { name: 'Ann', online: mode !== 'off' };
}

export function act(v: string, h: HTMLElement) {
	if (v === 'copy') user.value = { ...user.value };
}

export function HRefVar() @{
	const field = useTemplateRef<HTMLElement>('field');
	<div>
		@if (user.value.online) {
			<{tag.value} class="a" ref={fieldName}>
				<b>{'x'}</b>
			</{tag.value}>
		}
		{user.value.name}
		<i>{field.value ? 'set:' + field.value.tagName : 'missing'}</i>
	</div>
}

export function HRefVarStmt() @{
	const field = useTemplateRef<HTMLElement>('field');
	<div>
		@if (user.value.online) {
			const label = 'x';
			<section class="a" ref={fieldName}>
				<b>{label}</b>
			</section>
		}
		{user.value.name}
		<i>{field.value ? 'set:' + field.value.tagName : 'missing'}</i>
	</div>
}
