// The language picker: what it shows, and what choosing a language does.
//
// Choosing a language reloads the page rather than re-rendering in place.
// Text comes from many places that each read the locale once (static markup,
// the cached era and map overlays, the localized config, open modals), so a
// reload is the one switch that cannot leave half the screen in the old
// language.
//
// Where the choice is stored matters because of the order init() resolves a
// locale in (see i18n.js): ?lang= first, then the hero's saved preference,
// then this device. So:
//   - it is always stored on this device, which is all a guest has;
//   - for a cloud hero it is also saved on the hero, otherwise the hero's
//     older preference would win on the next load and undo the choice;
//   - ?lang= is dropped from the URL before reloading, or it would win too.

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** The picker is only worth showing when there is more than one language. */
export function hasLanguageChoice(supported) {
  return Array.isArray(supported) && supported.length > 1;
}

/**
 * A labelled <select> of the supported languages, each named in its own
 * language, or '' when there is nothing to choose between.
 */
export function renderLanguageSelectHtml({ id, current, supported, labels, label }) {
  if (!hasLanguageChoice(supported)) return '';
  const options = supported
    .map((locale) => {
      const name = (labels && labels[locale]) || locale;
      const selected = locale === current ? ' selected' : '';
      return `<option value="${escapeHtml(locale)}" lang="${escapeHtml(locale)}"${selected}>${escapeHtml(name)}</option>`;
    })
    .join('');
  return `
    <label class="language-picker" for="${escapeHtml(id)}">
      <span class="language-picker-label">🌐 ${escapeHtml(label)}</span>
      <select id="${escapeHtml(id)}" class="language-picker-select">${options}</select>
    </label>
  `;
}

/** The current URL without ?lang=, which would otherwise override the choice. */
export function urlWithoutLangParam(href) {
  const url = new URL(href);
  url.searchParams.delete('lang');
  return url.toString();
}

/**
 * Applies a language choice. Returns `{ changed, error }`.
 *
 * `saveToHero(locale)` is passed only when a cloud hero is active. If it
 * fails, nothing reloads: reloading would show the hero's old language and
 * look as if the choice had been ignored.
 */
export async function chooseLocale({ locale, current, store, saveToHero = null, navigate, href }) {
  if (!locale || locale === current) return { changed: false, error: null };
  if (saveToHero) {
    try {
      await saveToHero(locale);
    } catch (err) {
      return { changed: false, error: err };
    }
  }
  store(locale);
  navigate(urlWithoutLangParam(href));
  return { changed: true, error: null };
}
