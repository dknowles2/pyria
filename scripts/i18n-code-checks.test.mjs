import assert from 'node:assert/strict';
import test from 'node:test';
import { checkI18nCalls } from './i18n-code-checks.mjs';

const EN = {
  'ui.hello': 'Hello!',
  'ui.greet': 'Hi, {hero}!',
  'ui.pair': '{a} and {b}',
  'ui.items.one': '{count} item in {place}',
  'ui.items.other': '{count} items in {place}',
  'cutscene.beat': 'Welcome, {heroName}!',
};

const IMPORT = "import { t, tPlural } from './i18n.js?v=1';\n";

function check(text, { rel = 'web/js/a.js', extra = [] } = {}) {
  return checkI18nCalls([{ rel, text }, ...extra], EN);
}

function assertOne(problems, pattern) {
  assert.equal(problems.length, 1, `expected one problem, got:\n${problems.join('\n')}`);
  assert.match(problems[0], pattern);
}

test('a correct module passes', () => {
  const src = `${IMPORT}
export function render(hero, n) {
  return t('ui.hello') + t("ui.greet", { hero }) + tPlural('ui.items', n, { place: 'x' });
}
export function withDefault(label = t('ui.hello')) { return label; }
export class Box { title = t('ui.hello'); }
`;
  assert.deepEqual(check(src), []);
});

// The bug fixed in #206: tPlural() and t() called with no import at all.
test('flags a helper that is never imported', () => {
  const src = `import { t } from './i18n.js?v=1';
export const f = (n) => tPlural('ui.items', n, { place: 'x' });
`;
  assertOne(check(src), /a\.js:2: calls tPlural\(\) but never imports it/);
});

// The regex this replaces skipped any file declaring some `const t`, which
// bossArena.js, renderer3d.js and world.js all do for animation time.
test('flags a missing import even when an unrelated local t exists elsewhere', () => {
  const src = `
function tween(a, b) { const t = Math.min(1, a / b); return t; }
export function label() { return t('ui.hello'); }
`;
  assertOne(check(src), /a\.js:3: calls t\(\) but never imports it/);
});

// The bug fixed in #215: a time parameter named t hid the imported t().
test('flags a parameter that hides the imported t', () => {
  const src = `${IMPORT}
export class Scene {
  drawBadge(ctx, width, t) {
    const pulse = Math.sin(t * 4);
    ctx.fillText(t('ui.hello'), pulse, width);
  }
}
`;
  assertOne(check(src), /a\.js:6: t\(\) here calls a local variable or parameter named t/);
});

// The same bug in modals.js: a .map() callback named each hint tier t.
test('flags an arrow function parameter that hides t', () => {
  const src = `${IMPORT}
export const render = (tiers) => tiers.map((t) => \`<b>\${t.label}</b>\${t('ui.hello')}\`);
`;
  assertOne(check(src), /a\.js:3: t\(\) here calls a local variable or parameter named t/);
});

test('flags a call that runs when the module loads', () => {
  const src = `${IMPORT}
const TITLE = t('ui.hello');
export const LABELS = { greet: t('ui.greet', { hero: 'x' }) };
export class Box { static title = t('ui.hello'); }
export const ok = () => TITLE;
`;
  const problems = check(src);
  assert.equal(problems.length, 3, problems.join('\n'));
  for (const p of problems) assert.match(p, /freezes English/);
});

test('flags a missing key in any quote style', () => {
  const src = `${IMPORT}
export function f() { return [t('ui.nope'), t("ui.nope2"), t(\`ui.nope3\`), tPlural('ui.none', 2)]; }
`;
  const problems = check(src);
  assert.equal(problems.length, 4, problems.join('\n'));
  assert.match(problems[0], /t\('ui\.nope'\) names a key/);
  assert.match(problems[1], /t\('ui\.nope2'\) names a key/);
  assert.match(problems[2], /t\('ui\.nope3'\) names a key/);
  assert.match(problems[3], /tPlural\('ui\.none'\) has no 'ui\.none\.other'/);
});

test('skips keys built at run time', () => {
  const src = `${IMPORT}
export function f(key, era) { return t(key) + t(\`era.\${era}\`); }
`;
  assert.deepEqual(check(src), []);
});

test('flags a placeholder that gets no value', () => {
  const src = `${IMPORT}
export function f(b) { return t('ui.greet') + t('ui.pair', { b }) + tPlural('ui.items', 2); }
`;
  const problems = check(src);
  assert.equal(problems.length, 3, problems.join('\n'));
  assert.match(problems[0], /'ui\.greet' uses \{hero\} but this call passes no value/);
  assert.match(problems[1], /'ui\.pair' uses \{a\}/);
  assert.match(problems[2], /'ui\.items' uses \{place\}/);
});

test('flags a value the text never uses, such as a misspelled name', () => {
  const src = `${IMPORT}
export function f(name) { return t('ui.greet', { heroName: name }); }
`;
  const problems = check(src);
  assert.equal(problems.length, 2, problems.join('\n'));
  assert.match(problems[0], /uses \{hero\} but this call passes no value/);
  assert.match(problems[1], /passes 'heroName' but the text of 'ui\.greet' has no \{heroName\}/);
});

test('allows {heroName} in cutscene text, which playCutscene() fills in later', () => {
  const src = `${IMPORT}
export const beats = () => [{ text: t('cutscene.beat') }];
`;
  assert.deepEqual(check(src), []);
});

test('skips the placeholder check when values come from a spread or a variable', () => {
  const src = `${IMPORT}
export function f(vars) { return t('ui.pair', { ...vars }) + t('ui.greet', vars); }
`;
  assert.deepEqual(check(src), []);
});

test('flags ${t(...)} left inside a plain quoted string', () => {
  const src = `${IMPORT}
export function f() { return '<b>\${t("ui.hello")}</b>'; }
`;
  assertOne(check(src), /inside a plain quoted string/);
});

test('flags modules that import i18n.js under different specifiers', () => {
  const other = { rel: 'web/js/b.js', text: "import { t } from './i18n.js?v=2';\nexport const g = () => t('ui.hello');\n" };
  const src = `${IMPORT}export const f = () => t('ui.hello');\n`;
  assertOne(check(src, { extra: [other] }), /imported under 2 different specifiers/);
});

test('tracks shadowed bindings across destructuring, loops, catch, var hoisting, and class expressions', () => {
  const src = `${IMPORT}
export function demo({ t: a = 1, ...rest }, [first]) {
  for (let i = 0; i < 1; i++) { void i; }
  try {
    var hoisted = 1;
    void hoisted;
  } catch (t) {
    t('ui.hello');
  }
  const C = class Inner { static { void 0; } };
  return [a, rest, first, C, t('ui.hello')];
}
`;
  assertOne(check(src), /a\.js:9: t\(\) here calls a local variable or parameter named t/);
});
