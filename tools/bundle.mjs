import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import {
  cp,
  copyFile,
  mkdir,
  rename,
  readFile,
  readdir,
  rm,
  writeFile,
} from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { join, dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { samples } from './samples.mjs'

const require = createRequire(import.meta.url)
const {values} = parseArgs({options: {formats: {type: 'string'}}})
const config = JSON.parse(await readFile('file-viewer.config.json', 'utf8'))
if (!Array.isArray(config.formats) || config.formats.some(ext => typeof ext !== 'string' || ext.includes(',')))
  throw Error('Expected a formats array, for example ["pdf", "xlsx"].')
const input = values.formats ?? process.env.FILE_VIEWER_FORMATS ?? config.formats.join(',')
const requested = [...new Set(input.split(',').map(s => s.trim().toLowerCase().replace(/^\./, '')))].sort()
const classic = requested.every(x => x === 'pdf' || x === 'docx')
const stage = resolve('.artifacts/viewer-build')
const out = join(stage, 'static')
const dest = 'src/uni_modules/file-viewer/static'
const vendor = 'node_modules/@file-viewer/renderer-pdf/dist/vendor/pdfjs'
const packages = new Set()
await rm(stage, {recursive: true, force: true})
await mkdir(out, {recursive: true})
async function buildFormats() {
  if (classic) return {formats: requested, inventory: []}
  try {
    const {extendedBuild} = await import('./formats/build.mjs')
    return await extendedBuild(input, out)
  } catch (error) {
    if (error.code === 'ERR_MODULE_NOT_FOUND') {
      throw Error('Install the optional build tools with npm run setup:formats', {cause: error})
    }
    throw error
  }
}
const {formats, inventory} = await buildFormats()
if (!classic) {
  packages.add('node_modules/systemjs')
  await copyFile(require.resolve('systemjs/dist/s.min.js'), join(out, 'loader.js'))
}
await writeFile(join(out, 'formats.json'), JSON.stringify({formats, classic}) + '\n')
for (const name of ['index.html', 'reader.css'])
  await copyFile('viewer/' + name, out + '/' + name)
// Pin the DCloud bridge with uni-app x support. Never load it from a CDN.
const bridge = await readFile('viewer/vendor/dcloud/uni.webview.1.5.5.js')
if (createHash('sha256').update(bridge).digest('hex') !==
    '5ee621de143a03ec687c5037366fef73fd1f3a150228a7d3563112c7596fa4e9')
  throw Error('Unexpected DCloud bridge bytes')
await writeFile(join(out, 'native-bridge.js'), bridge)
await mkdir(join(out, 'licenses/dcloud/1.5.5'), {recursive: true})
await copyFile('viewer/vendor/dcloud/LICENSE', join(out, 'licenses/dcloud/1.5.5/LICENSE'))
inventory.push({name: 'dcloud', version: '1.5.5', license: 'Apache-2.0', notices: ['LICENSE']})
if (classic && formats.includes('pdf')) {
  await mkdir(out + '/pdf')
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
}

// Separate classic scripts work with packaged WebViews and let a PDF skip the Word engine.
for (const [name, entry] of Object.entries({
  reader: { entryPoints: ['viewer/main.js'] },
  pdf: {
    stdin: {
      contents: `export { renderFileViewerPdf as render } from '@file-viewer/renderer-pdf'
        export const prepareLocalPdf = () => import('./${vendor}/legacy/build/pdf.worker.mjs')`,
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
  if (name !== 'reader' && (!classic || !formats.includes(name))) continue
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
    define: { __FV_FORMATS__: JSON.stringify(formats), __FV_CLASSIC__: String(classic), 'process.env.NODE_ENV': '"production"' },
  })
  for (const path of Object.keys(result.metafile.inputs)) {
    if (!path.includes('node_modules/')) continue
    const root = path.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1]
    if (root) packages.add(root)
  }
}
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
await mkdir(join(out, 'licenses'), {recursive: true})
await writeFile(
  out + '/licenses/packages.json',
  JSON.stringify(inventory, null, 2) + '\n',
)
await rm(dest, {recursive: true, force: true})
await rename(out, dest)
console.log('Built offline viewer for ' + formats.length + ' extensions.')
for (const type of ['pdf', 'docx'])
  await rm('src/static/field-notes.' + type, {force: true})
await mkdir('src/static', { recursive: true })
for (const [type, bytes] of Object.entries(samples()))
  if (formats.includes(type)) await writeFile('src/static/field-notes.' + type, bytes)
