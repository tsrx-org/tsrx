import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { handleRequest } from '../src/handler.js';
import { TARGET_CANDIDATES } from '../../packages/tsrx-mcp/src/target.js';

const server = createServer(handleRequest);

beforeAll(async () => {
	// No compiler can be resolved from here, as in the deployed function.
	vi.spyOn(process, 'cwd').mockReturnValue(tmpdir());
	await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(undefined)));
});

afterAll(async () => {
	vi.restoreAllMocks();
	await new Promise((resolve) => server.close(resolve));
});

/** @type {Array<[string, string | undefined]>} */
const cases = [
	...TARGET_CANDIDATES.map(
		({ target }) => /** @type {[string, string | undefined]} */ ([target, undefined]),
	),
	['hono', 'client'],
];

it.each(cases)('ships the compiler for %s (mode: %s)', async (target, mode) => {
	const { port } = /** @type {import('node:net').AddressInfo} */ (server.address());

	for (const name of ['compile-tsrx', 'analyze-tsrx']) {
		const response = await fetch(`http://127.0.0.1:${port}/mcp`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Accept: 'application/json, text/event-stream',
			},
			body: JSON.stringify({
				jsonrpc: '2.0',
				id: 1,
				method: 'tools/call',
				params: {
					name,
					arguments: { code: 'export function App() @{ <p>Hi</p> }', target, mode },
				},
			}),
		});
		const { result } = await response.json();

		expect(result.structuredContent, name).toMatchObject({ ok: true, target });
	}
});
