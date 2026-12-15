// Quantize the original CC BY 4.0 point cloud by Loïc Norgeot.
// See public/models/space/license.txt for attribution and source.
import { readFileSync, writeFileSync } from 'node:fs';

const folder = 'public/models/space/';
const { accessors, buffers } = JSON.parse(readFileSync(folder + 'scene.gltf'));
const source = readFileSync(folder + buffers[0].uri);
const points = Buffer.alloc(accessors[0].count * 3);
const center = [113.3, 110.3, 112.3];
for (let i = 0; i < points.length; i++) {
  const value = source.readFloatLE(i * 4) - center[i % 3];
  points[i] = Math.max(0, Math.min(255, Math.round(128 + value / 1.6)));
}
writeFileSync(folder + 'stars.bin', points);
