import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  InteractiveSpotlight,
  computeBestTooltipPosition
} from '../../../src/ui/guides/InteractiveSpotlight.js';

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

  it('should place tooltip in empty side space beside a tall centered modal instead of covering it', () => {
    // 1440x900 viewport with 640px centered GuideHubModal (left=400, right=1040)
    const modalRect = {
      top: 40,
      left: 400,
      bottom: 840,
      right: 1040,
      width: 640,
      height: 800
    };
    const listRect = {
      top: 210,
      left: 420,
      bottom: 810,
      right: 1020,
      width: 600,
      height: 600
    };

    const pos = computeBestTooltipPosition({
      targetRect: listRect,
      anchorRect: modalRect,
      cardWidth: 360,
      cardHeight: 190,
      viewportW: 1440,
      viewportH: 900,
      preferredPlacement: 'auto',
      obstacleRects: [modalRect]
    });

    // Must sit completely outside the modal (either left <= 400 - 360 or right >= 1040)
    const outsideLeft = pos.left + 360 <= modalRect.left;
    const outsideRight = pos.left >= modalRect.right;
    expect(outsideLeft || outsideRight).toBe(true);
  });

  it('should prefer clear open space above target when side margins are too narrow for tooltip', () => {
    // 1024x768 viewport with wide 760px modal leaving only 132px side margins, but 210px clear above list
    const listRect = {
      top: 220,
      left: 132,
      bottom: 720,
      right: 892,
      width: 760,
      height: 500
    };

    const pos = computeBestTooltipPosition({
      targetRect: listRect,
      anchorRect: listRect,
      cardWidth: 360,
      cardHeight: 180,
      viewportW: 1024,
      viewportH: 768,
      preferredPlacement: 'auto',
      obstacleRects: []
    });

    // Should sit cleanly above the list (bottom <= listRect.top) instead of covering the bottom of the list
    expect(pos.top + 180).toBeLessThanOrEqual(listRect.top);
  });

  it('should place tooltip in open 3D sky above bottom timeline rather than overlapping timeline controls', () => {
    const timelineRect = {
      top: 520,
      left: 0,
      bottom: 800,
      right: 1280,
      width: 1280,
      height: 280
    };
    const audioBlockRect = {
      top: 580,
      left: 120,
      bottom: 620,
      right: 520,
      width: 400,
      height: 40
    };

    const pos = computeBestTooltipPosition({
      targetRect: audioBlockRect,
      anchorRect: timelineRect,
      cardWidth: 360,
      cardHeight: 190,
      viewportW: 1280,
      viewportH: 800,
      preferredPlacement: 'auto',
      obstacleRects: [timelineRect]
    });

    // Tooltip bottom must stay directly above the timeline panel (not flown up to top corner)
    expect(pos.top + 190).toBeLessThanOrEqual(timelineRect.top);
    expect(pos.top).toBeGreaterThanOrEqual(timelineRect.top - 190 - 24);
  });

  it('should clip oversized scrolling child (tracksArea) to its visible trackContainer bounds and never float into the sky', () => {
    const trackContainer = createMockElement('div', 'timeline-track-container');
    trackContainer.style.overflow = 'auto';
    trackContainer.clientWidth = 1280;
    trackContainer.clientHeight = 240;
    trackContainer.scrollWidth = 10000;
    trackContainer.scrollHeight = 600;
    trackContainer.getBoundingClientRect = () => ({
      top: 560,
      left: 0,
      bottom: 800,
      right: 1280,
      width: 1280,
      height: 240
    });

    const tracksArea = createMockElement('div', 'timeline-tracks-area');
    tracksArea.scrollIntoView = vi.fn();
    // Simulate scrolled inner tracksArea whose raw rect extends up into the night sky (top: 320) and 10000px wide
    tracksArea.getBoundingClientRect = () => ({
      top: 320,
      left: 0,
      bottom: 920,
      right: 10000,
      width: 10000,
      height: 600
    });

    trackContainer.appendChild(tracksArea);
    document.body.appendChild(trackContainer);

    spotlight.render({
      badge: 'Practice 2 of 5',
      title: 'What Is a Sequence Block',
      desc: 'Review the Sequence blocks on the timeline.',
      getTarget: () => tracksArea,
      placement: 'auto'
    });

    // Must NOT call scrollIntoView on oversized inner canvas
    expect(tracksArea.scrollIntoView).not.toHaveBeenCalled();

    // Highlight box must be clipped to trackContainer (top >= 556, width <= 1280) instead of floating at top 320
    expect(parseFloat(spotlight.highlightBox.style.top)).toBeGreaterThanOrEqual(556);
    expect(parseFloat(spotlight.highlightBox.style.width)).toBeLessThanOrEqual(1280);
  });
});
