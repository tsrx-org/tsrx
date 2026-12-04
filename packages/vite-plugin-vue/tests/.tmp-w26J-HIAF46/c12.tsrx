import { ref } from 'vue';

export const k = ref(0);
export function reset() {
	k.value = 0;
}
function boom(): string {
	throw new Error('boom');
}
function PendCatch(props: any) @{
	<div class="pc">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{props.children}</p>
		}
	</div>
}
function PlainCatch(props: any) @{
	<div class="c">
		@try {
			<p>{boom()}</p>
		} @catch (e) {
			<p class="caught">{props.children}</p>
		}
	</div>
}
export function HPendCatch() @{
	<PendCatch>
		<b>{'kid'}</b>
	</PendCatch>
}
export function HPlainCatch() @{
	<PlainCatch>
		<b>{'kid'}</b>
	</PlainCatch>
}
export function HPendCatchProp() @{
	<PendCatch children="prop" />
}
