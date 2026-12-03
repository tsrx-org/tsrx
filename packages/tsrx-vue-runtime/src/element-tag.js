/** @import { VaporRuntime } from '../types/vapor-runtime' */

import * as Vue from 'vue';
import { resolveDynamicComponent } from 'vue';

// Vue's instance internals are read off the namespace by static member access
// (`Vue.currentInstance`), so a bundler keeps only what this module uses: this
// module is imported by every component with a dynamic tag.

/**
 * The HTML and SVG element names `element_tag` renders as elements, built on
 * first use. Not `svg` or `math`: Vapor picks their namespace from the
 * lower-case name.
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
		// HTML
		(
			'a abbr address area article aside audio b base bdi bdo blockquote body br button canvas caption cite code col colgroup data datalist dd del details dfn dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li link main map mark menu meta meter nav noscript object ol optgroup option output p param picture pre progress q rp rt ruby s samp script search section select slot small source span strong style sub summary sup table tbody td template textarea tfoot th thead time title tr track u ul var video wbr ' +
			// SVG
			'animate animateMotion animateTransform circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feImage feMerge feMergeNode feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence filter foreignObject g image line linearGradient marker mask metadata mpath path pattern polygon polyline radialGradient rect set stop switch symbol text textPath tspan use view'
		).split(' '),
	);
	return element_names.has(name);
}

/**
 * The tag `@tsrx/vue` renders a dynamic tag (`<{tag}>`) with. vue-jsx-vapor
 * renders the tag as a component tag, and on the client resolves a string as
 * Vue resolves `<component :is>`: against the component that is rendering it,
 * by its own name first, then its `components`, then the app's. Its function
 * components are all named, so a component named after the element it renders
 * (`function Button() @{ … <{tag}> … }` with `tag` `'button'`) rendered itself
 * until the stack ran out, where the server renders a `<button>`.
 *
 * A string that names an HTML or SVG element, and that Vue would resolve to
 * the component that is rendering, is returned in upper case, which Vue
 * doesn't resolve: `document.createElement` lower-cases the name in an HTML
 * document, so the element is the same, and Vapor matches tag names in either
 * case when it hydrates. Anything else is returned as it is, so a component a
 * string resolves to by registration (`components: { Button: X }`) still
 * renders, and a string that isn't an element name (`<{'TreeItem'}>` in
 * `TreeItem`, `<{'tree-item'}>`) still renders the component itself. Only
 * where Vapor renders: a server render never resolves a string tag.
 *
 * @template T
 * @param {T} tag
 * @returns {T}
 */
export function element_tag(tag) {
	if (typeof tag !== 'string' || !names_element(tag)) return tag;
	const instance = /** @type {VaporRuntime} */ (/** @type {unknown} */ (Vue)).currentInstance;
	if (
		!instance ||
		!(/** @type {{ vapor?: boolean }} */ (/** @type {unknown} */ (instance)).vapor)
	) {
		return tag;
	}
	if (resolveDynamicComponent(tag) !== instance.type) return tag;
	return /** @type {T} */ (/** @type {unknown} */ (tag.toUpperCase()));
}
