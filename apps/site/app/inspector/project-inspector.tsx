'use client'

import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from 'fumadocs-ui/components/ui/popover'
import { startTransition, useCallback, useDeferredValue, useEffect, useMemo, useReducer, useState } from 'react'

import {
  Eyebrow,
  PrimaryButton,
} from '../../components/ui'
import { cn } from '../../lib/cn'
import { preloadCssPreview } from './css-preview-loader'
import {
  clearCachedDirectoryHandle,
  hasDirectoryReadPermission,
  loadCachedDirectoryHandle,
  storeCachedDirectoryHandle,
} from './directory-cache'
import { formatBytes } from './format'
import {
  ArtifactExplorer,
  Diagnostics,
  IconDetail,
  MainViewSwitch,
  MemoIconGrid,
  SegmentButton,
  SummaryMetric,
  UnknownIconWarnings,
  WarningDetail,
} from './inspector-ui'
import {
  findArtifactForPage,
  findIconCssRules,
  inspectProjectFiles,
  readDirectoryFiles,
} from './project-data'
import { createUnknownIconWarnings } from './warnings'

import type {
  BrowserDirectoryHandle,
  CssArtifact,
  IconSurface,
  InspectorIcon,
  InspectorSource,
  MainView,
  ProjectFileReadResult,
} from './types'

const RESTORE_TIMEOUT_MS = 3500
const INITIAL_ICON_RENDER_LIMIT = 180
const ICON_RENDER_BATCH_SIZE = 240
const DEFAULT_SOURCE_ID = 'demo-page'
let hasCheckedCachedSource = false
let cachedInspectorState: InspectorInitialState | undefined

interface InspectorInitialState {
  activeSourceId: string
  error?: string
  sources: InspectorSource[]
}

interface IconRenderWindow {
  key: string
  limit: number
}

type IconRenderWindowAction
  = | {
    key: string
    total: number
    type: 'reset'
  }
  | {
    key: string
    total: number
    type: 'grow'
  }

function cssViewLabel(activePage: { route: string } | undefined, artifact: CssArtifact | undefined) {
  if (activePage) {
    return artifact ? `${activePage.route} · ${artifact.file}` : activePage.route
  }

  return artifact?.file || 'Generated CSS artifacts'
}

function getSourceView(kind: string): {
  kind?: IconSurface['kind']
  scope: 'extracted' | 'library'
} {
  if (kind === 'figma-library') {
    return { kind: 'figma', scope: 'library' }
  }
  if (kind === 'local-library') {
    return { kind: 'local', scope: 'library' }
  }
  if (kind === 'figma' || kind === 'local' || kind === 'third-party') {
    return { kind, scope: 'extracted' }
  }
  return { scope: 'extracted' }
}

function iconRenderWindowReducer(
  state: IconRenderWindow,
  action: IconRenderWindowAction,
): IconRenderWindow {
  if (action.type === 'reset') {
    return {
      key: action.key,
      limit: Math.min(INITIAL_ICON_RENDER_LIMIT, action.total),
    }
  }

  if (state.key !== action.key) {
    return state
  }

  return {
    key: action.key,
    limit: Math.min(state.limit + ICON_RENDER_BATCH_SIZE, action.total),
  }
}

export function ProjectInspector({
  initialSources,
}: {
  initialSources: InspectorSource[]
}) {
  const [initialState, setInitialState] = useState<InspectorInitialState>(() => cachedInspectorState || ({
    activeSourceId: DEFAULT_SOURCE_ID,
    sources: initialSources,
  }))
  const [restoreStatus, setRestoreStatus] = useState<'checking' | 'done'>(() => hasCheckedCachedSource ? 'done' : 'checking')

  useEffect(() => {
    if (hasCheckedCachedSource) {
      return
    }

    let cancelled = false
    let completed = false

    function finishRestore(nextState: InspectorInitialState) {
      if (cancelled || completed) {
        return
      }

      completed = true
      hasCheckedCachedSource = true
      cachedInspectorState = nextState
      setInitialState(nextState)
      setRestoreStatus('done')
    }

    const timeoutId = window.setTimeout(() => {
      finishRestore({
        activeSourceId: DEFAULT_SOURCE_ID,
        error: 'Restoring the recent folder took too long. Use Import folder to load it again.',
        sources: initialSources,
      })
    }, RESTORE_TIMEOUT_MS)

    async function restoreCachedSource() {
      try {
        const directory = await loadCachedDirectoryHandle()

        if (!directory || cancelled || completed) {
          finishRestore({
            activeSourceId: DEFAULT_SOURCE_ID,
            sources: initialSources,
          })
          return
        }

        if (!await hasDirectoryReadPermission(directory)) {
          finishRestore({
            activeSourceId: DEFAULT_SOURCE_ID,
            sources: initialSources,
            error: `Recent folder "${directory.name}" is saved, but the browser needs permission again. Use Import folder to restore it.`,
          })
          return
        }

        const result = await readDirectoryFiles(directory)
        const nextSource = createDirectorySource(directory, result)

        if (cancelled || completed) {
          return
        }

        finishRestore({
          activeSourceId: nextSource.id,
          sources: upsertDirectorySource(initialSources, nextSource),
        })
      } catch (cause) {
        const error = cause instanceof Error ? cause.message : 'Could not restore the recent project folder.'
        finishRestore({
          activeSourceId: DEFAULT_SOURCE_ID,
          error,
          sources: initialSources,
        })
      } finally {
        window.clearTimeout(timeoutId)
      }
    }

    restoreCachedSource()

    return () => {
      cancelled = true
      window.clearTimeout(timeoutId)
    }
  }, [initialSources])

  if (restoreStatus === 'checking') {
    return <InspectorSkeleton />
  }

  return (
    <ProjectInspectorWorkspace
      initialActiveSourceId={initialState.activeSourceId}
      initialError={initialState.error}
      initialSources={initialState.sources}
    />
  )
}

function ProjectInspectorWorkspace({
  initialActiveSourceId,
  initialError,
  initialSources,
}: {
  initialActiveSourceId: string
  initialError?: string
  initialSources: InspectorSource[]
}) {
  const [sources, setSources] = useState<InspectorSource[]>(initialSources)
  const [activeSourceId, setActiveSourceId] = useState(initialActiveSourceId)
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [activeKind, setActiveKind] = useState('all')
  const [activePageRoute, setActivePageRoute] = useState('all')
  const [selectedKind, setSelectedKind] = useState('all')
  const [selectedPage, setSelectedPage] = useState('all')
  const [selectedArtifactFile, setSelectedArtifactFile] = useState<string>()
  const [selectedIconId, setSelectedIconId] = useState<string>()
  const [selectedWarningIcon, setSelectedWarningIcon] = useState<string>()
  const [mainView, setMainView] = useState<MainView>('icons')
  const [iconRenderWindow, dispatchIconRenderWindow] = useReducer(iconRenderWindowReducer, {
    key: '',
    limit: INITIAL_ICON_RENDER_LIMIT,
  })
  const [copiedValue, setCopiedValue] = useState<string>()
  const [error, setError] = useState<string | undefined>(initialError)
  const deferredQuery = useDeferredValue(query)
  const activeSource = sources.find((source) => source.id === activeSourceId) || sources[0]
  const inspection = activeSource.inspection

  const allIcons = useMemo(() => inspection.surfaces.flatMap((surface) => surface.icons), [inspection])
  const extractedIcons = useMemo(() => inspection.surfaces
    .filter((surface) => surface.scope === 'extracted')
    .flatMap((surface) => surface.icons), [inspection])
  const selectedSourceView = useMemo(() => getSourceView(selectedKind), [selectedKind])
  const iconById = useMemo(() => {
    const icons = new Map<string, InspectorIcon>()
    for (const icon of allIcons) {
      icons.set(icon.id, icon)
    }
    return icons
  }, [allIcons])

  const visibleIcons = useMemo(() => {
    if (selectedKind === 'warnings') {
      return []
    }

    const normalizedQuery = deferredQuery.trim().toLowerCase()
    const icons: InspectorIcon[] = []

    for (const surface of inspection.surfaces) {
      if (selectedSourceView.kind && surface.kind !== selectedSourceView.kind) {
        continue
      }
      if (surface.scope !== selectedSourceView.scope) {
        continue
      }

      for (const icon of surface.icons) {
        const pageMatched = surface.scope === 'library'
          || selectedPage === 'all'
          || icon.pages.includes(selectedPage)
          || (selectedPage !== 'all' && icon.pages.includes('global'))
        const queryMatched = !normalizedQuery
          || icon.searchIndex.includes(normalizedQuery)

        if (pageMatched && queryMatched) {
          icons.push(icon)
        }
      }
    }

    return icons
  }, [deferredQuery, inspection, selectedKind, selectedPage, selectedSourceView])
  const iconRenderKey = `${activeSourceId}:${selectedKind}:${selectedPage}:${deferredQuery}`
  const currentIconRenderLimit = iconRenderWindow.key === iconRenderKey
    ? iconRenderWindow.limit
    : Math.min(INITIAL_ICON_RENDER_LIMIT, visibleIcons.length)
  const renderedIcons = useMemo(() => (
    mainView === 'css' || selectedKind === 'warnings'
      ? []
      : visibleIcons.slice(0, currentIconRenderLimit)
  ), [currentIconRenderLimit, mainView, selectedKind, visibleIcons])
  const iconRenderLabel = renderedIcons.length < visibleIcons.length
    ? `${renderedIcons.length}/${visibleIcons.length} rendered`
    : `${visibleIcons.length} shown`
  const warningIcons = useMemo(() => createUnknownIconWarnings(inspection.diagnostics), [inspection.diagnostics])
  const visibleWarnings = useMemo(() => {
    if (selectedKind !== 'warnings') {
      return []
    }

    const normalizedQuery = deferredQuery.trim().toLowerCase()
    if (!normalizedQuery) {
      return warningIcons
    }

    return warningIcons.filter((warning) =>
      warning.icon.toLowerCase().includes(normalizedQuery)
      || warning.locations.some((location) => location.toLowerCase().includes(normalizedQuery)))
  }, [deferredQuery, selectedKind, warningIcons])

  const selectedIcon = selectedIconId ? iconById.get(selectedIconId) : undefined
  const selectedWarning = selectedWarningIcon
    ? warningIcons.find((warning) => warning.icon === selectedWarningIcon)
    : undefined
  const selectedIconCssRules = useMemo(() => (
    selectedIcon ? findIconCssRules(selectedIcon, inspection.artifacts) : []
  ), [inspection.artifacts, selectedIcon])
  const visibleDiagnostics = useMemo(() => (
    inspection.diagnostics.filter((diagnostic) => diagnostic.code !== 'unknown-icon')
  ), [inspection.diagnostics])

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>([
      ['all', 0],
      ['figma', 0],
      ['third-party', 0],
      ['local', 0],
      ['figma-library', 0],
      ['local-library', 0],
    ])
    for (const surface of inspection.surfaces) {
      if (surface.scope === 'extracted') {
        counts.set('all', (counts.get('all') || 0) + surface.icons.length)
        counts.set(surface.kind, (counts.get(surface.kind) || 0) + surface.icons.length)
      }
      if (surface.kind === 'figma' && surface.scope === 'library') {
        counts.set('figma-library', (counts.get('figma-library') || 0) + surface.icons.length)
      }
      if (surface.kind === 'local' && surface.scope === 'library') {
        counts.set('local-library', (counts.get('local-library') || 0) + surface.icons.length)
      }
    }
    counts.set('warnings', warningIcons.length)
    return counts
  }, [inspection, warningIcons])

  const activePage = useMemo(() => (
    selectedPage === 'all'
      ? undefined
      : inspection.pages.find((page) => page.route === selectedPage)
  ), [inspection.pages, selectedPage])

  const activeArtifacts = activePage?.files || inspection.artifacts
  const selectedArtifact = useMemo(() => (
    activeArtifacts.find((artifact) => artifact.file === selectedArtifactFile)
    || activeArtifacts[0]
  ), [activeArtifacts, selectedArtifactFile])
  const iconStats = useMemo(() => ({
    allowlisted: extractedIcons.filter((icon) => icon.allowlisted).length,
    fixed: extractedIcons.filter((icon) => icon.colorMode === 'fixed').length,
    recolorable: extractedIcons.filter((icon) => icon.colorMode === 'recolorable').length,
  }), [extractedIcons])
  const iconSummaryValue = selectedSourceView.scope === 'library'
    ? String(visibleIcons.length)
    : `${visibleIcons.length}/${inspection.iconCount}`
  const cssStats = useMemo(() => {
    const artifacts = dedupeArtifacts(inspection.artifacts)
    return {
      bytes: sumDefined(artifacts.map((artifact) => artifact.bytes)),
      files: artifacts.length,
      gzipBytes: sumDefined(artifacts.map((artifact) => artifact.gzipBytes)),
    }
  }, [inspection.artifacts])

  useEffect(() => {
    if (!inspection.artifacts.some((artifact) => artifact.text)) {
      return
    }

    const preload = () => preloadCssPreview()
    const idleScheduler = window as unknown as {
      cancelIdleCallback?: (handle: number) => void
      requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number
    }

    if (idleScheduler.requestIdleCallback && idleScheduler.cancelIdleCallback) {
      const idleId = idleScheduler.requestIdleCallback(preload, { timeout: 2000 })

      return () => idleScheduler.cancelIdleCallback?.(idleId)
    }

    const timeoutId = window.setTimeout(preload, 250)

    return () => window.clearTimeout(timeoutId)
  }, [inspection.artifacts])

  useEffect(() => {
    if (mainView === 'css' || selectedKind === 'warnings') {
      return
    }

    let cancelled = false
    const idleScheduler = window as unknown as {
      cancelIdleCallback?: (handle: number) => void
      requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number
    }
    const requestIdle = typeof idleScheduler.requestIdleCallback === 'function'
      ? idleScheduler.requestIdleCallback
      : undefined
    const cancelIdle = typeof idleScheduler.cancelIdleCallback === 'function'
      ? idleScheduler.cancelIdleCallback
      : undefined
    let idleId: number | undefined
    let frameId: number | undefined
    let nextLimit = Math.min(INITIAL_ICON_RENDER_LIMIT, visibleIcons.length)

    const schedule = (callback: () => void) => {
      if (requestIdle && cancelIdle) {
        idleId = requestIdle(callback, { timeout: 120 })
        return
      }

      frameId = window.requestAnimationFrame(callback)
    }

    startTransition(() => {
      dispatchIconRenderWindow({
        key: iconRenderKey,
        total: visibleIcons.length,
        type: 'reset',
      })
    })

    const grow = () => {
      if (cancelled) {
        return
      }

      nextLimit = Math.min(nextLimit + ICON_RENDER_BATCH_SIZE, visibleIcons.length)
      startTransition(() => {
        dispatchIconRenderWindow({
          key: iconRenderKey,
          total: visibleIcons.length,
          type: 'grow',
        })
      })

      if (nextLimit < visibleIcons.length) {
        schedule(grow)
      }
    }

    if (visibleIcons.length > INITIAL_ICON_RENDER_LIMIT) {
      schedule(grow)
    }

    return () => {
      cancelled = true
      if (idleId !== undefined) {
        cancelIdle?.(idleId)
      }
      if (frameId !== undefined) {
        window.cancelAnimationFrame(frameId)
      }
    }
  }, [iconRenderKey, mainView, selectedKind, visibleIcons.length])

  function updateQuery(value: string) {
    setQuery(value)
  }

  function updateSelectedKind(value: string) {
    setActiveKind(value)
    startTransition(() => {
      setSelectedKind(value)
      if (value === 'warnings') {
        setSelectedIconId(undefined)
        setMainView('icons')
      } else {
        setSelectedWarningIcon(undefined)
      }
    })
  }

  function updateSelectedPage(value: string) {
    setActivePageRoute(value)
    startTransition(() => {
      setSelectedPage(value)
      if (mainView === 'css') {
        setSelectedArtifactFile(findArtifactForPage(value, inspection)?.file)
      }
    })
  }

  function updateMainView(view: MainView) {
    setMainView(view)
    if (view === 'css') {
      setSelectedIconId(undefined)
      setSelectedWarningIcon(undefined)
      setSelectedArtifactFile((current) => current || findArtifactForPage(selectedPage, inspection)?.file)
    }
  }

  function showCssArtifact(artifact?: CssArtifact) {
    setMainView('css')
    setSelectedIconId(undefined)
    setSelectedWarningIcon(undefined)
    setSelectedArtifactFile(artifact?.file)
  }

  async function chooseFolder() {
    setError(undefined)

    if (!('showDirectoryPicker' in window)) {
      setError('This browser does not support folder selection. Use the demo project or open this page in a Chromium browser over HTTPS or localhost.')
      return
    }

    setLoading(true)
    try {
      const picker = (window as typeof window & {
        showDirectoryPicker: () => Promise<BrowserDirectoryHandle>
      }).showDirectoryPicker
      const directory = await picker()
      const result = await readDirectoryFiles(directory)
      await storeCachedDirectoryHandle(directory)
      const nextSource = createDirectorySource(directory, result)
      startTransition(() => {
        setSources((current) => {
          const nextSources = upsertDirectorySource(current, nextSource)

          cachedInspectorState = {
            activeSourceId: nextSource.id,
            sources: nextSources,
          }

          return nextSources
        })
        setActiveSourceId(nextSource.id)
        resetInspectorState()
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

  function resetInspectorState() {
    setQuery('')
    setActiveKind('all')
    setActivePageRoute('all')
    setSelectedKind('all')
    setSelectedPage('all')
    setSelectedArtifactFile(undefined)
    setSelectedIconId(undefined)
    setSelectedWarningIcon(undefined)
    setMainView('icons')
  }

  function deleteSource(sourceId: string) {
    if (isDemoSource(sourceId)) {
      return
    }

    setError(undefined)
    startTransition(() => {
      setSources((current) => {
        const nextSources = current.filter((source) => source.id !== sourceId)
        const nextActiveSourceId = activeSourceId === sourceId
          ? DEFAULT_SOURCE_ID
          : activeSourceId

        cachedInspectorState = {
          activeSourceId: nextActiveSourceId,
          sources: nextSources,
        }

        return nextSources
      })

      if (activeSourceId === sourceId) {
        setActiveSourceId(DEFAULT_SOURCE_ID)
        resetInspectorState()
      }
    })

    void clearCachedDirectoryHandle().catch((cause) => {
      setError(cause instanceof Error ? cause.message : 'Could not clear the recent project folder cache.')
    })
  }

  function selectSource(sourceId: string) {
    setError(undefined)
    startTransition(() => {
      cachedInspectorState = {
        activeSourceId: sourceId,
        sources,
      }
      setActiveSourceId(sourceId)
      resetInspectorState()
    })
  }

  const selectIcon = useCallback((id: string) => {
    setMainView('icons')
    setSelectedIconId(id)
    setSelectedWarningIcon(undefined)
  }, [])

  const selectWarning = useCallback((value: string) => {
    setMainView('icons')
    setActiveKind('warnings')
    startTransition(() => {
      setSelectedKind('warnings')
      setSelectedIconId(undefined)
      setSelectedWarningIcon(value)
    })
  }, [])

  const closeIconDetail = useCallback(() => {
    setSelectedIconId(undefined)
    setSelectedWarningIcon(undefined)
  }, [])

  const selectArtifact = useCallback((file: string) => {
    setSelectedArtifactFile(file)
  }, [])

  const copyText = useCallback(async (value: string) => {
    await navigator.clipboard?.writeText(value)
    setCopiedValue(value)
    window.setTimeout(() => {
      setCopiedValue((current) => current === value ? undefined : current)
    }, 1200)
  }, [])
  const viewAction = selectedKind === 'warnings'
    ? null
    : (
        <MainViewSwitch
          activeView={mainView}
          disabled={!activeArtifacts.length}
          onChange={updateMainView}
        />
      )

  return (
    <main className='mx-auto grid h-[calc(100dvh-(var(--spacing)*14))] min-h-0 w-full max-w-[calc(var(--spacing)*350)] p-4.5 text-[length:calc(var(--spacing)*3.75)] leading-normal max-mobile:h-auto max-mobile:min-h-[calc(100dvh-(var(--spacing)*14))] max-mobile:px-3 max-mobile:pt-3.5 max-mobile:pb-24'>
      <section className='grid min-h-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-3.5 max-mobile:grid-rows-[auto] max-mobile:gap-3'>
        <header className='grid grid-cols-[minmax(calc(var(--spacing)*45),0.36fr)_minmax(calc(var(--spacing)*65),1fr)_auto] items-center gap-4 border-b border-iconcat-line pb-3.5 max-tablet:grid-cols-1 max-mobile:gap-2.5 max-mobile:pb-3'>
          <div className='min-w-0'>
            <Eyebrow className='mb-1 max-mobile:hidden'>Local artifact viewer</Eyebrow>
            <h1 className='m-0 overflow-visible text-ellipsis whitespace-nowrap text-[length:calc(var(--spacing)*6.25)] font-extrabold leading-tight tracking-normal max-mobile:whitespace-normal max-mobile:text-[length:calc(var(--spacing)*5.5)]'>Project Inspector</h1>
          </div>
          <div>
            <input
              aria-label='Search icons'
              className='w-full rounded-lg border border-iconcat-line bg-card px-3 py-3 font-inherit text-foreground max-mobile:min-h-11 max-mobile:py-2.5'
              id='inspector-search'
              name='inspector-search'
              onChange={(event) => updateQuery(event.target.value)}
              placeholder='Search icons, Tailwind classes, pages...'
              type='search'
              value={query}
            />
          </div>
          <div className='flex flex-wrap justify-end gap-2.5 max-tablet:w-full max-mobile:grid max-mobile:grid-cols-[minmax(0,1fr)_auto] max-mobile:gap-2'>
            <SourceSelector
              activeSourceId={activeSourceId}
              onDelete={deleteSource}
              onSelect={selectSource}
              sources={sources}
            />
            <PrimaryButton className='max-mobile:min-h-11 max-mobile:px-3 max-mobile:whitespace-nowrap' type='button' onClick={chooseFolder} disabled={loading}>
              {loading ? 'Importing...' : 'Import folder'}
            </PrimaryButton>
          </div>
        </header>

        <div className='grid gap-3.5'>
          {error
            ? <div className='rounded-lg border border-iconcat-gold/50 bg-card/85 px-3.5 py-2.5 text-sm font-medium text-foreground'>{error}</div>
            : null}

          <section className='grid grid-cols-[minmax(calc(var(--spacing)*45),1.2fr)_repeat(9,minmax(calc(var(--spacing)*22),1fr))] border-b border-iconcat-line pb-3.5 max-tablet:grid-cols-3 max-mobile:-mx-3 max-mobile:flex max-mobile:snap-x max-mobile:gap-2 max-mobile:overflow-x-auto max-mobile:px-3 max-mobile:pb-3' aria-label='Project summary'>
            <SummaryMetric label='Project' value={inspection.name} />
            <SummaryMetric label='Mode' value={inspection.mode} />
            <SummaryMetric label='Icons' value={iconSummaryValue} />
            <SummaryMetric label='Files read' value={String(inspection.filesRead)} />
            <SummaryMetric label='CSS files' value={String(cssStats.files)} />
            <SummaryMetric label='CSS size' value={cssStats.bytes === undefined ? '-' : formatBytes(cssStats.bytes)} />
            <SummaryMetric label='Gzip size' value={cssStats.gzipBytes === undefined ? '-' : formatBytes(cssStats.gzipBytes)} />
            <SummaryMetric label='Recolorable' value={String(iconStats.recolorable)} />
            <SummaryMetric label='Fixed colors' value={String(iconStats.fixed)} />
            <SummaryMetric label='Allowlisted' value={String(iconStats.allowlisted)} />
          </section>
        </div>

        <section
          className={cn(
            'grid min-h-0 min-w-0 grid-cols-[calc(var(--spacing)*62)_minmax(0,1fr)_calc(var(--spacing)*85)] items-stretch gap-4.5 overflow-hidden max-tablet:grid-cols-1 max-tablet:overflow-visible max-mobile:flex max-mobile:flex-col max-mobile:gap-3.5',
          )}
        >
          <aside className='grid min-h-0 content-start gap-3.5 overflow-auto border-r border-iconcat-line pr-3.5 max-tablet:border-r-0 max-tablet:border-b max-tablet:pb-4 max-tablet:pr-0 max-mobile:mx-[-12px] max-mobile:gap-2 max-mobile:px-3 max-mobile:pb-3'>
            <section className='grid min-w-0 gap-1 max-mobile:flex max-mobile:overflow-x-auto max-mobile:pb-px'>
              <h2 className='m-0 mb-0.5 text-sm font-extrabold tracking-normal text-muted-foreground max-mobile:sticky max-mobile:left-0 max-mobile:z-1 max-mobile:min-w-15.5 max-mobile:flex-none max-mobile:self-center max-mobile:bg-linear-to-r max-mobile:from-background max-mobile:from-70% max-mobile:to-transparent max-mobile:pr-4 max-mobile:text-xs'>Libraries</h2>
              <SegmentButton
                active={activeKind === 'figma-library'}
                label={`Figma all (${sourceCounts.get('figma-library') || 0})`}
                onClick={() => updateSelectedKind('figma-library')}
              />
              <SegmentButton
                active={activeKind === 'local-library'}
                label={`Local all (${sourceCounts.get('local-library') || 0})`}
                onClick={() => updateSelectedKind('local-library')}
              />
            </section>

            <section className='grid min-w-0 gap-1 max-mobile:flex max-mobile:overflow-x-auto max-mobile:pb-px'>
              <h2 className='m-0 mb-0.5 text-sm font-extrabold tracking-normal text-muted-foreground max-mobile:sticky max-mobile:left-0 max-mobile:z-1 max-mobile:min-w-15.5 max-mobile:flex-none max-mobile:self-center max-mobile:bg-linear-to-r max-mobile:from-background max-mobile:from-70% max-mobile:to-transparent max-mobile:pr-4 max-mobile:text-xs'>Sources</h2>
              <SegmentButton
                active={activeKind === 'all'}
                label={`All extracted (${sourceCounts.get('all') || 0})`}
                onClick={() => updateSelectedKind('all')}
              />
              <SegmentButton
                active={activeKind === 'figma'}
                label={`Figma extracted (${sourceCounts.get('figma') || 0})`}
                onClick={() => updateSelectedKind('figma')}
              />
              <SegmentButton
                active={activeKind === 'third-party'}
                label={`Third-party extracted (${sourceCounts.get('third-party') || 0})`}
                onClick={() => updateSelectedKind('third-party')}
              />
              <SegmentButton
                active={activeKind === 'local'}
                label={`Local extracted (${sourceCounts.get('local') || 0})`}
                onClick={() => updateSelectedKind('local')}
              />
              <SegmentButton
                active={activeKind === 'warnings'}
                label={`Warnings (${sourceCounts.get('warnings') || 0})`}
                onClick={() => updateSelectedKind('warnings')}
              />
            </section>

            <section className='grid min-w-0 gap-1 max-mobile:flex max-mobile:overflow-x-auto max-mobile:pb-px'>
              <h2 className='m-0 mb-0.5 text-sm font-extrabold tracking-normal text-muted-foreground max-mobile:sticky max-mobile:left-0 max-mobile:z-1 max-mobile:min-w-15.5 max-mobile:flex-none max-mobile:self-center max-mobile:bg-linear-to-r max-mobile:from-background max-mobile:from-70% max-mobile:to-transparent max-mobile:pr-4 max-mobile:text-xs'>Pages</h2>
              <SegmentButton
                active={activePageRoute === 'all'}
                label='All pages'
                onClick={() => updateSelectedPage('all')}
              />
              {inspection.pages.map((page) => (
                <SegmentButton
                  active={activePageRoute === page.route}
                  key={page.route}
                  label={page.route}
                  onClick={() => updateSelectedPage(page.route)}
                />
              ))}
            </section>

            <Diagnostics
              diagnostics={visibleDiagnostics}
              generateCommand={inspection.generateCommand}
            />
          </aside>

          <section className='grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2.5 overflow-hidden'>
            <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-b border-iconcat-line pb-2.5 max-mobile:grid-cols-1 max-mobile:gap-2'>
              <div>
                <h2 className='m-0 text-lg leading-tight'>
                  {mainView === 'css' ? 'CSS file' : selectedKind === 'warnings' ? 'Warnings' : 'Icons'}
                </h2>
                <span className='overflow-hidden text-ellipsis whitespace-nowrap text-sm font-bold text-muted-foreground'>
                  {mainView === 'css'
                    ? cssViewLabel(activePage, selectedArtifact)
                    : selectedKind === 'warnings'
                      ? `${visibleWarnings.length} warnings`
                      : (
                          <>
                            {iconRenderLabel}
                            {selectedPage !== 'all' ? ` on ${selectedPage}` : ''}
                          </>
                        )}
                </span>
              </div>
              {viewAction}
            </div>

            {mainView === 'css'
              ? (
                  <ArtifactExplorer
                    activePage={activePage}
                    artifacts={activeArtifacts}
                    copiedValue={copiedValue}
                    onCopy={copyText}
                    onSelect={selectArtifact}
                    selectedArtifact={selectedArtifact}
                  />
                )
              : (
                  selectedKind === 'warnings'
                    ? (
                        <UnknownIconWarnings
                          selectedWarningIcon={selectedWarningIcon}
                          warnings={visibleWarnings}
                          onSelectWarning={selectWarning}
                        />
                      )
                    : (
                        <MemoIconGrid
                          icons={renderedIcons}
                          onSelect={selectIcon}
                        />
                      )
                )}
          </section>

          {selectedIcon || selectedWarning
            ? (
                <button
                  aria-label='Close detail'
                  className='fixed inset-0 z-[59] hidden cursor-pointer border-0 bg-background/40 p-0 max-mobile:block'
                  onClick={closeIconDetail}
                  type='button'
                />
              )
            : null}
          <aside
            className={cn(
              'grid min-h-0 min-w-0 content-start gap-4.5 overflow-y-auto overflow-x-hidden border-l border-iconcat-line pl-3.5 max-tablet:overflow-visible max-tablet:border-l-0 max-tablet:border-t max-tablet:pt-4 max-tablet:pl-0',
              !selectedIcon && !selectedWarning && 'max-mobile:hidden',
              (selectedIcon || selectedWarning) && 'max-mobile:fixed max-mobile:inset-x-0 max-mobile:bottom-0 max-mobile:z-[60] max-mobile:block max-mobile:max-h-[min(78dvh,calc(var(--spacing)*160))] max-mobile:overflow-auto max-mobile:rounded-t-[calc(var(--spacing)*4.5)] max-mobile:border max-mobile:border-b-0 max-mobile:border-iconcat-line max-mobile:bg-linear-to-b max-mobile:from-background max-mobile:to-background max-mobile:px-3.5 max-mobile:pt-3 max-mobile:pb-4.5 max-mobile:shadow-[0_calc(var(--spacing)*-4.5)_calc(var(--spacing)*13.5)_color-mix(in_oklab,var(--color-fd-primary)_16%,transparent)] max-mobile:before:mx-auto max-mobile:before:mb-3 max-mobile:before:block max-mobile:before:h-1 max-mobile:before:w-10 max-mobile:before:rounded-full max-mobile:before:bg-muted-foreground/30 max-mobile:before:content-[\"\"]',
            )}
          >
            {selectedWarning
              ? (
                  <WarningDetail
                    copiedValue={copiedValue}
                    warning={selectedWarning}
                    onClose={closeIconDetail}
                    onCopy={copyText}
                  />
                )
              : (
                  <IconDetail
                    copiedValue={copiedValue}
                    cssRules={selectedIconCssRules}
                    icon={selectedIcon}
                    onCopy={copyText}
                    onClose={closeIconDetail}
                    onOpenCssFile={showCssArtifact}
                  />
                )}
          </aside>
        </section>
      </section>
    </main>
  )
}

function InspectorSkeleton() {
  return (
    <main className='mx-auto grid h-[calc(100dvh-(var(--spacing)*14))] min-h-0 w-full max-w-[calc(var(--spacing)*350)] p-4.5 text-[length:calc(var(--spacing)*3.75)] leading-normal max-mobile:h-auto max-mobile:min-h-[calc(100dvh-(var(--spacing)*14))] max-mobile:px-3 max-mobile:pt-3.5 max-mobile:pb-24'>
      <section className='grid min-h-0 grid-rows-[auto_auto_minmax(0,1fr)] gap-3.5 max-mobile:grid-rows-[auto] max-mobile:gap-3'>
        <header className='grid grid-cols-[minmax(calc(var(--spacing)*45),0.36fr)_minmax(calc(var(--spacing)*65),1fr)_auto] items-center gap-4 border-b border-iconcat-line pb-3.5 max-tablet:grid-cols-1 max-mobile:gap-2.5 max-mobile:pb-3'>
          <div className='min-w-0'>
            <div className='mb-1 h-8 w-44 rounded-full bg-muted/70 max-mobile:hidden' />
            <h1 className='m-0 text-[length:calc(var(--spacing)*6.25)] font-extrabold leading-tight tracking-normal max-mobile:text-[length:calc(var(--spacing)*5.5)]'>Project Inspector</h1>
          </div>
          <div className='h-12 rounded-lg border border-iconcat-line bg-card/75' />
          <div className='flex flex-wrap justify-end gap-2.5 max-tablet:w-full max-mobile:grid max-mobile:grid-cols-[minmax(0,1fr)_auto] max-mobile:gap-2'>
            <div className='h-10.5 min-w-[calc(var(--spacing)*70)] rounded-lg border border-iconcat-line bg-card/75 max-tablet:w-full max-mobile:h-11 max-mobile:min-w-0' />
            <div className='h-10.5 w-32 rounded-lg bg-primary/20 max-mobile:h-11' />
          </div>
        </header>
        <div className='grid grid-cols-[minmax(calc(var(--spacing)*45),1.2fr)_repeat(5,minmax(calc(var(--spacing)*24),0.72fr))] border-b border-iconcat-line pb-3.5 max-tablet:grid-cols-3 max-mobile:-mx-3 max-mobile:flex max-mobile:gap-2 max-mobile:overflow-x-auto max-mobile:px-3 max-mobile:pb-3'>
          {['Project', 'Mode', 'Icons', 'Files read', 'CSS files', 'Gzip size'].map((label) => (
            <div className='grid min-w-0 gap-1 border-r border-iconcat-line px-3.5 first:pl-0 last:border-r-0 last:pr-0 max-mobile:min-w-33 max-mobile:basis-33 max-mobile:shrink-0 max-mobile:rounded-lg max-mobile:border max-mobile:bg-card/75 max-mobile:px-2.5 max-mobile:py-2' key={label}>
              <span className='text-muted-foreground max-mobile:text-xs'>{label}</span>
              <span className='h-5 w-20 rounded-md bg-muted/70' />
            </div>
          ))}
        </div>
        <div className='grid min-h-0 place-items-center rounded-lg border border-dashed border-iconcat-line bg-card/45 p-8 text-center'>
          <div className='grid gap-2'>
            <strong className='text-lg'>Restoring recent folder</strong>
            <span className='text-muted-foreground'>Checking browser folder permission before rendering project artifacts.</span>
          </div>
        </div>
      </section>
    </main>
  )
}

function createDirectorySource(directory: BrowserDirectoryHandle, result: ProjectFileReadResult): InspectorSource {
  const inspection = inspectProjectFiles(directory.name, result.files)
  inspection.diagnostics.unshift(...result.diagnostics)

  return {
    id: `folder:${directory.name}`,
    inspection,
    title: directory.name,
  }
}

function upsertDirectorySource(sources: InspectorSource[], nextSource: InspectorSource) {
  return [
    ...sources.filter((source) => source.id !== nextSource.id),
    nextSource,
  ]
}

function isDemoSource(sourceId: string) {
  return sourceId.startsWith('demo-')
}

function SourceSelector({
  activeSourceId,
  onDelete,
  onSelect,
  sources,
}: {
  activeSourceId: string
  onDelete: (sourceId: string) => void
  onSelect: (sourceId: string) => void
  sources: InspectorSource[]
}) {
  const activeSource = sources.find((source) => source.id === activeSourceId) || sources[0]

  return (
    <Popover>
      <PopoverTrigger
        aria-label='Project source'
        className='inline-grid min-h-10.5 min-w-[calc(var(--spacing)*70)] cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-lg border border-iconcat-line bg-card/75 px-3 py-0 text-left font-inherit text-foreground hover:border-primary/40 hover:bg-accent/50 max-tablet:w-full max-mobile:min-h-11 max-mobile:min-w-0 max-mobile:px-3'
      >
        <span className='text-sm font-semibold text-muted-foreground'>Source</span>
        <strong className='min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-sm'>
          {activeSource?.title || 'Select source'}
        </strong>
        <span className='icon-[mdi-light--chevron-down] text-lg text-muted-foreground' aria-hidden='true' />
      </PopoverTrigger>
      <PopoverContent
        align='end'
        className='w-[min(calc(var(--spacing)*90),calc(100vw-var(--spacing)*6))] border-iconcat-line bg-[color-mix(in_oklab,var(--color-fd-popover)_95%,transparent)] p-1.5 text-popover-foreground shadow-[0_calc(var(--spacing)*4)_calc(var(--spacing)*12)_color-mix(in_oklab,var(--color-fd-foreground)_14%,transparent)]'
      >
        <div className='grid gap-1'>
          {sources.map((source) => {
            const canDelete = !isDemoSource(source.id)
            const selected = source.id === activeSourceId

            return (
              <div
                className={cn(
                  'grid grid-cols-[minmax(0,1fr)_auto] items-stretch gap-1 rounded-md text-popover-foreground hover:bg-primary/10 hover:text-primary',
                  selected ? 'bg-primary/10 text-primary' : '',
                )}
                key={source.id}
              >
                <PopoverClose asChild>
                  <button
                    aria-current={selected ? 'true' : undefined}
                    className='grid min-h-12 cursor-pointer gap-1 rounded-md border-0 bg-transparent px-2.5 py-2 text-left font-inherit text-inherit'
                    type='button'
                    onClick={() => onSelect(source.id)}
                  >
                    <span className='min-w-0 overflow-hidden text-ellipsis whitespace-nowrap font-bold'>{source.title}</span>
                    <span className='text-sm text-muted-foreground'>
                      {source.inspection.mode}
                      {' · '}
                      {source.inspection.iconCount}
                      {' icons · '}
                      {source.inspection.artifacts.length}
                      {' CSS files'}
                    </span>
                  </button>
                </PopoverClose>
                {canDelete
                  ? (
                      <PopoverClose asChild>
                        <button
                          aria-label={`Delete source ${source.title}`}
                          className='grid min-h-12 w-10 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-muted-foreground hover:bg-destructive/10 hover:text-destructive'
                          title={`Delete ${source.title}`}
                          type='button'
                          onClick={() => onDelete(source.id)}
                        >
                          <span className='icon-[mdi-light--delete] text-xl' aria-hidden='true' />
                        </button>
                      </PopoverClose>
                    )
                  : null}
              </div>
            )
          })}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function dedupeArtifacts(artifacts: CssArtifact[]) {
  const seen = new Set<string>()
  return artifacts.filter((artifact) => {
    if (seen.has(artifact.file)) {
      return false
    }
    seen.add(artifact.file)
    return true
  })
}

function sumDefined(values: Array<number | undefined>) {
  if (values.includes(undefined)) {
    return undefined
  }

  return (values as number[]).reduce((sum, value) => sum + value, 0)
}
