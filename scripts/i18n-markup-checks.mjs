/**
 * Parity checks for translated strings: backtick code spans, `{placeholders}`,
 * `**bold**` markers, line breaks, inline HTML tags, and leading/trailing spaces.
 *
 * Extracted from scripts/validate-i18n.mjs so it can be unit-tested cleanly.
 */

const VOID_HTML_TAGS = new Set(['br', 'hr', 'img', 'wbr']);

/**
 * What a backtick span from English may become in a trial with translated
 * strings: the span with each quoted string (or the whole span, when it is
 * one) translated, or with every occurrence translated, for output spans that
 * join several strings. Without a table it may only stay as it is.
 */
export function spanForms(span, table) {
  const inner = span.slice(1, -1);
  const keys = Object.keys(table || {})
    .filter((en) => table[en] !== en)
    .sort((a, b) => b.length - a.length);
  if (!keys.length) return [span];
  const alt = keys.map((en) => en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const precise =
    table[inner] !== undefined
      ? table[inner]
      : inner.replace(new RegExp(`(["'])(${alt})\\1`, 'g'), (_, q, en) => `${q}${table[en]}${q}`);
  const loose = inner.replace(new RegExp(alt, 'g'), (en) => table[en]);
  return [...new Set([`\`${precise}\``, `\`${loose}\``])];
}

function extractHtmlTags(text) {
  return text.replace(/`[^`]*`/g, '').match(/<\/?[a-zA-Z][\w-]*(?:\s+[^>]*)?\/?>/g) || [];
}

function hasBalancedHtmlTags(tags) {
  const stack = [];
  for (const tag of tags) {
    if (tag.endsWith('/>')) continue;
    const m = tag.match(/^<\/?([a-zA-Z][\w-]*)/);
    const name = m[1].toLowerCase();
    if (VOID_HTML_TAGS.has(name)) continue;
    if (tag.startsWith('</')) {
      if (stack.pop() !== name) return false;
    } else {
      stack.push(name);
    }
  }
  return stack.length === 0;
}

/**
 * Checks that a translated string preserves all machine-read markup and edge
 * spacing from English. Returns an array of problem descriptions (empty if ok).
 */
export function findMarkupParityProblems(
  key,
  english,
  translated,
  { table = null, htmlTags = true } = {}
) {
  const problems = [];
  const spans = (text) => (text.match(/`[^`]*`/g) || []).slice().sort();
  const placeholders = (text) => (text.match(/\{\w+\}/g) || []).slice().sort();

  // In a trial with translated strings, a span quoting one must quote its
  // translation, because that is what the trial's code now says.
  const englishSpans = spans(english);
  const translatedSpans = spans(translated);
  const unmatched = englishSpans.map((span) => spanForms(span, table));
  const extra = [];
  for (const span of translatedSpans) {
    const at = unmatched.findIndex((forms) => forms.includes(span));
    if (at === -1) extra.push(span);
    else unmatched.splice(at, 1);
  }
  if (extra.length || unmatched.length) {
    const expected = englishSpans.map((span) => spanForms(span, table)[0]);
    problems.push(
      `"${key}" changed the Python in backticks: expected ${JSON.stringify(expected)}, ` +
        `translation has ${JSON.stringify(translatedSpans)}`
    );
  }

  const englishVars = placeholders(english);
  const translatedVars = placeholders(translated);
  if (englishVars.join(',') !== translatedVars.join(',')) {
    problems.push(
      `"${key}" changed the placeholders: English has ${JSON.stringify(englishVars)}, ` +
        `translation has ${JSON.stringify(translatedVars)}`
    );
  }

  const bold = (text) => (text.match(/\*\*/g) || []).length;
  if (bold(english) !== bold(translated)) {
    problems.push(`"${key}" has ${bold(translated)} ** markers, English has ${bold(english)}`);
  }

  const lines = (text) => text.split('\n').length;
  if (lines(english) !== lines(translated)) {
    problems.push(
      `"${key}" has ${lines(translated)} line(s), English has ${lines(english)}. ` +
        'Line breaks are layout, not prose.'
    );
  }

  if (htmlTags) {
    const englishHtml = extractHtmlTags(english);
    const translatedHtml = extractHtmlTags(translated);
    const sortedEn = englishHtml.slice().sort();
    const sortedTr = translatedHtml.slice().sort();
    if (JSON.stringify(sortedEn) !== JSON.stringify(sortedTr)) {
      problems.push(
        `"${key}" changed the inline HTML tags: English has ${JSON.stringify(sortedEn)}, ` +
          `translation has ${JSON.stringify(sortedTr)}`
      );
    } else if (hasBalancedHtmlTags(englishHtml) && !hasBalancedHtmlTags(translatedHtml)) {
      problems.push(
        `"${key}" has unbalanced inline HTML tags: ${JSON.stringify(translatedHtml)}`
      );
    }
  }

  const lead = (text) => text.match(/^[ \t]*/)[0];
  const trail = (text) => text.match(/[ \t]*$/)[0];
  if (lead(english) !== lead(translated)) {
    problems.push(
      `"${key}" changed leading whitespace: English starts with ${JSON.stringify(lead(english))}, ` +
        `translation starts with ${JSON.stringify(lead(translated))}`
    );
  }
  if (trail(english) !== trail(translated)) {
    problems.push(
      `"${key}" changed trailing whitespace: English ends with ${JSON.stringify(trail(english))}, ` +
        `translation ends with ${JSON.stringify(trail(translated))}`
    );
  }

  return problems;
}
