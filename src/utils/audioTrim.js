import { editorConfig } from '../config/editor.js';

const roundTenth = (val) => Math.round(val * 10) / 10;

/**
 * Resolve normalized audio trim boundaries with full backward compatibility
 * for legacy audio blocks that only define `duration`.
 * @param {object} seq
 * @returns {{ sourceDuration: number, audioStartTime: number, audioEndTime: number, duration: number }}
 */
export function resolveAudioTrim(seq) {
  const minDur = editorConfig.timeline.minAudioDuration;
  const fallbackDur = Math.max(
    0,
    Number(seq?.duration ?? seq?.uiDuration ?? 0) || 0
  );
  const rawSource = Number(seq?.sourceDuration);
  const sourceDuration = Number.isFinite(rawSource) && rawSource > 0
    ? rawSource
    : fallbackDur;

  const rawStart = Number(seq?.audioStartTime);
  const audioStartTime = Number.isFinite(rawStart) && rawStart >= 0
    ? Math.min(rawStart, Math.max(0, sourceDuration - minDur))
    : 0;

  const rawEnd = Number(seq?.audioEndTime);
  let audioEndTime;
  if (Number.isFinite(rawEnd) && rawEnd > audioStartTime) {
    audioEndTime = sourceDuration > 0
      ? Math.min(sourceDuration, rawEnd)
      : rawEnd;
  } else if (fallbackDur > 0) {
    audioEndTime = sourceDuration > 0
      ? Math.min(sourceDuration, audioStartTime + fallbackDur)
      : audioStartTime + fallbackDur;
  } else {
    audioEndTime = sourceDuration;
  }

  const effectiveDuration = Math.max(
    0,
    roundTenth(audioEndTime - audioStartTime)
  );

  return {
    sourceDuration: roundTenth(sourceDuration),
    audioStartTime: roundTenth(audioStartTime),
    audioEndTime: roundTenth(audioEndTime),
    duration: effectiveDuration
  };
}

/**
 * Trim the left edge (start) of an audio block by `deltaTime` seconds.
 * Advances both `seq.time` and `seq.audioStartTime` while keeping `audioEndTime` anchored.
 * @param {object} seq
 * @param {number} deltaTime
 * @param {{ time: number, audioStartTime: number, audioEndTime: number, sourceDuration: number }} initialState
 */
export function trimAudioLeft(seq, deltaTime, initialState) {
  const minDur = editorConfig.timeline.minAudioDuration;
  const maxDeltaFromEnd = (initialState.audioEndTime - minDur) - initialState.audioStartTime;
  const minDeltaFromStart = -initialState.audioStartTime;
  const minDeltaFromTimeline = -initialState.time;

  const clampedDelta = Math.max(
    minDeltaFromStart,
    minDeltaFromTimeline,
    Math.min(maxDeltaFromEnd, deltaTime)
  );

  const nextStart = roundTenth(initialState.audioStartTime + clampedDelta);
  const nextTime = roundTenth(initialState.time + (nextStart - initialState.audioStartTime));
  const nextDuration = Math.max(
    minDur,
    roundTenth(initialState.audioEndTime - nextStart)
  );

  seq.sourceDuration = initialState.sourceDuration;
  seq.audioStartTime = Math.max(0, nextStart);
  seq.audioEndTime = initialState.audioEndTime;
  seq.time = Math.max(0, nextTime);
  seq.duration = nextDuration;
  seq.uiDuration = nextDuration;
}

/**
 * Trim the right edge (end) of an audio block by `deltaTime` seconds.
 * Adjusts `seq.audioEndTime` and `seq.duration` within `[audioStartTime + minDur, sourceDuration]`.
 * @param {object} seq
 * @param {number} deltaTime
 * @param {{ audioStartTime: number, audioEndTime: number, sourceDuration: number }} initialState
 */
export function trimAudioRight(seq, deltaTime, initialState) {
  const minDur = editorConfig.timeline.minAudioDuration;
  const minEnd = initialState.audioStartTime + minDur;
  const maxEnd = Math.max(
    minEnd,
    initialState.sourceDuration
  );

  const nextEnd = roundTenth(
    Math.max(
      minEnd,
      Math.min(maxEnd, initialState.audioEndTime + deltaTime)
    )
  );
  const nextDuration = Math.max(
    minDur,
    roundTenth(nextEnd - initialState.audioStartTime)
  );

  seq.sourceDuration = initialState.sourceDuration;
  seq.audioStartTime = initialState.audioStartTime;
  seq.audioEndTime = nextEnd;
  seq.duration = nextDuration;
  seq.uiDuration = nextDuration;
}

/**
 * Apply explicit `audioStartTime` / `audioEndTime` values (e.g. from PropertyInspector).
 * @param {object} seq
 * @param {{ audioStartTime?: number, audioEndTime?: number }} updates
 */
export function applyAudioTrimBounds(seq, updates = {}) {
  const minDur = editorConfig.timeline.minAudioDuration;
  const current = resolveAudioTrim(seq);
  const sourceDuration = Math.max(
    minDur,
    current.sourceDuration
  );

  let nextStart = updates.audioStartTime !== undefined
    ? Number(updates.audioStartTime)
    : current.audioStartTime;
  let nextEnd = updates.audioEndTime !== undefined
    ? Number(updates.audioEndTime)
    : current.audioEndTime;

  if (!Number.isFinite(nextStart)) nextStart = current.audioStartTime;
  if (!Number.isFinite(nextEnd)) nextEnd = current.audioEndTime;

  nextStart = Math.max(
    0,
    Math.min(sourceDuration - minDur, nextStart)
  );
  nextEnd = Math.max(
    nextStart + minDur,
    Math.min(sourceDuration, nextEnd)
  );

  const nextDuration = Math.max(
    minDur,
    roundTenth(nextEnd - nextStart)
  );

  seq.sourceDuration = sourceDuration;
  seq.audioStartTime = roundTenth(nextStart);
  seq.audioEndTime = roundTenth(nextEnd);
  seq.duration = nextDuration;
  seq.uiDuration = nextDuration;
}

/**
 * Return beat timestamps visible inside the trimmed audio range,
 * mapped to both source audio time and block-relative timeline offset.
 * @param {object} seq
 * @returns {Array<{ sourceTime: number, offsetTime: number }>}
 */
export function getVisibleAudioBeats(seq) {
  if (!seq || !Array.isArray(seq.beats) || seq.beats.length === 0) {
    return [];
  }
  const { audioStartTime, audioEndTime } = resolveAudioTrim(seq);
  const hasEndBound =
    Number.isFinite(Number(seq.audioEndTime)) ||
    Number(seq.sourceDuration) > 0 ||
    Number(seq.duration) > 0 ||
    Number(seq.uiDuration) > 0;
  const maxBeat = hasEndBound ? audioEndTime + 1e-4 : Infinity;
  const results = [];
  for (let i = 0; i < seq.beats.length; i += 1) {
    const beatTime = Number(seq.beats[i]);
    if (!Number.isFinite(beatTime)) continue;
    if (beatTime >= audioStartTime - 1e-4 && beatTime <= maxBeat) {
      results.push({
        sourceTime: beatTime,
        offsetTime: Math.max(0, beatTime - audioStartTime)
      });
    }
  }
  return results;
}

/**
 * Split an audio sequence block at `splitTimelineTime` into left (mutated in-place)
 * and right (cloned) segments, preserving source audio bounds and shared media refs.
 * Returns null if `splitTimelineTime` is too close to either edge (< minAudioDuration).
 * @param {object} seq
 * @param {number} splitTimelineTime
 * @returns {object|null} The newly created right-hand audio segment
 */
export function splitAudioAtTime(seq, splitTimelineTime) {
  if (!seq || seq.type !== 'audio') {
    return null;
  }

  const minDur = editorConfig.timeline.minAudioDuration;
  const {
    sourceDuration,
    audioStartTime,
    audioEndTime,
    duration: clipDuration
  } = resolveAudioTrim(seq);

  const offset = splitTimelineTime - (Number(seq.time) || 0);
  if (offset < minDur || offset > clipDuration - minDur) {
    return null;
  }

  const splitSourceTime = roundTenth(audioStartTime + offset);
  const leftDuration = roundTenth(splitSourceTime - audioStartTime);
  const rightDuration = roundTenth(audioEndTime - splitSourceTime);

  if (leftDuration < minDur || rightDuration < minDur) {
    return null;
  }

  const {
    _trackRow,
    _deleted,
    _waveformPromise,
    initialTime,
    ...cloneBase
  } = seq;

  const rightSeq = {
    ...JSON.parse(JSON.stringify(cloneBase)),
    ...(seq._blobUrl ? { _blobUrl: seq._blobUrl } : {}),
    ...(seq._file ? { _file: seq._file } : {}),
    ...(seq._waveformPeaks ? { _waveformPeaks: seq._waveformPeaks } : {}),
    time: roundTenth((Number(seq.time) || 0) + leftDuration),
    sourceDuration,
    audioStartTime: splitSourceTime,
    audioEndTime,
    duration: rightDuration,
    uiDuration: rightDuration
  };

  seq.sourceDuration = sourceDuration;
  seq.audioStartTime = audioStartTime;
  seq.audioEndTime = splitSourceTime;
  seq.duration = leftDuration;
  seq.uiDuration = leftDuration;

  return rightSeq;
}
