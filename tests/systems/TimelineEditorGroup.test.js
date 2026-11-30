import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest';

// Stub localStorage globally before dynamic imports are resolved
global.localStorage = {
  getItem: () => null,
  setItem: () => {}
};

describe('TimelineEditor Grouping Logic', () => {
  let TimelineEditor;
  let mockShowDirector;
  let mockHotkeyManager;

  beforeAll(async () => {
    const mod = await import('../../src/ui/TimelineEditor.js');
    TimelineEditor = mod.TimelineEditor;
  });

  beforeEach(() => {
    // Stub requestAnimationFrame
    vi.stubGlobal('requestAnimationFrame', vi.fn());

    // Stub basic document methods to prevent DOM exceptions during initDOM
    const createMockElement = () => {
      const listeners = {};
      const classes = new Set();
      return {
        style: {
          setProperty: vi.fn()
        },
        dataset: {},
        appendChild: vi.fn(),
        addEventListener: vi.fn((ev, cb) => {
          if (!listeners[ev]) {
            listeners[ev] = [];
          }
          listeners[ev].push(cb);
        }),
        dispatchEvent(ev, eventObj = {}) {
          for (const cb of (listeners[ev] || [])) {
            cb({
              button: 0,
              clientX: 10,
              clientY: 10,
              ctrlKey: false,
              shiftKey: false,
              stopPropagation: vi.fn(),
              ...eventObj
            });
          }
        },
        getBoundingClientRect: vi.fn().mockReturnValue({ left: 0, top: 0, width: 800, height: 600 }),
        classList: {
          add: vi.fn((c) => classes.add(c)),
          remove: vi.fn((c) => classes.delete(c)),
          contains: vi.fn((c) => classes.has(c))
        },
        click: vi.fn(),
        title: ''
      };
    };

    vi.stubGlobal('document', {
      createElement: vi.fn(() => createMockElement()),
      body: {
        appendChild: vi.fn()
      },
      addEventListener: vi.fn()
    });

    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    mockShowDirector = {
      elapsedTime: 0,
      isPlaying: false,
      loadScript: vi.fn(),
      seek: vi.fn(),
    };

    mockHotkeyManager = {
      register: vi.fn(),
    };
  });

  it('should correctly calculate getFlattenedSequences', () => {
    const editor = new TimelineEditor(mockShowDirector, mockHotkeyManager);
    
    editor.sequences = [
      {
        time: 5.0,
        type: 'group',
        name: 'Group A',
        children: [
          { timeOffset: 0.0, type: 'sequence', preset: 'strobe' },
          { timeOffset: 2.5, type: 'audio', url: 'test.mp3' }
        ]
      },
      { time: 10.0, type: 'sequence', preset: 'crackle' }
    ];

    const flat = editor.getFlattenedSequences();
    expect(flat.length).toBe(3);
    
    expect(flat[0].time).toBe(5.0);
    expect(flat[0].preset).toBe('strobe');

    expect(flat[1].time).toBe(7.5);
    expect(flat[1].url).toBe('test.mp3');

    expect(flat[2].time).toBe(10.0);
  });

  it('should group selected items in-place with shared groupId and groupColor', () => {
    const editor = new TimelineEditor(mockShowDirector, mockHotkeyManager);

    const item1 = { time: 4.0, duration: 2.0, type: 'sequence', preset: 'strobe' };
    const item2 = { time: 5.0, duration: 3.0, type: 'sequence', preset: 'crackle' };

    editor.sequences = [item1, item2];
    editor.selectedEvents = [item1, item2];

    editor.groupSelected();

    expect(editor.sequences.length).toBe(2);
    expect(item1.time).toBe(4.0);
    expect(item2.time).toBe(5.0);
    expect(item1.groupId).toBeTruthy();
    expect(item1.groupId).toBe(item2.groupId);
    expect(item1.groupColor).toBeTruthy();
    expect(item1.groupColor).toBe(item2.groupColor);
  });

  it('should ungroup linked blocks and still support legacy collapsed group blocks', () => {
    const editor = new TimelineEditor(mockShowDirector, mockHotkeyManager);

    const item1 = { time: 4.0, type: 'sequence', preset: 'strobe', groupId: 'g1', groupColor: '#f59e0b' };
    const item2 = { time: 6.0, type: 'sequence', preset: 'crackle', groupId: 'g1', groupColor: '#f59e0b' };
    editor.sequences = [item1, item2];
    editor.selectedEvents = [item1, item2];

    editor.ungroupSelected();
    expect(editor.sequences.length).toBe(2);
    expect(item1.groupId).toBeUndefined();
    expect(item2.groupId).toBeUndefined();

    const legacyGroup = {
      time: 10.0,
      type: 'group',
      duration: 5.0,
      children: [
        { timeOffset: 0.0, type: 'sequence', preset: 'strobe' },
        { timeOffset: 2.0, type: 'sequence', preset: 'crackle' }
      ]
    };

    editor.sequences = [legacyGroup];
    editor.selectedEvents = [legacyGroup];

    editor.ungroupSelected();

    expect(editor.sequences.length).toBe(2);
    expect(editor.sequences[0].time).toBe(10.0);
    expect(editor.sequences[1].time).toBe(12.0);
    expect(editor.sequences[0].preset).toBe('strobe');
    expect(editor.sequences[1].preset).toBe('crackle');
  });

  it('should select whole group on single click and isolate 1 block on double click', () => {
    const editor = new TimelineEditor(mockShowDirector, mockHotkeyManager);

    const item1 = { time: 2.0, duration: 2.0, type: 'sequence', preset: 'strobe', groupId: 'grp-1', groupColor: '#f59e0b' };
    const item2 = { time: 5.0, duration: 2.0, type: 'sequence', preset: 'crackle', groupId: 'grp-1', groupColor: '#f59e0b' };
    const item3 = { time: 9.0, duration: 2.0, type: 'sequence', preset: 'peony' };

    editor.sequences = [item1, item2, item3];
    editor.selectedEvents = [];
    editor.renderTracks();

    const block1 = editor.blockDomMap.get(item1);
    expect(block1.classList.contains('timeline-block-grouped')).toBe(true);

    // Single click on item1 selects both item1 and item2
    block1.dispatchEvent('mousedown');
    expect(editor.selectedEvents).toEqual([item1, item2]);

    // Double click on item1 isolates only item1
    editor.blockDomMap.get(item1).dispatchEvent('dblclick');
    expect(editor.selectedEvents).toEqual([item1]);
    expect(editor.blockDomMap.get(item2).classList.contains('timeline-block-group-sibling')).toBe(true);

    // Pressing mousedown on already-isolated item1 (after double-click window) keeps only item1 selected so user can drag it alone
    editor._lastGroupClick = null;
    editor.blockDomMap.get(item1).dispatchEvent('mousedown');
    expect(editor.selectedEvents).toEqual([item1]);

    // Rapid 2nd mousedown within 350ms (real browser DOM-rebuild double-click) also isolates item1
    editor._lastGroupClick = null;
    editor.selectedEvents = [];
    editor.renderTracks();
    editor.blockDomMap.get(item1).dispatchEvent('mousedown');
    expect(editor.selectedEvents).toEqual([item1, item2]);
    editor.blockDomMap.get(item1).dispatchEvent('mousedown');
    expect(editor.selectedEvents).toEqual([item1]);
  });

  it('should preserve groupId and strip transient fields in cleanSequence', () => {
    const editor = new TimelineEditor(mockShowDirector, mockHotkeyManager);

    const seq = {
      time: 10.0,
      type: 'sequence',
      groupId: 'grp-1',
      groupColor: '#f59e0b',
      _trackRow: 2,
      _deleted: false
    };

    const cleaned = editor.cleanSequence(seq);
    expect(cleaned._trackRow).toBeUndefined();
    expect(cleaned._deleted).toBeUndefined();
    expect(cleaned.groupId).toBe('grp-1');
    expect(cleaned.groupColor).toBe('#f59e0b');
  });
});
