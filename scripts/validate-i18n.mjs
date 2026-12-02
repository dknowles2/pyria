#!/usr/bin/env node
/**
 * Translation checks (`npm run test:i18n`).
 *
 * English is the source of truth. Everything here either checks that a
 * translation still matches the English it was made from, or that a translation
 * has not altered something a machine reads rather than a child.
 *
 * Checks:
 *   1. The locale lists in web/js/i18n.js and worker/types.ts agree.
 *   2. Every data-i18n key in web/index.html exists in the catalog and matches
 *      the English text still inline in the markup.
 *   3. Every UI catalog key is reachable (no orphans) and every locale catalog
 *      only uses keys English defines. How web/js calls t() and tPlural() is
 *      checked by scripts/i18n-code-checks.mjs: the import resolves, no call
 *      runs at module scope, keys exist, and placeholders get their values.
 *   4. Content overlays: no stale entries (the English string changed), no
 *      orphan keys, nothing pointing at a frozen field.
 *   5. Markup parity: backtick code spans, **bold** markers, {placeholders}
 *      and newline counts match the English string.
 *   6. starterCode translations differ from English in comments only.
 *   7. Coverage report per locale, and a ratchet on how many prose literals
 *      are still hardcoded in web/js.
 *   8. Trial strings: each trial's generated code matches its table and still
 *      grades; a backtick span that quotes a translated string uses the
 *      translation; no untranslated grader message names a value the trial
 *      now spells differently; a translated trial has all its prose.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  CODE_WITH_COMMENTS_FIELDS,
  collectTranslatable,
  findTrials,
  isFrozenPath,
  sourceHash,
  trialCodeHash,
} from '../web/js/contentI18n.js';
import { SUPPORTED_LOCALES } from '../web/js/i18n.js';
import { messages as englishUi } from '../web/i18n/en.js';
import { checkI18nCalls } from './i18n-code-checks.mjs';
import { expectedManifest, generateTrialCode, trialTable } from './i18n-scaffold.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const problems = [];
const notes = [];

const fail = (where, detail) => problems.push(`${where}: ${detail}`);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const readJson = (rel) => JSON.parse(read(rel));

// ---- 1. the two locale lists must agree -----------------------------------
{
  const workerSrc = read('worker/types.ts');
  const match = workerSrc.match(/export const SUPPORTED_LOCALES = \[([^\]]*)\]/);
  if (!match) {
    fail('worker/types.ts', 'SUPPORTED_LOCALES not found');
  } else {
    const workerLocales = [...match[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const a = [...SUPPORTED_LOCALES].sort().join(',');
    const b = [...workerLocales].sort().join(',');
    if (a !== b) {
      fail(
        'worker/types.ts',
        `SUPPORTED_LOCALES [${b}] does not match web/js/i18n.js [${a}]. ` +
          'A hero could be set to a locale the client cannot render.'
      );
    }
  }
}

// ---- which locales to check ----------------------------------------------
// Every locale with files on disk, not only the shipped ones: a translation
// is written before its language is switched on, and mistakes in it should
// surface while it is being written. Staleness is the exception. For a shipped
// locale it fails, because a player would see English where they had a
// translation. For one still in progress it is only reported, so editing
// English does not turn CI red on unrelated work.
const shippedLocales = new Set(SUPPORTED_LOCALES.filter((l) => l !== 'en'));
const localesOnDisk = new Set([
  ...(fs.existsSync(path.join(ROOT, 'content/i18n'))
    ? fs
        .readdirSync(path.join(ROOT, 'content/i18n'))
        .filter((d) => fs.statSync(path.join(ROOT, 'content/i18n', d)).isDirectory())
    : []),
  ...fs
    .readdirSync(path.join(ROOT, 'web/i18n'))
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length)),
]);
const localesToCheck = [...new Set([...shippedLocales, ...localesOnDisk])].sort();

/** Fails for a shipped locale, notes for one still being translated. */
function staleProblem(locale, where, detail) {
  if (shippedLocales.has(locale)) fail(where, detail);
  else staleNotes.push(`${where}: ${detail}`);
}
const staleNotes = [];
const restampHint = (locale) =>
  `Retranslate it, then run \`node scripts/i18n-scaffold.mjs ${locale} --restamp\`, ` +
  'or empty its text to fall back to English.';

// ---- 2 & 3. UI catalog vs the markup it came from --------------------------
{
  const html = read('web/index.html');
  const usedKeys = new Set();

  // data-i18n="key" on an element whose content is a single text node.
  for (const m of html.matchAll(
    /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>([^<>]*)<\/\1\s*>/g
  )) {
    const [, , attrs, text] = m;
    const keyMatch = attrs.match(/\bdata-i18n="([^"]+)"/);
    if (!keyMatch) continue;
    const key = keyMatch[1];
    usedKeys.add(key);
    if (!(key in englishUi)) {
      fail('web/i18n/en.js', `web/index.html uses data-i18n="${key}" but the catalog has no such key`);
      continue;
    }
    const inline = decode(text.replace(/\s+/g, ' ').trim());
    if (englishUi[key] !== inline) {
      fail(
        'web/i18n/en.js',
        `"${key}" is ${JSON.stringify(englishUi[key])} but web/index.html still says ` +
          `${JSON.stringify(inline)}. Re-run scripts/i18n-extract.mjs or update the catalog.`
      );
    }
  }

  for (const m of html.matchAll(/\bdata-i18n-attr="([^"]+)"/g)) {
    for (const pair of m[1].split(',')) {
      const [, key] = pair.split(':').map((part) => part && part.trim());
      if (!key) continue;
      usedKeys.add(key);
      if (!(key in englishUi)) {
        fail('web/i18n/en.js', `web/index.html uses data-i18n-attr key "${key}" with no catalog entry`);
      }
    }
  }

  // Keys the code reaches. A key built at runtime from pieces is not
  // resolvable here, so reachability is: a literal t()/tPlural() call, or the
  // key appearing as a plain string literal, which is how indirect key tables
  // such as VISUAL_ERA_LABEL_KEYS in main.js refer to one.
  const jsDir = path.join(ROOT, 'web/js');
  const catalogKeys = new Set(Object.keys(englishUi));
  for (const name of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) usedKeys.add(m[1]);
    for (const m of src.matchAll(/\btPlural\(\s*'([^']+)'/g)) {
      usedKeys.add(`${m[1]}.one`);
      usedKeys.add(`${m[1]}.other`);
      usedKeys.add(m[1]);
    }
    for (const m of src.matchAll(/'([^'\\\n]+)'|"([^"\\\n]+)"/g)) {
      const literal = m[1] ?? m[2];
      if (catalogKeys.has(literal)) usedKeys.add(literal);
    }
  }

  // How the code calls t() and tPlural(): the import resolves, nothing runs at
  // module scope, literal keys exist, placeholders and passed values match.
  // These need a parser; see scripts/i18n-code-checks.mjs for why each exists.
  const jsSources = fs
    .readdirSync(jsDir)
    .filter((f) => f.endsWith('.js') && f !== 'i18n.js')
    .map((f) => ({ rel: `web/js/${f}`, text: fs.readFileSync(path.join(jsDir, f), 'utf8') }));
  for (const problem of checkI18nCalls(jsSources, englishUi)) {
    const [where, ...rest] = problem.split(': ');
    fail(where, rest.join(': '));
  }

  const orphans = Object.keys(englishUi).filter((key) => !usedKeys.has(key));
  if (orphans.length > 0) {
    fail(
      'web/i18n/en.js',
      `${orphans.length} catalog key(s) are never used; delete them or wire them up: ` +
        orphans.slice(0, 8).join(', ') +
        (orphans.length > 8 ? ', …' : '')
    );
  }

  // Locale catalogs may only use keys English defines.
  for (const locale of localesToCheck) {
    const rel = `web/i18n/${locale}.json`;
    if (!fs.existsSync(path.join(ROOT, rel))) {
      if (shippedLocales.has(locale)) {
        fail(rel, `locale "${locale}" is in SUPPORTED_LOCALES but has no UI catalog`);
      }
      continue;
    }
    const catalog = readJson(rel);
    const unknown = Object.keys(catalog).filter((key) => !(key in englishUi));
    if (unknown.length > 0) {
      fail(
        rel,
        `${unknown.length} key(s) not in English: ${unknown.slice(0, 5).join(', ')}. ` +
          `Run \`node scripts/i18n-scaffold.mjs ${locale}\` to drop them.`
      );
    }
    let translated = 0;
    for (const [key, entry] of Object.entries(catalog)) {
      if (!(key in englishUi)) continue;
      const text = typeof entry === 'string' ? entry : entry?.text;
      if (typeof text !== 'string' || text === '') continue;
      if (typeof entry === 'object' && (entry.stale || (entry.src && entry.src !== sourceHash(englishUi[key])))) {
        staleProblem(locale, rel, `"${key}" is stale: the English changed since it was translated. ${restampHint(locale)}`);
        continue;
      }
      checkMarkupParity(rel, key, englishUi[key], text);
      translated += 1;
    }
    const total = Object.keys(englishUi).length;
    notes.push(
      `UI  ${locale}${shippedLocales.has(locale) ? '' : ' (in progress)'}: ` +
        `${translated}/${total} keys (${pct(translated, total)})`
    );
  }
}

// ---- 4, 5, 6, 7. content overlays ----------------------------------------
const contentFiles = [
  ...fs.readdirSync(path.join(ROOT, 'content/eras')).sort().map((f) => `eras/${f}`),
  ...fs
    .readdirSync(path.join(ROOT, 'content/maps'))
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .sort()
    .map((f) => `maps/${f}`),
  'game.json',
  'catalog.json',
];

const englishContent = new Map();
let totalProse = 0;
for (const rel of contentFiles) {
  const strings = collectTranslatable(readJson(`content/${rel}`));
  englishContent.set(rel, strings);
  for (const value of strings.values()) if (value.kind === 'prose') totalProse += 1;
}

for (const locale of localesToCheck) {
  const dir = path.join(ROOT, 'content/i18n', locale);
  if (!fs.existsSync(dir)) {
    notes.push(`content ${locale}: no overlays yet (everything falls back to English)`);
    continue;
  }
  // The runtime only fetches overlays the manifest lists, so a file missing
  // from it is a translation that silently never reaches a player, and an
  // extra one is a fetch that changes nothing.
  const manifestRel = `content/i18n/${locale}/manifest.json`;
  const expected = expectedManifest(ROOT, locale).files;
  const listed = fs.existsSync(path.join(ROOT, manifestRel))
    ? readJson(manifestRel).files || []
    : [];
  const missingFromManifest = expected.filter((rel) => !listed.includes(rel));
  const extraInManifest = listed.filter((rel) => !expected.includes(rel));
  if (missingFromManifest.length > 0 || extraInManifest.length > 0) {
    fail(
      manifestRel,
      [
        missingFromManifest.length
          ? `does not list ${missingFromManifest.join(', ')}, so those translations never load`
          : '',
        extraInManifest.length
          ? `lists ${extraInManifest.join(', ')}, which hold no live translation`
          : '',
      ]
        .filter(Boolean)
        .join('; ') + `. Run \`node scripts/i18n-scaffold.mjs ${locale}\`.`
    );
  }

  let translated = 0;
  for (const rel of contentFiles) {
    const overlayRel = `content/i18n/${locale}/${rel}`;
    if (!fs.existsSync(path.join(ROOT, overlayRel))) continue;
    const overlay = readJson(overlayRel);
    const english = englishContent.get(rel);
    const tableOf = checkTrialStrings(locale, rel, overlayRel, overlay, english);
    for (const [key, entry] of Object.entries(overlay.entries || {})) {
      const text = typeof entry === 'string' ? entry : entry?.text;
      if (typeof text !== 'string' || text === '') continue;
      if (isFrozenPath(key)) {
        fail(overlayRel, `"${key}" points at a field that must stay in English`);
        continue;
      }
      const source = english.get(key);
      if (!source) {
        fail(overlayRel, `"${key}" does not match anything in content/${rel} (renamed or removed?)`);
        continue;
      }
      const stamped = typeof entry === 'string' ? null : entry.src;
      if (!stamped && !entry?.stale) {
        fail(overlayRel, `"${key}" has no src hash, so drift cannot be detected`);
      } else if (entry?.stale || stamped !== sourceHash(source.text)) {
        staleProblem(
          locale,
          overlayRel,
          `"${key}" is stale: the English text changed since it was translated. ${restampHint(locale)}`
        );
        continue;
      }
      const field = key.split('/').pop();
      if (CODE_WITH_COMMENTS_FIELDS.has(field)) {
        checkCodeCommentsOnly(overlayRel, key, source.text, text);
      } else {
        checkMarkupParity(overlayRel, key, source.text, text, tableOf(key));
        translated += 1;
      }
    }
  }
  notes.push(
    `content ${locale}${shippedLocales.has(locale) ? '' : ' (in progress)'}: ` +
      `${translated}/${totalProse} prose strings (${pct(translated, totalProse)})`
  );
}

// ---- ratchet on prose still hardcoded in web/js --------------------------
{
  const MAX_HARDCODED = 79; // lower this as surfaces move into the catalog

  // A CSS class list or selector, not something a child reads: only lowercase
  // words, digits and hyphens, and no sentence punctuation.
  const isClassList = (s) => /^[a-z0-9][a-z0-9\- ]*$/.test(s) && !/[.!?,:;'"]/.test(s);

  /**
   * What is left once the things that stand in for values are removed: a
   * ${...} interpolation and an HTML tag are both scaffolding around the
   * words, not words. An earlier version rejected any string containing `<`,
   * which hid every sentence with inline markup — most of modals.js.
   */
  const words = (s) => s.replace(/\$\{[^}]*\}/g, ' ').replace(/<[^>]*>/g, ' ');

  const isProse = (s) => {
    if (isClassList(s)) return false;
    const text = words(s);
    if (!/[A-Za-z]{2,}/.test(text)) return false;
    const parts = text.trim().split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
    if (parts.length < 2) return false;
    // Sentence-shaped: a capital, terminal punctuation, or an apostrophe.
    return /[A-Z]/.test(text) || /[.!?]/.test(text) || /'/.test(text);
  };

  /** A selector, a call, or styling: read by a machine, not by a child. */
  const codeish = (s) =>
    /=>|https?:|\bpx\b|rgba?\(|ui-monospace|^[.#][\w-]|^[\w-]+\(\)$|^[a-z-]+:\s*[^;]+;/.test(s);

  const STRINGS = /'([^'\\\n]{8,})'|"([^"\\\n]{8,})"|`([^`\\\n]{8,})`/g;
  let count = 0;
  const remaining = [];
  const jsDir = path.join(ROOT, 'web/js');

  /**
   * Spans of each template literal's body, so prose sitting as HTML text
   * inside one is counted too. A scan that only reads quoted JS literals
   * misses `<p>Some text</p>`, which is most of the text in modals.js.
   */
  const templateSpans = (src) => {
    const spans = [];
    let i = 0;
    while (i < src.length) {
      if (src[i] === '`' && src[i - 1] !== '\\') {
        let j = i + 1;
        while (j < src.length && !(src[j] === '`' && src[j - 1] !== '\\')) j += 1;
        spans.push([i + 1, j]);
        i = j + 1;
      } else {
        i += 1;
      }
    }
    return spans;
  };

  for (const name of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js') && !f.endsWith('.test.mjs'))) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    src.split('\n').forEach((line, i) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      for (const m of line.matchAll(STRINGS)) {
        const raw = m[1] ?? m[2] ?? m[3];
        if (!isProse(raw) || codeish(raw)) continue;
        count += 1;
        if (remaining.length < 10) remaining.push(`web/js/${name}:${i + 1}`);
      }
    });

    for (const [a, b] of templateSpans(src)) {
      const body = src.slice(a, b);
      for (const m of body.matchAll(/>([^<>`]+)</g)) {
        if (!isProse(m[1]) || codeish(m[1])) continue;
        count += 1;
        if (remaining.length < 10) {
          remaining.push(`web/js/${name}:${src.slice(0, a + m.index).split('\n').length}`);
        }
      }
    }
  }
  notes.push(`web/js prose literals not yet in the catalog: ${count} (ratchet ${MAX_HARDCODED})`);
  if (count > MAX_HARDCODED) {
    fail(
      'web/js',
      `${count} hardcoded prose literals exceeds the ratchet of ${MAX_HARDCODED}. ` +
        `Move the new strings into web/i18n/en.js, or raise the ratchet deliberately. ` +
        `First few: ${remaining.join(', ')}`
    );
  }
}

// ---- 8. trial strings -----------------------------------------------------
/**
 * Checks one overlay's trial string tables and the code generated from them.
 * Returns `tableOf(key)`: the table of the trial a prose key belongs to, so
 * markup parity can expect translated strings inside backtick spans.
 */
function checkTrialStrings(locale, rel, overlayRel, overlay, english) {
  const tables = overlay.trialStrings || {};
  const stored = overlay.trialCode || {};
  if (!Object.keys(tables).length && !Object.keys(stored).length) return () => null;

  const trials = findTrials(readJson(`content/${rel}`));
  const prefixes = [];
  const translatedTrials = new Map();
  for (const [id, block] of Object.entries(tables)) {
    const table = trialTable(block);
    if (!Object.keys(table).length) continue;
    if (!trials.has(id)) {
      fail(overlayRel, `trialStrings has "${id}", which is not a trial in content/${rel}`);
      continue;
    }
    translatedTrials.set(id, trials.get(id));
    prefixes.push([`${trials.get(id).prefix}/`, table]);
  }
  for (const id of Object.keys(stored)) {
    if (!translatedTrials.has(id)) {
      fail(overlayRel, `trialCode has "${id}" but no translated strings for it. Run \`node scripts/i18n-scaffold.mjs ${locale}\`.`);
    }
  }

  // Regenerate every translated trial whose stored code is current: the table
  // must still produce exactly what ships, and it must still grade.
  const current = new Map();
  for (const [id, found] of translatedTrials) {
    const block = stored[id];
    if (block && block.src !== trialCodeHash(found.trial)) {
      staleProblem(
        locale,
        overlayRel,
        `${id}'s translated strings were generated from older English code, so it plays in English. ` +
          `Run \`node scripts/i18n-scaffold.mjs ${locale}\` and fix anything it reports.`
      );
      continue;
    }
    current.set(id, found);
  }
  const { trialCode, errors } = generateTrialCode(current, tables, overlay.entries || {});
  for (const [id, problems] of Object.entries(errors)) {
    for (const problem of problems) fail(overlayRel, `${id}: ${problem}`);
  }
  for (const id of current.keys()) {
    if (errors[id]) continue;
    if (!stored[id] || JSON.stringify(stored[id]) !== JSON.stringify(trialCode[id])) {
      fail(
        overlayRel,
        `${id}'s trialCode does not match its translated strings. ` +
          `Run \`node scripts/i18n-scaffold.mjs ${locale}\`.`
      );
    }
  }

  for (const [id, found] of current) {
    const block = tables[id];
    // A message left in English that names a value the code now spells
    // differently would tell the child to print the wrong word.
    const renamed = Object.entries(block.strings).filter(
      ([en, entry]) => entry.kind !== 'message' && entry.text && entry.text !== en
    );
    for (const [message, entry] of Object.entries(block.strings)) {
      if (entry.kind !== 'message' || entry.text) continue;
      const named = renamed.filter(([en]) => mentions(message, en)).map(([en]) => en);
      if (named.length) {
        fail(
          overlayRel,
          `${id}: the grader message ${JSON.stringify(message)} is still English but names ` +
            `${named.map((en) => JSON.stringify(en)).join(', ')}, which the trial now spells ` +
            `${named.map((en) => JSON.stringify(block.strings[en].text)).join(', ')}. Translate the message too.`
        );
      }
    }
    // The runtime shows a translated trial only when all of its prose is
    // current too; anything less and the whole trial stays English.
    const prefix = `${found.prefix}/`;
    const missing = [...english].filter(([key, value]) => {
      if (!key.startsWith(prefix) || value.kind !== 'prose') return false;
      const entry = overlay.entries?.[key];
      return !entry || !entry.text || entry.stale || entry.src !== sourceHash(value.text);
    });
    if (missing.length) {
      staleProblem(
        locale,
        overlayRel,
        `${id} has translated strings but ${missing.length} prose string(s) without a current ` +
          `translation (${missing.slice(0, 3).map(([key]) => key.slice(prefix.length)).join(', ')}` +
          `${missing.length > 3 ? ', …' : ''}), so the whole trial plays in English.`
      );
    }
  }

  return (key) => {
    const hit = prefixes.find(([prefix]) => key.startsWith(prefix));
    return hit ? hit[1] : null;
  };
}

/** True when `text` contains `word` with no letter or digit touching it. */
function mentions(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(text);
}

/**
 * What a backtick span from English may become in a trial with translated
 * strings: the span with each quoted string (or the whole span, when it is
 * one) translated, or with every occurrence translated, for output spans that
 * join several strings. Without a table it may only stay as it is.
 */
function spanForms(span, table) {
  const inner = span.slice(1, -1);
  const keys = Object.keys(table || {})
    .filter((en) => table[en] !== en)
    .sort((a, b) => b.length - a.length);
  if (!keys.length) return [span];
  const alt = keys.map((en) => en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const precise =
    table[inner] !== undefined
      ? table[inner]
      : inner.replace(new RegExp(`(["'])(${alt})\\1`, 'g'), (_, q, en) => `${q}${table[en]}${q}`);
  const loose = inner.replace(new RegExp(alt, 'g'), (en) => table[en]);
  return [...new Set([`\`${precise}\``, `\`${loose}\``])];
}

// ---- helpers --------------------------------------------------------------
function pct(part, whole) {
  return whole === 0 ? '100%' : `${Math.round((part / whole) * 100)}%`;
}

function decode(text) {
  const map = {
    '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
    '&nbsp;': ' ', '&mdash;': '—', '&ndash;': '–', '&hellip;': '…',
  };
  return text
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip);/g, (m) => map[m])
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

/**
 * The Python inside a lesson is not translatable even when it sits in the
 * middle of a sentence, so the backtick spans, bold markers, placeholders and
 * line breaks a translation contains must be exactly the English ones.
 */
function checkMarkupParity(where, key, english, translated, table = null) {
  const spans = (text) => (text.match(/`[^`]*`/g) || []).slice().sort();
  const placeholders = (text) => (text.match(/\{\w+\}/g) || []).slice().sort();

  // In a trial with translated strings, a span quoting one must quote its
  // translation, because that is what the trial's code now says.
  const englishSpans = spans(english);
  const translatedSpans = spans(translated);
  const unmatched = englishSpans.map((span) => spanForms(span, table));
  const extra = [];
  for (const span of translatedSpans) {
    const at = unmatched.findIndex((forms) => forms.includes(span));
    if (at === -1) extra.push(span);
    else unmatched.splice(at, 1);
  }
  if (extra.length || unmatched.length) {
    const expected = englishSpans.map((span) => spanForms(span, table)[0]);
    fail(
      where,
      `"${key}" changed the Python in backticks: expected ${JSON.stringify(expected)}, ` +
        `translation has ${JSON.stringify(translatedSpans)}`
    );
  }

  const englishVars = placeholders(english);
  const translatedVars = placeholders(translated);
  if (englishVars.join(',') !== translatedVars.join(',')) {
    fail(
      where,
      `"${key}" changed the placeholders: English has ${JSON.stringify(englishVars)}, ` +
        `translation has ${JSON.stringify(translatedVars)}`
    );
  }

  const bold = (text) => (text.match(/\*\*/g) || []).length;
  if (bold(english) !== bold(translated)) {
    fail(where, `"${key}" has ${bold(translated)} ** markers, English has ${bold(english)}`);
  }

  const lines = (text) => text.split('\n').length;
  if (lines(english) !== lines(translated)) {
    fail(
      where,
      `"${key}" has ${lines(translated)} line(s), English has ${lines(english)}. ` +
        'Line breaks are layout, not prose.'
    );
  }
}

/**
 * Starter code may be translated in its `#` comments only: scripts/
 * validate-content.mjs checks the code itself with an AST, and a translated
 * identifier or string would stop the trial grading.
 */
function checkCodeCommentsOnly(where, key, english, translated) {
  const strip = (code) =>
    code
      .split('\n')
      .map((line) => {
        // Drop a trailing comment, but not a `#` inside a string literal.
        let inSingle = false;
        let inDouble = false;
        for (let i = 0; i < line.length; i += 1) {
          const ch = line[i];
          if (ch === "'" && !inDouble) inSingle = !inSingle;
          else if (ch === '"' && !inSingle) inDouble = !inDouble;
          else if (ch === '#' && !inSingle && !inDouble) return line.slice(0, i).trimEnd();
        }
        return line.trimEnd();
      })
      .join('\n');

  if (strip(english) !== strip(translated)) {
    fail(
      where,
      `"${key}" changed the starter code itself, not just its comments. ` +
        'Only `#` comment lines may be translated.'
    );
  }
}

// ---- one copy of the i18n runtime ------------------------------------------
// Each `?v=` query is a separate URL, so two specifiers for i18n.js load two
// copies of it, each with its own active locale and catalogs. setLocale()
// would then switch one copy while t() in some modules read the other.
{
  const specifiers = new Map();
  const jsDir = path.join(ROOT, 'web/js');
  for (const name of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    for (const m of src.matchAll(/from\s+'(\.\/(?:i18n|contentI18n)\.js(?:\?[^']*)?)'/g)) {
      const module = m[1].split('?')[0];
      if (!specifiers.has(module)) specifiers.set(module, new Map());
      const seen = specifiers.get(module);
      if (!seen.has(m[1])) seen.set(m[1], []);
      seen.get(m[1]).push(`web/js/${name}`);
    }
  }
  for (const [module, seen] of specifiers) {
    if (seen.size > 1) {
      fail(
        'web/js',
        `${module} is imported under ${seen.size} different URLs, which loads it more than once: ` +
          [...seen].map(([spec, files]) => `${spec} (${files.join(', ')})`).join('; ')
      );
    }
  }
}

// ---- report ---------------------------------------------------------------
for (const note of notes) console.log(`  ${note}`);
if (staleNotes.length > 0) {
  console.log(`  ${staleNotes.length} stale entr(y/ies) in locales not yet shipped (not a failure):`);
  for (const note of staleNotes.slice(0, 5)) console.log(`    ${note}`);
  if (staleNotes.length > 5) console.log(`    … and ${staleNotes.length - 5} more`);
}

if (problems.length > 0) {
  console.error(`\nTranslation check failed with ${problems.length} problem(s):\n`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error('\nSee docs/translation-support.md for the rules behind each check.');
  process.exit(1);
}

console.log(
  `\nTranslation check passed: ${Object.keys(englishUi).length} UI keys, ` +
    `${totalProse} translatable content strings, ` +
    `${SUPPORTED_LOCALES.length} locale(s) [${SUPPORTED_LOCALES.join(', ')}].`
);
