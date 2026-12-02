import test from 'node:test';
import assert from 'node:assert/strict';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildErrorReport,
  getErrorReports,
  installGlobalErrorHandlers,
  reportGameError,
  resetErrorGuardForTests,
  safeCall,
  scrubMessage,
  scrubStack,
  setErrorNotifier,
  setErrorReporter,
} from './errorGuard.js';

function quietConsole(fn) {
  const original = console.error;
  const lines = [];
  console.error = (...args) => lines.push(args);
  try {
    fn();
  } finally {
    console.error = original;
  }
  return lines;
}

test('safeCall returns the value when nothing throws', () => {
  resetErrorGuardForTests();
  assert.equal(safeCall('test.ok', (a, b) => a + b, 2, 3), 5);
  assert.equal(getErrorReports().length, 0);
});

test('safeCall swallows a throw and records it', () => {
  resetErrorGuardForTests();
  const lines = quietConsole(() => {
    assert.equal(
      safeCall('test.boom', () => {
        throw new ReferenceError('tPlural is not defined');
      }),
      undefined
    );
  });
  const reports = getErrorReports();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].label, 'test.boom');
  assert.equal(reports[0].message, 'ReferenceError: tPlural is not defined');
  assert.equal(reports[0].count, 1);
  assert.ok(lines.length > 0, 'the first failure is logged');
});

test('the same break collapses into one report instead of one per frame', () => {
  resetErrorGuardForTests();
  const lines = quietConsole(() => {
    for (let i = 0; i < 120; i++) {
      reportGameError('world.render', new TypeError('ctx is null'));
    }
  });
  const reports = getErrorReports();
  assert.equal(reports.length, 1, 'one site, however many frames threw');
  assert.equal(reports[0].count, 120);
  assert.ok(lines.length <= 4, `console stays quiet after a few, got ${lines.length}`);
});

test('two different breaks are reported separately', () => {
  resetErrorGuardForTests();
  quietConsole(() => {
    reportGameError('world.update', new Error('a'));
    reportGameError('world.render', new Error('b'));
    reportGameError('world.render', new Error('b'));
  });
  const reports = getErrorReports();
  assert.deepEqual(
    reports.map((r) => [r.label, r.count]),
    [
      ['world.update', 1],
      ['world.render', 2],
    ]
  );
});

test('the player is notified once, not on every frame', () => {
  resetErrorGuardForTests();
  let notices = 0;
  setErrorNotifier(() => {
    notices += 1;
  });
  quietConsole(() => {
    for (let i = 0; i < 50; i++) reportGameError('world.render', new Error('same'));
  });
  assert.equal(notices, 1, 'the cooldown holds the toast to one');
});

test('a notifier that throws does not become the next crash', () => {
  resetErrorGuardForTests();
  setErrorNotifier(() => {
    throw new Error('toast container missing');
  });
  quietConsole(() => {
    assert.doesNotThrow(() => reportGameError('world.update', new Error('first')));
  });
  assert.equal(getErrorReports().length, 1);
});

test('non-Error throws are still described', () => {
  resetErrorGuardForTests();
  quietConsole(() => reportGameError('test.string', 'just a string'));
  assert.equal(getErrorReports()[0].message, 'just a string');
});

test('global handlers record uncaught errors and rejected promises', () => {
  resetErrorGuardForTests();
  const listeners = new Map();
  const fakeWindow = {
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  };

  const dispose = installGlobalErrorHandlers(fakeWindow);
  assert.ok(listeners.has('error') && listeners.has('unhandledrejection'));

  listeners.get('error')({ error: new ReferenceError('t is not defined') });
  listeners.get('unhandledrejection')({ reason: new Error('fetch failed') });

  assert.deepEqual(
    getErrorReports().map((r) => [r.label, r.message]),
    [
      ['uncaught', 'ReferenceError: t is not defined'],
      ['promise', 'Error: fetch failed'],
    ]
  );

  dispose();
  assert.equal(listeners.size, 0, 'dispose unhooks both listeners');
  resetErrorGuardForTests();
});

test('a missing window leaves installGlobalErrorHandlers harmless', () => {
  resetErrorGuardForTests();
  assert.doesNotThrow(() => installGlobalErrorHandlers(null)());
});

// ---- the report that leaves the browser ----------------------------------

const ORIGIN = 'https://play.pyria.dev';
const CHROME_STACK = [
  'ReferenceError: tPlural is not defined',
  `    at drawRuneLock (${ORIGIN}/js/world.js?v=20261130e:812:17)`,
  `    at WorldEngine.render (${ORIGIN}/js/world.js?v=20261130e:640:9)`,
  `    at ${ORIGIN}/js/main.js?v=20261130j&locale=fr:99:1`,
].join('\n');

test('scrubStack keeps the top two frames of our own code as file and line', () => {
  assert.deepEqual(scrubStack(CHROME_STACK, ORIGIN), {
    frames: ['world.js:812', 'world.js:640'],
    foreign: false,
  });
});

test('scrubStack reads Firefox and Safari frames too', () => {
  const stack = `drawRuneLock@${ORIGIN}/js/world.js?v=1:812:17\n@${ORIGIN}/js/main.js?v=1:99:1`;
  assert.deepEqual(scrubStack(stack, ORIGIN).frames, ['world.js:812', 'main.js:99']);
});

test('scrubStack drops frames from other origins and flags a stack that is all theirs', () => {
  const ext = 'TypeError: x\n    at run (chrome-extension://abcdef/content.js:4:2)';
  assert.deepEqual(scrubStack(ext, ORIGIN), { frames: [], foreign: true });
  const mixed = `${ext}\n    at go (${ORIGIN}/js/modals.js?v=3:20:1)`;
  assert.deepEqual(scrubStack(mixed, ORIGIN), { frames: ['modals.js:20'], foreign: false });
  assert.deepEqual(scrubStack('', ORIGIN), { frames: [], foreign: false });
});

test('scrubMessage removes quoted values, addresses, codes, ids and long numbers', () => {
  const raw = [
    `Unexpected token 'T', "Tom's secret save" is not valid JSON`,
    `at ${ORIGIN}/play/abc?hero=Tom&locale=fr`,
    `${ORIGIN}/js/api.js?v=2`,
    'code BRAVE-OTTER-123456',
    'save 0f8fad5b-d9cb-469f-a165-70867728950e',
    'token deadbeefdeadbeefdeadbeef',
    'mail mom@example.com',
    'n 1234567',
  ].join(' ');
  const out = scrubMessage(raw);
  assert.equal(
    out,
    `Unexpected token 'T', "..." is not valid JSON at [url] api.js code [code] save [id] token [id] mail [email] n [n]`
  );
});

test('scrubMessage keeps the parts of an engine message that name our code', () => {
  assert.equal(
    scrubMessage("Cannot read properties of null (reading 'drawImage')"),
    "Cannot read properties of null (reading 'drawImage')"
  );
  assert.equal(scrubMessage('tPlural is not defined'), 'tPlural is not defined');
});

test('scrubMessage removes redacted strings wherever they appear and ignores tiny ones', () => {
  const out = scrubMessage('hero Sparkleblade broke sparkleblade again', ['Sparkleblade', 'ab', null]);
  assert.equal(out, 'hero [redacted] broke [redacted] again');
  assert.equal(scrubMessage('x.y is (not) a function', ['(not)']), 'x.y is [redacted] a function');
});

test('scrubMessage flattens control characters and caps the length', () => {
  assert.equal(scrubMessage('line one\nline\u2028two\t three'), 'line one line two three');
  assert.equal(scrubMessage('word '.repeat(200)).length, 200);
});

test('buildErrorReport sends only the allowed fields, scrubbed', () => {
  const report = buildErrorReport(
    {
      label: 'world.render',
      name: 'ReferenceError',
      text: 'tPlural is not defined for Sparkleblade',
      stack: CHROME_STACK,
    },
    {
      origin: ORIGIN,
      build: '20261130b',
      era: 'era-01-8bit',
      realm: 'realm-03-cinder',
      redact: ['Sparkleblade'],
      heroName: 'Sparkleblade',
    }
  );
  assert.deepEqual(report, {
    name: 'ReferenceError',
    message: 'tPlural is not defined for [redacted]',
    frames: ['world.js:812', 'world.js:640'],
    where: 'world.render',
    build: '20261130b',
    era: 'era-01-8bit',
    realm: 'realm-03-cinder',
  });
});

test('buildErrorReport blanks anything that is not a plain id', () => {
  const report = buildErrorReport(
    { label: 'bad label!', name: 'Not An Ident', text: 'x', stack: '' },
    { build: 'v 1; drop', era: 'era one', realm: '<b>' }
  );
  assert.equal(report.name, 'Error');
  assert.equal(report.where, '');
  assert.equal(report.build, '');
  assert.equal(report.era, '');
  assert.equal(report.realm, '');
});

test('buildErrorReport skips opaque and extension-only errors', () => {
  assert.equal(buildErrorReport({ label: 'uncaught', text: 'Script error.', stack: '' }), null);
  assert.equal(
    buildErrorReport(
      { label: 'uncaught', text: 'boom', stack: '    at x (moz-extension://abc/a.js:1:1)' },
      { origin: ORIGIN }
    ),
    null
  );
  assert.equal(buildErrorReport(null), null);
});

test('a new break is reported once, however many times it repeats', () => {
  resetErrorGuardForTests();
  const sent = [];
  setErrorReporter((r) => sent.push(r), () => ({ realm: 'realm-03-cinder', redact: ['Rowan'] }));
  quietConsole(() => {
    for (let i = 0; i < 50; i++) reportGameError('world.render', new TypeError('Rowan broke it'));
    reportGameError('world.onInteract', new TypeError('other'));
  });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].message, '[redacted] broke it');
  assert.equal(sent[0].realm, 'realm-03-cinder');
  assert.equal(sent[1].where, 'world.onInteract');
  resetErrorGuardForTests();
});

test('breaks seen before the reporter exists are sent when it is installed', () => {
  resetErrorGuardForTests();
  quietConsole(() => reportGameError('boot', new Error('early')));
  const sent = [];
  setErrorReporter((r) => sent.push(r));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].message, 'early');
  setErrorReporter((r) => sent.push(r));
  assert.equal(sent.length, 1, 'installing again does not resend');
  resetErrorGuardForTests();
});

test('a session sends at most ten reports, and a reporter or context that throws is harmless', () => {
  resetErrorGuardForTests();
  let calls = 0;
  setErrorReporter(
    () => {
      calls += 1;
      throw new Error('network down');
    },
    () => {
      throw new Error('no state yet');
    }
  );
  quietConsole(() => {
    for (let i = 0; i < 25; i++) reportGameError(`site${i}`, new Error(`e${i}`));
  });
  assert.equal(calls, 10);
  resetErrorGuardForTests();
});

test('every module imports errorGuard.js with the same ?v= query', () => {
  // A second query would load a second copy with its own report log, and the
  // break would be reported (or not) depending on which copy saw it.
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const specs = new Set();
  for (const name of fs.readdirSync(dir).filter((f) => f.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const m of src.matchAll(/from '\.\/(errorGuard\.js[^']*)'/g)) specs.add(m[1]);
  }
  assert.ok(specs.size >= 1, 'something imports errorGuard.js');
  assert.equal(specs.size, 1, `one specifier only, found ${[...specs].join(', ')}`);
});
