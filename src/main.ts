import './style.css';
import { createGalaxy } from './app/galaxy';
import { fetchTagline } from './utils/tagline';

const canvas = document.querySelector<HTMLCanvasElement>('.webgl')!;
const motion = document.querySelector<HTMLButtonElement>('.motion')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const tagline = document.querySelector<HTMLParagraphElement>('.sub')!;
let request: AbortController | undefined;

async function refreshJoke() {
  request?.abort();
  request = new AbortController();
  const { signal } = request;
  const text = await fetchTagline(signal);
  if (signal.aborted || !text) return;
  if (reduced.matches) {
    tagline.textContent = text;
    return;
  }

  const exit = tagline.animate(
    [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-.2em)' }],
    { duration: 150, easing: 'ease-in' },
  );
  await exit.finished;
  if (signal.aborted || !text) return;

  const words = text.trim().split(/\s+/);
  const stagger = Math.min(35, 300 / words.length);
  const line = document.createDocumentFragment();
  words.forEach((word, index) => {
    const span = document.createElement('span');
    span.textContent = word;
    span.style.setProperty('--delay', `${index * stagger}ms`);
    if (index) line.append(' ');
    line.append(span);
  });
  tagline.replaceChildren(line);
}

refreshJoke();
const galaxy = createGalaxy(canvas, schedule);
let angle = 0;
let tilt = 1.22;
let paused = reduced.matches;
let lastTime = 0;
const baseSpeed = .095;
const rampUp = 1.2;
const slowDown = 2.4;
let frame: number | null = null;
let spin: { start: number; initial: number } | null = null;

function spinSpeed(time: number) {
  if (!spin) return 0;
  const seconds = Math.max(0, (time - spin.start) / 1000);
  if (seconds >= rampUp + slowDown) {
    spin = null;
    return 0;
  }

  const rising = seconds < rampUp;
  const t = rising ? seconds / rampUp : 1 - (seconds - rampUp) / slowDown;
  const eased = t * t * (3 - 2 * t);
  const initial = rising ? spin.initial : 0;
  return initial + (baseSpeed * 5 - initial) * eased;
}

function render(time: number) {
  frame = null;
  // Limit ambient motion to 30 fps, keeping direct interactions responsive.
  if (!paused && !drag && !spin && time - lastTime < 32) {
    schedule();
    return;
  }
  const elapsed = Math.min((time - lastTime) / 1000, .066);
  lastTime = time;
  angle += elapsed * ((paused ? 0 : baseSpeed) + spinSpeed(time));
  galaxy.draw(angle, tilt, paused ? 0 : elapsed);
  if (!paused || spin) schedule();
}

function schedule() {
  if (frame == null) frame = requestAnimationFrame(render);
}

function resize() {
  galaxy.resize();
  schedule();
}

function setPaused(value: boolean) {
  paused = value;
  spin = null;
  motion.querySelector('span')!.textContent = paused ? 'Play rotation' : 'Pause rotation';
  motion.querySelector('path')!.setAttribute('d', paused ? 'M9 7l8 5-8 5z' : 'M9 8v8m6-8v8');
  schedule();
}

motion.addEventListener('click', () => setPaused(!paused));
reduced.addEventListener('change', () => setPaused(reduced.matches));
document.querySelector<HTMLButtonElement>('.spin')!.addEventListener('click', () => {
  refreshJoke();
  if (reduced.matches) angle += 1;
  else {
    const start = performance.now();
    spin = { start, initial: spinSpeed(start) };
  }
  schedule();
});

let drag: { x: number; y: number; angle: number; tilt: number; direction: number } | null = null;
canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  // Make the near side follow the pointer, including when viewed from behind.
  const direction = Math.sin(tilt) < 0 ? 1 : -1;
  drag = { x: event.clientX, y: event.clientY, angle, tilt, direction };
});
canvas.addEventListener('pointermove', (event) => {
  if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
  angle = drag.angle + drag.direction * (event.clientX - drag.x) * .009;
  tilt = drag.tilt - (event.clientY - drag.y) * .007;
  schedule();
});
canvas.addEventListener('lostpointercapture', () => {
  drag = null;
});

window.addEventListener('resize', resize);
resize();
setPaused(paused);
