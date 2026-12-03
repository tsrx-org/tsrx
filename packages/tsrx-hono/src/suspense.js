/** @import { Child } from 'hono/jsx' */
import { Fragment, Suspense as HonoSuspense, isValidElement, jsx } from 'hono/jsx';
import { TsrxTryBody } from './try-body.js';

const ignore = () => {};

/**
 * Hono's server `Suspense`, which the server compiler renders a `@try … @pending`
 * through. It renders the same HTML.
 *
 * Hono's `Suspense` holds a promise for each child that is still rendering,
 * and handles their rejections only once its fallback has rendered and the
 * page reads what it rendered. When its fallback fails, such as a `@pending`
 * body that throws, or when a boundary around it drops what it rendered, a
 * child that rejects later is an unhandled rejection, which ends a Node.js
 * process. Here, for each child that is a JSX node, as the compiler passes,
 * those promises are handled from the start; `Suspense` still sees the
 * rejection when it reads them. So are those of async work a child started
 * before another part of it suspended or threw, which Hono drops. A page
 * rendered with `toString()` alone, which never reads what `Suspense`
 * renders later, no longer reports such a rejection either.
 *
 * @param {{ children?: Child, fallback?: Child }} props
 * @returns {Child}
 */
export function Suspense(props) {
	const children = Array.isArray(props.children) ? props.children : [props.children];
	return jsx(
		HonoSuspense,
		{ fallback: props.fallback },
		...children.map((child) => (renders(child) ? escaped(() => render_handled(child)) : child)),
	);
}

// Rendered by Hono's DOM renderer, `Suspense` from `hono/jsx` stands for the
// DOM `Suspense`, so this one does too. That renderer can't render a fallback
// component that throws (see the DOM compiler), so a `@pending` body renders
// inline there, as in the DOM compiler's output.
for (const key of Object.getOwnPropertySymbols(HonoSuspense)) {
	const value = /** @type {any} */ (HonoSuspense)[key];
	/** @type {any} */ (Suspense)[key] =
		typeof value === 'function'
			? (/** @type {{ fallback?: Child }} */ props) =>
					value({ ...props, fallback: inline_try_body(props.fallback) })
			: value;
}

/**
 * A `TsrxTryBody` fallback's content, in a fragment: the DOM `Suspense`
 * needs a node, and the body can render nothing, such as a lone `@if`.
 *
 * @param {Child | undefined} fallback
 * @returns {Child | undefined}
 */
function inline_try_body(fallback) {
	return isValidElement(fallback) && fallback.tag === TsrxTryBody
		? jsx(Fragment, { children: /** @type {{ render: () => Child }} */ (fallback.props).render() })
		: fallback;
}

/**
 * Whether `child` is a JSX node, which `Suspense` renders through its
 * `toString()` as it is, and whose components can suspend: what the compiler
 * passes. `Suspense` renders anything else itself (an array through its own
 * renderer, which keeps the callbacks of what it holds).
 *
 * @param {unknown} child
 * @returns {boolean}
 */
function renders(child) {
	return isValidElement(child) && /** @type {{ isEscaped?: unknown }} */ (child).isEscaped === true;
}

/**
 * Renders `child` as `Suspense` would, with the promise it returns, or the
 * promises `Suspense` derives from one it throws, handled from the start.
 *
 * @param {unknown} child a JSX node
 * @returns {string | Promise<string>}
 */
function render_handled(child) {
	const node = /** @type {any} */ (child);
	// The buffer the node renders into holds the promises of the async
	// components it started. When a later part of it throws, Hono drops that
	// buffer, so those promises are handled here.
	/** @type {unknown[] | undefined} */
	let buffer;
	const own = Object.prototype.hasOwnProperty.call(node, 'toStringToBuffer');
	const to_buffer = node.toStringToBuffer;
	if (typeof to_buffer === 'function') {
		node.toStringToBuffer = function (/** @type {unknown[]} */ target) {
			buffer = target;
			return to_buffer.call(this, target);
		};
	}
	/** @type {string | Promise<string>} */
	let html;
	try {
		html = node.toString();
	} catch (error) {
		if (buffer) for (const part of buffer) if (part instanceof Promise) part.catch(ignore);
		// A child suspended: `Suspense` renders the children again once this
		// promise settles, through a promise it derives from it.
		if (error instanceof Promise) throw handled_then(error.then());
		throw error;
	} finally {
		if (typeof to_buffer === 'function') {
			if (own) node.toStringToBuffer = to_buffer;
			else delete node.toStringToBuffer;
		}
	}
	if (html instanceof Promise) html.catch(ignore);
	return html;
}

/**
 * `promise`, whose `then` returns promises that are handled from the start.
 *
 * @param {Promise<unknown>} promise
 * @returns {Promise<unknown>}
 */
function handled_then(promise) {
	/** @type {(this: Promise<unknown>, ...args: unknown[]) => Promise<unknown>} */
	const then = function (...args) {
		const next = Promise.prototype.then.apply(this, /** @type {any} */ (args));
		next.catch(ignore);
		return next;
	};
	/** @type {any} */ (promise).then = then;
	return promise;
}

/**
 * A child Hono's server renderer prints through `toString()` as it is, like a
 * JSX node, so `Suspense` holds the promise `render` returns.
 *
 * @param {() => string | Promise<string>} render
 * @returns {any}
 */
function escaped(render) {
	return { isEscaped: true, toString: render };
}
