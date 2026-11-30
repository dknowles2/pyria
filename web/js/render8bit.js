// Crisp 8-Bit NES Overworld, Shadow, Wayfinder & Minimap Rendering Helpers
// Strictly 3px (RENDER_SCALE) pixel-snapped NES aesthetics — zero smooth gradients or blur.

export const SCALE_8BIT = 3;
export const TILE_PX_8BIT = 16 * SCALE_8BIT; // 48px
export const MINIMAP_HEADER_H_8BIT = 14;

const SHADOW_PROPS = new Set([
  'tree',
  'pine_tree',
  'bush',
  'statue',
  'crystal_pillar',
  'column',
  'anvil',
  'chest_closed',
  'chest_open',
  'torch',
  'vault_shrine',
  'gear_prop',
  'coral',
  'campfire',
]);

const WALL_TILES = new Set(['stone_wall', 'obsidian_wall', 'ice_wall']);
const TURF_OR_STONE_TILES = new Set(['grass', 'grass_flower', 'flower_bed', 'ice_floor', 'stone_floor']);

function tileHash(x, y) {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

function isLiquidTile(tile) {
  return tile === 'water' || tile === 'lava';
}

function isBridgeTile(tile) {
  return tile === 'bridge_wood' || tile === 'bridge_broken';
}

function isShoreLandTile(tile) {
  return Boolean(tile) && !isLiquidTile(tile) && !isBridgeTile(tile);
}

function turfCornerFill(tile) {
  if (tile === 'ice_floor') return '#88C4E8';
  if (tile === 'stone_floor') return '#78808C';
  return '#2A9D38';
}

/**
 * Draws a crisp 3px-snapped NES pixel pill shadow centered horizontally at xPx, bottom near yPx.
 */
export function draw8BitPixelShadow(ctx, xPx, yPx, widthPx = 30) {
  const s = SCALE_8BIT;
  const w = Math.max(s * 4, Math.round(widthPx / s) * s);
  const innerW = Math.max(s * 2, w - s * 2);
  const cx = Math.round(xPx / s) * s;
  const cy = Math.round(yPx / s) * s;
  ctx.fillStyle = 'rgba(16, 16, 24, 0.34)';
  ctx.fillRect(cx - Math.floor(innerW / 2), cy - s, innerW, s);
  ctx.fillRect(cx - Math.floor(w / 2), cy, w, s);
  ctx.fillRect(cx - Math.floor(innerW / 2), cy + s, innerW, s);
}

/**
 * Draws an 8-bit ground tile with liquid underlay for broken bridges, crisp NES shorelines,
 * animated 2-frame stepped wave/magma glints, path corner rounding, and subtle micro-details.
 */
export function draw8BitGroundTile(engine, ctx, x, y, sx, sy, groundTile, dynamicOverrides) {
  const s = SCALE_8BIT;
  const T = TILE_PX_8BIT;
  const hash = tileHash(x, y);
  const n = y > 0 ? engine.getEffectiveGroundTile(x, y - 1, dynamicOverrides) : groundTile;
  const sTile = y + 1 < engine.map.height ? engine.getEffectiveGroundTile(x, y + 1, dynamicOverrides) : groundTile;
  const w = x > 0 ? engine.getEffectiveGroundTile(x - 1, y, dynamicOverrides) : groundTile;
  const e = x + 1 < engine.map.width ? engine.getEffectiveGroundTile(x + 1, y, dynamicOverrides) : groundTile;

  if (groundTile === 'bridge_broken') {
    let underTile = 'water';
    for (let dist = 1; dist <= 3 && underTile === 'water'; dist++) {
      const sampleCoords = [
        [x, Math.max(0, y - dist)],
        [x, Math.min(engine.map.height - 1, y + dist)],
        [Math.max(0, x - dist), y],
        [Math.min(engine.map.width - 1, x + dist), y],
      ];
      for (const [sx2, sy2] of sampleCoords) {
        const nt = engine.getEffectiveGroundTile(sx2, sy2, dynamicOverrides);
        if (nt === 'lava') {
          underTile = 'lava';
          break;
        }
        if (nt === 'star_tile' || nt === 'obsidian_floor') {
          underTile = 'star_tile';
        }
      }
    }
    engine.sprites.drawTile(ctx, underTile, '8bit', sx, sy, T, T);
    engine.sprites.drawTile(ctx, 'bridge_broken', '8bit', sx, sy, T, T);
    return;
  }

  engine.sprites.drawTile(ctx, groundTile, '8bit', sx, sy, T, T);

  if (groundTile === 'water' || groundTile === 'lava') {
    const isLava = groundTile === 'lava';
    const frame = Math.floor(engine.time * 2.5) % 2;

    // 2-frame stepped NES wave/bubble animation
    if (!isLava && hash % 2 === 0) {
      const shift = frame === 0 ? 0 : s;
      const wx = sx + s * 3 + (hash % 4) * s * 2 + shift;
      const wy = sy + s * 4 + ((hash >> 3) % 4) * s * 2;
      ctx.fillStyle = frame === 0 ? '#7DD3FC' : '#BAE6FD';
      ctx.fillRect(wx, wy, s * 3, s);
    } else if (isLava && hash % 3 === 0) {
      const bx = sx + s * 3 + (hash % 5) * s * 2;
      const by = sy + s * 4 + ((hash >> 3) % 4) * s * 2 - (frame === 1 ? s : 0);
      ctx.fillStyle = frame === 0 ? '#F97316' : '#FACC15';
      ctx.fillRect(bx, by, s * 2, s);
    }

    // Crisp NES bank lip (6px) + pixel foam/ember rim (3px) against land neighbors
    const bankCol = isLava ? '#450A0A' : '#0F2942';
    const rimCol = isLava ? '#F97316' : '#7DD3FC';
    const rimHi = isLava ? '#FACC15' : '#BAE6FD';
    const nLand = isShoreLandTile(n);
    const sLand = isShoreLandTile(sTile);
    const wLand = isShoreLandTile(w);
    const eLand = isShoreLandTile(e);

    if (nLand) {
      ctx.fillStyle = bankCol;
      ctx.fillRect(sx, sy, T, s * 2);
      ctx.fillStyle = rimCol;
      ctx.fillRect(sx + s, sy + s * 2, s * 4, s);
      ctx.fillRect(sx + s * 8, sy + s * 2, s * 5, s);
      if (frame === 1) {
        ctx.fillStyle = rimHi;
        ctx.fillRect(sx + s * 3, sy + s * 2, s * 2, s);
      }
    }
    if (sLand) {
      ctx.fillStyle = bankCol;
      ctx.fillRect(sx, sy + T - s * 2, T, s * 2);
      ctx.fillStyle = rimCol;
      ctx.fillRect(sx + s * 2, sy + T - s * 3, s * 4, s);
      ctx.fillRect(sx + s * 10, sy + T - s * 3, s * 4, s);
    }
    if (wLand) {
      ctx.fillStyle = bankCol;
      ctx.fillRect(sx, sy, s * 2, T);
      ctx.fillStyle = rimCol;
      ctx.fillRect(sx + s * 2, sy + s * 2, s, s * 4);
      ctx.fillRect(sx + s * 2, sy + s * 9, s, s * 4);
    }
    if (eLand) {
      ctx.fillStyle = bankCol;
      ctx.fillRect(sx + T - s * 2, sy, s * 2, T);
      ctx.fillStyle = rimCol;
      ctx.fillRect(sx + T - s * 3, sy + s * 3, s, s * 4);
      ctx.fillRect(sx + T - s * 3, sy + s * 10, s, s * 3);
    }
    return;
  }

  if (groundTile === 'star_tile') {
    const twinkle = Math.sin(engine.time * 4.5 + x * 2.3 + y * 1.7);
    if (twinkle > 0.65) {
      ctx.fillStyle = '#FEF08A';
      const tx = sx + ((hash % 12) + 2) * s;
      const ty = sy + (((hash >> 4) % 12) + 2) * s;
      ctx.fillRect(tx, ty, s, s);
    }
    return;
  }

  // Subtle low-frequency NES ground micro-variation (3px snapped)
  if (groundTile === 'grass' && hash % 7 === 0) {
    const cx = sx + (2 + (hash % 10)) * s;
    const cy = sy + (2 + ((hash >> 4) % 10)) * s;
    ctx.fillStyle = '#4EC94E';
    ctx.fillRect(cx, cy, s, s);
    ctx.fillStyle = '#1D7D28';
    ctx.fillRect(cx + s, cy + s, s, s);
  } else if (groundTile === 'dirt_path' && hash % 6 === 0) {
    const px = sx + (3 + (hash % 9)) * s;
    const py = sy + (3 + ((hash >> 4) % 9)) * s;
    ctx.fillStyle = '#B88142';
    ctx.fillRect(px, py, s * 2, s);
    ctx.fillStyle = '#F5D8A8';
    ctx.fillRect(px, py, s, s);
  } else if (groundTile === 'stone_floor' && hash % 5 === 0) {
    const cx = sx + (3 + (hash % 8)) * s;
    const cy = sy + (4 + ((hash >> 4) % 8)) * s;
    ctx.fillStyle = '#4E5562';
    ctx.fillRect(cx, cy, s * 2, s);
  } else if (groundTile === 'ice_floor' && hash % 6 === 0) {
    const cx = sx + (2 + (hash % 10)) * s;
    const cy = sy + (2 + ((hash >> 4) % 10)) * s;
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(cx, cy, s, s);
  }

  // Crisp 3px pixel-stepped dirt_path borders & rounded corners against turf/ice/stone
  if (groundTile === 'dirt_path') {
    const nTrim = TURF_OR_STONE_TILES.has(n);
    const sTrim = TURF_OR_STONE_TILES.has(sTile);
    const wTrim = TURF_OR_STONE_TILES.has(w);
    const eTrim = TURF_OR_STONE_TILES.has(e);
    const darkEdge = '#A16B36';
    const hiEdge = '#C89254';

    if (nTrim) {
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx, sy, T, s);
      ctx.fillStyle = hiEdge;
      ctx.fillRect(sx + s, sy + s, T - s * 2, s);
    }
    if (sTrim) {
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx, sy + T - s, T, s);
    }
    if (wTrim) {
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx, sy, s, T);
      ctx.fillStyle = hiEdge;
      ctx.fillRect(sx + s, sy + s, s, T - s * 2);
    }
    if (eTrim) {
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx + T - s, sy, s, T);
    }

    // Stepped 3px rounded outer corners where two perpendicular edges border turf/ice/stone
    if (nTrim && wTrim) {
      ctx.fillStyle = turfCornerFill(n);
      ctx.fillRect(sx, sy, s * 2, s);
      ctx.fillRect(sx, sy + s, s, s);
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx + s, sy + s, s, s);
    }
    if (nTrim && eTrim) {
      ctx.fillStyle = turfCornerFill(n);
      ctx.fillRect(sx + T - s * 2, sy, s * 2, s);
      ctx.fillRect(sx + T - s, sy + s, s, s);
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx + T - s * 2, sy + s, s, s);
    }
    if (sTrim && wTrim) {
      ctx.fillStyle = turfCornerFill(sTile);
      ctx.fillRect(sx, sy + T - s, s * 2, s);
      ctx.fillRect(sx, sy + T - s * 2, s, s);
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx + s, sy + T - s * 2, s, s);
    }
    if (sTrim && eTrim) {
      ctx.fillStyle = turfCornerFill(sTile);
      ctx.fillRect(sx + T - s * 2, sy + T - s, s * 2, s);
      ctx.fillRect(sx + T - s, sy + T - s * 2, s, s);
      ctx.fillStyle = darkEdge;
      ctx.fillRect(sx + T - s * 2, sy + T - s * 2, s, s);
    }
  } else if (groundTile === 'stone_floor') {
    const isOuter = (t) => t === 'obsidian_floor' || t === 'grass' || t === 'grass_flower' || t === 'flower_bed' || t === 'ice_floor';
    ctx.fillStyle = '#374151';
    if (isOuter(n)) ctx.fillRect(sx, sy, T, s);
    if (isOuter(sTile)) ctx.fillRect(sx, sy + T - s, T, s);
    if (isOuter(w)) ctx.fillRect(sx, sy, s, T);
    if (isOuter(e)) ctx.fillRect(sx + T - s, sy, s, T);
  }
}

/**
 * Draws an 8-bit decor tile with pixel-snapped ground shadows, wall top/front joins,
 * and stepped pixel flame flicker & glow halos for torches and campfires.
 */
export function draw8BitDecorTile(engine, ctx, x, y, sx, sy, decorTile, dynamicOverrides) {
  const s = SCALE_8BIT;
  const T = TILE_PX_8BIT;

  if (SHADOW_PROPS.has(decorTile)) {
    const wide = decorTile === 'tree' || decorTile === 'pine_tree' || decorTile === 'vault_shrine';
    draw8BitPixelShadow(ctx, sx + T * 0.5, sy + T - s * 2, wide ? 36 : 28);
  }

  // Pixel-snapped warm square halo around campfire and torch (zero smooth radial gradients)
  if (decorTile === 'campfire' || decorTile === 'torch') {
    const flicker = Math.floor(engine.time * 6 + x * 0.7 + y) % 2;
    const outerPad = flicker === 0 ? s * 4 : s * 3;
    const innerPad = s * 1;
    ctx.fillStyle = 'rgba(251, 146, 60, 0.09)';
    ctx.fillRect(sx - outerPad, sy - outerPad, T + outerPad * 2, T + outerPad * 2);
    ctx.fillStyle = 'rgba(251, 146, 60, 0.14)';
    ctx.fillRect(sx - innerPad, sy - innerPad, T + innerPad * 2, T + innerPad * 2);
  }

  engine.sprites.drawTile(ctx, decorTile, '8bit', sx, sy, T, T);

  // Wall top/front connection so multi-row dungeon walls read as cohesive NES masonry
  if (WALL_TILES.has(decorTile)) {
    const nSame = y > 0 && engine.getEffectiveDecorTile(x, y - 1, dynamicOverrides) === decorTile;
    const sSame = y + 1 < engine.map.height && engine.getEffectiveDecorTile(x, y + 1, dynamicOverrides) === decorTile;

    if (!nSame) {
      ctx.fillStyle =
        decorTile === 'ice_wall'
          ? 'rgba(224, 242, 254, 0.42)'
          : decorTile === 'obsidian_wall'
            ? 'rgba(167, 139, 250, 0.28)'
            : 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(sx, sy, T, s);
    }

    if (sSame) {
      if (decorTile === 'ice_wall') {
        ctx.fillStyle = '#0369A1';
        ctx.fillRect(sx + s, sy + T - s * 2, T - s * 2, s * 2);
      } else {
        ctx.fillStyle = decorTile === 'obsidian_wall' ? '#1A153E' : '#4B5563';
        ctx.fillRect(sx + s, sy + T - s, T - s * 2, s);
      }
    } else {
      // Crisp 3px ground shadow directly beneath the front wall base
      ctx.fillStyle = 'rgba(16, 16, 24, 0.28)';
      ctx.fillRect(sx, sy + T, T, s);
    }
  }

  // Crisp 2-frame NES pixel flame flicker on campfire & torch
  if (decorTile === 'campfire' || decorTile === 'torch') {
    const flickerFrame = Math.floor(engine.time * 6 + x * 0.7 + y) % 2;
    if (flickerFrame === 0) {
      ctx.fillStyle = '#FEF08A';
      ctx.fillRect(sx + s * 7, sy - s, s, s);
      if (decorTile === 'campfire') {
        ctx.fillStyle = '#F97316';
        ctx.fillRect(sx + s * 6, sy + s, s, s);
        ctx.fillRect(sx + s * 9, sy + s, s, s);
      }
    } else {
      ctx.fillStyle = '#F97316';
      ctx.fillRect(sx + s * 8, sy - s, s, s);
      if (decorTile === 'campfire') {
        ctx.fillStyle = '#FEF08A';
        ctx.fillRect(sx + s * 6, sy, s, s);
      }
    }
  }
}

/**
 * Draws an 8-bit tangible stone rune pad and high-contrast outlined trial marker.
 */
export function draw8BitTrialMarker(ctx, sx, sy, isDone, hasUnderlyingTile, pulse, bob) {
  const s = SCALE_8BIT;
  const T = TILE_PX_8BIT;
  const cx = sx + T / 2;

  if (!hasUnderlyingTile) {
    // Crisp 8-bit stone rune plinth on the ground
    const px = sx + s * 2;
    const py = sy + s * 3;
    const pw = T - s * 4;
    const ph = T - s * 5;
    ctx.fillStyle = '#101018';
    ctx.fillRect(px - s, py, pw + s * 2, ph);
    ctx.fillRect(px, py - s, pw, ph + s * 2);
    ctx.fillStyle = '#475569';
    ctx.fillRect(px, py, pw, ph);
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(px, py, pw, s);
    ctx.fillStyle = '#334155';
    ctx.fillRect(px, py + ph - s, pw, s);
    const runeCol = isDone ? '#10B981' : (pulse > 0.5 ? '#7DD3FC' : '#38BDF8');
    ctx.fillStyle = runeCol;
    ctx.fillRect(px + s, py + s, s, s);
    ctx.fillRect(px + pw - s * 2, py + s, s, s);
    ctx.fillRect(px + s, py + ph - s * 2, s, s);
    ctx.fillRect(px + pw - s * 2, py + ph - s * 2, s, s);
  }

  if (isDone) {
    const cy = sy + 6;
    ctx.fillStyle = '#059669';
    ctx.beginPath();
    ctx.arc(cx, cy, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0b1020';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
    return;
  }

  const cy = sy + 4 + bob;
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0b1020';
  ctx.lineWidth = 3.2;
  ctx.stroke();
  ctx.strokeStyle = '#fef08a';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#0b1020';
  ctx.font = '900 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', cx, cy + 1);
  ctx.textBaseline = 'alphabetic';
}

/**
 * Draws high-contrast 8-bit bonus trial / secret markers with crisp dark #0b1020 outlines.
 */
export function draw8BitSecretMarker(ctx, sx, sy, isFound, isLocked, shimmer, bob) {
  const T = TILE_PX_8BIT;
  const cx = sx + T / 2;
  const cy = sy + T / 2;

  if (isFound) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#e9d5ff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', cx, cy + 1);
    ctx.textBaseline = 'alphabetic';
    return;
  }

  if (isLocked) {
    ctx.fillStyle = 'rgba(11, 16, 32, 0.86)';
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔒', cx, cy + 0.5);
    ctx.textBaseline = 'alphabetic';
    return;
  }

  ctx.fillStyle = 'rgba(11, 16, 32, 0.74)';
  ctx.beginPath();
  ctx.arc(cx, cy - 1 + bob, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = shimmer > 0.65 ? '#facc15' : '#c084fc';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.font = 'bold 15px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#0b1020';
  ctx.strokeText('✦', cx, cy - 1 + bob);
  ctx.fillStyle = shimmer > 0.65 ? '#fef08a' : '#e9d5ff';
  ctx.fillText('✦', cx, cy - 1 + bob);
  ctx.textBaseline = 'alphabetic';
}

/**
 * Draws an iconic NES Dragon Quest / Zelda pixel-stepped Wayfinder box.
 */
export function render8BitWayfinder(engine, ctx, next, label) {
  ctx.save();
  ctx.font = 'bold 12px ui-monospace, "Cascadia Mono", "Courier New", monospace';
  const textW = ctx.measureText(label).width;
  const boxW = Math.ceil(textW + 24);
  const boxH = 28;
  const px = 14;
  const py = 14;
  engine.wayfinderRect = { x: px, y: py, w: boxW, h: boxH };

  const borderCol =
    next.kind === 'portal'
      ? '#38bdf8'
      : next.kind === 'vault'
        ? '#fb7185'
        : '#facc15';
  const innerRim =
    next.kind === 'portal'
      ? '#bae6fd'
      : next.kind === 'vault'
        ? '#fecdd3'
        : '#fef08a';

  // Pixel drop shadow
  ctx.fillStyle = 'rgba(4, 6, 14, 0.72)';
  ctx.fillRect(px + 3, py + 3, boxW, boxH);

  // Dark NES navy backing with 2px cut corners
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(px + 2, py, boxW - 4, boxH);
  ctx.fillRect(px, py + 2, boxW, boxH - 4);

  // Outer pixel frame (cut corners)
  ctx.fillStyle = borderCol;
  ctx.fillRect(px + 2, py, boxW - 4, 2);
  ctx.fillRect(px + 2, py + boxH - 2, boxW - 4, 2);
  ctx.fillRect(px, py + 2, 2, boxH - 4);
  ctx.fillRect(px + boxW - 2, py + 2, 2, boxH - 4);

  // Inner subtle pixel rim after 2px dark gap
  ctx.fillStyle = innerRim;
  ctx.fillRect(px + 4, py + 4, boxW - 8, 1);
  ctx.fillRect(px + 4, py + boxH - 5, boxW - 8, 1);
  ctx.fillRect(px + 4, py + 4, 1, boxH - 8);
  ctx.fillRect(px + boxW - 5, py + 4, 1, boxH - 8);

  ctx.fillStyle = innerRim;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + 12, py + boxH / 2 + 0.5);
  ctx.restore();
}

/**
 * Draws an iconic NES Dragon Quest / Zelda double-pixel minimap frame with `8-BIT MAP` top bar.
 */
export function render8BitMinimapFrame(ctx, boxX, boxY, boxW, boxH, pad, mapW, mapH, headerH = MINIMAP_HEADER_H_8BIT) {
  // Crisp pixel drop shadow
  ctx.fillStyle = 'rgba(4, 6, 14, 0.72)';
  ctx.fillRect(boxX + 3, boxY + 3, boxW, boxH);

  // Solid NES dark backing with 2px cut corners
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(boxX + 2, boxY, boxW - 4, boxH);
  ctx.fillRect(boxX, boxY + 2, boxW, boxH - 4);

  // 2px crisp #e2e8f0 outer pixel frame (cut corners)
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(boxX + 2, boxY, boxW - 4, 2);
  ctx.fillRect(boxX + 2, boxY + boxH - 2, boxW - 4, 2);
  ctx.fillRect(boxX, boxY + 2, 2, boxH - 4);
  ctx.fillRect(boxX + boxW - 2, boxY + 2, 2, boxH - 4);

  // 2px dark gap + inner #38bdf8 pixel rim
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX + 4.5, boxY + 4.5, boxW - 9, boxH - 9);

  // Compact monospace 8-BIT MAP header bar
  ctx.fillStyle = '#131d38';
  ctx.fillRect(boxX + 6, boxY + 6, boxW - 12, headerH - 2);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(boxX + 6, boxY + 6 + headerH - 2, boxW - 12, 1);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = 'bold 9px ui-monospace, "Cascadia Mono", "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('8-BIT MAP', boxX + boxW / 2, boxY + 6 + (headerH - 2) / 2 + 0.5);

  // Inner viewport bezel around map
  ctx.strokeStyle = '#1e3a5f';
  ctx.lineWidth = 1;
  ctx.strokeRect(boxX + pad - 1.5, boxY + pad + headerH - 1.5, mapW + 3, mapH + 3);
}
