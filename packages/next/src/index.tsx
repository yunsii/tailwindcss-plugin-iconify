import process from 'node:process'

import {
  getIconcatCSSHref,
  getIconcatCSSLinksFromManifest,
  getIconcatPriorityCSSHrefsFromManifest,
  installIconcatCSS,
  joinPublicPath,
  readIconcatManifestSync,
} from '@iconcat/adapter-utils'

import type {
  IconcatCSSManifest,
  InstallIconcatCSSOptions,
  ReadIconcatManifestOptions,
} from '@iconcat/adapter-utils'
import type { Head } from 'next/document'

import { renderIconcatCSSLinks, renderIconcatDeferredCSSLoader } from './css-links'

export interface NextIconcatPublicPathOptions {
  assetPrefix?: string
  publicPath?: string
  /**
   * @deprecated Use publicPath instead. Kept for source compatibility.
   */
  nextStaticCSSPath?: string
}

export type NextDocumentHead = typeof Head

export function createNextIconcatPublicPath(
  options: NextIconcatPublicPathOptions = {},
) {
  return joinPublicPath(
    options.assetPrefix || '',
    options.publicPath || options.nextStaticCSSPath || '/iconcat',
  )
}

export function getNextIconcatCSSHref(
  options: ReadIconcatManifestOptions = {},
) {
  return getIconcatCSSHref(options)
}

export interface IconcatDocumentHeadOptions extends ReadIconcatManifestOptions {
  /**
   * Load the paint CSS of split layers (written with `splitPaint`) without
   * blocking render. The layout CSS stays a blocking stylesheet, so icons
   * keep their size and stay blank until the paint CSS arrives. The paint CSS
   * is preloaded, then turned into a stylesheet right after its layout
   * stylesheet by a small script; `<noscript>` loads it without JavaScript.
   * Manifests without split files load as before.
   */
  deferPaint?: boolean
  /**
   * URL of a file containing `iconcatDeferredCSSLoaderScript`. By default the
   * loader is an inline script that carries the `nonce` passed to `<Head>`;
   * set this for CSPs that allow same-origin scripts but no inline scripts.
   */
  deferPaintLoaderSrc?: string
}

export function createIconcatDocumentHead(
  BaseHead: NextDocumentHead,
  options: IconcatDocumentHeadOptions = {},
): NextDocumentHead {
  type Files = Parameters<Head['getCssLinks']>[0]

  class IconcatDocumentHead extends BaseHead {
    getCssLinks(files: Files) {
      const cssLinks = super.getCssLinks(files)

      if (process.env.NODE_ENV !== 'production') {
        return cssLinks
      }

      try {
        const manifest = readIconcatManifestSync(options)
        const links = getIconcatCSSLinksFromManifest(manifest, {
          deferPaint: options.deferPaint,
        })
        const preloadHrefs = getIconcatPriorityCSSHrefsFromManifest(manifest)

        if (links.length === 0) {
          return cssLinks
        }

        // Iconcat CSS goes before Next's own CSS, like the old plugin's
        // `@tailwind components` output came before utilities: same-specificity
        // utilities such as `size-4` must win over the icon `width: 1em`.
        return [
          ...preloadHrefs.map((href) => (
            <link
              as='style'
              href={href}
              key={`iconcat-preload:${href}`}
              rel='preload'
            />
          )),
          ...renderIconcatCSSLinks(links),
          ...(options.deferPaint && hasSplitFiles(manifest)
            ? [renderIconcatDeferredCSSLoader({
                nonce: this.props.nonce,
                src: options.deferPaintLoaderSrc,
              })]
            : []),
          ...(cssLinks || []),
        ]
      } catch {
        return cssLinks
      }
    }
  }

  return IconcatDocumentHead
}

// Page layers rendered with `IconcatPageStylesheets` come earlier in `<head>`,
// so the document loader also covers them when only page layers are split.
function hasSplitFiles(manifest: IconcatCSSManifest) {
  return [
    ...(manifest.global || []),
    ...Object.values(manifest.pages || {}).flat(),
    ...Object.values(manifest.files || {}),
  ].some((file) => file.split)
}

export function installNextIconcatCSS(
  options: Partial<InstallIconcatCSSOptions> = {},
) {
  return installIconcatCSS({
    ...options,
    targetDir: options.targetDir || 'public/iconcat',
  })
}

export {
  renderIconcatCSSLinks,
  renderIconcatDeferredCSSLoader,
} from './css-links'

export type {
  IconcatCSSLink,
  IconcatCSSManifest,
  IconcatCSSManifestEntry,
  IconcatCSSManifestFile,
  IconcatPageRoute,
  InstallIconcatCSSOptions,
  ReadIconcatManifestOptions,
} from '@iconcat/adapter-utils'

export {
  getIconcatNextAppRouterPageCSSFilesFromManifest,
  getIconcatNextAppRouterPageCSSHrefsFromManifest,
  getIconcatPageCSSFiles,
  getIconcatPageCSSHrefs,
  getNextAppRouterPageManifestEntries,
  getNextAppRouterRouteEntriesFromCandidates,
  isNextAppRouterPageEntry,
  readIconcatManifestSync,
  resolveNextAppRouterAncestorEntries,
  resolveNextAppRouterPageEntries,
} from '@iconcat/adapter-utils'

export {
  ensureIconcatIcons,
  iconcatDeferredCSSLoaderScript,
  loadIconcatDeferredCSS,
} from '@iconcat/adapter-utils/client'
