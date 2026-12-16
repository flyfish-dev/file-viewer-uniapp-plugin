import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {DEFAULT_RENDERER_DEFINITIONS} from '@file-viewer/core';
import {formatPlugin, selectFormats} from './format-profile.mjs';
import {checkInputs} from './format-assets.mjs';

const base = fileURLToPath(new URL('.', import.meta.url));
const {dependencies} = JSON.parse(await readFile(new URL('./package.json', import.meta.url)));

test('each distinct parser graph builds independently without eager renderers', async t => {
  // A full build can hide a missing peer or an accidental import from a
  // different family. Check every suffix, grouping only identical dependencies.
  const variants = new Map();
  for (const {id, extensions} of DEFAULT_RENDERER_DEFINITIONS) {
    for (const input of ['@' + id, ...extensions]) {
      const {formats, ids, plugins, assetGroups} = selectFormats(input);
      assert.ok(ids.includes(id), input);
      if (!input.startsWith('@')) assert.deepEqual(formats, [input]);
      const key = JSON.stringify([plugins, assetGroups]);
      if (!variants.has(key)) variants.set(key, input);
    }
  }

  const presets = ['lite', 'standard', 'office', 'engineering', 'media', 'all'];
  for (const input of [...variants.values(), ...presets]) {
    const plan = selectFormats(input);
    const {metafile} = await build({
      absWorkingDir: base, entryPoints: ['selected-viewer.mjs'],
      write: false, outdir: 'check', bundle: true, splitting: true,
      format: 'esm', target: 'es2020', minify: true, metafile: true,
      loader: {'.wasm': 'file', '.ttf': 'file', '.woff2': 'file', '.woff': 'file'},
      plugins: [formatPlugin(plan, base)],
    });
    await checkInputs(plan, Object.keys(metafile.inputs), dependencies['@file-viewer/core']);
    const entry = Object.entries(metafile.outputs).find(([, file]) => file.entryPoint === 'selected-viewer.mjs');
    assert.ok(entry, input);
    const seen = new Set();
    function checkInitialChunk(path) {
      if (seen.has(path)) return;
      seen.add(path);
      const file = metafile.outputs[path];
      for (const name of Object.keys(file.inputs)) {
        assert.ok(!name.includes('/@file-viewer/renderer-'), input + ' eagerly imports ' + name);
      }
      for (const child of file.imports) {
        if (!child.external && child.kind === 'import-statement') checkInitialChunk(child.path);
      }
    }
    checkInitialChunk(entry[0]);
  }
  t.diagnostic(variants.size + ' distinct dependencies and ' + presets.length + ' presets');
});
