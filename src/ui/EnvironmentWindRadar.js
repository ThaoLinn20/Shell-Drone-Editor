import * as THREE from 'three';
import { LAUNCH_ZONE_CONFIG } from '../config/launchZone.js';
import { renderingConfig } from '../config/rendering.js';
import { t } from '../config/lang/i18n.js';
import { globalEventBus } from '../core/EventBus.js';

const RADAR_SIZE = 158;
const WORLD_RANGE = 220;
const MAX_NORM_RADIUS = 0.88;
const BASE_WIND_MAGNITUDE = 6.04;
const UPDATE_INTERVAL_MS = 50;

export function computeWindRadarProjection(
  cameraPos = { x: 0, y: 6, z: 420 },
  lookDir = { x: 0, y: 0, z: -1 },
  windVec = { x: 0, y: 0, z: 0 },
  options = {}
) {
  const size = options.size ?? RADAR_SIZE;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const radius = size * 0.44;
  const worldRange = options.worldRange ?? WORLD_RANGE;

  const centerX = LAUNCH_ZONE_CONFIG.center?.x ?? 0;
  const centerZ = LAUNCH_ZONE_CONFIG.center?.z ?? 340;
  const bargeHalfW = LAUNCH_ZONE_CONFIG.launchRadiusX ?? 120;
  const bargeHalfD = LAUNCH_ZONE_CONFIG.launchRadiusZ ?? 22;

  const rawNormX = ((cameraPos.x ?? 0) - centerX) / worldRange;
  const rawNormZ = ((cameraPos.z ?? 0) - centerZ) / worldRange;
  const distNorm = Math.hypot(rawNormX, rawNormZ);
  const clamped = distNorm > MAX_NORM_RADIUS;
  const clampScale = clamped ? (MAX_NORM_RADIUS / distNorm) : 1.0;

  const normX = rawNormX * clampScale;
  const normZ = rawNormZ * clampScale;

  const px = cx + normX * radius;
  const py = cy + normZ * radius;

  const lx = lookDir?.x ?? 0;
  const lz = lookDir?.z ?? -1;
  const lookLen = Math.hypot(lx, lz);
  const lookAngle = lookLen > 1e-4
    ? Math.atan2(lz, lx)
    : -Math.PI * 0.5;

  const wx = windVec?.x ?? 0;
  const wz = windVec?.z ?? 0;
  const windHorizMag = Math.hypot(wx, wz);
  const windSpeedMult = windHorizMag / BASE_WIND_MAGNITUDE;
  const windAngleRad = windHorizMag > 1e-4
    ? Math.atan2(wz, wx)
    : 0;
  const windAngleDeg = ((windAngleRad * 180) / Math.PI + 360) % 360;
  const arrowLength = windHorizMag >= 0.05
    ? Math.min(46, Math.max(18, 18 + windSpeedMult * 14))
    : 0;

  return {
    cx,
    cy,
    radius,
    px,
    py,
    clamped,
    lookAngle,
    bargeWidthPx: (bargeHalfW * 2 / worldRange) * radius,
    bargeDepthPx: Math.max(5, (bargeHalfD * 2 / worldRange) * radius),
    windHorizMag,
    windSpeedMult,
    windAngleRad,
    windAngleDeg,
    arrowLength,
    arrowEndX: px + Math.cos(windAngleRad) * arrowLength,
    arrowEndY: py + Math.sin(windAngleRad) * arrowLength
  };
}

export class EnvironmentWindRadar {
  constructor({
    camera = null,
    smokeSystem = null,
    enabled = true,
    settingsOpen = false
  } = {}) {
    this.camera = camera;
    this.smokeSystem = smokeSystem;
    this.enabled = Boolean(enabled);
    this.settingsOpen = Boolean(settingsOpen);
    this.hudHidden = false;
    this.collapsed = false;
    this.lastDrawTime = -Infinity;
    this.lastSignature = '';
    this._lookVec = new THREE.Vector3();
    this._eventSubscriptions = [];

    try {
      if (
        typeof localStorage !== 'undefined' &&
        localStorage.getItem('wind_radar_collapsed') === 'true'
      ) {
        this.collapsed = true;
      }
    } catch {
      // Ignore storage errors
    }

    this._createDOM();
    this._applyVisibility();

    this._eventSubscriptions.push(
      globalEventBus.on('language:changed', () => {
        this.refreshLocale();
        this.lastSignature = '';
        this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
      }),
      globalEventBus.on('wind:speed', () => {
        this.lastSignature = '';
        this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
      }),
      globalEventBus.on('wind:direction', () => {
        this.lastSignature = '';
        this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
      }),
      globalEventBus.on('settings:visibility-changed', (detail) => {
        this.setSettingsOpen(Boolean(detail && detail.open));
      })
    );

    this.update(0);
  }

  _createDOM() {
    this.container = document.createElement('div');
    this.container.className = 'wind-radar-panel';
    if (this.collapsed) {
      this.container.classList.add('is-collapsed');
    }

    const header = document.createElement('div');
    header.className = 'wind-radar-header';

    this.titleEl = document.createElement('span');
    this.titleEl.className = 'wind-radar-title';

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'wind-radar-toggle-btn';
    this.toggleBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      this.setCollapsed(!this.collapsed);
    });

    header.appendChild(this.titleEl);
    header.appendChild(this.toggleBtn);

    this.bodyEl = document.createElement('div');
    this.bodyEl.className = 'wind-radar-body';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'wind-radar-canvas';
    const dpr = typeof window !== 'undefined'
      ? Math.min(2, window.devicePixelRatio || 1)
      : 1;
    this.canvasDpr = dpr;
    this.canvas.width = Math.round(RADAR_SIZE * dpr);
    this.canvas.height = Math.round(RADAR_SIZE * dpr);
    this.canvas.style.width = `${RADAR_SIZE}px`;
    this.canvas.style.height = `${RADAR_SIZE}px`;
    this.ctx = typeof this.canvas.getContext === 'function'
      ? this.canvas.getContext('2d')
      : null;

    this.readoutEl = document.createElement('div');
    this.readoutEl.className = 'wind-radar-readout';

    this.posLineEl = document.createElement('div');
    this.posLineEl.className = 'wind-radar-readout-line';

    this.windLineEl = document.createElement('div');
    this.windLineEl.className = 'wind-radar-readout-line wind-radar-wind-line';

    this.readoutEl.appendChild(this.posLineEl);
    this.readoutEl.appendChild(this.windLineEl);

    this.bodyEl.appendChild(this.canvas);
    this.bodyEl.appendChild(this.readoutEl);

    this.container.appendChild(header);
    this.container.appendChild(this.bodyEl);

    this.refreshLocale();
    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.container);
    }
  }

  refreshLocale() {
    if (this.titleEl) {
      this.titleEl.textContent = t('editor.windRadarTitle') || 'Position & Wind';
    }
    if (this.toggleBtn) {
      const label = this.collapsed
        ? (t('editor.windRadarShow') || 'Expand radar')
        : (t('editor.windRadarHide') || 'Collapse radar');
      this.toggleBtn.title = label;
      this.toggleBtn.setAttribute('aria-label', label);
      this.toggleBtn.innerHTML = this.collapsed
        ? [
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<polyline points="18 15 12 9 6 15"></polyline>',
          '</svg>'
        ].join('')
        : [
          '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"',
          ' stroke="currentColor" stroke-width="2" stroke-linecap="round"',
          ' stroke-linejoin="round">',
          '<polyline points="6 9 12 15 18 9"></polyline>',
          '</svg>'
        ].join('');
    }
  }

  setCollapsed(collapsed) {
    this.collapsed = Boolean(collapsed);
    if (this.container && this.container.classList) {
      this.container.classList.toggle('is-collapsed', this.collapsed);
    }
    if (this.bodyEl) {
      this.bodyEl.setAttribute('aria-hidden', this.collapsed ? 'true' : 'false');
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(
          'wind_radar_collapsed',
          this.collapsed ? 'true' : 'false'
        );
      }
    } catch {
      // Ignore storage errors
    }
    this.refreshLocale();
    if (!this.collapsed) {
      this.lastSignature = '';
      this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
    }
  }

  setSettingsOpen(open) {
    this.settingsOpen = Boolean(open);
    this._applyVisibility();
    if (this.settingsOpen && this.enabled && !this.hudHidden && !this.collapsed) {
      this.lastSignature = '';
      this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this._applyVisibility();
    if (this.settingsOpen && this.enabled && !this.hudHidden && !this.collapsed) {
      this.lastSignature = '';
      this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
    }
  }

  setHudHidden(hidden) {
    this.hudHidden = Boolean(hidden);
    this._applyVisibility();
    if (this.settingsOpen && this.enabled && !this.hudHidden && !this.collapsed) {
      this.lastSignature = '';
      this.update(this.lastDrawTime + UPDATE_INTERVAL_MS + 1);
    }
  }

  _applyVisibility() {
    if (!this.container) {
      return;
    }
    const visible = this.settingsOpen && this.enabled && !this.hudHidden;
    this.container.style.display = visible ? '' : 'none';
    this.container.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  _readWindVector() {
    if (this.smokeSystem && this.smokeSystem.currentWind) {
      return this.smokeSystem.currentWind;
    }
    const deg = renderingConfig.wind?.direction ?? renderingConfig.smoke?.windDirection ?? 25;
    const speed = renderingConfig.wind?.speed ?? renderingConfig.smoke?.windSpeed ?? 1.0;
    const rad = ((deg % 360) * Math.PI) / 180;
    return {
      x: Math.cos(rad) * BASE_WIND_MAGNITUDE * speed,
      y: 0,
      z: Math.sin(rad) * BASE_WIND_MAGNITUDE * speed
    };
  }

  update(nowMs = (typeof performance !== 'undefined' ? performance.now() : Date.now())) {
    if (!this.settingsOpen || !this.enabled || this.hudHidden || this.collapsed) {
      return false;
    }
    if (nowMs - this.lastDrawTime < UPDATE_INTERVAL_MS) {
      return false;
    }

    const camPos = this.camera?.position || { x: 0, y: 6, z: 420 };
    if (this.camera && typeof this.camera.getWorldDirection === 'function') {
      this.camera.getWorldDirection(this._lookVec);
    } else {
      this._lookVec.set(0, 0, -1);
    }
    const windVec = this._readWindVector();

    const sig = [
      Math.round((camPos.x ?? 0) * 10),
      Math.round((camPos.y ?? 0) * 10),
      Math.round((camPos.z ?? 0) * 10),
      Math.round(this._lookVec.x * 100),
      Math.round(this._lookVec.z * 100),
      Math.round((windVec.x ?? 0) * 100),
      Math.round((windVec.z ?? 0) * 100)
    ].join('|');

    if (sig === this.lastSignature) {
      return false;
    }
    this.lastSignature = sig;
    this.lastDrawTime = nowMs;

    const proj = computeWindRadarProjection(
      camPos,
      this._lookVec,
      windVec,
      { size: RADAR_SIZE }
    );
    this._renderCanvas(proj);
    this._renderReadout(
      camPos,
      proj
    );
    return true;
  }

  _renderReadout(camPos, proj) {
    const rx = Math.round(camPos.x ?? 0);
    const ry = Math.round(camPos.y ?? 0);
    const rz = Math.round(camPos.z ?? 0);
    if (this.posLineEl) {
      const posLabel = t('editor.windRadarPos') || 'Pos';
      this.posLineEl.textContent = `${posLabel} ${rx}, ${ry}, ${rz}`;
    }
    if (this.windLineEl) {
      const windLabel = t('editor.windRadarWind') || 'Wind';
      const degRounded = Math.round(proj.windAngleDeg);
      const speedText = `${proj.windSpeedMult.toFixed(2)}x`;
      this.windLineEl.textContent = `${windLabel} ${degRounded}\u00B0 ${speedText}`;
    }
  }

  _renderCanvas(proj) {
    const ctx = this.ctx;
    if (!ctx) {
      return;
    }

    const dpr = this.canvasDpr || 1;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, RADAR_SIZE, RADAR_SIZE);

    const {
      cx,
      cy,
      radius,
      px,
      py,
      clamped,
      lookAngle,
      bargeWidthPx,
      bargeDepthPx,
      arrowLength,
      arrowEndX,
      arrowEndY
    } = proj;

    // 1. Subtle radar background rings & crosshairs
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(8, 13, 24, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = clamped
      ? 'rgba(245, 158, 11, 0.45)'
      : 'rgba(56, 189, 248, 0.25)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, radius * 0.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.1)';
    ctx.stroke();

    // 2. Stage forward indicator at top (-Z)
    ctx.fillStyle = 'rgba(148, 163, 184, 0.7)';
    ctx.font = '600 9px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('STAGE', cx, cy - radius + 10);

    // 3. Fixed LaunchBarge reference bar at stage center
    ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 1.2;
    ctx.fillRect(
      cx - bargeWidthPx * 0.5,
      cy - bargeDepthPx * 0.5,
      bargeWidthPx,
      bargeDepthPx
    );
    ctx.strokeRect(
      cx - bargeWidthPx * 0.5,
      cy - bargeDepthPx * 0.5,
      bargeWidthPx,
      bargeDepthPx
    );

    // 4. Camera FOV cone from standing position
    const halfFov = THREE.MathUtils.degToRad((this.camera?.fov ?? 65) * 0.5);
    const coneLength = 34;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(
      px,
      py,
      coneLength,
      lookAngle - halfFov,
      lookAngle + halfFov
    );
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fill();

    // 5. Wind direction arrow anchored right at the standing position
    if (arrowLength > 0) {
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(arrowEndX, arrowEndY);
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.stroke();

      const headSize = 6.5;
      const a1 = proj.windAngleRad + Math.PI * 0.82;
      const a2 = proj.windAngleRad - Math.PI * 0.82;
      ctx.beginPath();
      ctx.moveTo(arrowEndX, arrowEndY);
      ctx.lineTo(
        arrowEndX + Math.cos(a1) * headSize,
        arrowEndY + Math.sin(a1) * headSize
      );
      ctx.lineTo(
        arrowEndX + Math.cos(a2) * headSize,
        arrowEndY + Math.sin(a2) * headSize
      );
      ctx.closePath();
      ctx.fillStyle = '#fbbf24';
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // 6. Standing position dot on top of cone & arrow origin
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(px, py, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.restore();
  }

  destroy() {
    for (const unsub of this._eventSubscriptions) {
      unsub();
    }
    this._eventSubscriptions = [];
    if (this.container && this.container.parentElement) {
      this.container.parentElement.removeChild(this.container);
    }
  }
}
