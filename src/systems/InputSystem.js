import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { sequences } from '../config/sequences/index.js';
import { globalEventBus } from '../core/EventBus.js';
import { t } from '../config/lang/i18n.js';
import {
  SETTINGS_DEFINITION,
  applySetting,
  applyQualityProfile,
  detectMatchingQualityProfile,
  getSettingValue,
  resetSettings,
  resetCategorySettings,
  getSettingsSnapshot,
  revertSettings
} from '../config/settings.js';
import { DOCS_CONFIG } from '../config/docs.js';

export class InputSystem {
  constructor(
    camera,
    domElement,
    fireworkSystem = null,
    renderer = null,
    postProcessing = null,
    audioSystem = null,
    sceneManager = null,
    smokeSystem = null
  ) {
    this.camera = camera;
    this.controls = new PointerLockControls(
      camera,
      domElement
    );
    this.fireworkSystem = fireworkSystem;
    this.renderer = renderer;
    this.postProcessing = postProcessing;
    this.audioSystem = audioSystem;
    this.sceneManager = sceneManager;
    this.smokeSystem = smokeSystem || (fireworkSystem ? fireworkSystem.smokeSystem : null);

    this.settingsContext = {
      renderer: this.renderer,
      postProcessing: this.postProcessing,
      audioSystem: this.audioSystem,
      sceneManager: this.sceneManager,
      smokeSystem: this.smokeSystem,
      fireworkSystem: this.fireworkSystem,
      inputSystem: this
    };

    const initialShowHints = getSettingValue('show_move_mode_hints');
    this.moveModeHintsEnabled = initialShowHints === undefined ? true : Boolean(initialShowHints);

    this.paused = false;
    this.settingsOpen = false;
    this.settingsDockSide = 'left';
    try {
      const savedDock = typeof localStorage !== 'undefined'
        ? localStorage.getItem('settings_dock_side')
        : null;
      if (savedDock === 'right' || savedDock === 'left') {
        this.settingsDockSide = savedDock;
      }
    } catch {
      // Ignore storage errors
    }
    this.selectedPresetKey = 'random';
    this.eventSubscriptions = [];
    
    this.sequenceOptions = sequences;
    this.selectedSequenceKey = sequences.length > 0 ? sequences[0].key : null;
    
    // Movement state
    this.keys = {
      forward: false,
      backward: false,
      left: false,
      right: false,
      shift: false
    };
    this.status = {
      moving: false,
      direction: 'idle',
      looking: false,
      firework: 'none',
      effect: 'none',
      diagnostics: {
        launched: 0,
        bursted: 0,
        shapeFallbacks: 0,
        effectFallbacks: 0,
        warnings: 0,
        lastWarning: 'none'
      }
    };

    this.presetOptions = this.fireworkSystem?.shellPresetFactory?.getPresetMenuEntries?.() ?? [
      { key: 'random', label: 'Random' }
    ];
    
    // Click to lock cursor
    domElement.addEventListener('click', () => {
      if (!this.controls.isLocked && !this.paused && !this.settingsOpen) {
        this.controls.lock();
      }
    });

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === domElement) {
        this.instructions.style.display = 'none';
        this.updateStatusOverlay();
      } else {
        this.instructions.style.display = '';
      }
    });

    document.addEventListener('mousemove', (event) => this.onMouseMove(event));
    document.addEventListener('keydown', (event) => this.onKeyDown(event));
    document.addEventListener('keyup', (event) => this.onKeyUp(event));

    this.eventSubscriptions.push(
      globalEventBus.on('settings:open', (payload) => {
        if (payload && payload.forceOpen) {
          this.openSettings();
        } else {
          this.toggleSettings();
        }
      }),

      globalEventBus.on('firework:launch', (detail) => {
        this.status.firework = detail.shellType;
        this.status.effect = detail.effectType;
        this.updateStatusOverlay();
      }),

      globalEventBus.on('firework:burst', (detail) => {
        this.status.firework = detail.shellType;
        this.status.effect = detail.effectType;
        this.updateStatusOverlay();
      }),

      globalEventBus.on('firework:diagnostics', (detail) => {
        this.status.diagnostics = detail;
        this.updateStatusOverlay();
      })
    );
    
    // Instruction overlay
    this.setupInstructions();
    this.setupPauseMenu();
  }
  
  setupInstructions() {
    // Crosshair dot
    const crosshair = document.createElement('div');
    crosshair.style.position = 'absolute';
    crosshair.style.top = '50%';
    crosshair.style.left = '50%';
    crosshair.style.width = '4px';
    crosshair.style.height = '4px';
    crosshair.style.marginLeft = '-2px';
    crosshair.style.marginTop = '-2px';
    crosshair.style.backgroundColor = 'rgba(255, 255, 255, 0.7)';
    crosshair.style.borderRadius = '50%';
    crosshair.style.pointerEvents = 'none';
    crosshair.style.zIndex = '100';
    document.body.appendChild(crosshair);

    this.instructions = document.createElement('div');
    this.instructions.style.display = 'none';

    this.statusOverlay = document.createElement('div');
    this.statusOverlay.className = 'system-status-overlay';
    this.statusOverlay.style.position = 'fixed';
    this.statusOverlay.style.top = '112px';
    this.statusOverlay.style.left = '12px';
    this.statusOverlay.style.width = '240px';
    this.statusOverlay.style.boxSizing = 'border-box';
    this.statusOverlay.style.padding = '8px 12px';
    this.statusOverlay.style.background = 'rgba(12, 16, 24, 0.85)';
    this.statusOverlay.style.backdropFilter = 'blur(10px)';
    this.statusOverlay.style.border = '1px solid rgba(255, 255, 255, 0.12)';
    this.statusOverlay.style.color = '#fff';
    this.statusOverlay.style.fontFamily = 'monospace';
    this.statusOverlay.style.fontSize = '12px';
    this.statusOverlay.style.lineHeight = '1.4';
    this.statusOverlay.style.borderRadius = '8px';
    this.statusOverlay.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.35)';
    this.statusOverlay.style.zIndex = '999';
    this.statusOverlay.style.pointerEvents = 'none';
    document.body.appendChild(this.statusOverlay);
    this.updateStatusOverlay();
    this.setupLeftHudToggle();
    this.setupMoveModeHints();

    this.controls.addEventListener('lock', () => {
      this.instructions.style.display = 'none';
      if (this.moveModeHints && this.moveModeHintsEnabled) {
        this.moveModeHints.style.display = 'block';
      }
      if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.toggle(
          'move-hints-visible',
          Boolean(this.moveModeHintsEnabled)
        );
      }
      this.status.looking = false;
      this.updateStatusOverlay();
    });
    this.controls.addEventListener('unlock', () => {
      this.instructions.style.display = this.paused ? 'none' : '';
      if (this.moveModeHints) {
        this.moveModeHints.style.display = 'none';
      }
      if (typeof document !== 'undefined' && document.body?.classList) {
        document.body.classList.remove('move-hints-visible');
      }
      this.status.moving = false;
      this.status.direction = 'idle';
      if (this.paused) {
        this.settingsOpen = true;
        this.showPauseMenu();
      }
      this.updateStatusOverlay();
    });
  }

  setupMoveModeHints() {
    this.moveModeHints = document.createElement('div');
    this.moveModeHints.className = 'move-mode-hints';
    this.moveModeHints.style.display = 'none';
    this.renderMoveModeHints();
    document.body.appendChild(this.moveModeHints);

    globalEventBus.on('language:changed', () => {
      this.renderMoveModeHints();
    });
  }

  setMoveModeHintsEnabled(enabled) {
    this.moveModeHintsEnabled = Boolean(enabled);
    if (typeof document !== 'undefined' && document.body?.classList) {
      document.body.classList.toggle(
        'move-hints-visible',
        Boolean(this.controls?.isLocked && this.moveModeHintsEnabled)
      );
    }
    if (!this.moveModeHints) {
      return;
    }
    if (!this.moveModeHintsEnabled) {
      this.moveModeHints.style.display = 'none';
    } else if (this.controls && this.controls.isLocked) {
      this.moveModeHints.style.display = 'block';
    }
  }

  renderMoveModeHints() {
    if (!this.moveModeHints) {
      return;
    }

    const items = [
      {
        keys: 'W A S D',
        label: t('editor.moveModeHintMove') || 'Move'
      },
      {
        keys: 'Shift + W / S',
        label: t('editor.moveModeHintVertical') || 'Fly Up / Down'
      },
      {
        keys: t('editor.moveModeHintMouseKey') || 'Mouse',
        label: t('editor.moveModeHintLook') || 'Look Around'
      },
      {
        keys: 'Ctrl + T',
        label: t('editor.moveModeHintTimeline') || 'Toggle Timeline'
      },
      {
        keys: 'Shift + R',
        label: t('editor.moveModeHintResetCam') || 'Reset Camera'
      },
      {
        keys: 'Shift + Y',
        label: t('editor.moveModeHintHud') || 'Toggle HUD'
      },
      {
        keys: 'Esc',
        label: t('editor.moveModeHintUnlock') || 'Unlock Mouse'
      }
    ];

    const title = t('editor.moveModeHintsTitle') || 'Move Mode Shortcuts';
    const rowsHtml = items
      .map(
        (item) =>
          `<div class="move-mode-hint-row">` +
          `<kbd class="move-mode-hint-key">${item.keys}</kbd>` +
          `<span class="move-mode-hint-label">${item.label}</span>` +
          `</div>`
      )
      .join('');

    this.moveModeHints.innerHTML =
      `<div class="move-mode-hints-title">${title}</div>` +
      `<div class="move-mode-hints-list">${rowsHtml}</div>`;
  }

  setupLeftHudToggle() {
    const storageKey = 'leftHudCollapsed';
    const setCollapsed = (collapsed) => {
      document.body.classList.toggle(
        'left-hud-collapsed',
        collapsed
      );
      try {
        localStorage.setItem(
          storageKey,
          collapsed ? 'true' : 'false'
        );
      } catch {
        // Ignore storage errors
      }
    };

    try {
      if (localStorage.getItem(storageKey) === 'true') {
        setCollapsed(true);
      }
    } catch {
      // Ignore storage errors
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'left-hud-close-btn';
    closeBtn.title = t('common.hide') || 'Hide';
    closeBtn.setAttribute(
      'aria-label',
      t('common.hide') || 'Hide'
    );
    closeBtn.innerHTML = [
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<line x1="18" y1="6" x2="6" y2="18"></line>',
      '<line x1="6" y1="6" x2="18" y2="18"></line>',
      '</svg>'
    ].join('');
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setCollapsed(true);
    });
    document.body.appendChild(closeBtn);
    this.leftHudCloseBtn = closeBtn;

    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'left-hud-expand-btn';
    expandBtn.title = t('common.show') || 'Show';
    expandBtn.setAttribute(
      'aria-label',
      t('common.show') || 'Show'
    );
    expandBtn.innerHTML = [
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<polyline points="9 18 15 12 9 6"></polyline>',
      '</svg>'
    ].join('');
    expandBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      setCollapsed(false);
    });
    document.body.appendChild(expandBtn);
    this.leftHudExpandBtn = expandBtn;
  }

  setupPauseMenu() {
    this.pauseOverlay = document.createElement('div');
    this.pauseOverlay.className = 'firework-pause-overlay';
    this.pauseOverlay.setAttribute('aria-hidden', 'true');

    const panel = document.createElement('div');
    panel.className = 'firework-pause-panel';
    if (this.settingsDockSide === 'right') {
      panel.classList.add('dock-right');
    }
    if ('inert' in panel) {
      panel.inert = true;
    }
    this.settingsPanel = panel;

    panel.addEventListener('click', (event) => {
      event.stopPropagation();
    });
    panel.addEventListener('mouseenter', () => {
      globalEventBus.emit('timeline:hover', true);
    });
    panel.addEventListener('mouseleave', () => {
      globalEventBus.emit('timeline:hover', false);
    });

    const startPeek = (event) => {
      const target = event.target;
      if (
        target &&
        typeof target.matches === 'function' &&
        target.matches('input[type="range"]')
      ) {
        panel.classList.add('is-peeking');
      }
    };
    const endPeek = () => {
      panel.classList.remove('is-peeking');
    };
    panel.addEventListener('pointerdown', startPeek);
    panel.addEventListener('mousedown', startPeek);
    this._endSettingsPeek = endPeek;
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerup', endPeek);
      window.addEventListener('pointercancel', endPeek);
      window.addEventListener('mouseup', endPeek);
      window.addEventListener('blur', endPeek);
    }

    const header = document.createElement('div');
    header.className = 'settings-modal-header';

    const headerText = document.createElement('div');
    headerText.className = 'settings-modal-header-text';

    const titleRow = document.createElement('div');
    titleRow.className = 'settings-title-row';

    const title = document.createElement('div');
    title.className = 'firework-pause-title';
    title.textContent = t('editor.settingsTitle') || 'Settings & Controls';

    this.simStatusBadge = document.createElement('span');
    this.simStatusBadge.className = 'settings-sim-status-badge';

    titleRow.appendChild(title);
    titleRow.appendChild(this.simStatusBadge);

    const description = document.createElement('div');
    description.className = 'firework-pause-description';
    description.textContent = t('editor.settingsDescription')
      || 'Adjust live graphics, fireworks, and stage controls.';

    headerText.appendChild(titleRow);
    headerText.appendChild(description);

    const headerActions = document.createElement('div');
    headerActions.className = 'settings-header-actions';

    this.pauseToggleBtn = document.createElement('button');
    this.pauseToggleBtn.type = 'button';
    this.pauseToggleBtn.className = 'settings-header-icon-btn';
    this.pauseToggleBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.toggleSimulationPause();
    });

    this.dockSideBtn = document.createElement('button');
    this.dockSideBtn.type = 'button';
    this.dockSideBtn.className = 'settings-header-icon-btn';
    this.dockSideBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.toggleSettingsDockSide();
    });

    this.timelineButton = document.createElement('button');
    this.timelineButton.type = 'button';
    this.timelineButton.className = 'settings-header-icon-btn';
    const timelineLabel = t('editor.settingsTimeline') || 'Timeline Ctrl+T';
    this.timelineButton.title = timelineLabel;
    this.timelineButton.setAttribute('aria-label', timelineLabel);
    this.timelineButton.innerHTML = [
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<rect x="3" y="4" width="18" height="16" rx="2"></rect>',
      '<line x1="3" y1="10" x2="21" y2="10"></line>',
      '<line x1="9" y1="15" x2="17" y2="15"></line>',
      '</svg>'
    ].join('');
    this.timelineButton.addEventListener('click', (event) => {
      event.stopPropagation();
      if (this.timelineEditor) {
        this.timelineEditor.toggle();
      }
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'settings-header-icon-btn settings-close-icon-btn';
    const closeLabel = t('editor.settingsClose') || 'Close Settings';
    closeBtn.title = closeLabel;
    closeBtn.setAttribute('aria-label', closeLabel);
    closeBtn.innerHTML = [
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
      ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
      ' stroke-linejoin="round">',
      '<line x1="18" y1="6" x2="6" y2="18"></line>',
      '<line x1="6" y1="6" x2="18" y2="18"></line>',
      '</svg>'
    ].join('');
    closeBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.closeSettings({ resumeIfPaused: true });
    });

    headerActions.appendChild(this.pauseToggleBtn);
    headerActions.appendChild(this.dockSideBtn);
    headerActions.appendChild(this.timelineButton);
    headerActions.appendChild(closeBtn);

    header.appendChild(headerText);
    header.appendChild(headerActions);
    panel.appendChild(header);

    this.updatePauseToggleUI();
    this.updateDockSideUI();

    const tabsBar = document.createElement('div');
    tabsBar.className = 'settings-tabs-bar';
    tabsBar.setAttribute('role', 'tablist');

    const tabs = [
      {
        key: 'graphics',
        label: t('editor.settingsTab_graphics') || 'Graphics & Performance',
        icon: [
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="1.9" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<rect x="2" y="3" width="20" height="14" rx="2"></rect>',
          '<line x1="8" y1="21" x2="16" y2="21"></line>',
          '<line x1="12" y1="17" x2="12" y2="21"></line>',
          '</svg>'
        ].join('')
      },
      {
        key: 'fireworks',
        label: t('editor.settingsTab_fireworks') || 'Fireworks & Smoke',
        icon: [
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="1.9" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<path d="M12 2v4"></path>',
          '<path d="M12 18v4"></path>',
          '<path d="M4.93 4.93l2.83 2.83"></path>',
          '<path d="M16.24 16.24l2.83 2.83"></path>',
          '<path d="M2 12h4"></path>',
          '<path d="M18 12h4"></path>',
          '<path d="M4.93 19.07l2.83-2.83"></path>',
          '<path d="M16.24 7.76l2.83-2.83"></path>',
          '</svg>'
        ].join('')
      },
      {
        key: 'environment',
        label: t('editor.settingsTab_environment') || 'Stage & Environment',
        icon: [
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="1.9" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<path d="M3 17l5-5 4 4 5-6 4 7"></path>',
          '<path d="M2 20h20"></path>',
          '</svg>'
        ].join('')
      },
      {
        key: 'audio',
        label: t('editor.settingsTab_audio') || 'Audio',
        icon: [
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="1.9" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>',
          '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>',
          '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>',
          '</svg>'
        ].join('')
      },
      {
        key: 'workspace',
        label: t('editor.settingsTab_workspace') || 'Controls & Workspace',
        icon: [
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="1.9" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<line x1="4" y1="21" x2="4" y2="14"></line>',
          '<line x1="4" y1="10" x2="4" y2="3"></line>',
          '<line x1="12" y1="21" x2="12" y2="12"></line>',
          '<line x1="12" y1="8" x2="12" y2="3"></line>',
          '<line x1="20" y1="21" x2="20" y2="16"></line>',
          '<line x1="20" y1="12" x2="20" y2="3"></line>',
          '<line x1="1" y1="14" x2="7" y2="14"></line>',
          '<line x1="9" y1="8" x2="15" y2="8"></line>',
          '<line x1="17" y1="16" x2="23" y2="16"></line>',
          '</svg>'
        ].join('')
      }
    ];

    const validTabKeys = new Set(tabs.map((item) => item.key));
    let initialTab = 'graphics';
    try {
      const savedTab = typeof localStorage !== 'undefined'
        ? localStorage.getItem('settings_active_tab')
        : null;
      if (savedTab && validTabKeys.has(savedTab)) {
        initialTab = savedTab;
      }
    } catch {
      // Ignore storage errors
    }

    const tabButtons = [];
    const tabPanes = [];

    const contentArea = document.createElement('div');
    contentArea.className = 'settings-tabs-content';

    this.activeSettingsTab = initialTab;
    this.switchSettingsTab = (tabKey) => {
      this.activeSettingsTab = tabKey;
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem('settings_active_tab', tabKey);
        }
      } catch {
        // Ignore storage errors
      }
      for (const btn of tabButtons) {
        const isActive = btn.dataset.tab === tabKey;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      }
      for (const pane of tabPanes) {
        const isPaneActive = pane.dataset.tab === tabKey;
        pane.classList.toggle('active', isPaneActive);
        if (isPaneActive && typeof pane._resetJumpBar === 'function') {
          pane._resetJumpBar();
        }
      }
      contentArea.scrollTop = 0;
    };

    const handleResetCategory = (tabKey) => {
      const confirmMsg = t('editor.settingsConfirmResetCategory')
        || 'Are you sure you want to reset settings in this category?';
      if (
        typeof window !== 'undefined' &&
        window.confirm &&
        !window.confirm(confirmMsg)
      ) {
        return;
      }
      resetCategorySettings(
        tabKey,
        this.settingsContext
      );
      if (tabKey === 'graphics') {
        if (this.qualitySelect) {
          this.qualitySelect.value = 'medium';
        }
        applyQualityProfile(
          'medium',
          this.settingsContext
        );
        globalEventBus.emit(
          'graphics:quality',
          'medium'
        );
      }
      this.updateSettingsUI();
    };

    const findSectionTitle = (root) => {
      if (!root || !Array.isArray(root.children)) return '';
      for (const child of root.children) {
        if (
          child.classList?.contains('settings-subgroup-title')
          || child.classList?.contains('settings-tool-title')
        ) {
          return (child.textContent || '').trim();
        }
        const nested = findSectionTitle(child);
        if (nested) return nested;
      }
      return '';
    };

    const attachSettingsSectionJumpBar = (pane, paneHeader, tabKey, registeredSections = []) => {
      const sections = registeredSections
        .map((sec, idx) => {
          const title = sec.title || findSectionTitle(sec.el);
          if (!title) return null;
          const key = sec.key || sec.el.dataset.sectionKey || `section_${idx}`;
          sec.el.dataset.sectionKey = key;
          sec.el.id = `settings-sec-${tabKey}-${key}`;
          return { key, title, el: sec.el };
        })
        .filter(Boolean);

      if (sections.length < 2) {
        return;
      }

      const jumpBar = document.createElement('nav');
      jumpBar.className = 'settings-section-jumpbar';
      jumpBar.setAttribute('aria-label', `${tabKey} sections`);

      const jumpButtons = [];
      const setActiveKey = (activeKey) => {
        for (const btn of jumpButtons) {
          const isMatch = btn.dataset.sectionKey === activeKey;
          btn.classList.toggle('active', isMatch);
          if (isMatch) {
            btn.setAttribute('aria-current', 'location');
          } else if (typeof btn.removeAttribute === 'function') {
            btn.removeAttribute('aria-current');
          } else {
            btn.setAttribute('aria-current', 'false');
          }
        }
      };

      sections.forEach((sec, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'settings-jump-btn' + (idx === 0 ? ' active' : '');
        btn.dataset.sectionKey = sec.key;
        btn.textContent = sec.title;
        if (idx === 0) {
          btn.setAttribute('aria-current', 'location');
        }
        btn.addEventListener('click', () => {
          setActiveKey(sec.key);
          if (typeof sec.el.scrollIntoView === 'function') {
            sec.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        });
        btn.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
            e.preventDefault();
            const dir = e.key === 'ArrowRight' ? 1 : -1;
            const nextIdx = (idx + dir + jumpButtons.length) % jumpButtons.length;
            jumpButtons[nextIdx].focus();
          }
        });
        jumpButtons.push(btn);
        jumpBar.appendChild(btn);
      });

      if (typeof pane.insertBefore === 'function' && paneHeader.nextSibling) {
        pane.insertBefore(jumpBar, paneHeader.nextSibling);
      } else if (Array.isArray(pane.children)) {
        const headerIdx = pane.children.indexOf(paneHeader);
        if (headerIdx !== -1) {
          pane.children.splice(headerIdx + 1, 0, jumpBar);
          jumpBar.parentElement = pane;
        } else {
          pane.appendChild(jumpBar);
        }
      } else {
        pane.appendChild(jumpBar);
      }

      pane._syncJumpBarScroll = () => {
        if (!pane.classList.contains('active')) return;
        if (typeof contentArea.getBoundingClientRect !== 'function') return;
        const containerTop = contentArea.getBoundingClientRect().top;
        let activeSec = sections[0];
        for (const sec of sections) {
          if (typeof sec.el.getBoundingClientRect !== 'function') continue;
          const rect = sec.el.getBoundingClientRect();
          if (rect.top - containerTop <= 64) {
            activeSec = sec;
          }
        }
        if (activeSec) {
          setActiveKey(activeSec.key);
        }
      };

      pane._resetJumpBar = () => {
        setActiveKey(sections[0].key);
      };
    };

    contentArea.addEventListener('scroll', () => {
      for (const pane of tabPanes) {
        if (pane.classList.contains('active') && typeof pane._syncJumpBarScroll === 'function') {
          pane._syncJumpBarScroll();
          break;
        }
      }
    });

    const buildQualityProfileCard = () => {
      const profileCard = document.createElement('div');
      profileCard.className = 'settings-subgroup';
      profileCard.dataset.sectionKey = 'profile';

      const profileHeader = document.createElement('div');
      profileHeader.className = 'settings-subgroup-header';

      const badge = document.createElement('span');
      badge.className = 'settings-subgroup-badge';

      const subTitle = document.createElement('span');
      subTitle.className = 'settings-subgroup-title';
      subTitle.textContent = t('editor.subgroup_profile') || 'Quality Profile Preset';

      profileHeader.appendChild(badge);
      profileHeader.appendChild(subTitle);
      profileCard.appendChild(profileHeader);

      const row = document.createElement('div');
      row.className = 'settings-row';

      const qLabel = document.createElement('div');
      qLabel.className = 'settings-label';
      qLabel.style.marginBottom = '6px';
      qLabel.textContent = t('editor.graphicsQuality') || 'Graphics Quality';
      row.appendChild(qLabel);

      this.qualitySelect = document.createElement('select');
      this.qualitySelect.className = 'firework-pause-select';

      const qualityOptions = [
        {
          key: 'low',
          label: t('editor.graphicsLow') || 'Low'
        },
        {
          key: 'medium',
          label: t('editor.graphicsMedium') || 'Medium'
        },
        {
          key: 'high',
          label: t('editor.graphicsHigh') || 'High'
        }
      ];

      for (const option of qualityOptions) {
        const optionElement = document.createElement('option');
        optionElement.value = option.key;
        optionElement.textContent = option.label;
        this.qualitySelect.appendChild(optionElement);
      }

      this.customQualityOption = document.createElement('option');
      this.customQualityOption.value = 'custom';
      this.customQualityOption.textContent = t('editor.graphicsCustom') || 'Custom';
      this.customQualityOption.disabled = true;
      this.customQualityOption.hidden = true;
      this.qualitySelect.appendChild(this.customQualityOption);

      this.syncQualitySelectState();
      this.qualitySelect.addEventListener('change', () => {
        const quality = this.qualitySelect.value;
        if (quality === 'custom') {
          return;
        }
        applyQualityProfile(
          quality,
          this.settingsContext
        );
        globalEventBus.emit(
          'graphics:quality',
          quality
        );
        this.updateSettingsUI();
      });

      row.appendChild(this.qualitySelect);

      const qualityHint = document.createElement('div');
      qualityHint.className = 'settings-hint';
      qualityHint.style.fontSize = '11px';
      qualityHint.style.color = '#8a9ba8';
      qualityHint.style.marginTop = '6px';
      qualityHint.style.lineHeight = '1.4';
      qualityHint.textContent = t('editor.graphicsQualityHint')
        || 'Syncs render sharpness, bloom, lake reflection, smoke quality, and global firework particle limit.';
      row.appendChild(qualityHint);

      profileCard.appendChild(row);
      return profileCard;
    };

    for (let i = 0; i < tabs.length; i++) {
      const tabDef = tabs[i];
      const isInitial = tabDef.key === initialTab;

      const tabBtn = document.createElement('button');
      tabBtn.type = 'button';
      tabBtn.className = 'settings-tab-btn' + (isInitial ? ' active' : '');
      tabBtn.dataset.tab = tabDef.key;
      tabBtn.title = tabDef.label;
      tabBtn.setAttribute('role', 'tab');
      tabBtn.setAttribute('aria-label', tabDef.label);
      tabBtn.setAttribute('aria-selected', isInitial ? 'true' : 'false');
      tabBtn.innerHTML = tabDef.icon;

      tabBtn.addEventListener('click', () => {
        this.switchSettingsTab(tabDef.key);
      });

      tabButtons.push(tabBtn);
      tabsBar.appendChild(tabBtn);

      const pane = document.createElement('div');
      pane.className = 'settings-tab-pane' + (isInitial ? ' active' : '');
      pane.dataset.tab = tabDef.key;

      const paneHeader = document.createElement('div');
      paneHeader.className = 'settings-pane-header';

      const paneTitle = document.createElement('div');
      paneTitle.className = 'settings-pane-title';
      paneTitle.textContent = tabDef.label;

      paneHeader.appendChild(paneTitle);
      pane.appendChild(paneHeader);

      const registeredSections = [];
      if (tabDef.key === 'graphics') {
        const profileCard = buildQualityProfileCard();
        pane.appendChild(profileCard);
        registeredSections.push({ key: 'profile', el: profileCard });
      }

      const catItems = SETTINGS_DEFINITION.filter(
        (s) => s.category === tabDef.key
      );

      const subgroups = {};
      for (const item of catItems) {
        const subKey = item.subgroup || 'default';
        if (!subgroups[subKey]) {
          subgroups[subKey] = [];
        }
        subgroups[subKey].push(item);
      }

      for (const [subKey, items] of Object.entries(subgroups)) {
        const card = document.createElement('div');
        card.className = 'settings-subgroup';
        card.dataset.sectionKey = subKey;

        const subTitleText = t(`editor.subgroup_${subKey}`);
        if (subTitleText) {
          const subHeader = document.createElement('div');
          subHeader.className = 'settings-subgroup-header';

          const badge = document.createElement('span');
          badge.className = 'settings-subgroup-badge';

          const subTitle = document.createElement('span');
          subTitle.className = 'settings-subgroup-title';
          subTitle.textContent = subTitleText;

          subHeader.appendChild(badge);
          subHeader.appendChild(subTitle);
          card.appendChild(subHeader);
        }

        for (const item of items) {
          const row = this.renderSettingItem(item);
          card.appendChild(row);
        }

        pane.appendChild(card);
        registeredSections.push({ key: subKey, title: subTitleText, el: card });
      }

      if (tabDef.key === 'workspace') {
        const guideCard = document.createElement('div');
        guideCard.className = 'settings-tool-card';
        guideCard.dataset.sectionKey = 'user_guide';

        const toolHeader = document.createElement('div');
        toolHeader.className = 'settings-tool-header';

        const toolTitle = document.createElement('div');
        toolTitle.className = 'settings-tool-title';
        toolTitle.textContent = t('editor.settingsUserGuide') || 'User Guide';

        toolHeader.appendChild(toolTitle);
        guideCard.appendChild(toolHeader);

        const toolDesc = document.createElement('div');
        toolDesc.className = 'settings-tool-desc';
        toolDesc.textContent = t('editor.settingsUserGuideDesc')
          || 'Open full user documentation, keyboard shortcuts, and workflow tutorials.';
        guideCard.appendChild(toolDesc);

        const toolBtn = document.createElement('button');
        toolBtn.type = 'button';
        toolBtn.className = 'firework-pause-button';
        toolBtn.style.background = 'linear-gradient(180deg, #11998e 0%, #38ef7d 100%)';
        toolBtn.style.border = '1px solid rgba(56, 239, 125, 0.3)';
        toolBtn.style.color = '#fff';
        toolBtn.style.alignSelf = 'flex-start';
        toolBtn.style.marginTop = '4px';
        toolBtn.textContent = t('editor.settingsUserGuide') || 'User Guide';
        toolBtn.addEventListener('click', () => {
          if (
            window.electronAPI &&
            typeof window.electronAPI.openExternal === 'function'
          ) {
            window.electronAPI.openExternal(DOCS_CONFIG.userGuideUrl);
          } else {
            window.open(
              DOCS_CONFIG.userGuideUrl,
              '_blank',
              'noopener,noreferrer'
            );
          }
        });

        guideCard.appendChild(toolBtn);
        pane.appendChild(guideCard);
        registeredSections.push({ key: 'user_guide', title: toolTitle.textContent, el: guideCard });
      }

      attachSettingsSectionJumpBar(pane, paneHeader, tabDef.key, registeredSections);
      tabPanes.push(pane);
      contentArea.appendChild(pane);
    }

    const footerActions = document.createElement('div');
    footerActions.className = 'settings-drawer-footer';

    const revertBtn = document.createElement('button');
    revertBtn.type = 'button';
    revertBtn.className = 'settings-footer-btn settings-revert-btn';
    revertBtn.textContent = t('editor.settingsRevertChanges') || 'Revert Changes';
    revertBtn.addEventListener('click', () => {
      if (this.initialSettingsSnapshot) {
        revertSettings(
          this.initialSettingsSnapshot,
          this.settingsContext
        );
        if (this.initialSettingsSnapshot.graphicsQuality) {
          globalEventBus.emit(
            'graphics:quality',
            this.initialSettingsSnapshot.graphicsQuality
          );
        }
        this.updateSettingsUI();
      }
    });

    const resetCategoryBtn = document.createElement('button');
    resetCategoryBtn.type = 'button';
    resetCategoryBtn.className = 'settings-footer-btn settings-reset-category-btn';
    resetCategoryBtn.textContent = t('editor.settingsResetCategory') || 'Reset Current Tab';
    resetCategoryBtn.addEventListener('click', () => {
      const activeTab = this.activeSettingsTab || 'graphics';
      handleResetCategory(activeTab);
    });

    const resetAllBtn = document.createElement('button');
    resetAllBtn.type = 'button';
    resetAllBtn.className = 'settings-footer-btn settings-reset-all-btn';
    resetAllBtn.textContent = t('editor.settingsResetAll') || t('editor.settingsReset') || 'Reset All Settings';
    resetAllBtn.addEventListener('click', () => {
      const confirmMsg = t('editor.settingsConfirmResetAll')
        || 'Are you sure you want to reset all settings to defaults?';
      if (
        typeof window !== 'undefined' &&
        window.confirm &&
        !window.confirm(confirmMsg)
      ) {
        return;
      }
      resetSettings(this.settingsContext);

      if (this.qualitySelect) {
        this.qualitySelect.value = 'medium';
        localStorage.setItem(
          'graphics_quality',
          'medium'
        );
        globalEventBus.emit(
          'graphics:quality',
          'medium'
        );
      }
      this.updateSettingsUI();
    });

    footerActions.appendChild(revertBtn);
    footerActions.appendChild(resetCategoryBtn);
    footerActions.appendChild(resetAllBtn);

    panel.appendChild(tabsBar);
    panel.appendChild(contentArea);
    panel.appendChild(footerActions);

    this.pauseOverlay.appendChild(panel);
    document.body.appendChild(this.pauseOverlay);
  }

  renderSettingItem(item) {
    const row = document.createElement('div');
    row.className = 'settings-row';

    const saved = localStorage.getItem(`settings_${item.key}`);
    let currentVal = item.default;
    if (saved !== null) {
      currentVal = item.type === 'checkbox'
        ? saved === 'true'
        : (item.type === 'select' ? saved : parseFloat(saved));
    }

    if (item.type === 'slider') {
      const header = document.createElement('div');
      header.className = 'settings-slider-header';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'settings-label';
      labelSpan.textContent = t(`editor.${item.key}`) || item.label;

      const isInteger = item.step >= 1;
      const valSpan = document.createElement('span');
      valSpan.className = 'settings-value';
      valSpan.textContent = isInteger
        ? Math.round(currentVal).toString()
        : currentVal.toFixed(2);

      header.appendChild(labelSpan);
      header.appendChild(valSpan);
      row.appendChild(header);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'settings-slider';
      slider.min = item.min;
      slider.max = item.max;
      slider.step = item.step;
      slider.value = currentVal;

      slider.addEventListener('input', () => {
        const val = parseFloat(slider.value);
        valSpan.textContent = isInteger
          ? Math.round(val).toString()
          : val.toFixed(2);
        item.apply(val, this.settingsContext);
      });

      slider.addEventListener('change', () => {
        const val = parseFloat(slider.value);
        localStorage.setItem(
          `settings_${item.key}`,
          val.toString()
        );
      });

      row.appendChild(slider);

      item.inputElement = slider;
      item.valueDisplayElement = valSpan;
    } else if (item.type === 'checkbox') {
      const cbLabel = document.createElement('label');
      cbLabel.className = 'settings-checkbox-label';

      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.className = 'settings-checkbox';
      checkbox.checked = currentVal;

      checkbox.addEventListener('change', () => {
        const val = checkbox.checked;
        localStorage.setItem(
          `settings_${item.key}`,
          val.toString()
        );
        item.apply(val, this.settingsContext);
        this.syncQualitySelectState();
      });

      const labelText = document.createTextNode(' ' + (t(`editor.${item.key}`) || item.label));

      cbLabel.appendChild(checkbox);
      cbLabel.appendChild(labelText);
      row.appendChild(cbLabel);

      item.inputElement = checkbox;
    } else if (item.type === 'select') {
      const header = document.createElement('div');
      header.className = 'settings-slider-header';
      header.style.marginBottom = '6px';

      const labelSpan = document.createElement('span');
      labelSpan.className = 'settings-label';
      labelSpan.textContent = t(`editor.${item.key}`) || item.label;
      header.appendChild(labelSpan);
      row.appendChild(header);

      const select = document.createElement('select');
      select.className = 'firework-pause-select';

      for (const optKey of (item.options || [])) {
        const optionElement = document.createElement('option');
        optionElement.value = optKey;
        const fullKey = `editor.${item.key}_${optKey}`;
        const transVal = t(fullKey);
        let optText = '';

        if (transVal && transVal !== fullKey) {
          optText = transVal;
        } else {
          const graphicsKey = `editor.graphics${optKey.charAt(0).toUpperCase() + optKey.slice(1)}`;
          const transGraphics = t(graphicsKey);
          if (transGraphics && transGraphics !== graphicsKey) {
            optText = transGraphics;
          } else {
            const shortKey = `editor.${optKey}`;
            const transShort = t(shortKey);
            if (transShort && transShort !== shortKey) {
              optText = transShort;
            } else {
              optText = optKey.charAt(0).toUpperCase() + optKey.slice(1);
            }
          }
        }

        optionElement.textContent = optText;
        if (optKey === currentVal) {
          optionElement.selected = true;
        }
        select.appendChild(optionElement);
      }

      select.addEventListener('change', () => {
        const val = select.value;
        localStorage.setItem(
          `settings_${item.key}`,
          val
        );
        item.apply(val, this.settingsContext);
        this.syncQualitySelectState();
      });

      row.appendChild(select);
      item.inputElement = select;
    }

    return row;
  }

  getSelectedPresetKey() {
    return this.selectedPresetKey;
  }

  getSelectedPreset() {
    if (!this.fireworkSystem?.shellPresetFactory) {
      return null;
    }

    return this.selectedPresetKey === 'random'
      ? null
      : this.fireworkSystem.shellPresetFactory.createPresetByKey(this.selectedPresetKey);
  }

  getSelectedPresetLabel() {
    return this.presetOptions.find(option => option.key === this.selectedPresetKey)?.label ?? 'Random';
  }

  isPaused() {
    return this.paused;
  }

  isSettingsOpen() {
    return this.settingsOpen;
  }

  openSettings() {
    if (this.controls && this.controls.isLocked) {
      this.controls.unlock();
    }
    this.settingsOpen = true;
    this.showPauseMenu();
    this.updatePauseToggleUI();
    this.updateStatusOverlay();
  }

  closeSettings({ resumeIfPaused = false } = {}) {
    if (!this.settingsOpen && !(resumeIfPaused && this.paused)) {
      return;
    }
    this.settingsOpen = false;
    this.hidePauseMenu();
    if (resumeIfPaused && this.paused) {
      this.paused = false;
      this.instructions.style.display = '';
    }
    this.updatePauseToggleUI();
    this.updateStatusOverlay();
  }

  toggleSettings() {
    if (this.settingsOpen) {
      this.closeSettings({ resumeIfPaused: true });
    } else {
      this.openSettings();
    }
  }

  setSimulationPaused(paused) {
    const nextPaused = Boolean(paused);
    if (this.paused === nextPaused) {
      return;
    }
    this.paused = nextPaused;
    if (this.paused) {
      this.instructions.style.display = 'none';
      if (this.controls && this.controls.isLocked) {
        this.controls.unlock();
      }
    } else {
      this.instructions.style.display = '';
    }
    this.updatePauseToggleUI();
    this.updateStatusOverlay();
  }

  toggleSimulationPause() {
    this.setSimulationPaused(!this.paused);
  }

  updatePauseToggleUI() {
    if (this.simStatusBadge) {
      const label = this.paused
        ? (t('editor.settingsStatusPaused') || 'Paused')
        : (t('editor.settingsStatusLive') || 'Live');
      this.simStatusBadge.textContent = label;
      this.simStatusBadge.classList.toggle('is-paused', this.paused);
    }
    if (this.pauseToggleBtn) {
      const label = this.paused
        ? (t('editor.settingsResumeSim') || 'Resume Simulation')
        : (t('editor.settingsPauseSim') || 'Pause Simulation');
      this.pauseToggleBtn.title = label;
      this.pauseToggleBtn.setAttribute('aria-label', label);
      this.pauseToggleBtn.setAttribute('aria-pressed', this.paused ? 'true' : 'false');
      this.pauseToggleBtn.classList.toggle('is-active', this.paused);
      this.pauseToggleBtn.innerHTML = this.paused
        ? [
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">',
          '<polygon points="6 4 20 12 6 20 6 4"></polygon>',
          '</svg>'
        ].join('')
        : [
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">',
          '<rect x="6" y="4" width="4" height="16" rx="1"></rect>',
          '<rect x="14" y="4" width="4" height="16" rx="1"></rect>',
          '</svg>'
        ].join('');
    }
  }

  setSettingsDockSide(side) {
    const normalized = side === 'right' ? 'right' : 'left';
    this.settingsDockSide = normalized;
    if (this.settingsPanel) {
      this.settingsPanel.classList.toggle('dock-right', normalized === 'right');
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('settings_dock_side', normalized);
      }
    } catch {
      // Ignore storage errors
    }
    this.updateDockSideUI();
    this._syncSettingsBodyClasses();
  }

  _syncSettingsBodyClasses() {
    if (typeof document === 'undefined' || !document.body?.classList) {
      return;
    }
    document.body.classList.toggle(
      'settings-drawer-open-left',
      Boolean(this.settingsOpen && this.settingsDockSide === 'left')
    );
  }

  toggleSettingsDockSide() {
    this.setSettingsDockSide(this.settingsDockSide === 'right' ? 'left' : 'right');
  }

  updateDockSideUI() {
    if (!this.dockSideBtn) {
      return;
    }
    const isRight = this.settingsDockSide === 'right';
    const label = isRight
      ? (t('editor.settingsDockLeft') || 'Dock Left')
      : (t('editor.settingsDockRight') || 'Dock Right');
    this.dockSideBtn.title = label;
    this.dockSideBtn.setAttribute('aria-label', label);
    this.dockSideBtn.innerHTML = isRight
      ? [
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
        ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
        ' stroke-linejoin="round">',
        '<rect x="3" y="3" width="18" height="18" rx="2"></rect>',
        '<line x1="9" y1="3" x2="9" y2="21"></line>',
        '<polyline points="15 9 12 12 15 15"></polyline>',
        '</svg>'
      ].join('')
      : [
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none"',
        ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
        ' stroke-linejoin="round">',
        '<rect x="3" y="3" width="18" height="18" rx="2"></rect>',
        '<line x1="15" y1="3" x2="15" y2="21"></line>',
        '<polyline points="9 9 12 12 9 15"></polyline>',
        '</svg>'
      ].join('');
  }

  pause() {
    if (this.paused) {
      if (!this.settingsOpen) {
        this.openSettings();
      }
      return;
    }

    this.paused = true;
    this.instructions.style.display = 'none';
    if (this.controls.isLocked) {
      this.controls.unlock();
    }
    this.settingsOpen = true;
    this.showPauseMenu();
    this.updatePauseToggleUI();
    this.updateStatusOverlay();
  }

  resume() {
    if (!this.paused && !this.settingsOpen) {
      return;
    }

    this.paused = false;
    this.settingsOpen = false;
    this.hidePauseMenu();
    this.instructions.style.display = '';
    this.updatePauseToggleUI();
    this.updateStatusOverlay();
  }

  togglePause() {
    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  updateSettingsUI() {
    for (const item of SETTINGS_DEFINITION) {
      const saved = typeof localStorage !== 'undefined'
        ? localStorage.getItem(`settings_${item.key}`)
        : null;
      let currentVal = item.default;
      if (saved !== null) {
        currentVal = item.type === 'checkbox'
          ? saved === 'true'
          : (item.type === 'select' ? saved : parseFloat(saved));
      }

      if (item.type === 'slider' && item.inputElement) {
        item.inputElement.value = currentVal;
        if (item.valueDisplayElement) {
          const isInt = item.step >= 1;
          item.valueDisplayElement.textContent = isInt
            ? Math.round(currentVal).toString()
            : currentVal.toFixed(2);
        }
      } else if (item.type === 'checkbox' && item.inputElement) {
        item.inputElement.checked = currentVal;
      } else if (item.type === 'select' && item.inputElement) {
        item.inputElement.value = currentVal;
      }
    }

    this.syncQualitySelectState();
  }

  syncQualitySelectState() {
    if (!this.qualitySelect) {
      return;
    }
    const matched = detectMatchingQualityProfile();
    if (this.customQualityOption) {
      this.customQualityOption.hidden = matched !== 'custom';
    }
    this.qualitySelect.value = matched;
  }

  showPauseMenu() {
    if (!this.pauseOverlay) {
      return;
    }

    this.settingsOpen = true;
    this.initialSettingsSnapshot = getSettingsSnapshot();
    this.updateSettingsUI();
    if (
      this.timelineEditor &&
      typeof this.timelineEditor.updateInspectorPosition === 'function'
    ) {
      this.timelineEditor.updateInspectorPosition();
    }

    if (this.settingsPanel && 'inert' in this.settingsPanel) {
      this.settingsPanel.inert = false;
    }
    this.pauseOverlay.setAttribute('aria-hidden', 'false');
    this.pauseOverlay.classList.add('is-open');
    this._syncSettingsBodyClasses();
    globalEventBus.emit(
      'settings:visibility-changed',
      {
        open: true,
        dockSide: this.settingsDockSide
      }
    );
  }

  hidePauseMenu() {
    if (!this.pauseOverlay) {
      return;
    }

    this.settingsOpen = false;
    if (this.settingsPanel) {
      this.settingsPanel.classList.remove('is-peeking');
      if ('inert' in this.settingsPanel) {
        this.settingsPanel.inert = true;
      }
    }
    this.pauseOverlay.classList.remove('is-open');
    this.pauseOverlay.setAttribute('aria-hidden', 'true');
    this._syncSettingsBodyClasses();
    globalEventBus.emit(
      'settings:visibility-changed',
      {
        open: false,
        dockSide: this.settingsDockSide
      }
    );
  }

  updateStatusOverlay() {
    if (!this.statusOverlay) return;
    const locked = this.controls.isLocked ? 'Yes' : 'No';
    const moving = this.status.moving ? 'Yes' : 'No';
    const d = this.status.diagnostics;
    const warningText = d.lastWarning === 'none' ? 'none' : d.lastWarning;
    const pauseState = this.paused ? 'Paused' : 'Live';
    const selectedSeqLabel = this.sequenceOptions.find(o => o.key === this.selectedSequenceKey)?.label ?? 'None';
    this.statusOverlay.innerHTML = `Mode: ${pauseState}<br>Locked: ${locked}<br>Moving: ${moving} (${this.status.direction})<br>Looking: ${this.status.looking ? 'Yes' : 'No'}<br>Preset: ${this.getSelectedPresetLabel()}<br>Sequence: ${selectedSeqLabel}<br>Shell: ${this.status.firework}<br>Effect: ${this.status.effect}<br>Launch/Burst: ${d.launched}/${d.bursted}<br>Fallback S/E: ${d.shapeFallbacks}/${d.effectFallbacks}<br>Warnings: ${d.warnings}<br>Last Warn: ${warningText}`;
  }

  onMouseMove(event) {
    if (!this.controls.isLocked) return;
    this.status.looking = true;
    this.updateStatusOverlay();
    clearTimeout(this.lookTimer);
    this.lookTimer = setTimeout(() => {
      this.status.looking = false;
      this.updateStatusOverlay();
    }, 150);
  }

  onKeyDown(event) {
    const target = event.target;
    const isRangeOrCheckbox = target &&
      target.tagName === 'INPUT' &&
      (target.type === 'range' || target.type === 'checkbox');
    const isEditableTarget = target &&
      !isRangeOrCheckbox &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'SELECT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable);

    if (event.code === 'Escape') {
      if (target && target.tagName === 'SELECT') {
        return;
      }
      event.preventDefault();
      if (this.controls && this.controls.isLocked) {
        this.controls.unlock();
      }
      if (this.settingsOpen) {
        this.closeSettings({ resumeIfPaused: true });
      } else if (this.timelineEditor && this.timelineEditor.visible) {
        this.timelineEditor.toggle();
      } else {
        this.togglePause();
      }
      return;
    }

    if (isEditableTarget) {
      return;
    }

    const isTimelineKey = event.code === 'KeyF' ||
      ((event.ctrlKey || event.metaKey) && event.code === 'KeyT');

    if (isTimelineKey) {
      if (this.timelineEditor && this.timelineEditor.visible) {
        event.preventDefault();
        this.timelineEditor.toggle();
        return;
      }
      const camPos = this.camera?.position ||
        (this.controls?.getObject ? this.controls.getObject().position : null);
      const isNearDesk = this.sceneManager?.isNearWorkstation?.(
        camPos
      );
      if (isNearDesk && this.timelineEditor) {
        event.preventDefault();
        if (this.sceneManager.workstationDesk) {
          this.sceneManager.workstationDesk.interact(
            this.timelineEditor,
            this.controls
          );
        } else {
          this.timelineEditor.toggle();
          if (this.controls && this.controls.isLocked) {
            this.controls.unlock();
          }
        }
        return;
      }
    }

    if (!this.controls.isLocked || this.paused) return;
    switch (event.code) {
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.shift = true;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.keys.forward = true;
        break;
      case 'ArrowLeft':
      case 'KeyA':
        this.keys.left = true;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.keys.backward = true;
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.keys.right = true;
        break;
      case 'Enter':
        if (this.showDirector) {
          if (this.showDirector.isPlaying) {
            this.showDirector.stop();
            console.log('Show stopped.');
          } else {
            const selectedSeq = this.sequenceOptions.find(o => o.key === this.selectedSequenceKey);
            if (selectedSeq && selectedSeq.script) {
              this.showDirector.loadScript(selectedSeq.script);
              this.showDirector.play();
              console.log(`Started Sequence: ${selectedSeq.label}`);
            } else {
              console.warn('No valid sequence selected.');
            }
          }
        }
        break;
    }
  }

  onKeyUp(event) {
    switch (event.code) {
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keys.shift = false;
        break;
      case 'ArrowUp':
      case 'KeyW':
        this.keys.forward = false;
        break;
      case 'ArrowLeft':
      case 'KeyA':
        this.keys.left = false;
        break;
      case 'ArrowDown':
      case 'KeyS':
        this.keys.backward = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        this.keys.right = false;
        break;
    }
  }

  setMovementStatus(direction) {
    const moving = direction !== '' && direction !== 'idle';
    this.status.moving = moving;
    this.status.direction = moving ? direction : 'idle';
    this.updateStatusOverlay();
  }

  destroy() {
    if (this._endSettingsPeek && typeof window !== 'undefined') {
      window.removeEventListener('pointerup', this._endSettingsPeek);
      window.removeEventListener('pointercancel', this._endSettingsPeek);
      window.removeEventListener('mouseup', this._endSettingsPeek);
      window.removeEventListener('blur', this._endSettingsPeek);
    }
    for (const unsubscribe of this.eventSubscriptions) {
      unsubscribe();
    }
  }
}
