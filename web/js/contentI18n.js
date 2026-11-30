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
];

export function isFrozenPath(key) {
  return FROZEN_PATHS.some((rule) => rule.re.test(key));
}

export function frozenPathReason(key) {
  const hit = FROZEN_PATHS.find((rule) => rule.re.test(key));
  return hit ? hit.why : null;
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
      else if (CODE_WITH_COMMENTS_FIELDS.has(field)) visit(key, value, 'code-comments');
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
 * Applies a locale overlay to a parsed content file, returning a new object.
 *
 * An entry is skipped when its `src` hash no longer matches the English string,
 * so an edit to content/ falls back to English for that one key rather than
 * showing a translation of text that no longer exists. Entries pointing at
 * content that has been removed are skipped too.
 *
 * Returns `{ content, applied, stale, orphan }`.
 */
export function applyOverlay(content, overlay) {
  const next = structuredClone(content);
  const entries = (overlay && overlay.entries) || {};
  const english = collectTranslatable(content);
  let applied = 0;
  const stale = [];
  const orphan = [];

  for (const [key, entry] of Object.entries(entries)) {
    const text = typeof entry === 'string' ? entry : entry && entry.text;
    if (typeof text !== 'string' || text === '') continue;
    const source = english.get(key);
    if (!source) {
      orphan.push(key);
      continue;
    }
    const expected = typeof entry === 'string' ? null : entry.src;
    if (expected && expected !== sourceHash(source.text)) {
      stale.push(key);
      continue;
    }
    if (setAtKey(next, key, text)) applied += 1;
    else orphan.push(key);
  }

  return { content: next, applied, stale, orphan };
}
