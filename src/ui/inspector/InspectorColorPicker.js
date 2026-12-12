import { t } from '../../config/lang/i18n.js';
import { CANONICAL_COLOR_PALETTE } from '../../config/editor.js';

export const RANDOM_COLOR_GRADIENT =
  'conic-gradient(from 0deg, #ff3b30, #ffd700, #34c759, #00e5ff, #af52de, #ff2d55, #ff3b30)';

function resolveI18nLabel(key, fallback) {
  const val = t(key);
  return val && val !== key ? val : fallback;
}

/**
 * Normalize a hex color string to lowercase 6-digit #rrggbb (strips trailing alpha if 8-digit).
 * @param {string} raw
 * @returns {string}
 */
export function normalizeHex6(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const clean = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{8}$/.test(clean)) {
    return clean.slice(0, 7);
  }
  if (/^#[0-9a-f]{6}$/.test(clean)) {
    return clean;
  }
  if (/^#[0-9a-f]{3}$/.test(clean)) {
    return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`;
  }
  return clean;
}

/**
 * Match a color value (legacy named key or hex) against the canonical palette.
 * @param {string|null|undefined} value
 * @param {Array<{ key: string, hex: string }>} [palette]
 * @returns {{ key: string, hex: string } | null}
 */
export function resolveCanonicalPaletteEntry(
  value,
  palette = CANONICAL_COLOR_PALETTE
) {
  if (!value || typeof value !== 'string') {
    return null;
  }
  const lowered = value.trim().toLowerCase();
  const hex6 = normalizeHex6(lowered);
  return palette.find(
    (entry) => entry.key.toLowerCase() === lowered || normalizeHex6(entry.hex) === hex6
  ) || null;
}

/**
 * Create the single unified Property Inspector color swatch row:
 * - Optional rainbow Random circle (`allowRandom: true`)
 * - Canonical pyrotechnic preset swatch circles (`CANONICAL_COLOR_PALETTE`)
 * - Circular `+` custom color picker (fills with custom hex when active)
 *
 * @param {object} options
 * @returns {{ container: HTMLElement, randomBadge: HTMLElement|null, customSwatch: HTMLElement, customInput: HTMLInputElement }}
 */
export function createInspectorColorPicker(options = {}) {
  const {
    value = undefined,
    palette = CANONICAL_COLOR_PALETTE,
    valueMode = 'hex',
    allowRandom = false,
    randomValue = undefined,
    randomTitle = '',
    isMixed = false,
    fallbackCustomHex = '#ffffff',
    onBeforeChange = null,
    onChange = null,
    onCommit = null
  } = options;

  const container = document.createElement('div');
  container.className = 'color-badge-container';

  const currentVal = isMixed ? undefined : value;
  const isRandomVal =
    currentVal === undefined ||
    currentVal === null ||
    currentVal === '' ||
    (randomValue !== undefined && currentVal === randomValue) ||
    String(currentVal).toLowerCase() === 'random';

  const matchedEntry = isRandomVal
    ? null
    : resolveCanonicalPaletteEntry(currentVal, palette);

  const isRandomActive = !isMixed && allowRandom && isRandomVal;
  const isCustomActive = !isMixed && !isRandomVal && !matchedEntry;

  // 1. Optional Random circle (conic rainbow)
  let randomBadge = null;
  if (allowRandom) {
    randomBadge = document.createElement('div');
    randomBadge.className = `color-badge color-badge-random ${isRandomActive ? 'active' : ''}`.trim();
    randomBadge.dataset.color = 'random';
    randomBadge.style.background = RANDOM_COLOR_GRADIENT;
    const rndLabel = randomTitle || resolveI18nLabel('editor.inspector.colors.random', 'Random');
    randomBadge.title = rndLabel;
    if (typeof randomBadge.setAttribute === 'function') {
      randomBadge.setAttribute('aria-label', rndLabel);
    }

    randomBadge.addEventListener('click', () => {
      if (typeof onBeforeChange === 'function') {
        onBeforeChange();
      }
      if (typeof onChange === 'function') {
        onChange(randomValue, { isLive: false });
      }
      if (typeof onCommit === 'function') {
        onCommit(randomValue);
      }
    });
    container.appendChild(randomBadge);
  }

  // 2. Canonical preset swatches
  palette.forEach((entry) => {
    const isActive = !isMixed && Boolean(matchedEntry) && matchedEntry.key === entry.key;
    const badge = document.createElement('div');
    badge.className = `color-badge ${isActive ? 'active' : ''}`.trim();
    badge.dataset.color = entry.key;
    badge.style.backgroundColor = entry.hex;
    const colorTitle = resolveI18nLabel(`editor.inspector.colors.${entry.key}`, entry.key);
    badge.title = colorTitle;
    if (typeof badge.setAttribute === 'function') {
      badge.setAttribute('aria-label', colorTitle);
    }

    badge.addEventListener('click', () => {
      const emitVal = valueMode === 'keyOrHex' ? entry.key : entry.hex;
      if (typeof onBeforeChange === 'function') {
        onBeforeChange();
      }
      if (typeof onChange === 'function') {
        onChange(emitVal, { isLive: false });
      }
      if (typeof onCommit === 'function') {
        onCommit(emitVal);
      }
    });
    container.appendChild(badge);
  });

  // 3. Inline circular custom color picker (+)
  let initialHex = normalizeHex6(fallbackCustomHex) || '#ffffff';
  if (matchedEntry) {
    initialHex = normalizeHex6(matchedEntry.hex);
  } else if (!isRandomVal && typeof currentVal === 'string') {
    const normalized = normalizeHex6(currentVal);
    if (/^#[0-9a-f]{6}$/.test(normalized)) {
      initialHex = normalized;
    }
  }

  const customLabel = resolveI18nLabel('editor.inspector.fields.customColor', 'Custom Color');
  const customSwatch = document.createElement('span');
  customSwatch.className = `color-badge color-badge-custom ${isCustomActive ? 'active' : ''}`.trim();
  customSwatch.dataset.color = 'custom';
  customSwatch.title = customLabel;
  customSwatch.style.position = 'relative';
  customSwatch.style.display = 'inline-flex';
  customSwatch.style.alignItems = 'center';
  customSwatch.style.justifyContent = 'center';
  customSwatch.style.overflow = 'hidden';

  if (isCustomActive) {
    customSwatch.style.backgroundColor = initialHex;
  } else {
    customSwatch.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
    customSwatch.style.border = '1.5px dashed rgba(255, 255, 255, 0.45)';
    customSwatch.innerHTML =
      '<svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="rgba(255,255,255,0.75)" stroke-width="1.5" stroke-linecap="round" style="pointer-events:none;"><line x1="5" y1="1.5" x2="5" y2="8.5"/><line x1="1.5" y1="5" x2="8.5" y2="5"/></svg>';
  }

  const customInput = document.createElement('input');
  customInput.type = 'color';
  customInput.className = 'color-custom-swatch-input';
  customInput.value = initialHex;
  customInput.title = customLabel;
  if (typeof customInput.setAttribute === 'function') {
    customInput.setAttribute('aria-label', customLabel);
  }
  customInput.style.position = 'absolute';
  customInput.style.inset = '0';
  customInput.style.width = '100%';
  customInput.style.height = '100%';
  customInput.style.padding = '0';
  customInput.style.margin = '0';
  customInput.style.border = 'none';
  customInput.style.opacity = '0';
  customInput.style.cursor = 'pointer';

  let beforeChangeSent = false;
  const triggerBeforeChangeOnce = () => {
    if (!beforeChangeSent) {
      beforeChangeSent = true;
      if (typeof onBeforeChange === 'function') {
        onBeforeChange();
      }
    }
  };

  customInput.addEventListener('focus', () => {
    triggerBeforeChangeOnce();
  });

  customInput.addEventListener('input', (e) => {
    const hex = normalizeHex6(e.target.value) || '#ffffff';
    customSwatch.style.backgroundColor = hex;
    customSwatch.style.border = '2px solid #ffffff';
    triggerBeforeChangeOnce();
    if (typeof onChange === 'function') {
      onChange(hex, { isLive: true });
    }
  });

  customInput.addEventListener('change', (e) => {
    const hex = normalizeHex6(e?.target?.value || customInput.value) || '#ffffff';
    triggerBeforeChangeOnce();
    beforeChangeSent = false;
    if (typeof onChange === 'function') {
      onChange(hex, { isLive: false });
    }
    if (typeof onCommit === 'function') {
      onCommit(hex);
    }
  });

  customSwatch.appendChild(customInput);
  container.appendChild(customSwatch);

  return {
    container,
    randomBadge,
    customSwatch,
    customInput
  };
}
