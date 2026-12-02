// Interactive 128-Bit Cel-Shaded 3D Engine Explorer & Character Showcase Controller
import { SpriteManager } from './js/sprites.js';
import { WorldEngine } from './js/world.js';
import { drawHero128Portrait, drawPip128Portrait, drawNpc128Portrait } from './js/cel128Portrait.js';

const canvas = document.getElementById('world-canvas');
const realmSelect = document.getElementById('realm-select');
const realmDesc = document.getElementById('realm-desc');
const posReadout = document.getElementById('pos-readout');
const galleryEl = document.getElementById('portrait-gallery');

const [eraData, spriteManifest, tilesetManifest] = await Promise.all([
  fetch('/content/eras/era-05-128bit.json').then((r) => r.json()),
  fetch('/assets/sprites/manifest.json').then((r) => r.json()),
  fetch('/assets/tilesets/manifest.json').then((r) => r.json()),
]);

const sprites = new SpriteManager(spriteManifest, tilesetManifest);
const save = {
  heroName: 'Kai',
  visualEra: '128bit',
  eraId: 'era-05-128bit',
  realmId: eraData.realms[0].id,
  appearance: {
    skin: 'warm_tan',
    hair: 'spiky',
    tunic: 'emerald',
    hat: '',
    cape: '',
    pipScarf: '',
  },
  solvedTrials: [],
  openedChests: [],
  rescuedDragons: [],
};

const world = new WorldEngine(canvas, sprites, {
  onInteract: (ent) => {
    realmDesc.textContent = `Interacted with ${ent.label} (${ent.type})!`;
  },
});

let currentMap = null;

async function loadRealm(realmId) {
  const realm = eraData.realms.find((r) => r.id === realmId) || eraData.realms[0];
  try {
    const res = await fetch(`/content/maps/${realm.id}.json`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const mapData = await res.json();
    currentMap = mapData;
    save.realmId = realm.id;
    world.loadMap(mapData, save);
    world.setEraKey('128bit');
    realmDesc.textContent = `${realm.name} — ${realm.description}`;
  } catch (err) {
    realmDesc.textContent = `Could not load ${realm.name} (is the local server running?): ${err.message}`;
  }
}

for (const r of eraData.realms) {
  const opt = document.createElement('option');
  opt.value = r.id;
  opt.textContent = `${r.order}. ${r.name} (${r.dragon.name})`;
  realmSelect.appendChild(opt);
}

realmSelect.addEventListener('change', () => {
  realmSelect.blur();
  loadRealm(realmSelect.value);
});
document.getElementById('btn-spawn').addEventListener('click', () => {
  if (!currentMap) return;
  world.loadMap(currentMap, save, currentMap.spawn);
});
document.getElementById('btn-shrine').addEventListener('click', () => {
  if (!currentMap) return;
  const vault = currentMap.entities.find((e) => e.type === 'vault');
  if (vault) {
    world.loadMap(currentMap, save, { x: vault.x, y: Math.min(currentMap.height - 3, vault.y + 3) });
  }
});

// Portrait Gallery
const CAST = [
  { kind: 'hero', label: 'Hero' },
  { kind: 'pip', label: 'Pip' },
  { kind: 'npc', key: 'elder_ada', label: 'Elder Ada' },
  { kind: 'npc', key: 'bram', label: 'Bram' },
  { kind: 'npc', key: 'lord_null', label: 'Lord Null' },
  { kind: 'npc', key: 'zephyr', label: 'Zephyr' },
  { kind: 'npc', key: 'coralyn', label: 'Coralyn' },
  { kind: 'npc', key: 'solaris', label: 'Solaris' },
  { kind: 'npc', key: 'glimmer', label: 'Glimmer' },
  { kind: 'npc', key: 'stratos', label: 'Stratos' },
  { kind: 'npc', key: 'celestia', label: 'Celestia' },
];

const portraitCanvases = CAST.map((item) => {
  const card = document.createElement('div');
  card.className = 'card';
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const label = document.createElement('span');
  label.textContent = item.label;
  card.appendChild(c);
  card.appendChild(label);
  galleryEl.appendChild(card);
  return { item, canvas: c, ctx: c.getContext('2d') };
});

function redrawPortraits() {
  for (const entry of portraitCanvases) {
    const { item, canvas: c, ctx } = entry;
    ctx.clearRect(0, 0, c.width, c.height);
    if (item.kind === 'hero') {
      drawHero128Portrait(ctx, save.appearance, 'down', 0, 0, 0, c.width, c.height);
    } else if (item.kind === 'pip') {
      drawPip128Portrait(ctx, save.appearance, 'down', 0, 0, 0, c.width, c.height);
    } else {
      drawNpc128Portrait(ctx, item.key, 'down', 0, 0, c.width, c.height, 0.5);
    }
  }
}

function bindOpt(id, key) {
  document.getElementById(id).addEventListener('change', (e) => {
    save.appearance[key] = e.target.value;
    redrawPortraits();
  });
}
bindOpt('opt-skin', 'skin');
bindOpt('opt-hair', 'hair');
bindOpt('opt-tunic', 'tunic');
bindOpt('opt-hat', 'hat');
bindOpt('opt-cape', 'cape');
bindOpt('opt-scarf', 'pipScarf');

await loadRealm(eraData.realms[0].id);
redrawPortraits();

setInterval(() => {
  posReadout.textContent = `x: ${world.hero.x.toFixed(1)}, y: ${world.hero.y.toFixed(1)}`;
}, 250);
