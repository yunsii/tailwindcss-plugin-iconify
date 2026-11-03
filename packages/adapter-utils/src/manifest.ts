import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import process from 'node:process'

import { toIconcatCSSLinks } from './deferred-css'

import type { IconcatCSSLink, IconcatCSSLinkOptions } from './deferred-css'

export { toIconcatCSSLinks } from './deferred-css'
export type { IconcatCSSLink, IconcatCSSLinkOptions } from './deferred-css'

export interface IconcatCSSManifest {
  file?: string
  href?: string
  version?: number
  hash?: string
  icons?: number
  mode?: 'entry' | 'global' | 'page'
  files?: Record<string, IconcatCSSManifestFile>
  entries?: Record<string, IconcatCSSManifestEntry>
  global?: IconcatCSSManifestFile[]
  pages?: Record<string, IconcatCSSManifestFile[]>
  allowlist?: IconcatCSSAllowlistManifest
  pageRoutes?: Record<string, string>
  routes?: Record<string, string[]>
}

export interface IconcatCSSAllowlistManifest {
  files?: Record<string, IconcatCSSManifestFile[]>
  icons?: Record<string, string[]>
}

export interface IconcatCSSManifestFile {
  file: string
  hash?: string
  href: string
  icons?: number
  priority?: boolean
  /**
   * Written with `splitPaint`. `layout` sizes icons and paints nothing;
   * `paint` holds backgrounds, masks, colors and the SVG variable. Loading
   * `paint` right after `layout` is equivalent to loading `file`.
   */
  split?: IconcatCSSSplitFiles
}

export interface IconcatCSSSplitFiles {
  layout: IconcatCSSManifestFileRef
  paint: IconcatCSSManifestFileRef
}

export interface IconcatCSSManifestFileRef {
  file: string
  hash?: string
  href: string
}

export interface IconcatCSSManifestEntry {
  file?: string
  hash?: string
  href?: string
  icons?: number
  priority?: boolean
}

export type IconcatPageRoute = `/${string}`

export interface ReadIconcatManifestOptions {
  cwd?: string
  manifest?: string
}

export function joinPublicPath(prefix: string, path: string) {
  const normalizedPrefix = prefix.replace(/\/$/, '')
  const normalizedPath = path.startsWith('/') ? path : `/${path}`

  return `${normalizedPrefix}${normalizedPath}`
}

export function readIconcatManifestSync(
  options: ReadIconcatManifestOptions = {},
) {
  const manifestFile = resolveManifestFile(options)
  return JSON.parse(readFileSync(/* turbopackIgnore: true */ manifestFile, 'utf8')) as IconcatCSSManifest
}

export function getIconcatCSSHref(options: ReadIconcatManifestOptions = {}) {
  try {
    const manifest = readIconcatManifestSync(options)
    return getIconcatCSSHrefsFromManifest(manifest)[0]
  } catch {
    return undefined
  }
}

export function getIconcatCSSHrefs(options: ReadIconcatManifestOptions = {}) {
  try {
    return getIconcatCSSHrefsFromManifest(readIconcatManifestSync(options))
  } catch {
    return []
  }
}

export function getIconcatPriorityCSSHrefs(options: ReadIconcatManifestOptions = {}) {
  try {
    return getIconcatPriorityCSSHrefsFromManifest(readIconcatManifestSync(options))
  } catch {
    return []
  }
}

export function getIconcatEntryCSSHref(
  entry: string,
  options: ReadIconcatManifestOptions = {},
) {
  try {
    return readIconcatManifestSync(options).entries?.[entry]?.href
  } catch {
    return undefined
  }
}

export function getIconcatPageCSSHrefs(
  page: IconcatPageRoute,
  options: ReadIconcatManifestOptions = {},
) {
  return getIconcatPageCSSHrefsFromManifest(readIconcatManifestSync(options), page)
}

export function getIconcatPageCSSFiles(
  page: IconcatPageRoute,
  options: ReadIconcatManifestOptions = {},
) {
  return getIconcatPageCSSFilesFromManifest(readIconcatManifestSync(options), page)
}

export function resolveManifestFile(
  options: ReadIconcatManifestOptions = {},
) {
  return resolve(options.cwd || /* turbopackIgnore: true */ process.cwd(), options.manifest || '.iconcat/manifest.json')
}

function isEntryManifest(manifest: IconcatCSSManifest) {
  return manifest.mode === 'entry' && !!manifest.entries
}

export function getIconcatPriorityCSSHrefsFromManifest(manifest: IconcatCSSManifest) {
  if (manifest.mode === 'page') {
    return (manifest.global || [])
      .filter((file) => file.priority)
      .map((file) => file.href)
  }

  if (manifest.mode === 'global') {
    return manifest.files?.priority?.href ? [manifest.files.priority.href] : []
  }

  if (!isEntryManifest(manifest)) {
    return manifest.href ? [manifest.href] : []
  }

  return [
    ...new Set(
      Object.entries(manifest.entries || {})
        .filter(([, entry]) => entry.priority)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([, entry]) => entry.href)
        .filter(isDefined),
    ),
  ]
}

export function getIconcatCSSHrefsFromManifest(manifest: IconcatCSSManifest) {
  if (manifest.href) {
    return [manifest.href]
  }

  if (manifest.mode === 'page') {
    return (manifest.global || []).map((file) => file.href)
  }

  if (manifest.files) {
    return getOrderedManifestFiles(manifest)
      .map((file) => file.href)
  }

  return []
}

/**
 * The document-level stylesheets of `getIconcatCSSHrefsFromManifest`, with
 * split files expanded when `deferPaint` is set.
 */
export function getIconcatCSSLinksFromManifest(
  manifest: IconcatCSSManifest,
  options: IconcatCSSLinkOptions = {},
): IconcatCSSLink[] {
  if (manifest.href) {
    return [{ href: manifest.href }]
  }

  if (manifest.mode === 'page') {
    return toIconcatCSSLinks(manifest.global || [], options)
  }

  return toIconcatCSSLinks(getOrderedManifestFiles(manifest), options)
}

export function getIconcatPageCSSHrefsFromManifest(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
) {
  return getIconcatPageCSSFilesFromManifest(manifest, page)
    .map((file) => file.href)
}

export function getIconcatPageCSSFilesFromManifest(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
) {
  if (manifest.mode === 'page') {
    const pageEntry = resolveIconcatPageEntryFromManifestOrThrow(manifest, page)
    return orderManifestFiles(manifest.pages?.[pageEntry] || [])
  }

  return []
}

export function resolveIconcatPageEntryFromManifest(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
) {
  return manifest.pageRoutes?.[normalizeIconcatRoutePath(page)]
}

export function resolveIconcatPageEntryFromManifestOrThrow(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
) {
  const pageEntry = resolveIconcatPageEntryFromManifest(manifest, page)

  if (!pageEntry || !Object.hasOwn(manifest.pages || {}, pageEntry)) {
    throw createMissingIconcatPageRouteError(manifest, page, pageEntry)
  }

  return pageEntry
}

export function hasIconcatPageEntryInManifest(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
) {
  const pageEntry = resolveIconcatPageEntryFromManifest(manifest, page)

  return !!pageEntry && Object.hasOwn(manifest.pages || {}, pageEntry)
}

export function createMissingIconcatPageRouteError(
  manifest: IconcatCSSManifest,
  page: IconcatPageRoute,
  pageEntry = resolveIconcatPageEntryFromManifest(manifest, page),
) {
  const knownRoutes = Object.keys(manifest.pageRoutes || {}).sort()
  return new Error(
    `[iconcat] Page CSS entry "${page}" was not found in the generated manifest. `
    + `Iconcat page CSS helpers only accept route paths generated in manifest.pageRoutes. `
    + `Resolved entry: "${pageEntry || '(none)'}". Re-run iconcat extraction or check the route. `
    + `Known routes: ${knownRoutes.length ? knownRoutes.join(', ') : '(none)'}.`,
  )
}

export function normalizeIconcatRoutePath(page: string) {
  if (!page.startsWith('/')) {
    return page
  }

  const normalized = page.replace(/\/+$/, '')

  return normalized || '/'
}

export function getIconcatManifestFiles(manifest: IconcatCSSManifest) {
  if (manifest.mode === 'page') {
    return [
      ...new Set([
        ...(manifest.global || []),
        ...Object.entries(manifest.pages || {})
          .sort(([left], [right]) => left.localeCompare(right))
          .flatMap(([, files]) => files),
        ...getIconcatAllowlistManifestFiles(manifest),
      ].flatMap(getManifestFileNames)),
    ]
  }

  if (manifest.files) {
    return [
      ...new Set([
        ...getOrderedManifestFiles(manifest),
        ...getIconcatAllowlistManifestFiles(manifest),
      ].flatMap(getManifestFileNames)),
    ]
  }

  if (manifest.allowlist) {
    return [
      ...new Set(getIconcatAllowlistManifestFiles(manifest).map((file) => file.file)),
    ]
  }

  return manifest.file ? [manifest.file] : []
}

export function getIconcatAllowlistManifestFiles(
  manifest: IconcatCSSManifest,
) {
  return Object.entries(manifest.allowlist?.files || {})
    .sort(([left], [right]) => left.localeCompare(right))
    .flatMap(([, files]) => orderManifestFiles(files))
}

export function getIconcatAllowlistCSSHrefsForIcons(
  manifest: IconcatCSSManifest,
  icons: readonly string[],
) {
  const filesByName = new Map(
    getIconcatAllowlistManifestFiles(manifest).map((file) => [file.file, file]),
  )
  const hrefs = new Set<string>()
  const missing: string[] = []

  for (const icon of icons) {
    const files = manifest.allowlist?.icons?.[icon]

    if (!files?.length) {
      missing.push(icon)
      continue
    }

    files.forEach((file) => {
      const href = filesByName.get(file)?.href
      if (href) {
        hrefs.add(href)
      }
    })
  }

  return {
    hrefs: [...hrefs],
    missing,
  }
}

export function getIconcatAllowlistCSSHrefsFromManifest(
  manifest: IconcatCSSManifest,
) {
  return getIconcatAllowlistManifestFiles(manifest)
    .map((file) => file.href)
}

function getManifestFileNames(file: IconcatCSSManifestFile) {
  return file.split
    ? [file.file, file.split.layout.file, file.split.paint.file]
    : [file.file]
}

function getOrderedManifestFiles(manifest: IconcatCSSManifest) {
  if (!manifest.files) {
    return []
  }

  if (manifest.mode === 'global') {
    return [
      manifest.files.priority,
      manifest.files.normal,
    ].filter(isDefined)
  }

  return Object.entries(manifest.files)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, file]) => file)
}

function orderManifestFiles(files: IconcatCSSManifestFile[]) {
  const seen = new Set<string>()
  return [
    ...files.filter((file) => file.priority),
    ...files.filter((file) => !file.priority),
  ]
    .filter((file) => {
      if (seen.has(file.href)) {
        return false
      }
      seen.add(file.href)
      return true
    })
}

function isDefined<T>(value: T | undefined): value is T {
  return value !== undefined
}
