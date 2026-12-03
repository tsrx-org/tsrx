/** @import { ComponentInternalInstance, ShallowRef } from 'vue' */
/** @import { TsrxErrorBoundaryProps, TsrxPendingBodyProps, TsrxScopeProps } from '../types/error-boundary' */
/** @import { VaporBlock, VaporFragment, VaporRenderedBlock, VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import {
	callWithErrorHandling,
	EffectScope,
	ErrorCodes,
	getCurrentInstance,
	handleError,
	inject,
	nextTick,
	onBeforeUnmount,
	onErrorCaptured,
	onMounted,
	onScopeDispose,
	shallowRef,
	ssrContextKey,
	warn,
} from 'vue';

/**
 * The Vapor renderer's fragment/component helpers are runtime-internal, so
 * `vue`'s published types don't describe them and there is no upstream
 * declaration to widen. Narrow the namespace object once here; every use below
 * is checked against {@link VaporRuntime}.
 */
const vapor = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue));

/**
 * @typedef {object} BoundaryState
 * @property {ShallowRef<number>} version bumped to render the boundary again
 * @property {{ error: unknown } | null} caught the error the fallback shows
 * @property {number | null} fallback_from while the fallback shows, a
 * component uid taken as it first rendered: Vue numbers components in the
 * order it creates them, so the fallback's have later uids, and the content's
 * earlier ones
 * @property {boolean} shows_content whether the boundary last rendered its
 * content rather than its fallback; `reset` doesn't change it, the render
 * after it does
 * @property {boolean} removes_fallback whether the render that is running
 * removes the fallback, as after a reset, rather than the content: what
 * tearing that down throws isn't the content's
 * @property {boolean} removes_for_catch whether the render that is running
 * swaps in the fallback for a caught error, which the boundary held as it
 * began or the content threw as it rendered, rather than rendering the
 * content again
 * @property {number | null} rendered_from while a render removes the
 * fallback, a component uid taken as it began: what the content it renders
 * after a reset creates has later ones
 * @property {Array<[number, number]>} dropped for each render that stopped
 * the content it dropped, the uids its components took: what their unmount
 * hooks throw, which Vue runs after the render, is a teardown error
 * @property {{ from: number, scope: EffectScope, end: () => void } | null} stopping the
 * content the boundary dropped and will stop, while its scope is active, the
 * uid taken as it began to render, and how to stop noting for it
 * @property {boolean} renders_fallback whether the fallback is rendering
 * @property {[number, number] | null} fallback_rendered the uids taken around
 * the fallback's last render: its components, which can register an async
 * setup with the `Suspense` only as they are inserted, after it
 * @property {boolean} unmounting whether the boundary's teardown has begun
 * @property {unknown} dropped_by the boundary whose render removed this one,
 * as its teardown began: the one around it showing other content, such as
 * after a reset; null when nothing rendering removed it, as when the app
 * unmounts
 * @property {number} shown_order the `error_order` of the latest error the
 * boundary took, to show at once or once its swap has waited, or of its
 * latest reset: a held error that came before either is dropped as it is
 * delivered (`deliver_held`), as the boundary would have shown it, then the
 * later error or the content
 * @property {number} epoch bumped when the boundary resets or shows an error:
 * a swap still waiting from before then no longer applies
 * @property {number} waits counts the swaps that waited: only the latest one
 * still applies, as the latest error would have shown
 * @property {unknown} rendered the blocks the boundary renders into
 * @property {HeldError[] | null} held the errors the boundary holds until its
 * `Suspense` stops waiting, first one first (`capture_when_settled`)
 * @property {(() => void) | null} wake has the check that waits for the held
 * errors look again, as the boundary goes or resets
 * @property {((error: unknown, source: unknown, order: number) => void) | null} deliver
 * swaps in the fallback for a held error delivered to it (`deliver_held`)
 * @property {() => void} reset
 */

/**
 * @typedef {object} HeldError
 * @property {unknown} error
 * @property {unknown} info what Vue passed the error hook as its origin
 * @property {number} order when it came (`error_order`)
 * @property {unknown} target the boundary that would have taken it as it
 * came, `STOPPED`, or null for `app.config.errorHandler` (`route_held`)
 * @property {number} at the boundary's `epoch` as it came
 * @property {number} ticket the boundary's `waits` as it came: a swap that
 * waits since takes a later error
 * @property {() => void} take shows it in the boundary's own `@catch`
 */

/** @typedef {{ asyncDep?: Promise<unknown> | null, asyncResolved?: boolean }} AsyncSetupState */

/**
 * @typedef {{ asyncDep?: Promise<unknown> | null, asyncResolved?: boolean, isUnmounted?: boolean, scope?: EffectScope, suspense?: unknown, suspenseId?: number, block?: VaporBlock, parent?: unknown }} AsyncInstance
 */

/**
 * A `Suspense`'s `registerDep`, which an async component calls as it mounts.
 *
 * @typedef {{ registerDep?: (component: AsyncInstance, ...rest: unknown[]) => unknown }} SuspenseHooks
 */

/** @typedef {{ pendingBranch?: unknown, pendingId?: number }} PendingSuspense */

/** @typedef {PendingSuspense & { isUnmounted?: boolean, effects?: Function[], parent?: SuspenseState | null }} SuspenseState */

/** @typedef {{ parent?: InstanceLink | null, $?: InstanceLink }} InstanceLink */

/**
 * @typedef {object} RenderFrame
 * @property {unknown} instance the instance current while the boundary renders
 * @property {unknown[]} errors what its content threw, first one first
 */

/** @type {WeakMap<ComponentInternalInstance, BoundaryState>} */
const boundary_states = new WeakMap();

/**
 * The boundaries rendering their content right now, innermost last. Vue hands
 * an error to the nearest `onErrorCaptured` hook, which can belong to an outer
 * boundary (a boundary called as a plain function has no instance of its
 * own), so the hook passes the error on to the innermost rendering boundary
 * that contains the component that threw.
 *
 * @type {RenderFrame[]}
 */
const rendering = [];

/**
 * @typedef {object} CreatingFrame
 * @property {unknown} owner the instance current while the boundary renders
 * @property {Array<() => void>} created how to remove the hooks that the
 * boundaries it creates right under `owner` added to it
 */

/**
 * For each boundary render in progress, innermost last, the hooks that the
 * boundaries it creates add to the instance it renders as
 * (`take_own_errors`). Content that throws as it renders is dropped before it
 * mounts, and Vue doesn't dispose of what it created, so the boundary removes
 * those hooks itself; so it does when its fallback throws as it renders. Only
 * those right under it count: a boundary further down hangs its hook on a
 * component that is dropped too, and one in another app that the render
 * mounted stays.
 *
 * @type {CreatingFrame[]}
 */
const creating = [];

/**
 * Runs `render` as a boundary render that collects what the boundaries it
 * creates add to their parents.
 *
 * @template T
 * @param {(created: Array<() => void>) => T} render
 * @returns {T}
 */
function track_created(render) {
	/** @type {Array<() => void>} */
	const created = [];
	const owner = vapor.currentInstance;
	creating.push({ owner, created });
	let done = false;
	try {
		const result = render(created);
		done = true;
		return result;
	} finally {
		creating.pop();
		if (!done) for (const remove of created) remove();
		else {
			// A boundary called as a plain function renders as the instance
			// around it, and what it created goes if that render drops it.
			const outer = creating[creating.length - 1];
			if (outer && outer.owner === owner) outer.created.push(...created);
		}
	}
}

/**
 * The instance of a boundary rendered as a component. Vapor calls a
 * component's setup with its instance as the second argument. A plain-function
 * call, which earlier compilers emitted inside element children, runs under
 * the enclosing component's instance and must not take over its state.
 * `getCurrentInstance()` returns null for a Vapor instance.
 *
 * @param {unknown} ctx
 * @returns {ComponentInternalInstance | null}
 */
function own_instance(ctx) {
	const instance = vapor.currentInstance ?? getCurrentInstance();
	return instance && ctx === instance ? instance : null;
}

/**
 * The innermost rendering boundary whose content contains `source`, the
 * component an error came from, up to `owner`, the boundary whose hook
 * caught it. A boundary rendering further out isn't the error's: a
 * `Suspense` mounts its content, and calls its fallback, after the boundary
 * around it has rendered, so a boundary inside it can catch an error while an
 * outer boundary is still rendering.
 *
 * @param {unknown} source a Vapor instance, or a VDOM component's public proxy
 * @param {unknown} owner the instance of the boundary whose hook caught it,
 * or null to look at every boundary rendering around `source`
 * @returns {RenderFrame | undefined}
 */
function find_render_frame(source, owner) {
	if (rendering.length === 0) return undefined;
	const link = /** @type {InstanceLink | null} */ (source);
	/** @type {Set<unknown>} */
	const ancestors = new Set();
	/** @type {InstanceLink | null | undefined} */
	let current = link?.$ ?? link;
	for (; current; current = current.parent) {
		ancestors.add(current);
		if (current === owner) break;
	}
	for (let i = rendering.length - 1; i >= 0; i--) {
		if (ancestors.has(rendering[i].instance)) return rendering[i];
	}
	return undefined;
}

/**
 * The props of a boundary rendered as a component.
 *
 * @param {ComponentInternalInstance} instance
 * @returns {TsrxErrorBoundaryProps | undefined}
 */
function props_of(instance) {
	return /** @type {TsrxErrorBoundaryProps | undefined} */ (
		/** @type {{ props?: unknown }} */ (instance).props
	);
}

/**
 * The instance of the component an error came from, and its parents up to
 * `boundary`, innermost first; empty when `boundary` isn't among them.
 *
 * @param {unknown} source a Vapor instance, or a VDOM component's public proxy
 * @param {unknown} boundary
 * @returns {InstanceLink[]}
 */
function chain_to(source, boundary) {
	const link = /** @type {InstanceLink | null} */ (source);
	/** @type {InstanceLink[]} */
	const chain = [];
	/** @type {InstanceLink | null | undefined} */
	let current = link?.$ ?? link;
	for (; current; current = current.parent) {
		if (current === boundary) return chain;
		chain.push(current);
	}
	return [];
}

/**
 * Whether the error from `source` came from the fallback `boundary` shows:
 * the component under the boundary that `source` belongs to was created after
 * the fallback started to render. That covers what the fallback mounts later,
 * such as a VDOM component or a `Teleport`'s content, and what it throws after
 * it has rendered. A component of the content was created before, and an
 * error from it, or from what it creates later, is the boundary's own.
 *
 * @param {unknown} source
 * @param {ComponentInternalInstance} boundary
 * @returns {boolean}
 */
function thrown_by_fallback(source, boundary) {
	const from = boundary_states.get(boundary)?.fallback_from;
	if (from == null) return false;
	const chain = chain_to(source, boundary);
	const top = /** @type {{ uid?: number } | undefined} */ (chain[chain.length - 1]);
	return typeof top?.uid === 'number' && top.uid > from;
}

/**
 * Whether the error from `source` comes from what `boundary`'s render is
 * removing: the content or the fallback, as it swaps in the fallback for a
 * caught error, or the fallback, as it renders the content again after a
 * reset. What the content then throws, such as a watcher the removal sets
 * off, in a component created since or in the boundary's own inline code, is
 * the boundary's own, as is what the content removes as it updates.
 *
 * @param {unknown} error
 * @param {unknown} source
 * @param {ComponentInternalInstance} boundary
 * @param {BoundaryState} state
 * @returns {boolean}
 */
function torn_down_by_render(error, source, boundary, state) {
	if (dropping !== boundary) return false;
	if (state.removes_for_catch) return true;
	if (!state.removes_fallback) return false;
	// What the removal itself threw, which the boundary reports as its own
	// (`dropping_for`), not what a hook that error reaches sets off.
	if (
		reporting?.boundary === boundary &&
		Object.is(reporting.error, error) &&
		(source === boundary || source === boundary.proxy)
	) {
		return true;
	}
	// A component the fallback showed. Without uids, as before, the content's.
	const from = state.rendered_from;
	if (from == null) return false;
	const chain = chain_to(source, boundary);
	const top = /** @type {{ uid?: number } | undefined} */ (chain[chain.length - 1]);
	return typeof top?.uid === 'number' && top.uid < from;
}

/**
 * Whether `info`, the third argument Vue passes an error hook, names an
 * unmount hook: `beforeUnmount` or `unmounted`, or `deactivated` (a `KeepAlive`
 * deactivates a cached child where it would unmount it), by name in
 * development and as the error reference's `#runtime-bum` / `#runtime-um` /
 * `#runtime-da` in production.
 *
 * @param {unknown} info
 * @returns {boolean}
 */
function from_unmount_hook(info) {
	return (
		typeof info === 'string' &&
		(info === 'unmounted hook' ||
			info === 'beforeUnmount hook' ||
			info === 'deactivated hook' ||
			/#runtime-(?:b?um|da)$/.test(info))
	);
}

/**
 * Whether the error from `source` came from an unmount hook of a component
 * of content a render of `boundary` dropped and stopped, or will stop. Vue
 * runs those hooks after the render (an async one can reject later still),
 * when `dropping_for` no longer marks the removal; a boundary inside the
 * content can stop its own dropped content first. A teardown error, it goes
 * on, as one from content the fallback replaces as it renders. Anything else
 * such a component throws, such as an async effect it started that rejects,
 * is the content's, as before.
 *
 * @param {unknown} source
 * @param {unknown} info
 * @param {ComponentInternalInstance} boundary
 * @param {BoundaryState} state
 * @returns {boolean}
 */
function torn_down_with_dropped_content(source, info, boundary, state) {
	if (!from_unmount_hook(info)) return false;
	const uid = top_uid(source, boundary);
	if (uid === undefined) return false;
	return in_stopping(state, uid) || state.dropped.some(([from, to]) => uid > from && uid < to);
}

/**
 * The uid of the component right under `boundary` that `source` belongs to.
 *
 * @param {unknown} source
 * @param {unknown} boundary
 * @returns {number | undefined}
 */
function top_uid(source, boundary) {
	const chain = chain_to(source, boundary);
	const uid = /** @type {{ uid?: unknown } | undefined} */ (chain[chain.length - 1])?.uid;
	return typeof uid === 'number' ? uid : undefined;
}

/**
 * Whether `uid` was taken since the content that the boundary with `state`
 * dropped, and will stop, began to render: by that content, as it rendered
 * or since, as with a `Teleport`'s components, or by the fallback, whose
 * errors go on too (`thrown_by_fallback`).
 *
 * @param {BoundaryState} state
 * @param {number} uid
 * @returns {boolean}
 */
function in_stopping(state, uid) {
	const stopping = state.stopping;
	return !!stopping?.scope.active && uid > stopping.from;
}

/**
 * Whether `error` is what stopping the content a boundary inside `boundary`'s
 * dropped content dropped itself threw, such as a cleanup, which that
 * boundary reports as its own (`dropping_for`): a teardown error of
 * `boundary`'s content too, not one for `boundary` to show in place of the
 * one it caught. What that sets off, such as a watcher of `boundary`'s
 * content that throws, is the content's, as before.
 *
 * @param {unknown} error
 * @param {unknown} source
 * @param {ComponentInternalInstance} boundary
 * @param {BoundaryState} state
 * @returns {boolean}
 */
function stopped_inside(error, source, boundary, state) {
	const inner = /** @type {{ proxy?: unknown } | null} */ (stopping_content);
	if (
		!inner ||
		inner === boundary ||
		reporting?.boundary !== inner ||
		!Object.is(reporting.error, error) ||
		(source !== inner && source !== inner.proxy)
	)
		return false;
	const uid = top_uid(inner, boundary);
	return uid !== undefined && in_stopping(state, uid);
}

/**
 * Records that a render of the boundary with `state` dropped content whose
 * components took uids after `from`, as it stops it: those it created later,
 * such as a `Teleport`'s, which mounts in the flush, and those of the
 * fallback, whose own teardown goes on too, come before the uid taken now.
 *
 * @param {BoundaryState} state
 * @param {number} from
 */
function record_dropped(state, from) {
	const to = /** @type {() => number} */ (vapor.nextUid)();
	// No component between the two uids taken: nothing to route.
	if (to - from > 1) state.dropped.push([from, to]);
}

/**
 * Whether `source`'s error was thrown by the fallback of a boundary inside
 * `boundary` that renders the same `@catch` (`sharesCatch`), with no other
 * boundary between them. A `@try` with `@pending` renders its `@catch` from
 * two boundaries: one around the `Suspense`, and one inside its default slot,
 * which catches what the body throws there and gives `reset`. When the inner
 * one lets an error from that `@catch` go on, the outer one has to as well,
 * so the `@catch` runs once and the error reaches the next `@try` out.
 *
 * That includes an error the inner one is itself the source of while it
 * shows the `@catch`, such as one from the `@catch`'s parameter pattern,
 * which runs as the boundary calls its fallback. A boundary without a twin
 * lets such an error go on too (`take_own_errors`). So does what an inner
 * one, or a component in it, throws as it goes away with the `@try`, such as
 * from an unmount hook, whatever it showed: the app unmounting, or a `@try`
 * around it showing its `@catch`, removes it, possibly before the outer one
 * has begun to go. One that the outer one's own render removed, after a
 * reset, is replaced while the outer one stays, and what still comes from it
 * is the body's, as before, until the outer one goes away too.
 *
 * @param {unknown} error
 * @param {unknown} source
 * @param {unknown} info what Vue passed the error hook as the error's origin
 * @param {ComponentInternalInstance} boundary
 * @returns {boolean}
 */
function thrown_by_twin_fallback(error, source, info, boundary) {
	const chain = chain_to(source, boundary);
	for (let i = chain.length - 1; i >= 0; i--) {
		const inner = /** @type {ComponentInternalInstance} */ (/** @type {unknown} */ (chain[i]));
		const state = boundary_states.get(inner);
		if (!state) continue;
		// The nearest boundary inside this one.
		if (!props_of(inner)?.sharesCatch) return false;
		if (is_gone(inner, state)) {
			// Going away with the `@try`: what it or a component in it throws
			// goes on.
			if (state.dropped_by !== boundary || is_gone(boundary)) return true;
		} else if (i === 0 && !state.shows_content) {
			return true;
		} else if (
			torn_down_by_render(error, source, inner, state) ||
			torn_down_with_dropped_content(source, info, inner, state) ||
			stopped_inside(error, source, inner, state)
		) {
			// Torn down as the inner one swaps in the same `@catch`, or removes
			// it after a reset, or drops content it rendered: it went on from
			// there, and goes on from here too.
			return true;
		}
		return thrown_by_fallback(source, inner);
	}
	return false;
}

/**
 * Whether `instance`, the boundary inside a `@pending` `Suspense`, was
 * replaced by its twin around the `Suspense`, which stays: by a reset, or by
 * swapping in the `@catch` for the whole `Suspense`. What the content it
 * showed still throws later, such as a loader it started rejecting, is
 * stale: it doesn't reach the new body (#1421) or replace the error the
 * `@catch` shows, and its error hook keeps taking it, as before.
 *
 * @param {ComponentInternalInstance} instance
 * @param {BoundaryState} state
 * @returns {boolean}
 */
function replaced_by_twin(instance, state) {
	if (!props_of(instance)?.sharesCatch || !state.dropped_by) return false;
	/** @type {InstanceLink | null | undefined} */
	let current = /** @type {InstanceLink} */ (/** @type {unknown} */ (instance)).parent;
	for (; current; current = current.parent) {
		if (
			boundary_states.has(
				/** @type {ComponentInternalInstance} */ (/** @type {unknown} */ (current)),
			)
		) {
			const twin = /** @type {ComponentInternalInstance} */ (/** @type {unknown} */ (current));
			// Except while the twin removes it to swap in its `@catch`: what
			// is torn down then goes on, as for any boundary swapping.
			return (
				current === state.dropped_by &&
				!is_gone(twin) &&
				!(dropping === twin && boundary_states.get(twin)?.caught)
			);
		}
	}
	return false;
}

/**
 * Whether the boundary `instance` is unmounting or has unmounted, or is
 * being disposed of before it mounted.
 *
 * @param {ComponentInternalInstance} instance
 * @param {BoundaryState | undefined} [state]
 * @returns {boolean}
 */
function is_gone(instance, state = boundary_states.get(instance)) {
	const link = /** @type {{ isUnmounted?: boolean, scope?: { active: boolean } }} */ (
		/** @type {unknown} */ (instance)
	);
	// A boundary dropped before it mounted runs no unmount hooks: its scope
	// stopping is what shows it going.
	return !!state?.unmounting || !!link.isUnmounted || link.scope?.active === false;
}

/**
 * Whether `instance` is the boundary inside a `@pending` `Suspense` that
 * renders the same `@catch` as the one around it (`sharesCatch`), while that
 * `Suspense` is pending. It lets an error go on then, from a render too, and
 * the one around it shows the `@catch`, as React's error boundary around a
 * `Suspense` does: it replaces the whole `Suspense`. Swapping inside would
 * unmount part of the branch the `Suspense` waits for. One that is gone,
 * after a reset rendered a new pair, keeps its error, as before: the `@catch`
 * around it now shows the new body.
 *
 * @param {ComponentInternalInstance} instance
 * @returns {boolean}
 */
function passes_to_twin(instance) {
	const suspense = /** @type {{ suspense?: SuspenseState | null }} */ (instance).suspense;
	return (
		!!props_of(instance)?.sharesCatch &&
		!!suspense?.pendingBranch &&
		!suspense.isUnmounted &&
		!(/** @type {{ isUnmounted?: boolean }} */ (instance).isUnmounted)
	);
}

/** How often a waiting swap checks whether its `Suspense` stopped waiting. */
const ROUND_RECHECK_MS = 50;

/**
 * Whether `suspense`, while pending, counts `component`'s setup: it is still
 * pending, and the component was created under that `Suspense` in its current
 * pending round. Vue's `Suspense` counts each such setup, and its
 * `registerDep` callback skips the count for a component that was unmounted,
 * so unmounting one before it settles leaves the `Suspense` pending for good.
 *
 * @param {AsyncInstance} component
 * @param {PendingSuspense} suspense
 * @returns {boolean}
 */
function counted_setup(component, suspense) {
	return (
		!!component.asyncDep &&
		!component.asyncResolved &&
		component.suspense === suspense &&
		component.suspenseId === suspense.pendingId
	);
}

/**
 * The async components in `block` whose setups `suspense` counts (see
 * {@link counted_setup}): the components it holds and what they render,
 * through fragments, but not the children of an element.
 *
 * @param {VaporBlock | undefined} block
 * @param {PendingSuspense} suspense
 * @param {AsyncInstance[]} [found]
 * @returns {AsyncInstance[]}
 */
function pending_setups(block, suspense, found = []) {
	if (!block || block instanceof Node) return found;
	if (Array.isArray(block)) {
		for (const item of block) pending_setups(item, suspense, found);
	} else if (vapor.isVaporComponent(block)) {
		const component = /** @type {AsyncInstance} */ (/** @type {unknown} */ (block));
		if (counted_setup(component, suspense)) found.push(component);
		pending_setups(component.block, suspense, found);
	} else if (vapor.isFragment(block)) {
		pending_setups(block.nodes, suspense, found);
	}
	return found;
}

/**
 * @param {VaporBlock} nodes
 * @param {Node} [anchor]
 * @returns {VaporFragment}
 */
function create_fragment(nodes, anchor = document.createTextNode('')) {
	const fragment = new vapor.VaporFragment(nodes);
	fragment.anchor = anchor;
	own_fragments.add(fragment);
	return fragment;
}

/**
 * The fragments the boundary made around a block (`create_fragment`), not
 * Vue's own, such as a `v-if`'s or a teleport's.
 *
 * @type {WeakSet<VaporFragment>}
 */
const own_fragments = new WeakSet();

/**
 * The wrapper `normalize_block` gave each fragment that had no anchor.
 *
 * @type {WeakMap<VaporFragment, VaporFragment>}
 */
const anchored_fragments = new WeakMap();

/**
 * @param {unknown} node
 * @param {Node | undefined} anchor
 * @returns {VaporRenderedBlock}
 */
function normalize_block(node, anchor) {
	if (node instanceof Node) return node;
	if (vapor.isFragment(node)) {
		// One whose anchor a hydrated boundary holds (`held_anchors`) has one.
		if (node.anchor || held_anchors.has(node)) return node;
		// A fragment with no anchor of its own, such as the one Vapor makes for
		// a VDOM component like `Suspense`, gets one, so that a later render can
		// find where it is to replace it. The same fragment keeps the same
		// wrapper, so rendering it again leaves it in place.
		let wrapper = anchored_fragments.get(node);
		if (!wrapper) {
			wrapper = create_fragment(node, anchor);
			anchored_fragments.set(node, wrapper);
		}
		return wrapper;
	}
	// A component updates its own props, in its own effect: the boundary
	// doesn't read them, so a change doesn't render the body again, which
	// would mount the component again and lose its state.
	if (vapor.isVaporComponent(node)) return create_fragment(node, anchor);
	if (Array.isArray(node))
		return create_fragment(
			node.map((item) => normalize_block(item, undefined)),
			anchor,
		);

	const result = node == null || typeof node === 'boolean' ? '' : String(node);
	if (anchor) {
		anchor.textContent = result;
		return anchor;
	}
	return document.createTextNode(result);
}

/**
 * Whether `node` is part of `block`: the block itself, an anchor in it, or
 * anything it holds.
 *
 * @param {VaporBlock | undefined} block
 * @param {Node} node
 * @returns {boolean}
 */
function uses_node(block, node) {
	if (block === node) return true;
	if (!block || block instanceof Node) return false;
	if (Array.isArray(block)) return block.some((item) => uses_node(item, node));
	if (vapor.isFragment(block)) return block.anchor === node || uses_node(block.nodes, node);
	if (vapor.isVaporComponent(block)) return uses_node(block.block, node);
	return false;
}

/**
 * The first node of `block` that is in a parent node, or null. A component
 * that is still waiting for its async setup holds the server's nodes in
 * `pendingBlock`, as Vue reads them.
 *
 * @param {VaporBlock | undefined} block
 * @returns {Node | null}
 */
function first_node(block) {
	if (!block) return null;
	if (block instanceof Node) return block.parentNode ? block : null;
	if (Array.isArray(block)) {
		for (const item of block) {
			const node = first_node(item);
			if (node) return node;
		}
		return null;
	}
	if (vapor.isFragment(block)) {
		// A teleport's nodes are in its target; its placeholder marks where it
		// is, as Vue's own `getBlockFirstNode` reads it.
		const placeholder = /** @type {{ placeholder?: unknown }} */ (block).placeholder;
		if (placeholder instanceof Node) return placeholder.parentNode ? placeholder : null;
		return first_node(block.nodes) ?? (block.anchor?.parentNode ? block.anchor : null);
	}
	if (vapor.isVaporComponent(block)) return first_node(block.pendingBlock || block.block);
	return null;
}

/**
 * @param {VaporRenderedBlock | undefined} current
 * @param {unknown} value
 * @param {Node | undefined} anchor
 * @param {ComponentInternalInstance | null} [owner] the boundary whose render
 * this is, which removes `current`
 * @returns {VaporRenderedBlock}
 */
function resolve_value(current, value, anchor, owner = null) {
	anchor = anchor || (current instanceof Node && current.nodeType === 3 ? current : undefined);
	const node = normalize_block(value, anchor);
	// The same block again is already in place.
	if (node === current) return node;

	if (current) {
		if (vapor.isFragment(current)) {
			restore_anchor(current);
			const old_anchor = current.anchor;
			// Hydrating adopts the server's nodes and inserts none, so the anchor
			// of a fragment made around a hydrated block, such as a component
			// that is the content's root, isn't in the document. The boundary puts
			// it in right after the mount (`create_boundary_nodes`); if it couldn't,
			// put it just before the block's first node, outside the range that
			// removing the block takes away, so what replaces the block goes where
			// it was. Only a node in the document places it here: by now one that
			// isn't may be a stale node in a `KeepAlive`'s storage.
			if (old_anchor && !old_anchor.parentNode) {
				const first = first_node(current.nodes);
				if (first?.isConnected) first.parentNode?.insertBefore(old_anchor, first);
			}
			if (old_anchor && old_anchor.parentNode) {
				const parent = old_anchor.parentNode;
				dropping_for(owner, () => vapor.remove(current.nodes, parent));
				vapor.insert(node, parent, old_anchor);
				// Unless the new block holds that node, the old anchor would stay
				// behind outside every block, also after unmount.
				if (!uses_node(node, old_anchor)) parent.removeChild(old_anchor);
				if (current.scope) dropping_for(owner, () => current.scope?.stop());
			}
		} else if (current instanceof Node) {
			if (current.nodeType === 3 && (!(node instanceof Node) || node.nodeType !== 3)) {
				current.textContent = '';
			}
			if (vapor.isFragment(node) && current.parentNode) {
				vapor.insert(node, current.parentNode, current);
				// A text node becomes the anchor of a fragment made around the new
				// value. A fragment with an anchor of its own, such as a `v-if`
				// root, doesn't take it.
				if (!uses_node(node, current)) current.parentNode.removeChild(current);
			} else if (node instanceof Node) {
				if (current.nodeType === 3 && node.nodeType === 3) {
					current.textContent = node.textContent;
					return current;
				}
				if (current.parentNode) current.parentNode.replaceChild(node, current);
			}
		}
	}

	return node;
}

/**
 * The anchor of a hydrated fragment (`create_boundary_nodes`), held out of it
 * until the boundary places it.
 *
 * @type {WeakMap<VaporFragment, Node>}
 */
const held_anchors = new WeakMap();

/**
 * Takes the anchor out of each fragment the boundary made inside a hydrated
 * body (`normalize_block`, around a component in a fragment body), which no
 * swap uses and hydration never inserts: Vue would read it as the end of the
 * body, as it would the body's own (`create_boundary_nodes`).
 *
 * @param {VaporBlock} block
 */
function drop_inner_anchors(block) {
	if (Array.isArray(block)) {
		for (const item of block) drop_inner_anchors(item);
	} else if (vapor.isFragment(block) && own_fragments.has(block)) {
		if (block.anchor && !block.anchor.parentNode) block.anchor = undefined;
		drop_inner_anchors(block.nodes);
	}
}

/**
 * Gives `fragment` back the anchor `create_boundary_nodes` held out of it.
 *
 * @param {VaporFragment} fragment
 */
function restore_anchor(fragment) {
	const anchor = held_anchors.get(fragment);
	if (!anchor) return;
	held_anchors.delete(fragment);
	fragment.anchor ??= anchor;
}

/**
 * Puts a hydrated fragment's anchor in, just before its block's first node,
 * once (`place`), unless the boundary has gone (`drop`). They hold only what
 * they need, and only until one of them runs: Vue keeps a mounted hook, the
 * mounting component's for a plain-function boundary, and it shouldn't keep
 * the boundary's nodes or a body the boundary replaced.
 *
 * @param {Array<VaporRenderedBlock | undefined>} nodes
 * @param {VaporFragment} rendered
 */
function anchor_placement(nodes, rendered) {
	/** @type {{ nodes: Array<VaporRenderedBlock | undefined>, rendered: VaporFragment } | null} */
	let held = { nodes, rendered };
	return {
		place() {
			const target = held;
			held = null;
			if (!target) return;
			const current = target.nodes[0];
			if (current !== target.rendered) return;
			restore_anchor(current);
			if (!current.anchor || current.anchor.parentNode) return;
			const first = first_node(current.nodes);
			if (first?.parentNode) first.parentNode.insertBefore(current.anchor, first);
		},
		drop() {
			held = null;
		},
	};
}

/**
 * @param {() => unknown} render
 * @param {ComponentInternalInstance | null} instance the boundary, when it
 * renders as a component
 * @returns {Array<VaporRenderedBlock | undefined>}
 */
function create_boundary_nodes(render, instance) {
	/** @type {Array<VaporRenderedBlock | undefined>} */
	const nodes = [];
	/** @type {EffectScope | undefined} */
	let scope;

	vapor.renderEffect(() => {
		const outer = re_rendering;
		re_rendering = instance;
		const state = instance && boundary_states.get(instance);
		if (state) {
			state.removes_fallback = scope !== undefined && !state.shows_content;
			state.removes_for_catch = scope !== undefined && state.caught !== null;
			state.rendered_from = state.removes_fallback ? take_uid() : null;
		}
		try {
			if (scope) dropping_for(instance, () => /** @type {EffectScope} */ (scope).stop());
			scope = new EffectScope();
			nodes[0] = scope.run(() => resolve_value(nodes[0], render(), undefined, instance));
		} finally {
			re_rendering = outer;
		}
	});

	// Hydrating adopts the server's nodes and inserts none, so the anchor of a
	// fragment made around a hydrated block isn't in the document. Put it in
	// as the boundary mounts, while those nodes are still where the server put
	// them: a later swap can find them moved (into a deactivated `KeepAlive`'s
	// storage) or gone from a cache (a VDOM host whose child changed its root),
	// and an update a mounted hook queues runs after this. A client-only mount
	// has inserted the anchor by then, and a container that isn't in the
	// document is fine: the anchor goes where the nodes are. The first swap
	// still places it when this couldn't (`resolve_value`).
	//
	// Until then a fragment the boundary made around nodes the server rendered
	// has no anchor. Vue reads a fragment's anchor as the end of its block: a
	// `createIf` whose branch ends with the boundary, such as a
	// `VaporKeepAlive`'s `@if` branch, hydrates its own anchor right after that
	// end, and with a detached one it threw (`insertBefore` of null) and
	// stopped switching. Without one, Vue finds the end from the block's nodes.
	// A client-only mount inserts the anchor with the nodes, which aren't in
	// a parent yet, and a fragment of Vue's own keeps its anchor.
	const rendered = nodes[0];
	if (rendered && vapor.isFragment(rendered) && rendered.anchor && !rendered.anchor.parentNode) {
		if (own_fragments.has(rendered) && first_node(rendered.nodes)) {
			held_anchors.set(rendered, rendered.anchor);
			rendered.anchor = undefined;
			drop_inner_anchors(rendered.nodes);
		}
		const placement = anchor_placement(nodes, rendered);
		onScopeDispose(placement.drop, true);
		// The boundary's instance, or the component a plain-function call
		// renders in, which may have mounted already.
		const mounting = /** @type {{ isMounted?: boolean } | null} */ (
			/** @type {unknown} */ (vapor.currentInstance)
		);
		// Whichever comes first places it: a pending `Suspense` holds the
		// mounted hook back, by when the nodes may have moved.
		if (mounting && !mounting.isMounted) onMounted(placement.place);
		queueMicrotask(placement.place);
	}

	return nodes;
}

/**
 * The boundary whose render is removing what it showed before, which tears
 * down the components in it: what they throw then is a teardown error
 * (see the boundary's error hook).
 *
 * @type {unknown}
 */
let dropping = null;

/**
 * The boundary stopping the content it dropped (`drop_content`).
 *
 * @type {unknown}
 */
let stopping_content = null;

/**
 * The boundary whose removal threw what it is handing to its error hook, and
 * that error (`dropping_for`).
 *
 * @type {{ boundary: unknown, error: unknown } | null}
 */
let reporting = null;

/**
 * Runs `remove` as `instance`'s removal of what it showed before.
 *
 * What it throws, such as an `onScopeDispose` callback that throws as a
 * component's scope stops, ends Vue's teardown of that component but not the
 * boundary's render: it goes to the boundary's error hook as a teardown
 * error, and the render goes on to show what it renders now. Thrown out of
 * the render, it ended it before it read the boundary's state, which then
 * no longer rendered it again: the old content stayed, and the error was
 * lost.
 *
 * @param {ComponentInternalInstance | null} instance
 * @param {() => void} remove
 */
function dropping_for(instance, remove) {
	const outer = dropping;
	dropping = instance;
	try {
		remove();
	} catch (error) {
		if (!instance) throw error;
		// Logged, not thrown, in development when nothing takes it, as Vue
		// does with a failed async component it shows an error component for:
		// thrown, it would end the render. That includes one Vue reported
		// already and threw again, such as from an `onBeforeUnmount`, which
		// Vue's scheduler reports again too, without a `@try`.
		const outer_reporting = reporting;
		reporting = { boundary: instance, error };
		try {
			handleError(error, instance, ErrorCodes.COMPONENT_UPDATE, false);
		} finally {
			reporting = outer_reporting;
		}
	} finally {
		dropping = outer;
	}
}

/**
 * The boundary whose render is running, which removes what it showed
 * before (`BoundaryState.dropped_by`).
 *
 * @type {unknown}
 */
let re_rendering = null;

/**
 * A held error being routed as it comes (`route_held`), from `source`, the
 * boundary that holds it as Vue's error hooks see it, and the boundary whose
 * error hook takes it, or null.
 *
 * @type {{ error: unknown, source: unknown, target: unknown } | null}
 */
let routing = null;

/** A held error that an `onErrorCaptured` hook stopped as it came. */
const STOPPED = {};

/**
 * Counts the errors the boundaries take, in the order they come: a held error
 * delivered to a boundary that has taken a later one, or reset, by then is
 * dropped (`shown_order`).
 */
let error_order = 0;

/**
 * Routes `error`, which the boundary `instance` threw itself and holds, as
 * Vue's error handling would now, through the `onErrorCaptured` hooks of the
 * components around it, which see it as they did: the boundary whose hook
 * would take it (`capture`) is recorded instead, to deliver it to later
 * (`deliver_held`). Returns that boundary, `STOPPED` if a hook stopped it,
 * or null when it would go on to `app.config.errorHandler`.
 *
 * @param {ComponentInternalInstance} instance
 * @param {unknown} error
 * @param {unknown} info
 * @returns {unknown}
 */
function route_held(instance, error, info) {
	const source = /** @type {{ proxy?: unknown }} */ (instance).proxy || instance;
	const outer = routing;
	const route = (routing = { error, source, target: null });
	try {
		/** @type {(InstanceLink & { ec?: Function[] | null }) | null | undefined} */
		let current = /** @type {InstanceLink} */ (/** @type {unknown} */ (instance)).parent;
		for (; current; current = current.parent) {
			const hooks = current.ec;
			if (!hooks) continue;
			for (let i = 0; i < hooks.length; i++) {
				if (hooks[i](error, source, info) === false) return route.target ?? STOPPED;
			}
		}
		return null;
	} finally {
		routing = outer;
	}
}

/**
 * Whether the boundary `instance` lets an error that no render takes go on
 * (see `capture`): it comes as the boundary goes away, from what the
 * boundary's render tears down, or from its fallback (`from_fallback`).
 *
 * @param {unknown} error
 * @param {unknown} source
 * @param {unknown} info
 * @param {ComponentInternalInstance} instance
 * @param {BoundaryState} state
 * @param {boolean} from_fallback
 * @returns {boolean}
 */
function goes_past(error, source, info, instance, state, from_fallback) {
	return (
		(is_gone(instance, state) && !replaced_by_twin(instance, state)) ||
		torn_down_by_render(error, source, instance, state) ||
		torn_down_with_dropped_content(source, info, instance, state) ||
		stopped_inside(error, source, instance, state) ||
		from_fallback
	);
}

/**
 * Whether `instance` or a component around it is deactivated: a `KeepAlive`
 * has put it away.
 *
 * @param {ComponentInternalInstance} instance
 * @returns {boolean}
 */
function deactivated(instance) {
	/** @type {(InstanceLink & { isDeactivated?: boolean }) | null | undefined} */
	let current = /** @type {InstanceLink} */ (/** @type {unknown} */ (instance));
	for (; current; current = current.parent) {
		if (current.isDeactivated) return true;
	}
	return false;
}

/**
 * A reusable Vue error boundary component.
 *
 * Used by the `@tsrx/vue` compiler to implement `try/catch` blocks.
 * The `fallback` prop receives the caught error and a `reset` function
 * that clears the error state to re-render the children.
 *
 * @param {TsrxErrorBoundaryProps} props
 * @param {unknown} [ctx] the instance, when Vapor renders it as a component
 * @returns {unknown} the boundary's blocks, or on the server what the content
 * or the fallback rendered
 */
export function TsrxErrorBoundary(props, ctx) {
	if (renders_on_server()) return render_on_server(props);
	const instance = own_instance(ctx);
	const state = instance ? initialize_boundary_state(instance) : create_boundary_state();

	const nodes = create_boundary_nodes(
		() =>
			track_created((created) => {
				// Read so a reset, or an error caught after rendering, renders again.
				void state.version.value;
				if (state.caught) {
					return render_fallback(state, props);
				}
				// The content renders again, after a reset: what the fallback created
				// before is gone. Until now, what it throws still goes on, also right
				// after its own call to `reset`.
				state.fallback_from = null;
				state.shows_content = true;
				// A reset can come as this render removes the fallback, from what
				// that tears down: this render shows the content, not the fallback.
				state.removes_for_catch = false;
				// Content dropped before, which a cleanup that threw kept from
				// noticing that the render stopped it.
				state.stopping?.end();

				/** @type {RenderFrame} */
				const frame = { instance: vapor.currentInstance, errors: [] };
				/** @type {unknown} */
				let content;
				// The content's effects, and the components it creates, live in a
				// scope of their own, which the render stops if it drops the content.
				const content_scope = new EffectScope();
				const content_from = no_uid ? null : /** @type {() => number} */ (vapor.nextUid)();
				/** @type {AsyncInstance[]} */
				const setups = [];
				const noted = note_async_setups(content_from === null ? null : instance, state, setups);
				rendering.push(frame);
				try {
					content = content_scope.run(() => props.content());
				} catch (caught_error) {
					frame.errors.push(caught_error);
				} finally {
					rendering.pop();
				}
				if (frame.errors.length === 0) {
					noted();
					return content;
				}
				// The content is dropped before it mounts. What stopping it throws,
				// such as from a cleanup, goes on, as for any content the fallback
				// replaces.
				state.removes_for_catch = true;
				if (content_from === null) noted();
				else drop_content(instance, state, content_scope, content_from, setups, noted);
				for (const remove of created.splice(0)) remove();
				if (instance && state.rendered && passes_to_twin(instance)) {
					// Rendering again: hand the error to the boundary around the
					// `Suspense`, which replaces it. Keep what this one showed: the
					// fallback would unmount it, and with it a component the `Suspense`
					// still waits for. A first render that throws has mounted nothing,
					// and shows this `@catch`, as before; a component in an element of
					// what it dropped can still hold the `Suspense` until it settles.
					handleError(frame.errors[0], instance, ErrorCodes.RENDER_FUNCTION);
					return /** @type {unknown[] | undefined} */ (state.rendered)?.[0] ?? null;
				}
				// Not a reactive write: this render already shows the fallback.
				state.caught = { error: frame.errors[0] };
				state.shown_order = ++error_order;
				state.epoch++;
				return render_fallback(state, props);
			}),
		instance,
	);
	state.rendered = nodes;
	return nodes;
}

/**
 * Stops `scope`, the effects of the content `instance`'s render dropped, and
 * the components it created. They would otherwise keep running beside the
 * fallback until the boundary renders again: a `@switch` in the content went
 * on mounting components into detached DOM as its discriminant changed, and
 * threw again to the app error handler. What stopping it throws goes on, as
 * for any content the fallback replaces.
 *
 * It stops the scope once the flush after the render has ended, when the
 * components the content mounted have run their mounted hooks, a
 * `Teleport`'s included, so each of them unmounts after it mounted, as
 * before: one that sets up in `onMounted` and tears down in `onUnmounted`
 * would otherwise get only the second. Until then the content's effects can
 * still run, as before. If the boundary renders again or goes first, its
 * render scope stops the content then, as before.
 *
 * An async component the content mounted under a `Suspense` that had
 * resolved (`setups`) mounts only once its setup has settled, and Vue runs
 * the unmount hooks of one stopped before then, but not its mounted ones. So
 * the stop waits until each of them has settled and the flush that mounts it
 * has ended. While one never settles, the content keeps running, as before.
 *
 * Inside a pending `Suspense`, then or by the time the flush has ended, it
 * keeps running until the boundary renders again or goes, as before:
 * stopping it would unmount an async component the `Suspense` counts, which
 * then never counts it down, and pausing it would stop an effect that
 * component waits for. A boundary called as a plain function can't tell
 * which `Suspense` its content renders in (a slot's owner can be outside
 * it), so it keeps its content the same way. So does a boundary on a Vue
 * without `nextUid`, which can't tell the unmount errors of the content it
 * drops from its content's own (`torn_down_with_dropped_content`).
 *
 * @param {ComponentInternalInstance | null} instance
 * @param {BoundaryState} state
 * @param {EffectScope} scope
 * @param {number} from the uid taken as the content began to render
 * @param {AsyncInstance[]} setups the async components of the content that
 * register with its `Suspense` from its render until the stop
 * (`note_async_setups`)
 * @param {() => void} noted ends the noting
 */
function drop_content(instance, state, scope, from, setups, noted) {
	/** @returns {boolean} */
	const pending = () => {
		const suspense = /** @type {{ suspense?: SuspenseState | null }} */ (instance)?.suspense;
		return !!suspense?.pendingBranch && !suspense.isUnmounted;
	};
	if (!instance || no_uid || pending()) {
		noted();
		return;
	}
	// Done, or stopped otherwise, as the boundary renders again: it notes no
	// more, and lets go of the content and what it waited for.
	const done = () => {
		noted();
		setups.length = 0;
		if (state.stopping === stopping) state.stopping = null;
	};
	const stopping = { from, scope, end: done };
	state.stopping = stopping;
	scope.run(() => onScopeDispose(done));
	/** @type {WeakSet<AsyncInstance>} */
	const watched = new WeakSet();
	const stop = () => {
		if (!scope.active || pending()) {
			done();
			return;
		}
		let waiting = false;
		prune_setups(setups);
		for (const component of setups) {
			// One whose setup has settled, and whose mounting flush has ended, is
			// waited for no more: Vue has mounted it, or, as after its `Suspense`
			// started another round, never will, and it stops with the content,
			// as at the next render. `asyncResolved` alone comes before that
			// flush, where a stop would cancel its mounted hooks.
			if (!component.asyncDep || component.isUnmounted || settled_setups.has(component)) continue;
			waiting = true;
			if (watched.has(component)) continue;
			watched.add(component);
			// Vue mounts it in a callback it chained before this one, and runs
			// its mounted hooks in the flush that follows.
			const settle = () => {
				nextTick(() =>
					nextTick(() => {
						settled_setups.add(component);
						stop();
					}),
				);
			};
			component.asyncDep.then(settle, settle);
			// Removed before it settles, as by an `@if` of the content, it has
			// no mount to wait for.
			component.scope?.run(() => onScopeDispose(() => nextTick(stop)));
		}
		// A `@pending` in the content that still shows its fallback: Vue mounts
		// what it waits for once it resolves, and unmounting that first would run
		// its unmount hooks without its mounted ones. Wait for it, as for an
		// async setup; while it never resolves, the content keeps running.
		// One the `@catch` rendered isn't the content's.
		for (const fallback of pending_fallbacks) {
			const uid = /** @type {{ uid?: number }} */ (fallback).uid;
			if (
				typeof uid !== 'number' ||
				uid <= from ||
				chain_to(fallback, instance).length === 0 ||
				rendered_by_fallback(fallback, instance, state)
			)
				continue;
			waiting = true;
			if (watched.has(fallback)) continue;
			watched.add(fallback);
			fallback.scope?.run(() => onScopeDispose(() => nextTick(() => nextTick(stop))));
		}
		if (waiting) return;
		done();
		record_dropped(state, from);
		// What stopping it throws goes on, as when a render swaps in the
		// fallback (`torn_down_by_render`).
		const outer = state.removes_for_catch;
		const outer_stopping = stopping_content;
		state.removes_for_catch = true;
		stopping_content = instance;
		try {
			dropping_for(instance, () => scope.stop());
		} finally {
			state.removes_for_catch = outer;
			stopping_content = outer_stopping;
		}
	};
	nextTick(stop);
}

/**
 * Lets go of the noted async components whose setup has settled and whose
 * mounting flush has ended, or that are gone: a stop no longer waits for
 * them.
 *
 * @param {AsyncInstance[]} setups
 */
function prune_setups(setups) {
	for (let i = setups.length - 1; i >= 0; i--) {
		const component = setups[i];
		if (component.isUnmounted || settled_setups.has(component)) setups.splice(i, 1);
	}
}

/**
 * The noted async components whose setup has settled and whose mounting
 * flush has ended (`drop_content`).
 *
 * @type {WeakSet<AsyncInstance>}
 */
const settled_setups = new WeakSet();

/**
 * Whether `component`, under the boundary `instance`, belongs to what the
 * boundary's fallback created as it last rendered (`fallback_rendered`).
 *
 * @param {unknown} component
 * @param {unknown} instance
 * @param {BoundaryState} state
 * @returns {boolean}
 */
function rendered_by_fallback(component, instance, state) {
	const range = state.fallback_rendered;
	const uid = top_uid(component, instance);
	return !!range && uid !== undefined && uid > range[0] && uid < range[1];
}

/**
 * For each `Suspense`, what `note_async_setups` calls with a component that
 * registers with it.
 *
 * @type {WeakMap<object, Set<(component: AsyncInstance) => void>>}
 */
const async_notes = new WeakMap();

/**
 * The `@pending` bodies shown now, each while its `Suspense` waits.
 *
 * @type {Set<AsyncInstance>}
 */
const pending_fallbacks = new Set();

/**
 * Notes in `found` the async components under the boundary `instance` that
 * register with its `Suspense`, until the function it returns is called.
 * Vue registers one as it mounts it, inside an element as the content
 * renders, or later, as an effect of the content renders it, and once its
 * setup settles, mounts what it renders (`drop_content`). The components
 * an element holds are out of reach of `pending_setups`. The first call for
 * a `Suspense` has its `registerDep` tell the notes.
 *
 * @param {ComponentInternalInstance | null} instance
 * @param {BoundaryState} state the boundary's
 * @param {AsyncInstance[]} found
 * @returns {() => void}
 */
function note_async_setups(instance, state, found) {
	const suspense = /** @type {{ suspense?: SuspenseHooks | null } | null} */ (instance)?.suspense;
	const register = suspense?.registerDep;
	if (!suspense || typeof register !== 'function') return () => {};
	let notes = async_notes.get(suspense);
	if (!notes) {
		const all = (notes = new Set());
		async_notes.set(suspense, all);
		suspense.registerDep = function (/** @type {AsyncInstance} */ component, ...rest) {
			for (const note of all) note(component);
			return register.call(this, component, ...rest);
		};
	}
	/** @param {AsyncInstance} component */
	const note = (component) => {
		if (state.renders_fallback || chain_to(component, instance).length === 0) return;
		// A component the fallback created as it rendered, inserted since.
		if (rendered_by_fallback(component, instance, state)) return;
		prune_setups(found);
		found.push(component);
	};
	const all = notes;
	all.add(note);
	return () => {
		all.delete(note);
	};
}

/**
 * Renders the fallback for the caught error. The first time, it takes the
 * uid that tells the components the fallback creates from the content's:
 * what the fallback throws isn't the boundary's to show.
 *
 * @param {BoundaryState} state
 * @param {TsrxErrorBoundaryProps} props
 * @returns {unknown}
 */
function render_fallback(state, props) {
	const caught = /** @type {{ error: unknown }} */ (state.caught);
	state.shows_content = false;
	// What this render removes next, to show the fallback, goes on, also when
	// it began to render the content and the content threw.
	state.removes_for_catch = true;
	if (state.fallback_from === null) state.fallback_from = take_uid();
	// The async components the fallback mounts aren't the dropped content's
	// (`note_async_setups`).
	state.renders_fallback = true;
	const from = no_uid ? null : /** @type {() => number} */ (vapor.nextUid)();
	try {
		return props.fallback(caught.error, state.reset);
	} finally {
		state.renders_fallback = false;
		state.fallback_rendered =
			from === null ? null : [from, /** @type {() => number} */ (vapor.nextUid)()];
	}
}

/**
 * Whether this Vue lacks `nextUid`, an internal of its Vapor renderer.
 * Without it, a boundary can't tell its fallback's components from its
 * content's, and routes errors as it did before it could.
 */
const no_uid = typeof vapor.nextUid !== 'function';

let warned_no_uid = false;

/**
 * The next component uid, or null when this Vue doesn't export `nextUid`.
 *
 * @returns {number | null}
 */
function take_uid() {
	if (!no_uid) return /** @type {() => number} */ (vapor.nextUid)();
	if (!warned_no_uid) {
		warned_no_uid = true;
		warn(
			'[tsrx] This Vue version has no `nextUid` export, so errors a @catch throws are routed as in earlier versions: a @catch that throws again as it renders, with no @try rendering around it, can loop until Vue stops it.',
		);
	}
	return null;
}

// Declared, so they are props rather than attributes: Vue passes a
// component's attributes down to a component or element at the root of what
// it renders, which put them on the DOM and handed a nested boundary this
// one's `content`.
TsrxErrorBoundary.props = ['fallback', 'content', 'sharesCatch'];

/**
 * Whether this realm can render Vapor: Vue's Vapor renderer and a DOM. Vue's
 * Node build has no Vapor renderer, and a server that resolves its bundler
 * build (an edge or worker runtime, or an SSR bundle) has no DOM. Read when
 * Vue reads the flag, since a DOM can be set up after this module loads.
 *
 * @returns {boolean}
 */
function renders_vapor() {
	return typeof vapor.renderEffect === 'function' && typeof document !== 'undefined';
}

/**
 * Gives `component` a `__vapor` that reads `renders_vapor()`. It is
 * enumerable, so a copy of the component (`Object.assign`, a spread) takes
 * the value it reads then, and a write, such as Vue's HMR assigning a new
 * definition over the old one, replaces it with that value.
 *
 * @param {Function} component
 */
function define_vapor_flag(component) {
	Object.defineProperty(component, '__vapor', {
		get: renders_vapor,
		set(/** @type {unknown} */ value) {
			Object.defineProperty(this, '__vapor', {
				value,
				writable: true,
				enumerable: true,
				configurable: true,
			});
		},
		enumerable: true,
		configurable: true,
	});
}

// A Vapor component, also to an app with Vue's VDOM interop. vue-jsx-vapor
// renders a function component through one proxy per function, cached for
// every app, whose `__vapor` the app that first made it decides: a proxy
// made while an app without interop, such as one that hydrates, rendered the
// boundary told a later app with interop to mount it as a VDOM component,
// which printed its blocks as text. Its own flag answers the same in each.
// Only where Vapor can render it: the server renderer, which calls it as a
// functional VDOM component, wraps the slots of what an owner with `__vapor`
// creates as Vapor slots, which loses what a component adds to a cloned slot
// child.
define_vapor_flag(TsrxErrorBoundary);

/**
 * `TsrxErrorBoundary` for a `@try` body that is a fragment. Vue's server
 * renderer puts a fragment's nodes between `<!--[-->` and `<!--]-->`, and
 * Vapor hydrates a component's range only when the component is marked
 * `__multiRoot`, as Vue's SFC compiler marks one whose template has several
 * roots. Unmarked, the body's first node met the range's start: Vue threw
 * (reading `nodeType`), and the body stopped updating. Only a fragment body
 * takes it, so the range it claims is the body's own; a body that is a VDOM
 * component hydrates its own range. On the server, a `@catch` it renders
 * instead gets a range of its own too, so the client claims that one, not
 * one the `@catch` body's own root renders, such as a VDOM component's.
 *
 * @param {TsrxErrorBoundaryProps} props
 * @param {unknown} [ctx]
 * @returns {unknown}
 */
export function TsrxFragmentErrorBoundary(props, ctx) {
	if (renders_on_server()) {
		try {
			return props.content();
		} catch (error) {
			return [props.fallback(error, () => {})];
		}
	}
	return TsrxErrorBoundary(props, ctx);
}

TsrxFragmentErrorBoundary.props = TsrxErrorBoundary.props;
TsrxFragmentErrorBoundary.__multiRoot = true;
define_vapor_flag(TsrxFragmentErrorBoundary);

/**
 * Whether the boundary renders on the server. Vue's server renderer provides
 * an SSR context to the app it renders (`useSSRContext`). Vue's Node build
 * has no Vapor renderer at all; its bundler build, which a server resolves
 * without the `node` condition (an edge or worker runtime, or an SSR bundle),
 * has one, so a missing `renderEffect` alone doesn't tell.
 *
 * @returns {boolean}
 */
function renders_on_server() {
	if (typeof vapor.renderEffect !== 'function') return true;
	if (!vapor.currentInstance && !getCurrentInstance()) return false;
	return inject(ssrContextKey, null) != null;
}

/**
 * @param {unknown} _props
 * @param {unknown} [ctx]
 * @returns {void}
 */
TsrxErrorBoundary.__setup = function setup(_props, ctx) {
	const instance = own_instance(ctx);
	if (instance) {
		initialize_boundary_state(instance);
	}
};

TsrxFragmentErrorBoundary.__setup = TsrxErrorBoundary.__setup;

/**
 * Renders the boundary on the server (`renders_on_server`): vue-jsx-vapor
 * compiles a component for the server to VDOM, and the server renderer calls
 * the boundary as a functional component. It renders
 * the content, or the fallback when the content throws as it renders. An
 * error from a component in the content comes later, as the server renders
 * that component, and goes to `app.config.errorHandler` as it does without a
 * boundary.
 *
 * @param {TsrxErrorBoundaryProps} props
 * @returns {unknown}
 */
function render_on_server(props) {
	try {
		return props.content();
	} catch (error) {
		return props.fallback(error, () => {});
	}
}

/** @returns {BoundaryState} */
function create_boundary_state() {
	/** @type {BoundaryState} */
	const state = {
		version: shallowRef(0),
		caught: null,
		fallback_from: null,
		shows_content: false,
		removes_fallback: false,
		removes_for_catch: false,
		rendered_from: null,
		dropped: [],
		stopping: null,
		renders_fallback: false,
		fallback_rendered: null,
		unmounting: false,
		dropped_by: null,
		shown_order: 0,
		epoch: 0,
		waits: 0,
		rendered: undefined,
		held: null,
		wake: null,
		deliver: null,
		reset() {
			state.caught = null;
			state.shown_order = ++error_order;
			state.epoch++;
			state.version.value++;
			state.wake?.();
		},
	};
	return state;
}

/**
 * @param {ComponentInternalInstance} instance
 * @returns {BoundaryState}
 */
function initialize_boundary_state(instance) {
	const existing = boundary_states.get(instance);
	if (existing) {
		return existing;
	}

	const state = create_boundary_state();
	boundary_states.set(instance, state);
	// Registered before anything the content registers, so it runs first.
	onBeforeUnmount(() => {
		state.unmounting = true;
		state.dropped_by = re_rendering;
		state.stopping?.end();
		state.wake?.();
	});
	// Also when Vue disposes of one dropped before it mounted.
	onScopeDispose(() => state.wake?.());

	/**
	 * @param {unknown} captured_error
	 * @param {unknown} source
	 * @param {unknown} [info]
	 * @returns {false | undefined}
	 */
	const capture = (captured_error, source, info) => {
		if (passes_to_twin(instance)) return;
		// The boundary inside this one that renders the same `@catch` let this
		// error from that `@catch` go on: let it go on too.
		if (thrown_by_twin_fallback(captured_error, source, info, instance)) return;
		// An error from the fallback is for a boundary further out: one
		// rendering around this one takes it here.
		const from_fallback = thrown_by_fallback(source, instance);
		// Without uids, any error while the fallback shows is taken as the
		// fallback's here, as before.
		const frame = find_render_frame(
			source,
			from_fallback || (no_uid && state.caught) ? null : instance,
		);
		if (frame) {
			frame.errors.push(captured_error);
			return false;
		}
		// Thrown as the boundary goes away, or as its render that swaps in the
		// `@catch` removes the content, such as from an unmount hook: a
		// teardown error. It goes on to the next boundary out, or to
		// `app.config.errorHandler`, as without the `@try`. Taking it would show
		// it in a `@catch` that is going away and lose it, or replace the error
		// the `@catch` was just swapped in for. The same goes for the `@catch`
		// a reset removes, as for what the `@catch` throws. What the content's
		// own render removes, as it updates, is the content's, as before.
		// Thrown by the fallback, with no boundary rendering around it: it goes
		// on to the next boundary out, or to `app.config.errorHandler`, as React
		// does with a render error. Showing the fallback again would throw again, until Vue
		// stopped the loop. An error from the content, which can still come
		// while or after the fallback shows, is the boundary's own, as before.
		// A `@try` the fallback rendered takes what its own content's inline
		// code throws before this hook runs (`take_own_errors`).
		if (goes_past(captured_error, source, info, instance, state, from_fallback)) return;
		// A held error routed as it comes (`route_held`): it goes here later.
		if (routing && routing.source === source && Object.is(routing.error, captured_error)) {
			routing.target = instance;
			return false;
		}
		// Thrown outside a render: swap in the fallback.
		return swap(captured_error, source, ++error_order);
	};

	/**
	 * Swaps in the fallback for `captured_error`, which came as `order`
	 * (`shown_order`).
	 *
	 * @param {unknown} captured_error
	 * @param {unknown} source
	 * @param {number} order
	 * @returns {false}
	 */
	const swap = (captured_error, source, order) => {
		state.shown_order = Math.max(state.shown_order, order);
		const show = () => {
			state.caught = { error: captured_error };
			state.version.value++;
		};
		// Swapping unmounts the content. An async component in it that its
		// `Suspense` still waits for has to settle first, or the `Suspense`
		// stays pending for good: one the boundary's blocks hold, one the
		// error came from or passed through, and what those render once they
		// have settled. Swap after that, unless the boundary has reset or
		// shown another error since.
		// The components waited for, not their setups: two components can
		// share one setup promise, and each is counted.
		/** @type {Set<unknown>} */
		const awaited = new Set();
		const loading = () => {
			const suspense = /** @type {{ suspense?: SuspenseState | null }} */ (instance).suspense;
			/** @type {AsyncInstance[]} */
			const found = [];
			if (suspense?.pendingBranch && !suspense.isUnmounted) {
				pending_setups(/** @type {VaporBlock | undefined} */ (state.rendered), suspense, found);
				for (const current of chain_to(source, instance)) {
					// A VDOM component on the path is left alone, as before: Vue
					// counts its setup down when it unmounts.
					if (!vapor.isVaporComponent(current)) continue;
					const component = /** @type {AsyncInstance} */ (current);
					if (counted_setup(component, suspense)) found.push(component);
				}
			}
			/** @type {Promise<unknown>[]} */
			const fresh = [];
			for (const component of found) {
				if (awaited.has(component)) continue;
				awaited.add(component);
				fresh.push(/** @type {Promise<unknown>} */ (component.asyncDep));
			}
			return fresh;
		};
		const first = loading();
		const pending = /** @type {AsyncSetupState | null} */ (source);
		if (pending?.asyncDep && !pending.asyncResolved && !awaited.has(pending)) {
			awaited.add(pending);
			first.push(pending.asyncDep);
		}
		if (first.length === 0) {
			state.epoch++;
			show();
		} else {
			const at = state.epoch;
			const ticket = ++state.waits;
			// Whether this swap still applies: no reset or other error since,
			// and no later error waiting, and the boundary still there.
			const current = () =>
				state.epoch === at &&
				state.waits === ticket &&
				!state.unmounting &&
				!(/** @type {{ isUnmounted?: boolean }} */ (instance).isUnmounted);
			/** @param {Promise<unknown>[]} setups */
			const wait = (setups) => {
				const suspense = /** @type {{ suspense?: SuspenseState | null }} */ (instance).suspense;
				const round = suspense?.pendingId;
				let settled = false;
				const next = () => {
					if (settled) return;
					settled = true;
					if (!current()) return;
					const more = loading();
					if (more.length > 0) wait(more);
					else show();
				};
				Promise.allSettled(setups).then(next);
				// A `Suspense` that goes back to the branch it was showing, starts
				// a new round, or unmounts while the boundary stays (in a
				// `KeepAlive`), stops counting these setups, and one of them may
				// never settle: look again then.
				const recheck = () => {
					if (settled || !current()) return;
					if (!suspense?.pendingBranch || suspense.isUnmounted || suspense.pendingId !== round)
						next();
					else setTimeout(recheck, ROUND_RECHECK_MS);
				};
				setTimeout(recheck, ROUND_RECHECK_MS);
			};
			wait(first);
		}
		return false;
	};
	state.deliver = swap;
	onErrorCaptured(capture);
	take_own_errors(instance, state, capture);

	return state;
}

/**
 * Holds `error`, which the boundary `instance` threw itself while `suspense`
 * waits, and has the boundary show it once the `Suspense` stops waiting, as
 * it resolves or goes back to the branch it shows (`take`). Several errors
 * are held: the boundary shows the latest.
 *
 * As it comes, the error is routed as before (`route_held`): the
 * `onErrorCaptured` hooks around the boundary see it then, and the boundary
 * that would take it is recorded. An error the boundary can't show goes
 * there later (`deliver_held`): one that a reset of the boundary, or another
 * error it took, came after; and every one it holds if it goes away, or a
 * `KeepAlive` puts it away while the `Suspense` waits (a `Suspense` there
 * can wait for as long as it stays cached). The check delivers them once no
 * held error can still be shown, or the `Suspense` stops waiting.
 *
 * A `Suspense` runs its `effects` as it resolves, or moves them to a pending
 * `Suspense` around it; it drops them when a new round replaces the branch
 * it waits for, so the boundary also checks every `ROUND_RECHECK_MS`, as a
 * waiting swap does, and as it goes or resets (`wake`). One check waits per
 * boundary, however many errors come, and it ends, removing what it added
 * to the `effects`, once it has shown or delivered them.
 *
 * @param {ComponentInternalInstance} instance
 * @param {BoundaryState} state
 * @param {SuspenseState} suspense
 * @param {unknown} error
 * @param {unknown} info
 * @param {() => void} take
 */
function capture_when_settled(instance, state, suspense, error, info, take) {
	const target = route_held(instance, error, info);
	/** @type {HeldError} */
	const entry = {
		error,
		info,
		// After the hooks it went past: what they set off came first.
		order: ++error_order,
		target,
		at: state.epoch,
		ticket: state.waits,
		take,
	};
	// The check already waiting takes it too.
	if (state.held) {
		state.held.push(entry);
		return;
	}
	const held = (state.held = [entry]);
	let done = false;
	/** @param {boolean} poll */
	const check = (poll) => {
		if (done) return;
		const gone = is_gone(instance, state);
		// No reset or other error since, and the boundary still there.
		/** @param {HeldError} each */
		const current = (each) => !gone && each.at === state.epoch && each.ticket === state.waits;
		const waits = !!suspense.pendingBranch && !suspense.isUnmounted;
		if (waits && !gone && !deactivated(instance) && held.some(current)) {
			if (poll) setTimeout(() => check(true), ROUND_RECHECK_MS);
			return;
		}
		done = true;
		state.held = null;
		state.wake = null;
		// Vue moves the `effects` of one that resolves inside a pending one.
		/** @type {SuspenseState | null | undefined} */
		let around = suspense;
		for (; around; around = around.parent) {
			const index = around.effects?.indexOf(settled) ?? -1;
			if (index !== -1) around.effects?.splice(index, 1);
		}
		// It shows the latest it can; one before that is replaced by it.
		const shown = waits ? undefined : held.filter(current).pop();
		deliver_all(
			instance,
			held.filter((each) => !shown || !current(each)),
			shown ?? null,
		);
	};
	const settled = () => check(false);
	suspense.effects?.push(settled);
	// After the render or unmount that removes the boundary, or the reset, has
	// ended.
	state.wake = () => queueMicrotask(() => check(false));
	setTimeout(() => check(true), ROUND_RECHECK_MS);
}

/**
 * Delivers each of `held` (`deliver_held`), then has the boundary show
 * `shown`. A hook or handler that throws doesn't keep the rest from going:
 * the first error it throws is thrown after.
 *
 * @param {ComponentInternalInstance} instance
 * @param {HeldError[]} held
 * @param {HeldError | null} shown
 */
function deliver_all(instance, held, shown) {
	/** @type {{ error: unknown } | null} */
	let failed = null;
	for (const each of held) {
		try {
			deliver_held(instance, each);
		} catch (error) {
			failed ??= { error };
		}
	}
	try {
		shown?.take();
	} catch (error) {
		failed ??= { error };
	}
	if (failed) throw failed.error;
}

/**
 * Delivers `held`, an error the boundary `instance` held, where it was routed
 * as it came (`route_held`), as main would have shown it then: the boundary
 * that would have taken it swaps in its `@catch`, unless it has gone since,
 * or has taken a later error or reset since (`shown_order`), as it would
 * have shown this one, then that error or its content again. With no
 * boundary it goes to `app.config.errorHandler`; stopped by a hook, nowhere.
 *
 * @param {ComponentInternalInstance} instance
 * @param {HeldError} held
 */
function deliver_held(instance, held) {
	const target = held.target;
	if (target === STOPPED) return;
	const source = /** @type {{ proxy?: unknown }} */ (instance).proxy || instance;
	if (target) {
		const link = /** @type {ComponentInternalInstance} */ (target);
		const state = boundary_states.get(link);
		if (!state || is_gone(link, state) || state.shown_order > held.order) return;
		state.deliver?.(held.error, source, held.order);
		return;
	}
	// As Vue's `handleError` ends, past the hooks it went past as it came.
	const handler = /** @type {{ appContext?: { config?: { errorHandler?: Function } } }} */ (
		instance
	).appContext?.config?.errorHandler;
	if (handler) {
		callWithErrorHandling(handler, null, ErrorCodes.APP_ERROR_HANDLER, [
			held.error,
			source,
			held.info,
		]);
	} else {
		handleError(
			held.error,
			null,
			/** @type {ErrorCodes} */ (/** @type {unknown} */ (error_type(held.info))),
			false,
		);
	}
}

/**
 * What `handleError` takes to log an error hook `info` again: the key of
 * Vue's `ErrorTypeStrings` that names it in development, or the one that
 * ends its error reference in production; otherwise `COMPONENT_UPDATE`.
 *
 * @param {unknown} info
 * @returns {unknown}
 */
function error_type(info) {
	if (typeof info === 'string') {
		const reference = /#runtime-(.+)$/.exec(info);
		if (reference) return reference[1];
		const strings = /** @type {{ ErrorTypeStrings?: Record<string, string> }} */ (
			/** @type {unknown} */ (Vue)
		).ErrorTypeStrings;
		for (const key in strings) if (strings[key] === info) return key;
	}
	return ErrorCodes.COMPONENT_UPDATE;
}

/**
 * Has `capture` take the errors `instance` itself is the source of, while it
 * shows its content.
 *
 * Vue hands an error to the hooks of the parents of the instance it came
 * from, never to that instance's own. A `@try` body's inline code, an
 * expression that updates or an event handler, belongs to the boundary that
 * renders it, so what it throws after the first render skipped the
 * boundary's hook: it went to the next `@try` out, or to
 * `app.config.errorHandler`. A hook put first among the parent's, where Vue
 * starts, takes those errors to the boundary.
 *
 * Some still go on, as before: what the fallback's inline code throws; what
 * comes while the boundary unmounts; and, while the boundary's `Suspense`
 * is pending, what the boundary inside a `@pending` `Suspense` hands to its
 * twin (`passes_to_twin`). Any other error that comes while the `Suspense`
 * is pending is taken once it stops waiting (`capture_when_settled`):
 * swapping before then could unmount a component of the body that the
 * `Suspense` waits for, which the boundary can't always find (one in an
 * element, or a nested `Suspense` that counts towards it), and the
 * `Suspense` would then wait for good.
 *
 * The hook is removed when Vue disposes of the boundary, as it unmounts or
 * after it was dropped before it mounted, or when the boundary render that
 * created it drops it.
 *
 * @param {ComponentInternalInstance} instance
 * @param {BoundaryState} state
 * @param {(captured_error: unknown, source: unknown, info?: unknown) => false | undefined} capture
 */
function take_own_errors(instance, state, capture) {
	const parent = /** @type {{ ec?: Function[] | null } | null} */ (
		/** @type {unknown} */ (instance.parent)
	);
	if (!parent) return;
	onErrorCaptured((captured_error, proxy, info) => {
		// Vue passes the instance's public proxy, or the instance itself when
		// it has none, as a Vapor one doesn't.
		const source = /** @type {unknown} */ (proxy);
		if (source !== instance && source !== instance.proxy) return;
		// One it holds, routed as it comes (`route_held`).
		if (routing && routing.source === source && Object.is(routing.error, captured_error)) return;
		if (!state.shows_content || state.unmounting || instance.isUnmounted) return;
		const suspense = /** @type {{ suspense?: SuspenseState | null }} */ (instance).suspense;
		// Also in the branch a `Suspense` (`timeout: -1`) keeps showing while
		// a new one loads: a component that appeared there in the new round,
		// inside an element, is counted too.
		if (suspense?.pendingBranch && !suspense.isUnmounted) {
			if (passes_to_twin(instance)) return;
			// Thrown while the boundary itself renders: that render shows the
			// `@catch` at once, as it does with a `@try` around it.
			if (find_render_frame(instance, instance)) return capture(captured_error, instance, info);
			// While a boundary further out renders around it, the error goes on,
			// as before: the boundary's hook that takes it adds it to that render.
			if (find_render_frame(instance, null)) return;
			// What its own render tears down, such as a cleanup that throws as
			// it swaps in its `@catch`, goes on, as `capture` lets it.
			if (goes_past(captured_error, instance, info, instance, state, false)) return;
			capture_when_settled(instance, state, suspense, captured_error, info, () =>
				capture(captured_error, instance, info),
			);
			return false;
		}
		return capture(captured_error, instance, info);
	}, /** @type {ComponentInternalInstance} */ (/** @type {unknown} */ (parent)));
	const hooks = /** @type {Function[]} */ (parent.ec);
	const hook = /** @type {Function} */ (hooks.pop());
	hooks.unshift(hook);
	const remove = () => {
		const index = hooks.indexOf(hook);
		if (index !== -1) hooks.splice(index, 1);
	};
	// The boundary's scope stops as it unmounts, and also when Vue disposes of
	// one it dropped before it mounted, such as one in a `@for` row that threw
	// as it rendered, which runs no unmount hooks.
	onScopeDispose(remove);
	const frame = creating[creating.length - 1];
	if (frame && frame.owner === instance.parent) frame.created.push(remove);
}

/**
 * Renders a `@pending` body as its own component, which `Suspense` creates
 * only while it shows its fallback.
 *
 * Vapor renders a `Suspense` fallback slot without Vue's error handling, so a
 * throw there would end the mount without reaching any `onErrorCaptured` hook
 * or `app.config.errorHandler`. This component catches what the body throws
 * and hands it to Vue's error handling as its own render error, so the
 * nearest enclosing boundary shows it: the same `@try`'s `@catch`, or an
 * outer one.
 *
 * @param {TsrxPendingBodyProps} props
 * @param {unknown} [ctx] the instance, when Vapor renders it as a component
 * @returns {unknown}
 */
export function TsrxPendingBody(props, ctx) {
	const instance = own_instance(ctx);
	if (!instance) return props.content();
	// Shown while its `Suspense` waits (`drop_content`). A server render
	// never unmounts it.
	if (!renders_on_server()) {
		const shown = /** @type {AsyncInstance} */ (/** @type {unknown} */ (instance));
		pending_fallbacks.add(shown);
		onScopeDispose(() => pending_fallbacks.delete(shown), true);
	}
	/** @type {unknown} */
	let content;
	try {
		content = props.content();
	} catch (error) {
		handleError(error, instance, ErrorCodes.RENDER_FUNCTION);
		content = null;
	}
	// A component must return a block, so a primitive, such as the `null` of
	// an `@if` that renders nothing or a string, becomes a text node. Anything
	// else is returned as is: compiled JSX updates an array in place, and Vue
	// waits for a promise as async setup.
	if (content === null || (typeof content !== 'object' && typeof content !== 'function')) {
		return normalize_block(content, undefined);
	}
	return content;
}

TsrxPendingBody.props = ['content'];
// A Vapor component in every app (see `TsrxErrorBoundary.__vapor`).
define_vapor_flag(TsrxPendingBody);

/**
 * Renders what `__content` returns, as its setup. Used by the `@tsrx/vue`
 * compiler for an `@if` branch or a `@switch` case with setup statements,
 * and for a branch that holds a `@switch`'s `computed`: Vue runs a
 * component's setup once per mount, untracked, so those statements run once
 * each time the branch mounts, as a component's own do, rather than again
 * whenever what they read changes, which renders the branch again. A
 * `computed` made there lives as long as the branch.
 *
 * What `__content` throws goes to Vue's error handling as the scope's own
 * setup error, so the nearest `@catch` shows it, and the scope renders an
 * empty text node, as `TsrxPendingBody` does.
 *
 * @param {TsrxScopeProps} props
 * @param {unknown} [ctx] the instance, when Vapor renders it as a component
 * @returns {unknown}
 */
export function TsrxScope(props, ctx) {
	const instance = own_instance(ctx);
	if (!instance) return props.__content();
	try {
		return props.__content();
	} catch (error) {
		handleError(error, instance, ErrorCodes.SETUP_FUNCTION);
		return normalize_block(null, undefined);
	}
}

// Not `content`: a scope that is its component's whole output takes the
// component's fallthrough attributes, which can have one of that name.
TsrxScope.props = ['__content'];
// A Vapor component in every app (see `TsrxErrorBoundary.__vapor`).
define_vapor_flag(TsrxScope);

/**
 * `TsrxScope` for content that is a fragment: the `@tsrx/vue` compiler uses
 * it for an `@if` branch that is a dynamic tag (`<{tag}>`), whose element
 * vue-jsx-vapor renders in a fragment's expression child so it follows the
 * tag. The server renders that fragment between `<!--[-->` and `<!--]-->`,
 * and Vapor hydrates the range only for a component marked `__multiRoot`, as
 * `TsrxFragmentErrorBoundary` is. Made by a pure call, so an app that
 * doesn't render one leaves it out.
 */
export const TsrxFragmentScope = /* @__PURE__ */ create_fragment_scope();

/**
 * @returns {typeof TsrxScope & { __multiRoot: true }}
 */
function create_fragment_scope() {
	/**
	 * @param {TsrxScopeProps} props
	 * @param {unknown} [ctx]
	 * @returns {unknown}
	 */
	function TsrxFragmentScope(props, ctx) {
		return TsrxScope(props, ctx);
	}
	TsrxFragmentScope.props = TsrxScope.props;
	TsrxFragmentScope.__multiRoot = /** @type {const} */ (true);
	define_vapor_flag(TsrxFragmentScope);
	return TsrxFragmentScope;
}

/**
 * The `__content` the `@tsrx/vue` compiler passes `TsrxScope`. On the server,
 * Vue renders the scope as a functional component after the content around
 * it has returned, outside any setup, so this runs `content` right away, as
 * the branch's IIFE ran before `TsrxScope`: its statements run in the setup
 * of the component that renders the branch, where `provide` and
 * `onServerPrefetch` work, and a throw reaches the `@catch` around it.
 * Elsewhere it returns `content`, for `TsrxScope` to run as its setup.
 *
 * @param {() => unknown} content
 * @returns {() => unknown}
 */
export function scope_content(content) {
	if (!renders_on_server()) return content;
	const rendered = content();
	return () => rendered;
}
