/**
 * SplineMath.js
 * Utility for smooth interpolation of custom wave curves, launch positions, and control points.
 */

export const DEFAULT_WAVE_POINTS = [
  { x: 0.0, y: 0.35, launchX: 0.12, angle: 0.28 },
  { x: 0.5, y: 0.88, launchX: 0.50, angle: 0.0 },
  { x: 1.0, y: 0.35, launchX: 0.88, angle: -0.28 }
];

/**
 * Calculates deflection angle (in radians) from launch base to burst apex.
 * @param {number} launchX Normalized mortar position (0..1)
 * @param {number} burstX Normalized apex burst position (0..1)
 * @param {number} burstY Normalized apex burst height (0..1)
 * @returns {number} Angle in radians (-80 deg to +80 deg)
 */
export function angleFromTrajectory(launchX, burstX, burstY) {
  const safeY = Math.max(0.05, burstY);
  const deltaX = (burstX - launchX) * 1.25;
  const rawAngle = Math.atan2(deltaX, safeY);
  const maxLimitRad = 80 * Math.PI / 180;
  return Math.max(-maxLimitRad, Math.min(maxLimitRad, rawAngle));
}

/**
 * Calculates launch base X position from burst apex and firing angle.
 * @param {number} burstX Normalized apex burst position (0..1)
 * @param {number} burstY Normalized apex burst height (0..1)
 * @param {number} angle Angle in radians
 * @returns {number} Normalized launch base X (0..1)
 */
export function launchXFromAngle(burstX, burstY, angle) {
  const safeY = Math.max(0.05, burstY);
  const safeAngle = Math.max(-80 * Math.PI / 180, Math.min(80 * Math.PI / 180, angle || 0));
  const deltaX = (safeY * Math.tan(safeAngle)) / 1.25;
  return Math.max(0.0, Math.min(1.0, burstX - deltaX));
}

/**
 * Normalizes, validates, and sorts wave control points along the X axis.
 * Supports dual-anchor points with launchX, burst apex (x, y), angle, and delay.
 * 
 * @param {Array<{x: number, y: number, launchX?: number, angle?: number, delay?: number}>} points 
 * @returns {Array<{x: number, y: number, launchX: number, angle: number, delay?: number}>}
 */
export function sanitizeWavePoints(
  points,
  options = {}
) {
  const { preserveOrder = false } = options;
  if (!Array.isArray(points) || points.length === 0) {
    return DEFAULT_WAVE_POINTS.map((p) => ({ ...p }));
  }

  let cleaned = points.map((p, idx) => {
    const x = Math.max(0.0, Math.min(1.0, Number.isFinite(p?.x) ? p.x : idx / Math.max(1, points.length - 1)));
    const y = Math.max(0.05, Math.min(1.0, Number.isFinite(p?.y) ? p.y : 0.5));

    let launchX;
    let angle;

    if (Number.isFinite(p?.launchX)) {
      launchX = Math.max(0.0, Math.min(1.0, p.launchX));
      angle = Number.isFinite(p?.angle) ? p.angle : angleFromTrajectory(launchX, x, y);
    } else if (Number.isFinite(p?.angle)) {
      angle = p.angle;
      launchX = launchXFromAngle(x, y, angle);
    } else {
      launchX = x;
      angle = 0.0;
    }

    const item = {
      x,
      y,
      launchX,
      angle: Number.isFinite(angle) ? angle : 0.0
    };

    if (Number.isFinite(p?.delay)) {
      item.delay = Math.max(0.0, p.delay);
    }

    return item;
  });

  // Ensure sorted by x unless preserving explicit firing order
  if (!preserveOrder) {
    cleaned.sort((a, b) => a.x - b.x);
  }

  // Handle single-point edge case
  if (cleaned.length === 1) {
    cleaned = [
      { ...cleaned[0], x: 0.0 },
      { ...cleaned[0], x: 1.0 }
    ];
  }

  return cleaned;
}

/**
 * Smooth Hermite / Catmull-Rom cubic interpolation between two values.
 */
function cubicHermite(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 * (
      (2 * p1) +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3
    )
  );
}

/**
 * Evaluates the wave curve at normalized parameter t in [0, 1].
 * Returns { x, y, launchX, angle } at parameter t.
 * @param {Array<{x: number, y: number, launchX?: number, angle?: number}>} controlPoints 
 * @param {number} t Progress along the sequence (0.0 to 1.0)
 * @returns {{x: number, y: number, launchX: number, angle: number}}
 */
function isMonotonicX(points) {
  if (!Array.isArray(points) || points.length < 2) {
    return true;
  }
  for (let i = 1; i < points.length; i++) {
    const prevX = Number.isFinite(points[i - 1]?.x) ? points[i - 1].x : 0;
    const currX = Number.isFinite(points[i]?.x) ? points[i].x : 0;
    if (currX + 1e-6 < prevX) {
      return false;
    }
  }
  return true;
}

export function evaluateWaveCurve(controlPoints, t) {
  const monotonic = isMonotonicX(controlPoints);
  const points = sanitizeWavePoints(
    controlPoints,
    { preserveOrder: !monotonic }
  );
  const clampedT = Math.max(0.0, Math.min(1.0, t));

  if (!monotonic) {
    const segFloat = clampedT * (points.length - 1);
    const segIdx = Math.min(points.length - 2, Math.floor(segFloat));
    const smoothT = Math.max(0.0, Math.min(1.0, segFloat - segIdx));

    const p1 = points[segIdx];
    const p2 = points[segIdx + 1];
    const p0 = segIdx > 0 ? points[segIdx - 1] : {
      x: p1.x - (p2.x - p1.x),
      y: p1.y - (p2.y - p1.y),
      launchX: p1.launchX - (p2.launchX - p1.launchX),
      angle: p1.angle
    };
    const p3 = segIdx + 2 < points.length ? points[segIdx + 2] : {
      x: p2.x + (p2.x - p1.x),
      y: p2.y + (p2.y - p1.y),
      launchX: p2.launchX + (p2.launchX - p1.launchX),
      angle: p2.angle
    };

    const xRaw = cubicHermite(p0.x, p1.x, p2.x, p3.x, smoothT);
    const yRaw = cubicHermite(p0.y, p1.y, p2.y, p3.y, smoothT);
    const launchXRaw = cubicHermite(p0.launchX, p1.launchX, p2.launchX, p3.launchX, smoothT);
    const angleRaw = cubicHermite(p0.angle, p1.angle, p2.angle, p3.angle, smoothT);

    return {
      x: Math.max(0.0, Math.min(1.0, xRaw)),
      y: Math.max(0.05, Math.min(1.0, yRaw)),
      launchX: Math.max(0.0, Math.min(1.0, launchXRaw)),
      angle: angleRaw
    };
  }

  const startX = points[0].x;
  const endX = points[points.length - 1].x;
  const targetX = startX + clampedT * (endX - startX);

  // Find the segment [i, i+1] where points[i].x <= targetX <= points[i+1].x
  let segIdx = 0;
  for (let i = 0; i < points.length - 1; i++) {
    if (targetX >= points[i].x && targetX <= points[i + 1].x) {
      segIdx = i;
      break;
    }
  }

  const p1 = points[segIdx];
  const p2 = points[segIdx + 1];
  const p0 = segIdx > 0 ? points[segIdx - 1] : {
    x: p1.x - (p2.x - p1.x),
    y: p1.y - (p2.y - p1.y),
    launchX: p1.launchX - (p2.launchX - p1.launchX),
    angle: p1.angle
  };
  const p3 = segIdx + 2 < points.length ? points[segIdx + 2] : {
    x: p2.x + (p2.x - p1.x),
    y: p2.y + (p2.y - p1.y),
    launchX: p2.launchX + (p2.launchX - p1.launchX),
    angle: p2.angle
  };

  const segRange = p2.x - p1.x;
  const localT = segRange > 1e-6 ? (targetX - p1.x) / segRange : 0.0;
  const smoothT = Math.max(0.0, Math.min(1.0, localT));

  const yRaw = cubicHermite(p0.y, p1.y, p2.y, p3.y, smoothT);
  const launchXRaw = cubicHermite(p0.launchX, p1.launchX, p2.launchX, p3.launchX, smoothT);
  const angleRaw = cubicHermite(p0.angle, p1.angle, p2.angle, p3.angle, smoothT);

  return {
    x: targetX,
    y: Math.max(0.05, Math.min(1.0, yRaw)),
    launchX: Math.max(0.0, Math.min(1.0, launchXRaw)),
    angle: angleRaw
  };
}

/**
 * Resamples a wave curve so that the number of control points matches shellCount.
 * Guarantees a direct 1-to-1 correspondence between vertices and individual shells.
 * @param {Array} controlPoints
 * @param {number} targetCount
 * @returns {Array<{x: number, y: number, launchX: number, angle: number}>}
 */
export function resampleWavePoints(controlPoints, targetCount) {
  const count = Math.max(2, targetCount || 2);
  if (
    Array.isArray(controlPoints) &&
    controlPoints.length === count
  ) {
    const preserved = sanitizeWavePoints(
      controlPoints,
      { preserveOrder: true }
    );
    return preserved.map((p) => ({
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      launchX: Number((p.launchX ?? p.x).toFixed(3)),
      angle: Number(p.angle.toFixed(3))
    }));
  }

  const sanitized = sanitizeWavePoints(
    controlPoints,
    { preserveOrder: !isMonotonicX(controlPoints) }
  );

  const resampled = [];
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const evalPt = evaluateWaveCurve(sanitized, t);
    resampled.push({
      x: Number(evalPt.x.toFixed(3)),
      y: Number(evalPt.y.toFixed(3)),
      launchX: Number((evalPt.launchX ?? evalPt.x).toFixed(3)),
      angle: Number(evalPt.angle.toFixed(3))
    });
  }
  return resampled;
}

/**
 * Generates an array of points for a preset pattern matching the exact shell count.
 * @param {'arch' | 'double_peak' | 'wave' | 'slope' | 'v_shape' | 'criss_cross'} presetType 
 * @param {number} count 
 * @returns {Array<{x: number, y: number, launchX: number, angle: number}>}
 */
export function generateWavePreset(presetType, count) {
  const n = Math.max(2, count || 12);

  if (
    presetType === 'circle' ||
    presetType === 'arc' ||
    presetType === 'heart'
  ) {
    const rawPath = generateShapePath(presetType, {
      centerX: 0.5,
      centerY: presetType === 'arc' ? 0.42 : 0.56,
      radiusX: 0.28,
      radiusY: 0.30,
      aspectRatio: 1.5,
      lockAspect: true
    });
    const sampled = resamplePathArcLength(rawPath, n, {
      closed: presetType === 'circle' || presetType === 'heart',
      aspectRatio: 1.5
    });
    return applyApexPathToWavePoints(sampled, [], { mortarsLocked: false });
  }

  const points = [];

  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const x = t;
    let y = 0.5;
    let launchX = t;

    switch (presetType) {
      case 'arch': {
        y = 0.35 + 0.53 * Math.sin(t * Math.PI);
        launchX = 0.15 + t * 0.70;
        break;
      }
      case 'double_peak': {
        y = 0.35 + 0.50 * Math.pow(Math.sin(t * Math.PI * 2), 2);
        launchX = 0.10 + t * 0.80;
        break;
      }
      case 'wave': {
        y = 0.50 + 0.35 * Math.sin(t * Math.PI * 2.5);
        launchX = 0.10 + t * 0.80;
        break;
      }
      case 'slope': {
        y = 0.25 + 0.65 * t;
        launchX = 0.10 + t * 0.80;
        break;
      }
      case 'v_shape': {
        const distFromCenter = Math.abs(t - 0.5) * 2;
        y = 0.25 + 0.60 * distFromCenter;
        launchX = 0.45 + (t - 0.5) * 0.20;
        break;
      }
      case 'criss_cross': {
        y = 0.75 + 0.05 * Math.sin(t * Math.PI);
        launchX = 1.0 - t;
        break;
      }
      default: {
        y = 0.35 + 0.53 * Math.sin(t * Math.PI);
        launchX = t;
      }
    }

    y = Math.max(0.05, Math.min(1.0, y));
    launchX = Math.max(0.0, Math.min(1.0, launchX));
    const angle = angleFromTrajectory(launchX, x, y);

    points.push({
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      launchX: Number(launchX.toFixed(3)),
      angle: Number(angle.toFixed(3))
    });
  }

  return points;
}

/**
 * Mirrors wave points horizontally (x, launchX, angle) in-place,
 * reversing spatial firing order while preserving each shell's index and altitude.
 */
export function mirrorWavePoints(
  points,
  selectedIndices = null
) {
  if (!Array.isArray(points) || points.length < 2) {
    return;
  }

  const hasSubset = selectedIndices &&
    selectedIndices.size > 1 &&
    selectedIndices.size < points.length;

  const targetIndices = hasSubset
    ? Array.from(selectedIndices).sort((a, b) => a - b)
    : points.map((_, idx) => idx);

  let minX = 0.0;
  let maxX = 1.0;
  let minLaunchX = 0.0;
  let maxLaunchX = 1.0;

  if (hasSubset) {
    minX = Math.min(...targetIndices.map((idx) => points[idx].x));
    maxX = Math.max(...targetIndices.map((idx) => points[idx].x));
    minLaunchX = Math.min(...targetIndices.map((idx) => points[idx].launchX ?? points[idx].x));
    maxLaunchX = Math.max(...targetIndices.map((idx) => points[idx].launchX ?? points[idx].x));
  }

  for (const idx of targetIndices) {
    const pt = points[idx];
    if (!pt) {
      continue;
    }
    const srcLaunch = pt.launchX !== undefined ? pt.launchX : pt.x;
    pt.x = Number(
      Math.max(
        0.0,
        Math.min(
          1.0,
          minX + maxX - pt.x
        )
      ).toFixed(3)
    );
    pt.launchX = Number(
      Math.max(
        0.0,
        Math.min(
          1.0,
          minLaunchX + maxLaunchX - srcLaunch
        )
      ).toFixed(3)
    );
    pt.angle = Number((-(pt.angle ?? 0)).toFixed(3));
  }
}

/**
 * Chaikin corner-cutting curve smoothing for freehand strokes.
 * Preserves start and end anchors for open paths.
 */
export function smoothPathChaikin(
  path,
  iterations = 2,
  closed = false
) {
  if (!Array.isArray(path) || path.length < 3) {
    return Array.isArray(path) ? path.map((p) => ({ x: p.x, y: p.y })) : [];
  }

  let current = path.map((p) => ({
    x: Math.max(0.0, Math.min(1.0, Number(p.x) || 0)),
    y: Math.max(0.05, Math.min(1.0, Number(p.y) || 0.5))
  }));

  const passes = Math.max(0, Math.min(5, Math.floor(iterations)));
  for (let pass = 0; pass < passes; pass++) {
    const next = [];
    const len = current.length;

    if (!closed) {
      next.push({ ...current[0] });
    }

    const segCount = closed ? len : len - 1;
    for (let i = 0; i < segCount; i++) {
      const a = current[i];
      const b = current[(i + 1) % len];
      next.push({
        x: 0.75 * a.x + 0.25 * b.x,
        y: 0.75 * a.y + 0.25 * b.y
      });
      next.push({
        x: 0.25 * a.x + 0.75 * b.x,
        y: 0.25 * a.y + 0.75 * b.y
      });
    }

    if (!closed) {
      next.push({ ...current[len - 1] });
    }

    current = next;
  }

  return current;
}

/**
 * Resamples a polyline into `count` evenly spaced points by cumulative arc-length.
 * Distances are evaluated in aspect-compensated space (x * aspectRatio, y).
 */
export function resamplePathArcLength(
  path,
  count,
  options = {}
) {
  const targetCount = Math.max(2, Math.floor(count || 2));
  const {
    closed = false,
    aspectRatio = 1.0
  } = options;
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1
    ? aspectRatio
    : 1.0;

  if (!Array.isArray(path) || path.length === 0) {
    return Array.from({ length: targetCount }, (_, i) => ({
      x: i / (targetCount - 1),
      y: 0.5
    }));
  }

  if (path.length === 1) {
    const only = path[0];
    return Array.from({ length: targetCount }, () => ({
      x: Math.max(0.0, Math.min(1.0, Number(only.x) || 0.5)),
      y: Math.max(0.05, Math.min(1.0, Number(only.y) || 0.5))
    }));
  }

  const pts = path.map((p) => ({
    x: Math.max(0.0, Math.min(1.0, Number(p.x) || 0)),
    y: Math.max(0.05, Math.min(1.0, Number(p.y) || 0.5))
  }));

  if (closed) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (Math.hypot((last.x - first.x) * safeAspect, last.y - first.y) > 1e-5) {
      pts.push({ ...first });
    }
  }

  const cumLen = [0];
  for (let i = 1; i < pts.length; i++) {
    const dx = (pts[i].x - pts[i - 1].x) * safeAspect;
    const dy = pts[i].y - pts[i - 1].y;
    cumLen.push(cumLen[i - 1] + Math.hypot(dx, dy));
  }

  const totalLen = cumLen[cumLen.length - 1];
  if (totalLen < 1e-6) {
    return Array.from({ length: targetCount }, () => ({ ...pts[0] }));
  }

  const result = [];
  const denom = closed ? targetCount : (targetCount - 1);

  for (let k = 0; k < targetCount; k++) {
    const targetDist = (k / denom) * totalLen;
    let segIdx = 0;
    while (segIdx < cumLen.length - 2 && cumLen[segIdx + 1] < targetDist) {
      segIdx++;
    }
    const segStart = cumLen[segIdx];
    const segEnd = cumLen[segIdx + 1];
    const segSpan = segEnd - segStart;
    const frac = segSpan > 1e-6 ? (targetDist - segStart) / segSpan : 0;
    const a = pts[segIdx];
    const b = pts[segIdx + 1];
    result.push({
      x: Math.max(0.0, Math.min(1.0, a.x + (b.x - a.x) * frac)),
      y: Math.max(0.05, Math.min(1.0, a.y + (b.y - a.y) * frac))
    });
  }

  return result;
}

/**
 * Samples a cubic Bezier curve defined by endpoints p0, p3 and control handles c1, c2.
 */
export function sampleCubicBezier(p0, c1, c2, p3, segments = 48) {
  const steps = Math.max(4, Math.floor(segments || 48));
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const mt3 = mt2 * mt;
    const t2 = t * t;
    const t3 = t2 * t;
    const x =
      mt3 * p0.x +
      3 * mt2 * t * c1.x +
      3 * mt * t2 * c2.x +
      t3 * p3.x;
    const y =
      mt3 * p0.y +
      3 * mt2 * t * c1.y +
      3 * mt * t2 * c2.y +
      t3 * p3.y;
    out.push({
      x: Math.max(0.0, Math.min(1.0, x)),
      y: Math.max(0.05, Math.min(1.0, y))
    });
  }
  return out;
}

/**
 * Generates a normalized geometric apex path for interactive shape drawing or presets.
 * Supported shapes: 'circle', 'arc', 'line', 'heart'.
 */
export function generateShapePath(shapeType, options = {}) {
  const {
    startX,
    startY,
    endX,
    endY,
    centerX,
    centerY,
    radiusX,
    radiusY,
    aspectRatio = 1.6,
    lockAspect = false,
    fromCenter = false,
    segments = 64
  } = options;

  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1
    ? aspectRatio
    : 1.6;
  const steps = Math.max(8, Math.floor(segments || 64));

  if (shapeType === 'line') {
    const x0 = Number.isFinite(startX) ? startX : 0.1;
    const y0 = Number.isFinite(startY) ? startY : 0.35;
    const x1 = Number.isFinite(endX) ? endX : 0.9;
    const y1 = Number.isFinite(endY) ? endY : 0.75;
    const out = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      out.push({
        x: Math.max(0.0, Math.min(1.0, x0 + (x1 - x0) * t)),
        y: Math.max(0.05, Math.min(1.0, y0 + (y1 - y0) * t))
      });
    }
    return out;
  }

  let cx;
  let cy;
  let rx;
  let ry;

  if (Number.isFinite(centerX) && Number.isFinite(centerY)) {
    cx = centerX;
    cy = centerY;
    rx = Number.isFinite(radiusX) ? Math.abs(radiusX) : 0.25;
    ry = Number.isFinite(radiusY) ? Math.abs(radiusY) : 0.25;
  } else {
    const x0 = Number.isFinite(startX) ? startX : 0.2;
    const y0 = Number.isFinite(startY) ? startY : 0.3;
    const x1 = Number.isFinite(endX) ? endX : 0.8;
    const y1 = Number.isFinite(endY) ? endY : 0.85;
    if (fromCenter) {
      cx = x0;
      cy = y0;
      rx = Math.abs(x1 - x0);
      ry = Math.abs(y1 - y0);
    } else {
      cx = (x0 + x1) * 0.5;
      cy = (y0 + y1) * 0.5;
      rx = Math.abs(x1 - x0) * 0.5;
      ry = Math.abs(y1 - y0) * 0.5;
    }
  }

  if (lockAspect) {
    const uniformR = Math.max(rx * safeAspect, ry);
    rx = uniformR / safeAspect;
    ry = uniformR;
  }

  rx = Math.max(0.02, rx);
  ry = Math.max(0.02, ry);

  const out = [];
  if (shapeType === 'circle') {
    for (let i = 0; i <= steps; i++) {
      // Start at top (PI/2) and sweep clockwise so firing order feels natural
      const theta = Math.PI * 0.5 - (i / steps) * Math.PI * 2;
      out.push({
        x: Math.max(0.0, Math.min(1.0, cx + rx * Math.cos(theta))),
        y: Math.max(0.05, Math.min(1.0, cy + ry * Math.sin(theta)))
      });
    }
    return out;
  }

  if (shapeType === 'arc') {
    // Upper semicircular arc sweeping left (PI) to right (0)
    for (let i = 0; i <= steps; i++) {
      const theta = Math.PI - (i / steps) * Math.PI;
      out.push({
        x: Math.max(0.0, Math.min(1.0, cx + rx * Math.cos(theta))),
        y: Math.max(0.05, Math.min(1.0, cy + ry * Math.sin(theta)))
      });
    }
    return out;
  }

  if (shapeType === 'heart') {
    // Classic parametric heart normalized to [-1, 1] range
    for (let i = 0; i <= steps; i++) {
      const theta = (i / steps) * Math.PI * 2;
      const hx = 16 * Math.pow(Math.sin(theta), 3) / 16;
      const hy = (
        13 * Math.cos(theta) -
        5 * Math.cos(2 * theta) -
        2 * Math.cos(3 * theta) -
        Math.cos(4 * theta)
      ) / 16;
      out.push({
        x: Math.max(0.0, Math.min(1.0, cx + rx * hx)),
        y: Math.max(0.05, Math.min(1.0, cy + ry * hy))
      });
    }
    return out;
  }

  return out;
}

/**
 * Applies a sampled apex path onto wave points while respecting mortar lock state.
 */
export function applyApexPathToWavePoints(
  apexPath,
  existingPoints = [],
  options = {}
) {
  const { mortarsLocked = true } = options;
  if (!Array.isArray(apexPath) || apexPath.length === 0) {
    return Array.isArray(existingPoints) ? existingPoints.map((p) => ({ ...p })) : [];
  }

  const count = apexPath.length;
  return apexPath.map((pt, i) => {
    const x = Math.max(0.0, Math.min(1.0, Number(pt.x) || 0));
    const y = Math.max(0.05, Math.min(1.0, Number(pt.y) || 0.5));
    const prev = Array.isArray(existingPoints) ? existingPoints[i] : null;
    const defaultLaunchX = count === 1 ? 0.5 : 0.10 + (i / (count - 1)) * 0.80;
    const launchX =
      mortarsLocked && prev && Number.isFinite(prev.launchX)
        ? Math.max(0.0, Math.min(1.0, prev.launchX))
        : Math.max(0.0, Math.min(1.0, defaultLaunchX));
    const angle = angleFromTrajectory(launchX, x, y);

    const out = {
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      launchX: Number(launchX.toFixed(3)),
      angle: Number(angle.toFixed(3))
    };

    if (prev && Number.isFinite(prev.delay)) {
      out.delay = prev.delay;
    }

    return out;
  });
}

/**
 * Applies one pass of endpoint-preserving Laplacian smoothing to existing wave points.
 */
export function smoothWavePoints(points, options = {}) {
  const {
    strength = 0.45,
    mortarsLocked = true
  } = options;
  if (!Array.isArray(points) || points.length < 3) {
    return Array.isArray(points) ? points.map((p) => ({ ...p })) : [];
  }

  const alpha = Math.max(0.0, Math.min(1.0, Number(strength) || 0.45));
  const smoothedApex = points.map((pt, i) => {
    if (i === 0 || i === points.length - 1) {
      return { x: pt.x, y: pt.y };
    }
    const prev = points[i - 1];
    const next = points[i + 1];
    const avgX = (prev.x + next.x) * 0.5;
    const avgY = (prev.y + next.y) * 0.5;
    return {
      x: pt.x + (avgX - pt.x) * alpha,
      y: pt.y + (avgY - pt.y) * alpha
    };
  });

  return applyApexPathToWavePoints(smoothedApex, points, { mortarsLocked });
}

function buildPodPositions(podCount, minX = 0.15, maxX = 0.85) {
  const count = Math.max(2, Math.floor(podCount || 3));
  const pods = [];
  for (let i = 0; i < count; i++) {
    const frac = count === 1 ? 0.5 : i / (count - 1);
    pods.push(minX + frac * (maxX - minX));
  }
  return pods;
}

/**
 * Rearranges ground launch positions (launchX) and recomputes firing angles
 * while leaving burst apex coordinates (x, y) completely untouched.
 * Modes: 'vertical' | 'spread' | 'single_point' | 'pods_2' | 'pods_3' | 'pods_5' | 'cross' | 'alternate_pods'
 */
export function applyLaunchFormation(points, mode, options = {}) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const {
    minX = 0.10,
    maxX = 0.90,
    originX = 0.5,
    podCount = 3
  } = options;

  const n = points.length;
  const safeMin = Math.max(0.0, Math.min(1.0, minX));
  const safeMax = Math.max(safeMin, Math.min(1.0, maxX));
  const resolvedPodCount =
    mode === 'pods_2'
      ? 2
      : mode === 'pods_3'
        ? 3
        : mode === 'pods_5'
          ? 5
          : podCount;
  const pods = buildPodPositions(
    resolvedPodCount,
    resolvedPodCount === 2 ? 0.22 : 0.15,
    resolvedPodCount === 2 ? 0.78 : 0.85
  );

  return points.map((pt, i) => {
    const x = Math.max(0.0, Math.min(1.0, Number(pt.x) || 0));
    const y = Math.max(0.05, Math.min(1.0, Number(pt.y) || 0.5));
    const t = n === 1 ? 0.5 : i / (n - 1);
    let launchX = pt.launchX !== undefined ? pt.launchX : x;

    switch (mode) {
      case 'vertical':
        launchX = x;
        break;
      case 'spread':
        launchX = safeMin + t * (safeMax - safeMin);
        break;
      case 'single_point':
        launchX = Math.max(0.0, Math.min(1.0, originX));
        break;
      case 'pods':
      case 'pods_2':
      case 'pods_3':
      case 'pods_5': {
        let nearest = pods[0];
        let bestDist = Math.abs(x - nearest);
        for (let p = 1; p < pods.length; p++) {
          const d = Math.abs(x - pods[p]);
          if (d < bestDist) {
            bestDist = d;
            nearest = pods[p];
          }
        }
        launchX = nearest;
        break;
      }
      case 'cross':
        launchX = safeMax - t * (safeMax - safeMin);
        break;
      case 'alternate_pods':
        launchX = pods[i % pods.length];
        break;
      default:
        break;
    }

    launchX = Math.max(0.0, Math.min(1.0, launchX));
    const angle = angleFromTrajectory(launchX, x, y);

    const out = {
      ...pt,
      x: Number(x.toFixed(3)),
      y: Number(y.toFixed(3)),
      launchX: Number(launchX.toFixed(3)),
      angle: Number(angle.toFixed(3))
    };
    return out;
  });
}

/**
 * Scales and shifts all mortar launchX positions into a new [targetMin, targetMax] span,
 * preserving relative spacing and keeping burst apexes (x, y) intact.
 */
export function scaleAndShiftLaunchSpan(points, targetMin, targetMax) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const nextMin = Math.max(0.0, Math.min(1.0, Number(targetMin) || 0));
  const nextMax = Math.max(nextMin, Math.min(1.0, Number(targetMax) || 0));

  const launches = points.map((p) => (
    Number.isFinite(p?.launchX) ? p.launchX : (Number.isFinite(p?.x) ? p.x : 0.5)
  ));
  const oldMin = Math.min(...launches);
  const oldMax = Math.max(...launches);
  const oldSpan = oldMax - oldMin;
  const nextCenter = (nextMin + nextMax) * 0.5;

  return points.map((pt, i) => {
    const x = Math.max(0.0, Math.min(1.0, Number(pt.x) || 0));
    const y = Math.max(0.05, Math.min(1.0, Number(pt.y) || 0.5));
    const rawLaunch = oldSpan > 1e-5
      ? nextMin + ((launches[i] - oldMin) / oldSpan) * (nextMax - nextMin)
      : nextCenter;
    const launchX = Math.max(0.0, Math.min(1.0, rawLaunch));
    const angle = angleFromTrajectory(launchX, x, y);

    return {
      ...pt,
      launchX: Number(launchX.toFixed(3)),
      angle: Number(angle.toFixed(3))
    };
  });
}

/**
 * Clamps all firing angles to [-maxAngleDeg, +maxAngleDeg] by pulling launchX closer to burst apex x.
 */
export function clampLaunchAngles(points, maxAngleDeg = 45) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const limitDeg = Math.max(5, Math.min(80, Number(maxAngleDeg) || 45));
  const limitRad = (limitDeg * Math.PI) / 180;

  return points.map((pt) => {
    const x = Math.max(0.0, Math.min(1.0, Number(pt.x) || 0));
    const y = Math.max(0.05, Math.min(1.0, Number(pt.y) || 0.5));
    const currentLaunchX = Number.isFinite(pt.launchX) ? pt.launchX : x;
    const currentAngle = angleFromTrajectory(currentLaunchX, x, y);

    if (Math.abs(currentAngle) <= limitRad + 1e-6) {
      return {
        ...pt,
        launchX: Number(currentLaunchX.toFixed(3)),
        angle: Number(currentAngle.toFixed(3))
      };
    }

    const clampedAngle = Math.sign(currentAngle) * limitRad;
    const nextLaunchX = launchXFromAngle(x, y, clampedAngle);
    const recomputedAngle = angleFromTrajectory(nextLaunchX, x, y);

    return {
      ...pt,
      launchX: Number(nextLaunchX.toFixed(3)),
      angle: Number(recomputedAngle.toFixed(3))
    };
  });
}

/**
 * Updates a mortar's launchX and mirrors its opposite-index counterpart across centerX.
 */
export function mirrorMortarPair(points, index, newLaunchX, centerX = 0.5) {
  if (!Array.isArray(points) || index < 0 || index >= points.length) {
    return;
  }

  const clampedLaunch = Math.max(0.0, Math.min(1.0, Number(newLaunchX) || 0));
  const pt = points[index];
  pt.launchX = Number(clampedLaunch.toFixed(3));
  pt.angle = Number(angleFromTrajectory(pt.launchX, pt.x, pt.y).toFixed(3));

  const mirrorIdx = points.length - 1 - index;
  if (mirrorIdx !== index && points[mirrorIdx]) {
    const mirrorPt = points[mirrorIdx];
    const mirroredLaunch = Math.max(0.0, Math.min(1.0, 2 * centerX - clampedLaunch));
    mirrorPt.launchX = Number(mirroredLaunch.toFixed(3));
    mirrorPt.angle = Number(angleFromTrajectory(mirrorPt.launchX, mirrorPt.x, mirrorPt.y).toFixed(3));
  }
}

function projectPointToSegment(px, py, ax, ay, bx, by, aspectRatio = 1.0) {
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1
    ? aspectRatio
    : 1.0;
  const pax = (px - ax) * safeAspect;
  const pay = py - ay;
  const bax = (bx - ax) * safeAspect;
  const bay = by - ay;
  const lenSq = bax * bax + bay * bay;

  let t = 0;
  if (lenSq > 1e-10) {
    t = Math.max(0.0, Math.min(1.0, (pax * bax + pay * bay) / lenSq));
  }

  const dx = pax - bax * t;
  const dy = pay - bay * t;
  return {
    dist: Math.hypot(dx, dy),
    t
  };
}

/**
 * Computes the aspect-compensated Euclidean distance from a point (px, py)
 * to the line segment (ax, ay) -> (bx, by).
 */
export function pointToSegmentDistance(
  px,
  py,
  ax,
  ay,
  bx,
  by,
  aspectRatio = 1.0
) {
  return projectPointToSegment(px, py, ax, ay, bx, by, aspectRatio).dist;
}

/**
 * Computes the quartic smooth falloff weight in [0, 1] for a distance inside brush radius.
 */
export function sculptBrushWeight(dist, radius) {
  if (!Number.isFinite(dist) || !Number.isFinite(radius) || radius <= 1e-6 || dist >= radius) {
    return 0;
  }
  const u = Math.max(0, dist / radius);
  const inv = 1 - u * u;
  return inv * inv;
}

/**
 * Softly sculpts wave burst apex heights along a brush stroke segment (prev -> brush)
 * using an aspect-compensated circular quartic falloff kernel.
 * Modes: 'attract_y' (default chalk sweep) | 'smooth' (local smoothing) | 'raise_lower'
 */
export function sculptWavePoints(points, brushOpts = {}) {
  if (!Array.isArray(points) || points.length === 0) {
    return [];
  }

  const {
    brushX = 0.5,
    brushY = 0.5,
    prevX = brushX,
    prevY = brushY,
    radius = 0.16,
    strength = 0.55,
    aspectRatio = 1.6,
    mode = 'attract_y',
    direction = 1,
    mortarsLocked = true
  } = brushOpts;

  const safeRadius = Math.max(0.02, Math.min(0.6, Number(radius) || 0.16));
  const safeStrength = Math.max(0.0, Math.min(1.0, Number(strength) || 0.55));
  const safeAspect = Number.isFinite(aspectRatio) && aspectRatio > 0.1
    ? aspectRatio
    : 1.6;
  const ax = Number.isFinite(prevX) ? prevX : brushX;
  const ay = Number.isFinite(prevY) ? prevY : brushY;
  const bx = Number.isFinite(brushX) ? brushX : ax;
  const by = Number.isFinite(brushY) ? brushY : ay;

  return points.map((pt, i) => {
    const x = Math.max(0.0, Math.min(1.0, Number(pt.x) || 0));
    const y = Math.max(0.05, Math.min(1.0, Number(pt.y) || 0.5));
    const proj = projectPointToSegment(x, y, ax, ay, bx, by, safeAspect);
    const w = sculptBrushWeight(proj.dist, safeRadius);

    if (w <= 0) {
      return { ...pt };
    }

    let nextY = y;
    if (mode === 'smooth') {
      const prevNeighbor = points[Math.max(0, i - 1)];
      const nextNeighbor = points[Math.min(points.length - 1, i + 1)];
      const avgY = ((Number(prevNeighbor?.y) || y) + (Number(nextNeighbor?.y) || y)) * 0.5;
      nextY = y + (avgY - y) * w * safeStrength;
    } else if (mode === 'raise_lower') {
      const dir = direction < 0 ? -1 : 1;
      nextY = y + dir * w * safeStrength * 0.12;
    } else {
      const targetY = Math.max(0.05, Math.min(1.0, ay + (by - ay) * proj.t));
      nextY = y + (targetY - y) * w * safeStrength;
    }

    nextY = Math.max(0.05, Math.min(1.0, nextY));
    const nextX = x;
    const prevLaunchX = Number.isFinite(pt.launchX) ? pt.launchX : nextX;
    const launchX = mortarsLocked
      ? Math.max(0.0, Math.min(1.0, prevLaunchX))
      : nextX;
    const angle = mortarsLocked
      ? angleFromTrajectory(launchX, nextX, nextY)
      : 0.0;

    return {
      ...pt,
      x: Number(nextX.toFixed(3)),
      y: Number(nextY.toFixed(3)),
      launchX: Number(launchX.toFixed(3)),
      angle: Number(angle.toFixed(3))
    };
  });
}
