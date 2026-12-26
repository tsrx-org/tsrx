/** @import * as AST from 'estree' */
/** @import * as ESRap from 'esrap' */

import { Context } from 'esrap';
import { walk } from 'zimmerframe';
import { is_ts_suppression_directive } from '../../comment-utils.js';
import { has_location } from '../../utils/ast.js';

/**
 * A command as an esrap `Context` stores it: text, a source location, a
 * layout command (an index into `LAYOUT`), or the commands of an appended
 * context. `null` stands for commands that could not be recorded.
 * @typedef {{ type: 'Location', line: number, column: number }} Location
 * @typedef {string | Location | number} Command
 * @typedef {Command | null | Recorded[]} Recorded
 * @typedef {{ start: number, end: number }} Covered
 */

const LAYOUT = /** @type {const} */ (['newline', 'margin', 'space', 'indent', 'dedent']);
const NEWLINE = LAYOUT.indexOf('newline');
const MARGIN = LAYOUT.indexOf('margin');
const SPACE = LAYOUT.indexOf('space');
const INDENT = LAYOUT.indexOf('indent');
const DEDENT = LAYOUT.indexOf('dedent');

/**
 * The columns that mark the generated code no error can be reported in, on a
 * line after the source's last (see `get_unchecked_range` in `helpers.js`).
 */
export const UNCHECKED_RANGE = { start: 0, end: 1 };

/**
 * The commands of each recording context, in the order the output has them.
 * @type {WeakMap<ESRap.Context, Recorded[]>}
 */
const recordings = new WeakMap();

const regex_line_break = /[\n\r\u2028\u2029]/;
const regex_blank_or_comments = /^(?:\s|\/\/[^\n\r\u2028\u2029]*|\/\*[\s\S]*?\*\/)*$/;
const regex_comment = /^\/[/*]/;
/** Text that only ends other code, so no error is reported from it. */
const regex_only_ends = /^[\s)\]},;]*$/;
/**
 * Text after which the code must go on, so that a line break after it cannot
 * end the statement: an opening bracket, a separator, an operator, or a word
 * between two operands. Not `!`, `++` or `--`, which can end an operand, nor
 * `/`, which ends a regex.
 */
const regex_continues =
	/(?:[([{,;:?=<.&|^~*%]|=>|(?<![+-])[+-]|^(?:as|satisfies|extends|implements|in|instanceof|of))$/;
/**
 * A word after which TypeScript ends the code at a line break, as a `return`
 * or a modifier, or reads the code differently, as `asserts`. The TSRX parser
 * reads some of them across a line break.
 */
const regex_no_break_after =
	/(?:^|[^\w$])(?:return|throw|yield|break|continue|async|asserts|abstract|declare|type|namespace|module|global|readonly|public|private|protected|override|static|accessor|get|set|let|using|infer|unique)$/;
/**
 * The start of code that TypeScript does not read as going on from an
 * operand on the line before: `as`, import attributes, a non-null `!`, type
 * arguments, an array type.
 */
const regex_no_break_before =
	/^(?:(?:as|satisfies|is|with|assert|extends)(?![\w$])|!|\+\+|--|=>|<|\[)/;
const regex_join_after =
	/(?:[;,{([:?=|&<]|=>|^(?:as|satisfies|is|extends|implements|in|instanceof|of))$/;
const regex_join_before = /^[)\]},;.?:]/;

/**
 * Print `node` so that the line after the TypeScript directive that leads it
 * holds the code of the source lines the directive covers and no other.
 * TypeScript applies a directive to the next line only, and the printer
 * joins and splits the lines of a statement as it likes (#1144). The node is
 * printed as usual into a context that records its commands, and its lines
 * are then laid out again (see `lay_out_directive_line`). So are the lines from
 * each node in it that has a directive of its own, as an argument can.
 * @param {AST.Node} node
 * @param {ESRap.Context} context
 * @param {Covered | null} covered The source lines the directive covers, from where `node` starts.
 * @param {AST.Node[]} led The nodes that a directive leads in `node`, once that is printed.
 * @param {string} source
 * @param {ESRap.Visitors<AST.Node>} visitors
 * @param {NonNullable<ESRap.Visitors<AST.Node>['_']>} base_visitor esrap's own `_`
 */
export function print_on_directive_line(
	node,
	context,
	covered,
	led,
	source,
	visitors,
	base_visitor,
) {
	const recorder = context.new();
	const recorded = record(recorder);
	const lookup = /** @type {Record<string, (node: AST.Node, context: ESRap.Context) => void>} */ (
		visitors
	);
	base_visitor(node, recorder, (child) => lookup[child.type](child, recorder));

	let commands = covered || led.length > 0 ? flatten(recorded) : null;
	if (!commands) {
		context.append(recorder);
		return;
	}
	for (const { loc } of led.toReversed()) {
		const { line, column } = /** @type {AST.SourceLocation} */ (loc).start;
		const start = commands.findIndex(
			(command, i, all) =>
				typeof command === 'object' &&
				command.line === line &&
				command.column === column &&
				regex_comment.test(text_before(all, i) ?? ''),
		);
		if (start === -1) continue;
		const lines = { start: line, end: line };
		commands = [
			...commands.slice(0, start),
			...lay_out_directive_line(commands.slice(start), lines, source),
		];
	}
	if (covered) commands = lay_out_directive_line(commands, covered, source);
	const output = new Context(/** @type {ESRap.Visitors} */ (visitors));
	record(output);
	for (const command of commands) {
		if (typeof command === 'number') {
			output[LAYOUT[command]]();
		} else if (typeof command === 'string') {
			output.write(command);
		} else {
			output.location(command.line, command.column);
		}
	}
	context.append(output);
}

/**
 * Record the commands written to `context` and to the contexts it creates.
 * Text that `write` maps to a source token is recorded as `write` pushes it:
 * the spaces around the token, and the token between its two locations.
 * @param {ESRap.Context} context
 * @returns {Recorded[]}
 */
function record(context) {
	/** @type {Recorded[]} */
	const commands = [];
	/** @type {Location[] | null} */
	let written = null;
	const proto = Context.prototype;
	const target = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (context));

	target.location = (/** @type {number} */ line, /** @type {number} */ column) => {
		/** @type {Location} */
		const location = { type: 'Location', line, column };
		if (written) written.push(location);
		else commands.push(location);
		proto.location.call(context, line, column);
	};
	target.write = (/** @type {string} */ content, /** @type {AST.Node | undefined} */ node) => {
		written = [];
		proto.write.call(context, content, node);
		const [start, end, ...rest] = written;
		written = null;
		if (!start) {
			commands.push(content);
		} else if (!end || rest.length > 0) {
			commands.push(null);
		} else if (node?.loc) {
			commands.push(start, content, end);
		} else {
			const value = content.trim();
			const index = content.indexOf(value);
			if (index > 0) commands.push(content.slice(0, index));
			commands.push(start, value, end);
			if (index + value.length < content.length) {
				commands.push(content.slice(index + value.length));
			}
		}
	};
	LAYOUT.forEach((name, index) => {
		target[name] = () => {
			commands.push(index);
			proto[name].call(context);
		};
	});
	target.append = (/** @type {ESRap.Context} */ child) => {
		commands.push(recordings.get(child) ?? null);
		proto.append.call(context, child);
	};
	target.new = () => {
		const child = proto.new.call(context);
		record(child);
		return child;
	};
	recordings.set(context, commands);
	return commands;
}

/**
 * @param {Recorded[]} recorded
 * @param {Command[]} [commands]
 * @returns {Command[] | null} `null` when a command was not recorded.
 */
function flatten(recorded, commands = []) {
	for (const command of recorded) {
		if (command === null) return null;
		if (Array.isArray(command)) {
			if (!flatten(command, commands)) return null;
		} else {
			commands.push(command);
		}
	}
	return commands;
}

/**
 * Lay out the commands of a node so that its code from the covered source lines
 * makes up one output line. The printer's line breaks in that code become
 * spaces where a space reads the same, and the code from other lines starts
 * on a new line: at the printer's own line break when one comes right before
 * it, or else at a new, indented one. A new break goes where the source
 * breaks the line between the same two tokens, or after text that the code
 * must go on from, so that TypeScript reads the code as before. Where there
 * is no such place, as before the `with` of an import's attributes, which the
 * TSRX parser reads after a line break and TypeScript does not, the line
 * keeps that code too.
 * @param {Command[]} commands
 * @param {Covered} covered
 * @param {string} source
 * @returns {Command[]}
 */
function lay_out_directive_line(commands, { start, end }, source) {
	const line_starts = get_line_starts(source);
	/** @param {Location} location */
	const offset_of = (location) =>
		(line_starts[location.line - 1] ?? source.length) + location.column;
	/** @param {Location} location */
	const is_marker = (location) => location.line > line_starts.length;

	// Code of the covered line can come after a location on a later line: a
	// parenthesis that the printer adds maps to the next `(` of the source,
	// as in `1` followed by `(foo)()` on the next line, printed `(1)(foo)()`.
	// Unchecked code can hold a copy of any code, and a brace that the compiler
	// adds maps to one before the node, so neither counts. Nor does what else the
	// compiler adds: the end of a call around a component, which maps to that of its
	// parameters, or a `return`, which maps to the start of its `@case`.
	let last_covered = -1;
	let unchecked = 0;
	for (let i = 0; i < commands.length; i++) {
		const command = commands[i];
		// The line ends at a line break that stays, and at the comment of another.
		if (command === NEWLINE && !can_join(text_before(commands, i), text_after(commands, i))) break;
		if (typeof command !== 'object') continue;
		if ((command.line < start || command.line > end) && is_comment_text(commands[i + 1])) break;
		if (is_marker(command)) {
			if (command.column === UNCHECKED_RANGE.start) unchecked++;
			if (command.column === UNCHECKED_RANGE.end) unchecked--;
		} else if (command.line >= start && command.line <= end && unchecked === 0) {
			const text = commands[i + 1];
			if (typeof text !== 'string' || regex_only_ends.test(text)) continue;
			if (text === 'return' && !source.startsWith('return', offset_of(command))) continue;
			last_covered = i;
		}
	}

	// The first code after it from another line, and where the new line goes.
	let later = commands.length;
	let insert = -1;
	// The last text, and the location after it: its end, when it maps to a token.
	let previous_index = -1;
	/** @type {Location | null} */
	let previous_end = null;
	for (let i = 0; i < commands.length; i++) {
		const command = commands[i];
		if (typeof command === 'object') {
			if (previous_end === null && previous_index !== -1) previous_end = command;
			const is_covered = command.line >= start && command.line <= end;
			if (is_covered || is_marker(command) || i < last_covered) continue;
			later = Math.min(later, i);
			const next = text_after(commands, i);
			if (previous_index === -1 || next === null) break;
			const previous = /** @type {string} */ (commands[previous_index]).trim();
			const is_comment = is_comment_text(previous);
			// The comment of a node in the later code has a line of its own.
			if (is_comment && commands.slice(previous_index, i).includes(NEWLINE)) break;
			if (
				(!is_comment && regex_continues.test(previous)) ||
				(previous_end !== null &&
					previous_end !== command &&
					is_line_break(source.slice(offset_of(previous_end), offset_of(command))) &&
					!regex_no_break_after.test(previous) &&
					!regex_no_break_before.test(next))
			) {
				insert = i;
				break;
			}
		} else if (typeof command === 'string') {
			// Text with a line break, such as a template literal or JSX text,
			// ends the line.
			if (regex_line_break.test(command)) {
				later = Math.min(later, i);
				break;
			}
			if (command.trim() === '') continue;
			previous_index = i;
			previous_end = null;
		}
	}

	// The printer's own line break right before the code of the other lines,
	// with at most code the compiler added between them, such as the `return`
	// of a template. Or else one right before the new line.
	let kept = -1;
	for (let i = later - 1; i >= 0 && later < commands.length; i--) {
		const command = commands[i];
		if (typeof command === 'object') break;
		if (command === NEWLINE) {
			kept = i;
			break;
		}
	}
	if (kept === -1 && insert !== -1) {
		kept = commands.indexOf(NEWLINE, previous_index + 1);
		if (kept > insert) kept = -1;
	}

	/** @type {Command[]} */
	const result = [];
	let indented = false;
	for (let i = 0; i < commands.length; i++) {
		const command = commands[i];
		if (i === insert && kept === -1) {
			result.push(INDENT, NEWLINE);
			indented = true;
		}
		if (i < later && i !== kept && command === MARGIN) continue;
		if (i < later && i !== kept && command === NEWLINE) {
			result.push(can_join(text_before(commands, i), text_after(commands, i)) ? SPACE : NEWLINE);
			continue;
		}
		result.push(command);
		// Only the new line is indented.
		if (indented && typeof command === 'string') {
			result.push(DEDENT);
			indented = false;
		}
	}
	return result;
}

/**
 * Whether a space in place of the printer's line break between two texts
 * reads the same: after a separator, an opening bracket or a word between two
 * operands, or before a closing bracket or an operator that continues the code.
 * Never after a line comment.
 * @param {string | null} previous
 * @param {string | null} next
 * @returns {boolean}
 */
function can_join(previous, next) {
	if (previous === null || next === null) return true;
	if (previous.startsWith('//')) return false;
	return regex_join_after.test(previous) || regex_join_before.test(next);
}

/**
 * Whether the source text between two tokens holds a line break and only
 * spaces and comments.
 * @param {string} text
 * @returns {boolean}
 */
function is_line_break(text) {
	return regex_line_break.test(text) && regex_blank_or_comments.test(text);
}

/**
 * @param {Command[]} commands
 * @param {number} index
 * @returns {string | null}
 */
function text_before(commands, index) {
	for (let i = index - 1; i >= 0; i--) {
		const command = commands[i];
		if (is_text(command)) return command.trim();
	}
	return null;
}

/**
 * @param {Command[]} commands
 * @param {number} index
 * @returns {string | null}
 */
function text_after(commands, index) {
	for (let i = index + 1; i < commands.length; i++) {
		const command = commands[i];
		if (is_text(command)) return command.trim();
	}
	return null;
}

/** @param {Command | undefined} command */
function is_comment_text(command) {
	return typeof command === 'string' && regex_comment.test(command);
}

/**
 * @param {Command} command
 * @returns {command is string}
 */
function is_text(command) {
	return typeof command === 'string' && command.trim() !== '';
}

/**
 * Before a statement or a block's output, a directive in braces, as between
 * JSX children (`{/* @ts-expect-error *\/}`), is an empty block. It becomes a
 * leading comment of what comes after it, so that it prints as one does. And a
 * `@{ … }` block without setup is lowered to its output, which takes the
 * block's comments with it.
 *
 * Copy-on-write: a module without one is returned as it is.
 *
 * @param {AST.Program} ast
 * @returns {AST.Program}
 */
export function unwrap_directive_blocks(ast) {
	/**
	 * @param {AST.Node} node
	 * @param {{ next: () => AST.Node | void }} context
	 */
	const visit_list = (node, { next }) => {
		const visited = /** @type {any} */ (next() ?? node);
		const key = node.type === 'SwitchCase' ? 'consequent' : 'body';
		/** @type {AST.Node[]} */
		const list = visited.render ? [...visited[key], visited.render] : visited[key];
		if (!list.some((item) => is_directive_block(item) || item.type === 'JSXCodeBlock')) {
			return visited;
		}
		/** @type {AST.Node[]} */
		const result = [];
		/** @type {AST.Comment[]} */
		let comments = [];
		for (const [i, item] of list.entries()) {
			if (is_directive_block(item) && i < list.length - 1) {
				comments.push(...(item.innerComments ?? []));
			} else {
				result.push(lead_with(item, comments));
				comments = [];
			}
		}
		const render = visited.render && result.pop();
		return { ...visited, [key]: result, ...(render && { render }) };
	};
	return /** @type {AST.Program} */ (
		walk(/** @type {AST.Node} */ (ast), null, {
			Program: visit_list,
			BlockStatement: visit_list,
			StaticBlock: visit_list,
			SwitchCase: visit_list,
			JSXCodeBlock: visit_list,
		})
	);
}

/**
 * A node with `comments` before its own. A block without setup hands them all to
 * its output, but only when that starts on the block's line: a directive before
 * the block doesn't cover the lines after it.
 *
 * @param {AST.Node} node
 * @param {AST.Comment[]} comments
 * @returns {AST.Node}
 */
function lead_with(node, comments) {
	const all = [...comments, ...(node.leadingComments ?? [])];
	if (
		all.length > 0 &&
		node.type === 'JSXCodeBlock' &&
		node.render &&
		node.body.length === 0 &&
		node.render.loc?.start.line === node.loc?.start.line
	) {
		return { ...node, render: /** @type {typeof node.render} */ (lead_with(node.render, all)) };
	}
	return comments.length > 0 ? { ...node, leadingComments: all } : node;
}

/** @param {AST.Node} node */
function is_directive_block(node) {
	return (
		node.type === 'BlockStatement' &&
		node.body.length === 0 &&
		!!node.innerComments?.some(
			(comment) => has_location(comment) && is_ts_suppression_directive(comment),
		)
	);
}

/** @type {{ source: string, starts: number[] } | null} */
let line_starts_cache = null;

/**
 * The offset where each line of `source` starts, as TypeScript and acorn
 * count lines.
 * @param {string} source
 * @returns {number[]}
 */
function get_line_starts(source) {
	if (line_starts_cache?.source === source) return line_starts_cache.starts;
	const starts = [0];
	for (let i = 0; i < source.length; i++) {
		const char = source[i];
		if (char === '\r' && source[i + 1] === '\n') i++;
		else if (char !== '\n' && char !== '\r' && char !== '\u2028' && char !== '\u2029') continue;
		starts.push(i + 1);
	}
	line_starts_cache = { source, starts };
	return starts;
}

/**
 * The source line that a TypeScript directive applies to: the first line
 * after the one where it ends that is neither blank nor only a line comment,
 * or `-1` when there is none.
 * @param {AST.CommentWithLocation} comment
 * @param {string} source
 * @returns {number}
 */
export function get_directive_line(comment, source) {
	const starts = get_line_starts(source);
	for (let line = comment.loc.end.line + 1; line <= starts.length; line++) {
		const text = source.slice(starts[line - 1], starts[line] ?? source.length).trim();
		if (text !== '' && !text.startsWith('//')) return line;
	}
	return -1;
}
