import { t } from '../../config/lang/i18n.js';
import { editorConfig } from '../../config/editor.js';

/**
 * Resolve a localized tooltip description for an inspector field or effect key.
 * Returns null when no tooltip text is defined.
 */
export function resolveInspectorTooltip(tooltipKey) {
  if (!tooltipKey) {
    return null;
  }
  const fullKey = `editor.inspector.tooltips.${tooltipKey}`;
  const text = t(fullKey);
  if (!text || text === fullKey) {
    return null;
  }
  return text;
}

/**
 * Lightweight delegated text-only tooltip for PropertyInspector labels and chips.
 * Mounts a single fixed DOM node on document.body to avoid overflow clipping.
 */
export class InspectorTooltip {
  constructor() {
    this.tooltipEl = null;
    this.container = null;
    this.activeTarget = null;
    this.hoverTimer = null;
    this.isVisible = false;

    this._onMouseOver = this._handleMouseOver.bind(this);
    this._onMouseOut = this._handleMouseOut.bind(this);
    this._onDismiss = this.hide.bind(this);
  }

  attach(container) {
    if (!container || typeof container.addEventListener !== 'function') {
      return;
    }
    this.detach();
    this.container = container;
    container.addEventListener('mouseover', this._onMouseOver);
    container.addEventListener('mouseout', this._onMouseOut);
    container.addEventListener('mousedown', this._onDismiss);
    container.addEventListener('scroll', this._onDismiss, true);
  }

  detach() {
    this.hide();
    if (this.container && typeof this.container.removeEventListener === 'function') {
      this.container.removeEventListener('mouseover', this._onMouseOver);
      this.container.removeEventListener('mouseout', this._onMouseOut);
      this.container.removeEventListener('mousedown', this._onDismiss);
      this.container.removeEventListener('scroll', this._onDismiss, true);
    }
    this.container = null;
  }

  destroy() {
    this.detach();
    if (this.tooltipEl && this.tooltipEl.parentNode) {
      this.tooltipEl.parentNode.removeChild(this.tooltipEl);
    }
    this.tooltipEl = null;
  }

  _ensureElement() {
    if (this.tooltipEl) {
      return this.tooltipEl;
    }
    if (typeof document === 'undefined' || !document.body) {
      return null;
    }
    const el = document.createElement('div');
    el.className = 'inspector-tooltip';
    if (typeof el.setAttribute === 'function') {
      el.setAttribute('role', 'tooltip');
      el.setAttribute('aria-hidden', 'true');
    }
    document.body.appendChild(el);
    this.tooltipEl = el;
    return el;
  }

  _findTooltipTarget(node) {
    if (!node) {
      return null;
    }
    if (typeof node.closest === 'function') {
      return node.closest('[data-tooltip-key]');
    }
    let current = node;
    while (current) {
      if (current.dataset && current.dataset.tooltipKey) {
        return current;
      }
      current = current.parentElement || current.parentNode || null;
    }
    return null;
  }

  _handleMouseOver(e) {
    const target = this._findTooltipTarget(e?.target);
    if (!target) {
      return;
    }
    if (target === this.activeTarget) {
      return;
    }

    const tooltipKey = target.dataset ? target.dataset.tooltipKey : null;
    const text = resolveInspectorTooltip(tooltipKey);
    if (!text) {
      return;
    }

    this._clearTimer();
    this.activeTarget = target;

    const delayMs = editorConfig.inspector?.tooltipHoverDelayMs ?? 280;
    if (this.isVisible) {
      this._showNow(target, text);
      return;
    }

    this.hoverTimer = setTimeout(() => {
      this.hoverTimer = null;
      if (this.activeTarget === target) {
        this._showNow(target, text);
      }
    }, delayMs);
  }

  _handleMouseOut(e) {
    if (!this.activeTarget) {
      return;
    }
    const related = this._findTooltipTarget(e?.relatedTarget);
    if (related === this.activeTarget) {
      return;
    }
    this.hide();
  }

  _showNow(target, text) {
    const el = this._ensureElement();
    if (!el) {
      return;
    }

    el.textContent = text;
    this._positionTooltip(el, target);
    this.isVisible = true;
    if (el.classList && typeof el.classList.add === 'function') {
      el.classList.add('visible');
    } else {
      el.className = 'inspector-tooltip visible';
    }
    if (typeof el.setAttribute === 'function') {
      el.setAttribute('aria-hidden', 'false');
    }
  }

  _positionTooltip(el, target) {
    if (
      typeof target.getBoundingClientRect !== 'function'
      || typeof window === 'undefined'
    ) {
      return;
    }

    const rect = target.getBoundingClientRect();
    const offset = editorConfig.inspector?.tooltipOffsetPx ?? 10;
    const viewportW = window.innerWidth || 1280;
    const viewportH = window.innerHeight || 720;
    const margin = 8;

    const tipRect = typeof el.getBoundingClientRect === 'function'
      ? el.getBoundingClientRect()
      : { width: 220, height: 40 };
    const tipW = tipRect.width || 220;
    const tipH = tipRect.height || 40;

    // Prefer placing to the left of the inspector label so inputs stay unobstructed
    let left = rect.left - tipW - offset;
    let top = rect.top + (rect.height - tipH) / 2;

    if (left < margin) {
      // Fallback above the label if there is no room on the left
      left = Math.min(viewportW - tipW - margin, Math.max(margin, rect.left));
      top = rect.top - tipH - offset;
      if (top < margin) {
        top = rect.bottom + offset;
      }
    }

    top = Math.min(viewportH - tipH - margin, Math.max(margin, top));
    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  }

  _clearTimer() {
    if (this.hoverTimer !== null) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
    }
  }

  hide() {
    this._clearTimer();
    this.activeTarget = null;
    this.isVisible = false;
    if (!this.tooltipEl) {
      return;
    }
    if (this.tooltipEl.classList && typeof this.tooltipEl.classList.remove === 'function') {
      this.tooltipEl.classList.remove('visible');
    } else {
      this.tooltipEl.className = 'inspector-tooltip';
    }
    if (typeof this.tooltipEl.setAttribute === 'function') {
      this.tooltipEl.setAttribute('aria-hidden', 'true');
    }
  }
}
