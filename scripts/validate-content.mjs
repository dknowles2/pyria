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
    // The grading runner lives in its own file so the translation tools can
    // import it and grade a translated trial with exactly this code.
    const runnerPath = path.join(ROOT, 'scripts', 'trial_runner.py');
    const pyRes = spawnSync('python3', [runnerPath], {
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
