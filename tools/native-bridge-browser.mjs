// Exercise the packaged reader protocol. Actual UTS hosts need separate device tests.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({executablePath: process.env.CHROMIUM})
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const outgoing = []
  page.on('request', request => {
    if (/^https?:/.test(request.url())) outgoing.push(request.url())
  })
  await page.addInitScript(() => {
    window.notices = []
    window.__uniapp_x_postMessage = ({data}) => window.notices.push(data)
  })
  const entry = new URL('../src/uni_modules/file-viewer/static/index.html', import.meta.url)
  const data = await readFile(new URL('../src/static/field-notes.docx', import.meta.url))
  for (const mode of ['normal', 'oversize', 'out-of-order', 'wrong-size']) {
    await page.goto(entry.href)
    await page.evaluate(() => window.fileViewerOpen(
      'lang=en&session=reader-test&doc=docx&src=%2Fstatic%2Ffield-notes.docx',
    ))
    await page.waitForFunction(() => window.notices.at(-1)?.type === 'reader.need-file')
    const chunks = [data.subarray(0, 300), data.subarray(300)].map(part => part.toString('base64'))
    await page.evaluate(({mode, chunks, size}) => {
      const post = window.fileViewerChunk
      post('stale', 'need-file', 0, 1, 'XQ==')
      post('reader-test', 'need-presentation-worker', 0, 1, 'XQ==')
      post('reader-test', 'need-file', 0, mode === 'oversize' ? 33554433 : size, chunks[0])
      if (window.fileViewerChunk) {
        post('reader-test', 'need-file', mode === 'out-of-order' ? 301 : 300,
          mode === 'wrong-size' ? size + 1 : size, chunks[1])
      }
    }, {mode, chunks, size: data.length})
    await page.waitForFunction(() => window.notices.length === 2)
    assert.equal(await page.evaluate(() => window.notices[1].type),
      mode === 'normal' ? 'reader.ready' : 'reader.error')
    assert.equal(await page.evaluate(() => typeof window.fileViewerChunk), 'undefined')
    if (mode === 'normal') await page.getByText('Flyfish field notes', {exact:true}).first().waitFor()
  }
  assert.deepEqual(outgoing, [])
  console.log('PASS: native bridge chunk order, session, kind, size, teardown and document rendering')
} finally {
  await browser.close()
}
