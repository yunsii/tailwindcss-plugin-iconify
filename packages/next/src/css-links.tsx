import {
  ICONCAT_DEFERRED_CSS_ATTRIBUTE,
  iconcatDeferredCSSLoaderScript,
} from '@iconcat/adapter-utils/deferred-css'

import type { IconcatCSSLink } from '@iconcat/adapter-utils/deferred-css'
import type { ReactElement } from 'react'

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
