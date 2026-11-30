import { describe, it, expect } from 'vitest';
import {
  GROUP_PALETTE,
  generateGroupId,
  pickGroupColor,
  getGroupMembers,
  cleanupOrphanGroups,
  expandLegacyGroupBlocks,
  remapGroupIdsForCopy,
  assignGroupAwareRows
} from '../../src/utils/timelineGrouping.js';

describe('timelineGrouping utilities', () => {
  it('generates unique groupIds and picks unused palette colors', () => {
    const id1 = generateGroupId();
    const id2 = generateGroupId();
    expect(id1).not.toBe(id2);

    const existing = [
      { groupId: id1, groupColor: GROUP_PALETTE[0] }
    ];
    expect(pickGroupColor(existing)).toBe(GROUP_PALETTE[0]);
  });

  it('returns active group members and cleans up orphan 1-member groups', () => {
    const a = { time: 1, groupId: 'g1', groupColor: '#f59e0b' };
    const b = { time: 2, groupId: 'g1', groupColor: '#f59e0b', _deleted: true };
    const c = { time: 3, groupId: 'g2', groupColor: '#ec4899' };
    const d = { time: 4, groupId: 'g2', groupColor: '#ec4899' };
    const seqs = [a, b, c, d];

    expect(getGroupMembers(seqs, 'g1')).toEqual([a]);
    expect(getGroupMembers(seqs, 'g2')).toEqual([c, d]);

    cleanupOrphanGroups(seqs);
    expect(a.groupId).toBeUndefined();
    expect(a.groupColor).toBeUndefined();
    expect(c.groupId).toBe('g2');
    expect(d.groupId).toBe('g2');
  });

  it('expands legacy collapsed group blocks into flat linked blocks on load', () => {
    const legacy = [
      {
        time: 5.0,
        type: 'group',
        name: 'Salvo',
        children: [
          { timeOffset: 0.0, type: 'sequence', preset: 'peony' },
          { timeOffset: 1.5, type: 'audio', url: 'boom.mp3' }
        ]
      },
      { time: 10.0, type: 'sequence', preset: 'crackle' }
    ];

    const expanded = expandLegacyGroupBlocks(legacy);
    expect(expanded.length).toBe(3);
    expect(expanded[0].time).toBe(5.0);
    expect(expanded[1].time).toBe(6.5);
    expect(expanded[0].timeOffset).toBeUndefined();
    expect(expanded[0].groupId).toBeTruthy();
    expect(expanded[0].groupId).toBe(expanded[1].groupId);
    expect(expanded[0].groupName).toBe('Salvo');
    expect(expanded[2].groupId).toBeUndefined();
  });

  it('remaps groupIds for multi-block copy and strips groupId for single-block copy', () => {
    const existing = [
      { time: 1, groupId: 'g1', groupColor: GROUP_PALETTE[0] },
      { time: 2, groupId: 'g1', groupColor: GROUP_PALETTE[0] }
    ];

    const multiClones = [
      { time: 10, groupId: 'g1', groupColor: GROUP_PALETTE[0] },
      { time: 11, groupId: 'g1', groupColor: GROUP_PALETTE[0] }
    ];
    remapGroupIdsForCopy(
      multiClones,
      existing
    );
    expect(multiClones[0].groupId).toBeTruthy();
    expect(multiClones[0].groupId).not.toBe('g1');
    expect(multiClones[0].groupId).toBe(multiClones[1].groupId);

    const singleClone = [
      { time: 20, groupId: 'g1', groupColor: GROUP_PALETTE[0] }
    ];
    remapGroupIdsForCopy(
      singleClone,
      existing
    );
    expect(singleClone[0].groupId).toBeUndefined();
    expect(singleClone[0].groupColor).toBeUndefined();
  });

  it('packs grouped blocks into contiguous rows without interleaving ungrouped blocks', () => {
    const u1 = { time: 7.5, duration: 0.5 };
    const u2 = { time: 8.2, duration: 0.5 };
    const u3 = { time: 8.9, duration: 0.5 };

    const g1 = { time: 7.8, duration: 0.9, groupId: 'grpA' };
    const g2 = { time: 8.3, duration: 0.9, groupId: 'grpA' };
    const g3 = { time: 8.8, duration: 0.9, groupId: 'grpA' };

    const items = [u1, g1, u2, g2, g3, u3];
    const rowCount = assignGroupAwareRows(
      items,
      (s) => ({
        start: s.time,
        end: s.time + s.duration + 0.1
      }),
      1
    );

    expect(rowCount).toBeGreaterThanOrEqual(3);
    // All ungrouped blocks sit cleanly on row 1 without wedging into group rows
    expect(u1._trackRow).toBe(1);
    expect(u2._trackRow).toBe(1);
    expect(u3._trackRow).toBe(1);

    // Group A occupies contiguous rows 2 and 3 exclusively during [7.8, 9.8]
    const groupRows = new Set([
      g1._trackRow,
      g2._trackRow,
      g3._trackRow
    ]);
    expect(groupRows.has(1)).toBe(false);
    expect(Math.min(...groupRows)).toBe(2);
  });
});
