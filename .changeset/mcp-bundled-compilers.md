---
'@tsrx/mcp': patch
---

Add a `compilers` option to `createTSRXMcpServer` and `handleTSRXMcpNodeRequest`, so a hosted server can bundle its compilers. On mcp.tsrx.dev, `compile-tsrx` and `analyze-tsrx` failed for every target with `Cannot find module '@tsrx/react'`, because a serverless bundler couldn't see which compilers the server would load.
