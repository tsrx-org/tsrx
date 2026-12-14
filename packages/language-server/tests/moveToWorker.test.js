/**
 * Octane's "Move to module worker" code action (tsrx-org/tsrx#1630), served for `.tsrx`
 * files whose project compiles with an `octane/compiler` that exports `moveToWorker`
 * (octanejs/octane#3535). The projects here hold a stub Octane, whose `moveToWorker`
 * answers by the word at the offset with each shape the real one returns.
 */

/** @import { CodeAction, CodeActionParams, ClientCapabilities, WorkspaceEdit } from '@volar/language-server' */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import { URI } from 'vscode-uri';
import { _reset_for_test } from '@tsrx/typescript-plugin/src/language.js';
import {
	MOVE_TO_WORKER_KIND,
	MOVE_TO_WORKER_TITLE,
	load_move_to_worker,
	move_to_worker_actions,
	requests_move_to_worker,
	with_move_to_worker_capability,
} from '../src/moveToWorkerHandler.js';

const APP = `'use strong';
import { useState } from 'react';

export function App() @{
	const [items, setItems] = useState([]);

	<>
		<button onClick={() => setItems(sortItems(items))}>{'Sort'}</button>
		<button onClick={() => setItems(cheap(items))}>{'Copy'}</button>
		<button onClick={() => setItems(broken(items))}>{'Break'}</button>
		<p>{items.length}</p>
	</>
}
`;

const MOVED_CALL = 'sortItems(items)';
const WORKER_BLOCK = `
module worker {
	export function sortItems(items) {
		return [...items].sort();
	}
}
`;

/**
 * The stub `octane/compiler`: each word stands for one shape of the result, and every
 * call is recorded so tests can check what the server passed.
 */
const MOVE_TO_WORKER_STUB = `
const calls = (globalThis.__tsrx_move_to_worker_calls ??= []);

export function moveToWorker(source, filename, offset, options) {
	calls.push({ filename, offset, options });
	const at = (word) => {
		const start = source.indexOf(word);
		return start !== -1 && start <= offset && offset <= start + word.length;
	};
	if (at('sortItems')) {
		const start = source.indexOf(${JSON.stringify(MOVED_CALL)});
		return {
			message: 'Sorting 10,000 items blocks the main thread. The worker sorts them.',
			edits: [
				{ start, end: start + ${MOVED_CALL.length}, text: 'await sortItems(items)' },
				{ start: source.length, end: source.length, text: ${JSON.stringify(WORKER_BLOCK)} },
			],
		};
	}
	if (at('cheap')) {
		return { message: 'Copying the list is fast: a worker would not help. Keep it here.' };
	}
	if (at('broken')) {
		throw new SyntaxError('Unexpected token');
	}
	return null;
}
`;

/** @type {string} */
let root;

/** @returns {Array<{ filename: string, offset: number, options: unknown }>} */
function calls() {
	return /** @type {any} */ (globalThis).__tsrx_move_to_worker_calls ?? [];
}

/**
 * A project whose tsconfig selects `<package_name>/compiler/volar`, with that package in
 * its `node_modules`: `compiler` is the source of its `compiler` entry.
 * @param {string} name
 * @param {{ package_name?: string, compiler: string }} options
 */
function create_project(name, { package_name = 'octane', compiler }) {
	const project = path.join(root, name);
	const package_dir = path.join(project, 'node_modules', ...package_name.split('/'));
	/** @type {Record<string, string>} */
	const files = {
		'tsconfig.json': JSON.stringify({ tsrx: { compiler: `${package_name}/compiler/volar` } }),
		'package.json': JSON.stringify({ name, private: true }),
		[path.join(package_dir, 'package.json')]: JSON.stringify({
			name: package_name,
			type: 'module',
			exports: {
				'./compiler': { types: './src/compiler/index.d.ts', default: './src/compiler/index.js' },
				'./compiler/volar': './src/compiler/volar.js',
			},
		}),
		// Only resolved here, never loaded: the actions do not compile the file.
		[path.join(package_dir, 'src', 'compiler', 'volar.js')]: 'export {};\n',
		[path.join(package_dir, 'src', 'compiler', 'index.js')]: compiler,
	};
	for (const [file, content] of Object.entries(files)) {
		const target = path.resolve(project, file);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, content);
	}
	return project;
}

/**
 * @param {string} project
 * @param {string} word Where the cursor is: the start of the word's first occurrence
 * @param {{ only?: string[], capabilities?: ClientCapabilities, selection?: string }} [options]
 */
async function actions_at(project, word, options = {}) {
	const uri = URI.file(path.join(project, 'App.tsrx')).toString();
	const document = TextDocument.create(uri, 'tsrx', 7, APP);
	const offset = APP.indexOf(word);
	const end = options.selection
		? APP.indexOf(options.selection) + options.selection.length
		: offset;
	/** @type {CodeActionParams} */
	const params = {
		textDocument: { uri },
		range: { start: document.positionAt(offset), end: document.positionAt(end) },
		context: { diagnostics: [], ...(options.only ? { only: options.only } : null) },
	};
	const actions = await move_to_worker_actions(document, params, {
		capabilities: options.capabilities,
	});
	return { actions, document, offset, uri };
}

/**
 * @param {TextDocument} document
 * @param {WorkspaceEdit | undefined} edit
 */
function apply(document, edit) {
	const edits = edit?.changes?.[document.uri] ?? [];
	return TextDocument.applyEdits(document, edits);
}

const MOVED_APP = APP.replace(MOVED_CALL, 'await sortItems(items)') + WORKER_BLOCK;

/** @type {string} */
let octane;
/** @type {string} */
let older_octane;
/** @type {string} */
let other_compiler;

beforeAll(async () => {
	// `utils.js` loads `@tsrx/core` in the background. These tests take milliseconds, so
	// wait for it: Vitest fails a run that is still loading modules when it tears down.
	await import('@tsrx/core');
	root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tsrx-move-to-worker-')));
	octane = create_project('octane', { compiler: MOVE_TO_WORKER_STUB });
	// An Octane release from before the action: `octane/compiler` has no `moveToWorker`.
	older_octane = create_project('older-octane', {
		compiler: 'export function compile() {\n\treturn { code: "" };\n}\n',
	});
	// Another compiler package, even one that exports a `moveToWorker`, is not Octane.
	other_compiler = create_project('other-compiler', {
		package_name: '@tsrx/react',
		compiler: MOVE_TO_WORKER_STUB,
	});
});

afterAll(() => {
	fs.rmSync(root, { recursive: true, force: true });
});

beforeEach(() => {
	_reset_for_test();
	calls().length = 0;
});

describe('move to module worker', () => {
	it('offers the move and applies its edits as one workspace edit', async () => {
		const { actions, document, offset } = await actions_at(octane, 'sortItems');

		expect(actions).toHaveLength(1);
		const [action] = actions;
		expect(action.title).toBe(MOVE_TO_WORKER_TITLE);
		expect(action.kind).toBe(MOVE_TO_WORKER_KIND);
		expect(action.disabled).toBeUndefined();
		// Author-run only: no diagnostics to fix, and never preferred for auto fix.
		expect(action.isPreferred).toBeUndefined();
		expect(action.diagnostics).toBeUndefined();
		expect(Object.keys(action.edit?.changes ?? {})).toEqual([document.uri]);
		expect(apply(document, action.edit)).toBe(MOVED_APP);

		// The authored source, the file's path and the cursor's offset in it.
		expect(calls()).toEqual([
			{ filename: path.join(octane, 'App.tsrx'), offset, options: undefined },
		]);
	});

	it('converts the offsets of the edits to positions in the authored source', async () => {
		const { actions, document } = await actions_at(octane, 'sortItems');
		const start = APP.indexOf(MOVED_CALL);

		expect(actions[0].edit?.changes?.[document.uri]).toEqual([
			{
				range: {
					start: document.positionAt(start),
					end: document.positionAt(start + MOVED_CALL.length),
				},
				newText: 'await sortItems(items)',
			},
			{
				range: { start: { line: 13, character: 0 }, end: { line: 13, character: 0 } },
				newText: WORKER_BLOCK,
			},
		]);
	});

	it('asks at the start of a selection', async () => {
		const { actions, offset } = await actions_at(octane, 'sortItems', { selection: '(items))' });

		expect(actions).toHaveLength(1);
		expect(calls()[0].offset).toBe(offset);
	});

	it('sends a versioned edit to clients that take document changes', async () => {
		const { actions, document, uri } = await actions_at(octane, 'sortItems', {
			capabilities: { workspace: { workspaceEdit: { documentChanges: true } } },
		});

		const edit = actions[0].edit;
		expect(edit?.changes).toBeUndefined();
		expect(edit?.documentChanges).toHaveLength(1);
		const [change] = /** @type {any[]} */ (edit?.documentChanges);
		expect(change.textDocument).toEqual({ uri, version: 7 });
		expect(TextDocument.applyEdits(document, change.edits)).toBe(MOVED_APP);
	});

	it('offers the action disabled, with the verdict as the reason, when the move has no edits', async () => {
		const { actions } = await actions_at(octane, 'cheap', {
			capabilities: { textDocument: { codeAction: { disabledSupport: true } } },
		});

		expect(actions).toEqual([
			{
				title: MOVE_TO_WORKER_TITLE,
				kind: MOVE_TO_WORKER_KIND,
				disabled: {
					reason: 'Copying the list is fast: a worker would not help. Keep it here.',
				},
			},
		]);
	});

	it('leaves the disabled action out for clients that cannot show it', async () => {
		const { actions } = await actions_at(octane, 'cheap');

		expect(actions).toEqual([]);
		expect(calls()).toHaveLength(1);
	});

	it('offers nothing where nothing can move', async () => {
		const { actions } = await actions_at(octane, 'items.length');

		expect(actions).toEqual([]);
		expect(calls()).toHaveLength(1);
	});

	it('offers nothing when the compiler cannot read the module', async () => {
		const { actions } = await actions_at(octane, 'broken');

		expect(actions).toEqual([]);
		expect(calls()).toHaveLength(1);
	});

	it('offers nothing when octane/compiler has no moveToWorker', async () => {
		expect(await load_move_to_worker(path.join(older_octane, 'App.tsrx'))).toBeUndefined();
		const { actions } = await actions_at(older_octane, 'sortItems');

		expect(actions).toEqual([]);
	});

	it('offers nothing for a compiler other than Octane', async () => {
		expect(await load_move_to_worker(path.join(other_compiler, 'App.tsrx'))).toBeUndefined();
		const { actions } = await actions_at(other_compiler, 'sortItems');

		expect(actions).toEqual([]);
		expect(calls()).toEqual([]);
	});

	it('resolves moveToWorker from the package root of octane/compiler/volar', async () => {
		const move_to_worker = await load_move_to_worker(path.join(octane, 'App.tsrx'));

		expect(move_to_worker?.name).toBe('moveToWorker');
	});

	it.each([['refactor'], ['refactor.move'], [MOVE_TO_WORKER_KIND]])(
		'answers a request for %s actions',
		async (kind) => {
			const { actions } = await actions_at(octane, 'sortItems', { only: [kind] });

			expect(actions.map((action) => action.kind)).toEqual([MOVE_TO_WORKER_KIND]);
		},
	);

	it.each([['quickfix'], ['source'], ['source.fixAll'], ['refactor.extract'], ['refactor.mov']])(
		'is never part of a request for %s actions',
		async (kind) => {
			const { actions } = await actions_at(octane, 'sortItems', { only: [kind] });

			expect(actions).toEqual([]);
			// Not even asked: "fix all" and code actions on save do not run the compiler.
			expect(calls()).toEqual([]);
		},
	);
});

describe('requests_move_to_worker', () => {
	it('matches kinds hierarchically', () => {
		expect(requests_move_to_worker(undefined)).toBe(true);
		expect(requests_move_to_worker(['quickfix', 'refactor'])).toBe(true);
		expect(requests_move_to_worker(['quickfix', 'source.fixAll'])).toBe(false);
		expect(requests_move_to_worker([''])).toBe(false);
	});
});

describe('with_move_to_worker_capability', () => {
	it('advertises the kind with the kinds Volar advertises', () => {
		expect(with_move_to_worker_capability(undefined)).toEqual({
			codeActionKinds: [MOVE_TO_WORKER_KIND],
		});
		// Plugins that name no kinds: any kind, the move's included.
		expect(with_move_to_worker_capability({})).toEqual({});
		expect(with_move_to_worker_capability(true)).toBe(true);
		expect(
			with_move_to_worker_capability({
				codeActionKinds: ['quickfix', 'refactor'],
				resolveProvider: true,
			}),
		).toEqual({
			codeActionKinds: ['quickfix', 'refactor', MOVE_TO_WORKER_KIND],
			resolveProvider: true,
		});
	});
});
