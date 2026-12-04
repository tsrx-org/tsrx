/** @import { ComponentInternalInstance, Directive } from 'vue' */
/** @import { TsrxFragmentScopeComponent, TsrxScopeComponent, TsrxScopeProps } from '../types/scope' */
/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { ErrorCodes, getCurrentInstance, handleError, resolveDirective } from 'vue';
import { define_vapor_flag, own_instance, renders_on_server } from './vapor-component.js';

// Apart from the boundary runtime (`error-boundary.js`), which reads Vue's
// whole namespace: an app that renders a scope and no `@try` doesn't bundle
// that. `error-boundary.js` re-exports these, so imports from there still work.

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
 * Made by a pure call, so an app that doesn't render one, such as one whose
 * only import from `error-boundary.js` is a boundary, leaves it out.
 */
export const TsrxScope = /* @__PURE__ */ create_scope();

/**
 * @returns {TsrxScopeComponent}
 */
function create_scope() {
	/**
	 * @param {TsrxScopeProps} props
	 * @param {unknown} [ctx] the instance, when Vapor renders it as a component
	 * @returns {unknown}
	 */
	function TsrxScope(props, ctx) {
		const instance = own_instance(ctx);
		if (!instance) return props.__content();
		const updates = share_select_updates(instance);
		try {
			const block = props.__content();
			if (renders_options(block)) updates.render_options();
			return block;
		} catch (error) {
			handleError(error, instance, ErrorCodes.SETUP_FUNCTION);
			return document.createTextNode('');
		}
	}
	// Not `content`: a scope that is its component's whole output takes the
	// component's fallthrough attributes, which can have one of that name.
	TsrxScope.props = ['__content'];
	// A Vapor component in every app (see `TsrxErrorBoundary.__vapor`).
	define_vapor_flag(TsrxScope);
	return /** @type {TsrxScopeComponent} */ (/** @type {unknown} */ (TsrxScope));
}

/**
 * Has a scope that renders options apply its parent's `<select>` models
 * again too. Vapor applies a select's `v-model` again after the effects of
 * the instance it registered on run (`selectUpdates`, a set of updates), so
 * the selection follows options whose value changes. A scope's effects are
 * the scope's own, so an option in a branch, of a select in the component
 * around it, changed its value without the select following. The scope's
 * set holds what a select in the branch registers, as before, and, once the
 * scope renders an `<option>` or `<optgroup>`, lists its parent's after them
 * (`ParentSelectUpdates`); a scope that renders one marks the scopes it is
 * in too, so the component's updates are reached through them. The
 * parent's effects still apply only the parent's, and a scope that renders
 * no option applies only its own, as before.
 *
 * @param {ComponentInternalInstance} instance
 * @returns {ParentSelectUpdates}
 */
function share_select_updates(instance) {
	const updates = new ParentSelectUpdates(
		/** @type {SelectInstance} */ (/** @type {unknown} */ (instance)),
	);
	/** @type {SelectInstance} */ (/** @type {unknown} */ (instance)).selectUpdates = updates;
	return updates;
}

/** @typedef {{ selectUpdates?: Set<() => void>, parent?: SelectInstance | null }} SelectInstance */

/**
 * Whether `block`, what a scope rendered, has an `<option>` or an
 * `<optgroup>` at its top: directly, in a fragment, or in a scope that has
 * one. Read once, as the scope sets up.
 *
 * @param {unknown} block
 * @returns {boolean}
 */
function renders_options(block) {
	if (Array.isArray(block)) return block.some(renders_options);
	if (!block || typeof block !== 'object') return false;
	const node = /** @type {{ nodeType?: number, tagName?: string }} */ (block);
	if (node.nodeType === 1) return node.tagName === 'OPTION' || node.tagName === 'OPTGROUP';
	const part = /** @type {SelectInstance & { nodes?: unknown }} */ (block);
	if (part.selectUpdates instanceof ParentSelectUpdates) return part.selectUpdates.options;
	return 'nodes' in part && renders_options(part.nodes);
}

/**
 * A scope's select updates: its own, then, once it renders options, its
 * parent's. Its size and every way to read it (`for … of`, `values`,
 * `keys`, `entries`, `forEach`) list both; `add` and `delete`, which a
 * select in the branch and its disposal call, change its own.
 */
class ParentSelectUpdates extends Set {
	/** @param {SelectInstance} instance */
	constructor(instance) {
		super();
		this.instance = instance;
		this.options = false;
	}

	/** Lists the parent's updates from now on, and has the scopes around do so. */
	render_options() {
		this.options = true;
		const parent = this.instance.parent?.selectUpdates;
		if (parent instanceof ParentSelectUpdates && !parent.options) parent.render_options();
	}

	/** @returns {Set<() => void> | undefined} */
	parent_updates() {
		return this.options ? this.instance.parent?.selectUpdates : undefined;
	}

	get size() {
		return super.size + (this.parent_updates()?.size ?? 0);
	}

	values() {
		const parent = this.parent_updates();
		const all = parent ? [...super.values(), ...parent] : [...super.values()];
		return /** @type {SetIterator<() => void>} */ (/** @type {unknown} */ (all.values()));
	}

	keys() {
		return this.values();
	}

	[Symbol.iterator]() {
		return this.values();
	}

	entries() {
		const all = [...this.values()].map(
			(update) => /** @type {[() => void, () => void]} */ ([update, update]),
		);
		return /** @type {SetIterator<[() => void, () => void]>} */ (
			/** @type {unknown} */ (all.values())
		);
	}

	/**
	 * @param {(value: () => void, key: () => void, set: Set<() => void>) => void} callback
	 * @param {unknown} [this_arg]
	 */
	forEach(callback, this_arg) {
		for (const update of this.values()) callback.call(this_arg, update, update, this);
	}
}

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
 * @returns {TsrxFragmentScopeComponent}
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
	return /** @type {TsrxFragmentScopeComponent} */ (/** @type {unknown} */ (TsrxFragmentScope));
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

/**
 * The instance a scope's custom directives resolve with: the `@tsrx/vue`
 * compiler calls this at the start of the function whose JSX holds the
 * scope, where that JSX's component is current, as vue-jsx-vapor resolves
 * the rest of its directives there (slot content's with its author).
 *
 * @returns {ComponentInternalInstance | null}
 */
export function scope_owner() {
	return (
		/** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance ??
		getCurrentInstance()
	);
}

/**
 * `resolveDirective(name)` as `owner` resolves it: its component's
 * `directives`, then the app's. The compiler declares a scope's custom
 * directive with it (`const vPaint = owner_directive(owner, 'paint')`),
 * which vue-jsx-vapor applies in place of resolving `v-paint` against the
 * scope. Vue resolves against the rendering instance first, as Vapor does
 * for a dynamic component's name. Where Vue doesn't export that setter (its
 * CommonJS build, which a server renders with, where `scope_content` runs
 * the branch in its component's setup) or there's no owner, it's a plain
 * `resolveDirective`.
 *
 * @param {ComponentInternalInstance | null} owner
 * @param {string} name
 * @returns {Directive | undefined}
 */
export function owner_directive(owner, name) {
	const set = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue))
		.setCurrentRenderingInstance;
	if (!owner || !set) return resolveDirective(name);
	const previous = set(owner);
	try {
		return resolveDirective(name);
	} finally {
		set(previous);
	}
}
