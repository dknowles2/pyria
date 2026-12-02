// Modular Sprite & Tileset Renderer matching assets/sprites/manifest.json & assets/tilesets/manifest.json
import {
  drawHero3DPortrait as drawHero32Portrait,
  drawPip3DPortrait as drawPip32Portrait,
  drawNpc3DPortrait as drawNpc32Portrait,
  drawHeroAndPip3DPreview as drawHeroAndPip32Preview,
} from './renderer3d.js?v=20261130a';

import {
  drawHero3DPortrait,
  drawNpc3DPortrait,
  drawPip3DPortrait,
} from './n64Portrait.js?v=20261127v';

import {
  drawHero128Portrait,
  drawNpc128Portrait,
  drawPip128Portrait,
} from './cel128Portrait.js';

const DIRECTION_ROWS = {
  down: 0,
  up: 1,
  left: 2,
  right: 3,
};

const SPRITE_KEY_FALLBACKS = {
  headgear: {
    hat_sky_captain: 'hat_explorer',
    hat_prism_visor: 'hat_wizard_cap',
    hat_crown_64: 'hat_dragon_helm',
  },
  footwear: {
    boots_sky: 'boots_swift',
    boots_starlight: 'boots_swift',
  },
  back: {
    cloak_ember: 'cloak_tide',
    cloak_starlight: 'cloak_tide',
  },
  offhand: {
    shield_prism: 'shield_coral',
    shield_aegis_64: 'shield_coral',
  },
  aura: {
    aura_prism: 'aura_charisma_1',
    aura_crown_64: 'aura_courage_1',
  },
  companion_neck: {
    pip_scarf_sky: 'pip_scarf_ember',
    pip_scarf_royal: 'pip_scarf_ember',
  },
};

export class SpriteManager {
  constructor(spriteManifest, tilesetManifest) {
    this.spriteManifest = spriteManifest;
    this.tilesetManifest = tilesetManifest;
    this.imageCache = new Map();
    this.onImageLoaded = null;
  }

  loadImage(src) {
    if (this.imageCache.has(src)) {
      return this.imageCache.get(src);
    }
    const entry = { img: new Image(), loaded: false, failed: false };
    entry.img.onload = () => {
      entry.loaded = true;
      if (typeof this.onImageLoaded === 'function') {
        this.onImageLoaded(src);
      }
    };
    entry.img.onerror = () => {
      entry.failed = true;
    };
    entry.img.src = src;
    this.imageCache.set(src, entry);
    return entry;
  }

  getSpriteImage(relPath) {
    if (!relPath) return null;
    const entry = this.loadImage(`/assets/sprites/${relPath}?v=20261127m`);
    return entry.loaded ? entry.img : null;
  }

  normalizeEra(eraKey = '8bit') {
    return ['16bit', '32bit', '64bit', '128bit'].includes(eraKey) ? '16bit' : '8bit';
  }

  getTilesetImage(eraKey = '8bit') {
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const ver = key === '8bit' ? '20261129a' : '20261129b';
    const entry = this.loadImage(`/assets/tilesets/${era.tilesetImage}?v=${ver}`);
    return entry.loaded ? entry.img : null;
  }

  getNpcsImage(eraKey = '8bit') {
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const entry = this.loadImage(`/assets/tilesets/${era.npcsImage}?v=20261127m`);
    return entry.loaded ? entry.img : null;
  }

  preloadCore(eraKey = '8bit') {
    const key = this.normalizeEra(eraKey);
    this.getTilesetImage(key);
    this.getNpcsImage(key);
    const layers = this.spriteManifest.layers;
    if (layers.shadow?.default?.[key]) this.getSpriteImage(layers.shadow.default[key]);
    if (layers.companion?.pip_base?.[key]) this.getSpriteImage(layers.companion.pip_base[key]);
  }

  preloadHero(appearance, eraKey = '8bit') {
    if (!appearance) return;
    const key = this.normalizeEra(eraKey);
    const order = this.spriteManifest.layerOrder?.default || [];
    for (const slot of order) {
      const relPath = this.resolveHeroLayerPath(slot, appearance, key);
      if (relPath) this.getSpriteImage(relPath);
    }
    if (appearance.pipScarf) {
      const scarfKey =
        SPRITE_KEY_FALLBACKS.companion_neck[appearance.pipScarf] || appearance.pipScarf;
      const scarfPath = this.spriteManifest.layers.companion_neck?.[scarfKey]?.[key];
      if (scarfPath) this.getSpriteImage(scarfPath);
    }
  }

  getEraSpec(eraKey = '8bit') {
    if (this.normalizeEra(eraKey) === '16bit') {
      return this.spriteManifest.eras['era-02-16bit'];
    }
    return this.spriteManifest.eras['era-01-8bit'];
  }

  resolveHeroLayerPath(slot, appearance, eraKey) {
    eraKey = this.normalizeEra(eraKey);
    const layers = this.spriteManifest.layers;
    const hatKey = appearance.hat || null;
    const fullCoverage = this.spriteManifest.fullCoverageHeadgear || [];
    const tucksHair = hatKey && fullCoverage.includes(hatKey);

    switch (slot) {
      case 'shadow':
        return layers.shadow?.default?.[eraKey] || null;
      case 'skin': {
        const key = appearance.skin || 'warm_tan';
        return layers.skin?.[key]?.[eraKey] || null;
      }
      case 'hair': {
        const key = appearance.hair || 'spiky';
        const hairObj = layers.hair?.[key];
        if (!hairObj) return null;
        return tucksHair ? (hairObj[`${eraKey}_tucked`] || hairObj[eraKey]) : hairObj[eraKey];
      }
      case 'torso': {
        const color = appearance.tunic || 'emerald';
        const tunicKey = color.startsWith('tunic_') ? color : `tunic_${color}`;
        return layers.torso?.[tunicKey]?.[eraKey] || null;
      }
      case 'footwear': {
        const rawBoots = appearance.boots || 'boots_default';
        const bootsKey = SPRITE_KEY_FALLBACKS.footwear[rawBoots] || rawBoots;
        return layers.footwear?.[bootsKey]?.[eraKey] || layers.footwear?.boots_default?.[eraKey] || null;
      }
      case 'headgear': {
        if (!hatKey) return null;
        const resolvedHat = SPRITE_KEY_FALLBACKS.headgear[hatKey] || hatKey;
        return layers.headgear?.[resolvedHat]?.[eraKey] || null;
      }
      case 'back_behind': {
        if (!appearance.cloak) return null;
        const resolvedCloak = SPRITE_KEY_FALLBACKS.back[appearance.cloak] || appearance.cloak;
        return layers.back?.[resolvedCloak]?.[`${eraKey}_back`] || null;
      }
      case 'back_front': {
        if (!appearance.cloak) return null;
        const resolvedCloak = SPRITE_KEY_FALLBACKS.back[appearance.cloak] || appearance.cloak;
        return layers.back?.[resolvedCloak]?.[`${eraKey}_front`] || null;
      }
      case 'offhand': {
        if (!appearance.shield) return null;
        const resolvedShield = SPRITE_KEY_FALLBACKS.offhand[appearance.shield] || appearance.shield;
        return layers.offhand?.[resolvedShield]?.[eraKey] || null;
      }
      case 'aura': {
        if (!appearance.aura) return null;
        const resolvedAura = SPRITE_KEY_FALLBACKS.aura[appearance.aura] || appearance.aura;
        return layers.aura?.[resolvedAura]?.[eraKey] || null;
      }
      default:
        return null;
    }
  }

  /**
   * Draws the modular layered Hero sprite at (dx, dy) with size (dw, dh).
   */
  drawHero(ctx, appearance, eraKey, direction, frameIndex, dx, dy, dw, dh) {
    if (eraKey === '128bit' && drawHero128Portrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh)) {
      return;
    }
    if (eraKey === '64bit' && drawHero3DPortrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh)) {
      return;
    }
    if (eraKey === '32bit' || eraKey === '64bit' || eraKey === '128bit') {
      drawHero32Portrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh);
      return;
    }
    const spec = this.getEraSpec(eraKey);
    const row = DIRECTION_ROWS[direction] ?? 0;
    const col = ((frameIndex % spec.heroFramesPerDirection) + spec.heroFramesPerDirection) % spec.heroFramesPerDirection;
    const sx = col * spec.heroFrameSize.width;
    const sy = row * spec.heroFrameSize.height;
    const sw = spec.heroFrameSize.width;
    const sh = spec.heroFrameSize.height;

    const order = direction === 'up'
      ? this.spriteManifest.layerOrder.up
      : this.spriteManifest.layerOrder.default;

    ctx.imageSmoothingEnabled = false;
    for (const slot of order) {
      const relPath = this.resolveHeroLayerPath(slot, appearance, eraKey);
      if (!relPath) continue;
      const img = this.getSpriteImage(relPath);
      if (!img) continue;
      ctx.drawImage(img, sx, sy, sw, sh, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
    }
  }

  /**
   * Draws animated Pip + optional companion_neck scarf.
   */
  drawPip(ctx, appearance, eraKey, direction, frameIndex, dx, dy, dw, dh) {
    if (eraKey === '128bit' && drawPip128Portrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh)) {
      return;
    }
    if (eraKey === '64bit' && drawPip3DPortrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh)) {
      return;
    }
    if (eraKey === '32bit' || eraKey === '64bit' || eraKey === '128bit') {
      drawPip32Portrait(ctx, appearance, direction, frameIndex, dx, dy, dw, dh);
      return;
    }
    const key = this.normalizeEra(eraKey);
    const spec = this.getEraSpec(key);
    const row = DIRECTION_ROWS[direction] ?? 0;
    const col = ((frameIndex % spec.pipFramesPerDirection) + spec.pipFramesPerDirection) % spec.pipFramesPerDirection;
    const sx = col * spec.pipFrameSize.width;
    const sy = row * spec.pipFrameSize.height;
    const sw = spec.pipFrameSize.width;
    const sh = spec.pipFrameSize.height;

    ctx.imageSmoothingEnabled = false;
    const basePath = this.spriteManifest.layers.companion?.pip_base?.[key];
    const baseImg = this.getSpriteImage(basePath);
    if (baseImg) {
      ctx.drawImage(baseImg, sx, sy, sw, sh, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
    }

    if (appearance && appearance.pipScarf) {
      const scarfKey =
        SPRITE_KEY_FALLBACKS.companion_neck[appearance.pipScarf] || appearance.pipScarf;
      const scarfPath = this.spriteManifest.layers.companion_neck?.[scarfKey]?.[key];
      const scarfImg = this.getSpriteImage(scarfPath);
      if (scarfImg) {
        ctx.drawImage(scarfImg, sx, sy, sw, sh, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
      }
    }
  }

  hasTile(tileId, eraKey = '8bit') {
    if (!tileId) return false;
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    return Boolean(era.tiles && era.tiles[tileId]);
  }

  getTileVariantId(tileId, eraKey, x, y) {
    if (!tileId || this.normalizeEra(eraKey) === '8bit') return tileId;
    const era = this.tilesetManifest.eras['16bit'];
    const group = era?.variants?.[tileId];
    if (!Array.isArray(group) || group.length < 4) return tileId;
    // Map (x, y) onto the 2x2 seamless 64x64 world-space macro-tile
    const idx = ((y & 1) << 1) | (x & 1);
    return group[idx] || tileId;
  }

  /**
   * Draws a map tile from meadow_ruins tileset.
   */
  drawTile(ctx, tileId, eraKey, dx, dy, dw, dh) {
    if (!tileId) return false;
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const rect = era.tiles[tileId];
    if (!rect) return false;
    const img = this.getTilesetImage(key);
    if (!img) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
    return true;
  }

  /**
   * Draws a sub-rectangle (in tile-local pixel coordinates) of a map tile.
   */
  drawTileRect(ctx, tileId, eraKey, sxOff, syOff, sw, sh, dx, dy, dw, dh) {
    if (!tileId) return false;
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const rect = era.tiles[tileId];
    if (!rect) return false;
    const img = this.getTilesetImage(key);
    if (!img) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, rect.x + sxOff, rect.y + syOff, sw, sh, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
    return true;
  }

  /**
   * Draws an NPC or Dragon sprite from npcs_and_dragons sheet (or 3D low-poly model in 32-bit/64-bit).
   */
  drawNpc(ctx, npcKey, eraKey, dx, dy, dw, dh, directionOrOpts = null) {
    if (!npcKey) return false;
    const direction = typeof directionOrOpts === 'string'
      ? directionOrOpts
      : (directionOrOpts?.direction || null);
    if (eraKey === '128bit' && drawNpc128Portrait(ctx, npcKey, direction, dx, dy, dw, dh)) {
      return true;
    }
    if (eraKey === '64bit' && drawNpc3DPortrait(ctx, npcKey, direction, dx, dy, dw, dh)) {
      return true;
    }
    if (eraKey === '32bit' || eraKey === '64bit' || eraKey === '128bit') {
      const opts = typeof directionOrOpts === 'object' && directionOrOpts !== null
        ? directionOrOpts
        : (direction ? { direction } : {});
      drawNpc32Portrait(ctx, npcKey, dx, dy, dw, dh, undefined, opts);
      return true;
    }
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const fallbackKey = npcKey === 'gale' ? 'glacier' : npcKey === 'nova' ? 'spark' : npcKey;
    const rect = era.npcs[npcKey] || era.npcs[fallbackKey];
    if (!rect) return false;
    const img = this.getNpcsImage(key);
    if (!img) return false;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, rect.x, rect.y, rect.width, rect.height, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
    return true;
  }

  hasNpcKey(npcKey, eraKey = '8bit') {
    const key = this.normalizeEra(eraKey);
    const era = this.tilesetManifest.eras[key] || this.tilesetManifest.eras['8bit'];
    const fallbackKey = npcKey === 'gale' ? 'glacier' : npcKey === 'nova' ? 'spark' : npcKey;
    return Boolean(era.npcs && (era.npcs[npcKey] || era.npcs[fallbackKey]));
  }

  /**
   * Draws an era-aware portrait backdrop for NPC dialogue, dragon rescue, and HUD portraits.
   */
  drawPortraitBackdrop(ctx, w, h, eraKey = '8bit', theme = 'meadow') {
    const isRich = this.normalizeEra(eraKey) !== '8bit';
    if (!isRich) {
      const snap = (v) => Math.round(v / 2) * 2;
      ctx.imageSmoothingEnabled = false;
      if (theme === 'dragon') {
        const bands = ['#090d1e', '#141b3d', '#1e2656', '#2a2f6e'];
        const bandH = snap(h / 4);
        for (let i = 0; i < bands.length; i++) {
          ctx.fillStyle = bands[i];
          ctx.fillRect(0, i * bandH, w, i === bands.length - 1 ? h - i * bandH : bandH);
        }
        // Stepped NES obsidian ridge at horizon
        const hy = snap(h * 0.72);
        ctx.fillStyle = '#15183b';
        ctx.fillRect(0, hy, w, h - hy);
        ctx.fillRect(snap(w * 0.12), hy - 4, snap(w * 0.25), 4);
        ctx.fillRect(snap(w * 0.62), hy - 6, snap(w * 0.28), 6);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(0, hy + 6, w, h - (hy + 6));
        // Crisp 2px gold & starlight sparkles
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(snap(w * 0.18), snap(h * 0.18), 2, 2);
        ctx.fillRect(snap(w * 0.78), snap(h * 0.14), 2, 2);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(snap(w * 0.56), snap(h * 0.26), 2, 2);
        ctx.fillStyle = '#7dd3fc';
        ctx.fillRect(snap(w * 0.28), snap(h * 0.42), 2, 2);
        ctx.fillRect(snap(w * 0.84), snap(h * 0.48), 2, 2);
        return;
      }

      // 4-band NES pixel-art meadow/HUD sky + stepped grassy horizon
      const bands = ['#172554', '#1e40af', '#0284c7', '#38bdf8'];
      const skyH = snap(h * 0.70);
      const bandH = Math.max(2, snap(skyH / 4));
      for (let i = 0; i < bands.length; i++) {
        ctx.fillStyle = bands[i];
        ctx.fillRect(0, i * bandH, w, i === bands.length - 1 ? skyH - i * bandH : bandH);
      }

      // Tiny 2px pixel stars & stepped NES cloud
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(snap(w * 0.16), snap(h * 0.12), 2, 2);
      ctx.fillRect(snap(w * 0.80), snap(h * 0.16), 2, 2);
      ctx.fillStyle = '#f0f9ff';
      const cx = snap(w * 0.62);
      const cy = snap(h * 0.24);
      ctx.fillRect(cx + 2, cy - 2, 6, 2);
      ctx.fillRect(cx, cy, 10, 2);

      // Stepped NES meadow hill + grass horizon
      const hy = snap(h * 0.66);
      ctx.fillStyle = '#166534';
      ctx.fillRect(0, hy, snap(w * 0.44), 6);
      ctx.fillRect(snap(w * 0.60), hy + 2, snap(w * 0.40), 4);
      ctx.fillStyle = '#2A9D38';
      ctx.fillRect(0, hy + 4, w, h - (hy + 4));
      ctx.fillStyle = '#58D854';
      ctx.fillRect(0, hy + 4, w, 2);
      // 2px pixel flowers
      ctx.fillStyle = '#facc15';
      ctx.fillRect(snap(w * 0.18), hy + 10, 2, 2);
      ctx.fillStyle = '#fb7185';
      ctx.fillRect(snap(w * 0.80), hy + 12, 2, 2);
      return;
    }

    const sky = ctx.createLinearGradient(0, 0, 0, h);
    if (theme === 'dragon') {
      sky.addColorStop(0, '#1e1b4b');
      sky.addColorStop(0.6, '#312e81');
      sky.addColorStop(1, '#1e293b');
    } else if (theme === 'hud') {
      sky.addColorStop(0, '#1e3a5f');
      sky.addColorStop(1, '#14532d');
    } else {
      sky.addColorStop(0, '#1d4ed8');
      sky.addColorStop(0.55, '#38bdf8');
      sky.addColorStop(0.72, '#43a64a');
      sky.addColorStop(1, '#1b5e2e');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    // Warm SNES radial spotlight behind portrait subject
    const glow = ctx.createRadialGradient(w * 0.5, h * 0.45, 2, w * 0.5, h * 0.45, w * 0.58);
    glow.addColorStop(0, theme === 'dragon' ? 'rgba(250, 204, 21, 0.34)' : 'rgba(254, 243, 199, 0.28)');
    glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    if (eraKey === '16bit') {
      // Subtle SNES sky/star details and warm beveled inner rim
      if (theme === 'dragon' || theme === 'hud') {
        ctx.fillStyle = 'rgba(254, 243, 199, 0.72)';
        const stars = [[0.18, 0.2], [0.8, 0.16], [0.24, 0.38], [0.76, 0.34]];
        for (const [sx, sy] of stars) {
          ctx.fillRect(Math.round(w * sx), Math.round(h * sy), 2, 2);
        }
      } else {
        // Soft SNES distant hills + tiny cloud puffs on meadow backdrop
        ctx.fillStyle = 'rgba(255, 253, 245, 0.28)';
        ctx.fillRect(Math.round(w * 0.12), Math.round(h * 0.2), Math.round(w * 0.22), 3);
        ctx.fillRect(Math.round(w * 0.64), Math.round(h * 0.15), Math.round(w * 0.24), 3);
        ctx.fillStyle = 'rgba(30, 92, 53, 0.42)';
        ctx.fillRect(0, Math.round(h * 0.69), w, 2);
      }
      ctx.strokeStyle = 'rgba(253, 230, 138, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.strokeRect(1.5, 1.5, w - 3, h - 3);
    }
  }

  /**
   * Renders a crisp Hero + Pip preview diorama on a preview canvas (era-aware 8-bit vs 16-bit SNES).
   */
  drawHeroAndPipPreview(canvas, appearance, eraKey = '8bit', direction = 'down', frameIndex = 0) {
    if (!canvas) return;
    if (eraKey === '32bit') {
      drawHeroAndPip32Preview(canvas, appearance, eraKey, direction, frameIndex);
      return;
    }
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    const isRich = this.normalizeEra(eraKey) !== '8bit';
    ctx.clearRect(0, 0, w, h);
    const isSmooth3D = eraKey === '64bit' || eraKey === '128bit';
    ctx.imageSmoothingEnabled = isSmooth3D;

    if (eraKey === '128bit') {
      // Wind Waker cerulean sea-sky + sunlit emerald cliff studio backdrop
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1d7cf2');
      bg.addColorStop(0.56, '#4ec5ff');
      bg.addColorStop(0.62, '#1db8d6');
      bg.addColorStop(0.66, '#62cc44');
      bg.addColorStop(1, '#2b8a3e');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
      ctx.beginPath();
      ctx.ellipse(w * 0.44, h * 0.80, w * 0.22, h * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(w * 0.75, h * 0.81, w * 0.12, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (eraKey === '64bit') {
      // N64 cobalt sky + emerald hill studio backdrop for 3D character showcase
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#1e3a8a');
      bg.addColorStop(0.62, '#38bdf8');
      bg.addColorStop(0.64, '#2d6a4f');
      bg.addColorStop(1, '#143628');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(10, 14, 24, 0.36)';
      ctx.beginPath();
      ctx.ellipse(w * 0.44, h * 0.80, w * 0.22, h * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(10, 14, 24, 0.30)';
      ctx.beginPath();
      ctx.ellipse(w * 0.75, h * 0.81, w * 0.12, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (isRich) {
      // Lush 16-Bit SNES miniature diorama backdrop
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#1e3a8a');
      sky.addColorStop(0.52, '#38bdf8');
      sky.addColorStop(0.56, '#43a64a');
      sky.addColorStop(1, '#1b5e2e');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const sun = ctx.createRadialGradient(w * 0.25, h * 0.18, 2, w * 0.35, h * 0.35, w * 0.72);
      sun.addColorStop(0, 'rgba(254, 243, 199, 0.32)');
      sun.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = sun;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(21, 128, 61, 0.55)';
      ctx.beginPath();
      ctx.ellipse(w * 0.54, h * 0.81, w * 0.42, h * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.ellipse(w * 0.44, h * 0.79, w * 0.16, h * 0.06, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
      ctx.beginPath();
      ctx.ellipse(w * 0.74, h * 0.81, w * 0.1, h * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();

      const sparkleY = frameIndex % 2 === 0 ? 0 : -2;
      ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
      ctx.fillRect(Math.round(w * 0.18), Math.round(h * 0.28 + sparkleY), 2, 2);
      ctx.fillRect(Math.round(w * 0.84), Math.round(h * 0.24 - sparkleY), 2, 2);
      ctx.fillRect(Math.round(w * 0.62), Math.round(h * 0.16 + sparkleY), 2, 2);
    } else {
      // Classic 8-bit NES 4-band pixel sky + stepped grassy pixel-platform plinth
      const snap = (v) => Math.round(v / 2) * 2;
      const bands = ['#172554', '#1e40af', '#0284c7', '#38bdf8'];
      const skyH = snap(h * 0.68);
      const bandH = Math.max(2, snap(skyH / 4));
      for (let i = 0; i < bands.length; i++) {
        ctx.fillStyle = bands[i];
        ctx.fillRect(0, i * bandH, w, i === bands.length - 1 ? skyH - i * bandH : bandH);
      }

      // Crisp 2px pixel stars & cloud
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(snap(w * 0.16), snap(h * 0.14), 2, 2);
      ctx.fillRect(snap(w * 0.84), snap(h * 0.18), 2, 2);
      ctx.fillStyle = '#f0f9ff';
      const cx = snap(w * 0.64);
      const cy = snap(h * 0.22);
      ctx.fillRect(cx + 2, cy - 2, 8, 2);
      ctx.fillRect(cx, cy, 12, 2);

      // Stepped NES grassy pixel platform plinth
      const py = snap(h * 0.68);
      const px = snap(w * 0.10);
      const pw = snap(w * 0.80);
      ctx.fillStyle = '#14532D';
      ctx.fillRect(0, py, w, h - py);
      // Earth front wall + dark NES outline
      ctx.fillStyle = '#101018';
      ctx.fillRect(px - 2, py + 2, pw + 4, snap(h * 0.24));
      ctx.fillStyle = '#543014';
      ctx.fillRect(px, py + 4, pw, snap(h * 0.20));
      ctx.fillStyle = '#8B5A2B';
      ctx.fillRect(px, py + 4, pw, 4);
      // Grass turf top cap
      ctx.fillStyle = '#2A9D38';
      ctx.fillRect(px - 2, py, pw + 4, 6);
      ctx.fillStyle = '#58D854';
      ctx.fillRect(px, py, pw, 2);

      // Crisp pixel ground shadows under Hero & Pip
      ctx.fillStyle = 'rgba(16, 16, 24, 0.36)';
      ctx.fillRect(snap(w * 0.34), snap(h * 0.78), snap(w * 0.20), 4);
      ctx.fillRect(snap(w * 0.67), snap(h * 0.79), snap(w * 0.14), 4);
    }

    const heroSize = isSmooth3D ? Math.min(w * 0.68, h * 0.86) : Math.min(w * 0.56, h * 0.72);
    const pipSize = heroSize * 0.56;
    const bob = frameIndex % 2 === 1 ? (isSmooth3D ? -4 : -2) : 0;

    this.drawHero(
      ctx,
      appearance,
      eraKey,
      direction,
      frameIndex,
      w * 0.44 - heroSize / 2,
      h * 0.82 - heroSize * 0.90,
      heroSize,
      heroSize
    );

    this.drawPip(
      ctx,
      appearance,
      eraKey,
      direction,
      frameIndex,
      w * 0.75 - pipSize / 2,
      h * 0.80 - pipSize * 0.92 + bob,
      pipSize,
      pipSize
    );
  }
}
