import {
  describe,
  it,
  expect
} from 'vitest';
import {
  MAX_NESTED_STAGES,
  COLOR_HARMONY_PALETTES,
  applyColorHarmonyToStages,
  applyStageColorGradient,
  computeStageScrubFactor,
  VIEW_PRESETS,
  resolveStagePreviewPointCount,
  resolveStagePointColor,
  sampleStagePoints,
  sampleAllNestedStages,
  projectPoint3D
} from '../../../../src/ui/modals/nestedStage/NestedStagePointSampler.js';
import en from '../../../../src/config/lang/en.js';
import vi from '../../../../src/config/lang/vi.js';
import ja from '../../../../src/config/lang/ja.js';
import zh from '../../../../src/config/lang/zh.js';

describe('NestedStagePointSampler', () => {
  it('scales preview point count proportionally and bounds safely', () => {
    expect(resolveStagePreviewPointCount({ particleCountMultiplier: 1.0 })).toBe(160);
    expect(resolveStagePreviewPointCount({ particleCountMultiplier: 0.5 })).toBe(80);
    expect(resolveStagePreviewPointCount({ particleCountMultiplier: 0.05 })).toBe(48);
    expect(resolveStagePreviewPointCount({ particleCountMultiplier: 10.0 })).toBe(360);
  });

  it('resolves single color and multi-color palettes', () => {
    expect(resolveStagePointColor({ color: '#00e5ff' }, 0)).toBe('#00e5ff');
    expect(
      resolveStagePointColor(
        {
          color: '#ff0000',
          colors: ['#111111', '#222222']
        },
        3
      )
    ).toBe('#222222');
  });

  it('samples static 3D points for nested stages using BurstShapeGenerator', () => {
    const stages = [
      {
        shapeType: 'sphere',
        color: '#ff3333',
        scale: 1.2,
        particleCountMultiplier: 0.5
      },
      {
        shapeType: 'ring',
        color: '#00e5ff',
        scale: 0.6
      },
      {
        shapeType: 'heart',
        color: '#ff66cc',
        scale: 0.9
      },
      {
        shapeType: 'text_word',
        textWord: 'HI',
        color: '#ffd700',
        scale: 1.0
      }
    ];

    const sampled = sampleAllNestedStages(stages);
    expect(sampled.length).toBe(4);
    expect(sampled[0].points.length).toBe(80);
    expect(sampled[0].scale).toBe(1.2);
    expect(sampled[0].points[0].color).toBe('#ff3333');
    expect(sampled[0].maxRadius).toBeGreaterThan(0.8);
    expect(sampled[1].maxRadius).toBeLessThan(sampled[0].maxRadius);
    expect(sampled[2].points.length).toBe(160);
    expect(sampled[3].points.length).toBe(160);
  });

  it('projects 3D points deterministically for front, top, and iso views', () => {
    const center = { cx: 200, cy: 150 };
    const front = projectPoint3D(
      { x: 1, y: 0, z: 0 },
      { ...VIEW_PRESETS.front, pixelsPerUnit: 100 },
      center
    );
    expect(front.sx).toBeCloseTo(300, 1);
    expect(front.sy).toBeCloseTo(150, 1);

    const top = projectPoint3D(
      { x: 0, y: 0, z: 1 },
      { ...VIEW_PRESETS.top, pixelsPerUnit: 100 },
      center
    );
    expect(top.sy).toBeGreaterThan(center.cy);

    const single = sampleStagePoints({ shapeType: 'star', scale: 1.0, color: '#ffffff' }, 2);
    expect(single.stageIndex).toBe(2);
    expect(single.shapeType).toBe('star');
  });

  it('applies per-stage offset, Euler rotation, and axis scale via shared BurstShapeGenerator math', () => {
    const base = sampleStagePoints({
      shapeType: 'ring',
      scale: 1.0,
      color: '#00e5ff'
    }, 0);
    const transformed = sampleStagePoints({
      shapeType: 'ring',
      scale: 1.0,
      color: '#00e5ff',
      offsetX: 1.2,
      offsetY: -0.5,
      offsetZ: 0.3,
      scaleX: 1.8,
      scaleY: 0.5,
      rotZ: 45
    }, 1);

    expect(transformed.center).toEqual({
      x: 1.2,
      y: -0.5,
      z: 0.3
    });
    expect(transformed.transform.rotZ).toBe(45);
    expect(transformed.transform.scaleX).toBe(1.8);
    expect(transformed.maxRadius).toBeGreaterThan(base.maxRadius * 1.4);

    // Average point position should center around (offsetX, offsetY, offsetZ)
    const avgX = transformed.points.reduce((acc, p) => acc + p.x, 0) / transformed.points.length;
    const avgY = transformed.points.reduce((acc, p) => acc + p.y, 0) / transformed.points.length;
    expect(avgX).toBeCloseTo(1.2, 1);
    expect(avgY).toBeCloseTo(-0.5, 1);
  });

  it('computes delay scrub bloom factor and applies color harmony across up to 8 stages', () => {
    expect(MAX_NESTED_STAGES).toBe(8);
    expect(computeStageScrubFactor(0.5, null)).toBe(1.0);
    expect(computeStageScrubFactor(0.5, 0.2)).toBe(0);
    expect(computeStageScrubFactor(0.5, 0.5)).toBeCloseTo(0.18, 2);
    expect(computeStageScrubFactor(0.5, 0.9)).toBe(1.0);

    const stages = Array.from({ length: 8 }, () => ({ color: '#000000' }));
    expect(applyColorHarmonyToStages(stages, 'rainbow')).toBe(true);
    expect(stages[0].color).toBe(COLOR_HARMONY_PALETTES.find((p) => p.key === 'rainbow').colors[0]);
    expect(stages[7].color).toBe(COLOR_HARMONY_PALETTES.find((p) => p.key === 'rainbow').colors[7]);
    expect(applyColorHarmonyToStages(stages, 'unknown')).toBe(false);
  });

  it('blends intermediate stage colors smoothly from Stage 1 to Last Stage', () => {
    expect(applyStageColorGradient([{ color: '#ff0000' }, { color: '#0000ff' }])).toBe(false);

    const stages = [
      { color: '#ff0000' },
      { color: '#000000' },
      { color: '#000000' },
      { color: '#000000' },
      { color: '#00ff00' }
    ];
    expect(applyStageColorGradient(stages)).toBe(true);
    // Endpoints stay untouched
    expect(stages[0].color).toBe('#ff0000');
    expect(stages[4].color).toBe('#00ff00');
    // Midpoint between Red (0 deg) and Green (120 deg) in HSL is Yellow (#ffff00)
    expect(stages[2].color).toBe('#ffff00');
    expect(stages[1].color).not.toBe('#000000');
    expect(stages[3].color).not.toBe('#000000');

    // Blending chromatic cyan into white preserves cyan hue instead of turning muddy
    const cyanToWhite = [
      { color: '#00ffff' },
      { color: '#111111' },
      { color: '#ffffff' }
    ];
    expect(applyStageColorGradient(cyanToWhite)).toBe(true);
    expect(cyanToWhite[1].color).toMatch(/^#[0-9a-f]{6}$/);
    const midR = parseInt(cyanToWhite[1].color.slice(1, 3), 16);
    const midG = parseInt(cyanToWhite[1].color.slice(3, 5), 16);
    const midB = parseInt(cyanToWhite[1].color.slice(5, 7), 16);
    expect(midG).toBe(midB);
    expect(midG).toBeGreaterThan(midR);
  });

  it('provides complete nestedPreview translations across en, vi, ja, zh without parentheses', () => {
    const keys = [
      'expandTooltip',
      'modalTitle',
      'modalSubtitle',
      'front',
      'top',
      'iso',
      'allStages',
      'activeOnly',
      'toggleVisibility',
      'reset',
      'resetView',
      'resetShape',
      'resetShapeTooltip',
      'stageGeometry',
      'offset',
      'rotation',
      'axisScale',
      'playDelay',
      'pauseDelay',
      'staticAll',
      'staticAllTooltip',
      'colorHarmony',
      'blendStageColors',
      'hint'
    ];
    for (const pack of [en, vi, ja, zh]) {
      const section = pack.editor.inspector.nestedPreview;
      expect(section).toBeDefined();
      for (const k of keys) {
        expect(typeof section[k]).toBe('string');
        expect(section[k].length).toBeGreaterThan(0);
        expect(section[k]).not.toMatch(/[()]/);
      }
      for (const pal of COLOR_HARMONY_PALETTES) {
        expect(typeof section.palettes[pal.key]).toBe('string');
        expect(section.palettes[pal.key]).not.toMatch(/[()]/);
      }
    }
  });
});
