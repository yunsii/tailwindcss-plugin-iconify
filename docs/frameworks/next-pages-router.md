---
title: Next.js Pages Router
description: Global and page-level Iconcat CSS integration for Next.js Pages Router applications.
---

# Next.js Pages Router

Iconcat Pages Router integration splits global shell icon CSS from page-level
icon CSS. Root `_app.*` entries are auto-promoted to the global icon CSS layer,
while individual pages load page CSS from SSG or SSR props.

## Global CSS In `_document`

Wrap `next/document`'s `Head` with `createIconcatDocumentHead`:

```tsx
import { createIconcatDocumentHead } from '@iconcat/next/pages-router'
import Document, { Head, Html, Main, NextScript } from 'next/document'

const IconcatHead = createIconcatDocumentHead(Head)

export default class AppDocument extends Document {
  render() {
    return (
      <Html>
        <IconcatHead />
        <body>
          <Main />
          <NextScript />
        </body>
      </Html>
    )
  }
}
```

The wrapped head keeps Next's original CSS links, preloads priority Iconcat CSS,
and appends stylesheet links for globally loaded Iconcat CSS files.

## Request-Level `assetPrefix`

Manifest hrefs are fixed at extraction time. When the asset prefix is only
known per request (for example a custom `_document` that rewrites
`HtmlContext.assetPrefix` by hostname), let the document head prefix the hrefs
at render time instead:

```tsx
const IconcatHead = createIconcatDocumentHead(Head, {
  deferPaint: true,
  documentAssetPrefix: true,
})
```

With `documentAssetPrefix`, every root-relative Iconcat href (`/...`) gets the
same `assetPrefix` that Next uses for its own CSS links: priority preloads,
stylesheets, and the deferred paint preload, `<noscript>` marker and loaded
stylesheet. Trailing slashes of the prefix are dropped; an empty prefix,
absolute URLs and `//host/...` hrefs are left unchanged.

Constraints:

- Keep `publicPath` a path only, such as `/_next/static/iconcat`. Do not build
  it with `createNextIconcatPublicPath({ assetPrefix })`, or the prefix appears
  twice.
- `IconcatPageStylesheets` cannot read the document context. Pass
  `assetPrefix` to it explicitly, with the same value on the server and the
  client (for example computed per request in `getServerSideProps` and passed
  through props). It does not read `__NEXT_DATA__.assetPrefix`, which can
  differ from a rewritten `HtmlContext.assetPrefix`; mismatched hrefs make
  `next/head` replace the tags after hydration.
- `next build` cleans `.next`. If the CSS is installed into
  `.next/static/iconcat` (so it ships with Next's static assets), run the
  install step after `next build`, not before it as in the default
  `public/iconcat` flow.

## Page CSS In Data Methods

Use public page paths with `getIconcatPageCSSFiles`; source entries are not
accepted.

```ts
import { getIconcatPageCSSFiles } from '@iconcat/next'

export function getStaticProps() {
  return {
    props: {
      iconcatPageCSSFiles: getIconcatPageCSSFiles('/dashboard'),
    },
  }
}
```

The same pattern works in `getServerSideProps`:

```ts
export function getServerSideProps() {
  return {
    props: {
      iconcatPageCSSFiles: getIconcatPageCSSFiles('/settings'),
    },
  }
}
```

If the page path is missing from `manifest.pageRoutes`, Iconcat throws during SSG or
SSR so stale manifests and invalid route declarations do not silently ship
missing icon styles.

See [framework loading](/docs/concepts/framework-loading) for link ordering details and
[catalog extraction flow](/docs/concepts/iconcat-flow) for the page-mode artifact model.
