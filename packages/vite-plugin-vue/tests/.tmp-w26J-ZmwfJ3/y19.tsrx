import { ref } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset() {
	n.value = 1;
}
function boom(): string {
	throw new Error('boom');
}
function PendLabel(props: any) @{
	<div class="pl">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{props.label + '|' + props['data-tone']}</p>
		}
	</div>
}
function PendLabelNested(props: any) @{
	<div class="pn">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i />
		} @catch (outer) {
			@try {
				<p>{boom()}</p>
			} @pending {
				<i />
			} @catch (inner) {
				<p class="caught">{props.label}</p>
			}
		}
	</div>
}
function OwnRead(props: any) @{
	<div class="own" title={props.title}>
		@try {
			<p>{boom()}</p>
		} @pending {
			<i />
		} @catch (e) {
			<p class="caught">{props.title}</p>
		}
	</div>
}
export function HLabel() @{ <PendLabel label={'L' + n.value} data-tone="warm" /> }
export function HNested() @{ <PendLabelNested label={'N' + n.value} /> }
export function HOwn() @{ <OwnRead title={'T' + n.value} /> }
