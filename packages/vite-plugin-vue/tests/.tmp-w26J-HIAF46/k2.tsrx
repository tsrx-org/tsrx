import * as Vue from 'vue';
import { onBeforeMount, onErrorCaptured, onMounted, onUnmounted, ref, Teleport } from 'vue';

const Keep: any = (Vue as any).VaporKeepAlive ?? Vue.KeepAlive;

// Reviewer RJ1's shapes for #1604 where the body throws in a branch scope, so the server
// renders the @catch when it throws there. modes: on, fail (server and client), sfail (server),
// cfail (client)
export const on = ref(true);
export const shown = ref(true);
export const fail = ref(false);
export const name = ref('Ann');
export const log: string[] = [];

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	on.value = m !== 'off';
	shown.value = true;
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	name.value = 'Ann';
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
	else if (v === 'show') shown.value = true;
	else if (v === 'hide') shown.value = false;
	else if (v === 'fail') fail.value = true;
	else if (v === 'ok') fail.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v === 'retry') {
		h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
		document.querySelectorAll('#target .retry').forEach((b) => (b as HTMLElement).click());
	}
}

function Sib() @{
	onMounted(() => {
		log.push('sib sees retry=' + !!document.querySelector('.psc .retry'));
	});
	<span class="sib">{'sib'}</span>
}

// 1. a sibling's and the parent's mounted hooks look for the @catch the server rendered
export function HParentSeesScope() @{
	onMounted(() => {
		log.push('parent sees retry=' + !!document.querySelector('.psc .retry'));
	});
	<div class="psc">
		@try {
			<div class="body">
				@if (on.value) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<Sib />
	</div>
}

// 2. the @catch the server rendered teleports
export function HCatchTeleportScope() @{
	<div>
		@try {
			<div class="body">
				@if (on.value) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e, reset) {
			<Teleport to="#target">
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</Teleport>
		}
		<span>after</span>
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

// 3. the order of the hooks of the @catch the server rendered
export function HCatchHooksScope() @{
	onMounted(() => log.push('parent m'));
	<div>
		@try {
			<div class="body">
				@if (on.value) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e, reset) {
			onBeforeMount(() => log.push('catch bm'));
			onMounted(() => log.push('catch m'));
			onUnmounted(() => log.push('catch um'));
			<div class="cw">
				<CatchKid n="k1" />
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			</div>
		}
		<span>after</span>
	</div>
}

function Watchdog(props: { children?: any }) @{
	onErrorCaptured((e) => {
		log.push('outer hook ' + (e as Error).message);
	});
	<div class="wd">{props.children}</div>
}

// 4. inner and outer bodies both throw in a scope, under a component with an error hook
export function HNestedScope() @{
	<Watchdog>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						@if (on.value) {
							if (fail.value) throw new Error('inner');
							const label = 'I' + name.value;
							<p>{label}</p>
						}
					</div>
				} @catch (e) {
					log.push('inner catch render');
					onMounted(() => log.push('inner catch m'));
					<b class="ic">{'inner:' + (e as Error).message}</b>
				}
				<section>
					@if (on.value) {
						if (fail.value) throw new Error('outer');
						const label = 'O' + name.value;
						<p>{label}</p>
					}
				</section>
			</div>
		} @catch (e, reset) {
			log.push('outer catch render');
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
	</Watchdog>
}

// 5. the inner body throws in a scope, under an outer @try and a component with an error hook
export function HInnerOnlyScope() @{
	<Watchdog>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						@if (on.value) {
							if (fail.value) throw new Error('inner');
							const label = 'I' + name.value;
							<p>{label}</p>
						}
					</div>
				} @catch (e, reset) {
					log.push('inner catch render');
					onMounted(() => log.push('inner catch m'));
					<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'inner:' + (e as Error).message}</b>
				}
				<em>{name.value}</em>
			</div>
		} @catch (e, reset) {
			log.push('outer catch render');
			<b class="oretry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
	</Watchdog>
}

function Hider() @{
	onMounted(() => {
		log.push('hider hides');
		shown.value = false;
	});
	<span class="hider">{'h'}</span>
}

// 6. the @try goes away in the window: a sibling's mounted hook removes it
export function HGoneInWindow() @{
	<div>
		@if (shown.value) {
			@try {
				<div class="body">
					@if (on.value) {
						if (fail.value) throw new Error('scope');
						const label = 'L' + name.value;
						<p>{label}</p>
					}
				</div>
			} @catch (e, reset) {
				onMounted(() => log.push('catch m'));
				onUnmounted(() => log.push('catch um'));
				<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
			}
		}
		<Hider />
	</div>
}

// 7. the @try is a KeepAlive branch that a sibling's mounted hook deactivates in the window
export function HKeepHideInWindow() @{
	<div>
		<Keep>
			@if (shown.value) {
				@try {
					<div class="body">
						@if (on.value) {
							if (fail.value) throw new Error('scope');
							const label = 'L' + name.value;
							<p>{label}</p>
						}
					</div>
				} @catch (e, reset) {
					onMounted(() => log.push('catch m'));
					onUnmounted(() => log.push('catch um'));
					<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
				}
			} @else {
				<span class="other">{'other'}</span>
			}
		</Keep>
		<Hider />
	</div>
}

// 8. @try with @pending, the body throwing in a scope
export function HPendingScope() @{
	<div>
		@try {
			<div class="body">
				@if (on.value) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @pending {
			<p class="loading">{'loading'}</p>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

function Focuser() @{
	const el = ref<HTMLElement | null>(null);
	onMounted(() => {
		el.value?.focus();
		log.push('focused ' + (document.activeElement === el.value) + ' connected=' + !!el.value?.isConnected);
	});
	<button class="retry" ref={el}>{'retry'}</button>
}

// 9. a @catch component focuses itself as it mounts
export function HCatchFocus() @{
	<div>
		@try {
			<div class="body">
				@if (on.value) {
					if (fail.value) throw new Error('scope');
					const label = 'L' + name.value;
					<p>{label}</p>
				}
			</div>
		} @catch (e) {
			<p class="cw">
				<Focuser />
				{'caught:' + (e as Error).message}
			</p>
		}
		<span>after</span>
	</div>
}
