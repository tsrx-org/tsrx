/**
 * The editor setups `run.js` checks, one isolated VS Code instance each.
 *
 * `expect` names what serves the fixture's `.tsrx` file:
 * - `typescript-7`: the TypeScript 7 extension (`tsc --lsp`) through
 *   `@tsrx/content-mapper` (diagnostic source `ts`).
 * - `vscode-typescript`: VS Code's own TypeScript (the tsserver it bundles, 5.x
 *   or 6.x) through `@tsrx/typescript-plugin` (diagnostic source `ts-plugin`).
 * - `nothing`: no TypeScript features at all. Such a scenario records a gap
 *   and says why in `gap`.
 *
 * Unless `expect` is `nothing`, the runner also checks that `.ts` and `.tsrx`
 * files import each other (`main.ts` imports `App.tsrx`, which imports
 * `label.ts`). The fixture's tsconfig.json has no `plugins` entry. `result.tsserver`
 * lists the tsservers VS Code's own TypeScript started: their versions, and
 * whether they loaded `@tsrx/typescript-plugin`.
 *
 * `extensions` are installed into the instance's own extensions directory:
 * `tsrx` is the VSIX under test, `ts7` the marketplace TypeScript 7 extension
 * (`TypeScriptTeam.native-preview`, 1.1.0 or newer: its built-in compiler, 7.1.2 in
 * 1.1.0, runs the mapper), `ts7-1.0.2` its version 1.0.2 (built-in compiler 7.0.2,
 * which cannot), as a user who has not updated has it, and `ts7-nightly` its
 * TypeScript 7 Nightly companion (`TypeScriptTeam.vscode-typescript-nightly`, a 7.1
 * nightly compiler). `result.typescript7` has the installed TypeScript 7
 * extension's version and built-in compiler. `settings` are that instance's user
 * settings; `${project}` is the fixture copy's path. `projectTypeScript` links the
 * repository's TypeScript 7 (`ts_native`) into the fixture's `node_modules`, with
 * `'classic'` the TypeScript 5.9 or 6 that `@tsrx/typescript-plugin` develops
 * against, or with `'no-binary'` the TypeScript 7 manifest without its platform
 * package. `workspaceSettings` go in the fixture's `.vscode/settings.json`.
 *
 * `typescript` is what the TSRX extension's status item says serves the file
 * (`src/typescript-guidance.js`), and `notice` the ids of the notices it showed,
 * comma-separated (none when left out). `action` runs one of the notice's actions,
 * as clicking it would; `check` then reads `result.afterAction`. `command` runs a
 * command at the end, as the Command Palette would; `check` then reads
 * `result.afterCommand`. `packageChange` changes the project's package.json at the
 * end, as `pnpm install` would; `check` then reads `result.afterPackageChange`.
 * `serverCrash` stops the TSRX server process at the end, as a crash would; `check`
 * then reads `result.afterServerCrash`. `workspacePrompt` accepts the TypeScript 7
 * extension's prompt to use the project's TypeScript before the checks, as clicking
 * Use Workspace Version would; `check` then reads `result.workspacePrompt`.
 * `result.serverOutput` has the lines of the TSRX Language Server output.
 *
 * `closingTag` is the text the runner expects after it types `<b>` inside the
 * fixture's button, or the tag that `typedTag` names (`<$Foo>` for `$Foo`). On
 * TypeScript 7 the TSRX extension closes it (`tsrx.autoClosingTags.enabled`), even when
 * no compiler serves the file. A compiler with the content mapper closes it as well
 * (`js/ts.autoClosingTags.enabled`).
 *
 * @typedef {'typescript-7' | 'vscode-typescript' | 'nothing'} Server
 * @typedef {'vscode' | 'typescript-7' | 'typescript-7-unsupported' | 'typescript-7-missing'} Status
 * @typedef {{
 * 	name: string,
 * 	description: string,
 * 	extensions: Array<'tsrx' | 'ts7' | 'ts7-1.0.2' | 'ts7-nightly'>,
 * 	settings?: Record<string, unknown>,
 * 	projectTypeScript?: boolean | 'classic' | 'no-binary',
 * 	expect: Server,
 * 	typescript: Status,
 * 	notice?: string,
 * 	action?: string,
 * 	command?: string,
 * 	packageChange?: boolean,
 * 	serverCrash?: boolean,
 * 	workspacePrompt?: boolean,
 * 	workspaceSettings?: Record<string, unknown>,
 * 	gap?: string,
 * 	closingTag?: string,
 * 	typedTag?: string,
 * 	check?: (result: Record<string, any>) => string | undefined,
 * }} Scenario
 */

/**
 * @param {Record<string, any>} result
 * @param {string} version
 */
function status_version(result, version) {
	return result.typescriptStatus?.version === version
		? undefined
		: `expected the status to name TypeScript ${version}, got ${result.typescriptStatus?.version}`;
}

/**
 * Whether the TypeScript 7 server runs the extension's built-in compiler or the
 * project's, by the `package.json` it reports: they can share a version.
 * @param {{ packageJson?: string } | undefined} running
 * @param {'bundled' | 'project'} from
 */
function runs(running, from) {
	const actual = running?.packageJson
		? /[\\/]typescriptteam\.native-preview-/i.test(running.packageJson)
			? 'bundled'
			: 'project'
		: undefined;
	return actual === from
		? undefined
		: `expected the TypeScript 7 server to run the ${from === 'bundled' ? "extension's built-in" : "project's"} compiler, got ${JSON.stringify(running)}`;
}

/**
 * The status names the TypeScript 7 extension's built-in compiler, and the server runs it.
 * @param {Record<string, any>} result
 */
function bundled_status(result) {
	const bundled = result.typescript7?.bundled;
	return typeof bundled === 'string'
		? (status_version(result, bundled) ?? runs(result.typescript7.running, 'bundled'))
		: `expected the TypeScript 7 extension to name its built-in compiler, got ${JSON.stringify(result.typescript7)}`;
}

/**
 * The status names the project's TypeScript, and the server runs it.
 * @param {Record<string, any> | undefined} status
 * @param {{ packageJson?: string } | undefined} running
 */
function project_status(status, running) {
	return status?.version !== status?.project?.version
		? `expected the status to name the project's TypeScript ${status?.project?.version}, got ${JSON.stringify(status)}`
		: runs(running, 'project');
}

/**
 * @param {Record<string, any>} result
 * @param {string} version
 */
function tsserver_version(result, version) {
	const versions = (result.tsserver ?? []).map(
		(/** @type {{ version: string }} */ log) => log.version,
	);
	return versions.length > 0 && versions.every((logged) => logged === version)
		? undefined
		: `expected VS Code's TypeScript to run tsserver ${version}, got ${JSON.stringify(versions)}`;
}

/**
 * @param {Record<string, any>} result
 * @param {string[]} actions
 */
function notice_actions(result, actions) {
	const shown = result.notices?.[0]?.actions;
	return JSON.stringify(shown) === JSON.stringify(actions)
		? undefined
		: `expected the notice to offer ${JSON.stringify(actions)}, got ${JSON.stringify(shown)}`;
}

/**
 * TypeScript 7 on, and the project's compiler named in the user settings, which the
 * TypeScript 7 extension uses without asking. TSRX's Use Project TypeScript writes this.
 */
const USER_TSDK = {
	'js/ts.experimental.useTsgo': true,
	'js/ts.tsdk.path': 'node_modules/typescript',
};

/**
 * The TSRX Language Server output shows both servers starting, the first one and the
 * restarted one. A restarted server used to start without `TSRX_DEBUG` and write
 * nothing (#997).
 * @param {Record<string, any>} result
 */
function both_servers_logged(result) {
	const starts = (result.serverOutput ?? []).filter((/** @type {string} */ line) =>
		line.includes('Initializing TSRX language server'),
	).length;
	return starts === 2 ? undefined : `expected the output to show 2 servers starting, got ${starts}`;
}

/**
 * After `TSRX: Restart Language Server`, TypeScript answers again, the TSRX server
 * lists the document symbols, and the output shows both servers starting.
 * @param {Record<string, any>} result
 */
function restarted(result) {
	const after = result.afterCommand ?? {};
	return after.error
		? `the restart failed: ${after.error}`
		: !/number/.test(after.hover ?? '')
			? `expected TypeScript to answer after the restart, got the hover ${JSON.stringify(after.hover)}`
			: after.symbols > 0
				? both_servers_logged(result)
				: 'expected document symbols after the restart';
}

/**
 * After a package.json change, the TSRX server asks for a restart, the extension
 * restarts it, the new server lists the document symbols, and the output shows both
 * servers starting. The server must not exit
 * by itself: the language client then takes it for a crash ("Connection to server got
 * closed"), and what it sends meanwhile fails, which VS Code showed as "Client TSRX
 * Language Server: connection to server is erroring. Cannot call write after a stream
 * was destroyed".
 * @param {Record<string, any>} result
 */
function restarted_after_package_change(result) {
	/** @type {string[]} */
	const output = result.serverOutput ?? [];
	const unexpected = output.filter((line) =>
		/connection to server is erroring|Connection to server got closed/.test(line),
	);
	const asked = output.findIndex((line) =>
		line.includes('Asking the client to restart the server'),
	);
	// vscode-languageclient 10 says "exited successfully", 9 "exited with code 0".
	const stopped = output
		.slice(Math.max(asked, 0))
		.some((line) => /Server process exited (successfully|with code 0)/.test(line));
	return unexpected.length > 0
		? `expected the extension to restart the server, but the output says ${JSON.stringify(unexpected)}`
		: asked < 0
			? 'expected the server to ask for a restart after the package.json change'
			: !stopped
				? 'expected the server to stop after it asked for the restart'
				: result.afterPackageChange?.symbols > 0
					? both_servers_logged(result)
					: 'expected document symbols from the new server';
}

/**
 * After the TSRX server process dies, the language client starts it again: the output
 * says so, the new server lists the document symbols, and the output shows both servers
 * starting. vscode-languageclient 9 also wrote a line that said only `true` (#998).
 * @param {Record<string, any>} result
 */
function restarted_after_crash(result) {
	/** @type {string[]} */
	const output = result.serverOutput ?? [];
	const after = result.afterServerCrash ?? {};
	return after.killed !== 1
		? `expected to stop 1 TSRX server process, stopped ${after.killed}`
		: !output.some((line) => line.includes('Connection to server got closed. Server will restart.'))
			? 'expected the client to start the server again after the crash'
			: output.some((line) => line.trim() === 'true')
				? 'expected no line that says only "true" after the crash (#998)'
				: after.symbols > 0
					? both_servers_logged(result)
					: 'expected document symbols from the new server';
}

/** @type {Scenario[]} */
export const SCENARIOS = [
	{
		name: 'ts7-user-tsdk',
		description:
			'TypeScript 7 extension, useTsgo and js/ts.tsdk.path = node_modules/typescript in the user settings, project has TypeScript 7.1',
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: (result) => project_status(result.typescriptStatus, result.typescript7?.running),
	},
	{
		name: 'ts7-user-tsdk-dollar-tag',
		description:
			'ts7-user-tsdk, typing `<$Foo>`: a closing tag sent as a snippet needs its `$` escaped, or `$Foo` is a variable (#1018)',
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		typedTag: '$Foo',
		closingTag: '<$Foo></$Foo>',
	},
	{
		name: 'ts7-user-tsdk-tsrx-closing-off',
		description: "ts7-user-tsdk, TSRX's closing tags off: TypeScript 7 closes the tag by itself",
		extensions: ['tsrx', 'ts7'],
		settings: { ...USER_TSDK, 'tsrx.autoClosingTags.enabled': false },
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
	},
	{
		name: 'ts7-user-tsdk-typescript-closing-off',
		description: "ts7-user-tsdk, TypeScript's closing tags off: TSRX closes the tag by itself",
		extensions: ['tsrx', 'ts7'],
		settings: { ...USER_TSDK, 'js/ts.autoClosingTags.enabled': false },
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
	},
	{
		name: 'ts7-user-tsdk-closing-off',
		description: 'ts7-user-tsdk, both closing tags off: nothing closes the tag',
		extensions: ['tsrx', 'ts7'],
		settings: {
			...USER_TSDK,
			'tsrx.autoClosingTags.enabled': false,
			'js/ts.autoClosingTags.enabled': false,
		},
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b>',
	},
	{
		name: 'ts7-user-tsdk-restart',
		description: 'ts7-user-tsdk, then TSRX: Restart Language Server',
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		command: 'tsrx.restartServer',
		closingTag: '<b></b>',
		check: restarted,
	},
	{
		name: 'ts7-user-tsdk-no-project-typescript',
		description:
			'ts7-user-tsdk in a project without typescript: the setting names nothing, the built-in compiler serves',
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: bundled_status,
	},
	{
		name: 'ts7-user-tsdk-classic-project',
		description:
			'ts7-user-tsdk in a project on TypeScript 5.9: the setting is skipped, the built-in compiler serves',
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: 'classic',
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: bundled_status,
	},
	{
		name: 'ts7-bundled',
		description:
			"TypeScript 7 extension on without js/ts.tsdk.path, project has TypeScript 7.1: the built-in compiler serves while the extension's prompt to use the project's waits",
		extensions: ['tsrx', 'ts7'],
		settings: { 'js/ts.experimental.useTsgo': true },
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: bundled_status,
	},
	{
		name: 'ts7-workspace-prompt',
		description:
			"ts7-bundled, and the user accepts the extension's prompt to use the project's TypeScript",
		extensions: ['tsrx', 'ts7'],
		settings: { 'js/ts.experimental.useTsgo': true },
		projectTypeScript: true,
		workspacePrompt: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: (result) =>
			result.workspacePrompt?.workspace !== 'node_modules/typescript' ||
			result.workspacePrompt?.user !== undefined
				? `expected the prompt to write js/ts.tsdk.path node_modules/typescript to the workspace settings only, got ${JSON.stringify(result.workspacePrompt)}`
				: project_status(result.typescriptStatus, result.typescript7?.running),
	},
	{
		name: 'ts7-user-tsdk-prompt',
		description:
			"ts7-user-tsdk: a user setting does not answer the extension's prompt, which still comes and adds the workspace setting",
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: true,
		workspacePrompt: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: (result) =>
			result.workspacePrompt?.workspace === 'node_modules/typescript' &&
			result.workspacePrompt?.user === 'node_modules/typescript'
				? undefined
				: `expected the prompt to add js/ts.tsdk.path to the workspace settings beside the user setting, got ${JSON.stringify(result.workspacePrompt)}`,
	},
	{
		name: 'ts7-user-tsdk-no-platform-binary',
		description:
			"ts7-user-tsdk, the project's TypeScript lacks its platform package: the extension skips it, and the built-in compiler serves",
		extensions: ['tsrx', 'ts7'],
		settings: USER_TSDK,
		projectTypeScript: 'no-binary',
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: bundled_status,
	},
	{
		name: 'ts7-workspace-tsdk-not-allowed',
		description:
			'js/ts.tsdk.path in the workspace settings, not allowed yet: the built-in compiler serves',
		extensions: ['tsrx', 'ts7'],
		settings: { 'js/ts.experimental.useTsgo': true },
		workspaceSettings: { 'js/ts.tsdk.path': 'node_modules/typescript' },
		projectTypeScript: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: bundled_status,
	},
	{
		name: 'ts7-workspace-tsdk-allowed',
		description:
			"js/ts.tsdk.path in the workspace settings, and the user accepts the extension's Allow prompt",
		extensions: ['tsrx', 'ts7'],
		settings: { 'js/ts.experimental.useTsgo': true },
		workspaceSettings: { 'js/ts.tsdk.path': 'node_modules/typescript' },
		projectTypeScript: true,
		workspacePrompt: true,
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: (result) => project_status(result.typescriptStatus, result.typescript7?.running),
	},
	{
		name: 'ts7-first-run',
		description:
			"The README's setup: TypeScript 7 extension installed, no settings: its first start turns itself on, and its built-in compiler serves",
		extensions: ['tsrx', 'ts7'],
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
		check: (result) =>
			result.useTsgoAtEnd?.user !== true
				? 'expected the TypeScript 7 extension to turn `js/ts.experimental.useTsgo` on in the user settings'
				: bundled_status(result),
	},
	{
		name: 'ts7-1.0.2-first-run',
		description:
			'TypeScript 7 extension 1.0.2, not updated, no settings: its built-in 7.0.2 serves, and TSRX says to update it',
		extensions: ['tsrx', 'ts7-1.0.2'],
		expect: 'nothing',
		typescript: 'typescript-7-unsupported',
		notice: 'typescript-7-unsupported',
		closingTag: '<b></b>',
		gap: "The TypeScript 7 extension's built-in compiler before 1.1.0, 7.0.2, has no content-mapper protocol. TSRX's notice says to update the extension.",
		check: (result) =>
			result.useTsgoAtEnd?.user !== true
				? 'expected the TypeScript 7 extension to turn `js/ts.experimental.useTsgo` on in the user settings'
				: (status_version(result, '7.0.2') ??
					notice_actions(result, ['Learn More', 'Turn Off TypeScript 7']) ??
					(/update the TypeScript 7 extension/.test(result.notices?.[0]?.message ?? '')
						? undefined
						: `expected the notice to say to update the TypeScript 7 extension, got ${JSON.stringify(result.notices?.[0]?.message)}`)),
	},
	{
		name: 'ts7-1.0.2-bundled',
		description:
			'TypeScript 7 extension 1.0.2 on without js/ts.tsdk.path, project has TypeScript 7.1: its built-in 7.0.2 serves until the user accepts its prompt',
		extensions: ['tsrx', 'ts7-1.0.2'],
		settings: { 'js/ts.experimental.useTsgo': true },
		projectTypeScript: true,
		expect: 'nothing',
		typescript: 'typescript-7-unsupported',
		notice: 'typescript-7-unsupported',
		closingTag: '<b></b>',
		gap: "Same as ts7-1.0.2-first-run. The TSRX notice offers to use the project's TypeScript, as the extension's own prompt does.",
		check: (result) =>
			status_version(result, '7.0.2') ??
			notice_actions(result, ['Use Project TypeScript', 'Turn Off TypeScript 7']),
	},
	{
		name: 'ts7-1.0.2-use-project-typescript',
		description:
			"ts7-1.0.2-bundled, then the notice's Use Project TypeScript: TSRX writes js/ts.tsdk.path and restarts TypeScript 7",
		extensions: ['tsrx', 'ts7-1.0.2'],
		settings: { 'js/ts.experimental.useTsgo': true },
		projectTypeScript: true,
		expect: 'nothing',
		typescript: 'typescript-7-unsupported',
		notice: 'typescript-7-unsupported',
		action: 'use-project-typescript',
		closingTag: '<b></b>',
		check: (result) =>
			result.afterAction?.tsdkPath !== 'node_modules/typescript'
				? `expected js/ts.tsdk.path node_modules/typescript in the user settings, got ${JSON.stringify(result.afterAction?.tsdkPath)}`
				: !/number/.test(result.afterAction?.hover ?? '')
					? `expected TypeScript 7 to serve the file afterwards, got the hover ${JSON.stringify(result.afterAction?.hover)}`
					: project_status(result.afterAction?.typescriptStatus, result.afterAction?.running),
	},
	{
		name: 'ts7-1.0.2-turn-off',
		description: "ts7-1.0.2-bundled, then the notice's Turn Off TypeScript 7",
		extensions: ['tsrx', 'ts7-1.0.2'],
		settings: { 'js/ts.experimental.useTsgo': true },
		projectTypeScript: true,
		expect: 'nothing',
		typescript: 'typescript-7-unsupported',
		notice: 'typescript-7-unsupported',
		action: 'turn-off-typescript-7',
		closingTag: '<b></b>',
		check: (result) =>
			result.afterAction?.useTsgo?.user !== false
				? `expected js/ts.experimental.useTsgo to be false, got ${JSON.stringify(result.afterAction?.useTsgo)}`
				: result.afterAction?.typescriptStatus?.kind !== 'vscode'
					? `expected the status vscode afterwards, got ${result.afterAction?.typescriptStatus?.kind}`
					: /number/.test(result.afterAction?.hover ?? '')
						? undefined
						: `expected VS Code's TypeScript to serve the file afterwards, got the hover ${JSON.stringify(result.afterAction?.hover)}`,
	},
	{
		name: 'ts7-1.0.2-workspace-tsdk-not-allowed',
		description:
			'TypeScript 7 extension 1.0.2, js/ts.tsdk.path in the workspace settings, not allowed yet: its built-in 7.0.2 serves, and TSRX sends the user to its version picker',
		extensions: ['tsrx', 'ts7-1.0.2'],
		settings: { 'js/ts.experimental.useTsgo': true },
		workspaceSettings: { 'js/ts.tsdk.path': 'node_modules/typescript' },
		projectTypeScript: true,
		expect: 'nothing',
		typescript: 'typescript-7-unsupported',
		notice: 'typescript-7-unsupported',
		closingTag: '<b></b>',
		gap: 'Same as ts7-1.0.2-first-run.',
		check: (result) =>
			status_version(result, '7.0.2') ??
			notice_actions(result, ['Select TypeScript Version', 'Turn Off TypeScript 7']),
	},
	{
		name: 'ts7-nightly-extension',
		description:
			'TypeScript 7 extension on with the TypeScript 7 Nightly extension, which some users install: its compiler serves',
		extensions: ['tsrx', 'ts7', 'ts7-nightly'],
		settings: { 'js/ts.experimental.useTsgo': true },
		expect: 'typescript-7',
		typescript: 'typescript-7',
		closingTag: '<b></b>',
	},
	{
		name: 'ts7-nightly-only',
		description:
			"Only the TypeScript 7 Nightly extension, TypeScript 7 on: it has no server, and VS Code's own TypeScript stands down for it from VS Code 1.139",
		extensions: ['tsrx', 'ts7-nightly'],
		settings: { 'js/ts.experimental.useTsgo': true },
		expect: 'nothing',
		typescript: 'typescript-7-missing',
		notice: 'typescript-7-missing',
		closingTag: '<b></b>',
		gap: "The TypeScript 7 Nightly extension only ships a compiler for the TypeScript 7 extension. The TSRX extension's notice offers to install it or turn TypeScript 7 off. VS Code 1.138 and older keep their own TypeScript on, which the unit tests cover.",
	},
	{
		name: 'ts7-nightly-only-turn-off',
		description: "ts7-nightly-only, then the notice's Turn Off TypeScript 7",
		extensions: ['tsrx', 'ts7-nightly'],
		settings: { 'js/ts.experimental.useTsgo': true },
		expect: 'nothing',
		typescript: 'typescript-7-missing',
		notice: 'typescript-7-missing',
		action: 'turn-off-typescript-7',
		closingTag: '<b></b>',
		check: (result) =>
			result.afterAction?.useTsgo?.user !== false
				? `expected js/ts.experimental.useTsgo to be false, got ${JSON.stringify(result.afterAction?.useTsgo)}`
				: result.afterAction?.typescriptStatus?.kind !== 'vscode'
					? `expected the status vscode afterwards, got ${result.afterAction?.typescriptStatus?.kind}`
					: /number/.test(result.afterAction?.hover ?? '')
						? undefined
						: `expected VS Code's TypeScript to serve the file afterwards, got the hover ${JSON.stringify(result.afterAction?.hover)}`,
	},
	{
		name: 'ts7-off',
		description: 'TypeScript 7 extension installed but off (`useTsgo: false`)',
		extensions: ['tsrx', 'ts7'],
		settings: { 'js/ts.experimental.useTsgo': false },
		projectTypeScript: true,
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript',
		description: 'TSRX extension only',
		extensions: ['tsrx'],
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript-restart',
		description: 'TSRX extension only, then TSRX: Restart Language Server',
		extensions: ['tsrx'],
		expect: 'vscode-typescript',
		typescript: 'vscode',
		command: 'tsrx.restartServer',
		closingTag: '<b></b>',
		check: restarted,
	},
	{
		name: 'vscode-typescript-package-change',
		description:
			'TSRX extension only, then package.json changes: the TSRX server restarts without an error',
		extensions: ['tsrx'],
		expect: 'vscode-typescript',
		typescript: 'vscode',
		packageChange: true,
		closingTag: '<b></b>',
		check: restarted_after_package_change,
	},
	{
		name: 'vscode-typescript-server-crash',
		description:
			'TSRX extension only, then the TSRX server process dies: the client starts it again',
		extensions: ['tsrx'],
		expect: 'vscode-typescript',
		typescript: 'vscode',
		serverCrash: true,
		closingTag: '<b></b>',
		check: restarted_after_crash,
	},
	{
		name: 'vscode-typescript-tsrx-closing-off',
		description:
			"TSRX extension only, TSRX's own closing tags off: VS Code's TypeScript closes the tag through the tsserver plugin",
		extensions: ['tsrx'],
		settings: { 'tsrx.autoClosingTags.enabled': false },
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript-closing-off',
		description:
			"TSRX extension only, VS Code's TypeScript closing tags off: TSRX closes tags only for TypeScript 7, so nothing closes it",
		extensions: ['tsrx'],
		settings: { 'js/ts.autoClosingTags.enabled': false },
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b>',
	},
	{
		name: 'vscode-typescript-project-ts7',
		description:
			'TSRX extension only, project has TypeScript 7.1: VS Code cannot run it, so its bundled TypeScript serves',
		extensions: ['tsrx'],
		projectTypeScript: true,
		expect: 'vscode-typescript',
		typescript: 'vscode',
		notice: 'install-typescript-7',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript-tsdk-ts7-project',
		description:
			"TSRX extension only, js/ts.tsdk.path = node_modules/typescript, project has TypeScript 7.1: VS Code's own TypeScript still serves",
		extensions: ['tsrx'],
		settings: { 'js/ts.tsdk.path': 'node_modules/typescript' },
		projectTypeScript: true,
		expect: 'vscode-typescript',
		typescript: 'vscode',
		notice: 'install-typescript-7',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript-tsdk-classic-project',
		description:
			"TSRX extension only, js/ts.tsdk.path = node_modules/typescript, project has TypeScript 5.9: VS Code's own TypeScript still serves",
		extensions: ['tsrx'],
		settings: { 'js/ts.tsdk.path': 'node_modules/typescript' },
		projectTypeScript: 'classic',
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b></b>',
	},
	{
		name: 'vscode-typescript-classic-project',
		description:
			"TSRX extension only, js/ts.tsdk.path = node_modules/typescript/lib, project has TypeScript 5.9: the project's tsserver serves",
		extensions: ['tsrx'],
		settings: { 'js/ts.tsdk.path': 'node_modules/typescript/lib' },
		projectTypeScript: 'classic',
		expect: 'vscode-typescript',
		typescript: 'vscode',
		closingTag: '<b></b>',
		check: (result) => tsserver_version(result, '5.9.3'),
	},
];
