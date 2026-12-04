import type { ComponentInternalInstance, EffectScope } from 'vue';

/**
 * The slice of Vue's Vapor runtime that `@tsrx/vue`'s error boundary drives
 * directly.
 *
 * None of these are part of `vue`'s published type surface — the Vapor
 * renderer ships them as runtime-internal helpers — so `src/error-boundary.js`
 * narrows the `vue` namespace to this interface once, and every call site is
 * checked against it from there.
 */
export interface VaporRuntime {
	/**
	 * The instance whose setup or render is running. Unlike
	 * `getCurrentInstance()`, which returns null for a Vapor component, it
	 * includes Vapor instances.
	 */
	currentInstance: ComponentInternalInstance | null;
	/**
	 * Makes `instance` current, with `scope` (by default the instance's own) as
	 * the active effect scope, and returns what was current before. Absent from
	 * Vue's CommonJS build.
	 */
	setCurrentInstance?(
		instance: ComponentInternalInstance | null,
		scope?: EffectScope,
	): CurrentInstanceSnapshot;
	/** Makes current again what `setCurrentInstance` returned. */
	restoreCurrentInstance?(snapshot: CurrentInstanceSnapshot): void;
	/**
	 * Makes `instance` the one Vue resolves names against first, and returns
	 * the one before. Absent from Vue's CommonJS build.
	 */
	setCurrentRenderingInstance?(
		instance: ComponentInternalInstance | null,
	): ComponentInternalInstance | null;
	/** Groups a block of rendered nodes behind a single anchor. */
	VaporFragment: new (nodes: VaporBlock) => VaporFragment;
	isFragment(value: unknown): value is VaporFragment;
	isVaporComponent(value: unknown): value is VaporComponentInstance;
	/**
	 * Makes `instance` the component Vue's development warnings name and hand
	 * to `app.config.warnHandler`, until `popWarningContext`.
	 */
	pushWarningContext?(instance: ComponentInternalInstance): void;
	popWarningContext?(): void;
	/** Runs `fn` now and re-runs it whenever its reactive dependencies change. */
	renderEffect(fn: () => void): void;
	insert(block: VaporBlock, parent: ParentNode, anchor?: Node | null): void;
	remove(block: VaporBlock, parent: ParentNode): void;
	/**
	 * Takes the next component uid, the one Vue would give the next component
	 * it creates. Vapor and VDOM components share the counter. Optional: a
	 * Vue that no longer exports it leaves boundaries on their old routing.
	 */
	nextUid?(): number;
}

/** The instance and the effect scope that were current, in that order. */
export type CurrentInstanceSnapshot = [ComponentInternalInstance | null, EffectScope | undefined];

/**
 * Anything Vue's Vapor renderer accepts as a renderable block: a DOM node, a
 * fragment, a vapor component instance, or a (possibly nested) array of those.
 * Mirrors the renderer's internal `Block` union.
 */
export type VaporBlock = Node | VaporFragment | VaporComponentInstance | VaporBlock[];

/**
 * The narrowed block shape the error boundary holds onto between renders.
 * `normalize_block` always resolves its input down to one of these two, so the
 * boundary can patch the previous value in place on the next render.
 */
export type VaporRenderedBlock = Node | VaporFragment;

/** A block of nodes mounted behind `anchor`, owned by `scope`. */
export interface VaporFragment {
	nodes: VaporBlock;
	/** Trailing marker node the fragment's contents are inserted before. */
	anchor?: Node;
	/** Effect scope owning the fragment's render effects, stopped on teardown. */
	scope?: EffectScope;
}

/** A component instance created by the Vapor renderer. */
export interface VaporComponentInstance {
	/** Raw (unresolved) props; accessor-valued entries are reactive getters. */
	rawProps?: Record<string, unknown> | null;
	/** What the component rendered. */
	block?: VaporBlock;
	/**
	 * While hydrating a component whose async setup hasn't settled, the
	 * server's nodes it adopted.
	 */
	pendingBlock?: VaporBlock | null;
}
