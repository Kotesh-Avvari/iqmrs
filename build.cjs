const { readFileSync, writeFileSync } = require('node:fs');
const read = (file) => readFileSync('app/' + file, 'utf8');
const css = read('style.css').replace(
  'INTER_FILE',
  readFileSync('app/assets/inter.woff2').toString('base64'),
);
const scenario = JSON.parse(readFileSync('plc/scenario.json', 'utf8'));
const code = [
  'const plcScenario=' + JSON.stringify(scenario) + ';',
  'const icons=' + read('assets/icons.json') + ';',
  read('engine.js'),
  read('simulator.js'),
  read('ui.js'),
].join('\n');
const page = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0c203e">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'; base-uri 'none'">
<title>IQMRS · Quality overview</title>
<style>${css}</style></head><body>
<div id="app"></div><dialog id="overlay"></dialog><div id="toast" role="status"></div>
<noscript>Enable JavaScript to run the IQMRS simulation.</noscript>
<script>${code}</script>
<!--\n${readFileSync('LICENSE', 'utf8')}\n${read('assets/inter-license.txt')}\n${read('assets/lucide-license.txt')}\n-->
</body></html>`;
writeFileSync('index.html', page);
