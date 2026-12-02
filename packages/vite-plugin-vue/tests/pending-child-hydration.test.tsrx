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
