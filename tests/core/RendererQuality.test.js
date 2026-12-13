import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

const mockSetSize = vi.fn();
const mockSetPixelRatio = vi.fn();
let mockCurrentPixelRatio = 1;

vi.mock('three', async () => {
  const actual = await vi.importActual('three');
  return {
    ...actual,
    WebGLRenderer: class MockWebGLRenderer {
      constructor() {
        this.domElement = { tagName: 'CANVAS' };
      }
      setSize(w, h) {
        mockSetSize(w, h);
      }
      setPixelRatio(r) {
        mockCurrentPixelRatio = r;
        mockSetPixelRatio(r);
      }
      getPixelRatio() {
        return mockCurrentPixelRatio;
      }
      render() {}
    }
  };
});

import { Renderer } from '../../src/core/Renderer.js';
import { globalEventBus } from '../../src/core/EventBus.js';

describe('Renderer Quality PixelRatio Ownership', () => {
  let renderer;
  let origWindow;
  let origDocument;

  beforeEach(() => {
    mockSetSize.mockClear();
    mockSetPixelRatio.mockClear();
    mockCurrentPixelRatio = 1;

    origWindow = global.window;
    origDocument = global.document;

    global.window = {
      innerWidth: 1920,
      innerHeight: 1080,
      devicePixelRatio: 2.0,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    };
    global.document = {
      body: {
        appendChild: vi.fn()
      }
    };
    const store = { graphics_quality: 'medium' };
    global.localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => { store[k] = String(v); },
      removeItem: (k) => { delete store[k]; }
    };

    renderer = new Renderer();
  });

  afterEach(() => {
    renderer?.dispose();
    global.window = origWindow;
    global.document = origDocument;
  });

  it('should clamp pixelRatio per quality tier and preserve the cap across window resize', () => {
    // Initialized with medium (cap 1.5) on DPR 2.0
    expect(renderer.instance.getPixelRatio()).toBe(1.5);

    const resizeSpy = vi.fn();
    renderer.addResizeListener(resizeSpy);

    // Switch to low (cap 1.0)
    globalEventBus.emit('graphics:quality', 'low');
    expect(renderer.instance.getPixelRatio()).toBe(1.0);
    expect(resizeSpy).toHaveBeenLastCalledWith(1920, 1080, 1.0);

    // Trigger window resize: pixelRatio must remain clamped at 1.0 (NOT overwritten to 2.0)
    global.window.innerWidth = 1280;
    global.window.innerHeight = 720;
    renderer.onResize();
    expect(renderer.instance.getPixelRatio()).toBe(1.0);
    expect(resizeSpy).toHaveBeenLastCalledWith(1280, 720, 1.0);

    // Switch to high (cap 2.0)
    globalEventBus.emit('graphics:quality', 'high');
    expect(renderer.instance.getPixelRatio()).toBe(2.0);
  });

  it('should not mutate pixelRatio or canvas size while resizeLocked is active during recording', () => {
    renderer.instance.setPixelRatio(1.0);
    renderer.resizeLocked = true;
    mockSetSize.mockClear();
    mockSetPixelRatio.mockClear();

    globalEventBus.emit('graphics:quality', 'high');

    expect(mockSetPixelRatio).not.toHaveBeenCalled();
    expect(mockSetSize).not.toHaveBeenCalled();
    expect(renderer.maxPixelRatio).toBe(2.0);
  });
});
