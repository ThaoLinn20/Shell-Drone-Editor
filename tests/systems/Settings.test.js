import { describe, it, expect, beforeEach } from 'vitest';
import {
  SETTINGS_DEFINITION,
  QUALITY_PROFILES,
  applySetting,
  applyQualityProfile,
  detectMatchingQualityProfile,
  resolveQualityProfileKey,
  resetSettings,
  resetCategorySettings,
  getSettingValue,
  getSettingsSnapshot,
  revertSettings
} from '../../src/config/settings.js';
import { LAUNCH_ZONE_CONFIG } from '../../src/config/launchZone.js';
import { renderingConfig } from '../../src/config/rendering.js';
import { AUDIO_CONFIG } from '../../src/config/audio.js';
import en from '../../src/config/lang/en.js';
import vi from '../../src/config/lang/vi.js';
import zh from '../../src/config/lang/zh.js';
import ja from '../../src/config/lang/ja.js';

describe('Settings Definition - firework_max_burst_y', () => {
  beforeEach(() => {
    LAUNCH_ZONE_CONFIG.maxBurstY = 300;
  });

  it('should define firework_max_burst_y with proper configuration', () => {
    const setting = SETTINGS_DEFINITION.find(
      (s) => s.key === 'firework_max_burst_y'
    );

    expect(setting).toBeDefined();
    expect(setting.type).toBe('slider');
    expect(setting.category).toBe('fireworks');
    expect(setting.subgroup).toBe('fireworks');
    expect(setting.min).toBe(100);
    expect(setting.max).toBe(500);
    expect(setting.step).toBe(5);
    expect(setting.default).toBe(300);
  });

  it('should update LAUNCH_ZONE_CONFIG and context fireworkSystem when applied', () => {
    const mockFireworkSystem = {
      launchZone: {
        maxBurstY: 300
      }
    };
    const context = {
      fireworkSystem: mockFireworkSystem
    };

    applySetting('firework_max_burst_y', 420, context);

    expect(LAUNCH_ZONE_CONFIG.maxBurstY).toBe(420);
    expect(mockFireworkSystem.launchZone.maxBurstY).toBe(420);
  });

  it('should provide localized labels and subgroups in all supported languages', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of langs) {
      expect(dict.editor.subgroup_fireworks, `Missing subgroup_fireworks in ${name}`).toBeDefined();
      expect(dict.editor.firework_max_burst_y, `Missing firework_max_burst_y in ${name}`).toBeDefined();
    }
  });
});

describe('Settings Definition - particle_edge_softness', () => {
  beforeEach(() => {
    renderingConfig.post.particleEdgeSoftness = 0.75;
  });

  it('should define particle_edge_softness with proper configuration in post_processing', () => {
    const setting = SETTINGS_DEFINITION.find(
      (s) => s.key === 'particle_edge_softness'
    );

    expect(setting).toBeDefined();
    expect(setting.type).toBe('slider');
    expect(setting.category).toBe('graphics');
    expect(setting.subgroup).toBe('post_processing');
    expect(setting.min).toBe(0.2);
    expect(setting.max).toBe(1.0);
    expect(setting.step).toBe(0.02);
    expect(setting.default).toBe(0.75);
  });

  it('should update renderingConfig and context fireworkSystem when applied', () => {
    let updatedVal = null;
    const mockFireworkSystem = {
      setParticleEdgeSoftness(val) {
        updatedVal = val;
      }
    };
    const context = {
      fireworkSystem: mockFireworkSystem
    };

    applySetting('particle_edge_softness', 0.88, context);

    expect(renderingConfig.post.particleEdgeSoftness).toBe(0.88);
    expect(updatedVal).toBe(0.88);
  });

  it('should update context trailSystem when applied directly if fireworkSystem is absent', () => {
    let updatedTrailVal = null;
    const mockTrailSystem = {
      setParticleEdgeSoftness(val) {
        updatedTrailVal = val;
      }
    };
    const context = {
      trailSystem: mockTrailSystem
    };

    applySetting('particle_edge_softness', 0.45, context);

    expect(renderingConfig.post.particleEdgeSoftness).toBe(0.45);
    expect(updatedTrailVal).toBe(0.45);
  });

  it('should provide localized labels in all 4 supported languages without parentheses', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of langs) {
      expect(
        dict.editor.particle_edge_softness,
        `Missing particle_edge_softness in ${name}`
      ).toBeDefined();

      expect(dict.editor.particle_edge_softness).not.toContain('(');
      expect(dict.editor.particle_edge_softness).not.toContain(')');
    }
  });
});

describe('Settings Snapshot, Revert and Scoped Reset Capabilities', () => {
  const mockStorage = {};

  beforeEach(() => {
    for (const key of Object.keys(mockStorage)) {
      delete mockStorage[key];
    }

    global.localStorage = {
      getItem(key) {
        return Object.prototype.hasOwnProperty.call(mockStorage, key)
          ? mockStorage[key]
          : null;
      },
      setItem(key, value) {
        mockStorage[key] = String(value);
      },
      removeItem(key) {
        delete mockStorage[key];
      }
    };

    AUDIO_CONFIG.volumes.master = 1.0;
    const defaultExposure = SETTINGS_DEFINITION.find((s) => s.key === 'exposure').default;
    renderingConfig.renderer.exposure = defaultExposure;
  });

  it('should capture snapshot of all current settings and graphics quality', () => {
    const defaultExposure = SETTINGS_DEFINITION.find((s) => s.key === 'exposure').default;
    applySetting('volume_master', 0.5);
    global.localStorage.setItem('graphics_quality', 'high');

    const snapshot = getSettingsSnapshot();

    expect(snapshot.settings.volume_master).toBe(0.5);
    expect(snapshot.graphicsQuality).toBe('high');
    expect(snapshot.settings.exposure).toBe(defaultExposure);
  });

  it('should revert all settings back to a previous snapshot', () => {
    applySetting('volume_master', 0.3);
    const initialSnapshot = getSettingsSnapshot();

    applySetting('volume_master', 1.4);
    expect(getSettingValue('volume_master')).toBe(1.4);
    expect(AUDIO_CONFIG.volumes.master).toBe(1.4);

    revertSettings(initialSnapshot);

    expect(getSettingValue('volume_master')).toBe(0.3);
    expect(AUDIO_CONFIG.volumes.master).toBe(0.3);
  });

  it('should reset only settings within a specific category', () => {
    applySetting('volume_master', 0.2);
    applySetting('exposure', 2.1);

    expect(getSettingValue('volume_master')).toBe(0.2);
    expect(getSettingValue('exposure')).toBe(2.1);

    resetCategorySettings('audio');

    expect(getSettingValue('volume_master')).toBe(1.0);
    expect(AUDIO_CONFIG.volumes.master).toBe(1.0);

    expect(getSettingValue('exposure')).toBe(2.1);
    expect(renderingConfig.renderer.exposure).toBe(2.1);
  });

  it('should reset all settings when resetSettings is called without a filter', () => {
    applySetting('volume_master', 0.1);
    applySetting('exposure', 0.5);

    resetSettings();

    const defaultExposure = SETTINGS_DEFINITION.find((s) => s.key === 'exposure').default;
    expect(getSettingValue('volume_master')).toBe(1.0);
    expect(getSettingValue('exposure')).toBe(defaultExposure);
  });

  it('should provide localized strings for revert and reset category in all languages without parentheses', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    const requiredKeys = [
      'settingsRevertChanges',
      'settingsResetCategory',
      'settingsConfirmResetAll',
      'settingsConfirmResetCategory'
    ];

    for (const { name, dict } of langs) {
      for (const key of requiredKeys) {
        expect(dict.editor[key], `Missing ${key} in ${name}`).toBeDefined();
        expect(dict.editor[key]).not.toContain('(');
        expect(dict.editor[key]).not.toContain(')');
      }
    }
  });
});

describe('Settings Definition - show_move_mode_hints', () => {
  it('should define show_move_mode_hints in workspace/camera_view with default true', () => {
    const setting = SETTINGS_DEFINITION.find(
      (s) => s.key === 'show_move_mode_hints'
    );

    expect(setting).toBeDefined();
    expect(setting.type).toBe('checkbox');
    expect(setting.category).toBe('workspace');
    expect(setting.subgroup).toBe('camera_view');
    expect(setting.default).toBe(true);
  });

  it('should call inputSystem.setMoveModeHintsEnabled when applied and not throw when context is empty', () => {
    const calls = [];
    const context = {
      inputSystem: {
        setMoveModeHintsEnabled(val) {
          calls.push(val);
        }
      }
    };

    applySetting('show_move_mode_hints', false, context);
    applySetting('show_move_mode_hints', true, context);
    expect(() => applySetting('show_move_mode_hints', false, {})).not.toThrow();

    expect(calls).toEqual([
      false,
      true
    ]);
  });

  it('should provide localized show_move_mode_hints labels in all supported languages without parentheses', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of langs) {
      const label = dict.editor.show_move_mode_hints;
      expect(label, `Missing show_move_mode_hints in ${name}`).toBeDefined();
      expect(label).not.toContain('(');
      expect(label).not.toContain(')');
    }
  });
});

describe('Quality Profile Presets', () => {
  beforeEach(() => {
    const store = {};
    global.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; },
      clear: () => {
        for (const k in store) delete store[k];
      }
    };
  });

  it('should apply high, medium, and low profiles across bloom, lake reflection, and smoke quality', () => {
    const appliedReflectionScales = [];
    const appliedSmokeQualities = [];
    const context = {
      sceneManager: {
        setMirrorReflectionEnabled: () => {},
        setReflectionResolutionScale: (s) => appliedReflectionScales.push(s)
      },
      smokeSystem: {
        setQuality: (q) => appliedSmokeQualities.push(q)
      }
    };

    const highProfile = applyQualityProfile('high', context);
    expect(highProfile.pixelRatioCap).toBe(2.0);
    expect(getSettingValue('bloom_enabled')).toBe(true);
    expect(getSettingValue('lake_mirror_reflection')).toBe(true);
    expect(getSettingValue('lake_reflection_resolution')).toBe('high');
    expect(getSettingValue('smoke_quality')).toBe('high');
    expect(global.localStorage.getItem('graphics_quality')).toBe('high');
    expect(detectMatchingQualityProfile()).toBe('high');

    const lowProfile = applyQualityProfile('low', context);
    expect(lowProfile.pixelRatioCap).toBe(1.0);
    expect(getSettingValue('bloom_enabled')).toBe(false);
    expect(getSettingValue('lake_mirror_reflection')).toBe(false);
    expect(getSettingValue('lake_reflection_resolution')).toBe('low');
    expect(getSettingValue('smoke_quality')).toBe('low');
    expect(global.localStorage.getItem('graphics_quality')).toBe('low');
    expect(detectMatchingQualityProfile()).toBe('low');

    expect(appliedReflectionScales).toEqual([0.75, 0.25]);
    expect(appliedSmokeQualities).toEqual(['high', 'low']);
    expect(QUALITY_PROFILES.medium.pixelRatioCap).toBe(1.5);
    expect(resolveQualityProfileKey('corrupted')).toBe('medium');
  });

  it('should detect custom profile when a preset-managed setting is manually overridden and preserve bloom on revert', () => {
    const mockBloomPass = { enabled: true };
    const context = {
      postProcessing: {
        bloomPass: mockBloomPass
      }
    };

    applyQualityProfile('high', context);
    expect(detectMatchingQualityProfile()).toBe('high');

    // User manually disables bloom while on high quality
    applySetting('bloom_enabled', false, context);
    expect(mockBloomPass.enabled).toBe(false);
    expect(detectMatchingQualityProfile()).toBe('custom');

    const snapshot = getSettingsSnapshot();
    expect(snapshot.graphicsQuality).toBe('high');
    expect(snapshot.settings.bloom_enabled).toBe(false);

    // User tests low quality then clicks Revert Changes
    applyQualityProfile('low', context);
    expect(detectMatchingQualityProfile()).toBe('low');

    revertSettings(snapshot, context);
    expect(getSettingValue('bloom_enabled')).toBe(false);
    expect(mockBloomPass.enabled).toBe(false);
    expect(detectMatchingQualityProfile()).toBe('custom');
  });

  it('should provide localized graphicsCustom and graphicsQualityHint labels in all languages without parentheses', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of langs) {
      for (const key of [
        'graphicsCustom',
        'graphicsQualityHint',
        'lens_glare_enabled',
        'lens_glare_intensity'
      ]) {
        expect(dict.editor[key], `Missing ${key} in ${name}`).toBeDefined();
        expect(dict.editor[key]).not.toContain('(');
        expect(dict.editor[key]).not.toContain(')');
      }
    }
  });

  it('should apply lens_glare_enabled and lens_glare_intensity to postProcessing.lensGlarePass', () => {
    const mockLensGlarePass = {
      enabled: true,
      uniforms: {
        uIntensity: { value: 0.28 }
      }
    };
    const context = {
      postProcessing: {
        lensGlarePass: mockLensGlarePass
      }
    };

    applySetting('lens_glare_enabled', false, context);
    expect(mockLensGlarePass.enabled).toBe(false);

    applySetting('lens_glare_intensity', 0.45, context);
    expect(mockLensGlarePass.uniforms.uIntensity.value).toBe(0.45);
  });
});

describe('Settings Definition - smoke_macro_mode', () => {
  beforeEach(() => {
    renderingConfig.smoke.macroMode = 'auto';
  });

  it('should define smoke_macro_mode with off, auto, and always options defaulting to auto', () => {
    const setting = SETTINGS_DEFINITION.find(
      (s) => s.key === 'smoke_macro_mode'
    );

    expect(setting).toBeDefined();
    expect(setting.type).toBe('select');
    expect(setting.category).toBe('fireworks');
    expect(setting.subgroup).toBe('smoke');
    expect(setting.options).toEqual(['off', 'auto', 'always']);
    expect(setting.default).toBe('auto');
  });

  it('should apply smoke_macro_mode to renderingConfig and context smokeSystem', () => {
    let appliedMode = null;
    const context = {
      smokeSystem: {
        setMacroCanopyMode(mode) {
          appliedMode = mode;
        }
      }
    };

    applySetting('smoke_macro_mode', 'off', context);
    expect(renderingConfig.smoke.macroMode).toBe('off');
    expect(appliedMode).toBe('off');

    applySetting('smoke_macro_mode', 'always', context);
    expect(renderingConfig.smoke.macroMode).toBe('always');
    expect(appliedMode).toBe('always');
  });

  it('should provide localized labels without parentheses in all supported languages', () => {
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of langs) {
      for (const key of [
        'smoke_macro_mode',
        'smoke_macro_mode_off',
        'smoke_macro_mode_auto',
        'smoke_macro_mode_always'
      ]) {
        expect(dict.editor[key], `Missing ${key} in ${name}`).toBeDefined();
        expect(dict.editor[key]).not.toContain('(');
        expect(dict.editor[key]).not.toContain(')');
      }
    }
  });
});

describe('Settings Reorganization Consistency', () => {
  it('assigns every setting to a clear domain category and localized subgroup across all 4 languages', () => {
    const validCategories = new Set([
      'graphics',
      'fireworks',
      'environment',
      'audio',
      'workspace'
    ]);
    const langs = [
      { name: 'en', dict: en },
      { name: 'vi', dict: vi },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    const usedCategories = new Set();
    const usedSubgroups = new Set();

    for (const s of SETTINGS_DEFINITION) {
      expect(validCategories.has(s.category), `Unexpected category "${s.category}" on "${s.key}"`).toBe(true);
      expect(s.subgroup, `Missing subgroup on "${s.key}"`).toBeTruthy();
      usedCategories.add(s.category);
      usedSubgroups.add(s.subgroup);
    }

    expect(usedCategories).toEqual(validCategories);

    for (const { name, dict } of langs) {
      for (const cat of validCategories) {
        const tabKey = `settingsTab_${cat}`;
        expect(dict.editor[tabKey], `Missing ${tabKey} in ${name}`).toBeTruthy();
        expect(dict.editor[tabKey]).not.toContain('(');
        expect(dict.editor[tabKey]).not.toContain(')');
      }
      for (const sub of usedSubgroups) {
        const subKey = `subgroup_${sub}`;
        expect(dict.editor[subKey], `Missing ${subKey} in ${name}`).toBeTruthy();
        expect(dict.editor[subKey]).not.toContain('(');
        expect(dict.editor[subKey]).not.toContain(')');
      }
    }
  });
});



