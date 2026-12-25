import { defineConfig } from 'vite';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

export default defineConfig({
  plugins: [{
    name: 'compressed-jashore-map',
    apply: 'build',
    async generateBundle() {
      const source = await readFile(new URL('./public/data/jashore.json', import.meta.url));
      this.emitFile({ type: 'asset', fileName: 'data/jashore.json.gz', source: gzipSync(source, { level: 9 }) });
    },
    /** Players download the baked cars; the 70 MB of original models they were made from stay out of the website. */
    async closeBundle() {
      const folder = new URL('./dist/assets/models/', import.meta.url);
      for (const entry of await readdir(folder)) {
        if (entry !== 'baked' && entry !== 'manifest.json') await rm(new URL(entry, folder), { recursive: true });
      }
    },
  }, {
    // Lets scripts/bake-vehicles.html save its files; only exists on the local dev server
    name: 'bake-vehicles',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__bake', (req, res) => {
        const id = new URL(req.url ?? '', 'http://localhost').searchParams.get('id') ?? '';
        const local = req.headers.origin === `http://${req.headers.host}`;
        if (req.method !== 'POST' || !local || !/^[a-z0-9_]+$/.test(id)) {
          res.statusCode = 400;
          res.end();
          return;
        }
        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', async () => {
          const folder = new URL('./public/assets/models/baked/', import.meta.url);
          try {
            await mkdir(folder, { recursive: true });
            await writeFile(new URL(`${id}.bin`, folder), Buffer.concat(chunks));
          } catch {
            res.statusCode = 500;
          }
          res.end();
        });
      });
    },
  }],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/three/')) return 'three';
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: false,
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
});
