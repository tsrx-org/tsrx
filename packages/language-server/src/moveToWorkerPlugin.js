/**
 * @import { CodeAction, LanguageServicePlugin, LanguageServiceContext, TextEdit } from '@volar/language-server';
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CodeActionKind } from '@volar/language-server';
import { isCodeActionsEnabled } from '@volar/language-core';
import { TextDocument } from 'vscode-languageserver-textdocument';
import {
	get_compiler_entry_for_file,
	get_tsrx_compiler_name_for_file,
} from '@tsrx/typescript-plugin/src/language.js';
import { createLogging, get_compiler_resolution_options, getVirtualCode } from './utils.js';

const { log, logError } = createLogging('[TSRX Move To Worker Plugin]');

/** The action's kind: a refactor the author runs, never a quick fix or part of fix-all. */
export const MOVE_TO_WORKER_KIND = `${CodeActionKind.Refactor}.move`;
export const MOVE_TO_WORKER_TITLE = 'Move to module worker';

/**
 * What Octane's `moveToWorker` returns (`octane/compiler`).
 * @typedef {{ message: string, edits?: readonly { start: number, end: number, text: string }[] }} MoveToWorkerResult
 */

/** @typedef {(source: string, filename: string, offset: number) => MoveToWorkerResult | null | undefined} MoveToWorker */

/**
 * `moveToWorker` loads once per compiler entry, and a missing function or a failed
 * load is remembered as `null`. A changed install is picked up when the server
 * restarts, as for the rest of the compiler.
 * @type {Map<string, Promise<MoveToWorker | null>>}
 */
const move_to_worker_by_entry = new Map();

/**
 * Octane exposes the action from `octane/compiler`, a sibling of the
 * `octane/compiler/volar` entry the server resolves for the file, so the
 * module is loaded from the directory of that entry. Other compilers have no
 * such entry and offer nothing.
 * @param {string} file_name
 * @param {import('@tsrx/typescript-plugin/src/consumer-compiler.js').CompilerResolutionOptions | undefined} options
 * @returns {string | undefined}
 */
function resolve_octane_compiler_entry(file_name, options) {
	const volar_entry = get_compiler_entry_for_file(file_name, options);
	if (!volar_entry || path.basename(volar_entry) !== 'volar.js') {
		return undefined;
	}
	if (get_tsrx_compiler_name_for_file(file_name, options) !== 'octane') {
		return undefined;
	}
	const entry = path.join(path.dirname(volar_entry), 'index.js');
	return fs.existsSync(entry) ? entry : undefined;
}

/**
 * @param {string} entry
 * @returns {Promise<MoveToWorker | null>}
 */
function load_move_to_worker(entry) {
	let loaded = move_to_worker_by_entry.get(entry);
	if (!loaded) {
		loaded = import(pathToFileURL(entry).href).then(
			(compiler) => {
				const move_to_worker = compiler.moveToWorker ?? compiler.default?.moveToWorker;
				// Older Octane releases have no `moveToWorker`: offer nothing.
				return typeof move_to_worker === 'function' ? move_to_worker : null;
			},
			(error) => {
				logError('Unable to load the Octane compiler for the move to worker action:', error);
				return null;
			},
		);
		move_to_worker_by_entry.set(entry, loaded);
	}
	return loaded;
}

/** Forget loaded compilers; the tests load a fresh stub per fixture. */
export function _reset_move_to_worker_for_test() {
	move_to_worker_by_entry.clear();
}

/**
 * Whether the request asks for refactors: an `only` filter must name `refactor`,
 * `refactor.move` or a parent of it. A quick fix or fix-all request never matches.
 * @param {readonly string[] | undefined} only
 */
function kind_requested(only) {
	if (!only || only.length === 0) {
		return true;
	}
	return only.some(
		(kind) => kind === MOVE_TO_WORKER_KIND || MOVE_TO_WORKER_KIND.startsWith(`${kind}.`),
	);
}

/**
 * The edits as LSP text edits on the authored source, or undefined when they
 * are malformed: they apply together or not at all.
 * @param {TextDocument} source_document
 * @param {unknown} edits
 * @returns {TextEdit[] | undefined}
 */
function to_text_edits(source_document, edits) {
	if (!Array.isArray(edits) || edits.length === 0) {
		return undefined;
	}
	const length = source_document.getText().length;
	const sorted = [];
	for (const edit of edits) {
		if (
			!edit ||
			!Number.isInteger(edit.start) ||
			!Number.isInteger(edit.end) ||
			typeof edit.text !== 'string' ||
			edit.start < 0 ||
			edit.end < edit.start ||
			edit.end > length
		) {
			return undefined;
		}
		sorted.push(edit);
	}
	sorted.sort((a, b) => a.start - b.start || a.end - b.end);
	for (let index = 1; index < sorted.length; index += 1) {
		if (sorted[index].start < sorted[index - 1].end) {
			return undefined;
		}
	}
	return sorted.map((edit) => ({
		range: {
			start: source_document.positionAt(edit.start),
			end: source_document.positionAt(edit.end),
		},
		newText: edit.text,
	}));
}

/**
 * Offer Octane's "Move to module worker" refactor at the cursor of a `.tsrx`
 * file. The compiler decides: edits make an action that applies them as one
 * workspace edit, a verdict without edits makes a disabled action whose reason is
 * the verdict, and `null` (or a compiler without `moveToWorker`) offers nothing.
 * @returns {LanguageServicePlugin}
 */
export function createMoveToWorkerPlugin() {
	return {
		name: 'tsrx-move-to-worker',
		capabilities: {
			codeActionProvider: {
				codeActionKinds: [MOVE_TO_WORKER_KIND],
				resolveProvider: false,
			},
		},
		create(/** @type {LanguageServiceContext} */ context) {
			return {
				/**
				 * @param {TextDocument} document
				 * @param {import('@volar/language-server').Range} range
				 * @param {import('@volar/language-server').CodeActionContext} code_action_context
				 * @returns {Promise<CodeAction[] | undefined>}
				 */
				async provideCodeActions(document, range, code_action_context) {
					if (!kind_requested(code_action_context.only)) {
						return undefined;
					}
					const { virtualCode, sourceUri, sourceMap } = getVirtualCode(document, context);
					if (!virtualCode || virtualCode.languageId !== 'tsrx' || !sourceMap) {
						return undefined;
					}
					if (virtualCode.fatalErrors.length > 0 || virtualCode.isDotCompletionMode) {
						return undefined;
					}

					// The source the cursor is mapped against, kept for the whole request.
					const source = virtualCode.originalCode;

					// Volar maps the request to the generated code; the compiler wants the
					// offset in the authored source. Only the start of the range is mapped
					// back: where it has no mapping (such as the `@{` of a component), no
					// action is better than asking the compiler about a different region.
					// A generated offset can be both the end of one region and the start of
					// the next, and `toSourceLocation` lists the region that ends here first:
					// take only a mapping that contains the offset, not one that stops at it.
					const generated_offset = document.offsetAt(range.start);
					/** @type {number | undefined} */
					let source_offset;
					for (const [mapped, mapping] of sourceMap.toSourceLocation(generated_offset, (data) =>
						isCodeActionsEnabled(data),
					)) {
						const contains = mapping.generatedOffsets.some(
							(start, index) =>
								generated_offset >= start &&
								generated_offset <
									start + (mapping.generatedLengths?.[index] ?? mapping.lengths[index]),
						);
						if (contains) {
							source_offset = mapped;
							break;
						}
					}
					if (source_offset === undefined) {
						return undefined;
					}

					// Compiler resolution walks `/`-separated paths, as virtual-code creation does.
					const file_name = sourceUri.fsPath.replace(/\\/g, '/');
					const entry = resolve_octane_compiler_entry(
						file_name,
						get_compiler_resolution_options(context),
					);
					if (!entry) {
						return undefined;
					}
					const move_to_worker = await load_move_to_worker(entry);
					if (!move_to_worker) {
						return undefined;
					}
					// The edits are offsets into the text the cursor was mapped against and
					// carry no document version: when the document changed while the
					// compiler loaded, they would land on other code.
					// `scripts.get` brings a lazily updated source script up to date.
					const current = context.language.scripts.get(sourceUri)?.snapshot;
					if (
						!current ||
						current.getText(0, current.getLength()) !== source ||
						virtualCode.originalCode !== source
					) {
						return undefined;
					}

					/** @type {MoveToWorkerResult | null | undefined} */
					let result;
					try {
						result = move_to_worker(source, file_name, source_offset);
					} catch (error) {
						logError('moveToWorker threw for:', file_name, error);
						return undefined;
					}
					if (!result || typeof result.message !== 'string') {
						return undefined;
					}

					if (result.edits === undefined) {
						// A verdict only. Without the client's `disabledSupport` a
						// disabled action would show as a live one that does nothing.
						const client = context.env.clientCapabilities;
						if (client && !client.textDocument?.codeAction?.disabledSupport) {
							log('Client lacks disabledSupport; dropping the verdict for:', file_name);
							return undefined;
						}
						return [
							{
								title: MOVE_TO_WORKER_TITLE,
								kind: MOVE_TO_WORKER_KIND,
								disabled: { reason: result.message },
							},
						];
					}

					const source_document = TextDocument.create(sourceUri.toString(), 'tsrx', 0, source);
					const text_edits = to_text_edits(source_document, result.edits);
					if (!text_edits) {
						logError('moveToWorker returned malformed edits for:', file_name);
						return undefined;
					}
					return [
						{
							title: MOVE_TO_WORKER_TITLE,
							kind: MOVE_TO_WORKER_KIND,
							edit: { changes: { [sourceUri.toString()]: text_edits } },
						},
					];
				},
			};
		},
	};
}
