---
'@tsrx/core': patch
---

Read a long run of `declare` that starts no declaration in linear time. Each `declare` there is a statement, the name `declare`, and the reads of the modifiers from each one read the rest of the run again: `{` and 2,000 `declare` before `x; }` took over two seconds to parse, 5,000 fourteen. The reads now remember the words from which they found no declaration, so the run is read once. Thousands of `declare` and `abstract` before a declaration or a name (`{ declare declare … let x; }`) no longer fail with `Not enough stack space to parse input`, where they were read with a call for each word: they report the error that the same code with fewer words reports.
