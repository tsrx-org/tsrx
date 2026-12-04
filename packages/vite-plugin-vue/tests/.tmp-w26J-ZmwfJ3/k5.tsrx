import { ref } from 'vue';

// Reviewer RJ1: what the user did to the server's markup before hydration (typed into the
// @catch's input, focused its button), and whether it survives. modes: on, fail, cfail
export const fail = ref(false);
export const name = ref('Ann');
export const log: string[] = [];

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	name.value = 'Ann';
	log.length = 0;
}

export function beforeHydrate(host: HTMLElement) {
	const input = host.querySelector('input') as HTMLInputElement | null;
	if (input) {
		input.value = 'typed';
		input.focus();
	}
}

export function act(v: string, h: HTMLElement) {
	if (v === 'state') {
		const input = h.querySelector('input') as HTMLInputElement | null;
		log.push('input=' + (input ? input.value : 'none') + ' focused=' + (!!input && document.activeElement === input));
	}
}

export function HCatchInput() @{
	<div>
		@try {
			<div class="body">
				@if (true) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e) {
			<form class="cw">
				<input class="note" />
				{'caught:' + (e as Error).message}
			</form>
		}
		<span>after</span>
	</div>
}

export function HBodyInput() @{
	<div>
		@try {
			<div class="body">
				<input class="note" />
				@if (true) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e) {
			<b class="cw">{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}
