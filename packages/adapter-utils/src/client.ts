import {
  getIconcatAllowlistCSSHrefsForIcons,
} from './index'

import type { IconcatCSSManifest } from './index'

export {
  ICONCAT_DEFERRED_CSS_ATTRIBUTE,
  iconcatDeferredCSSLoaderScript,
  loadIconcatDeferredCSS,
} from './deferred-css'

export interface EnsureIconcatIconsOptions {
  document?: Document
  manifest?: IconcatCSSManifest
  manifestGlobal?: string
  warn?: (message: string) => void
}

declare global {
  interface Window {
    __ICONCAT_ALLOWLIST_MANIFEST__?: IconcatCSSManifest
  }
}

export async function ensureIconcatIcons(
  icons: readonly string[],
  options: EnsureIconcatIconsOptions = {},
) {
  const doc = options.document || globalThis.document
  const manifest = options.manifest
    || getManifestFromGlobal(options.manifestGlobal || '__ICONCAT_ALLOWLIST_MANIFEST__')
  const warn = options.warn || ((message) => globalThis.console?.warn(message))

  if (!doc || !manifest || !icons.length) {
    return {
      hrefs: [],
      missing: [...icons],
    }
  }

  const result = getIconcatAllowlistCSSHrefsForIcons(manifest, icons)

  result.missing.forEach((icon) => {
    warn(`[iconcat] Allowlisted icon "${icon}" was not found in the generated manifest.`)
  })

  await Promise.all(result.hrefs.map((href) => ensureStylesheet(doc, href)))

  return result
}

function getManifestFromGlobal(globalName: string) {
  const value = (globalThis as unknown as Record<string, unknown>)[globalName]

  return isManifest(value) ? value : globalThis.window?.__ICONCAT_ALLOWLIST_MANIFEST__
}

function isManifest(value: unknown): value is IconcatCSSManifest {
  return !!value && typeof value === 'object'
}

function ensureStylesheet(doc: Document, href: string) {
  const existing = doc.querySelector<HTMLLinkElement>(
    `link[rel="stylesheet"][href="${escapeSelectorValue(href)}"]`,
  )

  if (existing) {
    return Promise.resolve()
  }

  return new Promise<void>((resolve, reject) => {
    const link = doc.createElement('link')
    link.href = href
    link.rel = 'stylesheet'
    link.dataset.iconcatAllowlist = 'true'
    link.addEventListener('load', () => resolve(), { once: true })
    link.addEventListener('error', () => reject(new Error(`[iconcat] Failed to load ${href}.`)), { once: true })
    doc.head.append(link)
  })
}

function escapeSelectorValue(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}
