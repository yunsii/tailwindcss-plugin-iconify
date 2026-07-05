import { createHash } from 'node:crypto'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, resolve } from 'node:path'
import process from 'node:process'

import {
  getNextAppRouterRouteEntriesFromCandidates,
  isNextAppRouterPageEntry,
  isNextAppRouterParallelSlotEntry,
  resolveNextAppRouterPageRoute,
} from '@iconcat/adapter-utils/next-app-router'
import {
  mergeCatalogIcons,
  normalizeCatalogIcons,
  normalizeCatalogIconSetMetadata,
  normalizeIconcatCatalog,
} from '@iconcat/core'
import { getIconsCSS } from '@iconify/utils/lib/css/icons'

import type {
  IconcatCatalog,
  IconcatCatalogIconSetMetadata,
} from '@iconcat/core'
import type { IconCSSMode } from '@iconify/utils/lib/css/types'

import {
  iconifyJsonToPreviewSet,
  writeIconPreviewFile,
} from './helpers/icon-preview'
import { detectIconCSSMode } from './icon-css-mode'
import { ensureLoadIconSet } from './loader'

import type { IconPreviewIcon, IconPreviewSet } from './helpers/icon-preview'
import type { IconcatIconifyJSON } from './loader'
import type { IconCatalogInput, StaticIconsOptions } from './options'

export interface IconcatCSSArtifactOptions extends StaticIconsOptions {
  artifactMode?: 'catalog' | 'global' | 'page'
  autoGlobalCommonNextAppLayouts?: boolean
  autoGlobalNextPagesApp?: boolean
  output?: string
  manifest?: string
  preview?: boolean | string
  publicPath?: string
  clean?: boolean
}

export interface IconcatCSSArtifact {
  name: string
  write: (result: IconcatCSSArtifactInput) => Promise<void> | void
}

export interface IconcatCSSArtifactInput {
  catalog: IconcatCatalog
  cwd?: string
}

export function generateIconcatCSS(
  catalog: IconCatalogInput,
  options: StaticIconsOptions = {},
) {
  const icons = normalizeCatalogInput(catalog)
  const classPrefix = options.prefix || 'icon'
  const iconSelector = `.${classPrefix}-\\[{prefix}--{name}\\]`

  return Object.entries(icons)
    .map(([prefix, names]) => {
      const iconSet = ensureLoadIconSet(prefix, options)

      if (options.mode) {
        return generateIconcatCSSGroup(iconSet, names, {
          ...options,
          iconSelector,
        })
      }

      const groupedNames = groupNamesByDetectedCSSMode(iconSet, names, {
        ...options,
        iconSelector,
      })

      return [
        generateIconcatCSSGroup(iconSet, groupedNames.mask, {
          ...options,
          iconSelector,
          mode: 'mask',
        }),
        generateIconcatCSSGroup(iconSet, groupedNames.background, {
          ...options,
          iconSelector,
          mode: 'background',
        }),
      ].filter(Boolean).join('\n\n')
    })
    .filter(Boolean)
    .join('\n\n')
}

function groupNamesByDetectedCSSMode(
  iconSet: ReturnType<typeof ensureLoadIconSet>,
  names: string[],
  options: StaticIconsOptions,
) {
  const groupedNames: Record<IconCSSMode, string[]> = {
    background: [],
    mask: [],
  }

  for (const name of names) {
    const mode = detectIconCSSMode(iconSet, name, options) || 'background'

    groupedNames[mode].push(name)
  }

  return groupedNames
}

function generateIconcatCSSGroup(
  iconSet: ReturnType<typeof ensureLoadIconSet>,
  names: string[],
  options: StaticIconsOptions,
) {
  if (!names.length) {
    return ''
  }

  return getIconsCSS(iconSet, names, options).trim()
}

function addIconSetMetadataToCatalog(
  catalog: IconcatCatalog,
  options: StaticIconsOptions,
): IconcatCatalog {
  const normalizedCatalog = normalizeIconcatCatalog(catalog)
  const iconSets: Record<string, IconcatCatalogIconSetMetadata> = {
    ...(normalizedCatalog.iconSets || {}),
  }

  for (const prefix of Object.keys(normalizedCatalog.icons)) {
    const iconSet = ensureLoadIconSet(prefix, options)
    const metadata = getIconSetMetadata(prefix, iconSet)
    if (metadata) {
      iconSets[prefix] = metadata
    }
  }

  return normalizeIconcatCatalog({
    ...normalizedCatalog,
    iconSets: Object.keys(iconSets).length
      ? normalizeCatalogIconSetMetadata(iconSets)
      : undefined,
  })
}

function getIconSetMetadata(
  prefix: string,
  iconSet: IconcatIconifyJSON,
): IconcatCatalogIconSetMetadata | undefined {
  const metadata = iconSet.__iconcat
  const source = metadata?.source || 'local'

  return {
    count: Object.keys(iconSet.icons || {}).length,
    icons: source === 'figma' || source === 'local'
      ? {
          height: iconSet.height,
          icons: iconSet.icons,
          prefix,
          width: iconSet.width,
        }
      : undefined,
    path: metadata?.path,
    source,
  }
}

async function writeCatalogIfNeeded(
  result: IconcatCSSArtifactInput,
  catalog: IconcatCatalog,
) {
  if (!result.cwd || !('output' in result) || typeof result.output !== 'string') {
    return
  }

  await atomicWriteFile(
    resolve(result.cwd, result.output),
    `${JSON.stringify(catalog, null, 2)}\n`,
  )
}

export function createIconcatCSSArtifact(
  options: IconcatCSSArtifactOptions = {},
): IconcatCSSArtifact {
  const output = options.output || '.iconcat/iconcat.[hash].css'
  const manifest = options.manifest || '.iconcat/manifest.json'
  const publicPath = options.publicPath || '/assets'

  return {
    name: 'tailwind-iconcat-css',
    async write(result: IconcatCSSArtifactInput) {
      if (options.artifactMode === 'page') {
        await writePageCSSArtifact(result, options)
        return
      }

      if (options.artifactMode === 'global') {
        await writeGlobalCSSArtifact(result, options)
        return
      }

      const catalog = addIconSetMetadataToCatalog(result.catalog, options)
      await writeCatalogIfNeeded(result, catalog)
      const css = generateIconcatCSS(catalog, options)
      const cwd = result.cwd || process.cwd()
      const hash = createHash('sha256')
        .update(css)
        .digest('hex')
        .slice(0, 10)
      const outputFile = resolve(
        cwd,
        output.replace('[hash]', hash),
      )
      const manifestFile = resolve(cwd, manifest)
      const href = joinUrl(publicPath, basename(outputFile))

      await atomicWriteFile(outputFile, `${css}\n`)
      await mkdir(dirname(manifestFile), { recursive: true })
      await atomicWriteFile(
        manifestFile,
        `${JSON.stringify({
          version: 1,
          file: basename(outputFile),
          href,
          hash,
          icons: countCatalogIcons(result.catalog),
        }, null, 2)}\n`,
      )
      await writeCatalogIconPreview({
        catalog,
        cwd,
        manifest,
        options,
        pages: undefined,
        title: 'Iconcat extracted icons',
      })
      if (options.clean) {
        await removeStaleHashedCSS(dirname(outputFile), basename(output), outputFile)
      }
    },
  }
}

interface WrittenCSSFile {
  file: string
  hash: string
  href: string
  icons: number
  priority?: boolean
}

interface AllowlistManifest {
  files?: Record<string, WrittenCSSFile[]>
  icons?: Record<string, string[]>
}

async function writeGlobalCSSArtifact(
  result: IconcatCSSArtifactInput,
  options: IconcatCSSArtifactOptions,
) {
  const output = options.output || '.iconcat/iconcat.[hash].css'
  const manifest = options.manifest || '.iconcat/manifest.json'
  const publicPath = options.publicPath || '/assets'
  const cwd = result.cwd || process.cwd()
  const manifestFile = resolve(cwd, manifest)
  const outputDirectory = dirname(resolve(cwd, output))
  const catalog = addIconSetMetadataToCatalog(result.catalog, options)
  await writeCatalogIfNeeded(result, catalog)
  const files: Record<string, {
    file: string
    hash: string
    href: string
    icons: number
  }> = {}
  const writtenFiles = new Map<string, string>()
  const writtenByHash = new Map<string, WrittenCSSFile>()
  const priorityIcons = mergeCatalogInputs(
    ...Object.values(catalog.entries || {})
      .filter((entry) => entry.priority)
      .map((entry) => getStaticEntryIcons(entry)),
  )
  const defaultIcons = getDefaultCatalogIcons(catalog)
  const normalIcons = subtractCatalogIcons(defaultIcons, priorityIcons)
  const allowlist = await writeAllowlistCSSArtifact({
    catalog,
    cwd,
    entries: Object.entries(catalog.entries || {}),
    options,
    output,
    publicPath,
    writtenByHash,
    writtenFiles,
  })

  for (const layer of [
    { name: 'priority', icons: priorityIcons },
    { name: 'normal', icons: normalIcons },
  ] as const) {
    const written = await writeCSSLayer({
      cwd,
      icons: layer.icons,
      options,
      output,
      publicPath,
      writtenByHash,
      writtenFiles,
    })

    if (!written) {
      continue
    }

    files[layer.name] = {
      file: written.file,
      hash: written.hash,
      href: written.href,
      icons: written.icons,
    }
  }

  await mkdir(dirname(manifestFile), { recursive: true })
  await atomicWriteFile(
    manifestFile,
    `${JSON.stringify({
      version: 1,
      mode: 'global',
      files,
      ...(allowlist ? { allowlist } : {}),
      icons: countCatalogIcons(catalog),
    }, null, 2)}\n`,
  )
  writeCatalogIconPreview({
    catalog,
    cwd,
    manifest,
    options,
    pages: undefined,
    title: 'Iconcat extracted icons',
  })

  if (options.clean) {
    await removeStaleHashedCSS(
      outputDirectory,
      basename(output),
      ...Array.from(writtenFiles.values()),
    )
  }
}

async function writePageCSSArtifact(
  result: IconcatCSSArtifactInput,
  options: IconcatCSSArtifactOptions,
) {
  const output = options.output || '.iconcat/iconcat.[hash].css'
  const manifest = options.manifest || '.iconcat/manifest.json'
  const publicPath = options.publicPath || '/assets'
  const cwd = result.cwd || process.cwd()
  const manifestFile = resolve(cwd, manifest)
  const outputDirectory = dirname(resolve(cwd, output))
  const catalog = addIconSetMetadataToCatalog(result.catalog, options)
  await writeCatalogIfNeeded(result, catalog)
  const routes = getPageModeRoutes(catalog)
  const autoGlobalEntries = options.autoGlobalCommonNextAppLayouts === false
    ? new Set<string>()
    : getCommonNextAppLayoutEntries(routes)
  if (options.autoGlobalNextPagesApp !== false) {
    for (const entryName of Object.keys(catalog.entries || {})) {
      if (isNextPagesAppEntry(entryName)) {
        autoGlobalEntries.add(entryName)
      }
    }
  }
  const globalEntries = Object.entries(catalog.entries || {})
    .filter(([entryName, entry]) => entry.scope === 'global' || autoGlobalEntries.has(entryName))
  const pageEntries = Object.entries(catalog.entries || {})
    .filter(([entryName, entry]) => entry.scope !== 'global' && !autoGlobalEntries.has(entryName))
  const globalIcons = mergeCatalogInputs(...globalEntries.map(([, entry]) => getStaticEntryIcons(entry)))
  const global: WrittenCSSFile[] = []
  const pages: Record<string, WrittenCSSFile[]> = {}
  const writtenFiles = new Map<string, string>()
  const writtenByHash = new Map<string, WrittenCSSFile>()
  const allowlist = await writeAllowlistCSSArtifact({
    catalog,
    cwd,
    entries: pageEntries,
    options,
    output,
    publicPath,
    writtenByHash,
    writtenFiles,
  })

  const globalFile = await writeCSSLayer({
    cwd,
    icons: globalIcons,
    options,
    output,
    priority: true,
    publicPath,
    writtenByHash,
    writtenFiles,
  })

  if (globalFile) {
    global.push(globalFile)
  }

  for (const [entryName, entry] of pageEntries.sort(([left], [right]) => left.localeCompare(right))) {
    const pageIcons = subtractCatalogIcons(getStaticEntryIcons(entry), globalIcons)
    const written = await writeCSSLayer({
      cwd,
      icons: pageIcons,
      options,
      output,
      priority: entry.priority,
      publicPath,
      writtenByHash,
      writtenFiles,
    })

    pages[entryName] = written ? [written] : []
  }

  await mkdir(dirname(manifestFile), { recursive: true })
  const pageRoutes = getPageModePageRoutes(Object.keys(pages))
  await atomicWriteFile(
    manifestFile,
    `${JSON.stringify({
      version: 1,
      mode: 'page',
      global,
      pages,
      ...(allowlist ? { allowlist } : {}),
      ...(Object.keys(pageRoutes).length > 0 ? { pageRoutes } : {}),
      ...(Object.keys(routes).length > 0 ? { routes } : {}),
      icons: countCatalogIcons(catalog),
    }, null, 2)}\n`,
  )
  writeCatalogIconPreview({
    catalog,
    cwd,
    manifest,
    options,
    pages: createPreviewPages(pageRoutes),
    title: 'Iconcat extracted icons',
  })

  if (options.clean) {
    await removeStaleHashedCSS(
      outputDirectory,
      basename(output),
      ...Array.from(writtenFiles.values()),
    )
  }
}

function getPageModeRoutes(catalog: IconcatCatalog) {
  const entryNames = new Set(Object.keys(catalog.entries || {}))
  const routes: Record<string, string[]> = {}

  for (const entryName of entryNames) {
    if (!isNextAppRouterPageEntry(entryName)) {
      continue
    }

    const entries = getNextAppRouterRouteEntriesFromCandidates(entryName, entryNames)

    if (entries.length > 1) {
      routes[entryName] = entries
    }
  }

  return routes
}

function getPageModePageRoutes(pageEntries: string[]) {
  const routeEntries = new Map<string, string[]>()

  for (const entry of pageEntries.sort()) {
    const route = resolvePageModeRoute(entry)

    if (!route) {
      continue
    }

    routeEntries.set(route, [...routeEntries.get(route) || [], entry])
  }

  return Object.fromEntries(
    [...routeEntries.entries()]
      .map(([route, entries]) => [route, resolvePageModeRouteEntry(entries)])
      .filter((entry): entry is [string, string] => !!entry[1]),
  )
}

function resolvePageModeRouteEntry(entries: string[]) {
  if (entries.length === 1) {
    return entries[0]
  }

  const mainEntries = entries.filter((entry) => !isNextAppRouterParallelSlotEntry(entry))

  return mainEntries.length === 1 ? mainEntries[0] : undefined
}

function resolvePageModeRoute(entry: string) {
  return resolveNextAppRouterPageRoute(entry) || resolveNextPagesRoute(entry)
}

function resolveNextPagesRoute(entry: string) {
  const root = getNextPagesRoot(entry)

  if (!root) {
    return undefined
  }

  const relative = entry.split('/').slice(root.length).join('/')
  const routePath = stripNextPagesPageExtension(relative)

  if (
    !routePath
    || routePath.startsWith('api/')
    || routePath.split('/').some((segment) => segment.startsWith('_'))
  ) {
    return undefined
  }

  const segments = routePath.split('/')
  const normalizedSegments = segments.at(-1) === 'index'
    ? segments.slice(0, -1)
    : segments

  return `/${normalizedSegments.join('/')}`.replace(/\/+$/, '') || '/'
}

function getNextPagesRoot(entry: string) {
  const segments = entry.split('/')

  if (segments[0] === 'pages') {
    return ['pages']
  }

  if (segments[0] === 'src' && segments[1] === 'pages') {
    return ['src', 'pages']
  }

  return undefined
}

function stripNextPagesPageExtension(file: string) {
  return file
    .replace(/\.page\.(?:js|jsx|ts|tsx)$/, '')
    .replace(/\.(?:js|jsx|ts|tsx)$/, '')
}

function getCommonNextAppLayoutEntries(routes: Record<string, string[]>) {
  const routeEntries = Object.values(routes)

  if (!routeEntries.length) {
    return new Set<string>()
  }

  const [firstRouteEntries = []] = routeEntries
  const commonEntries = firstRouteEntries
    .filter((entry) =>
      isNextAppLayoutEntry(entry)
      && routeEntries.every((entries) => entries.includes(entry)))

  return new Set(commonEntries)
}

function isNextAppLayoutEntry(entry: string) {
  const leaf = entry.split('/').at(-1) || ''

  if (!leaf.startsWith('layout.')) {
    return false
  }

  const extension = leaf.slice('layout.'.length)
  const leafExtension = extension.split('.').at(-1)

  return ['js', 'jsx', 'ts', 'tsx'].includes(leafExtension || '')
}

function isNextPagesAppEntry(entry: string) {
  const segments = entry.split('/')
  const leaf = segments.at(-1) || ''

  if (!leaf.startsWith('_app.')) {
    return false
  }

  const extension = leaf.slice('_app.'.length)
  const leafExtension = extension.split('.').at(-1)
  const isPagesRoot = segments.length === 2 && segments[0] === 'pages'
  const isSrcPagesRoot = segments.length === 3 && segments[0] === 'src' && segments[1] === 'pages'

  return (isPagesRoot || isSrcPagesRoot)
    && ['js', 'jsx', 'ts', 'tsx'].includes(leafExtension || '')
}

async function writeCSSLayer(
  input: {
    cwd: string
    icons: IconCatalogInput
    options: IconcatCSSArtifactOptions
    output: string
    priority?: boolean
    publicPath: string
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
) {
  const css = generateIconcatCSS({
    version: 1,
    icons: normalizeCatalogInput(input.icons),
  }, input.options)
  const icons = countIcons(input.icons)

  if (!css) {
    return
  }

  const hash = createHash('sha256')
    .update(css)
    .digest('hex')
    .slice(0, 10)
  const cached = input.writtenByHash.get(hash)

  if (cached) {
    return {
      ...cached,
      priority: input.priority || undefined,
    }
  }

  const written = await writeCSSFile({
    cwd: input.cwd,
    css,
    icons,
    output: input.output,
    publicPath: input.publicPath,
  })

  input.writtenByHash.set(hash, written)
  input.writtenFiles.set(hash, resolve(input.cwd, formatHashedOutput(input.output, hash)))

  return {
    ...written,
    priority: input.priority || undefined,
  }
}

async function writeAllowlistCSSArtifact(
  input: {
    catalog: IconcatCatalog
    cwd: string
    entries: Array<[string, NonNullable<IconcatCatalog['entries']>[string]]>
    options: IconcatCSSArtifactOptions
    output: string
    publicPath: string
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
): Promise<AllowlistManifest | undefined> {
  const allowlistFiles: Record<string, WrittenCSSFile[]> = {}
  const allowlistIconFiles: Record<string, string[]> = {}

  for (const [entryName, entry] of input.entries.sort(([left], [right]) => left.localeCompare(right))) {
    const allowlistIcons = subtractCatalogIcons(
      entry.allowlistIcons || {},
      getStaticCatalogIcons(input.catalog),
    )
    const written = await writeCSSLayer({
      cwd: input.cwd,
      icons: allowlistIcons,
      options: input.options,
      output: input.output,
      publicPath: input.publicPath,
      writtenByHash: input.writtenByHash,
      writtenFiles: input.writtenFiles,
    })

    if (!written) {
      continue
    }

    allowlistFiles[entryName] = [written]
    for (const icon of formatCatalogIconNames(allowlistIcons)) {
      ;(allowlistIconFiles[icon] || (allowlistIconFiles[icon] = [])).push(written.file)
    }
  }

  if (!Object.keys(allowlistFiles).length) {
    return undefined
  }

  return {
    files: allowlistFiles,
    icons: Object.fromEntries(
      Object.entries(allowlistIconFiles)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([icon, files]) => [icon, [...new Set(files)].sort()]),
    ),
  }
}

function getDefaultCatalogIcons(catalog: IconcatCatalog) {
  if (!catalog.entries) {
    return catalog.icons
  }

  return mergeCatalogInputs(
    ...Object.values(catalog.entries || {}).map((entry) => getStaticEntryIcons(entry)),
  )
}

function getStaticCatalogIcons(catalog: IconcatCatalog) {
  return getDefaultCatalogIcons(catalog)
}

function getStaticEntryIcons(entry: NonNullable<IconcatCatalog['entries']>[string]) {
  return subtractCatalogIcons(entry.icons, entry.allowlistIcons || {})
}

function formatCatalogIconNames(icons: IconCatalogInput) {
  return Object.entries(normalizeCatalogInput(icons))
    .flatMap(([prefix, names]) => names.map((name) => `${prefix}:${name}`))
    .sort()
}

async function writeCSSFile(
  input: {
    cwd: string
    css: string
    icons: number
    output: string
    publicPath: string
  },
): Promise<WrittenCSSFile> {
  const hash = createHash('sha256')
    .update(input.css)
    .digest('hex')
    .slice(0, 10)
  const outputFile = resolve(input.cwd, formatHashedOutput(input.output, hash))
  const file = basename(outputFile)

  await atomicWriteFile(outputFile, `${input.css}\n`)

  return {
    file,
    hash,
    href: joinUrl(input.publicPath, file),
    icons: input.icons,
  }
}

function normalizeCatalogInput(catalog: IconCatalogInput) {
  return isIconcatCatalog(catalog)
    ? normalizeIconcatCatalog(catalog).icons
    : normalizeCatalogIcons(catalog)
}

function isIconcatCatalog(
  catalog: IconCatalogInput,
): catalog is IconcatCatalog {
  return 'version' in catalog && 'icons' in catalog
}

function writeCatalogIconPreview(
  input: {
    catalog: IconcatCatalog
    cwd: string
    manifest: string
    options: IconcatCSSArtifactOptions
    pages?: Array<{ label: string, value: string }>
    title: string
  },
) {
  if (!input.options.preview) {
    return
  }

  const iconSets = catalogToPreviewSets(input.catalog, input.options)
  const previewFile = typeof input.options.preview === 'string'
    ? resolve(input.cwd, input.options.preview)
    : resolve(dirname(resolve(input.cwd, input.manifest)), 'icons.html')

  writeIconPreviewFile(previewFile, iconSets, {
    pages: input.pages,
    title: input.title,
  })
}

function catalogToPreviewSets(
  catalog: IconcatCatalog,
  options: IconcatCSSArtifactOptions,
): IconPreviewSet[] {
  const icons = normalizeCatalogIcons(catalog.icons)

  return Object.entries(icons).map(([prefix, names]) => {
    const iconSetJson = ensureLoadIconSet(prefix, options)
    return iconifyJsonToPreviewSet(prefix, iconSetJson, names, (icon) => {
      const code = `${options.prefix || 'icon'}-[${prefix}--${icon.name}]`
      const entries = getCatalogIconEntries(catalog, prefix, icon.name)
      const pages = getCatalogIconPages(catalog, prefix, icon.name)
      const previewEntries = [
        ...entries,
        ...(isCatalogIconGlobal(catalog, prefix, icon.name) ? ['GLOBAL'] : []),
      ]
      const usedClasses = getCatalogIconClassNames(catalog, prefix, icon.name)
      const mapped: IconPreviewIcon = {
        ...icon,
        aliases: [`${options.prefix || 'icon'}-${prefix}--${icon.name}`],
        allowlisted: isCatalogIconAllowlisted(catalog, prefix, icon.name),
        code,
        entries: previewEntries,
        pages,
        searchText: `${prefix}--${icon.name}`,
        usedClasses,
        meta: previewEntries,
      }

      return mapped
    })
  })
}

function isCatalogIconGlobal(
  catalog: IconcatCatalog,
  prefix: string,
  name: string,
) {
  return Object.values(catalog.entries || {})
    .some((entry) =>
      (entry.scope === 'global' || entry.priority)
      && entry.icons[prefix]?.includes(name))
}

function createPreviewPages(pageRoutes: Record<string, string>) {
  return [
    { label: 'Global', value: 'global' },
    ...Object.keys(pageRoutes).sort().map((route) => ({
      label: route,
      value: route,
    })),
  ]
}

function getCatalogIconEntries(
  catalog: IconcatCatalog,
  prefix: string,
  name: string,
) {
  return Object.entries(catalog.entries || {})
    .filter(([, entry]) => entry.icons[prefix]?.includes(name))
    .map(([entryName]) => entryName)
    .sort()
}

function getCatalogIconClassNames(
  catalog: IconcatCatalog,
  prefix: string,
  name: string,
) {
  const key = `${prefix}:${name}`
  return [
    ...new Set(
      Object.values(catalog.entries || {})
        .flatMap((entry) => entry.classNames?.[key] || []),
    ),
  ].sort()
}

function getCatalogIconPages(
  catalog: IconcatCatalog,
  prefix: string,
  name: string,
) {
  const pageRoutes = getPageModePageRoutes(Object.keys(catalog.entries || {}))
  const routes = getPageModeRoutes(catalog)
  const entryNames = getCatalogIconEntries(catalog, prefix, name)
  const pages = new Set<string>()

  for (const [route, entryName] of Object.entries(pageRoutes)) {
    const routeEntries = routes[entryName] || [entryName]
    if (routeEntries.some((entry) => entryNames.includes(entry))) {
      pages.add(route)
    }
  }

  return [...pages].sort()
}

function isCatalogIconAllowlisted(
  catalog: IconcatCatalog,
  prefix: string,
  name: string,
) {
  return Object.values(catalog.entries || {})
    .some((entry) => entry.allowlistIcons?.[prefix]?.includes(name))
}

async function removeStaleHashedCSS(
  directory: string,
  pattern: string,
  ...keepFiles: string[]
) {
  if (!pattern.includes('[hash]')) {
    return
  }

  const ext = extname(pattern)
  const [prefix, suffix = ''] = pattern.split('[hash]')
  const files = await readdir(directory).catch(() => [])

  await Promise.all(
    files
      .filter((file) =>
        file.startsWith(prefix)
        && file.endsWith(suffix || ext)
        && !keepFiles.includes(resolve(directory, file)))
      .map((file) => rm(resolve(directory, file), { force: true })),
  )
}

async function atomicWriteFile(file: string, content: string) {
  await mkdir(dirname(file), { recursive: true })
  const tempFile = `${file}.${process.pid}.${Date.now()}.tmp`
  await writeFile(tempFile, content)
  await rename(tempFile, file)
}

function joinUrl(base: string, file: string) {
  return `${base.replace(/\/$/, '')}/${file}`
}

function countCatalogIcons(catalog: IconcatCatalog) {
  return Object.values(normalizeIconcatCatalog(catalog).icons)
    .reduce((total, names) => total + names.length, 0)
}

function countIcons(icons: IconCatalogInput) {
  return Object.values(normalizeCatalogInput(icons))
    .reduce((total, names) => total + names.length, 0)
}

function mergeCatalogInputs(...catalogs: IconCatalogInput[]) {
  return mergeCatalogIcons(...catalogs.map((catalog) => normalizeCatalogInput(catalog)))
}

function subtractCatalogIcons(
  icons: IconCatalogInput,
  excluded: IconCatalogInput,
) {
  const normalized = normalizeCatalogInput(icons)
  const excludedIcons = normalizeCatalogInput(excluded)
  const output: Record<string, string[]> = {}

  for (const [prefix, names] of Object.entries(normalized)) {
    const excludedNames = new Set(excludedIcons[prefix] || [])
    const remainingNames = names.filter((name) => !excludedNames.has(name))

    if (remainingNames.length > 0) {
      output[prefix] = remainingNames
    }
  }

  return output
}

function formatHashedOutput(output: string, hash: string) {
  if (output.includes('[hash]')) {
    return output.replace('[hash]', hash)
  }

  throw new Error('Iconcat global CSS artifact output must include [hash].')
}
