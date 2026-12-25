#!/usr/bin/env node
/**
 * Build all Sculta-Pipe 3D game props under assets/3d/sculta/*.sculta
 * into watertight GLB meshes + 4-view studio PNG renders + SVG blueprints.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'assets/3d/sculta');
const GLB_DIR = path.join(ROOT, 'assets/3d/glb');
const PREVIEW_DIR = path.join(ROOT, 'assets/3d/previews');
const BLUEPRINT_DIR = path.join(ROOT, 'assets/3d/blueprints');

fs.mkdirSync(GLB_DIR, { recursive: true });
fs.mkdirSync(PREVIEW_DIR, { recursive: true });
fs.mkdirSync(BLUEPRINT_DIR, { recursive: true });

const files = fs.readdirSync(SRC_DIR).filter(f => f.endsWith('.sculta')).sort();
if (files.length === 0) {
  console.error('No .sculta files found in assets/3d/sculta/');
  process.exit(1);
}

console.log(`\n=== Building ${files.length} Deep Space Pawnshop 3D Props with Sculta ===\n`);

const results = [];
for (const file of files) {
  const base = path.basename(file, '.sculta');
  const srcPath = path.join(SRC_DIR, file);
  const glbPath = path.join(GLB_DIR, `${base}.glb`);
  const pngPath = path.join(PREVIEW_DIR, `${base}_quad.png`);
  const svgPath = path.join(BLUEPRINT_DIR, `${base}.svg`);

  const t0 = performance.now();
  const proc = spawnSync(
    'npx',
    [
      '-y',
      'sculta-3d',
      'eval',
      '--strict',
      '--scene',
      '--critique',
      '--out',
      glbPath,
      '--render',
      pngPath,
      '--view',
      'quad',
      '--size',
      '1024',
      '--draw',
      svgPath,
      srcPath,
    ],
    { encoding: 'utf8', cwd: ROOT }
  );
  const elapsedMs = Math.round(performance.now() - t0);

  if (proc.status !== 0) {
    console.error(`[FAIL] ${file} (exit ${proc.status}):\n${proc.stderr || proc.stdout}`);
    process.exit(1);
  }

  const glbKb = (fs.statSync(glbPath).size / 1024).toFixed(1);
  const pngKb = (fs.statSync(pngPath).size / 1024).toFixed(1);
  console.log(`[OK] ${base} -> ${glbKb} KB .glb | ${pngKb} KB quad .png | total CLI+WASM ${elapsedMs} ms`);
  if (proc.stdout.trim()) console.log(proc.stdout.trim());
  if (proc.stderr.trim()) console.log(proc.stderr.trim());
  console.log('');
  results.push({ base, glbKb, pngKb, elapsedMs });
}

console.log(`ALL ${results.length}/${files.length} SCULTA 3D ASSETS BUILT & VERIFIED WATERTIGHT.\n`);
