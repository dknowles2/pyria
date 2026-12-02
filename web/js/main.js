// Pyria: Return of the Bits — Main Application Controller

import {
  fetchMe,
  fetchConfig,
  localizeConfig,
  fetchEra,
  fetchMap,
  fetchSpriteManifest,
  fetchTilesetManifest,
  listSaves,
  createSave,
  getSave,
  updateSave,
  logAttempt,
  logGuestTrialAttempt,
  logUsageEvent,
  postJsErrorReport,
  createDefaultSaveState,
  isGuestMode,
  listGuestSaves,
  createGuestSave,
  getGuestSave,
  updateGuestSave,
  deleteGuestSave,
  createHeroCode,
  createHeroLinkToken,
  redeemHeroCode,
  previewHeroPlayToken,
  redeemHeroPlayToken,
  logoutSession,
  saveHeroLocale,
} from './api.js?v=20261201d';
import { audio } from './audio.js?v=20261201c';
import { music, resolveRegionTheme } from './music.js?v=20261201c';
import { pyRunner } from './pyRunner.js?v=20261203b';
import { attachAutocomplete, buildCharCreateSuggestions } from './autocomplete.js?v=20261203b';
import { SpriteManager } from './sprites.js?v=20261203b';
import {
  installGlobalErrorHandlers,
  reportGameError,
  setErrorNotifier,
  setErrorReporter,
} from './errorGuard.js?v=20261130b';
import { WorldEngine } from './world.js?v=20261203b';
import {
  HERO_FORGE_QUICK_KEYS,
  ModalManager,
  attachCodeEditorKeys,
  attachCodeGutter,
  resolveBonusKitEquip,
  wireQuickKeysBar,
} from './modals.js?v=20261203b';
import {
  getStoryCutscenes,
  isCutsceneActive,
  isDragonFreedomActive,
  playCutscene,
  playDragonFreedom,
} from './cutscene.js?v=20261203b';
import { AppRouter } from './router.js?v=20261127l';
import {
  DEFAULT_FAMILIARITY_ID,
  getFamiliarityLevels,
  buildPreferencesForFamiliarity,
  getFamiliarityOption,
} from './onboarding.js?v=20261203b';
import {
  describeSkillRuneNeed,
  getCoreTrials,
  getSkillRuneStatus,
  isBossLockedBySkillRunes,
  isSkillRuneUnlocked,
} from './skillRunes.js?v=20261203b';
import { isBackwardPortal, resolvePortalArrivalSpawn } from './portalSpawn.js?v=20261130c';
import {
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  applyDomTranslations,
  getLocale,
  initI18n,
  normalizeLocale,
  readBrowserLocaleSources,
  resolveLocale,
  storeLocale,
  t,
  tPlural,
} from './i18n.js?v=20261201c';
import { chooseLocale, renderLanguageSelectHtml } from './languagePicker.js?v=20261201a';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ADMIN_OWNER_STORAGE_KEY = 'pyria_admin_owner_filter';

const state = {
  me: {
    mode: 'local',
    auth: {
      role: 'guest',
      heroSaveId: null,
      heroName: null,
      parentEmail: null,
      isAdmin: false,
      googleOAuthEnabled: false,
    },
    authenticated: false,
    email: null,
    isAdmin: false,
    accounts: [],
  },
  adminOwnerFilter: sessionStorage.getItem(ADMIN_OWNER_STORAGE_KEY) || 'all',
  gameConfig: null,
  catalog: null,
  era: null,
  previewEras: new Map(),
  sprites: null,
  world: null,
  modals: null,
  router: null,
  pendingSaveForRoute: null,
  mapsCache: new Map(),
  activeSave: null,
  activeRealm: null,
  activeMap: null,
  // Character creation preview state
  ccAppearance: {
    name: 'Rowan',
    skin: 'warm_tan',
    hair: 'spiky',
    tunic: 'emerald',
  },
  ccDirIndex: 0,
  ccFamiliarity: DEFAULT_FAMILIARITY_ID,
  ccAdvancedMode: false,
  ccAnimTimer: null,
  titleAnimTimer: null,
};

const SKIN_SWATCHES = {
  ivory: '#fde6d2',
  peach: '#f7c8a4',
  olive: '#d5b283',
  warm_tan: '#c68d5c',
  bronze: '#965c36',
  deep_brown: '#5b341d',
};

const TUNIC_SWATCHES = {
  emerald: '#10b981',
  crimson: '#ef4444',
  navy: '#2563eb',
  amber: '#f59e0b',
  violet: '#8b5cf6',
  slate: '#64748b',
};

function formatOptionLabel(val) {
  return String(val || '')
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function buildHeroForgePython(appearance) {
  const safeName = String(appearance.name || 'Rowan').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return [
    `set_name("${safeName}")`,
    `preview_skin("${appearance.skin}")`,
    `preview_hair("${appearance.hair}")`,
    `preview_tunic("${appearance.tunic}")`,
    'confirm_hero()',
  ].join('\n') + '\n';
}

const DIRS = ['down', 'right', 'up', 'left'];

// ==================== DOM HELPERS ====================
const $ = (sel) => document.querySelector(sel);

function syncMusicButtons() {
  const on = music.isEnabled();
  const label = on ? t('audio.musicOn') : t('audio.musicOff');
  for (const sel of ['#btn-hud-music', '#btn-title-music', '#btn-charcreate-music']) {
    const btn = $(sel);
    if (btn) btn.textContent = label;
  }
}

function restoreOverworldMusic({ immediate = false } = {}) {
  if (!state.activeRealm) {
    music.setTheme('title', { immediate, debounce: false });
    return;
  }
  const regionId = state.world?.currentRegionId || null;
  music.setTheme(resolveRegionTheme(regionId, state.activeRealm.id), {
    immediate,
    debounce: false,
  });
}

function showScreen(screenId) {
  document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
  const target = $(`#${screenId}`);
  if (target) target.classList.add('active');

  if (screenId === 'screen-title' || screenId === 'screen-charcreate') {
    music.setTheme('title', { immediate: true });
  }

  if (state.world) {
    state.world.setPaused(screenId !== 'screen-game');
  }
}

function showToast(message) {
  const container = $('#toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 3400);
}

/**
 * The crash guard's notice. It cannot use showToast(): #toast-container lives
 * inside the game screen, so a glitch on the title screen or behind a trial
 * modal would post a toast nobody can see. This one is pinned to the page.
 */
function showGlitchNotice(message) {
  let container = document.getElementById('glitch-notice-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'glitch-notice-container';
    container.className = 'toast-container toast-floating';
    container.setAttribute('aria-live', 'polite');
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.remove();
  }, 5200);
}

function getNpc(npcId) {
  return (
    (state.gameConfig?.npcs || []).find((n) => n.id === npcId) || {
      id: npcId,
      name: npcId,
      role: t('npc.fallbackRole'),
      catchphrase: t('npc.fallbackCatchphrase'),
    }
  );
}

const VISUAL_ERAS = ['8bit', '16bit', '32bit', '64bit', '128bit'];
const VISUAL_ERA_LABEL_KEYS = {
  '8bit': 'era.label.8bit',
  '16bit': 'era.label.16bit',
  '32bit': 'era.label.32bit',
  '64bit': 'era.label.64bit',
  '128bit': 'era.label.128bit',
};

/**
 * Resolved at the call site, never at module load: `init()` settles the locale
 * after this module is imported, so a t() call up here would freeze English.
 */
function visualEraLabel(eraKey) {
  const key = VISUAL_ERA_LABEL_KEYS[eraKey];
  return key ? t(key) : t('era.fallbackLabel');
}
const ERA_TO_VISUAL = {
  'era-01-8bit': '8bit',
  'era-02-16bit': '16bit',
  'era-03-32bit': '32bit',
  'era-04-64bit': '64bit',
  'era-05-128bit': '128bit',
};

const ADMIN_PREVIEW_ERA_IDS = ['era-05-128bit'];

function normalizeVisualEra(v) {
  return VISUAL_ERAS.includes(v) ? v : '8bit';
}

function getAllLoadedEras() {
  if (state.eras && state.eras.size > 0) return [...state.eras.values()];
  return state.era && state.era.status !== 'preview' ? [state.era] : [];
}

function getPreviewEras() {
  return state.previewEras && state.previewEras.size > 0
    ? [...state.previewEras.values()]
    : [];
}

function getAdminSelectableEras() {
  return [...getAllLoadedEras(), ...getPreviewEras()];
}

function getEraAndRealm(realmId) {
  for (const era of getAdminSelectableEras()) {
    const found = (era.realms || []).find((r) => r.id === realmId);
    if (found) return { era, realm: found };
  }
  const fallbackEra = state.era || getAllLoadedEras()[0] || null;
  return { era: fallbackEra, realm: fallbackEra?.realms?.[0] || null };
}

function getRealm(realmId) {
  for (const era of getAdminSelectableEras()) {
    const found = (era.realms || []).find((r) => r.id === realmId);
    if (found) return found;
  }
  return state.era?.realms?.[0] || null;
}

/**
 * How a realm's restored Bits read to the player: "Bit 7", "Bits 19-20", or
 * null for a realm that restores none.
 *
 * Each realm carries its own numbers in `bitsRestored` (content/eras/*.json)
 * because they cannot be worked out from its position: the 8-bit era restores
 * one Bit per realm, the 32-bit era two, the 64-bit era four or eight, and the
 * 16-bit era's Act III and IV realms restore none at all. This used to read
 * `realm.number`, so every era counted from "Bit 1" again and disagreed with the
 * realm's own upgrade note and its dragon's dialogue.
 */
function bitLabel(realm) {
  const bits = (Array.isArray(realm?.bitsRestored) ? realm.bitsRestored : [])
    .filter((b) => Number.isFinite(b));
  if (bits.length === 0) return null;
  if (bits.length === 1) return `Bit ${bits[0]}`;
  return `Bits ${bits[0]}-${bits[bits.length - 1]}`;
}

function getTrial(trialId) {
  for (const era of getAllLoadedEras()) {
    for (const realm of era.realms || []) {
      const found = (realm.trials || []).find((t) => t.id === trialId);
      if (found) return { trial: found, realm, era };
    }
  }
  return { trial: null, realm: null, era: null };
}

// ==================== TRIAL DRAFT AUTO-SAVE ====================
let draftPersistTimer = null;

function readLocalDrafts(saveId) {
  if (!saveId) return {};
  try {
    const raw = localStorage.getItem(`pyria_drafts_${saveId}`);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalDrafts(saveId, drafts) {
  if (!saveId) return;
  try {
    localStorage.setItem(`pyria_drafts_${saveId}`, JSON.stringify(drafts || {}));
  } catch {
    // ignore quota errors
  }
}

function getTrialDraft(save, trialId) {
  if (!save || !trialId) return null;
  const saveOwner = (save.ownerEmail || '').trim().toLowerCase();
  const currentEmail = (state.me?.email || '').trim().toLowerCase();
  // Never auto-load another account's server draft into the runnable editor (e.g. admin inspecting a player save)
  if (saveOwner && saveOwner !== currentEmail) {
    return null;
  }
  const local = readLocalDrafts(save.id);
  if (typeof local[trialId] === 'string' && local[trialId].trim().length > 0) {
    return local[trialId];
  }
  const serverDraft = save.trialDrafts?.[trialId];
  if (typeof serverDraft === 'string' && serverDraft.trim().length > 0) {
    return serverDraft;
  }
  return null;
}

function updateTrialDraft(save, trialId, code, { immediatePersist = false } = {}) {
  if (!save || !trialId) return;
  if (!save.trialDrafts || typeof save.trialDrafts !== 'object') {
    save.trialDrafts = {};
  }
  save.trialDrafts[trialId] = code;
  const local = readLocalDrafts(save.id);
  local[trialId] = code;
  writeLocalDrafts(save.id, local);

  if (draftPersistTimer) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
  if (immediatePersist) {
    persistSave().catch(() => {});
  } else {
    draftPersistTimer = setTimeout(() => {
      draftPersistTimer = null;
      persistSave().catch(() => {});
    }, 800);
  }
}

function clearTrialDraft(save, trialId, { skipPersist = false } = {}) {
  if (!save || !trialId) return;
  if (draftPersistTimer) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
  if (save.trialDrafts && trialId in save.trialDrafts) {
    delete save.trialDrafts[trialId];
  }
  const local = readLocalDrafts(save.id);
  if (trialId in local) {
    delete local[trialId];
    writeLocalDrafts(save.id, local);
  }
  if (!skipPersist) {
    persistSave().catch(() => {});
  }
}

// ==================== PERSISTENCE ====================
let persistQueue = Promise.resolve();
let sessionExpiredHandling = false;
let lastExpiredSaveId = null;

/**
 * Switches the game to another language. Returns true when the page is
 * reloading into it, false when nothing changed or saving the choice failed.
 */
async function changeLanguage(locale) {
  // The hero preference that outranks this device comes from a hero session,
  // so that is the save to update. A parent playing one of their heroes has
  // no hero session; saving on that hero still makes the choice follow it.
  const cloudSaveId =
    state.me?.mode === 'cloudflare'
      ? state.me?.auth?.heroSaveId ||
        (state.activeSave && !isActiveSaveGuest(state.activeSave) ? state.activeSave.id : null)
      : null;

  if (state.activeSave) await persistSave();

  const { changed, error } = await chooseLocale({
    locale,
    current: getLocale(),
    store: storeLocale,
    saveToHero: cloudSaveId ? (next) => saveHeroLocale(cloudSaveId, next) : null,
    href: window.location.href,
    navigate: (url) => {
      // assign() to the same URL with a #fragment only scrolls, so reload.
      if (url === window.location.href) window.location.reload();
      else window.location.assign(url);
    },
  });
  if (error) showToast(t('language.saveFailed'));
  return changed;
}

/** The picker on the title screen. Empty while there is one language. */
function renderTitleLanguagePicker() {
  const host = $('#title-language');
  if (!host) return;
  host.innerHTML = renderLanguageSelectHtml({
    id: 'title-language-select',
    current: getLocale(),
    supported: SUPPORTED_LOCALES,
    labels: LOCALE_LABELS,
    label: t('language.label'),
  });
  host.classList.toggle('hidden', host.innerHTML.trim() === '');
  const select = $('#title-language-select');
  select?.addEventListener('change', async () => {
    audio.playClick();
    select.disabled = true;
    if (!(await changeLanguage(select.value))) {
      select.value = getLocale();
      select.disabled = false;
    }
  });
}

function isActiveSaveGuest(save) {
  if (!save) return isGuestMode(state.me);
  return Boolean(save.isGuest || String(save.id || '').startsWith('guest-') || isGuestMode(state.me));
}

function migrateLocalDrafts(oldSaveId, newSaveId) {
  if (!oldSaveId || !newSaveId || oldSaveId === newSaveId) return;
  try {
    const oldDrafts = readLocalDrafts(oldSaveId);
    if (Object.keys(oldDrafts).length > 0) {
      const merged = { ...oldDrafts, ...readLocalDrafts(newSaveId) };
      writeLocalDrafts(newSaveId, merged);
    }
    localStorage.removeItem(`pyria_drafts_${oldSaveId}`);
  } catch {
    // ignore storage errors
  }
}

async function handleHeroSessionExpired(snapshot) {
  const source = snapshot || state.activeSave;
  if (sessionExpiredHandling) return;
  if (source?.id && source.id === lastExpiredSaveId) return;
  sessionExpiredHandling = true;
  if (source?.id) lastExpiredSaveId = source.id;
  try {
    if (draftPersistTimer) {
      clearTimeout(draftPersistTimer);
      draftPersistTimer = null;
    }
    if (source && !source.isGuest) {
      const oldId = source.id;
      const backup = createGuestSave(source);
      migrateLocalDrafts(oldId, backup.id);
      if (state.activeSave && state.activeSave.id === oldId) {
        state.activeSave = backup;
        state.world?.setSave(backup);
        state.router?.replace({ name: 'game', saveId: backup.id }, { silent: true });
      }
    }
    state.me = await fetchMe();
    renderAccountIdentityBar();
    renderAdminRealmJump();
    updateHud();
    const modalAlreadyOpen = !$('#modal-backdrop')?.classList.contains('hidden');
    if (state.modals && !modalAlreadyOpen) {
      state.modals.openHeroSessionExpiredModal({
        heroName: source?.heroName,
        onEnterHeroCode: () => openEnterHeroCodeFlow(),
      });
    } else if (!modalAlreadyOpen) {
      showToast(t('heroCode.changed'));
    }
  } finally {
    sessionExpiredHandling = false;
  }
}

function syncHeroPositionToSave() {
  if (state.activeSave && state.world && state.activeMap) {
    state.activeSave.position = {
      realmId: state.activeMap.realmId,
      x: Math.floor(state.world.hero.x),
      y: Math.floor(state.world.hero.y),
    };
  }
}

function persistPositionOnPageHide() {
  if (!$('#screen-game')?.classList.contains('active')) return;
  if (!state.activeSave || !state.activeSave.id) return;
  syncHeroPositionToSave();
  const snapshot = JSON.parse(JSON.stringify(state.activeSave));
  if (isActiveSaveGuest(snapshot)) {
    updateGuestSave(snapshot.id, snapshot);
  } else {
    updateSave(snapshot.id, snapshot, { keepalive: true }).catch(() => {});
  }
}

function persistSave() {
  if (!state.activeSave || !state.activeSave.id) return Promise.resolve();
  persistQueue = persistQueue
    .catch(() => {})
    .then(async () => {
      if (!state.activeSave || !state.activeSave.id) return;
      syncHeroPositionToSave();
      const snapshot = JSON.parse(JSON.stringify(state.activeSave));
      try {
        if (isActiveSaveGuest(snapshot)) {
          const updated = updateGuestSave(snapshot.id, snapshot);
          if (state.activeSave && state.activeSave.id === snapshot.id && updated?.updatedAt) {
            state.activeSave.updatedAt = updated.updatedAt;
          }
          return;
        }
        const updated = await updateSave(snapshot.id, snapshot);
        if (state.activeSave && state.activeSave.id === snapshot.id && updated?.updatedAt) {
          state.activeSave.updatedAt = updated.updatedAt;
        }
      } catch (err) {
        console.warn('Could not persist save:', err);
        if (
          state.me?.mode === 'cloudflare' &&
          !isActiveSaveGuest(snapshot) &&
          (err?.status === 401 || err?.status === 403)
        ) {
          await handleHeroSessionExpired(snapshot);
        }
      }
    });
  return persistQueue;
}

function getSolvedTrialsSet(save) {
  return new Set([
    ...(save?.solvedTrials || []),
    ...(save?.completedTrials || []),
  ]);
}

function getSecretsStats(save) {
  const solved = getSolvedTrialsSet(save);
  let solvedBonusCount = 0;
  const seenBonusIds = new Set();
  for (const era of getAllLoadedEras()) {
    for (const r of era.realms || []) {
      for (const t of r.trials || []) {
        if (t.isBonus && solved.has(t.id) && !seenBonusIds.has(t.id)) {
          seenBonusIds.add(t.id);
          solvedBonusCount += 1;
        }
      }
    }
  }
  const foundEggsCount = Array.isArray(save?.foundEasterEggs) ? save.foundEasterEggs.length : 0;
  return {
    solvedBonusCount,
    foundEggsCount,
    totalSecrets: solvedBonusCount + foundEggsCount,
    bonusHints: solvedBonusCount + Math.floor(foundEggsCount / 2),
  };
}

function getOrderedAllRealms() {
  const out = [];
  for (const era of getAllLoadedEras()) {
    for (const r of era.realms || []) {
      out.push({ era, realm: r });
    }
  }
  return out;
}

function computeWorkshopRealmProgression(save) {
  const ordered = getOrderedAllRealms();
  const realmNamesById = {};
  ordered.forEach(({ realm }) => {
    if (realm?.id) realmNamesById[realm.id] = realm.name || realm.id;
  });
  if (ordered.length === 0) {
    return { unlockedRealmIds: ['realm-01-meadow'], realmNamesById };
  }
  const solved = getSolvedTrialsSet(save);
  const rescued = new Set(save?.rescuedDragons || []);
  let maxIdx = 0;
  ordered.forEach(({ realm }, idx) => {
    if (!realm?.id) return;
    if (save?.realmId === realm.id || save?.position?.realmId === realm.id) {
      maxIdx = Math.max(maxIdx, idx);
    }
    if ((realm.trials || []).some((t) => solved.has(t.id))) {
      maxIdx = Math.max(maxIdx, idx);
    }
    if (realm.dragon?.id && rescued.has(realm.dragon.id)) {
      maxIdx = Math.max(maxIdx, Math.min(ordered.length - 1, idx + 1));
    }
  });
  const unlockedRealmIds = ordered.slice(0, maxIdx + 1).map(({ realm }) => realm.id);
  return { unlockedRealmIds, realmNamesById };
}

function computeHallOfFameStats(save) {
  const ordered = getOrderedAllRealms();
  const solved = getSolvedTrialsSet(save);
  const rescued = new Set(save?.rescuedDragons || []);
  const restoredBits = new Set();
  let rescuedDragonsCount = 0;
  let solvedCoreTrials = 0;
  let totalCoreTrials = 0;

  for (const { realm } of ordered) {
    if (realm?.dragon?.id && rescued.has(realm.dragon.id)) {
      rescuedDragonsCount += 1;
      for (const b of realm.bitsRestored || []) {
        if (Number.isFinite(b)) restoredBits.add(b);
      }
    }
    const core = getCoreTrials(realm);
    totalCoreTrials += core.length;
    solvedCoreTrials += core.filter((t) => solved.has(t.id)).length;
  }

  const secrets = getSecretsStats(save);
  return {
    totalDragons: ordered.length || 44,
    rescuedDragonsCount: Math.max(rescuedDragonsCount, rescued.size),
    restoredBitsCount: restoredBits.size,
    solvedCoreTrials,
    totalCoreTrials,
    ...secrets,
  };
}

let actBannerHideTimer = null;
let actBannerClearTimer = null;

function showActOrStoryBanner({ kicker = '', title = '', subtitle = '', durationMs = 3000 }) {
  const el = $('#act-banner');
  if (!el || (!title && !subtitle)) return;
  if (actBannerHideTimer) clearTimeout(actBannerHideTimer);
  if (actBannerClearTimer) clearTimeout(actBannerClearTimer);
  el.innerHTML = `
    ${kicker ? `<div class="act-banner-kicker">${escapeHtml(kicker)}</div>` : ''}
    ${title ? `<div class="act-banner-title">${escapeHtml(title)}</div>` : ''}
    ${subtitle ? `<div class="act-banner-sub">${escapeHtml(subtitle)}</div>` : ''}
  `;
  el.classList.remove('hidden');
  requestAnimationFrame(() => {
    el.classList.add('visible');
  });
  actBannerHideTimer = setTimeout(() => {
    el.classList.remove('visible');
    actBannerClearTimer = setTimeout(() => {
      el.classList.add('hidden');
    }, 360);
  }, durationMs);
}

function getBonusLockInfo(entity, save, realm) {
  if (!entity || entity.type !== 'bonus_trial') {
    return { locked: false, reason: null };
  }
  const completed = getSolvedTrialsSet(save);
  if (entity.refId && completed.has(entity.refId)) {
    return { locked: false, reason: null };
  }
  if (entity.requiredTrialId && !completed.has(entity.requiredTrialId)) {
    return {
      locked: true,
      reason: t('rune.lockedReason'),
    };
  }
  const activeRealm = realm || state.activeRealm;
  const coreTrials = getCoreTrials(activeRealm);
  const bossTrialId = activeRealm?.cutscenes?.bossTrialId || coreTrials[coreTrials.length - 1]?.id;
  const bossTrial = coreTrials.find((t) => t.id === bossTrialId);
  const unsolvedCore = coreTrials.filter((t) => !completed.has(t.id));

  if ((bossTrialId && !completed.has(bossTrialId)) || unsolvedCore.length > 0) {
    const bossLabel = bossTrial ? `"${bossTrial.title}"` : t('boss.fallbackLabel');
    const remaining = unsolvedCore.length;
    const reason =
      remaining > 1
        ? t('rune.lockedBossTrials', { boss: bossLabel, count: remaining })
        : t('rune.lockedBoss', { boss: bossLabel });
    return { locked: true, reason };
  }
  return { locked: false, reason: null };
}

function updateInteractPrompt(entity) {
  const prompt = $('#interact-prompt');
  const label = $('#interact-prompt-label');
  const touchBtn = $('#btn-touch-interact');
  const touchLabel = $('#touch-interact-label');
  if (!prompt || !label) return;
  if (!entity) {
    prompt.classList.add('hidden');
    touchBtn?.classList.remove('near-target');
    if (touchLabel) touchLabel.textContent = 'Act';
    return;
  }
  const solved = getSolvedTrialsSet(state.activeSave);
  touchBtn?.classList.add('near-target');
  if ((entity.type === 'trial' || entity.type === 'bonus_trial' || entity.type === 'skill_rune') && solved.has(entity.refId)) {
    label.textContent = `✓ ${entity.label} (Completed)`;
    if (touchLabel) touchLabel.textContent = 'Done';
    prompt.classList.remove('hidden');
    return;
  }
  if (entity.type === 'bonus_trial') {
    const lockInfo = getBonusLockInfo(entity, state.activeSave, state.activeRealm);
    if (lockInfo.locked) {
      label.textContent = t('marker.lockedBonus', { label: entity.label });
      if (touchLabel) touchLabel.textContent = t('marker.locked');
      prompt.classList.remove('hidden');
      return;
    }
  }
  if (entity.type === 'skill_rune' && !isSkillRuneUnlocked(entity, solved)) {
    const source = getTrial(entity.requiredTrialId)?.trial;
    label.textContent = t('marker.lockedRune', {
      label: entity.label,
      trial: source?.title || t('trial.earlierFallback'),
    });
    if (touchLabel) touchLabel.textContent = t('marker.locked');
    prompt.classList.remove('hidden');
    return;
  }
  if (entity.type === 'trial' && isBossLockedBySkillRunes(state.activeRealm, entity.refId, solved)) {
    const needed = getSkillRuneStatus(state.activeRealm, solved).needed;
    label.textContent = tPlural('marker.lockedNeedsRunes', needed, { label: entity.label });
    if (touchLabel) touchLabel.textContent = t('marker.locked');
    prompt.classList.remove('hidden');
    return;
  }
  if (entity.type === 'portal') {
    const rescued = new Set(state.activeSave?.rescuedDragons || []);
    const isForward =
      entity.refId === 'victory-64bit' ||
      (!String(entity.id || '').startsWith('portal-back-') && Boolean(entity.requiredTrialId));
    if (isForward && state.activeRealm?.dragon?.id && !rescued.has(state.activeRealm.dragon.id)) {
      label.textContent = t('marker.lockedPortal', {
        label: entity.label,
        dragon: state.activeRealm.dragon.name,
      });
      if (touchLabel) touchLabel.textContent = t('marker.locked');
      prompt.classList.remove('hidden');
      return;
    }
  }
  let verb = 'Inspect';
  let shortLabel = 'Act';
  if (entity.type === 'npc') { verb = 'Talk to'; shortLabel = 'Talk'; }
  else if (entity.type === 'workshop') { verb = 'Open'; shortLabel = 'Shop'; }
  else if (entity.type === 'chest') { verb = 'Open'; shortLabel = 'Open'; }
  else if (entity.type === 'vault') { verb = 'Enter'; shortLabel = 'Vault'; }
  else if (entity.type === 'portal') { verb = 'Step into'; shortLabel = 'Portal'; }
  else if (entity.type === 'trial') { verb = 'Begin'; shortLabel = 'Code'; }
  else if (entity.type === 'bonus_trial') { verb = 'Discover'; shortLabel = 'Bonus'; }
  else if (entity.type === 'skill_rune') { verb = 'Solve'; shortLabel = 'Rune'; }
  else if (entity.type === 'easter_egg') { verb = 'Inspect'; shortLabel = 'Secret'; }
  label.textContent = `${verb} ${entity.label}`;
  if (touchLabel) touchLabel.textContent = shortLabel;
  prompt.classList.remove('hidden');
}

function renderAdminRealmJump() {
  const selectEl = $('#hud-admin-realm-jump');
  if (!selectEl) return;
  if (!state.me?.isAdmin) {
    selectEl.classList.add('hidden');
    selectEl.innerHTML = '';
    return;
  }
  const eras = getAdminSelectableEras();
  selectEl.innerHTML = eras
    .map((era) => {
      const opts = (era.realms || [])
        .map(
          (r) =>
            `<option value="${escapeHtml(r.id)}">R${Number(r.number) || 0}: ${escapeHtml(r.name)}</option>`
        )
        .join('');
      const groupLabel = era.status === 'preview'
        ? t('admin.previewEraGroup', { name: era.name })
        : era.name;
      return `<optgroup label="${escapeHtml(groupLabel)}">${opts}</optgroup>`;
    })
    .join('');
  if (state.activeRealm?.id) {
    selectEl.value = state.activeRealm.id;
  }
  selectEl.classList.remove('hidden');

  const csEl = $('#hud-admin-cutscene-preview');
  if (csEl) {
    const opts = Object.values(getStoryCutscenes())
      .map((cs) => `<option value="${escapeHtml(cs.id)}">${escapeHtml(cs.label)}</option>`)
      .join('');
    csEl.innerHTML = `<option value="">${t('admin.previewCutscene')}</option>${opts}`;
    csEl.classList.remove('hidden');
  }
}

async function runStoryCutsceneById(cutsceneId, { markSeen = false } = {}) {
  if (isCutsceneActive() || isDragonFreedomActive()) return;
  const cs = getStoryCutscenes()[cutsceneId];
  if (!cs) return;
  const save = state.activeSave;
  if (markSeen && save) {
    const seen = new Set(save.seenCutscenes || []);
    if (seen.has(cutsceneId)) return;
    seen.add(cutsceneId);
    save.seenCutscenes = [...seen];
    await persistSave();
  }
  const isEraTransition = cutsceneId.startsWith('era-transition-');
  const transitionBeat = isEraTransition ? cs.beats.find((b) => b.eraTransition) : null;
  const prevMusicEra = music.era;

  state.world?.setPaused(true);
  if (isEraTransition) {
    // Play dedicated Era Ascension music starting in the previous era,
    // then upgrade it live to the new era as the golden laser sweeps across!
    if (transitionBeat?.eraTransition?.fromEra) {
      music.setEra(transitionBeat.eraTransition.fromEra);
    }
    music.setDucked(false);
    music.setTheme('eraTransition', { debounce: false });
  } else {
    music.setDucked(true);
  }
  await playCutscene({
    id: cutsceneId,
    title: cs.title,
    subtitle: cs.subtitle,
    beats: cs.beats,
    save,
    sprites: state.sprites,
    eraKey: cs.eraKey || '8bit',
    realmId: cs.realmId || 'realm-01-meadow',
    finalButtonLabel: cs.finalButtonLabel || 'Continue ▸',
    onEraUpgrade: isEraTransition ? (toEra) => music.setEra(toEra) : null,
  });
  if (isEraTransition) {
    music.setEra(save?.visualEra ? normalizeVisualEra(save.visualEra) : prevMusicEra);
    restoreOverworldMusic();
  } else {
    music.setDucked(false);
  }
  state.world?.setPaused(false);
}

// ==================== HUD UPDATES ====================
function renderHudPortrait() {
  const save = state.activeSave;
  const portraitCanvas = $('#hud-portrait');
  if (!save || !portraitCanvas || !state.sprites) return;
  const eraKey = normalizeVisualEra(save.visualEra);
  const isSmooth3D = eraKey === '64bit' || eraKey === '128bit';
  const targetSz = isSmooth3D ? 64 : 32;
  if (portraitCanvas.width !== targetSz || portraitCanvas.height !== targetSz) {
    portraitCanvas.width = targetSz;
    portraitCanvas.height = targetSz;
  }
  portraitCanvas.classList.toggle('pixel-canvas', !isSmooth3D);
  const ctx = portraitCanvas.getContext('2d');
  ctx.clearRect(0, 0, targetSz, targetSz);
  ctx.imageSmoothingEnabled = isSmooth3D;
  state.sprites.drawPortraitBackdrop(ctx, targetSz, targetSz, eraKey, 'hud');
  state.sprites.drawHero(ctx, save.appearance, eraKey, 'down', 0, 0, 0, targetSz, targetSz);
}

function updateHud() {
  const save = state.activeSave;
  if (!save) return;

  $('#hud-hero-name').textContent = save.heroName || 'Code-Tamer';
  const eraKey = normalizeVisualEra(save.visualEra);
  $('#hud-era-badge').textContent = visualEraLabel(eraKey);
  $('#hud-realm-name').textContent = state.activeRealm?.name || t('realm.fallbackName');
  const adminJumpEl = $('#hud-admin-realm-jump');
  if (adminJumpEl && state.me?.isAdmin && state.activeRealm?.id) {
    adminJumpEl.value = state.activeRealm.id;
  }
  $('#hud-shards').textContent = String(save.byteShards ?? 0);
  $('#btn-hud-mute').textContent = audio.isMuted() ? '🔇' : '🔊';

  const hudHeroCodeBtn = $('#btn-hud-hero-code');
  if (hudHeroCodeBtn) {
    const showUpgrade = state.me?.mode === 'cloudflare' && isActiveSaveGuest(save);
    hudHeroCodeBtn.classList.toggle('hidden', !showUpgrade);
  }

  // Realm Trials progress indicator (excludes the hidden bonus and the Skill Runes from the main count)
  const completed = getSolvedTrialsSet(save);
  const realmTrials = getCoreTrials(state.activeRealm);
  const runeStatus = getSkillRuneStatus(state.activeRealm, completed);
  const solvedInRealm = realmTrials.filter((t) => completed.has(t.id)).length;
  const totalInRealm = realmTrials.length;
  const isPreviewEra = state.era?.status === 'preview';
  const trialsEl = $('#hud-trials-progress');
  if (trialsEl) {
    if (isPreviewEra && totalInRealm === 0) {
      trialsEl.textContent = t('hud.previewMode');
      trialsEl.title = '';
      trialsEl.classList.remove('all-complete');
    } else {
      const allDone = totalInRealm > 0 && solvedInRealm >= totalInRealm;
      const runeText = runeStatus.required > 0
        ? ` · ✦ Runes: ${Math.min(runeStatus.solvedCount, runeStatus.required)}/${runeStatus.required}`
        : '';
      trialsEl.textContent = `${allDone ? '✓' : '★'} Trials: ${solvedInRealm}/${totalInRealm}${runeText}`;
      trialsEl.title = runeStatus.required > 0
        ? t('hud.runesSolved', {
            solved: runeStatus.solvedCount,
            total: runeStatus.total,
            required: runeStatus.required,
          })
        : '';
      trialsEl.classList.toggle('all-complete', allDone);
    }
  }

  // Secrets counter (Bonus Trials + Easter Eggs)
  const secrets = getSecretsStats(save);
  const secretsEl = $('#hud-secrets');
  if (secretsEl) {
    secretsEl.textContent = `✦ Secrets: ${secrets.totalSecrets}`;
    secretsEl.title = t('hud.secretsFound', {
      bonus: secrets.solvedBonusCount,
      eggs: secrets.foundEggsCount,
      hints: secrets.bonusHints,
    });
  }

  // Hero mini portrait
  renderHudPortrait();

  // Rescued dragons summary (data-driven across all Realms in the current Era)
  const dragonsEl = $('#hud-dragons');
  const rescued = new Set(save.rescuedDragons || []);
  const eraRealms = state.era?.realms || [];
  const totalDragons = eraRealms.length || 8;
  const rescuedInEra = eraRealms.filter((r) => r.dragon && rescued.has(r.dragon.id));
  const currentDragon = state.activeRealm?.dragon;
  const currentRescued = currentDragon && rescued.has(currentDragon.id);
  const dragonSummaryHtml = `<span class="dragon-badge ${rescuedInEra.length > 0 ? 'rescued' : ''}" title="Rescued Dragons in ${escapeHtml(state.era?.name || '8-Bit Era')}">🐉 ${rescuedInEra.length}/${totalDragons}</span>`;
  const currentDragonHtml = currentDragon
    ? `<span class="dragon-badge ${currentRescued ? 'rescued' : ''}">${escapeHtml(currentDragon.name)}${currentRescued ? ' ✓' : ''}</span>`
    : '';
  dragonsEl.innerHTML = dragonSummaryHtml + currentDragonHtml;

  // Dynamic Pip objective tip (100% driven by the Realm's actual trial list)
  const realmDragon = state.activeRealm?.dragon;
  const nextTrial = realmTrials.find((t) => !completed.has(t.id));
  let tip = t('hud.exploreTip');
  if (nextTrial && nextTrial.id === runeStatus.bossTrialId && runeStatus.needed > 0) {
    tip = t('hud.bossGateLocked', { need: describeSkillRuneNeed(runeStatus.needed) });
  } else if (nextTrial) {
    // Many titles already end in "!" or "?", so only add a period when the title has no ending mark.
    const titleEnd = /[.!?]$/.test(nextTrial.title) ? '' : '.';
    tip = t('hud.nextTrial', {
      solved: solvedInRealm,
      total: totalInRealm,
      title: `${nextTrial.title}${titleEnd}`,
    });
  } else if (isPreviewEra && totalInRealm === 0) {
    tip = t('hud.exploreTip');
  } else if (realmDragon && !rescued.has(realmDragon.id)) {
    tip = t('hud.allTrialsSolved', { total: totalInRealm, dragon: realmDragon.name });
  } else if (realmDragon && rescued.has(realmDragon.id)) {
    if (state.activeRealm?.id === 'realm-64-04-sanctum') {
      tip = t('hud.allBitsShine', { dragon: realmDragon.name });
    } else {
      tip = t('hud.dragonFree', { dragon: realmDragon.name });
    }
  }
  $('#hud-objective').textContent = tip;

  if (state.world?.nearestEntity) {
    updateInteractPrompt(state.world.nearestEntity);
  }
}

// ==================== TITLE & SAVE PICKER ====================
function renderAccountIdentityBar() {
  const me = state.me || {};
  const auth = me.auth || {};
  const isCloudflare = me.mode === 'cloudflare';
  const bar = $('#title-account-bar');
  const pill = $('#title-user-pill');
  const builderBtn = $('#btn-title-builder');
  const parentsBtn = $('#btn-title-parents');
  const heroLinkParentBtn = $('#btn-hero-link-parent');
  const heroSignOutBtn = $('#btn-hero-signout');
  const accountSignOutBtn = $('#btn-account-signout');
  const enterCodeBtn = $('#btn-enter-hero-code');
  const adminBar = $('#admin-account-bar');
  const adminSel = $('#admin-account-select');

  if (enterCodeBtn) {
    enterCodeBtn.classList.toggle('hidden', !isCloudflare);
  }

  if (isCloudflare) {
    bar?.classList.remove('hidden');
    if (auth.role === 'admin') {
      if (pill) {
        pill.className = 'pill pill-gold';
        pill.textContent = auth.parentEmail ? `🛡️ Admin: ${auth.parentEmail}` : '🛡️ Admin';
      }
      if (builderBtn) {
        builderBtn.href = '/console';
        builderBtn.textContent = '🛡️ Console';
        builderBtn.classList.remove('hidden');
      }
      parentsBtn?.classList.add('hidden');
      heroLinkParentBtn?.classList.add('hidden');
      heroSignOutBtn?.classList.add('hidden');
      accountSignOutBtn?.classList.remove('hidden');
    } else if (auth.role === 'parent') {
      if (pill) {
        pill.className = 'pill pill-blue';
        pill.textContent = auth.parentEmail ? `👤 ${auth.parentEmail}` : t('account.signedIn');
      }
      if (builderBtn) {
        builderBtn.href = '/console';
        builderBtn.textContent = '👤 Console';
        builderBtn.classList.remove('hidden');
      }
      parentsBtn?.classList.add('hidden');
      heroLinkParentBtn?.classList.add('hidden');
      heroSignOutBtn?.classList.add('hidden');
      accountSignOutBtn?.classList.remove('hidden');
    } else if (auth.role === 'hero') {
      if (pill) {
        pill.className = 'pill pill-green';
        pill.textContent = auth.linkedToParent
          ? t('account.heroLinked', { hero: auth.heroName || t('hero.defaultName') })
          : `🧙 Hero: ${auth.heroName || 'Code-Tamer'}`;
      }
      builderBtn?.classList.add('hidden');
      parentsBtn?.classList.remove('hidden');
      heroLinkParentBtn?.classList.toggle('hidden', Boolean(auth.linkedToParent));
      heroSignOutBtn?.classList.remove('hidden');
      accountSignOutBtn?.classList.add('hidden');
    } else {
      if (pill) {
        pill.className = 'pill pill-violet';
        pill.textContent = t('account.guestMode');
      }
      builderBtn?.classList.add('hidden');
      parentsBtn?.classList.remove('hidden');
      heroLinkParentBtn?.classList.add('hidden');
      heroSignOutBtn?.classList.add('hidden');
      accountSignOutBtn?.classList.add('hidden');
    }
  } else {
    parentsBtn?.classList.add('hidden');
    heroLinkParentBtn?.classList.add('hidden');
    heroSignOutBtn?.classList.add('hidden');
    accountSignOutBtn?.classList.add('hidden');
    if (me.authenticated || me.email || me.isAdmin) {
      bar?.classList.remove('hidden');
      if (pill) {
        if (me.isAdmin) {
          pill.className = 'pill pill-gold';
          pill.textContent = me.email ? `🛡️ Admin: ${me.email}` : t('account.adminMode');
        } else {
          pill.className = 'pill pill-blue';
          pill.textContent = `👤 ${me.email}`;
        }
      }
    } else {
      bar?.classList.add('hidden');
    }
    if (me.isAdmin && builderBtn) {
      builderBtn.href = '/builder';
      builderBtn.textContent = '🛠️ Builder';
      builderBtn.classList.remove('hidden');
    } else {
      builderBtn?.classList.add('hidden');
    }
  }

  if (me.isAdmin && !isCloudflare) {
    adminBar?.classList.remove('hidden');
    if (adminSel) {
      const accounts = new Set(Array.isArray(me.accounts) ? me.accounts : []);
      if (me.email) accounts.add(me.email);
      const sorted = [...accounts].filter(Boolean).sort();
      const opts = [`<option value="all">${t('admin.allAccounts')}</option>`];
      for (const email of sorted) {
        opts.push(`<option value="${escapeHtml(email)}">${escapeHtml(email)}</option>`);
      }
      adminSel.innerHTML = opts.join('');
      if (state.adminOwnerFilter !== 'all' && !sorted.includes(state.adminOwnerFilter)) {
        state.adminOwnerFilter = 'all';
      }
      adminSel.value = state.adminOwnerFilter;
    }
  } else {
    adminBar?.classList.add('hidden');
  }
}

let heroCodeUpgradeInFlight = false;
const GUEST_CLOUD_NUDGE_KEY = 'pyria_guest_cloud_nudge_shown';

function maybeShowGuestCloudNudge(save) {
  if (state.me?.mode !== 'cloudflare' || !isActiveSaveGuest(save)) return;
  if (!Array.isArray(save?.rescuedDragons) || save.rescuedDragons.length !== 1) return;
  try {
    if (localStorage.getItem(GUEST_CLOUD_NUDGE_KEY)) return;
    localStorage.setItem(GUEST_CLOUD_NUDGE_KEY, '1');
  } catch {
    return;
  }
  setTimeout(() => {
    showToast(t('cloud.saveTip'));
  }, 2400);
}

async function upgradeGuestSaveToHeroCode(targetSave) {
  if (!targetSave || heroCodeUpgradeInFlight) return;
  heroCodeUpgradeInFlight = true;
  const oldGuestId = targetSave.id;
  if (draftPersistTimer) {
    clearTimeout(draftPersistTimer);
    draftPersistTimer = null;
  }
  await persistQueue.catch(() => {});
  try {
    const res = await createHeroCode(targetSave.heroName, targetSave);
    if (!res.save || !res.heroCode) {
      throw new Error(t('heroCode.noneReturned'));
    }
    logUsageEvent('hero_code_created').catch(() => {});
    if (String(oldGuestId || '').startsWith('guest-')) {
      logUsageEvent('guest_upgraded_to_hero_code').catch(() => {});
    }
    // Swap activeSave and migrate local drafts BEFORE deleting the guest save so
    // any concurrent persistSave() cannot write back to the old guest ID.
    let needsPostUpgradeSync = false;
    if (state.activeSave && state.activeSave.id === oldGuestId) {
      // Preserve any in-memory progress made while createHeroCode() was in flight.
      const mergedCloudSave = {
        ...state.activeSave,
        ...res.save,
        byteShards: Math.max(Number(state.activeSave.byteShards) || 0, Number(res.save.byteShards) || 0),
        solvedTrials: [...new Set([...(state.activeSave.solvedTrials || []), ...(res.save.solvedTrials || [])])],
        completedTrials: [...new Set([...(state.activeSave.completedTrials || []), ...(res.save.completedTrials || [])])],
        openedChests: [...new Set([...(state.activeSave.openedChests || []), ...(res.save.openedChests || [])])],
        foundEasterEggs: [...new Set([...(state.activeSave.foundEasterEggs || []), ...(res.save.foundEasterEggs || [])])],
        rescuedDragons: [...new Set([...(state.activeSave.rescuedDragons || []), ...(res.save.rescuedDragons || [])])],
        ownedUnlockIds: [...new Set([...(state.activeSave.ownedUnlockIds || []), ...(res.save.ownedUnlockIds || [])])],
        seenCutscenes: [...new Set([...(state.activeSave.seenCutscenes || []), ...(res.save.seenCutscenes || [])])],
        position: state.activeSave.position || res.save.position || null,
        isGuest: false,
      };
      state.activeSave = mergedCloudSave;
      state.world?.setSave(mergedCloudSave);
      state.router?.replace({ name: 'game', saveId: mergedCloudSave.id }, { silent: true });
      needsPostUpgradeSync = true;
    }
    migrateLocalDrafts(oldGuestId, res.save.id);
    if (String(oldGuestId || '').startsWith('guest-')) {
      deleteGuestSave(oldGuestId);
    }
    const [freshMe, freshConfig] = await Promise.all([
      fetchMe(),
      fetchLocalizedConfig().catch(() => null),
    ]);
    state.me = freshMe;
    if (freshConfig?.game) {
      state.gameConfig = freshConfig.game;
      if (freshConfig.heroPreferences) {
        state.gameConfig.heroPreferences = freshConfig.heroPreferences;
      }
    }
    if (needsPostUpgradeSync) {
      persistSave().catch(() => {});
    }
    updateHud();
    renderAccountIdentityBar();
    renderAdminRealmJump();
    if ($('#screen-title')?.classList.contains('active')) {
      await refreshSavesList();
    }
    state.modals.openHeroCodeDisplayModal({
      heroName: res.save.heroName,
      heroCode: res.heroCode,
      parentLinkToken: res.parentLinkToken || '',
      onPollLinked: pollHeroLinkedStatus,
    });
  } catch (err) {
    audio.playError();
    showToast(t('heroCode.createFailed', { detail: err.detail || err.message }));
  } finally {
    heroCodeUpgradeInFlight = false;
  }
}

async function pollHeroLinkedStatus() {
  const freshMe = await fetchMe();
  state.me = freshMe;
  if (freshMe?.auth?.linkedToParent) {
    renderAccountIdentityBar();
    if ($('#screen-title')?.classList.contains('active')) {
      refreshSavesList().catch(() => {});
    }
    return true;
  }
  return false;
}

async function openLinkToParentFlow() {
  try {
    const res = await createHeroLinkToken();
    if (!res.parentLinkToken) {
      throw new Error(t('link.generateFailed'));
    }
    state.modals.openLinkToParentModal({
      heroName: res.heroName || state.me?.auth?.heroName || 'Hero',
      parentLinkToken: res.parentLinkToken,
      expiresInSeconds: res.expiresInSeconds,
      onPollLinked: pollHeroLinkedStatus,
    });
  } catch (err) {
    audio.playError();
    if (err?.status === 409) {
      state.me = await fetchMe();
      renderAccountIdentityBar();
      if ($('#screen-title')?.classList.contains('active')) {
        await refreshSavesList();
      }
      showToast(t('link.alreadyLinked'));
      return;
    }
    showToast(t('link.createFailed', { detail: err?.detail || err?.message || t('error.tryAgain') }));
  }
}

function openEnterHeroCodeFlow() {
  state.modals.openEnterHeroCodeModal({
    onRedeem: async (code) => {
      const res = await redeemHeroCode(code);
      if (!res.save) {
        throw new Error(t('heroCode.loadFailed'));
      }
      lastExpiredSaveId = null;
      const [freshMe, freshConfig] = await Promise.all([
        fetchMe(),
        fetchLocalizedConfig().catch(() => null),
      ]);
      state.me = freshMe;
      if (freshConfig?.game) {
        state.gameConfig = freshConfig.game;
        if (freshConfig.heroPreferences) {
          state.gameConfig.heroPreferences = freshConfig.heroPreferences;
        }
      }
      renderAccountIdentityBar();
      renderAdminRealmJump();
      audio.playSuccess();
      await navigateToGame(res.save);
      showToast(t('hero.welcomeBack', { hero: res.save.heroName }));
    },
  });
}

async function renameSaveRecord(targetSave, newName) {
  if (!targetSave || !targetSave.id) {
    throw new Error(t('save.noneSelected'));
  }
  const trimmed = String(newName || '').trim();
  const isActive = Boolean(state.activeSave && state.activeSave.id === targetSave.id);
  const isGuest = isActiveSaveGuest(targetSave);

  if (isActive) {
    await persistQueue.catch(() => {});
  }

  let updated;
  if (isGuest) {
    const base = (isActive ? state.activeSave : getGuestSave(targetSave.id)) || targetSave;
    updated = updateGuestSave(targetSave.id, { ...base, heroName: trimmed });
    if (!updated) {
      throw new Error(t('save.guestMissing'));
    }
  } else {
    const base = isActive ? state.activeSave : await getSave(targetSave.id).catch(() => targetSave);
    updated = await updateSave(targetSave.id, { ...base, heroName: trimmed });
  }

  const finalName = updated?.heroName || trimmed;
  if (isActive && state.activeSave) {
    state.activeSave.heroName = finalName;
    if (updated?.updatedAt) {
      state.activeSave.updatedAt = updated.updatedAt;
    }
    updateHud();
  }
  if (state.me?.auth?.heroSaveId === targetSave.id) {
    state.me.auth.heroName = finalName;
    renderAccountIdentityBar();
  }
  audio.playSuccess();
  showToast(t('save.renamedTo', { name: finalName }));
  return updated;
}

function openRenameHeroFlow(targetSave, { refreshList = false } = {}) {
  if (!targetSave || !state.modals) return;
  state.modals.openRenameHeroModal({
    currentName: targetSave.heroName,
    onRename: async (newName) => {
      await renameSaveRecord(targetSave, newName);
      if (refreshList) {
        await refreshSavesList();
      }
    },
  });
}

async function refreshSavesList() {
  const listEl = $('#saves-list');
  const countEl = $('#saves-count');
  const isCloudflare = state.me?.mode === 'cloudflare';
  const guest = isGuestMode(state.me);

  try {
    const ownerParam = !isCloudflare && state.me?.isAdmin ? state.adminOwnerFilter || 'all' : null;
    const saves = guest ? listGuestSaves() : await listSaves(ownerParam);
    const showingAll = Boolean(!isCloudflare && state.me?.isAdmin && ownerParam === 'all');
    countEl.textContent = `${saves.length} ${saves.length === 1 ? 'Hero' : 'Heroes'}`;
    if (saves.length === 0) {
      listEl.innerHTML = isCloudflare
        ? `<div class="empty-state">${t('save.emptyGuest')}</div>`
        : `<div class="empty-state">${t('save.emptyCloud')}</div>`;
      return;
    }

    listEl.innerHTML = '';
    for (const s of saves) {
      const realm = getRealm(s.realmId);
      const card = document.createElement('div');
      card.className = 'save-card';
      const ownerBadgeHtml =
        showingAll && s.ownerEmail
          ? `<div class="save-owner-pill">${escapeHtml(s.ownerEmail)}</div>`
          : '';
      const guestBadgeHtml = s.isGuest
        ? `<div class="save-guest-pill">${t('save.pill.local')}</div>`
        : isCloudflare && s.linkedToParent
          ? `<div class="save-linked-pill">${t('save.pill.cloudLinked')}</div>`
          : isCloudflare
            ? `<div class="save-cloud-pill">${t('save.pill.cloud')}</div>`
            : '';
      const upgradeBtnHtml =
        isCloudflare && s.isGuest
          ? `<button type="button" class="btn btn-sm btn-sky btn-card-hero-code">${t('cloud.btn.save')}</button>`
          : isCloudflare && !s.isGuest && !s.linkedToParent && state.me?.auth?.role === 'hero'
            ? `<button type="button" class="btn btn-sm btn-ghost btn-card-link-parent">${t('link.btn.toAccount')}</button>`
            : '';
      card.innerHTML = `
        <div class="save-card-info">
          <div class="save-card-name" title="${escapeHtml(s.heroName)}">${escapeHtml(s.heroName)}</div>
          <div class="save-card-meta">
            ${t('save.cardMeta', {
              realm: escapeHtml(realm ? realm.name : s.realmId),
              shards: Number(s.byteShards) || 0,
              dragons: (s.rescuedDragons || []).length,
            })}
          </div>
          ${ownerBadgeHtml}
          ${guestBadgeHtml}
        </div>
        <div class="save-card-actions">
          ${upgradeBtnHtml}
          <button type="button" class="btn btn-sm btn-ghost btn-card-rename" title="${t('save.renameTitle')}" aria-label="${t('save.renameAriaLabel', { hero: escapeHtml(s.heroName) })}">${t('save.renameBtn')}</button>
          <button type="button" class="btn btn-sm btn-primary btn-card-continue">${t('app.continue')}</button>
        </div>
      `;

      const renameBtn = card.querySelector('.btn-card-rename');
      renameBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        openRenameHeroFlow(s, { refreshList: true });
      });

      const upgradeBtn = card.querySelector('.btn-card-hero-code');
      upgradeBtn?.addEventListener('click', async (e) => {
        e.stopPropagation();
        audio.playClick();
        upgradeBtn.disabled = true;
        upgradeBtn.textContent = 'Creating...';
        await upgradeGuestSaveToHeroCode(s);
        upgradeBtn.disabled = false;
        upgradeBtn.textContent = t('cloud.btn.save');
      });

      const linkParentBtn = card.querySelector('.btn-card-link-parent');
      linkParentBtn?.addEventListener('click', async (e) => {
        e.stopPropagation();
        audio.playClick();
        linkParentBtn.disabled = true;
        linkParentBtn.textContent = 'Generating...';
        await openLinkToParentFlow();
        linkParentBtn.disabled = false;
        linkParentBtn.textContent = t('link.btn.toAccount');
      });

      card.addEventListener('click', async () => {
        audio.playClick();
        if (s.id) {
          await navigateToGame(s);
        } else {
          await enterOverworld(s);
        }
      });
      listEl.appendChild(card);
    }
  } catch (err) {
    countEl.textContent = 'Offline';
    listEl.innerHTML = `<div class="empty-state">${t('save.serverUnreachable', {
      detail: escapeHtml(err.message),
    })}</div>`;
  }
}

function startTitlePreview() {
  const canvas = $('#title-preview-canvas');
  if (!canvas || !state.sprites) return;
  if (state.titleAnimTimer) clearInterval(state.titleAnimTimer);
  let frame = 0;
  const demoHero = { skin: 'warm_tan', hair: 'spiky', tunic: 'emerald', hat: 'hat_explorer', boots: 'boots_default' };
  const draw = () => {
    state.sprites.drawHeroAndPipPreview(canvas, demoHero, '8bit', 'down', frame);
    frame += 1;
  };
  draw();
  state.titleAnimTimer = setInterval(draw, 320);
}

// ==================== CHARACTER CREATION ====================
function updateCharCreateSummary() {
  const livePyEl = $('#cc-live-python-preview');
  if (livePyEl) {
    livePyEl.textContent = buildHeroForgePython(state.ccAppearance).trimEnd();
  }
}

function syncVisualPickerSelection() {
  const nameInput = $('#cc-name-input');
  if (nameInput && nameInput.value !== state.ccAppearance.name) {
    nameInput.value = state.ccAppearance.name || '';
  }
  document.querySelectorAll('#cc-skin-pills .picker-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === state.ccAppearance.skin);
  });
  document.querySelectorAll('#cc-hair-pills .picker-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === state.ccAppearance.hair);
  });
  document.querySelectorAll('#cc-tunic-pills .picker-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.value === state.ccAppearance.tunic);
  });
}

function setCharCreateMode(advanced) {
  state.ccAdvancedMode = Boolean(advanced);
  const toggleBtn = $('#btn-charcreate-advanced');
  const visualPanel = $('#charcreate-visual-panel');
  const advancedPanel = $('#charcreate-advanced-panel');
  const livePyBox = $('#cc-live-python-box');
  const spellbookBox = $('#charcreate-spellbook-box');
  const pyStatusEl = $('#charcreate-py-status');
  const titleEl = $('#forge-panel-title');

  if (state.ccAdvancedMode) {
    // Sync latest visual selections into the Python editor
    $('#charcreate-code').value = buildHeroForgePython(state.ccAppearance);
    state.ccGutter?.setMarks(new Map());
    visualPanel?.classList.add('hidden');
    livePyBox?.classList.add('hidden');
    advancedPanel?.classList.remove('hidden');
    spellbookBox?.classList.remove('hidden');
    pyStatusEl?.classList.remove('hidden');
    if (toggleBtn) {
      toggleBtn.textContent = t('forge.btn.visualMode');
      toggleBtn.classList.add('active');
      toggleBtn.classList.remove('recommended');
      toggleBtn.setAttribute('aria-pressed', 'true');
    }
    if (titleEl) titleEl.textContent = t('forge.titlePython');
  } else {
    syncVisualPickerSelection();
    syncFamiliaritySelection();
    updateCharCreateSummary();
    advancedPanel?.classList.add('hidden');
    spellbookBox?.classList.add('hidden');
    pyStatusEl?.classList.add('hidden');
    visualPanel?.classList.remove('hidden');
    livePyBox?.classList.remove('hidden');
    if (toggleBtn) {
      toggleBtn.textContent = t('forge.btn.advancedMode');
      toggleBtn.classList.remove('active');
      toggleBtn.setAttribute('aria-pressed', 'false');
    }
    if (titleEl) titleEl.textContent = t('forge.title');
  }
}

function syncFamiliaritySelection() {
  const selected = getFamiliarityOption(state.ccFamiliarity);
  state.ccFamiliarity = selected.id;
  document.querySelectorAll('#cc-familiarity-options .familiarity-card').forEach((btn) => {
    const active = btn.dataset.value === selected.id;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  });
  const summaryEl = $('#cc-familiarity-summary');
  if (summaryEl) {
    summaryEl.textContent = selected.calibrationSummary;
  }
  const toggleBtn = $('#btn-charcreate-advanced');
  if (toggleBtn) {
    toggleBtn.classList.toggle('recommended', selected.id === 'comfortable' && !state.ccAdvancedMode);
  }
}

function buildFamiliarityPicker() {
  const container = $('#cc-familiarity-options');
  if (!container) return;
  container.innerHTML = '';
  for (const level of getFamiliarityLevels()) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'familiarity-card';
    btn.dataset.value = level.id;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', 'false');
    btn.innerHTML = `
      <span class="familiarity-card-title"><span>${escapeHtml(level.badge)}</span><span>${escapeHtml(level.label)}</span></span>
      <span class="familiarity-card-desc">${escapeHtml(level.description)}</span>
    `;
    btn.addEventListener('click', () => {
      audio.playClick();
      state.ccFamiliarity = level.id;
      syncFamiliaritySelection();
    });
    container.appendChild(btn);
  }
  syncFamiliaritySelection();
}

function buildVisualHeroPickers() {
  const cc = state.catalog?.characterCreation;
  if (!cc) return;

  const renderGroup = (containerSel, values, field, swatches = null) => {
    const container = $(containerSel);
    if (!container) return;
    container.innerHTML = '';
    for (const val of values || []) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'picker-pill';
      btn.dataset.value = val;
      if (swatches && swatches[val]) {
        const dot = document.createElement('span');
        dot.className = 'swatch-dot';
        dot.style.background = swatches[val];
        btn.appendChild(dot);
      }
      const label = document.createElement('span');
      label.textContent = formatOptionLabel(val);
      btn.appendChild(label);
      btn.addEventListener('click', () => {
        audio.playClick();
        state.ccAppearance[field] = val;
        syncVisualPickerSelection();
        updateCharCreateSummary();
      });
      container.appendChild(btn);
    }
  };

  renderGroup('#cc-skin-pills', cc.allowedValues.skin, 'skin', SKIN_SWATCHES);
  renderGroup('#cc-hair-pills', cc.allowedValues.hair, 'hair', null);
  renderGroup('#cc-tunic-pills', cc.allowedValues.tunic, 'tunic', TUNIC_SWATCHES);
}

async function createHeroForCurrentAuth(newSavePayload) {
  if (state.me?.mode === 'cloudflare' && state.me?.auth?.role === 'hero') {
    const activeHeroLabel = state.me?.auth?.heroName || t('hero.currentFallback');
    const linked = Boolean(state.me?.auth?.linkedToParent);
    const ok = await state.modals.confirmDialog({
      title: t('newHero.confirmTitle'),
      badge: `Current: ${activeHeroLabel}`,
      message: t('newHero.signOutNote', { hero: activeHeroLabel }),
      subtext: linked
        ? t('newHero.linkedNote', { hero: activeHeroLabel })
        : t('newHero.writeDownNote', { hero: activeHeroLabel }),
      confirmLabel: t('newHero.confirmLabel'),
      confirmClass: 'btn-primary',
      cancelLabel: t('newHero.cancelLabel'),
    });
    if (!ok) {
      return null;
    }
    // A child hero cookie is scoped to one saveId and cannot POST /api/saves.
    // Switch cleanly to Guest Mode so a sibling can start a new adventure locally.
    await logoutSession('hero').catch(() => {});
    state.me = await fetchMe();
    renderAccountIdentityBar();
    renderAdminRealmJump();
    return createGuestSave(newSavePayload);
  }
  if (isGuestMode(state.me)) {
    return createGuestSave(newSavePayload);
  }
  return createSave(newSavePayload);
}

async function launchAdventureFromHeroForge(errorEl) {
  const cleanedName = String(state.ccAppearance.name || '').trim();
  const cleanedNameChars = Array.from(cleanedName).length;
  if (cleanedNameChars < 2 || cleanedNameChars > 24) {
    audio.playError();
    if (errorEl) {
      errorEl.textContent = t('rename.lengthError');
      errorEl.classList.remove('hidden');
    }
    return false;
  }
  if (errorEl) errorEl.classList.add('hidden');

  if (state.ccAnimTimer) {
    clearInterval(state.ccAnimTimer);
    state.ccAnimTimer = null;
  }

  const newSavePayload = createDefaultSaveState(
    cleanedName,
    {
      skin: state.ccAppearance.skin,
      hair: state.ccAppearance.hair,
      tunic: state.ccAppearance.tunic,
    },
    buildPreferencesForFamiliarity(state.ccFamiliarity)
  );
  if (state.me?.isAdmin && state.adminOwnerFilter && state.adminOwnerFilter !== 'all') {
    newSavePayload.ownerEmail = state.adminOwnerFilter;
  }

  try {
    const created = await createHeroForCurrentAuth(newSavePayload);
    if (!created) return false;
    if (created.isGuest) {
      logUsageEvent('guest_hero_created').catch(() => {});
    }
    if (state.ccFamiliarity) {
      logUsageEvent('onboarding_preset', state.ccFamiliarity).catch(() => {});
    }
    audio.playSuccess();
    await navigateToGame(created, { replace: true });
    showToast(t('hero.welcomeNew', { hero: created.heroName }));
    return true;
  } catch (err) {
    audio.playError();
    if (errorEl) {
      errorEl.textContent = t('forge.saveFailed', { detail: err.message });
      errorEl.classList.remove('hidden');
    }
    return false;
  }
}

function buildCharCreateSpellbook() {
  const container = $('#charcreate-spellbook');
  const cc = state.catalog?.characterCreation;
  if (!container || !cc) return;

  const groups = [
    {
      label: 'Functions',
      pills: [
        'set_name("Rowan")',
        'confirm_hero()',
      ],
    },
    {
      label: t('forge.group.skin'),
      pills: (cc.allowedValues.skin || []).map((v) => `preview_skin("${v}")`),
    },
    {
      label: t('forge.group.hair'),
      pills: (cc.allowedValues.hair || []).map((v) => `preview_hair("${v}")`),
    },
    {
      label: t('forge.group.tunic'),
      pills: (cc.allowedValues.tunic || []).map((v) => `preview_tunic("${v}")`),
    },
  ];

  container.innerHTML = '';
  for (const g of groups) {
    const labelEl = document.createElement('div');
    labelEl.className = 'spell-group-label';
    labelEl.textContent = g.label;
    container.appendChild(labelEl);

    for (const pillText of g.pills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'spell-pill';
      btn.textContent = pillText;
      btn.addEventListener('click', () => {
        audio.playClick();
        const codeEl = $('#charcreate-code');
        const fnPrefix = pillText.split('(')[0] + '(';
        const lines = codeEl.value.split('\n');
        const idx = lines.findIndex((l) => l.trim().startsWith(fnPrefix));
        if (idx >= 0) {
          lines[idx] = pillText;
          codeEl.value = lines.join('\n');
        } else {
          // Insert before confirm_hero() if present
          const confirmIdx = lines.findIndex((l) => l.trim().startsWith('confirm_hero('));
          if (confirmIdx >= 0) {
            lines.splice(confirmIdx, 0, pillText);
          } else {
            lines.push(pillText);
          }
          codeEl.value = lines.join('\n');
        }
        state.ccGutter?.setMarks(new Map());
        codeEl.focus();
      });
      container.appendChild(btn);
    }
  }
}

function openCharCreateScreen() {
  const cc = state.catalog.characterCreation;
  state.ccAppearance = {
    name: 'Rowan',
    skin: cc.defaults.skin || 'warm_tan',
    hair: cc.defaults.hair || 'spiky',
    tunic: cc.defaults.tunic || 'emerald',
  };
  state.ccDirIndex = 0;
  state.ccFamiliarity = DEFAULT_FAMILIARITY_ID;
  $('#charcreate-code').value = cc.starterCode || buildHeroForgePython(state.ccAppearance);
  state.ccGutter?.setMarks(new Map());
  $('#cc-visual-error')?.classList.add('hidden');
  setCharCreateMode(false);
  syncVisualPickerSelection();
  syncFamiliaritySelection();
  updateCharCreateSummary();

  const outEl = $('#charcreate-output');
  outEl.className = 'pip-console';
  outEl.innerHTML = `
    <div class="pip-console-header">${t('app.pip-says')}</div>
    <div class="pip-console-body">
      ${t('forge.pipIntro', {
        run: `<strong>${t('app.run-python')}</strong>`,
        confirm: '<code>confirm_hero()</code>',
      })}
    </div>
  `;

  showScreen('screen-charcreate');

  const canvas = $('#charcreate-canvas');
  if (state.ccAnimTimer) clearInterval(state.ccAnimTimer);
  let frame = 0;
  const draw = () => {
    state.sprites.drawHeroAndPipPreview(canvas, state.ccAppearance, '8bit', DIRS[state.ccDirIndex], frame);
    frame += 1;
  };
  draw();
  state.ccAnimTimer = setInterval(draw, 250);
}

async function runCharCreateCode() {
  const codeEl = $('#charcreate-code');
  const runBtn = $('#btn-charcreate-run');
  const outEl = $('#charcreate-output');
  const cc = state.catalog.characterCreation;

  runBtn.disabled = true;
  runBtn.textContent = 'Running...';
  audio.playCodeRun();

  const res = await pyRunner.runCharCreate(codeEl.value, state.ccAppearance, cc.allowedValues);
  runBtn.disabled = false;
  runBtn.textContent = t('forge.btn.runPython');

  if (res.appearance) {
    state.ccAppearance = { ...state.ccAppearance, ...res.appearance };
    syncVisualPickerSelection();
    updateCharCreateSummary();
  }

  if (res.passed) {
    state.ccGutter?.setMarks(new Map());
    audio.playSuccess();
    outEl.className = 'pip-console success';
    outEl.innerHTML = `
      <div class="pip-console-header">${t('app.hero-forged')}</div>
      <div class="pip-console-body">${escapeHtml(res.stdout ? res.stdout.trim() : t('forge.previewUpdated'))}</div>
    `;

    if (res.confirmed) {
      if (state.ccAnimTimer) {
        clearInterval(state.ccAnimTimer);
        state.ccAnimTimer = null;
      }
      const newSavePayload = createDefaultSaveState(
        state.ccAppearance.name || 'Rowan',
        {
          skin: state.ccAppearance.skin,
          hair: state.ccAppearance.hair,
          tunic: state.ccAppearance.tunic,
        },
        buildPreferencesForFamiliarity(state.ccFamiliarity)
      );
      if (state.me?.isAdmin && state.adminOwnerFilter && state.adminOwnerFilter !== 'all') {
        newSavePayload.ownerEmail = state.adminOwnerFilter;
      }
      try {
        const created = await createHeroForCurrentAuth(newSavePayload);
        if (!created) return;
        await navigateToGame(created, { replace: true });
        showToast(t('hero.welcomeNew', { hero: created.heroName }));
      } catch (err) {
        outEl.className = 'pip-console error';
        outEl.innerHTML = `
          <div class="pip-console-header">${t('app.could-not-save-hero')}</div>
          <div class="pip-console-body">${escapeHtml(err.message)}</div>
        `;
      }
    }
  } else {
    if (res.errorLine) {
      const errLn = Number(res.errorLine);
      state.ccGutter?.setMarks(
        new Map([[errLn, { kind: 'hl-error', icon: '⚠️', badge: 'check this line' }]])
      );
      state.ccGutter?.scrollToLine(errLn);
    } else {
      state.ccGutter?.setMarks(new Map());
    }
    audio.playError();
    outEl.className = 'pip-console error';
    outEl.innerHTML = `
      <div class="pip-console-header">${t('app.pip-s-clue')}</div>
      <div class="pip-console-body">${escapeHtml(res.pipMessage)}</div>
    `;
  }
}

/**
 * /api/config always answers in English. Every refresh has to go back through
 * the overlay, or a live content refresh would quietly revert the terminology,
 * concept labels and item names to English in the middle of a session.
 */
async function fetchLocalizedConfig() {
  return localizeConfig(await fetchConfig(), getLocale());
}

// ==================== OVERWORLD ENTRY & REALM LOADING ====================
async function refreshLiveContent() {
  const eraId = state.activeSave?.eraId || state.era?.id || 'era-01-8bit';
  try {
    const [config, era] = await Promise.all([fetchLocalizedConfig(), fetchEra(eraId)]);
    if (config?.game) {
      state.gameConfig = config.game;
      if (config.heroPreferences) {
        state.gameConfig.heroPreferences = config.heroPreferences;
      }
    }
    if (config?.catalog) state.catalog = config.catalog;
    if (era) {
      if (era.status === 'preview' || state.previewEras?.has(era.id)) {
        if (!state.previewEras) state.previewEras = new Map();
        state.previewEras.set(era.id, era);
      } else {
        if (!state.eras) state.eras = new Map();
        state.eras.set(era.id, era);
      }
      state.era = era;
      if (state.activeRealm) {
        const refreshedRealm = (era.realms || []).find((r) => r.id === state.activeRealm.id);
        if (refreshedRealm) state.activeRealm = refreshedRealm;
      }
    }
  } catch (err) {
    console.warn('Live content refresh skipped:', err);
  }
}

async function loadRealm(realmId, spawnOverride = null) {
  const { era: targetEra, realm: foundRealm } = getEraAndRealm(realmId);
  if (targetEra && state.activeSave) {
    state.era = targetEra;
    state.activeSave.eraId = targetEra.id;
    state.activeSave.visualEra = ERA_TO_VISUAL[targetEra.id] || '8bit';
  }
  await refreshLiveContent();
  const realm = getRealm(realmId) || foundRealm;
  if (!realm) return;
  state.activeRealm = realm;
  state.activeSave.realmId = realm.id;
  if (state.lastTelemetryRealmId !== realm.id) {
    state.lastTelemetryRealmId = realm.id;
    logUsageEvent('realm_entered', realm.id).catch(() => {});
  }

  let mapData = state.mapsCache.get(realm.id);
  if (!mapData) {
    mapData = await fetchMap(realm.id);
    state.mapsCache.set(realm.id, mapData);
  }
  state.activeMap = mapData;
  const visualEra = normalizeVisualEra(state.activeSave.visualEra);
  state.world.setEraKey(visualEra);
  state.world.setRealm(realm);
  state.world.loadMap(mapData, state.activeSave, spawnOverride);
  const startX = Math.floor(state.world.hero.x);
  const startY = Math.floor(state.world.hero.y);
  const startRegion = (mapData.regions || []).find(
    (r) => startX >= r.x && startX < r.x + r.width && startY >= r.y && startY < r.y + r.height
  );
  music.setTheme(resolveRegionTheme(startRegion?.id, realm.id), { immediate: true });
  music.setEra(visualEra);
  updateHud();
  if (state.activeSave?.heroName) {
    document.title = t('doc.title.heroRealm', {
      hero: state.activeSave.heroName,
      realm: realm.name,
    });
  }
  showToast(t('realm.entered', { realm: realm.name, era: visualEraLabel(visualEra) }));
  maybeSurfaceRealmActAndIntro(state.era, realm);
}

function maybeSurfaceRealmActAndIntro(era, realm) {
  if (!realm || !state.activeSave) return;
  const save = state.activeSave;
  if (!Array.isArray(save.seenCutscenes)) save.seenCutscenes = [];

  const acts = Array.isArray(era?.acts) ? era.acts : [];
  if (acts.length > 0) {
    const act = acts.find(
      (a) =>
        a &&
        (a.id === realm.actId ||
          (Array.isArray(a.realmNumbers) && a.realmNumbers.includes(realm.number)))
    );
    const isFirstInAct =
      Boolean(act) &&
      (act.realmNumbers?.[0] === realm.number ||
        (era.realms || []).find((r) => r.actId === act.id)?.id === realm.id);
    if (act && isFirstInAct) {
      const actKey = `act:${act.id}`;
      const firstActVisit = !save.seenCutscenes.includes(actKey);
      if (firstActVisit) {
        save.seenCutscenes.push(actKey);
      }
      showActOrStoryBanner({
        kicker: t('cutscene.actKicker', { era: era.name, act: act.number, total: acts.length }),
        title: act.name,
        subtitle: firstActVisit && realm.storyIntro ? `${act.theme} ${realm.storyIntro}` : act.theme,
        durationMs: 3000,
      });
      return;
    }
  }

  const introKey = `intro:${realm.id}`;
  if (realm.storyIntro && !save.seenCutscenes.includes(introKey) && realm.id !== 'realm-01-meadow') {
    save.seenCutscenes.push(introKey);
    showActOrStoryBanner({
      kicker: `📖 ${realm.name}`,
      title: realm.dragon?.name ? `Guardian: ${realm.dragon.name}` : realm.name,
      subtitle: realm.storyIntro,
      durationMs: 3000,
    });
  }
}

async function openVictoryHallOfFame() {
  const save = state.activeSave;
  if (!save || !state.modals) return;
  const stats = computeHallOfFameStats(save);
  state.modals.openVictoryHallOfFameModal({
    save,
    stats,
    cutscenes: Object.values(getStoryCutscenes()),
    eras: getAllLoadedEras(),
    onReplayCutscene: async (csId) => {
      await runStoryCutsceneById(csId, { markSeen: false });
      await openVictoryHallOfFame();
    },
    onOpenWorkshop: () => openWorkshop(),
    onTravelRealm: async (targetRealmId) => {
      await loadRealm(targetRealmId, null);
      await persistSave();
    },
  });
}

async function triggerVictoryFinale() {
  const save = state.activeSave;
  if (!save) return;
  audio.playDragonRescue();
  if (!Array.isArray(save.seenCutscenes)) save.seenCutscenes = [];
  if (!save.seenCutscenes.includes('victory-64bit')) {
    save.seenCutscenes.push('victory-64bit');
    await persistSave();
  }
  await runStoryCutsceneById('victory-64bit', { markSeen: false });
  await openVictoryHallOfFame();
}

const RETIRED_REALMS = {
  'realm-64-03-observatory': 'realm-64-07-mesh',
  'realm-64-06-atelier': 'realm-64-07-mesh',
};

async function enterOverworld(save) {
  if (state.titleAnimTimer) {
    clearInterval(state.titleAnimTimer);
    state.titleAnimTimer = null;
  }
  state.activeSave = save;
  showScreen('screen-game');
  state.world.setPaused(false);

  // Two 64-Bit realms were parked for a later era. A hero standing in one of them would
  // otherwise fall all the way back to the first realm of the game, so send them to the first
  // 64-Bit realm of the new run instead. Their solved trials are keyed on trial ids and keep.
  const savedRealmId = RETIRED_REALMS[save.realmId] || save.realmId;
  const targetRealm = savedRealmId && getRealm(savedRealmId) ? savedRealmId : 'realm-01-meadow';
  const spawnOverride =
    save.position && save.position.realmId === targetRealm
      ? { x: save.position.x, y: save.position.y }
      : null;

  try {
    await loadRealm(targetRealm, spawnOverride);
  } catch (err) {
    console.warn(`Could not load map for ${targetRealm}, falling back to realm-01-meadow:`, err);
    await loadRealm('realm-01-meadow', null);
  }

  // Play the Opening Story Cutscene once for new heroes entering Whispering Meadow
  if (targetRealm === 'realm-01-meadow' && !(save.seenCutscenes || []).includes('opening')) {
    await runStoryCutsceneById('opening', { markSeen: true });
    if (state.activeRealm?.storyIntro) {
      showActOrStoryBanner({
        kicker: `📖 ${state.activeRealm.name}`,
        title: `Guardian: ${state.activeRealm.dragon?.name || 'Spark'}`,
        subtitle: state.activeRealm.storyIntro,
        durationMs: 3200,
      });
    }
  }
}

// ==================== ENTITY INTERACTIONS ====================
let interactionInFlight = false;

async function handleEntityInteract(entity) {
  if (!entity || interactionInFlight || isCutsceneActive() || isDragonFreedomActive()) return;
  const modalOpen = !$('#modal-backdrop')?.classList.contains('hidden');
  if (modalOpen) return;

  interactionInFlight = true;
  try {
    await handleEntityInteractInner(entity);
  } finally {
    interactionInFlight = false;
  }
}

async function handleEntityInteractInner(entity) {
  const save = state.activeSave;
  if (!save) return;
  const eraKey = normalizeVisualEra(save.visualEra);
  const completed = getSolvedTrialsSet(save);
  const rescued = new Set(save.rescuedDragons || []);

  if (entity.type === 'npc') {
    const npc = getNpc(entity.refId);
    if (entity.refId === 'elder-ada') {
      const realm = state.activeRealm;
      const realmTrials = getCoreTrials(realm);
      const solvedCount = realmTrials.filter((t) => completed.has(t.id)).length;
      const nextTrial = realmTrials.find((t) => !completed.has(t.id));
      const dragon = realm?.dragon;
      const dragonFree = Boolean(dragon && rescued.has(dragon.id));
      const isSanctumFinale = realm?.id === 'realm-64-04-sanctum';
      let msg = realm?.storyIntro || npc.personality;
      let extraAction = null;
      if (dragonFree && isSanctumFinale) {
        msg = t('npc.finaleAllBits', { hero: save.heroName, dragon: dragon.name });
        extraAction = {
          label: t('portal.victoryHall'),
          onClick: () => triggerVictoryFinale(),
        };
      } else if (dragonFree) {
        const freedBits = bitLabel(realm);
        msg = freedBits
          ? t('npc.dragonFreedBits', {
              hero: save.heroName,
              dragon: dragon.name,
              bits: freedBits,
              outro: realm?.storyOutro || '',
            })
          : t('npc.dragonFreed', {
              hero: save.heroName,
              dragon: dragon.name,
              outro: realm?.storyOutro || '',
            });
      } else if (solvedCount > 0 && nextTrial) {
        const introPrefix = realm?.storyIntro ? `${realm.storyIntro} ` : '';
        msg = t('npc.progress', {
          intro: introPrefix,
          solved: solvedCount,
          total: realmTrials.length,
          realm: realm?.name,
          hero: save.heroName,
          title: nextTrial.title,
        });
      } else if (solvedCount >= realmTrials.length && realmTrials.length > 0 && dragon) {
        msg = t('npc.allSolved', {
          total: realmTrials.length,
          hero: save.heroName,
          dragon: dragon.name,
        });
      }
      state.modals.openNpcDialogue({ npc, spriteKey: entity.spriteKey, message: msg, eraKey, extraAction });
    } else if (entity.refId === 'bram') {
      const charismaLine =
        save.stats?.charisma > 0
          ? t('bram.charismaLine', { hero: save.heroName })
          : '';
      state.modals.openNpcDialogue({
        npc,
        spriteKey: entity.spriteKey,
        message: t('bram.intro', { charisma: charismaLine }),
        eraKey,
        extraAction: {
          label: t('portal.workshop'),
          onClick: () => openWorkshop(),
        },
      });
    } else {
      state.modals.openNpcDialogue({ npc, spriteKey: entity.spriteKey, message: npc.personality, eraKey });
    }
    return;
  }

  if (entity.type === 'workshop') {
    openWorkshop();
    return;
  }

  if (entity.type === 'chest') {
    const opened = new Set(save.openedChests || []);
    if (opened.has(entity.id)) {
      showToast(t('chest.alreadyEmpty'));
      audio.playClick();
      return;
    }
    const reward = Number(entity.shardReward) || 15;
    save.openedChests.push(entity.id);
    save.byteShards += reward;
    updateHud();
    await persistSave();
    state.modals.openChestModal({
      label: entity.label,
      shardReward: reward,
      totalShards: save.byteShards,
    });
    return;
  }

  if (entity.type === 'easter_egg') {
    if (!Array.isArray(save.foundEasterEggs)) save.foundEasterEggs = [];
    const alreadyFound = save.foundEasterEggs.includes(entity.id);
    const reward = Number(entity.shardReward) || 15;
    if (!alreadyFound) {
      save.foundEasterEggs.push(entity.id);
      save.byteShards += reward;
      updateHud();
      await persistSave();
    }
    const secrets = getSecretsStats(save);
    state.modals.openEasterEggModal({
      entity,
      alreadyFound,
      shardReward: reward,
      totalEggs: secrets.foundEggsCount,
      bonusHints: secrets.bonusHints,
    });
    return;
  }

  if (entity.type === 'trial' || entity.type === 'bonus_trial' || entity.type === 'skill_rune') {
    if (entity.type === 'skill_rune' && !isSkillRuneUnlocked(entity, completed)) {
      const source = getTrial(entity.requiredTrialId)?.trial;
      audio.playError();
      showToast(t('rune.pipSolveFirst', { trial: source?.title || t('trial.earlierFallback') }));
      return;
    }
    if (
      entity.type === 'trial' &&
      !completed.has(entity.refId) &&
      isBossLockedBySkillRunes(state.activeRealm, entity.refId, completed)
    ) {
      const needed = getSkillRuneStatus(state.activeRealm, completed).needed;
      audio.playError();
      showToast(t('rune.pipNeedRunes', { need: describeSkillRuneNeed(needed) }));
      return;
    }
    if (entity.type === 'bonus_trial') {
      const lockInfo = getBonusLockInfo(entity, save, state.activeRealm);
      if (lockInfo.locked) {
        audio.playError();
        showToast(`🔒 Pip: ${lockInfo.reason}`);
        return;
      }
    }
    if (entity.requiredTrialId && !completed.has(entity.requiredTrialId)) {
      audio.playError();
      showToast(t('gate.solveEarlierTrial'));
      return;
    }
    const { trial, realm } = getTrial(entity.refId);
    if (!trial) {
      showToast(t('trial.notFound', { id: entity.refId }));
      return;
    }
    const alreadySolved = completed.has(trial.id);
    const isBossTrial = Boolean(
      (realm?.cutscenes?.bossTrialId && realm.cutscenes.bossTrialId === trial.id) ||
        trial.trialType === 'boss_battle'
    );

    // Pre-Boss Cut-Scene trigger (once per Realm when facing an unsolved Boss Trial)
    const preBossBeats = realm?.cutscenes?.preBoss;
    const preBossKey = `${realm.id}:preBoss`;
    if (
      !alreadySolved &&
      isBossTrial &&
      Array.isArray(preBossBeats) &&
      preBossBeats.length > 0 &&
      !(save.seenCutscenes || []).includes(preBossKey)
    ) {
      if (!Array.isArray(save.seenCutscenes)) save.seenCutscenes = [];
      save.seenCutscenes.push(preBossKey);
      state.world.setPaused(true);
      music.setTheme('bossIntro', { debounce: false });
      audio.playBossIntro();
      await playCutscene({
        id: preBossKey,
        title: t('boss.encounterTitle'),
        subtitle: t('cutscene.realmTrialSubtitle', { realm: realm.name, trial: trial.title }),
        beats: preBossBeats,
        save,
        sprites: state.sprites,
        eraKey,
        realmId: realm.id,
        finalButtonLabel: t('boss.btn.face'),
      });
      await persistSave();
    }

    const hasBridgeUnlock = (entity.dynamicTiles || []).some((d) => d.tileWhenUnlocked === 'bridge_wood');
    const hasGateUnlock = (entity.dynamicTiles || []).some((d) => d.tileWhenUnlocked === 'mossy_gate_open');
    const unlockNote = hasBridgeUnlock
      ? t('gate.bridgeRepaired')
      : hasGateUnlock
        ? t('gate.gateOpened')
        : null;

    const secretsStats = getSecretsStats(save);
    state.modals.openTrialModal({
      trial,
      realm,
      era: state.era,
      gameConfig: state.gameConfig,
      catalog: state.catalog,
      save,
      alreadySolved,
      isBossTrial,
      onClose: isBossTrial ? () => restoreOverworldMusic() : null,
      unlockNote,
      bonusHints: secretsStats.bonusHints,
      onEquipKitReward: async (kit) => {
        const resolved = resolveBonusKitEquip(kit);
        if (resolved?.slot && resolved?.value) {
          save.appearance[resolved.slot] = resolved.value;
          if (resolved.relicLabel) {
            if (!save.stats || typeof save.stats !== 'object') {
              save.stats = { charisma: 0, courage: 0, arrows: 0, potions: 0, customItems: [] };
            }
            if (!Array.isArray(save.stats.customItems)) save.stats.customItems = [];
            if (
              save.stats.customItems.length < 20 &&
              !save.stats.customItems.includes(resolved.relicLabel)
            ) {
              save.stats.customItems.push(resolved.relicLabel);
            }
          }
          state.world.setSave(save);
          updateHud();
          showToast(`✨ Equipped ${kit.name}!`);
          await persistSave();
        }
      },
      savedDraft: alreadySolved ? null : getTrialDraft(save, trial.id),
      onDraftChange: (code) => updateTrialDraft(save, trial.id, code, { immediatePersist: false }),
      onDraftFlush: (code) => updateTrialDraft(save, trial.id, code, { immediatePersist: true }),
      onDraftClear: (opts) => clearTrialDraft(save, trial.id, opts),
      onAttempt: (attempt) => {
        if (isActiveSaveGuest(save)) {
          const isPractice = Boolean(attempt?.isPractice);
          if (isPractice) return;
          const guestKey = `pyria_guest_trial_seen:${save.id}`;
          let seen = { attempted: [], solved: [] };
          try {
            const raw = window.localStorage?.getItem(guestKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && typeof parsed === 'object') {
                seen = {
                  attempted: Array.isArray(parsed.attempted) ? parsed.attempted : [],
                  solved: Array.isArray(parsed.solved) ? parsed.solved : [],
                };
              }
            }
          } catch {
            // ignore storage errors
          }
          const solvedInSave = getSolvedTrialsSet(save).has(attempt.trialId);
          const isFirstAttempt = !solvedInSave && !seen.attempted.includes(attempt.trialId);
          const isFirstSolve =
            Boolean(attempt.passed) && !solvedInSave && !seen.solved.includes(attempt.trialId);
          if (isFirstAttempt) seen.attempted.push(attempt.trialId);
          if (isFirstSolve) seen.solved.push(attempt.trialId);
          try {
            window.localStorage?.setItem(guestKey, JSON.stringify(seen));
          } catch {
            // ignore storage errors
          }
          logGuestTrialAttempt({
            trialId: attempt.trialId,
            passed: attempt.passed,
            hintsUsed: attempt.hintsUsed,
            difficultyMode: attempt.difficultyMode,
            isPractice: false,
            errorType: attempt.errorType,
            isFirstAttempt,
            isFirstSolve,
          }).catch(() => {});
          return;
        }
        logAttempt(save.id, attempt).catch((err) => {
          console.warn('Attempt log failed:', err);
          if (state.me?.mode === 'cloudflare' && (err?.status === 401 || err?.status === 403)) {
            handleHeroSessionExpired(state.activeSave);
          }
        });
      },
      onSolved: async (solvedTrial) => {
        const solvedSet = getSolvedTrialsSet(save);
        const isFirstSolve = !solvedSet.has(solvedTrial.id);
        if (isFirstSolve) {
          solvedSet.add(solvedTrial.id);
          save.solvedTrials = [...solvedSet];
          save.completedTrials = [...solvedSet];
          save.byteShards += Number(solvedTrial.shardReward) || 0;
          if (solvedTrial.isBonus) {
            audio.playSecretFound();
            const kit = solvedTrial.bonusKitReward;
            if (kit?.unlockId) {
              if (!Array.isArray(save.ownedUnlockIds)) save.ownedUnlockIds = [];
              if (!save.ownedUnlockIds.includes(kit.unlockId)) {
                save.ownedUnlockIds.push(kit.unlockId);
              }
            }
            if (kit?.spellName) {
              if (!Array.isArray(save.unlockedSpells)) save.unlockedSpells = [];
              if (!save.unlockedSpells.includes(kit.spellName)) {
                save.unlockedSpells.push(kit.spellName);
              }
            }
            showToast(t('trial.toast.bonusComplete', { shards: solvedTrial.shardReward }));
          } else {
            showToast(t('trial.toast.complete', { shards: solvedTrial.shardReward }));
          }
        } else {
          showToast(t('trial.toast.practicePassed', { title: solvedTrial.title }));
        }
        state.world.setSave(save);
        await refreshLiveContent();
        updateHud();
        await persistSave();
      },
    });
    return;
  }

  if (entity.type === 'vault') {
    if (entity.requiredTrialId && !completed.has(entity.requiredTrialId)) {
      audio.playError();
      showToast(t('vault.unlockFirst'));
      return;
    }
    const realm = state.activeRealm;
    const alreadyRescued = rescued.has(entity.refId);
    const postBossBeats = realm?.cutscenes?.postBoss;
    const bits = bitLabel(realm);
    const dragonName = realm?.dragon?.name || t('dragon.fallbackName');
    const dragonTitle = realm?.dragon?.title || t('dragon.fallbackTitle');
    const upgradeNote = realm?.miniVisualUpgrade || t('portal.unlocked');
    const isFinalRealm = realm?.id === 'realm-64-04-sanctum';

    // On the first rescue of a Realm's Dragon: the freedom animation (the vault
    // cracking open and the dragon flying out), then the Post-Boss Cut-Scene,
    // then the Dragon Rescue Modal so dragon.rescueDialogue and realm.storyOutro
    // are always surfaced!
    if (!alreadyRescued) {
      state.world.setPaused(true);
      music.setTheme('dragonFreed', { debounce: false });
      await playDragonFreedom({
        dragonName,
        element: realm?.dragon?.element || 'Starlight',
        spriteKey: entity.spriteKey,
        eraKey,
        sprites: state.sprites,
        realmName: realm?.name || '',
      });
    }

    if (!alreadyRescued && Array.isArray(postBossBeats) && postBossBeats.length > 0) {
      state.world.setPaused(true);

      await playCutscene({
        id: `${realm.id}:postBoss`,
        title: bits
          ? t('cutscene.bitsRestored', { bits: bits.toUpperCase() })
          : t('cutscene.worldUpgradeRestored'),
        subtitle: `${dragonName}: ${dragonTitle}`,
        beats: postBossBeats,
        save,
        sprites: state.sprites,
        eraKey,
        realmId: realm.id,
        finalButtonLabel: t('dragon.btn.hear'),
      });

      if (!save.rescuedDragons.includes(entity.refId)) {
        save.rescuedDragons.push(entity.refId);
      }
      const postBossKey = `${realm.id}:postBoss`;
      if (!Array.isArray(save.seenCutscenes)) save.seenCutscenes = [];
      if (!save.seenCutscenes.includes(postBossKey)) {
        save.seenCutscenes.push(postBossKey);
      }
      await refreshLiveContent();
      updateHud();
      await persistSave();
    }

    state.modals.openDragonRescueModal({
      realm: state.activeRealm || realm,
      spriteKey: entity.spriteKey,
      eraKey,
      alreadyRescued,
      bitsText: bits,
      isFinalRealm,
      onClose: !alreadyRescued ? () => restoreOverworldMusic() : null,
      onConfirm: async () => {
        if (!save.rescuedDragons.includes(entity.refId)) {
          save.rescuedDragons.push(entity.refId);
          await refreshLiveContent();
          updateHud();
          await persistSave();
        }
        if (!alreadyRescued) {
          showToast(
            bits
              ? t('rescue.toast.bits', { bits, dragon: dragonName, note: upgradeNote })
              : t('rescue.toast.dragon', { dragon: dragonName, note: upgradeNote })
          );
          maybeShowGuestCloudNudge(save);
        }
      },
    });
    return;
  }

  if (entity.type === 'portal') {
    if (entity.requiredTrialId && !completed.has(entity.requiredTrialId)) {
      audio.playError();
      showToast(t('portal.completeTrials'));
      return;
    }

    const currentRealm = state.activeRealm;
    const isVictoryPortal = entity.refId === 'victory-64bit';
    const goingBack = isBackwardPortal(entity);
    const isForwardPortal =
      isVictoryPortal ||
      (!goingBack && Boolean(entity.requiredTrialId));

    if (isForwardPortal && currentRealm?.dragon?.id && !rescued.has(currentRealm.dragon.id)) {
      audio.playError();
      showToast(t('vault.rescueFirst', { dragon: currentRealm.dragon.name }));
      return;
    }

    if (
      isVictoryPortal ||
      (isForwardPortal &&
        currentRealm?.id === 'realm-64-04-sanctum' &&
        currentRealm?.dragon?.id &&
        rescued.has(currentRealm.dragon.id))
    ) {
      audio.playPortal();
      await triggerVictoryFinale();
      return;
    }

    const targetRealm = getRealm(entity.refId);
    const targetRealmId = entity.refId;
    try {
      let mapData = state.mapsCache.get(targetRealmId);
      if (!mapData) {
        mapData = await fetchMap(targetRealmId);
        state.mapsCache.set(targetRealmId, mapData);
      }
      const spawnOverride = goingBack
        ? resolvePortalArrivalSpawn(mapData, currentRealm?.id)
        : null;
      audio.playPortal();
      const prevEraId = state.activeSave?.eraId;
      await loadRealm(targetRealmId, spawnOverride);
      await persistSave();
      const newEraId = state.activeSave?.eraId;
      if (prevEraId && newEraId && prevEraId !== newEraId) {
        const eraCsMap = {
          'era-02-16bit': 'era-transition-16bit',
          'era-03-32bit': 'era-transition-32bit',
          'era-04-64bit': 'era-transition-64bit',
        };
        const csId = eraCsMap[newEraId];
        if (csId && !(state.activeSave.seenCutscenes || []).includes(csId)) {
          await runStoryCutsceneById(csId, { markSeen: true });
        }
      }
    } catch {
      if (
        currentRealm?.id === 'realm-64-04-sanctum' &&
        currentRealm?.dragon?.id &&
        rescued.has(currentRealm.dragon.id)
      ) {
        await triggerVictoryFinale();
        return;
      }
      audio.playDragonRescue();
      const nextRealmName = targetRealm?.name || t('realm.nextFallback');
      state.modals.openNpcDialogue({
        npc: getNpc('elder-ada'),
        spriteKey: 'elder_ada',
        eraKey,
        message: t('chapter.complete', {
          hero: save.heroName,
          realm: currentRealm?.name || t('realm.thisFallback'),
          dragons: save.rescuedDragons.length,
          next: nextRealmName,
        }),
        extraAction: {
          label: t('portal.returnToMeadow'),
          onClick: async () => {
            audio.playPortal();
            await loadRealm('realm-01-meadow');
            await persistSave();
          },
        },
      });
    }
  }
}

function openWorkshop() {
  const save = state.activeSave;
  if (!save) return;
  const eraKey = normalizeVisualEra(save.visualEra);
  const { unlockedRealmIds, realmNamesById } = computeWorkshopRealmProgression(save);
  state.modals.openWorkshopModal({
    catalog: state.catalog,
    save,
    eraKey,
    unlockedRealmIds,
    realmNamesById,
    onSaveUpdated: async (updated) => {
      state.activeSave.appearance = updated.appearance;
      state.activeSave.stats = updated.stats;
      state.activeSave.ownedUnlockIds = updated.ownedUnlockIds;
      state.activeSave.byteShards = updated.byteShards;
      state.world.setSave(state.activeSave);
      updateHud();
      await persistSave();
    },
  });
}

// ==================== FORMAL NAVIGATION & GAME MENU ====================
async function resolveSaveById(saveId) {
  if (!saveId) return null;

  const isGuestId = String(saveId).startsWith('guest-');
  if (isGuestId) {
    const local = getGuestSave(saveId);
    if (local) return local;
  } else {
    try {
      const remote = await getSave(saveId);
      if (remote) return remote;
    } catch (err) {
      // Fall back to pending save or local guest save if applicable
      console.warn(`Could not fetch save ${saveId} from server:`, err);
    }
  }

  if (state.pendingSaveForRoute && state.pendingSaveForRoute.id === saveId) {
    return state.pendingSaveForRoute;
  }

  return getGuestSave(saveId);
}

async function navigateToGame(save, { replace = false } = {}) {
  if (!save) return;
  if (!save.id || !state.router) {
    await enterOverworld(save);
    return;
  }
  state.pendingSaveForRoute = save;
  await state.router.navigate({ name: 'game', saveId: save.id }, { replace });
}

async function returnToTitle() {
  if (state.modals?.isOpen()) {
    state.modals.close();
  }
  if (state.activeSave) {
    await persistSave();
  }
  if (state.router) {
    await state.router.navigate({ name: 'title' });
  } else {
    showScreen('screen-title');
    startTitlePreview();
    await refreshSavesList();
  }
}

async function handleRoute(ctx) {
  const { route, isCurrent } = ctx;

  // Cleanly tear down active screen state when navigating away
  if (route.name !== 'game') {
    if (state.modals?.isOpen()) {
      state.modals.close();
    }
    if ($('#screen-game')?.classList.contains('active') && state.activeSave) {
      await persistSave();
      if (!isCurrent()) return;
    }
  }
  if (route.name !== 'charcreate' && state.ccAnimTimer) {
    clearInterval(state.ccAnimTimer);
    state.ccAnimTimer = null;
  }

  if (route.name === 'title') {
    document.title = t('doc.title.game');
    showScreen('screen-title');
    startTitlePreview();
    await refreshSavesList();
    return;
  }

  if (route.name === 'charcreate') {
    document.title = t('doc.title.forge');
    openCharCreateScreen();
    return;
  }

  if (route.name === 'game') {
    const saveId = route.saveId;
    const preloaded =
      state.pendingSaveForRoute && state.pendingSaveForRoute.id === saveId
        ? state.pendingSaveForRoute
        : null;
    state.pendingSaveForRoute = null;

    // If already playing this exact save and screen is active, no need to reload
    if (
      state.activeSave &&
      state.activeSave.id === saveId &&
      $('#screen-game')?.classList.contains('active')
    ) {
      return;
    }

    let save = null;
    if (preloaded && preloaded.isGuest) {
      save = getGuestSave(saveId) || preloaded;
    } else if (preloaded && ctx.source === 'replace') {
      // Newly forged hero — already fresh from POST /api/saves
      save = preloaded;
    } else {
      // Always fetch latest server state when loading from Save Picker, refresh, or browser history
      save = await resolveSaveById(saveId);
      if (!save && preloaded) save = preloaded;
    }

    if (!isCurrent()) return;

    if (!save) {
      await state.router.navigate({ name: 'title' }, { replace: true });
      showToast(t('save.loadFailed'));
      return;
    }

    document.title = t('doc.title.hero', { hero: save.heroName || t('hero.defaultName') });
    await enterOverworld(save);
  }
}

function openGameMenu() {
  if (!state.activeSave || !state.modals) return;
  audio.playClick();
  const eraKey = normalizeVisualEra(state.activeSave.visualEra);
  state.modals.openGameMenuModal({
    save: state.activeSave,
    realm: state.activeRealm,
    eraLabel: visualEraLabel(eraKey),
    isGuestCloudflare: state.me?.mode === 'cloudflare' && isActiveSaveGuest(state.activeSave),
    musicEnabled: music.isEnabled(),
    muted: audio.isMuted(),
    onOpenWorkshop: () => openWorkshop(),
    onSaveNow: async () => {
      await persistSave();
      showToast(t('save.saved'));
    },
    onReturnToTitle: async () => {
      await returnToTitle();
    },
    onToggleMusic: () => {
      music.toggle();
      audio.playClick();
      syncMusicButtons();
      return music.isEnabled();
    },
    onToggleMute: () => {
      audio.toggleMute();
      updateHud();
      return audio.isMuted();
    },
    onGetHeroCode: async () => {
      if (!state.activeSave || heroCodeUpgradeInFlight) return;
      await persistSave();
      await upgradeGuestSaveToHeroCode(state.activeSave);
    },
    language: { current: getLocale(), supported: SUPPORTED_LOCALES, labels: LOCALE_LABELS },
    onChangeLanguage: (locale) => changeLanguage(locale),
  });
}

// ==================== WIRE UI EVENTS ====================
function wireControls() {
  // Title
  $('#btn-new-adventure').addEventListener('click', () => {
    audio.playClick();
    state.router.navigate({ name: 'charcreate' });
  });

  $('#btn-enter-hero-code')?.addEventListener('click', () => {
    audio.playClick();
    openEnterHeroCodeFlow();
  });

  $('#btn-hero-link-parent')?.addEventListener('click', async () => {
    const btn = $('#btn-hero-link-parent');
    audio.playClick();
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Generating...';
    }
    try {
      await openLinkToParentFlow();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = t('link.btn.account');
      }
    }
  });

  $('#btn-account-signout')?.addEventListener('click', async () => {
    const btn = $('#btn-account-signout');
    audio.playClick();
    if (btn) {
      btn.disabled = true;
      btn.textContent = t('account.btn.signingOut');
    }
    try {
      await logoutSession('parent');
    } catch (err) {
      console.warn('Account sign out warning:', err);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = t('account.btn.signOut');
      }
    }
    const [freshMe, freshConfig] = await Promise.all([
      fetchMe(),
      fetchLocalizedConfig().catch(() => null),
    ]);
    state.me = freshMe;
    if (freshConfig?.game) {
      state.gameConfig = freshConfig.game;
      if (freshConfig.heroPreferences) {
        state.gameConfig.heroPreferences = freshConfig.heroPreferences;
      }
    }
    renderAccountIdentityBar();
    renderAdminRealmJump();
    await refreshSavesList();
    showToast(t('account.signedOut'));
  });

  $('#btn-hero-signout')?.addEventListener('click', async () => {
    audio.playClick();
    const activeHeroLabel = state.me?.auth?.heroName || t('hero.currentFallback');
    const linked = Boolean(state.me?.auth?.linkedToParent);
    const ok = await state.modals.confirmDialog({
      title: t('hero.switchTitle'),
      badge: t('account.signedInAs', { hero: activeHeroLabel }),
      message: t('account.signOutQuestion', { hero: activeHeroLabel }),
      subtext: linked
        ? t('account.signOutLinked', { hero: activeHeroLabel })
        : t('account.signOutWriteDown', { hero: activeHeroLabel }),
      confirmLabel: t('hero.switchConfirm'),
      confirmClass: 'btn-sky',
      cancelLabel: t('hero.switchCancel'),
    });
    if (!ok) {
      return;
    }
    try {
      await logoutSession('hero');
    } catch (err) {
      console.warn('Hero sign out warning:', err);
    }
    state.me = await fetchMe();
    renderAccountIdentityBar();
    renderAdminRealmJump();
    await refreshSavesList();
    showToast(t('hero.switchedToGuest'));
  });

  $('#admin-account-select')?.addEventListener('change', async (e) => {
    state.adminOwnerFilter = e.target.value || 'all';
    sessionStorage.setItem(ADMIN_OWNER_STORAGE_KEY, state.adminOwnerFilter);
    audio.playClick();
    await refreshSavesList();
  });

  // Character Creation
  $('#btn-charcreate-back').addEventListener('click', async () => {
    audio.playClick();
    await state.router.navigate({ name: 'title' });
  });

  $('#btn-preview-turn').addEventListener('click', () => {
    state.ccDirIndex = (state.ccDirIndex + 1) % DIRS.length;
    audio.playClick();
  });

  $('#btn-charcreate-advanced').addEventListener('click', () => {
    audio.playClick();
    setCharCreateMode(!state.ccAdvancedMode);
  });

  $('#cc-name-input').addEventListener('input', (e) => {
    state.ccAppearance.name = e.target.value;
    $('#cc-visual-error')?.classList.add('hidden');
    updateCharCreateSummary();
  });

  $('#cc-name-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      $('#btn-charcreate-start')?.click();
    }
  });

  $('#btn-charcreate-start').addEventListener('click', async () => {
    const startBtn = $('#btn-charcreate-start');
    startBtn.disabled = true;
    startBtn.textContent = t('start.btn.starting');
    const ok = await launchAdventureFromHeroForge($('#cc-visual-error'));
    if (!ok) {
      startBtn.disabled = false;
      startBtn.textContent = t('start.btn.start');
    } else {
      startBtn.disabled = false;
      startBtn.textContent = t('start.btn.start');
    }
  });

  const ccCodeEl = $('#charcreate-code');
  const ccQuickKeysEl = $('#charcreate-quick-keys');
  if (ccQuickKeysEl && ccCodeEl) {
    ccQuickKeysEl.innerHTML = HERO_FORGE_QUICK_KEYS.map(
      (k, idx) =>
        `<button type="button" class="py-qk-btn" data-qk-idx="${idx}">${escapeHtml(k.label)}</button>`
    ).join('');
    wireQuickKeysBar(ccQuickKeysEl, ccCodeEl, HERO_FORGE_QUICK_KEYS);
  }
  state.ccGutter = attachCodeGutter(
    ccCodeEl,
    $('#charcreate-code-gutter'),
    $('#charcreate-code-highlights')
  );
  ccCodeEl.addEventListener('input', () => state.ccGutter?.setMarks(new Map()));
  $('#btn-charcreate-run').addEventListener('click', runCharCreateCode);
  $('#btn-charcreate-reset').addEventListener('click', () => {
    ccCodeEl.value = state.catalog?.characterCreation?.starterCode || '';
    state.ccGutter?.setMarks(new Map());
    audio.playClick();
  });
  attachCodeEditorKeys(ccCodeEl, runCharCreateCode);
  attachAutocomplete(ccCodeEl, () => buildCharCreateSuggestions(state.catalog));

  // HUD
  $('#btn-hud-rename')?.addEventListener('click', () => {
    if (!state.activeSave) return;
    openRenameHeroFlow(state.activeSave);
  });
  $('#hud-admin-realm-jump')?.addEventListener('change', async (e) => {
    const targetRealmId = e.target.value;
    e.target.blur();
    if (!state.me?.isAdmin || !state.activeSave || !targetRealmId) return;
    if (targetRealmId === state.activeRealm?.id) return;
    try {
      audio.playPortal();
      await loadRealm(targetRealmId, null);
      await persistSave();
    } catch (err) {
      audio.playError();
      showToast(t('admin.jumpFailed', { detail: err.message }));
    }
  });
  $('#hud-admin-cutscene-preview')?.addEventListener('change', async (e) => {
    const csId = e.target.value;
    e.target.value = '';
    e.target.blur();
    if (!state.me?.isAdmin || !csId) return;
    await runStoryCutsceneById(csId, { markSeen: false });
  });
  $('#btn-hud-hero-code')?.addEventListener('click', async () => {
    const btn = $('#btn-hud-hero-code');
    if (!state.activeSave || heroCodeUpgradeInFlight) return;
    audio.playClick();
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Creating...';
    }
    try {
      await persistSave();
      await upgradeGuestSaveToHeroCode(state.activeSave);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = t('cloud.btn.save');
      }
    }
  });
  $('#btn-hud-workshop').addEventListener('click', () => openWorkshop());

  for (const sel of ['#btn-hud-music', '#btn-title-music', '#btn-charcreate-music']) {
    $(sel)?.addEventListener('click', () => {
      music.toggle();
      audio.playClick();
      syncMusicButtons();
    });
  }
  music.onChange(() => syncMusicButtons());
  syncMusicButtons();

  $('#btn-hud-mute').addEventListener('click', () => {
    audio.toggleMute();
    updateHud();
  });

  $('#btn-hud-title')?.addEventListener('click', async () => {
    audio.playClick();
    await returnToTitle();
  });

  $('#btn-hud-menu').addEventListener('click', () => {
    openGameMenu();
  });

  $('#btn-hud-autopath')?.addEventListener('click', () => {
    if (!state.world) return;
    if (state.world.autoPath) {
      state.world.cancelAutoPath();
      audio.playClick();
      return;
    }
    const res = state.world.startAutoPathToNextObjective();
    if (!res.ok) {
      audio.playError();
      if (res.reason === 'blocked') {
        showToast(t('nav.pathBlocked'));
      } else {
        showToast(t('nav.noObjectives'));
      }
    } else if (res.arrived) {
      showToast(t('nav.alreadyAtObjective', { label: res.entity?.label || t('nav.objectiveFallback') }));
    } else {
      showToast(t('nav.walkingTo', { label: res.entity?.label || t('nav.nextTrialFallback') }));
    }
  });

  // Escape opens the Game Menu when in the overworld with no modal or cutscene active
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (!$('#screen-game')?.classList.contains('active')) return;
    if (state.modals?.isOpen()) return;
    if (document.querySelector('.cutscene-overlay')) return;
    e.preventDefault();
    openGameMenu();
  });

  // Persist current hero position on refresh / tab hide so reloading resumes right where you stood
  window.addEventListener('pagehide', persistPositionOnPageHide);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      persistPositionOnPageHide();
    }
  });

  // Prevent iPadOS Safari text selection across the overworld screen (never blocking inputs/textareas)
  $('#screen-game')?.addEventListener('selectstart', (e) => {
    const tag = e.target?.tagName;
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
      e.preventDefault();
    }
  });

  // Interact prompt + circular touch Interact button (multi-touch safe with passive: false)
  $('#interact-prompt').addEventListener('click', () => {
    state.world?.triggerInteract();
  });

  const touchInteractBtn = $('#btn-touch-interact');
  if (touchInteractBtn) {
    let lastTouchInteractMs = 0;
    touchInteractBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    touchInteractBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        lastTouchInteractMs = Date.now();
        touchInteractBtn.classList.add('pressed');
        state.world?.triggerInteract();
      },
      { passive: false }
    );
    const clearInteractPress = (e) => {
      e.preventDefault();
      touchInteractBtn.classList.remove('pressed');
    };
    touchInteractBtn.addEventListener('touchend', clearInteractPress, { passive: false });
    touchInteractBtn.addEventListener('touchcancel', clearInteractPress, { passive: false });
    touchInteractBtn.addEventListener('click', () => {
      if (Date.now() - lastTouchInteractMs < 400) return;
      state.world?.triggerInteract();
    });
  }

  // Roblox/Minecraft-style Virtual Thumbstick (multi-touch by touch.identifier + mouse drag)
  const joystickEl = $('#touch-joystick');
  const nubEl = $('#joystick-nub');
  if (joystickEl && nubEl) {
    const MAX_RADIUS = 38;
    const DEADZONE = 12;
    let activeTouchId = null;
    let mouseDragging = false;
    let centerX = 0;
    let centerY = 0;

    const refreshCenter = () => {
      const rect = joystickEl.getBoundingClientRect();
      centerX = rect.left + rect.width / 2;
      centerY = rect.top + rect.height / 2;
    };

    const applyVirtualVec = (vx, vy) => {
      if (!state.world) return;
      if (typeof state.world.setVirtualVector === 'function') {
        state.world.setVirtualVector(vx, vy);
      } else if (vx === 0 && vy === 0) {
        state.world.setVirtualDirection?.(null);
      } else if (Math.abs(vx) > Math.abs(vy)) {
        state.world.setVirtualDirection?.(vx < 0 ? 'left' : 'right');
      } else {
        state.world.setVirtualDirection?.(vy < 0 ? 'up' : 'down');
      }
    };

    const updateStick = (clientX, clientY) => {
      const dx = clientX - centerX;
      const dy = clientY - centerY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(MAX_RADIUS, dist);
      const angle = Math.atan2(dy, dx);
      const nx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
      const ny = dist > 0 ? Math.sin(angle) * clampedDist : 0;
      nubEl.style.transform = `translate3d(${nx.toFixed(1)}px, ${ny.toFixed(1)}px, 0)`;

      if (dist < DEADZONE) {
        applyVirtualVec(0, 0);
      } else {
        // Smooth 360° analog / diagonal movement (scaled 0.45..1.0 past deadzone)
        const norm = Math.min(1, (dist - DEADZONE) / (MAX_RADIUS - DEADZONE));
        const speedScale = 0.45 + 0.55 * norm;
        applyVirtualVec(Math.cos(angle) * speedScale, Math.sin(angle) * speedScale);
      }
    };

    const resetStick = () => {
      activeTouchId = null;
      mouseDragging = false;
      joystickEl.classList.remove('active');
      nubEl.style.transform = 'translate3d(0, 0, 0)';
      applyVirtualVec(0, 0);
    };

    joystickEl.addEventListener('contextmenu', (e) => e.preventDefault());

    // Strict { passive: false } touch listeners for iPadOS Safari
    joystickEl.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        if (activeTouchId !== null) return;
        const t = e.changedTouches[0];
        if (!t) return;
        activeTouchId = t.identifier;
        joystickEl.classList.add('active');
        refreshCenter();
        updateStick(t.clientX, t.clientY);
      },
      { passive: false }
    );

    const onWindowTouchMove = (e) => {
      if (activeTouchId === null) return;
      for (const t of e.touches) {
        if (t.identifier === activeTouchId) {
          e.preventDefault();
          updateStick(t.clientX, t.clientY);
          return;
        }
      }
    };

    const endTouchStick = (e) => {
      if (activeTouchId === null) return;
      for (const t of e.changedTouches) {
        if (t.identifier === activeTouchId) {
          e.preventDefault();
          resetStick();
          return;
        }
      }
    };
    window.addEventListener('touchmove', onWindowTouchMove, { passive: false });
    window.addEventListener('touchend', endTouchStick, { passive: false });
    window.addEventListener('touchcancel', endTouchStick, { passive: false });

    // Desktop mouse drag support
    joystickEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      mouseDragging = true;
      joystickEl.classList.add('active');
      refreshCenter();
      updateStick(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (!mouseDragging) return;
      updateStick(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => {
      if (mouseDragging) resetStick();
    });
    window.addEventListener('blur', resetStick);
  }

  // Pyodide status indicators
  pyRunner.onStatusChange((status) => {
    const els = [$('#charcreate-py-status'), $('#hud-py-status')];
    for (const el of els) {
      if (!el) continue;
      const keepHidden = el.id === 'charcreate-py-status' && !state.ccAdvancedMode;
      el.textContent = status.label;
      el.className = `py-status pill ${
        status.state === 'ready' ? 'pill-green' : status.state === 'error' ? 'pill-rose' : 'pill-muted'
      }${keepHidden ? ' hidden' : ''}`;
    }
  });
}

// ==================== BOOTSTRAP ====================
function capturePendingPlayToken() {
  try {
    const url = new URL(window.location.href);
    const token = (url.searchParams.get('play') || '').trim();
    if (!token) return '';
    url.searchParams.delete('play');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    return token;
  } catch {
    return '';
  }
}

async function handlePendingPlayToken(playToken) {
  if (!playToken || state.me?.mode !== 'cloudflare') return;
  try {
    const preview = await previewHeroPlayToken(playToken);
    if (!preview.valid || !preview.heroName) {
      throw new Error(t('play.linkInvalid'));
    }
    const currentHeroName =
      state.me?.auth?.role === 'hero' ? state.me?.auth?.heroName || '' : '';
    state.modals.openPlayLinkConfirmModal({
      heroName: preview.heroName,
      currentHeroName,
      onConfirm: async () => {
        const res = await redeemHeroPlayToken(playToken);
        if (!res.save) {
          throw new Error(t('play.linkLoadFailed'));
        }
        lastExpiredSaveId = null;
        const [freshMe, freshConfig] = await Promise.all([
          fetchMe(),
          fetchLocalizedConfig().catch(() => null),
        ]);
        state.me = freshMe;
        if (freshConfig?.game) {
          state.gameConfig = freshConfig.game;
          if (freshConfig.heroPreferences) {
            state.gameConfig.heroPreferences = freshConfig.heroPreferences;
          }
        }
        renderAccountIdentityBar();
        renderAdminRealmJump();
        audio.playSuccess();
        await navigateToGame(res.save);
        showToast(t('hero.welcomeBack', { hero: res.save.heroName }));
      },
    });
  } catch (err) {
    state.modals.openPlayLinkInvalidModal({
      message: err?.detail || err?.message,
      onEnterHeroCode: () => openEnterHeroCodeFlow(),
    });
  }
}

async function init() {
  // Up first, so a throw anywhere after this point reaches the player as a
  // toast they can read instead of a game that stops responding.
  installGlobalErrorHandlers();
  setErrorNotifier(() => showGlitchNotice(t('error.glitch')));
  // A new kind of break is reported once, anonymously, so it can be fixed
  // without a player having to tell anyone. The local dev server has no
  // endpoint for it. errorGuard.js scrubs the report; `redact` names strings
  // that must never leave the browser even inside an error message.
  setErrorReporter(
    (report) => (state.me?.mode === 'local' ? false : postJsErrorReport(report)),
    () => ({
      era: state.activeSave?.eraId || state.era?.id || '',
      realm: state.activeRealm?.id || '',
      redact: [state.activeSave?.heroName, state.activeSave?.id, state.me?.auth?.heroName],
    })
  );

  const pendingPlayToken = capturePendingPlayToken();
  try {
    const [me, englishConfig, spriteManifest, tilesetManifest] = await Promise.all([
      fetchMe(),
      fetchConfig(),
      fetchSpriteManifest(),
      fetchTilesetManifest(),
    ]);

    // Settle the language before any content loads: /api/config carries the
    // hero's own locale preference, and fetchEra/fetchMap read the active
    // locale to decide whether to merge an overlay.
    const localeSources = readBrowserLocaleSources(
      englishConfig.heroPreferences?.locale ?? null
    );
    const activeLocale = await initI18n(resolveLocale(localeSources), undefined, {
      allowUnshipped: Boolean(localeSources.allowUnshipped && localeSources.query),
    });
    // ?lang= is an explicit choice, so remember shipped locales for this
    // browser. Previewing an unshipped locale stays scoped to ?lang=.
    if (localeSources.query && normalizeLocale(localeSources.query)) storeLocale(activeLocale);
    applyDomTranslations(document);
    renderTitleLanguagePicker();
    const config = await localizeConfig(englishConfig, getLocale());

    const eraOrder = config.game?.eraOrder || ['era-01-8bit', 'era-02-16bit', 'era-03-32bit', 'era-04-64bit'];
    const loadedEras = await Promise.all(
      eraOrder.map((eid) => fetchEra(eid).catch(() => null))
    );
    state.eras = new Map();
    for (const e of loadedEras) {
      if (e && e.id) state.eras.set(e.id, e);
    }

    state.previewEras = new Map();
    if (me?.isAdmin) {
      const previewOrder = config.game?.previewEraOrder || ADMIN_PREVIEW_ERA_IDS;
      const loadedPreviews = await Promise.all(
        previewOrder
          .filter((eid) => !state.eras.has(eid))
          .map((eid) => fetchEra(eid).catch(() => null))
      );
      for (const pe of loadedPreviews) {
        if (pe && pe.id) state.previewEras.set(pe.id, pe);
      }
    }

    state.me = me;
    state.gameConfig = config.game;
    if (config.heroPreferences && state.gameConfig) {
      state.gameConfig.heroPreferences = config.heroPreferences;
    }
    state.catalog = config.catalog;
    state.era = state.eras.get('era-01-8bit') || [...state.eras.values()][0] || null;
    state.sprites = new SpriteManager(spriteManifest, tilesetManifest);
    let portraitRedrawScheduled = false;
    state.sprites.onImageLoaded = () => {
      if (portraitRedrawScheduled || !state.activeSave) return;
      portraitRedrawScheduled = true;
      requestAnimationFrame(() => {
        portraitRedrawScheduled = false;
        renderHudPortrait();
      });
    };
    state.sprites.preloadCore('8bit');
    state.sprites.preloadCore('16bit');
    renderAccountIdentityBar();
    renderAdminRealmJump();

    state.modals = new ModalManager($('#modal-backdrop'), $('#modal-content'), {
      sprites: state.sprites,
      onPauseChange: (paused) => state.world?.setPaused(paused),
    });

    let regionHideTimer = null;
    state.world = new WorldEngine($('#world-canvas'), state.sprites, {
      onRegionChange: (region) => {
        if (state.activeRealm) {
          music.setTheme(resolveRegionTheme(region?.id, state.activeRealm.id));
        }
        const banner = $('#region-banner');
        if (!banner || !region) return;
        banner.textContent = region.name;
        banner.classList.add('visible');
        if (regionHideTimer) clearTimeout(regionHideTimer);
        regionHideTimer = setTimeout(() => banner.classList.remove('visible'), 2600);
      },
      onNearestEntityChange: (entity) => {
        updateInteractPrompt(entity);
      },
      onAutoPathChange: (path) => {
        const btn = $('#btn-hud-autopath');
        if (!btn) return;
        btn.textContent = path ? t('nav.btn.stopWalking') : t('nav.btn.walkToNext');
      },
      onFastTravel: (ent) => {
        showToast(t('nav.fastTraveled', { label: ent.label || t('nav.markerFallback') }));
        persistSave().catch(() => {});
      },
      onMinimapAutoPath: (ent, res) => {
        if (!res?.ok) {
          audio.playError();
          showToast(t('nav.cannotReach', { label: ent.label || t('nav.thatMarkerFallback') }));
        } else if (res.arrived) {
          showToast(t('nav.alreadyNextTo', { label: ent.label || t('nav.thatMarkerFallback') }));
        } else {
          showToast(t('nav.walkingTo', { label: ent.label || t('nav.markerFallback') }));
        }
      },
      onInteract: (entity) => handleEntityInteract(entity),
    });

    wireControls();
    buildFamiliarityPicker();
    buildVisualHeroPickers();
    buildCharCreateSpellbook();
    state.router = new AppRouter({ onRoute: handleRoute });
    await state.router.start();
    if (pendingPlayToken) {
      await handlePendingPlayToken(pendingPlayToken);
    }
  } catch (err) {
    reportGameError('boot', err);
    const listEl = $('#saves-list');
    if (listEl) {
      listEl.innerHTML = `<div class="empty-state">${t('boot.failed', {
        detail: escapeHtml(err.message),
      })}</div>`;
    }
  }
}

init();
