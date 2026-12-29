import { useEffect, useMemo, useState } from 'react'
import type { Book } from '../types'
import { createReadingConstellation, starColors } from '../data/readingConstellation'
import roadmapLinks from '../data/roadmap-links.csv?raw'
import { ProgressBar } from './ProgressBar'
import { ConstellationMap } from './ConstellationMap'
import './ReadingConstellation.css'

export function ReadingConstellation({ books }: { books: Book[] }) {
  const [currentYear, setCurrentYear] = useState(() => new Date().getFullYear())
  useEffect(() => {
    const refreshYear = () => setCurrentYear(new Date().getFullYear())
    const interval = window.setInterval(refreshYear, 60_000)
    document.addEventListener('visibilitychange', refreshYear)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshYear)
    }
  }, [])

  const constellation = useMemo(
    () => createReadingConstellation(books, roadmapLinks, currentYear),
    [books, currentYear],
  )
  const { rings, connections } = constellation
  const [startYear, setStartYear] = useState(rings[0]?.year ?? 0)
  const [selectedBookId, setSelectedBookId] = useState<number>()
  const matchingYearIndex = rings.findIndex((ring) => ring.year >= startYear)
  const yearIndex = matchingYearIndex < 0 ? Math.max(0, rings.length - 1) : matchingYearIndex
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

  return (
    <section id="reading-roadmap" aria-labelledby="reading-roadmap-title" className="mx-auto max-w-7xl scroll-mt-24 px-4 pt-16 pb-6 sm:px-6 lg:px-8">
      <span id="constellation" aria-hidden="true" className="block scroll-mt-32" />
      <div className="mb-6 flex flex-wrap items-end justify-between gap-5">
        <div>
          <h2 id="reading-roadmap-title" className="text-3xl font-semibold text-white sm:text-4xl">
            Reading Roadmap
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            Drag the background to pan, use the wheel or buttons to zoom, and drag covers to rearrange the map.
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
          <ConstellationMap constellation={constellation} year={year}
            selectedBookId={selectedBook.id} onSelectBook={setSelectedBookId} />
          {visibleRings.some((ring) => ring.separated) && (
            <p className="mb-3 text-center text-xs text-slate-400">Mixed rings · Chinese on the left, Engineering on the right</p>
          )}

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
                {selectedBook.author && <p className="mt-1 text-sm text-slate-400">{selectedBook.author}</p>}
                <p className="mt-2 text-xs text-slate-400">
                  {selectedBook.category} · {selectedStar.year}
                  {selectedBook.pages && ` · ${selectedBook.pages} pages`}
                </p>
                {selectedBook.rollover && Number(selectedBook.startDate.slice(0, 4)) < selectedStar.year && (
                  <p className="mt-1 text-xs text-slate-400">Originally planned for {selectedBook.startDate.slice(0, 4)}</p>
                )}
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
