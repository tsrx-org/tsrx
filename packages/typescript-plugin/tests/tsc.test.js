import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { TSRX_ERRORS } from '@tsrx/core/diagnostics';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const cli_path = fileURLToPath(new URL('../src/tsc.js', import.meta.url));
const cli_require = createRequire(cli_path);
const tsc_path = cli_require.resolve('typescript/lib/tsc.js');
const preact_dir = fileURLToPath(new URL('../../tsrx-preact/', import.meta.url));
const preact_require = createRequire(path.join(preact_dir, 'package.json'));

/** @type {string} */
let workspace;

beforeEach(() => {
	workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'tsrx-tsc-'));
	fs.mkdirSync(path.join(workspace, 'node_modules', '@tsrx'), { recursive: true });
	fs.symlinkSync(preact_dir, path.join(workspace, 'node_modules', '@tsrx', 'preact'), 'junction');
	fs.symlinkSync(
		path.dirname(preact_require.resolve('preact/package.json')),
		path.join(workspace, 'node_modules', 'preact'),
		'junction',
	);
	fs.writeFileSync(path.join(workspace, 'package.json'), '{"type":"module"}');
	fs.writeFileSync(
		path.join(workspace, 'tsconfig.json'),
		JSON.stringify({
			tsrx: { compiler: '@tsrx/preact' },
			compilerOptions: {
				module: 'ESNext',
				moduleResolution: 'Bundler',
				jsx: 'react-jsx',
				jsxImportSource: 'preact',
				allowImportingTsExtensions: true,
				target: 'ES2022',
				strict: true,
				skipLibCheck: true,
				types: [],
			},
			include: ['main.ts'],
		}),
	);
	fs.writeFileSync(
		path.join(workspace, 'main.ts'),
		"import MainLayout from './layout.tsrx';\nMainLayout({ title: 'Hello' });\n",
	);
	fs.writeFileSync(
		path.join(workspace, 'layout.tsrx'),
		'export default function MainLayout({ title }: { title: string }) @{\n\t<div>{title}</div>\n}\n',
	);
});

afterEach(() => {
	fs.rmSync(workspace, { recursive: true, force: true });
});

/** @param {string} loader @param {string[]} [args] */
function run_cli(loader, args = ['--noEmit', '-p', 'tsconfig.json']) {
	const runner_path = path.join(workspace, 'runner.cjs');
	fs.writeFileSync(
		runner_path,
		`
const assert = require('node:assert/strict');
const fs = require('node:fs');
const node_module = require('node:module');
const original_read = fs.readFileSync;
const register = node_module.registerHooks;
if (${JSON.stringify(loader)} === 'bypass') {
	// Model Deno's loader by reading tsc without consulting Volar's fs patch.
	register({
		load(url, context, nextLoad) {
			if (url === ${JSON.stringify(pathToFileURL(tsc_path).href)}) {
				return {
					format: 'commonjs',
					source: original_read(${JSON.stringify(tsc_path)}, 'utf8'),
					shortCircuit: true,
				};
			}
			return nextLoad(url, context);
		},
	});
}
let active_hooks = 0;
node_module.registerHooks = ${JSON.stringify(loader)} === 'legacy' ? undefined : (options) => {
	const hook = register(options);
	const deregister = hook.deregister.bind(hook);
	let active = true;
	active_hooks++;
	return {
		deregister() {
			if (active) active_hooks--;
			active = false;
			deregister();
		},
	};
};
const exit = {};
process.exit = (code) => {
	process.exitCode = code;
	throw exit;
};
try {
	require(${JSON.stringify(cli_path)});
} catch (error) {
	if (error !== exit) throw error;
} finally {
	assert.equal(active_hooks, 0, 'the CLI must deregister its load hook');
	assert.equal(fs.readFileSync, original_read, 'Volar must restore the fs reader');
}
`,
	);
	const result = spawnSync(process.execPath, [runner_path, ...args, '--pretty', 'false'], {
		cwd: workspace,
		encoding: 'utf8',
		timeout: 30_000,
	});
	expect(result.error).toBeUndefined();
	expect(result.signal).toBeNull();
	return { status: result.status, output: result.stdout + result.stderr, stdout: result.stdout };
}

describe.each(['native', 'bypass', 'legacy'])('tsrx-tsc with the %s loader', (loader) => {
	it('resolves .tsrx imports from TypeScript and checks template syntax', () => {
		const result = run_cli(loader);
		expect(result.output).toBe('');
		expect(result.status).toBe(0);
	});

	it('reports type errors in .tsrx files and their TypeScript consumers', () => {
		fs.appendFileSync(path.join(workspace, 'main.ts'), 'MainLayout({ title: 123 });\n');
		fs.appendFileSync(path.join(workspace, 'layout.tsrx'), 'export const count: number = "bad";\n');
		const result = run_cli(loader);
		expect(result.status).toBe(2);
		expect(result.output).toContain('main.ts(3,14): error TS2322');
		expect(result.output).toContain('layout.tsrx(4,14): error TS2322');
		expect(result.output).not.toContain('TS2307');
	});

	// Two CLI runs, ESM then CommonJS.
	it(
		'takes the module format of .tsrx files from package.json under NodeNext (#163)',
		{
			timeout: 60_000,
		},
		() => {
			const config_path = path.join(workspace, 'tsconfig.json');
			const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
			config.compilerOptions.module = 'NodeNext';
			config.compilerOptions.moduleResolution = 'NodeNext';
			config.include = ['main.ts', 'meta.tsrx'];
			fs.writeFileSync(config_path, JSON.stringify(config));
			fs.appendFileSync(path.join(workspace, 'layout.tsrx'), 'console.log(import.meta.url);\n');
			// No import, so TypeScript resolves nothing for it.
			fs.writeFileSync(path.join(workspace, 'meta.tsrx'), 'export const url = import.meta.url;\n');

			// `"type": "module"`: ESM, as a `.ts` file there.
			const esm = run_cli(loader);
			expect(esm.output).toBe('');
			expect(esm.status).toBe(0);

			fs.writeFileSync(path.join(workspace, 'package.json'), '{"type":"commonjs"}');
			const cjs = run_cli(loader);
			const ts1470 =
				"error TS1470: The 'import.meta' meta-property is not allowed in files which will build into CommonJS output.";
			expect(cjs.output).toBe(`layout.tsrx(4,13): ${ts1470}\nmeta.tsrx(1,20): ${ts1470}\n`);
			expect(cjs.status).toBe(2);
		},
	);

	it('uses the installed TypeScript version for --version', () => {
		const result = run_cli(loader, ['--version']);
		expect(result.output).toBe(`Version ${cli_require('typescript').version}\n`);
		expect(result.status).toBe(0);
	});

	it('resolves extensionless .tsrx imports, honoring moduleSuffixes', () => {
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.json'),
			JSON.stringify({
				tsrx: { compiler: '@tsrx/preact' },
				compilerOptions: {
					module: 'ESNext',
					moduleResolution: 'Bundler',
					jsx: 'react-jsx',
					jsxImportSource: 'preact',
					allowImportingTsExtensions: true,
					moduleSuffixes: ['.web', ''],
					target: 'ES2022',
					strict: true,
					skipLibCheck: true,
					types: [],
				},
				include: ['main.ts'],
			}),
		);
		fs.writeFileSync(
			path.join(workspace, 'Card.web.tsrx'),
			"export default function Card({ platform }: { platform: 'web' }) @{\n\t<div>{platform}</div>\n}\n",
		);
		fs.writeFileSync(
			path.join(workspace, 'Card.tsrx'),
			"export default function Card({ platform }: { platform: 'native' }) @{\n\t<div>{platform}</div>\n}\n",
		);
		// './Card' must reach Card.web.tsrx (the moduleSuffixes pick), not the
		// unsuffixed Card.tsrx — the literal prop type only matches the web
		// variant, so a wrong or failed resolution errors here.
		fs.appendFileSync(
			path.join(workspace, 'main.ts'),
			"import Card from './Card';\nCard({ platform: 'web' });\n",
		);
		const result = run_cli(loader);
		expect(result.output).toBe('');
		expect(result.status).toBe(0);
	});
});

describe('tsrx-tsc with a warning', () => {
	it('prints it as a warning, with its code and position, and still exits 0', () => {
		fs.writeFileSync(
			path.join(workspace, 'layout.tsrx'),
			'export default function MainLayout({ title }: { title: string }) @{\n\t<div>@{title}</div>\n}\n',
		);
		const result = run_cli('native');
		const { code, message } = TSRX_ERRORS.CODE_BLOCK_EXPRESSION_CHILD;
		expect(result.output).toBe(`layout.tsrx(2,7): warning ${code}: ${message}${os.EOL}`);
		expect(result.status).toBe(0);
	});
});

// TSRX's own errors print as tsc prints a diagnostic, with the path relative to
// the current directory, and fail the run like TypeScript's errors (#196, #957).
describe('tsrx-tsc with a TSRX compile error', () => {
	it('prints it in tsc format and exits 2 when TypeScript reports nothing', () => {
		fs.writeFileSync(
			path.join(workspace, 'layout.tsrx'),
			'export default function MainLayout({ title }: { title: string }) @{\n\tconst x = 1;\n\t<div>{title}</div>\n\t<span />\n}\n',
		);
		const result = run_cli('native');
		const { code, message } = TSRX_ERRORS.CODE_BLOCK_SINGLE_OUTPUT;
		// On standard output, where tsc writes its diagnostics.
		expect(result.stdout).toBe(`layout.tsrx(4,2): error ${code}: ${message}${os.EOL}`);
		expect(result.output).toBe(result.stdout);
		expect(result.status).toBe(2);
	});

	it('exits 2 on a fatal compile error whose raw text TypeScript accepts', () => {
		// After a fatal error the file falls back to its raw text, which is valid
		// TypeScript here, and nothing else is checked, so only the TSRX error can
		// fail the run (#196).
		const compiler_dir = path.join(workspace, 'node_modules', 'throwing-tsrx-compiler');
		fs.mkdirSync(compiler_dir);
		fs.writeFileSync(
			path.join(compiler_dir, 'package.json'),
			'{"name":"throwing-tsrx-compiler","main":"index.cjs"}',
		);
		fs.writeFileSync(
			path.join(compiler_dir, 'index.cjs'),
			"exports.compile_to_volar_mappings = () => { throw Object.assign(new Error('the compiler gave up'), { code: 'stub-fatal' }); };\n",
		);
		fs.writeFileSync(path.join(workspace, 'fatal.tsrx'), 'export const value = 1;\n');
		const config_path = path.join(workspace, 'tsconfig.json');
		const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
		config.tsrx = { compiler: 'throwing-tsrx-compiler' };
		config.include = ['fatal.tsrx'];
		fs.writeFileSync(config_path, JSON.stringify(config));
		const result = run_cli('native');
		expect(result.output).toBe(`fatal.tsrx: error stub-fatal: the compiler gave up${os.EOL}`);
		expect(result.status).toBe(2);
	});

	it('prints a mistake once when TypeScript reports it too', () => {
		fs.writeFileSync(
			path.join(workspace, 'rest.tsrx'),
			'const b = [1];\nconst [...a = [1]] = b;\nconst [...c = [2]] = b;\nexport { a, c };\n',
		);
		const config_path = path.join(workspace, 'tsconfig.json');
		const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
		config.include = ['main.ts', 'rest.tsrx'];
		fs.writeFileSync(config_path, JSON.stringify(config));
		const result = run_cli('native');
		const ts1186 = 'error TS1186: A rest element cannot have an initializer.';
		expect(result.output).toBe(`rest.tsrx(2,13): ${ts1186}\nrest.tsrx(3,13): ${ts1186}\n`);
		expect(result.status).toBe(2);
	});

	it('prints a mistake TypeScript does not report, and the ones it does once', () => {
		fs.writeFileSync(
			path.join(workspace, 'rest.tsrx'),
			'export function f(...a: number[], b: number) {\n\treturn [a, b];\n}\nexport const [...c,] = [1];\n',
		);
		const config_path = path.join(workspace, 'tsconfig.json');
		const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
		config.include = ['main.ts', 'rest.tsrx'];
		fs.writeFileSync(config_path, JSON.stringify(config));
		const result = run_cli('native');
		expect(result.output).toBe(
			`rest.tsrx(4,19): error TS1013: Comma is not permitted after the rest element${os.EOL}` +
				'rest.tsrx(1,19): error TS1014: A rest parameter must be last in a parameter list.\n',
		);
		expect(result.status).toBe(2);
	});
});

/**
 * Stand in for what `typescript@7` resolves to: a launcher with an export map
 * without `lib/tsc.js` and a main that only carries the version. With
 * `platform_binary`, a fake `@typescript/typescript-<os>-<arch>` package whose
 * `lib/tsc` records how it was called is installed beside it.
 * @param {string} version
 * @param {{ platform_binary?: string }} [options] The fake binary's source.
 */
function install_typescript_7_stub(version, options = {}) {
	const stub_dir = path.join(workspace, 'node_modules', 'typescript');
	fs.mkdirSync(path.join(stub_dir, 'lib'), { recursive: true });
	fs.writeFileSync(
		path.join(stub_dir, 'package.json'),
		JSON.stringify({
			name: 'typescript',
			version,
			type: 'module',
			bin: { tsc: './bin/tsc' },
			exports: { './package.json': './package.json', '.': './lib/version.cjs' },
		}),
	);
	fs.writeFileSync(
		path.join(stub_dir, 'lib', 'version.cjs'),
		`module.exports = { version: ${JSON.stringify(version)}, versionMajorMinor: "7.0" };`,
	);
	if (options.platform_binary !== undefined) {
		const platform_dir = path.join(
			workspace,
			'node_modules',
			'@typescript',
			`typescript-${process.platform}-${process.arch}`,
		);
		fs.mkdirSync(path.join(platform_dir, 'lib'), { recursive: true });
		fs.writeFileSync(
			path.join(platform_dir, 'package.json'),
			JSON.stringify({
				name: `@typescript/typescript-${process.platform}-${process.arch}`,
				version,
			}),
		);
		const binary = path.join(platform_dir, 'lib', 'tsc');
		fs.writeFileSync(binary, `#!/usr/bin/env node\n${options.platform_binary}`);
		fs.chmodSync(binary, 0o755);
	}
	return stub_dir;
}

/**
 * Run the CLI with `typescript` resolving to the stub launcher, the way it does
 * in a project whose only TypeScript is the native compiler's package.
 * @param {string} stub_dir
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
function run_cli_with_typescript_7(stub_dir, args, env = {}) {
	const runner_path = path.join(workspace, 'runner-ts7.cjs');
	fs.writeFileSync(
		runner_path,
		`
const node_module = require('node:module');
const path = require('node:path');
const stub_dir = ${JSON.stringify(stub_dir)};
const original_resolve = node_module.Module._resolveFilename;
node_module.Module._resolveFilename = function (request, ...rest) {
	if (request === 'typescript/package.json') return path.join(stub_dir, 'package.json');
	if (request === 'typescript') return path.join(stub_dir, 'lib', 'version.cjs');
	return original_resolve.call(this, request, ...rest);
};
require(${JSON.stringify(cli_path)});
`,
	);
	// pnpm's vitest shim sets NODE_PATH to the repository's hoisted packages,
	// which include the real TypeScript 7 platform package of the root
	// `typescript`; the stub project must resolve only what it installs.
	const { NODE_PATH: _node_path, ...inherited } = process.env;
	const result = spawnSync(process.execPath, [runner_path, ...args], {
		cwd: workspace,
		encoding: 'utf8',
		timeout: 30_000,
		env: { ...inherited, ...env },
	});
	expect(result.error).toBeUndefined();
	return { status: result.status, output: result.stdout + result.stderr };
}

describe('tsrx-tsc with a TypeScript 7 package', () => {
	it('explains that a build without the content-mapper protocol cannot be used instead of failing on its export map', () => {
		const stub_dir = install_typescript_7_stub('7.0.2');
		const result = run_cli_with_typescript_7(stub_dir, ['--noEmit', '-p', 'tsconfig.json']);
		expect(result.status).toBe(1);
		expect(result.output).toContain('tsrx-tsc resolved typescript@7.0.2');
		expect(result.output).toContain('^5.9.3 || ^6.0.0');
		expect(result.output).toContain('7.1.0-dev.20260923.1');
		expect(result.output).toContain('https://github.com/tsrx-org/tsrx/issues/136');
		expect(result.output).not.toContain('ERR_PACKAGE_PATH_NOT_EXPORTED');
	});

	it('explains a missing platform package instead of crashing', () => {
		const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4');
		const result = run_cli_with_typescript_7(stub_dir, ['--version']);
		expect(result.status).toBe(1);
		expect(result.output).toContain(
			`could not resolve @typescript/typescript-${process.platform}-${process.arch}`,
		);
	});

	describe.skipIf(process.platform === 'win32')('with a content-mapper build', () => {
		const record_call = `
const fs = require('node:fs');
fs.writeFileSync(process.env.TSRX_TEST_CALL, JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }));
process.stdout.write('native tsc ran\\n');
process.exit(Number(process.env.TSRX_TEST_EXIT ?? 0));
`;

		/** @param {Record<string, unknown>} config */
		function write_tsconfig(config) {
			fs.writeFileSync(path.join(workspace, 'tsconfig.json'), JSON.stringify(config));
		}

		const mapper_entry = { package: '@tsrx/content-mapper', extensions: ['.tsrx'] };

		it('runs the native binary with --runExternalCode and passes the exit code through', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			write_tsconfig({ tsrx: { compiler: '@tsrx/preact' }, contentMappers: [mapper_entry] });
			const call_file = path.join(workspace, 'call.json');
			const result = run_cli_with_typescript_7(
				stub_dir,
				['--noEmit', '-p', 'tsconfig.json', '--pretty', 'false'],
				{ TSRX_TEST_CALL: call_file, TSRX_TEST_EXIT: '2' },
			);
			expect(result.output).toBe('native tsc ran\n');
			expect(result.status).toBe(2);
			const call = JSON.parse(fs.readFileSync(call_file, 'utf8'));
			expect(call.argv).toEqual([
				'--runExternalCode',
				'--noEmit',
				'-p',
				'tsconfig.json',
				'--pretty',
				'false',
			]);
			expect(fs.realpathSync(call.cwd)).toBe(fs.realpathSync(workspace));
		});

		it('keeps --build first and finds the mapper through extends', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			fs.writeFileSync(
				path.join(workspace, 'tsconfig.base.json'),
				JSON.stringify({ contentMappers: [mapper_entry] }),
			);
			write_tsconfig({ extends: './tsconfig.base.json', compilerOptions: { composite: true } });
			const call_file = path.join(workspace, 'call.json');
			const result = run_cli_with_typescript_7(stub_dir, ['--build', '.', '--verbose'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(result.status).toBe(0);
			expect(JSON.parse(fs.readFileSync(call_file, 'utf8')).argv).toEqual([
				'--build',
				'.',
				'--verbose',
				'--runExternalCode',
			]);
		});

		it('checks every compiling project of a --build graph and skips solution configs', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			// A solution root only points at projects; it has no mapper and needs none.
			write_tsconfig({ files: [], references: [{ path: './lib' }, { path: './app' }] });
			fs.mkdirSync(path.join(workspace, 'lib'));
			fs.mkdirSync(path.join(workspace, 'app'));
			fs.writeFileSync(
				path.join(workspace, 'lib', 'tsconfig.json'),
				JSON.stringify({ contentMappers: [mapper_entry], compilerOptions: { composite: true } }),
			);
			fs.writeFileSync(
				path.join(workspace, 'app', 'tsconfig.json'),
				JSON.stringify({ compilerOptions: { composite: true }, references: [{ path: '../lib' }] }),
			);
			const call_file = path.join(workspace, 'call.json');
			const refused = run_cli_with_typescript_7(stub_dir, ['--build'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(refused.status).toBe(1);
			expect(refused.output).toContain(
				`${path.join(workspace, 'app', 'tsconfig.json')} declares no content mapper`,
			);
			expect(fs.existsSync(call_file)).toBe(false);

			fs.writeFileSync(
				path.join(workspace, 'app', 'tsconfig.json'),
				JSON.stringify({
					contentMappers: [mapper_entry],
					compilerOptions: { composite: true },
					references: [{ path: '../lib' }],
				}),
			);
			const accepted = run_cli_with_typescript_7(stub_dir, ['--build'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(accepted.status).toBe(0);
			expect(JSON.parse(fs.readFileSync(call_file, 'utf8')).argv).toEqual([
				'--build',
				'--runExternalCode',
			]);
		});

		it('treats a root with files: [] and an include as a project, not a solution', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			// TypeScript unions `files` and `include`: this root compiles main.ts.
			write_tsconfig({ files: [], include: ['*.ts'], references: [{ path: './lib' }] });
			fs.mkdirSync(path.join(workspace, 'lib'));
			fs.writeFileSync(
				path.join(workspace, 'lib', 'tsconfig.json'),
				JSON.stringify({ contentMappers: [mapper_entry], compilerOptions: { composite: true } }),
			);
			const call_file = path.join(workspace, 'call.json');
			const result = run_cli_with_typescript_7(stub_dir, ['--build'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(result.status).toBe(1);
			expect(result.output).toContain(
				`${path.join(workspace, 'tsconfig.json')} declares no content mapper`,
			);
			expect(fs.existsSync(call_file)).toBe(false);
		});

		it('leaves a tsconfig that does not parse to the compiler instead of refusing it', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			fs.writeFileSync(path.join(workspace, 'tsconfig.json'), '{ "contentMappers": [ oops');
			const call_file = path.join(workspace, 'call.json');
			const result = run_cli_with_typescript_7(stub_dir, ['--noEmit', '-p', 'tsconfig.json'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(result.status).toBe(0);
			expect(result.output).not.toContain('declares no content mapper');
			expect(fs.existsSync(call_file)).toBe(true);
		});

		it('refuses a project that declares no content mapper for .tsrx files', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			write_tsconfig({ tsrx: { compiler: '@tsrx/preact' } });
			const call_file = path.join(workspace, 'call.json');
			const result = run_cli_with_typescript_7(stub_dir, ['--noEmit', '-p', 'tsconfig.json'], {
				TSRX_TEST_CALL: call_file,
			});
			expect(result.status).toBe(1);
			expect(result.output).toContain('declares no content mapper for .tsrx files');
			expect(result.output).toContain('@tsrx/content-mapper');
			expect(fs.existsSync(call_file)).toBe(false);
		});

		describe('a content mapper entry without "extensions"', () => {
			const default_entry = { package: '@tsrx/content-mapper' };

			/** @param {string} version */
			function run_with_default_entry(version, entry = default_entry) {
				const stub_dir = install_typescript_7_stub(version, { platform_binary: record_call });
				write_tsconfig({ tsrx: { compiler: '@tsrx/preact' }, contentMappers: [entry] });
				const call_file = path.join(workspace, 'call.json');
				const result = run_cli_with_typescript_7(stub_dir, ['--noEmit', '-p', 'tsconfig.json'], {
					TSRX_TEST_CALL: call_file,
				});
				return { result, call_file };
			}

			it.each(['7.1.0-dev.20261112.1', '7.1.0-dev.20261130.1', '7.1.1-rc', '7.2.0-dev.20261214.1'])(
				'runs the binary on %s, which reads the extension from the mapper manifest',
				(version) => {
					const { result, call_file } = run_with_default_entry(version);
					expect(result.status).toBe(0);
					expect(result.output).not.toContain('tsrx-tsc:');
					expect(JSON.parse(fs.readFileSync(call_file, 'utf8')).argv).toEqual([
						'--runExternalCode',
						'--noEmit',
						'-p',
						'tsconfig.json',
					]);
				},
			);

			it.each(['7.1.0-dev.20260930.4', '7.1.0-dev.20261111.1', '7.1.0-beta'])(
				'refuses on %s, which would not cover .tsrx, and says how to fix it',
				(version) => {
					const { result, call_file } = run_with_default_entry(version);
					expect(result.status).toBe(1);
					expect(result.output).toContain('lists @tsrx/content-mapper without "extensions"');
					expect(result.output).toContain('"extensions": [".tsrx"]');
					expect(result.output).toContain('7.1.0-dev.20261112.1');
					expect(result.output).not.toContain('declares no content mapper');
					expect(fs.existsSync(call_file)).toBe(false);
				},
			);

			it('still refuses an entry for another package or an empty "extensions" list', () => {
				for (const entry of [
					{ package: 'some-other-mapper' },
					{ package: '@tsrx/content-mapper', extensions: [] },
					{ package: '@tsrx/content-mapper', extensions: ['.vue'] },
				]) {
					const { result, call_file } = run_with_default_entry('7.1.1-rc', entry);
					expect(result.status, JSON.stringify(entry)).toBe(1);
					expect(result.output).toContain('declares no content mapper for .tsrx files');
					expect(fs.existsSync(call_file)).toBe(false);
				}
			});

			it('finds the entry through extends', () => {
				const stub_dir = install_typescript_7_stub('7.1.1-rc', { platform_binary: record_call });
				fs.writeFileSync(
					path.join(workspace, 'tsconfig.base.json'),
					JSON.stringify({ contentMappers: [default_entry] }),
				);
				write_tsconfig({ extends: './tsconfig.base.json' });
				const call_file = path.join(workspace, 'call.json');
				const result = run_cli_with_typescript_7(stub_dir, ['--noEmit', '-p', 'tsconfig.json'], {
					TSRX_TEST_CALL: call_file,
				});
				expect(result.status).toBe(0);
				expect(fs.existsSync(call_file)).toBe(true);
			});
		});

		it('leaves --version and explicit source files to the binary', () => {
			const stub_dir = install_typescript_7_stub('7.1.0-dev.20260930.4', {
				platform_binary: record_call,
			});
			// The tsconfig here declares no mapper; neither invocation reads it.
			write_tsconfig({});
			const call_file = path.join(workspace, 'call.json');
			expect(
				run_cli_with_typescript_7(stub_dir, ['--version'], { TSRX_TEST_CALL: call_file }).status,
			).toBe(0);
			expect(JSON.parse(fs.readFileSync(call_file, 'utf8')).argv).toEqual([
				'--runExternalCode',
				'--version',
			]);
			expect(
				run_cli_with_typescript_7(stub_dir, ['main.ts', '--noEmit'], { TSRX_TEST_CALL: call_file })
					.status,
			).toBe(0);
			expect(JSON.parse(fs.readFileSync(call_file, 'utf8')).argv).toEqual([
				'--runExternalCode',
				'main.ts',
				'--noEmit',
			]);
		});
	});
});

// The editor's loose compile, which tsrx-tsc runs, reports unclosed and
// mismatched tags as a collecting compile does (#978), an unclosed tag at its
// name (#1288).
it.each([
	[
		'an unclosed tag',
		'\t<div>{title}\n',
		"(2,3): error TSRX1001: Unclosed tag '<div>'. Expected '</div>' before end of template.",
	],
	[
		'a mismatched closing tag',
		'\t<div><span>{title}</div>\n',
		"(2,20): error TSRX1002: Expected closing tag to match opening tag. Expected '</span>' but found '</div>'",
	],
])('reports %s in a .tsrx file', (_label, body, diagnostic) => {
	fs.writeFileSync(
		path.join(workspace, 'layout.tsrx'),
		`export default function MainLayout({ title }: { title: string }) @{\n${body}}\n`,
	);
	const result = run_cli('native');
	expect(result.output.split('\n')).toContain(`layout.tsrx${diagnostic}`);
	expect(result.status).toBe(2);
});

it('reports unresolved class field and heritage types in .tsrx files', () => {
	const line =
		'export class Model<T extends MissingBound> implements MissingShape { value!: MissingType; }';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const name of ['MissingBound', 'MissingShape', 'MissingType']) {
		expect(result.output).toContain(
			`layout.tsrx(4,${line.indexOf(name) + 1}): error TS2304: Cannot find name '${name}'.`,
		);
	}
});

it('reports errors in import types, import options, declared signatures and key remapping in .tsrx files', () => {
	fs.writeFileSync(
		path.join(workspace, 'store.ts'),
		'export type Store<T> = { value: T };\nexport function create<T>(): T { return null!; }\n',
	);
	const lines = [
		"export type A = import('./store.ts').Store<MissingA>;",
		"export type B = typeof import('./store.ts').create<MissingB>;",
		"export type M = import('./store.ts');",
		"export const data = import('./store.ts', { with: { type: MissingC } });",
		"export const lazy = import.defer('./store.ts', { with: { type: MissingD } });",
		'export declare function request(options: MissingE): void;',
		'export function overload(options: MissingF): void; export function overload(options: unknown) {}',
		'export type Keys<T> = { [K in keyof T as MissingG]: T[K] };',
		'export type Named<T> = { [K in keyof T as Capitalize<number>]: T[K] };',
		'export type Indexed<T> = { [K in keyof T as T[K]]: 1 };',
		'export type Literal<T> = { [K in keyof T as {}]: 1 };',
		'export type Tuple<T> = { [K in keyof T as [K]]: 1 };',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	for (const [index, name] of /** @type {const} */ ([
		[0, 'MissingA'],
		[1, 'MissingB'],
		[3, 'MissingC'],
		[4, 'MissingD'],
		[5, 'MissingE'],
		[6, 'MissingF'],
		[7, 'MissingG'],
	])) {
		expect(result.output).toContain(
			`${at(index, name)}: error TS2304: Cannot find name '${name}'.`,
		);
	}
	expect(result.output).toContain(
		`${at(2, 'import(')}: error TS1340: Module './store.ts' does not refer to a type, but is used as a type here. Did you mean 'typeof import('./store.ts')'?`,
	);
	expect(result.output).toContain(
		`${at(8, 'number')}: error TS2344: Type 'number' does not satisfy the constraint 'string'.`,
	);
	for (const [index, type] of /** @type {const} */ ([
		[9, 'T[K]'],
		[10, '{}'],
		[11, '[K]'],
	])) {
		expect(result.output).toContain(
			`${at(index, type)}: error TS2322: Type '${type}' is not assignable to type 'string | number | symbol'.`,
		);
	}
});

it('reports a failed satisfies check on its keyword in .tsrx files', () => {
	const lines = [
		'declare const count: number; declare function load(): number;',
		'export const a = 1 satisfies string; export const b = count satisfies string; export const c = load() satisfies string;',
		'export function read() { return count as unknown as number satisfies string; }',
		'export function View() @{ const shown = count satisfies string; <div>{shown}</div> }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts1360 = "error TS1360: Type 'number' does not satisfy the expected type 'string'.";
	for (const [index, line] of lines.entries()) {
		for (const match of line.matchAll(/satisfies/g)) {
			expect(result.output).toContain(
				`layout.tsrx(${index + 4},${/** @type {number} */ (match.index) + 1}): ${ts1360}`,
			);
		}
	}
});

it('reports an error on a literal that starts a sequence expression in .tsrx files', () => {
	const lines = [
		'declare const plain: {};',
		'export function run() { return (0, plain); }',
		"export const text = ('s', plain);",
		'export const sum = (1 + 2, plain);',
		'export const name = (plain, plain);',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts2695 = 'error TS2695: Left side of comma operator is unused and has no side effects.';
	for (const [index, operand] of /** @type {const} */ ([
		[1, '0,'],
		[2, "'s'"],
		[3, '1 + 2'],
		[4, 'plain,'],
	])) {
		expect(result.output).toContain(
			`layout.tsrx(${index + 4},${lines[index].indexOf(operand) + 1}): ${ts2695}`,
		);
	}
});

it('reports errors on private class fields in .tsrx files', () => {
	const line = 'export class Model { #value: number = "bad"; #missing: number; }';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	expect(result.output).toContain(
		`layout.tsrx(4,${line.indexOf('#value') + 1}): error TS2322: Type 'string' is not assignable to type 'number'.`,
	);
	expect(result.output).toContain(
		`layout.tsrx(4,${line.indexOf('#missing') + 1}): error TS2564: Property '#missing' has no initializer and is not definitely assigned in the constructor.`,
	);
});

it('reports a missing return on a composite return type in .tsrx files', () => {
	const lines = [
		'export class Returns<T> { list(): number[] {} shape(): { a: number } {} keys(): keyof T {} later(): Promise<number> {} either(): number | string {} pair(): [number, string] {} plain(): number {} }',
		'export function listed(): string[] {}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts2355 =
		"error TS2355: A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.";
	for (const [index, type] of /** @type {const} */ ([
		[0, 'number[]'],
		[0, '{ a: number }'],
		[0, 'keyof T'],
		[0, 'Promise<number>'],
		[0, 'number | string'],
		[0, '[number, string]'],
		[0, 'number {}'],
		[1, 'string[]'],
	])) {
		expect(result.output).toContain(
			`layout.tsrx(${index + 4},${lines[index].indexOf(type) + 1}): ${ts2355}`,
		);
	}
});

it('reports a non-null superclass that is not a constructor in .tsrx files', () => {
	const lines = [
		'declare const maybe: {} | undefined; declare const registry: { get(name: string): {} | undefined };',
		"export class A extends maybe! {} export class B extends registry.get('Base')! {}",
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const base of ['maybe!', "registry.get('Base')!"]) {
		expect(result.output).toContain(
			`layout.tsrx(5,${lines[1].indexOf(base) + 1}): error TS2507: Type '{}' is not a constructor function type.`,
		);
	}
});

it('reports computed property name errors whatever is inside the brackets in .tsrx files', () => {
	const lines = [
		'declare const o: {}; declare function f(): string; declare const key: "m";',
		'export const tight = { [o]: 1 }; export const spaced = { [ o ]: 1 }; export const commented = { [/* c */ o]: 1 };',
		'export const multiline = { [',
		'\to',
		']: 1 };',
		'export class Field { [ f() ]: number = 1; }',
		'export type Literal = { [ f() ]: number };',
		'class Base { [key](): number { return 1; } } export class Sub extends Base { [ key ](): string { return ""; } }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	const ts2464 =
		"error TS2464: A computed property name must be of type 'string', 'number', 'symbol', or 'any'.";
	for (const key of ['[o]', '[ o ]', '[/* c */ o]']) {
		expect(result.output).toContain(`${at(1, key)}: ${ts2464}`);
	}
	expect(result.output).toContain(`${at(2, '[')}: ${ts2464}`);
	expect(result.output).toContain(
		`${at(5, '[')}: error TS1166: A computed property name in a class property declaration must have a simple literal type or a 'unique symbol' type.`,
	);
	expect(result.output).toContain(
		`${at(6, '[')}: error TS1170: A computed property name in a type literal must refer to an expression whose type is a literal type or a 'unique symbol' type.`,
	);
	// TypeScript quotes the property name from the generated code, which prints `[key]`.
	expect(result.output).toContain(`${at(7, '[ key ]')}: error TS2416: Property '[key]' in type`);
});

it('reports a fallthrough case at its case in .tsrx files', () => {
	const tsconfig_path = path.join(workspace, 'tsconfig.json');
	const tsconfig = JSON.parse(fs.readFileSync(tsconfig_path, 'utf8'));
	tsconfig.compilerOptions.noFallthroughCasesInSwitch = true;
	fs.writeFileSync(tsconfig_path, JSON.stringify(tsconfig));
	const lines = [
		'export function label(n: number): string {',
		"\tlet out = '';",
		'\tswitch (n) {',
		'\t\tcase 1:',
		"\t\t\tout = 'one';",
		'\t\tdefault:',
		"\t\t\tout += 'other';",
		'\t}',
		'\treturn out;',
		'}',
		'export function Label({ n }: { n: number }) @{',
		'\tswitch (n) {',
		'\t\tcase 1:',
		'\t\t\tconsole.log(n);',
		'\t\tcase 2:',
		'\t\t\tbreak;',
		'\t}',
		'\t<p>{n}</p>',
		'}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts7029 = 'error TS7029: Fallthrough case in switch.';
	expect(result.output).toContain(`layout.tsrx(7,3): ${ts7029}`);
	expect(result.output).toContain(`layout.tsrx(16,3): ${ts7029}`);
	expect(result.output.match(/TS7029/g)).toHaveLength(2);
});

it("reports a class member's modifier errors in .tsrx files as in .ts files (#235)", () => {
	const source = [
		'export abstract class A {',
		'\tabstract async m(): Promise<void>;',
		'\tasync abstract n(): Promise<void>;',
		'\tprivate abstract o(): void;',
		'\taccessor static x = 1;',
		'\tstatic public y = 1;',
		'\tasync static p() {}',
		'\tconstructor(readonly public z: number) {}',
		'}',
		'export declare class D {',
		'\tasync m(): Promise<void>;',
		'}',
		'',
	].join('\n');
	fs.writeFileSync(path.join(workspace, 'modifiers.tsrx'), source);
	fs.writeFileSync(path.join(workspace, 'plain.ts'), source);
	const tsconfig_path = path.join(workspace, 'tsconfig.json');
	const tsconfig = JSON.parse(fs.readFileSync(tsconfig_path, 'utf8'));
	tsconfig.include = ['main.ts', 'modifiers.tsrx', 'plain.ts'];
	fs.writeFileSync(tsconfig_path, JSON.stringify(tsconfig));
	const result = run_cli('native');
	/** @param {string} file */
	const reported = (file) =>
		result.output
			.split(/\r?\n/)
			.filter((line) => line.startsWith(`${file}(`))
			.map((line) => line.slice(file.length));
	// TS1243 three times, TS1029 four times, TS1040 once, each once.
	expect(reported('plain.ts')).toHaveLength(8);
	expect(reported('modifiers.tsrx')).toEqual(reported('plain.ts'));
	expect(result.status).toBe(2);
});

it('reports a missing return on a primitive return type in .tsrx files', () => {
	const line = 'export class Model { value(): number {} }';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	expect(result.output).toContain(
		`layout.tsrx(4,${line.indexOf('number') + 1}): error TS2355: A function whose declared type is neither 'undefined', 'void', nor 'any' must return a value.`,
	);
});

it('applies block TypeScript directives and optional binding patterns as TypeScript does in .tsrx files', () => {
	const lines = [
		'declare const bad: string;',
		'/* @ts-expect-error */',
		'export const a: number = bad;',
		'/* @ts-ignore */',
		'export const b: number = bad;',
		'/* @ts-expect-error */ /** docs */',
		'export const c: number = bad;',
		'/* explanation',
		'@ts-expect-error */',
		'export const d: number = bad;',
		'/* @ts-expect-error */',
		'/* plain */',
		'export const e: number = bad;',
		'// @ts-expect-error',
		'/* plain */',
		'export const f: number = bad;',
		'export function g(x: number) {',
		"\t/* @ts-ignore */ if (x) { const y: number = 'bad'; return y; }",
		'\treturn 0;',
		'}',
		'declare function optional({ a }?: { a: number }): void; optional();',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	const ts2322 = "error TS2322: Type 'string' is not assignable to type 'number'.";
	const ts2578 = "error TS2578: Unused '@ts-expect-error' directive.";
	// The diagnostics tsc reports for the same code. A block comment after a
	// directive ends its reach, and a directive on the line of the error covers
	// the line after it.
	expect(result.output.trim().split('\n')).toEqual([
		`${at(10, '/*')}: ${ts2578}`,
		`${at(12, 'e:')}: ${ts2322}`,
		`${at(13, '//')}: ${ts2578}`,
		`${at(15, 'f:')}: ${ts2322}`,
		`${at(17, 'y:')}: ${ts2322}`,
	]);
	expect(result.status).toBe(2);
});

it('applies a TypeScript directive to the first line of a statement over several lines in .tsrx files', () => {
	const lines = [
		'declare function foo(a: number, b: number): void;',
		'// @ts-expect-error',
		'foo(',
		'\t1,',
		'\tmissingA',
		');',
		'/* @ts-expect-error */',
		'foo(1,',
		'\tmissingB);',
		'// @ts-expect-error',
		"export const o = { a: missingC, b: 'a long string to make the printer wrap', c: 'and another long string' };",
		'export function Setup() @{',
		'\t// @ts-expect-error',
		'\tfoo(',
		'\t\t1,',
		'\t\tmissingD',
		'\t);',
		'\t<div />',
		'}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	const ts2578 = "error TS2578: Unused '@ts-expect-error' directive.";
	const ts2304 = (/** @type {string} */ name) => `error TS2304: Cannot find name '${name}'.`;
	// The diagnostics tsc reports for the same code: a directive covers only
	// the line after it (#1144).
	expect(result.output.trim().split('\n')).toEqual([
		`${at(1, '//')}: ${ts2578}`,
		`${at(4, 'missingA')}: ${ts2304('missingA')}`,
		`${at(6, '/*')}: ${ts2578}`,
		`${at(8, 'missingB')}: ${ts2304('missingB')}`,
		`${at(12, '//')}: ${ts2578}`,
		`${at(15, 'missingD')}: ${ts2304('missingD')}`,
	]);
	expect(result.status).toBe(2);
});

it('applies a block TypeScript directive whose last line starts with a star in .tsrx files', () => {
	// TypeScript trims the start of a block comment's last line before it looks
	// for the directive there.
	const lines = [
		'declare const bad: string;',
		'/*',
		' * @ts-expect-error */',
		'export const a: number = bad;',
		'/* Explanation.',
		'   * @ts-ignore */',
		'export const b: number = bad;',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.output).toBe('');
	expect(result.status).toBe(0);
});

it('reports a superclass expression that is not a constructor in .tsrx files', () => {
	const line =
		'function createBase() { return {}; } export class Model extends createBase() {} export class Cast extends (Model as unknown as {}) {}';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const base of ['createBase()', '(Model as unknown as {})']) {
		expect(result.output).toContain(
			`layout.tsrx(4,${line.lastIndexOf(base) + 1}): error TS2507: Type '{}' is not a constructor function type.`,
		);
	}
});

it('reports a missing or unknown prop of a dynamic tag component in .tsrx files', () => {
	const lines = [
		'const Card = (props: { title: string }) => <div>{props.title}</div>;',
		'export function Missing() @{ const C = Card; <{C} /> }',
		'export function Unknown() @{ const C = Card; <{C} title="x" extra={1} /> }',
		'export function Correct() @{ const C = Card; <{C} title="x" /> }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	// TypeScript reports them on the generated name of the lowered tag, which
	// maps to the authored `{C}`.
	expect(result.output.match(/^layout\.tsrx\(\d+,\d+\): error TS\d+/gm)).toEqual([
		`layout.tsrx(5,${lines[1].indexOf('{C}') + 1}): error TS2769`,
		`layout.tsrx(6,${lines[2].indexOf('{C}') + 1}): error TS2769`,
	]);
	expect(result.status).toBe(2);
});

it('reports errors on a whole call or parenthesized expression in .tsrx files', () => {
	const line =
		'declare const plain: {}; declare function createBase(): {}; declare function createVoid(): void; export function run() { const items = [...createBase()]; createBase()(); (plain)(); if (createVoid()) {} return [items, createBase() as const]; }';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	/** @type {Array<[string, string]>} */
	const expected = [
		[
			'createBase()]',
			`error TS2488: Type '{}' must have a '[Symbol.iterator]()' method that returns an iterator.`,
		],
		['createBase()();', 'error TS2349: This expression is not callable.'],
		['(plain)();', 'error TS2349: This expression is not callable.'],
		[
			'createVoid()) {}',
			`error TS1345: An expression of type 'void' cannot be tested for truthiness.`,
		],
		[
			'createBase() as const',
			`error TS1355: A 'const' assertions can only be applied to references to enum members, or string, number, boolean, array, or object literals.`,
		],
	];
	for (const [anchor, message] of expected) {
		expect(result.output).toContain(`layout.tsrx(4,${line.indexOf(anchor) + 1}): ${message}`);
	}
});

it('keeps a static index signature static in .tsrx files and their declarations', () => {
	const lines = [
		'export class Registry { static [key: string]: number; static [key: string]: string }',
		'export class Store { static [key: string]: number; static count = 1 }',
		"export const missing = new Store()['y'];",
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	// Two static signatures are not duplicates, and an instance has no signature.
	expect(result.output).not.toContain('TS2374');
	expect(result.output).toContain(
		`layout.tsrx(6,${lines[2].indexOf('new') + 1}): error TS7053: Element implicitly has an 'any' type`,
	);

	run_cli('native', [
		'-p',
		'tsconfig.json',
		'--declaration',
		'--emitDeclarationOnly',
		'--outDir',
		'dist',
	]);
	const declaration = fs.readFileSync(path.join(workspace, 'dist', 'layout.d.ts'), 'utf8');
	expect(declaration).toContain('static [key: string]: number;');
	expect(declaration).toContain('static [key: string]: string;');
	expect(declaration).not.toMatch(/^\s*\[key: string\]/m);
});

it('reports errors on an array inside an array and on an empty type literal in .tsrx files', () => {
	const lines = [
		'declare function g<T extends string>(): void; g<{}>();',
		'export const t = [ {}, [] ] satisfies number[]; export const u = [[]] satisfies number[];',
		'export const v: number[] = [ [ 1 ] ];',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {number} */ offset) =>
		`layout.tsrx(${index + 4},${offset + 1})`;
	expect(result.output).toContain(
		`${at(0, lines[0].indexOf('{}'))}: error TS2344: Type '{}' does not satisfy the constraint 'string'.`,
	);
	for (const [index, offset, type] of /** @type {const} */ ([
		[1, lines[1].indexOf('{}'), '{}'],
		[1, lines[1].indexOf('[]'), '[]'],
		[1, lines[1].indexOf('[]]'), '[]'],
		[2, lines[2].indexOf('[ 1 ]'), '[number]'],
	])) {
		expect(result.output).toContain(
			`${at(index, offset)}: error TS2322: Type '${type}' is not assignable to type 'number'.`,
		);
	}
});

it('reports errors after a comment inside an array or object literal where they are written in .tsrx files', () => {
	// The printer leaves the comments out, so the literal is shorter in the
	// generated code than in the source.
	const lines = [
		'declare const o: { a: number };',
		'export const x = [ /*comment*/ 1 as string ];',
		"export const y: number[] = [ /* c */ o.a + 'x' ];",
		'export const z = [ /* c */ {} + 1 ];',
		"export const v: number[] = [ /* long comment here */ true ? 'a' : 'b' ];",
		'export const w = { /* comment */ a: 1 as string };',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	for (const [index, text, code] of /** @type {const} */ ([
		[1, '1 as', 'TS2352'],
		[2, 'o.a', 'TS2322'],
		[3, '{} +', 'TS2365'],
		[4, 'true', 'TS2322'],
		[5, '1 as', 'TS2352'],
	])) {
		expect(result.output).toContain(`${at(index, text)}: error ${code}:`);
	}
});

it('reports errors on a whole spread in .tsrx files', () => {
	const lines = [
		'declare const n: number; declare const s: string | undefined;',
		'export const a = { ...n }; export const b = { ...s }; export const c = { /* c */ ...s };',
		"export const d: number[] = [ ...['x'] ];",
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts2698 = 'error TS2698: Spread types may only be created from object types.';
	for (const offset of [
		lines[1].indexOf('...n'),
		lines[1].indexOf('...s'),
		lines[1].lastIndexOf('...s'),
	]) {
		expect(result.output).toContain(`layout.tsrx(5,${offset + 1}): ${ts2698}`);
	}
	expect(result.output).toContain(
		`layout.tsrx(6,${lines[2].indexOf('...') + 1}): error TS2322: Type 'string' is not assignable to type 'number'.`,
	);
});

it('reports an unreachable break or continue in place in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	fs.writeFileSync(config_path, JSON.stringify(config));
	// An arrow maps its whole span, and the printer adds a blank line after `return;`.
	const lines = [
		'export const b = () => { while (true) { return; break; } };',
		'export const c = () => { for (const x of [1]) { return; continue; } };',
		'export const i = function () { while (true) { return; break; } };',
		'export function j() { while (true) { return; break; } }',
		'export function L() @{',
		'\tconst loop = () => { while (true) { return; break; } };',
		'\t<p onClick={loop} />',
		'}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const [index, text] of /** @type {const} */ ([
		[0, 'break'],
		[1, 'continue'],
		[2, 'break'],
		[3, 'break'],
		[5, 'break'],
	])) {
		expect(result.output).toContain(
			`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1}): error TS7027: Unreachable code detected.`,
		);
	}
});

it('reports duplicate index signatures in place in .tsrx files', () => {
	const lines = [
		'export type T = { [x: string]: string; [x: string]: number };',
		'export type U = { /*comment*/ [x: string]: string; [x: string]: number };',
		'export class C { readonly [k: string]: number; [k: string]: string }',
		'export interface I { readonly [k: number]: 1; [k: number]: 2 }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const [index, text, occurrence] of /** @type {const} */ ([
		[0, '[x', 1],
		[0, '[x', 2],
		[1, '[x', 1],
		[1, '[x', 2],
		[2, 'readonly', 1],
		[2, '[k', 2],
		[3, 'readonly', 1],
		[3, '[k', 2],
	])) {
		let offset = -1;
		for (let count = 0; count < occurrence; count++)
			offset = lines[index].indexOf(text, offset + 1);
		expect(result.output).toContain(
			`layout.tsrx(${index + 4},${offset + 1}): error TS2374: Duplicate index signature for type`,
		);
	}
});

it('reports no duplicate for a static and an instance index signature in .tsrx files', () => {
	// Two signatures of the same key type are duplicates only on the same side.
	const lines = [
		'export class A { static [k: string]: number; [k: string]: string }',
		'export class B { [k: string]: string; static [k: string]: number }',
		'export class C { static [k: string]: number; [k: string]: boolean; [k: string]: number }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const ts2374 = result.output.split('\n').filter((line) => line.includes('error TS2374'));
	expect(ts2374.map((line) => line.slice(0, line.indexOf(':')))).toEqual([
		`layout.tsrx(6,${lines[2].indexOf('[k: string]: boolean') + 1})`,
		`layout.tsrx(6,${lines[2].lastIndexOf('[k: string]') + 1})`,
	]);
});

it('reports errors on this in a generated generator in place in .tsrx files (#261)', () => {
	const lines = [
		'type Output = Generator<unknown, unknown, string>;',
		"export class Field { label = 'a'; *render(bag: object): Output { return bag ? <input {...bag} ref={() => {}} title={yield this.label} /> : null; } }",
		"export class Wrong { label = 'a'; *render(bag: object): Output { return bag ? <input {...bag} ref={() => {}} tabIndex={this.label} title={yield this.other} /> : null; } }",
		'export function* untyped(bag: object): Output { return bag ? <input {...bag} ref={() => {}} title={(yield this.label) + this.other} /> : null; }',
		"export class Typed { *render(kind: number): Output { return @switch (kind) { @case 1: { yield 1; let a: this['missing']; <p /> } }; } }",
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = result.output
		.split('\n')
		.filter((line) => /^layout\.tsrx\((?:[4-9])/.test(line))
		.map((line) => line.replace(/^(.*?: error TS\d+):.*$/, '$1'));
	expect(at).toEqual([
		`layout.tsrx(6,${lines[2].indexOf('tabIndex') + 1}): error TS2322`,
		`layout.tsrx(6,${lines[2].indexOf('other') + 1}): error TS2339`,
		`layout.tsrx(7,${lines[3].indexOf('this') + 1}): error TS2683`,
		`layout.tsrx(7,${lines[3].lastIndexOf('this') + 1}): error TS2683`,
		`layout.tsrx(8,${lines[4].indexOf("this['missing']") + 1}): error TS2536`,
	]);
});

it('reports errors on a bare this in .tsrx files', () => {
	const line =
		'export function readValue() { return this; } class Base {} export class Derived extends Base { constructor() { this; super(); } }';
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${line}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	expect(result.output).toContain(
		`layout.tsrx(4,${line.indexOf('this') + 1}): error TS2683: 'this' implicitly has type 'any' because it does not have a type annotation.`,
	);
	expect(result.output).toContain(
		`layout.tsrx(4,${line.lastIndexOf('this') + 1}): error TS17009: 'super' must be called before accessing 'this' in the constructor of a derived class.`,
	);
});

// Two CLI runs, emit then consume.
it(
	'leaves the editor-only platform globals out of emitted declarations',
	{ timeout: 60_000 },
	() => {
		const source =
			"export function value() {\n\tif (import.meta.env.platform.web) {\n\t\treturn 'web';\n\t}\n\treturn 'native';\n}\n";
		// An authored global augmentation stays in the declaration output.
		fs.writeFileSync(
			path.join(workspace, 'a.tsrx'),
			`${source}declare global {\n\tinterface Window {\n\t\tapp: string;\n\t}\n}\n`,
		);
		fs.writeFileSync(path.join(workspace, 'b.tsrx'), source);
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.emit.json'),
			JSON.stringify({
				extends: './tsconfig.json',
				tsrx: { platform: 'web' },
				compilerOptions: {
					declaration: true,
					emitDeclarationOnly: true,
					outDir: 'dist',
					skipLibCheck: false,
				},
				include: ['a.tsrx', 'b.tsrx'],
			}),
		);
		const emitted = run_cli('native', ['-p', 'tsconfig.emit.json']);
		expect(emitted.output).toBe('');
		expect(emitted.status).toBe(0);
		const declaration = fs.readFileSync(path.join(workspace, 'dist', 'a.d.ts'), 'utf8');
		expect(declaration).toContain('export declare function value()');
		expect(declaration).toContain('interface Window');
		expect(declaration).not.toContain('ImportMeta');
		expect(fs.readFileSync(path.join(workspace, 'dist', 'b.d.ts'), 'utf8')).not.toContain(
			'declare global',
		);

		fs.writeFileSync(
			path.join(workspace, 'consumer.ts'),
			"import { value as a } from './dist/a.js';\nimport { value as b } from './dist/b.js';\nexport const result = [a(), b()];\n",
		);
		fs.writeFileSync(
			path.join(workspace, 'tsconfig.consume.json'),
			JSON.stringify({
				compilerOptions: {
					module: 'ESNext',
					moduleResolution: 'Bundler',
					target: 'ES2022',
					strict: true,
					skipLibCheck: false,
					types: [],
					noEmit: true,
				},
				include: ['consumer.ts'],
			}),
		);
		const consumed = spawnSync(
			process.execPath,
			[tsc_path, '-p', 'tsconfig.consume.json', '--pretty', 'false'],
			{ cwd: workspace, encoding: 'utf8', timeout: 30_000 },
		);
		expect(consumed.stdout + consumed.stderr).toBe('');
		expect(consumed.status).toBe(0);
	},
);

it('gives .tsrx files the module format of their own project in a solution build', () => {
	// `-b` creates every project's program with one compiler host, and the
	// Bundler project builds before the NodeNext one.
	/** @param {string} name @param {string} module @param {string} file @param {string} source */
	const add_project = (name, module, file, source) => {
		fs.mkdirSync(path.join(workspace, name));
		fs.writeFileSync(
			path.join(workspace, name, 'tsconfig.json'),
			JSON.stringify({
				tsrx: { compiler: '@tsrx/preact' },
				compilerOptions: {
					composite: true,
					outDir: 'dist',
					module,
					moduleResolution: module === 'NodeNext' ? 'NodeNext' : 'Bundler',
					target: 'ES2022',
					strict: true,
					skipLibCheck: true,
					types: [],
				},
				include: [file],
			}),
		);
		fs.writeFileSync(path.join(workspace, name, file), source);
	};
	add_project('bundler', 'ESNext', 'index.ts', 'export const value = 1;\n');
	add_project('nodenext', 'NodeNext', 'meta.tsrx', 'export const url = import.meta.url;\n');
	fs.writeFileSync(
		path.join(workspace, 'tsconfig.json'),
		JSON.stringify({ files: [], references: [{ path: './bundler' }, { path: './nodenext' }] }),
	);

	const result = run_cli('native', ['-b', 'tsconfig.json']);
	expect(result.output).toBe('');
	expect(result.status).toBe(0);
});

it('reports errors that start at a yield, a rest parameter or a nested export as namespace in .tsrx files', () => {
	const lines = [
		'export function* plain() { const value = yield 1; return value; }',
		'export function bad(...args: number) {} export class K { m(...args: number) {} }',
		'export function List<T>(...items: T) @{ <ul /> }',
		'function nested() { export as namespace A; }',
		'export function* View() @{ @if (yield 1) { <div /> } }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {number} */ offset) =>
		`layout.tsrx(${index + 4},${offset + 1})`;
	for (const index of [0, 4]) {
		expect(result.output).toContain(
			`${at(index, lines[index].indexOf('yield'))}: error TS7057: 'yield' expression implicitly results in an 'any' type because its containing generator lacks a return-type annotation.`,
		);
	}
	for (const [index, offset] of [
		[1, lines[1].indexOf('...')],
		[1, lines[1].lastIndexOf('...')],
		[2, lines[2].indexOf('...')],
	]) {
		expect(result.output).toContain(
			`${at(index, offset)}: error TS2370: A rest parameter must be of an array type.`,
		);
	}
	expect(result.output).toContain(
		`${at(3, lines[3].indexOf('export'))}: error TS1316: Global module exports may only appear at top level.`,
	);
});

it('reports unreachable code on a statement that ends with an element in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	fs.writeFileSync(config_path, JSON.stringify(config));
	const lines = [
		'let x: unknown; declare function foo(): void;',
		'export function a() { return; x = <div></div>; }',
		'export function b() { return; x = <br />; }',
		'export function c() { return; true ? <div /> : <span />; }',
		'export function d() { return; foo(); }',
		'export function e() {',
		'\treturn;',
		'\tx = <span>x</span>',
		'}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	for (const [index, text] of /** @type {const} */ ([
		[1, 'x ='],
		[2, 'x ='],
		[3, 'true'],
		[4, 'foo'],
		[7, 'x ='],
	])) {
		expect(result.output).toContain(
			`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1}): error TS7027: Unreachable code detected.`,
		);
	}
});

it('reports unreachable code on a return of an element in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	fs.writeFileSync(config_path, JSON.stringify(config));
	// Preact's output hoists a static element out of the `return` (#1324).
	const lines = [
		'let x: unknown;',
		'export function b() { return; return <div></div>; }',
		'export function c() { return; return <br />; }',
		'export function h() { return; return <div>{String(x)}</div>; }',
		'export function i() { return; return <div></div> }',
		'export class C { m() { return; return <b />; } }',
		'export function l() { return; return <><i /><b /></>; }',
		'export function j() {',
		'\treturn;',
		'\treturn <div></div>;',
		'}',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const unreachable = result.output
		.split('\n')
		.filter((line) => line.includes('error TS7027'))
		.map((line) => line.slice(0, line.indexOf(':')));
	expect(unreachable).toEqual(
		[1, 2, 3, 4, 5, 6, 9].map(
			(index) => `layout.tsrx(${index + 4},${lines[index].lastIndexOf('return') + 1})`,
		),
	);
});

it('reports errors that start at a statement keyword or a binding pattern in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	config.compilerOptions.noUnusedLocals = true;
	fs.writeFileSync(config_path, JSON.stringify(config));
	const lines = [
		'let x: unknown; declare function foo(): void;',
		'export function a() @{ const { p, q } = { p: 1, q: 2 }; <p /> }',
		'export function b() { const p = 1, q = 2; }',
		'export function c() { if (typeof x === "strng") {} }',
		'export function d() { return; const y = 1; }',
		'export function e() { return; let y = 1, z = 2; }',
		'export function f() { return; if (x) {} }',
		'export function g() { return; while (x) {} }',
		'export function h() { return; throw 1; }',
		'export function i() { return; try {} finally {} }',
		'export function j() { return; do {} while (x); }',
		'export function k() { return; debugger; }',
		'export function l() { return; typeof x; }',
		'export function m() { return; return 1; }',
		'export function n() { return; new Date(); }',
		'export function o() { return; switch (x) {} }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	expect(result.output).toContain(
		`${at(1, '{ p')}: error TS6198: All destructured elements are unused.`,
	);
	expect(result.output).toContain(`${at(2, 'const')}: error TS6199: All variables are unused.`);
	expect(result.output).toContain(`${at(5, 'let')}: error TS6199: All variables are unused.`);
	expect(result.output).toContain(
		`${at(3, 'typeof')}: error TS2367: This comparison appears to be unintentional`,
	);
	for (const [index, text] of /** @type {const} */ ([
		[4, 'const'],
		[5, 'let'],
		[6, 'if'],
		[7, 'while'],
		[8, 'throw'],
		[9, 'try'],
		[10, 'do'],
		[11, 'debugger'],
		[12, 'typeof'],
		[13, 'return 1'],
		[14, 'new'],
		[15, 'switch'],
	])) {
		expect(result.output).toContain(`${at(index, text)}: error TS7027: Unreachable code detected.`);
	}
});

it('reports unreachable code in a for (;;) body and an unreachable for (;;) in place in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	fs.writeFileSync(config_path, JSON.stringify(config));
	// The printer writes `for (; ; )` and adds a blank line after `return;`.
	const lines = [
		'declare function foo(): void;',
		'export function a() {',
		'\tfor (;;) {',
		'\t\treturn;',
		'\t\tbreak;',
		'\t}',
		'}',
		'export function b() { for (;;) { return; foo(); } }',
		'export function c() { outer: for (;;) { for (;;) { return; break outer; } } }',
		'export function d() { return; for (;;) {} }',
		'export function e() { return; for (;;); }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	for (const [index, text] of /** @type {const} */ ([
		[4, 'break'],
		[7, 'foo'],
		[8, 'break'],
		[9, 'for'],
		[10, 'for'],
	])) {
		expect(result.output).toContain(`${at(index, text)}: error TS7027: Unreachable code detected.`);
	}
});

it('reports unreachable code in a for…of or for…in body and an unreachable loop in place in .tsrx files', () => {
	const config_path = path.join(workspace, 'tsconfig.json');
	const config = JSON.parse(fs.readFileSync(config_path, 'utf8'));
	config.compilerOptions.allowUnreachableCode = false;
	fs.writeFileSync(config_path, JSON.stringify(config));
	// The printer adds a blank line after `return;` and splits a one-line body.
	const lines = [
		'declare function foo(): void; declare const xs: number[]; declare const o: { a: number };',
		'export function a() {',
		'\tfor (const x of xs) {',
		'\t\treturn;',
		'\t\tfoo();',
		'\t}',
		'}',
		'export function b() { for (const k in o) { return; foo(); } }',
		'export function c() { for (const x of xs) { return; foo(); } }',
		'export function d() { return; for (const x of xs) {} }',
		'export function e() { return; for (const k in o); }',
	];
	fs.appendFileSync(path.join(workspace, 'layout.tsrx'), `${lines.join('\n')}\n`);
	const result = run_cli('native');
	expect(result.status).toBe(2);
	const at = (/** @type {number} */ index, /** @type {string} */ text) =>
		`layout.tsrx(${index + 4},${lines[index].indexOf(text) + 1})`;
	for (const [index, text] of /** @type {const} */ ([
		[4, 'foo'],
		[7, 'foo'],
		[8, 'foo'],
		[9, 'for'],
		[10, 'for'],
	])) {
		expect(result.output).toContain(`${at(index, text)}: error TS7027: Unreachable code detected.`);
	}
});
