import { inject, provide, ref } from 'vue';

export const on = ref(true);
export const fail = ref(false);
export const mode = ref('a');
export const name = ref('Ann');
export const tag = ref('section');
export const log: string[] = [];

export function reset(m?: string) {
	on.value = m !== 'off';
	fail.value = m === 'fail';
	mode.value = 'a';
	name.value = 'Ann';
	tag.value = 'section';
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'fail') fail.value = true;
	else if (v === 'ok') fail.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v.startsWith('mode=')) mode.value = v.slice(5);
	else if (v.startsWith('tag=')) tag.value = v.slice(4);
	else if (v === 'click') h.querySelectorAll('.counter').forEach((b) => (b as HTMLElement).click());
	else if (v === 'retry') (h.querySelector('.retry') as HTMLElement | null)?.click();
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

function Reader() @{
	const v = inject('k', 'none');
	<i class="reader">{'got:' + v}</i>
}

export function HTryStmt() @{
	<div>
		@try {
			<div>
				@if (on.value) {
					log.push('run');
					if (fail.value) throw new Error('boom');
					const label = 'L' + name.value;
					<p>
						{label}
						<Counter />
					</p>
				}
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
	</div>
}

export function HSwitchStmt() @{
	<div>
		@switch (mode.value) {
			@case 'a': {
				log.push('a');
				const t = 'A' + name.value;
				<p>
					{t}
					<Counter />
				</p>
			}
			@case 'b': {
				const t = 'B';
				<i>{t}</i>
			}
			@default: {
				<b>{'d'}</b>
			}
		}
		{name.value}
	</div>
}

export function HProvide() @{
	<div>
		@if (on.value) {
			provide('k', 'v-' + name.value);
			<section>
				<Reader />
			</section>
		}
		<Reader />
	</div>
}

export function HNested() @{
	<div>
		@if (on.value) {
			const outer = 'o';
			<section>
				@if (name.value.length > 0) {
					const inner = outer + 'i';
					<p>
						{inner}
						<Counter />
					</p>
				}
				{name.value}
			</section>
		}
		{name.value}
	</div>
}

export function HTryBoth() @{
	<div>
		@try {
			<div>
				@if (on.value) {
					if (fail.value) throw new Error('dyn');
					<{tag.value} class="t">
						<Counter />
					</{tag.value}>
				}
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
	</div>
}
