---
"@iconcat/tailwind": minor
"@iconcat/adapter-utils": minor
"@iconcat/next": minor
---

Add opt-in `splitPaint` artifacts and Pages Router `deferPaint` loading: non-priority icon CSS splits into a blocking layout file and a non-blocking paint file, while the manifest keeps the unsplit file for existing adapters.

Pages Router now renders Iconcat CSS before Next's own CSS (document head and `IconcatPageStylesheets` after client-side navigation), so same-specificity utilities such as `size-4` override icon `width`/`height: 1em` like they did with the old plugin.
