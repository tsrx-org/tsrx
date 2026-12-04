import * as Vue from 'vue';
import { onActivated, onBeforeUnmount, onDeactivated, onMounted, onUnmounted, ref } from 'vue';

const Keep: any = (Vue as any).VaporKeepAlive ?? Vue.KeepAlive;

// Reviewer RJ1: Codex round 1's shapes for #1604, in TSRX. modes: on, fail, sfail, cfail
export const on = ref(true);
export const shown = ref(true);
export const fail = ref(false);
export const late = ref(false);
export const name = ref('Ann');
export const log: string[] = [];
let timers = 0;

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	on.value = m !== 'off';
	shown.value = true;
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	late.value = false;
	name.value = 'Ann';
	log.length = 0;
	timers = 0;
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'show') shown.value = true;
	else if (v === 'hide') shown.value = false;
	else if (v === 'fail') fail.value = true;
	else if (v === 'ok') fail.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v === 'timers') log.push('live timers ' + timers);
	else if (v === 'retry') h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
}

function Thrower() @{
	if (fail.value) throw new Error('child');
	<em>{'kid'}</em>
}

function Thrower2() @{
	if (fail.value) throw new Error('second');
	<em>{'kid2'}</em>
}

function CatchThrower() @{
	if (fail.value) throw new Error('catch comp');
	<i>{'ct'}</i>
}

// C1. the inner @catch, deferred, throws; it registered a mounted hook and an unmount hook
export function HReplayAfterUnmount() @{
	<div>
		@try {
			<div class="ob">
				@try {
					<div class="ib">
						<Thrower />
					</div>
				} @catch (e) {
					onBeforeUnmount(() => {
						log.push('catch bum');
						timers--;
					});
					onMounted(() => {
						log.push('catch m');
						timers++;
					});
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

// C2. the inner @catch throws, and so does a sibling in the outer body: which error the outer @catch shows
export function HOuterSuppress() @{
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
				<Thrower2 />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'outer:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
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
	<i class="enabler">{'e'}</i>
}

// C3. the body's own @if, switched on by a body component as it mounts, creates a component that throws
export function HLateInBody() @{
	<div>
		@try {
			<div class="body">
				<Enabler />
				@if (late.value) {
					<LateThrower />
				}
				<Thrower />
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

function Kid(props: { n: string }) @{
	onMounted(() => log.push(props.n + ' m'));
	onUnmounted(() => log.push(props.n + ' um'));
	<i class="kid">{props.n}</i>
}

// C5. the @catch's root is a component: order of mounted hooks
export function HCatchRootComp() @{
	<div>
		@try {
			<div class="body">
				<Thrower />
			</div>
		} @catch (e) {
			onMounted(() => log.push('catch m'));
			<Kid n={'kid:' + (e as Error).message} />
		}
		<span>after</span>
	</div>
}

// C6. the @try is a KeepAlive branch; its @catch has activation hooks
export function HKeepActivated() @{
	<div>
		<Keep>
			@if (shown.value) {
				@try {
					<div class="body">
						<Thrower />
					</div>
				} @catch (e, reset) {
					onActivated(() => log.push('catch activated'));
					onDeactivated(() => log.push('catch deactivated'));
					<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
				}
			} @else {
				<span class="other">{'other'}</span>
			}
		</Keep>
		<span>after</span>
	</div>
}
