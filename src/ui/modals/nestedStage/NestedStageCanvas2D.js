import { t } from '../../../config/lang/i18n.js';
import {
  VIEW_PRESETS,
  sampleAllNestedStages,
  projectPoint3D,
  computeStageScrubFactor
} from './NestedStagePointSampler.js';

const SCALE_MIN = 0.2;
const SCALE_MAX = 2.0;
const SCALE_STEP = 0.05;
const AXIS_SCALE_MIN = 0.2;
const AXIS_SCALE_MAX = 2.5;
const OFFSET_MIN = -2.0;
const OFFSET_MAX = 2.0;
const OFFSET_STEP = 0.05;
const ROT_STEP = 5;
const HANDLE_HIT_RADIUS = 11;
const RING_HIT_TOLERANCE = 10;
const STAGE_PICK_TOLERANCE = 14;
const ROTATE_STEM_PX = 24;

function snapValue(val, min, max, step) {
  const clamped = Math.max(min, Math.min(max, val));
  return Math.round(clamped / step) * step;
}

function wrapAngleDeg(deg) {
  let a = ((deg + 180) % 360 + 360) % 360 - 180;
  if (a === -180) a = 180;
  return a;
}

/**
 * Interactive 2D static point-cloud shape editor canvas for Multi Nested Stages.
 * Supports direct manipulation of:
 * - Center handle -> stage offsetX / offsetY (or offsetZ in Top view)
 * - East/West handles -> stage scaleX (horizontal stretch)
 * - North/South handles -> stage scaleY (vertical stretch)
 * - Dashed gizmo ring -> uniform stage scale
 * - Top gold rotation handle -> stage rotZ (or rotY in Top view)
 * - Click another stage -> select stage
 * - Drag empty background -> orbit 3D camera angle
 */
export class NestedStageCanvas2D {
  constructor(options = {}) {
    this.getStages = options.getStages || (() => []);
    this.getActiveStageIndex = options.getActiveStageIndex || (() => 0);
    this.onSelectStage = options.onSelectStage || null;
    this.onTransformChange = options.onTransformChange || null;

    this.yaw = VIEW_PRESETS.front.yaw;
    this.pitch = VIEW_PRESETS.front.pitch;
    this.activeViewPreset = 'front';
    this.showAllStages = true;

    this.dragMode = null; // 'move' | 'scaleX' | 'scaleY' | 'scale' | 'rotate' | 'orbit' | null
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.dragStartYaw = 0;
    this.dragStartPitch = 0;
    this.dragStartTransform = null;
    this.dragStartScale = 1.0;
    this.dragStartAngle = 0;
    this.dragMoved = false;

    this.cachedSamples = [];
    this.projectedPoints = [];
    this.gizmo = null;
    this.pixelsPerUnit = 110;

    // Delay timeline scrubber state (null = show all stages statically at full size)
    this.scrubTime = null;
    this.isPlayingScrub = false;
    this.scrubRafId = null;
    this.scrubLastFrameTs = 0;

    this.container = null;
    this.canvasWrap = null;
    this.canvas = null;
    this.ctx = null;
    this.hudEl = null;
    this.scrubPlayBtn = null;
    this.scrubSlider = null;
    this.scrubTimeLabel = null;
    this.scrubAllBtn = null;
    this.presetButtons = new Map();
    this.visibilityBtn = null;
    this.resizeObserver = null;

    this._onPointerDown = this._handlePointerDown.bind(this);
    this._onPointerMove = this._handlePointerMove.bind(this);
    this._onPointerUp = this._handlePointerUp.bind(this);

    this.initDOM();
  }

  initDOM() {
    this.container = document.createElement('div');
    this.container.className = 'nested-stage-canvas-container';
    this.container.style.position = 'relative';
    this.container.style.flex = '1';
    this.container.style.minWidth = '0';
    this.container.style.minHeight = '320px';
    this.container.style.display = 'flex';
    this.container.style.flexDirection = 'column';
    this.container.style.background = 'radial-gradient(circle at center, #0e1726 0%, #070b12 100%)';
    this.container.style.borderRadius = '6px';
    this.container.style.border = '1px solid rgba(255, 255, 255, 0.08)';
    this.container.style.overflow = 'hidden';
    this.container.style.userSelect = 'none';

    this.canvasWrap = document.createElement('div');
    this.canvasWrap.style.position = 'relative';
    this.canvasWrap.style.flex = '1';
    this.canvasWrap.style.minHeight = '0';
    this.canvasWrap.style.overflow = 'hidden';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'nested-stage-preview-canvas';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.display = 'block';
    this.canvas.style.cursor = 'grab';
    this.canvasWrap.appendChild(this.canvas);
    this.container.appendChild(this.canvasWrap);

    this.ctx = typeof this.canvas.getContext === 'function'
      ? this.canvas.getContext('2d')
      : null;

    // Top-right flat borderless toolbar
    const toolbar = document.createElement('div');
    toolbar.className = 'nested-stage-canvas-toolbar';
    toolbar.style.position = 'absolute';
    toolbar.style.top = '8px';
    toolbar.style.right = '8px';
    toolbar.style.display = 'flex';
    toolbar.style.alignItems = 'center';
    toolbar.style.gap = '2px';
    toolbar.style.padding = '2px 4px';
    toolbar.style.background = 'rgba(10, 15, 26, 0.78)';
    toolbar.style.borderRadius = '4px';

    const createFlatBtn = (label, title, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.textContent = label;
      btn.title = title;
      if (typeof btn.setAttribute === 'function') {
        btn.setAttribute('aria-label', title);
      }
      btn.style.background = 'transparent';
      btn.style.border = 'none';
      btn.style.borderRadius = '3px';
      btn.style.color = '#94a3b8';
      btn.style.fontSize = '11px';
      btn.style.fontWeight = '600';
      btn.style.padding = '4px 7px';
      btn.style.cursor = 'pointer';
      btn.style.transition = 'background-color 160ms ease, color 160ms ease';
      btn.addEventListener('mouseenter', () => {
        if (btn.dataset.active !== 'true') {
          btn.style.background = 'rgba(255, 255, 255, 0.08)';
          btn.style.color = '#e2e8f0';
        }
      });
      btn.addEventListener('mouseleave', () => {
        if (btn.dataset.active !== 'true') {
          btn.style.background = 'transparent';
          btn.style.color = '#94a3b8';
        }
      });
      btn.addEventListener('click', onClick);
      return btn;
    };

    const viewDefs = [
      {
        key: 'front',
        label: t('editor.inspector.nestedPreview.front') || 'Front'
      },
      {
        key: 'top',
        label: t('editor.inspector.nestedPreview.top') || 'Top'
      },
      {
        key: 'iso',
        label: t('editor.inspector.nestedPreview.iso') || 'Iso'
      }
    ];

    for (const vd of viewDefs) {
      const btn = createFlatBtn(
        vd.label,
        vd.label,
        () => {
          this.setViewPreset(vd.key);
        }
      );
      this.presetButtons.set(vd.key, btn);
      toolbar.appendChild(btn);
    }

    const sep = document.createElement('div');
    sep.style.width = '1px';
    sep.style.height = '14px';
    sep.style.background = 'rgba(255, 255, 255, 0.14)';
    sep.style.margin = '0 3px';
    toolbar.appendChild(sep);

    this.visibilityBtn = createFlatBtn(
      t('editor.inspector.nestedPreview.allStages') || 'All',
      t('editor.inspector.nestedPreview.toggleVisibility') || 'Toggle All or Active Stage',
      () => {
        this.showAllStages = !this.showAllStages;
        this._syncToolbarState();
        this.redraw();
      }
    );
    toolbar.appendChild(this.visibilityBtn);

    const resetTransformBtn = createFlatBtn(
      t('editor.inspector.nestedPreview.resetShape') || 'Reset Shape',
      t('editor.inspector.nestedPreview.resetShapeTooltip') || 'Reset active stage offset, rotation, and axis scale',
      () => {
        const activeIdx = this.getActiveStageIndex() || 0;
        if (typeof this.onTransformChange === 'function') {
          this.onTransformChange(
            activeIdx,
            {
              offsetX: 0,
              offsetY: 0,
              offsetZ: 0,
              rotX: 0,
              rotY: 0,
              rotZ: 0,
              scaleX: 1,
              scaleY: 1,
              scaleZ: 1
            },
            true
          );
        }
        this.refreshData();
      }
    );
    toolbar.appendChild(resetTransformBtn);

    const resetViewBtn = createFlatBtn(
      t('editor.inspector.nestedPreview.reset') || 'Reset',
      t('editor.inspector.nestedPreview.resetView') || 'Reset View Angle',
      () => {
        this.setViewPreset('front');
      }
    );
    toolbar.appendChild(resetViewBtn);
    this.canvasWrap.appendChild(toolbar);

    // Bottom-left compact live HUD readout
    this.hudEl = document.createElement('div');
    this.hudEl.className = 'nested-stage-canvas-hud';
    this.hudEl.style.position = 'absolute';
    this.hudEl.style.left = '10px';
    this.hudEl.style.bottom = '10px';
    this.hudEl.style.padding = '4px 8px';
    this.hudEl.style.borderRadius = '4px';
    this.hudEl.style.background = 'rgba(10, 15, 26, 0.78)';
    this.hudEl.style.color = '#cbd5e1';
    this.hudEl.style.fontSize = '11px';
    this.hudEl.style.fontFamily = 'monospace';
    this.hudEl.style.pointerEvents = 'none';
    this.canvasWrap.appendChild(this.hudEl);

    // Bottom-right subtle interaction hint
    const hintEl = document.createElement('div');
    hintEl.style.position = 'absolute';
    hintEl.style.right = '10px';
    hintEl.style.bottom = '10px';
    hintEl.style.color = '#64748b';
    hintEl.style.fontSize = '10px';
    hintEl.style.pointerEvents = 'none';
    hintEl.textContent =
      t('editor.inspector.nestedPreview.hint') ||
      'Center: Move | Handles: Stretch/Rotate | Alt+Rotate: 3D Tilt | Background: Orbit';
    this.canvasWrap.appendChild(hintEl);

    // Bottom Compact Delay Timeline Scrubber Bar
    const scrubBar = document.createElement('div');
    scrubBar.className = 'nested-stage-delay-scrubber';
    scrubBar.style.display = 'flex';
    scrubBar.style.alignItems = 'center';
    scrubBar.style.gap = '8px';
    scrubBar.style.padding = '6px 10px';
    scrubBar.style.background = 'rgba(10, 15, 26, 0.92)';
    scrubBar.style.borderTop = '1px solid rgba(255, 255, 255, 0.08)';
    scrubBar.style.flexShrink = '0';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.style.width = '26px';
    playBtn.style.height = '26px';
    playBtn.style.padding = '0';
    playBtn.style.border = 'none';
    playBtn.style.borderRadius = '3px';
    playBtn.style.background = 'transparent';
    playBtn.style.color = '#00e5ff';
    playBtn.style.cursor = 'pointer';
    playBtn.style.display = 'inline-flex';
    playBtn.style.alignItems = 'center';
    playBtn.style.justifyContent = 'center';
    playBtn.style.flexShrink = '0';
    playBtn.style.transition = 'background-color 160ms ease';
    playBtn.addEventListener('mouseenter', () => {
      playBtn.style.background = 'rgba(255, 255, 255, 0.08)';
    });
    playBtn.addEventListener('mouseleave', () => {
      playBtn.style.background = 'transparent';
    });
    playBtn.addEventListener('click', () => {
      if (this.isPlayingScrub) {
        this.stopScrubPlayback();
      } else {
        this.startScrubPlayback();
      }
    });
    this.scrubPlayBtn = playBtn;

    const scrubSlider = document.createElement('input');
    scrubSlider.type = 'range';
    scrubSlider.min = '0';
    scrubSlider.max = '2';
    scrubSlider.step = '0.02';
    scrubSlider.value = '2';
    scrubSlider.style.flex = '1';
    scrubSlider.style.minWidth = '0';
    scrubSlider.style.cursor = 'pointer';
    scrubSlider.addEventListener('input', (e) => {
      this.stopScrubPlayback();
      const val = parseFloat(e.target.value);
      this.scrubTime = Number.isFinite(val) ? val : 0;
      this._syncScrubberUI();
      this.redraw();
    });
    this.scrubSlider = scrubSlider;

    const scrubTimeLabel = document.createElement('span');
    scrubTimeLabel.style.fontSize = '11px';
    scrubTimeLabel.style.fontFamily = 'monospace';
    scrubTimeLabel.style.color = '#94a3b8';
    scrubTimeLabel.style.minWidth = '86px';
    scrubTimeLabel.style.textAlign = 'right';
    this.scrubTimeLabel = scrubTimeLabel;

    const scrubAllBtn = createFlatBtn(
      t('editor.inspector.nestedPreview.staticAll') || 'Static',
      t('editor.inspector.nestedPreview.staticAllTooltip') || 'Show all stages statically without delay scrubbing',
      () => {
        this.stopScrubPlayback();
        this.scrubTime = null;
        this._syncScrubberUI();
        this.redraw();
      }
    );
    this.scrubAllBtn = scrubAllBtn;

    scrubBar.appendChild(playBtn);
    scrubBar.appendChild(scrubSlider);
    scrubBar.appendChild(scrubTimeLabel);
    scrubBar.appendChild(scrubAllBtn);
    this.container.appendChild(scrubBar);

    this._syncScrubberUI();

    this.canvas.addEventListener('pointerdown', this._onPointerDown);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointermove', this._onPointerMove);
      window.addEventListener('pointerup', this._onPointerUp);
    }

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.redraw();
      });
      this.resizeObserver.observe(this.container);
    }

    this._syncToolbarState();
  }

  getElement() {
    return this.container;
  }

  setViewPreset(key) {
    const preset = VIEW_PRESETS[key] || VIEW_PRESETS.front;
    this.yaw = preset.yaw;
    this.pitch = preset.pitch;
    this.activeViewPreset = key;
    this._syncToolbarState();
    this.redraw();
  }

  _syncToolbarState() {
    for (const [key, btn] of this.presetButtons.entries()) {
      const isActive = key === this.activeViewPreset;
      btn.dataset.active = isActive ? 'true' : 'false';
      btn.style.background = isActive
        ? 'rgba(0, 229, 255, 0.16)'
        : 'transparent';
      btn.style.color = isActive ? '#00e5ff' : '#94a3b8';
    }
    if (this.visibilityBtn) {
      this.visibilityBtn.textContent = this.showAllStages
        ? (t('editor.inspector.nestedPreview.allStages') || 'All')
        : (t('editor.inspector.nestedPreview.activeOnly') || 'Active');
      this.visibilityBtn.style.color = this.showAllStages ? '#cbd5e1' : '#00e5ff';
    }
  }

  _getMaxScrubTime() {
    const stages = this.getStages() || [];
    let maxDelay = 0;
    for (const s of stages) {
      const d = Number(s?.delay);
      if (Number.isFinite(d) && d > maxDelay) {
        maxDelay = d;
      }
    }
    return Math.max(0.6, parseFloat((maxDelay + 0.5).toFixed(2)));
  }

  _syncScrubberUI() {
    const maxT = this._getMaxScrubTime();
    if (this.scrubSlider) {
      this.scrubSlider.max = String(maxT);
      this.scrubSlider.value = String(this.scrubTime === null ? maxT : Math.min(maxT, this.scrubTime));
    }
    if (this.scrubTimeLabel) {
      this.scrubTimeLabel.textContent = this.scrubTime === null
        ? `${maxT.toFixed(2)}s`
        : `${this.scrubTime.toFixed(2)}s / ${maxT.toFixed(2)}s`;
    }
    if (this.scrubPlayBtn) {
      const playTitle = this.isPlayingScrub
        ? (t('editor.inspector.nestedPreview.pauseDelay') || 'Pause Delay Preview')
        : (t('editor.inspector.nestedPreview.playDelay') || 'Play Delay Sequence');
      this.scrubPlayBtn.title = playTitle;
      if (typeof this.scrubPlayBtn.setAttribute === 'function') {
        this.scrubPlayBtn.setAttribute('aria-label', playTitle);
      }
      this.scrubPlayBtn.innerHTML = this.isPlayingScrub
        ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>'
        : '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"></polygon></svg>';
    }
    if (this.scrubAllBtn) {
      const isStatic = this.scrubTime === null;
      this.scrubAllBtn.dataset.active = isStatic ? 'true' : 'false';
      this.scrubAllBtn.style.background = isStatic ? 'rgba(0, 229, 255, 0.16)' : 'transparent';
      this.scrubAllBtn.style.color = isStatic ? '#00e5ff' : '#94a3b8';
    }
  }

  startScrubPlayback() {
    const maxT = this._getMaxScrubTime();
    if (this.scrubTime === null || this.scrubTime >= maxT - 0.02) {
      this.scrubTime = 0;
    }
    this.isPlayingScrub = true;
    this.scrubLastFrameTs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._syncScrubberUI();

    const step = (ts) => {
      if (!this.isPlayingScrub) return;
      const now = ts || (typeof performance !== 'undefined' ? performance.now() : Date.now());
      const dt = Math.min(0.08, Math.max(0, (now - this.scrubLastFrameTs) / 1000));
      this.scrubLastFrameTs = now;
      const curMax = this._getMaxScrubTime();
      this.scrubTime = (this.scrubTime || 0) + dt;
      if (this.scrubTime >= curMax) {
        this.scrubTime = curMax;
        this.isPlayingScrub = false;
        this.scrubRafId = null;
        this._syncScrubberUI();
        this.redraw();
        return;
      }
      this._syncScrubberUI();
      this.redraw();
      if (typeof requestAnimationFrame === 'function') {
        this.scrubRafId = requestAnimationFrame(step);
      }
    };

    if (typeof requestAnimationFrame === 'function') {
      this.scrubRafId = requestAnimationFrame(step);
    }
  }

  stopScrubPlayback() {
    this.isPlayingScrub = false;
    if (this.scrubRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.scrubRafId);
      this.scrubRafId = null;
    }
    this._syncScrubberUI();
  }

  refreshData() {
    const stages = this.getStages() || [];
    this.cachedSamples = sampleAllNestedStages(stages);
    this._syncScrubberUI();
    this.redraw();
  }

  _getCanvasMetrics() {
    const rect = typeof this.canvas.getBoundingClientRect === 'function'
      ? this.canvas.getBoundingClientRect()
      : { width: 520, height: 420, left: 0, top: 0 };
    const cssWidth = Math.max(240, rect.width || 520);
    const cssHeight = Math.max(240, rect.height || 420);
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    return {
      rect,
      cssWidth,
      cssHeight,
      dpr,
      cx: cssWidth * 0.5,
      cy: cssHeight * 0.5
    };
  }

  redraw() {
    if (!this.ctx || !this.canvas) {
      return;
    }

    const stages = this.getStages() || [];
    if (this.cachedSamples.length !== stages.length) {
      this.cachedSamples = sampleAllNestedStages(stages);
    }

    const activeIdx = Math.max(
      0,
      Math.min(
        stages.length - 1,
        this.getActiveStageIndex() || 0
      )
    );
    const { cssWidth, cssHeight, dpr, cx, cy } = this._getCanvasMetrics();

    if (
      this.canvas.width !== Math.round(cssWidth * dpr) ||
      this.canvas.height !== Math.round(cssHeight * dpr)
    ) {
      this.canvas.width = Math.round(cssWidth * dpr);
      this.canvas.height = Math.round(cssHeight * dpr);
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssWidth, cssHeight);

    const minDim = Math.min(cssWidth, cssHeight);
    this.pixelsPerUnit = (minDim * 0.36) / SCALE_MAX;

    // 1. Subtle world origin reference rings & axes
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.11)';
    ctx.lineWidth = 1;
    for (const refScale of [0.5, 1.0, 1.5, 2.0]) {
      ctx.beginPath();
      ctx.arc(cx, cy, refScale * this.pixelsPerUnit, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx - 12, cy);
    ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12);
    ctx.lineTo(cx, cy + 12);
    ctx.stroke();

    // 2. Project all visible stage points and depth-sort back-to-front
    const projected = [];
    const view = {
      yaw: this.yaw,
      pitch: this.pitch,
      pixelsPerUnit: this.pixelsPerUnit
    };
    const worldCenter = { cx, cy };

    for (const sample of this.cachedSamples) {
      const isActive = sample.stageIndex === activeIdx;
      if (!this.showAllStages && !isActive) {
        continue;
      }
      const scrubFactor = computeStageScrubFactor(
        sample.delay,
        this.scrubTime
      );
      if (scrubFactor <= 0) {
        continue;
      }
      const scx = sample.center.x;
      const scy = sample.center.y;
      const scz = sample.center.z;
      for (const pt of sample.points) {
        const effPt = scrubFactor < 0.999
          ? {
              x: scx + (pt.x - scx) * scrubFactor,
              y: scy + (pt.y - scy) * scrubFactor,
              z: scz + (pt.z - scz) * scrubFactor
            }
          : pt;
        const p = projectPoint3D(effPt, view, worldCenter);
        projected.push({
          sx: p.sx,
          sy: p.sy,
          depth: p.depth,
          perspective: p.perspective,
          color: pt.color,
          stageIndex: sample.stageIndex,
          isActive
        });
      }
    }

    projected.sort((a, b) => a.depth - b.depth);
    this.projectedPoints = projected;

    // 3. Draw depth-sorted points
    for (const pt of projected) {
      const depthAlpha = Math.max(0.35, Math.min(1.0, 0.65 + pt.depth * 0.18));
      const baseAlpha = pt.isActive ? depthAlpha : depthAlpha * 0.28;
      const radius = (pt.isActive ? 2.6 : 1.9) * Math.max(0.7, Math.min(1.35, pt.perspective));

      ctx.globalAlpha = baseAlpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.sx, pt.sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1.0;

    // 4. Draw interactive gizmos around active stage's projected center
    const activeSample = this.cachedSamples[activeIdx];
    if (activeSample) {
      const stageCenter2D = projectPoint3D(
        activeSample.center,
        view,
        worldCenter
      );
      const gx = stageCenter2D.sx;
      const gy = stageCenter2D.sy;
      const perspScale = this.pixelsPerUnit * stageCenter2D.perspective;
      const rx = Math.max(20, activeSample.scale * activeSample.transform.scaleX * perspScale);
      const ry = Math.max(20, activeSample.scale * activeSample.transform.scaleY * perspScale);

      const east = { x: gx + rx, y: gy };
      const west = { x: gx - rx, y: gy };
      const north = { x: gx, y: gy - ry };
      const south = { x: gx, y: gy + ry };
      const rotHandle = { x: gx, y: gy - ry - ROTATE_STEM_PX };

      this.gizmo = {
        gx,
        gy,
        rx,
        ry,
        perspScale,
        east,
        west,
        north,
        south,
        rotHandle
      };

      ctx.save();
      // Offset vector line from world origin to stage center
      if (Math.hypot(gx - cx, gy - cy) > 3) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(gx, gy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Dashed bounding ellipse for scale / axis-stretch
      ctx.strokeStyle = (this.dragMode === 'scale' || this.dragMode === 'scaleX' || this.dragMode === 'scaleY')
        ? '#00e5ff'
        : 'rgba(0, 229, 255, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Rotation stem + gold rotation handle
      ctx.strokeStyle = this.dragMode === 'rotate' ? '#fbbf24' : 'rgba(251, 191, 36, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(north.x, north.y);
      ctx.lineTo(rotHandle.x, rotHandle.y);
      ctx.stroke();

      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(rotHandle.x, rotHandle.y, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Axis stretch handles (cyan squares)
      ctx.fillStyle = '#00e5ff';
      for (const h of [east, west, north, south]) {
        ctx.fillRect(h.x - 3.5, h.y - 3.5, 7, 7);
      }

      // Move center handle (white-ringed dot)
      ctx.fillStyle = this.dragMode === 'move' ? '#38bdf8' : '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(gx, gy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      if (this.hudEl) {
        const stageLabel = t('editor.inspector.fields.stage') || 'Stage';
        const tr = activeSample.transform;
        this.hudEl.textContent =
          `${stageLabel} ${activeIdx + 1} | ${activeSample.shapeType} | ` +
          `Scale ${activeSample.scale.toFixed(2)}x (${tr.scaleX.toFixed(2)}, ${tr.scaleY.toFixed(2)}) | ` +
          `Pos (${tr.offsetX.toFixed(2)}, ${tr.offsetY.toFixed(2)}, ${tr.offsetZ.toFixed(2)}) | ` +
          `Rot (${Math.round(tr.rotX)}°, ${Math.round(tr.rotY)}°, ${Math.round(tr.rotZ)}°)`;
      }
    } else {
      this.gizmo = null;
      if (this.hudEl) {
        this.hudEl.textContent = '';
      }
    }

    ctx.restore();
  }

  _getLocalCoords(e) {
    const { rect } = this._getCanvasMetrics();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    };
  }

  _hitTestGizmo(x, y) {
    const g = this.gizmo;
    if (!g) return null;

    if (Math.hypot(x - g.gx, y - g.gy) <= HANDLE_HIT_RADIUS) {
      return 'move';
    }
    if (Math.hypot(x - g.rotHandle.x, y - g.rotHandle.y) <= HANDLE_HIT_RADIUS) {
      return 'rotate';
    }
    if (
      Math.hypot(x - g.east.x, y - g.east.y) <= HANDLE_HIT_RADIUS
      || Math.hypot(x - g.west.x, y - g.west.y) <= HANDLE_HIT_RADIUS
    ) {
      return 'scaleX';
    }
    if (
      Math.hypot(x - g.north.x, y - g.north.y) <= HANDLE_HIT_RADIUS
      || Math.hypot(x - g.south.x, y - g.south.y) <= HANDLE_HIT_RADIUS
    ) {
      return 'scaleY';
    }

    // Check proximity to ellipse perimeter for uniform scale
    const nx = (x - g.gx) / g.rx;
    const ny = (y - g.gy) / g.ry;
    const normDist = Math.hypot(nx, ny);
    const avgRadius = (g.rx + g.ry) * 0.5;
    if (Math.abs((normDist - 1) * avgRadius) <= RING_HIT_TOLERANCE) {
      return 'scale';
    }
    return null;
  }

  _pickStageAt(x, y) {
    let bestStageIdx = -1;
    let bestDist = STAGE_PICK_TOLERANCE;
    for (let i = this.projectedPoints.length - 1; i >= 0; i -= 1) {
      const pt = this.projectedPoints[i];
      const d = Math.hypot(pt.sx - x, pt.sy - y);
      if (d < bestDist) {
        bestDist = d;
        bestStageIdx = pt.stageIndex;
      }
    }
    return bestStageIdx;
  }

  _cursorForHit(hit) {
    if (hit === 'move') return 'move';
    if (hit === 'rotate') return 'alias';
    if (hit === 'scaleX') return 'ew-resize';
    if (hit === 'scaleY') return 'ns-resize';
    if (hit === 'scale') return 'nwse-resize';
    return 'grab';
  }

  _computeTransformPatch(e) {
    const { x, y } = this._getLocalCoords(e);
    const g = this.gizmo;
    const startTr = this.dragStartTransform;
    if (!g || !startTr) return null;

    const isTopView = Math.abs(this.pitch) > Math.PI * 0.35;
    const dxPx = e.clientX - this.dragStartX;
    const dyPx = e.clientY - this.dragStartY;

    if (this.dragMode === 'move') {
      const dxUnits = dxPx / g.perspScale;
      const dyUnits = -dyPx / g.perspScale;
      if (isTopView) {
        return {
          offsetX: snapValue(startTr.offsetX + dxUnits, OFFSET_MIN, OFFSET_MAX, OFFSET_STEP),
          offsetZ: snapValue(startTr.offsetZ - dyUnits, OFFSET_MIN, OFFSET_MAX, OFFSET_STEP)
        };
      }
      return {
        offsetX: snapValue(startTr.offsetX + dxUnits, OFFSET_MIN, OFFSET_MAX, OFFSET_STEP),
        offsetY: snapValue(startTr.offsetY + dyUnits, OFFSET_MIN, OFFSET_MAX, OFFSET_STEP)
      };
    }

    if (this.dragMode === 'scaleX') {
      const distX = Math.abs(x - g.gx);
      const nextScaleX = snapValue(
        distX / Math.max(1, this.dragStartScale * g.perspScale),
        AXIS_SCALE_MIN,
        AXIS_SCALE_MAX,
        SCALE_STEP
      );
      return { scaleX: nextScaleX };
    }

    if (this.dragMode === 'scaleY') {
      const distY = Math.abs(y - g.gy);
      const nextScaleY = snapValue(
        distY / Math.max(1, this.dragStartScale * g.perspScale),
        AXIS_SCALE_MIN,
        AXIS_SCALE_MAX,
        SCALE_STEP
      );
      return { scaleY: nextScaleY };
    }

    if (this.dragMode === 'scale') {
      const dist = Math.hypot(x - g.gx, y - g.gy);
      const nextScale = snapValue(
        dist / Math.max(1, g.perspScale),
        SCALE_MIN,
        SCALE_MAX,
        SCALE_STEP
      );
      return { scale: nextScale };
    }

    if (this.dragMode === 'rotate') {
      const step = e.shiftKey ? 1 : ROT_STEP;
      if (e.altKey) {
        const nextRotY = wrapAngleDeg(Math.round((startTr.rotY + dxPx * 0.65) / step) * step);
        const nextRotX = wrapAngleDeg(Math.round((startTr.rotX + dyPx * 0.65) / step) * step);
        return {
          rotX: nextRotX,
          rotY: nextRotY
        };
      }
      const curAngle = Math.atan2(y - g.gy, x - g.gx);
      const deltaDeg = ((curAngle - this.dragStartAngle) * 180) / Math.PI;
      if (isTopView) {
        const nextRotY = wrapAngleDeg(Math.round((startTr.rotY - deltaDeg) / step) * step);
        return { rotY: nextRotY };
      }
      const nextRotZ = wrapAngleDeg(Math.round((startTr.rotZ - deltaDeg) / step) * step);
      return { rotZ: nextRotZ };
    }

    return null;
  }

  _handlePointerDown(e) {
    if (e.button !== 0) return;
    const { x, y } = this._getLocalCoords(e);
    this.dragStartX = e.clientX;
    this.dragStartY = e.clientY;
    this.dragStartYaw = this.yaw;
    this.dragStartPitch = this.pitch;
    this.dragMoved = false;

    const activeIdx = this.getActiveStageIndex() || 0;
    const activeSample = this.cachedSamples[activeIdx];
    const hit = this._hitTestGizmo(x, y);
    if (hit && activeSample) {
      this.dragMode = hit;
      this.dragStartTransform = { ...activeSample.transform };
      this.dragStartScale = activeSample.scale;
      if (hit === 'rotate' && this.gizmo) {
        this.dragStartAngle = Math.atan2(y - this.gizmo.gy, x - this.gizmo.gx);
      }
      this.canvas.style.cursor = this._cursorForHit(hit);
      return;
    }

    this.dragMode = 'orbit';
    this.canvas.style.cursor = 'grabbing';
  }

  _handlePointerMove(e) {
    if (!this.dragMode) {
      if (e.target === this.canvas) {
        const { x, y } = this._getLocalCoords(e);
        const hit = this._hitTestGizmo(x, y);
        if (hit) {
          this.canvas.style.cursor = this._cursorForHit(hit);
        } else if (this._pickStageAt(x, y) >= 0) {
          this.canvas.style.cursor = 'pointer';
        } else {
          this.canvas.style.cursor = 'grab';
        }
      }
      return;
    }

    const dx = e.clientX - this.dragStartX;
    const dy = e.clientY - this.dragStartY;
    if (Math.hypot(dx, dy) > 3) {
      this.dragMoved = true;
    }

    if (this.dragMode === 'orbit') {
      this.yaw = this.dragStartYaw + dx * 0.009;
      this.pitch = Math.max(
        -Math.PI / 2 + 0.01,
        Math.min(Math.PI / 2 - 0.01, this.dragStartPitch + dy * 0.009)
      );
      this.activeViewPreset = null;
      this._syncToolbarState();
      this.redraw();
      return;
    }

    const patch = this._computeTransformPatch(e);
    if (patch && typeof this.onTransformChange === 'function') {
      const activeIdx = this.getActiveStageIndex() || 0;
      this.onTransformChange(activeIdx, patch, false);
      this.refreshData();
    }
  }

  _handlePointerUp(e) {
    if (!this.dragMode) return;
    const prevMode = this.dragMode;
    const patch = prevMode !== 'orbit' ? this._computeTransformPatch(e) : null;
    this.dragMode = null;
    this.canvas.style.cursor = 'grab';

    if (prevMode !== 'orbit') {
      if (patch && typeof this.onTransformChange === 'function') {
        const activeIdx = this.getActiveStageIndex() || 0;
        this.onTransformChange(activeIdx, patch, true);
      }
      this.refreshData();
      return;
    }

    if (!this.dragMoved) {
      const { x, y } = this._getLocalCoords(e);
      const pickedIdx = this._pickStageAt(x, y);
      if (pickedIdx >= 0 && pickedIdx !== (this.getActiveStageIndex() || 0)) {
        if (typeof this.onSelectStage === 'function') {
          this.onSelectStage(pickedIdx);
        }
      }
    }
  }

  dispose() {
    this.stopScrubPlayback();
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this._onPointerDown);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointermove', this._onPointerMove);
      window.removeEventListener('pointerup', this._onPointerUp);
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }
}
