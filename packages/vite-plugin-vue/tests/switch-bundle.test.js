import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxVue } from '../src/index.js';

// A lowered `@switch` imports `instance_computed` from a module of its own:
// one in the boundary runtime pulled that runtime and Vue's whole namespace
// into every app with an element `@switch`, about 50 KB gzip.

const APPS = {
	plain: `import { ref } from 'vue';
export const n = ref(1);
export function App() @{
	<p>{String(n.value)}</p>
}`,
	switch: `import { ref } from 'vue';
export const n = ref(1);
export function App() @{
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
}`,
};

/** @type {string} */
let dir;

beforeAll(() => {
	dir = mkdtempSync(join(dirname(fileURLToPath(import.meta.url)), '.tmp-switch-bundle-'));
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

describe('@tsrx/vite-plugin-vue a lowered @switch in a production build', () => {
	it("doesn't bring in the boundary runtime", async () => {
		const plain = await bundle(APPS.plain);
		const lowered = await bundle(APPS.switch);
		// Main's lowering, with Vue's `computed`, adds about 400 bytes.
		expect(lowered.gzip - plain.gzip).toBeLessThan(2048);
		expect(lowered.code).not.toContain('sharesCatch');
		// Nor the development warning `instance_computed` gives without Vue's
		// instance setters.
		expect(lowered.code).not.toContain('runs without its component');
	}, 60_000);
});
