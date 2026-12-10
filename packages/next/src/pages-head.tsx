import {
  loadIconcatDeferredCSS,
  toIconcatCSSLinks,
} from '@iconcat/adapter-utils/deferred-css'
import Head from 'next/head'
import { useEffect } from 'react'

import type { IconcatCSSManifestFile } from '@iconcat/adapter-utils/manifest'

import { prefixIconcatCSSLinks, renderIconcatCSSLinks } from './css-links'
import { placeIconcatStylesheetsBeforeNextCSS } from './place-stylesheets'

export interface IconcatPageStylesheetsProps {
  /**
   * Prefix root-relative file hrefs (`/...`) with this asset prefix, like
   * `createIconcatDocumentHead(Head, { documentAssetPrefix: true })` does for
   * global CSS. It is not read from `__NEXT_DATA__`: pass the same value on
   * the server and the client (for example computed per request in
   * `getServerSideProps` and passed through props), otherwise the hrefs
   * differ and `next/head` replaces the tags after hydration.
   */
  assetPrefix?: string
  /**
   * Load the paint CSS of split page layers without blocking render. Pair it
   * with `createIconcatDocumentHead(Head, { deferPaint: true })`, whose
   * loader script picks up the paint CSS before hydration.
   */
  deferPaint?: boolean
  /** Page CSS files from `getIconcatPageCSSFiles()` in data methods. */
  files: readonly IconcatCSSManifestFile[]
}

/**
 * Pages Router page CSS rendered with `next/head`. Priority files are
 * preloaded; with `deferPaint`, split files load their layout CSS as a
 * blocking stylesheet and their paint CSS without blocking render. On
 * client-side navigation the paint CSS is loaded after the page mounts.
 *
 * Server rendering puts `next/head` tags before Next's own CSS. On
 * client-side navigation `next/head` appends new tags to the end of
 * `<head>`, so the stylesheets are moved back before Next's CSS: project
 * utilities such as `size-4` must keep winning over icon `width: 1em`.
 */
export function IconcatPageStylesheets({ assetPrefix, deferPaint, files }: IconcatPageStylesheetsProps) {
  const links = prefixIconcatCSSLinks(toIconcatCSSLinks(files, { deferPaint }), assetPrefix)
  const stylesheetHrefs = links.map((link) => link.href).join('\n')
  const deferredHrefs = links
    .filter((link) => link.deferred)
    .map((link) => link.href)
    .join('\n')

  // Runs after the `next/head` update: child effects run first.
  useEffect(() => {
    if (deferredHrefs) {
      loadIconcatDeferredCSS(document, deferredHrefs.split('\n'))
    }
    if (stylesheetHrefs) {
      placeIconcatStylesheetsBeforeNextCSS(document, stylesheetHrefs.split('\n'))
    }
  }, [deferredHrefs, stylesheetHrefs])

  if (!links.length) {
    return null
  }

  return (
    <Head>
      {links.filter((link) => link.priority).map((link) => (
        <link as='style' href={link.href} key={`iconcat-preload:${link.href}`} rel='preload' />
      ))}
      {renderIconcatCSSLinks(links)}
    </Head>
  )
}
