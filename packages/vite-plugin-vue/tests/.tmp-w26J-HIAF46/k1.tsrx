import * as Vue from 'vue';
import { defineComponent, h, onBeforeMount, onErrorCaptured, onMounted, onUnmounted, ref, Teleport } from 'vue';

const Keep: any = (Vue as any).VaporKeepAlive ?? Vue.KeepAlive;

// Reviewer RJ1's shapes for #1604. modes: on (nothing throws), fail (server and client throw),
// sfail (only the server), cfail (only the client)
export const on = ref(true);
export const fail = ref(false);
export const late = ref(false);
export const tick = ref(0);
export const name = ref('Ann');
export const log: string[] = [];
let retried = 0;

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	on.value = m !== 'off';
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	late.value = false;
	tick.value = 0;
	name.value = 'Ann';
	retried = 0;
	log.length = 0;
	if (!server && !document.getElementById('target')) {
		const t = document.createElement('div');
		t.id = 'target';
		document.body.append(t);
	}
	if (!server) document.getElementById('target')!.innerHTML = '';
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'fail') fail.value = true;
	else if (v === 'ok') fail.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v === 'tick') tick.value++;
	else if (v === 'retry') {
		h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
		document.querySelectorAll('#target .retry').forEach((b) => (b as HTMLElement).click());
	}
}

function Thrower() @{
	if (fail.value) throw new Error('child');
	<em>{'kid'}</em>
}

function Thrower2() @{
	if (fail.value) throw new Error('two');
	<em>{'kid2'}</em>
}

function LateThrower() @{
	log.push('late setup');
	if (fail.value) throw new Error('late');
	<u>{'late'}</u>
}

function Enabler() @{
	onMounted(() => {
		log.push('enabler mounted');
		late.value = true;
	});
	<div class="enabler">
		@if (late.value) {
			<LateThrower />
		}
	</div>
}

function Watchdog() @{
	onErrorCaptured((e) => {
		log.push('outer hook ' + (e as Error).message);
	});
	<div class="wd">
		<LateBody />
	</div>
}

function LateBody() @{
	<div>
		@try {
			<div class="body">
				<Enabler />
				<Thrower />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// 1. a body component mounts another one as it mounts, which throws in setup
export function HLateSetup() @{
	<Watchdog />
}

function Bumper() @{
	onMounted(() => {
		log.push('bump');
		tick.value++;
	});
	<i>{'bump'}</i>
}

// 2. the body's own statements read a ref a body component changes as it mounts
export function HStmtRead() @{
	<div>
		@try {
			const t = tick.value;
			log.push('body render ' + t);
			<div class="body">
				<Bumper />
				<Thrower />
				{String(t)}
			</div>
		} @catch (e, reset) {
			log.push('catch render');
			onMounted(() => log.push('catch mounted'));
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

function Sib() @{
	onMounted(() => {
		log.push('sib sees retry=' + !!document.querySelector('.psc .retry') + ' body=' + !!document.querySelector('.psc .body'));
	});
	<span class="sib">{'sib'}</span>
}

// 3. a sibling's and the parent's mounted hooks look for the @catch
export function HParentSees() @{
	onMounted(() => {
		log.push('parent sees retry=' + !!document.querySelector('.psc .retry') + ' body=' + !!document.querySelector('.psc .body'));
	});
	<div class="psc">
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<Sib />
	</div>
}

function GrandKid(props: { n: string }) @{
	onBeforeMount(() => log.push(props.n + ' bm'));
	onMounted(() => log.push(props.n + ' m'));
	onUnmounted(() => log.push(props.n + ' um'));
	<s>{props.n}</s>
}

function CatchKid(props: { n: string }) @{
	log.push(props.n + ' setup');
	onBeforeMount(() => log.push(props.n + ' bm'));
	onMounted(() => log.push(props.n + ' m'));
	onUnmounted(() => log.push(props.n + ' um'));
	<i class="ck">
		{props.n}
		<GrandKid n={props.n + '.g'} />
	</i>
}

// 4. inner and outer bodies both throw
export function HNestedBoth() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (e) {
					log.push('inner catch render');
					onMounted(() => log.push('inner catch m'));
					<>
						<CatchKid n="ik" />
						<b class="ic">{'inner:' + (e as Error).message}</b>
					</>
				}
				<Thrower2 />
			</div>
		} @catch (e, reset) {
			log.push('outer catch render');
			<>
				<CatchKid n="ok" />
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
			</>
		}
		<span>after</span>
	</div>
}

function CatchThrower() @{
	if (fail.value) throw new Error('catch comp');
	<i>{'ct'}</i>
}

// 5. the inner @catch's component throws
export function HInnerCatchThrows() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (e) {
					<p class="ic">
						<CatchThrower />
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

function catch_check(e: unknown) {
	if (fail.value) throw new Error('catch inline');
	return 'inner:' + (e as Error).message;
}

// 6. the inner @catch's own expression throws
export function HInnerCatchInline() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (e) {
					<p class="ic">{catch_check(e)}</p>
				}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// 7. the order of the @catch's hooks and its components' hooks
export function HCatchHooks() @{
	onMounted(() => log.push('parent m'));
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			onBeforeMount(() => log.push('catch bm'));
			onMounted(() => log.push('catch m'));
			<div class="cw">
				<CatchKid n="k1" />
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</div>
		}
		<span>after</span>
	</div>
}

function Retrier(props: { reset: () => void }) @{
	onMounted(() => {
		if (retried++ === 0) {
			log.push('auto retry');
			fail.value = false;
			props.reset();
		}
	});
	<i>{'retrying'}</i>
}

// 8. the @catch retries once as it mounts
export function HAutoRetry() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
				{name.value}
			</div>
		} @catch (e, reset) {
			<p class="cw">
				<Retrier reset={reset} />
				{'caught:' + (e as Error).message}
			</p>
		}
		<span>after</span>
	</div>
}

// 9. the body starts with a Teleport
export function HTeleportFirst() @{
	<div>
		@try {
			<>
				<Teleport to="#target">
					<p class="tp">{'tp'}</p>
				</Teleport>
				<div class="body">
					<Thrower />
				</div>
			</>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

const Legacy = defineComponent({ setup: () => () => h('i', { class: 'v' }, 'vdom') });

// 10. the body starts with a VDOM component
export function HVdomFirst() @{
	<div>
		@try {
			<>
				<Legacy />
				<div class="body">
					<Thrower />
				</div>
			</>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// 11. the @catch teleports
export function HCatchTeleport() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			<Teleport to="#target">
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</Teleport>
		}
		<span>after</span>
	</div>
}

function Other() @{
	<span class="other">{'other'}</span>
}

// 12. the @try is a KeepAlive branch
export function HKeep() @{
	<div>
		<Keep>
			@if (on.value) {
				@try {
					<div class="body">
						<Thrower />
						{name.value}
					</div>
				} @catch (e, reset) {
					<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
				}
			} @else {
				<Other />
			}
		</Keep>
		<span>after</span>
	</div>
}

// 13. the @catch has a nested @try whose body throws as it renders
export function HCatchNested() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e, reset) {
			<div class="cw">
				@try {
					<p class="nb">
						<Thrower2 />
					</p>
				} @catch (e2) {
					onMounted(() => log.push('nested catch m'));
					<i class="nc">{'nested:' + (e2 as Error).message}</i>
				}
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</div>
		}
		<span>after</span>
	</div>
}
