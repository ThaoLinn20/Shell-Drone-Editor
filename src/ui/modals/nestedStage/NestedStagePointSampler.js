import { BurstShapeGenerator } from '../../../factories/BurstShapeGenerator.js';

export const MAX_NESTED_STAGES = 8;

export const COLOR_HARMONY_PALETTES = [
  {
    key: 'warmSunset',
    colors: ['#ff2a2a', '#ff6b00', '#ffb800', '#ffe66d', '#ffffff', '#ff4d6d', '#ff9e00', '#ffd166']
  },
  {
    key: 'goldWhite',
    colors: ['#ffd700', '#fff4cc', '#ffae00', '#ffffff', '#ffe066', '#ff9900', '#fff8e1', '#ffcc33']
  },
  {
    key: 'iceCyan',
    colors: ['#00e5ff', '#38bdf8', '#818cf8', '#e0f2fe', '#06b6d4', '#60a5fa', '#c7d2fe', '#ffffff']
  },
  {
    key: 'rainbow',
    colors: ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00e5ff', '#007aff', '#af52de', '#ff2d55']
  },
  {
    key: 'neonCyber',
    colors: ['#ff00aa', '#00f5ff', '#9d4edd', '#39ff14', '#ffbe0b', '#fb5607', '#3a86ff', '#ffffff']
  },
  {
    key: 'sakura',
    colors: ['#ff4d8d', '#ff85b3', '#ffb3d1', '#fff0f6', '#e040fb', '#ff80ab', '#ffd6e7', '#ffffff']
  }
];

/**
 * Apply a coordinated color harmony palette across an array of nested stages.
 * @param {Array<object>} stages
 * @param {string} paletteKey
 * @returns {boolean}
 */
export function applyColorHarmonyToStages(stages, paletteKey) {
  const palette = COLOR_HARMONY_PALETTES.find((p) => p.key === paletteKey);
  if (!palette || !Array.isArray(stages) || stages.length === 0) {
    return false;
  }
  for (let i = 0; i < stages.length; i += 1) {
    stages[i].color = palette.colors[i % palette.colors.length];
  }
  return true;
}

function parseHexToRgb(hex) {
  if (typeof hex !== 'string') {
    return null;
  }
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
      return null;
    }
    return { r, g, b };
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
      return null;
    }
    return { r, g, b };
  }
  return null;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) * 0.5;
  if (max === min) {
    return { h: 0, s: 0, l };
  }
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) {
    h = (gn - bn) / d + (gn < bn ? 6 : 0);
  } else if (max === gn) {
    h = (bn - rn) / d + 2;
  } else {
    h = (rn - gn) / d + 4;
  }
  h /= 6;
  return { h, s, l };
}

function hslToHex(h, s, l) {
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  let r;
  let g;
  let b;
  if (s === 0) {
    r = l;
    g = l;
    b = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (v) => Math.round(Math.min(255, Math.max(0, v * 255)))
    .toString(16)
    .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Smoothly interpolate colors from stage 0 to the last stage across all intermediate stages.
 * Uses shortest-arc HSL interpolation with achromatic guard to avoid muddy midtones.
 * @param {Array<object>} stages
 * @returns {boolean}
 */
export function applyStageColorGradient(stages) {
  if (!Array.isArray(stages) || stages.length < 3) {
    return false;
  }
  const startRgb = parseHexToRgb(stages[0]?.color || '#ff4444');
  const endRgb = parseHexToRgb(stages[stages.length - 1]?.color || '#ffd700');
  if (!startRgb || !endRgb) {
    return false;
  }

  const startHsl = rgbToHsl(startRgb.r, startRgb.g, startRgb.b);
  const endHsl = rgbToHsl(endRgb.r, endRgb.g, endRgb.b);

  // Preserve chromatic hue when blending into/from white, gray, or black
  let h0 = startHsl.h;
  let h1 = endHsl.h;
  if (startHsl.s < 0.05 && endHsl.s >= 0.05) {
    h0 = h1;
  } else if (endHsl.s < 0.05 && startHsl.s >= 0.05) {
    h1 = h0;
  }

  let dh = h1 - h0;
  if (dh > 0.5) dh -= 1;
  if (dh < -0.5) dh += 1;

  const lastIdx = stages.length - 1;
  for (let i = 1; i < lastIdx; i += 1) {
    const t = i / lastIdx;
    const h = (h0 + dh * t + 1) % 1;
    const s = startHsl.s + (endHsl.s - startHsl.s) * t;
    const l = startHsl.l + (endHsl.l - startHsl.l) * t;
    stages[i].color = hslToHex(h, s, l);
  }
  return true;
}

/**
 * Compute static 2D expansion factor (0 = hidden, 0.18..1.0 = expanding) for delay scrubbing.
 * @param {number} stageDelay
 * @param {number|null} scrubTime - null disables scrubbing (all stages shown at 1.0)
 * @param {number} [bloomWindow=0.35]
 * @returns {number}
 */
export function computeStageScrubFactor(stageDelay, scrubTime, bloomWindow = 0.35) {
  if (scrubTime === null || scrubTime === undefined) {
    return 1.0;
  }
  const delay = Number.isFinite(Number(stageDelay)) ? Math.max(0, Number(stageDelay)) : 0;
  const elapsed = scrubTime - delay;
  if (elapsed < 0) {
    return 0;
  }
  const t = Math.min(1, elapsed / Math.max(0.05, bloomWindow));
  // Smooth ease-out cubic from 0.18 to 1.0
  const eased = 1 - Math.pow(1 - t, 3);
  return 0.18 + 0.82 * eased;
}

export const VIEW_PRESETS = {
  front: {
    yaw: 0,
    pitch: 0
  },
  top: {
    yaw: 0,
    pitch: Math.PI / 2 - 0.001
  },
  iso: {
    yaw: 0.58,
    pitch: 0.34
  }
};

const BASE_PREVIEW_POINTS = 160;
const MIN_PREVIEW_POINTS = 48;
const MAX_PREVIEW_POINTS = 360;

/**
 * Resolve the preview dot count for a nested stage based on its particleCountMultiplier.
 * @param {object} stage
 * @returns {number}
 */
export function resolveStagePreviewPointCount(stage) {
  const rawMul = Number(stage?.particleCountMultiplier);
  const mul = Number.isFinite(rawMul) && rawMul > 0 ? rawMul : 1.0;
  return Math.max(
    MIN_PREVIEW_POINTS,
    Math.min(
      MAX_PREVIEW_POINTS,
      Math.round(BASE_PREVIEW_POINTS * mul)
    )
  );
}

/**
 * Resolve point color for a given particle index on a stage.
 * @param {object} stage
 * @param {number} index
 * @returns {string}
 */
export function resolveStagePointColor(stage, index) {
  if (Array.isArray(stage?.colors) && stage.colors.length > 0) {
    return stage.colors[index % stage.colors.length] || stage.color || '#ff4400';
  }
  return stage?.color || '#ff4400';
}

/**
 * Normalize optional per-stage 3D transform properties with backward-compatible identity defaults.
 * @param {object} stage
 */
export function resolveStageTransform(stage) {
  const numOr = (val, fallback) => {
    const n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    offsetX: numOr(stage?.offsetX, 0),
    offsetY: numOr(stage?.offsetY, 0),
    offsetZ: numOr(stage?.offsetZ, 0),
    rotX: numOr(stage?.rotX, 0),
    rotY: numOr(stage?.rotY, 0),
    rotZ: numOr(stage?.rotZ, 0),
    scaleX: Math.max(0.2, numOr(stage?.scaleX, 1.0)),
    scaleY: Math.max(0.2, numOr(stage?.scaleY, 1.0)),
    scaleZ: Math.max(0.2, numOr(stage?.scaleZ, 1.0))
  };
}

/**
 * Sample static 3D point coordinates for a single Multi Nested stage using BurstShapeGenerator
 * and its shared applyShapeTransform math for 1:1 parity with FireworkSystem.
 * @param {object} stage
 * @param {number} stageIndex
 */
export function sampleStagePoints(stage, stageIndex = 0) {
  const shapeType = stage?.shapeType || 'sphere';
  const rawScale = Number(stage?.scale);
  const scale = Number.isFinite(rawScale) && rawScale > 0 ? rawScale : 1.0;
  const count = resolveStagePreviewPointCount(stage);
  const transform = resolveStageTransform(stage);
  const shapeOptions = {
    textWord: stage?.textWord || stage?.word || 'HELLO',
    tiltAngle: stage?.tiltAngle ?? 18
  };

  const points = [];
  let maxRadius = 0;

  for (let i = 0; i < count; i += 1) {
    const dir = BurstShapeGenerator.direction(
      shapeType,
      0,
      i,
      count,
      shapeOptions
    );
    const local = {
      x: dir?.x || 0,
      y: dir?.y || 0,
      z: dir?.z || 0
    };
    if (typeof BurstShapeGenerator.applyShapeTransform === 'function') {
      BurstShapeGenerator.applyShapeTransform(local, transform);
    }

    const sx = local.x * scale;
    const sy = local.y * scale;
    const sz = local.z * scale;
    const r = Math.hypot(sx, sy, sz);
    if (r > maxRadius) {
      maxRadius = r;
    }

    points.push({
      x: sx + transform.offsetX,
      y: sy + transform.offsetY,
      z: sz + transform.offsetZ,
      color: resolveStagePointColor(stage, i)
    });
  }

  return {
    stageIndex,
    shapeType,
    scale,
    delay: Number.isFinite(Number(stage?.delay)) ? Math.max(0, Number(stage.delay)) : 0,
    color: stage?.color || '#ff4400',
    center: {
      x: transform.offsetX,
      y: transform.offsetY,
      z: transform.offsetZ
    },
    transform,
    maxRadius: maxRadius || scale,
    points
  };
}

/**
 * Sample static 3D point clouds for all stages in a Multi Nested firework event.
 * @param {Array<object>} stages
 * @returns {Array<ReturnType<typeof sampleStagePoints>>}
 */
export function sampleAllNestedStages(stages) {
  if (!Array.isArray(stages)) {
    return [];
  }
  return stages.map((stage, idx) => sampleStagePoints(stage, idx));
}

/**
 * Project a 3D point into 2D canvas coordinates using yaw/pitch orbit angles and mild perspective.
 * @param {{ x: number, y: number, z: number }} point
 * @param {{ yaw: number, pitch: number, pixelsPerUnit: number }} view
 * @param {{ cx: number, cy: number }} center
 * @returns {{ sx: number, sy: number, depth: number, perspective: number }}
 */
export function projectPoint3D(point, view, center) {
  const cosYaw = Math.cos(view.yaw || 0);
  const sinYaw = Math.sin(view.yaw || 0);
  const cosPitch = Math.cos(view.pitch || 0);
  const sinPitch = Math.sin(view.pitch || 0);

  // Rotate around Y axis (yaw)
  const x1 = point.x * cosYaw - point.z * sinYaw;
  const z1 = point.x * sinYaw + point.z * cosYaw;

  // Rotate around X axis (pitch)
  const y2 = point.y * cosPitch - z1 * sinPitch;
  const z2 = point.y * sinPitch + z1 * cosPitch;

  const cameraDist = 6.5;
  const perspective = cameraDist / Math.max(1.2, cameraDist - z2);
  const scale = (view.pixelsPerUnit || 120) * perspective;

  return {
    sx: center.cx + x1 * scale,
    sy: center.cy - y2 * scale,
    depth: z2,
    perspective
  };
}
