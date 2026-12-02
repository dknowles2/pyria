import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import {
  compactCatalog,
  compactOverlay,
  englishFromCatalog,
  hasTranslatedEntries,
  mergeEntries,
  runScaffold,
} from './i18n-scaffold.mjs';
import { compactTranslations } from './build-assets.mjs';
import { sourceHash } from '../web/js/contentI18n.js';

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
