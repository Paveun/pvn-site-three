// Quantize the original CC BY 4.0 point cloud by Loïc Norgeot.
// See assets/models/space/license.txt for attribution and source.
const folder = 'assets/models/space/';
const { accessors, buffers }: {
  accessors: { count: number }[];
  buffers: { uri: string }[];
} = await Bun.file(folder + 'scene.gltf').json();
const source = new DataView(await Bun.file(folder + buffers[0].uri).arrayBuffer());
const points = new Uint8Array(accessors[0].count * 6);
const output = new DataView(points.buffer);
const center = [113.3, 110.3, 112.3];
for (let i = 0; i < accessors[0].count * 3; i++) {
  const value = source.getFloat32(i * 4, true) - center[i % 3];
  const quantized = Math.max(-32768, Math.min(32767, Math.round(value * 160)));
  output.setInt16(i * 2, quantized, true);
}
await Bun.write('public/models/space/stars.bin', points);
