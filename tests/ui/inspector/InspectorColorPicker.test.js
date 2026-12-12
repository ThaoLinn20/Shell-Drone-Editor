import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { CANONICAL_COLOR_PALETTE, editorConfig } from '../../../src/config/editor.js';
import { COMPOSITION_COLOR_PALETTE } from '../../../src/ui/inspector/InspectorCompositionEditor.js';
import {
  normalizeHex6,
  resolveCanonicalPaletteEntry,
  createInspectorColorPicker
} from '../../../src/ui/inspector/InspectorColorPicker.js';

function createMockElement(tagName) {
  const el = {
    tagName: String(tagName || 'div').toUpperCase(),
    className: '',
    dataset: {},
    style: {},
    children: [],
    listeners: {},
    attributes: {},
    value: '',
    title: '',
    innerHTML: '',
    textContent: '',
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    setAttribute(k, v) {
      this.attributes[k] = v;
    },
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    },
    dispatchEvent(evt) {
      const fns = this.listeners[evt.type] || [];
      fns.forEach((fn) => fn(evt));
    }
  };
  return el;
}

describe('InspectorColorPicker & Single Canonical Palette', () => {
  let origDocument;

  beforeEach(() => {
    origDocument = global.document;
    global.document = {
      createElement: (tag) => createMockElement(tag)
    };
  });

  afterEach(() => {
    global.document = origDocument;
  });

  it('shares one canonical color palette across editorConfig and COMPOSITION_COLOR_PALETTE', () => {
    expect(COMPOSITION_COLOR_PALETTE).toBe(CANONICAL_COLOR_PALETTE);
    expect(CANONICAL_COLOR_PALETTE.length).toBeGreaterThanOrEqual(7);
    for (const entry of CANONICAL_COLOR_PALETTE) {
      expect(entry.hex).toMatch(/^#[0-9a-f]{6}$/);
      expect(editorConfig.colorMap[entry.key]).toBe(entry.hex);
    }
  });

  it('normalizes 3-digit, 6-digit, and legacy 8-digit hex strings and matches palette entries', () => {
    expect(normalizeHex6('#F0A')).toBe('#ff00aa');
    expect(normalizeHex6('  #FFD700  ')).toBe('#ffd700');
    expect(normalizeHex6('#4dfb4dff')).toBe('#4dfb4d');

    expect(resolveCanonicalPaletteEntry('red')?.hex).toBe('#ff3333');
    expect(resolveCanonicalPaletteEntry('#FFD700')?.key).toBe('gold');
    expect(resolveCanonicalPaletteEntry('#4dfb4dff')?.key).toBe('green');
    expect(resolveCanonicalPaletteEntry('#123456')).toBeNull();
  });

  it('renders random badge, canonical presets, and custom swatch with proper active states', () => {
    const onChange = vi.fn();
    const onBeforeChange = vi.fn();
    const onCommit = vi.fn();

    const picker = createInspectorColorPicker({
      value: undefined,
      valueMode: 'keyOrHex',
      allowRandom: true,
      onBeforeChange,
      onChange,
      onCommit
    });

    expect(picker.randomBadge).toBeTruthy();
    expect(picker.randomBadge.className).toContain('active');
    expect(picker.container.children.length).toBe(CANONICAL_COLOR_PALETTE.length + 2);

    // Click first preset swatch (red)
    const redSwatch = picker.container.children[1];
    redSwatch.dispatchEvent({ type: 'click' });
    expect(onBeforeChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('red', { isLive: false });
    expect(onCommit).toHaveBeenCalledWith('red');
  });

  it('activates custom swatch for legacy non-palette hex and emits single beforeChange during live drag', () => {
    const onBeforeChange = vi.fn();
    const onChange = vi.fn();
    const onCommit = vi.fn();

    const picker = createInspectorColorPicker({
      value: '#12AB34',
      valueMode: 'hex',
      allowRandom: false,
      onBeforeChange,
      onChange,
      onCommit
    });

    expect(picker.randomBadge).toBeNull();
    expect(picker.customSwatch.className).toContain('active');
    expect(picker.customSwatch.style.backgroundColor).toBe('#12ab34');

    picker.customInput.dispatchEvent({ type: 'focus' });
    picker.customInput.dispatchEvent({ type: 'input', target: { value: '#112233' } });
    picker.customInput.dispatchEvent({ type: 'input', target: { value: '#445566' } });
    picker.customInput.dispatchEvent({ type: 'change', target: { value: '#445566' } });

    expect(onBeforeChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith('#112233', { isLive: true });
    expect(onChange).toHaveBeenCalledWith('#445566', { isLive: false });
    expect(onCommit).toHaveBeenCalledWith('#445566');
  });

  it('leaves all swatches inactive when isMixed is true in batch mode', () => {
    const picker = createInspectorColorPicker({
      value: '#ff3333',
      allowRandom: true,
      isMixed: true
    });

    const anyActive = picker.container.children.some((c) => c.className.includes('active'));
    expect(anyActive).toBe(false);
  });
});
