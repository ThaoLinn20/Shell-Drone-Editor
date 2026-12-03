import { CLOUD_PRESETS_CONFIG } from '../config/cloudPresets.js';

function resolveRelativeUrl(baseUrl, targetUrl) {
  if (!targetUrl || typeof targetUrl !== 'string') {
    return null;
  }
  if (/^https?:\/\//i.test(targetUrl) || targetUrl.startsWith('data:')) {
    return targetUrl;
  }
  try {
    return new URL(
      targetUrl,
      baseUrl
    ).toString();
  } catch (err) {
    return targetUrl;
  }
}

function getStorage() {
  if (typeof localStorage !== 'undefined' && localStorage) {
    return localStorage;
  }
  return null;
}

/**
 * Service for fetching, caching, and hydrating online firework preset catalogs
 * from free static CDNs such as GitHub + jsDelivr or Cloudflare R2.
 */
export class CloudPresetService {
  constructor(config = CLOUD_PRESETS_CONFIG) {
    this.config = config;
    this.memoryCatalog = null;
    this.memoryFetchedAt = 0;
    this.compositionCache = new Map();
  }

  getManifestUrl() {
    const storage = getStorage();
    if (storage && typeof storage.getItem === 'function') {
      const custom = storage.getItem(this.config.customUrlStorageKey);
      if (custom && custom.trim()) {
        return custom.trim();
      }
    }
    return this.config.manifestUrl;
  }

  readLocalCache() {
    const storage = getStorage();
    if (!storage || typeof storage.getItem !== 'function') {
      return null;
    }
    try {
      const raw = storage.getItem(this.config.cacheStorageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.presets)) {
        return null;
      }
      return parsed;
    } catch (err) {
      return null;
    }
  }

  writeLocalCache(presets) {
    const storage = getStorage();
    if (!storage || typeof storage.setItem !== 'function') {
      return;
    }
    try {
      storage.setItem(
        this.config.cacheStorageKey,
        JSON.stringify({
          fetchedAt: Date.now(),
          presets
        })
      );
    } catch (err) {
      // Ignore storage quota errors
    }
  }

  normalizeCatalogItems(rawData, manifestUrl) {
    const list = Array.isArray(rawData)
      ? rawData
      : (Array.isArray(rawData?.presets) ? rawData.presets : []);

    const mediaBase = (rawData && typeof rawData.mediaBaseUrl === 'string' && rawData.mediaBaseUrl)
      ? resolveRelativeUrl(manifestUrl, rawData.mediaBaseUrl)
      : manifestUrl;

    const normalized = [];
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      if (!item || typeof item !== 'object') continue;
      const slug = item.slug || item.id;
      if (!slug) continue;

      const bannerUrl = resolveRelativeUrl(
        mediaBase,
        item.bannerUrl || item.thumbnailUrl || item.thumb
      );
      const videoUrl = resolveRelativeUrl(
        mediaBase,
        item.videoUrl || item.previewUrl || item.video
      );
      const jsonUrl = resolveRelativeUrl(
        manifestUrl,
        item.jsonUrl || item.compositionUrl || item.url
      );

      normalized.push({
        id: String(slug),
        slug: String(slug),
        name: item.name || String(slug),
        category: item.category || 'preset',
        tags: Array.isArray(item.tags) ? item.tags : [],
        summary: item.summary || '',
        author: item.author || '',
        version: item.version || '1.0.0',
        composition: item.composition && typeof item.composition === 'object'
          ? item.composition
          : null,
        bannerUrl,
        videoUrl,
        jsonUrl,
        hasBanner: Boolean(bannerUrl),
        hasVideo: Boolean(videoUrl),
        isBuiltin: false,
        isCustom: false,
        isCloud: true,
        isOverridden: false,
        updatedAt: item.updatedAt || null
      });
    }

    return normalized;
  }

  async fetchJsonWithTimeout(url) {
    if (typeof fetch !== 'function') {
      throw new Error('Fetch API is not available');
    }
    const controller = typeof AbortController !== 'undefined'
      ? new AbortController()
      : null;
    const timeoutId = controller
      ? setTimeout(
        () => controller.abort(),
        this.config.fetchTimeoutMs
      )
      : null;

    try {
      const res = await fetch(
        url,
        controller ? { signal: controller.signal } : undefined
      );
      if (!res || !res.ok) {
        throw new Error(`HTTP ${res?.status || 'error'} while fetching ${url}`);
      }
      return await res.json();
    } finally {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
    }
  }

  /**
   * Fetch online preset catalog with memory/localStorage cache and offline fallback.
   * @param {object} [options]
   * @param {boolean} [options.forceRefresh]
   * @returns {Promise<{ presets: Array<object>, fromCache: boolean, offline: boolean, error: string|null }>}
   */
  async fetchCatalog(options = {}) {
    const forceRefresh = Boolean(options.forceRefresh);
    const now = Date.now();

    if (
      !forceRefresh &&
      Array.isArray(this.memoryCatalog) &&
      (now - this.memoryFetchedAt) < this.config.cacheMaxAgeMs
    ) {
      return {
        presets: this.memoryCatalog,
        fromCache: true,
        offline: false,
        error: null
      };
    }

    const cached = !forceRefresh ? this.readLocalCache() : null;
    if (
      cached &&
      (now - (cached.fetchedAt || 0)) < this.config.cacheMaxAgeMs
    ) {
      this.memoryCatalog = cached.presets;
      this.memoryFetchedAt = cached.fetchedAt || now;
      return {
        presets: cached.presets,
        fromCache: true,
        offline: false,
        error: null
      };
    }

    const manifestUrl = this.getManifestUrl();
    const requestUrl = forceRefresh
      ? `${manifestUrl}${manifestUrl.includes('?') ? '&' : '?'}t=${now}`
      : manifestUrl;

    try {
      const rawData = await this.fetchJsonWithTimeout(requestUrl);
      const presets = this.normalizeCatalogItems(
        rawData,
        manifestUrl
      );
      this.memoryCatalog = presets;
      this.memoryFetchedAt = now;
      this.writeLocalCache(presets);
      return {
        presets,
        fromCache: false,
        offline: false,
        error: null
      };
    } catch (err) {
      const fallback = this.readLocalCache();
      if (fallback && fallback.presets.length > 0) {
        this.memoryCatalog = fallback.presets;
        this.memoryFetchedAt = fallback.fetchedAt || now;
        return {
          presets: fallback.presets,
          fromCache: true,
          offline: true,
          error: err?.message || 'Network error'
        };
      }
      return {
        presets: [],
        fromCache: false,
        offline: true,
        error: err?.message || 'Network error'
      };
    }
  }

  /**
   * Ensure a cloud preset has a hydrated `composition` object before Apply or Save.
   * @param {object} preset
   * @returns {Promise<object>}
   */
  async resolvePresetComposition(preset) {
    if (!preset) {
      throw new Error('Preset is required');
    }
    if (preset.composition && typeof preset.composition === 'object') {
      return preset;
    }

    const cacheKey = preset.id || preset.slug || preset.jsonUrl;
    if (cacheKey && this.compositionCache.has(cacheKey)) {
      return {
        ...preset,
        composition: this.compositionCache.get(cacheKey)
      };
    }

    if (!preset.jsonUrl) {
      return preset;
    }

    const raw = await this.fetchJsonWithTimeout(preset.jsonUrl);
    const composition = (raw && raw.composition && typeof raw.composition === 'object')
      ? raw.composition
      : (raw && typeof raw === 'object' ? raw : null);

    if (!composition) {
      throw new Error('Invalid cloud preset composition JSON');
    }

    if (cacheKey) {
      this.compositionCache.set(
        cacheKey,
        composition
      );
    }

    return {
      ...preset,
      composition
    };
  }
}

export const cloudPresetService = new CloudPresetService();
