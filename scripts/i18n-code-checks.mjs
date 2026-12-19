/**
 * Checks on how web/js code calls the translation helpers t() and tPlural().
 *
 * These need a real parser, not regular expressions. Each one exists because
 * a bug of that kind shipped or nearly shipped, and each fails only at run
 * time, often deep inside a realm or mid-cutscene where no test reaches:
 *
 *   - A module called t() without importing it, so the line threw a
 *     ReferenceError (main.js, cutscene3d.js; fixed in #206).
 *   - A parameter named `t` hid the imported t(), so the line threw
 *     "t is not a function" and broke the opening cutscene (#214).
 *
 * The rules, in the order checkI18nCalls() reports them:
 *   1. Every t()/tPlural() call resolves to the import from i18n.js, not to a
 *      local with the same name and not to nothing.
 *   2. No call runs at module scope. The locale is settled by init() after the
 *      imports run, so a module-level t() freezes English.
 *   3. A literal key, in any quote style, exists in the English catalog.
 *   4. Every {placeholder} in the English text gets a value, and every value
 *      passed is used by the text. A placeholder left out shows to the player
 *      as "{name}".
 *   5. No `${t(...)}` sits inside a plain quoted string, where it is shown as
 *      literal text instead of running.
 *   6. Every module imports i18n.js with the same specifier. Two different
 *      `?v=` tags load two copies of the module, and a locale set on one copy
 *      never reaches modules holding the other.
 */
import { parseModule, walkWithScopes } from './js-ast.mjs';

const HELPERS = new Set(['t', 'tPlural']);

/**
 * Placeholders a caller fills in after t() returns, so the call itself
 * correctly passes no value. Keyed by placeholder, with the key prefix it is
 * allowed under: playCutscene() replaces {heroName} in every beat it shows.
 */
export const LATE_PLACEHOLDERS = { heroName: 'cutscene.' };

const PLACEHOLDER = /\{(\w+)\}/g;
const placeholdersIn = (text) => new Set([...String(text).matchAll(PLACEHOLDER)].map((m) => m[1]));

function isI18nSpecifier(text) {
  return /(^|\/)i18n\.js(\?|$)/.test(text);
}

function staticStringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0) {
    return node.quasis[0]?.value?.cooked ?? null;
  }
  return null;
}

/**
 * @param {{ rel: string, text: string }[]} sources web/js modules to check
 * @param {Record<string, string>} english the English UI catalog
 * @returns {string[]} one "file:line: problem" string per problem found
 */
export function checkI18nCalls(sources, english) {
  const problems = [];
  const specifiers = new Map();

  for (const source of sources) {
    const ast = parseModule(source.text);
    const at = (node) => `${source.rel}:${node.loc.start.line}`;

    for (const stmt of ast.body) {
      if (stmt.type === 'ImportDeclaration' && typeof stmt.source.value === 'string') {
        const spec = stmt.source.value;
        if (isI18nSpecifier(spec)) specifiers.set(source.rel, spec);
      }
    }

    walkWithScopes(ast, (node, { resolve, runsLater }) => {
      if (node.type === 'Literal' && typeof node.value === 'string' && /\$\{\s*t(Plural)?\(/.test(node.value)) {
        problems.push(
          `${at(node)}: \${t(...)} is inside a plain quoted string, so it shows as text. Use backticks.`
        );
      }
      if (
        node.type === 'CallExpression' &&
        node.callee.type === 'Identifier' &&
        HELPERS.has(node.callee.name)
      ) {
        checkCall(node, resolve, runsLater, at);
      }
    });
  }

  function checkCall(call, resolve, runsLater, at) {
    const name = call.callee.name;

    // 1. The name must reach the i18n.js import.
    const binding = resolve(name);
    if (!binding) {
      problems.push(`${at(call)}: calls ${name}() but never imports it from i18n.js`);
    } else if (binding.kind !== 'import') {
      problems.push(
        `${at(call)}: ${name}() here calls a local variable or parameter named ${name}, ` +
          `not the ${name}() from i18n.js. Rename the local.`
      );
    } else if (!isI18nSpecifier(binding.specifier)) {
      problems.push(`${at(call)}: ${name}() is imported from '${binding.specifier}', not i18n.js`);
    }

    // 2. Not at module scope.
    if (!runsLater) {
      problems.push(
        `${at(call)}: ${name}() runs when the module loads, before init() sets the locale, ` +
          'so it freezes English. Call it inside a function.'
      );
    }

    // 3. The key must exist.
    const key = staticStringValue(call.arguments[0]);
    if (key === null) {
      return; // A key built at run time; validate-i18n checks key tables instead.
    }
    let texts;
    if (name === 't') {
      if (!(key in english)) {
        problems.push(`${at(call)}: t('${key}') names a key that web/i18n/en.js does not define`);
        return;
      }
      texts = [english[key]];
    } else {
      texts = Object.keys(english)
        .filter((k) => k.startsWith(`${key}.`))
        .map((k) => english[k]);
      if (!(`${key}.other` in english)) {
        problems.push(`${at(call)}: tPlural('${key}') has no '${key}.other' entry in web/i18n/en.js`);
        return;
      }
    }

    // 4. Placeholders and passed values must match.
    const varsArg = name === 't' ? call.arguments[1] : call.arguments[2];
    if (varsArg && varsArg.type !== 'ObjectExpression') return; // Built elsewhere.
    const given = new Set();
    for (const prop of varsArg?.properties || []) {
      if (prop.type === 'SpreadElement' || prop.computed) return;
      const propName = prop.key.type === 'Identifier' ? prop.key.name : String(prop.key.value);
      given.add(propName);
    }
    const needed = new Set();
    for (const text of texts) for (const p of placeholdersIn(text)) needed.add(p);
    if (name === 'tPlural') {
      needed.delete('count');
      given.delete('count');
    }
    for (const p of needed) {
      if (given.has(p)) continue;
      const laterPrefix = LATE_PLACEHOLDERS[p];
      if (laterPrefix && key.startsWith(laterPrefix)) continue;
      problems.push(`${at(call)}: '${key}' uses {${p}} but this call passes no value for it`);
    }
    for (const p of given) {
      if (!needed.has(p)) {
        problems.push(`${at(call)}: passes '${p}' but the text of '${key}' has no {${p}}`);
      }
    }
  }

  // 6. One i18n.js module instance.
  const distinct = new Set(specifiers.values());
  if (distinct.size > 1) {
    const list = [...specifiers].map(([rel, spec]) => `${rel} → ${spec}`).join(', ');
    problems.push(
      `i18n.js is imported under ${distinct.size} different specifiers, which loads separate copies ` +
        `with separate locale state. Make them identical: ${list}`
    );
  }

  return problems;
}
