import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxVue } from '../src/index.js';

// Vue's server build has no Vapor renderer, so the boundary renders as a
// functional VDOM component there. runtime.test.tsrx hydrates this markup.
const FIXTURES = {
	'element.tsrx': `export function App() @{
	<div>
		@try {
			<p>{'body'}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`,

	'root.tsrx': `export function App() @{
	@try {
		<p>{'body'}</p>
	} @catch (e) {
		<b>{String(e)}</b>
	}
}`,

	'inline-throws.tsrx': `function boom(): string {
	throw new Error('inline');
}
export function App() @{
	<div>
		@try {
			<p>{boom()}</p>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`,

	'nested.tsrx': `function boom(): string {
	throw new Error('inner');
}
export function App() @{
	<div>
		@try {
			<section>
				@try {
					<p>{boom()}</p>
				} @catch (e) {
					<b>{'inner ' + String(e)}</b>
				}
			</section>
		} @catch (e) {
			<i>{'outer ' + String(e)}</i>
		}
	</div>
}`,

	'fragment.tsrx': `function boom(): string {
	throw new Error('fragment');
}
export function App() @{
	<div>
		@try {
			<>
				<p>{'a'}</p>
				<p>{'b'}</p>
			</>
		} @catch (e) {
			<b>{String(e)}</b>
		}
		@try {
			<>
				<p>{boom()}</p>
				<p>{'b'}</p>
			</>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`,

	'pending.tsrx': `export function App() @{
	<div>
		@try {
			<p>{'body'}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`,

	'pending-choice.tsrx': `import { ref } from 'vue';
const picked = ref(2);
export function App() @{
	<div>
		@try {
			@if (picked.value === 1) {
				<i>{'one'}</i>
			} @else if (picked.value === 2) {
				<b>{'two'}</b>
			} @else {
				<u>{'other'}</u>
			}
		} @pending {
			<s>{'wait'}</s>
		}
		@try {
			@switch (picked.value) {
				@case 1: {
					<i>{'one'}</i>
				}
				@case 2: {
					const label = 'case ' + picked.value;
					<b>{label}</b>
				}
			}
		} @pending {
			<s>{'wait'}</s>
		}
		@try {
			@if (picked.value === 1) {
				<i>{'one'}</i>
			}
		} @pending {
			<s>{'wait'}</s>
		}
		@try {
			@if (picked.value === 2) {
				<>
					<em>{'single'}</em>
				</>
			} @else {
				<u>{'other'}</u>
			}
		} @pending {
			<s>{'wait'}</s>
		}
	</div>
}`,

	'pending-catch-children.tsrx': `function boom(): string {
	throw new Error('boom');
}
function Card(props: any) @{
	const my_value = 'mine';
	<div class="card">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p>{my_value}{props.children}</p>
		}
	</div>
}
export function App() @{
	<>
		<Card>
			<b>{'nested'}</b>
		</Card>
		<Card children="prop" />
	</>
}`,

	'pending-catch-props.tsrx': `function boom(): string {
	throw new Error('boom');
}
function Card(props: any) @{
	<div class="card">
		@try {
			<p>{boom()}</p>
		} @pending {
			<i>{'wait'}</i>
		} @catch (e) {
			<p>{props.label}|{props['data-tone']}</p>
		}
	</div>
}
export function App() @{
	<Card label="L" data-tone="warm" />
}`,

	'clone-slot.tsrx': `import { cloneVNode } from 'vue';
const Clone = {
	setup(_: unknown, { slots }: any) {
		return () => cloneVNode(slots.default()[0], { id: 'injected' });
	},
};
export function App() @{
	@try {
		<Clone><button>{'body'}</button></Clone>
	} @catch (e) {
		<b>{String(e)}</b>
	}
}`,

	'child-throws.tsrx': `function Bad() @{
	throw new Error('child');
	<p />
}
export function App() @{
	<div>
		@try {
			<Bad />
		} @catch (e) {
			<b>{String(e)}</b>
		}
	</div>
}`,
};

/** @type {string} */
let dir;
/** @type {Record<string, import('vite').ViteDevServer>} */
const servers = {};

// Vue's bundler build, which a server resolves without the `node` condition
// (an edge or worker runtime, or an SSR bundle), has the Vapor renderer;
// Vue's Node build has not.
const BUNDLER_CONDITIONS = ['import', 'module', 'browser', 'default'];

beforeAll(async () => {
	dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '.tmp-try-ssr-'));
	for (const [file, source] of Object.entries(FIXTURES)) writeFileSync(join(dir, file), source);
	writeFileSync(
		join(dir, 'vue-entry.js'),
		"export { createSSRApp } from 'vue';\nexport { renderToString } from 'vue/server-renderer';\n",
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
	servers.bundler = await createServer({
		...config,
		cacheDir: join(dir, '.vite-bundler'),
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
	});
});

afterAll(async () => {
	await Promise.all(Object.values(servers).map((server) => server.close()));
	rmSync(dir, { recursive: true, force: true });
});

/**
 * @param {'node' | 'bundler'} build
 * @param {string} file
 */
async function render(build, file) {
	const server = servers[build];
	const { App } = await server.ssrLoadModule(`/${file}`);
	const vue =
		build === 'node'
			? { createSSRApp, renderToString }
			: await server.ssrLoadModule('/vue-entry.js');
	const app = vue.createSSRApp(App);
	/** @type {string[]} */
	const handled = [];
	app.config.errorHandler = (/** @type {unknown} */ error) => {
		handled.push(String(error));
	};
	const html = await vue.renderToString(app);
	return { html, handled };
}

describe.each(/** @type {const} */ (['node', 'bundler']))(
	'[vue] @try on the server (%s build)',
	(build) => {
		it('renders the body inside an element', async () => {
			expect(await render(build, 'element.tsrx')).toEqual({
				html: '<div><p>body</p></div>',
				handled: [],
			});
		});

		it('renders the body at the component root', async () => {
			expect(await render(build, 'root.tsrx')).toEqual({ html: '<p>body</p>', handled: [] });
		});

		it('renders the @catch when the body throws as it renders', async () => {
			expect(await render(build, 'inline-throws.tsrx')).toEqual({
				html: '<div><b>Error: inline</b></div>',
				handled: [],
			});
		});

		it('renders the @catch of the @try nearest the throw', async () => {
			expect(await render(build, 'nested.tsrx')).toEqual({
				html: '<div><section><b>inner Error: inner</b></section></div>',
				handled: [],
			});
		});

		// A fragment body renders through `TsrxFragmentErrorBoundary`, between
		// the markers the client claims as it hydrates, and so does its @catch.
		it('renders a fragment body between fragment markers, or the @catch', async () => {
			expect(await render(build, 'fragment.tsrx')).toEqual({
				html: '<div><!--[--><p>a</p><p>b</p><!--]--><!--[--><b>Error: fragment</b><!--]--></div>',
				handled: [],
			});
		});

		it('renders the body of a @try with @pending', async () => {
			expect(await render(build, 'pending.tsrx')).toEqual({
				html: '<div><p>body</p></div>',
				handled: [],
			});
		});

		// A body that is only an @if or a @switch renders its branches as `v-if`
		// elements in a fragment, which the client hydrates.
		it('renders the branch or case a body that is only a choice picks, in a fragment', async () => {
			expect(await render(build, 'pending-choice.tsrx')).toEqual({
				html: '<div><!--[--><b>two</b><!--]--><!--[--><b>case 2</b><!--]--><!--[--><!----><!--]--><!--[--><em>single</em><!--]--></div>',
				handled: [],
			});
		});

		// The @catch body renders through a helper component there, which gets
		// the component's slots and `children` prop, and the names of the
		// bindings it reads, as the component has them.
		it('renders the children and bindings a @catch body beside @pending reads', async () => {
			expect(await render(build, 'pending-catch-children.tsrx')).toEqual({
				html: '<!--[--><div class="card"><p>mine<!--[--><b>nested</b><!--]--></p></div><div class="card"><p>mineprop</p></div><!--]-->',
				handled: [],
			});
		});

		// The component reads `props.label` for the helper, so vue-jsx-vapor
		// declares it and it stays off the root element; a hyphenated name, which
		// Vue would camelize, stays an attribute the helper reads as before.
		it('keeps a prop only a @catch body beside @pending reads off the root element', async () => {
			expect(await render(build, 'pending-catch-props.tsrx')).toEqual({
				html: '<div class="card" data-tone="warm"><p>L|warm</p></div>',
				handled: [],
			});
		});

		// The boundary renders as a functional VDOM component there, so the slots
		// of what it creates stay VDOM slots, which a component can clone.
		it('keeps what a component in the body adds to a cloned slot child', async () => {
			expect(await render(build, 'clone-slot.tsrx')).toEqual({
				html: '<button id="injected">body</button>',
				handled: [],
			});
		});

		// Pins a limit: a component in the body throws as the server renders it,
		// after the boundary has rendered, so Vue reports it and leaves a comment.
		it('reports a throw from a component in the body to errorHandler', async () => {
			expect(await render(build, 'child-throws.tsrx')).toEqual({
				html: '<div><!----></div>',
				handled: ['Error: child'],
			});
		});
	},
);
