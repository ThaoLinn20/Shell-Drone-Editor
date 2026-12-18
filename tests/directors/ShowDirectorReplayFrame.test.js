import {
  describe,
  it,
  expect,
  vi,
  beforeEach
} from 'vitest';
import { ShowDirector } from '../../src/directors/ShowDirector.js';

describe('ShowDirector Deterministic Replay To Time', () => {
  let mockSequencer;
  let mockFireworkSystem;
  let mockTrailSystem;
  let mockSmokeSystem;
  let mockSkyLightReactionSystem;
  let mockAudioSystem;
  let mockLaunchBarge;
  let director;

  beforeEach(() => {
    global.Audio = class {
      constructor(url) {
        this.src = url;
        this.volume = 1.0;
        this.currentTime = 0;
        this.paused = true;
      }

      play() {
        this.paused = false;
        return Promise.resolve();
      }

      pause() {
        this.paused = true;
      }
    };

    mockSequencer = {
      clear: vi.fn(),
      update: vi.fn(),
      playPattern: vi.fn(),
      playCometSequence: vi.fn(),
      playFinale: vi.fn(),
      cometSystem: {
        clear: vi.fn(),
        update: vi.fn(),
        launchRandom: vi.fn()
      }
    };

    mockFireworkSystem = {
      clear: vi.fn(),
      update: vi.fn(),
      launchRandom: vi.fn()
    };

    mockTrailSystem = {
      clear: vi.fn(),
      update: vi.fn(),
      trailGeometry: {
        attributes: {
          position: {
            needsUpdate: false,
            array: new Float32Array(120),
            updateRange: {
              offset: 40,
              count: 12
            }
          }
        }
      }
    };

    mockSmokeSystem = {
      clear: vi.fn(),
      update: vi.fn(),
      smokeGeometry: {
        attributes: {
          position: {
            needsUpdate: false,
            array: new Float32Array(90),
            updateRange: {
              offset: 10,
              count: 6
            }
          }
        }
      }
    };

    mockSkyLightReactionSystem = {
      reactions: [{ intensity: 1 }],
      update: vi.fn()
    };

    mockAudioSystem = {
      replayMuted: false,
      setReplayMuted: vi.fn((muted) => {
        mockAudioSystem.replayMuted = Boolean(muted);
      })
    };

    mockLaunchBarge = {
      clearEffects: vi.fn(),
      update: vi.fn()
    };

    director = new ShowDirector(
      mockSequencer,
      mockFireworkSystem
    );
    director.setSimulationSystems({
      trailSystem: mockTrailSystem,
      smokeSystem: mockSmokeSystem,
      skyLightReactionSystem: mockSkyLightReactionSystem,
      audioSystem: mockAudioSystem,
      launchBarge: mockLaunchBarge
    });
  });

  it('clears all simulation systems, mutes audio during replay, and flushes GPU geometry attributes', () => {
    const script = [
      {
        time: 0.5,
        type: 'single',
        preset: 'crysanthemum'
      },
      {
        time: 1.5,
        type: 'sequence',
        pattern: 'sweep-left',
        count: 3,
        duration: 0.5
      },
      {
        time: 4.5,
        type: 'single',
        preset: 'ring'
      }
    ];

    director.loadScript(script);
    const result = director.replayToTime(3.0);

    expect(result).toBe(true);
    expect(director.elapsedTime).toBe(3.0);
    expect(director.isPlaying).toBe(false);
    expect(mockSequencer.clear).toHaveBeenCalled();
    expect(mockFireworkSystem.clear).toHaveBeenCalled();
    expect(mockSequencer.cometSystem.clear).toHaveBeenCalled();
    expect(mockTrailSystem.clear).toHaveBeenCalled();
    expect(mockSmokeSystem.clear).toHaveBeenCalled();
    expect(mockLaunchBarge.clearEffects).toHaveBeenCalled();
    expect(mockLaunchBarge.update).toHaveBeenCalledWith(
      expect.any(Number),
      true
    );
    expect(mockSkyLightReactionSystem.reactions.length).toBe(0);

    expect(mockAudioSystem.setReplayMuted).toHaveBeenNthCalledWith(
      1,
      true
    );
    expect(mockAudioSystem.setReplayMuted).toHaveBeenLastCalledWith(
      false
    );
    expect(mockAudioSystem.replayMuted).toBe(false);

    expect(mockFireworkSystem.launchRandom).toHaveBeenCalledTimes(1);
    expect(mockSequencer.playPattern).toHaveBeenCalledTimes(1);
    expect(director.events).toHaveLength(1);
    expect(director.events[0].preset).toBe('ring');

    const trailPosAttr = mockTrailSystem.trailGeometry.attributes.position;
    expect(trailPosAttr.needsUpdate).toBe(true);
    expect(trailPosAttr.updateRange.offset).toBe(0);
    expect(trailPosAttr.updateRange.count).toBe(120);

    const smokePosAttr = mockSmokeSystem.smokeGeometry.attributes.position;
    expect(smokePosAttr.needsUpdate).toBe(true);
    expect(smokePosAttr.updateRange.offset).toBe(0);
    expect(smokePosAttr.updateRange.count).toBe(90);
  });

  it('produces identical deterministic random draws across repeated replays and restores Math.random', () => {
    const originalRandom = Math.random;
    const samplesRun1 = [];
    const samplesRun2 = [];

    mockFireworkSystem.launchRandom.mockImplementation(() => {
      samplesRun1.push(Math.random());
    });

    director.loadScript([
      {
        time: 1.0,
        type: 'single',
        preset: 'crysanthemum'
      }
    ]);
    director.replayToTime(2.5);
    expect(Math.random).toBe(originalRandom);

    mockFireworkSystem.launchRandom.mockImplementation(() => {
      samplesRun2.push(Math.random());
    });
    director.replayToTime(2.5);
    expect(Math.random).toBe(originalRandom);

    expect(samplesRun1).toHaveLength(1);
    expect(samplesRun1).toEqual(samplesRun2);
  });

  it('supports updating scriptConfig inline during replay without rebuilding audioPlayers', () => {
    director.loadScript([
      {
        time: 0.2,
        type: 'audio',
        url: 'music.mp3',
        duration: 10
      },
      {
        time: 1.0,
        type: 'single',
        preset: 'crysanthemum',
        color: '#ff0000'
      }
    ]);
    const initialAudioPlayers = new Map(director.audioPlayers);

    director.replayToTime(
      3.0,
      {
        scriptConfig: [
          {
            time: 0.2,
            type: 'audio',
            url: 'music.mp3',
            duration: 10
          },
          {
            time: 1.0,
            type: 'single',
            preset: 'crysanthemum',
            color: '#ffd700',
            strobe: true
          }
        ]
      }
    );

    expect(director.audioPlayers.size).toBe(initialAudioPlayers.size);
    expect(
      Array.from(director.audioPlayers.values())[0]
    ).toBe(Array.from(initialAudioPlayers.values())[0]);
    expect(
      Array.from(director.audioPlayers.values())[0].currentTime
    ).toBeCloseTo(2.8, 3);
    expect(mockFireworkSystem.launchRandom).toHaveBeenCalledWith(
      'crysanthemum',
      expect.objectContaining({
        color: '#ffd700'
      })
    );
  });
});
