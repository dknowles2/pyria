import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { isBackwardPortal, resolvePortalArrivalSpawn } from './portalSpawn.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MAPS_DIR = path.resolve(__dirname, '..', '..', 'content', 'maps');

function makeOpenMap(width, height, entities = [], blocked = []) {
  const collision = Array.from({ length: height }, () => Array(width).fill(0));
  for (const [bx, by] of blocked) {
    collision[by][bx] = 1;
  }
  return {
    width,
    height,
    spawn: { x: 2, y: height - 2 },
    layers: { collision },
    entities,
  };
}

test('isBackwardPortal distinguishes return portals from forward portals and other entities', () => {
  assert.equal(
    isBackwardPortal({ id: 'portal-back-realm-02-ruins', type: 'portal', refId: 'realm-02-ruins' }),
    true
  );
  assert.equal(
    isBackwardPortal({ id: 'portal-to-cavern', type: 'portal', refId: 'realm-03-cavern' }),
    false
  );
  assert.equal(
    isBackwardPortal({ id: 'portal-back-fake', type: 'npc' }),
    false
  );
  assert.equal(isBackwardPortal(null), false);
});

test('resolvePortalArrivalSpawn places hero one tile south of the matching forward portal', () => {
  const map = makeOpenMap(20, 20, [
    { id: 'portal-back-prev', type: 'portal', x: 2, y: 18, refId: 'realm-prev' },
    { id: 'portal-to-next', type: 'portal', x: 15, y: 3, refId: 'realm-next' },
  ]);

  assert.deepEqual(resolvePortalArrivalSpawn(map, 'realm-next'), { x: 15, y: 4 });
});

test('resolvePortalArrivalSpawn prefers forward portal matching fromRealmId over other forward portals', () => {
  const map = makeOpenMap(20, 20, [
    { id: 'portal-to-other', type: 'portal', x: 5, y: 3, refId: 'realm-other' },
    { id: 'portal-to-target', type: 'portal', x: 14, y: 4, refId: 'realm-current' },
  ]);

  assert.deepEqual(resolvePortalArrivalSpawn(map, 'realm-current'), { x: 14, y: 5 });
});

test('resolvePortalArrivalSpawn falls back to first forward portal when fromRealmId is not matched', () => {
  const map = makeOpenMap(20, 20, [
    { id: 'portal-to-next', type: 'portal', x: 12, y: 5, refId: 'realm-next' },
  ]);

  assert.deepEqual(resolvePortalArrivalSpawn(map, 'realm-unknown'), { x: 12, y: 6 });
});

test('resolvePortalArrivalSpawn avoids blocked tiles and solid entities', () => {
  const map = makeOpenMap(
    20,
    20,
    [
      { id: 'portal-to-next', type: 'portal', x: 10, y: 5, refId: 'realm-next' },
      { id: 'npc-blocker', type: 'npc', x: 9, y: 5 },
    ],
    [[10, 6]] // south tile blocked by collision
  );

  // South (10,6) is blocked by collision, west (9,5) is blocked by NPC -> picks east (11,5)
  assert.deepEqual(resolvePortalArrivalSpawn(map, 'realm-next'), { x: 11, y: 5 });
});

test('resolvePortalArrivalSpawn falls back to portal tile itself if all neighbors are blocked', () => {
  const blocked = [
    [10, 6], [9, 5], [11, 5], [10, 4],
    [9, 6], [11, 6], [9, 4], [11, 4],
  ];
  const map = makeOpenMap(
    20,
    20,
    [{ id: 'portal-to-next', type: 'portal', x: 10, y: 5, refId: 'realm-next' }],
    blocked
  );

  assert.deepEqual(resolvePortalArrivalSpawn(map, 'realm-next'), { x: 10, y: 5 });
});

test('resolvePortalArrivalSpawn returns null when map has no forward portal or no walkable tile', () => {
  const noForward = makeOpenMap(10, 10, [
    { id: 'portal-back-prev', type: 'portal', x: 2, y: 8, refId: 'realm-prev' },
  ]);
  assert.equal(resolvePortalArrivalSpawn(noForward, 'realm-next'), null);
  assert.equal(resolvePortalArrivalSpawn(null, 'realm-next'), null);

  const allBlocked = makeOpenMap(
    10,
    10,
    [{ id: 'portal-to-next', type: 'portal', x: 5, y: 5, refId: 'realm-next' }],
    [
      [5, 5], [5, 6], [4, 5], [6, 5], [5, 4],
      [4, 6], [6, 6], [4, 4], [6, 4],
    ]
  );
  assert.equal(resolvePortalArrivalSpawn(allBlocked, 'realm-next'), null);
});

test('every backward portal across all game maps resolves to a walkable tile at the end of its target level', () => {
  const mapFiles = fs
    .readdirSync(MAPS_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'schema.json')
    .sort();

  const mapsByRealm = new Map();
  for (const file of mapFiles) {
    const map = JSON.parse(fs.readFileSync(path.join(MAPS_DIR, file), 'utf8'));
    mapsByRealm.set(map.realmId, map);
  }

  let checked = 0;
  for (const [realmId, map] of mapsByRealm.entries()) {
    const backPortals = (map.entities || []).filter((e) => isBackwardPortal(e));
    for (const backPortal of backPortals) {
      const targetMap = mapsByRealm.get(backPortal.refId);
      assert.ok(targetMap, `${realmId}: missing target map ${backPortal.refId}`);

      const spawn = resolvePortalArrivalSpawn(targetMap, realmId);
      assert.ok(spawn, `${realmId} -> ${backPortal.refId}: failed to resolve backward arrival spawn`);

      const forwardPortal = targetMap.entities.find(
        (e) => e.type === 'portal' && !isBackwardPortal(e) && e.refId === realmId
      );
      assert.ok(forwardPortal, `${backPortal.refId}: missing matching forward portal back to ${realmId}`);

      const dist = Math.hypot(spawn.x - forwardPortal.x, spawn.y - forwardPortal.y);
      assert.ok(
        dist <= 1.5,
        `${realmId} -> ${backPortal.refId}: arrival (${spawn.x},${spawn.y}) is too far from forward portal (${forwardPortal.x},${forwardPortal.y})`
      );
      assert.notDeepEqual(
        spawn,
        { x: targetMap.spawn.x, y: targetMap.spawn.y },
        `${realmId} -> ${backPortal.refId}: should arrive at end of level, not start spawn`
      );
      assert.notEqual(
        targetMap.layers?.collision?.[spawn.y]?.[spawn.x],
        1,
        `${realmId} -> ${backPortal.refId}: arrival (${spawn.x},${spawn.y}) is blocked`
      );
      checked += 1;
    }
  }

  assert.ok(checked > 0, 'expected to verify at least one backward portal');
});
