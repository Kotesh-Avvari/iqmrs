import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { build } from 'vite';
const root = resolve(process.argv[2]);
const types = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
  '.html': 'text/html; charset=utf-8',
};
const assets = Object.fromEntries(
  readdirSync(root + '/assets-build', { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => {
      const path = resolve(f.parentPath, f.name);
      return [
        path.slice((root + '/assets-build').length),
        [types[extname(path)], readFileSync(path).toString('base64')],
      ];
    }),
);
const result = await build({
  logLevel: 'error',
  build: { write: false, lib: { entry: 'web/rehearsal.ts', formats: ['es'] } },
});
const logic = await import(
  'data:text/javascript;base64,' + Buffer.from(result[0].output[0].code).toString('base64')
);
const messages = Array.from({ length: logic.initial(0).plant.stations.length }, (_, index) => {
  const d = logic.initial(index);
  logic.windowReading(d, true);
  return Object.fromEntries(
    ['Test', 'Alert', 'Escalation', 'Closure'].map((event) => [event, logic.message(d, event)]),
  );
});
const worker = await build({
  logLevel: 'error',
  build: { write: false, lib: { entry: 'hosted/worker.mjs', formats: ['es'] } },
});
const engine = await build({
  logLevel: 'error',
  build: { write: false, lib: { entry: 'web/rehearsal.ts', name: 'logic', formats: ['iife'] } },
});
writeFileSync(
  root + '/worker/index.js',
  worker[0].output[0].code +
    '\n' +
    engine[0].output[0].code +
    '\nconst messages=' +
    JSON.stringify(messages) +
    ';\nconst assets=' +
    JSON.stringify(assets) +
    ';\n',
);
