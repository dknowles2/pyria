import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  collectHashMatches,
  compactCatalog,
  compactOverlay,
  englishFromCatalog,
  englishFromContent,
  fillMatchingEntries,
  hasTranslatedEntries,
  mergeEntries,
  mergeTrialStrings,
  runScaffold,
  trialForGenerator,
} from './i18n-scaffold.mjs';
import { compactTranslations } from './build-assets.mjs';
import { applyOverlay, sourceHash } from '../web/js/contentI18n.js';

const english = (pairs) =>
  new Map(Object.entries(pairs).map(([key, text]) => [key, { text, commentsOnly: false }]));

test('a new string gets its English, its hash, and an empty translation', () => {
  const { entries, stats } = mergeEntries(english({ a: 'Hello' }), null);
  assert.deepEqual(entries.a, { src: sourceHash('Hello'), en: 'Hello', text: '' });
  assert.equal(stats.added, 1);
});

test('a translation of unchanged English is kept as is', () => {
  const prior = { a: { src: sourceHash('Hello'), en: 'Hello', text: 'Hola' } };
  const { entries, stats } = mergeEntries(english({ a: 'Hello' }), prior);
  assert.deepEqual(entries.a, prior.a);
  assert.equal(stats.translated, 1);
});

test('when English changes under a translation, the entry is marked, not discarded', () => {
  const prior = { a: { src: sourceHash('Hello'), en: 'Hello', text: 'Hola' } };
  const { entries, stats } = mergeEntries(english({ a: 'Hello there' }), prior);
  assert.deepEqual(entries.a, {
    src: sourceHash('Hello'),
    en: 'Hello there',
    enBefore: 'Hello',
    text: 'Hola',
    stale: true,
  });
  assert.equal(stats.markedStale, 1);
});

test('a second English change keeps the English the translation was made from', () => {
  const prior = {
    a: { src: sourceHash('Hello'), en: 'Hello there', enBefore: 'Hello', text: 'Hola', stale: true },
  };
  const { entries, stats } = mergeEntries(english({ a: 'Hello there, friend' }), prior);
  assert.equal(entries.a.enBefore, 'Hello');
  assert.equal(entries.a.en, 'Hello there, friend');
  assert.equal(entries.a.stale, true);
  assert.equal(stats.stillStale, 1);
});

test('--restamp accepts an entry once the translator removes its stale flag', () => {
  // The translator updated `text` and deleted `"stale": true`.
  const prior = {
    a: { src: sourceHash('Hello'), en: 'Hello there', enBefore: 'Hello', text: 'Hola, amigo' },
  };
  const without = mergeEntries(english({ a: 'Hello there' }), prior);
  assert.equal(without.stats.readyToRestamp, 1);
  assert.equal(without.entries.a.src, sourceHash('Hello'), 'nothing changes without --restamp');

  const accepted = mergeEntries(english({ a: 'Hello there' }), prior, { restamp: true });
  assert.deepEqual(accepted.entries.a, {
    src: sourceHash('Hello there'),
    en: 'Hello there',
    text: 'Hola, amigo',
  });
  assert.equal(accepted.stats.restamped, 1);
});

test('--restamp leaves an entry that is still marked stale alone', () => {
  const prior = {
    a: { src: sourceHash('Hello'), en: 'Hello there', enBefore: 'Hello', text: 'Hola', stale: true },
  };
  const { entries } = mergeEntries(english({ a: 'Hello there' }), prior, { restamp: true });
  assert.equal(entries.a.stale, true);
  assert.equal(entries.a.src, sourceHash('Hello'));
});

test('an untranslated entry follows English changes silently', () => {
  const prior = { a: { src: sourceHash('Hello'), en: 'Hello', text: '' } };
  const { entries, stats } = mergeEntries(english({ a: 'Hi' }), prior);
  assert.deepEqual(entries.a, { src: sourceHash('Hi'), en: 'Hi', text: '' });
  assert.equal(stats.markedStale, 0);
});

test('a key English no longer has is dropped', () => {
  const prior = { gone: { src: 'x', en: 'Old', text: 'Viejo' } };
  const { entries, stats } = mergeEntries(english({ a: 'Hello' }), prior);
  assert.equal('gone' in entries, false);
  assert.equal(stats.dropped, 1);
});

test('a bare-string translation has no source, so it is marked for review', () => {
  const { entries } = mergeEntries(english({ a: 'Hello' }), { a: 'Hola' });
  assert.equal(entries.a.text, 'Hola');
  assert.equal(entries.a.stale, true);
});

test('starter code is flagged so translators know only # comments may change', () => {
  const map = new Map([['starterCode/explorer', { text: '# hi\nsay("x")', commentsOnly: true }]]);
  const { entries } = mergeEntries(map, null);
  assert.equal(entries['starterCode/explorer'].commentsOnly, true);
});

test('entries keep English key order so diffs stay stable', () => {
  const prior = { b: { src: sourceHash('B'), en: 'B', text: 'Bee' } };
  const { entries } = mergeEntries(english({ a: 'A', b: 'B', c: 'C' }), prior);
  assert.deepEqual(Object.keys(entries), ['a', 'b', 'c']);
});

test('only live translations count, and only they ship', () => {
  const overlay = {
    locale: 'es',
    entries: {
      done: { src: 'h1', en: 'One', text: 'Uno', commentsOnly: true },
      empty: { src: 'h2', en: 'Two', text: '' },
      stale: { src: 'h3', en: 'Three', enBefore: 'Tree', text: 'Tres', stale: true },
    },
  };
  assert.equal(hasTranslatedEntries(overlay), true);
  assert.equal(hasTranslatedEntries({ entries: { empty: overlay.entries.empty } }), false);
  assert.deepEqual(compactOverlay(overlay), { locale: 'es', entries: { done: { src: 'h1', text: 'Uno' } } });
  assert.deepEqual(compactCatalog(overlay.entries), { done: { src: 'h1', text: 'Uno' } });
});

/** A tiny repo with one era, one map and a UI catalog. */
function makeRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-scaffold-'));
  const write = (rel, value) => {
    fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
    fs.writeFileSync(path.join(root, rel), JSON.stringify(value));
  };
  write('content/eras/era-01.json', {
    id: 'era-01',
    name: 'The 8-Bit Era',
    realms: [
      {
        id: 'realm-01',
        name: 'Meadow',
        dragon: { name: 'Spark', title: 'Hatchling' },
        trials: [{ id: 't1', title: 'First Spell', testCode: 'assert True' }],
      },
    ],
  });
  write('content/maps/realm-01.json', { name: 'Meadow', entities: [{ id: 'm1', label: 'Gate' }] });
  write('content/maps/schema.json', { title: 'not content' });
  write('content/game.json', { currencyName: 'Byte Shards' });
  fs.mkdirSync(path.join(root, 'web/i18n'), { recursive: true });
  return { root, write };
}

const ui = { 'menu.close': 'Close', 'menu.save': 'Save' };

test('a first run writes every file, with nothing translated and an empty manifest', () => {
  const { root } = makeRepo();
  const { changed } = runScaffold({ root, locale: 'es', englishUi: ui });
  const era = JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/eras/era-01.json'), 'utf8'));

  assert.deepEqual(Object.keys(era.entries).sort(), [
    'name',
    'realms/realm-01/dragon/title',
    'realms/realm-01/name',
    'realms/realm-01/trials/t1/title',
  ]);
  // Frozen fields never appear: the dragon's name and the trial's test code.
  assert.equal(JSON.stringify(era).includes('Spark'), false);
  assert.equal(JSON.stringify(era).includes('assert True'), false);

  assert.ok(fs.existsSync(path.join(root, 'content/i18n/es/maps/realm-01.json')));
  assert.equal(fs.existsSync(path.join(root, 'content/i18n/es/maps/schema.json')), false);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(root, 'web/i18n/es.json'), 'utf8'))['menu.save'],
    { src: sourceHash('Save'), en: 'Save', text: '' }
  );
  // Untranslated files would change nothing for a player, so none are listed.
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/manifest.json'), 'utf8')),
    { locale: 'es', files: [] }
  );
  assert.ok(changed.length >= 5);
});

test('a second run keeps translations, lists translated files, and is otherwise a no-op', () => {
  const { root } = makeRepo();
  runScaffold({ root, locale: 'es', englishUi: ui });
  const file = path.join(root, 'content/i18n/es/eras/era-01.json');
  const era = JSON.parse(fs.readFileSync(file, 'utf8'));
  era.entries['realms/realm-01/name'].text = 'Pradera';
  fs.writeFileSync(file, JSON.stringify(era, null, 2));

  runScaffold({ root, locale: 'es', englishUi: ui });
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(after.entries['realms/realm-01/name'].text, 'Pradera');
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/manifest.json'), 'utf8')).files,
    ['eras/era-01.json']
  );

  const third = runScaffold({ root, locale: 'es', englishUi: ui, check: true });
  assert.deepEqual(third.changed, [], '--check reports nothing once up to date');
});

test('--check writes nothing and reports what is out of date', () => {
  const { root } = makeRepo();
  const { changed } = runScaffold({ root, locale: 'es', englishUi: ui, check: true });
  assert.ok(changed.length > 0);
  assert.equal(fs.existsSync(path.join(root, 'content/i18n')), false);
});

test('a bad or English locale is refused', () => {
  const { root } = makeRepo();
  assert.throws(() => runScaffold({ root, locale: 'en', englishUi: ui }), /source/);
  assert.throws(() => runScaffold({ root, locale: '../etc', englishUi: ui }), /locale tag/);
  assert.throws(() => runScaffold({ root, locale: 'Spanish', englishUi: ui }), /locale tag/);
});

test('the asset build ships only live translations', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-dist-'));
  const overlayDir = path.join(dist, 'content/i18n/es/eras');
  fs.mkdirSync(overlayDir, { recursive: true });
  fs.mkdirSync(path.join(dist, 'i18n'), { recursive: true });
  fs.writeFileSync(
    path.join(overlayDir, 'era-01.json'),
    JSON.stringify({
      locale: 'es',
      entries: {
        a: { src: 'h', en: 'Meadow', text: 'Pradera' },
        b: { src: 'h', en: 'Gate', text: '' },
      },
    })
  );
  fs.writeFileSync(
    path.join(dist, 'content/i18n/es/manifest.json'),
    JSON.stringify({ locale: 'es', files: ['eras/era-01.json'] })
  );
  fs.writeFileSync(
    path.join(dist, 'i18n/es.json'),
    JSON.stringify({ k: { src: 'h', en: 'Save', text: 'Guardar' }, j: { src: 'h', en: 'Close', text: '' } })
  );

  compactTranslations(dist);

  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(overlayDir, 'era-01.json'), 'utf8')), {
    locale: 'es',
    entries: { a: { src: 'h', text: 'Pradera' } },
  });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dist, 'i18n/es.json'), 'utf8')), {
    k: { src: 'h', text: 'Guardar' },
  });
  // The manifest is left exactly as written.
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(dist, 'content/i18n/es/manifest.json'), 'utf8')),
    { locale: 'es', files: ['eras/era-01.json'] }
  );
});

test('englishFromCatalog ignores anything that is not a message', () => {
  const map = englishFromCatalog({ a: 'Hi', b: 3, c: null });
  assert.deepEqual([...map.keys()], ['a']);
});

test('a trial string keeps its translation while the English string is in the trial', () => {
  const prior = {
    strings: {
      'SOLD OUT': { kind: 'printed', text: 'AGOTADO' },
      rope: { kind: 'value', text: 'cuerda' },
    },
  };
  // "rope" became "cord" in the English.
  const { block, stats } = mergeTrialStrings(
    [
      { text: 'SOLD OUT', kind: 'printed', template: false },
      { text: 'cord', kind: 'value', template: false },
    ],
    prior
  );
  assert.deepEqual(block.strings, {
    'SOLD OUT': { kind: 'printed', text: 'AGOTADO' },
    cord: { kind: 'value', text: '' },
  });
  assert.deepEqual(block.unused, { rope: { text: 'cuerda' } }, 'kept for reuse, not lost');
  assert.deepEqual(stats, { added: 1, kept: 1, translated: 1, dropped: 1 });

  // When the string comes back, so does its translation.
  const back = mergeTrialStrings([{ text: 'rope', kind: 'value', template: false }], block);
  assert.deepEqual(back.block.strings.rope, { kind: 'value', text: 'cuerda' });
  assert.deepEqual(back.block.unused, { 'SOLD OUT': { text: 'AGOTADO' } });
});

test('a template string is marked so translators keep its placeholders', () => {
  const { block } = mergeTrialStrings(
    [{ text: 'Expected {0}, got {1}', kind: 'message', template: true }],
    null
  );
  assert.deepEqual(block.strings['Expected {0}, got {1}'], { kind: 'message', template: true, text: '' });
  assert.equal(mergeTrialStrings([], null).block, null);
});

test('the generator sees translated starter comments, but only current ones', () => {
  const trial = { id: 't1', starterCode: { explorer: '# Print it\nprint("???")\n', standard: '# Go\n' } };
  const prefix = 'realms/r1/trials/t1';
  const copy = trialForGenerator(trial, prefix, {
    [`${prefix}/starterCode/explorer`]: {
      src: sourceHash(trial.starterCode.explorer),
      text: '# Imprímelo\nprint("???")\n',
    },
    [`${prefix}/starterCode/standard`]: { src: sourceHash('# Older\n'), text: '# Vamos\n' },
  });
  assert.equal(copy.starterCode.explorer, '# Imprímelo\nprint("???")\n');
  assert.equal(copy.starterCode.standard, '# Go\n', 'a stale comment translation is not used');
  assert.equal(trial.starterCode.explorer, '# Print it\nprint("???")\n', 'the input is untouched');
});

test('trial string tables stay with translators; generated code ships', () => {
  const overlay = {
    locale: 'es',
    entries: {},
    trialStrings: { t1: { strings: { 'SOLD OUT': { kind: 'printed', text: 'AGOTADO' } } } },
    trialCode: { t1: { src: 'h', fields: { testCode: 'assert True' } } },
  };
  assert.equal(hasTranslatedEntries(overlay), true);
  assert.deepEqual(compactOverlay(overlay), {
    locale: 'es',
    entries: {},
    trialCode: overlay.trialCode,
  });
});

/** A repo whose one trial prints a string and grades it. */
function makeShopRepo() {
  const repo = makeRepo();
  repo.write('content/eras/era-01.json', {
    id: 'era-01',
    realms: [
      {
        id: 'realm-01',
        trials: [
          {
            id: 't1',
            title: 'Sold Out',
            trialType: 'guided',
            referenceSolution: 'item = "rope"\nprint("SOLD OUT")\n',
            testCode:
              'assert OUTPUT.strip() == "SOLD OUT", f"Expected SOLD OUT, got {OUTPUT.strip()!r}"',
            variants: [{ overrides: { item: 'lamp' }, expectOutput: 'SOLD OUT' }],
          },
        ],
      },
    ],
  });
  return repo;
}

function setTable(root, strings, prose) {
  const file = path.join(root, 'content/i18n/es/eras/era-01.json');
  const era = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const [english, text] of Object.entries(strings)) era.trialStrings.t1.strings[english].text = text;
  for (const [key, text] of Object.entries(prose)) era.entries[key].text = text;
  fs.writeFileSync(file, JSON.stringify(era, null, 2));
  return file;
}

test('a translated table becomes graded trial code the runtime applies', () => {
  const { root } = makeShopRepo();
  runScaffold({ root, locale: 'es', englishUi: ui });
  const first = JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/eras/era-01.json'), 'utf8'));
  assert.deepEqual(Object.keys(first.trialStrings.t1.strings), [
    'rope',
    'SOLD OUT',
    'Expected SOLD OUT, got {0}',
    'lamp',
  ]);
  assert.equal(first.trialCode, undefined, 'nothing translated, nothing generated');

  const file = setTable(
    root,
    { 'SOLD OUT': 'AGOTADO', 'Expected SOLD OUT, got {0}': 'Se esperaba AGOTADO, salió {0}' },
    { 'realms/realm-01/trials/t1/title': 'Agotado' }
  );
  const { trialErrors } = runScaffold({ root, locale: 'es', englishUi: ui });
  assert.deepEqual(trialErrors, {});
  const overlay = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(overlay.trialCode.t1.fields, {
    referenceSolution: 'item = "rope"\nprint("AGOTADO")\n',
    testCode:
      'assert OUTPUT.strip() == "AGOTADO", f"Se esperaba AGOTADO, salió {OUTPUT.strip()!r}"',
    variants: [{ overrides: { item: 'lamp' }, expectOutput: 'AGOTADO' }],
  });

  const english = JSON.parse(fs.readFileSync(path.join(root, 'content/eras/era-01.json'), 'utf8'));
  const { content, staleTrials } = applyOverlay(english, compactOverlay(overlay));
  assert.deepEqual(staleTrials, []);
  assert.equal(content.realms[0].trials[0].title, 'Agotado');
  assert.equal(content.realms[0].trials[0].referenceSolution, 'item = "rope"\nprint("AGOTADO")\n');
});

test('a table that breaks the trial is reported and generates nothing', () => {
  const { root } = makeShopRepo();
  runScaffold({ root, locale: 'es', englishUi: ui });
  // Dropping the placeholder would hide what the child printed.
  const file = setTable(root, { 'Expected SOLD OUT, got {0}': 'Se esperaba AGOTADO' }, {});
  const { trialErrors } = runScaffold({ root, locale: 'es', englishUi: ui });
  assert.match(trialErrors.t1.join('\n'), /placeholders/);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).trialCode, undefined);
});

test('englishFromContent skips commentless starterCode and frozen catalog function names', () => {
  const eraMap = englishFromContent({
    realms: [
      {
        id: 'r1',
        trials: [
          {
            id: 't1',
            title: 'Greet',
            starterCode: {
              explorer: '# Use say()\nsay("hi")\n',
              standard: 'say("hi")\n',
              challenge: 'say("#1")\n',
            },
          },
        ],
      },
    ],
  });
  assert.equal(eraMap.has('realms/r1/trials/t1/starterCode/explorer'), true);
  assert.equal(eraMap.get('realms/r1/trials/t1/starterCode/explorer').commentsOnly, true);
  assert.equal(eraMap.has('realms/r1/trials/t1/starterCode/standard'), false);
  assert.equal(eraMap.has('realms/r1/trials/t1/starterCode/challenge'), false);

  const catalogMap = englishFromContent({
    characterCreation: {
      functions: [{ name: 'set_name', description: 'Sets hero name.' }],
    },
  });
  assert.equal(catalogMap.has('characterCreation/functions/0/name'), false);
  assert.equal(catalogMap.has('characterCreation/functions/0/description'), true);
});

test('--fill-matches reuses live non-stale translations with matching src across files', () => {
  const { root, write } = makeRepo();
  write('content/maps/realm-02.json', {
    name: 'Meadow',
    entities: [{ id: 'm2', label: 'Close' }],
  });
  write('content/eras/era-01.json', {
    id: 'era-01',
    name: 'The 8-Bit Era',
    realms: [
      {
        id: 'realm-01',
        name: 'Meadow',
        dragon: { name: 'Spark', title: 'Hatchling' },
        trials: [
          {
            id: 't1',
            title: 'First Spell',
            starterCode: { explorer: '# Comment\nprint("x")', standard: 'print("x")' },
          },
        ],
      },
    ],
  });

  runScaffold({ root, locale: 'es', englishUi: ui });

  const eraFile = path.join(root, 'content/i18n/es/eras/era-01.json');
  const eraOverlay = JSON.parse(fs.readFileSync(eraFile, 'utf8'));
  assert.equal('realms/realm-01/trials/t1/starterCode/standard' in eraOverlay.entries, false);
  eraOverlay.entries['realms/realm-01/name'].text = 'Pradera';
  eraOverlay.entries['realms/realm-01/trials/t1/starterCode/explorer'].text = '# Comentario\nprint("x")';
  fs.writeFileSync(eraFile, JSON.stringify(eraOverlay, null, 2));

  const uiFile = path.join(root, 'web/i18n/es.json');
  const uiOverlay = JSON.parse(fs.readFileSync(uiFile, 'utf8'));
  uiOverlay['menu.close'].text = 'Cerrar';
  fs.writeFileSync(uiFile, JSON.stringify(uiOverlay, null, 2));

  // Without --fill-matches, empty duplicates remain empty.
  const withoutFlag = runScaffold({ root, locale: 'es', englishUi: ui });
  assert.equal(withoutFlag.totals.content.filled, 0);
  const map1Before = JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/maps/realm-01.json'), 'utf8'));
  assert.equal(map1Before.entries.name.text, '');

  // --check with --fill-matches reports pending updates without writing.
  const dryRun = runScaffold({ root, locale: 'es', englishUi: ui, fillMatches: true, check: true });
  assert.equal(dryRun.totals.content.filled, 3);
  assert.ok(dryRun.changed.includes('content/i18n/es/maps/realm-01.json'));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/maps/realm-01.json'), 'utf8')).entries.name.text,
    ''
  );

  // With --fill-matches, both maps get filled and added to manifest.json.
  const res = runScaffold({ root, locale: 'es', englishUi: ui, fillMatches: true });
  assert.equal(res.totals.content.filled, 3);
  assert.equal(res.totals.ui.filled, 0);
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/maps/realm-01.json'), 'utf8')).entries.name.text,
    'Pradera'
  );
  const map2 = JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/maps/realm-02.json'), 'utf8'));
  assert.equal(map2.entries.name.text, 'Pradera');
  assert.equal(map2.entries['entities/m2/label'].text, 'Cerrar');
  assert.deepEqual(
    JSON.parse(fs.readFileSync(path.join(root, 'content/i18n/es/manifest.json'), 'utf8')).files,
    ['eras/era-01.json', 'maps/realm-01.json', 'maps/realm-02.json']
  );
});

test('collectHashMatches and fillMatchingEntries ignore stale, commentsOnly, and conflicting entries', () => {
  const hashA = sourceHash('Open');
  const hashB = sourceHash('Stale');
  const hashC = sourceHash('Same');
  const hashCode = sourceHash('Code');

  const file1 = {
    live: { src: hashA, en: 'Open', text: 'Abrir' },
    stale: { src: hashB, en: 'Stale', text: 'Viejo', stale: true },
    unrestamped: { src: 'old-hash', en: 'Stale', text: 'SinRestamp' },
    conflict: { src: hashC, en: 'Same', text: 'Uno' },
    code: { src: hashCode, en: 'Code', text: '# Codigo', commentsOnly: true },
  };
  const file2 = {
    conflict: { src: hashC, en: 'Same', text: 'Dos' },
  };
  const matches = collectHashMatches([file1, file2]);
  assert.equal(matches.get(hashA), 'Abrir');
  assert.equal(matches.has(hashB), false);
  assert.equal(matches.has(hashC), false);
  assert.equal(matches.has(hashCode), false);

  const target = {
    shouldFill: { src: hashA, en: 'Open', text: '' },
    shouldNotOverwrite: { src: hashA, en: 'Open', text: 'YaTraducido' },
    commentsOnly: { src: hashA, en: 'Open', text: '', commentsOnly: true },
    staleTarget: { src: hashA, en: 'Open', text: '', stale: true },
    conflictTarget: { src: hashC, en: 'Same', text: '' },
  };
  const filled = fillMatchingEntries(target, matches);
  assert.equal(filled, 1);
  assert.equal(target.shouldFill.text, 'Abrir');
  assert.equal(target.shouldNotOverwrite.text, 'YaTraducido');
  assert.equal(target.commentsOnly.text, '');
  assert.equal(target.staleTarget.text, '');
  assert.equal(target.conflictTarget.text, '');
});

test('boss battle trialStrings generate graded trialCode including starter comments, arena values, and skillRecap examples', () => {
  const repo = makeRepo();
  const boss = {
    id: 'boss-1',
    trialType: 'boss_battle',
    title: 'Boss Fight',
    bossBattle: {
      boss: { name: 'Mech', title: 'Guardian' },
      skillRecap: {
        title: 'Skills',
        items: [{ skill: 'Cast', example: 'cast_spell("ICE")', tip: 'Use ICE' }],
      },
      phases: [
        {
          id: 'p1',
          title: 'Phase 1',
          referenceSolution:
            'if can_move("right") and not is_hazard("right"):\n    move_right()\ninteract()\nif spot == "CORE":\n    cast_spell("ICE")\n',
          testCode:
            'assert "sw_1" in ARENA["switches"] and ARENA["spellsOnPad"] == ["ICE"], "Cast ICE!"',
          starterCode: {
            explorer: '# Move right and cast\n# Fill in below\ncast_spell("ICE")\n',
            standard: '# Cast ICE or FLAME\n',
          },
          arena: {
            width: 4,
            height: 3,
            tiles: ['####', '#.G#', '####'],
            heroStart: { x: 1, y: 1 },
            bossPos: { x: 3, y: 1 },
            castPad: { x: 2, y: 1 },
            switches: [{ x: 2, y: 1, id: 'sw_1' }],
            envVars: { spot: 'CORE' },
          },
          variants: [
            {
              label: 'Alt',
              envVars: { spot: 'ARMOR' },
              testCode: 'assert ARENA["spellsOnPad"] == []',
            },
          ],
        },
      ],
    },
  };
  repo.write('content/eras/era-01.json', {
    id: 'era-01',
    realms: [{ id: 'realm-01', trials: [boss] }],
  });

  runScaffold({ root: repo.root, locale: 'de', englishUi: ui });
  const file = path.join(repo.root, 'content/i18n/de/eras/era-01.json');
  const first = JSON.parse(fs.readFileSync(file, 'utf8'));
  const keys = Object.keys(first.trialStrings['boss-1'].strings);
  assert.ok(keys.includes('ICE'));
  assert.ok(keys.includes('CORE'));
  assert.ok(keys.includes('ARMOR'));
  assert.ok(keys.includes('Cast ICE!'));
  // Protocol tokens never appear in trialStrings
  assert.equal(keys.includes('right'), false);
  assert.equal(keys.includes('sw_1'), false);
  assert.equal(keys.includes('switches'), false);
  assert.equal(keys.includes('spellsOnPad'), false);

  first.trialStrings['boss-1'].strings.ICE.text = 'EIS';
  first.trialStrings['boss-1'].strings.CORE.text = 'KERN';
  first.trialStrings['boss-1'].strings.ARMOR.text = 'PANZER';
  first.trialStrings['boss-1'].strings['Cast ICE!'].text = 'Wirke EIS!';
  first.entries['realms/realm-01/trials/boss-1/bossBattle/phases/p1/starterCode/explorer'].text =
    '# Nach rechts und wirken\n# Unten ausfüllen\ncast_spell("ICE")\n';
  for (const entry of Object.values(first.entries)) {
    if (!entry.commentsOnly && entry.text === '') entry.text = `DE:${entry.en}`;
  }
  fs.writeFileSync(file, JSON.stringify(first, null, 2));

  const { trialErrors } = runScaffold({ root: repo.root, locale: 'de', englishUi: ui });
  assert.deepEqual(trialErrors, {});

  const overlay = JSON.parse(fs.readFileSync(file, 'utf8'));
  const p1 = overlay.trialCode['boss-1'].fields.phases.p1;
  assert.ok(p1.referenceSolution.includes('can_move("right")'));
  assert.ok(p1.referenceSolution.includes('if spot == "KERN":'));
  assert.ok(p1.referenceSolution.includes('cast_spell("EIS")'));
  assert.ok(p1.testCode.includes('"sw_1" in ARENA["switches"]'));
  assert.ok(p1.testCode.includes('["EIS"], "Wirke EIS!"'));
  assert.ok(p1.starterCode.explorer.startsWith('# Nach rechts und wirken'));
  assert.ok(p1.starterCode.explorer.includes('cast_spell("EIS")'));
  assert.deepEqual(p1.arena.envVars, { spot: 'KERN' });
  assert.deepEqual(p1.variants[0].envVars, { spot: 'PANZER' });
  assert.equal(overlay.trialCode['boss-1'].fields.skillRecapExamples['0'], 'cast_spell("EIS")');

  const english = JSON.parse(fs.readFileSync(path.join(repo.root, 'content/eras/era-01.json'), 'utf8'));
  const { content, staleTrials } = applyOverlay(english, compactOverlay(overlay));
  assert.deepEqual(staleTrials, []);
  const appliedBoss = content.realms[0].trials[0];
  assert.equal(appliedBoss.bossBattle.skillRecap.items[0].example, 'cast_spell("EIS")');
  assert.equal(appliedBoss.bossBattle.phases[0].variants[0].label, 'DE:Alt');
  assert.deepEqual(appliedBoss.bossBattle.phases[0].arena.tiles, ['####', '#.G#', '####']);
});
