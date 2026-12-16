export const MAX_BYTES = 32 * 1024 * 1024
export const validSession = (value) =>
  typeof value === 'string' && /^[a-z0-9-]{8,80}$/.test(value)

const defaults = ['pdf', 'docx']
export function formatOf(name, formats = defaults) {
  if (
    typeof name !== 'string' ||
    !name.length ||
    name.length > 255 ||
    /[/\\\x00-\x1f]/.test(name)
  )
    return
  const ext = /^.+\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase()
  return ext && formats.includes(ext) ? ext : undefined
}

// Only application-owned files. Never navigate the WebView to a caller's URL.
function checkedPath(src, formats, prefix) {
  if (typeof src !== 'string' || src.length > 1024 || !prefix.test(src))
    return
  const parts = src.replace(/^\//, '').split('/')
  if (
    !formatOf(parts[parts.length - 1], formats) ||
    parts.some(
      (p) => !p || p === '.' || p === '..' || /[\\%?#:\x00-\x1f]/.test(p),
    )
  )
    return
  return parts.map(encodeURIComponent).join('/')
}

export function staticPath(src, formats = defaults) {
  return checkedPath(src, formats, /^\/?static\//)
}

// The app must explicitly stage a file in this private directory. Do not
// expose arbitrary app storage, device paths or URLs to the embedded page.
export function privatePath(src, formats = defaults) {
  return checkedPath(src, formats, /^_doc\/file-viewer\//)
}

export function checkFrame(event, frame, origin) {
  return (
    !!frame &&
    event.source === frame &&
    origin !== 'null' &&
    event.origin === origin
  )
}

export function notice(message, session, format, formats = defaults) {
  if (
    !validSession(session) ||
    !formats.includes(format) ||
    !message ||
    typeof message !== 'object' ||
    Array.isArray(message) ||
    Object.keys(message).length !== 4 ||
    message.version !== 1 ||
    message.session !== session ||
    message.document !== format
  )
    return
  switch (message.type) {
    case 'reader.ready':
      return 'ready'
    case 'reader.error':
      return 'error'
    case 'reader.request-confirmation':
      return 'request-confirmation'
    case 'reader.need-file':
      return 'need-file'
  }
}

export function envelope(type, session, format) {
  return { version: 1, session, document: format, type: 'reader.' + type }
}
