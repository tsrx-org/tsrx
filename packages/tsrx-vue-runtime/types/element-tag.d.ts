/**
 * The tag `@tsrx/vue` renders a dynamic tag (`<{tag}>`) with: `tag`, or, for
 * a string naming an HTML or SVG element that Vue would resolve to the
 * component rendering it, the same name in upper case, so the element
 * renders instead of the component rendering itself.
 */
export function element_tag<T>(tag: T): T;
