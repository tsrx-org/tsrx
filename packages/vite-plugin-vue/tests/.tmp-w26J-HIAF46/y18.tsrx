import { inject, provide, ref } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export const fail = ref(false);
export function reset() {
	n.value = 1;
	fail.value = false;
}
function check(): string {
	if (fail.value) throw new Error('boom');
	return 'ok';
}
function Reader(props: { label: string }) @{
	<i class={props.label}>{props.label + '=' + String(inject('k', 'none'))}</i>
}
function Share() @{
	<div>
		@try {
			<p>
				{check()}
				<Reader label="intry" />
			</p>
		} @catch (e, reset) {
			provide('k', 'from-catch');
			<b class="rs" onClick={() => { fail.value = false; reset(); }}>
				<Reader label="incatch" />
			</b>
		}
	</div>
}
export function HShare() @{ <Share /> }
