import test from 'node:test';
import assert from 'node:assert/strict';

const { chooseLocale, hasLanguageChoice, renderLanguageSelectHtml, urlWithoutLangParam } = await import(
  './languagePicker.js'
);

const labels = { en: 'English', es: 'Español' };

test('the picker hides itself while there is only one language', () => {
  assert.equal(hasLanguageChoice(['en']), false);
  assert.equal(hasLanguageChoice([]), false);
  assert.equal(hasLanguageChoice(null), false);
  assert.equal(renderLanguageSelectHtml({ id: 'x', current: 'en', supported: ['en'], labels, label: 'Language' }), '');
});

test('each language is named in its own language, with the current one selected', () => {
  const html = renderLanguageSelectHtml({
    id: 'menu-language',
    current: 'es',
    supported: ['en', 'es'],
    labels,
    label: 'Idioma',
  });
  assert.match(html, /<select id="menu-language"/);
  assert.match(html, /<option value="en" lang="en">English<\/option>/);
  assert.match(html, /<option value="es" lang="es" selected>Español<\/option>/);
  assert.match(html, /🌐 Idioma/);
});

test('a label or locale cannot inject markup', () => {
  const html = renderLanguageSelectHtml({
    id: 'x',
    current: 'en',
    supported: ['en', '"><b>'],
    labels: { en: '<i>English</i>' },
    label: '<script>',
  });
  assert.equal(html.includes('<script>'), false);
  assert.equal(html.includes('<i>'), false);
  assert.equal(html.includes('"><b>'), false);
});

test('?lang= is dropped and everything else in the URL kept', () => {
  assert.equal(
    urlWithoutLangParam('https://play.pyria.dev/play?lang=es&hero=abc#top'),
    'https://play.pyria.dev/play?hero=abc#top'
  );
  assert.equal(urlWithoutLangParam('http://localhost:8099/'), 'http://localhost:8099/');
});

function recorder() {
  const calls = [];
  return {
    calls,
    store: (l) => calls.push(['store', l]),
    navigate: (u) => calls.push(['navigate', u]),
    saveToHero: async (l) => calls.push(['saveToHero', l]),
  };
}

test('choosing the current language does nothing', async () => {
  const r = recorder();
  const result = await chooseLocale({ locale: 'en', current: 'en', ...r, href: 'http://x/' });
  assert.deepEqual(result, { changed: false, error: null });
  assert.deepEqual(r.calls, []);
});

test('a guest choice is stored on the device, then the page reloads without ?lang=', async () => {
  const r = recorder();
  const result = await chooseLocale({
    locale: 'es',
    current: 'en',
    store: r.store,
    navigate: r.navigate,
    href: 'http://x/play?lang=en',
  });
  assert.equal(result.changed, true);
  assert.deepEqual(r.calls, [
    ['store', 'es'],
    ['navigate', 'http://x/play'],
  ]);
});

test('a cloud hero saves the choice to the hero before anything else', async () => {
  const r = recorder();
  await chooseLocale({ locale: 'es', current: 'en', ...r, href: 'http://x/' });
  assert.deepEqual(r.calls.map(([name]) => name), ['saveToHero', 'store', 'navigate']);
});

test('if saving to the hero fails, nothing is stored and nothing reloads', async () => {
  const r = recorder();
  const failure = new Error('offline');
  const result = await chooseLocale({
    locale: 'es',
    current: 'en',
    store: r.store,
    navigate: r.navigate,
    saveToHero: async () => {
      throw failure;
    },
    href: 'http://x/',
  });
  assert.deepEqual(result, { changed: false, error: failure });
  assert.deepEqual(r.calls, []);
});
