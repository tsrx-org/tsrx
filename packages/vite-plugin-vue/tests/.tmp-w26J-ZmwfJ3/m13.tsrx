import { ref } from 'vue';

export const state = ref({ on: true, tag: 'section', ltag: 'Local', name: 'Ann' });
export const log: string[] = [];

export function reset() {
	state.value = { on: true, tag: 'section', ltag: 'Local', name: 'Ann' };
}

export function act(v: string) {
	if (v === 'copy') state.value = { ...state.value };
}

function Local() @{
	<b>{'local'}</b>
}

export function HLocalDirStmt() @{
	<div>
		@if (state.value.on) {
			const t = 'x';
			<section title={t}>
				<i v-paint />
			</section>
		}
		{state.value.name}
	</div>
}
Object.assign(HLocalDirStmt, { directives: { paint: (el: HTMLElement) => { el.textContent = 'painted'; } } });

export function HLocalCompStmt() @{
	<div>
		@if (state.value.on) {
			const T = state.value.ltag;
			<section>
				<{T} />
			</section>
		}
		{state.value.name}
	</div>
}
Object.assign(HLocalCompStmt, { components: { Local } });
