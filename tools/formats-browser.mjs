import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, relative, resolve } from 'node:path'
import { strict as assert } from 'node:assert'

import { zipSync } from 'fflate'
import { samples } from './samples.mjs'
const root = resolve(process.env.H5_ROOT || 'dist/build/h5')
const server = createServer(async (req, res) => {
  const route = decodeURIComponent(
    new URL(req.url, 'http://localhost').pathname,
  )
  const file = resolve(root, '.' + (route === '/' ? '/index.html' : route))
  try {
    if (relative(root, file).startsWith('..')) throw Error('Outside root')
    const body = await readFile(file)
    const mime = {
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.html': 'text/html',
      '.css': 'text/css',
      '.wasm': 'application/wasm',
    }
    res.setHeader(
      'Content-Type',
      mime[extname(file)] || 'application/octet-stream',
    )
    res.end(body)
  } catch {
    res.writeHead(404).end()
  }
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = 'http://127.0.0.1:' + server.address().port
const failures = [], requests = [], workers = []
let browser
try {
  browser = await chromium.launch({executablePath: process.env.CHROMIUM})
  const page = await browser.newPage({viewport: {width: 412, height: 880}})
  // Do not inject a serviceWorker shim into sandboxed HTML previews.
  page.context().on('serviceworker', () => failures.push('Unexpected service worker'))
  page.setDefaultTimeout(12000)
  page.on('pageerror', e => failures.push(e.message))
  page.on('console', e => { if (e.type() === 'error') console.error(e.text().slice(0, 240)) })
  page.on('worker', w => workers.push(new URL(w.url()).pathname.split('/').pop()))
  page.on('response', r => { if (r.status() >= 400) failures.push(r.status() + ' ' + r.url()) })
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) {
      failures.push(url.origin + url.pathname)
      return route.abort()
    }
    requests.push(url.pathname)
    return route.continue()
  })
  await page.addInitScript(() => {
    window.paints = []
    const prototype = CanvasRenderingContext2D.prototype
    const fill = prototype.fillText
    prototype.fillText = function (value, ...args) {
      window.paints.push(String(value))
      return fill.call(this, value, ...args)
    }
  })
  await page.goto(origin)
  const {formats} = JSON.parse(await readFile(root + '/uni_modules/file-viewer/static/formats.json'))
  const files = {
    txt: Buffer.from('Local preview test'),
    ...samples(),
    bin: Buffer.from('Binary content'),
    zip: zipSync({'inside.txt': Buffer.from('Nested preview')}),
    csv: Buffer.from('Local,Value\nOffline,42'),
    md: Buffer.from('# Local markdown preview'),
    mmd: Buffer.from('flowchart LR\n  A[Open] --> B[Read]\n'),
    gcode: Buffer.from('G21\nG90\nG0 X0 Y0\nG1 X15 Y10 F250\nG1 X20 Y0\nM2\n'),
    html: Buffer.from('<h1>Local HTML preview</h1>'),
    svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="navy"/></svg>'),
    ...(process.env.FV_FIXTURES ? {
      xlsx: await readFile(process.env.FV_FIXTURES + '/sample.xlsx'),
      pptx: await readFile(process.env.FV_FIXTURES + '/sample.pptx'),
    } : {}),
  }
  const choose = async (ext, bytes) => {
    const picker = page.waitForEvent('filechooser')
    await page.getByText('Open a local file', {exact: true}).click()
    const chooser = await picker
    assert.deepEqual((await chooser.element().getAttribute('accept')).split(','), formats.map(x => '.' + x))
    await chooser.setFiles({name: 'check #1%.' + ext.toUpperCase(),
      mimeType: 'application/octet-stream', buffer: Buffer.from(bytes)})
  }
  for (const [ext, bytes] of Object.entries(files)) {
    if (!formats.includes(ext)) continue
    requests.length = workers.length = 0
    await choose(ext, bytes)
    const frame = page.frameLocator('iframe')
    try {
      await frame.getByText('Preview ready · ' + ext.toUpperCase(), {exact: true}).waitFor({state: 'attached'})
      const body = frame.locator('#surface')
      if (ext === 'txt') {
        await body.getByText('Local preview test', {exact: false}).first().waitFor()
        assert.ok(!requests.some(path => /\/(vendor|wasm)\/|\/(pdf|wordDocx|spreadsheet|pptx)-/.test(path)))
      }
      if (ext === 'docx') await body.getByText('Flyfish field notes').first().waitFor()
      if (ext === 'zip') await body.getByText('inside.txt').first().waitFor()
      if (ext === 'pdf') await body.locator('canvas:visible').first().waitFor()
      if (ext === 'md') await body.getByText('Local markdown preview').first().waitFor()
      if (ext === 'mmd') await body.locator('svg .node').first().waitFor()
      if (ext === 'gcode') await body.locator('canvas:visible').first().waitFor()
      if (ext === 'html') await body.frameLocator('iframe').getByText('Local HTML preview').waitFor()
      if (ext === 'svg') await body.locator('img:visible, svg[width="48"]').first().waitFor()
      if (ext === 'bin') assert.ok(workers.includes('binary.worker.js'))
      if (['xlsx','pptx','csv'].includes(ext)) {
        const child = page.frames().find(f => f.url().includes('/file-viewer/static/'))
        await child.waitForFunction(() => {
          const surface = document.querySelector('#surface')
          const text = (surface.shadowRoot || surface).textContent
          return /File Viewer offline integration fixture|Value|Local,Value/.test(text + window.paints.join(''))
        })
      }
      console.log(ext, requests.length, 'requests', workers.join(','), (await body.innerText()).slice(0, 55))
    } catch (error) {
      console.error(await page.frames().at(-1).evaluate(() => [window.paints?.slice(0, 22), document.querySelector('#surface')?.shadowRoot?.textContent.slice(-310)]))
      console.error(ext, requests.map(x => x.split('/').pop()).slice(-15), failures)
      console.error((await frame.locator('body').innerText({timeout:1000}).catch(() => '')).slice(0,300))
      throw error
    }
  }
  requests.length = 0
  await choose('notinstalled', Buffer.from('not selected'))
  await page.getByText('Cannot preview', {exact: false}).first().waitFor()
  assert.ok(!requests.some(x => x.endsWith('/engine.js')))
  await page.waitForFunction(() => performance.now() > 3500)
  assert.deepEqual(failures, [])
} finally {
  if (browser) await browser.close()
  server.close()
}
