#!/usr/bin/env node
/**
 * Validates game content integrity across content/game.json, content/catalog.json,
 * content/eras/*.json, and content/maps/*.json.
 */

import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
// PYRIA_CONTENT_DIR lets scripts/validate-content.test.mjs check a modified copy of content/.
const CONTENT_DIR = process.env.PYRIA_CONTENT_DIR ? path.resolve(process.env.PYRIA_CONTENT_DIR) : path.join(ROOT, 'content');

const VALID_TRIAL_TYPES = new Set(['code', 'multiple_choice', 'fix_bug', 'boss_battle']);
const VALID_BOSS_MODES = new Set(['maze', 'arena', 'maze_spell']);
// Skill Runes: optional repetition challenges on the realm map. Each one repeats an
// earlier lesson (`skillRuneFor`), and a realm's boss stays locked until the player
// has solved `skillRunesRequired` of them.
const SKILL_RUNES_PER_REALM = 6;
const SKILL_RUNE_ID = /-r\d+$/;
const SKILL_RUNE_TITLE_PREFIX = 'Skill Rune: ';
const SKILL_RUNE_MIN_CODE = 4; // per realm: at least 4 "write the code" runes...
const SKILL_RUNE_MAX_FIX = 2; // ...and at most 2 "fix the bug" runes
// Runes are drills: they pay each era's drill floor (lesson-authoring rule 8).
const SKILL_RUNE_SHARD_REWARD = {
  'era-01-8bit': 35,
  'era-02-16bit': 45,
  'era-03-32bit': 60,
  'era-04-64bit': 70,
};
// Where a rune's map marker may sit
const SKILL_RUNE_MAX_TILES_FROM_SOURCE = 6;
const SKILL_RUNE_MIN_TILES_FROM_SPAWN = 4;
const SKILL_RUNE_MIN_TILES_FROM_OTHERS = 2.5;
const SOLID_ENTITY_TYPES = new Set(['npc', 'workshop', 'chest', 'vault']);
// Entities the hero has to walk to for the realm to be finishable, each behind the trial it waits on.
const GATED_ENTITY_TYPES = new Set(['trial', 'skill_rune', 'bonus_trial', 'vault', 'portal', 'chest']);
const VALID_SIMPLE_CONSTRUCTS = new Set([
  'if', 'elif', 'else', 'for', 'while', 'while_true', 'break', 'continue',
  'def', 'return', 'class', 'try', 'except', 'with', 'list_comp', 'gen_exp', 'lambda',
  'str_concat', 'aug_assign', 'assign', 'compare', 'bool_op', 'in_op',
  'math_op', 'fstring', 'self_attr',
  'list', 'dict', 'tuple', 'set', 'slice', 'subscript', 'none', 'bool',
  'str_call', 'int_call', 'float_call',
]);
const CHECK_CHEATS = process.argv.includes('--check-cheats');
const errors = [];

function isValidConstructToken(token) {
  if (typeof token !== 'string' || !token.trim()) return false;
  return token.split('|').every((part) => {
    const p = part.trim();
    if (VALID_SIMPLE_CONSTRUCTS.has(p)) return true;
    if (p.startsWith('call:') && p.length > 5) return true;
    if (p.startsWith('method_call:') && p.length > 12) return true;
    return false;
  });
}

function check(condition, message) {
  if (!condition) {
    errors.push(message);
  }
}

/**
 * Tiles the hero can walk to from spawn when exactly the trials in `solved` are done:
 * collision layer, solid entities, and each trial gate's dynamic tiles in their locked or unlocked state.
 */
function reachableTiles(map, solved) {
  const W = map.width;
  const H = map.height;
  const col = map.layers.collision;
  const dyn = new Map();
  for (const e of map.entities || []) {
    for (const t of (e && e.dynamicTiles) || []) dyn.set(`${t.x},${t.y}`, { ref: e.refId, t });
  }
  const solid = new Set(
    (map.entities || []).filter((e) => e && SOLID_ENTITY_TYPES.has(e.type)).map((e) => `${e.x},${e.y}`)
  );
  const blocked = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return true;
    const key = `${x},${y}`;
    if (dyn.has(key)) {
      const { ref, t } = dyn.get(key);
      return (solved.has(ref) ? t.collisionWhenUnlocked : t.collisionWhenLocked) === 1;
    }
    if (col[y]?.[x] === 1) return true;
    return solid.has(key);
  };
  const start = `${map.spawn.x},${map.spawn.y}`;
  const seen = new Set([start]);
  const queue = [[map.spawn.x, map.spawn.y]];
  while (queue.length) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx;
      const ny = y + dy;
      const key = `${nx},${ny}`;
      if (!seen.has(key) && !blocked(nx, ny)) {
        seen.add(key);
        queue.push([nx, ny]);
      }
    }
  }
  return seen;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function readJsonObject(filePath) {
  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
  } catch (err) {
    errors.push(`Failed to parse JSON ${path.relative(ROOT, filePath)}: ${err.message}`);
    return null;
  }
  if (!isPlainObject(parsed)) {
    errors.push(`${path.relative(ROOT, filePath)}: root value must be a JSON object`);
    return null;
  }
  return parsed;
}

function main() {
  const game = readJsonObject(path.join(CONTENT_DIR, 'game.json'));
  const catalog = readJsonObject(path.join(CONTENT_DIR, 'catalog.json'));
  if (!game || !catalog) {
    reportAndExit();
    return;
  }

  // 1. Validate game.json concepts and eraOrder
  const eraOrder = Array.isArray(game.eraOrder) ? game.eraOrder : null;
  check(eraOrder !== null && eraOrder.length > 0, 'game.json: eraOrder must be a non-empty array');

  const seenEraOrder = new Set();
  for (const eraId of eraOrder || []) {
    check(typeof eraId === 'string' && eraId.length > 0, 'game.json: eraOrder contains non-string entry');
    check(!seenEraOrder.has(eraId), `game.json: duplicate eraOrder entry "${eraId}"`);
    seenEraOrder.add(eraId);
  }

  const validConcepts = new Set();
  const conceptsList = Array.isArray(game.conceptProgression) ? game.conceptProgression : null;
  check(conceptsList !== null && conceptsList.length > 0, 'game.json: conceptProgression must be a non-empty array');
  for (const concept of conceptsList || []) {
    if (!isPlainObject(concept)) {
      errors.push('game.json: conceptProgression entry must be an object');
      continue;
    }
    check(typeof concept.id === 'string' && concept.id.length > 0, 'game.json: conceptProgression item missing id');
    check(!validConcepts.has(concept.id), `game.json: duplicate concept id "${concept.id}"`);
    validConcepts.add(concept.id);
  }

  // 2. Validate catalog.json unlockables
  const unlockIds = new Set();
  const unlockables = Array.isArray(catalog.unlockables) ? catalog.unlockables : null;
  check(unlockables !== null, 'catalog.json: unlockables must be an array');
  for (const item of unlockables || []) {
    if (!isPlainObject(item)) {
      errors.push('catalog.json: unlockable entry must be an object');
      continue;
    }
    check(typeof item.id === 'string' && item.id.length > 0, 'catalog.json: unlockable missing id');
    check(!unlockIds.has(item.id), `catalog.json: duplicate unlockable id "${item.id}"`);
    unlockIds.add(item.id);
    check(
      Number.isInteger(item.shardCost) && item.shardCost >= 0,
      `catalog.json: unlockable "${item.id}" has invalid shardCost`
    );
  }

  // 3. Validate eras, realms, and trials
  const seenRealmIds = new Set();
  const seenDragonIds = new Set();
  const seenTrialIds = new Set();
  const allTrials = [];
  const skillRunesByRealm = new Map();
  const coreLessonsByRealm = new Map();
  // Concepts the player has met by the time each regular lesson is solved (bonus trials are optional).
  const conceptsTaught = new Set();
  const conceptsTaughtAfter = new Map();
  let totalRealms = 0;
  let totalTrials = 0;

  for (const eraId of eraOrder || []) {
    if (typeof eraId !== 'string' || !eraId) continue;
    const eraPath = path.join(CONTENT_DIR, 'eras', `${eraId}.json`);
    check(fs.existsSync(eraPath), `Missing era file for eraOrder entry: ${path.relative(ROOT, eraPath)}`);
    if (!fs.existsSync(eraPath)) continue;

    const era = readJsonObject(eraPath);
    if (!era) continue;

    check(era.id === eraId, `${eraId}.json: era.id ("${era.id}") does not match filename`);
    const realms = Array.isArray(era.realms) ? era.realms : null;
    check(realms !== null && realms.length > 0, `${eraId}.json: realms must be a non-empty array`);

    for (const realm of realms || []) {
      if (!isPlainObject(realm)) {
        errors.push(`${eraId}.json: realm entry must be an object`);
        continue;
      }
      totalRealms += 1;
      check(typeof realm.id === 'string' && realm.id.length > 0, `${eraId}.json: realm missing id`);
      check(!seenRealmIds.has(realm.id), `Duplicate realm id "${realm.id}"`);
      seenRealmIds.add(realm.id);

      if (isPlainObject(realm.dragon) && realm.dragon.id) {
        check(!seenDragonIds.has(realm.dragon.id), `Duplicate dragon id "${realm.dragon.id}" in realm "${realm.id}"`);
        seenDragonIds.add(realm.dragon.id);
      }

      const mapPath = path.join(CONTENT_DIR, 'maps', `${realm.id}.json`);
      check(fs.existsSync(mapPath), `Missing map file for realm "${realm.id}": ${path.relative(ROOT, mapPath)}`);

      const trials = Array.isArray(realm.trials) ? realm.trials : null;
      check(trials !== null && trials.length > 0, `Realm "${realm.id}" must have at least one trial`);

      // The realm names its own boss trial. Do not infer it from the id suffix:
      // most realms run -01..-06, but the four realms added later run -01..-07,
      // so a suffix guess silently picks the second-to-last trial in those.
      const realmBossTrialId = isPlainObject(realm.cutscenes) ? realm.cutscenes.bossTrialId : undefined;
      check(
        typeof realmBossTrialId === 'string' && realmBossTrialId.length > 0,
        `Realm "${realm.id}" missing cutscenes.bossTrialId`
      );
      if (typeof realmBossTrialId === 'string' && Array.isArray(trials)) {
        check(
          trials.some((t) => isPlainObject(t) && t.id === realmBossTrialId),
          `Realm "${realm.id}" cutscenes.bossTrialId "${realmBossTrialId}" is not one of its trials`
        );
      }
      for (const trial of trials || []) {
        if (!isPlainObject(trial)) {
          errors.push(`Realm "${realm.id}": trial entry must be an object`);
          continue;
        }
        totalTrials += 1;
        check(typeof trial.id === 'string' && trial.id.length > 0, `Realm "${realm.id}": trial missing id`);
        check(!seenTrialIds.has(trial.id), `Duplicate trial id "${trial.id}"`);
        seenTrialIds.add(trial.id);

        check(typeof trial.title === 'string' && trial.title.length > 0, `Trial "${trial.id}" missing title`);
        check(typeof trial.objective === 'string' && trial.objective.length > 0, `Trial "${trial.id}" missing objective`);
        check(
          Number.isInteger(trial.shardReward) && trial.shardReward >= 0,
          `Trial "${trial.id}" has invalid shardReward`
        );
        check(
          isPlainObject(trial.hints) && typeof trial.hints.tier1_nudge === 'string',
          `Trial "${trial.id}" missing hints.tier1_nudge`
        );

        if (trial.unlockId != null) {
          check(unlockIds.has(trial.unlockId), `Trial "${trial.id}" references unknown unlockId "${trial.unlockId}"`);
        }

        const trialConcepts = Array.isArray(trial.concepts) ? trial.concepts : null;
        check(trialConcepts !== null && trialConcepts.length > 0, `Trial "${trial.id}" must specify at least one concept`);
        for (const conceptId of trialConcepts || []) {
          check(validConcepts.has(conceptId), `Trial "${trial.id}" references unknown concept "${conceptId}"`);
        }

        const trialType = trial.trialType;
        check(
          typeof trialType === 'string' && VALID_TRIAL_TYPES.has(trialType),
          `Trial "${trial.id}" missing or invalid trialType "${trialType}"`
        );
        if (trialType === 'multiple_choice') {
          const choices = Array.isArray(trial.choices) ? trial.choices : null;
          check(choices !== null && choices.length >= 2, `Multiple-choice trial "${trial.id}" needs >= 2 choices`);
          const choiceIds = new Set();
          for (const choice of choices || []) {
            if (!isPlainObject(choice) || typeof choice.id !== 'string' || choice.id.length === 0) {
              errors.push(`Multiple-choice trial "${trial.id}" has a choice without a valid string id`);
              continue;
            }
            check(!choiceIds.has(choice.id), `Multiple-choice trial "${trial.id}" has duplicate choice id "${choice.id}"`);
            choiceIds.add(choice.id);
          }
          check(
            typeof trial.correctChoiceId === 'string' && choiceIds.has(trial.correctChoiceId),
            `Multiple-choice trial "${trial.id}" correctChoiceId "${trial.correctChoiceId}" not in choices`
          );
        } else if (trialType === 'boss_battle') {
          const bb = isPlainObject(trial.bossBattle) ? trial.bossBattle : null;
          check(bb !== null, `Boss battle trial "${trial.id}" missing bossBattle object`);
          if (bb) {
            check(isPlainObject(bb.boss) && typeof bb.boss.name === 'string' && bb.boss.name.length > 0, `Boss battle "${trial.id}" missing bossBattle.boss.name`);
            check(isPlainObject(bb.boss) && typeof bb.boss.spriteKey === 'string' && bb.boss.spriteKey.length > 0, `Boss battle "${trial.id}" missing bossBattle.boss.spriteKey`);
            check(isPlainObject(bb.boss) && typeof bb.boss.introLine === 'string' && bb.boss.introLine.trim().length > 0, `Boss battle "${trial.id}" missing bossBattle.boss.introLine`);
            check(isPlainObject(bb.boss) && typeof bb.boss.defeatLine === 'string' && bb.boss.defeatLine.trim().length > 0, `Boss battle "${trial.id}" missing bossBattle.boss.defeatLine`);
            check(isPlainObject(bb.skillRecap) && Array.isArray(bb.skillRecap.items) && bb.skillRecap.items.length > 0, `Boss battle "${trial.id}" missing skillRecap.items`);
            if (isPlainObject(bb.skillRecap) && Array.isArray(bb.skillRecap.items)) {
              for (const [rIdx, item] of bb.skillRecap.items.entries()) {
                check(
                  isPlainObject(item) && typeof item.skill === 'string' && item.skill.trim().length > 0,
                  `Boss battle "${trial.id}" skillRecap.items[${rIdx}] missing non-empty skill`
                );
              }
            }
            check(Array.isArray(bb.apiDocs) && bb.apiDocs.length > 0, `Boss battle "${trial.id}" missing apiDocs`);
            const phases = Array.isArray(bb.phases) ? bb.phases : null;
            check(phases !== null && phases.length > 0, `Boss battle "${trial.id}" must have at least one phase`);
            const seenPhaseIds = new Set();
            for (const [pIdx, phase] of (phases || []).entries()) {
              const pLabel = `${trial.id}.phases[${pIdx}]`;
              if (!isPlainObject(phase)) {
                errors.push(`Boss battle ${pLabel} must be an object`);
                continue;
              }
              check(typeof phase.id === 'string' && phase.id.length > 0, `Boss battle ${pLabel} missing id`);
              check(!seenPhaseIds.has(phase.id), `Boss battle ${trial.id} duplicate phase id "${phase.id}"`);
              seenPhaseIds.add(phase.id);
              check(VALID_BOSS_MODES.has(phase.mode), `Boss battle ${pLabel} invalid mode "${phase.mode}"`);
              check(typeof phase.title === 'string' && phase.title.length > 0, `Boss battle ${pLabel} missing title`);
              check(typeof phase.objective === 'string' && phase.objective.length > 0, `Boss battle ${pLabel} missing objective`);
              check(isPlainObject(phase.starterCode), `Boss battle ${pLabel} missing starterCode`);
              if (isPlainObject(phase.starterCode)) {
                for (const tier of ['explorer', 'standard', 'challenge']) {
                  check(typeof phase.starterCode[tier] === 'string', `Boss battle ${pLabel} starterCode.${tier} must be a string`);
                }
              }
              check(typeof phase.referenceSolution === 'string' && phase.referenceSolution.trim().length > 0, `Boss battle ${pLabel} missing referenceSolution`);
              check(typeof phase.testCode === 'string' && phase.testCode.trim().length > 0, `Boss battle ${pLabel} missing testCode`);
              check(
                isPlainObject(phase.hints) &&
                  typeof phase.hints.tier1_nudge === 'string' &&
                  typeof phase.hints.tier2_pattern === 'string' &&
                  typeof phase.hints.tier3_walkthrough === 'string',
                `Boss battle ${pLabel} missing 3-tier hints`
              );
              const arena = isPlainObject(phase.arena) ? phase.arena : null;
              check(arena !== null, `Boss battle ${pLabel} missing arena`);
              if (arena) {
                check(Number.isInteger(arena.width) && arena.width >= 3, `Boss battle ${pLabel} invalid arena.width`);
                check(Number.isInteger(arena.height) && arena.height >= 3, `Boss battle ${pLabel} invalid arena.height`);
                check(Array.isArray(arena.tiles) && arena.tiles.length === arena.height, `Boss battle ${pLabel} arena.tiles row count mismatch`);
                if (Array.isArray(arena.tiles)) {
                  for (let r = 0; r < arena.tiles.length; r += 1) {
                    check(typeof arena.tiles[r] === 'string' && arena.tiles[r].length === arena.width, `Boss battle ${pLabel} arena.tiles[${r}] width mismatch`);
                  }
                }
                check(isPlainObject(arena.heroStart) && Number.isInteger(arena.heroStart.x) && Number.isInteger(arena.heroStart.y), `Boss battle ${pLabel} missing arena.heroStart`);
                check(isPlainObject(arena.bossPos) && Number.isInteger(arena.bossPos.x) && Number.isInteger(arena.bossPos.y), `Boss battle ${pLabel} missing arena.bossPos`);
              }
              if (phase.requiredConstructs !== undefined) {
                check(Array.isArray(phase.requiredConstructs), `Boss battle ${pLabel} requiredConstructs must be an array`);
                for (const tok of phase.requiredConstructs || []) {
                  check(isValidConstructToken(tok), `Boss battle ${pLabel} has invalid requiredConstructs token "${tok}"`);
                }
              }
              if (phase.variants !== undefined) {
                check(Array.isArray(phase.variants), `Boss battle ${pLabel} variants must be an array`);
                (phase.variants || []).forEach((v, vIdx) => {
                  check(isPlainObject(v), `Boss battle ${pLabel} variants[${vIdx}] must be an object`);
                });
              }
            }
          }
        } else if (VALID_TRIAL_TYPES.has(trialType)) {
          check(isPlainObject(trial.starterCode), `Trial "${trial.id}" missing starterCode object`);
          if (isPlainObject(trial.starterCode)) {
            for (const tier of ['explorer', 'standard', 'challenge']) {
              check(
                typeof trial.starterCode[tier] === 'string',
                `Trial "${trial.id}" starterCode.${tier} must be a string`
              );
            }
          }
          check(
            typeof trial.referenceSolution === 'string' && trial.referenceSolution.trim().length > 0,
            `Trial "${trial.id}" missing referenceSolution`
          );
          check(
            typeof trial.testCode === 'string' && trial.testCode.trim().length > 0,
            `Trial "${trial.id}" missing testCode`
          );
        }

        if (trial.requiredConstructs !== undefined) {
          check(
            Array.isArray(trial.requiredConstructs),
            `Trial "${trial.id}" requiredConstructs must be an array`
          );
          if (Array.isArray(trial.requiredConstructs)) {
            for (const tok of trial.requiredConstructs) {
              check(
                isValidConstructToken(tok),
                `Trial "${trial.id}" has invalid requiredConstructs token "${tok}"`
              );
            }
          }
        }

        if (trial.mockInputs !== undefined) {
          check(
            Array.isArray(trial.mockInputs) && trial.mockInputs.every((item) => typeof item === 'string'),
            `Trial "${trial.id}" mockInputs must be an array of strings`
          );
        }

        if (trial.variants !== undefined) {
          check(Array.isArray(trial.variants), `Trial "${trial.id}" variants must be an array`);
          if (Array.isArray(trial.variants)) {
            trial.variants.forEach((v, idx) => {
              check(
                isPlainObject(v) && isPlainObject(v.overrides),
                `Trial "${trial.id}" variants[${idx}] must have an overrides object`
              );
              if (isPlainObject(v) && v.mockInputs !== undefined) {
                check(
                  Array.isArray(v.mockInputs) && v.mockInputs.every((item) => typeof item === 'string'),
                  `Trial "${trial.id}" variants[${idx}].mockInputs must be an array of strings`
                );
              }
            });
          }
        }

        const isRuneTrial = typeof trial.skillRuneFor === 'string';
        // The game reads isBonus and nothing else (skillRunes.js getCoreTrials,
        // main.js getBonusTrialLockState), so a secret rune without it counts as an unsolved
        // core trial and locks itself for good. Go by the same field here.
        check(
          !trial.id.endsWith('-bonus') || trial.isBonus === true,
          `Trial "${trial.id}": a secret bonus trial needs "isBonus": true, or the game counts it as a core lesson and locks it behind itself for good`
        );
        const isBonusTrial = Boolean(trial.isBonus);
        if (!isRuneTrial && !isBonusTrial) {
          for (const c of trialConcepts || []) conceptsTaught.add(c);
          conceptsTaughtAfter.set(trial.id, new Set(conceptsTaught));
        }
        const introCode = isPlainObject(trial.introChoice) ? trial.introChoice : {};
        const teachCode = [
          trial.referenceSolution,
          trial.codeSnippet,
          introCode.codeSnippet,
          ...[...(Array.isArray(trial.choices) ? trial.choices : []), ...(Array.isArray(introCode.choices) ? introCode.choices : [])]
            .map((c) => (isPlainObject(c) ? c.code : null)),
        ].filter((c) => typeof c === 'string' && c.trim());

        allTrials.push({
          eraId,
          id: trial.id,
          trialType,
          isBoss: trial.id === realmBossTrialId,
          isBonus: Boolean(trial.isBonus),
          skillRuneFor: typeof trial.skillRuneFor === 'string' ? trial.skillRuneFor : null,
          teachCode,
          starterExplorer: isPlainObject(trial.starterCode) && typeof trial.starterCode.explorer === 'string' ? trial.starterCode.explorer : '',
          starterStandard: isPlainObject(trial.starterCode) && typeof trial.starterCode.standard === 'string' ? trial.starterCode.standard : '',
          starterChallenge: isPlainObject(trial.starterCode) && typeof trial.starterCode.challenge === 'string' ? trial.starterCode.challenge : '',
          concepts: trialConcepts || [],
          codeSnippet: typeof trial.codeSnippet === 'string' ? trial.codeSnippet : '',
          referenceSolution: typeof trial.referenceSolution === 'string' ? trial.referenceSolution : '',
          testCode: typeof trial.testCode === 'string' ? trial.testCode : '',
          requiredConstructs: Array.isArray(trial.requiredConstructs) ? trial.requiredConstructs : [],
          variants: Array.isArray(trial.variants) ? trial.variants : [],
          bossBattle: trialType === 'boss_battle' && isPlainObject(trial.bossBattle) ? trial.bossBattle : null,
          mockInputs: Array.isArray(trial.mockInputs) ? trial.mockInputs : [],
        });
      }

      // Skill Runes for this realm
      const realmTrials = (trials || []).filter(isPlainObject);
      const byId = new Map(realmTrials.map((t) => [t.id, t]));
      const runes = realmTrials.filter((t) => t.skillRuneFor !== undefined);
      skillRunesByRealm.set(realm.id, runes.map((t) => ({ id: t.id, source: t.skillRuneFor, title: t.title })));
      coreLessonsByRealm.set(
        realm.id,
        realmTrials.filter((t) => !t.isBonus && t.skillRuneFor === undefined).map((t) => t.id)
      );
      // Structure: runes come last, with mostly "write the code" runes. Rune ids are not renumbered:
      // saved progress is keyed on them, so a rune that moves to another realm keeps its id.
      const firstRuneIdx = realmTrials.findIndex((t) => t.skillRuneFor !== undefined);
      if (firstRuneIdx >= 0) {
        check(
          realmTrials.slice(firstRuneIdx).every((t) => t.skillRuneFor !== undefined),
          `Realm "${realm.id}": Skill Runes must sit together at the end of the trials list, after the bonus`
        );
      }
      const codeRunes = runes.filter((t) => t.trialType === 'code').length;
      const fixRunes = runes.filter((t) => t.trialType === 'fix_bug').length;
      check(
        codeRunes >= SKILL_RUNE_MIN_CODE && fixRunes <= SKILL_RUNE_MAX_FIX && codeRunes + fixRunes === runes.length,
        `Realm "${realm.id}" Skill Runes need at least ${SKILL_RUNE_MIN_CODE} code and at most ${SKILL_RUNE_MAX_FIX} fix_bug runes, and no other types (has ${codeRunes} code, ${fixRunes} fix_bug)`
      );
      const runeTitles = new Set();
      const otherTitles = new Set(realmTrials.filter((t) => t.skillRuneFor === undefined).map((t) => t.title));
      const bossReward = byId.get(realmBossTrialId)?.shardReward;
      check(
        runes.length === SKILL_RUNES_PER_REALM,
        `Realm "${realm.id}" has ${runes.length} Skill Runes, expected ${SKILL_RUNES_PER_REALM}`
      );
      check(
        Number.isInteger(realm.skillRunesRequired) && realm.skillRunesRequired >= 1 && realm.skillRunesRequired <= runes.length,
        `Realm "${realm.id}" skillRunesRequired must be a whole number from 1 to its Skill Rune count (${runes.length})`
      );
      for (const rune of runes) {
        const source = byId.get(rune.skillRuneFor);
        check(SKILL_RUNE_ID.test(rune.id), `Skill Rune "${rune.id}" id must end in -r<number>`);
        check(!rune.isBonus, `Skill Rune "${rune.id}" must not also be a bonus trial`);
        check(rune.id !== realmBossTrialId, `Skill Rune "${rune.id}" must not be the realm boss`);
        check(Boolean(source), `Skill Rune "${rune.id}" skillRuneFor "${rune.skillRuneFor}" is not a trial in realm "${realm.id}"`);
        // Structure
        check(
          typeof rune.title === 'string' && rune.title.startsWith(SKILL_RUNE_TITLE_PREFIX),
          `Skill Rune "${rune.id}" title must start with "${SKILL_RUNE_TITLE_PREFIX}"`
        );
        check(
          !runeTitles.has(rune.title) && !otherTitles.has(rune.title),
          `Skill Rune "${rune.id}" title "${rune.title}" repeats another title in realm "${realm.id}"`
        );
        runeTitles.add(rune.title);
        check(rune.introChoice === undefined, `Skill Rune "${rune.id}" must not have an introChoice: runes teach nothing new`);
        check(rune.unlockId === null, `Skill Rune "${rune.id}" unlockId must be null`);
        if (rune.trialType === 'code') {
          check(
            Array.isArray(rune.variants) && rune.variants.length > 0,
            `Skill Rune "${rune.id}" is a code rune and needs at least one variant so a hard-coded answer fails`
          );
        }
        if (rune.trialType === 'fix_bug') {
          check(typeof rune.bugSummary === 'string' && rune.bugSummary.trim(), `Skill Rune "${rune.id}" is a fix_bug rune and needs a bugSummary`);
        }
        const floor = SKILL_RUNE_SHARD_REWARD[eraId];
        check(
          floor === undefined || rune.shardReward === floor,
          `Skill Rune "${rune.id}" shardReward must be ${floor}, the ${eraId} drill floor`
        );
        check(
          !Number.isInteger(bossReward) || rune.shardReward < bossReward,
          `Skill Rune "${rune.id}" must pay less than the realm boss (${bossReward})`
        );
        if (source) {
          check(
            source.id !== realmBossTrialId && !source.isBonus && source.skillRuneFor === undefined,
            `Skill Rune "${rune.id}" must repeat a regular lesson, not "${source.id}"`
          );
          // Realm fit: practise the source lesson's skill, using only concepts taught so far
          const runeConcepts = Array.isArray(rune.concepts) ? rune.concepts : [];
          const sourceConcepts = new Set(Array.isArray(source.concepts) ? source.concepts : []);
          check(
            runeConcepts.some((c) => sourceConcepts.has(c)),
            `Skill Rune "${rune.id}" must share at least one concept with the lesson it repeats ("${source.id}": ${[...sourceConcepts].join(', ')})`
          );
          const taught = conceptsTaughtAfter.get(source.id) || new Set();
          const untaught = runeConcepts.filter((c) => !taught.has(c));
          check(
            untaught.length === 0,
            `Skill Rune "${rune.id}" tags concepts not taught by the time "${source.id}" is solved: ${untaught.join(', ')}`
          );
          check(
            realmTrials.indexOf(source) < realmTrials.indexOf(rune),
            `Skill Rune "${rune.id}" must come after the lesson it repeats ("${source.id}") in the trials list`
          );
        }
      }
    }
  }

  // Check for orphan era files not listed in game.eraOrder (allow status: "preview" eras whose
  // rendering engine and maps exist ahead of lesson plans, and still validate their realms & maps).
  const erasDir = path.join(CONTENT_DIR, 'eras');
  for (const file of fs.readdirSync(erasDir).filter((f) => f.endsWith('.json')).sort()) {
    const eraId = file.replace(/\.json$/, '');
    if (seenEraOrder.has(eraId)) continue;
    const previewEra = readJsonObject(path.join(erasDir, file));
    if (previewEra && previewEra.status === 'preview') {
      check(previewEra.id === eraId, `${eraId}.json: era.id ("${previewEra.id}") does not match filename`);
      const previewRealms = Array.isArray(previewEra.realms) ? previewEra.realms : [];
      check(previewRealms.length > 0, `${eraId}.json: preview era must define at least one realm`);
      for (const realm of previewRealms) {
        if (!isPlainObject(realm) || typeof realm.id !== 'string' || !realm.id) {
          errors.push(`${eraId}.json: preview realm missing valid id`);
          continue;
        }
        check(!seenRealmIds.has(realm.id), `Duplicate realm id "${realm.id}"`);
        seenRealmIds.add(realm.id);
        if (isPlainObject(realm.dragon) && realm.dragon.id) {
          check(!seenDragonIds.has(realm.dragon.id), `Duplicate dragon id "${realm.dragon.id}" in realm "${realm.id}"`);
          seenDragonIds.add(realm.dragon.id);
        }
        const mapPath = path.join(CONTENT_DIR, 'maps', `${realm.id}.json`);
        check(fs.existsSync(mapPath), `Missing map file for preview realm "${realm.id}": ${path.relative(ROOT, mapPath)}`);
      }
      continue;
    }
    check(false, `Orphan era file not in game.json eraOrder: content/eras/${file}`);
  }

  // 4. Verify catalog unlockables reference valid realms and eras
  for (const item of unlockables || []) {
    if (!isPlainObject(item)) continue;
    if (item.eraId) {
      check(seenEraOrder.has(item.eraId), `catalog.json: unlockable "${item.id}" references unknown eraId "${item.eraId}"`);
    }
    if (item.unlockRealmId) {
      check(
        seenRealmIds.has(item.unlockRealmId),
        `catalog.json: unlockable "${item.id}" references unknown unlockRealmId "${item.unlockRealmId}"`
      );
    }
  }

  // 5. Validate all map files in content/maps/
  const mapsDir = path.join(CONTENT_DIR, 'maps');
  const mapFiles = fs
    .readdirSync(mapsDir)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .sort();

  // A save records an opened chest and a found easter egg by id alone, with no realm beside it,
  // so two realms sharing an id share the loot: open one and the other counts as opened too.
  // Copying or mirroring a map is exactly how that happens.
  const lootOwner = new Map();
  for (const file of mapFiles) {
    const expectedRealmId = file.replace(/\.json$/, '');
    check(seenRealmIds.has(expectedRealmId), `Orphan map file with no matching realm: content/maps/${file}`);

    const map = readJsonObject(path.join(mapsDir, file));
    if (!map) continue;
    check(map.realmId === expectedRealmId, `Map ${file}: realmId ("${map.realmId}") does not match filename`);
    check(Number.isInteger(map.width) && map.width > 0, `Map ${file}: invalid width`);
    check(Number.isInteger(map.height) && map.height > 0, `Map ${file}: invalid height`);
    check(
      isPlainObject(map.spawn) && Number.isInteger(map.spawn.x) && Number.isInteger(map.spawn.y),
      `Map ${file}: missing integer spawn`
    );
    const spawnInBounds =
      isPlainObject(map.spawn) &&
      Number.isInteger(map.width) &&
      Number.isInteger(map.height) &&
      map.spawn.x >= 0 &&
      map.spawn.x < map.width &&
      map.spawn.y >= 0 &&
      map.spawn.y < map.height;
    if (isPlainObject(map.spawn) && Number.isInteger(map.width) && Number.isInteger(map.height)) {
      check(
        spawnInBounds,
        `Map ${file}: spawn (${map.spawn.x}, ${map.spawn.y}) out of bounds ${map.width}x${map.height}`
      );
    }

    const layers = isPlainObject(map.layers) ? map.layers : null;
    check(layers !== null, `Map ${file}: missing layers object`);
    for (const layerName of ['ground', 'decor', 'collision']) {
      const layer = layers?.[layerName];
      check(Array.isArray(layer), `Map ${file}: missing layers.${layerName}`);
      if (Array.isArray(layer)) {
        check(
          layer.length === map.height,
          `Map ${file}: layers.${layerName} has ${layer.length} rows, expected ${map.height}`
        );
        for (let r = 0; r < layer.length; r += 1) {
          if (!Array.isArray(layer[r]) || layer[r].length !== map.width) {
            errors.push(
              `Map ${file}: layers.${layerName}[${r}] has length ${layer[r]?.length}, expected ${map.width}`
            );
            break;
          }
          if (layerName === 'collision') {
            const invalidCell = layer[r].find((v) => v !== 0 && v !== 1);
            if (invalidCell !== undefined) {
              errors.push(`Map ${file}: layers.collision[${r}] contains non-binary value ${JSON.stringify(invalidCell)}`);
              break;
            }
          }
        }
      }
    }

    // Skill Rune markers: one per rune, gated on the lesson it repeats, on a free walkable tile
    const runeEntities = (Array.isArray(map.entities) ? map.entities : []).filter(
      (e) => isPlainObject(e) && e.type === 'skill_rune'
    );
    const expectedRunes = skillRunesByRealm.get(expectedRealmId) || [];
    for (const rune of expectedRunes) {
      const markers = runeEntities.filter((e) => e.refId === rune.id);
      check(markers.length === 1, `Map ${file}: Skill Rune "${rune.id}" needs exactly one skill_rune marker (found ${markers.length})`);
      const m = markers[0];
      if (!m) continue;
      check(
        m.requiredTrialId === rune.source,
        `Map ${file}: Skill Rune marker "${m.id}" must have requiredTrialId "${rune.source}"`
      );
      check(m.label === rune.title, `Map ${file}: Skill Rune marker "${m.id}" label must copy the trial title`);
      const row = Array.isArray(layers?.collision) ? layers.collision[m.y] : null;
      check(Array.isArray(row) && row[m.x] === 0, `Map ${file}: Skill Rune marker "${m.id}" sits on a blocked tile`);
      const sharing = (map.entities || []).filter((e) => isPlainObject(e) && e !== m && e.x === m.x && e.y === m.y);
      check(sharing.length === 0, `Map ${file}: Skill Rune marker "${m.id}" shares its tile with "${sharing[0]?.id}"`);

      // Realm fit on the map: near its lesson, clear of the arrival spot and other markers, and reachable
      const sourceMarker = (map.entities || []).find((e) => isPlainObject(e) && e.type === 'trial' && e.refId === rune.source);
      check(Boolean(sourceMarker), `Map ${file}: no trial marker for "${rune.source}", the lesson Skill Rune "${rune.id}" repeats`);
      if (sourceMarker) {
        const d = Math.hypot(m.x - sourceMarker.x, m.y - sourceMarker.y);
        check(
          d <= SKILL_RUNE_MAX_TILES_FROM_SOURCE,
          `Map ${file}: Skill Rune marker "${m.id}" is ${d.toFixed(1)} tiles from its lesson's marker (max ${SKILL_RUNE_MAX_TILES_FROM_SOURCE})`
        );
      }
      if (isPlainObject(map.spawn)) {
        const ds = Math.hypot(m.x - map.spawn.x, m.y - map.spawn.y);
        check(
          ds >= SKILL_RUNE_MIN_TILES_FROM_SPAWN,
          `Map ${file}: Skill Rune marker "${m.id}" is ${ds.toFixed(1)} tiles from spawn (min ${SKILL_RUNE_MIN_TILES_FROM_SPAWN}), so a new player would meet it before their first lesson`
        );
      }
      const crowd = (map.entities || []).find(
        (e) => isPlainObject(e) && e !== m && Math.hypot(e.x - m.x, e.y - m.y) < SKILL_RUNE_MIN_TILES_FROM_OTHERS
      );
      check(
        !crowd,
        `Map ${file}: Skill Rune marker "${m.id}" is within ${SKILL_RUNE_MIN_TILES_FROM_OTHERS} tiles of "${crowd?.id}"`
      );
      const core = coreLessonsByRealm.get(expectedRealmId) || [];
      const k = core.indexOf(rune.source);
      if (k >= 0 && isPlainObject(map.spawn) && Array.isArray(layers?.collision)) {
        const reach = reachableTiles(map, new Set(core.slice(0, k + 1)));
        check(
          reach.has(`${m.x},${m.y}`),
          `Map ${file}: Skill Rune marker "${m.id}" cannot be reached once the lessons up to "${rune.source}" are solved`
        );
      }
    }
    for (const e of runeEntities) {
      check(
        expectedRunes.some((r) => r.id === e.refId),
        `Map ${file}: skill_rune marker "${e.id}" points at "${e.refId}", which is not a Skill Rune in this realm`
      );
    }

    if (spawnInBounds && Array.isArray(layers?.collision) && Array.isArray(layers.collision[map.spawn.y])) {
      check(
        layers.collision[map.spawn.y][map.spawn.x] === 0,
        `Map ${file}: spawn (${map.spawn.x}, ${map.spawn.y}) is blocked by collision tile`
      );
    }

    // The gate chain. A trial marker's dynamicTiles open the ground the next one stands on, and the
    // last one opens the route to the dragon's vault, so a marker that loses its dynamicTiles shuts
    // the realm for good. Walk the chain: every marker, the vault, the bonus and both portals must be
    // reachable from spawn once the trials they wait on are solved.
    for (const e of map.entities || []) {
      if (!isPlainObject(e) || (e.type !== 'chest' && e.type !== 'easter_egg')) continue;
      const prev = lootOwner.get(e.id);
      check(
        prev === undefined,
        `Map ${file}: ${e.type} "${e.id}" already belongs to ${prev}, and a save keys loot on the id alone, so opening one would count for both`
      );
      if (prev === undefined) lootOwner.set(e.id, file);
    }

    if (spawnInBounds && Array.isArray(layers?.collision)) {
      const core = coreLessonsByRealm.get(expectedRealmId) || [];
      const reachCache = new Map();
      const reachAfter = (n) => {
        if (!reachCache.has(n)) reachCache.set(n, reachableTiles(map, new Set(core.slice(0, n))));
        return reachCache.get(n);
      };
      // Standing beside something is enough to use it: world.js takes the nearest within 1.85 tiles.
      const withinReach = (reach, e) => {
        for (let dx = -1; dx <= 1; dx += 1) {
          for (let dy = -1; dy <= 1; dy += 1) {
            if (reach.has(`${e.x + dx},${e.y + dy}`)) return true;
          }
        }
        return false;
      };
      for (const e of map.entities || []) {
        if (!isPlainObject(e) || !Number.isInteger(e.x) || !Number.isInteger(e.y)) continue;
        if (!GATED_ENTITY_TYPES.has(e.type)) continue;
        const own = e.type === 'trial' ? core.indexOf(e.refId) : -1;
        let n;
        if (own >= 0) {
          n = own;
        } else {
          const req = core.indexOf(e.requiredTrialId);
          n = e.requiredTrialId ? (req < 0 ? core.length : req + 1) : 0;
        }
        check(
          withinReach(reachAfter(n), e),
          `Map ${file}: ${e.type} "${e.id}" at (${e.x}, ${e.y}) cannot be walked to ${
            n === 0 ? 'on arrival' : `once "${core[n - 1]}" is solved`
          }, so the realm cannot be finished: a gate on the way to it is missing its dynamicTiles`
        );
      }

      // Two things the hero can use must not share a tile. world.js picks the nearest with a strict
      // "<", so whichever is listed first always wins and the other can never be used at all.
      const byTile = new Map();
      for (const e of map.entities || []) {
        if (!isPlainObject(e) || !Number.isInteger(e.x) || !Number.isInteger(e.y)) continue;
        const key = `${e.x},${e.y}`;
        if (byTile.has(key)) {
          errors.push(
            `Map ${file}: "${e.id}" shares tile (${e.x}, ${e.y}) with "${byTile.get(key)}", which is ` +
              'listed first and always wins the nearest-entity pick, so "' +
              `${e.id}" can never be used`
          );
        } else {
          byTile.set(key, e.id);
        }
      }
    }
  }

  // 6. Execute coding trial referenceSolutions against testCode + requiredConstructs + variants, cross-check AST concepts, and check boss/bonus debuts in python3
  let passedCoding = 0;
  let totalCoding = 0;
  let cheatPassed = [];
  if (allTrials.length > 0) {
    const pyScript = `
import ast, contextlib, copy, io, json, math, sys
payload = json.loads(sys.stdin.read())
trials = payload["trials"]
check_cheats = payload.get("checkCheats", False)
errs = []
passed = 0
coding = 0
cheat_passed = []
seen_features = set()
seen_after = {}
fine_seen = set()
fine_after = {}
MAX_STARTER_STEPS = 25000

class _StepLimitExceeded(Exception):
    pass

def _exec_guarded(code_obj, ns, max_steps=None):
    if not max_steps:
        exec(code_obj, ns)
        return
    steps = [0]
    prev_trace = sys.gettrace()
    def _tracer(frame, event, arg):
        if event == "line":
            steps[0] += 1
            if steps[0] > max_steps:
                raise _StepLimitExceeded(f"Exceeded {max_steps} execution steps")
        return _tracer
    sys.settrace(_tracer)
    try:
        exec(code_obj, ns)
    finally:
        sys.settrace(prev_trace)

def fine_features(code):
    """Every Python building block a piece of code uses: statement and value kinds, operators,
    built-in commands and actions. Names the code defines itself (its own functions, classes,
    and class actions) are not new pieces to the player."""
    try:
        tree = ast.parse(code or "")
    except SyntaxError:
        return set()
    own = {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.ClassDef))}
    f = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and (
            (isinstance(n.func, ast.Name) and n.func.id in own) or (isinstance(n.func, ast.Attribute) and n.func.attr in own)
        ):
            f.add("Call")
            continue
        name = type(n).__name__
        if name in ("Module", "Expr", "Load", "Store", "Del", "Name"):
            continue
        f.add(name)
        if isinstance(n, (ast.BinOp, ast.AugAssign, ast.BoolOp, ast.UnaryOp)):
            f.add("op:" + type(n.op).__name__)
        elif isinstance(n, ast.Compare):
            for o in n.ops:
                f.add("op:" + type(o).__name__)
        elif isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name):
                f.add("call:" + n.func.id)
            elif isinstance(n.func, ast.Attribute):
                f.add("method:" + n.func.attr)
        elif isinstance(n, ast.Constant):
            f.add("const:" + type(n.value).__name__)
    return f

def fine_teach(t):
    out = set()
    for c in t.get("teachCode") or []:
        out |= fine_features(c)
    return out

def _calls(tree, names):
    for n in ast.walk(tree):
        if isinstance(n, ast.Call):
            f = n.func
            if isinstance(f, ast.Name) and f.id in names: return True
            if isinstance(f, ast.Attribute) and f.attr in names: return True
    return False

def _has(tree, types):
    return any(isinstance(n, types) for n in ast.walk(tree))

def _nested_loop(tree):
    for n in ast.walk(tree):
        if isinstance(n, (ast.For, ast.While)):
            for d in ast.walk(n):
                if d is not n and isinstance(d, (ast.For, ast.While)): return True
    return False

def _nested_dict(tree):
    for n in ast.walk(tree):
        if isinstance(n, ast.Dict) and any(isinstance(v, ast.Dict) for v in n.values): return True
        if isinstance(n, ast.Subscript) and isinstance(n.value, ast.Subscript): return True
    return False

CONCEPT_SIGNATURES = {
    "while_loops":            lambda t: _has(t, ast.While),
    "for_loops":              lambda t: _has(t, (ast.For, ast.comprehension)),
    "list_iteration":         lambda t: _has(t, (ast.For, ast.comprehension)),
    "nested_loops":           _nested_loop,
    "functions_def":          lambda t: _has(t, ast.FunctionDef),
    "functions_return":       lambda t: any(isinstance(n, ast.Return) and n.value is not None for n in ast.walk(t)),
    "classes_intro":          lambda t: _has(t, ast.ClassDef),
    "class_inheritance":      lambda t: any(isinstance(n, ast.ClassDef) and n.bases for n in ast.walk(t)),
    "lists":                  lambda t: _has(t, (ast.List, ast.ListComp)) or _calls(t, {"list", "sorted", "split"}),
    "list_comprehensions":    lambda t: _has(t, ast.ListComp),
    "generator_expressions":  lambda t: _has(t, ast.GeneratorExp),
    "dictionaries":           lambda t: _has(t, (ast.Dict, ast.DictComp)) or _calls(t, {"dict"}),
    "dict_iteration":         lambda t: _calls(t, {"items", "keys", "values"}),
    "dictionaries_nested":    _nested_dict,
    "sets":                   lambda t: _has(t, (ast.Set, ast.SetComp)) or _calls(t, {"set", "frozenset"}),
    "tuples":                 lambda t: _has(t, ast.Tuple) or _calls(t, {"tuple", "zip", "enumerate", "divmod"}),
    "error_handling":         lambda t: _has(t, (ast.Try, ast.Raise, ast.Assert)),
    "f_strings":              lambda t: _has(t, ast.JoinedStr),
    "range_function":         lambda t: _calls(t, {"range"}),
    "conditionals_if":        lambda t: _has(t, (ast.If, ast.IfExp)),
    "conditionals_elif_else": lambda t: any(isinstance(n, ast.If) and n.orelse for n in ast.walk(t)),
    "sorting_lambdas":        lambda t: _has(t, ast.Lambda) or _calls(t, {"sorted", "sort"}),
    "type_conversion":        lambda t: _calls(t, {"int", "str", "float", "bool"}),
}

def concept_backed(concept, code):
    sig = CONCEPT_SIGNATURES.get(concept)
    if sig is None or not (code or "").strip():
        return True
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return True
    return bool(sig(tree))

def extract_features(code):
    feats = set()
    if not code.strip():
        return feats
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return feats
    for n in ast.walk(tree):
        if isinstance(n, ast.If):
            feats.add("if")
            if n.orelse:
                if len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If):
                    feats.add("elif")
                else:
                    feats.add("else")
        elif isinstance(n, ast.For): feats.add("for")
        elif isinstance(n, ast.While): feats.add("while")
        elif isinstance(n, ast.FunctionDef): feats.add("def")
        elif isinstance(n, ast.ClassDef): feats.add("class")
        elif isinstance(n, ast.Try): feats.add("try")
        elif isinstance(n, ast.Pass): feats.add("pass")
        elif isinstance(n, ast.Constant) and isinstance(n.value, bool): feats.add("bool_literal")
        elif isinstance(n, ast.Call):
            if isinstance(n.func, ast.Name) and n.func.id in ("len", "range", "str", "int", "float", "print", "say", "shout", "enumerate", "input"):
                feats.add(f"builtin:{n.func.id}")
            elif isinstance(n.func, ast.Attribute) and n.func.attr in ("upper", "lower", "strip", "values", "items", "keys", "split", "replace", "append", "get"):
                feats.add(f"method:.{n.func.attr}()")
    return feats

def shout_fn(*args, **kwargs):
    print(*(a.upper() if isinstance(a, str) else a for a in args), **kwargs)

def has_single_construct(tree, token):
    if token.startswith("call:"):
        target = token[5:]
        return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == target for n in ast.walk(tree))
    if token.startswith("method_call:"):
        target = token[12:]
        return any(isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute) and n.func.attr == target for n in ast.walk(tree))
    if token == "str_call": return has_single_construct(tree, "call:str")
    if token == "int_call": return has_single_construct(tree, "call:int")
    if token == "float_call": return has_single_construct(tree, "call:float")
    for n in ast.walk(tree):
        if token == "if" and isinstance(n, ast.If): return True
        elif token == "elif" and isinstance(n, ast.If) and len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If): return True
        elif token == "else" and isinstance(n, ast.If) and n.orelse and not (len(n.orelse) == 1 and isinstance(n.orelse[0], ast.If)): return True
        elif token == "for" and isinstance(n, ast.For): return True
        elif token == "while" and isinstance(n, ast.While): return True
        elif token == "while_true" and isinstance(n, ast.While) and isinstance(n.test, ast.Constant) and n.test.value is True: return True
        elif token == "break" and isinstance(n, ast.Break): return True
        elif token == "continue" and isinstance(n, ast.Continue): return True
        elif token == "def" and isinstance(n, ast.FunctionDef): return True
        elif token == "return" and isinstance(n, ast.Return): return True
        elif token == "class" and isinstance(n, ast.ClassDef): return True
        elif token == "try" and isinstance(n, ast.Try): return True
        elif token == "except" and isinstance(n, ast.ExceptHandler): return True
        elif token == "with" and isinstance(n, ast.With): return True
        elif token == "list_comp" and isinstance(n, ast.ListComp): return True
        elif token == "gen_exp" and isinstance(n, ast.GeneratorExp): return True
        elif token == "lambda" and isinstance(n, ast.Lambda): return True
        elif token == "str_concat" and ((isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add)) or (isinstance(n, ast.AugAssign) and isinstance(n.op, ast.Add))): return True
        elif token == "aug_assign" and isinstance(n, ast.AugAssign): return True
        elif token == "assign" and isinstance(n, (ast.Assign, ast.AnnAssign, ast.AugAssign)): return True
        elif token == "compare" and isinstance(n, ast.Compare): return True
        elif token == "bool_op" and (isinstance(n, ast.BoolOp) or (isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not))): return True
        elif token == "in_op" and isinstance(n, ast.Compare) and any(isinstance(op, (ast.In, ast.NotIn)) for op in n.ops): return True
        elif token == "math_op" and ((isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow))) or (isinstance(n, ast.AugAssign) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)))): return True
        elif token == "fstring" and isinstance(n, ast.JoinedStr): return True
        elif token == "self_attr" and isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "self": return True
        elif token == "list" and (isinstance(n, (ast.List, ast.ListComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "list")): return True
        elif token == "dict" and (isinstance(n, (ast.Dict, ast.DictComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "dict")): return True
        elif token == "tuple" and (isinstance(n, ast.Tuple) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "tuple")): return True
        elif token == "set" and (isinstance(n, (ast.Set, ast.SetComp)) or (isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == "set")): return True
        elif token == "slice" and isinstance(n, ast.Subscript) and isinstance(n.slice, ast.Slice): return True
        elif token == "subscript" and isinstance(n, ast.Subscript): return True
        elif token == "none" and isinstance(n, ast.Constant) and n.value is None: return True
        elif token == "bool" and isinstance(n, ast.Constant) and isinstance(n.value, bool): return True
    return False

def check_constructs(code, required):
    if not required:
        return []
    tree = ast.parse(code)
    missing = []
    for req in required:
        parts = [p.strip() for p in req.split("|") if p.strip()]
        if parts and not any(has_single_construct(tree, p) for p in parts):
            missing.append(req)
    return missing

def rewrite_overrides(code, overrides):
    tree = ast.parse(code)
    replaced = set()
    for stmt in tree.body:
        if isinstance(stmt, ast.Assign) and len(stmt.targets) == 1 and isinstance(stmt.targets[0], ast.Name):
            var_name = stmt.targets[0].id
            if var_name in overrides and var_name not in replaced:
                stmt.value = ast.parse(repr(overrides[var_name]), mode="eval").body
                replaced.add(var_name)
    ast.fix_missing_locations(tree)
    return compile(tree, "<variant>", "exec")

def values_match(actual, expected):
    if isinstance(actual, float) and isinstance(expected, (int, float)) and not isinstance(expected, bool):
        return math.isclose(actual, float(expected), rel_tol=1e-6, abs_tol=1e-6)
    if isinstance(expected, float) and isinstance(actual, (int, float)) and not isinstance(actual, bool):
        return math.isclose(float(actual), expected, rel_tol=1e-6, abs_tol=1e-6)
    return actual == expected

def make_mock_input(values):
    queue = [str(v) for v in values]
    def _mock_input(prompt=""):
        if not queue:
            raise EOFError(
                "Your spell called input() again after every input line was already read! Check your loop stopping rule (like breaking on 'STOP' or 'END')."
            )
        return queue.pop(0)
    return _mock_input

def run_trial_code(code, test_code, required, variants, mock_inputs=None, max_steps=None):
    missing = check_constructs(code, required)
    if missing:
        return False, f"Missing required constructs: {missing}", {}
    ns = {"say": print, "shout": shout_fn}
    if isinstance(mock_inputs, list) and len(mock_inputs) > 0:
        ns["input"] = make_mock_input(mock_inputs)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        _exec_guarded(compile(code, "<student>", "exec"), ns, max_steps)
    ns["OUTPUT"] = buf.getvalue()
    exec(compile(test_code, "<test>", "exec"), ns)
    for idx, v in enumerate(variants or []):
        overrides = v.get("overrides", {})
        if not isinstance(overrides, dict):
            overrides = {}
        v_mock_inputs = None
        overrides_for_vars = overrides
        if isinstance(v.get("mockInputs"), list):
            v_mock_inputs = v.get("mockInputs")
        elif isinstance(overrides.get("mockInputs"), list):
            v_mock_inputs = overrides.get("mockInputs")
            overrides_for_vars = {k: val for k, val in overrides.items() if k != "mockInputs"}
        elif isinstance(mock_inputs, list) and len(mock_inputs) > 0:
            v_mock_inputs = mock_inputs
        v_ns = {"say": print, "shout": shout_fn}
        if isinstance(v_mock_inputs, list):
            v_ns["input"] = make_mock_input(v_mock_inputs)
        v_ns.update(copy.deepcopy(overrides_for_vars))
        v_buf = io.StringIO()
        compiled = rewrite_overrides(code, overrides_for_vars)
        with contextlib.redirect_stdout(v_buf):
            _exec_guarded(compiled, v_ns, max_steps)
        v_out = v_buf.getvalue().strip()
        v_ns["OUTPUT"] = v_buf.getvalue()
        if "expectOutput" in v and v["expectOutput"] is not None:
            if v_out != str(v["expectOutput"]).strip():
                return False, f"Variant[{idx}] output mismatch: expected {v['expectOutput']!r}, got {v_out!r}", ns
        if "expectVars" in v and v["expectVars"]:
            for k, expected_val in v["expectVars"].items():
                if k not in v_ns or not values_match(v_ns[k], expected_val):
                    return False, f"Variant[{idx}] var {k!r} mismatch: expected {expected_val!r}, got {v_ns.get(k)!r}", ns
        if v.get("testCode"):
            exec(compile(v["testCode"], f"<variant_{idx}>", "exec"), v_ns)
    return True, None, ns

def build_arena_env(arena_cfg, extra_env=None):
    tiles = list(arena_cfg.get("tiles") or [])
    height = len(tiles)
    width = len(tiles[0]) if height > 0 else 0
    hero_start = arena_cfg.get("heroStart") or {"x": 0, "y": 0}
    boss_pos = arena_cfg.get("bossPos") or {"x": width - 1, "y": 0}
    cast_pad = arena_cfg.get("castPad")
    switches_list = list(arena_cfg.get("switches") or [])
    hazards_list = list(arena_cfg.get("hazards") or [])
    shield_val = arena_cfg.get("shield")
    rune_val = arena_cfg.get("rune")

    switch_by_pos = {(int(s["x"]), int(s["y"])): s.get("id", f"sw_{i}") for i, s in enumerate(switches_list)}
    hazard_by_pos = {(int(h["x"]), int(h["y"])): h.get("kind", "hazard") for h in hazards_list}
    dirs = {"up": (0, -1), "down": (0, 1), "left": (-1, 0), "right": (1, 0)}

    state = {
        "x": int(hero_start.get("x", 0)),
        "y": int(hero_start.get("y", 0)),
        "switches": [],
        "spells": [],
        "spellsOnPad": [],
        "bumps": 0,
        "hazardsHit": 0,
        "steps": 0,
        "actions": [],
    }
    MAX_STEPS = 120

    def tile_at(x, y):
        if y < 0 or y >= height or x < 0 or x >= width:
            return "#"
        return tiles[y][x]

    def is_hazard_pos(x, y):
        return tile_at(x, y) == "H" or (x, y) in hazard_by_pos

    def is_blocked_pos(x, y):
        t = tile_at(x, y)
        if t in ("#", "B", "D"):
            return True
        if x == int(boss_pos.get("x", -1)) and y == int(boss_pos.get("y", -1)):
            return True
        return False

    def bump_step():
        state["steps"] += 1
        if state["steps"] > MAX_STEPS:
            raise RuntimeError("Too many arena actions! Check your loop so your hero does not move forever.")

    def do_move(d):
        bump_step()
        dx, dy = dirs[d]
        hx, hy = state["x"], state["y"]
        nx, ny = hx + dx, hy + dy
        if is_blocked_pos(nx, ny):
            state["bumps"] += 1
            state["actions"].append({"type": "bump", "dir": d, "x": hx, "y": hy, "tx": nx, "ty": ny})
            return False
        if is_hazard_pos(nx, ny):
            state["hazardsHit"] += 1
            state["actions"].append({"type": "hazard", "dir": d, "x": hx, "y": hy, "tx": nx, "ty": ny, "kind": hazard_by_pos.get((nx, ny), "hazard")})
            return False
        state["x"], state["y"] = nx, ny
        state["actions"].append({"type": "move", "dir": d, "from": [hx, hy], "to": [nx, ny]})
        return True

    def parse_dir(direction):
        if not isinstance(direction, str):
            raise TypeError('Direction must be text like "up", "down", "left", or "right"')
        key = direction.strip().lower()
        if key not in dirs:
            raise ValueError(f'Unknown direction "{direction}". Use "up", "down", "left", or "right".')
        return key

    def can_move(direction):
        key = parse_dir(direction)
        dx, dy = dirs[key]
        return not is_blocked_pos(state["x"] + dx, state["y"] + dy)

    def is_hazard(direction):
        key = parse_dir(direction)
        dx, dy = dirs[key]
        return is_hazard_pos(state["x"] + dx, state["y"] + dy)

    def interact():
        bump_step()
        pos = (state["x"], state["y"])
        hit = False
        sw_id = None
        if pos in switch_by_pos:
            sw_id = switch_by_pos[pos]
            hit = True
        elif tile_at(pos[0], pos[1]) == "S":
            sw_id = f"sw_{pos[0]}_{pos[1]}"
            hit = True
        if hit and sw_id not in state["switches"]:
            state["switches"].append(sw_id)
        state["actions"].append({"type": "interact", "x": pos[0], "y": pos[1], "hit": hit, "switchId": sw_id})
        return hit

    def cast_spell(value):
        bump_step()
        on_pad = True
        if isinstance(cast_pad, dict):
            on_pad = (state["x"] == int(cast_pad.get("x", -1)) and state["y"] == int(cast_pad.get("y", -1)))
        state["spells"].append(value)
        if on_pad:
            state["spellsOnPad"].append(value)
        state["actions"].append({"type": "spell", "x": state["x"], "y": state["y"], "value": value, "onPad": on_pad})
        return value

    def at_goal():
        pos = (state["x"], state["y"])
        if pos in switch_by_pos or tile_at(pos[0], pos[1]) in ("S", "G"):
            return True
        if isinstance(cast_pad, dict) and pos[0] == int(cast_pad.get("x", -1)) and pos[1] == int(cast_pad.get("y", -1)):
            return True
        return False

    def read_boss_shield():
        return copy.deepcopy(shield_val)

    def scan_rune():
        return copy.deepcopy(rune_val)

    ns = {
        "say": print,
        "shout": shout_fn,
        "move_up": lambda: do_move("up"),
        "move_down": lambda: do_move("down"),
        "move_left": lambda: do_move("left"),
        "move_right": lambda: do_move("right"),
        "interact": interact,
        "cast_spell": cast_spell,
        "can_move": can_move,
        "is_hazard": is_hazard,
        "at_goal": at_goal,
        "read_boss_shield": read_boss_shield,
        "scan_rune": scan_rune,
    }
    if isinstance(arena_cfg.get("envVars"), dict):
        ns.update(copy.deepcopy(arena_cfg["envVars"]))
    if isinstance(extra_env, dict):
        ns.update(copy.deepcopy(extra_env))

    def finalize_arena():
        on_pad = True
        if isinstance(cast_pad, dict):
            on_pad = (state["x"] == int(cast_pad.get("x", -1)) and state["y"] == int(cast_pad.get("y", -1)))
        return {
            "hero": {"x": state["x"], "y": state["y"]},
            "switches": list(state["switches"]),
            "allSwitches": len(switches_list),
            "spells": list(state["spells"]),
            "spellsOnPad": list(state["spellsOnPad"]),
            "bumps": state["bumps"],
            "hazardsHit": state["hazardsHit"],
            "steps": state["steps"],
            "onCastPad": on_pad,
            "actions": list(state["actions"]),
        }

    return ns, finalize_arena

def run_boss_phase(code, phase):
    required = phase.get("requiredConstructs") or []
    missing = check_constructs(code, required)
    if missing:
        return False, f"Missing required constructs: {missing}"
    arena_cfg = copy.deepcopy(phase.get("arena") or {})
    ns, finalize = build_arena_env(arena_cfg)
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        exec(compile(code, "<student>", "exec"), ns)
    ns["OUTPUT"] = buf.getvalue()
    arena_out = finalize()
    ns["ARENA"] = arena_out
    ns["ACTIONS"] = arena_out["actions"]
    exec(compile(phase.get("testCode") or "", "<test>", "exec"), ns)

    for idx, v in enumerate(phase.get("variants") or []):
        overrides = v.get("overrides") or {}
        v_arena = copy.deepcopy(arena_cfg)
        if isinstance(v.get("arena"), dict):
            v_arena.update(copy.deepcopy(v["arena"]))
        v_ns, v_finalize = build_arena_env(v_arena, v.get("envVars"))
        v_ns.update(copy.deepcopy(overrides))
        v_buf = io.StringIO()
        compiled = rewrite_overrides(code, overrides) if overrides else compile(code, f"<variant_{idx}>", "exec")
        with contextlib.redirect_stdout(v_buf):
            exec(compiled, v_ns)
        v_out = v_buf.getvalue().strip()
        v_ns["OUTPUT"] = v_buf.getvalue()
        v_arena_out = v_finalize()
        v_ns["ARENA"] = v_arena_out
        v_ns["ACTIONS"] = v_arena_out["actions"]
        if "expectOutput" in v and v["expectOutput"] is not None:
            if v_out != str(v["expectOutput"]).strip():
                return False, f"Variant[{idx}] output mismatch: expected {v['expectOutput']!r}, got {v_out!r}"
        if "expectVars" in v and v["expectVars"]:
            for k, expected_val in v["expectVars"].items():
                if k not in v_ns or not values_match(v_ns[k], expected_val):
                    return False, f"Variant[{idx}] var {k!r} mismatch: expected {expected_val!r}, got {v_ns.get(k)!r}"
        v_test = v.get("testCode") or phase.get("testCode") or ""
        if v_test.strip():
            exec(compile(v_test, f"<variant_{idx}_test>", "exec"), v_ns)
    return True, None

for t in trials:
    tid = f"{t['eraId']}/{t['id']}"
    if t["trialType"] == "boss_battle" and t.get("bossBattle"):
        phases = t["bossBattle"].get("phases") or []
        all_phase_feats = set()
        for p_idx, phase in enumerate(phases):
            pid = f"{tid}[{phase.get('id', p_idx)}]"
            p_code = phase.get("referenceSolution") or ""
            all_phase_feats |= extract_features(p_code)
            coding += 1
            try:
                ast.parse(p_code)
            except SyntaxError as e:
                errs.append(f"Boss phase {pid} referenceSolution SyntaxError: {e}")
                continue
            try:
                ok, msg = run_boss_phase(p_code, phase)
                if ok:
                    passed += 1
                else:
                    errs.append(f"Boss phase {pid} referenceSolution failed: {msg}")
            except Exception as e:
                errs.append(f"Boss phase {pid} referenceSolution failed: {type(e).__name__}: {e}")
            starter_std = (phase.get("starterCode") or {}).get("standard", "")
            if starter_std.strip():
                try:
                    s_ok, _ = run_boss_phase(starter_std, phase)
                    if s_ok:
                        errs.append(f"Boss phase {pid}: starterCode.standard already passes without player edits!")
                except Exception:
                    pass
        if t["isBoss"] or t["isBonus"]:
            new_feats = sorted(all_phase_feats - seen_features)
            if new_feats:
                errs.append(f"Trial {tid}: debuts features in boss trial: {', '.join(new_feats)}")
        continue

    code = t["referenceSolution"]
    code_for_feats = code or t["codeSnippet"]
    feats = extract_features(code_for_feats)
    if t.get("skillRuneFor"):
        # A Skill Rune unlocks right after the lesson it repeats, so it may only use
        # the Python pieces the player had seen in a required lesson by then.
        known = fine_after.get(t["skillRuneFor"], fine_seen)
        new_feats = sorted(fine_teach(t) - known)
        if new_feats:
            errs.append(f"Trial {tid}: Skill Rune uses Python not yet taught by {t['skillRuneFor']}: {', '.join(new_feats)}")
    elif t["isBoss"] or t["isBonus"]:
        new_feats = sorted(feats - seen_features)
        if new_feats:
            kind = "bonus" if t["isBonus"] else "boss"
            errs.append(f"Trial {tid}: debuts features in {kind} trial: {', '.join(new_feats)}")
    else:
        seen_features |= feats
    if not t.get("skillRuneFor"):
        seen_after[t["id"]] = frozenset(seen_features)
        if not t["isBonus"]:
            fine_seen |= fine_teach(t)
        fine_after[t["id"]] = frozenset(fine_seen)

    if t["trialType"] == "code" and t.get("skillRuneFor") and code.strip():
        # A Skill Rune's variant is what stops a hard-coded answer passing, so it has to
        # change one of the values the solution starts from. An empty "overrides" reruns the
        # same code against the same answer and proves nothing. Trials that bind no name at
        # the top level, like the first realm's one-line say(), have nothing to vary.
        try:
            top_names = {
                st.targets[0].id
                for st in ast.parse(code).body
                if isinstance(st, ast.Assign) and len(st.targets) == 1
                and isinstance(st.targets[0], ast.Name)
            }
        except SyntaxError:
            top_names = set()
        trial_mocks = t.get("mockInputs") or []
        has_mock_variant = bool(trial_mocks) and any(
            (isinstance((v or {}).get("mockInputs"), list) and (v or {}).get("mockInputs") != trial_mocks)
            or (isinstance(((v or {}).get("overrides") or {}).get("mockInputs"), list) and ((v or {}).get("overrides") or {}).get("mockInputs") != trial_mocks)
            for v in (t["variants"] or [])
        )
        if top_names and not has_mock_variant and not any(
            set((v or {}).get("overrides") or {}) & top_names for v in (t["variants"] or [])
        ):
            errs.append(
                f"Trial {tid}: Skill Rune needs a variant that overrides one of its own values "
                f"({', '.join(sorted(top_names))}); an empty overrides lets a hard-coded answer pass"
            )

    if t["trialType"] not in ("code", "fix_bug") or not code.strip() or not t["testCode"].strip():
        continue
    coding += 1
    concepts = set(t.get("concepts", []))
    try:
        ast.parse(code)
    except SyntaxError as e:
        errs.append(f"Trial {tid} referenceSolution SyntaxError: {e}")
        continue
    if "def" in feats and not (concepts & {"functions_def", "functions_return", "classes_intro", "class_inheritance", "world_scripting_3d", "debugging"}):
        errs.append(f"Trial {tid}: uses 'def' in referenceSolution but concepts={sorted(concepts)}")
    if "class" in feats and not (concepts & {"classes_intro", "class_inheritance", "world_scripting_3d"}):
        errs.append(f"Trial {tid}: uses 'class' in referenceSolution but concepts={sorted(concepts)}")
    if "for" in feats and not (concepts & {"for_loops", "list_iteration", "nested_loops", "list_comprehensions", "dictionaries", "dictionaries_nested", "world_scripting_3d", "debugging", "sorting_lambdas"}):
        errs.append(f"Trial {tid}: uses 'for' in referenceSolution but concepts={sorted(concepts)}")
    if "while" in feats and not (concepts & {"while_loops", "debugging"}):
        errs.append(f"Trial {tid}: uses 'while' in referenceSolution but concepts={sorted(concepts)}")
    if "try" in feats and "error_handling" not in concepts:
        errs.append(f"Trial {tid}: uses 'try' in referenceSolution but concepts={sorted(concepts)}")

    # Reverse of the checks above: a declared concept the code never demonstrates.
    # The checks above only catch a MISSING tag; without this one, a tag claiming
    # something the trial does not contain is silent, and the concepts a player
    # sees as pills (and a parent sees in the weekly digest) drift from the lesson.
    # Only concepts with an unambiguous AST signature are checked.
    unbacked = sorted(c for c in concepts if c in CONCEPT_SIGNATURES
                      and not concept_backed(c, code_for_feats))
    if unbacked:
        errs.append(
            f"Trial {tid}: concepts {unbacked} are not demonstrated by its code "
            f"(concepts={sorted(concepts)})"
        )
    try:
        ok, msg, ns = run_trial_code(code, t["testCode"], t.get("requiredConstructs") or [], t.get("variants") or [], t.get("mockInputs") or [])
        if ok:
            passed += 1
        else:
            errs.append(f"Trial {tid} referenceSolution failed: {msg}")
            continue
    except Exception as e:
        errs.append(f"Trial {tid} referenceSolution failed: {type(e).__name__}: {e}")
        continue

    # Explorer starter code on code / fix_bug trials must never pass testCode + requiredConstructs unmodified.
    starter_exp = t.get("starterExplorer") or ""
    if starter_exp.strip():
        try:
            exp_ok, _, _ = run_trial_code(
                starter_exp,
                t["testCode"],
                t.get("requiredConstructs") or [],
                [],
                t.get("mockInputs") or [],
                max_steps=MAX_STARTER_STEPS,
            )
        except BaseException:
            exp_ok = False
        if exp_ok:
            errs.append(f"Trial {tid}: starterCode.explorer already passes testCode + requiredConstructs before the player edits it")

    if t.get("skillRuneFor"):
        # A rune's starter code must not already pass (lesson-authoring rule 4).
        tiers = [("standard", t.get("starterStandard") or "")]
        if t["trialType"] == "fix_bug":
            tiers.append(("challenge", t.get("starterChallenge") or ""))
        for tier, starter in tiers:
            if not starter.strip():
                continue
            try:
                s_ok, _, _ = run_trial_code(
                    starter,
                    t["testCode"],
                    t.get("requiredConstructs") or [],
                    t.get("variants") or [],
                    t.get("mockInputs") or [],
                    max_steps=MAX_STARTER_STEPS,
                )
            except BaseException:
                s_ok = False
            if s_ok:
                errs.append(f"Trial {tid}: Skill Rune starterCode.{tier} already passes before the player edits it")

    if check_cheats:
        cheat_lines = []
        for k, v in ns.items():
            if k in ("__builtins__", "say", "shout", "input", "OUTPUT"):
                continue
            if isinstance(v, (int, float, str, bool, type(None), list, dict, tuple)):
                cheat_lines.append(f"{k} = {v!r}")
        out_val = ns.get("OUTPUT", "")
        if out_val:
            for line in out_val.rstrip("\\n").splitlines():
                cheat_lines.append(f"print({line!r})")
        cheat_code = "\\n".join(cheat_lines) + "\\n"
        try:
            c_ok, _, _ = run_trial_code(cheat_code, t["testCode"], t.get("requiredConstructs") or [], t.get("variants") or [], t.get("mockInputs") or [])
            if c_ok:
                cheat_passed.append(tid)
        except Exception:
            pass

print(json.dumps({"passed": passed, "coding": coding, "errors": errs, "cheatPassed": cheat_passed}))
`;
    const pyRes = spawnSync('python3', ['-c', pyScript], {
      input: JSON.stringify({ trials: allTrials, checkCheats: CHECK_CHEATS }),
      encoding: 'utf-8',
      maxBuffer: 20 * 1024 * 1024,
    });
    if (pyRes.status !== 0) {
      errors.push(`Python referenceSolution runner failed: ${pyRes.stderr || pyRes.stdout || pyRes.error?.message}`);
    } else {
      const pyOut = JSON.parse(pyRes.stdout);
      passedCoding = pyOut.passed;
      totalCoding = pyOut.coding;
      cheatPassed = pyOut.cheatPassed || [];
      for (const e of pyOut.errors) errors.push(e);
    }
  }

  if (CHECK_CHEATS) {
    console.log(`Anti-cheat check: ${cheatPassed.length}/${totalCoding} hard-coded cheat solutions passed.`);
    if (cheatPassed.length > 0) {
      console.log(`  Cheatable trials: ${cheatPassed.join(', ')}`);
    }
  }

  if (errors.length === 0) {
    console.log(
      `Content validation passed: ${(eraOrder || []).length} eras, ${totalRealms} realms, ${totalTrials} trials (${passedCoding}/${totalCoding} referenceSolutions + constructs + variants passed), ${mapFiles.length} maps, ${unlockIds.size} unlockables.`
    );
  }
  reportAndExit();
}

function reportAndExit() {
  if (errors.length > 0) {
    console.error(`Content validation failed with ${errors.length} error(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
}

main();
