---
'@cfworker/json-schema': patch
---

Do not throw a `URIError` when validating or dereferencing property keys containing lone surrogates, and ignore `$id` values that are not valid URI references instead of throwing a `TypeError` in `Validator`.
