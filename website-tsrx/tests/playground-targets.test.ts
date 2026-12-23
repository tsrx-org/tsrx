import { expect, it } from 'vitest';
import { DEMO_SNIPPETS, get_snippet_source } from '../src/lib/demo-snippets.ts';
import { COMPONENT_TARGETS, DEMO_TARGET_OPTIONS } from '../src/lib/demo-targets.ts';
import { routes } from '../src/routes.ts';

const route = routes.find((route) => route.type === 'server' && route.path === '/api/compile');
if (!route || route.type !== 'server') throw new Error('Missing playground compile endpoint');
const compile_handler = route.handler;

async function compile(source: string, target: string) {
	return compile_handler({
		request: new Request('http://localhost/api/compile', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ source, target }),
		}),
	} as Parameters<typeof compile_handler>[0]);
}

it.each(DEMO_TARGET_OPTIONS)('compiles the default example for $label', async ({ value }) => {
	const response = await compile(get_snippet_source(DEMO_SNIPPETS[0], value), value);
	const result = await response.json();

	expect(result.error).toBeUndefined();
	expect(response.status).toBe(200);
	expect(result.target).toBe(value);
	expect(result.output.code.trim()).not.toBe('');
	expect(result.output.css).toContain('.feature-card');
});

it.each(DEMO_TARGET_OPTIONS)('lists $label only if it compiles `component`', async ({ value }) => {
	const snippet = DEMO_SNIPPETS.find((snippet) => snippet.value === 'component-declarations')!;
	const response = await compile(snippet.source, value);

	expect(response.status).toBe(COMPONENT_TARGETS.includes(value) ? 200 : 422);
});

it.each(DEMO_TARGET_OPTIONS)('compiles every example it offers for $label', async ({ value }) => {
	for (const snippet of DEMO_SNIPPETS) {
		if (snippet.targets && !snippet.targets.includes(value)) continue;
		const response = await compile(get_snippet_source(snippet, value), value);

		expect(response.status, snippet.label).toBe(200);
	}
});
