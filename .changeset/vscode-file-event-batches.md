---
'@tsrx/vscode-plugin': patch
---

The VS Code extension now sends file events to the TSRX language server in batches, so a workspace where dev servers or watch builds write files nonstop no longer grows the extension host's memory until VS Code kills the window ([#1084](https://github.com/tsrx-org/tsrx/issues/1084)). vscode-languageclient queues every file event and sends the queue only once none has arrived for 250 ms, with no maximum wait, so a steady stream of events from a directory the extension does not recognize as build output (such as `dist`) was never sent and grew without limit. The extension now holds at most one event per file and passes them on half a second after the first, which gives the client the quiet 250 ms it waits for after each batch. A file created and deleted in between sends nothing, and a file deleted and created again sends one change.
