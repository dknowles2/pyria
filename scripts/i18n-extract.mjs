#!/usr/bin/env node
/**
 * Marks translatable text in web/index.html and emits the matching UI catalog
 * entries for web/i18n/en.js.
 *
 * The codemod only ADDS attributes. It never rewrites or removes the English
 * text, so markup cannot be corrupted and the page still reads as English
 * source. At runtime applyDomTranslations() overwrites the text when a
 * non-English locale is active; in English it writes back the same string.
 *
 * `npm run test:i18n` then checks that every data-i18n key in the HTML still
 * matches its catalog entry, which is what keeps the two in step.
 *
 * Also regenerates content/i18n/<locale>/manifest.json, which lists the overlay
 * files a locale actually has. The runtime reads it so it never speculatively
 * requests an overlay for a file nobody has translated.
 *
 * Usage:
 *   node scripts/i18n-extract.mjs              # report what it would mark
 *   node scripts/i18n-extract.mjs --write      # mark the HTML, print catalog entries
 *   node scripts/i18n-extract.mjs --manifests  # rewrite the overlay manifests
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TARGET = 'web/index.html';
const WRITE = process.argv.includes('--write');
const MANIFESTS = process.argv.includes('--manifests');

/**
 * Rewrites content/i18n/<locale>/manifest.json from the overlay files actually
 * present, so the runtime knows what to fetch without guessing.
 */
function writeManifests() {
  const i18nRoot = path.join(ROOT, 'content/i18n');
  if (!fs.existsSync(i18nRoot)) {
    console.log('No content/i18n directory yet; nothing to do.');
    return;
  }
  for (const locale of fs.readdirSync(i18nRoot)) {
    const localeDir = path.join(i18nRoot, locale);
    if (!fs.statSync(localeDir).isDirectory()) continue;
    const files = [];
    const walk = (dir, prefix) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
        if (entry.isDirectory()) walk(path.join(dir, entry.name), rel);
        else if (entry.name.endsWith('.json') && rel !== 'manifest.json') files.push(rel);
      }
    };
    walk(localeDir, '');
    files.sort();
    fs.writeFileSync(
      path.join(localeDir, 'manifest.json'),
      `${JSON.stringify({ locale, files }, null, 2)}\n`
    );
    console.log(`content/i18n/${locale}/manifest.json: ${files.length} overlay file(s)`);
  }
}

if (MANIFESTS) {
  writeManifests();
  process.exit(0);
}

const SKIP_TAGS = new Set(['script', 'style', 'title', 'option', 'code', 'pre', 'textarea']);
const ATTRS = ['title', 'aria-label', 'placeholder'];
const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

/**
 * Brand and character names. They stay English for the same reason
 * contentI18n.js freezes dragon names: they appear inside the frozen
 * expectOutput and testCode literals a trial grades against.
 */
const PROPER_NAMES = new Set([
  'pyria', 'pip', 'nova', 'bram', 'spark', 'lord null', 'elder ada', 'python',
]);

const ENTITIES = {
  '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'",
  '&nbsp;': '\u00a0', '&mdash;': '\u2014', '&ndash;': '\u2013', '&hellip;': '\u2026',
};

/** applyDomTranslations writes textContent, so the catalog holds decoded text. */
function decodeEntities(text) {
  return text
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp|mdash|ndash|hellip);/g, (m) => ENTITIES[m])
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCodePoint(parseInt(code, 16)));
}

/** Prose a child reads, as opposed to a number, an icon, or a CSS token. */
function isTranslatable(text) {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  // Needs at least one real word.
  if (!/[A-Za-z]{2,}/.test(trimmed)) return false;
  // Not a bare number, percentage, or separator.
  if (/^[\d\s.%:,\-+/|·—–]+$/.test(trimmed)) return false;
  // Brand and character names, and single all-caps words like a logotype.
  const bare = decodeEntities(trimmed)
    .replace(/[^\p{L}\p{N}\s']/gu, '')
    .trim()
    .toLowerCase();
  if (PROPER_NAMES.has(bare)) return false;
  const words = bare.split(/\s+/).filter(Boolean);
  if (words.length === 1 && trimmed === trimmed.toUpperCase()) return false;
  return true;
}

/** `Open Console →` -> `open-console`, for a key that reads like the text. */
function slug(text) {
  const words = decodeEntities(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const slugged = words.slice(0, 4).join('-');
  return slugged || 'text';
}

function build() {
  const file = path.join(ROOT, TARGET);
  let src = fs.readFileSync(file, 'utf8');

  // Blank out regions we must not touch, keeping offsets so indexes stay valid.
  const masked = src.replace(
    /<(script|style|textarea|pre|code)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi,
    (m) => ' '.repeat(m.length)
  );

  const catalog = new Map();
  const edits = [];
  const usedKeys = new Set();

  // Build an open-element stack over the document once, so a key's section is
  // the nearest ANCESTOR with an id rather than whichever id happened to appear
  // last. A sibling's id would name the key after an unrelated element.
  const sectionAt = (() => {
    const marks = [];
    const stack = [];
    const TAG = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
    for (const m of masked.matchAll(TAG)) {
      const [, closing, tag, attrs, selfClose] = m;
      const name = tag.toLowerCase();
      if (closing) {
        for (let i = stack.length - 1; i >= 0; i -= 1) {
          if (stack[i].tag === name) {
            stack.length = i;
            break;
          }
        }
      } else if (!VOID_TAGS.has(name) && !selfClose) {
        const id = (attrs.match(/\bid="([A-Za-z][\w-]*)"/) || [])[1] || null;
        stack.push({ tag: name, id });
      }
      marks.push({ at: m.index, ids: stack.map((f) => f.id).filter(Boolean) });
    }
    return (index) => {
      let ids = [];
      for (const mark of marks) {
        if (mark.at > index) break;
        ids = mark.ids;
      }
      const own = ids[ids.length - 1];
      if (!own) return 'app';
      return own
        .replace(/^(screen|btn|link|modal)-/, '')
        .replace(/[^\w-]/g, '')
        .toLowerCase();
    };
  })();

  const sectionFor = sectionAt;

  function uniqueKey(base) {
    if (!usedKeys.has(base)) {
      usedKeys.add(base);
      return base;
    }
    let n = 2;
    while (usedKeys.has(`${base}-${n}`)) n += 1;
    const key = `${base}-${n}`;
    usedKeys.add(key);
    return key;
  }

  // ---- element text: only elements whose whole content is one text node ----
  const ELEMENT = /<([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>([^<>]+)<\/\1\s*>/g;
  for (const m of masked.matchAll(ELEMENT)) {
    const [whole, tag, attrs, text] = m;
    if (SKIP_TAGS.has(tag.toLowerCase())) continue;
    if (!isTranslatable(text)) continue;
    if (/\bdata-i18n=/.test(attrs)) continue;
    const real = src.slice(m.index, m.index + whole.length);
    const realText = real.slice(real.indexOf('>') + 1, real.lastIndexOf('</'));
    const key = uniqueKey(`ui.${sectionFor(m.index)}.${slug(text)}`);
    catalog.set(key, decodeEntities(realText.replace(/\s+/g, ' ').trim()));
    // Insert the attribute right after the tag name.
    edits.push({ at: m.index + 1 + tag.length, insert: ` data-i18n="${key}"` });
  }

  // ---- attributes a child hears or reads on hover ----
  for (const attr of ATTRS) {
    const re = new RegExp(`\\b${attr}="([^"]+)"`, 'g');
    for (const m of masked.matchAll(re)) {
      if (!isTranslatable(m[1])) continue;
      // Find the opening tag this attribute belongs to.
      const tagStart = masked.lastIndexOf('<', m.index);
      const tagEnd = masked.indexOf('>', m.index);
      if (tagStart === -1 || tagEnd === -1) continue;
      const openTag = masked.slice(tagStart, tagEnd + 1);
      if (/\bdata-i18n-attr=/.test(openTag)) continue;
      const tagName = (openTag.match(/^<([a-zA-Z][\w-]*)/) || [])[1] || 'el';
      if (SKIP_TAGS.has(tagName.toLowerCase())) continue;
      const key = uniqueKey(`ui.${sectionFor(tagStart)}.${attr.replace(/-/g, '')}.${slug(m[1])}`);
      catalog.set(
        key,
        decodeEntities(src.slice(m.index, m.index + m[0].length).slice(attr.length + 2, -1))
      );
      edits.push({ at: tagStart + 1 + tagName.length, insert: ` data-i18n-attr="${attr}:${key}"` });
    }
  }

  // Apply right-to-left so earlier offsets stay valid.
  edits.sort((a, b) => b.at - a.at);
  let out = src;
  for (const edit of edits) {
    out = out.slice(0, edit.at) + edit.insert + out.slice(edit.at);
  }

  return { src, out, catalog, count: edits.length };
}

const { out, catalog, count } = build();

if (WRITE) {
  fs.writeFileSync(path.join(ROOT, TARGET), out);
  const lines = [...catalog.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, text]) => `  ${JSON.stringify(key)}: ${JSON.stringify(text)},`);
  fs.writeFileSync(
    path.join(ROOT, 'scripts/.i18n-ui-entries.txt'),
    `${lines.join('\n')}\n`
  );
  console.log(`Marked ${count} strings in ${TARGET}.`);
  console.log(`Catalog entries written to scripts/.i18n-ui-entries.txt (${catalog.size} keys).`);
} else {
  console.log(`${count} strings would be marked in ${TARGET}:`);
  for (const [key, text] of [...catalog.entries()].slice(0, 20)) {
    console.log(`  ${key}  =>  ${JSON.stringify(text).slice(0, 72)}`);
  }
  if (catalog.size > 20) console.log(`  … and ${catalog.size - 20} more`);
}
