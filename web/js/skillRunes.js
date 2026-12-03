import { tPlural } from './i18n.js?v=20261203c';

/**
 * Skill Runes: optional repetition challenges placed on each realm map.
 *
 * Each Skill Rune trial carries `skillRuneFor`, the id of the earlier lesson it
 * repeats, and unlocks once that lesson is solved. A realm's boss trial stays
 * locked until the player has solved `realm.skillRunesRequired` of its runes.
 *
 * Pure helpers shared by main.js (HUD, prompts, boss gate) and world.js
 * (markers, wayfinder), so the rule lives in one place.
 */

export function isSkillRuneTrial(trial) {
  return Boolean(trial && typeof trial.skillRuneFor === 'string' && trial.skillRuneFor);
}

/** The realm's main lessons: everything except the hidden bonus and the Skill Runes. */
export function getCoreTrials(realm) {
  return (realm?.trials || []).filter((t) => !t.isBonus && !isSkillRuneTrial(t));
}

export function getSkillRunes(realm) {
  return (realm?.trials || []).filter(isSkillRuneTrial);
}

/**
 * Summarizes Skill Rune progress for a realm.
 * `solved` is a Set of solved trial ids.
 */
export function getSkillRuneStatus(realm, solved) {
  const runes = getSkillRunes(realm);
  const solvedSet = solved instanceof Set ? solved : new Set(solved || []);
  const solvedCount = runes.filter((t) => solvedSet.has(t.id)).length;
  const declared = Number(realm?.skillRunesRequired);
  const required = runes.length === 0 ? 0 : Math.min(runes.length, Number.isInteger(declared) && declared > 0 ? declared : 0);
  return {
    total: runes.length,
    required,
    solvedCount,
    needed: Math.max(0, required - solvedCount),
    bossTrialId: realm?.cutscenes?.bossTrialId || null,
  };
}

/** True when `trialId` is this realm's boss and not enough Skill Runes are solved yet. */
export function isBossLockedBySkillRunes(realm, trialId, solved) {
  const status = getSkillRuneStatus(realm, solved);
  return Boolean(trialId && status.bossTrialId === trialId && status.needed > 0);
}

/** A Skill Rune map marker unlocks once the lesson it repeats is solved. */
export function isSkillRuneUnlocked(entity, solved) {
  if (!entity || entity.type !== 'skill_rune') return false;
  const solvedSet = solved instanceof Set ? solved : new Set(solved || []);
  return !entity.requiredTrialId || solvedSet.has(entity.requiredTrialId);
}

/** Plain-English note for the boss gate, e.g. "Solve 2 more Skill Runes to open this gate." */
export function describeSkillRuneNeed(needed) {
  if (needed <= 0) return '';
  return tPlural('rune.openGate', needed);
}
