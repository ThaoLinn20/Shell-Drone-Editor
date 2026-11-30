import { t } from '../../config/lang/i18n.js';
import { globalEventBus } from '../../core/EventBus.js';
import {
  INSPECTOR_TABS,
  hasTabActiveConfig
} from './InspectorGroupMeta.js';

export function buildInspectorHeader({
  isBatch,
  selectedCount,
  onHelpClick,
  onClose
}) {
  const headerWrapper = document.createElement('div');
  headerWrapper.className = 'inspector-header';

  const titleEl = document.createElement('h3');
  titleEl.className = 'inspector-title';
  titleEl.textContent = isBatch
    ? `${t('editor.inspector.batchTitle') || 'Batch Property Inspector'} ${selectedCount}`
    : (t('editor.inspector.title') || 'Property Inspector');
  titleEl.style.color = isBatch ? '#ffb703' : '#00e5ff';

  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'inspector-help-btn inspector-icon-action-btn';
  const helpLabel =
    t('editor.inspectorTour.helpBtnTooltip') || 'View Property Inspector guide';
  helpBtn.title = helpLabel;
  if (typeof helpBtn.setAttribute === 'function') {
    helpBtn.setAttribute(
      'aria-label',
      t('editor.inspectorTour.helpBtn') || helpLabel
    );
  }
  helpBtn.innerHTML = [
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
    ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
    ' stroke-linejoin="round">',
    '<circle cx="12" cy="12" r="10"></circle>',
    '<path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>',
    '<line x1="12" y1="17" x2="12.01" y2="17"></line>',
    '</svg>'
  ].join('');
  helpBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof onHelpClick === 'function') {
      onHelpClick();
    } else {
      globalEventBus.emit('timeline:request-inspector-tour');
    }
  });

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'inspector-close-btn inspector-icon-action-btn';
  const closeLabel = t('common.close') || 'Close';
  closeBtn.title = closeLabel;
  if (typeof closeBtn.setAttribute === 'function') {
    closeBtn.setAttribute(
      'aria-label',
      closeLabel
    );
  }
  closeBtn.innerHTML = [
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
    ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
    ' stroke-linejoin="round">',
    '<line x1="18" y1="6" x2="6" y2="18"></line>',
    '<line x1="6" y1="6" x2="18" y2="18"></line>',
    '</svg>'
  ].join('');
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (typeof onClose === 'function') {
      onClose();
    }
  });

  const headerActions = document.createElement('div');
  headerActions.className = 'inspector-header-actions';
  headerActions.appendChild(helpBtn);
  headerActions.appendChild(closeBtn);

  headerWrapper.appendChild(titleEl);
  headerWrapper.appendChild(headerActions);
  return headerWrapper;
}

export function buildInspectorBatchBanner(selectedCount) {
  const batchBanner = document.createElement('div');
  batchBanner.className = 'inspector-batch-banner';
  batchBanner.style.background = 'rgba(255, 183, 3, 0.12)';
  batchBanner.style.border = '1px solid rgba(255, 183, 3, 0.35)';
  batchBanner.style.borderRadius = '6px';
  batchBanner.style.padding = '8px 10px';
  batchBanner.style.marginBottom = '10px';
  batchBanner.style.fontSize = '11px';
  batchBanner.style.color = '#ffb703';
  batchBanner.style.lineHeight = '1.4';

  const bannerTitle = document.createElement('div');
  bannerTitle.style.fontWeight = 'bold';
  const subTemplate =
    t('editor.inspector.batchSubtitle') || 'Editing {count} selected blocks';
  bannerTitle.textContent = subTemplate.replace(
    '{count}',
    selectedCount
  );

  const bannerDesc = document.createElement('div');
  bannerDesc.style.color = '#cbd5e1';
  bannerDesc.style.fontSize = '10px';
  bannerDesc.style.marginTop = '2px';
  bannerDesc.textContent =
    t('editor.inspector.batchNote') || 'Changes apply to all selected blocks';

  batchBanner.appendChild(bannerTitle);
  batchBanner.appendChild(bannerDesc);
  return batchBanner;
}

export function buildInspectorTabsBar({
  activeTab,
  selectedEvent,
  onSelectTab
}) {
  const tabsBar = document.createElement('div');
  tabsBar.className = 'inspector-tabs-bar';
  if (typeof tabsBar.setAttribute === 'function') {
    tabsBar.setAttribute(
      'role',
      'tablist'
    );
  }

  const tabButtons = [];
  for (const tabDef of INSPECTOR_TABS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inspector-tab-btn';
    btn.dataset.tabId = tabDef.id;
    const isActive = activeTab === tabDef.id;
    if (isActive && btn.classList) {
      btn.classList.add('is-active');
    }
    if (typeof btn.setAttribute === 'function') {
      btn.setAttribute(
        'role',
        'tab'
      );
      btn.setAttribute(
        'aria-selected',
        String(isActive)
      );
    }

    const labelSpan = document.createElement('span');
    labelSpan.textContent = t(tabDef.labelKey) || tabDef.defaultLabel;
    btn.appendChild(labelSpan);

    if (
      tabDef.id !== 'all' &&
      hasTabActiveConfig(
        tabDef.id,
        selectedEvent
      )
    ) {
      const dot = document.createElement('span');
      dot.className = 'inspector-tab-active-dot';
      btn.appendChild(dot);
    }

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof onSelectTab === 'function') {
        onSelectTab(tabDef.id);
      }
    });

    tabsBar.appendChild(btn);
    tabButtons.push(btn);
  }

  return {
    tabsBar,
    tabButtons
  };
}
