import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach
} from 'vitest';
import en from '../../src/config/lang/en.js';
import viDict from '../../src/config/lang/vi.js';
import zh from '../../src/config/lang/zh.js';
import ja from '../../src/config/lang/ja.js';
import {
  resolveAudioTrim,
  trimAudioLeft,
  trimAudioRight,
  applyAudioTrimBounds,
  getVisibleAudioBeats,
  splitAudioAtTime
} from '../../src/utils/audioTrim.js';
import { ShowDirector } from '../../src/directors/ShowDirector.js';
import { WaveformGenerator } from '../../src/utils/WaveformGenerator.js';
import { TimelineEditor } from '../../src/ui/TimelineEditor.js';

describe('audioTrim utilities and ShowDirector playback sync', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolves legacy audio blocks without trim fields for backward compatibility', () => {
    const legacy = {
      time: 2.0,
      type: 'audio',
      duration: 12.5
    };
    const info = resolveAudioTrim(legacy);
    expect(info).toEqual({
      sourceDuration: 12.5,
      audioStartTime: 0,
      audioEndTime: 12.5,
      duration: 12.5
    });
  });

  it('trims left edge by advancing time and audioStartTime while keeping audioEndTime anchored', () => {
    const seq = {
      time: 5.0,
      type: 'audio',
      duration: 10.0,
      sourceDuration: 10.0,
      audioStartTime: 0,
      audioEndTime: 10.0
    };
    const initial = {
      time: seq.time,
      ...resolveAudioTrim(seq)
    };

    trimAudioLeft(seq, 2.5, initial);
    expect(seq.time).toBe(7.5);
    expect(seq.audioStartTime).toBe(2.5);
    expect(seq.audioEndTime).toBe(10.0);
    expect(seq.duration).toBe(7.5);
    expect(seq.uiDuration).toBe(7.5);

    // Clamps so duration never drops below minAudioDuration (0.2s)
    trimAudioLeft(seq, 20.0, initial);
    expect(seq.audioStartTime).toBe(9.8);
    expect(seq.duration).toBe(0.2);

    // Clamps so audioStartTime never drops below 0
    trimAudioLeft(seq, -5.0, initial);
    expect(seq.audioStartTime).toBe(0);
    expect(seq.time).toBe(5.0);
  });

  it('trims right edge within [audioStartTime + minAudioDuration, sourceDuration]', () => {
    const seq = {
      time: 1.0,
      type: 'audio',
      duration: 8.0,
      sourceDuration: 10.0,
      audioStartTime: 2.0,
      audioEndTime: 10.0
    };
    const initial = {
      time: seq.time,
      ...resolveAudioTrim(seq)
    };

    trimAudioRight(seq, -3.0, initial);
    expect(seq.audioStartTime).toBe(2.0);
    expect(seq.audioEndTime).toBe(7.0);
    expect(seq.duration).toBe(5.0);

    // Cannot extend past sourceDuration
    trimAudioRight(seq, 5.0, initial);
    expect(seq.audioEndTime).toBe(10.0);
    expect(seq.duration).toBe(8.0);
  });

  it('applies explicit audioStartTime / audioEndTime bounds from inspector', () => {
    const seq = {
      time: 0,
      type: 'audio',
      duration: 20.0,
      sourceDuration: 20.0,
      audioStartTime: 0,
      audioEndTime: 20.0
    };

    applyAudioTrimBounds(seq, { audioStartTime: 3.0 });
    expect(seq.audioStartTime).toBe(3.0);
    expect(seq.audioEndTime).toBe(20.0);
    expect(seq.duration).toBe(17.0);

    applyAudioTrimBounds(seq, { audioEndTime: 11.5 });
    expect(seq.audioEndTime).toBe(11.5);
    expect(seq.duration).toBe(8.5);
  });

  it('filters visible beats inside [audioStartTime, audioEndTime] and maps offsetTime', () => {
    const seq = {
      time: 4.0,
      type: 'audio',
      duration: 4.0,
      sourceDuration: 10.0,
      audioStartTime: 2.0,
      audioEndTime: 6.0,
      beats: [1.0, 2.5, 5.0, 7.5]
    };

    const visible = getVisibleAudioBeats(seq);
    expect(visible).toEqual([
      { sourceTime: 2.5, offsetTime: 0.5 },
      { sourceTime: 5.0, offsetTime: 3.0 }
    ]);
  });

  it('syncs ShowDirector audio currentTime with audioStartTime and pauses outside trimmed range', () => {
    const mockAudio = {
      currentTime: 0,
      paused: true,
      volume: 1,
      play: vi.fn(() => {
        mockAudio.paused = false;
        return Promise.resolve();
      }),
      pause: vi.fn(() => {
        mockAudio.paused = true;
      })
    };

    const sequencer = {
      expand: vi.fn(() => []),
      clear: vi.fn()
    };
    const director = new ShowDirector(sequencer, {});
    const audioSeq = {
      time: 10.0,
      type: 'audio',
      duration: 5.0,
      sourceDuration: 20.0,
      audioStartTime: 4.0,
      audioEndTime: 9.0,
      volume: 1.0
    };
    director.audioPlayers.set(audioSeq, mockAudio);

    // Seek into trimmed window (timeline 12.0s => 2s into clip => audioStartTime 4 + 2 = 6.0s)
    director.seek(12.0);
    expect(mockAudio.currentTime).toBe(6.0);

    // Play and advance past end of trimmed clip (10 + 5 = 15.0s)
    director.play();
    director.update(0.1);
    expect(mockAudio.play).toHaveBeenCalled();

    director.update(3.0); // elapsedTime = 15.1s >= 15.0s
    expect(mockAudio.pause).toHaveBeenCalled();
    expect(mockAudio.paused).toBe(true);
  });

  it('slices waveform peak sampling according to startRatio and endRatio', () => {
    const fillRect = vi.fn();
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        save: vi.fn(),
        scale: vi.fn(),
        clearRect: vi.fn(),
        fillRect,
        restore: vi.fn(),
        fillStyle: ''
      })
    };

    // First half has amplitude 0, second half has amplitude 1.0
    const peaks = new Float32Array([0, 0, 0, 0, 1, 1, 1, 1]);
    WaveformGenerator.renderWaveform(canvas, peaks, {
      width: 30,
      height: 40,
      startRatio: 0.5,
      endRatio: 1.0
    });

    expect(fillRect).toHaveBeenCalled();
    // Every drawn bar in [0.5, 1.0] should have maxBarHeight (40 * 0.85 = 34)
    for (const call of fillRect.mock.calls) {
      expect(call[3]).toBeCloseTo(34, 1);
    }
  });

  it('provides audio trim translations in all 4 languages without parentheses', () => {
    const dicts = [
      { name: 'en', dict: en },
      { name: 'vi', dict: viDict },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of dicts) {
      for (const fieldKey of ['audioStartTime', 'audioEndTime']) {
        const val = dict.editor.inspector.fields[fieldKey];
        expect(val, `Missing fields.${fieldKey} in ${name}`).toBeDefined();
        expect(val).not.toContain('(');
        expect(val).not.toContain(')');
      }
      for (const tipKey of ['trimAudioLeftTooltip', 'trimAudioRightTooltip']) {
        const val = dict.editor.timelinePanel[tipKey];
        expect(val, `Missing timelinePanel.${tipKey} in ${name}`).toBeDefined();
        expect(val).not.toContain('(');
        expect(val).not.toContain(')');
      }
    }
  });

  it('marks beats with B at playhead accounting for audioStartTime on trimmed audio blocks', () => {
    const audioSeq = {
      time: 5.0,
      type: 'audio',
      duration: 6.0,
      sourceDuration: 15.0,
      audioStartTime: 4.0,
      audioEndTime: 10.0,
      beats: []
    };

    const editor = Object.create(TimelineEditor.prototype);
    editor.sequences = [audioSeq];
    editor.selectedEvents = [audioSeq];
    editor.showDirector = { elapsedTime: 7.5, isPlaying: false };
    editor.lastBPressTime = 0;
    editor.saveHistoryState = vi.fn();
    editor.renderTracks = vi.fn();
    editor.inspector = { selectedEvent: null, render: vi.fn() };

    // Playhead at 7.5s on timeline = 2.5s into block = source time 4.0 + 2.5 = 6.5s
    editor.tapBeat();
    expect(audioSeq.beats).toEqual([6.5]);

    // Visible offset on block should be 2.5s -> absolute timeline time = 5.0 + 2.5 = 7.5s (under playhead!)
    const absBeats = editor.getSortedAbsoluteBeats();
    expect(absBeats).toEqual([7.5]);

    // Rapid second B press must NOT delete the beat; V deletes it cleanly
    editor.tapBeat();
    expect(audioSeq.beats).toEqual([6.5]);

    editor.deleteBeatAtPlayhead();
    expect(audioSeq.beats).toEqual([]);
  });

  it('splits an audio block at the playhead via Ctrl+B into two valid trimmed segments', () => {
    const audioSeq = {
      time: 2.0,
      type: 'audio',
      name: 'song.mp3',
      duration: 8.0,
      uiDuration: 8.0,
      sourceDuration: 12.0,
      audioStartTime: 2.0,
      audioEndTime: 10.0,
      beats: [3.0, 7.0]
    };

    const editor = Object.create(TimelineEditor.prototype);
    editor.sequences = [audioSeq];
    editor.selectedEvents = [audioSeq];
    editor.showDirector = {
      elapsedTime: 5.5,
      isPlaying: false,
      loadScript: vi.fn(),
      seek: vi.fn()
    };
    editor.saveHistoryState = vi.fn();
    editor.renderTracks = vi.fn();
    editor.emitSelectionChanged = vi.fn();
    editor.getFlattenedSequences = vi.fn(() => editor.sequences);
    editor.inspector = { show: vi.fn(), render: vi.fn() };

    editor.splitAudioAtPlayhead();

    expect(editor.sequences.length).toBe(2);
    const left = editor.sequences[0];
    const right = editor.sequences[1];

    // Left segment: timeline 2.0..5.5 (duration 3.5s), source 2.0..5.5
    expect(left.time).toBe(2.0);
    expect(left.audioStartTime).toBe(2.0);
    expect(left.audioEndTime).toBe(5.5);
    expect(left.duration).toBe(3.5);

    // Right segment: timeline 5.5..10.0 (duration 4.5s), source 5.5..10.0
    expect(right.time).toBe(5.5);
    expect(right.audioStartTime).toBe(5.5);
    expect(right.audioEndTime).toBe(10.0);
    expect(right.duration).toBe(4.5);
    expect(editor.selectedEvents).toEqual([right]);
    expect(editor.showDirector.loadScript).toHaveBeenCalled();
    expect(editor.showDirector.seek).toHaveBeenCalledWith(5.5);

    // Splitting too close to an edge (< 0.2s) returns null cleanly
    expect(splitAudioAtTime(left, 2.05)).toBeNull();
  });
});
