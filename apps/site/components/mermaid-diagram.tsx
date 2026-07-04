'use client'

import { useCallback, useEffect, useId, useRef, useState } from 'react'

import type { PointerEvent } from 'react'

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

let renderQueue = Promise.resolve()

const MIN_ZOOM = 0.25
const MAX_ZOOM = 2.5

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

function getMermaidThemeVariables(mode: MermaidMode) {
  if (mode === 'dark') {
    return {
      background: 'transparent',
      fontFamily: 'ui-sans-serif, system-ui, sans-serif',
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
    fontFamily: 'ui-sans-serif, system-ui, sans-serif',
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
  const lastPointRef = useRef<Point | undefined>(undefined)
  const inlineUserAdjustedRef = useRef(false)
  const previewUserAdjustedRef = useRef(false)
  const activeViewRef = useRef<MermaidViewKind>('inline')
  const [svg, setSvg] = useState<string>()
  const [error, setError] = useState<string>()
  const [inlineView, setInlineView] = useState<MermaidViewState>(() => createInitialViewState())
  const [previewView, setPreviewView] = useState<MermaidViewState>(() => createInitialViewState())
  const [isDragging, setIsDragging] = useState(false)
  const [isExpanded, setIsExpanded] = useState(false)
  const [mode, setMode] = useState<MermaidMode>(() => getMermaidMode())

  useEffect(() => {
    setMode(getMermaidMode())

    const observer = new MutationObserver(() => {
      setMode(getMermaidMode())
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
    setSvg(undefined)
    inlineUserAdjustedRef.current = false
    previewUserAdjustedRef.current = false
    setInlineView(createInitialViewState())
    setPreviewView(createInitialViewState())

    void enqueueRender(`mermaid-${id}-${mode}`, chart, mode).then(
      ({ svg }) => {
        if (!cancelled) {
          setSvg(svg)
          setError(undefined)
        }
      },
      (cause) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : 'Unable to render diagram.')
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
        setIsExpanded(false)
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
      setInlineView(nextView)
    } else {
      setPreviewView(nextView)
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
    if (!svg || !isExpanded) {
      return undefined
    }

    previewUserAdjustedRef.current = false
    setPreviewView(createInitialViewState())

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
      setInlineView(createInitialViewState())
    } else {
      previewUserAdjustedRef.current = false
      setPreviewView(createInitialViewState())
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
      setInlineView(updateView)
    } else {
      previewUserAdjustedRef.current = true
      setPreviewView(updateView)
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
    setIsDragging(true)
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
      setInlineView((current) => ({
        ...current,
        pan: {
          x: current.pan.x + deltaX,
          y: current.pan.y + deltaY,
        },
      }))
    } else {
      setPreviewView((current) => ({
        ...current,
        pan: {
          x: current.pan.x + deltaX,
          y: current.pan.y + deltaY,
        },
      }))
    }
  }, [isDragging])

  const endDrag = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    lastPointRef.current = undefined
    setIsDragging(false)
  }, [])

  const openPreview = useCallback(() => {
    previewUserAdjustedRef.current = false
    setPreviewView(createInitialViewState())
    setIsExpanded(true)
  }, [])

  const closePreview = useCallback(() => {
    setIsExpanded(false)
  }, [])

  const renderDiagramContent = (kind: MermaidViewKind, view: MermaidViewState) => {
    const viewportRef = kind === 'inline' ? inlineViewportRef : previewViewportRef
    const canvasRef = kind === 'inline' ? inlineCanvasRef : previewCanvasRef

    return (
      <>
        <div className='mermaid-toolbar' aria-label='Diagram controls'>
          <button
            aria-label='Zoom out'
            className='mermaid-action'
            disabled={!view.isReady || view.zoom <= MIN_ZOOM}
            title='Zoom out'
            type='button'
            onClick={() => zoomBy(kind, -0.2)}
          >
            <span aria-hidden='true' className='icon-[mdi-light--minus]' />
          </button>
          <button
            aria-label='Current zoom'
            className='mermaid-action mermaid-action-wide'
            disabled
            title='Current zoom'
            type='button'
          >
            {Math.round(view.zoom * 100)}
            %
          </button>
          <button
            aria-label='Auto fit'
            className='mermaid-action'
            disabled={!view.isReady}
            title='Auto fit'
            type='button'
            onClick={() => resetView(kind)}
          >
            <span aria-hidden='true' className='icon-[mdi--fit-to-screen]' />
          </button>
          <button
            aria-label='Zoom in'
            className='mermaid-action'
            disabled={!view.isReady || view.zoom >= MAX_ZOOM}
            title='Zoom in'
            type='button'
            onClick={() => zoomBy(kind, 0.2)}
          >
            <span aria-hidden='true' className='icon-[mdi-light--plus]' />
          </button>
          <button
            aria-label={isExpanded ? 'Close full screen preview' : 'Open full screen preview'}
            className='mermaid-action'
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
          className='mermaid-viewport'
          data-dragging={isDragging}
          onDragStart={(event) => event.preventDefault()}
          onPointerCancel={endDrag}
          onPointerDown={(event) => handlePointerDown(kind, event)}
          onPointerMove={handlePointerMove}
          onPointerUp={endDrag}
        >
          <div
            ref={canvasRef}
            className='mermaid-canvas'
            data-ready={view.isReady}
            style={{
              transform: `translate(${view.pan.x}px, ${view.pan.y}px) scale(${view.zoom})`,
            }}
            dangerouslySetInnerHTML={{ __html: svg ?? '' }}
          />
        </div>
      </>
    )
  }

  return (
    <figure className='mermaid-diagram'>
      {svg
        ? (
            <>
              {!isExpanded ? renderDiagramContent('inline', inlineView) : null}
              {isExpanded
                ? (
                    <div
                      aria-label='Diagram full screen preview'
                      aria-modal='true'
                      className='mermaid-preview'
                      role='dialog'
                    >
                      {renderDiagramContent('preview', previewView)}
                    </div>
                  )
                : null}
            </>
          )
        : (
            <pre aria-hidden={!error} className='mermaid-source'>
              <code>{error ? chart : ''}</code>
            </pre>
          )}
    </figure>
  )
}
