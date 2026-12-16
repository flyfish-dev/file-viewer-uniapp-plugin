import { MAX_BYTES, envelope, privatePath, staticPath, formatOf } from './protocol.js'

const page = 'uni_modules/file-viewer/static/index.html'
const worker = '_www/uni_modules/file-viewer/static/vendor/pptx/pptx.worker.js'

// The Android 5+ injection uses eval. Keep it out of the document WebView.
// Only a short, session-bound status crosses in the other direction. No
// filenames, document bytes or executable code are accepted from the reader.
export function openAndroidReader({ host, session, format, formats, src, query, receive, fail }) {
  const local = staticPath(src, formats)
  if (!host || (!local && !privatePath(src, formats)) ||
      formatOf(src.split('/').pop(), formats) !== format) throw Error('Invalid preview source')
  const child = plus.webview.create('', 'fv-' + session, {
    plusrequire: 'none',
    top: (uni.getSystemInfoSync().statusBarHeight || 0) + 44,
    bottom: 0,
    scalable: false,
  })
  let closed = false, loaded = false, sent = false, workerSent = false, ready = false
  let reader
  let timer
  function armTimeout() {
    clearTimeout(timer)
    timer = setTimeout(reject, 30000)
  }
  armTimeout()

  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    reader?.abort?.()
    reader = null
    child.close('none')
  }
  function reject() {
    if (closed) return
    close()
    fail()
  }
  function isLocal() {
    const url = child.getURL()
    return typeof url === 'string' && url.startsWith('file:') && url.endsWith('/' + page)
  }

  function transfer(kind, path) {
    plus.io.resolveLocalFileSystemURL(path, entry => entry.file(file => {
      if (closed) return
      const size = file.size
      if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES) return reject()
      let offset = 0
      function read() {
        if (closed) return
        const end = Math.min(size, offset + 192 * 1024)
        reader = new plus.io.FileReader()
        reader.onerror = reject
        reader.onload = event => {
          if (closed) return
          reader = null
          let data = event?.target?.result?.split(',')[1]?.replace(/\s/g, '')
          if (!data || data.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || !isLocal())
            return reject()
          const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0
          const actual = data.length / 4 * 3 - padding
          const expected = end - offset
          // Android 5+ may include the byte at "end". Non-final blocks
          // are aligned to base64 triples, so that byte is a separate quartet.
          if (actual === expected + 1 && end < size && expected % 3 === 0)
            data = data.slice(0, -4)
          else if (actual !== expected) return reject()
          armTimeout()
          child.evalJS('window.fileViewerChunk(' +
            [session, kind, offset, size, data].map(value => JSON.stringify(value)).join(',') + ')')
          offset = end
          if (offset < size) read()
        }
        try {
          reader.readAsDataURL(file.slice(offset, end))
        } catch { reject() }
      }
      read()
    }, reject), reject)
  }

  child.addEventListener('titleUpdate', () => {
    if (closed || !loaded) return
    const value = child.getTitle()
    const prefix = 'fv1:' + session + ':' + format + ':'
    if (!value?.startsWith(prefix) || !isLocal()) return
    const type = value.slice(prefix.length)
    if (type === 'need-file' && !sent) {
      sent = true
      transfer(type, local ? '_www/' + src.replace(/^\//, '') : src)
    } else if (type === 'need-presentation-worker' && sent && !workerSent && !ready) {
      workerSent = true
      transfer(type, worker)
    } else if (type === 'error') reject()
    else if ((type === 'ready' && sent && !ready) || (type === 'request-confirmation' && ready)) {
      clearTimeout(timer)
      ready = true
      receive(envelope(type, session, format))
    }
  })
  child.addEventListener('error', reject)
  child.addEventListener('close', () => {
    closed = true
    clearTimeout(timer)
    reader?.abort?.()
  })
  child.addEventListener('loaded', () => {
    if (closed) return
    if (loaded || !isLocal()) return reject()
    loaded = true
    child.overrideUrlLoading({ mode: 'reject', match: '.*' }, reject)
    child.evalJS('window.fileViewerOpen(' + JSON.stringify(query) + ', "app-vue")')
  })
  try {
    host.append(child)
    child.loadURL('_www/' + page)
  } catch (error) {
    close()
    throw error
  }
  return close
}
