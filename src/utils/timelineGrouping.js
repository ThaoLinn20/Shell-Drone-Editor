import { editorConfig } from '../config/editor.js';

/**
 * Canonical green accent color for all linked timeline groups.
 */
export const GROUP_COLOR = editorConfig.timeline.groupColor;

export const GROUP_PALETTE = [
  GROUP_COLOR
];

/**
 * Resolve a group's display accent color to the canonical group green.
 * @returns {string}
 */
export function resolveGroupColor() {
  return GROUP_COLOR;
}

let groupCounter = 0;

/**
 * Generate a unique identifier for a linked timeline group.
 * @returns {string}
 */
export function generateGroupId() {
  groupCounter += 1;
  const rand = Math.random().toString(36).slice(2, 7);
  return `grp_${Date.now().toString(36)}_${groupCounter}_${rand}`;
}

/**
 * Pick the next distinct group accent color not yet saturated in sequences.
 * @param {Array<object>} sequences
 * @returns {string}
 */
export function pickGroupColor(sequences = []) {
  const usedColors = new Set();
  for (let i = 0; i < sequences.length; i += 1) {
    const seq = sequences[i];
    if (seq && !seq._deleted && seq.groupId && seq.groupColor) {
      usedColors.add(seq.groupColor);
    }
  }
  for (let i = 0; i < GROUP_PALETTE.length; i += 1) {
    if (!usedColors.has(GROUP_PALETTE[i])) {
      return GROUP_PALETTE[i];
    }
  }
  const existingGroups = new Set(
    sequences
      .filter((s) => s && !s._deleted && s.groupId)
      .map((s) => s.groupId)
  );
  return GROUP_PALETTE[existingGroups.size % GROUP_PALETTE.length];
}

/**
 * Return all active (non-deleted) sequence blocks belonging to a groupId.
 * @param {Array<object>} sequences
 * @param {string} groupId
 * @returns {Array<object>}
 */
export function getGroupMembers(sequences = [], groupId) {
  if (!groupId || !Array.isArray(sequences)) {
    return [];
  }
  return sequences.filter((s) => {
    return s && !s._deleted && s.groupId === groupId;
  });
}

/**
 * Remove group metadata from any lone remaining block when a group drops below 2 members.
 * @param {Array<object>} sequences
 */
export function cleanupOrphanGroups(sequences = []) {
  if (!Array.isArray(sequences)) {
    return;
  }
  const counts = new Map();
  for (let i = 0; i < sequences.length; i += 1) {
    const seq = sequences[i];
    if (seq && !seq._deleted && seq.groupId) {
      counts.set(
        seq.groupId,
        (counts.get(seq.groupId) || 0) + 1
      );
    }
  }
  for (let i = 0; i < sequences.length; i += 1) {
    const seq = sequences[i];
    if (seq && !seq._deleted && seq.groupId && counts.get(seq.groupId) < 2) {
      delete seq.groupId;
      delete seq.groupColor;
      delete seq.groupName;
    }
  }
}

/**
 * Expand legacy collapsed `{ type: 'group', children: [...] }` blocks into flat linked blocks.
 * Preserves all existing flat blocks untouched for full backward compatibility.
 * @param {Array<object>} sequences
 * @returns {Array<object>}
 */
export function expandLegacyGroupBlocks(sequences = []) {
  if (!Array.isArray(sequences)) {
    return [];
  }
  const result = [];
  for (let i = 0; i < sequences.length; i += 1) {
    const item = sequences[i];
    if (!item) continue;
    if (item.type === 'group' && Array.isArray(item.children)) {
      const hasMultiple = item.children.length >= 2;
      const groupId = hasMultiple ? generateGroupId() : null;
      const groupColor = hasMultiple ? pickGroupColor(result) : null;
      const groupName = item.name || null;

      for (let j = 0; j < item.children.length; j += 1) {
        const child = item.children[j];
        if (!child) continue;
        const restored = { ...child };
        restored.time = Math.round(
          ((Number(item.time) || 0) + (Number(child.timeOffset) || 0)) * 10
        ) / 10;
        delete restored.timeOffset;
        if (hasMultiple && groupId) {
          restored.groupId = groupId;
          restored.groupColor = groupColor;
          if (groupName) {
            restored.groupName = groupName;
          }
        }
        result.push(restored);
      }
    } else {
      result.push(item);
    }
  }
  return result;
}

/**
 * Remap groupIds when pasting/duplicating cloned events so pasted groups are independent.
 * If only a single member of a group is pasted, strip group metadata so it stays unlinked.
 * @param {Array<object>} clonedEvents
 * @param {Array<object>} existingSequences
 * @returns {Array<object>}
 */
export function remapGroupIdsForCopy(clonedEvents = [], existingSequences = []) {
  if (!Array.isArray(clonedEvents) || clonedEvents.length === 0) {
    return clonedEvents;
  }

  const counts = new Map();
  for (let i = 0; i < clonedEvents.length; i += 1) {
    const ev = clonedEvents[i];
    if (ev && ev.groupId) {
      counts.set(
        ev.groupId,
        (counts.get(ev.groupId) || 0) + 1
      );
    }
  }

  const idMap = new Map();
  const colorMap = new Map();
  const virtualSequences = [...existingSequences];

  for (let i = 0; i < clonedEvents.length; i += 1) {
    const ev = clonedEvents[i];
    if (!ev || !ev.groupId) continue;
    if ((counts.get(ev.groupId) || 0) < 2) {
      delete ev.groupId;
      delete ev.groupColor;
      delete ev.groupName;
      continue;
    }
    if (!idMap.has(ev.groupId)) {
      const nextId = generateGroupId();
      const nextColor = pickGroupColor(virtualSequences);
      idMap.set(
        ev.groupId,
        nextId
      );
      colorMap.set(
        ev.groupId,
        nextColor
      );
      virtualSequences.push({
        groupId: nextId,
        groupColor: nextColor
      });
    }
    const oldId = ev.groupId;
    ev.groupId = idMap.get(oldId);
    ev.groupColor = colorMap.get(oldId);
  }

  return clonedEvents;
}

/**
 * Check whether an interval [start, end] fits into a row without overlapping existing intervals.
 * @param {Array<[number, number]>} intervals
 * @param {number} start
 * @param {number} end
 * @returns {boolean}
 */
function fitsInRow(intervals, start, end) {
  if (!intervals || intervals.length === 0) {
    return true;
  }
  for (let i = 0; i < intervals.length; i += 1) {
    const [s, e] = intervals[i];
    if (s < end && start < e) {
      return false;
    }
  }
  return true;
}

/**
 * Assign `_trackRow` to timeline blocks so blocks sharing a `groupId` occupy
 * contiguous, uninterrupted rows rather than interleaving with unrelated blocks.
 * @param {Array<object>} items
 * @param {function(object): { start: number, end: number }} getSpan
 * @param {number} baseRowOffset
 * @returns {number} Number of rows occupied
 */
export function assignGroupAwareRows(items, getSpan, baseRowOffset = 0) {
  if (!Array.isArray(items) || items.length === 0) {
    return 0;
  }

  const sorted = [...items].sort((a, b) => a.time - b.time);
  const groupBuckets = new Map();
  const units = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const seq = sorted[i];
    const span = getSpan(seq);
    if (seq.groupId) {
      let bucket = groupBuckets.get(seq.groupId);
      if (!bucket) {
        bucket = {
          isGroup: true,
          groupId: seq.groupId,
          items: [],
          start: span.start,
          end: span.end
        };
        groupBuckets.set(
          seq.groupId,
          bucket
        );
        units.push(bucket);
      }
      bucket.items.push({
        seq,
        start: span.start,
        end: span.end
      });
      if (span.start < bucket.start) {
        bucket.start = span.start;
      }
      if (span.end > bucket.end) {
        bucket.end = span.end;
      }
    } else {
      units.push({
        isGroup: false,
        seq,
        start: span.start,
        end: span.end
      });
    }
  }

  units.sort((a, b) => a.start - b.start);

  const rowIntervals = [];

  for (let i = 0; i < units.length; i += 1) {
    const unit = units[i];
    if (!unit.isGroup) {
      let rowIdx = 0;
      while (!fitsInRow(rowIntervals[rowIdx], unit.start, unit.end)) {
        rowIdx += 1;
      }
      if (!rowIntervals[rowIdx]) {
        rowIntervals[rowIdx] = [];
      }
      rowIntervals[rowIdx].push([
        unit.start,
        unit.end
      ]);
      unit.seq._trackRow = baseRowOffset + rowIdx;
      continue;
    }

    // Pack group members internally into minimal local sub-rows
    const subRowEnds = [];
    for (let j = 0; j < unit.items.length; j += 1) {
      const member = unit.items[j];
      let sr = 0;
      while (sr < subRowEnds.length && subRowEnds[sr] > member.start) {
        sr += 1;
      }
      member.subRow = sr;
      subRowEnds[sr] = member.end;
    }

    const rowCount = Math.max(
      1,
      subRowEnds.length
    );

    // Find the lowest contiguous band of `rowCount` rows free across [unit.start, unit.end]
    let baseRow = 0;
    while (true) {
      let allFit = true;
      for (let sr = 0; sr < rowCount; sr += 1) {
        if (!fitsInRow(rowIntervals[baseRow + sr], unit.start, unit.end)) {
          allFit = false;
          break;
        }
      }
      if (allFit) {
        break;
      }
      baseRow += 1;
    }

    for (let sr = 0; sr < rowCount; sr += 1) {
      if (!rowIntervals[baseRow + sr]) {
        rowIntervals[baseRow + sr] = [];
      }
      rowIntervals[baseRow + sr].push([
        unit.start,
        unit.end
      ]);
    }

    for (let j = 0; j < unit.items.length; j += 1) {
      const member = unit.items[j];
      member.seq._trackRow = baseRowOffset + baseRow + member.subRow;
    }
  }

  return rowIntervals.length;
}
