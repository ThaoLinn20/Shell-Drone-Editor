const ASYMMETRIC_RADIAL_SHAPES = new Set([
  'half-flash',
  'split-flash',
  'upward-spray',
  'crescent',
  'semicircle',
  'arc',
  'half_ring'
]);

const CONCENTRIC_MAX_SCALE = 1.0;
const CONCENTRIC_MIN_SCALE = 0.35;
const AXIS_STACK_STEP = 0.55;
const AXIS_STACK_MAX_SPAN = 2.4;

export const STAGE_ARRANGEMENT_MODES = [
  {
    key: 'coaxial',
    switchToIso: false
  },
  {
    key: 'orthogonal',
    switchToIso: true
  },
  {
    key: 'radialFan',
    switchToIso: true
  },
  {
    key: 'opposing',
    switchToIso: false
  },
  {
    key: 'axisStack',
    switchToIso: false
  },
  {
    key: 'concentric',
    switchToIso: false
  }
];

function cleanZero(val) {
  return Object.is(val, -0) || val === 0 ? 0 : val;
}

function roundToStep(val, step) {
  const rounded = Math.round(val / step) * step;
  return cleanZero(Number(rounded.toFixed(4)));
}

/**
 * Wrap any angle in degrees into (-180, 180] without negative zero.
 * @param {number} deg
 * @returns {number}
 */
export function normalizeAngleDeg(deg) {
  if (!Number.isFinite(deg)) {
    return 0;
  }
  let wrapped = (((deg + 180) % 360) + 360) % 360 - 180;
  if (wrapped <= -180) {
    wrapped = 180;
  }
  return cleanZero(Number(wrapped.toFixed(2)));
}

function hasAsymmetricRadialShape(stages) {
  return stages.some(
    (stage) => ASYMMETRIC_RADIAL_SHAPES.has(String(stage?.shapeType || '').toLowerCase())
  );
}

/**
 * Compute pure transform patches for arranging Multi Nested stages cleanly.
 * Preserves unrelated properties (color, delay, effects, shapeType, dynamicsType).
 * @param {Array<object>} stages
 * @param {string} mode
 * @returns {Array<{ stageIdx: number, patch: object }>}
 */
export function computeStageArrangementPatches(stages, mode) {
  if (!Array.isArray(stages) || stages.length === 0) {
    return [];
  }

  const count = stages.length;
  const patches = [];

  if (mode === 'coaxial') {
    for (let i = 0; i < count; i += 1) {
      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0
        }
      });
    }
    return patches;
  }

  if (mode === 'orthogonal') {
    for (let i = 0; i < count; i += 1) {
      let rotX = 0;
      let rotY = 0;
      const rotZ = 0;

      if (count === 2) {
        rotY = i === 1 ? 90 : 0;
      } else if (count === 3) {
        if (i === 1) {
          rotY = 90;
        } else if (i === 2) {
          rotX = 90;
        }
      } else if (count >= 4) {
        rotY = normalizeAngleDeg((i * 180) / count);
      }

      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX,
          rotY,
          rotZ
        }
      });
    }
    return patches;
  }

  if (mode === 'radialFan') {
    const fullSweep = hasAsymmetricRadialShape(stages) ? 360 : 180;
    for (let i = 0; i < count; i += 1) {
      const rotY = count === 1
        ? 0
        : normalizeAngleDeg((i * fullSweep) / count);
      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX: 0,
          rotY,
          rotZ: 0
        }
      });
    }
    return patches;
  }

  if (mode === 'opposing') {
    for (let i = 0; i < count; i += 1) {
      const rotZ = count === 1
        ? 0
        : normalizeAngleDeg((i * 360) / count);
      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ
        }
      });
    }
    return patches;
  }

  if (mode === 'axisStack') {
    const totalSpan = count <= 1
      ? 0
      : Math.min(AXIS_STACK_MAX_SPAN, (count - 1) * AXIS_STACK_STEP);
    const halfSpan = totalSpan * 0.5;
    for (let i = 0; i < count; i += 1) {
      const t = count <= 1 ? 0.5 : i / (count - 1);
      const offsetY = count <= 1
        ? 0
        : roundToStep(halfSpan - t * totalSpan, 0.05);
      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY,
          offsetZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0
        }
      });
    }
    return patches;
  }

  if (mode === 'concentric') {
    for (let i = 0; i < count; i += 1) {
      const t = count <= 1 ? 0 : i / (count - 1);
      const scale = roundToStep(
        CONCENTRIC_MAX_SCALE - t * (CONCENTRIC_MAX_SCALE - CONCENTRIC_MIN_SCALE),
        0.05
      );
      patches.push({
        stageIdx: i,
        patch: {
          offsetX: 0,
          offsetY: 0,
          offsetZ: 0,
          rotX: 0,
          rotY: 0,
          rotZ: 0,
          scaleX: 1,
          scaleY: 1,
          scaleZ: 1,
          scale
        }
      });
    }
    return patches;
  }

  return [];
}
