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

/** fingerprint -> { label, message, stack, count, firstAt, lastAt } */
const sites = new Map();
let notifier = null;
let lastNotifyAt = 0;
let disposeGlobal = null;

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
  if (!hasMessage) return { message: String(err), stack: '' };
  const hasName = typeof err.name === 'string';
  const name = hasName && err.name.length > 0 ? err.name : 'Error';
  const stack = typeof err.stack === 'string' ? err.stack : '';
  return { message: `${name}: ${err.message}`, stack };
}

/**
 * Records a failure, logs the first few per site, and nudges the player once.
 * `label` names the call site (world.render, world.onInteract, uncaught), so
 * repeats of the same break collapse into one entry.
 */
export function reportGameError(label, err, { consoleLog = true } = {}) {
  const { message, stack } = describe(err);
  const fingerprint = `${label}|${message}`;
  let site = sites.get(fingerprint);
  const at = Date.now();
  if (!site) {
    if (sites.size >= MAX_SITES) sites.delete(sites.keys().next().value);
    site = { label, message, stack, count: 0, firstAt: at, lastAt: at };
    sites.set(fingerprint, site);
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

export function resetErrorGuardForTests() {
  sites.clear();
  notifier = null;
  lastNotifyAt = 0;
  if (disposeGlobal) disposeGlobal();
}
