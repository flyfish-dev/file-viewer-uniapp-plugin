import { DEFAULT_RENDERER_DEFINITIONS, setDefaultFileViewerAssetBaseUrl } from '@file-viewer/core';
import { mergeFullAssetOptions } from './node_modules/@file-viewer/preset-all/dist/fullAssets.js';
import { loaders, formats, assets } from 'file-viewer:selection';
export { mountViewer } from '@file-viewer/web';

const selected = new Set(formats);
const definitions = DEFAULT_RENDERER_DEFINITIONS.filter(d => Object.hasOwn(loaders, d.id))
  .map(d => ({...d, extensions: d.extensions.filter(ext => selected.has(ext)),
    enhancesExtensions: d.enhancesExtensions?.filter(ext => selected.has(ext))}));

function lazyHandler(id) {
  let pending;
  return async (...args) => {
    pending ??= loaders[id]().then(plugin => {
      const match = plugin.handlers.find(h => h.rendererId === id);
      if (!match) throw Error('Missing renderer: ' + id);
      return match.handler;
    }).catch(error => { pending = undefined; throw error; });
    const handler = await pending;
    return handler(...args);
  };
}
const preset = { id: 'file-viewer-selected-formats', renderers: [{
  id: 'file-viewer-selected-plugin', definitions,
  handlers: definitions.map(({id}) => ({rendererId: id, handler: lazyHandler(id)})),
}] };

export function usesPresentationWorker(format) {
  return definitions.some(d => d.id === 'office-presentation' && d.extensions.includes(format));
}

export function withFullViewerOptions(input, base) {
  setDefaultFileViewerAssetBaseUrl(base);
  const options = mergeFullAssetOptions(input, base);
  // Some opt-in worker URLs are only declared on the renderer asset manifest.
  for (const [key, path] of Object.entries(assets)) {
    const [family, field] = key.split('.');
    if (!options[family]?.[field]) {
      options[family] = {...options[family], [field]: new URL(path, base).href};
    }
  }
  return {...options, preset, presets: [], rendererMode: 'replace', autoRenderers: false,
    selectRenderer({source}) {
      if (!selected.has(source.extension?.toLowerCase())) {
        throw Object.assign(Error('Format not included in this build.'), {code: 'unsupportedFormat'});
      }
    },
  };
}
