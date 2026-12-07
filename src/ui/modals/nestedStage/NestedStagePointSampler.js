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
