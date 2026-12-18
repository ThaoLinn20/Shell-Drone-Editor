import { ShowEventDispatcher } from './ShowEventDispatcher.js';
import { resolveAudioTrim } from '../utils/audioTrim.js';

function createSeededRandom(seed = 0x9E3779B9) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function flushGpuGeometryAttributes(geometry) {
  if (!geometry || !geometry.attributes) {
    return;
  }
  const attrs = Object.values(geometry.attributes);
  for (let i = 0; i < attrs.length; i++) {
    const attr = attrs[i];
    if (!attr) {
      continue;
    }
    attr.needsUpdate = true;
    if (attr.updateRange) {
      attr.updateRange.offset = 0;
      attr.updateRange.count = attr.array ? attr.array.length : -1;
    }
  }
}

export class ShowDirector {
  constructor(sequencer, fireworkSystem, dispatcher = null) {
    this.sequencer = sequencer;
    this.fireworkSystem = fireworkSystem;
    this.elapsedTime = 0;
    this.events = [];
    this.isPlaying = false;
    this.audioPlayers = new Map();
    this.dispatcher = dispatcher || new ShowEventDispatcher();
    this.previewQueue = [];
    this.trailSystem = fireworkSystem ? fireworkSystem.trailSystem : null;
    this.smokeSystem = fireworkSystem ? fireworkSystem.smokeSystem : null;
    this.skyLightReactionSystem = null;
    this.audioSystem = null;
    this.launchBarge = null;
  }

  setSimulationSystems({
    trailSystem = null,
    smokeSystem = null,
    skyLightReactionSystem = null,
    audioSystem = null,
    launchBarge = null
  } = {}) {
    if (trailSystem) {
      this.trailSystem = trailSystem;
    }
    if (smokeSystem) {
      this.smokeSystem = smokeSystem;
    }
    if (skyLightReactionSystem) {
      this.skyLightReactionSystem = skyLightReactionSystem;
    }
    if (audioSystem) {
      this.audioSystem = audioSystem;
    }
    if (launchBarge) {
      this.launchBarge = launchBarge;
    }
  }

  clearSimulationState() {
    if (this.sequencer && typeof this.sequencer.clear === 'function') {
      this.sequencer.clear();
    }
    if (this.fireworkSystem && typeof this.fireworkSystem.clear === 'function') {
      this.fireworkSystem.clear();
    }
    if (
      this.sequencer?.cometSystem &&
      typeof this.sequencer.cometSystem.clear === 'function'
    ) {
      this.sequencer.cometSystem.clear();
    }
    const trailSys = this.trailSystem || this.fireworkSystem?.trailSystem;
    if (trailSys && typeof trailSys.clear === 'function') {
      trailSys.clear();
    }
    const smokeSys = this.smokeSystem || this.fireworkSystem?.smokeSystem;
    if (smokeSys && typeof smokeSys.clear === 'function') {
      smokeSys.clear();
    }
    if (this.skyLightReactionSystem) {
      if (Array.isArray(this.skyLightReactionSystem.reactions)) {
        this.skyLightReactionSystem.reactions.length = 0;
      }
      if (typeof this.skyLightReactionSystem.update === 'function') {
        this.skyLightReactionSystem.update(0);
      }
    }
    if (this.launchBarge && typeof this.launchBarge.clearEffects === 'function') {
      this.launchBarge.clearEffects();
    }
  }

  loadScript(scriptConfig) {
    this.scriptConfig = [...scriptConfig].sort((a, b) => a.time - b.time);
    this.events = [...this.scriptConfig];
    this.elapsedTime = 0;
    this.sequencer.clear();

    // Cleanup old audio elements
    this.audioPlayers.forEach(audio => {
      audio.pause();
      audio.src = '';
    });
    this.audioPlayers.clear();

    // Init new audio elements (legacy droneshow blocks are safely ignored)
    this.scriptConfig.forEach(seq => {
      if (seq.type === 'audio') {
        const url = seq._blobUrl || `/${seq.url}`;
        try {
            const audio = new Audio(url);
            audio.crossOrigin = 'anonymous';
            audio.volume = seq.volume !== undefined ? seq.volume : 1.0;
            this.audioPlayers.set(seq, audio);
        } catch (e) {
            console.warn("Could not load audio", e);
        }
      }
    });
  }

  seek(time) {
    this.elapsedTime = time;
    if (this.scriptConfig) {
      this.events = this.scriptConfig.filter(evt => evt.time >= time);
    }
    this.clearSimulationState();

    // Sync audio times
    this.syncAudioPlayersAtTime(this.elapsedTime);
  }

  syncAudioPlayersAtTime(time) {
    this.audioPlayers.forEach((audio, seq) => {
      const { audioStartTime, duration: clipDuration } = resolveAudioTrim(seq);
      const isTime = time >= seq.time && time < seq.time + clipDuration;
      if (isTime) {
        audio.currentTime = audioStartTime + (time - seq.time);
      } else {
        audio.pause();
        audio.currentTime = audioStartTime;
      }
    });
  }

  replayToTime(targetTime, options = {}) {
    const T = Math.max(0, Number(targetTime) || 0);
    if (Array.isArray(options.scriptConfig)) {
      this.scriptConfig = [...options.scriptConfig].sort((a, b) => a.time - b.time);
    }
    const sourceScript = Array.isArray(this.scriptConfig) ? this.scriptConfig : [];

    this.stopPreview();
    this.isPlaying = false;
    this.audioPlayers.forEach(audio => audio.pause());
    this.clearSimulationState();

    const baseLookback = Math.max(1, options.lookbackSeconds ?? 12);
    const maxLookback = Math.max(baseLookback, options.maxLookbackSeconds ?? 20);
    let startTime = Math.max(0, T - baseLookback);
    const minAllowedStart = Math.max(0, T - maxLookback);

    for (let i = 0; i < sourceScript.length; i++) {
      const evt = sourceScript[i];
      if (!evt || evt.type === 'audio' || evt.type === 'droneshow') {
        continue;
      }
      const evtStart = evt.time || 0;
      const evtEnd = evtStart + (evt.duration || 0);
      if (evtStart < startTime && evtEnd >= startTime && evtStart >= minAllowedStart) {
        startTime = evtStart;
      }
    }

    const replayEvents = sourceScript.filter((evt) => {
      if (!evt || evt.type === 'audio' || evt.type === 'droneshow') {
        return false;
      }
      const evtTime = evt.time || 0;
      return evtTime >= startTime && evtTime <= T + 1e-6;
    });

    this.events = sourceScript.filter((evt) => (evt?.time || 0) > T + 1e-6);

    const trailSys = this.trailSystem || this.fireworkSystem?.trailSystem;
    const smokeSys = this.smokeSystem || this.fireworkSystem?.smokeSystem;
    const cometSys = this.sequencer?.cometSystem;
    const originalRandom = Math.random;

    if (this.audioSystem && typeof this.audioSystem.setReplayMuted === 'function') {
      this.audioSystem.setReplayMuted(true);
    }

    try {
      const seed = (options.seed ?? 0x9E3779B9) ^ Math.round(startTime * 1000);
      Math.random = createSeededRandom(seed);

      const span = T - startTime;
      const stepDt = span <= 4 ? (1 / 60) : (1 / 30);
      let simTime = startTime;
      let evtIdx = 0;

      while (evtIdx < replayEvents.length && (replayEvents[evtIdx].time || 0) <= simTime + 1e-6) {
        this.executeEvent(replayEvents[evtIdx]);
        evtIdx++;
      }

      while (simTime < T - 1e-6) {
        const dt = Math.min(stepDt, T - simTime);
        simTime += dt;

        while (evtIdx < replayEvents.length && (replayEvents[evtIdx].time || 0) <= simTime + 1e-6) {
          this.executeEvent(replayEvents[evtIdx]);
          evtIdx++;
        }

        if (this.sequencer && typeof this.sequencer.update === 'function') {
          this.sequencer.update(dt);
        }
        if (this.fireworkSystem && typeof this.fireworkSystem.update === 'function') {
          this.fireworkSystem.update(dt);
        }
        if (cometSys && typeof cometSys.update === 'function') {
          cometSys.update(dt);
        }
        if (trailSys && typeof trailSys.update === 'function') {
          trailSys.update(dt);
        }
        if (
          this.skyLightReactionSystem &&
          typeof this.skyLightReactionSystem.update === 'function'
        ) {
          this.skyLightReactionSystem.update(dt);
        }
        if (smokeSys && typeof smokeSys.update === 'function') {
          smokeSys.update(dt);
        }
        if (this.launchBarge && typeof this.launchBarge.update === 'function') {
          this.launchBarge.update(dt, true);
        }
      }
    } finally {
      Math.random = originalRandom;
      if (this.audioSystem && typeof this.audioSystem.setReplayMuted === 'function') {
        this.audioSystem.setReplayMuted(false);
      }
    }

    if (trailSys?.trailGeometry) {
      flushGpuGeometryAttributes(trailSys.trailGeometry);
    }
    if (smokeSys?.smokeGeometry) {
      flushGpuGeometryAttributes(smokeSys.smokeGeometry);
    }

    this.elapsedTime = T;
    this.syncAudioPlayersAtTime(T);
    return true;
  }

  play() {
    this.stopPreview();
    this.isPlaying = true;
  }

  pause() {
    this.isPlaying = false;
    this.audioPlayers.forEach(audio => audio.pause());
  }

  /**
   * Route all loaded timeline audio elements into an AudioSystem masterGain graph
   * so full-show recording captures synchronized background music.
   * @param {Object} audioSystem
   */
  connectAudioPlayersToSystem(audioSystem) {
    if (!audioSystem || typeof audioSystem.connectMediaElement !== 'function') {
      return;
    }
    this.audioPlayers.forEach((audio) => {
      audioSystem.connectMediaElement(audio);
    });
  }

  stop() {
    this.stopPreview();
    this.isPlaying = false;
    this.elapsedTime = 0;
    this.sequencer.clear();
    this.audioPlayers.forEach(audio => {
      audio.pause();
      audio.currentTime = 0;
    });
  }

  flattenPreviewEvents(sequences = [], parentTime = null) {
    if (!Array.isArray(sequences)) {
      return [];
    }

    const result = [];
    sequences.forEach((seq) => {
      if (!seq || seq._deleted) {
        return;
      }

      const effectiveTime =
        parentTime !== null
          ? (
            seq.timeOffset !== undefined
              ? parentTime + seq.timeOffset
              : (seq.time !== undefined ? seq.time : parentTime)
          )
          : (seq.time || 0);

      if (seq.type === 'group' && Array.isArray(seq.children)) {
        const nested = this.flattenPreviewEvents(
          seq.children,
          effectiveTime
        );
        result.push(...nested);
        return;
      }

      if (seq.type === 'audio' || seq.type === 'droneshow') {
        return;
      }

      result.push({
        event: {
          ...seq,
          time: effectiveTime
        },
        time: effectiveTime
      });
    });

    return result;
  }

  previewEvents(sequences = []) {
    const flattened = this.flattenPreviewEvents(sequences);
    if (flattened.length === 0) {
      return false;
    }

    const minTime = Math.min(
      ...flattened.map((item) => item.time)
    );
    const pending = [];

    flattened.forEach((item) => {
      const delayRemaining = Math.max(
        0,
        item.time - minTime
      );
      if (delayRemaining <= 1e-6) {
        this.executeEvent(item.event);
      } else {
        pending.push({
          event: item.event,
          delayRemaining
        });
      }
    });

    if (pending.length > 0) {
      this.previewQueue.push(...pending);
      this.previewQueue.sort(
        (a, b) => a.delayRemaining - b.delayRemaining
      );
    }

    return true;
  }

  stopPreview() {
    this.previewQueue = [];
  }

  updatePreviewQueue(deltaTime) {
    if (
      !Array.isArray(this.previewQueue) ||
      this.previewQueue.length === 0
    ) {
      return;
    }

    const remaining = [];
    this.previewQueue.forEach((item) => {
      item.delayRemaining -= deltaTime;
      if (item.delayRemaining <= 1e-6) {
        this.executeEvent(item.event);
      } else {
        remaining.push(item);
      }
    });

    this.previewQueue = remaining;
  }

  update(deltaTime) {
    this.updatePreviewQueue(deltaTime);
    if (!this.isPlaying) return;

    this.elapsedTime += deltaTime;
    
    // Continuous sync for audio tracks
    this.audioPlayers.forEach((audio, seq) => {
      const { audioStartTime, duration: clipDuration } = resolveAudioTrim(seq);
      const isTime = this.elapsedTime >= seq.time && this.elapsedTime < seq.time + clipDuration;

      // Update volume if changed via inspector
      if (audio.volume !== seq.volume && seq.volume !== undefined) {
        audio.volume = seq.volume;
      }

      if (isTime && audio.paused) {
        const targetTime = audioStartTime + (this.elapsedTime - seq.time);
        if (Math.abs(audio.currentTime - targetTime) > 0.2) {
          audio.currentTime = targetTime;
        }
        audio.play().catch(e => console.warn('Audio play blocked:', e));
      } else if (!isTime && !audio.paused) {
        audio.pause();
      }
    });

    // Process events that should be triggered
    while (this.events.length > 0 && this.events[0].time <= this.elapsedTime) {
      const currentEvent = this.events.shift();
      this.executeEvent(currentEvent);
    }
  }

  executeEvent(evt) {
    this.dispatcher.dispatch(evt, {
      sequencer: this.sequencer,
      fireworkSystem: this.fireworkSystem
    });
  }
}
