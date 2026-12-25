import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CustomSelect } from '../../src/ui/CustomSelect.js';
import { PREVIEW_CATEGORIES } from '../../src/config/effectPreviews.js';
import { EffectPreviewTooltip } from '../../src/ui/EffectPreviewTooltip.js';

describe('CustomSelect Component', () => {
  let listeners = {};
  let showSpy;
  let hideSpy;

  beforeEach(() => {
    listeners = {};
    const createMockElement = (tag) => {
      const el = {
        tagName: tag.toUpperCase(),
        style: {},
        innerHTML: '',
        textContent: '',
        children: [],
        parentElement: null,
        dataset: {},
        appendChild: (child) => {
          el.children.push(child);
          child.parentElement = el;
          return child;
        },
        removeChild: (child) => {
          el.children = el.children.filter((c) => c !== child);
          child.parentElement = null;
        },
        setAttribute: vi.fn((attr, val) => {
          el[attr] = val;
        }),
        getAttribute: vi.fn((attr) => el[attr] || null),
        removeAttribute: vi.fn((attr) => {
          delete el[attr];
        }),
        addEventListener: (event, cb) => {
          if (!listeners[event]) listeners[event] = [];
          listeners[event].push(cb);
          if (!el._listeners) el._listeners = {};
          if (!el._listeners[event]) el._listeners[event] = [];
          el._listeners[event].push(cb);
        },
        contains: (target) => el === target || el.children.includes(target),
        querySelectorAll: (selector) => {
          return el.children.filter((c) => c.className && c.className.includes(selector.replace('.', '')));
        },
        querySelector: (selector) => {
          return el.children.find((c) => c.className && c.className.includes(selector.replace('.', ''))) || null;
        },
        getBoundingClientRect: () => ({
          top: 100,
          bottom: 130,
          left: 50,
          right: 250,
          width: 200,
          height: 30
        }),
        focus: vi.fn()
      };
      return el;
    };

    const mockBody = createMockElement('body');

    vi.stubGlobal('document', {
      createElement: (tag) => createMockElement(tag),
      body: mockBody,
      addEventListener: (event, cb) => {
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(cb);
      },
      removeEventListener: vi.fn(),
      querySelectorAll: () => []
    });

    vi.stubGlobal('window', {
      innerWidth: 1920,
      innerHeight: 1080,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    });

    showSpy = vi.spyOn(EffectPreviewTooltip.getInstance(), 'show').mockImplementation(() => {});
    hideSpy = vi.spyOn(EffectPreviewTooltip.getInstance(), 'hide').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should initialize trigger and render options list', () => {
    const options = [
      { value: 'sphere', label: 'Sphere' },
      { value: 'heart', label: 'Heart' },
      { value: 'ring', label: 'Ring' }
    ];

    const select = new CustomSelect({
      options,
      value: 'heart',
      category: PREVIEW_CATEGORIES.SHAPE
    });

    expect(select.element).toBeDefined();
    expect(select.value).toBe('heart');
    expect(select.triggerText.textContent).toBe('Heart');
  });

  it('should toggle open/close menu state', () => {
    const select = new CustomSelect({
      options: ['willow', 'crossette'],
      value: 'willow'
    });

    expect(select.isOpen).toBe(false);
    select.open();
    expect(select.isOpen).toBe(true);
    expect(select.menu.style.display).toBe('block');

    select.close();
    expect(select.isOpen).toBe(false);
    expect(select.menu.style.display).toBe('none');
  });

  it('should trigger onChange and update value when an option is selected', () => {
    const onChange = vi.fn();
    const select = new CustomSelect({
      options: [
        { value: 'flow', label: 'Flow' },
        { value: 'wave', label: 'Wave' }
      ],
      value: 'flow',
      onChange
    });

    select.setValue('wave', true);
    expect(select.value).toBe('wave');
    expect(onChange).toHaveBeenCalledWith('wave');
  });

  it('should cleanup event listeners on destroy()', () => {
    const select = new CustomSelect({
      options: ['a', 'b'],
      value: 'a'
    });

    expect(() => select.destroy()).not.toThrow();
  });

  it('should render group filter tabs and headers when options have groups', () => {
    const options = [
      { value: 'random', label: 'Random', group: 'all' },
      { value: 'crysanthemum', label: 'Chrysanthemum', group: 'shell' },
      { value: 'peony', label: 'Peony', group: 'shell' },
      { value: 'comet_cluster', label: 'Comet Cluster', group: 'comet' }
    ];

    const select = new CustomSelect({
      options,
      value: 'crysanthemum',
      groups: [
        { id: 'all', label: 'All' },
        { id: 'shell', label: 'Shell' },
        { id: 'comet', label: 'Comet' }
      ]
    });

    expect(select.hasGroups).toBe(true);
    expect(select.tabsContainer).toBeDefined();
    expect(select.tabButtons.length).toBe(3);

    // Initial render shows group headers
    const headers = select.optionsList.querySelectorAll('.custom-select-group-header');
    expect(headers.length).toBeGreaterThanOrEqual(2);

    // Filter by comet
    select.setActiveGroupTab('comet');
    expect(select.activeGroupTab).toBe('comet');
    const items = select.optionsList.querySelectorAll('.custom-select-item');
    expect(items.some((i) => i.dataset.value === 'comet_cluster')).toBe(true);
    expect(items.some((i) => i.dataset.value === 'crysanthemum')).toBe(false);
  });

  it('pins starred items on next menu open without jumping rows while open', () => {
    const store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    });

    const onChange = vi.fn();
    const select = new CustomSelect({
      options: [
        { value: 'random', label: 'Random', group: 'all' },
        { value: 'alpha', label: 'Alpha', group: 'shell' },
        { value: 'willow', label: 'Willow', group: 'shell' }
      ],
      value: 'alpha',
      favoriteNamespace: 'preset',
      pinnedFirstKeys: ['random'],
      groups: [
        { id: 'all', label: 'All' },
        { id: 'shell', label: 'Shell' }
      ],
      onChange
    });

    select.open();
    let renderedValues = select.optionsList
      .querySelectorAll('.custom-select-item')
      .map((i) => i.dataset.value);
    expect(renderedValues).toEqual(['random', 'alpha', 'willow']);

    // Find star button on 'willow' row and click it
    const willowRow = select.optionsList
      .querySelectorAll('.custom-select-item')
      .find((i) => i.dataset.value === 'willow');
    const rightControls = willowRow.children[willowRow.children.length - 1];
    const starBtn = rightControls.children.find(
      (btn) => btn.className === 'item-star-toggle-btn'
    );
    expect(starBtn).toBeDefined();
    expect(starBtn.dataset.starred).toBe('false');

    // Click star button while menu is open: updates star in-place, keeps row order stable, does NOT close or fire onChange
    starBtn._listeners.click.forEach((fn) => fn({
      preventDefault: vi.fn(),
      stopPropagation: vi.fn()
    }));
    expect(starBtn.dataset.starred).toBe('true');
    expect(onChange).not.toHaveBeenCalled();
    expect(select.isOpen).toBe(true);
    expect(
      select.optionsList.querySelectorAll('.custom-select-item').map((i) => i.dataset.value)
    ).toEqual(['random', 'alpha', 'willow']);

    // Reopening menu places 'willow' in Favorites right after pinned 'random'
    select.close();
    select.open();
    expect(
      select.optionsList.querySelectorAll('.custom-select-item').map((i) => i.dataset.value)
    ).toEqual(['random', 'willow', 'alpha']);
    const favHeader = select.optionsList.querySelector('.custom-select-favorites-header');
    expect(favHeader).toBeDefined();
    expect(favHeader.dataset.group).toBe('favorites');
    select.destroy();
  });

  it('shows video preview tooltip on hover for pattern category only', () => {
    const patternSelect = new CustomSelect({
      options: [
        { value: 'sweep', label: 'Sweep Left' },
        { value: 'fan', label: 'Fan' }
      ],
      value: 'sweep',
      category: PREVIEW_CATEGORIES.PATTERN
    });

    patternSelect.open();
    const fanRow = patternSelect.optionsList
      .querySelectorAll('.custom-select-item')
      .find((i) => i.dataset.value === 'fan');
    fanRow._listeners.mouseenter.forEach((fn) => fn({ clientX: 120, clientY: 200 }));
    expect(showSpy).toHaveBeenCalledWith('fan', PREVIEW_CATEGORIES.PATTERN, 120, 200, fanRow);

    fanRow._listeners.mouseleave.forEach((fn) => fn({}));
    expect(hideSpy).toHaveBeenCalled();

    showSpy.mockClear();
    const presetSelect = new CustomSelect({
      options: [{ value: 'strobe', label: 'Strobe' }],
      value: 'strobe',
      category: PREVIEW_CATEGORIES.PRESET
    });
    presetSelect.open();
    const strobeRow = presetSelect.optionsList
      .querySelectorAll('.custom-select-item')
      .find((i) => i.dataset.value === 'strobe');
    strobeRow._listeners.mouseenter.forEach((fn) => fn({ clientX: 120, clientY: 200 }));
    expect(showSpy).not.toHaveBeenCalled();

    patternSelect.destroy();
    presetSelect.destroy();
  });
});
