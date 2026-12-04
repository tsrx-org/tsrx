import * as Vue from 'vue';
import { inject, onMounted, onUnmounted, provide, ref, useAttrs } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
function who(): string {
	const vi = (Vue as any).currentInstance;
	return vi?.type?.name ?? vi?.type?.__name ?? (vi ? 'anon' : 'null');
}
function Reader() @{
	<i class="reader">{'fromBody=' + String(inject('fromBody', 'none'))}</i>
}
function Bomb(props: { n: number }) @{
	<em>{props.n === 9 ? (() => { throw new Error('nine'); })() : 'bomb ' + props.n}</em>
}
function Leaf(props: { n: number }) @{
	<span class="leaf">{'leaf ' + props.n}</span>
}
// statements that read n: the body renders again on each change
function Rerun() @{
	<div class="rerun">
		@try {
			const v = n.value;
			const w = who();
			const t = String(useAttrs().title);
			onMounted(() => log.push('mounted ' + v));
			onUnmounted(() => log.push('unmounted ' + v));
			provide('fromBody', 'v' + v);
			<section>
				<p>{w + ' title=' + t + ' v=' + v}</p>
				<Reader />
				<Bomb n={n.value} />
			</section>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
		<Reader />
	</div>
}
// a component as the body's root, and the owner has attrs
function RootComp() @{
	<div class="rootcomp">
		@try {
			<Leaf n={1} />
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HRerun() @{ <Rerun title="T" /> }
export function HRootComp() @{ <RootComp title="T" /> }
