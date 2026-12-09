import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createSSRApp, watchEffect } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { tsrxVue } from '../src/index.js';

// On the client a boundary is a component, and its `@try` body and `@catch`
// run as its setup. The server calls it as a functional component, which has
// no setup, and runs them as one (`run_as_setup`): each render here, apart
// from the prefetch hook, is what a client-only mount of the same component
// renders.
const FIXTURE = `import { computed, createSSRApp, effectScope, getCurrentScope, inject, onErrorCaptured, onMounted, onScopeDispose, onServerPrefetch, provide, ref, resolveComponent, watch, watchEffect } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { TsrxErrorBoundary } from '@tsrx/vue/error-boundary';
function Reader(props: { tag: string }) @{
	const value = inject('key', 'none');
	<i>{props.tag + ':' + value}</i>
}
export function Body() @{
	provide('key', 'own');
	<div>
		<Reader tag="before" />
		@try {
			provide('key', 'body');
			<p>
				<Reader tag="in" />
			</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
		<Reader tag="after" />
	</div>
}
export function Branch() @{
	<div>
		@try {
			<p>
				<Reader tag="before" />
				@if (true) {
					provide('key', 'branch');
					<section>
						<Reader tag="in" />
					</section>
				}
				<Reader tag="after" />
			</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
		<Reader tag="outside" />
	</div>
}
export const total = computed(() => 3);
export const scopes: unknown[] = [];
export function SharedTotal() @{
	<div>
		@try {
			scopes.push(getCurrentScope());
			<p>{String(total.value)}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
		@try {
			fail();
			<p>{'body'}</p>
		} @catch (e) {
			scopes.push(getCurrentScope());
			<b>{String(total.value)}</b>
		}
	</div>
}
function fail() {
	throw new Error('body');
}
export function Catch() @{
	<div>
		@try {
			<p>{fail()}</p>
		} @catch (e) {
			provide('key', 'catch');
			<b>
				<Reader tag="in" />
			</b>
		}
		<Reader tag="after" />
	</div>
}
export function Thrown() @{
	<div>
		@try {
			provide('key', 'body');
			<p>{fail()}</p>
		} @catch (e) {
			<b>
				<Reader tag="catch" />
			</b>
		}
		<Reader tag="after" />
	</div>
}
export function Pending() @{
	<div>
		@try {
			provide('key', 'body');
			<p>
				<Reader tag="in" />
			</p>
		} @pending {
			<b>{'wait'}</b>
		} @catch (e) {
			<b>{String(e)}</b>
		}
		<Reader tag="after" />
	</div>
}
export function Nested() @{
	<div>
		@try {
			provide('key', 'outer');
			<p>
				<Reader tag="before" />
				@try {
					provide('key', 'inner');
					<u>
						<Reader tag="in" />
					</u>
				} @catch (e) {
					<b>{String(e)}</b>
				}
				<Reader tag="after" />
			</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export function Fragment() @{
	@try {
		provide('key', 'body');
		<>
			<Reader tag="a" />
			<Reader tag="b" />
		</>
	} @catch (e) {
		<b>{String(e)}</b>
	}
}
export const calls: string[] = [];
export function Watched() @{
	onErrorCaptured((error) => {
		calls.push('hook ' + String(error));
		return false;
	});
	<div>
		@try {
			watchEffect(() => {
				throw new Error('watch');
			});
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export function WatchedCatch() @{
	<div>
		@try {
			<p>{fail()}</p>
		} @catch (e) {
			watchEffect(() => {
				throw new Error('watch');
			});
			<b>{String(e)}</b>
		}
	</div>
}
function Sibling() @{
	watch(count, () => {
		throw new Error('sibling');
	}, { flush: 'sync' });
	<s>{'sibling'}</s>
}
export function SiblingWatches() @{
	<div>
		<Sibling />
		@try {
			count.value++;
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export function Hooks() @{
	<div>
		@try {
			onMounted(() => {});
			onServerPrefetch(() => {
				calls.push('prefetch');
			});
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
function Fails() @{
	<u>{fail()}</u>
}
export function ChildFails() @{
	<div>
		@try {
			calls.push('body');
			<p>
				<Fails />
			</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export const count = ref(0);
// Requests that a watcher and a composable abort when they stop.
export const requests: AbortSignal[] = [];
function request() {
	const controller = new AbortController();
	requests.push(controller.signal);
	return () => controller.abort();
}
function use_request() {
	onScopeDispose(request());
}
export function Requests() @{
	<div>
		@try {
			watchEffect((on_cleanup) => {
				on_cleanup(request());
			});
			use_request();
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export async function render_in_scope() {
	const scope = effectScope();
	await scope.run(() => renderToString(createSSRApp(Requests)));
	scope.stop();
}
export function Warns() @{
	onErrorCaptured((error, _instance, info) => {
		calls.push(info + ' ' + String(error));
	});
	<div>
		@try {
			resolveComponent('Missing');
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export { Warns as WarnsAndWatches };
// A plain-function call, as earlier compilers emitted, in a scope of its own.
export function PlainCall() @{
	<div>
		@try {
			const scope = effectScope();
			const inner = scope.run(() =>
				TsrxErrorBoundary({
					content: () => {
						watchEffect(() => {
							calls.push('watch ' + count.value);
						}, { flush: 'sync' });
						return <i>{'inner'}</i>;
					},
					fallback: () => <b>{'caught'}</b>,
				})
			);
			scope.stop();
			count.value++;
			<p>{inner}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}
export function PlainCallWatched() @{
	<div>
		@try {
			const inner = TsrxErrorBoundary({
				content: () => {
					watchEffect(() => {
						throw new Error('watch');
					});
					return <i>{'inner'}</i>;
				},
				fallback: (error: unknown) => <b>{'inner ' + String(error)}</b>,
			});
			<p>{inner}</p>
		} @catch (e) {
			<b>{'outer ' + String(e)}</b>
		}
	</div>
}
// A boundary that is the app's root has no parent.
export const Root = TsrxErrorBoundary;
export const root_props = {
	content: () => {
		watchEffect(() => {
			throw new Error('watch');
		});
		return <p>{'body'}</p>;
	},
	fallback: (error: unknown) => <b>{String(error)}</b>,
};
// A setup that renders another app, whose boundary renders while this setup runs.
export const reentered: Promise<string>[] = [];
export function Reenters() @{
	reentered.push(renderToString(createSSRApp(Body)));
	<div>
		<Reader tag="outer" />
	</div>
}
`;

/** @type {string} */
let dir;
/** @type {Record<string, import('vite').ViteDevServer>} */
const servers = {};

// As in try-ssr.test.js: Vue's bundler build, which a server resolves without
// the `node` condition, exports its instance setters; the Node build doesn't.
const BUNDLER_CONDITIONS = ['import', 'module', 'browser', 'default'];

beforeAll(async () => {
	dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '.tmp-try-provide-ssr-'));
	writeFileSync(join(dir, 'shapes.tsrx'), FIXTURE);
	writeFileSync(
		join(dir, 'vue-entry.js'),
		"export { createSSRApp, watchEffect } from 'vue';\nexport { renderToString } from 'vue/server-renderer';\n",
	);
	/** @type {import('vite').InlineConfig} */
	const config = {
		root: dir,
		configFile: false,
		logLevel: 'silent',
		plugins: [tsrxVue()],
		optimizeDeps: { noDiscovery: true, include: [] },
		server: { middlewareMode: true, hmr: false, watch: null },
	};
	servers.node = await createServer({ ...config, cacheDir: join(dir, '.vite') });
	/** @type {import('vite').InlineConfig} */
	const bundler_config = {
		...config,
		resolve: { conditions: BUNDLER_CONDITIONS },
		ssr: {
			noExternal: true,
			resolve: { conditions: BUNDLER_CONDITIONS, externalConditions: BUNDLER_CONDITIONS },
		},
		define: {
			__VUE_OPTIONS_API__: 'true',
			__VUE_PROD_DEVTOOLS__: 'false',
			__VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false',
		},
	};
	servers.bundler = await createServer({
		...bundler_config,
		cacheDir: join(dir, '.vite-bundler'),
	});
	// Vue's bundler build reads `process.env.NODE_ENV` from its bundler.
	servers.production = await createServer({
		...bundler_config,
		cacheDir: join(dir, '.vite-production'),
		define: { ...bundler_config.define, 'process.env.NODE_ENV': '"production"' },
	});
});

afterAll(async () => {
	await Promise.all(Object.values(servers).map((server) => server.close()));
	rmSync(dir, { recursive: true, force: true });
});

/** @param {{ requests: AbortSignal[] }} module */
const aborted = (module) => module.requests.map((signal) => signal.aborted);

/** @param {string} html */
const strip = (html) => html.replace(/<!--.*?-->/g, '');

/**
 * @param {'node' | 'bundler' | 'production'} build
 * @param {string} name
 */
async function render_in(build, name) {
	const server = servers[build];
	const module = await server.ssrLoadModule('/shapes.tsrx');
	module.calls.length = 0;
	module.requests.length = 0;
	const vue =
		build === 'node'
			? { createSSRApp, renderToString, watchEffect }
			: await server.ssrLoadModule('/vue-entry.js');
	const app = vue.createSSRApp(module[name], name === 'Root' ? module.root_props : null);
	/** @type {string[]} */
	const warnings = [];
	app.config.warnHandler = (/** @type {string} */ message) => {
		warnings.push(message);
		if (name === 'Warns') throw new Error('warnHandler');
		if (name === 'WarnsAndWatches') {
			vue.watchEffect(() => {
				throw new Error('warnHandler');
			});
		}
	};
	/** @type {string[]} */
	const handled = [];
	app.config.errorHandler = (/** @type {unknown} */ error) => {
		handled.push(String(error));
	};
	const html = strip(await vue.renderToString(app));
	return { html, warnings, handled, module };
}

describe.each(/** @type {const} */ (['node', 'bundler']))(
	"[vue] a @try's setup calls on the server (%s build)",
	(build) => {
		const render = (/** @type {string} */ name) => render_in(build, name);

		/**
		 * @param {string} name
		 * @param {string} html
		 */
		async function expect_html(name, html) {
			const result = await render(name);
			expect(result.html).toBe(html);
			expect(result.warnings).toEqual([]);
			expect(result.handled).toEqual([]);
		}

		it('provide to what the body renders, not to its siblings', async () => {
			await expect_html(
				'Body',
				'<div><i>before:own</i><p><i>in:body</i></p><i>after:own</i></div>',
			);
		});

		it("provide to a branch's output only, from a branch in the body", async () => {
			await expect_html(
				'Branch',
				'<div><p><i>before:none</i><section><i>in:branch</i></section><i>after:none</i></p><i>outside:none</i></div>',
			);
		});

		it('provide to what the @catch renders', async () => {
			await expect_html('Catch', '<div><b><i>in:catch</i></b><i>after:none</i></div>');
		});

		it('provide to the @catch, when the body provided before it threw', async () => {
			await expect_html('Thrown', '<div><b><i>catch:body</i></b><i>after:none</i></div>');
		});

		it('provide from a @try with @pending', async () => {
			await expect_html('Pending', '<div><p><i>in:body</i></p><i>after:none</i></div>');
		});

		it('provide from a nested @try', async () => {
			await expect_html(
				'Nested',
				'<div><p><i>before:outer</i><u><i>in:inner</i></u><i>after:outer</i></p></div>',
			);
		});

		it('provide from a fragment body', async () => {
			await expect_html('Fragment', '<i>a:body</i><i>b:body</i>');
		});

		// The watcher is the boundary's, so Vue's error handling starts at its
		// parent, the component, whose own hook the `@catch` comes before.
		it('show the @catch for what a watcher in the body throws, in development', async () => {
			const { html, warnings, handled, module } = await render('Watched');
			expect(html).toBe('<div><b>Error: watch</b></div>');
			expect(warnings).toEqual(['Unhandled error during execution of watcher callback']);
			expect(handled).toEqual([]);
			expect(module.calls).toEqual([]);
		});

		it('send what a watcher in the @catch throws on, and keep the @catch', async () => {
			const { html, handled } = await render('WatchedCatch');
			expect(html).toBe('<div><b>Error: body</b></div>');
			expect(handled).toEqual(['Error: watch']);
		});

		// Both go through the component's error hooks.
		it("leave what another component's watcher throws meanwhile to Vue", async () => {
			const { html, handled } = await render('SiblingWatches');
			expect(html).toBe('<div><s>sibling</s><p>body</p></div>');
			expect(handled).toEqual(['Error: sibling']);
		});

		// The body runs in an error hook of the boundary's.
		it("run the body once when a component's error passes the boundary", async () => {
			const { handled, module } = await render('ChildFails');
			expect(handled).toEqual(['Error: body']);
			expect(module.calls).toEqual(['body']);
		});

		it('warn about onServerPrefetch, which Vue reads before it renders the boundary', async () => {
			const { html, warnings, module } = await render('Hooks');
			expect(html).toBe('<div><p>body</p></div>');
			expect(warnings).toEqual([
				"onServerPrefetch() in a @try body or a @catch doesn't run: call it in the component's own setup.",
			]);
			expect(module.calls).toEqual([]);
		});

		it.each([
			["leave what the app's warnHandler throws to Vue", 'Warns'],
			["leave what a watcher the app's warnHandler makes throws to Vue", 'WarnsAndWatches'],
		])('%s', async (_, name) => {
			const { html, handled, module } = await render(name);
			expect(html).toBe('<div><p>body</p></div>');
			expect(module.calls).toEqual(['app warnHandler Error: warnHandler']);
			expect(handled).toEqual(['Error: warnHandler']);
		});

		it('leave a plain-function call to the scope it is called in', async () => {
			const { html, module } = await render('PlainCall');
			expect(html).toBe('<div><p><i>inner</i></p></div>');
			expect(module.calls).toEqual(['watch ' + (module.count.value - 1)]);
		});

		it('leave what a plain-function call catches to that call', async () => {
			const { html, handled } = await render('PlainCallWatched');
			expect(html).toBe('<div><p><b>inner Error: watch</b></p></div>');
			expect(handled).toEqual([]);
		});

		it('show the fallback of a boundary that is the root of the app', async () => {
			const { html, handled } = await render('Root');
			expect(html).toBe('<b>Error: watch</b>');
			expect(handled).toEqual([]);
		});

		it('provide from the @try when renderToString runs in a setup', async () => {
			const { html, module } = await render('Reenters');
			expect(html).toBe('<div><i>outer:none</i></div>');
			expect(strip(await module.reentered.at(-1))).toBe(
				'<div><i>before:own</i><p><i>in:body</i></p><i>after:own</i></div>',
			);
		});

		// Vue stops a component's own scope once the page has rendered. A request
		// aborted there rejects, with nothing to handle it.
		it("leave the body's effects running once the page has rendered", async () => {
			const { html, module } = await render('Requests');
			expect(html).toBe('<div><p>body</p></div>');
			expect(aborted(module)).toEqual([false, false]);
		});

		// A `computed` that has a subscriber keeps it: a scope made for the body
		// would stay for as long as the `computed` does, with what it holds.
		it('leave nothing subscribed to what requests share', async () => {
			const { html, module } = await render('SharedTotal');
			await render('SharedTotal');
			expect(html).toBe('<div><p>3</p><b>3</b></div>');
			expect(module.scopes).toEqual([undefined, undefined, undefined, undefined]);
			expect(module.total.subs).toBeUndefined();
		});

		it("leave the body's effects to a scope the page renders in", async () => {
			const module = await servers[build].ssrLoadModule('/shapes.tsrx');
			module.requests.length = 0;
			await module.render_in_scope();
			expect(aborted(module)).toEqual([true, true]);
		});
	},
);

describe("[vue] a @try's setup calls on the server (production)", () => {
	it('provide to what the body renders', async () => {
		const { html } = await render_in('production', 'Body');
		expect(html).toBe('<div><i>before:own</i><p><i>in:body</i></p><i>after:own</i></div>');
	});

	// Such as a watcher that sets `document.title`: the client hydrates the body.
	it('keep the body when a watcher in it throws, and log the error', async () => {
		const log = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const { html, handled, module } = await render_in('production', 'Watched');
			expect(html).toBe('<div><p>body</p></div>');
			expect(log.mock.calls.map(([error]) => String(error))).toEqual(['Error: watch']);
			expect(handled).toEqual([]);
			expect(module.calls).toEqual([]);
		} finally {
			log.mockRestore();
		}
	});
});
