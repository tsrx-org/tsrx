import { ref } from 'vue';

// Reviewer RJ1: Codex 4, a @try body that renders a DOM node already in a parent, client-only.
export const fail = ref(false);
export const log: string[] = [];
const storage: HTMLElement | null = typeof document !== 'undefined' ? document.createElement('div') : null;

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	log.length = 0;
	if (storage) storage.innerHTML = '';
}

export function act(v: string) {
	if (v === 'storage') log.push('storage children ' + storage!.childNodes.length);
	else if (v === 'ok') fail.value = false;
}

function existing(): any {
	if (!storage) return 'existing';
	const n = document.createElement('p');
	n.className = 'ex';
	n.textContent = 'existing';
	storage.append(n);
	return n;
}

function Thrower() @{
	if (fail.value) throw new Error('child');
	<em>{'kid'}</em>
}

export function HExisting() @{
	<div>
		@try {
			<>
				{existing()}
				<Thrower />
			</>
		} @catch (e) {
			<b class="caught">{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}
