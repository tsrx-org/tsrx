import { onMounted, onUnmounted, ref } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="mb" onClick={() => count.value++}>{props.label + ':' + count.value}</button>
}
function WholeIf() @{
	<div>
		@try {
			@if (n.value === 1) {
				<i>{'one'}</i>
			} @else {
				<Counter label="if" />
			}
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HWholeIf() @{ <WholeIf /> }
function WholeSwitch() @{
	<div>
		@try {
			@switch (n.value) {
				@case 1: {
					<i>{'one'}</i>
				}
				@default: {
					<Counter label="sw" />
				}
			}
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HWholeSwitch() @{ <WholeSwitch /> }
function WholeText() @{
	<div>
		@try {
			{'n=' + n.value}
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HWholeText() @{ <WholeText /> }
function WholeIfCatch() @{
	<div>
		@try {
			@if (n.value === 1) {
				<i>{'one'}</i>
			} @else {
				<Counter label="ifc" />
			}
		} @pending {
			<s>{'wait'}</s>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HWholeIfCatch() @{ <WholeIfCatch /> }
