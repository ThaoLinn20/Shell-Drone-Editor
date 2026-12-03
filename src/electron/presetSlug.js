/**
 * Convert a preset display name into a clean lowercase snake_case folder slug.
 * Transliterates Vietnamese diacritics (e.g. "Pháo Liễu Vàng" -> "phao_lieu_vang").
 *
 * @param {string} name
 * @param {string} [fallbackSlug='custom_shell']
 * @returns {string}
 */
export function slugifyPresetName(name, fallbackSlug = 'custom_shell') {
  const raw = String(name || '').trim();
  if (!raw) {
    return fallbackSlug;
  }

  const normalized = raw
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/_+/g, '_');

  return normalized || fallbackSlug;
}
