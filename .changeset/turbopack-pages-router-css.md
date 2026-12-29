---
'@tsrx/turbopack-plugin-react': patch
---

Build `.tsrx` components with a `<style>` block in Next.js projects that only use the Pages Router. `next build` and `next dev` failed with "Global CSS cannot be imported from files other than your Custom <App>". In a project without an `app` folder, the plugin now imports the CSS as a `data:` URL, which Next accepts.

Also fix `runtimeImports: 'direct'` without a platform. Next stopped with "does not have serializable options".
