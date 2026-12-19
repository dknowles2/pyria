# Translation Support (i18n) — Investigation & Design

Status: **phases 0–2 landed; German (`de`) shipped.** `SUPPORTED_LOCALES` is
`['en', 'de']`, with full UI (`873` keys including `sandbox.*`), content prose,
and graded `trialStrings` (including all 44 boss battles) in German. What exists
is the machinery any additional language needs, the checks that keep a
translation honest, and a tool that writes and maintains a locale's files.
Section 1's measurements were taken at `78ce70b`; at `cd0221b` the content had
grown to 9,324 translatable strings, about 110k words.

Tracking issue: https://github.com/dknowles2/pyria/issues/194

## 0. What is built, and how to add a language

| Piece | Where |
| --- | --- |
| Locale resolution, catalogs, `t()`, `tPlural()`, DOM hydration | [web/js/i18n.js](../web/js/i18n.js) |
| Which content strings may be translated, how they are keyed, overlay merge | [web/js/contentI18n.js](../web/js/contentI18n.js) |
| English UI catalog (873 keys, including `sandbox.*`) | [web/i18n/en.js](../web/i18n/en.js) |
| Content overlay loading and the per-locale overlay manifest | `fetchEra` / `fetchMap` / `localizeConfig` in [web/js/api.js](../web/js/api.js) |
| Per-hero `locale` preference, and the one route a hero can set it through | [worker/types.ts](../worker/types.ts), [worker/validation.ts](../worker/validation.ts), `PUT /api/saves/:id/locale` in [worker/index.ts](../worker/index.ts) |
| Language picker: title screen, game menu, Parent Console | [web/js/languagePicker.js](../web/js/languagePicker.js) |
| Writes and maintains one locale's overlays, UI catalog and manifest | [scripts/i18n-scaffold.mjs](../scripts/i18n-scaffold.mjs) |
| Translates the strings inside a trial's Python and proves it still grades (§5) | [scripts/i18n_trial_strings.py](../scripts/i18n_trial_strings.py), grading with [scripts/trial_runner.py](../scripts/trial_runner.py) |
| Marks `data-i18n` in the HTML and converts template-literal text in `web/js` | [scripts/i18n-extract.mjs](../scripts/i18n-extract.mjs) |
| Per-locale style guides & glossaries | [docs/i18n/de-style.md](i18n/de-style.md) |
| `npm run test:i18n` | [scripts/validate-i18n.mjs](../scripts/validate-i18n.mjs) |

To add, say, Spanish:

1. Run `node scripts/i18n-scaffold.mjs es`. It writes one overlay per content
   file under `content/i18n/es/`, the UI catalog `web/i18n/es.json`, and
   `content/i18n/es/manifest.json`. Every translatable string becomes an
   entry with its English beside an empty translation:

   ```json
   "realms/realm-01-meadow/name": { "src": "…", "en": "Whispering Meadow", "text": "" }
   ```

2. Fill in `text`. Partial is fine: an empty `text` falls back to English, per
   key. Entries marked `"commentsOnly": true` are starter code, where only the
   `#` comment lines may change. The strings inside each trial's Python (what
   it asks the child to print, its grader's messages) have their own table in
   `trialStrings`; see §5.
3. Run the scaffold again whenever English changes or after translating. It
   adds new strings, removes ones English dropped, keeps every translation,
   and rewrites the manifest to list only the files that hold one. Running it
   is always safe.
4. Run `npm run test:i18n`. A locale with files on disk is checked whether or
   not it has shipped, so a wrong code span or a translated frozen field fails
   while the language is still being written. Stale entries are the
   exception: they only fail once the language ships (see below).
5. To ship it, add `'es'` to `SUPPORTED_LOCALES` in **both** `web/js/i18n.js`
   and `worker/types.ts`, and a label to `LOCALE_LABELS`. `test:i18n` fails if
   the two lists disagree, because a hero could otherwise be set to a language
   the client cannot render. The language picker (section 4) appears on its
   own once there are two. Update `README.md` and `site/` in the same change.

**When English changes under a translation**, the scaffold keeps the
translation and marks the entry instead of discarding it:

```json
{ "src": "<old hash>", "en": "Whispering Meadows", "enBefore": "Whispering Meadow",
  "text": "Pradera Susurrante", "stale": true }
```

The runtime shows English for it until it is fixed. To fix one, update `text`,
delete the `"stale": true` line, and run `node scripts/i18n-scaffold.mjs es
--restamp`, which points `src` at the current English for every entry whose flag
was removed. `--check` changes nothing and exits 1 if any file is out of date.

`en`, `enBefore`, `stale` and `commentsOnly` are for people. `npm run
build:assets` strips them, along with empty and stale entries, so a scaffolded
locale that is 2.5 MB on disk ships as only its live translations.

Nothing needs a code change to add a language, and no locale can regress
English: every lookup falls back, and a missing or broken catalog boots in
English rather than failing.

### Converting prose out of web/js

Player-facing text in `web/js` falls into three shapes, and they need different
handling:

1. **A JS string literal** — `runBtn.textContent = '▶ Run Python Spell'`.
   Becomes `t('key')` directly.
2. **HTML text inside a template literal** — `` `<h2>Trial Complete!</h2>` ``.
   Becomes `` `<h2>${t('key')}</h2>` ``.
   `node scripts/i18n-extract.mjs --js web/js/<file>.js <namespace> --write`
   does these mechanically, but only where an element's whole content is one
   plain text node.
3. **A sentence split across markup or interpolation** —
   `` `You now have <strong>${n} Byte Shards</strong> to spend.` ``.
   These must become ONE key holding the markup and a `{placeholder}`, because
   a translator handed `You now have` and `to spend.` as separate keys cannot
   reorder them. The extractor deliberately skips them; a human groups them.

All three shapes are converted across **all of `web/js`**. The ratchet is down
to 80, and what it still counts is not player-facing text:

- `console.warn` / `console.error` diagnostics
- CSS selectors, class lists and inline style declarations
- cutscene `speaker` names ('Elder Ada', 'Lord Null', 'Pyria World Engine')
- the arena action trace (`move_down() -> BONK!`), which reads as program output
- the `'Error'` fallback for a Python error type, and the sandbox `errorMessage`
  values that `translateErrorForPip` replaces wholesale before a child sees them
- thrown `Error` messages that only fire on a programming mistake
  (`router.js`, `qr.js`)
- fragments my own scanner splits mid-quote, and the doc comments in
  `i18n.js` / `contentI18n.js` that quote example text

### A module-level const cannot hold translated text

`t()` has to run after `init()` settles the locale, so a translated string in a
module-level object freezes English at import time. Two of these came up:

- `VISUAL_ERA_LABELS` in `main.js` became a map of catalog **keys** plus a
  `visualEraLabel()` helper that resolves at the call site.
- `STORY_CUTSCENES` in `cutscene.js` became `getStoryCutscenes()`, a function
  that rebuilds the object per call. Its callers already read it fresh, and
  5 scenes with 22 beats is nothing to rebuild.
- `ERA_SEQUENCE` in `cutscene3d.js` and `PYTHON_FAMILIARITY_LEVELS` in
  `onboarding.js` keep their const shape but hold `labelKey` / `descriptionKey`
  style fields. `onboarding.js` adds `getFamiliarityLevels()` and resolves
  inside `getFamiliarityOption()`, so callers never see the raw keys.

Default parameter values are fine, because they are evaluated per call:
`title = t('boss.encounterTitle')` in `playCutscene()` works.

### A placeholder carries data, never words or markup

This is the rule that is easy to get wrong. Build the sentence in the catalog
and pass only values:

```js
// Wrong: "more" and the <strong> are built in JS, so no translation can reach
// them. The es test run rendered "1 more" in the middle of a Spanish sentence.
tPlural('egg.findMore', n, { more: `<strong>${n} more</strong>` })

// Right: the markup and the word live in the template.
tPlural('egg.findMore', n, { hints: bonusHints })
// 'egg.findMore.one': 'Find <strong>{count} more</strong> Easter Egg to …'
```

Markup inside a key is fine — these strings go through `innerHTML` already, and
`test:i18n` checks that a translation keeps the same `{placeholders}`.

**The ratchet counts all three shapes.** Getting that heuristic right took three
passes, and each one moved the number a long way:

| Heuristic | Reported |
| --- | --- |
| quoted JS literals only | 145 |
| plus HTML text in template literals | 338 |
| plus interpolated sentences | 423 |
| plus sentences containing inline markup (it rejected any string with `<`) | 465 |

If you change it again, expect another jump. What it counts now is: a string
whose words survive stripping `${...}` and `<...>`, that is not a CSS selector,
a class list, a style declaration or a bare call.

The other known gap is assertion messages inside `testCode`, which section 5
covers.

## 1. What there is to translate

Measured by classifying every string leaf in `content/` and every prose literal in
`web/`, `worker/`, and `site/`.

| Surface | Strings | Words | Files |
| --- | --- | --- | --- |
| Curriculum prose (titles, story, objectives, hints, choices, cutscenes, dragon dialogue, map labels) | 8,708 | ~101,000 | `content/eras/*.json` (4), `content/maps/*.json` (44), `content/game.json`, `content/catalog.json` |
| Code & program output (must **not** be translated wholesale) | 3,697 | ~57,000 | same files |
| Game UI chrome | ~440 | ~2,500 | `web/index.html`, `web/js/*.js` |
| Builder / Parent Console | ~350 | — | `web/builder/*`, `worker/console.ts` |
| Transactional email | ~55 | — | `worker/digest.ts`, `worker/welcomeEmail.ts` |
| Marketing site | ~350 | ~2,200 | `site/index.html`, `site/main.js` |

Content prose is the whole job; everything else is rounding error. The 630 trials
carry it: `storyPrompt` (17.3k words), `hints.tier1_nudge` (14.4k), `objective`
(13.5k), `hints.tier3_walkthrough` (8.9k), `hints.tier2_pattern` (6.6k),
`choices[].explanation` + `introChoice.choices[].explanation` (8.5k), `title`
(3.4k).

### The hard part: text that is also code

`content/eras/*.json` mixes prose with Python. These fields are **frozen** — a
translation must never touch them:

- `testCode` (614), `referenceSolution` (560), `expectOutput` (527)
- `starterCode.{explorer,standard,challenge}` (560 each) — except `#` comment lines
- `requiredConstructs` (1,995), `concepts` (1,545) — ids. `concepts` is
  player-visible, but both the trial modal
  ([modals.js:594](web/js/modals.js:594)) and the weekly digest
  ([digest.ts:338](worker/digest.ts:338)) already resolve the ids through
  `conceptProgression[].label` in `content/game.json`. Translate those 34 labels
  and 34 descriptions once; never touch the per-trial id arrays.
- `codeSnippet`, `fn`, `insert`, `example`, `functionCall` — API surface kids type

Prose also embeds code in backticks and Markdown bold:

> "In Python, text wrapped in quotes like `` `"Hello, Pyria!"` `` is called a
> **string** (`str` for short)."

The backticked spans are Python and must survive a translation byte-identical.

**`testCode` is the real blocker.** 487 of 538 `testCode` blobs carry a
kid-readable assertion message *and* compare against the expected English
output in the same blob:

```python
if _norm(_got) != _norm('Wake up, Spark!'):
    assert False, f"Expected 'Wake up, Spark!', got {_got!r} (check your spelling!)"
```

The message is prose a child reads often (every wrong answer); the literal is
grading data. And the lesson asks the child to print English. §5 translates
both, along with the rest of the trial's strings, through one table per trial.

## 2. Recommended shape: overlay catalogs, not forked content trees

Do **not** copy `content/` per locale. Store translations as overlays keyed by
stable content ids:

```
content/i18n/es/eras/era-01-8bit.json
content/i18n/es/maps/realm-01-meadow.json
content/i18n/es/game.json
content/i18n/es/catalog.json
```

```json
{
  "locale": "es",
  "sourceRev": "78ce70b",
  "entries": {
    "realm-01-meadow/trial-01-01/storyPrompt": {
      "src": "a3f91c2e8b04",
      "text": "¡Bienvenido a la Pradera Susurrante! En Python, el texto entre comillas como `\"Hello, Pyria!\"` ..."
    },
    "realm-01-meadow/trial-01-01/choices/a/explanation": { "src": "…", "text": "…" }
  }
}
```

Keys come from ids (`realm` id / `trial` id / field path), not array indices.
`choices[]` and `entities[]` have ids; `cutscenes.preBoss[]` does not, so it
falls back to an index. `src` is a truncated SHA-256 of the English string.

Why overlays:

- **`content/maps/` is 5.4 MB of tile data.** 164,555 of its 166,000-odd strings
  are tile ids on `layers.ground` / `layers.decor`; only ~1,800 are prose
  (`entities[].label` 1,241, `regions[].name` 308, `entities[].title`/`message`
  88 each, `name` 44). A forked tree would duplicate all of it per locale.
- **Drift detection.** When English is edited, `src` stops matching and CI can
  report the entry stale and fall back to English for that key. With 630 trials
  under active authoring, forked copies would drift silently.
- **The existing tooling keeps working.** `npm run test:content`,
  `npm run test:text`, and `npm run review:curriculum` all read `content/` as
  the single English source of truth. A translation PR touches only
  `content/i18n/`, so none of them need to learn about locales.

Runtime merge in [api.js:329](web/js/api.js:329):

```js
export async function fetchEra(eraId, locale = getLocale()) {
  const base = await requestJson(`/content/eras/${encodeURIComponent(eraId)}.json`);
  if (locale === 'en') return base;
  const overlay = await requestJson(`/content/i18n/${locale}/eras/${eraId}.json`)
    .catch(() => null);
  return overlay ? applyOverlay(base, overlay) : base;
}
```

Same for [fetchMap](web/js/api.js:333). English stays cached once; the overlay
adds roughly 200–300 KB gzipped per era. `scripts/build-assets.mjs` already
copies all of `content/` to `dist/assets/content/`, so no build change is needed.

Per-key fallback means a locale can ship at any coverage.

## 3. UI chrome

- `web/i18n/en.json` plus one file per locale, flat keys (`title.signIn`,
  `modal.trial.challenge`, `pip.error.attributeError`).
- New `web/js/i18n.js` exporting `t(key, vars)` with `{name}` interpolation and
  `Intl.PluralRules` for counts.
- `web/index.html` gets `data-i18n="key"` and `data-i18n-attr="title:key"`
  attributes, hydrated on boot. No inline `<script>`, so `site/_headers`-style
  CSP stays satisfied.
- Generate `en.json` once with an extraction script, then replace the literals
  with `t()` calls. Side win: `npm run test:text` can then lint `web/i18n/en.json`
  directly instead of regex-hunting prose across 29,455 lines of JS.

**Pip's error translator** ([pyRunner.js:37](web/js/pyRunner.js:37)
`translateErrorForPip`) builds messages by string concatenation. It must become
catalog templates — `pip.error.attributeError` with `{objType}`, `{attrName}`,
`{line}`. Its assertions in `web/js/pyRunner.test.mjs` are English; pin those
tests to `locale: 'en'`.

`web/py-sandbox.html` Python-shim prose lives under `sandbox.*` keys in
[web/i18n/en.js](../web/i18n/en.js). `getSandboxMessages()` in
[web/js/pyRunner.js](../web/js/pyRunner.js) attaches the active locale's map
to every sandbox run payload, while `web/py-sandbox.html` keeps safe English
defaults for standalone fallback runs (plus a structured `budgetError` payload
for Bram's Workshop shard shortages). `npm run test:i18n` verifies every
`sandbox.*` key used in `web/py-sandbox.html` exists in `web/i18n/en.js`.

## 4. Locale selection and persistence

Resolution order when the game starts: `?lang=` → the hero's saved preference
→ this device (`localStorage`) → `navigator.languages` → `en`.

**The picker** ([web/js/languagePicker.js](../web/js/languagePicker.js)) appears
on the title screen and in the game menu, and as a per-hero **Language** field
in the Parent Console next to difficulty and hints. All three hide themselves
while `SUPPORTED_LOCALES` holds one language, so nothing shows until a second
one ships. Each language is named in its own language (`LOCALE_LABELS`).

Choosing a language reloads the page rather than re-rendering in place: text
comes from many places that each read the locale once (static markup, cached
era and map overlays, the localized config, open modals), and a reload is the
one switch that cannot leave half the screen in the old language. Because of
the resolution order, where the choice is stored matters:

- It is always stored on the device. For a guest that is the whole story.
- For a cloud hero it is also saved on the hero through
  `PUT /api/saves/:id/locale`, before the reload. Otherwise the hero's older
  preference would win on the next load and undo the choice. This is the one
  preference a hero may set for itself, and the route reads only `locale`, so
  difficulty and hints stay with a parent. If the save fails, nothing reloads.
- `?lang=` is dropped from the URL before reloading, since it would win too.

In the Parent Console, **Device default** sends `locale: null`, which clears a
saved language so the hero or browser chooses again. Preferences merge, so
leaving the field out would keep the old value.

`locale` lives in `SavePreferences` ([worker/types.ts](../worker/types.ts)),
is validated against `SUPPORTED_LOCALES` in
[validatePreferences](../worker/validation.ts), and is read back by
`parsePreferencesJson` in [worker/db.ts](../worker/db.ts). Until the picker
landed, that reader did not know the field: a saved language was dropped on
every read, so `/api/config` never returned it, and the next preference update
wrote it away.

Set `document.documentElement.lang` on switch (`setLocale()` does this).

Digest and welcome emails will need to read the hero's locale and a
server-side catalog (a plain TS object keyed the same way) in
`worker/digest.ts` and `worker/welcomeEmail.ts`.

## 5. Trial strings: translating what a trial asks the child to print

A Spanish trial should ask the child to print Spanish. That text lives in the
trial's Python: the reference solution prints it, `testCode` compares against
it, variants feed it in and expect it back, the grader's messages quote it. So
the strings are translated, and the code is rewritten to match and graded again.

**The table.** The scaffold lists each trial's strings in its era overlay,
keyed by the English string itself:

```json
"trialStrings": {
  "trial-16-09-r6": { "strings": {
    "SOLD OUT": { "kind": "printed", "text": "AGOTADO" },
    "rope":     { "kind": "value",   "text": "cuerda" },
    "price should be SOLD OUT for boots, but it is {0}.":
      { "kind": "message", "template": true,
        "text": "el precio debería ser AGOTADO para botas, pero es {0}." }
  } }
}
```

- `printed` strings appear in code the child sees or in what it prints.
  `message` strings are the grader talking after a wrong answer. `value`
  strings are data only the grader sees; translate one when it must match a
  translated string, or leave it.
- An empty `text` keeps the English string. Strings with no letters, and
  `True` / `False` / `None` (what Python prints for those), are never listed.
- An f-string is one entry, a `template`: its `{expressions}` show as `{0}`,
  `{1}`, and the translation must keep exactly those, in any order. Literal
  braces are written `{{` `}}`.
- A translation outlives code edits for as long as its English string is still
  in the trial. When the string goes, the translation moves to the trial's
  `unused` list and comes back if the string does.

**Generating the code.** From the table,
[scripts/i18n_trial_strings.py](../scripts/i18n_trial_strings.py) renames every
string in every code field of the trial (reference solution, `testCode`,
starter code, snippets, quiz choices, mock inputs, variant inputs), using
Python's tokenizer and parser so identifiers and structure never change. It
then reruns the translated reference solution to recompute each variant's
expected result, because slicing, `len()` and sorting depend on the letters,
and grades the result with [scripts/trial_runner.py](../scripts/trial_runner.py),
the same runner `npm run test:content` uses on English. The output is stored
in the overlay as `trialCode`, which is what ships; the tables are stripped by
the asset build. The scaffold regenerates it on every run and lists any trial
whose table does not work, which then has no `trialCode`.

Checked against the curriculum by translating every listed string with ROT13
(which keeps lengths, joins and case): regular trials and all 44 boss battles
still grade. A real translation can break a trial where ROT13 cannot, such as code
that adds `"Hello, "` and a name; the generator reports those and the
translator adjusts the strings.

**At run time** a translated trial is all or nothing. Its `trialCode` applies
only while the English code it came from is unchanged (`src` hashes it) and
every prose string in the trial has a current translation. Otherwise the whole
trial, prose included, plays in English, because Spanish instructions over
English grading, or the reverse, would ask for words the grader does not take.

**Prose must agree with the code.** In a trial with translated strings, a
backtick span quoting one must quote the translation:
`` `print("SOLD OUT")` `` becomes `` `print("AGOTADO")` ``. And a grader
message left in English that names a translated value fails, since it would
tell the child to print the old word.

**Boss battles** (`type: "boss_battle"`) use the same `trialStrings` / `trialCode`
mechanism: phase code (`starterCode`, `referenceSolution`, `testCode`), phase
hints, phase `variants`, `arena` starting values (`envVars`, `shield`, `rune`),
and `skillRecap.items[].example` snippets are rewritten and graded via
`trial_runner.run_boss_phase`, while arena tile grids, switch IDs, and
arena protocol keys/verbs (`spellsOnPad`, `switches`, movement/hazard directions)
stay frozen.

`starterCode` comments are translated in the ordinary entries, guarded by a
check that stripping comments from the translation yields code byte-identical
to English. When a trial also has translated strings, the generator works from
the translated comments, so the starter code that ships carries both.

## 6. CI: a new `npm run test:i18n`

For every locale with files on disk, whether or not it has shipped, fail on:

- **Stale entries**, for a shipped locale only — `src` hash no longer matches
  the English string, or the scaffold marked it `stale`. For a locale still
  being translated these are reported, not failed, so editing English does not
  turn CI red on unrelated work; the runtime shows English for them either way.
  This covers the UI catalog too, whose entries carry `src` hashes like the
  content overlays.
- **Frozen-field violations** — any overlay key pointing at `testCode`,
  `expectOutput`, `referenceSolution`, `requiredConstructs`, `concepts`, `fn`,
  `insert`, `codeSnippet`, `example`.
- **Markup & whitespace parity** — the multiset of `` `backtick` `` spans,
  `**bold**` markers, `{placeholder}` names, `\n` counts, inline HTML tags in UI
  catalogs (`<strong>`, `<code>`, `<br>`, balanced open/close tags), and leading
  or trailing horizontal whitespace (such as `" on line {line}"`) must match
  the English string exactly, except that a backtick span quoting a translated
  trial string uses the translation.
- **Orphan keys** — keys pointing at content that no longer exists.
- **Trial strings** (§5) — each trial's `trialCode` must be exactly what its
  table generates, and must still grade; a broken template or a table that
  breaks grading fails for any locale. Code generated from older English is
  stale (fails only once shipped), as is a translated trial missing some of its
  prose. Backtick spans must quote translated strings, and an English grader
  message may not name a translated value.
- **Manifest drift** — the manifest must list exactly the overlays holding a
  live translation.
- **Two copies of the runtime** — every module must import `i18n.js` and
  `contentI18n.js` under the same `?v=` URL. A second URL loads a second copy
  with its own active locale, so switching language would reach only some
  modules.
- **Coverage** — report percent per surface; gate the language picker on a
  threshold (suggest ≥95% of era prose) rather than requiring 100%.

It also checks how `web/js` calls `t()` and `tPlural()`, in
[scripts/i18n-code-checks.mjs](../scripts/i18n-code-checks.mjs), with tests in
[scripts/i18n-code-checks.test.mjs](../scripts/i18n-code-checks.test.mjs). It
fails when a call does not reach the `i18n.js` import, runs at module scope,
names a missing key, or passes values that do not match the text's
`{placeholders}`, and when modules import `i18n.js` under different `?v=` tags.
Two of these shipped as crashes (a missing import, then a parameter named `t`
hiding the import) before the checks existed. CI runs `test:i18n` in the web
job and before every deploy.

`npm run test:text` stays English-only. Rule 0 in
`.agents/rules/lesson-authoring.md` does not transfer: the em-dash ban, the
British-spelling list, and the jargon list are all facts about English. Each
locale needs its own style guide and its own lint list — Spanish has no
colour/color problem but does need a tú/usted decision and a ruling on
*string* vs *cadena* (recommend keeping Python terms in English inside backticks
and glossing them in the target language, which is what the English copy already
does with `str`).

## 7. First language and scope

Ship one language end to end before adding more. Recommend **Spanish**:

- In scope: curriculum prose (§2), game UI chrome & sandbox messages (§3), locale plumbing (§4), CI (§6), boss battle strings (§5).
- Out of scope for v1: `site/` marketing page, Parent Console, emails, and `web/builder/`.

Avoid CJK and RTL in v1. Text is drawn into canvas in places
([bossArena.js:861](web/js/bossArena.js:861) uses `bold 11px ui-monospace`), the
8-bit and 16-bit renderers lean on narrow bitmap-ish type, and RTL would need
real layout work across `web/css/`. Latin-script locales (es, fr, pt-BR, de) need
none of that — only room for longer strings, since German and French run
20–30% longer than English and the HUD and trial modal are already tight.

## 8. Effort

| Phase | Work | Estimate |
| --- | --- | --- |
| 0 | ~~i18n runtime, locale resolution, overlay loader, `locale` preference, `test:i18n`~~ | **done** |
| 1 | ~~all player-facing text in `web/index.html` and `web/js` into the catalog, `translateErrorForPip` templated, `starterCode` comment rule~~ | **done** |
| 2 | First language end to end: ~~scaffold tool~~ and ~~language picker~~ (done), then a Spanish style guide and glossary, then translating ~110k words. The machine pass is cheap; native review of 629 trials holding the ~10-year-old register is the real cost | 45–90 h of review per language |
| 3 | ~~translate the strings inside trial code (§5)~~ tooling **done** (including boss battles); filling the tables adds roughly 30–40% to the translation of a trial | — |

Phases 0 and 1 are the ones worth doing first — they are the part that does not
have to be redone per language.

## 9. Docs

`AGENTS.md` now lists `npm run test:i18n` and points at this file for the
authoring rules.

`README.md`, `site/index.html`, and `site/README.md` are deliberately unchanged.
They describe what a player gets, and today that is still English only: there is
no language picker and `SUPPORTED_LOCALES` is `['en']`. They need updating in the
same change that ships the first language, along with a per-locale style guide
under `docs/i18n/` (see [docs/i18n/de-style.md](i18n/de-style.md) for German),
since `.agents/rules/lesson-authoring.md` Rule 0 is English-specific.
