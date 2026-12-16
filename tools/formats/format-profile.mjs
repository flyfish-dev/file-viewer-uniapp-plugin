// Build-time only. Read the installed release's registry instead of keeping
// another list of extensions. Both SDK adapters consume this contract.
import { DEFAULT_RENDERER_DEFINITIONS as registry, listFileViewerRendererAssetManifests } from '@file-viewer/core';

const presets = new Set(['lite', 'standard', 'office', 'engineering']);
const groups = new Map(listFileViewerRendererAssetManifests().map(m => [m.rendererId, m.assets]));
const capabilities = {
  'office-presentation': ['pptx-charts'],
  'open-document': ['rtf'],
  pdf: ['pdf-identity-repair'],
  drawing: ['drawio-official'],
  audio: ['midi'],
  video: ['streaming-media'],
  code: ['text-tools'],
  // Standalone diagrams import the engine directly. The registration
  // package attaches the loader to Markdown and depends on renderer-text.
  markdown: ['text-tools', 'mermaid'],
};
const defaults = {
  'office-presentation': 'pptxRenderer',
  'office-presentation-binary': 'pptRenderer',
};

export function selectFormats(input) {
  if (typeof input !== 'string') throw Error('Expected a comma-separated format list.');
  const selected = new Set();
  for (const raw of input.split(',')) {
    const name = raw.trim().toLowerCase();
    if (!name) throw Error('Empty format selection.');
    const id = name.startsWith('@') ? name.slice(1) : null;
    const extension = name.replace(/^\./, '');
    const matches = [];
    for (const d of registry) {
      if (id !== null ? d.id === id :
          name === 'all' || name === 'full' ||
          (presets.has(name) && d.presets.includes(name)) ||
          (name === 'media' && d.category === 'media')) {
        matches.push(...d.extensions);
      } else if (id === null && d.extensions.includes(extension)) {
        matches.push(extension);
      }
    }
    if (!matches.length) throw Error('Unknown format or preset: ' + raw);
    for (const ext of matches) selected.add(ext);
  }
  const formats = [...selected].sort();
  const renderers = registry.filter(d => d.extensions.some(x => selected.has(x)));
  const ids = renderers.map(d => d.id);
  if (!formats.length || formats.some(x => !/^[a-z0-9]+$/.test(x))) {
    throw Error('Invalid extension in public registry.');
  }
  const assets = new Set(ids.filter(id => groups.has(id)));
  // These families share a parser or a Worker, not all auxiliary resources.
  if (ids.includes('spreadsheet-dbf')) assets.add('spreadsheet-openxml');
  if (ids.includes('office-word-binary')) assets.add('office-word-openxml');
  if (!selected.has('drawio') && !selected.has('dio')) assets.delete('drawing');
  if (!selected.has('sqlite')) assets.delete('data-asset');
  const plugins = renderers.map(d => {
    const module = d.packageName + (d.id === 'bpmn' ? '/bpmn' : '');
    const extra = (capabilities[d.id] || []).filter(c => {
      if (c === 'text-tools') return ['diff', 'patch', 'bundle', 'bdl', 'md', 'markdown'].some(ext => selected.has(ext));
      if (c === 'midi') return selected.has('mid') || selected.has('midi');
      if (c === 'rtf') return selected.has('rtf');
      if (c === 'streaming-media') return selected.has('m3u8');
      if (c === 'drawio-official') return assets.has('drawing');
      if (c === 'mermaid') return selected.has('mermaid') || selected.has('mmd');
      return true;
    });
    return { id: d.id, module, entry: defaults[d.id] || 'default', extra };
  });
  return { formats, ids, plugins, assetGroups: [...assets].sort() };
}

// Resolve only selected imports at build time. The host supplies the plain
// web adapter. It must never install preset-all's auto registration.
export function formatPlugin(plan, baseDir) {
  const loaders = plan.plugins.map(({ id, module, entry, extra }) => {
    const imports = [module, ...extra.map(c => '@file-viewer/capability-' + c)];
    return JSON.stringify(id) + ': async () => (await Promise.all([' +
      imports.map(name => 'import(' + JSON.stringify(name) + ')').join(',') +
      ']))[0].' + entry;
  });
  const options = {};
  for (const id of plan.assetGroups) {
    for (const asset of groups.get(id)) {
      if (asset.optionPath && asset.defaultPath) options[asset.optionPath] = asset.defaultPath;
    }
  }
  return {
    name: 'file-viewer-formats',
    setup(build) {
      build.onResolve({filter: /^file-viewer:selection$/}, () =>
        ({path: 'modules', namespace: 'format-profile'}));
      build.onLoad({filter: /.*/, namespace: 'format-profile'}, () => ({
        resolveDir: baseDir,
        contents: 'export const formats = ' + JSON.stringify(plan.formats) +
          '; export const assets = ' + JSON.stringify(options) +
          '; export const loaders = {' + loaders.join(',') + '};',
      }));
    },
  };
}
