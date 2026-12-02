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
import path from 'node:path';
import ts from 'typescript';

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

/** Builds a TypeScript program over in-memory sources so tests need no files. */
function createProgram(sources) {
  const options = {
    allowJs: true,
    checkJs: false,
    noEmit: true,
    noResolve: true,
    target: ts.ScriptTarget.ESNext,
    module: ts.ModuleKind.ESNext,
  };
  const byName = new Map(sources.map((s) => [path.resolve('/virtual', s.rel), s]));
  const host = ts.createCompilerHost(options);
  host.fileExists = (name) => byName.has(path.resolve(name));
  host.readFile = (name) => byName.get(path.resolve(name))?.text;
  host.getSourceFile = (name, languageVersion) => {
    const source = byName.get(path.resolve(name));
    return source ? ts.createSourceFile(name, source.text, languageVersion, true) : undefined;
  };
  const program = ts.createProgram([...byName.keys()], options, host);
  return { program, byName };
}

/** True when `node` runs only once some function or constructor is called. */
function runsLater(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isFunctionLike(p)) return true;
    // A non-static class field initializer runs per instance, inside the
    // constructor. A static one runs when the class is defined.
    if (ts.isPropertyDeclaration(p) && ts.isClassLike(p.parent)) {
      const isStatic = ts.getCombinedModifierFlags(p) & ts.ModifierFlags.Static;
      if (!isStatic) return true;
    }
    if (ts.isClassStaticBlockDeclaration?.(p)) return false;
  }
  return false;
}

/**
 * @param {{ rel: string, text: string }[]} sources web/js modules to check
 * @param {Record<string, string>} english the English UI catalog
 * @returns {string[]} one "file:line: problem" string per problem found
 */
export function checkI18nCalls(sources, english) {
  const problems = [];
  const { program, byName } = createProgram(sources);
  const checker = program.getTypeChecker();
  const specifiers = new Map();

  for (const [fileName, source] of byName) {
    const sf = program.getSourceFile(fileName);
    if (!sf) continue;
    const at = (node) => `${source.rel}:${sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1}`;

    for (const stmt of sf.statements) {
      if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const spec = stmt.moduleSpecifier.text;
        if (isI18nSpecifier(spec)) specifiers.set(source.rel, spec);
      }
    }

    const visit = (node) => {
      if (ts.isStringLiteral(node) && /\$\{\s*t(Plural)?\(/.test(node.text)) {
        problems.push(
          `${at(node)}: \${t(...)} is inside a plain quoted string, so it shows as text. Use backticks.`
        );
      }
      if (
        ts.isCallExpression(node) &&
        ts.isIdentifier(node.expression) &&
        HELPERS.has(node.expression.text)
      ) {
        checkCall(node, sf, at);
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }

  function checkCall(call, sf, at) {
    const name = call.expression.text;

    // 1. The name must reach the i18n.js import.
    const decl = checker.getSymbolAtLocation(call.expression)?.declarations?.[0];
    if (!decl) {
      problems.push(`${at(call)}: calls ${name}() but never imports it from i18n.js`);
    } else if (!ts.isImportSpecifier(decl)) {
      problems.push(
        `${at(call)}: ${name}() here calls a local variable or parameter named ${name}, ` +
          `not the ${name}() from i18n.js. Rename the local.`
      );
    } else {
      const spec = decl.parent.parent.parent.moduleSpecifier;
      if (!ts.isStringLiteral(spec) || !isI18nSpecifier(spec.text)) {
        problems.push(`${at(call)}: ${name}() is imported from ${spec.getText(sf)}, not i18n.js`);
      }
    }

    // 2. Not at module scope.
    if (!runsLater(call)) {
      problems.push(
        `${at(call)}: ${name}() runs when the module loads, before init() sets the locale, ` +
          'so it freezes English. Call it inside a function.'
      );
    }

    // 3. The key must exist.
    const keyArg = call.arguments[0];
    if (!keyArg || !(ts.isStringLiteral(keyArg) || ts.isNoSubstitutionTemplateLiteral(keyArg))) {
      return; // A key built at run time; validate-i18n checks key tables instead.
    }
    const key = keyArg.text;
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
    if (varsArg && !ts.isObjectLiteralExpression(varsArg)) return; // Built elsewhere.
    const given = new Set();
    for (const prop of varsArg?.properties || []) {
      if (ts.isSpreadAssignment(prop) || !prop.name || ts.isComputedPropertyName(prop.name)) return;
      given.add(prop.name.text);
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
