/** @import { Platform, RuntimeImportMode } from '@tsrx/react' */

import path from 'node:path';
import { compile } from '@tsrx/react';

const CSS_QUERY = '?tsrx-css&lang.css';

/**
 * Appends an import of the sibling virtual CSS resource, or of a `data:` URL
 * that holds the CSS. It goes after the module's own imports so the stylesheets
 * of imported themes are added to the graph first and a rule in the applying
 * module wins at equal specificity. Top-level directives such as `'use client'`
 * stay first, and nothing above the import moves, so the compiler's source map
 * still applies. The sibling specifier is relative because Turbopack does not
 * resolve absolute import paths.
 *
 * @param {string} code
 * @param {string} css
 * @param {string} resource_path
 * @param {boolean} [css_data_url]
 * @returns {string}
 */
function append_css_import(code, css, resource_path, css_data_url) {
	const specifier = css_data_url
		? `data:text/css;base64,${Buffer.from(css).toString('base64')}`
		: `./${path.basename(resource_path)}${CSS_QUERY}`;
	return `${code}\nimport ${JSON.stringify(specifier)};\n`;
}

/**
 * @typedef {{
 * 	resourcePath: string,
 * 	getOptions?: () => { runtimeImports?: RuntimeImportMode, platform?: Platform, cssDataUrl?: boolean },
 * 	async: () => (err: unknown, output?: string | null, map?: unknown) => void,
 * }} LoaderContext
 */

/**
 * Compile `.tsrx` files to TSX for consumption by Turbopack's built-in
 * TypeScript/React pipeline. When a component-local `<style>` block is
 * present, append an import of a sibling virtual CSS resource that is handled
 * by the Turbopack config helper's query-targeted CSS rule. With `cssDataUrl`,
 * import the CSS as a `data:` URL instead.
 *
 * @this {LoaderContext}
 * @param {string} source
 * @returns {void}
 */
export default function tsrx_react_turbopack_loader(source) {
	const callback = this.async();

	try {
		const { cssDataUrl, ...options } = this.getOptions?.() ?? {};
		const { code, map, css } = compile(source, this.resourcePath, options);
		const output = css ? append_css_import(code, css, this.resourcePath, cssDataUrl) : code;

		callback(null, output, /** @type {any} */ (map ?? undefined));
	} catch (/** @type {any} */ err) {
		callback(err);
	}
}
