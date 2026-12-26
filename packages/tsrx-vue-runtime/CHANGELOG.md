# @tsrx/vue-runtime

## 0.3.8

### Patch Changes

- [#1664](https://github.com/tsrx-org/tsrx/pull/1664)
  [`f9540a7`](https://github.com/tsrx-org/tsrx/commit/f9540a7004dcbeb1982b79302344035d4bbd1291)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Type the rows of a Vue
  `@for` over a list of dictionaries, such as `Record<string, string>[]`, or of a
  type parameter, such as `T[]`. Reading a property of the row was reported as an
  error.

## 0.3.7

### Patch Changes

- Updated dependencies
  [[`18e0d83`](https://github.com/tsrx-org/tsrx/commit/18e0d832ee67be288b953687d4c40374a73fbf9b),
  [`18e0d83`](https://github.com/tsrx-org/tsrx/commit/18e0d832ee67be288b953687d4c40374a73fbf9b)]:
  - @tsrx/runtime@0.2.6

## 0.3.6

### Patch Changes

- [#1615](https://github.com/tsrx-org/tsrx/pull/1615)
  [`eaa81a3`](https://github.com/tsrx-org/tsrx/commit/eaa81a3d989a888fd49fe3658e9af4a2233da913)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `@switch` in an
  element no longer follows what only a cleanup of its last run reads. A
  discriminant can register one, such as a composable that calls
  `onScopeDispose(() => changes.value++)`. When the `@switch` ran again, `changes`
  became something it follows. It then ran again when `changes` changed later, and
  because the cleanup writes it, it could run over and over, until Vue stopped it
  with "Maximum recursive updates exceeded". A ref that the discriminant itself
  reads is still followed, also by `count.value++`.

## 0.3.5

### Patch Changes

- [#1610](https://github.com/tsrx-org/tsrx/pull/1610)
  [`dec99c0`](https://github.com/tsrx-org/tsrx/commit/dec99c015ef740c5dae56b211452a3e5719c78ef)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - Two fixes for later
  release candidates of Vue 3.6.

  - With Vue 3.6.0-rc.15 and later, an error that a component in the old body of a
    `@try` with `@pending` throws late no longer replaces the new body after a
    reset, or the error that the `@catch` shows
    ([#1421](https://github.com/tsrx-org/tsrx/issues/1421)). Examples are a loader
    that rejects, and an async event handler or a watcher of that component. As
    with earlier versions of Vue, such an error is dropped. Vue no longer calls
    the error hooks of a component that is gone, and one of those did this. What
    the body's own code throws late still shows in the `@catch`, as before.
  - An `@if` branch or `@switch` case whose statements call `useInstanceInfo`,
    which replaced `useInstanceOption` in Vue 3.6.0-rc.17, or
    `resolveOwnerComponent` runs them in its component, as with Vue's other calls
    that read the component they run in. The compiler goes by the name, so this
    includes a function of your own with one of these names, with any version of
    Vue: the statements of a branch that calls it run again when what they read
    changes.

- [#1612](https://github.com/tsrx-org/tsrx/pull/1612)
  [`f2b1075`](https://github.com/tsrx-org/tsrx/commit/f2b1075649485da2a2eb74f580efbb96fc1aebe7)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `@try` no longer
  follows what a cleanup of the content it removes reads, as with `v-if`.

  - With `onScopeDispose(() => open.value--)` in a component in the `@catch`, a
    reset set up the new body twice. With it in a component in the body, the
    `@catch` was set up twice.
  - With it in both, a body that failed set up the `@catch` again and again. In
    development Vue stopped that with "Maximum recursive updates exceeded", and
    `reset` did nothing afterwards. A production build has no such limit.
  - A cleanup that only read a ref made what the `@try` shows render again when
    that ref changed later.

## 0.3.4

### Patch Changes

- [#1590](https://github.com/tsrx-org/tsrx/pull/1590)
  [`fe7719a`](https://github.com/tsrx-org/tsrx/commit/fe7719a3ce354c84ec7b48ce21bd3bd24fb7f111)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On Vue, when a `@try`
  body's own inline code throws while an enclosing `Suspense` is still pending,
  and no `@try` further out takes the error (it goes to `app.config.errorHandler`,
  or an `onErrorCaptured` hook stops it), the `@try` now also shows its `@catch`
  once the `Suspense` stops waiting, if it is still there, still shows its body,
  hasn't taken another error, no `KeepAlive` has put it away, and no leave
  transition is running on the page around it. Before, its body kept its last
  output. The error itself goes on exactly as before: the hooks and the app
  handler see it as it comes, an error nothing handles is thrown or logged as
  before, and a `@try` further out that took it still takes it. If the `@try`
  throws as it renders, that render shows its `@catch` at once, unless another
  error reached that render first, it was reset during that render, or a
  `KeepAlive` has put it away.

- [#1602](https://github.com/tsrx-org/tsrx/pull/1602)
  [`341f68a`](https://github.com/tsrx-org/tsrx/commit/341f68a0663d13ee67c22782059714d1dbbcdb2c)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, what
  the setup statements of an `@if` branch or a `@switch` case provide with
  `provide()` now reaches only the branch's output on the server too, as on the
  client. On the client those statements run as the setup of the branch's own
  `TsrxScope`. The server runs them in the setup of the component that renders the
  branch, so what they provided reached that component's other children too
  (siblings before and after the branch, other branches) and replaced what the
  component itself provided for them; hydration then replaced the server's text
  with the client's.

- [#1601](https://github.com/tsrx-org/tsrx/pull/1601)
  [`2971177`](https://github.com/tsrx-org/tsrx/commit/297117740f561fc1e8800a35075c426696aaaa2d)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `<select v-model>` again follows an option whose value changes when the option
  renders in an `@if` branch that goes through `TsrxScope` (a branch with setup
  statements, since [#1547](https://github.com/tsrx-org/tsrx/issues/1547)) or
  `TsrxFragmentScope` (a branch of several nodes beside an expression child, since
  [#1596](https://github.com/tsrx-org/tsrx/issues/1596)). Vapor applies a select's
  model again after the effects of the instance it registered on run, and the
  option's effects belonged to the scope, so the selection stayed where it was:
  `value ""` and `selectedIndex -1` after an option took the selected value, or
  the old option still selected after it lost it. While a scope renders an
  `<option>` or `<optgroup>`, its effects now also apply its parent's select
  models, client-only and after hydration. A scope that renders an option applies
  its parent's select models after each of its updates, as its component's own
  updates do, so a choice the model doesn't hold (between two options of one
  value, or in a select bound with `value` and no `v-model`) resets then, as it
  did before [#1547](https://github.com/tsrx-org/tsrx/issues/1547). A select in
  the branch still registers with the scope, and a scope that renders no option
  applies none of its parent's. Options in `@for` rows aren't covered yet.

## 0.3.3

### Patch Changes

- [#1598](https://github.com/tsrx-org/tsrx/pull/1598)
  [`fa6e496`](https://github.com/tsrx-org/tsrx/commit/fa6e496dab93ede54c58c8bd603122dabb69527d)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  dynamic tag (`<{tag}>`) whose value is a string naming an HTML element now
  renders on the client what the server and a production build render, when the
  component rendering it is named after that element. vue-jsx-vapor resolves a
  string tag against the component that renders it, by that component's own name
  first, so in development `function Button() @{ <{tag}> }` with `tag` `'button'`
  (or `Section` with `<{'section'}>`, or a component that renders such a tag in
  its slot content) rendered the component instead: without end, or one nested
  level for slot content and for a component whose own recursion stops. A minified
  build has no component names, so there the string already rendered the element.
  A `ref` on the tag now receives the element in development too.

  The compiler wraps a dynamic tag's value in `element_tag` from the new
  `@tsrx/vue-runtime/element-tag` module (also `@tsrx/vue/element-tag`). When the
  string matches the rendering component's own name, it resolves as Vue does for a
  component without a name: a component registered under that name (the
  component's own `components`, then the app's) renders that registration;
  otherwise the string comes back in upper case, which Vue doesn't resolve and an
  HTML document treats as the same element. Everything else is unchanged: a
  component value, a string that resolves to a component by registration alone, a
  string that isn't an HTML element name (`'tree-item'` in `TreeItem`, SVG names),
  and the server markup.

  Not fixed: a component whose own name is the upper-case name too (`A` with
  `'a'`, `H1` with `'h1'`), and a custom-element wrapper named after its element
  (`MyWidget` rendering `<{'my-widget'}>`), still render themselves in
  development, as before.

  `@tsrx/core`: a platform `dynamicFactory` with `renderBlock: true` can now also
  take `name`, `source` and `local`; the alias is then
  `const TsrxDynamic_N = <local>(expr);`.

- [#1595](https://github.com/tsrx-org/tsrx/pull/1595)
  [`53af001`](https://github.com/tsrx-org/tsrx/commit/53af001415b99dda8aa88561932ed721b72912ea)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, an
  `@if` or `@switch` branch that renders through `TsrxScope` (a branch with setup
  statements) now applies a custom directive its component registered itself, such
  as `v-paint` with `Object.assign(App, { directives: { paint } })`. vue-jsx-vapor
  resolves a directive against the instance current where the JSX holding it
  starts, which in such a branch was the scope: it warned
  `Failed to resolve directive: paint` and the directive did nothing, on the
  client and as the branch hydrated.

  The compiler now keeps the instance current where the JSX around the branch
  starts (`scope_owner`, new in `@tsrx/vue-runtime/scope`), and the branch
  resolves the directive with it where and when the JSX that uses it renders
  (`owner_directive`), as the binding vue-jsx-vapor applies in place of resolving
  it (`vPaint`). So the branch resolves it as the same JSX does without the scope:
  in inline slot content, the author's directive rather than the slot component's;
  in a render prop, the calling component's; and also inside a `@try` body or a
  loop's row.

  A directive keeps resolving in the branch, as before, when the module already
  has a binding of that name (`vPaint`), when another directive name in the branch
  maps to the same binding (`v-foo-bar` beside `v-fooBar`), when vue-jsx-vapor
  applies the name itself (`v-PAINT`, a capital second letter), or when the
  binding would reach JSX that renders apart: a component or helper declared in
  the branch, a render prop another component calls, a class member, a parameter's
  default, or JSX in an expression in a component's children
  (`<Caller>{<b v-paint />}</Caller>`), which renders in that component's slot.

- [#1594](https://github.com/tsrx-org/tsrx/pull/1594)
  [`2af2abf`](https://github.com/tsrx-org/tsrx/commit/2af2abf4fe279c874ac5c361f9f7e8682502c93f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target,
  `TsrxScope`, `TsrxFragmentScope` and `scope_content` now live in a module of
  their own, `@tsrx/vue-runtime/scope` (re-exported as `@tsrx/vue/scope`), and
  compiled output imports them from there. In the boundary runtime, which reads
  Vue's whole namespace, they pulled that runtime and all of Vue into every app
  with an `@if` or `@switch` branch that has setup statements, or an `@if` branch
  that is a dynamic tag beside an expression child. Such an app with no `@try` now
  builds about 52 KB gzip smaller (a minimal one goes from 103.6 KB to 52 KB). An
  app with a `@try` and no such branch now leaves the scopes out.

  `@tsrx/vue/error-boundary` and `@tsrx/vue-runtime/error-boundary` still export
  all three. With `runtimeImports: 'direct'`, compiled output now needs a
  `@tsrx/vue-runtime` that has the `scope` subpath, this release or later, so a
  library that compiles in that mode should raise its `@tsrx/vue-runtime` lower
  bound to this release.

## 0.3.2

### Patch Changes

- [#1589](https://github.com/tsrx-org/tsrx/pull/1589)
  [`3269f5d`](https://github.com/tsrx-org/tsrx/commit/3269f5dade22e841dc7fd00394627ca85abebed6)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, an
  element's `@if` branch that is a dynamic tag (`<{tag}>`) now renders through a
  new `TsrxFragmentScope` from `@tsrx/vue-runtime` when it sits in an element with
  no element child, beside an expression child such as `{user.name}` (directly, or
  past authored ternaries). In such an element, vue-jsx-vapor renders the `@if`
  and that expression in one effect.

  When each branch of that `@if` is one element, a component, or such a dynamic
  tag, the `@if` now renders as `v-if` / `v-else-if` / `v-else` elements. The
  dynamic tag branch then stays mounted while its condition holds, where it used
  to render again, components and all, whenever what the condition read changed,
  and it still follows the tag. Server-rendered markup with an element tag now
  hydrates; it used to report `No current hydration node was found` and stop
  updating. The server markup is the same, except that such an `@else if` chain no
  longer wraps its later branches in fragment markers.

  Not fixed:
  - An `@if` whose other branch is text or several nodes stays a choice in that
    effect. Its dynamic tag branch still renders again and doesn't hydrate, as
    before.
  - A component-valued tag in such an element still doesn't hydrate, as on main.

  These keep the previous lowering:
  - a branch in an element that has an element child (an element, a fragment, a
    `@switch`, or an `@if` that renders as `v-if` elements), where the `@if` is
    already a `createIf` of its own;
  - a branch with no plain expression child in its run of expression children;
  - a branch holding a `<slot>`, a `ref` that may be a string, or a custom
    directive;
  - a branch outside a host element.

## 0.3.1

### Patch Changes

- [#1573](https://github.com/tsrx-org/tsrx/pull/1573)
  [`53bbb35`](https://github.com/tsrx-org/tsrx/commit/53bbb353cd7766dd816ed7232f6543c570f42820)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` body that throws as it renders, or whose component throws as it is set
  up, now goes with its effects when the `@catch` replaces it, in the flush after
  that render. What the body set up before the throw kept running beside the
  `@catch`: a `@switch` in it went on evaluating and mounting components into
  detached DOM as its discriminant changed, a watcher in one of its components
  kept firing, content it teleported stayed in the `Teleport` target and kept
  updating, and a later throw from them went to the app's error handler or
  replaced the error the `@catch` shows. Its components unmount after their
  `onMounted` has run, as before: the body stops only once each async-setup
  component it mounted has settled and mounted, under a `Suspense` that has
  already resolved or under a `@pending` of the body that still waits. What their
  unmount or deactivate hooks throw goes on to the next `@try` out, or the app's
  handler, as for other content a `@catch` replaces; when one render drops a body
  and another body inside it, what stopping the inner one throws goes on past the
  outer `@catch` too. Inside a pending `Suspense` the body still runs until the
  boundary renders again or unmounts, as before: an async component in it that the
  `Suspense` waits for has to settle first. A Vue `Suspense` that a VDOM component
  in the body renders with `h(Suspense)` is removed the way Vue removes any
  `Suspense` still pending, as an `@if` would remove it: a Vapor async-setup
  component in it can then run `onUnmounted` without `onMounted`.

- [#1583](https://github.com/tsrx-org/tsrx/pull/1583)
  [`f449b3b`](https://github.com/tsrx-org/tsrx/commit/f449b3b48b69b81eda79159e044417c4913c6b11)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` body that is a fragment (`<><A /><B /></>`) now hydrates. The server
  renders the fragment between `<!--[-->` and `<!--]-->`, and Vapor hydrates that
  range only for a component marked `__multiRoot`, as Vue's SFC compiler marks a
  template with several roots; the boundary wasn't, so hydrating threw
  (`Cannot read properties of null (reading 'nodeType')`), or for a fragment of
  elements reported a mismatch and rendered them again, and the body stopped
  updating. Such a boundary now renders through `TsrxFragmentErrorBoundary`, a new
  export of `@tsrx/vue/error-boundary` that is the same boundary marked
  `__multiRoot`; when the body throws on the server, it renders its `@catch`
  between markers of its own too. So a component whose whole output is such a
  `@try` no longer gives its fallthrough attributes (`class`, `id`, …) to a
  `@catch` the server renders; the client never gave them to the `@catch` or the
  body. A body that is a component whose own output is a fragment still doesn't
  hydrate: vue-jsx-vapor doesn't mark that component.

- [#1582](https://github.com/tsrx-org/tsrx/pull/1582)
  [`ec79255`](https://github.com/tsrx-org/tsrx/commit/ec7925567ddc3dc189597edbfb0707a94b5de9d9)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` that is an `@if` branch now hydrates, directly
  (`@if (open) { @try {…} @catch … }`) or as the whole output of the branch's
  component, also inside a `VaporKeepAlive` or `VaporTransition`. The boundary
  gives its hydrated body a fragment whose anchor it places as it mounts; until
  then that anchor was out of the document, and Vue, which reads a fragment's
  anchor as the end of its block, threw
  (`Cannot read properties of null (reading 'insertBefore')`) hydrating the `@if`
  around the branch, and the branch never switched afterwards. The fragment now
  has no anchor until the boundary places it, so Vue finds the end of the branch
  from the server's nodes.

## 0.3.0

### Minor Changes

- [#1574](https://github.com/tsrx-org/tsrx/pull/1574)
  [`ce054fe`](https://github.com/tsrx-org/tsrx/commit/ce054feadcd9e9e2f562c7d220bdeb1fcf4cd63b)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  component that is a `@try` or `@catch` body's whole output now updates its props
  in place, as it does anywhere else. The boundary read that component's props as
  it rendered, so any change of a prop rendered the body again: the component
  mounted again, its setup ran again and its state (its `ref`s, its children's
  state) started over. Now a prop change alone keeps the component and its state,
  on a client-only mount and after hydration, as a component inside an element in
  the body already did. A body whose own statements read the changing value still
  renders again as a whole. An error a `@try` body's component throws as it
  renders still shows the `@catch`. A prop's expression that throws is now handled
  as a throw from the body's other expressions is.

  Migration: the component's setup no longer runs again when only a prop changes,
  in a `@try` body or a `@catch` body. So a value its setup works out from a prop
  (`const label = props.name + '!'`) keeps the value it had when the component
  mounted, as it would anywhere else: read the prop where the component renders,
  or in a `computed`. And a component whose setup throws because of a prop's value
  no longer reaches the `@catch` when that prop changes later; it still does when
  the value is already there as it first renders. Throw where the prop is read as
  the component renders, or in a `computed` it renders, instead:

  ```tsrx
  // Before: the setup throws. It reached the @catch on a later change only
  // because the component mounted again; now its setup runs once.
  function Card(props: { failed: boolean }) @{
    if (props.failed) throw new Error('failed');
    <p>{'ok'}</p>
  }

  // After: `okOrThrow` runs each time the component renders `failed`.
  function okOrThrow(failed: boolean): string {
    if (failed) throw new Error('failed');
    return 'ok';
  }
  function Card(props: { failed: boolean }) @{
    <p>{okOrThrow(props.failed)}</p>
  }
  ```

### Patch Changes

- [#1569](https://github.com/tsrx-org/tsrx/pull/1569)
  [`ee1b914`](https://github.com/tsrx-org/tsrx/commit/ee1b914d770846f3e6f515129a67244926e112ea)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  component that is a `@try` body's whole output
  (`@try { <Card n={n.value} /> } @catch …`) can now be replaced after hydration.
  The boundary couldn't put anything it rendered in its place: when the component
  threw on an update, or after a `reset`, the server's nodes stayed, with no error
  or warning, and the page stopped following the boundary. It now shows the
  `@catch` and renders the body again as it does on a client-only mount.

- [#1577](https://github.com/tsrx-org/tsrx/pull/1577)
  [`a0d96ad`](https://github.com/tsrx-org/tsrx/commit/a0d96ad6b4259707e675560a5804794451cb7e4f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  hydrated `@try` body that is a component (or another block without an anchor of
  its own) is now placed right after the page hydrates, not at the boundary's
  first swap. So it still shows the `@catch`, and renders again, after the nodes
  the server rendered have moved or changed: a `VaporKeepAlive` that put the
  boundary's host away and brought it back, or a VDOM component whose own child
  changed its root element. A page hydrated into a container that isn't in the
  document swaps there too.

## 0.2.8

### Patch Changes

- [#1564](https://github.com/tsrx-org/tsrx/pull/1564)
  [`31eea6d`](https://github.com/tsrx-org/tsrx/commit/31eea6de20ac9c0acf9dd96534740ae4903d2704)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  host element's child `@switch` in a `@try` body that has a `@catch`, in a
  `@catch` body without `@pending`, in a `@pending` body, and in the JSX that an
  object-form component's `setup` returns
  (`defineVaporComponent({ setup() { return <p>@switch …</p>; } })`, also
  `['setup']`; one behind a TypeScript cast, a spread or a getter isn't seen) now
  renders as `v-if` / `v-else-if` elements with a `computed` that picks the case,
  as one in a component function has since 0.5.0. The shared lowering put the
  `switch` in an expression child, which vue-jsx-vapor renders with `setNodes`,
  which doesn't hydrate: hydrating a `@try` or `@catch` body's case, or an object
  `setup`'s, threw `Cannot read properties of null (reading 'nodeType')` or
  `No current hydration node was found`, and the page stopped updating. And in
  each of these places the case rendered again, components and all, whenever what
  the `switch` read changed, even when it picked the same case. Now those cases
  hydrate, the case stays mounted while it stays picked, and a throw in the
  `switch` still goes to the `@catch` around it.

  As in a component function, the `switch` now runs where an `@if` in the same
  place evaluates its condition: after the attribute expressions of the elements
  before it, rather than before them. That only shows if one of those expressions
  has a side effect the `switch` reads.

  What doesn't change: a `@try` body beside `@pending` with no `@catch` renders as
  `Suspense`'s slot and keeps the shared lowering; a `@catch` body beside
  `@pending` is a component of its own and was already lowered; and nothing with
  `@pending` hydrates yet ([#1442](https://github.com/tsrx-org/tsrx/issues/1442)'s
  remainder), so there only the client's re-mount is fixed. When the `switch`
  throws as the server renders, hydrating that page still reports a mismatch, as
  before. A `@switch` that is a body's whole output, rather than an element's
  child, keeps the shared lowering, as one that is a component's whole output does
  ([#1400](https://github.com/tsrx-org/tsrx/issues/1400)); so does one in a render
  function that `setup` returns.

  The `computed` is declared in the body, after its statements, and lives as long
  as one render of the body. A `@try` body, and a `@catch` body without
  `@pending`, renders again after a reset and, as before, when what its statements
  read changes; a `@pending` body and an object `setup` run once each time they
  mount.

  Every lowered `@switch` now runs its `computed` through `instance_computed`, new
  in `@tsrx/vue-runtime` (`@tsrx/vue-runtime/instance-computed`, re-exported as
  `@tsrx/vue/instance-computed`, a module of its own so that an app without `@try`
  doesn't bundle the boundary runtime), which runs the getter as vue-jsx-vapor
  runs an expression child: with the component instance that was current when the
  `computed` was made, and in an effect scope of its own under the one that was
  current then, which stops when the getter runs again, so a watcher the
  discriminant makes lives until the next run, as it did in the shared lowering,
  and a throw from its cleanup goes where a throw in the discriminant goes. When
  something the getter read changes, Vue runs it again as an effect that read it
  checks whether to run, before that effect makes its instance current, so the
  getter ran with no current instance. Since 0.5.0, a `@switch` in a component
  function, a `TsrxScope`'s content or a `VaporFor` row whose discriminant or a
  case test called `inject()`, also through another module's composable such as
  vue-router's `useRoute()`, read `undefined` after the first update and showed
  the wrong case, and one that called `useAttrs()` threw. Now they follow their
  value wherever the `@switch` lowers, and hydrate. With
  `runtimeImports: 'direct'`, the compiled output imports `instance_computed` from
  `@tsrx/vue-runtime/instance-computed`, so the app needs the `@tsrx/vue-runtime`
  released with this `@tsrx/vue`. Where Vue's build doesn't export its instance
  setters (its CommonJS build, which a Node server renders with),
  `instance_computed` is a plain `computed`, as before; a server runs the `switch`
  once. A Vue with the Vapor renderer but without those setters gets a warning in
  development.

- [#1566](https://github.com/tsrx-org/tsrx/pull/1566)
  [`9ff65f1`](https://github.com/tsrx-org/tsrx/commit/9ff65f1deb06c0ab88c90f2e9ddc6ec160291ccf)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, when
  the last run's cleanup and the discriminant of a lowered `@switch` both throw in
  the same run, the discriminant's error is no longer lost. The app's error
  handler gets both, the cleanup's first; a `@catch` around a `@try` body shows
  the `switch`'s, the later one, where it showed the cleanup's. The warning
  `instance_computed` gives when Vue lacks its instance setters is now dropped,
  with its message, from production builds that define `process.env.NODE_ENV`.

## 0.2.7

### Patch Changes

- [#1547](https://github.com/tsrx-org/tsrx/pull/1547)
  [`0c6435a`](https://github.com/tsrx-org/tsrx/commit/0c6435aa7b72adc952819125d2d3c4b09386e1c3)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, an
  `@if` branch or a `@switch` case whose body has setup statements now renders
  through a new `TsrxScope` component from `@tsrx/vue-runtime` when it is in a
  host element or in a `@for` row that renders through `VaporFor`, keyed or not.
  `TsrxScope` runs the statements as its setup: once each time the branch mounts,
  as a component's own setup does. A branch that renders a spread host element,
  whose ref the compiler keeps in such a statement, does too. The shared lowering
  ran the statements in an effect of their own, so these problems are fixed:

  - **State loss** ([#1401](https://github.com/tsrx-org/tsrx/issues/1401),
    [#1402](https://github.com/tsrx-org/tsrx/issues/1402)). Whenever anything the
    statements read changed, such as a `@for` row's item or a `ref` the branch
    reads, the branch rendered again, components and all: inputs lost what was
    typed and counters reset. The branch now stays while its condition does.
  - **A keyed `@for` row that is a `@switch` whose case has setup statements**
    stayed on the case it picked first. It now follows its value.
  - **Hydration.** The server rendered such a branch inside a fragment
    (`<!--[-->…<!--]-->`), and hydrating it threw
    `No current hydration node was found` or
    `Cannot read properties of null (reading 'nodeType')`, reported a mismatch,
    or, for a branch alone in its element, rendered it a second time. The server
    now renders the branch's element as it is, and it hydrates.
  - **A `@switch` nested in an `@if` branch's element, a `@switch` case's element,
    or a branch or case with setup statements** didn't hydrate either
    ([#1403](https://github.com/tsrx-org/tsrx/issues/1403)), and in a keyed `@for`
    row's element it rendered its case again whenever the row's item was replaced.
    Its cases are now `v-if` / `v-else-if` elements, with the `computed` that
    picks the case in the branch's `TsrxScope` or the row's slot.
  - **Hooks.** Lifecycle hooks and watchers in the statements now belong to the
    branch on the client: `onMounted` runs each time it mounts, `onUnmounted` runs
    and a `watch` stops when it goes away, and `onUpdated` follows the branch's
    updates. `inject` reads what the components around it provide, and `provide`
    no longer warns. On the server the statements still run where the branch is
    rendered, in the setup of the component around it, so `provide`,
    `onServerPrefetch` and a `@catch` around them work as before. There, unlike on
    the client, `inject` doesn't see what that component itself provides,
    `provide` reaches the rest of that component, and a throw in the statements
    doesn't reach that component's `onErrorCaptured`. Keep `provide` and `inject`
    of a component's own keys in its own setup statements, or the server and the
    client render different values.

  Migration: when the statements run now depends on where the branch is. In a host
  element or a `VaporFor` row they run once each time the branch mounts. In a
  component's children or slot function, a `<template>` or a fragment, they still
  run again whenever what they read changes. As a component's whole output they
  still run once and the branch keeps its first value
  ([#1400](https://github.com/tsrx-org/tsrx/issues/1400)). Moving a branch from
  one of these places to another changes when its statements run.

  So a value the statements compute in a host element keeps the value it had when
  the branch mounted. Before, it followed what it read, at the cost of rendering
  the branch again. For example, in

  ```tsrx
  <div>
    @if (user.online) {
      const label = user.name + '!';
      <Badge {label} />
    }
  </div>
  ```

  renaming the user no longer changes the label while the branch stays. To follow
  it, compute it where it's read (`<Badge label={user.name + '!'} />`) or in a
  `computed` (`const label = computed(() => user.name + '!');`, then
  `label.value`).

  A branch whose statements call something that reads or acts on their component
  keeps rendering as before, so it gets that component on the server and on the
  client alike: `useSlots`, `useAttrs`, `useModel`, `useTemplateRef`,
  `useCssModule`, `useVaporCssVars`, `useHost`, `useShadowRoot`,
  `useInstanceOption`, `getCurrentInstance`, `resolveComponent`,
  `resolveDynamicComponent`, `resolveDirective`, `onErrorCaptured`, Vue's render
  helpers that resolve a name or a slot, register a template ref or set a scope id
  (`createComponent`, `createSlot`, `setTemplateRefBinding`, `createPlainElement`
  and the like), `setCurrentInstance` and a read of `currentInstance`, and
  vue-jsx-vapor's `h`, `useProps`, `useFullProps` and `defineExpose`. The compiler
  finds these by name, called directly or as a member (`Vue.useAttrs()`,
  `Vue['useAttrs']()`). Reached any other way (an aliased import, a destructured
  or stored function, a function of your own), one gets the scope instead, which
  has no slots, attributes, props or template refs of its own: call it in the
  component's own setup statements and read the result in the branch. A `ref`
  given as a string through a binding or a spread (`ref={name}`,
  `{...{ ref: 'field' }}`) in such a branch registers with the scope, so the
  component's `useTemplateRef` doesn't see it; write the name as a literal
  (`ref="field"`), which keeps the branch in its component, or pass a `ref()`
  object.

  These keep the shared lowering, as before:

  - a branch or case anywhere but in a host element or a `VaporFor` row: in a
    component's children or slot function (the component could be a `KeepAlive`,
    whose `include` and `exclude` match its child component's name, which a scope
    would replace), a `<template>`, a fragment, or as a component's whole output,
    which still keeps its first branch
    ([#1400](https://github.com/tsrx-org/tsrx/issues/1400));
  - a branch whose output after the statements is not one element (a choice, a
    fragment of several nodes, a loop, a nested `@{ }` block), a dynamic tag
    branch, and a branch that awaits or yields;
  - a branch that renders a `<slot>`, has a string literal `ref`, or calls one of
    the functions above;
  - a `@for` body with setup statements of its own, outside a branch, which still
    renders through `map_iterable` and, keyed, still loses state on reorder
    ([#1401](https://github.com/tsrx-org/tsrx/issues/1401)).

## 0.2.6

### Patch Changes

- [#1442](https://github.com/tsrx-org/tsrx/pull/1442)
  [`fea1e90`](https://github.com/tsrx-org/tsrx/commit/fea1e90e93f95cfedf31f0755864cf09b9c3bc4a)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - `TsrxErrorBoundary` and
  `TsrxPendingBody` are marked as Vapor components (`__vapor`) on the client.
  After a page hydrated a `@try` with `createVaporSSRApp`, an app it mounted later
  with `createVaporApp` printed `@try` bodies as text, such as
  `[object HTMLButtonElement]`. vue-jsx-vapor renders a function component through
  one proxy per function, shared by every app, and the app that first makes the
  proxy decides whether it says the component is a Vapor one: a hydrating app,
  which has no `vaporInteropPlugin`, made one that didn't, so the later app, which
  the bundler plugins give that interop, mounted the boundary as a VDOM component.
  Any app without the interop that rendered a boundary first did the same. The
  boundaries' own flag now gives every app the same answer. The flag is set only
  where Vue's Vapor renderer is present, as the boundary already decides between
  its client and server paths: with Vue's Node build, the server renders them as
  functional VDOM components, unflagged, and its markup is unchanged.

- [#1446](https://github.com/tsrx-org/tsrx/pull/1446)
  [`2bf746a`](https://github.com/tsrx-org/tsrx/commit/2bf746a04c40d2a5793036f2079f423e2a4b2a62)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` with `@pending` whose `@catch` parameter pattern throws, such as
  `@catch ({ response: { status } })` for an error without a `response`, runs that
  pattern once and passes its error to the next `@catch` out, or to
  `app.config.errorHandler`, as a `@try` without `@pending` does. When the body
  threw as it rendered, or an async component rejected after the `Suspense` had
  resolved, the boundary inside the `Suspense` ran the pattern, and the boundary
  around the `Suspense`, which renders the same `@catch`, took its error as the
  body's and ran the pattern again before passing it on. A rejection while the
  `Suspense` is pending already ran it once. What the body's own code throws as
  the `@try` goes away, such as a throwing `onBeforeUnmount` the body registered,
  also goes on now, as it does without `@pending`: when the app unmounts, or when
  a `@try` around it shows its `@catch`, before, the boundary around the
  `Suspense` took it and it was lost. After the `@catch` calls `reset`, what the
  replaced body still throws stays in that `@catch`, as before, while the `@try`
  is mounted.

- [#1463](https://github.com/tsrx-org/tsrx/pull/1463)
  [`aa926f2`](https://github.com/tsrx-org/tsrx/commit/aa926f238565970d89b99bf10de717729571941c)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A `@try` now
  server-renders on Vue's bundler build, which a server resolves without the
  `node` condition (an edge or worker runtime, or an SSR bundle). That build has
  the Vapor renderer, so the boundary took its client path on the server: every
  `@try` rendered `<!---->`, and `app.config.errorHandler` got
  `ReferenceError: Node is not defined`. The boundary now detects a server render
  by the SSR context Vue's server renderer provides, as `useSSRContext` does, and
  renders as it does with Vue's Node build. `TsrxErrorBoundary` and
  `TsrxPendingBody` report themselves as Vapor components (`__vapor`) only where
  both Vue's Vapor renderer and a DOM are present when Vue asks, so a server on
  the bundler build doesn't see the flag either; it would make the server renderer
  drop what a component adds to a cloned slot child. A realm that has a DOM and
  also server-renders, such as a jsdom test, still sees the flag.

- [#1465](https://github.com/tsrx-org/tsrx/pull/1465)
  [`34366c2`](https://github.com/tsrx-org/tsrx/commit/34366c2d909c12241eb08459231b8f2b6d356b67)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, an
  error a component throws as it is torn down, such as from `onBeforeUnmount`, now
  goes on from a `@try` that is going away, to the next `@catch` out or to
  `app.config.errorHandler`, as it does without the `@try`. When the app
  unmounted, or a `@try` around showed its `@catch` and removed it, the boundary
  took the error and it was lost, also for a `@try` with `@pending`. An `@if` that
  removes a `@try` hands the error to the `@catch` around it, as it does for a
  component without the `@try`. And a `@try` whose `@catch` just replaced its
  content, with or without `@pending`, no longer shows what that content throws as
  it is torn down in place of the error it was swapped in for: that error goes on
  to the next `@catch` out or to `app.config.errorHandler`. A teardown error that
  comes later, from `onUnmounted` or an async `onBeforeUnmount`, still replaces
  it. A loader that a `@try` with `@pending` reset away still doesn't reach the
  new body.

  An `onScopeDispose` that throws in content a `@try` removes no longer stops the
  `@try` from rendering: before, the old content stayed on screen and the `@try`
  stopped updating, and when it was swapping in its `@catch`, both errors were
  lost. Now the `@try` shows its `@catch`, or its content again after a reset, and
  the error goes on as above; when the content's own update removed the component,
  the `@catch` shows it, as for a component inside an `@if`. In development with
  nothing to take the error, it is logged rather than thrown, so the `@try` still
  renders. Vue's teardown of that component still stops partway, as it does
  without a `@try`: its `onBeforeUnmount` can run again as the `@try` removes it,
  and other parts of the removed content can stay mounted, or on screen, such as
  what a `Suspense` in it held.

## 0.2.5

### Patch Changes

- [#1421](https://github.com/tsrx-org/tsrx/pull/1421)
  [`5724d86`](https://github.com/tsrx-org/tsrx/commit/5724d86747970f313178fb88154c1253e636136b)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` whose body throws while an async component in it is still loading under a
  pending `Suspense` no longer leaves that `Suspense` on its fallback for good.
  Before, the boundary swapped in the `@catch` at once, which unmounted the async
  component the `Suspense` was waiting for: when an async component resolved to
  one that throws in setup, when a component beside a loading async component
  threw, or when one async component rejected while another was still loading. A
  `@try` with `@pending` now shows its `@catch` at once from the boundary around
  the `Suspense`, which replaces the whole `Suspense`, as React's error boundary
  around a `Suspense` does. That includes an error as the body renders again while
  the `Suspense` is pending, which before swapped in the `@catch` inside the
  `Suspense`, unmounting a component it still waited for. A plain `@try` inside an
  authored `Suspense` shows its `@catch` once the async components the `Suspense`
  waits for in its body have settled: one the error came through, one at the top
  of its body (through fragments, but not inside an element), and what those
  render once they resolve; one inside an element beside the component that threw
  is still missed. A waiting `@catch` is dropped if the `@try` resets, shows
  another error or unmounts first, or if a later error waits too, so the latest
  error shows. If the `Suspense` stops waiting for that round, for example by
  going back to the branch it was showing, the `@catch` stops waiting too. A
  `@try` with nothing loading, or in a `Suspense` that has resolved or isn't
  waiting for it, still shows its `@catch` at once.

- [#1423](https://github.com/tsrx-org/tsrx/pull/1423)
  [`62f4625`](https://github.com/tsrx-org/tsrx/commit/62f4625dc32eeed9307909cee158c3ce1808d893)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  `@try` now shows its `@catch` for an error its body's own inline code throws
  after the first render: an expression that throws on an update, such as
  `{props.item.price.amount}` once `price` is gone, or an event handler written in
  the body. Before, Vue passed such an error over the `@try`, because that code
  belongs to the boundary that renders the body, and Vue starts at that instance's
  parent. The error went to `app.config.errorHandler` while the body kept its last
  output, or a `@try` inside another one's body lost it to the outer `@catch`; the
  same code in a child component was caught. Each boundary now puts a hook first
  among its parent's error hooks, and that hook takes the errors the boundary
  itself is the source of while it shows its content.

  An `onErrorCaptured` hook in the component around the `@try` no longer sees the
  body's inline errors, since the `@catch` handles them, as it already didn't see
  a child component's errors in the body. Errors from a sibling of the `@try`,
  from a child component in the body, and from the `@catch`'s inline code while
  the `@catch` shows reach the same places as before.

  Some errors still go on as before: what the `@catch`'s own inline code throws
  while it shows, what the body throws while the `@try` unmounts, and what it
  throws while a `Suspense` around the `@try` is still pending, also in the branch
  a `Suspense` keeps showing while a new one loads, where swapping in the `@catch`
  could unmount a component the `Suspense` waits for. One case changes: a
  `@catch`'s inline async handler that calls `reset()`, and then fails after the
  body has rendered again, now brings that same `@catch` back over the recovered
  body. Before, its error went to the next `@try` out or to
  `app.config.errorHandler` and the body stayed. The `@catch`'s inline code
  belongs to the same boundary as the body, so once the body shows again, the
  boundary can't tell them apart. This matches what an error from a component in
  the `@catch` already did.

## 0.2.4

### Patch Changes

- [#1413](https://github.com/tsrx-org/tsrx/pull/1413)
  [`70f7d64`](https://github.com/tsrx-org/tsrx/commit/70f7d642950483081dbede9fe3a2cbbcb32070bf)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, an
  error from a `@catch` body now goes to the next `@catch` out, or to
  `app.config.errorHandler` when there is none. React and Preact do the same for
  an error a `@catch` throws as it renders; they don't send an event handler's
  error to a boundary at all. Before, `TsrxErrorBoundary` caught it itself and
  rendered the same `@catch` again with it. When the `@catch` threw again as it
  rendered, that looped until Vue stopped with
  `Maximum recursive updates exceeded in component <TsrxErrorBoundary>`, and the
  enclosing `@catch` never showed. It happened when an async component in a `@try`
  with `@pending` rejected or the `@pending` body threw and the `@catch` then
  threw, and when a component the `@catch` rendered threw after the `@catch` had
  rendered, such as a VDOM component, the content of a `Teleport` or `Suspense`,
  or a watcher.

  An error counts as the `@catch`'s when its path reaches the boundary through a
  component created after the `@catch` first rendered. That includes an error a
  component of the `@catch` throws later, from an event handler or a watcher, also
  right after it calls `reset`: before, the `@catch` showed it in place of the
  first error, or looped when it threw as it rendered. An error from the body
  still shows in the `@catch`, also one that comes while or after the `@catch`
  renders. When it comes while the `@catch` first renders inside an outer `@try`,
  it now shows in that `@catch` too, not the outer one. A component created right
  under the boundary after the `@catch` first rendered counts as the `@catch`'s,
  even when body code created it, so its error goes on rather than showing in the
  `@catch`. That happens when the body threw as it first rendered and one of its
  `@if` branches, which go on updating out of sight as before, later renders a
  component, and when a watcher in a detached effect scope renders one while the
  `@catch` renders. A `@try` inside an authored `Suspense` in a `@catch`, whose
  body's inline code throws while that `Suspense` is pending, now sends the error
  to the next `@catch` out, or to `app.config.errorHandler`, and its body keeps
  its last output; before, its own `@catch` showed it. A `@try` with `@pending`
  renders its `@catch` from two boundaries, and the compiler now marks the inner
  one `sharesCatch`, so that the `@catch` runs once and its error goes on from
  both. A `@catch` that doesn't throw, and its `reset`, work as before.

- [#1416](https://github.com/tsrx-org/tsrx/pull/1416)
  [`390af1c`](https://github.com/tsrx-org/tsrx/commit/390af1c3857c60f51da2afe0ca203df039c1a923)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target,
  server rendering a `@try` now renders its body, or its `@catch` when the body
  throws as it renders. Before, `TsrxErrorBoundary` called Vue's Vapor
  `renderEffect`, which Vue's server build doesn't have, so every `@try` with a
  `@catch` rendered as an empty comment and `app.config.errorHandler` got
  `TypeError: vapor.renderEffect is not a function`. On the server the boundary
  now renders as a functional VDOM component. A component in the body that throws
  as the server renders it still goes to `app.config.errorHandler` and leaves a
  comment, as it does without a `@try`.

  A `@try` among an element's or fragment's children now compiles to a child
  component instead of an expression child (`{<__TsrxErrorBoundary … />}`).
  vue-jsx-vapor renders an expression child through a text placeholder, which
  can't hydrate a component: hydrating a `@try` inside an element stopped with
  `No current hydration node was found`, and its body no longer updated. In
  client-only rendering, a `@try` with siblings after it in an element now leaves
  an empty comment (`<!---->`) after its output: the anchor vue-jsx-vapor gives a
  child component that has siblings after it. A hydrated page keeps the server's
  nodes and has none.

  Some shapes still don't hydrate cleanly. With `@pending`, the body hydrates but
  stops updating. A body that is a fragment hydrates with a mismatch warning. When
  the server rendered the `@catch`, the client mismatches and leaves an empty node
  of the body beside it. A `@try` that reaches an element through another
  expression child, such as a `@switch` case, still can't hydrate, like any
  component there.

## 0.2.3

### Patch Changes

- [#1378](https://github.com/tsrx-org/tsrx/pull/1378)
  [`c4e6c8f`](https://github.com/tsrx-org/tsrx/commit/c4e6c8f0c1be4b82de6f86ce501f0b31c1245304)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target, a
  keyed `@for` whose body can skip a row (an `@if` without `@else`) or that has
  `@empty` now keeps each row's state when its rows move
  ([#178](https://github.com/tsrx-org/tsrx/issues/178)). These loops went through
  `map_iterable`, which rendered every row again on each change; they now render
  through `VaporFor` like other keyed loops with a one-element body. A skipped row
  renders an empty fragment. `@empty` and the rows read the source through one
  `computed`, so it is walked once
  ([#863](https://github.com/tsrx-org/tsrx/issues/863)). Such a loop keeps
  `map_iterable` when it has no key, when its body has setup statements, when its
  source, head, key, body or `@empty` awaits or yields, when its head destructures
  an array, has a default or a computed key, or collects the rest of an object
  (`{ id, ...rest }`), and, with `@empty`, when its row is a `@switch`. In a loop
  that moves, the key is read for every item, also one the body skips, so a key
  that only holds for the rows the body renders (`key item.data!.id` with
  `@if (item.data)`) now throws when the loop mounts; and the source is walked to
  the end before the rows render, as in other `VaporFor` loops.

  `VaporFor` now gets its items from `for_items`, a new helper in
  `@tsrx/vue-runtime/iterable`, so it walks the source the way `for...of` does
  ([#1147](https://github.com/tsrx-org/tsrx/issues/1147)): it follows an array's
  own `Symbol.iterator` and reads a `Symbol.iterator` getter once. A reactive
  array (`reactive([])`, or `ref([]).value`) is passed as it is, so `VaporFor`
  still tracks it when it is changed in place. A missing source (`null` or
  `undefined`) still renders no rows, and a keyed loop with `@empty` now renders
  `@empty` for it, where `map_iterable` threw. A number or a plain object, which
  `for...of` can't walk, now throws
  `TypeError: The loop target has to be an Iterable`, as it already did in the
  loops that use `map_iterable`; `VaporFor` rendered the numbers from 1 or the
  object's values.

  A `VaporFor` row that picks between `@if` and `@else` now switches branch when
  its condition changes. The row returned the choice, which Vapor evaluated once;
  it is now a fragment around the choice, which vue-jsx-vapor turns into a
  `createIf`.

  Two limits that every `VaporFor` loop already had now apply to the keyed loops
  that moved to it, as a deliberate trade for keeping their rows. With
  vue-jsx-vapor 3.2.29 they don't render on the server: `VaporFor` calls
  `createFor`, which Vue's server build doesn't have, so server rendering throws
  (a loop with `@empty` still renders it for an empty source). And a plain array,
  such as a `shallowRef`'s value, changed in place and then announced with
  `triggerRef` doesn't update them, since Vapor hands a component prop on only
  when its value changes.

  The `renderForOf` platform hook in `@tsrx/core` gets a fifth argument that
  builds the `@empty` block's render statements.

- [#1379](https://github.com/tsrx-org/tsrx/pull/1379)
  [`0a9f334`](https://github.com/tsrx-org/tsrx/commit/0a9f334696e37f2486cc84536e4ef24afd696665)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On Vue, a throw in a
  `@pending` body now reaches `@catch`
  ([#1310](https://github.com/tsrx-org/tsrx/issues/1310)). The body renders
  through a new `TsrxPendingBody` component in the `Suspense` fallback slot, which
  hands the throw to Vue's error handling. Before, Vapor rendered the fallback
  slot outside that handling, so the throw ended `app.mount()` and neither
  `@catch` nor `app.config.errorHandler` saw it. The same `@try`'s `@catch` shows
  it now, or an enclosing one when the `@try` has none, and it stays when the
  `@try` body's async component resolves. With no `@catch` anywhere, the throw
  goes to `app.config.errorHandler`.

  That includes a `@try` inside an element, a child component or a keyed `@for`
  row under an outer `@try` with `@catch`: its own `@catch` shows its `@pending`
  throw, where the outer `@catch` used to replace everything, the whole list for a
  row. An error that a showing `@pending` body raises after its render, from a
  reactive expression on an update, an event handler or `onMounted`, now shows
  `@catch` too. Before, nothing showed it or reported it, and 3 nodes stayed in
  the DOM after unmount.

  `TsrxErrorBoundary` can now also replace a `Suspense` it renders when an error
  reaches it after the render, which a component in a `@pending` body that throws
  in setup needs: that left the boundary empty before. When it replaces its
  content after the render, it no longer leaves empty text nodes behind: a
  rejected async component in a `@try` body left one after unmount, each reset
  from an empty `@catch` to a `v-if` root left one, and a `@try` whose body is a
  bare keyed `@for` left two after a row threw and the app unmounted. Content that
  has no anchor of its own, such as a `Suspense` or a VDOM component that is the
  whole `@try` body, now has an empty text node after it; `innerHTML` doesn't
  change.

  The `@pending` body still runs only while the `@try` body suspends, as before.
  Its setup code now runs with `TsrxPendingBody` as the current instance, instead
  of the bridge instance Vue makes for the slot; `inject` there reads the same
  providers as before. Type-only output is unchanged.

## 0.2.2

### Patch Changes

- [#1079](https://github.com/tsrx-org/tsrx/pull/1079)
  [`f50dd3e`](https://github.com/tsrx-org/tsrx/commit/f50dd3ed94cc659ff733c82b66e148357d9b1a35)
  Thanks [@cestercian](https://github.com/cestercian)! - Vue `@for` loops that
  have `@empty`, can skip a row, or have statements in their body now go through
  `map_iterable`, so a `Set`, `Map`, generator or any other iterable works instead
  of throwing on `.map` / `.flatMap`. `@empty` reads that source once. A loop body
  that awaits imports `map_iterable_async` from the same module.

## 0.2.1

### Patch Changes

- [#1338](https://github.com/tsrx-org/tsrx/pull/1338)
  [`85567b6`](https://github.com/tsrx-org/tsrx/commit/85567b6852444e49dd900d00f80ce196c29c7f8f)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target,
  merged refs that another merged ref sets on the same element no longer clean
  each other up. With `mergeRefs(mergeRefs(a), mergeRefs(b))`, or a host element
  whose own `ref={mergeRefs(own)}` sits beside a spread that carries another
  merged ref, the second inner ref ran the first one's cleanup as if it replaced
  it, so `a` (or `own`) stayed `null` while the element was mounted. Each ref a
  merged ref holds now gets the element and is cleared once when the outer merged
  ref is unset or replaced, however the merged refs are nested. If a ref throws
  while a merged ref sets the element, the merged refs it already set are cleared
  on Vue's next `null` call or when another merged ref replaces it.

## 0.2.0

### Minor Changes

- [#1296](https://github.com/tsrx-org/tsrx/pull/1296)
  [`00a238c`](https://github.com/tsrx-org/tsrx/commit/00a238cc95013ca90e1fc2bd5fbb47b80c942664)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - The Vue packages now
  need `vue` 3.6 or later, including 3.6.0's prereleases (`>=3.6.0-0`), and
  `vue-jsx-vapor` 3.2.27 or a later stable release (`>=3.2.27`). Until Vue 3.6.0
  is stable, install it as `"vue@^3.6.0-0"`.

  - Vue 3.5 has no Vapor, so a Vue 3.5 project never built. Under npm, the old
    `vue >=3.5` also rejected every Vue 3.6 prerelease, so the documented
    `npm install` failed with ERESOLVE whichever Vue it named.
  - `vue-jsx-vapor` 3.2.27 is the first release that fixes both a dev worker that
    imports a module exporting a function
    ([#186](https://github.com/tsrx-org/tsrx/issues/186)) and the space after an
    element that a `{…}` container renders last
    ([#870](https://github.com/tsrx-org/tsrx/issues/870)).
  - A project on `vue-jsx-vapor` 3.2.26 or earlier now gets an unmet peer warning
    from pnpm, and an install error under pnpm's `strict-peer-dependencies`. That
    is why this is a minor release.

### Patch Changes

- [#1258](https://github.com/tsrx-org/tsrx/pull/1258)
  [`2bc4f1f`](https://github.com/tsrx-org/tsrx/commit/2bc4f1fc5fcb9863c926ab3d01b0407e89bbf639)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - A ref list written on
  an element, `ref={[a, b]}`, now calls every ref in it on React, Preact, Hono and
  Vue, as it already did on Solid. These runtimes take a single ref, so the
  compiler passes the list to `__mergeRefs`: React and Hono share the merged ref
  through `merge_element_refs`'s cache, so an inline list is applied once, and
  Preact gets a new callback per render, as its merged refs already do. A list can
  nest, and a falsy entry such as the `false` of `cond && cb` is left out. Beside
  a spread, Preact and Vue no longer drop the list.

  The public `mergeRefs` now reads a ref list as the refs in it and leaves out a
  value that is not a ref instead of throwing, and its type takes lists and the
  falsy `false`, `0` and `''` of `cond && cb`, so the editor accepts
  `ref={[a, b]}` on every target. `merge_element_refs` merges a lone ref object
  from a list rather than giving it back. The `MULTIPLE_REFS` hint no longer
  limits `ref={[a, b]}` to some targets.

- [#1127](https://github.com/tsrx-org/tsrx/pull/1127)
  [`1310e6a`](https://github.com/tsrx-org/tsrx/commit/1310e6acd55e46e539fca0c63065318cc9bde3bf)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On the Vue target,
  `ref={mergeRefs(a, b)}` now type-checks, and so does the merged ref the compiler
  writes for a host element with a spread and a `ref` in a plain expression
  position, such as a ternary arm. Before, the editor and `tsrx-tsc` reported
  TS2322, because Vue types a `ref` callback as receiving an element, a component
  instance or `null`, and the merged callback accepted only the element.
  `mergeRefs` from `@tsrx/vue/ref` and `@tsrx/vue-runtime/ref` now returns a
  callback that accepts all three.

  A merged ref's cleanups now run on Vue. Vue ignores what a function ref returns
  and calls it with `null` when it unsets the ref, so a callback's returned
  cleanup never ran; the merged ref now runs it (and clears ref objects) on that
  `null` call, or when a re-created merged ref replaces it on the same element,
  which Vue does without calling the old one.

- [#1118](https://github.com/tsrx-org/tsrx/pull/1118)
  [`0246e95`](https://github.com/tsrx-org/tsrx/commit/0246e95f983c2efd83e3e99100d00a5ba24c9233)
  Thanks [@jonkwheeler](https://github.com/jonkwheeler)! - On Vue, `@catch` now
  handles errors under `@pending`. When an async child's loader rejects, the
  `@catch` fallback replaces the `@pending` one instead of `@pending` staying up
  with an unhandled rejection
  ([#1078](https://github.com/tsrx-org/tsrx/issues/1078)), and `reset()` renders
  the body again after it threw while setting up
  ([#937](https://github.com/tsrx-org/tsrx/issues/937)); it did nothing before.

  The boundary also catches errors from child components when the app sets
  `app.config.errorHandler`, and in production builds, including a `@try` inside
  element children, which now compiles to a boundary component like every other
  `@try`. It used to rely on Vue re-throwing unhandled errors, which Vue does only
  in development and only when no `errorHandler` is set. As with Vue's
  `errorCaptured`, an error that `@catch` handles no longer reaches
  `app.config.errorHandler`.

  An error now goes to the boundary around the component it came from, even when
  another boundary is rendering at the time; `reset()` also recovers after a
  thrown `null`; and the boundary's `fallback` and `content` props no longer
  appear as attributes on the element it renders.

- Updated dependencies
  [[`2bc4f1f`](https://github.com/tsrx-org/tsrx/commit/2bc4f1fc5fcb9863c926ab3d01b0407e89bbf639),
  [`bf6d334`](https://github.com/tsrx-org/tsrx/commit/bf6d3349a59f8ec1769d5a2f789801af7cd74ff7),
  [`2b465b4`](https://github.com/tsrx-org/tsrx/commit/2b465b432b515c07047e3eadeb66ff34df95de2d),
  [`ced2603`](https://github.com/tsrx-org/tsrx/commit/ced260375637359686e521cce628be3057d455df),
  [`9ff7b5d`](https://github.com/tsrx-org/tsrx/commit/9ff7b5d5f80e7697896d91d5674ccccb389a890d),
  [`6b207b6`](https://github.com/tsrx-org/tsrx/commit/6b207b65e8a339d5fe301c60e72db271ffb9a572),
  [`2473538`](https://github.com/tsrx-org/tsrx/commit/247353854e918f119dafe88f6474a2738cb82ed8),
  [`0ca1023`](https://github.com/tsrx-org/tsrx/commit/0ca10232569e9beaad7d1d0d53d209e6520385fa),
  [`153b526`](https://github.com/tsrx-org/tsrx/commit/153b5267ad6445abdb81f85d5ad32409d6101d7e),
  [`384972f`](https://github.com/tsrx-org/tsrx/commit/384972fcdd5eaeb09b92a852bb3d9ee186689286),
  [`0ee439a`](https://github.com/tsrx-org/tsrx/commit/0ee439a5d94e071ecae594229f61e9b5ee022296),
  [`56dd6f5`](https://github.com/tsrx-org/tsrx/commit/56dd6f573f9c7c822db9d33313317bed16f7fa45)]:
  - @tsrx/runtime@0.2.5

## 0.1.13

### Patch Changes

- [#988](https://github.com/tsrx-org/tsrx/pull/988)
  [`f518cb9`](https://github.com/tsrx-org/tsrx/commit/f518cb91a120e8a368cece21efbc954135f99dfe)
  Thanks [@leonidaz](https://github.com/leonidaz)! - Lower a `@catch` body once
  when the target renders it through a fallback component. For Vue, a `@try` with
  `@pending` and `@catch` no longer hoists a static catch body a second time for
  an inline fallback that is never used; the fallback renders the component
  instead.

  Type `TsrxErrorBoundary` as returning Vue's `Block`, so `<TsrxErrorBoundary>` in
  the type-only output for `@try` / `@catch` is a valid `vue-jsx-vapor` JSX
  element. Under `strict` it reported TS2786 because its declared return type
  included `undefined`.

## 0.1.12

### Patch Changes

- Updated dependencies
  [[`baaad3d`](https://github.com/tsrx-org/tsrx/commit/baaad3db8a5ec9add8c584351c2d2040bdee6f49)]:
  - @tsrx/runtime@0.2.4

## 0.1.11

### Patch Changes

- Updated dependencies
  [[`3d6fa8c`](https://github.com/tsrx-org/tsrx/commit/3d6fa8cadecf5c550231101a899960e53796483f),
  [`af6475e`](https://github.com/tsrx-org/tsrx/commit/af6475e7ec2a430d9ef5675d0cd512457572fb16)]:
  - @tsrx/runtime@0.2.3

## 0.1.10

### Patch Changes

- Updated dependencies
  [[`ca84d73`](https://github.com/tsrx-org/tsrx/commit/ca84d7333621ad809593add9f8202c9a16cc6ce3)]:
  - @tsrx/runtime@0.2.2

## 0.1.9

### Patch Changes

- Updated dependencies
  [[`449338e`](https://github.com/tsrx-org/tsrx/commit/449338e4f17ff0e0d0814a1e8dcb8745c5771589)]:
  - @tsrx/runtime@0.2.1

## 0.1.8

### Patch Changes

- Updated dependencies
  [[`6ac7e34`](https://github.com/tsrx-org/tsrx/commit/6ac7e3422a71f19f7defb5dd7df3e8df5d089bfe),
  [`734023b`](https://github.com/tsrx-org/tsrx/commit/734023bbee936d50c67c85396014ad2373f5c550),
  [`dcc0283`](https://github.com/tsrx-org/tsrx/commit/dcc0283a7470773f8a169c8750344ad147c30c99),
  [`79c1359`](https://github.com/tsrx-org/tsrx/commit/79c1359650d7e74914e818bbf179b6a41d06370c),
  [`c2bdb3d`](https://github.com/tsrx-org/tsrx/commit/c2bdb3dbd94f9db0a0a075bc53072da343d73091)]:
  - @tsrx/runtime@0.2.0

## 0.1.7

### Patch Changes

- Updated dependencies
  [[`6908ee3`](https://github.com/tsrx-org/tsrx/commit/6908ee3496562e3c989f2f360cc8a848c2e5ff50)]:
  - @tsrx/runtime@0.1.7

## 0.1.6

### Patch Changes

- Updated dependencies
  [[`4d8bc9b`](https://github.com/tsrx-org/tsrx/commit/4d8bc9b8ef0b401f4fb0b4186368fdc8895804b2),
  [`8cf6514`](https://github.com/tsrx-org/tsrx/commit/8cf6514f6fecc04e8fb5b9c37c92424f3f8e3532)]:
  - @tsrx/runtime@0.1.6

## 0.1.5

### Patch Changes

- Updated dependencies
  [[`de31ea4`](https://github.com/tsrx-org/tsrx/commit/de31ea41a346e072de42bef3b36716077c681ea8),
  [`e3eaa41`](https://github.com/tsrx-org/tsrx/commit/e3eaa419915db5525829b3a401642c4ffcb16433),
  [`20ff7d5`](https://github.com/tsrx-org/tsrx/commit/20ff7d5ca7c03642e51280690f1e1c875bf75848),
  [`ebab7e0`](https://github.com/tsrx-org/tsrx/commit/ebab7e06fc19b3fe596d6024ea98e75bcd8376a5)]:
  - @tsrx/runtime@0.1.5

## 0.1.4

### Patch Changes

- Updated dependencies
  [[`f16c113`](https://github.com/tsrx-org/tsrx/commit/f16c1138d1ac9969afe39696ebf9b41579bb27c5)]:
  - @tsrx/runtime@0.1.4

## 0.1.3

### Patch Changes

- Updated dependencies
  [[`544ae9a`](https://github.com/tsrx-org/tsrx/commit/544ae9a51f17a39e66cf0eceea862f8b30307047)]:
  - @tsrx/runtime@0.1.3

## 0.1.2

### Patch Changes

- Republish the TSRX runtime packages from the dedicated TSRX repository so their
  npm metadata and provenance identify `tsrx-org/tsrx`.

- Updated dependencies:
  - @tsrx/runtime@0.1.2

## 0.1.1

### Patch Changes

- [#1398](https://github.com/Ripple-TS/ripple/pull/1398)
  [`6d3417e`](https://github.com/Ripple-TS/ripple/commit/6d3417eb3852a9f0085b273f07079a3b12323712)
  Thanks [@aleclarson](https://github.com/aleclarson)! - Split compiler-emitted
  helpers into shared and renderer-specific runtime packages, and add opt-in
  direct runtime imports across supported build integrations.
- Updated dependencies
  [[`2aa2b6f`](https://github.com/Ripple-TS/ripple/commit/2aa2b6f4beff43b61badd1fb7d11433e9e4f52b3),
  [`6d3417e`](https://github.com/Ripple-TS/ripple/commit/6d3417eb3852a9f0085b273f07079a3b12323712)]:
  - @tsrx/runtime@0.1.1
