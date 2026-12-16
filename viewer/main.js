import { mountDocument } from './mount.js'
import {
  MAX_BYTES,
  formatOf,
  checkFrame,
  envelope,
  validSession,
  staticPath,
  privatePath,
} from '../src/uni_modules/file-viewer/protocol.js'

const formats = __FV_FORMATS__
let params, session, format, en, appVue
const nativeX = window.parent === window && !location.hash && location.protocol === 'file:'
const status = document.querySelector('#status')
const footer = document.querySelector('footer'),
  button = footer.querySelector('button')
const hint = footer.querySelector('span')
const embedded = window.parent !== window && /^https?:$/.test(location.protocol)
const controller = new AbortController()
let rendered,
  pending = false

function send(type) {
  if (appVue) {
    document.title = 'fv1:' + session + ':' + format + ':' + type
    return true
  }
  const data = envelope(type, session, format)
  if (embedded) window.parent.postMessage(data, location.origin)
  else if (
    (nativeX || /Html5Plus|uni-app/i.test(navigator.userAgent)) &&
    window.uni?.webView?.postMessage
  ) {
    window.uni.webView.postMessage({ data })
  } else return false
  return true
}
function fromHost(event, type) {
  const m = event.data
  return (
    embedded &&
    checkFrame(event, window.parent, location.origin) &&
    m?.version === 1 &&
    m.session === session &&
    m.document === format &&
    m.type === 'reader.' + type
  )
}
function pickFile() {
  return new Promise((resolve, reject) => {
    const receive = (event) => {
      if (!fromHost(event, 'file')) return
      window.removeEventListener('message', receive)
      clearTimeout(timer)
      const file = event.data.file
      if (
        !(file instanceof File) ||
        file.size > MAX_BYTES ||
        !file.size ||
        formatOf(file.name, formats) !== format
      )
        return reject()
      resolve(file.arrayBuffer().then((bytes) => ({ bytes, name: file.name })))
    }
    const timer = setTimeout(() => {
      window.removeEventListener('message', receive)
      reject()
    }, 15000)
    window.addEventListener('message', receive, { signal: controller.signal })
    send('need-file')
  })
}
function receiveNativeBytes(kind, signal) {
  return new Promise((resolve, reject) => {
    let next = 0, bytes
    const cleanup = () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      delete window.fileViewerChunk
    }
    const fail = () => { cleanup(); reject(Error('Native file transfer failed')) }
    const timer = setTimeout(fail, 30000)
    signal.addEventListener('abort', fail, {once: true})
    window.fileViewerChunk = (id, type, offset, size, data) => {
      if (id !== session || type !== kind) return
      if (offset !== next || !Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES ||
          typeof data !== 'string' || !data.length || data.length > 262144 || data.length % 4) return fail()
      try {
        bytes ??= new Uint8Array(size)
        const block = atob(data)
        if (!block.length || size !== bytes.length || next + block.length > size) return fail()
        for (let i = 0; i < block.length; i++) bytes[next++] = block.charCodeAt(i)
        if (next === size) {
          cleanup()
          resolve(bytes.buffer)
        }
      } catch { fail() }
    }
    if (!send(kind)) fail()
  })
}

async function readAppFile(path, signal) {
  if (embedded || !/Html5Plus|uni-app/i.test(navigator.userAgent)) throw Error('App only')
  if (!window.plus?.io) {
    await new Promise((resolve, reject) => {
      function finish() {
        clearTimeout(timer)
        document.removeEventListener('plusready', finish)
        signal.removeEventListener('abort', finish)
        if (window.plus?.io && !signal.aborted) resolve()
        else reject(Error('Native file access unavailable'))
      }
      const timer = setTimeout(finish, 4000)
      document.addEventListener('plusready', finish)
      signal.addEventListener('abort', finish)
    })
  }
  const io = window.plus.io
  const entry = await new Promise((resolve, reject) =>
    io.resolveLocalFileSystemURL(path, resolve, reject))
  signal.throwIfAborted()
  const file = await new Promise((resolve, reject) => entry.file(resolve, reject))
  if (signal.aborted || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_BYTES)
    throw Error('Invalid file size')
  const bytes = new Uint8Array(file.size)
  // Keep binary data inside this WebView and bound peak base64 overhead.
  const block = 512 * 1024
  for (let offset = 0; offset < file.size; offset += block) {
    signal.throwIfAborted()
    const end = Math.min(offset + block, file.size)
    const content = await new Promise((resolve, reject) => {
      const reader = new io.FileReader()
      const cancel = () => { reject(signal.reason); reader.abort?.() }
      const finish = () => signal.removeEventListener('abort', cancel)
      reader.onerror = () => { finish(); reject(Error('Native read failed')) }
      reader.onload = event => { finish(); resolve(event.target.result) }
      signal.addEventListener('abort', cancel, { once: true })
      reader.readAsDataURL(file.slice(offset, end))
    })
    const decoded = atob(content.substring(content.indexOf(',') + 1))
    if (decoded.length !== end - offset) throw Error('Incomplete file')
    for (let i = 0; i < decoded.length; i++) bytes[offset + i] = decoded.charCodeAt(i)
  }
  return {bytes: bytes.buffer, name: path.split('/').pop()}
}
async function readSource() {
  const path = params.get('src')
  if (!path && embedded && !params.has('src')) return pickFile()
  if (privatePath(path, formats) && formatOf(path.split('/').pop(), formats) === format)
    return appVue
      ? {bytes: await receiveNativeBytes('need-file', controller.signal), name: path.split('/').pop()}
      : readAppFile(path, controller.signal)
  const encoded = staticPath(path, formats)
  if (!encoded || formatOf(path.split('/').pop(), formats) !== format)
    throw Error('Invalid path')
  if (nativeX) return {
    bytes: await receiveNativeBytes('need-file', controller.signal),
    name: path.split('/').pop(),
  }
  // WKWebView restricts the file URL to the reader directory. Ask the
  // application to read this validated resource without broadening access.
  if (!embedded && location.protocol === 'file:' && /Html5Plus/i.test(navigator.userAgent))
    return readAppFile('_www/' + path.replace(/^\//, ''), controller.signal)
  // Resolve from uni_modules/file-viewer/static/ under the host's own base directory.
  const url = new URL('../../../' + encoded, location.href)
  const bytes = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url.href)
    xhr.responseType = 'arraybuffer'
    xhr.timeout = 30000
    xhr.onprogress = (e) => {
      if (e.loaded > MAX_BYTES || e.total > MAX_BYTES) xhr.abort()
    }
    xhr.onload = () => {
      const ok =
        xhr.status === 200 || (url.protocol === 'file:' && xhr.status === 0)
      if (
        ok &&
        xhr.response?.byteLength &&
        xhr.response.byteLength <= MAX_BYTES
      )
        resolve(xhr.response)
      else reject()
    }
    xhr.onerror = xhr.onabort = xhr.ontimeout = () => reject()
    controller.signal.addEventListener('abort', () => xhr.abort(), {
      once: true,
    })
    xhr.send()
  })
  return { bytes, name: path.split('/').pop() }
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.onload = resolve
    script.onerror = reject
    script.src = src
    document.head.appendChild(script)
  })
}
async function loadEngine() {
  if (__FV_CLASSIC__) {
    await loadScript(format === 'pdf' ? './pdf.js' : './docx.js')
    // PDF.js already ships an in-process fallback. Use that same module for
    // file: origins where a module worker can hang without an error event.
    if (format === 'pdf' && location.protocol === 'file:')
      await window.FlyfishRenderer.prepareLocalPdf()
    return window.FlyfishRenderer.render
  }
  await loadScript('./loader.js')
  const loader = window.System
  const base = new URL('./', document.baseURI).href
  const create = loader.createScript.bind(loader)
  loader.createScript = url => {
    if (!url.startsWith(base) || !/^(?:chunks\/)?[\w.-]+\.js$/.test(url.slice(base.length)))
      throw Error('Unexpected module path')
    const script = create(url)
    // file: has an opaque origin. Only packaged scripts under this reader
    // directory are allowed. Keep the browser's default script loading mode.
    if (location.protocol === 'file:') script.removeAttribute('crossorigin')
    return script
  }
  return (await loader.import(base + 'engine.js')).render
}
async function createPresentationWorkerUrl() {
  // Only built-in script paths can become Worker sources.
  const path = 'vendor/pptx/pptx.worker.js'
  const signal = controller.signal
  const data = nativeX
    ? await receiveNativeBytes('need-presentation-worker', signal)
    : (await readAppFile('_www/uni_modules/file-viewer/static/' + path, signal)).bytes
  signal.throwIfAborted()
  const url = URL.createObjectURL(new Blob([data], {type: 'text/javascript'}))
  signal.addEventListener('abort', () => URL.revokeObjectURL(url), {once: true})
  return url
}

async function start() {
  if (!validSession(session) || !formats.includes(format))
    throw Error('Invalid request')
  status.textContent = en ? 'Opening document…' : '正在打开文档…'
  const [{ bytes, name }, render] = await Promise.all([
    readSource(),
    loadEngine(),
  ])
  if (controller.signal.aborted) return
  rendered = await mountDocument(
    document.querySelector('#surface'),
    format,
    bytes,
    render,
    name,
    controller.signal,
    !__FV_CLASSIC__ && !embedded && location.protocol === 'file:' ? createPresentationWorkerUrl : null,
  )
  if (controller.signal.aborted) return rendered?.destroy?.()
  status.className = 'done'
  status.textContent =
    (en ? 'Preview ready · ' : '预览就绪 · ') + format.toUpperCase()
  send('ready')
  if (params.get('confirm') === '1') {
    footer.hidden = false
    button.disabled = false
    button.textContent = en ? 'I have finished reading' : '我已阅读'
  }
}
window.addEventListener('message', (e) => {
  if (!pending || !fromHost(e, 'accepted')) return
  pending = false
  hint.textContent = en
    ? 'Request sent. Go back to confirm in the reading room.'
    : '已收到，请返回上一页确认。'
})
button.addEventListener('click', () => {
  pending = true
  if (!send('request-confirmation')) {
    pending = false
    hint.textContent = en ? 'Host unavailable.' : '未连接宿主页面。'
    return
  }
  button.disabled = true
  if (!embedded) {
    hint.textContent = en
      ? 'Go back to check whether the host received your request.'
      : '请返回上一页查看是否收到申请。'
    return
  }
  hint.textContent = en ? 'Waiting for confirmation…' : '等待宿主确认…'
  setTimeout(() => {
    if (!pending) return
    hint.textContent = en
      ? 'No response. Please try again.'
      : '未收到回执，请重试。'
    button.disabled = false
  }, 5000)
})
window.addEventListener('pagehide', (event) => {
  if (event.persisted) return
  controller.abort()
  rendered?.destroy?.()
})
function openReader(query, bridge) {
  if (params || controller.signal.aborted) return
  appVue = nativeX && bridge === 'app-vue'
  params = new URLSearchParams(query)
  session = params.get('session')
  format = params.get('doc')
  en = params.get('lang') === 'en'
  document.documentElement.lang = en ? 'en' : 'zh-CN'
  start().catch(() => {
    if (controller.signal.aborted) return
    status.textContent = en
      ? 'Cannot preview this document.'
      : '无法预览，请检查文件是否有效。'
    send('error')
    controller.abort()
  })
}
if (nativeX) window.fileViewerOpen = openReader
else openReader(location.hash.slice(1))
