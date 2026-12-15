import { build } from 'esbuild'
import {
  cp,
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { createRequire } from 'node:module'
import { samples } from './samples.mjs'

const require = createRequire(import.meta.url)
const out = 'src/uni_modules/file-viewer/static'
const vendor = 'node_modules/@file-viewer/renderer-pdf/dist/vendor/pdfjs'
const packages = new Set(['node_modules/@dcloudio/uni-webview-js'])
await rm(out, { recursive: true, force: true })
await mkdir(out + '/pdf', { recursive: true })
for (const name of ['index.html', 'reader.css'])
  await copyFile('viewer/' + name, out + '/' + name)
await copyFile(
  require.resolve('@dcloudio/uni-webview-js'),
  out + '/native-bridge.js',
)
await copyFile(
  vendor + '/legacy/build/pdf.worker.mjs',
  out + '/pdf/pdf.worker.mjs',
)
for (const name of [
  'cmaps',
  'standard_fonts',
  'wasm',
  'LICENSE',
  'NOTICE',
  'provenance.json',
]) {
  await cp(vendor + '/' + name, out + '/pdf/' + name, { recursive: true })
}

// Separate classic scripts work with packaged WebViews and let a PDF skip the Word engine.
for (const [name, entry] of Object.entries({
  reader: { entryPoints: ['viewer/main.js'] },
  pdf: {
    stdin: {
      contents:
        "export { renderFileViewerPdf as render } from '@file-viewer/renderer-pdf'",
      resolveDir: process.cwd(),
    },
  },
  docx: {
    stdin: {
      contents:
        "export { renderFileViewerWordDocx as render } from '@file-viewer/renderer-word'",
      resolveDir: process.cwd(),
    },
  },
})) {
  const result = await build({
    ...entry,
    outfile: out + '/' + name + '.js',
    platform: 'browser',
    format: 'iife',
    target: 'es2022',
    legalComments: 'eof',
    globalName: name === 'reader' ? undefined : 'FlyfishRenderer',
    bundle: true,
    minify: true,
    metafile: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  })
  for (const path of Object.keys(result.metafile.inputs)) {
    if (!path.includes('node_modules/')) continue
    const root = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1]
    if (root) packages.add(root)
  }
}
const inventory = []
for (const root of packages) {
  const { name, version, license } = JSON.parse(
    await readFile(join(root, 'package.json'), 'utf8'),
  )
  const notices = (await readdir(root))
    .filter((file) =>
      /^(licen[cs]e|notice|third.party.notices|copyright)([_.-]|$)/i.test(file),
    )
    .sort()
  for (const file of notices) {
    const dest = join(out, 'licenses', name, version, file)
    await mkdir(dirname(dest), { recursive: true })
    await cp(join(root, file), dest, { recursive: true })
  }
  inventory.push({ name, version, license, notices })
}
// The same dependency can resolve under a linked or a local node_modules tree.
inventory.sort((a, b) => {
  const left = a.name + '/' + a.version
  const right = b.name + '/' + b.version
  return left < right ? -1 : left > right ? 1 : 0
})
await writeFile(
  out + '/licenses/packages.json',
  JSON.stringify(inventory, null, 2) + '\n',
)
await mkdir('src/static', { recursive: true })
for (const [type, bytes] of Object.entries(samples()))
  await writeFile('src/static/field-notes.' + type, bytes)
