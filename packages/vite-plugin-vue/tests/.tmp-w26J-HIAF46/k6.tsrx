import * as Vue from 'vue';
import { ref } from 'vue';

const Trans: any = (Vue as any).VaporTransition ?? Vue.Transition;

// Reviewer RJ1: a @catch in a Transition, with and without appear. modes: on, fail, cfail
export const fail = ref(false);
export const log: string[] = [];

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	log.length = 0;
}

export function act(v: string, h: HTMLElement) {
	if (v === 'retry') h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
}

function Thrower() @{
	if (fail.value) throw new Error('child');
	<em>{'kid'}</em>
}

export function HCatchAppear() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			<Trans appear name="f" onBeforeEnter={() => log.push('before enter')} onEnter={(_el: any, done: () => void) => { log.push('enter'); done(); }} onAfterEnter={() => log.push('after enter')}>
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</Trans>
		}
		<span>after</span>
	</div>
}

export function HCatchNoAppear() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			<Trans name="f" onBeforeEnter={() => log.push('before enter')} onEnter={(_el: any, done: () => void) => { log.push('enter'); done(); }} onAfterEnter={() => log.push('after enter')}>
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</Trans>
		}
		<span>after</span>
	</div>
}

export function HScopeAppear() @{
	<div>
		@try {
			<div class="body">
				@if (true) {
					if (fail.value) throw new Error('scope');
					const label = 'L';
					<p>{label}</p>
				}
			</div>
		} @catch (e, reset) {
			<Trans appear name="f" onBeforeEnter={() => log.push('before enter')} onEnter={(_el: any, done: () => void) => { log.push('enter'); done(); }} onAfterEnter={() => log.push('after enter')}>
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</Trans>
		}
		<span>after</span>
	</div>
}
