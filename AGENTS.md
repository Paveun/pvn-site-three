# Repository Guidelines

## Project Structure & Module Organization
- `index.html` defines the layout, loads `src/main.ts`, and anchors the `.webgl` canvas.
- `src/main.ts` orchestrates the WebGL scene and animation loop; break new features into helper modules imported here.
- `src/style.css` holds global styles; keep selector blocks grouped and reuse existing class names.
- Runtime assets live in `public/`. The packed star positions and license live in `public/models/space/`.
- Source files that should not be deployed live in `assets/`, including the original GLTF in `assets/models/space/`.
- Extend the shared dev shell via `flake.nix` by adding tools to `buildInputs`.

## Build, Test, and Development Commands
- Use `bun install --frozen-lockfile` for a clean checkout. Run `bun install` after dependency changes and commit the updated `bun.lock`.
- `bun run dev` launches Vite with hot reload at http://localhost:5173.
- `bun run build` runs `bun run typecheck` and builds `dist/`. Treat warnings as blockers.
- `bun run preview` serves the built output for a release-ready smoke test.
- `nix develop` opens the curated shell with Bun, Node.js, TypeScript tooling, and `npm-check-updates`.

## Coding Style & Naming Conventions
- Stick to 2-space indentation and semicolon-terminated ES modules, matching `src/main.ts`.
- Prefer `const` for stable bindings; keep variable names camelCase, CSS classes kebab-case, filenames lowercase.
- Use the existing animation loop or Web Animations API and isolate side effects inside small helper functions.
- Mirror folder names in `public/models/` when adding assets so imports stay predictable.

## Testing Guidelines
- Until automated tests exist, always run `bun run build` then `bun run preview` to confirm the scene renders without console errors.
- Capture notable console warnings or performance regressions in PR notes; attach quick GIFs for visual changes.
- When introducing tests (Vitest, Playwright, etc.), store them in `tests/` and name files `<feature>.test.ts`.

## Commit & Pull Request Guidelines
- Use short imperative commit subjects, mirroring existing examples like `add ncu` or `update flake.lock`.
- Group related edits per commit; squash dependency bumps or fixups before merging.
- PRs should cover change summary, linked issues, build/test output, and UI evidence when visuals shift.
- Flag asset or environment changes explicitly so reviewers can refresh local data.

## Asset & Configuration Notes
- Preserve third-party attributions as in the `index.html` comment and the visible footer credit; keep `license.txt` beside both the source model and the packed stars.
- Run `bun run pack:galaxy` after updating the source model and commit the regenerated `public/models/space/stars.bin`.
- Update branding assets such as `public/orbit.svg` alongside copy or design tweaks to prevent drift.
