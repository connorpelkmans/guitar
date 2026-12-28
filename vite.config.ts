import { createReadStream, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** pdf.js loads its picture decoders (JBIG2, JPEG 2000, colour profiles) by address, so serve them from our own folder. */
const DECODERS = ['jbig2.wasm', 'openjpeg.wasm', 'qcms_bg.wasm'];
function pdfDecoders(): Plugin {
  const file = (name: string): string => fileURLToPath(new URL(`node_modules/pdfjs-dist/wasm/${name}`, import.meta.url));
  return {
    name: 'pdf-decoders',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const name = DECODERS.find((d) => req.url?.split('?')[0].endsWith(`/pdfjs/${d}`));
        if (!name) return next();
        res.setHeader('Content-Type', 'application/wasm');
        createReadStream(file(name)).pipe(res);
      });
    },
    generateBundle() {
      for (const name of DECODERS) this.emitFile({ type: 'asset', fileName: `pdfjs/${name}`, source: readFileSync(file(name)) });
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfDecoders()],
  base: './',
  worker: { format: 'es' },
  build: { target: 'chrome120', chunkSizeWarningLimit: 1500 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 120000 },
});
