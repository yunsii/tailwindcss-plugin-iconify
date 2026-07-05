---
title: Next.js App Router
description: Page-aware CSS loading for Iconcat in Next.js App Router applications.
---

# Next.js App Router

Iconcat App Router integration uses page-aware CSS loading. Application code
passes public page paths such as `/dashboard`, not source entries such as
`src/app/dashboard/page.tsx`.

```tsx
import { IconcatAppRouterPageStylesheets } from '@iconcat/next/app-router'

export default function DashboardPage() {
  return (
    <>
      <IconcatAppRouterPageStylesheets page='/dashboard' />
      {/* page content */}
    </>
  )
}
```

## Production Loading

In production, `IconcatAppRouterPageStylesheets` reads
`.iconcat/manifest.json`, resolves the page path through `manifest.pageRoutes`, and
renders React stylesheet links with `precedence="next"`. React renders that as
`data-precedence`, which aligns Iconcat CSS with App Router's managed stylesheet
ordering model.

The helper is fail-fast. If the page path is not present in `manifest.pageRoutes`,
server rendering or `next build` throws instead of silently omitting the icon
stylesheet.

## Page Resolution

The generated manifest keeps source entries as internal artifact keys:

```json
{
  "pageRoutes": {
    "/dashboard": "src/app/dashboard/page.tsx"
  },
  "routes": {
    "src/app/dashboard/page.tsx": [
      "src/app/layout.tsx",
      "src/app/dashboard/page.tsx"
    ]
  }
}
```

Next route groups, parallel slots, and intercepted routes are normalized to public
URLs when generating `pageRoutes`. If a main page and a parallel slot page share
the same URL, Iconcat keeps the main page as the public route alias.

## Development

Development mode does not need page CSS extraction on every client navigation.
The example app keeps Tailwind dynamic icon selectors active in development and
uses Iconcat page-mode extraction for production builds.

See [framework loading](/docs/concepts/framework-loading) for the full App Router loading
model and [catalog extraction flow](/docs/concepts/iconcat-flow) for the end-to-end build
pipeline.
