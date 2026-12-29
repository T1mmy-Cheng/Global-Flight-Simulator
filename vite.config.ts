import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { viteStaticCopy } from 'vite-plugin-static-copy';

const cesiumBaseUrl = 'cesium';
const cesiumBuildDir = path.resolve('node_modules/cesium/Build/Cesium');

const MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.gif': 'image/gif',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
};

function serveCesiumInDev(): Plugin {
  return {
    name: 'serve-cesium-dev',
    configureServer(server) {
      server.middlewares.use(`/${cesiumBaseUrl}`, (req, res, next) => {
        const rawUrl = (req.url ?? '/').split('?')[0];
        const relPath = decodeURIComponent(rawUrl).replace(/^\/+/, '');
        const filePath = path.resolve(cesiumBuildDir, relPath);

        if (!filePath.startsWith(cesiumBuildDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          next();
          return;
        }

        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Content-Type', MIME_TYPES[ext] ?? 'application/octet-stream');
        // Allow cross-origin access for Cesium assets (needed for workers under COEP)
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

function serveCOEPHeaders(): Plugin {
  return {
    name: 'serve-coep-headers',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        // Set COEP/COOP on main HTML page for SharedArrayBuffer support
        // This is needed for AudioWorklet to work with SharedArrayBuffer
        const accept = req.headers.accept || '';
        const isHtml = accept.includes('text/html') || req.url === '/' || req.url?.endsWith('.html');
        
        // Allow CARTO tiles through COEP (they need cross-origin CORP)
        const isCartoTile = req.url?.includes('cartocdn.com') || req.url?.includes('basemaps.cartocdn.com');
        // Allow Stadia Maps tiles through COEP
        const isStadiaTile = req.url?.includes('stadiamaps.com') || req.url?.includes('tiles.stadiamaps.com');
        // Allow OpenStreetMap tiles through COEP
        const isOsMTile = req.url?.includes('tile.openstreetmap.org');
        
        if (isHtml) {
          res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        } else if (isCartoTile || isStadiaTile || isOsMTile) {
          // Tile providers need cross-origin CORP to work with require-corp
          res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        }
        next();
      });
    },
  };
}

function serveAudioWorklet(): Plugin {
  return {
    name: 'serve-audio-worklet',
    configureServer(server) {
      server.middlewares.use('/models/b787-9/audio/scripts/engine-processor.js', (req, res, next) => {
        const filePath = path.resolve('public/models/b787-9/audio/scripts/engine-processor.js');
        
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          next();
          return;
        }

        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
        res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
        fs.createReadStream(filePath).pipe(res);
      });
    },
  };
}

export default defineConfig({
  define: {
    CESIUM_BASE_URL: JSON.stringify(`/${cesiumBaseUrl}`),
  },
  optimizeDeps: {
    exclude: ['src/audio/worklet/engine-processor.ts'],
  },
  plugins: [
    serveCesiumInDev(),
    serveAudioWorklet(),
    serveCOEPHeaders(),
    viteStaticCopy({
      targets: [
        {
          src: 'node_modules/cesium/Build/Cesium/Workers',
          dest: `${cesiumBaseUrl}/Workers`,
          rename: { stripBase: 5 },
        },
        {
          src: 'node_modules/cesium/Build/Cesium/ThirdParty',
          dest: `${cesiumBaseUrl}/ThirdParty`,
          rename: { stripBase: 5 },
        },
        {
          src: 'node_modules/cesium/Build/Cesium/Assets',
          dest: `${cesiumBaseUrl}/Assets`,
          rename: { stripBase: 5 },
        },
        {
          src: 'node_modules/cesium/Build/Cesium/Widgets',
          dest: `${cesiumBaseUrl}/Widgets`,
          rename: { stripBase: 5 },
        },
        { src: 'public/models', dest: '' },
        // Copy AudioWorklet processor to public for direct loading
        { src: 'public/models/b787-9/audio/scripts/engine-processor.js', dest: 'models/b787-9/audio/scripts' },
      ],
    }),
  ],
});