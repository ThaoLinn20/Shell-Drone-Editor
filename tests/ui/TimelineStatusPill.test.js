import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll
} from 'vitest';
import en from '../../src/config/lang/en.js';
import viDict from '../../src/config/lang/vi.js';
import zh from '../../src/config/lang/zh.js';
import ja from '../../src/config/lang/ja.js';

vi.mock(
  '../../src/ui/utils/Modal.js',
  () => ({
    customChoicePrompt: vi.fn(),
    customConfirm: vi.fn()
  })
);

describe('TimelineEditor Status Pill Collapse', () => {
  let TimelineEditor;
  let storage;
  let mockShowDirector;
  let mockHotkeyManager;

  beforeAll(async () => {
    storage = {
      app_lang: 'en'
    };
    vi.stubGlobal(
      'localStorage',
      {
        getItem: vi.fn((key) => storage[key] || null),
        setItem: vi.fn((key, val) => {
          storage[key] = val;
        })
      }
    );

    const i18nMod = await import('../../src/config/lang/i18n.js');
    i18nMod.setLanguage('en');

    const editorMod = await import('../../src/ui/TimelineEditor.js');
    TimelineEditor = editorMod.TimelineEditor;
  });

  beforeEach(() => {
    storage = {
      app_lang: 'en'
    };

    vi.stubGlobal(
      'localStorage',
      {
        getItem: vi.fn((key) => storage[key] || null),
        setItem: vi.fn((key, val) => {
          storage[key] = val;
        })
      }
    );

    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn()
    );

    const createMockElement = (tag = 'div') => {
      const classes = new Set();
      const attrs = {};
      const listeners = {};
      const el = {
        tagName: tag.toUpperCase(),
        style: {},
        dataset: {},
        children: [],
        parentElement: null,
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
        removeEventListener: vi.fn(),
        dispatchClick() {
          const cbs = listeners.click || [];
          const event = {
            stopPropagation: vi.fn(),
            preventDefault: vi.fn()
          };
          for (const cb of cbs) {
            cb(event);
          }
        },
        contains: vi.fn(
          (child) => el.children.includes(child) || child === el
        ),
        getBoundingClientRect: vi.fn().mockReturnValue({
          left: 0,
          top: 20,
          width: 1000,
          height: 500
        }),
        querySelector: vi.fn().mockReturnValue(null),
        querySelectorAll: vi.fn().mockReturnValue([]),
        setAttribute: vi.fn((k, v) => {
          attrs[k] = String(v);
        }),
        getAttribute: vi.fn((k) => attrs[k] ?? null),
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
        },
        click: vi.fn(),
        focus: vi.fn(),
        title: '',
        innerHTML: '',
        textContent: ''
      };
      return el;
    };

    const bodyEl = createMockElement('body');

    vi.stubGlobal(
      'document',
      {
        createElement: vi.fn((tag) => createMockElement(tag)),
        getElementById: vi.fn().mockReturnValue(null),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        body: bodyEl
      }
    );

    vi.stubGlobal(
      'window',
      {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        innerWidth: 1280,
        innerHeight: 720,
        location: {
          reload: vi.fn()
        }
      }
    );

    mockShowDirector = {
      isPlaying: false,
      elapsedTime: 0,
      sequences: [],
      audioSystem: null,
      loadScript: vi.fn(),
      seek: vi.fn(),
      pause: vi.fn()
    };

    mockHotkeyManager = {
      register: vi.fn(),
      unregister: vi.fn()
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('defaults to expanded state with collapsible wrapper, status badge, and collapse button', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    expect(editor.isStatusPillCollapsed).toBe(false);
    expect(editor.fileIndicatorContainer.classList.contains('is-collapsed')).toBe(false);
    expect(editor.statusCollapsible.getAttribute('aria-hidden')).toBe('false');
    expect(editor.autoSaveCheckbox.tabIndex).toBe(0);
    expect(editor.statusCollapseBtn.getAttribute('aria-expanded')).toBe('true');
    expect(editor.statusCollapseBtn.title).toBe('Collapse status bar');
    expect(editor.statusDotBtn.style.display).toBe('none');
    expect(editor.settingsBtn.parentElement.children).toContain(editor.statusDotBtn);
  });

  it('collapses to status dot next to settingsBtn and expands back when dot is clicked', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    editor.statusCollapseBtn.dispatchClick();

    expect(editor.isStatusPillCollapsed).toBe(true);
    expect(editor.fileIndicatorContainer.classList.contains('is-collapsed')).toBe(true);
    expect(editor.statusCollapsible.getAttribute('aria-hidden')).toBe('true');
    expect(editor.autoSaveCheckbox.tabIndex).toBe(-1);
    expect(editor.statusCollapseBtn.getAttribute('aria-expanded')).toBe('false');
    expect(editor.statusCollapseBtn.title).toBe('Expand status bar');
    expect(editor.statusDotBtn.style.display).toBe('inline-flex');
    expect(storage.fdshow_timeline_status_collapsed).toBe('true');

    editor.statusDotBtn.dispatchClick();

    expect(editor.isStatusPillCollapsed).toBe(false);
    expect(editor.fileIndicatorContainer.classList.contains('is-collapsed')).toBe(false);
    expect(editor.statusCollapsible.getAttribute('aria-hidden')).toBe('false');
    expect(editor.autoSaveCheckbox.tabIndex).toBe(0);
    expect(editor.statusCollapseBtn.getAttribute('aria-expanded')).toBe('true');
    expect(editor.statusDotBtn.style.display).toBe('none');
    expect(storage.fdshow_timeline_status_collapsed).toBe('false');
  });

  it('restores collapsed state from localStorage on init and handles storage errors gracefully', () => {
    storage.fdshow_timeline_status_collapsed = 'true';
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    expect(editor.isStatusPillCollapsed).toBe(true);
    expect(editor.fileIndicatorContainer.classList.contains('is-collapsed')).toBe(true);

    vi.stubGlobal(
      'localStorage',
      {
        getItem: vi.fn((key) => {
          if (key === 'fdshow_timeline_status_collapsed') {
            throw new Error('denied');
          }
          return null;
        }),
        setItem: vi.fn(() => {
          throw new Error('denied');
        })
      }
    );

    const safeEditor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );
    expect(safeEditor.isStatusPillCollapsed).toBe(false);
    expect(() => safeEditor.statusCollapseBtn.dispatchClick()).not.toThrow();
    expect(safeEditor.isStatusPillCollapsed).toBe(true);
  });

  it('sets saveStatusBadge title, aria-label, dot, and label class in setSaveStatus', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    editor.setSaveStatus('unsaved');
    expect(editor.saveStatusBadge.title).toBe('Unsaved');
    expect(editor.saveStatusBadge.getAttribute('aria-label')).toBe('Unsaved');
    expect(editor.saveStatusBadge.innerHTML).toContain('timeline-save-status-dot');
    expect(editor.saveStatusBadge.innerHTML).toContain('timeline-save-status-label');
  });

  it('provides collapseStatusBar, expandStatusBar, collapseProjectBar, and expandProjectBar translations in all 4 languages without parentheses', () => {
    const dicts = [
      { name: 'en', dict: en },
      { name: 'vi', dict: viDict },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of dicts) {
      for (const key of [
        'collapseStatusBar',
        'expandStatusBar',
        'collapseProjectBar',
        'expandProjectBar'
      ]) {
        const val = dict.editor[key];
        expect(val, `Missing ${key} in ${name}`).toBeDefined();
        expect(val).not.toContain('(');
        expect(val).not.toContain(')');
      }
    }
  });

  it('collapses topProjectBar into Project button in dataActionsGroup and expands back on click', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    expect(editor.isProjectBarCollapsed).toBe(false);
    expect(editor.topProjectBar.classList.contains('is-collapsed')).toBe(false);
    expect(editor.projectExpandBtn.classList.contains('is-visible')).toBe(false);
    expect(editor.projectExpandBtn.tabIndex).toBe(-1);
    expect(editor.dataActionsGroup.children[0]).toBe(editor.projectExpandBtn);

    editor.projectCollapseBtn.dispatchClick();

    expect(editor.isProjectBarCollapsed).toBe(true);
    expect(editor.topProjectBar.classList.contains('is-collapsed')).toBe(true);
    expect(editor.projectExpandBtn.classList.contains('is-visible')).toBe(true);
    expect(editor.projectExpandBtn.tabIndex).toBe(0);
    expect(editor.newBtn.tabIndex).toBe(-1);
    expect(storage.fdshow_timeline_project_collapsed).toBe('true');

    editor.projectExpandBtn.dispatchClick();

    expect(editor.isProjectBarCollapsed).toBe(false);
    expect(editor.topProjectBar.classList.contains('is-collapsed')).toBe(false);
    expect(editor.projectExpandBtn.classList.contains('is-visible')).toBe(false);
    expect(editor.projectExpandBtn.tabIndex).toBe(-1);
    expect(editor.newBtn.tabIndex).toBe(0);
    expect(storage.fdshow_timeline_project_collapsed).toBe('false');
  });
});
