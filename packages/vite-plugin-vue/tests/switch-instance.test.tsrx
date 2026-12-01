import { inject, onMounted, onUnmounted, provide, ref, useAttrs } from 'vue';
import { defineVaporComponent } from 'vue-jsx-vapor';

// A `@switch` whose discriminant or a case test calls an owner function or
// `inject` keeps the shared lowering: in the lowering's `computed` getter,
// which Vue runs again with no current instance, `useAttrs()` threw and
// `inject()` returned its default after the first update.

const n = ref(1);
const log: string[] = [];

function Counter(props: { label: string }) @{
	const count = ref(0);
	onMounted(() => log.push('mount ' + props.label));
	onUnmounted(() => log.push('unmount ' + props.label));
	<button class="counter" onClick={() => count.value++}>
		{props.label + ':' + count.value}
	</button>
}

function AttrsSwitch() @{
	<p>
		@switch (String(useAttrs().title) + n.value) {
			@case 'T1': {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="attrs" />
			}
		}
	</p>
}

const ObjAttrs = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (String(useAttrs().title) + n.value) {
					@case 'T1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="object" />
					}
				}
			</p>
		);
	},
});

function TryInject() @{
	<div>
		@try {
			<p>
				@switch (inject('mode', 'none') + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="try" />
					}
				}
			</p>
		} @catch (e) {
			<b>{'caught ' + (e as Error).message}</b>
		}
	</div>
}

function injected_mode() {
	return inject('mode', 'none');
}

const ObjHelper = defineVaporComponent({
	setup() {
		return (
			<p>
				@switch (injected_mode() + n.value) {
					@case 'M1': {
						<i>{'one'}</i>
					}
					@default: {
						<Counter label="helper" />
					}
				}
			</p>
		);
	},
});

function CaseInject() @{
	<p>
		@switch (n.value) {
			@case inject('one', 0): {
				<i>{'one'}</i>
			}
			@default: {
				<Counter label="case" />
			}
		}
	</p>
}

function Provider() @{
	provide('mode', 'M');
	provide('one', 1);
	<div>
		<AttrsSwitch title="T" />
		<ObjAttrs title="T" />
		<TryInject />
		<CaseInject />
		<ObjHelper />
	</div>
}

describe('tsrx-vue @switch whose discriminant or case test needs the component', () => {
	it('follows its value after the first update', async () => {
		n.value = 1;
		await render(Provider);
		const texts = () => Array.from(container.querySelectorAll('p'), (p) => p.textContent);
		expect(texts()).toEqual(['one', 'one', 'one', 'one', 'one']);
		for (const [value, expected] of [
			[2, ['attrs:0', 'object:0', 'try:0', 'case:0', 'helper:0']],
			[3, ['attrs:0', 'object:0', 'try:0', 'case:0', 'helper:0']],
			[1, ['one', 'one', 'one', 'one', 'one']],
			[2, ['attrs:0', 'object:0', 'try:0', 'case:0', 'helper:0']],
		] as const) {
			n.value = value;
			await flush();
			expect(texts()).toEqual(expected);
		}
		expect(container.textContent).not.toContain('caught');
	});
});
