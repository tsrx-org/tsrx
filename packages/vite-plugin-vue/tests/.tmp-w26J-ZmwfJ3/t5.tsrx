import { inject, provide, ref } from 'vue';
export const on = ref(true);
function Reader(props: { tag: string }) @{
	const v = inject('key', 'none');
	<i>{props.tag + ':' + v}</i>
}
function useMode() {
	provide('key', 'mode');
	return 'a';
}
function RootSwitch() @{
	@if (on.value) {
		<div class="root">
			@switch (useMode()) {
				@case 'a': {
					<Reader tag="a" />
				}
				@default: {
					<b>{'d'}</b>
				}
			}
		</div>
	}
}
export function HRootSwitch() @{
	<RootSwitch rendered="user" provided="user" />
}
