/** @import { JsxPlatform } from '@tsrx/core/types' */

import { createJsxTransform } from '@tsrx/core';

/**
 * Public re-export for downstream consumers (e.g. the Vite plugin) that
 * want to let the user override which module `Suspense` is imported from.
 * Preact defaults to `preact/compat` — projects running on `@preact/compat`
 * or a workspace alias can pass `suspenseSource: '...'` to `compile`.
 */
export const DEFAULT_SUSPENSE_SOURCE = 'preact/compat';

/**
 * Preact platform descriptor consumed by `createJsxTransform`.
 *
 * Differences from React:
 * - `suspense` imports from `preact/compat` (overridable via `suspenseSource`).
 * - `rewriteClassAttr: false` — Preact accepts `class` natively.
 * - async function components are preserved as ordinary TypeScript functions.
 *
 * @type {JsxPlatform}
 */
const preact_platform = {
	name: 'Preact',
	componentTypes: {
		element: "import('preact').JSX.Element",
		node: "Exclude<import('preact').ComponentChildren, undefined>",
		context: "import('preact').Context<any>",
		ref: "(typeof import('preact') extends { createPortal: unknown } ? unknown : 'A ref prop needs Preact 11')",
		wrappers: {
			preact: { Fragment: {} },
			'preact/compat': { Fragment: {}, Suspense: { fallback: 'fallback' } },
		},
	},
	imports: {
		fragment: 'preact',
		suspense: DEFAULT_SUSPENSE_SOURCE,
		dynamic: '@tsrx/preact/dynamic',
		// Production output aliases dynamic tags to a scoped component const
		// inside an expression-child IIFE, re-evaluated on every render; the
		// type-only transform keeps the `Dynamic` component shape (types only).
		dynamicFactory: {},
		errorBoundary: '@tsrx/preact/error-boundary',
		tryBody: '@tsrx/preact/try-body',
		mergeRefs: '@tsrx/preact/ref',
		refProp: '@tsrx/preact/ref',
		forOfIterableHelper: '@tsrx/preact/runtime/iterable',
	},
	directRuntimeImports: {
		errorBoundary: '@tsrx/preact-runtime/error-boundary',
		tryBody: '@tsrx/preact-runtime/try-body',
		mergeRefs: '@tsrx/preact-runtime/ref',
		refProp: '@tsrx/preact-runtime/ref',
		forOfIterableHelper: '@tsrx/preact-runtime/iterable',
	},
	jsx: {
		rewriteClassAttr: false,
		// Preact reads a class from either prop.
		hostSpreadClassProps: ['class', 'className'],
		// Preact renders `class={true}` as `true`. (`className={false}` renders
		// `false` too, which the shared join leaves out.)
		classValue: 'text-true',
		multiRefStrategy: 'merge-refs',
		// No `shareMergedRefs`: Preact stores a ref's cleanup on the function, so
		// elements sharing one merged ref would run each other's cleanups.
		hostSpreadRefBinding: 'in-place',
		pendingFallback: 'try-body',
		// preact-render-to-string escapes a string child of `<script>` like
		// text; `dangerouslySetInnerHTML` renders the body as written on the
		// client and the server.
		scriptBody: 'dangerouslySetInnerHTML',
	},
	validation: {
		requireUseServerForAwait: false,
	},
};

export const transform = createJsxTransform(preact_platform);
