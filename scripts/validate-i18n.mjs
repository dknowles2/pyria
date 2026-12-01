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
 *      only uses keys English defines.
 *   4. Content overlays: no stale entries (the English string changed), no
 *      orphan keys, nothing pointing at a frozen field.
 *   5. Markup parity: backtick code spans, **bold** markers, {placeholders}
 *      and newline counts match the English string.
 *   6. starterCode translations differ from English in comments only.
 *   7. Coverage report per locale, and a ratchet on how many prose literals
 *      are still hardcoded in web/js.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {
  CODE_WITH_COMMENTS_FIELDS,
  collectTranslatable,
  isFrozenPath,
  sourceHash,
} from '../web/js/contentI18n.js';
import { SUPPORTED_LOCALES } from '../web/js/i18n.js';
import { messages as englishUi } from '../web/i18n/en.js';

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

  // The reverse of the orphan check: a t() call naming a key the catalog does
  // not have renders as the raw key in front of a child, and nothing else
  // would catch it until someone opened that exact screen.
  for (const name of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) {
      if (!(m[1] in englishUi)) {
        fail(`web/js/${name}`, `t('${m[1]}') names a key that web/i18n/en.js does not define`);
      }
    }
    for (const m of src.matchAll(/\btPlural\(\s*'([^']+)'/g)) {
      const hasForm = Object.keys(englishUi).some((key) => key.startsWith(`${m[1]}.`));
      if (!hasForm) {
        fail(
          `web/js/${name}`,
          `tPlural('${m[1]}') has no '${m[1]}.one' / '${m[1]}.other' entries in web/i18n/en.js`
        );
      }
    }
  }

  // A module that calls t() or tPlural() without importing it throws a
  // ReferenceError the moment that line runs, which may be deep in a realm
  // nobody opens during a test. Parsing cannot see it, so check it here.
  for (const name of fs.readdirSync(jsDir).filter((f) => f.endsWith('.js') && f !== 'i18n.js')) {
    const src = fs.readFileSync(path.join(jsDir, name), 'utf8');
    const imported = new Set();
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'[^']*\bi18n\.js[^']*'/g)) {
      for (const part of m[1].split(',')) {
        const local = part.trim().split(/\s+as\s+/).pop().trim();
        if (local) imported.add(local);
      }
    }
    for (const helper of ['t', 'tPlural']) {
      const calls = new RegExp(`\\b${helper}\\(\\s*'[^']+'`).test(src);
      if (!calls || imported.has(helper)) continue;
      const declared = new RegExp(`\\b(?:function|const|let|var)\\s+${helper}\\b`).test(src);
      if (declared) continue;
      fail(
        `web/js/${name}`,
        `calls ${helper}() but never imports it from i18n.js, so that line throws at runtime`
      );
    }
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
  for (const locale of SUPPORTED_LOCALES) {
    if (locale === 'en') continue;
    const rel = `web/i18n/${locale}.json`;
    if (!fs.existsSync(path.join(ROOT, rel))) {
      fail(rel, `locale "${locale}" is in SUPPORTED_LOCALES but has no UI catalog`);
      continue;
    }
    const catalog = readJson(rel);
    const unknown = Object.keys(catalog).filter((key) => !(key in englishUi));
    if (unknown.length > 0) {
      fail(rel, `${unknown.length} key(s) not in English: ${unknown.slice(0, 5).join(', ')}`);
    }
    const translated = Object.keys(englishUi).filter(
      (key) => typeof catalog[key] === 'string' && catalog[key] !== ''
    ).length;
    notes.push(
      `UI  ${locale}: ${translated}/${Object.keys(englishUi).length} keys ` +
        `(${pct(translated, Object.keys(englishUi).length)})`
    );
    for (const [key, text] of Object.entries(catalog)) {
      if (typeof text !== 'string' || !(key in englishUi)) continue;
      checkMarkupParity(rel, key, englishUi[key], text);
    }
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

for (const locale of SUPPORTED_LOCALES) {
  if (locale === 'en') continue;
  const dir = path.join(ROOT, 'content/i18n', locale);
  if (!fs.existsSync(dir)) {
    notes.push(`content ${locale}: no overlays yet (everything falls back to English)`);
    continue;
  }
  // The runtime only fetches overlays the manifest lists, so a file missing
  // from it is a translation that silently never reaches a player.
  const manifestRel = `content/i18n/${locale}/manifest.json`;
  const onDisk = contentFiles.filter((rel) =>
    fs.existsSync(path.join(ROOT, `content/i18n/${locale}/${rel}`))
  );
  if (!fs.existsSync(path.join(ROOT, manifestRel))) {
    fail(
      manifestRel,
      `missing, so none of the ${onDisk.length} overlay file(s) for "${locale}" would load. ` +
        'Run `node scripts/i18n-extract.mjs --manifests`.'
    );
  } else {
    const listed = new Set(readJson(manifestRel).files || []);
    const unlisted = onDisk.filter((rel) => !listed.has(rel));
    const phantom = [...listed].filter(
      (rel) => !fs.existsSync(path.join(ROOT, `content/i18n/${locale}/${rel}`))
    );
    if (unlisted.length > 0) {
      fail(
        manifestRel,
        `does not list ${unlisted.join(', ')}, so those translations would never load. ` +
          'Run `node scripts/i18n-extract.mjs --manifests`.'
      );
    }
    if (phantom.length > 0) {
      fail(manifestRel, `lists file(s) that do not exist: ${phantom.join(', ')}`);
    }
  }

  let translated = 0;
  for (const rel of contentFiles) {
    const overlayRel = `content/i18n/${locale}/${rel}`;
    if (!fs.existsSync(path.join(ROOT, overlayRel))) continue;
    const overlay = readJson(overlayRel);
    const english = englishContent.get(rel);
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
      if (!stamped) {
        fail(overlayRel, `"${key}" has no src hash, so drift cannot be detected`);
      } else if (stamped !== sourceHash(source.text)) {
        fail(
          overlayRel,
          `"${key}" is stale: the English text changed since it was translated. ` +
            'Retranslate it and restamp src, or delete the entry to fall back to English.'
        );
        continue;
      }
      const field = key.split('/').pop();
      if (CODE_WITH_COMMENTS_FIELDS.has(field)) {
        checkCodeCommentsOnly(overlayRel, key, source.text, text);
      } else {
        checkMarkupParity(overlayRel, key, source.text, text);
        translated += 1;
      }
    }
  }
  notes.push(`content ${locale}: ${translated}/${totalProse} prose strings (${pct(translated, totalProse)})`);
}

// ---- ratchet on prose still hardcoded in web/js --------------------------
{
  const MAX_HARDCODED = 80; // lower this as surfaces move into the catalog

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
function checkMarkupParity(where, key, english, translated) {
  const spans = (text) => (text.match(/`[^`]*`/g) || []).slice().sort();
  const placeholders = (text) => (text.match(/\{\w+\}/g) || []).slice().sort();

  const englishSpans = spans(english);
  const translatedSpans = spans(translated);
  if (englishSpans.join('\u0000') !== translatedSpans.join('\u0000')) {
    fail(
      where,
      `"${key}" changed the Python in backticks: English has ${JSON.stringify(englishSpans)}, ` +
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

// ---- report ---------------------------------------------------------------
for (const note of notes) console.log(`  ${note}`);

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
