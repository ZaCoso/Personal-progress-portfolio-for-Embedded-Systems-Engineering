import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type SetStateAction } from 'react'
import { arrangeVisibleYears, coverHeight, coverWidth, createReadingConstellation, fitBookInYear, plotCenter, plotSize, starColors } from '../data/readingConstellation'

import { BookStatusMark } from './BookStatusMark'

type Point = { x: number; y: number }
type Camera = Point & { zoom: number }
type Viewport = { width: number; height: number }
type MapView = { center: Point; stretch: number; fitScale: number }
type Constellation = ReturnType<typeof createReadingConstellation>
type Star = Constellation['stars'][number]
type Gesture = { pointerId: number; start: Point; moved: boolean; scale: number; stretch: number } & (
  | { kind: 'map'; camera: Camera }
  | { kind: 'book'; star: Star; origin: Point }
)

const minZoom = 0.45
const maxZoom = 5
const fittedCamera: Camera = { ...plotCenter, zoom: 1 }

function mapView({ width, height }: Viewport, radius: number): MapView {
  const stretch = Math.max(1, Math.min(1.85, width / height))
  const horizontal = (width - 24) / (2 * (radius * stretch + 12))
  const vertical = (height - 24) / (2 * (radius + 14))

  return { center: { x: width / 2, y: height / 2 }, stretch, fitScale: Math.min(horizontal, vertical) }
}

function project(point: Point, stretch: number): Point {
  return { x: plotCenter.x + (point.x - plotCenter.x) * stretch, y: point.y }
}

const move = ({ x, y }: Point) => `translate(${x}px, ${y}px)`

function coverLabel(title: string) {
  const hsk = /^HSK Standard Course (\d+[AB]?) (Student Book|Workbook)$/.exec(title)
  if (hsk) return `${hsk[1]} ${hsk[2] === 'Workbook' ? 'WB' : 'SB'}`

  return title.split(/\s+/).slice(0, 3).map((word) => word[0]).join('').toUpperCase()
}

function viewportPoint(svg: SVGSVGElement, x: number, y: number) {
  const matrix = svg.getScreenCTM()
  return matrix ? new DOMPoint(x, y).matrixTransform(matrix.inverse()) : { x, y }
}

function zoomCamera(camera: Camera, factor: number, target: Point, view: MapView): Camera {
  const zoom = Math.max(minZoom, Math.min(maxZoom, camera.zoom * factor))
  const offset = (1 / camera.zoom - 1 / zoom) / view.fitScale

  return {
    zoom,
    x: camera.x + ((target.x - view.center.x) * offset) / view.stretch,
    y: camera.y + (target.y - view.center.y) * offset,
  }
}

export function ConstellationMap({ constellation, year, selectedBookId, onSelectBook }: {
  constellation: Constellation
  year: number
  selectedBookId: number
  onSelectBook: (id: number) => void
}) {
  const layout = useMemo(() => arrangeVisibleYears(constellation, year), [constellation, year])
  const compact = layout !== constellation
  const activeYearColor = layout.rings.find((ring) => ring.year === year)?.color
  const fullRadius = constellation.rings.at(-1)?.radius ?? plotSize / 2
  const outerRadius = layout.rings.at(-1)?.radius ?? fullRadius
  const fitRadius = Math.max(outerRadius, fullRadius * 0.78)
  const [viewport, setViewport] = useState({ width: plotSize, height: plotSize })
  const view = useMemo(() => mapView(viewport, fitRadius), [viewport, fitRadius])
  const [cameras, setCameras] = useState<Record<number, Camera>>({})
  const camera = cameras[year] ?? fittedCamera
  const setCamera = useCallback((update: SetStateAction<Camera>) => {
    setCameras((previous) => {
      const active = previous[year] ?? fittedCamera
      return { ...previous, [year]: typeof update === 'function' ? update(active) : update }
    })
  }, [year])
  const scale = camera.zoom * view.fitScale
  const focus = project(camera, view.stretch)
  const offset = { x: view.center.x - focus.x * scale, y: view.center.y - focus.y * scale }
  const [positions, setPositions] = useState<Record<number, Record<number, Point>>>({})
  const [dragging, setDragging] = useState<number | 'map'>()
  const svg = useRef<SVGSVGElement>(null)
  const gesture = useRef<Gesture | null>(null)

  useEffect(() => {
    const element = svg.current
    if (!element) return

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (width > 24 && height > 24) setViewport({ width, height })
    })

    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = svg.current
    if (!element) return

    function onWheel(event: WheelEvent) {
      if (!element || gesture.current || event.ctrlKey || event.metaKey || !event.deltaY) return

      event.preventDefault()
      const target = viewportPoint(element, event.clientX, event.clientY)
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? view.center.y * 2 : 1
      const delta = Math.max(-240, Math.min(240, event.deltaY * unit))
      setCamera((previous) => zoomCamera(previous, Math.exp(-delta * 0.0018), target, view))
    }

    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [view, setCamera])

  function currentPosition(star: Star) {
    const position = positions[year]?.[star.book.id]
    return position ? fitBookInYear(position, star, star.band) : star
  }

  function beginGesture(event: PointerEvent<SVGSVGElement | SVGGElement>, star?: Star) {
    const element = svg.current
    if (!element || event.button !== 0 || !event.isPrimary || gesture.current) return

    event.preventDefault()
    event.stopPropagation()
    const start = viewportPoint(element, event.clientX, event.clientY)
    const common = { pointerId: event.pointerId, start, moved: false, scale, stretch: view.stretch }
    gesture.current = star ? {
      ...common,
      kind: 'book',
      star,
      origin: currentPosition(star),
    } : { ...common, kind: 'map', camera }
    element.setPointerCapture(event.pointerId)
  }

  function moveGesture(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return

    const point = viewportPoint(event.currentTarget, event.clientX, event.clientY)
    const dx = point.x - current.start.x
    const dy = point.y - current.start.y
    if (!current.moved && Math.hypot(dx, dy) < 3) return

    if (!current.moved) {
      current.moved = true
      setDragging(current.kind === 'map' ? 'map' : current.star.book.id)
      if (current.kind === 'book') onSelectBook(current.star.book.id)
    }

    const mapX = dx / (current.scale * current.stretch)
    const mapY = dy / current.scale
    if (current.kind === 'map') {
      setCamera({ ...current.camera, x: current.camera.x - mapX, y: current.camera.y - mapY })
    } else {
      const point = { x: current.origin.x + mapX, y: current.origin.y + mapY }
      const position = fitBookInYear(point, current.star, current.star.band)
      setPositions((previous) => ({
        ...previous,
        [year]: { ...previous[year], [current.star.book.id]: position },
      }))
    }
  }

  function finishGesture(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return

    if (event.type === 'pointerup') {
      moveGesture(event)
      if (current.kind === 'book' && !current.moved) onSelectBook(current.star.book.id)
    }
    gesture.current = null
    setDragging(undefined)
  }

  function zoom(factor: number) {
    setCamera((previous) => zoomCamera(previous, factor, view.center, view))
  }

  function navigateWithKeyboard(event: KeyboardEvent<SVGSVGElement>) {
    if (event.target !== event.currentTarget) return

    const offsets: Record<string, Point> = {
      ArrowLeft: { x: 32, y: 0 }, ArrowRight: { x: -32, y: 0 },
      ArrowUp: { x: 0, y: 32 }, ArrowDown: { x: 0, y: -32 },
    }
    const offset = offsets[event.key]
    if (offset) {
      event.preventDefault()
      setCamera((previous) => {
        const pixels = previous.zoom * view.fitScale
        return {
          ...previous,
          x: previous.x - offset.x / (pixels * view.stretch),
          y: previous.y - offset.y / pixels,
        }
      })
    }
  }

  return (
    <div className="reading-viewport">
      <svg ref={svg} className="reading-plot" data-panning={dragging === 'map'}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`} role="group" aria-label="Interactive book map. Use arrow keys to pan."
        tabIndex={0} onKeyDown={navigateWithKeyboard} onPointerDown={beginGesture}
        onPointerMove={moveGesture} onPointerUp={finishGesture} onPointerCancel={finishGesture}
        onLostPointerCapture={finishGesture}
      >
        <g className="reading-world" transform={`translate(${offset.x} ${offset.y}) scale(${scale})`}>
          {layout.rings.map((ring) => {
            const fillStart = ring.year === year ? 0 : ring.innerRadius

            return (
              <g key={ring.year} aria-hidden="true" className="reading-ring" data-hidden={ring.year < year}
                data-selected={ring.year === year} data-filled={compact && ring.year === year}
                style={{ transform: `${move(plotCenter)} scale(${ring.year < year ? 0 : 1})`, color: ring.color }}>
                <circle className="reading-ring-band" r={(fillStart + ring.radius) / 2}
                  strokeWidth={ring.radius - fillStart} transform={`scale(${view.stretch} 1)`} />
                <ellipse className="reading-ring-boundary" rx={ring.radius * view.stretch} ry={ring.radius} vectorEffect="non-scaling-stroke" />
                <g className="reading-ring-label" style={{ transform: `translateY(${-ring.radius}px)` }}>
                  <rect className="reading-ring-badge" x={-26} y={-10} width={52} height={20} rx={10} />
                  <text textAnchor="middle" dominantBaseline="central">{ring.year}</text>
                </g>
              </g>
            )
          })}

          {layout.connections.map(({ id, from, to }) => {
            const fromPoint = project(from.year < year ? plotCenter : currentPosition(from), view.stretch)
            const toPoint = project(to.year < year ? plotCenter : currentPosition(to), view.stretch)
            const dx = toPoint.x - fromPoint.x
            const dy = toPoint.y - fromPoint.y

            return (
              <line key={id} aria-hidden="true" className="reading-ray" x2={1} vectorEffect="non-scaling-stroke"
                data-hidden={from.year < year || to.year < year}
                data-highlighted={from.book.id === selectedBookId || to.book.id === selectedBookId}
                data-dragging={from.book.id === dragging || to.book.id === dragging}
                style={{ transform: `${move(fromPoint)} rotate(${Math.atan2(dy, dx)}rad) scaleX(${Math.max(0.01, Math.hypot(dx, dy))})` }}
              />
            )
          })}

          <g aria-hidden="true" className="reading-core" style={{ color: activeYearColor }} transform={`translate(${plotCenter.x} ${plotCenter.y})`}>
            <circle r="30" fill="none" stroke="currentColor" strokeOpacity={0.8} vectorEffect="non-scaling-stroke" />
            <text y="-2" textAnchor="middle">{year}</text>
            <text y="11" textAnchor="middle" className="reading-core-caption">onward</text>
          </g>

          {layout.stars.map((star) => {
            const { book } = star
            const hidden = star.year < year
            const position = project(hidden ? plotCenter : currentPosition(star), view.stretch)

            return (
              <g key={book.id} className="reading-star" role="button" data-book-id={book.id}
                data-book-status={book.status}
                data-hidden={hidden} aria-hidden={hidden} tabIndex={hidden ? -1 : 0}
                data-dragging={book.id === dragging}
                aria-label={`${book.title}, ${star.year}, ${book.status}`}
                aria-pressed={book.id === selectedBookId}
                style={{ transform: `${move(position)} scale(${hidden ? 0.08 : 1})`, color: starColors[book.status] }}
                onPointerDown={(event) => beginGesture(event, star)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault()
                    onSelectBook(book.id)
                  }
                }}
              >
                <title>{book.title}</title>
                <rect x={-coverWidth / 2} y={-coverHeight / 2} width={coverWidth} height={coverHeight} rx="3" vectorEffect="non-scaling-stroke" />
                {book.coverImage ? (
                  <image href={book.coverImage} x={1 - coverWidth / 2} y={1 - coverHeight / 2} width={coverWidth - 2} height={coverHeight - 2} preserveAspectRatio="xMidYMid meet" />
                ) : (
                  <text textAnchor="middle" dominantBaseline="central">{coverLabel(book.title)}</text>
                )}
                <BookStatusMark status={book.status} x={coverWidth / 2 - 13} y={1 - coverHeight / 2} />
              </g>
            )
          })}
        </g>
      </svg>

      <div className="reading-map-controls" aria-label="Map zoom controls" role="group">
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)} disabled={camera.zoom >= maxZoom}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(0.8)} disabled={camera.zoom <= minZoom}>−</button>
        <button type="button" className="reading-fit" aria-label="Fit entire roadmap" onClick={() => setCamera(fittedCamera)}>Fit all</button>
      </div>
    </div>
  )
}
