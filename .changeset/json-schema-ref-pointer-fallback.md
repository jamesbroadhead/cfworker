---
'@cfworker/json-schema': patch
---

Resolve `$ref` JSON pointers that target locations inside non-applicator or unknown keywords (such as `enum`, `const`, or `examples`) by walking the schema resource when not already registered by `dereference()`.
