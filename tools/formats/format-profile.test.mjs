import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_REGISTERED_EXTENSIONS, DEFAULT_RENDERER_DEFINITIONS} from '@file-viewer/core';
import {selectFormats} from './format-profile.mjs';

test('all resolves every registered extension to a concrete handler', async () => {
  const plan = selectFormats('all');
  assert.deepEqual(plan.formats, [...DEFAULT_REGISTERED_EXTENSIONS].sort());
  assert.equal(plan.ids.length, DEFAULT_RENDERER_DEFINITIONS.length);
  assert.equal(plan.ids.length, new Set(plan.ids).size);
  for (const {module, entry, id} of plan.plugins) {
    const plugin = (await import(module))[entry];
    const handlers = plugin.handlers.filter(h => h.rendererId === id);
    assert.equal(handlers.length, 1, id);
    assert.equal(typeof handlers[0].handler, 'function');
  }
});

test('presets union with individual extensions, normalize and deduplicate', () => {
  assert.deepEqual(selectFormats('PDF, .pptX, pdf'), selectFormats('pptx,pdf'));
  const office = selectFormats('office,pdf');
  for (const ext of ['ppt', 'pptx', 'xlsx', 'docx', 'pdf']) assert.ok(office.formats.includes(ext));
  assert.ok(!office.formats.includes('dwg'));
  assert.ok(!office.assetGroups.includes('cad'));
  assert.ok(!selectFormats('pptx').ids.includes('office-presentation-binary'));
  assert.ok(selectFormats('engineering').assetGroups.includes('cad'));
  assert.ok(selectFormats('media').formats.includes('mp3'));
  assert.ok(selectFormats('@archive').formats.includes('rar'));
});

test('a single extension only requests its upstream dependencies', () => {
  assert.deepEqual(selectFormats('xlsx').formats, ['xlsx']);
  assert.deepEqual(selectFormats('xlsx').assetGroups, ['spreadsheet-openxml']);
  assert.deepEqual(selectFormats('txt').assetGroups, []);
  assert.deepEqual(selectFormats('txt').plugins[0].extra, []);
  assert.deepEqual(selectFormats('bpmn').assetGroups, []);
  assert.deepEqual(selectFormats('drawio').assetGroups, ['drawing']);
  assert.deepEqual(selectFormats('pdf').assetGroups, ['pdf']);
  assert.deepEqual(selectFormats('dbf').assetGroups, ['spreadsheet-openxml']);
  assert.deepEqual(selectFormats('pptx').plugins[0].extra, ['pptx-charts']);
});

test('standalone diagrams do not register a Markdown loader', () => {
  for (const name of ['mermaid', 'mmd', '@drawing', 'engineering']) {
    const plugins = selectFormats(name).plugins;
    assert.ok(!plugins.find(p => p.id === 'drawing')?.extra.includes('mermaid'));
  }
  assert.deepEqual(selectFormats('md').plugins[0].extra, ['text-tools']);
  const both = selectFormats('md,mmd').plugins;
  assert.deepEqual(both.filter(p => p.extra.includes('mermaid')).map(p => p.id), ['markdown']);
});

test('invalid selections never fall back to an unfiltered build', () => {
  for (const value of ['', ' ', null, 'all,missing', '.all', 'pdf,', 'pdf,,txt',
    'constructor', '__proto__', 'https://example.org/file.pdf', '../xlsx', '@unknown']) {
    assert.throws(() => selectFormats(value), Error);
  }
});
