import { t } from '../config/lang/i18n.js';
import en from '../config/lang/en.js';
import { editorConfig } from '../config/editor.js';
import {
  AVAILABLE_SHAPES,
  AVAILABLE_DYNAMICS,
  AVAILABLE_MODIFIERS,
  PRESET_TEMPLATES,
  AVAILABLE_CHILD_PRESETS,
  getTemplateForPreset,
  resolveFireworkComposition
} from '../factories/FireworkCompositionHelper.js';
import { CustomSelect } from './CustomSelect.js';
import { InspectorTooltip, resolveInspectorTooltip } from './inspector/InspectorTooltip.js';
import { PREVIEW_CATEGORIES } from '../config/effectPreviews.js';
import { globalEventBus } from '../core/EventBus.js';
import { WaveCurveEditor } from './WaveCurveEditor.js';
import { DEFAULT_WAVE_POINTS, resampleWavePoints, generateWavePreset } from '../utils/SplineMath.js';
import { ActiveEffectsTimeline } from './ActiveEffectsTimeline.js';
import { FIREWORK_CONFIG } from '../config/fireworks.js';
import { showToast } from '../utils/Toast.js';
import { customConfirm } from './utils/Modal.js';
import {
  buildInspectorHeader,
  buildInspectorBatchBanner,
  buildInspectorTabsBar
} from './inspector/InspectorHeaderBuilder.js';
import { InspectorCompositionEditor } from './inspector/InspectorCompositionEditor.js';
import { NestedStageEditorModal } from './modals/nestedStage/NestedStageEditorModal.js';
import {
  MAX_NESTED_STAGES,
  applyStageColorGradient
} from './modals/nestedStage/NestedStagePointSampler.js';
import {
  applyAudioTrimBounds,
  resolveAudioTrim
} from '../utils/audioTrim.js';
import {
  isGroupVisibleInTab,
  hasGroupActiveConfig
} from './inspector/InspectorGroupMeta.js';
import { applyAccordionCollapsedState } from './inspector/InspectorAccordionHelper.js';

function formatOptionLabelFallback(rawKey) {
  if (rawKey === '' || rawKey === undefined || rawKey === null) return '';
  if (rawKey === 'random') return 'Random';
  let text = String(rawKey).replace(/[-_]/g, ' ');
  text = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  return text.replace(/\b\w/g, (c) => c.toUpperCase());
}

function getEnglishOptionLabel(fieldName, opt) {
  if (opt === '' || opt === undefined || opt === null) {
    return en?.editor?.inspector?.options?.[fieldName]?.empty || '';
  }
  const enOptions = en?.editor?.inspector?.options?.[fieldName];
  if (enOptions) {
    if (enOptions[opt]) return enOptions[opt];
    const snakeKey = String(opt).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
    if (enOptions[snakeKey]) return enOptions[snakeKey];
  }
  return formatOptionLabelFallback(opt);
}

export const TIMED_EFFECT_TAGS = [
  {
    key: 'no-trail',
    labelKey: 'noTrail'
  },
  {
    key: 'flow',
    labelKey: 'flow'
  },
  {
    key: 'strobe',
    labelKey: 'strobe'
  },
  {
    key: 'white-strobe',
    labelKey: 'whiteStrobe'
  },
  {
    key: 'glitter-strobe',
    labelKey: 'glitterStrobe'
  },
  {
    key: 'crackle',
    labelKey: 'crackle'
  },
  {
    key: 'ghost',
    labelKey: 'ghost'
  },
  {
    key: 'ghost-flare',
    labelKey: 'ghostFlare'
  },
  {
    key: 'crossette',
    labelKey: 'crossette'
  },
  {
    key: 'tadpole-flurry',
    labelKey: 'tadpoleFlurry'
  },
  {
    key: 'erratic-dart',
    labelKey: 'erraticDart'
  },
  {
    key: 'breathing-pulse',
    labelKey: 'breathingPulse'
  },
  {
    key: 'diamond-scintillation',
    labelKey: 'diamondScintillation'
  },
  {
    key: 'sync_strobe',
    labelKey: 'syncStrobe'
  },
  {
    key: 'dark_phase',
    labelKey: 'darkPhase'
  },
  {
    key: 'smoke_trail',
    labelKey: 'smokeTrail'
  }
];

export const TOGGLE_MODIFIER_TAGS = [
  {
    key: 'burst-smoke',
    labelKey: 'burstSmoke'
  },
  {
    key: 'pistil',
    labelKey: 'pistil'
  },
  {
    key: 'apex-hang',
    labelKey: 'apexHang'
  },
  {
    key: 'slow-burst',
    labelKey: 'slowBurst'
  },
  {
    key: 'cascade-wave',
    labelKey: 'cascadeWave'
  },
  {
    key: 'terminal-flare',
    labelKey: 'terminalFlare'
  }
];

export const AVAILABLE_EFFECT_TAGS = [
  ...TIMED_EFFECT_TAGS,
  ...TOGGLE_MODIFIER_TAGS
];

export const ACTIVE_EFFECT_TAGS = AVAILABLE_EFFECT_TAGS;

export class PropertyInspector {
  constructor(
    container,
    onUpdate,
    presetOptions = ['random'],
    onHelpClick = null,
    onPreview = null
  ) {
    this.container = container;
    this.onUpdate = onUpdate;
    this.presetOptions = presetOptions;
    this.onHelpClick = onHelpClick;
    this.onPreview = onPreview;
    this.selectedEvent = null;
    this.selectedEvents = [];
    this.activeStageIndex = 0;
    this.collapsedGroups = {}; // Keep track of open/closed states
    this.showHelpState = {}; // Keep track of help banner visibility states
    this.activeTab = 'all';
    this.accordionRefs = [];
    this.tabButtons = [];

    this.container.className = 'property-inspector-panel';
    this.container.style.position = 'fixed';
    this.container.style.top = '12px';
    this.container.style.right = '12px';
    this.container.style.width = '350px';
    this.container.style.minWidth = '320px';
    this.container.style.maxWidth = '420px';
    this.container.style.bottom = 'calc(35% + 12px)';
    this.container.style.height = 'auto';
    this.container.style.background = 'rgba(12, 16, 24, 0.94)';
    this.container.style.backdropFilter = 'blur(16px)';
    this.container.style.webkitBackdropFilter = 'blur(16px)';
    this.container.style.border = '1px solid rgba(255, 255, 255, 0.12)';
    this.container.style.borderRadius = '12px';
    this.container.style.boxShadow = '0 12px 40px rgba(0, 0, 0, 0.6)';
    this.container.style.padding = '16px';
    this.container.style.boxSizing = 'border-box';
    this.container.style.color = '#fff';
    this.container.style.fontFamily = 'monospace';
    this.container.style.overflowY = 'auto';
    this.container.style.display = 'none';
    this.container.style.zIndex = '1001';

    this.labelTooltip = new InspectorTooltip();
    this.labelTooltip.attach(this.container);

    // Prevent orbit controls interaction while mouse is over inspector
    if (typeof this.container.addEventListener === 'function') {
      this.container.addEventListener(
        'mouseenter',
        () => {
          globalEventBus.emit('timeline:hover', true);
        }
      );
      this.container.addEventListener(
        'mouseleave',
        () => {
          globalEventBus.emit('timeline:hover', false);
        }
      );
    }

    this.debounceTimeout = null;
    this.isEditing = false;

    this.render();
  }

  isBatchMode() {
    return Array.isArray(this.selectedEvents) && this.selectedEvents.length > 1;
  }

  hasPreviewableSelection(targets = this.getBatchTargets()) {
    if (!Array.isArray(targets) || targets.length === 0) {
      return false;
    }
    return targets.some((item) => {
      if (!item || item._deleted) {
        return false;
      }
      if (item.type === 'group' && Array.isArray(item.children)) {
        return this.hasPreviewableSelection(item.children);
      }
      return item.type !== 'audio' && item.type !== 'droneshow';
    });
  }

  getBatchTargets() {
    if (this.isBatchMode()) {
      return this.selectedEvents;
    }
    return this.selectedEvent ? [this.selectedEvent] : [];
  }

  getCommonValue(fieldName) {
    const targets = this.getBatchTargets();
    if (targets.length === 0) return undefined;
    const firstVal = targets[0][fieldName];
    for (let i = 1; i < targets.length; i++) {
      if (targets[i][fieldName] !== firstVal) {
        return undefined;
      }
    }
    return firstVal;
  }

  isMixedValue(fieldName) {
    const targets = this.getBatchTargets();
    if (targets.length <= 1) return false;
    const firstVal = targets[0][fieldName];
    for (let i = 1; i < targets.length; i++) {
      if (targets[i][fieldName] !== firstVal) {
        return true;
      }
    }
    return false;
  }

  mutateBatchSecondBurstChild(mutatorFn, options = {}) {
    const targets = this.getBatchTargets();
    if (!targets || targets.length === 0) return;

    const idx = this.activeChildShellIndex || 0;
    if (!options.skipBeforeChange) {
      this.triggerUpdate('beforeChange');
    }

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const child = target?.secondBurst?.childShells?.[idx];
      if (child && typeof child === 'object') {
        mutatorFn(child, target.secondBurst, target);
      }
    }

    this.triggerUpdate();
  }

  normalizeLegacyPattern(event) {
    if (!event || typeof event.pattern !== 'string') return;
    const legacyMap = {
      'sweep-arc': 'arch',
      'sweep-arc-right': 'arch',
      'sweep-arc-left': 'arch',
      'sweep-arc-out': 'arch',
      'sweep-arc-out-right': 'arch',
      'sweep-arc-out-left': 'arch',
      'sweep-wave': 'wave',
      'sinusoidal-wave': 'wave',
      'cascade-slope': 'slope',
      'cascade-slope-left': 'slope',
      'cascade-slope-right': 'slope',
      'v-shape': 'v_shape',
      'chasing-scissors': 'criss_cross',
      'sweep': 'slope'
    };
    if (legacyMap[event.pattern]) {
      const preset = legacyMap[event.pattern];
      event.pattern = 'sweep-custom-curve';
      if (!event.wavePreset) {
        event.wavePreset = preset;
      }
      if (!Array.isArray(event.wavePoints) || event.wavePoints.length === 0) {
        event.wavePoints = generateWavePreset(preset, event.count || 12);
      }
    }
  }

  show(event, selectedEvents = null) {
    if (this.debounceTimeout) {
      clearTimeout(this.debounceTimeout);
      this.debounceTimeout = null;
    }
    if (
      document.activeElement &&
      this.container.contains(document.activeElement) &&
      typeof document.activeElement.blur === 'function'
    ) {
      document.activeElement.blur();
    }
    this.isEditing = false;
    if (event) {
      this.normalizeLegacyPattern(event);
    }
    if (Array.isArray(selectedEvents)) {
      selectedEvents.forEach((ev) => this.normalizeLegacyPattern(ev));
    }
    this.selectedEvent = event;
    this.selectedEvents = Array.isArray(selectedEvents) && selectedEvents.length > 0
      ? selectedEvents
      : (event ? [event] : []);
    this.container.style.display = 'block';
    this.render();
  }

  attachLabelTooltip(el, key) {
    if (!el || !key || !resolveInspectorTooltip(key)) {
      return;
    }
    if (!el.dataset) {
      el.dataset = {};
    }
    el.dataset.tooltipKey = key;
    if (typeof el.setAttribute === 'function') {
      el.setAttribute('data-tooltip-key', key);
    }
  }

  hide() {
    if (this.labelTooltip) {
      this.labelTooltip.hide();
    }
    if (this.debounceTimeout) {
      clearTimeout(this.debounceTimeout);
      this.debounceTimeout = null;
    }
    if (
      document.activeElement &&
      this.container.contains(document.activeElement) &&
      typeof document.activeElement.blur === 'function'
    ) {
      document.activeElement.blur();
    }
    this.isEditing = false;
    this.selectedEvent = null;
    this.selectedEvents = [];
    this.container.style.display = 'none';
  }

  setHelpHandler(handler) {
    this.onHelpClick = handler;
  }

  triggerUpdate(action) {
    if (action === 'beforeChange') {
      if (!this.isEditing) {
        this.onUpdate('beforeChange');
        this.isEditing = true;
      }
      return;
    }

    if (this.debounceTimeout) clearTimeout(this.debounceTimeout);
    this.debounceTimeout = setTimeout(() => {
      this.onUpdate();
      this.debounceTimeout = null;
    }, 250);
  }

  emitFieldChanged(fieldName, value = undefined) {
    if (!fieldName) {
      return;
    }
    globalEventBus.emit(
      'inspector:field-changed',
      {
        fieldName,
        value
      }
    );
  }

  isCometEvent(event) {
    if (!event) {
      return false;
    }
    if (event.type === 'cometsequence') {
      return true;
    }
    const preset = event.preset;
    if (!preset) {
      return false;
    }
    if (typeof preset === 'string') {
      return preset === 'comet'
        || preset.startsWith('comet_')
        || preset.startsWith('comet');
    }
    return preset.type === 'comet_cluster'
      || preset.type === 'comet'
      || preset.type?.startsWith('comet');
  }

  hasAngleConfig(event) {
    if (!event) {
      return false;
    }
    if (this.isCometEvent(event)) {
      return true;
    }
    if (event.type === 'sequence') {
      const pattern = event.pattern;
      return typeof pattern === 'string' && (
        pattern === 'random' ||
        pattern.startsWith('sweep') ||
        pattern.startsWith('fan') ||
        pattern.startsWith('cascade-slope') ||
        pattern.startsWith('crossfire')
      );
    }
    return false;
  }

  getSchema() {
    const isCometPreset = (event) => {
      return (event.preset && (event.preset.type === 'comet_cluster' || event.preset.type === 'comet' || event.preset.type?.startsWith('comet')))
        || (typeof event.preset === 'string' && (event.preset === 'comet' || event.preset.startsWith('comet_') || event.preset.startsWith('comet')));
    };

    return {
      audio: [
        {
          groupKey: 'audioSettings',
          fields: [
            { name: 'time', labelKey: 'time', type: 'number', step: '0.1' },
            { name: 'volume', labelKey: 'volume', type: 'number', step: '0.1' },
            { name: 'audioStartTime', labelKey: 'audioStartTime', type: 'number', step: '0.1' },
            { name: 'audioEndTime', labelKey: 'audioEndTime', type: 'number', step: '0.1' },
            { name: 'url', labelKey: 'url', type: 'text', span: 2 }
          ]
        },
        {
          groupKey: 'beatSettings',
          customRender: true
        }
      ],
      group: [
        {
          groupKey: 'groupSettings',
          fields: [
            { name: 'time', labelKey: 'time', type: 'number', step: '0.1' },
            { name: 'name', labelKey: 'name', type: 'text', span: 2 }
          ]
        }
      ],
      event: [
        {
          groupKey: 'coreSettings',
          fields: [
            { name: 'time', labelKey: 'time', type: 'number', step: '0.1' },
            { name: 'type', labelKey: 'type', type: 'select', options: ['sequence', 'cometsequence'] },
            {
              name: 'pattern',
              labelKey: 'pattern',
              type: 'select',
              options: [
                'sweep-custom-curve',
                'sweep-left',
                'random',
                'fan',
                'fan-sweep',
                'fan-sweep-continuous',
                'fan-burst',
                'crossfire',
                'crossfire-burst',
                'spiral-helix',
                'ripple',
                'converge',
                'diverge',
                'zigzag',
                'continuous'
              ],
              span: 2
            },
            { name: 'preset', labelKey: 'preset', type: 'select', options: this.presetOptions, span: 2 },
            { name: 'count', labelKey: 'count', type: 'number', step: '1' },
            { name: 'duration', labelKey: 'duration', type: 'number', step: '0.1' },
            { name: 'sectorId', labelKey: 'sectorId', type: 'select', options: ['left', 'center', 'right', ''] }
          ]
        },
        {
          groupKey: 'compositionSettings',
          fields: [
            {
              name: 'shapeType',
              labelKey: 'shapeType',
              type: 'select',
              options: AVAILABLE_SHAPES,
              span: 2
            },
            {
              name: 'textWord',
              labelKey: 'textWord',
              type: 'text',
              span: 2,
              visibleIf: (event) => (
                event?.shapeType === 'text_word'
                || event?.preset === 'text_word'
                || event?.shellType === 'text_word'
              )
            },
            {
              name: 'textScale',
              labelKey: 'textScale',
              type: 'slider',
              min: '0.1',
              max: '2.0',
              step: '0.02',
              defaultValue: 0.38,
              formatValue: (v) => `${Number(v).toFixed(2)}x`,
              span: 2,
              visibleIf: (event) => (
                event?.shapeType === 'text_word'
                || event?.preset === 'text_word'
                || event?.shellType === 'text_word'
              )
            },
            {
              name: 'ringCount',
              labelKey: 'cascadeRings',
              type: 'slider',
              min: '3',
              max: '16',
              step: '1',
              defaultValue: 5,
              formatValue: (v) => `${Number(v)}`,
              span: 2,
              visibleIf: (event) => (
                event?.shapeType === 'sphere_rings'
                || event?.shape === 'sphere_rings'
                || event?.shapeType === 'sphere-rings'
                || event?.shape === 'sphere-rings'
              )
            },
            {
              name: 'dynamicsType',
              labelKey: 'dynamicsType',
              type: 'select',
              options: AVAILABLE_DYNAMICS,
              span: 2
            },
            {
              name: 'effects',
              labelKey: 'activeEffects',
              type: 'effect-chips',
              span: 2
            },
            {
              name: 'secondBurstEnabled',
              labelKey: 'secondBurstEnabled',
              type: 'checkbox',
              span: 2
            }
          ]
        },
        {
          groupKey: 'secondBurst',
          visibleIf: (event) => Boolean(
            event?.secondBurst?.enabled
            || event?.secondBurstEnabled
          ),
          customRender: true
        },
        {
          groupKey: 'waveCurveSettings',
          visibleIf: (event) => (
            event?.pattern === 'sweep-custom-curve'
            || event?.pattern === 'sweep-wave'
          ),
          customRender: true
        },
        {
          groupKey: 'nestedStages',
          visibleIf: (event) => (
            event?.preset === 'multiNested'
            || event?.preset === 'multi_nested'
            || Boolean(event?.multiNested)
          ),
          customRender: true
        },
        {
          groupKey: 'visualEffects',
          fields: [
            {
              name: 'color',
              labelKey: 'color',
              type: 'color-badges',
              span: 2
            },
            {
              name: 'trailColor',
              labelKey: 'trailColor',
              type: 'trail-color',
              span: 2
            },
            {
              name: 'shellSize',
              labelKey: 'shellSize',
              type: 'slider',
              min: '0.2',
              max: '5.0',
              step: '0.1',
              defaultValue: 1.0,
              formatValue: (v) => `${Number(v).toFixed(1)}x`,
              span: 2
            },
            {
              name: 'particleCountMultiplier',
              labelKey: 'particleCountMultiplier',
              type: 'slider',
              min: '0.25',
              max: '3.0',
              step: '0.25',
              defaultValue: 1.0,
              formatValue: (v) => `${Number(v).toFixed(2)}x`,
              span: 2
            },
            {
              name: 'starLifeMultiplier',
              labelKey: 'starLifeMultiplier',
              type: 'slider',
              min: '0.4',
              max: '5.0',
              step: '0.05',
              defaultValue: 1.0,
              formatValue: (v) => `${Number(v).toFixed(2)}x`,
              span: 2
            },
            {
              name: 'cometTrail',
              labelKey: 'cometTrail',
              type: 'select',
              options: [
                'normal',
                'thin',
                'thick',
                'wiggle',
                'detached',
                'smoke',
                'none',
                'ascent-bursts'
              ],
              span: 2
            },
            {
              name: 'ascentSubShellType',
              labelKey: 'ascentSubShellType',
              type: 'select',
              options: [
                'random',
                'crysanthemum',
                'crossette',
                'strobe',
                'crackle',
                'willow',
                'ring',
                'star',
                'flow',
                'sparking'
              ],
              visibleIf: (event) => event?.cometTrail === 'ascent-bursts' || Boolean(event?.ascentBursts)
            },
            {
              name: 'ascentBurstCount',
              labelKey: 'ascentBurstCount',
              type: 'number',
              step: '1',
              visibleIf: (event) => event?.cometTrail === 'ascent-bursts' || Boolean(event?.ascentBursts)
            }
          ]
        },
        {
          groupKey: 'soundSettings',
          fields: [
            {
              name: 'soundVolume',
              labelKey: 'soundVolume',
              type: 'slider',
              min: '0.0',
              max: '2.0',
              step: '0.05',
              defaultValue: 1.0,
              formatValue: (v) => `${Number(v).toFixed(2)}x`,
              span: 2
            },
            {
              name: 'launchSound',
              labelKey: 'launchSound',
              type: 'select',
              options: [
                '',
                'standard',
                'heavy',
                'soft',
                'silent'
              ],
              span: 2
            },
            {
              name: 'burstSound',
              labelKey: 'burstSound',
              type: 'select',
              options: [
                '',
                'standard',
                'heavy',
                'soft',
                'crisp',
                'silent'
              ],
              span: 2
            },
            {
              name: 'crackleSound',
              labelKey: 'crackleSound',
              type: 'select',
              options: [
                '',
                'standard',
                'dense',
                'soft',
                'silent'
              ],
              span: 2
            }
          ]
        },
        {
          groupKey: 'geometryOffsets',
          fields: [
            { name: 'ratioX', labelKey: 'ratioX', type: 'number', step: '0.05' },
            { name: 'ratioY', labelKey: 'ratioY', type: 'number', step: '0.05' },
            { name: 'x1', labelKey: 'x1', type: 'number', step: '0.1' },
            { name: 'x2', labelKey: 'x2', type: 'number', step: '0.1' },
            { name: 'y1', labelKey: 'y1', type: 'number', step: '0.1' },
            { name: 'y2', labelKey: 'y2', type: 'number', step: '0.1' },
            {
              name: 'angle',
              labelKey: 'useAngle',
              type: 'angle',
              span: 2,
              visibleIf: (event) => this.hasAngleConfig(event)
            }
          ]
        }
      ]
    };
  }

  render() {
    if (this.labelTooltip) {
      this.labelTooltip.hide();
    }
    this.renderBody();
    if (this.selectedEvent) {
      this.appendStickyPreviewBar();
    }
  }

  appendStickyPreviewBar() {
    const isBatch = this.isBatchMode();
    const hasPreviewable = this.hasPreviewableSelection();
    const previewBar = document.createElement('div');
    previewBar.className = 'inspector-preview-bar';
    previewBar.style.position = 'sticky';
    previewBar.style.bottom = '-16px';
    previewBar.style.zIndex = '5';
    previewBar.style.background = 'rgba(12, 16, 24, 0.98)';
    previewBar.style.margin = '12px -16px -16px -16px';
    previewBar.style.padding = '10px 16px 12px 16px';
    previewBar.style.borderTop = '1px solid rgba(255, 255, 255, 0.1)';

    const previewBtn = document.createElement('button');
    previewBtn.className = 'inspector-preview-btn';
    previewBtn.type = 'button';
    previewBtn.disabled = !hasPreviewable;

    if (isBatch) {
      const tpl =
        t('editor.inspector.previewSelectedBtn') ||
        'Preview Selected {count}';
      previewBtn.textContent = tpl.replace(
        '{count}',
        String(this.selectedEvents.length)
      );
    } else {
      previewBtn.textContent =
        t('editor.inspector.previewBtn') ||
        'Preview Sequence';
    }

    previewBtn.title = hasPreviewable
      ? (
        t('editor.inspector.previewTooltip') ||
        'Launch only the selected sequence without playing the timeline'
      )
      : (
        t('editor.inspector.previewUnsupported') ||
        'Preview is available for firework sequences only'
      );

    previewBtn.style.width = '100%';
    previewBtn.style.padding = '8px 12px';
    previewBtn.style.borderRadius = '6px';
    previewBtn.style.fontSize = '12px';
    previewBtn.style.fontWeight = 'bold';
    previewBtn.style.fontFamily = 'inherit';
    previewBtn.style.transition = 'all 0.15s ease';

    if (hasPreviewable) {
      previewBtn.style.background = 'rgba(0, 229, 255, 0.16)';
      previewBtn.style.border = '1px solid rgba(0, 229, 255, 0.5)';
      previewBtn.style.color = '#00e5ff';
      previewBtn.style.cursor = 'pointer';

      previewBtn.addEventListener(
        'mouseenter',
        () => {
          previewBtn.style.background = 'rgba(0, 229, 255, 0.28)';
          previewBtn.style.borderColor = '#00e5ff';
        }
      );
      previewBtn.addEventListener(
        'mouseleave',
        () => {
          previewBtn.style.background = 'rgba(0, 229, 255, 0.16)';
          previewBtn.style.borderColor = 'rgba(0, 229, 255, 0.5)';
        }
      );
      previewBtn.addEventListener(
        'click',
        (e) => {
          if (e && typeof e.stopPropagation === 'function') {
            e.stopPropagation();
          }
          const targets = this.getBatchTargets();
          if (typeof this.onPreview === 'function') {
            this.onPreview(targets);
          }
          previewBtn.style.background = 'rgba(0, 229, 255, 0.42)';
          setTimeout(() => {
            previewBtn.style.background = 'rgba(0, 229, 255, 0.16)';
          }, 220);
          globalEventBus.emit(
            'inspector:preview-triggered',
            {
              count: targets.length
            }
          );
        }
      );
    } else {
      previewBtn.style.background = 'rgba(255, 255, 255, 0.05)';
      previewBtn.style.border = '1px solid rgba(255, 255, 255, 0.12)';
      previewBtn.style.color = 'rgba(255, 255, 255, 0.4)';
      previewBtn.style.cursor = 'not-allowed';
    }

    previewBar.appendChild(previewBtn);
    this.container.appendChild(previewBar);
  }

  setActiveTab(tabId) {
    this.activeTab = tabId || 'all';
    for (const btn of (this.tabButtons || [])) {
      const isActive = btn.dataset && btn.dataset.tabId === this.activeTab;
      if (btn.classList) {
        if (typeof btn.classList.toggle === 'function') {
          btn.classList.toggle(
            'is-active',
            isActive
          );
        } else if (isActive && typeof btn.classList.add === 'function') {
          btn.classList.add('is-active');
        } else if (!isActive && typeof btn.classList.remove === 'function') {
          btn.classList.remove('is-active');
        }
      }
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute(
          'aria-selected',
          String(isActive)
        );
      }
    }

    for (const ref of (this.accordionRefs || [])) {
      const visible = isGroupVisibleInTab(
        ref.groupKey,
        this.activeTab
      );
      if (ref.accordion && ref.accordion.classList) {
        if (typeof ref.accordion.classList.toggle === 'function') {
          ref.accordion.classList.toggle(
            'is-tab-hidden',
            !visible
          );
        } else if (!visible && typeof ref.accordion.classList.add === 'function') {
          ref.accordion.classList.add('is-tab-hidden');
        } else if (visible && typeof ref.accordion.classList.remove === 'function') {
          ref.accordion.classList.remove('is-tab-hidden');
        }
      }
    }
  }

  renderBody() {
    this.container.innerHTML = '';
    this.accordionRefs = [];
    this.tabButtons = [];

    const isBatch = this.isBatchMode();
    const headerWrapper = buildInspectorHeader({
      isBatch,
      selectedCount: this.selectedEvents.length,
      onHelpClick: this.onHelpClick,
      onClose: () => this.hide()
    });
    this.container.appendChild(headerWrapper);

    if (isBatch) {
      const batchBanner = buildInspectorBatchBanner(
        this.selectedEvents.length
      );
      this.container.appendChild(batchBanner);
    }

    if (!this.selectedEvent) {
      const emptyMsg = document.createElement('div');
      emptyMsg.className = 'inspector-empty';
      emptyMsg.textContent = t('editor.inspector.empty');
      this.container.appendChild(emptyMsg);
      return;
    }

    // Default sectorId to 'center' if undefined for non-audio and non-group
    if (
      this.selectedEvent.type !== 'audio' &&
      this.selectedEvent.type !== 'group' &&
      this.selectedEvent.sectorId === undefined
    ) {
      this.selectedEvent.sectorId = 'center';
    }

    const typeKey = this.selectedEvent.type === 'audio'
      ? 'audio'
      : (this.selectedEvent.type === 'group' ? 'group' : 'event');

    if (typeKey === 'event') {
      const comp = resolveFireworkComposition(this.selectedEvent);
      if (this.selectedEvent.shapeType === undefined) {
        this.selectedEvent.shapeType = comp.shape;
      }
      if (this.selectedEvent.dynamicsType === undefined) {
        this.selectedEvent.dynamicsType = comp.dynamics;
      }
      if (this.selectedEvent.pistil === undefined) {
        this.selectedEvent.pistil = comp.modifiers.pistil;
      }
      if (this.selectedEvent.instantBurst === undefined) {
        this.selectedEvent.instantBurst = comp.modifiers.instantBurst;
      }
      if (this.selectedEvent.effects === undefined) {
        this.selectedEvent.effects = comp.effects;
      }
    }

    // Default cometTrail based on preset if undefined
    if (
      typeKey === 'event' &&
      this.selectedEvent.cometTrail === undefined
    ) {
      const presetName = typeof this.selectedEvent.preset === 'string'
        ? this.selectedEvent.preset
        : (this.selectedEvent.preset?.shellType || '');
      if (
        presetName.includes('notrail') ||
        presetName.includes('no_trail')
      ) {
        this.selectedEvent.cometTrail = 'none';
      } else if (presetName.includes('thick')) {
        this.selectedEvent.cometTrail = 'thick';
      } else {
        this.selectedEvent.cometTrail = 'normal';
      }
    }
    const groups = this.getSchema()[typeKey];

    if (typeKey === 'event') {
      const {
        tabsBar,
        tabButtons
      } = buildInspectorTabsBar({
        activeTab: this.activeTab,
        selectedEvent: this.selectedEvent,
        onSelectTab: (tabId) => this.setActiveTab(tabId)
      });
      this.tabButtons = tabButtons;
      this.container.appendChild(tabsBar);
    }

    groups.forEach(group => {
      // Check visibility condition
      if (group.visibleIf && !group.visibleIf(this.selectedEvent)) {
        return;
      }

      const accordion = document.createElement('div');
      accordion.className = `inspector-accordion inspector-group-${group.groupKey}`;
      accordion.dataset.groupKey = group.groupKey;
      if (
        typeKey === 'event' &&
        !isGroupVisibleInTab(
          group.groupKey,
          this.activeTab
        )
      ) {
        if (accordion.classList && typeof accordion.classList.add === 'function') {
          accordion.classList.add('is-tab-hidden');
        }
      }

      const header = document.createElement('div');
      const isCollapsed = this.collapsedGroups[group.groupKey] === true;
      header.className = `inspector-accordion-header ${!isCollapsed ? 'active' : ''}`;

      const titleWrapper = document.createElement('div');
      titleWrapper.style.display = 'flex';
      titleWrapper.style.alignItems = 'center';
      titleWrapper.style.gap = '6px';

      const titleSpan = document.createElement('span');
      titleSpan.textContent = t(`editor.inspector.groups.${group.groupKey}`);
      titleWrapper.appendChild(titleSpan);

      if (
        hasGroupActiveConfig(
          group.groupKey,
          this.selectedEvent
        )
      ) {
        const activeDot = document.createElement('span');
        activeDot.className = 'inspector-group-active-dot';
        titleWrapper.appendChild(activeDot);
      }

      if (group.groupKey === 'geometryOffsets') {
        const helpIcon = document.createElement('span');
        helpIcon.className = 'inspector-help-icon';
        helpIcon.textContent = '[?]';
        helpIcon.title = t('editor.inspector.help.geometryOffsetsTooltip') || 'Help';

        helpIcon.addEventListener('click', (e) => {
          e.stopPropagation();
          this.showHelpState[group.groupKey] = !this.showHelpState[group.groupKey];
          if (this.showHelpState[group.groupKey]) {
            this.collapsedGroups[group.groupKey] = false;
          }
          this.render();
        });
        titleWrapper.appendChild(helpIcon);
      }

      const arrowSpan = document.createElement('span');
      arrowSpan.className = 'inspector-accordion-chevron';
      arrowSpan.innerHTML =
        '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
        '<polyline points="4 6 8 10 12 6"></polyline>' +
        '</svg>';

      header.appendChild(titleWrapper);
      header.appendChild(arrowSpan);
      accordion.appendChild(header);

      if (group.groupKey === 'geometryOffsets' && this.showHelpState[group.groupKey]) {
        const helpBanner = document.createElement('div');
        helpBanner.className = 'inspector-help-banner';
        helpBanner.textContent = t('editor.inspector.help.geometryOffsets');
        accordion.appendChild(helpBanner);
      }

      const collapseWrapper = document.createElement('div');
      collapseWrapper.className = 'inspector-accordion-collapse';

      const content = document.createElement('div');
      content.className = 'inspector-accordion-content';

      header.addEventListener('click', () => {
        const nextCollapsed = !(this.collapsedGroups[group.groupKey] === true);
        this.collapsedGroups[group.groupKey] = nextCollapsed;
        applyAccordionCollapsedState({
          accordion,
          header,
          collapseWrapper,
          arrowSpan,
          isCollapsed: nextCollapsed
        });
      });

      applyAccordionCollapsedState({
        accordion,
        header,
        collapseWrapper,
        arrowSpan,
        isCollapsed
      });

      this.accordionRefs.push({
        groupKey: group.groupKey,
        accordion
      });

      if (true) {

        if (group.customRender) {
          if (group.groupKey === 'beatSettings') {
            this.renderBeatSettings(content);
          } else if (group.groupKey === 'nestedStages') {
            this.renderNestedStages(content);
          } else if (group.groupKey === 'secondBurst') {
            this.renderSecondBurst(content);
          } else if (group.groupKey === 'waveCurveSettings') {
            this.renderWaveCurveEditor(content);
          }
        } else if (group.fields) {
          group.fields.forEach(field => {
            if (field.visibleIf && !field.visibleIf(this.selectedEvent)) {
              return;
            }

            const fieldWrapper = document.createElement('div');
            if (!fieldWrapper.dataset) {
              fieldWrapper.dataset = {};
            }
            fieldWrapper.dataset.fieldName = field.name;
            fieldWrapper.dataset.groupKey = group.groupKey;
            if (field.span === 2) {
              fieldWrapper.className = 'inspector-field-span-2';
            }

            if (field.type === 'color-badges') {
              this.renderColorBadges(fieldWrapper);
            } else if (field.type === 'trail-color') {
              this.renderTrailColorControl(fieldWrapper);
            } else if (field.type === 'angle') {
              this.renderAngleDial(fieldWrapper, field);
            } else if (field.type === 'checkbox') {
              this.renderCheckbox(fieldWrapper, field);
            } else if (field.type === 'effect-chips') {
              this.renderEffectChips(fieldWrapper, field);
            } else if (field.type === 'slider') {
              this.renderSlider(fieldWrapper, field);
            } else {
              this.renderStandardInput(fieldWrapper, field);
            }

            content.appendChild(fieldWrapper);
          });
        }

        collapseWrapper.appendChild(content);
        accordion.appendChild(collapseWrapper);
      }

      this.container.appendChild(accordion);
    });

    // Delete Button
    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'inspector-delete-btn';
    deleteBtn.textContent = isBatch
      ? `${t('editor.inspector.batchDeleteBtn') || 'Delete Selected Blocks'} (${this.selectedEvents.length})`
      : (t('editor.inspector.deleteBtn') || 'Delete Sequence');
    deleteBtn.addEventListener('click', () => {
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((t) => {
        t._deleted = true;
      });
      this.onUpdate();
      this.hide();
    });
    this.container.appendChild(deleteBtn);
  }

  renderStandardInput(parent, field) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const isBatch = this.isBatchMode();
    const isMixed = this.isMixedValue(field.name);
    let currentEventValue = isMixed ? undefined : targetEvent[field.name];
    if (
      currentEventValue === undefined &&
      !isMixed &&
      targetEvent.type === 'audio' &&
      (field.name === 'audioStartTime' || field.name === 'audioEndTime')
    ) {
      const trimInfo = resolveAudioTrim(targetEvent);
      currentEventValue = trimInfo[field.name];
    }
    if (currentEventValue === undefined && targetEvent.sound && !isMixed) {
      if (field.name === 'launchSound') currentEventValue = targetEvent.sound.launch;
      else if (field.name === 'burstSound') currentEventValue = targetEvent.sound.burst;
      else if (field.name === 'crackleSound') currentEventValue = targetEvent.sound.crackle;
      else if (field.name === 'soundVolume') currentEventValue = targetEvent.sound.volumeMultiplier;
    }

    const label = document.createElement('label');
    label.className = 'inspector-label';
    label.textContent = t(`editor.inspector.fields.${field.labelKey}`);
    this.attachLabelTooltip(label, field.labelKey || field.name);
    parent.appendChild(label);

    if (field.name === 'time' && isBatch) {
      const input = document.createElement('input');
      input.className = 'inspector-input';
      input.dataset.fieldName = field.name;
      input.type = 'text';
      input.disabled = true;
      input.value = '';
      input.placeholder = t('editor.inspector.individualTime') || 'Individual Time';
      input.title = t('editor.inspector.individualTimeTooltip') || 'Timeline positions are preserved. Drag blocks on timeline to move together.';
      input.style.opacity = '0.6';
      input.style.cursor = 'not-allowed';
      parent.appendChild(input);
      return;
    }

    const handleValueChange = (
      rawVal,
      shouldEmitGuideEvent = true
    ) => {
      let val = rawVal;
      if (field.type === 'number') {
        val = val === '' ? undefined : parseFloat(val);
      }

      this.triggerUpdate('beforeChange');
      const targets = this.getBatchTargets();

      targets.forEach((target) => {
        if (
          target.type === 'audio' &&
          (field.name === 'audioStartTime' || field.name === 'audioEndTime')
        ) {
          applyAudioTrimBounds(
            target,
            { [field.name]: val }
          );
          return;
        }
        if (val === '' || val === undefined) {
          if (field.name === 'sectorId') {
            target[field.name] = '';
          } else {
            delete target[field.name];
          }
        } else {
          target[field.name] = val;
        }

        if (field.name === 'textWord' || field.name === 'textScale') {
          delete target.textPoints;
          delete target._glyphCacheKey;
        }

        if (
          field.name === 'launchSound' ||
          field.name === 'burstSound' ||
          field.name === 'crackleSound' ||
          field.name === 'soundVolume'
        ) {
          if (!target.sound) target.sound = {};
          if (field.name === 'launchSound') {
            if (val) {
              target.sound.launch = val;
              target.launchSound = val;
            } else {
              delete target.sound.launch;
              delete target.launchSound;
            }
          } else if (field.name === 'burstSound') {
            if (val) {
              target.sound.burst = val;
              target.burstSound = val;
            } else {
              delete target.sound.burst;
              delete target.burstSound;
            }
          } else if (field.name === 'crackleSound') {
            if (val) {
              target.sound.crackle = val;
              target.crackleSound = val;
            } else {
              delete target.sound.crackle;
              delete target.crackleSound;
            }
          } else if (field.name === 'soundVolume') {
            if (val !== undefined && !isNaN(val)) {
              target.sound.volumeMultiplier = val;
              target.soundVolume = val;
            } else {
              delete target.sound.volumeMultiplier;
              delete target.soundVolume;
            }
          }
          if (Object.keys(target.sound).length === 0) {
            delete target.sound;
          }
        }

        if (field.name === 'preset') {
          if (val !== 'multiNested' && val !== 'multi_nested') {
            delete target.multiNested;
            delete target.stages;
            delete target.nestingMode;
            delete target._selectedTemplateKey;
          } else {
            target.multiNested = true;
          }

          const isCometKey = (key) => {
            const k = String(key || '').toLowerCase();
            return k === 'comet' || k.startsWith('comet_') || k.includes('comet');
          };
          if (target.type === 'sequence' || target.type === 'cometsequence') {
            if (val && isCometKey(val)) {
              target.type = 'cometsequence';
            } else if (val && !isCometKey(val) && val !== 'random') {
              target.type = 'sequence';
            }
          }

          // Clean up all optical effect flags from previous preset
          AVAILABLE_EFFECT_TAGS.forEach((eff) => {
            delete target[eff.key];
          });
          delete target.strobe;
          delete target.crackle;
          delete target.ghost;
          delete target.ghostFlare;
          delete target.flow;
          delete target.noTrail;
          delete target.noBurst;
          delete target.crossette;

          if (val) {
            const template = getTemplateForPreset(val);
            if (template) {
              target.shapeType = template.shape;
              target.dynamicsType = template.dynamics;
              target.pistil = template.modifiers.pistil;
              target.instantBurst = template.modifiers.instantBurst;
              target.effects = [...template.effects];
            }
          } else {
            target.effects = [];
          }
        }

        if (field.name === 'pattern') {
          if (val === 'sweep-custom-curve') {
            if (!target.wavePreset) {
              target.wavePreset = 'arch';
            }
            if (!Array.isArray(target.wavePoints) || target.wavePoints.length === 0) {
              target.wavePoints = generateWavePreset(target.wavePreset, target.count || 12);
            }
          }
        }
      });

      this.triggerUpdate();
      if (field.type === 'select') {
        this.render();
      }
      if (shouldEmitGuideEvent) {
        this.emitFieldChanged(
          field.name,
          val
        );
      }
    };

    let input;
    if (field.type === 'select') {
      let optionsList;
      let customSelectGroups = null;

      if (field.name === 'preset') {
        customSelectGroups = [
          { id: 'all', label: t('editor.inspector.filterAll') || 'All' },
          { id: 'shell', label: t('editor.inspector.groupShell') || 'Shell' },
          { id: 'comet', label: t('editor.inspector.groupComet') || 'Comet' }
        ];

        const isCometKey = (key) => {
          const k = String(key || '').toLowerCase();
          return k === 'comet' || k.startsWith('comet_') || k.includes('comet');
        };

        const allPresetKeys = [...field.options];
        if (currentEventValue && !allPresetKeys.includes(currentEventValue)) {
          allPresetKeys.push(currentEventValue);
        }

        const hasRandom = allPresetKeys.includes('random');
        const nonRandom = allPresetKeys.filter((opt) => opt !== '' && opt !== 'random');

        const shellKeys = nonRandom
          .filter((k) => !isCometKey(k))
          .sort((a, b) => {
            if (a === 'multi_nested' || a === 'multiNested') return -1;
            if (b === 'multi_nested' || b === 'multiNested') return 1;
            const labelA = getEnglishOptionLabel('preset', a);
            const labelB = getEnglishOptionLabel('preset', b);
            return labelA.localeCompare(labelB, 'en', { sensitivity: 'base' });
          });

        const cometKeys = nonRandom
          .filter((k) => isCometKey(k))
          .sort((a, b) => {
            if (a === 'comet_cluster_notrail') return -1;
            if (b === 'comet_cluster_notrail') return 1;
            const labelA = getEnglishOptionLabel('preset', a);
            const labelB = getEnglishOptionLabel('preset', b);
            return labelA.localeCompare(labelB, 'en', { sensitivity: 'base' });
          });

        const shellHeaderTitle = t('editor.inspector.groupShellTitle') || 'Shell Presets';
        const cometHeaderTitle = t('editor.inspector.groupCometTitle') || 'Comet Presets';

        optionsList = [];
        if (hasRandom) {
          optionsList.push({
            value: 'random',
            label: t('editor.inspector.options.preset.random') || 'Random',
            group: 'all'
          });
        }

        shellKeys.forEach((opt) => {
          const translationKey = `editor.inspector.options.preset.${opt}`;
          let translated = t(translationKey);
          if (translated === translationKey) {
            const snakeKey = String(opt).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
            const snakeTranslationKey = `editor.inspector.options.preset.${snakeKey}`;
            const snakeTranslated = t(snakeTranslationKey);
            if (snakeTranslated !== snakeTranslationKey) {
              translated = snakeTranslated;
            }
          }
          const fallbackLabel = formatOptionLabelFallback(opt);
          optionsList.push({
            value: opt,
            label: translated === translationKey ? fallbackLabel : translated,
            group: 'shell',
            groupLabel: shellHeaderTitle
          });
        });

        cometKeys.forEach((opt) => {
          const translationKey = `editor.inspector.options.preset.${opt}`;
          let translated = t(translationKey);
          if (translated === translationKey) {
            const snakeKey = String(opt).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
            const snakeTranslationKey = `editor.inspector.options.preset.${snakeKey}`;
            const snakeTranslated = t(snakeTranslationKey);
            if (snakeTranslated !== snakeTranslationKey) {
              translated = snakeTranslated;
            }
          }
          const fallbackLabel = formatOptionLabelFallback(opt);
          optionsList.push({
            value: opt,
            label: translated === translationKey ? fallbackLabel : translated,
            group: 'comet',
            groupLabel: cometHeaderTitle
          });
        });
      } else {
        const sortedOptions = [...field.options].sort((a, b) => {
          if (a === '') return -1;
          if (b === '') return 1;
          if (field.name === 'pattern') {
            if (a === 'sweep-custom-curve') return -1;
            if (b === 'sweep-custom-curve') return 1;
          }
          if (a === 'random') return -1;
          if (b === 'random') return 1;
          const labelA = getEnglishOptionLabel(field.name, a);
          const labelB = getEnglishOptionLabel(field.name, b);
          return labelA.localeCompare(labelB, 'en', { sensitivity: 'base' });
        });

        if (currentEventValue && !sortedOptions.includes(currentEventValue)) {
          sortedOptions.push(currentEventValue);
        }

        optionsList = sortedOptions.map((opt) => {
          const lookupKey = opt === '' ? 'empty' : opt;
          const translationKey = `editor.inspector.options.${field.name}.${lookupKey}`;
          let translated = t(translationKey);
          if (translated === translationKey) {
            const snakeKey = String(lookupKey).replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
            const snakeTranslationKey = `editor.inspector.options.${field.name}.${snakeKey}`;
            const snakeTranslated = t(snakeTranslationKey);
            if (snakeTranslated !== snakeTranslationKey) {
              translated = snakeTranslated;
            }
          }
          const fallbackLabel = formatOptionLabelFallback(opt || 'random');
          return {
            value: opt,
            label: translated === translationKey ? fallbackLabel : translated
          };
        });
      }

      let previewCategory = null;
      if (field.name === 'shape' || field.name === 'shapeType') {
        previewCategory = PREVIEW_CATEGORIES.SHAPE;
      } else if (
        field.name === 'dynamics' ||
        field.name === 'dynamicsType' ||
        field.name === 'ascentSubShellType'
      ) {
        previewCategory = PREVIEW_CATEGORIES.DYNAMICS;
      } else if (field.name === 'preset') {
        previewCategory = PREVIEW_CATEGORIES.PRESET;
      } else if (field.name === 'pattern') {
        previewCategory = PREVIEW_CATEGORIES.PATTERN;
      }

      const customSelect = new CustomSelect({
        options: optionsList,
        value: currentEventValue !== undefined ? currentEventValue : '',
        placeholder: isMixed
          ? (t('editor.inspector.mixedValues') || 'Mixed Values')
          : undefined,
        category: previewCategory,
        fieldName: field.name,
        groups: customSelectGroups,
        onChange: (val) => handleValueChange(val)
      });
      input = customSelect.element;

      if (field.name === 'preset') {
        const autoCaptureBtn = document.createElement('button');
        autoCaptureBtn.className = 'preset-hub-auto-capture-btn';
        autoCaptureBtn.type = 'button';
        autoCaptureBtn.title = t('editor.presetHub.autoCaptureBlockTitle') || 'Auto-capture 480p preview and save to library';
        autoCaptureBtn.textContent = t('editor.presetHub.saveToLibraryButton') || 'Save to Library';
        autoCaptureBtn.style.padding = '2px 7px';
        autoCaptureBtn.style.fontSize = '10px';
        autoCaptureBtn.style.fontWeight = '600';
        autoCaptureBtn.style.borderRadius = '3px';
        autoCaptureBtn.style.border = '1px solid rgba(16, 185, 129, 0.45)';
        autoCaptureBtn.style.background = 'rgba(16, 185, 129, 0.14)';
        autoCaptureBtn.style.color = '#34d399';
        autoCaptureBtn.style.cursor = 'pointer';
        autoCaptureBtn.style.marginLeft = 'auto';
        autoCaptureBtn.style.marginRight = '4px';

        autoCaptureBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          globalEventBus.emit(
            'preset-hub:auto-capture',
            this.selectedEvent
          );
        });

        const hubBtn = document.createElement('button');
        hubBtn.className = 'preset-hub-open-btn';
        hubBtn.type = 'button';
        hubBtn.title = t('editor.presetHub.browseLibrary') || 'Open Preset Library';
        hubBtn.textContent = t('editor.presetHub.libraryButton') || 'Library';
        hubBtn.style.padding = '2px 7px';
        hubBtn.style.fontSize = '10px';
        hubBtn.style.fontWeight = '600';
        hubBtn.style.borderRadius = '3px';
        hubBtn.style.border = '1px solid rgba(0, 229, 255, 0.4)';
        hubBtn.style.background = 'rgba(0, 229, 255, 0.12)';
        hubBtn.style.color = '#00e5ff';
        hubBtn.style.cursor = 'pointer';

        hubBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          globalEventBus.emit('preset-hub:open');
        });

        label.style.display = 'flex';
        label.style.alignItems = 'center';
        label.appendChild(autoCaptureBtn);
        label.appendChild(hubBtn);
      }
    } else {
      input = document.createElement('input');
      input.className = 'inspector-input';
      input.dataset.fieldName = field.name;
      input.type = field.type;
      if (field.step) input.step = field.step;
      input.value = currentEventValue !== undefined ? currentEventValue : '';

      if (isMixed) {
        input.placeholder = t('editor.inspector.mixedValues') || 'Mixed Values';
      } else if (field.name === 'soundVolume') {
        input.placeholder = '1.0';
      } else if (field.name === 'textWord') {
        input.placeholder = 'HELLO';
      }

      input.addEventListener('focus', () => {
        this.isEditing = true;
      });

      input.addEventListener('blur', () => {
        this.isEditing = false;
        this.onUpdate(); // Final sync on blur
      });

      input.addEventListener('input', (e) => {
        handleValueChange(
          e.target.value,
          false
        );
      });

      input.addEventListener('change', (e) => {
        handleValueChange(
          e.target.value,
          true
        );
      });
    }

    if (
      field.name === 'launchSound' ||
      field.name === 'burstSound' ||
      field.name === 'crackleSound'
    ) {
      const inputGroup = document.createElement('div');
      inputGroup.className = 'inspector-input-group';
      inputGroup.appendChild(input);

      const testBtn = document.createElement('button');
      testBtn.type = 'button';
      testBtn.className = 'inspector-sound-test-btn';
      testBtn.textContent = t('editor.inspector.auditionSoundBtn') || 'Test';
      testBtn.title = t('editor.inspector.auditionSoundTooltip') || 'Play sound preview';
      testBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const stage = field.name.replace('Sound', '');
        const profile = currentEventValue || 'standard';
        globalEventBus.emit('audio:preview', {
          stage,
          profile
        });
      });
      inputGroup.appendChild(testBtn);
      parent.appendChild(inputGroup);
      return;
    }

    parent.appendChild(input);
  }

  renderCheckbox(parent, field) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const isMixed = this.isMixedValue(field.name);
    const container = document.createElement('label');
    container.className = 'inspector-checkbox-container';

    const input = document.createElement('input');
    input.className = 'inspector-checkbox';
    input.type = 'checkbox';
    input.dataset.fieldName = field.name;
    input.checked = !isMixed && !!targetEvent[field.name];
    if (isMixed) {
      input.indeterminate = true;
    }

    input.addEventListener('change', (e) => {
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      const isChecked = e.target.checked;

      targets.forEach((target) => {
        if (isChecked) {
          target[field.name] = true;
          if (field.name === 'useAngle' && target.angle === undefined) {
            target.angle = 0;
          }
          if (field.name === 'secondBurstEnabled') {
            if (!target.secondBurst) {
              target.secondBurst = {
                enabled: true,
                childShells: [
                  {
                    ratio: 0.20,
                    triggerTiming: 0.50,
                    distributionMode: 'random',
                    shapeType: 'sphere',
                    dynamicsType: 'standard',
                    color: '#ffd700',
                    scale: 0.35,
                    effects: ['strobe']
                  }
                ]
              };
            } else {
              target.secondBurst.enabled = true;
            }
          }
        } else {
          delete target[field.name];
          if (field.name === 'useAngle') {
            delete target.angle;
          }
          if (field.name === 'secondBurstEnabled') {
            if (target.secondBurst) {
              target.secondBurst.enabled = false;
            }
          }
        }
      });
      this.onUpdate();
      this.render();
      this.emitFieldChanged(field.name);
    });

    container.appendChild(input);
    const span = document.createElement('span');
    span.textContent = t(`editor.inspector.fields.${field.labelKey}`);
    container.appendChild(span);
    this.attachLabelTooltip(container, field.labelKey || field.name);

    parent.appendChild(container);
  }

  renderSlider(parent, field) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const isBatch = this.isBatchMode();
    const isMixed = this.isMixedValue(field.name);

    const defVal = field.defaultValue !== undefined
      ? field.defaultValue
      : (parseFloat(field.min) || 0);
    let rawVal = isMixed ? undefined : targetEvent[field.name];
    if (rawVal === undefined && field.name === 'soundVolume' && targetEvent.sound && !isMixed) {
      rawVal = targetEvent.sound.volumeMultiplier;
    }
    const currentVal = (rawVal !== undefined && !isNaN(Number(rawVal)))
      ? Number(rawVal)
      : defVal;

    const header = document.createElement('div');
    header.className = 'inspector-slider-header';

    const label = document.createElement('label');
    label.className = 'inspector-label';
    label.textContent = t(`editor.inspector.fields.${field.labelKey}`);
    this.attachLabelTooltip(label, field.labelKey || field.name);
    header.appendChild(label);

    const valueBadge = document.createElement('input');
    valueBadge.type = 'text';
    valueBadge.className = 'inspector-slider-value inspector-slider-input';
    valueBadge.dataset.fieldName = field.name;
    valueBadge.spellcheck = false;
    valueBadge.autocomplete = 'off';
    const formatFn = typeof field.formatValue === 'function'
      ? field.formatValue
      : (v) => String(Number(v).toFixed(1));

    const initialBadgeText = isMixed
      ? (t('editor.inspector.mixed') || 'Mixed')
      : formatFn(currentVal);
    valueBadge.value = initialBadgeText;
    valueBadge.textContent = initialBadgeText;
    header.appendChild(valueBadge);

    parent.appendChild(header);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'inspector-slider';
    slider.dataset.fieldName = field.name;
    slider.min = field.min || '0';
    slider.max = field.max || '100';
    slider.step = field.step || '1';
    const minVal = parseFloat(slider.min) || 0;
    const maxVal = parseFloat(slider.max) || 100;
    slider.value = String(Math.max(minVal, Math.min(maxVal, currentVal)));

    slider.addEventListener('pointerdown', () => {
      this.triggerUpdate('beforeChange');
    });

    const applySliderValue = (val) => {
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target[field.name] = val;
        if (field.name === 'soundVolume') {
          if (!target.sound) target.sound = {};
          target.sound.volumeMultiplier = val;
          target.soundVolume = val;
        }
      });
    };

    slider.addEventListener('input', (e) => {
      const liveVal = parseFloat(e.target.value);
      previousValidVal = liveVal;
      const formatted = formatFn(liveVal);
      valueBadge.value = formatted;
      valueBadge.textContent = formatted;
      applySliderValue(liveVal);
      this.triggerUpdate();
    });

    slider.addEventListener('change', (e) => {
      const finalVal = parseFloat(e.target.value);
      previousValidVal = finalVal;
      applySliderValue(finalVal);
      this.triggerUpdate();
      this.emitFieldChanged(field.name);
    });

    // Inline typing interaction for valueBadge
    let previousValidVal = currentVal;
    valueBadge.addEventListener('focus', () => {
      this.triggerUpdate('beforeChange');
      let latestVal = targetEvent[field.name];
      if (latestVal === undefined && field.name === 'soundVolume' && targetEvent.sound) {
        latestVal = targetEvent.sound.volumeMultiplier;
      }
      previousValidVal = (latestVal !== undefined && !isNaN(Number(latestVal)))
        ? Number(latestVal)
        : (parseFloat(slider.value) || defVal);
      const currentText = String(valueBadge.value || valueBadge.textContent || '');
      if (currentText.endsWith('x') || currentText.endsWith('X')) {
        const rawNum = currentText.slice(0, -1).trim();
        valueBadge.value = rawNum;
        valueBadge.textContent = rawNum;
      }
      if (typeof valueBadge.select === 'function') {
        valueBadge.select();
      }
    });

    const commitInput = () => {
      let raw = String(valueBadge.value || valueBadge.textContent || '').trim();
      if (raw.endsWith('x') || raw.endsWith('X')) {
        raw = raw.slice(0, -1).trim();
      }
      raw = raw.replace(',', '.');
      const parsed = parseFloat(raw);
      const min = parseFloat(field.min) || 0;
      const max = parseFloat(field.max) || 100;
      const step = parseFloat(field.step) || 0.05;

      if (isNaN(parsed)) {
        const fallbackText = formatFn(previousValidVal);
        valueBadge.value = fallbackText;
        valueBadge.textContent = fallbackText;
        const sliderClamped = Math.max(min, Math.min(max, previousValidVal));
        slider.value = String(sliderClamped);
        return;
      }

      // Soft bounds: slider bounds [min, max] are visual suggestions. Direct numeric input allows exceeding bounds.
      const safeFloor = (min >= 0 || field.name === 'soundVolume') ? 0 : -Infinity;
      const finalVal = Math.max(safeFloor, parseFloat(parsed.toFixed(4)));
      previousValidVal = finalVal;

      const sliderClamped = Math.max(min, Math.min(max, finalVal));
      slider.value = String(sliderClamped);
      const formatted = formatFn(finalVal);
      valueBadge.value = formatted;
      valueBadge.textContent = formatted;
      applySliderValue(finalVal);
      this.triggerUpdate();
    };

    valueBadge.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        commitInput();
        if (typeof valueBadge.blur === 'function') valueBadge.blur();
      } else if (e.key === 'Escape') {
        if (typeof e.preventDefault === 'function') e.preventDefault();
        const fallbackText = formatFn(previousValidVal);
        valueBadge.value = fallbackText;
        valueBadge.textContent = fallbackText;
        const min = parseFloat(field.min) || 0;
        const max = parseFloat(field.max) || 100;
        const sliderClamped = Math.max(min, Math.min(max, previousValidVal));
        slider.value = String(sliderClamped);
        if (typeof valueBadge.blur === 'function') valueBadge.blur();
      }
    });

    valueBadge.addEventListener('blur', () => {
      commitInput();
    });

    parent.appendChild(slider);
  }

  renderToggleModifiers(parent, targetEvent) {
    const wrapper = document.createElement('div');
    wrapper.className = 'inspector-toggle-modifiers';
    wrapper.style.marginBottom = '8px';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.alignItems = 'center';
    header.style.marginBottom = '4px';

    const title = document.createElement('label');
    title.className = 'inspector-label';
    title.style.margin = '0';
    title.style.fontWeight = '600';
    title.style.fontSize = '12px';
    title.style.color = '#e2e8f0';
    const rawTitle = t('editor.inspector.triggeredEffects')
      || t('editor.inspector.characteristics');
    title.textContent = (rawTitle && rawTitle !== 'editor.inspector.triggeredEffects')
      ? rawTitle
      : 'Triggered Effects';
    header.appendChild(title);
    wrapper.appendChild(header);

    const chipsRow = document.createElement('div');
    chipsRow.style.display = 'grid';
    chipsRow.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
    chipsRow.style.alignItems = 'center';
    chipsRow.style.gap = '5px';
    chipsRow.style.width = '100%';

    TOGGLE_MODIFIER_TAGS.forEach((mod) => {
      const targets = this.getBatchTargets();
      const checkKeyActive = (evt) => {
        if (mod.key === 'burst-smoke') {
          return Boolean(
            evt.burstSmoke
            || evt['burst-smoke']
            || evt.burst_smoke
            || (Array.isArray(evt.effects) && evt.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === 'burst-smoke'))
          );
        }
        if (mod.key === 'pistil') {
          return Boolean(
            evt.pistil
            || (Array.isArray(evt.effects) && evt.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === 'pistil'))
          );
        }
        if (mod.key === 'apex-hang') return Boolean(evt.apexHang || evt['apex-hang']);
        if (mod.key === 'long-burn') return Boolean(evt.longBurn || evt['long-burn']);
        if (mod.key === 'slow-burst') return Boolean(evt.slowBurst || evt['slow-burst'] || evt.slow_burst);
        if (mod.key === 'cascade-wave') {
          return Boolean(
            evt.cascadeWave
            || evt['cascade-wave']
            || evt.cascade_wave
            || (Array.isArray(evt.effects) && evt.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === 'cascade-wave'))
          );
        }
        if (mod.key === 'terminal-flare') {
          return Boolean(
            evt.terminalFlare
            || evt['terminal-flare']
            || evt.terminal_flare
            || (Array.isArray(evt.effects) && evt.effects.some((e) => {
              const k = (typeof e === 'object' && e !== null ? (e.type || e.key) : e);
              return k === 'terminal-flare' || k === 'terminal_flare' || k === 'burnout-flash' || k === 'burnout_flash';
            }))
          );
        }
        return Boolean(evt[mod.key]);
      };

      const allActive = targets.every(checkKeyActive);
      const someActive = targets.some(checkKeyActive);
      const isMixed = someActive && !allActive;

      const isBurstSmokeChip = mod.key === 'burst-smoke';
      const chip = document.createElement(isBurstSmokeChip ? 'div' : 'button');
      if (!isBurstSmokeChip) {
        chip.type = 'button';
      } else {
        if (typeof chip.setAttribute === 'function') {
          chip.setAttribute('role', 'button');
        }
        chip.tabIndex = 0;
        chip.style.userSelect = 'none';
      }
      chip.className = 'inspector-modifier-chip';
      chip.dataset.key = mod.key;
      chip.style.display = 'inline-flex';
      chip.style.alignItems = 'center';
      chip.style.justifyContent = isBurstSmokeChip ? 'space-between' : 'center';
      chip.style.gap = isBurstSmokeChip ? '6px' : '0';
      chip.style.width = '100%';
      chip.style.height = '24px';
      chip.style.boxSizing = 'border-box';
      chip.style.lineHeight = '1';
      chip.style.fontFamily = 'inherit';
      chip.style.padding = '0 8px';
      chip.style.fontSize = '10.5px';
      chip.style.whiteSpace = 'nowrap';
      chip.style.overflow = 'hidden';
      chip.style.textOverflow = 'ellipsis';
      chip.style.borderRadius = '4px';
      chip.style.cursor = 'pointer';

      if (allActive) {
        chip.style.border = '1px solid #38bdf8';
        chip.style.background = 'rgba(56, 189, 248, 0.25)';
        chip.style.color = '#ffffff';
        chip.style.fontWeight = '600';
      } else if (isMixed) {
        chip.style.border = '1px dashed #ffb703';
        chip.style.background = 'rgba(255, 183, 3, 0.15)';
        chip.style.color = '#ffb703';
        chip.style.fontWeight = '600';
      } else {
        chip.style.border = '1px solid rgba(255, 255, 255, 0.15)';
        chip.style.background = 'rgba(255, 255, 255, 0.05)';
        chip.style.color = '#94a3b8';
        chip.style.fontWeight = 'normal';
      }
      chip.style.transition = 'all 0.15s ease';

      const label = t(`editor.inspector.fields.${mod.labelKey}`)
        || en?.editor?.inspector?.fields?.[mod.labelKey]
        || mod.key;

      if (isBurstSmokeChip) {
        const labelSpan = document.createElement('span');
        labelSpan.textContent = label;
        chip.appendChild(labelSpan);

        const primaryTarget = targets[0];
        const currentSmokeHex = (primaryTarget?.customSmokeColor && primaryTarget?.smokeColor)
          ? primaryTarget.smokeColor
          : '#ffffff';

        const smokeColorSwatch = document.createElement('span');
        smokeColorSwatch.className = 'burst-smoke-color-swatch';
        smokeColorSwatch.title = t('editor.inspector.fields.customSmokeColor') || 'Custom Smoke Color';
        smokeColorSwatch.style.position = 'relative';
        smokeColorSwatch.style.display = 'inline-block';
        smokeColorSwatch.style.width = '12px';
        smokeColorSwatch.style.height = '12px';
        smokeColorSwatch.style.boxSizing = 'border-box';
        smokeColorSwatch.style.borderRadius = '50%';
        smokeColorSwatch.style.backgroundColor = currentSmokeHex;
        smokeColorSwatch.style.border = '1px solid rgba(255, 255, 255, 0.75)';
        smokeColorSwatch.style.boxShadow = '0 0 3px rgba(0, 0, 0, 0.45)';
        smokeColorSwatch.style.flexShrink = '0';
        smokeColorSwatch.style.overflow = 'hidden';
        smokeColorSwatch.style.cursor = 'pointer';
        smokeColorSwatch.style.transition = 'opacity 160ms ease, transform 160ms ease';
        smokeColorSwatch.style.opacity = allActive || isMixed ? '1' : '0.75';

        const smokeColorInput = document.createElement('input');
        smokeColorInput.type = 'color';
        smokeColorInput.className = 'burst-smoke-color-input';
        smokeColorInput.value = currentSmokeHex;
        smokeColorInput.title = t('editor.inspector.fields.customSmokeColor') || 'Custom Smoke Color';
        smokeColorInput.style.position = 'absolute';
        smokeColorInput.style.inset = '0';
        smokeColorInput.style.width = '100%';
        smokeColorInput.style.height = '100%';
        smokeColorInput.style.padding = '0';
        smokeColorInput.style.margin = '0';
        smokeColorInput.style.border = 'none';
        smokeColorInput.style.opacity = '0';
        smokeColorInput.style.cursor = 'pointer';

        smokeColorSwatch.addEventListener('click', (e) => {
          e.stopPropagation();
        });
        smokeColorSwatch.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        smokeColorInput.addEventListener('click', (e) => {
          e.stopPropagation();
        });
        smokeColorInput.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });

        const applySmokeColor = (hexValue) => {
          const normalized = String(hexValue || '#ffffff').toLowerCase();
          smokeColorSwatch.style.backgroundColor = normalized;
          const isDefaultWhite = normalized === '#ffffff' || normalized === '#f2f5f9';
          const currentTargets = this.getBatchTargets();
          currentTargets.forEach((evt) => {
            if (isDefaultWhite) {
              evt.customSmokeColor = false;
              delete evt.smokeColor;
            } else {
              evt.customSmokeColor = true;
              evt.smokeColor = normalized;
              evt.burstSmoke = true;
              evt['burst-smoke'] = true;
              if (!Array.isArray(evt.effects)) {
                evt.effects = [];
              }
              if (!evt.effects.some((item) => (typeof item === 'object' && item !== null ? (item.type || item.key) : item) === 'burst-smoke')) {
                evt.effects.push('burst-smoke');
              }
            }
          });
        };

        smokeColorInput.addEventListener('input', (e) => {
          e.stopPropagation();
          this.triggerUpdate('beforeChange');
          applySmokeColor(e.target.value);
          this.triggerUpdate();
        });

        smokeColorInput.addEventListener('change', (e) => {
          e.stopPropagation();
          applySmokeColor(e.target.value);
          this.render();
          this.emitFieldChanged('smokeColor');
        });

        smokeColorSwatch.appendChild(smokeColorInput);
        chip.appendChild(smokeColorSwatch);
      } else {
        chip.textContent = label;
      }
      this.attachLabelTooltip(chip, mod.key);

      chip.addEventListener('click', () => {
        this.triggerUpdate('beforeChange');
        const currentTargets = this.getBatchTargets();
        const currentlyAllActive = currentTargets.every(checkKeyActive);
        const nextState = !currentlyAllActive;

        currentTargets.forEach((evt) => {
          if (mod.key === 'burst-smoke') {
            if (nextState) {
              evt.burstSmoke = true;
              evt['burst-smoke'] = true;
            } else {
              delete evt.burstSmoke;
              delete evt['burst-smoke'];
              delete evt.burst_smoke;
            }
          } else if (mod.key === 'pistil') {
            evt.pistil = nextState;
          } else if (mod.key === 'apex-hang') {
            if (nextState) {
              evt.apexHang = true;
              evt['apex-hang'] = true;
            } else {
              delete evt.apexHang;
              delete evt['apex-hang'];
            }
          } else if (mod.key === 'long-burn') {
            if (nextState) {
              evt.longBurn = true;
              evt['long-burn'] = true;
            } else {
              delete evt.longBurn;
              delete evt['long-burn'];
            }
          } else if (mod.key === 'slow-burst') {
            if (nextState) {
              evt.slowBurst = true;
              evt['slow-burst'] = true;
            } else {
              delete evt.slowBurst;
              delete evt['slow-burst'];
              delete evt.slow_burst;
            }
          } else if (mod.key === 'cascade-wave') {
            if (nextState) {
              evt.cascadeWave = true;
              evt['cascade-wave'] = true;
            } else {
              delete evt.cascadeWave;
              delete evt['cascade-wave'];
              delete evt.cascade_wave;
            }
          } else if (mod.key === 'terminal-flare') {
            if (nextState) {
              evt.terminalFlare = true;
              evt['terminal-flare'] = true;
            } else {
              delete evt.terminalFlare;
              delete evt['terminal-flare'];
              delete evt.terminal_flare;
              delete evt.terminalFlareTriggerRatio;
              delete evt.terminalFlareDuration;
              delete evt.terminalFlareIntensity;
              delete evt.terminalFlareSizeMultiplier;
              delete evt.terminalFlareColor;
            }
          }

          if (!Array.isArray(evt.effects)) {
            evt.effects = [];
          }
          if (nextState) {
            if (!evt.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === mod.key)) {
              evt.effects.push(mod.key);
            }
          } else {
            evt.effects = evt.effects.filter(
              (e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) !== mod.key
            );
          }
        });

        this.triggerUpdate();
        this.render();
      });

      chipsRow.appendChild(chip);
    });

    wrapper.appendChild(chipsRow);

    const targets = this.getBatchTargets();
    this.renderCascadeWaveControls(
      wrapper,
      targetEvent,
      (prop, val) => {
        targets.forEach((evt) => {
          evt[prop] = val;
        });
      }
    );
    this.renderTerminalFlareControls(
      wrapper,
      targetEvent,
      (prop, val) => {
        targets.forEach((evt) => {
          evt[prop] = val;
        });
      }
    );
    this.renderTadpoleColorControls(
      wrapper,
      targetEvent,
      (prop, val) => {
        targets.forEach((evt) => {
          evt[prop] = val;
        });
      }
    );

    parent.appendChild(wrapper);
  }

  renderCascadeWaveControls(container, target, onBatchUpdate = null) {
    const isCascadeActive = Boolean(
      target.cascadeWave
      || target['cascade-wave']
      || target.cascade_wave
      || (Array.isArray(target.effects) && target.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === 'cascade-wave'))
    );
    if (!isCascadeActive) return;

    const row = document.createElement('div');
    row.className = 'inspector-cascade-wave-controls';
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '8px';
    row.style.marginTop = '6px';
    row.style.padding = '8px 10px';
    row.style.width = '100%';
    row.style.boxSizing = 'border-box';
    row.style.minWidth = '0';
    row.style.background = 'rgba(20, 184, 166, 0.08)';
    row.style.border = '1px solid rgba(20, 184, 166, 0.25)';
    row.style.borderRadius = '6px';

    // 1. Duration Slider
    const durationRow = document.createElement('div');
    durationRow.style.display = 'flex';
    durationRow.style.flexDirection = 'column';
    durationRow.style.gap = '3px';
    durationRow.style.minWidth = '0';

    const durationHeader = document.createElement('div');
    durationHeader.style.display = 'flex';
    durationHeader.style.alignItems = 'center';
    durationHeader.style.justifyContent = 'space-between';
    durationHeader.style.gap = '8px';

    const durationLabel = document.createElement('label');
    durationLabel.style.fontSize = '11px';
    durationLabel.style.color = '#94a3b8';
    durationLabel.style.whiteSpace = 'nowrap';
    durationLabel.textContent = t('editor.inspector.fields.cascadeDuration')
      || en?.editor?.inspector?.fields?.cascadeDuration
      || 'Cascade Duration';

    const currentDur = (target.cascadeDuration !== undefined && !isNaN(Number(target.cascadeDuration)))
      ? Number(target.cascadeDuration)
      : (FIREWORK_CONFIG?.CASCADE_WAVE?.defaultDuration ?? 0.60);

    const durationVal = document.createElement('span');
    durationVal.style.fontSize = '11px';
    durationVal.style.color = '#5eead4';
    durationVal.style.fontFamily = 'monospace';
    durationVal.style.textAlign = 'right';
    durationVal.textContent = `${currentDur.toFixed(2)}s`;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = (FIREWORK_CONFIG?.CASCADE_WAVE?.minDuration ?? 0.10).toString();
    slider.max = (FIREWORK_CONFIG?.CASCADE_WAVE?.maxDuration ?? 6.00).toString();
    slider.step = '0.05';
    slider.value = currentDur.toString();
    slider.style.width = '100%';
    slider.style.minWidth = '0';
    slider.style.margin = '0';
    slider.style.cursor = 'pointer';

    slider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) || 0.60;
      durationVal.textContent = `${val.toFixed(2)}s`;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('cascadeDuration', val);
      } else {
        target.cascadeDuration = val;
      }
      this.triggerUpdate();
    });

    durationHeader.appendChild(durationLabel);
    durationHeader.appendChild(durationVal);
    durationRow.appendChild(durationHeader);
    durationRow.appendChild(slider);
    row.appendChild(durationRow);

    // 2. Mode / Direction Dropdown
    const modeRow = document.createElement('div');
    modeRow.style.display = 'flex';
    modeRow.style.flexDirection = 'column';
    modeRow.style.gap = '4px';
    modeRow.style.minWidth = '0';

    const modeLabel = document.createElement('label');
    modeLabel.style.fontSize = '11px';
    modeLabel.style.color = '#94a3b8';
    modeLabel.style.whiteSpace = 'nowrap';
    modeLabel.textContent = t('editor.inspector.fields.cascadeMode')
      || en?.editor?.inspector?.fields?.cascadeMode
      || 'Wave Direction';

    const select = document.createElement('select');
    select.className = 'inspector-input';
    select.style.fontSize = '11px';
    select.style.padding = '3px 6px';
    select.style.width = '100%';
    select.style.minWidth = '0';
    select.style.background = '#1e293b';
    select.style.color = '#f8fafc';
    select.style.border = '1px solid rgba(255, 255, 255, 0.15)';
    select.style.borderRadius = '4px';

    const modeOptions = [
      {
        value: 'parallel-rings',
        labelKey: 'parallel-rings',
        defaultLabel: 'Parallel Rings'
      },
      {
        value: 'random-shuffle',
        labelKey: 'random-shuffle',
        defaultLabel: 'Random Shuffled Rings'
      },
      {
        value: 'parallel-rings-equator-out',
        labelKey: 'parallel-rings-equator-out',
        defaultLabel: 'Equator Outward'
      },
      {
        value: 'radial-outward',
        labelKey: 'radial-outward',
        defaultLabel: 'Radial Outward'
      },
      {
        value: 'radial-inward',
        labelKey: 'radial-inward',
        defaultLabel: 'Radial Inward'
      },
      {
        value: 'clockwise',
        labelKey: 'clockwise',
        defaultLabel: 'Clockwise'
      },
      {
        value: 'counter-clockwise',
        labelKey: 'counter-clockwise',
        defaultLabel: 'Counter Clockwise'
      }
    ];

    modeOptions.forEach((opt) => {
      const optionEl = document.createElement('option');
      optionEl.value = opt.value;
      optionEl.textContent = t(`editor.inspector.options.cascadeMode.${opt.labelKey}`)
        || en?.editor?.inspector?.options?.cascadeMode?.[opt.labelKey]
        || opt.defaultLabel;
      select.appendChild(optionEl);
    });

    const activeMode = target.cascadeMode || (FIREWORK_CONFIG?.CASCADE_WAVE?.defaultMode ?? 'parallel-rings');
    select.value = activeMode;

    select.addEventListener('change', (e) => {
      const val = e.target.value;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('cascadeMode', val);
      } else {
        target.cascadeMode = val;
      }
      this.triggerUpdate();
      this.render();
    });

    modeRow.appendChild(modeLabel);
    modeRow.appendChild(select);
    row.appendChild(modeRow);

    // 3. Ring Count Slider (Shown when in ring sweep modes)
    const isRingsMode = !activeMode
      || activeMode.startsWith('parallel-rings')
      || activeMode === 'random'
      || activeMode === 'random-shuffle';

    if (isRingsMode) {
      const ringsRow = document.createElement('div');
      ringsRow.style.display = 'flex';
      ringsRow.style.flexDirection = 'column';
      ringsRow.style.gap = '3px';
      ringsRow.style.minWidth = '0';

      const ringsHeader = document.createElement('div');
      ringsHeader.style.display = 'flex';
      ringsHeader.style.alignItems = 'center';
      ringsHeader.style.justifyContent = 'space-between';
      ringsHeader.style.gap = '8px';

      const ringsLabel = document.createElement('label');
      ringsLabel.style.fontSize = '11px';
      ringsLabel.style.color = '#94a3b8';
      ringsLabel.style.whiteSpace = 'nowrap';
      ringsLabel.textContent = t('editor.inspector.fields.cascadeRings')
        || en?.editor?.inspector?.fields?.cascadeRings
        || 'Ring Count';

      const currentRings = (target.cascadeRings !== undefined && !isNaN(Number(target.cascadeRings)))
        ? Number(target.cascadeRings)
        : (FIREWORK_CONFIG?.CASCADE_WAVE?.defaultRings ?? 8);

      const ringsVal = document.createElement('span');
      ringsVal.style.fontSize = '11px';
      ringsVal.style.color = '#5eead4';
      ringsVal.style.fontFamily = 'monospace';
      ringsVal.style.textAlign = 'right';
      ringsVal.textContent = `${currentRings}`;

      const ringsSlider = document.createElement('input');
      ringsSlider.type = 'range';
      ringsSlider.min = '3';
      ringsSlider.max = '16';
      ringsSlider.step = '1';
      ringsSlider.value = currentRings.toString();
      ringsSlider.style.width = '100%';
      ringsSlider.style.minWidth = '0';
      ringsSlider.style.margin = '0';
      ringsSlider.style.cursor = 'pointer';

      ringsSlider.addEventListener('input', (e) => {
        const val = parseInt(e.target.value, 10) || 8;
        ringsVal.textContent = `${val}`;
        if (typeof onBatchUpdate === 'function') {
          onBatchUpdate('cascadeRings', val);
        } else {
          target.cascadeRings = val;
        }
        this.triggerUpdate();
      });

      ringsHeader.appendChild(ringsLabel);
      ringsHeader.appendChild(ringsVal);
      ringsRow.appendChild(ringsHeader);
      ringsRow.appendChild(ringsSlider);
      row.appendChild(ringsRow);
    }

    container.appendChild(row);
  }

  renderTerminalFlareControls(container, target, onBatchUpdate = null) {
    const isFlareActive = Boolean(
      target.terminalFlare
      || target['terminal-flare']
      || target.terminal_flare
      || (Array.isArray(target.effects) && target.effects.some((e) => {
        const k = (typeof e === 'object' && e !== null ? (e.type || e.key) : e);
        return k === 'terminal-flare' || k === 'terminal_flare' || k === 'burnout-flash' || k === 'burnout_flash';
      }))
    );
    if (!isFlareActive) return;

    const row = document.createElement('div');
    row.className = 'inspector-terminal-flare-controls';
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '8px';
    row.style.marginTop = '6px';
    row.style.padding = '8px 10px';
    row.style.width = '100%';
    row.style.boxSizing = 'border-box';
    row.style.minWidth = '0';
    row.style.background = 'rgba(245, 158, 11, 0.08)';
    row.style.border = '1px solid rgba(245, 158, 11, 0.25)';
    row.style.borderRadius = '6px';

    // 1. Trigger Point Slider
    const triggerRow = document.createElement('div');
    triggerRow.style.display = 'flex';
    triggerRow.style.flexDirection = 'column';
    triggerRow.style.gap = '3px';
    triggerRow.style.minWidth = '0';

    const triggerHeader = document.createElement('div');
    triggerHeader.style.display = 'flex';
    triggerHeader.style.alignItems = 'center';
    triggerHeader.style.justifyContent = 'space-between';
    triggerHeader.style.gap = '8px';

    const triggerLabel = document.createElement('label');
    triggerLabel.style.fontSize = '11px';
    triggerLabel.style.color = '#94a3b8';
    triggerLabel.style.whiteSpace = 'nowrap';
    triggerLabel.textContent = t('editor.inspector.fields.terminalFlareTriggerRatio')
      || en?.editor?.inspector?.fields?.terminalFlareTriggerRatio
      || 'Flare Trigger Point';

    const currentTrigger = (target.terminalFlareTriggerRatio !== undefined && !isNaN(Number(target.terminalFlareTriggerRatio)))
      ? Number(target.terminalFlareTriggerRatio)
      : (FIREWORK_CONFIG?.TERMINAL_FLARE?.defaultTriggerRatio ?? 0.85);

    const triggerVal = document.createElement('span');
    triggerVal.style.fontSize = '11px';
    triggerVal.style.color = '#fbbf24';
    triggerVal.style.fontFamily = 'monospace';
    triggerVal.style.textAlign = 'right';
    triggerVal.textContent = `${Math.round(currentTrigger * 100)}%`;

    const triggerSlider = document.createElement('input');
    triggerSlider.type = 'range';
    triggerSlider.min = '0.70';
    triggerSlider.max = '0.95';
    triggerSlider.step = '0.01';
    triggerSlider.value = currentTrigger.toString();
    triggerSlider.style.width = '100%';
    triggerSlider.style.minWidth = '0';
    triggerSlider.style.margin = '0';
    triggerSlider.style.cursor = 'pointer';

    triggerSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) || 0.85;
      triggerVal.textContent = `${Math.round(val * 100)}%`;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('terminalFlareTriggerRatio', val);
      } else {
        target.terminalFlareTriggerRatio = val;
      }
      this.triggerUpdate();
    });

    triggerHeader.appendChild(triggerLabel);
    triggerHeader.appendChild(triggerVal);
    triggerRow.appendChild(triggerHeader);
    triggerRow.appendChild(triggerSlider);
    row.appendChild(triggerRow);

    // 2. Intensity Slider
    const intensityRow = document.createElement('div');
    intensityRow.style.display = 'flex';
    intensityRow.style.flexDirection = 'column';
    intensityRow.style.gap = '3px';
    intensityRow.style.minWidth = '0';

    const intensityHeader = document.createElement('div');
    intensityHeader.style.display = 'flex';
    intensityHeader.style.alignItems = 'center';
    intensityHeader.style.justifyContent = 'space-between';
    intensityHeader.style.gap = '8px';

    const intensityLabel = document.createElement('label');
    intensityLabel.style.fontSize = '11px';
    intensityLabel.style.color = '#94a3b8';
    intensityLabel.style.whiteSpace = 'nowrap';
    intensityLabel.textContent = t('editor.inspector.fields.terminalFlareIntensity')
      || en?.editor?.inspector?.fields?.terminalFlareIntensity
      || 'Flare Intensity';

    const currentIntensity = (target.terminalFlareIntensity !== undefined && !isNaN(Number(target.terminalFlareIntensity)))
      ? Number(target.terminalFlareIntensity)
      : (FIREWORK_CONFIG?.TERMINAL_FLARE?.defaultIntensity ?? 2.5);

    const intensityVal = document.createElement('span');
    intensityVal.style.fontSize = '11px';
    intensityVal.style.color = '#fbbf24';
    intensityVal.style.fontFamily = 'monospace';
    intensityVal.style.textAlign = 'right';
    intensityVal.textContent = `${currentIntensity.toFixed(1)}x`;

    const intensitySlider = document.createElement('input');
    intensitySlider.type = 'range';
    intensitySlider.min = '1.0';
    intensitySlider.max = '4.5';
    intensitySlider.step = '0.1';
    intensitySlider.value = currentIntensity.toString();
    intensitySlider.style.width = '100%';
    intensitySlider.style.minWidth = '0';
    intensitySlider.style.margin = '0';
    intensitySlider.style.cursor = 'pointer';

    intensitySlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) || 2.5;
      intensityVal.textContent = `${val.toFixed(1)}x`;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('terminalFlareIntensity', val);
      } else {
        target.terminalFlareIntensity = val;
      }
      this.triggerUpdate();
    });

    intensityHeader.appendChild(intensityLabel);
    intensityHeader.appendChild(intensityVal);
    intensityRow.appendChild(intensityHeader);
    intensityRow.appendChild(intensitySlider);
    row.appendChild(intensityRow);

    // 3. Size Multiplier (Growth) Slider
    const sizeRow = document.createElement('div');
    sizeRow.style.display = 'flex';
    sizeRow.style.flexDirection = 'column';
    sizeRow.style.gap = '3px';
    sizeRow.style.minWidth = '0';

    const sizeHeader = document.createElement('div');
    sizeHeader.style.display = 'flex';
    sizeHeader.style.alignItems = 'center';
    sizeHeader.style.justifyContent = 'space-between';
    sizeHeader.style.gap = '8px';

    const sizeLabel = document.createElement('label');
    sizeLabel.style.fontSize = '11px';
    sizeLabel.style.color = '#94a3b8';
    sizeLabel.style.whiteSpace = 'nowrap';
    sizeLabel.textContent = t('editor.inspector.fields.terminalFlareSizeMultiplier')
      || en?.editor?.inspector?.fields?.terminalFlareSizeMultiplier
      || 'Flare Growth';

    const currentSize = (target.terminalFlareSizeMultiplier !== undefined && !isNaN(Number(target.terminalFlareSizeMultiplier)))
      ? Number(target.terminalFlareSizeMultiplier)
      : (FIREWORK_CONFIG?.TERMINAL_FLARE?.defaultSizeMultiplier ?? 1.35);

    const sizeVal = document.createElement('span');
    sizeVal.style.fontSize = '11px';
    sizeVal.style.color = '#fbbf24';
    sizeVal.style.fontFamily = 'monospace';
    sizeVal.style.textAlign = 'right';
    sizeVal.textContent = `${currentSize.toFixed(2)}x`;

    const sizeSlider = document.createElement('input');
    sizeSlider.type = 'range';
    sizeSlider.min = '1.00';
    sizeSlider.max = '2.20';
    sizeSlider.step = '0.05';
    sizeSlider.value = currentSize.toString();
    sizeSlider.style.width = '100%';
    sizeSlider.style.minWidth = '0';
    sizeSlider.style.margin = '0';
    sizeSlider.style.cursor = 'pointer';

    sizeSlider.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) || 1.35;
      sizeVal.textContent = `${val.toFixed(2)}x`;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('terminalFlareSizeMultiplier', val);
      } else {
        target.terminalFlareSizeMultiplier = val;
      }
      this.triggerUpdate();
    });

    sizeHeader.appendChild(sizeLabel);
    sizeHeader.appendChild(sizeVal);
    sizeRow.appendChild(sizeHeader);
    sizeRow.appendChild(sizeSlider);
    row.appendChild(sizeRow);

    // 4. Flare Color Row (Random Button + Preset Swatches + Custom Color Input)
    const colorRow = document.createElement('div');
    colorRow.style.display = 'flex';
    colorRow.style.flexDirection = 'column';
    colorRow.style.alignItems = 'flex-start';
    colorRow.style.gap = '6px';
    colorRow.style.marginTop = '2px';
    colorRow.style.minWidth = '0';

    const colorLabel = document.createElement('label');
    colorLabel.style.fontSize = '11px';
    colorLabel.style.color = '#94a3b8';
    colorLabel.style.whiteSpace = 'nowrap';
    colorLabel.textContent = t('editor.inspector.fields.terminalFlareColor')
      || en?.editor?.inspector?.fields?.terminalFlareColor
      || 'Flare Color';

    const controlsContainer = document.createElement('div');
    controlsContainer.style.display = 'flex';
    controlsContainer.style.alignItems = 'center';
    controlsContainer.style.gap = '6px';
    controlsContainer.style.flexWrap = 'wrap';

    const currentColor = target.terminalFlareColor || 'random';
    const isRandomActive = currentColor === 'random';

    // A. Random Button
    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.className = 'inspector-mini-btn';
    randomBtn.style.fontSize = '10px';
    randomBtn.style.padding = '1px 7px';
    randomBtn.style.borderRadius = '3px';
    randomBtn.style.cursor = 'pointer';
    randomBtn.style.fontWeight = isRandomActive ? '600' : '400';
    randomBtn.style.background = isRandomActive ? 'rgba(245, 158, 11, 0.25)' : 'transparent';
    randomBtn.style.border = isRandomActive ? '1px solid #fbbf24' : '1px solid rgba(148, 163, 184, 0.3)';
    randomBtn.style.color = isRandomActive ? '#fbbf24' : '#94a3b8';
    randomBtn.textContent = t('editor.inspector.fields.terminalFlareRandom')
      || en?.editor?.inspector?.fields?.terminalFlareRandom
      || 'Random';
    randomBtn.title = t('editor.inspector.tooltips.terminalFlareRandom')
      || 'Per-particle rainbow flare on burnout';

    randomBtn.addEventListener('click', () => {
      this.triggerUpdate('beforeChange');
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('terminalFlareColor', 'random');
      } else {
        target.terminalFlareColor = 'random';
      }
      this.triggerUpdate();
      this.render();
    });

    controlsContainer.appendChild(randomBtn);

    // B. Preset Swatches
    const presetColors = [
      { key: 'white', hex: '#ffffff' },
      { key: 'gold', hex: '#ffd700' },
      { key: 'cyan', hex: '#00f5ff' },
      { key: 'magenta', hex: '#ff007f' },
      { key: 'lime', hex: '#39ff14' },
      { key: 'orange', hex: '#ff5f00' }
    ];

    presetColors.forEach(({ key, hex }) => {
      const isSelected = !isRandomActive && currentColor.toLowerCase() === hex.toLowerCase();
      const badge = document.createElement('div');
      badge.className = 'color-badge';
      badge.style.width = '16px';
      badge.style.height = '16px';
      badge.style.borderRadius = '50%';
      badge.style.backgroundColor = hex;
      badge.style.cursor = 'pointer';
      badge.style.border = isSelected ? '2px solid #ffffff' : '1px solid rgba(255,255,255,0.25)';
      if (isSelected) {
        badge.style.boxShadow = `0 0 6px ${hex}`;
      }
      badge.title = t(`editor.inspector.colors.${key}`) || key;

      badge.addEventListener('click', () => {
        this.triggerUpdate('beforeChange');
        if (typeof onBatchUpdate === 'function') {
          onBatchUpdate('terminalFlareColor', hex);
        } else {
          target.terminalFlareColor = hex;
        }
        this.triggerUpdate();
        this.render();
      });

      controlsContainer.appendChild(badge);
    });

    // C. Custom Color Input
    const isCustom = !isRandomActive && !presetColors.some((p) => p.hex.toLowerCase() === currentColor.toLowerCase());
    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.className = 'color-custom-input';
    customInput.style.width = '20px';
    customInput.style.height = '18px';
    customInput.style.padding = '0';
    customInput.style.border = isCustom ? '2px solid #ffffff' : 'none';
    customInput.style.borderRadius = '3px';
    customInput.style.cursor = 'pointer';
    customInput.style.background = 'transparent';
    customInput.value = (!isRandomActive && currentColor.startsWith('#')) ? currentColor : '#ffd700';
    customInput.title = t('editor.inspector.fields.customColor') || 'Custom Color';

    customInput.addEventListener('input', (e) => {
      const hex = e.target.value.toLowerCase();
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('terminalFlareColor', hex);
      } else {
        target.terminalFlareColor = hex;
      }
      this.triggerUpdate();
    });

    customInput.addEventListener('change', () => {
      this.render();
    });

    controlsContainer.appendChild(customInput);

    colorRow.appendChild(colorLabel);
    colorRow.appendChild(controlsContainer);
    row.appendChild(colorRow);

    container.appendChild(row);
  }

  renderTadpoleColorControls(container, target, onBatchUpdate = null) {
    const isTadpoleActive = Boolean(
      target['tadpole-flurry'] ||
      target.tadpoleFlurry ||
      target.tadpole_flurry ||
      target.preset?.shellType === 'chrysanthemum_tadpole_burst' ||
      target.shellType === 'chrysanthemum_tadpole_burst' ||
      (Array.isArray(target.effects) && target.effects.some((e) => {
        const k = (typeof e === 'object' && e !== null ? (e.type || e.key) : e);
        return k === 'tadpole-flurry' || k === 'tadpole_flurry';
      }))
    );
    if (!isTadpoleActive) return;

    const row = document.createElement('div');
    row.className = 'inspector-tadpole-color-controls';
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '6px';
    row.style.marginTop = '6px';
    row.style.padding = '8px 10px';
    row.style.background = 'rgba(244, 63, 94, 0.08)';
    row.style.border = '1px solid rgba(244, 63, 94, 0.25)';
    row.style.borderRadius = '6px';

    const headerRow = document.createElement('div');
    headerRow.style.display = 'flex';
    headerRow.style.alignItems = 'center';
    headerRow.style.justifyContent = 'space-between';
    headerRow.style.gap = '8px';

    const headerLabel = document.createElement('label');
    headerLabel.style.fontSize = '11px';
    headerLabel.style.color = '#fda4af';
    headerLabel.style.fontWeight = '600';
    headerLabel.textContent = t('editor.inspector.fields.tadpoleColor')
      || en?.editor?.inspector?.fields?.tadpoleColor
      || 'Tadpole Particle Color';

    const autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'inspector-mini-btn';
    autoBtn.style.fontSize = '10px';
    autoBtn.style.padding = '1px 6px';
    autoBtn.style.background = 'transparent';
    autoBtn.style.border = '1px solid rgba(244, 63, 94, 0.4)';
    autoBtn.style.color = '#fda4af';
    autoBtn.style.borderRadius = '3px';
    autoBtn.style.cursor = 'pointer';
    autoBtn.textContent = target.tadpoleColor
      ? (t('editor.inspector.fields.inheritColor') || 'Inherit Color')
      : (t('editor.inspector.fields.autoColor') || 'Auto');

    headerRow.appendChild(headerLabel);
    headerRow.appendChild(autoBtn);
    row.appendChild(headerRow);

    const swatchesRow = document.createElement('div');
    swatchesRow.style.display = 'flex';
    swatchesRow.style.alignItems = 'center';
    swatchesRow.style.gap = '6px';
    swatchesRow.style.flexWrap = 'wrap';

    const COLOR_MAP = editorConfig.colorMap || {};
    const popularKeys = [
      'gold',
      'white',
      'cyan',
      'lime',
      'magenta',
      'orange',
      'red',
      'blue'
    ];

    popularKeys.forEach((key) => {
      const hex = COLOR_MAP[key];
      if (!hex) return;
      const badge = document.createElement('div');
      badge.className = 'color-badge';
      badge.style.width = '16px';
      badge.style.height = '16px';
      badge.style.borderRadius = '50%';
      badge.style.backgroundColor = hex;
      badge.style.cursor = 'pointer';
      badge.style.border = target.tadpoleColor === hex
        ? '2px solid #ffffff'
        : '1px solid rgba(255,255,255,0.2)';
      badge.title = t(`editor.inspector.colors.${key}`) || key;

      badge.addEventListener('click', () => {
        this.triggerUpdate('beforeChange');
        if (typeof onBatchUpdate === 'function') {
          onBatchUpdate('tadpoleColor', hex);
        } else {
          target.tadpoleColor = hex;
        }
        this.triggerUpdate();
        this.render();
      });

      swatchesRow.appendChild(badge);
    });

    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.className = 'color-custom-input';
    customInput.style.width = '24px';
    customInput.style.height = '20px';
    customInput.style.padding = '0';
    customInput.style.border = 'none';
    customInput.style.cursor = 'pointer';
    customInput.style.background = 'transparent';
    customInput.value = target.tadpoleColor ? target.tadpoleColor : '#fda4af';

    customInput.addEventListener('input', (e) => {
      const hex = e.target.value;
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('tadpoleColor', hex);
      } else {
        target.tadpoleColor = hex;
      }
      this.triggerUpdate();
    });

    customInput.addEventListener('change', () => {
      this.render();
    });

    autoBtn.addEventListener('click', () => {
      this.triggerUpdate('beforeChange');
      if (typeof onBatchUpdate === 'function') {
        onBatchUpdate('tadpoleColor', null);
      } else {
        delete target.tadpoleColor;
        delete target.tadpoleFlurryColor;
      }
      this.triggerUpdate();
      this.render();
    });

    swatchesRow.appendChild(customInput);
    row.appendChild(swatchesRow);

    container.appendChild(row);
  }

  renderEffectChips(parent, field) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    this.renderToggleModifiers(parent, targetEvent);

    const container = document.createElement('div');
    container.className = 'inspector-active-effects-container';
    container.style.marginTop = '6px';
    container.style.marginBottom = '6px';

    const getBurstLifetime = () => {
      const baseLife = FIREWORK_CONFIG?.BURST?.baseLife ?? 2.3;
      const mul = (targetEvent.starLifeMultiplier !== undefined && !isNaN(Number(targetEvent.starLifeMultiplier)))
        ? Math.max(0.2, Number(targetEvent.starLifeMultiplier))
        : 1.0;
      const longBurnMul = targetEvent.longBurn ? (FIREWORK_CONFIG?.BURST?.longBurnMultiplier ?? 2.2) : 1.0;
      return Math.round(baseLife * mul * longBurnMul * 10) / 10;
    };

    const burstLife = getBurstLifetime();

    const getNormalizedEffects = () => {
      const list = [];
      const currentList = Array.isArray(targetEvent.effects) ? targetEvent.effects : [];

      currentList.forEach((item) => {
        const itemType = typeof item === 'string' ? item : (item?.type || item?.key);
        if (TOGGLE_MODIFIER_TAGS.some((mod) => mod.key === itemType)) {
          return;
        }

        if (typeof item === 'string') {
          const isSmokeTrail = item === 'smoke_trail' || item === 'smoke-trail';
          const defaultStartRatio = isSmokeTrail ? 0.0 : 0.1;
          const defaultEndRatio = isSmokeTrail ? 0.6 : 0.5;
          list.push({
            type: item,
            startRatio: defaultStartRatio,
            endRatio: defaultEndRatio,
            start: Math.round(burstLife * defaultStartRatio * 100) / 100,
            end: Math.round(burstLife * defaultEndRatio * 100) / 100
          });
        } else if (typeof item === 'object' && item !== null) {
          const type = item.type || item.key;
          let startRatio = item.startRatio !== undefined ? Number(item.startRatio) : undefined;
          let endRatio = item.endRatio !== undefined ? Number(item.endRatio) : undefined;
          let start = item.start !== undefined ? Number(item.start) : undefined;
          let end = item.end !== undefined ? Number(item.end) : undefined;

          if (startRatio === undefined) {
            startRatio = start !== undefined ? Math.max(0, Math.min(1.0, start / burstLife)) : 0.1;
          }
          if (endRatio === undefined) {
            endRatio = end !== undefined ? Math.max(0, Math.min(1.0, end / burstLife)) : 0.5;
          }

          start = Math.round(startRatio * burstLife * 100) / 100;
          end = Math.round(endRatio * burstLife * 100) / 100;

          list.push({
            type,
            startRatio: Math.round(startRatio * 100) / 100,
            endRatio: Math.round(endRatio * 100) / 100,
            start,
            end
          });
        }
      });

      if (!Array.isArray(targetEvent.effects)) {
        TIMED_EFFECT_TAGS.forEach((tag) => {
          const hasLegacy = Boolean(
            targetEvent[tag.key]
            || (tag.key === 'no-trail' && (targetEvent.noTrail || targetEvent.notrail))
          );
          if (hasLegacy && !list.some((e) => e.type === tag.key)) {
            list.push({
              id: `${tag.key}_${Math.random().toString(36).slice(2, 7)}`,
              type: tag.key,
              startRatio: 0.1,
              endRatio: 0.5,
              start: Math.round(burstLife * 0.1 * 100) / 100,
              end: Math.round(burstLife * 0.5 * 100) / 100
            });
            delete targetEvent[tag.key];
            if (tag.key === 'no-trail') {
              delete targetEvent.noTrail;
              delete targetEvent.notrail;
            }
            if (tag.key === 'sync_strobe') {
              delete targetEvent.syncStrobe;
            }
            if (tag.key === 'dark_phase') {
              delete targetEvent.darkPhase;
            }
          }
        });
      }

      return list;
    };

    const cleanLegacyTimedFlags = () => {
      TIMED_EFFECT_TAGS.forEach((tag) => {
        delete targetEvent[tag.key];
        if (tag.key === 'no-trail') {
          delete targetEvent.noTrail;
          delete targetEvent.notrail;
        }
        if (tag.key === 'sync_strobe') {
          delete targetEvent.syncStrobe;
        }
        if (tag.key === 'dark_phase') {
          delete targetEvent.darkPhase;
        }
      });
    };

    new ActiveEffectsTimeline(container, {
      getDuration: () => {
        return getBurstLifetime();
      },
      getEffects: () => {
        return getNormalizedEffects();
      },
      onChange: (updatedEffects) => {
        this.triggerUpdate('beforeChange');
        const targets = this.getBatchTargets();
        targets.forEach((evt) => {
          const existingModifiers = (Array.isArray(evt.effects) ? evt.effects : [])
            .filter((e) => {
              const key = typeof e === 'object' && e !== null ? (e.type || e.key) : e;
              return TOGGLE_MODIFIER_TAGS.some((mod) => mod.key === key);
            });
          evt.effects = [...updatedEffects, ...existingModifiers];
          TIMED_EFFECT_TAGS.forEach((tag) => {
            delete evt[tag.key];
            if (tag.key === 'no-trail') {
              delete evt.noTrail;
              delete evt.notrail;
            }
            if (tag.key === 'sync_strobe') {
              delete evt.syncStrobe;
            }
            if (tag.key === 'dark_phase') {
              delete evt.darkPhase;
            }
          });
        });
        this.triggerUpdate();
        this.emitFieldChanged(field.name);
      },
      availableEffectTags: TIMED_EFFECT_TAGS
    });

    parent.appendChild(container);
  }

  renderSubTargetEffects(card, subTarget, getDuration, options = {}) {
    if (!card || !subTarget) return;

    const onMutate = typeof options === 'function' ? options : options?.onMutate;

    // 1. Structural Modifiers Row (Triggered Effects: burst-smoke, pistil, apex-hang, slow-burst)
    const modWrapper = document.createElement('div');
    modWrapper.className = 'inspector-subtarget-modifiers-row';
    modWrapper.style.display = 'flex';
    modWrapper.style.flexDirection = 'column';
    modWrapper.style.gap = '4px';
    modWrapper.style.marginTop = '4px';

    const modLabel = document.createElement('label');
    modLabel.className = 'inspector-label';
    modLabel.style.fontSize = '10px';
    const rawModTitle = t('editor.inspector.triggeredEffects')
      || t('editor.inspector.characteristics');
    modLabel.textContent = (rawModTitle && rawModTitle !== 'editor.inspector.triggeredEffects')
      ? rawModTitle
      : 'Triggered Effects';
    modWrapper.appendChild(modLabel);

    const chipsRow = document.createElement('div');
    chipsRow.className = 'inspector-chips-row';
    chipsRow.style.display = 'flex';
    chipsRow.style.flexWrap = 'wrap';
    chipsRow.style.gap = '4px';

    const checkKeyActive = (target, modKey) => {
      if (Array.isArray(target.effects)) {
        if (target.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === modKey)) {
          return true;
        }
      }
      if (modKey === 'burst-smoke') {
        return Boolean(
          target.burstSmoke
          || target['burst-smoke']
          || target.burst_smoke
        );
      }
      if (modKey === 'pistil') {
        return Boolean(target.pistil);
      }
      if (modKey === 'apex-hang') {
        return Boolean(target.apexHang || target['apex-hang']);
      }
      if (modKey === 'slow-burst') {
        return Boolean(
          target.slowBurst
          || target['slow-burst']
          || target.slow_burst
        );
      }
      if (modKey === 'cascade-wave') {
        return Boolean(
          target.cascadeWave
          || target['cascade-wave']
          || target.cascade_wave
        );
      }
      if (modKey === 'terminal-flare') {
        return Boolean(
          target.terminalFlare
          || target['terminal-flare']
          || target.terminal_flare
          || (Array.isArray(target.effects) && target.effects.some((e) => {
            const k = (typeof e === 'object' && e !== null ? (e.type || e.key) : e);
            return k === 'terminal-flare' || k === 'terminal_flare' || k === 'burnout-flash' || k === 'burnout_flash';
          }))
        );
      }
      return false;
    };

    TOGGLE_MODIFIER_TAGS.forEach((mod) => {
      const isActive = checkKeyActive(subTarget, mod.key);
      const isBurstSmokeChip = mod.key === 'burst-smoke';
      const chip = document.createElement('span');
      chip.className = 'effect-chip';
      chip.dataset.key = mod.key;
      chip.style.display = 'inline-flex';
      chip.style.alignItems = 'center';
      chip.style.justifyContent = 'center';
      chip.style.gap = isBurstSmokeChip ? '5px' : '0';
      chip.style.height = '20px';
      chip.style.boxSizing = 'border-box';
      chip.style.lineHeight = '1';
      chip.style.fontSize = '10px';
      chip.style.padding = '0 7px';
      chip.style.borderRadius = '4px';
      chip.style.cursor = 'pointer';
      chip.style.userSelect = 'none';

      if (isActive) {
        chip.style.border = '1px solid #38bdf8';
        chip.style.background = 'rgba(56, 189, 248, 0.25)';
        chip.style.color = '#ffffff';
        chip.style.fontWeight = '600';
      } else {
        chip.style.border = '1px solid rgba(255, 255, 255, 0.15)';
        chip.style.background = 'rgba(255, 255, 255, 0.05)';
        chip.style.color = '#94a3b8';
        chip.style.fontWeight = 'normal';
      }
      chip.style.transition = 'all 0.15s ease';

      const label = t(`editor.inspector.fields.${mod.labelKey}`)
        || en?.editor?.inspector?.fields?.[mod.labelKey]
        || mod.key;

      if (isBurstSmokeChip) {
        const labelSpan = document.createElement('span');
        labelSpan.textContent = label;
        chip.appendChild(labelSpan);

        const currentSmokeHex = (subTarget?.customSmokeColor && subTarget?.smokeColor)
          ? subTarget.smokeColor
          : '#ffffff';

        const smokeColorSwatch = document.createElement('span');
        smokeColorSwatch.className = 'burst-smoke-color-swatch';
        smokeColorSwatch.title = t('editor.inspector.fields.customSmokeColor') || 'Custom Smoke Color';
        smokeColorSwatch.style.position = 'relative';
        smokeColorSwatch.style.display = 'inline-block';
        smokeColorSwatch.style.width = '11px';
        smokeColorSwatch.style.height = '11px';
        smokeColorSwatch.style.boxSizing = 'border-box';
        smokeColorSwatch.style.borderRadius = '50%';
        smokeColorSwatch.style.backgroundColor = currentSmokeHex;
        smokeColorSwatch.style.border = '1px solid rgba(255, 255, 255, 0.75)';
        smokeColorSwatch.style.boxShadow = '0 0 3px rgba(0, 0, 0, 0.45)';
        smokeColorSwatch.style.flexShrink = '0';
        smokeColorSwatch.style.overflow = 'hidden';
        smokeColorSwatch.style.cursor = 'pointer';
        smokeColorSwatch.style.transition = 'opacity 160ms ease, transform 160ms ease';
        smokeColorSwatch.style.opacity = isActive ? '1' : '0.75';

        const smokeColorInput = document.createElement('input');
        smokeColorInput.type = 'color';
        smokeColorInput.className = 'burst-smoke-color-input';
        smokeColorInput.value = currentSmokeHex;
        smokeColorInput.title = t('editor.inspector.fields.customSmokeColor') || 'Custom Smoke Color';
        smokeColorInput.style.position = 'absolute';
        smokeColorInput.style.inset = '0';
        smokeColorInput.style.width = '100%';
        smokeColorInput.style.height = '100%';
        smokeColorInput.style.padding = '0';
        smokeColorInput.style.margin = '0';
        smokeColorInput.style.border = 'none';
        smokeColorInput.style.opacity = '0';
        smokeColorInput.style.cursor = 'pointer';

        smokeColorSwatch.addEventListener('click', (e) => {
          e.stopPropagation();
        });
        smokeColorSwatch.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });
        smokeColorInput.addEventListener('click', (e) => {
          e.stopPropagation();
        });
        smokeColorInput.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
        });

        const applySubSmokeColor = (hexValue) => {
          const normalized = String(hexValue || '#ffffff').toLowerCase();
          smokeColorSwatch.style.backgroundColor = normalized;
          const isDefaultWhite = normalized === '#ffffff' || normalized === '#f2f5f9';
          const mutateObj = (targetObj) => {
            if (isDefaultWhite) {
              targetObj.customSmokeColor = false;
              delete targetObj.smokeColor;
            } else {
              targetObj.customSmokeColor = true;
              targetObj.smokeColor = normalized;
              targetObj.burstSmoke = true;
              targetObj['burst-smoke'] = true;
              if (!Array.isArray(targetObj.effects)) {
                targetObj.effects = [];
              }
              if (!targetObj.effects.some((item) => (typeof item === 'object' && item !== null ? (item.type || item.key) : item) === 'burst-smoke')) {
                targetObj.effects.push('burst-smoke');
              }
            }
          };
          mutateObj(subTarget);
        };

        smokeColorInput.addEventListener('input', (e) => {
          e.stopPropagation();
          this.triggerUpdate('beforeChange');
          applySubSmokeColor(e.target.value);
          this.triggerUpdate();
        });

        smokeColorInput.addEventListener('change', (e) => {
          e.stopPropagation();
          applySubSmokeColor(e.target.value);
          this.render();
          this.emitFieldChanged('smokeColor');
        });

        smokeColorSwatch.appendChild(smokeColorInput);
        chip.appendChild(smokeColorSwatch);
      } else {
        chip.textContent = label;
      }
      this.attachLabelTooltip(chip, mod.key);

      chip.addEventListener(
        'click',
        () => {
          const currentActive = checkKeyActive(subTarget, mod.key);
          const nextState = !currentActive;

          const applyToggle = (targetObj) => {
            if (mod.key === 'burst-smoke') {
              if (nextState) {
                targetObj.burstSmoke = true;
                targetObj['burst-smoke'] = true;
              } else {
                delete targetObj.burstSmoke;
                delete targetObj['burst-smoke'];
                delete targetObj.burst_smoke;
              }
            } else if (mod.key === 'pistil') {
              targetObj.pistil = nextState;
            } else if (mod.key === 'apex-hang') {
              if (nextState) {
                targetObj.apexHang = true;
                targetObj['apex-hang'] = true;
              } else {
                delete targetObj.apexHang;
                delete targetObj['apex-hang'];
              }
            } else if (mod.key === 'slow-burst') {
              if (nextState) {
                targetObj.slowBurst = true;
                targetObj['slow-burst'] = true;
              } else {
                delete targetObj.slowBurst;
                delete targetObj['slow-burst'];
                delete targetObj.slow_burst;
              }
            } else if (mod.key === 'cascade-wave') {
              if (nextState) {
                targetObj.cascadeWave = true;
                targetObj['cascade-wave'] = true;
              } else {
                delete targetObj.cascadeWave;
                delete targetObj['cascade-wave'];
                delete targetObj.cascade_wave;
              }
            } else if (mod.key === 'terminal-flare') {
              if (nextState) {
                targetObj.terminalFlare = true;
                targetObj['terminal-flare'] = true;
              } else {
                delete targetObj.terminalFlare;
                delete targetObj['terminal-flare'];
                delete targetObj.terminal_flare;
                delete targetObj.terminalFlareTriggerRatio;
                delete targetObj.terminalFlareDuration;
                delete targetObj.terminalFlareIntensity;
                delete targetObj.terminalFlareSizeMultiplier;
                delete targetObj.terminalFlareColor;
              }
            }

            if (!Array.isArray(targetObj.effects)) {
              targetObj.effects = [];
            }
            if (nextState) {
              if (!targetObj.effects.some((e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) === mod.key)) {
                targetObj.effects.push(mod.key);
              }
            } else {
              targetObj.effects = targetObj.effects.filter(
                (e) => (typeof e === 'object' && e !== null ? (e.type || e.key) : e) !== mod.key
              );
            }
          };

          if (typeof onMutate === 'function') {
            onMutate(applyToggle);
          } else {
            this.triggerUpdate('beforeChange');
            applyToggle(subTarget);
            this.triggerUpdate();
          }
          this.render();
        }
      );

      chipsRow.appendChild(chip);
    });

    modWrapper.appendChild(chipsRow);

    const subBatchUpdate = typeof onMutate === 'function'
      ? (key, val) => {
          onMutate((st) => {
            if (val === null || val === undefined) {
              delete st[key];
              if (key === 'tadpoleColor') {
                delete st.tadpoleFlurryColor;
              }
            } else {
              st[key] = val;
            }
          });
        }
      : null;

    this.renderCascadeWaveControls(
      modWrapper,
      subTarget,
      subBatchUpdate
    );
    this.renderTerminalFlareControls(
      modWrapper,
      subTarget,
      subBatchUpdate
    );
    this.renderTadpoleColorControls(
      modWrapper,
      subTarget,
      subBatchUpdate
    );
    card.appendChild(modWrapper);

    // 2. Active Effects Timeline Component
    const timelineContainer = document.createElement('div');
    timelineContainer.className = 'inspector-active-effects-container';
    timelineContainer.style.marginTop = '6px';
    timelineContainer.style.marginBottom = '6px';

    const getNormalizedEffects = () => {
      const list = [];
      const currentList = Array.isArray(subTarget.effects) ? subTarget.effects : [];
      const duration = Math.max(0.5, Number(getDuration()) || 2.3);

      currentList.forEach((item) => {
        const itemType = typeof item === 'string' ? item : (item?.type || item?.key);
        if (TOGGLE_MODIFIER_TAGS.some((mod) => mod.key === itemType)) {
          return;
        }

        if (typeof item === 'string') {
          const isSmokeTrail = item === 'smoke_trail' || item === 'smoke-trail';
          const defaultStartRatio = isSmokeTrail ? 0.0 : 0.1;
          const defaultEndRatio = isSmokeTrail ? 0.6 : 0.5;
          list.push({
            type: item,
            startRatio: defaultStartRatio,
            endRatio: defaultEndRatio,
            start: Math.round(duration * defaultStartRatio * 100) / 100,
            end: Math.round(duration * defaultEndRatio * 100) / 100
          });
        } else if (typeof item === 'object' && item !== null) {
          const type = item.type || item.key;
          let startRatio = item.startRatio !== undefined ? Number(item.startRatio) : undefined;
          let endRatio = item.endRatio !== undefined ? Number(item.endRatio) : undefined;
          let start = item.start !== undefined ? Number(item.start) : undefined;
          let end = item.end !== undefined ? Number(item.end) : undefined;

          if (startRatio === undefined) {
            startRatio = start !== undefined ? Math.max(0, Math.min(1.0, start / duration)) : 0.1;
          }
          if (endRatio === undefined) {
            endRatio = end !== undefined ? Math.max(0, Math.min(1.0, end / duration)) : 0.5;
          }

          start = Math.round(startRatio * duration * 100) / 100;
          end = Math.round(endRatio * duration * 100) / 100;

          list.push({
            id: item.id || `${type}_${Math.random().toString(36).slice(2, 7)}`,
            type,
            startRatio: Math.round(startRatio * 100) / 100,
            endRatio: Math.round(endRatio * 100) / 100,
            start,
            end
          });
        }
      });

      if (!Array.isArray(subTarget.effects)) {
        TIMED_EFFECT_TAGS.forEach((tag) => {
          const hasLegacy = Boolean(
            subTarget[tag.key]
            || (tag.key === 'no-trail' && (subTarget.noTrail || subTarget.notrail))
          );
          if (hasLegacy && !list.some((e) => e.type === tag.key)) {
            list.push({
              id: `${tag.key}_${Math.random().toString(36).slice(2, 7)}`,
              type: tag.key,
              startRatio: 0.1,
              endRatio: 0.5,
              start: Math.round(duration * 0.1 * 100) / 100,
              end: Math.round(duration * 0.5 * 100) / 100
            });
            delete subTarget[tag.key];
            if (tag.key === 'no-trail') {
              delete subTarget.noTrail;
              delete subTarget.notrail;
            }
            if (tag.key === 'sync_strobe') {
              delete subTarget.syncStrobe;
            }
            if (tag.key === 'dark_phase') {
              delete subTarget.darkPhase;
            }
          }
        });
      }

      return list;
    };

    new ActiveEffectsTimeline(
      timelineContainer,
      {
        getDuration: () => {
          return getDuration();
        },
        getEffects: () => {
          return getNormalizedEffects();
        },
        onChange: (updatedEffects) => {
          const applyEffectsUpdate = (targetObj) => {
            const existingModifiers = (Array.isArray(targetObj.effects) ? targetObj.effects : [])
              .filter((e) => {
                const key = typeof e === 'object' && e !== null ? (e.type || e.key) : e;
                return TOGGLE_MODIFIER_TAGS.some((mod) => mod.key === key);
              });
            targetObj.effects = [
              ...JSON.parse(JSON.stringify(updatedEffects)),
              ...existingModifiers
            ];
            TIMED_EFFECT_TAGS.forEach((tag) => {
              delete targetObj[tag.key];
              if (tag.key === 'no-trail') {
                delete targetObj.noTrail;
                delete targetObj.notrail;
              }
              if (tag.key === 'sync_strobe') {
                delete targetObj.syncStrobe;
              }
              if (tag.key === 'dark_phase') {
                delete targetObj.darkPhase;
              }
            });
          };

          if (typeof onMutate === 'function') {
            onMutate(applyEffectsUpdate);
          } else {
            this.triggerUpdate('beforeChange');
            applyEffectsUpdate(subTarget);
            this.triggerUpdate();
          }
        },
        availableEffectTags: TIMED_EFFECT_TAGS
      }
    );

    card.appendChild(timelineContainer);
  }

  renderColorBadges(parent) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const resolveLabel = (key, fallback) => {
      const val = t(key);
      return val && val !== key ? val : fallback;
    };

    const label = document.createElement('label');
    label.className = 'inspector-label';
    label.textContent = resolveLabel('editor.inspector.fields.color', 'Shell Color');
    this.attachLabelTooltip(label, 'color');
    parent.appendChild(label);

    const COLOR_MAP = editorConfig.colorMap;
    const container = document.createElement('div');
    container.className = 'color-badge-container';

    const isMixed = this.isMixedValue('color');
    let activeKey = null;
    const currentColor = isMixed ? undefined : targetEvent.color;
    if (currentColor) {
      const cLower = String(currentColor).toLowerCase();
      activeKey = Object.keys(COLOR_MAP).find(
        (k) => k === cLower || COLOR_MAP[k] === cLower
      );
    }

    const isRandomActive = !isMixed && !currentColor;
    const isCustomActive = !isMixed && Boolean(currentColor) && !activeKey;

    // 1. Random color circle (multi-color mix, active by default when color is unset)
    const randomBadge = document.createElement('div');
    randomBadge.className = `color-badge color-badge-random ${isRandomActive ? 'active' : ''}`.trim();
    randomBadge.dataset.color = 'random';
    randomBadge.style.background =
      'conic-gradient(from 0deg, #ff3b30, #ffd700, #34c759, #00e5ff, #af52de, #ff2d55, #ff3b30)';
    randomBadge.title = resolveLabel('editor.inspector.colors.random', 'Random');
    if (typeof randomBadge.setAttribute === 'function') {
      randomBadge.setAttribute(
        'aria-label',
        resolveLabel('editor.inspector.colors.random', 'Random')
      );
    }

    randomBadge.addEventListener('click', () => {
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        delete target.color;
      });
      this.onUpdate();
      this.render();
      this.emitFieldChanged('color');
    });
    container.appendChild(randomBadge);

    // 2. Preset color circles
    Object.keys(COLOR_MAP).forEach((key) => {
      const badge = document.createElement('div');
      badge.className = `color-badge ${activeKey === key ? 'active' : ''}`.trim();
      badge.dataset.color = key;
      badge.style.backgroundColor = COLOR_MAP[key];
      badge.title = resolveLabel(`editor.inspector.colors.${key}`, key);

      badge.addEventListener('click', () => {
        this.onUpdate('beforeChange');
        const targets = this.getBatchTargets();
        targets.forEach((target) => {
          target.color = key;
        });
        this.onUpdate();
        this.render();
        this.emitFieldChanged('color');
      });

      container.appendChild(badge);
    });

    // 3. Inline circular custom color picker
    let initialHex = '#ffffff';
    if (currentColor) {
      const cLower = String(currentColor).toLowerCase();
      if (COLOR_MAP[cLower]) {
        initialHex = COLOR_MAP[cLower];
      } else if (String(currentColor).startsWith('#')) {
        initialHex = currentColor;
      }
    }

    const customSwatch = document.createElement('span');
    customSwatch.className = `color-badge color-badge-custom ${isCustomActive ? 'active' : ''}`.trim();
    customSwatch.dataset.color = 'custom';
    customSwatch.title = resolveLabel('editor.inspector.fields.customColor', 'Custom Color');
    customSwatch.style.position = 'relative';
    customSwatch.style.display = 'inline-flex';
    customSwatch.style.alignItems = 'center';
    customSwatch.style.justifyContent = 'center';
    customSwatch.style.overflow = 'hidden';
    if (isCustomActive) {
      customSwatch.style.backgroundColor = initialHex;
    } else {
      customSwatch.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
      customSwatch.style.border = '1.5px dashed rgba(255, 255, 255, 0.45)';
      customSwatch.innerHTML =
        '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.5" stroke-linecap="round" style="pointer-events:none;"><line x1="5" y1="1.5" x2="5" y2="8.5"/><line x1="1.5" y1="5" x2="8.5" y2="5"/></svg>';
    }

    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.className = 'color-custom-swatch-input';
    customInput.value = initialHex;
    customInput.title = resolveLabel('editor.inspector.fields.customColor', 'Custom Color');
    customInput.style.position = 'absolute';
    customInput.style.inset = '0';
    customInput.style.width = '100%';
    customInput.style.height = '100%';
    customInput.style.padding = '0';
    customInput.style.margin = '0';
    customInput.style.border = 'none';
    customInput.style.opacity = '0';
    customInput.style.cursor = 'pointer';

    customInput.addEventListener('input', (e) => {
      const hex = String(e.target.value || '#ffffff').toLowerCase();
      customSwatch.style.backgroundColor = hex;
      customSwatch.style.border = '2px solid #ffffff';
      this.triggerUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target.color = hex;
      });
      this.triggerUpdate();
    });

    customInput.addEventListener('change', () => {
      this.render();
      this.emitFieldChanged('color');
    });

    customSwatch.appendChild(customInput);
    container.appendChild(customSwatch);

    parent.appendChild(container);
  }

  renderTrailColorControl(parent) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const label = document.createElement('label');
    label.className = 'inspector-label';
    label.textContent = t('editor.inspector.fields.trailColor') || 'Trail Color';
    this.attachLabelTooltip(label, 'trailColor');
    parent.appendChild(label);

    const row = document.createElement('div');
    row.className = 'trail-color-control-row';
    row.style.display = 'flex';
    row.style.alignItems = 'center';
    row.style.gap = '6px';
    row.style.flexWrap = 'wrap';

    const isMixed = this.isMixedValue('trailColor');
    const currentTrailColor = isMixed ? undefined : targetEvent.trailColor;
    const isShellActive = !isMixed && (!currentTrailColor || currentTrailColor === 'shell');
    const isGoldActive = !isMixed && currentTrailColor === 'gold';
    const isCustomActive = !isMixed
      && typeof currentTrailColor === 'string'
      && currentTrailColor.startsWith('#');

    const resolveLabel = (key, fallback) => {
      const val = t(key);
      return val && val !== key ? val : fallback;
    };

    const applyModeBtnStyle = (btn, active) => {
      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.gap = '5px';
      btn.style.height = '22px';
      btn.style.padding = '0 7px';
      btn.style.border = 'none';
      btn.style.borderRadius = '3px';
      btn.style.fontSize = '10.5px';
      btn.style.fontFamily = 'inherit';
      btn.style.cursor = 'pointer';
      btn.style.transition = 'background-color 160ms ease, color 160ms ease';
      btn.style.background = active
        ? 'rgba(56, 189, 248, 0.22)'
        : 'rgba(255, 255, 255, 0.05)';
      btn.style.color = active ? '#ffffff' : '#94a3b8';
      btn.style.fontWeight = active ? '600' : 'normal';
    };

    const shellBtn = document.createElement('button');
    shellBtn.type = 'button';
    shellBtn.className = 'trail-color-mode-btn';
    shellBtn.dataset.mode = 'shell';
    applyModeBtnStyle(shellBtn, isShellActive);
    shellBtn.textContent = resolveLabel('editor.inspector.fields.trailColorShell', 'Match Shell');

    shellBtn.addEventListener('click', () => {
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        delete target.trailColor;
      });
      this.onUpdate();
      this.render();
      this.emitFieldChanged('trailColor');
    });
    row.appendChild(shellBtn);

    const goldBtn = document.createElement('button');
    goldBtn.type = 'button';
    goldBtn.className = 'trail-color-mode-btn';
    goldBtn.dataset.mode = 'gold';
    applyModeBtnStyle(goldBtn, isGoldActive);

    const goldDot = document.createElement('span');
    goldDot.style.width = '9px';
    goldDot.style.height = '9px';
    goldDot.style.borderRadius = '50%';
    goldDot.style.backgroundColor = '#ffcf5c';
    goldDot.style.flexShrink = '0';
    goldBtn.appendChild(goldDot);

    const goldText = document.createElement('span');
    goldText.textContent = resolveLabel('editor.inspector.fields.trailColorGold', 'Gold');
    goldBtn.appendChild(goldText);

    goldBtn.addEventListener('click', () => {
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target.trailColor = 'gold';
      });
      this.onUpdate();
      this.render();
      this.emitFieldChanged('trailColor');
    });
    row.appendChild(goldBtn);

    const customHex = isCustomActive ? currentTrailColor : '#ffcf5c';
    const customSwatch = document.createElement('span');
    customSwatch.className = 'trail-color-custom-swatch';
    customSwatch.title = t('editor.inspector.fields.customColor') || 'Custom Color';
    customSwatch.style.position = 'relative';
    customSwatch.style.display = 'inline-block';
    customSwatch.style.width = '16px';
    customSwatch.style.height = '16px';
    customSwatch.style.boxSizing = 'border-box';
    customSwatch.style.borderRadius = '50%';
    customSwatch.style.backgroundColor = customHex;
    customSwatch.style.border = isCustomActive
      ? '2px solid #ffffff'
      : '1px solid rgba(255, 255, 255, 0.45)';
    customSwatch.style.overflow = 'hidden';
    customSwatch.style.cursor = 'pointer';
    customSwatch.style.flexShrink = '0';
    customSwatch.style.transition = 'border-color 160ms ease, transform 160ms ease';

    const customInput = document.createElement('input');
    customInput.type = 'color';
    customInput.className = 'trail-color-custom-input';
    customInput.value = customHex;
    customInput.title = t('editor.inspector.fields.customColor') || 'Custom Color';
    customInput.style.position = 'absolute';
    customInput.style.inset = '0';
    customInput.style.width = '100%';
    customInput.style.height = '100%';
    customInput.style.padding = '0';
    customInput.style.margin = '0';
    customInput.style.border = 'none';
    customInput.style.opacity = '0';
    customInput.style.cursor = 'pointer';

    customInput.addEventListener('input', (e) => {
      const hex = String(e.target.value || '#ffcf5c').toLowerCase();
      customSwatch.style.backgroundColor = hex;
      this.triggerUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target.trailColor = hex;
      });
      this.triggerUpdate();
    });

    customInput.addEventListener('change', (e) => {
      const hex = String(e.target.value || '#ffcf5c').toLowerCase();
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target.trailColor = hex;
      });
      this.render();
      this.emitFieldChanged('trailColor');
    });

    customSwatch.appendChild(customInput);
    row.appendChild(customSwatch);
    parent.appendChild(row);
  }

  renderAngleDial(parent, field) {
    const targetEvent = this.selectedEvent;
    if (!targetEvent) return;

    const resolveLabel = (key, fallback) => {
      const val = t(key);
      return val && val !== key ? val : fallback;
    };

    const row = document.createElement('div');
    row.className = 'angle-inline-row';

    // Compact toggle checkbox + label on the left
    const isUseAngleMixed = this.isMixedValue('useAngle');
    const isUseAngleEnabled = !isUseAngleMixed && Boolean(targetEvent.useAngle);

    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'angle-toggle-label';
    this.attachLabelTooltip(toggleLabel, field.labelKey || 'useAngle');

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'inspector-checkbox';
    checkbox.checked = isUseAngleEnabled;
    if (isUseAngleMixed) {
      checkbox.indeterminate = true;
    }

    checkbox.addEventListener('change', (e) => {
      const checked = e.target.checked;
      this.onUpdate('beforeChange');
      const targets = this.getBatchTargets();
      targets.forEach((target) => {
        target.useAngle = checked;
        if (checked) {
          if (target.angle === undefined) {
            target.angle = 0;
          }
        } else {
          delete target.angle;
        }
      });
      this.onUpdate();
      this.render();
      this.emitFieldChanged('useAngle');
    });

    const labelText = document.createElement('span');
    labelText.textContent = resolveLabel(
      `editor.inspector.fields.${field.labelKey || 'useAngle'}`,
      'Custom Angle'
    );

    toggleLabel.appendChild(checkbox);
    toggleLabel.appendChild(labelText);
    row.appendChild(toggleLabel);

    // Compact inline dial + degree input on the right when enabled
    if (isUseAngleEnabled) {
      const container = document.createElement('div');
      container.className = 'angle-dial-container';

      const dial = document.createElement('div');
      dial.className = 'angle-dial';
      dial.title = resolveLabel('editor.inspector.fields.angle', 'Launch Angle');

      const dialLine = document.createElement('div');
      dialLine.className = 'angle-dial-line';
      dial.appendChild(dialLine);

      const dialCenter = document.createElement('div');
      dialCenter.className = 'angle-dial-center';
      dial.appendChild(dialCenter);

      const angleInput = document.createElement('input');
      angleInput.className = 'inspector-input';
      angleInput.type = 'number';
      angleInput.style.width = '54px';
      angleInput.style.padding = '3px 6px';
      angleInput.style.textAlign = 'right';
      angleInput.min = '10';
      angleInput.max = '170';

      const isMixed = this.isMixedValue('angle');
      const rad = isMixed ? undefined : targetEvent.angle;
      const currentDegVal = (rad !== undefined && rad !== null)
        ? (90 - Math.round(rad * 180 / Math.PI))
        : 90;
      angleInput.value = isMixed ? '' : currentDegVal;
      if (isMixed) {
        angleInput.placeholder = resolveLabel('editor.inspector.mixed', 'Mixed');
      }

      const currentRad = (rad !== undefined && rad !== null) ? rad : 0;
      dialLine.style.transform = `translate(-50%, -50%) rotate(${currentRad - Math.PI / 2}rad)`;

      dial.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        const rect = dial.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;

        const updateAngle = (pe) => {
          const dx = pe.clientX - centerX;
          const dy = pe.clientY - centerY;

          let deflectionRad = Math.atan2(dx, -dy);
          const maxLimitRad = 80 * Math.PI / 180;
          deflectionRad = Math.min(maxLimitRad, Math.max(-maxLimitRad, deflectionRad));

          this.triggerUpdate('beforeChange');
          const targets = this.getBatchTargets();
          targets.forEach((target) => {
            target.angle = deflectionRad;
          });
          this.triggerUpdate();

          dialLine.style.transform = `translate(-50%, -50%) rotate(${deflectionRad - Math.PI / 2}rad)`;
          angleInput.value = Math.round(90 - (deflectionRad * 180 / Math.PI));
        };

        const onPointerMove = (pe) => {
          updateAngle(pe);
        };

        const onPointerUp = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          this.isEditing = false;
          this.onUpdate();
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        this.isEditing = true;
        updateAngle(e);
      });

      angleInput.addEventListener('input', (e) => {
        const raw = e.target.value;
        if (raw === '') return;
        const val = parseFloat(raw);

        this.triggerUpdate('beforeChange');
        const offsetDeg = Math.min(80, Math.max(-80, 90 - val));
        const deflectionRad = (offsetDeg * Math.PI) / 180;

        const targets = this.getBatchTargets();
        targets.forEach((target) => {
          target.angle = deflectionRad;
        });
        dialLine.style.transform = `translate(-50%, -50%) rotate(${deflectionRad - Math.PI / 2}rad)`;
        this.triggerUpdate();
      });

      angleInput.addEventListener('blur', () => {
        this.isEditing = false;
        this.onUpdate();
      });

      const unit = document.createElement('span');
      unit.className = 'angle-unit';
      unit.textContent = '°';

      container.appendChild(dial);
      container.appendChild(angleInput);
      container.appendChild(unit);
      row.appendChild(container);
    }

    parent.appendChild(row);
  }

  updateValues() {
    if (!this.selectedEvent) return;

    const isBatch = this.isBatchMode();

    // Cập nhật các text, number và select inputs
    const inputs = this.container.querySelectorAll('.inspector-input');
    inputs.forEach(input => {
      const fieldName = input.dataset.fieldName;
      if (fieldName) {
        if (fieldName === 'time' && isBatch) {
          input.value = '';
          return;
        }
        const isMixed = this.isMixedValue(fieldName);
        const currentVal = isMixed ? '' : this.selectedEvent[fieldName];
        if (input.value != currentVal && document.activeElement !== input) {
          input.value = currentVal !== undefined ? currentVal : '';
        }
      }
    });

    // Cập nhật các checkboxes
    const checkboxes = this.container.querySelectorAll('.inspector-checkbox');
    checkboxes.forEach(cb => {
      const fieldName = cb.dataset.fieldName;
      if (fieldName) {
        const isMixed = this.isMixedValue(fieldName);
        if (isMixed) {
          cb.indeterminate = true;
        } else {
          cb.indeterminate = false;
          cb.checked = !!this.selectedEvent[fieldName];
        }
      }
    });

    // Cập nhật Angle Dial nếu hiển thị
    const angleInput = this.container.querySelector('.angle-dial-container input');
    const dialLine = this.container.querySelector('.angle-dial-line');
    if (angleInput && dialLine && this.selectedEvent.angle !== undefined) {
      const isMixed = this.isMixedValue('angle');
      if (!isMixed) {
        const rad = this.selectedEvent.angle;
        const currentDegVal = (rad !== undefined && rad !== null)
          ? (90 - Math.round(rad * 180 / Math.PI))
          : 90;
        if (document.activeElement !== angleInput) {
          angleInput.value = currentDegVal;
        }
        dialLine.style.transform = `translate(-50%, -50%) rotate(${rad - Math.PI / 2}rad)`;
      } else {
        if (document.activeElement !== angleInput) {
          angleInput.value = '';
          angleInput.placeholder = t('mixed') || 'Mixed';
        }
      }
    }

    // Cập nhật các sliders
    const sliders = this.container.querySelectorAll('.inspector-slider');
    sliders.forEach(slider => {
      const fieldName = slider.dataset.fieldName;
      if (fieldName) {
        const isMixed = this.isMixedValue(fieldName);
        const parentWrapper = slider.closest('.inspector-field-span-2') || slider.parentElement;
        const badge = parentWrapper?.querySelector('.inspector-slider-value');
        if (badge && document.activeElement === badge) {
          return;
        }
        if (isMixed) {
          if (badge) {
            const mixedTxt = t('mixed') || 'Mixed';
            badge.value = mixedTxt;
            badge.textContent = mixedTxt;
          }
        } else {
          let currentVal = this.selectedEvent[fieldName];
          if (currentVal === undefined && fieldName === 'soundVolume' && this.selectedEvent.sound) {
            currentVal = this.selectedEvent.sound.volumeMultiplier;
          }
          if (currentVal !== undefined && document.activeElement !== slider) {
            const min = parseFloat(slider.min) || 0;
            const max = parseFloat(slider.max) || 100;
            const sliderClamped = Math.max(min, Math.min(max, Number(currentVal)));
            if (slider.value != sliderClamped) {
              slider.value = sliderClamped;
            }
            if (badge) {
              const formattedTxt = fieldName === 'shellSize'
                ? `${Number(currentVal).toFixed(1)}x`
                : `${Number(currentVal).toFixed(2)}x`;
              badge.value = formattedTxt;
              badge.textContent = formattedTxt;
            }
          }
        }
      }
    });
  }

  renderBeatSettings(parent) {
    const event = this.selectedEvent;
    if (!event) return;

    if (!event.beats) {
      event.beats = [];
    }

    const threshWrapper = document.createElement('div');
    threshWrapper.className = 'input-group inspector-field-span-2';
    threshWrapper.style.flexDirection = 'column';
    threshWrapper.style.alignItems = 'stretch';
    threshWrapper.style.marginBottom = '12px';

    const threshLabel = document.createElement('label');
    threshLabel.className = 'inspector-label';
    threshLabel.style.marginBottom = '6px';
    threshLabel.textContent =
      t('editor.inspector.fields.beatThreshold') ||
      'Do nhay phan tich (1.0 - 2.0)';

    const sliderContainer = document.createElement('div');
    sliderContainer.style.display = 'flex';
    sliderContainer.style.alignItems = 'center';
    sliderContainer.style.gap = '10px';

    const threshSlider = document.createElement('input');
    threshSlider.type = 'range';
    threshSlider.min = '1.0';
    threshSlider.max = '2.0';
    threshSlider.step = '0.05';
    threshSlider.value =
      event._beatThreshold !== undefined
        ? event._beatThreshold
        : '1.3';
    threshSlider.style.flex = '1';

    const threshValSpan = document.createElement('span');
    threshValSpan.textContent = threshSlider.value;
    threshValSpan.style.fontFamily = 'monospace';
    threshValSpan.style.width = '30px';

    threshSlider.addEventListener(
      'input',
      () => {
        threshValSpan.textContent = threshSlider.value;
        event._beatThreshold = parseFloat(threshSlider.value);
      }
    );

    sliderContainer.appendChild(threshSlider);
    sliderContainer.appendChild(threshValSpan);
    threshWrapper.appendChild(threshLabel);
    threshWrapper.appendChild(sliderContainer);
    parent.appendChild(threshWrapper);

    const btnContainer = document.createElement('div');
    btnContainer.className = 'inspector-field-span-2';
    btnContainer.style.display = 'flex';
    btnContainer.style.flexDirection = 'column';
    btnContainer.style.gap = '8px';
    btnContainer.style.marginBottom = '12px';

    const autoBtn = document.createElement('button');
    autoBtn.className = 'btn';
    autoBtn.dataset.inspectorAction = 'auto-detect-beats';
    autoBtn.style.background = '#9c27b0';
    autoBtn.style.color = '#fff';
    autoBtn.textContent =
      t('editor.inspector.fields.autoBeatBtn') ||
      'Tu dong tao nhip (Auto)';

    const loadingText = document.createElement('div');
    loadingText.style.fontSize = '12px';
    loadingText.style.color = '#ffd700';
    loadingText.style.display = 'none';
    loadingText.style.marginTop = '4px';
    loadingText.textContent =
      t('editor.inspector.fields.analyzing') ||
      'Dang phan tich am thanh...';

    autoBtn.addEventListener(
      'click',
      async () => {
        const source =
          event._file ||
          event._blobUrl ||
          ('/' + event.url);
        const threshold =
          event._beatThreshold !== undefined
            ? event._beatThreshold
            : 1.3;

        autoBtn.disabled = true;
        autoBtn.style.opacity = '0.5';
        loadingText.style.display = 'block';

        try {
          const { BeatDetector } = await import(
            '../utils/BeatDetector.js'
          );
          const beats = await BeatDetector.detectBeats(
            source,
            threshold
          );

          this.triggerUpdate('beforeChange');
          event.beats = beats;
          this.triggerUpdate();
          this.render();
          globalEventBus.emit(
            'audio:beats-auto-detected',
            {
              count: Array.isArray(beats) ? beats.length : 0,
              event
            }
          );
        } catch (err) {
          showToast(
            (t('editor.inspector.fields.analyzeError') ||
              'Error analyzing audio: ') +
            err.message,
            'error'
          );
        } finally {
          autoBtn.disabled = false;
          autoBtn.style.opacity = '1';
          loadingText.style.display = 'none';
        }
      }
    );
    btnContainer.appendChild(autoBtn);
    btnContainer.appendChild(loadingText);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'btn btn-secondary';
    clearBtn.dataset.inspectorAction = 'clear-all-beats';
    clearBtn.textContent =
      t('editor.inspector.fields.clearBeatsBtn') ||
      'Xoa tat ca nhip';
    clearBtn.addEventListener(
      'click',
      async () => {
        const confirmed = await customConfirm(
          t('editor.inspector.fields.confirmClearBeats') ||
          'Are you sure you want to clear all beats?'
        );
        if (confirmed) {
          this.triggerUpdate('beforeChange');
          event.beats = [];
          this.triggerUpdate();
          this.render();
          globalEventBus.emit(
            'audio:beats-cleared',
            {
              event
            }
          );
        }
      }
    );
    btnContainer.appendChild(clearBtn);

    parent.appendChild(btnContainer);
  }

  openNestedStageModal() {
    if (!this.selectedEvent) return;
    if (!this.nestedStageModal) {
      this.nestedStageModal = new NestedStageEditorModal({
        getStages: () => (Array.isArray(this.selectedEvent?.stages) ? this.selectedEvent.stages : []),
        getActiveStageIndex: () => (
          typeof this.activeStageIndex === 'number' ? this.activeStageIndex : 0
        ),
        renderLeftContent: (targetEl, opts) => {
          this.renderNestedStages(targetEl, opts);
        },
        onSelectStage: (stageIdx) => {
          this.activeStageIndex = stageIdx;
        },
        onTransformChange: (stageIdx, patch, isFinal) => {
          const event = this.selectedEvent;
          if (!event || !Array.isArray(event.stages) || !event.stages[stageIdx] || !patch) {
            return;
          }
          if (isFinal) {
            this.triggerUpdate('beforeChange');
          }
          const targets = this.getBatchTargets().filter(
            (item) => item && item.type !== 'audio' && item.type !== 'group'
          );
          for (const target of targets) {
            if (!Array.isArray(target.stages) || !target.stages[stageIdx]) {
              continue;
            }
            Object.assign(target.stages[stageIdx], patch);
          }
          this.triggerUpdate();
        },
        onClose: () => {
          this.render();
        }
      });
    }
    this.nestedStageModal.show();
  }

  renderNestedStages(parent, options = {}) {
    const event = this.selectedEvent;
    if (!event) return;

    const {
      showExpandButton = true,
      onStageMutated = null,
      onRefreshUi = null
    } = options;

    const refreshNestedUi = () => {
      if (typeof onRefreshUi === 'function') {
        onRefreshUi();
      } else {
        this.render();
      }
    };

    const notifyStageMutated = () => {
      if (typeof onStageMutated === 'function') {
        onStageMutated();
      }
    };

    if (!Array.isArray(event.stages) || event.stages.length === 0) {
      const defaultColor = event.color || '#ff4400';
      event.stages = [
        {
          shapeType: 'sphere',
          dynamicsType: 'standard',
          color: defaultColor,
          delay: 0.0,
          scale: 1.0,
          effects: ['strobe']
        },
        {
          shapeType: 'ring',
          dynamicsType: 'flow',
          color: '#00e5ff',
          delay: 0.45,
          scale: 0.82,
          effects: []
        },
        {
          shapeType: 'sphere',
          dynamicsType: 'crossette',
          color: '#ffd700',
          delay: 0.90,
          scale: 0.65,
          effects: ['crossette']
        },
        {
          shapeType: 'sphere',
          dynamicsType: 'willow',
          color: '#ffffff',
          delay: 1.35,
          scale: 0.50,
          effects: ['glitter-strobe']
        }
      ];
    }

    const stages = event.stages;
    if (typeof this.activeStageIndex !== 'number' || this.activeStageIndex >= stages.length) {
      this.activeStageIndex = 0;
    }

    const getNestedTargets = () => this.getBatchTargets().filter(
      (t) => t && t.type !== 'audio' && t.type !== 'group'
    );

    const mutateNestedTargets = (mutator) => {
      for (const target of getNestedTargets()) {
        mutator(target);
      }
    };

    const mutateActiveStageTargets = (
      stageIdx,
      mutator
    ) => {
      for (const target of getNestedTargets()) {
        if (!Array.isArray(target.stages) || target.stages.length === 0) {
          target.stages = JSON.parse(JSON.stringify(stages));
        }
        if (!target.stages[stageIdx]) {
          target.stages[stageIdx] = JSON.parse(
            JSON.stringify(stages[stageIdx] || stages[0])
          );
        }
        mutator(target.stages[stageIdx], target);
      }
    };

    const container = document.createElement('div');
    container.className = 'inspector-field-span-2';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '10px';

    // 1. Template Presets
    const templateWrapper = document.createElement('div');
    templateWrapper.style.display = 'flex';
    templateWrapper.style.flexDirection = 'column';
    templateWrapper.style.gap = '4px';

    const templateHeaderRow = document.createElement('div');
    templateHeaderRow.style.display = 'flex';
    templateHeaderRow.style.alignItems = 'center';
    templateHeaderRow.style.justifyContent = 'space-between';
    templateHeaderRow.style.gap = '6px';

    const templateLabel = document.createElement('label');
    templateLabel.className = 'inspector-label';
    templateLabel.textContent =
      t('editor.inspector.fields.templates') ||
      'Quick Templates';
    templateHeaderRow.appendChild(templateLabel);

    if (showExpandButton) {
      const expandBtn = document.createElement('button');
      expandBtn.type = 'button';
      expandBtn.className = 'nested-stage-expand-btn';
      const expandLabel =
        t('editor.inspector.nestedPreview.expandTooltip') ||
        'Open Detailed Shape Editor';
      expandBtn.title = expandLabel;
      if (typeof expandBtn.setAttribute === 'function') {
        expandBtn.setAttribute('aria-label', expandLabel);
      }
      expandBtn.style.width = '26px';
      expandBtn.style.height = '26px';
      expandBtn.style.padding = '0';
      expandBtn.style.border = 'none';
      expandBtn.style.borderRadius = '3px';
      expandBtn.style.background = 'transparent';
      expandBtn.style.color = '#94a3b8';
      expandBtn.style.cursor = 'pointer';
      expandBtn.style.display = 'inline-flex';
      expandBtn.style.alignItems = 'center';
      expandBtn.style.justifyContent = 'center';
      expandBtn.style.flexShrink = '0';
      expandBtn.style.transition = 'background-color 160ms ease, color 160ms ease';
      expandBtn.innerHTML =
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>';
      expandBtn.addEventListener('mouseenter', () => {
        expandBtn.style.background = 'rgba(255, 255, 255, 0.08)';
        expandBtn.style.color = '#00e5ff';
      });
      expandBtn.addEventListener('mouseleave', () => {
        expandBtn.style.background = 'transparent';
        expandBtn.style.color = '#94a3b8';
      });
      expandBtn.addEventListener('click', () => {
        this.openNestedStageModal();
      });
      templateHeaderRow.appendChild(expandBtn);
    }

    const templateSelect = document.createElement('select');
    templateSelect.className = 'inspector-input';
    templateSelect.style.fontSize = '11px';

    const TEMPLATE_PRESETS = [
      {
        key: 'custom',
        label: t('editor.inspector.options.templates.custom') || 'Custom'
      },
      {
        key: 'chrysanthemumSimultaneous',
        label:
          t('editor.inspector.options.templates.chrysanthemumSimultaneous') ||
          '4 Layer Simultaneous Chrysanthemum',
        mode: 'concentric',
        stages: [
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ff3333',
            delay: 0.0,
            scale: 1.0,
            effects: []
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ffd700',
            delay: 0.0,
            scale: 0.78,
            effects: []
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#00e5ff',
            delay: 0.0,
            scale: 0.56,
            effects: []
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ffffff',
            delay: 0.0,
            scale: 0.35,
            effects: ['strobe']
          }
        ]
      },
      {
        key: 'classic',
        label: t('editor.inspector.options.templates.classic') || 'Classic Brocade Cascade',
        mode: 'concentric',
        stages: [
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ff4400',
            delay: 0.0,
            scale: 1.0,
            effects: ['strobe']
          },
          {
            shapeType: 'ring',
            dynamicsType: 'flow',
            color: '#00e5ff',
            delay: 0.45,
            scale: 0.82,
            effects: []
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'crossette',
            color: '#ffd700',
            delay: 0.90,
            scale: 0.65,
            effects: ['crossette']
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'willow',
            color: '#ffffff',
            delay: 1.35,
            scale: 0.50,
            effects: ['glitter-strobe']
          }
        ]
      },
      {
        key: 'satellite',
        label: t('editor.inspector.options.templates.satellite') || 'Satellite Star Cluster',
        mode: 'satellite',
        stages: [
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ff2255',
            delay: 0.0,
            scale: 1.0,
            effects: ['strobe']
          },
          {
            shapeType: 'star',
            dynamicsType: 'standard',
            color: '#00e5ff',
            delay: 0.35,
            scale: 0.85,
            effects: ['glitter-strobe']
          },
          {
            shapeType: 'star',
            dynamicsType: 'flow',
            color: '#ffd700',
            delay: 0.70,
            scale: 0.70,
            effects: ['crackle']
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'crossette',
            color: '#cc44ff',
            delay: 1.05,
            scale: 0.55,
            effects: ['crossette']
          }
        ]
      },
      {
        key: 'ghost',
        label: t('editor.inspector.options.templates.ghost') || 'Ghost Strobe Symphony',
        mode: 'concentric',
        stages: [
          {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#00ff88',
            delay: 0.0,
            scale: 1.0,
            effects: ['ghost']
          },
          {
            shapeType: 'double-helix',
            dynamicsType: 'flow',
            color: '#00d0ff',
            delay: 0.50,
            scale: 0.80,
            effects: ['ghost-flare']
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'willow',
            color: '#ffffff',
            delay: 1.00,
            scale: 0.60,
            effects: ['white-strobe']
          }
        ]
      },
      {
        key: 'crossette',
        label: t('editor.inspector.options.templates.crossette') || 'Crossette Matrix',
        mode: 'concentric',
        stages: [
          {
            shapeType: 'sphere',
            dynamicsType: 'crossette',
            color: '#ff3366',
            delay: 0.0,
            scale: 1.0,
            effects: ['crossette']
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'crossette',
            color: '#ffd700',
            delay: 0.40,
            scale: 0.80,
            effects: ['crossette']
          },
          {
            shapeType: 'ring',
            dynamicsType: 'crossette',
            color: '#00ffcc',
            delay: 0.80,
            scale: 0.65,
            effects: ['crossette']
          },
          {
            shapeType: 'sphere',
            dynamicsType: 'willow',
            color: '#ffffff',
            delay: 1.20,
            scale: 0.50,
            effects: ['glitter-strobe']
          }
        ]
      },
      {
        key: 'horsetail_waterfall',
        label: t('editor.inspector.options.templates.horsetail_waterfall') || 'Horsetail Waterfall',
        mode: 'standard',
        stages: [
          {
            shapeType: 'horsetail',
            dynamicsType: 'horsetail',
            color: '#ffc83d',
            delay: 0.0,
            scale: 1.0,
            effects: []
          }
        ]
      }
    ];

    const activeTplKey = event._selectedTemplateKey || 'custom';
    const sortedTemplates = [...TEMPLATE_PRESETS].sort((a, b) => {
      if (a.key === 'custom') return -1;
      if (b.key === 'custom') return 1;
      const labelA = en?.editor?.inspector?.options?.templates?.[a.key] || a.label;
      const labelB = en?.editor?.inspector?.options?.templates?.[b.key] || b.label;
      return labelA.localeCompare(labelB, 'en', { sensitivity: 'base' });
    });

    sortedTemplates.forEach(tpl => {
      const opt = document.createElement('option');
      opt.value = tpl.key;
      opt.textContent = tpl.label;
      if (tpl.key === activeTplKey) {
        opt.selected = true;
      }
      templateSelect.appendChild(opt);
    });

    templateSelect.addEventListener(
      'change',
      (e) => {
        const selectedTpl = TEMPLATE_PRESETS.find(t => t.key === e.target.value);
        if (selectedTpl && selectedTpl.stages) {
          this.triggerUpdate('beforeChange');
          mutateNestedTargets((target) => {
            target.preset = 'multi_nested';
            target.multiNested = true;
            target.nestingMode = selectedTpl.mode;
            target.stages = JSON.parse(JSON.stringify(selectedTpl.stages));
            target._selectedTemplateKey = selectedTpl.key;
          });
          this.activeStageIndex = 0;
          this.triggerUpdate();
          this.onUpdate();
          refreshNestedUi();
        }
      }
    );

    templateWrapper.appendChild(templateHeaderRow);
    templateWrapper.appendChild(templateSelect);
    container.appendChild(templateWrapper);

    // 2. Nesting Mode Segmented Buttons
    const modeWrapper = document.createElement('div');
    modeWrapper.style.display = 'flex';
    modeWrapper.style.flexDirection = 'column';
    modeWrapper.style.gap = '4px';

    const modeLabel = document.createElement('label');
    modeLabel.className = 'inspector-label';
    modeLabel.textContent =
      t('editor.inspector.fields.nestingMode') ||
      'Nesting Pattern';
    this.attachLabelTooltip(modeLabel, 'nestingMode');

    const modeButtonGroup = document.createElement('div');
    modeButtonGroup.style.display = 'grid';
    modeButtonGroup.style.gridTemplateColumns = '1fr 1fr';
    modeButtonGroup.style.gap = '6px';

    const currentMode = event.nestingMode || 'concentric';
    const modes = [
      {
        key: 'concentric',
        label: t('editor.inspector.options.nestingMode.concentric') || 'Concentric Time Cascade'
      },
      {
        key: 'satellite',
        label: t('editor.inspector.options.nestingMode.satellite') || 'Satellite Dispersion'
      }
    ];

    modes.forEach(m => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isActive = currentMode === m.key;
      btn.style.padding = '6px 4px';
      btn.style.fontSize = '11px';
      btn.style.borderRadius = '4px';
      btn.style.cursor = 'pointer';
      btn.style.border = isActive
        ? '1px solid #3498db'
        : '1px solid rgba(255, 255, 255, 0.12)';
      btn.style.background = isActive
        ? 'rgba(52, 152, 219, 0.25)'
        : 'rgba(255, 255, 255, 0.04)';
      btn.style.color = isActive
        ? '#ffffff'
        : '#8a9ba8';
      btn.style.fontWeight = isActive
        ? 'bold'
        : 'normal';
      btn.textContent = m.label;

      btn.addEventListener(
        'click',
        () => {
          if (event.nestingMode !== m.key) {
            this.triggerUpdate('beforeChange');
            mutateNestedTargets((target) => {
              target.nestingMode = m.key;
            });
            this.triggerUpdate();
            refreshNestedUi();
          }
        }
      );
      modeButtonGroup.appendChild(btn);
    });

    modeWrapper.appendChild(modeLabel);
    modeWrapper.appendChild(modeButtonGroup);
    container.appendChild(modeWrapper);

    // 2.5 Stage Color Gradient Blend (smoothly interpolate from Stage 1 to Last Stage)
    const canBlendGradient = stages.length >= 3;
    const firstStageColor = stages[0]?.color || '#ff4444';
    const lastStageColor = stages[stages.length - 1]?.color || '#ffd700';

    const gradientWrap = document.createElement('div');
    gradientWrap.style.display = 'flex';
    gradientWrap.style.alignItems = 'center';
    gradientWrap.style.justifyContent = 'space-between';
    gradientWrap.style.gap = '6px';

    const blendBtn = document.createElement('button');
    blendBtn.type = 'button';
    blendBtn.className = 'nested-stage-blend-gradient-btn';
    blendBtn.disabled = !canBlendGradient;
    const blendLabelText =
      t('editor.inspector.nestedPreview.blendStageColors') ||
      'Blend Stage Colors';
    blendBtn.title = blendLabelText;
    if (typeof blendBtn.setAttribute === 'function') {
      blendBtn.setAttribute('aria-label', blendLabelText);
    }
    blendBtn.style.display = 'inline-flex';
    blendBtn.style.alignItems = 'center';
    blendBtn.style.gap = '6px';
    blendBtn.style.padding = '3px 7px';
    blendBtn.style.border = 'none';
    blendBtn.style.borderRadius = '3px';
    blendBtn.style.background = 'transparent';
    blendBtn.style.color = canBlendGradient ? '#cbd5e1' : '#64748b';
    blendBtn.style.fontSize = '11px';
    blendBtn.style.cursor = canBlendGradient ? 'pointer' : 'not-allowed';
    blendBtn.style.opacity = canBlendGradient ? '1' : '0.45';
    blendBtn.style.transition = 'background-color 160ms ease, color 160ms ease, opacity 160ms ease';

    if (canBlendGradient) {
      blendBtn.addEventListener('mouseenter', () => {
        blendBtn.style.background = 'rgba(255, 255, 255, 0.09)';
        blendBtn.style.color = '#ffffff';
      });
      blendBtn.addEventListener('mouseleave', () => {
        blendBtn.style.background = 'transparent';
        blendBtn.style.color = '#cbd5e1';
      });
    }

    const gradBar = document.createElement('span');
    gradBar.style.display = 'inline-block';
    gradBar.style.width = '34px';
    gradBar.style.height = '8px';
    gradBar.style.borderRadius = '2px';
    gradBar.style.background = `linear-gradient(90deg, ${firstStageColor}, ${lastStageColor})`;
    gradBar.style.flexShrink = '0';
    blendBtn.appendChild(gradBar);

    const blendTxt = document.createElement('span');
    blendTxt.textContent = `${blendLabelText} S1 -> S${stages.length}`;
    blendBtn.appendChild(blendTxt);

    blendBtn.addEventListener('click', () => {
      if (!canBlendGradient) {
        return;
      }
      this.triggerUpdate('beforeChange');
      mutateNestedTargets((target) => {
        if (!Array.isArray(target.stages) || target.stages.length === 0) {
          target.stages = JSON.parse(JSON.stringify(stages));
        }
        applyStageColorGradient(target.stages);
      });
      this.triggerUpdate();
      refreshNestedUi();
    });

    gradientWrap.appendChild(blendBtn);
    container.appendChild(gradientWrap);

    // 3. Stage Tabs Bar
    const tabsWrapper = document.createElement('div');
    tabsWrapper.style.display = 'flex';
    tabsWrapper.style.gap = '4px';
    tabsWrapper.style.alignItems = 'center';
    tabsWrapper.style.overflowX = 'auto';
    tabsWrapper.style.paddingBottom = '4px';

    stages.forEach((stage, idx) => {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      const isSelected = idx === this.activeStageIndex;
      tabBtn.style.display = 'flex';
      tabBtn.style.alignItems = 'center';
      tabBtn.style.gap = '5px';
      tabBtn.style.padding = '5px 8px';
      tabBtn.style.fontSize = '11px';
      tabBtn.style.borderRadius = '4px';
      tabBtn.style.cursor = 'pointer';
      tabBtn.style.border = isSelected
        ? '1px solid #3498db'
        : '1px solid rgba(255, 255, 255, 0.12)';
      tabBtn.style.background = isSelected
        ? 'rgba(52, 152, 219, 0.3)'
        : 'rgba(255, 255, 255, 0.04)';
      tabBtn.style.color = isSelected
        ? '#ffffff'
        : '#8a9ba8';
      tabBtn.style.fontWeight = isSelected
        ? 'bold'
        : 'normal';

      const dot = document.createElement('span');
      dot.style.width = '7px';
      dot.style.height = '7px';
      dot.style.borderRadius = '50%';
      dot.style.background = stage.color || '#ff4400';
      dot.style.flexShrink = '0';
      tabBtn.appendChild(dot);

      const tabText = document.createElement('span');
      const stageDelay = typeof stage.delay === 'number' ? stage.delay.toFixed(2) : '0.00';
      tabText.textContent = `S${idx + 1} ${stageDelay}s`;
      tabBtn.appendChild(tabText);

      tabBtn.addEventListener(
        'click',
        () => {
          this.activeStageIndex = idx;
          refreshNestedUi();
        }
      );
      tabsWrapper.appendChild(tabBtn);
    });

    if (stages.length < MAX_NESTED_STAGES) {
      const addTabBtn = document.createElement('button');
      addTabBtn.type = 'button';
      addTabBtn.style.padding = '5px 8px';
      addTabBtn.style.fontSize = '11px';
      addTabBtn.style.borderRadius = '4px';
      addTabBtn.style.cursor = 'pointer';
      addTabBtn.style.border = '1px dashed rgba(255, 255, 255, 0.25)';
      addTabBtn.style.background = 'rgba(255, 255, 255, 0.04)';
      addTabBtn.style.color = '#3498db';
      addTabBtn.textContent = '+ ' + (t('editor.inspector.fields.addStage') || 'Add');
      addTabBtn.title = t('editor.inspector.fields.addStage') || 'Add Stage';

      addTabBtn.addEventListener(
        'click',
        () => {
          this.triggerUpdate('beforeChange');
          const nextIdx = stages.length;
          const fallbackColors = [
            '#ff4400',
            '#00e5ff',
            '#ffd700',
            '#ffffff',
            '#ff00ff',
            '#34c759',
            '#38bdf8',
            '#ff6b6b'
          ];
          const newStageTemplate = {
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: fallbackColors[nextIdx % fallbackColors.length],
            delay: parseFloat((nextIdx * 0.45).toFixed(2)),
            scale: Math.max(0.3, parseFloat((1.0 - nextIdx * 0.1).toFixed(2))),
            particleCountMultiplier: 1.0,
            starLifeMultiplier: 1.0,
            effects: []
          };
          mutateNestedTargets((target) => {
            if (!Array.isArray(target.stages) || target.stages.length === 0) {
              target.stages = JSON.parse(JSON.stringify(stages));
            }
            if (target.stages.length < MAX_NESTED_STAGES) {
              target.stages.push(JSON.parse(JSON.stringify(newStageTemplate)));
            }
          });
          this.activeStageIndex = stages.length - 1;
          this.triggerUpdate();
          refreshNestedUi();
        }
      );
      tabsWrapper.appendChild(addTabBtn);
    }

    container.appendChild(tabsWrapper);

    // 4. Visual Cascade Timeline Strip
    const stageDelays = stages.map(s => (typeof s.delay === 'number' ? s.delay : 0));
    const maxDelayVal = Math.max(2.0, Math.max(...stageDelays) + 0.3);

    const timelineStrip = document.createElement('div');
    timelineStrip.style.position = 'relative';
    timelineStrip.style.height = '24px';
    timelineStrip.style.background = 'rgba(0, 0, 0, 0.4)';
    timelineStrip.style.border = '1px solid rgba(255, 255, 255, 0.08)';
    timelineStrip.style.borderRadius = '4px';
    timelineStrip.style.display = 'flex';
    timelineStrip.style.alignItems = 'center';
    timelineStrip.style.padding = '0 6px';

    // Grid ticks on strip
    for (let s = 0.5; s <= maxDelayVal; s += 0.5) {
      const tick = document.createElement('div');
      tick.style.position = 'absolute';
      tick.style.left = `${(s / maxDelayVal) * 94 + 3}%`;
      tick.style.top = '0';
      tick.style.bottom = '0';
      tick.style.width = '1px';
      tick.style.background = 'rgba(255, 255, 255, 0.05)';
      timelineStrip.appendChild(tick);
    }

    stages.forEach((stage, idx) => {
      const pip = document.createElement('div');
      const isSelected = idx === this.activeStageIndex;
      const sDelay = typeof stage.delay === 'number' ? stage.delay : 0;
      const leftPercent = Math.min(94, Math.max(3, (sDelay / maxDelayVal) * 94 + 3));

      pip.style.position = 'absolute';
      pip.style.left = `${leftPercent}%`;
      pip.style.transform = 'translateX(-50%)';
      pip.style.width = isSelected ? '14px' : '10px';
      pip.style.height = isSelected ? '14px' : '10px';
      pip.style.borderRadius = '50%';
      pip.style.background = stage.color || '#ff4400';
      pip.style.border = isSelected ? '2px solid #ffffff' : '1px solid rgba(0, 0, 0, 0.6)';
      pip.style.boxShadow = isSelected ? `0 0 8px ${stage.color || '#3498db'}` : 'none';
      pip.style.cursor = 'pointer';
      pip.style.zIndex = isSelected ? '2' : '1';
      pip.title = `Stage ${idx + 1} (${sDelay.toFixed(2)}s)`;

      pip.addEventListener(
        'click',
        () => {
          this.activeStageIndex = idx;
          refreshNestedUi();
        }
      );
      timelineStrip.appendChild(pip);
    });

    container.appendChild(timelineStrip);

    // 5. Active Stage Editor Card
    const currentIdx = this.activeStageIndex;
    const stage = stages[currentIdx];

    if (stage) {
      const card = document.createElement('div');
      card.className = 'inspector-subcard';
      card.style.background = 'rgba(255, 255, 255, 0.03)';
      card.style.border = '1px solid rgba(255, 255, 255, 0.1)';
      card.style.borderRadius = '6px';
      card.style.padding = '10px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '8px';

      // Stage Card Header: Indicator & Actions
      const cardHeader = document.createElement('div');
      cardHeader.style.display = 'flex';
      cardHeader.style.justifyContent = 'space-between';
      cardHeader.style.alignItems = 'center';

      const titleGroup = document.createElement('div');
      titleGroup.style.display = 'flex';
      titleGroup.style.alignItems = 'center';
      titleGroup.style.gap = '6px';

      const colorSwatch = document.createElement('div');
      colorSwatch.style.width = '10px';
      colorSwatch.style.height = '10px';
      colorSwatch.style.borderRadius = '50%';
      colorSwatch.style.background = stage.color || '#ff4400';

      const title = document.createElement('span');
      title.style.fontWeight = 'bold';
      title.style.fontSize = '12px';
      title.style.color = '#ffffff';
      title.textContent = `${t('editor.inspector.fields.stage') || 'Stage'} ${currentIdx + 1} / ${stages.length}`;

      titleGroup.appendChild(colorSwatch);
      titleGroup.appendChild(title);
      cardHeader.appendChild(titleGroup);

      const actionGroup = document.createElement('div');
      actionGroup.style.display = 'flex';
      actionGroup.style.gap = '4px';

      // Duplicate Stage
      if (stages.length < MAX_NESTED_STAGES) {
        const dupBtn = document.createElement('button');
        dupBtn.type = 'button';
        dupBtn.style.background = 'rgba(255, 255, 255, 0.06)';
        dupBtn.style.border = '1px solid rgba(255, 255, 255, 0.12)';
        dupBtn.style.color = '#c2cbd2';
        dupBtn.style.borderRadius = '3px';
        dupBtn.style.padding = '2px 6px';
        dupBtn.style.fontSize = '10px';
        dupBtn.style.cursor = 'pointer';
        dupBtn.textContent = t('editor.inspector.fields.duplicateStage') || 'Duplicate';
        dupBtn.title = t('editor.inspector.fields.duplicateStage') || 'Duplicate Stage';

        dupBtn.addEventListener(
          'click',
          () => {
            this.triggerUpdate('beforeChange');
            const clone = JSON.parse(JSON.stringify(stage));
            clone.delay = parseFloat(((clone.delay || 0) + 0.45).toFixed(2));
            mutateNestedTargets((target) => {
              if (!Array.isArray(target.stages) || target.stages.length === 0) {
                target.stages = JSON.parse(JSON.stringify(stages));
              }
              if (target.stages.length < MAX_NESTED_STAGES) {
                target.stages.splice(
                  currentIdx + 1,
                  0,
                  JSON.parse(JSON.stringify(clone))
                );
              }
            });
            this.activeStageIndex = currentIdx + 1;
            this.triggerUpdate();
            refreshNestedUi();
          }
        );
        actionGroup.appendChild(dupBtn);
      }

      // Delete Stage
      if (stages.length > 2) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.style.background = 'rgba(231, 76, 60, 0.15)';
        delBtn.style.border = '1px solid rgba(231, 76, 60, 0.3)';
        delBtn.style.color = '#ff6b6b';
        delBtn.style.borderRadius = '3px';
        delBtn.style.padding = '2px 6px';
        delBtn.style.fontSize = '10px';
        delBtn.style.cursor = 'pointer';
        delBtn.textContent = t('editor.inspector.fields.removeStage') || 'Delete';
        delBtn.title = t('editor.inspector.fields.removeStage') || 'Delete Stage';

        delBtn.addEventListener(
          'click',
          () => {
            this.triggerUpdate('beforeChange');
            mutateNestedTargets((target) => {
              if (Array.isArray(target.stages) && target.stages.length > 2) {
                target.stages.splice(currentIdx, 1);
              }
            });
            this.activeStageIndex = Math.max(0, currentIdx - 1);
            this.triggerUpdate();
            refreshNestedUi();
          }
        );
        actionGroup.appendChild(delBtn);
      }

      cardHeader.appendChild(actionGroup);
      card.appendChild(cardHeader);

      const calculateStageDuration = () => {
        const baseLife = FIREWORK_CONFIG?.BURST?.baseLife ?? 2.3;
        const stageMul = (stage.starLifeMultiplier !== undefined && !isNaN(Number(stage.starLifeMultiplier)))
          ? Math.max(0.01, Number(stage.starLifeMultiplier))
          : ((event.starLifeMultiplier !== undefined && !isNaN(Number(event.starLifeMultiplier)))
              ? Math.max(0.01, Number(event.starLifeMultiplier))
              : 1.0);
        const stageScale = (stage.scale !== undefined && !isNaN(Number(stage.scale)))
          ? Number(stage.scale)
          : 1.0;
        return Math.max(
          0.5,
          Math.round(baseLife * stageMul * stageScale * 10) / 10
        );
      };

      const stageCompEditor = new InspectorCompositionEditor({
        getTarget: () => stage,
        mutate: (mutatorFn, opts = {}) => {
          if (!opts.skipBeforeChange) {
            this.triggerUpdate('beforeChange');
          }
          mutateActiveStageTargets(
            currentIdx,
            mutatorFn
          );
          this.triggerUpdate();
          notifyStageMutated();
        },
        onRender: () => refreshNestedUi(),
        getEnglishOptionLabel,
        fieldMeta: {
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
          showBurstSound: true
        }
      });

      stageCompEditor.renderFullComposition(
        card,
        {
          renderContextControls: (targetCard) => {
            // Burst Delay Slider & Number
            const delayWrapper = document.createElement('div');
            delayWrapper.style.display = 'flex';
            delayWrapper.style.flexDirection = 'column';
            delayWrapper.style.gap = '2px';

            const delayHeader = document.createElement('div');
            delayHeader.style.display = 'flex';
            delayHeader.style.justifyContent = 'space-between';

            const delayLbl = document.createElement('label');
            delayLbl.className = 'inspector-label';
            delayLbl.style.fontSize = '10px';
            delayLbl.textContent =
              t('editor.inspector.fields.delay') ||
              'Burst Delay';
            this.attachLabelTooltip(delayLbl, 'delay');

            const delayValText = document.createElement('span');
            delayValText.style.fontSize = '11px';
            delayValText.style.color = '#3498db';
            delayValText.textContent = `${(stage.delay || 0).toFixed(2)}s`;

            delayHeader.appendChild(delayLbl);
            delayHeader.appendChild(delayValText);
            delayWrapper.appendChild(delayHeader);

            const delayInputRow = document.createElement('div');
            delayInputRow.style.display = 'flex';
            delayInputRow.style.alignItems = 'center';
            delayInputRow.style.gap = '8px';

            const delaySlider = document.createElement('input');
            delaySlider.type = 'range';
            delaySlider.min = '0';
            delaySlider.max = '3';
            delaySlider.step = '0.05';
            delaySlider.value = stage.delay !== undefined ? stage.delay : (currentIdx * 0.45);
            delaySlider.style.flex = '1';
            delaySlider.style.minWidth = '0';

            const delayNum = document.createElement('input');
            delayNum.type = 'number';
            delayNum.className = 'inspector-input';
            delayNum.style.width = '60px';
            delayNum.style.fontSize = '11px';
            delayNum.step = '0.05';
            delayNum.min = '0';
            delayNum.max = '3';
            delayNum.value = stage.delay !== undefined ? stage.delay : (currentIdx * 0.45);

            delaySlider.addEventListener(
              'input',
              (e) => {
                const val = parseFloat(e.target.value) || 0;
                mutateActiveStageTargets(
                  currentIdx,
                  (targetStage) => {
                    targetStage.delay = val;
                  }
                );
                delayNum.value = val;
                delayValText.textContent = `${val.toFixed(2)}s`;
                this.triggerUpdate();
                notifyStageMutated();
              }
            );

            delayNum.addEventListener(
              'change',
              (e) => {
                const val = parseFloat(e.target.value) || 0;
                this.triggerUpdate('beforeChange');
                mutateActiveStageTargets(
                  currentIdx,
                  (targetStage) => {
                    targetStage.delay = val;
                  }
                );
                delaySlider.value = val;
                delayValText.textContent = `${val.toFixed(2)}s`;
                this.triggerUpdate();
                refreshNestedUi();
              }
            );

            delayInputRow.appendChild(delaySlider);
            delayInputRow.appendChild(delayNum);
            delayWrapper.appendChild(delayInputRow);
            targetCard.appendChild(delayWrapper);

            // Stage Geometry Transform Controls (Offset, Rotation, Axis Scale)
            const geomBox = document.createElement('div');
            geomBox.style.display = 'flex';
            geomBox.style.flexDirection = 'column';
            geomBox.style.gap = '6px';
            geomBox.style.paddingTop = '6px';
            geomBox.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';

            const geomHeader = document.createElement('div');
            geomHeader.style.display = 'flex';
            geomHeader.style.alignItems = 'center';
            geomHeader.style.justifyContent = 'space-between';

            const geomTitle = document.createElement('label');
            geomTitle.className = 'inspector-label';
            geomTitle.style.fontSize = '10px';
            geomTitle.textContent =
              t('editor.inspector.nestedPreview.stageGeometry') ||
              'Stage Geometry Transform';
            geomHeader.appendChild(geomTitle);

            const resetGeomBtn = document.createElement('button');
            resetGeomBtn.type = 'button';
            resetGeomBtn.style.background = 'transparent';
            resetGeomBtn.style.border = 'none';
            resetGeomBtn.style.borderRadius = '3px';
            resetGeomBtn.style.color = '#94a3b8';
            resetGeomBtn.style.fontSize = '10px';
            resetGeomBtn.style.cursor = 'pointer';
            resetGeomBtn.style.padding = '2px 5px';
            resetGeomBtn.textContent =
              t('editor.inspector.nestedPreview.reset') || 'Reset';
            resetGeomBtn.title =
              t('editor.inspector.nestedPreview.resetShapeTooltip') ||
              'Reset active stage offset, rotation, and axis scale';
            resetGeomBtn.addEventListener('click', () => {
              this.triggerUpdate('beforeChange');
              mutateActiveStageTargets(
                currentIdx,
                (targetStage) => {
                  targetStage.offsetX = 0;
                  targetStage.offsetY = 0;
                  targetStage.offsetZ = 0;
                  targetStage.rotX = 0;
                  targetStage.rotY = 0;
                  targetStage.rotZ = 0;
                  targetStage.scaleX = 1;
                  targetStage.scaleY = 1;
                  targetStage.scaleZ = 1;
                }
              );
              this.triggerUpdate();
              refreshNestedUi();
            });
            geomHeader.appendChild(resetGeomBtn);
            geomBox.appendChild(geomHeader);

            const addTripleRow = (rowLabel, specs) => {
              const rowWrap = document.createElement('div');
              rowWrap.style.display = 'flex';
              rowWrap.style.flexDirection = 'column';
              rowWrap.style.gap = '2px';

              const lbl = document.createElement('span');
              lbl.style.fontSize = '10px';
              lbl.style.color = '#94a3b8';
              lbl.textContent = rowLabel;
              rowWrap.appendChild(lbl);

              const grid = document.createElement('div');
              grid.style.display = 'grid';
              grid.style.gridTemplateColumns = '1fr 1fr 1fr';
              grid.style.gap = '4px';

              for (const spec of specs) {
                const cell = document.createElement('div');
                cell.style.display = 'flex';
                cell.style.alignItems = 'center';
                cell.style.gap = '3px';

                const axisTag = document.createElement('span');
                axisTag.style.fontSize = '10px';
                axisTag.style.color = '#64748b';
                axisTag.style.width = '10px';
                axisTag.textContent = spec.axis;

                const inp = document.createElement('input');
                inp.type = 'number';
                inp.className = 'inspector-input';
                inp.style.width = '100%';
                inp.style.minWidth = '0';
                inp.style.fontSize = '10px';
                inp.style.padding = '3px 4px';
                inp.step = String(spec.step);
                inp.min = String(spec.min);
                inp.max = String(spec.max);
                const curVal = stage[spec.key] !== undefined && Number.isFinite(Number(stage[spec.key]))
                  ? Number(stage[spec.key])
                  : spec.defaultVal;
                inp.value = String(curVal);

                inp.addEventListener('input', (e) => {
                  const raw = parseFloat(e.target.value);
                  if (!Number.isFinite(raw)) return;
                  const clamped = Math.max(spec.min, Math.min(spec.max, raw));
                  mutateActiveStageTargets(
                    currentIdx,
                    (targetStage) => {
                      targetStage[spec.key] = clamped;
                    }
                  );
                  this.triggerUpdate();
                  notifyStageMutated();
                });
                inp.addEventListener('change', (e) => {
                  const raw = parseFloat(e.target.value);
                  const clamped = Number.isFinite(raw)
                    ? Math.max(spec.min, Math.min(spec.max, raw))
                    : spec.defaultVal;
                  this.triggerUpdate('beforeChange');
                  mutateActiveStageTargets(
                    currentIdx,
                    (targetStage) => {
                      targetStage[spec.key] = clamped;
                    }
                  );
                  inp.value = String(clamped);
                  this.triggerUpdate();
                  notifyStageMutated();
                });

                cell.appendChild(axisTag);
                cell.appendChild(inp);
                grid.appendChild(cell);
              }
              rowWrap.appendChild(grid);
              geomBox.appendChild(rowWrap);
            };

            addTripleRow(
              t('editor.inspector.nestedPreview.offset') || 'Center Offset',
              [
                { axis: 'X', key: 'offsetX', min: -2, max: 2, step: 0.05, defaultVal: 0 },
                { axis: 'Y', key: 'offsetY', min: -2, max: 2, step: 0.05, defaultVal: 0 },
                { axis: 'Z', key: 'offsetZ', min: -2, max: 2, step: 0.05, defaultVal: 0 }
              ]
            );
            addTripleRow(
              t('editor.inspector.nestedPreview.rotation') || 'Rotation Degrees',
              [
                { axis: 'X', key: 'rotX', min: -180, max: 180, step: 5, defaultVal: 0 },
                { axis: 'Y', key: 'rotY', min: -180, max: 180, step: 5, defaultVal: 0 },
                { axis: 'Z', key: 'rotZ', min: -180, max: 180, step: 5, defaultVal: 0 }
              ]
            );
            addTripleRow(
              t('editor.inspector.nestedPreview.axisScale') || 'Axis Scale',
              [
                { axis: 'X', key: 'scaleX', min: 0.2, max: 2.5, step: 0.05, defaultVal: 1 },
                { axis: 'Y', key: 'scaleY', min: 0.2, max: 2.5, step: 0.05, defaultVal: 1 },
                { axis: 'Z', key: 'scaleZ', min: 0.2, max: 2.5, step: 0.05, defaultVal: 1 }
              ]
            );
            targetCard.appendChild(geomBox);
          },
          renderActiveEffects: (targetCard) => {
            this.renderSubTargetEffects(
              targetCard,
              stage,
              calculateStageDuration,
              {
                onMutate: (applyFn) => {
                  this.triggerUpdate('beforeChange');
                  mutateActiveStageTargets(
                    currentIdx,
                    (targetStage) => applyFn(targetStage)
                  );
                  this.triggerUpdate();
                }
              }
            );
          }
        }
      );

      container.appendChild(card);
    }

    parent.appendChild(container);
  }

  renderWaveCurveEditor(parent) {
    const event = this.selectedEvent;
    if (!event) return;

    const count = Math.max(2, Number(event.count) || 12);
    if (!Array.isArray(event.wavePoints) || event.wavePoints.length !== count) {
      event.wavePoints = resampleWavePoints(event.wavePoints || DEFAULT_WAVE_POINTS, count);
    }

    const container = document.createElement('div');
    container.className = 'inspector-field-span-2';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '8px';

    const editor = new WaveCurveEditor({
      points: event.wavePoints,
      shellCount: count,
      wavePreset: event.wavePreset || 'custom',
      onChange: (newPoints, newCount, newPreset) => {
        this.triggerUpdate('beforeChange');
        event.wavePoints = newPoints;
        if (newPreset) {
          event.wavePreset = newPreset;
        }
        if (newCount && event.count !== newCount) {
          event.count = newCount;
          const countInput = this.container?.querySelector?.('input[data-field-name="count"]');
          if (countInput) countInput.value = newCount;
        }
        this.triggerUpdate();
      }
    });

    container.appendChild(editor.getElement());
    parent.appendChild(container);
  }

  renderSecondBurst(parent) {
    const event = this.selectedEvent;
    if (!event) return;

    if (!event.secondBurst || typeof event.secondBurst !== 'object') {
      event.secondBurst = {
        enabled: true,
        childShells: [
          {
            ratio: 0.20,
            triggerTiming: 0.50,
            distributionMode: 'random',
            shapeType: 'sphere',
            dynamicsType: 'standard',
            color: '#ffd700',
            scale: 0.35,
            effects: ['strobe']
          }
        ]
      };
    }

    const sb = event.secondBurst;
    if (!Array.isArray(sb.childShells) || sb.childShells.length === 0) {
      sb.childShells = [
        {
          ratio: 0.20,
          triggerTiming: 0.50,
          distributionMode: 'random',
          shapeType: 'sphere',
          dynamicsType: 'standard',
          color: '#ffd700',
          scale: 0.35,
          effects: ['strobe']
        }
      ];
    }

    const childShells = sb.childShells;
    if (typeof this.activeChildShellIndex !== 'number' || this.activeChildShellIndex >= childShells.length) {
      this.activeChildShellIndex = 0;
    }

    const container = document.createElement('div');
    container.className = 'inspector-field-span-2';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.gap = '10px';

    // Summary header: Total conversion ratio
    const totalAllocated = childShells.reduce((sum, c) => {
      return sum + (typeof c.ratio === 'number' ? c.ratio : 0.20);
    }, 0);

    const summaryRow = document.createElement('div');
    summaryRow.style.display = 'flex';
    summaryRow.style.justifyContent = 'space-between';
    summaryRow.style.alignItems = 'center';
    summaryRow.style.padding = '0 2px';

    const targets = this.getBatchTargets();
    const syncCount = targets.filter((tgt) => tgt && tgt.secondBurst).length;

    const summaryLabel = document.createElement('span');
    summaryLabel.style.fontSize = '10px';
    summaryLabel.style.color = '#64748b';
    summaryLabel.textContent = this.isBatchMode() && syncCount > 1
      ? `${t('editor.inspector.batchSyncing') || 'Syncing'} ${syncCount}`
      : (t('editor.inspector.fields.secondBurstRatio') || 'Ratio');

    const hintTooltip = t('editor.inspector.fields.secondBurstHint') ||
      'Keep ratio between 20% and 35% for optimal density and 60 FPS performance';

    const summaryPercent = document.createElement('span');
    summaryPercent.style.fontSize = '10.5px';
    summaryPercent.style.fontWeight = '600';
    summaryPercent.style.color = totalAllocated > 0.6 ? '#f39c12' : '#38bdf8';
    summaryPercent.style.whiteSpace = 'nowrap';
    summaryPercent.style.cursor = 'help';
    summaryPercent.title = hintTooltip;
    summaryPercent.textContent = `${Math.round(totalAllocated * 100)}%`;

    summaryRow.appendChild(summaryLabel);
    summaryRow.appendChild(summaryPercent);
    container.appendChild(summaryRow);

    // 1. Child Shells Tabs Bar
    const tabsWrapper = document.createElement('div');
    tabsWrapper.style.display = 'flex';
    tabsWrapper.style.gap = '4px';
    tabsWrapper.style.alignItems = 'center';
    tabsWrapper.style.overflowX = 'auto';
    tabsWrapper.style.paddingBottom = '4px';
    tabsWrapper.style.marginTop = '4px';

    childShells.forEach((child, idx) => {
      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      const isSelected = idx === this.activeChildShellIndex;
      tabBtn.style.display = 'flex';
      tabBtn.style.alignItems = 'center';
      tabBtn.style.gap = '5px';
      tabBtn.style.padding = '5px 8px';
      tabBtn.style.fontSize = '11px';
      tabBtn.style.borderRadius = '4px';
      tabBtn.style.cursor = 'pointer';
      tabBtn.style.border = isSelected
        ? '1px solid #3498db'
        : '1px solid rgba(255, 255, 255, 0.12)';
      tabBtn.style.background = isSelected
        ? 'rgba(52, 152, 219, 0.3)'
        : 'rgba(255, 255, 255, 0.04)';
      tabBtn.style.color = isSelected ? '#ffffff' : '#8a9ba8';
      tabBtn.style.fontWeight = isSelected ? 'bold' : 'normal';

      const dot = document.createElement('span');
      dot.style.width = '7px';
      dot.style.height = '7px';
      dot.style.borderRadius = '50%';
      dot.style.background = child.color || '#ffd700';
      dot.style.flexShrink = '0';
      tabBtn.appendChild(dot);

      const childRatio = typeof child.ratio === 'number' ? child.ratio : 0.20;
      const tabText = document.createElement('span');
      tabText.textContent = `${t('editor.inspector.fields.childShell') || 'Type'} ${idx + 1}: ${Math.round(childRatio * 100)}%`;
      tabBtn.appendChild(tabText);

      tabBtn.addEventListener('click', () => {
        this.activeChildShellIndex = idx;
        this.render();
      });
      tabsWrapper.appendChild(tabBtn);
    });

    if (childShells.length < 5) {
      const addTabBtn = document.createElement('button');
      addTabBtn.type = 'button';
      addTabBtn.style.padding = '5px 8px';
      addTabBtn.style.fontSize = '11px';
      addTabBtn.style.borderRadius = '4px';
      addTabBtn.style.cursor = 'pointer';
      addTabBtn.style.border = '1px dashed rgba(255, 255, 255, 0.25)';
      addTabBtn.style.background = 'rgba(255, 255, 255, 0.04)';
      addTabBtn.style.color = '#3498db';
      addTabBtn.textContent = '+ ' + (t('editor.inspector.fields.addChildShell') || 'Add Type');

      addTabBtn.addEventListener('click', () => {
        this.triggerUpdate('beforeChange');
        const fallbackColors = ['#ffd700', '#00e5ff', '#ff3366', '#ffffff', '#a855f7'];
        const newChild = {
          ratio: 0.20,
          triggerTiming: 0.50,
          distributionMode: 'random',
          shapeType: 'sphere',
          dynamicsType: 'standard',
          color: fallbackColors[childShells.length % fallbackColors.length],
          scale: 0.35,
          effects: ['strobe']
        };

        const currentTargets = this.getBatchTargets();
        currentTargets.forEach((target) => {
          if (target && target.secondBurst && Array.isArray(target.secondBurst.childShells)) {
            if (target.secondBurst.childShells.length < 5) {
              target.secondBurst.childShells.push(JSON.parse(JSON.stringify(newChild)));
            }
          }
        });

        this.activeChildShellIndex = childShells.length - 1;
        this.triggerUpdate();
        this.render();
      });
      tabsWrapper.appendChild(addTabBtn);
    }

    container.appendChild(tabsWrapper);

    // 2. Active Child Shell Editor Card
    const currentIdx = this.activeChildShellIndex;
    const activeChild = childShells[currentIdx];

    if (activeChild) {
      const card = document.createElement('div');
      card.className = 'inspector-subcard';
      card.style.background = 'rgba(255, 255, 255, 0.03)';
      card.style.border = '1px solid rgba(255, 255, 255, 0.1)';
      card.style.borderRadius = '6px';
      card.style.padding = '10px';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '8px';

      // Card Header
      const cardHeader = document.createElement('div');
      cardHeader.style.display = 'flex';
      cardHeader.style.justifyContent = 'space-between';
      cardHeader.style.alignItems = 'center';

      const titleGroup = document.createElement('div');
      titleGroup.style.display = 'flex';
      titleGroup.style.alignItems = 'center';
      titleGroup.style.gap = '6px';

      const colorSwatch = document.createElement('div');
      colorSwatch.style.width = '10px';
      colorSwatch.style.height = '10px';
      colorSwatch.style.borderRadius = '50%';
      colorSwatch.style.background = activeChild.color || '#ffd700';

      const title = document.createElement('span');
      title.style.fontWeight = 'bold';
      title.style.fontSize = '12px';
      title.style.color = '#ffffff';
      title.textContent = `${t('editor.inspector.fields.childShell') || 'Child Shell'} ${currentIdx + 1} / ${childShells.length}`;

      titleGroup.appendChild(colorSwatch);
      titleGroup.appendChild(title);
      cardHeader.appendChild(titleGroup);

      if (childShells.length > 1) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.style.background = 'rgba(231, 76, 60, 0.15)';
        delBtn.style.border = '1px solid rgba(231, 76, 60, 0.3)';
        delBtn.style.color = '#ff6b6b';
        delBtn.style.borderRadius = '3px';
        delBtn.style.padding = '2px 6px';
        delBtn.style.fontSize = '10px';
        delBtn.style.cursor = 'pointer';
        delBtn.textContent = t('editor.inspector.fields.removeChildShell') || 'Delete';

        delBtn.addEventListener('click', () => {
          this.triggerUpdate('beforeChange');
          const currentTargets = this.getBatchTargets();
          currentTargets.forEach((target) => {
            if (target && target.secondBurst && Array.isArray(target.secondBurst.childShells)) {
              if (target.secondBurst.childShells.length > 1 && currentIdx < target.secondBurst.childShells.length) {
                target.secondBurst.childShells.splice(currentIdx, 1);
              }
            }
          });
          this.activeChildShellIndex = Math.max(0, currentIdx - 1);
          this.triggerUpdate();
          this.render();
        });
        cardHeader.appendChild(delBtn);
      }

      card.appendChild(cardHeader);

      // Section A: Activation Parameters (Ratio, Timing, Mode)
      // 1. Particle Ratio Slider for this child
      const ratioWrapper = document.createElement('div');
      ratioWrapper.style.display = 'flex';
      ratioWrapper.style.flexDirection = 'column';
      ratioWrapper.style.gap = '2px';

      const ratioHeader = document.createElement('div');
      ratioHeader.style.display = 'flex';
      ratioHeader.style.justifyContent = 'space-between';

      const ratioLbl = document.createElement('label');
      ratioLbl.className = 'inspector-label';
      ratioLbl.style.fontSize = '10px';
      ratioLbl.textContent = t('editor.inspector.fields.secondBurstRatio') || 'Particle Ratio';
      this.attachLabelTooltip(ratioLbl, 'secondBurstRatio');

      const currentRatio = typeof activeChild.ratio === 'number' ? activeChild.ratio : 0.20;
      const ratioValText = document.createElement('span');
      ratioValText.style.fontSize = '11px';
      ratioValText.style.color = '#3498db';
      ratioValText.textContent = `${Math.round(currentRatio * 100)}%`;

      ratioHeader.appendChild(ratioLbl);
      ratioHeader.appendChild(ratioValText);
      ratioWrapper.appendChild(ratioHeader);

      const ratioSlider = document.createElement('input');
      ratioSlider.type = 'range';
      ratioSlider.min = '0.05';
      ratioSlider.max = '0.80';
      ratioSlider.step = '0.05';
      ratioSlider.value = currentRatio;
      ratioSlider.style.width = '100%';

      let isSlidingRatio = false;
      ratioSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0.20;
        this.mutateBatchSecondBurstChild((child) => {
          child.ratio = val;
        }, { skipBeforeChange: isSlidingRatio });
        isSlidingRatio = true;
        ratioValText.textContent = `${Math.round(val * 100)}%`;
      });

      ratioSlider.addEventListener('change', () => {
        isSlidingRatio = false;
        this.render();
      });

      ratioWrapper.appendChild(ratioSlider);
      card.appendChild(ratioWrapper);

      // 2. Trigger Timing Slider for this child
      const timingWrapper = document.createElement('div');
      timingWrapper.style.display = 'flex';
      timingWrapper.style.flexDirection = 'column';
      timingWrapper.style.gap = '2px';

      const timingHeader = document.createElement('div');
      timingHeader.style.display = 'flex';
      timingHeader.style.justifyContent = 'space-between';

      const timingLbl = document.createElement('label');
      timingLbl.className = 'inspector-label';
      timingLbl.style.fontSize = '10px';
      timingLbl.textContent = t('editor.inspector.fields.secondBurstTiming') || 'Trigger Timing';
      this.attachLabelTooltip(timingLbl, 'secondBurstTiming');

      const currentTiming = typeof activeChild.triggerTiming === 'number' ? activeChild.triggerTiming : 0.50;
      const timingValText = document.createElement('span');
      timingValText.style.fontSize = '11px';
      timingValText.style.color = '#3498db';
      timingValText.textContent = `${Math.round(currentTiming * 100)}%`;

      timingHeader.appendChild(timingLbl);
      timingHeader.appendChild(timingValText);
      timingWrapper.appendChild(timingHeader);

      const timingSlider = document.createElement('input');
      timingSlider.type = 'range';
      timingSlider.min = '0.15';
      timingSlider.max = '0.85';
      timingSlider.step = '0.05';
      timingSlider.value = currentTiming;
      timingSlider.style.width = '100%';

      let isSlidingTiming = false;
      timingSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value) || 0.50;
        this.mutateBatchSecondBurstChild((child) => {
          child.triggerTiming = val;
        }, { skipBeforeChange: isSlidingTiming });
        isSlidingTiming = true;
        timingValText.textContent = `${Math.round(val * 100)}%`;
      });

      timingSlider.addEventListener('change', () => {
        isSlidingTiming = false;
        this.render();
      });

      timingWrapper.appendChild(timingSlider);
      card.appendChild(timingWrapper);

      // 3. Distribution Mode Segmented Buttons for this child
      const modeWrapper = document.createElement('div');
      modeWrapper.style.display = 'flex';
      modeWrapper.style.flexDirection = 'column';
      modeWrapper.style.gap = '4px';

      const modeLabel = document.createElement('label');
      modeLabel.className = 'inspector-label';
      modeLabel.style.fontSize = '10px';
      modeLabel.textContent = t('editor.inspector.fields.secondBurstMode') || 'Distribution Mode';
      this.attachLabelTooltip(modeLabel, 'secondBurstMode');

      const modeButtonGroup = document.createElement('div');
      modeButtonGroup.style.display = 'grid';
      modeButtonGroup.style.gridTemplateColumns = '1fr 1fr 1fr';
      modeButtonGroup.style.gap = '4px';

      const currentDistMode = activeChild.distributionMode || 'random';
      const distModes = [
        {
          key: 'random',
          label: t('editor.inspector.options.distributionMode.random') || 'Random'
        },
        {
          key: 'sequential',
          label: t('editor.inspector.options.distributionMode.sequential') || 'Sequential'
        },
        {
          key: 'simultaneous',
          label: t('editor.inspector.options.distributionMode.simultaneous') || 'Simultaneous'
        }
      ];

      distModes.forEach((m) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        const isActive = currentDistMode === m.key;
        btn.style.padding = '5px 3px';
        btn.style.fontSize = '10px';
        btn.style.borderRadius = '4px';
        btn.style.cursor = 'pointer';
        btn.style.border = isActive
          ? '1px solid #3498db'
          : '1px solid rgba(255, 255, 255, 0.12)';
        btn.style.background = isActive
          ? 'rgba(52, 152, 219, 0.25)'
          : 'rgba(255, 255, 255, 0.04)';
        btn.style.color = isActive ? '#ffffff' : '#8a9ba8';
        btn.style.fontWeight = isActive ? 'bold' : 'normal';
        btn.textContent = m.label;

        btn.addEventListener('click', () => {
          if (activeChild.distributionMode !== m.key) {
            this.mutateBatchSecondBurstChild((child) => {
              child.distributionMode = m.key;
            });
            this.render();
          }
        });
        modeButtonGroup.appendChild(btn);
      });

      modeWrapper.appendChild(modeLabel);
      modeWrapper.appendChild(modeButtonGroup);
      card.appendChild(modeWrapper);

      // Section B: Composition Details (Template, Shape, Dynamics, Modifiers, Color, Scale, Sound, Effects)
      // 1. Preset Template Selector
      const templateWrapper = document.createElement('div');
      templateWrapper.style.display = 'flex';
      templateWrapper.style.flexDirection = 'column';
      templateWrapper.style.gap = '2px';

      const templateLbl = document.createElement('label');
      templateLbl.className = 'inspector-label';
      templateLbl.style.fontSize = '10px';
      templateLbl.textContent = t('editor.inspector.fields.templates') || 'Preset Template';

      const templateCustom = new CustomSelect({
        options: AVAILABLE_CHILD_PRESETS.map((presetKey) => ({
          value: presetKey,
          label: presetKey === 'custom'
            ? (t('editor.inspector.options.templates.custom') || 'Custom')
            : (t(`editor.inspector.options.preset.${presetKey}`) || formatOptionLabelFallback(presetKey))
        })),
        value: activeChild.preset || 'custom',
        category: PREVIEW_CATEGORIES.PRESET,
        fieldName: 'preset',
        onChange: (val) => {
          this.mutateBatchSecondBurstChild((child) => {
            child.preset = val;
            if (val !== 'custom') {
              const tmpl = getTemplateForPreset(val);
              if (tmpl) {
                child.shapeType = tmpl.shape;
                child.dynamicsType = tmpl.dynamics;
                child.pistil = tmpl.modifiers.pistil;
                child.instantBurst = tmpl.modifiers.instantBurst;
                child.effects = [...tmpl.effects];
              }
            }
          });
          this.render();
        }
      });

      templateWrapper.appendChild(templateLbl);
      templateWrapper.appendChild(templateCustom.element);
      card.appendChild(templateWrapper);

      const calculateChildDuration = () => {
        const childBaseLife = FIREWORK_CONFIG?.SECOND_BURST?.defaultLife ?? 0.9;
        const childMul = (activeChild.starLifeMultiplier !== undefined && !isNaN(Number(activeChild.starLifeMultiplier)))
          ? Math.max(0.01, Number(activeChild.starLifeMultiplier))
          : ((event.starLifeMultiplier !== undefined && !isNaN(Number(event.starLifeMultiplier)))
              ? Math.max(0.01, Number(event.starLifeMultiplier))
              : 1.0);
        return Math.max(
          0.5,
          Math.round(childBaseLife * childMul * 10) / 10
        );
      };

      const childCompEditor = new InspectorCompositionEditor({
        getTarget: () => activeChild,
        mutate: (mutatorFn, opts = {}) => {
          this.mutateBatchSecondBurstChild(
            mutatorFn,
            opts
          );
        },
        onRender: () => this.render(),
        getEnglishOptionLabel,
        fieldMeta: {
          scaleKey: 'scale',
          scaleLabelKey: 'childShellScale',
          scaleFallbackLabel: 'Scale',
          scaleMin: 0.15,
          scaleMax: 0.80,
          scaleStep: 0.05,
          scaleDefault: 0.35,
          scaleWithNumberInput: false,
          soundKey: 'burstSound',
          showTextWord: true,
          showInstantBurst: true,
          showParticleCount: true,
          showStarLife: true,
          showBurstSound: true
        }
      });

      childCompEditor.renderFullComposition(
        card,
        {
          renderActiveEffects: (targetCard) => {
            this.renderSubTargetEffects(
              targetCard,
              activeChild,
              calculateChildDuration,
              {
                onMutate: (mutatorFn) => {
                  this.mutateBatchSecondBurstChild(mutatorFn);
                }
              }
            );
          }
        }
      );

      container.appendChild(card);
    }

    parent.appendChild(container);
  }
}

