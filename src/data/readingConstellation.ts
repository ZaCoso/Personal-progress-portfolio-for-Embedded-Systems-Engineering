import type { Book, Status } from '../types'

export const plotSize = 560
export const plotCenter = { x: plotSize / 2, y: plotSize / 2 }

export const starColors: Record<Status, string> = {
  Completed: '#78e9bf',
  'In Progress': '#7ddbff',
  'Not Started': '#c2afff',
}

export function createReadingConstellation(books: Book[], csv: string) {
  const byYear = new Map<number, Book[]>()
  const undated: Book[] = []

  for (const book of books) {
    const year = Number(/^(\d{4})(?:-\d{2}-\d{2})?$/.exec(book.startDate.trim())?.[1])
    if (!year) {
      undated.push(book)
      continue
    }

    const group = byYear.get(year) ?? []
    group.push(book)
    byYear.set(year, group)
  }

  const years = [...byYear].sort(([first], [second]) => first - second)
  const rings = years.map(([year, yearBooks], ringIndex) => {
    const radius = years.length === 1 ? 185 : 104 + (132 * ringIndex) / (years.length - 1)
    const labelGap = 0.2
    const stars = yearBooks.map((book, index) => {
      const angle = -Math.PI / 2 + labelGap / 2 + ((index + 0.5) / yearBooks.length) * (Math.PI * 2 - labelGap)
      const offset = Math.sin(index * 2.4 + ringIndex) * Math.min(6, 60 / years.length)

      return {
        book,
        year,
        x: plotCenter.x + (radius + offset) * Math.cos(angle),
        y: plotCenter.y + (radius + offset) * Math.sin(angle),
      }
    })

    return { year, radius, stars }
  })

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
