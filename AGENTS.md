# AGENTS.md — Pyria: Return of the Bits

Guidelines for AI agents and contributors working in this repository.

## Repository Overview

- `site/` — Main landing page & parent-info website hosted at `https://pyria.dev` (Cloudflare Workers Static Assets via `wrangler.site.jsonc`).
- `web/` — Playable browser RPG (`https://play.pyria.dev`), `/console` Parent Console, local `/builder` authoring console, and opaque-origin Pyodide sandbox (`web/py-sandbox.html`).
- `worker/` — Production Cloudflare Worker + D1 backend (`wrangler.jsonc`): auth (Guest Mode, Hero Codes, QR linking/Scan-to-Play, Google OAuth, Email Magic Links), Parent Console API, weekly digest emails, rate limiting, and trial calibration analytics.
- `server/` — Zero-dependency Python 3 + SQLite local dev and content-authoring server (`server/app.py`).
- `content/` — Data-driven JSON curriculum (`content/eras/`, `content/maps/`, `content/catalog.json`, `content/game.json`, `content/schema.json`).
- `assets/` — Sprites, tilesets, concept art, and gameplay screenshots.
- `scripts/` — Asset bundling (`build-assets.mjs`), content validation (`validate-content.mjs`), and calibration reports (`calibration_report.py`).

## Player-Facing Text & Lesson Tone (Kids ~10 Years Old)

Pyria is primarily for **kids around 10 years old**. All player-facing text—including lessons, trials, hints, dragon dialogue, cutscenes, concept descriptions, and game UI helper copy (`content/eras/*.json`, `content/game.json`, `web/js/modals.js`, etc.)—must follow plain, kid-friendly English:

- **Plain, direct English**: Short sentences, everyday words, warm RPG tone—never CS-textbook phrasing or overcaffeinated chatbot hype.
- **No Claude-style mannered prose**: No em-dashes (`—`) in player-facing text, no purple prose (*sabotaged*, *diorama*, *isometric*, *Gouraud-shaded*, *shimmering*, *woven from*), no cheesy sound-effect openers or all-caps hype (*"Splash-sparkle!"*, *"RUMBLE-CRUNCH!"*, *"WOOHOO!"*, *"IMPOSSIBLE!!"*), no canned template openers, and no British spellings or stiff essayistic phrasing (*colour*, *fuelled*, *totalling*, *for ever*, *spare spaces*, *hands back*, aphoristic colon-cadence, or copying `storyIntro` verbatim into Trial 1). Use natural American kids' English (*color*, *extra spaces*, *figures out*, *gives back* / *returns*).
- **No unexplained coding jargon**: Avoid *syntax*, *snippet*, *parameter*, *argument*, *attribute*, *method*, *override*, *subclass*, *superclass*, *iterate*, *concatenate*, *invoke*, *negate*, *immutable*, *deduplicate*, *invariant*, *runtime exception*, *zero-based index*, *expression*, *comprehension*, *data structures*. Always introduce real Python concepts in concrete, everyday words.
- **What the rule allows**: capitals inside a program's own output (`print("GATE OPEN!")`) are the program speaking, not hype, and are often the point of the trial. A banned word inside backticks is fine when it is a literal Python name or a message CPython itself prints. The ban is on jargon and hype in prose.
- **Pip's hints and error translations are asserted by tests** (`web/js/pyRunner.test.mjs`), so grep `web/js/*.test.mjs` before rewording them.
- Follow all detailed authoring and verification rules in `.agents/rules/lesson-authoring.md` whenever editing lesson or curriculum content.
- `npm run test:text` enforces the rules above over `content/eras/*.json`, `content/game.json`, `content/maps/*.json`, `web/js/*.js` and `web/index.html`. Map entity labels are player-visible, so when you retitle a trial, update its map marker too (`content/maps/<realm>.json`).

### Curriculum Integrity

- **Pyria teaches programming, not just Python.** Every realm should advance a transferable programming idea (iteration, accumulation, abstraction, mapping, objects, failure handling, testing) or deliberately consolidate one. A realm whose only new content is Python API surface is a smell, and a Python idiom belongs near the idea it serves. See rule 1 of `.agents/rules/lesson-authoring.md`.
- A trial's `concepts` tags are player-visible (trial modal pills, weekly parent digest), so each one must be **demonstrated by that trial's own code**. `npm run test:content` enforces this; do not derive tags from `requiredConstructs`.
- A realm's boss is `realm.cutscenes.bossTrialId`. Never infer it from a trial id's suffix.
- Shard rewards rise across a realm, the boss tops its realm, boss rewards never fall as realms advance, and lettered drill trials (`-04b`) stay near the era's floor.
- Every realm has 6 **Skill Runes** (trials with `skillRuneFor`), and its boss stays locked until `skillRunesRequired` of them are solved. A rune repeats one earlier lesson in the same realm, teaches nothing new, and its map marker sits near that lesson. `npm run test:content` enforces the structure and realm fit; see section 11 of `.agents/rules/lesson-authoring.md`.
- A realm's `bitsRestored` lists the Bits it restores, and the game shows them from that. **Never derive a Bit number from `realm.number`**, which is only the realm's position in its era. Bits 1-64 must each be claimed exactly once.
- Every new `dragon.element` added to `content/eras/*.json` (even in `"status": "preview"` eras) needs a matching entry in `ELEMENT_TINTS` in `web/js/dragonFreedom.js`, enforced by `web/js/dragonFreedom.test.mjs`.
- **Adding, splitting, or reordering realms is how a realm that cannot be finished gets shipped**: a map's trial markers are a gate chain whose last slot opens the dragon's vault, so slots go to trials by position with the boss last, and **a slot you drop must hand its `dynamicTiles` to the marker in front of it** or the bridge it owned is gone for good. `npm run test:content` now walks each realm from spawn and checks everything gated is reachable, but it cannot tell you which slot you dropped. Moved trials keep their ids and their now-wrong dragon names, and a mirrored map needs its own chest ids. Follow section 12 of `.agents/rules/lesson-authoring.md`.

## Translations (i18n)

English is the **single source of truth**. Translations are overlays in
`content/i18n/<locale>/` keyed by stable content ids, never forked copies of
`content/`. Full design and a how-to for adding a language:
`docs/translation-support.md`.

- Player-facing UI chrome belongs in `web/i18n/en.js`, not inline in `web/js`.
  `npm run test:text` lints that catalog under rule 0, and `npm run test:i18n`
  ratchets how many prose strings are still hardcoded in `web/js` so the count
  can only go down. It also parses every `t()` and `tPlural()` call
  (`scripts/i18n-code-checks.mjs`) and fails when the call does not reach the
  import from `i18n.js` (a missing import, or a local `t` such as a time
  parameter hiding it), runs at module scope, names a key the catalog does not
  define, or passes values that do not match the text's `{placeholders}`. Each
  of those broke the game at run time where no other test looked.
- **Reuse a key only where the text is genuinely the same.** The era wipe in
  `cutscene.js` spells its labels in capitals and the HUD spells them in mixed
  case; pointing both at one key silently changed what the banner showed. When
  in doubt, give the second site its own key.
- To move text out of a `web/js` module, run
  `node scripts/i18n-extract.mjs --js web/js/<file>.js <namespace> --write`. It
  converts HTML text inside template literals where an element's whole content
  is one plain text node, and leaves sentences split across markup or `${}`
  alone — those need one key holding the markup and a `{placeholder}`, or a
  translator gets fragments they cannot reorder. See
  `docs/translation-support.md` section 0.
- Create and maintain a locale's files with
  `node scripts/i18n-scaffold.mjs <locale>`, never by hand. It writes every
  overlay, the UI catalog and the manifest, keeps translations across English
  edits, and marks the ones English moved under as `stale`. Run it after
  translating too: the runtime only loads overlays the manifest lists, so an
  unlisted translation silently never reaches a player. After retranslating a
  stale entry, delete its `"stale": true` line and run it with `--restamp`.
- **A hero's language is the only preference a hero may change.** It is set
  through `PUT /api/saves/:id/locale`, which reads `locale` and nothing else;
  difficulty and hints stay parent-controlled. When you add a preference field,
  add it to `parsePreferencesJson` in `worker/db.ts` too: a field the reader
  does not know is dropped on every read and written away by the next update.
- Every module imports `i18n.js` under the same `?v=` URL. When you bump it,
  bump it everywhere: a second URL loads a second copy of the runtime with its
  own active locale. `npm run test:i18n` fails if they differ.
- `web/js/contentI18n.js` decides which content fields are translatable. A field
  not listed there is frozen, so a new content field defaults to untranslated
  and has to be added deliberately.
- **Never translate code or anything a machine reads**: `testCode`,
  `referenceSolution`, `expectOutput`, `requiredConstructs`, `concepts`,
  `codeSnippet`, `fn`, `insert`, `example`, as overlay entries. (The strings
  inside a trial's code are the one exception, and only through its table; see
  below.) `dragon.name`, `boss.name`, NPC
  names and cutscene `speaker` are frozen too, because those names appear inside
  the frozen `expectOutput` literals a trial grades against. `element` keys
  `ELEMENT_COLORS` and `category` becomes a CSS class, so both are frozen.
- `starterCode` entries may be translated in their `#` comment lines only;
  `test:i18n` fails if the code itself changed.
- Strings inside a trial's Python (what it prints, what it compares, its
  grader's messages) are translated through the trial's `trialStrings` table,
  never by editing code. The scaffold runs `scripts/i18n_trial_strings.py`,
  which rewrites the code from the table, recomputes variant results, grades
  it with `scripts/trial_runner.py` (the runner `test:content` uses) and
  writes `trialCode`. Never edit `trialCode` by hand: `test:i18n` regenerates
  it and fails on any difference. A translated trial is all or nothing at run
  time, so translate all its prose too. Boss battles are not covered. The
  generator needs Python 3.12+.
- The grading runner lives in `scripts/trial_runner.py`. Change grading there,
  not in `validate-content.mjs`, so English and translated trials are graded
  by the same code.
- Backtick code spans, `**bold**` markers, `{placeholder}` names and line counts
  must match the English string exactly. `test:i18n` enforces this.
- **Never call `t()` at module scope.** The locale is settled by `init()`, which
  runs after imports, so a translated string in a module-level const freezes
  English. Hold catalog keys instead and resolve at the call site (see
  `visualEraLabel()` in `main.js`), or make the whole thing a function (see
  `getStoryCutscenes()` in `cutscene.js`). Default parameter values are fine.
- **A `{placeholder}` carries data, never words or markup.** Put the whole
  sentence, including any `<strong>`, in the catalog value and pass only
  numbers, names and content strings. Building `<strong>${n} more</strong>` in
  JS and passing it in leaves the word "more" in English in every language.
- When you edit English text that has translations, their `src` hash stops
  matching and the runtime falls back to English for those keys until they are
  retranslated. `test:i18n` fails on that for a shipped locale and only reports
  it for one still in progress.
- Rule 0 in `.agents/rules/lesson-authoring.md` is about English. Each locale
  needs its own style guide and jargon list; `npm run test:text` stays
  English-only.
- **Keep dev-only scripts and GLSL shaders clear of the `web/js/` i18n prose ratchet**:
  `scripts/validate-i18n.mjs` scans `web/js/` for hardcoded English prose,
  including `> ... <` inside template literals, multi-word `console.warn`
  messages, and dotted canvas font sizes like `'bold 8.5px sans-serif'`. In
  `web/js/` shaders, avoid `>` followed later by `<` across multi-word GLSL
  lines (e.g. write `0.01 < x`), keep `console.warn` tags single-token, and
  place local dev preview scripts outside `web/js/` (e.g. `web/preview-*.js`,
  excluded from production builds in `scripts/build-assets.mjs`).

## Visual Rendering & Map Authoring

Follow all detailed visual rendering, era-scoping, and map-verification rules in `.agents/rules/visual-rendering.md` whenever editing era renderers (`web/js/`), era-scoped styles (`web/css/style.css`), tilesets (`assets/tilesets/`), or realm maps (`content/maps/*.json`).

## Keep `README.md`, the Main Website (`site/`), and Screenshots Accurate

**Before finishing any user-facing or visual change, check whether `README.md`, `site/`, and the screenshots in `assets/screenshots/` and `site/assets/` need to be updated so the repo README and `https://pyria.dev` stay accurate.** Follow all detailed rules in `.agents/rules/docs-and-screenshots.md`.

Review `README.md`, `site/index.html`, `site/main.js`, and `site/README.md` whenever a change affects any of the following:

1. **Curriculum & Counts**: Number of playable eras, realms, and dragon guardians (kept exact); major trial milestones (kept rounded like `300+` rather than exact trial/concept counts); Python concepts taught in each era; or the challenge cadence (multiple-choice intros, fix-the-bug, guided coding trials, boss trials, bonus secrets).
2. **Core Gameplay & UX**: Hero Forge & onboarding calibration, character renaming, Bram's Tinkerer Workshop (gear, consumables, recipes, review challenges), Pip's hint tiers / worked examples / error translations, overworld navigation (thumbstick, auto-path, fast travel), or audio/visual upgrades.
3. **Accounts, Linking & Parent Console**: Guest Mode, Hero Codes, QR linking / Scan-to-Play, Parent Console sign-in methods (Google OAuth, Email Magic Links), weekly progress digest emails, live realm tracking, Trial Calibration, or per-hero difficulty/hint controls.
4. **Child Safety, Privacy & Compliance FAQ**: Any change affecting what data is stored, how parents review or delete data, Pyodide sandbox isolation/CSP, telemetry/analytics scope, or COPPA/privacy guarantees must be reflected accurately in the Child Safety section and FAQ.
5. **Visuals & Screenshots**: Any visual change to an era's renderer, tilesets, sprites, 3D avatars, HUD, minimap, or the Parent/Builder Console requires recapturing the affected `1024×608` screenshot(s) (`gameplay-8bit.png`, `gameplay-16bit.png`, `gameplay-32bit-iso.png`, `gameplay-64bit-n64.png`, `builder-console.png`) and copying them identically to **both** `assets/screenshots/` and `site/assets/`. If modular hero/Pip sprites change, also sync `assets/sprites/hero_showcase.png` to `site/assets/hero_showcase.png`.
6. **Site Deployment, Headers & Repo Layout**: Changes to `wrangler.site.jsonc`, `site/_headers`, hosting/routing behavior, top-level directories, or test scripts must stay in sync with `site/README.md` and `README.md`.

### `site/` Constraints

- Keep `site/` completely self-contained with **zero third-party trackers, analytics scripts, or external CDNs**.
- Respect the strict CSP in `site/_headers` (`script-src 'self'`, `style-src 'self'`, `img-src 'self' data:`) — do not add inline `<script>` or `<style>` blocks.
- Do not add absolute-URL `_redirects` files under `site/` (unsupported by Cloudflare Workers Static Assets).
- Preview locally with `python3 -m http.server 8090 --directory site`.

## Verification & Tests

Run the relevant test suites before completing changes:

```bash
npm run test:content   # Validate content JSON schemas, AST constructs & curriculum rules
npm run test:parse     # Parse-check every browser JS module (test:web only loads some), and catch locals that hide imports such as t()
npm run test:text      # Check player-facing text against rule 0 (plain English for ~10yo)
npm run test:i18n      # Translation catalogs & content overlays (stale, frozen fields, parity), and t() calls
npm run test:web       # Web client & build script unit tests
npm run typecheck      # TypeScript check for worker/
npm test               # Cloudflare Worker + D1 Vitest suite
npm run test:python    # Local Python server unit tests
```

Or run the full verification pipeline:

```bash
npm run test:all
```
