import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = new URL('../', import.meta.url)
const readmePath = new URL('README.md', root)
const diagramFolder = new URL('docs/', root)
const coverFolder = '/src/assets/Covers/'
const startMarker = '<!-- roadmap-books:start -->'
const endMarker = '<!-- roadmap-books:end -->'

const escapeCell = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('|', '\\|')
const point = (value) => value.toFixed(2)

function renderBookGroup(label, books, open) {
  return [
    `<details${open ? ' open' : ''}>`,
    `<summary>${label} · ${books.length} ${books.length === 1 ? 'book' : 'books'}</summary>`,
    '',
    '| ID | Cover | Book | Status |',
    '| ---: | :---: | --- | --- |',
    ...books.map((book) => {
      const cover = book.coverImage?.startsWith(coverFolder)
        ? `<img src="${book.coverImage.slice(1).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}" alt="" width="30">`
        : ''

      return `| ${book.id} | ${cover} | ${escapeCell(book.title)} | ${book.status} |`
    }),
    '',
    '</details>',
  ].join('\n')
}

function renderDiagram({ rings, stars, connections }, center, size, starColors) {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-labelledby="title">`,
    '<title id="title">Reading constellation by start year</title>',
    '<defs>',
    '<radialGradient id="sky"><stop stop-color="#183250"/><stop offset="1" stop-color="#080e1a"/></radialGradient>',
    '<pattern id="sky-stars" width="47" height="53" patternUnits="userSpaceOnUse"><circle cx="9" cy="12" r="0.6" fill="#87add0" opacity="0.35"/></pattern>',
    '</defs>',
    `<rect width="${size}" height="${size}" rx="16" fill="url(#sky)"/>`,
    `<rect width="${size}" height="${size}" rx="16" fill="url(#sky-stars)"/>`,
    ...rings.map(({ radius }) => `<circle cx="${center.x}" cy="${center.y}" r="${point(radius)}" fill="none" stroke="#344d69"/>`),
    ...connections.map(({ from, to }) => `<line x1="${point(from.x)}" y1="${point(from.y)}" x2="${point(to.x)}" y2="${point(to.y)}" stroke="#719fc4" stroke-opacity="0.65"/>`),
    ...stars.map(({ book, x, y }) => `<circle cx="${point(x)}" cy="${point(y)}" r="4.3" fill="${starColors[book.status]}" stroke="#111f31" stroke-width="1.4"/>`),
    ...rings.map(({ year, radius }) => `<text x="${center.x}" y="${point(center.y - radius + 4)}" fill="#d7e9fa" stroke="#101c30" stroke-width="5" paint-order="stroke" font-family="monospace" font-size="12" text-anchor="middle">${year}</text>`),
    `<circle cx="${center.x}" cy="${center.y}" r="23" fill="#13243a" stroke="#7ddbff" stroke-opacity="0.5"/>`,
    `<circle cx="${center.x}" cy="${center.y}" r="5" fill="#ddf7ff"/>`,
    '</svg>',
    '',
  ].join('\n')
}

const vite = await createServer({
  root: fileURLToPath(root),
  appType: 'custom',
  server: { middlewareMode: true, ws: false, watch: null },
})

try {
  const [{ books }, { createReadingConstellation, plotCenter, plotSize, starColors }, csv, readme] = await Promise.all([
    vite.ssrLoadModule('/src/data/books.ts'),
    vite.ssrLoadModule('/src/data/readingConstellation.ts'),
    readFile(new URL('src/data/roadmap-links.csv', root), 'utf8'),
    readFile(readmePath, 'utf8'),
  ])
  const constellation = createReadingConstellation(books, csv)

  if (constellation.connectionErrors.length) {
    throw new Error(`Invalid roadmap-links.csv\n${constellation.connectionErrors.join('\n')}`)
  }

  const start = readme.indexOf(startMarker)
  const end = readme.indexOf(endMarker)
  if (start < 0 || end < start) throw new Error('README book list markers are missing.')

  const groups = constellation.rings.map(({ year, stars }, index, rings) =>
    renderBookGroup(year, stars.map(({ book }) => book), index === rings.length - 1),
  )
  if (constellation.undated.length) groups.push(renderBookGroup('Undated', constellation.undated, false))

  await mkdir(diagramFolder, { recursive: true })
  await Promise.all([
    writeFile(readmePath, `${readme.slice(0, start)}${startMarker}\n\n${groups.join('\n\n')}\n\n${readme.slice(end)}`),
    writeFile(new URL('reading-constellation.svg', diagramFolder), renderDiagram(constellation, plotCenter, plotSize, starColors)),
  ])
} finally {
  await vite.close()
}
