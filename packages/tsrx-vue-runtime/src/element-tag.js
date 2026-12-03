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
 * are all named, so in development a component named after the element it
 * renders (`function Button() @{ … <{tag}> … }` with `tag` `'button'`)
 * rendered itself, without end, or one level deep in slot content or where
 * its own recursion stops, where the server, and a minified build (whose
 * components have no names), render a `<button>`.
 *
 * A string that names an HTML element, and that Vue would resolve to the
 * component rendering it by that component's own name, resolves as it does
 * where the component has no name (a minified build): to the component or
 * the app's registration of it (`components: { section: Section }`), else
 * to the element. For the element it is returned in upper case, which Vue
 * resolves to nothing: `document.createElement` lower-cases the name in an
 * HTML document, so the element is the same, and Vapor matches tag names in
 * either case when it hydrates. When the upper-case name resolves too (a
 * component named `A` or `H1`, whose own name it is, or one that registers
 * `BUTTON`), `tag` is returned as it is. So is anything else: a string that
 * resolves to a component by registration alone (`components: { Section:
 * Tree }`), and one that isn't an HTML element name (`<{'TreeItem'}>` or
 * `<{'tree-item'}>` in `TreeItem`), still render the component. Only where
 * Vapor renders: a server render never resolves a string tag.
 *
 * @param {unknown} tag
 * @returns {unknown} `tag`, its upper case, or a component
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
		/** @type {{ name?: string, displayName?: string, components?: Record<string, unknown> } | ((...args: never[]) => unknown) & { displayName?: string, components?: Record<string, unknown> }} */ (
			/** @type {unknown} */ (instance.type)
		);
	// Vue's own-name check, which it makes before any registration: the name,
	// or the name capitalized (an element name has no `-` to camelize).
	const own = typeof type === 'function' ? type.displayName || type.name : type.name;
	const capitalized = tag.charAt(0).toUpperCase() + tag.slice(1);
	if (own !== tag && own !== capitalized) return tag;
	// What Vue resolves where the component has no name: its own
	// registrations, then the app's.
	/** @param {Record<string, unknown> | null | undefined} registry */
	const registered = (registry) => registry && (registry[tag] || registry[capitalized]);
	const local = /** @type {{ components?: Record<string, unknown> | null }} */ (
		/** @type {unknown} */ (instance)
	).components;
	const registration =
		registered(local || type.components) || registered(instance.appContext.components);
	if (registration) return registration;
	const upper = tag.toUpperCase();
	return typeof resolveDynamicComponent(upper) === 'string' ? upper : tag;
}
