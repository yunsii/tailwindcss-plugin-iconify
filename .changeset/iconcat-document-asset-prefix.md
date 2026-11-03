---
"@iconcat/next": minor
---

Add `documentAssetPrefix` to `createIconcatDocumentHead`: root-relative Iconcat hrefs get the document's `assetPrefix` at render time, so a request-level prefix rewritten in a custom `_document` applies to Iconcat CSS like it does to Next's own CSS. `IconcatPageStylesheets` takes an explicit `assetPrefix` prop for page CSS.
