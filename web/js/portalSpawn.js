// Portal arrival spawn resolution for Pyria overworld transitions.

const SOLID_ENTITY_TYPES = new Set(['npc', 'workshop', 'chest', 'vault']);

export function isBackwardPortal(entity) {
  return entity?.type === 'portal' && String(entity.id || '').startsWith('portal-back-');
}

function isTileWalkable(mapData, tx, ty) {
  if (!mapData) return false;
  if (tx < 0 || ty < 0 || tx >= mapData.width || ty >= mapData.height) return false;
  if (mapData.layers?.collision?.[ty]?.[tx] === 1) return false;
  for (const ent of mapData.entities || []) {
    if (ent.x === tx && ent.y === ty && SOLID_ENTITY_TYPES.has(ent.type)) {
      return false;
    }
  }
  return true;
}

/**
 * Resolves the tile coordinates where the hero should arrive when stepping
 * backward through a return portal into `targetMap`.
 *
 * Prefers the forward portal in `targetMap` that leads back to `fromRealmId`
 * (or any forward portal in `targetMap` as a fallback), and places the hero
 * on an adjacent walkable tile (south first) so they step out in front of
 * the portal rather than inside it.
 */
export function resolvePortalArrivalSpawn(targetMap, fromRealmId = null) {
  const entities = targetMap?.entities;
  if (!Array.isArray(entities) || entities.length === 0) return null;

  const forwardPortals = entities.filter(
    (ent) => ent.type === 'portal' && !isBackwardPortal(ent)
  );
  if (forwardPortals.length === 0) return null;

  const targetPortal =
    (fromRealmId && forwardPortals.find((ent) => ent.refId === fromRealmId)) ||
    forwardPortals[0];

  const { x, y } = targetPortal;
  const candidates = [
    [x, y + 1],
    [x - 1, y],
    [x + 1, y],
    [x, y - 1],
    [x - 1, y + 1],
    [x + 1, y + 1],
    [x - 1, y - 1],
    [x + 1, y - 1],
    [x, y],
  ];

  for (const [tx, ty] of candidates) {
    if (isTileWalkable(targetMap, tx, ty)) {
      return { x: tx, y: ty };
    }
  }

  return null;
}
