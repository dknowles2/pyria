import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_FAMILIARITY_ID,
  PYTHON_FAMILIARITY_LEVELS,
  buildChallengeObjectiveHtml,
  buildPreferencesForFamiliarity,
  getFamiliarityOption,
  renderSafeMarkdown,
  resolveBonusKitEquip,
  resolveDifficulty,
} from './onboarding.js';
import {
  buildCleanSavePayload,
  createDefaultSaveState,
  normalizeSave,
} from './api.js';

test('familiarity presets map cleanly to difficulty, tracebacks, and Pip hints', () => {
  assert.equal(PYTHON_FAMILIARITY_LEVELS.length, 3);
  assert.equal(DEFAULT_FAMILIARITY_ID, 'new');

  assert.deepEqual(buildPreferencesForFamiliarity('new'), {
    difficulty: 'explorer',
    maxPipHints: 3,
  });
  assert.deepEqual(buildPreferencesForFamiliarity('some'), {
    difficulty: 'standard',
    maxPipHints: 3,
  });
  assert.match(getFamiliarityOption('some').calibrationSummary, /scaffolded starter code/i);
  assert.doesNotMatch(getFamiliarityOption('some').calibrationSummary, /from scratch/i);

  assert.deepEqual(buildPreferencesForFamiliarity('comfortable'), {
    difficulty: 'challenge',
    showRawTracebacks: true,
    maxPipHints: 1,
  });
  assert.match(getFamiliarityOption('comfortable').calibrationSummary, /1 Pip hint/);

  // Unknown or missing familiarity falls back safely to default
  assert.equal(getFamiliarityOption('unknown-level').id, DEFAULT_FAMILIARITY_ID);
  assert.deepEqual(
    buildPreferencesForFamiliarity(undefined),
    buildPreferencesForFamiliarity(DEFAULT_FAMILIARITY_ID)
  );
});

test('resolveDifficulty enables Realm 7+ raw tracebacks unless explicitly disabled by Parent Console', () => {
  const realm1 = { id: 'realm-01-meadow' };
  const realm7 = { id: 'realm-07-keep', difficultyOverride: { showRawTracebacks: true } };

  const explorerSave = createDefaultSaveState(
    'PipFan',
    { skin: 'olive' },
    buildPreferencesForFamiliarity('new')
  );
  assert.equal(resolveDifficulty({}, realm1, {}, explorerSave).showRawTracebacks, false);
  assert.equal(resolveDifficulty({}, realm7, {}, explorerSave).showRawTracebacks, true);

  const standardSave = createDefaultSaveState(
    'Coder',
    { skin: 'warm' },
    buildPreferencesForFamiliarity('some')
  );
  assert.equal(resolveDifficulty({}, realm1, {}, standardSave).showRawTracebacks, false);
  assert.equal(resolveDifficulty({}, realm7, {}, standardSave).showRawTracebacks, true);

  // Legacy guest save with old onboarding showRawTracebacks: false still gets R7+ tracebacks
  const legacyGuest = {
    id: 'guest-legacy-tb',
    isGuest: true,
    preferences: { difficulty: 'explorer', showRawTracebacks: false, maxPipHints: 3 },
  };
  assert.equal(resolveDifficulty({}, realm1, {}, legacyGuest).showRawTracebacks, false);
  assert.equal(resolveDifficulty({}, realm7, {}, legacyGuest).showRawTracebacks, true);

  // Parent Console explicit "Always Hide" disables tracebacks even in R7+
  const parentHiddenCfg = { heroPreferences: { difficulty: 'standard', showRawTracebacks: false } };
  const cloudSaveHidden = {
    id: 'save-cloud-1',
    preferences: { difficulty: 'standard', showRawTracebacks: false, maxPipHints: 3 },
  };
  assert.equal(resolveDifficulty(parentHiddenCfg, realm7, {}, cloudSaveHidden).showRawTracebacks, false);

  // Challenge preset shows raw tracebacks from Realm 1 and caps hints at 1
  const challengeSave = createDefaultSaveState(
    'Ace',
    { skin: 'deep' },
    buildPreferencesForFamiliarity('comfortable')
  );
  const chalDiff = resolveDifficulty({}, realm1, {}, challengeSave);
  assert.equal(chalDiff.mode, 'challenge');
  assert.equal(chalDiff.showRawTracebacks, true);
  assert.equal(chalDiff.maxHintsAllowed, 1);
});

test('buildChallengeObjectiveHtml keeps required variable and output names readable', () => {
  const html = buildChallengeObjectiveHtml({
    objective: 'Store the sum in `total_gems` and print `"CHRONIS FREE!"`.',
    referenceSolution: 'total_gems = sum(gems)\nprint("CHRONIS FREE!")',
  });
  assert.match(html, /total_gems/);
  assert.match(html, /CHRONIS FREE!/);
  assert.doesNotMatch(html, /…/);

  // Exact single-line solution inside backticks is redacted cleanly
  const oneLine = buildChallengeObjectiveHtml({
    objective: 'Run `say("Hello, Pyria!")` to wake the statue.',
    referenceSolution: 'say("Hello, Pyria!")',
  });
  assert.match(oneLine, /your Python code/);
  assert.doesNotMatch(oneLine, /Hello, Pyria!/);

  assert.equal(buildChallengeObjectiveHtml({}), '');
  assert.match(
    buildChallengeObjectiveHtml({ challengeObjective: 'Write **clean** `<code`>' }),
    /<strong>clean<\/strong>/
  );
  assert.match(renderSafeMarkdown('Line 1\n**Bold** & `x < 3`'), /<br><strong>Bold<\/strong> &amp;/);
});

test('resolveBonusKitEquip maps non-tunic bonus rewards without overwriting shirt color', () => {
  assert.equal(resolveBonusKitEquip(null), null);
  assert.equal(resolveBonusKitEquip({ name: 'Mystery' }), null);
  assert.deepEqual(
    resolveBonusKitEquip({
      name: 'Crown of 16 Bits (+1 Hint)',
      equipLayer: 'tunic',
      equipKey: 'amber',
    }),
    { slot: 'hat', value: 'hat_crown_64', relicLabel: 'Crown of 16 Bits' }
  );
  assert.deepEqual(
    resolveBonusKitEquip({
      name: 'Tinkerer Goggles (+1 Hint)',
      equipLayer: 'tunic',
      equipKey: 'slate',
    }),
    { slot: 'hat', value: 'hat_prism_visor', relicLabel: 'Tinkerer Goggles' }
  );
  assert.deepEqual(
    resolveBonusKitEquip({
      name: "Anvilwing's Forge Hammer (+1 Hint)",
      equipLayer: 'tunic',
      equipKey: 'crimson',
    }),
    { slot: 'aura', value: 'aura_crown_64', relicLabel: "Anvilwing's Forge Hammer" }
  );
  assert.deepEqual(
    resolveBonusKitEquip({
      name: 'Bastion Prism Shield (+1 Hint)',
      equipLayer: 'tunic',
      equipKey: 'slate',
    }),
    { slot: 'shield', value: 'shield_prism', relicLabel: 'Bastion Prism Shield' }
  );
  assert.deepEqual(
    resolveBonusKitEquip({
      name: 'Starweave Tunic (+1 Hint)',
      equipLayer: 'tunic',
      equipKey: 'violet',
    }),
    { slot: 'tunic', value: 'violet', relicLabel: null }
  );
  assert.deepEqual(
    resolveBonusKitEquip({
      name: 'Dragon Wing Cloak (+1 Hint)',
      equipLayer: 'cloak',
      equipKey: 'cloak_dragon',
    }),
    { slot: 'cloak', value: 'cloak_dragon', relicLabel: null }
  );
});

test('createDefaultSaveState and normalizeSave preserve preferences without breaking legacy saves', () => {
  // Legacy save without preferences remains valid and has preferences: null
  const legacySave = createDefaultSaveState('LegacyHero', { skin: 'olive' });
  assert.equal('preferences' in legacySave, false);
  const normLegacy = normalizeSave({
    id: 'guest-legacy-1',
    heroName: 'LegacyHero',
    realmId: 'realm-03-cavern',
    byteShards: 120,
    solvedTrials: ['trial-01-01'],
  });
  assert.equal(normLegacy.preferences, null);
  assert.equal(normLegacy.byteShards, 120);

  // New onboarded save carries calibrated preferences
  const prefs = buildPreferencesForFamiliarity('comfortable');
  const onboarded = createDefaultSaveState('Nova', { tunic: 'cobalt' }, prefs);
  assert.deepEqual(onboarded.preferences, prefs);
  const normOnboarded = normalizeSave(onboarded);
  assert.deepEqual(normOnboarded.preferences, prefs);

  // buildCleanSavePayload omits preferences so gameplay PUT updates never clobber server preferences
  const cleanPayload = buildCleanSavePayload(normOnboarded);
  assert.equal('preferences' in cleanPayload, false);
});
