// Which sky-and-fog look each realm gets in the 64-Bit era.
//
// This is kept apart from n64Renderer.js on purpose: the renderer pulls in the texture
// atlas and the character meshes, so a test that only wants to check the mapping would
// drag thousands of untestable WebGL lines in with it. Nothing here imports anything,
// so n64Biomes.test.mjs can cover it properly.
//
// The look names must match the keys of BIOME_THEMES in n64Renderer.js.

// Realms are keyed by realmId ("realm-64-08-terrace"), not by a map's own id, which
// carries a "map-" prefix. Keying this on the map id matched nothing and quietly left
// every realm on the default look.
export const REALM_BIOMES = {
  'realm-64-01-valley': 'valley',
  'realm-64-07-mesh': 'valley',
  'realm-64-08-terrace': 'observatory',
  'realm-64-09-mounting': 'courtyard',
  'realm-64-10-hive': 'valley',
  'realm-64-11-scale': 'courtyard',
  'realm-64-12-crest': 'sanctum',
  'realm-64-05-workshop': 'sanctum',
  'realm-64-13-signal': 'observatory',
  'realm-64-02-courtyard': 'courtyard',
  'realm-64-14-keystone': 'courtyard',
  'realm-64-04-sanctum': 'sanctum',
};

/**
 * The look a map should render with: the realm's own entry, else a guess from the words
 * in its id and name, else the default valley look.
 *
 * @param {{ id?: string, realmId?: string, name?: string }} map
 * @returns {'valley' | 'courtyard' | 'observatory' | 'sanctum'}
 */
export function biomeKeyForMap(map) {
  const named = REALM_BIOMES[(map?.realmId || '').toLowerCase()];
  if (named) return named;

  const id = (map?.id || '').toLowerCase();
  const name = (map?.name || '').toLowerCase();
  if (
    id.includes('sanctum') || id.includes('crypt') || id.includes('keep') ||
    id.includes('citadel') || id.includes('throne') || id.includes('core') ||
    name.includes('sanctum')
  ) {
    return 'sanctum';
  }
  if (
    id.includes('observatory') || id.includes('star') || id.includes('cloud') ||
    id.includes('cavern') || name.includes('observatory')
  ) {
    return 'observatory';
  }
  if (id.includes('courtyard') || id.includes('ruins') || id.includes('foundry') || name.includes('courtyard')) {
    return 'courtyard';
  }
  return 'valley';
}
