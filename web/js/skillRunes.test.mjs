import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeSkillRuneNeed,
  getCoreTrials,
  getSkillRuneStatus,
  getSkillRunes,
  isBossLockedBySkillRunes,
  isSkillRuneTrial,
  isSkillRuneUnlocked,
} from './skillRunes.js';

const realm = {
  skillRunesRequired: 2,
  cutscenes: { bossTrialId: 'trial-04-06' },
  trials: [
    { id: 'trial-04-01' },
    { id: 'trial-04-02' },
    { id: 'trial-04-06' },
    { id: 'trial-04-bonus', isBonus: true },
    { id: 'trial-04-r1', skillRuneFor: 'trial-04-01' },
    { id: 'trial-04-r2', skillRuneFor: 'trial-04-02' },
    { id: 'trial-04-r3', skillRuneFor: 'trial-04-02' },
  ],
};

test('core trials leave out the bonus and the Skill Runes', () => {
  assert.deepEqual(getCoreTrials(realm).map((t) => t.id), ['trial-04-01', 'trial-04-02', 'trial-04-06']);
  assert.deepEqual(getSkillRunes(realm).map((t) => t.id), ['trial-04-r1', 'trial-04-r2', 'trial-04-r3']);
  assert.equal(isSkillRuneTrial({ id: 'x' }), false);
  assert.equal(isSkillRuneTrial({ id: 'x', skillRuneFor: 'y' }), true);
});

test('the boss stays locked until enough Skill Runes are solved', () => {
  const none = new Set(['trial-04-01', 'trial-04-02']);
  assert.deepEqual(getSkillRuneStatus(realm, none), {
    total: 3, required: 2, solvedCount: 0, needed: 2, bossTrialId: 'trial-04-06',
  });
  assert.equal(isBossLockedBySkillRunes(realm, 'trial-04-06', none), true);
  assert.equal(isBossLockedBySkillRunes(realm, 'trial-04-02', none), false, 'only the boss is gated');

  const one = new Set([...none, 'trial-04-r2']);
  assert.equal(getSkillRuneStatus(realm, one).needed, 1);
  assert.equal(isBossLockedBySkillRunes(realm, 'trial-04-06', one), true);

  const two = new Set([...one, 'trial-04-r1']);
  assert.equal(getSkillRuneStatus(realm, two).needed, 0);
  assert.equal(isBossLockedBySkillRunes(realm, 'trial-04-06', two), false);
});

test('realms without Skill Runes never lock the boss', () => {
  const plain = { cutscenes: { bossTrialId: 'b' }, trials: [{ id: 'a' }, { id: 'b' }] };
  assert.equal(getSkillRuneStatus(plain, new Set()).required, 0);
  assert.equal(isBossLockedBySkillRunes(plain, 'b', new Set()), false);
});

test('the required count never exceeds the number of runes', () => {
  const greedy = { ...realm, skillRunesRequired: 9 };
  assert.equal(getSkillRuneStatus(greedy, new Set()).required, 3);
});

test('a rune marker unlocks once the lesson it repeats is solved', () => {
  const marker = { type: 'skill_rune', refId: 'trial-04-r1', requiredTrialId: 'trial-04-01' };
  assert.equal(isSkillRuneUnlocked(marker, new Set()), false);
  assert.equal(isSkillRuneUnlocked(marker, new Set(['trial-04-01'])), true);
  assert.equal(isSkillRuneUnlocked({ type: 'trial' }, new Set()), false);
});

test('the boss gate note uses plain words', () => {
  assert.equal(describeSkillRuneNeed(2), 'Solve 2 more Skill Runes to open this gate.');
  assert.equal(describeSkillRuneNeed(1), 'Solve 1 more Skill Rune to open this gate.');
  assert.equal(describeSkillRuneNeed(0), '');
});
