import { ref } from 'vue';

// A Vue without the instance setters `instance_computed` uses, such as a
// later one that renamed them: it warns once and runs a plain `computed`.
vi.mock('vue', async (importOriginal) => ({
	...(await importOriginal<Record<string, unknown>>()),
	setCurrentInstance: undefined,
	restoreCurrentInstance: undefined,
}));

const n = ref(1);

function Pick() @{
	<p>
		@switch (n.value) {
			@case 1: {
				<i>{'one'}</i>
			}
			@default: {
				<b>{'other'}</b>
			}
		}
	</p>
}

function Both() @{
	<div>
		<Pick />
		<Pick />
	</div>
}

describe('tsrx-vue instance_computed without Vue instance setters', () => {
	it('warns once and still follows its value', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			n.value = 1;
			await render(Both);
			n.value = 2;
			await flush();
			expect(container.textContent).toBe('otherother');
			const messages = warn.mock.calls
				.map((call) => String(call[0]))
				.filter((message) => message.includes('@tsrx/vue-runtime'));
			expect(messages).toHaveLength(1);
			expect(messages[0]).toContain('setCurrentInstance');
		} finally {
			warn.mockRestore();
		}
	});
});
