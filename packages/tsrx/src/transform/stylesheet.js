/**
@import * as AST from 'estree';
@import { StylesheetRenderState, Visitors } from '../../types/index';
 */

import MagicString from 'magic-string';
import { walk } from 'zimmerframe';
import { unescape_css } from '../parse/style.js';
import {
	drops_selector,
	has_parent_rule_in_output,
	is_scope_root_ampersand,
	is_unnestable_at_rule,
} from '../analyze/css-analyze.js';

const regex_css_browser_prefix = /^-((webkit)|(moz)|(o)|(ms))-/;
const regex_css_ident_start = /^(-?([a-zA-Z_\\]|[^\x00-\x7f])|--)/;
const regex_css_number = /^[+-]?(\d+(\.\d*)?|\.\d+)(e[+-]?\d+)?$/i;
const regex_css_value_word_end = /[\s,'"(]/;
const regex_css_hex_escape = /[0-9a-fA-F]{1,6}/y;
// Whitespace as CSS reads it.
const regex_css_whitespace = /[ \t\n\r\f]/;

/** `none` and the CSS-wide keywords, which never name keyframes. */
const reserved_keyframes_names = new Set([
	'none',
	'initial',
	'inherit',
	'unset',
	'revert',
	'revert-layer',
	'default',
]);

/**
 * The `animation` shorthand gives a keyword to the longhand it is valid for, and
 * reads it as a keyframes name only once that longhand already has a value.
 * @type {Map<string, string>}
 */
const animation_keyword_longhands = new Map([
	['ease', 'easing'],
	['ease-in', 'easing'],
	['ease-out', 'easing'],
	['ease-in-out', 'easing'],
	['linear', 'easing'],
	['step-start', 'easing'],
	['step-end', 'easing'],
	['infinite', 'iteration-count'],
	['normal', 'direction'],
	['reverse', 'direction'],
	['alternate', 'direction'],
	['alternate-reverse', 'direction'],
	['none', 'fill-mode'],
	['forwards', 'fill-mode'],
	['backwards', 'fill-mode'],
	['both', 'fill-mode'],
	['running', 'play-state'],
	['paused', 'play-state'],
]);

const easing_functions = new Set(['cubic-bezier', 'steps', 'linear']);

/** Functions whose value after the first comma stands in for the function. */
const fallback_functions = new Set(['var', 'env']);

/**
 * A top-level token of a CSS value. `value` is a word's text, a string's
 * contents without quotes, or a function's lowercased name.
 * @typedef {{
 *   type: 'word' | 'string' | 'function' | 'comma',
 *   start: number,
 *   end: number,
 *   value: string,
 * }} CssValueToken
 */

/** @param {AST.CSS.Atrule} node */
const is_keyframes_node = (node) =>
	remove_css_prefix(ascii_lowercase(unescape_css(node.name))) === 'keyframes';

/**
 * `text` with ASCII letters lowercased, as CSS compares at-rule names: unlike
 * `toLowerCase`, it leaves letters such as the Kelvin sign (U+212A) alone.
 * @param {string} text
 * @returns {string}
 */
function ascii_lowercase(text) {
	return text.replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/**
 * The index after the escape at `index`: up to six hex digits and one
 * whitespace character after them, or the one character after the backslash
 * (CSS Syntax 4.3.7).
 * @param {string} code
 * @param {number} index index of the backslash
 * @returns {number}
 */
function skip_css_escape(code, index) {
	regex_css_hex_escape.lastIndex = index + 1;
	const hex = regex_css_hex_escape.exec(code);
	if (!hex) return index + 2;
	const after = index + 1 + hex[0].length;
	if (code.startsWith('\r\n', after)) return after + 2;
	return /[ \t\n\r\f]/.test(code[after] ?? '') ? after + 1 : after;
}

/**
 * @param {string} code
 * @param {number} start index of the opening quote
 * @param {number} end
 * @returns {number} index after the closing quote
 */
function skip_css_string(code, start, end) {
	let index = start + 1;
	while (index < end && code[index] !== code[start]) {
		index = code[index] === '\\' ? skip_css_escape(code, index) : index + 1;
	}
	return Math.min(index + 1, end);
}

/**
 * Split the source of a CSS value into top-level tokens, skipping whitespace
 * and comments. A function token spans its arguments.
 * @param {string} code
 * @param {number} start
 * @param {number} end
 * @param {Map<number, number>} [ends] the ends of functions read already, which
 *   `function_end` reads and adds to
 * @returns {CssValueToken[]}
 */
function tokenize_css_value(code, start, end, ends = new Map()) {
	/** @type {CssValueToken[]} */
	const tokens = [];
	let index = start;

	while (index < end) {
		const char = code[index];

		if (/\s/.test(char)) {
			index += 1;
		} else if (code.startsWith('/*', index)) {
			const close = code.indexOf('*/', index + 2);
			index = close === -1 || close >= end ? end : close + 2;
		} else if (char === ',') {
			tokens.push({ type: 'comma', start: index, end: index + 1, value: char });
			index += 1;
		} else if (char === '"' || char === "'") {
			const close = skip_css_string(code, index, end);
			tokens.push({
				type: 'string',
				start: index,
				end: close,
				value: code.slice(index + 1, close - 1),
			});
			index = close;
		} else {
			const word_start = index;
			while (
				index < end &&
				!regex_css_value_word_end.test(code[index]) &&
				!code.startsWith('/*', index)
			) {
				index = code[index] === '\\' ? skip_css_escape(code, index) : index + 1;
			}
			index = Math.min(index, end);
			const value = code.slice(word_start, index);

			if (code[index] !== '(') {
				tokens.push({ type: 'word', start: word_start, end: index, value });
				continue;
			}

			index = function_end(code, index, end, ends);
			tokens.push({ type: 'function', start: word_start, end: index, value: value.toLowerCase() });
		}
	}

	return tokens;
}

/**
 * The index after the `)` that closes the `(` at `open`, or `end` if none
 * does before it: strings and escapes in between are skipped, other
 * parentheses counted. The scan puts the end of each `(` it passes in `ends`
 * (`end` for one it leaves open), and takes the one it finds there for
 * `open`: a scan from that `(` would read the same text the same way, so the
 * arguments of nested functions (a `var()` in a `var()` fallback) are read
 * once, not once per level.
 * @param {string} code
 * @param {number} open
 * @param {number} end
 * @param {Map<number, number>} ends
 * @returns {number}
 */
function function_end(code, open, end, ends) {
	const known = ends.get(open);
	if (known !== undefined) return Math.min(known, end);

	/** @type {number[]} */
	const opens = [];
	let index = open;
	while (index < end) {
		const char = code[index];
		if (char === '"' || char === "'") {
			index = skip_css_string(code, index, end);
			continue;
		}
		const at = index;
		index = char === '\\' ? skip_css_escape(code, index) : index + 1;
		if (char === '(') {
			opens.push(at);
		} else if (char === ')') {
			ends.set(/** @type {number} */ (opens.pop()), index);
			if (opens.length === 0) return index;
		}
	}
	// Those left open run to `end`, as a scan from one would.
	for (const at of opens) ends.set(at, end);
	return Math.min(index, end);
}

/**
 * The tokens of a `var()` or `env()` fallback: the value after the first
 * top-level comma, which replaces the function when the variable is unset.
 * @param {string} code
 * @param {CssValueToken} token
 * @param {Map<number, number>} ends see `tokenize_css_value`
 * @returns {CssValueToken[]}
 */
function fallback_tokens(code, token, ends) {
	const open = code.indexOf('(', token.start);
	const close = code[token.end - 1] === ')' ? token.end - 1 : token.end;
	const args = tokenize_css_value(code, open + 1, close, ends);
	const comma = args.findIndex((arg) => arg.type === 'comma');
	return comma === -1 ? [] : args.slice(comma + 1);
}

/**
 * The tokens of an `animation` or `animation-name` value that name keyframes.
 * A `var()` or `env()` fallback is read where the function is, as the value
 * it stands for; one in another is read without a call per level, so that
 * thousands of them can't overflow the stack.
 * @param {string} code
 * @param {CssValueToken[]} tokens
 * @param {boolean} shorthand
 * @param {Map<number, number>} [ends] see `tokenize_css_value`
 * @returns {CssValueToken[]}
 */
function keyframes_name_tokens(code, tokens, shorthand, ends = new Map()) {
	/** @type {CssValueToken[]} */
	const names = [];
	// Longhands of the current animation that have a value
	/** @type {Set<string>} */
	const set_longhands = new Set();
	// The token lists being read, innermost last, and the next token of each
	/** @type {Array<{ tokens: CssValueToken[], next: number }>} */
	const lists = [{ tokens, next: 0 }];

	while (lists.length > 0) {
		const list = /** @type {{ tokens: CssValueToken[], next: number }} */ (lists.at(-1));
		if (list.next === list.tokens.length) {
			lists.pop();
			continue;
		}
		const token = list.tokens[list.next++];

		if (token.type === 'comma') {
			set_longhands.clear();
		} else if (token.type === 'string') {
			names.push(token);
		} else if (token.type === 'function') {
			if (fallback_functions.has(token.value)) {
				lists.push({ tokens: fallback_tokens(code, token, ends), next: 0 });
			} else if (easing_functions.has(token.value)) {
				set_longhands.add('easing');
			}
		} else if (regex_css_number.test(token.value)) {
			set_longhands.add('iteration-count');
		} else if (regex_css_ident_start.test(token.value)) {
			// An escaped keyword is still the keyword: `\65 ase` is `ease`
			const keyword = keyframes_key(token).toLowerCase();
			const longhand = shorthand ? animation_keyword_longhands.get(keyword) : undefined;
			if (longhand && !set_longhands.has(longhand)) {
				set_longhands.add(longhand);
			} else if (!reserved_keyframes_names.has(keyword)) {
				names.push(token);
			}
		}
	}

	return names;
}

/**
 * The name a keyframes name token stands for, with its escapes decoded, so
 * that `spin\31 `, `spin\31`, and `spin1` name the same keyframes, as in CSS.
 * @param {CssValueToken} token
 * @returns {string}
 */
function keyframes_key(token) {
	return unescape_css(token.value);
}

/**
 * Where the hash goes in front of a keyframes name: inside a string's quotes.
 * @param {CssValueToken} token
 * @returns {number}
 */
function keyframes_name_start(token) {
	return token.type === 'string' ? token.start + 1 : token.start;
}

/**
 * @param {string} name
 * @returns {string}
 */
function remove_css_prefix(name) {
	return name.replace(regex_css_browser_prefix, '');
}

/**
 * Walk backwards until we find a non-whitespace character
 * @param {number} end
 * @param {StylesheetRenderState} state
 */
function remove_preceding_whitespace(end, state) {
	let start = end;
	while (/\s/.test(state.code.original[start - 1])) start--;
	if (start < end) state.code.remove(start, end);
}

/**
 * Escape each `/` in the text from `start` to `end`, which the output puts
 * inside a comment, so that no `*` before it ends the comment: the end of a
 * comment or a string in the text, or a `*` the output moves next to it by
 * dropping `:global(`, `)` or `:global` in between.
 *
 * @param {number} start
 * @param {number} end
 * @param {MagicString} code
 */
function escape_comment_ends(start, end, code) {
	for (let i = start; i < end; i++) {
		if (code.original[i] === '/') code.prependRight(i, '\\');
	}
}

/**
 * The comma between two selectors of a list: the last one before the next
 * selector that isn't in a CSS comment, which can hold a comma too. Comments
 * are found from the start, as CSS reads them (they don't nest), past the
 * HTML comments the parser also skips; a comma in an HTML comment still
 * counts, as it did before.
 *
 * @param {string} source
 * @param {number} start the end of the selector before it
 * @param {number} end the start of the selector after it
 * @returns {number}
 */
function separator_comma(source, start, end) {
	let comma = -1;
	for (let i = start; i < end;) {
		if (source.startsWith('/*', i)) {
			const close = source.indexOf('*/', i + 2);
			i = close === -1 ? end : Math.min(close + 2, end);
		} else if (source.startsWith('<!--', i)) {
			const close = source.indexOf('-->', i + 4);
			const stop = close === -1 ? end : Math.min(close + 3, end);
			for (let j = i; j < stop; j++) if (source[j] === ',') comma = j;
			i = stop;
		} else {
			if (source[i] === ',') comma = i;
			i++;
		}
	}
	if (comma !== -1) return comma;
	let i = end;
	while (source[i] !== ',') i--;
	return i;
}

/**
 * Mark a rule's selector unused when a compound of it with `:root` or `:host`
 * has a `:has()` whose arguments all match nothing: the output would write
 * an empty `:has()`, which is invalid and makes the browser drop the whole
 * selector list, as `:root:has(.missing), .icon` would lose `.icon`. Such a
 * selector can't match, as one whose other compounds' `:has()` matches
 * nothing, which the pruner leaves unused. Global blocks aren't pruned.
 *
 * @param {AST.CSS.StyleSheet} stylesheet
 */
function unuse_selectors_with_emptied_has(stylesheet) {
	walk(/** @type {AST.CSS.Node} */ (stylesheet), null, {
		Rule(node, { next }) {
			if (node.metadata.is_global_block) return;
			for (const selector of node.prelude.children) {
				if (
					selector.metadata.used &&
					selector.children.some(
						({ metadata, selectors }) =>
							metadata.is_global_like &&
							selectors.some(
								(simple) =>
									simple.type === 'PseudoClassSelector' &&
									simple.name === 'has' &&
									simple.args !== null &&
									simple.args.children.every((argument) => !argument.metadata.used),
							),
					)
				) {
					selector.metadata.used = false;
					// As for a selector no element matched, nothing in it is scoped, so
					// no hash is written into the comment, or after it.
					walk(/** @type {AST.CSS.Node} */ (selector), null, {
						RelativeSelector(relative_selector, context) {
							relative_selector.metadata.scoped = false;
							context.next();
						},
					});
				}
			}
			next();
		},
	});
}

/** @param {AST.CSS.Rule} rule */
function is_used(rule) {
	return rule.prelude.children.some((selector) => selector.metadata.used);
}

/**
 * Whether `selector`, which starts with a lone bare `:global`, starts with a
 * combinator once that and the lone bare `:global`s after it are dropped.
 *
 * @param {AST.CSS.ComplexSelector} selector
 * @returns {boolean}
 */
function starts_with_combinator(selector) {
	for (const relative_selector of selector.children.slice(1)) {
		const { combinator, selectors } = relative_selector;
		if (combinator && combinator.name !== ' ') return true;
		const [first] = selectors;
		const bare_global =
			selectors.length === 1 &&
			first.type === 'PseudoClassSelector' &&
			first.name === 'global' &&
			first.args === null;
		if (!bare_global) return false;
	}
	return false;
}

/**
 * @param {Array<AST.CSS.Node>} path
 */
function is_in_global_block(path) {
	return path.some((node) => node.type === 'Rule' && node.metadata.is_global_block);
}

/**
 * Check if we're inside a pseudo-class selector that's INSIDE a :global() wrapper
 * or adjacent to a :global modifier
 * @param {AST.CSS.Node[]} path
 */
function is_in_global_pseudo(path) {
	// Walk up the path to find if we're inside a :global() pseudo-class selector with args
	// or if we're in a pseudo-class that's in the same RelativeSelector as a :global modifier
	for (let i = path.length - 1; i >= 0; i--) {
		const node = path[i];

		// Case 1: :global(...) with args - we're inside it
		if (node.type === 'PseudoClassSelector' && node.name === 'global' && node.args !== null) {
			return true;
		}

		// Case 2: We're in a PseudoClassSelector (like :is, :where, :has, :not)
		// Check if there's a :global modifier in the same RelativeSelector
		if (
			node.type === 'PseudoClassSelector' &&
			(node.name === 'is' || node.name === 'where' || node.name === 'has' || node.name === 'not')
		) {
			// Look for the parent RelativeSelector
			for (let j = i - 1; j >= 0; j--) {
				const ancestor = path[j];
				if (ancestor.type === 'RelativeSelector') {
					// Check if this RelativeSelector has a :global modifier (no args)
					const hasGlobalModifier = ancestor.selectors.some(
						(s) => s.type === 'PseudoClassSelector' && s.name === 'global' && s.args === null,
					);
					if (hasGlobalModifier) {
						return true;
					}
					break;
				}
			}
		}
	}
	return false;
}

/**
 * Check if a rule has :global in the middle (like `div :global p`)
 * These rules should treat nested selectors as global
 * @param {AST.CSS.Rule} rule
 */
function has_global_in_middle(rule) {
	for (const complex_selector of rule.prelude.children) {
		for (let i = 0; i < complex_selector.children.length; i++) {
			const child = complex_selector.children[i];
			// Check if this is a :global selector that's not at the start
			if (i > 0 && child.metadata.is_global) {
				return true;
			}
		}
	}
	return false;
}

/**
 * Drop the `:global` or `:global(` and `)` text. This empties the text with
 * `update` instead of calling `remove`, which would also drop what the
 * `SelectorList` visitor inserted at these edges: the comment that opens before
 * a pruned selector starting with `:global(`, or the end of the comment over
 * the pruned selectors right before one.
 *
 * A type selector can only start a compound, so one that starts the argument
 * of a `:global(...)` after the start of its compound goes in an `:is()`:
 * `.a:global(div.x)` becomes `.a:is(div).x`, which matches the same elements
 * with the same specificity, where dropping the wrapper gave `.adiv.x`, with
 * another class.
 *
 * The whitespace around the argument goes too: in `:global( .x)` it is no
 * combinator, but it would be one without the parentheses, so
 * `.a:global( .x)` gave `.a .x`. A hex escape that ends the argument gets a
 * space in place of the `)`, which it takes as its own, so that it can't take
 * whitespace that follows instead: `.a:global(.\31) .b` gave `.a.\31 .b`,
 * one compound.
 *
 * @param {AST.CSS.PseudoClassSelector} selector
 * @param {AST.CSS.Combinator | null} combinator
 * @param {StylesheetRenderState} state
 * @param {boolean} kept whether the output keeps the selector, which
 *   minifying removes before this runs if not
 * @param {boolean} [after_start] whether `selector` isn't the first of its
 *   compound, in a selector the output keeps
 * @param {number} [exposed] where the selector before a bare `:global`
 *   ends, if it meets what follows the `:global` in the output (see
 *   `exposed_end`), or -1
 */
function remove_global_pseudo_class(
	selector,
	combinator,
	state,
	kept,
	after_start = false,
	exposed = -1,
) {
	if (selector.args === null) {
		// div :global.x becomes div.x, and so does div /* c */ :global.x: the
		// descendant combinator runs over the comments in it.
		const start = combinator?.name === ' ' ? combinator.start : selector.start;
		if (kept) write_cr_as_space(start, state);
		const end = selector.start + ':global'.length;
		// A hex escape that meets the whitespace after it in the output would take
		// that as its own, and the combinator with it: `:global.a.\31:global .b`
		// gave `.a.\31 .b`, one compound. A space in its place ends the escape.
		const space =
			kept &&
			exposed !== -1 &&
			regex_css_whitespace.test(state.code.original[end] ?? '') &&
			ends_with_open_hex_escape(state.code.original, exposed);
		state.code.update(start, end, space ? ' ' : '');
	} else {
		const args = selector.args;
		const type = after_start ? leading_type_selector(args) : null;
		state.code.update(selector.start, selector.start + ':global('.length, type ? ':is(' : '');
		if (type) state.code.appendLeft(type.end, ')');
		remove_whitespace(selector.start + ':global('.length, args.start, state);
		const closed = remove_whitespace(args.end, selector.end - 1, state);
		const last = args.children.at(-1)?.children.at(-1)?.selectors.at(-1);
		// Not after a comment, or the `)` of the `:is()`, which end it already.
		const space =
			kept &&
			closed &&
			last !== undefined &&
			last !== type &&
			ends_with_hex_escape(state.code.original, last.start, args.end);
		state.code.update(selector.end - 1, selector.end, space ? ' ' : '');
		if (kept) write_cr_as_space(args.end, state);
	}
}

/**
 * Write a CR that ends a hex escape right before `index`, where the output
 * drops text, as a space. CSS reads a CR and an LF after it as one newline,
 * so the escape would take an LF that dropping the text brings next to it,
 * and the combinator with it: `:global(.\31<CR>)<LF>.x` gave `.\31<CR><LF>.x`,
 * one compound, and so did `:global(.\31<CR>):global<LF>:global(.x)`. A space
 * ends the escape as the CR did. Not a CR right after a `\`, which CSS reads as
 * no escape, where a space would make one; nor a CR before an LF, which is one
 * newline already.
 *
 * @param {number} index
 * @param {StylesheetRenderState} state
 */
function write_cr_as_space(index, state) {
	const source = state.code.original;
	if (source[index - 1] !== '\r' || source[index] === '\n') return;
	if (ends_with_open_hex_escape(source, index - 1)) state.code.update(index - 1, index, ' ');
}

/**
 * Whether a hex escape with nothing after it to end it ends right before
 * `index`: one to six hex digits after a `\` that starts an escape.
 *
 * @param {string} source
 * @param {number} index
 */
function ends_with_open_hex_escape(source, index) {
	let i = index - 1;
	while (i >= index - 6 && /[0-9a-fA-F]/.test(source[i] ?? '')) i--;
	if (i === index - 1 || source[i] !== '\\') return false;
	// The `\` starts the escape only after an even number of others.
	let backslashes = 0;
	while (source[i - 1 - backslashes] === '\\') backslashes++;
	return backslashes % 2 === 0;
}

/**
 * Drop the CSS whitespace from `start` to `end`, which holds only whitespace
 * and comments, as the parser reads them there, and keep the comments: one
 * with no whitespace around it is no combinator. Whitespace that CSS reads as
 * part of a name, such as U+00A0, which the parser skips there too, leaves it
 * all as written.
 *
 * @param {number} start
 * @param {number} end
 * @param {StylesheetRenderState} state
 * @returns {boolean} whether nothing is left of it
 */
function remove_whitespace(start, end, state) {
	const source = state.code.original;
	/** @type {Array<[number, number]>} */
	const runs = [];
	let comments = false;
	let i = start;
	while (i < end) {
		const [open, close] = source.startsWith('/*', i)
			? ['/*', '*/']
			: source.startsWith('<!--', i)
				? ['<!--', '-->']
				: [null, null];
		if (open) {
			const index = source.indexOf(close, i + open.length);
			i = index === -1 ? end : Math.min(index + close.length, end);
			comments = true;
		} else if (regex_css_whitespace.test(source[i])) {
			const run = i;
			while (i < end && regex_css_whitespace.test(source[i])) i++;
			runs.push([run, i]);
		} else {
			return false;
		}
	}
	for (const [run_start, run_end] of runs) state.code.update(run_start, run_end, '');
	return !comments;
}

/**
 * Whether the text from `start` to `end` ends with a hex escape that no
 * whitespace ends, so that whitespace right after it would (`\31` in
 * `.\31 .b`).
 *
 * @param {string} source
 * @param {number} start the start of a simple selector
 * @param {number} end
 * @returns {boolean}
 */
function ends_with_hex_escape(source, start, end) {
	let open = false;
	for (let i = start; i < end;) {
		if (source[i] === '\\') {
			const escape_end = skip_css_escape(source, i);
			open = /[0-9a-fA-F]/.test(source[i + 1] ?? '') && /[0-9a-fA-F]/.test(source[escape_end - 1]);
			i = escape_end;
		} else {
			open = false;
			i++;
		}
	}
	return open;
}

/**
 * Whether the output prunes `selector`, or a selector around it: the
 * `SelectorList` visitor comments out (or, minified, removes) an unused one,
 * except in a global block or the arguments of a global compound.
 *
 * @param {AST.CSS.ComplexSelector} selector
 * @param {AST.CSS.Node[]} path
 * @returns {boolean}
 */
function is_pruned(selector, path) {
	if (is_in_global_block(path)) return false;
	for (let i = 0; i <= path.length; i++) {
		const node = i === path.length ? selector : path[i];
		const ancestors = path.slice(0, i);
		if (node.type === 'ComplexSelector' && !node.metadata.used && !is_in_global_pseudo(ancestors)) {
			return true;
		}
	}
	return false;
}

/**
 * The type selector (`div`, `*`, `svg|a`) `list` starts with, if any, and no
 * combinator before it (`:global(> i)` keeps its `>`, which no `:is()` can
 * hold). In a pseudo-class's argument the parser reads a name like `n`,
 * `odd` or `n-1` as an `Nth`, which here is a type selector too.
 *
 * @param {AST.CSS.SelectorList} list
 * @returns {AST.CSS.TypeSelector | AST.CSS.Nth | null}
 */
function leading_type_selector(list) {
	const relative = list.children[0]?.children[0];
	const first = relative?.combinator === null ? relative.selectors[0] : null;
	if (first?.type === 'TypeSelector') return first;
	// One that is a name (`odd`, `n-1`), not `+n` or `2n+1`.
	return first?.type === 'Nth' && /^-?[a-z_][\w-]*$/i.test(first.value) ? first : null;
}

/**
 * Put each type selector right after a `:global(...)` in `relative_selector`
 * in an `:is()`: dropping the wrapper would run it into what the wrapper
 * holds (`:global(.x)div` gave `.xdiv`), as `leading_type_selector` says of
 * one in the wrapper. Not in a pruned selector, which minifying removes
 * before this runs, so the text would outlast it.
 *
 * @param {AST.CSS.RelativeSelector} relative_selector
 * @param {StylesheetRenderState} state
 */
function wrap_type_after_global(relative_selector, state) {
	relative_selector.selectors.forEach((selector, i) => {
		if (is_type_after_global(relative_selector, i)) {
			state.code.prependRight(selector.start, ':is(');
			state.code.appendLeft(selector.end, ')');
		}
	});
}

/**
 * Whether the selector at `index` of `relative_selector` is a type selector
 * right after a `:global(...)`, which `wrap_type_after_global` puts in an
 * `:is()`.
 *
 * @param {AST.CSS.RelativeSelector} relative_selector
 * @param {number} index
 */
function is_type_after_global(relative_selector, index) {
	const previous = relative_selector.selectors[index - 1];
	const selector = relative_selector.selectors[index];
	return (
		previous?.type === 'PseudoClassSelector' &&
		previous.name === 'global' &&
		previous.args !== null &&
		(selector.type === 'TypeSelector' ||
			(selector.type === 'Nth' && /^-?[a-z_][\w-]*$/i.test(selector.value)))
	);
}

/**
 * Where the selector before the bare `:global` at `index` of the compound at
 * `compound` of `selector` ends, if it meets the whitespace after the
 * `:global` in the output once the text between them is dropped, or -1. That
 * text is the bare `:global`s right before it, and a descendant combinator
 * dropped with the first `:global` of a compound (see `drops_combinator`),
 * with the bare `:global`s that end the compound before it: a comment and a
 * space between `.a.\62` and `:global .b`.
 *
 * The hash of a compound that takes one (`takes_hash`) goes after its last
 * selector but pseudo-classes and pseudo-elements, and so between them, and
 * so does the `)` of the `:is()` a type selector after a `:global(...)` goes
 * in. Only the last of the `:global`s that text holds has whitespace after it
 * that the output keeps, so the text is read once.
 *
 * @param {AST.CSS.ComplexSelector} selector
 * @param {number} compound
 * @param {number} index
 * @param {(relative_selector: AST.CSS.RelativeSelector) => boolean} takes_hash
 * @param {(relative_selector: AST.CSS.RelativeSelector) => boolean} drops_combinator
 * @param {string} source
 */
function exposed_end(selector, compound, index, takes_hash, drops_combinator, source) {
	let relative_selector = selector.children[compound];
	let selectors = relative_selector.selectors;
	const next = selector.children[compound + 1];
	if (
		!regex_css_whitespace.test(source[selectors[index].end] ?? '') ||
		(index === selectors.length - 1 && next !== undefined && drops_combinator(next))
	) {
		return -1;
	}
	// Where the dropped text starts, and the selector before it.
	let at = selectors[index].start;
	let i = index;
	for (;;) {
		if (i === 0) {
			if (compound === 0 || !drops_combinator(relative_selector)) return -1;
			at = /** @type {AST.CSS.Combinator} */ (relative_selector.combinator).start;
			relative_selector = selector.children[--compound];
			selectors = relative_selector.selectors;
			i = selectors.length;
		}
		const previous = selectors[i - 1];
		if (previous.end !== at) return -1;
		if (!is_bare_global(previous)) break;
		at = previous.start;
		i--;
	}
	if (
		is_type_after_global(relative_selector, i - 1) ||
		(takes_hash(relative_selector) &&
			selectors[i - 1].type !== 'PseudoClassSelector' &&
			selectors[i - 1].type !== 'PseudoElementSelector')
	) {
		return -1;
	}
	return at;
}

/**
 * @param {AST.CSS.SimpleSelector} selector
 */
function is_bare_global(selector) {
	return (
		selector.type === 'PseudoClassSelector' && selector.name === 'global' && selector.args === null
	);
}

/**
 * Drop the `;` of each empty declaration in `block` (`;;`, or a `;` after a
 * rule), which the parser skips: every `;` outside its children and comments
 * but the one that ends a declaration.
 *
 * @param {AST.CSS.Block} block
 * @param {StylesheetRenderState} state
 */
function remove_empty_declarations(block, state) {
	const source = state.code.original;
	let child = 0;
	let ends_declaration = false;
	let i = block.start + 1;
	while (i < block.end - 1) {
		const next = block.children[child];
		if (next && i >= next.start) {
			ends_declaration = next.type === 'Declaration';
			i = next.end;
			child++;
		} else if (source.startsWith('/*', i)) {
			const close = source.indexOf('*/', i + 2);
			i = close === -1 ? block.end - 1 : close + 2;
		} else {
			if (source[i] === ';') {
				if (ends_declaration) ends_declaration = false;
				else state.code.update(i, i + 1, '');
			}
			i++;
		}
	}
}

/**
 * Escape each `*` and `/` pair in `node`'s text, which goes inside a comment
 * the output adds around it: the end of a comment in it, or of a string.
 *
 * @param {{ start: number, end: number }} node
 * @param {MagicString} code
 */
function escape_comment_close(node, code) {
	for (let i = node.start; i < node.end - 1; i++) {
		if (code.original[i] === '*' && code.original[i + 1] === '/') code.prependRight(i + 1, '\\');
	}
}

/** At-rules that are valid only at the start of a stylesheet, not just outside a style rule. */
const leading_at_rules = new Set(['import', 'charset', 'namespace']);

/** Group rules that can't be written again around a moved at-rule. */
const fixed_wrappers = new Set(['layer', 'when', 'else']);

/**
 * Move an at-rule a style rule can't hold, such as `@keyframes` or
 * `@font-face`, out of the style rules around it in the output, which would
 * leave it invalid, to just before the outermost of them. The group rules
 * between (`@media`) are written around it again, so it keeps their
 * conditions. Its own edits, such as a keyframes name's hash, move with it.
 *
 * @param {AST.CSS.Atrule} node
 * @param {AST.CSS.Node[]} path
 * @param {StylesheetRenderState} state
 */
function lift_out_of_style_rules(node, path, state) {
	if (
		!is_unnestable_at_rule(node) ||
		leading_at_rules.has(remove_css_prefix(node.name.toLowerCase()))
	) {
		return;
	}
	// The rules whose selector the output drops (`:global { ... }`) leave none.
	const outer = path.findIndex((ancestor) => ancestor.type === 'Rule' && !drops_selector(ancestor));
	if (outer === -1) return;
	const wrappers = /** @type {AST.CSS.Atrule[]} */ (
		path.slice(outer + 1).filter((ancestor) => ancestor.type === 'Atrule')
	);
	// One in an at-rule that moves already moves with it. A `@layer` written
	// again elsewhere would change the order of layers, or be a layer of its
	// own if it has no name, and an `@else` (or the `@when` before one) belongs
	// to the chain of conditions it is in, so one in those stays where it is.
	if (
		wrappers.some(
			(wrapper) =>
				is_unnestable_at_rule(wrapper) ||
				fixed_wrappers.has(remove_css_prefix(unescape_css(wrapper.name).toLowerCase())),
		)
	) {
		return;
	}

	for (const wrapper of wrappers.reverse()) {
		const prelude = state.code.original.slice(
			wrapper.start,
			/** @type {AST.CSS.Block} */ (wrapper.block).start + 1,
		);
		state.code.prependRight(node.start, `${prelude} `);
		state.code.appendLeft(node.end, ' }');
	}
	if (!state.minify) state.code.appendLeft(node.end, ' ');
	state.code.move(node.start, node.end, path[outer].start);
}

/**
 * @param {StylesheetRenderState} state
 * @param {number} index
 */
function append_hash(state, index) {
	state.code.prependRight(index, `${state.hash}-`);
}

/**
 * @param {AST.CSS.Rule} rule
 * @param {boolean} is_in_global_block
 */
function is_empty(rule, is_in_global_block) {
	if (rule.metadata.is_global_block) {
		return rule.block.children.length === 0;
	}

	// Rules with :global in the middle (like `div :global p`) should treat nested rules as global
	return is_block_empty(rule.block, is_in_global_block || has_global_in_middle(rule));
}

/**
 * At-rules that only group what is in them, which keep nothing when it is all
 * empty. Not `@layer`: a layer block, even an empty one, puts its layer in the
 * cascade's order of layers, so it always counts.
 */
const group_at_rules = new Set([
	'media',
	'supports',
	'container',
	'scope',
	'starting-style',
	'when',
	'else',
	'document',
]);

/**
 * Whether `block` puts nothing in the output: no declaration, no rule that is
 * used and not empty itself, and no at-rule with something in it. A group
 * rule (`@media`) has something in it only when what it holds isn't empty.
 *
 * @param {AST.CSS.Block} block
 * @param {boolean} is_in_global_block whether every rule in it is kept
 * @returns {boolean}
 */
function is_block_empty(block, is_in_global_block) {
	for (const child of block.children) {
		if (child.type === 'Declaration') {
			return false;
		}

		if (child.type === 'Rule') {
			if ((is_used(child) || is_in_global_block) && !is_empty(child, is_in_global_block)) {
				return false;
			}
		}

		if (child.type === 'Atrule') {
			const name = remove_css_prefix(unescape_css(child.name).toLowerCase());
			// A layer block sets the order of layers, and a `@keyframes` defines
			// its name (over an earlier one of the name) even when empty.
			if (child.block === null || name === 'layer' || name === 'keyframes') return false;
			if (group_at_rules.has(name)) {
				if (!is_block_empty(child.block, is_in_global_block)) return false;
			} else if (child.block.children.length > 0) {
				return false;
			}
		}
	}

	return true;
}

/** @type {Visitors<AST.CSS.Node, StylesheetRenderState>} */
const visitors = {
	_: (node, context) => {
		context.state.code.addSourcemapLocation(node.start);
		context.state.code.addSourcemapLocation(node.end);
		context.next();
	},
	Atrule(node, { state, next, path }) {
		lift_out_of_style_rules(node, path, state);

		if (is_keyframes_node(node)) {
			const prelude = tokenize_css_value(
				state.code.original,
				node.start + node.name.length + 1,
				node.block?.start ?? node.end,
			);
			const token = prelude[0];

			if (token?.type === 'word' || token?.type === 'string') {
				const name = token.value;
				const start = keyframes_name_start(token);

				if (name.startsWith('-global-')) {
					state.code.remove(start, start + 8);
				} else if (!is_in_global_block(path)) {
					const key = keyframes_key(token);
					append_hash(state, start);
					state.keyframes[key]?.indexes.forEach((index) => append_hash(state, index));
					state.keyframes[key] = { indexes: [], local: true };
				}
			}

			return; // don't transform anything within
		}

		next();
	},
	Declaration(node, { state }) {
		const property = node.property && remove_css_prefix(node.property.toLowerCase());
		if (property === 'animation' || property === 'animation-name') {
			// The value starts after the `:`, which can follow whitespace and
			// comments (`animation :spin 1s`, `animation /* c */ :spin 1s`).
			const source = state.code.original;
			let start = node.start + node.property.length;
			while (start < node.end) {
				if (/\s/.test(source[start])) {
					start += 1;
				} else if (source.startsWith('/*', start)) {
					const close = source.indexOf('*/', start + 2);
					start = close === -1 ? node.end : close + 2;
				} else {
					break;
				}
			}
			if (state.code.original[start] === ':') start += 1;
			// The ends of the functions in the value, read once for all of it.
			/** @type {Map<number, number>} */
			const ends = new Map();
			const tokens = tokenize_css_value(state.code.original, start, node.end, ends);

			for (const token of keyframes_name_tokens(
				state.code.original,
				tokens,
				property === 'animation',
				ends,
			)) {
				const index = keyframes_name_start(token);
				const key = keyframes_key(token);
				state.keyframes[key] ??= { indexes: [], local: undefined };
				if (state.keyframes[key].local) {
					append_hash(state, index);
				} else {
					state.keyframes[key].indexes.push(index);
				}
			}
		}
	},
	Rule(node, { state, next, visit, path }) {
		if (is_empty(node, is_in_global_block(path))) {
			state.code.prependRight(node.start, '/* (empty) ');
			state.code.appendLeft(node.end, '*/');
			escape_comment_close(node, state.code);

			return;
		}

		if (!is_used(node) && !is_in_global_block(path)) {
			state.code.prependRight(node.start, '/* (unused) ');
			state.code.appendLeft(node.end, '*/');
			escape_comment_close(node, state.code);

			return;
		}

		if (drops_selector(node)) {
			// `:global {...}`
			// Without its braces, a last declaration with no `;` would run into
			// what follows the block (`color: red .k { ... }`).
			const last = node.block.children.at(-1);
			if (
				last?.type === 'Declaration' &&
				/^\s*$/.test(state.code.original.slice(last.end, node.block.end - 1))
			) {
				state.code.appendLeft(last.end, ';');
			}
			// Out of a style rule, the block's empty declarations (`;;`) would be
			// left where no declaration can be.
			if (!has_parent_rule_in_output(node)) remove_empty_declarations(node.block, state);
			if (state.minify) {
				state.code.remove(node.start, node.block.start + 1);
				state.code.remove(node.block.end - 1, node.end);
			} else {
				state.code.prependRight(node.start, '/* ');
				state.code.appendLeft(node.block.start + 1, '*/');
				escape_comment_close({ start: node.start, end: node.block.start }, state.code);

				state.code.prependRight(node.block.end - 1, '/*');
				state.code.appendLeft(node.block.end, '*/');
			}

			// don't recurse into selectors but visit the body
			visit(node.block);
			return;
		}

		next();
	},
	SelectorList(node, { state, next, path }) {
		// Only add comments if we're not inside a complex selector that itself is unused or a global block
		// or inside a pseudo-class that's part of a global selector
		if (
			!is_in_global_block(path) &&
			!is_in_global_pseudo(path) &&
			!path.find((n) => n.type === 'ComplexSelector' && !n.metadata.used)
		) {
			const children = node.children;
			let pruning = false;
			let prune_start = children[0].start;
			let last = prune_start;
			let has_previous_used = false;
			// Where the text in the `/* (unused) ... */` comment starts.
			let comment_start = prune_start;

			for (let i = 0; i < children.length; i += 1) {
				const selector = children[i];

				if (selector.metadata.used === pruning) {
					if (pruning) {
						const i = separator_comma(state.code.original, last, selector.start);

						if (state.minify) {
							state.code.remove(prune_start, has_previous_used ? i : i + 1);
						} else {
							state.code.appendRight(has_previous_used ? i : i + 1, '*/');
							escape_comment_ends(comment_start, has_previous_used ? i : i + 1, state.code);
						}
					} else {
						comment_start = selector.start;
						if (i === 0) {
							if (state.minify) {
								prune_start = selector.start;
							} else {
								state.code.prependRight(selector.start, '/* (unused) ');
							}
						} else {
							if (state.minify) {
								prune_start = last;
							} else {
								state.code.overwrite(last, selector.start, ` /* (unused) `);
							}
						}
					}

					pruning = !pruning;
				}

				if (!pruning && selector.metadata.used) {
					has_previous_used = true;
				}

				last = selector.end;
			}

			if (pruning) {
				if (state.minify) {
					state.code.remove(prune_start, last);
				} else {
					state.code.appendLeft(last, '*/');
					escape_comment_ends(comment_start, last, state.code);
				}
			}
		}

		// if we're in a `:is(...)` or whatever, keep existing specificity bump state
		let specificity = state.specificity;

		// if this selector list belongs to a rule, require a specificity bump for the
		// first scoped selector but only if we're at the top level
		let parent = path.at(-1);
		if (parent?.type === 'Rule') {
			specificity = { bumped: false };

			/** @type {AST.CSS.Rule | null} */
			let rule = parent.metadata.parent_rule;

			while (rule) {
				if (rule.metadata.has_local_selectors) {
					specificity = { bumped: true };
					break;
				}
				rule = rule.metadata.parent_rule;
			}
		}

		next({ ...state, specificity });
	},
	ComplexSelector(node, context) {
		const before_bumped = context.state.specificity.bumped;

		// Check if we're inside a :has/:is/:where/:not pseudo-class that's part of a global selector
		// In that case, we should still scope the contents even though the parent is global
		const parentPath = context.path;
		let insideScopingPseudo = false;

		// Walk up the path to find if we're inside args of :has/:is/:where/:not
		for (let i = parentPath.length - 1; i >= 0; i--) {
			const pathNode = parentPath[i];

			// Check if we're inside a SelectorList that belongs to a scoping pseudo-class
			if (pathNode.type === 'SelectorList' && i > 0) {
				const parent = parentPath[i - 1];
				if (
					parent.type === 'PseudoClassSelector' &&
					(parent.name === 'has' ||
						parent.name === 'is' ||
						parent.name === 'where' ||
						parent.name === 'not')
				) {
					// Now check if this pseudo-class is part of a global RelativeSelector
					for (let j = i - 2; j >= 0; j--) {
						if (
							parentPath[j].type === 'RelativeSelector' &&
							/** @type {AST.CSS.RelativeSelector} */ (parentPath[j]).metadata?.is_global
						) {
							insideScopingPseudo = true;
							break;
						}
					}
					break;
				}
			}
		}

		// Text written into a pruned selector would outlast it when minifying,
		// which removes it before this runs.
		const kept = !is_pruned(node, context.path);

		/**
		 * Whether the compound is a global one, whose first selector is a
		 * `:global`, read as such here.
		 * @param {AST.CSS.RelativeSelector} relative_selector
		 */
		const global_compound = (relative_selector) =>
			relative_selector.metadata.is_global && !insideScopingPseudo;
		/**
		 * Skip scoping if we're inside a global block, or a pruned selector,
		 * whose hash a minified output would keep on its own
		 * (`.missing:is(.icon), .wrap` gave `.<hash> .wrap.<hash>`). A compound
		 * with :root or :host never takes the hash, nor the specificity bump,
		 * which goes to the next compound as it does after :root alone.
		 * @param {AST.CSS.RelativeSelector} relative_selector
		 */
		const is_scoped = (relative_selector) =>
			kept &&
			relative_selector.metadata.scoped &&
			!relative_selector.metadata.is_global_like &&
			!is_in_global_block(context.path);
		/**
		 * An `&` stands for the rule around it, which has the hash already,
		 * except directly in a `@scope`, where it is the scope's root.
		 * @param {AST.CSS.RelativeSelector} relative_selector
		 */
		const is_nested = (relative_selector) =>
			relative_selector.selectors.some((s) => s.type === 'NestingSelector') &&
			!is_scope_root_ampersand(node.metadata.rule);
		/**
		 * Whether the compound takes the hash (see below).
		 * @param {AST.CSS.RelativeSelector} relative_selector
		 */
		const takes_hash = (relative_selector) =>
			!global_compound(relative_selector) &&
			is_scoped(relative_selector) &&
			!is_nested(relative_selector);
		/**
		 * Whether the descendant combinator before the compound is dropped with
		 * its first selector, a bare `:global` (see `remove_global_pseudo_class`).
		 * @param {AST.CSS.RelativeSelector} relative_selector
		 */
		const drops_combinator = (relative_selector) =>
			global_compound(relative_selector) &&
			relative_selector.combinator?.name === ' ' &&
			is_bare_global(relative_selector.selectors[0]);

		for (const [compound, relative_selector] of node.children.entries()) {
			const scoped = is_scoped(relative_selector);
			const nested = is_nested(relative_selector);
			/** @param {number} i */
			const exposed = (i) =>
				exposed_end(node, compound, i, takes_hash, drops_combinator, context.state.code.original);
			if (global_compound(relative_selector)) {
				const global = /** @type {AST.CSS.PseudoClassSelector} */ (relative_selector.selectors[0]);
				remove_global_pseudo_class(
					global,
					relative_selector.combinator,
					context.state,
					kept,
					false,
					exposed(0),
				);
				// So is any other :global(...) of the compound (`:global(div):global(.x)`).
				for (const [i, selector] of relative_selector.selectors.entries()) {
					if (i > 0 && selector.type === 'PseudoClassSelector' && selector.name === 'global') {
						remove_global_pseudo_class(selector, null, context.state, kept, kept, exposed(i));
					}
				}
				if (kept) wrap_type_after_global(relative_selector, context.state);

				if (
					global.args === null &&
					relative_selector.combinator === null &&
					(has_parent_rule_in_output(node.metadata.rule) ||
						// An `&` the selector would otherwise start with a combinator after,
						// which is invalid; at the top level it stands for the root.
						(relative_selector.selectors.length === 1 && starts_with_combinator(node)))
				) {
					// div { :global.x { ... } } becomes div { &.x { ... } }, but
					// :global { :global.x { ... } } becomes .x { ... }: the block is
					// dropped, so no rule is left for an `&`.
					context.state.code.prependRight(global.start, '&');
				}
				continue;
			} else {
				// for any :global() or :global at the middle of compound selector
				for (const [i, selector] of relative_selector.selectors.entries()) {
					if (selector.type === 'PseudoClassSelector' && selector.name === 'global') {
						remove_global_pseudo_class(
							selector,
							null,
							context.state,
							kept,
							kept && i > 0,
							exposed(i),
						);
					}
				}
				if (kept) wrap_type_after_global(relative_selector, context.state);
			}

			if (scoped) {
				if (relative_selector.selectors.length === 1) {
					// skip standalone :is/:where/& selectors
					const selector = relative_selector.selectors[0];
					if (
						selector.type === 'PseudoClassSelector' &&
						(selector.name === 'is' || selector.name === 'where')
					) {
						continue;
					}
				}

				if (nested) continue;

				// for the first occurrence, we use a classname selector, so that every
				// encapsulated selector gets a +0-1-0 specificity bump. thereafter,
				// we use a `:where` selector, which does not affect specificity
				let modifier = context.state.selector;
				if (context.state.specificity.bumped) modifier = `:where(${modifier})`;

				context.state.specificity.bumped = true;

				let i = relative_selector.selectors.length;
				while (i--) {
					const selector = relative_selector.selectors[i];

					// An `&` for a `@scope`'s root takes the hash as the `:scope` it
					// stands for would, written after it: `&.H`, `:root&`.
					if (selector.type === 'NestingSelector') {
						if (i === 0) context.state.code.appendLeft(selector.end, modifier);
						continue;
					}

					if (
						selector.type === 'PseudoElementSelector' ||
						selector.type === 'PseudoClassSelector'
					) {
						if (selector.name !== 'root' && selector.name !== 'host') {
							if (i === 0) context.state.code.prependRight(selector.start, modifier);
						}
						continue;
					}

					if (selector.type === 'TypeSelector' && selector.name === '*') {
						context.state.code.update(selector.start, selector.end, modifier);
					} else {
						context.state.code.appendLeft(selector.end, modifier);
					}

					break;
				}
			}
		}

		context.next();

		context.state.specificity.bumped = before_bumped;
	},
	PseudoClassSelector(node, context) {
		if (node.name === 'is' || node.name === 'where' || node.name === 'has' || node.name === 'not') {
			context.next();
		}
	},
};

/**
 * Render stylesheets to CSS string
 * @param {AST.CSS.StyleSheet[]} stylesheets
 * @param {boolean} [minify]
 * @returns {string}
 */
export function render_stylesheets(stylesheets, minify = false) {
	let css = '';

	for (const stylesheet of stylesheets) {
		const code = new MagicString(stylesheet.source);
		const state = {
			code,
			hash: stylesheet.hash,
			minify,
			selector: `.${stylesheet.hash}`,
			keyframes: Object.create(null),
			specificity: {
				bumped: false,
			},
		};

		unuse_selectors_with_emptied_has(stylesheet);
		walk(stylesheet, state, visitors);
		css += code.toString();
	}

	return css;
}

/**
 * Render the `{ css, cssHash }` slice of a `CompileResult` from a list of
 * stylesheets. Returns `{ css: '', cssHash: null }` when the list is empty
 * so consumers can pass the result straight into a flat compile result.
 *
 * @param {AST.CSS.StyleSheet[]} stylesheets
 * @param {boolean} [minify]
 * @returns {{ css: string, cssHash: string | null }}
 */
export function render_css_result(stylesheets, minify = false) {
	if (stylesheets.length === 0) {
		return { css: '', cssHash: null };
	}
	return {
		css: render_stylesheets(stylesheets, minify),
		// One hash per scope: every sheet of a scope carries the scope's hash.
		cssHash: [...new Set(stylesheets.map((s) => s.hash))].join(' '),
	};
}
