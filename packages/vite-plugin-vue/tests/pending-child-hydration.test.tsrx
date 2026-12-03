import { ref, vaporInteropPlugin } from 'vue';
import * as Vue from 'vue';

// A `@try` with `@pending` and no `@catch` renders a `Suspense` of its own,
// as a child component, like the boundary a `@catch` brings. As an expression
// child it couldn't hydrate: "No current hydration node was found", and the
// body no longer updated. The server renders the body the `Suspense` waits
// for, as `try-ssr.test.js` shows.

const count = ref(1);
const shown = ref(true);

function BesideText() @{
	<div>
		{'x' + count.value}
		@try {
			<p class="body">{'count ' + count.value}</p>
		} @pending {
			<i class="wait">{'wait'}</i>
		}
	</div>
}

function InBranch() @{
	<div>
		@if (shown.value) {
			<section>
				@try {
					<p class="body">{'count ' + count.value}</p>
				} @pending {
					<i class="wait">{'wait'}</i>
				}
			</section>
		}
	</div>
}

function InOuterTry() @{
	<div>
		@try {
			<section>
				@try {
					<p class="body">{'count ' + count.value}</p>
				} @pending {
					<i class="wait">{'wait'}</i>
				}
			</section>
		} @catch (err) {
			<b class="caught">{String(err)}</b>
		}
	</div>
}

const cases = [
	['beside an expression', BesideText, '<div>x1<p class="body">count 1</p></div>', 'x2count 2'],
	[
		'in an @if branch',
		InBranch,
		'<div><section><p class="body">count 1</p></section></div>',
		'count 2',
	],
	[
		'in an outer @try body',
		InOuterTry,
		'<div><section><p class="body">count 1</p></section></div>',
		'count 2',
	],
] as const;

describe('tsrx-vue hydrating a @try with @pending and no @catch', () => {
	beforeEach(() => {
		count.value = 1;
		shown.value = true;
	});

	it.each(cases)('hydrates one %s, then follows', async (_name, component, markup, text) => {
		container.innerHTML = markup;
		const server_node = container.querySelector('.body');
		const errors: unknown[] = [];
		const warnings: string[] = [];
		// Vue's `Suspense` needs the interop plugin in a Vapor app.
		const app = Vue.createVaporSSRApp(component).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			errors.push(error);
		};
		app.config.warnHandler = (message) => {
			warnings.push(message);
		};
		try {
			app.mount(container);
			await flush();
			expect(container.querySelector('.body')).toBe(server_node);
			count.value = 2;
			await flush();
			expect(container.querySelector('.body')).toBe(server_node);
			expect(container.textContent).toBe(text);
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
		} finally {
			app.unmount();
		}
	});
});

// A body that is only an `@if` or a `@switch` renders its branches as `v-if`
// elements in a fragment, which the server renders in `<!--[-->` markers
// (`try-ssr.test.js`) and the client hydrates, then follows.
const picked = ref(2);

function WholeIf() @{
	<div>
		@try {
			@if (picked.value === 1) {
				<i class="body">{'one'}</i>
			} @else if (picked.value === 2) {
				<b class="body">{'two ' + count.value}</b>
			} @else {
				<u class="body">{'other'}</u>
			}
		} @pending {
			<s class="wait">{'wait'}</s>
		}
	</div>
}

function WholeSwitch() @{
	<div>
		@try {
			@switch (picked.value) {
				@case 1: {
					<i class="body">{'one'}</i>
				}
				@case 2: {
					const label = 'two ';
					<b class="body">{label + count.value}</b>
				}
				@default: {
					<u class="body">{'other'}</u>
				}
			}
		} @pending {
			<s class="wait">{'wait'}</s>
		}
	</div>
}

function WholeIfWithoutElse() @{
	<div>
		@try {
			@if (picked.value !== 2) {
				<u class="body">{'other'}</u>
			}
		} @pending {
			<s class="wait">{'wait'}</s>
		}
	</div>
}

function WholeFragmentIf() @{
	<div>
		@try {
			@if (picked.value === 2) {
				<>
					<b class="body">{'two ' + count.value}</b>
					<i>{'!'}</i>
				</>
			} @else {
				<u class="body">{'other'}</u>
			}
		} @pending {
			<s class="wait">{'wait'}</s>
		}
	</div>
}

// A fragment around one element renders as that element (no range of its own).
function WholeSingleFragmentIf() @{
	<div>
		@try {
			@if (picked.value === 2) {
				<>
					<b class="body">{'two ' + count.value}</b>
				</>
			} @else {
				<u class="body">{'other'}</u>
			}
		} @pending {
			<s class="wait">{'wait'}</s>
		}
	</div>
}

const choices = [
	['an @if / @else if / @else', WholeIf, '<b class="body">two 1</b>', 'two 2', true],
	['a @switch', WholeSwitch, '<b class="body">two 1</b>', 'two 2', true],
	['an @if without @else', WholeIfWithoutElse, '<!---->', '', false],
	[
		'an @if / @else with a fragment branch',
		WholeFragmentIf,
		'<!--[--><b class="body">two 1</b><i>!</i><!--]-->',
		'two 2!',
		true,
	],
	[
		'an @if / @else with a branch that is a fragment around one element',
		WholeSingleFragmentIf,
		'<b class="body">two 1</b>',
		'two 2',
		true,
	],
] as const;

describe('tsrx-vue hydrating a @try body that is only a choice, beside @pending', () => {
	beforeEach(() => {
		count.value = 1;
		picked.value = 2;
	});

	it.each(choices)('hydrates %s, then follows', async (_name, component, markup, text, kept) => {
		container.innerHTML = `<div><!--[-->${markup}<!--]--></div>`;
		const server_node = container.querySelector('.body');
		const errors: unknown[] = [];
		const warnings: string[] = [];
		const app = Vue.createVaporSSRApp(component).use(vaporInteropPlugin);
		app.config.errorHandler = (error) => {
			errors.push(error);
		};
		app.config.warnHandler = (message) => {
			warnings.push(message);
		};
		try {
			app.mount(container);
			await flush();
			count.value = 2;
			await flush();
			if (kept) expect(container.querySelector('.body')).toBe(server_node);
			expect(container.textContent).toBe(text);

			picked.value = 3;
			await flush();
			expect(container.textContent).toBe('other');

			picked.value = 2;
			await flush();
			expect(container.textContent).toBe(text);
			expect(errors).toEqual([]);
			expect(warnings).toEqual([]);
		} finally {
			app.unmount();
		}
	});
});
