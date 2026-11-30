// The 64-Bit era's realms each name one of four sky-and-fog looks. The lookup that does
// that was keyed on the wrong field once already: a map's own id is "map-realm-64-...",
// the realm's is "realm-64-...", so nothing matched and all twelve realms rendered as
// `valley` while the code looked correct. These tests read the real content, so a realm
// added, renamed or removed without touching REALM_BIOMES fails here.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { REALM_BIOMES, biomeKeyForMap } from './n64Biomes.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const era = JSON.parse(fs.readFileSync(path.join(ROOT, 'content/eras/era-04-64bit.json'), 'utf-8'));
const realms = era.realms.map((r) => ({ id: r.id, name: r.name }));

// What the renderer is actually handed: content/maps/<realmId>.json.
function mapFor(realmId) {
  const file = path.join(ROOT, 'content/maps', `${realmId}.json`);
  const map = JSON.parse(fs.readFileSync(file, 'utf-8'));
  return { id: map.id, realmId: map.realmId, name: map.name };
}

test('every 64-Bit realm names a look that exists', () => {
  for (const realm of realms) {
    const named = REALM_BIOMES[realm.id];
    assert.ok(named, `${realm.id} (${realm.name}) has no REALM_BIOMES entry`);
    assert.equal(
      biomeKeyForMap(mapFor(realm.id)),
      named,
      `${realm.id} does not get the "${named}" look the table asks for`
    );
  }
});

test('REALM_BIOMES has no entry for a realm that is gone', () => {
  const live = new Set(realms.map((r) => r.id));
  for (const id of Object.keys(REALM_BIOMES)) {
    assert.ok(live.has(id), `REALM_BIOMES still lists "${id}", which is not a 64-Bit realm`);
  }
});

test('the era does not render as one look', () => {
  // The bug this guards: the lookup silently missing, so every realm fell back to valley.
  const used = new Set(realms.map((r) => biomeKeyForMap(mapFor(r.id))));
  assert.ok(used.size >= 3, `the 64-Bit realms only use ${[...used].join(', ')}`);
  const valley = realms.filter((r) => biomeKeyForMap(mapFor(r.id)) === 'valley');
  assert.ok(valley.length < realms.length / 2, `${valley.length} of ${realms.length} realms fall back to valley`);
});

test('a realm with no entry still falls back by name', () => {
  assert.equal(biomeKeyForMap({ id: 'map-realm-01-meadow', realmId: 'realm-01-meadow', name: 'Whispering Meadow' }), 'valley');
  assert.equal(biomeKeyForMap({ id: 'map-realm-06-crypt', realmId: 'realm-06-crypt', name: 'Sunken Crypt' }), 'sanctum');
  assert.equal(biomeKeyForMap({}), 'valley');
});

test('every look the table names exists in the renderer', () => {
  // n64Biomes.js is deliberately free of the renderer's WebGL imports, so the two can
  // drift: a look renamed in BIOME_THEMES would leave this table pointing at nothing.
  const renderer = fs.readFileSync(path.join(ROOT, 'web/js/n64Renderer.js'), 'utf-8');
  const themes = new Set([...renderer.matchAll(/^ {2}(\w+): \{\n {4}key: '(\w+)'/gm)].map((m) => m[2]));
  assert.ok(themes.size >= 4, `could not read BIOME_THEMES out of n64Renderer.js (found ${[...themes]})`);
  for (const look of new Set(Object.values(REALM_BIOMES))) {
    assert.ok(themes.has(look), `REALM_BIOMES names the look "${look}", which BIOME_THEMES does not define`);
  }
  // The fallbacks in biomeKeyForMap can return these without the table naming them.
  for (const look of ['valley', 'courtyard', 'observatory', 'sanctum']) {
    assert.ok(themes.has(look), `biomeKeyForMap can return "${look}", which BIOME_THEMES does not define`);
  }
});
