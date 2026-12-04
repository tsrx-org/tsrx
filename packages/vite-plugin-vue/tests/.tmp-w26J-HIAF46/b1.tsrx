import { onMounted, onUnmounted, ref } from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';

export const log: string[] = [];
export const n = ref(1);
export const m = ref('a');
export const fail = ref(false);
export function reset(mode?: string) {
	log.length = 0;
	const [nv, mv, fv] = (mode ?? '1,a,0').split(',');
	n.value = Number(nv);
	m.value = mv;
	fail.value = fv === '1';
}

function pick(value: number) {
	if (value === 9) throw new Error('nine');
	return value;
}
function pickm(value: string) {
	if (value === 'z') throw new Error('zed');
	return value;
}
function boom(f: boolean) {
	if (f) throw new Error('boom');
	return 'ok';
}

function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="mb" onClick={() => count.value++}>{props.label + ':' + count.value}</button>
}

// @try body, statement before the element
function Try() @{
	<div>
		@try {
			const label = 'try';
			<p title={label}>
				@switch (pick(n.value)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="other" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTry() @{ <Try /> }

// @catch body with a @switch, the @try body throws while fail is set
function Catch() @{
	<div>
		@try {
			const s = boom(fail.value);
			<p>{s}</p>
		} @catch (e, again) {
			<p class="c">
				@switch (pickm(m.value)) {
					@case 'a': {
						<i>{'A'}</i>
					}
					@default: {
						<Counter label="cdef" />
					}
				}
			</p>
		}
	</div>
}
export function HCatch() @{ <Catch /> }

// @try body with @pending, no @catch
function PendNoCatch() @{
	<div>
		@try {
			<p>
				@switch (n.value) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="pnc" />
					}
				}
			</p>
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HPendNoCatch() @{ <PendNoCatch /> }

// @try body with @pending and @catch
function PendCatch() @{
	<div>
		@try {
			<p>
				@switch (pick(n.value)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="pc" />
					}
				}
			</p>
		} @pending {
			<s>{'wait'}</s>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HPendCatch() @{ <PendCatch /> }

// nested @try
function Nested() @{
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
								<Counter label="nest" />
							}
						}
					</p>
				} @catch (e) {
					<b>{'inner ' + (e as Error).message}</b>
				}
			</section>
		} @catch (e) {
			<b>{'outer ' + (e as Error).message}</b>
		}
	</div>
}
export function HNested() @{ <Nested /> }

// nested @catch body whose @switch throws: should reach the outer @catch
function NestedCatchThrow() @{
	<div>
		@try {
			<section>
				@try {
					const s = boom(fail.value);
					<p>{s}</p>
				} @catch (e) {
					<p class="c">
						@switch (pickm(m.value)) {
							@case 'a': {
								<i>{'A'}</i>
							}
							@default: {
								<Counter label="ncd" />
							}
						}
					</p>
				}
			</section>
		} @catch (e) {
			<b>{'outer ' + (e as Error).message}</b>
		}
	</div>
}
export function HNestedCatchThrow() @{ <NestedCatchThrow /> }

// object-form setup: method, arrow, ['setup']
const ObjMethod = defineVaporComponent({
	props: ['n'],
	setup(props: { n: number }) {
		return (
			<p class="om">
				@switch (props.n) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="om" />
					}
				}
			</p>
		);
	},
});
export function HObjMethod() @{ <ObjMethod n={n.value} /> }

const ObjArrow = defineVaporComponent({
	props: ['n'],
	setup: (props: { n: number }) => (
		<p class="oa">
			@switch (props.n) {
				@case 1: {
					<i>{'one'}</i>
				}
				@default: {
					<Counter label="oa" />
				}
			}
		</p>
	),
});
export function HObjArrow() @{ <ObjArrow n={n.value} /> }

const ObjKey = defineVaporComponent({
	props: ['n'],
	['setup'](props: { n: number }) {
		const k = 'key';
		return (
			<p class={k}>
				@switch (pick(props.n)) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="ok" />
					}
				}
			</p>
		);
	},
});
export function HObjKey() @{
	<div>
		@try {
			<ObjKey n={n.value} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
