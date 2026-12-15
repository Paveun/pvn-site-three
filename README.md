# pvn-site-three

Minimal landing page powered by Vite, WebGL, and self-hosted DM Sans. Use this README for quick setup, verification, and deployment context when returning to the project after a break.

## Prerequisites
- Node.js 22.12+ (provided automatically via `nix develop` if you use the flake).
- npm (bundled with Node). Run `npm install` once per machine or when dependencies change.

## Local Development
```bash
npm install
npm run dev
```
This starts the Vite dev server at http://localhost:5173 with hot module reload. Keep the terminal open while you iterate on `main.js`, `style.css`, or assets under `public/`.

## Build & Preview
```bash
npm run build
npm run preview
```
`npm run build` outputs the optimized bundle to `dist/`. `npm run preview` serves the built files locally—use this workflow before merging to ensure there are no console errors or missing assets.

## Optional: Nix Shell
```bash
nix develop
```
Drops you into the shared dev shell defined in `flake.nix`, preloading Node.js, TypeScript tooling, and `npm-check-updates` so all contributors share the same toolchain.

## Testing Notes
Check rotation, pause, drag, spin, and social links on desktop and mobile. With reduced motion enabled, the galaxy starts paused and spin changes its orientation immediately.

## Rendering and taglines
`src/app/galaxy.js` loads a 150 KB point cloud derived from Loïc Norgeot’s [Need some space?](https://sketchfab.com/3d-models/need-some-space-d6521362b37b48e3a82bce4911409303) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Run `node scripts/pack-galaxy.js` to regenerate `public/models/space/stars.bin` from the original model. The renderer adds new colors and perspective in a single WebGL draw call, with a Canvas 2D projection fallback. Drag horizontally to spin or vertically to tilt through the galactic plane.

The page requests a joke from https://icanhazdadjoke.com/ on load and on each spin. A new request cancels the previous one. On failure or timeout, `src/utils/tagline.js` picks from its bundled list.

## Deployment
The main branch is wired to Cloudflare Pages for automatic deployments. Merges to `main` trigger a new build; check Cloudflare’s dashboard for progress and purge the cache if assets change.
