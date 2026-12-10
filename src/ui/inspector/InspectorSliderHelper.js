/**
 * Creates a unified Property Inspector slider control matching the canonical style:
 * - Header row (`inspector-slider-header`) with label on the left and editable pill badge on the right
 * - Full-width dark range slider (`inspector-slider`) underneath
 *
 * @param {object} options
 * @returns {{
 *   wrapper: HTMLElement,
 *   header: HTMLElement,
 *   labelEl: HTMLElement,
 *   valueBadge: HTMLInputElement,
 *   slider: HTMLInputElement,
 *   setValue: (val: number) => void
 * }}
 */
export function createInspectorSlider(options = {}) {
  const {
    label = '',
    value = 0,
    min = 0,
    max = 100,
    step = 1,
    hardMin,
    hardMax = Infinity,
    defaultValue = 0,
    formatValue = (v) => String(Number(v).toFixed(1)),
    isPercent = false,
    sliderClass = '',
    badgeClass = '',
    fieldName = '',
    onPointerDown = null,
    onInput = null,
    onChange = null
  } = options;

  const minNum = parseFloat(min);
  const maxNum = parseFloat(max);
  const safeMin = Number.isFinite(minNum) ? minNum : 0;
  const safeMax = Number.isFinite(maxNum) ? maxNum : 100;
  const safeHardMin = hardMin !== undefined
    ? Number(hardMin)
    : (safeMin >= 0 ? 0 : -Infinity);
  const safeHardMax = Number.isFinite(Number(hardMax)) ? Number(hardMax) : Infinity;

  let currentVal = Number.isFinite(Number(value)) ? Number(value) : defaultValue;
  let previousValidVal = currentVal;

  const wrapper = document.createElement('div');
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = 'column';
  wrapper.style.gap = '4px';

  const header = document.createElement('div');
  header.className = 'inspector-slider-header';

  const labelEl = document.createElement('label');
  labelEl.className = 'inspector-label';
  labelEl.textContent = label;
  header.appendChild(labelEl);

  const valueBadge = document.createElement('input');
  valueBadge.type = 'text';
  valueBadge.className = badgeClass
    ? `inspector-slider-value inspector-slider-input ${badgeClass}`
    : 'inspector-slider-value inspector-slider-input';
  if (fieldName) {
    valueBadge.dataset.fieldName = fieldName;
  }
  valueBadge.spellcheck = false;
  valueBadge.autocomplete = 'off';

  const initialText = formatValue(currentVal);
  valueBadge.value = initialText;
  valueBadge.textContent = initialText;
  header.appendChild(valueBadge);

  wrapper.appendChild(header);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = sliderClass
    ? `inspector-slider ${sliderClass}`
    : 'inspector-slider';
  if (fieldName) {
    slider.dataset.fieldName = fieldName;
  }
  slider.min = String(min);
  slider.max = String(max);
  slider.step = String(step);
  slider.value = String(Math.max(safeMin, Math.min(safeMax, currentVal)));
  wrapper.appendChild(slider);

  const syncVisuals = (val) => {
    currentVal = val;
    previousValidVal = val;
    const formatted = formatValue(val);
    valueBadge.value = formatted;
    valueBadge.textContent = formatted;
    slider.value = String(Math.max(safeMin, Math.min(safeMax, val)));
  };

  slider.addEventListener('pointerdown', () => {
    if (typeof onPointerDown === 'function') {
      onPointerDown();
    }
  });

  slider.addEventListener('input', (e) => {
    const raw = parseFloat(e.target.value);
    const liveVal = Number.isFinite(raw) ? raw : defaultValue;
    currentVal = liveVal;
    previousValidVal = liveVal;
    const formatted = formatValue(liveVal);
    valueBadge.value = formatted;
    valueBadge.textContent = formatted;
    if (typeof onInput === 'function') {
      onInput(liveVal);
    }
  });

  slider.addEventListener('change', (e) => {
    const raw = parseFloat(e.target.value);
    const finalVal = Number.isFinite(raw) ? raw : defaultValue;
    currentVal = finalVal;
    previousValidVal = finalVal;
    const formatted = formatValue(finalVal);
    valueBadge.value = formatted;
    valueBadge.textContent = formatted;
    if (typeof onChange === 'function') {
      onChange(finalVal);
    }
  });

  valueBadge.addEventListener('focus', () => {
    if (typeof onPointerDown === 'function') {
      onPointerDown();
    }
    previousValidVal = currentVal;
    let rawText = String(valueBadge.value || valueBadge.textContent || '').trim();
    if (/[xXsS%]$/.test(rawText)) {
      rawText = rawText.slice(0, -1).trim();
    }
    valueBadge.value = rawText;
    valueBadge.textContent = rawText;
    if (typeof valueBadge.select === 'function') {
      valueBadge.select();
    }
  });

  const commitBadgeInput = () => {
    let raw = String(valueBadge.value || valueBadge.textContent || '').trim();
    const hadPercent = raw.endsWith('%');
    if (/[xXsS%]$/.test(raw)) {
      raw = raw.slice(0, -1).trim();
    }
    raw = raw.replace(',', '.');
    let parsed = parseFloat(raw);
    if (!Number.isFinite(parsed)) {
      syncVisuals(previousValidVal);
      return;
    }
    if (isPercent && (hadPercent || parsed > 1)) {
      parsed = parsed / 100;
    }
    const clamped = Math.max(
      safeHardMin,
      Math.min(safeHardMax, parseFloat(parsed.toFixed(4)))
    );
    syncVisuals(clamped);
    if (typeof onChange === 'function') {
      onChange(clamped);
    } else if (typeof onInput === 'function') {
      onInput(clamped);
    }
  };

  valueBadge.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      if (typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      commitBadgeInput();
      if (typeof valueBadge.blur === 'function') {
        valueBadge.blur();
      }
    } else if (e.key === 'Escape') {
      if (typeof e.preventDefault === 'function') {
        e.preventDefault();
      }
      syncVisuals(previousValidVal);
      if (typeof valueBadge.blur === 'function') {
        valueBadge.blur();
      }
    }
  });

  valueBadge.addEventListener('blur', () => {
    commitBadgeInput();
  });

  return {
    wrapper,
    header,
    labelEl,
    valueBadge,
    slider,
    setValue: syncVisuals
  };
}
