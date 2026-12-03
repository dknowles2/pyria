# German Style Guide & Glossary (`de`)

This guide keeps the German translation of **Pyria: Return of the Bits** consistent, natural, and fun to read for players around **10 years old**. It complements `.agents/rules/lesson-authoring.md` (whose Rule 0 covers English source prose) and the technical rules in [docs/translation-support.md](../translation-support.md).

## 1. Tone & Audience (~10 Years Old)

- **Always use informal *du* (`du`, `dich`, `dir`, `dein`)** when addressing the hero/player—in trials, hints, dragon dialogue, HUD tooltips, and workshop messages. Only address parents formally (*Sie*) if a parent-only notice explicitly speaks to adults.
- **Warm, plain, direct German**: Write short, clear sentences with everyday words (`ausprobieren`, `zurückgeben`, `speichern`, `Fehler`) instead of stiff textbook phrasing (`iterieren`, `konkatenieren`, `instanziieren`, `Deklaration`).
- **Explain concepts concretely**: Just like English source text avoids CS jargon, explain what the code *does* step by step rather than dropping academic terms. Keep sentences active and encouraging, never preachy or overexcited.
- **Natural German word order**: Do not mirror English clause order literally. If a `{where}` placeholder (e.g. ` in Zeile 3`) fits better at the start or middle of a German sentence than at the end, move the placeholder there.

## 2. Frozen Names & German Genitive

Character, dragon, and NPC names are **frozen in English** across all translations so dialogue matches in-world sprites and graded trial outputs (`"SPARK FREE!"` is translated separately via `trialStrings`, while character `name` fields stay verbatim).

Keep these names exact:

- **Main cast**: `Pip`, `Ada` (in `Älteste Ada`), `Bram` (in `Bram der Tüftler`), `Lord Null`
- **Era 1 dragons**: `Spark`, `Pebble`, `Emberwing`, `Glacier`, `Bramble`, `Mire`, `Gale`, `Nova`
- *(Keep Era 2–4 dragon names and boss names verbatim as well.)*

**German genitive without apostrophe**:

- Append `-s` directly to names—**never** write English `'s`:
  - `Sparks`, `Brams`, `Nulls`, `Pips`, `Adas` (e.g. `Brams Werkstatt`, `Nulls Pixel-Zitadelle`, `Sparks Feuerfunke`).
- If a frozen name ends in an *s* sound (`-s`, `-ß`, `-x`, `-z`), either use an apostrophe after the name (`Chronis’ Tor`) or `von` (`das Tor von Chronis`).

## 3. Code, Keywords, and Concept Terms

- **Keep all Python syntax, identifiers, and operators verbatim**:
  - Keywords, operators & built-ins: `if`, `elif`, `else`, `and`, `or`, `not`, `True`, `False`, `None`, `for`, `while`, `def`, `class`, `return`, `import`, `in`, `say`, `print`, `input`, `len`, `range`, etc. (plus operators like `==`, `!=`, `<=`, `>=`, `+=`).
  - Pre-defined function names, variable names, object names, and data keys inside `starterCode` or backticks stay exact unless listed in the trial's `trialStrings` table.
- **Keep core code terms recognizable**:
  - Use **`String`** (der String) and **`Variable`** (die Variable) rather than awkward literal translations like `Zeichenkette` in kid-facing explanations; introduce them simply on first contact (e.g. „ein Text (`String`)“).
  - Likewise keep **`List`** / **Liste**, **`Dict`** / **Wörterbuch** concise and consistent with the backticked Python keyword/type.
- **Translate `#` comments and `trialStrings` only**:
  - In `starterCode`, only `#` comments are translatable (`npm run test:i18n` rejects any edit to code outside `#` comments).
  - For trials and boss battles, translate human-readable output/comparison literals and `#` comments inside each trial's `trialStrings` table, then run `node scripts/i18n-scaffold.mjs de` so `scripts/trial_runner.py` verifies every variant still passes. Keep non-human-facing protocol strings untouched (`scripts/i18n_trial_strings.py` filters them out automatically).

## 4. Markup, Placeholders & Whitespace Rules

`npm run test:i18n` enforces strict structural parity on every entry:

- Preserve all `` `code` `` backtick spans (unless quoting a translated trial string), `**bold**` pairs, `{placeholder}` names, and `\n` line counts.
- Preserve inline HTML tags in UI catalog entries (`<strong>`, `<code>`, `<br>`, etc.)—both the tag set and nesting balance must match English.
- Preserve intentional leading or trailing horizontal spaces (for example `pip.where`: `" in Zeile {line}"` matching `" on line {line}"`, with leading space included).

## 5. Established Glossary

### Core Game & UI Terms

| English | German (`de`) | Notes |
| --- | --- | --- |
| Elder Ada | Älteste Ada | |
| Bram the Tinkerer | Bram der Tüftler | |
| Bram's Workshop | Brams Werkstatt | No apostrophe |
| Code-Tamer | Code-Zähmer | Masc./neutral hero title |
| Logic Vault | Logik-Gewölbe | |
| Skill Rune | Übungsrune | Also plural: `Übungsrunen` |
| Secret Rune | Geheimrune | Also plural: `Geheimrunen` |
| Trial | Prüfung | Trial modal / overworld gate |
| Byte Shards | Byte-Splitter | Singular/plural same form (`1 Byte-Splitter`, `10 Byte-Splitter`) |
| Hero Forge | Helden-Schmiede | Character creation Forge |
| Hero Code | Helden-Code | |
| Parent Console | Eltern-Konsole | |

### Era 1 Realm Names (`content/eras/01-bits.json`)

| Realm ID | English | German (`de`) | Dragon Guardian |
| --- | --- | --- | --- |
| `realm-01-meadow` | Whispering Meadow | Flüsterwiese | `Spark` |
| `realm-02-ruins` | Mossy Ruins | Moosruinen | `Pebble` |
| `realm-03-cavern` | Cinder Cavern | Gluthöhle | `Emberwing` |
| `realm-04-hollow` | Frostbite Hollow | Frostbiss-Senke | `Glacier` |
| `realm-05-woods` | Echo Woods | Echowald | `Bramble` |
| `realm-06-crypt` | Sunken Crypt | Versunkene Gruft | `Mire` |
| `realm-07-keep` | Obsidian Keep | Obsidianburg | `Gale` |
| `realm-08-citadel` | Null's Pixel Citadel | Nulls Pixel-Zitadelle | `Nova` |

## 6. Workflow Reminder

1. Refresh overlay files after pulling `main`: `node scripts/i18n-scaffold.mjs de`
2. Translate UI entries (`web/i18n/de.json`, including `sandbox.*`) and content overlays (`content/i18n/de/**/*.json`, including boss battle `trialStrings`).
3. Re-run `node scripts/i18n-scaffold.mjs de` so generated `trialCode` and `manifest.json` stay in sync, and check with `npm run test:i18n`.
4. After retranslating a `stale: true` entry, delete `"stale": true` and run `node scripts/i18n-scaffold.mjs de --restamp`.
