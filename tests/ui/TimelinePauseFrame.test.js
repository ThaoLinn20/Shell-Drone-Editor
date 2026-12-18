import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  beforeAll
} from 'vitest';
import { globalEventBus } from '../../src/core/EventBus.js';

vi.mock(
  '../../src/ui/utils/Modal.js',
  () => ({
    customChoicePrompt: vi.fn(),
    customConfirm: vi.fn()
  })
);

describe('TimelineEditor Pause Frame & Live Replay', () => {
  let TimelineEditor;
  let storage;
  let mockShowDirector;
  let mockHotkeyManager;
  let unsubs;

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
    unsubs = [];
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
        title: '',
        innerHTML: '',
        textContent: '',
        focus: vi.fn(),
        select: vi.fn()
      };
      return el;
    };

    const body = createMockElement('body');
    const docEl = createMockElement('html');
    docEl.style.setProperty = vi.fn();

    vi.stubGlobal(
      'document',
      {
        createElement: vi.fn((tag) => createMockElement(tag)),
        createTextNode: vi.fn((text) => ({
          tagName: '#text',
          textContent: String(text)
        })),
        getElementById: vi.fn().mockReturnValue(null),
        body,
        documentElement: docEl,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      }
    );

    const winListeners = {};
    vi.stubGlobal(
      'window',
      {
        innerHeight: 900,
        addEventListener: vi.fn((ev, cb) => {
          if (!winListeners[ev]) {
            winListeners[ev] = [];
          }
          winListeners[ev].push(cb);
        }),
        removeEventListener: vi.fn((ev, cb) => {
          if (!winListeners[ev]) return;
          winListeners[ev] = winListeners[ev].filter((fn) => fn !== cb);
        }),
        __listeners: winListeners
      }
    );

    mockShowDirector = {
      isPlaying: false,
      elapsedTime: 0,
      loadScript: vi.fn(),
      seek: vi.fn((t) => {
        mockShowDirector.elapsedTime = t;
      }),
      play: vi.fn(() => {
        mockShowDirector.isPlaying = true;
      }),
      pause: vi.fn(() => {
        mockShowDirector.isPlaying = false;
      }),
      replayToTime: vi.fn((t) => {
        mockShowDirector.elapsedTime = t;
        return true;
      }),
      fireworkSystem: {
        burstAll: vi.fn(),
        shellPresetFactory: {
          getPresetMenuEntries: vi.fn(() => [{ key: 'crysanthemum', label: 'Chrysanthemum' }])
        }
      }
    };

    mockHotkeyManager = {
      register: vi.fn(),
      unregister: vi.fn(),
      setActiveContext: vi.fn()
    };
  });

  afterEach(() => {
    for (const unsub of unsubs) {
      unsub();
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('pauses on exact frame without calling burstAll and resumes from elapsedTime', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );
    const framePauseEvents = [];
    unsubs.push(
      globalEventBus.on('timeline:frame-pause-changed', (detail) => {
        framePauseEvents.push(detail);
      })
    );

    editor.setAnchorTime(1.0, false);
    editor.togglePlay();

    expect(mockShowDirector.seek).toHaveBeenCalledWith(1.0);
    expect(mockShowDirector.play).toHaveBeenCalledTimes(1);

    mockShowDirector.elapsedTime = 3.2;
    mockShowDirector.seek.mockClear();

    editor.togglePlay();

    expect(mockShowDirector.pause).toHaveBeenCalledTimes(1);
    expect(mockShowDirector.fireworkSystem.burstAll).not.toHaveBeenCalled();
    expect(editor.isFramePaused).toBe(true);
    expect(editor.playBtn.classList.contains('is-frame-paused')).toBe(true);
    expect(framePauseEvents).toContainEqual({
      paused: true,
      time: 3.2
    });

    editor.togglePlay();

    expect(editor.isFramePaused).toBe(false);
    expect(mockShowDirector.seek).not.toHaveBeenCalled();
    expect(mockShowDirector.elapsedTime).toBe(3.2);
    expect(mockShowDirector.play).toHaveBeenCalledTimes(2);
    expect(framePauseEvents).toContainEqual({
      paused: false,
      time: 3.2
    });
  });

  it('returns to anchorTime and clears frame pause when clicking Stop', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );

    editor.setAnchorTime(2.0, false);
    editor.togglePlay();
    mockShowDirector.elapsedTime = 5.4;
    editor.togglePlay();

    expect(editor.isFramePaused).toBe(true);
    mockShowDirector.seek.mockClear();

    editor.stopBtn.dispatchClick();

    expect(editor.isFramePaused).toBe(false);
    expect(mockShowDirector.pause).toHaveBeenCalled();
    expect(mockShowDirector.seek).toHaveBeenCalledWith(2.0);
    expect(mockShowDirector.elapsedTime).toBe(2.0);
  });

  it('replays frozen frame on Inspector edits when isFramePaused is active', () => {
    vi.useFakeTimers();
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );
    const fireworkEvent = {
      time: 1.5,
      type: 'single',
      preset: 'crysanthemum',
      color: '#ff0000'
    };
    const audioEvent = {
      time: 0.0,
      type: 'audio',
      url: 'song.mp3',
      duration: 10
    };
    editor.sequences = [audioEvent, fireworkEvent];
    editor.togglePlay();
    mockShowDirector.elapsedTime = 3.0;
    editor.togglePlay();

    editor.selectedEvents = [fireworkEvent];
    fireworkEvent.color = '#ffd700';
    fireworkEvent.strobe = true;
    editor.inspector.onUpdate('update');

    expect(mockShowDirector.replayToTime).not.toHaveBeenCalled();
    vi.advanceTimersByTime(70);

    expect(mockShowDirector.replayToTime).toHaveBeenCalledTimes(1);
    expect(mockShowDirector.replayToTime).toHaveBeenCalledWith(
      3.0,
      expect.objectContaining({
        scriptConfig: expect.arrayContaining([
          expect.objectContaining({
            color: '#ffd700',
            strobe: true
          })
        ])
      })
    );

    mockShowDirector.replayToTime.mockClear();
    editor.selectedEvents = [audioEvent];
    editor.inspector.onUpdate('update');
    vi.advanceTimersByTime(70);
    expect(mockShowDirector.replayToTime).not.toHaveBeenCalled();
  });

  it('previews firework frame and highlights active blocks when moving Anchor Head', () => {
    const editor = new TimelineEditor(
      mockShowDirector,
      mockHotkeyManager
    );
    const earlyBlock = {
      time: 1.0,
      type: 'single',
      preset: 'crysanthemum',
      color: '#ff0000'
    };
    const lateBlock = {
      time: 20.0,
      type: 'single',
      preset: 'ring',
      color: '#00ff00'
    };
    editor.sequences = [earlyBlock, lateBlock];
    editor.renderTracks();

    editor.setAnchorTime(
      2.5,
      true,
      'ruler'
    );

    expect(mockShowDirector.replayToTime).toHaveBeenCalledWith(
      2.5,
      expect.objectContaining({
        scriptConfig: expect.arrayContaining([
          expect.objectContaining({ time: 1.0 })
        ])
      })
    );
    expect(editor.isFramePaused).toBe(true);
    expect(mockShowDirector.elapsedTime).toBe(2.5);
    expect(editor.blockDomMap.get(earlyBlock).dataset.activeAtAnchor).toBe('true');
    expect(editor.blockDomMap.get(lateBlock).dataset.activeAtAnchor).toBe('false');

    editor.setAnchorTime(
      0,
      true,
      'rewind'
    );
    expect(editor.isFramePaused).toBe(false);
    expect(mockShowDirector.elapsedTime).toBe(0);
    expect(editor.blockDomMap.get(earlyBlock).dataset.activeAtAnchor).toBe('false');
  });
});
