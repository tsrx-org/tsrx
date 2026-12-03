/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { getCurrentInstance, resolveDynamicComponent } from 'vue';

// Vue's instance internals are read off the namespace by static member access
// (`Vue.currentInstance`), so a bundler keeps only what this module uses: this
// module is imported by every component with a dynamic tag.

/**
 * The HTML element names `element_tag` renders as elements, built on first
 * use. Not SVG or MathML names: in their namespace, an element's name is
 * case-sensitive.
 *
 * @type {Set<string> | undefined}
 */
let element_names;

/**
 * @param {string} name
 * @returns {boolean}
 */
function names_element(name) {
	element_names ??= new Set(
		'a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr'.split(
			' ',
		),
	);
	return element_names.has(name);
}

/**
 * The tag `@tsrx/vue` renders a dynamic tag (`<{tag}>`) with. vue-jsx-vapor
 * renders the tag as a component tag, and on the client resolves a string as
 * Vue resolves `<component :is>`: against the component that is rendering
 * it, by that component's own name first (`'button'` or `'Button'` for
 * `Button`), then its `components`, then the app's. Its function components
 * are all named, so a component named after the element it renders
 * (`function Button() @{ … <{tag}> … }` with `tag` `'button'`) rendered
 * itself until the stack ran out, where the server renders a `<button>`.
 *
 * A string that names an HTML element, and that Vue would resolve to the
 * component rendering it by that component's own name, is returned in upper
 * case, which Vue resolves to nothing: `document.createElement` lower-cases
 * the name in an HTML document, so the element is the same, and Vapor
 * matches tag names in either case when it hydrates. When the upper-case
 * name resolves too (a component named `A` or `H1`, whose own name it is, or
 * one that registers `BUTTON`), `tag` is returned as it is. So is anything
 * else: a string that resolves to a component by registration
 * (`components: { Section: Tree }`), and one that isn't an HTML element name
 * (`<{'TreeItem'}>` or `<{'tree-item'}>` in `TreeItem`), still render the
 * component. Only where Vapor renders: a server render never resolves a
 * string tag.
 *
 * @template T
 * @param {T} tag
 * @returns {T}
 */
export function element_tag(tag) {
	if (typeof tag !== 'string' || !names_element(tag)) return tag;
	const current = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance;
	if (!current || !(/** @type {{ vapor?: boolean }} */ (/** @type {unknown} */ (current)).vapor)) {
		return tag;
	}
	// The instance Vue resolves against: the rendering one first, which
	// `getCurrentInstance()` returns while a Vapor instance is current.
	const instance = getCurrentInstance() ?? current;
	const type =
		/** @type {{ name?: string, displayName?: string } | ((...args: never[]) => unknown) & { displayName?: string }} */ (
			/** @type {unknown} */ (instance.type)
		);
	if (resolveDynamicComponent(tag) !== type) return tag;
	// Vue's own-name check: the name, or the name capitalized (an element
	// name has no `-` to camelize).
	const own = typeof type === 'function' ? type.displayName || type.name : type.name;
	if (own !== tag && own !== tag.charAt(0).toUpperCase() + tag.slice(1)) return tag;
	const upper = tag.toUpperCase();
	return typeof resolveDynamicComponent(upper) === 'string'
		? /** @type {T} */ (/** @type {unknown} */ (upper))
		: tag;
}
