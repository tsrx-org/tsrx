---
'@tsrx/core': patch
---

Read a declaration's name with escapes in it, and comments before its colon, as CSS does. A custom property whose value is a `{}` block was TSRX3013 when its name had an escape in it (`\--x: {a}`, `\2d \2d x: {a}`, or `--x\61 b: {a}`, where the space ends the hex escape and is part of the name `--xab`) or a comment came before its colon (`--x/**/: {a}`), and so was a `@property`'s `initial-value` written with an escape (`initial-v\61lue: {a} b`). An empty value was TSRX3013 for a custom property with an escaped name (`\--x: ;`) and for a `@function`'s `result` (`result: ;`, `result/**/: ;`), which browsers accept. Each now compiles to the CSS as written. A declaration whose name holds an escaped `:` or whitespace and whose value is empty, such as `\63 olor: ;` (an empty `color`) or `a\:b: ;`, is now TSRX3013 "CSS Declaration cannot be empty", as `color: ;` already was: the name was cut at the escape before, and browsers drop the declaration.
