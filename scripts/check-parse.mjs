#!/usr/bin/env node
/**
 * Parse-check every browser-side JS module.
 *
 * `npm run test:web` only loads the 7 modules some test imports, so a syntax
 * error in any of the other 11 (main.js, modals.js, cutscene.js, world.js,
 * sprites.js, audio.js, renderer3d.js and the four n64*.js files) used to ship
 * green: the tests passed while the file would not even parse in a browser.
 * `typecheck` is TypeScript, so it only covers worker/.
 *
 * This spawns `node --check` per file, which is what caught that case.
 *
 * It also fails when a call to an imported function's name actually reaches a
 * local variable that hides the import. A time parameter named `t` hid the
 * i18n `t()` in cutscene3d.js and broke the opening cutscene (issue 214) with
 * "t is not a function", which parses fine and only fails at run time.
 */
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import ts from 'typescript';

const execFileAsync = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIRS = ['web/js', 'scripts'];

const files = [];
for (const dir of DIRS) {
  const abs = path.join(ROOT, dir);
  for (const name of (await readdir(abs)).sort()) {
    if (/\.(js|mjs)$/.test(name)) files.push(path.join(dir, name));
  }
}

const failures = [];
await Promise.all(
  files.map(async (rel) => {
    try {
      await execFileAsync(process.execPath, ['--check', path.join(ROOT, rel)]);
    } catch (err) {
      const detail = String(err.stderr || err.message).trim().split('\n').slice(0, 4).join('\n    ');
      failures.push(`${rel}\n    ${detail}`);
    }
  })
);

// Calls whose name matches one of the file's imports but resolve to a local.
const webFiles = files.filter((rel) => rel.startsWith('web/js/') && !rel.includes('.test.'));
const program = ts.createProgram(
  webFiles.map((rel) => path.join(ROOT, rel)),
  { allowJs: true, checkJs: false, noEmit: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext }
);
const checker = program.getTypeChecker();
for (const rel of webFiles) {
  const sf = program.getSourceFile(path.join(ROOT, rel));
  if (!sf) continue;
  const imported = new Set();
  for (const stmt of sf.statements) {
    const bindings = ts.isImportDeclaration(stmt) && stmt.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) imported.add(el.name.text);
    }
  }
  if (imported.size === 0) continue;
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && imported.has(node.expression.text)) {
      const decl = checker.getSymbolAtLocation(node.expression)?.declarations?.[0];
      if (decl && !ts.isImportSpecifier(decl)) {
        const { line } = sf.getLineAndCharacterOfPosition(node.expression.getStart(sf));
        const name = node.expression.text;
        failures.push(`${rel}:${line + 1}\n    ${name}() is imported, but a local ${name} hides it here. Rename the local.`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

if (failures.length > 0) {
  console.error(`Parse check failed with ${failures.length} problem(s):\n`);
  for (const f of failures.sort()) console.error(`  - ${f}\n`);
  process.exit(1);
}
console.log(`Parse check passed: ${files.length} JS modules compile.`);
