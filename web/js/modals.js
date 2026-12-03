// Interactive Modals: NPC Dialogue, Chest Pickup, Python Trial, Bram's Workshop, Dragon Rescue

import { audio } from './audio.js?v=20261201c';
import { t, tPlural } from './i18n.js?v=20261203c';
import { renderLanguageSelectHtml } from './languagePicker.js?v=20261201a';
import { music } from './music.js?v=20261201c';
import { pyRunner } from './pyRunner.js?v=20261203c';
import { BossArenaRenderer, drawBossPortrait } from './bossArena.js?v=20261203c';
import { phaseTests, runsFromResult } from './bossTests.js?v=20261130a';
import {
  attachAutocomplete,
  buildBossBattleSuggestions,
  buildTrialSuggestions,
  buildWorkshopSuggestions,
  mergeLiveCodeSuggestions,
} from './autocomplete.js?v=20261203c';
import { renderQrSvg } from './qr.js?v=20261127n';
import {
  buildChallengeObjectiveHtml,
  renderSafeMarkdown,
  resolveBonusKitEquip,
  resolveDifficulty,
} from './onboarding.js?v=20261203c';

export {
  buildChallengeObjectiveHtml,
  renderSafeMarkdown,
  resolveBonusKitEquip,
  resolveDifficulty,
};

function sanitizeAttemptErrorType(raw) {
  if (typeof raw !== 'string') return null;
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9_.:-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  return cleaned || null;
}

const VALID_DIFFICULTY_MODES = new Set(['explorer', 'standard', 'challenge']);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderTrialBriefHtml({
  trial,
  isMultipleChoice = false,
  isFixBug = false,
  unlockItem = null,
  objectiveHtml = null,
  objectiveId = '',
  bugHtml = null,
  bugId = '',
}) {
  const rawPrompt = String(trial.storyPrompt || '').trim();
  const rawObjective = String(trial.objective || '').trim();
  const primaryText = rawPrompt || rawObjective;
  const primaryNorm = primaryText.toLowerCase();
  const objectiveNorm = rawObjective.toLowerCase();

  // Avoid repeating the objective verbatim when storyPrompt already contains it (e.g., Era 3–4 trials)
  // or when storyPrompt was empty and objective was promoted to the primary text.
  const showGoalRow =
    Boolean(objectiveHtml) ||
    (Boolean(rawObjective) && Boolean(rawPrompt) && !primaryNorm.includes(objectiveNorm));

  const rawBugSummary = isFixBug
    ? String(trial.bugSummary || t('trial.bug.defaultSpell')).trim()
    : '';
  const bugNorm = rawBugSummary.toLowerCase();
  const showBugNote =
    isFixBug &&
    (Boolean(bugHtml) ||
      (Boolean(rawBugSummary) &&
        !primaryNorm.includes(bugNorm) &&
        (!showGoalRow || !objectiveNorm.includes(bugNorm))));

  const showGoalStrip = showGoalRow || Boolean(unlockItem);
  const goalInner =
    objectiveHtml ??
    `<span class="trial-goal-label">${isMultipleChoice ? t('trial.brief.question') : t('trial.brief.goal')}</span> <span class="trial-goal-text">${renderSafeMarkdown(rawObjective)}</span>`;

  return `
    <section class="trial-brief-card${isFixBug ? ' is-fix-bug' : ''}" aria-label="${t('trial.brief.ariaLabel')}">
      <div class="trial-brief-kicker">${isFixBug ? t('trial.brief.kickerBug') : t('trial.brief.kickerChallenge')}</div>
      ${primaryText ? `<p class="trial-problem-text">${renderSafeMarkdown(primaryText)}</p>` : ''}
      ${
        showBugNote
          ? `<p class="trial-bug-note"><span class="trial-bug-note-label">${t('trial.brief.bugReport')}</span> <span${bugId ? ` id="${bugId}"` : ''}>${bugHtml ?? renderSafeMarkdown(rawBugSummary)}</span></p>`
          : ''
      }
      ${
        showGoalStrip
          ? `
            <div class="trial-goal-strip">
              ${showGoalRow ? `<div${objectiveId ? ` id="${objectiveId}"` : ''} class="trial-goal-row">${goalInner}</div>` : ''}
              ${
                unlockItem
                  ? `<div class="trial-unlock-note">${t('trial.unlockNote', {
            item: escapeHtml(unlockItem.name),
            call: escapeHtml(unlockItem.functionCall),
          })}</div>`
                  : ''
              }
            </div>
          `
          : ''
      }
    </section>
  `;
}

const BASE_QUICK_KEYS = [
  { label: '⇥ Indent', insert: '    ', cursorOffset: 4 },
  { label: '( )', insert: '()', cursorOffset: 1 },
  { label: '" "', insert: '""', cursorOffset: 1 },
  { label: ':', insert: ':', cursorOffset: 1 },
  { label: '=', insert: ' = ', cursorOffset: 3 },
  { label: '==', insert: ' == ', cursorOffset: 4 },
  { label: '_', insert: '_', cursorOffset: 1 },
  { label: '+', insert: ' + ', cursorOffset: 3 },
  { label: '-', insert: ' - ', cursorOffset: 3 },
  { label: '*', insert: ' * ', cursorOffset: 3 },
];

function getQuickKeysForContext({ useTrainingSpells = false } = {}) {
  if (useTrainingSpells) {
    return [
      ...BASE_QUICK_KEYS,
      { label: 'say()', insert: 'say()', cursorOffset: 4 },
      { label: 'shout()', insert: 'shout()', cursorOffset: 6 },
    ];
  }
  return [
    ...BASE_QUICK_KEYS,
    { label: 'print()', insert: 'print()', cursorOffset: 6 },
  ];
}

export const HERO_FORGE_QUICK_KEYS = [
  { label: '" "', insert: '""', cursorOffset: 1 },
  { label: '( )', insert: '()', cursorOffset: 1 },
  { label: '_', insert: '_', cursorOffset: 1 },
  { label: 'set_name()', insert: 'set_name("")', cursorOffset: 10 },
  { label: 'confirm_hero()', insert: 'confirm_hero()', cursorOffset: 14 },
];

export function renderQuickKeysHtml(id, keys) {
  return `
    <div id="${id}" class="py-quick-keys" aria-label="${t('editor.quickKeys.ariaLabel')}">
      ${keys.map(
        (k, idx) => `<button type="button" class="py-qk-btn" data-qk-idx="${idx}">${escapeHtml(k.label)}</button>`
      ).join('')}
    </div>
  `;
}

export function wireQuickKeysBar(barEl, textarea, keys) {
  if (!barEl || !textarea) return;
  barEl.querySelectorAll('.py-qk-btn').forEach((btn) => {
    const insertKey = (e) => {
      e.preventDefault();
      const spec = keys[Number(btn.dataset.qkIdx)];
      if (!spec) return;
      textarea.focus();
      const start = textarea.selectionStart ?? textarea.value.length;
      const end = textarea.selectionEnd ?? start;
      const val = textarea.value;
      textarea.value = val.slice(0, start) + spec.insert + val.slice(end);
      const nextPos = start + spec.cursorOffset;
      textarea.selectionStart = textarea.selectionEnd = nextPos;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    };
    btn.addEventListener('pointerdown', insertKey);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  });
}

export function attachCodeEditorKeys(textarea, onRun) {
  textarea.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      textarea.value = val.substring(0, start) + '    ' + val.substring(end);
      textarea.selectionStart = textarea.selectionEnd = start + 4;
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    } else if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const val = textarea.value;
      const lineStart = val.lastIndexOf('\n', start - 1) + 1;
      const currentLine = val.substring(lineStart, start);
      const leadingSpaces = (currentLine.match(/^ */) || [''])[0];
      const trimmed = currentLine.trim();
      const extraIndent = trimmed.endsWith(':') && !trimmed.startsWith('#') ? '    ' : '';
      const nextIndent = leadingSpaces + extraIndent;
      if (nextIndent.length > 0) {
        e.preventDefault();
        const insert = '\n' + nextIndent;
        textarea.value = val.substring(0, start) + insert + val.substring(end);
        textarea.selectionStart = textarea.selectionEnd = start + insert.length;
        textarea.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      if (onRun) onRun();
    }
  });
}

export function attachCodeGutter(textarea, gutterEl, highlightsEl) {
  if (!textarea || !gutterEl || !highlightsEl) {
    return { setMarks: () => {}, update: () => {}, scrollToLine: () => {} };
  }
  let lineMarks = new Map();

  const syncScroll = () => {
    gutterEl.scrollTop = textarea.scrollTop;
    highlightsEl.scrollTop = textarea.scrollTop;
  };

  const render = () => {
    const lines = String(textarea.value || '').split('\n');
    let maxMarked = 0;
    for (const ln of lineMarks.keys()) {
      if (Number(ln) > maxMarked) maxMarked = Number(ln);
    }
    const count = Math.max(lines.length, maxMarked, 6);
    const gutterHtml = [];
    const hlHtml = [];
    for (let i = 1; i <= count; i += 1) {
      const mark = lineMarks.get(i);
      const cls = mark ? ` ${mark.kind}` : '';
      const numLabel = mark?.icon ? `${mark.icon}${i}` : String(i);
      gutterHtml.push(`<div class="code-gutter-line${cls}">${escapeHtml(numLabel)}</div>`);
      const badge = mark?.badge ? `<span class="code-hl-badge">${escapeHtml(mark.badge)}</span>` : '';
      hlHtml.push(`<div class="code-hl-line${cls}">${badge}</div>`);
    }
    gutterEl.innerHTML = gutterHtml.join('');
    highlightsEl.innerHTML = hlHtml.join('');
    syncScroll();
  };

  const scrollToLine = (lineNum) => {
    const n = Number(lineNum);
    if (!n || n < 1) return;
    const targetTop = Math.max(0, (n - 3) * 22);
    if (textarea.scrollHeight > textarea.clientHeight) {
      textarea.scrollTop = targetTop;
      syncScroll();
    }
  };

  textarea.addEventListener('input', render);
  textarea.addEventListener('scroll', syncScroll);
  render();

  return {
    setMarks(marksMap) {
      lineMarks = marksMap instanceof Map ? marksMap : new Map();
      render();
    },
    update: render,
    scrollToLine,
  };
}

export class ModalManager {
  constructor(backdropEl, contentEl, { sprites, onPauseChange }) {
    this.backdrop = backdropEl;
    this.content = contentEl;
    this.content.setAttribute('tabindex', '-1');
    this.sprites = sprites;
    this.onPauseChange = onPauseChange;
    this.cleanupFns = [];
    this.closeCleanupFns = [];
    this.allowBackdropClose = true;

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop && this.allowBackdropClose) {
        this.close();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.backdrop.classList.contains('hidden') && this.allowBackdropClose) {
        e.preventDefault();
        this.close();
      }
    });
  }

  isOpen() {
    return !this.backdrop.classList.contains('hidden');
  }

  open(html, sizeClass = '', { allowBackdropClose = true } = {}) {
    this.runCleanups();
    this.allowBackdropClose = allowBackdropClose;
    this.content.className = `modal-card ${sizeClass}`.trim();
    this.content.innerHTML = html;
    this.content.scrollTop = 0;
    this.backdrop.classList.remove('hidden');
    this.content.focus({ preventScroll: true });
    if (this.onPauseChange) this.onPauseChange(true);
  }

  close() {
    this.runCleanups();
    this.runCloseCleanups();
    this.allowBackdropClose = true;
    this.backdrop.classList.add('hidden');
    this.content.innerHTML = '';
    music.setDucked(false);
    if (this.onPauseChange) this.onPauseChange(false);
  }

  addCleanup(fn) {
    this.cleanupFns.push(fn);
  }

  runCleanups() {
    while (this.cleanupFns.length) {
      try {
        this.cleanupFns.pop()();
      } catch {
        // ignore
      }
    }
  }

  addCloseCleanup(fn) {
    this.closeCleanupFns.push(fn);
  }

  runCloseCleanups() {
    while (this.closeCleanupFns.length) {
      try {
        this.closeCleanupFns.pop()();
      } catch {
        // ignore
      }
    }
  }

  // ==================== NPC DIALOGUE MODAL ====================
  openNpcDialogue({ npc, spriteKey, message, eraKey, extraAction }) {
    audio.playClick();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${escapeHtml(npc.name)}</h2>
          <div class="modal-badges">
            <span class="pill pill-blue">${escapeHtml(npc.role)}</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>
      <div class="dialogue-box">
        <canvas id="modal-npc-canvas" width="64" height="64" class="pixel-canvas npc-portrait-canvas"></canvas>
        <div>
          <p class="dialogue-text">${escapeHtml(message)}</p>
          <p class="dialogue-catchphrase">"${escapeHtml(npc.catchphrase)}"</p>
        </div>
      </div>
      <div class="modal-footer">
        ${extraAction ? `<button type="button" id="modal-extra-action" class="btn btn-gold">${escapeHtml(extraAction.label)}</button>` : ''}
        <button type="button" class="btn btn-primary" data-close>${t('modal.got-it')}</button>
      </div>
      `,
      'modal-compact'
    );

    const npcCanvas = this.content.querySelector('#modal-npc-canvas');
    if (npcCanvas) {
      const isSmooth3D = eraKey === '64bit' || eraKey === '128bit';
      if (isSmooth3D) {
        npcCanvas.width = 96;
        npcCanvas.height = 96;
        npcCanvas.classList.remove('pixel-canvas');
      }
      let tick = 0;
      const drawPortrait = () => {
        const ctx = npcCanvas.getContext('2d');
        ctx.clearRect(0, 0, npcCanvas.width, npcCanvas.height);
        ctx.imageSmoothingEnabled = isSmooth3D;
        this.sprites.drawPortraitBackdrop(ctx, npcCanvas.width, npcCanvas.height, eraKey, 'meadow');
        const bob = this.sprites.normalizeEra(eraKey) !== '8bit' ? Math.round(Math.sin(tick * 0.4) * (isSmooth3D ? 2 : 1.5)) : 0;
        const pad = isSmooth3D ? 6 : 8;
        this.sprites.drawNpc(ctx, spriteKey, eraKey, pad, pad + bob, npcCanvas.width - pad * 2, npcCanvas.height - pad * 2);
        tick += 1;
      };
      drawPortrait();
      const iv = setInterval(drawPortrait, 180);
      this.addCleanup(() => clearInterval(iv));
    }

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    if (extraAction) {
      const extraBtn = this.content.querySelector('#modal-extra-action');
      extraBtn?.addEventListener('click', () => {
        this.close();
        extraAction.onClick();
      });
    }

    // Focus the dismiss button, never the extra action, so Enter closes the
    // dialogue instead of firing a side effect like opening a trial.
    const dismissBtn = this.content.querySelector('.modal-footer [data-close]');
    dismissBtn?.focus();
  }

  // ==================== CHEST PICKUP MODAL ====================
  openChestModal({ label, shardReward, totalShards }) {
    audio.playChest();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.treasure-chest-opened')}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">${escapeHtml(label)}</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>
      <div class="dragon-rescue-banner">
        <p class="dialogue-text">
          ${t('chest.youFound', { shards: Number(shardReward) || 0 })}
        </p>
        <p class="muted-text">${t('chest.youNowHave', { shards: Number(totalShards) || 0 })}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-close>${t('modal.awesome')}</button>
      </div>
      `,
      'modal-compact'
    );

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    const dismissBtn = this.content.querySelector('.modal-footer [data-close]');
    dismissBtn?.focus();
  }

  // ==================== EASTER EGG DISCOVERY MODAL ====================
  openEasterEggModal({ entity, alreadyFound, shardReward, totalEggs, bonusHints }) {
    audio.playSecretFound();
    const toNextHint = totalEggs % 2 === 1 ? 1 : 2;
    const hintLine =
      !alreadyFound && totalEggs % 2 === 0
        ? t('egg.unlockedBonusHint')
        : tPlural('egg.findMore', toNextHint, { hints: bonusHints });

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.secret-easter-egg-found')}</h2>
          <div class="modal-badges">
            <span class="pill pill-violet">${t('modal.hidden-secret')}</span>
            ${alreadyFound ? `<span class="pill pill-green">${t('egg.pill.discovered')}</span>` : `<span class="pill pill-gold">${t('reward.shardPill', { shards: shardReward })}</span>`}
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>
      <div class="kit-reward-card">
        <h3 style="margin:0; color:var(--accent-gold);">${escapeHtml(entity.title || entity.label)}</h3>
        <p class="dialogue-text">${escapeHtml(entity.message || t('dialogue.secret.default'))}</p>
        <p class="muted-text" style="margin:0;">${hintLine}</p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-primary" data-close>${t('modal.awesome-2')}</button>
      </div>
      `,
      'modal-compact'
    );

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    const dismissBtn = this.content.querySelector('.modal-footer [data-close]');
    dismissBtn?.focus();
  }

  // ==================== PYTHON TRIAL MODAL ====================
  openTrialModal({
    trial,
    realm,
    era,
    gameConfig,
    catalog,
    save,
    alreadySolved,
    unlockNote,
    bonusHints = 0,
    onEquipKitReward,
    savedDraft,
    onDraftChange,
    onDraftFlush,
    onDraftClear,
    onSolved,
    onAttempt,
    isBossTrial = false,
    onClose,
  }) {
    audio.playClick();
    if (isBossTrial || trial?.trialType === 'boss_battle') {
      music.setTheme('bossBattle', { debounce: false });
    }
    if (onClose) {
      this.addCloseCleanup(onClose);
    }
    music.setDucked(true);
    const diff = resolveDifficulty(gameConfig, realm, trial, save);
    let currentMode = VALID_DIFFICULTY_MODES.has(diff.mode) ? diff.mode : 'standard';
    let hintsUsed = 0;
    let workedExampleShown = false;
    let failedAttempts = 0;
    const CHALLENGE_BONUS_SHARDS = 10;
    let trialOpenedAt = Date.now();
    const baseMaxHints = diff.maxHintsAllowed ?? 3;
    const getEffectiveMaxHints = () =>
      currentMode === 'challenge'
        ? Math.min(1, baseMaxHints)
        : Math.min(4, baseMaxHints + (bonusHints > 0 ? bonusHints : 0));
    const maxHints = getEffectiveMaxHints();

    const getHintGateMessage = (nextTierNum, isMc) => {
      if (nextTierNum === 2 && failedAttempts < 1) {
        return isMc
          ? t('hint.gate.firstAnswer')
          : t('hint.gate.firstRun');
      }
      if (nextTierNum >= 3 && failedAttempts < 2) {
        const remaining = 2 - failedAttempts;
        return isMc
          ? tPlural('hint.gate.moreAnswers', remaining, { tier: nextTierNum })
          : tPlural('hint.gate.moreRuns', remaining, { tier: nextTierNum });
      }
      return null;
    };

    const isTrialSolvedInSave = () =>
      Boolean(
        (Array.isArray(save?.solvedTrials) && save.solvedTrials.includes(trial.id)) ||
          (Array.isArray(save?.completedTrials) && save.completedTrials.includes(trial.id))
      );

    const computeDurationMs = () =>
      Math.max(0, Math.min(86400000, Math.round(Date.now() - trialOpenedAt)));

    const buildTier4SecretHint = () => {
      if (trial.trialType === 'multiple_choice') {
        const right = (trial.choices || []).find((c) => c.id === trial.correctChoiceId);
        return right
          ? t('hint.secretAnswer', { label: right.label, explanation: right.explanation || '' })
          : t('trial.choice.retryHint');
      }
      return t('hint.secretSolutionGuide', { solution: trial.referenceSolution || '' });
    };

    const hintTiers = [
      { key: 'tier1_nudge', label: t('hint.tier1') },
      { key: 'tier2_pattern', label: t('hint.tier2') },
      { key: 'tier3_walkthrough', label: t('hint.tier3Steps') },
      { key: 'tier4_secret', label: t('hint.tier4Secret'), customText: buildTier4SecretHint() },
    ];

    const renderHintBoxHtml = (tier) => {
      if (tier.key === 'tier4_secret' && trial.trialType !== 'multiple_choice' && trial.referenceSolution) {
        return `
          <div class="hint-box" style="margin-bottom:8px;">
            <div class="hint-box-title">🐉 ${escapeHtml(tier.label)}</div>
            <div style="margin-bottom:6px;">${t('modal.here-is-a-working')}</div>
            <pre class="mc-code-snippet"><code>${escapeHtml(trial.referenceSolution.trim())}</code></pre>
          </div>
        `;
      }
      const text = tier.customText ?? trial.hints?.[tier.key] ?? '';
      return `
        <div class="hint-box" style="margin-bottom:8px;">
          <div class="hint-box-title">🐉 ${escapeHtml(tier.label)}</div>
          <div>${renderSafeMarkdown(text)}</div>
        </div>
      `;
    };

    const buildWorkedExampleHtml = () => {
      if (trial.trialType === 'multiple_choice') {
        const right = (trial.choices || []).find((c) => c.id === trial.correctChoiceId);
        if (!right) return '';
        return `
          <div class="hint-box" style="margin-bottom:8px; border-color: var(--accent-emerald);">
            <div class="hint-box-title">${t('modal.pip-s-worked-example')}</div>
            <div style="margin-bottom:6px;">${t('hint.allUsedChoice', {
              answer: `<strong>${escapeHtml(right.label)}</strong>`,
            })}</div>
            ${right.code ? `<pre class="mc-code-snippet" style="margin-bottom:6px;"><code>${escapeHtml(right.code)}</code></pre>` : ''}
            <div>${renderSafeMarkdown(right.explanation || '')}</div>
          </div>
        `;
      }
      const sol = (trial.referenceSolution || '').trim();
      if (!sol) return '';
      return `
        <div class="hint-box" style="margin-bottom:8px; border-color: var(--accent-emerald);">
          <div class="hint-box-title">${t('modal.pip-s-worked-example-2')}</div>
          <div style="margin-bottom:6px;">${t('modal.all-hints-used-here')}</div>
          <pre class="mc-code-snippet"><code>${escapeHtml(sol)}</code></pre>
        </div>
      `;
    };

    const unlockItem = trial.unlockId
      ? (catalog.unlockables || []).find((u) => u.id === trial.unlockId)
      : null;

    const conceptLabels = (trial.concepts || []).map((cid) => {
      const found = (gameConfig.conceptProgression || []).find((c) => c.id === cid);
      return found ? found.label : cid;
    });

    const hasIntroChoice = Boolean(
      trial.trialType !== 'multiple_choice' &&
        trial.introChoice &&
        Array.isArray(trial.introChoice.choices) &&
        trial.introChoice.choices.length > 0
    );

    let activeDraft = savedDraft;
    let practiceDraft = null;
    const hasExistingDraft = (() => {
      if (!trial.starterCode || typeof activeDraft !== 'string' || !activeDraft.trim()) return false;
      const starterText = trial.starterCode[currentMode] || trial.starterCode.standard || '';
      return activeDraft !== starterText;
    })();

    const renderCompletedSummary = () => {
      const useTrainingSpells = era?.id === 'era-01-8bit';
      const trialQuickKeys = getQuickKeysForContext({ useTrainingSpells });

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>✓ ${escapeHtml(trial.title)}</h2>
            <div class="modal-badges">
              <span class="pill pill-green">✓ COMPLETED</span>
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
              ${bonusHints > 0 ? `<span class="pill pill-violet">${tPlural('trial.pill.bonusHints', bonusHints)}</span>` : ''}
              ${conceptLabels.map((l) => `<span class="pill pill-concept">${escapeHtml(l)}</span>`).join('')}
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        <div class="trial-complete-card">
          <div class="trial-complete-icon">✓</div>
          <h3 class="trial-complete-title">${t('modal.trial-already-mastered')}</h3>
          <p class="dialogue-text">
            ${t('trial.alreadyMasteredNote', { shards: trial.shardReward })}
          </p>
          <p class="muted-text" style="margin:0;">
            <strong>${t('modal.goal')}</strong> ${renderSafeMarkdown(trial.objective)}
          </p>
        </div>

        <div class="modal-footer">
          <button id="btn-trial-practice" class="btn btn-ghost">${t('modal.practice-again-no-extra')}</button>
          <button class="btn btn-primary" data-close>${t('modal.close')}</button>
        </div>
        `,
        'modal-compact'
      );

      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
      // Focus Close, not Practice Again, so Enter leaves the trial.
      this.content.querySelector('.modal-footer [data-close]')?.focus();
      this.content.querySelector('#btn-trial-practice')?.addEventListener('click', () => {
        audio.playClick();
        trialOpenedAt = Date.now();
        if (trial.trialType === 'multiple_choice') {
          renderMultipleChoiceView(true);
        } else if (trial.trialType === 'boss_battle' && trial.bossBattle) {
          renderBossBattleRecapView(true, false);
        } else if (hasIntroChoice) {
          renderIntroChoiceView(true);
        } else {
          renderEditorView(true);
        }
      });
    };

    const renderCelebrationView = ({ stdout, explanation, isPractice, solvedInChallenge = false }) => {
      const kit = trial.isBonus && trial.bonusKitReward && !isPractice ? trial.bonusKitReward : null;
      const kitEquip = kit ? resolveBonusKitEquip(kit) : null;
      const canEquipKit = Boolean(kitEquip && kitEquip.slot && kitEquip.value);
      const totalAwardedShards = (Number(trial.shardReward) || 0) + (solvedInChallenge ? CHALLENGE_BONUS_SHARDS : 0);

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>✓ ${escapeHtml(trial.title)}</h2>
            <div class="modal-badges">
              <span class="pill pill-green">${isPractice ? t('trial.done.pillPractice') : trial.isBonus ? t('trial.done.pillBonus') : trial.skillRuneFor ? t('trial.done.pillRune') : t('trial.done.pill')}</span>
              ${solvedInChallenge ? `<span class="pill pill-violet">${t('trial.pill.challengeMastered', { bonus: CHALLENGE_BONUS_SHARDS })}</span>` : ''}
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
            </div>
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        <div class="trial-complete-card">
          <div class="trial-complete-icon">${solvedInChallenge ? '🏆' : '✓'}</div>
          <h3 class="trial-complete-title">${isPractice ? t('trial.done.titlePractice') : solvedInChallenge ? t('trial.done.titleChallenge') : trial.isBonus ? t('trial.done.titleBonus') : trial.skillRuneFor ? t('trial.done.titleRune') : t('trial.done.title')}</h3>
          <p class="dialogue-text">
            ${
              isPractice
                ? t('trial.done.alreadyClaimed')
                : solvedInChallenge
                  ? t('trial.done.rewardChallenge', {
                      shards: totalAwardedShards,
                      bonus: CHALLENGE_BONUS_SHARDS,
                    })
                  : t('trial.done.reward', { shards: trial.shardReward })
            }
          </p>
          ${
            kit
              ? `
                <div class="kit-reward-card">
                  <div class="pill pill-violet">🎁 Personal Kit Reward Unlocked (FREE!)</div>
                  <strong style="font-size:16px; color:var(--accent-gold);">${escapeHtml(kit.name)}</strong>
                  <div class="muted-text" style="margin:0;">${renderSafeMarkdown(kit.description || '')}</div>
                  <div class="pill pill-gold">✨ +1 Bonus Hint Earned!</div>
                  ${canEquipKit ? `<button id="btn-equip-kit-now" type="button" class="btn btn-gold btn-sm">${t('modal.equip-now')}</button>` : ''}
                </div>
              `
              : ''
          }
          ${explanation ? `<div class="objective-box" style="width:100%; text-align:left;"><strong>${t('trial.pipExplains')}</strong> ${renderSafeMarkdown(explanation)}</div>` : ''}
          ${!isPractice && unlockNote ? `<div class="upgrade-callout" style="width:100%;">✨ ${renderSafeMarkdown(unlockNote)}</div>` : ''}
          ${!isPractice && unlockItem ? `<p class="muted-text" style="margin:0;">${t('trial.newBlueprint', { item: escapeHtml(unlockItem.name), call: escapeHtml(unlockItem.functionCall) })}</p>` : ''}
          ${stdout ? `<div class="console-stdout" style="width:100%; text-align:left;">${t('editor.outputLabel')}\n${escapeHtml(stdout)}</div>` : ''}
        </div>

        <div class="modal-footer">
          <button type="button" class="btn btn-primary btn-lg" data-close>${t('modal.continue-exploring')}</button>
        </div>
        `,
        'modal-compact'
      );

      if (canEquipKit) {
        const equipBtn = this.content.querySelector('#btn-equip-kit-now');
        equipBtn?.addEventListener('click', () => {
          audio.playForge();
          if (onEquipKitReward) onEquipKitReward(kit);
          equipBtn.textContent = '✓ Equipped!';
          equipBtn.disabled = true;
        });
      }

      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });

      // Focus the footer dismiss button, never the kit equip button, so Enter
      // leaves the celebration instead of firing a side effect.
      const dismissBtn = this.content.querySelector('.modal-footer [data-close]');
      dismissBtn?.focus();
    };

    const renderMultipleChoiceView = (isPractice) => {
      const choices = Array.isArray(trial.choices) ? trial.choices : [];
      const letters = ['A', 'B', 'C', 'D', 'E', 'F'];

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>${isPractice ? '✓ ' : '🧠 '}${escapeHtml(trial.title)}</h2>
            <div class="modal-badges">
              <span class="pill pill-violet">${t('modal.predict-choose')}</span>
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
              ${
                isPractice
                  ? `<span class="pill pill-green">${t('trial.pill.completedPractice')}</span>`
                  : `<span class="pill pill-gold">${t('reward.shardPill', { shards: trial.shardReward })}</span>`
              }
              ${bonusHints > 0 ? `<span class="pill pill-violet">${tPlural('trial.pill.bonusHints', bonusHints)}</span>` : ''}
              ${conceptLabels.map((l) => `<span class="pill pill-concept">${escapeHtml(l)}</span>`).join('')}
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        ${renderTrialBriefHtml({ trial, isMultipleChoice: true, isFixBug: false, unlockItem })}

        ${trial.codeSnippet ? `<pre class="mc-code-snippet"><code>${escapeHtml(trial.codeSnippet)}</code></pre>` : ''}

        <div id="mc-choices-grid" class="mc-choices-grid">
          ${choices
            .map(
              (c, idx) => `
              <button type="button" class="mc-choice-card" data-choice-id="${escapeHtml(c.id)}">
                <span class="mc-letter">${letters[idx] || idx + 1}</span>
                <div class="mc-choice-body">
                  <div class="mc-choice-label">${escapeHtml(c.label)}</div>
                  ${c.code ? `<pre class="mc-choice-code">${escapeHtml(c.code)}</pre>` : ''}
                </div>
              </button>
            `
            )
            .join('')}
        </div>

        <div class="editor-actions">
          <button id="btn-trial-hint" class="btn btn-gold" ${maxHints === 0 ? 'disabled' : ''}>
            ${t('hint.btn.ask', { n: 1, max: maxHints })}
          </button>
        </div>

        <div id="trial-hints-area" class="hidden"></div>

        <div id="trial-output" class="pip-console">
          <div class="pip-console-header">${t('modal.pip-says')}</div>
          <div class="pip-console-body">${t('modal.read-the-python-spell')}</div>
        </div>
        `,
        'modal-wide'
      );

      this.content.scrollTop = 0;

      const hintBtn = this.content.querySelector('#btn-trial-hint');
      const hintsArea = this.content.querySelector('#trial-hints-area');
      const outputEl = this.content.querySelector('#trial-output');

      hintBtn?.addEventListener('click', () => {
        const effMax = getEffectiveMaxHints();
        if (hintsUsed >= effMax) {
          if (effMax > 0 && hintsUsed < 4 && !workedExampleShown) {
            audio.playClick();
            workedExampleShown = true;
            const shown = hintTiers.slice(0, hintsUsed).map(renderHintBoxHtml);
            const exampleHtml = buildWorkedExampleHtml();
            if (exampleHtml) shown.push(exampleHtml);
            hintsArea.classList.remove('hidden');
            hintsArea.innerHTML = shown.join('');
            hintBtn.textContent = t('hint.btn.exampleShown');
            hintBtn.disabled = true;
            hintsArea.lastElementChild?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
        const gateMsg = getHintGateMessage(hintsUsed + 1, true);
        if (gateMsg) {
          audio.playClick();
          outputEl.className = 'pip-console';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.pip-encourages-you')}</div>
            <div class="pip-console-body">${gateMsg}</div>
          `;
          return;
        }
        audio.playClick();
        hintsUsed += 1;
        hintsArea.classList.remove('hidden');

        const shown = hintTiers.slice(0, hintsUsed).map(renderHintBoxHtml);
        hintsArea.innerHTML = shown.join('');

        if (hintsUsed >= effMax) {
          if (hintsUsed < 4 && buildWorkedExampleHtml()) {
            hintBtn.textContent = t('hint.btn.showExample');
            hintBtn.disabled = false;
          } else {
            hintBtn.textContent = tPlural('hint.btn.allShown', effMax);
            hintBtn.disabled = true;
          }
        } else {
          hintBtn.textContent = t('hint.btn.ask', { n: hintsUsed + 1, max: effMax });
        }
      });

      let solvedInView = false;
      this.content.querySelectorAll('.mc-choice-card').forEach((card) => {
        card.addEventListener('click', async () => {
          if (solvedInView || card.classList.contains('wrong')) return;
          const choiceId = card.dataset.choiceId;
          const choice = choices.find((c) => c.id === choiceId);
          if (!choice) return;
          const isCorrect = choice.id === trial.correctChoiceId;
          const attemptIsPractice = Boolean(isPractice || alreadySolved || isTrialSolvedInSave());
          const difficultyMode = VALID_DIFFICULTY_MODES.has(currentMode) ? currentMode : 'standard';
          const errorType = isCorrect ? null : sanitizeAttemptErrorType(`choice:${choice.id}`);
          const durationMs = computeDurationMs();

          if (isCorrect) {
            solvedInView = true;
          }

          if (onAttempt) {
            onAttempt({
              trialId: trial.id,
              passed: isCorrect,
              hintsUsed,
              code: `choice:${choice.id} (${choice.label})`,
              difficultyMode,
              isPractice: attemptIsPractice,
              errorType,
              durationMs,
            });
          }

          if (isCorrect) {
            card.classList.add('correct');
            audio.playSuccess();
            if (onSolved) {
              await onSolved(trial);
            }
            renderCelebrationView({
              stdout: null,
              explanation: choice.explanation || '',
              isPractice,
            });
          } else {
            failedAttempts += 1;
            card.classList.add('wrong');
            audio.playError();
            outputEl.className = 'pip-console error';
            outputEl.innerHTML = `
              <div class="pip-console-header">${t('modal.not-quite-try-another')}</div>
              <div class="pip-console-body">${renderSafeMarkdown(choice.explanation || t('trial.choice.retrySpell'))}</div>
            `;
            outputEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          }
        });
      });

      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
    };

    const renderIntroChoiceView = (isPractice) => {
      const intro = trial.introChoice;
      const choices = Array.isArray(intro.choices) ? intro.choices : [];
      const letters = ['A', 'B', 'C', 'D'];
      const stepTitle = intro.title
        ? t('trial.stepTitle', { trial: trial.title, step: intro.title })
        : trial.title;

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>${isPractice ? '✓ ' : '🧠 '}${escapeHtml(stepTitle)}</h2>
            <div class="modal-badges">
              <span class="pill pill-violet">${t('modal.step-1-of-2')}</span>
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
              ${
                isPractice
                  ? `<span class="pill pill-green">${t('trial.pill.completedPracticeShort')}</span>`
                  : `<span class="pill pill-gold">${t('reward.shardPillAfterStep2', {
                shards: trial.shardReward,
              })}</span>`
              }
              ${conceptLabels.map((l) => `<span class="pill pill-muted">${escapeHtml(l)}</span>`).join('')}
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        <p class="dialogue-text">${renderSafeMarkdown(intro.prompt)}</p>

        <div class="objective-box">
          <strong>${t('modal.quick-check-step-1')}</strong> ${renderSafeMarkdown(intro.question)}
        </div>

        ${intro.codeSnippet ? `<pre class="mc-code-snippet"><code>${escapeHtml(intro.codeSnippet)}</code></pre>` : ''}

        <div id="intro-choices-grid" class="mc-choices-grid">
          ${choices
            .map(
              (c, idx) => `
              <button type="button" class="mc-choice-card" data-choice-id="${escapeHtml(c.id)}">
                <span class="mc-letter">${letters[idx] || idx + 1}</span>
                <div class="mc-choice-body">
                  <div class="mc-choice-label">${escapeHtml(c.label)}</div>
                  ${c.code ? `<pre class="mc-choice-code">${escapeHtml(c.code)}</pre>` : ''}
                </div>
              </button>
            `
            )
            .join('')}
        </div>

        <div id="intro-output" class="pip-console">
          <div class="pip-console-header">${t('modal.pip-says-2')}</div>
          <div class="pip-console-body">${t('modal.pick-the-right-answer')}</div>
        </div>

        <div id="intro-continue-row" class="intro-continue-row hidden">
          <button id="btn-intro-continue" type="button" class="btn btn-primary btn-lg">${t('modal.now-try-it-yourself')}</button>
        </div>
        `,
        'modal-wide'
      );

      const outputEl = this.content.querySelector('#intro-output');
      const continueRow = this.content.querySelector('#intro-continue-row');
      const continueBtn = this.content.querySelector('#btn-intro-continue');
      const cards = Array.from(this.content.querySelectorAll('.mc-choice-card'));

      cards.forEach((card) => {
        card.addEventListener('click', () => {
          const choiceId = card.dataset.choiceId;
          const choice = choices.find((c) => c.id === choiceId);
          if (!choice) return;
          const isCorrect = choice.id === intro.correctChoiceId;

          if (isCorrect) {
            card.classList.add('correct');
            cards.forEach((btn) => {
              btn.disabled = true;
            });
            audio.playSuccess();
            outputEl.className = 'pip-console success';
            outputEl.innerHTML = `
              <div class="pip-console-header">${t('modal.spot-on-you-unlocked')}</div>
              <div class="pip-console-body">${renderSafeMarkdown(choice.explanation || t('trial.intro.correct'))}</div>
            `;
            continueRow.classList.remove('hidden');
            continueBtn?.focus();
          } else {
            card.classList.add('wrong');
            audio.playError();
            outputEl.className = 'pip-console error';
            outputEl.innerHTML = `
              <div class="pip-console-header">${t('modal.not-quite-try-another-2')}</div>
              <div class="pip-console-body">${renderSafeMarkdown(choice.explanation || t('trial.intro.retry'))}</div>
            `;
            outputEl.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          }
        });
      });

      continueBtn?.addEventListener('click', () => {
        audio.playClick();
        renderEditorView(isPractice);
      });

      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
    };

    const renderEditorView = (isPractice) => {
      const starterText = trial.starterCode[currentMode] || trial.starterCode.standard || '';
      const candidateDraft = isPractice ? practiceDraft : activeDraft;
      const hasRestoredDraft =
        typeof candidateDraft === 'string' &&
        candidateDraft.trim().length > 0 &&
        candidateDraft !== starterText;
      const initialCode = hasRestoredDraft ? candidateDraft : starterText;
      let skipFlushOnClose = false;

      const useTrainingSpells = era?.id === 'era-01-8bit';
      const trialQuickKeys = getQuickKeysForContext({ useTrainingSpells });
      const isFixBug = trial.trialType === 'fix_bug';
      const hasHashComment = (code) => /^\s*#/m.test(code || '');
      const showCommentTip = (Number(realm?.number) || 1) <= 3 && hasHashComment(initialCode);
      const showIndentTip = (trial.concepts || []).some((c) =>
        /^(conditionals|for_loops|while_loops|nested_loops|functions|classes|class_|error_handling)/.test(c)
      );
      const ensureTrailingEditableLine = (code) => {
        if (!code) return '';
        const lines = code.split('\n');
        const last = lines[lines.length - 1];
        if (/^\s*#/.test(last)) return `${code}\n`;
        return code;
      };
      const editableInitialCode = ensureTrailingEditableLine(initialCode);

      const renderBugBannerBody = () => {
        if (currentMode === 'explorer' || failedAttempts >= 1) {
          return renderSafeMarkdown(
            trial.bugSummary || t('trial.bug.defaultCode')
          );
        }
        return t('trial.bug.lockedClue');
      };

      const renderObjectiveInnerHtml = () => {
        if (currentMode === 'challenge') {
          return `<span class="trial-goal-label">${t('modal.challenge-goal')}</span> <span class="trial-goal-text">${buildChallengeObjectiveHtml(trial)}</span>`;
        }
        return `<span class="trial-goal-label">${t('modal.goal-2')}</span> <span class="trial-goal-text">${renderSafeMarkdown(trial.objective)}</span>`;
      };

      const initialMaxHints = getEffectiveMaxHints();

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>${isPractice ? '✓ ' : isFixBug ? '🐛 ' : '★ '}${escapeHtml(trial.title)}</h2>
            <div class="modal-badges">
              ${hasIntroChoice ? `<span class="pill pill-green">${t('trial.pill.step2')}</span>` : ''}
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
              <span class="pill pill-muted" id="trial-diff-badge">${t('trial.mode.badge', {
                mode: escapeHtml(currentMode),
              })}</span>
              ${
                isPractice
                  ? `<span class="pill pill-green">${t('trial.pill.completedPractice')}</span>`
                  : `<span class="pill pill-gold">${t('reward.shardPill', { shards: trial.shardReward })}</span>`
              }
              <span id="trial-draft-badge" class="pill pill-gold ${hasRestoredDraft ? '' : 'hidden'}">${t('modal.restored-your-saved-draft')}</span>
              ${bonusHints > 0 ? `<span class="pill pill-violet">${tPlural('trial.pill.bonusHints', bonusHints)}</span>` : ''}
              ${conceptLabels.map((l) => `<span class="pill pill-concept">${escapeHtml(l)}</span>`).join('')}
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        ${renderTrialBriefHtml({
          trial,
          isMultipleChoice: false,
          isFixBug,
          unlockItem,
          objectiveHtml: renderObjectiveInnerHtml(),
          objectiveId: 'trial-objective-text',
          bugHtml: isFixBug ? renderBugBannerBody() : null,
          bugId: isFixBug ? 'trial-bug-summary' : '',
        })}

        <div id="trial-challenge-banner" class="challenge-banner ${currentMode === 'challenge' ? '' : 'hidden'}">
          <span>${t('trial.challengeBanner', {
            mode: `<strong>${t('modal.challenge-mode-active')}</strong>`,
          })}</span>
          <span class="pill pill-gold">${t('trial.challengeBonusPill', {
            shards: CHALLENGE_BONUS_SHARDS,
          })}</span>
        </div>

        <div id="trial-comment-tip" class="comment-tip-banner ${showCommentTip ? '' : 'hidden'}">
          <strong>${t('trial.commentTipTitle')}</strong>
          ${t('trial.commentTipBody')}
        </div>

        ${
          showIndentTip
            ? `
              <div class="comment-tip-banner">
                <strong>📏 Colons <code>:</code> and Spacing Rule:</strong>
                End every <code>if</code>, <code>elif</code>, <code>else</code>, <code>for</code>, or <code>def</code> line with a colon <code>:</code>, then push the lines inside over by <strong>4 spaces</strong> (tap <strong>⇥ Indent</strong> or press <strong>Enter</strong> right after <code>:</code>).
              </div>
            `
            : ''
        }

        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span class="muted-text">${t('modal.quick-symbol-buttons-tap')}</span>
          <div style="display:flex; gap:6px; align-items:center;">
            <span class="muted-text" style="font-size:12px;">${t('modal.starter')}</span>
            <button class="btn btn-sm btn-ghost" data-mode="explorer">${t('modal.explorer')}</button>
            <button class="btn btn-sm btn-ghost" data-mode="standard">${t('modal.standard')}</button>
            <button class="btn btn-sm btn-ghost" data-mode="challenge">${t('modal.challenge')}</button>
          </div>
        </div>

        ${renderQuickKeysHtml('trial-quick-keys', trialQuickKeys)}

        <div class="code-editor-shell">
          <div class="code-editor-bar">
            <span class="code-editor-cta">${isFixBug ? t('editor.ctaFix') : t('editor.ctaType')}</span>
            <span class="code-editor-sub">${t('modal.click-or-tap-inside')}</span>
          </div>
          <div class="code-editor-body">
            <div id="trial-code-gutter" class="code-gutter" aria-hidden="true"></div>
            <div class="code-textarea-wrap">
              <div id="trial-code-highlights" class="code-line-highlights" aria-hidden="true"></div>
              <textarea id="trial-code" class="code-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" inputmode="text" placeholder="Click or tap here and type your Python spell...">${escapeHtml(editableInitialCode)}</textarea>
            </div>
          </div>
        </div>

        <div class="editor-actions">
          <button id="btn-trial-run" class="btn btn-primary">${t('modal.run-python-spell')}</button>
          <button id="btn-trial-hint" class="btn btn-gold" ${initialMaxHints === 0 ? 'disabled' : ''}>
            ${t('hint.btn.ask', { n: 1, max: initialMaxHints })}
          </button>
          <button id="btn-trial-reset" class="btn btn-ghost">${t('modal.reset-code')}</button>
          ${hasIntroChoice ? `<button id="btn-review-intro" class="btn btn-ghost">${t('trial.btn.reviewConcept')}</button>` : ''}
        </div>

        <div id="trial-hints-area" class="hidden"></div>

        <div id="trial-output" class="pip-console">
          <div class="pip-console-header">${t('modal.pip-is-watching-your')}</div>
          <div class="pip-console-body">${t('editor.writeThenRun', {
            run: `<strong>${t('modal.run-python-spell-2')}</strong>`,
          })}</div>
        </div>
        `,
        'modal-wide'
      );

      const codeEl = this.content.querySelector('#trial-code');
      const editorShell = this.content.querySelector('.code-editor-shell');
      const quickKeysBar = this.content.querySelector('#trial-quick-keys');
      const runBtn = this.content.querySelector('#btn-trial-run');
      const hintBtn = this.content.querySelector('#btn-trial-hint');
      const resetBtn = this.content.querySelector('#btn-trial-reset');
      const hintsArea = this.content.querySelector('#trial-hints-area');
      const outputEl = this.content.querySelector('#trial-output');
      const diffBadge = this.content.querySelector('#trial-diff-badge');
      const draftBadge = this.content.querySelector('#trial-draft-badge');
      const commentTipEl = this.content.querySelector('#trial-comment-tip');
      const challengeBannerEl = this.content.querySelector('#trial-challenge-banner');
      const objectiveTextEl = this.content.querySelector('#trial-objective-text');
      const bugSummaryEl = this.content.querySelector('#trial-bug-summary');
      const trialGutter = attachCodeGutter(
        codeEl,
        this.content.querySelector('#trial-code-gutter'),
        this.content.querySelector('#trial-code-highlights')
      );
      codeEl.addEventListener('input', () => trialGutter.setMarks(new Map()));

      const syncCommentTip = (code) => {
        if (!commentTipEl) return;
        const shouldShow = (Number(realm?.number) || 1) <= 3 && hasHashComment(code);
        commentTipEl.classList.toggle('hidden', !shouldShow);
      };

      const renderRevealedHints = () => {
        const effMax = getEffectiveMaxHints();
        const visibleCount = Math.min(hintsUsed, effMax);
        const canOfferWorkedExample =
          effMax > 0 && currentMode !== 'challenge' && visibleCount < 4 && Boolean(buildWorkedExampleHtml());
        const showWorkedExample = workedExampleShown && canOfferWorkedExample && visibleCount >= effMax;

        if (visibleCount <= 0 && !showWorkedExample) {
          hintsArea.classList.add('hidden');
          hintsArea.innerHTML = '';
        } else {
          hintsArea.classList.remove('hidden');
          const shown = hintTiers.slice(0, visibleCount).map(renderHintBoxHtml);
          if (showWorkedExample) {
            shown.push(buildWorkedExampleHtml());
          }
          hintsArea.innerHTML = shown.join('');
        }
        if (effMax === 0) {
          hintBtn.textContent = t('hint.btn.disabled');
          hintBtn.disabled = true;
        } else if (visibleCount >= effMax) {
          if (canOfferWorkedExample && !workedExampleShown) {
            hintBtn.textContent = t('hint.btn.showExample');
            hintBtn.disabled = false;
          } else if (showWorkedExample) {
            hintBtn.textContent = t('hint.btn.exampleShown');
            hintBtn.disabled = true;
          } else {
            hintBtn.textContent =
              currentMode === 'challenge'
                ? t('hint.btn.challengeShown')
                : tPlural('hint.btn.allShown', effMax);
            hintBtn.disabled = true;
          }
        } else {
          hintBtn.textContent = t('hint.btn.ask', { n: visibleCount + 1, max: effMax });
          hintBtn.disabled = false;
        }
      };

      const syncDifficultyUi = () => {
        this.content.querySelectorAll('[data-mode]').forEach((b) => {
          b.classList.toggle('btn-sky', b.dataset.mode === currentMode);
          b.classList.toggle('btn-ghost', b.dataset.mode !== currentMode);
        });
        diffBadge.textContent =
          currentMode === 'challenge'
            ? t('trial.mode.badgeChallenge')
            : t('trial.mode.badge', { mode: currentMode });
        challengeBannerEl?.classList.toggle('hidden', currentMode !== 'challenge');
        if (objectiveTextEl) {
          objectiveTextEl.innerHTML = renderObjectiveInnerHtml();
        }
        if (bugSummaryEl) {
          bugSummaryEl.innerHTML = renderBugBannerBody();
        }
        renderRevealedHints();
      };

      // Desktop "Quiet Ready" auto-focus: keep the caret live without scrolling past the brief
      // or lighting up the emerald focus halo until the player clicks in or starts typing.
      this.content.scrollTop = 0;
      if (codeEl && !window.matchMedia?.('(pointer: coarse)')?.matches) {
        editorShell?.classList.add('is-quiet-focus');
        const wakeEditorGlow = () => editorShell?.classList.remove('is-quiet-focus');
        codeEl.addEventListener('pointerdown', wakeEditorGlow, { once: true });
        codeEl.addEventListener('input', wakeEditorGlow, { once: true });
        codeEl.addEventListener('keydown', (e) => {
          if (e.key !== 'Escape') wakeEditorGlow();
        });
        quickKeysBar?.addEventListener('pointerdown', wakeEditorGlow, { once: true });
        requestAnimationFrame(() => {
          codeEl.focus({ preventScroll: true });
          const endPos = codeEl.value.length;
          codeEl.selectionStart = codeEl.selectionEnd = endPos;
          this.content.scrollTop = 0;
        });
      }

      wireQuickKeysBar(quickKeysBar, codeEl, trialQuickKeys);

      const trialSuggestions = buildTrialSuggestions({ realm, era, trial });
      const destroyTrialAc = attachAutocomplete(codeEl, () =>
        mergeLiveCodeSuggestions(trialSuggestions, codeEl.value)
      );
      this.addCleanup(destroyTrialAc);

      if (!isPractice) {
        codeEl.addEventListener('input', () => {
          activeDraft = codeEl.value;
          if (onDraftChange) onDraftChange(codeEl.value);
        });
        this.addCleanup(() => {
          if (!skipFlushOnClose && onDraftFlush) {
            activeDraft = codeEl.value;
            onDraftFlush(codeEl.value);
          }
        });
      } else {
        codeEl.addEventListener('input', () => {
          practiceDraft = codeEl.value;
        });
      }

      syncDifficultyUi();

      this.content.querySelectorAll('[data-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          currentMode = btn.dataset.mode;
          codeEl.value = ensureTrailingEditableLine(trial.starterCode[currentMode] || '');
          activeDraft = null;
          practiceDraft = null;
          syncCommentTip(codeEl.value);
          trialGutter.setMarks(new Map());
          draftBadge?.classList.add('hidden');
          if (!isPractice && onDraftClear) onDraftClear();
          syncDifficultyUi();
          audio.playClick();
        });
      });

      resetBtn.addEventListener('click', () => {
        codeEl.value = ensureTrailingEditableLine(trial.starterCode[currentMode] || '');
        activeDraft = null;
        practiceDraft = null;
        syncCommentTip(codeEl.value);
        trialGutter.setMarks(new Map());
        draftBadge?.classList.add('hidden');
        if (!isPractice && onDraftClear) onDraftClear();
        audio.playClick();
      });

      hintBtn.addEventListener('click', () => {
        const effMax = getEffectiveMaxHints();
        const visibleCount = Math.min(hintsUsed, effMax);
        if (visibleCount >= effMax) {
          if (effMax > 0 && currentMode !== 'challenge' && visibleCount < 4 && !workedExampleShown) {
            audio.playClick();
            workedExampleShown = true;
            renderRevealedHints();
            hintsArea.lastElementChild?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
        const nextTierNum = visibleCount + 1;
        const gateMsg = getHintGateMessage(nextTierNum, false);
        if (gateMsg) {
          audio.playClick();
          outputEl.className = 'pip-console';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.pip-encourages-you-2')}</div>
            <div class="pip-console-body">${gateMsg}</div>
          `;
          return;
        }
        audio.playClick();
        hintsUsed = nextTierNum;
        renderRevealedHints();
      });

      let solvedInView = false;
      const runSpell = async () => {
        if (runBtn.disabled || solvedInView) return;
        const code = codeEl.value;
        const nonEmptyLines = code.split('\n').map((l) => l.trim()).filter(Boolean);
        if (nonEmptyLines.length === 0 || nonEmptyLines.every((l) => l.startsWith('#'))) {
          audio.playError();
          outputEl.className = 'pip-console error';
          outputEl.innerHTML =
            nonEmptyLines.length === 0
              ? `
                <div class="pip-console-header">${t('modal.pip-points-at-the')}</div>
                <div class="pip-console-body">${t('editor.emptyBox', { box: `<strong>${t('modal.type-your-python-code')}</strong>`, run: `<strong>${t('modal.run-python-spell-3')}</strong>` })}</div>
              `
              : `
                <div class="pip-console-header">${t('modal.pip-spots-a-comment')}</div>
                <div class="pip-console-body">${t('editor.allComments', { run: `<strong>${t('modal.run-python-spell-4')}</strong>` })}</div>
              `;
          codeEl.focus();
          const endPos = codeEl.value.length;
          codeEl.selectionStart = codeEl.selectionEnd = endPos;
          return;
        }
        runBtn.disabled = true;
        runBtn.textContent = 'Running...';
        audio.playCodeRun();

        const result = await pyRunner.runTrial(code, trial.testCode, diff.showRawTracebacks, {
          requiredConstructs: trial.requiredConstructs,
          variants: trial.variants,
          mockInputs: trial.mockInputs || null,
          unlockedSpells: Array.isArray(save?.unlockedSpells) ? save.unlockedSpells : null,
        });
        if (!result.passed) {
          runBtn.disabled = false;
          runBtn.textContent = t('editor.btn.runSpell');
        } else {
          solvedInView = true;
        }

        const attemptIsPractice = Boolean(isPractice || alreadySolved || isTrialSolvedInSave());
        const difficultyMode = VALID_DIFFICULTY_MODES.has(currentMode) ? currentMode : 'standard';
        const errorType = result.passed
          ? null
          : result.timedOut
            ? 'TimeoutError'
            : sanitizeAttemptErrorType(result.errorType || 'Error');
        const durationMs = computeDurationMs();

        if (onAttempt) {
          onAttempt({
            trialId: trial.id,
            passed: result.passed,
            hintsUsed,
            code,
            difficultyMode,
            isPractice: attemptIsPractice,
            errorType,
            durationMs,
          });
        }

        if (result.passed) {
          audio.playSuccess();
          skipFlushOnClose = true;
          if (!isPractice && onDraftClear) {
            onDraftClear({ skipPersist: true });
          }
          const solvedInChallenge = !isPractice && currentMode === 'challenge';
          const solvedPayload = solvedInChallenge
            ? {
                ...trial,
                shardReward: (Number(trial.shardReward) || 0) + CHALLENGE_BONUS_SHARDS,
                solvedInChallengeMode: true,
              }
            : trial;
          // Immediately persist solved state so closing/Escape can never lose progress!
          if (onSolved) {
            await onSolved(solvedPayload);
          }
          renderCelebrationView({ stdout: result.stdout, isPractice, solvedInChallenge });
        } else {
          failedAttempts += 1;
          if (bugSummaryEl) {
            bugSummaryEl.innerHTML = renderBugBannerBody();
          }
          if (result.errorLine) {
            const errLn = Number(result.errorLine);
            trialGutter.setMarks(
              new Map([[errLn, { kind: 'hl-error', icon: '⚠️', badge: 'check this line' }]])
            );
            trialGutter.scrollToLine(errLn);
          } else {
            trialGutter.setMarks(new Map());
          }
          audio.playError();
          const outputLabel = useTrainingSpells ? t('editor.output.spell') : t('editor.output.print');
          outputEl.className = 'pip-console error';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.pip-s-clue')}</div>
            <div class="pip-console-body">${renderSafeMarkdown(result.pipMessage)}</div>
            ${result.stdout ? `<div class="console-stdout">${outputLabel}\n${escapeHtml(result.stdout)}</div>` : ''}
            ${result.rawTraceback ? `<div class="console-traceback">${escapeHtml(result.rawTraceback)}</div>` : ''}
          `;
        }
      };

      runBtn.addEventListener('click', runSpell);
      attachCodeEditorKeys(codeEl, runSpell);
      this.content.querySelector('#btn-review-intro')?.addEventListener('click', () => {
        audio.playClick();
        const latestCode = codeEl.value;
        if (isPractice) {
          practiceDraft = latestCode;
        } else {
          activeDraft = latestCode;
          skipFlushOnClose = true;
          if (onDraftFlush) onDraftFlush(latestCode);
        }
        renderIntroChoiceView(isPractice);
      });
      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
    };

    // ==================== BOSS BATTLE MODAL VIEWS ====================
    const bossCfg = trial.trialType === 'boss_battle' && trial.bossBattle ? trial.bossBattle : null;
    const bossPhases = Array.isArray(bossCfg?.phases) ? bossCfg.phases : [];
    const bossSession = {
      activePhaseIdx: 0,
      clearedPhases: new Set(),
      phaseDrafts: new Map(),
      phaseHintsUsed: new Map(),
      phaseFailedAttempts: new Map(),
      speed: 1,
    };

    const getDragonKeyForRealm = () => {
      const raw = String(realm?.dragon?.id || 'spark');
      return raw.replace(/^dragon-/, '');
    };

    const bossEraKey = era?.id === 'era-04-64bit'
      ? '64bit'
      : era?.id === 'era-03-32bit'
        ? '32bit'
        : era?.id === 'era-02-16bit'
          ? '16bit'
          : '8bit';

    const getArenaThemeForRealm = () => {
      const id = String(realm?.id || '');
      // Era 4 (64-Bit N64) — match specific Era 4 realm IDs first so courtyard/terrace never collide with Era 2
      if (id === 'realm-64-01-valley') return 'valley';
      if (id === 'realm-64-07-mesh') return 'mesh';
      if (id === 'realm-64-08-terrace') return 'beacon_terrace';
      if (id === 'realm-64-09-mounting') return 'mounting';
      if (id === 'realm-64-10-hive') return 'hive';
      if (id === 'realm-64-11-scale') return 'scale';
      if (id === 'realm-64-12-crest') return 'crest';
      if (id === 'realm-64-05-workshop') return 'polyforge';
      if (id === 'realm-64-13-signal') return 'signal_gate';
      if (id === 'realm-64-02-courtyard') return 'stonelight';
      if (id === 'realm-64-14-keystone') return 'keystone';
      if (id === 'realm-64-04-sanctum') return 'sanctum';
      // Era 3 (32-Bit PS1) — match specific Era 3 realm IDs first so foundry/vault/bastion/citadel never collide
      if (id === 'realm-32-01-highlands') return 'highlands';
      if (id === 'realm-32-07-stepstone') return 'stepstone';
      if (id === 'realm-32-02-foundry') return 'skyforge';
      if (id === 'realm-32-03-caverns') return 'caverns';
      if (id === 'realm-32-05-archives') return 'archives';
      if (id === 'realm-32-08-deepvault') return 'deepvault';
      if (id === 'realm-32-06-bastion') return 'shieldwall';
      if (id === 'realm-32-04-citadel') return 'polycitadel';
      // Era 1 (8-Bit)
      if (id.includes('meadow')) return 'meadow';
      if (id.includes('ruins')) return 'ruins';
      if (id.includes('cavern')) return 'cavern';
      if (id.includes('hollow')) return 'hollow';
      if (id.includes('woods')) return 'woods';
      if (id.includes('crypt')) return 'crypt';
      if (id.includes('keep')) return 'keep';
      if (id.includes('citadel')) return 'citadel';
      // Era 2 (16-Bit SNES)
      if (id.includes('shallows')) return 'shallows';
      if (id.includes('market')) return 'market';
      if (id.includes('grotto')) return 'grotto';
      if (id.includes('lighthouse')) return 'lighthouse';
      if (id.includes('courtyard')) return 'courtyard';
      if (id.includes('pendulum')) return 'pendulum';
      if (id.includes('foundry')) return 'foundry';
      if (id.includes('chronometer')) return 'chronometer';
      if (id.includes('terrace')) return 'terrace';
      if (id.includes('alembic')) return 'alembic';
      if (id.includes('vault')) return 'vault';
      if (id.includes('core')) return 'core';
      if (id.includes('clouddock')) return 'clouddock';
      if (id.includes('starbridge')) return 'starbridge';
      if (id.includes('bastion')) return 'bastion';
      if (id.includes('throne')) return 'throne';
      return 'meadow';
    };

    const renderBossBattleRecapView = (isPractice, returnToBattle = false) => {
      if (!bossCfg) return;
      const boss = bossCfg.boss;
      const recap = bossCfg.skillRecap || { title: t('boss.skillRecap.title'), items: [] };
      const dragonName = realm?.dragon?.name || t('dragon.fallbackName');

      this.open(
        `
        <div class="modal-header boss-modal-header">
          <div>
            <h2>⚔️ ${escapeHtml(boss.name)}: ${escapeHtml(boss.title)}</h2>
            <div class="modal-badges">
              <span class="pill pill-violet">${t('boss.pill.phases', { count: bossPhases.length })}</span>
              <span class="pill pill-blue">${escapeHtml(realm.name)}</span>
              <span class="pill pill-gold">Element: ${escapeHtml(boss.element)}</span>
              ${
                isPractice
                  ? `<span class="pill pill-green">${t('boss.pill.practiceReplay')}</span>`
                  : `<span class="pill pill-gold">${t('reward.shardPill', { shards: trial.shardReward })}</span>`
              }
            </div>
          </div>
          <button class="btn btn-sm btn-ghost" data-close>✕</button>
        </div>

        <div class="boss-intro-banner">
          <canvas id="boss-recap-portrait" width="72" height="72" class="pixel-canvas boss-recap-canvas"></canvas>
          <div class="boss-intro-copy">
            <div class="boss-intro-name">${escapeHtml(boss.name)} guards ${escapeHtml(dragonName)}!</div>
            <p class="boss-intro-quote">"${escapeHtml(boss.introLine)}"</p>
          </div>
        </div>

        <section class="boss-recap-section">
          <h3 class="boss-recap-title">📖 ${escapeHtml(recap.title)}</h3>
          <div class="boss-recap-grid">
            ${(recap.items || [])
              .map(
                (item) => `
              <div class="boss-recap-card">
                <div class="boss-recap-skill">${escapeHtml(item.skill)}</div>
                <pre class="boss-recap-example"><code>${escapeHtml(item.example)}</code></pre>
                <div class="boss-recap-tip">${renderSafeMarkdown(item.tip)}</div>
              </div>
            `
              )
              .join('')}
          </div>
        </section>

        <div class="modal-footer">
          <button class="btn btn-ghost" data-close>${t('modal.not-yet')}</button>
          <button id="btn-boss-start" class="btn btn-gold btn-lg">
            ${returnToBattle ? t('boss.btn.back') : t('boss.btn.start')}
          </button>
        </div>
        `,
        'modal-wide modal-boss',
        { allowBackdropClose: false }
      );

      const portraitCanvas = this.content.querySelector('#boss-recap-portrait');
      let recapRaf = null;
      const animPortrait = (now) => {
        drawBossPortrait(portraitCanvas, boss, this.sprites, now, 'idle', bossEraKey);
        recapRaf = requestAnimationFrame(animPortrait);
      };
      recapRaf = requestAnimationFrame(animPortrait);
      this.addCleanup(() => {
        if (recapRaf) cancelAnimationFrame(recapRaf);
      });

      this.content.querySelector('#btn-boss-start')?.addEventListener('click', () => {
        if (!returnToBattle) {
          audio.playBossIntro();
        } else {
          audio.playClick();
        }
        renderBossBattleView(isPractice);
      });
      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
      this.content.querySelector('#btn-boss-start')?.focus();
    };

    const renderBossBattleView = (isPractice) => {
      if (!bossCfg || bossPhases.length === 0) return;
      const boss = bossCfg.boss;
      const phaseIdx = Math.max(0, Math.min(bossSession.activePhaseIdx, bossPhases.length - 1));
      const phase = bossPhases[phaseIdx];
      const totalPhases = bossPhases.length;
      const isFinalPhase = phaseIdx === totalPhases - 1;
      const phaseCleared = bossSession.clearedPhases.has(phase.id);
      const dragonName = realm?.dragon?.name || 'Dragon';

      const hpPipsHtml = bossPhases
        .map((p, idx) => {
          const broken = bossSession.clearedPhases.has(p.id);
          const active = idx === phaseIdx && !broken;
          return `<span class="boss-hp-pip${broken ? ' broken' : ''}${active ? ' active' : ''}" title="Phase ${idx + 1}: ${escapeHtml(p.title)}"></span>`;
        })
        .join('');

      const apiDocs = Array.isArray(bossCfg.apiDocs) ? bossCfg.apiDocs : [];
      // A phase with variants runs the player's code once per test, each with
      // different starting values. Show every test up front so the player can
      // see why the else branch matters.
      const tests = phaseTests(phase);
      const testsHtml =
        tests.length > 0
          ? `
            <div class="boss-tests" role="group" aria-label="${t('boss.tests.ariaLabel')}">
              <div class="boss-tests-intro">${t('boss.tests.intro', {
                boss: escapeHtml(boss.name),
                count: tests.length,
              })}</div>
              <div class="boss-test-tabs">
                ${tests
                  .map(
                    (test) => `
                  <button type="button" class="boss-test-tab${test.idx === 0 ? ' active' : ''}" data-test-idx="${test.idx}" aria-pressed="${test.idx === 0}"${test.label ? ` title="${escapeHtml(test.label)}"` : ''}>
                    <span class="boss-test-name"><span class="boss-test-status" aria-hidden="true"></span>${t('boss.tests.name', { n: test.idx + 1 })}</span>
                    ${test.lines.map((line) => `<code class="boss-test-var">${escapeHtml(line)}</code>`).join('')}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>
          `
          : '';
      const phaseHintsUsed = bossSession.phaseHintsUsed.get(phase.id) || 0;
      const phaseFailed = bossSession.phaseFailedAttempts.get(phase.id) || 0;

      const getStarterForPhase = (mode) => {
        if (mode === 'challenge') return phase.starterCode?.challenge || '';
        if (mode === 'explorer') return phase.starterCode?.explorer || phase.starterCode?.standard || '';
        return phase.starterCode?.standard || '';
      };

      const initialCode = bossSession.phaseDrafts.has(phase.id)
        ? bossSession.phaseDrafts.get(phase.id)
        : getStarterForPhase(currentMode);

      const useTrainingSpells = era?.id === 'era-01-8bit';
      const quickKeys = getQuickKeysForContext({ useTrainingSpells });

      this.open(
        `
        <div class="modal-header boss-modal-header">
          <div class="boss-header-main">
            <h2>⚔️ ${escapeHtml(boss.name)}</h2>
            <div class="modal-badges">
              <span class="pill pill-violet">${t('boss.pill.phaseOf', {
              n: phaseIdx + 1,
              total: totalPhases,
            })}</span>
              <span class="boss-hp-bar" aria-label="${t('boss.hp.ariaLabel')}">${hpPipsHtml}</span>
              <span class="pill pill-blue">${escapeHtml(phase.title)}</span>
            </div>
          </div>
          <div class="boss-header-actions">
            <button id="btn-boss-recap" type="button" class="btn btn-sm btn-ghost">${t('modal.skill-recap')}</button>
            <button class="btn btn-sm btn-ghost" data-close>✕</button>
          </div>
        </div>

        <div class="boss-battle-grid">
          <div class="boss-col-left">
            <div class="boss-arena-stage">
              <canvas id="boss-arena-canvas" class="pixel-canvas boss-arena-canvas"></canvas>
            </div>
            ${testsHtml}
            <div class="boss-playback-strip">
              <div class="boss-playback-btns">
                <button id="btn-boss-replay" type="button" class="btn btn-xs btn-ghost" disabled>${t('modal.replay')}</button>
                <button id="btn-boss-speed" type="button" class="btn btn-xs btn-ghost">${bossSession.speed}×</button>
              </div>
              <div id="boss-step-readout" class="boss-step-readout">${t('modal.ready-to-run-your')}</div>
            </div>

            <div id="boss-dialogue-box" class="boss-dialogue-box state-taunt">
              <canvas id="boss-speaker-canvas" width="48" height="48" class="pixel-canvas boss-speaker-canvas"></canvas>
              <div class="boss-dialogue-copy">
                <div id="boss-speaker-name" class="boss-speaker-name">${escapeHtml(boss.name)}</div>
                <p id="boss-dialogue-text" class="boss-dialogue-text">"${escapeHtml(phase.taunt)}"</p>
                <div class="boss-pip-tip"><strong>🐉 Pip:</strong> ${renderSafeMarkdown(phase.pipTip)}</div>
              </div>
            </div>
          </div>

          <div class="boss-col-right">
            <div class="boss-objective-box">
              <span class="trial-goal-label">${t('boss.phaseGoal', { n: phaseIdx + 1 })}</span>
              <span class="boss-objective-text">${renderSafeMarkdown(phase.objective)}</span>
            </div>

            <div class="boss-api-chips" aria-label="${t('boss.arena.commandsAriaLabel')}">
              ${apiDocs
                .map(
                  (doc, idx) => `
                <button type="button" class="boss-api-chip" data-api-idx="${idx}" title="${escapeHtml(doc.desc)}">
                  <code>${escapeHtml(doc.fn)}</code>
                </button>
              `
                )
                .join('')}
            </div>

            <div class="mode-bar">
              <span class="muted-text">${t('modal.starter-mode')}</span>
              <div class="mode-pills">
                ${['explorer', 'standard', 'challenge']
                  .map(
                    (m) => `
                  <button type="button" class="mode-pill${m === currentMode ? ' active' : ''}" data-boss-mode="${m}">
                    ${m === 'explorer' ? '🌱 Explorer' : m === 'standard' ? '⚔️ Standard' : '🔥 Challenge'}
                  </button>
                `
                  )
                  .join('')}
              </div>
            </div>

            ${renderQuickKeysHtml('boss-quick-keys', quickKeys)}

            <div class="code-editor-shell boss-editor-shell">
              <div class="code-editor-body">
                <div id="boss-code-gutter" class="code-gutter" aria-hidden="true"></div>
                <div class="code-textarea-wrap">
                  <div id="boss-code-highlights" class="code-line-highlights" aria-hidden="true"></div>
                  <textarea id="boss-code" class="code-editor boss-code-editor" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="off">${escapeHtml(initialCode)}</textarea>
                </div>
              </div>
            </div>

            <div class="editor-actions boss-editor-actions">
              <button id="btn-boss-run" type="button" class="btn btn-gold">${t('modal.cast-spell-run-code')}</button>
              <button id="btn-boss-hint" type="button" class="btn btn-ghost">${t('hint.btn.askBoss', {
            n: Math.min(phaseHintsUsed + 1, 3),
          })}</button>
              <button id="btn-boss-reset" type="button" class="btn btn-ghost">${t('modal.reset')}</button>
              <button id="btn-boss-next" type="button" class="btn btn-primary${phaseCleared ? '' : ' hidden'}">
                ${isFinalPhase ? t('boss.btn.free', { dragon: escapeHtml(dragonName) }) : t('boss.btn.nextPhase')}
              </button>
            </div>

            <div id="boss-hint-area" class="boss-hint-area hidden"></div>

            <div id="boss-output-strip" class="boss-output-strip">
              <div id="boss-console-msg" class="boss-console-msg">${t('boss.writeThenCast', {
            cast: `<strong>${t('modal.cast-spell-run-code-2')}</strong>`,
          })}</div>
            </div>
          </div>
        </div>
        `,
        'modal-wide modal-boss',
        { allowBackdropClose: false }
      );

      const arenaCanvas = this.content.querySelector('#boss-arena-canvas');
      const speakerCanvas = this.content.querySelector('#boss-speaker-canvas');
      const dialogueBox = this.content.querySelector('#boss-dialogue-box');
      const speakerNameEl = this.content.querySelector('#boss-speaker-name');
      const dialogueTextEl = this.content.querySelector('#boss-dialogue-text');
      const stepReadoutEl = this.content.querySelector('#boss-step-readout');
      const replayBtn = this.content.querySelector('#btn-boss-replay');
      const speedBtn = this.content.querySelector('#btn-boss-speed');
      const codeEl = this.content.querySelector('#boss-code');
      const gutterEl = this.content.querySelector('#boss-code-gutter');
      const hlEl = this.content.querySelector('#boss-code-highlights');
      const runBtn = this.content.querySelector('#btn-boss-run');
      const hintBtn = this.content.querySelector('#btn-boss-hint');
      const resetBtn = this.content.querySelector('#btn-boss-reset');
      const nextBtn = this.content.querySelector('#btn-boss-next');
      const hintArea = this.content.querySelector('#boss-hint-area');
      const testTabEls = Array.from(this.content.querySelectorAll('.boss-test-tab'));
      const consoleMsgEl = this.content.querySelector('#boss-console-msg');

      const renderer = new BossArenaRenderer(arenaCanvas, {
        sprites: this.sprites,
        appearance: save?.appearance || {},
        boss,
        dragonKey: getDragonKeyForRealm(),
        phase,
        phaseIndex: phaseIdx,
        theme: getArenaThemeForRealm(),
        eraKey: bossEraKey,
      });
      renderer.setSpeed(bossSession.speed);

      let speakerState = 'taunt';
      let speakerRaf = null;
      const animSpeaker = (now) => {
        drawBossPortrait(speakerCanvas, boss, this.sprites, now, speakerState === 'taunt' ? 'taunt' : 'idle', bossEraKey);
        speakerRaf = requestAnimationFrame(animSpeaker);
      };
      speakerRaf = requestAnimationFrame(animSpeaker);

      this.addCleanup(() => {
        renderer.destroy();
        if (speakerRaf) cancelAnimationFrame(speakerRaf);
      });

      const gutter = attachCodeGutter(codeEl, gutterEl, hlEl);
      wireQuickKeysBar(this.content.querySelector('#boss-quick-keys'), codeEl, quickKeys);

      // Autocomplete with arena commands, phase starter symbols, and live editor symbols
      const bossSuggestions = buildBossBattleSuggestions({ realm, era, trial, phase, apiDocs });
      const detachAc = attachAutocomplete(codeEl, () =>
        mergeLiveCodeSuggestions(bossSuggestions, codeEl.value)
      );
      this.addCleanup(detachAc);

      codeEl.addEventListener('input', () => {
        bossSession.phaseDrafts.set(phase.id, codeEl.value);
      });

      // Clickable apiDocs chips
      this.content.querySelectorAll('.boss-api-chip').forEach((btn) => {
        btn.addEventListener('pointerdown', (e) => {
          e.preventDefault();
          const doc = apiDocs[Number(btn.dataset.apiIdx)];
          if (!doc) return;
          audio.playClick();
          const insertText = doc.insert || doc.fn;
          codeEl.focus();
          const start = codeEl.selectionStart ?? codeEl.value.length;
          const end = codeEl.selectionEnd ?? start;
          const val = codeEl.value;
          const needsNewline = start > 0 && val[start - 1] !== '\n' && val[start - 1] !== ' ' && val[start - 1] !== '(';
          const toInsert = (needsNewline ? '\n' : '') + insertText;
          codeEl.value = val.slice(0, start) + toInsert + val.slice(end);
          let cursorPos = start + toInsert.length;
          const emptyQuoteIdx = toInsert.indexOf('""');
          if (emptyQuoteIdx !== -1) {
            cursorPos = start + emptyQuoteIdx + 1;
          }
          codeEl.selectionStart = codeEl.selectionEnd = cursorPos;
          codeEl.dispatchEvent(new Event('input', { bubbles: true }));
        });
      });

      // Mode switcher
      this.content.querySelectorAll('[data-boss-mode]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.playClick();
          currentMode = btn.dataset.bossMode;
          const nextStarter = getStarterForPhase(currentMode);
          codeEl.value = nextStarter;
          bossSession.phaseDrafts.set(phase.id, nextStarter);
          codeEl.dispatchEvent(new Event('input', { bubbles: true }));
          this.content.querySelectorAll('[data-boss-mode]').forEach((b) => {
            b.classList.toggle('active', b.dataset.bossMode === currentMode);
          });
        });
      });

      // Speed toggle
      speedBtn.addEventListener('click', () => {
        audio.playClick();
        bossSession.speed = bossSession.speed === 1 ? 2 : 1;
        speedBtn.textContent = `${bossSession.speed}×`;
        renderer.setSpeed(bossSession.speed);
      });

      const formatActionStep = (act) => {
        if (!act) return '';
        if (act.type === 'move') return `move_${act.dir}()`;
        if (act.type === 'bump') return `move_${act.dir}() -> BONK!`;
        if (act.type === 'hazard') return `move_${act.dir}() -> OUCH!`;
        if (act.type === 'interact') return act.hit ? 'interact() -> Switch ON!' : 'interact()';
        if (act.type === 'spell') return `cast_spell(${JSON.stringify(act.value)})`;
        return act.type;
      };

      let isRunning = false;
      // The test runs from the last Run, kept for Replay and for the test tabs.
      let lastRuns = null;
      let lastRunPassed = false;
      let playToken = 0;

      const showTest = (idx) => {
        testTabEls.forEach((tab) => {
          const on = Number(tab.dataset.testIdx) === idx;
          tab.classList.toggle('active', on);
          tab.setAttribute('aria-pressed', String(on));
        });
        renderer.setVariant(tests[idx]?.variant || null);
      };

      const markTests = (runs) => {
        testTabEls.forEach((tab) => {
          const run = runs?.find((r) => r.idx === Number(tab.dataset.testIdx));
          tab.classList.toggle('ok', Boolean(run && run.passed));
          tab.classList.toggle('fail', Boolean(run && !run.passed));
          const status = tab.querySelector('.boss-test-status');
          if (status) status.textContent = run ? (run.passed ? '✓ ' : '✕ ') : '';
        });
      };

      const stepLabel = (testIdx, idx, total, act) => {
        const step = `Step ${idx}/${total}: ${formatActionStep(act)}`;
        return tests.length > 0 ? `${t('boss.tests.name', { n: testIdx + 1 })} · ${step}` : step;
      };

      // Plays each test run in turn, switching the arena to that test's layout.
      const playRuns = async (runs, allPassed) => {
        const token = ++playToken;
        for (let i = 0; i < runs.length; i += 1) {
          const run = runs[i];
          if (tests.length > 0) showTest(run.idx);
          const isLast = i === runs.length - 1;
          await renderer.playSequence(
            run.actions,
            { passed: run.passed, isFinalPhase: isFinalPhase && allPassed && isLast },
            {
              onStep: (idx, total, act) => {
                stepReadoutEl.textContent = stepLabel(run.idx, idx, total, act);
              },
            }
          );
          if (token !== playToken) return false;
          if (!isLast) await new Promise((resolve) => setTimeout(resolve, 500));
          if (token !== playToken) return false;
        }
        return true;
      };

      testTabEls.forEach((tab) => {
        tab.addEventListener('click', async () => {
          if (isRunning) return;
          audio.playClick();
          const idx = Number(tab.dataset.testIdx);
          const run = lastRuns?.find((r) => r.idx === idx);
          if (!run) {
            playToken += 1;
            showTest(idx);
            stepReadoutEl.textContent = tests[idx]?.lines.join(', ') || t('modal.ready-to-run-your');
            return;
          }
          isRunning = true;
          runBtn.disabled = true;
          replayBtn.disabled = true;
          await playRuns([run], lastRunPassed && idx === lastRuns[lastRuns.length - 1].idx);
          isRunning = false;
          runBtn.disabled = false;
          replayBtn.disabled = false;
        });
      });

      replayBtn.addEventListener('click', async () => {
        if (isRunning || !lastRuns) return;
        isRunning = true;
        replayBtn.disabled = true;
        runBtn.disabled = true;
        await playRuns(lastRuns, lastRunPassed);
        isRunning = false;
        replayBtn.disabled = false;
        runBtn.disabled = false;
      });

      // Progressive 3-tier hints per phase
      const renderPhaseHints = () => {
        const used = bossSession.phaseHintsUsed.get(phase.id) || 0;
        if (used <= 0) {
          hintArea.classList.add('hidden');
          return;
        }
        const tiers = [
          { label: t('hint.tier1'), text: phase.hints?.tier1_nudge },
          { label: t('hint.tier2'), text: phase.hints?.tier2_pattern },
          { label: t('hint.tier3Walkthrough'), text: phase.hints?.tier3_walkthrough },
        ];
        const cards = [];
        for (let i = 0; i < Math.min(used, 3); i += 1) {
          if (tiers[i].text) {
            cards.push(
              `<div class="hint-box"><div class="hint-box-title">💡 ${tiers[i].label}</div><div>${renderSafeMarkdown(tiers[i].text)}</div></div>`
            );
          }
        }
        if (used >= 3 && currentMode !== 'challenge' && phase.referenceSolution) {
          cards.push(
            `<div class="hint-box"><div class="hint-box-title">${t('modal.pip-s-worked-example-3')}</div><pre class="boss-recap-example"><code>${escapeHtml(phase.referenceSolution)}</code></pre></div>`
          );
        }
        hintArea.innerHTML = cards.join('');
        hintArea.classList.remove('hidden');
        hintBtn.textContent =
        used >= 3 ? t('hint.btn.allShownBoss') : t('hint.btn.askBoss', { n: used + 1 });
      };
      renderPhaseHints();

      hintBtn.addEventListener('click', () => {
        audio.playClick();
        const used = bossSession.phaseHintsUsed.get(phase.id) || 0;
        const failed = bossSession.phaseFailedAttempts.get(phase.id) || 0;
        if (used >= 3) {
          renderPhaseHints();
          return;
        }
        if (used === 1 && failed < 1) {
          consoleMsgEl.innerHTML = t('boss.hintGate');
          return;
        }
        bossSession.phaseHintsUsed.set(phase.id, used + 1);
        hintsUsed += 1;
        renderPhaseHints();
      });

      resetBtn.addEventListener('click', () => {
        audio.playClick();
        const starter = getStarterForPhase(currentMode);
        codeEl.value = starter;
        bossSession.phaseDrafts.set(phase.id, starter);
        codeEl.dispatchEvent(new Event('input', { bubbles: true }));
        gutter.setMarks(new Map());
        lastRuns = null;
        markTests(null);
        playToken += 1;
        if (tests.length > 0) showTest(0);
        else renderer.reset();
        stepReadoutEl.textContent = t('boss.arena.reset');
      });

      const runBossSpell = async () => {
        if (isRunning) return;
        isRunning = true;
        runBtn.disabled = true;
        replayBtn.disabled = true;
        gutter.setMarks(new Map());
        stepReadoutEl.textContent = t('boss.arena.running');
        markTests(null);

        const studentCode = codeEl.value;
        const result = await pyRunner.runBossPhase(studentCode, phase, Boolean(diff.showRawTracebacks));

        if (onAttempt) {
          onAttempt({
            trialId: trial.id,
            passed: Boolean(result.passed && isFinalPhase),
            hintsUsed,
            difficultyMode: currentMode,
            durationMs: computeDurationMs(),
            errorType: sanitizeAttemptErrorType(result.errorType),
          });
        }

        const runs = runsFromResult(result);
        lastRuns = runs;
        lastRunPassed = Boolean(result.passed);
        if (tests.length > 0) markTests(runs);

        await playRuns(runs, lastRunPassed);

        if (result.passed) {
          bossSession.clearedPhases.add(phase.id);
          speakerState = 'hit';
          dialogueBox.className = 'boss-dialogue-box state-hit';
          speakerNameEl.textContent = boss.name;
          dialogueTextEl.textContent = `"${isFinalPhase ? boss.defeatLine : phase.hitReaction}"`;
          stepReadoutEl.textContent = isFinalPhase
        ? t('boss.arena.victory')
        : t('boss.arena.phaseCleared', { n: phaseIdx + 1 });
          const outLine = result.stdout && result.stdout.trim() ? `<div class="boss-stdout">Output: ${escapeHtml(result.stdout.trim())}</div>` : '';
          consoleMsgEl.innerHTML = `<strong class="boss-msg-ok">${t('modal.all-arena-checks-passed')}</strong> ${isFinalPhase ? t('boss.defeatedMsg', { boss: escapeHtml(boss.name) }) : t('boss.nextPhaseMsg')}${outLine}`;

          // Update HP pips in header immediately
          this.content.querySelectorAll('.boss-hp-pip').forEach((pipEl, i) => {
            const p = bossPhases[i];
            if (p && bossSession.clearedPhases.has(p.id)) {
              pipEl.classList.add('broken');
              pipEl.classList.remove('active');
            }
          });

          nextBtn.classList.remove('hidden');
          nextBtn.focus();

          if (isFinalPhase && !isPractice && onSolved) {
            await onSolved(trial);
          }
        } else {
          bossSession.phaseFailedAttempts.set(phase.id, (bossSession.phaseFailedAttempts.get(phase.id) || 0) + 1);
          failedAttempts += 1;
          speakerState = 'taunt';
          dialogueBox.className = 'boss-dialogue-box state-fail';
          speakerNameEl.textContent = boss.name;
          dialogueTextEl.textContent = `"${phase.failTaunt}"`;
          stepReadoutEl.textContent = result.errorType ? `${result.errorType}` : t('boss.arena.fizzled');

          if (result.errorLine) {
            gutter.setMarks(new Map([[result.errorLine, { kind: 'err', icon: '⚠', badge: result.errorType || 'Error' }]]));
            gutter.scrollToLine(result.errorLine);
          }
          const outLine = result.stdout && result.stdout.trim() ? `<div class="boss-stdout">Output: ${escapeHtml(result.stdout.trim())}</div>` : '';
          consoleMsgEl.innerHTML = `<strong class="boss-msg-err">🐉 Pip:</strong> ${escapeHtml(result.pipMessage || 'Check your spell and try again!')}${outLine}`;
        }

        isRunning = false;
        runBtn.disabled = false;
        if (runs.some((r) => r.actions.length > 0)) replayBtn.disabled = false;
      };

      runBtn.addEventListener('click', runBossSpell);
      attachCodeEditorKeys(codeEl, runBossSpell);

      nextBtn.addEventListener('click', () => {
        audio.playClick();
        if (isFinalPhase) {
          renderCelebrationView({
            stdout: '',
            explanation: t('boss.defeatedExplanation', { boss: boss.name, dragon: dragonName }),
            isPractice,
            solvedInChallenge: currentMode === 'challenge' && !isPractice,
          });
        } else {
          bossSession.activePhaseIdx = phaseIdx + 1;
          renderBossBattleView(isPractice);
        }
      });

      this.content.querySelector('#btn-boss-recap')?.addEventListener('click', () => {
        audio.playClick();
        renderBossBattleRecapView(isPractice, true);
      });

      this.content.querySelectorAll('[data-close]').forEach((btn) => {
        btn.addEventListener('click', () => this.close());
      });
    };

    if (alreadySolved) {
      renderCompletedSummary();
    } else if (trial.trialType === 'multiple_choice') {
      renderMultipleChoiceView(false);
    } else if (trial.trialType === 'boss_battle' && trial.bossBattle) {
      renderBossBattleRecapView(false, false);
    } else if (hasIntroChoice && !hasExistingDraft) {
      renderIntroChoiceView(false);
    } else {
      renderEditorView(false);
    }
  }

  // ==================== BRAM'S WORKSHOP MODAL ====================
  openWorkshopModal({ catalog, save, eraKey, unlockedRealmIds = null, realmNamesById = {}, onSaveUpdated }) {
    audio.playClick();
    music.setDucked(true);
    let workingSave = structuredClone(save);
    if (!workingSave.stats || typeof workingSave.stats !== 'object') {
      workingSave.stats = { charisma: 0, courage: 0 };
    }
    workingSave.stats.arrows = Number(workingSave.stats.arrows) || 0;
    workingSave.stats.potions = Number(workingSave.stats.potions) || 0;
    if (!Array.isArray(workingSave.stats.customItems)) {
      workingSave.stats.customItems = [];
    }
    if (!Array.isArray(workingSave.stats.completedWorkshopChallenges)) {
      workingSave.stats.completedWorkshopChallenges = [];
    }
    if (!Array.isArray(workingSave.ownedUnlockIds)) {
      workingSave.ownedUnlockIds = [];
    }
    if (workingSave.appearance?.tunic === 'crimson' && !workingSave.ownedUnlockIds.includes('tunic-crimson')) {
      workingSave.ownedUnlockIds.push('tunic-crimson');
    }
    if (workingSave.appearance?.tunic === 'navy' && !workingSave.ownedUnlockIds.includes('tunic-navy')) {
      workingSave.ownedUnlockIds.push('tunic-navy');
    }

    const hasRealmGate = Array.isArray(unlockedRealmIds);
    const unlockedRealmSet = hasRealmGate ? new Set(unlockedRealmIds) : null;
    const isRealmReached = (realmId) => {
      if (!realmId || !unlockedRealmSet) return true;
      return unlockedRealmSet.has(realmId);
    };
    const getRealmLabel = (realmId) =>
      (realmId && realmNamesById && realmNamesById[realmId]) || realmId || t('realm.laterFallback');

    let previewDirIndex = 0;
    const dirs = ['down', 'right', 'up', 'left'];
    let previewFrame = 0;
    let activeTab = 'gear'; // 'gear' | 'recipes' | 'challenges'
    let activeChallenge = null;

    const consumables = Array.isArray(catalog.consumables) ? catalog.consumables : [];
    const recipes = Array.isArray(catalog.workshopRecipes) ? catalog.workshopRecipes : [];
    const challenges = Array.isArray(catalog.workshopChallenges) ? catalog.workshopChallenges : [];
    const solvedCount = Array.isArray(workingSave.solvedTrials) ? workingSave.solvedTrials.length : 0;

    const normalizeCall = (line) =>
      String(line || '')
        .trim()
        .replace(/'/g, '"')
        .replace(/\s+/g, '');

    const matchConsumableForLine = (line) => {
      const norm = normalizeCall(line);
      if (!norm || norm.startsWith('#')) return null;
      const arrowMatch = norm.match(/^forge_arrows\((\d*)\)$/);
      if (arrowMatch) {
        const qty = Math.max(1, Math.min(50, arrowMatch[1] ? Number(arrowMatch[1]) : 1));
        return {
          id: 'consumable-arrows',
          name: t('workshop.item.arrows', { qty }),
          shardCost: 5 * qty,
          stackable: true,
        };
      }
      const potionMatch = norm.match(/^brew_potion\((\d*)\)$/);
      if (potionMatch) {
        const qty = Math.max(1, Math.min(50, potionMatch[1] ? Number(potionMatch[1]) : 1));
        return {
          id: 'consumable-potions',
          name: t('workshop.item.potion', { qty }),
          shardCost: 10 * qty,
          stackable: true,
        };
      }
      if (/^forge_custom\(/.test(norm)) {
        return {
          id: 'consumable-custom',
          name: t('workshop.customRelic'),
          shardCost: 15,
          stackable: true,
        };
      }
      return null;
    };

    const matchUnlockableForLine = (line) => {
      const norm = normalizeCall(line);
      if (!norm || norm.startsWith('#')) return null;
      const unlockables = catalog.unlockables || [];
      const exact = unlockables.find((u) => normalizeCall(u.functionCall) === norm);
      if (exact) return exact;
      if (/^add_charisma\(\d+\)$/.test(norm)) {
        return unlockables.find((u) => u.id === 'stat-charisma-1') || null;
      }
      if (/^add_courage\(\d+\)$/.test(norm)) {
        return unlockables.find((u) => u.id === 'stat-courage-1') || null;
      }
      return matchConsumableForLine(line);
    };

    const estimateCart = (codeText) => {
      const seenOwned = new Set(workingSave.ownedUnlockIds || []);
      const queuedIds = new Set();
      const currentShards = Number(workingSave.byteShards) || 0;
      let totalCost = 0;
      let runningShards = currentShards;
      let firstOverBudget = null;
      const lines = String(codeText || '').split('\n');
      const items = [];
      lines.forEach((rawLine, idx) => {
        const item = matchUnlockableForLine(rawLine);
        if (!item) return;
        const alreadyOwned = !item.stackable && seenOwned.has(item.id);
        if (!alreadyOwned && !item.stackable && !isRealmReached(item.unlockRealmId)) return;
        const lineNumber = idx + 1;
        queuedIds.add(item.id);
        const cost = alreadyOwned ? 0 : Number(item.shardCost) || 0;
        const shardsBefore = runningShards;
        if (!alreadyOwned) {
          if (!item.stackable) seenOwned.add(item.id);
          totalCost += cost;
          runningShards -= cost;
        }
        const wentOverHere = !alreadyOwned && shardsBefore >= 0 && runningShards < 0;
        const overBudget = runningShards < 0;
        const entry = {
          id: item.id,
          name: item.name,
          call: rawLine.trim(),
          lineNumber,
          cost,
          alreadyOwned,
          shardsBefore,
          shardsAfter: runningShards,
          wentOverHere,
          overBudget,
        };
        if (wentOverHere && !firstOverBudget) {
          firstOverBudget = entry;
        }
        items.push(entry);
      });
      return {
        currentShards,
        totalCost,
        remaining: currentShards - totalCost,
        items,
        queuedIds,
        firstOverBudget,
      };
    };

    const renderInventoryHtml = () => {
      const arrows = Number(workingSave.stats?.arrows) || 0;
      const potions = Number(workingSave.stats?.potions) || 0;
      const customCount = Array.isArray(workingSave.stats?.customItems)
        ? workingSave.stats.customItems.length
        : 0;
      const customPreview =
        customCount > 0
          ? ` (${escapeHtml(workingSave.stats.customItems[customCount - 1])})`
          : '';
      return `
        <span>🎒 <strong>${t('modal.pack')}</strong></span>
        <span class="pill pill-muted">🏹 ${arrows} Arrows</span>
        <span class="pill pill-muted">🧪 ${potions} Potions</span>
        <span class="pill pill-violet">✨ ${customCount} Relic${customCount === 1 ? '' : 's'}${customPreview}</span>
      `;
    };

    const renderSpellsBarHtml = () => {
      const spells = Array.isArray(workingSave.unlockedSpells) ? workingSave.unlockedSpells : [];
      if (spells.length === 0) return '';
      const pills = spells
        .map((sp) => {
          const clean = String(sp || '').trim();
          const callText = clean.endsWith('()') ? clean : `${clean}()`;
          return `<button type="button" class="ws-spell-pill" data-spell-call="${escapeHtml(callText)}">✨ ${escapeHtml(callText)}</button>`;
        })
        .join('');
      return `
        <div id="ws-spells-bar" class="ws-spells-bar">
          <span>🐉 <strong>${t('modal.secret-dragon-spells')}</strong></span>
          ${pills}
        </div>
      `;
    };

    const renderGearCatalogHtml = (cart = null) => {
      const owned = new Set(workingSave.ownedUnlockIds || []);
      const currentShards = Number(workingSave.byteShards) || 0;
      const effectiveBudget = cart ? Math.max(0, cart.remaining) : currentShards;
      const queuedIds = cart ? cart.queuedIds : new Set();

      const consumableHtml = consumables
        .map((item) => {
          const cost = Number(item.shardCost) || 0;
          const canAfford = effectiveBudget >= cost;
          const count =
            item.inventoryKey === 'customItems'
              ? (workingSave.stats.customItems || []).length
              : Number(workingSave.stats[item.inventoryKey]) || 0;
          const stateClass = canAfford ? 'affordable' : 'unaffordable';
          const badge = canAfford
            ? `<span class="pill pill-gold">${t('workshop.pill.each', { cost, count })}</span>`
            : `<span class="pill pill-rose">${t('workshop.pill.each', { cost, count })}</span>`;
          return `
            <div class="catalog-item ${stateClass}" data-call="${escapeHtml(item.functionCall)}" data-stackable="1">
              <div>
                <div class="catalog-item-title">${escapeHtml(item.name)}</div>
                <div class="catalog-item-call">${escapeHtml(item.functionCall)}</div>
                <div class="catalog-item-desc">${renderSafeMarkdown(item.description)}</div>
              </div>
              <div class="catalog-item-badge">${badge}</div>
            </div>
          `;
        })
        .join('');

      const gearHtml = (catalog.unlockables || [])
        .map((item) => {
          const isOwned = owned.has(item.id);
          const realmUnlocked = isOwned || isRealmReached(item.unlockRealmId);
          const realmLabel = getRealmLabel(item.unlockRealmId);
          const isQueued = !isOwned && realmUnlocked && queuedIds.has(item.id);
          const cost = Number(item.shardCost) || 0;
          const canAfford = effectiveBudget >= cost;
          const missing = Math.max(0, cost - effectiveBudget);
          const stateClass = isOwned
            ? 'owned'
            : !realmUnlocked
              ? 'locked-realm'
              : isQueued
                ? 'queued'
                : canAfford
                  ? 'affordable'
                  : 'unaffordable';
          const badge = isOwned
            ? `<span class="pill pill-green">${t('workshop.pill.owned')}</span>`
            : !realmUnlocked
              ? `<span class="pill pill-muted">🔒 Reach ${escapeHtml(realmLabel)} (${cost} 💎)</span>`
              : isQueued
                ? `<span class="pill pill-sky">${t('workshop.pill.inCode', { cost })}</span>`
                : canAfford
                  ? `<span class="pill pill-gold">${t('workshop.pill.readyToForge', { cost })}</span>`
                  : `<span class="pill pill-rose">${t('workshop.pill.needMore', { cost, missing })}</span>`;
          return `
            <div class="catalog-item ${stateClass}" data-call="${escapeHtml(item.functionCall)}" ${!realmUnlocked ? `data-locked-realm="${escapeHtml(realmLabel)}"` : ''}>
              <div>
                <div class="catalog-item-title">${escapeHtml(item.name)}</div>
                <div class="catalog-item-call">${realmUnlocked ? escapeHtml(item.functionCall) : t('workshop.blueprintSealed')}</div>
                <div class="catalog-item-desc">${renderSafeMarkdown(item.description)}</div>
              </div>
              <div class="catalog-item-badge">${badge}</div>
            </div>
          `;
        })
        .join('');

      return `${consumableHtml}${gearHtml}`;
    };

    const renderRecipesHtml = () => {
      if (recipes.length === 0) {
        return `<div class="muted-text">${t('workshop.noRecipes')}</div>`;
      }
      return recipes
        .map((r) => {
          const realmOk = isRealmReached(r.unlockRealmId);
          const trialsOk = solvedCount >= (Number(r.minSolvedTrials) || 0);
          const unlocked = realmOk && trialsOk;
          const lockLabel = !realmOk
            ? t('workshop.lockRealm', { realm: getRealmLabel(r.unlockRealmId) })
            : t('workshop.lockTrials', { needed: r.minSolvedTrials, solved: solvedCount });
          return `
            <div class="ws-recipe-card">
              <div class="ws-card-top">
                <strong style="font-size:14px;">${escapeHtml(r.title)}</strong>
                <span class="pill ${unlocked ? 'pill-violet' : 'pill-muted'}">${renderSafeMarkdown(r.concept)}</span>
              </div>
              <div class="catalog-item-desc">${renderSafeMarkdown(r.description)}</div>
              ${
                unlocked
                  ? `<pre class="ws-card-code">${escapeHtml(r.starterCode.trim())}</pre>`
                  : `<div class="ws-locked-note">${t('workshop.lockedNote', { label: escapeHtml(lockLabel) })}</div>`
              }
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span class="muted-text" style="font-size:12px; margin:0;">
                  ${unlocked ? t('workshop.readyToTinker') : escapeHtml(lockLabel)}
                </span>
                <button type="button" class="btn btn-sm ${unlocked ? 'btn-sky' : 'btn-ghost'}" data-load-recipe="${escapeHtml(r.id)}" ${unlocked ? '' : 'disabled'}>
                  ${unlocked ? t('workshop.loadRecipe') : t('workshop.locked')}
                </button>
              </div>
            </div>
          `;
        })
        .join('');
    };

    const renderChallengesHtml = () => {
      const doneSet = new Set(workingSave.stats.completedWorkshopChallenges || []);
      if (challenges.length === 0) {
        return `<div class="muted-text">${t('workshop.noChallenges')}</div>`;
      }
      return challenges
        .map((c) => {
          const isDone = doneSet.has(c.id);
          const realmOk = isDone || isRealmReached(c.unlockRealmId);
          const isSelected = activeChallenge?.id === c.id;
          const realmLabel = getRealmLabel(c.unlockRealmId);
          return `
            <div class="ws-challenge-card ${isDone ? 'completed' : ''}">
              <div class="ws-card-top">
                <strong style="font-size:14px;">${isDone ? '✓ ' : realmOk ? '🎯 ' : '🔒 '}${escapeHtml(c.title)}</strong>
                <span class="pill ${isDone ? 'pill-green' : realmOk ? 'pill-gold' : 'pill-muted'}">
                  ${isDone ? '✓ Cleared' : `+${c.shardReward} 💎`}
                </span>
              </div>
              <div style="display:flex; gap:6px; flex-wrap:wrap;">
                <span class="pill pill-blue">${escapeHtml(c.realmHint || t('workshop.spacedReview'))}</span>
                <span class="pill pill-muted">${renderSafeMarkdown(c.concept)}</span>
              </div>
              <div class="catalog-item-desc">
                ${
                  realmOk
                    ? renderSafeMarkdown(c.prompt)
                    : `${t('workshop.reachForChallenge', { realm: escapeHtml(realmLabel) })}`
                }
              </div>
              <div style="display:flex; justify-content:flex-end;">
                <button type="button" class="btn btn-sm ${isSelected ? 'btn-gold' : realmOk ? 'btn-primary' : 'btn-ghost'}" data-load-challenge="${escapeHtml(c.id)}" ${realmOk ? '' : 'disabled'}>
                  ${!realmOk ? t('workshop.reachRealm', { realm: escapeHtml(realmLabel) }) : isSelected ? t('workshop.activeInEditor') : isDone ? t('workshop.practiceAgain') : t('workshop.tryChallenge')}
                </button>
              </div>
            </div>
          `;
        })
        .join('');
    };

    const wsQuickKeys = getQuickKeysForContext({ useTrainingSpells: eraKey === '8bit' });

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.bram-s-tinkerer-workshop')}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold" id="ws-shards-pill">${t('workshop.pill.shards', { shards: Number(workingSave.byteShards) || 0 })}</span>
            <span class="pill pill-blue" id="ws-stats-pill">${t('workshop.pill.stats', { charisma: Number(workingSave.stats?.charisma) || 0, courage: Number(workingSave.stats?.courage) || 0 })}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>

      <p class="muted-text" style="margin-top:-6px;">
        ${t('workshop.bramPitch')}
      </p>

      <div class="workshop-grid">
        <div style="display:flex; flex-direction:column; gap:10px;">
          <div class="preview-stage" style="padding:10px;">
            <canvas id="ws-preview-canvas" width="160" height="104" class="pixel-canvas" style="width:200px; height:130px;"></canvas>
            <div class="preview-controls">
              <button id="ws-turn-btn" class="btn btn-sm btn-ghost">${t('modal.turn-hero')}</button>
            </div>
          </div>
          <div id="ws-balance-banner" class="ws-balance-banner">
            ${t('workshop.balanceBanner', { shards: Number(workingSave.byteShards) || 0 })}
          </div>
          <div id="ws-inventory-bar" class="ws-inventory-bar">
            ${renderInventoryHtml()}
          </div>
          ${renderSpellsBarHtml()}
          <div class="ws-tabs" role="tablist">
            <button type="button" class="ws-tab-btn active" data-ws-tab="gear">${t('modal.gear-items')}</button>
            <button type="button" class="ws-tab-btn" data-ws-tab="recipes">📜 Recipes (${recipes.length})</button>
            <button type="button" class="ws-tab-btn" data-ws-tab="challenges">🎯 Challenges (${challenges.length})</button>
          </div>
          <div id="ws-catalog" class="catalog-list">
            ${renderGearCatalogHtml()}
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:12px;">
          <div id="ws-challenge-banner" class="challenge-banner hidden"></div>
          <div id="ws-cart-bar" class="ws-cart-bar"></div>
          ${renderQuickKeysHtml('ws-quick-keys', wsQuickKeys)}
          <div class="code-editor-shell">
            <div class="code-editor-bar">
              <span id="ws-editor-cta" class="code-editor-cta">${t('modal.forge-code-box')}</span>
              <span class="code-editor-sub">${t('modal.click-items-on-the')}</span>
            </div>
            <div class="code-editor-body">
              <div id="ws-code-gutter" class="code-gutter" aria-hidden="true"></div>
              <div class="code-textarea-wrap">
                <div id="ws-code-highlights" class="code-line-highlights" aria-hidden="true"></div>
                <textarea id="ws-code" class="code-editor" spellcheck="false" autocomplete="off" autocapitalize="off" autocorrect="off" inputmode="text" placeholder="${t('workshop.codePlaceholder')}"></textarea>
              </div>
            </div>
          </div>
          <div class="editor-actions">
            <button id="ws-run-btn" class="btn btn-gold">${t('modal.run-forge-code')}</button>
            <button id="ws-exit-challenge-btn" class="btn btn-ghost hidden">${t('modal.back-to-free-forge')}</button>
            <button id="ws-clear-btn" class="btn btn-ghost">${t('modal.clear')}</button>
          </div>
          <div id="ws-output" class="pip-console">
            <div class="pip-console-header">${t('modal.bram-says')}</div>
            <div class="pip-console-body">${t('workshop.pipIntro', { recipe: `<strong>${t('modal.concept-recipe')}</strong>`, challenges: `<strong>${t('modal.challenges')}</strong>` })}</div>
          </div>
        </div>
      </div>
      `,
      'modal-wide'
    );

    const previewCanvas = this.content.querySelector('#ws-preview-canvas');
    if (previewCanvas && (eraKey === '64bit' || eraKey === '128bit')) {
      previewCanvas.width = 320;
      previewCanvas.height = 208;
      previewCanvas.classList.remove('pixel-canvas');
    }
    const catalogEl = this.content.querySelector('#ws-catalog');
    const cartBarEl = this.content.querySelector('#ws-cart-bar');
    const inventoryBarEl = this.content.querySelector('#ws-inventory-bar');
    const challengeBannerEl = this.content.querySelector('#ws-challenge-banner');
    const editorCtaEl = this.content.querySelector('#ws-editor-cta');
    const exitChallengeBtn = this.content.querySelector('#ws-exit-challenge-btn');
    const codeEl = this.content.querySelector('#ws-code');
    const wsGutter = attachCodeGutter(
      codeEl,
      this.content.querySelector('#ws-code-gutter'),
      this.content.querySelector('#ws-code-highlights')
    );
    const runBtn = this.content.querySelector('#ws-run-btn');
    const clearBtn = this.content.querySelector('#ws-clear-btn');
    const outputEl = this.content.querySelector('#ws-output');
    const shardsPill = this.content.querySelector('#ws-shards-pill');
    const balanceVal = this.content.querySelector('#ws-balance-value');
    const statsPill = this.content.querySelector('#ws-stats-pill');

    wireQuickKeysBar(this.content.querySelector('#ws-quick-keys'), codeEl, wsQuickKeys);

    const destroyWsAc = attachAutocomplete(codeEl, () =>
      mergeLiveCodeSuggestions(buildWorkshopSuggestions(catalog, workingSave), codeEl.value)
    );
    this.addCleanup(destroyWsAc);

    const animInterval = setInterval(() => {
      previewFrame += 1;
      this.sprites.drawHeroAndPipPreview(
        previewCanvas,
        workingSave.appearance,
        eraKey,
        dirs[previewDirIndex],
        previewFrame
      );
    }, 240);
    this.addCleanup(() => clearInterval(animInterval));

    this.sprites.drawHeroAndPipPreview(previewCanvas, workingSave.appearance, eraKey, dirs[previewDirIndex], 0);

    this.content.querySelector('#ws-turn-btn')?.addEventListener('click', () => {
      previewDirIndex = (previewDirIndex + 1) % dirs.length;
      audio.playClick();
    });

    const syncChallengeModeUi = () => {
      if (activeChallenge) {
        challengeBannerEl.classList.remove('hidden');
        challengeBannerEl.innerHTML = `
          <div>
            <strong>${t('workshop.reviewChallenge', { title: escapeHtml(activeChallenge.title) })}</strong>
            <div style="margin-top:3px;">${renderSafeMarkdown(activeChallenge.prompt)}</div>
          </div>
          <span class="pill pill-gold">+${activeChallenge.shardReward} 💎 Reward</span>
        `;
        cartBarEl.classList.add('hidden');
        editorCtaEl.textContent = `🎯 CHALLENGE: ${activeChallenge.title.toUpperCase()}`;
        runBtn.textContent = t('workshop.btn.checkChallenge');
        runBtn.className = 'btn btn-primary';
        exitChallengeBtn.classList.remove('hidden');
      } else {
        challengeBannerEl.classList.add('hidden');
        cartBarEl.classList.remove('hidden');
        editorCtaEl.textContent = t('workshop.forgeCodeBox');
        runBtn.textContent = t('workshop.btn.runForge');
        runBtn.className = 'btn btn-gold';
        exitChallengeBtn.classList.add('hidden');
      }
    };

    const renderActiveTabList = (cart = null) => {
      if (activeTab === 'recipes') {
        catalogEl.innerHTML = renderRecipesHtml();
        catalogEl.querySelectorAll('[data-load-recipe]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const recipe = recipes.find((r) => r.id === btn.dataset.loadRecipe);
            if (!recipe) return;
            activeChallenge = null;
            syncChallengeModeUi();
            codeEl.value = recipe.starterCode;
            codeEl.focus();
            refreshCartAndCatalog();
            audio.playClick();
          });
        });
      } else if (activeTab === 'challenges') {
        catalogEl.innerHTML = renderChallengesHtml();
        catalogEl.querySelectorAll('[data-load-challenge]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const chal = challenges.find((c) => c.id === btn.dataset.loadChallenge);
            if (!chal) return;
            activeChallenge = chal;
            syncChallengeModeUi();
            codeEl.value = chal.starterCode || '';
            codeEl.focus();
            wsGutter.setMarks(new Map());
            renderActiveTabList();
            audio.playClick();
          });
        });
      } else {
        catalogEl.innerHTML = renderGearCatalogHtml(cart);
        wireCatalogClicks();
      }
    };

    const refreshCartAndCatalog = () => {
      if (inventoryBarEl) {
        inventoryBarEl.innerHTML = renderInventoryHtml();
      }
      const cart = activeChallenge ? null : estimateCart(codeEl.value);
      const marks = new Map();
      if (cart) {
        for (const it of cart.items) {
          if (it.wentOverHere) {
            const need = Math.max(1, it.cost - Math.max(0, it.shardsBefore));
            marks.set(it.lineNumber, {
              kind: 'hl-error',
              icon: '⚠️',
              badge: t('workshop.overBudgetBadge', { need }),
            });
          } else if (it.overBudget) {
            marks.set(it.lineNumber, {
              kind: 'hl-over-after',
              icon: '🔒',
              badge: 'over budget',
            });
          } else if (cart.remaining < 0) {
            marks.set(it.lineNumber, {
              kind: 'hl-ok',
              badge: `✓ ${it.shardsAfter} 💎 left`,
            });
          }
        }
      }
      wsGutter.setMarks(marks);
      if (cartBarEl && cart) {
        if (cart.items.length === 0) {
          cartBarEl.className = 'ws-cart-bar';
          cartBarEl.innerHTML = `
            <span>💎 Have: <strong>${cart.currentShards}</strong></span>
            <span class="muted-text">${t('workshop.cartEmptyHint')}</span>
          `;
        } else if (cart.remaining >= 0) {
          cartBarEl.className = 'ws-cart-bar ok';
          cartBarEl.innerHTML = `
            <span>💎 Have: <strong>${cart.currentShards}</strong></span>
            <span>− 🛒 Order (${cart.items.length}): <strong>${cart.totalCost}</strong></span>
            <span>${t('workshop.cartLeftAfter', { remaining: cart.remaining })}</span>
          `;
        } else {
          const shortBy = Math.abs(cart.remaining);
          const overLine = cart.firstOverBudget;
          const lineRows = cart.items
            .map((it) => {
              if (it.alreadyOwned) {
                return `<div class="ws-cart-line ok">${t('workshop.cart.owned', {
              line: it.lineNumber,
              name: escapeHtml(it.name),
            })}</div>`;
              }
              if (it.wentOverHere) {
                const need = Math.max(1, it.cost - Math.max(0, it.shardsBefore));
                return `<div class="ws-cart-line over-trigger">${t('workshop.cart.overTrigger', {
              line: it.lineNumber,
              name: escapeHtml(it.name),
              cost: it.cost,
              had: Math.max(0, it.shardsBefore),
              need,
            })}</div>`;
              }
              if (it.overBudget) {
                return `<div class="ws-cart-line over-after">${t('workshop.cart.overAfter', {
              line: it.lineNumber,
              name: escapeHtml(it.name),
              cost: it.cost,
            })}</div>`;
              }
              return `<div class="ws-cart-line ok">${t('workshop.cart.spent', {
              line: it.lineNumber,
              name: escapeHtml(it.name),
              cost: it.cost,
              left: it.shardsAfter,
            })}</div>`;
            })
            .join('');
          cartBarEl.className = 'ws-cart-bar over';
          cartBarEl.innerHTML = `
            <div class="ws-cart-summary">
              <span>💎 Have: <strong>${cart.currentShards}</strong></span>
              <span>− 🛒 Order (${cart.items.length}): <strong>${cart.totalCost}</strong></span>
              <span>${t('workshop.cartShortBy', {
              short: shortBy,
              where: overLine
                ? t('workshop.cartOverOnLine', { line: overLine.lineNumber })
                : '',
            })}</span>
            </div>
            <div class="ws-cart-lines">${lineRows}</div>
          `;
        }
      }
      renderActiveTabList(cart);
    };

    const wireCatalogClicks = () => {
      catalogEl.querySelectorAll('.catalog-item').forEach((el) => {
        el.addEventListener('click', () => {
          const lockedRealm = el.dataset.lockedRealm;
          if (lockedRealm) {
            audio.playError();
            outputEl.className = 'pip-console error';
            outputEl.innerHTML = `
              <div class="pip-console-header">${t('modal.blueprint-sealed')}</div>
              <div class="pip-console-body">${t('workshop.bramLockedRealm', { realm: escapeHtml(lockedRealm) })}</div>
            `;
            return;
          }
          activeChallenge = null;
          syncChallengeModeUi();
          const call = el.dataset.call;
          const isStackable = el.dataset.stackable === '1';
          const current = codeEl.value.trim();
          const lines = current ? current.split('\n').filter((l) => l.trim()) : [];
          if (isStackable || !lines.some((l) => normalizeCall(l) === normalizeCall(call))) {
            lines.push(call);
          }
          codeEl.value = lines.join('\n') + '\n';
          codeEl.focus();
          refreshCartAndCatalog();
          audio.playClick();
        });
      });
    };

    this.content.querySelectorAll('[data-spell-call]').forEach((spellBtn) => {
      spellBtn.addEventListener('click', () => {
        activeChallenge = null;
        syncChallengeModeUi();
        const call = spellBtn.dataset.spellCall;
        const current = codeEl.value.trim();
        const lines = current ? current.split('\n').filter((l) => l.trim()) : [];
        lines.push(call);
        codeEl.value = lines.join('\n') + '\n';
        codeEl.focus();
        refreshCartAndCatalog();
        audio.playClick();
      });
    });

    this.content.querySelectorAll('[data-ws-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        activeTab = tabBtn.dataset.wsTab;
        this.content.querySelectorAll('[data-ws-tab]').forEach((b) => {
          b.classList.toggle('active', b.dataset.wsTab === activeTab);
        });
        renderActiveTabList(activeChallenge ? null : estimateCart(codeEl.value));
        audio.playClick();
      });
    });

    exitChallengeBtn.addEventListener('click', () => {
      activeChallenge = null;
      syncChallengeModeUi();
      codeEl.value = '';
      refreshCartAndCatalog();
      audio.playClick();
    });

    codeEl.addEventListener('input', refreshCartAndCatalog);
    syncChallengeModeUi();
    refreshCartAndCatalog();

    clearBtn.addEventListener('click', () => {
      codeEl.value = '';
      codeEl.focus();
      refreshCartAndCatalog();
      audio.playClick();
    });

    const runForge = async () => {
      const code = codeEl.value.trim();
      if (!code) return;

      if (activeChallenge) {
        const chal = activeChallenge;
        runBtn.disabled = true;
        runBtn.textContent = 'Checking...';
        audio.playCodeRun();

        const res = await pyRunner.runTrial(code, chal.testCode, false, {
          requiredConstructs: chal.requiredConstructs,
          mockInputs: chal.mockInputs || null,
          unlockedSpells: Array.isArray(workingSave?.unlockedSpells) ? workingSave.unlockedSpells : null,
        });
        runBtn.disabled = false;
        runBtn.textContent = t('workshop.btn.checkChallenge');

        if (res.passed) {
          audio.playSuccess();
          const doneList = workingSave.stats.completedWorkshopChallenges || [];
          const firstTime = !doneList.includes(chal.id);
          if (firstTime) {
            doneList.push(chal.id);
            workingSave.stats.completedWorkshopChallenges = doneList;
            workingSave.byteShards = (Number(workingSave.byteShards) || 0) + (Number(chal.shardReward) || 0);
            shardsPill.textContent = t('workshop.pill.shards', { shards: workingSave.byteShards });
            if (balanceVal) balanceVal.textContent = String(workingSave.byteShards);
            if (onSaveUpdated) {
              onSaveUpdated(workingSave);
            }
          }
          wsGutter.setMarks(new Map());
          renderActiveTabList();
          outputEl.className = 'pip-console success';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.challenge-cleared')}</div>
            <div class="pip-console-body">
              ${
                firstTime
                  ? t('workshop.challengeReward', {
                      shards: chal.shardReward,
                      title: escapeHtml(chal.title),
                    })
                  : t('workshop.challengePractice', { title: escapeHtml(chal.title) })
              }
              ${res.stdout ? `<div class="console-stdout" style="margin-top:6px;">${t('editor.outputLabel')}\n${escapeHtml(res.stdout)}</div>` : ''}
            </div>
          `;
        } else {
          if (res.errorLine) {
            const errLn = Number(res.errorLine);
            wsGutter.setMarks(
              new Map([[errLn, { kind: 'hl-error', icon: '⚠️', badge: 'check this line' }]])
            );
            wsGutter.scrollToLine(errLn);
          }
          audio.playError();
          outputEl.className = 'pip-console error';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.pip-s-challenge-clue')}</div>
            <div class="pip-console-body">${renderSafeMarkdown(res.pipMessage)}</div>
            ${res.stdout ? `<div class="console-stdout">Output:\n${escapeHtml(res.stdout)}</div>` : ''}
          `;
        }
        return;
      }

      const startShards = Number(workingSave.byteShards) || 0;
      runBtn.disabled = true;
      runBtn.textContent = 'Forging...';
      audio.playCodeRun();

      const workshopSaveInput = {
        ...workingSave,
        inventory: {
          arrows: Number(workingSave.stats?.arrows) || 0,
          potions: Number(workingSave.stats?.potions) || 0,
        },
        customItems: Array.isArray(workingSave.stats?.customItems)
          ? [...workingSave.stats.customItems]
          : [],
        ...(hasRealmGate ? { unlockedRealmIds: [...unlockedRealmSet], realmNamesById } : {}),
      };
      const res = await pyRunner.runWorkshop(code, catalog.unlockables || [], workshopSaveInput);
      runBtn.disabled = false;
      runBtn.textContent = t('workshop.btn.runForge');

      if (res.passed) {
        workingSave.appearance = { ...workingSave.appearance, ...res.appearance };
        workingSave.stats = {
          ...workingSave.stats,
          ...res.stats,
          arrows: Number(res.inventory?.arrows ?? workingSave.stats?.arrows) || 0,
          potions: Number(res.inventory?.potions ?? workingSave.stats?.potions) || 0,
          customItems: Array.isArray(res.customItems)
            ? [...res.customItems]
            : Array.isArray(workingSave.stats?.customItems)
              ? [...workingSave.stats.customItems]
              : [],
          completedWorkshopChallenges: Array.isArray(workingSave.stats?.completedWorkshopChallenges)
            ? [...workingSave.stats.completedWorkshopChallenges]
            : [],
        };
        workingSave.ownedUnlockIds = [...res.ownedUnlockIds];
        workingSave.byteShards = res.byteShards;

        shardsPill.textContent = t('workshop.pill.shards', { shards: workingSave.byteShards });
        if (balanceVal) balanceVal.textContent = String(workingSave.byteShards);
        statsPill.textContent = t('workshop.pill.stats', { charisma: workingSave.stats.charisma, courage: workingSave.stats.courage });
        codeEl.value = '';
        refreshCartAndCatalog();

        audio.playForge();
        outputEl.className = 'pip-console success';
        outputEl.innerHTML = `
          <div class="pip-console-header">${t('modal.bram-cheers')}</div>
          <div class="pip-console-body" style="white-space:pre-line;">${escapeHtml(res.stdout.trim() || t('workshop.gearForged'))}</div>
        `;

        if (onSaveUpdated) {
          onSaveUpdated(workingSave);
        }
      } else {
        audio.playError();
        const shardMatch = String(res.errorMessage || '').match(
          /Not enough Byte Shards for (.+?)! You need (\d+) Shards, but you have (\d+)/i
        );
        const budgetErr =
          res.budgetError ||
          (shardMatch
            ? {
                item: shardMatch[1],
                need: Number(shardMatch[2]),
                have: Number(shardMatch[3]),
              }
            : null);
        if (budgetErr) {
          const itemName = budgetErr.item;
          const neededCost = budgetErr.need;
          const leftAtFailure = budgetErr.have;
          const spentEarlier = Math.max(0, startShards - leftAtFailure);
          const missing = Math.max(1, neededCost - leftAtFailure);
          const lineTag = res.errorLine
          ? t('workshop.onLine', { line: Number(res.errorLine) })
          : '';
          if (res.errorLine) {
            const errLn = Number(res.errorLine);
            wsGutter.setMarks(
              new Map([[errLn, { kind: 'hl-error', icon: '⚠️', badge: t('workshop.overBudgetBadge', { need: missing }) }]])
            );
            wsGutter.scrollToLine(errLn);
          }
          outputEl.className = 'pip-console error ws-insufficient-alert';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('workshop.overBudgetHeader', { line: lineTag })}</div>
            <div class="pip-console-body">
              ${
                spentEarlier > 0
                  ? t('workshop.budget.afterEarlier', {
                      start: startShards,
                      spent: spentEarlier,
                      left: leftAtFailure,
                      item: escapeHtml(itemName),
                      where: lineTag,
                      cost: neededCost,
                      missing,
                      del: res.errorLine
                        ? t('workshop.budget.deleteLine', { line: Number(res.errorLine) })
                        : t('workshop.budget.deleteAnyLine'),
                    })
                  : t('workshop.budget.tooExpensive', {
                      start: startShards,
                      item: escapeHtml(itemName),
                      where: lineTag,
                      cost: neededCost,
                      missing,
                    })
              }
            </div>
          `;
        } else {
          if (res.errorLine) {
            const errLn = Number(res.errorLine);
            wsGutter.setMarks(
              new Map([[errLn, { kind: 'hl-error', icon: '⚠️', badge: 'check this line' }]])
            );
            wsGutter.scrollToLine(errLn);
          }
          outputEl.className = 'pip-console error';
          outputEl.innerHTML = `
            <div class="pip-console-header">${t('modal.pip-s-forge-clue')}</div>
            <div class="pip-console-body">${renderSafeMarkdown(res.pipMessage)}</div>
          `;
        }
      }
    };

    runBtn.addEventListener('click', runForge);
    attachCodeEditorKeys(codeEl, runForge);
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
  }

  // ==================== DRAGON RESCUE MODAL ====================
  openDragonRescueModal({
    realm,
    spriteKey,
    eraKey,
    alreadyRescued,
    bitsText = null,
    isFinalRealm = false,
    onConfirm,
    onClose,
  }) {
    audio.playDragonRescue();
    if (!alreadyRescued) {
      music.setTheme('dragonFreed', { debounce: false });
    }
    if (onClose) {
      this.addCloseCleanup(onClose);
    }
    const dragon = realm.dragon;
    const confirmLabel = alreadyRescued
      ? t('rescue.btn.continue')
      : isFinalRealm
        ? t('rescue.btn.victoryPortal')
        : bitsText
          ? t('rescue.btn.claim', { bits: bitsText })
          : t('rescue.btn.celebrate');
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>🐉 ${escapeHtml(dragon.name)} Rescued!</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">${escapeHtml(dragon.title)}</span>
            <span class="pill pill-blue">Element: ${escapeHtml(dragon.element)}</span>
            ${bitsText ? `<span class="pill pill-green">✨ ${escapeHtml(bitsText)}</span>` : ''}
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>

      <div class="dragon-rescue-banner">
        <canvas id="dragon-rescue-canvas" width="72" height="72" class="pixel-canvas dragon-rescue-canvas"></canvas>
        <p class="dialogue-text">"${escapeHtml(dragon.rescueDialogue)}"</p>
      </div>

      <div class="upgrade-callout">
        ✨ ${escapeHtml(realm.miniVisualUpgrade)}
      </div>

      <p class="muted-text">${escapeHtml(realm.storyOutro)}</p>

      <div class="modal-footer">
        <button type="button" id="btn-dragon-continue" class="btn btn-primary btn-lg">
          ${escapeHtml(confirmLabel)}
        </button>
      </div>
      `,
      'modal-compact'
    );

    const canvas = this.content.querySelector('#dragon-rescue-canvas');
    if (canvas) {
      const isSmooth3D = eraKey === '64bit' || eraKey === '128bit';
      if (isSmooth3D) {
        canvas.width = 128;
        canvas.height = 128;
        canvas.classList.remove('pixel-canvas');
      }
      let tick = 0;
      const drawDragon = () => {
        const ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.imageSmoothingEnabled = isSmooth3D;
        this.sprites.drawPortraitBackdrop(ctx, canvas.width, canvas.height, eraKey, 'dragon');
        const scale = isSmooth3D ? 2 : 1;
        const pad = isSmooth3D ? 10 * scale : 10;
        const bob = Math.round(Math.sin(tick * 0.45) * 3 * scale);
        this.sprites.drawNpc(ctx, spriteKey, eraKey, pad, pad + bob, canvas.width - pad * 2, canvas.height - pad * 2);
        tick += 1;
      };
      drawDragon();
      const iv = setInterval(drawDragon, 140);
      this.addCleanup(() => clearInterval(iv));
    }

    const done = () => {
      this.close();
      if (onConfirm) onConfirm();
    };
    const continueBtn = this.content.querySelector('#btn-dragon-continue');
    continueBtn?.addEventListener('click', done);
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', done);
    });

    // Focus the claim button so Enter opens the portal without a click.
    continueBtn?.focus();
  }

  // ==================== 64-BIT VICTORY / HALL OF FAME MODAL ====================
  openVictoryHallOfFameModal({
    save,
    stats,
    cutscenes = [],
    eras = [],
    onReplayCutscene,
    onOpenWorkshop,
    onTravelRealm,
  }) {
    audio.playDragonRescue();
    const heroName = save?.heroName || 'Code-Tamer';
    const shards = Number(save?.byteShards) || 0;
    const dirs = ['down', 'right', 'up', 'left'];
    let dirIdx = 0;
    let frame = 0;

    const cutsceneOpts = cutscenes
      .map((cs) => `<option value="${escapeHtml(cs.id)}">${escapeHtml(cs.label)}</option>`)
      .join('');
    const realmGroups = eras
      .map((era) => {
        const opts = (era.realms || [])
          .map(
            (r) =>
              `<option value="${escapeHtml(r.id)}" ${r.id === save?.realmId ? 'selected' : ''}>R${Number(r.number) || 0}: ${escapeHtml(r.name)}</option>`
          )
          .join('');
        return `<optgroup label="${escapeHtml(era.name)}">${opts}</optgroup>`;
      })
      .join('');

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.grand-code-tamer-hall')}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">${t('modal.64-bit-crown-champion')}</span>
            <span class="pill pill-green">🧙 ${escapeHtml(heroName)}</span>
            <span class="pill pill-blue">${t('workshop.pill.shards', { shards })}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close aria-label="Close">✕</button>
      </div>

      <div class="hof-hero-row">
        <div class="preview-stage" style="padding:8px; min-width:210px;">
          <canvas id="hof-preview-canvas" width="320" height="208" style="width:200px; height:130px;"></canvas>
          <div class="preview-controls">
            <button id="hof-turn-btn" type="button" class="btn btn-sm btn-ghost">${t('modal.turn-hero-2')}</button>
          </div>
        </div>
        <div style="flex:1; min-width:220px; display:flex; flex-direction:column; gap:8px;">
          <h3 style="margin:0; color:var(--accent-gold);">🎉 Congratulations, ${escapeHtml(heroName)}!</h3>
          <p class="dialogue-text" style="margin:0;">${t('modal.you-journeyed-from-flat')}</p>
          <p class="muted-text" style="margin:0;">${t('modal.keep-exploring-any-realm')}</p>
        </div>
      </div>

      <div class="hof-stats-grid">
        <div class="hof-stat-card">
          <div class="hof-stat-value">🐉 ${stats.rescuedDragonsCount}/${stats.totalDragons}</div>
          <div class="hof-stat-label">${t('modal.dragons-rescued')}</div>
        </div>
        <div class="hof-stat-card">
          <div class="hof-stat-value">✨ ${stats.restoredBitsCount}/64</div>
          <div class="hof-stat-label">${t('modal.bits-restored')}</div>
        </div>
        <div class="hof-stat-card">
          <div class="hof-stat-value">★ ${stats.solvedCoreTrials}/${stats.totalCoreTrials}</div>
          <div class="hof-stat-label">${t('modal.core-trials-solved')}</div>
        </div>
        <div class="hof-stat-card">
          <div class="hof-stat-value">✦ ${stats.totalSecrets}</div>
          <div class="hof-stat-label">${t('hof.secretsLabel', { bonus: stats.solvedBonusCount, eggs: stats.foundEggsCount })}</div>
        </div>
      </div>

      <div class="hof-controls-grid">
        <div class="hof-control-box">
          <strong style="font-size:13.5px;">${t('modal.replay-any-story-scene')}</strong>
          <select id="hof-cutscene-select" class="forge-text-input" aria-label="${t('hof.cutsceneAriaLabel')}">
            ${cutsceneOpts}
          </select>
          <button id="btn-hof-replay" type="button" class="btn btn-sky btn-sm">${t('modal.watch-story-scene')}</button>
        </div>

        <div class="hof-control-box">
          <strong style="font-size:13.5px;">${t('modal.explore-any-realm')}</strong>
          <select id="hof-realm-select" class="forge-text-input" aria-label="${t('hof.realmAriaLabel')}">
            ${realmGroups}
          </select>
          <button id="btn-hof-travel" type="button" class="btn btn-primary btn-sm">${t('modal.travel-to-selected-realm')}</button>
        </div>
      </div>

      <div class="modal-footer">
        <button id="btn-hof-workshop" type="button" class="btn btn-gold">${t('modal.visit-bram-s-workshop')}</button>
        <button type="button" class="btn btn-primary" data-close>${t('modal.keep-exploring')}</button>
      </div>
      `,
      'modal-wide'
    );

    const canvas = this.content.querySelector('#hof-preview-canvas');
    if (canvas && this.sprites) {
      const draw = () => {
        this.sprites.drawHeroAndPipPreview(canvas, save?.appearance || {}, '64bit', dirs[dirIdx], frame);
        frame += 1;
      };
      draw();
      const iv = setInterval(draw, 220);
      this.addCleanup(() => clearInterval(iv));
    }

    this.content.querySelector('#hof-turn-btn')?.addEventListener('click', () => {
      dirIdx = (dirIdx + 1) % dirs.length;
      audio.playClick();
    });

    this.content.querySelector('#btn-hof-replay')?.addEventListener('click', () => {
      const csId = this.content.querySelector('#hof-cutscene-select')?.value;
      if (!csId) return;
      audio.playClick();
      this.close();
      if (onReplayCutscene) onReplayCutscene(csId);
    });

    this.content.querySelector('#btn-hof-travel')?.addEventListener('click', () => {
      const realmId = this.content.querySelector('#hof-realm-select')?.value;
      if (!realmId) return;
      audio.playPortal();
      this.close();
      if (onTravelRealm) onTravelRealm(realmId);
    });

    this.content.querySelector('#btn-hof-workshop')?.addEventListener('click', () => {
      audio.playClick();
      this.close();
      if (onOpenWorkshop) onOpenWorkshop();
    });

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    // Focus the continue button so Enter moves on without a click.
    this.content.querySelector('.modal-footer [data-close]')?.focus();
  }

  // ==================== HERO CODE DISPLAY MODAL ====================
  openHeroCodeDisplayModal({ heroName, heroCode, parentLinkToken = '', title, subtitle, onPollLinked }) {
    audio.playSuccess();
    const linkUrl = parentLinkToken
      ? `${window.location.origin}/console?link=${encodeURIComponent(parentLinkToken)}`
      : '';
    let qrSvg = '';
    if (linkUrl) {
      try {
        qrSvg = renderQrSvg(linkUrl, {
          size: 168,
          quietZone: 4,
          label: t('qr.scanToLink', { hero: heroName || t('hero.genericName') }),
        });
      } catch {
        qrSvg = '';
      }
    }

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${escapeHtml(title || t('cloud.savedTitle'))}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">🧙 ${escapeHtml(heroName || 'Hero')}</span>
            <span class="pill pill-green">${t('modal.cloud-save-active')}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close aria-label="Close">✕</button>
      </div>

      <div class="hero-code-zones">
        <div class="hero-code-box">
          <div class="hero-code-zone-label">${t('modal.for-you-secret-hero')}</div>
          <div id="hero-code-value" class="hero-code-display"></div>
          <button id="btn-copy-hero-code" type="button" class="btn btn-gold">${t('modal.copy-hero-code')}</button>
          <p class="muted-text" style="margin:0; font-size:12.5px;">
            ${escapeHtml(
              subtitle ||
                t('heroCode.secretKeyNote')
            )}
          </p>
        </div>

        ${
          linkUrl
            ? `
            <div id="hero-code-parent-zone" class="parent-link-zone">
              <div class="hero-code-zone-label">👤 Back Up &amp; Track Progress</div>
              <h3>${t('link.scanHeading')}</h3>
              <p class="muted-text" style="margin:0; font-size:12.5px;">
                ${t('link.scanNote')}
              </p>
              ${qrSvg ? `<div class="qr-card">${qrSvg}</div>` : ''}
              <a href="${escapeHtml(linkUrl)}" class="parent-same-device-link">
                Already on your device? Link in Console →
              </a>
            </div>
            `
            : ''
        }
      </div>

      <p class="muted-text" style="margin-top:6px; font-size:12.5px;">
        ${t('heroCode.linkLaterNote', {
              question: `<strong>${t('modal.want-to-link-later')}</strong>`,
              link: `<strong>${t('modal.link-account')}</strong>`,
            })}
      </p>

      <div class="modal-footer">
        <button class="btn btn-primary" data-close>${t('modal.i-saved-my-code')}</button>
      </div>
      `,
      'modal-compact',
      { allowBackdropClose: false }
    );

    const codeEl = this.content.querySelector('#hero-code-value');
    if (codeEl) codeEl.textContent = String(heroCode || '');

    const copyBtn = this.content.querySelector('#btn-copy-hero-code');
    copyBtn?.addEventListener('click', async () => {
      audio.playClick();
      const text = String(heroCode || '');
      try {
        await navigator.clipboard.writeText(text);
        copyBtn.textContent = '✓ Copied!';
      } catch {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          copyBtn.textContent = '✓ Copied!';
        } catch {
          copyBtn.textContent = t('heroCode.selectAndCopy');
        }
        ta.remove();
      }
    });

    if (linkUrl && typeof onPollLinked === 'function') {
      const iv = setInterval(async () => {
        try {
          const linked = await onPollLinked();
          if (linked) {
            clearInterval(iv);
            audio.playSuccess();
            const zone = this.content.querySelector('#hero-code-parent-zone');
            if (zone) {
              zone.classList.add('linked');
              zone.innerHTML = `
                <div class="pill pill-green">${t('modal.linked-to-account')}</div>
                <h3>${t('link.connected', { hero: escapeHtml(heroName || t('hero.fallbackName')) })}</h3>
                <p class="muted-text" style="margin:0; font-size:12.5px;">${t('modal.you-can-now-track')}</p>
              `;
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }, 3000);
      this.addCleanup(() => clearInterval(iv));
    }

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    // Focus the continue button so Enter moves on without a click.
    this.content.querySelector('.modal-footer [data-close]')?.focus();
  }

  // ==================== LINK TO PARENT LATER MODAL ====================
  openLinkToParentModal({ heroName, parentLinkToken, expiresInSeconds = 900, onPollLinked }) {
    audio.playClick();
    const linkUrl = `${window.location.origin}/console?link=${encodeURIComponent(parentLinkToken || '')}`;
    let qrSvg = '';
    try {
      qrSvg = renderQrSvg(linkUrl, {
        size: 184,
        quietZone: 4,
        label: t('qr.scanToLink', { hero: heroName || t('hero.genericName') }),
      });
    } catch {
      qrSvg = '';
    }
    const mins = Math.max(1, Math.round((Number(expiresInSeconds) || 900) / 60));

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('link.modalTitle', { hero: escapeHtml(heroName || t('hero.genericName')) })}</h2>
          <div class="modal-badges">
            <span class="pill pill-blue">${tPlural('link.validFor', mins)}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close aria-label="Close">✕</button>
      </div>

      <div id="link-parent-zone" class="parent-link-zone">
        <h3>${t('modal.scan-with-a-phone')}</h3>
        <p class="muted-text" style="margin:0; font-size:13px;">${t('modal.scan-this-qr-code')}</p>
        ${qrSvg ? `<div class="qr-card">${qrSvg}</div>` : ''}
        <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center; margin-top:4px;">
          <button id="btn-copy-parent-link" type="button" class="btn btn-sm btn-gold">${t('modal.copy-link')}</button>
          <a href="${escapeHtml(linkUrl)}" class="btn btn-sm btn-ghost">${t('modal.open-on-this-device')}</a>
        </div>
      </div>

      <div class="modal-footer">
        <button class="btn btn-primary" data-close>${t('modal.done')}</button>
      </div>
      `,
      'modal-compact'
    );

    const copyBtn = this.content.querySelector('#btn-copy-parent-link');
    copyBtn?.addEventListener('click', async () => {
      audio.playClick();
      try {
        await navigator.clipboard.writeText(linkUrl);
        copyBtn.textContent = t('link.copied');
      } catch {
        const ta = document.createElement('textarea');
        ta.value = linkUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        try {
          document.execCommand('copy');
          copyBtn.textContent = t('link.copied');
        } catch {
          copyBtn.textContent = t('link.copyFailed');
        }
        ta.remove();
      }
    });

    if (typeof onPollLinked === 'function') {
      const iv = setInterval(async () => {
        try {
          const linked = await onPollLinked();
          if (linked) {
            clearInterval(iv);
            audio.playSuccess();
            const zone = this.content.querySelector('#link-parent-zone');
            if (zone) {
              zone.classList.add('linked');
              zone.innerHTML = `
                <div class="pill pill-green" style="font-size:13px;">${t('modal.linked-to-account-2')}</div>
                <h3>${t('link.nowConnected', { hero: escapeHtml(heroName || t('hero.fallbackName')) })}</h3>
                <p class="muted-text" style="margin:0; font-size:13px;">${t('modal.you-can-now-track-2')}</p>
              `;
            }
          }
        } catch {
          // ignore transient poll errors
        }
      }, 3000);
      this.addCleanup(() => clearInterval(iv));
    }

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    // Focus the continue button so Enter moves on without a click.
    this.content.querySelector('.modal-footer [data-close]')?.focus();
  }

  // ==================== ENTER HERO CODE MODAL ====================
  openEnterHeroCodeModal({ onRedeem }) {
    audio.playClick();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.enter-hero-code')}</h2>
          <div class="modal-badges">
            <span class="pill pill-blue">${t('modal.load-your-hero')}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>

      <p class="dialogue-text">${t('modal.type-your-secret-hero')}</p>

      <div style="display:flex; flex-direction:column; gap:10px;">
        <input
          id="input-hero-code"
          type="text"
          class="hero-code-input"
          placeholder="EMBER-DRAGON-482103"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          maxlength="40"
        />
        <div class="hero-code-hint">${t('modal.dashes-optional-spaces-or')}</div>
        <div id="hero-code-error" class="forge-error hidden"></div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close>${t('modal.cancel')}</button>
        <button id="btn-submit-hero-code" type="button" class="btn btn-primary">${t('modal.load-hero')}</button>
      </div>
      `,
      'modal-compact'
    );

    const inputEl = this.content.querySelector('#input-hero-code');
    const errEl = this.content.querySelector('#hero-code-error');
    const submitBtn = this.content.querySelector('#btn-submit-hero-code');

    const submit = async () => {
      const code = String(inputEl?.value || '').trim().toUpperCase();
      if (!code) {
        if (errEl) {
          errEl.textContent = t('heroCode.enterFirst');
          errEl.classList.remove('hidden');
        }
        audio.playError();
        return;
      }
      if (errEl) errEl.classList.add('hidden');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = t('play.btn.loading');
      }
      try {
        await onRedeem(code);
        this.close();
      } catch (err) {
        audio.playError();
        if (errEl) {
          errEl.textContent = err?.detail || err?.message || t('heroCode.redeemFailed');
          errEl.classList.remove('hidden');
        }
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = t('heroCode.btn.load');
        }
      }
    };

    submitBtn?.addEventListener('click', submit);
    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
    setTimeout(() => inputEl?.focus(), 30);
  }

  // ==================== HERO SESSION EXPIRED MODAL ====================
  openHeroSessionExpiredModal({ heroName, onEnterHeroCode }) {
    audio.playError();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.hero-code-changed')}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">${t('modal.local-backup-saved')}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>

      <p class="dialogue-text">
        ${t('heroCode.sessionUpdated', { hero: escapeHtml(heroName || t('hero.yourHeroFallback')) })}
      </p>
      <p class="muted-text">${t('modal.don-t-worry-pip')}</p>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close>${t('modal.keep-playing-locally')}</button>
        <button id="btn-expired-enter-code" type="button" class="btn btn-sky">${t('modal.enter-hero-code-2')}</button>
      </div>
      `,
      'modal-compact'
    );

    this.content.querySelector('#btn-expired-enter-code')?.addEventListener('click', () => {
      this.close();
      if (onEnterHeroCode) onEnterHeroCode();
    });
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    // Focus the continue button so Enter moves on without a click.
    this.content.querySelector('.modal-footer [data-close]')?.focus();
  }

  // ==================== PAUSE / GAME MENU MODAL ====================
  openGameMenuModal({
    save,
    realm,
    eraLabel,
    isGuestCloudflare = false,
    musicEnabled = true,
    muted = false,
    onOpenWorkshop,
    onSaveNow,
    onReturnToTitle,
    onToggleMusic,
    onToggleMute,
    onGetHeroCode,
    language = null,
    onChangeLanguage = null,
  }) {
    const heroName = save?.heroName || t('hero.defaultName');
    const realmName = realm?.name || save?.realmId || t('realm.fallbackName');
    const shards = Number(save?.byteShards) || 0;
    const dragons = Array.isArray(save?.rescuedDragons) ? save.rescuedDragons.length : 0;

    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.game-menu')}</h2>
          <div class="modal-badges">
            <span class="pill pill-blue">${escapeHtml(eraLabel || t('era.fallbackLabel'))}</span>
            <span class="pill pill-muted">${escapeHtml(realmName)}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close aria-label="${t('menu.closeAriaLabel')}">✕</button>
      </div>

      <div class="game-menu-summary">
        <div class="game-menu-hero-name">${escapeHtml(heroName)}</div>
        <div class="game-menu-stats">
          <span>${t('menu.stats.shards', { shards })}</span>
          <span>·</span>
          <span>${t('menu.stats.dragons', { dragons })}</span>
        </div>
      </div>

      <div class="game-menu-actions">
        <button id="btn-menu-resume" type="button" class="btn btn-primary btn-lg" data-close>${t('modal.resume-adventure')}</button>
        <button id="btn-menu-workshop" type="button" class="btn btn-gold">${t('modal.open-bram-s-workshop')}</button>
        ${
          isGuestCloudflare
            ? `<button id="btn-menu-hero-code" type="button" class="btn btn-sky">${t('menu.btn.saveToCloud')}</button>`
            : ''
        }
        <button id="btn-menu-save" type="button" class="btn btn-ghost">${t('modal.save-progress-now')}</button>
        <button id="btn-menu-title" type="button" class="btn btn-ghost game-menu-title-btn">${t('modal.save-return-to-main')}</button>
      </div>

      <div class="game-menu-settings">
        <button id="btn-menu-music" type="button" class="btn btn-sm btn-ghost">
          ${musicEnabled ? t('audio.musicOn') : t('audio.musicOff')}
        </button>
        <button id="btn-menu-mute" type="button" class="btn btn-sm btn-ghost">
          ${muted ? t('audio.sfxOff') : t('audio.sfxOn')}
        </button>
        ${
          language && onChangeLanguage
            ? renderLanguageSelectHtml({
                id: 'menu-language',
                current: language.current,
                supported: language.supported,
                labels: language.labels,
                label: t('language.label'),
              })
            : ''
        }
      </div>
      `,
      'modal-compact'
    );

    this.content.querySelector('#btn-menu-workshop')?.addEventListener('click', () => {
      audio.playClick();
      this.close();
      if (onOpenWorkshop) onOpenWorkshop();
    });

    this.content.querySelector('#btn-menu-hero-code')?.addEventListener('click', () => {
      audio.playClick();
      this.close();
      if (onGetHeroCode) onGetHeroCode();
    });

    this.content.querySelector('#btn-menu-save')?.addEventListener('click', async () => {
      audio.playClick();
      const btn = this.content.querySelector('#btn-menu-save');
      if (btn) {
        btn.disabled = true;
        btn.textContent = '💾 Saving...';
      }
      try {
        if (onSaveNow) await onSaveNow();
      } finally {
        if (btn && btn.isConnected) {
          btn.disabled = false;
          btn.textContent = t('menu.progressSaved');
        }
      }
    });

    this.content.querySelector('#btn-menu-title')?.addEventListener('click', async () => {
      audio.playClick();
      const btn = this.content.querySelector('#btn-menu-title');
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Saving...';
      }
      this.close();
      if (onReturnToTitle) await onReturnToTitle();
    });

    this.content.querySelector('#btn-menu-music')?.addEventListener('click', () => {
      const nextOn = onToggleMusic ? onToggleMusic() : music.isEnabled();
      const btn = this.content.querySelector('#btn-menu-music');
      if (btn) btn.textContent = nextOn ? t('audio.musicOn') : t('audio.musicOff');
    });

    this.content.querySelector('#btn-menu-mute')?.addEventListener('click', () => {
      const nextMuted = onToggleMute ? onToggleMute() : audio.isMuted();
      const btn = this.content.querySelector('#btn-menu-mute');
      if (btn) btn.textContent = nextMuted ? t('audio.sfxOff') : t('audio.sfxOn');
    });

    const languageSelect = this.content.querySelector('#menu-language');
    languageSelect?.addEventListener('change', async () => {
      audio.playClick();
      languageSelect.disabled = true;
      const ok = await onChangeLanguage(languageSelect.value);
      // On success the page is already reloading. Otherwise put the old
      // choice back so the menu does not claim a language that is not active.
      if (!ok) {
        languageSelect.value = language.current;
        languageSelect.disabled = false;
      }
    });

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.playClick();
        this.close();
      });
    });

    this.content.querySelector('#btn-menu-resume')?.focus();
  }

  // ==================== STYLED CONFIRMATION MODAL ====================
  confirmDialog({
    title = t('confirm.defaultTitle'),
    badge = '',
    message = '',
    subtext = '',
    confirmLabel = 'Continue',
    confirmClass = 'btn-primary',
    cancelLabel = 'Cancel',
  } = {}) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (val) => {
        if (settled) return;
        settled = true;
        resolve(Boolean(val));
      };

      this.open(
        `
        <div class="modal-header">
          <div>
            <h2>${escapeHtml(title)}</h2>
            ${badge ? `<div class="modal-badges"><span class="pill pill-gold">${escapeHtml(badge)}</span></div>` : ''}
          </div>
          <button type="button" class="btn btn-sm btn-ghost" data-cancel aria-label="Close">✕</button>
        </div>
        ${message ? `<p class="dialogue-text">${escapeHtml(message)}</p>` : ''}
        ${subtext ? `<p class="muted-text" style="margin-top:0;">${escapeHtml(subtext)}</p>` : ''}
        <div class="modal-footer">
          <button type="button" class="btn btn-ghost" data-cancel>${escapeHtml(cancelLabel)}</button>
          <button id="btn-confirm-ok" type="button" class="btn ${escapeHtml(confirmClass)}">${escapeHtml(confirmLabel)}</button>
        </div>
        `,
        'modal-compact'
      );

      this.addCleanup(() => finish(false));

      this.content.querySelector('#btn-confirm-ok')?.addEventListener('click', () => {
        audio.playClick();
        finish(true);
        this.close();
      });
      this.content.querySelectorAll('[data-cancel]').forEach((btn) => {
        btn.addEventListener('click', () => {
          audio.playClick();
          finish(false);
          this.close();
        });
      });
    });
  }

  // ==================== SCAN-TO-PLAY CONFIRMATION MODAL ====================
  openPlayLinkConfirmModal({ heroName, currentHeroName = '', onConfirm }) {
    audio.playClick();
    const isSwitching = Boolean(currentHeroName && currentHeroName !== heroName);
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${isSwitching ? t('play.switchTitle') : t('play.readyTitle')}</h2>
          <div class="modal-badges">
            <span class="pill pill-gold">🧙 ${escapeHtml(heroName || 'Hero')}</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close aria-label="Close">✕</button>
      </div>

      <p class="dialogue-text">
        ${
          isSwitching
            ? t('play.switchFromTo', {
              from: escapeHtml(currentHeroName),
              to: escapeHtml(heroName || t('hero.genericName')),
            })
          : t('play.readyToPlayAs', { hero: escapeHtml(heroName || t('hero.genericName')) })
        }
      </p>
      <p class="muted-text" style="margin-top:0;">
        ${
          isSwitching
            ? t('play.currentHeroSafe', { hero: escapeHtml(currentHeroName) })
            : t('play.autoSaveNote')
        }
      </p>
      <div id="play-link-error" class="forge-error hidden"></div>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close>${t('modal.cancel-2')}</button>
        <button id="btn-confirm-play-link" type="button" class="btn btn-primary">
          ${isSwitching ? t('play.btn.switch') : t('play.btn.now')}
        </button>
      </div>
      `,
      'modal-compact'
    );

    const confirmBtn = this.content.querySelector('#btn-confirm-play-link');
    const errEl = this.content.querySelector('#play-link-error');
    confirmBtn?.addEventListener('click', async () => {
      audio.playClick();
      if (errEl) errEl.classList.add('hidden');
      confirmBtn.disabled = true;
      confirmBtn.textContent = t('play.btn.loading');
      try {
        if (onConfirm) await onConfirm();
        this.close();
      } catch (err) {
        audio.playError();
        if (errEl) {
          errEl.textContent = err?.detail || err?.message || t('play.loadFailed');
          errEl.classList.remove('hidden');
        }
        confirmBtn.disabled = false;
        confirmBtn.textContent = isSwitching ? t('play.btn.switch') : t('play.btn.now');
      }
    });

    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
  }

  // ==================== SCAN-TO-PLAY EXPIRED / INVALID MODAL ====================
  openPlayLinkInvalidModal({ message, onEnterHeroCode }) {
    audio.playError();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.play-link-expired')}</h2>
          <div class="modal-badges">
            <span class="pill pill-rose">${t('modal.link-unavailable')}</span>
          </div>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" data-close aria-label="Close">✕</button>
      </div>

      <p class="dialogue-text">
        ${escapeHtml(message || t('play.linkExpired'))}
      </p>
      <p class="muted-text" style="margin-top:0;">${t('modal.generate-a-fresh-qr')}</p>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close>${t('modal.close-2')}</button>
        <button id="btn-invalid-enter-code" type="button" class="btn btn-sky">${t('modal.enter-hero-code-instead')}</button>
      </div>
      `,
      'modal-compact'
    );

    this.content.querySelector('#btn-invalid-enter-code')?.addEventListener('click', () => {
      this.close();
      if (onEnterHeroCode) onEnterHeroCode();
    });
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });

    // Focus the continue button so Enter moves on without a click.
    this.content.querySelector('.modal-footer [data-close]')?.focus();
  }

  // ==================== RENAME HERO MODAL ====================
  openRenameHeroModal({ currentName, onRename }) {
    audio.playClick();
    const initialName = String(currentName || '').trim();
    this.open(
      `
      <div class="modal-header">
        <div>
          <h2>${t('modal.rename-hero')}</h2>
          <div class="modal-badges">
            <span class="pill pill-blue">${t('modal.2-24-characters')}</span>
          </div>
        </div>
        <button class="btn btn-sm btn-ghost" data-close>✕</button>
      </div>

      <p class="dialogue-text">
        ${t('rename.chooseFor', {
            hero: escapeHtml(initialName || t('hero.yourHeroFallback')),
          })}
      </p>

      <div style="display:flex; flex-direction:column; gap:10px;">
        <input
          id="input-rename-hero"
          type="text"
          class="forge-text-input"
          value="${escapeHtml(initialName)}"
          placeholder="${t('rename.placeholder')}"
          autocomplete="off"
          minlength="2"
          maxlength="24"
        />
        <div id="rename-hero-error" class="forge-error hidden"></div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-ghost" data-close>${t('modal.cancel-3')}</button>
        <button id="btn-submit-rename-hero" type="button" class="btn btn-primary">${t('modal.save-name')}</button>
      </div>
      `,
      'modal-compact'
    );

    const inputEl = this.content.querySelector('#input-rename-hero');
    const errEl = this.content.querySelector('#rename-hero-error');
    const submitBtn = this.content.querySelector('#btn-submit-rename-hero');

    const submit = async () => {
      const nextName = String(inputEl?.value || '').trim();
      const charCount = Array.from(nextName).length;
      if (charCount < 2 || charCount > 24) {
        if (errEl) {
          errEl.textContent = t('rename.lengthError');
          errEl.classList.remove('hidden');
        }
        audio.playError();
        return;
      }
      if (nextName === initialName) {
        this.close();
        return;
      }
      if (errEl) errEl.classList.add('hidden');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Saving...';
      }
      try {
        await onRename(nextName);
        this.close();
      } catch (err) {
        audio.playError();
        if (errEl) {
          errEl.textContent = err?.detail || err?.message || t('rename.failed');
          errEl.classList.remove('hidden');
        }
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = t('rename.btn.save');
        }
      }
    };

    submitBtn?.addEventListener('click', submit);
    inputEl?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    this.content.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => this.close());
    });
    setTimeout(() => {
      inputEl?.focus();
      inputEl?.select();
    }, 30);
  }
}
