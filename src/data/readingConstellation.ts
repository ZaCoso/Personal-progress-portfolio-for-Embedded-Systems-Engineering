import type { Book, Status } from '../types'

export const plotSize = 560
export const plotCenter = { x: plotSize / 2, y: plotSize / 2 }

export const coverWidth = 32
export const coverHeight = 42
const coverRadius = Math.hypot(coverWidth / 2, coverHeight / 2)
const laneSpacing = coverRadius * 2 + 5
const ringPadding = coverRadius + 5
const yearColors = ['#80bcef', '#ebba67', '#bc9df5', '#f794ab', '#66d7cd']

export const starColors: Record<Status, string> = {
  Completed: '#78e9bf',
  'In Progress': '#7ddbff',
  'Not Started': '#c2afff',
}

type Point = { x: number; y: number }
type YearBand = { minRadius: number; maxRadius: number }

export function fitBookInYear(point: Point, initial: Point, band: YearBand): Point {
  const dx = point.x - plotCenter.x
  const dy = point.y - plotCenter.y
  const distance = Math.hypot(dx, dy)
  const radius = Math.max(band.minRadius, Math.min(band.maxRadius, distance))

  if (radius === distance) return point
  if (distance === 0) {
    const initialDistance = Math.hypot(initial.x - plotCenter.x, initial.y - plotCenter.y)
    return {
      x: plotCenter.x + ((initial.x - plotCenter.x) / initialDistance) * radius,
      y: plotCenter.y + ((initial.y - plotCenter.y) / initialDistance) * radius,
    }
  }

  return { x: plotCenter.x + (dx / distance) * radius, y: plotCenter.y + (dy / distance) * radius }
}

type ReadingYear = { year: number; books: Book[]; color: string }

function arrangeYears(years: ReadingYear[], compact: boolean) {
  let innerRadius = compact ? 0 : 32
  return years.map(({ year, books: yearBooks, color }) => {
    const previousRadius = innerRadius
    const firstLane = Math.max(compact ? 64 : 98, previousRadius + ringPadding + 6)
    const chinese = yearBooks.filter((book) => book.category === 'Chinese')
      .sort((first, second) => first.title.localeCompare(second.title, 'en', { numeric: true }))
    const english = yearBooks.filter((book) => book.category === 'English')
    const engineering = yearBooks.filter((book) => book.category !== 'Chinese' && book.category !== 'English')
    const separated = chinese.length > 0 && engineering.length > 0 && english.length === 0
    const groups = separated
      ? [{ books: engineering, start: -Math.PI / 2, span: Math.PI }, { books: chinese, start: Math.PI / 2, span: Math.PI }]
      : [{ books: [...chinese, ...english, ...engineering], start: -Math.PI / 2, span: Math.PI * 2 }]

    let outerLane = firstLane
    const points = groups.flatMap(({ books: group, start, span }) => {
      const points: Array<Point & { book: Book }> = []
      const usableArc = span - 0.34
      let orbit = firstLane

      for (let index = 0; index < group.length; orbit += laneSpacing) {
        const capacity = Math.max(1, Math.floor((orbit * usableArc) / laneSpacing))
        const remaining = group.length - index
        const count = remaining <= capacity ? remaining : Math.min(capacity, Math.ceil(remaining / 2))
        outerLane = Math.max(outerLane, orbit)

        for (let slot = 0; slot < count; slot++) {
          const angle = start + 0.17 + ((slot + 0.5) / count) * usableArc
          points.push({
            book: group[index + slot],
            x: plotCenter.x + orbit * Math.cos(angle),
            y: plotCenter.y + orbit * Math.sin(angle),
          })
        }

        index += count
      }

      return points
    })

    const radius = outerLane + ringPadding + 6
    const band = { minRadius: compact ? 0 : previousRadius + ringPadding, maxRadius: radius - ringPadding }
    const stars = points.map((point) => ({ ...point, year, band }))
    innerRadius = radius

    return {
      year, radius, innerRadius: previousRadius, stars, separated,
      color,
    }
  })
}

export function createReadingConstellation(books: Book[], csv: string, currentYear = new Date().getFullYear()) {
  const byYear = new Map<number, Book[]>()
  const undated: Book[] = []

  for (const book of books) {
    const startYear = Number(/^(\d{4})(?:-\d{2}-\d{2})?$/.exec(book.startDate.trim())?.[1])
    if (!startYear) {
      undated.push(book)
      continue
    }

    const year = book.rollover && book.status !== 'Completed'
      ? Math.max(startYear, currentYear)
      : startYear
    const group = byYear.get(year) ?? []
    group.push(book)
    byYear.set(year, group)
  }

  const years = [...byYear].sort(([first], [second]) => first - second)
  const rings = arrangeYears(years.map(([year, yearBooks], index) => ({
    year, books: yearBooks, color: yearColors[index % yearColors.length],
  })), false)
  const stars = rings.flatMap((ring) => ring.stars)
  const starsById = new Map(stars.map((star) => [star.book.id, star]))
  const bookIds = new Set(books.map((book) => book.id))
  const connectionErrors: string[] = []
  const seenConnections = new Set<string>()
  const connections = csv.split(/\r?\n/).flatMap((line, index) => {
    if (index === 0 && line.trim() === 'from_book_id,to_book_id') return []
    if (!line.trim()) return []

    const pair = /^\s*(\d+)\s*,\s*(\d+)\s*$/.exec(line)
    const fromId = Number(pair?.[1])
    const toId = Number(pair?.[2])

    if (!bookIds.has(fromId) || !bookIds.has(toId) || fromId === toId) {
      connectionErrors.push(`Line ${index + 1} must connect two different book IDs from books.ts.`)
      return []
    }

    const id = `${Math.min(fromId, toId)}-${Math.max(fromId, toId)}`
    const from = starsById.get(fromId)
    const to = starsById.get(toId)
    if (!from || !to || seenConnections.has(id)) return []

    seenConnections.add(id)
    return [{ id, from, to }]
  })

  return { rings, stars, undated, connections, connectionErrors }
}

export function arrangeVisibleYears(constellation: ReturnType<typeof createReadingConstellation>, year: number) {
  const visibleIndex = constellation.rings.findIndex((ring) => ring.year >= year)
  if (visibleIndex <= 0) return constellation

  const years = constellation.rings.slice(visibleIndex).map((ring) => ({
    year: ring.year,
    color: ring.color,
    books: ring.stars.map((star) => star.book),
  }))
  const visibleRings = arrangeYears(years, true)
  const rings = [...constellation.rings.slice(0, visibleIndex), ...visibleRings]
  const stars = rings.flatMap((ring) => ring.stars)
  const starsById = new Map(stars.map((star) => [star.book.id, star]))
  const connections = constellation.connections.map(({ id, from, to }) => ({
    id,
    from: starsById.get(from.book.id) ?? from,
    to: starsById.get(to.book.id) ?? to,
  }))

  return { ...constellation, rings, stars, connections }
}
