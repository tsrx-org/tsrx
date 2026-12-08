import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxHono } from '../src/index.js';

// `hono/jsx/signal` is new in Hono 5. Its server renderer reads a signal it
// gets as a child or an attribute.
const source = `
import { signal } from 'hono/jsx/signal';

export function Scoped() @{
	const tone = signal('red');
	const label = signal('one');
	const rest = { class: tone };
	<>
		<style>.red { color: red; }</style>
		<p class={tone}>{label}</p>
		<b class="base" {...rest}>{label}</b>
	</>
}

export function ScopedPromise(props) @{
	<>
		<style>.red { color: red; }</style>
		<p class={props.class}>{'text'}</p>
	</>
}

export function Pending() @{
	const label = signal('one');
	@try {
		<em title={label}>{label}</em>
	} @pending {
		<i>{'loading'}</i>
	}
}
`;

/** @type {string} */
let directory;
/** @type {any} */
let mod;
/** @type {any} */
let jsx;

beforeAll(async () => {
	const plugin = tsrxHono();
	const context = {
		environment: { moduleGraph: { getModuleById() {}, invalidateModule() {} } },
	};
	directory = await mkdtemp(path.join(path.dirname(fileURLToPath(import.meta.url)), '.tmp-hono-'));
	const output_id = path.join(directory, 'Signals.js');
	const transformed = await plugin.transform.call(
		context,
		source,
		path.join(directory, 'Signals.tsrx'),
	);
	await writeFile(output_id, transformed.code.replace(/^import ".*\?tsrx-css.*";$/m, ''));
	mod = await import(`${pathToFileURL(output_id).href}?test=${Date.now()}`);
	({ jsx } = await import('hono/jsx'));
});

afterAll(async () => {
	await rm(directory, { recursive: true, force: true });
});

describe('Hono 5 on the server', () => {
	it('joins a signal class with the scope class', async () => {
		const html = String(await jsx(mod.Scoped, {}).toString());
		expect(html.replace(/tsrx-\w+/g, 'tsrx-hash')).toBe(
			'<p class="red tsrx-hash">one</p><b class="red tsrx-hash">one</b>',
		);
	});

	// Hono 5 escapes what JSX rendered where it's an attribute, as its quotes would
	// end the attribute.
	it.each([
		['a JSX node', () => jsx('i', { title: 'a' }, 'b')],
		['rendered async JSX', () => jsx(async () => jsx('i', { title: 'a' }, 'b'), {}).toString()],
	])('escapes a class that settles to %s as plain Hono does', async (_, settled) => {
		const render = (/** @type {any} */ node) => Promise.resolve(node.toString()).then(String);
		const plain = await render(jsx('p', { class: Promise.resolve(settled()) }, 'text'));
		expect(plain).toBe('<p class="&lt;i title=&quot;a&quot;&gt;b&lt;/i&gt;">text</p>');

		const scoped = await render(jsx(mod.ScopedPromise, { class: Promise.resolve(settled()) }));
		expect(scoped.replace(/ tsrx-\w+/, '')).toBe(plain);
	});

	it('renders signals in a @try with @pending', async () => {
		const html = String(await jsx(mod.Pending, {}).toString());
		expect(html).toBe('<em title="one">one</em>');
	});
});
