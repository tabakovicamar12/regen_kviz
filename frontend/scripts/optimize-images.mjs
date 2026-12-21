// Builds the shipped illustrations from the full-size masters.
//   masters: ../assets/illustrations/*.png  (2336×1752, transparent, generation prompt embedded)
//   output:  assets/illustrations/*.webp    (1060 px wide = 353 pt × 3 on the densest phones)
// Run: npm run images
import { readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.resolve(root, '../../assets/illustrations');
const OUT = path.resolve(root, '../assets/illustrations');
const WIDTH = 1060;

let before = 0;
let after = 0;
for (const file of (await readdir(SRC)).filter((f) => f.endsWith('.png')).sort()) {
  const src = path.join(SRC, file);
  const dst = path.join(OUT, file.replace(/\.png$/, '.webp'));
  await sharp(src)
    .resize({ width: WIDTH })
    .webp({ quality: 82, alphaQuality: 90, effort: 6, smartSubsample: true })
    .withMetadata() // keeps the embedded generation prompt (provenance)
    .toFile(dst);
  before += (await stat(src)).size;
  after += (await stat(dst)).size;
  await rm(path.join(OUT, file), { force: true }); // remove an old PNG copy, if any
}
const mb = (n) => (n / 1048576).toFixed(1) + ' MB';
console.log(`masters ${mb(before)} → shipped ${mb(after)}`);
