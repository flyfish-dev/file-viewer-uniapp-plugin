import { privatePath, staticPath } from './protocol.js'
import profile from './static/formats.json'

export const fileViewerFormats = Object.freeze([...profile.formats])

/** Register the packaged page once in pages.json. Paths stay off page URLs. */
export function openFileViewer({src, lang = 'zh', onReady, onError, onClose}) {
  let valid = staticPath(src, fileViewerFormats)
  // #ifdef APP-PLUS
  valid ||= privatePath(src, fileViewerFormats)
  // #endif
  if (!valid) throw new TypeError('Invalid preview path or format not included.')
  return new Promise((resolve, reject) => {
    uni.navigateTo({
      url: '/uni_modules/file-viewer/pages/preview/preview',
      events: {
        fileViewerReady: data => onReady?.(data),
        fileViewerError: error => onError?.(error),
        fileViewerClose: () => onClose?.(),
      },
      success({eventChannel}) {
        eventChannel.emit('fileViewerOpen', {src, lang: lang === 'en' ? 'en' : 'zh'})
        resolve()
      },
      fail(error) {
        onError?.(error)
        reject(error)
      },
    })
  })
}
