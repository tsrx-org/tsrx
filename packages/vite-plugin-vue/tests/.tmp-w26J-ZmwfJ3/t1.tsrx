import { ref } from 'vue';

// modes: on (nothing throws), fail (server and client throw), sfail (only the server), cfail (only the client)
export const on = ref(true);
export const fail = ref(false);
export const name = ref('Ann');
export const log: string[] = [];

export function reset(m?: string) {
	const server = typeof document === 'undefined';
	on.value = m !== 'off';
	fail.value = m === 'fail' || (m === 'sfail' && server) || (m === 'cfail' && !server);
	name.value = 'Ann';
}

export function act(v: string, h: HTMLElement) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'fail') fail.value = true;
	else if (v === 'ok') fail.value = false;
	else if (v === 'name') name.value = name.value + '!';
	else if (v === 'click') h.querySelectorAll('.counter').forEach((b) => (b as HTMLElement).click());
	else if (v === 'retry') h.querySelectorAll('.retry').forEach((b) => (b as HTMLElement).click());
}

function Counter() @{
	const count = ref(0);
	<button class="counter" onClick={() => count.value++}>{'c' + count.value}</button>
}

function Thrower() @{
	if (fail.value) throw new Error('child');
	<em>{'kid'}</em>
}

function check(v: string) {
	if (fail.value) throw new Error('inline');
	return v;
}

// a scope (branch with statements) throws: review-F's HTryStmt
export function HScope() @{
	<div>
		@try {
			<div>
				@if (on.value) {
					log.push('run');
					if (fail.value) throw new Error('boom');
					const label = 'L' + name.value;
					<p>
						{label}
						<Counter />
					</p>
				}
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// a child component's setup throws
export function HChild() @{
	<div>
		@try {
			<div>
				<Thrower />
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// the content's own inline expression throws
export function HInline() @{
	<div>
		@try {
			<div>
				<p>{check(name.value)}</p>
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// the @try body is a fragment
export function HFrag() @{
	<div>
		@try {
			<>
				<p>{name.value}</p>
				<Thrower />
			</>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// the @try is the component's whole output, its body a branch with statements
export function HRoot() @{
	@try {
		<section>
			@if (on.value) {
				if (fail.value) throw new Error('root');
				const label = 'R' + name.value;
				<p>{label}</p>
			}
		</section>
	} @catch (e, reset) {
		<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
	}
}

// a component in an @if branch, with no statements (no scope), throws
export function HIfThrower() @{
	<div>
		@try {
			<div>
				@if (on.value) {
					<Thrower />
				}
				{name.value}
			</div>
		} @catch (e, reset) {
			<b class="retry" onClick={() => { fail.value = false; reset(); }}>{'caught:' + (e as Error).message}</b>
		}
		<span>after</span>
	</div>
}

// a scope throws with no @try around it: the error goes to the app's handler
export function HScopeNoTry() @{
	<div>
		<div>
			@if (on.value) {
				if (fail.value) throw new Error('bare');
				const label = 'L' + name.value;
				<p>
					{label}
					<Counter />
				</p>
			}
			{name.value}
		</div>
		<span>after</span>
	</div>
}

// the same with a plain component, no scope
export function HIfThrowerNoTry() @{
	<div>
		<div>
			@if (on.value) {
				<Thrower />
			}
			{name.value}
		</div>
		<span>after</span>
	</div>
}
