import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { cp, readFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';
const require = createRequire(import.meta.url);
const dist = name => dirname(require.resolve('@file-viewer/renderer-' + name));

// new Worker(new URL(..., import.meta.url)) is deliberately outside esbuild's
// dependency graph. Keep paths relative to the emitted chunks.
export async function packageWorkers(plan, source, baseDir) {
  const has = id => plan.ids.includes(id);
  const workerInputs = new Set();
  async function bundle(name, file, destination = 'chunks') {
    const result = await build({
      absWorkingDir: baseDir, entryPoints: [join(dist(name), file)],
      outfile: join(source, destination, file), format: 'esm', target: 'es2020',
      bundle: true, minify: true, legalComments: 'linked', metafile: true,
    });
    for (const input of Object.keys(result.metafile.inputs)) workerInputs.add(input);
  }
  if (has('video')) {
    await bundle('media', 'mp4v.worker.js');
    for (const file of ['mp4v-decoder.wasm', 'AOSP-NOTICE.txt', 'EMSCRIPTEN-LICENSE.txt', 'TOOLCHAIN_THIRD_PARTY_LICENSES.json']) {
      await cp(join(dist('media'), 'vendor/mp4v', file), join(source, 'chunks', file));
    }
  }
  if (has('binary-inspector')) await bundle('binary', 'binary.worker.js');
  if (has('signature')) {
    await bundle('signature', 'container.worker.js', '.');
    await bundle('signature', 'signature.worker.js', '.');
    await cp(join(dist('signature'), 'rpgp-wasm/rpgp_wrapper_bg.wasm'),
      join(source, 'rpgp-wasm/rpgp_wrapper_bg.wasm'));
  }
  if (has('dicom')) {
    const dir = dist('dicom');
    const worker = (await readdir(dir)).includes('assets') ? 'assets' : 'decode-worker.js';
    await cp(join(dir, worker), join(source, 'chunks', worker), {recursive: true});
    await cp(join(dir, 'THIRD_PARTY_LICENSES.txt'), join(source, 'licenses/dicom/THIRD_PARTY_LICENSES.txt'));
  }
  return [...workerInputs].sort();
}

export async function checkInputs(plan, inputs, version) {
  const allowed = new Set(plan.plugins.map(p => p.module.split('/')[1]));
  // Design reuses the public data plugin for overlapping Adobe data formats.
  if (allowed.has('renderer-design')) allowed.add('renderer-data');
  const packages = new Set();
  for (const file of inputs) {
    const name = file.match(/node_modules\/@file-viewer\/([^/]+)\//)?.[1];
    if (!name) continue;
    if (name === 'web-full' || (name.startsWith('renderer-') && !allowed.has(name))) {
      throw Error('Unexpected renderer in selected graph: ' + file);
    }
    if (name.startsWith('renderer-')) packages.add(name);
  }
  for (const {module, entry, id} of plan.plugins) {
    const name = module.split('/')[1];
    const metadata = JSON.parse(await readFile(join(dist(name.slice('renderer-'.length)), '../package.json')));
    const plugin = (await import(module))[entry];
    if (!packages.has(name) || metadata.version !== version ||
        !plugin?.handlers.some(h => h.rendererId === id && typeof h.handler === 'function')) {
      throw Error('Missing or incompatible plugin for ' + id);
    }
  }
}

// The upstream Full ledger is retained by the host. Add notices for the
// opt-in packages and their actual transitive dependencies as well.
export async function copyNotices(inputs, baseDir, source) {
  const roots = new Set();
  for (const file of inputs) {
    const root = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1];
    if (root) roots.add(root);
  }
  const inventory = [];
  for (const root of [...roots].sort()) {
    const dir = join(baseDir, root);
    const {name, version, license} = JSON.parse(await readFile(join(dir, 'package.json')));
    const notices = (await readdir(dir)).filter(file =>
      /^(?:mit-)?(licen[cs]es?|notice|third.party(?:.notices|.licenses)?|copyright)([_.-]|$)/i.test(file));
    for (const file of notices) {
      await cp(join(dir, file), join(source, 'licenses', name, version, file), {recursive: true});
    }
    if (name === 'saxes' && !notices.length) {
      // The public design package carries the upstream license omitted from
      // the parser's own npm tarball.
      const licenseFile = 'saxes-ISC.txt';
      await cp(join(dist('design'), '../LICENSES', licenseFile),
        join(source, 'licenses', name, version, licenseFile));
      notices.push(licenseFile);
    }
    inventory.push({name, version, license, notices});
  }
  return inventory;
}
