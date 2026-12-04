import { defineComponent, h, ref, Suspense } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
const Multi = defineComponent({
	setup: () => () => [
		h(
			'button',
			{
				class: 'mb',
				onClick() {
					throw new Error('boom');
				},
			},
			'fail',
		),
		h('i', 'tail'),
	],
});
const Host = defineComponent({
	setup: () => () => h(Suspense, null, { default: () => h(Multi) }),
});
function TryHost() @{
	<div>
		@try {
			<Host />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
		<em>{'after'}</em>
	</div>
}
export function HTryHost() @{ <TryHost /> }
