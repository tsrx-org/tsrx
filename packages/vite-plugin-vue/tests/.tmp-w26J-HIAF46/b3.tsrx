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

function Plain(props: { n: number }) @{
	<p class="pl">{String(props.n)}</p>
}
// a component as the whole @try body: control, no @switch anywhere
function TryComp() @{
	<div>
		@try {
			<Plain n={n.value} />
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HTryComp() @{ <TryComp /> }

// an object-form component as the whole @try body, with @switch inside
const ObjSw = defineVaporComponent({
	props: ['n'],
	setup(props: { n: number }) {
		return (
			<p class="os">
				@switch (props.n) {
					@case 1: {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="os" />
					}
				}
			</p>
		);
	},
});
function TryObj() @{
	<div>
		@try {
			<ObjSw n={n.value} />
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HTryObj() @{ <TryObj /> }

// component in an element in the @try body
function TryObjWrapped() @{
	<div>
		@try {
			<section>
				<ObjSw n={n.value} />
			</section>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HTryObjWrapped() @{ <TryObjWrapped /> }
