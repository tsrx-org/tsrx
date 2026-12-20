import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	reset_consumer_compiler_resolution_caches,
	resolve_consumer_isolated_declarations_for_file,
	resolve_consumer_strict_for_file,
} from '../src/consumer-compiler.js';

/** @type {string} */
let directory;

/** @param {string} relative_path @param {unknown} config */
function write_config(relative_path, config) {
	const config_path = path.join(directory, relative_path);
	fs.mkdirSync(path.dirname(config_path), { recursive: true });
	fs.writeFileSync(config_path, JSON.stringify(config, null, 2) + '\n');
	return config_path;
}

/** @param {string} config_path @param {string[]} [dependencies] */
function resolve_strict(config_path, dependencies) {
	return resolve_consumer_strict_for_file(path.join(path.dirname(config_path), 'src', 'App.tsrx'), {
		ts,
		configFileName: config_path,
		configHost: ts.sys,
		dependencies: dependencies ? new Set(dependencies) : undefined,
	});
}

beforeEach(() => {
	directory = fs.mkdtempSync(path.join(os.tmpdir(), 'tsrx-strict-resolution-'));
	reset_consumer_compiler_resolution_caches();
	vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
	vi.restoreAllMocks();
	fs.rmSync(directory, { recursive: true, force: true });
});

describe('consumer isolatedDeclarations resolution', () => {
	/** @param {string} config_path */
	const resolve = (config_path) =>
		resolve_consumer_isolated_declarations_for_file(
			path.join(path.dirname(config_path), 'src', 'App.tsrx'),
			{ ts, configFileName: config_path, configHost: ts.sys },
		);

	it('reads the nearest declaration in the extends chain', () => {
		const base = write_config('base.json', { compilerOptions: { isolatedDeclarations: true } });
		const inherits = write_config('tsconfig.json', { extends: './base.json' });
		const overrides = write_config('off/tsconfig.json', {
			extends: '../base.json',
			compilerOptions: { isolatedDeclarations: false },
		});

		expect(resolve(base)).toBe(true);
		expect(resolve(inherits)).toBe(true);
		expect(resolve(overrides)).toBe(false);
	});

	it('is false when no config sets it', () => {
		expect(resolve(write_config('tsconfig.json', { compilerOptions: {} }))).toBe(false);
	});
});

describe('consumer TSRX strict resolution', () => {
	it.each([true, false])('resolves explicit strict: %s', (strict) => {
		const config_path = write_config('tsconfig.json', {
			tsrx: { compiler: '@tsrx/react', strict },
		});

		expect(resolve_strict(config_path)).toBe(strict);
	});

	it('allows strict to be omitted', () => {
		const config_path = write_config('tsconfig.json', {
			tsrx: { compiler: '@tsrx/react' },
		});

		expect(resolve_strict(config_path)).toBeUndefined();
	});

	it('resolves inherited and nested project selections with child precedence', () => {
		const base_path = write_config('configs/base.json', {
			tsrx: { compiler: '@tsrx/react', strict: true },
		});
		const root_path = write_config('tsconfig.json', {
			extends: './configs/base.json',
		});
		const nested_path = write_config('legacy/tsconfig.json', {
			extends: '../tsconfig.json',
			tsrx: { strict: false },
		});
		const dependencies = new Set();

		const strict = resolve_consumer_strict_for_file(
			path.join(directory, 'legacy', 'src', 'App.tsrx'),
			{
				ts,
				configFileName: nested_path,
				configHost: ts.sys,
				dependencies,
			},
		);

		expect(strict).toBe(false);
		expect(dependencies).toEqual(new Set([nested_path, root_path, base_path]));
	});

	it.each([
		['string', 'true'],
		['null', null],
		['number', 1],
		['array', [true]],
		['object', { enabled: true }],
	])('rejects a %s strict value without coercion', (label, strict) => {
		const config_path = write_config(`invalid-${label}.json`, {
			tsrx: { compiler: '@tsrx/react', strict },
		});
		reset_consumer_compiler_resolution_caches();

		expect(() => resolve_strict(config_path)).toThrow(
			/Invalid TSRX strict declaration.*Expected a boolean\./,
		);
	});
});
