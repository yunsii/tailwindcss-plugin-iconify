'use client'

import { useCallback, useEffect, useId, useReducer, useRef } from 'react'

import type { PointerEvent } from 'react'

import { cn } from '../lib/cn'

interface MermaidDiagramProps {
  chart: string
}

interface Point {
  x: number
  y: number
}

interface MermaidViewState {
  isReady: boolean
  pan: Point
  zoom: number
}

interface MermaidSvgSize {
  height: number
  width: number
}

type MermaidMode = 'dark' | 'light'
type MermaidViewKind = 'inline' | 'preview'

interface MermaidState {
  error?: string
  inlineView: MermaidViewState
  isDragging: boolean
  isExpanded: boolean
  mode: MermaidMode
  previewView: MermaidViewState
  svg?: string
}

type MermaidAction
  = | { type: 'mode-changed', mode: MermaidMode }
    | { type: 'render-started' }
    | { type: 'render-succeeded', svg: string }
    | { type: 'render-failed', error: string }
    | { type: 'expanded-changed', isExpanded: boolean }
    | { type: 'dragging-changed', isDragging: boolean }
    | { type: 'inline-view-changed', view: MermaidViewState | ((current: MermaidViewState) => MermaidViewState) }
    | { type: 'preview-view-changed', view: MermaidViewState | ((current: MermaidViewState) => MermaidViewState) }

function createInitialState(): MermaidState {
  return {
    inlineView: createInitialViewState(),
    isDragging: false,
    isExpanded: false,
    mode: getMermaidMode(),
    previewView: createInitialViewState(),
  }
}

function resolveViewChange(
  current: MermaidViewState,
  next: MermaidViewState | ((current: MermaidViewState) => MermaidViewState),
) {
  return typeof next === 'function' ? next(current) : next
}

function mermaidReducer(state: MermaidState, action: MermaidAction): MermaidState {
  switch (action.type) {
    case 'mode-changed':
      return state.mode === action.mode ? state : { ...state, mode: action.mode }
    case 'render-started':
      return {
        ...state,
        error: undefined,
        inlineView: createInitialViewState(),
        previewView: createInitialViewState(),
        svg: undefined,
      }
    case 'render-succeeded':
      return { ...state, error: undefined, svg: action.svg }
    case 'render-failed':
      return { ...state, error: action.error, svg: undefined }
    case 'expanded-changed':
      return {
        ...state,
        isExpanded: action.isExpanded,
        previewView: action.isExpanded ? createInitialViewState() : state.previewView,
      }
    case 'dragging-changed':
      return { ...state, isDragging: action.isDragging }
    case 'inline-view-changed':
      return { ...state, inlineView: resolveViewChange(state.inlineView, action.view) }
    case 'preview-view-changed':
      return { ...state, previewView: resolveViewChange(state.previewView, action.view) }
    default:
      return state
  }
}

let renderQueue = Promise.resolve()

const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.5
const diagramClass = 'relative my-5.5 min-h-89.5 overflow-hidden rounded-lg border border-iconcat-line bg-[linear-gradient(180deg,color-mix(in_oklab,var(--color-fd-card)_92%,transparent),color-mix(in_oklab,var(--color-fd-accent)_28%,transparent))] p-4.5'
const previewClass = 'fixed inset-0 z-80 grid bg-[color-mix(in_oklab,var(--color-fd-background)_96%,transparent)] p-6'
const toolbarClass = 'absolute top-2.5 right-2.5 z-1 flex overflow-hidden rounded-lg border border-iconcat-line bg-[color-mix(in_oklab,var(--color-fd-card)_92%,transparent)] shadow-[0_calc(var(--spacing)*2.5)_calc(var(--spacing)*6)_color-mix(in_oklab,var(--color-fd-foreground)_10%,transparent)]'
const actionClass = 'grid h-8 w-8.5 cursor-pointer place-items-center border-0 border-r border-iconcat-line bg-transparent font-inherit font-bold leading-none text-foreground last:border-r-0 hover:not-disabled:bg-[color-mix(in_oklab,var(--color-fd-accent)_72%,transparent)] disabled:cursor-not-allowed disabled:text-muted-foreground disabled:opacity-50 [&_[class^=icon-\\[]]:size-4 [&_[class^=icon-\\[]]:text-current'
const viewportClass = 'overflow-hidden cursor-grab touch-none select-none data-[dragging=true]:cursor-grabbing'
const canvasClass = 'w-fit origin-top-left opacity-0 will-change-transform data-[ready=true]:opacity-100'

function clampZoom(value: number) {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(value * 100) / 100))
}

function createInitialViewState(): MermaidViewState {
  return {
    isReady: false,
    pan: { x: 0, y: 0 },
    zoom: 1,
  }
}

function getSvgSize(svgElement: SVGSVGElement): MermaidSvgSize {
  const svgBox = svgElement.viewBox.baseVal
  const svgRect = svgElement.getBoundingClientRect()

  return {
    height: svgBox.height || svgRect.height,
    width: svgBox.width || svgRect.width,
  }
}

function getMermaidMode(): MermaidMode {
  if (typeof document === 'undefined') {
    return 'light'
  }

  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

const mermaidFontFamily = 'Inter, "Noto Sans SC", ui-sans-serif, system-ui, sans-serif'

function getMermaidThemeVariables(mode: MermaidMode) {
  if (mode === 'dark') {
    return {
      background: 'transparent',
      fontFamily: mermaidFontFamily,
      primaryColor: '#10322f',
      primaryTextColor: '#d9fff7',
      primaryBorderColor: '#5eead4',
      lineColor: '#5eead4',
      secondaryColor: '#132f3a',
      secondaryTextColor: '#d9fff7',
      secondaryBorderColor: '#38bdf8',
      tertiaryColor: '#17212a',
      tertiaryTextColor: '#d9fff7',
      noteBkgColor: '#16332e',
      noteTextColor: '#d9fff7',
      noteBorderColor: '#5eead4',
      clusterBkg: '#101f25',
      clusterBorder: '#2dd4bf',
      edgeLabelBackground: '#0b171b',
    }
  }

  return {
    background: 'transparent',
    fontFamily: mermaidFontFamily,
    primaryColor: '#ecfdf5',
    primaryTextColor: '#0f2926',
    primaryBorderColor: '#0f766e',
    lineColor: '#0f766e',
    secondaryColor: '#f0fdfa',
    secondaryTextColor: '#0f2926',
    secondaryBorderColor: '#0ea5e9',
    tertiaryColor: '#f8fafc',
    tertiaryTextColor: '#0f2926',
    noteBkgColor: '#f0fdfa',
    noteTextColor: '#0f2926',
    noteBorderColor: '#0f766e',
    clusterBkg: '#f8fafc',
    clusterBorder: '#0f766e',
    edgeLabelBackground: '#ffffff',
  }
}

async function renderMermaid(id: string, chart: string, mode: MermaidMode) {
  const mermaid = (await import('mermaid')).default

  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: 'base',
    themeVariables: getMermaidThemeVariables(mode),
  })

  return mermaid.render(id, chart)
}

function enqueueRender(id: string, chart: string, mode: MermaidMode) {
  const result = renderQueue.then(() => renderMermaid(id, chart, mode))
  renderQueue = result.then(
    () => undefined,
    () => undefined,
  )
  return result
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const id = useId().replaceAll(':', '')
  const inlineViewportRef = useRef<HTMLDivElement>(null)
  const inlineCanvasRef = useRef<HTMLDivElement>(null)
  const previewViewportRef = useRef<HTMLDivElement>(null)
  const previewCanvasRef = useRef<HTMLDivElement>(null)
  const renderedSvgRef = useRef<string>('')
  const lastPointRef = useRef<Point | undefined>(undefined)
  const inlineUserAdjustedRef = useRef(false)
  const previewUserAdjustedRef = useRef(false)
  const activeViewRef = useRef<MermaidViewKind>('inline')
  const [state, dispatch] = useReducer(mermaidReducer, undefined, createInitialState)
  const { error, inlineView, isDragging, isExpanded, mode, previewView, svg } = state

  useEffect(() => {
    dispatch({ mode: getMermaidMode(), type: 'mode-changed' })

    const observer = new MutationObserver(() => {
      dispatch({ mode: getMermaidMode(), type: 'mode-changed' })
    })

    observer.observe(document.documentElement, {
      attributeFilter: ['class'],
      attributes: true,
    })

    return () => {
      observer.disconnect()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    inlineUserAdjustedRef.current = false
    previewUserAdjustedRef.current = false
    dispatch({ type: 'render-started' })

    void enqueueRender(`mermaid-${id}-${mode}`, chart, mode).then(
      ({ svg }) => {
        if (!cancelled) {
          dispatch({ svg, type: 'render-succeeded' })
        }
      },
      (cause) => {
        if (!cancelled) {
          dispatch({
            error: cause instanceof Error ? cause.message : 'Unable to render diagram.',
            type: 'render-failed',
          })
        }
      },
    )

    return () => {
      cancelled = true
    }
  }, [chart, id, mode])

  useEffect(() => {
    if (!isExpanded) {
      return undefined
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        dispatch({ isExpanded: false, type: 'expanded-changed' })
      }
    }

    document.body.classList.add('mermaid-preview-open')
    window.addEventListener('keydown', handleKeyDown)

    return () => {
      document.body.classList.remove('mermaid-preview-open')
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [isExpanded])

  const fitView = useCallback((kind: MermaidViewKind) => {
    const viewport = kind === 'inline' ? inlineViewportRef.current : previewViewportRef.current
    const svgElement = (kind === 'inline' ? inlineCanvasRef.current : previewCanvasRef.current)
      ?.querySelector('svg')

    if (!viewport || !svgElement) {
      return
    }

    const viewportRect = viewport.getBoundingClientRect()
    const { height: svgHeight, width: svgWidth } = getSvgSize(svgElement)

    if (!viewportRect.width || !viewportRect.height || !svgWidth || !svgHeight) {
      return
    }

    const nextZoom = clampZoom(Math.min(
      1,
      (viewportRect.width - 32) / svgWidth,
      (viewportRect.height - 32) / svgHeight,
    ))
    const nextPan = {
      x: Math.round((viewportRect.width - svgWidth * nextZoom) / 2),
      y: Math.round((viewportRect.height - svgHeight * nextZoom) / 2),
    }

    const nextView = {
      isReady: true,
      pan: nextPan,
      zoom: nextZoom,
    }

    if (kind === 'inline') {
      dispatch({ type: 'inline-view-changed', view: nextView })
    } else {
      dispatch({ type: 'preview-view-changed', view: nextView })
    }
  }, [])

  const scheduleFitView = useCallback((kind: MermaidViewKind) => {
    let innerFrame = 0
    const outerFrame = window.requestAnimationFrame(() => {
      innerFrame = window.requestAnimationFrame(() => fitView(kind))
    })

    return () => {
      window.cancelAnimationFrame(outerFrame)
      window.cancelAnimationFrame(innerFrame)
    }
  }, [fitView])

  useEffect(() => {
    if (!svg) {
      return undefined
    }

    const cancelFit = scheduleFitView('inline')
    const observer = new ResizeObserver(() => {
      if (!inlineUserAdjustedRef.current) {
        fitView('inline')
      }
    })

    if (inlineViewportRef.current) {
      observer.observe(inlineViewportRef.current)
    }

    return () => {
      cancelFit()
      observer.disconnect()
    }
  }, [fitView, scheduleFitView, svg])

  useEffect(() => {
    const nextSvg = svg ?? ''
    renderedSvgRef.current = nextSvg

    if (inlineCanvasRef.current && inlineCanvasRef.current.innerHTML !== nextSvg) {
      inlineCanvasRef.current.innerHTML = nextSvg
    }

    if (previewCanvasRef.current && previewCanvasRef.current.innerHTML !== nextSvg) {
      previewCanvasRef.current.innerHTML = nextSvg
    }
  }, [svg, isExpanded])

  useEffect(() => {
    if (!svg || !isExpanded) {
      return undefined
    }

    previewUserAdjustedRef.current = false
    dispatch({ type: 'preview-view-changed', view: createInitialViewState() })

    const cancelFit = scheduleFitView('preview')
    const observer = new ResizeObserver(() => {
      if (!previewUserAdjustedRef.current) {
        fitView('preview')
      }
    })

    if (previewViewportRef.current) {
      observer.observe(previewViewportRef.current)
    }

    return () => {
      cancelFit()
      observer.disconnect()
    }
  }, [fitView, isExpanded, scheduleFitView, svg])

  const resetView = useCallback((kind: MermaidViewKind) => {
    if (kind === 'inline') {
      inlineUserAdjustedRef.current = false
      dispatch({ type: 'inline-view-changed', view: createInitialViewState() })
    } else {
      previewUserAdjustedRef.current = false
      dispatch({ type: 'preview-view-changed', view: createInitialViewState() })
    }

    scheduleFitView(kind)
  }, [scheduleFitView])

  const zoomBy = useCallback((kind: MermaidViewKind, delta: number) => {
    const canvas = kind === 'inline' ? inlineCanvasRef.current : previewCanvasRef.current
    const svgElement = canvas?.querySelector('svg')

    if (!svgElement) {
      return
    }

    const { height: svgHeight, width: svgWidth } = getSvgSize(svgElement)

    if (!svgWidth || !svgHeight) {
      return
    }

    const updateView = (current: MermaidViewState) => {
      const nextZoom = clampZoom(current.zoom + delta)
      const contentCenter = {
        x: svgWidth / 2,
        y: svgHeight / 2,
      }
      const viewportCenter = {
        x: current.pan.x + contentCenter.x * current.zoom,
        y: current.pan.y + contentCenter.y * current.zoom,
      }

      return {
        ...current,
        pan: {
          x: Math.round(viewportCenter.x - contentCenter.x * nextZoom),
          y: Math.round(viewportCenter.y - contentCenter.y * nextZoom),
        },
        zoom: nextZoom,
      }
    }

    if (kind === 'inline') {
      inlineUserAdjustedRef.current = true
      dispatch({ type: 'inline-view-changed', view: updateView })
    } else {
      previewUserAdjustedRef.current = true
      dispatch({ type: 'preview-view-changed', view: updateView })
    }
  }, [])

  const handlePointerDown = useCallback((kind: MermaidViewKind, event: PointerEvent<HTMLDivElement>) => {
    if (!svg || event.button !== 0) {
      return
    }

    event.preventDefault()
    activeViewRef.current = kind
    if (kind === 'inline') {
      inlineUserAdjustedRef.current = true
    } else {
      previewUserAdjustedRef.current = true
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    lastPointRef.current = { x: event.clientX, y: event.clientY }
    dispatch({ isDragging: true, type: 'dragging-changed' })
  }, [svg])

  const handlePointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const lastPoint = lastPointRef.current

    if (!isDragging || !lastPoint) {
      return
    }

    event.preventDefault()
    const nextPoint = { x: event.clientX, y: event.clientY }
    const deltaX = nextPoint.x - lastPoint.x
    const deltaY = nextPoint.y - lastPoint.y

    lastPointRef.current = nextPoint
    if (activeViewRef.current === 'inline') {
      dispatch({ type: 'inline-view-changed', view: (current) => ({
        ...current,
        pan: {
          x: current.pan.x + deltaX,
          y: current.pan.y + deltaY,
        },
      }) })
    } else {
      dispatch({ type: 'preview-view-changed', view: (current) => ({
        ...current,
        pan: {
          x: current.pan.x + deltaX,
          y: current.pan.y + deltaY,
        },
      }) })
    }
  }, [isDragging])

  const endDrag = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    lastPointRef.current = undefined
    dispatch({ isDragging: false, type: 'dragging-changed' })
  }, [])

  const openPreview = useCallback(() => {
    previewUserAdjustedRef.current = false
    dispatch({ isExpanded: true, type: 'expanded-changed' })
  }, [])

  const closePreview = useCallback(() => {
    dispatch({ isExpanded: false, type: 'expanded-changed' })
  }, [])

  const renderDiagramContent = (kind: MermaidViewKind, view: MermaidViewState) => {
    const viewportRef = kind === 'inline' ? inlineViewportRef : previewViewportRef
    const canvasRef = kind === 'inline' ? inlineCanvasRef : previewCanvasRef

    return (
      <>
        <div className={toolbarClass} aria-label='Diagram controls'>
          <button
            aria-label='Zoom out'
            className={actionClass}
            disabled={!view.isReady || view.zoom <= MIN_ZOOM}
            title='Zoom out'
            type='button'
            onClick={() => zoomBy(kind, -0.2)}
          >
            <span aria-hidden='true' className='icon-[mdi-light--minus]' />
          </button>
          <button
            aria-label='Current zoom'
            className={`${actionClass} w-14.5 text-xs`}
            disabled
            title='Current zoom'
            type='button'
          >
            {Math.round(view.zoom * 100)}
            %
          </button>
          <button
            aria-label='Auto fit'
            className={actionClass}
            disabled={!view.isReady}
            title='Auto fit'
            type='button'
            onClick={() => resetView(kind)}
          >
            <span aria-hidden='true' className='icon-[mdi--fit-to-screen]' />
          </button>
          <button
            aria-label='Zoom in'
            className={actionClass}
            disabled={!view.isReady || view.zoom >= MAX_ZOOM}
            title='Zoom in'
            type='button'
            onClick={() => zoomBy(kind, 0.2)}
          >
            <span aria-hidden='true' className='icon-[mdi-light--plus]' />
          </button>
          <button
            aria-label={isExpanded ? 'Close full screen preview' : 'Open full screen preview'}
            className={actionClass}
            title={isExpanded ? 'Close full screen preview' : 'Open full screen preview'}
            type='button'
            onClick={isExpanded ? closePreview : openPreview}
          >
            {isExpanded
              ? <span aria-hidden='true' className='icon-[mdi-light--fullscreen-exit]' />
              : <span aria-hidden='true' className='icon-[mdi-light--fullscreen]' />}
          </button>
        </div>
        <div
          ref={viewportRef}
          className={cn(viewportClass, kind === 'preview' ? 'h-[calc(100dvh-(var(--spacing)*12))] min-h-0' : 'min-h-80')}
          data-dragging={isDragging}
          onDragStart={(event) => event.preventDefault()}
          onPointerCancel={endDrag}
          onPointerDown={(event) => handlePointerDown(kind, event)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
        >
          <div
            ref={canvasRef}
            className={canvasClass}
            data-ready={view.isReady}
            style={{
              transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})`,
            }}
          />
        </div>
      </>
    )
  }

  return (
    <figure className={diagramClass}>
      {svg
        ? (
            <>
              {!isExpanded ? renderDiagramContent('inline', inlineView) : null}
              {isExpanded
                ? (
                    <div
                      aria-label='Diagram full screen preview'
                      aria-modal='true'
                      className={previewClass}
                      role='dialog'
                    >
                      {renderDiagramContent('preview', previewView)}
                    </div>
                  )
                : null}
            </>
          )
        : (
            <pre aria-hidden={!error} className='m-0 min-h-55 bg-transparent'>
              <code>{error ? chart : ''}</code>
            </pre>
          )}
    </figure>
  )
}
