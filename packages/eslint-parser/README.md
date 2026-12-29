# @tsrx/eslint-parser

[![npm version](https://img.shields.io/npm/v/%40tsrx%2Feslint-parser?logo=npm)](https://www.npmjs.com/package/@tsrx/eslint-parser)
[![npm downloads](https://img.shields.io/npm/dm/%40tsrx%2Feslint-parser?logo=npm&label=downloads)](https://www.npmjs.com/package/@tsrx/eslint-parser)

ESLint parser for TSRX files. This parser enables ESLint to understand and lint
`.tsrx` files by default, using the shared TSRX parser from `@tsrx/core`.

## Installation

```bash
pnpm add --save-dev '@tsrx/eslint-parser'
# or
npm install --save-dev '@tsrx/eslint-parser'
# or
yarn add --dev '@tsrx/eslint-parser'
```

## Usage

### Flat Config (ESLint 9+)

```js
// eslint.config.js
import tsrxParser from '@tsrx/eslint-parser';
import tsrxPlugin from '@tsrx/eslint-plugin';

export default [
  {
    files: ['**/*.tsrx'],
    languageOptions: {
      parser: tsrxParser,
    },
    plugins: {
      tsrx: tsrxPlugin,
    },
    rules: {
      ...tsrxPlugin.configs.recommended.rules,
    },
  },
];
```

### Legacy Config (.eslintrc)

```json
{
  "overrides": [
    {
      "files": ["*.tsrx"],
      "parser": "@tsrx/eslint-parser",
      "plugins": ["tsrx"],
      "extends": ["plugin:tsrx/recommended"]
    }
  ]
}
```

## How It Works

This parser uses the shared TSRX parser (`@tsrx/core`) to parse TSRX files into an
ESTree-compatible AST that ESLint can analyze.

The parser:

1. Parses the TSRX source code (`.tsrx`)
2. Normalizes the AST for ESLint traversal, and gives ESLint typescript-eslint's
   visitor keys, so rules visit each node's children in the order they do with
   typescript-eslint's parser or espree
3. Returns the ESTree AST to ESLint
4. Allows ESLint rules to analyze TSRX-specific patterns

### Dynamic Tags

Rules read an element's name as a JSX name. For a dynamic tag, they get one that
mirrors the tag's expression: `<{as}>` is the `JSXIdentifier` `as`, and
`<{ui.Box}>` is the `JSXMemberExpression` `ui.Box`. An expression that no JSX name
can show, such as `<{'div'}>`, `<{icons[name]}>` or `<{getTag()}>`, gets the
synthetic name `tsrx-dynamic-tag`. The name spans the braces, and the element
keeps `isDynamic: true`. The expression container moves to `tagExpression`, where
rules still lint the code and scope analysis reads it, so `no-unused-vars` and
`no-undef` see the variables it uses.

### Component Declarations

Rules read a `component` as the function it compiles to: a `FunctionDeclaration`
with `component: true`, and its `renders` clause as the `returnType`. So the rules
for functions cover it, such as `no-unreachable`, `no-shadow` and
`react-hooks/rules-of-hooks`. Its `params` are one `ComponentParameter` for each
prop, with the prop's name as a string in `name` and the variable or pattern in
`local`, and a `RestElement` for the others. They aren't the object pattern that
the function takes, because the source has no braces where rules such as
`object-curly-spacing` look for them.

The errors for component declarations and `renders` types (`TSRX4004` to
`TSRX4006`, `TSRX4008` and `TSRX4009`), such as a name in lowercase or `this`, are
parse errors. Some other errors that a build reports, such as two parameters for
one variable, are not, in a component as in a function.

### Rule Fixes TSRX Can't Take

Some fixes, most of them from `eslint-plugin-react`, write code that TSRX reads
differently than TSX does. The parser can't prevent them:

- `react/jsx-curly-brace-presence` unwraps a string child into text. TSRX text can
  start a directive (`@if (`, `@for (`, `@switch (`) or a `//` comment, so
  `{'@for (item of items)'}` stops parsing, and `{'// note'}` on its own line
  becomes a comment. Use `tsrx/jsx-curly-brace-presence` from
  [`@tsrx/eslint-plugin`](https://github.com/tsrx-org/tsrx/tree/main/packages/eslint-plugin)
  instead: it has the same options, and keeps those braces. Its `react`
  configuration swaps it in for `.tsrx` files.
- `react/jsx-tag-spacing` with `closingSlash: 'always'` writes `< /p>`, which
  neither TSRX nor TypeScript reads as a closing tag. With
  `afterOpening: 'always'` it writes `< br />`, which TSRX reads as text inside an
  element. Keep both options at `'never'`, their default.
- `react/function-component-definition` with `namedComponents` set to
  `'arrow-function'` or `'function-expression'` rewrites a `component` whose body
  is `{ … }` as one, with the component's parameters. Keep it at its default,
  `'function-declaration'`. `func-style` with `'expression'` reports a `component`
  too, but has no fix.
- `prefer-arrow-functions/prefer-arrow-functions` rewrites a `component` in the
  same way, with either body. Turn it off for files that declare one.

## Supported Syntax

The parser supports TSRX syntax including:

- Native TSRX elements and fragments as JavaScript expressions
- JSX statement containers with `@{ ... }` for setup plus one rendered output
- Template directives like `@if`, `@for`, `@switch`, and `@try`
- `component` declarations and `renders` types
- Function components that return TSRX, TSX, or standard JavaScript values
- All standard JavaScript/TypeScript syntax

## Example

Given a `.tsrx` file:

```tsrx
import { signal } from 'signals';

export function Counter() @{
  const count = signal(0);

  <button onClick={() => count.value++}>
    Increment
    <span>{count.value}</span>
  </button>
}
```

The parser will successfully parse this and allow ESLint rules (like those from
`@tsrx/eslint-plugin`) to check for:

- Missing statement-container markers
- Invalid rendering control flow
- And more

## Known Limitations

Some core ESLint rules miss part of what TSRX syntax does, and the parser can't
change that without misdescribing the source to other rules.
[`@tsrx/eslint-plugin`](https://www.npmjs.com/package/@tsrx/eslint-plugin) has
TSRX versions of these rules. Its `js` configuration, for `js.configs.recommended`
users, uses `tsrx/no-unused-vars` and `tsrx/no-unreachable` for `.tsrx` files, and
on ESLint 10, whose `js.configs.recommended` turns on `no-useless-assignment`,
`tsrx/no-useless-assignment`:

- `no-unused-vars` reports an unused `@for` index, but its "Remove unused
  variable" suggestion deletes only the name, and `index )` doesn't parse.
  `tsrx/no-unused-vars` removes the whole `; index i` clause. For a parameter of a
  `component`, the core suggestion can leave `'aria-label' as ` or `= 'm'`, and
  `ignoreRestSiblings` has no effect. The TSRX rule removes the whole parameter
  and follows the option.
- `no-await-in-loop` doesn't report an `await` in a `@for` key, though the key
  runs once per item. `tsrx/no-await-in-loop` does: use it for `.tsrx` files if
  you turn on `no-await-in-loop`.
- Code path analysis runs the arms of a `@switch` one after another, not as
  alternatives. After an arm that ends in `throw`, `no-unreachable` reports the
  arms and code that follow it. `tsrx/no-unreachable` treats the arms as
  alternatives.
- Code path analysis also runs the blocks of a `@try` one after another: the body,
  `@pending`, then `@catch`. After a body that throws, `no-unreachable` reports
  `@pending`, the `@catch` and the code after the `@try`. After a `@pending` that
  throws, it reports the `@catch` and the code after the `@try`, and after a
  `@catch` that throws, such as one that rethrows, the code after the `@try`.
  `tsrx/no-unreachable` treats `@pending`, the `@catch` and the code after the
  `@try` as reached whenever the `@try` is, unless the body or `@pending` awaits
  or yields and doesn't reach its end.
- For the same reason, `no-useless-assignment` treats a value as overwritten by a
  block of a `@try` though another block, or the code after the `@try`, reads it:
  a value set before the `@try` and assigned in the body but read in `@pending` or
  the `@catch`, or a value assigned in the body and again in the `@catch` before
  the code after the `@try` reads it. `tsrx/no-useless-assignment` lets each block
  start from the start of the `@try` or from the end of any block before it,
  unless the body or `@pending` awaits or yields. It still reports a value read
  only in a block that code path analysis holds unreachable, such as a `@catch`
  after a body that throws, or only in a block that runs again after a later one,
  such as the body after `reset()`.

Other rules built on code paths still treat every `@switch` arm as always running.
For example, `react-hooks/rules-of-hooks` doesn't report a hook called in a
`@case` body. The arms of `@if` get their own code paths.

No TSRX rule covers these:

- In TSRX, a `@catch` renders when the `@try` body throws, and `@pending` shows
  while it suspends, so with the blocks of a `@try` run one after another, these
  reports can be false:
  - `no-unreachable-loop` reports a `@for` that holds a `@try` whose body or
    `@catch` throws, as if the loop could run only once.
  - `react-hooks/rules-of-hooks` reports as conditional a hook after a `@try`
    whose body or `@catch` throws.

  `rules-of-hooks` also misses a hook such as `useState` called in `@catch`,
  though React fails on it. A `try` statement would fix these, but
  `rules-of-hooks` would then report as conditional every hook after the body's
  first call, member access or identifier, except `use()`, which react-hooks 6.1.1
  and 7.1.1 report anywhere in the body as inside a try/catch block.

  On the client, the React, Preact and Hono output renders the body inside the
  `@try`'s boundaries, so a throw in the body's own code reaches the `@catch`.
  React and Preact render `@pending` inside them too, only while the body
  suspends. Hono runs `@pending`'s code in the parent's render, before the body,
  on every render, so a throw there skips the `@try`'s own `@catch`. In the React,
  Preact and Hono output, a body or `@pending` that awaits or yields stays in the
  parent, `@pending` first, so a throw in it leaves the parent without reaching
  the `@catch`. Hono's DOM compiler rejects one that awaits, and Solid and Vue
  reject both.

- `max-params` counts each prop of a `component`, since each is a parameter.
- `indent` doesn't check the lines that a `component`'s parameters start on,
  except for `...rest`. It skips nodes it doesn't know.
- `@typescript-eslint/explicit-function-return-type` and
  `@typescript-eslint/explicit-module-boundary-types` report a `component` without
  a `renders` clause, which has no other return type to write.
- `curly` with `multi` or `multi-or-nest` removes the braces from an `@if`,
  `@else`, `@else if` or `@for` body that holds a single statement, such as
  `@if (n) { throw error; }`. TSRX needs them, so `--fix` leaves a file that
  doesn't parse. Use `all` or `multi-line`, which leave these bodies alone.
- `indent` crashes on a `{name}` shorthand attribute, such as
  `<Child {fetchProject} />`, with
  `Cannot read properties of null (reading 'range')`
  ([#1153](https://github.com/tsrx-org/tsrx/issues/1153)). It looks for the `=`
  between an attribute's name and its value, and a shorthand has none. The parser
  gives the shorthand as a `JSXAttribute` whose value is the expression, which
  `eslint-plugin-react` and `eslint-plugin-jsx-a11y` read, so no shape suits both.
  To keep `indent`, give it `ignoredNodes: ['JSXAttribute[shorthand=true]']`, so
  it doesn't check a shorthand attribute's lines, or turn it off for `.tsrx` files
  and format them with `@tsrx/prettier-plugin`.

## Related Packages

- [@tsrx/eslint-plugin](https://www.npmjs.com/package/@tsrx/eslint-plugin) -
  ESLint rules for TSRX
- [@tsrx/prettier-plugin](https://www.npmjs.com/package/@tsrx/prettier-plugin) -
  Prettier plugin for TSRX

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
