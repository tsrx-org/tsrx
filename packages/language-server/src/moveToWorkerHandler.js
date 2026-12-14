// Types only: Volar's server and the LSP types it re-exports from vscode-languageserver.
/** @import { ClientCapabilities, CodeAction, CodeActionParams, Connection, LanguageServer, ServerCapabilities, TextEdit, WorkspaceEdit } from '@volar/language-server/node' */
/** @import { CompilerResolutionOptions } from '@tsrx/typescript-plugin/src/consumer-compiler.js' */

import { pathToFileURL } from 'node:url';
import { URI } from 'vscode-uri';
import { NODE_CONFIG_HOST } from '@tsrx/typescript-plugin/src/config-host.js';
import { get_compiler_dir_for_file } from '@tsrx/typescript-plugin/src/language.js';
import {
	read_package_manifest,
	resolve_package_subpath,
} from '@tsrx/typescript-plugin/src/package-resolution.js';
import { createLogging, get_compiler_resolution_options, is_tsrx_document } from './utils.js';

const { log, logError } = createLogging('[TSRX Move to Module Worker]');

export const MOVE_TO_WORKER_TITLE = 'Move to module worker';

/**
 * A refactor, never a quick fix or a source action: the move turns synchronous
 * code into an `await`, a change of behavior the author asks for, so it is never
 * applied by "fix all" or on save.
 */
export const MOVE_TO_WORKER_KIND = 'refactor.move.moduleWorker';

/** `octane/compiler` is an ES module, loaded with `import()`. */
const IMPORT_CONDITIONS = ['node', 'import', 'default'];

/**
 * Octane's `moveToWorker` (`octane/compiler`, from octanejs/octane#3535): the
 * move of the handler, effect, `useMemo` callback or render region at `offset`
 * of a Strong module into its `module worker` block. Null when nothing there can
 * move; a `message` alone when a worker would not help or the move would change
 * the code's behavior; `edits` in `source` offsets, applied together, otherwise.
 * @typedef {(
 * 	source: string,
 * 	filename: string,
 * 	offset: number,
 * 	options?: Record<string, unknown>,
 * ) => { message: string, edits?: readonly { start: number, end: number, text: string }[] } | null} MoveToWorker
 */

/**
 * The document a code action request is for, as the server holds it (Volar's
 * synced `TextDocument`).
 * @typedef {object} MoveToWorkerDocument
 * @property {number} version
 * @property {() => string} getText
 * @property {(position: { line: number, character: number }) => number} offsetAt
 * @property {(offset: number) => { line: number, character: number }} positionAt
 */

/**
 * Serve "Move to module worker" with the code actions of `textDocument/codeAction`.
 *
 * The action is not a Volar service plugin: Volar hands a plugin the request's
 * range mapped into the generated TSX, and maps its edits back the same way.
 * `moveToWorker` reads the authored source at an offset there and returns edits
 * in authored offsets, and mapping the cursor to generated code and back moves
 * it off by a few characters wherever a mapping is wider than one token (within
 * whitespace, before `}}`, on a child of an element), which can pick another
 * region. So the server answers the request itself, with the range the editor
 * sent, and adds the code actions of Volar's service plugins (TypeScript's and
 * CSS's), whose handler Volar registers through `connection.onCodeAction` while
 * the server initializes: that registration is kept here, to be called, instead
 * of replacing this handler. `with_move_to_worker_capability` advertises it.
 * @param {Connection} connection
 * @param {LanguageServer} server
 */
export function register_move_to_worker(connection, server) {
	/** @type {Parameters<Connection['onCodeAction']>[0] | undefined} */
	let service_handler;

	connection.onCodeAction(async (params, token, work_done, result_progress) => {
		const [actions, moves] = await Promise.all([
			service_handler?.(params, token, work_done, result_progress),
			provide_move_to_worker(server, params),
		]);
		if (moves.length === 0 || token.isCancellationRequested) return actions;
		return Array.isArray(actions) ? [...actions, ...moves] : (actions ?? moves);
	});

	connection.onCodeAction = (handler) => {
		service_handler = handler;
		return {
			dispose() {
				if (service_handler === handler) service_handler = undefined;
			},
		};
	};
}

/**
 * @param {LanguageServer} server
 * @param {CodeActionParams} params
 * @returns {Promise<CodeAction[]>}
 */
async function provide_move_to_worker(server, params) {
	if (!is_tsrx_document(params.textDocument.uri) || !requests_move_to_worker(params.context.only)) {
		return [];
	}
	try {
		const uri = URI.parse(params.textDocument.uri);
		const document = server.documents.get(uri);
		if (!document) return [];
		const language_service = await server.project.getLanguageService(uri);
		return await move_to_worker_actions(document, params, {
			capabilities: server.initializeParams?.capabilities,
			compiler_resolution_options: get_compiler_resolution_options(language_service.context),
		});
	} catch (error) {
		logError('Unable to provide the move to a module worker:', error);
		return [];
	}
}

/**
 * Whether a code action request's `only` filter lets the action through: no
 * filter, or a kind that contains it (`refactor`, `refactor.move` or the kind
 * itself). Requests for quick fixes, "fix all" or source actions don't.
 * @param {readonly string[] | undefined} only
 * @returns {boolean}
 */
export function requests_move_to_worker(only) {
	return (
		!only ||
		only.some((kind) => kind === MOVE_TO_WORKER_KIND || MOVE_TO_WORKER_KIND.startsWith(`${kind}.`))
	);
}

/**
 * The "Move to module worker" action at the start of the request's range (the
 * cursor, or where the selection starts) of a `.tsrx` file whose project
 * compiles with an `octane/compiler` that has `moveToWorker`:
 *
 * - offered, when the move has edits, with them as one `WorkspaceEdit` on the
 *   document;
 * - disabled with the move's message as the reason, when it has only a message
 *   (a worker would not help, or the move would change the code's behavior), for
 *   clients that show disabled actions;
 * - absent otherwise: nothing at the offset can move, the module isn't Strong,
 *   the file does not parse, or the request asks for other kinds.
 * @param {MoveToWorkerDocument} document
 * @param {CodeActionParams} params
 * @param {{ capabilities?: ClientCapabilities, compiler_resolution_options?: CompilerResolutionOptions }} [options]
 * @returns {Promise<CodeAction[]>}
 */
export async function move_to_worker_actions(document, params, options = {}) {
	const document_uri = params.textDocument.uri;
	if (!is_tsrx_document(document_uri) || !requests_move_to_worker(params.context.only)) {
		return [];
	}
	const uri = URI.parse(document_uri);
	if (uri.scheme !== 'file') return [];

	const move_to_worker = await load_move_to_worker(uri.fsPath, options.compiler_resolution_options);
	if (!move_to_worker) return [];

	const source = document.getText();
	let result;
	try {
		result = move_to_worker(source, uri.fsPath, document.offsetAt(params.range.start));
	} catch (error) {
		// Most often a file that does not parse while it is being edited.
		log('moveToWorker failed for', uri.fsPath, error);
		return [];
	}
	if (!result || typeof result.message !== 'string') return [];

	if (!Array.isArray(result.edits)) {
		if (!options.capabilities?.textDocument?.codeAction?.disabledSupport) return [];
		return [
			{
				title: MOVE_TO_WORKER_TITLE,
				kind: MOVE_TO_WORKER_KIND,
				disabled: { reason: result.message },
			},
		];
	}

	/** @type {TextEdit[]} */
	const edits = result.edits.map((edit) => ({
		range: { start: document.positionAt(edit.start), end: document.positionAt(edit.end) },
		newText: edit.text,
	}));
	return [
		{
			title: MOVE_TO_WORKER_TITLE,
			kind: MOVE_TO_WORKER_KIND,
			edit: document_edit(document_uri, document.version, edits, options.capabilities),
		},
	];
}

/**
 * The edits as a `WorkspaceEdit` on one document: versioned when the client
 * supports it, so an editor whose document changed since refuses them instead of
 * applying offsets of an older source.
 * @param {string} uri
 * @param {number} version
 * @param {TextEdit[]} edits
 * @param {ClientCapabilities | undefined} capabilities
 * @returns {WorkspaceEdit}
 */
function document_edit(uri, version, edits, capabilities) {
	if (capabilities?.workspace?.workspaceEdit?.documentChanges) {
		return { documentChanges: [{ textDocument: { uri, version }, edits }] };
	}
	return { changes: { [uri]: edits } };
}

/** @type {Map<string, Promise<Record<string, unknown> | undefined>>} */
const loaded_compilers = new Map();

/**
 * The `moveToWorker` of the `octane/compiler` a `.tsrx` file's project compiles
 * with: resolved from the package root of the compiler entry the server already
 * selected for the file (`octane/compiler/volar`, `get_compiler_dir_for_file`),
 * so it is the same Octane. Undefined for another compiler, and for an Octane
 * release that does not export it yet.
 * @param {string} file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {Promise<MoveToWorker | undefined>}
 */
export async function load_move_to_worker(file_name, options) {
	const package_dir = get_compiler_dir_for_file(file_name.replace(/\\/g, '/'), options);
	if (!package_dir) return undefined;
	const host = options?.configHost ?? NODE_CONFIG_HOST;
	if (read_package_manifest(host, package_dir)?.name !== 'octane') return undefined;
	const entry = resolve_package_subpath(package_dir, 'compiler', {
		host,
		conditions: IMPORT_CONDITIONS,
	});
	if (!entry) return undefined;

	let compiler = loaded_compilers.get(entry);
	if (!compiler) {
		compiler = import(pathToFileURL(entry).href).catch((error) => {
			logError('Unable to load', entry, error);
			return undefined;
		});
		loaded_compilers.set(entry, compiler);
	}
	const move_to_worker = (await compiler)?.moveToWorker;
	return typeof move_to_worker === 'function'
		? /** @type {MoveToWorker} */ (move_to_worker)
		: undefined;
}

/**
 * The `codeActionProvider` capability with the move's kind. Volar advertises the
 * kinds its service plugins name (TypeScript's on the classic backend), none for
 * plugins that name none (any kind), or no provider when no plugin offers code
 * actions, where this server still offers the move.
 * @param {ServerCapabilities['codeActionProvider']} provider
 * @returns {ServerCapabilities['codeActionProvider']}
 */
export function with_move_to_worker_capability(provider) {
	if (!provider) return { codeActionKinds: [MOVE_TO_WORKER_KIND] };
	if (provider === true || !provider.codeActionKinds) return provider;
	if (provider.codeActionKinds.includes(MOVE_TO_WORKER_KIND)) return provider;
	return { ...provider, codeActionKinds: [...provider.codeActionKinds, MOVE_TO_WORKER_KIND] };
}
