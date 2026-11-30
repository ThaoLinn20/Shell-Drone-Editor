/**
 * Pure metadata and active-state helpers for PropertyInspector tabs and groups.
 */

export const INSPECTOR_TABS = [
  {
    id: 'all',
    labelKey: 'editor.inspector.tabAll',
    defaultLabel: 'All',
    groups: null
  },
  {
    id: 'core',
    labelKey: 'editor.inspector.tabCore',
    defaultLabel: 'Core',
    groups: [
      'coreSettings',
      'geometryOffsets',
      'soundSettings'
    ]
  },
  {
    id: 'look',
    labelKey: 'editor.inspector.tabLook',
    defaultLabel: 'Look',
    groups: [
      'compositionSettings',
      'visualEffects'
    ]
  },
  {
    id: 'motion',
    labelKey: 'editor.inspector.tabMotion',
    defaultLabel: 'Motion',
    groups: [
      'waveCurveSettings',
      'secondBurst',
      'nestedStages'
    ]
  }
];

export function getTabForGroupKey(groupKey) {
  for (const tab of INSPECTOR_TABS) {
    if (
      Array.isArray(tab.groups) &&
      tab.groups.includes(groupKey)
    ) {
      return tab.id;
    }
  }
  return 'all';
}

export function isGroupVisibleInTab(
  groupKey,
  activeTab
) {
  if (!activeTab || activeTab === 'all') {
    return true;
  }
  const tab = INSPECTOR_TABS.find(
    (item) => item.id === activeTab
  );
  if (!tab || !Array.isArray(tab.groups)) {
    return true;
  }
  return tab.groups.includes(groupKey);
}

export function hasGroupActiveConfig(
  groupKey,
  event
) {
  if (!event) {
    return false;
  }

  if (groupKey === 'secondBurst') {
    return Boolean(
      event.secondBurst === true ||
      event.secondBurst?.enabled === true
    );
  }

  if (groupKey === 'nestedStages') {
    return Boolean(
      Array.isArray(event.nestedStages) &&
      event.nestedStages.length > 0
    );
  }

  if (groupKey === 'waveCurveSettings') {
    return Boolean(
      (Array.isArray(event.wavePoints) && event.wavePoints.length > 0) ||
      event.pattern === 'sweep-wave' ||
      event.pattern === 'sweep-custom-curve'
    );
  }

  if (groupKey === 'visualEffects') {
    const hasEffects = Array.isArray(event.effects) && event.effects.length > 0;
    const hasCustomTrail = Boolean(
      event.cometTrail &&
      event.cometTrail !== 'normal'
    );
    return Boolean(
      hasEffects ||
      hasCustomTrail ||
      event.pistil ||
      event.instantBurst
    );
  }

  if (groupKey === 'geometryOffsets') {
    return Boolean(
      (Number(event.offsetX) || 0) !== 0 ||
      (Number(event.offsetY) || 0) !== 0 ||
      (Number(event.offsetZ) || 0) !== 0 ||
      (Number(event.tiltX) || 0) !== 0 ||
      (Number(event.tiltZ) || 0) !== 0
    );
  }

  if (groupKey === 'soundSettings') {
    return Boolean(
      event.soundEnabled === false ||
      (event.soundVolume !== undefined && Number(event.soundVolume) !== 1)
    );
  }

  return false;
}

export function hasTabActiveConfig(
  tabId,
  event
) {
  const tab = INSPECTOR_TABS.find(
    (item) => item.id === tabId
  );
  if (!tab || !Array.isArray(tab.groups)) {
    return false;
  }
  return tab.groups.some(
    (groupKey) => hasGroupActiveConfig(
      groupKey,
      event
    )
  );
}
