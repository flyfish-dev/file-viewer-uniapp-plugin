import { zipSync, unzipSync } from 'fflate'
import { readFile, mkdir, readdir, writeFile, lstat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const plugin = 'uni_modules/file-viewer/'
const { version } = JSON.parse(await readFile('src/' + plugin + 'package.json'))
const {formats} = JSON.parse(await readFile('src/' + plugin + 'static/formats.json'))
const custom = formats.join(',') !== 'docx,pdf'
const key = createHash('sha256').update(formats.join(',')).digest('hex').slice(0, 12)
const output = custom ? 'dist/profiles/' + key : 'dist/release'
const entries = {}
const allowedRoot = [
  'LICENSE',
  'NOTICE.md',
  'changelog.md',
  'package.json',
  'protocol.js',
  'app-android.js',
  'index.js',
  'pages/preview/preview.vue',
  'components/file-viewer/file-viewer.uvue',
  'readme.md',
  'components/file-viewer/file-viewer.vue',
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
await mkdir(output, { recursive: true })
const checksums = []
async function pack(name, files) {
  const basename = name + '-' + version + (custom ? '-custom-' + key : '') + '.zip'
  const bytes = zipSync(files, { level: 6, mtime: new Date(2020, 0, 1) })
  const readback = unzipSync(bytes)
  assert.deepEqual(Object.keys(readback), Object.keys(files))
  for (const [path, data] of Object.entries(readback))
    assert.ok(files[path].equals(data))
  await writeFile(output + '/' + basename, bytes)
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
await pack('file-viewer', entries)
if (!custom) {
  const native = { ...entries, LICENSE: await readFile('LICENSE') }
  for (const name of ['App.uvue', 'main.uts', 'manifest.json', 'pages.json', 'pages/index/index.uvue'])
    native[name] = await readFile('examples/uni-app-x/' + name)
  for (const ext of ['pdf', 'docx']) {
    const name = 'static/field-notes.' + ext
    native[name] = await readFile('src/' + name)
  }
  await pack('file-viewer-uniapp-x-example', native)
}
for (const file of [
  'App.vue',
  'main.js',
  'manifest.json',
  'pages.json',
  'lib/course.js',
  'lib/protocol.js',
  'pages/index/index.vue',
  'pages/reader/reader.vue',
  ...['pdf', 'docx'].filter(ext => formats.includes(ext)).map(ext => 'static/field-notes.' + ext),
]) {
  entries[file] = await readFile('src/' + file)
}
entries['LICENSE'] = await readFile('LICENSE')
entries['index.html'] = Buffer.from(
  (await readFile('index.html', 'utf8')).replace('/src/main.js', '/main.js'),
)
await pack('file-viewer-example', entries)
console.log('Output directory', output)
await writeFile(output + '/SHA256SUMS', checksums.join('\n') + '\n')
