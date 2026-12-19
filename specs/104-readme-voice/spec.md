# Spec: Rewrite the README shorter and in plain words

Issue: #104.

## Overview

The README is about 2,000 words and reads like internal notes. Someone new
should be able to see what Design Delta does and run it.

## Success criteria

- [ ] The README is under 1,100 words, and every relative link in it resolves.
- [ ] The example contract validates, and the finding shown is what `audit` prints for it.
- [ ] **Runnable:** `test "$(wc -w < README.md)" -lt 1100` exits 0 (exits 1 on develop).
- [ ] `npm run verify` exits 0.
