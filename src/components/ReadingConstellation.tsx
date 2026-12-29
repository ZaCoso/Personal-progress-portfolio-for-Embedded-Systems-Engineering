import { useMemo, useRef, useState, type PointerEvent } from 'react'
import type { Book } from '../types'
import { createReadingConstellation, plotCenter, plotSize, starColors } from '../data/readingConstellation'
import roadmapLinks from '../data/roadmap-links.csv?raw'
import { ProgressBar } from './ProgressBar'
import './ReadingConstellation.css'

const plotPercent = (value: number) => `${(value / plotSize) * 100}%`

type Position = { x: number; y: number }

type BookDrag = {
  bookId: number
  pointerId: number
  origin: Position
  pointerStart: Position
  plotWidth: number
  marginX: number
  marginY: number
}

export function ReadingConstellation({ books }: { books: Book[] }) {
  const { rings, stars, connections } = useMemo(
    () => createReadingConstellation(books, roadmapLinks),
    [books],
  )
  const [startYear, setStartYear] = useState(rings[0]?.year ?? 0)
  const [selectedBookId, setSelectedBookId] = useState<number>()
  const [positions, setPositions] = useState<Record<number, Position>>({})
  const [draggingBookId, setDraggingBookId] = useState<number>()
  const plot = useRef<HTMLDivElement>(null)
  const drag = useRef<BookDrag | null>(null)
  const yearIndex = Math.max(0, rings.findIndex((ring) => ring.year === startYear))
  const visibleRings = rings.slice(yearIndex)
  const visibleStars = visibleRings.flatMap((ring) => ring.stars)
  const selectedStar = visibleStars.find((star) => star.book.id === selectedBookId) ?? visibleStars[0]

  if (!selectedStar) return null

  const year = visibleRings[0].year
  const selectedBook = selectedStar.book
  const relatedBooks = connections.flatMap(({ from, to }) => {
    if (from.year < year || to.year < year) return []
    if (from.book.id === selectedBook.id) return [to.book]
    if (to.book.id === selectedBook.id) return [from.book]
    return []
  })

  function startDrag(event: PointerEvent<HTMLButtonElement>, bookId: number, origin: Position) {
    if (event.button !== 0 || !event.isPrimary || !plot.current) return

    const plotWidth = plot.current.getBoundingClientRect().width
    if (!plotWidth) return

    const target = event.currentTarget
    drag.current = {
      bookId,
      pointerId: event.pointerId,
      origin,
      pointerStart: { x: event.clientX, y: event.clientY },
      plotWidth,
      marginX: (target.offsetWidth / 2 / plotWidth) * plotSize,
      marginY: (target.offsetHeight / 2 / plotWidth) * plotSize,
    }
    target.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return

    const dx = event.clientX - current.pointerStart.x
    const dy = event.clientY - current.pointerStart.y
    if (draggingBookId === undefined && Math.hypot(dx, dy) < 4) return

    const scale = plotSize / current.plotWidth
    const { bookId, origin, marginX, marginY } = current
    setDraggingBookId(bookId)
    setSelectedBookId(bookId)
    setPositions((previous) => ({
      ...previous,
      [bookId]: {
        x: Math.max(marginX, Math.min(plotSize - marginX, origin.x + dx * scale)),
        y: Math.max(marginY, Math.min(plotSize - marginY, origin.y + dy * scale)),
      },
    }))
  }

  function finishDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointerId !== event.pointerId) return
    drag.current = null
    setDraggingBookId(undefined)
  }

  return (
    <section id="constellation" aria-labelledby="constellation-title" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-16 pb-6 sm:px-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 id="constellation-title" className="text-3xl font-semibold text-white sm:text-4xl">
            Reading Constellation
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Select a cover to explore a book, or drag it to rearrange the map. Each ring marks a start year.
          </p>
        </div>

        <div>
          <label htmlFor="constellation-year" className="mb-2 block text-sm font-medium text-slate-300">
            Start year
          </label>
          <div className="flex items-center gap-2">
            <button type="button" className="reading-year-step" aria-label="Previous year" disabled={yearIndex === 0} onClick={() => setStartYear(rings[yearIndex - 1].year)}>
              <span aria-hidden="true">‹</span>
            </button>
            <select id="constellation-year" className="reading-select rounded-md px-3 py-2 text-sm" value={year} onChange={(event) => setStartYear(Number(event.target.value))}>
              {rings.map((ring) => <option key={ring.year} value={ring.year}>{ring.year} onward</option>)}
            </select>
            <button type="button" className="reading-year-step" aria-label="Next year" disabled={yearIndex === rings.length - 1} onClick={() => setStartYear(rings[yearIndex + 1].year)}>
              <span aria-hidden="true">›</span>
            </button>
          </div>
        </div>
      </div>

      <div className="grid overflow-hidden rounded-xl border border-sky-300/15 bg-[#080d17] lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,1fr)]">
        <div className="reading-sky min-w-0 px-1 pt-2 sm:px-4 sm:pt-4">
          <div ref={plot} className="reading-plot" role="group" aria-label="Book covers by start year">
            {rings.map((ring) => (
              <div key={ring.year} aria-hidden="true" className="reading-ring" data-hidden={ring.year < year} style={{ width: plotPercent(ring.radius * 2) }}>
                <span>{ring.year}</span>
              </div>
            ))}

            {connections.map(({ id, from, to }) => {
              const fromPoint = from.year < year ? plotCenter : positions[from.book.id] ?? from
              const toPoint = to.year < year ? plotCenter : positions[to.book.id] ?? to
              const dx = toPoint.x - fromPoint.x
              const dy = toPoint.y - fromPoint.y

              return (
                <span key={id} aria-hidden="true" className="reading-ray"
                  data-hidden={from.year < year || to.year < year}
                  data-highlighted={from.book.id === selectedBook.id || to.book.id === selectedBook.id}
                  data-dragging={from.book.id === draggingBookId || to.book.id === draggingBookId}
                  style={{
                    left: plotPercent(fromPoint.x),
                    top: plotPercent(fromPoint.y),
                    width: plotPercent(Math.hypot(dx, dy)),
                    rotate: `${Math.atan2(dy, dx)}rad`,
                  }}
                />
              )
            })}

            <div aria-hidden="true" className="reading-core">
              <span>{year}</span>
              <small>onward</small>
            </div>

            {stars.map((star) => {
              const hidden = star.year < year
              const position = positions[star.book.id] ?? star

              return (
                <button key={star.book.id} type="button" className="reading-star"
                  data-hidden={hidden} aria-hidden={hidden} tabIndex={hidden ? -1 : 0}
                  data-dragging={star.book.id === draggingBookId}
                  aria-label={`${star.book.title}, ${star.year}, ${star.book.status}`}
                  aria-pressed={star.book.id === selectedBook.id} title={star.book.title}
                  style={{
                    left: plotPercent(hidden ? plotCenter.x : position.x),
                    top: plotPercent(hidden ? plotCenter.y : position.y),
                    color: starColors[star.book.status],
                  }}
                  onClick={() => setSelectedBookId(star.book.id)}
                  onPointerDown={(event) => startDrag(event, star.book.id, position)}
                  onPointerMove={moveDrag}
                  onPointerUp={finishDrag}
                  onPointerCancel={finishDrag}
                  onLostPointerCapture={finishDrag}
                >
                  {star.book.coverImage ? (
                    <img src={star.book.coverImage} alt="" draggable={false} />
                  ) : (
                    <span aria-hidden="true">{star.book.title.split(/\s+/).slice(0, 3).map((word) => word[0]).join('')}</span>
                  )}
                </button>
              )
            })}
          </div>

          <ul aria-label="Book status legend" className="flex flex-wrap justify-center gap-x-5 gap-y-2 px-3 pb-5 text-xs text-slate-300">
            {Object.entries(starColors).map(([status, color]) => (
              <li key={status} className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
                {status}
              </li>
            ))}
          </ul>
        </div>

        <div className="min-w-0 border-t border-sky-300/15 p-5 sm:p-7 lg:border-t-0 lg:border-l">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <label htmlFor="constellation-book" className="text-sm font-semibold text-white">Books</label>
            <p aria-live="polite" className="text-xs text-slate-400">{visibleStars.length} visible</p>
          </div>
          <select id="constellation-book" className="reading-select mt-2 w-full min-w-0 rounded-md px-3 py-2 text-sm" value={selectedBook.id} onChange={(event) => setSelectedBookId(Number(event.target.value))}>
            {visibleRings.map((ring) => (
              <optgroup key={ring.year} label={String(ring.year)}>
                {ring.stars.map(({ book }) => <option key={book.id} value={book.id}>{book.title}</option>)}
              </optgroup>
            ))}
          </select>

          <article aria-live="polite" className="mt-6">
            <div className="flex items-start gap-4">
              {selectedBook.coverImage && <img src={selectedBook.coverImage} alt="" className="w-16 shrink-0 rounded-sm" />}
              <div className="min-w-0">
                <h3 className="text-lg font-semibold leading-snug text-white">{selectedBook.title}</h3>
                <p className="mt-1 text-sm text-slate-400">{selectedBook.author}</p>
                <p className="mt-2 text-xs text-slate-400">{selectedBook.category} · {selectedBook.startDate} · {selectedBook.pages} pages</p>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                <span style={{ color: starColors[selectedBook.status] }}>{selectedBook.status}</span>
                <span className="font-mono text-slate-200">{selectedBook.progress}%</span>
              </div>
              <ProgressBar value={selectedBook.progress} accent={selectedBook.status === 'Completed' ? 'green' : 'violet'} />
            </div>

            {selectedBook.fields.length > 0 && (
              <div className="mt-5">
                <h4 className="text-sm font-semibold text-slate-200">Topics</h4>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {selectedBook.fields.map((field) => (
                    <li key={field} className="rounded border border-white/10 bg-white/5 px-2 py-1 text-xs text-slate-300">{field}</li>
                  ))}
                </ul>
              </div>
            )}
          </article>

          {relatedBooks.length > 0 && (
            <div className="mt-6 border-t border-white/10 pt-4">
              <h4 className="text-sm font-semibold text-slate-200">Connected books</h4>
              <ul className="mt-1">
                {relatedBooks.map((book) => (
                  <li key={book.id}>
                    <button type="button" className="py-1.5 text-left text-sm text-sky-200 underline-offset-4 hover:underline" onClick={() => setSelectedBookId(book.id)}>
                      {book.title}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
