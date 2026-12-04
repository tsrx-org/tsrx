import * as Vue from 'vue';
import { getCurrentInstance, inject, onMounted, onUnmounted, provide, ref, useAttrs, useSlots } from 'vue';

export const log: string[] = [];
export const n = ref(1);
export function reset(mode?: string) {
	log.length = 0;
	n.value = Number(mode ?? '1');
}
function who(): string {
	const vi = (Vue as any).currentInstance;
	const name = vi?.type?.name ?? vi?.type?.__name ?? (vi ? 'anon' : 'null');
	return name + '/' + (getCurrentInstance() ? 'gci' : 'nogci');
}
function info(site: string): string {
	const attrs = useAttrs();
	const slots = useSlots();
	const r = [
		'who=' + who(),
		'title=' + String(attrs.title),
		'slots=' + Object.keys(slots).join('+'),
		'k=' + String(inject('k', 'none')),
		'own=' + String(inject('own', 'none')),
	].join(' ');
	onMounted(() => log.push(site + ' mounted'));
	onUnmounted(() => log.push(site + ' unmounted'));
	provide('fromBody', site);
	return r;
}
function Reader() @{
	<i class="reader">{'reader fromBody=' + String(inject('fromBody', 'none'))}</i>
}
function boom(): string {
	throw new Error('boom');
}

// baseline: the component's own setup
function Direct() @{
	provide('own', 'O');
	const i = info('direct');
	<div class="direct">
		<p>{i}</p>
		<Reader />
	</div>
}
// @try body statement + output
function InTry() @{
	provide('own', 'O');
	<div class="try">
		@try {
			const i = info('try-stmt');
			<section>
				<p>{i + ' n=' + n.value}</p>
				<Reader />
			</section>
		} @catch (e) {
			<b>{'caught'}</b>
		}
		<Reader />
	</div>
}
// @try body expression only
function InTryExpr() @{
	provide('own', 'O');
	<div class="tryexpr">
		@try {
			<p>{info('try-expr')}</p>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
// @catch body (no @pending)
function InCatch() @{
	provide('own', 'O');
	<div class="catch">
		@try {
			<p>{boom()}</p>
		} @catch (e) {
			const i = info('catch');
			<section>
				<p>{i}</p>
				<Reader />
			</section>
		}
	</div>
}
// @catch body beside @pending (helper component)
function InPendCatch() @{
	provide('own', 'O');
	<div class="pcatch">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			const i = info('pcatch');
			<section>
				<p>{i}</p>
				<Reader />
			</section>
		}
	</div>
}
// @try body beside @pending (Suspense default slot)
function InPendTry() @{
	provide('own', 'O');
	<div class="ptry">
		@try {
			const i = info('ptry');
			<section>
				<p>{i}</p>
				<Reader />
			</section>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<b>{'caught'}</b>
		}
	</div>
}
function Parent(props: { which: any }) @{
	provide('k', 'K');
	const C = props.which;
	<C title="T">
		<u>{'slot'}</u>
	</C>
}
export function HDirect() @{ <Parent which={Direct} /> }
export function HInTry() @{ <Parent which={InTry} /> }
export function HInTryExpr() @{ <Parent which={InTryExpr} /> }
export function HInCatch() @{ <Parent which={InCatch} /> }
export function HInPendCatch() @{ <Parent which={InPendCatch} /> }
export function HInPendTry() @{ <Parent which={InPendTry} /> }
