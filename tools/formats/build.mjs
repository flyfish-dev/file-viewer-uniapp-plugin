import { build } from 'esbuild'
import { rollup } from 'rollup'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { cp, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatPlugin, selectFormats } from './format-profile.mjs'
import { checkInputs, packageWorkers, copyNotices } from './format-assets.mjs'

const base = fileURLToPath(new URL('.', import.meta.url))
const upstream = join(base, 'node_modules/@file-viewer/web-full')
const sha = data => createHash('sha256').update(data).digest('hex')
const json = async path => JSON.parse(await readFile(path, 'utf8'))

// A local WKWebView cannot import ES modules from file: URLs. Keep esbuild's
// lazy graph and original relative URLs, but emit each chunk as a classic
// System.register script. Do not convert module workers or copied vendor files.
async function packageModules(outputs) {
  for (const name of Object.keys(outputs)) {
    if (!name.endsWith('.js')) continue
    const file = join(base, name)
    const bundle = await rollup({
      input: file, treeshake: false,
      external: (_, importer) => Boolean(importer),
    })
    try {
      const {output} = await bundle.generate({format: 'system', compact: true})
      if (output.length !== 1 || output[0].type !== 'chunk') throw Error('Unexpected module output')
      await writeFile(file, output[0].code)
    } finally {
      await bundle.close()
    }
  }
}

async function install(groups, out, version) {
  // Omitting --renderers means "all" to the public installer, never "none".
  if (!groups.length) return
  execFileSync(process.execPath, [
    join(upstream, 'scripts/copy-assets.mjs'), out, '--no-clean', '--json',
    '--renderers', groups.join(','),
  ], {cwd: base, stdio: ['ignore', 'ignore', 'inherit']})
  const receipt = await json(join(out, 'file-viewer-copy-assets.receipt.json'))
  const manifest = await readFile(join(out, 'file-viewer-copy-assets.manifest.json'))
  const {validation, packageVersion} = JSON.parse(manifest)
  if (receipt.packageVersion !== version || packageVersion !== version ||
      receipt.assetManifestSha256 !== sha(manifest) || !validation?.valid ||
      validation.missingRequired.length || !receipt.files.length ||
      [...receipt.copyGroups].sort().join() !== groups.join()) {
    throw Error('Unexpected upstream asset receipt')
  }
  const seen = new Set()
  for (const {path, size, sha256} of receipt.files) {
    if (!path || path.includes('\\') || seen.has(path) ||
        path.split('/').some(part => !part || part === '.' || part === '..')) {
      throw Error('Invalid installer path')
    }
    seen.add(path)
    const bytes = await readFile(join(out, path))
    if (bytes.length !== size || sha(bytes) !== sha256) throw Error('Invalid asset ' + path)
  }
  // The package migration guide is a development document, not a runtime
  // resource. Keep it with the original receipts, outside the WebView.
  if (seen.has('vendor/ppt/README.md'))
    await rename(join(out, 'vendor/ppt/README.md'), join(out, '../ppt-package-readme.md'))
  // Retain the installer receipt outside the shipped runtime.
  for (const name of ['file-viewer-copy-assets.manifest.json', 'file-viewer-copy-assets.receipt.json', 'flyfish-viewer-assets.json', 'flyfish-viewer-manifest.json']) {
    await rename(join(out, name), join(out, '..', name))
  }
}

export async function extendedBuild(input, out) {
  const plan = selectFormats(input)
  const version = (await json('package.json')).dependencies['@file-viewer/core']
  if ((await json(join(upstream, 'package.json'))).version !== version)
    throw Error('Run npm ci --prefix tools/formats before changing formats')
  await install(plan.assetGroups, out, version)
  const result = await build({
    absWorkingDir: base, entryPoints: {engine: 'mount.mjs'}, outdir: out,
    define: {__FV_PDF__: String(plan.formats.includes('pdf'))},
    format: 'esm', bundle: true, splitting: true, target: 'es2022', minify: true,
    chunkNames: 'chunks/[name]-[hash]', assetNames: 'media/[name]-[hash]',
    loader: {'.wasm': 'file', '.woff': 'file', '.woff2': 'file', '.ttf': 'file'},
    legalComments: 'linked', metafile: true, plugins: [formatPlugin(plan, base)],
  })
  await packageModules(result.metafile.outputs)
  const inputs = [...Object.keys(result.metafile.inputs), ...await packageWorkers(plan, out, base)]
  await checkInputs(plan, inputs, version)
  for (const file of ['THIRD_PARTY_LICENSES.txt', 'THIRD_PARTY_LICENSES.assets.json'])
    await cp(join(upstream, 'dist', file), join(out, 'licenses', file))
  const inventory = await copyNotices(inputs, base, out)
  await writeFile(join(out, '..', 'graph.json'), JSON.stringify({version, ...plan, inputs}, null, 2))
  return {formats: plan.formats, inventory}
}
