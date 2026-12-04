import { onMounted, onUnmounted, ref } from 'vue';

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

function pick() {
	log.push('eval');
	return n.value;
}

// a sibling throws as the body first renders: the body is dropped for the @catch
function FailedSibling() @{
	<div>
		@try {
			<section>
				<p>
					@switch (pick()) {
						@case 1: {
							<i>{'one'}</i>
						}
						@default: {
							<Counter label="fs" />
						}
					}
				</p>
				<span>
					{(() => {
						throw new Error('sibling');
					})()}
				</span>
			</section>
		} @catch (e) {
			<b>{'catch:' + (e as Error).message}</b>
		}
	</div>
}
export function HFailedSibling() @{ <FailedSibling /> }
