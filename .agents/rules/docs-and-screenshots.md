---
trigger: glob
globs: "**/web/**, **/content/**, **/worker/**, **/assets/**, **/site/**, **/README.md, **/wrangler*.jsonc"
description: Keep README.md, the pyria.dev static website (site/), and gameplay/console screenshots in sync with visual, curriculum, and feature changes
---

# Keeping README.md, `site/`, and Screenshots Up to Date

Whenever a change alters Pyria's visuals, curriculum, gameplay features, Parent/Builder Console, auth/privacy behavior, or repository/test layout, update `README.md`, `site/`, and screenshots **in the same PR** so `https://pyria.dev` and the repository README never drift behind the live game.

## 1. Visual & UI Changes → Refresh Screenshots

Recapture and commit updated screenshots whenever you change any era's renderer, tilesets, sprites, 3D avatars, HUD, minimap, overworld layout, or `/builder` / `/console` UI.

**Moving, adding, or relabelling the markers on a captured realm's map counts as an overworld layout change**, even when the terrain is untouched: the markers and the HUD's trial count are both in frame. The four gameplay captures are of Whispering Meadow, Coral Shallows, Blockstone Highlands and Polygon Valley, so a change to any of those four realms needs its capture refreshed.

| File (keep identical in both locations) | Target Scene |
| :--- | :--- |
| `assets/screenshots/gameplay-8bit.png` & `site/assets/gameplay-8bit.png` | Era 1 (8-Bit NES) — Whispering Meadow overworld |
| `assets/screenshots/gameplay-16bit.png` & `site/assets/gameplay-16bit.png` | Era 2 (16-Bit SNES) — Coral Shallows overworld |
| `assets/screenshots/gameplay-32bit-iso.png` & `site/assets/gameplay-32bit-iso.png` | Era 3 (32-Bit Isometric 2.5D) — Blockstone Highlands overworld |
| `assets/screenshots/gameplay-64bit-n64.png` & `site/assets/gameplay-64bit-n64.png` | Era 4 (64-Bit N64 3D) — Polygon Valley overworld |
| `assets/screenshots/builder-console.png` & `site/assets/builder-console.png` | `/builder` Parent & Builder Console (`Story & Trials` tab, Era 1 Realm 1) |

- **Modular hero sprites**: If you change hero or Pip modular sprite art, also regenerate `assets/sprites/hero_showcase.png` and copy it to `site/assets/hero_showcase.png`.
- **Capture standard**:
  1. Run the local dev server from the repo root: `python3 server/app.py --host 127.0.0.1 --port 8080 --dev` (use another free port if `8080` is occupied).
  2. Capture at **`1024×608`** viewport so screenshots match the `width="1024" height="608"` attributes in `site/index.html`.
  3. Wait for transient toast notifications to fade out so the world canvas, hero, Pip, HUD, and minimap are clearly visible.
  4. Copy each updated PNG to **both** `assets/screenshots/` and `site/assets/` so both paths stay byte-identical.
  5. Visually inspect every captured PNG before finishing.

## 2. Curriculum & Count Changes

Whenever you add, remove, rename, or move eras, realms, dragon guardians, or major Python topics (`content/eras/*.json`, `content/game.json`):

- Keep **era and realm/dragon counts exact** in both `README.md` and `site/index.html` (e.g. `4 Playable Eras`, `36 Realms & Dragon Guardians`, and per-era realm counts).
- Keep **trial and concept counts evergreen** — use rounded milestones (`300+ Trials`) rather than exact per-era or total trial counts so routine trial additions or drills do not create doc churn. Only bump the rounded milestone when crossing a major threshold (e.g. `300+` → `350+`).
- Update the realm tables and Python focus summaries in `README.md` and the 4-era cards in `site/index.html` whenever realms or headline topics change.

## 3. Gameplay, UX, Auth, Console & Privacy Changes

Whenever a change affects user-facing features or child-safety/privacy guarantees (`web/`, `worker/`):

- Update `README.md`, `site/index.html`, and `site/main.js` (including the Hero Era Preview descriptions, lightbox captions, and image `alt` attributes in `site/index.html` and `site/main.js`).
- Keep the **Child Safety** section and **FAQ** in `site/index.html` accurate for any change to data storage, deletion controls, Pyodide sandbox/CSP, auth/linking flows (Guest Mode, Hero Codes, QR linking/Scan-to-Play, Google OAuth, Email Magic Links), or weekly progress digest emails.
- Keep `README.md`'s Repository Structure and Run Tests sections in sync when adding top-level directories or `package.json` test scripts.

## 4. `site/` Technical Constraints

- Keep `site/` 100% self-contained: **zero third-party trackers, analytics scripts, or external CDNs**.
- Respect the strict CSP in `site/_headers` (`script-src 'self'`, `style-src 'self'`, `img-src 'self' data:`): never add inline `<script>` or `<style>` blocks.
- Never add absolute-URL `_redirects` files under `site/` (unsupported by Cloudflare Workers Static Assets).
- Keep `site/README.md` in sync with `wrangler.site.jsonc` and `site/_headers`.
