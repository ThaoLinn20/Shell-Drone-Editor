import { describe, expect, it } from 'vitest';
import {
  DEFAULT_WAVE_POINTS,
  evaluateWaveCurve,
  sanitizeWavePoints,
  angleFromTrajectory,
  launchXFromAngle,
  resampleWavePoints,
  generateWavePreset,
  smoothPathChaikin,
  resamplePathArcLength,
  sampleCubicBezier,
  generateShapePath,
  applyApexPathToWavePoints,
  smoothWavePoints,
  applyLaunchFormation,
  scaleAndShiftLaunchSpan,
  clampLaunchAngles,
  mirrorMortarPair,
  pointToSegmentDistance,
  sculptBrushWeight,
  sculptWavePoints
} from '../../src/utils/SplineMath.js';

describe('SplineMath', () => {
  it('falls back to default points when given empty or null array', () => {
    const points = sanitizeWavePoints(null);
    expect(points.length).toBe(3);
    expect(points[0].x).toBe(0.0);
    expect(points[points.length - 1].x).toBe(1.0);
  });

  it('clamps points and guarantees sorted X order from 0 to 1', () => {
    const input = [
      { x: 0.8, y: 1.5, angle: 0.1 },
      { x: 0.2, y: -0.5, angle: -0.2 }
    ];
    const sanitized = sanitizeWavePoints(input);
    expect(sanitized[0].x).toBe(0.2);
    expect(sanitized.at(-1).x).toBe(0.8);
    for (let i = 1; i < sanitized.length; i++) {
      expect(sanitized[i].x).toBeGreaterThanOrEqual(sanitized[i - 1].x);
      expect(sanitized[i].y).toBeGreaterThanOrEqual(0.05);
      expect(sanitized[i].y).toBeLessThanOrEqual(1.0);
    }
  });

  it('smoothly interpolates height Y and angle across parameter t in [0, 1]', () => {
    const points = [
      { x: 0.0, y: 0.2, angle: 0.3 },
      { x: 0.5, y: 0.9, angle: 0.0 },
      { x: 1.0, y: 0.2, angle: -0.3 }
    ];

    const atStart = evaluateWaveCurve(points, 0.0);
    expect(atStart.x).toBe(0.0);
    expect(atStart.y).toBeCloseTo(0.2, 2);
    expect(atStart.angle).toBeCloseTo(0.3, 2);

    const atPeak = evaluateWaveCurve(points, 0.5);
    expect(atPeak.x).toBe(0.5);
    expect(atPeak.y).toBeCloseTo(0.9, 2);
    expect(atPeak.angle).toBeCloseTo(0.0, 2);

    const atEnd = evaluateWaveCurve(points, 1.0);
    expect(atEnd.x).toBe(1.0);
    expect(atEnd.y).toBeCloseTo(0.2, 2);
    expect(atEnd.angle).toBeCloseTo(-0.3, 2);

    // Continuous and bounded intermediate points
    for (let t = 0.05; t < 1.0; t += 0.05) {
      const res = evaluateWaveCurve(points, t);
      expect(res.y).toBeGreaterThanOrEqual(0.05);
      expect(res.y).toBeLessThanOrEqual(1.0);
    }
  });

  it('calculates reciprocal angle and launchX from dual-node trajectory', () => {
    // Firing straight up from center: launchX = 0.5, burstX = 0.5, burstY = 0.8 -> angle = 0
    const angleCenter = angleFromTrajectory(0.5, 0.5, 0.8);
    expect(angleCenter).toBeCloseTo(0.0, 3);
    expect(launchXFromAngle(0.5, 0.8, 0.0)).toBeCloseTo(0.5, 3);

    // Tilted right: launchX = 0.2, burstX = 0.6 -> angle > 0
    const angleRight = angleFromTrajectory(0.2, 0.6, 0.8);
    expect(angleRight).toBeGreaterThan(0.0);

    // Tilted left: launchX = 0.8, burstX = 0.3 -> angle < 0
    const angleLeft = angleFromTrajectory(0.8, 0.3, 0.8);
    expect(angleLeft).toBeLessThan(0.0);
  });

  it('resamples wave points to exact targetCount with 1-to-1 shell mapping', () => {
    const raw = [
      { x: 0.0, y: 0.3, angle: 0.1 },
      { x: 1.0, y: 0.8, angle: -0.1 }
    ];
    const resampled8 = resampleWavePoints(raw, 8);
    expect(resampled8.length).toBe(8);
    expect(resampled8[0].x).toBe(0.0);
    expect(resampled8[7].x).toBe(1.0);
    resampled8.forEach((p) => {
      expect(p.launchX).toBeDefined();
      expect(p.y).toBeGreaterThanOrEqual(0.05);
    });
  });

  it('generates wave presets matching exact shell count', () => {
    const vShape = generateWavePreset('v_shape', 6);
    expect(vShape.length).toBe(6);
    // Outer ends should be higher than center
    expect(vShape[0].y).toBeGreaterThan(vShape[2].y);
    expect(vShape[5].y).toBeGreaterThan(vShape[3].y);

    const crissCross = generateWavePreset('criss_cross', 10);
    expect(crissCross.length).toBe(10);
    // Left shells fire from right, right shells fire from left
    expect(crissCross[0].launchX).toBeCloseTo(1.0, 1);
    expect(crissCross[9].launchX).toBeCloseTo(0.0, 1);
  });

  it('never inserts or prepends extra shells when first or last point X is adjusted', () => {
    const raw = [
      { x: 0.05, y: 0.4, launchX: 0.1, angle: 0.2 },
      { x: 0.50, y: 0.9, launchX: 0.5, angle: 0.0 },
      { x: 0.95, y: 0.4, launchX: 0.9, angle: -0.2 }
    ];
    const sanitized = sanitizeWavePoints(raw);
    expect(sanitized.length).toBe(3);
    expect(sanitized[0].x).toBe(0.05);
    expect(sanitized[2].x).toBe(0.95);
  });

  it('preserves explicit firing order in resampleWavePoints when count matches even with crossed X', () => {
    const crossed = [
      { x: 0.2, y: 0.5, launchX: 0.2, angle: 0.0 },
      { x: 0.8, y: 0.7, launchX: 0.8, angle: 0.0 },
      { x: 0.4, y: 0.6, launchX: 0.4, angle: 0.0 }
    ];
    const res = resampleWavePoints(crossed, 3);
    expect(res.map((p) => p.x)).toEqual([
      0.2,
      0.8,
      0.4
    ]);
  });

  it('generates aspect-compensated circle preset and preserves non-monotonic order in evaluateWaveCurve', () => {
    const circle = generateWavePreset('circle', 12);
    expect(circle.length).toBe(12);
    // Circle sweeps clockwise from top: first point near top center, mid point near bottom center
    expect(circle[0].x).toBeCloseTo(0.5, 1);
    expect(circle[0].y).toBeGreaterThan(0.75);
    expect(circle[6].y).toBeLessThan(0.35);

    // evaluateWaveCurve must preserve closed non-monotonic order instead of sorting by X
    const evalTop = evaluateWaveCurve(circle, 0);
    const evalMid = evaluateWaveCurve(circle, 0.5);
    expect(evalTop.y).toBeGreaterThan(0.75);
    expect(evalMid.y).toBeLessThan(0.4);
  });

  it('smooths jagged freehand stroke with Chaikin and resamples evenly by arc-length', () => {
    const jagged = [
      { x: 0.1, y: 0.3 },
      { x: 0.3, y: 0.8 },
      { x: 0.5, y: 0.35 },
      { x: 0.7, y: 0.85 },
      { x: 0.9, y: 0.3 }
    ];
    const smoothed = smoothPathChaikin(jagged, 2, false);
    expect(smoothed.length).toBeGreaterThan(jagged.length);
    expect(smoothed[0]).toEqual({ x: 0.1, y: 0.3 });
    expect(smoothed[smoothed.length - 1]).toEqual({ x: 0.9, y: 0.3 });

    const resampled = resamplePathArcLength(smoothed, 10, {
      closed: false,
      aspectRatio: 1.5
    });
    expect(resampled.length).toBe(10);
    expect(resampled[0].x).toBeCloseTo(0.1, 2);
    expect(resampled[9].x).toBeCloseTo(0.9, 2);
  });

  it('samples cubic Bezier curve and preserves mortar positions when mortarsLocked is true', () => {
    const dense = sampleCubicBezier(
      { x: 0.1, y: 0.3 },
      { x: 0.3, y: 0.9 },
      { x: 0.7, y: 0.9 },
      { x: 0.9, y: 0.3 },
      32
    );
    expect(dense[0]).toEqual({ x: 0.1, y: 0.3 });
    expect(dense[dense.length - 1]).toEqual({ x: 0.9, y: 0.3 });

    const existing = [
      { x: 0.1, y: 0.3, launchX: 0.2, angle: 0 },
      { x: 0.5, y: 0.3, launchX: 0.5, angle: 0 },
      { x: 0.9, y: 0.3, launchX: 0.8, angle: 0 }
    ];
    const sampled = resamplePathArcLength(dense, 3, { closed: false });
    const updated = applyApexPathToWavePoints(sampled, existing, { mortarsLocked: true });
    expect(updated[0].launchX).toBe(0.2);
    expect(updated[1].launchX).toBe(0.5);
    expect(updated[2].launchX).toBe(0.8);
    expect(updated[1].y).toBeGreaterThan(0.65);
  });

  it('smoothWavePoints softens interior spikes while keeping endpoints pinned', () => {
    const spiky = [
      { x: 0.1, y: 0.4, launchX: 0.1, angle: 0 },
      { x: 0.5, y: 0.95, launchX: 0.5, angle: 0 },
      { x: 0.9, y: 0.4, launchX: 0.9, angle: 0 }
    ];
    const smoothed = smoothWavePoints(spiky, { strength: 0.5, mortarsLocked: true });
    expect(smoothed[0].y).toBe(0.4);
    expect(smoothed[2].y).toBe(0.4);
    expect(smoothed[1].y).toBeLessThan(0.95);
    expect(smoothed[1].y).toBeGreaterThan(0.4);
  });

  it('generates bounded geometric shapes for circle, arc, line, and heart', () => {
    for (const shape of ['circle', 'arc', 'line', 'heart']) {
      const path = generateShapePath(shape, {
        startX: 0.2,
        startY: 0.3,
        endX: 0.8,
        endY: 0.85,
        aspectRatio: 1.6,
        lockAspect: true
      });
      expect(path.length).toBeGreaterThan(8);
      path.forEach((pt) => {
        expect(pt.x).toBeGreaterThanOrEqual(0);
        expect(pt.x).toBeLessThanOrEqual(1);
        expect(pt.y).toBeGreaterThanOrEqual(0.05);
        expect(pt.y).toBeLessThanOrEqual(1);
      });
    }
  });

  it('applyLaunchFormation rearranges launchX across all modes without altering apex (x, y)', () => {
    const base = generateWavePreset('arch', 6);
    const origApex = base.map((p) => ({ x: p.x, y: p.y }));

    const vertical = applyLaunchFormation(base, 'vertical');
    vertical.forEach((pt, i) => {
      expect(pt.x).toBe(origApex[i].x);
      expect(pt.y).toBe(origApex[i].y);
      expect(pt.launchX).toBeCloseTo(pt.x, 2);
      expect(pt.angle).toBeCloseTo(0, 2);
    });

    const singleFan = applyLaunchFormation(base, 'single_point', { originX: 0.5 });
    singleFan.forEach((pt, i) => {
      expect(pt.x).toBe(origApex[i].x);
      expect(pt.launchX).toBe(0.5);
    });

    const pods3 = applyLaunchFormation(base, 'pods_3');
    const uniquePods = new Set(pods3.map((p) => p.launchX));
    expect(uniquePods.size).toBeLessThanOrEqual(3);

    const crossed = applyLaunchFormation(base, 'cross', { minX: 0.1, maxX: 0.9 });
    expect(crossed[0].launchX).toBeCloseTo(0.9, 2);
    expect(crossed[5].launchX).toBeCloseTo(0.1, 2);
  });

  it('scaleAndShiftLaunchSpan compresses and shifts rack span including single-point hubs', () => {
    const base = generateWavePreset('arch', 5);
    const squeezed = scaleAndShiftLaunchSpan(base, 0.3, 0.7);
    expect(squeezed[0].launchX).toBeCloseTo(0.3, 2);
    expect(squeezed[4].launchX).toBeCloseTo(0.7, 2);

    const hub = applyLaunchFormation(base, 'single_point', { originX: 0.5 });
    const shiftedHub = scaleAndShiftLaunchSpan(hub, 0.25, 0.25);
    shiftedHub.forEach((pt) => {
      expect(pt.launchX).toBeCloseTo(0.25, 2);
    });
  });

  it('clampLaunchAngles pulls steep trajectories back within maxAngleDeg', () => {
    const steep = [
      { x: 0.0, y: 0.2, launchX: 0.9, angle: angleFromTrajectory(0.9, 0.0, 0.2) },
      { x: 0.5, y: 0.8, launchX: 0.5, angle: 0 }
    ];
    const clamped = clampLaunchAngles(steep, 45);
    const deg0 = Math.abs((clamped[0].angle * 180) / Math.PI);
    expect(deg0).toBeLessThanOrEqual(45.5);
    expect(clamped[0].launchX).toBeLessThan(0.9);
    expect(clamped[1].launchX).toBe(0.5);
  });

  it('mirrorMortarPair mirrors opposite-index launchX across center', () => {
    const pts = generateWavePreset('arch', 5);
    mirrorMortarPair(pts, 0, 0.2, 0.5);
    expect(pts[0].launchX).toBeCloseTo(0.2, 2);
    expect(pts[4].launchX).toBeCloseTo(0.8, 2);
  });

  it('pointToSegmentDistance handles interior projection, endpoints, and degenerate segments', () => {
    expect(pointToSegmentDistance(0.5, 0.7, 0.2, 0.5, 0.8, 0.5, 1.0)).toBeCloseTo(0.2, 4);
    expect(pointToSegmentDistance(0.0, 0.5, 0.2, 0.5, 0.8, 0.5, 1.0)).toBeCloseTo(0.2, 4);
    expect(pointToSegmentDistance(0.5, 0.8, 0.5, 0.5, 0.5, 0.5, 1.0)).toBeCloseTo(0.3, 4);
    expect(sculptBrushWeight(0, 0.2)).toBe(1);
    expect(sculptBrushWeight(0.1, 0.2)).toBeGreaterThan(0);
    expect(sculptBrushWeight(0.1, 0.2)).toBeLessThan(1);
    expect(sculptBrushWeight(0.2, 0.2)).toBe(0);
    expect(sculptBrushWeight(0.3, 0.2)).toBe(0);
  });

  it('sculptWavePoints raises and lowers intermediate apexes on fast sweeps and respects bounds and mortar lock', () => {
    const flat = [
      { x: 0.1, y: 0.4, launchX: 0.1, angle: 0 },
      { x: 0.3, y: 0.4, launchX: 0.3, angle: 0 },
      { x: 0.5, y: 0.4, launchX: 0.5, angle: 0 },
      { x: 0.7, y: 0.4, launchX: 0.7, angle: 0 },
      { x: 0.9, y: 0.4, launchX: 0.9, angle: 0 }
    ];

    // Fast horizontal sweep from x=0.2 to x=0.8 at y=0.85 should raise middle peaks 1, 2, 3
    const raised = sculptWavePoints(flat, {
      prevX: 0.2,
      prevY: 0.85,
      brushX: 0.8,
      brushY: 0.85,
      radius: 0.5,
      strength: 0.6,
      aspectRatio: 1.5,
      mode: 'attract_y',
      mortarsLocked: true
    });
    expect(raised[1].y).toBeGreaterThan(0.4);
    expect(raised[2].y).toBeGreaterThan(0.4);
    expect(raised[3].y).toBeGreaterThan(0.4);
    expect(raised[2].launchX).toBe(0.5);

    // Clamping lower bound [0.05, 1.0]
    const lowered = sculptWavePoints(flat, {
      prevX: 0.5,
      prevY: 0.0,
      brushX: 0.5,
      brushY: 0.0,
      radius: 0.5,
      strength: 1.0,
      aspectRatio: 1.0,
      mode: 'attract_y',
      mortarsLocked: false
    });
    expect(lowered[2].y).toBeGreaterThanOrEqual(0.05);
    expect(lowered[2].y).toBeLessThan(0.4);
    expect(lowered[2].launchX).toBe(0.5);
    expect(lowered[2].angle).toBe(0);

    // Local smooth mode softens an interior spike inside radius
    const spiky = [
      { x: 0.2, y: 0.3, launchX: 0.2, angle: 0 },
      { x: 0.5, y: 0.95, launchX: 0.5, angle: 0 },
      { x: 0.8, y: 0.3, launchX: 0.8, angle: 0 }
    ];
    const smoothed = sculptWavePoints(spiky, {
      brushX: 0.5,
      brushY: 0.95,
      radius: 0.2,
      strength: 0.6,
      aspectRatio: 1.0,
      mode: 'smooth',
      mortarsLocked: true
    });
    expect(smoothed[1].y).toBeLessThan(0.95);
    expect(smoothed[1].y).toBeGreaterThan(0.3);
  });
});
