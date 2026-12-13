import { defineConfig, type Plugin } from 'vite';
import { standingsDevServer } from './server/standings/dev-plugin';

const DEBUG_MODULE = /\/src\/debug\/|\/node_modules\/lil-gui\//;
const READS_URL = /location\.(search|href|hash)|URLSearchParams\(location/;

/** Fails a build that would ship a debug tool, such as god mode or the tuning panel, or that reads parameters from the URL. */
const noDebugInBuild: Plugin = {
  name: 'no-debug-in-build',
  apply: 'build',
  generateBundle(_options, bundle) {
    for (const chunk of Object.values(bundle)) {
      if (chunk.type !== 'chunk') continue;
      for (const [id, { code }] of Object.entries(chunk.modules)) {
        if (!code) continue;
        if (DEBUG_MODULE.test(id)) this.error(`${id} is a debug tool and must not ship: use it only behind __DEV_SERVER__`);
        if (id.includes('/src/') && !id.includes('/node_modules/') && READS_URL.test(code)) this.error(`${id} reads the URL in a build: read debug parameters only behind __DEV_SERVER__`);
      }
    }
  },
};

export default defineConfig(({ command, isPreview }) => ({
  build: { target: 'es2022' },
  define: { __DEV_SERVER__: JSON.stringify(command === 'serve' && !isPreview) },
  plugins: [noDebugInBuild, standingsDevServer()],
}));
