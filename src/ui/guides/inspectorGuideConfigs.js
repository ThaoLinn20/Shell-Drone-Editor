export const INSPECTOR_GUIDE_CONFIGS = [
  {
    id: 'inspector_core_settings',
    groupKey: 'coreSettings',
    i18nKey: 'coreSettings',
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        i18nKey: 'overview'
      },
      {
        id: 'type_sequence',
        kind: 'field',
        fieldName: 'type',
        expectedValue: 'sequence',
        i18nKey: 'typeSequence'
      },
      {
        id: 'preview_sequence',
        kind: 'preview',
        i18nKey: 'previewSequence'
      },
      {
        id: 'type_cometsequence',
        kind: 'field',
        fieldName: 'type',
        expectedValue: 'cometsequence',
        i18nKey: 'typeCometSequence'
      },
      {
        id: 'preview_cometsequence',
        kind: 'preview',
        i18nKey: 'previewCometSequence'
      },
      {
        id: 'pattern',
        kind: 'field',
        fieldName: 'pattern',
        i18nKey: 'pattern'
      },
      {
        id: 'preset',
        kind: 'field',
        fieldName: 'preset',
        i18nKey: 'preset'
      },
      {
        id: 'count',
        kind: 'field',
        fieldName: 'count',
        i18nKey: 'count'
      },
      {
        id: 'duration',
        kind: 'field',
        fieldName: 'duration',
        i18nKey: 'duration'
      },
      {
        id: 'preview',
        kind: 'preview',
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_composition',
    groupKey: 'compositionSettings',
    i18nKey: 'compositionSettings',
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        i18nKey: 'overview'
      },
      {
        id: 'shapeType',
        kind: 'field',
        fieldName: 'shapeType',
        i18nKey: 'shapeType'
      },
      {
        id: 'dynamicsType',
        kind: 'field',
        fieldName: 'dynamicsType',
        i18nKey: 'dynamicsType'
      },
      {
        id: 'effects',
        kind: 'field',
        fieldName: 'effects',
        i18nKey: 'effects'
      },
      {
        id: 'preview',
        kind: 'preview',
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_visual_effects',
    groupKey: 'visualEffects',
    i18nKey: 'visualEffects',
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        i18nKey: 'overview'
      },
      {
        id: 'color',
        kind: 'field',
        fieldName: 'color',
        i18nKey: 'color'
      },
      {
        id: 'shellSize',
        kind: 'field',
        fieldName: 'shellSize',
        i18nKey: 'shellSize'
      },
      {
        id: 'starLifeMultiplier',
        kind: 'field',
        fieldName: 'starLifeMultiplier',
        i18nKey: 'starLifeMultiplier'
      },
      {
        id: 'preview',
        kind: 'preview',
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_sound_settings',
    groupKey: 'soundSettings',
    i18nKey: 'soundSettings',
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        i18nKey: 'overview'
      },
      {
        id: 'soundVolume',
        kind: 'field',
        fieldName: 'soundVolume',
        i18nKey: 'soundVolume'
      },
      {
        id: 'burstSound',
        kind: 'field',
        fieldName: 'burstSound',
        i18nKey: 'burstSound'
      },
      {
        id: 'preview',
        kind: 'preview',
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_geometry_offsets',
    groupKey: 'geometryOffsets',
    i18nKey: 'geometryOffsets',
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        i18nKey: 'overview'
      },
      {
        id: 'ratioX',
        kind: 'field',
        fieldName: 'ratioX',
        i18nKey: 'ratioX'
      },
      {
        id: 'x1',
        kind: 'field',
        fieldName: 'x1',
        i18nKey: 'x1'
      },
      {
        id: 'preview',
        kind: 'preview',
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_second_burst',
    groupKey: 'secondBurst',
    i18nKey: 'secondBurst',
    tags: ['advanced'],
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        groupKey: 'compositionSettings',
        i18nKey: 'overview'
      },
      {
        id: 'enable',
        kind: 'field',
        groupKey: 'compositionSettings',
        fieldName: 'secondBurstEnabled',
        expectedValue: true,
        i18nKey: 'enable'
      },
      {
        id: 'childTabs',
        kind: 'custom',
        groupKey: 'secondBurst',
        selector: '[data-guide-target="second-burst-tabs"]',
        ensureSecondBurst: true,
        i18nKey: 'childTabs'
      },
      {
        id: 'childParams',
        kind: 'custom',
        groupKey: 'secondBurst',
        selector: '[data-group-key="secondBurst"]',
        ensureSecondBurst: true,
        i18nKey: 'childParams'
      },
      {
        id: 'preview',
        kind: 'preview',
        ensureSecondBurst: true,
        i18nKey: 'preview'
      }
    ]
  },
  {
    id: 'inspector_multi_nested',
    groupKey: 'nestedStages',
    i18nKey: 'multiNested',
    tags: ['advanced'],
    steps: [
      {
        id: 'overview',
        kind: 'overview',
        groupKey: 'coreSettings',
        i18nKey: 'overview'
      },
      {
        id: 'selectPreset',
        kind: 'field',
        groupKey: 'coreSettings',
        fieldName: 'preset',
        expectedValue: 'multi_nested',
        i18nKey: 'selectPreset'
      },
      {
        id: 'template',
        kind: 'custom',
        groupKey: 'nestedStages',
        selector: '[data-guide-target="nested-template-select"]',
        ensureMultiNested: true,
        i18nKey: 'template'
      },
      {
        id: 'blendStages',
        kind: 'custom',
        groupKey: 'nestedStages',
        selector: '.nested-stage-blend-gradient-btn',
        ensureMultiNested: true,
        i18nKey: 'blendStages'
      },
      {
        id: 'preview',
        kind: 'preview',
        ensureMultiNested: true,
        i18nKey: 'preview'
      }
    ]
  }
];

