import { createRenderer } from './particles';

const STAR_COUNT = 50000;
const MICRO_PER_STAR = 2;
const NEBULA_STRIDE = 22;
const FLOATS_PER_POINT = 8;
const POSITION_SCALE = 160 * 152;

function gauss() {
  return (Math.random() + Math.random() + Math.random() - 1.5) * .9;
}

function createStars(positions: Float32Array) {
  const sourceCount = positions.length / 3;
  const nebulaCount = Math.ceil(sourceCount / NEBULA_STRIDE);
  const totalCount = sourceCount * (1 + MICRO_PER_STAR) + nebulaCount;
  const data = new Float32Array(totalCount * FLOATS_PER_POINT);
  let cursor = 0;

  function write(
    x: number, y: number, z: number, size: number,
    r: number, g: number, b: number, meta: number,
  ) {
    data[cursor++] = x;
    data[cursor++] = y;
    data[cursor++] = z;
    data[cursor++] = size;
    data[cursor++] = r;
    data[cursor++] = g;
    data[cursor++] = b;
    data[cursor++] = meta;
  }

  function palette(r: number, intensity: number, whiteBoost = 0) {
    const cool = Math.min(1, r * 1.48 + Math.random() * .38);
    const white = Math.min(1, Math.random() ** 4 + whiteBoost);
    const core = Math.max(0, 1 - r / .32) ** 2;
    const envelope = Math.min(1, r * 3.1 + .16)
      * Math.max(0, Math.min(1, (1.22 - r) * 3))
      * (1 - .26 * core);
    const power = intensity * envelope;
    return [
      power * (1 - .48 * cool ** 3 + .32 * white),
      power * (.38 + .2 * cool + .54 * white) * (1 - .1 * core),
      power * (.21 + .82 * cool + .36 * white) * (1 - .34 * core),
    ] as const;
  }

  // Primary catalog stars first so the Canvas 2D fallback can iterate just this slice.
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const r = Math.hypot(x, y, z);
    const hero = Math.random() < .024 && r > .08;
    const brightness = hero ? .85 + Math.random() * .45 : .28 + Math.random() ** 1.3 * .62;
    const size = hero ? 5.8 + Math.random() * 4.2 : 1.6 + Math.random() ** 4 * 3.1;
    const [cr, cg, cb] = palette(r, brightness, hero ? .35 : 0);
    write(x, y, z, size, cr, cg, cb, (hero ? 1 : 0) + Math.random() * .999);
  }

  // Procedurally densify along local orbital arcs to resolve fine dusty spiral arms.
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const rxy = Math.hypot(x, y);
    const inv = rxy > 1e-4 ? 1 / rxy : 0;
    const tx = -y * inv;
    const ty = x * inv;
    const rx = x * inv;
    const ry = y * inv;
    const r = Math.hypot(rxy, z);
    const armScale = .35 + Math.min(1, r);

    for (let k = 0; k < MICRO_PER_STAR; k++) {
      const tangent = gauss() * .017 * armScale;
      const radial = gauss() * .0065 * armScale;
      const vertical = gauss() * .0038 * armScale;
      const mx = x + tx * tangent + rx * radial;
      const my = y + ty * tangent + ry * radial;
      const mz = z + vertical;
      const mr = Math.hypot(mx, my, mz);
      const brightness = .12 + Math.random() ** 2 * .32;
      const size = 1.15 + Math.random() ** 2.5 * 1.45;
      const [cr, cg, cb] = palette(mr, brightness);
      write(mx, my, mz, size, cr, cg, cb, Math.random() * .999);
    }
  }

  // Sparse volumetric nebula clouds to give depth without muddying stars.
  for (let i = 0; i < sourceCount; i += NEBULA_STRIDE) {
    const offset = i * 3;
    const x = positions[offset];
    const y = positions[offset + 1];
    const z = positions[offset + 2];
    const r = Math.hypot(x, y, z);
    const size = 26 + Math.random() * 44;
    const [cr, cg, cb] = palette(r, .036 + Math.random() * .02);
    write(x, y, z, size, cr, cg, cb, -1);
  }

  return { data, primaryCount: sourceCount };
}

function glow(ctx: CanvasRenderingContext2D, radius: number, color: string) {
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, 'transparent');
  ctx.fillStyle = gradient;
  ctx.fillRect(-radius, -radius, 2 * radius, 2 * radius);
}

export function createGalaxy(canvas: HTMLCanvasElement, invalidate: () => void) {
  const sky = document.createElement('canvas');
  sky.className = 'sky';
  const shimmer = document.createElement('canvas');
  shimmer.className = 'sky';
  canvas.before(sky, shimmer);
  const lights = shimmer.getContext('2d')!;
  const drifting: {
    x: number; y: number; depth: number; phase: number; frequency: number; color: string;
  }[] = [];
  let lastSize = '';
  let skyWidth = 0;
  let skyHeight = 0;
  let pixelRatio = 1;
  let skyTime = 0;
  let lastPaint = -1;
  let revealed = false;
  let x: number, y: number, radius: number;
  let render: ReturnType<typeof createRenderer> | undefined;

  async function load() {
    let stars: ReturnType<typeof createStars>;
    try {
      const response = await fetch('/models/space/stars.bin');
      const buffer = await response.arrayBuffer();
      if (!response.ok || buffer.byteLength !== STAR_COUNT * 6) throw new Error('Invalid galaxy data');
      const view = new DataView(buffer);
      const positions = new Float32Array(STAR_COUNT * 3);
      for (let i = 0; i < positions.length; i++) {
        positions[i] = view.getInt16(i * 2, true) / POSITION_SCALE;
      }
      stars = createStars(positions);
    } catch {
      // Retain a rotating star cloud if the model request fails.
      const positions = new Float32Array(STAR_COUNT * 3);
      for (let i = 0; i < positions.length; i += 3) {
        const r = Math.random();
        const angle = i % 2 * Math.PI + r * 4.37 + Math.random();
        positions[i] = r * Math.cos(angle);
        positions[i + 1] = r * Math.sin(angle);
        positions[i + 2] = (Math.random() - .5) * .126;
      }
      stars = createStars(positions);
    }
    function initialize() {
      render = createRenderer(canvas, stars.data, stars.primaryCount);
      invalidate();
    }
    canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
    canvas.addEventListener('webglcontextrestored', initialize);
    initialize();
  }
  load();

  function resize() {
    // Safari can run this before the stylesheet applies, when sizes are meaningless.
    if (getComputedStyle(canvas).position !== 'fixed') return;
    // Use the CSS sizes, which stay fixed while mobile browser toolbars collapse.
    const size = [sky.clientWidth, sky.clientHeight, canvas.clientHeight, devicePixelRatio].join();
    if (size === lastSize) return;
    lastSize = size;
    skyWidth = sky.clientWidth;
    skyHeight = sky.clientHeight;
    const ratio = Math.min(devicePixelRatio, 2, 4096 / Math.max(skyWidth, skyHeight));
    pixelRatio = ratio;
    const width = sky.width = canvas.width = Math.round(skyWidth * ratio);
    const height = canvas.height = Math.round(canvas.clientHeight * ratio);
    const fullHeight = sky.height = Math.round(skyHeight * ratio);
    const portrait = width <= height;
    x = width * (portrait ? .5 : .705);
    y = height * (portrait ? .29 : .485);
    radius = portrait ? Math.min(width * .84, height * .43) : Math.min(width * .52, height * .96);
    shimmer.width = width;
    shimmer.height = fullHeight;
    lights.scale(ratio, ratio);
    drifting.length = 0;
    lastPaint = -1;
    const stars = sky.getContext('2d')!;
    stars.fillStyle = '#08080e';
    stars.fillRect(0, 0, width, fullHeight);
    stars.translate(x, y);
    stars.globalCompositeOperation = 'lighter';
    glow(stars, radius, '#21153b');
    glow(stars, radius * .27, '#e348304c');
    const starTints = ['#eeeaff', '#b5aeff', '#fff4ea', '#ffd8c7'];
    for (let i = 0; i < width * fullHeight / (ratio * ratio * 620); i++) {
      // Keep distant stars cached and animate only the brighter foreground layer.
      if (i % 10 === 0) {
        drifting.push({
          x: Math.random() * (skyWidth + 48) - 24,
          y: Math.random() * (skyHeight + 24) - 12,
          depth: .4 + Math.random() * .6,
          phase: Math.random() * Math.PI * 2,
          frequency: .7 + Math.random() * 1.1,
          color: starTints[i % starTints.length],
        });
        continue;
      }
      const radiusPx = (.32 + Math.random() ** 7 * 1.15) * ratio;
      const sx = Math.random() * width - x;
      const sy = Math.random() * fullHeight - y;
      stars.globalAlpha = .16 + Math.random() * .66;
      stars.fillStyle = starTints[i % starTints.length];
      stars.beginPath();
      stars.arc(sx, sy, radiusPx, 0, Math.PI * 2);
      stars.fill();
    }
  }

  function drawSky(elapsed: number) {
    skyTime += elapsed;
    if (lastPaint >= 0 && elapsed === 0) return;
    lastPaint = skyTime;
    lights.clearRect(0, 0, skyWidth + 1, skyHeight + 1);
    for (const star of drifting) {
      const { depth, phase, frequency, color } = star;
      const drift = skyTime * .09 + depth;
      const radiusPx = .38 + depth * .72;
      lights.fillStyle = color;
      lights.globalAlpha = .42 + .32 * Math.sin(skyTime * frequency + phase);
      lights.beginPath();
      lights.arc(
        star.x + 24 * depth * Math.sin(drift),
        star.y + 12 * depth * Math.cos(drift),
        radiusPx, 0, Math.PI * 2,
      );
      lights.fill();
    }
  }

  function ready() {
    return Boolean(render);
  }

  function draw(angle: number, tilt: number, elapsed: number, zoom = 1, camera = 1.88) {
    if (!lastSize) return;
    drawSky(elapsed);
    if (!render) return;
    render(angle, tilt, x, y, radius * zoom, camera, pixelRatio, skyTime);
    if (!revealed) {
      revealed = true;
      requestAnimationFrame(() => canvas.classList.add('ready'));
    }
  }

  return { resize, draw, ready };
}
