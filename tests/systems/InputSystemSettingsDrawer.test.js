import {
  describe,
  it,
  expect,
  beforeEach,
  afterEach,
  vi
} from 'vitest';
import { globalEventBus } from '../../src/core/EventBus.js';

vi.mock(
  'three/examples/jsm/controls/PointerLockControls.js',
  () => ({
    PointerLockControls: class MockPointerLockControls {
      constructor() {
        this.isLocked = false;
        this.listeners = {};
        this.unlock = vi.fn(() => {
          this.isLocked = false;
        });
        this.lock = vi.fn(() => {
          this.isLocked = true;
        });
      }

      addEventListener(type, fn) {
        if (!this.listeners[type]) {
          this.listeners[type] = [];
        }
        this.listeners[type].push(fn);
      }

      getObject() {
        return { position: { x: 0, y: 0, z: 0 } };
      }
    }
  })
);

function createMockElement(tag = 'div') {
  const listeners = {};
  const attrs = {};
  const classes = new Set();
  const el = {
    tagName: tag.toUpperCase(),
    style: {},
    dataset: {},
    children: [],
    parentElement: null,
    textContent: '',
    value: '',
    type: tag === 'input' ? 'text' : '',
    checked: false,
    disabled: false,
    hidden: false,
    inert: false,
    _innerHTML: '',
    get innerHTML() {
      return el._innerHTML;
    },
    set innerHTML(val) {
      el._innerHTML = val;
    },
    get className() {
      return Array.from(classes).join(' ');
    },
    set className(val) {
      classes.clear();
      String(val)
        .split(/\s+/)
        .filter(Boolean)
        .forEach((cls) => classes.add(cls));
    },
    classList: {
      add: (...cls) => cls.forEach((c) => classes.add(c)),
      remove: (...cls) => cls.forEach((c) => classes.delete(c)),
      toggle: (cls, force) => {
        if (force === undefined) {
          if (classes.has(cls)) {
            classes.delete(cls);
            return false;
          }
          classes.add(cls);
          return true;
        }
        if (force) {
          classes.add(cls);
          return true;
        }
        classes.delete(cls);
        return false;
      },
      contains: (cls) => classes.has(cls)
    },
    setAttribute: (k, v) => {
      attrs[k] = String(v);
    },
    getAttribute: (k) => (k in attrs ? attrs[k] : null),
    appendChild: (child) => {
      el.children.push(child);
      child.parentElement = el;
      return child;
    },
    addEventListener: (type, fn) => {
      if (!listeners[type]) {
        listeners[type] = [];
      }
      listeners[type].push(fn);
    },
    dispatchEvent: (event) => {
      const evt = event || {};
      if (!evt.target) {
        evt.target = el;
      }
      if (!evt.stopPropagation) {
        evt.stopPropagation = () => {};
      }
      if (!evt.preventDefault) {
        evt.preventDefault = () => {};
      }
      for (const fn of (listeners[evt.type] || [])) {
        fn(evt);
      }
    },
    matches: (selector) => {
      if (selector === 'input[type="range"]') {
        return el.tagName === 'INPUT' && el.type === 'range';
      }
      return false;
    }
  };
  return el;
}

describe('InputSystem Live Settings Side Drawer', () => {
  let InputSystem;
  let inputSystem;
  let domElement;
  let docListeners;
  let winListeners;
  let storage;

  beforeEach(async () => {
    storage = new Map();
    docListeners = {};
    winListeners = {};

    globalThis.localStorage = {
      getItem: (key) => (storage.has(key) ? storage.get(key) : null),
      setItem: (key, val) => storage.set(key, String(val)),
      removeItem: (key) => storage.delete(key)
    };

    const body = createMockElement('body');
    globalThis.document = {
      body,
      documentElement: createMockElement('html'),
      pointerLockElement: null,
      createElement: (tag) => createMockElement(tag),
      createTextNode: (text) => ({
        tagName: '#text',
        textContent: String(text)
      }),
      addEventListener: (type, fn) => {
        if (!docListeners[type]) {
          docListeners[type] = [];
        }
        docListeners[type].push(fn);
      }
    };

    globalThis.window = {
      addEventListener: (type, fn) => {
        if (!winListeners[type]) {
          winListeners[type] = [];
        }
        winListeners[type].push(fn);
      },
      removeEventListener: (type, fn) => {
        if (!winListeners[type]) {
          return;
        }
        winListeners[type] = winListeners[type].filter((item) => item !== fn);
      }
    };

    domElement = createMockElement('canvas');
    const module = await import('../../src/systems/InputSystem.js');
    InputSystem = module.InputSystem;
    inputSystem = new InputSystem(
      { position: { x: 0, y: 0, z: 0 } },
      domElement
    );
  });

  afterEach(() => {
    if (inputSystem) {
      inputSystem.destroy();
    }
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.localStorage;
  });

  it('opens settings as a live drawer without pausing the simulation', () => {
    inputSystem.controls.isLocked = true;

    globalEventBus.emit('settings:open');

    expect(inputSystem.isSettingsOpen()).toBe(true);
    expect(inputSystem.isPaused()).toBe(false);
    expect(inputSystem.controls.unlock).toHaveBeenCalledTimes(1);
    expect(inputSystem.pauseOverlay.classList.contains('is-open')).toBe(true);
    expect(inputSystem.pauseOverlay.getAttribute('aria-hidden')).toBe('false');
    expect(inputSystem.settingsPanel.inert).toBe(false);

    domElement.dispatchEvent({ type: 'click' });
    expect(inputSystem.controls.lock).not.toHaveBeenCalled();

    globalEventBus.emit('settings:open');
    expect(inputSystem.isSettingsOpen()).toBe(false);
    expect(inputSystem.pauseOverlay.classList.contains('is-open')).toBe(false);
    expect(inputSystem.pauseOverlay.getAttribute('aria-hidden')).toBe('true');
  });

  it('toggles simulation pause inside settings without closing the drawer', () => {
    inputSystem.openSettings();
    expect(inputSystem.isSettingsOpen()).toBe(true);
    expect(inputSystem.isPaused()).toBe(false);

    inputSystem.pauseToggleBtn.dispatchEvent({ type: 'click' });

    expect(inputSystem.isPaused()).toBe(true);
    expect(inputSystem.isSettingsOpen()).toBe(true);
    expect(inputSystem.pauseToggleBtn.getAttribute('aria-pressed')).toBe('true');
    expect(inputSystem.simStatusBadge.classList.contains('is-paused')).toBe(true);

    inputSystem.pauseToggleBtn.dispatchEvent({ type: 'click' });

    expect(inputSystem.isPaused()).toBe(false);
    expect(inputSystem.isSettingsOpen()).toBe(true);
    expect(inputSystem.pauseToggleBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('closes settings on Escape before collapsing timeline and even from a focused range slider', () => {
    const timelineToggle = vi.fn();
    inputSystem.timelineEditor = {
      visible: true,
      toggle: timelineToggle,
      updateInspectorPosition: vi.fn()
    };

    inputSystem.openSettings();
    inputSystem.setSimulationPaused(true);

    const slider = createMockElement('input');
    slider.type = 'range';

    for (const fn of (docListeners.keydown || [])) {
      fn({
        code: 'Escape',
        target: slider,
        preventDefault: () => {}
      });
    }

    expect(inputSystem.isSettingsOpen()).toBe(false);
    expect(inputSystem.isPaused()).toBe(false);
    expect(timelineToggle).not.toHaveBeenCalled();
  });

  it('preserves Escape pause and resume when timeline and settings are closed', () => {
    for (const fn of (docListeners.keydown || [])) {
      fn({
        code: 'Escape',
        target: document.body,
        preventDefault: () => {}
      });
    }

    expect(inputSystem.isPaused()).toBe(true);
    expect(inputSystem.isSettingsOpen()).toBe(true);

    for (const fn of (docListeners.keydown || [])) {
      fn({
        code: 'Escape',
        target: document.body,
        preventDefault: () => {}
      });
    }

    expect(inputSystem.isPaused()).toBe(false);
    expect(inputSystem.isSettingsOpen()).toBe(false);
  });

  it('switches dock side and persists active tab and dock side', () => {
    expect(inputSystem.settingsDockSide).toBe('left');
    expect(inputSystem.settingsPanel.classList.contains('dock-right')).toBe(false);

    inputSystem.dockSideBtn.dispatchEvent({ type: 'click' });

    expect(inputSystem.settingsDockSide).toBe('right');
    expect(inputSystem.settingsPanel.classList.contains('dock-right')).toBe(true);
    expect(storage.get('settings_dock_side')).toBe('right');

    inputSystem.switchSettingsTab('fireworks');
    expect(inputSystem.activeSettingsTab).toBe('fireworks');
    expect(storage.get('settings_active_tab')).toBe('fireworks');
  });

  it('dims panel into peek mode while dragging a range slider and restores on pointerup', () => {
    inputSystem.openSettings();
    const slider = createMockElement('input');
    slider.type = 'range';

    inputSystem.settingsPanel.dispatchEvent({
      type: 'pointerdown',
      target: slider
    });
    expect(inputSystem.settingsPanel.classList.contains('is-peeking')).toBe(true);

    for (const fn of (winListeners.pointerup || [])) {
      fn({});
    }
    expect(inputSystem.settingsPanel.classList.contains('is-peeking')).toBe(false);
  });

  it('renders a section jump-bar in multi-section tabs and scrolls smoothly on click', () => {
    const contentArea = inputSystem.settingsPanel.children.find(
      (c) => c.classList.contains('settings-tabs-content')
    );
    expect(contentArea).toBeDefined();

    const envPane = contentArea.children.find((p) => p.dataset.tab === 'environment');
    expect(envPane).toBeDefined();

    const jumpBar = envPane.children.find(
      (c) => c.classList.contains('settings-section-jumpbar')
    );
    expect(jumpBar).toBeDefined();

    const sectionKeys = jumpBar.children.map((btn) => btn.dataset.sectionKey);
    expect(sectionKeys).toEqual(['water', 'river_props', 'moon', 'cloud', 'wind']);
    expect(jumpBar.children[0].classList.contains('active')).toBe(true);
    expect(jumpBar.children[0].getAttribute('aria-current')).toBe('location');

    const windCard = envPane.children.find((c) => c.dataset.sectionKey === 'wind');
    expect(windCard).toBeDefined();
    windCard.scrollIntoView = vi.fn();

    jumpBar.children[4].dispatchEvent({ type: 'click' });
    expect(windCard.scrollIntoView).toHaveBeenCalledWith({
      behavior: 'smooth',
      block: 'start'
    });
    expect(jumpBar.children[4].classList.contains('active')).toBe(true);
    expect(jumpBar.children[0].classList.contains('active')).toBe(false);

    inputSystem.switchSettingsTab('environment');
    expect(jumpBar.children[0].classList.contains('active')).toBe(true);
    expect(contentArea.scrollTop).toBe(0);
  });
});
