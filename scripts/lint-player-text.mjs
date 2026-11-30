#!/usr/bin/env node
/**
 * Enforce rule 0 of .agents/rules/lesson-authoring.md on player-facing text.
 *
 * Rule 0 (added in #153) is prose, so nothing checked it. #153 rewrote the
 * content JSON but left web/js untouched, and 42 violations sat in the
 * cutscenes, the fix-the-bug prompt and Pip's error translations for two more
 * PRs. This is that rule, executable.
 *
 * Scanned:
 *   content/eras/*.json, content/game.json, content/catalog.json  player-facing fields
 *   content/maps/*.json                     region names, entity labels,
 *                                           easter-egg titles and messages
 *   web/js/*.js                             prose string literals
 *   web/index.html, web/py-sandbox.html     visible text, a11y attributes + sandbox messages
 *
 * Not scanned, deliberately:
 *   site/                the parent-facing website, which AGENTS.md governs
 *                        separately and where terms like "Gouraud-shaded" are
 *                        correct.
 *   assets/world/maps_bundle.js  a dev-preview copy of content/maps read only
 *                        by assets/world/preview.html, and already stale.
 *   docs/, assets/, scripts/, worker/   not read by children.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const JARGON = [
  'syntax', 'snippet', 'parameter', 'argument', 'attribute', 'method', 'override',
  'subclass', 'superclass', 'iterate', 'concatenate', 'invoke', 'negate',
  'immutable', 'mutable', 'deduplicate', 'invariant', 'runtime exception',
  'zero-based index', 'expression', 'comprehension', 'data structure',
];
const PURPLE = [
  'sabotaged', 'diorama', 'isometric', 'Gouraud', 'cascading', 'coral fronds',
  'sea-lanes', 'shimmering', 'gleaming', 'woven from', 'Cistern Gate',
  'silent rune cage',
];
// British spellings and stiff/mannered pet phrases that slipped into prose.
// Checked outside backticks so literal Python identifiers (`colours`, `colour_count`) still pass.
const BRITISH_OR_MANNERED = [
  { label: 'British spelling "colour"', re: /\bcolours?\b/i },
  { label: 'British spelling "fuelled"', re: /\b(un)?fuelled\b/i },
  { label: 'British spelling "totalling"', re: /\btotalling\b/i },
  { label: 'British spelling "labelled"', re: /\blabelled\b/i },
  { label: 'British spelling "behaviour"', re: /\bbehaviours?\b/i },
  { label: 'British spelling "normalise"', re: /\bnormalis(e|ed|es|ing)\b/i },
  { label: 'two-word "for ever"', re: /\bfor ever\b/i },
  { label: 'stiff phrase "spare spaces"', re: /\bspare spaces\b/i },
  { label: 'pet phrase "hands/handing back"', re: /\bhand(s|ing|ed)? back\b/i },
  { label: 'stiff idiom "pulling their weight"', re: /\bpulling (their|its) weight\b/i },
];
// Rule 0 bans hype *openers* and sound effects, not every capital letter: the
// shout() lessons legitimately print GALE!, FIRE! and NACRE FREE!, and those are
// also the right answers to multiple-choice trials. So match the words rule 0
// names, plus shouted caps carrying a doubled !! or ?!, which ordinary program
// output never has.
const HYPE_WORDS = /\b(WOOHOO|IMPOSSIBLE|BOOM|RUMBLE|GAAAH|WHOA|BZZZT)\b|Splash-sparkle|Squawk-roar|Clink-whirrr/;
const HYPE_SHOUT = /[A-Z]{3,}(!!|\?!|!\?)/;
const isHype = (s) => HYPE_WORDS.test(s) || HYPE_SHOUT.test(s);
const EM_DASH = '—';

// Stems so "parameters", "iterating" and "methods" are caught too.
const JARGON_RE = new Map(
  JARGON.map((w) => [w, new RegExp(`\\b${w.replace(/e$/, '')}(e|es|s|ing|d|ed)?\\b`, 'i')])
);

/** Known non-copy matches. A stale entry is an error so this list cannot rot. */
const ALLOW = [
  { file: 'web/js/modals.js', text: 'mc-code-snippet', why: 'CSS class name (web/css/style.css), not copy' },
  { file: 'web/js/pyRunner.js', text: 'object has no attribute', why: "matches CPython's own AttributeError text" },
  // Both of these moved into the catalog from web/js/main.js unchanged. They
  // only surface now because every catalog value is linted, where the old
  // web/js scan matched prose-shaped literals and skipped title-case ones.
  {
    file: 'web/i18n/en.js',
    text: '32-Bit Isometric',
    why: 'fixed hardware-era label, matching README.md and the era visualStyle, not lesson prose',
  },
  {
    // Covers the title card, and the from/to labels on the era wipe, which all
    // spell the era in capitals. Narrow enough that a sentence merely using the
    // word still fails: it has to contain this exact era name.
    file: 'web/i18n/en.js',
    text: '32-BIT ISOMETRIC',
    why: 'cutscene era cards naming the same fixed hardware era as the label above',
  },
  {
    file: 'web/i18n/en.js',
    text: '64-BIT N64 GOURAUD 3D',
    why: "minimap renderer badge, matching era-04's visualStyle; graphics jargon in a HUD label, so worth a copy review of its own",
  },
  {
    file: 'web/i18n/en.js',
    text: 'Forge Your Hero — Pyria',
    why: 'browser tab title; the dash separates the page from the game name rather than joining a sentence',
  },
  // Pure separator templates: no words of their own, only placeholders and the
  // punctuation between them, in a tab title or a modal subtitle. Listed one by
  // one rather than as a blanket " — " rule so a real sentence with an em-dash
  // still fails.
  { file: 'web/i18n/en.js', text: '{hero} — Pyria', why: 'tab title separator, no prose' },
  { file: 'web/i18n/en.js', text: '{hero} · {realm} — Pyria', why: 'tab title separator, no prose' },
  { file: 'web/i18n/en.js', text: '{realm} — {trial}', why: 'cutscene subtitle separator, no prose' },
  { file: 'web/i18n/en.js', text: '{trial} — {step}', why: 'trial step title separator, no prose' },
];
const allowUsed = new Set();

function allowed(file, text) {
  for (const [i, a] of ALLOW.entries()) {
    if (a.file === file && text.includes(a.text)) {
      allowUsed.add(i);
      return true;
    }
  }
  return false;
}

/** A jargon word inside `backticks` is naming code, not talking to the child. */
function jargonOutsideCode(text, re) {
  const global = new RegExp(re.source, 'gi');
  for (const m of text.matchAll(global)) {
    const before = text.slice(0, m.index);
    if ((before.split('`').length - 1) % 2 === 0) return true;
  }
  return false;
}

const findings = [];
function check(file, where, text) {
  if (allowed(file, text)) return;
  const why = [];
  if (text.includes(EM_DASH)) why.push('em-dash');
  for (const w of PURPLE) if (text.toLowerCase().includes(w.toLowerCase())) why.push(`fancy word "${w}"`);
  for (const [w, re] of JARGON_RE) if (jargonOutsideCode(text, re)) why.push(`jargon "${w}"`);
  for (const { label, re } of BRITISH_OR_MANNERED) if (jargonOutsideCode(text, re)) why.push(label);
  if (isHype(text)) why.push('all-caps hype or sound effect');
  if (why.length > 0) {
    findings.push({ file, where, why, text: text.length > 120 ? `${text.slice(0, 117)}...` : text });
  }
}

// ---- content JSON: the player-facing fields rule 0 lists --------------------
const FIELDS = new Set([
  'storyPrompt', 'objective', 'bugSummary', 'prompt', 'label', 'explanation',
  'tier1_nudge', 'tier2_pattern', 'tier3_walkthrough', 'workedExample',
  'storyIntro', 'storyOutro', 'rescueDialogue', 'description', 'text', 'title',
  'name', 'message', 'category', 'eraLabel',
]);

function walkJson(node, keyPath, visit) {
  if (Array.isArray(node)) {
    node.forEach((v, i) => walkJson(v, `${keyPath}[${i}]`, visit));
  } else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) walkJson(v, keyPath ? `${keyPath}.${k}` : k, visit);
  } else if (typeof node === 'string') {
    visit(keyPath, node);
  }
}

const contentFiles = [
  'content/game.json',
  'content/catalog.json',
  ...fs.readdirSync(path.join(ROOT, 'content/eras')).filter((f) => f.endsWith('.json')).sort()
    .map((f) => `content/eras/${f}`),
  // Map labels are player-visible: they name the markers on the overworld.
  // schema.json is the JSON Schema, not content.
  ...fs.readdirSync(path.join(ROOT, 'content/maps')).filter((f) => f.endsWith('.json') && f !== 'schema.json').sort()
    .map((f) => `content/maps/${f}`),
];
for (const rel of contentFiles) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
  walkJson(data, '', (keyPath, text) => {
    const leaf = keyPath.split('.').pop().replace(/\[\d+\]$/, '');
    if (FIELDS.has(leaf)) check(rel, keyPath, text);
  });
}

// ---- web/i18n/en.js: the UI message catalog --------------------------------
// Player-facing chrome now lives here rather than inline in web/js, so rule 0
// has to apply to it. Every value is text a child reads.
{
  const rel = 'web/i18n/en.js';
  const { messages } = await import(`../${rel}`);
  for (const [key, text] of Object.entries(messages)) {
    if (typeof text === 'string') check(rel, key, text);
  }
}

// ---- web/js: prose string literals ----------------------------------------
const STRINGS = /'([^'\\\n]{12,})'|"([^"\\\n]{12,})"|`([^`\\\n]{12,})`/g;
const isProse = (s) => / [a-z]/.test(s) && /[a-z] [a-z]/.test(s);

for (const name of fs.readdirSync(path.join(ROOT, 'web/js')).filter((f) => f.endsWith('.js')).sort()) {
  const rel = `web/js/${name}`;
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
  lines.forEach((line, i) => {
    for (const m of line.matchAll(STRINGS)) {
      const text = m[1] ?? m[2] ?? m[3];
      if (isProse(text)) check(rel, `line ${i + 1}`, text);
    }
  });
}

// ---- web/index.html: visible text and the attributes a child hears ---------
{
  const rel = 'web/index.html';
  const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const lineOf = (idx) => src.slice(0, idx).split('\n').length;
  for (const m of src.matchAll(/>([^<>{}]{12,})</g)) {
    const text = m[1].trim();
    if (isProse(text)) check(rel, `line ${lineOf(m.index)}`, text);
  }
  for (const m of src.matchAll(/(?:title|aria-label|placeholder)="([^"]{12,})"/g)) {
    if (isProse(m[1])) check(rel, `line ${lineOf(m.index)}`, m[1]);
  }
}

// ---- web/py-sandbox.html: player-facing error & workshop prose -------------
{
  const rel = 'web/py-sandbox.html';
  const pyLineStrings = /'([^'\\\n]*)'|"([^"\\\n]*)"/g;
  const lines = fs.readFileSync(path.join(ROOT, rel), 'utf8').split('\n');
  lines.forEach((line, i) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('<!--')) return;
    for (const m of line.matchAll(pyLineStrings)) {
      const text = m[1] ?? m[2];
      if (text.length >= 12 && isProse(text)) check(rel, `line ${i + 1}`, text);
    }
  });
}

// ---- report ---------------------------------------------------------------
const stale = ALLOW.filter((_, i) => !allowUsed.has(i));
if (findings.length > 0) {
  console.error(`Player-facing text check failed with ${findings.length} violation(s) of rule 0 in .agents/rules/lesson-authoring.md:\n`);
  for (const f of findings) {
    console.error(`  ${f.file} (${f.where}): ${f.why.join(', ')}`);
    console.error(`      ${f.text}`);
  }
  console.error('\nRule 0: short everyday words for a 10-year-old. No em-dashes, no fancy words,');
  console.error('no all-caps hype or sound effects, and no unexplained coding jargon.');
}
if (stale.length > 0) {
  console.error(`\n${stale.length} stale ALLOW entr(y/ies) in scripts/lint-player-text.mjs match nothing any more; delete them:`);
  for (const a of stale) console.error(`  - ${a.file}: ${JSON.stringify(a.text)} (${a.why})`);
}
if (findings.length > 0 || stale.length > 0) process.exit(1);
console.log(`Player-facing text check passed: ${contentFiles.length} content files + web/i18n/en.js + web/js + web/index.html + web/py-sandbox.html clean against rule 0.`);
