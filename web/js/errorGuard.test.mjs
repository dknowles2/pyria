import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getErrorReports,
  installGlobalErrorHandlers,
  reportGameError,
  resetErrorGuardForTests,
  safeCall,
  setErrorNotifier,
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
