import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { compile_to_volar_mappings } from '../src/index.js';

/** @type {ts.CompilerOptions} */
const COMPILER_OPTIONS = {
	strict: true,
	noUnusedLocals: true,
	allowUnreachableCode: false,
	jsx: ts.JsxEmit.Preserve,
	target: ts.ScriptTarget.ESNext,
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
	skipLibCheck: true,
	noEmit: true,
};

/** @type {Map<string, ts.SourceFile | undefined>} */
const source_file_cache = new Map();

/**
 * Typecheck virtual TSX emitted by `compile_to_volar_mappings`.
 * @param {string} source
 * @param {{ strict?: boolean }} [options]
 */
function typecheck_tsrx(source, options = {}) {
	const filename = path.resolve('packages/tsrx-react/__switch-probe__.tsrx');
	const virtual_filename = path.resolve('packages/tsrx-react/__switch-probe__.tsx');
	const volar = compile_to_volar_mappings(source, filename, { strict: options.strict });
	const jsx_prelude =
		'declare global { namespace JSX { interface IntrinsicElements { [elemName: string]: any; } } }\n';
	const generated = `${jsx_prelude}${volar.code}`;
	const host = ts.createCompilerHost(COMPILER_OPTIONS);
	const read_file = host.readFile.bind(host);
	const file_exists = host.fileExists.bind(host);
	const get_source_file = host.getSourceFile.bind(host);

	host.readFile = (name) => (name === virtual_filename ? generated : read_file(name));
	host.fileExists = (name) => name === virtual_filename || file_exists(name);
	host.getSourceFile = (name, language_version, on_error, should_create_new) => {
		if (name === virtual_filename) {
			return ts.createSourceFile(name, generated, language_version, true, ts.ScriptKind.TSX);
		}
		if (!source_file_cache.has(name)) {
			source_file_cache.set(
				name,
				get_source_file(name, language_version, on_error, should_create_new),
			);
		}
		return source_file_cache.get(name);
	};

	const program = ts.createProgram([virtual_filename], COMPILER_OPTIONS, host);
	const diagnostics = ts
		.getPreEmitDiagnostics(program)
		.filter((diagnostic) => diagnostic.file?.fileName === virtual_filename)
		.map((diagnostic) => ({
			code: diagnostic.code,
			message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' '),
			start: (diagnostic.start ?? 0) - jsx_prelude.length,
			length: diagnostic.length ?? 0,
		}));

	return { diagnostics, volar };
}

describe('@switch exhaustiveness in strict virtual TSX', () => {
	it('reports missing literal union cases in strict mode and maps to the discriminant', () => {
		const source = `type Status = 'loading' | 'ready' | 'error';
export function View({ status }: { status: Status }) @{
	@switch (status) {
		@case 'loading': {
			<p>Loading</p>
		}
		@case 'ready': {
			<p>Ready</p>
		}
	}
}`;
		expect(typecheck_tsrx(source, { strict: false }).diagnostics).toEqual([]);

		const { diagnostics, volar } = typecheck_tsrx(source, { strict: true });
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0].code).toBe(2322);
		expect(diagnostics[0].message).toContain(`'"error"'`);
		expect(diagnostics[0].message).toContain(`'never'`);

		// Verify the diagnostic offset maps back to the `status` discriminant via verify_only mapping.
		const mapped = volar.mappings.find((m) =>
			m.generatedOffsets.some(
				(offset, i) =>
					diagnostics[0].start >= offset &&
					diagnostics[0].start < offset + (m.generatedLengths?.[i] ?? m.lengths[i]),
			),
		);
		expect(mapped).toBeDefined();
		const src_start = mapped.sourceOffsets[0];
		const src_len = mapped.lengths[0];
		expect(source.slice(src_start, src_start + src_len)).toBe('status');
	});

	it('passes when all finite union cases are covered, or when @default is present', () => {
		const exhaustive = `type Status = 'loading' | 'ready';
export function View({ status }: { status: Status }) @{
	@switch (status) {
		@case 'loading': {
			<p>Loading</p>
		}
		@case 'ready': {
			<p>Ready</p>
		}
	}
}`;
		expect(typecheck_tsrx(exhaustive, { strict: true }).diagnostics).toEqual([]);

		const with_default = `type Status = 'loading' | 'ready' | 'error';
export function View({ status }: { status: Status }) @{
	@switch (status) {
		@case 'loading': {
			<p>Loading</p>
		}
		@default: {
			<p>Other</p>
		}
	}
}`;
		expect(typecheck_tsrx(with_default, { strict: true }).diagnostics).toEqual([]);
	});

	it('preserves discriminated-union narrowing and checks exhaustiveness on member chains', () => {
		const exhaustive = `type Result = { kind: 'ok'; value: string } | { kind: 'err'; message: string };
export function View({ result }: { result: Result }) @{
	@switch (result.kind) {
		@case 'ok': {
			<p>{result.value}</p>
		}
		@case 'err': {
			<p>{result.message}</p>
		}
	}
}`;
		expect(typecheck_tsrx(exhaustive, { strict: true }).diagnostics).toEqual([]);

		const missing = `type Result = { kind: 'ok'; value: string } | { kind: 'err'; message: string };
export function View({ result }: { result: Result }) @{
	@switch (result.kind) {
		@case 'ok': {
			<p>{result.value}</p>
		}
	}
}`;
		const { diagnostics } = typecheck_tsrx(missing, { strict: true });
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0].code).toBe(2322);
		expect(diagnostics[0].message).toContain(`'"err"'`);
	});

	it('checks exhaustiveness on non-narrowable call expressions', () => {
		const source = `type Mode = 'a' | 'b';
declare function getMode(): Mode;
export function View() @{
	@switch (getMode()) {
		@case 'a': {
			<p>A</p>
		}
	}
}`;
		const { diagnostics } = typecheck_tsrx(source, { strict: true });
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0].code).toBe(2322);
		expect(diagnostics[0].message).toContain(`'"b"'`);
	});

	it('preserves discriminated-union narrowing for parenthesized and non-null discriminants', () => {
		const wrapped = `type Result = { kind: 'ok'; value: string } | { kind: 'err'; message: string };
export function View({ result, maybe }: { result: Result; maybe: Result | null }) @{
	<>
		@switch ((result.kind)) {
			@case 'ok': {
				<p>{result.value}</p>
			}
			@case 'err': {
				<p>{result.message}</p>
			}
		}
		@switch (maybe!.kind) {
			@case 'ok': {
				<p>{maybe!.value}</p>
			}
			@case 'err': {
				<p>{maybe!.message}</p>
			}
		}
	</>
}`;
		expect(typecheck_tsrx(wrapped, { strict: true }).diagnostics).toEqual([]);
	});

	it('skips exhaustiveness checking when a @case test is dynamic', () => {
		const source = `type Mode = 'a' | 'b';
export function View({ mode, target }: { mode: Mode; target: Mode }) @{
	@switch (mode) {
		@case target: {
			<p>Matched</p>
		}
	}
}`;
		expect(typecheck_tsrx(source, { strict: true }).diagnostics).toEqual([]);
	});

	it('checks finite template-literal unions exhaustively', () => {
		const missing = `type Key = \`id-\${'a' | 'b'}\`;
export function View({ keyName }: { keyName: Key }) @{
	@switch (keyName) {
		@case 'id-a': {
			<p>A</p>
		}
	}
}`;
		const { diagnostics } = typecheck_tsrx(missing, { strict: true });
		expect(diagnostics).toHaveLength(1);
		expect(diagnostics[0].code).toBe(2322);
		expect(diagnostics[0].message).toContain(`'"id-b"'`);
	});

	it.each([
		['string', 'string', `'a'`],
		['number', 'number', '1'],
		['string | null', 'string | null', `'a'`],
		['any', 'any', `'a'`],
		['unknown', 'unknown', `'a'`],
		['symbol', 'symbol', 'Symbol.iterator'],
		['infinite template literal', '`id-${string}`', `'id-1'`],
		['mixed literal and infinite template literal', `'a' | \`id-\${string}\``, `'a'`],
		[
			'branded string',
			"string & { readonly __brand: 'id' }",
			`'a' as string & { readonly __brand: 'id' }`,
		],
		[
			'branded number',
			"number & { readonly __brand: 'n' }",
			`1 as number & { readonly __brand: 'n' }`,
		],
	])('stays silent for open discriminant type %s without @default', (_label, type, case_expr) => {
		const source = `export function View({ value }: { value: ${type} }) @{
	@switch (value) {
		@case ${case_expr}: {
			<p>Matched</p>
		}
	}
}`;
		expect(typecheck_tsrx(source, { strict: true }).diagnostics).toEqual([]);
	});
});
