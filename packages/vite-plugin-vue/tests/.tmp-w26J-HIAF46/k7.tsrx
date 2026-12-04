import * as Vue from 'vue';
import { onActivated, onDeactivated, onMounted, onUnmounted, ref } from 'vue';

const Keep: any = (Vue as any).VaporKeepAlive ?? Vue.KeepAlive;

// J2: finding B's variants (nested @try whose bodies both throw as the page hydrates) and E nested.
// modes: on, fail, cfail
export const on = ref(true);
export const shown = ref(true);
export const fail = ref(false);
export const log: string[] = [];

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	on.value = m !== 'off';
	shown.value = true;
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	log.length = 0;
}

export function act(v: string, h: HTMLElement) {
	if (v === 'show') shown.value = true;
	else if (v === 'hide') shown.value = false;
	else if (v === 'ok') fail.value = false;
	else if (v === 'retry') h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
}

function T(props: { m: string }) @{
	if (fail.value) throw new Error(props.m);
	<em>{props.m}</em>
}

function CT(props: { m: string }) @{
	log.push('ct ' + props.m);
	if (fail.value) throw new Error(props.m);
	<i>{props.m}</i>
}

function Kid(props: { n: string }) @{
	log.push(props.n + ' setup');
	onMounted(() => log.push(props.n + ' m'));
	onUnmounted(() => log.push(props.n + ' um'));
	<i class="kid">{props.n}</i>
}

function MountThrower() @{
	onMounted(() => {
		if (fail.value) throw new Error('mounted');
	});
	<s>{'mt'}</s>
}

// B1. the inner @try comes after the outer body's own thrower; its @catch throws
export function HInnerAfter() @{
	<div>
		@try {
			<div class="ob">
				<T m="second" />
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch (e) {
					log.push('inner catch render');
					onMounted(() => log.push('inner catch m'));
					<p class="ic">
						<CT m="catch comp" />
						{'inner:' + (e as Error).message}
					</p>
				}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B2. two inner @trys before the outer body's thrower, both @catches throw
export function HTwoInner() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib1">
						<T m="child1" />
					</div>
				} @catch (e) {
					log.push('inner1 catch render');
					<p class="ic1">
						<CT m="ca" />
						{'inner1:' + (e as Error).message}
					</p>
				}
				@try {
					<div class="ib2">
						<T m="child2" />
					</div>
				} @catch (e) {
					log.push('inner2 catch render');
					<p class="ic2">
						<CT m="cb" />
						{'inner2:' + (e as Error).message}
					</p>
				}
				<T m="second" />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B3. three levels, every body throws; the innermost @catch throws too
export function HThreeLevels() @{
	<div>
		@try {
			<div class="pb">
				@try {
					<div class="ob">
						@try {
							<div class="ib">
								<T m="i" />
							</div>
						} @catch (e) {
							log.push('i catch render ' + (e as Error).message);
							<p class="ic">
								<CT m="ci" />
							</p>
						}
						<T m="o" />
					</div>
				} @catch (e) {
					log.push('o catch render ' + (e as Error).message);
					<p class="oc">
						<Kid n="ok" />
						{'o:' + (e as Error).message}
					</p>
				}
				<T m="p" />
			</div>
		} @catch (e, reset) {
			log.push('p catch render ' + (e as Error).message);
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'p:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B4. the inner @catch's own code throws as it renders
export function HInnerInline() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch (e) {
					log.push('inner catch render');
					if (fail.value) throw new Error('inline');
					<p class="ic">{'inner:' + (e as Error).message}</p>
				}
				<T m="second" />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B5. the outer body also throws from a mounted hook
export function HOuterMounted() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch (e) {
					log.push('inner catch render');
					onMounted(() => log.push('inner catch m'));
					<>
						<Kid n="ik" />
						<b class="ic">{'inner:' + (e as Error).message}</b>
					</>
				}
				<MountThrower />
				<T m="second" />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

function KeptTry() @{
	<div class="kept">
		@try {
			<div class="body">
				<T m="child" />
			</div>
		} @catch (e, reset) {
			onActivated(() => log.push('catch activated'));
			onDeactivated(() => log.push('catch deactivated'));
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
	</div>
}

// E2. the @try is inside a component that is a KeepAlive branch
export function HKeepNested() @{
	<div>
		<Keep>
			@if (shown.value) {
				<KeptTry />
			} @else {
				<span class="other">{'other'}</span>
			}
		</Keep>
		<span>after</span>
	</div>
}

function boom(m: string): string {
	if (fail.value) throw new Error(m);
	return m;
}

// B6. the inner @catch's output expression throws as it renders (a throw out of the boundary's fallback call)
export function HInnerExpr() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch (e) {
					<p class="ic">{boom('expr')}</p>
				}
				<T m="second" />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B7. the inner @catch's parameter pattern throws
export function HInnerParam() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch ({ cause: { code } }) {
					<p class="ic">{String(code)}</p>
				}
				<T m="second" />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// B8. only the inner body throws; its @catch's expression throws (the outer @try swaps for it)
export function HInnerExprAlone() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<T m="child" />
					</div>
				} @catch (e) {
					<p class="ic">{boom('expr')}</p>
				}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}
