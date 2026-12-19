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
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseModule, walkWithScopes } from './js-ast.mjs';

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
for (const rel of webFiles) {
  const text = await readFile(path.join(ROOT, rel), 'utf8');
  let ast;
  try {
    ast = parseModule(text);
  } catch {
    continue; // Already reported by node --check above.
  }
  const imported = new Set();
  for (const stmt of ast.body) {
    if (stmt.type === 'ImportDeclaration') {
      for (const spec of stmt.specifiers) {
        if (spec.type === 'ImportSpecifier') imported.add(spec.local.name);
      }
    }
  }
  if (imported.size === 0) continue;
  walkWithScopes(ast, (node, { resolve }) => {
    if (node.type === 'CallExpression' && node.callee.type === 'Identifier' && imported.has(node.callee.name)) {
      const binding = resolve(node.callee.name);
      if (binding && binding.kind !== 'import') {
        const line = node.callee.loc.start.line;
        const name = node.callee.name;
        failures.push(`${rel}:${line}\n    ${name}() is imported, but a local ${name} hides it here. Rename the local.`);
      }
    }
  });
}

if (failures.length > 0) {
  console.error(`Parse check failed with ${failures.length} problem(s):\n`);
  for (const f of failures.sort()) console.error(`  - ${f}\n`);
  process.exit(1);
}
console.log(`Parse check passed: ${files.length} JS modules compile.`);
