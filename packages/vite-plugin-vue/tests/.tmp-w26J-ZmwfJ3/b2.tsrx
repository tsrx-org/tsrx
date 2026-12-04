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

function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="mb" onClick={() => count.value++}>{props.label + ':' + count.value}</button>
}

// ['setup'], standalone
const KeyPlain = defineVaporComponent({
	props: ['n'],
	['setup'](props: { n: number }) {
		return (
			<p class="kp">
				@switch (props.n) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="kp" />
					}
				}
			</p>
		);
	},
});
export function HKeyPlain() @{ <KeyPlain n={n.value} /> }

// ['setup'] with no @switch at all: control
const KeyNoSwitch = defineVaporComponent({
	props: ['n'],
	['setup'](props: { n: number }) {
		return <p class="kn">{String(props.n)}</p>;
	},
});
export function HKeyNoSwitch() @{ <KeyNoSwitch n={n.value} /> }

// 'setup' string key
const KeyString = defineVaporComponent({
	props: ['n'],
	'setup'(props: { n: number }) {
		return (
			<p class="ks">
				@switch (props.n) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="ks" />
					}
				}
			</p>
		);
	},
});
export function HKeyString() @{ <KeyString n={n.value} /> }

// method `setup` with no switch: control
const MethodNoSwitch = defineVaporComponent({
	props: ['n'],
	setup(props: { n: number }) {
		return <p class="mn">{String(props.n)}</p>;
	},
});
export function HMethodNoSwitch() @{ <MethodNoSwitch n={n.value} /> }

// @try/@pending/@catch without @switch: control
function PendCatchPlain() @{
	<div>
		@try {
			<p>{String(n.value)}</p>
		} @pending {
			<s>{'wait'}</s>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HPendCatchPlain() @{ <PendCatchPlain /> }

// @try/@pending no @catch without @switch: control
function PendPlain() @{
	<div>
		@try {
			<p>{String(n.value)}</p>
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}
export function HPendPlain() @{ <PendPlain /> }
