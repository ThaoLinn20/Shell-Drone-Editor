import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach
} from 'vitest';
import en from '../../../src/config/lang/en.js';
import viDict from '../../../src/config/lang/vi.js';
import zh from '../../../src/config/lang/zh.js';
import ja from '../../../src/config/lang/ja.js';
import {
  INSPECTOR_TABS,
  getTabForGroupKey,
  isGroupVisibleInTab,
  hasGroupActiveConfig,
  hasTabActiveConfig
} from '../../../src/ui/inspector/InspectorGroupMeta.js';
import { applyAccordionCollapsedState } from '../../../src/ui/inspector/InspectorAccordionHelper.js';
import { buildInspectorTabsBar } from '../../../src/ui/inspector/InspectorHeaderBuilder.js';

describe('PropertyInspector Modular Helpers (src/ui/inspector)', () => {
  beforeEach(() => {
    const createMockEl = (tag = 'div') => {
      const classes = new Set();
      const attrs = {};
      const listeners = {};
      const el = {
        tagName: tag.toUpperCase(),
        style: {},
        dataset: {},
        children: [],
        appendChild: vi.fn((c) => {
          el.children.push(c);
          return c;
        }),
        addEventListener: vi.fn((ev, cb) => {
          if (!listeners[ev]) {
            listeners[ev] = [];
          }
          listeners[ev].push(cb);
        }),
        dispatchClick() {
          for (const cb of (listeners.click || [])) {
            cb({ stopPropagation: vi.fn() });
          }
        },
        setAttribute: vi.fn((k, v) => {
          attrs[k] = String(v);
        }),
        getAttribute: vi.fn((k) => attrs[k] ?? null),
        classList: {
          add: vi.fn((c) => classes.add(c)),
          remove: vi.fn((c) => classes.delete(c)),
          toggle: vi.fn((c, force) => {
            if (force) {
              classes.add(c);
              return true;
            }
            classes.delete(c);
            return false;
          }),
          contains: vi.fn((c) => classes.has(c))
        },
        innerHTML: '',
        textContent: ''
      };
      return el;
    };

    vi.stubGlobal(
      'document',
      {
        createElement: vi.fn((tag) => createMockEl(tag))
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps group keys to tabs and evaluates visibility accurately', () => {
    expect(INSPECTOR_TABS.map((tab) => tab.id)).toEqual([
      'all',
      'core',
      'look',
      'motion'
    ]);
    expect(getTabForGroupKey('coreSettings')).toBe('core');
    expect(getTabForGroupKey('visualEffects')).toBe('look');
    expect(getTabForGroupKey('secondBurst')).toBe('motion');

    expect(isGroupVisibleInTab('visualEffects', 'all')).toBe(true);
    expect(isGroupVisibleInTab('visualEffects', 'look')).toBe(true);
    expect(isGroupVisibleInTab('visualEffects', 'core')).toBe(false);
    expect(isGroupVisibleInTab('secondBurst', 'motion')).toBe(true);
  });

  it('detects active configuration per group and per tab', () => {
    const defaultEvent = {
      cometTrail: 'normal',
      effects: [],
      offsetX: 0,
      soundVolume: 1
    };
    expect(hasGroupActiveConfig('secondBurst', defaultEvent)).toBe(false);
    expect(hasTabActiveConfig('motion', defaultEvent)).toBe(false);

    const activeEvent = {
      secondBurst: { enabled: true },
      effects: ['strobe']
    };
    expect(hasGroupActiveConfig('secondBurst', activeEvent)).toBe(true);
    expect(hasGroupActiveConfig('visualEffects', activeEvent)).toBe(true);
    expect(hasTabActiveConfig('motion', activeEvent)).toBe(true);
    expect(hasTabActiveConfig('look', activeEvent)).toBe(true);
    expect(hasTabActiveConfig('core', activeEvent)).toBe(false);
  });

  it('toggles smooth accordion classes and aria attributes via applyAccordionCollapsedState', () => {
    const accordion = document.createElement('div');
    const header = document.createElement('div');
    const collapseWrapper = document.createElement('div');
    const arrowSpan = document.createElement('span');

    applyAccordionCollapsedState({
      accordion,
      header,
      collapseWrapper,
      arrowSpan,
      isCollapsed: true
    });

    expect(accordion.classList.contains('is-collapsed')).toBe(true);
    expect(header.classList.contains('active')).toBe(false);
    expect(header.getAttribute('aria-expanded')).toBe('false');
    expect(collapseWrapper.getAttribute('aria-hidden')).toBe('true');
    expect(arrowSpan.classList.contains('is-collapsed')).toBe(true);

    applyAccordionCollapsedState({
      accordion,
      header,
      collapseWrapper,
      arrowSpan,
      isCollapsed: false
    });

    expect(accordion.classList.contains('is-collapsed')).toBe(false);
    expect(header.classList.contains('active')).toBe(true);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(collapseWrapper.getAttribute('aria-hidden')).toBe('false');
    expect(arrowSpan.classList.contains('is-collapsed')).toBe(false);
  });

  it('builds inspector tabs bar with active indicator dots and fires onSelectTab', () => {
    const onSelectTab = vi.fn();
    const {
      tabsBar,
      tabButtons
    } = buildInspectorTabsBar({
      activeTab: 'core',
      selectedEvent: { secondBurst: true },
      onSelectTab
    });

    expect(tabsBar.getAttribute('role')).toBe('tablist');
    expect(tabButtons.length).toBe(4);
    expect(tabButtons[1].classList.contains('is-active')).toBe(true);
    expect(tabButtons[3].children.some((c) => c.className === 'inspector-tab-active-dot')).toBe(true);

    tabButtons[2].dispatchClick();
    expect(onSelectTab).toHaveBeenCalledWith('look');
  });

  it('provides tabAll, tabCore, tabLook, tabMotion translations in all 4 languages without parentheses', () => {
    const dicts = [
      { name: 'en', dict: en },
      { name: 'vi', dict: viDict },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of dicts) {
      for (const key of ['tabAll', 'tabCore', 'tabLook', 'tabMotion']) {
        const val = dict.editor.inspector[key];
        expect(val, `Missing ${key} in ${name}`).toBeDefined();
        expect(val).not.toContain('(');
        expect(val).not.toContain(')');
      }
    }
  });
});
