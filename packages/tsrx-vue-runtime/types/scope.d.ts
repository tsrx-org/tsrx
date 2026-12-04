import type { Block, ComponentInternalInstance, Directive } from 'vue';

export interface TsrxScopeProps {
	/** Runs a branch's setup statements and returns what it renders. */
	__content: () => unknown;
}

export interface TsrxScopeComponent {
	/** Returns what `__content` rendered; it runs once per mount. */
	(props: TsrxScopeProps, ctx?: unknown): Block;
	props: string[];
	/**
	 * Marks it a Vapor component, also to an app with Vue's VDOM interop:
	 * `true` where Vue's Vapor renderer and a DOM are present, not on a server.
	 */
	__vapor?: boolean;
}

export const TsrxScope: TsrxScopeComponent;

export interface TsrxFragmentScopeComponent extends TsrxScopeComponent {
	/** Vapor hydrates the server's `<!--[-->` … `<!--]-->` range for it. */
	__multiRoot: true;
}

/** `TsrxScope` for content that is a fragment, such as a dynamic tag's branch. */
export const TsrxFragmentScope: TsrxFragmentScopeComponent;

/**
 * What the compiler passes `TsrxScope` as `__content`: on the server, runs
 * `content` now and returns what it rendered; elsewhere returns `content`.
 */
export function scope_content(content: () => unknown): () => unknown;

/** The instance current where it's called: what a scope's directives resolve with. */
export function scope_owner(): ComponentInternalInstance | null;

/** `resolveDirective(name)` as `owner` resolves it. */
export function owner_directive(
	owner: ComponentInternalInstance | null,
	name: string,
): Directive | undefined;
