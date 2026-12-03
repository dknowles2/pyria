import test from 'node:test';
import assert from 'node:assert/strict';

import { findMarkupParityProblems } from './i18n-markup-checks.mjs';

test('passes when inline HTML tags match, even if clause order changes', () => {
  const en = 'New blueprint: <strong>{item}</strong> (<code>{call}</code>)';
  const de = 'Neuer Bauplan (<code>{call}</code>): <strong>{item}</strong>';
  assert.deepEqual(findMarkupParityProblems('trial.newBlueprint', en, de), []);
});

test('passes when void HTML tags like <br> match', () => {
  const en = 'Line one<br>Line two<br/>Line three';
  const de = 'Zeile eins<br>Zeile zwei<br/>Zeile drei';
  assert.deepEqual(findMarkupParityProblems('ui.lines', en, de), []);
});

test('flags missing, extra, modified, or unbalanced inline HTML tags', () => {
  assert.match(
    findMarkupParityProblems('ui.bold', '<strong>Important</strong> note', 'Important note').join('\n'),
    /inline HTML tags/
  );
  assert.match(
    findMarkupParityProblems(
      'ui.code',
      'Use <code>say()</code> here',
      'Nutze <code>say()<code> hier'
    ).join('\n'),
    /inline HTML tags/
  );
  assert.match(
    findMarkupParityProblems(
      'ui.attr',
      'Earned <strong style="color: var(--accent-gold);">+{shards}</strong>',
      'Verdient <strong>+{shards}</strong>'
    ).join('\n'),
    /inline HTML tags/
  );
  assert.match(
    findMarkupParityProblems('ui.br', 'First<br>Second', 'Erste Zweite').join('\n'),
    /inline HTML tags/
  );
  assert.match(
    findMarkupParityProblems('ui.order', '<strong>Hi</strong>', '</strong>Hallo<strong>').join('\n'),
    /unbalanced inline HTML tags/
  );
});

test('ignores angle brackets inside backticks and skips HTML tag checks when htmlTags=false', () => {
  assert.deepEqual(
    findMarkupParityProblems('trial.compare', 'Check `a < b` and `b > a`', 'Prüfe `a < b` und `b > a`'),
    []
  );
  // Content tier2_pattern uses Python fill-in tokens like <span> and <code>
  assert.deepEqual(
    findMarkupParityProblems(
      'realms/r/trials/t/hints/tier2_pattern',
      'bridge(<span>)',
      'bruecke(<spannweite>)',
      { htmlTags: false }
    ),
    []
  );
});

test('enforces leading and trailing whitespace parity', () => {
  assert.deepEqual(
    findMarkupParityProblems('pip.where', ' on line {line}', ' in Zeile {line}'),
    []
  );
  assert.deepEqual(
    findMarkupParityProblems('bram.charismaLine', 'Glowing, {hero}! ', 'Strahlend, {hero}! '),
    []
  );

  assert.match(
    findMarkupParityProblems('pip.where', ' on line {line}', 'in Zeile {line}').join('\n'),
    /leading whitespace/
  );
  assert.match(
    findMarkupParityProblems('bram.charismaLine', 'Glowing, {hero}! ', 'Strahlend, {hero}!').join('\n'),
    /trailing whitespace/
  );
  assert.match(
    findMarkupParityProblems('ui.normal', 'Hello', ' Hallo').join('\n'),
    /leading whitespace/
  );
  assert.match(
    findMarkupParityProblems('ui.normal', 'Hello', 'Hallo ').join('\n'),
    /trailing whitespace/
  );
});

test('still checks backticks, placeholders, bold markers, and line breaks', () => {
  assert.match(
    findMarkupParityProblems('t.backticks', 'Run `say("HI")`', 'Führe `say("HALLO")` aus', {
      table: { HI: 'HALLO' },
    }).join('\n'),
    /^$/
  );
  assert.match(
    findMarkupParityProblems('t.backticks', 'Run `say("HI")`', 'Führe `print("HI")` aus').join('\n'),
    /Python in backticks/
  );
  assert.match(
    findMarkupParityProblems('t.vars', 'Hi {hero}', 'Hallo {name}').join('\n'),
    /placeholders/
  );
  assert.match(
    findMarkupParityProblems('t.bold', '**Hi**', '**Hallo').join('\n'),
    /\*\* markers/
  );
  assert.match(
    findMarkupParityProblems('t.lines', 'One\nTwo', 'Eins Zwei').join('\n'),
    /line\(s\)/
  );
});
