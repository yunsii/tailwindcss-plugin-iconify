import {
  ICONCAT_DEFERRED_CSS_ATTRIBUTE,
  iconcatDeferredCSSLoaderScript,
} from '@iconcat/adapter-utils/deferred-css'

import type { IconcatCSSLink } from '@iconcat/adapter-utils/deferred-css'
import type { ReactElement } from 'react'

/**
 * Prepend a runtime asset prefix (such as Next's `assetPrefix`) to a
 * root-relative href. Trailing slashes of the prefix are dropped. Absolute
 * and protocol-relative (`//host/...`) hrefs, and empty prefixes, leave the
 * href unchanged.
 */
export function prefixIconcatHref(href: string, prefix?: string) {
  const base = (prefix || '').replace(/\/+$/, '')

  if (!base || !href.startsWith('/') || href.startsWith('//')) {
    return href
  }

  return `${base}${href}`
}

export function prefixIconcatCSSLinks(
  links: readonly IconcatCSSLink[],
  prefix?: string,
): IconcatCSSLink[] {
  return links.map((link) => ({ ...link, href: prefixIconcatHref(link.href, prefix) }))
}

/**
 * Render stylesheets in cascade order. A deferred stylesheet renders as a
 * preload plus a marked `<noscript>` stylesheet; the loader script inserts
 * the stylesheet before that `<noscript>`.
 */
export function renderIconcatCSSLinks(
  links: readonly IconcatCSSLink[],
): ReactElement[] {
  return links.flatMap((link) => link.deferred
    ? [
        <link
          as='style'
          href={link.href}
          key={`iconcat-deferred-preload:${link.href}`}
          rel='preload'
        />,
        <noscript
          key={`iconcat-deferred-noscript:${link.href}`}
          {...{ [ICONCAT_DEFERRED_CSS_ATTRIBUTE]: link.href }}
        >
          <link href={link.href} rel='stylesheet' />
        </noscript>,
      ]
    : [
        <link
          href={link.href}
          key={`iconcat-stylesheet:${link.href}`}
          rel='stylesheet'
        />,
      ])
}

export function renderIconcatDeferredCSSLoader(
  options: { nonce?: string, src?: string } = {},
) {
  return options.src
    ? (
        <script
          async
          key='iconcat-deferred-css-loader'
          nonce={options.nonce}
          src={options.src}
        />
      )
    : (
        <script
          // eslint-disable-next-line react-dom/no-dangerously-set-innerhtml
          dangerouslySetInnerHTML={{ __html: iconcatDeferredCSSLoaderScript }}
          key='iconcat-deferred-css-loader'
          nonce={options.nonce}
        />
      )
}
