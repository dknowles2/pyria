import test from 'node:test';
import assert from 'node:assert/strict';

const {
  DEFAULT_LOCALE,
  LOCALE_LABELS,
  SUPPORTED_LOCALES,
  applyDomTranslations,
  flattenCatalog,
  getLocale,
  getMissingKeys,
  initI18n,
  interpolate,
  isLocalPreview,
  normalizeLocale,
  readBrowserLocaleSources,
  resetI18nForTests,
  resolveLocale,
  setCatalog,
  setLocale,
  t,
  tPlural,
} = await import('./i18n.js');
const { messages: englishMessages } = await import('../i18n/en.js');
const { sourceHash } = await import('./contentI18n.js');

const SUPPORTED = ['en', 'es', 'pt-BR'];

test('normalizeLocale matches exactly, then by language subtag', () => {
  assert.equal(normalizeLocale('es', SUPPORTED), 'es');
  assert.equal(normalizeLocale('pt-BR', SUPPORTED), 'pt-BR');
  // A region we do not ship falls back to the language we do.
  assert.equal(normalizeLocale('es-MX', SUPPORTED), 'es');
  assert.equal(normalizeLocale('pt-PT', SUPPORTED), 'pt-BR');
  // Case and underscore forms still resolve.
  assert.equal(normalizeLocale('PT_br', SUPPORTED), 'pt-BR');
  // Nothing we ship.
  assert.equal(normalizeLocale('de', SUPPORTED), null);
  assert.equal(normalizeLocale('', SUPPORTED), null);
  assert.equal(normalizeLocale(null, SUPPORTED), null);
});

test('resolveLocale honours the documented precedence order', () => {
  // ?lang= beats a hero preference, which beats this browser, which beats the device.
  assert.equal(
    resolveLocale(
      { query: 'pt-BR', savedPreference: 'es', stored: 'es', navigatorLanguages: ['es'] },
      SUPPORTED
    ),
    'pt-BR'
  );
  assert.equal(
    resolveLocale({ savedPreference: 'es', stored: 'pt-BR', navigatorLanguages: ['pt-BR'] }, SUPPORTED),
    'es'
  );
  assert.equal(resolveLocale({ stored: 'es', navigatorLanguages: ['pt-BR'] }, SUPPORTED), 'es');
  assert.equal(resolveLocale({ navigatorLanguages: ['pt-BR'] }, SUPPORTED), 'pt-BR');
  // An unsupported source is skipped rather than ending resolution.
  assert.equal(resolveLocale({ query: 'de', savedPreference: 'es' }, SUPPORTED), 'es');
  assert.equal(resolveLocale({ navigatorLanguages: ['de', 'fr', 'es'] }, SUPPORTED), 'es');
  // Nothing usable anywhere.
  assert.equal(resolveLocale({}, SUPPORTED), DEFAULT_LOCALE);
  assert.equal(resolveLocale({ query: 'de' }, SUPPORTED), DEFAULT_LOCALE);
});

test('interpolate substitutes known vars and leaves unknown ones visible', () => {
  assert.equal(interpolate('Hi {name}!', { name: 'Ada' }), 'Hi Ada!');
  assert.equal(interpolate('{a} then {a}', { a: 'x' }), 'x then x');
  // An unresolved placeholder stays in place so it is obvious in review,
  // rather than silently becoming "undefined" in front of a child.
  assert.equal(interpolate('{a} and {b}', { a: 1 }), '1 and {b}');
  assert.equal(interpolate('no vars', null), 'no vars');
});

test('English is available with no fetch, so keys never show through', () => {
  // The catalog is in the module graph, which is what makes this synchronous.
  assert.equal(getLocale(), DEFAULT_LOCALE);
  assert.equal(t('pip.success'), 'Chirp! Your Python spell worked like a charm!');
  assert.match(t('pip.name.variable', { where: '', name: 'drago' }), /'drago'/);
});

test('t falls back per key, so a part-translated locale still ships', () => {
  setCatalog('es', { 'pip.success': '¡Pío! Tu hechizo funcionó.' });
  setLocale('es');
  assert.equal(t('pip.success'), '¡Pío! Tu hechizo funcionó.');
  // A key this locale has not translated yet renders in English rather than
  // blanking or showing the key: that is what lets a locale ship at 60%.
  assert.match(t('pip.zeroDivision', { where: '' }), /divide by zero/);
  setLocale(DEFAULT_LOCALE);
});

test('an unknown key returns the key and is reported, not thrown', () => {
  const before = getMissingKeys().length;
  assert.equal(t('no.such.key'), 'no.such.key');
  assert.ok(getMissingKeys().includes('no.such.key'));
  assert.ok(getMissingKeys().length > before);
});

test('tPlural picks the CLDR category for the active locale', () => {
  setCatalog('es', { 'runes.one': '{count} runa', 'runes.other': '{count} runas' });
  setLocale('es');
  assert.equal(tPlural('runes', 1), '1 runa');
  assert.equal(tPlural('runes', 5), '5 runas');
  setLocale(DEFAULT_LOCALE);
});

test('tPlural falls back to .other when a category is missing', () => {
  setCatalog('en', { ...englishMessages, 'bits.other': '{count} Bits' });
  setLocale(DEFAULT_LOCALE);
  assert.equal(tPlural('bits', 1), '1 Bits');
  setCatalog('en', englishMessages);
});

test('initI18n keeps English when a locale catalog cannot be loaded', async () => {
  const locale = await initI18n('es', async () => {
    throw new Error('404');
  });
  // A missing catalog must not stop the game booting.
  assert.equal(locale, DEFAULT_LOCALE);
  assert.equal(t('pip.success'), 'Chirp! Your Python spell worked like a charm!');
});

test('initI18n ignores a locale we do not ship', async () => {
  let fetched = false;
  const locale = await initI18n('fr', async () => {
    fetched = true;
    return {};
  });
  assert.equal(locale, DEFAULT_LOCALE);
  assert.equal(fetched, false, 'should not fetch a catalog for an unsupported locale');
});

test('SUPPORTED_LOCALES only lists locales that have a catalog', () => {
  // 'en' is the module; every other entry must have web/i18n/<locale>.json,
  // which scripts/validate-i18n.mjs enforces. Here we just pin the invariant
  // that English is always present.
  assert.ok(SUPPORTED_LOCALES.includes('en'));
});

test('applyDomTranslations rewrites text and attributes it is pointed at', () => {
  const made = [];
  const el = (attrs, text = '') => {
    const node = {
      attrs,
      textContent: text,
      getAttribute: (name) => (name in node.attrs ? node.attrs[name] : null),
      setAttribute: (name, value) => {
        node.attrs[name] = value;
      },
    };
    made.push(node);
    return node;
  };

  const textNode = el({ 'data-i18n': 'pip.success' }, 'stale');
  const attrNode = el({ 'data-i18n-attr': 'title:pip.zeroDivision,aria-label:pip.index' });
  const emptyKey = el({ 'data-i18n': '' }, 'untouched');

  const root = {
    querySelectorAll: (selector) =>
      selector === '[data-i18n]' ? [textNode, emptyKey] : [attrNode],
  };

  const count = applyDomTranslations(root);
  assert.equal(count, 3);
  assert.equal(textNode.textContent, 'Chirp! Your Python spell worked like a charm!');
  assert.match(attrNode.attrs.title, /divide by zero/);
  assert.match(attrNode.attrs['aria-label'], /past the end of a list/);
  assert.equal(emptyKey.textContent, 'untouched', 'an empty key is skipped');
});

test('applyDomTranslations tolerates a missing root', () => {
  assert.equal(applyDomTranslations(null), 0);
  assert.equal(applyDomTranslations({}), 0);
});

test('flattenCatalog keeps live translations and drops the rest', () => {
  const english = { a: 'Save', b: 'Close', c: 'Next', d: 'Back', e: 'Run' };
  const flat = flattenCatalog(
    {
      a: { src: sourceHash('Save'), en: 'Save', text: 'Guardar' },
      // Untranslated: falls back to English.
      b: { src: sourceHash('Close'), en: 'Close', text: '' },
      // Marked stale by the scaffold tool.
      c: { src: sourceHash('Nxt'), en: 'Next', enBefore: 'Nxt', text: 'Sig', stale: true },
      // Not marked, but translated from English that has since changed.
      d: { src: sourceHash('Go back'), text: 'Volver' },
      // A bare string has no source to check, so it is taken as is.
      e: 'Ejecutar',
    },
    english
  );
  assert.deepEqual(flat, { a: 'Guardar', e: 'Ejecutar' });
});

test('an empty translation renders English, never a blank', () => {
  setCatalog('es', { 'pip.success': '' });
  setLocale('es');
  assert.equal(t('pip.success'), englishMessages['pip.success']);
  setLocale(DEFAULT_LOCALE);
});

test('an empty plural form falls back to English for that form', () => {
  setCatalog('es', { 'runes.one': '', 'runes.other': '{count} runas' });
  setCatalog('en', { ...englishMessages, 'runes.one': '{count} rune', 'runes.other': '{count} runes' });
  setLocale('es');
  assert.equal(tPlural('runes', 1), '1 rune');
  assert.equal(tPlural('runes', 3), '3 runas');
  setLocale(DEFAULT_LOCALE);
  setCatalog('en', englishMessages);
});

test('isLocalPreview recognizes loopback dev hosts and rejects production hosts', () => {
  assert.equal(isLocalPreview({ hostname: 'localhost' }), true);
  assert.equal(isLocalPreview({ hostname: '127.0.0.1' }), true);
  assert.equal(isLocalPreview({ hostname: '[::1]' }), true);
  assert.equal(isLocalPreview({ hostname: 'pyria.localhost' }), true);
  assert.equal(isLocalPreview({ href: 'http://127.0.0.1:8080/?lang=de' }), true);
  assert.equal(isLocalPreview({ hostname: 'play.pyria.dev' }), false);
  assert.equal(isLocalPreview({ href: 'https://play.pyria.dev/?lang=de' }), false);
  assert.equal(isLocalPreview(null), false);
});

test('normalizeLocale and resolveLocale allow unshipped ?lang= only in preview mode', () => {
  assert.equal(normalizeLocale('de', ['en'], { allowUnshipped: true }), 'de');
  assert.equal(normalizeLocale('PT_br', ['en'], { allowUnshipped: true }), 'pt-BR');
  assert.equal(normalizeLocale('es-419', ['en'], { allowUnshipped: true }), 'es-419');
  assert.equal(normalizeLocale('en-US', ['en'], { allowUnshipped: true }), 'en');
  assert.equal(normalizeLocale('../etc', ['en'], { allowUnshipped: true }), null);
  assert.equal(normalizeLocale('German', ['en'], { allowUnshipped: true }), null);

  assert.equal(
    resolveLocale({ query: 'de', savedPreference: 'es' }, ['en', 'es'], { allowUnshipped: true }),
    'de'
  );
  assert.equal(
    resolveLocale({ query: 'de', savedPreference: 'es', allowUnshipped: true }, ['en', 'es'], {
      allowUnshipped: false,
    }),
    'es'
  );
  assert.equal(
    resolveLocale(
      { savedPreference: 'de', stored: 'de', navigatorLanguages: ['de'] },
      ['en'],
      { allowUnshipped: true }
    ),
    DEFAULT_LOCALE
  );
});

test('initI18n loads an unshipped locale in preview mode and falls back if missing', async () => {
  resetI18nForTests();
  try {
    const loaded = await initI18n(
      'de',
      async (locale) => {
        assert.equal(locale, 'de');
        return { 'pip.success': 'Piep! Dein Python-Zauber hat geklappt!' };
      },
      { allowUnshipped: true }
    );
    assert.equal(loaded, 'de');
    assert.equal(getLocale(), 'de');
    assert.equal(t('pip.success'), 'Piep! Dein Python-Zauber hat geklappt!');
    assert.match(t('pip.zeroDivision', { where: '' }), /divide by zero/);

    resetI18nForTests();
    const missing = await initI18n(
      'fr',
      async () => {
        throw new Error('404');
      },
      { allowUnshipped: true }
    );
    assert.equal(missing, DEFAULT_LOCALE);
    assert.equal(getLocale(), DEFAULT_LOCALE);
  } finally {
    resetI18nForTests();
  }
});

test('browser ?lang=fr previews locally via window.location and stays disabled in production', async () => {
  const prevWindow = globalThis.window;
  resetI18nForTests();
  try {
    globalThis.window = { location: { href: 'http://127.0.0.1:8080/?lang=fr', hostname: '127.0.0.1' } };
    const localSources = readBrowserLocaleSources();
    assert.equal(localSources.allowUnshipped, true);
    const localResolved = resolveLocale(localSources);
    assert.equal(localResolved, 'fr');
    const active = await initI18n(localResolved, async () => ({ 'pip.success': 'Cui-cui !' }));
    assert.equal(active, 'fr');
    assert.equal(t('pip.success'), 'Cui-cui !');

    resetI18nForTests();
    globalThis.window = { location: { href: 'http://localhost:8080/', hostname: 'localhost' } };
    let fetchedWithoutQuery = false;
    assert.equal(
      await initI18n('fr', async () => {
        fetchedWithoutQuery = true;
        return {};
      }),
      DEFAULT_LOCALE
    );
    assert.equal(fetchedWithoutQuery, false);

    resetI18nForTests();
    globalThis.window = {
      location: { href: 'https://play.pyria.dev/?lang=fr', hostname: 'play.pyria.dev' },
    };
    const prodSources = readBrowserLocaleSources();
    assert.equal(prodSources.allowUnshipped, false);
    assert.equal(resolveLocale(prodSources), DEFAULT_LOCALE);
    let fetchedInProd = false;
    assert.equal(
      await initI18n('fr', async () => {
        fetchedInProd = true;
        return {};
      }),
      DEFAULT_LOCALE
    );
    assert.equal(fetchedInProd, false);
    assert.deepEqual(SUPPORTED_LOCALES, ['en', 'de']);
    assert.deepEqual(LOCALE_LABELS, { en: 'English', de: 'Deutsch' });
  } finally {
    resetI18nForTests();
    if (prevWindow === undefined) delete globalThis.window;
    else globalThis.window = prevWindow;
  }
});
