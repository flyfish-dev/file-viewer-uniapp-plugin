import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openAndroidReader } from '../src/uni_modules/file-viewer/app-android.js'

function harness(t, {src = '/static/document.pdf', size = 7, delay = false, extra = 0} = {}) {
  const calls = [], paths = [], readers = [], messages = [], listeners = {}
  let title, url, closed = 0, failed = 0
  const child = {
    getURL: () => url, getTitle: () => title,
    addEventListener(type, f) { listeners[type] = f },
    evalJS(code) { calls.push(code) },
    close() { closed++; listeners.close() },
    loadURL(path) { url = 'file:///' + path },
    overrideUrlLoading(rule) { assert.equal(rule.mode, 'reject') },
  }
  const file = {size, slice: (a, b) => Buffer.alloc(Math.min(size, b + extra) - a, 7)}
  globalThis.uni = {getSystemInfoSync: () => ({statusBarHeight: 24})}
  globalThis.plus = {
    webview: {create(_, id, options) {
      assert.equal(options.plusrequire, 'none')
      return child
    }},
    io: {
      resolveLocalFileSystemURL(path, f) {
        paths.push(path)
        f({ file: send => send(file) })
      },
      FileReader: class {
        readAsDataURL(bytes) {
          const send = () => this.onload({target: {result: 'data:;base64,' + bytes.toString('base64')}})
          if (delay) readers.push(send)
          else send()
        }
      },
    },
  }
  t.after(() => { delete globalThis.uni; delete globalThis.plus })
  const session = 'session-123'
  const close = openAndroidReader({
    host: { append: view => assert.equal(view, child) }, session,
    format: 'pdf', formats: ['pdf'], src, query: 'session=' + session,
    receive: message => messages.push(message.type), fail: () => failed++,
  })
  t.after(close)
  listeners.loaded()
  return {
    calls, paths, messages, close, readers,
    state: () => [failed, closed],
    navigate() { url = 'https://example.org/uni_modules/file-viewer/static/index.html' },
    send(type, id = session) {
      title = 'fv1:' + id + ':pdf:' + type
      listeners.titleUpdate()
    },
  }
}

test('App-vue streams one validated source in aligned chunks and ignores stale events', t => {
  const r = harness(t, {size: 196611})
  r.send('need-file', 'stale-id')
  r.send('ready')
  r.send('need-presentation-worker')
  assert.deepEqual(r.paths, [])
  r.send('need-file')
  r.send('need-file')
  assert.deepEqual(r.paths, ['_www/static/document.pdf'])
  assert.equal(r.calls.length, 3)
  assert.match(r.calls[2], /"need-file",196608,196611,"BwcH"/)
  r.send('ready')
  r.send('ready')
  r.send('request-confirmation')
  r.send('need-presentation-worker')
  assert.equal(r.paths.length, 1)
  assert.deepEqual(r.messages, ['reader.ready', 'reader.request-confirmation'])
  r.close()
  r.close()
  assert.deepEqual(r.state(), [0, 1])
})

test('App-vue only reads the host-selected private document and stops on close', t => {
  const r = harness(t, {src: '_doc/file-viewer/content.pdf', delay: true})
  r.send('need-file')
  assert.deepEqual(r.paths, ['_doc/file-viewer/content.pdf'])
  r.close()
  r.readers[0]()
  r.send('ready')
  assert.deepEqual(r.messages, [])
  assert.equal(r.calls.length, 1)
})

test('App-vue rejects over-limit files and refuses delivery after navigation', t => {
  const large = harness(t, {size: 33554433})
  large.send('need-file')
  assert.deepEqual(large.state(), [1, 1])
  const stale = harness(t, {delay: true})
  stale.send('need-file')
  stale.navigate()
  stale.readers[0]()
  assert.deepEqual(stale.state(), [1, 1])
  assert.equal(stale.calls.length, 1)
})

test('App-vue rejects a path outside the private staging directory before opening a view', t => {
  assert.throws(() => harness(t, {src: '_doc/other/content.pdf'}), /Invalid preview source/)
})

test('Android inclusive slice returns exactly one overlap byte only before EOF', t => {
  const r = harness(t, {size: 393217, extra: 1})
  r.send('need-file')
  assert.equal(r.calls.length, 4)
  const parts = r.calls.slice(1).map(x => JSON.parse('[' + x.slice(x.indexOf('(') + 1, -1) + ']'))
  assert.deepEqual(parts.map(x => x[2]), [0, 196608, 393216])
  const bytes = Buffer.concat(parts.map(x => Buffer.from(x[4], 'base64')))
  assert.deepEqual(bytes, Buffer.alloc(393217, 7))
  for (const extra of [-1, 2]) {
    const invalid = harness(t, {size: 196621, extra})
    invalid.send('need-file')
    assert.deepEqual(invalid.state(), [1, 1])
    assert.equal(invalid.calls.length, 1)
  }
})
