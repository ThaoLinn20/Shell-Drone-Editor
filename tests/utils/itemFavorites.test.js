import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getStarredKeys,
  getStarredSet,
  isItemStarred,
  toggleItemStar,
  clearStarredItems,
  sortWithStarredFirst
} from '../../src/utils/itemFavorites.js';

describe('itemFavorites', () => {
  let store;

  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key) => (store.has(key) ? store.get(key) : null),
      setItem: (key, val) => store.set(key, String(val))
    });
  });

  it('persists starred keys separately per namespace and toggles cleanly', () => {
    expect(isItemStarred('preset', 'willow')).toBe(false);
    expect(toggleItemStar('preset', 'willow')).toBe(true);
    expect(isItemStarred('preset', 'willow')).toBe(true);
    expect(isItemStarred('activeEffect', 'willow')).toBe(false);

    expect(toggleItemStar('activeEffect', 'strobe')).toBe(true);
    expect(getStarredKeys('preset')).toEqual(['willow']);
    expect(getStarredKeys('activeEffect')).toEqual(['strobe']);

    // Unpin
    expect(toggleItemStar('preset', 'willow')).toBe(false);
    expect(isItemStarred('preset', 'willow')).toBe(false);
    expect(getStarredSet('preset').size).toBe(0);

    clearStarredItems('activeEffect');
    expect(getStarredKeys('activeEffect')).toEqual([]);
  });

  it('sortWithStarredFirst puts pinnedFirstKeys, then starred items, then remaining order', () => {
    toggleItemStar('preset', 'willow');
    toggleItemStar('preset', 'kamuro');

    const items = [
      { value: 'random', label: 'Random' },
      { value: 'chrysanthemum', label: 'Chrysanthemum' },
      { value: 'kamuro', label: 'Kamuro' },
      { value: 'peony', label: 'Peony' },
      { value: 'willow', label: 'Willow' }
    ];

    const sorted = sortWithStarredFirst(items, 'preset', {
      pinnedFirstKeys: ['random']
    });

    expect(sorted.map((i) => i.value)).toEqual([
      'random',
      'kamuro',
      'willow',
      'chrysanthemum',
      'peony'
    ]);
  });
});
