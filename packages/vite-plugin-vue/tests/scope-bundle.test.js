import * as boundary from '@tsrx/vue/error-boundary';
import * as scope from '@tsrx/vue/scope';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import ts from 'typescript';
import { tsrxVue } from '../src/index.js';

// `TsrxScope`, `TsrxFragmentScope` and `scope_content` live in a module of
// their own, which reads only what it uses of Vue: in the boundary runtime,
// which reads Vue's whole namespace, they pulled that runtime and all of Vue
// into every app with a branch that has setup statements or is a dynamic tag,
// about 52 KB gzip.

const APPS = {
	plain: `import { ref } from 'vue';
export const n = ref(1);
export function App() @{
	<p>{String(n.value)}</p>
}`,
	scope: `import { ref } from 'vue';
export const n = ref(1);
export function App() @{
	<div>
		@if (n.value > 0) {
			const label = 'n' + n.value;
			<p>{label}</p>
		}
		{String(n.value)}
	</div>
}`,
	fragmentScope: `import { ref } from 'vue';
export const n = ref(1);
export const tag = ref('p');
export function App() @{
	<div>
		@if (n.value > 0) {
			<{tag.value}>{'x'}</{tag.value}>
		}
		{String(n.value)}
	</div>
}`,
	boundary: `import { ref } from 'vue';
export const n = ref(1);
export function App() @{
	<div>
		@try {
			<p>{String(n.value)}</p>
		} @catch (e) {
			<b>{'x'}</b>
		}
	</div>
}`,
};

/** @type {string} */
let dir;

beforeAll(() => {
	dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '.tmp-scope-bundle-'));
});

afterAll(() => {
	rmSync(dir, { recursive: true, force: true });
});

/**
 * Builds `createVaporApp(App).mount(…)` for production and returns its
 * scripts, gzipped size and text.
 *
 * @param {string} source
 */
async function bundle(source) {
	writeFileSync(join(dir, 'App.tsrx'), source);
	writeFileSync(
		join(dir, 'main.ts'),
		`import { createVaporApp } from 'vue';\nimport { App } from './App.tsrx';\ncreateVaporApp(App).mount('#app');\n`,
	);
	writeFileSync(
		join(dir, 'index.html'),
		`<div id="app"></div><script type="module" src="/main.ts"></script>`,
	);
	await build({
		root: dir,
		configFile: false,
		logLevel: 'silent',
		plugins: [tsrxVue()],
		build: { outDir: join(dir, 'dist'), minify: true, emptyOutDir: true },
		define: { 'process.env.NODE_ENV': '"production"' },
	});
	const assets = join(dir, 'dist/assets');
	const code = readdirSync(assets)
		.filter((file) => file.endsWith('.js'))
		.map((file) => readFileSync(join(assets, file), 'utf8'))
		.join('\n');
	return { code, gzip: gzipSync(code).length };
}

describe('@tsrx/vite-plugin-vue scopes in a production build', () => {
	it("don't bring in the boundary runtime", async () => {
		const plain = await bundle(APPS.plain);
		for (const app of [APPS.scope, APPS.fragmentScope]) {
			const scoped = await bundle(app);
			// About 2 KB: the scope and Vapor's component creation.
			expect(scoped.gzip - plain.gzip).toBeLessThan(4096);
			expect(scoped.code).toContain('__content');
			expect(scoped.code).not.toContain('sharesCatch');
		}
	}, 60_000);

	it('are left out of an app with a boundary and no scope', async () => {
		const { code } = await bundle(APPS.boundary);
		expect(code).toContain('sharesCatch');
		expect(code).not.toContain('__content');
	}, 60_000);
});

describe('@tsrx/vue/scope', () => {
	it('exports the scopes that @tsrx/vue/error-boundary still exports', () => {
		expect(scope.TsrxScope).toBe(boundary.TsrxScope);
		expect(scope.TsrxFragmentScope).toBe(boundary.TsrxFragmentScope);
		expect(scope.scope_content).toBe(boundary.scope_content);
		expect(scope.TsrxScope.props).toEqual(['__content']);
		expect(scope.TsrxFragmentScope.__multiRoot).toBe(true);
	});

	it("runs a branch's content right away where `vue` has no Vapor renderer", () => {
		// Here `vue` is its CommonJS build, as a server renders with.
		let runs = 0;
		const content = scope.scope_content(() => ++runs);
		expect(runs).toBe(1);
		expect(content()).toBe(1);
		expect(runs).toBe(1);
		// No DOM to render Vapor into.
		expect(scope.TsrxScope.__vapor).toBe(false);
	});

	it('types the scopes from both subpaths under NodeNext resolution', () => {
		const file = join(dir, 'imports.mts');
		writeFileSync(
			file,
			`import { TsrxFragmentScope, TsrxScope, scope_content } from '@tsrx/vue/error-boundary';
import * as scope from '@tsrx/vue/scope';
export const checks: [boolean, string[], unknown, unknown] = [
	TsrxFragmentScope.__multiRoot,
	TsrxScope.props,
	scope_content(() => 1),
	scope.TsrxScope,
];
`,
		);
		const program = ts.createProgram([file], {
			module: ts.ModuleKind.NodeNext,
			moduleResolution: ts.ModuleResolutionKind.NodeNext,
			strict: true,
			noEmit: true,
			skipLibCheck: true,
			types: [],
		});
		const messages = ts
			.getPreEmitDiagnostics(program)
			.map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
		expect(messages).toEqual([]);
	}, 30_000);
});
