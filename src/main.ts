import './style.css';
import { createGalaxy } from './app/galaxy';
import { fetchTagline } from './utils/tagline';

const canvas = document.querySelector<HTMLCanvasElement>('.webgl')!;
const motion = document.querySelector<HTMLButtonElement>('.motion')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const tagline = document.querySelector<HTMLParagraphElement>('.sub')!;
const hint = document.querySelector<HTMLDivElement>('.hint')!;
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
    [{ opacity: 0, transform: 'translateY(-.2em)' }],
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
const targetTilt = 1.22;
const restCamera = 1.88;
const introDuration = 2.4;
const introAngle = .42;
const introTilt = -.22;
let intro: { start: number | null; progress: number; rotational: boolean } | null =
  reduced.matches ? null : { start: null, progress: 0, rotational: true };
let angle = intro ? -introAngle : 0;
let tilt = intro ? targetTilt - introTilt : targetTilt;
let paused = reduced.matches;
let lastTime = 0;
const baseSpeed = .095;
const rampUp = 1.2;
const slowDown = 2.4;
let frame: number | null = null;
let spin: { start: number; initial: number } | null = null;
const friction = 1.8;
const maxFling = 9;
let fling: { angle: number; tilt: number } | null = null;

function advanceIntro(time: number) {
  if (!intro || !galaxy.ready()) {
    return intro ? { zoom: .78, camera: restCamera + .47 } : { zoom: 1, camera: restCamera };
  }
  if (intro.start == null) intro.start = time;
  const t = Math.min(1, (time - intro.start) / (introDuration * 1000));
  const eased = 1 - (1 - t) ** 3;
  const delta = eased - intro.progress;
  intro.progress = eased;
  if (intro.rotational && !drag) {
    angle += introAngle * delta;
    tilt += introTilt * delta;
  }
  if (t >= 1) intro = null;
  return { zoom: .78 + .22 * eased, camera: restCamera + .47 * (1 - eased) };
}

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

function coast(velocity: { angle: number; tilt: number }, elapsed: number) {
  const decay = Math.exp(-friction * elapsed);
  const travel = (1 - decay) / friction;
  angle += velocity.angle * travel;
  tilt += velocity.tilt * travel;
  velocity.angle *= decay;
  velocity.tilt *= decay;
  if (Math.hypot(velocity.angle, velocity.tilt) < .02) fling = null;
}

function render(time: number) {
  frame = null;
  const animatingIntro = Boolean(intro && galaxy.ready());
  // Cap idle ambient motion around 60 fps while keeping direct interactions at native refresh.
  if (!paused && !drag && !spin && !fling && !animatingIntro && time - lastTime < 14) {
    schedule();
    return;
  }
  const elapsed = Math.min((time - lastTime) / 1000, .066);
  lastTime = time;
  const { zoom, camera } = advanceIntro(time);
  // Hold the galaxy still under the pointer while it is being dragged.
  if (!drag) angle += elapsed * ((paused ? 0 : baseSpeed) + spinSpeed(time));
  if (fling) coast(fling, elapsed);
  galaxy.draw(angle, tilt, paused ? 0 : elapsed, zoom, camera);
  if (!paused || spin || fling || (intro && galaxy.ready())) schedule();
}

function schedule() {
  if (frame == null) frame = requestAnimationFrame(render);
}

function resize() {
  galaxy.resize();
  schedule();
}

const spinButton = document.querySelector<HTMLButtonElement>('.spin')!;
const spinIcon = spinButton.querySelector<SVGSVGElement>('svg')!;

function setPaused(value: boolean) {
  paused = value;
  spin = null;
  fling = null;
  if (paused) {
    if (intro) intro.rotational = false;
    spinIcon.getAnimations().forEach((animation) => animation.cancel());
  }
  motion.querySelector('span')!.textContent = paused ? 'Play rotation' : 'Pause rotation';
  motion.querySelector('path')!.setAttribute('d', paused ? 'M9 7l8 5-8 5z' : 'M9 8v8m6-8v8');
  schedule();
}

motion.addEventListener('click', () => setPaused(!paused));
reduced.addEventListener('change', () => {
  if (reduced.matches) intro = null;
  setPaused(reduced.matches);
});
spinButton.addEventListener('click', () => {
  refreshJoke();
  if (reduced.matches) angle += 1;
  else {
    const start = performance.now();
    spin = { start, initial: spinSpeed(start) };
    spinIcon.animate(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      { duration: 750, easing: 'cubic-bezier(.2, .8, .2, 1)' },
    );
  }
  schedule();
});

let drag: { x: number; y: number; angle: number; tilt: number; direction: number } | null = null;
// Recent positions, used to work out how fast the galaxy was moving on release.
let trail: { time: number; angle: number; tilt: number }[] = [];

function track(time: number) {
  trail = trail.filter((point) => time - point.time < 100);
  trail.push({ time, angle, tilt });
}

canvas.addEventListener('pointerdown', (event) => {
  if (!event.isPrimary) return;
  canvas.setPointerCapture(event.pointerId);
  // Make the near side follow the pointer, including when viewed from behind.
  const direction = Math.sin(tilt) < 0 ? 1 : -1;
  drag = { x: event.clientX, y: event.clientY, angle, tilt, direction };
  if (intro) intro.rotational = false;
  spin = null;
  fling = null;
  trail = [];
  track(event.timeStamp);
});
canvas.addEventListener('pointermove', (event) => {
  if (!drag || !canvas.hasPointerCapture(event.pointerId)) return;
  angle = drag.angle + drag.direction * (event.clientX - drag.x) * .009;
  tilt = drag.tilt - (event.clientY - drag.y) * .007;
  if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 30) hint.classList.add('done');
  track(event.timeStamp);
  schedule();
});
canvas.addEventListener('pointerup', (event) => {
  if (!drag || !canvas.hasPointerCapture(event.pointerId) || reduced.matches) return;
  track(event.timeStamp);
  const first = trail[0];
  const seconds = Math.max(.016, (event.timeStamp - first.time) / 1000);
  const velocity = { angle: (angle - first.angle) / seconds, tilt: (tilt - first.tilt) / seconds };
  const speed = Math.hypot(velocity.angle, velocity.tilt);
  if (speed < .1) return;
  const limit = Math.min(1, maxFling / speed);
  fling = { angle: velocity.angle * limit, tilt: velocity.tilt * limit };
  schedule();
});
canvas.addEventListener('lostpointercapture', () => {
  drag = null;
});

// Leave vertical swipes to the browser whenever the page needs to scroll.
function updateTouchAction() {
  const scrolls = document.documentElement.scrollHeight > innerHeight + 1;
  canvas.style.touchAction = scrolls ? 'pan-y' : '';
}
new ResizeObserver(updateTouchAction).observe(document.body);

window.addEventListener('resize', updateTouchAction);
window.addEventListener('resize', resize);
// Also catch size changes without a window resize, such as styles arriving late.
new ResizeObserver(resize).observe(canvas);
resize();
setPaused(paused);
