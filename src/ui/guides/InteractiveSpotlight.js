const GUIDE_ACTION_ICONS = {
  prev:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>',
  next:
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>',
  'next-guide':
    '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 17 11 12 6 7"></polyline><polyline points="13 17 18 12 13 7"></polyline></svg>'
};

const SPOTLIGHT_OBSTACLE_SELECTORS = [
  '.property-inspector-panel',
  '.timeline-editor-container',
  '.guide-hub-modal-dialog',
  '.timeline-project-menu',
  '.preset-manager-modal-dialog',
  '.show-library-modal-dialog',
  '.modal-dialog'
];

function normalizeRect(rect) {
  if (!rect) {
    return null;
  }
  const top = Number(rect.top) || 0;
  const left = Number(rect.left) || 0;
  const width = Number(rect.width) || 0;
  const height = Number(rect.height) || 0;
  const right = rect.right !== undefined ? Number(rect.right) : left + width;
  const bottom = rect.bottom !== undefined ? Number(rect.bottom) : top + height;
  return {
    top,
    left,
    right,
    bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top)
  };
}

function getIntersectionArea(a, b) {
  if (!a || !b) {
    return 0;
  }
  const xOverlap = Math.max(
    0,
    Math.min(a.right, b.right) - Math.max(a.left, b.left)
  );
  const yOverlap = Math.max(
    0,
    Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
  );
  return xOverlap * yOverlap;
}

export function computeBestTooltipPosition({
  targetRect,
  anchorRect = null,
  cardWidth = 360,
  cardHeight = 190,
  viewportW = 1280,
  viewportH = 800,
  preferredPlacement = 'auto',
  obstacleRects = []
}) {
  const pad = 10;
  const gap = 16;
  const target = normalizeRect(targetRect);
  const anchor = normalizeRect(anchorRect) || target;
  const maxLeft = Math.max(pad, viewportW - cardWidth - pad);
  const maxTop = Math.max(pad, viewportH - cardHeight - pad);

  const clampLeft = (val) => Math.max(pad, Math.min(maxLeft, val));
  const clampTop = (val) => Math.max(pad, Math.min(maxTop, val));

  const targetCenterX = (target.left + target.right) / 2;
  const targetCenterY = (target.top + target.bottom) / 2;

  const candidates = [];
  const addCandidate = (side, rawLeft, rawTop) => {
    const left = clampLeft(rawLeft);
    const top = clampTop(rawTop);
    candidates.push({
      side,
      left,
      top,
      right: left + cardWidth,
      bottom: top + cardHeight
    });
  };

  const refs = anchor !== target ? [anchor, target] : [target];

  refs.forEach((ref) => {
    // Left of reference
    const leftX = ref.left - cardWidth - gap;
    addCandidate('left', leftX, ref.top);
    addCandidate('left', leftX, targetCenterY - cardHeight / 2);
    addCandidate('left', leftX, ref.bottom - cardHeight);

    // Right of reference
    const rightX = ref.right + gap;
    addCandidate('right', rightX, ref.top);
    addCandidate('right', rightX, targetCenterY - cardHeight / 2);
    addCandidate('right', rightX, ref.bottom - cardHeight);

    // Above reference
    const topY = ref.top - cardHeight - gap;
    addCandidate('top', target.left, topY);
    addCandidate('top', ref.left, topY);
    addCandidate('top', targetCenterX - cardWidth / 2, topY);
    addCandidate('top', ref.right - cardWidth, topY);

    // Below reference
    const bottomY = ref.bottom + gap;
    addCandidate('bottom', target.left, bottomY);
    addCandidate('bottom', ref.left, bottomY);
    addCandidate('bottom', targetCenterX - cardWidth / 2, bottomY);
    addCandidate('bottom', ref.right - cardWidth, bottomY);
  });

  // Keep candidates strictly adjacent to the target/anchor (left, right, top, bottom)
  // so the tooltip never teleports to a distant screen corner.
  const validObstacles = (Array.isArray(obstacleRects) ? obstacleRects : [])
    .map(normalizeRect)
    .filter((r) => r && r.width > 0 && r.height > 0);

  let best = null;
  let bestScore = Infinity;

  candidates.forEach((cand) => {
    const targetOverlap = getIntersectionArea(cand, target);
    let obstacleOverlap = 0;
    validObstacles.forEach((obs) => {
      obstacleOverlap += getIntersectionArea(cand, obs);
    });

    const candCenterX = (cand.left + cand.right) / 2;
    const candCenterY = (cand.top + cand.bottom) / 2;
    const dist = Math.hypot(
      candCenterX - targetCenterX,
      candCenterY - targetCenterY
    );

    const preferredBonus =
      preferredPlacement !== 'auto' &&
      cand.side === preferredPlacement &&
      targetOverlap === 0
        ? -2500
        : 0;

    const score =
      targetOverlap * 100 +
      obstacleOverlap * 6 +
      dist * 2 +
      preferredBonus;

    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  });

  return {
    top: best ? Math.round(best.top) : pad,
    left: best ? Math.round(best.left) : pad
  };
}

export class InteractiveSpotlight {
  constructor() {
    this.highlightBox = null;
    this.tooltipCard = null;
    this.positionRafId = null;
    this.transitionTimerId = null;
    this.currentGetTarget = null;
    this.currentGetTooltipAnchor = null;
    this.currentPlacement = 'auto';
    this.isVisible = false;

    this.boundUpdatePosition = this.updatePosition.bind(this);
  }

  initDOM() {
    this.destroyDOM();

    this.highlightBox = document.createElement('div');
    this.highlightBox.className = 'interactive-spotlight-highlight';
    this.highlightBox.style.position = 'fixed';
    this.highlightBox.style.boxShadow =
      '0 0 16px rgba(0, 229, 255, 0.85), inset 0 0 8px rgba(0, 229, 255, 0.25)';
    this.highlightBox.style.border = '2px solid #00e5ff';
    this.highlightBox.style.borderRadius = '6px';
    this.highlightBox.style.pointerEvents = 'none';
    this.highlightBox.style.transition =
      'top 0.2s ease-out, left 0.2s ease-out, width 0.2s ease-out, height 0.2s ease-out';
    this.highlightBox.style.zIndex = '100015';

    this.tooltipCard = document.createElement('div');
    this.tooltipCard.className = 'interactive-spotlight-tooltip';
    this.tooltipCard.style.position = 'fixed';
    this.tooltipCard.style.width = '360px';
    this.tooltipCard.style.maxWidth = '90vw';
    this.tooltipCard.style.background = 'rgba(13, 20, 28, 0.98)';
    this.tooltipCard.style.backdropFilter = 'blur(10px)';
    this.tooltipCard.style.border = '1px solid rgba(0, 229, 255, 0.45)';
    this.tooltipCard.style.borderRadius = '8px';
    this.tooltipCard.style.boxShadow = '0 10px 30px rgba(0, 0, 0, 0.75)';
    this.tooltipCard.style.padding = '16px';
    this.tooltipCard.style.color = '#f0f4f8';
    this.tooltipCard.style.fontFamily = 'sans-serif';
    this.tooltipCard.style.zIndex = '100020';
    this.tooltipCard.style.boxSizing = 'border-box';
    this.tooltipCard.style.transition = 'top 0.2s ease-out, left 0.2s ease-out';

    document.body.appendChild(this.highlightBox);
    document.body.appendChild(this.tooltipCard);
    this.isVisible = true;
    this.bindResize();
  }

  bindResize() {
    if (typeof window === 'undefined') {
      return;
    }
    window.removeEventListener(
      'resize',
      this.boundUpdatePosition
    );
    window.addEventListener(
      'resize',
      this.boundUpdatePosition
    );
    window.removeEventListener(
      'scroll',
      this.boundUpdatePosition,
      true
    );
    window.addEventListener(
      'scroll',
      this.boundUpdatePosition,
      { capture: true, passive: true }
    );
  }

  unbindResize() {
    if (typeof window === 'undefined') {
      return;
    }
    window.removeEventListener(
      'resize',
      this.boundUpdatePosition
    );
    window.removeEventListener(
      'scroll',
      this.boundUpdatePosition,
      true
    );
  }

  render({
    badge = '',
    title = '',
    desc = '',
    progressText = '',
    skipLabel = 'Skip',
    actions = [],
    onDismiss,
    getTarget,
    getTooltipAnchor = null,
    placement = 'auto',
    dimBackdrop = false
  }) {
    if (!this.tooltipCard || !this.highlightBox) {
      this.initDOM();
    }

    this.highlightBox.style.boxShadow = dimBackdrop
      ? '0 0 0 9999px rgba(0, 0, 0, 0.55), 0 0 16px #00e5ff'
      : '0 0 16px rgba(0, 229, 255, 0.85), inset 0 0 8px rgba(0, 229, 255, 0.25)';

    this.currentGetTarget = getTarget || null;
    this.currentGetTooltipAnchor = getTooltipAnchor || null;
    this.currentPlacement = placement || 'auto';
    this.tooltipCard.innerHTML = '';

    const headerRow = document.createElement('div');
    headerRow.style.display = 'flex';
    headerRow.style.justifyContent = 'space-between';
    headerRow.style.alignItems = 'center';
    headerRow.style.marginBottom = '8px';

    const badgeEl = document.createElement('span');
    badgeEl.textContent = badge;
    badgeEl.style.fontSize = '11px';
    badgeEl.style.color = '#00e5ff';
    badgeEl.style.fontWeight = 'bold';

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '×';
    closeBtn.style.background = 'transparent';
    closeBtn.style.border = 'none';
    closeBtn.style.color = '#94a3b8';
    closeBtn.style.fontSize = '20px';
    closeBtn.style.lineHeight = '1';
    closeBtn.style.cursor = 'pointer';
    closeBtn.style.padding = '0';
    closeBtn.addEventListener('click', () => {
      if (typeof onDismiss === 'function') {
        onDismiss();
      }
    });

    headerRow.appendChild(badgeEl);
    headerRow.appendChild(closeBtn);
    this.tooltipCard.appendChild(headerRow);

    const titleEl = document.createElement('div');
    titleEl.textContent = title;
    titleEl.style.fontSize = '15px';
    titleEl.style.fontWeight = 'bold';
    titleEl.style.color = '#ffffff';
    titleEl.style.marginBottom = '8px';
    this.tooltipCard.appendChild(titleEl);

    const descEl = document.createElement('div');
    descEl.textContent = desc;
    descEl.style.fontSize = '13px';
    descEl.style.lineHeight = '1.5';
    descEl.style.color = '#cbd5e1';
    descEl.style.marginBottom = progressText ? '10px' : '14px';
    this.tooltipCard.appendChild(descEl);

    if (progressText) {
      const progressBox = document.createElement('div');
      progressBox.className = 'interactive-spotlight-progress';
      progressBox.textContent = progressText;
      progressBox.style.fontSize = '12px';
      progressBox.style.fontWeight = '600';
      progressBox.style.background = 'rgba(0, 229, 255, 0.1)';
      progressBox.style.borderLeft = '3px solid #00e5ff';
      progressBox.style.padding = '6px 10px';
      progressBox.style.marginBottom = '14px';
      progressBox.style.color = '#00e5ff';
      progressBox.style.borderRadius = '0 4px 4px 0';
      this.tooltipCard.appendChild(progressBox);
    }

    const footerRow = document.createElement('div');
    footerRow.style.display = 'flex';
    footerRow.style.justifyContent = 'space-between';
    footerRow.style.alignItems = 'center';
    footerRow.style.flexWrap = 'wrap';
    footerRow.style.gap = '8px';

    const skipBtn = document.createElement('button');
    skipBtn.textContent = skipLabel;
    skipBtn.style.background = 'transparent';
    skipBtn.style.border = 'none';
    skipBtn.style.color = '#94a3b8';
    skipBtn.style.fontSize = '12px';
    skipBtn.style.cursor = 'pointer';
    skipBtn.style.padding = '4px 0';
    skipBtn.addEventListener('click', () => {
      if (typeof onDismiss === 'function') {
        onDismiss();
      }
    });
    footerRow.appendChild(skipBtn);

    if (Array.isArray(actions) && actions.length > 0) {
      const actionWrap = document.createElement('div');
      actionWrap.style.display = 'flex';
      actionWrap.style.gap = '8px';
      actionWrap.style.flexWrap = 'wrap';

      actions.forEach((act) => {
        const btn = document.createElement('button');
        const iconSvg = act.icon ? GUIDE_ACTION_ICONS[act.icon] : null;
        btn.style.fontSize = '12px';
        btn.style.border = 'none';
        btn.style.borderRadius = '3px';
        btn.style.cursor = 'pointer';
        btn.style.transition = 'background-color 0.18s ease, color 0.18s ease';

        if (iconSvg) {
          btn.innerHTML = iconSvg;
          btn.title = act.label || '';
          if (typeof btn.setAttribute === 'function') {
            btn.setAttribute('aria-label', act.label || '');
            btn.setAttribute('data-guide-action', act.icon);
          }
          btn.style.display = 'inline-flex';
          btn.style.alignItems = 'center';
          btn.style.justifyContent = 'center';
          btn.style.width = '28px';
          btn.style.height = '28px';
          btn.style.padding = '0';
          btn.style.background = 'transparent';
          btn.style.color = act.variant === 'accent'
            ? '#34d399'
            : (act.primary ? '#00e5ff' : '#cbd5e1');
          const hoverBg = act.variant === 'accent'
            ? 'rgba(52, 211, 153, 0.16)'
            : (act.primary ? 'rgba(0, 229, 255, 0.16)' : 'rgba(255, 255, 255, 0.1)');
          btn.addEventListener('mouseenter', () => {
            btn.style.background = hoverBg;
          });
          btn.addEventListener('mouseleave', () => {
            btn.style.background = 'transparent';
          });
        } else {
          btn.textContent = act.label;
          btn.style.padding = '6px 12px';
          if (act.variant === 'accent') {
            btn.style.background = 'transparent';
            btn.style.color = '#34d399';
            btn.style.fontWeight = 'bold';
          } else if (act.primary) {
            btn.style.background = 'transparent';
            btn.style.color = '#00e5ff';
            btn.style.fontWeight = 'bold';
          } else {
            btn.style.background = 'transparent';
            btn.style.color = '#f0f4f8';
          }
          btn.addEventListener('mouseenter', () => {
            btn.style.background = 'rgba(255, 255, 255, 0.1)';
          });
          btn.addEventListener('mouseleave', () => {
            btn.style.background = 'transparent';
          });
        }

        btn.addEventListener('click', () => {
          if (typeof act.onClick === 'function') {
            act.onClick();
          }
        });
        actionWrap.appendChild(btn);
      });

      footerRow.appendChild(actionWrap);
    }

    this.tooltipCard.appendChild(footerRow);
    this.schedulePositionUpdate({ scrollIntoView: true });
  }

  ensureTargetInView(targetEl) {
    if (!targetEl) {
      return;
    }

    // Do not call scrollIntoView on a massive inner scroll canvas (e.g. tracksArea inside trackContainer),
    // because block:'center' scrolls its parent to the middle and pushes its top above the container.
    let isOversizedCanvas = false;
    if (typeof targetEl.getBoundingClientRect === 'function') {
      const tRect = targetEl.getBoundingClientRect();
      const parent = targetEl.parentElement;
      if (
        parent &&
        typeof parent.getBoundingClientRect === 'function' &&
        (
          (parent.clientHeight > 0 && tRect.height > parent.clientHeight + 8) ||
          (parent.clientWidth > 0 && tRect.width > parent.clientWidth + 8)
        )
      ) {
        isOversizedCanvas = true;
      }
    }

    if (!isOversizedCanvas && typeof targetEl.scrollIntoView === 'function') {
      try {
        targetEl.scrollIntoView({
          block: 'center',
          inline: 'nearest',
          behavior: 'instant'
        });
      } catch (_err) {
        targetEl.scrollIntoView({ block: 'center' });
      }
    }

    // Extra clearance for targets inside Property Inspector so they never hide behind sticky Preview bar
    const inspectorPanel = typeof targetEl.closest === 'function'
      ? targetEl.closest('.property-inspector-panel')
      : null;
    if (
      !inspectorPanel
      || (typeof targetEl.closest === 'function' && targetEl.closest('.inspector-preview-bar'))
      || typeof inspectorPanel.querySelector !== 'function'
      || typeof targetEl.getBoundingClientRect !== 'function'
    ) {
      return;
    }

    const stickyBar = inspectorPanel.querySelector('.inspector-preview-bar');
    if (!stickyBar || typeof stickyBar.getBoundingClientRect !== 'function') {
      return;
    }

    const targetRect = targetEl.getBoundingClientRect();
    const stickyRect = stickyBar.getBoundingClientRect();
    if (
      stickyRect.height > 0
      && targetRect.bottom > stickyRect.top - 12
    ) {
      // Walk up from targetEl to find the scrollable container inside the inspector
      let scrollParent = targetEl.parentElement;
      while (scrollParent && scrollParent !== inspectorPanel.parentElement) {
        if (scrollParent.scrollHeight > scrollParent.clientHeight + 4) {
          const overlap = targetRect.bottom - (stickyRect.top - 16);
          scrollParent.scrollTop += overlap;
          break;
        }
        scrollParent = scrollParent.parentElement;
      }
    }
  }

  pulse() {
    if (this.tooltipCard) {
      this.tooltipCard.style.boxShadow =
        '0 0 24px rgba(0, 229, 255, 0.75), 0 10px 30px rgba(0, 0, 0, 0.7)';
    }
  }

  schedulePositionUpdate({ scrollIntoView = false } = {}) {
    if (scrollIntoView && typeof this.currentGetTarget === 'function') {
      const targetEl = this.currentGetTarget();
      if (targetEl) {
        this.ensureTargetInView(targetEl);
      }
    }
    this.updatePosition();
    if (typeof requestAnimationFrame === 'function') {
      if (this.positionRafId) {
        cancelAnimationFrame(this.positionRafId);
      }
      this.positionRafId = requestAnimationFrame(() => {
        this.updatePosition();
      });
    }
    if (typeof setTimeout === 'function') {
      if (this.transitionTimerId) {
        clearTimeout(this.transitionTimerId);
      }
      this.transitionTimerId = setTimeout(() => {
        this.transitionTimerId = null;
        if (this.isVisible) {
          if (scrollIntoView && typeof this.currentGetTarget === 'function') {
            const targetEl = this.currentGetTarget();
            if (targetEl) {
              this.ensureTargetInView(targetEl);
            }
          }
          this.updatePosition();
        }
      }, 280);
    }
  }

  collectVisibleObstacleRects() {
    if (
      typeof document === 'undefined' ||
      typeof document.querySelectorAll !== 'function'
    ) {
      return [];
    }
    const rects = [];
    const seen = new Set();
    SPOTLIGHT_OBSTACLE_SELECTORS.forEach((selector) => {
      let nodes = [];
      try {
        nodes = document.querySelectorAll(selector);
      } catch (_err) {
        nodes = [];
      }
      nodes.forEach((el) => {
        if (
          !el ||
          seen.has(el) ||
          el === this.tooltipCard ||
          el === this.highlightBox ||
          el.style?.display === 'none' ||
          el.style?.visibility === 'hidden' ||
          typeof el.getBoundingClientRect !== 'function'
        ) {
          return;
        }
        seen.add(el);
        const r = normalizeRect(el.getBoundingClientRect());
        if (r && r.width > 0 && r.height > 0) {
          rects.push(r);
        }
      });
    });
    return rects;
  }

  clipRectToVisibleBounds(targetEl, rect, viewportW, viewportH) {
    let clipped = normalizeRect(rect);
    if (!clipped) {
      return rect;
    }

    let parent = targetEl ? targetEl.parentElement : null;
    while (parent && parent !== document.body && parent !== document.documentElement) {
      if (typeof parent.getBoundingClientRect === 'function') {
        const overflowStyle =
          typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
            ? window.getComputedStyle(parent)
            : parent.style;
        const ovX = overflowStyle?.overflowX || overflowStyle?.overflow || '';
        const ovY = overflowStyle?.overflowY || overflowStyle?.overflow || '';
        const clipsX =
          /auto|scroll|hidden|clip/.test(ovX) ||
          (parent.clientWidth > 0 && parent.scrollWidth > parent.clientWidth + 4);
        const clipsY =
          /auto|scroll|hidden|clip/.test(ovY) ||
          (parent.clientHeight > 0 && parent.scrollHeight > parent.clientHeight + 4);

        if (clipsX || clipsY) {
          const pRect = normalizeRect(parent.getBoundingClientRect());
          if (pRect && pRect.width > 0 && pRect.height > 0) {
            const nextLeft = clipsX ? Math.max(clipped.left, pRect.left) : clipped.left;
            const nextRight = clipsX ? Math.min(clipped.right, pRect.right) : clipped.right;
            const nextTop = clipsY ? Math.max(clipped.top, pRect.top) : clipped.top;
            const nextBottom = clipsY ? Math.min(clipped.bottom, pRect.bottom) : clipped.bottom;
            if (nextRight > nextLeft && nextBottom > nextTop) {
              clipped = {
                top: nextTop,
                left: nextLeft,
                right: nextRight,
                bottom: nextBottom,
                width: nextRight - nextLeft,
                height: nextBottom - nextTop
              };
            }
          }
        }
      }
      parent = parent.parentElement;
    }

    // Finally clamp to viewport bounds so highlight never leaks off-screen
    const vLeft = Math.max(0, clipped.left);
    const vTop = Math.max(0, clipped.top);
    const vRight = Math.min(viewportW, clipped.right);
    const vBottom = Math.min(viewportH, clipped.bottom);
    if (vRight > vLeft && vBottom > vTop) {
      clipped = {
        top: vTop,
        left: vLeft,
        right: vRight,
        bottom: vBottom,
        width: vRight - vLeft,
        height: vBottom - vTop
      };
    }

    return clipped;
  }

  updatePosition() {
    if (
      !this.isVisible ||
      !this.highlightBox ||
      !this.tooltipCard ||
      typeof this.currentGetTarget !== 'function'
    ) {
      return;
    }

    const targetEl = this.currentGetTarget();
    if (!targetEl || typeof targetEl.getBoundingClientRect !== 'function') {
      return;
    }

    const baseRect = targetEl.getBoundingClientRect();
    let rect = {
      top: baseRect.top,
      left: baseRect.left,
      bottom: baseRect.bottom !== undefined ? baseRect.bottom : baseRect.top + baseRect.height,
      right: baseRect.right !== undefined ? baseRect.right : baseRect.left + baseRect.width,
      width: baseRect.width,
      height: baseRect.height
    };

    if (
      targetEl.dataset?.fieldName &&
      typeof document !== 'undefined' &&
      typeof document.querySelector === 'function'
    ) {
      const openMenu = document.querySelector(
        `.custom-select-menu[data-field-name="${targetEl.dataset.fieldName}"]`
      );
      if (
        openMenu &&
        openMenu.style?.display !== 'none' &&
        typeof openMenu.getBoundingClientRect === 'function'
      ) {
        const menuRect = openMenu.getBoundingClientRect();
        if (menuRect && menuRect.width > 0 && menuRect.height > 0) {
          const top = Math.min(rect.top, menuRect.top);
          const left = Math.min(rect.left, menuRect.left);
          const bottom = Math.max(
            rect.bottom,
            menuRect.bottom !== undefined ? menuRect.bottom : menuRect.top + menuRect.height
          );
          const right = Math.max(
            rect.right,
            menuRect.right !== undefined ? menuRect.right : menuRect.left + menuRect.width
          );
          rect = {
            top,
            left,
            bottom,
            right,
            width: right - left,
            height: bottom - top
          };
        }
      }
    }

    const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;

    rect = this.clipRectToVisibleBounds(targetEl, rect, viewportW, viewportH);

    const margin = 4;

    this.highlightBox.style.top =
      Math.max(0, rect.top - margin) + 'px';
    this.highlightBox.style.left =
      Math.max(0, rect.left - margin) + 'px';
    this.highlightBox.style.width =
      Math.min(viewportW - Math.max(0, rect.left - margin), rect.width + margin * 2) + 'px';
    this.highlightBox.style.height =
      Math.min(viewportH - Math.max(0, rect.top - margin), rect.height + margin * 2) + 'px';

    const cardWidth = Math.min(
      this.tooltipCard.offsetWidth || 360,
      Math.max(240, viewportW - 20)
    );
    const cardHeight = this.tooltipCard.offsetHeight || 190;

    const inspectorPanel = typeof targetEl.closest === 'function'
      ? targetEl.closest('.property-inspector-panel')
      : null;
    const modalDialog = typeof targetEl.closest === 'function'
      ? (
        targetEl.closest('.guide-hub-modal-dialog') ||
        targetEl.closest('.modal-dialog')
      )
      : null;
    const timelineContainer = typeof targetEl.closest === 'function'
      ? targetEl.closest('.timeline-editor-container')
      : null;
    const effectivePlacement = (
      this.currentPlacement === 'auto' && inspectorPanel
    )
      ? 'left'
      : this.currentPlacement;

    const anchorEl =
      typeof this.currentGetTooltipAnchor === 'function'
        ? this.currentGetTooltipAnchor()
        : (
          effectivePlacement === 'left' && inspectorPanel
            ? inspectorPanel
            : (modalDialog || timelineContainer)
        );
    const anchorRect =
      anchorEl && typeof anchorEl.getBoundingClientRect === 'function'
        ? anchorEl.getBoundingClientRect()
        : rect;

    const obstacleRects = this.collectVisibleObstacleRects();
    if (
      inspectorPanel &&
      typeof inspectorPanel.getBoundingClientRect === 'function'
    ) {
      obstacleRects.push(inspectorPanel.getBoundingClientRect());
    }
    if (
      modalDialog &&
      typeof modalDialog.getBoundingClientRect === 'function'
    ) {
      obstacleRects.push(modalDialog.getBoundingClientRect());
    }

    const { top, left } = computeBestTooltipPosition({
      targetRect: rect,
      anchorRect,
      cardWidth,
      cardHeight,
      viewportW,
      viewportH,
      preferredPlacement: effectivePlacement,
      obstacleRects
    });

    this.tooltipCard.style.top = top + 'px';
    this.tooltipCard.style.left = left + 'px';
  }

  destroyDOM() {
    this.isVisible = false;
    this.unbindResize();
    if (this.positionRafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.positionRafId);
      this.positionRafId = null;
    }
    if (this.transitionTimerId && typeof clearTimeout === 'function') {
      clearTimeout(this.transitionTimerId);
      this.transitionTimerId = null;
    }
    if (this.highlightBox) {
      if (typeof this.highlightBox.remove === 'function') {
        this.highlightBox.remove();
      }
      this.highlightBox = null;
    }
    if (this.tooltipCard) {
      if (typeof this.tooltipCard.remove === 'function') {
        this.tooltipCard.remove();
      }
      this.tooltipCard = null;
    }
  }
}

