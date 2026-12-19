// Pyria UI translation runtime.
//
// Holds the active locale, the message catalogs, and `t()`. Content translation
// (the curriculum JSON) is a separate concern and lives in contentI18n.js.
//
// Locale resolution order, highest priority first:
//   1. ?lang= on the URL          — a parent or tester forcing a language
//   2. the hero's save preference — set in the Parent Console, syncs across devices
//   3. localStorage               — this browser's last choice, used in Guest Mode
//   4. navigator.languages        — the device's own preference
//   5. 'en'
//
// See docs/translation-support.md section 4.

import { messages as englishMessages } from '../i18n/en.js?v=20261203c';
import { sourceHash } from './contentI18n.js?v=20261203c';

export const DEFAULT_LOCALE = 'en';

/**
 * Locales with a UI catalog in web/i18n/. A locale only belongs here once its
 * catalog exists, because an entry with no catalog would make the language
 * picker offer a language that silently renders as English.
 */
export const SUPPORTED_LOCALES = ['en', 'de'];

export const LOCALE_STORAGE_KEY = 'pyria.locale';

/** Display names for the language picker, in the language itself. */
export const LOCALE_LABELS = {
  en: 'English',
  de: 'Deutsch',
};

const LOCALE_TAG_RE = /^[a-z]{2,3}(?:-[A-Z]{2}|-[0-9]{3})?$/;
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/**
 * Canonicalizes a valid locale tag (e.g. `de`, `PT_br` -> `pt-BR`, `es-419`)
 * without requiring it in SUPPORTED_LOCALES. Returns null for invalid tags so
 * arbitrary query input cannot become a catalog fetch path.
 */
function formatLocaleTag(tag) {
  if (typeof tag !== 'string') return null;
  const parts = tag.trim().replace(/_/g, '-').split('-').filter(Boolean);
  if (parts.length === 0 || parts.length > 2) return null;
  const normalized =
    parts.length === 1
      ? parts[0].toLowerCase()
      : `${parts[0].toLowerCase()}-${parts[1].toUpperCase()}`;
  return LOCALE_TAG_RE.test(normalized) ? normalized : null;
}

/**
 * True on local dev hosts (`localhost`, `127.0.0.1`, `::1`), where `?lang=`
 * may preview an unshipped locale that already has a catalog on disk.
 */
export function isLocalPreview(loc = typeof window !== 'undefined' ? window.location : null) {
  if (!loc) return false;
  let hostname = typeof loc.hostname === 'string' ? loc.hostname : '';
  if (!hostname && typeof loc.href === 'string') {
    try {
      hostname = new URL(loc.href).hostname;
    } catch {
      return false;
    }
  }
  hostname = hostname.toLowerCase();
  return LOCAL_DEV_HOSTS.has(hostname) || hostname.endsWith('.localhost');
}

function isPreviewQueryLocale(locale) {
  if (typeof window === 'undefined' || !isLocalPreview(window.location)) return false;
  try {
    const query = new URL(window.location.href).searchParams.get('lang');
    const normalizedQuery = formatLocaleTag(query);
    const normalizedLocale = formatLocaleTag(locale);
    return Boolean(normalizedQuery && normalizedQuery === normalizedLocale);
  } catch {
    return false;
  }
}

/**
 * Narrows a BCP-47 tag to a locale that has a catalog: exact match first, then
 * the language subtag, so es-MX falls back to es rather than to English. When
 * `allowUnshipped` is true, any valid locale tag is also accepted for preview.
 */
export function normalizeLocale(
  tag,
  supported = SUPPORTED_LOCALES,
  { allowUnshipped = false } = {}
) {
  if (typeof tag !== 'string' || tag === '') return null;
  const wanted = tag.trim().toLowerCase().replace(/_/g, '-');
  if (wanted === '') return null;
  const exact = supported.find((locale) => locale.toLowerCase() === wanted);
  if (exact) return exact;
  const language = wanted.split('-')[0];
  const byLanguage = supported.find((locale) => locale.toLowerCase().split('-')[0] === language);
  if (byLanguage) return byLanguage;
  return allowUnshipped ? formatLocaleTag(tag) : null;
}

/**
 * Pure locale resolution, so the precedence rules can be tested without a DOM.
 * Every source is optional; the first one that names a supported locale wins.
 * Only `sources.query` (`?lang=`) may select an unshipped locale when preview
 * mode is enabled.
 */
export function resolveLocale(
  sources = {},
  supported = SUPPORTED_LOCALES,
  { allowUnshipped } = {}
) {
  const allowUnshippedQuery = Boolean(allowUnshipped ?? sources.allowUnshipped);
  if (sources.query !== undefined && sources.query !== null) {
    const fromQuery = normalizeLocale(sources.query, supported, {
      allowUnshipped: allowUnshippedQuery,
    });
    if (fromQuery) return fromQuery;
  }
  const candidates = [
    sources.savedPreference,
    sources.stored,
    ...(Array.isArray(sources.navigatorLanguages) ? sources.navigatorLanguages : []),
  ];
  for (const candidate of candidates) {
    const locale = normalizeLocale(candidate, supported);
    if (locale) return locale;
  }
  return DEFAULT_LOCALE;
}

/** Replaces {placeholder} with vars.placeholder, leaving unknown ones in place. */
export function interpolate(template, vars) {
  if (typeof template !== 'string') return '';
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (whole, name) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole
  );
}

// English is in the module graph rather than fetched, so `t()` always has a
// real string to fall back to — at boot, in unit tests, and if a locale
// catalog fails to load. Only other locales are fetched.
const catalogs = new Map([[DEFAULT_LOCALE, englishMessages]]);
let activeLocale = DEFAULT_LOCALE;
const missing = new Set();

export function setCatalog(locale, messages) {
  catalogs.set(locale, messages && typeof messages === 'object' ? messages : {});
}

export function getCatalog(locale = activeLocale) {
  return catalogs.get(locale) || {};
}

export function getLocale() {
  return activeLocale;
}

export function setLocale(locale) {
  activeLocale = normalizeLocale(locale, [...catalogs.keys()]) || DEFAULT_LOCALE;
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = activeLocale;
  }
  return activeLocale;
}

/** Keys looked up with no translation anywhere. Surfaced by the dev console. */
export function getMissingKeys() {
  return [...missing];
}

export function resetI18nForTests() {
  catalogs.clear();
  catalogs.set(DEFAULT_LOCALE, englishMessages);
  activeLocale = DEFAULT_LOCALE;
  missing.clear();
}

/**
 * Looks up a message: active locale, then English, then the key itself.
 *
 * Falling back per key is what lets a locale ship before it is complete — a
 * half-translated catalog shows translated text where it has it and English
 * everywhere else, instead of blocking the whole language.
 */
export function t(key, vars = null) {
  const active = catalogs.get(activeLocale);
  let template = active ? active[key] : undefined;
  // An empty string is an untranslated entry, not a deliberate blank.
  if (typeof template !== 'string' || template === '') {
    const english = catalogs.get(DEFAULT_LOCALE);
    template = english ? english[key] : undefined;
  }
  if (typeof template !== 'string') {
    missing.add(key);
    return interpolate(key, vars);
  }
  return interpolate(template, vars);
}

/**
 * Plural form of a message. Catalog keys are `<key>.<category>` using the
 * CLDR categories Intl.PluralRules returns for the locale, so a language with
 * more than two forms only needs more keys, not more code.
 */
export function tPlural(key, count, vars = null) {
  const merged = { ...(vars || {}), count };
  let category = 'other';
  try {
    category = new Intl.PluralRules(activeLocale).select(count);
  } catch {
    category = count === 1 ? 'one' : 'other';
  }
  const active = catalogs.get(activeLocale) || {};
  const english = catalogs.get(DEFAULT_LOCALE) || {};
  for (const candidate of [`${key}.${category}`, `${key}.other`, key]) {
    if (
      (typeof active[candidate] === 'string' && active[candidate] !== '') ||
      typeof english[candidate] === 'string'
    ) {
      return t(candidate, merged);
    }
  }
  missing.add(`${key}.${category}`);
  return interpolate(key, merged);
}

/**
 * Activates a locale, fetching its catalog from web/i18n/<locale>.json.
 *
 * English needs no fetch. A missing or broken catalog is not an error: English
 * is already registered, so the game boots and renders in English.
 */
export async function initI18n(locale, loadCatalog = fetchCatalog, { allowUnshipped } = {}) {
  const previewAllowed =
    allowUnshipped !== undefined ? Boolean(allowUnshipped) : isPreviewQueryLocale(locale);
  const wanted =
    normalizeLocale(locale, SUPPORTED_LOCALES, { allowUnshipped: previewAllowed }) ||
    DEFAULT_LOCALE;
  if (wanted !== DEFAULT_LOCALE) {
    try {
      setCatalog(wanted, await loadCatalog(wanted));
    } catch {
      return setLocale(DEFAULT_LOCALE);
    }
  }
  return setLocale(wanted);
}

async function fetchCatalog(locale) {
  const res = await fetch(`/i18n/${encodeURIComponent(locale)}.json`);
  if (!res.ok) throw new Error(`Missing UI catalog for ${locale}`);
  return flattenCatalog(await res.json());
}

/**
 * Turns a locale catalog file into the flat `{ key: text }` that t() reads.
 *
 * Entries are `{ src, text }` (plus reference fields for translators, which
 * the asset build strips). One is dropped, so its key falls back to English,
 * when it is empty, still marked stale, or its `src` hash no longer matches
 * the English message: that last case is an outdated translation of text
 * that has since changed. A bare string is accepted as-is, with no drift
 * check.
 */
export function flattenCatalog(raw, english = englishMessages) {
  const out = {};
  for (const [key, entry] of Object.entries(raw || {})) {
    if (typeof entry === 'string') {
      if (entry) out[key] = entry;
      continue;
    }
    if (!entry || typeof entry.text !== 'string' || entry.text === '' || entry.stale) continue;
    if (entry.src && typeof english[key] === 'string' && entry.src !== sourceHash(english[key])) {
      continue;
    }
    out[key] = entry.text;
  }
  return out;
}

/**
 * Reads the locale the browser should start in, from everything available
 * before the hero's save loads. The save preference is folded in later by
 * `initI18n` once /api/config has answered.
 */
export function readBrowserLocaleSources(savedPreference = null) {
  const sources = { savedPreference };
  if (typeof window !== 'undefined') {
    try {
      sources.query = new URL(window.location.href).searchParams.get('lang');
    } catch {
      sources.query = null;
    }
    sources.allowUnshipped = isLocalPreview(window.location);
    try {
      sources.stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      sources.stored = null;
    }
  }
  if (typeof navigator !== 'undefined') {
    sources.navigatorLanguages = Array.isArray(navigator.languages)
      ? navigator.languages
      : [navigator.language].filter(Boolean);
  }
  return sources;
}

/** Remembers an explicit language choice for this browser (used in Guest Mode). */
export function storeLocale(locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Private browsing or a full quota: the locale still applies this session.
  }
}

/**
 * Hydrates static markup. `data-i18n="key"` replaces the element's text and
 * `data-i18n-attr="title:key,aria-label:key"` replaces attributes, which keeps
 * every string out of inline script and so inside the site's CSP.
 */
export function applyDomTranslations(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return 0;
  let count = 0;
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const key = el.getAttribute('data-i18n');
    if (!key) continue;
    el.textContent = t(key);
    count += 1;
  }
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    const spec = el.getAttribute('data-i18n-attr') || '';
    for (const pair of spec.split(',')) {
      const [attr, key] = pair.split(':').map((part) => part && part.trim());
      if (!attr || !key) continue;
      el.setAttribute(attr, t(key));
      count += 1;
    }
  }
  return count;
}
