import { onMounted, onUnmounted, ref } from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
function check(v: number) {
	if (v === 9) throw new Error('nine');
	return v;
}
function Plain(props: { n: number }) @{
	const count = ref(0);
	onMounted(() => log.push('mount'));
	onUnmounted(() => log.push('unmount'));
	<p class="pl" onClick={() => count.value++}>{String(props.n) + ':' + count.value}</p>
}
function TryComp() @{
	<div>
		@try {
			<Plain n={n.value} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryComp() @{ <TryComp /> }
function TryCompThrow() @{
	<div>
		@try {
			<Plain n={check(n.value)} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryCompThrow() @{ <TryCompThrow /> }
function TryWrappedThrow() @{
	<div>
		@try {
			<section>
				<Plain n={check(n.value)} />
			</section>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryWrappedThrow() @{ <TryWrappedThrow /> }
function TryFrag() @{
	<div>
		@try {
			<>
				<Plain n={n.value} />
				<Plain n={n.value + 1} />
			</>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryFrag() @{ <TryFrag /> }
function TryStmt() @{
	<div>
		@try {
			const label = 'x';
			<Plain n={n.value} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryStmt() @{ <TryStmt /> }
function TryRoot() @{
	@try {
		<Plain n={n.value} />
	} @catch (e) {
		<b>{'caught ' + (e as Error).message}</b>
	}
}
export function HTryRoot() @{ <TryRoot /> }
const Obj = defineVaporComponent({
	props: ['n'],
	setup(props: { n: number }) {
		const count = ref(0);
		onMounted(() => log.push('mount obj'));
		onUnmounted(() => log.push('unmount obj'));
		return <i class="mb" onClick={() => count.value++}>{String(props.n) + ':' + count.value}</i>;
	},
});
function TryObj() @{
	<div>
		@try {
			<Obj n={n.value} />
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
export function HTryObj() @{ <TryObj /> }
function SetupThrows(props: { n: number }) @{
	if (props.n === 9) {
		throw new Error('setup nine');
	}
	const count = ref(0);
	onMounted(() => log.push('mount st'));
	onUnmounted(() => log.push('unmount st'));
	<p class="pl" onClick={() => count.value++}>{String(props.n) + ':' + count.value}</p>
}
function RenderThrows(props: { n: number }) @{
	const count = ref(0);
	onMounted(() => log.push('mount rt'));
	onUnmounted(() => log.push('unmount rt'));
	<p class="pl" onClick={() => count.value++}>{(props.n === 9 ? boom9() : String(props.n)) + ':' + count.value}</p>
}
function boom9(): string {
	throw new Error('render nine');
}
function TrySetupThrows() @{
	<div>
		@try {
			<SetupThrows n={n.value} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTrySetupThrows() @{ <TrySetupThrows /> }
function TryRenderThrows() @{
	<div>
		@try {
			<RenderThrows n={n.value} />
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}
export function HTryRenderThrows() @{ <TryRenderThrows /> }
