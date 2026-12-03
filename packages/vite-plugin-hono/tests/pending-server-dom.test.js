// @vitest-environment jsdom
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxHono } from '../src/index.js';

// The server compiler's output, rendered by Hono's DOM renderer, which can't
// render a `Suspense` fallback component that throws: the `@pending` body
// renders inline there, as in the DOM compiler's output.
const source = `
import { use } from 'hono/jsx';

function boom_label(): string {
	throw new Error('pending boom');
}

function Suspender(props) @{
	const value = use(props.promise);
	<p class="resolved">{value}</p>
}

export function Suspends(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		<p class="pending">{'loading'}</p>
	}
}

export function ThrowingPending(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function NothingPending(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		@if (props.show) {
			<p class="pending">{'loading'}</p>
		}
	}
}

export function OuterCatch(props) @{
	@try {
		<div class="outer">
			@try {
				<Suspender promise={props.promise} />
			} @pending {
				const label = boom_label();
				<p class="pending">{label}</p>
			}
		</div>
	} @catch (error) {
		<p class="outer-caught">{(error as Error).message}</p>
	}
}
`;

/** @type {string} */
let directory;
/** @type {any} */
let mod;
/** @type {any} */
let dom;

beforeAll(async () => {
	const plugin = tsrxHono();
	const context = {
		environment: { moduleGraph: { getModuleById() {}, invalidateModule() {} } },
	};
	directory = await mkdtemp(path.join(path.dirname(fileURLToPath(import.meta.url)), '.tmp-hono-'));
	const output_id = path.join(directory, 'PendingDom.js');
	const transformed = await plugin.transform.call(
		context,
		source,
		path.join(directory, 'PendingDom.tsrx'),
	);
	await writeFile(output_id, transformed.code);
	[mod, dom] = await Promise.all([
		import(`${pathToFileURL(output_id).href}?test=${Date.now()}`),
		import('hono/jsx/dom'),
	]);
});

afterAll(async () => {
	await rm(directory, { recursive: true, force: true });
});

/**
 * @param {string} name
 * @param {Promise<string>} promise
 * @returns {HTMLDivElement}
 */
function render(name, promise) {
	const container = document.createElement('div');
	dom.render(dom.jsx(mod[name], { promise }), container);
	return container;
}

describe('@tsrx/vite-plugin-hono server @pending under the DOM renderer', () => {
	it('shows the @pending body while the body suspends, then the body', async () => {
		/** @type {(value: string) => void} */
		let resolve = () => {};
		const container = render(
			'Suspends',
			new Promise((done) => {
				resolve = done;
			}),
		);
		expect(container.innerHTML).toBe('<p class="pending">loading</p>');
		resolve('done');
		await new Promise((done) => setTimeout(done, 10));
		expect(container.innerHTML).toBe('<p class="resolved">done</p>');
	});

	it('shows nothing for a @pending body that renders nothing, then the body', async () => {
		/** @type {(value: string) => void} */
		let resolve = () => {};
		const container = document.createElement('div');
		const promise = new Promise((done) => {
			resolve = done;
		});
		dom.render(dom.jsx(mod.NothingPending, { promise, show: false }), container);
		expect(container.innerHTML).toBe('');
		resolve('done');
		await new Promise((done) => setTimeout(done, 10));
		expect(container.innerHTML).toBe('<p class="resolved">done</p>');
	});

	it.each([
		['ThrowingPending', '<p class="caught">pending boom</p>'],
		['OuterCatch', '<p class="outer-caught">pending boom</p>'],
	])('%s: shows a @catch for a @pending body that throws', (name, html) => {
		expect(render(name, new Promise(() => {})).innerHTML).toBe(html);
	});
});
