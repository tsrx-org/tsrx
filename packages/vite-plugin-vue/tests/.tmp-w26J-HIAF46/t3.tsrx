import { inject, onErrorCaptured, provide, ref, watchEffect } from 'vue';

export const on = ref(true);
export const name = ref('Ann');

export function reset(m?: string) {
	on.value = m !== 'off';
	name.value = 'Ann';
}

export function act(v: string) {
	if (v === 'on') on.value = true;
	else if (v === 'off') on.value = false;
	else if (v === 'name') name.value = name.value + '!';
}

function Reader(props: { tag: string }) @{
	const v = inject('k', 'none');
	<i class="reader">{props.tag + ':' + v}</i>
}

// review-F's HProvide: a sibling after the branch
export function HProvide() @{
	<div>
		@if (on.value) {
			provide('k', 'v-' + name.value);
			<section>
				<Reader tag="in" />
			</section>
		}
		<Reader tag="after" />
	</div>
}

// a sibling before the branch
export function HProvideBefore() @{
	<div>
		<Reader tag="before" />
		@if (on.value) {
			provide('k', 'b-' + name.value);
			<section>
				<Reader tag="in" />
			</section>
		}
	</div>
}

// the component provides itself; the branch provides over it
export function HProvideOver() @{
	provide('k', 'outer');
	<div>
		<Reader tag="before" />
		@if (on.value) {
			provide('k', 'inner');
			<section>
				<Reader tag="in" />
			</section>
		}
		<Reader tag="after" />
	</div>
}

// nested branches with statements, each providing
export function HProvideNested() @{
	<div>
		@if (on.value) {
			provide('k', 'one');
			<section>
				@if (name.value.length > 0) {
					provide('k', 'two');
					<p>
						<Reader tag="deep" />
					</p>
				}
				<Reader tag="mid" />
			</section>
		}
		<Reader tag="after" />
	</div>
}

// a branch statement injects what its component provides
export function HInjectOwn() @{
	provide('k', 'mine');
	<div>
		@if (on.value) {
			const got = inject('k', 'none');
			<p class="own">{'own:' + got}</p>
		}
	</div>
}

// two sibling branches: the second doesn't see the first's
export function HTwoBranches() @{
	<div>
		@if (on.value) {
			provide('k', 'first');
			<section>
				<Reader tag="a" />
			</section>
		}
		@if (on.value) {
			const x = 'second';
			<section>
				<Reader tag={x} />
			</section>
		}
	</div>
}

// a @switch case with statements provides
export function HSwitchProvide() @{
	<div>
		@switch (on.value ? 'a' : 'b') {
			@case 'a': {
				provide('k', 'case');
				<section>
					<Reader tag="case" />
				</section>
			}
			@default: {
				<b>{'d'}</b>
			}
		}
		<Reader tag="after" />
	</div>
}

// the branch is the component's whole output: attributes fall through to it
function RootBranch() @{
	@if (on.value) {
		provide('k', 'root-branch');
		<p class="rb">
			<Reader tag="rb" />
		</p>
	}
}
export function HAttrs() @{
	<div>
		<RootBranch rendered="user" provided="x" __rendered="y" />
	</div>
}

// a parent's error hook provides while the branch's statements run
function Watching() @{
	provide('k', 'own');
	<div>
		@if (on.value) {
			watchEffect(() => {
				throw new Error('watch');
			});
			const x = 'w';
			<section>
				<Recovered tag={x} />
			</section>
		}
		<Recovered tag="sibling" />
	</div>
}
function Recovered(props: { tag: string }) @{
	const v = inject('recovered', 'none');
	<i>{props.tag + ':' + v}</i>
}
export function HHook() @{
	provide('k', 'parent');
	onErrorCaptured(() => {
		provide('recovered', 'yes');
		return false;
	});
	<Watching />
}
