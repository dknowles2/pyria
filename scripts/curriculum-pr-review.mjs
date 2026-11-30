#!/usr/bin/env node
/**
 * Semantic Curriculum Diff & Markdown Renderer for GitHub PR Reviews.
 *
 * Compares curriculum JSON files (content/eras/*.json, content/game.json,
 * content/catalog.json) between a base git ref and a head ref (or working tree)
 * and renders a human-readable Markdown review report with syntax-highlighted
 * Python code blocks, unified diffs, and collapsible per-trial cards.
 *
 * Usage:
 *   node scripts/curriculum-pr-review.mjs --base origin/main --head HEAD
 *   node scripts/curriculum-pr-review.mjs --base origin/main --working-tree
 *   node scripts/curriculum-pr-review.mjs --base <sha> --head <sha> \
 *     --out full.md --comment-out comment.md --summary
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const COMMENT_MARKER = '<!-- pyria-curriculum-review -->';
export const DEFAULT_MAX_COMMENT_CHARS = 60000;

const ERA_FILE_RE = /^content\/eras\/.+\.json$/;
const TRACKED_CONTENT_FILES = new Set(['content/game.json', 'content/catalog.json']);

export function isCurriculumFile(filePath) {
  const normalized = String(filePath || '').replace(/\\/g, '/');
  return ERA_FILE_RE.test(normalized) || TRACKED_CONTENT_FILES.has(normalized);
}

function stableJson(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableJson(value[k])}`).join(',')}}`;
}

export function deepEqual(a, b) {
  return stableJson(a) === stableJson(b);
}

function escapeTableCell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, '<br>');
}

function formatInlineValue(value) {
  if (value === null || value === undefined) return '`null`';
  if (typeof value === 'boolean' || typeof value === 'number') return `\`${value}\``;
  if (typeof value === 'string') return value === '' ? '*(empty)*' : `\`${value.replace(/`/g, "'")}\``;
  if (Array.isArray(value)) {
    if (value.length === 0) return '*(none)*';
    return value.map((item) => formatInlineValue(item)).join(', ');
  }
  return `\`${JSON.stringify(value)}\``;
}

function fenceBlock(content, lang = '') {
  const text = String(content ?? '').replace(/\r\n/g, '\n');
  const maxRun = (text.match(/`+/g) || []).reduce((m, s) => Math.max(m, s.length), 0);
  const fence = '`'.repeat(Math.max(3, maxRun + 1));
  return `${fence}${lang}\n${text.endsWith('\n') ? text.slice(0, -1) : text}\n${fence}`;
}

/**
 * Simple LCS-based line diff producing a readable unified diff snippet with
 * `contextLines` of surrounding context.
 */
export function buildLineDiff(beforeText, afterText, contextLines = 3) {
  const a = String(beforeText ?? '').replace(/\r\n/g, '\n').split('\n');
  const b = String(afterText ?? '').replace(/\r\n/g, '\n').split('\n');

  // Guard against very large inputs by falling back to a simple block diff
  if (a.length * b.length > 250000) {
    return [...a.map((l) => `- ${l}`), ...b.map((l) => `+ ${l}`)].join('\n');
  }

  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Uint32Array(n + 1));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
      }
    }
  }

  const ops = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      ops.push({ type: ' ', line: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ type: '-', line: a[i] });
      i += 1;
    } else {
      ops.push({ type: '+', line: b[j] });
      j += 1;
    }
  }
  while (i < m) {
    ops.push({ type: '-', line: a[i] });
    i += 1;
  }
  while (j < n) {
    ops.push({ type: '+', line: b[j] });
    j += 1;
  }

  const changedIndices = [];
  for (let idx = 0; idx < ops.length; idx += 1) {
    if (ops[idx].type !== ' ') changedIndices.push(idx);
  }
  if (changedIndices.length === 0) return '';

  const keep = new Uint8Array(ops.length);
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(ops.length - 1, idx + contextLines);
    for (let k = start; k <= end; k += 1) keep[k] = 1;
  }

  const out = [];
  let inGap = false;
  for (let idx = 0; idx < ops.length; idx += 1) {
    if (keep[idx]) {
      if (inGap && out.length > 0) out.push('...');
      inGap = false;
      out.push(`${ops[idx].type} ${ops[idx].line}`);
    } else {
      inGap = true;
    }
  }
  return out.join('\n');
}

function renderChoicesTable(choices = [], correctChoiceId = null) {
  const lines = [
    '| Option | Correct | Code | Explanation |',
    '| --- | :---: | --- | --- |',
  ];
  for (const c of choices) {
    const isCorrect = c.id === correctChoiceId ? '✅' : '';
    const codeCell = c.code ? `\`${escapeTableCell(c.code)}\`` : '—';
    lines.push(
      `| **${escapeTableCell(c.id)}** (${escapeTableCell(c.label)}) | ${isCorrect} | ${codeCell} | ${escapeTableCell(c.explanation)} |`
    );
  }
  return lines.join('\n');
}

function renderVariants(variants = []) {
  const lines = [];
  variants.forEach((v, idx) => {
    lines.push(`- **Variant ${idx + 1}**`);
    if (v.overrides) lines.push(`  - Overrides: \`${JSON.stringify(v.overrides)}\``);
    if (v.expectOutput !== undefined) lines.push(`  - Expect output: \`${JSON.stringify(v.expectOutput)}\``);
    if (v.expectVars !== undefined) lines.push(`  - Expect vars: \`${JSON.stringify(v.expectVars)}\``);
    if (v.message) lines.push(`  - Failure message: ${v.message}`);
    if (v.testCode) {
      lines.push('  - Test code:');
      lines.push(fenceBlock(v.testCode, 'python'));
    }
  });
  return lines.join('\n');
}

function renderIntroChoice(introChoice) {
  const lines = [];
  const heading = introChoice.title ? `**Warm-Up (${introChoice.title})**` : '**Warm-Up Choice**';
  lines.push(heading);
  if (introChoice.prompt) lines.push('', introChoice.prompt);
  if (introChoice.question) lines.push('', `> **Question:** ${introChoice.question}`);
  if (introChoice.codeSnippet) lines.push('', fenceBlock(introChoice.codeSnippet, 'python'));
  if (Array.isArray(introChoice.choices) && introChoice.choices.length > 0) {
    lines.push('', renderChoicesTable(introChoice.choices, introChoice.correctChoiceId));
  }
  return lines.join('\n');
}

/**
 * Render a full trial in clean, readable Markdown (used for added/removed trials
 * and reusable for full-curriculum Markdown generation).
 */
export function renderTrialMarkdown(trial) {
  const lines = [];
  const metaParts = [
    `Type: \`${trial.trialType || 'code'}\``,
    `Shards: **${trial.shardReward ?? 0}**`,
  ];
  if (trial.isBonus) metaParts.push('Bonus Trial');
  if (trial.unlockId) metaParts.push(`Unlock: \`${trial.unlockId}\``);
  if (Array.isArray(trial.concepts) && trial.concepts.length > 0) {
    metaParts.push(`Concepts: ${trial.concepts.map((c) => `\`${c}\``).join(', ')}`);
  }
  if (Array.isArray(trial.requiredConstructs) && trial.requiredConstructs.length > 0) {
    metaParts.push(`Required AST: ${trial.requiredConstructs.map((c) => `\`${c}\``).join(', ')}`);
  }
  if (trial.difficultyOverride) {
    metaParts.push(`Difficulty override: \`${JSON.stringify(trial.difficultyOverride)}\``);
  }
  lines.push(metaParts.join(' · '));

  if (trial.bonusKitReward) {
    lines.push(
      '',
      `**Bonus Kit Reward:** ${trial.bonusKitReward.name} (\`${trial.bonusKitReward.unlockId || ''}\`) — ${trial.bonusKitReward.description || ''}`
    );
  }

  if (trial.storyPrompt) {
    lines.push('', '**Story Prompt**', '', trial.storyPrompt);
  }
  if (trial.objective) {
    lines.push('', `**Objective:** ${trial.objective}`);
  }
  if (trial.bugSummary) {
    lines.push('', `**Bug Summary:** ${trial.bugSummary}`);
  }

  if (trial.introChoice) {
    lines.push('', renderIntroChoice(trial.introChoice));
  }

  if (trial.codeSnippet) {
    lines.push('', '**Code Snippet**', '', fenceBlock(trial.codeSnippet, 'python'));
  }

  if (Array.isArray(trial.choices) && trial.choices.length > 0) {
    lines.push('', '**Choices**', '', renderChoicesTable(trial.choices, trial.correctChoiceId));
  }

  if (trial.starterCode && typeof trial.starterCode === 'object') {
    const tiers = ['explorer', 'standard', 'challenge'].filter((t) => trial.starterCode[t] !== undefined);
    if (tiers.length > 0) {
      lines.push('', '**Starter Code**');
      for (const tier of tiers) {
        lines.push('', `*${tier}:*`, fenceBlock(trial.starterCode[tier], 'python'));
      }
    }
  }

  if (trial.referenceSolution !== undefined) {
    lines.push('', '**Reference Solution**', '', fenceBlock(trial.referenceSolution, 'python'));
  }

  if (trial.testCode !== undefined) {
    lines.push('', '**Test Code**', '', fenceBlock(trial.testCode, 'python'));
  }

  if (Array.isArray(trial.variants) && trial.variants.length > 0) {
    lines.push('', '**Variants**', '', renderVariants(trial.variants));
  }

  if (trial.hints && typeof trial.hints === 'object') {
    lines.push('', '**Hints**');
    if (trial.hints.tier1_nudge) lines.push(`- **Tier 1 (Nudge):** ${trial.hints.tier1_nudge}`);
    if (trial.hints.tier2_pattern) lines.push(`- **Tier 2 (Pattern):** ${trial.hints.tier2_pattern}`);
    if (trial.hints.tier3_walkthrough) lines.push(`- **Tier 3 (Walkthrough):** ${trial.hints.tier3_walkthrough}`);
  }

  return lines.join('\n');
}

function renderProseChange(label, before, after) {
  const lines = [`**${label}**`];
  if (!before && after) {
    lines.push('', after);
    return lines.join('\n');
  }
  if (before && !after) {
    lines.push('', '*(removed)*', '', fenceBlock(before, ''));
    return lines.join('\n');
  }
  const hasNewlines = String(before).includes('\n') || String(after).includes('\n');
  if (hasNewlines) {
    lines.push('', fenceBlock(buildLineDiff(before, after), 'diff'));
  } else {
    lines.push('', `- **Before:** ${before}`, `- **After:** ${after}`);
  }
  return lines.join('\n');
}

function renderCodeChange(label, before, after) {
  const lines = [`**${label}**`];
  if (before === undefined || before === null) {
    lines.push('', '*(added)*', fenceBlock(after, 'python'));
  } else if (after === undefined || after === null) {
    lines.push('', '*(removed)*', fenceBlock(before, 'python'));
  } else {
    lines.push('', fenceBlock(buildLineDiff(before, after), 'diff'));
  }
  return lines.join('\n');
}

export function getChangedTrialFields(beforeTrial, afterTrial) {
  const allKeys = new Set([...Object.keys(beforeTrial || {}), ...Object.keys(afterTrial || {})]);
  const changed = [];
  for (const key of allKeys) {
    if (!deepEqual(beforeTrial?.[key], afterTrial?.[key])) {
      changed.push(key);
    }
  }
  return changed;
}

/**
 * Render a concise, semantic before/after diff for a modified trial.
 */
export function renderTrialDiffMarkdown(beforeTrial, afterTrial) {
  const changedFields = getChangedTrialFields(beforeTrial, afterTrial);
  const lines = [];

  const scalarFields = [
    'title',
    'trialType',
    'shardReward',
    'unlockId',
    'concepts',
    'requiredConstructs',
    'isBonus',
    'bonusKitReward',
    'difficultyOverride',
    'correctChoiceId',
  ];
  const scalarChanges = scalarFields.filter((f) => changedFields.includes(f));
  if (scalarChanges.length > 0) {
    lines.push('| Field | Before | After |', '| --- | --- | --- |');
    for (const field of scalarChanges) {
      lines.push(
        `| \`${field}\` | ${escapeTableCell(formatInlineValue(beforeTrial?.[field]))} | ${escapeTableCell(formatInlineValue(afterTrial?.[field]))} |`
      );
    }
  }

  for (const [field, label] of [
    ['storyPrompt', 'Story Prompt'],
    ['objective', 'Objective'],
    ['bugSummary', 'Bug Summary'],
  ]) {
    if (changedFields.includes(field)) {
      lines.push('', renderProseChange(label, beforeTrial?.[field], afterTrial?.[field]));
    }
  }

  if (changedFields.includes('introChoice')) {
    lines.push('', '**Warm-Up (`introChoice`)**');
    if (!beforeTrial?.introChoice && afterTrial?.introChoice) {
      lines.push('', '*(added)*', '', renderIntroChoice(afterTrial.introChoice));
    } else if (beforeTrial?.introChoice && !afterTrial?.introChoice) {
      lines.push('', '*(removed)*');
    } else {
      const beforeIC = beforeTrial.introChoice;
      const afterIC = afterTrial.introChoice;
      if (!deepEqual(beforeIC.title, afterIC.title)) {
        lines.push('', renderProseChange('Warm-Up Title', beforeIC.title, afterIC.title));
      }
      if (!deepEqual(beforeIC.prompt, afterIC.prompt)) {
        lines.push('', renderProseChange('Warm-Up Prompt', beforeIC.prompt, afterIC.prompt));
      }
      if (!deepEqual(beforeIC.question, afterIC.question)) {
        lines.push('', renderProseChange('Warm-Up Question', beforeIC.question, afterIC.question));
      }
      if (!deepEqual(beforeIC.codeSnippet, afterIC.codeSnippet)) {
        lines.push('', renderCodeChange('Warm-Up Code Snippet', beforeIC.codeSnippet, afterIC.codeSnippet));
      }
      if (
        !deepEqual(beforeIC.choices, afterIC.choices) ||
        !deepEqual(beforeIC.correctChoiceId, afterIC.correctChoiceId)
      ) {
        lines.push(
          '',
          '*Updated Warm-Up Choices:*',
          '',
          renderChoicesTable(afterIC.choices || [], afterIC.correctChoiceId)
        );
      }
    }
  }

  if (changedFields.includes('codeSnippet')) {
    lines.push('', renderCodeChange('Code Snippet', beforeTrial?.codeSnippet, afterTrial?.codeSnippet));
  }

  if (changedFields.includes('choices')) {
    lines.push(
      '',
      '**Choices (updated)**',
      '',
      renderChoicesTable(afterTrial?.choices || [], afterTrial?.correctChoiceId)
    );
  }

  if (changedFields.includes('starterCode')) {
    const beforeSC = beforeTrial?.starterCode || {};
    const afterSC = afterTrial?.starterCode || {};
    const tiers = new Set([...Object.keys(beforeSC), ...Object.keys(afterSC)]);
    for (const tier of ['explorer', 'standard', 'challenge', ...tiers]) {
      if (!tiers.has(tier)) continue;
      tiers.delete(tier);
      if (!deepEqual(beforeSC[tier], afterSC[tier])) {
        lines.push('', renderCodeChange(`Starter Code (${tier})`, beforeSC[tier], afterSC[tier]));
      }
    }
  }

  if (changedFields.includes('referenceSolution')) {
    lines.push(
      '',
      renderCodeChange('Reference Solution', beforeTrial?.referenceSolution, afterTrial?.referenceSolution)
    );
  }

  if (changedFields.includes('testCode')) {
    lines.push('', renderCodeChange('Test Code', beforeTrial?.testCode, afterTrial?.testCode));
  }

  if (changedFields.includes('variants')) {
    lines.push('', '**Variants**');
    if (afterTrial?.variants?.length) {
      lines.push('', renderVariants(afterTrial.variants));
    } else {
      lines.push('', '*(removed)*');
    }
  }

  if (changedFields.includes('hints')) {
    const beforeH = beforeTrial?.hints || {};
    const afterH = afterTrial?.hints || {};
    lines.push('', '**Hints**');
    for (const [key, label] of [
      ['tier1_nudge', 'Tier 1 (Nudge)'],
      ['tier2_pattern', 'Tier 2 (Pattern)'],
      ['tier3_walkthrough', 'Tier 3 (Walkthrough)'],
    ]) {
      if (!deepEqual(beforeH[key], afterH[key])) {
        lines.push('', renderProseChange(label, beforeH[key], afterH[key]));
      }
    }
  }

  return lines.join('\n').trim();
}

function renderCutscenes(cutscenes) {
  const lines = [];
  if (cutscenes.bossTrialId) {
    lines.push(`Boss Trial: \`${cutscenes.bossTrialId}\``);
  }
  for (const phase of ['preBoss', 'postBoss']) {
    if (Array.isArray(cutscenes[phase]) && cutscenes[phase].length > 0) {
      lines.push('', `*${phase}:*`);
      for (const line of cutscenes[phase]) {
        lines.push(`- **${line.speaker || 'Unknown'}**: ${line.text || ''}`);
      }
    }
  }
  return lines.join('\n');
}

function renderRealmMetadataDiff(beforeRealm, afterRealm) {
  const lines = [];
  const scalarFields = ['number', 'actId', 'name', 'miniVisualUpgrade', 'primaryConcepts', 'difficultyOverride'];
  const changedScalars = scalarFields.filter((f) => !deepEqual(beforeRealm?.[f], afterRealm?.[f]));
  if (changedScalars.length > 0) {
    lines.push('| Field | Before | After |', '| --- | --- | --- |');
    for (const f of changedScalars) {
      lines.push(
        `| \`${f}\` | ${escapeTableCell(formatInlineValue(beforeRealm?.[f]))} | ${escapeTableCell(formatInlineValue(afterRealm?.[f]))} |`
      );
    }
  }

  if (!deepEqual(beforeRealm?.storyIntro, afterRealm?.storyIntro)) {
    lines.push('', renderProseChange('Realm Story Intro', beforeRealm?.storyIntro, afterRealm?.storyIntro));
  }
  if (!deepEqual(beforeRealm?.storyOutro, afterRealm?.storyOutro)) {
    lines.push('', renderProseChange('Realm Story Outro', beforeRealm?.storyOutro, afterRealm?.storyOutro));
  }

  if (!deepEqual(beforeRealm?.dragon, afterRealm?.dragon)) {
    const bd = beforeRealm?.dragon || {};
    const ad = afterRealm?.dragon || {};
    lines.push('', '**Dragon Guardian**');
    for (const f of ['name', 'title', 'element', 'rescueDialogue']) {
      if (!deepEqual(bd[f], ad[f])) {
        lines.push('', renderProseChange(`Dragon \`${f}\``, bd[f], ad[f]));
      }
    }
  }

  if (!deepEqual(beforeRealm?.cutscenes, afterRealm?.cutscenes)) {
    lines.push('', '**Cutscenes (updated)**');
    if (afterRealm?.cutscenes) {
      lines.push('', renderCutscenes(afterRealm.cutscenes));
    } else {
      lines.push('', '*(removed)*');
    }
  }

  return lines.join('\n').trim();
}

export function diffEra(beforeEra, afterEra) {
  const eraId = afterEra?.id || beforeEra?.id || 'unknown-era';
  const eraName = afterEra?.name || beforeEra?.name || eraId;
  const status = !beforeEra ? 'added' : !afterEra ? 'removed' : 'modified';

  const eraMetaChanges = [];
  if (status === 'modified') {
    for (const field of ['name', 'subtitle', 'bitCount', 'visualStyle', 'acts']) {
      if (!deepEqual(beforeEra?.[field], afterEra?.[field])) {
        eraMetaChanges.push({ field, before: beforeEra?.[field], after: afterEra?.[field] });
      }
    }
  }

  const beforeRealms = new Map((beforeEra?.realms || []).map((r) => [r.id, r]));
  const afterRealms = new Map((afterEra?.realms || []).map((r) => [r.id, r]));
  const realmOrder = [
    ...(afterEra?.realms || []).map((r) => r.id),
    ...(beforeEra?.realms || []).filter((r) => !afterRealms.has(r.id)).map((r) => r.id),
  ];

  const realmDiffs = [];
  for (const realmId of realmOrder) {
    const br = beforeRealms.get(realmId);
    const ar = afterRealms.get(realmId);
    if (br && ar && deepEqual(br, ar)) continue;

    if (!br && ar) {
      realmDiffs.push({
        id: realmId,
        name: ar.name,
        number: ar.number,
        status: 'added',
        metaDiffMarkdown: '',
        trials: (ar.trials || []).map((t) => ({
          id: t.id,
          title: t.title,
          trialType: t.trialType || 'code',
          status: 'added',
          changedFields: [],
          after: t,
        })),
        orderChanged: false,
      });
      continue;
    }

    if (br && !ar) {
      realmDiffs.push({
        id: realmId,
        name: br.name,
        number: br.number,
        status: 'removed',
        metaDiffMarkdown: '',
        trials: (br.trials || []).map((t) => ({
          id: t.id,
          title: t.title,
          trialType: t.trialType || 'code',
          status: 'removed',
          changedFields: [],
          before: t,
        })),
        orderChanged: false,
      });
      continue;
    }

    const metaDiffMarkdown = renderRealmMetadataDiff(br, ar);
    const beforeTrials = new Map((br.trials || []).map((t) => [t.id, t]));
    const afterTrials = new Map((ar.trials || []).map((t) => [t.id, t]));
    const trialOrder = [
      ...(ar.trials || []).map((t) => t.id),
      ...(br.trials || []).filter((t) => !afterTrials.has(t.id)).map((t) => t.id),
    ];

    const sharedBeforeOrder = (br.trials || []).filter((t) => afterTrials.has(t.id)).map((t) => t.id);
    const sharedAfterOrder = (ar.trials || []).filter((t) => beforeTrials.has(t.id)).map((t) => t.id);
    const orderChanged = !deepEqual(sharedBeforeOrder, sharedAfterOrder);

    const trialDiffs = [];
    for (const trialId of trialOrder) {
      const bt = beforeTrials.get(trialId);
      const at = afterTrials.get(trialId);
      if (bt && at && deepEqual(bt, at)) continue;
      if (!bt && at) {
        trialDiffs.push({
          id: trialId,
          title: at.title,
          trialType: at.trialType || 'code',
          status: 'added',
          changedFields: [],
          after: at,
        });
      } else if (bt && !at) {
        trialDiffs.push({
          id: trialId,
          title: bt.title,
          trialType: bt.trialType || 'code',
          status: 'removed',
          changedFields: [],
          before: bt,
        });
      } else {
        trialDiffs.push({
          id: trialId,
          title: at.title,
          trialType: at.trialType || 'code',
          status: 'modified',
          changedFields: getChangedTrialFields(bt, at),
          before: bt,
          after: at,
        });
      }
    }

    if (metaDiffMarkdown || trialDiffs.length > 0 || orderChanged) {
      realmDiffs.push({
        id: realmId,
        name: ar.name,
        number: ar.number,
        status: 'modified',
        metaDiffMarkdown,
        trials: trialDiffs,
        orderChanged,
      });
    }
  }

  return {
    id: eraId,
    name: eraName,
    status,
    eraMetaChanges,
    realms: realmDiffs,
    hasChanges: status !== 'modified' || eraMetaChanges.length > 0 || realmDiffs.length > 0,
  };
}

function diffIdArray(beforeArr = [], afterArr = [], idField = 'id') {
  const beforeMap = new Map(beforeArr.map((item) => [item[idField], item]));
  const afterMap = new Map(afterArr.map((item) => [item[idField], item]));
  const added = [];
  const removed = [];
  const modified = [];

  for (const item of afterArr) {
    const prev = beforeMap.get(item[idField]);
    if (!prev) {
      added.push(item);
    } else if (!deepEqual(prev, item)) {
      modified.push({ before: prev, after: item });
    }
  }
  for (const item of beforeArr) {
    if (!afterMap.has(item[idField])) {
      removed.push(item);
    }
  }
  return { added, removed, modified };
}

export function diffGenericContent(filePath, beforeObj, afterObj) {
  if (deepEqual(beforeObj, afterObj)) return null;
  const lines = [];

  if (filePath === 'content/game.json') {
    for (const field of ['title', 'version', 'currencyName', 'terminology', 'globalDifficultyOverride', 'eraOrder']) {
      if (!deepEqual(beforeObj?.[field], afterObj?.[field])) {
        lines.push(
          `- **\`${field}\`**: ${formatInlineValue(beforeObj?.[field])} → ${formatInlineValue(afterObj?.[field])}`
        );
      }
    }
    for (const [key, label] of [
      ['npcs', 'NPCs'],
      ['conceptProgression', 'Concept Progression'],
    ]) {
      if (!deepEqual(beforeObj?.[key], afterObj?.[key])) {
        const d = diffIdArray(beforeObj?.[key] || [], afterObj?.[key] || []);
        lines.push('', `**${label}**`);
        for (const item of d.added) {
          lines.push(`- ➕ Added \`${item.id}\` (${item.name || item.label || ''})`);
        }
        for (const item of d.removed) {
          lines.push(`- ➖ Removed \`${item.id}\` (${item.name || item.label || ''})`);
        }
        for (const { before, after } of d.modified) {
          const changed = Object.keys({ ...before, ...after }).filter((k) => !deepEqual(before[k], after[k]));
          lines.push(`- ✏️ Updated \`${after.id}\` (${changed.map((k) => `\`${k}\``).join(', ')})`);
        }
      }
    }
  } else if (filePath === 'content/catalog.json') {
    if (!deepEqual(beforeObj?.characterCreation, afterObj?.characterCreation)) {
      lines.push('- ✏️ Updated `characterCreation` settings');
      if (!deepEqual(beforeObj?.characterCreation?.starterCode, afterObj?.characterCreation?.starterCode)) {
        lines.push(
          '',
          renderCodeChange(
            'Character Creation Starter Code',
            beforeObj?.characterCreation?.starterCode,
            afterObj?.characterCreation?.starterCode
          )
        );
      }
    }
    if (!deepEqual(beforeObj?.unlockables, afterObj?.unlockables)) {
      const d = diffIdArray(beforeObj?.unlockables || [], afterObj?.unlockables || []);
      lines.push('', '**Workshop Unlockables**');
      for (const item of d.added) {
        lines.push(`- ➕ Added \`${item.id}\`: **${item.name}** (${item.shardCost} shards) — \`${item.functionCall}\``);
      }
      for (const item of d.removed) {
        lines.push(`- ➖ Removed \`${item.id}\`: **${item.name}**`);
      }
      for (const { before, after } of d.modified) {
        const changed = Object.keys({ ...before, ...after }).filter((k) => !deepEqual(before[k], after[k]));
        lines.push(
          `- ✏️ Updated \`${after.id}\` (**${after.name}**): ${changed.map((k) => `\`${k}\``).join(', ')}`
        );
      }
    }
  }

  return {
    filePath,
    markdown: lines.join('\n').trim() || '- Content updated.',
  };
}

function statusBadge(status) {
  if (status === 'added') return '➕ Added';
  if (status === 'removed') return '➖ Removed';
  return '✏️ Modified';
}

/**
 * Build the complete Markdown review report from maps of `{ [repoPath]: parsedJson }`.
 */
export function buildCurriculumReviewReport({
  baseFiles = {},
  headFiles = {},
  maxChars = null,
} = {}) {
  const allPaths = Array.from(new Set([...Object.keys(baseFiles), ...Object.keys(headFiles)]))
    .filter((p) => isCurriculumFile(p))
    .sort();

  const eraDiffs = [];
  const otherDiffs = [];

  for (const filePath of allPaths) {
    const beforeObj = baseFiles[filePath] ?? null;
    const afterObj = headFiles[filePath] ?? null;
    if (deepEqual(beforeObj, afterObj)) continue;

    if (ERA_FILE_RE.test(filePath)) {
      const d = diffEra(beforeObj, afterObj);
      if (d.hasChanges) eraDiffs.push({ filePath, ...d });
    } else {
      const d = diffGenericContent(filePath, beforeObj, afterObj);
      if (d) otherDiffs.push(d);
    }
  }

  if (eraDiffs.length === 0 && otherDiffs.length === 0) {
    return {
      hasChanges: false,
      truncated: false,
      stats: { trialsAdded: 0, trialsModified: 0, trialsRemoved: 0, realmsChanged: 0, filesChanged: 0 },
      markdown: `${COMMENT_MARKER}\n## Curriculum Review\n\nNo semantic curriculum changes detected in \`content/\`.\n`,
    };
  }

  const stats = {
    trialsAdded: 0,
    trialsModified: 0,
    trialsRemoved: 0,
    realmsChanged: 0,
    filesChanged: eraDiffs.length + otherDiffs.length,
  };

  const summaryRows = [];
  for (const era of eraDiffs) {
    for (const realm of era.realms) {
      stats.realmsChanged += 1;
      if (realm.trials.length === 0) {
        summaryRows.push(
          `| ${escapeTableCell(era.name)} | Realm ${realm.number}: ${escapeTableCell(realm.name)} | *(realm metadata)* | ${statusBadge(realm.status)} | ${realm.orderChanged ? 'trial order changed' : 'metadata/story'} |`
        );
      }
      for (const trial of realm.trials) {
        if (trial.status === 'added') stats.trialsAdded += 1;
        else if (trial.status === 'removed') stats.trialsRemoved += 1;
        else stats.trialsModified += 1;

        const details =
          trial.status === 'modified'
            ? trial.changedFields.map((f) => `\`${f}\``).join(', ')
            : `\`${trial.trialType}\``;
        summaryRows.push(
          `| ${escapeTableCell(era.name)} | Realm ${realm.number}: ${escapeTableCell(realm.name)} | \`${trial.id}\` ${escapeTableCell(trial.title)} | ${statusBadge(trial.status)} | ${details} |`
        );
      }
    }
  }

  const totalTrialsChanged = stats.trialsAdded + stats.trialsModified + stats.trialsRemoved;
  const openByDefault = totalTrialsChanged <= 3;

  const lines = [
    COMMENT_MARKER,
    '## Curriculum Review',
    '',
    `**${stats.filesChanged}** file(s) · **${stats.realmsChanged}** realm(s) · **+${stats.trialsAdded}** added / **~${stats.trialsModified}** modified / **-${stats.trialsRemoved}** removed trial(s)`,
  ];

  if (summaryRows.length > 0) {
    lines.push(
      '',
      '| Era | Realm | Trial | Status | Changes |',
      '| --- | --- | --- | --- | --- |',
      ...summaryRows
    );
  }

  for (const era of eraDiffs) {
    lines.push('', `### ${era.name} (\`${era.filePath}\`)`);
    if (era.eraMetaChanges.length > 0) {
      lines.push('', '**Era Metadata Changes**');
      for (const change of era.eraMetaChanges) {
        lines.push(
          `- \`${change.field}\`: ${formatInlineValue(change.before)} → ${formatInlineValue(change.after)}`
        );
      }
    }

    for (const realm of era.realms) {
      lines.push('', `#### Realm ${realm.number}: ${realm.name} (\`${realm.id}\`) — ${statusBadge(realm.status)}`);
      if (realm.orderChanged) {
        lines.push('', '> ℹ️ Trial order within this realm changed.');
      }
      if (realm.metaDiffMarkdown) {
        lines.push('', '<details>', '<summary>Realm story, dragon & cutscene changes</summary>', '', realm.metaDiffMarkdown, '', '</details>');
      }

      for (const trial of realm.trials) {
        const openAttr = openByDefault ? ' open' : '';
        const summaryLabel = `${statusBadge(trial.status)} · <code>${trial.id}</code> — ${trial.title} (<code>${trial.trialType}</code>)`;
        const body =
          trial.status === 'added'
            ? renderTrialMarkdown(trial.after)
            : trial.status === 'removed'
              ? renderTrialMarkdown(trial.before)
              : renderTrialDiffMarkdown(trial.before, trial.after);

        lines.push(
          '',
          `<details${openAttr}>`,
          `<summary>${summaryLabel}</summary>`,
          '',
          body,
          '',
          '</details>'
        );
      }
    }
  }

  for (const other of otherDiffs) {
    lines.push('', `### \`${other.filePath}\``, '', other.markdown);
  }

  let markdown = `${lines.join('\n')}\n`;
  let truncated = false;
  if (typeof maxChars === 'number' && maxChars > 0 && markdown.length > maxChars) {
    truncated = true;
    const notice =
      '\n\n---\n> ⚠️ **Truncated for PR comment length limit.** Open the **Curriculum Review** job summary in the GitHub Actions run to view the full rendered diff.\n';
    const budget = Math.max(200, maxChars - notice.length);
    let cut = markdown.slice(0, budget);
    // Avoid leaving an unclosed code fence
    const fenceCount = (cut.match(/^`{3,}/gm) || []).length;
    if (fenceCount % 2 === 1) {
      cut += '\n```';
    }
    markdown = `${cut}${notice}`;
  }

  return {
    hasChanges: true,
    truncated,
    stats,
    markdown,
  };
}

function runGit(args, cwd) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 50 * 1024 * 1024 });
}

function readJsonAtGitRef(ref, filePath, cwd) {
  try {
    const raw = runGit(['show', `${ref}:${filePath}`], cwd);
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function readJsonFromDisk(filePath, cwd) {
  const fullPath = path.join(cwd, filePath);
  if (!fs.existsSync(fullPath)) return null;
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

export function collectGitCurriculumFiles({ baseRef, headRef = 'HEAD', workingTree = false, cwd = process.cwd() }) {
  const diffArgs = workingTree
    ? ['diff', '--name-only', baseRef, '--', 'content/']
    : ['diff', '--name-only', `${baseRef}...${headRef}`, '--', 'content/'];
  const changedOutput = runGit(diffArgs, cwd).trim();
  const changedPaths = changedOutput
    ? changedOutput
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((p) => isCurriculumFile(p))
    : [];

  if (workingTree) {
    const untracked = runGit(['ls-files', '--others', '--exclude-standard', '--', 'content/'], cwd).trim();
    if (untracked) {
      for (const p of untracked.split(/\r?\n/)) {
        const trimmed = p.trim();
        if (isCurriculumFile(trimmed) && !changedPaths.includes(trimmed)) {
          changedPaths.push(trimmed);
        }
      }
    }
  }

  const baseFiles = {};
  const headFiles = {};
  for (const filePath of changedPaths) {
    baseFiles[filePath] = readJsonAtGitRef(baseRef, filePath, cwd);
    headFiles[filePath] = workingTree ? readJsonFromDisk(filePath, cwd) : readJsonAtGitRef(headRef, filePath, cwd);
  }
  return { baseFiles, headFiles, changedPaths };
}

function parseCliArgs(argv) {
  const opts = {
    base: 'origin/main',
    head: 'HEAD',
    workingTree: false,
    out: null,
    commentOut: null,
    summary: false,
    maxCommentChars: DEFAULT_MAX_COMMENT_CHARS,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--base') opts.base = argv[++i];
    else if (arg === '--head') opts.head = argv[++i];
    else if (arg === '--working-tree') opts.workingTree = true;
    else if (arg === '--out') opts.out = argv[++i];
    else if (arg === '--comment-out') opts.commentOut = argv[++i];
    else if (arg === '--summary') opts.summary = true;
    else if (arg === '--max-comment-chars') opts.maxCommentChars = Number(argv[++i]);
  }
  return opts;
}

function main() {
  process.stdout.on('error', (err) => {
    if (err?.code === 'EPIPE') process.exit(0);
    throw err;
  });
  const opts = parseCliArgs(process.argv.slice(2));
  const { baseFiles, headFiles } = collectGitCurriculumFiles({
    baseRef: opts.base,
    headRef: opts.head,
    workingTree: opts.workingTree,
  });

  const fullReport = buildCurriculumReviewReport({ baseFiles, headFiles, maxChars: null });
  const commentReport = buildCurriculumReviewReport({
    baseFiles,
    headFiles,
    maxChars: opts.maxCommentChars,
  });

  if (opts.out) {
    fs.writeFileSync(opts.out, fullReport.markdown, 'utf8');
  }
  if (opts.commentOut) {
    fs.writeFileSync(opts.commentOut, commentReport.markdown, 'utf8');
  }
  if (opts.summary && process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${fullReport.markdown}\n`, 'utf8');
  }
  if (!opts.out && !opts.commentOut) {
    process.stdout.write(fullReport.markdown);
  }
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectRun) {
  main();
}
