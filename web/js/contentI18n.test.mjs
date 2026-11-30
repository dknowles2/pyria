import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const {
  CODE_WITH_COMMENTS_FIELDS,
  TRANSLATABLE_FIELDS,
  applyOverlay,
  collectTranslatable,
  frozenPathReason,
  isFrozenPath,
  sourceHash,
  walkTranslatable,
} = await import('./contentI18n.js');

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const readContent = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));

test('keys use content ids, so reordering realms or trials keeps translations', () => {
  const era = {
    id: 'era-01-8bit',
    name: 'The 8-Bit Era',
    realms: [
      {
        id: 'realm-01-meadow',
        name: 'Whispering Meadow',
        trials: [{ id: 'trial-01-01', title: 'First Spell' }],
      },
    ],
  };
  const before = collectTranslatable(era);
  assert.ok(before.has('realms/realm-01-meadow/trials/trial-01-01/title'));

  // Insert a realm ahead of it: an index-based key would now point elsewhere.
  const reordered = structuredClone(era);
  reordered.realms.unshift({ id: 'realm-00-new', name: 'New Realm', trials: [] });
  const after = collectTranslatable(reordered);
  assert.equal(
    after.get('realms/realm-01-meadow/trials/trial-01-01/title').text,
    'First Spell'
  );
});

test('arrays without ids fall back to an index', () => {
  const keys = [...collectTranslatable({
    cutscenes: { preBoss: [{ text: 'one' }, { text: 'two' }] },
  }).keys()];
  assert.deepEqual(keys, ['cutscenes/preBoss/0/text', 'cutscenes/preBoss/1/text']);
});

test('Python the player types or that grades them is never collected', () => {
  const trial = {
    id: 'trial-01-02',
    title: 'The Silenced Greeting',
    testCode: "assert OUTPUT == 'Wake up, Spark!'",
    referenceSolution: 'say("Wake up, Spark!")\n',
    expectOutput: 'Wake up, Spark!',
    requiredConstructs: ['call:say'],
    concepts: ['strings'],
    codeSnippet: 'shout("Go!")',
    starterCode: { explorer: '# Look at the quotes!\nsay("Wake up, Spark!)\n' },
  };
  const found = collectTranslatable(trial);
  assert.ok(found.has('title'));
  // Starter code is collected, but tagged so only its comments may change.
  assert.equal(found.get('starterCode/explorer').kind, 'code-comments');
  for (const frozen of [
    'testCode',
    'referenceSolution',
    'expectOutput',
    'requiredConstructs',
    'concepts',
    'codeSnippet',
  ]) {
    assert.equal(found.has(frozen), false, `${frozen} must not be translatable`);
  }
});

test('strings a machine reads are frozen even when the field name looks like prose', () => {
  // element keys ELEMENT_COLORS in bossArena.js; category becomes a CSS class.
  assert.ok(isFrozenPath('realms/realm-01-meadow/dragon/element'));
  assert.match(frozenPathReason('realms/realm-01-meadow/dragon/element'), /lookup key/);
  assert.ok(isFrozenPath('entries/0/category'));
  // Character names appear inside frozen expectOutput literals.
  assert.ok(isFrozenPath('realms/realm-01-meadow/dragon/name'));
  assert.ok(isFrozenPath('realms/r/trials/t/bossBattle/boss/name'));
  assert.ok(isFrozenPath('npcs/pip/name'));
  assert.ok(isFrozenPath('realms/r/cutscenes/preBoss/0/speaker'));
  // A realm's own name is still translatable.
  assert.equal(isFrozenPath('realms/realm-01-meadow/name'), false);
  assert.equal(isFrozenPath('realms/r/trials/t/bossBattle/boss/title'), false);
});

test('a dragon name stays English but its epithet and dialogue do not', () => {
  const found = collectTranslatable({
    realms: [
      {
        id: 'realm-01-meadow',
        dragon: {
          id: 'dragon-spark',
          name: 'Spark',
          title: 'Hatchling of the First Spark',
          element: 'Lightning',
          rescueDialogue: 'Thank you, Code-Tamer!',
        },
      },
    ],
  });
  assert.equal(found.has('realms/realm-01-meadow/dragon/name'), false);
  assert.equal(found.has('realms/realm-01-meadow/dragon/element'), false);
  assert.ok(found.has('realms/realm-01-meadow/dragon/title'));
  assert.ok(found.has('realms/realm-01-meadow/dragon/rescueDialogue'));
});

test('sourceHash is stable, and changes when the English text changes', () => {
  assert.equal(sourceHash('Whispering Meadow'), sourceHash('Whispering Meadow'));
  assert.notEqual(sourceHash('Whispering Meadow'), sourceHash('Whispering Meadows'));
  assert.match(sourceHash('x'), /^[0-9a-f]{16}$/);
  // Non-ASCII must hash consistently, since translations are full of it.
  assert.equal(sourceHash('¡Pradera!'), sourceHash('¡Pradera!'));
});

test('applyOverlay translates matching keys without touching the input', () => {
  const era = {
    realms: [{ id: 'r1', name: 'Whispering Meadow', trials: [{ id: 't1', title: 'First' }] }],
  };
  const result = applyOverlay(era, {
    locale: 'es',
    entries: {
      'realms/r1/name': { src: sourceHash('Whispering Meadow'), text: 'Pradera Susurrante' },
      'realms/r1/trials/t1/title': { src: sourceHash('First'), text: 'Primero' },
    },
  });
  assert.equal(result.applied, 2);
  assert.equal(result.content.realms[0].name, 'Pradera Susurrante');
  assert.equal(result.content.realms[0].trials[0].title, 'Primero');
  // The English we were handed is untouched, so it stays cacheable and shared.
  assert.equal(era.realms[0].name, 'Whispering Meadow');
});

test('a stale entry falls back to English instead of shipping a mismatch', () => {
  const era = { realms: [{ id: 'r1', name: 'Whispering Meadow' }] };
  const result = applyOverlay(era, {
    entries: { 'realms/r1/name': { src: sourceHash('Something Older'), text: 'Pradera' } },
  });
  assert.equal(result.applied, 0);
  assert.deepEqual(result.stale, ['realms/r1/name']);
  assert.equal(result.content.realms[0].name, 'Whispering Meadow');
});

test('an entry pointing at content that no longer exists is reported, not thrown', () => {
  const era = { realms: [{ id: 'r1', name: 'Meadow' }] };
  const result = applyOverlay(era, {
    entries: {
      'realms/r-gone/name': { src: sourceHash('x'), text: 'Nope' },
      'realms/r1/trials/t-gone/title': { src: sourceHash('x'), text: 'Nope' },
    },
  });
  assert.equal(result.applied, 0);
  assert.equal(result.orphan.length, 2);
  assert.equal(result.content.realms[0].name, 'Meadow');
});

test('applyOverlay ignores empty text and a missing entries block', () => {
  const era = { realms: [{ id: 'r1', name: 'Meadow' }] };
  assert.equal(applyOverlay(era, {}).applied, 0);
  assert.equal(applyOverlay(era, null).applied, 0);
  assert.equal(
    applyOverlay(era, { entries: { 'realms/r1/name': { src: sourceHash('Meadow'), text: '' } } })
      .applied,
    0
  );
});

test('a bare string entry applies but skips drift detection', () => {
  const era = { realms: [{ id: 'r1', name: 'Meadow' }] };
  const result = applyOverlay(era, { entries: { 'realms/r1/name': 'Pradera' } });
  assert.equal(result.applied, 1);
  assert.equal(result.content.realms[0].name, 'Pradera');
});

test('every key in the real curriculum round-trips through applyOverlay', () => {
  const era = readContent('content/eras/era-01-8bit.json');
  const strings = collectTranslatable(era);
  assert.ok(strings.size > 1000, 'expected the real era file to have plenty of text');

  // Translate every key to a marker and check each one lands where it came from.
  const entries = {};
  for (const [key, value] of strings) {
    entries[key] = { src: sourceHash(value.text), text: `«${key}»` };
  }
  const result = applyOverlay(era, { entries });
  assert.equal(result.stale.length, 0);
  assert.deepEqual(result.orphan, [], 'every generated key must resolve back to its field');
  assert.equal(result.applied, strings.size);

  // Spot-check that a value really moved to the field its key names.
  const spotKey = 'realms/realm-01-meadow/trials/trial-01-01/storyPrompt';
  assert.equal(result.content.realms[0].trials[0].storyPrompt, `«${spotKey}»`);
});

test('the map files only expose prose, never tile data', () => {
  const map = readContent('content/maps/realm-01-meadow.json');
  const keys = [...collectTranslatable(map).keys()];
  assert.ok(keys.length > 0);
  for (const key of keys) {
    assert.equal(/\/(ground|decor|tiles)\//.test(key), false, `tile data leaked into ${key}`);
  }
  // The labels on overworld markers are the point of translating a map.
  assert.ok(keys.some((key) => key.endsWith('/label')));
});

test('walkTranslatable tags every value as prose or code-comments', () => {
  const kinds = new Set();
  walkTranslatable(readContent('content/eras/era-01-8bit.json'), (_key, _value, kind) =>
    kinds.add(kind)
  );
  assert.deepEqual([...kinds].sort(), ['code-comments', 'prose']);
  for (const field of CODE_WITH_COMMENTS_FIELDS) assert.equal(TRANSLATABLE_FIELDS.has(field), false);
});
