'use client'

import { startTransition, useMemo, useState } from 'react'

interface BrowserDirectoryHandle {
  entries: () => AsyncIterableIterator<[string, BrowserFileHandle | BrowserDirectoryHandle]>
  kind: 'directory'
  name: string
}

interface BrowserFileHandle {
  getFile: () => Promise<File>
  kind: 'file'
  name: string
}

interface ProjectFile {
  path: string
  text: string
}

interface InspectorDiagnostic {
  message: string
  severity: 'error' | 'info' | 'warning'
}

interface CssArtifact {
  file: string
  hash?: string
  href?: string
  icons?: number
  label: string
  pages?: string[]
  priority?: boolean
  text?: string
}

interface InspectorIcon {
  allowlisted: boolean
  colorMode: 'fixed' | 'recolorable' | 'unknown'
  copies: string[]
  entries: string[]
  id: string
  name: string
  pages: string[]
  prefix: string
  searchText: string
  source: string
  svg?: string
  usedClasses: string[]
}

interface IconSurface {
  id: string
  icons: InspectorIcon[]
  kind: 'extracted' | 'figma' | 'local'
  path: string
  title: string
}

interface PageUsage {
  entry: string
  files: CssArtifact[]
  route: string
}

interface ProjectInspection {
  artifacts: CssArtifact[]
  diagnostics: InspectorDiagnostic[]
  filesRead: number
  generateCommand: string
  iconCount: number
  mode: 'catalog' | 'global' | 'page' | 'unknown'
  name: string
  pages: PageUsage[]
  surfaces: IconSurface[]
}

interface IconifyJson {
  height?: number
  icons?: Record<string, {
    body?: string
    height?: number
    width?: number
  }>
  prefix?: string
  width?: number
}

interface ManifestFile {
  file?: string
  hash?: string
  href?: string
  icons?: number
  priority?: boolean
}

interface IconcatManifest {
  file?: string
  files?: Record<string, ManifestFile>
  global?: ManifestFile[]
  hash?: string
  href?: string
  icons?: number
  mode?: 'catalog' | 'global' | 'page'
  pageRoutes?: Record<string, string>
  pages?: Record<string, ManifestFile[]>
}

const SKIPPED_DIRECTORIES = new Set([
  '.git',
  '.next',
  '.turbo',
  'coverage',
  'dist',
  'node_modules',
])

const MAX_READ_FILES = 900
const MAX_FILE_SIZE = 1_500_000

const demoFiles: ProjectFile[] = [
  {
    path: 'package.json',
    text: JSON.stringify({
      scripts: {
        extract: 'iconcat extract',
      },
    }, null, 2),
  },
  {
    path: 'iconcat.config.ts',
    text: 'export default defineIconcatConfig({ entries: [{ name: "src/app/page.tsx", file: "src/app/page.tsx" }] })',
  },
  {
    path: '.iconcat/manifest.json',
    text: JSON.stringify({
      version: 1,
      mode: 'page',
      global: [
        {
          file: 'iconcat.global.css',
          hash: 'global',
          href: '/assets/iconcat.global.css',
          icons: 1,
          priority: true,
        },
      ],
      pages: {
        'src/app/page.tsx': [
          {
            file: 'iconcat.home.css',
            hash: 'home',
            href: '/assets/iconcat.home.css',
            icons: 2,
          },
        ],
        'src/app/settings/page.tsx': [
          {
            file: 'iconcat.settings.css',
            hash: 'settings',
            href: '/assets/iconcat.settings.css',
            icons: 2,
          },
        ],
      },
      pageRoutes: {
        '/': 'src/app/page.tsx',
        '/settings': 'src/app/settings/page.tsx',
      },
      icons: 5,
    }, null, 2),
  },
  {
    path: '.iconcat/iconcat.global.css',
    text: '.icon-[local-demo--settings-gear]{--svg:url("data:image/svg+xml,%3Csvg%3E%3C/svg%3E");}',
  },
  {
    path: '.iconcat/iconcat.home.css',
    text: '.icon-[local-demo--chart-line],.icon-[local-demo--brand-badge]{display:inline-block;}',
  },
  {
    path: '.iconcat/iconcat.settings.css',
    text: '.icon-[local-demo--layer-stack],.icon-[local-demo--palette-fixed]{display:inline-block;}',
  },
  {
    path: '.iconcat/icons.html',
    text: createDemoPreviewHtml(),
  },
  {
    path: 'figma/figma-demo/icons.json',
    text: JSON.stringify({
      prefix: 'figma-demo',
      width: 24,
      height: 24,
      icons: {
        'copy-document': {
          body: '<path fill="none" stroke="currentColor" stroke-width="2" d="M8 7h10v10H8zM4 3h10v4H8v8H4z"/>',
        },
        'figma-brand-hardcoded-fill': {
          body: '<rect width="24" height="24" fill="#0ea5e9" rx="6"/><path fill="#fff" d="M7 7h10v4H7z"/><path fill="#f97316" d="M7 13h6v5H7z"/>',
        },
      },
    }, null, 2),
  },
  {
    path: 'icons/local-demo/icons.json',
    text: JSON.stringify({
      prefix: 'local-demo',
      width: 24,
      height: 24,
      icons: {
        'chart-line': {
          body: '<path fill="none" stroke="currentColor" stroke-width="2" d="M4 18h16M6 15l4-4 3 3 5-7"/>',
        },
        'palette-fixed': {
          body: '<circle cx="12" cy="12" r="10" fill="#f97316"/><circle cx="9" cy="10" r="2" fill="#fff"/><circle cx="15" cy="14" r="2" fill="#2563eb"/>',
        },
      },
    }, null, 2),
  },
]

export function ProjectInspector() {
  const [inspection, setInspection] = useState<ProjectInspection>(() => createDemoInspection())
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedKind, setSelectedKind] = useState('all')
  const [selectedPage, setSelectedPage] = useState('all')
  const [error, setError] = useState<string>()
  const directoryPickerSupported = typeof window !== 'undefined'
    && 'showDirectoryPicker' in window

  const visibleIcons = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return inspection.surfaces
      .filter((surface) => selectedKind === 'all' || surface.kind === selectedKind)
      .flatMap((surface) => surface.icons)
      .filter((icon) => {
        const pageMatched = selectedPage === 'all'
          || icon.pages.includes(selectedPage)
          || (selectedPage !== 'all' && icon.pages.includes('global'))
        const queryMatched = !normalizedQuery
          || [
            icon.name,
            icon.prefix,
            icon.searchText,
            ...icon.copies,
            ...icon.usedClasses,
            ...icon.entries,
          ].join(' ').toLowerCase().includes(normalizedQuery)

        return pageMatched && queryMatched
      })
  }, [inspection, query, selectedKind, selectedPage])

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>([['all', inspection.iconCount]])
    for (const surface of inspection.surfaces) {
      counts.set(surface.kind, (counts.get(surface.kind) || 0) + surface.icons.length)
    }
    return counts
  }, [inspection])

  async function chooseFolder() {
    setError(undefined)

    if (!directoryPickerSupported) {
      setError('This browser does not support folder selection. Use the demo project or open this page in a Chromium browser over HTTPS or localhost.')
      return
    }

    setLoading(true)
    try {
      const picker = (window as typeof window & {
        showDirectoryPicker: () => Promise<BrowserDirectoryHandle>
      }).showDirectoryPicker
      const directory = await picker()
      const files = await readDirectoryFiles(directory)
      const nextInspection = inspectProjectFiles(directory.name, files)
      startTransition(() => {
        setInspection(nextInspection)
        setQuery('')
        setSelectedKind('all')
        setSelectedPage('all')
      })
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError') {
        return
      }
      setError(cause instanceof Error ? cause.message : 'Could not read the selected project folder.')
    } finally {
      setLoading(false)
    }
  }

  function loadDemo() {
    setError(undefined)
    startTransition(() => {
      setInspection(createDemoInspection())
      setQuery('')
      setSelectedKind('all')
      setSelectedPage('all')
    })
  }

  async function copyText(value: string) {
    await navigator.clipboard?.writeText(value)
  }

  return (
    <main className='inspector-shell'>
      <section className='inspector-hero'>
        <div>
          <p className='eyebrow'>Local artifact viewer</p>
          <h1>Inspect generated Iconcat output.</h1>
          <p>
            Choose a project folder to preview existing `.iconcat` artifacts,
            local icon JSON, Figma icon JSON, page-mode CSS, and the exact
            Tailwind classes that were generated locally.
          </p>
        </div>
        <div className='inspector-actions'>
          <button className='button' type='button' onClick={chooseFolder} disabled={loading}>
            {loading ? 'Reading folder...' : 'Choose project folder'}
          </button>
          <button className='button secondary' type='button' onClick={loadDemo}>
            Open demo project
          </button>
        </div>
      </section>

      {error
        ? <div className='inspector-alert error'>{error}</div>
        : null}

      <section className='inspector-summary' aria-label='Project summary'>
        <SummaryMetric label='Project' value={inspection.name} />
        <SummaryMetric label='Mode' value={inspection.mode} />
        <SummaryMetric label='Icons' value={String(inspection.iconCount)} />
        <SummaryMetric label='Files read' value={String(inspection.filesRead)} />
      </section>

      <section className='inspector-grid'>
        <aside className='inspector-sidebar'>
          <section className='inspector-panel'>
            <h2>Sources</h2>
            <SegmentButton
              active={selectedKind === 'all'}
              label={`All (${sourceCounts.get('all') || 0})`}
              onClick={() => setSelectedKind('all')}
            />
            <SegmentButton
              active={selectedKind === 'extracted'}
              label={`Extracted (${sourceCounts.get('extracted') || 0})`}
              onClick={() => setSelectedKind('extracted')}
            />
            <SegmentButton
              active={selectedKind === 'local'}
              label={`Local JSON (${sourceCounts.get('local') || 0})`}
              onClick={() => setSelectedKind('local')}
            />
            <SegmentButton
              active={selectedKind === 'figma'}
              label={`Figma JSON (${sourceCounts.get('figma') || 0})`}
              onClick={() => setSelectedKind('figma')}
            />
          </section>

          <section className='inspector-panel'>
            <h2>Pages</h2>
            <SegmentButton
              active={selectedPage === 'all'}
              label='All pages'
              onClick={() => setSelectedPage('all')}
            />
            {inspection.pages.map((page) => (
              <SegmentButton
                active={selectedPage === page.route}
                key={page.route}
                label={page.route}
                onClick={() => setSelectedPage(page.route)}
              />
            ))}
          </section>

          <section className='inspector-panel'>
            <h2>Artifacts</h2>
            {inspection.artifacts.length
              ? inspection.artifacts.map((artifact) => (
                  <div className='artifact-item' key={`${artifact.label}:${artifact.file}`}>
                    <span>{artifact.label}</span>
                    <code>{artifact.file}</code>
                    <small>
                      {artifact.icons ?? 0}
                      {' icons'}
                      {artifact.hash ? ` · ${artifact.hash}` : ''}
                    </small>
                  </div>
                ))
              : <p className='muted-copy'>No CSS artifacts found.</p>}
          </section>
        </aside>

        <section className='inspector-main'>
          <div className='inspector-toolbar'>
            <input
              aria-label='Search icons'
              onChange={(event) => setQuery(event.target.value)}
              placeholder='Search icons, Tailwind classes, pages...'
              type='search'
              value={query}
            />
            <span>
              {visibleIcons.length}
              {' shown'}
            </span>
          </div>

          <Diagnostics
            diagnostics={inspection.diagnostics}
            generateCommand={inspection.generateCommand}
          />

          <IconGrid icons={visibleIcons} onCopy={copyText} />
        </section>
      </section>
    </main>
  )
}

function SummaryMetric({ label, value }: { label: string, value: string }) {
  return (
    <div className='summary-metric'>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

function SegmentButton({
  active,
  label,
  onClick,
}: {
  active: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      aria-pressed={active}
      className='segment-button'
      onClick={onClick}
      type='button'
    >
      {label}
    </button>
  )
}

function Diagnostics({
  diagnostics,
  generateCommand,
}: {
  diagnostics: InspectorDiagnostic[]
  generateCommand: string
}) {
  if (!diagnostics.length) {
    return null
  }

  return (
    <div className='diagnostic-list'>
      {diagnostics.map((diagnostic) => (
        <div className={`inspector-alert ${diagnostic.severity}`} key={diagnostic.message}>
          <span>{diagnostic.message}</span>
          {diagnostic.message.includes('.iconcat')
            ? <code>{generateCommand}</code>
            : null}
        </div>
      ))}
    </div>
  )
}

function IconGrid({
  icons,
  onCopy,
}: {
  icons: InspectorIcon[]
  onCopy: (value: string) => void
}) {
  if (!icons.length) {
    return (
      <div className='empty-state'>
        <strong>No matching icons.</strong>
        <span>Adjust the source, page, or search filters.</span>
      </div>
    )
  }

  return (
    <div className='inspector-icons'>
      {icons.map((icon) => (
        <article className='inspector-icon-card' key={icon.id}>
          <div className='inspector-icon-preview' aria-hidden='true'>
            {icon.svg
              ? <img alt='' src={toSvgDataUri(icon.svg)} />
              : <span>{icon.prefix}</span>}
          </div>
          <div className='icon-card-title'>
            <strong title={icon.name}>{icon.name}</strong>
            <span>{icon.prefix}</span>
          </div>
          <div className='badge-line'>
            <span>{icon.colorMode === 'fixed' ? 'Fixed colors' : 'Supports color'}</span>
            {icon.allowlisted ? <span>Allowlisted</span> : null}
          </div>
          <div className='copy-line'>
            {icon.copies.map((copy) => (
              <button key={copy} type='button' onClick={() => onCopy(copy)}>
                {copy.includes('-[') ? 'Bracket' : 'Static'}
              </button>
            ))}
          </div>
          {icon.usedClasses.length
            ? (
                <div className='used-class-list'>
                  {icon.usedClasses.map((className) => <code key={className}>{className}</code>)}
                </div>
              )
            : null}
          {icon.pages.length
            ? <div className='icon-card-meta'>{icon.pages.join(', ')}</div>
            : null}
        </article>
      ))}
    </div>
  )
}

async function readDirectoryFiles(root: BrowserDirectoryHandle): Promise<ProjectFile[]> {
  const files: ProjectFile[] = []
  await walkDirectory(root, '', files)
  return files
}

async function walkDirectory(
  directory: BrowserDirectoryHandle,
  basePath: string,
  files: ProjectFile[],
) {
  if (files.length >= MAX_READ_FILES) {
    return
  }

  for await (const [name, handle] of directory.entries()) {
    const path = basePath ? `${basePath}/${name}` : name

    if (handle.kind === 'directory') {
      if (!SKIPPED_DIRECTORIES.has(name)) {
        await walkDirectory(handle, path, files)
      }
      continue
    }

    if (!shouldReadProjectFile(path)) {
      continue
    }

    const file = await handle.getFile()
    if (file.size > MAX_FILE_SIZE) {
      continue
    }

    files.push({
      path,
      text: await file.text(),
    })

    if (files.length >= MAX_READ_FILES) {
      return
    }
  }
}

function shouldReadProjectFile(path: string) {
  const normalized = normalizePath(path)
  return normalized === 'package.json'
    || normalized.startsWith('.iconcat/')
    || normalized.endsWith('/icons.json')
    || normalized.endsWith('iconcat.config.ts')
    || normalized.endsWith('iconcat.config.js')
    || normalized.endsWith('tailwind.config.ts')
    || normalized.endsWith('tailwind.config.js')
}

function inspectProjectFiles(name: string, files: ProjectFile[]): ProjectInspection {
  const fileMap = new Map(files.map((file) => [normalizePath(file.path), file.text]))
  const manifestEntry = findFirstFile(fileMap, (path) => path.endsWith('.iconcat/manifest.json'))
  const manifest = manifestEntry ? parseJson<IconcatManifest>(manifestEntry.text) : undefined
  const diagnostics: InspectorDiagnostic[] = []
  const generateCommand = detectGenerateCommand(fileMap)

  if (!manifest) {
    diagnostics.push({
      severity: 'warning',
      message: 'No .iconcat/manifest.json found. Generate Iconcat artifacts locally before using project preview.',
    })
  }

  if (!findFirstFile(fileMap, (path) => path.endsWith('.iconcat/icons.html'))) {
    diagnostics.push({
      severity: manifest ? 'warning' : 'info',
      message: 'No .iconcat/icons.html preview found. Enable artifact preview or regenerate .iconcat output.',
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
  const previewSurfaces = [...fileMap.entries()]
    .filter(([path]) => path.endsWith('icons.html'))
    .map(([path, text]) => parsePreviewHtml(path, text, manifest?.mode))
    .filter((surface): surface is IconSurface => Boolean(surface))
  const jsonSurfaces = [...fileMap.entries()]
    .filter(([path]) => path.endsWith('icons.json'))
    .map(([path, text]) => parseIconifyJson(path, text))
    .filter((surface): surface is IconSurface => Boolean(surface))
  const surfaces = [...previewSurfaces, ...jsonSurfaces]
  const iconCount = surfaces.reduce((sum, surface) => sum + surface.icons.length, 0)

  if (!surfaces.length) {
    diagnostics.push({
      severity: 'error',
      message: 'No previewable icons were found. Expected .iconcat/icons.html or Iconify icons.json files.',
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

function parsePreviewHtml(
  path: string,
  html: string,
  mode: ProjectInspection['mode'] = 'unknown',
): IconSurface | undefined {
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

        icons.push({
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
        })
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

function parseIconifyJson(path: string, text: string): IconSurface | undefined {
  const iconSet = parseJson<IconifyJson>(text)
  if (!iconSet?.prefix || !iconSet.icons) {
    return undefined
  }

  const prefix = iconSet.prefix
  const icons = Object.entries(iconSet.icons).map(([name, icon]) => {
    const body = icon.body || ''
    const width = icon.width || iconSet.width || 24
    const height = icon.height || iconSet.height || 24
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`
    return {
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
    } satisfies InspectorIcon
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
  fileMap: Map<string, string>,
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

  return artifacts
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
  fileMap: Map<string, string>,
): CssArtifact {
  const file = normalizePath(`${manifestDirectory}/${fileName}`)
  return {
    file,
    hash: metadata.hash,
    href: metadata.href,
    icons: metadata.icons,
    label,
    priority: metadata.priority,
    text: fileMap.get(file),
  }
}

function routeForEntry(manifest: IconcatManifest, entry: string) {
  return Object.entries(manifest.pageRoutes || {})
    .find(([, pageEntry]) => pageEntry === entry)?.[0] || entry
}

function detectGenerateCommand(fileMap: Map<string, string>) {
  const packageJson = parseJson<{ scripts?: Record<string, string> }>(fileMap.get('package.json') || '')
  const scripts = packageJson?.scripts || {}
  const scriptName = Object.keys(scripts)
    .find((name) => name === 'extract' || name.includes('iconcat'))

  return scriptName ? `pnpm run ${scriptName}` : 'pnpm iconcat extract'
}

function parseJson<T>(text: string): T | undefined {
  try {
    return JSON.parse(text) as T
  } catch {
    return undefined
  }
}

function findFirstFile(
  fileMap: Map<string, string>,
  predicate: (path: string) => boolean,
) {
  for (const [path, text] of fileMap) {
    if (predicate(path)) {
      return { path, text }
    }
  }
  return undefined
}

function dirname(path: string) {
  const index = path.lastIndexOf('/')
  return index === -1 ? '' : path.slice(0, index)
}

function normalizePath(path: string) {
  return path.replaceAll('\\', '/').replace(/^\/+/, '')
}

function hasHardCodedColor(body: string) {
  return /(?:fill|stroke|stop-color)="(?!none|currentColor)[^"]+"/i.test(body)
    || /url\(#/i.test(body)
}

function isString(value: string | undefined): value is string {
  return Boolean(value)
}

function toSvgDataUri(svg: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

function createDemoInspection() {
  const jsonSurfaces = demoFiles
    .filter((file) => file.path.endsWith('icons.json'))
    .map((file) => parseIconifyJson(file.path, file.text))
    .filter((surface): surface is IconSurface => Boolean(surface))
  const artifacts: CssArtifact[] = [
    {
      file: '.iconcat/iconcat.global.css',
      hash: 'global',
      href: '/assets/iconcat.global.css',
      icons: 1,
      label: 'global priority',
      priority: true,
      text: '.icon-[local-demo--settings-gear]{display:inline-block;}',
    },
    {
      file: '.iconcat/iconcat.home.css',
      hash: 'home',
      href: '/assets/iconcat.home.css',
      icons: 2,
      label: '/',
      pages: ['/'],
      text: '.icon-[local-demo--chart-line],.icon-[local-demo--brand-badge]{display:inline-block;}',
    },
    {
      file: '.iconcat/iconcat.settings.css',
      hash: 'settings',
      href: '/assets/iconcat.settings.css',
      icons: 2,
      label: '/settings',
      pages: ['/settings'],
      text: '.icon-[local-demo--layer-stack],.icon-[local-demo--palette-fixed]{display:inline-block;}',
    },
  ]
  const surfaces = [
    {
      id: '.iconcat/icons.html',
      icons: createDemoExtractedIcons(),
      kind: 'extracted' as const,
      path: '.iconcat/icons.html',
      title: 'page extracted preview',
    },
    ...jsonSurfaces,
  ]

  return {
    artifacts,
    diagnostics: [],
    filesRead: demoFiles.length,
    generateCommand: 'pnpm run extract',
    iconCount: surfaces.reduce((sum, surface) => sum + surface.icons.length, 0),
    mode: 'page' as const,
    name: 'Demo project',
    pages: [
      {
        entry: 'src/app/page.tsx',
        files: artifacts.filter((artifact) =>
          artifact.label.startsWith('global') || artifact.pages?.includes('/')),
        route: '/',
      },
      {
        entry: 'src/app/settings/page.tsx',
        files: artifacts.filter((artifact) =>
          artifact.label.startsWith('global') || artifact.pages?.includes('/settings')),
        route: '/settings',
      },
    ],
    surfaces,
  } satisfies ProjectInspection
}

function createDemoExtractedIcons(): InspectorIcon[] {
  return [
    {
      allowlisted: false,
      colorMode: 'recolorable',
      copies: ['icon-[local-demo--chart-line]', 'icon-local-demo--chart-line'],
      entries: ['src/app/page.tsx'],
      id: 'demo:local-demo:chart-line',
      name: 'chart-line',
      pages: ['/'],
      prefix: 'local-demo',
      searchText: 'chart-line local-demo:chart-line hover:icon-[local-demo--chart-line]',
      source: '.iconcat/icons.html',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="M4 18h16M6 15l4-4 3 3 5-7"/></svg>',
      usedClasses: ['hover:icon-[local-demo--chart-line]'],
    },
    {
      allowlisted: false,
      colorMode: 'recolorable',
      copies: ['icon-[local-demo--layer-stack]', 'icon-local-demo--layer-stack'],
      entries: ['src/app/settings/page.tsx'],
      id: 'demo:local-demo:layer-stack',
      name: 'layer-stack',
      pages: ['/settings'],
      prefix: 'local-demo',
      searchText: 'layer-stack local-demo:layer-stack icon-local-demo--layer-stack',
      source: '.iconcat/icons.html',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="m12 4 8 4-8 4-8-4 8-4Zm-8 8 8 4 8-4M4 16l8 4 8-4"/></svg>',
      usedClasses: ['icon-local-demo--layer-stack'],
    },
    {
      allowlisted: false,
      colorMode: 'recolorable',
      copies: ['icon-[local-demo--settings-gear]', 'icon-local-demo--settings-gear'],
      entries: ['src/app/layout.tsx'],
      id: 'demo:local-demo:settings-gear',
      name: 'settings-gear',
      pages: ['global', '/', '/settings'],
      prefix: 'local-demo',
      searchText: 'settings-gear local-demo:settings-gear',
      source: '.iconcat/icons.html',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0-5v3m0 12v3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M3 12h3m12 0h3"/></svg>',
      usedClasses: ['icon-[local-demo--settings-gear]'],
    },
    {
      allowlisted: true,
      colorMode: 'fixed',
      copies: ['icon-[local-demo--brand-badge]', 'icon-local-demo--brand-badge'],
      entries: ['src/app/page.tsx'],
      id: 'demo:local-demo:brand-badge',
      name: 'brand-badge',
      pages: ['/'],
      prefix: 'local-demo',
      searchText: 'brand-badge local-demo:brand-badge allowlisted',
      source: '.iconcat/icons.html',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#0ea5e9" rx="6"/><path fill="#fff" d="M7 7h10v10H7z"/></svg>',
      usedClasses: [],
    },
    {
      allowlisted: false,
      colorMode: 'fixed',
      copies: ['icon-[local-demo--palette-fixed]', 'icon-local-demo--palette-fixed'],
      entries: ['src/app/settings/page.tsx'],
      id: 'demo:local-demo:palette-fixed',
      name: 'palette-fixed',
      pages: ['/settings'],
      prefix: 'local-demo',
      searchText: 'palette-fixed local-demo:palette-fixed focus:icon-[local-demo--palette-fixed]',
      source: '.iconcat/icons.html',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f97316"/><circle cx="9" cy="10" r="2" fill="#fff"/><circle cx="15" cy="14" r="2" fill="#2563eb"/></svg>',
      usedClasses: ['focus:icon-[local-demo--palette-fixed]'],
    },
  ]
}

function createDemoPreviewHtml() {
  const icons = [
    demoArticle({
      colorMode: 'Supports color',
      name: 'chart-line',
      pages: '/',
      prefix: 'local-demo',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="M4 18h16M6 15l4-4 3 3 5-7"/></svg>',
      usedClasses: ['hover:icon-[local-demo--chart-line]'],
    }),
    demoArticle({
      colorMode: 'Supports color',
      name: 'layer-stack',
      pages: '/settings',
      prefix: 'local-demo',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="m12 4 8 4-8 4-8-4 8-4Zm-8 8 8 4 8-4M4 16l8 4 8-4"/></svg>',
      usedClasses: ['icon-local-demo--layer-stack'],
    }),
    demoArticle({
      colorMode: 'Supports color',
      name: 'settings-gear',
      pages: 'global / /settings',
      prefix: 'local-demo',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" d="M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8Zm0-5v3m0 12v3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M3 12h3m12 0h3"/></svg>',
      usedClasses: ['icon-[local-demo--settings-gear]'],
    }),
    demoArticle({
      allowlisted: true,
      colorMode: 'Fixed colors',
      name: 'brand-badge',
      pages: '/',
      prefix: 'local-demo',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#0ea5e9" rx="6"/><path fill="#fff" d="M7 7h10v10H7z"/></svg>',
      usedClasses: [],
    }),
    demoArticle({
      colorMode: 'Fixed colors',
      name: 'palette-fixed',
      pages: '/settings',
      prefix: 'local-demo',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#f97316"/><circle cx="9" cy="10" r="2" fill="#fff"/><circle cx="15" cy="14" r="2" fill="#2563eb"/></svg>',
      usedClasses: ['focus:icon-[local-demo--palette-fixed]'],
    }),
  ].join('\n')

  return `<main><section class="icon-set" data-prefix="local-demo"><h2>local-demo</h2>${icons}</section></main>`
}

function demoArticle(input: {
  allowlisted?: boolean
  colorMode: string
  name: string
  pages: string
  prefix: string
  svg: string
  usedClasses: string[]
}) {
  return `<section class="icon-group"><h3 class="group-heading">${input.colorMode}</h3><article class="icon-card" data-name="${input.name}" data-pages="${input.pages}" data-search="${input.name} ${input.prefix}:${input.name} ${input.usedClasses.join(' ')}"><div class="icon-preview">${input.svg}</div>${input.allowlisted ? '<div class="badge-row"><span class="badge">Allowlisted</span></div>' : ''}<div class="copy-row"><button data-copy="icon-[${input.prefix}--${input.name}]">Bracket</button><button data-copy="icon-${input.prefix}--${input.name}">Static</button></div><div class="used-row">${input.usedClasses.map((className) => `<span>${className}</span>`).join('')}</div><div class="icon-meta" title="src/app/page.tsx">src/app/page.tsx</div></article></section>`
}
