import { mountDocument } from './mount.js'
import {
  MAX_BYTES,
  formatOf,
  checkFrame,
  envelope,
  validSession,
  staticPath,
} from '../src/uni_modules/flyfish-fileviewer/protocol.js'

const params = new URLSearchParams(location.hash.slice(1))
const session = params.get('session'),
  format = params.get('doc')
const en = params.get('lang') === 'en'
const status = document.querySelector('#status')
const footer = document.querySelector('footer'),
  button = footer.querySelector('button')
const hint = footer.querySelector('span')
const embedded = window.parent !== window && /^https?:$/.test(location.protocol)
const controller = new AbortController()
let rendered,
  pending = false
document.documentElement.lang = en ? 'en' : 'zh-CN'

function send(type) {
  const data = envelope(type, session, format)
  if (embedded) window.parent.postMessage(data, location.origin)
  else if (
    /Html5Plus|uni-app/i.test(navigator.userAgent) &&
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
        formatOf(file.name) !== format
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
async function readSource() {
  const path = params.get('src')
  if (!path && embedded && !params.has('src')) return pickFile()
  const encoded = staticPath(path)
  if (!encoded || formatOf(path.split('/').pop()) !== format)
    throw Error('Invalid path')
  // Resolve from uni_modules/flyfish-fileviewer/static/ under the host's own base directory.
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

function loadEngine() {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.onload = () => resolve(window.FlyfishRenderer.render)
    script.onerror = () => reject()
    script.src = format === 'pdf' ? './pdf.js' : './docx.js'
    document.head.appendChild(script)
  })
}
async function start() {
  if (!validSession(session) || !['pdf', 'docx'].includes(format))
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
start().catch(() => {
  if (controller.signal.aborted) return
  status.textContent = en
    ? 'Cannot preview this document.'
    : '无法预览，请检查文件是否有效。'
  send('error')
})
