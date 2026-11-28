---
trigger: glob
globs: "**/content/eras/*.json, **/content/schema.json, **/content/game.json, **/content/maps/*.json, **/web/js/*.js, **/web/index.html"
description: Pedagogical and authoring rules for creating or editing Pyria lessons and trials
---

# Pyria Lesson & Trial Authoring Rules

Follow these rules whenever creating new lessons/trials or editing existing ones in `content/eras/*.json`. Rule 0 and sections 9-10 also cover `content/game.json`, `content/maps/*.json`, and the game's own copy in `web/js`. Target audience: ~10-year-old beginners learning Python step by step.

## 0. Plain English for 10-Year-Olds (No AI/Claude-Style Prose or Weird Jargon)
Rule 0 covers **everything a child reads**, not only lesson JSON:
- `content/eras/*.json`: `storyPrompt`, `objective`, `bugSummary`, `introChoice.*`, `choices[].label`, `choices[].explanation`, `hints.*`, `storyIntro`, `storyOutro`, `dragon.rescueDialogue`, `cutscenes.*`, `bonusKitReward.description`, and trial/realm `title`s.
- `content/game.json`: including every `conceptProgression[].label`, which the game shows as a pill on the trial modal and the weekly parent digest prints by name.
- `content/maps/*.json`: region names, entity labels, and easter-egg titles and messages, which appear on the overworld.
- `web/js/*.js` and `web/index.html`: the game's own UI copy, cutscene narration, and Pip's hints and error translations.

That last bullet is the one that gets missed. The rule-0 rewrite in #153 covered the content JSON only, so 42 violations sat in `web/js` for two more PRs, including the fix-the-bug prompt shown on *every* `fix_bug` trial. Treat a string literal in `web/js` as lesson copy.

All of it **must** read like plain, natural English written for a 10-year-old:
- **Short, clear sentences and everyday words**: Sound warm, encouraging, and direct, like a good kids' RPG, not an overcaffeinated chatbot or a CS textbook.
- **No AI / Claude-style mannered prose**:
  - **No em-dashes (`—`)** in player-facing lesson text. Use periods, commas, or colons instead.
  - **No purple prose or overly fancy words** (avoid *sabotaged*, *diorama*, *isometric*, *Gouraud-shaded*, *cascading*, *coral fronds*, *sea-lanes*, *shimmering*, *gleaming*, *woven from*, *Cistern Gate*, *silent rune cage*). Use simple, vivid words (*broke*, *messed up*, *3D blocks*, *waterfalls*, *glowing*, *stone gate*).
  - **No cheesy sound-effect openers or all-caps hype** (avoid *"Splash-sparkle!"*, *"Squawk-roar!"*, *"Clink-whirrr!"*, *"RUMBLE-CRUNCH!"*, *"Bzzzt—"*, *"BOOM!"*, *"WOOHOO!"*, *"IMPOSSIBLE!!"*, *"CRISP SHADING!"*).
  - **No canned template openers** (avoid *"In [Realm], try this new power!"*, *"Put your new skill into action!"*, *"Keep pushing deeper into..."*).
- **No unexplained coding jargon**:
  - Avoid words like *syntax*, *snippet*, *parameter*, *argument*, *attribute*, *method*, *override*, *subclass*, *superclass*, *iterate/iterating*, *concatenate*, *invoke*, *negate*, *immutable*, *mutable*, *deduplicate*, *invariant*, *runtime exception*, *zero-based index*, *expression*, *comprehension*, *data structures*.
  - Whenever a real Python concept is taught, explain it in concrete, everyday terms (e.g., *text* for string, *named box* for variable, *inputs* for parameters/arguments, *position number starting at 0* for index, *locked list in `()`* for tuple, *split into separate variables* for unpack, *blueprint* for class, *action inside a class* for method, *safety net that catches errors* for `try`/`except`, *tiny one-line rule* for `lambda`).
- **Keep `storyPrompt` and `objective` distinct**: `storyPrompt` briefly sets the scene and explains any new idea in plain words; `objective` is a short, crystal-clear task. Never copy-paste `objective` into `storyPrompt`.

### What rule 0 does *not* ban
- **Capitals inside a program's own output.** `print("GATE OPEN!")`, `shout("FIRE!")`, and the multiple-choice answers that quote them are the *program* speaking, and are often the whole point of the trial. Rule 0 bans hype in narration (`WOOHOO!!`, `IMPOSSIBLE!!`, `Splash-sparkle!`), not every capital letter.
- **A banned word inside backticks when it is a literal Python name the player types** (`` `object has no attribute` `` quoting CPython's own error, a CSS class name in the UI). Jargon is banned in prose, where the child has to understand it. Outside backticks, the word needs explaining; inside, it needs to match what Python actually prints.

### Rewording Pip is a code change
Pip's hints and error translations live in `web/js/pyRunner.js`, and `web/js/pyRunner.test.mjs` asserts on their wording. Before rewording any of them, grep `web/js/*.test.mjs` for the phrase. Keep the concrete code shape a hint demonstrates (`def roar(self, ...)`, not an abstract description of it): the shape is the teaching, and a test pins it.

## 1. One Concept at a Time + Repetition Before Combining
- **Never introduce two brand-new concepts in the same trial** (e.g., never introduce `*` multiplication and `True`/`False` Booleans together, or variable addition and `str()` together). Teach each new concept in its own focused trial first.
- **Repeat before combining**: Give players multiple low-stakes repetitions of core fundamentals (strings vs. variables, 4-space indentation, plain `if`, `==`, `<=`/`>=`, `for` loops) before combining them into multi-step or capstone trials. Aim for **8–10 main trials per Realm** in early eras.
- Whenever a lesson introduces a **new Python concept, operator, method, data type, or syntax**, teach it via a multiple-choice question **before** asking the player to write code for it:
  - Use either a standalone `trialType: "multiple_choice"` trial (e.g., Trial 1 of a Realm), OR
  - A Step 1 `introChoice` object on the `code` or `fix_bug` trial where the concept debuts (Step 1: Predict & Choose → Step 2: Code It in the same modal, preserving realm maps and gate chains).

## 2. Never Assume Prior Knowledge of Data Types or Jargon
- Explicitly define every Python data type in plain, kid-friendly language with concrete examples and contrasts **before** asking the player to use or convert it:
  - **String (`str`)**: text wrapped in quotes (e.g., `"Hello"`, `"5"`).
  - **Integer (`int`)**: a whole number with **no decimal point** and no quotes (e.g., `0`, `6`, `10`, `-3`). Always connect `int()` → *integer (whole number)*.
  - **Float (`float`)**: a number **with a decimal point** (e.g., `2.5`, `0.5`), contrasted with integers and strings.
  - **Boolean (`bool`)**: a yes/no truth value—only `True` or `False` (capitalized, no quotes).
  - **List (`list`)**, **Dictionary (`dict`)**, **Tuple (`tuple`)**, **Set (`set`)**, **Class / Object**: define what each holds, its bracket syntax (`[]`, `{}`, `()`), and how it differs from previously learned types.
- Introduce comparison operators (`>`, `<`, `==`) and `=` (store) vs `==` (compare) explicitly before expecting players to write conditionals.

## 3. Multiple-Choice Quality & Wrong-Choice Feedback
- **No untaught concepts in distractors**: Wrong answer choices must only test rules/concepts already introduced. Never sneak an untaught syntax trap (e.g., `=` vs `==` before equality is taught) into a distractor.
- **Specific explanation on every choice**: Every choice (`a`–`d`) in both standalone `multiple_choice` trials and `introChoice` warm-ups **must** include a friendly, specific `explanation` stating *why* that choice is right or wrong.
- **Balance correct answers**: Distribute `correctChoiceId` across `a`, `b`, `c`, and `d` rather than putting the right answer in the same slot repeatedly.

## 4. Scaffold `starterCode.standard` to Focus on the New Concept
- In **non-boss `code` trials** (Trials 1–5), do **not** force players in Standard mode to retype boilerplate setup or author an entire multi-branch/multi-class structure on their very first try:
  - When teaching a new branch or piece (e.g., adding `else:` to an `if`, adding `elif:` between `if` and `else:`, adding a method to a class, overriding a method on a subclass), pre-provide the surrounding/base structure in `starterCode.standard`.
  - When an objective starts with *"Given `items = [...]`..."*, pre-provide those input variables in `starterCode.standard`.
- Keep `starterCode.challenge` blank (`""`) for players who want from-scratch mastery, and keep Boss `#6` trials as un-scaffolded capstones.
- Verify that `starterCode.standard` never passes the trial (`testCode` + `requiredConstructs` + `variants`) before the player edits it.

## 5. Clear, Condition-First, Explicit-Variable Objectives
- **Condition first**: Always state conditions before actions in Python's natural order (`If <condition>, ...; otherwise, ...`). Avoid backwards phrasing like `"set X to Y if Z"`.
- **Be explicit about variables**: Name variables clearly with backticks and explicit verbs (*"create the variable \`crystals\`"*, *"store 'OPEN' in the variable \`gate_status\`"*, *"update the variable \`door\` to 'OPEN'"*) instead of ambiguous `"set X to Y"`.
- **Keep Challenge Mode spoiler-free**: Avoid putting full code lines or `=`/`>=` syntax inside backticks in `objective` unless needed, so Challenge Mode can display clean English goals without hiding them.

## 6. Hints & Worked Examples
- Provide all 3 progressive hint tiers (`tier1_nudge`, `tier2_pattern`, `tier3_walkthrough`) plus a clean, idiomatic `referenceSolution`.
- Remember that when a player exhausts all hints in Explorer or Standard mode, Pip offers **Pip's Worked Example** using `referenceSolution` (or the correct choice + explanation for MC trials)—so keep `referenceSolution` concise, clean, and easy for a beginner to read.
- **Keep the three tiers strictly progressive — each must add information the previous one withheld:**
  - `tier1_nudge` is **conceptual**: name the idea, operator, or method and point at the line to look at, but *without* the literal arguments. Write *"Use `.append(...)` to add the pearl onto the end of `bag`"*, not *"Call `bag.append("pearl")`"* — the latter is more specific than Tier 2 and inverts the progression.
  - `tier2_pattern` is the **shape** of the answer, with `<named_placeholder>` standing in for whatever the player still has to work out. Never paste the finished line: if the player supplies the index, write `first = crystals[<index>]`; if they supply the separator, write `clean = raw.replace("<old>", "<new>")`.
  - `tier3_walkthrough` is the only tier that gives the **exact code or answer**. For an MC trial it names the option *and* the reason: *"Tap Option B (`opal`). Position `-1` always grabs the very last item."*
- **An MC `tier2_pattern` must not state the answer.** Explain the rule that decides it instead: *"Compare 12, 45, and 29: `max()` returns the largest, `min()` the smallest, `sum()` the total."* leaves the player to pick, whereas *"the smallest is 3"* makes Tier 3 redundant.
- **Never write a filler hint.** A nudge that would fit any trial (*"Double-check your indentation and variable names!"*, *"Combine everything you learned in this realm!"*, *"Trace it carefully!"*) is not a hint; and never send the player to a different difficulty mode for help.

## 7. `concepts` Must Be Demonstrated by the Trial's Own Code
Every entry in a trial's `concepts` array is player-visible: the game renders it as a pill on the trial modal, one of them drives the indentation tip, and `worker/digest.ts` turns it into the concept names in the **weekly parent digest email**. A tag that the trial does not teach tells a parent their child practiced something they never saw.

- **Tag what the trial's code actually does**, not the realm's theme or the era's headline concept. A `sorted(stars, key=lambda s: s.distance)` trial is `sorting_lambdas`, not `classes_intro`, however many classes surround it in the realm.
- `npm run test:content` now **enforces this**: `CONCEPT_SIGNATURES` in `scripts/validate-content.mjs` detects 23 concepts in the trial's `referenceSolution`/`testCode` AST, and a tag it cannot find fails with `concepts [...] are not demonstrated by its code`. A concept not in that table is unchecked, so add a signature when you add a concept.
- **Do not derive tags from `requiredConstructs`.** Every class action contains a `def`, so a `def`-token rule would tag all of era 4 with `functions_def`. Tags describe the subject of the trial; `requiredConstructs` describes the tokens the player must type.
- When removing an unbacked tag would leave a trial with **no** tag, or with none naming its real subject, add the tag that does. `trial-16-06-04c` teaches `input()`, so it is `['function_calls', 'variables']`, not empty.
- `conceptProgression[].minEra` and `maxBasicRealm` are **advisory only**. Nothing enforces them; `compute_concept_warnings` in `server/app.py` surfaces them as warnings in the local authoring server. Do not assume a violation would have been caught.

## 8. Shard Rewards and Boss Identity
- **A realm's numbered trials rise across the realm**, and its boss is worth more than every other trial in that realm.
- **Boss rewards never fall as realms advance.** Read the order from the era file, not the realm id: era 3 runs highlands, foundry, caverns, archives, bastion, citadel, so its boss curve is 150, 160, 170, 175, 180, 190.
- **Lettered drill trials (`-04b`, `-04c`) sit near the era's floor**, well below their realm's band, because they are extra repetitions of one small idea. Era floors run roughly 35-40, 45-55, 60, and 70.
- **A realm inserted mid-era must be re-scaled to its new neighbors.** Copying a realm's rewards from elsewhere in the curriculum is how four realms ended up paying whole-realm trials out of the drill band, with bosses worth less than the realm before them.
- Sanity-check totals against the shop: `content/catalog.json`'s priciest item is far below one realm's payout, so rewards are pacing signals, not a currency to balance.
- **A realm's boss is `realm.cutscenes.bossTrialId`.** Never infer it from the trial id's suffix. `-06` stopped being the last trial once realms grew drills and bonus trials, and the validator's old `id.endsWith('-06')` test got four realms backwards both ways: each real `-07` boss escaped the "a boss must not debut a new concept" check entirely, while the ordinary `-06` before it was held to the boss standard and kept out of `seen_features`. The validator now reads `bossTrialId` and fails a realm that lacks it or points it at a trial that is not its own.

## 9. A Trial Title Appears on the Overworld Too
Each trial has a marker in `content/maps/<realm>.json` carrying a player-visible `label`, linked by `refId`. Retitling a trial without updating its marker leaves the map and the trial disagreeing: #153's retitling left 21 markers still reading `Add a Method to a Class`, `Deduplicate Crystal Shards`, and `Override a Method` after the trials themselves had moved on.

- **After retitling a trial, update the marker whose `refId` is that trial**, and copy the new title rather than inventing a second wording.
- **Do not blanket-sync labels to titles.** Around 146 markers differ from their trial's title on purpose, because they are places: `Broken Meadow Bridge (Trial 1.2)`, `Password Statues (Trial 1.1)`. Sync only a label that is a stale copy of an old title.
- **Renaming a realm changes labels, never ids.** `realm-64-02-courtyard` kept its id when its name changed. Check for labels copied between maps while you are there: the workshop map held ten labels belonging to the courtyard.

## 10. Editing These Files Safely
- `content/eras/*.json` and `content/game.json` round-trip byte-stable through `json.dumps(data, indent=2, ensure_ascii=False) + "\n"`, so a script may rewrite them wholesale.
- `content/maps/*.json` do **not** (their arrays are compact), so edit them as text and never reserialize them.
- `assets/world/maps_bundle.js` is a derived copy of the maps read only by `assets/world/preview.html`; the game fetches `content/maps` directly. `assets/tilesets/build_tilesets.py` now bundles only two of the 36 maps, so regenerating it would discard the rest. Patch it in place, or leave it.

## 11. Skill Runes (Repetition Before the Boss)
Every realm has **6 Skill Runes**: optional practice challenges on the realm map. A realm's boss trial stays locked until the player has solved `realm.skillRunesRequired` of them (2 everywhere today).

- **A Skill Rune is a trial with `skillRuneFor`**, the id of the earlier lesson it repeats. Its id ends in `-r<number>` (`trial-04-r1`, `trial-16-03-r2`), its title starts with `Skill Rune: `, and it sits at the end of the realm's `trials` list, after the bonus.
- **It teaches nothing new.** Same skill as its source lesson, new situation: different story, names, values, and output. No `introChoice`, no `multiple_choice`. `npm run test:content` fails a rune that uses anything the player had not seen by the time its source lesson was solved.
- **About the same difficulty as the source lesson**, at the era's drill floor for shards (35, 45, 60, 70 for eras 1-4).
- **Map marker:** one `skill_rune` entity per rune in `content/maps/<realm>.json`, with `refId` = the rune, `requiredTrialId` = its source lesson, `label` = the rune's title, on a free walkable tile near the source lesson's marker. The marker unlocks when the source lesson is solved.
- The game logic lives in `web/js/skillRunes.js` (boss lock, rune counts) and is shared by `main.js` and `world.js`. The secret bonus rune is separate: it still opens after the boss and does not count as a Skill Rune.

## 12. Verification
- After editing any lesson file, always run:
  - `npm run test:content` (validates schema, maps, reference solutions, `requiredConstructs`, `variants`, and concept backing)
  - `npm run test:text` (rule 0 over the content JSON, the maps, `web/js`, and `web/index.html`)
  - `npm run build:assets` (rebuilds `dist/assets/`)
- After editing anything under `web/js`, also run:
  - `npm run test:parse` (parse-checks every browser module)
  - `npm run test:web` (unit tests)
  - **In that order, and do not read a green `test:web` as proof the code parses.** It imports only 6 of the 19 modules, so an unterminated string in `cutscene.js` left the game unloadable while all 39 tests passed.
- **Never hand-scan for rule-0 violations.** `npm run test:text` is the check; a manual pass over the content JSON is what missed the 42 violations in `web/js`.
