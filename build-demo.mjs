import { build } from 'vite';
import { resolve } from 'node:path';
import { rename } from 'node:fs/promises';
const outDir = resolve(process.argv[2] || 'dist-demo');
await build({
  root: 'web',
  build: { outDir, emptyOutDir: true, rollupOptions: { input: resolve('web/demo.html') } },
});
await rename(resolve(outDir, 'demo.html'), resolve(outDir, 'index.html'));
