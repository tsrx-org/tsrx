import { customRef, onMounted, onUnmounted } from 'vue';

export const log: string[] = [];
let value = 1;
export const trace = { on: false };
export const n = customRef((track, trigger) => ({
	get() {
		track();
		if (trace.on) log.push('read ' + (new Error().stack ?? '').split('\n').slice(2, 9).map((l) => l.trim().replace(/\(.*\//, '(').slice(0, 70)).join(' | '));
		return value;
	},
	set(v: number) {
		value = v;
		trigger();
	},
}));
export function reset() {
	value = 1;
	log.length = 0;
}

function Plain(props: { n: number }) @{
	onMounted(() => log.push('mount plain'));
	onUnmounted(() => log.push('unmount plain'));
	<p class="pl">{String(props.n)}</p>
}
function TryComp() @{
	<div>
		@try {
			<Plain n={n.value} />
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HTryComp() @{ <TryComp /> }
