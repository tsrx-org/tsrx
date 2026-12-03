import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tsrxHono } from '../src/index.js';

// On the server, a `@pending` body runs only while the `@try` body suspends,
// and a throw in it reaches the nearest `@catch`.
const source = `
import { createContext, use, useContext } from 'hono/jsx';

const Theme = createContext('light');

export const state = { runs: 0 };

function pending_label() {
	state.runs++;
	return 'loading';
}

function boom_label(): string {
	state.runs++;
	throw new Error('pending boom');
}

function Suspender(props) @{
	const value = use(props.promise);
	<p class="resolved">{value}</p>
}

async function AsyncChild(props) @{
	const value = await props.promise;
	<p class="resolved">{value}</p>
}

export function NoSuspend() @{
	@try {
		<p class="ready">{'ready'}</p>
	} @pending {
		const label = pending_label();
		<p class="pending">{label}</p>
	}
}

export function Suspends(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		const label = pending_label();
		<p class="pending">{label}</p>
	}
}

export function ThrowingPendingNoSuspend() @{
	@try {
		<p class="ready">{'ready'}</p>
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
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

export function ThrowingPendingAsyncChild(props) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

async function AsyncBoom() @{
	await new Promise((resolve) => setTimeout(resolve, 20));
	throw new Error('async pending boom');
}

let thrown: Promise<unknown> | undefined;

// Throws the same promise until it settles, rejected or not.
function Thrower(props) @{
	thrown ??= props.promise;
	throw thrown;
}

export function reset_thrower() {
	thrown = undefined;
}

export function ThrowingPendingThrownPromise(props) @{
	@try {
		<Thrower promise={props.promise} />
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function CatchesUse(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		<p class="pending">{'loading'}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function CatchesAsyncChild(props) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		<p class="pending">{'loading'}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function CatchesThrownPromise(props) @{
	@try {
		<Thrower promise={props.promise} />
	} @pending {
		<p class="pending">{'loading'}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function AsyncThrowingPendingUse(props) @{
	@try {
		<Suspender promise={props.promise} />
	} @pending {
		<AsyncBoom />
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function AsyncThrowingPending(props) @{
	@try {
		<AsyncChild promise={props.promise} />
	} @pending {
		<AsyncBoom />
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function NestedThrowingPending(props) @{
	@try {
		@try {
			<Suspender promise={props.promise} />
		} @pending {
			<p class="inner-pending">{'inner loading'}</p>
		}
	} @pending {
		const label = boom_label();
		<p class="pending">{label}</p>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

function Boom(): never {
	throw new Error('sibling boom');
}

export function DroppedPending(props) @{
	@try {
		<>
			@try {
				<Suspender promise={props.promise} />
			} @pending {
				<p class="inner-pending">{'inner loading'}</p>
			}
			<Boom />
		</>
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

async function RejectSoon() @{
	await new Promise((resolve) => setTimeout(resolve, 5));
	throw new Error('started child rejected');
}

// The body starts an async component, then suspends: Hono drops what the
// body rendered before it suspended.
export function StartedThenSuspends(props) @{
	@try {
		@try {
			<>
				<RejectSoon />
				<Suspender promise={props.promise} />
			</>
		} @pending {
			const label = boom_label();
			<p class="pending">{label}</p>
		}
	} @catch (error) {
		<p class="caught">{(error as Error).message}</p>
	}
}

export function ThemedPending(props) @{
	<Theme.Provider value="dark">
		@try {
			<Suspender promise={props.promise} />
		} @pending {
			const theme = useContext(Theme);
			<p class="pending">{'pending sees ' + theme}</p>
		}
	</Theme.Provider>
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
let hono;

beforeAll(async () => {
	const plugin = tsrxHono();
	const context = {
		environment: { moduleGraph: { getModuleById() {}, invalidateModule() {} } },
	};
	directory = await mkdtemp(path.join(path.dirname(fileURLToPath(import.meta.url)), '.tmp-hono-'));
	const output_id = path.join(directory, 'Pending.js');
	const transformed = await plugin.transform.call(
		context,
		source,
		path.join(directory, 'Pending.tsrx'),
	);
	await writeFile(output_id, transformed.code);
	const [module, { ErrorBoundary, jsx, use }, { renderToReadableStream }, { Hono }] =
		await Promise.all([
			import(`${pathToFileURL(output_id).href}?test=${Date.now()}`),
			import('hono/jsx'),
			import('hono/jsx/streaming'),
			import('hono'),
		]);
	mod = module;
	hono = { ErrorBoundary, jsx, use, renderToReadableStream, Hono };
});

afterAll(async () => {
	await rm(directory, { recursive: true, force: true });
});

/**
 * @param {string} name
 * @returns {{ promise: Promise<string> }}
 */
function props_for(name) {
	mod.state.runs = 0;
	return { promise: new Promise((resolve) => setTimeout(() => resolve('done'), 5)) };
}

/**
 * Props whose promise rejects `delay` ms after the render starts.
 *
 * @param {number} [delay]
 * @returns {{ promise: Promise<string> }}
 */
function rejecting_props(delay = 5) {
	mod.state.runs = 0;
	mod.reset_thrower();
	return {
		promise: new Promise((_, reject) =>
			setTimeout(() => reject(new Error('child rejected')), delay),
		),
	};
}

/**
 * Runs `render`, waits for the children's promises to settle, and returns the
 * rejections nothing handled meanwhile. Unhandled, they end a Node.js process.
 *
 * @param {() => Promise<string>} render
 * @returns {Promise<{ html: string, unhandled: string[] }>}
 */
async function with_unhandled(render) {
	/** @type {string[]} */
	const unhandled = [];
	/** @param {unknown} reason */
	const listener = (reason) => unhandled.push(String(reason));
	process.on('unhandledRejection', listener);
	try {
		const html = await render();
		await new Promise((resolve) => setTimeout(resolve, 80));
		return { html, unhandled };
	} finally {
		process.off('unhandledRejection', listener);
	}
}

/**
 * Renders `name` with `renderToReadableStream` and drops Hono's inline scripts.
 *
 * @param {string} name
 * @param {Record<string, unknown>} [props]
 * @returns {Promise<string>}
 */
async function stream(name, props = props_for(name)) {
	/** @type {unknown[]} */
	const errors = [];
	const body = hono.renderToReadableStream(hono.jsx(mod[name], props), (error) => {
		errors.push(error);
	});
	let html = '';
	for await (const chunk of body) html += new TextDecoder().decode(chunk);
	expect(errors).toEqual([]);
	return html.replace(/<script>[\s\S]*?<\/script>/g, '');
}

/**
 * Renders `name` through `c.html`, which waits for suspended content.
 *
 * @param {string} name
 * @param {() => Record<string, unknown>} [props]
 * @returns {Promise<string>}
 */
async function html(name, props = () => props_for(name)) {
	const app = new hono.Hono();
	app.onError((/** @type {unknown} */ error, /** @type {any} */ c) =>
		c.text(`onError ${String(error)}`, 500),
	);
	app.get('/', (/** @type {any} */ c) => c.html(hono.jsx(mod[name], props())));
	const response = await app.request('/');
	return `${response.status} ${await response.text()}`;
}

describe('@tsrx/vite-plugin-hono server @pending', () => {
	it('does not run the @pending body when nothing suspends', async () => {
		expect(await stream('NoSuspend')).toBe('<p class="ready">ready</p>');
		expect(mod.state.runs).toBe(0);
		expect(await html('NoSuspend')).toBe('200 <p class="ready">ready</p>');
		expect(mod.state.runs).toBe(0);
	});

	it('runs the @pending body once while the body suspends', async () => {
		const streamed = await stream('Suspends');
		expect(mod.state.runs).toBe(1);
		expect(streamed).toContain('<p class="pending">loading</p>');
		expect(streamed).toContain('<p class="resolved">done</p>');
		expect(await html('Suspends')).toBe('200 <p class="resolved">done</p>');
		expect(mod.state.runs).toBe(1);
	});

	it('renders the body when the @pending body would throw but nothing suspends', async () => {
		expect(await stream('ThrowingPendingNoSuspend')).toContain('<p class="ready">ready</p>');
		expect(mod.state.runs).toBe(0);
		expect(await html('ThrowingPendingNoSuspend')).toBe('200 <p class="ready">ready</p>');
	});

	it.each(['ThrowingPending', 'ThrowingPendingAsyncChild'])(
		'%s: shows the same @try’s @catch when the @pending body throws while suspended',
		async (name) => {
			const streamed = await stream(name);
			expect(mod.state.runs).toBe(1);
			expect(streamed).toContain('<p class="caught">pending boom</p>');
			expect(streamed).not.toContain('class="resolved"');
			expect(await html(name)).toBe('200 <p class="caught">pending boom</p>');
		},
	);

	// Hono's `Suspense` rejects without waiting for the children when its
	// fallback fails; the children's later rejection stays handled.
	// `AsyncBoom` rejects after 20 ms. `DroppedPending`'s outer `@catch`
	// drops a `@try … @pending` whose body still loads.
	it.each([
		['ThrowingPending', 5, 'pending boom'],
		['ThrowingPendingAsyncChild', 5, 'pending boom'],
		['ThrowingPendingThrownPromise', 5, 'pending boom'],
		['AsyncThrowingPending', 5, 'async pending boom'],
		['AsyncThrowingPendingUse', 5, 'async pending boom'],
		['AsyncThrowingPendingUse', 40, 'async pending boom'],
		['NestedThrowingPending', 5, 'pending boom'],
		['DroppedPending', 5, 'sibling boom'],
	])(
		'%s, with the body rejecting after %i ms: leaves no unhandled rejection',
		async (name, delay, message) => {
			const streamed = await with_unhandled(() => stream(name, rejecting_props(delay)));
			expect(streamed.html).toContain(`<p class="caught">${message}</p>`);
			expect(streamed.html).not.toContain('child rejected');
			expect(streamed.unhandled).toEqual([]);

			const rendered = await with_unhandled(() => html(name, () => rejecting_props(delay)));
			expect(rendered.html).toBe(`200 <p class="caught">${message}</p>`);
			expect(rendered.unhandled).toEqual([]);
		},
	);

	it.each(['CatchesUse', 'CatchesAsyncChild', 'CatchesThrownPromise'])(
		'%s: still shows @catch for a body that rejects while the @pending body renders',
		async (name) => {
			const streamed = await with_unhandled(() => stream(name, rejecting_props()));
			expect(streamed.html).toContain('<p class="pending">loading</p>');
			expect(streamed.html).toContain('<p class="caught">child rejected</p>');
			expect(streamed.unhandled).toEqual([]);

			const rendered = await with_unhandled(() => html(name, rejecting_props));
			expect(rendered.html).toBe('200 <p class="caught">child rejected</p>');
			expect(rendered.unhandled).toEqual([]);
		},
	);

	it('leaves no unhandled rejection for async work the body started before it suspended', async () => {
		const streamed = await with_unhandled(() => stream('StartedThenSuspends'));
		expect(streamed.html).toContain('<p class="caught">pending boom</p>');
		expect(streamed.unhandled).toEqual([]);

		const rendered = await with_unhandled(() => html('StartedThenSuspends'));
		expect(rendered.html).toBe('200 <p class="caught">pending boom</p>');
		expect(rendered.unhandled).toEqual([]);
	});

	it('reads context that the same component provides around the @try', async () => {
		expect(await stream('ThemedPending')).toContain('<p class="pending">pending sees dark</p>');
	});

	it('shows an enclosing @catch when the @try has none', async () => {
		const streamed = await stream('OuterCatch');
		expect(streamed).toContain('<p class="outer-caught">pending boom</p>');
		expect(streamed).not.toContain('class="outer"');
		expect(await html('OuterCatch')).toBe('200 <p class="outer-caught">pending boom</p>');
	});
});

describe('@tsrx/hono/suspense', () => {
	/**
	 * Streams what `make` renders with this `Suspense` and with Hono's, with
	 * the boundary ids left out.
	 *
	 * @param {(Suspense: unknown) => unknown} make
	 * @returns {Promise<string[]>}
	 */
	async function both(make) {
		const [{ Suspense }, { Suspense: HonoSuspense }] = await Promise.all([
			import('@tsrx/hono/suspense'),
			import('hono/jsx'),
		]);
		/** @type {string[]} */
		const html = [];
		for (const suspense of [Suspense, HonoSuspense]) {
			let text = '';
			for await (const chunk of hono.renderToReadableStream(make(suspense))) {
				text += new TextDecoder().decode(chunk);
			}
			html.push(text.replace(/<script>[\s\S]*?<\/script>/g, '').replace(/H:\d+/g, 'H'));
		}
		return html;
	}

	/** @param {{ promise: Promise<string> }} props */
	const Use = (props) => hono.jsx('p', {}, hono.use(props.promise));

	const later = () => new Promise((resolve) => setTimeout(() => resolve('done'), 5));

	it.each([
		['a zero child', (/** @type {any} */ S) => hono.jsx(S, { fallback: 'wait' }, 0)],
		[
			'a zero fallback',
			(/** @type {any} */ S) => hono.jsx(S, { fallback: 0 }, hono.jsx(Use, { promise: later() })),
		],
		[
			'an array child',
			(/** @type {any} */ S) =>
				hono.jsx(S, { fallback: 'wait' }, [0, hono.jsx(Use, { promise: later() }), 'a<b']),
		],
		[
			'text children',
			(/** @type {any} */ S) => hono.jsx(S, { fallback: 'wait' }, 'x<y', hono.jsx('b', {}, 'z')),
		],
	])('renders what Hono’s Suspense renders for %s', async (_name, make) => {
		const [ours, hono_html] = await both(make);
		expect(ours).toBe(hono_html);
	});

	// Hono's renderer keeps the callbacks of a value in an array for the
	// stream, which calls them with its own phases.
	it('keeps the callbacks of a value in an array child as Hono’s Suspense does', async () => {
		const { raw } = await import('hono/html');
		/** @type {number[][]} */
		const phases = [];
		const [ours, hono_html] = await both((/** @type {any} */ S) => {
			/** @type {number[]} */
			const seen = [];
			phases.push(seen);
			const callback = (/** @type {{ phase: number }} */ { phase }) => {
				seen.push(phase);
				return undefined;
			};
			return hono.jsx(
				S,
				{ fallback: 'wait' },
				[raw('x', [callback])],
				hono.jsx(Use, { promise: later() }),
			);
		});
		expect(ours).toBe(hono_html);
		expect(phases[0]).toEqual(phases[1]);
	});

	// Hono prints an object as text unless it is a JSX node or says it is
	// escaped.
	it('escapes an object with a tag and props as Hono’s Suspense does', async () => {
		const [ours, hono_html] = await both((/** @type {any} */ S) =>
			hono.jsx(
				S,
				{ fallback: 'wait' },
				{ tag: 'record', props: {}, toString: () => '<img src=x onerror=alert(1)>' },
			),
		);
		expect(ours).not.toContain('<img');
		expect(ours).toBe(hono_html);
	});
});
