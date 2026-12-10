import { describe, it, expect } from 'vitest';
import {
  normalizeAngleDeg,
  computeStageArrangementPatches
} from '../../../../src/ui/modals/nestedStage/NestedStageArrangement.js';

describe('NestedStageArrangement', () => {
  it('normalizes angles into (-180, 180] without negative zero or NaN', () => {
    expect(normalizeAngleDeg(0)).toBe(0);
    expect(Object.is(normalizeAngleDeg(-0), -0)).toBe(false);
    expect(normalizeAngleDeg(180)).toBe(180);
    expect(normalizeAngleDeg(-180)).toBe(180);
    expect(normalizeAngleDeg(270)).toBe(-90);
    expect(normalizeAngleDeg(360)).toBe(0);
    expect(normalizeAngleDeg(Number.NaN)).toBe(0);
  });

  it('aligns all stages coaxially without mutating inputs or touching scale', () => {
    const stages = [
      { shapeType: 'ring', color: '#ff0000', scale: 1.1, offsetX: 0.5, rotY: 45 },
      { shapeType: 'ring', color: '#00e5ff', scale: 0.7, offsetY: -0.4, rotX: 30 }
    ];
    const patches = computeStageArrangementPatches(stages, 'coaxial');
    expect(patches).toHaveLength(2);
    expect(patches[0].patch).toEqual({
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0
    });
    expect(patches[1].patch).toEqual({
      offsetX: 0,
      offsetY: 0,
      offsetZ: 0,
      rotX: 0,
      rotY: 0,
      rotZ: 0
    });
    expect(patches[0].patch.scale).toBeUndefined();
    expect(stages[0].offsetX).toBe(0.5);
  });

  it('computes perpendicular planes for orthogonal mode across N = 2, 3, and 4', () => {
    const two = computeStageArrangementPatches(
      [{ shapeType: 'ring' }, { shapeType: 'ring' }],
      'orthogonal'
    );
    expect(two.map((p) => [p.patch.rotX, p.patch.rotY, p.patch.rotZ])).toEqual([
      [0, 0, 0],
      [0, 90, 0]
    ]);

    const three = computeStageArrangementPatches(
      [{ shapeType: 'ring' }, { shapeType: 'ring' }, { shapeType: 'ring' }],
      'orthogonal'
    );
    expect(three.map((p) => [p.patch.rotX, p.patch.rotY, p.patch.rotZ])).toEqual([
      [0, 0, 0],
      [0, 90, 0],
      [90, 0, 0]
    ]);

    const four = computeStageArrangementPatches(
      Array.from({ length: 4 }, () => ({ shapeType: 'ring' })),
      'orthogonal'
    );
    expect(four.map((p) => p.patch.rotY)).toEqual([0, 45, 90, 135]);
  });

  it('uses 180 deg sweep for closed rings and 360 deg sweep for half-flash arcs in radialFan', () => {
    const closedRings = computeStageArrangementPatches(
      Array.from({ length: 4 }, () => ({ shapeType: 'ring' })),
      'radialFan'
    );
    expect(closedRings.map((p) => p.patch.rotY)).toEqual([0, 45, 90, 135]);

    const halfArcs = computeStageArrangementPatches(
      Array.from({ length: 4 }, () => ({ shapeType: 'half-flash' })),
      'radialFan'
    );
    expect(halfArcs.map((p) => p.patch.rotY)).toEqual([0, 90, 180, -90]);
  });

  it('pairs opposing arcs cleanly in-plane around Z axis', () => {
    const pair = computeStageArrangementPatches(
      [{ shapeType: 'half-flash' }, { shapeType: 'half-flash' }],
      'opposing'
    );
    expect(pair.map((p) => p.patch.rotZ)).toEqual([0, 180]);

    const quad = computeStageArrangementPatches(
      Array.from({ length: 4 }, () => ({ shapeType: 'half-flash' })),
      'opposing'
    );
    expect(quad.map((p) => p.patch.rotZ)).toEqual([0, 90, 180, -90]);
  });

  it('stacks stages evenly along vertical Y axis in axisStack', () => {
    const three = computeStageArrangementPatches(
      Array.from({ length: 3 }, () => ({ shapeType: 'ring' })),
      'axisStack'
    );
    expect(three.map((p) => p.patch.offsetY)).toEqual([0.55, 0, -0.55]);
    expect(three.every((p) => p.patch.offsetX === 0 && p.patch.offsetZ === 0)).toBe(true);
  });

  it('steps scale linearly from 1.0 down to 0.35 in concentric mode', () => {
    const eight = computeStageArrangementPatches(
      Array.from({ length: 8 }, () => ({ shapeType: 'sphere' })),
      'concentric'
    );
    expect(eight[0].patch.scale).toBe(1);
    expect(eight[7].patch.scale).toBe(0.35);
    for (let i = 1; i < eight.length; i += 1) {
      expect(eight[i].patch.scale).toBeLessThanOrEqual(eight[i - 1].patch.scale);
      expect(eight[i].patch.scaleX).toBe(1);
    }
  });

  it('handles single stage and empty input safely', () => {
    expect(computeStageArrangementPatches([], 'orthogonal')).toEqual([]);
    const single = computeStageArrangementPatches([{ shapeType: 'ring' }], 'opposing');
    expect(single).toHaveLength(1);
    expect(single[0].patch.rotZ).toBe(0);
  });
});
