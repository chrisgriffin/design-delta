# Plan: Remove every copied block of code jscpd finds

New helpers: `figma-raw.mjs` (raw tool responses), `skill-package.mjs` (a
stand-in package for `dock`), `shadow-lengths.mjs`, `token-mapping.mjs`. The
page server's responder goes in `rendered-pages.mjs`, and the two namespaces
that hold no registry in `rule-arrays.mjs`. The copy of `buildFileIndex` in the
styles tests becomes a call to the real one, which is exported now.
