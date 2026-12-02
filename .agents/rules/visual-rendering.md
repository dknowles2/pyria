---
trigger: glob
globs: "**/web/js/*.js, **/web/css/*.css, **/content/maps/*.json, **/assets/tilesets/**"
description: Visual rendering, era scoping, map authoring, and screenshot verification rules for Pyria
---

# Pyria Visual Rendering & Map Authoring Rules

Follow these rules whenever editing era renderers (`web/js/world.js`, `web/js/render8bit.js`, `web/js/renderer3d.js`, `web/js/n64Renderer.js`, `web/js/n64Characters.js`, `web/js/n64Portrait.js`, `web/js/n64Textures.js`, `web/js/sprites.js`), UI styles (`web/css/style.css`), realm maps (`content/maps/*.json`), or tilesets (`assets/tilesets/`).

## 1. Tileset Cache-Busting
- Whenever rebuilding any tileset PNG (`assets/tilesets/8bit/` or `assets/tilesets/16bit/`), **always bump its cache-busting query version** in `web/js/sprites.js` so returning browsers and CDN caches do not serve stale tiles.

## 2. Era CSS Scoping & Live Cross-Era Switching
- Keep every era-specific style rule strictly scoped under its era class (`era-8bit`, `era-16bit`, `era-32bit`, `era-64bit`) managed by `syncEraBodyClass()` in `web/js/world.js`.
- After visual or CSS edits, test live switching between eras (e.g. `8bit -> 16bit -> 32bit -> 64bit -> 8bit`) to confirm zero stale era classes or style bleed on the HUD, toasts, portraits, or modals.

## 3. HUD & Toast Layout Invariants (`1280×800`)
- The top HUD bar must stay on a **single row** at `1280×800` across every era, including the longest realm names (e.g. `Star-Mesh Observatory`, `Clockwork Testing Lab`, `Blockstone Highlands`).
- `.toast-container` must stack cleanly **below** the top-left Wayfinder pill (never overlapping it).

## 4. Verify All Dynamic Tile States & Orientations
Do not stop after inspecting only spawn camps in their initial state:
- **Bridges (`bridge_broken`, `bridge_wood`)**: Visually verify **both** broken and repaired states, **both** N–S and E–W orientations, and multi-tile spans (shore stubs should only render on tiles bordering land, interior rails should be suppressed on multi-tile spans, and pilings/underlays must sort cleanly against adjacent water/lava/starfield tiles).
- **Gates (`mossy_gate_closed`, `mossy_gate_open`)**: Visually verify **both** closed and opened states, including multi-tile gates and stepped elevation edges.
- **Elevation & wall seams**: Where walls (`stone_wall`, `ice_wall`, `obsidian_wall`) step in elevation, occlusion checks (`sameS`/`sameE`) must verify neighbor elevation (`neighborElev >= elev - 0.05`) so stepped faces do not leave hollow cutaway gaps.

## 5. Check Sibling / Template-Cloned Realms for Map Defects
- Several realms within an era share base map templates. Whenever fixing a map-data defect in one realm (such as an exit portal overlapping a Vault Dragon shrine, cloned `regions[]` names, or scattered 1×1 ground-tile confetti), **inspect all sibling maps in that era** for the same inherited issue.
- Never alter `layers.collision` or entity reachability during visual map cleanups without verifying all trials and paths still pass `npm run test:content`.

## 6. 3D / WebGL Geometry & Procedural Texture Hygiene
- **Mirrored geometry winding**: When mirroring procedural 3D meshes across an axis (e.g. `side * x` for left/right wings or limbs), reverse triangle winding on the mirrored side (or emit explicit front/back faces) so `gl_FrontFacing` normals remain outward and lighting stays symmetric.
- **Procedural starfields & scatter**: Use uncorrelated deterministic hashes (not linear index multiples) for star/particle placement so repeating diagonal or vertical streak artifacts do not appear.

## 7. Full Post-Merge Visual Re-Review & Preview Artifacts
- Before shipping visual changes, visually inspect **untouched realms** in addition to modified scenes at `1280×800` with zero console, WebGL, page, or network errors.
- Follow `.agents/rules/docs-and-screenshots.md` to refresh `assets/screenshots/` and `site/assets/` after major visual updates.
- When generating standalone HTML visual review pages (`index.html`), embed images inline as base64 data URIs rather than relative paths so they render reliably in IDE preview panes and `file://` views.
