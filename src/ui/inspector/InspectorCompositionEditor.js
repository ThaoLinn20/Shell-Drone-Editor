import { t } from '../../config/lang/i18n.js';
import {
  AVAILABLE_SHAPES,
  AVAILABLE_DYNAMICS
} from '../../factories/FireworkCompositionHelper.js';
import { CustomSelect } from '../CustomSelect.js';
import { EffectPreviewTooltip } from '../EffectPreviewTooltip.js';
import { PREVIEW_CATEGORIES } from '../../config/effectPreviews.js';
import { createInspectorSlider } from './InspectorSliderHelper.js';

export const COMPOSITION_COLOR_PALETTE = [
  { key: 'red', hex: '#ff3333' },
  { key: 'gold', hex: '#ffd700' },
  { key: 'white', hex: '#ffffff' },
  { key: 'blue', hex: '#007aff' },
  { key: 'green', hex: '#34c759' },
  { key: 'purple', hex: '#af52de' },
  { key: 'pink', hex: '#ff2d55' },
  { key: 'aqua', hex: '#00e5ff' }
];

export const BURST_SOUND_OPTIONS = [
  'standard',
  'heavy',
  'soft',
  'silent'
];

function formatFallbackOption(val) {
  return String(val)
    .split(/[-_]/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

/**
 * Shared adapter-driven firework composition UI editor.
 * Unifies Shape, Dynamics, Text Word, Structural Modifiers, Color,
 * Scale, Particle Density, Star Lifetime, and Burst Sound across
 * Main Shell, Multi Nested Stages, and Second Burst.
 */
export class InspectorCompositionEditor {
  /**
   * @param {object} adapter
   * @param {function(): object} adapter.getTarget
   * @param {function(function(object): void, object=): void} adapter.mutate
   * @param {function(): void} [adapter.onRender]
   * @param {function(string, string): string} [adapter.getEnglishOptionLabel]
   * @param {object} [adapter.fieldMeta]
   */
  constructor(adapter) {
    this.adapter = adapter;
    this.meta = {
      scaleKey: 'scale',
      scaleLabelKey: 'stageScale',
      scaleFallbackLabel: 'Scale Multiplier',
      scaleMin: 0.2,
      scaleMax: 2.0,
      scaleStep: 0.05,
      scaleDefault: 1.0,
      scaleWithNumberInput: true,
      soundKey: 'burstSound',
      showTextWord: true,
      showInstantBurst: true,
      showParticleCount: true,
      showStarLife: true,
      showBurstSound: true,
      ...(adapter.fieldMeta || {})
    };
  }

  /**
   * Render Shape, Dynamics, and conditional Text Word / Text Scale controls.
   * @param {HTMLElement} card
   */
  renderShapeAndDynamics(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const getSortLabel = (fieldName, key) => {
      if (typeof this.adapter.getEnglishOptionLabel === 'function') {
        return this.adapter.getEnglishOptionLabel(
          fieldName,
          key
        );
      }
      return key;
    };

    const row1 = document.createElement('div');
    row1.style.display = 'grid';
    row1.style.gridTemplateColumns = '1fr';
    row1.style.gap = '8px';

    // Shape select
    const shapeCol = document.createElement('div');
    shapeCol.style.minWidth = '0';
    const shapeLbl = document.createElement('label');
    shapeLbl.className = 'inspector-label';
    shapeLbl.style.fontSize = '10px';
    shapeLbl.textContent = t('editor.inspector.fields.shapeType') || 'Burst Shape';

    const sortedShapes = [...AVAILABLE_SHAPES].sort((a, b) => {
      const labelA = getSortLabel(
        'shapeType',
        a
      );
      const labelB = getSortLabel(
        'shapeType',
        b
      );
      return labelA.localeCompare(
        labelB,
        'en',
        { sensitivity: 'base' }
      );
    });

    const shapeCustom = new CustomSelect({
      options: sortedShapes.map((sh) => ({
        value: sh,
        label: t(`editor.inspector.options.shapeType.${sh}`) || formatFallbackOption(sh)
      })),
      value: target.shapeType || 'sphere',
      category: PREVIEW_CATEGORIES.SHAPE,
      fieldName: 'shapeType',
      onChange: (val) => {
        const wasText = target.shapeType === 'text_word';
        const wasRings = target.shapeType === 'sphere_rings' || target.shapeType === 'sphere-rings';
        const isRings = val === 'sphere_rings' || val === 'sphere-rings';
        this.adapter.mutate((item) => {
          item.shapeType = val;
        });
        if (val === 'text_word' || wasText || isRings || wasRings) {
          this.adapter.onRender?.();
        }
      }
    });

    shapeCol.appendChild(shapeLbl);
    shapeCol.appendChild(shapeCustom.element);

    // Dynamics select
    const dynCol = document.createElement('div');
    dynCol.style.minWidth = '0';
    const dynLbl = document.createElement('label');
    dynLbl.className = 'inspector-label';
    dynLbl.style.fontSize = '10px';
    dynLbl.textContent = t('editor.inspector.fields.dynamicsType') || 'Burst Dynamics';

    const sortedDynamics = [...AVAILABLE_DYNAMICS].sort((a, b) => {
      const labelA = getSortLabel(
        'dynamicsType',
        a
      );
      const labelB = getSortLabel(
        'dynamicsType',
        b
      );
      return labelA.localeCompare(
        labelB,
        'en',
        { sensitivity: 'base' }
      );
    });

    const dynCustom = new CustomSelect({
      options: sortedDynamics.map((dyn) => ({
        value: dyn,
        label: t(`editor.inspector.options.dynamicsType.${dyn}`) || formatFallbackOption(dyn)
      })),
      value: target.dynamicsType || 'standard',
      category: PREVIEW_CATEGORIES.DYNAMICS,
      fieldName: 'dynamicsType',
      onChange: (val) => {
        this.adapter.mutate((item) => {
          item.dynamicsType = val;
        });
      }
    });

    dynCol.appendChild(dynLbl);
    dynCol.appendChild(dynCustom.element);

    row1.appendChild(shapeCol);
    row1.appendChild(dynCol);
    card.appendChild(row1);

    if (this.meta.showTextWord && target.shapeType === 'text_word') {
      this.renderTextWordControls(card);
    }

    if (target.shapeType === 'sphere_rings' || target.shapeType === 'sphere-rings') {
      this.renderRingCountControls(card);
    }
  }

  /**
   * Render Ring Count slider when shapeType is 'sphere_rings'.
   * @param {HTMLElement} card
   */
  renderRingCountControls(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const currentRings = (target.ringCount !== undefined && !isNaN(Number(target.ringCount)))
      ? Number(target.ringCount)
      : 5;

    const wrapper = document.createElement('div');
    wrapper.className = 'inspector-ring-count-wrapper';
    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.gap = '2px';

    let isSliding = false;
    const ringCtrl = createInspectorSlider({
      label: t('editor.inspector.fields.cascadeRings') || 'Ring Count',
      value: Math.round(currentRings),
      min: 3,
      max: 16,
      step: 1,
      hardMin: 3,
      hardMax: 32,
      defaultValue: 5,
      formatValue: (v) => `${Math.round(v)}`,
      onInput: (val) => {
        const rounded = Math.round(val) || 5;
        this.adapter.mutate(
          (item) => {
            item.ringCount = rounded;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = true;
      },
      onChange: (val) => {
        const rounded = Math.round(val) || 5;
        this.adapter.mutate(
          (item) => {
            item.ringCount = rounded;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = false;
      }
    });

    card.appendChild(ringCtrl.wrapper);
  }

  /**
   * Render conditional Text Word and Text Scale inputs when shapeType is 'text_word'.
   * @param {HTMLElement} card
   */
  renderTextWordControls(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const textRow = document.createElement('div');
    textRow.style.display = 'grid';
    textRow.style.gridTemplateColumns = '1fr';
    textRow.style.gap = '6px';

    const wordWrap = document.createElement('div');
    wordWrap.style.display = 'flex';
    wordWrap.style.flexDirection = 'column';
    wordWrap.style.gap = '2px';

    const wordLbl = document.createElement('label');
    wordLbl.className = 'inspector-label';
    wordLbl.style.fontSize = '10px';
    wordLbl.textContent = t('editor.inspector.fields.textWord') || 'Text Message';

    const wordInput = document.createElement('input');
    wordInput.type = 'text';
    wordInput.className = 'inspector-input';
    wordInput.style.fontSize = '11px';
    wordInput.value = target.textWord || '2026';
    wordInput.addEventListener('change', (e) => {
      const val = e.target.value;
      this.adapter.mutate((item) => {
        item.textWord = val;
      });
    });

    wordWrap.appendChild(wordLbl);
    wordWrap.appendChild(wordInput);
    textRow.appendChild(wordWrap);

    const currentTextScale = target.textScale !== undefined
      ? Number(target.textScale)
      : 1.0;

    let isSliding = false;
    const textScaleCtrl = createInspectorSlider({
      label: t('editor.inspector.fields.textScale') || 'Text Scale',
      value: currentTextScale,
      min: 0.3,
      max: 3.0,
      step: 0.1,
      hardMin: 0.1,
      defaultValue: 1.0,
      formatValue: (v) => `${Number(v).toFixed(1)}x`,
      onInput: (val) => {
        this.adapter.mutate(
          (item) => {
            item.textScale = val;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = true;
      },
      onChange: (val) => {
        this.adapter.mutate(
          (item) => {
            item.textScale = val;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = false;
      }
    });

    textRow.appendChild(textScaleCtrl.wrapper);
    card.appendChild(textRow);
  }

  /**
   * Render structural modifier checkboxes (Pistil, Instant Burst).
   * @param {HTMLElement} card
   */
  renderModifiers(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const modRow = document.createElement('div');
    modRow.style.display = 'flex';
    modRow.style.gap = '14px';
    modRow.style.flexWrap = 'wrap';
    modRow.style.alignItems = 'center';
    modRow.style.padding = '2px 0';

    const buildCheckbox = (key, labelKey, fallbackLabel, tooltipCategory) => {
      const lbl = document.createElement('label');
      lbl.style.display = 'flex';
      lbl.style.alignItems = 'center';
      lbl.style.gap = '6px';
      lbl.style.fontSize = '11px';
      lbl.style.color = '#d0d7de';
      lbl.style.cursor = 'pointer';

      const input = document.createElement('input');
      input.className = 'inspector-checkbox';
      input.type = 'checkbox';
      input.checked = Boolean(target[key]);
      input.addEventListener('change', (e) => {
        const checked = e.target.checked;
        this.adapter.mutate((item) => {
          item[key] = checked;
        });
        this.adapter.onRender?.();
      });

      const textSpan = document.createElement('span');
      textSpan.textContent = t(`editor.inspector.fields.${labelKey}`) || fallbackLabel;

      lbl.appendChild(input);
      lbl.appendChild(textSpan);

      if (tooltipCategory) {
        EffectPreviewTooltip.getInstance().bindElement(
          lbl,
          key,
          tooltipCategory
        );
      }
      modRow.appendChild(lbl);
    };

    buildCheckbox(
      'pistil',
      'pistil',
      'Pistil',
      PREVIEW_CATEGORIES.OPTICAL_EFFECT
    );

    if (this.meta.showInstantBurst) {
      buildCheckbox(
        'instantBurst',
        'instantBurst',
        'Instant Burst',
        null
      );
    }

    card.appendChild(modRow);
  }

  /**
   * Render color swatches and custom color input.
   * @param {HTMLElement} card
   */
  renderColorPicker(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const colorWrapper = document.createElement('div');
    colorWrapper.style.display = 'flex';
    colorWrapper.style.flexDirection = 'column';
    colorWrapper.style.gap = '4px';

    const colorLbl = document.createElement('label');
    colorLbl.className = 'inspector-label';
    colorLbl.style.fontSize = '10px';
    colorLbl.textContent = t('editor.inspector.fields.color') || 'Shell Color';

    const colorPaletteRow = document.createElement('div');
    colorPaletteRow.style.display = 'flex';
    colorPaletteRow.style.alignItems = 'center';
    colorPaletteRow.style.flexWrap = 'wrap';
    colorPaletteRow.style.gap = '5px';

    COMPOSITION_COLOR_PALETTE.forEach((c) => {
      const swatch = document.createElement('div');
      const isActiveColor = (target.color || '').toLowerCase() === c.hex.toLowerCase();
      swatch.style.width = '18px';
      swatch.style.height = '18px';
      swatch.style.borderRadius = '50%';
      swatch.style.background = c.hex;
      swatch.style.cursor = 'pointer';
      swatch.style.border = isActiveColor
        ? '2px solid #ffffff'
        : '1px solid rgba(0, 0, 0, 0.4)';
      swatch.style.boxShadow = isActiveColor
        ? '0 0 6px rgba(255, 255, 255, 0.8)'
        : 'none';
      swatch.title = c.key;

      swatch.addEventListener('click', () => {
        this.adapter.mutate((item) => {
          item.color = c.hex;
        });
        this.adapter.onRender?.();
      });
      colorPaletteRow.appendChild(swatch);
    });

    const customColorInput = document.createElement('input');
    customColorInput.type = 'color';
    customColorInput.value = target.color || '#ffd700';
    customColorInput.style.width = '20px';
    customColorInput.style.height = '20px';
    customColorInput.style.border = 'none';
    customColorInput.style.borderRadius = '3px';
    customColorInput.style.cursor = 'pointer';
    customColorInput.style.background = 'transparent';
    customColorInput.title = t('editor.inspector.fields.customColor') || 'Custom Color';

    customColorInput.addEventListener('change', (e) => {
      const hex = e.target.value;
      this.adapter.mutate((item) => {
        item.color = hex;
      });
      this.adapter.onRender?.();
    });
    colorPaletteRow.appendChild(customColorInput);

    colorWrapper.appendChild(colorLbl);
    colorWrapper.appendChild(colorPaletteRow);
    card.appendChild(colorWrapper);
  }

  /**
   * Render scale slider (and optional numeric input).
   * @param {HTMLElement} card
   */
  renderScaleControl(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    const {
      scaleKey,
      scaleLabelKey,
      scaleFallbackLabel,
      scaleMin,
      scaleMax,
      scaleStep,
      scaleDefault,
      scaleWithNumberInput
    } = this.meta;

    const currentVal = (target[scaleKey] !== undefined && !isNaN(Number(target[scaleKey])))
      ? Number(target[scaleKey])
      : scaleDefault;

    this.appendMultiplierSlider(card, {
      propKey: scaleKey,
      label: t(`editor.inspector.fields.${scaleLabelKey}`) || scaleFallbackLabel,
      value: currentVal,
      defaultValue: scaleDefault,
      min: scaleMin,
      max: scaleMax,
      step: scaleStep,
      hardMin: 0.05,
      hardMax: scaleMax,
      withNumberInput: scaleWithNumberInput
    });
  }

  /**
   * Render Particle Density and Star Lifetime sliders.
   * @param {HTMLElement} card
   */
  renderDensityAndLifeControls(card) {
    const target = this.adapter.getTarget();
    if (!target) return;

    if (this.meta.showParticleCount) {
      const particleVal = (target.particleCountMultiplier !== undefined && !isNaN(Number(target.particleCountMultiplier)))
        ? Number(target.particleCountMultiplier)
        : 1.0;

      this.appendMultiplierSlider(card, {
        propKey: 'particleCountMultiplier',
        label: t('editor.inspector.fields.stageParticleMultiplier') || 'Particle Density',
        value: particleVal,
        defaultValue: 1.0,
        min: 0.25,
        max: 3.0,
        minStr: '0.25',
        maxStr: '3.0',
        step: 0.25,
        hardMin: 0,
        hardMax: 10.0,
        hardMinStr: '0.25',
        hardMaxStr: '3.0',
        withNumberInput: true
      });
    }

    if (this.meta.showStarLife) {
      const starLifeVal = (target.starLifeMultiplier !== undefined && !isNaN(Number(target.starLifeMultiplier)))
        ? Number(target.starLifeMultiplier)
        : 1.0;

      this.appendMultiplierSlider(card, {
        propKey: 'starLifeMultiplier',
        label: t('editor.inspector.fields.stageStarLifeMultiplier') || 'Star Lifetime',
        value: starLifeVal,
        defaultValue: 1.0,
        min: 0.25,
        max: 3.0,
        minStr: '0.25',
        maxStr: '3.0',
        step: 0.05,
        hardMin: 0.01,
        hardMax: 5.0,
        hardMinStr: '0.01',
        hardMaxStr: '5.0',
        withNumberInput: true,
        wrapperClass: 'stage-star-life-wrapper',
        textClass: 'stage-star-life-text',
        sliderClass: 'stage-star-life-slider',
        inputClass: 'inspector-input stage-star-life-input'
      });
    }
  }

  /**
   * Shared multiplier slider + optional numeric input helper.
   * @param {HTMLElement} card
   * @param {object} cfg
   */
  appendMultiplierSlider(card, cfg) {
    const wrapper = document.createElement('div');
    if (cfg.wrapperClass) {
      wrapper.className = cfg.wrapperClass;
    }
    wrapper.style.display = 'flex';
    wrapper.style.flexDirection = 'column';
    wrapper.style.gap = '2px';

    let isSliding = false;
    const ctrl = createInspectorSlider({
      label: cfg.label,
      value: cfg.value,
      min: cfg.minStr || String(cfg.min),
      max: cfg.maxStr || String(cfg.max),
      step: String(cfg.step),
      hardMin: cfg.hardMin,
      hardMax: cfg.hardMax !== undefined ? cfg.hardMax : Infinity,
      defaultValue: cfg.defaultValue,
      formatValue: (v) => `${Number(v).toFixed(2)}x`,
      sliderClass: cfg.sliderClass || '',
      badgeClass: [cfg.textClass, cfg.inputClass].filter(Boolean).join(' '),
      onInput: (val) => {
        this.adapter.mutate(
          (item) => {
            item[cfg.propKey] = val;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = true;
      },
      onChange: (val) => {
        this.adapter.mutate(
          (item) => {
            item[cfg.propKey] = val;
          },
          { skipBeforeChange: isSliding }
        );
        isSliding = false;
      }
    });

    card.appendChild(ctrl.wrapper);
  }

  /**
   * Render Burst Sound selector.
   * @param {HTMLElement} card
   */
  renderBurstSoundControl(card) {
    if (!this.meta.showBurstSound) return;
    const target = this.adapter.getTarget();
    if (!target) return;

    const soundWrapper = document.createElement('div');
    soundWrapper.style.display = 'flex';
    soundWrapper.style.flexDirection = 'column';
    soundWrapper.style.gap = '2px';

    const soundLbl = document.createElement('label');
    soundLbl.className = 'inspector-label';
    soundLbl.style.fontSize = '10px';
    soundLbl.textContent = t('editor.inspector.fields.burstSound') || 'Burst Sound';

    const soundKey = this.meta.soundKey || 'burstSound';
    const currentSound = target[soundKey] || target.sound?.burst || 'standard';

    const soundCustom = new CustomSelect({
      options: BURST_SOUND_OPTIONS.map((snd) => ({
        value: snd,
        label: t(`editor.inspector.options.burstSound.${snd}`) || formatFallbackOption(snd)
      })),
      value: currentSound,
      fieldName: 'burstSound',
      onChange: (val) => {
        this.adapter.mutate((item) => {
          item[soundKey] = val;
        });
      }
    });

    soundWrapper.appendChild(soundLbl);
    soundWrapper.appendChild(soundCustom.element);
    card.appendChild(soundWrapper);
  }

  /**
   * Render the full unified composition card in consistent visual order.
   * @param {HTMLElement} card
   * @param {object} [hooks]
   * @param {function(HTMLElement): void} [hooks.renderContextControls]
   * @param {function(HTMLElement): void} [hooks.renderActiveEffects]
   */
  renderFullComposition(card, hooks = {}) {
    this.renderShapeAndDynamics(card);
    this.renderModifiers(card);
    this.renderColorPicker(card);
    hooks.renderContextControls?.(card);
    this.renderScaleControl(card);
    this.renderDensityAndLifeControls(card);
    this.renderBurstSoundControl(card);
    hooks.renderActiveEffects?.(card);
  }
}
