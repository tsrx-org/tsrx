/**
 * The built TSRX language server answering `textDocument/codeAction` over stdio with
 * Octane's "Move to module worker" (tsrx-org/tsrx#1630) beside the code actions of its
 * service plugins, on every backend. The project's Octane is a stub: its
 * `octane/compiler/volar` is `@tsrx/react`'s, and its `octane/compiler` exports a
 * `moveToWorker` that answers by the word at the offset.
 */

import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { create_native_workspace, repo_root } from '../../content-mapper/tests/fixture-utils.js';
import { NativeLspClient } from '../../content-mapper/tests/lsp-client.js';

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

// CI builds before testing; locally: `pnpm --filter @tsrx/language-server build`.
const server_path = fileURLToPath(new URL('../dist/language-server.js', import.meta.url));

const MOVE_TO_WORKER_TITLE = 'Move to module worker';
const MOVE_TO_WORKER_KIND = 'refactor.move.moduleWorker';

const APP = `'use strong';
import { useState } from 'react';

export function App() @{
	const [items, setItems] = useState<string[]>([]);

	<>
		<button onClick={() => setItems(sortItems(items))}>{'Sort'}</button>
		<button onClick={() => setItems(cheap(items))}>{'Copy'}</button>
	</>
}

function sortItems(items: string[]) {
	return [...items].sort();
}

function cheap(items: string[]) {
	return [...items];
}
`;

const MOVED_APP = `${APP.replace('setItems(sortItems(items))', 'setItems(await sortItems(items))')}
module worker {}
`;

const MOVE_TO_WORKER_STUB = `
export function moveToWorker(source, filename, offset) {
	const at = (word) => {
		const start = source.indexOf(word);
		return start !== -1 && start <= offset && offset <= start + word.length;
	};
	if (at('sortItems(items))')) {
		const start = source.indexOf('sortItems(items))');
		return {
			message: 'Sorting blocks the main thread. The worker sorts.',
			edits: [
				{ start, end: start, text: 'await ' },
				{ start: source.length, end: source.length, text: '\\nmodule worker {}\\n' },
			],
		};
	}
	if (at('cheap(items))')) return { message: 'Copying is fast: a worker would not help.' };
	return null;
}
`;

/** @type {Array<() => Promise<void>>} */
const cleanups = [];
afterEach(async () => {
	for (const cleanup of cleanups.splice(0)) await cleanup();
});

/**
 * The server on `backend` with `App.tsrx` open in a project that compiles with the stub
 * Octane. The `classic` backend gets the TypeScript 5 the server is built with in the
 * workspace, so it hosts TypeScript.
 * @param {'classic' | 'native' | 'plugin'} backend
 */
async function session(backend) {
	if (!fs.existsSync(server_path)) {
		throw new Error(`Built language server not found at ${server_path}.`);
	}
	const octane = path.join('node_modules', 'octane');
	const workspace = create_native_workspace(
		{
			'App.tsrx': APP,
			'package.json': '{ "name": "move-to-worker-test", "private": true }',
			'tsconfig.json': JSON.stringify({
				compilerOptions: { jsx: 'react-jsx', strict: true },
				tsrx: { compiler: 'octane/compiler/volar' },
			}),
			[path.join(octane, 'package.json')]: JSON.stringify({
				name: 'octane',
				type: 'module',
				exports: {
					'./compiler': './src/compiler/index.js',
					'./compiler/volar': './src/compiler/volar.js',
				},
			}),
			[path.join(octane, 'src', 'compiler', 'volar.js')]:
				"export { compile_to_volar_mappings } from '@tsrx/react';\n",
			[path.join(octane, 'src', 'compiler', 'index.js')]: MOVE_TO_WORKER_STUB,
		},
		{
			dependencies: [
				'@tsrx/react',
				'react',
				'@types/react',
				...(backend === 'classic'
					? [
							/** @type {[string, string]} */ ([
								'typescript',
								path.join(repo_root, 'packages/language-server'),
							]),
						]
					: []),
			],
		},
	);
	const client = new NativeLspClient(workspace.dir, {
		command: process.execPath,
		args: [server_path, '--stdio', `--typescript-backend=${backend}`],
	});
	cleanups.push(async () => {
		await client.shutdown();
		workspace.cleanup();
	});
	const initialized = await client.initialize({
		textDocumentCapabilities: { codeAction: { dynamicRegistration: true, disabledSupport: true } },
		workspaceCapabilities: { workspaceEdit: { documentChanges: true } },
	});
	client.open('App.tsrx', APP);
	const document = TextDocument.create(client.uri('App.tsrx'), 'tsrx', 1, APP);

	/**
	 * The code actions with the cursor at the start of `word`.
	 * @param {string} word
	 * @param {string[]} [only]
	 * @returns {Promise<any[]>}
	 */
	const code_actions = async (word, only) => {
		const position = document.positionAt(APP.indexOf(word));
		return (
			(await client.request('textDocument/codeAction', {
				textDocument: { uri: document.uri },
				range: { start: position, end: position },
				context: { diagnostics: [], ...(only ? { only } : null), triggerKind: 1 },
			})) ?? []
		);
	};
	return { capabilities: initialized.capabilities, client, code_actions, document };
}

describe('TSRX language server: move to module worker', () => {
	it.each(/** @type {const} */ (['classic', 'native', 'plugin']))(
		'offers the move with the code actions on the %s backend',
		async (backend) => {
			const { capabilities, client, code_actions, document } = await session(backend);

			const kinds = capabilities.codeActionProvider?.codeActionKinds;
			expect(kinds === undefined || kinds.includes(MOVE_TO_WORKER_KIND)).toBe(true);

			const actions = await code_actions('sortItems(items))');
			const moves = actions.filter((action) => action.title === MOVE_TO_WORKER_TITLE);
			expect(moves).toHaveLength(1);
			const [move] = moves;
			expect(move.kind).toBe(MOVE_TO_WORKER_KIND);
			expect(move.disabled).toBeUndefined();
			const [change] = move.edit.documentChanges;
			expect(change.textDocument).toEqual({ uri: document.uri, version: 1 });
			expect(TextDocument.applyEdits(document, change.edits)).toBe(MOVED_APP);

			expect(await code_actions('cheap(items))', ['refactor'])).toContainEqual({
				title: MOVE_TO_WORKER_TITLE,
				kind: MOVE_TO_WORKER_KIND,
				disabled: { reason: 'Copying is fast: a worker would not help.' },
			});

			const fixes = await code_actions('sortItems(items))', ['quickfix']);
			expect(fixes.filter((action) => action.title === MOVE_TO_WORKER_TITLE)).toEqual([]);

			if (backend === 'classic') {
				// TypeScript's refactors still come from Volar's handler, and Volar still
				// resolves them: it drops `data` once its plugin has resolved an action.
				const typescript = actions.find(
					(action) => action.title !== MOVE_TO_WORKER_TITLE && action.data !== undefined,
				);
				expect(typescript?.kind).toMatch(/^refactor\./);
				const resolved = await client.request('codeAction/resolve', typescript);
				expect(resolved.title).toBe(typescript.title);
				expect(resolved.data).toBeUndefined();
			}
		},
	);
});
