# Pyria: Return of the Bits

**Pyria** is a browser-based Python-learning RPG designed for a 10-year-old adventurer. Lord Null has drained the magical world of Pyria down to flat 8-bit pixels and caged its guardian dragons inside **Logic Vaults**. As the young **Code-Tamer**—joined by **Pip**, a tiny glitch-hatchling dragon sidekick—you write real Python 3 (running safely in-browser via **Pyodide** WebAssembly) to solve dungeon trials, rescue **44 Dragon Guardians**, earn **Byte Shards**, uncover hidden bonus rounds and Easter eggs, and watch the entire game evolve across video game history:

**8-Bit NES → 16-Bit SNES → 32-Bit PS1/GBA Isometric 2.5D → 64-Bit Nintendo 64 3D** *(with concept roadmap through 128-Bit, HD, and Modern 4K Sandbox!)*

---

## Live Gameplay Across All 4 Playable Eras

| **1. 8-Bit Era (NES 2D)** — *Whispering Meadow* | **2. 16-Bit Era (SNES 2D)** — *Coral Shallows* |
| :---: | :---: |
| ![8-Bit NES Gameplay](assets/screenshots/gameplay-8bit.png) | ![16-Bit SNES Gameplay](assets/screenshots/gameplay-16bit.png) |
| **3. 32-Bit Era (PS1 / GBA Isometric 2.5D)** — *Blockstone Highlands* | **4. 64-Bit Era (Nintendo 64 Textured 3D)** — *Polygon Valley* |
| ![32-Bit Isometric 2.5D Gameplay](assets/screenshots/gameplay-32bit-iso.png) | ![64-Bit Nintendo 64 3D Gameplay](assets/screenshots/gameplay-64bit-n64.png) |

---

## The 4 Playable Eras & 44 Realms (`600+ Trials`)

Every single Realm follows a **slow-growth scaffolded cadence** so new concepts never feel like a cliff:
1. **Multiple Choice (`Predict & Choose`)** — Read real Python and predict the output or spot valid syntax first.
2. **Fix the Bug (`🐛`)** — Repair one targeted sabotage from Lord Null (missing quotes, colons `:`, 4-space indentation, `=` vs `==`, etc.).
3. **Guided Coding Trials & Interactive Boss Battles** — Build up gradually from Explorer/Standard/Challenge starters to an animated multi-phase **Realm Boss Battle** (8-bit, 16-bit, 32-bit, and 64-bit maze and spell arenas across all 4 eras) with pre-boss and post-boss **Cutscenes**. Opening the Logic Vault afterwards plays the **Dragon Freedom Animation**: the vault cracks, bursts into pixel shards, and the Dragon Guardian climbs out and flies free.
4. **Skill Runes (`✦`)** — 6 optional practice challenges per Realm, each repeating an earlier lesson in a new situation. Solve at least **2** to open the Realm Boss Trial.
5. **Hidden Bonus Trial & 2 Easter Eggs** — Explore off the main path to unlock free Personal Kit gear and earn **+1 Bonus Hint** (unlocking Pip's Tier 4 Secret Solution Guide).

---

### Era 1: The 8-Bit Era — *The Flatlands of Pixels* (NES · 8 Realms)
*The whole 8-Bit Era uses friendly `say()` and `shout()` training spells. Real Python `print()` arrives at the start of the 16-Bit Era. Rescuing all 8 Dragons restores all 8 Bits and upgrades Pyria to 16-Bit SNES!*

| # | Realm | Dragon Guardian | Python Focus | Mini World Upgrade |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Whispering Meadow** | **Spark** *(Lightning)* | `say()`, `shout()`, strings & string joining (`+`) | Swaying meadow grass & firefly pixels |
| **2** | **Mossy Ruins** | **Pebble** *(Earth)* | Variables (number & word boxes), basic math (`+`, `-`, `*`) | Shaded cliff edges & ruin dust particles |
| **3** | **Cinder Cavern** | **Emberwing** *(Fire)* | Booleans, `:` colons, 4-space indentation, `=` vs `==`, `if` / `else` | Flickering torchlight & rising embers |
| **4** | **Frostbite Hollow** | **Glacier** *(Ice)* | `<=` / `>=`, `if` / `elif` / `else` branching | Falling pixel snowflakes & ice highlights |
| **5** | **Echo Woods** | **Bramble** *(Forest)* | Logical operators (`and`, `or`, `not`) | Swaying forest canopy & glowing wisps |
| **6** | **Sunken Crypt** | **Mire** *(Water)* | Review: math, multi-branch conditionals & `and` / `or` combined | Rippling water & misty crypt spores |
| **7** | **Obsidian Keep** | **Gale** *(Wind)* | `for` loops over the letters of a word, running totals with `+=` | Drifting sky-clouds & wind trails |
| **8** | **Null's Pixel Citadel** | **Nova** *(Starlight)* | 8-Bit Era Capstone (`if` / `elif` / `else` and `and` / `or` inside loops, building text in a loop) | **All 8 Bits Restored → Upgrades to 16-Bit SNES!** |

![Whispering Meadow — 8-Bit vs 16-Bit Evolution](assets/world/realm01_meadow_comparison.png)

---

### Era 2: The 16-Bit Era — *The Sunken Isles & Beyond* (SNES · 4 Acts · 16 Realms)
*Organized into 4 themed Acts of 4 Realms each, with lush 16-bit SNES pixel art and multi-voice synth music:*

| Act | Realms (1–16) | Dragons | Python Focus |
| :--- | :--- | :--- | :--- |
| **Act I — Tideglass Archipelago** | 1. Coral Shallows · 2. Driftwood Market · 3. Pearl Grotto · 4. Maelstrom Lighthouse | Ripple, Gullwing, Nacre, Tempest | Meet real `print()`, lists (`[...]`), zero-based & negative indexing, `.append()`, `len()`/`max()`/`min()`/`sum()`, `/` division & floats, slicing, `for` over lists & filtering, `in` checks, `range()` |
| **Act II — Clockwork Spire** | 5. Brass Courtyard · 6. Pendulum Halls · 7. Steam Foundry · 8. Grand Chronometer | Sprocket, Tock, Piston, Aether | `while` loops, `break`, `continue` & interactive `input()`, defining functions (`def`), parameters, default arguments & `return` |
| **Act III — Alchemist's Caldera** | 9. Sulfur Terrace · 10. Crystal Alembic · 11. Potion Vault · 12. Magma Core | Cinderel, Prism, Elixir, Crucible | Dictionaries (`{...}`), `.get()`, `.values()`, f-strings (`f"{...}"`), lists of dictionaries & frequency counting |
| **Act IV — Shattered Skyway** | 13. Cloud Dock · 14. Starlight Bridge · 15. Storm Bastion · 16. Null's 16-Bit Throne | Nimbus, Comet, Fulmin, Zenith | Nested loops & 2D grids, cleaning and checking text (`.strip()`, `.lower()`, `.upper()`, `len()`, `in`), building one program out of helpers over a dictionary & **16-Bit Finale → Upgrades to 32-Bit Isometric!** |

---

### Era 3: The 32-Bit Era — *The 3D Block Frontier* (PS1 / GBA 2.5D · 8 Realms)
*Pyria tilts into an **Isometric 2.5D Diorama** with sculpted 3D avatars, elevated terrain terraces (`elevation` heightmaps), an angled 32-bit isometric minimap, and crystalline 32-bit synth music:*

| # | Realm | Dragon Guardian | Python Focus |
| :-: | :--- | :--- | :--- |
| **1** | **Blockstone Highlands** | **Terracrest** *(Earth)* | Tuples `(x, y, z)`, tuple unpacking, 3D elevation math |
| **2** | **Stepstone Ridge** | **Tally** *(Sand)* | `enumerate()`: walking a list with each item's position number, counting from 0 or 1 |
| **3** | **Sky-Forge Foundry** | **Anvilwing** *(Fire)* | List comprehensions (`[x * 2 for x in ... if ...]`), generator expressions & 2D/3D coordinate grids |
| **4** | **Prism Caverns** | **Lumina** *(Light)* | Sets: `set()` to drop repeats, `&` intersection, `|` union, `-` difference |
| **5** | **The Crystal Archives** | **Chronis** *(Crystal)* | Reading nested dictionaries (`rooms["hall"]["gems"]`) and looping over a room map |
| **6** | **Deepvault Archive** | **Scribe** *(Ink)* | Changing nested dictionaries: updating inner values, adding rooms & `.items()` loops |
| **7** | **Shieldwall Bastion** | **Aegis** *(Prism)* | Error shields: `try` / `except ValueError` / `KeyError` / `ZeroDivisionError` with safe fallbacks |
| **8** | **Null's Polygon Citadel** | **Vortex** *(Gravity)* | Error handling (`try` / `except`), safe parsers, 3D distance & **32-Bit Finale → Upgrades to 64-Bit N64 3D!** |

| Blockstone Highlands | Sky-Forge Foundry | Prism Caverns | Null's Polygon Citadel |
| :---: | :---: | :---: | :---: |
| ![Blockstone Highlands](assets/concept-art/biomes/32bit-blockstone-highlands.jpg) | ![Sky-Forge Foundry](assets/concept-art/biomes/32bit-skyforge-foundry.jpg) | ![Prism Caverns](assets/concept-art/biomes/32bit-prism-caverns.jpg) | ![Null's Polygon Citadel](assets/concept-art/biomes/32bit-polygon-citadel.jpg) |

---

### Era 4: The 64-Bit Era — *The Nintendo 64 Realm of Polygons* (N64 3D · 12 Realms)
*Pyria bursts into **WebGL Nintendo 64 textured 3D** with sculpted 3D characters, 3D N64 HUD portraits, an N64 3D elevation-relief radar minimap, a 3rd-person follow camera, distance fog, and N64 orchestral synth music:*

| # | Realm | Dragon Guardian | Python Focus |
| :-: | :--- | :--- | :--- |
| **1** | **Polygon Valley** | **Polywing** *(Sky)* | Your first blueprint: `class`, `__init__`, `self`, building an object & reading its data |
| **2** | **Mesh Workshop** | **Facet** *(Glass)* | Actions that change the object's own data, actions that work a value out & guarding a limit |
| **3** | **Beacon Terrace** | **Cluster** *(Signal)* | Lists of objects: totaling, filtering & passing one object to a helper |
| **4** | **Mounting Bay** | **Mount** *(Brass)* | One object holding another: reaching through with a second dot, and changing the thing you hold |
| **5** | **Hive Gallery** | **Hive** *(Amber)* | An object holding a list of objects: counting, totaling & taking in new ones |
| **6** | **Scale Court** | **Scale** *(Iron)* | An action given another object of the same kind: comparing two, returning a winner & same-object versus matching |
| **7** | **Crest Hall** | **Crest** *(Silver)* | Data the blueprint shares versus data each object owns |
| **8** | **Poly-Forge Arena** | **Vector** *(Light)* | Shared `.tick()` / `.draw()` action names, a `Scene` holding entities, `__str__` labels & 3D volume actions |
| **9** | **Signal Gate** | **Latch** *(Copper)* | An object that tracks its own state, and actions that read it before deciding or refusing |
| **10** | **Stonelight Courtyard** | **Vertex** *(Stone)* | Class Inheritance (`class Sub(Parent):`) & replacing a parent action |
| **11** | **Keystone Arch** | **Keystone** *(Granite)* | `super().__init__()`: letting the parent set up first, then adding the child's own |
| **12** | **Null's 64-Bit Sanctum** | **Aurelion** *(Crown)* | **64-Bit Boss Gauntlet** combining Classes, Inheritance & Error Shields to restore all **64 Bits**, step through the **64-Bit Victory Portal**, and enter the **Grand Code-Tamer Hall of Fame!** |

---

## Visual Concept Roadmap (8-Bit NES → Modern 4K)

Pyria's long-term visual ladder spans 7 eras of video game history (see [docs/game_design_blueprint.md](docs/game_design_blueprint.md)):

| 8-Bit NES | 16-Bit SNES | 32-Bit PS1/GBA | 64-Bit N64 |
| :---: | :---: | :---: | :---: |
| ![8-Bit NES](assets/concept-art/eras/era-01-8bit-nes.jpg) | ![16-Bit SNES](assets/concept-art/eras/era-02-16bit-snes.jpg) | ![32-Bit Isometric](assets/concept-art/eras/era-03-32bit-ps1-isometric.jpg) | ![64-Bit N64](assets/concept-art/eras/era-04-64bit-n64.jpg) |

| 128-Bit GameCube/PS2 *(Planned)* | HD Era *(Planned)* | Modern / 4K Sandbox *(Planned)* |
| :---: | :---: | :---: |
| ![128-Bit](assets/concept-art/eras/era-05-128bit-gamecube-ps2.jpg) | ![HD Era](assets/concept-art/eras/era-06-hd-era.jpg) | ![Modern 4K](assets/concept-art/eras/era-07-modern-4k-sandbox.jpg) |

---

## Core Mechanics & Kid-Friendly UX

- **Visual-First Hero Forge (with Python Toggle & Calibration)**: Pick your starting Python familiarity (brand new, some coding, or comfortable with Python) and customize your hero's name, skin, hair, and tunic visually—or flip on **Advanced Python Mode** (with Quick Keys) to run `set_name()`, `preview_skin()`, `preview_hair()`, `preview_tunic()`, and `confirm_hero()`. Rename your hero (`2–16` characters) anytime.
- **Kid-Friendly Python Editor**: Line-number gutters, inline red highlighting on syntax/runtime error lines, automatic 4-space indentation after `:`, plain-English **Quick Symbol Buttons** (`⇥ Indent`, `( )`, `" "`, `:`, `==`), IDE autocomplete, `#` comment callouts in early realms, and automatic draft saving.
- **Bram's Tinkerer Workshop & Secret Spells**: Earn **Byte Shards** from Trials and chests, then forge progressive Era 1–4 gear by writing Python (`wear_hat("explorer")`, `set_tunic_color("crimson")`, `equip_boots("swift")`, `equip_shield("aegis_64")`, `wear_hat("crown_64")`, `add_charisma(2)`), cast unlocked secret dragon spells (`fire_spark()`, `ice_shimmer()`, `echo_call()`, `tide_wave()`), and practice progressive concept recipes and spaced-review challenges—with a **live shard budget bar** and inline over-budget line highlighting.
- **Pip's 3-Tier (+ Secret Tier 4) Help System**: Every Trial includes progressive hints plus warm, plain-English Python error translations.
- **iPad & Touch Ready**: Installable Home Screen PWA with a 360° analog virtual thumbstick and touch-friendly action buttons.
- **English & German (`Deutsch`) Support**: Full UI, curriculum prose, sandbox hints, and graded Python trial strings (including all 44 boss battles) in English and German, switchable from the title screen, in-game menu, or Parent Console (per-hero preference synced across devices).
- **Instant Guest Play, Kid-Friendly Hero Codes & Dual-Mode Parent Console**: Players can start playing immediately in guest mode (`localStorage`) with zero sign-up. Kids can upgrade to cloud saves with a memorable **Hero Code** (e.g. `EMBER-DRAGON-4821`) or **Scan-to-Play QR code**—never needing a parent login on their device—while parents sign in with Google or a passwordless Email Magic Link at `/console` to monitor real-time progress, opt into weekly progress digest emails, tune per-hero difficulty/hints, override trials, and rotate codes. Locally, `/builder` retains full Story/Trial authoring, Trial Calibration analytics, and client-side Pyodide solution testing.

![Pyria Parent & Builder Console](assets/screenshots/builder-console.png)

![Modular Code-Tamer Hero & Pip Sprite Showcase](assets/sprites/hero_showcase.png)

---

## Repository Structure

```text
pyria/
├── docs/              # Game design blueprint & 7-Era architecture docs
├── content/           # Data-driven JSON curriculum, economy & tilemaps
│   ├── game.json              # Metadata, NPCs, 4-era eraOrder & concept progression
│   ├── catalog.json           # Python character creation & Byte Shard unlockables
│   ├── schema.json            # JSON Schema + Python OUTPUT test harness convention
│   ├── eras/                  # era-01-8bit (8R), era-02-16bit (16R), era-03-32bit (8R), era-04-64bit (12R)
│   ├── i18n/                  # Locale content overlays (e.g. de/ for German)
│   └── maps/                  # 44 playable 64x48 Realm tilemaps (with 3D elevation layers for 32/64-Bit)
├── assets/            # Visual art, screenshots, pixel-art generators & previewers
│   ├── screenshots/           # Live 8-Bit, 16-Bit, 32-Bit, 64-Bit & /builder screenshots
│   ├── concept-art/           # 7-Era progression renders, 32-Bit biomes & sprite dimension specs
│   ├── sprites/               # Modular 8-bit/16-bit Hero + Pip generator & preview.html
│   ├── tilesets/              # 8-bit/16-bit tilesets + NPC/Dragon sheets
│   └── world/                 # Interactive walkable world previewer & 8-bit/16-bit comparison
├── scripts/           # Asset bundling, content/text/parse validators, screenshot capture & calibration reports
├── server/            # Zero-dependency Python 3 + SQLite backend (local dev & authoring)
├── site/              # Self-contained marketing & parent-info website (https://pyria.dev)
├── web/               # Playable browser RPG (2D/2.5D/WebGL 3D Renderers + Pyodide) & /builder
└── worker/            # Production Cloudflare Worker + D1 backend (auth, saves, Parent Console)
```

---

## Quick Start: Local Authoring vs. Public Production

Pyria uses a clean split between **local lesson/world authoring** (Python + SQLite) and **public production hosting** (Cloudflare Workers + Static Assets + D1):

### 1. Local Dev & Content Authoring (`server/app.py` + `/builder`)
Run the zero-dependency Python 3 + SQLite server from the repository root (`--dev` enables local admin access to `/builder` and the HUD Realm Warp):

```bash
python3 server/app.py --host 127.0.0.1 --port 8080 --dev
```

- **Play the Game**: [http://127.0.0.1:8080](http://127.0.0.1:8080)
- **Local Authoring & Builder Console**: [http://127.0.0.1:8080/builder](http://127.0.0.1:8080/builder) *(also accessible at `/console`)*

Edits made in `/builder` (Story & Trials, Concept Health, difficulty overrides) write directly to `content/*.json` in your git working tree. Commit and push to `main` to deploy updated curriculum to production without affecting live D1 player saves.

### 2. Public Production Deployment (Cloudflare Workers + D1)
In production, Pyria runs on **Cloudflare Workers + Static Assets + D1 (SQLite)** at **$0/mo** on Cloudflare's Free Tier:

- **Gameplay (`/`)**: Unauthenticated visitors play immediately in **Guest Mode** (`localStorage` key `pyria_guest_saves`) with zero D1 writes. Kids can click **Get Hero Code** to upgrade to a D1 cloud save, or **Enter Hero Code** to resume on another device (no Google login ever required on a child's device).
- **Parent & Admin Console (`/console`)**: Parents sign in with Google (`/api/auth/google/start?next=/console`) to view real-time progress, add child heroes, link or rotate Hero Codes, tune per-hero difficulty/hints, and override trials. Local-only `/builder` write tabs are automatically hidden in production.

#### Required Cloudflare Workers Secrets & Variables
Configure these in your Cloudflare Workers project (via `wrangler secret put` or the Cloudflare Dashboard):

| Secret / Variable | Purpose |
| :--- | :--- |
| `PYRIA_SESSION_SECRET` | Random 32+ byte secret used to HMAC-sign `pyria_hero_session` and `pyria_parent_session` cookies |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 Web Client ID (authorized redirect URI: `https://<your-domain>/api/auth/google/callback`) |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 Web Client Secret |
| `PYRIA_ADMIN_EMAILS` | Comma-separated list of admin email addresses (grants All Accounts view & `assign-owner` in `/console`) |
| `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID`, `GITHUB_APP_PRIVATE_KEY`, `GITHUB_ISSUE_REPO` | *Optional.* Turn on auto-filed GitHub issues for uncaught browser errors. See [Crash Reports](#4-crash-reports-auto-filed-github-issues). |

#### D1 Migrations & Deploy
```bash
npm install
npx wrangler d1 migrations apply pyria-db --remote
npm run deploy
```

Pushing to `main` automatically runs tests, bundles static assets, and deploys via GitHub Actions.

### 3. Trial Calibration & Periodic Difficulty Review
Pyria tracks privacy-safe per-trial telemetry (`difficultyMode`, `isPractice`, normalized `errorType`, and elapsed `durationMs`) and rolls up daily aggregates into `trial_stats_daily` so calibration history survives attempt pruning.

- **Trial Calibration Dashboard** (`/builder` locally, and Admin `/console` in Cloudflare production; strictly hidden for non-admin parents):
  - Displays KPIs (Trials with Data, 🔴 Too Hard, 🟡 Too Easy, 🟣 Possible Bug, Overall Median Attempts, Total Overrides) and a sortable table across every trial.
  - Filter by **Era**, **Realm**, **Trial Type**, **Difficulty** (`explorer` / `standard` / `challenge`), **Time Window** (`7d` / `30d` / `90d` / `all`), optional **Since** date (`YYYY-MM-DD`), **Flag status**, and **Include Practice Replays**, or click **Export CSV** (`format=csv`).
  - Click any trial row to open the **Drill-Down Modal** showing hint-tier breakdown (`tier0`–`tier3`), top failure error types / wrong multiple-choice options, daily trend with a **Before vs. After** cutoff date check, and (in local `/builder`) a direct **Edit Trial** jump into **Story & Trials**.
- **CLI Calibration Report** (`scripts/calibration_report.py`):
  ```bash
  npm run calibration-report
  # Or invoke directly with filters / output options:
  python3 scripts/calibration_report.py --days 30
  ```
  Generates a concise Markdown/CSV summary of the hardest trials, easiest trials, parent overrides / error spikes, and before/after calibration comparisons from local SQLite or production D1 / Admin API.
- **Recommended Review Cadence**:
  - Run a calibration review **monthly** or **after each content push or new player cohort**.
  - Prioritize 🟣 **Possible Bug** and 🔴 **Too Hard** trials (high Tier-3 hint usage, elevated parent overrides, or `AssertionError` spikes), then check 🟡 **Too Easy** trials.
  - Adjust prompts, starter code, hints, or tests in local `/builder`, commit & push to `main`, and compare before vs. after using the drill-down **Cutoff Date** (with **Since** cleared and a wide enough Time Window) 2–4 weeks later.

### 4. Crash Reports (Auto-Filed GitHub Issues)
When Pyria's own JavaScript throws (not the player's Python), `web/js/errorGuard.js` keeps the game running and, the first time a given break is seen in a page load, sends **one anonymous report** to `POST /api/telemetry/js-error` (at most 10 per session, via `navigator.sendBeacon` with a `keepalive` fetch fallback).

- **What is sent**: only `name` (e.g. `ReferenceError`), a scrubbed `message` (≤200 chars; quoted values, URLs, emails, Hero Codes, UUIDs, hex ids, long numbers and the hero's name are removed in the browser), up to two `frames` reduced to `module.js:line` from Pyria's own origin, `where` (the guarded call site), `build` (the `?v=` stamp), and the `era` / `realm` ids. Never the stack, hero name, Hero Code, save id, page URL or locale query, cookies, or player code. Errors whose stack runs only through another origin (browser extensions) and opaque `Script error.` events are not sent.
- **What the worker does**: same-origin check, a per-IP rate limit (30 per 10 minutes), and a strict field allowlist (`validateJsErrorPayload` in `worker/validation.ts`; any other field is a `400`), plus a second server-side scrub of the message. The route runs before auth is resolved, so a report is never linked to a hero, save, or parent even if a session cookie rides along. The IP address is used only as the key of the shared `rate_limits` counter (pruned after about a day) and is never stored with a report.
- **Storage** (`js_error_reports`, `migrations/0007_js_error_reports.sql`): one row per fingerprint (SHA-256 of name, message and top frame) holding first/last seen, a count, one sample payload, and the GitHub issue number once filed. At most 500 distinct breaks are held; rows are deleted **90 days** after a break was last seen.
- **Issue filing** (`worker/jsErrors.ts`, hourly cron `17 * * * *`): files one GitHub issue per new fingerprint (max 5 per run) and, for a fingerprint that already has an issue, adds a comment once it has at least 10 new reports and at least doubled since the last update (max 10 per run). It never opens a second issue for the same break. Issues are public in `GITHUB_ISSUE_REPO` and contain only the scrubbed fields above.

**Turning it on** (until all four are set, the cron only prunes old rows):

1. Create a GitHub App (Settings → Developer settings → GitHub Apps) with **Repository permissions → Issues: Read and write** and nothing else; no webhook needed. Generate a private key and note the App ID.
2. Install the App on the repository that should receive issues, and note the installation id from the installation URL (`.../settings/installations/<id>`).
3. Store the values as Worker secrets (never in `wrangler.jsonc` or any committed file):
   ```bash
   npx wrangler secret put GITHUB_APP_ID
   npx wrangler secret put GITHUB_APP_INSTALLATION_ID
   npx wrangler secret put GITHUB_APP_PRIVATE_KEY < path/to/app.private-key.pem
   npx wrangler secret put GITHUB_ISSUE_REPO        # e.g. owner/pyria
   npx wrangler secret put GITHUB_ISSUE_LABELS      # optional, comma separated, labels must already exist
   ```
   The PEM GitHub downloads (`BEGIN RSA PRIVATE KEY`, PKCS#1) works as is; PKCS#8 works too.
4. Merge to `main`. The deploy workflow applies D1 migrations (including `0007_js_error_reports.sql`) before `wrangler deploy`, so no manual step is needed. Secrets can be set before or after the deploy; the next hourly run picks them up.

### 5. Run Tests
```bash
npm run test:all        # Full verification pipeline (assets, typecheck, worker, web, content, parse, text, i18n, python)
```

Or run individual suites:
```bash
npm run test:content    # Validate content JSON schemas, AST constructs & curriculum rules
npm run test:parse      # Parse-check every browser JS module, and catch locals that hide imports
npm run test:text       # Check player-facing text for kid-friendly plain English
npm run test:i18n       # Translation catalogs, overlays, and how the code calls t()
npm run test:web        # Web client & build script unit tests
npm run typecheck       # TypeScript check for worker/
npm test                # Cloudflare Worker + D1 Vitest suite
npm run test:python     # Local Python server unit tests
```

### 6. Recapture Screenshots

The gameplay and console screenshots in this README and on [pyria.dev](https://pyria.dev) are captured from the running game at `1024x608`. After changing a captured realm's map, renderer, sprites or HUD, refresh them:

```bash
npm run capture:screenshots                 # all five
```

```bash
npm run capture:screenshots -- 64bit 32bit  # just these two
```

It starts the local dev server on a throwaway database, seeds a fresh hero in each realm, and drives whichever Chrome is already installed (set `CHROME_PATH` to pick another), writing each PNG to both `assets/screenshots/` and `site/assets/`. Pass `--list` to see the scenes and `--keep-open` to leave the browser up. Look at every PNG afterwards: no check can tell you the camera landed somewhere odd.

---

## Documentation

- [Game Design Blueprint](docs/game_design_blueprint.md) — Narrative arc, 7-Era visual roadmap, curriculum cadence, and economy
- [Concept Art & Sprite Specs](assets/concept-art/README.md) — Visual targets, 8-bit/16-bit sprite specs, and modular Z-layer order
- [Local Server Guide](server/README.md) — Local server options, SQLite save API, and automated tests
