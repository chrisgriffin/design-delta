# Plan: The gather --tokens block runs each case once

Test-only. Delete the two duplicates in the `gather --tokens` block: the
plain-`gather` vacuous-plan copy and the second unconfigured-provider copy.
The block keeps its first refusal test and its `--tokens` vacuous-plan test.
No source, schema or doc changes; nothing published moves.
