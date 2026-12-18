import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forward_needed_file_events, is_needed_file_event } from '../src/file-events.js';

describe('file events sent to the TSRX language server', () => {
	it('keeps events from node_modules and build output in the extension host', () => {
		for (const path of [
			'node_modules/.vite/deps/package.json',
			'apps/web/node_modules/.vite/deps_temp_1a2b/package.json',
			'node_modules/.pnpm/react@19.0.0/node_modules/react/package.json',
			'node_modules/react/node_modules/scheduler/package.json',
			'node_modules/react/cjs/react.development.json',
			'apps/site/.next/server/app-paths-manifest.json',
			'apps/site/.next/package.json',
			'apps/shop/.output/server/package.json',
			'apps\\site\\.svelte-kit\\output\\server\\manifest.json',
			// Packages a production build copies into its output, with their install markers.
			'apps/shop/.output/server/node_modules/vue/package.json',
			'apps/shop/.output/server/node_modules/.package-lock.json',
			'apps/site/.next/standalone/node_modules/react/package.json',
			'.vercel/output/functions/index.func/node_modules/@scope/pkg/package.json',
		]) {
			expect(is_needed_file_event(path), path).toBe(false);
		}
	});

	it('forwards project files, configs, lockfiles, and files that show an install finished', () => {
		for (const path of [
			'package.json',
			'pnpm-lock.yaml',
			'apps/web/tsconfig.json',
			'apps/web/src/App.tsrx',
			// A project can extend a generated config.
			'.nuxt/tsconfig.json',
			'apps/web/.svelte-kit/tsconfig.json',
			// The lockfile can change before the install (`git pull`).
			'node_modules/.modules.yaml',
			'node_modules/.package-lock.json',
			'node_modules/.yarn-state.yml',
			'node_modules/.yarn-integrity',
			'apps/web/node_modules/@tsrx/react/package.json',
			'node_modules/typescript/package.json',
		]) {
			expect(is_needed_file_event(path), path).toBe(true);
		}
	});

	it('reads the path relative to the workspace folder', async () => {
		const folder = 'file:///home/me/node_modules/my-app/';
		const next = vi.fn(async () => {});
		const forward = forward_needed_file_events((uri) => uri.replace(folder, ''), undefined, 0);
		await forward({ uri: `${folder}pnpm-lock.yaml`, type: 2 }, next);
		await forward({ uri: `${folder}node_modules/.vite/deps/package.json`, type: 1 }, next);
		expect(next.mock.calls).toEqual([[{ uri: `${folder}pnpm-lock.yaml`, type: 2 }]]);
	});
});

/**
 * vscode-languageclient 10's file-event queue (`notifyFileEvent`): each event joins
 * the queue, which goes to the server once no event has arrived for 250 ms.
 */
function language_client() {
	/** @type {FileEvent[][]} */
	const sent = [];
	/** @type {FileEvent[]} */
	let queue = [];
	/** @type {ReturnType<typeof setTimeout> | undefined} */
	let timer;
	return {
		sent,
		get queued() {
			return queue.length;
		},
		/** @param {FileEvent} event */
		next: async (event) => {
			queue.push(event);
			clearTimeout(timer);
			timer = setTimeout(() => {
				sent.push(queue);
				queue = [];
			}, 250);
		},
	};
}

/** @typedef {import('vscode-languageclient/node').FileEvent} FileEvent */

describe('file events in the extension host', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('reach the server in batches while a dev server writes files nonstop (#1084)', async () => {
		const client = language_client();
		const forward = forward_needed_file_events((uri) => uri.replace('file:///app/', ''));
		let most_queued = 0;
		// Ten files, rewritten every 20 ms for ten seconds, in a directory the
		// extension cannot tell is build output.
		for (let time = 0; time < 10_000; time += 20) {
			void forward(
				{ uri: `file:///app/dist/chunk-${(time / 20) % 10}.json`, type: 2 },
				client.next,
			);
			most_queued = Math.max(most_queued, client.queued);
			await vi.advanceTimersByTimeAsync(20);
		}
		await vi.runAllTimersAsync();

		expect(most_queued).toBeLessThanOrEqual(10);
		expect(client.sent.length).toBeGreaterThanOrEqual(10);
		for (const batch of client.sent) expect(batch.length).toBeLessThanOrEqual(10);
		expect(client.queued).toBe(0);
	});

	it('pass on what happened to each file since the last batch', async () => {
		const client = language_client();
		const forward = forward_needed_file_events((uri) => uri);
		/** @type {[string, FileEvent['type']][]} */
		const events = [
			['a.tsrx', 1],
			['a.tsrx', 2],
			['b.tsrx', 1],
			['b.tsrx', 3],
			['c.tsrx', 3],
			['c.tsrx', 1],
			['d.tsrx', 2],
			['d.tsrx', 3],
			['e.tsrx', 2],
			['e.tsrx', 2],
			['e.tsrx', 2],
		];
		for (const [uri, type] of events) void forward({ uri, type }, client.next);
		await vi.runAllTimersAsync();

		expect(client.sent).toEqual([
			[
				{ uri: 'a.tsrx', type: 1 },
				{ uri: 'c.tsrx', type: 2 },
				{ uri: 'd.tsrx', type: 3 },
				{ uri: 'e.tsrx', type: 2 },
			],
		]);
	});

	it('drop a batch that comes due after the client stopped', async () => {
		let running = true;
		const next = vi.fn(async () => {});
		const forward = forward_needed_file_events(
			(uri) => uri,
			() => running,
		);
		void forward({ uri: 'package.json', type: 2 }, next);
		running = false;
		await vi.runAllTimersAsync();
		expect(next).not.toHaveBeenCalled();
	});
});
