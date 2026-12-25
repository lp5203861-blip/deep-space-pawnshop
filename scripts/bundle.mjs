#!/usr/bin/env node
/**
 * Bundle built Vite output into a single standalone playable HTML file
 * at docs/play/deep-space-pawnshop.html (matching rea-games bundle convention).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ASSETS = path.join(DIST, 'assets');
const OUT_DIR = path.join(ROOT, 'docs/play');
fs.mkdirSync(OUT_DIR, { recursive: true });

const assetFiles = fs.readdirSync(ASSETS);
const cssFile = assetFiles.find(f => f.endsWith('.css'));
const jsFile = assetFiles.find(f => f.endsWith('.js'));

if (!cssFile || !jsFile) {
  console.error('Build assets missing in dist/assets/. Run `npm run build` first.');
  process.exit(1);
}

const css = fs.readFileSync(path.join(ASSETS, cssFile), 'utf8');
const js = fs.readFileSync(path.join(ASSETS, jsFile), 'utf8');

const html = `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>深空当铺：可能是偷的 | Deep Space Pawnshop (REA Edition)</title>
    <style>
${css}
    </style>
  </head>
  <body>
    <div id="app"></div>
    <script type="module">
${js}
    </script>
  </body>
</html>
`;

const outPath = path.join(OUT_DIR, 'deep-space-pawnshop.html');
fs.writeFileSync(outPath, html, 'utf8');

const srcModels = path.join(ROOT, 'public/models');
const dstModels = path.join(OUT_DIR, 'models');
if (fs.existsSync(srcModels)) {
  fs.mkdirSync(dstModels, { recursive: true });
  for (const f of fs.readdirSync(srcModels)) {
    if (f.endsWith('.glb')) {
      fs.copyFileSync(path.join(srcModels, f), path.join(dstModels, f));
    }
  }
}

console.log(`Bundled standalone playable game -> ${outPath} (${(Buffer.byteLength(html) / 1024).toFixed(1)} KB + synced GLB models)`);
