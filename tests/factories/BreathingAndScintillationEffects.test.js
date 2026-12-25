import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { BurstEffectProcessor } from '../../src/factories/BurstEffectProcessor.js';
import { BurstParticleFactory } from '../../src/factories/BurstParticleFactory.js';
import { ShellPresetFactory } from '../../src/factories/ShellPresetFactory.js';
import { TIMED_EFFECT_TAGS, PRESET_TEMPLATES } from '../../src/factories/FireworkCompositionHelper.js';
import { EFFECT_PREVIEW_METADATA, getEffectPreview, PREVIEW_CATEGORIES } from '../../src/config/effectPreviews.js';

describe('Breathing Pulse & Diamond Scintillation Active Effects', () => {
  it('should register both tags in TIMED_EFFECT_TAGS and PRESET_TEMPLATES', () => {
    expect(TIMED_EFFECT_TAGS).toContain('breathing-pulse');
    expect(TIMED_EFFECT_TAGS).toContain('diamond-scintillation');

    expect(PRESET_TEMPLATES.strobe_breathing_pulse).toBeDefined();
    expect(PRESET_TEMPLATES.strobe_breathing_pulse.effects).toContain('breathing-pulse');

    expect(PRESET_TEMPLATES.glitter_diamond_scintillation).toBeDefined();
    expect(PRESET_TEMPLATES.glitter_diamond_scintillation.effects).toContain('diamond-scintillation');
  });

  it('should resolve active effect flags in BurstParticleFactory', () => {
    const flagsBreathing = BurstParticleFactory.resolveActiveEffectFlags({
      effects: ['breathing-pulse']
    });
    expect(flagsBreathing.hasBreathingPulse).toBe(true);
    expect(flagsBreathing.hasDiamondScintillation).toBe(false);

    const flagsScintillation = BurstParticleFactory.resolveActiveEffectFlags({
      effects: ['diamond-scintillation']
    });
    expect(flagsScintillation.hasDiamondScintillation).toBe(true);
    expect(flagsScintillation.hasBreathingPulse).toBe(false);
  });

  it('should instantiate clean presets in ShellPresetFactory with no smoke', () => {
    const factory = new ShellPresetFactory();

    const pBreath = factory.createPresetByKey('strobe_breathing_pulse');
    expect(pBreath).toBeDefined();
    expect(pBreath.shellType).toBe('strobe_breathing_pulse');
    expect(pBreath.effects).toContain('breathing-pulse');
    expect(pBreath.burstSmoke).toBe(false);
    expect(pBreath.noSmoke).toBe(true);

    const pDiamond = factory.createPresetByKey('glitter_diamond_scintillation');
    expect(pDiamond).toBeDefined();
    expect(pDiamond.shellType).toBe('glitter_diamond_scintillation');
    expect(pDiamond.effects).toContain('diamond-scintillation');
    expect(pDiamond.burstSmoke).toBe(false);
    expect(pDiamond.noSmoke).toBe(true);
  });

  it('should start at initial brightness, blink off between cycles, and breathe with progressively weaker peaks', () => {
    const baseColor = new THREE.Color(1.0, 0.4, 0.7); // Pink
    const baseLum = baseColor.r + baseColor.g + baseColor.b;
    const maxLife = 2.5;
    const cycle = 1.0 / 3.0; // ~0.333s per strobe-breath cycle
    const particle = {
      baseColor,
      effects: ['breathing-pulse'],
      phase: 0,
      particleIndex: 0,
      age: 0,
      maxLife
    };

    particle.age = 0;
    const colorPeak1 = BurstEffectProcessor.resolveParticleColor(particle, 0);
    const lumPeak1 = colorPeak1.r + colorPeak1.g + colorPeak1.b;

    particle.age = 0.65 * cycle;
    const colorOff = BurstEffectProcessor.resolveParticleColor(particle, particle.age / maxLife);
    const lumOff = colorOff.r + colorOff.g + colorOff.b;

    particle.age = 1.0 * cycle;
    const colorPeak2 = BurstEffectProcessor.resolveParticleColor(particle, particle.age / maxLife);
    const lumPeak2 = colorPeak2.r + colorPeak2.g + colorPeak2.b;

    particle.age = 2.0 * cycle;
    const colorPeak3 = BurstEffectProcessor.resolveParticleColor(particle, particle.age / maxLife);
    const lumPeak3 = colorPeak3.r + colorPeak3.g + colorPeak3.b;

    expect(lumPeak1).toBeGreaterThan(baseLum * 1.1);
    expect(lumPeak1).toBeLessThan(baseLum * 2.0);
    expect(lumOff).toBeCloseTo(0, 4);
    expect(lumPeak2).toBeGreaterThan(0.1);
    expect(lumPeak2).toBeLessThan(lumPeak1 * 0.85);
    expect(lumPeak3).toBeLessThan(lumPeak2 * 0.85);
  });

  it('should produce multi-chromatic jewel dispersion with diamond-scintillation', () => {
    const particleA = {
      baseColor: new THREE.Color(1, 1, 1),
      effects: ['diamond-scintillation'],
      phase: 0,
      particleIndex: 0,
      age: 0.1,
      maxLife: 2.0
    };
    const particleB = {
      baseColor: new THREE.Color(1, 1, 1),
      effects: ['diamond-scintillation'],
      phase: 0,
      particleIndex: 5,
      age: 0.1,
      maxLife: 2.0
    };

    const colorA = BurstEffectProcessor.resolveParticleColor(particleA, 0.05);
    const colorB = BurstEffectProcessor.resolveParticleColor(particleB, 0.05);

    // Different particle indices at the same timestamp should hit different jewel colors
    expect(colorA).toBeDefined();
    expect(colorB).toBeDefined();
    const isDistinctColor = (
      Math.abs(colorA.r - colorB.r) > 0.05 ||
      Math.abs(colorA.g - colorB.g) > 0.05 ||
      Math.abs(colorA.b - colorB.b) > 0.05
    );
    expect(isDistinctColor).toBe(true);
  });

  it('should declare effect preview metadata and aliases', () => {
    expect(EFFECT_PREVIEW_METADATA['breathing-pulse']).toBeDefined();
    expect(EFFECT_PREVIEW_METADATA['diamond-scintillation']).toBeDefined();

    const previewBreath = getEffectPreview('breathing-pulse', PREVIEW_CATEGORIES.OPTICAL_EFFECT);
    expect(previewBreath).toBeDefined();
    expect(previewBreath.videoUrl).toBe('previews/effects/breathing-pulse.mp4');

    const previewDiamond = getEffectPreview('diamond-scintillation', PREVIEW_CATEGORIES.OPTICAL_EFFECT);
    expect(previewDiamond).toBeDefined();
    expect(previewDiamond.videoUrl).toBe('previews/effects/diamond-scintillation.mp4');
  });
});

