/**
 * WaveCurveModal.js
 * Expanded full-screen dialog for visually choreographing firework trajectory curves,
 * launch mortar positions, burst apex heights, and firing angles in detail.
 */

import {
  DEFAULT_WAVE_POINTS,
  evaluateWaveCurve,
  sanitizeWavePoints,
  angleFromTrajectory,
  launchXFromAngle,
  resampleWavePoints,
  generateWavePreset,
  mirrorWavePoints,
  smoothPathChaikin,
  resamplePathArcLength,
  sampleCubicBezier,
  generateShapePath,
  applyApexPathToWavePoints,
  smoothWavePoints,
  applyLaunchFormation,
  scaleAndShiftLaunchSpan,
  clampLaunchAngles,
  mirrorMortarPair,
  sculptWavePoints,
  sculptBrushWeight
} from '../utils/SplineMath.js';
import { t } from '../config/lang/i18n.js';
import { globalEventBus } from '../core/EventBus.js';
import { LAUNCH_ZONE_CONFIG } from '@shell-drone/firework-engine';
import { createSvgIcon, createIconButton } from './IconHelper.js';
import {
  createSavePatternPopover,
  openPatternLibrary
} from './waveCurveLibraryHelper.js';

export class WaveCurveModal {
  /**
   * @param {Object} options
   * @param {Array} options.points Control points
   * @param {number} [options.shellCount=12] Number of shells
   * @param {Function} [options.onApply] Callback: (points) => {}
   */
  constructor(options = {}) {
    this.shellCount = Math.max(2, options.shellCount || 12);
    this.wavePreset = options.wavePreset || 'custom';
    this.points = resampleWavePoints(options.points || DEFAULT_WAVE_POINTS, this.shellCount);
    this.onApply = typeof options.onApply === 'function' ? options.onApply : () => {};

    this.selectedApexIndices = new Set([0]);
    this.selectedBaseIndices = new Set();
    this.marqueeBox = null;
    this.dragTarget = null; // { type: 'apex' | 'base', index: number }
    this.hoverTarget = null;
    this.mortarsLocked = true;
    this.mortarSymmetry = false;
    this.rackDrag = null;
    this.bottomPadding = 38;
    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 50;

    this.toolMode = 'select'; // 'select' | 'draw' | 'bezier' | 'shape' | 'sculpt'
    this.shapeType = 'circle'; // 'circle' | 'arc' | 'line' | 'heart'
    this.freehandStroke = null;
    this.shapeDraft = null;
    this.bezierState = null;
    this.bezierDragKey = null;
    this.sculptRadius = 0.16;
    this.sculptStrength = 0.55;
    this.sculptCursor = null;
    this.sculptStroke = null;
    this.toolModeButtons = {};
    this.shapeTypeButtons = {};
    this.shapeSubBar = null;
    this.sculptSubBar = null;
    this.sculptRadiusLabel = null;

    this.overlay = null;
    this.canvas = null;
    this.ctx = null;
    this.width = 720;
    this.height = 440;
    this.padding = 24;

    this.setupModal();
    this.bindEvents();
    this.render();
  }

  get selectedIndex() {
    if (this.selectedApexIndices && this.selectedApexIndices.size > 0) {
      return this.selectedApexIndices.values().next().value;
    }
    if (this.selectedBaseIndices && this.selectedBaseIndices.size > 0) {
      return this.selectedBaseIndices.values().next().value;
    }
    return 0;
  }

  set selectedIndex(idx) {
    this.selectedApexIndices = new Set(idx !== null && idx !== undefined ? [idx] : [0]);
    if (this.selectedBaseIndices) {
      this.selectedBaseIndices.clear();
    }
  }

  setupModal() {
    // Overlay backdrop
    this.overlay = document.createElement('div');
    this.overlay.className = 'wave-curve-modal-overlay';
    this.overlay.style.position = 'fixed';
    this.overlay.style.top = '0';
    this.overlay.style.left = '0';
    this.overlay.style.width = '100vw';
    this.overlay.style.height = '100vh';
    this.overlay.style.backgroundColor = 'rgba(10, 15, 25, 0.88)';
    this.overlay.style.backdropFilter = 'blur(6px)';
    this.overlay.style.display = 'flex';
    this.overlay.style.alignItems = 'center';
    this.overlay.style.justifyContent = 'center';
    this.overlay.style.zIndex = '10000';
    this.overlay.style.userSelect = 'none';

    // Modal dialog box
    const modal = document.createElement('div');
    modal.className = 'wave-curve-modal-container';
    modal.style.width = '1080px';
    modal.style.maxWidth = '95vw';
    modal.style.height = '620px';
    modal.style.maxHeight = '92vh';
    modal.style.backgroundColor = '#0d1117';
    modal.style.border = '1px solid #30363d';
    modal.style.borderRadius = '8px';
    modal.style.boxShadow = '0 12px 36px rgba(0, 0, 0, 0.65)';
    modal.style.display = 'flex';
    modal.style.flexDirection = 'column';
    modal.style.overflow = 'hidden';

    // Header
    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.alignItems = 'center';
    header.style.justifyContent = 'space-between';
    header.style.padding = '12px 18px';
    header.style.borderBottom = '1px solid #30363d';
    header.style.backgroundColor = '#161b22';

    const title = document.createElement('h3');
    title.textContent = t('editor.inspector.waveCurve.modalTitle') || 'Wave Curve Trajectory Studio';
    title.style.margin = '0';
    title.style.fontSize = '14px';
    title.style.fontWeight = 'bold';
    title.style.color = '#58a6ff';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    closeBtn.style.background = 'transparent';
    closeBtn.style.border = '1px solid #30363d';
    closeBtn.style.color = '#8b949e';
    closeBtn.style.padding = '3px 10px';
    closeBtn.style.borderRadius = '4px';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.fontSize = '11px';
    closeBtn.addEventListener('click', () => this.close());

    header.appendChild(title);
    header.appendChild(closeBtn);
    modal.appendChild(header);

    // Body: Left Canvas & Right Sidebar
    const body = document.createElement('div');
    body.style.display = 'flex';
    body.style.flex = '1';
    body.style.minHeight = '0';

    // Canvas section
    const canvasWrap = document.createElement('div');
    canvasWrap.style.flex = '1';
    canvasWrap.style.display = 'flex';
    canvasWrap.style.flexDirection = 'column';
    canvasWrap.style.padding = '14px';
    canvasWrap.style.gap = '10px';
    canvasWrap.style.borderRight = '1px solid #30363d';
    canvasWrap.style.backgroundColor = '#090d13';

    // Top Bar above Canvas: Sky / Burst Shape tools (Left) + Shape Preset & Sync (Right)
    const toolBar = this.buildToolModeBar();

    const presetSelect = document.createElement('select');
    presetSelect.className = 'wave-curve-modal-preset-select';
    presetSelect.style.height = '26px';
    presetSelect.style.padding = '0 8px';
    presetSelect.style.fontSize = '11px';
    presetSelect.style.background = '#21262d';
    presetSelect.style.color = '#c9d1d9';
    presetSelect.style.border = '1px solid #30363d';
    presetSelect.style.borderRadius = '3px';
    presetSelect.style.cursor = 'pointer';
    presetSelect.style.outline = 'none';

    const presetOptions = [
      { key: 'custom', label: t('editor.inspector.waveCurve.custom') || 'Custom' },
      { key: 'arch', label: t('editor.inspector.waveCurve.arch') || 'Arch' },
      { key: 'double_peak', label: t('editor.inspector.waveCurve.doublePeak') || 'Double Peak' },
      { key: 'wave', label: t('editor.inspector.waveCurve.wave') || 'Wave' },
      { key: 'slope', label: t('editor.inspector.waveCurve.slope') || 'Slope' },
      { key: 'v_shape', label: t('editor.inspector.waveCurve.vShape') || 'V-Shape' },
      { key: 'criss_cross', label: t('editor.inspector.waveCurve.crissCross') || 'Criss-Cross' },
      { key: 'circle', label: t('editor.inspector.waveCurve.shapeCircle') || 'Circle' },
      { key: 'arc', label: t('editor.inspector.waveCurve.shapeArc') || 'Arc' },
      { key: 'heart', label: t('editor.inspector.waveCurve.shapeHeart') || 'Heart' }
    ];

    presetOptions.forEach((p) => {
      const optionEl = document.createElement('option');
      optionEl.value = p.key;
      optionEl.textContent = p.label;
      presetSelect.appendChild(optionEl);
    });

    presetSelect.value = this.wavePreset || 'custom';
    presetSelect.addEventListener('change', (e) => {
      this.applyPreset(e.target.value);
    });
    this.presetSelect = presetSelect;

    const syncShotsBtn = document.createElement('button');
    syncShotsBtn.type = 'button';
    syncShotsBtn.textContent = (t('editor.inspector.waveCurve.syncShots') || 'Sync Shots') + ` (${this.shellCount})`;
    syncShotsBtn.style.height = '26px';
    syncShotsBtn.style.padding = '0 9px';
    syncShotsBtn.style.fontSize = '11px';
    syncShotsBtn.style.fontWeight = '600';
    syncShotsBtn.style.background = 'transparent';
    syncShotsBtn.style.color = '#58a6ff';
    syncShotsBtn.style.border = 'none';
    syncShotsBtn.style.borderRadius = '3px';
    syncShotsBtn.style.cursor = 'pointer';
    syncShotsBtn.style.transition = 'background-color 0.16s ease';
    syncShotsBtn.addEventListener('mouseenter', () => {
      syncShotsBtn.style.background = 'rgba(88, 166, 255, 0.15)';
    });
    syncShotsBtn.addEventListener('mouseleave', () => {
      syncShotsBtn.style.background = 'transparent';
    });
    syncShotsBtn.addEventListener('click', () => this.syncToShellCount());
    this.syncShotsBtn = syncShotsBtn;

    const skyPresetGroup = document.createElement('div');
    skyPresetGroup.style.display = 'inline-flex';
    skyPresetGroup.style.alignItems = 'center';
    skyPresetGroup.style.gap = '6px';
    skyPresetGroup.style.marginLeft = 'auto';
    skyPresetGroup.appendChild(presetSelect);
    skyPresetGroup.appendChild(syncShotsBtn);
    toolBar.appendChild(skyPresetGroup);

    canvasWrap.appendChild(toolBar);

    this.canvas = document.createElement('canvas');
    this.canvas.tabIndex = 0;
    this.canvas.style.width = '100%';
    this.canvas.style.flex = '1';
    this.canvas.style.backgroundColor = '#0d1117';
    this.canvas.style.borderRadius = '6px';
    this.canvas.style.border = '1px solid #21262d';
    this.canvas.style.cursor = 'crosshair';
    this.canvas.style.touchAction = 'none';
    this.canvas.style.outline = 'none';
    this.ctx = this.canvas.getContext('2d');
    canvasWrap.appendChild(this.canvas);

    // Bottom Bar below Canvas: Ground Launch Rack (Left) + Pattern Library (Right) on 1 clean row
    const presetBar = document.createElement('div');
    presetBar.className = 'wave-curve-bottom-bar';
    presetBar.style.display = 'flex';
    presetBar.style.alignItems = 'center';
    presetBar.style.justifyContent = 'space-between';
    presetBar.style.gap = '8px';

    const launchGroup = document.createElement('div');
    launchGroup.style.display = 'inline-flex';
    launchGroup.style.alignItems = 'center';
    launchGroup.style.gap = '4px';

    // Launch Formation dropdown (rearranges launchX only, preserves apex shape)
    const launchFormationSelect = document.createElement('select');
    launchFormationSelect.className = 'wave-curve-launch-formation-select';
    launchFormationSelect.style.height = '26px';
    launchFormationSelect.style.padding = '0 8px';
    launchFormationSelect.style.fontSize = '11px';
    launchFormationSelect.style.background = '#21262d';
    launchFormationSelect.style.color = '#7ee787';
    launchFormationSelect.style.border = '1px solid rgba(63, 185, 80, 0.35)';
    launchFormationSelect.style.borderRadius = '3px';
    launchFormationSelect.style.cursor = 'pointer';
    launchFormationSelect.style.outline = 'none';
    launchFormationSelect.title =
      t('editor.inspector.waveCurve.launchFormationTitle') ||
      'Rearrange ground launch positions while keeping burst shape';

    const formationOptions = [
      { key: '', label: t('editor.inspector.waveCurve.launchFormation') || 'Launch Rack' },
      { key: 'vertical', label: t('editor.inspector.waveCurve.launchVertical') || 'Vertical Match' },
      { key: 'single_point', label: t('editor.inspector.waveCurve.launchSingleFan') || 'Single Point Fan' },
      { key: 'spread', label: t('editor.inspector.waveCurve.launchSpread') || 'Even Spread' },
      { key: 'pods_2', label: t('editor.inspector.waveCurve.launchPods2') || '2 Barge Pods' },
      { key: 'pods_3', label: t('editor.inspector.waveCurve.launchPods3') || '3 Barge Pods' },
      { key: 'pods_5', label: t('editor.inspector.waveCurve.launchPods5') || '5 Barge Pods' },
      { key: 'cross', label: t('editor.inspector.waveCurve.launchCross') || 'X-Cross Weave' },
      { key: 'alternate_pods', label: t('editor.inspector.waveCurve.launchAlternate') || 'Alternate Pods' }
    ];
    formationOptions.forEach((opt) => {
      const optEl = document.createElement('option');
      optEl.value = opt.key;
      optEl.textContent = opt.label;
      launchFormationSelect.appendChild(optEl);
    });
    launchFormationSelect.addEventListener('change', (e) => {
      const mode = e.target.value;
      if (mode) {
        this.applyLaunchFormationMode(mode);
        launchFormationSelect.value = '';
      }
    });
    launchGroup.appendChild(launchFormationSelect);

    const lockBtn = document.createElement('button');
    lockBtn.type = 'button';
    lockBtn.className = 'inspector-icon-btn';
    lockBtn.style.width = '26px';
    lockBtn.style.height = '26px';
    lockBtn.style.padding = '0';
    lockBtn.style.display = 'inline-flex';
    lockBtn.style.alignItems = 'center';
    lockBtn.style.justifyContent = 'center';
    lockBtn.style.border = 'none';
    lockBtn.style.borderRadius = '3px';
    lockBtn.style.cursor = 'pointer';
    lockBtn.style.boxSizing = 'border-box';
    lockBtn.style.transition = 'background-color 0.16s ease, color 0.16s ease';

    const updateLockLabel = () => {
      lockBtn.innerHTML = '';
      const icon = createSvgIcon(this.mortarsLocked ? 'lock' : 'unlock', 13);
      lockBtn.appendChild(icon);
      const title = this.mortarsLocked
        ? (t('editor.inspector.waveCurve.unlockMortars') || 'Unlock Mortars')
        : (t('editor.inspector.waveCurve.lockMortars') || 'Lock Mortars');
      lockBtn.title = title;
      lockBtn.setAttribute('aria-label', title);
      lockBtn.style.background = this.mortarsLocked ? 'rgba(88, 166, 255, 0.18)' : 'transparent';
      lockBtn.style.color = this.mortarsLocked ? '#58a6ff' : '#8b949e';
    };
    updateLockLabel();
    lockBtn.addEventListener('click', () => {
      this.mortarsLocked = !this.mortarsLocked;
      updateLockLabel();
    });
    launchGroup.appendChild(lockBtn);

    // Live Mortar Symmetry toggle (flat borderless SVG icon)
    const symBtn = document.createElement('button');
    symBtn.type = 'button';
    symBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="3" x2="12" y2="21" stroke-dasharray="2 2"/><polyline points="7 8 3 12 7 16"/><polyline points="17 8 21 12 17 16"/></svg>';
    const symTitle =
      t('editor.inspector.waveCurve.mortarSymmetry') ||
      'Toggle Live Mortar Symmetry';
    symBtn.title = symTitle;
    if (typeof symBtn.setAttribute === 'function') {
      symBtn.setAttribute('aria-label', symTitle);
      symBtn.setAttribute('data-launch-action', 'symmetry');
    }
    symBtn.style.width = '26px';
    symBtn.style.height = '26px';
    symBtn.style.padding = '0';
    symBtn.style.display = 'inline-flex';
    symBtn.style.alignItems = 'center';
    symBtn.style.justifyContent = 'center';
    symBtn.style.background = 'transparent';
    symBtn.style.border = 'none';
    symBtn.style.borderRadius = '3px';
    symBtn.style.color = '#8b949e';
    symBtn.style.cursor = 'pointer';
    symBtn.style.transition = 'background-color 0.16s ease, color 0.16s ease';
    const updateSymStyle = () => {
      symBtn.style.background = this.mortarSymmetry ? 'rgba(0, 229, 255, 0.18)' : 'transparent';
      symBtn.style.color = this.mortarSymmetry ? '#00e5ff' : '#8b949e';
    };
    symBtn.addEventListener('click', () => {
      this.mortarSymmetry = !this.mortarSymmetry;
      updateSymStyle();
    });
    this.mortarSymmetryBtn = symBtn;
    launchGroup.appendChild(symBtn);

    // 1-Click Safe Angle Clamp (<= 45 deg)
    const clampAngleBtn = document.createElement('button');
    clampAngleBtn.type = 'button';
    clampAngleBtn.innerHTML =
      '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19h16"/><path d="M12 19L6 7"/><path d="M12 19l6-12"/><path d="M9.5 14a4 4 0 0 1 5 0"/></svg>';
    const clampTitle =
      t('editor.inspector.waveCurve.clampAngles') ||
      'Clamp Firing Angles to Safe 45 deg Limit';
    clampAngleBtn.title = clampTitle;
    if (typeof clampAngleBtn.setAttribute === 'function') {
      clampAngleBtn.setAttribute('aria-label', clampTitle);
      clampAngleBtn.setAttribute('data-launch-action', 'clamp-angles');
    }
    clampAngleBtn.style.width = '26px';
    clampAngleBtn.style.height = '26px';
    clampAngleBtn.style.padding = '0';
    clampAngleBtn.style.display = 'inline-flex';
    clampAngleBtn.style.alignItems = 'center';
    clampAngleBtn.style.justifyContent = 'center';
    clampAngleBtn.style.background = 'transparent';
    clampAngleBtn.style.border = 'none';
    clampAngleBtn.style.borderRadius = '3px';
    clampAngleBtn.style.color = '#f59e0b';
    clampAngleBtn.style.cursor = 'pointer';
    clampAngleBtn.style.transition = 'background-color 0.16s ease';
    clampAngleBtn.addEventListener('mouseenter', () => {
      clampAngleBtn.style.background = 'rgba(245, 158, 11, 0.16)';
    });
    clampAngleBtn.addEventListener('mouseleave', () => {
      clampAngleBtn.style.background = 'transparent';
    });
    clampAngleBtn.addEventListener('click', () => this.clampSafeAngles(45));
    launchGroup.appendChild(clampAngleBtn);

    const resetMortarsBtn = createIconButton({
      icon: 'reset',
      iconSize: 13,
      color: '#8b949e',
      hoverColor: '#58a6ff',
      hoverBg: 'rgba(255, 255, 255, 0.08)',
      title: t('editor.inspector.waveCurve.resetMortars') || 'Reset Mortars',
      onClick: () => this.resetMortars()
    });
    resetMortarsBtn.style.background = 'transparent';
    resetMortarsBtn.style.border = 'none';
    resetMortarsBtn.style.borderRadius = '3px';
    launchGroup.appendChild(resetMortarsBtn);

    presetBar.appendChild(launchGroup);

    const libraryGroup = document.createElement('div');
    libraryGroup.style.display = 'inline-flex';
    libraryGroup.style.alignItems = 'center';
    libraryGroup.style.gap = '6px';
    libraryGroup.style.marginLeft = 'auto';

    const savePopover = createSavePatternPopover({
      getPatternData: () => ({
        points: this.getCleanPoints(),
        shellCount: this.shellCount,
        mortarsLocked: this.mortarsLocked
      })
    });

    const savePatternBtn = document.createElement('button');
    savePatternBtn.type = 'button';
    savePatternBtn.className = 'wave-curve-modal-save-btn';
    savePatternBtn.textContent = t('editor.patternLibrary.saveToLibrary') || 'Save to Library';
    savePatternBtn.style.height = '26px';
    savePatternBtn.style.padding = '0 9px';
    savePatternBtn.style.fontSize = '11px';
    savePatternBtn.style.fontWeight = '600';
    savePatternBtn.style.background = 'transparent';
    savePatternBtn.style.color = '#3fb950';
    savePatternBtn.style.border = 'none';
    savePatternBtn.style.borderRadius = '3px';
    savePatternBtn.style.cursor = 'pointer';
    savePatternBtn.style.transition = 'background-color 0.16s ease';
    savePatternBtn.addEventListener('mouseenter', () => {
      savePatternBtn.style.background = 'rgba(63, 185, 80, 0.15)';
    });
    savePatternBtn.addEventListener('mouseleave', () => {
      savePatternBtn.style.background = 'transparent';
    });
    savePatternBtn.addEventListener('click', () => savePopover.toggle());
    libraryGroup.appendChild(savePatternBtn);

    const libraryBtn = document.createElement('button');
    libraryBtn.type = 'button';
    libraryBtn.className = 'wave-curve-modal-library-btn';
    libraryBtn.textContent = t('editor.patternLibrary.openLibrary') || 'Pattern Library';
    libraryBtn.style.height = '26px';
    libraryBtn.style.padding = '0 9px';
    libraryBtn.style.fontSize = '11px';
    libraryBtn.style.fontWeight = '600';
    libraryBtn.style.background = 'transparent';
    libraryBtn.style.color = '#58a6ff';
    libraryBtn.style.border = 'none';
    libraryBtn.style.borderRadius = '3px';
    libraryBtn.style.cursor = 'pointer';
    libraryBtn.style.transition = 'background-color 0.16s ease';
    libraryBtn.addEventListener('mouseenter', () => {
      libraryBtn.style.background = 'rgba(88, 166, 255, 0.15)';
    });
    libraryBtn.addEventListener('mouseleave', () => {
      libraryBtn.style.background = 'transparent';
    });
    libraryBtn.addEventListener('click', () => {
      openPatternLibrary({
        currentShellCount: this.shellCount,
        onApplyPattern: (resampledPoints, targetCount) => {
          this.pushHistory();
          this.shellCount = targetCount;
          this.wavePreset = 'custom';
          if (this.presetSelect) this.presetSelect.value = 'custom';
          this.points = resampledPoints;
          this.selectedIndex = 0;
          syncShotsBtn.textContent = (t('editor.inspector.waveCurve.syncShots') || 'Sync Shots') + ` (${this.shellCount})`;
          this.render();
          this.renderSidebar();
        }
      });
    });
    libraryGroup.appendChild(libraryBtn);
    presetBar.appendChild(libraryGroup);

    canvasWrap.appendChild(presetBar);
    canvasWrap.appendChild(savePopover.element);
    body.appendChild(canvasWrap);

    // Sidebar section for numeric controls & point list
    const sidebar = document.createElement('div');
    sidebar.style.width = '320px';
    sidebar.style.display = 'flex';
    sidebar.style.flexDirection = 'column';
    sidebar.style.backgroundColor = '#161b22';
    sidebar.style.padding = '14px';
    sidebar.style.gap = '12px';
    sidebar.style.overflowY = 'auto';

    this.sidebarContent = sidebar;
    body.appendChild(sidebar);
    modal.appendChild(body);

    // Footer actions
    const footer = document.createElement('div');
    footer.style.display = 'flex';
    footer.style.alignItems = 'center';
    footer.style.justifyContent = 'space-between';
    footer.style.padding = '12px 18px';
    footer.style.borderTop = '1px solid #30363d';
    footer.style.backgroundColor = '#161b22';

    const hint = document.createElement('span');
    hint.textContent = t('editor.inspector.waveCurve.hint') ||
      'Drag burst apex to set height and position, drag ground base to set launch point.';
    hint.style.fontSize = '11px';
    hint.style.color = '#8b949e';
    this.footerHintEl = hint;

    const btnGroup = document.createElement('div');
    btnGroup.style.display = 'flex';
    btnGroup.style.gap = '8px';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.style.padding = '5px 14px';
    cancelBtn.style.fontSize = '12px';
    cancelBtn.style.backgroundColor = '#21262d';
    cancelBtn.style.color = '#c9d1d9';
    cancelBtn.style.border = '1px solid #30363d';
    cancelBtn.style.borderRadius = '4px';
    cancelBtn.style.cursor = 'pointer';
    cancelBtn.addEventListener('click', () => this.close());

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'wave-curve-apply-btn';
    applyBtn.textContent = t('editor.inspector.waveCurve.applyAndClose') || 'Apply & Close';
    applyBtn.style.padding = '5px 16px';
    applyBtn.style.fontSize = '12px';
    applyBtn.style.fontWeight = 'bold';
    applyBtn.style.backgroundColor = '#238636';
    applyBtn.style.color = '#ffffff';
    applyBtn.style.border = '1px solid rgba(240, 246, 252, 0.1)';
    applyBtn.style.borderRadius = '4px';
    applyBtn.style.cursor = 'pointer';
    applyBtn.addEventListener('click', () => {
      this._appliedOnClose = true;
      this.onApply(this.getCleanPoints(), this.shellCount, this.wavePreset);
      globalEventBus.emit('waveCurve:applied', {
        shellCount: this.shellCount,
        wavePreset: this.wavePreset
      });
      this.close();
    });

    btnGroup.appendChild(cancelBtn);
    btnGroup.appendChild(applyBtn);
    footer.appendChild(hint);
    footer.appendChild(btnGroup);
    modal.appendChild(footer);

    this.overlay.appendChild(modal);
    document.body.appendChild(this.overlay);

    this.updateSidebar();
    globalEventBus.emit('waveCurve:modal-opened', {
      modal: this
    });
  }

  updateSidebar() {
    if (!this.sidebarContent) return;
    this.sidebarContent.innerHTML = '';

    if (this.selectedApexIndices.size > 1) {
      const card = document.createElement('div');
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.gap = '12px';
      card.style.backgroundColor = '#0d1117';
      card.style.padding = '12px';
      card.style.borderRadius = '6px';
      card.style.border = '1px solid #388bfd';

      const cardTitle = document.createElement('div');
      cardTitle.style.display = 'flex';
      cardTitle.style.justifyContent = 'space-between';
      cardTitle.style.alignItems = 'center';
      cardTitle.style.fontWeight = 'bold';
      cardTitle.style.fontSize = '12px';
      cardTitle.style.color = '#58a6ff';

      const titleText = document.createElement('span');
      titleText.textContent = `${this.selectedApexIndices.size} ${t('editor.inspector.waveCurve.batchSelected') || 'Shells Selected - Batch'}`;
      cardTitle.appendChild(titleText);

      // Select All / Deselect buttons
      const selActions = document.createElement('div');
      selActions.style.display = 'flex';
      selActions.style.gap = '4px';

      const selectAllBtn = document.createElement('button');
      selectAllBtn.type = 'button';
      selectAllBtn.textContent = 'All';
      selectAllBtn.style.padding = '2px 6px';
      selectAllBtn.style.fontSize = '10px';
      selectAllBtn.style.background = '#21262d';
      selectAllBtn.style.color = '#c9d1d9';
      selectAllBtn.style.border = '1px solid #30363d';
      selectAllBtn.style.borderRadius = '3px';
      selectAllBtn.style.cursor = 'pointer';
      selectAllBtn.addEventListener('click', () => {
        this.selectedApexIndices = new Set(this.points.map((_, i) => i));
        this.selectedBaseIndices.clear();
        this.render();
        this.updateSidebar();
      });

      const clearSelBtn = document.createElement('button');
      clearSelBtn.type = 'button';
      clearSelBtn.textContent = '1';
      clearSelBtn.style.padding = '2px 6px';
      clearSelBtn.style.fontSize = '10px';
      clearSelBtn.style.background = '#21262d';
      clearSelBtn.style.color = '#c9d1d9';
      clearSelBtn.style.border = '1px solid #30363d';
      clearSelBtn.style.borderRadius = '3px';
      clearSelBtn.style.cursor = 'pointer';
      clearSelBtn.addEventListener('click', () => {
        this.selectedApexIndices = new Set([0]);
        this.selectedBaseIndices.clear();
        this.render();
        this.updateSidebar();
      });

      const mirrorSelBtn = document.createElement('button');
      mirrorSelBtn.type = 'button';
      mirrorSelBtn.textContent = t('editor.inspector.waveCurve.mirror') || 'Mirror';
      mirrorSelBtn.title = t('editor.inspector.waveCurve.mirror') || 'Mirror Selected';
      mirrorSelBtn.style.padding = '2px 6px';
      mirrorSelBtn.style.fontSize = '10px';
      mirrorSelBtn.style.background = '#21262d';
      mirrorSelBtn.style.color = '#c9d1d9';
      mirrorSelBtn.style.border = '1px solid #30363d';
      mirrorSelBtn.style.borderRadius = '3px';
      mirrorSelBtn.style.cursor = 'pointer';
      mirrorSelBtn.addEventListener('click', () => {
        this.mirrorCurve();
      });

      selActions.appendChild(selectAllBtn);
      selActions.appendChild(clearSelBtn);
      selActions.appendChild(mirrorSelBtn);
      cardTitle.appendChild(selActions);
      card.appendChild(cardTitle);

      // 1. Batch Burst Altitude Nudges
      const altRow = document.createElement('div');
      altRow.style.display = 'flex';
      altRow.style.flexDirection = 'column';
      altRow.style.gap = '4px';

      const altHeader = document.createElement('div');
      altHeader.style.fontSize = '11px';
      altHeader.style.color = '#8b949e';
      altHeader.textContent = t('editor.inspector.waveCurve.batchAltitude') || 'Batch Altitude Adjust';

      const altNudgeBar = document.createElement('div');
      altNudgeBar.style.display = 'flex';
      altNudgeBar.style.gap = '4px';

      const addAltNudge = (lbl, deltaRatio) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = lbl;
        b.style.flex = '1';
        b.style.padding = '3px 4px';
        b.style.fontSize = '10px';
        b.style.fontFamily = 'monospace';
        b.style.backgroundColor = '#21262d';
        b.style.border = '1px solid #30363d';
        b.style.color = '#c9d1d9';
        b.style.borderRadius = '3px';
        b.style.cursor = 'pointer';
        b.addEventListener('click', () => {
          this.selectedApexIndices.forEach((idx) => {
            const p = this.points[idx];
            p.y = Math.max(0.0, Math.min(1.0, p.y + deltaRatio));
            if (!this.mortarsLocked) {
              p.launchX = p.x;
              p.angle = 0.0;
            } else {
              p.angle = angleFromTrajectory(p.launchX ?? p.x, p.x, p.y);
            }
          });
          this.render();
          this.updateSidebar();
        });
        return b;
      };

      altNudgeBar.appendChild(addAltNudge('-10%', -0.10));
      altNudgeBar.appendChild(addAltNudge('-5%', -0.05));
      altNudgeBar.appendChild(addAltNudge('+5%', 0.05));
      altNudgeBar.appendChild(addAltNudge('+10%', 0.10));
      altRow.appendChild(altHeader);
      altRow.appendChild(altNudgeBar);
      card.appendChild(altRow);

      // 2. Batch Angle Nudges
      const angleRow = document.createElement('div');
      angleRow.style.display = 'flex';
      angleRow.style.flexDirection = 'column';
      angleRow.style.gap = '4px';

      const angleHeader = document.createElement('div');
      angleHeader.style.fontSize = '11px';
      angleHeader.style.color = '#8b949e';
      angleHeader.textContent = t('editor.inspector.waveCurve.batchAngle') || 'Batch Angle Adjust';

      const angleNudgeBar = document.createElement('div');
      angleNudgeBar.style.display = 'flex';
      angleNudgeBar.style.gap = '4px';

      const addAngleNudge = (lbl, deltaDeg) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = lbl;
        b.style.flex = '1';
        b.style.padding = '3px 4px';
        b.style.fontSize = '10px';
        b.style.fontFamily = 'monospace';
        b.style.backgroundColor = '#21262d';
        b.style.border = '1px solid #30363d';
        b.style.color = '#c9d1d9';
        b.style.borderRadius = '3px';
        b.style.cursor = 'pointer';
        b.addEventListener('click', () => {
          this.selectedApexIndices.forEach((idx) => {
            const p = this.points[idx];
            if (deltaDeg === 0) {
              p.angle = 0.0;
            } else {
              const currentDeg = (p.angle * 180) / Math.PI;
              const nextDeg = Math.max(-80, Math.min(80, currentDeg + deltaDeg));
              p.angle = (nextDeg * Math.PI) / 180;
            }
            p.launchX = launchXFromAngle(p.x, p.y, p.angle);
          });
          this.render();
          this.updateSidebar();
        });
        return b;
      };

      angleNudgeBar.appendChild(addAngleNudge('-5°', -5));
      angleNudgeBar.appendChild(addAngleNudge('-1°', -1));
      angleNudgeBar.appendChild(addAngleNudge('0°', 0));
      angleNudgeBar.appendChild(addAngleNudge('+1°', 1));
      angleNudgeBar.appendChild(addAngleNudge('+5°', 5));
      angleRow.appendChild(angleHeader);
      angleRow.appendChild(angleNudgeBar);
      card.appendChild(angleRow);

      // 3. Batch Launch Origin Nudges
      const baseRow = document.createElement('div');
      baseRow.style.display = 'flex';
      baseRow.style.flexDirection = 'column';
      baseRow.style.gap = '4px';

      const baseHeader = document.createElement('div');
      baseHeader.style.fontSize = '11px';
      baseHeader.style.color = '#8b949e';
      baseHeader.textContent = t('editor.inspector.waveCurve.batchLaunch') || 'Batch Launch Origin Adjust';

      const baseNudgeBar = document.createElement('div');
      baseNudgeBar.style.display = 'flex';
      baseNudgeBar.style.gap = '4px';

      const addBaseNudge = (lbl, deltaX) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = lbl;
        b.style.flex = '1';
        b.style.padding = '3px 4px';
        b.style.fontSize = '10px';
        b.style.fontFamily = 'monospace';
        b.style.backgroundColor = '#21262d';
        b.style.border = '1px solid #30363d';
        b.style.color = '#c9d1d9';
        b.style.borderRadius = '3px';
        b.style.cursor = 'pointer';
        b.addEventListener('click', () => {
          this.selectedApexIndices.forEach((idx) => {
            const p = this.points[idx];
            p.launchX = Math.max(0.0, Math.min(1.0, (p.launchX ?? p.x) + deltaX));
            p.angle = angleFromTrajectory(p.launchX, p.x, p.y);
          });
          this.render();
          this.updateSidebar();
        });
        return b;
      };

      baseNudgeBar.appendChild(addBaseNudge('-10%', -0.10));
      baseNudgeBar.appendChild(addBaseNudge('-5%', -0.05));
      baseNudgeBar.appendChild(addBaseNudge('+5%', 0.05));
      baseNudgeBar.appendChild(addBaseNudge('+10%', 0.10));
      baseRow.appendChild(baseHeader);
      baseRow.appendChild(baseNudgeBar);
      card.appendChild(baseRow);

      // 4. Delete selected shells button
      const delSelectedBtn = document.createElement('button');
      delSelectedBtn.type = 'button';
      delSelectedBtn.textContent = `${t('editor.inspector.waveCurve.deleteSelected') || 'Delete Selected'} (${this.selectedApexIndices.size})`;
      delSelectedBtn.style.padding = '5px 8px';
      delSelectedBtn.style.fontSize = '11px';
      delSelectedBtn.style.backgroundColor = 'rgba(248, 81, 73, 0.15)';
      delSelectedBtn.style.color = '#f85149';
      delSelectedBtn.style.border = '1px solid rgba(248, 81, 73, 0.4)';
      delSelectedBtn.style.borderRadius = '4px';
      delSelectedBtn.style.cursor = 'pointer';
      delSelectedBtn.addEventListener('click', () => {
        this.removePoint();
      });
      card.appendChild(delSelectedBtn);

      this.sidebarContent.appendChild(card);
      return;
    }

    const selIndex = this.selectedIndex ?? 0;
    const pt = this.points[selIndex] || this.points[0];
    if (!pt) return;

    const deg = Math.round(pt.angle * 180 / Math.PI);
    const minBurstY = LAUNCH_ZONE_CONFIG.minBurstY ?? 0.5;
    const maxBurstY = LAUNCH_ZONE_CONFIG.maxBurstY ?? 300;
    const heightMeters = Math.round(minBurstY + pt.y * (maxBurstY - minBurstY));

    const card = document.createElement('div');
    card.style.display = 'flex';
    card.style.flexDirection = 'column';
    card.style.gap = '10px';
    card.style.backgroundColor = '#0d1117';
    card.style.padding = '12px';
    card.style.borderRadius = '6px';
    card.style.border = '1px solid #30363d';

    const cardTitle = document.createElement('div');
    cardTitle.style.display = 'flex';
    cardTitle.style.justifyContent = 'space-between';
    cardTitle.style.alignItems = 'center';
    cardTitle.style.fontWeight = 'bold';
    cardTitle.style.fontSize = '12px';
    cardTitle.style.color = '#58a6ff';

    const titleText = document.createElement('span');
    titleText.textContent = `${t('editor.inspector.waveCurve.shot') || 'Shot'} #${selIndex + 1} of ${this.points.length}`;
    cardTitle.appendChild(titleText);

    const titleActions = document.createElement('div');
    titleActions.style.display = 'flex';
    titleActions.style.alignItems = 'center';
    titleActions.style.gap = '4px';

    const addBtn = createIconButton({
      icon: 'plus',
      iconSize: 12,
      color: '#3fb950',
      hoverColor: '#ffffff',
      hoverBg: '#238636',
      title: t('editor.inspector.waveCurve.addPoint') || 'Add Shell',
      onClick: () => this.addPoint()
    });
    addBtn.style.width = '22px';
    addBtn.style.height = '22px';

    const delBtn = createIconButton({
      icon: 'minus',
      iconSize: 12,
      color: '#f85149',
      hoverColor: '#ffffff',
      hoverBg: 'rgba(248, 81, 73, 0.3)',
      title: t('editor.inspector.waveCurve.deletePoint') || 'Delete Shell',
      onClick: () => this.removePoint()
    });
    delBtn.style.width = '22px';
    delBtn.style.height = '22px';

    titleActions.appendChild(addBtn);
    titleActions.appendChild(delBtn);
    cardTitle.appendChild(titleActions);
    card.appendChild(cardTitle);

    // 1. Launch Origin X
    const launchRow = this.createSliderRow(
      t('editor.inspector.waveCurve.launchBase') || 'Launch Origin',
      `${Math.round(pt.launchX * 100)}%`,
      pt.launchX,
      0,
      1,
      0.01,
      (val) => {
        pt.launchX = val;
        pt.angle = angleFromTrajectory(pt.launchX, pt.x, pt.y);
        this.render();
        this.updateSidebar();
      }
    );
    card.appendChild(launchRow);

    // 2. Burst Apex X
    const apexXRow = this.createSliderRow(
      (t('editor.inspector.waveCurve.burstApex') || 'Burst Apex') + ' X',
      `${Math.round(pt.x * 100)}%`,
      pt.x,
      0,
      1,
      0.01,
      (val) => {
        pt.x = Math.max(0.0, Math.min(1.0, val));
        pt.angle = angleFromTrajectory(pt.launchX, pt.x, pt.y);
        this.render();
        this.updateSidebar();
      }
    );
    card.appendChild(apexXRow);

    // 3. Burst Altitude Y
    const apexYRow = this.createSliderRow(
      (t('editor.inspector.waveCurve.burstApex') || 'Burst Apex') + ` (${heightMeters}m)`,
      `${Math.round(pt.y * 100)}%`,
      pt.y,
      0,
      1,
      0.01,
      (val) => {
        pt.y = val;
        pt.angle = angleFromTrajectory(pt.launchX, pt.x, pt.y);
        this.render();
        this.updateSidebar();
      }
    );
    card.appendChild(apexYRow);

    // 4. Launch Angle (with nudge buttons)
    const angleRow = document.createElement('div');
    angleRow.style.display = 'flex';
    angleRow.style.flexDirection = 'column';
    angleRow.style.gap = '4px';

    const angleHeader = document.createElement('div');
    angleHeader.style.display = 'flex';
    angleHeader.style.justifyContent = 'space-between';
    angleHeader.style.fontSize = '11px';
    angleHeader.style.color = '#c9d1d9';
    angleHeader.innerHTML = `<span>${t('editor.inspector.waveCurve.angle') || 'Launch Angle'}</span><span style="font-family: monospace; color: #ff7b72;">${deg > 0 ? '+' : ''}${deg}°</span>`;

    const nudgeBar = document.createElement('div');
    nudgeBar.style.display = 'flex';
    nudgeBar.style.gap = '4px';

    const addNudge = (lbl, delta) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = lbl;
      b.style.flex = '1';
      b.style.padding = '2px 4px';
      b.style.fontSize = '10px';
      b.style.fontFamily = 'monospace';
      b.style.backgroundColor = '#21262d';
      b.style.border = '1px solid #30363d';
      b.style.color = '#c9d1d9';
      b.style.borderRadius = '3px';
      b.style.cursor = 'pointer';
      b.addEventListener('click', () => {
        this.pushHistory();
        let newDeg = (delta === 0) ? 0 : deg + delta;
        newDeg = Math.max(-80, Math.min(80, newDeg));
        pt.angle = (newDeg * Math.PI) / 180;
        pt.launchX = launchXFromAngle(pt.x, pt.y, pt.angle);
        this.render();
        this.updateSidebar();
      });
      return b;
    };

    nudgeBar.appendChild(addNudge('-5°', -5));
    nudgeBar.appendChild(addNudge('-1°', -1));
    nudgeBar.appendChild(addNudge('0°', 0));
    nudgeBar.appendChild(addNudge('+1°', 1));
    nudgeBar.appendChild(addNudge('+5°', 5));

    angleRow.appendChild(angleHeader);
    angleRow.appendChild(nudgeBar);
    card.appendChild(angleRow);

    this.sidebarContent.appendChild(card);
  }

  createSliderRow(label, displayVal, val, min, max, step, onChange) {
    const row = document.createElement('div');
    row.style.display = 'flex';
    row.style.flexDirection = 'column';
    row.style.gap = '3px';

    const header = document.createElement('div');
    header.style.display = 'flex';
    header.style.justifyContent = 'space-between';
    header.style.fontSize = '11px';
    header.style.color = '#8b949e';
    header.innerHTML = `<span>${label}</span><span style="font-family: monospace; color: #58a6ff;">${displayVal}</span>`;

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(val);
    slider.style.width = '100%';
    slider.style.accentColor = '#58a6ff';
    slider.addEventListener('input', (e) => {
      onChange(parseFloat(e.target.value));
    });

    row.appendChild(header);
    row.appendChild(slider);
    return row;
  }

  buildToolModeBar() {
    const bar = document.createElement('div');
    bar.className = 'wave-curve-tool-bar';
    bar.style.display = 'flex';
    bar.style.alignItems = 'center';
    bar.style.gap = '4px';
    bar.style.flexWrap = 'wrap';

    const TOOL_ICONS = {
      select:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3l14 9-6.5 1.5L10 20 5 3z"/></svg>',
      draw:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z"/></svg>',
      bezier:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18C6 6 18 6 20 18"/><circle cx="4" cy="18" r="2"/><circle cx="20" cy="18" r="2"/><circle cx="8" cy="7" r="1.5"/><circle cx="16" cy="7" r="1.5"/><line x1="4" y1="18" x2="8" y2="7"/><line x1="20" y1="18" x2="16" y2="7"/></svg>',
      shape:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"/></svg>',
      sculpt:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="7" stroke-dasharray="3 2.5"/><path d="M12 8v8"/><path d="M9.5 10.5L12 8l2.5 2.5"/><path d="M9.5 13.5L12 16l2.5-2.5"/></svg>',
      smooth:
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16c3-8 6-8 9 0s6 8 9 0"/></svg>',
      circle:
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg>',
      arc:
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 17a8 8 0 0 1 16 0"/></svg>',
      line:
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="18" x2="20" y2="6"/></svg>',
      heart:
        '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.5-8.5-9A5 5 0 0 1 12 6a5 5 0 0 1 8.5 5c-1.5 4.5-8.5 9-8.5 9z"/></svg>'
    };

    const makeFlatIconBtn = (svg, title, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerHTML = svg;
      btn.title = title;
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-label', title);
      }
      btn.style.width = '28px';
      btn.style.height = '28px';
      btn.style.padding = '0';
      btn.style.display = 'inline-flex';
      btn.style.alignItems = 'center';
      btn.style.justifyContent = 'center';
      btn.style.background = 'transparent';
      btn.style.border = 'none';
      btn.style.borderRadius = '3px';
      btn.style.color = '#8b949e';
      btn.style.cursor = 'pointer';
      btn.style.transition = 'background-color 0.16s ease, color 0.16s ease';
      btn.addEventListener('click', onClick);
      return btn;
    };

    const modes = [
      { key: 'select', label: t('editor.inspector.waveCurve.toolSelect') || 'Select Points' },
      { key: 'draw', label: t('editor.inspector.waveCurve.toolDraw') || 'Freehand Smooth Draw' },
      { key: 'bezier', label: t('editor.inspector.waveCurve.toolBezier') || 'Bezier Curve Handles' },
      { key: 'shape', label: t('editor.inspector.waveCurve.toolShape') || 'Draw Geometric Shape' },
      { key: 'sculpt', label: t('editor.inspector.waveCurve.toolSculpt') || 'Sculpt Brush' }
    ];

    modes.forEach((m) => {
      const btn = makeFlatIconBtn(TOOL_ICONS[m.key], m.label, () => {
        this.setToolMode(m.key);
      });
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('data-tool-mode', m.key);
      }
      this.toolModeButtons[m.key] = btn;
      bar.appendChild(btn);
    });

    const sep = document.createElement('div');
    sep.style.width = '1px';
    sep.style.height = '18px';
    sep.style.background = '#30363d';
    sep.style.margin = '0 4px';
    bar.appendChild(sep);

    const smoothBtn = makeFlatIconBtn(
      TOOL_ICONS.smooth,
      t('editor.inspector.waveCurve.toolSmooth') || 'Smooth Curve',
      () => this.smoothCurrentCurve()
    );
    if (typeof smoothBtn.setAttribute === 'function') {
      smoothBtn.setAttribute('data-tool-action', 'smooth');
    }
    smoothBtn.addEventListener('mouseenter', () => {
      smoothBtn.style.background = 'rgba(0, 229, 255, 0.14)';
      smoothBtn.style.color = '#00e5ff';
    });
    smoothBtn.addEventListener('mouseleave', () => {
      smoothBtn.style.background = 'transparent';
      smoothBtn.style.color = '#8b949e';
    });
    bar.appendChild(smoothBtn);

    const mirrorTopBtn = createIconButton({
      icon: 'mirror',
      iconSize: 14,
      color: '#8b949e',
      hoverColor: '#00e5ff',
      hoverBg: 'rgba(0, 229, 255, 0.14)',
      title: t('editor.inspector.waveCurve.mirror') || 'Mirror Horizontal',
      onClick: () => this.mirrorCurve()
    });
    mirrorTopBtn.style.background = 'transparent';
    mirrorTopBtn.style.border = 'none';
    mirrorTopBtn.style.borderRadius = '3px';
    bar.appendChild(mirrorTopBtn);

    // Inline shape selector sub-bar (shown when toolMode === 'shape')
    const shapeSubBar = document.createElement('div');
    shapeSubBar.className = 'wave-curve-shape-subbar';
    shapeSubBar.style.display = 'none';
    shapeSubBar.style.alignItems = 'center';
    shapeSubBar.style.gap = '4px';
    shapeSubBar.style.marginLeft = '6px';
    shapeSubBar.style.paddingLeft = '8px';
    shapeSubBar.style.borderLeft = '1px solid #30363d';

    const shapes = [
      { key: 'circle', label: t('editor.inspector.waveCurve.shapeCircle') || 'Circle' },
      { key: 'arc', label: t('editor.inspector.waveCurve.shapeArc') || 'Arc' },
      { key: 'line', label: t('editor.inspector.waveCurve.shapeLine') || 'Line' },
      { key: 'heart', label: t('editor.inspector.waveCurve.shapeHeart') || 'Heart' }
    ];
    shapes.forEach((s) => {
      const btn = makeFlatIconBtn(TOOL_ICONS[s.key], s.label, () => {
        this.setShapeType(s.key);
      });
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('data-shape-type', s.key);
      }
      this.shapeTypeButtons[s.key] = btn;
      shapeSubBar.appendChild(btn);
    });
    this.shapeSubBar = shapeSubBar;
    bar.appendChild(shapeSubBar);

    // Inline brush radius indicator (shown only when toolMode === 'sculpt')
    const sculptSubBar = document.createElement('div');
    sculptSubBar.className = 'wave-curve-sculpt-subbar';
    sculptSubBar.style.display = 'none';
    sculptSubBar.style.alignItems = 'center';
    sculptSubBar.style.gap = '2px';
    sculptSubBar.style.marginLeft = '6px';
    sculptSubBar.style.paddingLeft = '8px';
    sculptSubBar.style.borderLeft = '1px solid #30363d';

    const decRadiusBtn = makeFlatIconBtn(
      '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="6" y1="12" x2="18" y2="12"/></svg>',
      t('editor.inspector.waveCurve.sculptRadiusDec') || 'Decrease Brush Size',
      () => this.adjustSculptRadius(-0.02)
    );
    decRadiusBtn.style.width = '22px';
    decRadiusBtn.style.height = '24px';

    const sculptRadiusLabel = document.createElement('span');
    sculptRadiusLabel.className = 'wave-curve-sculpt-radius-label';
    sculptRadiusLabel.style.fontSize = '11px';
    sculptRadiusLabel.style.fontFamily = 'monospace';
    sculptRadiusLabel.style.color = '#00e5ff';
    sculptRadiusLabel.style.minWidth = '32px';
    sculptRadiusLabel.style.textAlign = 'center';
    sculptRadiusLabel.textContent = `${Math.round(this.sculptRadius * 100)}%`;

    const incRadiusBtn = makeFlatIconBtn(
      '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="6" x2="12" y2="18"/><line x1="6" y1="12" x2="18" y2="12"/></svg>',
      t('editor.inspector.waveCurve.sculptRadiusInc') || 'Increase Brush Size',
      () => this.adjustSculptRadius(0.02)
    );
    incRadiusBtn.style.width = '22px';
    incRadiusBtn.style.height = '24px';

    sculptSubBar.appendChild(decRadiusBtn);
    sculptSubBar.appendChild(sculptRadiusLabel);
    sculptSubBar.appendChild(incRadiusBtn);
    this.sculptSubBar = sculptSubBar;
    this.sculptRadiusLabel = sculptRadiusLabel;
    bar.appendChild(sculptSubBar);

    this.updateToolModeUI();
    return bar;
  }

  getCanvasAspectRatio() {
    const canvasW = (this.canvas && this.canvas.clientWidth) || this.width;
    const canvasH = (this.canvas && this.canvas.clientHeight) || this.height;
    const bottomPad = this.bottomPadding || 38;
    const drawW = Math.max(1, canvasW - this.padding * 2);
    const drawH = Math.max(1, canvasH - this.padding - bottomPad);
    return drawW / drawH;
  }

  setToolMode(mode) {
    this.toolMode = mode || 'select';
    this.freehandStroke = null;
    this.shapeDraft = null;
    this.bezierDragKey = null;
    this.sculptStroke = null;

    if (this.toolMode !== 'sculpt') {
      this.sculptCursor = null;
    }

    if (this.canvas) {
      this.canvas.style.cursor = this.toolMode === 'sculpt' ? 'none' : 'crosshair';
    }

    if (this.toolMode === 'bezier') {
      this.initBezierFromPoints();
    } else {
      this.bezierState = null;
    }

    this.updateToolModeUI();
    this.render();
    globalEventBus.emit('waveCurve:tool-changed', {
      mode: this.toolMode
    });
  }

  adjustSculptRadius(delta) {
    const next = Math.max(0.06, Math.min(0.40, Number((this.sculptRadius + delta).toFixed(2))));
    if (next === this.sculptRadius) return;
    this.sculptRadius = next;
    if (this.sculptRadiusLabel) {
      this.sculptRadiusLabel.textContent = `${Math.round(this.sculptRadius * 100)}%`;
    }
    this.render();
  }

  applySculptStep(prevNorm, currNorm, shiftKey = false) {
    if (!this.points || this.points.length === 0) return false;
    const nextPoints = sculptWavePoints(this.points, {
      brushX: currNorm.x,
      brushY: currNorm.y,
      prevX: prevNorm.x,
      prevY: prevNorm.y,
      radius: this.sculptRadius,
      strength: this.sculptStrength,
      aspectRatio: this.getCanvasAspectRatio(),
      mode: shiftKey ? 'smooth' : 'attract_y',
      mortarsLocked: this.mortarsLocked
    });

    let changed = false;
    for (let i = 0; i < nextPoints.length; i++) {
      if (
        Math.abs(nextPoints[i].y - this.points[i].y) > 1e-4 ||
        Math.abs(nextPoints[i].angle - this.points[i].angle) > 1e-4 ||
        Math.abs((nextPoints[i].launchX ?? 0) - (this.points[i].launchX ?? 0)) > 1e-4
      ) {
        changed = true;
        break;
      }
    }

    if (changed) {
      this.points = nextPoints;
      if (this.sculptStroke) {
        this.sculptStroke.modified = true;
      }
      this.wavePreset = 'custom';
      if (this.presetSelect) {
        this.presetSelect.value = 'custom';
      }
    }
    return changed;
  }

  setShapeType(shapeType) {
    this.shapeType = shapeType || 'circle';
    this.updateToolModeUI();
  }

  updateToolModeUI() {
    Object.entries(this.toolModeButtons).forEach(([key, btn]) => {
      const active = key === this.toolMode;
      btn.style.background = active ? 'rgba(0, 229, 255, 0.18)' : 'transparent';
      btn.style.color = active ? '#00e5ff' : '#8b949e';
    });

    if (this.shapeSubBar) {
      this.shapeSubBar.style.display = this.toolMode === 'shape' ? 'inline-flex' : 'none';
    }

    if (this.sculptSubBar) {
      this.sculptSubBar.style.display = this.toolMode === 'sculpt' ? 'inline-flex' : 'none';
    }
    if (this.sculptRadiusLabel) {
      this.sculptRadiusLabel.textContent = `${Math.round(this.sculptRadius * 100)}%`;
    }

    Object.entries(this.shapeTypeButtons).forEach(([key, btn]) => {
      const active = key === this.shapeType;
      btn.style.background = active ? 'rgba(0, 229, 255, 0.18)' : 'transparent';
      btn.style.color = active ? '#00e5ff' : '#8b949e';
    });

    if (this.footerHintEl) {
      if (this.toolMode === 'draw') {
        this.footerHintEl.textContent =
          t('editor.inspector.waveCurve.hintDraw') ||
          'Drag across canvas to sketch a smooth curve';
      } else if (this.toolMode === 'bezier') {
        this.footerHintEl.textContent =
          t('editor.inspector.waveCurve.hintBezier') ||
          'Drag endpoints or yellow tangent handles to bend curve';
      } else if (this.toolMode === 'shape') {
        this.footerHintEl.textContent =
          t('editor.inspector.waveCurve.hintShape') ||
          'Drag on canvas to draw shape, hold Shift for equal ratio';
      } else if (this.toolMode === 'sculpt') {
        this.footerHintEl.textContent =
          t('editor.inspector.waveCurve.hintSculpt') ||
          'Sweep across apexes to raise or lower smoothly, hold Shift to smooth, scroll to resize brush';
      } else {
        this.footerHintEl.textContent =
          t('editor.inspector.waveCurve.hint') ||
          'Drag burst apex to set height and position, drag ground base to set launch point.';
      }
    }
  }

  initBezierFromPoints() {
    const pts = this.points && this.points.length >= 2 ? this.points : DEFAULT_WAVE_POINTS;
    const first = pts[0];
    const last = pts[pts.length - 1];
    const mid = pts[Math.floor(pts.length / 2)];
    const peakY = Math.max(0.15, Math.min(0.95, mid.y));
    this.bezierState = {
      p0: { x: first.x, y: first.y },
      c1: {
        x: Math.max(0.0, Math.min(1.0, first.x + (last.x - first.x) * 0.28)),
        y: Math.max(0.05, Math.min(1.0, peakY + 0.12))
      },
      c2: {
        x: Math.max(0.0, Math.min(1.0, first.x + (last.x - first.x) * 0.72)),
        y: Math.max(0.05, Math.min(1.0, peakY + 0.12))
      },
      p3: { x: last.x, y: last.y }
    };
  }

  applyBezierToPoints() {
    if (!this.bezierState) return;
    const { p0, c1, c2, p3 } = this.bezierState;
    const dense = sampleCubicBezier(p0, c1, c2, p3, 64);
    const sampled = resamplePathArcLength(dense, this.points.length, {
      closed: false,
      aspectRatio: this.getCanvasAspectRatio()
    });
    this.points = applyApexPathToWavePoints(sampled, this.points, {
      mortarsLocked: this.mortarsLocked
    });
    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
  }

  captureSnapshot() {
    return {
      points: this.points.map((p) => ({ ...p })),
      shellCount: this.shellCount,
      wavePreset: this.wavePreset
    };
  }

  pushHistory(snapshot = null) {
    const snap = snapshot || this.captureSnapshot();
    this.undoStack.push(snap);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  restoreSnapshot(snap) {
    if (!snap) return;
    this.points = snap.points.map((p) => ({ ...p }));
    this.shellCount = snap.shellCount;
    this.wavePreset = snap.wavePreset || 'custom';
    if (this.presetSelect) {
      this.presetSelect.value = this.wavePreset;
    }
    if (this.syncShotsBtn) {
      this.syncShotsBtn.textContent =
        (t('editor.inspector.waveCurve.syncShots') || 'Sync Shots') + ` (${this.shellCount})`;
    }
    if (this.selectedIndex >= this.points.length) {
      this.selectedIndex = Math.max(0, this.points.length - 1);
    }
    if (this.toolMode === 'bezier') {
      this.initBezierFromPoints();
    }
    this.render();
    this.updateSidebar();
  }

  undo() {
    if (this.undoStack.length === 0) return false;
    this.redoStack.push(this.captureSnapshot());
    const prev = this.undoStack.pop();
    this.restoreSnapshot(prev);
    return true;
  }

  redo() {
    if (this.redoStack.length === 0) return false;
    this.undoStack.push(this.captureSnapshot());
    const next = this.redoStack.pop();
    this.restoreSnapshot(next);
    return true;
  }

  smoothCurrentCurve() {
    if (!this.points || this.points.length < 3) return;
    this.pushHistory();
    this.points = smoothWavePoints(this.points, {
      strength: 0.45,
      mortarsLocked: this.mortarsLocked
    });
    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
    this.render();
    this.updateSidebar();
  }

  applyLaunchFormationMode(mode) {
    if (!this.points || this.points.length === 0) return;
    this.pushHistory();
    this.points = applyLaunchFormation(this.points, mode);
    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
    this.render();
    this.updateSidebar();
    globalEventBus.emit('waveCurve:rack-changed', {
      mode
    });
  }

  clampSafeAngles(maxAngleDeg = 45) {
    if (!this.points || this.points.length === 0) return;
    this.pushHistory();
    this.points = clampLaunchAngles(this.points, maxAngleDeg);
    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
    this.render();
    this.updateSidebar();
  }

  getLaunchSpanBounds() {
    if (!this.points || this.points.length === 0) {
      return { minX: 0.1, maxX: 0.9 };
    }
    const vals = this.points.map((p) => (
      Number.isFinite(p?.launchX) ? p.launchX : (Number.isFinite(p?.x) ? p.x : 0.5)
    ));
    return {
      minX: Math.min(...vals),
      maxX: Math.max(...vals)
    };
  }

  bindEvents() {
    if (!this.canvas) return;

    const getPos = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top
      };
    };

    const getCanvasMetrics = () => {
      const pad = this.padding;
      const bottomPad = this.bottomPadding || 38;
      const canvasW = this.canvas.clientWidth || this.width;
      const canvasH = this.canvas.clientHeight || this.height;
      const drawW = Math.max(1, canvasW - pad * 2);
      const drawH = Math.max(1, canvasH - pad - bottomPad);
      const groundY = canvasH - bottomPad;
      return { pad, bottomPad, canvasW, canvasH, drawW, drawH, groundY };
    };

    const findRackBracketHit = (pos) => {
      const { pad, drawW, groundY } = getCanvasMetrics();
      const bracketY = groundY + 24;
      if (Math.abs(pos.y - bracketY) > 10) {
        return null;
      }
      const { minX, maxX } = this.getLaunchSpanBounds();
      const leftPx = pad + minX * drawW;
      const rightPx = pad + maxX * drawW;
      const isSinglePoint = maxX - minX < 0.015;
      if (isSinglePoint) {
        if (Math.abs(pos.x - leftPx) <= 12) {
          return 'move';
        }
        return null;
      }
      if (Math.abs(pos.x - leftPx) <= 10) return 'left';
      if (Math.abs(pos.x - rightPx) <= 10) return 'right';
      if (pos.x > leftPx + 10 && pos.x < rightPx - 10) return 'move';
      return null;
    };

    const findHit = (pos) => {
      const { pad, drawW, drawH, groundY } = getCanvasMetrics();

      for (let i = 0; i < this.points.length; i++) {
        const pt = this.points[i];
        // 1. Apex hit test
        const apexPx = pad + pt.x * drawW;
        const apexPy = groundY - pt.y * drawH;
        if (Math.hypot(pos.x - apexPx, pos.y - apexPy) < 12) {
          return { type: 'apex', index: i };
        }

        // 2. Base hit test
        const launchX = pt.launchX !== undefined ? pt.launchX : pt.x;
        const basePx = pad + launchX * drawW;
        const basePy = groundY;
        if (Math.hypot(pos.x - basePx, pos.y - basePy) < 12) {
          return { type: 'base', index: i };
        }
      }
      return null;
    };

    const toNormalized = (pos) => {
      const { pad, drawW, drawH, groundY } = getCanvasMetrics();
      return {
        x: Math.max(0.0, Math.min(1.0, (pos.x - pad) / drawW)),
        y: Math.max(0.05, Math.min(1.0, (groundY - pos.y) / drawH))
      };
    };

    const findBezierHandleHit = (pos) => {
      if (this.toolMode !== 'bezier' || !this.bezierState) return null;
      const { pad, drawW, drawH, groundY } = getCanvasMetrics();
      for (const key of ['c1', 'c2', 'p0', 'p3']) {
        const pt = this.bezierState[key];
        const px = pad + pt.x * drawW;
        const py = groundY - pt.y * drawH;
        if (Math.hypot(pos.x - px, pos.y - py) < 14) {
          return key;
        }
      }
      return null;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      const pos = getPos(e);

      // Rack Span Bracket works in any tool mode for instant ground-rack adjustment
      const rackHit = findRackBracketHit(pos);
      if (rackHit) {
        this.pushHistory();
        const bounds = this.getLaunchSpanBounds();
        this.rackDrag = {
          mode: rackHit,
          startX: pos.x,
          initialMin: bounds.minX,
          initialMax: bounds.maxX,
          initialPoints: this.points.map((p) => ({ ...p }))
        };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
        return;
      }

      if (this.toolMode === 'draw') {
        const norm = toNormalized(pos);
        this.freehandStroke = [norm];
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
        return;
      }

      if (this.toolMode === 'shape') {
        const norm = toNormalized(pos);
        this.shapeDraft = {
          startX: norm.x,
          startY: norm.y,
          endX: norm.x,
          endY: norm.y,
          lockAspect: Boolean(e.shiftKey),
          fromCenter: Boolean(e.altKey)
        };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
        return;
      }

      if (this.toolMode === 'sculpt') {
        const norm = toNormalized(pos);
        this.sculptCursor = { x: norm.x, y: norm.y };
        this.sculptStroke = {
          prevX: norm.x,
          prevY: norm.y,
          initialSnapshot: this.captureSnapshot(),
          modified: false
        };
        this.applySculptStep(norm, norm, Boolean(e.shiftKey));
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
        this.updateSidebar();
        return;
      }

      if (this.toolMode === 'bezier') {
        const handleKey = findBezierHandleHit(pos);
        if (handleKey) {
          this.pushHistory();
          this.bezierDragKey = handleKey;
          try {
            this.canvas.setPointerCapture(e.pointerId);
          } catch {}
          this.render();
          return;
        }
      }

      const hit = findHit(pos);
      if (hit) {
        if (e.shiftKey) {
          if (hit.type === 'apex') {
            if (this.selectedApexIndices.has(hit.index)) {
              this.selectedApexIndices.delete(hit.index);
              if (this.selectedApexIndices.size === 0 && this.selectedBaseIndices.size === 0) {
                this.selectedApexIndices.add(hit.index);
              }
            } else {
              this.selectedApexIndices.add(hit.index);
            }
          } else if (hit.type === 'base') {
            if (this.selectedBaseIndices.has(hit.index)) {
              this.selectedBaseIndices.delete(hit.index);
              if (this.selectedApexIndices.size === 0 && this.selectedBaseIndices.size === 0) {
                this.selectedBaseIndices.add(hit.index);
              }
            } else {
              this.selectedBaseIndices.add(hit.index);
            }
          }
        } else {
          const isSelected = hit.type === 'apex'
            ? this.selectedApexIndices.has(hit.index)
            : this.selectedBaseIndices.has(hit.index);

          if (!isSelected) {
            if (hit.type === 'apex') {
              this.selectedApexIndices = new Set([hit.index]);
              this.selectedBaseIndices.clear();
            } else {
              this.selectedBaseIndices = new Set([hit.index]);
              this.selectedApexIndices.clear();
            }
          }
        }

        this.pushHistory();
        this.dragTarget = {
          type: hit.type,
          index: hit.index,
          startPos: { ...pos },
          initialPoints: this.points.map((p) => ({ ...p }))
        };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
        this.updateSidebar();
      } else {
        if (!e.shiftKey) {
          this.selectedApexIndices.clear();
          this.selectedBaseIndices.clear();
        }
        this.marqueeBox = {
          startX: pos.x,
          startY: pos.y,
          currentX: pos.x,
          currentY: pos.y,
          isShift: Boolean(e.shiftKey),
          initialApexSelection: new Set(this.selectedApexIndices),
          initialBaseSelection: new Set(this.selectedBaseIndices)
        };
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {}
        this.render();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const pos = getPos(e);
      const { pad, drawW, drawH, groundY } = getCanvasMetrics();

      if (this.rackDrag) {
        const deltaNormX = (pos.x - this.rackDrag.startX) / drawW;
        let nextMin = this.rackDrag.initialMin;
        let nextMax = this.rackDrag.initialMax;
        if (this.rackDrag.mode === 'left') {
          nextMin = Math.max(0.0, Math.min(nextMax, this.rackDrag.initialMin + deltaNormX));
        } else if (this.rackDrag.mode === 'right') {
          nextMax = Math.min(1.0, Math.max(nextMin, this.rackDrag.initialMax + deltaNormX));
        } else {
          const span = this.rackDrag.initialMax - this.rackDrag.initialMin;
          nextMin = Math.max(0.0, Math.min(1.0 - span, this.rackDrag.initialMin + deltaNormX));
          nextMax = nextMin + span;
        }
        this.points = scaleAndShiftLaunchSpan(
          this.rackDrag.initialPoints,
          nextMin,
          nextMax
        );
        this.wavePreset = 'custom';
        if (this.presetSelect) this.presetSelect.value = 'custom';
        this.render();
        this.updateSidebar();
        return;
      }

      if (this.freehandStroke) {
        const norm = toNormalized(pos);
        const last = this.freehandStroke[this.freehandStroke.length - 1];
        if (!last || Math.hypot(norm.x - last.x, norm.y - last.y) > 0.008) {
          this.freehandStroke.push(norm);
        }
        this.render();
        return;
      }

      if (this.shapeDraft) {
        const norm = toNormalized(pos);
        this.shapeDraft.endX = norm.x;
        this.shapeDraft.endY = norm.y;
        this.shapeDraft.lockAspect = Boolean(e.shiftKey);
        this.shapeDraft.fromCenter = Boolean(e.altKey);
        this.render();
        return;
      }

      if (this.bezierDragKey && this.bezierState) {
        const norm = toNormalized(pos);
        this.bezierState[this.bezierDragKey] = norm;
        this.applyBezierToPoints();
        this.render();
        this.updateSidebar();
        return;
      }

      if (this.sculptStroke) {
        const norm = toNormalized(pos);
        this.sculptCursor = { x: norm.x, y: norm.y };
        this.applySculptStep(
          { x: this.sculptStroke.prevX, y: this.sculptStroke.prevY },
          norm,
          Boolean(e.shiftKey)
        );
        this.sculptStroke.prevX = norm.x;
        this.sculptStroke.prevY = norm.y;
        this.render();
        this.updateSidebar();
        return;
      }

      if (this.toolMode === 'sculpt') {
        this.sculptCursor = toNormalized(pos);
        const rackHit = findRackBracketHit(pos);
        this.canvas.style.cursor = rackHit ? 'ew-resize' : 'none';
        this.render();
        return;
      }

      if (this.marqueeBox) {
        this.marqueeBox.currentX = pos.x;
        this.marqueeBox.currentY = pos.y;

        const minX = Math.min(this.marqueeBox.startX, pos.x);
        const maxX = Math.max(this.marqueeBox.startX, pos.x);
        const minY = Math.min(this.marqueeBox.startY, pos.y);
        const maxY = Math.max(this.marqueeBox.startY, pos.y);

        const nextApex = new Set(this.marqueeBox.initialApexSelection);
        const nextBase = new Set(this.marqueeBox.initialBaseSelection);

        for (let i = 0; i < this.points.length; i++) {
          const pt = this.points[i];
          const apexPx = pad + pt.x * drawW;
          const apexPy = groundY - pt.y * drawH;
          if (apexPx >= minX && apexPx <= maxX && apexPy >= minY && apexPy <= maxY) {
            nextApex.add(i);
          }

          const launchX = pt.launchX !== undefined ? pt.launchX : pt.x;
          const basePx = pad + launchX * drawW;
          if (basePx >= minX && basePx <= maxX && groundY >= minY && groundY <= maxY) {
            nextBase.add(i);
          }
        }

        this.selectedApexIndices = nextApex;
        this.selectedBaseIndices = nextBase;
        this.render();
        this.updateSidebar();
        return;
      }

      if (!this.dragTarget) {
        const hover = findHit(pos);
        if (hover !== this.hoverTarget) {
          this.hoverTarget = hover;
          this.canvas.style.cursor = hover ? 'grab' : 'crosshair';
          this.render();
        }
        return;
      }

      this.canvas.style.cursor = 'grabbing';
      if (this.wavePreset !== 'custom') {
        this.wavePreset = 'custom';
        if (this.presetSelect) this.presetSelect.value = 'custom';
      }
      if (!this.dragTarget.startPos) {
        const pt = this.points[this.dragTarget.index];
        const px = pad + pt.x * drawW;
        const py = groundY - pt.y * drawH;
        this.dragTarget.startPos = { x: px, y: py };
      }
      if (!this.dragTarget.initialPoints) {
        this.dragTarget.initialPoints = this.points.map((p) => ({ ...p }));
      }

      const deltaNormX = (pos.x - this.dragTarget.startPos.x) / drawW;
      const deltaNormY = -(pos.y - this.dragTarget.startPos.y) / drawH;

      if (this.dragTarget.type === 'apex') {
        const apexIndices = (this.selectedApexIndices && this.selectedApexIndices.has(this.dragTarget.index))
          ? Array.from(this.selectedApexIndices)
          : [this.dragTarget.index];

        if (apexIndices.length === 1) {
          const idx = apexIndices[0];
          const pt = this.points[idx];
          const normX = Math.max(0.0, Math.min(1.0, (pos.x - pad) / drawW));
          const normY = Math.max(0.0, Math.min(1.0, (groundY - pos.y) / drawH));

          pt.x = normX;
          pt.y = normY;
          if (!this.mortarsLocked) {
            pt.launchX = pt.x;
            pt.angle = 0.0;
          } else {
            pt.angle = angleFromTrajectory(pt.launchX ?? pt.x, pt.x, pt.y);
          }
        } else {
          apexIndices.forEach((idx) => {
            const initPt = this.dragTarget.initialPoints[idx];
            const pt = this.points[idx];

            pt.y = Math.max(0.0, Math.min(1.0, initPt.y + deltaNormY));
            pt.x = Math.max(0.0, Math.min(1.0, initPt.x + deltaNormX));

            if (!this.mortarsLocked) {
              pt.launchX = pt.x;
              pt.angle = 0.0;
            } else {
              pt.angle = angleFromTrajectory(pt.launchX ?? pt.x, pt.x, pt.y);
            }
          });
        }
      } else if (this.dragTarget.type === 'base') {
        const baseIndices = (this.selectedBaseIndices && this.selectedBaseIndices.has(this.dragTarget.index))
          ? Array.from(this.selectedBaseIndices)
          : [this.dragTarget.index];

        if (baseIndices.length === 1) {
          const idx = baseIndices[0];
          const normX = Math.max(0.0, Math.min(1.0, (pos.x - pad) / drawW));
          if (this.mortarSymmetry) {
            mirrorMortarPair(this.points, idx, normX, 0.5);
          } else {
            const pt = this.points[idx];
            pt.launchX = normX;
            pt.angle = angleFromTrajectory(pt.launchX, pt.x, pt.y);
          }
        } else {
          baseIndices.forEach((idx) => {
            const initPt = this.dragTarget.initialPoints[idx];
            const pt = this.points[idx];
            const initLaunchX = initPt.launchX !== undefined ? initPt.launchX : initPt.x;
            pt.launchX = Math.max(0.0, Math.min(1.0, initLaunchX + deltaNormX));
            pt.angle = angleFromTrajectory(pt.launchX, pt.x, pt.y);
          });
        }
      }

      this.render();
      this.updateSidebar();
    });

    this.canvas.addEventListener('pointerup', (e) => {
      if (this.rackDrag) {
        this.rackDrag = null;
      }
      if (this.freehandStroke) {
        if (this.freehandStroke.length >= 2) {
          this.pushHistory();
          const smoothed = smoothPathChaikin(this.freehandStroke, 2, false);
          const sampled = resamplePathArcLength(smoothed, this.points.length, {
            closed: false,
            aspectRatio: this.getCanvasAspectRatio()
          });
          this.points = applyApexPathToWavePoints(sampled, this.points, {
            mortarsLocked: this.mortarsLocked
          });
          this.wavePreset = 'custom';
          if (this.presetSelect) this.presetSelect.value = 'custom';
        }
        this.freehandStroke = null;
      }
      if (this.shapeDraft) {
        const dx = Math.abs(this.shapeDraft.endX - this.shapeDraft.startX);
        const dy = Math.abs(this.shapeDraft.endY - this.shapeDraft.startY);
        if (dx > 0.02 || dy > 0.02) {
          this.pushHistory();
          const aspect = this.getCanvasAspectRatio();
          const closed = this.shapeType === 'circle' || this.shapeType === 'heart';
          const rawPath = generateShapePath(this.shapeType, {
            startX: this.shapeDraft.startX,
            startY: this.shapeDraft.startY,
            endX: this.shapeDraft.endX,
            endY: this.shapeDraft.endY,
            aspectRatio: aspect,
            lockAspect: this.shapeDraft.lockAspect,
            fromCenter: this.shapeDraft.fromCenter
          });
          const sampled = resamplePathArcLength(rawPath, this.points.length, {
            closed,
            aspectRatio: aspect
          });
          this.points = applyApexPathToWavePoints(sampled, this.points, {
            mortarsLocked: this.mortarsLocked
          });
          this.wavePreset = 'custom';
          if (this.presetSelect) this.presetSelect.value = 'custom';
        }
        this.shapeDraft = null;
      }
      if (this.bezierDragKey) {
        this.bezierDragKey = null;
      }
      if (this.sculptStroke) {
        if (this.sculptStroke.modified) {
          this.pushHistory(this.sculptStroke.initialSnapshot);
        }
        this.sculptStroke = null;
      }
      if (this.marqueeBox) {
        if (this.selectedApexIndices.size === 0 && this.selectedBaseIndices.size === 0) {
          this.selectedApexIndices = new Set([0]);
        }
        this.marqueeBox = null;
      }
      if (this.dragTarget) {
        this.dragTarget = null;
      }
      try {
        this.canvas.releasePointerCapture(e.pointerId);
      } catch {}
      this.render();
      this.updateSidebar();
    });

    this.canvas.addEventListener('pointercancel', () => {
      if (this.sculptStroke) {
        if (this.sculptStroke.modified) {
          this.pushHistory(this.sculptStroke.initialSnapshot);
        }
        this.sculptStroke = null;
      }
    });

    this.canvas.addEventListener('pointerleave', () => {
      if (this.sculptCursor) {
        this.sculptCursor = null;
        this.render();
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (this.toolMode !== 'sculpt') return;
      e.preventDefault();
      this.adjustSculptRadius(e.deltaY < 0 ? 0.02 : -0.02);
    }, { passive: false });

    this.onKeyDown = (e) => {
      const tag = e.target?.tagName?.toUpperCase();
      const inInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      if (e.key === 'Escape') {
        if (this.toolMode !== 'select') {
          this.setToolMode('select');
          return;
        }
        this.close();
        return;
      }
      if (inInput) return;

      const k = (e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'z') {
        e.preventDefault();
        e.stopPropagation();
        if (e.shiftKey) {
          this.redo();
        } else {
          this.undo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && k === 'y') {
        e.preventDefault();
        e.stopPropagation();
        this.redo();
        return;
      }

      if (k === 'v') this.setToolMode('select');
      else if (k === 'p') this.setToolMode('draw');
      else if (k === 'b') this.setToolMode('bezier');
      else if (k === 'o') this.setToolMode('shape');
      else if (k === 's') this.setToolMode('sculpt');
      else if (this.toolMode === 'sculpt' && e.key === '[') this.adjustSculptRadius(-0.02);
      else if (this.toolMode === 'sculpt' && e.key === ']') this.adjustSculptRadius(0.02);
    };
    window.addEventListener('keydown', this.onKeyDown, true);
  }

  render() {
    if (!this.canvas || !this.ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const w = this.canvas.clientWidth || this.width;
    const h = this.canvas.clientHeight || this.height;

    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) {
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    const pad = this.padding;
    const bottomPad = this.bottomPadding || 38;
    const drawW = w - pad * 2;
    const drawH = h - pad - bottomPad;
    const groundY = h - bottomPad;

    // Background
    ctx.fillStyle = '#090d13';
    ctx.fillRect(0, 0, w, h);

    // Altitude Grid Lines
    const gridAltitudes = [0.25, 0.50, 0.75, 1.0];
    ctx.strokeStyle = '#1b232f';
    ctx.lineWidth = 1;
    const minBurstY = LAUNCH_ZONE_CONFIG.minBurstY ?? 0.5;
    const maxBurstY = LAUNCH_ZONE_CONFIG.maxBurstY ?? 300;
    gridAltitudes.forEach((ratio) => {
      const y = groundY - ratio * drawH;
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(w - pad, y);
      ctx.stroke();

      const meters = Math.round(minBurstY + ratio * (maxBurstY - minBurstY));
      ctx.fillStyle = '#38444d';
      ctx.font = '9px monospace';
      ctx.fillText(`${meters}m (${Math.round(ratio * 100)}%)`, pad + 4, y - 3);
    });

    // Ground Platform
    ctx.strokeStyle = '#30363d';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, groundY);
    ctx.lineTo(w - pad, groundY);
    ctx.stroke();

    ctx.fillStyle = '#484f58';
    ctx.font = '10px monospace';
    ctx.fillText('Ground / Mortar Rack', pad + 4, groundY + 14);

    // 1. Draw Trajectory Cords connecting Base to Apex
    this.points.forEach((pt, i) => {
      const launchX = pt.launchX !== undefined ? pt.launchX : pt.x;
      const basePx = pad + launchX * drawW;
      const basePy = groundY;
      const apexPx = pad + pt.x * drawW;
      const apexPy = groundY - pt.y * drawH;

      const isSelected = this.selectedApexIndices.has(i) || this.selectedBaseIndices.has(i);

      // Trajectory parabolic flight cord
      ctx.beginPath();
      ctx.moveTo(basePx, basePy);
      // Quadratic bezier control point simulating ballistic loft
      const ctrlX = (basePx + apexPx) * 0.5;
      const ctrlY = apexPy - 10;
      ctx.quadraticCurveTo(ctrlX, ctrlY, apexPx, apexPy);

      const deg = Math.round(pt.angle * 180 / Math.PI);
      const isSteepAngle = Math.abs(deg) > 45;

      ctx.strokeStyle = isSelected
        ? '#58a6ff'
        : (isSteepAngle ? 'rgba(245, 158, 11, 0.72)' : 'rgba(88, 166, 255, 0.35)');
      ctx.lineWidth = isSelected ? 2.5 : (isSteepAngle ? 1.8 : 1.5);
      if (isSelected) {
        ctx.shadowColor = '#58a6ff';
        ctx.shadowBlur = 8;
      }
      ctx.stroke();
      ctx.shadowBlur = 0;

      // Angle indicator label near mid-flight
      ctx.fillStyle = isSteepAngle ? '#f59e0b' : (isSelected ? '#79c0ff' : '#484f58');
      ctx.font = '9px monospace';
      ctx.fillText(`${deg > 0 ? '+' : ''}${deg}°`, (basePx + apexPx) * 0.5 + 4, (basePy + apexPy) * 0.5);
    });

    // 2. Draw Wave Envelope Line through all apexes
    ctx.beginPath();
    const steps = 80;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const res = evaluateWaveCurve(this.points, t);
      const px = pad + res.x * drawW;
      const py = groundY - res.y * drawH;
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#ff7b72';
    ctx.lineWidth = 2.0;
    ctx.stroke();

    // 3. Draw Nodes (Base Launch Mortar & Apex Burst Star)
    this.points.forEach((pt, i) => {
      const launchX = pt.launchX !== undefined ? pt.launchX : pt.x;
      const basePx = pad + launchX * drawW;
      const basePy = groundY;
      const apexPx = pad + pt.x * drawW;
      const apexPy = groundY - pt.y * drawH;

      const isBaseSelected = this.selectedBaseIndices.has(i) ||
        (this.selectedBaseIndices.size === 0 && this.selectedApexIndices.has(i));
      const isApexSelected = this.selectedApexIndices.has(i);

      // Mortar barrel tube aiming at pt.angle
      const barrelLen = 14;
      const barrelTipX = basePx + Math.sin(pt.angle) * barrelLen;
      const barrelTipY = groundY - Math.cos(pt.angle) * barrelLen;

      ctx.save();
      ctx.strokeStyle = isBaseSelected ? '#58a6ff' : '#3fb950';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(basePx, groundY);
      ctx.lineTo(barrelTipX, barrelTipY);
      ctx.stroke();
      ctx.restore();

      // Base Launch Marker (Mortar disc)
      ctx.fillStyle = isBaseSelected ? '#58a6ff' : '#161b22';
      ctx.strokeStyle = isBaseSelected ? '#ffffff' : '#2ea043';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(basePx, basePy, isBaseSelected ? 6.5 : 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Mortar number below ground
      ctx.fillStyle = isBaseSelected ? '#58a6ff' : '#6e7681';
      ctx.font = '10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`${i + 1}`, basePx, groundY + 14);
      ctx.textAlign = 'left';

      // Apex Burst Star Marker
      let sculptGlow = 0;
      if (this.toolMode === 'sculpt' && this.sculptCursor) {
        const aspect = drawW / Math.max(1, drawH);
        const dist = Math.hypot(
          (pt.x - this.sculptCursor.x) * aspect,
          pt.y - this.sculptCursor.y
        );
        sculptGlow = sculptBrushWeight(dist, this.sculptRadius);
      }

      ctx.fillStyle = sculptGlow > 0.05
        ? '#00e5ff'
        : (isApexSelected ? '#ffffff' : '#ff7b72');
      ctx.strokeStyle = sculptGlow > 0.05
        ? '#ffffff'
        : (isApexSelected ? '#ff7b72' : '#f85149');
      ctx.lineWidth = sculptGlow > 0.05 ? 2.5 : 2.5;
      const apexRadius = (isApexSelected ? 7.5 : 6) + sculptGlow * 3.0;
      ctx.beginPath();
      ctx.arc(apexPx, apexPy, apexRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Index label
      ctx.fillStyle = isApexSelected ? '#ffffff' : '#8b949e';
      ctx.font = '10px monospace';
      ctx.fillText(`#${i + 1}`, apexPx - 6, apexPy - 10);
    });

    // 3b. Draw Draggable Ground Rack Span Bracket below mortar indices
    if (this.points.length >= 2) {
      const { minX, maxX } = this.getLaunchSpanBounds();
      const leftPx = pad + minX * drawW;
      const rightPx = pad + maxX * drawW;
      const bracketY = groundY + 24;
      const isActiveRack = Boolean(this.rackDrag);

      ctx.save();
      if (maxX - minX < 0.015) {
        // Single-point hub handle
        ctx.fillStyle = isActiveRack ? '#00e5ff' : '#3fb950';
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(leftPx, bracketY - 6);
        ctx.lineTo(leftPx + 6, bracketY);
        ctx.lineTo(leftPx, bracketY + 6);
        ctx.lineTo(leftPx - 6, bracketY);
        ctx.lineTo(leftPx, bracketY - 6);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.strokeStyle = isActiveRack ? '#00e5ff' : 'rgba(63, 185, 80, 0.75)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(leftPx, bracketY);
        ctx.lineTo(rightPx, bracketY);
        ctx.stroke();

        // Left & right end caps
        [leftPx, rightPx].forEach((hx) => {
          ctx.fillStyle = isActiveRack ? '#00e5ff' : '#7ee787';
          ctx.fillRect(hx - 3, bracketY - 5, 6, 10);
        });
      }
      ctx.restore();
    }

    // 4. Draw Marquee Selection Box
    if (this.marqueeBox) {
      const bx = Math.min(this.marqueeBox.startX, this.marqueeBox.currentX);
      const by = Math.min(this.marqueeBox.startY, this.marqueeBox.currentY);
      const bw = Math.abs(this.marqueeBox.currentX - this.marqueeBox.startX);
      const bh = Math.abs(this.marqueeBox.currentY - this.marqueeBox.startY);
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.0;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(bx, by, bw, bh);
      ctx.restore();
    }

    // 5. Draw Live Ghost Preview for Freehand Draw / Shape Draw
    let previewPath = null;
    let previewClosed = false;
    if (this.freehandStroke && this.freehandStroke.length >= 2) {
      previewPath = smoothPathChaikin(this.freehandStroke, 2, false);
    } else if (this.shapeDraft) {
      const aspect = drawW / Math.max(1, drawH);
      previewClosed = this.shapeType === 'circle' || this.shapeType === 'heart';
      previewPath = generateShapePath(this.shapeType, {
        startX: this.shapeDraft.startX,
        startY: this.shapeDraft.startY,
        endX: this.shapeDraft.endX,
        endY: this.shapeDraft.endY,
        aspectRatio: aspect,
        lockAspect: this.shapeDraft.lockAspect,
        fromCenter: this.shapeDraft.fromCenter
      });
    }

    if (previewPath && previewPath.length >= 2) {
      ctx.save();
      ctx.beginPath();
      previewPath.forEach((pt, idx) => {
        const px = pad + pt.x * drawW;
        const py = groundY - pt.y * drawH;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 4]);
      ctx.stroke();

      const ghostShots = resamplePathArcLength(previewPath, this.points.length, {
        closed: previewClosed,
        aspectRatio: drawW / Math.max(1, drawH)
      });
      ctx.setLineDash([]);
      ghostShots.forEach((pt) => {
        const px = pad + pt.x * drawW;
        const py = groundY - pt.y * drawH;
        ctx.fillStyle = 'rgba(0, 229, 255, 0.85)';
        ctx.beginPath();
        ctx.arc(px, py, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // 6. Draw Cubic Bezier Handles when in Bezier mode
    if (this.toolMode === 'bezier' && this.bezierState) {
      const { p0, c1, c2, p3 } = this.bezierState;
      const toPx = (p) => ({
        x: pad + p.x * drawW,
        y: groundY - p.y * drawH
      });
      const sp0 = toPx(p0);
      const sc1 = toPx(c1);
      const sc2 = toPx(c2);
      const sp3 = toPx(p3);

      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sp0.x, sp0.y);
      ctx.lineTo(sc1.x, sc1.y);
      ctx.moveTo(sp3.x, sp3.y);
      ctx.lineTo(sc2.x, sc2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      [sc1, sc2].forEach((pt) => {
        ctx.fillStyle = '#fbbf24';
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });

      [sp0, sp3].forEach((pt) => {
        ctx.fillStyle = '#00e5ff';
        ctx.strokeStyle = '#0d1117';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
      ctx.restore();
    }

    // 7. Draw Sculpt Brush Cursor Ring when in Sculpt mode
    if (this.toolMode === 'sculpt' && this.sculptCursor) {
      const cx = pad + this.sculptCursor.x * drawW;
      const cy = groundY - this.sculptCursor.y * drawH;
      const radiusPx = Math.max(8, this.sculptRadius * drawH);
      const isActive = Boolean(this.sculptStroke);

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radiusPx, 0, Math.PI * 2);
      ctx.fillStyle = isActive
        ? 'rgba(0, 229, 255, 0.10)'
        : 'rgba(0, 229, 255, 0.05)';
      ctx.fill();
      ctx.strokeStyle = isActive ? '#00e5ff' : 'rgba(0, 229, 255, 0.75)';
      ctx.lineWidth = isActive ? 1.8 : 1.3;
      ctx.setLineDash(isActive ? [] : [5, 4]);
      ctx.stroke();

      // Tiny center dot
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = '#00e5ff';
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  syncShots() {
    this.syncToShellCount();
  }

  syncToShellCount() {
    this.pushHistory();
    const count = this.shellCount;
    const newPoints = [];
    for (let i = 0; i < count; i++) {
      const progress = count > 1 ? i / (count - 1) : 0.5;
      const evalPt = evaluateWaveCurve(this.points, progress);
      newPoints.push({
        x: Number(evalPt.x.toFixed(3)),
        y: Number(evalPt.y.toFixed(3)),
        launchX: Number((evalPt.launchX ?? progress).toFixed(3)),
        angle: Number(evalPt.angle.toFixed(3))
      });
    }
    this.points = newPoints;
    this.selectedIndex = 0;
    this.render();
    this.updateSidebar();
  }

  applyPreset(presetKey) {
    if (presetKey === 'custom') {
      this.wavePreset = 'custom';
      if (this.presetSelect) this.presetSelect.value = 'custom';
      return;
    }
    this.pushHistory();
    this.points = generateWavePreset(presetKey, this.shellCount);
    this.wavePreset = presetKey;
    if (this.presetSelect) this.presetSelect.value = presetKey;
    this.selectedIndex = 0;
    this.render();
    this.updateSidebar();
  }

  applyArchPreset() {
    this.applyPreset('arch');
  }

  applyDoublePeakPreset() {
    this.applyPreset('double_peak');
  }

  applyWavePreset() {
    this.applyPreset('wave');
  }

  applySlopePreset() {
    this.applyPreset('slope');
  }

  applyVShapePreset() {
    this.applyPreset('v_shape');
  }

  applyCrissCrossPreset() {
    this.applyPreset('criss_cross');
  }

  resetMortars() {
    this.pushHistory();
    const n = this.points.length;
    for (let i = 0; i < n; i++) {
      this.points[i].launchX = n > 1 ? Number((i / (n - 1)).toFixed(3)) : 0.5;
      this.points[i].angle = angleFromTrajectory(this.points[i].launchX, this.points[i].x, this.points[i].y);
    }
    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
    this.render();
    this.updateSidebar();
  }

  mirrorCurve() {
    if (this.points.length < 2) return;
    this.pushHistory();

    mirrorWavePoints(
      this.points,
      this.selectedApexIndices
    );

    this.wavePreset = 'custom';
    if (this.presetSelect) this.presetSelect.value = 'custom';
    this.render();
    this.updateSidebar();
  }

  addPoint() {
    if (this.points.length >= 24) return;
    this.pushHistory();
    this.shellCount = this.points.length + 1;
    if (this.wavePreset && this.wavePreset !== 'custom') {
      this.points = generateWavePreset(this.wavePreset, this.shellCount);
    } else {
      this.points = resampleWavePoints(this.points, this.shellCount);
    }
    this.selectedIndex = Math.min(this.selectedIndex + 1, this.points.length - 1);
    this.render();
    this.updateSidebar();
  }

  removePoint() {
    if (this.points.length <= 2) return;
    this.pushHistory();
    const toRemove = Array.from(this.selectedApexIndices || []).filter(
      (idx) => idx >= 0 && idx < this.points.length
    ).sort((a, b) => b - a);

    if (toRemove.length > 0 && this.points.length - toRemove.length >= 2) {
      toRemove.forEach((idx) => {
        this.points.splice(idx, 1);
      });
      this.shellCount = this.points.length;
      this.selectedApexIndices = new Set([0]);
      this.selectedBaseIndices.clear();
      this.wavePreset = 'custom';
      if (this.presetSelect) this.presetSelect.value = 'custom';
    } else {
      this.shellCount = this.points.length - 1;
      const idx = this.selectedIndex ?? (this.points.length - 1);
      if (idx >= 0 && idx < this.points.length) {
        this.points.splice(idx, 1);
        this.selectedIndex = Math.max(0, Math.min(idx, this.points.length - 1));
        this.wavePreset = 'custom';
        if (this.presetSelect) this.presetSelect.value = 'custom';
      } else if (this.wavePreset && this.wavePreset !== 'custom') {
        this.points = generateWavePreset(this.wavePreset, this.shellCount);
      } else {
        this.points = resampleWavePoints(this.points, this.shellCount);
      }
    }
    this.render();
    this.updateSidebar();
  }

  getCleanPoints() {
    return this.points.map((p) => ({
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      launchX: Number((p.launchX ?? p.x).toFixed(3)),
      angle: Number(p.angle.toFixed(3))
    }));
  }

  close() {
    if (typeof window !== 'undefined' && this.onKeyDown) {
      window.removeEventListener('keydown', this.onKeyDown, true);
    }
    if (this.overlay) {
      if (typeof this.overlay.remove === 'function') {
        this.overlay.remove();
      } else if (this.overlay.parentElement) {
        this.overlay.parentElement.removeChild(this.overlay);
      }
      this.overlay = null;
    }
    globalEventBus.emit('waveCurve:modal-closed', {
      applied: Boolean(this._appliedOnClose)
    });
  }
}
