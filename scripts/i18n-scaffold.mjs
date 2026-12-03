#!/usr/bin/env node
/**
 * Writes and maintains the translation files for one locale.
 *
 *   node scripts/i18n-scaffold.mjs es                # create or update every file
 *   node scripts/i18n-scaffold.mjs es --restamp      # accept retranslated stale entries
 *   node scripts/i18n-scaffold.mjs es --fill-matches # reuse exact-src translations across files
 *   node scripts/i18n-scaffold.mjs es --check        # change nothing; exit 1 if out of date
 *
 * It writes one overlay per content file under content/i18n/<locale>/, the UI
 * catalog web/i18n/<locale>.json, and content/i18n/<locale>/manifest.json.
 *
 * Every translatable string gets an entry with its English beside it, so a
 * translator, or a reviewer checking a machine pass, can read both together:
 *
 *   "realms/realm-01-meadow/name": { "src": "…", "en": "Whispering Meadow", "text": "" }
 *
 * An empty `text` is untranslated and falls back to English. `src` is the hash
 * of the English the translation was made from, so the runtime and
 * `npm run test:i18n` can tell when English has moved on.
 *
 * Running it again is safe. It adds new strings, removes ones the English no
 * longer has, keeps every translation, and when English changes under a
 * translation it marks the entry instead of discarding it:
 *
 *   { "src": "<old hash>", "en": "<new English>", "enBefore": "<old English>",
 *     "text": "<old translation>", "stale": true }
 *
 * To clear one, update `text`, delete the `"stale": true` line, then run with
 * --restamp, which points `src` at the current English for every entry whose
 * flag was removed. Entries still marked stale are left alone.
 *
 * `en`, `enBefore`, `stale` and `commentsOnly` are for people. The asset build
 * strips them, along with empty and stale entries, before files ship.
 *
 * Strings inside a trial's Python (what it asks the child to print, the values
 * it compares, its grader's messages) are translated through a per-trial table
 * in each era overlay, keyed by the English string itself:
 *
 *   "trialStrings": { "trial-16-09-r6": { "strings": {
 *     "SOLD OUT": { "kind": "printed", "text": "AGOTADO" },
 *     "rope":     { "kind": "value",   "text": "cuerda" } } } }
 *
 * From that table scripts/i18n_trial_strings.py rewrites the trial's code,
 * recomputes its expected results and grades it, and the result is written to
 * `trialCode`, which is what ships. A translation whose English string is gone
 * moves to the trial's `unused` list so it can be reused. A trial with any
 * translated string is all or nothing at run time: every prose string in it
 * needs a current translation too, or the whole trial stays English.
 */
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  collectTranslatable,
  findTrials,
  sourceHash,
  trialCodeHash,
} from '../web/js/contentI18n.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TRIAL_STRINGS_PY = path.join(REPO_ROOT, 'scripts', 'i18n_trial_strings.py');

/** Fields that exist for translators and never need to reach a player. */
const REFERENCE_FIELDS = ['en', 'enBefore', 'stale', 'commentsOnly'];

/**
 * Merges the current English into an existing set of entries.
 *
 * `english` maps each key to `{ text, commentsOnly }`. `existing` is the
 * entries object from the file on disk, or null. Returns the new entries in
 * English key order, so diffs stay stable, plus counts of what happened.
 */
export function mergeEntries(english, existing, { restamp = false } = {}) {
  const prior = existing && typeof existing === 'object' ? existing : {};
  const entries = {};
  const stats = {
    added: 0,
    kept: 0,
    translated: 0,
    markedStale: 0,
    stillStale: 0,
    restamped: 0,
    readyToRestamp: 0,
    filled: 0,
    dropped: 0,
  };

  for (const [key, source] of english) {
    const hash = sourceHash(source.text);
    const old = prior[key];
    const base = source.commentsOnly ? { commentsOnly: true } : {};

    if (old === undefined) {
      entries[key] = { src: hash, en: source.text, text: '', ...base };
      stats.added += 1;
      continue;
    }

    // A bare string is a translation with no record of its source, so it
    // cannot be trusted against today's English: mark it for review.
    if (typeof old === 'string') {
      entries[key] = old
        ? { src: '', en: source.text, text: old, stale: true, ...base }
        : { src: hash, en: source.text, text: '', ...base };
      if (old) stats.markedStale += 1;
      else stats.kept += 1;
      continue;
    }

    const text = typeof old.text === 'string' ? old.text : '';

    if (old.src === hash) {
      entries[key] = { src: hash, en: source.text, text, ...base };
      stats.kept += 1;
      if (text) stats.translated += 1;
      continue;
    }

    // English changed, but nothing was translated yet: nothing to redo.
    if (!text) {
      entries[key] = { src: hash, en: source.text, text: '', ...base };
      stats.kept += 1;
      continue;
    }

    // The translator cleared the flag after updating `text` against the
    // English now shown in `en`. With --restamp, accept it.
    if (!old.stale && old.en === source.text) {
      if (restamp) {
        entries[key] = { src: hash, en: source.text, text, ...base };
        stats.restamped += 1;
        stats.translated += 1;
      } else {
        entries[key] = { ...old, ...base };
        stats.readyToRestamp += 1;
      }
      continue;
    }

    // English moved under a translation. Keep the translation, show the new
    // English, and remember what it was translated from the first time.
    const enBefore = old.stale ? old.enBefore : old.en;
    entries[key] = {
      src: old.src || '',
      en: source.text,
      ...(typeof enBefore === 'string' ? { enBefore } : {}),
      text,
      stale: true,
      ...base,
    };
    if (old.stale) stats.stillStale += 1;
    else stats.markedStale += 1;
  }

  for (const key of Object.keys(prior)) {
    if (!english.has(key)) stats.dropped += 1;
  }

  return { entries, stats };
}

/** A content file's translatable strings, in the shape mergeEntries takes. */
export function englishFromContent(content) {
  const out = new Map();
  for (const [key, value] of collectTranslatable(content)) {
    out.set(key, { text: value.text, commentsOnly: value.kind === 'code-comments' });
  }
  return out;
}

/** The UI catalog's messages, in the shape mergeEntries takes. */
export function englishFromCatalog(messages) {
  const out = new Map();
  for (const [key, text] of Object.entries(messages)) {
    if (typeof text === 'string') out.set(key, { text, commentsOnly: false });
  }
  return out;
}

/**
 * Runs scripts/i18n_trial_strings.py. `candidates` takes `{ trials }` and
 * returns each trial's translatable strings; `generate` takes
 * `{ trials: [{ trial, table }] }` and returns `{ fields, errors }` per trial.
 */
export function runTrialStrings(command, payload) {
  const result = spawnSync('python3', [TRIAL_STRINGS_PY, command], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    maxBuffer: 1 << 28,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`i18n_trial_strings.py ${command} failed:\n${result.stderr}`);
  }
  return JSON.parse(result.stdout);
}

/**
 * Merges one trial's current English strings into its table on disk.
 *
 * `candidates` is the list i18n_trial_strings.py found. A translation is kept
 * for as long as its English string is still in the trial; when the string
 * goes, its translation moves to `unused`, where it comes back if the string
 * does. Returns null for a trial with nothing to translate or keep.
 */
export function mergeTrialStrings(candidates, existing) {
  const prior = existing && typeof existing === 'object' ? existing : {};
  const old = { ...(prior.unused || {}), ...(prior.strings || {}) };
  const strings = {};
  const stats = { added: 0, kept: 0, translated: 0, dropped: 0 };
  for (const candidate of candidates || []) {
    const before = old[candidate.text];
    const text = before && typeof before.text === 'string' ? before.text : '';
    strings[candidate.text] = {
      kind: candidate.kind,
      ...(candidate.template ? { template: true } : {}),
      text,
    };
    if (before === undefined) stats.added += 1;
    else stats.kept += 1;
    if (text) stats.translated += 1;
  }
  const unused = {};
  for (const [english, entry] of Object.entries(old)) {
    if (english in strings || !entry || !entry.text) continue;
    unused[english] = { text: entry.text };
    if (prior.strings && english in prior.strings) stats.dropped += 1;
  }
  if (!Object.keys(strings).length && !Object.keys(unused).length) return { block: null, stats };
  return {
    block: { strings, ...(Object.keys(unused).length ? { unused } : {}) },
    stats,
  };
}

/** The translated strings of a trial's table, as `{ english: translation }`. */
export function trialTable(block) {
  const table = {};
  for (const [english, entry] of Object.entries((block && block.strings) || {})) {
    if (entry && typeof entry.text === 'string' && entry.text !== '') table[english] = entry.text;
  }
  return table;
}

/**
 * A trial ready for the generator: the English trial with any current
 * starter-code comment translations applied, so the generated starter code
 * keeps them.
 */
export function trialForGenerator(trial, prefix, entries) {
  const copy = structuredClone(trial);
  const applyStarter = (starter, keyPrefix) => {
    if (!starter || typeof starter !== 'object') return;
    for (const [tier, code] of Object.entries(starter)) {
      const entry = entries[`${keyPrefix}/${tier}`];
      if (entry && entry.text && !entry.stale && entry.src === sourceHash(code)) {
        starter[tier] = entry.text;
      }
    }
  };
  applyStarter(copy.starterCode, `${prefix}/starterCode`);
  for (const phase of copy.bossBattle?.phases || []) {
    if (phase && typeof phase === 'object' && typeof phase.id === 'string') {
      applyStarter(phase.starterCode, `${prefix}/bossBattle/phases/${phase.id}/starterCode`);
    }
  }
  return copy;
}

/**
 * Generates `trialCode` for every trial in `trials` (from findTrials) with a
 * translated string. Returns `{ trialCode, errors }`, where errors maps a
 * trial id to what went wrong; a trial with errors gets no trialCode.
 */
export function generateTrialCode(trials, trialStrings, entries) {
  const jobs = [];
  for (const [id, { trial, prefix }] of trials) {
    const table = trialTable(trialStrings[id]);
    if (Object.keys(table).length) {
      jobs.push({ id, trial, table, prefix });
    }
  }
  const trialCode = {};
  const errors = {};
  if (!jobs.length) return { trialCode, errors };
  const out = runTrialStrings('generate', {
    trials: jobs.map((job) => ({
      trial: trialForGenerator(job.trial, job.prefix, entries),
      table: job.table,
    })),
  });
  for (const job of jobs) {
    const result = out[job.id] || { fields: {}, errors: ['the generator returned nothing'] };
    if (result.errors.length) {
      errors[job.id] = result.errors;
      continue;
    }
    trialCode[job.id] = { src: trialCodeHash(job.trial), fields: result.fields };
  }
  return { trialCode, errors };
}

/** True when an entry would actually change what a player sees. */
function isLive(entry) {
  if (typeof entry === 'string') return entry !== '';
  return Boolean(entry && typeof entry.text === 'string' && entry.text !== '' && !entry.stale);
}

/**
 * Indexes live, non-stale, non-`commentsOnly` translations by their `src` hash.
 * If two entries disagree on how to translate the same English string, that hash
 * is skipped so auto-fill never guesses between context-specific translations.
 */
export function collectHashMatches(entryMaps) {
  const matches = new Map();
  const ambiguous = new Set();
  for (const entries of entryMaps) {
    for (const entry of Object.values(entries || {})) {
      if (!isLive(entry) || typeof entry === 'string') continue;
      if (entry.commentsOnly || !entry.src) continue;
      if (typeof entry.en === 'string' && entry.src !== sourceHash(entry.en)) continue;
      if (ambiguous.has(entry.src)) continue;
      const existing = matches.get(entry.src);
      if (existing === undefined) {
        matches.set(entry.src, entry.text);
      } else if (existing !== entry.text) {
        matches.delete(entry.src);
        ambiguous.add(entry.src);
      }
    }
  }
  return matches;
}

/**
 * Fills empty non-`commentsOnly` entries from `matches` (keyed by `src` hash).
 * Returns the number of entries filled.
 */
export function fillMatchingEntries(entries, matches) {
  if (!matches || matches.size === 0) return 0;
  let filled = 0;
  for (const entry of Object.values(entries || {})) {
    if (!entry || typeof entry !== 'object') continue;
    if (entry.commentsOnly || entry.stale || entry.text !== '' || !entry.src) continue;
    const translation = matches.get(entry.src);
    if (typeof translation !== 'string' || translation === '') continue;
    entry.text = translation;
    filled += 1;
  }
  return filled;
}

/** True when an overlay holds at least one live translation. */
export function hasTranslatedEntries(overlay) {
  return (
    Object.values((overlay && overlay.entries) || {}).some(isLive) ||
    Object.keys((overlay && overlay.trialCode) || {}).length > 0
  );
}

/**
 * An overlay as it ships: live entries only, reference fields removed. The
 * trial string tables are for translators; the runtime reads `trialCode`.
 */
export function compactOverlay(overlay) {
  const entries = {};
  for (const [key, entry] of Object.entries((overlay && overlay.entries) || {})) {
    if (!isLive(entry)) continue;
    entries[key] = typeof entry === 'string' ? entry : stripReference(entry);
  }
  const { trialStrings: _tables, ...rest } = overlay || {};
  return { ...rest, entries };
}

/** A UI catalog as it ships: live entries only, reference fields removed. */
export function compactCatalog(catalog) {
  const out = {};
  for (const [key, entry] of Object.entries(catalog || {})) {
    if (!isLive(entry)) continue;
    out[key] = typeof entry === 'string' ? entry : stripReference(entry);
  }
  return out;
}

function stripReference(entry) {
  const copy = { ...entry };
  for (const field of REFERENCE_FIELDS) delete copy[field];
  return copy;
}

/** The content files that can be translated, relative to content/. */
export function listContentFiles(root = REPO_ROOT) {
  const dir = (rel) => path.join(root, 'content', rel);
  const list = (rel, filter) =>
    fs.existsSync(dir(rel))
      ? fs.readdirSync(dir(rel)).filter(filter).sort().map((f) => `${rel}/${f}`)
      : [];
  return [
    ...list('eras', (f) => f.endsWith('.json')),
    ...list('maps', (f) => f.endsWith('.json') && f !== 'schema.json'),
    ...['game.json', 'catalog.json'].filter((f) => fs.existsSync(dir(f))),
  ];
}

/** The manifest a locale should have: every overlay holding a live translation. */
export function expectedManifest(root, locale) {
  const files = listContentFiles(root).filter((rel) => {
    const file = path.join(root, 'content/i18n', locale, rel);
    return fs.existsSync(file) && hasTranslatedEntries(JSON.parse(fs.readFileSync(file, 'utf8')));
  });
  return { locale, files };
}

/**
 * Rewrites content/i18n/<locale>/manifest.json for every locale on disk. The
 * runtime only fetches the overlays a manifest lists, so listing only files
 * with live translations keeps a freshly scaffolded locale from making the
 * game fetch 48 files that change nothing.
 */
export function writeManifests(root = REPO_ROOT, log = console.log) {
  const i18nRoot = path.join(root, 'content/i18n');
  if (!fs.existsSync(i18nRoot)) {
    log('No content/i18n directory yet; nothing to do.');
    return;
  }
  for (const locale of fs.readdirSync(i18nRoot).sort()) {
    if (!fs.statSync(path.join(i18nRoot, locale)).isDirectory()) continue;
    const manifest = expectedManifest(root, locale);
    fs.writeFileSync(
      path.join(i18nRoot, locale, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`
    );
    log(`content/i18n/${locale}/manifest.json: ${manifest.files.length} overlay file(s) with translations`);
  }
}

const LOCALE_TAG = /^[a-z]{2,3}(-[A-Z]{2}|-[0-9]{3})?$/;

function readJsonIfExists(file) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
}

const serialize = (value) => `${JSON.stringify(value, null, 2)}\n`;

/**
 * Brings every translation file for `locale` up to date with the English.
 * Returns what changed; with `check`, writes nothing.
 */
export function runScaffold({
  root = REPO_ROOT,
  locale,
  englishUi,
  restamp = false,
  fillMatches = false,
  check = false,
}) {
  if (!LOCALE_TAG.test(locale || '')) {
    throw new Error(`"${locale}" is not a locale tag like es, pt-BR or es-419`);
  }
  if (locale === 'en') {
    throw new Error('English is the source, not a translation; pick another locale');
  }

  const totals = {};
  const changed = [];
  const tally = (surface, stats) => {
    totals[surface] = totals[surface] || {};
    for (const [k, v] of Object.entries(stats)) totals[surface][k] = (totals[surface][k] || 0) + v;
  };
  const write = (file, next) => {
    const prior = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (prior === next) return;
    changed.push(path.relative(root, file));
    if (check) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, next);
  };

  const files = listContentFiles(root).map((rel) => {
    const content = JSON.parse(fs.readFileSync(path.join(root, 'content', rel), 'utf8'));
    return { rel, content, trials: findTrials(content) };
  });
  const allTrials = files.flatMap((f) => [...f.trials.values()].map((found) => found.trial));
  const candidates = allTrials.length ? runTrialStrings('candidates', { trials: allTrials }) : {};
  const trialErrors = {};

  const contentMerges = files.map(({ rel, content, trials }) => {
    const english = englishFromContent(content);
    const file = path.join(root, 'content/i18n', locale, rel);
    const existing = readJsonIfExists(file);
    const merged = mergeEntries(english, existing && existing.entries, { restamp });

    const trialStrings = {};
    for (const id of trials.keys()) {
      const { block, stats: stringStats } = mergeTrialStrings(
        candidates[id],
        existing && existing.trialStrings && existing.trialStrings[id]
      );
      tally('strings', stringStats);
      if (block) trialStrings[id] = block;
    }

    return { file, trials, merged, trialStrings };
  });

  const uiFile = path.join(root, 'web/i18n', `${locale}.json`);
  const uiMerged = mergeEntries(englishFromCatalog(englishUi), readJsonIfExists(uiFile), {
    restamp,
  });

  if (fillMatches) {
    const matches = collectHashMatches([
      ...contentMerges.map((item) => item.merged.entries),
      uiMerged.entries,
    ]);
    for (const item of contentMerges) {
      const filled = fillMatchingEntries(item.merged.entries, matches);
      item.merged.stats.filled += filled;
      item.merged.stats.translated += filled;
    }
    const uiFilled = fillMatchingEntries(uiMerged.entries, matches);
    uiMerged.stats.filled += uiFilled;
    uiMerged.stats.translated += uiFilled;
  }

  for (const { file, trials, merged, trialStrings } of contentMerges) {
    tally('content', merged.stats);
    const { trialCode, errors } = generateTrialCode(trials, trialStrings, merged.entries);
    Object.assign(trialErrors, errors);

    const overlay = { locale, entries: merged.entries };
    if (Object.keys(trialStrings).length) overlay.trialStrings = trialStrings;
    if (Object.keys(trialCode).length) overlay.trialCode = trialCode;
    write(file, serialize(overlay));
  }

  tally('ui', uiMerged.stats);
  write(uiFile, serialize(uiMerged.entries));

  // The manifest depends on the files above, so in --check mode compute it
  // from what they would contain rather than from disk.
  if (!check) {
    const manifest = expectedManifest(root, locale);
    write(path.join(root, 'content/i18n', locale, 'manifest.json'), serialize(manifest));
  }

  return { totals, changed, trialErrors };
}

function report(locale, { totals, changed, trialErrors }, { check, fillMatches }) {
  const line = (surface) => {
    const s = totals[surface] || {};
    const total = (s.added || 0) + (s.kept || 0) + (s.markedStale || 0) + (s.stillStale || 0) +
      (s.restamped || 0) + (s.readyToRestamp || 0);
    return (
      `  ${surface.padEnd(7)} ${String(s.translated || 0).padStart(5)}/${total} translated` +
      `  +${s.added || 0} new  -${s.dropped || 0} removed` +
      `  ${(s.markedStale || 0) + (s.stillStale || 0)} stale` +
      `  ${s.readyToRestamp || 0} ready to restamp  ${s.restamped || 0} restamped` +
      (fillMatches || s.filled ? `  ${s.filled || 0} filled` : '')
    );
  };
  console.log(`Locale ${locale}:`);
  console.log(line('content'));
  console.log(line('ui'));
  const strings = totals.strings || {};
  console.log(
    `  strings ${String(strings.translated || 0).padStart(5)}/${(strings.added || 0) + (strings.kept || 0)} translated` +
      `  +${strings.added || 0} new  ${strings.dropped || 0} moved to unused`
  );
  const failed = Object.entries(trialErrors || {});
  if (failed.length) {
    console.log(`\n${failed.length} trial(s) could not use their translated strings, so they stay English:`);
    for (const [id, errors] of failed) {
      for (const error of errors) console.log(`  ${id}: ${error}`);
    }
  }
  if (check) {
    const rerunFlags = fillMatches ? ' --fill-matches' : '';
    console.log(
      changed.length
        ? `\n${changed.length} file(s) are out of date. Run: node scripts/i18n-scaffold.mjs ${locale}${rerunFlags}`
        : '\nAll files up to date.'
    );
  } else {
    console.log(`\n${changed.length} file(s) written.`);
  }
  const ready = (totals.content?.readyToRestamp || 0) + (totals.ui?.readyToRestamp || 0);
  if (ready > 0 && !check) {
    console.log(
      `${ready} retranslated entr(y/ies) still point at old English. ` +
        `Run with --restamp to accept them.`
    );
  }
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (invokedDirectly) {
  const args = process.argv.slice(2);
  const locale = args.find((a) => !a.startsWith('--'));
  const restamp = args.includes('--restamp');
  const fillMatches = args.includes('--fill-matches');
  const check = args.includes('--check');
  if (!locale) {
    console.error(
      'Usage: node scripts/i18n-scaffold.mjs <locale> [--restamp] [--fill-matches] [--check]'
    );
    process.exit(2);
  }
  const { messages: englishUi } = await import('../web/i18n/en.js');
  try {
    const result = runScaffold({ locale, englishUi, restamp, fillMatches, check });
    report(locale, result, { check, fillMatches });
    if (check && result.changed.length > 0) process.exit(1);
    if (Object.keys(result.trialErrors).length > 0) process.exit(1);
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
