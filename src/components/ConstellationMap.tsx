import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { coverHeight, coverWidth, createReadingConstellation, fitBookInYear, plotCenter, plotSize, starColors } from '../data/readingConstellation'

type Point = { x: number; y: number }
type Camera = Point & { scale: number }
type Constellation = ReturnType<typeof createReadingConstellation>
type Star = Constellation['stars'][number]
type Gesture = { pointerId: number; start: Point; moved: boolean } & (
  | { kind: 'map'; camera: Camera }
  | { kind: 'book'; star: Star; origin: Point; scale: number }
)

const minZoom = 0.25
const maxZoom = 5

function fittedCamera(radius: number): Camera {
  const scale = Math.min(1.7, (plotSize / 2 - 18) / (radius + 14))
  return { x: plotCenter.x * (1 - scale), y: plotCenter.y * (1 - scale), scale }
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

function zoomCamera(camera: Camera, factor: number, target: Point): Camera {
  const scale = Math.max(minZoom, Math.min(maxZoom, camera.scale * factor))
  const ratio = scale / camera.scale

  return {
    scale,
    x: target.x - (target.x - camera.x) * ratio,
    y: target.y - (target.y - camera.y) * ratio,
  }
}

export function ConstellationMap({ constellation, year, selectedBookId, onSelectBook }: {
  constellation: Constellation
  year: number
  selectedBookId: number
  onSelectBook: (id: number) => void
}) {
  const outerRadius = constellation.rings.at(-1)?.radius ?? plotSize / 2
  const fitted = useMemo(() => fittedCamera(outerRadius), [outerRadius])
  const [cameraOverride, setCamera] = useState<Camera>()
  const camera = cameraOverride ?? fitted
  const [positions, setPositions] = useState<Record<number, Point>>({})
  const [dragging, setDragging] = useState<number | 'map'>()
  const svg = useRef<SVGSVGElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const wheelActive = useRef(false)

  useEffect(() => {
    const element = svg.current
    if (!element) return

    function onWheel(event: WheelEvent) {
      if (!element || !wheelActive.current || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      const target = viewportPoint(element, event.clientX, event.clientY)
      const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY
      setCamera((previous) => zoomCamera(previous ?? fitted, Math.exp(-delta * 0.002), target))
    }

    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  }, [fitted])

  function currentPosition(star: Star) {
    const position = positions[star.book.id]
    return position ? fitBookInYear(position, star, star.band) : star
  }

  function beginGesture(event: PointerEvent<SVGSVGElement | SVGGElement>, star?: Star) {
    const element = svg.current
    if (!element || event.button !== 0 || !event.isPrimary || gesture.current) return

    wheelActive.current = true
    event.preventDefault()
    event.stopPropagation()
    const start = viewportPoint(element, event.clientX, event.clientY)
    const common = { pointerId: event.pointerId, start, moved: false }
    gesture.current = star ? {
      ...common,
      kind: 'book',
      star,
      origin: currentPosition(star),
      scale: camera.scale,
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

    if (current.kind === 'map') {
      setCamera({ ...current.camera, x: current.camera.x + dx, y: current.camera.y + dy })
    } else {
      const point = { x: current.origin.x + dx / current.scale, y: current.origin.y + dy / current.scale }
      const position = fitBookInYear(point, current.star, current.star.band)
      setPositions((previous) => ({ ...previous, [current.star.book.id]: position }))
    }
  }

  function finishGesture(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current || current.pointerId !== event.pointerId) return

    if (event.type === 'pointerup' && current.kind === 'book' && !current.moved) onSelectBook(current.star.book.id)
    gesture.current = null
    setDragging(undefined)
  }

  function zoom(factor: number) {
    setCamera((previous) => zoomCamera(previous ?? fitted, factor, plotCenter))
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
        const active = previous ?? fitted
        return { ...active, x: active.x + offset.x, y: active.y + offset.y }
      })
    }
  }

  return (
    <div className="reading-viewport">
      <svg ref={svg} className="reading-plot" data-panning={dragging === 'map'}
        viewBox={`0 0 ${plotSize} ${plotSize}`} role="group" aria-label="Interactive book map. Use arrow keys to pan."
        tabIndex={0} onKeyDown={navigateWithKeyboard} onPointerDown={beginGesture}
        onPointerMove={moveGesture} onPointerUp={finishGesture} onPointerCancel={finishGesture}
        onLostPointerCapture={finishGesture} onPointerLeave={() => { wheelActive.current = false }}
      >
        <g className="reading-world" transform={`translate(${camera.x} ${camera.y}) scale(${camera.scale})`}>
          {constellation.rings.map((ring) => (
            <g key={ring.year} aria-hidden="true" className="reading-ring" data-hidden={ring.year < year}
              data-selected={ring.year === year}
              style={{ transform: `${move(plotCenter)} scale(${ring.year < year ? 0 : 1})`, color: ring.color }}>
              <circle className="reading-ring-band" r={(ring.innerRadius + ring.radius) / 2}
                strokeWidth={ring.radius - ring.innerRadius} />
              <circle className="reading-ring-boundary" r={ring.radius} vectorEffect="non-scaling-stroke" />
              <rect className="reading-ring-badge" x={-26} y={-ring.radius - 10} width={52} height={20} rx={10} />
              <text y={-ring.radius} textAnchor="middle" dominantBaseline="central">{ring.year}</text>
            </g>
          ))}

          {constellation.connections.map(({ id, from, to }) => {
            const fromPoint = from.year < year ? plotCenter : currentPosition(from)
            const toPoint = to.year < year ? plotCenter : currentPosition(to)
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

          <g aria-hidden="true" className="reading-core" transform={`translate(${plotCenter.x} ${plotCenter.y})`}>
            <circle r="30" vectorEffect="non-scaling-stroke" />
            <text y="-2" textAnchor="middle">{year}</text>
            <text y="11" textAnchor="middle" className="reading-core-caption">onward</text>
          </g>

          {constellation.stars.map((star) => {
            const { book } = star
            const hidden = star.year < year
            const position = hidden ? plotCenter : currentPosition(star)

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
                  <image href={book.coverImage} x={1 - coverWidth / 2} y={1 - coverHeight / 2} width={coverWidth - 2} height={coverHeight - 2} preserveAspectRatio="xMidYMid slice" />
                ) : (
                  <text textAnchor="middle" dominantBaseline="central">{coverLabel(book.title)}</text>
                )}
              </g>
            )
          })}
        </g>
      </svg>

      <div className="reading-map-controls" aria-label="Map zoom controls" role="group">
        <button type="button" aria-label="Zoom in" onClick={() => zoom(1.25)} disabled={camera.scale >= maxZoom}>+</button>
        <button type="button" aria-label="Zoom out" onClick={() => zoom(0.8)} disabled={camera.scale <= minZoom}>−</button>
        <button type="button" className="reading-fit" aria-label="Fit entire roadmap" onClick={() => setCamera(undefined)}>Fit all</button>
      </div>
    </div>
  )
}
