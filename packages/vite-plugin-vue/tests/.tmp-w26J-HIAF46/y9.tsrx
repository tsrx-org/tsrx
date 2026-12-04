import { defineComponent, h, KeepAlive, ref, Suspense } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
const A = defineComponent({ name: 'A', setup: () => () => h('p', { class: 'a' }, 'a') });
const B = defineComponent({
	name: 'B',
	setup: () => () =>
		h('p', { class: 'b' }, [
			h('button', { class: 'mb', onClick() { throw new Error('bee'); } }, 'fail'),
		]),
});
const Host = defineComponent({
	setup: () => () =>
		h(Suspense, null, {
			default: () => h(KeepAlive, null, { default: () => h(n.value === 1 ? A : B) }),
		}),
});
function TryKeep() @{
	<div>
		@try {
			<Host />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
		<em>{'after'}</em>
	</div>
}
export function HTryKeep() @{ <TryKeep /> }
