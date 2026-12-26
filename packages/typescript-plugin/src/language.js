/** @import * as AST from 'estree'; */
/** @import {CompileError, CodeMapping} from '@tsrx/core/types' */

/** @typedef {import('./transform.js').TSRXCompilerModule} TSRXCompilerModule */
/** @typedef {import('./transform.js').TsrxTransformResult} TsrxTransformResult */
/** @typedef {import('./transform.js').EmbeddedRegion} EmbeddedRegion */

/** @typedef {Map<string, CodeMapping>} CachedMappings */
/** @typedef {import('typescript').CompilerOptions} CompilerOptions */
/** @typedef {import('@volar/language-core').IScriptSnapshot} IScriptSnapshot */
/** @typedef {import('@volar/language-core').VirtualCode} VirtualCode */
/** @typedef {string | { fsPath: string }} ScriptId */
// Side-effect import: augments @volar/language-core's LanguagePlugin with the `typescript` field.
/** @typedef {typeof import('@volar/typescript')} _VolarTypeScriptAugmentation */
/** @typedef {import('./consumer-compiler.js').CompilerResolutionOptions} CompilerResolutionOptions */
/** @typedef {import('@volar/language-core').LanguagePlugin<ScriptId, VirtualCode>} TsrxLanguagePlugin */

/** @typedef {InstanceType<typeof import('./language.js')["TSRXVirtualCode"]>} TSRXVirtualCodeInstance */

import { forEachEmbeddedCode } from '@volar/language-core';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import {
	reset_consumer_compiler_resolution_caches,
	resolve_consumer_compiler_for_file,
	resolve_consumer_platform_for_file,
	resolve_consumer_strict_for_file,
} from './consumer-compiler.js';
import { NODE_CONFIG_HOST } from './config-host.js';
import { extract_css_regions, transform_tsrx } from './transform.js';
import { createLogging, DEBUG } from './utils.js';

const require = createRequire(import.meta.url);
const root_dirname = path.dirname(fileURLToPath(import.meta.url));

const { log, logWarning, logError } = createLogging('[TSRX Language]');
export const TSRX_EXTENSIONS = ['.tsrx'];
/**
 * `[package name, package directory parts, supported extensions, package hints, entry candidates?]`.
 * Entry candidates are relative to the package directory and are probed in order,
 * so a package that ships both a build output and its sources lists the published
 * layout first.
 * @typedef {[string, string[], string[], string[], string[][]?]} CompilerCandidate
 */
/** @type {CompilerCandidate[]} */
export const COMPILER_CANDIDATES = [
	[
		'@tsrx/ripple',
		['node_modules', '@tsrx', 'ripple'],
		['.tsrx'],
		['@tsrx/ripple', 'ripple', '@ripple-ts/vite-plugin'],
	],
	[
		'@tsrx/react',
		['node_modules', '@tsrx', 'react'],
		['.tsrx'],
		['@tsrx/react', '@tsrx/vite-plugin-react'],
	],
	[
		'@tsrx/solid',
		['node_modules', '@tsrx', 'solid'],
		['.tsrx'],
		['@tsrx/solid', '@tsrx/vite-plugin-solid'],
	],
	[
		'@tsrx/preact',
		['node_modules', '@tsrx', 'preact'],
		['.tsrx'],
		['@tsrx/preact', '@tsrx/vite-plugin-preact'],
	],
	[
		'@tsrx/vue',
		['node_modules', '@tsrx', 'vue'],
		['.tsrx'],
		['@tsrx/vue', '@tsrx/vite-plugin-vue'],
	],
	[
		'@tsrx/hono',
		['node_modules', '@tsrx', 'hono'],
		['.tsrx'],
		['@tsrx/hono', '@tsrx/vite-plugin-hono'],
	],
	[
		'octane',
		['node_modules', 'octane'],
		['.tsrx'],
		['octane', '@octanejs/vite-plugin'],
		// Published `octane` releases only ship `dist/` and expose the compiler as
		// `octane/compiler/volar`; the `src/` layout is kept for source checkouts.
		[
			['dist', 'compiler', 'volar.js'],
			['src', 'compiler', 'volar.js'],
		],
	],
];

/** @type {string[][]} */
const DEFAULT_COMPILER_ENTRY_CANDIDATES = [['src', 'index.js']];

/**
 * @param {string} file_name
 * @returns {boolean}
 */
export function is_tsrx_file(file_name) {
	return TSRX_EXTENSIONS.some((extension) => file_name.endsWith(extension));
}

/**
 * Tokenize enough of a source text to find member chains: comments and
 * string literals are skipped, template literals contribute only their
 * `${...}` expressions, and every identifier, `.` and `?.` is a token.
 * It tokenizes independently of any grammar, so partially authored TSRX and
 * template syntax (`@{`, `@if`) are fine.
 * @param {string} source
 * @returns {Array<{ kind: 'word' | 'dot' | 'question-dot' | 'other', text: string }>}
 */
function tokenize_member_chains(source) {
	/** @type {Array<{ kind: 'word' | 'dot' | 'question-dot' | 'other', text: string }>} */
	const tokens = [];
	const length = source.length;
	let index = 0;
	/** Brace depth at which each open template substitution started, innermost last. */
	/** @type {number[]} */
	const template_braces = [];
	let brace_depth = 0;

	/** Skip template text from `index` to the closing backtick or the next substitution. */
	function skip_template_text() {
		while (index < length && source[index] !== '`') {
			if (source[index] === '\\') {
				index += 2;
				continue;
			}
			if (source[index] === '$' && source[index + 1] === '{') {
				template_braces.push(brace_depth);
				index += 2;
				return;
			}
			index += 1;
		}
		if (index < length) index += 1;
	}

	while (index < length) {
		const char = source[index];
		const next = source[index + 1];
		if (/\s/.test(char)) {
			index += 1;
		} else if (char === '/' && next === '/') {
			while (index < length && source[index] !== '\n') index += 1;
		} else if (char === '/' && next === '*') {
			const end = source.indexOf('*/', index + 2);
			index = end < 0 ? length : end + 2;
		} else if (char === '"' || char === "'") {
			index += 1;
			while (index < length && source[index] !== char && source[index] !== '\n') {
				if (source[index] === '\\') index += 1;
				index += 1;
			}
			index += 1;
		} else if (char === '`') {
			index += 1;
			skip_template_text();
		} else if (
			char === '}' &&
			template_braces.length > 0 &&
			template_braces[template_braces.length - 1] === brace_depth
		) {
			// The substitution closed: back into the template literal's text.
			template_braces.pop();
			index += 1;
			skip_template_text();
		} else if (/[A-Za-z_$]/.test(char)) {
			let end = index + 1;
			while (end < length && /[\w$]/.test(source[end])) end += 1;
			tokens.push({ kind: 'word', text: source.slice(index, end) });
			index = end;
		} else if (char === '?' && next === '.') {
			tokens.push({ kind: 'question-dot', text: '?.' });
			index += 2;
		} else if (char === '.') {
			tokens.push({ kind: 'dot', text: '.' });
			index += 1;
		} else {
			if (char === '{') brace_depth += 1;
			else if (char === '}') brace_depth -= 1;
			tokens.push({ kind: 'other', text: char });
			index += 1;
		}
	}
	return tokens;
}

/**
 * Detect exact platform property paths (`import.meta.env.platform.web` and
 * the `ios` and `android` twins) without matching comments or string
 * literals, and without TypeScript's scanner so the native path needs no
 * TypeScript.
 *
 * @param {string} source
 * @param {unknown} [_typescript] Accepted for older callers; unused.
 * @returns {boolean}
 */
export function source_uses_platform_flag(source, _typescript) {
	const tokens = tokenize_member_chains(source);
	const prefix = ['import', '.', 'meta', '.', 'env', '.', 'platform', '.'];
	for (let index = 0; index + prefix.length < tokens.length; index += 1) {
		if (
			index > 0 &&
			(tokens[index - 1].kind === 'dot' || tokens[index - 1].kind === 'question-dot')
		) {
			continue;
		}
		if (!prefix.every((text, offset) => tokens[index + offset].text === text)) continue;
		const name = tokens[index + prefix.length].text;
		if (name === 'web' || name === 'ios' || name === 'android') return true;
	}
	return false;
}

/**
 * @param {CompilerResolutionOptions} [options]
 * @returns {TsrxLanguagePlugin}
 */
export function getTsrxLanguagePlugin(options = {}) {
	log('Creating TSRX language plugin...');
	// `ts` is only needed by the TypeScript-facing parts of the plugin (the
	// classic path); the native backend creates the plugin without one.
	const typescript = options.ts;
	/** @type {CompilerResolutionOptions} */
	const compiler_resolution_options = {
		...options,
		configHost: options.configHost ?? NODE_CONFIG_HOST,
	};

	return {
		getLanguageId(fileNameOrUri) {
			const file_name =
				typeof fileNameOrUri === 'string'
					? fileNameOrUri
					: fileNameOrUri.fsPath.replace(/\\/g, '/');
			if (is_tsrx_file(file_name)) {
				log('Identified TSRX file:', file_name);
				return 'tsrx';
			}
		},
		createVirtualCode(fileNameOrUri, languageId, snapshot) {
			if (languageId === 'tsrx') {
				const file_name = normalizeFileNameOrUri(fileNameOrUri);
				const compiler = get_tsrx_compiler(file_name, compiler_resolution_options);
				if (!compiler) {
					logError(`TSRX compiler not found for file: ${file_name}`);
					return undefined;
				}
				log('Creating virtual code for:', file_name);
				try {
					return new TSRXVirtualCode(
						file_name,
						snapshot,
						compiler,
						(required) =>
							resolve_consumer_platform_for_file(file_name, {
								...compiler_resolution_options,
								requirePlatformResolution: required,
							}),
						() => resolve_consumer_strict_for_file(file_name, compiler_resolution_options),
					);
				} catch (err) {
					logError('Failed to create virtual code for:', file_name, ':', err);
					throw err;
				}
			}
			return undefined;
		},
		updateVirtualCode(fileNameOrUri, virtualCode, snapshot) {
			if (virtualCode instanceof TSRXVirtualCode) {
				log('Updating existing virtual code for:', virtualCode.fileName);
				virtualCode.update(snapshot);
				return virtualCode;
			}
			return undefined;
		},

		typescript: {
			extraFileExtensions: TSRX_EXTENSIONS.map((extension) => ({
				extension: extension.slice(1),
				isMixedContent: false,
				scriptKind: 7,
			})),
			// Extensionless specifiers (`./Card`, also `Card.web` through
			// `moduleSuffixes`) only get `.ts`/`.tsx`/`.d.ts`/`.js` probed by
			// TypeScript. Map each `.d.ts` probe back to a `.tsrx` source so a
			// bare import can resolve `Card.tsrx`/`Card.web.tsrx`; a real
			// `.d.ts` file still wins when it exists.
			resolveHiddenExtensions: true,
			/**
			 * @param {VirtualCode} tsrx_code
			 */
			getServiceScript(tsrx_code) {
				for (const code of forEachEmbeddedCode(tsrx_code)) {
					if (code.languageId === 'tsrx') {
						return {
							code,
							extension: '.tsx',
							scriptKind: 4,
						};
					}
				}
				return undefined;
			},
		},
	};
}

/**
 * @implements {VirtualCode}
 */
/**
 * File names (as TypeScript spells them) whose last TSRX compilation failed.
 * While a file is in this state its generated code is the raw source, so every
 * TypeScript diagnostic on it would be noise; the tsserver plugin (`index.js`)
 * drops them, as the classic language server's diagnostic filter does, and the
 * TSRX compile error is reported by the language server instead.
 * @type {Set<string>}
 */
export const files_with_fatal_compile_error = new Set();

/**
 * @param {string} file_name
 * @returns {boolean}
 */
export function has_fatal_compile_error(file_name) {
	return files_with_fatal_compile_error.has(normalize_file_name_key(file_name));
}

/**
 * @param {string} file_name
 * @returns {string}
 */
function normalize_file_name_key(file_name) {
	return file_name.replace(/\\/g, '/').toLowerCase();
}

export class TSRXVirtualCode {
	/** @type {string} */
	id = 'root';
	/** @type {string} */
	languageId = 'tsrx';
	/** @type {unknown[]} */
	codegenStacks = [];
	/** @type {TSRXCompilerModule} */
	tsrx;
	/** @type {((required: boolean) => 'web' | 'ios' | 'android' | undefined) | undefined} */
	platformProvider;
	/** @type {(() => boolean | undefined) | undefined} */
	strictProvider;
	/** @type {string} */
	generatedCode = '';
	/** @type {VirtualCode['embeddedCodes']} */
	embeddedCodes = [];
	/** @type {CodeMapping[]} */
	mappings = [];
	/** @type {CompileError[]} */
	fatalErrors = [];
	/** @type {CompileError[]} */
	usageErrors = [];
	/** @type {IScriptSnapshot} */
	snapshot;
	/** @type {IScriptSnapshot} */
	sourceSnapshot;
	/** @type {string} */
	originalCode = '';
	/** @type {AST.Program | null} */
	sourceAst = null;
	/**
	 * The `<script>` bodies of code (not data blocks) the transform appends to the
	 * generated TSX as blocks; empty while the file has a fatal compile error.
	 * @type {EmbeddedRegion[]}
	 */
	scriptRegions = [];
	/** @type {boolean} */
	isDotCompletionMode = false;
	/** @type {unknown[]} */
	diagnostics = [];
	/** @type {CachedMappings | null} */
	#mappingGenToSource = null;
	/** @type {CachedMappings | null} */
	#mappingSourceToGen = null;

	/**
	 * @param {string} file_name
	 * @param {IScriptSnapshot} snapshot
	 * @param {TSRXCompilerModule} tsrx
	 * @param {(required: boolean) => 'web' | 'ios' | 'android' | undefined} [platform_provider]
	 * @param {() => boolean | undefined} [strict_provider]
	 */
	constructor(file_name, snapshot, tsrx, platform_provider, strict_provider) {
		log('Initializing TSRXVirtualCode for:', file_name);

		this.fileName = file_name;
		this.tsrx = tsrx;
		this.platformProvider = platform_provider;
		this.strictProvider = strict_provider;
		this.snapshot = snapshot;
		this.sourceSnapshot = snapshot;
		this.originalCode = snapshot.getText(0, snapshot.getLength());

		// Validate the selected TSRX compiler.
		if (!tsrx || typeof tsrx.compile_to_volar_mappings !== 'function') {
			logError('Invalid TSRX compiler - missing compile_to_volar_mappings method');
			throw new Error('Invalid TSRX compiler');
		}

		this.update(snapshot);
	}

	/**
	 * @param {IScriptSnapshot} snapshot
	 * @returns {void}
	 */
	update(snapshot) {
		log('Updating virtual code for:', this.fileName);

		const newCode = snapshot.getText(0, snapshot.getLength());
		const changeRange = snapshot.getChangeRange(this.sourceSnapshot);
		this.sourceSnapshot = snapshot;

		// Only clear mapping index - don't update snapshot/originalCode yet
		this.#mappingGenToSource = null;
		this.#mappingSourceToGen = null;

		this.fatalErrors = [];
		this.usageErrors = [];
		this.sourceAst = null;
		this.scriptRegions = [];
		this.isDotCompletionMode = false;

		// Check if a single "." was typed using changeRange
		let isDotTyped = false;
		let dotPosition = -1;

		log('changeRange:', JSON.stringify(changeRange));

		if (changeRange) {
			const changeStart = changeRange.span.start;
			const changeEnd = changeStart + changeRange.span.length;
			const newEnd = changeStart + changeRange.newLength;

			// Get the old text (what was replaced) from originalCode
			const oldText = this.originalCode.substring(changeStart, changeEnd);
			// Get the new text (what replaced it) from newCode
			const newText = newCode.substring(changeStart, newEnd);

			log('Change details:');
			log('  Position:', changeStart, '-', changeEnd, '(length:', changeRange.span.length, ')');
			log('  Old text:', JSON.stringify(oldText));
			log('  New text:', JSON.stringify(newText), '(length:', changeRange.newLength, ')');

			// Check if a dot was added at the end of the new text
			if (newText.endsWith('.')) {
				// The dot is at position newEnd - 1
				// We need to check the character BEFORE the dot (inside the new text)
				const charBeforeDot = newEnd > 1 ? newCode[newEnd - 2] : '';
				log('  Char before dot:', JSON.stringify(charBeforeDot));

				if (/[$#_\u200C\u200D\p{ID_Continue}\)\]\}]/u.test(charBeforeDot)) {
					isDotTyped = true;
					dotPosition = newEnd - 1; // Position of the dot
					log('ChangeRange detected dot typed at position', dotPosition);
				}
			}
		}

		/** @type {TsrxTransformResult} */
		let result;
		try {
			const platform = this.platformProvider?.(source_uses_platform_flag(newCode));
			const strict = this.strictProvider?.();
			// If user typed a ".", compile without it and then stitch it back into
			// the generated output so completions can still resolve.
			if (isDotTyped && dotPosition >= 0) {
				this.isDotCompletionMode = true;
				const codeWithoutDot =
					newCode.substring(0, dotPosition) + newCode.substring(dotPosition + 1);

				log('Compiling without typed dot at position', dotPosition);
				result = transform_tsrx(this.tsrx, this.fileName, codeWithoutDot, { platform, strict });

				if (!result.fatalError && result.text && result.mappings.length > 0) {
					log('Compilation without dot successful');
					const insertedDotPosition = restore_typed_dot_in_transpiled_code(result, dotPosition);

					if (insertedDotPosition === null) {
						logWarning('Failed to restore typed dot into transpiled output');
					} else {
						log('Inserted typed dot at generated position', insertedDotPosition);
					}
				}
			} else {
				log('Compiling TSRX code...');
				result = transform_tsrx(this.tsrx, this.fileName, newCode, { platform, strict });
			}
		} catch (e) {
			// Platform resolution failed (invalid tsconfig): treat it like a compile failure.
			const error = /** @type {CompileError} */ (e);
			error.type = 'fatal';
			result = {
				text: '',
				mappings: [],
				cssRegions: [],
				scriptRegions: [],
				errors: [],
				fatalError: error,
				sourceAst: null,
				uncheckedRanges: [],
			};
		}

		if (result.fatalError) {
			logError('TSRX compilation failed for', this.fileName, ':', result.fatalError);
			this.fatalErrors.push(result.fatalError);
			files_with_fatal_compile_error.add(normalize_file_name_key(this.fileName));
		} else {
			log('Compilation successful, generated code length:', result.text.length);
			files_with_fatal_compile_error.delete(normalize_file_name_key(this.fileName));
		}

		this.originalCode = newCode;

		if (!result.fatalError && result.text) {
			// Successful compilation - update everything
			this.generatedCode = hashbang_as_comment(result.text);
			this.mappings = without_unchecked_ranges(result.mappings, result.uncheckedRanges);
			this.usageErrors = result.errors;
			this.sourceAst = result.sourceAst;
			this.scriptRegions = result.scriptRegions;

			if (result.cssRegions.length > 0) {
				log('Creating', result.cssRegions.length, 'CSS embedded codes');
			}
			// `<script>` bodies are not embedded codes: the transform appends each one
			// to the generated TSX as a block (`embed_script_bodies`), so TypeScript
			// checks them in the same file on every path. Only CSS is embedded.
			this.embeddedCodes = result.cssRegions.map((region) =>
				create_embedded_code_from_region(region, 'css'),
			);

			if (DEBUG) {
				log('CSS embedded codes:', (this.embeddedCodes || []).length);
				log('Using transpiled code, mapping count:', this.mappings.length);
				log('Original code length:', newCode.length);
				log('Generated code length:', this.generatedCode.length);
				log('Last 100 chars of original:', JSON.stringify(newCode.slice(-100)));
				log('Last 200 chars of generated:', JSON.stringify(this.generatedCode.slice(-200)));
				log('Last few mappings:');
				const startIdx = Math.max(0, this.mappings.length - 5);
				for (let i = startIdx; i < this.mappings.length; i++) {
					const m = this.mappings[i];
					log(
						`  Mapping ${i}: source[${m.sourceOffsets[0]}:${m.sourceOffsets[0] + m.lengths[0]}] -> gen[${m.generatedOffsets[0]}:${m.generatedOffsets[0] + m.lengths[0]}], len=${m.lengths[0]}, completion=${m.data?.completion}`,
					);
				}
			}
		} else {
			// When compilation fails, show where it failed and disable all
			// TypeScript diagnostics until the compilation error is fixed
			log('Compilation failed, only display where the compilation error occurred.');

			// Feed the raw source back as the generated code, with verification
			// enabled. This lets TS parse it and surface errors at the broken
			// construct itself — important when a TSRX compile error has no `pos`
			// (or an unreliable one), since the dedicated diagnostic plugin would
			// otherwise pin the error to offset 0 (top of file, off-screen) and the
			// user would have no signal pointing at the actual problem.
			this.generatedCode = hashbang_as_comment(newCode);

			// Create 1:1 mappings for the entire content.
			//
			// Enable `completion` on this fallback mapping. Volar only invokes
			// completion providers at a cursor position when some mapping covering
			// it has the completion capability (isCompletionEnabled === !!data.completion).
			// Without it, a transient compile error (e.g. a half-typed `@if`) would
			// disable ALL completions in the file, so the user gets no suggestions to
			// help them finish the very construct that is broken. Keeping completion on
			// lets template-directive and TypeScript completions surface while editing.
			this.mappings = [
				{
					sourceOffsets: [0],
					generatedOffsets: [0],
					lengths: [newCode.length],
					generatedLengths: [newCode.length],
					data: {
						completion: true,
						verification: true,
						customData: {},
					},
				},
			];

			// Extract CSS from <style> tags for embedded codes, so CSS intellisense
			// keeps working while the file has a transient compile error elsewhere.
			this.embeddedCodes = extract_css_regions(newCode).map((region) =>
				create_embedded_code_from_region(region, 'css'),
			);
		}

		this.snapshot = /** @type {IScriptSnapshot} */ ({
			getText: (start, end) => this.generatedCode.substring(start, end),
			getLength: () => this.generatedCode.length,
			getChangeRange: () => undefined,
		});
	}

	#buildMappingCache() {
		if (this.#mappingGenToSource || this.#mappingSourceToGen) {
			return;
		}

		this.#mappingGenToSource = new Map();
		this.#mappingSourceToGen = new Map();

		var mapping, genStart, genLength, genEnd, genKey;
		var sourceStart, sourceLength, sourceEnd, sourceKey;
		for (var i = 0; i < this.mappings.length; i++) {
			mapping = whole_mapping(this.mappings[i]);

			genStart = mapping.generatedOffsets[0];
			genLength = mapping.generatedLengths[0];
			genEnd = genStart + genLength;
			genKey = `${genStart}-${genEnd}`;
			this.#mappingGenToSource.set(genKey, mapping);

			sourceStart = mapping.sourceOffsets[0];
			sourceLength = mapping.lengths[0];
			sourceEnd = sourceStart + sourceLength;
			sourceKey = `${sourceStart}-${sourceEnd}`;
			this.#mappingSourceToGen.set(sourceKey, mapping);
		}
	}

	/**
	 * Find mapping by generated range
	 * @param {number} start - The start offset of the range
	 * @param {number} end - The end offset of the range
	 * @returns {CodeMapping | null} The mapping for this range, or null if not found
	 */
	findMappingByGeneratedRange(start, end) {
		this.#buildMappingCache();
		return /** @type {CachedMappings} */ (this.#mappingGenToSource).get(`${start}-${end}`) ?? null;
	}

	/**
	 * Find mapping by source range
	 * @param {number} start - The start offset of the range
	 * @param {number} end - The end offset of the range
	 * @returns {CodeMapping | null} The mapping for this range, or null if not found
	 */
	findMappingBySourceRange(start, end) {
		this.#buildMappingCache();
		return /** @type {CachedMappings} */ (this.#mappingSourceToGen).get(`${start}-${end}`) ?? null;
	}

	/**
	 * Resolve a source range to a generated `[start, end]` offset pair by spanning
	 * the token mappings that overlap it.
	 *
	 * Statement and element source ranges are only ever covered by several
	 * granular token mappings (e.g. `const test = 5;` maps as `const `, `test`,
	 * ` = `, `5`, `;`), and keywords/punctuation are frequently dropped entirely,
	 * so an exact `findMappingBySourceRange` lookup never matches a multi-token
	 * range and the endpoints often fall on unmapped tokens. Callers that have a
	 * range with no exact mapping (such as compile-error diagnostics) use this to
	 * land on the range: the generated start comes from the first overlapping
	 * token and the generated end from the last, so an error pointing at a `const`
	 * keyword still resolves via the `test`/`5` tokens that follow it.
	 *
	 * @param {number} start - Start of the source range
	 * @param {number} end - Exclusive end of the source range
	 * @returns {[number, number] | null} Generated `[start, end]`, or null if no
	 *   token overlaps the range
	 */
	findGeneratedRangeBySourceRange(start, end) {
		// The editor shows a diagnostic only where a mapping that reports
		// diagnostics maps it back, so the tokens that report them come first: a
		// mapping of a whole directive (an `@switch` around a `break`) that
		// doesn't would put the range on other code, or on none.
		return (
			this.#generatedRangeOfTokens(start, end, true) ??
			this.#generatedRangeOfTokens(start, end, false)
		);
	}

	/**
	 * See `findGeneratedRangeBySourceRange`.
	 * @param {number} start
	 * @param {number} end
	 * @param {boolean} reporting Whether to span only the mappings that report diagnostics
	 * @returns {[number, number] | null}
	 */
	#generatedRangeOfTokens(start, end, reporting) {
		/** @type {CodeMapping | null} */
		let first = null;
		/** @type {CodeMapping | null} */
		let last = null;
		for (let i = 0; i < this.mappings.length; i++) {
			const mapping = whole_mapping(this.mappings[i]);
			if (reporting && !mapping.data?.verification) {
				continue;
			}
			// An anchor is one error's range on one character of code that isn't
			// it (see `add_diagnostic_mappings` in `@tsrx/core`): only that error,
			// whose range `findMappingBySourceRange` finds, is shown through it.
			if (/** @type {any} */ (mapping.data?.customData)?.diagnosticAnchor) {
				continue;
			}
			const sourceStart = mapping.sourceOffsets[0];
			const sourceEnd = sourceStart + mapping.lengths[0];
			// Skip tokens that do not overlap the half-open range [start, end).
			if (sourceEnd <= start || sourceStart >= end) {
				continue;
			}
			if (!first || sourceStart < first.sourceOffsets[0]) {
				first = mapping;
			}
			if (!last || sourceEnd > last.sourceOffsets[0] + last.lengths[0]) {
				last = mapping;
			}
		}
		if (!first || !last) {
			return null;
		}

		// Offset into the first/last token, clamped so an endpoint that lands
		// before/after the token (an unmapped keyword or punctuation) snaps to the
		// token edge rather than escaping its generated span.
		const generated_start =
			first.generatedOffsets[0] +
			clamp_offset(start - first.sourceOffsets[0], first.generatedLengths[0]);
		const generated_end =
			last.generatedOffsets[0] +
			clamp_offset(end - last.sourceOffsets[0], last.generatedLengths[0]);
		return [generated_start, Math.max(generated_end, generated_start + 1)];
	}
}

/**
 * Volar puts the generated code after blank lines as long as the source in the
 * file TypeScript reads (in tsserver and `tsrx-tsc`), so a `#!` line there is no
 * longer at the start of the file and TypeScript reads it as code: two
 * expression statements without `;`. They count when TypeScript infers the
 * semicolon style of an edit, so an import added to a file whose own statements
 * have no `;` lost its `;`. A line comment of the same length keeps every offset.
 * @param {string} code
 * @returns {string}
 */
function hashbang_as_comment(code) {
	return code.startsWith('#!') ? `//${code.slice(2)}` : code;
}

/**
 * Clamp an intra-token offset into `[0, length]`.
 * @param {number} offset
 * @param {number} length
 * @returns {number}
 */
function clamp_offset(offset, length) {
	return Math.min(Math.max(offset, 0), length);
}

/**
 * Build an embedded virtual code from a `<style>` / `<script>` region produced
 * by the transform. The embedded document text is the region's content;
 * `languageId` selects which Volar service handles it (`css` or `typescript`).
 * @param {EmbeddedRegion} region
 * @param {string} languageId
 * @returns {VirtualCode}
 */
function create_embedded_code_from_region(region, languageId) {
	const content = region.content;
	/** @type {CodeMapping} */
	const mapping = {
		sourceOffsets: [region.start],
		generatedOffsets: [0],
		lengths: [region.length],
		generatedLengths: [region.length],
		data: {
			verification: true,
			completion: true,
			semantic: true,
			navigation: true,
			structure: true,
			format: false,
			customData: {
				content,
				embeddedId: region.id,
			},
		},
	};
	return {
		id: region.id,
		languageId,
		snapshot: {
			getText: (/** @type {number} */ start, /** @type {number} */ end) =>
				content.substring(start, end),
			getLength: () => region.length,
			getChangeRange: () => undefined,
		},
		mappings: [mapping],
		embeddedCodes: [],
	};
}

/**
 * The mapping each one that `without_unchecked_ranges` cuts was made from.
 * @type {WeakMap<CodeMapping, CodeMapping>}
 */
const whole_mappings = new WeakMap();

/** @param {CodeMapping} mapping */
const whole_mapping = (mapping) => whole_mappings.get(mapping) ?? mapping;

/**
 * Cuts the unchecked ranges out of the mappings that report diagnostics.
 *
 * A mapping of a whole callback also covers the code the compiler adds inside
 * it. Volar places an error there at the end of the callback, though it repeats
 * one that is already shown on the code it was copied from. Each other offset
 * keeps its place. The TypeScript 7 mapper hands TypeScript the same ranges
 * (see `ignore_directives` in `@tsrx/content-mapper`).
 * @param {CodeMapping[]} mappings
 * @param {TsrxTransformResult['uncheckedRanges']} ranges in order, without overlaps
 * @returns {CodeMapping[]}
 */
function without_unchecked_ranges(mappings, ranges) {
	if (ranges.length === 0) return mappings;
	return mappings.map((mapping) => {
		if (!mapping.data.verification) return mapping;
		/** @type {CodeMapping} */
		const cut = {
			sourceOffsets: [],
			generatedOffsets: [],
			lengths: [],
			generatedLengths: [],
			data: mapping.data,
		};
		mapping.generatedOffsets.forEach((start, i) => {
			const source_start = mapping.sourceOffsets[i];
			const length = mapping.lengths[i];
			const end = start + mapping.generatedLengths[i];
			let from = start;
			/** @param {number} to @param {number} [source_to] */
			const keep = (to, source_to = Math.min(to - start, length)) => {
				const source_from = Math.min(from - start, length);
				cut.sourceOffsets.push(source_start + source_from);
				cut.generatedOffsets.push(from);
				cut.lengths.push(source_to - source_from);
				cut.generatedLengths.push(to - from);
			};
			for (let at = first_range_after(ranges, start); at < ranges.length; at++) {
				const [range_start, range_end] = ranges[at];
				if (range_end > end) break;
				// Volar counts the offset at the end of a mapping as part of it.
				if (range_start > from) keep(range_start - 1);
				from = range_end;
			}
			keep(end, length);
		});
		if (cut.generatedOffsets.length === mapping.generatedOffsets.length) return mapping;
		whole_mappings.set(cut, mapping);
		return cut;
	});
}

/**
 * The index of the first range that starts after `offset`.
 * @param {TsrxTransformResult['uncheckedRanges']} ranges
 * @param {number} offset
 * @returns {number}
 */
function first_range_after(ranges, offset) {
	let low = 0;
	let high = ranges.length;
	while (low < high) {
		const middle = (low + high) >> 1;
		if (ranges[middle][0] > offset) high = middle;
		else low = middle + 1;
	}
	return low;
}

/**
 * Insert a typed dot back into the transpiled code and update mappings so the
 * source and generated offsets stay aligned for completion requests.
 * @param {TsrxTransformResult} transpiled
 * @param {number} dotPosition
 * @returns {number | null}
 */
function restore_typed_dot_in_transpiled_code(transpiled, dotPosition) {
	let dot_mapping = null;

	for (const mapping of transpiled.mappings) {
		const source_end = mapping.sourceOffsets[0] + mapping.lengths[0];
		if (source_end === dotPosition) {
			dot_mapping = mapping;
			break;
		}
	}

	if (!dot_mapping) {
		return null;
	}

	const generated_length = dot_mapping.generatedLengths[0];
	const insertedDotPosition = dot_mapping.generatedOffsets[0] + generated_length;

	transpiled.text =
		transpiled.text.substring(0, insertedDotPosition) +
		'.' +
		transpiled.text.substring(insertedDotPosition);

	// Create a separate 1:1 mapping for the dot character instead of extending
	// the existing mapping. When source and generated lengths differ (e.g.
	// #state → _$__u0023_state), Volar's translateOffset uses
	// Math.min(relativePos, toLength) which would map the cursor after the dot
	// to the middle of the generated identifier instead of after it.

	/** @type {CodeMapping} */
	const new_dot_mapping = {
		sourceOffsets: [dotPosition],
		generatedOffsets: [insertedDotPosition],
		lengths: [1],
		generatedLengths: [1],
		data: { ...dot_mapping.data },
	};

	// Find the index to insert after dot_mapping
	const dot_mapping_index = transpiled.mappings.indexOf(dot_mapping);
	transpiled.mappings.splice(dot_mapping_index + 1, 0, new_dot_mapping);

	for (const mapping of transpiled.mappings) {
		if (
			mapping !== dot_mapping &&
			mapping !== new_dot_mapping &&
			mapping.generatedOffsets[0] >= insertedDotPosition
		) {
			mapping.generatedOffsets[0] += 1;
		}
		if (
			mapping !== dot_mapping &&
			mapping !== new_dot_mapping &&
			mapping.sourceOffsets[0] >= dotPosition
		) {
			mapping.sourceOffsets[0] += 1;
		}
	}
	transpiled.uncheckedRanges = transpiled.uncheckedRanges.map(([start, end]) => [
		start >= insertedDotPosition ? start + 1 : start,
		end >= insertedDotPosition ? end + 1 : end,
	]);

	return insertedDotPosition;
}

/**
 * @template T
 * @param {{ options?: CompilerOptions } & T} config
 * @returns {{ options: CompilerOptions } & T}
 */
export const resolveConfig = (config) => {
	const baseOptions = config.options ?? /** @type {CompilerOptions} */ ({});
	/** @type {CompilerOptions} */
	const options = { ...baseOptions };

	// Only the classic path (a TypeScript language service host) asks for
	// resolved compiler options, so TypeScript is loaded here and not at import.
	const ts = /** @type {typeof import('typescript')} */ (require('typescript'));

	// Default target: align with modern bundlers while staying configurable.
	if (options.target === undefined) {
		options.target = ts.ScriptTarget.ESNext;
	}

	// Leave `lib` unchanged. When omitted, TypeScript selects the target's
	// default library through the active language-service host. `lib: []`
	// and `noLib` must retain their distinct TypeScript semantics.

	// Default typeRoots: automatically discover @types like tsserver.
	if (!options.types) {
		const host = ts.createCompilerHost(options);
		const typeRoots = ts.getEffectiveTypeRoots(options, host);
		if (typeRoots && typeRoots.length > 0) {
			options.typeRoots = typeRoots;
		}
	}

	return {
		...config,
		options,
	};
};

/** @type {Map<string, string | null>} */
export const path2TsrxCompilerPathMap = new Map();
/** @type {Map<string, { mtimeMs: number, size: number, content: string }>} */
const pathToTypesCache = new Map();
/** @type {Map<string, { text: string, matches: Map<string, RegExpMatchArray> }>} */
const typeNameMatchCache = new Map();
/** @type {Map<string, { name: string | null, dependencies: Set<string> } | null>} */
const pathToPackageManifestCache = new Map();

/**
 * @param {ScriptId} fileNameOrUri
 * @returns {string}
 */
export function normalizeFileNameOrUri(fileNameOrUri) {
	return typeof fileNameOrUri === 'string'
		? fileNameOrUri
		: fileNameOrUri.fsPath.replace(/\\/g, '/');
}

/**
 * @param {string} start_dir
 * @param {(file_path: import('fs').PathLike) => boolean} [exists_sync]
 * @returns {{ name: string | null, dependencies: Set<string> } | null}
 */
function get_nearest_package_manifest(start_dir, exists_sync = fs.existsSync) {
	let current_dir = start_dir;
	/** @type {string[]} */
	const visited_dirs = [];

	while (current_dir) {
		if (pathToPackageManifestCache.has(current_dir)) {
			const cached_manifest = pathToPackageManifestCache.get(current_dir) ?? null;
			for (const visited_dir of visited_dirs) {
				pathToPackageManifestCache.set(visited_dir, cached_manifest);
			}
			return cached_manifest;
		}

		visited_dirs.push(current_dir);

		const package_json_path = path.join(current_dir, 'package.json');
		if (exists_sync(package_json_path)) {
			try {
				const package_json = JSON.parse(fs.readFileSync(package_json_path, 'utf8'));
				const dependencies = new Set([
					...Object.keys(package_json.dependencies ?? {}),
					...Object.keys(package_json.devDependencies ?? {}),
					...Object.keys(package_json.peerDependencies ?? {}),
					...Object.keys(package_json.optionalDependencies ?? {}),
				]);
				const package_manifest = {
					name: typeof package_json.name === 'string' ? package_json.name : null,
					dependencies,
				};

				for (const visited_dir of visited_dirs) {
					pathToPackageManifestCache.set(visited_dir, package_manifest);
				}

				return package_manifest;
			} catch {
				for (const visited_dir of visited_dirs) {
					pathToPackageManifestCache.set(visited_dir, null);
				}
				return null;
			}
		}

		const parent_dir = path.dirname(current_dir);
		if (parent_dir === current_dir) {
			break;
		}
		current_dir = parent_dir;
	}

	for (const visited_dir of visited_dirs) {
		pathToPackageManifestCache.set(visited_dir, null);
	}

	return null;
}

/**
 * @param {{ name: string | null, dependencies: Set<string> } | null} package_manifest
 * @param {string} compiler_name
 * @param {string[]} package_hints
 * @returns {boolean}
 */
function package_manifest_matches_compiler(package_manifest, compiler_name, package_hints) {
	if (!package_manifest) {
		return false;
	}

	if (
		package_manifest.name === compiler_name ||
		package_hints.includes(package_manifest.name ?? '')
	) {
		return true;
	}

	if (package_manifest.dependencies.has(compiler_name)) {
		return true;
	}

	for (const package_hint of package_hints) {
		if (package_manifest.dependencies.has(package_hint)) {
			return true;
		}
	}

	return false;
}

/**
 * Resolve and load the TSRX compiler that owns a `.tsrx` file.
 * @param {string} normalized_file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {TSRXCompilerModule | undefined}
 */
export function get_tsrx_compiler(normalized_file_name, options) {
	const compiler_path = get_compiler_entry_for_file(normalized_file_name, options);
	if (compiler_path) {
		return require_tsrx_compiler(compiler_path);
	}
}

/**
 * Load a resolved compiler entry and normalize its contract.
 * @param {string} compiler_path
 * @returns {TSRXCompilerModule}
 */
export function require_tsrx_compiler(compiler_path) {
	return normalize_tsrx_compiler_module(require(compiler_path));
}

/**
 * Normalize the compiler contract used by Octane and consumer-declared modules.
 * @param {TSRXCompilerModule & { compileToVolarMappings?: TSRXCompilerModule['compile_to_volar_mappings'] }} compiler_module
 * @returns {TSRXCompilerModule}
 */
function normalize_tsrx_compiler_module(compiler_module) {
	if (
		typeof compiler_module?.compile_to_volar_mappings !== 'function' &&
		typeof compiler_module?.compileToVolarMappings === 'function'
	) {
		return {
			...compiler_module,
			compile_to_volar_mappings: compiler_module.compileToVolarMappings,
		};
	}
	return compiler_module;
}

/**
 * @param {string} normalized_file_name
 * @param {(file_path: import('fs').PathLike) => boolean} [exists_sync]
 * @param {Map<string, string | null>} [compiler_path_map]
 * @returns {string | undefined}
 */
export function find_workspace_compiler_entry_for_file(
	normalized_file_name,
	exists_sync = fs.existsSync,
	compiler_path_map = path2TsrxCompilerPathMap,
) {
	const parts = normalized_file_name.split('/');
	const ext = path.extname(normalized_file_name);

	for (let i = parts.length - 2; i >= 0; i--) {
		const dir = parts.slice(0, i + 1).join('/');
		const cache_key = dir + '\0' + ext;

		if (!compiler_path_map.has(cache_key)) {
			/** @type {Array<[string, string, string[]]>} */
			const available_candidates = [];
			for (const [
				compiler_name,
				compiler_dir_parts,
				supported_extensions,
				package_hints,
				entry_candidates = DEFAULT_COMPILER_ENTRY_CANDIDATES,
			] of COMPILER_CANDIDATES) {
				if (!supported_extensions.includes(ext)) {
					continue;
				}
				for (const entry_parts of entry_candidates) {
					const full_path = [dir, ...compiler_dir_parts, ...entry_parts].join('/');
					if (exists_sync(full_path)) {
						available_candidates.push([compiler_name, full_path, package_hints]);
						break;
					}
				}
			}

			let found_path = null;
			if (available_candidates.length > 0) {
				const package_manifest = get_nearest_package_manifest(dir, exists_sync);
				const preferred_candidate = available_candidates.find(([compiler_name, , package_hints]) =>
					package_manifest_matches_compiler(package_manifest, compiler_name, package_hints),
				);
				found_path = preferred_candidate?.[1] ?? available_candidates[0][1];
				log('Found tsrx compiler at:', found_path, 'for extension:', ext);
			}

			compiler_path_map.set(cache_key, found_path);
		}

		const compiler_path = compiler_path_map.get(cache_key);
		if (compiler_path) {
			return compiler_path;
		}
	}
}

/**
 * @param {string} normalized_file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {string | undefined}
 */
export function get_compiler_entry_for_file(normalized_file_name, options) {
	const ext = path.extname(normalized_file_name);
	const consumer_compiler_path = resolve_consumer_compiler_for_file(normalized_file_name, options);
	if (consumer_compiler_path !== undefined) {
		return consumer_compiler_path ?? undefined;
	}
	const package_manifest = get_nearest_package_manifest(path.dirname(normalized_file_name));

	const workspace_compiler_path = find_workspace_compiler_entry_for_file(normalized_file_name);
	if (workspace_compiler_path) {
		return workspace_compiler_path;
	}

	const warn_message = `No supported tsrx compiler found in workspace for ${normalized_file_name}.`;

	// Fallback: look for a packaged compiler.
	let current_dir = root_dirname;

	while (current_dir) {
		/** @type {Array<[string, string, string[]]>} */
		const available_candidates = [];
		for (const [
			compiler_name,
			compiler_dir_parts,
			supported_extensions,
			package_hints,
			entry_candidates = DEFAULT_COMPILER_ENTRY_CANDIDATES,
		] of COMPILER_CANDIDATES) {
			if (!supported_extensions.includes(ext)) {
				continue;
			}
			const full_path = path.join(current_dir, ...compiler_dir_parts);
			for (const entry_parts of entry_candidates) {
				const entry_path = path.join(full_path, ...entry_parts);
				if (fs.existsSync(entry_path)) {
					available_candidates.push([compiler_name, entry_path, package_hints]);
					break;
				}
			}
		}

		if (available_candidates.length > 0) {
			const preferred_candidate = available_candidates.find(([compiler_name, , package_hints]) =>
				package_manifest_matches_compiler(package_manifest, compiler_name, package_hints),
			);
			const entry_path = preferred_candidate?.[1] ?? available_candidates[0][1];
			logWarning(`${warn_message} Using packaged version at ${entry_path}`);
			return entry_path;
		}

		const parent_dir = path.dirname(current_dir);
		if (parent_dir === current_dir) {
			break;
		}
		current_dir = parent_dir;
	}

	return undefined;
}

/**
 * Resolve the tsrx compiler package that owns a `.tsrx` file (e.g. `'@tsrx/ripple'`,
 * `'@tsrx/react'`) from the exact compiler entry selected for compilation. All
 * targets share the `.tsrx` extension, so this is how the editor layer tells them
 * apart. Returns `undefined` for an unresolved or unknown third-party compiler.
 * @param {string} file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {string | undefined}
 */
export function get_tsrx_compiler_name_for_file(file_name, options) {
	const entry = get_compiler_entry_for_file(file_name.replace(/\\/g, '/'), options);
	if (!entry) {
		return undefined;
	}

	const package_name = get_nearest_package_manifest(path.dirname(entry))?.name;
	if (COMPILER_CANDIDATES.some(([compiler_name]) => compiler_name === package_name)) {
		return package_name ?? undefined;
	}

	// Compatibility fallback for unpackaged compiler fixtures and historical
	// source layouts that do not include a readable package manifest.
	const normalized_entry = entry.replace(/\\/g, '/');
	for (const [
		compiler_name,
		compiler_dir_parts,
		,
		,
		entry_candidates = DEFAULT_COMPILER_ENTRY_CANDIDATES,
	] of COMPILER_CANDIDATES) {
		for (const entry_parts of entry_candidates) {
			const suffix = '/' + [...compiler_dir_parts, ...entry_parts].join('/');
			if (normalized_entry.endsWith(suffix)) {
				return compiler_name;
			}
		}
	}

	return undefined;
}

/**
 * Whether a `.tsrx` file is compiled by the Ripple target (as opposed to
 * React/Solid/Preact/Vue). Used to gate Ripple-runtime-only editor suggestions.
 * @param {string} file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {boolean}
 */
export function is_ripple_target_file(file_name, options) {
	return get_tsrx_compiler_name_for_file(file_name, options) === '@tsrx/ripple';
}

/**
 * Create a stable key for filesystem caches. Windows paths are case-insensitive
 * to TypeScript, while file URIs conventionally lowercase their drive letter.
 * @param {string} file_name
 */
function getPathCacheKey(file_name) {
	const is_windows_path =
		process.platform === 'win32' || /^[a-z]:[\\/]/i.test(file_name) || file_name.startsWith('\\\\');
	const path_api = is_windows_path ? path.win32 : path;
	const normalized = path_api.normalize(file_name);
	return is_windows_path ? normalized.toLowerCase() : normalized;
}

/**
 * @param {string} typesFilePath
 * @returns {string | undefined}
 */
export function getCachedTypeDefinitionFile(typesFilePath) {
	const cache_key = getPathCacheKey(typesFilePath);

	let stat;
	try {
		stat = fs.statSync(typesFilePath);
	} catch {
		logWarning(`Types file does not exist at path: ${typesFilePath}`);
		return;
	}

	const cached = pathToTypesCache.get(cache_key);
	if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
		return cached.content;
	}

	log(`Found TSRX types at: ${typesFilePath}`);

	// Read the file to find the class definition offset
	const fileContent = fs.readFileSync(typesFilePath, 'utf8');

	if (!fileContent) {
		logWarning(`Failed to read content of types file at: ${typesFilePath}`);
		return;
	}

	pathToTypesCache.set(cache_key, {
		mtimeMs: stat.mtimeMs,
		size: stat.size,
		content: fileContent,
	});
	return fileContent;
}

/**
 * @param {string} typeName
 * @param {string} text
 * @param {string} [sourceKey]
 * @returns {RegExpMatchArray | undefined}
 */
export function getCachedTypeMatches(typeName, text, sourceKey = text) {
	const cache_key = sourceKey === text ? text : getPathCacheKey(sourceKey);
	let source_cache = typeNameMatchCache.get(cache_key);
	if (!source_cache || source_cache.text !== text) {
		source_cache = {
			text,
			matches: new Map(),
		};
		typeNameMatchCache.set(cache_key, source_cache);
	}

	const cached = source_cache.matches.get(typeName);
	if (cached) {
		return cached;
	}

	const searchPattern = new RegExp(
		`(?:export\\s+(?:declare\\s+)?|declare\\s+)(class|function)\\s+${typeName}`,
	);

	const match = text.match(searchPattern);

	if (match && match.index !== undefined) {
		source_cache.matches.set(typeName, match);
		return match;
	}

	return;
}

/**
 * @param {string} normalized_file_name
 * @param {CompilerResolutionOptions} [options]
 * @returns {string | undefined}
 */
export function get_compiler_dir_for_file(normalized_file_name, options) {
	const entry = get_compiler_entry_for_file(normalized_file_name, options);
	if (!entry) {
		return undefined;
	}

	let current_dir = path.dirname(entry);
	while (current_dir) {
		if (fs.existsSync(path.join(current_dir, 'package.json'))) {
			return current_dir;
		}
		if (path.basename(current_dir) === 'node_modules') {
			return undefined;
		}

		const parent_dir = path.dirname(current_dir);
		if (parent_dir === current_dir) {
			return undefined;
		}
		current_dir = parent_dir;
	}
}

export { get_compiler_dir_for_file as getTsrxCompilerDirForFile };

/**
 * Drop compiler-selection state. Loaded ESM compiler graphs cannot be evicted
 * safely in-process; language-server package watchers restart the process.
 */
export function invalidateCompilerResolutionCaches() {
	path2TsrxCompilerPathMap.clear();
	pathToPackageManifestCache.clear();
	reset_consumer_compiler_resolution_caches();
}

/**
 * Drop cached definition-file content and matches. A path invalidates only one
 * file; omitting it clears all definition state.
 * @param {string} [typesFilePath]
 */
export function invalidateTypeDefinitionCaches(typesFilePath) {
	if (typesFilePath) {
		const cache_key = getPathCacheKey(typesFilePath);
		pathToTypesCache.delete(cache_key);
		typeNameMatchCache.delete(cache_key);
		return;
	}

	pathToTypesCache.clear();
	typeNameMatchCache.clear();
}

/** Reset all module-level state used in tests. */
export function _reset_for_test() {
	invalidateCompilerResolutionCaches();
	invalidateTypeDefinitionCaches();
}
