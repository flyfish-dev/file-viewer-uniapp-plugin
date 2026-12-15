export const MAX_BYTES = 32 * 1024 * 1024
export const validSession = (value) =>
  typeof value === 'string' && /^[a-z0-9-]{8,80}$/.test(value)

export function formatOf(name) {
  if (
    typeof name !== 'string' ||
    !name.length ||
    name.length > 255 ||
    /[/\\\x00-\x1f]/.test(name)
  )
    return
  return /^.+\.(pdf|docx)$/i.exec(name)?.[1].toLowerCase()
}

// Only paths under the application's own static directory. Never navigate to a caller's URL.
export function staticPath(src) {
  if (typeof src !== 'string' || src.length > 1024 || !/^\/?static\//.test(src))
    return
  const parts = src.replace(/^\//, '').split('/')
  if (
    !formatOf(parts.at(-1)) ||
    parts.some(
      (p) => !p || p === '.' || p === '..' || /[\\%?#:\x00-\x1f]/.test(p),
    )
  )
    return
  return parts.map(encodeURIComponent).join('/')
}

export function checkFrame(event, frame, origin) {
  return (
    !!frame &&
    event.source === frame &&
    origin !== 'null' &&
    event.origin === origin
  )
}

export function notice(message, session, format) {
  if (
    !validSession(session) ||
    !['pdf', 'docx'].includes(format) ||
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
