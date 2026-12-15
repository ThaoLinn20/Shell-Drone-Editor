import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { InteractiveSpotlight } from '../../../src/ui/guides/InteractiveSpotlight.js';

function createMockElement(tag = 'div', className = '') {
  const el = {
    tagName: tag.toUpperCase(),
    className,
    style: {},
    dataset: {},
    children: [],
    parentElement: null,
    offsetHeight: 180,
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
    appendChild(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    remove() {},
    addEventListener() {},
    removeEventListener() {},
    closest(selector) {
      let cur = this;
      const cls = selector.startsWith('.') ? selector.slice(1) : selector;
      while (cur) {
        if (typeof cur.className === 'string' && cur.className.split(/\s+/).includes(cls)) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    },
    querySelector(selector) {
      const cls = selector.startsWith('.') ? selector.slice(1) : selector;
      for (const child of this.children) {
        if (typeof child.className === 'string' && child.className.split(/\s+/).includes(cls)) {
          return child;
        }
        const nested = child.querySelector(selector);
        if (nested) return nested;
      }
      return null;
    }
  };
  return el;
}

describe('InteractiveSpotlight auto-scroll, sticky clearance, and panel-aware placement', () => {
  let spotlight;
  let origDocument;
  let origWindow;

  beforeEach(() => {
    origDocument = globalThis.document;
    origWindow = globalThis.window;

    const body = createMockElement('body');
    globalThis.document = {
      body,
      createElement: (tag) => createMockElement(tag),
      querySelector: () => null
    };
    globalThis.window = {
      innerWidth: 1280,
      innerHeight: 800,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    };

    spotlight = new InteractiveSpotlight();
  });

  afterEach(() => {
    spotlight.destroyDOM();
    globalThis.document = origDocument;
    globalThis.window = origWindow;
    vi.restoreAllMocks();
  });

  it('should scroll target into center, clear sticky inspector-preview-bar, and auto-dock tooltip left of inspector panel', () => {
    const panel = createMockElement('div', 'property-inspector-panel');
    panel.getBoundingClientRect = () => ({
      top: 40,
      left: 880,
      bottom: 760,
      right: 1260,
      width: 380,
      height: 720
    });

    const scrollBody = createMockElement('div');
    scrollBody.scrollHeight = 1200;
    scrollBody.clientHeight = 600;
    scrollBody.scrollTop = 100;

    const clearBtn = createMockElement('button');
    clearBtn.scrollIntoView = vi.fn();
    // Simulate button bottom overlapping sticky preview bar (top = 700)
    clearBtn.getBoundingClientRect = () => ({
      top: 685,
      left: 900,
      bottom: 725,
      right: 1240,
      width: 340,
      height: 40
    });

    const stickyBar = createMockElement('div', 'inspector-preview-bar');
    stickyBar.getBoundingClientRect = () => ({
      top: 700,
      left: 880,
      bottom: 760,
      right: 1260,
      width: 380,
      height: 60
    });

    scrollBody.appendChild(clearBtn);
    panel.appendChild(scrollBody);
    panel.appendChild(stickyBar);
    document.body.appendChild(panel);

    spotlight.render({
      badge: 'Practice 7 of 11',
      title: 'Clear All Beats',
      desc: 'Click Clear All Beats.',
      getTarget: () => clearBtn,
      placement: 'auto'
    });

    // Centered scrollIntoView was called
    expect(clearBtn.scrollIntoView).toHaveBeenCalledWith(
      expect.objectContaining({ block: 'center' })
    );

    // Scroll container was nudged down to clear sticky preview bar (725 - (700 - 16) = 41)
    expect(scrollBody.scrollTop).toBeGreaterThan(100);

    // Tooltip card auto-docked to the left of the Property Inspector panel (880 - 360 - 16 = 504)
    expect(parseFloat(spotlight.tooltipCard.style.left)).toBeLessThan(880 - 360);

    // Capture-phase scroll listener registered
    expect(window.addEventListener).toHaveBeenCalledWith(
      'scroll',
      expect.any(Function),
      expect.objectContaining({ capture: true, passive: true })
    );
  });
});
