import type { IconcatCSSManifestFile } from './manifest'

/**
 * A stylesheet to load, in cascade order. `deferred` stylesheets paint icons
 * whose layout is already in a blocking stylesheet; they may load without
 * blocking render.
 */
export interface IconcatCSSLink {
  deferred?: boolean
  href: string
  priority?: boolean
}

export interface IconcatCSSLinkOptions {
  /**
   * Replace split files with their blocking layout stylesheet followed by a
   * deferred paint stylesheet. Without it, the unsplit files are returned.
   */
  deferPaint?: boolean
}

/**
 * Expand manifest files into stylesheets in cascade order. With `deferPaint`,
 * a split file becomes its blocking layout stylesheet followed by its
 * deferred paint stylesheet; other files are returned as is.
 */
export function toIconcatCSSLinks(
  files: readonly IconcatCSSManifestFile[],
  options: IconcatCSSLinkOptions = {},
): IconcatCSSLink[] {
  return files.flatMap((file): IconcatCSSLink[] => {
    if (options.deferPaint && file.split && !file.priority) {
      return [
        { href: file.split.layout.href },
        { deferred: true, href: file.split.paint.href },
      ]
    }

    return [file.priority ? { href: file.href, priority: true } : { href: file.href }]
  })
}

/**
 * The DOM surface `loadIconcatDeferredCSS` uses; a browser `Document` fits.
 * Structural so that packages compiled without the DOM lib can import it.
 */
export interface IconcatDeferredCSSDocument {
  createElement: (tagName: 'link') => IconcatDeferredCSSLinkElement
  getElementsByTagName: (tagName: 'link' | 'noscript') => ArrayLike<IconcatDeferredCSSElement>
  head: { appendChild: (node: never) => unknown }
}

export interface IconcatDeferredCSSElement {
  getAttribute: (name: string) => string | null
  parentNode: { insertBefore: (node: never, child: never) => unknown } | null
}

export interface IconcatDeferredCSSLinkElement extends IconcatDeferredCSSElement {
  href: string
  rel: string
}

/**
 * Attribute on the `<noscript>` fallback of a deferred paint stylesheet; its
 * value is the stylesheet href. The `<noscript>` sits right after the
 * blocking layout stylesheet and marks where the paint stylesheet goes.
 * (React hoists `rel="preload"` links, so the preload cannot mark it.)
 */
export const ICONCAT_DEFERRED_CSS_ATTRIBUTE = 'data-iconcat-paint'

/**
 * Turn deferred paint stylesheets into `rel="stylesheet"` links. Each one is
 * inserted before its `noscript[data-iconcat-paint]` fallback, i.e. right
 * after its blocking layout stylesheet, so the cascade order matches the
 * unsplit CSS. Stylesheets without a marker in the document are appended to
 * `<head>`. Stylesheets that are already in the document are skipped.
 *
 * Without `hrefs`, every marked stylesheet in the document is loaded.
 *
 * Keep this function self-contained: `iconcatDeferredCSSLoaderScript`
 * serializes it into an inline or external script.
 */
export function loadIconcatDeferredCSS(
  doc: IconcatDeferredCSSDocument,
  hrefs?: readonly string[],
) {
  const attribute = 'data-iconcat-paint'
  const markers = doc.getElementsByTagName('noscript')
  const links = doc.getElementsByTagName('link') as ArrayLike<IconcatDeferredCSSLinkElement>
  const targets: string[] = []

  if (hrefs) {
    for (let index = 0; index < hrefs.length; index++) {
      targets.push(hrefs[index]!)
    }
  } else {
    for (let index = 0; index < markers.length; index++) {
      const href = markers[index]!.getAttribute(attribute)
      if (href) {
        targets.push(href)
      }
    }
  }

  for (let index = 0; index < targets.length; index++) {
    const href = targets[index]!
    let anchor: IconcatDeferredCSSElement | undefined
    let loaded = false

    for (let linkIndex = 0; linkIndex < links.length; linkIndex++) {
      const link = links[linkIndex]!
      if (link.rel === 'stylesheet' && link.getAttribute('href') === href) {
        loaded = true
      }
    }

    if (loaded) {
      continue
    }

    for (let markerIndex = 0; markerIndex < markers.length; markerIndex++) {
      if (markers[markerIndex]!.getAttribute(attribute) === href) {
        anchor = markers[markerIndex]
      }
    }

    const stylesheet = doc.createElement('link')
    stylesheet.rel = 'stylesheet'
    stylesheet.href = href

    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(stylesheet as never, anchor as never)
    } else {
      doc.head.appendChild(stylesheet as never)
    }
  }
}

/**
 * Script source that loads every deferred paint stylesheet in the document.
 * Use it inline with a CSP nonce, or serve it as a file and reference it with
 * `<script src>` for CSPs that only allow same-origin scripts.
 */
export const iconcatDeferredCSSLoaderScript = `(${loadIconcatDeferredCSS.toString()})(document);`
