import { defineVaporAsyncComponent, onMounted, onUnmounted, ref } from 'vue';

export const log: string[] = [];
export const n = ref(1);
let release: (() => void) | null = null;
export function resolve() {
	release?.();
}
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
function pick(v: number) {
	if (v === 9) throw new Error('nine');
	return v;
}
function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="mb" onClick={() => count.value++}>{props.label + ':' + count.value}</button>
}
function Done() @{
	<em>{'done'}</em>
}
const Slow = defineVaporAsyncComponent(
	() =>
		new Promise<typeof Done>((r) => {
			release = () => r(Done);
		}),
);
// body suspends on an async child beside the switch
function Suspends() @{
	<div>
		@try {
			<p>
				<Slow />
				@switch (pick(n.value)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="s" />
					}
				}
			</p>
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HSuspends() @{ <Suspends /> }
// the switch throws, an outer @try catches
function Outer() @{
	<div>
		@try {
			<section>
				@try {
					<p>
						@switch (pick(n.value)) {
							@case 1: {
								<i>{'one'}</i>
							}
							@default: {
								<Counter label="o" />
							}
						}
					</p>
				} @pending {
					<s>{'wait'}</s>
				}
			</section>
		} @catch (e) {
			<b>{'outer ' + (e as Error).message}</b>
		}
	</div>
}
export function HOuter() @{ <Outer /> }
// statements in the body
function Stmts() @{
	<div>
		@try {
			const label = 'st';
			<p>
				@switch (n.value) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter {label} />
					}
				}
			</p>
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HStmts() @{ <Stmts /> }
// a whole-body switch
function Whole() @{
	<div>
		@try {
			@switch (n.value) {
				@case 1: {
					<i>{'one'}</i>
				}
				@default: {
					<Counter label="w" />
				}
			}
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HWhole() @{ <Whole /> }
