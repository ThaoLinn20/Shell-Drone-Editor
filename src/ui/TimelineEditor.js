import * as THREE from 'three';
import { PropertyInspector } from './PropertyInspector.js';
import { editorConfig } from '../config/editor.js';
import demoShow from '../config/sequences/demoShow.json';
import {
  getLanguage,
  setLanguage,
  SUPPORTED_LANGUAGES,
  t
} from '../config/lang/i18n.js';
import { CustomSelect } from './CustomSelect.js';
import { globalEventBus } from '../core/EventBus.js';
import { fileStorage } from '../core/FileStorageAdapter.js';
import {
  customChoicePrompt,
  customConfirm
} from './utils/Modal.js';
import { showToast } from '../utils/Toast.js';
import { applyPresetComposition } from '../utils/presetComposition.js';
import { WaveformGenerator } from '../utils/WaveformGenerator.js';
import { TimelineTourGuide } from './guides/TimelineTourGuide.js';
import { TimelineContextMenu } from './TimelineContextMenu.js';
import { ShowLibraryModal } from './ShowLibraryModal.js';
import { OnboardingFlow } from './guides/OnboardingFlow.js';
import { GuideHubModal } from './guides/GuideHubModal.js';
import { ReuseBlocksGuideFlow } from './guides/ReuseBlocksGuideFlow.js';
import { CreateScriptGuideFlow } from './guides/CreateScriptGuideFlow.js';
import { WelcomeGuideFlow } from './guides/WelcomeGuideFlow.js';
import { AudioBeatsGuideFlow } from './guides/AudioBeatsGuideFlow.js';
import { TimelineControlsGuideFlow } from './guides/TimelineControlsGuideFlow.js';
import { WaveCurveGuideFlow } from './guides/WaveCurveGuideFlow.js';
import { INSPECTOR_GUIDE_CONFIGS } from './guides/inspectorGuideConfigs.js';
import {
  generateGroupId,
  pickGroupColor,
  getGroupMembers,
  cleanupOrphanGroups,
  expandLegacyGroupBlocks,
  remapGroupIdsForCopy,
  assignGroupAwareRows,
  resolveGroupColor
} from '../utils/timelineGrouping.js';
import {
  resolveAudioTrim,
  trimAudioLeft,
  trimAudioRight,
  getVisibleAudioBeats,
  splitAudioAtTime
} from '../utils/audioTrim.js';
import { InspectorSectionGuideFlow } from './guides/InspectorSectionGuideFlow.js';
import { KnownIssuesModal } from './KnownIssuesModal.js';
import { PresetHubModal } from './modals/PresetHubModal.js';
import { DOCS_CONFIG } from '../config/docs.js';
import { addRecentScript } from '../utils/recentScripts.js';
import {
  distributeSpacing,
  distributeStarts,
  stretchEvents
} from '../utils/timelineTransform.js';
import {
  getFireworkLifespan,
  isFireworkLifecycleEvent
} from '../utils/fireworkLifespan.js';


export class TimelineEditor {
  constructor(showDirector, hotkeyManager = null) {
    this.showDirector = showDirector;
    this.hotkeyManager = hotkeyManager;
    this.sequences = JSON.parse(JSON.stringify(demoShow)); // Deep clone to edit safely
    this.pixelsPerSecond = 50;
    this.rowHeight = 15;
    this.minBlockWidth = 20;
    this.visible = true;
    this.dragOffsetX = 0;
    this.isResizing = false;
    this.resizedEvent = null;
    this.isStretchingSelection = false;
    this.stretchAnchorTime = 0;
    this.stretchInitialSpan = 0;
    this.resizeOffsetX = 0;
    this.initialDuration = 0;
    this.filename = 'demoShow.json';
    this.anchorTime = 0;
    this.lastBPressTime = 0;
    this.autoScrollEnabled = true;
    this.currentFilePath = null;
    this.undoStack = [];
    this.redoStack = [];
    this.selectedEvents = [];
    this.clipboardEvents = [];
    this.blockDomMap = new Map();
    this.isPotentialMarquee = false;
    this.isMarqueeSelecting = false;
    this.marqueeStartX = 0;
    this.marqueeStartY = 0;
    this.marqueeStartClientX = 0;
    this.marqueeStartClientY = 0;
    this.marqueeIsAdditive = false;
    this.marqueeInitialSelected = [];
    this.ctrlClickedSeq = null;
    this.marqueeBox = null;
    this.autoSaveEnabled = localStorage.getItem('settings_auto_save_enabled') !== 'false';
    this.autoSaveTimer = null;
    this.activeAudioBlobUrls = [];
    this.isFramePaused = false;
    this._replayDebounceTimer = null;
    this._anchorPreviewTimer = null;

    this.contextMenu = new TimelineContextMenu(this);
    this.showLibraryModal = new ShowLibraryModal(this);
    this.onboardingFlow = new OnboardingFlow(this);
    this.reuseBlocksGuide = new ReuseBlocksGuideFlow(this);
    this.createScriptGuide = new CreateScriptGuideFlow(this);
    this.welcomeGuide = new WelcomeGuideFlow(this);
    this.audioBeatsGuide = new AudioBeatsGuideFlow(this);
    this.timelineControlsGuide = new TimelineControlsGuideFlow(this);
    this.waveCurveGuide = new WaveCurveGuideFlow(this);
    this.inspectorGuides = {};
    INSPECTOR_GUIDE_CONFIGS.forEach((cfg) => {
      this.inspectorGuides[cfg.id] = new InspectorSectionGuideFlow(
        this,
        cfg
      );
    });
    this.guideHubModal = new GuideHubModal(this);
    this.presetHubModal = null;
    this.presetCaptureService = null;
    this.fullShowRecordingService = null;
    globalEventBus.on('preset-hub:open', () => {
      this.openPresetHub();
    });
    globalEventBus.on('preset-hub:auto-capture', (event) => {
      this.autoCapturePresetFromEvent(event);
    });
    this.initDOM();
    this.tourGuide = new TimelineTourGuide(this);
    this.renderTracks();

    if (this.visible) {
      if (
        this.hotkeyManager &&
        typeof this.hotkeyManager.setActiveContext === 'function'
      ) {
        this.hotkeyManager.setActiveContext('timeline');
      }
      globalEventBus.emit('timeline:toggle', true);
      if (this.welcomeGuide) {
        this.welcomeGuide.startIfFirstTime();
      }
    }

    // Update playhead on animation frame
    this.updateLoop = this.updatePlayhead.bind(this);
    requestAnimationFrame(this.updateLoop);

    window.addEventListener(
      'timeline:tap-beat',
      () => {
        this.tapBeat();
      }
    );
  }

  initDOM() {
    this.container = document.createElement('div');
    this.container.className = 'timeline-editor-container';
    if (!this.visible && this.container.classList) {
      this.container.classList.add('is-collapsed');
    }
    this.container.style.position = 'fixed';
    this.container.style.bottom = '0';
    this.container.style.left = '0';
    this.container.style.width = '100%';
    this.container.style.height = '35%';
    this.container.style.background = 'rgba(10, 15, 20, 0.85)';
    this.container.style.backdropFilter = 'blur(10px)';
    this.container.style.borderTop = '1px solid #444';
    this.container.style.display = 'flex';
    this.container.style.flexDirection = 'row';
    this.container.style.zIndex = '1000';
    this.container.style.color = 'white';
    this.container.style.fontFamily = 'sans-serif';

    this.timelineToggleTab = document.createElement('button');
    this.timelineToggleTab.type = 'button';
    this.timelineToggleTab.className = 'timeline-toggle-tab';
    this.timelineToggleTab.title = this.visible
      ? t('editor.timelinePanel.hideTimeline') || 'Hide Timeline'
      : t('editor.timelinePanel.showTimeline') || 'Show Timeline';
    if (typeof this.timelineToggleTab.setAttribute === 'function') {
      this.timelineToggleTab.setAttribute(
        'aria-label',
        this.timelineToggleTab.title
      );
    }
    this.timelineToggleTab.innerHTML = [
      '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2.2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<polyline points="6 9 12 15 18 9"></polyline>',
      '</svg>'
    ].join('');
    this.timelineToggleTab.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });
    this.container.appendChild(this.timelineToggleTab);

    // Block orbit controls when hovering
    this.container.addEventListener('mouseenter', () => globalEventBus.emit('timeline:hover', true));
    this.container.addEventListener('mouseleave', () => globalEventBus.emit('timeline:hover', false));

    // Resizer handle for adjusting height
    this.resizer = document.createElement('div');
    this.resizer.style.position = 'absolute';
    this.resizer.style.top = '-4px';
    this.resizer.style.left = '0';
    this.resizer.style.width = '100%';
    this.resizer.style.height = '8px';
    this.resizer.style.cursor = 'ns-resize';
    this.resizer.style.zIndex = '1002';

    let isResizing = false;
    this.resizer.addEventListener('mousedown', (e) => {
      isResizing = true;
      document.body.style.cursor = 'ns-resize';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isResizing) return;
      const newHeight = window.innerHeight - e.clientY;
      const boundedHeight = Math.max(100, Math.min(newHeight, window.innerHeight * 0.9));
      this.container.style.height = boundedHeight + 'px';
      this.updateInspectorPosition();
    });

    window.addEventListener('mouseup', () => {
      if (isResizing) {
        isResizing = false;
        document.body.style.cursor = '';
      }
    });

    this.container.appendChild(this.resizer);

    // Left side: Toolbar & Tracks (Full width)
    const leftPanel = document.createElement('div');
    leftPanel.style.width = '100%';
    leftPanel.style.flex = '1 1 auto';
    leftPanel.style.display = 'flex';
    leftPanel.style.flexDirection = 'column';
    leftPanel.style.overflow = 'hidden';

    // Toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'timeline-toolbar';

    const playBtn = document.createElement('button');
    playBtn.className = 'timeline-icon-btn timeline-icon-btn-play';
    playBtn.type = 'button';
    playBtn.title = t('editor.timelinePanel.playBtnTooltip') ||
      'Play or pause script Space';
    if (typeof playBtn.setAttribute === 'function') {
      playBtn.setAttribute('aria-label', playBtn.title);
    }
    playBtn.addEventListener('click', () => this.togglePlay());
    this.playBtn = playBtn;
    this._updatePlayButtonIcon();

    const rewindBtn = document.createElement('button');
    rewindBtn.className = 'timeline-icon-btn';
    rewindBtn.type = 'button';
    rewindBtn.title = t('editor.timelinePanel.rewindBtnTooltip') ||
      'Jump to start of timeline';
    if (typeof rewindBtn.setAttribute === 'function') {
      rewindBtn.setAttribute('aria-label', rewindBtn.title);
    }
    rewindBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="5" width="2.5" height="14"/><polygon points="19,5 9,12 19,19"/></svg>';
    rewindBtn.addEventListener('click', () => {
      this.setAnchorTime(0, true, 'rewind');
    });
    this.rewindBtn = rewindBtn;

    const stopBtn = document.createElement('button');
    stopBtn.className = 'timeline-icon-btn timeline-icon-btn-stop';
    stopBtn.type = 'button';
    stopBtn.title = t('editor.timelinePanel.stopBtnTooltip') ||
      'Stop and return to anchor';
    if (typeof stopBtn.setAttribute === 'function') {
      stopBtn.setAttribute('aria-label', stopBtn.title);
    }
    stopBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>';
    stopBtn.addEventListener('click', () => this.stopPlayback());
    this.stopBtn = stopBtn;

    this.followBtn = document.createElement('button');
    this.followBtn.className = 'timeline-follow-icon-btn';
    this.followBtn.type = 'button';
    this.followBtn.style.width = '24px';
    this.followBtn.style.height = '24px';
    this.followBtn.style.padding = '0';
    this.followBtn.style.display = 'inline-flex';
    this.followBtn.style.alignItems = 'center';
    this.followBtn.style.justifyContent = 'center';
    this.followBtn.style.borderRadius = '4px';
    this.followBtn.style.border = 'none';
    this.followBtn.style.cursor = 'pointer';
    this.followBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="4" x2="5" y2="20"/><line x1="9" y1="12" x2="19" y2="12"/><polyline points="15 8 19 12 15 16"/></svg>';
    this.followBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.autoScrollEnabled = !this.autoScrollEnabled;
      this._updateFollowButtonUI();
    });
    this._updateFollowButtonUI();

    const newBtn = document.createElement('button');
    newBtn.className = 'timeline-top-action-btn';
    newBtn.type = 'button';
    newBtn.textContent = t('editor.timelinePanel.newBtn') || 'New';
    newBtn.title = t('editor.timelinePanel.newBtnTooltip') || 'New blank script Ctrl+Alt+N';
    newBtn.addEventListener(
      'click',
      () => {
        this.createNewScript();
      }
    );
    this.newBtn = newBtn;

    const addBtn = document.createElement('button');
    addBtn.className = 'timeline-btn timeline-btn-primary';
    addBtn.textContent = t('editor.timelinePanel.addSequence');
    addBtn.title = t('editor.timelinePanel.addSequenceTooltip') ||
      'Add sequence event at Anchor Head time';
    addBtn.addEventListener('click', () => this.addSequence(this.anchorTime));
    this.addBtn = addBtn;

    const exportBtn = document.createElement('button');
    exportBtn.className = 'timeline-top-action-btn';
    exportBtn.type = 'button';
    exportBtn.textContent = t('editor.timelinePanel.exportShortBtn') || 'Export';
    exportBtn.title = t('editor.timelinePanel.exportBtnTooltip') ||
      'Export all sequences to JSON file';
    exportBtn.addEventListener(
      'click',
      () => {
        this.exportSequence(false);
      }
    );
    this.exportBtn = exportBtn;

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', (e) => this.importSequence(e));

    this.mediaFileInput = document.createElement('input');
    this.mediaFileInput.type = 'file';
    this.mediaFileInput.accept = '.json, .mp3, .wav';
    this.mediaFileInput.style.display = 'none';
    this.mediaFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.name.endsWith('.json')) {
        this.processJsonFile(this.anchorTime, file);
      } else if (file.type.startsWith('audio/') || file.name.endsWith('.mp3') || file.name.endsWith('.wav')) {
        this.addAudioSequence(this.anchorTime, file);
      } else {
        showToast(t('editor.timelinePanel.audioOnlyAlert'), 'error');
      }
      this.mediaFileInput.value = '';
    });

    // Dropdown container for Add Drone/Audio
    const addFileDropdownContainer = document.createElement('div');
    addFileDropdownContainer.style.position = 'relative';
    addFileDropdownContainer.style.display = 'inline-block';

    const addFileBtn = document.createElement('button');
    addFileBtn.className = 'timeline-btn';
    addFileBtn.textContent = t('editor.timelinePanel.addDroneAudio') + ' ▾';
    addFileBtn.title = t('editor.timelinePanel.addDroneAudioTooltip') ||
      'Add Drone JSON or Audio MP3 WAV file to script';

    const dropdownMenu = document.createElement('div');
    dropdownMenu.className = 'timeline-project-menu';
    dropdownMenu.style.position = 'fixed';
    dropdownMenu.style.display = 'none';
    dropdownMenu.style.flexDirection = 'column';
    dropdownMenu.style.zIndex = '10005';
    dropdownMenu.style.minWidth = '195px';

    const addDroneOpt = document.createElement('button');
    addDroneOpt.type = 'button';
    addDroneOpt.className = 'timeline-project-menu-item';
    addDroneOpt.textContent = t('editor.timelinePanel.addDroneOpt');
    addDroneOpt.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownMenu.style.display = 'none';
      this.triggerJsonImport();
    });

    const addMenuSep = document.createElement('div');
    addMenuSep.className = 'timeline-project-menu-sep';

    const addAudioOpt = document.createElement('button');
    addAudioOpt.type = 'button';
    addAudioOpt.className = 'timeline-project-menu-item';
    addAudioOpt.textContent = t('editor.timelinePanel.addAudioOpt');
    addAudioOpt.addEventListener('click', (e) => {
      e.stopPropagation();
      dropdownMenu.style.display = 'none';
      globalEventBus.emit('timeline:audio-picker-opened');
      this.mediaFileInput.accept = '.mp3, .wav, audio/*';
      this.mediaFileInput.click();
    });

    dropdownMenu.appendChild(addDroneOpt);
    dropdownMenu.appendChild(addMenuSep);
    dropdownMenu.appendChild(addAudioOpt);

    addFileBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isVisible = dropdownMenu.style.display === 'flex';
      const nextOpen = !isVisible;
      if (nextOpen) {
        this.closeProjectMenu();
        if (this._recordPopover) {
          this._recordPopover.remove();
          this._recordPopover = null;
        }
        if (typeof addFileBtn.getBoundingClientRect === 'function') {
          const rect = addFileBtn.getBoundingClientRect();
          dropdownMenu.style.left = `${Math.max(8, rect.left)}px`;
          dropdownMenu.style.top = `${Math.max(8, rect.bottom + 4)}px`;
        }
      }
      dropdownMenu.style.display = nextOpen ? 'flex' : 'none';
      globalEventBus.emit(
        'timeline:add-file-menu-toggled',
        {
          isOpen: nextOpen
        }
      );
    });

    document.addEventListener('click', () => {
      const wasOpen = dropdownMenu.style.display === 'flex';
      dropdownMenu.style.display = 'none';
      if (wasOpen) {
        globalEventBus.emit(
          'timeline:add-file-menu-toggled',
          {
            isOpen: false
          }
        );
      }
    });

    addFileDropdownContainer.appendChild(addFileBtn);
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(dropdownMenu);
    } else {
      addFileDropdownContainer.appendChild(dropdownMenu);
    }
    this.addFileBtn = addFileBtn;
    this.addFileDropdown = dropdownMenu;
    this.addAudioOpt = addAudioOpt;

    this.fileIndicatorContainer = document.createElement('div');
    this.fileIndicatorContainer.className = 'timeline-status-pill';

    this.fileIndicator = document.createElement('span');
    this.fileIndicator.style.color = '#7dd3fc';
    this.fileIndicator.style.fontSize = '11px';
    this.fileIndicator.style.fontFamily = 'monospace';
    this.fileIndicator.style.maxWidth = '150px';
    this.fileIndicator.style.overflow = 'hidden';
    this.fileIndicator.style.textOverflow = 'ellipsis';
    this.fileIndicator.style.whiteSpace = 'nowrap';

    this.saveStatusBadge = document.createElement('span');
    this.saveStatusBadge.className = 'timeline-save-status-badge';

    const autoSaveToggle = document.createElement('label');
    autoSaveToggle.className = 'timeline-autosave-toggle';
    autoSaveToggle.title =
      t('editor.auto_save_enabled') || 'Auto-Save to file';

    const autoSaveCheckbox = document.createElement('input');
    autoSaveCheckbox.type = 'checkbox';
    autoSaveCheckbox.className = 'timeline-autosave-checkbox';
    autoSaveCheckbox.checked = this.autoSaveEnabled;
    autoSaveCheckbox.addEventListener('click', (e) => {
      e.stopPropagation();
    });
    autoSaveCheckbox.addEventListener('change', (e) => {
      const enabled = Boolean(e.target.checked);
      try {
        localStorage.setItem(
          'settings_auto_save_enabled',
          String(enabled)
        );
      } catch {
        // Ignore storage errors
      }
      this.setAutoSave(enabled);
      if (enabled && this.saveStatus === 'unsaved') {
        this.triggerAutoSave();
      }
    });

    const autoSaveLabel = document.createElement('span');
    autoSaveLabel.textContent = 'Auto Save';

    autoSaveToggle.appendChild(autoSaveCheckbox);
    autoSaveToggle.appendChild(autoSaveLabel);
    autoSaveToggle.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    this.autoSaveCheckbox = autoSaveCheckbox;

    const statusCollapsible = document.createElement('div');
    statusCollapsible.className = 'timeline-status-collapsible';

    const statusCollapsibleInner = document.createElement('div');
    statusCollapsibleInner.className = 'timeline-status-collapsible-inner';
    statusCollapsibleInner.appendChild(this.fileIndicator);
    statusCollapsibleInner.appendChild(autoSaveToggle);
    statusCollapsible.appendChild(statusCollapsibleInner);
    this.statusCollapsible = statusCollapsible;

    const statusCollapseBtn = document.createElement('button');
    statusCollapseBtn.type = 'button';
    statusCollapseBtn.className = 'timeline-status-collapse-btn';
    statusCollapseBtn.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="6 4 10 8 6 12"></polyline>' +
      '</svg>';
    statusCollapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleStatusPillCollapsed();
    });
    statusCollapseBtn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    this.statusCollapseBtn = statusCollapseBtn;

    const statusDotBtn = document.createElement('button');
    statusDotBtn.type = 'button';
    statusDotBtn.className = 'timeline-status-dot-btn';
    statusDotBtn.style.display = 'none';
    statusDotBtn.innerHTML = '<span class="timeline-status-dot-indicator"></span>';
    statusDotBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setStatusPillCollapsed(false);
    });
    statusDotBtn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    this.statusDotBtn = statusDotBtn;

    this.fileIndicatorContainer.appendChild(statusCollapsible);
    this.fileIndicatorContainer.appendChild(this.saveStatusBadge);
    this.fileIndicatorContainer.appendChild(statusCollapseBtn);

    let initialCollapsed = false;
    try {
      initialCollapsed =
        localStorage.getItem('fdshow_timeline_status_collapsed') === 'true';
    } catch {
      initialCollapsed = false;
    }
    this.setStatusPillCollapsed(
      initialCollapsed,
      false
    );

    this.updateFileIndicator();
    this.setSaveStatus('saved');

    this.toolbar = toolbar;

    const helpBtn = document.createElement('button');
    helpBtn.className = 'timeline-btn timeline-btn-accent';
    helpBtn.textContent = t('editor.timelineTour.helpBtn') || 'Guide';
    helpBtn.title = t('editor.timelineTour.helpBtnTooltip') ||
      'View basic Timeline guide';
    helpBtn.addEventListener(
      'click',
      () => {
        this.openGuideHub();
      }
    );
    this.helpBtn = helpBtn;

    const langSelect = new CustomSelect({
      options: SUPPORTED_LANGUAGES.map((item) => ({
        value: item.value,
        label: item.value
      })),
      value: getLanguage(),
      enableSearch: false,
      fieldName: 'timeline-language',
      className: 'timeline-lang-select',
      onChange: async (nextLang) => {
        if (!nextLang || nextLang === getLanguage()) {
          return;
        }
        const confirmed = await customConfirm(
          t('editor.timelineTour.languageSwitchConfirmMessage') ||
            'Switching the language will reload the application and any unsaved script changes may be lost. Do you want to continue?',
          t('editor.timelineTour.languageSwitchConfirmTitle') ||
            'Switch Language'
        );
        if (!confirmed) {
          langSelect.setValue(
            getLanguage(),
            false
          );
          return;
        }
        setLanguage(nextLang);
        if (
          typeof window !== 'undefined' &&
          window.location &&
          typeof window.location.reload === 'function'
        ) {
          window.location.reload();
        }
      }
    });
    langSelect.element.style.width = 'auto';
    langSelect.element.style.minWidth = '54px';
    langSelect.element.style.flexShrink = '0';
    langSelect.element.title = t('editor.timelineTour.languageTooltip') ||
      'Change display language';
    langSelect.trigger.style.padding = '1px 6px';
    langSelect.trigger.style.height = '18px';
    langSelect.trigger.style.fontSize = '11px';
    langSelect.trigger.style.background = 'transparent';
    langSelect.trigger.style.border = 'none';
    this.langSelect = langSelect;

    const bugBtn = document.createElement('button');
    bugBtn.className = 'timeline-btn timeline-btn-bug timeline-bug-guide-btn';
    bugBtn.type = 'button';
    bugBtn.textContent = t('editor.timelineTour.bugBtn') || 'Bug';
    bugBtn.title = t('editor.timelineTour.bugTooltip') ||
      'If you cannot type into input fields, press the Windows key and click back into the app';
    bugBtn.addEventListener('click', () => {
      this.openKnownIssuesModal();
    });
    this.bugBtn = bugBtn;

    const settingsBtn = document.createElement('button');
    settingsBtn.className = 'timeline-icon-btn timeline-settings-btn';
    settingsBtn.type = 'button';
    settingsBtn.title = t('editor.timelinePanel.settingsTooltip') || 'Open Settings';
    if (typeof settingsBtn.setAttribute === 'function') {
      settingsBtn.setAttribute('aria-label', settingsBtn.title);
    }
    settingsBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    settingsBtn.addEventListener('click', () => {
      globalEventBus.emit('settings:open');
    });
    this.settingsBtn = settingsBtn;

    const libraryBtn = document.createElement('button');
    libraryBtn.className = 'timeline-top-action-btn';
    libraryBtn.type = 'button';
    libraryBtn.textContent =
      t('editor.timelinePanel.importShortBtn') || 'Import';
    libraryBtn.title =
      t('editor.timelinePanel.importBtnTooltip') ||
      'Open script library from folder, Google Drive, or JSON file';
    libraryBtn.addEventListener('click', () => {
      this.openShowLibrary();
    });
    this.libraryBtn = libraryBtn;

    // Top-left bar outside timeline: New, Import, Export, Language
    const topProjectBar = document.createElement('div');
    topProjectBar.className = 'timeline-top-project-bar';
    topProjectBar.style.position = 'absolute';
    topProjectBar.style.top = '-26px';
    topProjectBar.style.left = '12px';
    topProjectBar.style.zIndex = '1003';

    const makeTopSep = () => {
      const sep = document.createElement('span');
      sep.className = 'timeline-top-bar-sep';
      return sep;
    };

    const projectCollapseBtn = document.createElement('button');
    projectCollapseBtn.type = 'button';
    projectCollapseBtn.className = 'timeline-top-project-collapse-btn';
    projectCollapseBtn.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="4 6 8 10 12 6"></polyline>' +
      '</svg>';
    projectCollapseBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setProjectBarCollapsed(true);
    });
    projectCollapseBtn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    this.projectCollapseBtn = projectCollapseBtn;

    const projectExpandBtn = document.createElement('button');
    projectExpandBtn.type = 'button';
    projectExpandBtn.className = 'timeline-btn timeline-project-expand-btn';
    projectExpandBtn.textContent =
      t('editor.timelinePanel.projectMenu') || 'Project';
    projectExpandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setProjectBarCollapsed(false);
    });
    projectExpandBtn.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });
    this.projectExpandBtn = projectExpandBtn;

    topProjectBar.appendChild(projectCollapseBtn);
    topProjectBar.appendChild(makeTopSep());
    topProjectBar.appendChild(newBtn);
    topProjectBar.appendChild(makeTopSep());
    topProjectBar.appendChild(libraryBtn);
    topProjectBar.appendChild(makeTopSep());
    topProjectBar.appendChild(exportBtn);
    topProjectBar.appendChild(makeTopSep());
    topProjectBar.appendChild(langSelect.element);
    topProjectBar.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });

    this.topProjectBar = topProjectBar;
    this.container.appendChild(topProjectBar);

    let initialProjectCollapsed = false;
    try {
      initialProjectCollapsed =
        localStorage.getItem('fdshow_timeline_project_collapsed') === 'true';
    } catch {
      initialProjectCollapsed = false;
    }
    this.setProjectBarCollapsed(
      initialProjectCollapsed,
      false
    );

    const presetHubBtn = document.createElement('button');
    presetHubBtn.className = 'timeline-btn timeline-btn-accent timeline-preset-hub-btn';
    presetHubBtn.type = 'button';
    presetHubBtn.textContent =
      t('editor.timelinePanel.presetsBtn') || 'Presets';
    presetHubBtn.title =
      t('editor.timelinePanel.presetsBtnTooltip') ||
      'Browse and manage firework presets library';
    presetHubBtn.addEventListener('click', () => {
      this.openPresetHub();
    });
    this.presetHubBtn = presetHubBtn;

    const recordShowBtn = document.createElement('button');
    recordShowBtn.className = 'timeline-icon-btn timeline-btn-record timeline-record-show-btn';
    recordShowBtn.type = 'button';
    recordShowBtn.innerHTML = [
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<polygon points="23 7 16 12 23 17 23 7"></polygon>',
      '<rect x="1" y="5" width="15" height="14" rx="2" ry="2"></rect>',
      '</svg>'
    ].join('');
    const recordTooltip =
      t('editor.fullRecord.buttonTitle') ||
      'Record full show video in high quality with audio';
    recordShowBtn.title = recordTooltip;
    if (typeof recordShowBtn.setAttribute === 'function') {
      recordShowBtn.setAttribute('aria-label', recordTooltip);
    }
    recordShowBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.closeProjectMenu();
      this.toggleFullShowRecordPopover(recordShowBtn);
    });
    this.recordShowBtn = recordShowBtn;

    const showLibraryBtn = document.createElement('button');
    showLibraryBtn.className = 'timeline-btn timeline-show-library-btn';
    showLibraryBtn.type = 'button';
    showLibraryBtn.textContent =
      t('editor.presetHub.libraryButton') || 'Library';
    showLibraryBtn.title =
      t('editor.timelinePanel.importBtnTooltip') ||
      'Open script library from folder, Google Drive, or JSON file';
    showLibraryBtn.addEventListener('click', () => {
      this.openShowLibrary();
    });
    this.showLibraryBtn = showLibraryBtn;

    const dataActionsGroup = document.createElement('div');
    dataActionsGroup.className = 'timeline-toolbar-group';
    if (this.projectExpandBtn) {
      dataActionsGroup.appendChild(this.projectExpandBtn);
    }
    dataActionsGroup.appendChild(addBtn);
    dataActionsGroup.appendChild(addFileDropdownContainer);
    dataActionsGroup.appendChild(showLibraryBtn);
    dataActionsGroup.appendChild(presetHubBtn);
    this.dataActionsGroup = dataActionsGroup;

    const centerTransport = document.createElement('div');
    centerTransport.className = 'timeline-transport-center';
    centerTransport.appendChild(rewindBtn);
    centerTransport.appendChild(playBtn);
    centerTransport.appendChild(stopBtn);
    centerTransport.appendChild(recordShowBtn);

    const rightActionsGroup = document.createElement('div');
    rightActionsGroup.className = 'timeline-toolbar-group';
    rightActionsGroup.style.marginLeft = 'auto';
    rightActionsGroup.appendChild(helpBtn);
    rightActionsGroup.appendChild(bugBtn);
    rightActionsGroup.appendChild(settingsBtn);
    if (this.statusDotBtn) {
      rightActionsGroup.appendChild(this.statusDotBtn);
    }

    toolbar.appendChild(dataActionsGroup);
    toolbar.appendChild(centerTransport);
    toolbar.appendChild(this.fileInput);
    toolbar.appendChild(this.mediaFileInput);
    toolbar.appendChild(rightActionsGroup);

    leftPanel.appendChild(toolbar);

    // Track Container
    this.trackContainer = document.createElement('div');
    this.trackContainer.style.flex = '1';
    this.trackContainer.style.position = 'relative';
    this.trackContainer.style.overflowX = 'auto';
    this.trackContainer.style.overflowY = 'auto';

    this.trackContainer.addEventListener('wheel', () => {
      if (this.autoScrollEnabled) {
        this.autoScrollEnabled = false;
        this._updateFollowButtonUI();
      }
    });

    let scrollTimeout;
    this.trackContainer.addEventListener('scroll', () => {
      if (scrollTimeout) cancelAnimationFrame(scrollTimeout);
      scrollTimeout = requestAnimationFrame(() => {
        this.updateRulerTicks();
      });
    });

    this.reservedAudioRows = 1;
    this.nonAudioRowCount = 0;

    this.anchorHead = document.createElement('div');
    this.anchorHead.style.position = 'absolute';
    this.anchorHead.style.top = '0';
    this.anchorHead.style.height = '1060px';
    this.anchorHead.style.width = '2px';
    this.anchorHead.style.background = '#03a9f4';
    this.anchorHead.style.zIndex = '40';
    this.anchorHead.style.pointerEvents = 'none';
    this.anchorHead.style.left = '0px';
    this.trackContainer.appendChild(this.anchorHead);

    // Playhead
    this.playhead = document.createElement('div');
    this.playhead.style.position = 'absolute';
    this.playhead.style.top = '0';
    this.playhead.style.height = '1060px';
    this.playhead.style.width = '2px';
    this.playhead.style.background = 'red';
    this.playhead.style.zIndex = '50';
    this.playhead.style.pointerEvents = 'none';
    this.playhead.style.willChange = 'left';
    this.trackContainer.appendChild(this.playhead);

    // Sticky top header pinning both the time ruler and audio track lane during vertical scroll
    const rowPitch = this.rowHeight + 5;
    this.stickyHeader = document.createElement('div');
    this.stickyHeader.className = 'timeline-sticky-header';
    this.stickyHeader.style.position = 'sticky';
    this.stickyHeader.style.top = '0';
    this.stickyHeader.style.zIndex = '30';
    this.stickyHeader.style.width = '10000px';

    // Time ruler
    this.ruler = document.createElement('div');
    this.ruler.style.position = 'relative';
    this.ruler.style.height = '20px';
    this.ruler.style.width = '10000px';
    this.ruler.style.background = '#0f172a';
    this.ruler.style.borderBottom = '1px solid #555';
    this.ruler.style.cursor = 'ew-resize';
    const resolveRulerTime = (clientX) => {
      const rect = this.ruler.getBoundingClientRect();
      return Math.max(
        0,
        (clientX - rect.left) / this.pixelsPerSecond
      );
    };
    this.ruler.addEventListener('mousedown', (e) => {
      if (e.button !== undefined && e.button !== 0) {
        return;
      }
      if (typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      const startTime = resolveRulerTime(e.clientX);
      this.setAnchorTime(
        startTime,
        true,
        'ruler'
      );

      let isScrubbing = true;
      let didMove = false;
      const onMouseMove = (moveEvent) => {
        if (!isScrubbing) return;
        didMove = true;
        const moveTime = resolveRulerTime(moveEvent.clientX);
        this.setAnchorTime(
          moveTime,
          true,
          'ruler_drag'
        );
      };
      const onMouseUp = (upEvent) => {
        if (!isScrubbing) return;
        isScrubbing = false;
        if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        }
        if (didMove) {
          const endTime = resolveRulerTime(
            upEvent && upEvent.clientX !== undefined ? upEvent.clientX : e.clientX
          );
          this.setAnchorTime(
            endTime,
            true,
            'ruler'
          );
        }
      };
      if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('mouseup', onMouseUp);
      }
    });
    this.ruler.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
    this.stickyHeader.appendChild(this.ruler);

    // Pinned Audio Track Lane (stays visible below the ruler on vertical scroll)
    this.audioTracksArea = document.createElement('div');
    this.audioTracksArea.className = 'timeline-audio-tracks-area';
    this.audioTracksArea.style.position = 'relative';
    this.audioTracksArea.style.width = '10000px';
    this.audioTracksArea.style.height = `${rowPitch + 3}px`;
    this.audioTracksArea.style.backgroundColor = '#0b111d';
    this.audioTracksArea.style.backgroundImage = `linear-gradient(to bottom, transparent ${rowPitch - 1}px, rgba(148, 163, 184, 0.22) ${rowPitch - 1}px)`;
    this.audioTracksArea.style.backgroundSize = `64px ${rowPitch}px`;
    this.audioTracksArea.style.backgroundRepeat = 'repeat';
    this.audioTracksArea.style.backgroundPosition = '0 3px';
    this.audioTracksArea.style.borderBottom = '1px solid rgba(148, 163, 184, 0.32)';
    this.audioTracksArea.style.boxShadow = '0 2px 8px rgba(0, 0, 0, 0.45)';
    this.audioTracksArea.addEventListener('contextmenu', (e) => {
      if (e.target !== this.audioTracksArea) {
        return;
      }
      e.preventDefault();
      const rect = this.audioTracksArea.getBoundingClientRect();
      const time = Math.max(
        0,
        (e.clientX - rect.left) / this.pixelsPerSecond
      );
      this.setAnchorTime(
        time,
        true,
        'empty_space_context'
      );
      this.contextMenu.show(
        e.clientX,
        e.clientY,
        {
          targetType: 'empty_space',
          targetEvent: null,
          selectedEvents: this.selectedEvents,
          timelineEditor: this
        }
      );
    });
    this.audioTracksArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      this.audioTracksArea.style.backgroundColor = '#162033';
    });
    this.audioTracksArea.addEventListener('dragleave', (e) => {
      e.preventDefault();
      this.audioTracksArea.style.backgroundColor = '#0b111d';
    });
    this.audioTracksArea.addEventListener('drop', (e) => {
      e.preventDefault();
      this.audioTracksArea.style.backgroundColor = '#0b111d';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('audio/') || file.name.endsWith('.mp3')) {
          const rect = this.audioTracksArea.getBoundingClientRect();
          const time = Math.max(0, (e.clientX - rect.left) / this.pixelsPerSecond);
          this.addAudioSequence(time, file);
        }
      }
    });
    this.stickyHeader.appendChild(this.audioTracksArea);
    this.trackContainer.appendChild(this.stickyHeader);

    // Tracks area (in-flow below stickyHeader so sticky header pins cleanly on vertical scroll)
    this.tracksArea = document.createElement('div');
    this.tracksArea.style.position = 'relative';
    this.tracksArea.style.zIndex = '1';
    this.tracksArea.style.width = '10000px';
    this.tracksArea.style.height = '1000px';
    this.tracksArea.style.backgroundImage = `linear-gradient(to bottom, transparent ${rowPitch - 1}px, rgba(148, 163, 184, 0.22) ${rowPitch - 1}px)`;
    this.tracksArea.style.backgroundSize = `64px ${rowPitch}px`;
    this.tracksArea.style.backgroundRepeat = 'repeat';
    this.tracksArea.style.backgroundPosition = '0 3px';

    // Drag events
    window.addEventListener('mousemove', (e) => this.onDrag(e));
    window.addEventListener('mouseup', (e) => this.onDragEnd(e));
    // Click on empty space or drag to marquee select
    this.tracksArea.addEventListener('mousedown', (e) => {
      if (e.target === this.tracksArea) {
        if (e.button !== 0) return;
        this.isPotentialMarquee = true;
        this.isMarqueeSelecting = false;
        this.marqueeStartClientX = e.clientX;
        this.marqueeStartClientY = e.clientY;
        const rect = this.tracksArea.getBoundingClientRect();
        this.marqueeStartX = e.clientX - rect.left;
        this.marqueeStartY = e.clientY - rect.top;
        this.marqueeIsAdditive = Boolean(e.ctrlKey || e.shiftKey);
        this.marqueeInitialSelected = this.marqueeIsAdditive
          ? [...this.selectedEvents]
          : [];
        this.ctrlClickedSeq = null;
        this._lastGroupClick = null;
      }
    });

    // Right-click on empty space to jump Anchor Head + Playhead and open menu
    this.tracksArea.addEventListener('contextmenu', (e) => {
      if (e.target !== this.tracksArea) {
        return;
      }
      e.preventDefault();
      const rect = this.tracksArea.getBoundingClientRect();
      const time = Math.max(
        0,
        (e.clientX - rect.left) / this.pixelsPerSecond
      );
      this.setAnchorTime(
        time,
        true,
        'empty_space_context'
      );
      this.contextMenu.show(
        e.clientX,
        e.clientY,
        {
          targetType: 'empty_space',
          targetEvent: null,
          selectedEvents: this.selectedEvents,
          timelineEditor: this
        }
      );
    });

    // Drag & Drop for MP3 files
    this.tracksArea.addEventListener('dragover', (e) => {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      this.tracksArea.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
    });
    this.tracksArea.addEventListener('dragleave', (e) => {
      e.preventDefault();
      this.tracksArea.style.backgroundColor = '';
    });
    this.tracksArea.addEventListener('drop', (e) => {
      e.preventDefault();
      this.tracksArea.style.backgroundColor = '';
      if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        const file = e.dataTransfer.files[0];
        if (file.type.startsWith('audio/') || file.name.endsWith('.mp3')) {
          const rect = this.tracksArea.getBoundingClientRect();
          const time = Math.max(0, (e.clientX - rect.left) / this.pixelsPerSecond);
          this.addAudioSequence(time, file);
        } else if (file.name.endsWith('.json')) {
          const rect = this.tracksArea.getBoundingClientRect();
          const time = Math.max(0, (e.clientX - rect.left) / this.pixelsPerSecond);
          this.processJsonFile(time, file);
        } else {
          showToast(
            t('editor.timelinePanel.audioOnlyAlert') ||
            'Only audio (.mp3, .wav) or Drone Show (.json) files are supported',
            'error'
          );
        }
      }
    });

    this.trackContainer.appendChild(this.tracksArea);

    // Draw ruler ticks
    this.renderRuler();

    const trackViewport = document.createElement('div');
    trackViewport.style.position = 'relative';
    trackViewport.style.flex = '1';
    trackViewport.style.display = 'flex';
    trackViewport.style.flexDirection = 'column';
    trackViewport.style.overflow = 'hidden';

    trackViewport.appendChild(this.trackContainer);

    this.fileIndicatorContainer.style.position = 'absolute';
    this.fileIndicatorContainer.style.top = '-26px';
    this.fileIndicatorContainer.style.right = '12px';
    this.fileIndicatorContainer.style.zIndex = '1003';
    this.container.appendChild(this.fileIndicatorContainer);

    const zoomControl = document.createElement('div');
    zoomControl.className = 'timeline-zoom-controls';
    zoomControl.style.position = 'absolute';
    zoomControl.style.right = '18px';
    zoomControl.style.bottom = '18px';
    zoomControl.style.zIndex = '60';
    zoomControl.style.display = 'flex';
    zoomControl.style.alignItems = 'center';
    zoomControl.style.gap = '2px';
    zoomControl.style.padding = '2px';
    zoomControl.style.borderRadius = '6px';
    zoomControl.style.background = 'rgba(15, 23, 42, 0.88)';
    zoomControl.style.border = '1px solid rgba(255, 255, 255, 0.16)';
    zoomControl.style.boxShadow = '0 4px 12px rgba(0, 0, 0, 0.45)';

    const makeZoomBtn = (titleText, svgPath, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.title = titleText;
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-label', titleText);
      }
      btn.style.width = '24px';
      btn.style.height = '24px';
      btn.style.padding = '0';
      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.borderRadius = '4px';
      btn.style.border = 'none';
      btn.style.background = 'transparent';
      btn.style.color = '#e2e8f0';
      btn.style.cursor = 'pointer';
      btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${svgPath}</svg>`;
      btn.addEventListener('mouseenter', () => {
        btn.style.background = 'rgba(255, 255, 255, 0.12)';
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.background = 'transparent';
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
      });
      return btn;
    };

    const zoomOutBtn = makeZoomBtn(
      t('editor.timelinePanel.zoomOut') || 'Zoom Out Timeline',
      '<line x1="5" y1="12" x2="19" y2="12"/>',
      () => this.stepZoom(-1)
    );
    const zoomInBtn = makeZoomBtn(
      t('editor.timelinePanel.zoomIn') || 'Zoom In Timeline',
      '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      () => this.stepZoom(1)
    );

    const followSep = document.createElement('div');
    followSep.style.width = '1px';
    followSep.style.height = '14px';
    followSep.style.background = 'rgba(255, 255, 255, 0.14)';
    followSep.style.margin = '0 2px';

    zoomControl.appendChild(this.followBtn);
    zoomControl.appendChild(followSep);
    zoomControl.appendChild(zoomOutBtn);
    zoomControl.appendChild(zoomInBtn);
    trackViewport.appendChild(zoomControl);
    leftPanel.appendChild(trackViewport);
    this.zoomControl = zoomControl;

    this.container.appendChild(leftPanel);

    // Property Inspector Container (docked to viewport top-right)
    const inspectorContainer = document.createElement('div');
    this.inspectorContainer = inspectorContainer;
    document.body.appendChild(inspectorContainer);

    let presetOptions = ['random'];
    if (this.showDirector && this.showDirector.fireworkSystem && this.showDirector.fireworkSystem.shellPresetFactory) {
      presetOptions = this.showDirector.fireworkSystem.shellPresetFactory.getPresetMenuEntries().map(e => e.key);
    }
    this.inspector = new PropertyInspector(
      inspectorContainer,
      (action) => {
        if (action === 'beforeChange') {
          this.saveHistoryState();
        } else {
          this.renderTracks();
          if (this.isFramePaused) {
            const hasNonAudio = Array.isArray(this.selectedEvents) &&
              this.selectedEvents.some((ev) => ev && ev.type !== 'audio');
            if (hasNonAudio || !this.selectedEvents || this.selectedEvents.length === 0) {
              this.scheduleFrozenFrameReplay();
            }
          }
        }
      },
      presetOptions,
      () => {
        if (this.tourGuide) {
          this.tourGuide.startInspectorTour();
        }
      },
      (selectedTargets) => {
        this.previewInspectorSelection(selectedTargets);
      }
    );

    const originalInspectorShow = this.inspector.show.bind(this.inspector);
    this.inspector.show = (event, selectedEvents = null) => {
      const actualSelected = selectedEvents || this.selectedEvents || (event ? [event] : []);
      originalInspectorShow(event, actualSelected);
      this.updateInspectorPosition();
    };

    window.addEventListener('resize', () => {
      this.updateInspectorPosition();
    });

    document.body.appendChild(this.container);
    this.updateInspectorPosition();

    // Global Hotkeys
    if (this.hotkeyManager) {
      this.hotkeyManager.register(
        'global',
        'ctrl+t',
        () => {
          this.toggle();
        }
      );

      this.hotkeyManager.register(
        'global',
        'ctrl+alt+n',
        () => {
          if (this.visible) {
            this.createNewScript();
          }
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+alt+n',
        () => {
          this.createNewScript();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+s',
        () => {
          this.saveDirectly();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+t',
        () => {
          this.toggle();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        ')',
        () => {
          this.changeZoom();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'shift+0',
        () => {
          this.changeZoom();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'space',
        () => {
          this.togglePlay();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+z',
        () => {
          this.undo();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+y',
        () => {
          this.redo();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+shift+z',
        () => {
          this.redo();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+c',
        () => {
          this.copySelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+v',
        () => {
          this.pasteSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'delete',
        () => {
          this.deleteSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'backspace',
        () => {
          this.deleteSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'b',
        () => {
          this.tapBeat();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'v',
        () => {
          this.deleteBeatAtPlayhead();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+b',
        () => {
          this.splitAudioAtPlayhead();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+g',
        () => {
          if (!this.selectedEvents || this.selectedEvents.length === 0) {
            return;
          }
          const hasLegacyGroup = this.selectedEvents.some(
            (s) => s.type === 'group'
          );
          const groupIds = new Set(
            this.selectedEvents
              .filter((s) => Boolean(s.groupId))
              .map((s) => s.groupId)
          );
          const isSingleGroupSelected = groupIds.size === 1 &&
            this.selectedEvents.every((s) => s.groupId);

          if (hasLegacyGroup || isSingleGroupSelected) {
            this.ungroupSelected();
          } else if (this.selectedEvents.length >= 2) {
            this.groupSelected();
          }
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'ctrl+shift+g',
        () => {
          this.ungroupSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'g',
        () => {
          this.groupSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'shift+g',
        () => {
          this.ungroupSelected();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        '[',
        () => {
          this.seekToPreviousBeat();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        ']',
        () => {
          this.seekToNextBeat();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'alt+arrowleft',
        () => {
          this.seekToPreviousBeat();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'alt+arrowright',
        () => {
          this.seekToNextBeat();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'f1',
        () => {
          this.openGuideHub();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'alt+shift+h',
        () => {
          this.distributeSelectedSpacing();
        }
      );

      this.hotkeyManager.register(
        'timeline',
        'alt+shift+t',
        () => {
          this.distributeSelectedStarts();
        }
      );
    }

    // Auto-hide when entering Move Mode (pointer lock), show only if it was visible
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) {
        this.container.style.display = 'none';
        if (this.inspector && this.inspector.container) {
          this.inspector.container.style.display = 'none';
        }
        this.updateInspectorPosition();
        if (this.hotkeyManager) {
          this.hotkeyManager.setActiveContext('global');
        }
      } else {
        this.container.style.display = 'flex';
        this.container.classList.toggle('is-collapsed', !this.visible);
        if (this.inspector && this.inspector.container) {
          if (this.visible && this.inspector.selectedEvent) {
            this.inspector.container.style.display = 'block';
            this.updateInspectorPosition();
          } else {
            this.inspector.container.style.display = 'none';
          }
        }
        if (
          this.hotkeyManager &&
          this.visible
        ) {
          this.hotkeyManager.setActiveContext('timeline');
        }
      }
    });
  }

  groupSelected() {
    if (
      !this.selectedEvents ||
      this.selectedEvents.length < 2
    ) {
      return;
    }

    this.saveHistoryState();

    const groupId = generateGroupId();
    const groupColor = pickGroupColor(this.sequences);

    this.selectedEvents.forEach((s) => {
      s.groupId = groupId;
      s.groupColor = groupColor;
    });

    cleanupOrphanGroups(this.sequences);

    this.renderTracks();
    const primary = this.selectedEvents[this.selectedEvents.length - 1];
    this.inspector.show(
      primary,
      this.selectedEvents
    );
    this.emitSelectionChanged();

    const currentTime = this.showDirector ? this.showDirector.elapsedTime : 0;
    this.showDirector.loadScript(this.getFlattenedSequences());
    if (this.showDirector) {
      this.showDirector.seek(currentTime);
    }
    if (this.playhead) {
      this.playhead.style.left = (currentTime * this.pixelsPerSecond) + 'px';
    }
  }

  ungroupSelected() {
    if (
      !this.selectedEvents ||
      this.selectedEvents.length === 0
    ) {
      return;
    }

    const legacyGroups = this.selectedEvents.filter((s) => {
      return s.type === 'group';
    });
    const hasLinkedGroup = this.selectedEvents.some((s) => {
      return Boolean(s.groupId);
    });

    if (legacyGroups.length === 0 && !hasLinkedGroup) {
      return;
    }

    this.saveHistoryState();

    if (legacyGroups.length > 0) {
      const newSelected = [];
      legacyGroups.forEach((group) => {
        if (group.children) {
          group.children.forEach((child) => {
            const restoredChild = JSON.parse(
              JSON.stringify(child)
            );
            restoredChild.time = Math.round(
              (group.time + (child.timeOffset || 0)) * 10
            ) / 10;
            delete restoredChild.timeOffset;
            this.sequences.push(restoredChild);
            newSelected.push(restoredChild);
          });
        }
        this.sequences = this.sequences.filter((s) => {
          return s !== group;
        });
      });
      this.selectedEvents = newSelected;
    }

    this.selectedEvents.forEach((s) => {
      if (s && s.groupId) {
        delete s.groupId;
        delete s.groupColor;
        delete s.groupName;
      }
    });

    cleanupOrphanGroups(this.sequences);

    this.renderTracks();

    if (this.selectedEvents.length > 0) {
      this.inspector.show(
        this.selectedEvents[this.selectedEvents.length - 1],
        this.selectedEvents
      );
    } else {
      this.inspector.hide();
    }
    this.emitSelectionChanged();

    const currentTime = this.showDirector ? this.showDirector.elapsedTime : 0;
    this.showDirector.loadScript(this.getFlattenedSequences());
    if (this.showDirector) {
      this.showDirector.seek(currentTime);
    }
    if (this.playhead) {
      this.playhead.style.left = (currentTime * this.pixelsPerSecond) + 'px';
    }
  }

  distributeSelectedSpacing() {
    if (!this.selectedEvents || this.selectedEvents.length < 3) {
      return;
    }
    this.saveHistoryState();
    const res = distributeSpacing(this.selectedEvents);
    if (res.modified) {
      this.setSaveStatus('unsaved');
      this.renderTracks();
      showToast(
        t('editor.timelinePanel.distributedSpacingToast') ||
          'Evenly distributed block spacing',
        'success'
      );
    }
  }

  distributeSelectedStarts() {
    if (!this.selectedEvents || this.selectedEvents.length < 3) {
      return;
    }
    this.saveHistoryState();
    const res = distributeStarts(this.selectedEvents);
    if (res.modified) {
      this.setSaveStatus('unsaved');
      this.renderTracks();
      showToast(
        t('editor.timelinePanel.distributedStartsToast') ||
          'Evenly distributed block start times',
        'success'
      );
    }
  }

  initSelectionStretch(seq) {
    if (!this.selectedEvents || this.selectedEvents.length < 2) {
      return;
    }
    const times = this.selectedEvents.map((s) => s.time || 0);
    this.stretchAnchorTime = Math.min(...times);
    const maxTime = Math.max(...times);
    this.stretchInitialSpan = maxTime - this.stretchAnchorTime;
    this.selectedEvents.forEach((s) => {
      s._stretchInitialTime = s.time;
    });
  }

  updateSelectionStretch(dTime) {
    if (!this.selectedEvents || this.selectedEvents.length < 2) {
      return;
    }
    if (this.stretchInitialSpan <= 0.001) {
      return;
    }
    stretchEvents(
      this.selectedEvents,
      dTime,
      this.stretchAnchorTime
    );
    this.renderTracks();
  }

  changeZoom() {
    const zoomLevels = [
      25,
      50,
      100,
      200
    ];
    let idx = zoomLevels.indexOf(
      this.pixelsPerSecond
    );
    idx = (idx + 1) % zoomLevels.length;
    this.setZoom(zoomLevels[idx]);
  }

  stepZoom(direction) {
    const zoomLevels = [
      10,
      15,
      25,
      35,
      50,
      75,
      100,
      150,
      200
    ];
    let currentIdx = zoomLevels.findIndex((lvl) => lvl >= this.pixelsPerSecond);
    if (currentIdx < 0) currentIdx = zoomLevels.length - 1;
    const nextIdx = Math.max(
      0,
      Math.min(zoomLevels.length - 1, currentIdx + direction)
    );
    this.setZoom(zoomLevels[nextIdx]);
  }

  setZoom(nextPixelsPerSecond) {
    const prevPps = this.pixelsPerSecond || 50;
    const nextPps = Math.max(10, Math.min(200, nextPixelsPerSecond));
    if (prevPps === nextPps) return;

    const scrollLeft = this.trackContainer ? this.trackContainer.scrollLeft : 0;
    const viewWidth = this.trackContainer ? this.trackContainer.clientWidth : 0;
    const centerTime = (scrollLeft + viewWidth * 0.5) / prevPps;

    this.pixelsPerSecond = nextPps;
    this.renderRuler();
    this.renderTracks();
    this.anchorHead.style.left = (this.anchorTime * this.pixelsPerSecond) + 'px';
    if (this.playhead && this.showDirector) {
      this.playhead.style.left = ((this.showDirector.elapsedTime || 0) * this.pixelsPerSecond) + 'px';
    }
    if (this.trackContainer) {
      this.trackContainer.scrollLeft = Math.max(
        0,
        centerTime * this.pixelsPerSecond - viewWidth * 0.5
      );
    }
  }

  copySelected() {
    if (
      this.selectedEvents &&
      this.selectedEvents.length > 0
    ) {
      const minTime = Math.min(
        ...this.selectedEvents.map((s) => {
          return s.time;
        })
      );
      this.clipboardEvents = this.selectedEvents.map((s) => {
        const clone = JSON.parse(
          JSON.stringify(s)
        );
        delete clone._trackRow;
        delete clone._deleted;
        return {
          event: clone,
          offset: s.time - minTime
        };
      });
      globalEventBus.emit(
        'timeline:copied',
        {
          count: this.clipboardEvents.length
        }
      );
    }
  }

  pasteSelected() {
    if (
      this.clipboardEvents &&
      this.clipboardEvents.length > 0
    ) {
      this.saveHistoryState();

      const newPastedEvents = this.clipboardEvents.map((item) => {
        const newEvent = JSON.parse(
          JSON.stringify(item.event)
        );
        newEvent.time = Math.round(
          (this.anchorTime + item.offset) * 10
        ) / 10;
        return newEvent;
      });

      remapGroupIdsForCopy(
        newPastedEvents,
        this.sequences
      );
      newPastedEvents.forEach((newEvent) => {
        this.sequences.push(newEvent);
      });

      this.selectedEvents = newPastedEvents;

      if (newPastedEvents.length > 0) {
        const primary = newPastedEvents[
          newPastedEvents.length - 1
        ];
        this.inspector.show(
          primary,
          this.selectedEvents
        );
      }

      this.renderTracks();
      globalEventBus.emit(
        'timeline:pasted',
        {
          count: newPastedEvents.length,
          anchorTime: this.anchorTime,
          events: newPastedEvents
        }
      );
    }
  }

  deleteSelected() {
    if (
      this.selectedEvents &&
      this.selectedEvents.length > 0
    ) {
      this.saveHistoryState();
      this.selectedEvents.forEach((s) => {
        s._deleted = true;
      });
      cleanupOrphanGroups(this.sequences);
      this.selectedEvents = [];
      this.inspector.hide();
      this.renderTracks();
    }
  }

  updateFileIndicator() {
    if (this.fileIndicator) {
      this.fileIndicator.textContent = this.filename || 'demoShow.json';
    }
  }

  setSaveStatus(status) {
    if (!this.saveStatusBadge) return;
    this.currentSaveStatus = status;

    let dotColor = '#4caf50';
    let bgColor = 'rgba(76, 175, 80, 0.15)';
    let borderColor = 'rgba(76, 175, 80, 0.4)';
    let textColor = '#81c784';
    let label = t('editor.statusSaved') || 'Saved';

    if (status === 'saving') {
      dotColor = '#ffb300';
      bgColor = 'rgba(255, 179, 0, 0.15)';
      borderColor = 'rgba(255, 179, 0, 0.4)';
      textColor = '#ffe082';
      label = t('editor.statusSaving') || 'Saving...';
    } else if (status === 'unsaved') {
      dotColor = '#ff7043';
      bgColor = 'rgba(255, 112, 67, 0.15)';
      borderColor = 'rgba(255, 112, 67, 0.4)';
      textColor = '#ffab91';
      label = t('editor.statusUnsaved') || 'Unsaved';
    } else if (status === 'error') {
      dotColor = '#e53935';
      bgColor = 'rgba(229, 57, 53, 0.15)';
      borderColor = 'rgba(229, 57, 53, 0.4)';
      textColor = '#ef9a9a';
      label = t('editor.statusError') || 'Save error';
    }

    this.saveStatusBadge.style.background = bgColor;
    this.saveStatusBadge.style.border = `1px solid ${borderColor}`;
    this.saveStatusBadge.style.color = textColor;
    this.saveStatusBadge.title = label;
    if (typeof this.saveStatusBadge.setAttribute === 'function') {
      this.saveStatusBadge.setAttribute(
        'aria-label',
        label
      );
    }
    this.saveStatusBadge.innerHTML =
      `<span class="timeline-save-status-dot" style="background:${dotColor};"></span>` +
      `<span class="timeline-save-status-label">${label}</span>`;

    if (this.statusDotBtn) {
      const expandHint = t('editor.expandStatusBar') || 'Expand status bar';
      const dotTitle = `${label} - ${expandHint}`;
      this.statusDotBtn.title = dotTitle;
      if (typeof this.statusDotBtn.setAttribute === 'function') {
        this.statusDotBtn.setAttribute(
          'aria-label',
          dotTitle
        );
      }
      this.statusDotBtn.innerHTML =
        `<span class="timeline-status-dot-indicator" style="background:${dotColor};"></span>`;
    }
  }

  setStatusPillCollapsed(
    collapsed,
    persist = true
  ) {
    const isCollapsed = Boolean(collapsed);
    this.isStatusPillCollapsed = isCollapsed;

    if (
      this.fileIndicatorContainer &&
      this.fileIndicatorContainer.classList
    ) {
      if (typeof this.fileIndicatorContainer.classList.toggle === 'function') {
        this.fileIndicatorContainer.classList.toggle(
          'is-collapsed',
          isCollapsed
        );
      } else if (
        isCollapsed &&
        typeof this.fileIndicatorContainer.classList.add === 'function'
      ) {
        this.fileIndicatorContainer.classList.add('is-collapsed');
      } else if (
        !isCollapsed &&
        typeof this.fileIndicatorContainer.classList.remove === 'function'
      ) {
        this.fileIndicatorContainer.classList.remove('is-collapsed');
      }
    }

    if (
      this.statusCollapsible &&
      typeof this.statusCollapsible.setAttribute === 'function'
    ) {
      this.statusCollapsible.setAttribute(
        'aria-hidden',
        String(isCollapsed)
      );
    }

    if (this.autoSaveCheckbox) {
      this.autoSaveCheckbox.tabIndex = isCollapsed ? -1 : 0;
    }

    if (this.statusCollapseBtn) {
      const actionLabel = isCollapsed
        ? (t('editor.expandStatusBar') || 'Expand status bar')
        : (t('editor.collapseStatusBar') || 'Collapse status bar');
      if (typeof this.statusCollapseBtn.setAttribute === 'function') {
        this.statusCollapseBtn.setAttribute(
          'aria-expanded',
          String(!isCollapsed)
        );
        this.statusCollapseBtn.setAttribute(
          'aria-label',
          actionLabel
        );
      }
      this.statusCollapseBtn.title = actionLabel;
    }

    if (this.statusDotBtn) {
      this.statusDotBtn.style.display = isCollapsed ? 'inline-flex' : 'none';
      if (typeof this.statusDotBtn.setAttribute === 'function') {
        this.statusDotBtn.setAttribute(
          'aria-expanded',
          String(!isCollapsed)
        );
      }
    }

    if (persist) {
      try {
        localStorage.setItem(
          'fdshow_timeline_status_collapsed',
          String(isCollapsed)
        );
      } catch {
        // Ignore storage errors
      }
    }
  }

  toggleStatusPillCollapsed() {
    this.setStatusPillCollapsed(!this.isStatusPillCollapsed);
  }

  setProjectBarCollapsed(
    collapsed,
    persist = true
  ) {
    const isCollapsed = Boolean(collapsed);
    this.isProjectBarCollapsed = isCollapsed;

    if (
      this.topProjectBar &&
      this.topProjectBar.classList
    ) {
      if (typeof this.topProjectBar.classList.toggle === 'function') {
        this.topProjectBar.classList.toggle(
          'is-collapsed',
          isCollapsed
        );
      } else if (
        isCollapsed &&
        typeof this.topProjectBar.classList.add === 'function'
      ) {
        this.topProjectBar.classList.add('is-collapsed');
      } else if (
        !isCollapsed &&
        typeof this.topProjectBar.classList.remove === 'function'
      ) {
        this.topProjectBar.classList.remove('is-collapsed');
      }
      if (typeof this.topProjectBar.setAttribute === 'function') {
        this.topProjectBar.setAttribute(
          'aria-hidden',
          String(isCollapsed)
        );
      }
    }

    const topControls = [
      this.projectCollapseBtn,
      this.newBtn,
      this.libraryBtn,
      this.exportBtn
    ];
    for (const btn of topControls) {
      if (btn) {
        btn.tabIndex = isCollapsed ? -1 : 0;
      }
    }

    if (this.projectCollapseBtn) {
      const collapseLabel =
        t('editor.collapseProjectBar') || 'Collapse project bar';
      this.projectCollapseBtn.title = collapseLabel;
      if (typeof this.projectCollapseBtn.setAttribute === 'function') {
        this.projectCollapseBtn.setAttribute(
          'aria-expanded',
          String(!isCollapsed)
        );
        this.projectCollapseBtn.setAttribute(
          'aria-label',
          collapseLabel
        );
      }
    }

    if (this.projectExpandBtn) {
      const expandLabel =
        t('editor.expandProjectBar') || 'Expand project bar';
      this.projectExpandBtn.title = expandLabel;
      this.projectExpandBtn.tabIndex = isCollapsed ? 0 : -1;
      if (this.projectExpandBtn.classList) {
        if (typeof this.projectExpandBtn.classList.toggle === 'function') {
          this.projectExpandBtn.classList.toggle(
            'is-visible',
            isCollapsed
          );
        } else if (
          isCollapsed &&
          typeof this.projectExpandBtn.classList.add === 'function'
        ) {
          this.projectExpandBtn.classList.add('is-visible');
        } else if (
          !isCollapsed &&
          typeof this.projectExpandBtn.classList.remove === 'function'
        ) {
          this.projectExpandBtn.classList.remove('is-visible');
        }
      }
      if (typeof this.projectExpandBtn.setAttribute === 'function') {
        this.projectExpandBtn.setAttribute(
          'aria-hidden',
          String(!isCollapsed)
        );
        this.projectExpandBtn.setAttribute(
          'aria-expanded',
          String(!isCollapsed)
        );
        this.projectExpandBtn.setAttribute(
          'aria-label',
          expandLabel
        );
      }
    }

    if (persist) {
      try {
        localStorage.setItem(
          'fdshow_timeline_project_collapsed',
          String(isCollapsed)
        );
      } catch {
        // Ignore storage errors
      }
    }
  }

  renderRuler() {
    const maxSeconds = 600; // 10 minutes limit
    const minWidth = this.trackContainer?.clientWidth || 0;
    const totalWidth = Math.max(
      minWidth,
      maxSeconds * this.pixelsPerSecond
    );
    if (this.stickyHeader) this.stickyHeader.style.width = totalWidth + 'px';
    if (this.ruler) this.ruler.style.width = totalWidth + 'px';
    if (this.audioTracksArea) this.audioTracksArea.style.width = totalWidth + 'px';
    if (this.tracksArea) this.tracksArea.style.width = totalWidth + 'px';

    this.updateRulerTicks();
  }

  updateRulerTicks() {
    if (!this.ruler) return;
    this.ruler.innerHTML = '';

    const scrollLeft = this.trackContainer.scrollLeft;
    const viewportWidth = this.trackContainer.clientWidth || window.innerWidth;

    // Thêm biên (margin) 2 giây trước và sau viewport để cuộn mượt
    const startTime = Math.max(0, Math.floor(scrollLeft / this.pixelsPerSecond) - 2);
    const endTime = Math.min(600, Math.ceil((scrollLeft + viewportWidth) / this.pixelsPerSecond) + 2);

    const step = this.pixelsPerSecond < 50 ? 0.5 : 0.1;
    const labelInterval = this.pixelsPerSecond < 50 ? 1.0 : 0.5;

    for (let time = startTime; time <= endTime; time += step) {
      const roundedTime = Math.round(time * 10) / 10;
      const tick = document.createElement('div');
      tick.style.position = 'absolute';
      tick.style.left = (roundedTime * this.pixelsPerSecond) + 'px';
      tick.style.bottom = '0';
      tick.style.height = '4px';
      tick.style.borderLeft = '1px solid #555';
      tick.style.pointerEvents = 'none';

      const timeMs = Math.round(roundedTime * 10);
      const labelIntervalMs = Math.round(labelInterval * 10);
      const isLabelTick = (timeMs % labelIntervalMs === 0);
      const isHalfSecond = (timeMs % 5 === 0);

      if (isHalfSecond || isLabelTick) {
        tick.style.height = (timeMs % 10 === 0) ? '12px' : '7px';
        tick.style.borderLeft = (timeMs % 10 === 0) ? '1px solid #999' : '1px solid #777';

        if (isLabelTick) {
          const label = document.createElement('span');
          label.textContent = roundedTime + 's';
          label.style.position = 'absolute';
          label.style.left = '2px';
          label.style.bottom = '2px';
          label.style.fontSize = '9px';
          label.style.color = (timeMs % 10 === 0) ? '#ddd' : '#888';
          tick.appendChild(label);
        }
      }
      this.ruler.appendChild(tick);
    }
  }

  toggle() {
    this.visible = !this.visible;
    if (!document.pointerLockElement) {
      this.container.style.display = 'flex';
    }
    if (this.container.classList) {
      this.container.classList.toggle('is-collapsed', !this.visible);
    }
    if (this.timelineToggleTab) {
      const label = this.visible
        ? t('editor.timelinePanel.hideTimeline') || 'Hide Timeline'
        : t('editor.timelinePanel.showTimeline') || 'Show Timeline';
      this.timelineToggleTab.title = label;
      if (typeof this.timelineToggleTab.setAttribute === 'function') {
        this.timelineToggleTab.setAttribute('aria-label', label);
      }
    }
    if (this.inspector && this.inspector.container) {
      if (!this.visible) {
        this.inspector.container.style.display = 'none';
      } else if (this.inspector.selectedEvent) {
        this.inspector.container.style.display = 'block';
      }
    }
    this.updateInspectorPosition();
    if (this.visible && document.pointerLockElement) {
      document.exitPointerLock();
    }
    if (this.hotkeyManager) {
      this.hotkeyManager.setActiveContext(
        this.visible ? 'timeline' : 'global'
      );
    }
    if (this.visible && this.onboardingFlow) {
      this.onboardingFlow.startIfFirstTime();
    }
    globalEventBus.emit('timeline:toggle', this.visible);
  }

  openScriptsDrive() {
    fileStorage.openExternal(DOCS_CONFIG.scriptsDriveUrl);
    globalEventBus.emit('onboarding:drive-opened');
  }

  openSingleScriptFile() {
    if (fileStorage.isElectron) {
      return this.openNativeFile();
    }
    if (this.fileInput) {
      this.fileInput.click();
    }
    return Promise.resolve(false);
  }

  openShowLibrary() {
    if (this.showLibraryModal) {
      this.showLibraryModal.open();
    }
  }

  ensureProjectMenuOpen() {
    if (!this.projectMenuDropdown) return;
    if (this.addFileDropdown) {
      this.addFileDropdown.style.display = 'none';
    }
    if (this._recordPopover) {
      this._recordPopover.remove();
      this._recordPopover = null;
    }
    if (this.projectMenuBtn && typeof this.projectMenuBtn.getBoundingClientRect === 'function') {
      const rect = this.projectMenuBtn.getBoundingClientRect();
      this.projectMenuDropdown.style.left = `${Math.max(8, rect.left)}px`;
      this.projectMenuDropdown.style.bottom = `${Math.max(8, (typeof window !== 'undefined' ? window.innerHeight : 720) - rect.top + 6)}px`;
    }
    this.projectMenuDropdown.style.display = 'flex';
  }

  closeProjectMenu() {
    if (this.projectMenuDropdown) {
      this.projectMenuDropdown.style.display = 'none';
    }
  }

  openPresetHub() {
    if (!this.presetHubModal) {
      this.presetHubModal = new PresetHubModal({
        timelineEditor: this,
        presetCaptureService: this.presetCaptureService,
        onApply: (preset) => {
          this.applyPresetFromHub(preset);
        }
      });
    } else if (this.presetCaptureService && !this.presetHubModal.presetCaptureService) {
      this.presetHubModal.presetCaptureService = this.presetCaptureService;
    }
    this.presetHubModal.show();
  }

  async autoCapturePresetFromEvent(targetEvent = null) {
    const eventToCapture = targetEvent ||
      (this.selectedEvents && this.selectedEvents[0]) ||
      this.inspector?.selectedEvent;

    if (!eventToCapture) {
      showToast(
        t('editor.presetHub.selectEventToCapture') || 'Select a firework block on the timeline first',
        'warning'
      );
      return;
    }

    if (!this.presetCaptureService) {
      this.openPresetHub();
      return;
    }

    if (this.presetHubModal && this.presetHubModal.isVisible) {
      this.presetHubModal.hide();
    }

    const captureResult = await this.presetCaptureService.captureBlock(eventToCapture);
    if (!captureResult) {
      return;
    }

    this.openPresetHub();
    if (this.presetHubModal) {
      this.presetHubModal.openCreateDrawer(
        eventToCapture,
        captureResult
      );
    }
  }

  toggleFullShowRecordPopover(anchorEl) {
    if (this._recordPopover) {
      this._recordPopover.remove();
      this._recordPopover = null;
      return;
    }

    const popover = document.createElement('div');
    popover.className = 'full-show-record-popover';
    popover.style.position = 'fixed';
    popover.style.zIndex = '10000';
    popover.style.background = '#0f172a';
    popover.style.border = '1px solid rgba(239, 68, 68, 0.45)';
    popover.style.borderRadius = '8px';
    popover.style.padding = '12px';
    popover.style.width = '250px';
    popover.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.7)';
    popover.style.display = 'flex';
    popover.style.flexDirection = 'column';
    popover.style.gap = '10px';
    popover.style.color = '#f8fafc';
    popover.style.fontSize = '12px';

    if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
      const rect = anchorEl.getBoundingClientRect();
      popover.style.left = `${Math.max(12, rect.left)}px`;
      popover.style.bottom = `${Math.max(12, window.innerHeight - rect.top + 8)}px`;
    }

    const title = document.createElement('div');
    title.style.fontWeight = '700';
    title.style.color = '#fca5a5';
    title.textContent = t('editor.fullRecord.popoverTitle') || 'Record Full Show';
    popover.appendChild(title);

    const resLabel = document.createElement('label');
    resLabel.textContent = t('editor.fullRecord.qualityLabel') || 'Output Quality';
    resLabel.style.fontSize = '11px';
    resLabel.style.color = '#94a3b8';

    const resSelect = document.createElement('select');
    resSelect.style.background = '#1e293b';
    resSelect.style.color = '#f8fafc';
    resSelect.style.border = '1px solid rgba(255, 255, 255, 0.15)';
    resSelect.style.borderRadius = '4px';
    resSelect.style.padding = '5px 8px';
    resSelect.style.fontSize = '12px';
    [
      { value: '1080p', label: '1080p 60fps' },
      { value: '2k', label: '2K 60fps' },
      { value: '4k', label: '4K 60fps' }
    ].forEach((opt) => {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      resSelect.appendChild(o);
    });
    popover.appendChild(resLabel);
    popover.appendChild(resSelect);

    const makeToggle = (text, defaultChecked) => {
      const row = document.createElement('label');
      row.style.display = 'flex';
      row.style.alignItems = 'center';
      row.style.gap = '8px';
      row.style.cursor = 'pointer';
      row.style.fontSize = '11px';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = defaultChecked;
      const span = document.createElement('span');
      span.textContent = text;
      row.appendChild(cb);
      row.appendChild(span);
      return {
        row,
        cb
      };
    };

    const audioToggle = makeToggle(
      t('editor.fullRecord.includeAudio') || 'Include Full Show Audio',
      true
    );
    const hideUiToggle = makeToggle(
      t('editor.fullRecord.hideUi') || 'Hide Timeline During Recording',
      true
    );
    popover.appendChild(audioToggle.row);
    popover.appendChild(hideUiToggle.row);

    const hint = document.createElement('div');
    hint.style.fontSize = '10px';
    hint.style.color = '#94a3b8';
    hint.textContent = t('editor.fullRecord.hotkeysHint') || 'C: Snap PNG Photo | V: Pause or Resume | Esc: Cancel';
    popover.appendChild(hint);

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.textContent = t('editor.fullRecord.startButton') || 'Start Recording';
    startBtn.style.padding = '7px 12px';
    startBtn.style.borderRadius = '5px';
    startBtn.style.border = 'none';
    startBtn.style.background = '#ef4444';
    startBtn.style.color = '#ffffff';
    startBtn.style.fontWeight = '700';
    startBtn.style.cursor = 'pointer';
    startBtn.addEventListener('click', () => {
      popover.remove();
      this._recordPopover = null;
      if (this.fullShowRecordingService) {
        const showName = this.currentFileName
          ? this.currentFileName.replace(/\.json$/i, '')
          : 'FDShow';
        this.fullShowRecordingService.start({
          quality: resSelect.value,
          includeAudio: audioToggle.cb.checked,
          hideUi: hideUiToggle.cb.checked,
          showName
        });
      }
    });
    popover.appendChild(startBtn);

    document.body.appendChild(popover);
    this._recordPopover = popover;
  }

  applyPresetFromHub(preset) {
    if (!preset) return;
    const targets = this.selectedEvents && this.selectedEvents.length > 0
      ? this.selectedEvents
      : (this.inspector?.selectedEvent ? [this.inspector.selectedEvent] : []);

    if (targets.length === 0) {
      showToast(
        t('editor.presetHub.selectEventFirst') || 'Select a firework event on the timeline to apply preset',
        'info'
      );
      return;
    }

    this.saveHistoryState();
    for (const ev of targets) {
      applyPresetComposition(ev, preset);
    }
    this.renderTracks();
    if (this.inspector && this.inspector.selectedEvent) {
      this.inspector.render();
    }
    showToast(
      t('editor.presetHub.applied') || `Applied preset "${preset.name}"`,
      'success'
    );
  }

  openGuideHub() {
    if (this.guideHubModal) {
      this.guideHubModal.open();
    }
  }

  openKnownIssuesModal() {
    if (!this.knownIssuesModal) {
      this.knownIssuesModal = new KnownIssuesModal(this);
    }
    this.knownIssuesModal.open();
  }

  emitSelectionChanged() {
    globalEventBus.emit(
      'timeline:selection-changed',
      {
        selectedCount: this.selectedEvents ? this.selectedEvents.length : 0,
        selectedEvents: this.selectedEvents ? [...this.selectedEvents] : []
      }
    );
  }

  updateInspectorPosition() {
    let bottomOffset = '12px';
    if (this.visible && this.container && this.container.style.display !== 'none') {
      const height = this.container.offsetHeight || (window.innerHeight * 0.35);
      bottomOffset = `${height + 12}px`;
    }
    if (
      typeof document !== 'undefined' &&
      document.documentElement &&
      document.documentElement.style &&
      typeof document.documentElement.style.setProperty === 'function'
    ) {
      document.documentElement.style.setProperty(
        '--timeline-dock-bottom',
        bottomOffset
      );
    }
    if (this.inspector && this.inspector.container) {
      this.inspector.container.style.bottom = bottomOffset;
    }
  }

  startInspectorGuide(guideId) {
    const flow = this.inspectorGuides && this.inspectorGuides[guideId];
    if (flow && typeof flow.start === 'function') {
      flow.start();
    }
  }

  previewInspectorSelection(selectedTargets = null) {
    const targets =
      Array.isArray(selectedTargets) && selectedTargets.length > 0
        ? selectedTargets
        : this.selectedEvents;
    if (
      !Array.isArray(targets) ||
      targets.length === 0 ||
      !this.showDirector ||
      typeof this.showDirector.previewEvents !== 'function'
    ) {
      return false;
    }

    if (this.showDirector.isPlaying) {
      this.showDirector.pause();
      globalEventBus.emit('timeline:playback-paused');
    }
    if (this.isFramePaused) {
      this.setFramePaused(false);
    }

    return this.showDirector.previewEvents(targets);
  }

  _updateFollowButtonUI() {
    if (!this.followBtn) return;
    const isOn = Boolean(this.autoScrollEnabled);
    const label = isOn
      ? (t('editor.timelinePanel.followOn') || 'Follow: ON')
      : (t('editor.timelinePanel.followOff') || 'Follow: OFF');
    this.followBtn.title = label;
    if (typeof this.followBtn.setAttribute === 'function') {
      this.followBtn.setAttribute('aria-label', label);
    }
    this.followBtn.style.background = isOn ? 'rgba(16, 185, 129, 0.2)' : 'transparent';
    this.followBtn.style.color = isOn ? '#34d399' : '#94a3b8';
  }

  setFramePaused(paused) {
    const nextPaused = Boolean(paused);
    this.isFramePaused = nextPaused;
    globalEventBus.emit(
      'timeline:frame-pause-changed',
      {
        paused: this.isFramePaused,
        time: this.showDirector ? this.showDirector.elapsedTime : 0
      }
    );
    this._updatePlayButtonIcon();
  }

  _updatePlayButtonIcon() {
    if (!this.playBtn) return;
    const isPlaying = Boolean(this.showDirector?.isPlaying);
    this.playBtn.innerHTML = isPlaying
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>';
    if (this.playBtn.classList) {
      this.playBtn.classList.toggle('is-playing', isPlaying);
      this.playBtn.classList.toggle('is-frame-paused', this.isFramePaused && !isPlaying);
    }
    if (this.stopBtn && this.stopBtn.classList) {
      this.stopBtn.classList.toggle('is-active', this.isFramePaused);
    }
  }

  togglePlay() {
    if (this.showDirector.isPlaying) {
      this.showDirector.pause();
      this.setFramePaused(true);
      globalEventBus.emit('timeline:playback-paused');
    } else {
      if (this.isFramePaused) {
        this.setFramePaused(false);
        this.showDirector.play();
      } else {
        this.seek(this.anchorTime);
        this.showDirector.play();
      }
      globalEventBus.emit('timeline:playback-started');
    }
    this._updatePlayButtonIcon();
  }

  stopPlayback() {
    if (this._replayDebounceTimer) {
      clearTimeout(this._replayDebounceTimer);
      this._replayDebounceTimer = null;
    }
    if (this._anchorPreviewTimer) {
      clearTimeout(this._anchorPreviewTimer);
      this._anchorPreviewTimer = null;
    }
    if (this.showDirector && typeof this.showDirector.pause === 'function') {
      this.showDirector.pause();
    }
    this.setFramePaused(false);
    this.seek(this.anchorTime);
    this._updatePlayButtonIcon();
    globalEventBus.emit('timeline:playback-paused');
  }

  replayFrozenFrameNow() {
    if (!this.isFramePaused || !this.showDirector || this.showDirector.isPlaying) {
      return false;
    }
    if (typeof this.showDirector.replayToTime !== 'function') {
      return false;
    }
    this.sequences = this.sequences.filter((s) => !s._deleted);
    const targetTime = this.showDirector.elapsedTime;
    return this.showDirector.replayToTime(
      targetTime,
      {
        scriptConfig: this.getFlattenedSequences()
      }
    );
  }

  scheduleFrozenFrameReplay(immediate = false) {
    if (!this.isFramePaused || !this.showDirector || this.showDirector.isPlaying) {
      return;
    }
    if (this._replayDebounceTimer) {
      clearTimeout(this._replayDebounceTimer);
      this._replayDebounceTimer = null;
    }
    if (immediate) {
      this.replayFrozenFrameNow();
      return;
    }
    this._replayDebounceTimer = setTimeout(() => {
      this._replayDebounceTimer = null;
      this.replayFrozenFrameNow();
    }, 60);
  }

  getFlattenedSequences() {
    const result = [];
    this.sequences.forEach((seq) => {
      if (seq._deleted) {
        return;
      }
      if (
        seq.type === 'group' &&
        seq.children
      ) {
        seq.children.forEach((child) => {
          if (child._deleted) {
            return;
          }
          const childTime = seq.time + (child.timeOffset || 0);
          result.push({
            ...child,
            time: Math.round(childTime * 10) / 10
          });
        });
      } else {
        result.push(seq);
      }
    });
    return result;
  }

  setAnchorTime(time, shouldSeek = true, source = 'programmatic') {
    const clampedTime = Math.max(
      0,
      time
    );
    this.anchorTime = clampedTime;
    if (this.anchorHead) {
      this.anchorHead.style.left =
        (clampedTime * this.pixelsPerSecond) + 'px';
    }
    this.updateAnchorActiveBlocksHighlight(clampedTime);
    globalEventBus.emit(
      'timeline:anchor-changed',
      {
        time: clampedTime,
        shouldSeek,
        source
      }
    );
    if (shouldSeek) {
      if (source === 'ruler_drag') {
        if (this.playhead) {
          this.playhead.style.left = (clampedTime * this.pixelsPerSecond) + 'px';
        }
        this.scheduleAnchorPreview(clampedTime);
      } else {
        if (this._anchorPreviewTimer) {
          clearTimeout(this._anchorPreviewTimer);
          this._anchorPreviewTimer = null;
        }
        const wasPlaying = Boolean(this.showDirector?.isPlaying);
        this.previewAnchorFrame(
          clampedTime,
          {
            preservePlaying: wasPlaying
          }
        );
      }
      let matchedBeat = null;
      let matchedSeq = null;
      let minDiff = 0.4;
      if (Array.isArray(this.sequences)) {
        this.sequences.forEach((s) => {
          if (
            s &&
            !s._deleted &&
            s.type === 'audio' &&
            Array.isArray(s.beats)
          ) {
            s.beats.forEach((b) => {
              const absTime = s.time + b;
              const diff = Math.abs(absTime - clampedTime);
              if (diff < minDiff) {
                minDiff = diff;
                matchedBeat = b;
                matchedSeq = s;
              }
            });
          }
        });
      }
      if (matchedSeq !== null && matchedBeat !== null) {
        globalEventBus.emit(
          'audio:beat-focused',
          {
            beatTime: matchedBeat,
            absoluteTime: matchedSeq.time + matchedBeat,
            audioEvent: matchedSeq
          }
        );
      } else {
        globalEventBus.emit('audio:beat-unfocused');
      }
    }
  }

  previewAnchorFrame(time, { preservePlaying = false } = {}) {
    const clampedTime = Math.max(0, Number(time) || 0);
    if (this._replayDebounceTimer) {
      clearTimeout(this._replayDebounceTimer);
      this._replayDebounceTimer = null;
    }
    this.autoScrollEnabled = true;
    this._updateFollowButtonUI();

    this.sequences = this.sequences.filter((s) => !s._deleted);
    const flattened = this.getFlattenedSequences();

    if (
      this.showDirector &&
      !Array.isArray(this.showDirector.scriptConfig) &&
      typeof this.showDirector.loadScript === 'function'
    ) {
      this.showDirector.loadScript(flattened);
    }

    if (
      this.showDirector &&
      typeof this.showDirector.replayToTime === 'function'
    ) {
      this.showDirector.replayToTime(
        clampedTime,
        {
          scriptConfig: flattened
        }
      );
    } else if (this.showDirector && typeof this.showDirector.seek === 'function') {
      this.showDirector.seek(clampedTime);
    }

    if (this.playhead) {
      this.playhead.style.left = (clampedTime * this.pixelsPerSecond) + 'px';
    }

    if (preservePlaying && this.showDirector && typeof this.showDirector.play === 'function') {
      this.setFramePaused(false);
      this.showDirector.play();
    } else if (clampedTime > 0) {
      this.setFramePaused(true);
    } else {
      this.setFramePaused(false);
    }
  }

  scheduleAnchorPreview(time) {
    if (this._anchorPreviewTimer) {
      clearTimeout(this._anchorPreviewTimer);
      this._anchorPreviewTimer = null;
    }
    const wasPlaying = Boolean(this.showDirector?.isPlaying);
    this._anchorPreviewTimer = setTimeout(() => {
      this._anchorPreviewTimer = null;
      this.previewAnchorFrame(
        time,
        {
          preservePlaying: wasPlaying
        }
      );
    }, 45);
  }

  updateAnchorActiveBlocksHighlight(time = this.anchorTime) {
    if (!this.blockDomMap || typeof this.blockDomMap.forEach !== 'function') {
      return;
    }
    const tAnchor = Math.max(0, Number(time) || 0);
    this.blockDomMap.forEach((blockEl, seq) => {
      if (!blockEl || !seq || seq._deleted || seq.type === 'audio' || seq.type === 'droneshow') {
        return;
      }
      const start = seq.time || 0;
      const isFirework = isFireworkLifecycleEvent(seq);
      let span = 0;
      if (isFirework) {
        span = getFireworkLifespan(seq).totalVisualDuration || 0;
      } else if (seq.type === 'group' && Array.isArray(seq.children)) {
        for (let i = 0; i < seq.children.length; i++) {
          const child = seq.children[i];
          if (!child || child._deleted) continue;
          const childStartOffset = child.timeOffset || 0;
          const childSpan = isFireworkLifecycleEvent(child)
            ? (getFireworkLifespan(child).totalVisualDuration || 0)
            : (child.duration || 0);
          span = Math.max(span, childStartOffset + childSpan);
        }
      } else {
        span = seq.duration || 0;
      }
      const isActive = tAnchor >= start - 1e-6 && tAnchor <= start + span + 1e-6;
      if (blockEl.classList && typeof blockEl.classList.toggle === 'function') {
        blockEl.classList.toggle('is-active-at-anchor', isActive);
      }
      if (blockEl.dataset) {
        blockEl.dataset.activeAtAnchor = isActive ? 'true' : 'false';
      }
    });
  }

  triggerJsonImport() {
    if (this.mediaFileInput) {
      this.mediaFileInput.accept = '.json';
      this.mediaFileInput.click();
    }
  }

  seek(time) {
    if (this._replayDebounceTimer) {
      clearTimeout(this._replayDebounceTimer);
      this._replayDebounceTimer = null;
    }
    if (this._anchorPreviewTimer) {
      clearTimeout(this._anchorPreviewTimer);
      this._anchorPreviewTimer = null;
    }
    if (this.isFramePaused) {
      this.setFramePaused(false);
    }
    this.autoScrollEnabled = true;
    this._updateFollowButtonUI();

    this.sequences = this.sequences.filter(s => !s._deleted);
    this.showDirector.loadScript(this.getFlattenedSequences());
    this.showDirector.seek(time);
    this.playhead.style.left = (time * this.pixelsPerSecond) + 'px';
  }

  addSequence(time = this.anchorTime, source = 'toolbar') {
    this.saveHistoryState();
    const newSeq = {
      time: Math.round(time * 10) / 10,
      type: 'sequence',
      pattern: 'sweep-left',
      count: 5,
      duration: 0.1,
      preset: 'crysanthemum'
    };
    this.sequences.push(newSeq);
    this.selectedEvents = [newSeq];
    this.renderTracks();
    this.inspector.show(newSeq);

    // Auto-scroll track container to show the new event
    const scrollPos = time * this.pixelsPerSecond;
    this.trackContainer.scrollLeft = Math.max(0, scrollPos - 100);
    globalEventBus.emit(
      'timeline:sequence-added',
      {
        source,
        time: newSeq.time
      }
    );
  }

  addAudioSequence(time, file) {
    const blobUrl = URL.createObjectURL(file);
    const audio = new Audio(blobUrl);

    audio.addEventListener('loadedmetadata', () => {
      this.saveHistoryState();
      const duration = audio.duration;
      const newSeq = {
        time: Math.round(time * 10) / 10,
        type: 'audio',
        name: file.name,
        duration: duration,
        uiDuration: duration, // start visual duration exactly same as true duration
        sourceDuration: Math.round(duration * 10) / 10,
        audioStartTime: 0,
        audioEndTime: Math.round(duration * 10) / 10,
        url: file.name,
        _blobUrl: blobUrl,
        _file: file,
        beats: [],
        volume: 1.0
      };
      this.sequences.push(newSeq);
      this.selectedEvents = [newSeq];
      this.renderTracks();
      this.inspector.show(newSeq);

      // Auto-scroll track container to show the new event
      const scrollPos = time * this.pixelsPerSecond;
      this.trackContainer.scrollLeft = Math.max(0, scrollPos - 100);

      // Let showDirector know we loaded a new audio file so it can prep playback if needed
      const currentTime = this.showDirector.elapsedTime;
      this.showDirector.loadScript(this.getFlattenedSequences());
      this.showDirector.seek(currentTime);
      globalEventBus.emit(
        'timeline:audio-imported',
        {
          event: newSeq
        }
      );
    });

    audio.addEventListener('error', () => {
      showToast(t('editor.timelinePanel.audioError'), 'error');
    });
  }

  addDroneSequence(time, file) {
    this.processJsonFile(time, file);
  }

  processJsonFile(time, file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const data = JSON.parse(event.target.result);
        if (Array.isArray(data)) {
          this.appendSequenceArray(time, data, file.name);
        } else if (data.droneCount && data.steps) {
          this.processDroneShowData(time, data, file.name);
        } else {
          showToast(t('editor.timelinePanel.invalidShowJson'), 'error');
        }
      } catch (err) {
        showToast(
          t('editor.timelinePanel.readJsonError', { error: err.message }),
          'error'
        );
      }
    };
    reader.readAsText(file);
  }

  processDroneShowData(time, data, fileName) {
    this.saveHistoryState();
    let maxTime = 0;
    data.steps.forEach(step => {
      if (step.time > maxTime) maxTime = step.time;
    });
    const duration = (maxTime / 1000) + 2.0; // 2 seconds buffer

    const parsedSteps = data.steps.map(step => ({
      ...step,
      positions: step.positions.map(p => new THREE.Vector3(p.x, p.y, p.z))
    }));

    const newSeq = {
      time: Math.round(time * 10) / 10,
      type: 'droneshow',
      name: data.name || fileName,
      duration: duration,
      uiDuration: duration,
      droneCount: data.droneCount,
      steps: parsedSteps
    };
    this.sequences.push(newSeq);
    this.selectedEvents = [newSeq];
    this.renderTracks();
    this.inspector.show(newSeq);

    // Auto-scroll track container to show the new event
    const scrollPos = time * this.pixelsPerSecond;
    this.trackContainer.scrollLeft = Math.max(0, scrollPos - 100);

    const currentTime = this.showDirector.elapsedTime;
    this.showDirector.loadScript(this.getFlattenedSequences());
    this.showDirector.seek(currentTime);
    globalEventBus.emit(
      'timeline:json-imported',
      {
        importedCount: 1,
        type: 'droneshow',
        fileName
      }
    );
  }

  appendSequenceArray(time, data, fileName) {
    this.saveHistoryState();
    if (data.length === 0) return;

    // Tìm thời gian nhỏ nhất trong kịch bản import để làm mốc offset
    const minTime = Math.min(...data.map(s => s.time || 0));

    // Thêm các sự kiện mới với thời gian dịch chuyển tương đối
    const newEvents = data.map(s => {
      const clone = JSON.parse(JSON.stringify(s));
      clone.time = Math.round((time + ((clone.time || 0) - minTime)) * 10) / 10;
      return clone;
    });

    this.sequences.push(...newEvents);
    this.selectedEvents = newEvents;
    this.renderTracks();

    if (newEvents.length > 0) {
      this.inspector.show(newEvents[newEvents.length - 1]);
    }

    // Auto-scroll track container to show the newly imported events
    const scrollPos = time * this.pixelsPerSecond;
    this.trackContainer.scrollLeft = Math.max(0, scrollPos - 100);

    const currentTime = this.showDirector.elapsedTime;
    this.showDirector.loadScript(this.getFlattenedSequences());
    this.showDirector.seek(currentTime);
    showToast(
      t('editor.timelinePanel.importSuccess', { filename: fileName }) ||
      `Inserted script "${fileName}" at ${time.toFixed(1)}s`,
      'success'
    );
    globalEventBus.emit(
      'timeline:json-imported',
      {
        importedCount: newEvents.length,
        type: 'sequence',
        fileName
      }
    );
  }

  assignTracks() {
    const audioSequences = this.sequences.filter((s) => !s._deleted && s.type === 'audio');
    const otherSequences = this.sequences.filter((s) => !s._deleted && s.type !== 'audio');

    const audioRowCount = assignGroupAwareRows(
      audioSequences,
      (seq) => {
        const start = seq.time;
        const visualDurationVal = seq.uiDuration !== undefined
          ? seq.uiDuration
          : (seq.duration || 0);
        const visualDuration = Math.max(
          visualDurationVal,
          this.minBlockWidth / this.pixelsPerSecond
        );
        return {
          start,
          end: start + visualDuration + 0.1
        };
      },
      0
    );

    const reservedAudioRows = Math.max(
      1,
      audioRowCount
    );
    this.reservedAudioRows = reservedAudioRows;

    const nonAudioRowCount = assignGroupAwareRows(
      otherSequences,
      (seq) => {
        const start = seq.time;
        let durationVal = seq.duration || 0;
        if (isFireworkLifecycleEvent(seq)) {
          durationVal = getFireworkLifespan(seq).totalVisualDuration;
        } else if (seq.uiDuration !== undefined) {
          durationVal = seq.uiDuration;
        }
        const visualDuration = Math.max(
          durationVal,
          this.minBlockWidth / this.pixelsPerSecond
        );
        return {
          start,
          end: start + visualDuration + 0.1
        };
      },
      reservedAudioRows
    );
    this.nonAudioRowCount = nonAudioRowCount;
  }

  initMarqueeBox() {
    this.marqueeBox = document.createElement('div');
    this.marqueeBox.className = 'timeline-marquee-selection-box';
    this.marqueeBox.style.position = 'absolute';
    this.marqueeBox.style.border = '1.5px dashed #00ffcc';
    this.marqueeBox.style.backgroundColor = 'rgba(0, 255, 204, 0.15)';
    this.marqueeBox.style.borderRadius = '2px';
    this.marqueeBox.style.boxShadow = '0 0 8px rgba(0, 255, 204, 0.4)';
    this.marqueeBox.style.pointerEvents = 'none';
    this.marqueeBox.style.zIndex = '999';
    this.marqueeBox.style.display = 'none';
  }

  renderTracks() {
    if (this.audioTracksArea) {
      this.audioTracksArea.innerHTML = '';
    }
    this.tracksArea.innerHTML = '';
    this.blockDomMap.clear();
    this.assignTracks();

    const rowPitch = this.rowHeight + 5;
    const audioLaneHeight = (this.reservedAudioRows || 1) * rowPitch + 3;
    const tracksHeight = Math.max(
      1000,
      ((this.nonAudioRowCount || 0) + 4) * rowPitch
    );
    if (this.audioTracksArea) {
      this.audioTracksArea.style.height = `${audioLaneHeight}px`;
    }
    this.tracksArea.style.height = `${tracksHeight}px`;
    const totalContentHeight = 20 + audioLaneHeight + tracksHeight;
    if (this.anchorHead) {
      this.anchorHead.style.height = `${totalContentHeight}px`;
    }
    if (this.playhead) {
      this.playhead.style.height = `${totalContentHeight}px`;
    }

    // Clean up selectedEvents to remove any deleted or missing sequences
    this.selectedEvents = this.selectedEvents.filter(s => !s._deleted && this.sequences.includes(s));

    const selectedGroupIds = new Set(
      this.selectedEvents
        .filter((s) => s && s.groupId)
        .map((s) => s.groupId)
    );

    this.sequences.filter(s => !s._deleted).forEach(seq => {
      const block = document.createElement('div');
      this.blockDomMap.set(seq, block);
      block.className = `timeline-event-block timeline-block-${seq.type}`;
      block.dataset.eventType = seq.type;
      block.dataset.selected = this.selectedEvents.includes(seq)
        ? 'true'
        : 'false';
      if (seq.groupId) {
        block.dataset.groupId = seq.groupId;
        if (block.classList && typeof block.classList.add === 'function') {
          block.classList.add('timeline-block-grouped');
          if (
            !this.selectedEvents.includes(seq) &&
            selectedGroupIds.has(seq.groupId)
          ) {
            block.classList.add('timeline-block-group-sibling');
          }
        }
        if (typeof block.style.setProperty === 'function') {
          block.style.setProperty(
            '--group-accent',
            resolveGroupColor(seq.groupColor)
          );
        }
      }
      const startX = seq.time * this.pixelsPerSecond;
      const isFirework = isFireworkLifecycleEvent(seq);
      const lifespan = isFirework ? getFireworkLifespan(seq) : null;
      const visualDurationVal = isFirework
        ? lifespan.totalVisualDuration
        : (seq.uiDuration !== undefined ? seq.uiDuration : (seq.duration || 0));
      const width = Math.max(visualDurationVal * this.pixelsPerSecond, this.minBlockWidth);
      const row = seq._trackRow || 0;
      const isAudioTrack = seq.type === 'audio';
      const displayRow = isAudioTrack
        ? row
        : Math.max(0, row - (this.reservedAudioRows || 1));

      block.style.position = 'absolute';
      block.style.left = startX + 'px';
      block.style.top = (displayRow * (this.rowHeight + 5) + 5) + 'px';
      block.style.width = width + 'px';
      block.style.height = this.rowHeight + 'px';
      block.style.borderRadius = '3px';
      block.style.cursor = 'grab';
      block.style.boxSizing = 'border-box';
      block.style.border = this.inspector.selectedEvent === seq
        ? '2px solid white'
        : (this.selectedEvents.includes(seq)
            ? '2px solid #00ffcc'
            : '1px solid rgba(0,0,0,0.5)');
      if (seq.groupId) {
        block.style.borderLeft = `4px solid ${resolveGroupColor(seq.groupColor)}`;
      }
      block.style.display = 'flex';
      block.style.alignItems = isFirework ? 'stretch' : 'center';
      block.style.padding = isFirework ? '0' : '0 4px';
      block.style.fontSize = '9px';
      block.style.lineHeight = '1';
      block.style.overflow = 'hidden';
      block.style.whiteSpace = 'nowrap';
      block.style.userSelect = 'none';

      let burstWidth = width;
      let textSpan = null;
      if (isFirework) {
        block.dataset.hasLifespanPhases = 'true';
        let themeGradient = 'linear-gradient(90deg, #1565c0, #03a9f4)';
        let themeFadeColor = 'rgba(3, 169, 244, ';
        if (seq.type === 'cometsequence') {
          themeGradient = 'linear-gradient(90deg, #d84315, #ff9800)';
          themeFadeColor = 'rgba(255, 152, 0, ';
        } else if (seq.type === 'finale') {
          themeGradient = 'linear-gradient(90deg, #c2185b, #e91e63)';
          themeFadeColor = 'rgba(233, 30, 99, ';
        }

        const label = t(
          'editor.timelinePanel.eventBlock',
          {
            preset: seq.preset || seq.pattern,
            count: seq.count || 1
          }
        );
        block.title = `${label} | Launch: ${seq.time.toFixed(1)}s | Burst Window: ${lifespan.burstStartTime.toFixed(1)}s - ${lifespan.burstEndTime.toFixed(1)}s (${lifespan.burstDuration.toFixed(1)}s) | Burnout: ${lifespan.totalEndTime.toFixed(1)}s`;

        // Phase 1: Ascent / Bay lên
        if (lifespan.liftTime > 0) {
          const liftWidth = lifespan.liftTime * this.pixelsPerSecond;
          const liftPhase = document.createElement('div');
          liftPhase.className = 'timeline-block-phase timeline-phase-lift';
          liftPhase.style.width = liftWidth + 'px';
          liftPhase.style.height = '100%';
          liftPhase.style.flexShrink = '0';
          liftPhase.style.boxSizing = 'border-box';
          liftPhase.style.position = 'relative';
          liftPhase.style.display = 'flex';
          liftPhase.style.alignItems = 'center';
          liftPhase.style.padding = '0 4px';
          liftPhase.style.borderRight = '1px dashed rgba(255, 255, 255, 0.45)';
          liftPhase.style.backgroundColor = 'rgba(2, 136, 209, 0.15)';
          liftPhase.style.backgroundImage = 'repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.04) 4px, rgba(255, 255, 255, 0.08) 4px, rgba(255, 255, 255, 0.08) 8px)';
          liftPhase.style.pointerEvents = 'none';

          if (liftWidth >= 34) {
            const liftText = document.createElement('span');
            liftText.style.fontSize = '9px';
            liftText.style.color = 'rgba(255, 255, 255, 0.65)';
            liftText.style.pointerEvents = 'none';
            liftText.textContent = `${lifespan.liftTime}s`;
            liftPhase.appendChild(liftText);
          }
          block.appendChild(liftPhase);
        }

        // Phase 2: Burst Window / Khoảng bùng nổ
        burstWidth = Math.max(16, lifespan.burstDuration * this.pixelsPerSecond);
        const burstPhase = document.createElement('div');
        burstPhase.className = 'timeline-block-phase timeline-phase-burst';
        burstPhase.style.width = burstWidth + 'px';
        burstPhase.style.height = '100%';
        burstPhase.style.flexShrink = '0';
        burstPhase.style.boxSizing = 'border-box';
        burstPhase.style.position = 'relative';
        burstPhase.style.display = 'flex';
        burstPhase.style.alignItems = 'center';
        burstPhase.style.padding = '0 6px';
        burstPhase.style.background = themeGradient;
        burstPhase.style.boxShadow = 'inset 0 0 6px rgba(255, 255, 255, 0.25)';
        burstPhase.style.pointerEvents = 'none';

        const burstText = document.createElement('span');
        burstText.style.pointerEvents = 'none';
        burstText.style.fontWeight = '500';
        burstText.style.color = '#ffffff';
        burstText.style.whiteSpace = 'nowrap';
        burstText.style.overflow = 'hidden';
        burstText.style.textOverflow = 'ellipsis';
        burstText.textContent = label;
        burstPhase.appendChild(burstText);
        block.appendChild(burstPhase);

        // Phase 3: Fadeout / Tàn dần
        if (lifespan.fadeoutDuration > 0) {
          const fadeWidth = lifespan.fadeoutDuration * this.pixelsPerSecond;
          const fadePhase = document.createElement('div');
          fadePhase.className = 'timeline-block-phase timeline-phase-fadeout';
          fadePhase.style.width = fadeWidth + 'px';
          fadePhase.style.height = '100%';
          fadePhase.style.flexShrink = '0';
          fadePhase.style.boxSizing = 'border-box';
          fadePhase.style.position = 'relative';
          fadePhase.style.display = 'flex';
          fadePhase.style.alignItems = 'center';
          fadePhase.style.padding = '0 4px';
          fadePhase.style.background = `linear-gradient(90deg, ${themeFadeColor}0.5) 0%, ${themeFadeColor}0.15) 60%, ${themeFadeColor}0.0) 100%)`;
          fadePhase.style.pointerEvents = 'none';

          if (fadeWidth >= 30) {
            const fadeText = document.createElement('span');
            fadeText.style.fontSize = '9px';
            fadeText.style.color = 'rgba(255, 255, 255, 0.5)';
            fadeText.style.pointerEvents = 'none';
            fadeText.textContent = `${lifespan.fadeoutDuration}s`;
            fadePhase.appendChild(fadeText);
          }
          block.appendChild(fadePhase);
        }
      } else {
        if (seq.type === 'group') {
          const getBlockColor = (type) => {
            if (type === 'cometsequence') {
              return '#d84315';
            }
            if (type === 'finale') {
              return '#c2185b';
            }
            if (type === 'audio') {
              return '#673ab7';
            }
            if (type === 'droneshow') {
              return '#00b4db';
            }
            return '#1565c0';
          };
          const childColors = (seq.children || []).map((child) => {
            return getBlockColor(child.type);
          });
          const uniqueColors = [...new Set(childColors)];
          if (uniqueColors.length > 1) {
            block.style.background = `linear-gradient(90deg, ${uniqueColors.join(', ')})`;
          } else if (uniqueColors.length === 1) {
            block.style.background = `linear-gradient(90deg, ${uniqueColors[0]}, ${uniqueColors[0]})`;
          } else {
            block.style.background = 'linear-gradient(90deg, #555, #777)';
          }
        } else if (seq.type === 'audio') {
          block.style.background = 'linear-gradient(90deg, #673ab7, #9c27b0)';
        } else if (seq.type === 'droneshow') {
          block.style.background = 'linear-gradient(90deg, #00b4db, #0083b0)';
        } else {
          block.style.background = 'linear-gradient(90deg, #1565c0, #03a9f4)';
        }

        textSpan = document.createElement('span');
        textSpan.style.pointerEvents = 'none';

        if (seq.type === 'group') {
          textSpan.textContent = seq.name || t('editor.timelinePanel.groupBlockName') || 'Event Group';
        } else if (seq.type === 'audio') {
          textSpan.textContent = t(
            'editor.timelinePanel.audioBlock',
            {
              name: seq.name || seq.url || 'Audio'
            }
          );
        } else if (seq.type === 'droneshow') {
          textSpan.textContent = t(
            'editor.timelinePanel.droneBlock',
            {
              name: seq.name || 'Drone Show',
              count: seq.droneCount
            }
          );
        }
        block.appendChild(textSpan);
      }

      // Render audio waveform behind the text label
      if (seq.type === 'audio') {
        textSpan.style.position = 'relative';
        textSpan.style.zIndex = '2';

        const canvas = document.createElement('canvas');
        canvas.style.position = 'absolute';
        canvas.style.left = '0';
        canvas.style.top = '0';
        canvas.style.width = '100%';
        canvas.style.height = '100%';
        canvas.style.pointerEvents = 'none';
        canvas.style.opacity = '0.55';
        canvas.style.zIndex = '1';
        block.appendChild(canvas);

        const renderWave = (peaks) => {
          const {
            sourceDuration,
            audioStartTime,
            audioEndTime
          } = resolveAudioTrim(seq);
          const safeSource = sourceDuration > 0 ? sourceDuration : 1;
          WaveformGenerator.renderWaveform(
            canvas,
            peaks,
            {
              width,
              height: this.rowHeight,
              color: 'rgba(255, 255, 255, 0.75)',
              startRatio: audioStartTime / safeSource,
              endRatio: audioEndTime / safeSource
            }
          );
        };

        let normalizedPeaks = null;
        if (seq._waveformPeaks) {
          if (
            seq._waveformPeaks instanceof Float32Array ||
            Array.isArray(seq._waveformPeaks)
          ) {
            normalizedPeaks = seq._waveformPeaks;
          } else if (typeof seq._waveformPeaks === 'object') {
            const keys = Object.keys(seq._waveformPeaks);
            if (keys.length > 0 && !isNaN(Number(keys[0]))) {
              const len = keys.length;
              const arr = new Float32Array(len);
              for (let i = 0; i < len; i++) {
                arr[i] = seq._waveformPeaks[i] !== undefined
                  ? seq._waveformPeaks[i]
                  : (seq._waveformPeaks[String(i)] || 0);
              }
              seq._waveformPeaks = arr;
              normalizedPeaks = arr;
            }
          }
        }

        if (normalizedPeaks && normalizedPeaks.length > 0) {
          renderWave(normalizedPeaks);
        } else {
          const audioSrc = seq._blobUrl ||
            seq._file ||
            (seq.url ? (seq.url.startsWith('/') || seq.url.startsWith('http') ? seq.url : `/${seq.url}`) : null);

          if (audioSrc && !seq._waveformPromise) {
            seq._waveformPromise = WaveformGenerator.getPeaks(audioSrc)
              .then((peaks) => {
                seq._waveformPeaks = peaks;
                delete seq._waveformPromise;
                if (typeof this.updateAudioStateCache === 'function') {
                  this.updateAudioStateCache();
                }
                this.renderTracks();
              })
              .catch((err) => {
                delete seq._waveformPromise;
                console.warn('Could not generate waveform:', err);
              });
          }
        }
      }

      // Render yellow dots for beats if it's an audio block
      if (seq.type === 'audio' && seq.beats) {
        const visibleBeats = getVisibleAudioBeats(seq);
        visibleBeats.forEach(({ sourceTime: beatTime, offsetTime }) => {
          const beatX = offsetTime * this.pixelsPerSecond;
          if (beatX >= 0 && beatX <= width) {
            const dot = document.createElement('div');
            dot.style.position = 'absolute';
            dot.style.left = beatX + 'px';
            dot.style.top = '50%';
            dot.style.transform = 'translate(-50%, -50%)';
            dot.style.width = '8px';
            dot.style.height = '8px';
            dot.style.borderRadius = '50%';
            dot.style.backgroundColor = '#ffd700';
            dot.style.border = '1px solid rgba(0,0,0,0.5)';
            dot.style.cursor = 'pointer';
            dot.style.zIndex = '3';
            const beatTooltipTpl =
              t('editor.timelinePanel.beatDotTooltip') ||
              'Beat: {time}s - Press V to delete';
            dot.title = beatTooltipTpl.replace(
              '{time}',
              beatTime.toFixed(2)
            );

            dot.addEventListener(
              'dblclick',
              (e) => {
                e.stopPropagation();
                this.saveHistoryState();
                seq.beats = seq.beats.filter(
                  (b) => {
                    return b !== beatTime;
                  }
                );
                this.renderTracks();
                this.inspector.render();
                globalEventBus.emit(
                  'audio:beat-deleted',
                  {
                    beatTime,
                    beatCount: seq.beats.length,
                    source: 'dblclick',
                    audioEvent: seq
                  }
                );
              }
            );

            dot.addEventListener(
              'mousedown',
              (e) => {
                e.stopPropagation();
                this.setAnchorTime(
                  seq.time + offsetTime,
                  true,
                  'beat_dot'
                );
                this.selectedEvents = [seq];
                this.inspector.show(seq);
                this.renderTracks();
                this.emitSelectionChanged();
              }
            );

            block.appendChild(dot);
          }
        });
      }


      block.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        this.saveHistoryState();

        const isCtrlOrShift = e.ctrlKey || e.shiftKey;

        if (isCtrlOrShift) {
          this.isPotentialMarquee = true;
          this.isMarqueeSelecting = false;
          this.marqueeStartClientX = e.clientX;
          this.marqueeStartClientY = e.clientY;
          const rect = this.tracksArea.getBoundingClientRect();
          this.marqueeStartX = e.clientX - rect.left;
          this.marqueeStartY = e.clientY - rect.top;
          this.marqueeIsAdditive = true;
          this.marqueeInitialSelected = [...this.selectedEvents];
          this.ctrlClickedSeq = seq;

          if (this.selectedEvents.includes(seq)) {
            // Remove from selected list
            this.selectedEvents = this.selectedEvents.filter(s => s !== seq);
            if (this.selectedEvents.length > 0) {
              const newPrimary = this.selectedEvents[this.selectedEvents.length - 1];
              this.inspector.show(newPrimary, this.selectedEvents);
            } else {
              this.inspector.hide();
            }
          } else {
            // Add to selected list
            this.selectedEvents.push(seq);
            this.inspector.show(seq, this.selectedEvents);
          }
          this.renderTracks();
          this.emitSelectionChanged();
          return;
        }

        const now = Date.now();
        const isRapidDoubleClick = Boolean(
          seq.groupId &&
          this._lastGroupClick &&
          this._lastGroupClick.seq === seq &&
          (now - this._lastGroupClick.time) < editorConfig.timeline.doubleClickMs
        );

        if (isRapidDoubleClick) {
          this._lastGroupClick = null;
          this.selectedEvents = [seq];
          this.emitSelectionChanged();
        } else {
          this._lastGroupClick = seq.groupId
            ? { seq, time: now }
            : null;
          // If clicked event is not already selected, select its whole group (if grouped) or just this event.
          // If it IS already selected, keep selection (allows dragging whole group OR dragging a double-click-isolated block).
          if (!this.selectedEvents.includes(seq)) {
            if (seq.groupId) {
              this.selectedEvents = getGroupMembers(
                this.sequences,
                seq.groupId
              );
            } else {
              this.selectedEvents = [seq];
            }
            this.emitSelectionChanged();
          }
        }
        this.inspector.show(
          seq,
          this.selectedEvents
        );

        this.isDragging = true;
        this.draggedEvent = seq;

        // Save initial positions of all currently selected events so we can drag them together
        this.selectedEvents.forEach(s => {
          s.initialTime = s.time;
        });

        this.dragOffsetX = e.clientX - block.getBoundingClientRect().left;
        this.renderTracks(); // to update border
        block.style.cursor = 'grabbing';
      });

      block.addEventListener('dblclick', (e) => {
        if (e.button !== 0 || !seq.groupId) {
          return;
        }
        e.stopPropagation();
        this._lastGroupClick = null;
        this.selectedEvents = [seq];
        this.inspector.show(
          seq,
          this.selectedEvents
        );
        this.renderTracks();
        this.emitSelectionChanged();
      });

      if (seq.type === 'audio') {
        const leftTrimHandle = document.createElement('div');
        leftTrimHandle.className = 'timeline-block-resize-handle timeline-block-resize-handle-left';
        if (!leftTrimHandle.dataset) {
          leftTrimHandle.dataset = {};
        }
        leftTrimHandle.dataset.role = 'resize-handle-left';
        leftTrimHandle.style.position = 'absolute';
        leftTrimHandle.style.left = '0';
        leftTrimHandle.style.top = '0';
        leftTrimHandle.style.bottom = '0';
        leftTrimHandle.style.width = '8px';
        leftTrimHandle.style.cursor = 'ew-resize';
        leftTrimHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.25)';
        leftTrimHandle.style.zIndex = '10';
        leftTrimHandle.title =
          t('editor.timelinePanel.trimAudioLeftTooltip') ||
          'Drag to trim audio start';

        leftTrimHandle.addEventListener('mousedown', (e) => {
          e.stopPropagation();
          this.inspector.show(seq);
          this.saveHistoryState();
          this.renderTracks();
          this.isResizing = true;
          this.resizeSide = 'left';
          this.resizedEvent = seq;
          this.resizeOffsetX = e.clientX;
          const trimInfo = resolveAudioTrim(seq);
          this.initialDuration = trimInfo.duration;
          this.initialAudioTrimState = {
            time: seq.time,
            ...trimInfo
          };
          this.isStretchingSelection = false;
        });

        leftTrimHandle.addEventListener('mouseenter', () => {
          leftTrimHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.55)';
        });
        leftTrimHandle.addEventListener('mouseleave', () => {
          leftTrimHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.25)';
        });

        block.appendChild(leftTrimHandle);
      }

      const resizeHandle = document.createElement('div');
      resizeHandle.className = 'timeline-block-resize-handle';
      if (!resizeHandle.dataset) {
        resizeHandle.dataset = {};
      }
      resizeHandle.dataset.role = 'resize-handle';
      resizeHandle.style.position = 'absolute';
      if (isFirework) {
        const handleLeft = (lifespan.liftTime * this.pixelsPerSecond) + burstWidth - 4;
        resizeHandle.style.left = handleLeft + 'px';
        resizeHandle.style.right = 'auto';
        resizeHandle.title = `Drag to resize burst duration (${lifespan.burstDuration}s). Hold Alt to stretch spacing.`;
      } else {
        resizeHandle.style.right = '0';
        resizeHandle.style.left = 'auto';
        resizeHandle.title = seq.type === 'audio'
          ? (t('editor.timelinePanel.trimAudioRightTooltip') || 'Drag to trim audio end')
          : (
            t('editor.timelinePanel.resizeHandleTooltip') ||
            'Drag to resize duration. Hold Alt to stretch spacing between selected blocks.'
          );
      }
      resizeHandle.style.top = '0';
      resizeHandle.style.bottom = '0';
      resizeHandle.style.width = '8px';
      resizeHandle.style.cursor = 'ew-resize';
      resizeHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.2)';
      resizeHandle.style.zIndex = '10';

      resizeHandle.addEventListener('mousedown', (e) => {
        e.stopPropagation();
        this.inspector.show(seq);
        this.saveHistoryState();
        this.renderTracks();
        this.isResizing = true;
        this.resizeSide = 'right';
        this.resizedEvent = seq;
        this.resizeOffsetX = e.clientX;
        if (seq.type === 'audio') {
          const trimInfo = resolveAudioTrim(seq);
          this.initialDuration = trimInfo.duration;
          this.initialAudioTrimState = {
            time: seq.time,
            ...trimInfo
          };
        } else {
          this.initialDuration = seq.uiDuration !== undefined
            ? seq.uiDuration
            : (seq.duration || 0);
          this.initialAudioTrimState = null;
        }

        if (
          e.altKey &&
          this.selectedEvents &&
          this.selectedEvents.length >= 2
        ) {
          this.isStretchingSelection = true;
          this.initSelectionStretch(seq);
        } else {
          this.isStretchingSelection = false;
        }
      });

      resizeHandle.addEventListener('mouseenter', () => {
        resizeHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.5)';
      });
      resizeHandle.addEventListener('mouseleave', () => {
        resizeHandle.style.backgroundColor = 'rgba(255, 255, 255, 0.2)';
      });

      block.appendChild(resizeHandle);

      block.addEventListener(
        'contextmenu',
        (e) => {
          if (
            this.selectedEvents &&
            this.selectedEvents.includes(seq)
          ) {
            e.preventDefault();
            e.stopPropagation();
            this.contextMenu.show(
              e.clientX,
              e.clientY,
              {
                targetType: 'block',
                targetEvent: seq,
                selectedEvents: this.selectedEvents,
                timelineEditor: this
              }
            );
          }
        }
      );

      if (seq.type === 'audio' && this.audioTracksArea) {
        this.audioTracksArea.appendChild(block);
      } else {
        this.tracksArea.appendChild(block);
      }
    });

    if (!this.marqueeBox) {
      this.initMarqueeBox();
    }
    this.tracksArea.appendChild(this.marqueeBox);
    this.updateAnchorActiveBlocksHighlight(this.anchorTime);
  }

  onDrag(e) {
    if (this.isPotentialMarquee) {
      const dist = Math.hypot(
        e.clientX - this.marqueeStartClientX,
        e.clientY - this.marqueeStartClientY
      );
      if (dist >= 4) {
        this.isMarqueeSelecting = true;
        this.isDragging = false;
        this.draggedEvent = null;
        if (this.marqueeBox) {
          this.marqueeBox.style.display = 'block';
        }
        document.body.style.userSelect = 'none';
      }
    }

    if (this.isMarqueeSelecting) {
      const rect = this.tracksArea.getBoundingClientRect();
      const currentX = e.clientX - rect.left;
      const currentY = e.clientY - rect.top;

      const boxLeft = Math.min(this.marqueeStartX, currentX);
      const boxTop = Math.min(this.marqueeStartY, currentY);
      const boxWidth = Math.abs(currentX - this.marqueeStartX);
      const boxHeight = Math.abs(currentY - this.marqueeStartY);
      const boxRight = boxLeft + boxWidth;
      const boxBottom = boxTop + boxHeight;

      if (this.marqueeBox) {
        this.marqueeBox.style.left = `${boxLeft}px`;
        this.marqueeBox.style.top = `${boxTop}px`;
        this.marqueeBox.style.width = `${boxWidth}px`;
        this.marqueeBox.style.height = `${boxHeight}px`;
      }

      const newlySelected = [];
      this.sequences.filter(s => !s._deleted).forEach((seq) => {
        if (seq.type === 'audio') {
          const domBlock = this.blockDomMap.get(seq);
          const keepSelected = this.marqueeIsAdditive &&
            this.marqueeInitialSelected.includes(seq);
          if (keepSelected) {
            newlySelected.push(seq);
          }
          if (domBlock) {
            domBlock.style.border = keepSelected
              ? '2px solid #00ffcc'
              : '1px solid rgba(0,0,0,0.5)';
          }
          return;
        }
        const startX = seq.time * this.pixelsPerSecond;
        const visualDur = isFireworkLifecycleEvent(seq)
          ? getFireworkLifespan(seq).totalVisualDuration
          : (seq.uiDuration !== undefined
              ? seq.uiDuration
              : (seq.duration || 0));
        const blockWidth = Math.max(
          visualDur * this.pixelsPerSecond,
          this.minBlockWidth
        );
        const row = seq._trackRow || 0;
        const visualRow = Math.max(0, row - (this.reservedAudioRows || 1));
        const blockLeft = startX;
        const blockRight = startX + blockWidth;
        const blockTop = visualRow * (this.rowHeight + 5) + 5;
        const blockBottom = blockTop + this.rowHeight;

        const intersects = (
          blockLeft < boxRight &&
          blockRight > boxLeft &&
          blockTop < boxBottom &&
          blockBottom > boxTop
        );

        const shouldBeSelected = intersects || (
          this.marqueeIsAdditive &&
          this.marqueeInitialSelected.includes(seq)
        );
        if (shouldBeSelected) {
          newlySelected.push(seq);
        }

        const domBlock = this.blockDomMap.get(seq);
        if (domBlock) {
          domBlock.style.border = shouldBeSelected
            ? '2px solid #00ffcc'
            : (this.inspector.selectedEvent === seq
                ? '2px solid white'
                : '1px solid rgba(0,0,0,0.5)');
        }
      });

      this.selectedEvents = newlySelected;
      return;
    }

    if (this.isResizing && this.resizedEvent) {
      const dx = e.clientX - this.resizeOffsetX;
      const dTime = dx / this.pixelsPerSecond;

      if (
        this.isStretchingSelection &&
        this.selectedEvents &&
        this.selectedEvents.length >= 2
      ) {
        this.updateSelectionStretch(dTime);
        return;
      }

      if (
        this.resizedEvent.type === 'audio' &&
        this.initialAudioTrimState
      ) {
        const prevTime = this.resizedEvent.time;
        const prevStart = this.resizedEvent.audioStartTime;
        const prevEnd = this.resizedEvent.audioEndTime;
        if (this.resizeSide === 'left') {
          trimAudioLeft(
            this.resizedEvent,
            dTime,
            this.initialAudioTrimState
          );
        } else {
          trimAudioRight(
            this.resizedEvent,
            dTime,
            this.initialAudioTrimState
          );
        }
        if (
          this.resizedEvent.time !== prevTime ||
          this.resizedEvent.audioStartTime !== prevStart ||
          this.resizedEvent.audioEndTime !== prevEnd
        ) {
          this.renderTracks();
          if (this.showDirector) {
            this.showDirector.seek(this.showDirector.elapsedTime);
          }
          if (
            this.inspector &&
            this.inspector.selectedEvent &&
            this.selectedEvents.includes(this.resizedEvent)
          ) {
            this.inspector.updateValues();
          }
        }
        return;
      }

      let newDuration = Math.max(0.1, this.initialDuration + dTime);
      newDuration = Math.round(newDuration * 10) / 10; // Snap to 0.1s

      const currentDur = this.resizedEvent.uiDuration !== undefined
        ? this.resizedEvent.uiDuration
        : (this.resizedEvent.duration || 0);

      if (currentDur !== newDuration) {
        this.resizedEvent.duration = newDuration;
        this.resizedEvent.uiDuration = newDuration;
        this.renderTracks();
        if (
          this.inspector &&
          this.inspector.selectedEvent &&
          this.selectedEvents.includes(this.resizedEvent)
        ) {
          this.inspector.updateValues();
        }
      }
      return;
    }

    if (!this.isDragging || !this.draggedEvent) return;
    const newX =
      e.clientX -
      this.tracksArea.getBoundingClientRect().left -
      this.dragOffsetX;
    let newTime = Math.max(
      0,
      newX / this.pixelsPerSecond
    );

    // Snap to beat points if close, otherwise fallback to 0.1s grid
    const absoluteBeatTimes = [];
    this.sequences.forEach((s) => {
      if (
        !s._deleted &&
        s.type === 'audio' &&
        s !== this.draggedEvent &&
        s.beats
      ) {
        getVisibleAudioBeats(s).forEach(({ offsetTime }) => {
          absoluteBeatTimes.push(
            s.time + offsetTime
          );
        });
      }
    });

    const snapThresholdSec = 0.15;
    let closestTargetTime = null;
    let minDiff = Infinity;

    const isFirework = isFireworkLifecycleEvent(this.draggedEvent);
    const liftTime = isFirework
      ? getFireworkLifespan(this.draggedEvent).liftTime
      : 0;

    absoluteBeatTimes.forEach((beatTime) => {
      // 1. Snap launch to beat: seq.time = beatTime
      const diffLaunch = Math.abs(newTime - beatTime);
      if (diffLaunch < minDiff && diffLaunch <= snapThresholdSec) {
        minDiff = diffLaunch;
        closestTargetTime = beatTime;
      }
      // 2. Snap burst start to beat: seq.time + liftTime = beatTime => seq.time = beatTime - liftTime
      if (liftTime > 0) {
        const targetLaunchForBurst = Math.max(0, beatTime - liftTime);
        const diffBurst = Math.abs(newTime - targetLaunchForBurst);
        if (diffBurst < minDiff && diffBurst <= snapThresholdSec) {
          minDiff = diffBurst;
          closestTargetTime = targetLaunchForBurst;
        }
      }
    });

    if (closestTargetTime !== null) {
      newTime = Math.round(closestTargetTime * 100) / 100;
    } else {
      newTime = Math.round(newTime * 10) / 10;
    }

    let dTime =
      newTime -
      (this.draggedEvent.initialTime !== undefined
        ? this.draggedEvent.initialTime
        : this.draggedEvent.time);

    // Clamp dTime so no selected event goes below time 0
    if (this.selectedEvents && this.selectedEvents.length > 0) {
      const minInitialTime = Math.min(...this.selectedEvents.map(s => s.initialTime !== undefined ? s.initialTime : s.time));
      if (minInitialTime + dTime < 0) {
        dTime = -minInitialTime;
      }
    }

    let changed = false;
    this.selectedEvents.forEach(s => {
      const initT = s.initialTime !== undefined ? s.initialTime : s.time;
      const targetTime = Math.round((initT + dTime) * 10) / 10;
      if (s.time !== targetTime) {
        s.time = targetTime;
        changed = true;
      }
    });

    if (changed) {
      this.renderTracks();
      if (this.inspector.selectedEvent && this.selectedEvents.includes(this.inspector.selectedEvent)) {
        this.inspector.updateValues();
      }
    }
  }

  onDragEnd(e) {
    if (this.isMarqueeSelecting || this.isPotentialMarquee) {
      if (this.marqueeBox) {
        this.marqueeBox.style.display = 'none';
      }
      document.body.style.userSelect = '';

      const didMarqueeDrag = this.isMarqueeSelecting;
      this.isMarqueeSelecting = false;
      this.isPotentialMarquee = false;

      if (didMarqueeDrag) {
        if (this.selectedEvents.length > 0) {
          this.inspector.show(
            this.selectedEvents[this.selectedEvents.length - 1],
            this.selectedEvents
          );
        } else {
          this.inspector.hide();
        }
        this.renderTracks();
        this.emitSelectionChanged();
      } else if (!this.marqueeIsAdditive && !this.ctrlClickedSeq) {
        // Simple click on empty space without moving: deselect all
        this.selectedEvents = [];
        this.inspector.hide();
        this.renderTracks();
        this.emitSelectionChanged();
      }
      this.ctrlClickedSeq = null;
    }

    const wasDragging = this.isDragging && this.draggedEvent;
    const draggedEvent = this.draggedEvent;
    const hasMovedBlock = Boolean(
      wasDragging &&
      (
        (
          this.selectedEvents &&
          this.selectedEvents.some(
            (s) => s.initialTime !== undefined && Math.abs(s.time - s.initialTime) > 1e-4
          )
        ) ||
        (
          draggedEvent.initialTime !== undefined &&
          Math.abs(draggedEvent.time - draggedEvent.initialTime) > 1e-4
        )
      )
    );

    const wasResizing = this.isResizing && this.resizedEvent;
    const wasStretching = this.isStretchingSelection;
    const resizedEvent = this.resizedEvent;
    const resizedDuration = resizedEvent
      ? (
        resizedEvent.uiDuration !== undefined
          ? resizedEvent.uiDuration
          : (resizedEvent.duration || 0)
      )
      : 0;
    const hasResizedBlock = Boolean(
      wasResizing &&
      this.initialDuration !== undefined &&
      Math.abs(resizedDuration - this.initialDuration) > 1e-4
    );

    this.isDragging = false;
    this.draggedEvent = null;
    this.isResizing = false;
    this.resizeSide = null;
    this.resizedEvent = null;
    this.initialAudioTrimState = null;
    this.isStretchingSelection = false;
    if (this.selectedEvents) {
      this.selectedEvents.forEach((s) => {
        delete s.initialTime;
        delete s._stretchInitialTime;
      });
    }

    if (wasStretching) {
      this.setSaveStatus('unsaved');
      this.emitSelectionChanged();
      this.renderTracks();
    }

    if (hasMovedBlock) {
      globalEventBus.emit(
        'timeline:block-moved',
        {
          event: draggedEvent,
          time: draggedEvent.time,
          selectedCount: this.selectedEvents ? this.selectedEvents.length : 0
        }
      );
    }

    if (hasResizedBlock) {
      if (resizedEvent && resizedEvent.type === 'audio' && this.showDirector) {
        this.showDirector.seek(this.showDirector.elapsedTime);
      }
      globalEventBus.emit(
        'timeline:block-resized',
        {
          event: resizedEvent,
          duration: resizedDuration
        }
      );
    }
  }

  updatePlayhead() {
    if (this.visible && this.showDirector) {
      const time = this.showDirector.elapsedTime;
      const x = time * this.pixelsPerSecond;
      this.playhead.style.left = x + 'px';

      // Auto-scroll only during playback without layout thrashing
      if (this.autoScrollEnabled && this.showDirector.isPlaying) {
        const containerWidth = this.trackContainer.clientWidth || 800;
        const scrollLeft = this.trackContainer.scrollLeft;
        if (x > scrollLeft + containerWidth - 100) {
          this.trackContainer.scrollLeft = x - containerWidth + 100;
        } else if (x < scrollLeft) {
          this.trackContainer.scrollLeft = Math.max(0, x - 100);
        }
      }
    }
    requestAnimationFrame(this.updateLoop);
  }

  revokeAudioBlobUrls() {
    if (
      Array.isArray(this.activeAudioBlobUrls) &&
      typeof URL !== 'undefined' &&
      typeof URL.revokeObjectURL === 'function'
    ) {
      this.activeAudioBlobUrls.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch (err) {
          // Ignore revoke errors
        }
      });
    }
    this.activeAudioBlobUrls = [];
  }

  async loadShowFromFileData(fileData, options = {}) {
    if (!fileData) {
      return false;
    }

    const {
      filePath = null,
      content,
      filename,
      companionAudios = null
    } = fileData;

    const data = typeof content === 'string'
      ? JSON.parse(content)
      : content;
    if (!Array.isArray(data)) {
      throw new Error(
        t('editor.filePanel.alertInvalidJson') ||
        'Invalid show script JSON format'
      );
    }

    if (
      !options.skipConfirm &&
      this.sequences.length > 0
    ) {
      const confirmed = await customConfirm(
        t('editor.timelinePanel.importConfirm')
      );
      if (!confirmed) {
        return false;
      }
    }

    this.revokeAudioBlobUrls();

    if (companionAudios) {
      const blobUrlCache = {};
      const attachAudio = (list) => {
        list.forEach((item) => {
          if (item.type === 'audio') {
            const audioName = (item.url || item.name || '').split(/[\\/]/).pop();
            const match = companionAudios[audioName] ||
              companionAudios[item.url] ||
              companionAudios[item.name];
            if (match && match.buffer) {
              const cacheKey = audioName || item.url || item.name;
              if (!blobUrlCache[cacheKey]) {
                const blob = new Blob(
                  [match.buffer],
                  {
                    type: match.mimeType || 'audio/mpeg'
                  }
                );
                const objectUrl = URL.createObjectURL(blob);
                blobUrlCache[cacheKey] = objectUrl;
                this.activeAudioBlobUrls.push(objectUrl);
              }
              item._blobUrl = blobUrlCache[cacheKey];
            }
          }
          if (
            item.type === 'group' &&
            Array.isArray(item.children)
          ) {
            attachAudio(item.children);
          }
        });
      };
      attachAudio(data);
    }

    const resetTime = Boolean(options.resetPlaybackPosition);
    const savedScrollLeft = resetTime
      ? 0
      : (this.trackContainer ? this.trackContainer.scrollLeft : 0);
    const savedAnchorTime = resetTime ? 0 : (this.anchorTime || 0);
    const savedTime = resetTime
      ? 0
      : (this.showDirector ? this.showDirector.elapsedTime : 0);

    this.sequences = expandLegacyGroupBlocks(data);
    this.filename = filename;
    if (filePath !== undefined) {
      this.currentFilePath = filePath;
    }
    if (this.currentFilePath) {
      addRecentScript({
        filePath: this.currentFilePath,
        filename: this.filename || filename,
        lastOpenedAt: Date.now(),
        lastAction: 'open',
        duration: this.totalDuration || 0,
        eventCount: Array.isArray(data) ? data.length : 0
      });
    }
    this.selectedEvents = [];
    if (this.inspector) {
      this.inspector.hide();
    }
    this.updateFileIndicator();
    this.setSaveStatus('saved');
    this.renderTracks();
    this.showDirector.loadScript(this.getFlattenedSequences());
    if (this.showDirector) {
      this.showDirector.seek(savedTime);
    }
    if (this.trackContainer) {
      this.trackContainer.scrollLeft = savedScrollLeft;
    }
    this.anchorTime = savedAnchorTime;
    if (this.anchorHead) {
      this.anchorHead.style.left = (savedAnchorTime * this.pixelsPerSecond) + 'px';
    }
    if (this.playhead && resetTime) {
      this.playhead.style.left = '0px';
    }

    globalEventBus.emit(
      'timeline:show-loaded',
      {
        filename,
        filePath
      }
    );

    if (!options.silentSuccess) {
      showToast(
        t('editor.timelinePanel.importSuccess', { filename }),
        'success'
      );
    }

    return true;
  }

  async openNativeFile() {
    try {
      const fileData = await fileStorage.openFileDialog();
      if (fileData) {
        await this.loadShowFromFileData(fileData);
      }
    } catch (err) {
      showToast(
        (t('editor.timelinePanel.readJsonError', { error: err.message })) ||
        ('Error reading file: ' + err.message),
        'error'
      );
    }
  }

  setAutoSave(enabled) {
    this.autoSaveEnabled = !!enabled;
    if (this.autoSaveCheckbox) {
      this.autoSaveCheckbox.checked = this.autoSaveEnabled;
    }
    if (!this.autoSaveEnabled && this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
      this.autoSaveTimer = null;
    }
  }

  triggerAutoSave() {
    if (!this.autoSaveEnabled) return;
    if (this.autoSaveTimer) {
      clearTimeout(this.autoSaveTimer);
    }
    this.autoSaveTimer = setTimeout(() => {
      this.saveSequence({
        silent: true,
        isAutoSave: true
      });
    }, 2500);
  }

  async createNewScript() {
    if (this.sequences && this.sequences.length > 0) {
      const confirmPromise = customConfirm(
        t('editor.timelinePanel.newScriptConfirm') ||
          'Tạo kịch bản mới sẽ làm mới timeline. Mọi block và audio chưa lưu sẽ bị xóa. Bạn có chắc chắn muốn tiếp tục?',
        t('editor.timelinePanel.newScriptTitle') ||
          'Tạo kịch bản mới'
      );
      globalEventBus.emit('timeline:new-script-confirm-opened');
      const confirmed = await confirmPromise;
      if (!confirmed) {
        globalEventBus.emit('timeline:new-script-confirm-cancelled');
        return;
      }
    }

    this.saveHistoryState();

    if (this.showDirector && this.showDirector.isPlaying) {
      this.togglePlay();
    }

    this.isDragging = false;
    this.draggedEvent = null;
    this.isResizing = false;
    this.resizedEvent = null;

    this.sequences = [];
    this.selectedEvents = [];
    this.currentFilePath = null;
    this.filename = 'untitled.json';
    this.updateFileIndicator();
    this.setSaveStatus('saved');

    if (this.inspector) {
      this.inspector.hide();
    }

    this.anchorTime = 0;
    if (this.anchorHead) {
      this.anchorHead.style.left = '0px';
    }

    if (this.showDirector) {
      this.showDirector.loadScript([]);
      this.showDirector.seek(0);
    }

    if (this.playhead) {
      this.playhead.style.left = '0px';
    }

    this.renderTracks();
    showToast(
      t('editor.timelinePanel.newScriptCreated') ||
        'Đã tạo kịch bản mới rỗng'
    );
    globalEventBus.emit('timeline:new-script-created');
  }

  async saveDirectly() {
    await this.saveSequence({
      silent: true,
      isAutoSave: false
    });
  }

  async importSequence(e) {
    const file = e.target.files[0];
    if (!file) return;

    if (this.sequences.length > 0) {
      const confirmed = await customConfirm(
        t('editor.timelinePanel.importConfirm')
      );
      if (!confirmed) {
        this.fileInput.value = '';
        return;
      }
    }

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        await this.loadShowFromFileData(
          {
            filePath: null,
            content: event.target.result,
            filename: file.name,
            companionAudios: null
          },
          {
            skipConfirm: true
          }
        );
      } catch (err) {
        showToast(
          t(
            'editor.timelinePanel.readJsonError',
            { error: err.message }
          ) || ('Error reading JSON file: ' + err.message),
          'error'
        );
      }
      this.fileInput.value = '';
    };
    reader.readAsText(file);
  }

  cleanSequence(s) {
    const {
      _trackRow,
      _deleted,
      _blobUrl,
      _waveformPeaks,
      _waveformLoading,
      _waveformPromise,
      initialTime,
      uiDuration,
      ...cleanObj
    } = s;
    if (cleanObj.type === 'audio') {
      const {
        sourceDuration,
        audioStartTime,
        audioEndTime,
        duration
      } = resolveAudioTrim(s);
      cleanObj.sourceDuration = sourceDuration;
      cleanObj.audioStartTime = audioStartTime;
      cleanObj.audioEndTime = audioEndTime;
      cleanObj.duration = duration;
    }
    if (cleanObj.type === 'group' && cleanObj.children) {
      cleanObj.children = cleanObj.children.map((child) => {
        return this.cleanSequence(child);
      });
    }
    return cleanObj;
  }

  async saveSequence(options = {}) {
    const { silent = false, isAutoSave = false } = options;
    this.setSaveStatus('saving');

    // Cleanup temporary variables
    const cleanSeqs = this.sequences.filter(s => !s._deleted).map(s => {
      return this.cleanSequence(s);
    });

    const content = JSON.stringify(cleanSeqs, null, 2);

    if (fileStorage.isElectron) {
      if (this.currentFilePath) {
        try {
          await fileStorage.saveFileAbsolute(
            this.currentFilePath,
            content
          );
          this.setSaveStatus('saved');
          if (this.currentFilePath) {
            addRecentScript({
              filePath: this.currentFilePath,
              filename: this.filename,
              lastOpenedAt: Date.now(),
              lastAction: 'save',
              duration: this.totalDuration || 0,
              eventCount: Array.isArray(this.sequences) ? this.sequences.length : 0
            });
          }
          if (!silent) {
            showToast(
              t('editor.timelinePanel.saveSuccess', { filename: this.filename }),
              'success'
            );
          }
          if (!isAutoSave) {
            globalEventBus.emit(
              'timeline:script-saved',
              {
                filename: this.filename
              }
            );
          }
        } catch (err) {
          this.setSaveStatus('error');
          showToast(
            t('editor.timelinePanel.saveError', { error: err.message }) ||
            ('Error saving file: ' + err.message),
            'error'
          );
        }
      } else {
        // No currentFilePath set yet
        if (isAutoSave) {
          try {
            await fileStorage.saveSequence(
              this.filename || 'demoShow.json',
              content
            );
            this.setSaveStatus('saved');
          } catch (e) {
            console.warn('Auto-save fallback error:', e);
            this.setSaveStatus('error');
          }
        } else {
          // Save As dialog
          try {
            const res = await fileStorage.saveFileDialog(
              content,
              this.filename || 'demoShow.json'
            );
            if (res) {
              this.currentFilePath = res.filePath;
              this.filename = res.filename;
              this.updateFileIndicator();
              this.setSaveStatus('saved');
              if (this.currentFilePath) {
                addRecentScript({
                  filePath: this.currentFilePath,
                  filename: this.filename,
                  lastOpenedAt: Date.now(),
                  lastAction: 'save',
                  duration: this.totalDuration || 0,
                  eventCount: Array.isArray(this.sequences) ? this.sequences.length : 0
                });
              }
              if (!silent) {
                showToast(
                  t('editor.timelinePanel.saveSuccess', { filename: res.filename }) ||
                  `Saved new script to: ${res.filename}`,
                  'success'
                );
              }
              globalEventBus.emit(
                'timeline:script-saved',
                {
                  filename: res.filename
                }
              );
            } else {
              this.setSaveStatus('unsaved');
            }
          } catch (err) {
            this.setSaveStatus('error');
            showToast(
              t('editor.timelinePanel.saveError', { error: err.message }) ||
              ('Error saving file: ' + err.message),
              'error'
            );
          }
        }
      }
      return;
    }

    // Web Fallback
    try {
      await navigator.clipboard.writeText(content);
      console.log('Đã copy nội dung vào Clipboard!');
    } catch (e) {
      console.warn("Không thể copy vào clipboard", e);
    }

    if (silent) {
      localStorage.setItem(`seq:${(this.filename || 'demoShow').replace('.json', '')}`, content);
      this.setSaveStatus('saved');
      if (!isAutoSave) {
        globalEventBus.emit(
          'timeline:script-saved',
          {
            filename: this.filename || 'demoShow.json'
          }
        );
      }
      return;
    }

    try {
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.filename || 'demoShow.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      this.setSaveStatus('saved');
      showToast(
        t('editor.timelinePanel.saveSuccess', {
          filename: this.filename || 'demoShow.json'
        }),
        'success'
      );
      if (!isAutoSave) {
        globalEventBus.emit(
          'timeline:script-saved',
          {
            filename: this.filename || 'demoShow.json'
          }
        );
      }
    } catch (err) {
      this.setSaveStatus('error');
      showToast(
        t('editor.timelinePanel.saveError', { error: err.message }),
        'error'
      );
    }
  }

  async exportSequence(onlySelected = false) {
    const sourceEvents = onlySelected ? this.selectedEvents : this.sequences;
    if (onlySelected && (!sourceEvents || sourceEvents.length === 0)) {
      showToast(
        t('editor.timelinePanel.noSelectionExport') ||
        'No blocks selected to export!',
        'warning'
      );
      return;
    }

    // Cleanup temporary variables
    const cleanSeqs = sourceEvents.filter(s => !s._deleted).map(s => {
      return this.cleanSequence(s);
    });

    const content = JSON.stringify(cleanSeqs, null, 2);

    let defaultExportName = this.filename || 'demoShow.json';
    if (onlySelected) {
      if (sourceEvents.length === 1) {
        const item = sourceEvents[0];
        const rawName = item.name || item.preset || item.type || 'block';
        const sanitized = String(rawName)
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9_-]+/g, '_');
        defaultExportName = `export_${sanitized}.json`;
      } else {
        defaultExportName = 'export_selected_blocks.json';
      }
    }

    if (fileStorage.isElectron) {
      try {
        const res = await fileStorage.saveFileDialog(
          content,
          defaultExportName
        );
        if (res) {
          // Do not mutate this.currentFilePath or this.filename
          // Keep active editing session bound to the original project file
          showToast(
            t('editor.timelinePanel.exportSuccess', {
              filename: res.filename
            }),
            'success'
          );
          globalEventBus.emit(
            'timeline:blocks-exported',
            {
              exportedCount: cleanSeqs.length,
              onlySelected,
              filename: res.filename
            }
          );
        }
      } catch (err) {
        showToast(
          t('editor.timelinePanel.exportError', {
            error: err.message
          }),
          'error'
        );
      }
      return;
    }

    // Web Fallback
    try {
      const blob = new Blob([content], {
        type: 'application/json'
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = defaultExportName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast(
        t('editor.timelinePanel.exportSuccess', {
          filename: defaultExportName
        }),
        'success'
      );
      globalEventBus.emit(
        'timeline:blocks-exported',
        {
          exportedCount: cleanSeqs.length,
          onlySelected,
          filename: defaultExportName
        }
      );
    } catch (err) {
      showToast(
        t('editor.timelinePanel.exportError', {
          error: err.message
        }),
        'error'
      );
    }
  }

  updateAudioStateCache() {
    if (!this.audioStateCache) {
      this.audioStateCache = new Map();
    }
    const checkAudio = (list) => {
      list.forEach((item) => {
        if (item.type === 'audio') {
          const key = item.url || item.name;
          if (key) {
            const existing = this.audioStateCache.get(key) || {};
            this.audioStateCache.set(key, {
              blobUrl: item._blobUrl || existing.blobUrl,
              file: item._file || existing.file,
              peaks: (item._waveformPeaks instanceof Float32Array || Array.isArray(item._waveformPeaks))
                ? item._waveformPeaks
                : existing.peaks
            });
          }
        }
        if (item.type === 'group' && Array.isArray(item.children)) {
          checkAudio(item.children);
        }
      });
    };
    if (Array.isArray(this.sequences)) {
      checkAudio(this.sequences);
    }
  }

  restoreAudioStateCache() {
    if (!this.audioStateCache || this.audioStateCache.size === 0) return;
    const restoreAudio = (list) => {
      list.forEach((item) => {
        if (item.type === 'audio') {
          const key = item.url || item.name;
          if (key && this.audioStateCache.has(key)) {
            const cached = this.audioStateCache.get(key);
            if (!item._blobUrl && cached.blobUrl) item._blobUrl = cached.blobUrl;
            if (!item._file && cached.file) item._file = cached.file;
            if (cached.peaks && (!item._waveformPeaks || !(item._waveformPeaks instanceof Float32Array || Array.isArray(item._waveformPeaks)))) {
              item._waveformPeaks = cached.peaks;
            }
          }
        }
        if (item.type === 'group' && Array.isArray(item.children)) {
          restoreAudio(item.children);
        }
      });
    };
    if (Array.isArray(this.sequences)) {
      restoreAudio(this.sequences);
    }
  }

  saveHistoryState() {
    if (this.undoStack.length >= 50) {
      this.undoStack.shift();
    }
    this.updateAudioStateCache();
    this.undoStack.push(JSON.parse(JSON.stringify(this.sequences)));
    this.redoStack = [];
    this.setSaveStatus('unsaved');
    this.triggerAutoSave();
  }

  undo() {
    if (!this.undoStack || this.undoStack.length === 0) return;

    this.updateAudioStateCache();
    this.redoStack.push(JSON.parse(JSON.stringify(this.sequences)));
    this.sequences = this.undoStack.pop();
    this.restoreAudioStateCache();

    const currentTime = this.showDirector.elapsedTime;
    this.renderTracks();
    this.showDirector.loadScript(this.getFlattenedSequences());
    if (this.isFramePaused) {
      this.replayFrozenFrameNow();
    } else {
      this.showDirector.seek(currentTime);
    }
    this.playhead.style.left = (currentTime * this.pixelsPerSecond) + 'px';
    this.setSaveStatus('unsaved');
    this.triggerAutoSave();

    if (this.inspector && this.inspector.selectedEvent) {
      const currentSelected = this.inspector.selectedEvent;
      const found = this.sequences.find(s => s.time === currentSelected.time && s.type === currentSelected.type);
      if (found && !found._deleted) {
        this.inspector.show(found);
      } else {
        this.inspector.hide();
      }
    }
  }

  redo() {
    if (!this.redoStack || this.redoStack.length === 0) return;

    this.updateAudioStateCache();
    this.undoStack.push(JSON.parse(JSON.stringify(this.sequences)));
    this.sequences = this.redoStack.pop();
    this.restoreAudioStateCache();

    const currentTime = this.showDirector.elapsedTime;
    this.renderTracks();
    this.showDirector.loadScript(this.getFlattenedSequences());
    if (this.isFramePaused) {
      this.replayFrozenFrameNow();
    } else {
      this.showDirector.seek(currentTime);
    }
    this.playhead.style.left = (currentTime * this.pixelsPerSecond) + 'px';
    this.setSaveStatus('unsaved');
    this.triggerAutoSave();

    if (this.inspector && this.inspector.selectedEvent) {
      const currentSelected = this.inspector.selectedEvent;
      const found = this.sequences.find(s => s.time === currentSelected.time && s.type === currentSelected.type);
      if (found && !found._deleted) {
        this.inspector.show(found);
      } else {
        this.inspector.hide();
      }
    }
  }

  findTargetAudioForPlayhead(currentTime) {
    let audioSeq = this.selectedEvents.find(
      (s) => {
        return !s._deleted && s.type === 'audio';
      }
    );

    if (!audioSeq) {
      audioSeq = this.sequences.find(
        (s) => {
          if (s._deleted || s.type !== 'audio') return false;
          const { duration: clipDur } = resolveAudioTrim(s);
          return (
            currentTime >= s.time &&
            currentTime <= s.time + (clipDur || 999)
          );
        }
      );
    }

    if (!audioSeq) {
      audioSeq = this.sequences.find(
        (s) => {
          return !s._deleted && s.type === 'audio';
        }
      );
    }

    return audioSeq || null;
  }

  tapBeat() {
    const currentTime = this.showDirector.elapsedTime;
    const audioSeq = this.findTargetAudioForPlayhead(currentTime);
    if (!audioSeq) return;

    const relativeTime = currentTime - audioSeq.time;
    const {
      audioStartTime,
      duration: clipDuration
    } = resolveAudioTrim(audioSeq);
    const sourceBeatTime = audioStartTime + relativeTime;

    if (
      relativeTime >= 0 &&
      relativeTime <= (clipDuration || 9999)
    ) {
      this.saveHistoryState();
      if (!audioSeq.beats) {
        audioSeq.beats = [];
      }

      const roundedTime =
        Math.round(sourceBeatTime * 100) / 100;
      const isDuplicate = audioSeq.beats.some(
        (b) => {
          return Math.abs(b - roundedTime) < 0.1;
        }
      );

      if (!isDuplicate) {
        audioSeq.beats.push(roundedTime);
        audioSeq.beats.sort(
          (a, b) => {
            return a - b;
          }
        );
        this.renderTracks();
        if (
          this.inspector.selectedEvent === audioSeq
        ) {
          this.inspector.render();
        }
        globalEventBus.emit(
          'audio:beat-tapped',
          {
            beatTime: roundedTime,
            beatCount: audioSeq.beats.length,
            isPlaying: Boolean(this.showDirector?.isPlaying),
            audioEvent: audioSeq
          }
        );
      }
    }
  }

  deleteBeatAtPlayhead() {
    const currentTime = this.showDirector.elapsedTime;
    const audioSeq = this.findTargetAudioForPlayhead(currentTime);
    if (!audioSeq || !Array.isArray(audioSeq.beats) || audioSeq.beats.length === 0) {
      return;
    }

    const relativeTime = currentTime - audioSeq.time;
    const {
      audioStartTime,
      duration: clipDuration
    } = resolveAudioTrim(audioSeq);
    const sourceBeatTime = audioStartTime + relativeTime;

    if (
      relativeTime < -0.4 ||
      relativeTime > (clipDuration || 9999) + 0.4
    ) {
      return;
    }

    let closestBeat = null;
    let minDiff = 0.4;
    audioSeq.beats.forEach((b) => {
      const diff = Math.abs(b - sourceBeatTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestBeat = b;
      }
    });

    if (closestBeat !== null) {
      this.saveHistoryState();
      audioSeq.beats = audioSeq.beats.filter(
        (b) => {
          return b !== closestBeat;
        }
      );
      this.renderTracks();
      if (
        this.inspector.selectedEvent === audioSeq
      ) {
        this.inspector.render();
      }
      globalEventBus.emit(
        'audio:beat-deleted',
        {
          beatTime: closestBeat,
          beatCount: audioSeq.beats.length,
          source: 'press_v',
          audioEvent: audioSeq
        }
      );
    }
  }

  splitAudioAtPlayhead() {
    const currentTime = this.showDirector.elapsedTime;
    const audioSeq = this.findTargetAudioForPlayhead(currentTime);
    if (!audioSeq) return;

    const previewSplit = splitAudioAtTime(
      { ...audioSeq },
      currentTime
    );
    if (!previewSplit) return;

    this.saveHistoryState();
    const rightSeq = splitAudioAtTime(
      audioSeq,
      currentTime
    );
    if (!rightSeq) return;

    const idx = this.sequences.indexOf(audioSeq);
    if (idx !== -1) {
      this.sequences.splice(
        idx + 1,
        0,
        rightSeq
      );
    } else {
      this.sequences.push(rightSeq);
    }

    this.selectedEvents = [rightSeq];
    this.renderTracks();
    this.inspector.show(rightSeq);
    this.emitSelectionChanged();

    if (this.showDirector) {
      this.showDirector.loadScript(this.getFlattenedSequences());
      this.showDirector.seek(currentTime);
    }

    globalEventBus.emit(
      'timeline:audio-split',
      {
        leftAudio: audioSeq,
        rightAudio: rightSeq,
        splitTime: currentTime
      }
    );
  }

  getSortedAbsoluteBeats() {
    const absoluteBeats = [];
    this.sequences.forEach((s) => {
      if (
        !s._deleted &&
        s.type === 'audio' &&
        s.beats
      ) {
        getVisibleAudioBeats(s).forEach(({ offsetTime }) => {
          absoluteBeats.push(
            s.time + offsetTime
          );
        });
      }
    });
    const uniqueBeats = [
      ...new Set(absoluteBeats)
    ];
    return uniqueBeats.sort(
      (a, b) => {
        return a - b;
      }
    );
  }

  seekToNextBeat() {
    const beats = this.getSortedAbsoluteBeats();
    if (beats.length === 0) return;

    const currentTime = this.anchorTime;
    const nextBeat = beats.find(
      (b) => {
        return b > currentTime + 0.05;
      }
    );

    if (nextBeat !== undefined) {
      this.setAnchorTime(
        nextBeat,
        true
      );
    }
  }

  seekToPreviousBeat() {
    const beats = this.getSortedAbsoluteBeats();
    if (beats.length === 0) return;

    const currentTime = this.anchorTime;
    const prevBeats = beats.filter(
      (b) => {
        return b < currentTime - 0.05;
      }
    );

    if (prevBeats.length > 0) {
      const prevBeat =
        prevBeats[prevBeats.length - 1];
      this.setAnchorTime(
        prevBeat,
        true
      );
    }
  }
}
