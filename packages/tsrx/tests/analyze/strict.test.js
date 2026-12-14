/** @import { CompileError } from '../../types/index' */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeTsrx, DIAGNOSTIC_CODES, parseModule } from '../../src/index.js';
import { resolveBuildStrict, validateStrict } from '../../src/config.js';

/**
 * @param {string} source
 * @param {{ strict?: boolean, collect?: boolean }} [options]
 */
function analyze(source, options = {}) {
	const comments = /** @type {any[]} */ ([]);
	const errors = /** @type {CompileError[]} */ ([]);
	const collect = options.collect ?? true;
	const ast = parseModule(source, 'App.tsrx', { collect, errors, comments });
	const result = analyzeTsrx(ast, 'App.tsrx', {
		collect,
		strict: options.strict,
		errors,
		comments,
	});
	return result.errors;
}

/**
 * Apply structured edits from a diagnostic suggestion in reverse offset order.
 * @param {string} source
 * @param {Array<{ start: number, end: number, text: string }>} edits
 */
function applyEdits(source, edits) {
	let out = source;
	const sorted = [...edits].sort((a, b) => b.start - a.start || b.end - a.end);
	for (const edit of sorted) {
		out = out.slice(0, edit.start) + edit.text + out.slice(edit.end);
	}
	return out;
}

describe('TSRX strict mode template canonicality', () => {
	describe('TSRX2038: falsy short-circuit JSX in template children', () => {
		it.each([
			['simple element', 'function App({ count }) @{ <div>{count && <span />}</div> }'],
			['parenthesized element', 'function App({ count }) @{ <div>{count && (<span />)}</div> }'],
			['chained &&', 'function App({ a, b }) @{ <div>{a && b && <span />}</div> }'],
			['fragment child', 'function App({ show }) @{ <div>{show && <><span /><b /></>}</div> }'],
			['code block child', 'function App({ show }) @{ <div>{show && @{ <span /> }}</div> }'],
			['in fragment parent', 'function App({ show }) @{ <>{show && <span />}</> }'],
		])('rejects %s only in strict mode', (_label, source) => {
			expect(analyze(source, { strict: false })).toEqual([]);
			const strict_errors = analyze(source, { strict: true });
			expect(strict_errors.map((e) => e.code)).toEqual([DIAGNOSTIC_CODES.STRICT_LOGICAL_JSX]);
		});

		it('allows ||, ??, ternaries, non-JSX &&, attribute &&, and @if in strict mode', () => {
			const source = `function App({ count, show, fallback, label }) @{
				const el = show && <span />;
				<div title={show && label} data-x={count && 1}>
					{count || <span />}
					{fallback ?? <span />}
					{show ? <span /> : null}
					{show && label}
					{el}
					@if (count) {
						<span />
					}
				</div>
			}`;
			expect(analyze(source, { strict: true })).toEqual([]);
		});

		it('allows @tsrx-ignore suppression when collecting', () => {
			const source = `function App({ count }) @{
				<div>
					// @tsrx-ignore
					{count && <span />}
				</div>
			}`;
			expect(analyze(source, { strict: true })).toEqual([]);
		});

		it.each([
			[
				'simple element',
				'function App({ show }) @{ <div>{show && <span />}</div> }',
				'function App({ show }) @{ <div>@if (show) { <span /> }</div> }',
			],
			[
				'chained &&',
				'function App({ a, b }) @{ <div>{a && b && <span />}</div> }',
				'function App({ a, b }) @{ <div>@if (a && b) { <span /> }</div> }',
			],
			[
				'parenthesized condition',
				'function App({ a, b }) @{ <div>{(a || b) && <span />}</div> }',
				'function App({ a, b }) @{ <div>@if (a || b) { <span /> }</div> }',
			],
			[
				'parenthesized condition with outer &&',
				'function App({ a, b, c }) @{ <div>{(a || b) && c && <span />}</div> }',
				'function App({ a, b, c }) @{ <div>@if ((a || b) && c) { <span /> }</div> }',
			],
			[
				'parenthesized JSX body',
				'function App({ show }) @{ <div>{show && (<span />)}</div> }',
				'function App({ show }) @{ <div>@if (show) { <span /> }</div> }',
			],
			[
				'parenthesized full expression',
				'function App({ show }) @{ <div>{(show && <span />)}</div> }',
				'function App({ show }) @{ <div>@if (show) { <span /> }</div> }',
			],
		])('attaches deterministic @if suggestion for %s', (_label, source, expected) => {
			const [diag] = analyze(source, { strict: true });
			expect(diag?.code).toBe(DIAGNOSTIC_CODES.STRICT_LOGICAL_JSX);
			expect(diag?.suggestions).toHaveLength(1);
			const rewritten = applyEdits(source, diag?.suggestions?.[0]?.edits ?? []);
			expect(rewritten).toBe(expected);
			expect(analyze(rewritten, { strict: true })).toEqual([]);
		});

		it('omits TSRX2038 suggestion when a comment sits inside a replaced gap or RHS is compound', () => {
			const with_comment = 'function App({ show }) @{ <div>{show /* keep */ && <span />}</div> }';
			const [comment_diag] = analyze(with_comment, { strict: true });
			expect(comment_diag?.code).toBe(DIAGNOSTIC_CODES.STRICT_LOGICAL_JSX);
			expect(comment_diag?.suggestions).toBeUndefined();

			const compound_rhs = 'function App({ a, b }) @{ <div>{a && (b ? <span /> : <b />)}</div> }';
			const [compound_diag] = analyze(compound_rhs, { strict: true });
			expect(compound_diag?.code).toBe(DIAGNOSTIC_CODES.STRICT_LOGICAL_JSX);
			expect(compound_diag?.suggestions).toBeUndefined();
		});
	});

	describe('TSRX2041: <button> inside <form> requires explicit type', () => {
		it('rejects <button> inside <form> without explicit type only in strict mode and suggests type="button"', () => {
			const source = 'function App() @{ <form><button class="btn">Cancel</button></form> }';
			expect(analyze(source, { strict: false })).toEqual([]);
			const strict_errors = analyze(source, { strict: true });
			expect(strict_errors.map((e) => e.code)).toEqual([
				DIAGNOSTIC_CODES.STRICT_FORM_BUTTON_MISSING_TYPE,
			]);
			expect(strict_errors[0].suggestions).toHaveLength(1);
			const rewritten = applyEdits(source, strict_errors[0].suggestions?.[0]?.edits ?? []);
			expect(rewritten).toBe(
				'function App() @{ <form><button type="button" class="btn">Cancel</button></form> }',
			);
			expect(analyze(rewritten, { strict: true })).toEqual([]);
		});

		it('rejects nested <button> inside <form> across elements and directives', () => {
			const source = `function App({ show }) @{
				<form>
					<div>
						@if (show) {
							<button>Close</button>
						}
					</div>
				</form>
			}`;
			const strict_errors = analyze(source, { strict: true });
			expect(strict_errors.map((e) => e.code)).toEqual([
				DIAGNOSTIC_CODES.STRICT_FORM_BUTTON_MISSING_TYPE,
			]);
		});

		it('allows explicit type, spread attributes, buttons outside <form>, components, and nested functions', () => {
			const source = `function App({ props, render }) @{
				<div>
					<button>Outside</button>
					<form>
						<button type="button">Cancel</button>
						<button type="submit">Save</button>
						<button type="reset">Reset</button>
						<button type={props.kind}>Dynamic</button>
						<button {...props}>Spread</button>
						<Button>Component</Button>
						{render(() => <button>Callback</button>)}
					</form>
				</div>
			}`;
			expect(analyze(source, { strict: true })).toEqual([]);
		});
	});

	describe('TSRX2039: @for blocks must render template output', () => {
		it('rejects @for without template output in strict mode', () => {
			const source = `function App({ items }) @{
				<ul>
					@for (const item of items) {
						const label = item.name;
					}
				</ul>
			}`;
			expect(analyze(source, { strict: false })).toEqual([]);
			const strict_errors = analyze(source, { strict: true });
			expect(strict_errors.map((e) => e.code)).toEqual([DIAGNOSTIC_CODES.STRICT_FOR_EMPTY_OUTPUT]);
		});

		it('does not count JSX inside a nested function, value-position JSX, or empty directives as @for output', () => {
			for (const body of [
				'const render = () => <li>{item}</li>;',
				'const el = <li>{item}</li>;',
				'collect(<li>{item}</li>);',
				'@if (item) { const x = item; }',
				'@switch (item) { @case "a": { const x = item; } }',
			]) {
				const source = `function App({ items, collect }) @{
					<ul>
						@for (const item of items) {
							${body}
						}
					</ul>
				}`;
				const strict_errors = analyze(source, { strict: true });
				expect(strict_errors.map((e) => e.code)).toEqual([
					DIAGNOSTIC_CODES.STRICT_FOR_EMPTY_OUTPUT,
				]);
			}
		});

		it('allows @for with direct or directive template output (keyed or unkeyed)', () => {
			const source = `function App({ items }) @{
				<ul>
					@for (const item of items) {
						<li>{item}</li>
					}
					@for (const item of items; key item.id) {
						@if (item.visible) {
							<li>{item.name}</li>
						}
					}
				</ul>
			}`;
			expect(analyze(source, { strict: true })).toEqual([]);
		});
	});

	describe('TSRX2040 / TSRX2035: @{ ... } setup expression hygiene', () => {
		it('rejects value-only expression statements in @{ ... } setup in strict mode', () => {
			const source = `function App({ name }) @{
				const x = 1;
				name;
				x + 2;
				<p>{x}</p>
			}`;
			expect(analyze(source, { strict: false })).toEqual([]);
			const strict_errors = analyze(source, { strict: true });
			expect(strict_errors.map((e) => e.code)).toEqual([
				DIAGNOSTIC_CODES.STRICT_CODE_BLOCK_SETUP_STATEMENT,
				DIAGNOSTIC_CODES.STRICT_CODE_BLOCK_SETUP_STATEMENT,
			]);
		});

		it('upgrades TSRX2035 from warning to error in strict mode', () => {
			const source = `function App({ user }) @{ <p>@{user.name}</p> }`;
			const normal = analyze(source, { strict: false });
			expect(normal).toHaveLength(1);
			expect(normal[0].code).toBe(DIAGNOSTIC_CODES.CODE_BLOCK_EXPRESSION_ONLY);
			expect(normal[0].severity).toBe('warning');

			const strict = analyze(source, { strict: true });
			expect(strict).toHaveLength(1);
			expect(strict[0].code).toBe(DIAGNOSTIC_CODES.CODE_BLOCK_EXPRESSION_ONLY);
			expect(strict[0].severity).toBe('error');
		});

		it('allows hook calls, side-effect calls, assignments, and directives in @{ ... } setup', () => {
			const source = `function App(props) @{
				'use strict';
				let count = 0;
				count += 1;
				props.onMount(count);
				<p>{count}</p>
			}`;
			expect(analyze(source, { strict: true })).toEqual([]);
		});
	});

	describe('config resolution (tsrx.strict)', () => {
		/** @type {string[]} */
		const dirs = [];
		afterEach(() => {
			for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
		});

		it('validates strict values without coercion', () => {
			expect(validateStrict(undefined)).toBeUndefined();
			expect(validateStrict(true)).toBe(true);
			expect(validateStrict(false)).toBe(false);
			expect(() => validateStrict('true')).toThrow(/Expected a boolean/);
			expect(() => validateStrict(1)).toThrow(/Expected a boolean/);
		});

		it('resolves tsrx.strict through extends and rejects builder mismatches', () => {
			const dir = mkdtempSync(path.join(os.tmpdir(), 'tsrx-strict-config-'));
			dirs.push(dir);
			writeFileSync(
				path.join(dir, 'tsconfig.base.json'),
				JSON.stringify({ tsrx: { strict: true } }),
			);
			writeFileSync(
				path.join(dir, 'tsconfig.json'),
				JSON.stringify({ extends: './tsconfig.base.json' }),
			);

			expect(resolveBuildStrict({ root: dir })).toBe(true);
			expect(resolveBuildStrict({ root: dir, strict: true })).toBe(true);
			expect(() => resolveBuildStrict({ root: dir, strict: false })).toThrow(
				/TSRX strict mismatch/,
			);
		});
	});
});
