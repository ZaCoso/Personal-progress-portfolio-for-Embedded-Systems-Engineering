import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { preview } from 'vite'

const root = new URL('../', import.meta.url)
const browserExecutable = process.env.ROADMAP_CHROME ?? (
  process.platform === 'win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : 'google-chrome'
)

async function roadmapBounds() {
  const section = document.querySelector('#reading-roadmap .reading-map-figure')
  section.setAttribute('data-preview', '')

  await document.fonts.ready
  await Promise.all([...section.querySelectorAll('image, img')].map((element) => {
    const image = new Image()
    image.src = element.getAttribute('href') ?? element.getAttribute('src')
    return image.decode()
  }))

  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  const rect = section.getBoundingClientRect()
  const x = Math.floor(rect.left + window.scrollX)
  const y = Math.floor(rect.top + window.scrollY)

  return {
    x,
    y,
    width: Math.ceil(rect.right + window.scrollX) - x,
    height: Math.ceil(rect.bottom + window.scrollY) - y,
    scale: 1,
  }
}

const profile = await mkdtemp(fileURLToPath(new URL('node_modules/.roadmap-preview-', root)))
let browser
let socket
let server

try {
  server = await preview({ root: fileURLToPath(root), preview: { host: '127.0.0.1', port: 0, open: false } })
  const { port: sitePort } = server.httpServer.address()
  const sandboxFlags = process.env.GITHUB_ACTIONS === 'true' && process.platform === 'linux' ? ['--no-sandbox'] : []
  browser = spawn(browserExecutable, [
    '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, ...sandboxFlags, 'about:blank',
  ], { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] })
  let launchError
  browser.on('error', (error) => { launchError = error })

  let endpoint
  for (let attempt = 0; attempt < 100 && !endpoint; attempt++) {
    if (launchError) throw launchError
    try {
      const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/)
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) })
      const tabs = await response.json()
      endpoint = tabs.find((tab) => tab.type === 'page')?.webSocketDebuggerUrl
    } catch (error) {
      if (attempt === 99) throw new Error('Chrome did not start for the roadmap preview.', { cause: error })
    }
    if (!endpoint) await delay(100)
  }
  if (!endpoint) throw new Error('Chrome did not open a tab for the roadmap preview.')

  socket = new WebSocket(endpoint)
  await once(socket, 'open', { signal: AbortSignal.timeout(5000) })

  let commandId = 0
  function command(method, params) {
    const id = ++commandId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.removeEventListener('message', receive)
        reject(new Error(`Chrome did not answer ${method}.`))
      }, 20_000)

      function receive(event) {
        const reply = JSON.parse(event.data)
        if (reply.id !== id) return
        clearTimeout(timer)
        socket.removeEventListener('message', receive)
        if (reply.error) reject(new Error(`${method}: ${reply.error.message}`))
        else resolve(reply.result)
      }

      socket.addEventListener('message', receive)
      socket.send(JSON.stringify({ id, method, params }))
    })
  }

  await command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 960, deviceScaleFactor: 1.5, mobile: false })
  await command('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
  })
  const navigation = await command('Page.navigate', { url: `http://127.0.0.1:${sitePort}/` })
  if (navigation.errorText) throw new Error(navigation.errorText)

  let rendered = false
  for (let attempt = 0; attempt < 80 && !rendered; attempt++) {
    try {
      const check = await command('Runtime.evaluate', {
        expression: "Boolean(document.querySelector('#reading-roadmap .reading-star'))", returnByValue: true,
      })
      rendered = check.result.value
    } catch (error) {
      if (attempt === 79) throw error
    }
    if (!rendered) await delay(100)
  }
  if (!rendered) throw new Error('The reading roadmap did not render.')

  const evaluated = await command('Runtime.evaluate', {
    expression: `(${roadmapBounds.toString()})()`, awaitPromise: true, returnByValue: true,
  })
  if (evaluated.exceptionDetails) throw new Error(evaluated.exceptionDetails.exception?.description ?? 'Roadmap capture failed.')

  const { data } = await command('Page.captureScreenshot', {
    format: 'png', clip: evaluated.result.value, captureBeyondViewport: true,
  })
  await writeFile(new URL('dist/roadmap-preview.png', root), Buffer.from(data, 'base64'))
  console.log('Wrote dist/roadmap-preview.png')
} finally {
  socket?.close()
  if (browser?.pid && browser.exitCode === null && browser.signalCode === null) {
    const exited = once(browser, 'exit', { signal: AbortSignal.timeout(5000) })
    browser.kill()
    await exited
  }
  server?.httpServer.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 5 })
}
