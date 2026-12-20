import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runSharedRenderTypesTests } from '@tsrx/core/test-harness/render-types';
import { compile, compile_to_volar_mappings } from '../src/index.js';

runSharedRenderTypesTests({
	name: 'hono',
	compile,
	compile_to_volar_mappings,
	package_dir: path.join(path.dirname(fileURLToPath(import.meta.url)), '..'),
	jsxImportSource: 'hono/jsx',
});
