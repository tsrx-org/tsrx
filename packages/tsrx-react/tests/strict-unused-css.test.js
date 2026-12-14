import { describe, expect, it } from 'vitest';
import { DIAGNOSTIC_CODES } from '@tsrx/core';
import { compile, compile_to_volar_mappings } from '../src/index.js';

describe('TSRX3016: strict mode unused <style> selectors', () => {
	it('reports unused selectors in standalone <style> blocks only in strict mode', () => {
		const source = `export function App() @{
			<>
				<style>
					.used { color: green; }
					.unused { color: red; }
				</style>
				<div class="used">hi</div>
			</>
		}`;

		const normal = compile(source, 'App.tsrx', { collect: true });
		expect(normal.errors).toEqual([]);

		const strict = compile(source, 'App.tsrx', { collect: true, strict: true });
		expect(strict.errors).toHaveLength(1);
		expect(strict.errors[0].code).toBe(DIAGNOSTIC_CODES.STRICT_UNUSED_CSS_SELECTOR);
		expect(strict.errors[0].message).toContain('.unused');

		const volar = compile_to_volar_mappings(source, 'App.tsrx', { strict: true });
		expect(volar.errors).toHaveLength(1);
		expect(volar.errors[0].code).toBe(DIAGNOSTIC_CODES.STRICT_UNUSED_CSS_SELECTOR);
		expect(volar.errors[0].message).toContain('.unused');
	});

	it('throws when not collecting in strict mode', () => {
		const source = `export function App() @{
			<>
				<style>
					.ghost { color: red; }
				</style>
				<div />
			</>
		}`;
		expect(() => compile(source, 'App.tsrx', { strict: true })).toThrow(/Unused CSS selector/);
	});

	it('reports unused selectors inside @media and nested rules when parent matches', () => {
		const source = `export function App() @{
			<>
				<style>
					.card {
						color: black;
						.missing-child { color: red; }
					}
					@media (min-width: 600px) {
						.also-unused { display: none; }
					}
				</style>
				<div class="card">hi</div>
			</>
		}`;

		const strict = compile(source, 'App.tsrx', { collect: true, strict: true });
		expect(strict.errors.map((e) => e.code)).toEqual([
			DIAGNOSTIC_CODES.STRICT_UNUSED_CSS_SELECTOR,
			DIAGNOSTIC_CODES.STRICT_UNUSED_CSS_SELECTOR,
		]);
		expect(strict.errors[0].message).toContain('.missing-child');
		expect(strict.errors[1].message).toContain('.also-unused');
	});

	it('reports selector that only matches the container element (sibling-scoped semantics)', () => {
		const source = `export function App() @{
			<section class="outer">
				<style>
					.outer { color: red; }
				</style>
				<p>hi</p>
			</section>
		}`;

		const strict = compile(source, 'App.tsrx', { collect: true, strict: true });
		expect(strict.errors.map((e) => e.code)).toEqual([DIAGNOSTIC_CODES.STRICT_UNUSED_CSS_SELECTOR]);
		expect(strict.errors[0].message).toContain('.outer');
	});

	it('stays quiet for assigned themes, <style ref={...}>, :global, :root, @keyframes, empty rules, and dynamic classes', () => {
		const source = `const theme = <style>
			.exported-only { color: blue; }
		</style>;

		export function App(props: { cls: string; extra: Record<string, unknown> }) @{
			let styles;
			<>
				<style>
					:global(.external) { color: purple; }
					:global {
						body { margin: 0; }
					}
					:root { --accent: blue; }
					@keyframes spin {
						from { opacity: 0; }
						to { opacity: 1; }
					}
					.empty {}
					.matched { color: green; }
					.dynamic-candidate { color: orange; }
				</style>
				<style ref={styles}>
					.via-ref { color: teal; }
				</style>
				<div class="matched" />
				<span class={props.cls} />
				<p class={theme.$class} />
			</>
		}`;

		const strict = compile(source, 'App.tsrx', { collect: true, strict: true });
		expect(strict.errors).toEqual([]);
	});

	it('supports // @tsrx-ignore before <style> when collecting', () => {
		const source = `export function App() @{
			<>
				// @tsrx-ignore
				<style>
					.ignored { color: red; }
				</style>
				<div />
			</>
		}`;

		const strict = compile(source, 'App.tsrx', { collect: true, strict: true });
		expect(strict.errors).toEqual([]);
	});
});
