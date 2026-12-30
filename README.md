# pvn-site-three

Minimal landing page built with Bun, TypeScript, Vite, WebGL, and self-hosted DM Sans. Use this README for quick setup, verification, and deployment context when returning to the project after a break.

## Prerequisites
Install Bun 1.4.5 or use the optional Nix shell. The project declares the Bun version in `package.json` and dependencies in `bun.lock`.

## Local Development
```bash
bun install --frozen-lockfile
bun run dev
```
This starts the Vite dev server at http://localhost:5173 with hot module reload. Keep the terminal open while you iterate on `src/main.ts`, `src/style.css`, or assets under `public/`.

## Build & Preview
```bash
bun run build
bun run preview
```
`bun run build` runs strict TypeScript checks for the browser and Bun scripts before writing the optimized bundle to `dist/`. `bun run preview` serves the built files locally—use this workflow before merging to ensure there are no console errors or missing assets.

Run `bun run typecheck` for checks alone and `bun audit` to check dependencies.

## Optional: Nix Shell
```bash
nix develop
```
Drops you into the shared dev shell defined in `flake.nix`, preloading Bun, Node.js, TypeScript tooling, and `npm-check-updates` so all contributors share the same toolchain.

## Testing Notes
- On desktop and mobile, check rotation, drag, tilt, spin, and both profile links.
- Hold the galaxy mid-drag: it should stay put. Flick it: it should coast to a stop, except with reduced motion enabled.
- On a landscape phone, everything should fit. Where the page is taller than the screen, vertical swipes on the galaxy should scroll it.
- Pause and resume the scene. The galaxy and background stars should stop and restart together.
- Spin several times. The heading should stay anchored as jokes of different lengths appear.
- With reduced motion enabled, the scene starts paused. Spin changes the viewing angle immediately and the new joke appears without animation.

## Rendering and taglines
`src/app/galaxy.ts` loads a 16-bit quantized point cloud derived from Loïc Norgeot’s [Need some space?](https://sketchfab.com/3d-models/need-some-space-d6521362b37b48e3a82bce4911409303) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Run `bun run pack:galaxy` to regenerate `public/models/space/stars.bin` from the original model in `assets/models/space/`. The renderer adds new colors and perspective in a single WebGL draw call, with a Canvas 2D projection fallback. Drag horizontally to spin or vertically to tilt through the galactic plane.

The page requests a joke from https://icanhazdadjoke.com/ on load and on each spin. A new request cancels the previous one. On failure or timeout, `src/utils/tagline.ts` picks from its bundled list.

## Deployment
Cloudflare Pages deploys the `main` branch. Use these settings for production and preview builds.

| Setting | Value |
| --- | --- |
| Bun version | `1.4.5` |
| Dependency installation | `bun install --frozen-lockfile` |
| Build command | `bun run build` |
| Output directory | `dist` |

Before merging the migration, check the preview build log for the Bun version and confirm the deployed page loads `/models/space/stars.bin`.
