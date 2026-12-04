import { ref } from 'vue';

export const k = ref(0);
export function reset() {
	k.value = 0;
}
function boom(): string {
	throw new Error('boom');
}
function PendCatch(props: any) @{
	<div class="pc">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{props.children}{String(k.value)}</p>
		}
	</div>
}
function PlainCatch(props: any) @{
	<div class="c">
		@try {
			<p>{boom()}</p>
		} @catch (e) {
			<p class="caught">{props.children}{String(k.value)}</p>
		}
	</div>
}
function PendDestr({ children }: any) @{
	<div class="pd">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{children}{String(k.value)}</p>
		}
	</div>
}
function PendConst(props: any) @{
	const { children } = props;
	<div class="pk">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{children}{String(k.value)}</p>
		}
	</div>
}
function Bare(props: any) @{
	<div class="bare">{props.children}</div>
}
function Kid() @{
	<b class="kid">{'kid' + k.value}</b>
}
export function HPendCatch() @{
	<PendCatch>
		<Kid />
	</PendCatch>
}
export function HPlainCatch() @{
	<PlainCatch>
		<Kid />
	</PlainCatch>
}
export function HPendDestr() @{
	<PendDestr>
		<Kid />
	</PendDestr>
}
export function HPendConst() @{
	<PendConst>
		<Kid />
	</PendConst>
}
export function HPendCatchProp() @{
	<PendCatch children="prop" />
}
export function HPlainCatchProp() @{
	<PlainCatch children="prop" />
}
export function HPendDestrProp() @{
	<PendDestr children="prop" />
}
export function HBareProp() @{
	<Bare children="prop" />
}
function PendLabel(props: any) @{
	<div class="pl">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{props.label}</p>
		}
	</div>
}
export function HPendLabel() @{
	<PendLabel label="L" />
}
function PendUs(props: any) @{
	const my_value = 'mv';
	const _lead = 'ld';
	<div class="pu">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{my_value}{_lead}{props.children}</p>
		}
	</div>
}
export function HPendUs() @{
	<PendUs>
		<Kid />
	</PendUs>
}
function PendTest(props: any) @{
	<div class="pt">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p class="caught">{props.children ? <u>{props.children}</u> : 'none'}</p>
		}
	</div>
}
export function HPendTest() @{
	<PendTest>
		<Kid />
	</PendTest>
}
export function HPendTestEmpty() @{
	<PendTest />
}
