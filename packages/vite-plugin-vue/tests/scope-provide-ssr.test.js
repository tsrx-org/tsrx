import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxVue } from '../src/index.js';

// On the client, an `@if` branch or a `@switch` case with setup statements
// runs them as the setup of its own `TsrxScope`, a child of the component
// that renders it: what they `provide` reaches the branch's output only, and
// what they `inject` includes what that component provides. The server runs
// them right away in that component's setup (`scope_content`); each render
// here is what a client-only mount of the same component renders.
const FIXTURES = {
	'provide.tsrx': `import { createSSRApp, defineComponent, getCurrentInstance, h, inject, onErrorCaptured, onServerPrefetch, provide, useId, watchEffect } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { TsrxScope, scope_content } from '@tsrx/vue/scope';
function Reader(props: { tag: string }) @{
	const value = inject('key', 'none');
	<i>{props.tag + ':' + value}</i>
}
export function Around() @{
	<div>
		<Reader tag="before" />
		@if (true) {
			provide('key', 'branch');
			<section>
				<Reader tag="in" />
			</section>
		}
		<Reader tag="after" />
	</div>
}
export function Over() @{
	provide('key', 'own');
	<div>
		@if (true) {
			provide('key', 'branch');
			<section>
				<Reader tag="in" />
			</section>
		}
		<Reader tag="after" />
	</div>
}
export function Nested() @{
	<div>
		@if (true) {
			provide('key', 'one');
			<section>
				@if (true) {
					provide('key', 'two');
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
export function Siblings() @{
	<div>
		@if (true) {
			provide('key', 'first');
			<section>
				<Reader tag="a" />
			</section>
		}
		@if (true) {
			const tag = 'b';
			<section>
				<Reader tag={tag} />
			</section>
		}
	</div>
}
export function Case(props: { mode: string }) @{
	<div>
		@switch (props.mode) {
			@case 'a': {
				provide('key', 'case');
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
function HookReader() @{
	const value = inject('hook', 'none');
	<i>{'hook:' + value}</i>
}
function HookChild() @{
	provide('key', 'child');
	<section>
		@if (true) {
			watchEffect(() => {
				throw new Error('effect');
			});
			const tag = 'in';
			<p title={tag}>
				<HookReader />
			</p>
		}
	</section>
}
// The parent's error hook provides while the branch's statements run.
export function Hooked() @{
	provide('key', 'parent');
	onErrorCaptured(() => {
		provide('hook', 'caught');
		return false;
	});
	<div>
		<HookChild />
		<HookReader />
	</div>
}
export function HookedHost() @{
	<Hooked />
}
function Fetches() @{
	onServerPrefetch(() => {
		provide('data', 'fetched');
	});
	<div>
		@if (true) {
			provide('key', 'branch');
			<section>
				<Reader tag="in" />
				<DataReader />
			</section>
		}
		<DataReader />
	</div>
}
function DataReader() @{
	const value = inject('data', 'none');
	<b>{'data:' + value}</b>
}
export function FetchesHost() @{
	<Fetches />
}
function provide_and_pick() {
	provide('key', 'picked');
	return 1;
}
// The element's \`v-if\` and the \`@switch\` in it make the component's whole
// output one \`TsrxScope\`.
function RootBranch() @{
	<div v-if={true} class="root">
		@switch (provide_and_pick()) {
			@case 1: {
				<Reader tag="root" />
			}
		}
	</div>
}
export function Attrs() @{
	<div>
		<RootBranch rendered="user" provided="user" title="t" />
	</div>
}
export function Warns() @{
	<div>
		@if (true) {
			const value = inject('missing');
			<p>{'warn:' + String(value)}</p>
		}
	</div>
}
const ParentProbe = defineComponent({
	name: 'ParentProbe',
	setup() {
		const instance = getCurrentInstance();
		return () =>
			h('u', null, String(instance.proxy.$parent?.$options.name) + '/' + String(instance.parent.type.name));
	},
});
// The branch's provides reach its output with no component added around it.
export function ParentOf() @{
	<div>
		@if (true) {
			provide('key', 'branch');
			<ParentProbe />
		}
	</div>
}
function IdReader() @{
	const id = useId();
	<b>{id}</b>
}
export function Ids() @{
	<div>
		<IdReader />
		@if (true) {
			provide('key', 'branch');
			<IdReader />
		}
		<IdReader />
	</div>
}
export const reentered: string[] = [];
// A setup that renders another app, whose scope renders while this setup runs.
function Outer() @{
	renderToString(createSSRApp(ParentOf)).then((html) => reentered.push(html));
	<p>{'outer'}</p>
}
export function Reenters() @{
	<Outer />
}
// A component that hands \`TsrxScope\` a function of its own around the
// branch's content.
const Forward = defineComponent({
	props: ['__content'],
	setup(props) {
		return () => h(TsrxScope, { __content: () => props.__content() });
	},
});
export function Forwards() @{
	const content = scope_content(() => {
		provide('key', 'branch');
		return <Reader tag="fwd" />;
	});
	<div>
		<Forward __content={content} />
		<Reader tag="after" />
	</div>
}`,
};

/** @type {string} */
let dir;
/** @type {import('vite').ViteDevServer} */
let server;

beforeAll(async () => {
	dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '.tmp-scope-provide-ssr-'));
	for (const [file, source] of Object.entries(FIXTURES)) writeFileSync(join(dir, file), source);
	server = await createServer({
		root: dir,
		configFile: false,
		cacheDir: join(dir, '.vite'),
		logLevel: 'silent',
		plugins: [tsrxVue()],
		optimizeDeps: { noDiscovery: true, include: [] },
		server: { middlewareMode: true, hmr: false, watch: null },
	});
});

afterAll(async () => {
	await server?.close();
	rmSync(dir, { recursive: true, force: true });
});

/**
 * @param {string} name
 * @param {Record<string, unknown>} [props]
 * @param {string[]} [expected_warnings]
 * @param {(app: import('vue').App) => void} [configure]
 */
async function render(name, props, expected_warnings = [], configure) {
	const module = await server.ssrLoadModule('/provide.tsrx');
	const app = createSSRApp(module[name], props);
	configure?.(app);
	/** @type {string[]} */
	const warnings = [];
	app.config.warnHandler = (message) => {
		warnings.push(message);
	};
	/** @type {unknown[]} */
	const errors = [];
	app.config.errorHandler = (error) => {
		errors.push(error);
	};
	const html = await renderToString(app);
	expect(warnings).toEqual(expected_warnings);
	expect(errors).toEqual([]);
	return html.replace(/<!--.*?-->/g, '');
}

describe("[vue] provide and inject in a branch's statements on the server", () => {
	it("reach the branch's output, not the component's other children", async () => {
		expect(await render('Around')).toBe(
			'<div><i>before:none</i><section><i>in:branch</i></section><i>after:none</i></div>',
		);
	});

	it('leave what the component itself provides to its other children', async () => {
		expect(await render('Over')).toBe(
			'<div><section><i>in:branch</i></section><i>after:own</i></div>',
		);
	});

	it("stay in a nested branch's output", async () => {
		expect(await render('Nested')).toBe(
			'<div><section><p><i>deep:two</i></p><i>mid:one</i></section><i>after:none</i></div>',
		);
	});

	it("don't reach a sibling branch", async () => {
		expect(await render('Siblings')).toBe(
			'<div><section><i>a:first</i></section><section><i>b:none</i></section></div>',
		);
	});

	it("reach a @switch case's output only", async () => {
		expect(await render('Case', { mode: 'a' })).toBe(
			'<div><section><i>case:case</i></section><i>after:none</i></div>',
		);
	});

	it("leave what a parent's error hook provides meanwhile to that parent", async () => {
		expect(await render('HookedHost')).toBe(
			'<div><section><p title="in"><i>hook:caught</i></p></section><i>hook:caught</i></div>',
		);
	});

	// Vue gives what a component provides in `onServerPrefetch` to its
	// children, which it creates after that.
	it("let the branch's output inject what its component provides as it prefetches", async () => {
		expect(await render('FetchesHost')).toBe(
			'<div><section><i>in:branch</i><b>data:fetched</b></section><b>data:fetched</b></div>',
		);
	});

	it("leave the attributes that fall through to a branch that is a component's whole output", async () => {
		expect(await render('Attrs')).toBe(
			'<div><div class="root" rendered="user" provided="user" title="t"><i>root:picked</i></div></div>',
		);
	});

	// Vue's warning walks the parents for its component trace.
	it('warn from the root component as before', async () => {
		expect(await render('Warns', undefined, ['injection "missing" not found.'])).toBe(
			'<div><p>warn:undefined</p></div>',
		);
	});

	// Children of the branch's output see the tree main renders: `$parent`
	// skips the functional `TsrxScope`, and a global mixin runs on the
	// components the page renders only.
	it('add no component around the branch output', async () => {
		expect(await render('ParentOf')).toBe('<div><u>ParentOf/TsrxScope</u></div>');
		/** @type {string[]} */
		const created = [];
		await render('ParentOf', undefined, [], (app) => {
			app.mixin({
				created() {
					created.push(String(this.$options.name));
				},
			});
		});
		expect(created).toEqual(['ParentOf', 'ParentProbe']);
	});

	it('add no component when renderToString runs in a setup', async () => {
		const module = await server.ssrLoadModule('/provide.tsrx');
		expect(await render('Reenters')).toBe('<p>outer</p>');
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(module.reentered.map((html) => html.replace(/<!--.*?-->/g, ''))).toEqual([
			'<div><u>ParentOf/TsrxScope</u></div>',
		]);
	});

	it('reach the output of a scope that a component forwards the content to', async () => {
		expect(await render('Forwards')).toBe('<div><i>fwd:branch</i><i>after:none</i></div>');
	});

	// A global `serverPrefetch` mixin makes each stateful component an async
	// boundary for `useId()`.
	it("leave useId() as without a branch's provides", async () => {
		expect(
			await render('Ids', undefined, [], (app) => {
				app.mixin({ serverPrefetch() {} });
			}),
		).toBe('<div><b>v-0-0</b><b>v-0-1</b><b>v-0-2</b></div>');
	});
});
