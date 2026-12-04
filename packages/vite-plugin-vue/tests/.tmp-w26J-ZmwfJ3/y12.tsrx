import { ref, VaporTeleport } from "vue";

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
	if (typeof document !== 'undefined' && !document.getElementById('target')) {
		const t = document.createElement('div');
		t.id = 'target';
		document.body.append(t);
	}
}
function checked(v: number) {
	if (v === 9) throw new Error('nine');
	return v;
}
function Teleporter(props: { n: number }) @{
	<VaporTeleport to="#target">
		<p class="tp">{'tp ' + props.n}</p>
	</VaporTeleport>
}
function TryTeleport() @{
	<div class="host">
		@try {
			<Teleporter n={checked(n.value)} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
		<em>{'after'}</em>
	</div>
}
export function HTryTeleport() @{ <TryTeleport /> }
