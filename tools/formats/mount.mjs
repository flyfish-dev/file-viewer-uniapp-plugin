import { mountViewer, withFullViewerOptions, usesPresentationWorker } from './selected-viewer.mjs'

export async function render(bytes, target, format, { filename, signal, localWorker }) {
  const base = new URL('./', target.ownerDocument.baseURI).href
  const options = withFullViewerOptions({
    locale: target.ownerDocument.documentElement.lang,
    fit: 'auto', theme: 'light',
    ...(localWorker ? { docx: { worker: false } } : {}),
    toolbar: { print: false, download: false, exportHtml: false },
  }, base)
  // WKWebView won't start Workers at file: URLs. The upstream PPTX worker is
  // self-contained. Use exactly those packaged bytes for this reader session.
  if (localWorker && usesPresentationWorker(format)) {
    options.presentation = {...options.presentation, workerUrl: await localWorker(), workerType: 'classic'}
  } else if (localWorker && format === 'pdf' && __FV_PDF__) {
    await import('./node_modules/@file-viewer/renderer-pdf/dist/vendor/pdfjs/legacy/build/pdf.worker.mjs')
  }
  const viewer = mountViewer(target, { options })
  const dispose = () => viewer.destroy()
  signal.addEventListener('abort', dispose, {once: true})
  try {
    await viewer.load({buffer: bytes, filename, type: format, options})
    signal.throwIfAborted()
    const state = viewer.getState()
    if (state.error) throw state.error
    if (!state.ready) {
      await new Promise((resolve, reject) => {
        const stop = viewer.subscribe(current => {
          if (current.error || current.ready) {
            stop()
            if (current.error) reject(current.error)
            else resolve()
          }
        })
        signal.addEventListener('abort', () => { stop(); reject(signal.reason) }, {once: true})
      })
    }
    return viewer
  } catch (error) {
    if (!signal.aborted) dispose()
    throw error
  } finally {
    signal.removeEventListener('abort', dispose)
  }
}
