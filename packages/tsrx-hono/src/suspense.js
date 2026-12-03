/** @import { Child } from 'hono/jsx' */
import { Fragment, Suspense as HonoSuspense, jsx } from 'hono/jsx';

const ignore = () => {};

/**
 * Hono's server `Suspense`, which the server compiler renders a `@try … @pending`
 * through. It renders the same HTML.
 *
 * Hono's `Suspense` renders its children before its fallback. When the
 * fallback then fails, such as a `@pending` body that throws, `Suspense`
 * rejects without waiting for the children, so a child that rejects later is
 * an unhandled rejection, which ends a Node.js process. Here a child's
 * rejection is always handled (`Suspense` still reports it when it waits for
 * the children), and once the fallback has failed, a suspended child that
 * settles is not rendered again.
 *
 * @param {{ children?: Child, fallback?: Child }} props
 * @returns {Child}
 */
export function Suspense(props) {
	let fallback_failed = false;
	/** @param {unknown} error */
	const fail = (error) => {
		fallback_failed = true;
		throw error;
	};
	const children = jsx(Fragment, {}, props.children);
	const fallback = jsx(Fragment, {}, props.fallback);

	return jsx(
		HonoSuspense,
		{
			fallback: escaped(() => {
				/** @type {string | Promise<string>} */
				let html;
				try {
					html = fallback.toString();
				} catch (error) {
					return fail(error);
				}
				return html instanceof Promise ? html.catch(fail) : html;
			}),
		},
		escaped(() => {
			if (fallback_failed) return '';
			/** @type {string | Promise<string>} */
			let html;
			try {
				html = children.toString();
			} catch (error) {
				// A child suspended. `Suspense` renders the children again once
				// this promise settles, or rejects with its reason.
				if (error instanceof Promise) {
					throw error.then(ignore, (/** @type {unknown} */ reason) => {
						if (!fallback_failed) throw reason;
					});
				}
				throw error;
			}
			if (html instanceof Promise) html.catch(ignore);
			return html;
		}),
	);
}

// Rendered by Hono's DOM renderer, `Suspense` from `hono/jsx` stands for the
// DOM `Suspense`; keep that.
for (const key of Object.getOwnPropertySymbols(HonoSuspense)) {
	/** @type {any} */ (Suspense)[key] = /** @type {any} */ (HonoSuspense)[key];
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
