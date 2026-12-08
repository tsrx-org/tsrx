/**
 * @import { PostProcessingChanges, LineOffsets } from '../types/index.js';
 * @import * as AST from 'estree';
 * @import { CodeMapping, CodePosition } from '../types/index.js';
 * @import { CodeMapping as VolarCodeMapping } from '@volar/language-core';
 * @import { RawSourceMap } from 'source-map';
 */

import { decode } from '@jridgewell/sourcemap-codec';

/** @typedef {Pick<CodePosition, 'line' | 'column'>} GeneratedPosition */
/** @typedef {Map<string, GeneratedPosition[]>} SourceToGeneratedMap */
/** @typedef {Map<number, Array<{ column: number, position: GeneratedPosition }>>} SourceLineGeneratedMap */

/** @type {VolarCodeMapping['data']} */
export const mapping_data = {
	verification: true,
	completion: true,
	semantic: true,
	navigation: true,
	structure: true,
	format: false,
};

/** @type {Partial<VolarCodeMapping['data']>} */
export const mapping_data_verify_only = {
	verification: true,
};

/** @type {Partial<VolarCodeMapping['data']>} */
export const mapping_data_verify_complete = {
	verification: true,
	completion: true,
};

/**
 * A `/// <reference …/>` directive the editor output prints as written.
 * TypeScript checks it (a `/// <reference path>` to a missing file), completes
 * its path and navigates from that path: it is a file reference, has a
 * definition, and is edited when the file moves. Only a directive TypeScript
 * reads as one in the source gets it (only comments before it). Other comments get
 * no navigation: a JSDoc `{@link}` resolves in the scope where the comment is
 * printed, which isn't the source's on every target (Vue prints a component's
 * JSDoc outside its function, Solid prints a template branch's inside a
 * callback).
 * @type {Partial<VolarCodeMapping['data']>}
 */
export const mapping_data_reference_directive = {
	verification: true,
	completion: true,
	navigation: true,
};

/**
 * Completion only — no verification/hover/navigation. Used for positions that
 * should surface completions but must not be type-checked, e.g. a `@`-leading text
 * node that is an in-progress template directive (verifying it as code would raise
 * spurious diagnostics).
 * @type {Partial<VolarCodeMapping['data']>}
 */
export const mapping_data_completion_only = {
	completion: true,
};

/**
 * Full language support minus editor repainting, for a generated IDENTIFIER
 * whose SOURCE span sits inside a string literal (e.g. the namespace
 * reference a server-module lowering derives from the authored `'server'`
 * import specifier). Hover, go-to-def, references, and diagnostics resolve
 * through the mapping — `semantic` stays truthy via the object form, which
 * Volar's `isHoverEnabled` accepts — but semantic TOKENS are suppressed with
 * `shouldHighlight: () => false` so the span keeps its authored TextMate
 * (string) coloring instead of being repainted as a variable. Completion is
 * off: identifier completions inside a string literal are never valid.
 * @type {Partial<VolarCodeMapping['data']>}
 */
export const mapping_data_string_span = {
	...mapping_data,
	completion: false,
	semantic: { shouldHighlight: () => false },
};

/**
 * An authored `this` that reads a generated parameter in the editor output.
 * Without navigation, because the parameter has no place in the source, and a
 * rename would edit the keyword. `this` also keeps its own coloring.
 * @type {Partial<VolarCodeMapping['data']>}
 */
export const mapping_data_this_parameter = {
	...mapping_data,
	navigation: false,
	semantic: { shouldHighlight: () => false },
};

/**
 * Convert byte offset to line/column
 * @param {number} offset
 * @param {LineOffsets} line_offsets
 * @returns {{ line: number, column: number }}
 */
export const offset_to_line_col = (offset, line_offsets) => {
	// Binary search
	let left = 0;
	let right = line_offsets.length - 1;
	let line = 1;

	while (left <= right) {
		const mid = Math.floor((left + right) / 2);
		if (
			offset >= line_offsets[mid] &&
			(mid === line_offsets.length - 1 || offset < line_offsets[mid + 1])
		) {
			line = mid + 1;
			break;
		} else if (offset < line_offsets[mid]) {
			right = mid - 1;
		} else {
			left = mid + 1;
		}
	}

	const column = offset - line_offsets[line - 1];
	return { line, column };
};

/**
 * Build a source-to-generated position lookup map from an esrap source map
 * Applies post-processing adjustments during map building for efficiency
 * @param {RawSourceMap} source_map - The source map object from esrap (v3 format)
 * @param {PostProcessingChanges} post_processing_changes - Optional post-processing changes to apply
 * @param {LineOffsets} line_offsets - Pre-computed line offsets array
 * @param {string} _generated_code - Retained positional slot for existing internal callers
 * @param {boolean} [include_source_line_generated_map] - Whether to build the optional source-line predecessor lookup
 * @returns {[SourceToGeneratedMap, null, SourceLineGeneratedMap | null]} Tuple of [source-to-generated map, unused reverse-map slot, source-line generated map]
 */
export function build_src_to_gen_map(
	source_map,
	post_processing_changes,
	line_offsets,
	_generated_code,
	include_source_line_generated_map = false,
) {
	/** @type {SourceToGeneratedMap} */
	const map = new Map();
	/** @type {SourceLineGeneratedMap | null} */
	const source_line_generated_map = include_source_line_generated_map ? new Map() : null;

	// Decode the VLQ-encoded mappings string
	const decoded = decode(source_map.mappings);

	/**
	 * Convert line/column position to byte offset
	 * @param {number} line - 1-based line number
	 * @param {number} column - 0-based column number
	 * @returns {number} Byte offset
	 */
	const line_col_to_byte_offset = (line, column) => {
		return line_offsets[line - 1] + column;
	};

	// Apply post-processing adjustments to all segments first
	/** @type {Array<Array<{line: number, column: number, sourceLine: number, sourceColumn: number}>>} */
	const adjusted_segments = [];

	for (let generated_line = 0; generated_line < decoded.length; generated_line++) {
		const line = decoded[generated_line];
		adjusted_segments[generated_line] = [];

		for (const segment of line) {
			if (segment.length >= 4) {
				let adjusted_line = generated_line + 1;
				let adjusted_column = segment[0];

				if (post_processing_changes) {
					const line_change = post_processing_changes.get(adjusted_line);

					if (line_change) {
						const pos_offset = line_col_to_byte_offset(adjusted_line, adjusted_column);

						if (pos_offset >= line_change.offset) {
							const adjusted_offset = pos_offset + line_change.delta;
							const adjusted_pos = offset_to_line_col(adjusted_offset, line_offsets);
							adjusted_line = adjusted_pos.line;
							adjusted_column = adjusted_pos.column;
						}
					}
				}

				adjusted_segments[generated_line].push({
					line: adjusted_line,
					column: adjusted_column,
					sourceLine: /** @type {number} */ (segment[2]),
					sourceColumn: /** @type {number} */ (segment[3]),
				});
			}
		}
	}

	// Now build the map using adjusted positions
	for (const line_segments of adjusted_segments) {
		for (const segment of line_segments) {
			const line = segment.line;
			const column = segment.column;

			// Create key from source position (1-indexed line, 0-indexed column)
			segment.sourceLine += 1;
			const key = `${segment.sourceLine}:${segment.sourceColumn}`;

			const gen_pos = { line, column };

			if (!map.has(key)) {
				map.set(key, []);
			}
			/** @type {GeneratedPosition[]} */ (map.get(key)).push(gen_pos);
			if (source_line_generated_map) {
				if (!source_line_generated_map.has(segment.sourceLine)) {
					source_line_generated_map.set(segment.sourceLine, []);
				}
				/** @type {Array<{ column: number, position: GeneratedPosition }>} */ (
					source_line_generated_map.get(segment.sourceLine)
				).push({ column: segment.sourceColumn, position: gen_pos });
			}
		}
	}

	return [map, null, source_line_generated_map];
}

/**
 * Look up generated position for a given source position if it exists
 * @param {number} src_line - 1-based line number in source
 * @param {number} src_column - 0-based column number in source
 * @param {SourceToGeneratedMap} src_to_gen_map - Lookup map
 * @returns {GeneratedPosition | Error} Generated position
 */
function maybe_get_generated_position(src_line, src_column, src_to_gen_map) {
	const key = `${src_line}:${src_column}`;
	const positions = src_to_gen_map.get(key);

	if (!positions || positions.length === 0) {
		return new Error(`No source map entry for position "${src_line}:${src_column}"`);
	}

	// If multiple generated positions map to same source, return the first
	return positions[0];
}

/**
 * The generated position where a node that starts at a source position starts.
 * esrap prints a block's `{` with a segment for the source position right after
 * it, then a line break and an indent. A statement written right after the `{`
 * (`{user.a.b;`) starts at that same source position, so the position after the
 * generated `{`, at the end of its line, comes first. A node's text never starts
 * with a line break, so take the first position that isn't at the end of a line.
 * @param {number} src_line - 1-based line number in source
 * @param {number} src_column - 0-based column number in source
 * @param {SourceToGeneratedMap} src_to_gen_map - Lookup map
 * @param {number[]} gen_line_offsets - Generated line start offsets
 * @returns {GeneratedPosition | Error} Generated position
 */
function maybe_get_node_start_position(src_line, src_column, src_to_gen_map, gen_line_offsets) {
	const positions = src_to_gen_map.get(`${src_line}:${src_column}`);
	if (!positions || positions.length === 0) {
		return maybe_get_generated_position(src_line, src_column, src_to_gen_map);
	}
	return (
		positions.find(
			(position) =>
				position.line >= gen_line_offsets.length ||
				loc_to_offset(position.line, position.column, gen_line_offsets) !==
					gen_line_offsets[position.line] - 1,
		) ?? positions[0]
	);
}

/**
 * Look up generated position for a given source position
 * @param {number} src_line - 1-based line number in source
 * @param {number} src_column - 0-based column number in source
 * @param {SourceToGeneratedMap} src_to_gen_map - Lookup map
 * @returns {GeneratedPosition} Generated position
 */
export function get_generated_position(src_line, src_column, src_to_gen_map) {
	const maybe_position = maybe_get_generated_position(src_line, src_column, src_to_gen_map);

	if (maybe_position instanceof Error) {
		// No mapping found in source map - this shouldn't happen since all tokens should have mappings
		throw maybe_position;
	}

	return maybe_position;
}

/**
 * Convert line/column to byte offset
 * @param {number} line
 * @param {number} column
 * @param {number[]} line_offsets
 * @returns {number}
 */
export function loc_to_offset(line, column, line_offsets) {
	if (line < 1 || line > line_offsets.length) {
		throw new Error(
			`Location line or line offsets length is out of bounds, line: ${line}, line offsets length: ${line_offsets.length}`,
		);
	}
	return line_offsets[line - 1] + column;
}

/**
 * Line starts for esrap's generated source-map coordinates, which count LF only.
 * Offsets are UTF-16 code units.
 * @param {string} text
 * @returns {number[]}
 */
export function build_line_offsets(text) {
	const offsets = [0]; // Line 1 starts at offset 0
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '\n') {
			offsets.push(i + 1);
		}
	}
	return offsets;
}

/**
 * Line starts for parser locations in authored JavaScript/TypeScript. Unlike
 * esrap's generated coordinates, these count every ECMAScript line terminator.
 * @param {string} source
 * @returns {number[]}
 */
export function build_source_line_offsets(source) {
	const offsets = [0];
	for (const match of source.matchAll(/\r\n|[\r\n\u2028\u2029]/g)) {
		offsets.push(match.index + match[0].length);
	}
	return offsets;
}

/**
 * ONLY USE THIS FOR TESTS
 *
 * @param {CodeMapping[]} mappings
 * @param {number} source_offset
 * @param {number} generated_offset
 * @param {number} length
 * @returns {CodeMapping | undefined}
 */
export function find_exact_mapping(mappings, source_offset, generated_offset, length) {
	return mappings.find(
		(mapping) =>
			mapping.sourceOffsets[0] === source_offset &&
			mapping.generatedOffsets[0] === generated_offset &&
			mapping.lengths[0] === length &&
			mapping.generatedLengths[0] === length,
	);
}

/**
 * DO NOT EXPORT THIS FUNCTION!
 * THE FIX NEEDS TO HAPPEN IN THE TRANSFORMER, SEGMENTS OR PARSER
 * @param {AST.Node | AST.NodeWithLocation} node
 * @param {SourceToGeneratedMap} src_to_gen_map
 * @param {number[]} gen_line_offsets
 * @param {Partial<VolarCodeMapping['data']>} [filtered_data]
 * @param {number} [src_max_len]
 * @param {number} [gen_max_len]
 * @returns {CodeMapping | Error}
 */
function __maybe_get_mapping_from_node(
	node,
	src_to_gen_map,
	gen_line_offsets,
	filtered_data,
	src_max_len,
	gen_max_len,
) {
	const src_start_offset = /** @type {number} */ (node.start);
	const src_end_offset = /** @type {number} */ (node.end);
	const src_length = src_max_len || src_end_offset - src_start_offset;
	const loc = /** @type {AST.SourceLocation} */ (node.loc);

	const gen_loc = maybe_get_node_start_position(
		loc.start.line,
		loc.start.column,
		src_to_gen_map,
		gen_line_offsets,
	);
	if (gen_loc instanceof Error) {
		return gen_loc;
	}
	const gen_start_offset = loc_to_offset(gen_loc.line, gen_loc.column, gen_line_offsets);

	const gen_end_loc = maybe_get_generated_position(loc.end.line, loc.end.column, src_to_gen_map);
	if (gen_end_loc instanceof Error) {
		return gen_end_loc;
	}
	let gen_end_offset = loc_to_offset(gen_end_loc.line, gen_end_loc.column, gen_line_offsets);
	// When the start is a later position than the first (see
	// `maybe_get_node_start_position`), a node that ends where it starts, as an
	// empty one does, ends at that start too, not before it.
	if (
		gen_end_offset < gen_start_offset &&
		gen_loc !== src_to_gen_map.get(`${loc.start.line}:${loc.start.column}`)?.[0]
	) {
		for (const position of src_to_gen_map.get(`${loc.end.line}:${loc.end.column}`) ?? []) {
			const offset = loc_to_offset(position.line, position.column, gen_line_offsets);
			if (offset >= gen_start_offset) {
				gen_end_offset = offset;
				break;
			}
		}
	}

	const gen_length = gen_max_len || gen_end_offset - gen_start_offset;
	return {
		sourceOffsets: [src_start_offset],
		lengths: [src_length],
		generatedOffsets: [gen_start_offset],
		generatedLengths: [gen_length],
		data: {
			...(filtered_data || mapping_data),
			customData: {},
		},
	};
}

/**
 * @param {AST.Node | AST.NodeWithLocation} node
 * @param {SourceToGeneratedMap} src_to_gen_map
 * @param {number[]} gen_line_offsets
 * @param {Partial<VolarCodeMapping['data']>} [filtered_data]
 * @param {number} [src_max_len]
 * @param {number} [gen_max_len]
 * @returns {CodeMapping}
 */
export function get_mapping_from_node(
	node,
	src_to_gen_map,
	gen_line_offsets,
	filtered_data,
	src_max_len,
	gen_max_len,
) {
	const mapping = __maybe_get_mapping_from_node(
		node,
		src_to_gen_map,
		gen_line_offsets,
		filtered_data,
		src_max_len,
		gen_max_len,
	);

	if (mapping instanceof Error) {
		throw mapping;
	}

	return mapping;
}
