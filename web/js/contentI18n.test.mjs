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
  findTrials,
  trialCodeHash,
  frozenPathReason,
  hasCodeComments,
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
  // Character creation function names are literal Python identifiers.
  assert.ok(isFrozenPath('characterCreation/functions/0/name'));
  assert.match(frozenPathReason('characterCreation/functions/0/name'), /python function name/i);
  assert.equal(isFrozenPath('characterCreation/functions/0/description'), false);
  assert.equal(isFrozenPath('characterCreation/defaults/name'), false);
  assert.equal(isFrozenPath('unlockables/hat-explorer/name'), false);
  // A realm's own name is still translatable.
  assert.equal(isFrozenPath('realms/realm-01-meadow/name'), false);
  assert.equal(isFrozenPath('realms/r/trials/t/bossBattle/boss/title'), false);
});

test('catalog.json freezes characterCreation function names while keeping descriptions', () => {
  const keys = collectTranslatable(readContent('content/catalog.json'));
  assert.equal(keys.has('characterCreation/functions/0/name'), false);
  assert.equal(keys.has('characterCreation/functions/4/name'), false);
  assert.ok(keys.has('characterCreation/functions/0/description'));
  assert.ok(keys.has('characterCreation/defaults/name'));
  assert.ok(keys.has('unlockables/hat-explorer/name'));
});

test('starterCode without a # comment is skipped', () => {
  assert.equal(hasCodeComments('say("hello")\n'), false);
  assert.equal(hasCodeComments('say("#1 hero")\n'), false);
  assert.equal(hasCodeComments('say("it\\\'s #1")\n'), false);
  assert.equal(hasCodeComments('# Greet the hero\nsay("hello")\n'), true);
  assert.equal(hasCodeComments('say("hello)\n# fix the quote\n'), true);

  const trial = {
    id: 'trial-01-03',
    title: 'Plain Starter',
    starterCode: {
      explorer: '# Fix the print call\nprint("hi")\n',
      standard: 'print("hi")\n',
      challenge: 'print("#1")\n',
    },
  };
  const found = collectTranslatable(trial);
  assert.equal(found.get('starterCode/explorer')?.kind, 'code-comments');
  assert.equal(found.has('starterCode/standard'), false);
  assert.equal(found.has('starterCode/challenge'), false);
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

function shopTrial() {
  return {
    id: 't1',
    title: 'Sold Out',
    referenceSolution: 'print("SOLD OUT")\n',
    testCode: 'assert OUTPUT.strip() == "SOLD OUT"',
    starterCode: { explorer: '# Print the sign\nprint("???")\n' },
    variants: [{ overrides: { item: 'rope' }, expectOutput: 'SOLD OUT' }],
    choices: [{ id: 'a', code: 'print("SOLD OUT")', label: 'This one' }],
  };
}

function shopEra() {
  return { realms: [{ id: 'r1', name: 'Market', trials: [shopTrial()] }] };
}

const SPANISH_CODE = {
  referenceSolution: 'print("AGOTADO")\n',
  testCode: 'assert OUTPUT.strip() == "AGOTADO"',
  starterCode: { explorer: '# Imprime el letrero\nprint("???")\n' },
  variants: [{ overrides: { item: 'cuerda' }, expectOutput: 'AGOTADO' }],
  choicesCode: { a: 'print("AGOTADO")' },
};

test('findTrials keys each trial by id with the prefix its prose keys share', () => {
  const found = findTrials(shopEra());
  assert.equal(found.get('t1').prefix, 'realms/r1/trials/t1');
  assert.ok(collectTranslatable(shopEra()).has('realms/r1/trials/t1/title'));
});

test('trialCode replaces the code and the data it reads, together', () => {
  const era = shopEra();
  const result = applyOverlay(era, {
    entries: {
      'realms/r1/trials/t1/title': { src: sourceHash('Sold Out'), text: 'Agotado' },
      'realms/r1/trials/t1/choices/a/label': { src: sourceHash('This one'), text: 'Esta' },
      // The generated starter code already carries translated comments, so this
      // entry must not overwrite it with English string values.
      'realms/r1/trials/t1/starterCode/explorer': {
        src: sourceHash(shopTrial().starterCode.explorer),
        text: '# Imprime el letrero\nprint("???")\n',
      },
    },
    trialCode: { t1: { src: trialCodeHash(shopTrial()), fields: SPANISH_CODE } },
  });
  const trial = result.content.realms[0].trials[0];
  assert.equal(trial.referenceSolution, SPANISH_CODE.referenceSolution);
  assert.equal(trial.testCode, SPANISH_CODE.testCode);
  assert.deepEqual(trial.variants, SPANISH_CODE.variants);
  assert.equal(trial.choices[0].code, 'print("AGOTADO")');
  assert.equal(trial.choices[0].label, 'Esta');
  assert.equal(trial.starterCode.explorer, SPANISH_CODE.starterCode.explorer);
  assert.equal(trial.title, 'Agotado');
  assert.deepEqual(result.staleTrials, []);
  // The input is untouched.
  assert.equal(era.realms[0].trials[0].testCode, shopTrial().testCode);
});

test('a trial whose English code changed stays English, prose included', () => {
  const edited = shopEra();
  edited.realms[0].trials[0].testCode = 'assert OUTPUT.strip() == "SOLD OUT!"';
  const result = applyOverlay(edited, {
    entries: {
      'realms/r1/name': { src: sourceHash('Market'), text: 'Mercado' },
      'realms/r1/trials/t1/title': { src: sourceHash('Sold Out'), text: 'Agotado' },
    },
    trialCode: { t1: { src: trialCodeHash(shopTrial()), fields: SPANISH_CODE } },
  });
  const trial = result.content.realms[0].trials[0];
  assert.deepEqual(result.staleTrials, ['t1']);
  assert.equal(trial.testCode, 'assert OUTPUT.strip() == "SOLD OUT!"');
  assert.equal(trial.title, 'Sold Out', 'prose must not ask for words the grader no longer takes');
  assert.ok(result.stale.includes('realms/r1/trials/t1/title'));
  // Text outside that trial still translates.
  assert.equal(result.content.realms[0].name, 'Mercado');
});

test('a trial with translated code but any English prose stays English', () => {
  for (const title of [
    null, // never translated
    { src: sourceHash('Sold Out'), text: '' }, // left blank
    { src: sourceHash('Older Title'), text: 'Agotado' }, // English moved on
  ]) {
    const entries = { 'realms/r1/trials/t1/choices/a/label': { src: sourceHash('This one'), text: 'Esta' } };
    if (title) entries['realms/r1/trials/t1/title'] = title;
    const result = applyOverlay(shopEra(), {
      entries,
      trialCode: { t1: { src: trialCodeHash(shopTrial()), fields: SPANISH_CODE } },
    });
    const trial = result.content.realms[0].trials[0];
    assert.deepEqual(result.staleTrials, ['t1'], JSON.stringify(title));
    assert.equal(trial.testCode, shopTrial().testCode);
    assert.equal(trial.choices[0].label, 'This one', 'the rest of the trial stays English too');
  }
});

test('trialCode for a trial that no longer exists is an orphan', () => {
  const result = applyOverlay(shopEra(), {
    trialCode: { gone: { src: 'x', fields: SPANISH_CODE } },
  });
  assert.deepEqual(result.orphan, ['trialCode/gone']);
});

test('the code hash covers every field the generator rewrites', () => {
  const base = trialCodeHash(shopTrial());
  const edits = [
    (t) => { t.referenceSolution += '\n'; },
    (t) => { t.testCode += ' '; },
    (t) => { t.starterCode.explorer += '\n'; },
    (t) => { t.variants[0].overrides.item = 'lamp'; },
    (t) => { t.mockInputs = ['yes']; },
    (t) => { t.codeSnippet = 'x = 1'; },
    (t) => { t.choices[0].code = 'print("x")'; },
    (t) => { t.introChoice = { codeSnippet: 'y = 2', choices: [] }; },
  ];
  for (const edit of edits) {
    const trial = shopTrial();
    edit(trial);
    assert.notEqual(trialCodeHash(trial), base, edit.toString());
  }
  // Prose is not part of it: prose has its own per-key hashes.
  const trial = shopTrial();
  trial.title = 'Changed';
  trial.choices[0].label = 'Changed';
  assert.equal(trialCodeHash(trial), base);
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

function bossTrial() {
  return {
    id: 'b1',
    trialType: 'boss_battle',
    title: 'Boss: Sentinel',
    bossBattle: {
      boss: { name: 'Sentinel', title: 'Gatekeeper' },
      skillRecap: {
        title: 'Skills',
        items: [{ skill: 'Spells', example: 'cast_spell("ICE")', tip: 'Cast ICE' }],
      },
      phases: [
        {
          id: 'p1',
          title: 'Phase One',
          referenceSolution: 'if heat > 50:\n    cast_spell("ICE")\n',
          testCode: 'assert ARENA["spellsOnPad"] == ["ICE"]',
          starterCode: { explorer: '# Use ICE\ncast_spell("ICE")\n' },
          arena: {
            tiles: ['###', '#G#', '###'],
            envVars: { spot: 'CORE' },
            shield: { ember: 10 },
          },
          variants: [
            {
              label: 'Cool',
              envVars: { spot: 'ARMOR' },
              arena: { tiles: ['###', '#S#', '###'], shield: { ember: 2 } },
              testCode: 'assert ARENA["spellsOnPad"] == ["FLAME"]',
            },
          ],
        },
      ],
    },
  };
}

test('boss battle trialCodeHash covers phases and skillRecap examples, ignoring prose', () => {
  const base = trialCodeHash(bossTrial());
  const edits = [
    (t) => { t.bossBattle.phases[0].referenceSolution += '\n'; },
    (t) => { t.bossBattle.phases[0].testCode += ' '; },
    (t) => { t.bossBattle.phases[0].starterCode.explorer += '\n'; },
    (t) => { t.bossBattle.phases[0].arena.envVars.spot = 'ALT'; },
    (t) => { t.bossBattle.phases[0].variants[0].arena.shield.ember = 3; },
    (t) => { t.bossBattle.skillRecap.items[0].example = 'cast_spell("FIRE")'; },
  ];
  for (const edit of edits) {
    const t = bossTrial();
    edit(t);
    assert.notEqual(trialCodeHash(t), base, edit.toString());
  }
  const proseOnly = bossTrial();
  proseOnly.title = 'Boss: Wächter';
  proseOnly.bossBattle.phases[0].title = 'Phase Eins';
  proseOnly.bossBattle.phases[0].variants[0].label = 'Kühl';
  assert.equal(trialCodeHash(proseOnly), base);
});

test('applyOverlay translates boss battle trialCode while preserving arena geometry and variant labels', () => {
  const era = { realms: [{ id: 'r1', name: 'Cavern', trials: [bossTrial()] }] };
  const result = applyOverlay(era, {
    entries: {
      'realms/r1/trials/b1/title': { src: sourceHash('Boss: Sentinel'), text: 'Boss: Wächter' },
      'realms/r1/trials/b1/bossBattle/boss/title': { src: sourceHash('Gatekeeper'), text: 'Torwächter' },
      'realms/r1/trials/b1/bossBattle/skillRecap/title': { src: sourceHash('Skills'), text: 'Fähigkeiten' },
      'realms/r1/trials/b1/bossBattle/skillRecap/items/0/skill': { src: sourceHash('Spells'), text: 'Zauber' },
      'realms/r1/trials/b1/bossBattle/skillRecap/items/0/tip': { src: sourceHash('Cast ICE'), text: 'Wirke EIS' },
      'realms/r1/trials/b1/bossBattle/phases/p1/title': { src: sourceHash('Phase One'), text: 'Phase Eins' },
      'realms/r1/trials/b1/bossBattle/phases/p1/starterCode/explorer': {
        src: sourceHash(bossTrial().bossBattle.phases[0].starterCode.explorer),
        text: '# Nutze EIS\ncast_spell("ICE")\n',
      },
      'realms/r1/trials/b1/bossBattle/phases/p1/variants/0/label': { src: sourceHash('Cool'), text: 'Kühl' },
    },
    trialCode: {
      b1: {
        src: trialCodeHash(bossTrial()),
        fields: {
          phases: {
            p1: {
              referenceSolution: 'if heat > 50:\n    cast_spell("EIS")\n',
              testCode: 'assert ARENA["spellsOnPad"] == ["EIS"]',
              starterCode: { explorer: '# Nutze EIS\ncast_spell("EIS")\n' },
              arena: { envVars: { spot: 'KERN' }, shield: { glut: 10 } },
              variants: [
                {
                  envVars: { spot: 'PANZER' },
                  arena: { shield: { glut: 2 } },
                  testCode: 'assert ARENA["spellsOnPad"] == ["FLAMME"]',
                },
              ],
            },
          },
          skillRecapExamples: { 0: 'cast_spell("EIS")' },
        },
      },
    },
  });

  assert.deepEqual(result.staleTrials, []);
  const trial = result.content.realms[0].trials[0];
  const p1 = trial.bossBattle.phases[0];
  assert.equal(p1.referenceSolution, 'if heat > 50:\n    cast_spell("EIS")\n');
  assert.equal(p1.starterCode.explorer, '# Nutze EIS\ncast_spell("EIS")\n');
  assert.deepEqual(p1.arena.tiles, ['###', '#G#', '###'], 'arena tiles must stay intact');
  assert.deepEqual(p1.arena.envVars, { spot: 'KERN' });
  assert.deepEqual(p1.arena.shield, { glut: 10 });
  assert.equal(p1.variants[0].label, 'Kühl', 'variant label comes from prose entries');
  assert.deepEqual(p1.variants[0].arena.tiles, ['###', '#S#', '###'], 'variant tiles must stay intact');
  assert.deepEqual(p1.variants[0].arena.shield, { glut: 2 });
  assert.equal(trial.bossBattle.skillRecap.items[0].example, 'cast_spell("EIS")');
});
