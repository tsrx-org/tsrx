/**
 * Directories that installs, dev servers and builds write, such as Vite's
 * `node_modules/.vite/deps`. The same list as `GENERATED_DIRECTORY_NAMES` in
 * `@tsrx/language-server`'s `workspaceState.js`, which ignores these events.
 */
const GENERATED_DIRECTORY_NAMES = new Set([
	'node_modules',
	'.next',
	'.nuxt',
	'.output',
	'.svelte-kit',
	'.turbo',
	'.vercel',
]);

/** Files that package managers write in `node_modules` at the end of every install. */
const INSTALL_MARKER_FILE_NAMES = new Set([
	'.modules.yaml',
	'.package-lock.json',
	'.yarn-state.yml',
	'.yarn-integrity',
]);

/**
 * Whether the TSRX language server needs a file event, from the file's path relative
 * to its workspace folder. VS Code's default `files.watcherExclude` watches
 * `node_modules` and build output, so the server's watcher for JSON files sees every
 * package.json a dev server writes there. The server ignores the events in generated
 * directories except the ones kept here: a TypeScript config (a project can extend
 * one, such as `.nuxt/tsconfig.json`), and a file that shows an install finished (an
 * install marker, or the manifest of a package installed directly in a
 * `node_modules` folder that is not inside build output).
 * @param {string} relative_path
 * @returns {boolean}
 */
export function is_needed_file_event(relative_path) {
	const segments = relative_path.split(/[\\/]/);
	if (!segments.some((segment) => GENERATED_DIRECTORY_NAMES.has(segment))) return true;
	const base_name = segments[segments.length - 1].toLowerCase();
	if (
		base_name.endsWith('.json') &&
		(base_name.includes('tsconfig') || base_name.includes('jsconfig'))
	) {
		return true;
	}
	const index = segments.indexOf('node_modules');
	if (
		index === -1 ||
		segments.includes('node_modules', index + 1) ||
		// A `node_modules` in build output is a copy a build writes, not an install.
		segments.slice(0, index).some((segment) => GENERATED_DIRECTORY_NAMES.has(segment))
	) {
		return false;
	}
	const rest = segments.slice(index + 1);
	if (rest.length === 1) return INSTALL_MARKER_FILE_NAMES.has(rest[0]);
	const name = rest.slice(0, rest[0].startsWith('@') ? 2 : 1);
	return (
		rest.length === name.length + 1 &&
		rest[rest.length - 1] === 'package.json' &&
		name.every((segment) => !segment.startsWith('.'))
	);
}

/** @typedef {import('vscode-languageclient/node').FileEvent} FileEvent */
/** @typedef {(event: FileEvent, next: (event: FileEvent) => Promise<void>) => Promise<void>} FileEventMiddleware */

// The LSP's `FileChangeType`.
const CREATED = 1;
const CHANGED = 2;
const DELETED = 3;

/**
 * What a file's pending event and a later one amount to, as VS Code's own watcher
 * coalesces them: created then deleted is nothing, deleted then created is a change,
 * and created then changed is still created.
 * @param {FileEvent['type']} earlier
 * @param {FileEvent['type']} later
 * @returns {FileEvent['type'] | undefined}
 */
function coalesce(earlier, later) {
	if (earlier === CREATED) return later === DELETED ? undefined : CREATED;
	if (earlier === DELETED && later === CREATED) return CHANGED;
	return later;
}

/**
 * Hold file events in the extension and pass them on as one batch `delay` ms after
 * the first, one per file. vscode-languageclient queues every event and sends the
 * queue only once none has arrived for 250 ms, with no maximum wait, so a steady
 * stream from dev servers and watch builds grew that queue in the extension host
 * until VS Code killed the window (#1084). Batched, the client sees a quiet 250 ms
 * after each batch and sends it, and the extension host holds at most one event per
 * changed file. A batch that comes due after the client stopped is dropped, as the
 * client drops its own queue.
 * @param {() => boolean} running Whether the client has not stopped.
 * @param {number} delay More than the client's 250 ms.
 * @returns {FileEventMiddleware}
 */
function batch_file_events(running, delay) {
	/** @type {Map<string, FileEvent>} */
	let pending = new Map();
	/** @type {Promise<void> | undefined} */
	let batch;
	/** @type {(event: FileEvent) => Promise<void>} */
	let pass_on;
	return (event, next) => {
		pass_on = next;
		const earlier = pending.get(event.uri);
		const type = earlier ? coalesce(earlier.type, event.type) : event.type;
		if (type === undefined) pending.delete(event.uri);
		else pending.set(event.uri, { uri: event.uri, type });
		return (batch ??= new Promise((resolve) => setTimeout(resolve, delay)).then(async () => {
			const events = [...pending.values()];
			pending = new Map();
			batch = undefined;
			if (running()) await Promise.all(events.map((pending_event) => pass_on(pending_event)));
		}));
	};
}

/**
 * The `didChangeWatchedFile` middleware: forward only the file events the server
 * needs (`is_needed_file_event`), in batches (`batch_file_events`).
 * @param {(uri: string) => string} relative_path The path of a file URI relative to
 *   its workspace folder (`vscode.workspace.asRelativePath`), or the whole path when no
 *   workspace folder holds it.
 * @param {() => boolean} [running] Whether the client has not stopped.
 * @param {number} [delay]
 * @returns {FileEventMiddleware}
 */
export function forward_needed_file_events(relative_path, running = () => true, delay = 500) {
	const batch = batch_file_events(running, delay);
	return (event, next) =>
		is_needed_file_event(relative_path(event.uri)) ? batch(event, next) : Promise.resolve();
}
