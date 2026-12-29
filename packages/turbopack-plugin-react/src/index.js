/** @import { Platform, RuntimeImportMode } from '@tsrx/react' */

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePlatform } from '@tsrx/core';
import { resolveBuildPlatform } from '@tsrx/core/config';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TURBOPACK_JS_LOADER = path.join(__dirname, 'loader.js');
const TURBOPACK_CSS_LOADER = path.join(__dirname, 'css-loader.js');
const TURBOPACK_PLATFORM_LOADER = path.join(__dirname, 'platform-loader.js');
const TURBOPACK_CLIENT_BOUNDARY_LOADER = path.join(__dirname, 'client-boundary-loader.js');
const DEFAULT_RESOLVE_EXTENSIONS = ['.tsrx', '.tsx', '.ts', '.jsx', '.js', '.mjs', '.json'];
const CSS_QUERY = '?tsrx-css&lang.css';
const CLIENT_QUERY = '?tsrx-client&lang.tsx';
// Whitespace and comments between the tokens of a directive prologue.
const PROLOGUE_GAP = String.raw`(?:\s|\/\/[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*`;
// A directive string, which may contain escapes.
const DIRECTIVE_STRING = String.raw`(?:'(?:[^'\\\n]|\\[\s\S])*'|"(?:[^"\\\n]|\\[\s\S])*")`;
// A `'use client'` directive in the directive prologue, after any comments
// and other directives. The client boundary loader checks the parsed module.
const CLIENT_DIRECTIVE = new RegExp(
	`^${PROLOGUE_GAP}(?:${DIRECTIVE_STRING}${PROLOGUE_GAP}(?:;${PROLOGUE_GAP})?)*(?:'use client'|"use client")`,
);
const PLATFORM_SOURCE_GLOBS = [
	'*.js',
	'*.jsx',
	'*.mjs',
	'*.cjs',
	'*.ts',
	'*.tsx',
	'*.mts',
	'*.cts',
];

/**
 * @typedef {{
 * 	turbopack?: {
 * 		root?: string,
 * 		rules?: Record<string, any>,
 * 		resolveAlias?: Record<string, any>,
 * 		resolveExtensions?: string[],
 * 		debugIds?: boolean,
 * 	},
 * 	typescript?: { tsconfigPath?: string },
 * 	[key: string]: any,
 * }} NextTurbopackConfig
 */

/**
 * @typedef {{ runtimeImports?: RuntimeImportMode, platform?: Platform, tsconfig?: string }} TsrxReactTurbopackOptions
 */

/**
 * `cssDataUrl` makes the JS loader import a module's CSS as a `data:` URL
 * instead of from the sibling CSS resource.
 *
 * @typedef {TsrxReactTurbopackOptions & { cssDataUrl?: boolean }} LoaderOptions
 */

/** @param {LoaderOptions} options @returns {LoaderOptions} */
function normalize_options(options) {
	return { ...options, platform: validatePlatform(options.platform) };
}

/**
 * @param {LoaderOptions} [options]
 * @returns {{ condition: { all: any[] }, loaders: Array<string | { loader: string, options: LoaderOptions }>, as: string }}
 */
export function create_tsrx_react_turbopack_rule(options = {}) {
	options = normalize_options(options);
	const loaders = [with_loader_options(TURBOPACK_JS_LOADER, options)];
	if (options.platform !== undefined) {
		// Webpack-compatible loaders execute right-to-left: compile TSRX first,
		// then replace flags that intentionally remain in runtime expressions.
		loaders.unshift({ loader: TURBOPACK_PLATFORM_LOADER, options: { platform: options.platform } });
	}
	return {
		condition: {
			all: [{ not: 'foreign' }, { not: { query: CSS_QUERY } }],
		},
		loaders,
		as: '*.tsx',
	};
}

/**
 * Next turns a `'use client'` module into a client reference that imports
 * `./<file name>`, and for a renamed module that is the renamed name, such as
 * `./App.tsrx.tsx`, which does not exist. This rule renames the module to
 * `App.tsrx?tsrx-client&lang.tsx` instead, so the client reference resolves
 * to `App.tsrx` with the client query. The renamed module re-exports that
 * compiled module, so the client reference and direct imports from client
 * modules share one module instance.
 *
 * @returns {{ condition: { all: any[] }, loaders: string[], as: string }}
 */
export function create_tsrx_react_turbopack_client_rule() {
	return {
		condition: {
			all: [
				{ not: 'foreign' },
				{ not: { query: CSS_QUERY } },
				{ not: { query: CLIENT_QUERY } },
				{ content: CLIENT_DIRECTIVE },
			],
		},
		loaders: [TURBOPACK_CLIENT_BOUNDARY_LOADER],
		as: `*${CLIENT_QUERY}`,
	};
}

/**
 * @param {TsrxReactTurbopackOptions} [options]
 * @returns {{ condition: { all: any[] }, loaders: Array<string | { loader: string, options: TsrxReactTurbopackOptions }>, as: string }}
 */
export function create_tsrx_react_turbopack_css_rule(options = {}) {
	options = normalize_options(options);
	return {
		condition: {
			all: [{ not: 'foreign' }, { query: CSS_QUERY }],
		},
		loaders: [with_loader_options(TURBOPACK_CSS_LOADER, options)],
		// Renaming the module to `*.css` (instead of setting `type: 'css'`) routes
		// it through Next's own CSS rule, which links the stylesheet into the page
		// when a server component imports it.
		as: '*.css',
	};
}

/**
 * Preserve the original string loader shape unless the caller has compiler
 * options that Turbopack needs to pass into the loader. Next rejects options
 * that JSON does not preserve, such as `platform: undefined`.
 *
 * @param {string} loader
 * @param {LoaderOptions} options
 * @returns {string | { loader: string, options: LoaderOptions }}
 */
function with_loader_options(loader, options) {
	return options.runtimeImports === undefined &&
		options.platform === undefined &&
		!options.cssDataUrl
		? loader
		: { loader, options: JSON.parse(JSON.stringify(options)) };
}

/**
 * Whether Next runs from a project folder with an `app` folder, which can also
 * be in `src`. Next does not tell a config where the project is, and commands
 * such as `next build ./web` run from another folder, so a folder without a
 * Next config is not taken for the project.
 *
 * @returns {boolean}
 */
function has_app_dir() {
	const root = process.cwd();
	return (
		// On a disk that ignores case, `src/App` exists as `src/app` too.
		['.', 'src'].some(
			(dir) =>
				existsSync(path.join(root, dir, 'app')) &&
				readdirSync(path.join(root, dir)).includes('app'),
		) && readdirSync(root).some((name) => name.startsWith('next.config.'))
	);
}

/** @param {TsrxReactTurbopackOptions} options */
function create_platform_rule(options) {
	return {
		condition: { all: [{ not: 'foreign' }] },
		loaders: [{ loader: TURBOPACK_PLATFORM_LOADER, options: { platform: options.platform } }],
	};
}

/**
 * @param {string[] | undefined} resolve_extensions
 * @returns {string[]}
 */
function merge_resolve_extensions(resolve_extensions) {
	const merged = resolve_extensions ? [...resolve_extensions] : [...DEFAULT_RESOLVE_EXTENSIONS];
	if (!merged.includes('.tsrx')) {
		merged.unshift('.tsrx');
	}
	return merged;
}

/**
 * @param {any} existing_rule
 * @param {TsrxReactTurbopackOptions} options
 * @returns {any}
 */
function merge_tsrx_rule(existing_rule, options) {
	const rules = [
		// Renames the module, so it must run before the compile rule.
		create_tsrx_react_turbopack_client_rule(),
		// Without an `app` folder, Next rejects global CSS imported outside
		// `pages/_app`, unless it is a `data:` URL. The App Router links that CSS
		// too, but source maps and CSS errors then name a hash instead of the file.
		create_tsrx_react_turbopack_rule(has_app_dir() ? options : { ...options, cssDataUrl: true }),
		create_tsrx_react_turbopack_css_rule(options),
	];
	if (!existing_rule) return rules;
	return Array.isArray(existing_rule) ? [...rules, ...existing_rule] : [...rules, existing_rule];
}

/**
 * Merge the Turbopack settings needed for `.tsrx` React modules into a Next.js
 * config object.
 *
 * The helper installs loader-backed `*.tsrx` rules that compile TSRX to TSX,
 * route component-local `<style>` blocks through a sibling virtual CSS import
 * (a `data:` URL import in a project without an `app` folder), give
 * `'use client'` modules a client boundary module Next can reference, and then
 * hand the TSX output back to Turbopack so Next's React pipeline can finish the
 * JSX transform.
 *
 * @param {NextTurbopackConfig} [next_config]
 * @param {TsrxReactTurbopackOptions} [options]
 * @returns {NextTurbopackConfig}
 */
export function tsrxReactTurbopack(next_config = {}, options = {}) {
	options = normalize_options(options);
	const turbopack = next_config.turbopack ?? {};
	options.platform = resolveBuildPlatform({
		root: turbopack.root ?? process.cwd(),
		tsconfig: options.tsconfig ?? next_config.typescript?.tsconfigPath,
		platform: options.platform,
		integration: '@tsrx/turbopack-plugin-react',
	});
	const rules = { ...(turbopack.rules ?? {}) };
	rules['*.tsrx'] = merge_tsrx_rule(rules['*.tsrx'], options);
	if (options.platform !== undefined) {
		for (const glob of PLATFORM_SOURCE_GLOBS) {
			const platform_rule = create_platform_rule(options);
			const existing_rule = rules[glob];
			rules[glob] = existing_rule
				? Array.isArray(existing_rule)
					? [platform_rule, ...existing_rule]
					: [platform_rule, existing_rule]
				: platform_rule;
		}
	}

	return {
		...next_config,
		turbopack: {
			...turbopack,
			rules,
			resolveExtensions: merge_resolve_extensions(turbopack.resolveExtensions),
		},
	};
}

export default tsrxReactTurbopack;
