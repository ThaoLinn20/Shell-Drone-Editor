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
import { CloudPresetService } from '../../src/core/CloudPresetService.js';
import { PresetRegistry } from '../../src/core/PresetRegistry.js';

describe('CloudPresetService and Online Preset Integration', () => {
  beforeEach(() => {
    const store = new Map();
    vi.stubGlobal('localStorage', {
      getItem: vi.fn((k) => store.get(k) ?? null),
      setItem: vi.fn((k, v) => store.set(k, String(v))),
      removeItem: vi.fn((k) => store.delete(k))
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches catalog, resolves relative media/json URLs, and caches locally', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        version: '1.0.0',
        mediaBaseUrl: 'https://cdn.example.com/media/',
        presets: [
          {
            id: 'cloud_willow_1',
            name: 'Cloud Willow',
            tags: ['willow', 'gold'],
            bannerUrl: 'thumbs/willow.jpg',
            videoUrl: 'videos/willow.webm',
            jsonUrl: 'presets/willow.json'
          }
        ]
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudPresetService({
      manifestUrl: 'https://cdn.example.com/catalog.json',
      customUrlStorageKey: 'custom_url',
      cacheStorageKey: 'cache_key',
      fetchTimeoutMs: 5000,
      cacheMaxAgeMs: 60000,
      pageSize: 36
    });

    const res = await service.fetchCatalog();
    expect(res.offline).toBe(false);
    expect(res.presets.length).toBe(1);
    expect(res.presets[0]).toMatchObject({
      id: 'cloud_willow_1',
      name: 'Cloud Willow',
      isCloud: true,
      bannerUrl: 'https://cdn.example.com/media/thumbs/willow.jpg',
      videoUrl: 'https://cdn.example.com/media/videos/willow.webm',
      jsonUrl: 'https://cdn.example.com/presets/willow.json'
    });

    // Second call serves from memory cache without extra fetch
    const res2 = await service.fetchCatalog();
    expect(res2.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('falls back to cached presets when network fails', async () => {
    localStorage.setItem(
      'cache_key',
      JSON.stringify({
        fetchedAt: 1, // expired cache triggers network fetch first
        presets: [
          { id: 'cached_p1', name: 'Cached Firework', isCloud: true }
        ]
      })
    );

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));

    const service = new CloudPresetService({
      manifestUrl: 'https://cdn.example.com/catalog.json',
      customUrlStorageKey: 'custom_url',
      cacheStorageKey: 'cache_key',
      fetchTimeoutMs: 5000,
      cacheMaxAgeMs: 60000,
      pageSize: 36
    });

    const res = await service.fetchCatalog({ forceRefresh: true });
    expect(res.offline).toBe(true);
    expect(res.fromCache).toBe(true);
    expect(res.presets.length).toBe(1);
    expect(res.presets[0].id).toBe('cached_p1');
  });

  it('lazy-loads preset composition JSON on resolvePresetComposition and caches it', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        composition: {
          shapeType: 'heart',
          dynamicsType: 'standard',
          color: '#ff2d55'
        }
      })
    });
    vi.stubGlobal('fetch', fetchMock);

    const service = new CloudPresetService({
      manifestUrl: 'https://cdn.example.com/catalog.json',
      customUrlStorageKey: 'custom_url',
      cacheStorageKey: 'cache_key',
      fetchTimeoutMs: 5000,
      cacheMaxAgeMs: 60000,
      pageSize: 36
    });

    const cloudPreset = {
      id: 'cloud_heart',
      name: 'Cloud Heart',
      isCloud: true,
      jsonUrl: 'https://cdn.example.com/presets/heart.json'
    };

    const hydrated = await service.resolvePresetComposition(cloudPreset);
    expect(hydrated.composition).toEqual({
      shapeType: 'heart',
      dynamicsType: 'standard',
      color: '#ff2d55'
    });

    // Second resolve uses compositionCache
    const hydratedAgain = await service.resolvePresetComposition(cloudPreset);
    expect(hydratedAgain.composition.shapeType).toBe('heart');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('merges cloud presets into PresetRegistry without duplicating local presets', () => {
    const registry = new PresetRegistry();
    registry.customPresets = [
      { id: 'my_local', slug: 'my_local', name: 'My Local', composition: {} }
    ];
    registry.cloudPresets = [
      { id: 'my_local', slug: 'my_local', name: 'Duplicate Cloud', isCloud: true },
      { id: 'cloud_unique', slug: 'cloud_unique', name: 'Cloud Unique', isCloud: true }
    ];
    registry.rebuildMergedList();

    const all = registry.getAllPresets();
    expect(all.some((p) => p.id === 'cloud_unique' && p.isCloud)).toBe(true);
    const localMatch = all.find((p) => p.id === 'my_local');
    expect(localMatch.isCustom).toBe(true);
    expect(localMatch.isCloud).toBe(false);
  });

  it('provides online preset translations in all 4 languages without parentheses', () => {
    const dicts = [
      { name: 'en', dict: en },
      { name: 'vi', dict: viDict },
      { name: 'zh', dict: zh },
      { name: 'ja', dict: ja }
    ];

    for (const { name, dict } of dicts) {
      const hub = dict.editor.presetHub;
      expect(hub.sources.cloud, `Missing sources.cloud in ${name}`).toBeDefined();
      for (const key of ['cloudBadge', 'refreshCloud', 'loadingCloud', 'cloudOffline', 'retry', 'loadMore', 'saveLocal', 'savedLocal']) {
        expect(hub[key], `Missing presetHub.${key} in ${name}`).toBeDefined();
        expect(hub[key]).not.toContain('(');
        expect(hub[key]).not.toContain(')');
      }
    }
  });
});
