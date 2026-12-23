/** @import * as AST from 'estree' */
/** @import { BaseCompileOptions, CompileError, CompileResult, ParseOptions, VolarMappingsResult } from '@tsrx/core/types' */
/** @import { NonEmptyString } from '@tsrx/core/types/helpers' */

import {
	analyzeTsrx,
	createVolarMappingsResult,
	dedupeMappings,
	hasPlatformNamespace,
	lowerComponents,
	parseModule,
	specializePlatform,
	withPlatformTypes,
} from '@tsrx/core';
import { live_props, transform } from './transform.js';

export { isRefProp } from './ref.js';

/**
 * Parse tsrx-vue source code to an ESTree AST.
 * @template {string} T
 * @param {string} source
 * @param {NonEmptyString<T>} filename
 * @param {ParseOptions} [options]
 * @returns {AST.Program}
 */
export function parse(source, filename, options) {
	return parseModule(source, filename, options);
}

/**
 * Compile tsrx-vue source code to a TSX module suitable for consumption by
 * vue-jsx-vapor or another Vue JSX transform.
 *
 * @template {string} T
 * @param {string} source
 * @param {NonEmptyString<T>} filename
 * @param {BaseCompileOptions} [options]
 * @returns {CompileResult}
 */
export function compile(source, filename, options) {
	const errors = /** @type {CompileError[]} */ ([]);
	const comments = /** @type {AST.CommentWithLocation[]} */ ([]);
	const collect = !!(options?.collect || options?.loose);
	let ast = parseModule(
		source,
		filename,
		collect ? { collect: true, loose: !!options?.loose, errors, comments } : undefined,
	);
	ast = specializePlatform(
		ast,
		options?.platform,
		filename,
		collect ? { errors, comments } : undefined,
	);
	ast = lowerComponents(ast, filename, {
		liveProps: live_props,
		errors: collect ? errors : undefined,
		comments,
	});
	const analysis = analyzeTsrx(
		ast,
		filename,
		collect
			? { collect: true, loose: !!options?.loose, strict: !!options?.strict, errors, comments }
			: options?.strict
				? { strict: true }
				: undefined,
	);
	const { ast: _ast, ...result } = transform(
		ast,
		source,
		filename,
		collect ? { ...options, collect: true, loose: !!options?.loose, errors, comments } : options,
		analysis,
	);
	return { ...result, errors };
}

/**
 * Compile tsrx-vue source to virtual TSX plus Volar mappings for editor tooling.
 *
 * @template {string} T
 * @param {string} source
 * @param {NonEmptyString<T>} filename
 * @param {ParseOptions & BaseCompileOptions} [options]
 * @returns {VolarMappingsResult}
 */
export function compile_to_volar_mappings(source, filename, options) {
	const errors = /** @type {CompileError[]} */ ([]);
	const comments = /** @type {AST.CommentWithLocation[]} */ ([]);
	let ast = parseModule(source, filename, {
		...options,
		collect: true,
		loose: !!options?.loose,
		preserveParens: true,
		keywordTokens: true,
		errors,
		comments,
	});
	const uses_platform_flags = hasPlatformNamespace(ast);
	ast = specializePlatform(ast, options?.platform, filename, { errors, comments });
	ast = lowerComponents(ast, filename, {
		typeOnly: true,
		liveProps: live_props,
		errors,
		comments,
	});
	analyzeTsrx(ast, filename, {
		collect: true,
		loose: !!options?.loose,
		strict: !!options?.strict,
		typeOnly: true,
		errors,
		comments,
	});
	const transformed = transform(ast, source, filename, {
		...options,
		collect: true,
		loose: !!options?.loose,
		typeOnly: true,
		errors,
		comments,
	});
	const result = createVolarMappingsResult({
		ast: transformed.ast,
		ast_from_source: ast,
		source,
		generated_code: transformed.code,
		source_map: transformed.map,
		errors,
	});

	const deduped = {
		...result,
		mappings: dedupeMappings(result.mappings),
	};
	return uses_platform_flags
		? withPlatformTypes(deduped, options?.platform, transformed.ast)
		: deduped;
}
