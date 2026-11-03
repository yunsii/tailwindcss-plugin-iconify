import { createHash } from 'node:crypto'
import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, resolve } from 'node:path'
import process from 'node:process'

import {
  createNextAppRouterRouteEntriesResolver,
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
import consola from 'consola'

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
import { splitIconCSS } from './split-css'
import { createTailwindIconCSSRenderer } from './tailwind-render'

import type { IconPreviewIcon, IconPreviewSet } from './helpers/icon-preview'
import type { IconcatIconifyJSON } from './loader'
import type {
  IconCatalogInput,
  IconcatTailwindRenderOptions,
  StaticIconsOptions,
} from './options'

export interface IconcatCSSArtifactOptions
  extends StaticIconsOptions,
  IconcatTailwindRenderOptions {
  artifactMode?: 'catalog' | 'global' | 'page'
  autoGlobalCommonNextAppLayouts?: boolean
  autoGlobalNextPagesApp?: boolean
  output?: string
  manifest?: string
  preview?: boolean | string
  publicPath?: string
  clean?: boolean
  /**
   * For `global` and `page` artifacts, also write each non-priority layer as
   * a layout file (sizes icons, paints nothing) and a paint file (backgrounds,
   * masks, colors, the SVG variable). The manifest keeps the unsplit file and
   * adds `split: { layout, paint }` to it, so adapters that do not read
   * `split` keep loading the unsplit file. Priority and allowlist layers are
   * not split.
   */
  splitPaint?: boolean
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
  // Static (`icon-mdi--home`) and arbitrary (`icon-[mdi--home]`) class names.
  const iconSelector = [
    `.${classPrefix}-{prefix}--{name}`,
    `.${classPrefix}-\\[{prefix}--{name}\\]`,
  ].join(', ')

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
      const render = await createIconCSSRenderer(catalog, options)
      const css = render(catalog.icons)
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

interface WrittenCSSFileRef {
  file: string
  hash: string
  href: string
}

interface WrittenCSSFile extends WrittenCSSFileRef {
  icons: number
  priority?: boolean
  split?: {
    layout: WrittenCSSFileRef
    paint: WrittenCSSFileRef
  }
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
  const render = await createIconCSSRenderer(catalog, options)
  const files: Record<string, WrittenCSSFile> = {}
  const splitter = createPaintSplitter(options)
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
    cwd,
    entries: Object.entries(catalog.entries || {}),
    render,
    staticIcons: defaultIcons,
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
      render,
      output,
      publicPath,
      split: layer.name === 'normal' ? splitter : undefined,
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
      ...(written.split ? { split: written.split } : {}),
    }
  }
  splitter?.report()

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
  const render = await createIconCSSRenderer(catalog, options)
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
  const splitter = createPaintSplitter(options)
  const writtenFiles = new Map<string, string>()
  const writtenByHash = new Map<string, WrittenCSSFile>()
  const allowlist = await writeAllowlistCSSArtifact({
    cwd,
    entries: pageEntries,
    render,
    staticIcons: getStaticCatalogIcons(catalog),
    output,
    publicPath,
    writtenByHash,
    writtenFiles,
  })

  const globalFile = await writeCSSLayer({
    cwd,
    icons: globalIcons,
    render,
    output,
    priority: true,
    publicPath,
    writtenByHash,
    writtenFiles,
  })

  if (globalFile) {
    global.push(globalFile)
  }

  const globalIconIndex = createCatalogIconIndex(globalIcons)

  for (const [entryName, entry] of pageEntries.sort(([left], [right]) => left.localeCompare(right))) {
    const pageIcons = subtractIndexedCatalogIcons(getStaticEntryIcons(entry), globalIconIndex)
    const written = await writeCSSLayer({
      cwd,
      icons: pageIcons,
      render,
      output,
      priority: entry.priority,
      publicPath,
      split: entry.priority ? undefined : splitter,
      writtenByHash,
      writtenFiles,
    })

    pages[entryName] = written ? [written] : []
  }
  splitter?.report()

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
  const resolveRouteEntries = createNextAppRouterRouteEntriesResolver(entryNames)
  const routes: Record<string, string[]> = {}

  for (const entryName of entryNames) {
    if (!isNextAppRouterPageEntry(entryName)) {
      continue
    }

    const entries = resolveRouteEntries(entryName)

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
    output: string
    priority?: boolean
    render: IconCSSRenderer
    publicPath: string
    split?: PaintSplitter
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
): Promise<WrittenCSSFile | undefined> {
  const css = input.render(input.icons)
  const icons = countIcons(input.icons)

  if (!css) {
    return
  }

  const hash = hashCSS(css)
  const written = await writeDedupedCSSFile({ ...input, css, hash, icons })
  const split = input.split
    ? await writeSplitCSSFiles({ ...input, css, split: input.split })
    : undefined

  return {
    file: written.file,
    hash: written.hash,
    href: written.href,
    icons,
    priority: input.priority || undefined,
    ...(split ? { split } : {}),
  }
}

async function writeDedupedCSSFile(
  input: {
    css: string
    cwd: string
    hash: string
    icons: number
    output: string
    publicPath: string
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
) {
  const cached = input.writtenByHash.get(input.hash)

  if (cached) {
    return cached
  }

  const written = await writeCSSFile(input)

  input.writtenByHash.set(input.hash, written)
  input.writtenFiles.set(input.hash, resolve(input.cwd, formatHashedOutput(input.output, input.hash)))

  return written
}

async function writeSplitCSSFiles(
  input: {
    css: string
    cwd: string
    output: string
    publicPath: string
    split: PaintSplitter
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
): Promise<WrittenCSSFile['split']> {
  const { layout, paint } = input.split.split(input.css)

  // A layer with nothing to defer (or nothing to block on) is not split;
  // adapters then load the unsplit file.
  if (!layout || !paint) {
    return undefined
  }

  const [layoutFile, paintFile] = await Promise.all([layout, paint].map((css) =>
    writeDedupedCSSFile({
      ...input,
      css,
      hash: hashCSS(css),
      icons: 0,
    })))

  return {
    layout: pickFileRef(layoutFile!),
    paint: pickFileRef(paintFile!),
  }
}

function pickFileRef(file: WrittenCSSFileRef): WrittenCSSFileRef {
  return {
    file: file.file,
    hash: file.hash,
    href: file.href,
  }
}

interface PaintSplitter {
  split: (css: string) => { layout: string, paint: string }
  /** Warn once about custom properties kept in the blocking layout CSS. */
  report: () => void
}

function createPaintSplitter(
  options: IconcatCSSArtifactOptions,
): PaintSplitter | undefined {
  if (!options.splitPaint) {
    return undefined
  }

  const unknown = new Set<string>()

  return {
    split(css) {
      const result = splitIconCSS(css, { varName: options.varName })
      result.unknownCustomProperties.forEach((prop) => unknown.add(prop))
      return result
    },
    report() {
      if (!unknown.size) {
        return
      }

      consola.withTag('iconcat').warn(
        `splitPaint kept unknown custom properties in the blocking layout CSS: ${
          [...unknown].sort().join(', ')
        }. Set \`varName\` if one of them carries the icon SVG.`,
      )
    },
  }
}

function hashCSS(css: string) {
  return createHash('sha256')
    .update(css)
    .digest('hex')
    .slice(0, 10)
}

async function writeAllowlistCSSArtifact(
  input: {
    cwd: string
    entries: Array<[string, NonNullable<IconcatCatalog['entries']>[string]]>
    output: string
    publicPath: string
    render: IconCSSRenderer
    /** Icons with a static (non-allowlist) use in any entry; computed once by the caller. */
    staticIcons: IconCatalogInput
    writtenByHash: Map<string, WrittenCSSFile>
    writtenFiles: Map<string, string>
  },
): Promise<AllowlistManifest | undefined> {
  const allowlistFiles: Record<string, WrittenCSSFile[]> = {}
  const allowlistIconFiles: Record<string, string[]> = {}
  const staticIconIndex = createCatalogIconIndex(input.staticIcons)

  for (const [entryName, entry] of input.entries.sort(([left], [right]) => left.localeCompare(right))) {
    if (!entry.allowlistIcons) {
      continue
    }

    const allowlistIcons = subtractIndexedCatalogIcons(entry.allowlistIcons, staticIconIndex)

    // Empty layers render no CSS and are not written to the manifest.
    if (!Object.keys(allowlistIcons).length) {
      continue
    }

    const written = await writeCSSLayer({
      cwd: input.cwd,
      icons: allowlistIcons,
      render: input.render,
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

/** Render CSS for a set of catalog icons (one CSS layer). */
type IconCSSRenderer = (icons: IconCatalogInput) => string

/**
 * With a Tailwind render target, icon CSS is rendered from the class names
 * recorded in the catalog (variants, `!important`, static and arbitrary forms)
 * through the project's Tailwind config. Otherwise, or when Tailwind cannot be
 * resolved, icons get static and arbitrary selectors without variants.
 */
async function createIconCSSRenderer(
  catalog: IconcatCatalog,
  options: IconcatCSSArtifactOptions,
): Promise<IconCSSRenderer> {
  const fallback: IconCSSRenderer = (icons) => generateIconcatCSS(icons, options)

  if (!options.tailwind) {
    return fallback
  }

  const classPrefix = options.prefix || 'icon'
  const candidatesByIcon = getRecordedIconCandidates(catalog, classPrefix)
  const fallbackIcons = new Set<string>()
  let batch = 0
  const renderer = await createTailwindIconCSSRenderer(options.tailwind, (rendered) => {
    batch += 1

    if (batch === 1) {
      return [...new Set([...candidatesByIcon.values()].flatMap((candidates) => [...candidates]))].sort()
    }

    if (batch > 2) {
      return []
    }

    // Icons whose recorded class names produced no CSS (for example a class
    // name Tailwind does not parse) get the base class names as a fallback.
    const extra = new Set<string>()
    for (const [icon, candidates] of candidatesByIcon) {
      if ([...candidates].some((candidate) => rendered.has(candidate))) {
        continue
      }

      fallbackIcons.add(icon)
      for (const candidate of getBaseIconCandidates(icon, classPrefix)) {
        if (!candidates.has(candidate)) {
          candidates.add(candidate)
          extra.add(candidate)
        }
      }
    }

    return [...extra].sort()
  })

  if (!renderer) {
    return fallback
  }

  const missing = [...fallbackIcons].filter((icon) =>
    ![...candidatesByIcon.get(icon) || []].some((candidate) => renderer.rendered.has(candidate)))
  if (missing.length) {
    consola.withTag('iconcat').warn(
      `Tailwind produced no CSS for ${missing.length} icon(s): ${
        missing.slice(0, 10).join(', ')
      }${missing.length > 10 ? ', ...' : ''}`,
    )
  }

  return (icons) => {
    const candidates = new Set<string>()

    for (const icon of formatCatalogIconNames(icons)) {
      for (const candidate of candidatesByIcon.get(icon) || getBaseIconCandidates(icon, classPrefix)) {
        candidates.add(candidate)
      }
    }

    return candidates.size ? renderer.render(candidates) : ''
  }
}

/**
 * Class names per `prefix:name`, merged across entries. Icons used without a
 * recorded class name in some entry (allowlist, string literals,
 * `defineIconcatIcons()`) also get the base `icon-mdi--home` and
 * `icon-[mdi--home]` class names, since runtime code may build either.
 */
function getRecordedIconCandidates(
  catalog: IconcatCatalog,
  classPrefix: string,
) {
  const candidatesByIcon = new Map<string, Set<string>>()
  const add = (icon: string, candidates: Iterable<string>) => {
    const set = candidatesByIcon.get(icon) || new Set<string>()
    for (const candidate of candidates) {
      set.add(candidate)
    }
    candidatesByIcon.set(icon, set)
  }
  const entries = Object.values(catalog.entries || {})

  for (const entry of entries) {
    const allowlist = new Set(formatCatalogIconNames(entry.allowlistIcons || {}))

    for (const icon of formatCatalogIconNames(entry.icons)) {
      const recorded = entry.classNames?.[icon] || []
      add(icon, recorded)

      if (!recorded.length || allowlist.has(icon)) {
        add(icon, getBaseIconCandidates(icon, classPrefix))
      }
    }
  }

  for (const icon of formatCatalogIconNames(catalog.icons)) {
    if (!candidatesByIcon.has(icon)) {
      add(icon, getBaseIconCandidates(icon, classPrefix))
    }
  }

  return candidatesByIcon
}

function getBaseIconCandidates(icon: string, classPrefix: string) {
  const separator = icon.indexOf(':')
  const value = `${icon.slice(0, separator)}--${icon.slice(separator + 1)}`

  return [`${classPrefix}-${value}`, `${classPrefix}-[${value}]`]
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
  const usage = getCatalogIconUsage(catalog)

  return Object.entries(icons).map(([prefix, names]) => {
    const iconSetJson = ensureLoadIconSet(prefix, options)
    return iconifyJsonToPreviewSet(prefix, iconSetJson, names, (icon) => {
      const key = `${prefix}:${icon.name}`
      const code = `${options.prefix || 'icon'}-[${prefix}--${icon.name}]`
      const entries = usage.getEntries(key)
      const previewEntries = [
        ...entries,
        ...(usage.global.has(key) ? ['GLOBAL'] : []),
      ]
      const mapped: IconPreviewIcon = {
        ...icon,
        aliases: [`${options.prefix || 'icon'}-${prefix}--${icon.name}`],
        allowlisted: usage.allowlisted.has(key),
        code,
        entries: previewEntries,
        pages: usage.getPages(entries),
        searchText: `${prefix}--${icon.name}`,
        usedClasses: usage.getClassNames(key),
        meta: previewEntries,
      }

      return mapped
    })
  })
}

/**
 * Per-icon usage across catalog entries, keyed by `prefix:name`, built in one
 * pass so the preview does not rescan every entry (and route) for each icon.
 */
function getCatalogIconUsage(catalog: IconcatCatalog) {
  const entries = Object.entries(catalog.entries || {})
  const entriesByIcon = new Map<string, Set<string>>()
  const classNamesByIcon = new Map<string, Set<string>>()
  const global = new Set<string>()
  const allowlisted = new Set<string>()
  const addTo = (map: Map<string, Set<string>>, key: string, values: Iterable<string>) => {
    const set = map.get(key) || new Set<string>()
    for (const value of values) {
      set.add(value)
    }
    map.set(key, set)
  }

  for (const [entryName, entry] of entries) {
    for (const [prefix, names] of Object.entries(entry.icons)) {
      for (const name of names) {
        const key = `${prefix}:${name}`
        addTo(entriesByIcon, key, [entryName])
        if (entry.scope === 'global' || entry.priority) {
          global.add(key)
        }
      }
    }

    for (const [prefix, names] of Object.entries(entry.allowlistIcons || {})) {
      for (const name of names) {
        allowlisted.add(`${prefix}:${name}`)
      }
    }

    for (const [key, classNames] of Object.entries(entry.classNames || {})) {
      addTo(classNamesByIcon, key, classNames)
    }
  }

  // Route -> page entry, and page entry -> the entries its route renders.
  const pageRoutes = getPageModePageRoutes(entries.map(([entryName]) => entryName))
  const routes = getPageModeRoutes(catalog)
  const pagesByEntry = new Map<string, Set<string>>()
  for (const [route, entryName] of Object.entries(pageRoutes)) {
    for (const routeEntry of routes[entryName] || [entryName]) {
      addTo(pagesByEntry, routeEntry, [route])
    }
  }

  return {
    allowlisted,
    global,
    getClassNames: (key: string) => [...classNamesByIcon.get(key) || []].sort(),
    getEntries: (key: string) => [...entriesByIcon.get(key) || []].sort(),
    getPages: (entryNames: string[]) =>
      [...new Set(entryNames.flatMap((entryName) => [...pagesByEntry.get(entryName) || []]))].sort(),
  }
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
  return subtractIndexedCatalogIcons(icons, createCatalogIconIndex(excluded))
}

type CatalogIconIndex = ReadonlyMap<string, ReadonlySet<string>>

/** `prefix -> names`, so a large exclusion set is normalized once, not per subtraction. */
function createCatalogIconIndex(icons: IconCatalogInput): CatalogIconIndex {
  return new Map(
    Object.entries(normalizeCatalogInput(icons))
      .map(([prefix, names]) => [prefix, new Set(names)]),
  )
}

function subtractIndexedCatalogIcons(
  icons: IconCatalogInput,
  excluded: CatalogIconIndex,
) {
  const normalized = normalizeCatalogInput(icons)
  const output: Record<string, string[]> = {}

  for (const [prefix, names] of Object.entries(normalized)) {
    const excludedNames = excluded.get(prefix)
    const remainingNames = excludedNames
      ? names.filter((name) => !excludedNames.has(name))
      : names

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
