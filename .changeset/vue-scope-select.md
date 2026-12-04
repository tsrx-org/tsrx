---
'@tsrx/vue-runtime': patch
---

On the Vue target, a `<select v-model>` again follows an option whose value changes when the option renders in an `@if` branch that goes through `TsrxScope` (a branch with setup statements, since #1547) or `TsrxFragmentScope` (a branch of several nodes beside an expression child, since #1596). Vapor applies a select's model again after the effects of the instance it registered on run, and the option's effects belonged to the scope, so the selection stayed where it was: `value ""` and `selectedIndex -1` after an option took the selected value, or the old option still selected after it lost it. A scope's effects now also apply its parent's select models, client-only and after hydration. A select in the branch still registers with the scope, so the component's own updates don't apply it again.
