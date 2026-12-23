/** @import { JsxPlatform } from '@tsrx/core/types' */

import { createJsxTransform } from '@tsrx/core';

/**
 * React platform descriptor consumed by `createJsxTransform`. Each field
 * configures one React-specific decision the shared transformer would
 * otherwise have to branch on (import sources, `use server` validation, error
 * message prefix).
 *
 * @type {JsxPlatform}
 */
const react_platform = {
	name: 'React',
	componentTypes: {
		element: "import('react').JSX.Element",
		node: "Exclude<import('react').ReactNode, undefined>",
		context: "import('react').Context<any>",
		ref: "(typeof import('react') extends { use: unknown } ? unknown : 'A ref prop needs React 19')",
		wrappers: {
			react: {
				Activity: {},
				Fragment: {},
				Profiler: {},
				Suspense: { fallback: 'fallback' },
			},
		},
	},
	imports: {
		fragment: 'react',
		suspense: 'react',
		dynamic: '@tsrx/react/dynamic',
		// Production output aliases dynamic tags to a scoped component const
		// inside an expression-child IIFE, re-evaluated on every render; the
		// type-only transform keeps the `Dynamic` component shape (types only).
		dynamicFactory: {},
		errorBoundary: '@tsrx/react/error-boundary',
		tryBody: '@tsrx/react/try-body',
		mergeRefs: '@tsrx/react/ref',
		refProp: '@tsrx/react/ref',
		forOfIterableHelper: '@tsrx/react/runtime/iterable',
	},
	directRuntimeImports: {
		errorBoundary: '@tsrx/react-runtime/error-boundary',
		tryBody: '@tsrx/react-runtime/try-body',
		mergeRefs: '@tsrx/react-runtime/ref',
		refProp: '@tsrx/react-runtime/ref',
		forOfIterableHelper: '@tsrx/react-runtime/iterable',
	},
	jsx: {
		rewriteClassAttr: false,
		classAttrName: 'className',
		hostSpreadClassProps: ['className'],
		classValue: 'text',
		multiRefStrategy: 'merge-refs',
		// React keeps a ref's cleanup per fiber, so elements can share one merged ref.
		shareMergedRefs: true,
		hostSpreadRefBinding: 'in-place',
		pendingFallback: 'try-body',
	},
	validation: {
		requireUseServerForAwait: false,
	},
};

export const transform = createJsxTransform(react_platform);
