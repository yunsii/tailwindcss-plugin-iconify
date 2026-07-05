'use client'

import { startTransition, useCallback, useDeferredValue, useMemo, useState } from 'react'

import {
  Eyebrow,
  PrimaryButton,
} from '../../components/ui'
import { cn } from '../../lib/cn'
import { formatBytes } from './format'
import {
  ArtifactExplorer,
  Diagnostics,
  IconDetail,
  MainViewSwitch,
  MemoIconGrid,
  SegmentButton,
  SummaryMetric,
} from './inspector-ui'
import {
  findArtifactForPage,
  findIconCssRules,
  inspectProjectFiles,
  readDirectoryFiles,
} from './project-data'

import type {
  BrowserDirectoryHandle,
  CssArtifact,
  InspectorIcon,
  InspectorSource,
  MainView,
} from './types'

const INITIAL_RENDER_LIMIT = 160
const RENDER_LIMIT_STEP = 160

function cssViewLabel(activePage: { route: string } | undefined, artifact: CssArtifact | undefined) {
  if (activePage) {
    return artifact ? `${activePage.route} · ${artifact.file}` : activePage.route
  }

  return artifact?.file || 'Generated CSS artifacts'
}

export function ProjectInspector({
  initialSources,
}: {
  initialSources: InspectorSource[]
}) {
  const [sources, setSources] = useState<InspectorSource[]>(initialSources)
  const [activeSourceId, setActiveSourceId] = useState('demo-page')
  const [loading, setLoading] = useState(false)
  const [query, setQuery] = useState('')
  const [activeKind, setActiveKind] = useState('all')
  const [activePageRoute, setActivePageRoute] = useState('all')
  const [selectedKind, setSelectedKind] = useState('all')
  const [selectedPage, setSelectedPage] = useState('all')
  const [selectedArtifactFile, setSelectedArtifactFile] = useState<string>()
  const [selectedIconId, setSelectedIconId] = useState<string>()
  const [mainView, setMainView] = useState<MainView>('icons')
  const [copiedValue, setCopiedValue] = useState<string>()
  const [displayLimit, setDisplayLimit] = useState(INITIAL_RENDER_LIMIT)
  const [error, setError] = useState<string>()
  const deferredQuery = useDeferredValue(query)
  const activeSource = sources.find((source) => source.id === activeSourceId) || sources[0]
  const inspection = activeSource.inspection

  const allIcons = useMemo(() => inspection.surfaces.flatMap((surface) => surface.icons), [inspection])
  const iconById = useMemo(() => {
    const icons = new Map<string, InspectorIcon>()
    for (const icon of allIcons) {
      icons.set(icon.id, icon)
    }
    return icons
  }, [allIcons])

  const visibleIcons = useMemo(() => {
    const normalizedQuery = deferredQuery.trim().toLowerCase()
    const icons: InspectorIcon[] = []

    for (const surface of inspection.surfaces) {
      if (selectedKind !== 'all' && surface.kind !== selectedKind) {
        continue
      }

      for (const icon of surface.icons) {
        const pageMatched = selectedPage === 'all'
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
  }, [deferredQuery, inspection, selectedKind, selectedPage])

  const selectedIcon = selectedIconId ? iconById.get(selectedIconId) : undefined
  const selectedIconCssRules = useMemo(() => (
    selectedIcon ? findIconCssRules(selectedIcon, inspection.artifacts) : []
  ), [inspection.artifacts, selectedIcon])

  const renderedIcons = useMemo(
    () => visibleIcons.slice(0, displayLimit),
    [displayLimit, visibleIcons],
  )

  const sourceCounts = useMemo(() => {
    const counts = new Map<string, number>([['all', inspection.iconCount]])
    for (const surface of inspection.surfaces) {
      counts.set(surface.kind, (counts.get(surface.kind) || 0) + surface.icons.length)
    }
    return counts
  }, [inspection])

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
    allowlisted: allIcons.filter((icon) => icon.allowlisted).length,
    fixed: allIcons.filter((icon) => icon.colorMode === 'fixed').length,
    recolorable: allIcons.filter((icon) => icon.colorMode === 'recolorable').length,
  }), [allIcons])
  const cssStats = useMemo(() => {
    const artifacts = dedupeArtifacts(inspection.artifacts)
    return {
      bytes: sumDefined(artifacts.map((artifact) => artifact.bytes)),
      files: artifacts.length,
      gzipBytes: sumDefined(artifacts.map((artifact) => artifact.gzipBytes)),
    }
  }, [inspection.artifacts])

  function resetDisplayLimit() {
    setDisplayLimit(INITIAL_RENDER_LIMIT)
  }

  function updateQuery(value: string) {
    setQuery(value)
    resetDisplayLimit()
  }

  function updateSelectedKind(value: string) {
    setActiveKind(value)
    startTransition(() => {
      setSelectedKind(value)
      resetDisplayLimit()
    })
  }

  function updateSelectedPage(value: string) {
    setActivePageRoute(value)
    startTransition(() => {
      setSelectedPage(value)
      if (mainView === 'css') {
        setSelectedArtifactFile(findArtifactForPage(value, inspection)?.file)
      }
      resetDisplayLimit()
    })
  }

  function updateMainView(view: MainView) {
    setMainView(view)
    if (view === 'css') {
      setSelectedIconId(undefined)
      setSelectedArtifactFile((current) => current || findArtifactForPage(selectedPage, inspection)?.file)
    }
  }

  function showCssArtifact(artifact?: CssArtifact) {
    setMainView('css')
    setSelectedIconId(undefined)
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
      const files = await readDirectoryFiles(directory)
      const nextInspection = inspectProjectFiles(directory.name, files)
      const nextSource: InspectorSource = {
        id: `folder:${directory.name}:${Date.now()}`,
        inspection: nextInspection,
        title: directory.name,
      }
      startTransition(() => {
        setSources((current) => [
          ...current.filter((source) => source.title !== directory.name || !source.id.startsWith('folder:')),
          nextSource,
        ])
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
    setMainView('icons')
    setDisplayLimit(INITIAL_RENDER_LIMIT)
  }

  function selectSource(sourceId: string) {
    setError(undefined)
    startTransition(() => {
      setActiveSourceId(sourceId)
      resetInspectorState()
    })
  }

  const selectIcon = useCallback((id: string) => {
    setMainView('icons')
    setSelectedIconId(id)
  }, [])

  const closeIconDetail = useCallback(() => {
    setSelectedIconId(undefined)
  }, [])

  const loadMoreIcons = useCallback(() => {
    setDisplayLimit((current) => current + RENDER_LIMIT_STEP)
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
            <label className='inline-grid min-h-10.5 grid-cols-[auto_minmax(calc(var(--spacing)*37.5),calc(var(--spacing)*55))] items-center gap-2 rounded-lg border border-iconcat-line bg-card/75 px-3 py-0 max-tablet:w-full max-tablet:grid-cols-[auto_minmax(0,1fr)] max-mobile:min-h-11 max-mobile:px-3'>
              <span className='text-sm font-semibold text-muted-foreground'>Source</span>
              <select
                aria-label='Project source'
                className='min-w-0 border-0 bg-transparent font-bold text-foreground outline-0 max-mobile:text-[length:calc(var(--spacing)*3.75)]'
                id='inspector-source'
                name='inspector-source'
                onChange={(event) => selectSource(event.target.value)}
                value={activeSourceId}
              >
                {sources.map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.title}
                  </option>
                ))}
              </select>
            </label>
            <PrimaryButton className='max-mobile:min-h-11 max-mobile:px-3 max-mobile:whitespace-nowrap' type='button' onClick={chooseFolder} disabled={loading}>
              {loading ? 'Importing...' : 'Import folder'}
            </PrimaryButton>
          </div>
        </header>

        {error
          ? <div className='rounded-lg border border-red-600/45 bg-card/85 px-3.5 py-3'>{error}</div>
          : null}

        <section className='grid grid-cols-[minmax(calc(var(--spacing)*45),1.2fr)_repeat(8,minmax(calc(var(--spacing)*24),0.72fr))] border-b border-iconcat-line pb-3.5 max-tablet:grid-cols-3 max-mobile:-mx-3 max-mobile:flex max-mobile:snap-x max-mobile:gap-2 max-mobile:overflow-x-auto max-mobile:px-3 max-mobile:pb-3' aria-label='Project summary'>
          <SummaryMetric label='Project' value={inspection.name} />
          <SummaryMetric label='Mode' value={inspection.mode} />
          <SummaryMetric label='Icons' value={`${visibleIcons.length}/${inspection.iconCount}`} />
          <SummaryMetric label='Files read' value={String(inspection.filesRead)} />
          <SummaryMetric label='CSS files' value={String(cssStats.files)} />
          <SummaryMetric label='CSS size' value={cssStats.bytes === undefined ? '-' : formatBytes(cssStats.bytes)} />
          <SummaryMetric label='Gzip size' value={cssStats.gzipBytes === undefined ? '-' : formatBytes(cssStats.gzipBytes)} />
          <SummaryMetric label='Recolorable' value={String(iconStats.recolorable)} />
          <SummaryMetric label='Fixed colors' value={String(iconStats.fixed)} />
          <SummaryMetric label='Allowlisted' value={String(iconStats.allowlisted)} />
        </section>

        <section
          className={cn(
            'grid min-h-0 grid-cols-[calc(var(--spacing)*62)_minmax(calc(var(--spacing)*95),1fr)_calc(var(--spacing)*85)] items-stretch gap-4.5 overflow-hidden max-tablet:grid-cols-1 max-tablet:overflow-visible max-mobile:flex max-mobile:flex-col max-mobile:gap-3.5',
          )}
        >
          <aside className='grid min-h-0 content-start gap-3.5 overflow-auto border-r border-iconcat-line pr-3.5 max-tablet:border-r-0 max-tablet:border-b max-tablet:pb-4 max-tablet:pr-0 max-mobile:mx-[-12px] max-mobile:gap-2 max-mobile:px-3 max-mobile:pb-3'>
            <section className='grid min-w-0 gap-1 max-mobile:flex max-mobile:overflow-x-auto max-mobile:pb-px'>
              <h2 className='m-0 mb-0.5 text-sm font-extrabold tracking-normal text-muted-foreground max-mobile:sticky max-mobile:left-0 max-mobile:z-1 max-mobile:min-w-15.5 max-mobile:flex-none max-mobile:self-center max-mobile:bg-linear-to-r max-mobile:from-background max-mobile:from-70% max-mobile:to-transparent max-mobile:pr-4 max-mobile:text-xs'>Sources</h2>
              <SegmentButton
                active={activeKind === 'all'}
                label={`All (${sourceCounts.get('all') || 0})`}
                onClick={() => updateSelectedKind('all')}
              />
              <SegmentButton
                active={activeKind === 'extracted'}
                label={`Extracted (${sourceCounts.get('extracted') || 0})`}
                onClick={() => updateSelectedKind('extracted')}
              />
              <SegmentButton
                active={activeKind === 'local'}
                label={`Local JSON (${sourceCounts.get('local') || 0})`}
                onClick={() => updateSelectedKind('local')}
              />
              <SegmentButton
                active={activeKind === 'figma'}
                label={`Figma JSON (${sourceCounts.get('figma') || 0})`}
                onClick={() => updateSelectedKind('figma')}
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
              diagnostics={inspection.diagnostics}
              generateCommand={inspection.generateCommand}
            />
          </aside>

          <section className='grid min-h-0 min-w-0 grid-rows-[auto_minmax(0,1fr)] gap-2.5'>
            <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 border-b border-iconcat-line pb-2.5 max-mobile:grid-cols-1 max-mobile:gap-2'>
              <div>
                <h2 className='m-0 text-lg leading-tight'>{mainView === 'css' ? 'CSS file' : 'Icons'}</h2>
                <span className='overflow-hidden text-ellipsis whitespace-nowrap text-sm font-bold text-muted-foreground'>
                  {mainView === 'css'
                    ? cssViewLabel(activePage, selectedArtifact)
                    : (
                        <>
                          {visibleIcons.length}
                          {' shown'}
                          {selectedPage !== 'all' ? ` on ${selectedPage}` : ''}
                        </>
                      )}
                </span>
              </div>
              <MainViewSwitch
                activeView={mainView}
                disabled={!activeArtifacts.length}
                onChange={updateMainView}
              />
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
                  <MemoIconGrid
                    icons={renderedIcons}
                    onLoadMore={loadMoreIcons}
                    onSelect={selectIcon}
                    totalIcons={visibleIcons.length}
                  />
                )}
          </section>

          {selectedIcon
            ? (
                <button
                  aria-label='Close icon detail'
                  className='fixed inset-0 z-[59] hidden cursor-pointer border-0 bg-background/40 p-0 max-mobile:block'
                  onClick={closeIconDetail}
                  type='button'
                />
              )
            : null}
          <aside
            className={cn(
              'grid min-h-0 content-start gap-4.5 overflow-auto border-l border-iconcat-line pl-3.5 max-tablet:overflow-visible max-tablet:border-l-0 max-tablet:border-t max-tablet:pt-4 max-tablet:pl-0',
              !selectedIcon && 'max-mobile:hidden',
              selectedIcon && 'max-mobile:fixed max-mobile:inset-x-0 max-mobile:bottom-0 max-mobile:z-[60] max-mobile:block max-mobile:max-h-[min(78dvh,calc(var(--spacing)*160))] max-mobile:overflow-auto max-mobile:rounded-t-[calc(var(--spacing)*4.5)] max-mobile:border max-mobile:border-b-0 max-mobile:border-iconcat-line max-mobile:bg-linear-to-b max-mobile:from-background max-mobile:to-background max-mobile:px-3.5 max-mobile:pt-3 max-mobile:pb-4.5 max-mobile:shadow-[0_calc(var(--spacing)*-4.5)_calc(var(--spacing)*13.5)_color-mix(in_oklab,var(--color-fd-primary)_16%,transparent)] max-mobile:before:mx-auto max-mobile:before:mb-3 max-mobile:before:block max-mobile:before:h-1 max-mobile:before:w-10 max-mobile:before:rounded-full max-mobile:before:bg-muted-foreground/30 max-mobile:before:content-[\"\"]',
            )}
          >
            <IconDetail
              copiedValue={copiedValue}
              cssRules={selectedIconCssRules}
              icon={selectedIcon}
              onCopy={copyText}
              onClose={closeIconDetail}
              onOpenCssFile={showCssArtifact}
            />
          </aside>
        </section>
      </section>
    </main>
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
