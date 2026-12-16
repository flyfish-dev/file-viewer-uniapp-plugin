import { readFile, readdir, stat } from 'node:fs/promises'
import { strict as assert } from 'node:assert'
import { join } from 'node:path'

const plugin = 'uni_modules/file-viewer'
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const manifest = await readJson('src/' + plugin + '/package.json')
const project = await readJson('package.json')
assert.equal(manifest.version, project.version)
assert.equal(manifest.id, 'file-viewer')
assert.equal(manifest.displayName, 'File Viewer 多格式文件预览')
for (const path of ['src/manifest.json', 'examples/uni-app-x/manifest.json']) {
  const example = await readJson(path)
  assert.equal(example.versionName, project.version)
  assert.equal(example.uniStatistics.enable, false)
}
const android = (await readJson('src/manifest.json'))['app-plus'].distribute.android
for (const permission of ['permissionPhoneState', 'permissionExternalStorage']) {
  assert.equal(android[permission].request, 'none')
}
assert.equal(plugin, 'uni_modules/' + manifest.id)
const component = 'src/' + plugin + '/components/' + manifest.id + '/' + manifest.id + '.vue'
assert.ok((await readFile(component, 'utf8')).includes(plugin + '/static/index.html'))
assert.equal(manifest.dcloudext.type, 'component-vue')
assert.equal(manifest.dcloudext.sale.regular.price, '0.00')
assert.equal(manifest.dcloudext.sale.sourcecode.price, '0.00')
const page = plugin + '/pages/preview/preview'
assert.ok((await readJson('src/pages.json')).pages.some(entry => entry.path === page))
assert.ok((await readFile('src/' + plugin + '/index.js', 'utf8')).includes('/' + page))
assert.ok((await readFile(component.replace(/\.vue$/, '.uvue'), 'utf8')).includes(plugin + '/static/index.html'))
assert.ok(
  manifest.keywords.length <= 5 &&
    Object.values(manifest.dcloudext.declaration).every(Boolean),
)
const {formats, classic} = await readJson('src/' + plugin + '/static/formats.json')
assert.ok(formats.length > 0 && formats.every(x => /^[a-z0-9]+$/.test(x)))
assert.deepEqual(formats, [...new Set(formats)].sort())
const files = (
  await readdir('src/' + plugin + '/static', {
    recursive: true,
    withFileTypes: true,
  })
).filter((f) => f.isFile())
const inventory = await readJson(
  'src/' + plugin + '/static/licenses/packages.json',
)
for (const dep of inventory) {
  assert.ok(dep.license)
  if (
    dep.name.startsWith('@file-viewer/renderer-') ||
    dep.name === '@file-viewer/core'
  ) {
    assert.equal(dep.version, project.dependencies['@file-viewer/core'])
  }
  assert.ok(dep.notices.length)
}
for (const name of [
  'index.html',
  'reader.js',
  'native-bridge.js',
  'formats.json',
  ...(classic ? formats.map(ext => ext + '.js') : ['engine.js', 'loader.js', 'licenses/THIRD_PARTY_LICENSES.txt']),
  ...(classic && formats.includes('pdf') ? [
    'pdf/pdf.worker.mjs',
    'pdf/LICENSE',
    'pdf/NOTICE',
    'pdf/cmaps/LICENSE',
    'pdf/wasm/LICENSE_OPENJPEG',
    'pdf/standard_fonts/LICENSE_FOXIT',
  ] : []),
]) {
  assert.ok((await stat('src/' + plugin + '/static/' + name)).size)
}
for (const target of ['h5', 'app']) {
  const dir = 'dist/build/' + target
  for (const file of files) {
    const path = join(file.parentPath, file.name)
    const actual = await readFile(join(dir, path.slice(4)))
    assert.ok(
      actual.equals(await readFile(path)),
      target + ' asset mismatch: ' + path,
    )
  }
  const built = await readdir(join(dir, plugin, 'static'), { recursive: true, withFileTypes: true })
  assert.equal(built.filter(f => f.isFile()).length, files.length, 'stale assets in ' + target)
  for (const format of ['pdf', 'docx'].filter(ext => formats.includes(ext))) {
    const path = '/static/field-notes.' + format
    assert.ok((await readFile('src' + path)).equals(await readFile(dir + path)))
  }
}
const app = await readFile('dist/build/app/app-service.js', 'utf8')
assert.ok(app.includes('/' + plugin + '/static/index.html'))
assert.ok(!app.includes('uni.openDocument('))
console.log(
  'H5 and App-vue: ' +
    files.length +
    ' local reader assets match byte-for-byte on both targets.',
)
