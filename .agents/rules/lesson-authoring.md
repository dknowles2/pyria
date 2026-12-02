---
trigger: glob
globs: "**/content/eras/*.json, **/content/schema.json, **/content/game.json, **/content/catalog.json, **/content/maps/*.json, **/web/i18n/en.js, **/web/js/*.js, **/web/index.html, **/web/py-sandbox.html"
description: Pedagogical and authoring rules for creating or editing Pyria lessons and trials
---

# Pyria Lesson & Trial Authoring Rules

Follow these rules whenever creating new lessons/trials or editing existing ones in `content/eras/*.json`. Rule 0 and sections 9–13 also cover `content/game.json`, `content/catalog.json`, `content/maps/*.json`, `web/i18n/en.js`, `web/js/*.js`, `web/index.html`, and `web/py-sandbox.html`. Target audience: ~10-year-old beginners learning Python step by step.

## 0. Plain English for 10-Year-Olds (No AI/Claude-Style Prose or Weird Jargon)
Rule 0 covers **everything a child reads**, not only lesson JSON:
- `content/eras/*.json`: `storyPrompt`, `objective`, `bugSummary`, `introChoice.*`, `choices[].label`, `choices[].explanation`, `hints.*`, `workedExample`, `storyIntro`, `storyOutro`, `dragon.rescueDialogue`, `cutscenes.*`, `bonusKitReward.description`, and trial/realm `title`s.
- `content/game.json` and `content/catalog.json`: including every `conceptProgression[].label` (shown as a pill on the trial modal and printed by name in the weekly parent digest) and Bram's Workshop item names, categories, era labels, and descriptions.
- `content/maps/*.json`: region names, entity labels, and easter-egg titles and messages, which appear on the overworld.
- `web/i18n/en.js`, `web/js/*.js`, `web/index.html`, and `web/py-sandbox.html`: the UI message catalog, cutscene narration, Pip's hints and error translations, HTML labels, and Pyodide sandbox/workshop messages.

That last bullet is the one that gets missed. The rule-0 rewrite in #153 covered the content JSON only, so 42 violations sat in `web/js` for two more PRs, including the fix-the-bug prompt shown on *every* `fix_bug` trial. Treat any player-facing string in `web/` as lesson copy.

All of it **must** read like plain, natural English written for a 10-year-old:
- **Short, clear sentences and everyday words**: Sound warm, encouraging, and direct, like a good kids' RPG, not an overcaffeinated chatbot or a CS textbook.
- **No AI / Claude-style mannered prose**:
  - **No em-dashes (`—`)** in player-facing lesson text. Use periods, commas, or colons instead.
  - **No purple prose or overly fancy words** (avoid *sabotaged*, *diorama*, *isometric*, *Gouraud-shaded*, *cascading*, *coral fronds*, *sea-lanes*, *shimmering*, *gleaming*, *woven from*, *Cistern Gate*, *silent rune cage*). Use simple, vivid words (*broke*, *messed up*, *3D blocks*, *waterfalls*, *glowing*, *stone gate*).
  - **No cheesy sound-effect openers or all-caps hype** (avoid *"Splash-sparkle!"*, *"Squawk-roar!"*, *"Clink-whirrr!"*, *"RUMBLE-CRUNCH!"*, *"Bzzzt—"*, *"BOOM!"*, *"WOOHOO!"*, *"IMPOSSIBLE!!"*, *"CRISP SHADING!"*).
  - **No canned template openers** (avoid *"In [Realm], try this new power!"*, *"Put your new skill into action!"*, *"Keep pushing deeper into..."*, or repeating *"Build the holder yourself..."* / *"Write the ... yourself..."* across consecutive realms).
  - **No British spellings or stiff, essayistic minimalism — in prose OR code identifiers**: Use everyday American English (*color*, *colors*, *fueled*, *totaling*, *labeled*, *behavior*, *normalize*, *forever*, *extra spaces*, *cleans up*, *figures out*, *gives back* / *returns* — avoid *colour*, *fuelled*, *totalling*, *labelled*, *behaviour*, *normalise*, *for ever*, *spare spaces*, *tidies*, *works out*, and repeating pet phrases like *hands back* / *handing back*). Require American spelling (`color`, `colors`) in **code variable names, dict keys, and class attributes** as well as prose so hints, objectives, and `starterCode`/`testCode` never mismatch with `NameError` or `AttributeError`. Avoid aphoristic colon-cadence (*"nothing stands alone: ..."*, *"a gate is never open or shut by accident: ..."*, *"One helper, one job:"*) and do not copy a realm's `storyIntro` verbatim into Trial 1's `storyPrompt`.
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

### Pyria teaches programming, not just Python
Every realm advances on two axes, and the first one is the point of the game:

- a **programming idea** a child could carry to any language: iteration, branching, accumulating a total, filtering, abstraction into a named helper, key-value mapping, objects bundling data with behaviour, inheritance, failure handling, testing, sorting by a rule;
- a **Python idiom** that happens to be how Python spells it: `range()`, f-strings, comprehensions, `.get()`, `enumerate`, `__init__`, `__str__`, `lambda`.

**A realm whose only new content is Python API surface is a smell.** `__str__` is the worked example: it asks a child to understand that Python looks for a specially-named action and calls it for them, which is Python trivia rather than a programming idea, and it sat in the middle of the class introduction until it moved to Poly-Forge Arena, the realm about different classes sharing one action name, where it has an idea to attach to. A realm of `.upper()`, `.lower()` and `.strip()` would be the same mistake; build it around cleaning and checking text you cannot trust, and the methods become the tools instead of the subject.

A realm that adds **no** new programming idea is fine when it is deliberately consolidating one (rule 1's "repeat before combining"), and suspicious otherwise. Era finales and review realms are the good case.

Watch the ordering too: a Python idiom should land near the idea it serves, not in whichever era had room. `.upper()` used to debut in a 32-bit data-structures realm because the 8-bit era dropped it, which taught a string method in an era about nested dictionaries and sets.

The `concepts` vocabulary in `content/game.json` is named for Python features, so it cannot express several ideas the game does teach: accumulating a running total, filtering or searching, composition (one object holding another), polymorphism apart from inheritance, and state mutation versus rebinding (the `self.x =` bug). Do not read a realm's tags as proof it teaches no programming idea; read the lessons.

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
- **Balance it per realm, not just per era**, and count `introChoice` warm-ups alongside standalone `multiple_choice` trials. Nothing enforces this, so check it when you touch quizzes. An even era total hides realms that answer one letter over and over: when #172 came to the 16-bit era its totals were a28 / b20 / c9 / d5, but Steam Foundry ran `b, b, b` and Crystal Alembic `a, a, a`, so a child who always tapped the same letter cleared whole realms without reading them. Aim for no two questions in a row in a realm sharing an answer.
- **Move an answer by swapping `label` and `explanation` into the new slot**, so each distractor keeps the reasoning written for it, then reletter the `Tap Option X` wording in `tier3_walkthrough`. Where the choices are themselves labelled `Option A`..`Option D` (they name the slot, not the content), leave each label on its own slot and swap only `code` and `explanation`.

## 4. Scaffold `starterCode` Across Explorer, Standard, and Challenge
- **`starterCode.standard`**: In **non-boss `code` trials**, do **not** force players in Standard mode to retype boilerplate setup or author an entire multi-branch/multi-class structure on their very first try:
  - When teaching a new branch or piece (e.g., adding `else:` to an `if`, adding `elif:` between `if` and `else:`, adding a class action, overriding an action on a child class), pre-provide the surrounding/base structure in `starterCode.standard`.
  - When an objective starts with *"Given `items = [...]`..."*, pre-provide those input variables in `starterCode.standard`. Keep boss trials (`realm.cutscenes.bossTrialId`) un-scaffolded capstones beyond fixed inputs/base classes.
- **`starterCode.challenge`**: Because `_pyria_run_trial` (`web/py-sandbox.html`) executes student code in a **fresh namespace**, `starterCode.challenge` **must** pre-provide all fixed input data (`crystals`, `potions`, `rooms`), existing `if`/`else` setup when adding a branch, and pre-existing base or helper classes (`Dragon`, `Prop`, `Beacon`) that `testCode` checks against, leaving only the student's solution blank (`""` is valid only when the trial creates everything from scratch).
- **`starterCode.explorer`**: Put `???` blanks **on the target Python construct being taught**:
  - **Never pass `testCode` + `requiredConstructs` unmodified** (enforced by `scripts/validate-content.mjs` via `scripts/trial_runner.py` with a `25,000`-step execution cap).
  - **Never pre-solve the target construct** and leave only `say(...)` / `print(...)` blank.
  - **Never leave a bare empty `if:` / `else:` suite** (triggers `IndentationError` before the blank).
  - **Never put `"???"` inside quotes** (`"???"`) where `testCode` accepts any non-empty string (`isinstance(x, str) and len(x) > 0`), or `"???"` passes as a literal string.
  - Ensure `starterCode.explorer` matches `requiredConstructs` (`+=`, list builder `[...]`, etc.) and **line-aligns with `referenceSolution`** so hints and line numbers match.
- Verify that `starterCode.explorer`, `starterCode.standard`, and (where non-empty) `starterCode.challenge` never pass the trial (`testCode` + `requiredConstructs` + `variants`) before the player edits them.

## 5. Chronological Objectives, Symptom-First Bug Prompts & Spoiler-Free Boss Setup
- **Chronological execution order**: Write multi-step `objective` sentences in chronological execution order (*"Start `charge` at 0, loop over `wind` adding 5 with `+=`, then say `charge`"* — never *"Using `+=`, start `charge` at 0..."*). State conditions before actions (`If <condition>, ...; otherwise, ...`), never backwards (`"set X to Y if Z"`).
- **Be explicit about variables**: Name variables clearly with backticks and explicit verbs (*"create the variable `crystals`"*, *"store 'OPEN' in the variable `gate_status`"*, *"update the variable `door` to 'OPEN'"*) instead of ambiguous `"set X to Y"`.
- **Keep Challenge Mode spoiler-free**: Avoid putting full code lines or `=`/`>=` syntax inside backticks in `objective` unless needed, so Challenge Mode can display clean English goals without hiding them.
- **Symptom-first `fix_bug` prompts**: On `fix_bug` trials, `storyPrompt` and `bugSummary` must describe the observable **symptom** (*"the gear never stops"*, *"`ans` prints `None`"*), **never** the code fix (*"wrote `print` instead of `return`"*). Leave Hints 1 → 2 → 3 to diagnose the root cause and fix step by step.
- **Spoiler-free boss cutscenes & prompts**: Keep `cutscenes.preBoss` and boss `storyPrompt`s at the **story level** — never leak structural code recipes (loop templates, branch order, helper signatures) before Hint 1.

## 6. Hints & Worked Examples
- Provide all 3 progressive hint tiers (`tier1_nudge`, `tier2_pattern`, `tier3_walkthrough`) plus a clean, idiomatic `referenceSolution`.
- Remember that when a player exhausts all hints in Explorer or Standard mode, Pip offers **Pip's Worked Example** using `referenceSolution` (or the correct choice + explanation for MC trials)—so keep `referenceSolution` concise, clean, and easy for a beginner to read.
- **Keep the three tiers strictly progressive — each must add information the previous one withheld** (including step-by-step bug diagnosis on `fix_bug` trials and code structure on boss trials):
  - `tier1_nudge` is **conceptual**: name the idea, operator, or method and point at the line to look at, but *without* the literal arguments. Write *"Use `.append(...)` to add the pearl onto the end of `bag`"*, not *"Call `bag.append("pearl")`"* — the latter is more specific than Tier 2 and inverts the progression.
  - `tier2_pattern` is the **shape** of the answer, with `<named_placeholder>` standing in for whatever the player still has to work out. Never paste the finished line: if the player supplies the index, write `first = crystals[<index>]`; if they supply the separator, write `clean = raw.replace("<old>", "<new>")`.
  - `tier3_walkthrough` is the only tier that gives the **exact code or answer**. For an MC trial it names the option *and* the reason: *"Tap Option B (`opal`). Position `-1` always grabs the very last item."*
- **An MC `tier2_pattern` must not state the answer.** Explain the rule that decides it instead: *"Compare 12, 45, and 29: `max()` returns the largest, `min()` the smallest, `sum()` the total."* leaves the player to pick, whereas *"the smallest is 3"* makes Tier 3 redundant.
- **Never write a filler hint.** A nudge that would fit any trial (*"Double-check your indentation and variable names!"*, *"Combine everything you learned in this realm!"*, *"Trace it carefully!"*) is not a hint; and never send the player to a different difficulty mode for help.

## 7. `concepts`, `requiredConstructs`, `testCode`, and `"mockInputs"`
Every entry in a trial's `concepts` array is player-visible: the game renders it as a pill on the trial modal, one of them drives the indentation tip, and `worker/digest.ts` turns it into the concept names in the **weekly parent digest email**. A tag that the trial does not teach tells a parent their child practiced something they never saw.

- **Tag what the trial's code actually does**, not the realm's theme or the era's headline concept. A `sorted(stars, key=lambda s: s.distance)` trial is `sorting_lambdas`, not `classes_intro`, however many classes surround it in the realm.
- `npm run test:content` **enforces this**: `CONCEPT_SIGNATURES` in `scripts/trial_runner.py` (invoked by `scripts/validate-content.mjs`) detects 23 concepts in the trial's `referenceSolution`/`testCode` AST, and a tag it cannot find fails with `concepts [...] are not demonstrated by its code`. A concept not in that table is unchecked, so add a signature when you add a concept.
- **Do not derive tags from `requiredConstructs`.** Every class action contains a `def`, so a `def`-token rule would tag all of era 4 with `functions_def`. Tags describe the subject of the trial; `requiredConstructs` describes the tokens the player must type.
- **Keep `requiredConstructs` tolerant of valid equivalent solutions**: Do not require `"aug_assign"` on consolidation trials unless `+=`/`-=` is explicitly requested in `objective` (use `"math_op"` or `"aug_assign|math_op"`, which accept both `x = x + 5` and `x += 5`, and allow `"call:say|call:print"` in Era 1 where appropriate).
- **Never assert hidden intermediate variable names in `testCode`** unless `objective` or `starterCode` explicitly names them. Assert on the requested output or target variable/object state instead.
- **Mutation `variants` must verify neighbor survival**: On dict or list mutation trials (updating/removing an entry in an existing dict or list), `variants` must assert (`expectVars` or `testCode`) that untouched neighbor entries survive so recreating the collection from scratch fails.
- **Use `"mockInputs": [...]` for `input()` lessons**: Supply `"mockInputs": [...]` on the trial and on its `variants` — **never** put `input = lambda ...` inside `starterCode`.
- When removing an unbacked tag would leave a trial with **no** tag, or with none naming its real subject, add the tag that does. `trial-16-06-04c` teaches `input()`, so it is `['function_calls', 'variables']`, not empty.
- `conceptProgression[].minEra` and `maxBasicRealm` are **advisory only**. Nothing enforces them; `compute_concept_warnings` in `server/app.py` surfaces them as warnings in the local authoring server. Do not assume a violation would have been caught.

## 8. Shard Rewards and Boss Identity
- **A realm's numbered trials rise across the realm**, and its boss is worth more than every other trial in that realm.
- **Boss rewards never fall as realms advance.** Read the order from the era file, not the realm id: era 3 runs highlands, stepstone, foundry, caverns, archives, deepvault, bastion, citadel (`32-01, 32-07, 32-02, 32-03, 32-05, 32-08, 32-06, 32-04`), so its 8-realm boss curve is `168, 172, 176, 180, 184, 188, 192, 196`.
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
- `content/eras/*.json` and `content/game.json` round-trip byte-stable through `json.dumps(data, indent=2, ensure_ascii=False) + "\n"`, so a script may rewrite them wholesale. Assert the round-trip on the file you are about to rewrite before you rewrite it, rather than assuming.
- `content/maps/*.json` do **not** (their arrays are compact), so edit them as text and never reserialize them. If you genuinely have to generate a whole map, write an emitter that reproduces **every existing map byte for byte** and check that first; until it does, it is not safe to write one.
- **`variants` are JSON, so `expectVars` cannot hold a tuple.** A tuple written in a build script lands in the file as a list and then never matches the tuple the solution builds, and the trial fails with `expected [1, 2, 30], got (1, 2, 30)`. Assert on the printed output instead, or on a scalar the solution stores.
- `assets/world/maps_bundle.js` is a derived copy of the maps read only by `assets/world/preview.html`; the game fetches `content/maps` directly. `assets/tilesets/build_tilesets.py` now bundles only two of the 44 playable maps, so regenerating it would discard the rest. Patch it in place, or leave it.

## 11. Skill Runes (Repetition Before the Boss)
Every realm has **6 Skill Runes**: optional practice challenges on the realm map that each repeat one earlier lesson's skill in a new situation. A realm's boss trial stays locked until the player has solved `realm.skillRunesRequired` of them (2 everywhere today). The secret bonus rune is separate: it still opens after the boss and is never a Skill Rune.

Everything marked **(enforced)** below fails `npm run test:content`. `scripts/validate-content.test.mjs` breaks each rule on a copy of the content to prove the check still fires, so if you change one of these rules, change its test too.

### Structure
| Field / place | Rule |
| :--- | :--- |
| `skillRuneFor` | The id of the regular lesson in the **same realm** that the rune repeats: never the boss, the bonus, or another rune. **(enforced)** |
| `id` | Ends in `-r<number>` and is unique **(enforced)**. A new rune takes the realm's boss id prefix and the next free number (`trial-04-r1`, `trial-16-03-r2`). **Never renumber or rename a shipped rune id**: saved progress is keyed on trial ids, so a rune that moves to another realm keeps its old id (the 32-bit realms split in #172 kept `trial-32-01-r4` in Stepstone Ridge). |
| Position | All 6 runes sit together at the **end** of the realm's `trials` list, after the bonus. **(enforced)** |
| `title` | Starts with `Skill Rune: ` and repeats no other title in the realm. **(enforced)** |
| `trialType` | At least **4 `code`** and at most **2 `fix_bug`** per realm. No `multiple_choice`. **(enforced)** |
| `introChoice` | Never. A rune teaches nothing new. **(enforced)** |
| `unlockId` | `null`. **(enforced)** |
| `variants` | `code` runes need at least one, so a hard-coded answer fails. **(enforced)** An `overrides: {}` reruns the same code against the same answer and stops nothing, so a variant has to change one of the values the solution starts from (or supply per-variant `"mockInputs": [...]` on `input()` runes). Hoist the input into a named value at the top, the way `trial-64-01-r1` uses `start_shine = 4`, put it in `starterCode.standard` and `starterCode.challenge`, and name it in the objective. **(enforced:** a rune whose solution binds any name at the top level must have a variant that overrides one of them. A one-line rune with nothing to vary, like Verdant Meadow's `say("...")`, is exempt.**)** On dict/list mutation runes, `expectVars`/`testCode` must also assert that untouched neighbor entries survive so rebuilding the collection from scratch fails. |
| `bugSummary` | Required on `fix_bug` runes (symptom-only, per rule 5). **(enforced)** |
| `isBonus` | Not a rune field, but note it for the realm's secret bonus trial: the game reads **only** `isBonus`, never the `-bonus` id (`getCoreTrials` in `web/js/skillRunes.js`, `getBonusTrialLockState` in `web/js/main.js`). Leave it off and the bonus counts as an unsolved core lesson, so it locks itself for ever and Elder Ada reads `6/7`. **(enforced)** |
| `shardReward` | Exactly the era's drill floor: 35, 45, 60, 70 for eras 1-4, and below the realm boss. **(enforced)** |
| `realm.skillRunesRequired` | A whole number from 1 to the realm's rune count. **(enforced)** |

### Fit for the realm
A rune is only appropriate for its realm if a player who has just solved its source lesson can do it, and doing it practises that lesson's skill.
- **It practises its source lesson's skill:** its `concepts` share at least one tag with the source lesson. **(enforced)**
- **It tags only what the player has met:** every `concepts` tag was already taught by a required lesson by the time the source lesson is solved. **(enforced)**
- **It uses only Python the player has seen:** every building block in its code (statement and value kinds, operators, built-in commands, list and text actions) appeared in a required lesson up to and including the source lesson. Bonus trials don't count, because players can skip them. Functions, classes, and class actions the rune defines itself are fine. So 8-bit runes use `say()` and `shout()`, never `print()`; no rune uses `range()`, `%`, or `.upper()` before its era teaches them. **(enforced)**
- **Its starter code doesn't already pass:** `starterCode.explorer`, `starterCode.standard`, and for `fix_bug` runes also `starterCode.challenge`. **(enforced)**
- **About the same difficulty as the source lesson.** This is practice, not a boss. Keep the same number of steps, and add at most one small, already-known step.
- **Same skill, new situation:** a different story, variable names, values, and output from the source lesson. Use this realm's places and characters (its dragon, Pip, Bram, Lord Null). When two runes repeat the same lesson, make them clearly different tasks.
- **Fix-the-bug runes** use a bug the player has already learned to fix (missing colon, missing indent, `=` vs `==`, missing quotes, a wrong comparison sign, branches in the wrong order, and so on).
- Everything else in rules 0-7 applies as usual: plain English, scaffolded `explorer`/`standard`/`challenge` starters, chronological condition-first objectives, symptom-only bug summaries, three progressive hint tiers, and concepts backed by code.

### Map marker
One `skill_rune` entity per rune in `content/maps/<realm>.json`:
```json
{"id": "rune-04-r1", "type": "skill_rune", "x": 21, "y": 37, "label": "Skill Rune: Feed the Penguin", "refId": "trial-04-r1", "spriteKey": "statue", "requiredTrialId": "trial-04-01"}
```
- `refId` is the rune, `requiredTrialId` is its source lesson (the marker unlocks when that lesson is solved), and `label` copies the rune's title. **(enforced)**
- It sits on a free walkable tile that no other entity shares. **(enforced)**
- It is within **6 tiles** of its source lesson's marker, at least **4 tiles** from the spawn point (so a new player's first prompt is a lesson, not a locked rune), and at least **2.5 tiles** from every other marker. **(enforced)**
- It can be **reached from spawn once the lessons up to and including its source are solved**: the check walks the map with each lesson gate's dynamic tiles open or shut accordingly. **(enforced)**
- Edit maps as text (rule 10) and patch `assets/world/maps_bundle.js` in place.

### Game code, Cross-Era State, and Workshop Parity
- `web/js/skillRunes.js` holds the rules (rune counts, the boss lock, rune unlocking) and is shared by `main.js` (boss gate, HUD `Runes: n/2`, prompts, Pip's tips) and `world.js` (markers, minimap, Walk to Next). `renderer3d.js` and `n64Renderer.js` draw the markers in the 32-bit and 64-bit eras. Keep realm lesson counts that players see (the HUD, Elder Ada, the Secret Rune lock) on `getCoreTrials()`, which leaves out the bonus and the runes.
- **Aggregate save-wide counters across `getAllLoadedEras()`**: Helpers such as `getSecretsStats` in `web/js/main.js` must iterate over `getAllLoadedEras()` rather than only `state.era` so cross-era progress, chests, easter eggs, and secret runes stay accurate regardless of which era is currently loaded.
- **Enforce `unlockRealmId` in both UI and Python sandbox**: Gate catalog items, recipes, and challenges by `unlockRealmId` (`content/catalog.json`) in the Workshop UI (`web/js/modals.js`), and enforce `item.get("unlockRealmId")` on catalog item purchases in `_pyria_run_workshop` (`_buy_or_use` in `web/py-sandbox.html`) so players cannot buy realm-locked gear early via Python code.
- **Match `bonusKitReward.equipLayer` to the actual cosmetic slot**: Never map non-shirt `bonusKitReward` items (`Crown`, `Helm`, `Shield`, `Cloak`, `Boots`, `Scarf`) onto `equipLayer: "tunic"` — assign their real slot (`hat`, `shield`, `cloak`, `boots`, `pipScarf`, or `aura`; `resolveBonusKitEquip` in `web/js/onboarding.js` remaps legacy saves).

## 12. Adding, Splitting, or Reordering Realms
#172 split the 32-bit era's 6 realms into 8. Most of what follows is **not enforced**, and the first item can ship a realm that cannot be finished while every check passes.

### The lesson markers are a gate chain, and the last one opens the vault
Each map's `trial` markers were hand-placed as a route: the first is reachable from spawn, each one's `dynamicTiles` open the ground the next one stands on, and **the last one opens the way to the dragon's vault**. The gate lives in the marker slot, not in the trial.

- **Hand out slots by position, never by trial identity.** Trial *i* takes slot *i*, and the realm's boss takes the **final** slot.
- **A spare slot in the middle cannot simply be dropped: hand its `dynamicTiles` to the surviving marker in front of it.** The gate tiles are the bridge to the *next* slot, so dropping a slot deletes a bridge and shuts the realm for good. This is the single mistake that has shipped most often here: #172 dropped `(20, 27)` from `realm-32-03-caverns` and sealed Lumina's vault on `main`, and four of the 64-Bit realms went the same way, including two bridges lost in one mirrored map.
- Reassigning slots so that a trial keeps "its own" old position looks tidier and is wrong: while #172 was being built it left three realms whose boss sat on a plain marker with no gate tiles, while the slot that opens the route to the vault belonged to an earlier trial.
- A realm with more trials than its map has slots gives the spare trials a plain `statue` marker beside the preceding marker, on ground that is already reachable. Spend those on lettered drills, never on a trial that has to open a gate.
- **`npm run test:content` now walks the chain for you.** It solves the realm's lessons in order and checks from spawn that every trial marker, Skill Rune, bonus rune, chest, the dragon's vault and both portals can actually be stood next to by the time they unlock. It also refuses two usable entities on one tile, because `world.js` takes the nearest with a strict `<` and the one listed first wins every tie, so a forward portal parked on the arrival tile sends the hero backwards for ever. Read the failure as "a gate on the way to it lost its `dynamicTiles`" and find the dropped slot.

### A new realm's map
Reuse a neighbour's terrain **mirrored left to right** (flip each layer row, and map every entity, `dynamicTiles` coordinate and region to `width - 1 - x`). That keeps a known-good gate chain and a reachable spawn while reading as a new place, which hand-laying 64x48 of tiles does not. Then repoint the markers, vault, portals, chests, bonus rune and easter eggs at the new realm's trials and dragon.

**Give the copy its own chest and easter egg ids.** A save records opened chests and found eggs by id alone, with no realm beside it, so a mirrored map that keeps the original's ids shares its loot: open a chest in one realm and the other realm's chest counts as opened too. Eight 64-Bit realms and two 32-Bit ones shipped that way. `npm run test:content` now refuses a repeated id.

### Ids, order, and portals
- **Realm order is the order of the era file's `realms` array**, and `realm.number` is that position. Trial id prefixes are already decoupled from it: era 3's eight realms run `32-01, 32-07, 32-02, 32-03, 32-05, 32-08, 32-06, 32-04`.
- So **a new realm takes the next free trial prefix and nothing is renumbered**, and **a trial that moves to another realm keeps its id** (saved progress and map markers are keyed on it). `realm.number` is renumbered, because it is positional.
- Each map carries a back portal and a forward portal following realm order, so **inserting a realm rewires its two neighbours**. Walk the whole chain afterwards, including the links into the previous and next era.

### Bits restored
Each realm states the Bits it restores in `bitsRestored`, and `web/js/main.js` renders the cutscene title, the rescue toast and Elder Ada's line from it via `bitLabel()`.

- **Never derive a Bit number from `realm.number`.** That is what `main.js` used to do, so every era counted from "Bit 1" again: Blockstone Highlands announced "BIT 1 RESTORED" while its own `miniVisualUpgrade` said "Bits 17-20" and Terracrest said "Take Bit 17". Arithmetic cannot fix it, because the 16-bit era has 16 realms but only Bits 9-16.
- The 8-bit era restores one Bit per realm, the 32-bit era two, the 64-bit era two or three, and the 16-bit era's Act III and IV realms restore none (`[]`, which `bitLabel()` renders as dragon-only wording).
- **Bits 1-64 must each be claimed exactly once.** Before #172 the 32-bit era never restored 29-31 and the 64-bit era never restored 57-63, because the realm counts no longer divided their ranges. Check the whole range after adding or removing a realm.
- **Grep narrative & act fields after re-banding Bits or parking/moving realms or topics**: Updating `bitsRestored` alone is not enough — grep `dragon.rescueDialogue`, `storyOutro`, `cutscenes.postBoss`, and `era.acts[].theme` across `content/eras/*.json` so hardcoded Bit numbers, parked realm names, or moved topics (*"built a Python class!"*) do not stay behind.

### Text that names the old realm (and the moved-boss exception)
A moved ordinary trial keeps its story, and the story names the dragon it used to belong to. Nothing checks this: #172 moved ten lessons and their runes, and left six trials asking Terracrest for a landing spot in Tally's realm, or reading "Lumina's" map in Chronis's. **Grep every moved trial's `title`, `storyPrompt`, `objective`, `bugSummary` and hints for the other realms' names and dragons**, and rewrite the prose only, leaving the code, variable names and output alone so the lesson is unchanged. Watch for a new title that collides with another realm's dragon: "The Gem Tally Counts Twice" read like Tally's rune.
- **Exception when a moved trial becomes a different realm's `bossTrialId`**: A boss trial's story, variables, tested skills, and dragon rescue output (`"CHRONIS FREE!"`, `"SCRIBE FREE!"`) **must** be updated to match its new realm and dragon.

### Everything else to update
- **Recheck `introChoice` ordering** after moving trials or inserting `-b` drills so a beginner `introChoice` warm-up never ends up *after* an earlier trial that already made the player code that concept cold.
- Shard rewards rebanded across the new realm count (rule 8), with the boss curve still rising into the next era's first boss.
- `realm.skillRunesRequired` and 6 Skill Runes per realm (rule 11). Splitting realms leaves some short, because each rune's source lesson must sit in its own realm.
- Chest, region and easter-egg labels name their own realm (rule 9); they are the labels that go stale when a map is copied.
- Realm and dragon counts in `README.md` and `site/index.html`, kept exact, plus the era's realm table and era card, and the map count in the README tree. Trial totals stay rounded (`600+`). See `.agents/rules/docs-and-screenshots.md`.

## 13. Verification & Coverage
- After editing any lesson or content file, always run:
  - `npm run test:content` (validates schema, maps, reference solutions, `starterCode.explorer`/`standard`/`challenge`, `requiredConstructs`, `variants`, `"mockInputs"`, concept backing, and the Skill Rune rules in section 11)
  - `npm run test:text` (rule 0 over `content/eras/*.json`, `content/game.json`, `content/catalog.json`, `content/maps/*.json`, `web/i18n/en.js`, `web/js/*.js`, `web/index.html`, and `web/py-sandbox.html`)
  - `npm run build:assets` (rebuilds `dist/assets/`)
- After editing anything under `web/js`, also run:
  - `npm run test:parse` (parse-checks every browser module)
  - `npm run test:web:coverage` (Node unit tests with coverage gates enforced in CI: `>=80%` lines, `>=65%` branches, `>=85%` functions)
  - **In that order, and do not read a green `test:web` as proof the code parses.** Node tests load only a subset of the browser modules, so an unterminated string in `cutscene.js` left the game unloadable while unit tests passed.
  - **Zero-DOM helper rule for `test:web:coverage`**: Never import large DOM UI modules (such as `web/js/modals.js`) inside Node `*.test.mjs` files — dragging a thousand-line untested DOM file into V8 coverage tanks the `>=80%` line / `>=85%` function gates in CI. Put pure, unit-testable logic in zero-DOM helper modules (`web/js/onboarding.js`, `web/js/skillRunes.js`, etc.) and import those from both the UI and `*.test.mjs`.
- **Never hand-scan for rule-0 violations.** `npm run test:text` is the check; a manual pass over the content JSON is what missed the 42 violations in `web/js`.
