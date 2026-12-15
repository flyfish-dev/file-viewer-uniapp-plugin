import { zipSync, unzipSync } from 'fflate'
import { readFile, mkdir, readdir, writeFile, lstat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const plugin = 'uni_modules/flyfish-fileviewer/'
const { version } = JSON.parse(await readFile('src/' + plugin + 'package.json'))
const entries = {}
const allowedRoot = [
  'LICENSE',
  'NOTICE.md',
  'changelog.md',
  'package.json',
  'protocol.js',
  'readme.md',
  'components/flyfish-fileviewer/flyfish-fileviewer.vue',
]
for (const item of [
  ...allowedRoot,
  ...(await readdir('src/' + plugin + 'static', { recursive: true })).map(
    (s) => 'static/' + s,
  ),
].sort()) {
  const path = plugin + item
  const info = await lstat('src/' + path)
  if (info.isDirectory()) continue
  assert.ok(
    info.isFile() &&
      !path
        .split('/')
        .some(
          (p) => p.startsWith('.') || p === 'node_modules' || p === 'unpackage',
        ),
  )
  entries[path] = await readFile('src/' + path)
}
await mkdir('dist/release', { recursive: true })
const checksums = []
async function pack(name, files) {
  const basename = name + '-' + version + '.zip'
  const bytes = zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) })
  const readback = unzipSync(bytes)
  assert.deepEqual(Object.keys(readback), Object.keys(files))
  for (const [path, data] of Object.entries(readback))
    assert.ok(files[path].equals(data))
  await writeFile('dist/release/' + basename, bytes)
  checksums.push(
    createHash('sha256').update(bytes).digest('hex') + '  ' + basename,
  )
  console.log(
    basename,
    Object.keys(files).length,
    'files,',
    bytes.length,
    'bytes',
  )
}
await pack('flyfish-fileviewer', entries)
for (const file of [
  'App.vue',
  'main.js',
  'manifest.json',
  'pages.json',
  'lib/course.js',
  'lib/protocol.js',
  'pages/index/index.vue',
  'pages/reader/reader.vue',
  'static/field-notes.pdf',
  'static/field-notes.docx',
]) {
  entries[file] = await readFile('src/' + file)
}
entries['LICENSE'] = await readFile('LICENSE')
entries['index.html'] = Buffer.from(
  (await readFile('index.html', 'utf8')).replace('/src/main.js', '/main.js'),
)
await pack('file-viewer-example', entries)
await writeFile('dist/release/SHA256SUMS', checksums.join('\n') + '\n')
