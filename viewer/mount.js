import { MAX_BYTES } from '../src/uni_modules/flyfish-fileviewer/protocol.js'
/** Mount exactly one trusted PDF/DOCX buffer; caller owns the returned instance and its destroy() lifecycle. */
export async function mountDocument(target, format, bytes, render, filename) {
  if (
    !(bytes instanceof ArrayBuffer) ||
    !bytes.byteLength ||
    bytes.byteLength > MAX_BYTES
  ) {
    throw Error('A nonempty PDF or DOCX up to 32 MiB is required.')
  }
  const base = new URL('./pdf/', target.ownerDocument.baseURI)
  const options = {
    theme: 'light',
    docx: { worker: false },
    pdf: {
      workerUrl: new URL('pdf.worker.mjs', base).href,
      cMapUrl: new URL('cmaps/', base).href,
      standardFontDataUrl: new URL('standard_fonts/', base).href,
      wasmUrl: new URL('wasm/', base).href,
      cjkFontFallback: false,
    },
  }
  return render(bytes, target, format, {
    filename,
    options,
  })
}
