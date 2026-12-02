// Crash guard.
//
// Pyria used to freeze outright when any single line threw. The game loop in
// world.js schedules the next frame at the end of its tick, so one throw ended
// the whole requestAnimationFrame chain and the hero stopped dead. A missing
// import of tPlural() did exactly that, and it only showed up when a hero
// walked near a rune-locked boss.
//
// Everything here keeps the game running and reports the failure once instead
// of sixty times a second. Nothing in here calls t(): the guard has to work
// before and during i18n setup, and the player-facing wording lives with the
// notifier that main.js installs.

const MAX_CONSOLE_PER_SITE = 3;
const NOTIFY_COOLDOWN_MS = 10000;
const MAX_SITES = 40;
const MAX_REPORTS_PER_SESSION = 10;
const MAX_MESSAGE_CHARS = 200;
const MAX_FRAMES = 2;

/** fingerprint -> { label, name, message, stack, count, firstAt, lastAt, reported } */
const sites = new Map();
let notifier = null;
let lastNotifyAt = 0;
let disposeGlobal = null;
let reporter = null;
let reportContext = null;
let reportsSent = 0;

/**
 * The build stamp from this module's own `?v=` query, so a report says which
 * deploy it came from. Empty under node, where the import has no query.
 */
const BUILD_VERSION = (() => {
  try {
    const v = new URL(import.meta.url).searchParams.get('v') || '';
    return /^[\w.-]{1,32}$/.test(v) ? v : '';
  } catch {
    return '';
  }
})();

/**
 * The player-facing side of a failure, installed by main.js once the catalog
 * and the toast container exist. Called at most once per cooldown, however
 * many times the game throws.
 */
export function setErrorNotifier(fn) {
  notifier = typeof fn === 'function' ? fn : null;
}

/**
 * One line of text and a stack for whatever was thrown. A throw does not have
 * to be an Error: `throw 'nope'` and a rejected promise carrying a plain object
 * both land here.
 *
 * Each typeof check sits on its own line because the prose ratchet in
 * scripts/validate-i18n.mjs reads the gap between two quoted literals on one
 * line as a sentence.
 */
function describe(err) {
  const isObject = err !== null && typeof err === 'object';
  const hasMessage = isObject && typeof err.message === 'string';
  if (!hasMessage) {
    const text = String(err);
    const name = 'Throw';
    return { name, text, message: text, stack: '' };
  }
  const hasName = typeof err.name === 'string';
  const name = hasName && err.name.length > 0 ? err.name : 'Error';
  const stack = typeof err.stack === 'string' ? err.stack : '';
  return { name, text: err.message, message: `${name}: ${err.message}`, stack };
}

/**
 * Records a failure, logs the first few per site, and nudges the player once.
 * `label` names the call site (world.render, world.onInteract, uncaught), so
 * repeats of the same break collapse into one entry.
 */
export function reportGameError(label, err, { consoleLog = true } = {}) {
  const { name, text, message, stack } = describe(err);
  const fingerprint = `${label}|${message}`;
  let site = sites.get(fingerprint);
  const at = Date.now();
  if (!site) {
    if (sites.size >= MAX_SITES) sites.delete(sites.keys().next().value);
    site = { label, name, text, message, stack, count: 0, firstAt: at, lastAt: at, reported: false };
    sites.set(fingerprint, site);
    sendReport(site);
  }
  site.count += 1;
  site.lastAt = at;

  if (consoleLog && site.count <= MAX_CONSOLE_PER_SITE) {
    console.error('[pyria]', label, err);
    if (site.count === MAX_CONSOLE_PER_SITE) console.error('[pyria]', label, 'silenced');
  }

  if (notifier && at - lastNotifyAt >= NOTIFY_COOLDOWN_MS) {
    lastNotifyAt = at;
    try {
      notifier({ label, message });
    } catch {
      // A notifier that throws must not become the next crash.
    }
  }
  return site;
}

/**
 * Runs `fn` and swallows a throw. Returns undefined when it threw, so a caller
 * that reads the result sees a missing value rather than a dead frame chain.
 */
export function safeCall(label, fn, ...args) {
  try {
    return fn(...args);
  } catch (err) {
    reportGameError(label, err);
    return undefined;
  }
}

/**
 * Catches what the loop guard cannot see: a throw inside an event listener, a
 * rejected promise, a module that failed to load. The browser prints these
 * itself, so this only records them and tells the player.
 */
export function installGlobalErrorHandlers(target = typeof window !== 'undefined' ? window : null) {
  if (!target || typeof target.addEventListener !== 'function') return () => {};
  if (disposeGlobal) return disposeGlobal;

  const onError = (event) => {
    reportGameError('uncaught', event?.error || event?.message || event, { consoleLog: false });
  };
  const onRejection = (event) => {
    reportGameError('promise', event?.reason ?? event, { consoleLog: false });
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);

  disposeGlobal = () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
    disposeGlobal = null;
  };
  return disposeGlobal;
}

/** Every failure seen this session, newest last. Read by tests and /builder. */
export function getErrorReports() {
  return [...sites.values()].map((site) => ({ ...site }));
}

// ---- reporting a break to the server -------------------------------------
//
// A newly seen break is sent once, so the owner hears about it without anyone
// having to play into it. Everything that leaves the browser goes through
// buildErrorReport(), which keeps only the kind of error, a cleaned message,
// where in our own code it happened, the build, and which era and realm were
// open. It never sends the stack itself, the hero's name, a Hero Code, a save
// id, the page address, or any of the Python a child typed.

/**
 * Installs the function that sends a report (api.js postJsErrorReport) and an
 * optional `getContext()` returning `{ era, realm, redact }`. `redact` lists
 * strings that must never leave the browser even if an error message happens
 * to contain them, such as the hero's name. Breaks seen before this was called
 * are sent now, so an error during startup still reaches the server.
 */
export function setErrorReporter(send, getContext = null) {
  reporter = typeof send === 'function' ? send : null;
  reportContext = typeof getContext === 'function' ? getContext : null;
  if (!reporter) return;
  for (const site of sites.values()) sendReport(site);
}

function sendReport(site) {
  if (!reporter || site.reported) return;
  if (reportsSent >= MAX_REPORTS_PER_SESSION) return;
  site.reported = true;
  let context = {};
  try {
    context = (reportContext && reportContext()) || {};
  } catch {
    context = {};
  }
  const origin = typeof location !== 'undefined' && location?.origin ? location.origin : '';
  const report = buildErrorReport(site, { ...context, origin, build: BUILD_VERSION });
  if (!report) return;
  reportsSent += 1;
  try {
    reporter(report);
  } catch {
    // Reporting is best effort and must never become a second crash.
  }
}

const IDENT_RE = /^[A-Za-z_$][\w$]{0,63}$/;
const LABEL_RE = /^[A-Za-z_$][\w$.]{0,63}$/;
const CONTENT_ID_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
const MODULE_RE = /^[\w.-]{1,60}\.m?js$/;
const URL_RE = /\b[a-z][a-z0-9+.-]*:\/\/[^\s'"`()<>]+/gi;
const FRAME_URL_RE = /([a-z][a-z0-9+.-]*:\/\/[^\s()@]+?):(\d+)(?::\d+)?\)?\s*$/i;
// One pass per quote mark, double and backtick first, so an apostrophe inside
// `"Tom's save"` cannot end the quote early and let the rest through.
const QUOTED_RES = [/"([^"\n]{0,400})"/g, /`([^`\n]{0,400})`/g, /'([^'\n]{0,400})'/g];
const SAFE_QUOTED_RE = /^[\w$.[\]-]{1,40}$/;

function cleanId(value, re) {
  const s = typeof value === 'string' ? value.trim() : '';
  return re.test(s) ? s : '';
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The file name of a script address, or an empty string for anything else. */
function moduleName(url) {
  try {
    const parsed = new URL(url);
    const base = parsed.pathname.split('/').pop() || '';
    return MODULE_RE.test(base) ? base : '';
  } catch {
    return '';
  }
}

/**
 * The top frames of a stack that sit in our own scripts, as `world.js:123`.
 * Chrome writes `at fn (https://host/js/world.js?v=1:123:4)` and Firefox and
 * Safari write `fn@https://host/js/world.js?v=1:123:4`; both reduce to the file
 * and line. A frame from another origin, such as a browser extension, is
 * dropped. `foreign` says whether the stack had frames but none of them ours.
 */
export function scrubStack(stack, origin = '') {
  const frames = [];
  let seen = 0;
  for (const line of String(stack || '').split('\n')) {
    const m = line.match(FRAME_URL_RE);
    if (!m) continue;
    seen += 1;
    if (origin) {
      let frameOrigin = '';
      try {
        frameOrigin = new URL(m[1]).origin;
      } catch {
        continue;
      }
      if (frameOrigin !== origin) continue;
    }
    const mod = moduleName(m[1]);
    if (!mod) continue;
    frames.push(`${mod}:${m[2]}`);
    if (frames.length >= MAX_FRAMES) break;
  }
  return { frames, foreign: seen > 0 && frames.length === 0 };
}

/**
 * Cuts an error message down to something safe to send. A browser message can
 * quote whatever value broke (`"Tom's save" is not valid JSON`), so quoted
 * text survives only when it looks like a name in our code, addresses shrink
 * to their file name, and anything shaped like an email, a Hero Code, an id or
 * a long number is replaced. `redact` strings are removed wherever they occur.
 */
export function scrubMessage(text, redact = []) {
  let s = String(text ?? '').slice(0, 1000);
  for (const term of redact) {
    if (typeof term !== 'string' || term.trim().length < 3) continue;
    s = s.replace(new RegExp(escapeRegExp(term.trim()), 'gi'), '[redacted]');
  }
  s = s
    .replace(URL_RE, (url) => moduleName(url) || '[url]')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[email]');
  for (const re of QUOTED_RES) {
    s = s.replace(re, (whole, inner) => (SAFE_QUOTED_RE.test(inner) ? whole : `${whole[0]}...${whole[0]}`));
  }
  s = s
    .replace(/\b[A-Za-z]{2,}-[A-Za-z]{2,}-\d{3,}\b/g, '[code]')
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '[id]')
    .replace(/\b[0-9a-f]{16,}\b/gi, '[id]')
    .replace(/\d{5,}/g, '[n]')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return s.slice(0, MAX_MESSAGE_CHARS);
}

/**
 * The exact payload sent for one break, or null when it should not be sent:
 * the browser's opaque cross-origin message, or a stack that only runs
 * through someone else's script (a browser extension, for instance).
 */
export function buildErrorReport(site, context = {}) {
  if (!site) return null;
  const rawText = String(site.text ?? site.message ?? '');
  if (/^script error\.?$/i.test(rawText.trim())) return null;
  const { frames, foreign } = scrubStack(site.stack, context.origin || '');
  if (foreign) return null;
  const redact = Array.isArray(context.redact) ? context.redact : [];
  return {
    name: cleanId(site.name, IDENT_RE) || 'Error',
    message: scrubMessage(rawText, redact),
    frames,
    where: cleanId(site.label, LABEL_RE),
    build: cleanId(context.build, /^[\w.-]{1,32}$/),
    era: cleanId(context.era, CONTENT_ID_RE),
    realm: cleanId(context.realm, CONTENT_ID_RE),
  };
}

export function resetErrorGuardForTests() {
  sites.clear();
  notifier = null;
  lastNotifyAt = 0;
  reporter = null;
  reportContext = null;
  reportsSent = 0;
  if (disposeGlobal) disposeGlobal();
}
