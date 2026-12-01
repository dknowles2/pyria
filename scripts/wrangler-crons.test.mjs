import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// worker/index.ts routes scheduled() by the cron string, so a schedule edited
// in only one place would silently send the error-filing run to the weekly
// digest instead.
test('the error-filing cron in worker/jsErrors.ts is a trigger in wrangler.jsonc', () => {
  const src = fs.readFileSync(path.join(ROOT, 'worker/jsErrors.ts'), 'utf8');
  const cron = src.match(/export const JS_ERROR_CRON = '([^']+)'/)?.[1];
  assert.ok(cron, 'JS_ERROR_CRON is declared');
  const wrangler = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
  const crons = wrangler.match(/"crons"\s*:\s*\[([^\]]*)\]/)?.[1] ?? '';
  const listed = [...crons.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(listed.includes(cron), `wrangler.jsonc crons ${JSON.stringify(listed)} include ${cron}`);
  assert.ok(listed.includes('0 23 * * SUN'), 'the weekly digest trigger is still there');
});
