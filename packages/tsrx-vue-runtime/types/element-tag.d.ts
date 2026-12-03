/**
 * The tag `@tsrx/vue` renders a dynamic tag (`<{tag}>`) with: `tag`, or, for
 * a string naming an HTML element that Vue would resolve to the component
 * rendering it by that component's own name, what Vue resolves where the
 * component has no name: a component registered under that name, else the
 * element, named in upper case so the component doesn't render itself. A
 * string may come back as another string or a component.
 */
export function element_tag<T>(tag: T): T extends string ? unknown : T;
