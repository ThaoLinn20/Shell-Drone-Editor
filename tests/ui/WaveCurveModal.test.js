import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { WaveCurveModal } from '../../src/ui/WaveCurveModal.js';

describe('WaveCurveModal Component', () => {
  let listeners = {};

  beforeEach(() => {
    listeners = {};

    const createMockElement = (tag) => {
      let _innerHTML = '';
      const el = {
        tagName: tag.toUpperCase(),
        style: {},
        get innerHTML() { return _innerHTML; },
        set innerHTML(val) {
          _innerHTML = val;
          if (val === '') {
            el.children = [];
          }
        },
        textContent: '',
        children: [],
        parentElement: null,
        dataset: {},
        classList: {
          add: vi.fn(),
          remove: vi.fn(),
          contains: vi.fn(() => false)
        },
        appendChild: (child) => {
          el.children.push(child);
          child.parentElement = el;
          return child;
        },
        removeChild: (child) => {
          el.children = el.children.filter((c) => c !== child);
          child.parentElement = null;
          return child;
        },
        remove: () => {
          if (el.parentElement) {
            el.parentElement.removeChild(el);
          }
        },
        setAttribute: vi.fn((attr, val) => {
          el[attr] = val;
        }),
        getAttribute: vi.fn((attr) => el[attr] || null),
        addEventListener: (event, cb) => {
          if (!listeners[event]) listeners[event] = [];
          listeners[event].push(cb);
        },
        removeEventListener: (event, cb) => {
          if (listeners[event]) {
            listeners[event] = listeners[event].filter((fn) => fn !== cb);
          }
        },
        getBoundingClientRect: () => ({
          left: 0,
          top: 0,
          width: 720,
          height: 440,
          right: 720,
          bottom: 440
        }),
        getContext: () => ({
          save: vi.fn(),
          restore: vi.fn(),
          scale: vi.fn(),
          fillRect: vi.fn(),
          strokeRect: vi.fn(),
          fillText: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          stroke: vi.fn(),
          fill: vi.fn(),
          arc: vi.fn(),
          quadraticCurveTo: vi.fn(),
          setLineDash: vi.fn(),
          createLinearGradient: () => ({
            addColorStop: vi.fn()
          })
        })
      };
      return el;
    };

    global.document = {
      createElement: createMockElement,
      body: {
        children: [],
        appendChild: function (child) {
          this.children.push(child);
          child.parentElement = this;
          return child;
        },
        removeChild: function (child) {
          const idx = this.children.indexOf(child);
          if (idx !== -1) {
            this.children.splice(idx, 1);
          }
          child.parentElement = null;
          return child;
        }
      }
    };

    global.window = {
      devicePixelRatio: 1,
      addEventListener: (event, cb) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(cb);
      },
      removeEventListener: (event, cb) => {
        if (listeners[event]) {
          listeners[event] = listeners[event].filter((fn) => fn !== cb);
        }
      }
    };
  });

  afterEach(() => {
    delete global.document;
    delete global.window;
  });

  it('renders modal dialog with 1-to-1 shells and presets', () => {
    const modal = new WaveCurveModal({
      points: [
        { x: 0.0, y: 0.3, launchX: 0.1, angle: 0.2 },
        { x: 0.5, y: 0.8, launchX: 0.5, angle: 0.0 },
        { x: 1.0, y: 0.3, launchX: 0.9, angle: -0.2 }
      ],
      shellCount: 8
    });

    expect(modal.overlay).toBeDefined();
    // 1-to-1 mapping: 8 shells = 8 peaks
    expect(modal.points.length).toBe(8);

    // Apply V-Shape preset: generates exactly 8 shells
    modal.applyVShapePreset();
    expect(modal.points.length).toBe(8);

    // Apply Criss-Cross preset: generates exactly 8 shells
    modal.applyCrissCrossPreset();
    expect(modal.points.length).toBe(8);

    const clean = modal.getCleanPoints();
    expect(clean.length).toBe(8);
    expect(clean[0].x).toBe(0.0);
    expect(clean[7].x).toBe(1.0);
  });

  it('handles addPoint and removePoint with shell count update', () => {
    const modal = new WaveCurveModal({ shellCount: 6 });
    expect(modal.points.length).toBe(6);

    modal.addPoint();
    expect(modal.points.length).toBe(7);
    expect(modal.shellCount).toBe(7);

    modal.removePoint();
    expect(modal.points.length).toBe(6);
    expect(modal.shellCount).toBe(6);
  });

  it('resets mortars evenly across shell positions', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    modal.points[0].launchX = 0.9;
    modal.points[1].launchX = 0.9;
    modal.points[2].launchX = 0.9;
    modal.points[3].launchX = 0.9;
    modal.points[4].launchX = 0.9;

    modal.resetMortars();

    expect(modal.points[0].launchX).toBe(0.0);
    expect(modal.points[1].launchX).toBe(0.25);
    expect(modal.points[2].launchX).toBe(0.5);
    expect(modal.points[3].launchX).toBe(0.75);
    expect(modal.points[4].launchX).toBe(1.0);
  });

  it('triggers onApply callback and closes modal', () => {
    let applied = null;
    let appliedCount = null;
    const modal = new WaveCurveModal({
      shellCount: 6,
      onApply: (pts, count) => {
        applied = pts;
        appliedCount = count;
      }
    });

    expect(global.document.body.children.length).toBe(1);

    modal.onApply(modal.getCleanPoints(), modal.shellCount);
    expect(applied).toBeDefined();
    expect(applied.length).toBe(6);
    expect(appliedCount).toBe(6);

    modal.close();
    expect(global.document.body.children.length).toBe(0);
  });

  it('does not create an extra shell when adjusting first or last point and applying', () => {
    let appliedPoints = null;
    let appliedCount = null;
    const modal = new WaveCurveModal({
      shellCount: 7,
      onApply: (pts, count) => {
        appliedPoints = pts;
        appliedCount = count;
      }
    });

    // Simulate adjusting first point height and angle
    modal.points[0].y = 0.85;
    modal.points[0].launchX = 0.20;

    // Simulate adjusting last point height
    modal.points[6].y = 0.45;

    const clean = modal.getCleanPoints();
    expect(clean.length).toBe(7);

    modal.onApply(clean, modal.shellCount);
    expect(appliedPoints.length).toBe(7);
    expect(appliedCount).toBe(7);
    modal.close();
  });

  it('renders curve library panel and action buttons in right sidebar', () => {
    const modal = new WaveCurveModal({ shellCount: 8 });
    expect(modal.libraryPanel).toBeDefined();
    expect(modal.sidebarContent).toBeDefined();
    // Header row, save popover, and embedded library panel
    expect(modal.sidebarContent.children.length).toBe(3);
    const header = modal.sidebarContent.children[0];
    expect(header.className).toBe('wave-curve-sidebar-header');
    expect(header.children[0].className).toBe('wave-curve-modal-save-btn');
    expect(header.children[1].className).toBe('wave-curve-modal-library-btn');
    expect(modal.sidebarContent.children[2]).toBe(modal.libraryPanel.element);
    modal.close();
  });

  it('removes all selected apexes when batch delete is executed', () => {
    const modal = new WaveCurveModal({ shellCount: 8 });
    modal.selectedApexIndices = new Set([1, 2]);

    modal.removePoint();
    // 8 - 2 = 6 shells
    expect(modal.points.length).toBe(6);
    expect(modal.shellCount).toBe(6);
    modal.close();
  });

  it('renders preset select dropdown and applies preset', () => {
    let appliedPreset = null;
    const modal = new WaveCurveModal({
      shellCount: 6,
      wavePreset: 'custom',
      onApply: (pts, count, preset) => {
        appliedPreset = preset;
      }
    });

    expect(modal.presetSelect).toBeDefined();
    expect(modal.presetSelect.value).toBe('custom');

    modal.applyPreset('wave');
    expect(modal.wavePreset).toBe('wave');
    expect(modal.presetSelect.value).toBe('wave');

    modal.onApply(modal.getCleanPoints(), modal.shellCount, modal.wavePreset);
    expect(appliedPreset).toBe('wave');
    modal.close();
  });

  it('supports adjusting burst apex X and Y of first and last shells', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    // First shell
    modal.selectedIndex = 0;
    modal.updateSidebar();

    // Adjust first shell X to 0.12
    modal.points[0].x = 0.12;
    modal.points[0].y = 0.80;

    // Last shell
    modal.selectedIndex = 4;
    modal.points[4].x = 0.88;
    modal.points[4].y = 0.65;

    const clean = modal.getCleanPoints();
    expect(clean.length).toBe(5);
    expect(clean[0].x).toBe(0.12);
    expect(clean[0].y).toBe(0.80);
    expect(clean[4].x).toBe(0.88);
    expect(clean[4].y).toBe(0.65);
    modal.close();
  });

  it('mirrors full curve horizontally and reverses firing order in modal', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    modal.applySlopePreset();
    const x0 = modal.points[0].x;
    const x4 = modal.points[4].x;
    const y0 = modal.points[0].y;
    const y4 = modal.points[4].y;
    expect(x0).toBeLessThan(x4);

    modal.mirrorCurve();

    expect(modal.wavePreset).toBe('custom');
    expect(modal.points[0].x).toBeCloseTo(1 - x0, 2);
    expect(modal.points[4].x).toBeCloseTo(1 - x4, 2);
    expect(modal.points[0].x).toBeGreaterThan(modal.points[4].x);
    expect(modal.points[0].y).toBeCloseTo(y0, 2);
    expect(modal.points[4].y).toBeCloseTo(y4, 2);
    modal.close();
  });

  it('mirrors selected subset of shells and reverses their order in modal', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    modal.points[1].x = 0.25;
    modal.points[2].x = 0.50;
    modal.points[3].x = 0.75;
    modal.points[1].y = 0.25;
    modal.points[2].y = 0.50;
    modal.points[3].y = 0.75;
    modal.selectedApexIndices = new Set([1, 2, 3]);

    modal.mirrorCurve();

    expect(modal.points[1].x).toBeCloseTo(0.75, 2);
    expect(modal.points[2].x).toBeCloseTo(0.50, 2);
    expect(modal.points[3].x).toBeCloseTo(0.25, 2);
    expect(modal.points[1].y).toBeCloseTo(0.25, 2);
    expect(modal.points[3].y).toBeCloseTo(0.75, 2);
    modal.close();
  });

  it('supports Ctrl+Z undo and Ctrl+Y redo across curve and launch mutations', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    modal.applyPreset('arch');
    const beforeSingleFan = modal.points.map((p) => p.launchX);

    modal.applyLaunchFormationMode('single_point');
    expect(modal.points.every((p) => p.launchX === 0.5)).toBe(true);

    // Ctrl+Z restores previous launch positions
    modal.onKeyDown({
      key: 'z',
      ctrlKey: true,
      shiftKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    expect(modal.points.map((p) => p.launchX)).toEqual(beforeSingleFan);

    // Ctrl+Y reapplies single_point
    modal.onKeyDown({
      key: 'y',
      ctrlKey: true,
      shiftKey: false,
      preventDefault: () => {},
      stopPropagation: () => {}
    });
    expect(modal.points.every((p) => p.launchX === 0.5)).toBe(true);

    modal.close();
  });

  it('activates Sculpt Brush mode via S shortcut, resizes brush, and groups one stroke into one Undo entry', () => {
    const modal = new WaveCurveModal({ shellCount: 5 });
    modal.points = [
      { x: 0.1, y: 0.4, launchX: 0.1, angle: 0 },
      { x: 0.3, y: 0.4, launchX: 0.3, angle: 0 },
      { x: 0.5, y: 0.4, launchX: 0.5, angle: 0 },
      { x: 0.7, y: 0.4, launchX: 0.7, angle: 0 },
      { x: 0.9, y: 0.4, launchX: 0.9, angle: 0 }
    ];
    modal.undoStack = [];

    // Switch to sculpt via shortcut 's'
    modal.onKeyDown({ key: 's', ctrlKey: false, shiftKey: false });
    expect(modal.toolMode).toBe('sculpt');
    expect(modal.sculptSubBar.style.display).toBe('inline-flex');

    // Increase radius via ']'
    const initialRadius = modal.sculptRadius;
    modal.onKeyDown({ key: ']', ctrlKey: false, shiftKey: false });
    expect(modal.sculptRadius).toBeGreaterThan(initialRadius);

    // Simulate a multi-move sculpt stroke across center peak (x=0.5, y=0.4 -> raised toward y=0.75)
    const pad = modal.padding;
    const bottomPad = modal.bottomPadding;
    const drawW = modal.width - pad * 2;
    const drawH = modal.height - pad - bottomPad;
    const groundY = modal.height - bottomPad;

    const toClient = (nx, ny) => ({
      clientX: pad + nx * drawW,
      clientY: groundY - ny * drawH,
      pointerId: 1,
      shiftKey: false
    });

    const fireCanvas = (type, evt) => {
      const fns = listeners[type] || [];
      fns.forEach((fn) => fn(evt));
    };

    // Empty-air stroke far from any apex should not push to undoStack
    modal.sculptRadius = 0.08;
    fireCanvas('pointerdown', toClient(0.5, 0.95));
    fireCanvas('pointermove', toClient(0.55, 0.95));
    fireCanvas('pointerup', toClient(0.55, 0.95));
    expect(modal.undoStack.length).toBe(0);

    // Active sculpt stroke raising center apexes
    modal.sculptRadius = 0.25;
    fireCanvas('pointerdown', toClient(0.3, 0.55));
    fireCanvas('pointermove', toClient(0.5, 0.58));
    fireCanvas('pointermove', toClient(0.7, 0.56));
    fireCanvas('pointerup', toClient(0.7, 0.56));

    expect(modal.undoStack.length).toBe(1);
    expect(modal.points[2].y).toBeGreaterThan(0.4);
    const sculptedY = modal.points[2].y;

    // One Ctrl+Z restores the entire stroke
    modal.undo();
    expect(modal.points[2].y).toBeCloseTo(0.4, 3);

    // One Ctrl+Y reapplies the sculpted stroke
    modal.redo();
    expect(modal.points[2].y).toBeCloseTo(sculptedY, 3);

    modal.close();
  });
});
