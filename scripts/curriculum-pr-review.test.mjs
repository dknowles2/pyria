import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  COMMENT_MARKER,
  buildCurriculumReviewReport,
  buildLineDiff,
  collectGitCurriculumFiles,
  deepEqual,
  diffEra,
  diffGenericContent,
  isCurriculumFile,
  renderTrialDiffMarkdown,
  renderTrialMarkdown,
} from './curriculum-pr-review.mjs';

function makeSampleEra() {
  return {
    id: 'era-01-8bit',
    name: 'The 8-Bit Era',
    subtitle: 'The Flatlands of Pixels',
    bitCount: 8,
    visualStyle: '8-bit NES top-down',
    realms: [
      {
        id: 'realm-01-meadow',
        number: 1,
        name: 'Whispering Meadow',
        dragon: {
          id: 'dragon-spark',
          name: 'Spark',
          title: 'Hatchling of the First Spark',
          element: 'Lightning',
          rescueDialogue: 'Thank you, Code-Tamer!',
        },
        miniVisualUpgrade: 'Bit 1 Restored: Swaying grass.',
        storyIntro: 'Welcome to Whispering Meadow.',
        storyOutro: 'Spark bursts free!',
        primaryConcepts: ['function_calls', 'strings'],
        difficultyOverride: null,
        cutscenes: {
          bossTrialId: 'trial-01-02',
          preBoss: [{ speaker: 'Lord Null', text: 'Halt, {heroName}!' }],
        },
        trials: [
          {
            id: 'trial-01-01',
            trialType: 'multiple_choice',
            title: 'Spot the Valid Spell',
            storyPrompt: 'Pick the valid `say()` spell.',
            objective: 'Choose the spell with matching quotes.',
            concepts: ['function_calls', 'strings'],
            shardReward: 20,
            unlockId: 'hat-explorer',
            codeSnippet: 'say("Hello")',
            choices: [
              { id: 'a', label: 'Option A', code: 'say("Hello")', explanation: 'Matches quotes.' },
              { id: 'b', label: 'Option B', code: 'say(Hello)', explanation: 'Missing quotes.' },
            ],
            correctChoiceId: 'a',
            hints: {
              tier1_nudge: 'Look for quotes.',
              tier2_pattern: 'say("text")',
              tier3_walkthrough: 'Pick Option A.',
            },
            difficultyOverride: null,
          },
          {
            id: 'trial-01-02',
            trialType: 'code',
            title: 'Wake the Stone',
            storyPrompt: 'Print a greeting to wake the Signal Stone.',
            objective: 'Use print() to show "Hello, Pyria!"',
            concepts: ['print_output', 'strings'],
            shardReward: 30,
            unlockId: null,
            requiredConstructs: ['Call:print'],
            starterCode: {
              explorer: 'print("Hello, ___")',
              standard: '# Write your print call below\n',
              challenge: '',
            },
            referenceSolution: 'print("Hello, Pyria!")\n',
            testCode: 'assert OUTPUT.strip() == "Hello, Pyria!"\n',
            variants: [
              {
                overrides: { greeting: 'Hi' },
                expectOutput: 'Hi',
                expectVars: { greeting: 'Hi' },
                testCode: 'assert "Hi" in OUTPUT',
                message: 'Use the greeting variable!',
              },
            ],
            hints: {
              tier1_nudge: 'Use print().',
              tier2_pattern: 'print("...")',
              tier3_walkthrough: 'Type print("Hello, Pyria!").',
            },
            difficultyOverride: null,
          },
        ],
      },
    ],
  };
}

test('isCurriculumFile matches eras, game.json, and catalog.json only', () => {
  assert.equal(isCurriculumFile('content/eras/era-01-8bit.json'), true);
  assert.equal(isCurriculumFile('content/game.json'), true);
  assert.equal(isCurriculumFile('content/catalog.json'), true);
  assert.equal(isCurriculumFile('content/maps/realm-01.json'), false);
  assert.equal(isCurriculumFile('web/js/app.js'), false);
});

test('deepEqual ignores object key ordering', () => {
  assert.equal(deepEqual({ a: 1, b: [2, { c: 3, d: 4 }] }, { b: [2, { d: 4, c: 3 }], a: 1 }), true);
  assert.equal(deepEqual({ a: 1 }, { a: 2 }), false);
});

test('buildLineDiff produces unified diff lines and skips unchanged context', () => {
  const before = ['line1', 'line2', 'line3', 'line4', 'line5', 'line6', 'line7', 'line8', 'line9', 'line10'].join('\n');
  const after = ['line1', 'line2-edited', 'line3', 'line4', 'line5', 'line6', 'line7', 'line8', 'line9', 'line10-edited'].join('\n');
  const diff = buildLineDiff(before, after, 1);
  assert.match(diff, /- line2/);
  assert.match(diff, /\+ line2-edited/);
  assert.match(diff, /\.\.\./);
  assert.match(diff, /- line10/);
  assert.match(diff, /\+ line10-edited/);
  assert.equal(buildLineDiff('same\nline', 'same\nline'), '');
});

test('renderTrialMarkdown formats code, introChoice, variants, bonusKitReward, and hints', () => {
  const trial = {
    id: 'trial-01-bonus',
    trialType: 'fix_bug',
    title: 'Fix the Meadow Bridge',
    storyPrompt: 'Lord Null broke the bridge spell.',
    objective: 'Fix the missing colon.',
    bugSummary: 'Missing colon after if statement.',
    concepts: ['conditionals_if'],
    requiredConstructs: ['If'],
    shardReward: 40,
    unlockId: null,
    isBonus: true,
    bonusKitReward: {
      name: 'Starlight Tunic',
      unlockId: 'bonus-tunic',
      description: 'Glows in the dark.',
    },
    introChoice: {
      title: 'Quick Check',
      prompt: 'Every if line ends with a colon.',
      question: 'Which line is valid?',
      codeSnippet: 'if power > 3:\n    print("Go")',
      choices: [
        { id: 'a', label: 'A', code: 'if x > 1:', explanation: 'Has colon.' },
        { id: 'b', label: 'B', code: 'if x > 1', explanation: 'Missing colon.' },
      ],
      correctChoiceId: 'a',
    },
    starterCode: {
      explorer: 'if x > 1\n    print("ok")',
      standard: 'if x > 1\n    print("ok")',
      challenge: '',
    },
    referenceSolution: 'if x > 1:\n    print("ok")',
    testCode: 'assert OUTPUT.strip() == "ok"',
    variants: [{ overrides: { x: 5 }, expectOutput: 'ok' }],
    hints: {
      tier1_nudge: 'Check line 1.',
      tier2_pattern: 'if check:',
      tier3_walkthrough: 'Add a colon after 1.',
    },
    difficultyOverride: { mode: 'explorer', showRawTracebacks: false, maxHintsAllowed: 3 },
  };

  const md = renderTrialMarkdown(trial);
  assert.match(md, /Bonus Trial/);
  assert.match(md, /Starlight Tunic/);
  assert.match(md, /Bug Summary:/);
  assert.match(md, /Warm-Up \(Quick Check\)/);
  assert.match(md, /```python\nif x > 1:/);
  assert.match(md, /Tier 1 \(Nudge\):/);
});

test('renderTrialDiffMarkdown renders semantic diffs for modified trial fields', () => {
  const era = makeSampleEra();
  const beforeTrial = structuredClone(era.realms[0].trials[1]);
  const afterTrial = structuredClone(beforeTrial);
  afterTrial.title = 'Wake the Signal Stone';
  afterTrial.shardReward = 35;
  afterTrial.storyPrompt = 'Print a friendly greeting to wake the Signal Stone.';
  afterTrial.starterCode.standard = '# Call print() below\nprint("")\n';
  afterTrial.referenceSolution = 'print("Hello, Pyria!")\nprint("Ready!")\n';
  afterTrial.testCode = 'assert "Ready!" in OUTPUT\n';
  afterTrial.hints.tier1_nudge = 'Try calling print() twice.';
  afterTrial.introChoice = {
    prompt: 'Warm up!',
    question: 'What prints text?',
    choices: [{ id: 'a', label: 'A', code: 'print()', explanation: 'Yes!' }],
    correctChoiceId: 'a',
  };

  const md = renderTrialDiffMarkdown(beforeTrial, afterTrial);
  assert.match(md, /\| `title` \|/);
  assert.match(md, /\| `shardReward` \| `30` \| `35` \|/);
  assert.match(md, /Story Prompt/);
  assert.match(md, /Starter Code \(standard\)/);
  assert.match(md, /\+ print\("Ready!"\)/);
  assert.match(md, /Warm-Up \(`introChoice`\)/);
  assert.match(md, /Tier 1 \(Nudge\)/);
});

test('buildCurriculumReviewReport summarizes era, realm, trial, game.json, and catalog.json changes', () => {
  const baseEra = makeSampleEra();
  const headEra = makeSampleEra();

  // Modify realm dragon + cutscene, modify trial 1, remove trial 2, add trial 3
  headEra.subtitle = 'The Bright Flatlands';
  headEra.realms[0].dragon.rescueDialogue = 'You freed me, Code-Tamer!';
  headEra.realms[0].cutscenes.postBoss = [{ speaker: 'Spark', text: 'Yay!' }];
  headEra.realms[0].trials[0].choices[0].explanation = 'Has matching quotes and parentheses.';
  headEra.realms[0].trials.splice(1, 1);
  headEra.realms[0].trials.push({
    id: 'trial-01-03',
    trialType: 'code',
    title: 'Spark Shout',
    storyPrompt: 'Call shout() to light the beacon.',
    objective: 'Run shout("ZAP")',
    concepts: ['function_calls'],
    shardReward: 25,
    unlockId: null,
    starterCode: { explorer: 'shout("___")', standard: '', challenge: '' },
    referenceSolution: 'shout("ZAP")',
    testCode: 'assert True',
    hints: { tier1_nudge: 'Use shout()', tier2_pattern: 'shout("...")', tier3_walkthrough: 'shout("ZAP")' },
    difficultyOverride: null,
  });

  const baseGame = {
    version: '0.1.0',
    npcs: [{ id: 'pip', name: 'Pip', catchphrase: 'Old' }],
    conceptProgression: [{ id: 'strings', label: 'Strings' }],
  };
  const headGame = {
    version: '0.2.0',
    npcs: [
      { id: 'pip', name: 'Pip', catchphrase: 'New' },
      { id: 'nova', name: 'Nova', catchphrase: 'Hi' },
    ],
    conceptProgression: [],
  };

  const baseCatalog = {
    characterCreation: { starterCode: 'set_name("Rowan")\n' },
    unlockables: [{ id: 'hat-1', name: 'Hat 1', shardCost: 20, functionCall: 'wear_hat("1")' }],
  };
  const headCatalog = {
    characterCreation: { starterCode: 'set_name("Sage")\n' },
    unlockables: [
      { id: 'hat-1', name: 'Hat 1', shardCost: 25, functionCall: 'wear_hat("1")' },
      { id: 'hat-2', name: 'Hat 2', shardCost: 30, functionCall: 'wear_hat("2")' },
    ],
  };

  const report = buildCurriculumReviewReport({
    baseFiles: {
      'content/eras/era-01-8bit.json': baseEra,
      'content/game.json': baseGame,
      'content/catalog.json': baseCatalog,
    },
    headFiles: {
      'content/eras/era-01-8bit.json': headEra,
      'content/game.json': headGame,
      'content/catalog.json': headCatalog,
    },
  });

  assert.equal(report.hasChanges, true);
  assert.equal(report.truncated, false);
  assert.deepEqual(report.stats, {
    trialsAdded: 1,
    trialsModified: 1,
    trialsRemoved: 1,
    realmsChanged: 1,
    filesChanged: 3,
  });
  assert.ok(report.markdown.startsWith(COMMENT_MARKER));
  assert.match(report.markdown, /`trial-01-01`/);
  assert.match(report.markdown, /`trial-01-02`/);
  assert.match(report.markdown, /`trial-01-03`/);
  assert.match(report.markdown, /content\/game\.json/);
  assert.match(report.markdown, /content\/catalog\.json/);
  assert.match(report.markdown, /<details open>/);
});

test('buildCurriculumReviewReport handles no-op diffs and enforces maxChars truncation safely', () => {
  const era = makeSampleEra();
  const emptyReport = buildCurriculumReviewReport({
    baseFiles: { 'content/eras/era-01-8bit.json': era },
    headFiles: { 'content/eras/era-01-8bit.json': structuredClone(era) },
  });
  assert.equal(emptyReport.hasChanges, false);
  assert.match(emptyReport.markdown, /No semantic curriculum changes/);

  const modifiedEra = makeSampleEra();
  modifiedEra.realms[0].trials[1].storyPrompt = 'A'.repeat(2000);
  const truncatedReport = buildCurriculumReviewReport({
    baseFiles: { 'content/eras/era-01-8bit.json': era },
    headFiles: { 'content/eras/era-01-8bit.json': modifiedEra },
    maxChars: 500,
  });
  assert.equal(truncatedReport.truncated, true);
  assert.match(truncatedReport.markdown, /Truncated for PR comment length limit/);
});

test('diffEra detects added/removed realms and trial reordering', () => {
  const baseEra = makeSampleEra();
  const headEra = makeSampleEra();
  headEra.realms[0].trials.reverse();
  headEra.realms.push({
    id: 'realm-02-ruins',
    number: 2,
    name: 'Crystal Ruins',
    trials: [{ id: 'trial-02-01', title: 'New Trial', trialType: 'code' }],
  });

  const d = diffEra(baseEra, headEra);
  assert.equal(d.realms.length, 2);
  assert.equal(d.realms[0].orderChanged, true);
  assert.equal(d.realms[1].status, 'added');
});

test('diffGenericContent returns null when unchanged', () => {
  assert.equal(diffGenericContent('content/game.json', { version: '1' }, { version: '1' }), null);
});

test('collectGitCurriculumFiles reads base and working-tree changes from a git repo', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyria-review-git-'));
  try {
    const git = (args) => execFileSync('git', args, { cwd: tmpDir, encoding: 'utf8' });
    git(['init']);
    git(['config', 'user.email', 'test@pyria.dev']);
    git(['config', 'user.name', 'Test']);

    const eraDir = path.join(tmpDir, 'content', 'eras');
    fs.mkdirSync(eraDir, { recursive: true });
    const eraPath = path.join(eraDir, 'era-01-8bit.json');
    const era = makeSampleEra();
    fs.writeFileSync(eraPath, JSON.stringify(era, null, 2));
    git(['add', '.']);
    git(['commit', '-m', 'initial']);

    era.realms[0].trials[1].shardReward = 50;
    fs.writeFileSync(eraPath, JSON.stringify(era, null, 2));

    const { baseFiles, headFiles, changedPaths } = collectGitCurriculumFiles({
      baseRef: 'HEAD',
      workingTree: true,
      cwd: tmpDir,
    });
    assert.deepEqual(changedPaths, ['content/eras/era-01-8bit.json']);
    assert.equal(baseFiles['content/eras/era-01-8bit.json'].realms[0].trials[1].shardReward, 30);
    assert.equal(headFiles['content/eras/era-01-8bit.json'].realms[0].trials[1].shardReward, 50);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
