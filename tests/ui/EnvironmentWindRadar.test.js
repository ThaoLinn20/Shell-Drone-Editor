import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi
} from 'vitest';
import { applySetting } from '../../src/config/settings.js';
import { globalEventBus } from '../../src/core/EventBus.js';

function createMockElement(tag = 'div') {
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  const el = {
    tagName: tag.toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    parentElement: null,
    textContent: '',
    innerHTML: '',
    width: 0,
    height: 0,
    getContext: vi.fn(() => null),
    appendChild: vi.fn((child) => {
      el.children.push(child);
      child.parentElement = el;
      return child;
    }),
    removeChild: vi.fn((child) => {
      el.children = el.children.filter((c) => c !== child);
      child.parentElement = null;
    }),
    addEventListener: vi.fn((ev, cb) => {
      if (!listeners[ev]) {
        listeners[ev] = [];
      }
      listeners[ev].push(cb);
    }),
    dispatchEvent: (event) => {
      const evt = event || {};
      if (!evt.stopPropagation) {
        evt.stopPropagation = () => {};
      }
      for (const cb of (listeners[evt.type] || [])) {
        cb(evt);
      }
    },
    setAttribute: vi.fn((k, v) => {
      attrs[k] = String(v);
    }),
    getAttribute: vi.fn((k) => (k in attrs ? attrs[k] : null)),
    classList: {
      add: vi.fn((c) => classes.add(c)),
      remove: vi.fn((c) => classes.delete(c)),
      toggle: vi.fn((c, force) => {
        if (force === undefined) {
          if (classes.has(c)) {
            classes.delete(c);
            return false;
          }
          classes.add(c);
          return true;
        }
        if (force) {
          classes.add(c);
          return true;
        }
        classes.delete(c);
        return false;
      }),
      contains: vi.fn((c) => classes.has(c))
    }
  };
  return el;
}

describe('EnvironmentWindRadar', () => {
  let EnvironmentWindRadar;
  let computeWindRadarProjection;
  let storage;
  let radar;

  beforeEach(async () => {
    storage = new Map();
    vi.stubGlobal(
      'localStorage',
      {
        getItem: (key) => (storage.has(key) ? storage.get(key) : null),
        setItem: (key, val) => storage.set(key, String(val))
      }
    );

    const body = createMockElement('body');
    vi.stubGlobal(
      'document',
      {
        body,
        createElement: vi.fn((tag) => createMockElement(tag))
      }
    );
    vi.stubGlobal(
      'window',
      {
        devicePixelRatio: 1
      }
    );

    const mod = await import('../../src/ui/EnvironmentWindRadar.js');
    EnvironmentWindRadar = mod.EnvironmentWindRadar;
    computeWindRadarProjection = mod.computeWindRadarProjection;
  });

  afterEach(() => {
    if (radar) {
      radar.destroy();
      radar = null;
    }
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('projects standing position below stage and anchors wind arrow directly at standing point', () => {
    const proj = computeWindRadarProjection(
      { x: 0, y: 6, z: 420 },
      { x: 0, y: 0, z: -1 },
      { x: 6.04, y: 0, z: 0 }
    );

    expect(proj.clamped).toBe(false);
    expect(proj.px).toBeCloseTo(proj.cx, 3);
    expect(proj.py).toBeGreaterThan(proj.cy);
    expect(proj.windAngleDeg).toBeCloseTo(0, 3);
    expect(proj.windSpeedMult).toBeCloseTo(1.0, 2);
    expect(proj.arrowLength).toBeGreaterThan(0);
    expect(proj.arrowEndX).toBeGreaterThan(proj.px);
    expect(proj.arrowEndY).toBeCloseTo(proj.py, 3);
  });

  it('clamps out-of-range camera coordinates onto radar ring and hides arrow on calm wind', () => {
    const proj = computeWindRadarProjection(
      { x: 800, y: 100, z: 950 },
      { x: -1, y: 0, z: 0 },
      { x: 0, y: 0, z: 0 }
    );

    expect(proj.clamped).toBe(true);
    expect(
      Math.hypot(proj.px - proj.cx, proj.py - proj.cy)
    ).toBeLessThanOrEqual(proj.radius);
    expect(proj.arrowLength).toBe(0);
  });

  it('dirty-checks and throttles redraws, and updates readout when position or wind changes', () => {
    const mockCamera = {
      fov: 65,
      position: { x: 0, y: 6, z: 420 },
      getWorldDirection: vi.fn((out) => out.set(0, 0, -1))
    };
    const mockSmoke = {
      currentWind: { x: 0, y: 0.8, z: -6.04 }
    };

    radar = new EnvironmentWindRadar({
      camera: mockCamera,
      smokeSystem: mockSmoke,
      enabled: true,
      settingsOpen: true
    });

    expect(radar.posLineEl.textContent).toContain('0, 6, 420');
    expect(radar.windLineEl.textContent).toContain('270');
    expect(radar.windLineEl.textContent).toContain('1.00x');

    // Within 50ms throttle window -> skipped
    expect(radar.update(10)).toBe(false);

    // Beyond 50ms but state unchanged -> skipped by dirty check
    expect(radar.update(100)).toBe(false);

    // Position changed and throttle elapsed -> redraws
    mockCamera.position.x = 45;
    mockCamera.position.z = 380;
    expect(radar.update(160)).toBe(true);
    expect(radar.posLineEl.textContent).toContain('45, 6, 380');

    // Wind changed event triggers refresh
    mockSmoke.currentWind.x = 12.08;
    mockSmoke.currentWind.z = 0;
    globalEventBus.emit('wind:speed', 2.0);
    expect(radar.windLineEl.textContent).toContain('2.00x');
  });

  it('supports collapse persistence, Shift+Y HUD hide, and show_wind_radar setting toggle', () => {
    const mockCamera = {
      fov: 65,
      position: { x: 0, y: 6, z: 420 },
      getWorldDirection: vi.fn((out) => out.set(0, 0, -1))
    };

    radar = new EnvironmentWindRadar({
      camera: mockCamera,
      smokeSystem: { currentWind: { x: 6.04, y: 0.8, z: 0 } },
      enabled: true
    });

    expect(radar.settingsOpen).toBe(false);
    expect(radar.container.style.display).toBe('none');

    globalEventBus.emit('settings:visibility-changed', { open: true });
    expect(radar.settingsOpen).toBe(true);
    expect(radar.container.style.display).toBe('');

    radar.toggleBtn.dispatchEvent({ type: 'click' });
    expect(radar.collapsed).toBe(true);
    expect(storage.get('wind_radar_collapsed')).toBe('true');

    radar.setHudHidden(true);
    expect(radar.container.style.display).toBe('none');
    radar.setHudHidden(false);
    expect(radar.container.style.display).toBe('');

    applySetting(
      'show_wind_radar',
      false,
      { windRadar: radar }
    );
    expect(radar.enabled).toBe(false);
    expect(radar.container.style.display).toBe('none');

    applySetting(
      'show_wind_radar',
      true,
      { windRadar: radar }
    );
    expect(radar.enabled).toBe(true);
    expect(radar.container.style.display).toBe('');

    globalEventBus.emit('settings:visibility-changed', { open: false });
    expect(radar.settingsOpen).toBe(false);
    expect(radar.container.style.display).toBe('none');

    // Empty context should not throw
    expect(() => applySetting('show_wind_radar', true, {})).not.toThrow();
  });
});
