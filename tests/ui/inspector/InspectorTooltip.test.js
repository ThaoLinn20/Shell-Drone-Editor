import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  InspectorTooltip,
  resolveInspectorTooltip
} from '../../../src/ui/inspector/InspectorTooltip.js';
import en from '../../../src/config/lang/en.js';
import viLang from '../../../src/config/lang/vi.js';
import zh from '../../../src/config/lang/zh.js';
import ja from '../../../src/config/lang/ja.js';

function createMockElement(tagName = 'div') {
  const listeners = {};
  const classSet = new Set();
  const el = {
    tagName: tagName.toUpperCase(),
    children: [],
    style: {},
    dataset: {},
    attributes: {},
    parentNode: null,
    parentElement: null,
    textContent: '',
    classList: {
      add(cls) {
        classSet.add(cls);
      },
      remove(cls) {
        classSet.delete(cls);
      },
      contains(cls) {
        return classSet.has(cls);
      }
    },
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name === 'data-tooltip-key') {
        this.dataset.tooltipKey = String(value);
      }
    },
    appendChild(child) {
      child.parentNode = this;
      child.parentElement = this;
      this.children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
      }
      child.parentNode = null;
      child.parentElement = null;
    },
    addEventListener(type, fn) {
      if (!listeners[type]) {
        listeners[type] = [];
      }
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      if (!listeners[type]) {
        return;
      }
      listeners[type] = listeners[type].filter((cb) => cb !== fn);
    },
    dispatchEvent(evt) {
      (listeners[evt.type] || []).forEach((cb) => cb(evt));
    },
    getBoundingClientRect() {
      return {
        left: 900,
        top: 200,
        right: 1020,
        bottom: 220,
        width: 120,
        height: 20
      };
    }
  };
  return el;
}

describe('InspectorTooltip', () => {
  let mockBody;

  beforeEach(() => {
    vi.useFakeTimers();
    mockBody = createMockElement('body');
    vi.stubGlobal('document', {
      body: mockBody,
      createElement: (tag) => createMockElement(tag)
    });
    vi.stubGlobal('window', {
      innerWidth: 1280,
      innerHeight: 720
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('should resolve known tooltip keys and return null for unknown keys', () => {
    const colorTip = resolveInspectorTooltip('color');
    expect(typeof colorTip).toBe('string');
    expect(colorTip.length).toBeGreaterThan(5);
    expect(resolveInspectorTooltip('nonExistentTooltipKeyXYZ')).toBeNull();
    expect(resolveInspectorTooltip('')).toBeNull();
  });

  it('should keep tooltip keys synchronized across en, vi, zh, ja without parentheses', () => {
    const enKeys = Object.keys(en.editor.inspector.tooltips).sort();
    expect(enKeys.length).toBeGreaterThan(30);

    const locales = [
      ['en', en.editor.inspector.tooltips],
      ['vi', viLang.editor.inspector.tooltips],
      ['zh', zh.editor.inspector.tooltips],
      ['ja', ja.editor.inspector.tooltips]
    ];

    locales.forEach(([, dict]) => {
      expect(Object.keys(dict).sort()).toEqual(enKeys);
      Object.values(dict).forEach((text) => {
        expect(typeof text).toBe('string');
        expect(text.trim().length).toBeGreaterThan(0);
        expect(text).not.toMatch(/[()]/);
      });
    });
  });

  it('should show tooltip after hover delay and dismiss on mouseout or scroll', () => {
    const container = createMockElement('div');
    const label = createMockElement('label');
    label.setAttribute('data-tooltip-key', 'shellSize');
    container.appendChild(label);

    const tooltip = new InspectorTooltip();
    tooltip.attach(container);

    container.dispatchEvent({
      type: 'mouseover',
      target: label
    });

    // Not visible before hover delay
    expect(tooltip.isVisible).toBe(false);

    // Becomes visible after delay
    vi.advanceTimersByTime(300);
    expect(tooltip.isVisible).toBe(true);
    expect(tooltip.tooltipEl).not.toBeNull();
    expect(tooltip.tooltipEl.classList.contains('visible')).toBe(true);
    expect(tooltip.tooltipEl.textContent).toBe(resolveInspectorTooltip('shellSize'));

    // Dismisses on scroll
    container.dispatchEvent({ type: 'scroll' });
    expect(tooltip.isVisible).toBe(false);
    expect(tooltip.tooltipEl.classList.contains('visible')).toBe(false);

    // Cleans up DOM on destroy
    tooltip.destroy();
    expect(tooltip.tooltipEl).toBeNull();
    expect(mockBody.children.length).toBe(0);
  });
});
