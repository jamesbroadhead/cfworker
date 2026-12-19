---
'@cfworker/json-schema': patch
---

Do not throw a `TypeError` from the `Validator` constructor when a `$ref` or `$recursiveRef` is not a valid URI reference; keep it as written so validation reports it as an unresolved reference only if reached.
