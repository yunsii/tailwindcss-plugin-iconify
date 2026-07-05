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
  const catalogSurface = manifest
    ? parseCatalogSurface(fileMap, manifest, artifacts)
    : undefined
  const surfaces = [
    ...(catalogSurface ? [catalogSurface] : []),
    ...jsonSurfaces,
  ]
  if (manifest) {
    applyAllowlistMetadata(surfaces, manifest)
  }
  const iconCount = surfaces.reduce((sum, surface) => sum + surface.icons.length, 0)

  if (!surfaces.length) {
    diagnostics.push({
      severity: 'error',
      message: 'No previewable icons were found. Expected .iconcat/catalog.json or Iconify icons.json files.',
    })
  }

  return {
    artifacts,
    diagnostics,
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
  entries?: Record<string, {
    allowlistIcons?: Record<string, string[]>
    classNames?: Record<string, string[]>
    icons?: Record<string, string[]>
    priority?: boolean
    scope?: 'global' | 'page'
  }>
  icons?: Record<string, string[]>
  version?: number
}

function parseCatalogSurface(
  fileMap: Map<string, ProjectFile>,
  manifest: IconcatManifest,
  artifacts: CssArtifact[],
): IconSurface | undefined {
  const catalogEntry = findFirstFile(fileMap, (path) => path.endsWith('.iconcat/catalog.json'))

  if (!catalogEntry) {
    return undefined
  }

  const catalog = parseJson<IconcatCatalogFile>(catalogEntry.text)

  if (!catalog?.icons) {
    return undefined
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
  const icons: InspectorIcon[] = []

  for (const [prefix, names] of Object.entries(catalog.icons)) {
    for (const name of names) {
      const iconKey = `${prefix}:${name}`
      const classes = [...(classNamesByIcon.get(iconKey) || [])]
      const fallbackClass = `icon-[${prefix}--${name}]`
      const copies = classes.length ? classes : [fallbackClass, `icon-${prefix}--${name}`]
      const preview = findCssIconPreview(previews, createIconPreviewClassCandidates(prefix, name, classes))

      icons.push(createInspectorIcon({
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
        svgImageUri: preview?.uri,
        usedClasses: classes,
      }))
    }
  }

  if (!icons.length) {
    return undefined
  }

  return {
    id: catalogEntry.path,
    icons,
    kind: 'extracted',
    path: catalogEntry.path,
    title: `${manifest.mode || 'generated'} catalog`,
  }
}

function addMapSet(map: Map<string, Set<string>>, key: string, value: string) {
  const values = map.get(key) || new Set<string>()
  values.add(value)
  map.set(key, values)
}

function createCssIconPreviewMap(artifacts: CssArtifact[]) {
  const previews = new Map<string, { colorMode: InspectorIcon['colorMode'], uri: string }>()

  for (const artifact of artifacts) {
    if (!artifact.text) {
      continue
    }

    for (const rule of extractCssRules(artifact.text)) {
      const uri = extractCssImageUri(rule.body)
      if (!uri) {
        continue
      }

      const colorMode = /(?:^|;)\s*--svg\s*:/i.test(rule.body)
        || /(?:^|;)\s*background-color\s*:\s*currentColor\b/i.test(rule.body)
        || /(?:^|;)\s*-?webkit-mask-image\s*:/i.test(rule.body)
        || /(?:^|;)\s*mask-image\s*:/i.test(rule.body)
        ? 'recolorable'
        : 'fixed'

      for (const selector of rule.selector.split(',')) {
        previews.set(selector.trim(), { colorMode, uri })
      }
    }
  }

  return previews
}

function findCssIconPreview(
  previews: Map<string, { colorMode: InspectorIcon['colorMode'], uri: string }>,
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

function extractCssImageUri(body: string) {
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

    return body
      .slice(valueStart, urlEnd)
      .trim()
      .replace(/^['"]|['"]$/g, '')
  }

  return undefined
}

function parsePreviewHtml(
  path: string,
  html: string,
  mode: ProjectInspection['mode'] = 'unknown',
): IconSurface | undefined {
  if (typeof DOMParser === 'undefined') {
    return parsePreviewHtmlFallback(path, html, mode)
  }

  const document = new DOMParser().parseFromString(html, 'text/html')
  const iconSets = [...document.querySelectorAll<HTMLElement>('.icon-set')]
  const icons: InspectorIcon[] = []

  for (const iconSet of iconSets) {
    const prefix = iconSet.dataset.prefix || iconSet.querySelector('h2')?.textContent?.trim()
    if (!prefix) {
      continue
    }

    for (const group of iconSet.querySelectorAll<HTMLElement>('.icon-group')) {
      const label = group.querySelector('.group-heading')?.textContent?.toLowerCase() || ''
      const colorMode = label.includes('fixed') ? 'fixed' : 'recolorable'

      for (const card of group.querySelectorAll<HTMLElement>('.icon-card')) {
        const name = card.dataset.name || ''
        const svg = card.querySelector('.icon-preview svg')?.outerHTML
        const copies = [...card.querySelectorAll<HTMLElement>('[data-copy]')]
          .map((button) => button.dataset.copy)
          .filter(isString)
        const usedClasses = [...card.querySelectorAll('.used-row span')]
          .map((node) => node.textContent?.trim())
          .filter(isString)
        const entries = (card.querySelector('.icon-meta')?.getAttribute('title') || '')
          .split(',')
          .map((entry) => entry.trim())
          .filter(Boolean)
        const pages = (card.dataset.pages || '')
          .split(/\s+/)
          .map((page) => page.trim())
          .filter(Boolean)

        if (!name) {
          continue
        }

        icons.push(createInspectorIcon({
          allowlisted: Boolean(card.querySelector('.badge')),
          colorMode,
          copies: copies.length ? copies : [`icon-[${prefix}--${name}]`, `icon-${prefix}--${name}`],
          entries,
          id: `${path}:${prefix}:${name}`,
          name,
          pages,
          prefix,
          searchText: card.dataset.search || `${prefix}:${name}`,
          source: path,
          svg,
          usedClasses,
        }))
      }
    }
  }

  if (!icons.length) {
    return undefined
  }

  return {
    id: path,
    icons,
    kind: path.includes('figma') ? 'figma' : 'extracted',
    path,
    title: mode === 'unknown' ? 'Icon preview' : `${mode} extracted preview`,
  }
}

function parsePreviewHtmlFallback(
  path: string,
  html: string,
  mode: ProjectInspection['mode'],
): IconSurface | undefined {
  const icons: InspectorIcon[] = []

  for (const iconSetHtml of matchElementsByClass(html, 'section', 'icon-set')) {
    const prefix = readAttribute(iconSetHtml.openTag, 'data-prefix')
      || readTextContent(iconSetHtml.content, 'h2')
    if (!prefix) {
      continue
    }

    for (const groupHtml of matchElementsByClass(iconSetHtml.content, 'section', 'icon-group')) {
      const label = readTextContent(groupHtml.content, 'h3')?.toLowerCase() || ''
      const colorMode = label.includes('fixed') ? 'fixed' : 'recolorable'

      for (const cardHtml of matchElementsByClass(groupHtml.content, 'article', 'icon-card')) {
        const name = readAttribute(cardHtml.openTag, 'data-name') || ''
        const svg = matchFirstElement(cardHtml.content, 'svg')?.full
        const copies = matchElementsByAttribute(cardHtml.content, 'button', 'data-copy')
          .map((button) => readAttribute(button.openTag, 'data-copy'))
          .filter(isString)
        const usedClasses = matchElements(cardHtml.content, 'span')
          .map((span) => stripHtml(span.content).trim())
          .filter(isString)
        const entries = (matchElementsByClass(cardHtml.content, 'div', 'icon-meta')[0]
          ? readAttribute(matchElementsByClass(cardHtml.content, 'div', 'icon-meta')[0]!.openTag, 'title')
          : '')
          ?.split(',')
          .map((entry) => entry.trim())
          .filter(Boolean) || []
        const pages = (readAttribute(cardHtml.openTag, 'data-pages') || '')
          .split(/\s+/)
          .map((page) => page.trim())
          .filter(Boolean)

        if (!name) {
          continue
        }

        icons.push(createInspectorIcon({
          allowlisted: /class=["'][^"']*\bbadge\b/.test(cardHtml.content),
          colorMode,
          copies: copies.length ? copies : [`icon-[${prefix}--${name}]`, `icon-${prefix}--${name}`],
          entries,
          id: `${path}:${prefix}:${name}`,
          name,
          pages,
          prefix,
          searchText: readAttribute(cardHtml.openTag, 'data-search') || `${prefix}:${name}`,
          source: path,
          svg,
          usedClasses,
        }))
      }
    }
  }

  if (!icons.length) {
    return undefined
  }

  return {
    id: path,
    icons,
    kind: path.includes('figma') ? 'figma' : 'extracted',
    path,
    title: mode === 'unknown' ? 'Icon preview' : `${mode} extracted preview`,
  }
}

export function parseIconifyJson(path: string, text: string): IconSurface | undefined {
  const iconSet = parseJson<IconifyJson>(text)
  if (!iconSet?.prefix || !iconSet.icons) {
    return undefined
  }

  const prefix = iconSet.prefix
  const icons = Object.entries(iconSet.icons).map(([name, icon]) => {
    const body = icon.body || ''
    const svg = createIconifySvg(iconSet, name)
    return createInspectorIcon({
      allowlisted: false,
      colorMode: hasHardCodedColor(body) ? 'fixed' : 'recolorable',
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
    icons,
    kind: path.includes('figma') ? 'figma' : 'local',
    path,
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

function hasHardCodedColor(body: string) {
  return /(?:fill|stroke|stop-color)="(?!none|currentColor)[^"]+"/i.test(body)
    || /url\(#/i.test(body)
}

function isString(value: string | undefined): value is string {
  return Boolean(value)
}

function matchElementsByClass(html: string, tag: string, className: string) {
  return matchElements(html, tag)
    .filter((element) =>
      new RegExp(`\\b${escapeRegExp(className)}\\b`).test(readAttribute(element.openTag, 'class') || ''))
}

function matchElementsByAttribute(html: string, tag: string, attribute: string) {
  return matchElements(html, tag)
    .filter((element) => readAttribute(element.openTag, attribute) !== undefined)
}

function matchElements(html: string, tag: string) {
  const elements: Array<{ content: string, full: string, openTag: string }> = []
  const tagPattern = new RegExp(`<\\/?${tag}\\b[^>]*>`, 'gi')
  let match = tagPattern.exec(html)

  while (match) {
    const openTag = match[0]
    if (openTag.startsWith('</')) {
      match = tagPattern.exec(html)
      continue
    }

    const startIndex = match.index
    let depth = 1
    let closeMatch = tagPattern.exec(html)

    while (closeMatch) {
      const tagText = closeMatch[0]
      depth += tagText.startsWith('</') ? -1 : 1
      if (depth === 0) {
        const full = html.slice(startIndex, tagPattern.lastIndex)
        elements.push({
          content: html.slice(startIndex + openTag.length, closeMatch.index),
          full,
          openTag,
        })
        break
      }
      closeMatch = tagPattern.exec(html)
    }
    match = tagPattern.exec(html)
  }

  return elements
}

function matchFirstElement(html: string, tag: string) {
  return matchElements(html, tag)[0]
}

function readAttribute(tag: string, name: string) {
  const escapedName = escapeRegExp(name)
  const match = tag.match(new RegExp(`\\s${escapedName}=(["'])([\\s\\S]*?)\\1`, 'i'))
  return match?.[2]
}

function readTextContent(html: string, tag: string) {
  const element = matchFirstElement(html, tag)
  return element ? stripHtml(element.content).trim() : undefined
}

function stripHtml(html: string) {
  return html.replace(/<[^>]*>/g, '')
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function toSvgDataUri(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

export function createIconifySvg(iconSet: IconifyJson, name: string) {
  const icon = iconSet.icons?.[name]
  if (!icon?.body) {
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
