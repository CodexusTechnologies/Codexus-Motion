// Copies the on-device AI runtimes from node_modules into public/ai so every build ships them.
import { cpSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = join(root, 'node_modules', '@mediapipe', 'selfie_segmentation');
const dst = join(root, 'public', 'ai', 'selfie');
if (!existsSync(src)) {
  console.log('copy-ai-assets: @mediapipe/selfie_segmentation not installed, skipping');
  process.exit(0);
}
mkdirSync(dst, { recursive: true });
for (const f of [
  'selfie_segmentation.js',
  'selfie_segmentation.binarypb',
  'selfie_segmentation.tflite',
  'selfie_segmentation_landscape.tflite',
  'selfie_segmentation_solution_simd_wasm_bin.js',
  'selfie_segmentation_solution_simd_wasm_bin.wasm',
  'selfie_segmentation_solution_simd_wasm_bin.data',
  'selfie_segmentation_solution_wasm_bin.js',
  'selfie_segmentation_solution_wasm_bin.wasm',
])
  cpSync(join(src, f), join(dst, f));
console.log('copy-ai-assets: background removal model ready in public/ai/selfie');
