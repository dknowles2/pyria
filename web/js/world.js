// Crisp HTML5 Canvas Overworld Engine for Pyria (8-Bit, 16-Bit, 32-Bit Isometric 2.5D, 64-Bit N64 3D)

import { reportGameError, safeCall } from './errorGuard.js?v=20261130b';
import { t } from './i18n.js?v=20261201c';

import { audio } from './audio.js?v=20261127i';
import { pickN64Entity, renderN64WebGL } from './n64Renderer.js?v=20261127v';
import { pickCel128Entity, renderCel128WebGL } from './cel128Renderer.js';
import {
  getTileElevation,
  renderIsometric32Bit,
  renderN643D,
  pickEntityAtScreenPoint,
} from './renderer3d.js?v=20261203b';
import { getSkillRuneStatus, isSkillRuneUnlocked } from './skillRunes.js?v=20261203b';
import {
  MINIMAP_HEADER_H_8BIT,
  draw8BitGroundTile,
  draw8BitDecorTile,
  draw8BitPixelShadow,
  draw8BitTrialMarker,
  draw8BitSecretMarker,
  draw8BitInteractBrackets,
  draw8BitPortalGlow,
  render8BitWayfinder,
  render8BitMinimapFrame,
} from './render8bit.js?v=20261203b';

const BASE_TILE_PX = 16;
const RENDER_SCALE = 3; // 48x48 screen px per 16x16 map tile
const TILE_PX = BASE_TILE_PX * RENDER_SCALE;

const MINIMAP_COLORS = {
  grass: '#2d6a4f',
  grass_flower: '#40916c',
  dirt_path: '#b08968',
  water: '#1d6fa5',
  bridge_wood: '#d4a373',
  bridge_broken: '#7f5539',
  stone_floor: '#64748b',
  stone_wall: '#334155',
  tree: '#1b4332',
  bush: '#2d5a27',
  campfire: '#f97316',
  anvil: '#94a3b8',
  statue: '#cbd5e1',
  mossy_gate_closed: '#9a3412',
  mossy_gate_open: '#4d7c0f',
  chest_closed: '#f59e0b',
  chest_open: '#78716c',
  vault_shrine: '#dc2626',
  torch: '#fb923c',
  portal: '#38bdf8',
  lava: '#ef4444',
  ice_floor: '#bae6fd',
  ice_wall: '#38bdf8',
  sand: '#fde68a',
  coral: '#fb7185',
  obsidian_floor: '#312e4a',
  obsidian_wall: '#6d28d9',
  brass_floor: '#d97706',
  gear_prop: '#f59e0b',
  cloud_floor: '#e0f2fe',
  star_tile: '#1e1b4b',
  crystal_pillar: '#e879f9',
  pine_tree: '#15803d',
  column: '#e2e8f0',
  flower_bed: '#f43f5e',
};

export class WorldEngine {
  constructor(canvas, sprites, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.callbacks = callbacks || {};

    this.map = null;
    this.realm = null;
    this.save = null;
    this.eraKey = '8bit';

    // Hero state (in tile units, center of feet)
    this.hero = {
      x: 5,
      y: 17,
      dir: 'down',
      facingAngle: 0,
      moveX: 0,
      moveY: 0,
      moving: false,
      animTimer: 0,
      frame: 0,
      stepSoundCooldown: 0,
      bumpSoundCooldown: 0,
    };

    // Pip trailing companion state
    this.pip = {
      x: 4,
      y: 17,
      dir: 'down',
      facingAngle: 0,
      moveX: 0,
      moveY: 0,
      frame: 0,
      animTimer: 0,
    };
    this.trail = [];
    this._cam3d = null;

    // Camera top-left in world pixels (smoothly lerped toward hero)
    this.camera = { x: 0, y: 0, initialized: false };

    // Cached offscreen terrain layer for the corner minimap + cached radial glow sprites
    this.minimapCanvas = null;
    this.minimapCacheKey = null;
    this.minimapRect = null;
    this.lightSpriteCache = new Map();
    this.minimapMarkers = [];
    this.wayfinderRect = null;

    // Auto-pathing state (BFS tile-center waypoints)
    this.autoPath = null;

    // Input state
    this.keys = new Set();
    this.dpadDir = null;
    this.virtualVec = { dx: 0, dy: 0 };
    this.paused = false;

    // Visual ambiance particles (fireflies for Bit 1, dust motes for Bit 2)
    this.particles = [];
    this.time = 0;
    this.lastTimestamp = 0;
    this.rafId = null;

    // Active region & nearby interactable
    this.currentRegionId = null;
    this.nearestEntity = null;

    this.bindEvents();
  }

  isInputLocked() {
    if (this.paused) return true;
    if (typeof document !== 'undefined') {
      if (document.querySelector('.cutscene-overlay')) return true;
      const modal = document.getElementById('modal-backdrop');
      if (modal && !modal.classList.contains('hidden')) return true;
    }
    return false;
  }

  bindEvents() {
    this._onKeyDown = (e) => {
      if (this.isInputLocked()) return;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;

      const key = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) {
        e.preventDefault();
        if (this.autoPath) this.cancelAutoPath();
        this.keys.add(key);
      } else if (key === 'e' || key === ' ' || key === 'enter') {
        e.preventDefault();
        if (e.repeat) return;
        this.triggerInteract();
      }
    };

    this._onKeyUp = (e) => {
      const key = e.key.toLowerCase();
      this.keys.delete(key);
    };

    this._onBlur = () => {
      this.keys.clear();
      this.dpadDir = null;
      this.virtualVec = { dx: 0, dy: 0 };
    };

    const handleCanvasTap = (clientX, clientY) => {
      if (this.isInputLocked() || !this.map) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const cx = (clientX - rect.left) * (this.canvas.width / rect.width);
      const cy = (clientY - rect.top) * (this.canvas.height / rect.height);

      // Click on top-left Wayfinder pill -> auto-walk to next objective
      if (this.wayfinderRect) {
        const w = this.wayfinderRect;
        if (cx >= w.x && cx <= w.x + w.w && cy >= w.y && cy <= w.y + w.h) {
          if (this.autoPath) {
            this.cancelAutoPath();
          } else {
            this.startAutoPathToNextObjective();
          }
          return;
        }
      }

      // Click inside the corner minimap overlay -> fast-travel or auto-path to clicked marker
      if (this.minimapRect) {
        const m = this.minimapRect;
        if (cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + m.h) {
          this.handleMinimapClick(cx, cy);
          return;
        }
      }

      // Check if user clicked an entity near the hero (supports 2D, 32-bit Isometric & 64-bit 3D)
      const clicked = this.pickEntityAtCanvasPoint(cx, cy);
      if (clicked) {
        const dHero = Math.hypot(clicked.x + 0.5 - this.hero.x, clicked.y + 0.5 - this.hero.y);
        const maxDist = this.eraKey === '64bit' || this.eraKey === '128bit' ? 3.6 : 3.2;
        if (dHero <= maxDist) {
          this.emit('onInteract', clicked);
          return;
        }
      }
      // Fallback: interact with whatever is right in front of the hero
      if (this.nearestEntity) {
        this.triggerInteract();
      }
    };

    this._onCanvasClick = (e) => {
      handleCanvasTap(e.clientX, e.clientY);
    };

    this._onCanvasMouseMove = (e) => {
      if (this.isInputLocked() || !this.map) {
        this.canvas.style.cursor = 'default';
        return;
      }
      const rect = this.canvas.getBoundingClientRect();
      const cx = (e.clientX - rect.left) * (this.canvas.width / rect.width);
      const cy = (e.clientY - rect.top) * (this.canvas.height / rect.height);
      let pointer = false;
      if (this.wayfinderRect) {
        const w = this.wayfinderRect;
        if (cx >= w.x && cx <= w.x + w.w && cy >= w.y && cy <= w.y + w.h) pointer = true;
      }
      if (!pointer && this.minimapRect) {
        const m = this.minimapRect;
        if (cx >= m.x && cx <= m.x + m.w && cy >= m.y && cy <= m.y + m.h) {
          pointer = Boolean(this.findMinimapMarkerAt(cx, cy));
        }
      }
      this.canvas.style.cursor = pointer ? 'pointer' : 'default';
    };

    let canvasTouchStart = null;
    this._onCanvasTouchStart = (e) => {
      if (this.isInputLocked()) return;
      e.preventDefault();
      if (e.changedTouches.length > 0) {
        const t = e.changedTouches[0];
        canvasTouchStart = { id: t.identifier, x: t.clientX, y: t.clientY };
      }
    };
    this._onCanvasTouchMove = (e) => {
      if (this.isInputLocked()) return;
      e.preventDefault();
    };
    this._onCanvasTouchEnd = (e) => {
      if (this.isInputLocked()) {
        canvasTouchStart = null;
        return;
      }
      e.preventDefault();
      if (!canvasTouchStart) return;
      for (const t of e.changedTouches) {
        if (t.identifier === canvasTouchStart.id) {
          const dist = Math.hypot(t.clientX - canvasTouchStart.x, t.clientY - canvasTouchStart.y);
          canvasTouchStart = null;
          if (dist < 15) {
            handleCanvasTap(t.clientX, t.clientY);
          }
          break;
        }
      }
    };
    this._onCanvasTouchCancel = (e) => {
      e.preventDefault();
      canvasTouchStart = null;
    };

    this._onResize = () => this.resizeCanvas();
    this._onContextMenu = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('resize', this._onResize);
    this.canvas.addEventListener('click', this._onCanvasClick);
    this.canvas.addEventListener('mousemove', this._onCanvasMouseMove);
    this.canvas.addEventListener('touchstart', this._onCanvasTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this._onCanvasTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._onCanvasTouchEnd, { passive: false });
    this.canvas.addEventListener('touchcancel', this._onCanvasTouchCancel, { passive: false });
    this.canvas.addEventListener('contextmenu', this._onContextMenu);
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('click', this._onCanvasClick);
    this.canvas.removeEventListener('mousemove', this._onCanvasMouseMove);
    this.canvas.removeEventListener('touchstart', this._onCanvasTouchStart);
    this.canvas.removeEventListener('touchmove', this._onCanvasTouchMove);
    this.canvas.removeEventListener('touchend', this._onCanvasTouchEnd);
    this.canvas.removeEventListener('touchcancel', this._onCanvasTouchCancel);
    this.canvas.removeEventListener('contextmenu', this._onContextMenu);
  }

  resizeCanvas() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(320, Math.floor(parent.clientWidth));
    const h = Math.max(240, Math.floor(parent.clientHeight));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  setPaused(paused) {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.dpadDir = null;
      this.virtualVec = { dx: 0, dy: 0 };
      this.cancelAutoPath();
    }
  }

  getCompletedSet() {
    return new Set([
      ...(this.save?.solvedTrials || []),
      ...(this.save?.completedTrials || []),
    ]);
  }

  /**
   * Returns true if a secret bonus rune is still sealed (core realm trials / boss not yet cleared).
   */
  isBonusTrialLocked(ent, completed = null) {
    if (!ent || ent.type !== 'bonus_trial') return false;
    const solved = completed || this.getCompletedSet();
    if (ent.refId && solved.has(ent.refId)) return false;
    if (ent.requiredTrialId && !solved.has(ent.requiredTrialId)) return true;
    const coreTrials = (this.map?.entities || []).filter((e) => e.type === 'trial' && e.refId);
    if (coreTrials.length > 0 && coreTrials.some((e) => !solved.has(e.refId))) {
      return true;
    }
    return false;
  }

  setVirtualVector(dx, dy) {
    const mag = Math.hypot(dx || 0, dy || 0);
    if (mag < 0.01) {
      this.virtualVec = { dx: 0, dy: 0 };
      this.dpadDir = null;
      return;
    }
    if (this.autoPath) this.cancelAutoPath();
    const clamped = Math.min(1, mag);
    this.virtualVec = { dx: (dx / mag) * clamped, dy: (dy / mag) * clamped };
    this.dpadDir = null;
  }

  setVirtualDirection(dir) {
    if (dir && this.autoPath) this.cancelAutoPath();
    this.dpadDir = dir || null;
    this.virtualVec = { dx: 0, dy: 0 };
  }

  setDpadDirection(dir) {
    this.setVirtualDirection(dir);
  }

  normalizeEraKey(eraKey) {
    return ['8bit', '16bit', '32bit', '64bit', '128bit'].includes(eraKey) ? eraKey : '8bit';
  }

  syncEraBodyClass() {
    if (typeof document !== 'undefined') {
      const appEl = document.getElementById('app');
      appEl?.classList.toggle('era-8bit', this.eraKey === '8bit');
      appEl?.classList.toggle('era-64bit', this.eraKey === '64bit');
      appEl?.classList.toggle('era-128bit', this.eraKey === '128bit');
      document.body?.classList.toggle('era-16bit', this.eraKey === '16bit');
      document.body?.classList.toggle('era-32bit', this.eraKey === '32bit');
      document.body?.classList.toggle('era-64bit', this.eraKey === '64bit');
      document.body?.classList.toggle('era-128bit', this.eraKey === '128bit');
    }
  }

  setEraKey(eraKey) {
    this.eraKey = this.normalizeEraKey(eraKey);
    this.syncEraBodyClass();
    this.sprites.preloadCore(this.eraKey);
  }

  setSave(save) {
    this.save = save;
    this.eraKey = this.normalizeEraKey(save?.visualEra);
    this.syncEraBodyClass();
    this.sprites.preloadCore(this.eraKey);
  }

  /** The realm content (trials, boss, Skill Rune rules) for the map that is loaded next. */
  setRealm(realm) {
    this.realm = realm || null;
  }

  loadMap(mapData, save, spawnOverride = null) {
    this.map = mapData;
    this.save = save;
    this.eraKey = this.normalizeEraKey(save?.visualEra);
    this.syncEraBodyClass();
    this.sprites.preloadCore(this.eraKey);

    const startX = (spawnOverride?.x ?? mapData.spawn.x) + 0.5;
    const startY = (spawnOverride?.y ?? mapData.spawn.y) + 0.5;
    this.hero.x = startX;
    this.hero.y = startY;
    this.hero.dir = 'down';
    this.hero.facingAngle = 0;
    this.hero.moveX = 0;
    this.hero.moveY = 0;
    this.pip.x = startX - 0.9;
    this.pip.y = startY;
    this.pip.dir = 'down';
    this.pip.facingAngle = 0;
    this.pip.moveX = 0;
    this.pip.moveY = 0;
    this.trail = [];
    this.currentRegionId = null;
    this.camera.initialized = false;
    this._cam3d = null;
    this.minimapCacheKey = null;
    this.minimapMarkers = [];
    this.cancelAutoPath();

    this.initParticles();
    this.resizeCanvas();
    this.snapCameraToHero();
    this.startLoop();
  }

  computeTargetCamera() {
    const worldW = this.map.width * TILE_PX;
    const worldH = this.map.height * TILE_PX;
    const desiredX = this.hero.x * TILE_PX - this.canvas.width / 2;
    const desiredY = this.hero.y * TILE_PX - this.canvas.height / 2;
    const maxCamX = Math.max(0, worldW - this.canvas.width);
    const maxCamY = Math.max(0, worldH - this.canvas.height);
    return {
      x: worldW <= this.canvas.width
        ? -(this.canvas.width - worldW) / 2
        : Math.max(0, Math.min(maxCamX, desiredX)),
      y: worldH <= this.canvas.height
        ? -(this.canvas.height - worldH) / 2
        : Math.max(0, Math.min(maxCamY, desiredY)),
    };
  }

  snapCameraToHero() {
    if (!this.map) return;
    const target = this.computeTargetCamera();
    this.camera.x = target.x;
    this.camera.y = target.y;
    this.camera.initialized = true;
  }

  initParticles() {
    this.particles = [];
    if (!this.map) return;
    for (let i = 0; i < 28; i++) {
      this.particles.push({
        x: Math.random() * this.map.width * TILE_PX,
        y: Math.random() * this.map.height * TILE_PX,
        vx: (Math.random() - 0.5) * 14,
        vy: (Math.random() - 0.5) * 10,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /**
   * Calls one of the host's callbacks without letting it take the engine down.
   * The engine updates its own state before it emits, so a callback that
   * throws costs its UI update and nothing more.
   */
  emit(name, ...args) {
    const cb = this.callbacks?.[name];
    if (typeof cb !== 'function') return undefined;
    return safeCall(`world.${name}`, cb, ...args);
  }

  startLoop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.lastTimestamp = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      // Each phase is guarded on its own, and the next frame is scheduled
      // either way. A throw in here used to end the chain for good, which is
      // what a frozen game actually was.
      try {
        this.update(dt);
      } catch (err) {
        reportGameError('world.update', err);
      }
      try {
        this.render();
      } catch (err) {
        reportGameError('world.render', err);
      }
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  /**
   * Computes dynamic tile & collision overrides from solved trials.
   */
  getDynamicStateMap() {
    const overrides = new Map();
    if (!this.map || !this.save) return overrides;
    const completed = new Set(this.save.solvedTrials || this.save.completedTrials || []);

    for (const ent of this.map.entities || []) {
      if (!Array.isArray(ent.dynamicTiles)) continue;
      const unlocked = Boolean(ent.refId && completed.has(ent.refId));
      for (const dt of ent.dynamicTiles) {
        const key = `${dt.x},${dt.y}`;
        overrides.set(key, {
          layer: dt.layer,
          tile: unlocked ? dt.tileWhenUnlocked : dt.tileWhenLocked,
          collision: unlocked ? dt.collisionWhenUnlocked : dt.collisionWhenLocked,
        });
      }
    }
    return overrides;
  }

  isTileBlocked(tx, ty, dynamicOverrides) {
    if (!this.map) return true;
    if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return true;

    const key = `${tx},${ty}`;
    if (dynamicOverrides.has(key)) {
      return dynamicOverrides.get(key).collision === 1;
    }

    const row = this.map.layers.collision?.[ty];
    if (row && row[tx] === 1) return true;

    // Solid entities (NPCs, anvil, unopened/opened chests, vaults)
    for (const ent of this.map.entities || []) {
      if (ent.x === tx && ent.y === ty) {
        if (['npc', 'workshop', 'chest', 'vault'].includes(ent.type)) {
          return true;
        }
      }
    }
    return false;
  }

  canStandAt(x, y, dynamicOverrides) {
    const r = 0.28;
    const pts = [
      [x - r, y - r],
      [x + r, y - r],
      [x - r, y + r],
      [x + r, y + r],
    ];
    for (const [px, py] of pts) {
      if (this.isTileBlocked(Math.floor(px), Math.floor(py), dynamicOverrides)) {
        return false;
      }
    }
    return true;
  }

  getMovementVector() {
    let dx = 0;
    let dy = 0;
    if (this.keys.has('w') || this.keys.has('arrowup') || this.dpadDir === 'up') dy -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown') || this.dpadDir === 'down') dy += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft') || this.dpadDir === 'left') dx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright') || this.dpadDir === 'right') dx += 1;
    if (dx !== 0 && dy !== 0) {
      const inv = 1 / Math.SQRT2;
      dx *= inv;
      dy *= inv;
    }
    if (dx === 0 && dy === 0 && (this.virtualVec.dx !== 0 || this.virtualVec.dy !== 0)) {
      return { dx: this.virtualVec.dx, dy: this.virtualVec.dy };
    }
    return { dx, dy };
  }

  update(dt) {
    this.time += dt;
    if (!this.map || !this.save) return;

    const dynamicOverrides = this.getDynamicStateMap();

    if (!this.isInputLocked()) {
      const manual = this.getMovementVector();
      let dx = manual.dx;
      let dy = manual.dy;
      const bootsKey = this.save.appearance?.boots;
      const hasSpeedBoots =
        bootsKey === 'boots_starlight' ||
        bootsKey === 'boots_sky' ||
        bootsKey === 'boots_swift';
      const speed =
        bootsKey === 'boots_starlight'
          ? 7.6
          : bootsKey === 'boots_sky'
            ? 7.2
            : bootsKey === 'boots_swift'
              ? 6.8
              : 4.6; // tiles per second

      if (dx !== 0 || dy !== 0) {
        if (this.autoPath) this.cancelAutoPath();
      } else if (this.autoPath && this.autoPath.waypoints.length > 0) {
        const wp = this.autoPath.waypoints[this.autoPath.index];
        if (!wp) {
          this.finishAutoPath();
        } else {
          const wdx = wp.x - this.hero.x;
          const wdy = wp.y - this.hero.y;
          const wdist = Math.hypot(wdx, wdy);
          if (wdist <= Math.max(0.14, speed * dt * 0.9)) {
            this.hero.x = wp.x;
            this.hero.y = wp.y;
            this.autoPath.index += 1;
            if (this.autoPath.index >= this.autoPath.waypoints.length) {
              this.finishAutoPath();
            } else {
              const nextWp = this.autoPath.waypoints[this.autoPath.index];
              const ndx = nextWp.x - this.hero.x;
              const ndy = nextWp.y - this.hero.y;
              const nd = Math.hypot(ndx, ndy) || 1;
              dx = ndx / nd;
              dy = ndy / nd;
            }
          } else {
            dx = wdx / wdist;
            dy = wdy / wdist;
          }
        }
      }

      this.hero.moving = dx !== 0 || dy !== 0;
      if (this.hero.stepSoundCooldown > 0) this.hero.stepSoundCooldown -= dt;
      if (this.hero.bumpSoundCooldown > 0) this.hero.bumpSoundCooldown -= dt;

      if (this.hero.moving) {
        this.hero.facingAngle = Math.atan2(dx, dy);
        this.hero.moveX = dx;
        this.hero.moveY = dy;
        if (Math.abs(dx) > Math.abs(dy)) {
          this.hero.dir = dx < 0 ? 'left' : 'right';
        } else {
          this.hero.dir = dy < 0 ? 'up' : 'down';
        }

        const nextX = this.hero.x + dx * speed * dt;
        const nextY = this.hero.y + dy * speed * dt;
        let moved = false;

        if (this.canStandAt(nextX, this.hero.y, dynamicOverrides)) {
          this.hero.x = nextX;
          moved = true;
        }
        if (this.canStandAt(this.hero.x, nextY, dynamicOverrides)) {
          this.hero.y = nextY;
          moved = true;
        }

        if (moved) {
          this.trail.push({ x: this.hero.x, y: this.hero.y, dir: this.hero.dir });
          if (this.trail.length > 24) this.trail.shift();
          if (this.hero.stepSoundCooldown <= 0) {
            audio.playStep();
            this.hero.stepSoundCooldown = hasSpeedBoots ? 0.2 : 0.28;
          }
        } else if (this.autoPath) {
          this.cancelAutoPath();
        } else if (this.hero.bumpSoundCooldown <= 0) {
          audio.playBump();
          this.hero.bumpSoundCooldown = 0.35;
        }

        this.hero.animTimer += dt;
        const fps = this.eraKey === '16bit' ? 8 : 5;
        if (this.hero.animTimer >= 1 / fps) {
          this.hero.animTimer = 0;
          this.hero.frame += 1;
        }
      } else {
        this.hero.frame = 0;
        this.hero.animTimer = 0;
      }
    }

    // Update Pip trailing smoothly behind hero
    const targetPip = this.trail.length >= 10
      ? this.trail[0]
      : { x: this.hero.x - 0.85, y: this.hero.y + 0.1, dir: this.hero.dir };
    const pipDx = targetPip.x - this.pip.x;
    const pipDy = targetPip.y - this.pip.y;
    const pipDist = Math.hypot(pipDx, pipDy);
    if (pipDist > 0.12) {
      this.pip.x += pipDx * Math.min(1, dt * 6);
      this.pip.y += pipDy * Math.min(1, dt * 6);
      this.pip.facingAngle = Math.atan2(pipDx, pipDy);
      this.pip.moveX = pipDx;
      this.pip.moveY = pipDy;
      if (Math.abs(pipDx) > Math.abs(pipDy)) {
        this.pip.dir = pipDx < 0 ? 'left' : 'right';
      } else {
        this.pip.dir = pipDy < 0 ? 'up' : 'down';
      }
    } else {
      this.pip.moveX = 0;
      this.pip.moveY = 0;
      this.pip.dir = this.hero.dir;
      this.pip.facingAngle = this.hero.facingAngle;
    }

    this.pip.animTimer += dt;
    if (this.pip.animTimer >= 0.22) {
      this.pip.animTimer = 0;
      this.pip.frame += 1;
    }

    // Update ambiance particles
    const worldW = this.map.width * TILE_PX;
    const worldH = this.map.height * TILE_PX;
    for (const p of this.particles) {
      p.x = (p.x + p.vx * dt + worldW) % worldW;
      p.y = (p.y + p.vy * dt + worldH) % worldH;
    }

    // Smoothly interpolate camera toward hero, clamped cleanly to map edges
    const targetCam = this.computeTargetCamera();
    if (!this.camera.initialized) {
      this.camera.x = targetCam.x;
      this.camera.y = targetCam.y;
      this.camera.initialized = true;
    } else {
      const lerp = 1 - Math.exp(-10 * dt);
      this.camera.x += (targetCam.x - this.camera.x) * lerp;
      this.camera.y += (targetCam.y - this.camera.y) * lerp;
      if (Math.abs(targetCam.x - this.camera.x) < 0.25) this.camera.x = targetCam.x;
      if (Math.abs(targetCam.y - this.camera.y) < 0.25) this.camera.y = targetCam.y;
    }

    // Region detection
    const htx = Math.floor(this.hero.x);
    const hty = Math.floor(this.hero.y);
    let activeRegion = null;
    for (const r of this.map.regions || []) {
      if (htx >= r.x && htx < r.x + r.width && hty >= r.y && hty < r.y + r.height) {
        activeRegion = r;
        break;
      }
    }
    const nextRegionId = activeRegion ? activeRegion.id : null;
    if (nextRegionId !== this.currentRegionId) {
      this.currentRegionId = nextRegionId;
      this.emit('onRegionChange', activeRegion);
    }

    // Nearest interactable entity
    let nearest = null;
    let bestDist = 1.85;
    for (const ent of this.map.entities || []) {
      const d = Math.hypot(ent.x + 0.5 - this.hero.x, ent.y + 0.5 - this.hero.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = ent;
      }
    }
    if (nearest?.id !== this.nearestEntity?.id) {
      this.nearestEntity = nearest;
      this.emit('onNearestEntityChange', nearest);
    }
  }

  pickEntityAtCanvasPoint(cx, cy) {
    if (!this.map) return null;
    if (this.eraKey === '128bit') {
      if (this._cel128UsingWebGL) {
        return pickCel128Entity(cx, cy);
      }
      return pickEntityAtScreenPoint(this, cx, cy);
    }
    if (this.eraKey === '64bit') {
      if (this._n64UsingWebGL) {
        return pickN64Entity(cx, cy);
      }
      return pickEntityAtScreenPoint(this, cx, cy);
    }
    if (this.eraKey === '32bit') {
      return pickEntityAtScreenPoint(this, cx, cy);
    }

    const camX = Math.round(this.camera.x);
    const camY = Math.round(this.camera.y);
    const tileX = (cx + camX) / TILE_PX;
    const tileY = (cy + camY) / TILE_PX;

    let clicked = null;
    let bestDist = 1.3;
    for (const ent of this.map.entities || []) {
      const dClick = Math.hypot(ent.x + 0.5 - tileX, ent.y + 0.5 - tileY);
      if (dClick < bestDist) {
        bestDist = dClick;
        clicked = ent;
      }
    }
    return clicked;
  }

  triggerInteract() {
    if (this.isInputLocked()) return;
    if (this.nearestEntity) {
      this.emit('onInteract', this.nearestEntity);
    }
  }

  getCompletedSet() {
    return new Set([
      ...(this.save?.solvedTrials || []),
      ...(this.save?.completedTrials || []),
    ]);
  }

  getRescuedSet() {
    return new Set(this.save?.rescuedDragons || []);
  }

  /**
   * Returns true if all core trials in the current realm map are solved (or the realm's dragon is rescued).
   */
  isRealmCleared(completed = null, rescued = null) {
    if (!this.map) return false;
    const solved = completed || this.getCompletedSet();
    const dragons = rescued || this.getRescuedSet();
    const vault = (this.map.entities || []).find((e) => e.type === 'vault' && e.refId);
    if (vault && dragons.has(vault.refId)) return true;
    const coreTrials = (this.map.entities || []).filter((e) => e.type === 'trial' && e.refId);
    return coreTrials.length > 0 && coreTrials.every((e) => solved.has(e.refId));
  }

  /**
   * Returns true if the player is allowed to fast-travel directly to `ent`.
   */
  canFastTravelToEntity(ent, completed = null, rescued = null) {
    if (!ent || !this.map) return false;
    const solved = completed || this.getCompletedSet();
    const dragons = rescued || this.getRescuedSet();
    const cleared = this.isRealmCleared(solved, dragons);

    if (ent.type === 'trial') {
      return Boolean(cleared || (ent.refId && solved.has(ent.refId)));
    }
    if (ent.type === 'vault') {
      const reqMet = !ent.requiredTrialId || solved.has(ent.requiredTrialId);
      return Boolean(cleared || (ent.refId && dragons.has(ent.refId)) || reqMet);
    }
    if (ent.type === 'portal') {
      return !ent.requiredTrialId || solved.has(ent.requiredTrialId);
    }
    if (ent.type === 'bonus_trial' || ent.type === 'skill_rune') {
      return Boolean(ent.refId && solved.has(ent.refId));
    }
    if (ent.type === 'workshop' || ent.type === 'npc') {
      return Boolean(cleared || solved.size > 0);
    }
    return false;
  }

  findSafeStandTileNear(ent, dynamicOverrides = null) {
    if (!this.map || !ent) return null;
    const dyn = dynamicOverrides || this.getDynamicStateMap();
    const candidates = [
      [ent.x, ent.y],
      [ent.x, ent.y + 1],
      [ent.x, ent.y - 1],
      [ent.x - 1, ent.y],
      [ent.x + 1, ent.y],
      [ent.x - 1, ent.y + 1],
      [ent.x + 1, ent.y + 1],
      [ent.x - 1, ent.y - 1],
      [ent.x + 1, ent.y - 1],
    ];
    for (const [tx, ty] of candidates) {
      if (!this.isTileBlocked(tx, ty, dyn) && this.canStandAt(tx + 0.5, ty + 0.5, dyn)) {
        return { x: tx + 0.5, y: ty + 0.5 };
      }
    }
    return null;
  }

  fastTravelToEntity(ent) {
    if (!this.map || !ent) return { ok: false, reason: 'no_target' };
    const dyn = this.getDynamicStateMap();
    const spot = this.findSafeStandTileNear(ent, dyn);
    if (!spot) return { ok: false, reason: 'blocked' };

    this.cancelAutoPath();
    this.hero.x = spot.x;
    this.hero.y = spot.y;
    this.hero.moveX = 0;
    this.hero.moveY = 0;
    const fdx = ent.x + 0.5 - spot.x;
    const fdy = ent.y + 0.5 - spot.y;
    if (Math.abs(fdx) > 0.05 || Math.abs(fdy) > 0.05) {
      this.hero.dir = Math.abs(fdx) > Math.abs(fdy) ? (fdx < 0 ? 'left' : 'right') : (fdy < 0 ? 'up' : 'down');
    }
    this.pip.x = spot.x - 0.85;
    this.pip.y = spot.y + 0.1;
    this.pip.moveX = 0;
    this.pip.moveY = 0;
    this._cam3d = null;
    this.trail = [];
    this.snapCameraToHero();
    audio.playPortal();
    this.emit('onFastTravel', ent);
    return { ok: true, entity: ent };
  }

  /**
   * 4-way BFS over walkable tiles from the hero's current tile to a walkable tile
   * at or adjacent to `targetEntity`.
   */
  findPathToEntity(targetEntity) {
    if (!this.map || !targetEntity) return null;
    const dyn = this.getDynamicStateMap();
    const startX = Math.max(0, Math.min(this.map.width - 1, Math.floor(this.hero.x)));
    const startY = Math.max(0, Math.min(this.map.height - 1, Math.floor(this.hero.y)));
    const targetBlocked = this.isTileBlocked(targetEntity.x, targetEntity.y, dyn);

    const isGoal = (tx, ty) => {
      if (!targetBlocked) {
        return tx === targetEntity.x && ty === targetEntity.y;
      }
      const dist = Math.hypot(tx - targetEntity.x, ty - targetEntity.y);
      return dist <= 1.45;
    };

    if (isGoal(startX, startY)) {
      return [];
    }

    const width = this.map.width;
    const height = this.map.height;
    const visited = new Uint8Array(width * height);
    const parent = new Int32Array(width * height).fill(-1);
    const queue = new Int32Array(width * height);
    let head = 0;
    let tail = 0;

    const startIdx = startY * width + startX;
    visited[startIdx] = 1;
    queue[tail++] = startIdx;

    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];

    let goalIdx = -1;
    while (head < tail) {
      const cur = queue[head++];
      const cx = cur % width;
      const cy = (cur - cx) / width;

      for (const [ox, oy] of dirs) {
        const nx = cx + ox;
        const ny = cy + oy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const nIdx = ny * width + nx;
        if (visited[nIdx]) continue;
        if (this.isTileBlocked(nx, ny, dyn)) continue;
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        if (isGoal(nx, ny)) {
          goalIdx = nIdx;
          break;
        }
        queue[tail++] = nIdx;
      }
      if (goalIdx !== -1) break;
    }

    if (goalIdx === -1) return null;

    const waypoints = [];
    let trace = goalIdx;
    while (trace !== -1 && trace !== startIdx) {
      const tx = trace % width;
      const ty = (trace - tx) / width;
      waypoints.push({ x: tx + 0.5, y: ty + 0.5 });
      trace = parent[trace];
    }
    waypoints.reverse();
    return waypoints;
  }

  startAutoPathToEntity(targetEntity) {
    if (!this.map || !targetEntity) return { ok: false, reason: 'no_target' };
    const distNow = Math.hypot(targetEntity.x + 0.5 - this.hero.x, targetEntity.y + 0.5 - this.hero.y);
    if (distNow <= 1.65) {
      this.cancelAutoPath();
      return { ok: true, arrived: true, entity: targetEntity };
    }
    const waypoints = this.findPathToEntity(targetEntity);
    if (!waypoints) {
      return { ok: false, reason: 'blocked', entity: targetEntity };
    }
    if (waypoints.length === 0) {
      return { ok: true, arrived: true, entity: targetEntity };
    }
    this.autoPath = {
      waypoints,
      index: 0,
      targetEntity,
      label: targetEntity.label || 'Objective',
    };
    audio.playClick();
    this.emit('onAutoPathChange', this.autoPath);
    return { ok: true, arrived: false, entity: targetEntity, steps: waypoints.length };
  }

  startAutoPathToNextObjective() {
    const completed = this.getCompletedSet();
    const rescued = this.getRescuedSet();
    const next = this.getNextObjectiveEntity(completed, rescued);
    if (!next || !next.entity) {
      return { ok: false, reason: 'no_objective' };
    }
    return this.startAutoPathToEntity(next.entity);
  }

  cancelAutoPath() {
    if (!this.autoPath) return;
    this.autoPath = null;
    this.emit('onAutoPathChange', null);
  }

  finishAutoPath() {
    const target = this.autoPath?.targetEntity || null;
    this.autoPath = null;
    if (target) {
      const fdx = target.x + 0.5 - this.hero.x;
      const fdy = target.y + 0.5 - this.hero.y;
      if (Math.abs(fdx) > 0.05 || Math.abs(fdy) > 0.05) {
        this.hero.dir = Math.abs(fdx) > Math.abs(fdy) ? (fdx < 0 ? 'left' : 'right') : (fdy < 0 ? 'up' : 'down');
        this.hero.moveX = 0;
        this.hero.moveY = 0;
      }
    }
    this.emit('onAutoPathChange', null);
  }

  findMinimapMarkerAt(cx, cy) {
    let best = null;
    let bestDist = 13;
    for (const mk of this.minimapMarkers || []) {
      const d = Math.hypot(mk.x - cx, mk.y - cy);
      if (d <= bestDist) {
        bestDist = d;
        best = mk;
      }
    }
    return best;
  }

  handleMinimapClick(cx, cy) {
    const marker = this.findMinimapMarkerAt(cx, cy);
    if (!marker || !marker.entity) return;
    const completed = this.getCompletedSet();
    const rescued = this.getRescuedSet();
    if (this.canFastTravelToEntity(marker.entity, completed, rescued)) {
      this.fastTravelToEntity(marker.entity);
    } else {
      const res = this.startAutoPathToEntity(marker.entity);
      this.emit('onMinimapAutoPath', marker.entity, res);
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.fillStyle = '#080c17';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    if (!this.map || !this.save) return;

    ctx.imageSmoothingEnabled = false;
    const dynamicOverrides = this.getDynamicStateMap();
    const completed = new Set(this.save.solvedTrials || this.save.completedTrials || []);
    const openedChests = new Set(this.save.openedChests || []);
    const rescued = new Set(this.save.rescuedDragons || []);

    const camX = Math.round(this.camera.x);
    const camY = Math.round(this.camera.y);

    // 32-Bit Isometric 2.5D & 64-Bit Nintendo 64 3D Era renderers
    if (this.eraKey === '32bit') {
      renderIsometric32Bit(this, ctx, dynamicOverrides, completed, openedChests, rescued);
      this.renderWayfinder(ctx, completed, rescued);
      this.renderMinimap(ctx, dynamicOverrides, completed, openedChests, camX, camY);
      return;
    }
    if (this.eraKey === '128bit') {
      if (renderCel128WebGL(this, ctx, dynamicOverrides, completed, openedChests)) {
        this._cel128UsingWebGL = true;
      } else {
        this._cel128UsingWebGL = false;
        renderN643D(this, ctx, dynamicOverrides, completed, openedChests, rescued);
      }
      this.renderWayfinder(ctx, completed, rescued);
      this.renderMinimap(ctx, dynamicOverrides, completed, openedChests, camX, camY);
      return;
    }
    if (this.eraKey === '64bit') {
      if (renderN64WebGL(this, ctx, dynamicOverrides, completed, openedChests)) {
        this._n64UsingWebGL = true;
      } else {
        this._n64UsingWebGL = false;
        renderN643D(this, ctx, dynamicOverrides, completed, openedChests, rescued);
      }
      this.renderWayfinder(ctx, completed, rescued);
      this.renderMinimap(ctx, dynamicOverrides, completed, openedChests, camX, camY);
      return;
    }

    const startCol = Math.max(0, Math.floor(camX / TILE_PX) - 1);
    const endCol = Math.min(this.map.width - 1, Math.ceil((camX + this.canvas.width) / TILE_PX) + 1);
    const startRow = Math.max(0, Math.floor(camY / TILE_PX) - 1);
    const endRow = Math.min(this.map.height - 1, Math.ceil((camY + this.canvas.height) / TILE_PX) + 1);

    const sparkRescued = rescued.has('dragon-spark');
    const is16Bit = this.eraKey === '16bit';
    const lightSources = is16Bit ? [] : null;

    // 1. Ground & Decor layers (integer pixel snapped to prevent subpixel seams)
    for (let y = startRow; y <= endRow; y++) {
      for (let x = startCol; x <= endCol; x++) {
        const sx = x * TILE_PX - camX;
        const sy = y * TILE_PX - camY;
        const groundTile = this.getEffectiveGroundTile(x, y, dynamicOverrides);
        if (this.eraKey === '8bit') {
          draw8BitGroundTile(this, ctx, x, y, sx, sy, groundTile, dynamicOverrides);
        } else if (is16Bit && (groundTile === 'bridge_broken' || groundTile === 'bridge_wood')) {
          this.drawSnesBridgeTile(ctx, groundTile, x, y, sx, sy, dynamicOverrides, lightSources);
        } else {
          const renderGroundId = is16Bit ? this.sprites.getTileVariantId(groundTile, this.eraKey, x, y) : groundTile;
          this.sprites.drawTile(ctx, renderGroundId, this.eraKey, sx, sy, TILE_PX, TILE_PX);

          // Animated water, lava & starfield shimmer (before SNES shoreline banks so glints stay in water)
          if (groundTile === 'water') {
            if (is16Bit) {
              this.drawSnesWaterAnimation(ctx, x, y, sx, sy);
            } else {
              const shimmer = Math.sin(this.time * 3 + x * 0.9 + y * 0.7);
              if (shimmer > 0.55) {
                ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
                ctx.fillRect(sx + 8, sy + 14 + Math.round(shimmer * 4), 16, 4);
              }
            }
          } else if (groundTile === 'lava') {
            if (is16Bit) {
              this.drawSnesLavaAnimation(ctx, x, y, sx, sy);
              if (x % 2 === 0 && y % 2 === 0) {
                lightSources.push({ x: sx + TILE_PX * 0.5, y: sy + TILE_PX * 0.5, r: TILE_PX * 1.5, rgb: '249, 115, 22', alpha: 0.11 });
              }
            } else {
              const pulse = Math.sin(this.time * 4 + x * 1.1 + y * 0.8);
              if (pulse > 0.4) {
                ctx.fillStyle = 'rgba(253, 224, 71, 0.42)';
                ctx.fillRect(sx + 10, sy + 16, 14, 5);
              }
            }
          } else if (groundTile === 'star_tile') {
            if (is16Bit) {
              this.drawSnesStarDetails(ctx, x, y, sx, sy);
            } else {
              const twinkle = Math.sin(this.time * 5 + x * 2.3 + y * 1.7);
              if (twinkle > 0.65) {
                ctx.fillStyle = 'rgba(254, 240, 138, 0.75)';
                ctx.fillRect(sx + ((x * 13) % 34) + 4, sy + ((y * 17) % 34) + 4, 4, 4);
              }
            }
          }
        }

        // 16-Bit SNES organic terrain transitions & non-repeating micro-variation
        if (is16Bit) {
          this.drawSnesGroundDetails(ctx, x, y, sx, sy, groundTile, dynamicOverrides);
        }

        // Bit 1 visual upgrade: swaying flower pixels after Spark is rescued
        if (sparkRescued && groundTile === 'grass_flower') {
          const sway = Math.round(Math.sin(this.time * 4 + x + y) * 2);
          ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
          ctx.fillRect(sx + 20 + sway, sy + 14, 4, 4);
        }
      }
    }

    // 1b. 16-Bit SNES Directional Cast Shadows + Decor Layer
    for (let y = startRow; y <= endRow; y++) {
      for (let x = startCol; x <= endCol; x++) {
        const sx = x * TILE_PX - camX;
        const sy = y * TILE_PX - camY;
        const decorTile = this.getEffectiveDecorTile(x, y, dynamicOverrides);
        if (!decorTile) continue;

        if (is16Bit) {
          this.drawSnesDecorShadow(ctx, x, y, sx, sy, decorTile, dynamicOverrides);
          if (decorTile === 'stone_wall' || decorTile === 'ice_wall' || decorTile === 'obsidian_wall') {
            const wallTileId = this.resolveSnesWallTileId(x, y, decorTile, dynamicOverrides);
            this.sprites.drawTile(ctx, wallTileId, this.eraKey, sx, sy, TILE_PX, TILE_PX);
            // Crisp left/right edge trim on exposed vertical wall faces so 1-tile walls stay framed
            const wSame = x > 0 && this.getEffectiveDecorTile(x - 1, y, dynamicOverrides) === decorTile;
            const eSame = x + 1 < this.map.width && this.getEffectiveDecorTile(x + 1, y, dynamicOverrides) === decorTile;
            if (!wSame) {
              ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
              ctx.fillRect(sx + 1, sy, 2, TILE_PX);
              ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
              ctx.fillRect(sx, sy, 1, TILE_PX);
            }
            if (!eSame) {
              ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
              ctx.fillRect(sx + TILE_PX - 2, sy, 2, TILE_PX);
            }
            if (decorTile === 'ice_wall') {
              const sSame = y + 1 < this.map.height && this.getEffectiveDecorTile(x, y + 1, dynamicOverrides) === decorTile;
              if (!wSame) {
                ctx.fillStyle = 'rgba(186, 230, 253, 0.26)';
                ctx.fillRect(sx - 3, sy, 3, TILE_PX);
              }
              if (!sSame) {
                ctx.fillStyle = 'rgba(186, 230, 253, 0.28)';
                ctx.fillRect(sx, sy + TILE_PX, TILE_PX, 4);
              }
            }
          } else {
            this.sprites.drawTile(ctx, decorTile, this.eraKey, sx, sy, TILE_PX, TILE_PX);
          }
          // Register dynamic SNES point light sources
          if (decorTile === 'campfire' || decorTile === 'torch') {
            const flicker = 0.9 + 0.1 * Math.sin(this.time * 11 + x * 3 + y);
            lightSources.push({
              x: sx + TILE_PX * 0.5,
              y: sy + TILE_PX * 0.35,
              r: TILE_PX * (decorTile === 'campfire' ? 2.5 : 2.1) * flicker,
              rgb: '251, 146, 60',
              alpha: decorTile === 'campfire' ? 0.34 : 0.26,
            });
          } else if (decorTile === 'portal' || decorTile === 'crystal_pillar') {
            const pulse = 0.88 + 0.12 * Math.sin(this.time * 4.5 + x);
            lightSources.push({
              x: sx + TILE_PX * 0.5,
              y: sy + TILE_PX * 0.5,
              r: TILE_PX * 2.1 * pulse,
              rgb: '56, 189, 248',
              alpha: 0.28,
            });
          } else if (decorTile === 'vault_shrine') {
            lightSources.push({
              x: sx + TILE_PX * 0.5,
              y: sy + TILE_PX * 0.45,
              r: TILE_PX * 2.4,
              rgb: '250, 204, 21',
              alpha: 0.28,
            });
          }
        } else if (this.eraKey === '8bit') {
          draw8BitDecorTile(this, ctx, x, y, sx, sy, decorTile, dynamicOverrides);
        } else {
          this.sprites.drawTile(ctx, decorTile, this.eraKey, sx, sy, TILE_PX, TILE_PX);
        }
      }
    }

    // 1.5. Auto-path breadcrumb dots on the overworld floor
    if (this.autoPath && this.autoPath.waypoints.length > 0) {
      ctx.save();
      const pulse = 0.55 + 0.35 * Math.sin(this.time * 7);
      for (let i = this.autoPath.index; i < this.autoPath.waypoints.length; i++) {
        const wp = this.autoPath.waypoints[i];
        const wx = Math.round(wp.x * TILE_PX - camX);
        const wy = Math.round(wp.y * TILE_PX - camY);
        if (wx < -12 || wy < -12 || wx > this.canvas.width + 12 || wy > this.canvas.height + 12) continue;
        const isFinal = i === this.autoPath.waypoints.length - 1;
        ctx.fillStyle = isFinal
          ? `rgba(250, 204, 21, ${pulse.toFixed(2)})`
          : `rgba(56, 189, 248, ${(pulse * 0.85).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(wx, wy, isFinal ? 6 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Entities (sorted by Y along with Hero & Pip for clean depth)
    const drawList = [];

    for (const ent of this.map.entities || []) {
      drawList.push({
        sortY: ent.y + 0.5,
        draw: () => this.drawEntity(ctx, ent, completed, openedChests, rescued, camX, camY),
      });
    }

    // Pip
    drawList.push({
      sortY: this.pip.y,
      draw: () => {
        const px = Math.round(this.pip.x * TILE_PX - camX);
        const py = Math.round(this.pip.y * TILE_PX - camY);
        const pipSize = TILE_PX * 0.85;
        const bob = Math.round(Math.sin(this.time * 6) * 2);
        if (is16Bit) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
          ctx.beginPath();
          ctx.ellipse(px, py + 2, pipSize * 0.3, pipSize * 0.13, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (this.eraKey === '8bit') {
          draw8BitPixelShadow(ctx, px, py, 24);
        }
        this.sprites.drawPip(
          ctx,
          this.save.appearance,
          this.eraKey,
          this.pip.dir,
          this.pip.frame,
          px - pipSize / 2,
          py - pipSize * 0.82 + bob,
          pipSize,
          pipSize
        );
      },
    });

    // Hero (shadow.png is already layer 0 of drawHero, so no extra runtime ellipse)
    drawList.push({
      sortY: this.hero.y,
      draw: () => {
        const hx = Math.round(this.hero.x * TILE_PX - camX);
        const hy = Math.round(this.hero.y * TILE_PX - camY);
        const heroSize = this.eraKey === '16bit' ? TILE_PX * 1.25 : TILE_PX * 1.1;
        this.sprites.drawHero(
          ctx,
          this.save.appearance,
          this.eraKey,
          this.hero.dir,
          this.hero.frame,
          hx - heroSize / 2,
          hy - heroSize * 0.82,
          heroSize,
          heroSize
        );
      },
    });

    drawList.sort((a, b) => a.sortY - b.sortY);
    for (const item of drawList) {
      item.draw();
    }

    // 2b. 16-Bit SNES Dynamic Lighting, Drifting Cloud Shadows & Golden-Hour Atmosphere
    if (is16Bit) {
      this.renderSnesAtmosphere(ctx, lightSources, camX, camY);
    }

    // 3. Biome Ambiance Particles (per-Realm palette; subtle ambient glow or full Bit Restored radiance)
    const BIOME_PARTICLE_RGB = {
      'realm-01-meadow': '253, 224, 71',  // gold fireflies
      'realm-02-ruins': '167, 243, 208',  // emerald dust motes
      'realm-03-cavern': '251, 146, 60',  // glowing orange embers
      'realm-04-hollow': '186, 230, 253', // icy-blue snowflakes
      'realm-05-woods': '190, 242, 100',  // lime/gold wisps
      'realm-06-crypt': '45, 212, 191',   // misty teal spores
      'realm-16-01-shallows': '125, 211, 252', // lagoon spray & sun motes
      'realm-16-02-market': '253, 224, 71',    // harbor sunlit dust
      'realm-16-03-grotto': '196, 181, 253',   // iridescent pearl glints
      'realm-16-04-lighthouse': '186, 230, 253',
      'realm-16-05-courtyard': '251, 191, 36', // warm brass clockwork sparks
      'realm-16-06-pendulum': '253, 186, 116', // copper pendulum motes
      'realm-16-07-foundry': '251, 146, 60',   // rising furnace embers
      'realm-16-08-chronometer': '147, 197, 253', // astral clockwork motes
      'realm-16-09-terrace': '248, 113, 113',  // volcanic magma embers
      'realm-16-10-alembic': '125, 211, 252',  // frost-alchemy glints
      'realm-16-11-vault': '251, 146, 60',     // caldera forge embers
      'realm-16-12-core': '232, 121, 249',     // violet core sparks
      'realm-16-13-clouddock': '224, 242, 254', // luminous cloud motes
      'realm-16-14-starbridge': '186, 230, 253', // starlight motes
      'realm-16-15-bastion': '254, 240, 138',  // sunlit sky-citadel motes
      'realm-16-16-throne': '192, 132, 252',   // amethyst cosmic wisps
    };
    const anyRescued = rescued.size > 0;
    const isAtmosphericBiome = ['realm-03-cavern', 'realm-04-hollow', 'realm-05-woods', 'realm-06-crypt'].includes(
      this.map.realmId
    );
    if (is16Bit || anyRescued || isAtmosphericBiome) {
      const rgb = BIOME_PARTICLE_RGB[this.map.realmId] || '253, 224, 71';
      const intensity = anyRescued ? 1.0 : (is16Bit ? 0.78 : 0.6);
      for (const p of this.particles) {
        const sx = p.x - camX;
        const sy = p.y - camY;
        if (sx < -8 || sy < -8 || sx > this.canvas.width + 8 || sy > this.canvas.height + 8) continue;
        const alpha = (0.3 + 0.48 * Math.sin(this.time * 3.5 + p.phase)) * intensity;
        if (is16Bit) {
          ctx.fillStyle = `rgba(${rgb}, ${(alpha * 0.32).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(Math.round(sx) + 2, Math.round(sy) + 2, 6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${rgb}, ${alpha.toFixed(2)})`;
        ctx.fillRect(Math.round(sx), Math.round(sy), 4, 4);
      }
    }

    // 4. Next-Objective Wayfinder Arrow + Corner Minimap Overlay
    this.renderWayfinder(ctx, completed, rescued);
    this.renderMinimap(ctx, dynamicOverrides, completed, openedChests, camX, camY);
  }

  getEffectiveGroundTile(x, y, dynamicOverrides) {
    if (!this.map) return 'grass';
    const cx = Math.max(0, Math.min(this.map.width - 1, x));
    const cy = Math.max(0, Math.min(this.map.height - 1, y));
    const ov = dynamicOverrides.get(`${cx},${cy}`);
    if (ov && ov.layer === 'ground') return ov.tile;
    return this.map.layers.ground[cy]?.[cx] || 'grass';
  }

  getEffectiveDecorTile(x, y, dynamicOverrides) {
    if (!this.map) return null;
    const cx = Math.max(0, Math.min(this.map.width - 1, x));
    const cy = Math.max(0, Math.min(this.map.height - 1, y));
    const ov = dynamicOverrides.get(`${cx},${cy}`);
    if (ov && ov.layer === 'decor') return ov.tile;
    return this.map.layers.decor[cy]?.[cx] || null;
  }

  /**
   * N/S/E/W wall autotiling for 16-bit SNES (distinct top cap, solid interior roof mass,
   * and front masonry/cliff face with sparse 1-in-6 accent variants).
   */
  resolveSnesWallTileId(x, y, wallTile, dynamicOverrides) {
    const nSame = y > 0 && this.getEffectiveDecorTile(x, y - 1, dynamicOverrides) === wallTile;
    const sSame = y + 1 < this.map.height && this.getEffectiveDecorTile(x, y + 1, dynamicOverrides) === wallTile;
    if (nSame && sSame && this.sprites.hasTile(`${wallTile}_mid`, this.eraKey)) {
      return `${wallTile}_mid`;
    }
    if (!nSame && sSame && this.sprites.hasTile(`${wallTile}_top`, this.eraKey)) {
      return `${wallTile}_top`;
    }
    // Front cliff/masonry face: sparse 1-in-6 accent (hanging ivy, ice spire, carved rune)
    const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    if (hash % 6 === 0 && this.sprites.hasTile(`${wallTile}_accent`, this.eraKey)) {
      return `${wallTile}_accent`;
    }
    return wallTile;
  }

  /**
   * 16-Bit SNES auto-tiled organic shorelines, feathered grass-over-dirt borders,
   * stone curbs, and non-repeating world micro-variation.
   */
  drawSnesGroundDetails(ctx, x, y, sx, sy, groundTile, dynamicOverrides) {
    const isGrass = (t) => t === 'grass' || t === 'grass_flower' || t === 'flower_bed';
    const isWater = (t) => t === 'water';
    const isLiquid = (t) => t === 'water' || t === 'lava';
    const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;

    // 1. Non-repeating subtle ground micro-variation so large regions feel hand-painted
    if (isGrass(groundTile)) {
      const m = hash % 11;
      if (m === 0) {
        // Warm sunlit clover patch
        ctx.fillStyle = 'rgba(134, 239, 172, 0.22)';
        ctx.fillRect(sx + 6 + (hash % 18), sy + 8 + ((hash >> 4) % 18), 14, 8);
      } else if (m === 3) {
        // Tiny extra wildflower bud
        const fx = sx + 8 + (hash % 28);
        const fy = sy + 8 + ((hash >> 3) % 28);
        ctx.fillStyle = (hash & 1) ? '#fef08a' : '#f8fafc';
        ctx.fillRect(fx, fy, 3, 3);
      } else if (m === 6) {
        // Soft deeper turf cluster
        ctx.fillStyle = 'rgba(22, 101, 52, 0.16)';
        ctx.fillRect(sx + 10 + (hash % 16), sy + 12 + ((hash >> 5) % 16), 12, 6);
      }
    } else if (groundTile === 'dirt_path' || groundTile === 'sand') {
      const m = hash % 7;
      if (m === 0) {
        const px = sx + 6 + (hash % 32);
        const py = sy + 6 + ((hash >> 3) % 32);
        ctx.fillStyle = 'rgba(255, 248, 220, 0.35)';
        ctx.fillRect(px, py, 4, 2);
        ctx.fillStyle = 'rgba(120, 72, 32, 0.32)';
        ctx.fillRect(px, py + 2, 4, 2);
      } else if (m === 4) {
        ctx.fillStyle = 'rgba(138, 94, 52, 0.12)';
        ctx.fillRect(sx + 8, sy + 14 + ((hash >> 4) % 14), 22, 5);
      }
    }

    const n = this.getEffectiveGroundTile(x, y - 1, dynamicOverrides);
    const s = this.getEffectiveGroundTile(x, y + 1, dynamicOverrides);
    const w = this.getEffectiveGroundTile(x - 1, y, dynamicOverrides);
    const e = this.getEffectiveGroundTile(x + 1, y, dynamicOverrides);

    // 2. Auto-tiled SNES Riverbanks & Shorelines on water tiles bordering land
    if (isWater(groundTile)) {
      const foamOffset = Math.round(Math.sin(this.time * 3.2 + x * 0.9 + y * 0.7) * 1.5);
      const SHORE_STYLES = {
        sand: { lip: '#f2d28b', undercut: '#9a7136', bank: '#c2954e' },
        dirt_path: { lip: '#c89e6a', undercut: '#613c1d', bank: '#8a5e34' },
        stone_floor: { lip: '#94a3b8', undercut: '#2f3744', bank: '#475569' },
        ice_floor: { lip: '#e0f2fe', undercut: '#0369a1', bank: '#38bdf8' },
        obsidian_floor: { lip: '#4c1d95', undercut: '#0f0a1e', bank: '#1e1b4b' },
        brass_floor: { lip: '#d97706', undercut: '#451a03', bank: '#78350f' },
        cloud_floor: { lip: '#ebf5fc', undercut: '#86a8d4', bank: '#c4def2' },
        default: { lip: '#3ea647', undercut: '#14331d', bank: '#6b4423' },
      };
      const shoreFor = (t) => SHORE_STYLES[t] || SHORE_STYLES.default;
      const isLand = (t) => !isLiquid(t) && t !== 'bridge_wood' && t !== 'bridge_broken';

      if (isLand(n)) {
        const st = shoreFor(n);
        ctx.fillStyle = 'rgba(103, 232, 249, 0.20)';
        ctx.fillRect(sx, sy + 14, TILE_PX, 10);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx, sy, TILE_PX, 4);
        ctx.fillStyle = st.undercut;
        ctx.fillRect(sx, sy + 4, TILE_PX, 2);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx, sy + 6, TILE_PX, 7);
        ctx.fillStyle = 'rgba(10, 32, 64, 0.45)';
        ctx.fillRect(sx, sy + 13, TILE_PX, 3);
        ctx.fillStyle = 'rgba(224, 247, 255, 0.72)';
        ctx.fillRect(sx + 2, sy + 15 + foamOffset, TILE_PX - 4, 2);
      }
      if (isLand(s)) {
        const st = shoreFor(s);
        ctx.fillStyle = 'rgba(103, 232, 249, 0.16)';
        ctx.fillRect(sx, sy + TILE_PX - 16, TILE_PX, 10);
        ctx.fillStyle = 'rgba(224, 247, 255, 0.58)';
        ctx.fillRect(sx + 3, sy + TILE_PX - 8 - foamOffset, TILE_PX - 6, 2);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx, sy + TILE_PX - 6, TILE_PX, 3);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx, sy + TILE_PX - 3, TILE_PX, 3);
      }
      if (isLand(w)) {
        const st = shoreFor(w);
        ctx.fillStyle = 'rgba(103, 232, 249, 0.18)';
        ctx.fillRect(sx + 8, sy, 9, TILE_PX);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx, sy, 4, TILE_PX);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx + 4, sy, 4, TILE_PX);
        ctx.fillStyle = 'rgba(10, 32, 64, 0.32)';
        ctx.fillRect(sx + 8, sy, 3, TILE_PX);
        ctx.fillStyle = 'rgba(224, 247, 255, 0.65)';
        ctx.fillRect(sx + 10 + foamOffset, sy + 4, 2, TILE_PX - 8);
      }
      if (isLand(e)) {
        const st = shoreFor(e);
        ctx.fillStyle = 'rgba(103, 232, 249, 0.18)';
        ctx.fillRect(sx + TILE_PX - 17, sy, 9, TILE_PX);
        ctx.fillStyle = 'rgba(224, 247, 255, 0.62)';
        ctx.fillRect(sx + TILE_PX - 11 - foamOffset, sy + 4, 2, TILE_PX - 8);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx + TILE_PX - 8, sy, 4, TILE_PX);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx + TILE_PX - 4, sy, 4, TILE_PX);
      }
      // Soft rounded inner-corner reef shelves
      if (isLand(n) && isLand(w)) {
        const st = shoreFor(n);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx, sy, 9, 9);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx + 4, sy + 4, 7, 7);
      }
      if (isLand(n) && isLand(e)) {
        const st = shoreFor(n);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx + TILE_PX - 9, sy, 9, 9);
        ctx.fillStyle = st.bank;
        ctx.fillRect(sx + TILE_PX - 11, sy + 4, 7, 7);
      }
      if (isLand(s) && isLand(w)) {
        const st = shoreFor(s);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx, sy + TILE_PX - 9, 9, 9);
      }
      if (isLand(s) && isLand(e)) {
        const st = shoreFor(s);
        ctx.fillStyle = st.lip;
        ctx.fillRect(sx + TILE_PX - 9, sy + TILE_PX - 9, 9, 9);
      }
    }

    // 2b. Volcanic Cliff-Ledge Overhangs & Magma Underglow where solid platforms border lava
    if (groundTile === 'lava') {
      const isPlatform = (t) => !isLiquid(t) && t !== 'bridge_wood' && t !== 'bridge_broken' && t !== 'star_tile';
      const ledgeStyle = (t) => {
        if (t === 'brass_floor') return { rim: '#de9e32', face: '#6e301b', deep: '#2e1414' };
        if (t === 'obsidian_floor') return { rim: '#635785', face: '#261c40', deep: '#120c21' };
        if (t === 'dirt_path' || t === 'sand') return { rim: '#ba8352', face: '#633d2b', deep: '#36201d' };
        return { rim: '#949ba3', face: '#39415e', deep: '#1c2038' };
      };
      if (isPlatform(n)) {
        const st = ledgeStyle(n);
        ctx.fillStyle = st.rim;
        ctx.fillRect(sx, sy, TILE_PX, 2);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx, sy + 2, TILE_PX, 7);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx, sy + 9, TILE_PX, 2);
        ctx.fillStyle = 'rgba(251, 146, 60, 0.34)';
        ctx.fillRect(sx, sy + 11, TILE_PX, 5);
      }
      if (isPlatform(s)) {
        const st = ledgeStyle(s);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
        ctx.fillRect(sx, sy + TILE_PX - 7, TILE_PX, 4);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx, sy + TILE_PX - 3, TILE_PX, 3);
      }
      if (isPlatform(w)) {
        const st = ledgeStyle(w);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx, sy, 3, TILE_PX);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx + 3, sy, 2, TILE_PX);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
        ctx.fillRect(sx + 5, sy, 4, TILE_PX);
      }
      if (isPlatform(e)) {
        const st = ledgeStyle(e);
        ctx.fillStyle = 'rgba(249, 115, 22, 0.26)';
        ctx.fillRect(sx + TILE_PX - 9, sy, 4, TILE_PX);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx + TILE_PX - 5, sy, 2, TILE_PX);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx + TILE_PX - 3, sy, 3, TILE_PX);
      }
    }

    // 2c. Skyway Cumulus Cloud Overhangs & Astral Stone Walkway Bevels over star_tile
    if (groundTile === 'star_tile') {
      const drawCloudPuff = (cx, cy, rx, ry) => {
        ctx.fillStyle = 'rgba(78, 106, 153, 0.42)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, rx + 1, ry + 1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#86a8d4';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 1.5, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#c4def2';
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx * 0.92, ry * 0.85, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ebf5fc';
        ctx.beginPath();
        ctx.ellipse(cx - 1, cy - 1.5, rx * 0.72, ry * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      };
      const j0 = (hash % 5) - 2;
      const j1 = ((hash >> 3) % 5) - 2;
      const j2 = ((hash >> 6) % 5) - 2;
      if (n === 'cloud_floor') {
        drawCloudPuff(sx + 8 + j0, sy + 2 + (hash & 1), 10 + (hash & 1), 8 + (hash % 3));
        drawCloudPuff(sx + 24 + j1, sy + 3 + ((hash >> 1) & 1), 11 + ((hash >> 2) & 1), 9 + ((hash >> 3) % 3));
        drawCloudPuff(sx + 40 + j2, sy + 2 + ((hash >> 4) & 1), 10 + ((hash >> 5) & 1), 8 + ((hash >> 4) % 3));
      }
      if (s === 'cloud_floor') {
        ctx.fillStyle = '#ebf5fc';
        ctx.beginPath();
        ctx.ellipse(sx + 9 + j0, sy + TILE_PX - 1, 10 + (hash & 1), 6 + (hash & 1), 0, 0, Math.PI * 2);
        ctx.ellipse(sx + 25 + j1, sy + TILE_PX - 2, 11 + ((hash >> 1) & 1), 7 + ((hash >> 2) & 1), 0, 0, Math.PI * 2);
        ctx.ellipse(sx + 40 + j2, sy + TILE_PX - 1, 10 + ((hash >> 3) & 1), 6 + ((hash >> 4) & 1), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fffdf5';
        ctx.fillRect(sx + 4, sy + TILE_PX - 4, TILE_PX - 8, 2);
      }
      if (w === 'cloud_floor') {
        drawCloudPuff(sx + 1 + (hash & 1), sy + 9 + j0, 8 + (hash % 3), 10 + (hash & 1));
        drawCloudPuff(sx + 2 + ((hash >> 1) & 1), sy + 24 + j1, 9 + ((hash >> 2) % 3), 11 + ((hash >> 3) & 1));
        drawCloudPuff(sx + 1 + ((hash >> 4) & 1), sy + 39 + j2, 8 + ((hash >> 5) % 3), 10 + ((hash >> 6) & 1));
      }
      if (e === 'cloud_floor') {
        drawCloudPuff(sx + TILE_PX - 1 - (hash & 1), sy + 9 + j0, 8 + (hash % 3), 10 + (hash & 1));
        drawCloudPuff(sx + TILE_PX - 2 - ((hash >> 1) & 1), sy + 24 + j1, 9 + ((hash >> 2) % 3), 11 + ((hash >> 3) & 1));
        drawCloudPuff(sx + TILE_PX - 1 - ((hash >> 4) & 1), sy + 39 + j2, 8 + ((hash >> 5) % 3), 10 + ((hash >> 6) & 1));
      }
      // Diagonal outer-corner cloud puffs so sky islands look billowy instead of pinched
      const nw = this.getEffectiveGroundTile(x - 1, y - 1, dynamicOverrides);
      const ne = this.getEffectiveGroundTile(x + 1, y - 1, dynamicOverrides);
      const sw = this.getEffectiveGroundTile(x - 1, y + 1, dynamicOverrides);
      const se = this.getEffectiveGroundTile(x + 1, y + 1, dynamicOverrides);
      if (nw === 'cloud_floor' && n !== 'cloud_floor' && w !== 'cloud_floor') {
        drawCloudPuff(sx + 2, sy + 2, 9, 8);
      }
      if (ne === 'cloud_floor' && n !== 'cloud_floor' && e !== 'cloud_floor') {
        drawCloudPuff(sx + TILE_PX - 2, sy + 2, 9, 8);
      }
      if (sw === 'cloud_floor' && s !== 'cloud_floor' && w !== 'cloud_floor') {
        drawCloudPuff(sx + 2, sy + TILE_PX - 2, 9, 7);
      }
      if (se === 'cloud_floor' && s !== 'cloud_floor' && e !== 'cloud_floor') {
        drawCloudPuff(sx + TILE_PX - 2, sy + TILE_PX - 2, 9, 7);
      }

      const isWalkway = (t) => t === 'stone_floor' || t === 'obsidian_floor' || t === 'brass_floor' || t === 'dirt_path';
      const astralColors = (t) => {
        if (t === 'obsidian_floor') return { face: '#261c40', rim: '#635785', glow: 'rgba(168, 85, 247, 0.34)' };
        if (t === 'brass_floor') return { face: '#6e301b', rim: '#de9e32', glow: 'rgba(251, 191, 36, 0.28)' };
        return { face: '#2f374d', rim: '#8792a8', glow: 'rgba(139, 92, 246, 0.30)' };
      };
      if (isWalkway(n)) {
        const ac = astralColors(n);
        ctx.fillStyle = ac.rim;
        ctx.fillRect(sx, sy, TILE_PX, 2);
        ctx.fillStyle = ac.face;
        ctx.fillRect(sx, sy + 2, TILE_PX, 7);
        ctx.fillStyle = '#090c1c';
        ctx.fillRect(sx, sy + 9, TILE_PX, 2);
        ctx.fillStyle = ac.glow;
        ctx.fillRect(sx, sy + 11, TILE_PX, 3);
      }
      if (isWalkway(s)) {
        const ac = astralColors(s);
        ctx.fillStyle = ac.glow;
        ctx.fillRect(sx, sy + TILE_PX - 4, TILE_PX, 2);
        ctx.fillStyle = ac.rim;
        ctx.fillRect(sx, sy + TILE_PX - 2, TILE_PX, 2);
      }
      if (isWalkway(w)) {
        const ac = astralColors(w);
        ctx.fillStyle = ac.face;
        ctx.fillRect(sx, sy, 3, TILE_PX);
        ctx.fillStyle = ac.glow;
        ctx.fillRect(sx + 3, sy, 2, TILE_PX);
      }
      if (isWalkway(e)) {
        const ac = astralColors(e);
        ctx.fillStyle = ac.glow;
        ctx.fillRect(sx + TILE_PX - 5, sy, 2, TILE_PX);
        ctx.fillStyle = ac.face;
        ctx.fillRect(sx + TILE_PX - 3, sy, 3, TILE_PX);
      }
    }

    // 2d. Frosted Ledge Bevels where obsidian/stone platforms border ice_floor
    if (groundTile === 'ice_floor') {
      const isPlatform = (t) => t === 'obsidian_floor' || t === 'stone_floor' || t === 'brass_floor';
      const ledgePalette = (t) => {
        if (t === 'obsidian_floor') return { rim: '#635785', face: '#261c40', deep: '#120c21' };
        if (t === 'brass_floor') return { rim: '#de9e32', face: '#6e301b', deep: '#2e1414' };
        return { rim: '#949ba3', face: '#39415e', deep: '#1c2038' };
      };
      if (isPlatform(n)) {
        const st = ledgePalette(n);
        ctx.fillStyle = st.rim;
        ctx.fillRect(sx, sy, TILE_PX, 2);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx, sy + 2, TILE_PX, 5);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx, sy + 7, TILE_PX, 2);
        ctx.fillStyle = 'rgba(27, 88, 145, 0.24)';
        ctx.fillRect(sx, sy + 9, TILE_PX, 4);
        ctx.fillStyle = 'rgba(230, 250, 255, 0.45)';
        ctx.fillRect(sx + 2, sy + 9, TILE_PX - 4, 2);
      }
      if (isPlatform(s)) {
        const st = ledgePalette(s);
        ctx.fillStyle = 'rgba(230, 250, 255, 0.50)';
        ctx.fillRect(sx + 1, sy + TILE_PX - 5, TILE_PX - 2, 3);
        ctx.fillStyle = st.rim;
        ctx.fillRect(sx, sy + TILE_PX - 2, TILE_PX, 2);
      }
      if (isPlatform(w)) {
        const st = ledgePalette(w);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx, sy, 2, TILE_PX);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx + 2, sy, 2, TILE_PX);
        ctx.fillStyle = 'rgba(27, 88, 145, 0.20)';
        ctx.fillRect(sx + 4, sy, 3, TILE_PX);
        ctx.fillStyle = 'rgba(230, 250, 255, 0.40)';
        ctx.fillRect(sx + 4, sy + 2, 2, TILE_PX - 4);
      }
      if (isPlatform(e)) {
        const st = ledgePalette(e);
        ctx.fillStyle = 'rgba(230, 250, 255, 0.42)';
        ctx.fillRect(sx + TILE_PX - 5, sy + 2, 2, TILE_PX - 4);
        ctx.fillStyle = st.face;
        ctx.fillRect(sx + TILE_PX - 3, sy, 2, TILE_PX);
        ctx.fillStyle = st.deep;
        ctx.fillRect(sx + TILE_PX - 1, sy, 1, TILE_PX);
      }
    } else if (groundTile === 'obsidian_floor' || groundTile === 'stone_floor') {
      // Subtle frost dusting along platform edges touching ice_floor
      ctx.fillStyle = 'rgba(224, 247, 255, 0.22)';
      if (n === 'ice_floor') ctx.fillRect(sx, sy, TILE_PX, 2);
      if (s === 'ice_floor') ctx.fillRect(sx, sy + TILE_PX - 2, TILE_PX, 2);
      if (w === 'ice_floor') ctx.fillRect(sx, sy, 2, TILE_PX);
      if (e === 'ice_floor') ctx.fillRect(sx + TILE_PX - 2, sy, 2, TILE_PX);
    }

    // 3. Organic Feathered Grass-over-Dirt / Grass-over-Sand Path Edges (matched to RAMP["grass"])
    if (groundTile === 'dirt_path' || groundTile === 'sand') {
      const grassEdge = '#3c8d3b';
      const grassDark = '#1e5c35';
      const dirtRim = 'rgba(99, 61, 43, 0.35)';
      const step = 6;

      if (isGrass(n)) {
        for (let i = 0; i < TILE_PX; i += step) {
          const depth = 4 + (((x * 7 + i) % 3) * 2);
          ctx.fillStyle = dirtRim;
          ctx.fillRect(sx + i, sy + depth, step, 2);
          ctx.fillStyle = grassDark;
          ctx.fillRect(sx + i, sy + depth - 2, step, 2);
          ctx.fillStyle = grassEdge;
          ctx.fillRect(sx + i, sy, step, depth - 2);
        }
      }
      if (isGrass(s)) {
        for (let i = 0; i < TILE_PX; i += step) {
          const depth = 4 + (((x * 5 + i) % 3) * 2);
          ctx.fillStyle = dirtRim;
          ctx.fillRect(sx + i, sy + TILE_PX - depth - 2, step, 2);
          ctx.fillStyle = grassDark;
          ctx.fillRect(sx + i, sy + TILE_PX - depth, step, 2);
          ctx.fillStyle = grassEdge;
          ctx.fillRect(sx + i, sy + TILE_PX - depth + 2, step, depth - 2);
        }
      }
      if (isGrass(w)) {
        for (let i = 0; i < TILE_PX; i += step) {
          const depth = 4 + (((y * 7 + i) % 3) * 2);
          ctx.fillStyle = dirtRim;
          ctx.fillRect(sx + depth, sy + i, 2, step);
          ctx.fillStyle = grassDark;
          ctx.fillRect(sx + depth - 2, sy + i, 2, step);
          ctx.fillStyle = grassEdge;
          ctx.fillRect(sx, sy + i, depth - 2, step);
        }
      }
      if (isGrass(e)) {
        for (let i = 0; i < TILE_PX; i += step) {
          const depth = 4 + (((y * 5 + i) % 3) * 2);
          ctx.fillStyle = dirtRim;
          ctx.fillRect(sx + TILE_PX - depth - 2, sy + i, 2, step);
          ctx.fillStyle = grassDark;
          ctx.fillRect(sx + TILE_PX - depth, sy + i, 2, step);
          ctx.fillStyle = grassEdge;
          ctx.fillRect(sx + TILE_PX - depth + 2, sy + i, depth - 2, step);
        }
      }
      // Smoothly rounded inner corners when two adjacent sides border grass
      if (isGrass(n) && isGrass(w)) {
        ctx.fillStyle = grassEdge;
        ctx.fillRect(sx, sy, 8, 8);
        ctx.fillStyle = grassDark;
        ctx.fillRect(sx + 6, sy + 6, 3, 3);
      }
      if (isGrass(n) && isGrass(e)) {
        ctx.fillStyle = grassEdge;
        ctx.fillRect(sx + TILE_PX - 8, sy, 8, 8);
        ctx.fillStyle = grassDark;
        ctx.fillRect(sx + TILE_PX - 9, sy + 6, 3, 3);
      }
      if (isGrass(s) && isGrass(w)) {
        ctx.fillStyle = grassEdge;
        ctx.fillRect(sx, sy + TILE_PX - 8, 8, 8);
        ctx.fillStyle = grassDark;
        ctx.fillRect(sx + 6, sy + TILE_PX - 9, 3, 3);
      }
      if (isGrass(s) && isGrass(e)) {
        ctx.fillStyle = grassEdge;
        ctx.fillRect(sx + TILE_PX - 8, sy + TILE_PX - 8, 8, 8);
        ctx.fillStyle = grassDark;
        ctx.fillRect(sx + TILE_PX - 9, sy + TILE_PX - 9, 3, 3);
      }
    }

    // 4. Subtle stone floor curb & drop shadow when bordering grass/dirt, plus cloud/sand/path feathering
    if (groundTile === 'stone_floor' || groundTile === 'brass_floor') {
      if (isGrass(s) || s === 'dirt_path') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
        ctx.fillRect(sx, sy + TILE_PX - 3, TILE_PX, 3);
      }
      if (isGrass(e) || e === 'dirt_path') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.fillRect(sx + TILE_PX - 3, sy, 3, TILE_PX);
      }
    } else if (groundTile === 'cloud_floor') {
      // Soft tufted grass planter borders when sky-garden grass pockets sit on clouds
      const step = 6;
      const nw = this.getEffectiveGroundTile(x - 1, y - 1, dynamicOverrides);
      const ne = this.getEffectiveGroundTile(x + 1, y - 1, dynamicOverrides);
      const sw = this.getEffectiveGroundTile(x - 1, y + 1, dynamicOverrides);
      const se = this.getEffectiveGroundTile(x + 1, y + 1, dynamicOverrides);
      if (isGrass(n)) {
        const startI = isGrass(nw) ? 0 : 6;
        const endI = isGrass(ne) ? TILE_PX : TILE_PX - 6;
        for (let i = startI; i < endI; i += step) {
          const d = 3 + ((x * 5 + i) % 3);
          ctx.fillStyle = 'rgba(30, 92, 53, 0.34)';
          ctx.fillRect(sx + i, sy + d, step, 2);
          ctx.fillStyle = '#3c8d3b';
          ctx.fillRect(sx + i, sy, step, d);
        }
      }
      if (isGrass(s)) {
        const startI = isGrass(sw) ? 0 : 6;
        const endI = isGrass(se) ? TILE_PX : TILE_PX - 6;
        for (let i = startI; i < endI; i += step) {
          const d = 3 + ((x * 7 + i) % 3);
          ctx.fillStyle = 'rgba(30, 92, 53, 0.34)';
          ctx.fillRect(sx + i, sy + TILE_PX - d - 2, step, 2);
          ctx.fillStyle = '#3c8d3b';
          ctx.fillRect(sx + i, sy + TILE_PX - d, step, d);
        }
      }
      if (isGrass(w)) {
        const startI = isGrass(nw) ? 0 : 6;
        const endI = isGrass(sw) ? TILE_PX : TILE_PX - 6;
        for (let i = startI; i < endI; i += step) {
          const d = 3 + ((y * 5 + i) % 3);
          ctx.fillStyle = 'rgba(30, 92, 53, 0.28)';
          ctx.fillRect(sx + d, sy + i, 2, step);
          ctx.fillStyle = '#3c8d3b';
          ctx.fillRect(sx, sy + i, d, step);
        }
      }
      if (isGrass(e)) {
        const startI = isGrass(ne) ? 0 : 6;
        const endI = isGrass(se) ? TILE_PX : TILE_PX - 6;
        for (let i = startI; i < endI; i += step) {
          const d = 3 + ((y * 7 + i) % 3);
          ctx.fillStyle = 'rgba(30, 92, 53, 0.28)';
          ctx.fillRect(sx + TILE_PX - d - 2, sy + i, 2, step);
          ctx.fillStyle = '#3c8d3b';
          ctx.fillRect(sx + TILE_PX - d, sy + i, d, step);
        }
      }
    } else if (isGrass(groundTile)) {
      // Softly round off sharp 90-degree corners of sky-garden grass planters sitting on cloud_floor
      const drawCloudCorner = (isLeft, isTop) => {
        const px = (offX, w) => (isLeft ? sx + offX : sx + TILE_PX - offX - w);
        const py = (offY, h) => (isTop ? sy + offY : sy + TILE_PX - offY - h);
        // Stepped 16-bit curved cloud cutout + dark turf rim
        ctx.fillStyle = '#ebf5fc';
        ctx.fillRect(px(0, 8), py(0, 3), 8, 3);
        ctx.fillRect(px(0, 5), py(3, 3), 5, 3);
        ctx.fillRect(px(0, 3), py(6, 2), 3, 2);
        ctx.fillStyle = '#1e5c35';
        ctx.fillRect(px(5, 3), py(3, 2), 3, 2);
        ctx.fillRect(px(3, 2), py(5, 3), 2, 3);
      };
      if (n === 'cloud_floor' && w === 'cloud_floor') drawCloudCorner(true, true);
      if (n === 'cloud_floor' && e === 'cloud_floor') drawCloudCorner(false, true);
      if (s === 'cloud_floor' && w === 'cloud_floor') drawCloudCorner(true, false);
      if (s === 'cloud_floor' && e === 'cloud_floor') drawCloudCorner(false, false);
    } else if (groundTile === 'dirt_path') {
      // Warm sandy bevel when dirt_path borders sand, or soft stone curb near stone/brass
      if (n === 'sand') {
        ctx.fillStyle = 'rgba(221, 169, 111, 0.42)';
        ctx.fillRect(sx, sy, TILE_PX, 4);
      }
      if (s === 'sand') {
        ctx.fillStyle = 'rgba(221, 169, 111, 0.42)';
        ctx.fillRect(sx, sy + TILE_PX - 4, TILE_PX, 4);
      }
      if (w === 'sand') {
        ctx.fillStyle = 'rgba(221, 169, 111, 0.36)';
        ctx.fillRect(sx, sy, 4, TILE_PX);
      }
      if (e === 'sand') {
        ctx.fillStyle = 'rgba(221, 169, 111, 0.36)';
        ctx.fillRect(sx + TILE_PX - 4, sy, 4, TILE_PX);
      }
      if (n === 'stone_floor' || n === 'brass_floor') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
        ctx.fillRect(sx, sy, TILE_PX, 3);
      }
    }
  }

  /**
   * Infer liquid/void underneath a 16-bit bridge tile from nearby non-bridge ground tiles.
   */
  inferSnesBridgeUnderTile(x, y, dynamicOverrides) {
    const isUnder = (t) => t === 'lava' || t === 'star_tile' || t === 'water';
    for (let r = 1; r <= 3; r++) {
      const candidates = [
        [x, y - r], [x, y + r], [x - r, y], [x + r, y],
        [x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r],
      ];
      for (const [cx, cy] of candidates) {
        if (cx < 0 || cy < 0 || cx >= this.map.width || cy >= this.map.height) continue;
        const t = this.getEffectiveGroundTile(cx, cy, dynamicOverrides);
        if (isUnder(t)) return t;
      }
    }
    return 'water';
  }

  /**
   * Detect whether a 16-bit bridge tile spans East-West (horizontal) rather than North-South.
   */
  isSnesBridgeHorizontal(x, y, dynamicOverrides) {
    const isBridge = (t) => t === 'bridge_wood' || t === 'bridge_broken';
    const isSpan = (t) => t === 'water' || t === 'lava' || t === 'star_tile';
    const traceEdge = (dx, dy) => {
      for (let step = 1; step <= 8; step++) {
        const tx = x + dx * step;
        const ty = y + dy * step;
        if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return null;
        const t = this.getEffectiveGroundTile(tx, ty, dynamicOverrides);
        if (!isBridge(t)) return t;
      }
      return null;
    };
    const endN = traceEdge(0, -1);
    const endS = traceEdge(0, 1);
    const endW = traceEdge(-1, 0);
    const endE = traceEdge(1, 0);
    const voidNS = isSpan(endN) || isSpan(endS);
    const voidWE = isSpan(endW) || isSpan(endE);
    if (voidNS && !voidWE) return true;
    if (voidWE && !voidNS) return false;
    return isSpan(endN) && isSpan(endS);
  }

  /**
   * Render a 16-bit SNES bridge over its true underlying liquid/void, oriented N-S or E-W
   * with outer-only timber rails across multi-tile wide spans.
   */
  drawSnesBridgeTile(ctx, groundTile, x, y, sx, sy, dynamicOverrides, lightSources) {
    const underTile = this.inferSnesBridgeUnderTile(x, y, dynamicOverrides);
    const underVariant = this.sprites.getTileVariantId(underTile, this.eraKey, x, y);
    this.sprites.drawTile(ctx, underVariant, this.eraKey, sx, sy, TILE_PX, TILE_PX);

    if (underTile === 'water') {
      this.drawSnesWaterAnimation(ctx, x, y, sx, sy);
    } else if (underTile === 'lava') {
      this.drawSnesLavaAnimation(ctx, x, y, sx, sy);
      if (lightSources && x % 2 === 0 && y % 2 === 0) {
        lightSources.push({ x: sx + TILE_PX * 0.5, y: sy + TILE_PX * 0.5, r: TILE_PX * 1.4, rgb: '249, 115, 22', alpha: 0.10 });
      }
    } else if (underTile === 'star_tile') {
      this.drawSnesStarDetails(ctx, x, y, sx, sy);
    }

    const isHorizontal = this.isSnesBridgeHorizontal(x, y, dynamicOverrides);
    const isBridge = (t) => t === 'bridge_wood' || t === 'bridge_broken';
    const nTile = this.getEffectiveGroundTile(x, y - 1, dynamicOverrides);
    const sTile = this.getEffectiveGroundTile(x, y + 1, dynamicOverrides);
    const wTile = this.getEffectiveGroundTile(x - 1, y, dynamicOverrides);
    const eTile = this.getEffectiveGroundTile(x + 1, y, dynamicOverrides);

    const isBroken = groundTile === 'bridge_broken';
    // In local unrotated coords: top edge (syOff=0) is N when vertical, E when rotated +90 deg;
    // bottom edge (syOff=19) is S when vertical, W when rotated +90 deg.
    const drawStartStub = !isBroken || (isHorizontal ? !isBridge(eTile) : !isBridge(nTile));
    const drawEndStub = !isBroken || (isHorizontal ? !isBridge(wTile) : !isBridge(sTile));

    const hideLeftRail = isHorizontal ? isBridge(nTile) : isBridge(wTile);
    const hideRightRail = isHorizontal ? isBridge(sTile) : isBridge(eTile);
    const railPx = Math.round((4 / 32) * TILE_PX); // 6px out of 48px
    const stubPx = Math.round((13 / 32) * TILE_PX); // 20px out of 48px (y=0..12 or y=19..31)

    // Subtle cast shadow onto liquid/void beneath the bridge deck (or stubs only when broken)
    ctx.fillStyle = 'rgba(8, 12, 24, 0.28)';
    if (!isBroken) {
      if (isHorizontal) {
        if (!isBridge(sTile)) ctx.fillRect(sx + 2, sy + TILE_PX - 3, TILE_PX - 4, 5);
      } else if (!isBridge(eTile)) {
        ctx.fillRect(sx + TILE_PX - 3, sy + 2, 5, TILE_PX - 4);
      }
    } else if (!hideRightRail) {
      if (isHorizontal) {
        if (drawEndStub) ctx.fillRect(sx + 2, sy + TILE_PX - 3, stubPx - 3, 5);
        if (drawStartStub) ctx.fillRect(sx + TILE_PX - stubPx + 1, sy + TILE_PX - 3, stubPx - 3, 5);
      } else {
        if (drawStartStub) ctx.fillRect(sx + TILE_PX - 3, sy + 2, 5, stubPx - 3);
        if (drawEndStub) ctx.fillRect(sx + TILE_PX - 3, sy + TILE_PX - stubPx + 1, 5, stubPx - 3);
      }
    }

    ctx.save();
    if (isHorizontal) {
      ctx.translate(sx + TILE_PX * 0.5, sy + TILE_PX * 0.5);
      ctx.rotate(Math.PI / 2);
      ctx.translate(-TILE_PX * 0.5, -TILE_PX * 0.5);
    } else {
      ctx.translate(sx, sy);
    }

    if (typeof this.sprites.drawTileRect === 'function') {
      const drawSlice = (syOff, sh, dy, dh) => {
        // Center planks (src x=4..28 -> dst x=railPx..TILE_PX-railPx)
        this.sprites.drawTileRect(ctx, groundTile, this.eraKey, 4, syOff, 24, sh, railPx, dy, TILE_PX - railPx * 2, dh);
        // Left strip: outer rail or seamless interior plank slice
        this.sprites.drawTileRect(ctx, groundTile, this.eraKey, hideLeftRail ? 8 : 0, syOff, 4, sh, 0, dy, railPx, dh);
        // Right strip: outer rail or seamless interior plank slice
        this.sprites.drawTileRect(ctx, groundTile, this.eraKey, hideRightRail ? 20 : 28, syOff, 4, sh, TILE_PX - railPx, dy, railPx, dh);
      };
      if (!isBroken) {
        drawSlice(0, 32, 0, TILE_PX);
      } else {
        if (drawStartStub) drawSlice(0, 13, 0, stubPx);
        if (drawEndStub) drawSlice(19, 13, TILE_PX - stubPx, stubPx);
        if (!drawStartStub && !drawEndStub) {
          // Sparse subtle drifting splinter on open interior chasm tiles
          const h = ((x * 73856093) ^ (y * 19349663)) >>> 0;
          if (h % 4 === 0) {
            const px = 10 + (h % 20);
            const py = 18 + ((h >> 3) % 10);
            const bob = underTile === 'star_tile' ? 0 : Math.round(Math.sin(this.time * 2.1 + x + y) * 1.5);
            ctx.fillStyle = 'rgba(8, 12, 24, 0.35)';
            ctx.fillRect(px + 1, py + 2 + bob, 9, 3);
            ctx.fillStyle = '#572e20';
            ctx.fillRect(px, py + bob, 9, 3);
            ctx.fillStyle = '#b87846';
            ctx.fillRect(px + 1, py + bob, 7, 1);
          }
        }
      }
    } else if (!isBroken || drawStartStub || drawEndStub) {
      this.sprites.drawTile(ctx, groundTile, this.eraKey, 0, 0, TILE_PX, TILE_PX);
    }
    ctx.restore();
  }

  /**
   * 16-Bit SNES layered animated water caustics & sun-glint sparkles.
   */
  drawSnesWaterAnimation(ctx, x, y, sx, sy) {
    const wave = Math.sin(this.time * 2.6 + x * 0.8 + y * 0.6);
    const shiftX = Math.round(Math.sin(this.time * 1.8 + y * 1.1) * 4);
    ctx.fillStyle = 'rgba(158, 224, 255, 0.24)';
    ctx.fillRect(sx + 8 + shiftX, sy + 12 + Math.round(wave * 2), 18, 3);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.18)';
    ctx.fillRect(sx + 20 - shiftX, sy + 30 - Math.round(wave * 2), 14, 2);

    const glint = Math.sin(this.time * 4.5 + x * 2.1 + y * 1.7);
    if (glint > 0.72) {
      ctx.fillStyle = 'rgba(240, 249, 255, 0.82)';
      const gx = sx + 10 + ((x * 13 + y * 7) % 26);
      const gy = sy + 10 + ((x * 5 + y * 11) % 26);
      ctx.fillRect(gx, gy, 4, 2);
      ctx.fillRect(gx + 1, gy - 1, 2, 4);
    }
  }

  /**
   * 16-Bit SNES animated molten ember shimmer on lava tiles.
   */
  drawSnesLavaAnimation(ctx, x, y, sx, sy) {
    const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 2.8 + (hash % 17) * 0.7);
    if (hash % 3 === 0) {
      const gx = sx + 10 + (hash % 24);
      const gy = sy + 12 + ((hash >> 4) % 22);
      ctx.fillStyle = `rgba(251, 146, 60, ${(0.12 + pulse * 0.22).toFixed(2)})`;
      ctx.fillRect(gx, gy, 6, 3);
      if (pulse > 0.78) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.55)';
        ctx.fillRect(gx + 2, gy, 2, 2);
      }
    }
  }

  /**
   * 16-Bit SNES non-repeating world-hashed twinkling stars & faint nebula flecks.
   */
  drawSnesStarDetails(ctx, x, y, sx, sy) {
    const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
    const starCount = (hash % 3) + 1;
    for (let i = 0; i < starCount; i++) {
      const h = ((hash >> (i * 5)) + i * 2654435761) >>> 0;
      const px = sx + 4 + (h % (TILE_PX - 8));
      const py = sy + 4 + ((h >> 6) % (TILE_PX - 8));
      const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * (2.2 + (h % 4) * 0.6) + (h % 31)));
      const palette = i === 0 ? '254, 243, 199' : i === 1 ? '186, 230, 253' : '216, 180, 254';
      ctx.fillStyle = `rgba(${palette}, ${(twinkle * 0.78).toFixed(2)})`;
      ctx.fillRect(px, py, 2, 2);
      if (h % 13 === 0 && twinkle > 0.72) {
        ctx.fillStyle = `rgba(${palette}, ${(twinkle * 0.45).toFixed(2)})`;
        ctx.fillRect(px - 2, py, 6, 2);
        ctx.fillRect(px, py - 2, 2, 6);
      }
    }
  }

  /**
   * 16-Bit SNES directional cast shadows (sun from top-left -> shadow down-right).
   */
  drawSnesDecorShadow(ctx, x, y, sx, sy, decorTile, dynamicOverrides) {
    const isWall = (t) => t === 'stone_wall' || t === 'ice_wall' || t === 'obsidian_wall' || t === 'mossy_gate_closed';
    if (isWall(decorTile)) {
      const nDecor = this.getEffectiveDecorTile(x, y - 1, dynamicOverrides);
      const sDecor = this.getEffectiveDecorTile(x, y + 1, dynamicOverrides);
      const eDecor = this.getEffectiveDecorTile(x + 1, y, dynamicOverrides);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
      if (!isWall(sDecor)) {
        ctx.fillRect(sx + 4, sy + TILE_PX, TILE_PX + (isWall(eDecor) ? 0 : 4), 10);
      }
      if (!isWall(eDecor)) {
        const topY = isWall(nDecor) ? sy : sy + 4;
        ctx.fillRect(sx + TILE_PX, topY, 8, sy + TILE_PX - topY);
      }
      return;
    }

    if (decorTile === 'tree' || decorTile === 'pine_tree') {
      ctx.fillStyle = 'rgba(12, 32, 24, 0.34)';
      ctx.beginPath();
      ctx.ellipse(sx + TILE_PX * 0.58, sy + TILE_PX * 0.86, TILE_PX * 0.44, TILE_PX * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (
      decorTile === 'bush' ||
      decorTile === 'statue' ||
      decorTile === 'vault_shrine' ||
      decorTile === 'column' ||
      decorTile === 'crystal_pillar' ||
      decorTile === 'anvil' ||
      decorTile === 'chest_closed' ||
      decorTile === 'chest_open' ||
      decorTile === 'coral' ||
      decorTile === 'gear_prop'
    ) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(sx + TILE_PX * 0.54, sy + TILE_PX * 0.82, TILE_PX * 0.36, TILE_PX * 0.15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  getCachedLightSprite(rgb, radius, alpha) {
    const r = Math.max(16, Math.round(radius / 8) * 8);
    const a = Math.round(alpha * 50) / 50;
    const key = `${rgb}:${r}:${a}`;
    if (this.lightSpriteCache.has(key)) return this.lightSpriteCache.get(key);
    const off = document.createElement('canvas');
    off.width = r * 2;
    off.height = r * 2;
    const octx = off.getContext('2d');
    const grad = octx.createRadialGradient(r, r, 2, r, r, r);
    grad.addColorStop(0, `rgba(${rgb}, ${a.toFixed(2)})`);
    grad.addColorStop(0.5, `rgba(${rgb}, ${(a * 0.35).toFixed(2)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    octx.fillStyle = grad;
    octx.fillRect(0, 0, r * 2, r * 2);
    if (this.lightSpriteCache.size > 48) this.lightSpriteCache.clear();
    this.lightSpriteCache.set(key, off);
    return off;
  }

  /**
   * 16-Bit SNES atmospheric pass: biome-aware lighting, dynamic radial point lights
   * (campfires, torches, portals, shrines), and coastal/sky/volcanic/cosmic mood.
   */
  renderSnesAtmosphere(ctx, lightSources, camX, camY) {
    const W = this.canvas.width;
    const H = this.canvas.height;
    const realmId = this.map?.realmId || '';
    const isAct1 = /^realm-16-0[1-4]/.test(realmId) || /^realm-0[1-8]/.test(realmId);
    const isAct2 = /^realm-16-0[5-8]/.test(realmId);
    const isAlembic = realmId === 'realm-16-10-alembic';
    const isAct3 = /^realm-16-(09|10|11|12)/.test(realmId);
    const isThrone = realmId === 'realm-16-16-throne';

    ctx.save();

    // 1. Drifting cloud shadows ONLY on sunny coastal / outdoor Act 1 realms
    if (isAct1) {
      const stride = 440;
      const cloudOffset = (this.time * 18) % stride;
      const camShiftX = ((camX * 0.25) % stride + stride) % stride;
      const maxCols = Math.ceil(W / stride) + 1;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.05)';
      for (let i = -1; i <= maxCols; i++) {
        const cx = i * stride + cloudOffset - camShiftX;
        const cy = (((i * 190 + 120 - camY * 0.2) % (H + 260)) + (H + 260)) % (H + 260) - 100;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 170, 62, -0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 2. Dynamic point-light glow halos (cached offscreen radial sprites)
    if (lightSources && lightSources.length > 0) {
      ctx.globalCompositeOperation = 'lighter';
      for (const ls of lightSources) {
        const sprite = this.getCachedLightSprite(ls.rgb, ls.r, ls.alpha);
        const half = sprite.width * 0.5;
        ctx.drawImage(sprite, Math.round(ls.x - half), Math.round(ls.y - half));
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // 3. Per-Act SNES atmospheric lighting wash
    if (isAct2) {
      // Clockwork Spire: warm amber-copper furnace bounce glow + subtle industrial depth
      const furnace = ctx.createLinearGradient(0, 0, 0, H);
      furnace.addColorStop(0, 'rgba(15, 23, 42, 0.16)');
      furnace.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      furnace.addColorStop(1, 'rgba(234, 88, 12, 0.10)');
      ctx.fillStyle = furnace;
      ctx.fillRect(0, 0, W, H);
    } else if (isAlembic) {
      // Glacial Alembic: crisp cool frost-crystal shimmer
      const frost = ctx.createLinearGradient(0, 0, W, H);
      frost.addColorStop(0, 'rgba(186, 230, 253, 0.08)');
      frost.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      frost.addColorStop(1, 'rgba(15, 23, 42, 0.20)');
      ctx.fillStyle = frost;
      ctx.fillRect(0, 0, W, H);
    } else if (isAct3) {
      // Alchemist's Caldera: volcanic magma heat-glow + deeper dungeon contrast
      const caldera = ctx.createLinearGradient(0, 0, 0, H);
      caldera.addColorStop(0, 'rgba(15, 10, 28, 0.20)');
      caldera.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      caldera.addColorStop(1, 'rgba(239, 68, 68, 0.10)');
      ctx.fillStyle = caldera;
      ctx.fillRect(0, 0, W, H);
    } else if (isThrone) {
      // Null's 16-Bit Throne: deep royal-indigo cosmic vignette + subtle astral purple mist
      const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.22, W * 0.5, H * 0.5, W * 0.68);
      vig.addColorStop(0, 'rgba(168, 85, 247, 0.05)');
      vig.addColorStop(0.65, 'rgba(15, 12, 41, 0.10)');
      vig.addColorStop(1, 'rgba(9, 6, 26, 0.28)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    } else if (isAct1) {
      // Tideglass Archipelago: warm SNES top-left sunlight wash + soft edge depth
      const sunGrad = ctx.createLinearGradient(0, 0, W, H);
      sunGrad.addColorStop(0, 'rgba(254, 243, 199, 0.08)');
      sunGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
      sunGrad.addColorStop(1, 'rgba(15, 23, 42, 0.13)');
      ctx.fillStyle = sunGrad;
      ctx.fillRect(0, 0, W, H);
    } else {
      // Shattered Skyway (clouddock / starbridge / bastion): ethereal sky-blue & gold sunbeams
      const skyBeam = ctx.createLinearGradient(0, 0, W, H);
      skyBeam.addColorStop(0, 'rgba(254, 243, 199, 0.08)');
      skyBeam.addColorStop(0.45, 'rgba(186, 230, 253, 0.05)');
      skyBeam.addColorStop(1, 'rgba(15, 23, 42, 0.15)');
      ctx.fillStyle = skyBeam;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  getNextObjectiveEntity(completed, rescued) {
    const ents = this.map?.entities || [];
    // 1. First unsolved main Trial whose prerequisite is met
    const runeStatus = getSkillRuneStatus(this.realm, completed);
    for (const ent of ents) {
      if (ent.type === 'trial' && !completed.has(ent.refId)) {
        if (!ent.requiredTrialId || completed.has(ent.requiredTrialId)) {
          // The boss stays locked until enough Skill Runes are solved: point at the nearest open rune instead.
          if (ent.refId === runeStatus.bossTrialId && runeStatus.needed > 0) {
            const rune = this.getNearestOpenSkillRune(completed);
            if (rune) {
              const done = Math.min(runeStatus.solvedCount, runeStatus.required);
              return {
          entity: rune,
          kind: 'skill_rune',
          text: t('nav.skillRuneProgress', { done, total: runeStatus.required }),
        };
            }
          }
          return { entity: ent, kind: 'trial', text: ent.label || t('nav.nextTrialFallback') };
        }
      }
    }
    // 2. Dragon Vault if not yet rescued
    const vault = ents.find((e) => e.type === 'vault' && !rescued.has(e.refId));
    if (vault) {
      return { entity: vault, kind: 'vault', text: vault.label || t('nav.vaultFallback') };
    }
    // 3. Forward portal to the next Realm
    const portal = ents.find(
      (e) => e.type === 'portal' && !String(e.id || '').startsWith('portal-back-')
    );
    if (portal) {
      return { entity: portal, kind: 'portal', text: portal.label || t('nav.portalFallback') };
    }
    return null;
  }

  getNearestOpenSkillRune(completed) {
    let best = null;
    let bestDist = Infinity;
    for (const ent of this.map?.entities || []) {
      if (ent.type !== 'skill_rune' || completed.has(ent.refId) || !isSkillRuneUnlocked(ent, completed)) continue;
      const d = Math.hypot(ent.x + 0.5 - this.hero.x, ent.y + 0.5 - this.hero.y);
      if (d < bestDist) {
        best = ent;
        bestDist = d;
      }
    }
    return best;
  }

  renderWayfinder(ctx, completed, rescued) {
    const next = this.getNextObjectiveEntity(completed, rescued);
    if (!next) {
      this.wayfinderRect = null;
      return;
    }
    const dx = next.entity.x + 0.5 - this.hero.x;
    const dy = next.entity.y + 0.5 - this.hero.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 4.5 && !this.autoPath) {
      this.wayfinderRect = null;
      return; // Already right next to it!
    }

    const angle = Math.atan2(dy, dx);
    // 8-way compass arrow
    const dirs = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const dirIdx = ((Math.round(angle / (Math.PI / 4)) % 8) + 8) % 8;
    const arrow = dirs[dirIdx];
    const steps = Math.round(dist);
    const shortName = next.text.length > 24 ? `${next.text.slice(0, 22)}…` : next.text;
    const label = this.autoPath
      ? t('nav.hud.walking', { name: shortName, steps })
      : t('nav.hud.walkTo', { arrow, name: shortName, steps });

    if (this.eraKey === '8bit') {
      render8BitWayfinder(this, ctx, next, label);
      return;
    }

    ctx.save();
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    const textW = ctx.measureText(label).width;
    const pillW = textW + 22;
    const pillH = 26;
    const px = 14;
    const py = 14;
    this.wayfinderRect = { x: px, y: py, w: pillW, h: pillH };

    const pulse = 0.78 + 0.22 * Math.sin(this.time * 5);
    if (this.eraKey === '16bit') {
      // Ornate SNES royal-indigo & beveled gold-trimmed wayfinder plaque
      ctx.fillStyle = 'rgba(6, 10, 20, 0.45)';
      ctx.beginPath();
      ctx.roundRect(px + 2, py + 3, pillW, pillH, 6);
      ctx.fill();

      const wfBg = ctx.createLinearGradient(px, py, px, py + pillH);
      wfBg.addColorStop(0, 'rgba(30, 41, 82, 0.95)');
      wfBg.addColorStop(1, 'rgba(13, 19, 44, 0.96)');
      ctx.fillStyle = wfBg;
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 6);
      ctx.fill();

      ctx.strokeStyle = next.kind === 'portal' ? '#38bdf8' : '#b45309';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      ctx.strokeStyle = next.kind === 'portal'
        ? `rgba(186, 230, 253, ${pulse.toFixed(2)})`
        : `rgba(253, 230, 138, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(px + 1.5, py + 1.5, pillW - 3, pillH - 3, 4.5);
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(11, 16, 32, 0.86)';
      ctx.beginPath();
      ctx.roundRect(px, py, pillW, pillH, 999);
      ctx.fill();
      ctx.strokeStyle =
        next.kind === 'portal'
          ? `rgba(56, 189, 248, ${pulse.toFixed(2)})`
          : next.kind === 'vault'
            ? `rgba(251, 113, 133, ${pulse.toFixed(2)})`
            : `rgba(250, 204, 21, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.fillStyle = next.kind === 'portal' ? '#bae6fd' : next.kind === 'vault' ? '#fecdd3' : '#fef08a';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + 11, py + pillH / 2 + 0.5);
    ctx.restore();
  }

  getIso32MinimapMetrics(dynamicOverrides) {
    const W = this.map.width;
    const H = this.map.height;
    let maxElev = 1.5;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const g = this.getEffectiveGroundTile(x, y, dynamicOverrides);
        const e = getTileElevation(this.map, x, y, g);
        if (e > maxElev) maxElev = e;
      }
    }
    maxElev = Math.min(6, maxElev);
    const mHW = Math.max(2.1, Math.min(4.6, 204 / Math.max(1, W + H)));
    const mHH = mHW * 0.5;
    const elevStep = Math.max(1.8, Math.min(3.4, mHH * 1.4));
    const slabBaseH = Math.max(4, Math.round(elevStep * 1.6));
    const topHeadroom = Math.ceil(maxElev * elevStep) + 6;
    const isoW = Math.ceil((W + H) * mHW);
    const isoH = Math.ceil((W + H) * mHH + topHeadroom + slabBaseH + 4);
    const originX = H * mHW;
    const originY = topHeadroom;
    return { mHW, mHH, elevStep, slabBaseH, isoW, isoH, originX, originY };
  }

  ensureIso32MinimapCache(dynamicOverrides, completed, metrics) {
    const cacheKey = `${this.map.id}:32bit:${[...completed].sort().join(',')}`;
    if (this.minimapCanvas && this.minimapCacheKey === cacheKey) {
      return this.minimapCanvas;
    }

    const { mHW, mHH, elevStep, slabBaseH, isoW, isoH, originX, originY } = metrics;
    const dpr = 2;
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.ceil(isoW * dpr));
    off.height = Math.max(1, Math.ceil(isoH * dpr));
    const octx = off.getContext('2d');
    octx.save();
    octx.scale(dpr, dpr);

    const shadeHex = (hex, factor) => {
      if (!hex || hex[0] !== '#') return hex || '#334155';
      const n = hex.length === 4
        ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
        : hex;
      let r = parseInt(n.slice(1, 3), 16);
      let g = parseInt(n.slice(3, 5), 16);
      let b = parseInt(n.slice(5, 7), 16);
      if (factor >= 1) {
        const t = Math.min(0.45, factor - 1);
        r = Math.round(r + (255 - r) * t);
        g = Math.round(g + (252 - g) * t);
        b = Math.round(b + (240 - b) * t * 0.85);
      } else {
        const t = Math.max(0, Math.min(0.85, 1 - factor));
        r = Math.round(r * (1 - t) + 14 * t);
        g = Math.round(g * (1 - t) + 20 * t);
        b = Math.round(b * (1 - t) + 38 * t);
      }
      return `rgb(${r},${g},${b})`;
    };

    const W = this.map.width;
    const H = this.map.height;

    // Precompute elevation grid so we can draw crisp terraced cliff walls & shorelines
    const groundGrid = new Array(H);
    const decorGrid = new Array(H);
    const elevGrid = new Array(H);
    for (let y = 0; y < H; y++) {
      groundGrid[y] = new Array(W);
      decorGrid[y] = new Array(W);
      elevGrid[y] = new Array(W);
      for (let x = 0; x < W; x++) {
        const g = this.getEffectiveGroundTile(x, y, dynamicOverrides);
        groundGrid[y][x] = g;
        decorGrid[y][x] = this.getEffectiveDecorTile(x, y, dynamicOverrides);
        elevGrid[y][x] = getTileElevation(this.map, x, y, g);
      }
    }

    const drawMiniDiamond = (cx, cy, hw, hh, fill) => {
      octx.beginPath();
      octx.moveTo(cx, cy - hh);
      octx.lineTo(cx + hw, cy);
      octx.lineTo(cx, cy + hh);
      octx.lineTo(cx - hw, cy);
      octx.closePath();
      octx.fillStyle = fill;
      octx.fill();
    };

    const drawMiniPrism = (cx, cy, hw, hh, wallH, topCol, leftCol, rightCol, turfL = null, turfR = null) => {
      // Left (south-west) wall
      if (wallH > 0.2) {
        octx.beginPath();
        octx.moveTo(cx - hw, cy);
        octx.lineTo(cx, cy + hh);
        octx.lineTo(cx, cy + hh + wallH);
        octx.lineTo(cx - hw, cy + wallH);
        octx.closePath();
        octx.fillStyle = leftCol;
        octx.fill();

        // Right (south-east) wall
        octx.beginPath();
        octx.moveTo(cx + hw, cy);
        octx.lineTo(cx, cy + hh);
        octx.lineTo(cx, cy + hh + wallH);
        octx.lineTo(cx + hw, cy + wallH);
        octx.closePath();
        octx.fillStyle = rightCol;
        octx.fill();

        if (turfL && turfR) {
          const lip = Math.min(wallH, Math.max(1.1, elevStep * 0.45));
          octx.beginPath();
          octx.moveTo(cx - hw, cy);
          octx.lineTo(cx, cy + hh);
          octx.lineTo(cx, cy + hh + lip);
          octx.lineTo(cx - hw, cy + lip);
          octx.closePath();
          octx.fillStyle = turfL;
          octx.fill();

          octx.beginPath();
          octx.moveTo(cx + hw, cy);
          octx.lineTo(cx, cy + hh);
          octx.lineTo(cx, cy + hh + lip);
          octx.lineTo(cx + hw, cy + lip);
          octx.closePath();
          octx.fillStyle = turfR;
          octx.fill();
        }
      }
      drawMiniDiamond(cx, cy, hw, hh, topCol);
    };

    const isEarthy = (t) => t === 'grass' || t === 'grass_flower' || t === 'flower_bed' || t === 'dirt_path';
    const isWallDecor = (t) =>
      t === 'stone_wall' ||
      t === 'ice_wall' ||
      t === 'obsidian_wall' ||
      t === 'mossy_gate_closed' ||
      t === 'column' ||
      t === 'crystal_pillar';

    const mapIdStr = String(this.map?.realmId || this.map?.id || '').toLowerCase();
    const mapNameStr = String(this.map?.name || '').toLowerCase();
    const theme = (mapIdStr.includes('bastion') || mapNameStr.includes('bastion') || mapNameStr.includes('shieldwall'))
      ? 'bastion'
      : (mapIdStr.includes('archive') || mapNameStr.includes('archive'))
        ? 'archives'
        : (mapIdStr.includes('foundry') || mapNameStr.includes('foundry') || mapNameStr.includes('cinder') || mapNameStr.includes('forge'))
          ? 'foundry'
          : (mapIdStr.includes('cavern') || mapIdStr.includes('hollow') || mapIdStr.includes('crypt') || mapNameStr.includes('prism'))
            ? 'caverns'
            : (mapIdStr.includes('citadel') || mapIdStr.includes('sanctum') || mapIdStr.includes('observatory') || mapIdStr.includes('keep'))
              ? 'citadel'
              : 'highlands';

    const ISO32_THEME_MINIMAP = {
      bastion: {
        brass_floor: '#53677d',
        lava: '#0e7490',
        stone_floor: '#a8b6c8',
        bridge_wood: '#7c8da1',
        bridge_broken: '#475569',
        gear_prop: '#5eead4',
        torch: '#2dd4bf',
        mossy_gate_closed: '#2dd4bf',
        mossy_gate_open: '#5eead4',
      },
      foundry: {
        brass_floor: '#c6863b',
        stone_floor: '#8c97a8',
        lava: '#f97316',
        bridge_wood: '#94a3b8',
        bridge_broken: '#64748b',
        mossy_gate_closed: '#f87171',
        mossy_gate_open: '#2dd4bf',
      },
      caverns: {
        ice_wall: '#2b4f82',
        ice_floor: '#38bdf8',
        obsidian_floor: '#262140',
        bridge_wood: '#5b82b8',
        bridge_broken: '#3b5d8f',
        crystal_pillar: '#c084fc',
        mossy_gate_closed: '#f87171',
        mossy_gate_open: '#7dd3fc',
      },
      archives: {
        ice_wall: '#244760',
        ice_floor: '#2dd4bf',
        obsidian_floor: '#1d2b3e',
        stone_floor: '#94a3b8',
        bridge_wood: '#38989b',
        bridge_broken: '#276d70',
        crystal_pillar: '#fbbf24',
        mossy_gate_closed: '#fbbf24',
        mossy_gate_open: '#fbbf24',
      },
      citadel: {
        obsidian_floor: '#241f3f',
        obsidian_wall: '#2d2452',
        star_tile: '#2a2461',
        bridge_wood: '#3b306e',
        bridge_broken: '#2a2152',
        mossy_gate_closed: '#e879f9',
        mossy_gate_open: '#38bdf8',
      },
    };
    const themeMap = ISO32_THEME_MINIMAP[theme] || null;
    const getIsoColor = (tileKey) => (themeMap && themeMap[tileKey]) || MINIMAP_COLORS[tileKey];

    // Painter's order: back-to-front isometric render
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const g = groundGrid[y][x];
        const d = decorGrid[y][x];
        const e = elevGrid[y][x];
        const cx = originX + (x + 0.5 - (y + 0.5)) * mHW;
        const cy = originY + (x + 0.5 + (y + 0.5)) * mHH - e * elevStep;

        const southElev = y + 1 < H ? elevGrid[y + 1][x] : -slabBaseH / elevStep;
        const eastElev = x + 1 < W ? elevGrid[y][x + 1] : -slabBaseH / elevStep;
        const minAdj = Math.min(southElev, eastElev);
        const wallH = Math.max(0, (e - minAdj) * elevStep);

        const baseHex = getIsoColor(g) || '#334155';
        const heightBoost = 0.92 + Math.min(0.32, e * 0.085);
        const topCol = g === 'water'
          ? '#22b8f0'
          : g === 'lava'
            ? baseHex
            : shadeHex(baseHex, heightBoost);

        let leftCol;
        let rightCol;
        let turfL = null;
        let turfR = null;
        if (isEarthy(g)) {
          leftCol = '#6d4c3d';
          rightCol = '#473026';
          if (g !== 'dirt_path') {
            turfL = shadeHex(baseHex, 0.78);
            turfR = shadeHex(baseHex, 0.56);
          }
        } else if (g === 'water') {
          leftCol = '#0369a1';
          rightCol = '#0c4a6e';
        } else {
          leftCol = shadeHex(baseHex, 0.68);
          rightCol = shadeHex(baseHex, 0.46);
        }

        drawMiniPrism(cx, cy, mHW + 0.25, mHH + 0.15, wallH, topCol, leftCol, rightCol, turfL, turfR);

        // Crisp sunlit cliff-edge highlight when elevated above north/west or south/east neighbors
        if (e > 0.2 && (southElev < e - 0.15 || eastElev < e - 0.15)) {
          octx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          octx.lineWidth = 0.55;
          octx.beginPath();
          octx.moveTo(cx - mHW, cy);
          octx.lineTo(cx, cy + mHH);
          octx.lineTo(cx + mHW, cy);
          octx.stroke();
        }

        // Shoreline foam / molten edge glow on water/lava tiles next to higher land
        if (g === 'water' || g === 'lava') {
          const isBridgeAdj = (t) => t === 'bridge_wood' || t === 'bridge_broken' || t === g;
          const nLand = y > 0 && !isBridgeAdj(groundGrid[y - 1][x]);
          const wLand = x > 0 && !isBridgeAdj(groundGrid[y][x - 1]);
          if (nLand || wLand) {
            octx.strokeStyle = g === 'water'
              ? 'rgba(186, 230, 253, 0.72)'
              : theme === 'bastion'
                ? 'rgba(94, 234, 212, 0.58)'
                : 'rgba(253, 186, 116, 0.55)';
            octx.lineWidth = 0.7;
            octx.beginPath();
            if (nLand) {
              octx.moveTo(cx, cy - mHH);
              octx.lineTo(cx + mHW, cy);
            }
            if (wLand) {
              octx.moveTo(cx, cy - mHH);
              octx.lineTo(cx - mHW, cy);
            }
            octx.stroke();
          }
        }

        // Miniature 3D extruded decor props on top of the diamond
        const dCol = d ? getIsoColor(d) : null;
        if (d && dCol) {
          if (d === 'tree' || d === 'pine_tree') {
            const ph = Math.max(2.6, mHW * 1.15);
            const pw = mHW * 0.72;
            octx.beginPath();
            octx.moveTo(cx, cy - ph);
            octx.lineTo(cx - pw, cy + 0.4);
            octx.lineTo(cx, cy + mHH * 0.7);
            octx.closePath();
            octx.fillStyle = d === 'pine_tree' ? '#22c55e' : '#34a853';
            octx.fill();
            octx.beginPath();
            octx.moveTo(cx, cy - ph);
            octx.lineTo(cx + pw, cy + 0.4);
            octx.lineTo(cx, cy + mHH * 0.7);
            octx.closePath();
            octx.fillStyle = d === 'pine_tree' ? '#14532d' : '#1b4332';
            octx.fill();
          } else if (d === 'mossy_gate_open') {
            drawMiniDiamond(cx, cy, mHW * 0.72, mHH * 0.72, dCol);
          } else if (isWallDecor(d)) {
            const wh = Math.max(2.6, elevStep * 1.25);
            drawMiniPrism(
              cx,
              cy - wh,
              mHW * 0.88,
              mHH * 0.88,
              wh,
              shadeHex(dCol, 1.18),
              shadeHex(dCol, 0.72),
              shadeHex(dCol, 0.48)
            );
          } else {
            const bh = Math.max(1.4, elevStep * 0.65);
            drawMiniPrism(
              cx,
              cy - bh,
              mHW * 0.62,
              mHH * 0.62,
              bh,
              shadeHex(dCol, 1.15),
              shadeHex(dCol, 0.75),
              shadeHex(dCol, 0.52)
            );
          }
        }
      }
    }

    octx.restore();
    this.minimapCanvas = off;
    this.minimapCacheKey = cacheKey;
    return off;
  }

  renderIso32Minimap(ctx, dynamicOverrides, completed, openedChests) {
    const cacheKey = `${this.map.id}:32bit:${[...completed].sort().join(',')}`;
    const metrics =
      this.minimapCacheKey === cacheKey && this.minimapIsoMetrics
        ? this.minimapIsoMetrics
        : (this.minimapIsoMetrics = this.getIso32MinimapMetrics(dynamicOverrides));
    const { mHW, mHH, elevStep, isoW, isoH, originX, originY } = metrics;
    const padX = 8;
    const padTop = 18;
    const padBot = 7;
    const boxW = isoW + padX * 2;
    const boxH = isoH + padTop + padBot;
    const boxX = this.canvas.width - boxW - 14;
    const boxY = 14;

    this.minimapRect = { x: boxX, y: boxY, w: boxW, h: boxH };
    this.minimapMarkers = [];

    const mx = boxX + padX;
    const my = boxY + padTop;

    const projectTile = (tx, ty, elevOverride = null) => {
      const gx = Math.min(this.map.width - 1, Math.max(0, Math.floor(tx)));
      const gy = Math.min(this.map.height - 1, Math.max(0, Math.floor(ty)));
      const g = this.getEffectiveGroundTile(gx, gy, dynamicOverrides);
      const elev = elevOverride !== null ? elevOverride : getTileElevation(this.map, gx, gy, g);
      return {
        x: mx + originX + (tx - ty) * mHW,
        y: my + originY + (tx + ty) * mHH - elev * elevStep,
      };
    };

    ctx.save();

    // 1. Sleek 32-Bit PS1 Tactical Beveled Frame (chamfered dark indigo-slate + cyan rim)
    const cut = 7;
    const traceChamfer = (x, y, w, h, c) => {
      ctx.beginPath();
      ctx.moveTo(x + c, y);
      ctx.lineTo(x + w - c, y);
      ctx.lineTo(x + w, y + c);
      ctx.lineTo(x + w, y + h - c);
      ctx.lineTo(x + w - c, y + h);
      ctx.lineTo(x + c, y + h);
      ctx.lineTo(x, y + h - c);
      ctx.lineTo(x, y + c);
      ctx.closePath();
    };

    // Soft drop shadow
    traceChamfer(boxX + 3, boxY + 4, boxW, boxH, cut);
    ctx.fillStyle = 'rgba(4, 8, 20, 0.56)';
    ctx.fill();

    // Metallic dark slate interior gradient
    traceChamfer(boxX, boxY, boxW, boxH, cut);
    const bgGrad = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
    bgGrad.addColorStop(0, 'rgba(15, 23, 46, 0.94)');
    bgGrad.addColorStop(0.5, 'rgba(11, 18, 36, 0.92)');
    bgGrad.addColorStop(1, 'rgba(7, 12, 26, 0.96)');
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Outer metallic cyan-steel bevel
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Inner bevel line
    traceChamfer(boxX + 2.5, boxY + 2.5, boxW - 5, boxH - 5, Math.max(3, cut - 2));
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Header bar separator + 32-BIT ISO tactical label + isometric North compass
    ctx.fillStyle = 'rgba(56, 189, 248, 0.12)';
    ctx.fillRect(boxX + cut, boxY + 2, boxW - cut * 2, 13);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.fillRect(boxX + 4, boxY + 15, boxW - 8, 1);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = 'bold 8.5px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(t('map.label.32bitIso'), boxX + 9, boxY + 9);

    // Compact Isometric North compass indicator (top-right of header: -Y points up-right)
    const compX = boxX + boxW - 18;
    const compY = boxY + 9;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(compX - 4, compY + 2);
    ctx.lineTo(compX + 2, compY - 2);
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 8px monospace';
    ctx.textAlign = 'left';
    ctx.fillText('N', compX + 4, compY);

    // 2. Cached 2x crisp Isometric 2.5D Terraced Terrain Diorama
    const terrain = this.ensureIso32MinimapCache(dynamicOverrides, completed, metrics);
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(terrain, mx, my, isoW, isoH);
    ctx.restore();

    // Subtle PS1 tactical glass sheen
    const sheen = ctx.createLinearGradient(mx, my, mx + isoW, my + isoH);
    sheen.addColorStop(0, 'rgba(186, 230, 253, 0.08)');
    sheen.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(1, 'rgba(8, 15, 32, 0.18)');
    ctx.fillStyle = sheen;
    ctx.fillRect(mx, my, isoW, isoH);

    // 3. Accurate 32-Bit Isometric Camera Viewfinder Brackets centered on Hero
    const heroPt = projectTile(this.hero.x, this.hero.y);
    const halfViewW = (this.canvas.width * 0.5) * (mHW / 30);
    const halfViewH = (this.canvas.height * 0.5) * (mHH / 15);
    const vx0 = Math.max(mx + 1, heroPt.x - halfViewW);
    const vy0 = Math.max(my + 1, heroPt.y - halfViewH);
    const vx1 = Math.min(mx + isoW - 1, heroPt.x + halfViewW);
    const vy1 = Math.min(my + isoH - 1, heroPt.y + halfViewH);
    const brk = Math.max(0, Math.min(6, (vx1 - vx0) * 0.4, (vy1 - vy0) * 0.4));
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.78)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    // Top-left bracket
    ctx.moveTo(vx0, vy0 + brk);
    ctx.lineTo(vx0, vy0);
    ctx.lineTo(vx0 + brk, vy0);
    // Top-right bracket
    ctx.moveTo(vx1 - brk, vy0);
    ctx.lineTo(vx1, vy0);
    ctx.lineTo(vx1, vy0 + brk);
    // Bottom-right bracket
    ctx.moveTo(vx1, vy1 - brk);
    ctx.lineTo(vx1, vy1);
    ctx.lineTo(vx1 - brk, vy1);
    // Bottom-left bracket
    ctx.moveTo(vx0 + brk, vy1);
    ctx.lineTo(vx0, vy1);
    ctx.lineTo(vx0, vy1 - brk);
    ctx.stroke();

    // 4. Active elevation-aware Auto-Path trail on the isometric diorama
    if (this.autoPath && this.autoPath.waypoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(heroPt.x, heroPt.y);
      for (let i = this.autoPath.index; i < this.autoPath.waypoints.length; i++) {
        const wp = this.autoPath.waypoints[i];
        const pt = projectTile(wp.x, wp.y);
        ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 5. Elevation-projected Entity Markers (with click-to-autopath hit registration)
    const foundEggs = new Set(this.save.foundEasterEggs || []);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    for (const ent of this.map.entities || []) {
      const pt = projectTile(ent.x + 0.5, ent.y + 0.5);
      const ex = Math.round(pt.x);
      const ey = Math.round(pt.y);

      if (ent.type === 'skill_rune') {
        this.drawMinimapSkillRune(ctx, ent, ex, ey, completed);
        continue;
      }
      if (ent.type === 'bonus_trial') {
        if (completed.has(ent.refId)) {
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
          ctx.fill();
          this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        }
        continue;
      }
      if (ent.type === 'easter_egg') {
        if (foundEggs.has(ent.id)) {
          ctx.fillStyle = '#c084fc';
          ctx.fillRect(ex - 2, ey - 2, 4, 4);
        }
        continue;
      }

      if (ent.type === 'trial') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        const isDone = completed.has(ent.refId);
        if (isDone) {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(ex, ey, 4.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#052016';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 7px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✓', ex, ey + 0.5);
        } else {
          ctx.fillStyle = `rgba(250, 204, 21, ${(0.25 + 0.35 * pulse).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(ex, ey, 7.2 + pulse * 2.1, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(ex, ey, 5.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0b1020';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.fillStyle = '#0b1020';
          ctx.font = '900 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', ex, ey + 0.5);
        }
      } else if (ent.type === 'chest' && !openedChests.has(ent.id)) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.moveTo(ex, ey - 3.2);
        ctx.lineTo(ex + 3.4, ey);
        ctx.lineTo(ex, ey + 3.2);
        ctx.lineTo(ex - 3.4, ey);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#0b1020';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      } else if (ent.type === 'vault') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.75 + 0.25 * pulse).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 4.8 + pulse * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else if (ent.type === 'portal') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
        ctx.beginPath();
        ctx.arc(ex, ey, 5 + pulse * 1.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Trailing Pip beacon + Hero isometric-heading chevron
    const pipPt = projectTile(this.pip.x, this.pip.y);
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.arc(pipPt.x, pipPt.y, 2.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    const hx = heroPt.x;
    const hy = heroPt.y;
    ctx.fillStyle = `rgba(56, 189, 248, ${(0.42 + 0.4 * pulse).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(hx, hy, 5.2 + pulse * 1.3, 0, Math.PI * 2);
    ctx.fill();

    let fx = this.hero.moveX || 0;
    let fy = this.hero.moveY || 0;
    if (Math.hypot(fx, fy) < 0.05) {
      const dirVec = { right: [1, 0], left: [-1, 0], down: [0, 1], up: [0, -1] }[this.hero.dir] || [0, 1];
      fx = dirVec[0];
      fy = dirVec[1];
    }
    const isoHeading = Math.atan2((fx + fy) * 0.5, fx - fy);
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(isoHeading);
    ctx.beginPath();
    ctx.moveTo(5.0, 0);
    ctx.lineTo(-3.4, -3.5);
    ctx.lineTo(-1.5, 0);
    ctx.lineTo(-3.4, 3.5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  ensureMinimapTerrainCache(dynamicOverrides, completed) {
    const is128 = this.eraKey === '128bit';
    const is64 = this.eraKey === '64bit';
    const isRich = this.eraKey !== '8bit';
    const styleKey = is128 ? '128bit' : is64 ? '64bit' : isRich ? '16bit' : '8bit';
    const cacheKey = `${this.map.id}:${styleKey}:${[...completed].sort().join(',')}`;
    if (this.minimapCanvas && this.minimapCacheKey === cacheKey) {
      return this.minimapCanvas;
    }
    const cell = is128 || is64 ? 3 : isRich ? 2 : 1;
    const off = document.createElement('canvas');
    off.width = this.map.width * cell;
    off.height = this.map.height * cell;
    const octx = off.getContext('2d');
    const elevLayer = this.map.layers?.elevation;
    const colLayer = this.map.layers?.collision;

    const getElev = (tx, ty, g) => {
      if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) return 0;
      if (elevLayer && elevLayer[ty] && typeof elevLayer[ty][tx] === 'number') {
        return elevLayer[ty][tx];
      }
      if (g === 'water' || g === 'lava') return 0;
      if (g === 'stone_floor') return 1.3;
      return 1;
    };

    const isTallDecor = (t) =>
      t === 'tree' ||
      t === 'pine_tree' ||
      t === 'stone_wall' ||
      t === 'ice_wall' ||
      t === 'obsidian_wall' ||
      t === 'mossy_gate_closed' ||
      t === 'column' ||
      t === 'crystal_pillar';

    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const groundTile = this.getEffectiveGroundTile(x, y, dynamicOverrides);
        const decorTile = this.getEffectiveDecorTile(x, y, dynamicOverrides);

        if (!isRich) {
          const key = decorTile && MINIMAP_COLORS[decorTile] ? decorTile : groundTile;
          octx.fillStyle = MINIMAP_COLORS[key] || '#1e293b';
          octx.fillRect(x, y, 1, 1);
          continue;
        }

        if (is128) {
          // 128-Bit Wind Waker Cel-Shaded Sea-Chart minimap (3x3 px per tile)
          const px = x * 3;
          const py = y * 3;
          const mapIdLower = (this.map.id || '').toLowerCase();
          const seaColor128 = mapIdLower.includes('cloud')
            ? '#7cc4fa'
            : mapIdLower.includes('citadel')
              ? '#1e1b4b'
              : '#1598cc';
          const CEL_MAP_COLORS = {
            water: seaColor128,
            lava: '#ea580c',
            grass: '#66cc44',
            grass_flower: '#7ed957',
            flower_bed: '#a3e635',
            dirt_path: '#e8c17a',
            sand: '#f6d688',
            bridge_wood: '#c98842',
            bridge_broken: '#9a6332',
            stone_floor: '#cbd5e1',
            brass_floor: '#eab308',
            ice_floor: '#7dd3fc',
            cloud_floor: '#f0f9ff',
            obsidian_floor: '#4c3582',
            star_tile: '#4338ca',
          };
          const isWater = groundTile === 'water';
          octx.fillStyle = CEL_MAP_COLORS[groundTile] || MINIMAP_COLORS[groundTile] || '#1598cc';
          octx.fillRect(px, py, 3, 3);

          const gN = this.getEffectiveGroundTile(x, y - 1, dynamicOverrides);
          const gS = this.getEffectiveGroundTile(x, y + 1, dynamicOverrides);
          const gW = this.getEffectiveGroundTile(x - 1, y, dynamicOverrides);
          const gE = this.getEffectiveGroundTile(x + 1, y, dynamicOverrides);

          if (isWater) {
            // Subtle sea-chart nautical gridlines every 8 tiles
            if (x % 8 === 0 || y % 8 === 0) {
              octx.fillStyle = 'rgba(186, 230, 253, 0.16)';
              octx.fillRect(px, py, 3, 3);
            }
            // Crisp white Wind Waker shoreline foam ring hugging every island!
            if (gN !== 'water' || gS !== 'water' || gW !== 'water' || gE !== 'water') {
              octx.fillStyle = 'rgba(236, 254, 255, 0.85)';
              if (gN !== 'water') octx.fillRect(px, py, 3, 1);
              if (gS !== 'water') octx.fillRect(px, py + 2, 3, 1);
              if (gW !== 'water') octx.fillRect(px, py, 1, 3);
              if (gE !== 'water') octx.fillRect(px + 2, py, 1, 3);
            }
          } else {
            // Crisp cel-ink coastline contour on island rims
            if (gN === 'water' || gS === 'water' || gW === 'water' || gE === 'water') {
              octx.fillStyle = 'rgba(22, 42, 66, 0.45)';
              if (gS === 'water') octx.fillRect(px, py + 2, 3, 1);
              if (gE === 'water') octx.fillRect(px + 2, py, 1, 3);
            }
            // Stylized cel-shaded trees, statues & shrines
            if (decorTile === 'tree' || decorTile === 'pine_tree') {
              octx.fillStyle = decorTile === 'pine_tree' ? '#15803d' : '#22a046';
              octx.fillRect(px, py, 3, 3);
              octx.fillStyle = '#86efac';
              octx.fillRect(px, py, 1, 1);
            } else if (decorTile === 'vault_shrine' || decorTile === 'statue' || decorTile === 'crystal_pillar') {
              octx.fillStyle = decorTile === 'crystal_pillar' ? '#38bdf8' : '#fef08a';
              octx.fillRect(px, py, 3, 3);
            } else if (decorTile === 'stone_wall' || decorTile === 'obsidian_wall' || decorTile === 'ice_wall') {
              octx.fillStyle = decorTile === 'ice_wall' ? '#bae6fd' : decorTile === 'obsidian_wall' ? '#312e81' : '#64748b';
              octx.fillRect(px, py, 3, 3);
            }
          }
          continue;
        }

        if (is64) {
          // 64-Bit N64 3D elevation-relief minimap (3x3 px per tile)
          const px = x * 3;
          const py = y * 3;
          const elev = getElev(x, y, groundTile);
          const blocked = colLayer && colLayer[y] && colLayer[y][x] === 1;
          const isVoid = groundTile === 'star_tile' && elev === 0 && blocked && !decorTile;

          octx.fillStyle = isVoid ? '#090b1d' : (MINIMAP_COLORS[groundTile] || '#1e293b');
          octx.fillRect(px, py, 3, 3);

          // Elevation brightness tint so terraced hills & floating islands read clearly in 3D
          if (!isVoid && groundTile !== 'water' && groundTile !== 'lava') {
            if (elev >= 2) {
              const lift = Math.min(0.28, (elev - 1) * 0.09);
              octx.fillStyle = `rgba(255, 255, 255, ${lift.toFixed(2)})`;
              octx.fillRect(px, py, 3, 3);
            }
          }

          // Top-left cliff highlight & bottom-right cliff shadow + Observatory cyan rim
          const eN = getElev(x, y - 1, this.getEffectiveGroundTile(x, y - 1, dynamicOverrides));
          const eS = getElev(x, y + 1, this.getEffectiveGroundTile(x, y + 1, dynamicOverrides));
          const eW = getElev(x - 1, y, this.getEffectiveGroundTile(x - 1, y, dynamicOverrides));
          const eE = getElev(x + 1, y, this.getEffectiveGroundTile(x + 1, y, dynamicOverrides));
          if (!isVoid && elev > 0) {
            const isVoidN = y > 0 && this.getEffectiveGroundTile(x, y - 1, dynamicOverrides) === 'star_tile' && eN === 0 && colLayer?.[y - 1]?.[x] === 1;
            const isVoidS = y + 1 < this.map.height && this.getEffectiveGroundTile(x, y + 1, dynamicOverrides) === 'star_tile' && eS === 0 && colLayer?.[y + 1]?.[x] === 1;
            const isVoidW = x > 0 && this.getEffectiveGroundTile(x - 1, y, dynamicOverrides) === 'star_tile' && eW === 0 && colLayer?.[y]?.[x - 1] === 1;
            const isVoidE = x + 1 < this.map.width && this.getEffectiveGroundTile(x + 1, y, dynamicOverrides) === 'star_tile' && eE === 0 && colLayer?.[y]?.[x + 1] === 1;

            if (isVoidN || isVoidS || isVoidW || isVoidE) {
              // Glowing crystal parapet outline on floating Observatory platforms
              octx.fillStyle = 'rgba(186, 230, 253, 0.85)';
              if (isVoidN) octx.fillRect(px, py, 3, 1);
              if (isVoidS) octx.fillRect(px, py + 2, 3, 1);
              if (isVoidW) octx.fillRect(px, py, 1, 3);
              if (isVoidE) octx.fillRect(px + 2, py, 1, 3);
            } else {
              if (elev > eN) {
                octx.fillStyle = 'rgba(255, 255, 255, 0.28)';
                octx.fillRect(px, py, 3, 1);
              }
              if (elev > eW) {
                octx.fillStyle = 'rgba(255, 255, 255, 0.22)';
                octx.fillRect(px, py, 1, 3);
              }
              if (elev > eS) {
                octx.fillStyle = 'rgba(8, 12, 24, 0.52)';
                octx.fillRect(px, py + 2, 3, 1);
              }
              if (elev > eE) {
                octx.fillStyle = 'rgba(8, 12, 24, 0.44)';
                octx.fillRect(px + 2, py, 1, 3);
              }
            }
          }

          // Water shoreline highlight & bridge plank contrast
          if (groundTile === 'water') {
            octx.fillStyle = 'rgba(125, 211, 252, 0.45)';
            if (this.getEffectiveGroundTile(x, y - 1, dynamicOverrides) !== 'water') octx.fillRect(px, py, 3, 1);
            if (this.getEffectiveGroundTile(x, y + 1, dynamicOverrides) !== 'water') octx.fillRect(px, py + 2, 3, 1);
          } else if (groundTile === 'bridge_wood' || groundTile === 'bridge_broken') {
            octx.fillStyle = groundTile === 'bridge_wood' ? '#fde68a' : '#a16207';
            octx.fillRect(px, py + 1, 3, 1);
          }

          // 3D Decor elevation & soft cast shadow
          if (decorTile && MINIMAP_COLORS[decorTile]) {
            if (isTallDecor(decorTile)) {
              octx.fillStyle = 'rgba(6, 10, 22, 0.52)';
              if (x + 1 < this.map.width) octx.fillRect(px + 3, py + 1, 1, 3);
              if (y + 1 < this.map.height) octx.fillRect(px + 1, py + 3, 3, 1);
            }
            octx.fillStyle = MINIMAP_COLORS[decorTile];
            octx.fillRect(px, py, 3, 3);
            if (isTallDecor(decorTile)) {
              octx.fillStyle = 'rgba(255, 255, 255, 0.30)';
              octx.fillRect(px, py, 2, 1);
              octx.fillStyle = 'rgba(6, 10, 22, 0.36)';
              octx.fillRect(px + 2, py + 2, 1, 1);
            }
          }
          continue;
        }

        const px = x * 2;
        const py = y * 2;
        let baseColor = MINIMAP_COLORS[groundTile] || '#1e293b';
        if (this.eraKey === '16bit' && groundTile === 'lava') {
          baseColor = '#991b1b';
        } else if (this.eraKey === '16bit' && groundTile === 'star_tile') {
          baseColor = '#0f122b';
        }
        octx.fillStyle = baseColor;
        octx.fillRect(px, py, 2, 2);

        if (this.eraKey === '16bit' && groundTile === 'lava' && ((x + y) % 5 === 0)) {
          octx.fillStyle = '#f97316';
          octx.fillRect(px, py, 1, 1);
        } else if (this.eraKey === '16bit' && groundTile === 'star_tile' && (((x * 11 + y * 17) & 15) === 0)) {
          octx.fillStyle = '#818cf8';
          octx.fillRect(px, py, 1, 1);
        }

        // Subtle 16-bit SNES terrain relief & shoreline shallows
        if (groundTile === 'grass' || groundTile === 'grass_flower' || groundTile === 'flower_bed') {
          if (((x * 7 + y * 13) & 3) === 0) {
            octx.fillStyle = 'rgba(134, 239, 172, 0.24)';
            octx.fillRect(px, py, 1, 1);
          }
          if (groundTile !== 'grass') {
            octx.fillStyle = '#fde047';
            octx.fillRect(px + 1, py, 1, 1);
          }
        } else if (groundTile === 'water') {
          const n = this.getEffectiveGroundTile(x, y - 1, dynamicOverrides);
          const s = this.getEffectiveGroundTile(x, y + 1, dynamicOverrides);
          const w = this.getEffectiveGroundTile(x - 1, y, dynamicOverrides);
          const e = this.getEffectiveGroundTile(x + 1, y, dynamicOverrides);
          octx.fillStyle = '#7dd3fc';
          if (n !== 'water' && n !== 'bridge_wood' && n !== 'bridge_broken') octx.fillRect(px, py, 2, 1);
          if (s !== 'water' && s !== 'bridge_wood' && s !== 'bridge_broken') octx.fillRect(px, py + 1, 2, 1);
          if (w !== 'water' && w !== 'bridge_wood' && w !== 'bridge_broken') octx.fillRect(px, py, 1, 2);
          if (e !== 'water' && e !== 'bridge_wood' && e !== 'bridge_broken') octx.fillRect(px + 1, py, 1, 2);
        } else if (groundTile === 'dirt_path' || groundTile === 'sand') {
          octx.fillStyle = 'rgba(255, 248, 220, 0.22)';
          octx.fillRect(px, py, 1, 1);
          const s = this.getEffectiveGroundTile(x, y + 1, dynamicOverrides);
          const e = this.getEffectiveGroundTile(x + 1, y, dynamicOverrides);
          octx.fillStyle = 'rgba(92, 56, 24, 0.28)';
          if (s === 'grass' || s === 'grass_flower') octx.fillRect(px, py + 1, 2, 1);
          if (e === 'grass' || e === 'grass_flower') octx.fillRect(px + 1, py, 1, 2);
        } else if (groundTile === 'bridge_wood') {
          octx.fillStyle = '#fde68a';
          octx.fillRect(px, py, 2, 1);
        } else if (groundTile === 'stone_floor' || groundTile === 'brass_floor') {
          octx.fillStyle = 'rgba(255, 255, 255, 0.16)';
          octx.fillRect(px, py, 1, 1);
        }

        // Decor elevation + sunlit top-left highlight & bottom-right drop shadow
        if (decorTile && MINIMAP_COLORS[decorTile]) {
          if (isTallDecor(decorTile)) {
            octx.fillStyle = 'rgba(10, 16, 28, 0.45)';
            if (x + 1 < this.map.width) octx.fillRect(px + 2, py + 1, 1, 2);
            if (y + 1 < this.map.height) octx.fillRect(px + 1, py + 2, 2, 1);
          }
          octx.fillStyle = MINIMAP_COLORS[decorTile];
          octx.fillRect(px, py, 2, 2);
          if (isTallDecor(decorTile)) {
            octx.fillStyle = 'rgba(255, 255, 255, 0.24)';
            octx.fillRect(px, py, 1, 1);
            octx.fillStyle = 'rgba(10, 16, 28, 0.32)';
            octx.fillRect(px + 1, py + 1, 1, 1);
          }
        }
      }
    }

    this.minimapCanvas = off;
    this.minimapCacheKey = cacheKey;
    return off;
  }

  renderMinimap(ctx, dynamicOverrides, completed, openedChests, camX, camY) {
    if (this.canvas.width < 420 || this.canvas.height < 280) {
      this.minimapRect = null;
      this.minimapMarkers = [];
      return;
    }

    if (this.eraKey === '32bit') {
      this.renderIso32Minimap(ctx, dynamicOverrides, completed, openedChests);
      return;
    }

    const is128 = this.eraKey === '128bit';
    const is64 = this.eraKey === '64bit';
    const isRich = this.eraKey !== '8bit';
    const scale = this.map.width >= 48 ? 3 : 4;
    const mapW = this.map.width * scale;
    const mapH = this.map.height * scale;
    const pad = is128 || is64 ? 8 : isRich ? 7 : 7;
    const headerH = isRich ? 0 : MINIMAP_HEADER_H_8BIT;
    const boxW = mapW + pad * 2;
    const boxH = mapH + pad * 2 + headerH;
    const boxX = this.canvas.width - boxW - 14;
    const boxY = 14;

    this.minimapRect = { x: boxX, y: boxY, w: boxW, h: boxH };
    this.minimapMarkers = [];

    ctx.save();
    if (is128) {
      // 128-Bit Wind Waker Cel-Shaded Sea-Chart Frame + Golden Compass Rose
      const rr = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Crisp cel-ink drop shadow
      rr(boxX + 3, boxY + 4, boxW, boxH, 12);
      ctx.fillStyle = 'rgba(12, 24, 48, 0.52)';
      ctx.fill();

      // Deep ocean-cyan translucent chart housing
      rr(boxX, boxY, boxW, boxH, 12);
      const chartBg = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
      chartBg.addColorStop(0, 'rgba(14, 74, 118, 0.90)');
      chartBg.addColorStop(1, 'rgba(10, 42, 74, 0.94)');
      ctx.fillStyle = chartBg;
      ctx.fill();

      // Warm parchment-gold & cel-ink double border
      ctx.strokeStyle = '#1e1b4b';
      ctx.lineWidth = 4.0;
      ctx.stroke();
      const goldTrim = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
      goldTrim.addColorStop(0, '#fef08a');
      goldTrim.addColorStop(0.5, '#38bdf8');
      goldTrim.addColorStop(1, '#facc15');
      ctx.strokeStyle = goldTrim;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Inner sea-chart bezel
      rr(boxX + pad - 1.5, boxY + pad - 1.5, mapW + 3, mapH + 3, 6);
      ctx.strokeStyle = 'rgba(224, 242, 254, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Golden Wind Waker Compass Rose at top-center
      const ncx = boxX + boxW * 0.5;
      const ncy = boxY + 1;
      ctx.fillStyle = '#0c4a6e';
      ctx.beginPath();
      ctx.arc(ncx, ncy, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', ncx, ncy + 0.5);
    } else if (is64) {
      // Iconic N64 translucent cobalt-and-gold HUD radar frame (Ocarina of Time / SM64 style)
      const rr = (x, y, w, h, r) => {
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
      };

      // Soft ambient drop shadow
      rr(boxX + 3, boxY + 5, boxW, boxH, 10);
      ctx.fillStyle = 'rgba(4, 8, 20, 0.55)';
      ctx.fill();

      // Translucent deep cobalt N64 glass backing
      rr(boxX, boxY, boxW, boxH, 10);
      const frameBg = ctx.createLinearGradient(boxX, boxY, boxX, boxY + boxH);
      frameBg.addColorStop(0, 'rgba(15, 29, 64, 0.86)');
      frameBg.addColorStop(1, 'rgba(9, 16, 36, 0.90)');
      ctx.fillStyle = frameBg;
      ctx.fill();

      // Metallic sky-blue & gold N64 bevel rim
      const rimGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
      rimGrad.addColorStop(0, '#7dd3fc');
      rimGrad.addColorStop(0.5, '#facc15');
      rimGrad.addColorStop(1, '#38bdf8');
      ctx.strokeStyle = rimGrad;
      ctx.lineWidth = 2.2;
      ctx.stroke();

      // Inner recessed map bezel
      rr(boxX + pad - 1.5, boxY + pad - 1.5, mapW + 3, mapH + 3, 5);
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // North compass badge perched at top-center of N64 radar
      const ncx = boxX + boxW * 0.5;
      const ncy = boxY + 1;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(ncx, ncy, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 8px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', ncx, ncy + 0.5);
    } else if (isRich) {
      // Ornate 16-Bit SNES beveled gold-trimmed RPG map frame
      ctx.fillStyle = 'rgba(6, 10, 20, 0.48)';
      ctx.fillRect(boxX + 3, boxY + 4, boxW, boxH);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fillRect(boxX, boxY, boxW, boxH);

      // Outer bronze/gold bevel border
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 3;
      ctx.strokeRect(boxX + 0.5, boxY + 0.5, boxW - 1, boxH - 1);

      // Top-left sunlit gold rim & bottom-right warm umber shade
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(boxX - 1, boxY - 1, boxW + 2, 1.5);
      ctx.fillRect(boxX - 1, boxY - 1, 1.5, boxH + 2);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(boxX - 1, boxY + boxH - 0.5, boxW + 2, 1.5);
      ctx.fillRect(boxX + boxW - 0.5, boxY - 1, 1.5, boxH + 2);

      // Inner recessed trim around map viewport
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(boxX + pad - 1.5, boxY + pad - 1.5, mapW + 3, mapH + 3);

      // Gleaming gold corner rivets
      const rivets = [
        [boxX + 2.5, boxY + 2.5],
        [boxX + boxW - 2.5, boxY + 2.5],
        [boxX + 2.5, boxY + boxH - 2.5],
        [boxX + boxW - 2.5, boxY + boxH - 2.5],
      ];
      for (const [rx, ry] of rivets) {
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(rx - 1.5, ry - 1.5, 3, 3);
        ctx.fillStyle = '#78350f';
        ctx.fillRect(rx, ry, 1.5, 1.5);
      }
    } else {
      render8BitMinimapFrame(ctx, boxX, boxY, boxW, boxH, pad, mapW, mapH, headerH);
    }

    const mx = boxX + pad;
    const my = boxY + pad + headerH;

    // Terrain bitmap (smooth bilinear filtering in 64/128-bit, crisp pixel art in 8/16/32-bit)
    const terrain = this.ensureMinimapTerrainCache(dynamicOverrides, completed);
    ctx.imageSmoothingEnabled = is64 || is128;
    if (is64 || is128) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(mx, my, mapW, mapH, 4) : ctx.rect(mx, my, mapW, mapH);
      ctx.clip();
      ctx.drawImage(terrain, mx, my, mapW, mapH);
      // Subtle N64 glass dome sheen
      const sheen = ctx.createLinearGradient(mx, my, mx + mapW, my + mapH);
      sheen.addColorStop(0, 'rgba(186, 230, 253, 0.14)');
      sheen.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
      sheen.addColorStop(1, 'rgba(4, 10, 28, 0.22)');
      ctx.fillStyle = sheen;
      ctx.fillRect(mx, my, mapW, mapH);
      ctx.restore();
    } else {
      ctx.drawImage(terrain, mx, my, mapW, mapH);
      if (isRich) {
        // Subtle warm sunlit sheen across SNES map
        const sheen = ctx.createLinearGradient(mx, my, mx + mapW, my + mapH);
        sheen.addColorStop(0, 'rgba(254, 243, 199, 0.08)');
        sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
        sheen.addColorStop(1, 'rgba(15, 23, 42, 0.16)');
        ctx.fillStyle = sheen;
        ctx.fillRect(mx, my, mapW, mapH);
      }
    }

    // 3D Perspective Camera View Cone (64/128-Bit) OR 2D Viewport Rectangle (8/16/32-Bit)
    if (is64 || is128) {
      const hmx = mx + this.hero.x * scale;
      const hmy = my + this.hero.y * scale;
      const coneDepth = 15 * scale;
      const coneHalfW = 10.5 * scale;
      ctx.save();
      ctx.beginPath();
      ctx.rect(mx, my, mapW, mapH);
      ctx.clip();
      const coneGrad = ctx.createLinearGradient(hmx, hmy, hmx, hmy - coneDepth);
      coneGrad.addColorStop(0, 'rgba(125, 211, 252, 0.34)');
      coneGrad.addColorStop(0.65, 'rgba(250, 204, 21, 0.14)');
      coneGrad.addColorStop(1, 'rgba(250, 204, 21, 0.0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(hmx, hmy + 2 * scale);
      ctx.lineTo(hmx - coneHalfW, hmy - coneDepth);
      ctx.lineTo(hmx + coneHalfW, hmy - coneDepth);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.restore();
    } else {
      const viewX = Math.max(0, (camX / TILE_PX) * scale);
      const viewY = Math.max(0, (camY / TILE_PX) * scale);
      const viewW = Math.min(mapW - viewX, (this.canvas.width / TILE_PX) * scale);
      const viewH = Math.min(mapH - viewY, (this.canvas.height / TILE_PX) * scale);
      ctx.strokeStyle = isRich ? 'rgba(254, 240, 138, 0.68)' : 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(mx + viewX), Math.round(my + viewY), Math.round(viewW), Math.round(viewH));
    }

    // Active auto-path trail on minimap
    if (this.autoPath && this.autoPath.waypoints.length > 0) {
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(mx + this.hero.x * scale, my + this.hero.y * scale);
      for (let i = this.autoPath.index; i < this.autoPath.waypoints.length; i++) {
        const wp = this.autoPath.waypoints[i];
        ctx.lineTo(mx + wp.x * scale, my + wp.y * scale);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Entity markers
    const foundEggs = new Set(this.save.foundEasterEggs || []);
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    for (const ent of this.map.entities || []) {
      const ex = Math.round(mx + (ent.x + 0.5) * scale);
      const ey = Math.round(my + (ent.y + 0.5) * scale);

      if (ent.type === 'skill_rune') {
        this.drawMinimapSkillRune(ctx, ent, ex, ey, completed);
        continue;
      }
      if (ent.type === 'bonus_trial') {
        // Hidden from minimap until discovered/solved!
        if (completed.has(ent.refId)) {
          ctx.fillStyle = '#c084fc';
          ctx.beginPath();
          ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
          ctx.fill();
          this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        }
        continue;
      }
      if (ent.type === 'easter_egg') {
        // Hidden from minimap until discovered!
        if (foundEggs.has(ent.id)) {
          ctx.fillStyle = '#c084fc';
          ctx.fillRect(ex - 2, ey - 2, 4, 4);
        }
        continue;
      }

      if (ent.type === 'trial') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        const isDone = completed.has(ent.refId);
        if (isDone) {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#052016';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 7px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✓', ex, ey + 0.5);
        } else {
          // Pulsing outer halo + unmistakable gold '!' badge
          ctx.fillStyle = `rgba(250, 204, 21, ${(0.25 + 0.35 * pulse).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(ex, ey, 7.5 + pulse * 2.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.arc(ex, ey, 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0b1020';
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = '#0b1020';
          ctx.font = '900 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', ex, ey + 0.5);
        }
      } else if (ent.type === 'chest' && !openedChests.has(ent.id)) {
        ctx.fillStyle = '#f59e0b';
        ctx.fillRect(ex - 2.5, ey - 2.5, 5, 5);
        ctx.strokeStyle = '#0b1020';
        ctx.lineWidth = 1;
        ctx.strokeRect(ex - 2.5, ey - 2.5, 5, 5);
      } else if (ent.type === 'vault') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        ctx.fillStyle = `rgba(239, 68, 68, ${(0.75 + 0.25 * pulse).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(ex, ey, 5 + pulse * 1.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef2f2';
        ctx.lineWidth = 1.3;
        ctx.stroke();
      } else if (ent.type === 'portal') {
        this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(ex, ey, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hero marker (directional SNES chevron in 16-bit+, pulsing dot in 8-bit)
    const hx = Math.round(mx + this.hero.x * scale);
    const hy = Math.round(my + this.hero.y * scale);
    ctx.fillStyle = `rgba(56, 189, 248, ${(0.45 + 0.45 * pulse).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(hx, hy, 5 + pulse * 1.2, 0, Math.PI * 2);
    ctx.fill();
    if (isRich) {
      const dirAngle = (is64 || is128) && typeof this.hero.facingAngle === 'number'
        ? Math.PI / 2 - this.hero.facingAngle
        : ({ right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 }[this.hero.dir] ?? Math.PI / 2);
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(dirAngle);
      ctx.beginPath();
      ctx.moveTo(is64 ? 5.6 : 4.6, 0);
      ctx.lineTo(is64 ? -3.8 : -3.2, is64 ? -4.0 : -3.4);
      ctx.lineTo(is64 ? -1.6 : -1.4, 0);
      ctx.lineTo(is64 ? -3.8 : -3.2, is64 ? 4.0 : 3.4);
      ctx.closePath();
      ctx.fillStyle = is64 ? '#fef08a' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = '#0b1020';
      ctx.fillRect(hx - 3, hy - 3, 6, 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hx - 2, hy - 2, 4, 4);
    }

    ctx.restore();
  }

  /** Teal Skill Rune stone: locked (grey lock), open (teal star), or solved (teal check). */
  drawSkillRuneMarker(ctx, ent, completed, sx, sy, bob) {
    if (!this.map.layers.decor[ent.y]?.[ent.x]) {
      this.sprites.drawTile(ctx, ent.spriteKey || 'statue', this.eraKey, sx, sy, TILE_PX, TILE_PX);
    }
    const cx = sx + TILE_PX / 2;
    const isDone = completed.has(ent.refId);
    const isOpen = isSkillRuneUnlocked(ent, completed);
    const cy = sy + 4 + (isDone ? 0 : bob);
    ctx.beginPath();
    ctx.arc(cx, cy, isOpen && !isDone ? 10 : 9, 0, Math.PI * 2);
    ctx.fillStyle = isDone ? '#0f766e' : isOpen ? '#14b8a6' : 'rgba(100, 116, 139, 0.55)';
    ctx.fill();
    ctx.strokeStyle = isOpen || isDone ? '#99f6e4' : 'rgba(148, 163, 184, 0.75)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = `bold ${isOpen || isDone ? 13 : 10}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isDone ? '✓' : isOpen ? '✦' : '🔒', cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
  }

  /** Minimap dot for a Skill Rune: hidden while locked, teal while open, dim teal once solved. */
  drawMinimapSkillRune(ctx, ent, ex, ey, completed) {
    if (!isSkillRuneUnlocked(ent, completed)) return;
    const isDone = completed.has(ent.refId);
    ctx.fillStyle = isDone ? '#0f766e' : '#2dd4bf';
    ctx.beginPath();
    ctx.arc(ex, ey, isDone ? 2.6 : 3.4, 0, Math.PI * 2);
    ctx.fill();
    this.minimapMarkers.push({ x: ex, y: ey, entity: ent });
  }

  drawEntity(ctx, ent, completed, openedChests, rescued, camX, camY) {
    const sx = ent.x * TILE_PX - camX;
    const sy = ent.y * TILE_PX - camY;
    const bob = Math.round(Math.sin(this.time * 3.2 + ent.x) * 2);
    const isNear = this.nearestEntity && this.nearestEntity.id === ent.id;

    if (ent.type === 'chest') {
      const isOpen = openedChests.has(ent.id);
      this.sprites.drawTile(ctx, isOpen ? 'chest_open' : 'chest_closed', this.eraKey, sx, sy, TILE_PX, TILE_PX);
      if (!isOpen) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5 + ent.x);
        ctx.fillStyle = `rgba(246, 201, 69, ${(0.35 + pulse * 0.5).toFixed(2)})`;
        ctx.fillRect(sx + TILE_PX / 2 - 3, sy - 6 + bob, 6, 6);
      }
    } else if (ent.type === 'npc') {
      if (this.eraKey === '16bit') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
        ctx.beginPath();
        ctx.ellipse(sx + TILE_PX * 0.5, sy + TILE_PX * 0.86, TILE_PX * 0.32, TILE_PX * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (this.eraKey === '8bit') {
        draw8BitPixelShadow(ctx, sx + TILE_PX * 0.5, sy + TILE_PX * 0.86, 26);
      }
      this.sprites.drawNpc(ctx, ent.spriteKey, this.eraKey, sx, sy - 4 + bob, TILE_PX, TILE_PX);
    } else if (ent.type === 'vault') {
      const isRescued = rescued.has(ent.refId);
      if (this.eraKey === '16bit') {
        // Layered glowing SNES arcane rune ring + grander 1.32x Dragon scale
        const cx = sx + TILE_PX * 0.5;
        const cy = sy + TILE_PX * 0.62;
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 4);
        const rgb = isRescued ? '52, 211, 153' : '250, 204, 21';

        ctx.save();
        ctx.fillStyle = `rgba(${rgb}, ${(0.18 + pulse * 0.14).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(cx, cy, TILE_PX * 0.64, TILE_PX * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(${rgb}, ${(0.62 + pulse * 0.3).toFixed(2)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(cx, cy, TILE_PX * 0.54, TILE_PX * 0.28, 0, 0, Math.PI * 2);
        ctx.stroke();

        // Orbiting arcane diamond accents around the rune ring
        for (let i = 0; i < 4; i++) {
          const ang = this.time * 1.6 + (i * Math.PI) / 2;
          const rx = cx + Math.cos(ang) * (TILE_PX * 0.54);
          const ry = cy + Math.sin(ang) * (TILE_PX * 0.28);
          ctx.fillStyle = isRescued ? '#a7f3d0' : '#fef08a';
          ctx.fillRect(Math.round(rx) - 2, Math.round(ry) - 2, 4, 4);
        }

        ctx.fillStyle = 'rgba(15, 23, 42, 0.38)';
        ctx.beginPath();
        ctx.ellipse(cx, sy + TILE_PX * 0.84, TILE_PX * 0.42, TILE_PX * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        const dragonSize = TILE_PX * 1.32;
        const dx = sx - (dragonSize - TILE_PX) * 0.5;
        const dy = sy - (dragonSize - TILE_PX) - 4 + bob;
        this.sprites.drawNpc(ctx, ent.spriteKey, this.eraKey, dx, dy, dragonSize, dragonSize);
      } else {
        // Glowing magic circle under dragon
        ctx.fillStyle = isRescued ? 'rgba(52, 211, 153, 0.25)' : 'rgba(246, 201, 69, 0.28)';
        ctx.beginPath();
        ctx.arc(sx + TILE_PX / 2, sy + TILE_PX / 2, TILE_PX * 0.55, 0, Math.PI * 2);
        ctx.fill();
        if (this.eraKey === '8bit') {
          draw8BitPixelShadow(ctx, sx + TILE_PX * 0.5, sy + TILE_PX * 0.84, 30);
        }
        this.sprites.drawNpc(ctx, ent.spriteKey, this.eraKey, sx, sy - 6 + bob, TILE_PX, TILE_PX);
      }
    } else if (ent.type === 'portal') {
      const unlocked = !ent.requiredTrialId || completed.has(ent.requiredTrialId);
      if (this.eraKey === '16bit') {
        // Carved stone/astral ground plinth anchoring the portal
        const cx = sx + TILE_PX * 0.5;
        const cy = sy + TILE_PX * 0.56;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.46)';
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, TILE_PX * 0.52, TILE_PX * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = unlocked ? 'rgba(125, 211, 252, 0.55)' : 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(cx, cy, TILE_PX * 0.48, TILE_PX * 0.35, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.sprites.drawTile(ctx, 'portal', this.eraKey, sx, sy, TILE_PX, TILE_PX);
      if (unlocked) {
        if (this.eraKey === '8bit') {
          draw8BitPortalGlow(ctx, sx, sy, this.time);
        } else if (this.eraKey === '16bit') {
          ctx.strokeStyle = `rgba(140, 232, 255, ${(0.5 + 0.4 * Math.sin(this.time * 5)).toFixed(2)})`;
          ctx.lineWidth = 2.5;
          const cx = sx + TILE_PX * 0.5;
          const cy = sy + TILE_PX * 0.52;
          ctx.beginPath();
          ctx.ellipse(cx, cy, TILE_PX * 0.44, TILE_PX * 0.34, 0, 0, Math.PI * 2);
          ctx.stroke();
          // Orbiting cyan & violet sparks
          for (let i = 0; i < 3; i++) {
            const ang = this.time * 2.8 + (i * Math.PI * 2) / 3;
            const px = Math.round(cx + Math.cos(ang) * TILE_PX * 0.44);
            const py = Math.round(cy + Math.sin(ang) * TILE_PX * 0.32);
            ctx.fillStyle = i % 2 === 0 ? '#bae6fd' : '#e879f9';
            ctx.fillRect(px - 1, py - 1, 3, 3);
          }
        } else {
          ctx.strokeStyle = `rgba(140, 232, 255, ${(0.5 + 0.4 * Math.sin(this.time * 5)).toFixed(2)})`;
          ctx.lineWidth = 2.5;
          ctx.strokeRect(sx + 4, sy + 4, TILE_PX - 8, TILE_PX - 8);
        }
      }
    } else if (ent.type === 'workshop') {
      // Anvil is usually already in decor, draw only if decor empty
      if (!this.map.layers.decor[ent.y]?.[ent.x]) {
        this.sprites.drawTile(ctx, ent.spriteKey || 'anvil', this.eraKey, sx, sy, TILE_PX, TILE_PX);
      }
    } else if (ent.type === 'trial') {
      const isDone = completed.has(ent.refId);
      const hasDecor = Boolean(this.map.layers.decor[ent.y]?.[ent.x]);
      // Only draw spriteKey if it's not a dynamicTile trigger (whose actual gate/bridge is on adjacent tiles)
      const drewSprite = !ent.dynamicTiles && !hasDecor && Boolean(ent.spriteKey);
      if (drewSprite) {
        this.sprites.drawTile(ctx, ent.spriteKey, this.eraKey, sx, sy, TILE_PX, TILE_PX);
      }

      if (this.eraKey === '8bit') {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5 + ent.x);
        draw8BitTrialMarker(ctx, sx, sy, isDone, hasDecor || drewSprite, pulse, bob);
        if (isNear) {
          draw8BitInteractBrackets(ctx, sx, sy, this.time);
        }
        return;
      }

      const cx = sx + TILE_PX / 2;
      if (isDone) {
        // Unmistakable steady green completed checkmark badge
        const cy = sy + 6;
        ctx.fillStyle = '#059669';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#a7f3d0';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', cx, cy + 1);
        ctx.textBaseline = 'alphabetic';
      } else {
        // Pulsing active Trial beacon
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 5 + ent.x);
        ctx.fillStyle = `rgba(56, 189, 248, ${(0.18 + pulse * 0.22).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx, sy + TILE_PX / 2, TILE_PX * 0.4, 0, Math.PI * 2);
        ctx.fill();

        const cy = sy + 4 + bob;
        ctx.fillStyle = '#f6c945';
        ctx.beginPath();
        ctx.arc(cx, cy, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#1f1300';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('!', cx, cy + 1);
        ctx.textBaseline = 'alphabetic';
      }
    } else if (ent.type === 'skill_rune') {
      this.drawSkillRuneMarker(ctx, ent, completed, sx, sy, bob);
    } else if (ent.type === 'bonus_trial' || ent.type === 'easter_egg') {
      const foundEggs = new Set(this.save.foundEasterEggs || []);
      const isFound = ent.type === 'bonus_trial' ? completed.has(ent.refId) : foundEggs.has(ent.id);
      const cx = sx + TILE_PX / 2;
      const cy = sy + TILE_PX / 2;
      const shimmer = 0.45 + 0.5 * Math.sin(this.time * 4.5 + ent.x * 1.3 + ent.y);

      if (this.eraKey === '8bit') {
        const isLocked = ent.type === 'bonus_trial' && this.isBonusTrialLocked(ent, completed);
        draw8BitSecretMarker(ctx, sx, sy, isFound, isLocked, shimmer, bob);
      } else if (isFound) {
        ctx.fillStyle = 'rgba(192, 132, 252, 0.25)';
        ctx.beginPath();
        ctx.arc(cx, cy, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#d8b4fe';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✓', cx, cy + 1);
        ctx.textBaseline = 'alphabetic';
      } else if (ent.type === 'bonus_trial' && this.isBonusTrialLocked(ent, completed)) {
        // Sealed secret bonus rune (unlocked after defeating the realm boss / core trials)
        const is16Bit = this.eraKey === '16bit';
        ctx.fillStyle = is16Bit ? 'rgba(15, 23, 42, 0.72)' : 'rgba(100, 116, 139, 0.34)';
        ctx.beginPath();
        ctx.arc(cx, cy, is16Bit ? 13 : 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = is16Bit ? 'rgba(217, 179, 92, 0.85)' : 'rgba(148, 163, 184, 0.7)';
        ctx.lineWidth = is16Bit ? 2 : 1.5;
        ctx.stroke();
        if (is16Bit) {
          ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cx, cy, 10.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = '#e2e8f0';
        ctx.font = 'bold 13px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🔒', cx, cy + 0.5);
        ctx.textBaseline = 'alphabetic';
      } else {
        // Subtle mysterious violet/gold sparkle rewarding sharp-eyed explorers
        ctx.fillStyle = `rgba(192, 132, 252, ${(0.18 + shimmer * 0.25).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(cx, cy, 12 + shimmer * 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shimmer > 0.7 ? '#fde68a' : '#d8b4fe';
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✦', cx, cy - 2 + bob);
        ctx.textBaseline = 'alphabetic';
      }
    }

    // Highlight ring when hero is close enough to interact
    if (isNear) {
      if (this.eraKey === '8bit') {
        draw8BitInteractBrackets(ctx, sx, sy, this.time);
      } else if (this.eraKey === '16bit') {
        const inset = Math.round(1 + Math.sin(this.time * 6) * 1.5);
        const x0 = Math.round(sx + inset);
        const y0 = Math.round(sy + inset);
        const x1 = Math.round(sx + TILE_PX - inset);
        const y1 = Math.round(sy + TILE_PX - inset);
        const len = 10;

        ctx.save();
        ctx.fillStyle = 'rgba(250, 204, 21, 0.14)';
        ctx.beginPath();
        ctx.ellipse(sx + TILE_PX * 0.5, sy + TILE_PX * 0.78, TILE_PX * 0.42, TILE_PX * 0.18, 0, 0, Math.PI * 2);
        ctx.fill();

        // Animated golden SNES corner brackets with crisp dark outline
        ctx.lineCap = 'square';
        const drawBrackets = (strokeStyle, lineWidth) => {
          ctx.strokeStyle = strokeStyle;
          ctx.lineWidth = lineWidth;
          ctx.beginPath();
          // Top-left
          ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0);
          // Top-right
          ctx.moveTo(x1 - len, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + len);
          // Bottom-left
          ctx.moveTo(x0, y1 - len); ctx.lineTo(x0, y1); ctx.lineTo(x0 + len, y1);
          // Bottom-right
          ctx.moveTo(x1 - len, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - len);
          ctx.stroke();
        };
        drawBrackets('#0f172a', 4);
        drawBrackets('#fde047', 2);
        ctx.restore();
      } else {
        ctx.strokeStyle = '#f6c945';
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 2, sy + 2, TILE_PX - 4, TILE_PX - 4);
      }
    }
  }
}
