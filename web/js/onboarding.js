// Player onboarding Python familiarity presets & lesson calibration

import { t } from './i18n.js?v=20261201a';

export const DEFAULT_FAMILIARITY_ID = 'new';

/**
 * The three onboarding presets.
 *
 * The text fields hold catalog KEYS, not strings: this is a module-level
 * const, so a t() call here would run before init() settles the locale and
 * freeze English. `getFamiliarityLevels()` and `getFamiliarityOption()` return
 * copies with the text resolved.
 */
export const PYTHON_FAMILIARITY_LEVELS = [
  {
    id: 'new',
    badge: '🌱',
    labelKey: 'onboarding.new.label',
    descriptionKey: 'onboarding.new.description',
    calibrationSummaryKey: 'onboarding.new.summary',
    preferences: {
      difficulty: 'explorer',
      maxPipHints: 3,
    },
  },
  {
    id: 'some',
    badge: '⚡',
    labelKey: 'onboarding.some.label',
    descriptionKey: 'onboarding.some.description',
    calibrationSummaryKey: 'onboarding.some.summary',
    preferences: {
      difficulty: 'standard',
      maxPipHints: 3,
    },
  },
  {
    id: 'comfortable',
    badge: '🐉',
    labelKey: 'onboarding.comfortable.label',
    descriptionKey: 'onboarding.comfortable.description',
    calibrationSummaryKey: 'onboarding.comfortable.summary',
    preferences: {
      difficulty: 'challenge',
      showRawTracebacks: true,
      maxPipHints: 1,
    },
  },
];

/** A preset with its text resolved for the active locale. */
function resolveFamiliarityLevel(level) {
  return {
    ...level,
    label: t(level.labelKey),
    description: t(level.descriptionKey),
    calibrationSummary: t(level.calibrationSummaryKey),
  };
}

/** Every preset, text resolved. Used to build the Hero Forge picker. */
export function getFamiliarityLevels() {
  return PYTHON_FAMILIARITY_LEVELS.map(resolveFamiliarityLevel);
}

export function getFamiliarityOption(id) {
  return resolveFamiliarityLevel(
    PYTHON_FAMILIARITY_LEVELS.find((item) => item.id === id) ||
      PYTHON_FAMILIARITY_LEVELS.find((item) => item.id === DEFAULT_FAMILIARITY_ID) ||
      PYTHON_FAMILIARITY_LEVELS[0]
  );
}

export function buildPreferencesForFamiliarity(id) {
  const opt = getFamiliarityOption(id);
  const out = {
    difficulty: opt.preferences.difficulty,
    maxPipHints: opt.preferences.maxPipHints,
  };
  if (typeof opt.preferences.showRawTracebacks === 'boolean') {
    out.showRawTracebacks = opt.preferences.showRawTracebacks;
  }
  return out;
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderSafeMarkdown(str) {
  const escaped = escapeHtml(str);
  const codeSpans = [];
  const withPlaceholders = escaped.replace(/`([^`\n]+)`/g, (_match, code) => {
    const token = `\u0000CODE${codeSpans.length}\u0000`;
    codeSpans.push(`<code class="inline-md-code">${code}</code>`);
    return token;
  });
  const withBold = withPlaceholders.replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, '<strong>$1</strong>');
  return withBold
    .replace(/\u0000CODE(\d+)\u0000/g, (_match, idx) => codeSpans[Number(idx)] || '')
    .replace(/\n/g, '<br>');
}

export function buildChallengeObjectiveHtml(trial) {
  if (trial?.challengeObjective) {
    return renderSafeMarkdown(trial.challengeObjective);
  }
  const raw = String(trial?.objective || '');
  if (!raw) return '';
  const sol = String(trial?.referenceSolution || '').trim();
  if (sol && sol.length >= 6 && !sol.includes('\n')) {
    const exactSpan = `\`${sol}\``;
    if (raw.includes(exactSpan)) {
      const redacted = raw.split(exactSpan).join(t('hint.redactedCode'));
      return renderSafeMarkdown(redacted);
    }
  }
  return renderSafeMarkdown(raw);
}

const BONUS_KIT_TUNIC_SLOT_MATCHERS = [
  [/\b(crown|tiara)\b/i, 'hat', 'hat_crown_64'],
  [/\b(helm|helmet)\b/i, 'hat', 'hat_dragon_helm'],
  [/\b(goggles|visor)\b/i, 'hat', 'hat_prism_visor'],
  [/\b(cap|hat)\b/i, 'hat', 'hat_explorer'],
  [/\bscarf\b/i, 'pipScarf', 'pip_scarf_sky'],
  [/\b(cloak|cape|mantle)\b/i, 'cloak', 'cloak_starlight'],
  [/\b(shield|buckler|aegis)\b/i, 'shield', 'shield_prism'],
  [/\b(boots|greaves)\b/i, 'boots', 'boots_swift'],
];

export function resolveBonusKitEquip(kit) {
  if (!kit || typeof kit !== 'object') return null;
  const layer = String(kit.equipLayer || '').trim();
  const key = String(kit.equipKey || '').trim();
  const name = String(kit.name || '').trim();
  const cleanLabel = name.replace(/\s*\(\+\d+\s*Hints?\)\s*/gi, '').trim() || 'Bonus Relic';

  if (layer && layer !== 'tunic' && key) {
    return { slot: layer, value: key, relicLabel: null };
  }
  if (layer === 'tunic') {
    if (/\b(tunic|shirt|robe|vest|jerkin)\b/i.test(name) && key) {
      return { slot: 'tunic', value: key, relicLabel: null };
    }
    for (const [re, slot, value] of BONUS_KIT_TUNIC_SLOT_MATCHERS) {
      if (re.test(name)) {
        return { slot, value, relicLabel: cleanLabel };
      }
    }
    return { slot: 'aura', value: 'aura_crown_64', relicLabel: cleanLabel };
  }
  return null;
}

export function resolveDifficulty(gameConfig, realm, trial, save = null) {
  const base = {
    mode: 'standard',
    showRawTracebacks: false,
    maxHintsAllowed: 3,
  };
  const cfgPrefs =
    gameConfig?.heroPreferences && typeof gameConfig.heroPreferences === 'object'
      ? gameConfig.heroPreferences
      : {};
  const savePrefs =
    save?.preferences && typeof save.preferences === 'object' ? save.preferences : {};
  const prefs = { ...cfgPrefs, ...savePrefs };
  const isGuestSave = Boolean(
    save?.isGuest || String(save?.id || '').startsWith('guest-')
  );

  // Strip worker-merged false traceback default when neither Parent Console nor non-guest
  // preferences explicitly disabled tracebacks, so Realm 7+ difficultyOverride activates!
  const globalOv = { ...(gameConfig?.globalDifficultyOverride || {}) };
  if (globalOv.showRawTracebacks === false && typeof prefs.showRawTracebacks !== 'boolean') {
    delete globalOv.showRawTracebacks;
  }

  const merged = {
    ...base,
    ...globalOv,
    ...(realm?.difficultyOverride || {}),
    ...(trial?.difficultyOverride || {}),
  };
  if (prefs.difficulty === 'explorer' || prefs.difficulty === 'standard' || prefs.difficulty === 'challenge') {
    merged.mode = prefs.difficulty;
  }
  if (prefs.showRawTracebacks === true) {
    merged.showRawTracebacks = true;
  } else if (
    prefs.showRawTracebacks === false &&
    (!isGuestSave || typeof cfgPrefs.showRawTracebacks === 'boolean')
  ) {
    merged.showRawTracebacks = false;
  }
  if (
    prefs.maxPipHints !== null &&
    prefs.maxPipHints !== undefined &&
    Number.isFinite(Number(prefs.maxPipHints))
  ) {
    merged.maxHintsAllowed = Math.max(0, Math.min(3, Number(prefs.maxPipHints)));
  }
  return merged;
}
