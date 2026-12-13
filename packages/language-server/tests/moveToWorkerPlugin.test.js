import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { TextDocument } from 'vscode-languageserver-textdocument';
import {
	createMoveToWorkerPlugin,
	MOVE_TO_WORKER_KIND,
	MOVE_TO_WORKER_TITLE,
	_reset_move_to_worker_for_test,
} from '../src/moveToWorkerPlugin.js';
import { createServicePlugins } from '../src/servicePlugins.js';
import { create_service_harness } from './setup.js';

const react_entry = pathToFileURL(
	path.resolve(import.meta.dirname, '../../tsrx-react/src/index.js'),
).href;

/** @type {string[]} */
const temp_dirs = [];

/**
 * Where `moveToWorker` stub calls land, one list per workspace.
 * @type {Record<string, Array<{ source: string, filename: string, offset: number }>>}
 */
globalThis.__tsrx_move_to_worker_calls = {};

/**
 * A workspace with a stub `octane` package: `compiler/volar.js` compiles through
 * the React target (so the file has real mappings) and `compiler/index.js` is the
 * stub under test. `layout` is the published `dist/` or the source checkout's `src/`.
 * @param {string} index_source The body of the stub `octane/compiler` entry
 * @param {'dist' | 'src'} [layout]
 */
function create_workspace(index_source, layout = 'dist') {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tsrx-move-to-worker-'));
	temp_dirs.push(dir);
	const package_dir = path.join(dir, 'node_modules', 'octane');
	const compiler_dir = path.join(package_dir, layout, 'compiler');
	fs.mkdirSync(compiler_dir, { recursive: true });
	fs.writeFileSync(
		path.join(package_dir, 'package.json'),
		JSON.stringify({
			name: 'octane',
			type: 'module',
			exports: {
				'./compiler': `./${layout}/compiler/index.js`,
				'./compiler/volar': `./${layout}/compiler/volar.js`,
			},
		}),
	);
	fs.writeFileSync(
		path.join(compiler_dir, 'volar.js'),
		`export * from ${JSON.stringify(react_entry)};\n`,
	);
	fs.writeFileSync(
		path.join(compiler_dir, 'index.js'),
		`const calls = (globalThis.__tsrx_move_to_worker_calls[${JSON.stringify(dir)}] ??= []);\n${index_source}`,
	);
	return dir;
}

const SOURCE = `export function App() @{
	let count = 1;
	<button onClick={() => { console.log(count); }}>{'go'}</button>
}
`;
const HANDLER_OFFSET = SOURCE.indexOf('console');
const HANDLER_START = SOURCE.indexOf('{ console');
const HANDLER_END = SOURCE.indexOf('}}>') + 1;

/** A stub returning the edits that rewrite the handler body and add a worker block. */
const EDITS_STUB = `export function moveToWorker(source, filename, offset) {
	calls.push({ source, filename, offset });
	const start = source.indexOf('{ console');
	const end = source.indexOf('}}>') + 1;
	return {
		message: 'Move the handler.',
		edits: [
			{ start: end, end: end, text: '\\n// worker call' },
			{ start, end, text: '{ void moveLog(count); }' },
			{ start: source.length, end: source.length, text: 'module worker {\\n\\texport function moveLog(count) {}\\n}\\n' },
		],
	};
}\n`;

/**
 * @param {string} dir
 * @param {{ source?: string, offset?: number, only?: string[], env?: object }} [options]
 */
async function code_actions(dir, options = {}) {
	const source = options.source ?? SOURCE;
	const { document, service, uri } = create_service_harness(
		source,
		[createMoveToWorkerPlugin()],
		'App.tsrx',
		{ base_dir: dir, env: /** @type {any} */ (options.env) },
	);
	const position = document.positionAt(options.offset ?? HANDLER_OFFSET);
	const actions = await service.getCodeActions(
		uri,
		{ start: position, end: position },
		{ diagnostics: [], only: options.only },
	);
	return { actions: actions ?? [], document, uri };
}

beforeEach(() => {
	_reset_move_to_worker_for_test();
});

afterAll(() => {
	for (const dir of temp_dirs) {
		fs.rmSync(dir, { recursive: true, force: true });
	}
});

describe('move to worker code action', () => {
	it('applies the edits as one workspace edit in authored-source positions', async () => {
		const dir = create_workspace(EDITS_STUB);
		const { actions, document, uri } = await code_actions(dir);

		expect(actions).toHaveLength(1);
		const [action] = actions;
		expect(action.title).toBe(MOVE_TO_WORKER_TITLE);
		expect(action.kind).toBe(MOVE_TO_WORKER_KIND);
		expect(action.disabled).toBeUndefined();
		expect(action.command).toBeUndefined();
		expect(action.isPreferred).toBeUndefined();

		const changes = action.edit?.changes ?? {};
		expect(Object.keys(changes)).toEqual([uri.toString()]);
		const edits = changes[uri.toString()];
		expect(edits).toHaveLength(3);
		// Positions are in the authored source, not the generated TSX.
		expect(document.getText({ start: edits[0].range.start, end: edits[0].range.end })).toBe(
			SOURCE.slice(HANDLER_START, HANDLER_END),
		);
		expect(TextDocument.applyEdits(document, edits)).toBe(
			SOURCE.slice(0, HANDLER_START) +
				'{ void moveLog(count); }' +
				'\n// worker call' +
				SOURCE.slice(HANDLER_END) +
				'module worker {\n\texport function moveLog(count) {}\n}\n',
		);
	});

	it('calls the compiler with the authored source, file name and cursor offset', async () => {
		const dir = create_workspace(EDITS_STUB);
		await code_actions(dir);

		expect(globalThis.__tsrx_move_to_worker_calls[dir]).toEqual([
			{
				source: SOURCE,
				filename: path.join(dir, 'App.tsrx').replace(/\\/g, '/'),
				offset: HANDLER_OFFSET,
			},
		]);
	});

	it('finds the action in a source checkout of Octane (src/ layout)', async () => {
		const dir = create_workspace(EDITS_STUB, 'src');
		const { actions } = await code_actions(dir);
		expect(actions.map((action) => action.title)).toEqual([MOVE_TO_WORKER_TITLE]);
	});

	it('shows a verdict without edits as a disabled action with the message as its reason', async () => {
		const dir = create_workspace(`export function moveToWorker(source, filename, offset) {
	calls.push({ source, filename, offset });
	return { message: 'A worker would not help here: key the data by id instead.' };
}\n`);
		const { actions } = await code_actions(dir);

		expect(actions).toEqual([
			{
				title: MOVE_TO_WORKER_TITLE,
				kind: MOVE_TO_WORKER_KIND,
				disabled: { reason: 'A worker would not help here: key the data by id instead.' },
			},
		]);
	});

	it('shows the disabled action to a client that supports disabled actions', async () => {
		const dir = create_workspace(`export function moveToWorker() {
	return { message: 'Keep the data in the worker.' };
}\n`);
		const { actions } = await code_actions(dir, {
			env: { clientCapabilities: { textDocument: { codeAction: { disabledSupport: true } } } },
		});
		expect(actions.map((action) => action.disabled?.reason)).toEqual([
			'Keep the data in the worker.',
		]);
	});

	it('drops the verdict for a client that cannot show disabled actions, not a live no-op action', async () => {
		const dir = create_workspace(`export function moveToWorker() {
	return { message: 'Keep the data in the worker.' };
}\n`);
		const { actions } = await code_actions(dir, {
			env: { clientCapabilities: { textDocument: { codeAction: {} } } },
		});
		expect(actions).toEqual([]);
	});

	it('offers nothing when the compiler returns null', async () => {
		const dir = create_workspace(`export function moveToWorker() { return null; }\n`);
		const { actions } = await code_actions(dir);
		expect(actions).toEqual([]);
	});

	it('offers nothing when the compiler has no moveToWorker (an older Octane)', async () => {
		const dir = create_workspace(`export function compile() { return { code: '' }; }\n`);
		const { actions } = await code_actions(dir);
		expect(actions).toEqual([]);
	});

	it('offers nothing when the compiler entry cannot be loaded', async () => {
		const dir = create_workspace(`throw new Error('broken install');\n`);
		const { actions } = await code_actions(dir);
		expect(actions).toEqual([]);
	});

	it('offers nothing when the compiler throws', async () => {
		const dir = create_workspace(
			`export function moveToWorker() { throw new Error('unsupported syntax'); }\n`,
		);
		const { actions } = await code_actions(dir);
		expect(actions).toEqual([]);
	});

	it('offers nothing for malformed or overlapping edits, which apply together or not at all', async () => {
		for (const edits of [
			'[{ start: 5, end: 99999, text: "x" }]',
			'[{ start: 5, end: 3, text: "x" }]',
			'[{ start: 1.5, end: 3, text: "x" }]',
			'[{ start: 1, end: 6, text: "x" }, { start: 4, end: 8, text: "y" }]',
			'[]',
		]) {
			const dir = create_workspace(
				`export function moveToWorker() { return { message: 'm', edits: ${edits} }; }\n`,
			);
			const { actions } = await code_actions(dir);
			expect(actions, edits).toEqual([]);
		}
	});

	it('is a refactor: never a quick fix, never part of fix-all', async () => {
		const dir = create_workspace(EDITS_STUB);

		for (const only of [['quickfix'], ['source.fixAll'], ['source'], ['refactor.extract']]) {
			const { actions } = await code_actions(dir, { only });
			expect(actions, only.join()).toEqual([]);
		}
		expect(globalThis.__tsrx_move_to_worker_calls[dir]).toBeUndefined();

		for (const only of [['refactor'], ['refactor.move'], [MOVE_TO_WORKER_KIND]]) {
			const { actions } = await code_actions(dir, { only });
			expect(
				actions.map((action) => action.title),
				only.join(),
			).toEqual([MOVE_TO_WORKER_TITLE]);
		}
	});

	it('answers the compiler for the cursor in the file, wherever it is', async () => {
		const dir = create_workspace(EDITS_STUB);
		const offset = SOURCE.indexOf('count = 1');
		await code_actions(dir, { offset });
		expect(globalThis.__tsrx_move_to_worker_calls[dir]?.[0].offset).toBe(offset);
	});

	it('offers nothing where the cursor has no mapping, rather than asking about a later region', async () => {
		const dir = create_workspace(EDITS_STUB);
		const { actions } = await code_actions(dir, { offset: SOURCE.indexOf('@{') });
		expect(actions).toEqual([]);
		expect(globalThis.__tsrx_move_to_worker_calls[dir]).toBeUndefined();
	});

	it('does not take the region that ends where the cursor starts', async () => {
		const dir = create_workspace(EDITS_STUB);
		const source = `export function App() @{
	let count = 1;
	<label>
		<button onClick={() => { console.log(count); }} />
	</label>
}
`;
		const offset = source.indexOf('</label>');
		await code_actions(dir, { source, offset });
		const calls = globalThis.__tsrx_move_to_worker_calls[dir] ?? [];
		expect(calls.map((call) => call.offset).filter((called) => called !== offset)).toEqual([]);
	});

	it('drops the result when the document changes while the compiler loads', async () => {
		const gate_key = '__tsrx_move_gate';
		const dir = create_workspace(`await globalThis.${gate_key};\n${EDITS_STUB}`);
		/** @type {() => void} */
		let release = () => {};
		/** @type {any} */ (globalThis)[gate_key] = new Promise((resolve) => (release = resolve));
		const { document, service, uri, language } = create_service_harness(
			SOURCE,
			[createMoveToWorkerPlugin()],
			'App.tsrx',
			{ base_dir: dir },
		);
		const position = document.positionAt(HANDLER_OFFSET);
		const pending = service.getCodeActions(
			uri,
			{ start: position, end: position },
			{ diagnostics: [] },
		);
		await new Promise((resolve) => setTimeout(resolve, 50));
		language.scripts.set(uri, ts.ScriptSnapshot.fromString('// earlier\n' + SOURCE), 'tsrx');
		release();
		expect((await pending) ?? []).toEqual([]);
		// The compiler is never asked about the new text with the old cursor.
		expect(globalThis.__tsrx_move_to_worker_calls[dir]).toEqual([]);
	});

	it('offers nothing for a file the compiler cannot parse', async () => {
		const dir = create_workspace(EDITS_STUB);
		const { actions } = await code_actions(dir, {
			source: `export function App() @{\n\t<button onClick={() => {\n`,
			offset: 40,
		});
		expect(actions).toEqual([]);
	});

	it('offers nothing for a project whose compiler is not Octane', async () => {
		const { document, service, uri } = create_service_harness(
			SOURCE,
			[createMoveToWorkerPlugin()],
			'react/App.tsrx',
		);
		const position = document.positionAt(HANDLER_OFFSET);
		const actions = await service.getCodeActions(
			uri,
			{ start: position, end: position },
			{ diagnostics: [] },
		);
		expect(actions ?? []).toEqual([]);
	});
});

describe('move to worker plugin registration', () => {
	it('is registered on every backend as a refactor.move provider', () => {
		for (const backend of /** @type {const} */ (['native', 'plugin', 'classic'])) {
			const providers = createServicePlugins(backend, ts).filter(
				(plugin) => plugin.name === 'tsrx-move-to-worker',
			);
			expect(providers, backend).toHaveLength(1);
			expect(providers[0].capabilities.codeActionProvider, backend).toEqual({
				codeActionKinds: [MOVE_TO_WORKER_KIND],
				resolveProvider: false,
			});
		}
	});
});
