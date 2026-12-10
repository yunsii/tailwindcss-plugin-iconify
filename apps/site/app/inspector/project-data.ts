import { getIconsCSSData } from '@iconify/utils/lib/css/icons'

import type { IconifyJSON } from '@iconify/types'

import type {
  BrowserDirectoryHandle,
  CssArtifact,
  IconcatManifest,
  IconCssRule,
  IconifyJson,
  IconSurface,
  InspectorDiagnostic,
  InspectorIcon,
  ManifestFile,
  PageUsage,
  ProjectFile,
  ProjectFileReadResult,
  ProjectInspection,
} from './types'

const DEFAULT_MAX_FILE_SIZE = 1_500_000
const CATALOG_MAX_FILE_SIZE = 12_000_000
const ROOT_PROJECT_FILES = [
  'package.json',
  'iconcat.config.ts',
  'iconcat.config.js',
  'tailwind.config.ts',
  'tailwind.config.js',
]
const ICONCAT_FILES = [
  '.iconcat/manifest.json',
  '.iconcat/catalog.json',
]

export async function readDirectoryFiles(root: BrowserDirectoryHandle): Promise<ProjectFileReadResult> {
  const files = new Map<string, ProjectFile>()
  const diagnostics: InspectorDiagnostic[] = []

  for (const path of [...ROOT_PROJECT_FILES, ...ICONCAT_FILES]) {
    const file = await readProjectFile(root, path, diagnostics)
    if (file) {
      files.set(file.path, file)
    }
  }

  const manifestFile = files.get('.iconcat/manifest.json')
  const manifest = manifestFile ? parseJson<IconcatManifest>(manifestFile.text) : undefined

  for (const path of getManifestCssPaths(manifest)) {
    if (!files.has(path)) {
      const file = await readProjectFile(root, path, diagnostics)
      if (file) {
        files.set(file.path, file)
      }
    }
  }

  return {
    diagnostics,
    files: [...files.values()],
  }
}

async function readProjectFile(
  root: BrowserDirectoryHandle,
  path: string,
  diagnostics: InspectorDiagnostic[],
): Promise<ProjectFile | undefined> {
  try {
    const handle = await getFileHandle(root, path)
    if (!handle) {
      return undefined
    }

    const file = await handle.getFile()
    const maxSize = getMaxFileSize(path)
    if (file.size > maxSize) {
      diagnostics.push({
        severity: 'warning',
        message: `${path} is larger than ${formatSize(maxSize)} and was skipped.`,
      })
      return undefined
    }

    const text = await file.text()
    return {
      gzipBytes: path.endsWith('.css') ? await gzipTextSize(text) : undefined,
      path,
      size: file.size,
      text,
    }
  } catch {
    return undefined
  }
}

function getMaxFileSize(path: string) {
  return path.endsWith('.iconcat/catalog.json') ? CATALOG_MAX_FILE_SIZE : DEFAULT_MAX_FILE_SIZE
}

function formatSize(bytes: number) {
  return bytes >= 1_000_000 ? `${Math.round(bytes / 1_000_000)} MB` : `${Math.round(bytes / 1_000)} KB`
}

async function getFileHandle(root: BrowserDirectoryHandle, path: string) {
  const parts = normalizePath(path).split('/').filter(Boolean)
  let directory = root

  for (const [index, part] of parts.entries()) {
    const isFile = index === parts.length - 1
    const handle = await findChildHandle(directory, part)
    if (!handle) {
      return undefined
    }
    if (isFile) {
      return handle.kind === 'file' ? handle : undefined
    }
    if (handle.kind !== 'directory') {
      return undefined
    }
    directory = handle
  }

  return undefined
}

async function findChildHandle(directory: BrowserDirectoryHandle, name: string) {
  for await (const [childName, handle] of directory.entries()) {
    if (childName === name) {
      return handle
    }
  }

  return undefined
}

function getManifestCssPaths(manifest: IconcatManifest | undefined) {
  const files = new Set<string>()
  const collect = (file: ManifestFile | undefined) => {
    if (file?.file) {
      files.add(normalizePath(`.iconcat/${file.file}`))
    }
  }

  collect(manifest)
  Object.values(manifest?.files || {}).forEach(collect)
  manifest?.global?.forEach(collect)
  Object.values(manifest?.pages || {}).flat().forEach(collect)
  Object.values(manifest?.allowlist?.files || {}).flat().forEach(collect)

  return [...files]
}

async function gzipTextSize(text: string) {
  if (typeof CompressionStream === 'undefined') {
    return undefined
  }

  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))
  const buffer = await new Response(stream).arrayBuffer()
  return buffer.byteLength
}

export function inspectProjectFiles(name: string, files: ProjectFile[]): ProjectInspection {
  const fileMap = new Map(files.map((file) => [normalizePath(file.path), {
    ...file,
    path: normalizePath(file.path),
  }]))
  const manifestEntry = findFirstFile(fileMap, (path) => path.endsWith('.iconcat/manifest.json'))
  const manifest = manifestEntry ? parseJson<IconcatManifest>(manifestEntry.text) : undefined
  const catalogEntry = findFirstFile(fileMap, (path) => path.endsWith('.iconcat/catalog.json'))
  const diagnostics: InspectorDiagnostic[] = []
  const generateCommand = detectGenerateCommand(fileMap)

  if (!manifest) {
    diagnostics.push({
      severity: 'warning',
      message: 'No .iconcat/manifest.json found. Generate Iconcat artifacts locally before using project preview.',
    })
  }

  if (!catalogEntry) {
    diagnostics.push({
      severity: manifest ? 'warning' : 'info',
      message: 'No .iconcat/catalog.json found. Regenerate .iconcat output before using project icon preview.',
    })
  }

  if (!manifest && findFirstFile(fileMap, (path) => /(?:^|\/)(?:iconcat|tailwind)\.config\.[jt]s$/.test(path))) {
    diagnostics.push({
      severity: 'info',
      message: 'Config files were found, but the browser inspector does not execute JS or TS config. It only reads generated artifacts.',
    })
  }

  const artifacts = manifest && manifestEntry
    ? readManifestArtifacts(manifest, dirname(manifestEntry.path), fileMap)
    : []
  const pages = manifest
    ? readManifestPages(manifest, artifacts)
    : []
  const jsonSurfaces = [...fileMap.entries()]
    .filter(([path]) => path.endsWith('icons.json'))
    .map(([path, file]) => parseIconifyJson(path, file.text))
    .filter((surface): surface is IconSurface => Boolean(surface))
  const catalogSurfaces = manifest
    ? parseCatalogSurfaces(fileMap, manifest, artifacts)
    : []
  const surfaces = [
    ...catalogSurfaces,
    ...jsonSurfaces,
  ]
  if (manifest) {
    applyAllowlistMetadata(surfaces, manifest)
  }
  const iconCount = surfaces
    .filter((surface) => surface.scope === 'extracted')
    .reduce((sum, surface) => sum + surface.icons.length, 0)

  if (!surfaces.length) {
    diagnostics.push({
      severity: 'error',
      message: 'No previewable icons were found. Expected .iconcat/catalog.json or Iconify icons.json files.',
    })
  }

  const catalogDiagnostics = catalogEntry
    ? parseCatalogDiagnostics(catalogEntry.text)
    : []

  return {
    artifacts,
    diagnostics: [...diagnostics, ...catalogDiagnostics],
    filesRead: files.length,
    generateCommand,
    iconCount,
    mode: manifest?.mode || 'unknown',
    name,
    pages,
    surfaces,
  }
}

interface IconcatCatalogFile {
  diagnostics?: Array<{
    column?: number
    file?: string
    line?: number
    message: string
    severity: 'error' | 'warning'
  }>
  entries?: Record<string, {
    allowlistIcons?: Record<string, string[]>
    classNames?: Record<string, string[]>
    icons?: Record<string, string[]>
    priority?: boolean
    scope?: 'global' | 'page'
  }>
  iconSets?: Record<string, {
    count?: number
    icons?: IconifyJson
    path?: string
    source?: 'figma' | 'iconify' | 'local'
  }>
  icons?: Record<string, string[]>
  version?: number
}

function parseCatalogDiagnostics(text: string): InspectorDiagnostic[] {
  const catalog = parseJson<IconcatCatalogFile>(text)

  return (catalog?.diagnostics || []).map((diagnostic) => {
    const unknownIcon = /^Unknown icon "([^"]+)" was ignored\.$/.exec(diagnostic.message)?.[1]

    return {
      code: unknownIcon ? 'unknown-icon' : undefined,
      column: diagnostic.column,
      file: diagnostic.file,
      icon: unknownIcon,
      line: diagnostic.line,
      message: [
        diagnostic.message,
        diagnostic.file ? `(${diagnostic.file}${formatDiagnosticLocation(diagnostic)})` : '',
      ].filter(Boolean).join(' '),
      severity: diagnostic.severity,
    }
  })
}

function formatDiagnosticLocation(diagnostic: { column?: number, line?: number }) {
  if (diagnostic.line === undefined) {
    return ''
  }

  return diagnostic.column === undefined
    ? `:${diagnostic.line}`
    : `:${diagnostic.line}:${diagnostic.column}`
}

function parseCatalogSurfaces(
  fileMap: Map<string, ProjectFile>,
  manifest: IconcatManifest,
  artifacts: CssArtifact[],
): IconSurface[] {
  const catalogEntry = findFirstFile(fileMap, (path) => path.endsWith('.iconcat/catalog.json'))

  if (!catalogEntry) {
    return []
  }

  const catalog = parseJson<IconcatCatalogFile>(catalogEntry.text)

  if (!catalog?.icons) {
    return []
  }

  const classNamesByIcon = new Map<string, Set<string>>()
  const entriesByIcon = new Map<string, Set<string>>()
  const pagesByIcon = new Map<string, Set<string>>()
  const deferredIcons = new Set<string>()
  const priorityIcons = new Set<string>()

  for (const [entryName, entry] of Object.entries(catalog.entries || {})) {
    const route = routeForEntry(manifest, entryName)
    const iconKeys = new Set<string>()

    for (const iconKey of Object.keys(entry.classNames || {})) {
      iconKeys.add(iconKey)
      for (const className of entry.classNames?.[iconKey] || []) {
        addMapSet(classNamesByIcon, iconKey, className)
      }
    }

    for (const [prefix, names] of Object.entries(entry.icons || {})) {
      names.forEach((name) => iconKeys.add(`${prefix}:${name}`))
    }

    for (const [prefix, names] of Object.entries(entry.allowlistIcons || {})) {
      for (const name of names) {
        const iconKey = `${prefix}:${name}`
        iconKeys.add(iconKey)
        deferredIcons.add(iconKey)
      }
    }

    for (const iconKey of iconKeys) {
      addMapSet(entriesByIcon, iconKey, entryName)
      addMapSet(pagesByIcon, iconKey, entry.priority || entry.scope === 'global' ? 'global' : route)
      if (entry.priority || entry.scope === 'global') {
        priorityIcons.add(iconKey)
      }
    }
  }

  for (const iconKey of Object.keys(manifest.allowlist?.icons || {})) {
    deferredIcons.add(iconKey)
  }

  const previews = createCssIconPreviewMap(artifacts)
  const iconsBySurface = new Map<IconSurface['kind'], InspectorIcon[]>([
    ['figma', []],
    ['local', []],
    ['third-party', []],
  ])

  for (const [prefix, names] of Object.entries(catalog.icons)) {
    const surfaceKind = getCatalogIconSurfaceKind(catalog, prefix)
    for (const name of names) {
      const iconKey = `${prefix}:${name}`
      const classes = [...(classNamesByIcon.get(iconKey) || [])]
      const fallbackClass = `icon-[${prefix}--${name}]`
      const copies = classes.length ? classes : [fallbackClass, `icon-${prefix}--${name}`]
      const preview = findCssIconPreview(previews, createIconPreviewClassCandidates(prefix, name, classes))

      iconsBySurface.get(surfaceKind)?.push(createInspectorIcon({
        allowlisted: deferredIcons.has(iconKey),
        colorMode: preview?.colorMode || 'unknown',
        copies,
        entries: [...(entriesByIcon.get(iconKey) || [])],
        id: `${catalogEntry.path}:${prefix}:${name}`,
        name,
        pages: [...(pagesByIcon.get(iconKey) || (priorityIcons.has(iconKey) ? new Set(['global']) : new Set()))],
        prefix,
        searchText: `${name} ${prefix}:${name} ${copies.join(' ')}`,
        source: catalogEntry.path,
        svgImageValue: preview?.imageValue,
        svgImageUri: preview?.uri,
        usedClasses: classes,
      }))
    }
  }

  const surfaces = ([
    ['figma', 'figma catalog'],
    ['third-party', 'third-party catalog'],
    ['local', 'local catalog'],
  ] as const)
    .map(([kind, title]) => ({
      id: `${catalogEntry.path}:${kind}`,
      icons: iconsBySurface.get(kind) || [],
      kind,
      path: catalogEntry.path,
      scope: 'extracted' as const,
      title,
    }))
    .filter((surface) => surface.icons.length)

  return [
    ...surfaces,
    ...parseCatalogIconSetSurfaces(catalogEntry.path, catalog),
  ]
}

function parseCatalogIconSetSurfaces(
  catalogPath: string,
  catalog: IconcatCatalogFile,
): IconSurface[] {
  return Object.entries(catalog.iconSets || {})
    .map(([prefix, metadata]) => {
      if ((metadata.source !== 'figma' && metadata.source !== 'local') || !metadata.icons) {
        return undefined
      }

      return parseIconifyJson(
        metadata.path || `${catalogPath}:${prefix}`,
        JSON.stringify(metadata.icons),
        {
          kind: metadata.source,
          scope: 'library',
        },
      )
    })
    .filter((surface): surface is IconSurface => Boolean(surface))
}

function getCatalogIconSurfaceKind(
  catalog: IconcatCatalogFile,
  prefix: string,
): IconSurface['kind'] {
  const source = catalog.iconSets?.[prefix]?.source
  if (source === 'figma') {
    return 'figma'
  }
  if (source === 'iconify') {
    return 'third-party'
  }
  return 'local'
}

function addMapSet(map: Map<string, Set<string>>, key: string, value: string) {
  const values = map.get(key) || new Set<string>()
  values.add(value)
  map.set(key, values)
}

function createCssIconPreviewMap(artifacts: CssArtifact[]) {
  const previews = new Map<string, { colorMode: InspectorIcon['colorMode'], imageValue: string, uri: string }>()

  for (const artifact of artifacts) {
    if (!artifact.text) {
      continue
    }

    for (const rule of extractCssRules(artifact.text)) {
      const imageValue = extractCssImageValue(rule.body)
      if (!imageValue) {
        continue
      }

      const colorMode = getCssIconColorMode(rule.body, imageValue)

      for (const selector of rule.selector.split(',')) {
        previews.set(selector.trim(), {
          colorMode,
          imageValue,
          uri: extractUriFromCssImageValue(imageValue) || imageValue,
        })
      }
    }
  }

  return previews
}

function findCssIconPreview(
  previews: Map<string, { colorMode: InspectorIcon['colorMode'], imageValue: string, uri: string }>,
  classNames: string[],
) {
  for (const className of classNames) {
    const preview = previews.get(`.${escapeCssClassName(className)}`)
      || previews.get(`.${className}`)
    if (preview) {
      return preview
    }
  }

  return undefined
}

function getCssIconColorMode(body: string, imageValue: string): InspectorIcon['colorMode'] {
  if (/(?:^|;)\s*background-image\s*:/i.test(body)) {
    return 'fixed'
  }

  return /(?:^|;)\s*background-color\s*:\s*currentColor\b/i.test(body)
    || /(?:^|;)\s*-?webkit-mask-image\s*:/i.test(body)
    || /(?:^|;)\s*mask-image\s*:/i.test(body)
    || imageValue.includes('data:image/svg+xml')
    ? 'recolorable'
    : 'unknown'
}

function getIconifyJsonColorMode(iconSet: IconifyJSON, name: string): InspectorIcon['colorMode'] {
  const cssData = getIconsCSSData(iconSet, [name])
  const commonRules = cssData.common?.rules || cssData.css[0]?.rules
  if (!commonRules) {
    return 'unknown'
  }

  const body = Object.entries(commonRules)
    .map(([key, value]) => `${key}: ${value};`)
    .join(' ')
  const imageValue = commonRules['background-image']
    || commonRules['mask-image']
    || commonRules['-webkit-mask-image']
    || ''

  return getCssIconColorMode(body, imageValue)
}

function createIconPreviewClassCandidates(prefix: string, name: string, classNames: string[]) {
  const iconValue = `${prefix}--${name}`
  const candidates = new Set<string>()
  const add = (className: string) => {
    if (className) {
      candidates.add(className)
    }
  }

  for (const className of classNames) {
    add(className)
    const baseClassName = stripTailwindVariantPrefixes(className)
    add(baseClassName)

    if (baseClassName.includes(`[${iconValue}]`)) {
      add(baseClassName)
      continue
    }

    const staticSuffix = `-${iconValue}`
    if (baseClassName.endsWith(staticSuffix)) {
      const classPrefix = baseClassName.slice(0, -staticSuffix.length)
      add(`${classPrefix}-[${iconValue}]`)
    }
  }

  add(`icon-[${iconValue}]`)
  add(`icon-${iconValue}`)

  return [...candidates]
}

function stripTailwindVariantPrefixes(className: string) {
  let bracketDepth = 0
  let lastSeparatorIndex = -1

  for (const [index, character] of [...className].entries()) {
    if (character === '[') {
      bracketDepth += 1
    } else if (character === ']') {
      bracketDepth = Math.max(0, bracketDepth - 1)
    } else if (character === ':' && bracketDepth === 0) {
      lastSeparatorIndex = index
    }
  }

  return lastSeparatorIndex === -1 ? className : className.slice(lastSeparatorIndex + 1)
}

function extractCssImageValue(body: string) {
  if (typeof document !== 'undefined') {
    const declaration = document.createElement('div').style
    declaration.cssText = body
    const value = declaration.getPropertyValue('--svg')
      || declaration.backgroundImage
      || declaration.webkitMaskImage
      || declaration.maskImage

    if (value && value !== 'none') {
      return value
    }
  }

  const propertyNames = ['--svg', 'background-image', '-webkit-mask-image', 'mask-image']

  for (const propertyName of propertyNames) {
    const propertyIndex = body.toLowerCase().indexOf(propertyName)
    if (propertyIndex === -1) {
      continue
    }

    const urlStart = body.indexOf('url(', propertyIndex)
    if (urlStart === -1) {
      continue
    }

    const valueStart = urlStart + 'url('.length
    const urlEnd = body.indexOf(')', valueStart)
    if (urlEnd === -1) {
      continue
    }

    const uri = body
      .slice(valueStart, urlEnd)
      .trim()
      .replace(/^['"]|['"]$/g, '')
    return `url("${uri}")`
  }

  return undefined
}

function extractUriFromCssImageValue(value: string) {
  const match = /^url\((.*)\)$/.exec(value.trim())
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, '')
}

export function parseIconifyJson(
  path: string,
  text: string,
  options: {
    kind?: IconSurface['kind']
    scope?: IconSurface['scope']
  } = {},
): IconSurface | undefined {
  const iconSet = parseJson<IconifyJson>(text)
  if (!iconSet?.prefix || !iconSet.icons) {
    return undefined
  }

  const icons = Object.fromEntries(
    Object.entries(iconSet.icons)
      .filter((entry): entry is [string, { body: string, height?: number, width?: number }] => Boolean(entry[1].body)),
  )
  const normalizedIconSet: IconifyJSON = {
    height: iconSet.height,
    icons,
    prefix: iconSet.prefix,
    width: iconSet.width,
  }
  const prefix = normalizedIconSet.prefix
  const inspectorIcons = Object.entries(normalizedIconSet.icons).map(([name, icon]) => {
    const body = icon.body
    const svg = createIconifySvg(normalizedIconSet, name)
    return createInspectorIcon({
      allowlisted: false,
      colorMode: getIconifyJsonColorMode(normalizedIconSet, name),
      copies: [`icon-[${prefix}--${name}]`, `icon-${prefix}--${name}`],
      entries: [],
      id: `${path}:${prefix}:${name}`,
      name,
      pages: [],
      prefix,
      searchText: `${name} ${prefix}:${name} icon-[${prefix}--${name}]`,
      source: path,
      svg,
      usedClasses: [],
    })
  })

  return {
    id: path,
    icons: inspectorIcons,
    kind: options.kind || (path.includes('figma') ? 'figma' : 'local'),
    path,
    scope: options.scope || 'library',
    title: prefix,
  }
}

function readManifestArtifacts(
  manifest: IconcatManifest,
  manifestDirectory: string,
  fileMap: Map<string, ProjectFile>,
): CssArtifact[] {
  const artifacts: CssArtifact[] = []

  if (manifest.file) {
    artifacts.push(readCssArtifact('catalog', manifest.file, manifest, manifestDirectory, fileMap))
  }

  for (const [label, file] of Object.entries(manifest.files || {})) {
    if (file.file) {
      artifacts.push(readCssArtifact(label, file.file, file, manifestDirectory, fileMap))
    }
  }

  for (const file of manifest.global || []) {
    if (file.file) {
      artifacts.push(readCssArtifact(file.priority ? 'global priority' : 'global', file.file, file, manifestDirectory, fileMap))
    }
  }

  for (const [entry, files] of Object.entries(manifest.pages || {})) {
    const route = routeForEntry(manifest, entry)
    for (const file of files) {
      if (file.file) {
        artifacts.push({
          ...readCssArtifact(route, file.file, file, manifestDirectory, fileMap),
          pages: [route],
        })
      }
    }
  }

  for (const [entry, files] of Object.entries(manifest.allowlist?.files || {})) {
    const route = routeForEntry(manifest, entry)
    for (const file of files) {
      if (file.file) {
        artifacts.push({
          ...readCssArtifact(`allowlist ${route}`, file.file, file, manifestDirectory, fileMap),
          deferred: true,
          pages: [route],
        })
      }
    }
  }

  return artifacts
}

function applyAllowlistMetadata(surfaces: IconSurface[], manifest: IconcatManifest) {
  const allowlistedIcons = new Set(Object.keys(manifest.allowlist?.icons || {}))

  if (!allowlistedIcons.size) {
    return
  }

  for (const surface of surfaces) {
    for (const icon of surface.icons) {
      if (allowlistedIcons.has(`${icon.prefix}:${icon.name}`)) {
        icon.allowlisted = true
        icon.deferred = true
      }
    }
  }
}

function readManifestPages(
  manifest: IconcatManifest,
  artifacts: CssArtifact[],
): PageUsage[] {
  return Object.entries(manifest.pageRoutes || {})
    .map(([route, entry]) => ({
      entry,
      files: artifacts.filter((artifact) =>
        artifact.label.startsWith('global') || artifact.pages?.includes(route)),
      route,
    }))
}

function readCssArtifact(
  label: string,
  fileName: string,
  metadata: ManifestFile,
  manifestDirectory: string,
  fileMap: Map<string, ProjectFile>,
): CssArtifact {
  const file = normalizePath(`${manifestDirectory}/${fileName}`)
  const projectFile = fileMap.get(file)
  return {
    bytes: projectFile?.size,
    file,
    gzipBytes: projectFile?.gzipBytes,
    hash: metadata.hash,
    href: metadata.href,
    icons: metadata.icons,
    label,
    priority: metadata.priority,
    text: projectFile?.text,
  }
}

export function findArtifactForPage(route: string, inspection: ProjectInspection): CssArtifact | undefined {
  if (route !== 'all') {
    const page = inspection.pages.find((candidate) => candidate.route === route)
    return page?.files.find((artifact) => artifact.pages?.includes(route))
      || page?.files.find((artifact) => artifact.priority)
      || page?.files[0]
  }

  return inspection.artifacts.find((artifact) => artifact.priority)
    || inspection.artifacts.find((artifact) => artifact.label === 'global')
    || inspection.artifacts[0]
}

export function findIconCssRules(icon: InspectorIcon, artifacts: CssArtifact[]): IconCssRule[] {
  const classNames = createIconPreviewClassCandidates(icon.prefix, icon.name, [...icon.copies, ...icon.usedClasses])
  const selectorFragments = classNames.flatMap((className) => [
    `.${className}`,
    `.${escapeCssClassName(className)}`,
  ])
  const rules: IconCssRule[] = []

  for (const artifact of artifacts) {
    if (!artifact.text) {
      continue
    }

    for (const rule of extractCssRules(artifact.text)) {
      if (selectorFragments.some((fragment) => rule.selector.includes(fragment))) {
        rules.push({
          artifact,
          css: `${rule.selector}{${rule.body}}`,
        })
      }
    }
  }

  return rules
}

function extractCssRules(css: string) {
  const rules: Array<{ body: string, selector: string }> = []
  const rulePattern = /([^{}]+)\{([^{}]*)\}/g

  for (const match of css.matchAll(rulePattern)) {
    const selector = match[1]?.trim()
    const body = match[2]?.trim()
    if (selector && body) {
      rules.push({ body, selector })
    }
  }

  return rules
}

function escapeCssClassName(className: string) {
  return className.replace(/[^\w-]/g, (character) => `\\${character}`)
}

function routeForEntry(manifest: IconcatManifest, entry: string) {
  return Object.entries(manifest.pageRoutes || {})
    .find(([, pageEntry]) => pageEntry === entry)?.[0] || entry
}

function detectGenerateCommand(fileMap: Map<string, ProjectFile>) {
  const packageJson = parseJson<{ scripts?: Record<string, string> }>(fileMap.get('package.json')?.text || '')
  const scripts = packageJson?.scripts || {}
  const scriptName = Object.keys(scripts)
    .find((name) => name === 'extract' || name.includes('iconcat'))

  return scriptName ? `pnpm run ${scriptName}` : 'pnpm iconcat extract'
}

export function parseJson<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

function findFirstFile(
  fileMap: Map<string, ProjectFile>,
  predicate: (path: string) => boolean,
) {
  for (const [path, file] of fileMap) {
    if (predicate(path)) {
      return file
    }
  }
  return undefined
}

function dirname(path: string) {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

export function normalizePath(path: string) {
  return path.replaceAll('\\', '/').replace(/^\/+/, '')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function toSvgDataUri(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function createIconifySvg(iconSet: IconifyJSON, name: string) {
  const icon = iconSet.icons[name]
  if (!icon) {
    return undefined
  }

  const width = icon.width || iconSet.width || 24
  const height = icon.height || iconSet.height || 24
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${icon.body}</svg>`
}

export function createInspectorIcon(icon: Omit<InspectorIcon, 'deferred' | 'searchIndex' | 'svgDataUri'>): InspectorIcon {
  return {
    deferred: false,
    ...icon,
    searchIndex: [
      icon.name,
      icon.prefix,
      icon.searchText,
      icon.source,
      ...icon.copies,
      ...icon.usedClasses,
      ...icon.entries,
      ...icon.pages,
    ].join(' ').toLowerCase(),
    svgDataUri: icon.svg ? toSvgDataUri(icon.svg) : undefined,
  }
}
