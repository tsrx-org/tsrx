---
'@tsrx/core': minor
---

Read a declaration's name with escapes in it, and comments before its colon, as CSS does.

- A custom property whose value is a `{}` block was TSRX3013 when its name had an escape in it (`\--x: {a}`, `\2d \2d x: {a}`, or `--x\61 b: {a}`, where the space ends the hex escape and is part of the name `--xab`) or a comment came before its colon (`--x/**/: {a}`). So was a `@property`'s `initial-value` written with an escape (`initial-v\61lue: {a} b`).
- An empty value was TSRX3013 for a custom property with an escaped name (`\--x: ;`) and for a `@function`'s `result` (`result: ;`, `result/**/: ;`), which browsers accept.

Each now compiles to the CSS as written.

A custom property name written with an escape, or followed by a comment, then a colon and a block (`\--x:hover { color: red }`, `--x/**/:hover { … }`) is now read as a custom property, as browsers read it, not as a nested rule with a scoped selector.

These are now TSRX3013, as their plain spellings already were:

- a declaration whose name holds an escaped `:` or whitespace and whose value is empty, such as `\63 olor: ;` (an empty `color`) or `a\:b: ;` ("CSS Declaration cannot be empty"). The name was cut at the escape and the rest read as its value;
- a custom property with an escaped name whose value leaves a `(` or `[` open (`\--x: var(--a; color: red }`, "Unexpected end of input");
- an escaped `initial-value` whose value leaves a bracket open or has a string that runs to the end of its line.

Browsers drop such a declaration (a `@property` whose `initial-value` holds such a string is registered without an initial value), and an open bracket takes everything after it with it. Only at the very end of the style sheet may browsers keep a declaration that leaves a bracket open, when what the bracket holds is otherwise valid: `.a { color: red; \--x: ({ }` keeps `--x`, and `initial-v\61lue: [{ }` gives the property the initial value `[{ }`, but `.a { color: red; \--x: var(--a }` loses `--x`.

Migration: remove an empty declaration, and close the bracket or string in a custom property's or `initial-value`'s value (`\--x: var(--a);`).
