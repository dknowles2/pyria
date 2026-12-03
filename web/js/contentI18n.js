// Pyria content translation: the shared rules for which strings in content/*.json
// may be translated, how each one is keyed, and how a locale overlay is applied.
//
// This module is the single source of truth for the key scheme. The runtime
// overlay loader (web/js/api.js), the extractor (scripts/i18n-extract.mjs) and
// the validator (scripts/validate-i18n.mjs) all walk content through
// `walkTranslatable` so a key can never mean two different things.
//
// Translations live in content/i18n/<locale>/ as overlays rather than forked
// copies of content/. See docs/translation-support.md section 2.

/**
 * Field names whose string values are player-facing prose.
 * A field not listed here is never translated, so new content fields default
 * to frozen and have to be added deliberately.
 */
export const TRANSLATABLE_FIELDS = new Set([
  // era / realm framing
  'name',
  'subtitle',
  'storyIntro',
  'storyOutro',
  'miniVisualUpgrade',
  // dragons, bosses, NPCs
  'title',
  'rescueDialogue',
  'introLine',
  'defeatLine',
  'taunt',
  'hitReaction',
  'failTaunt',
  'role',
  'personality',
  'catchphrase',
  // trials
  'storyPrompt',
  'objective',
  'bugSummary',
  'prompt',
  'question',
  'label',
  'explanation',
  'tier1_nudge',
  'tier2_pattern',
  'tier3_walkthrough',
  'workedExample',
  'description',
  'text',
  'message',
  'pipTip',
  'skill',
  'tip',
  'desc',
  'realmHint',
  // game.json chrome
  'currencyName',
  'era',
  'realm',
  'trial',
]);

/**
 * Python that the player types or that grades their answer. Never translated:
 * `starterCode` is handled separately (see CODE_WITH_COMMENTS_FIELDS) because
 * only its `#` comment lines may change.
 */
export const FROZEN_CODE_FIELDS = new Set([
  'testCode',
  'referenceSolution',
  'expectOutput',
  'codeSnippet',
  'example',
  'code',
  'functionCall',
  'fn',
  'insert',
  'mockInputs',
  'raw',
]);

/**
 * Starter code may be translated, but only in its `#` comment lines: the AST
 * construct checks in scripts/validate-content.mjs read the code, not the
 * comments. `validate-i18n.mjs` enforces that stripping comments from a
 * translation yields code byte-identical to English.
 */
export const CODE_WITH_COMMENTS_FIELDS = new Set(['explorer', 'standard', 'challenge']);

/**
 * Keys that look translatable by field name but must stay in English, with the
 * reason, because something other than a human reads them.
 */
export const FROZEN_PATHS = [
  // ELEMENT_COLORS in web/js/bossArena.js is keyed by this exact string.
  { re: /(^|\/)element$/, why: 'used as a lookup key in web/js/bossArena.js' },
  // Rendered as both label text and a `cat-<value>` CSS class in web/js/autocomplete.js.
  { re: /(^|\/)category$/, why: 'used as a CSS class in web/js/autocomplete.js' },
  // Character names appear inside frozen expectOutput/testCode literals, so a
  // translated name would stop matching what the trial grades against.
  { re: /\/dragon\/name$/, why: 'proper name, appears inside frozen testCode literals' },
  { re: /\/boss\/name$/, why: 'proper name, appears inside frozen testCode literals' },
  { re: /^npcs\/[^/]+\/name$/, why: 'proper name, appears inside frozen testCode literals' },
  { re: /(^|\/)speaker$/, why: 'proper name, appears inside frozen testCode literals' },
  // Authoring metadata, never rendered.
  { re: /(^|\/)visualStyle$/, why: 'authoring metadata, not rendered' },
  // Character creation function names are literal Python identifiers players type.
  {
    re: /^characterCreation\/functions\/[^/]+\/name$/,
    why: 'literal python function name in catalog',
  },
];

export function isFrozenPath(key) {
  return FROZEN_PATHS.some((rule) => rule.re.test(key));
}

export function frozenPathReason(key) {
  const hit = FROZEN_PATHS.find((rule) => rule.re.test(key));
  return hit ? hit.why : null;
}

/**
 * True when Python starter code contains at least one `#` comment outside
 * string literals. Starter code without a comment has nothing translatable,
 * because only `#` comments may change.
 */
export function hasCodeComments(code) {
  if (typeof code !== 'string' || !code.includes('#')) return false;
  for (const line of code.split('\n')) {
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (ch === '#' && !inSingle && !inDouble) return true;
    }
  }
  return false;
}

/**
 * Walks a parsed content file and calls `visit` for every string a locale may
 * translate.
 *
 * Keys are built from the path to the value, using an object's own `id` as its
 * segment wherever one exists so that reordering a realm or a trial does not
 * invalidate its translations. Arrays whose elements carry no `id` (cutscene
 * beats, boss phases) fall back to the index.
 *
 * `visit(key, value, kind)` where kind is 'prose' or 'code-comments'.
 */
export function walkTranslatable(node, visit, path = []) {
  if (Array.isArray(node)) {
    node.forEach((item, index) => {
      const segment =
        item && typeof item === 'object' && !Array.isArray(item) && typeof item.id === 'string'
          ? item.id
          : String(index);
      walkTranslatable(item, visit, path.concat(segment));
    });
    return;
  }
  if (!node || typeof node !== 'object') return;

  for (const [field, value] of Object.entries(node)) {
    if (FROZEN_CODE_FIELDS.has(field)) continue;
    const childPath = path.concat(field);
    if (typeof value === 'string') {
      const key = childPath.join('/');
      if (isFrozenPath(key)) continue;
      if (TRANSLATABLE_FIELDS.has(field)) visit(key, value, 'prose');
      else if (CODE_WITH_COMMENTS_FIELDS.has(field) && hasCodeComments(value)) {
        visit(key, value, 'code-comments');
      }
    } else if (value && typeof value === 'object') {
      walkTranslatable(value, visit, childPath);
    }
  }
}

/** Every translatable key in a content file, mapped to its English string. */
export function collectTranslatable(content) {
  const out = new Map();
  walkTranslatable(content, (key, value, kind) => out.set(key, { text: value, kind }));
  return out;
}

/**
 * 64-bit FNV-1a as 16 hex chars. Used to stamp the English string a translation
 * was made from, so an edit to content/ marks the translation stale instead of
 * silently shipping a mismatch. Drift detection, not security.
 */
export function sourceHash(text) {
  const OFFSET = 0xcbf29ce484222325n;
  const PRIME = 0x100000001b3n;
  const MASK = 0xffffffffffffffffn;
  let hash = OFFSET;
  const bytes = new TextEncoder().encode(text);
  for (const byte of bytes) {
    hash = ((hash ^ BigInt(byte)) * PRIME) & MASK;
  }
  return hash.toString(16).padStart(16, '0');
}

/** Writes `value` at a key produced by walkTranslatable. */
function setAtKey(root, key, value) {
  const segments = key.split('/');
  const field = segments.pop();
  let node = root;
  for (const segment of segments) {
    if (Array.isArray(node)) {
      const byId = node.find(
        (item) => item && typeof item === 'object' && item.id === segment
      );
      node = byId !== undefined ? byId : node[Number(segment)];
    } else if (node && typeof node === 'object') {
      node = node[segment];
    } else {
      return false;
    }
    if (node === undefined || node === null) return false;
  }
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  if (typeof node[field] !== 'string') return false;
  node[field] = value;
  return true;
}

/**
 * A trial's Python, and the data its Python reads. Its strings are translated
 * through a per-trial table by scripts/i18n_trial_strings.py, which rewrites
 * these fields together and proves the result still grades. The overlay stores
 * the result in `trialCode`, never as per-key entries.
 */
export const TRIAL_CODE_FIELDS = [
  'referenceSolution',
  'testCode',
  'codeSnippet',
  'starterCode',
  'mockInputs',
  'variants',
];

/**
 * Every trial in a content file, by id, with the key prefix its translatable
 * strings share (the same path walkTranslatable builds).
 */
export function findTrials(content) {
  const found = new Map();
  const walk = (node, path) => {
    if (Array.isArray(node)) {
      node.forEach((item, index) => {
        const isObject = item && typeof item === 'object' && !Array.isArray(item);
        const hasId = isObject && typeof item.id === 'string';
        const segment = hasId ? item.id : String(index);
        if (hasId && path[path.length - 1] === 'trials') {
          found.set(item.id, { trial: item, prefix: path.concat(segment).join('/') });
        }
        walk(item, path.concat(segment));
      });
    } else if (node && typeof node === 'object') {
      for (const [field, value] of Object.entries(node)) {
        if (value && typeof value === 'object') walk(value, path.concat(field));
      }
    }
  };
  walk(content, []);
  return found;
}

/** The English code a trial's `trialCode` translation was generated from. */
export function trialCodeSource(trial) {
  if (trial.trialType === 'boss_battle' && trial.bossBattle && Array.isArray(trial.bossBattle.phases)) {
    const pick = {
      phases: trial.bossBattle.phases.map((phase) => ({
        id: phase?.id ?? null,
        referenceSolution: phase?.referenceSolution ?? null,
        testCode: phase?.testCode ?? null,
        starterCode: phase?.starterCode ?? null,
        arena: phase?.arena ?? null,
        variants: (Array.isArray(phase?.variants) ? phase.variants : []).map((v) => {
          if (!v || typeof v !== 'object') return v;
          const { label: _label, ...rest } = v;
          return rest;
        }),
      })),
    };
    const recapItems = trial.bossBattle.skillRecap?.items;
    if (Array.isArray(recapItems)) {
      pick.skillRecapExamples = recapItems.map((it) => (it && typeof it.example === 'string' ? it.example : null));
    }
    return JSON.stringify(pick);
  }
  const pick = {};
  for (const field of TRIAL_CODE_FIELDS) {
    if (trial[field] !== undefined) pick[field] = trial[field];
  }
  const choiceCode = (choices) =>
    (Array.isArray(choices) ? choices : [])
      .filter((choice) => choice && typeof choice.code === 'string')
      .map((choice) => [choice.id, choice.code]);
  pick.choices = choiceCode(trial.choices);
  if (trial.introChoice && typeof trial.introChoice === 'object') {
    pick.introChoice = {
      codeSnippet: trial.introChoice.codeSnippet ?? null,
      choices: choiceCode(trial.introChoice.choices),
    };
  }
  return JSON.stringify(pick);
}

export function trialCodeHash(trial) {
  return sourceHash(trialCodeSource(trial));
}

function setChoiceCode(choices, codeById) {
  if (!Array.isArray(choices) || !codeById || typeof codeById !== 'object') return;
  for (const choice of choices) {
    if (choice && typeof codeById[choice.id] === 'string') choice.code = codeById[choice.id];
  }
}

function mergeArenaFields(target, source) {
  if (!source || typeof source !== 'object') return;
  if (!target.arena || typeof target.arena !== 'object') target.arena = {};
  for (const [k, v] of Object.entries(source)) {
    target.arena[k] = structuredClone(v);
  }
}

/** Writes a generated `trialCode` block's fields onto a (cloned) trial. */
function applyTrialCode(trial, fields) {
  for (const field of TRIAL_CODE_FIELDS) {
    if (fields[field] !== undefined) trial[field] = structuredClone(fields[field]);
  }
  setChoiceCode(trial.choices, fields.choicesCode);
  const intro = fields.introChoice;
  if (intro && trial.introChoice && typeof trial.introChoice === 'object') {
    if (typeof intro.codeSnippet === 'string') trial.introChoice.codeSnippet = intro.codeSnippet;
    setChoiceCode(trial.introChoice.choices, intro.choicesCode);
  }
  if (fields.phases && typeof fields.phases === 'object' && Array.isArray(trial.bossBattle?.phases)) {
    for (const phase of trial.bossBattle.phases) {
      const pFields = phase && typeof phase.id === 'string' ? fields.phases[phase.id] : null;
      if (!pFields || typeof pFields !== 'object') continue;
      for (const f of ['referenceSolution', 'testCode', 'starterCode']) {
        if (pFields[f] !== undefined) phase[f] = structuredClone(pFields[f]);
      }
      mergeArenaFields(phase, pFields.arena);
      if (Array.isArray(pFields.variants) && Array.isArray(phase.variants)) {
        pFields.variants.forEach((vFields, idx) => {
          const target = phase.variants[idx];
          if (!vFields || typeof vFields !== 'object') return;
          if (!target || typeof target !== 'object') return;
          for (const [k, v] of Object.entries(vFields)) {
            if (k === 'arena') mergeArenaFields(target, v);
            else target[k] = structuredClone(v);
          }
        });
      }
    }
  }
  if (
    fields.skillRecapExamples &&
    typeof fields.skillRecapExamples === 'object' &&
    Array.isArray(trial.bossBattle?.skillRecap?.items)
  ) {
    for (const [idxStr, example] of Object.entries(fields.skillRecapExamples)) {
      const item = trial.bossBattle.skillRecap.items[Number(idxStr)];
      if (item && typeof item === 'object' && typeof example === 'string') {
        item.example = example;
      }
    }
  }
}

/**
 * Applies a locale overlay to a parsed content file, returning a new object.
 *
 * An entry is skipped when its `src` hash no longer matches the English string,
 * so an edit to content/ falls back to English for that one key rather than
 * showing a translation of text that no longer exists. Entries pointing at
 * content that has been removed are skipped too.
 *
 * A trial whose strings were translated (`overlay.trialCode`) is all or
 * nothing. Its code applies only while the English code it was generated from
 * is unchanged and every prose string in the trial has a current translation;
 * otherwise the whole trial, prose included, stays English. Translated
 * instructions over English grading, or English instructions over translated
 * grading, would ask the child to print words the grader does not accept.
 *
 * Returns `{ content, applied, stale, orphan, staleTrials }`.
 */
export function applyOverlay(content, overlay) {
  const next = structuredClone(content);
  const entries = (overlay && overlay.entries) || {};
  const english = collectTranslatable(content);
  let applied = 0;
  const stale = [];
  const orphan = [];
  const staleTrials = [];

  const isCurrent = (key) => {
    const entry = entries[key];
    const text = typeof entry === 'string' ? entry : entry && entry.text;
    if (typeof text !== 'string' || text === '') return false;
    return typeof entry === 'string' || !entry.src || entry.src === sourceHash(english.get(key).text);
  };

  // Prose under these prefixes is skipped: the trial stays English.
  const englishOnly = [];
  // Starter code the generated code already carries, translated comments and all.
  const starterDone = [];
  const trialCode = (overlay && overlay.trialCode) || {};
  if (Object.keys(trialCode).length) {
    const trials = findTrials(next);
    for (const [id, block] of Object.entries(trialCode)) {
      const found = trials.get(id);
      if (!found || !block || typeof block !== 'object' || !block.fields) {
        orphan.push(`trialCode/${id}`);
        continue;
      }
      const prefix = `${found.prefix}/`;
      const prose = [...english].filter(([key, value]) => key.startsWith(prefix) && value.kind === 'prose');
      if (block.src !== trialCodeHash(found.trial) || !prose.every(([key]) => isCurrent(key))) {
        staleTrials.push(id);
        englishOnly.push(prefix);
        continue;
      }
      applyTrialCode(found.trial, block.fields);
      if (block.fields.starterCode !== undefined) starterDone.push(`${prefix}starterCode/`);
      if (block.fields.phases && typeof block.fields.phases === 'object') {
        for (const [phaseId, phaseFields] of Object.entries(block.fields.phases)) {
          if (phaseFields && typeof phaseFields === 'object' && phaseFields.starterCode !== undefined) {
            starterDone.push(`${prefix}bossBattle/phases/` + `${phaseId}/starterCode/`);
          }
        }
      }
    }
  }

  for (const [key, entry] of Object.entries(entries)) {
    const text = typeof entry === 'string' ? entry : entry && entry.text;
    if (typeof text !== 'string' || text === '') continue;
    const source = english.get(key);
    if (!source) {
      orphan.push(key);
      continue;
    }
    if (englishOnly.some((prefix) => key.startsWith(prefix))) {
      stale.push(key);
      continue;
    }
    if (starterDone.some((prefix) => key.startsWith(prefix))) continue;
    const expected = typeof entry === 'string' ? null : entry.src;
    if (expected && expected !== sourceHash(source.text)) {
      stale.push(key);
      continue;
    }
    if (setAtKey(next, key, text)) applied += 1;
    else orphan.push(key);
  }

  return { content: next, applied, stale, orphan, staleTrials };
}
