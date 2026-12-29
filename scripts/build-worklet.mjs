#!/usr/bin/env node
/**
 * Build script for AudioWorklet processor
 * Compiles TypeScript worklet processor to plain JS for AudioWorklet loading
 */

import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { resolve } from 'path';

async function buildWorklet() {
  const outDir = resolve('public/models/b787-9/audio/scripts');
  const outFile = resolve('public/models/b787-9/audio/scripts/engine-processor.js');
  mkdirSync(outDir, { recursive: true });

  console.log(`Building AudioWorklet processor -> ${outFile}`);

  // Write directly to file with tree-shaking disabled
  await build({
    entryPoints: ['src/audio/worklet/engine-processor.ts'],
    outfile: outFile,
    target: 'es2022',
    format: 'esm',
    platform: 'browser',
    bundle: true,
    minify: false,
    sourcemap: false,
    write: true,
    treeShaking: false,
  });

  // Read the output and fix registerProcessor (remove @__PURE__ annotation if present)
  let outputCode = readFileSync(outFile, 'utf8');

  // Ensure registerProcessor is at global scope
  // Fix any wrapped registerProcessor calls
  let fixedCode = outputCode
    .replace(
      /\/\* @__PURE__ \*\/\s*registerProcessor\s*\(\s*["']b787-9-genx-engine["']\s*,\s*B787EngineProcessor\s*\)/g,
      'registerProcessor("b787-9-genx-engine", B787EngineProcessor)'
    )
    .replace(
      /\(\s*registerProcessor\s*\(\s*["']b787-9-genx-engine["']\s*,\s*B787EngineProcessor\s*\)\s*\)/g,
      'registerProcessor("b787-9-genx-engine", B787EngineProcessor)'
    )
    .replace(
      /registerProcessor\s*\(\s*["']b787-9-genx-engine["']\s*,\s*B787EngineProcessor\s*\)/g,
      'registerProcessor("b787-9-genx-engine", B787EngineProcessor)'
    );

  writeFileSync(outFile, fixedCode);
  console.log(`✓ Built engine-processor.js (${fixedCode.length} bytes)`);
}

buildWorklet().catch((err) => {
  console.error('Build failed:', err);
  process.exit(1);
});