import { createRenderer } from './particles';

const STAR_COUNT = 50000;
const POSITION_SCALE = 160 * 152;

function createStars(positions: Float32Array) {
  const data = new Float32Array(positions.length / 3 * 7);
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 7) {
    const x = positions[i];
    const y = positions[i + 1];
    const z = positions[i + 2];
    const r = Math.hypot(x, y, z);
    const cool = Math.min(1, r * 1.45 + Math.random() * .4);
    const white = Math.random() ** 4;
    const dust = i % 21 === 0;
    // Thousands of stars overlap in the core, so dim and warm them to keep detail.
    const core = Math.max(0, 1 - r / .3) ** 2;
    const intensity = (dust ? .025 : .35 + Math.random() * .6)
      * Math.min(1, r * 3 + .16) * Math.max(0, Math.min(1, (1.2 - r) * 3)) * (1 - .22 * core);
    data[j] = x;
    data[j + 1] = y;
    data[j + 2] = z;
    data[j + 3] = dust ? 25 + Math.random() * 40 : 1.5 + Math.random() ** 5 * 4;
    data[j + 4] = intensity * (1 - .46 * cool ** 3 + .3 * white);
    data[j + 5] = intensity * (.38 + .18 * cool + .55 * white) * (1 - .1 * core);
    data[j + 6] = intensity * (.21 + .79 * cool + .35 * white) * (1 - .35 * core);
  }
  return data;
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
  const drifting: { x: number; y: number; depth: number; phase: number; frequency: number }[] = [];
  let lastSize = '';
  let skyWidth = 0;
  let skyHeight = 0;
  let skyTime = 0;
  let lastPaint = -1;
  let x: number, y: number, radius: number;
  let render: ReturnType<typeof createRenderer> | undefined;

  async function load() {
    let stars: Float32Array;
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
      render = createRenderer(canvas, stars);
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
    const ratio = Math.min(devicePixelRatio, 1.5, 2300 / Math.max(skyWidth, skyHeight));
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
    for (let i = 0; i < width * fullHeight / (ratio * ratio * 640); i++) {
      // Keep distant stars cached and animate only the brighter foreground layer.
      if (i % 10 === 0) {
        drifting.push({
          x: Math.random() * (skyWidth + 48) - 24,
          y: Math.random() * (skyHeight + 24) - 12,
          depth: .4 + Math.random() * .6,
          phase: Math.random() * Math.PI * 2,
          frequency: .7 + Math.random() * 1.1,
        });
        continue;
      }
      const size = (.5 + Math.random() ** 8 * 1.6) * ratio;
      stars.globalAlpha = .15 + Math.random() * .65;
      stars.fillStyle = i % 3 ? '#eeeaff' : '#b5aeff';
      stars.fillRect(Math.random() * width - x, Math.random() * fullHeight - y, size, size);
    }
  }

  function drawSky(elapsed: number) {
    skyTime += elapsed;
    if (skyTime - lastPaint < 1 / 15) return;
    lastPaint = skyTime;
    lights.clearRect(0, 0, skyWidth + 1, skyHeight + 1);
    lights.fillStyle = '#eeeaff';
    for (const star of drifting) {
      const { depth, phase, frequency } = star;
      const drift = skyTime * .09 + depth;
      const size = .6 + depth * 1.25;
      lights.globalAlpha = .46 + .29 * Math.sin(skyTime * frequency + phase);
      lights.fillRect(
        star.x + 24 * depth * Math.sin(drift),
        star.y + 12 * depth * Math.cos(drift),
        size, size,
      );
    }
  }

  function ready() {
    return Boolean(render);
  }

  function draw(angle: number, tilt: number, elapsed: number, zoom = 1, camera = 1.88) {
    if (!lastSize) return;
    drawSky(elapsed);
    if (!render) return;
    render(angle, tilt, x, y, radius * zoom, camera);
    canvas.classList.add('ready');
  }

  return { resize, draw, ready };
}
