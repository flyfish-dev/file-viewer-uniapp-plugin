import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, relative, resolve } from 'node:path'
import { strict as assert } from 'node:assert'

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
let browser
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(15000)
  let requested = []
  const failures = [],
    workers = []
  page.on('pageerror', (e) => failures.push(e.message))
  page.on('worker', (w) => workers.push(w.url()))
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(r.status() + ' ' + r.url())
    if (r.url().endsWith('.mjs'))
      assert.match(r.headers()['content-type'], /javascript/)
  })
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) {
      failures.push(url.origin)
      return route.abort()
    }
    requested.push(url.pathname)
    return route.continue()
  })
  const reader = page.frameLocator('iframe')
  const open = (kind) =>
    page.getByText('Open ' + kind + ' field notes', { exact: true }).click()
  async function check(kind) {
    await reader
      .getByText('Preview ready · ' + kind, { exact: true })
      .waitFor({ state: 'attached' })
    if (kind === 'DOCX') {
      await reader
        .locator('#surface')
        .getByText('Flyfish field notes', { exact: true })
        .first()
        .waitFor()
    } else {
      const canvas = reader.locator('#surface canvas').first()
      await canvas.waitFor()
      await canvas.evaluate(
        (canvas) =>
          new Promise((pass, fail) => {
            let checks = 0
            function test() {
              if (canvas.width && canvas.height) {
                const data = canvas
                  .getContext('2d')
                  .getImageData(0, 0, canvas.width, canvas.height).data
                let ink = 0
                for (let i = 0; i < data.length; i += 4)
                  if (
                    data[i + 3] &&
                    data[i] < 80 &&
                    data[i + 1] > 70 &&
                    data[i + 1] > data[i] + 30
                  )
                    ink++
                if (ink > 300) return pass()
              }
              if (++checks > 100) return fail(Error('Missing colored drawing'))
              setTimeout(test, 80)
            }
            test()
          }),
      )
    }
    const other = kind === 'PDF' ? 'docx' : 'pdf'
    assert.ok(
      requested.some((u) => u.endsWith('/' + kind.toLowerCase() + '.js')),
    )
    assert.ok(!requested.some((u) => u.endsWith('/' + other + '.js')))
  }
  await page.goto(origin)
  for (const kind of ['PDF', 'DOCX']) {
    requested = []
    await open(kind)
    await check(kind)
    await reader
      .getByRole('button', { name: 'I have finished reading' })
      .click()
    await reader.getByText('Request sent.', { exact: false }).waitFor()
    await page.goBack()
    const confirm = page.getByText('Confirm I finished reading', {
      exact: true,
    })
    await confirm.waitFor()
    assert.equal(
      await page.getByText('Reading confirmed in this demo.').count(),
      0,
    )
    await confirm.click()
    await page.getByText('Reading confirmed in this demo.').waitFor()
    console.log(kind + ' rendered, requested and confirmed')
  }
  assert.ok(
    workers.some((url) => url.endsWith('/pdf.worker.mjs')),
    'real PDF worker missing',
  )
  await open('PDF')
  await reader.getByText('Preview ready · PDF').waitFor({ state: 'attached' })
  await page.goBack()
  await page.getByText('Reading has not been confirmed.').waitFor()
  const choose = async (file) => {
    const picker = page.waitForEvent('filechooser')
    await page.getByText('Open a local file', { exact: true }).click()
    await (await picker).setFiles(file)
  }
  for (const kind of ['DOCX', 'PDF']) {
    requested = []
    const ext = kind.toLowerCase()
    await choose({
      name: '预览 #1%.' + ext,
      mimeType: 'application/octet-stream',
      buffer: await readFile(root + '/static/field-notes.' + ext),
    })
    await check(kind)
    assert.equal(
      await reader
        .getByRole('button', { name: 'I have finished reading' })
        .count(),
      0,
    )
    assert.ok(await reader.locator('body > footer').isHidden())
    assert.ok(!requested.some((u) => u.includes('field-notes.')))
  }
  await choose({
    name: 'invalid.xls',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('bad'),
  })
  await page.getByText('Cannot preview', { exact: false }).first().waitFor()
  assert.deepEqual(failures, [])
  console.log(
    'PASS: Chromium',
    browser.version(),
    'worker, on-demand loading, back, local switch, invalid file, no external requests.',
  )
} finally {
  await browser?.close()
  server.close()
}
