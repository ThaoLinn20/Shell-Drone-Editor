import { t } from '../../config/lang/i18n.js';
import { createModalButton } from '../ModalShell.js';
import { patternRegistry } from '../../core/PatternRegistry.js';
import { evaluateWaveCurve } from '../../utils/SplineMath.js';
import {
  createIconButton,
  createStarToggleButton
} from '../IconHelper.js';
import { showToast } from '../../utils/Toast.js';
import { editorConfig } from '../../config/editor.js';
import {
  isItemStarred,
  toggleItemStar,
  sortWithStarredFirst
} from '../../utils/itemFavorites.js';

/**
 * Draws a 2D preview of a sweep pattern's launch trajectories and spline curve onto a canvas.
 * @param {HTMLCanvasElement} canvas
 * @param {Array} points
 */
export function drawPatternThumbnail(canvas, points) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const pad = 12;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;

  ctx.clearRect(0, 0, w, h);

  ctx.fillStyle = '#090d13';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, h - pad);
  ctx.lineTo(w - pad, h - pad);
  ctx.stroke();

  if (!Array.isArray(points) || points.length === 0) return;

  const toPx = (nx, ny) => ({
    px: pad + nx * innerW,
    py: h - pad - ny * innerH
  });

  ctx.strokeStyle = 'rgba(88, 166, 255, 0.28)';
  ctx.lineWidth = 1;
  for (const pt of points) {
    const lx = pt.launchX !== undefined ? pt.launchX : pt.x;
    const start = toPx(lx, 0);
    const end = toPx(pt.x, pt.y);
    ctx.beginPath();
    ctx.moveTo(start.px, start.py);
    ctx.lineTo(end.px, end.py);
    ctx.stroke();
  }

  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const tParam = i / steps;
    const evaluated = evaluateWaveCurve(points, tParam);
    const { px, py } = toPx(evaluated.x, evaluated.y);
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.stroke();

  points.forEach((pt, idx) => {
    const { px, py } = toPx(pt.x, pt.y);
    ctx.fillStyle = idx === 0 ? '#3fb950' : '#f0883e';
    ctx.beginPath();
    ctx.arc(px, py, idx === 0 ? 3.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  });
}

/**
 * Reusable panel for browsing, filtering, starring, renaming, deleting, and applying saved sweep patterns.
 */
export class PatternLibraryPanel {
  /**
   * @param {Object} [options]
   * @param {string} [options.layout='sidebar'] 'sidebar' | 'grid'
   * @param {Function} [options.onApply] Callback: (pattern, { matchShellCount }) => {}
   * @param {boolean} [options.showToastOnApply=true]
   */
  constructor(options = {}) {
    this.layout = options.layout === 'grid' ? 'grid' : 'sidebar';
    this.onApply = typeof options.onApply === 'function' ? options.onApply : () => {};
    this.showToastOnApply = options.showToastOnApply !== false;
    this.searchQuery = '';
    this.selectedFilter = 'all';
    this.matchShellCount = false;
    this.editingSlug = null;
    this.activeSlug = null;
    this.isActive = true;

    this.element = document.createElement('div');
    this.element.className = 'pattern-library-panel';
    this.element.style.display = 'flex';
    this.element.style.flexDirection = 'column';
    this.element.style.flex = '1';
    this.element.style.minHeight = '0';
    this.element.style.gap = '8px';

    this._createDOM();
    this.unsubscribe = patternRegistry.subscribe(() => {
      if (this.isActive) {
        this.renderList();
      }
    });
  }

  _createDOM() {
    // Search + Filter row
    const controls = document.createElement('div');
    controls.className = 'pattern-library-sidebar-controls';
    controls.style.display = 'flex';
    controls.style.flexDirection = 'column';
    controls.style.gap = '6px';

    const searchRow = document.createElement('div');
    searchRow.style.display = 'flex';
    searchRow.style.alignItems = 'center';
    searchRow.style.gap = '6px';

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'text';
    this.searchInput.className = 'pattern-library-search';
    this.searchInput.placeholder = t('editor.patternLibrary.searchPlaceholder') || 'Search saved patterns...';
    this.searchInput.style.flex = '1';
    this.searchInput.style.minWidth = '0';
    this.searchInput.style.height = '26px';
    this.searchInput.style.padding = '0 8px';
    this.searchInput.style.fontSize = '11px';
    this.searchInput.style.background = '#0d1117';
    this.searchInput.style.color = '#e6edf3';
    this.searchInput.style.border = '1px solid #30363d';
    this.searchInput.style.borderRadius = '4px';
    this.searchInput.style.outline = 'none';
    this.searchInput.addEventListener('input', (e) => {
      this.searchQuery = String(e.target.value || '').trim().toLowerCase();
      this.renderList();
    });
    searchRow.appendChild(this.searchInput);

    const filterToggle = document.createElement('div');
    filterToggle.className = 'pattern-library-filter-toggle';
    filterToggle.style.display = 'flex';
    filterToggle.style.background = '#0d1117';
    filterToggle.style.borderRadius = '4px';
    filterToggle.style.padding = '2px';
    filterToggle.style.border = '1px solid #30363d';
    filterToggle.style.flexShrink = '0';

    const filterOpts = [
      { key: 'all', label: t('editor.presetHub.sources.all') || 'All' },
      { key: 'favorites', label: t('editor.inspector.favorites') || 'Favorites' }
    ];
    this.filterButtons = [];
    filterOpts.forEach((opt) => {
      const fBtn = document.createElement('button');
      fBtn.type = 'button';
      fBtn.dataset.filterKey = opt.key;
      fBtn.textContent = opt.label;
      fBtn.style.padding = '2px 7px';
      fBtn.style.fontSize = '10px';
      fBtn.style.fontWeight = '600';
      fBtn.style.cursor = 'pointer';
      fBtn.style.borderRadius = '3px';
      fBtn.style.border = 'none';
      fBtn.style.transition = 'background-color 0.16s ease, color 0.16s ease';
      fBtn.style.background = opt.key === this.selectedFilter ? '#00bcd4' : 'transparent';
      fBtn.style.color = opt.key === this.selectedFilter ? '#000' : '#94a3b8';

      fBtn.addEventListener('click', () => {
        this.selectedFilter = opt.key;
        this.filterButtons.forEach((b) => {
          b.el.style.background = b.key === this.selectedFilter ? '#00bcd4' : 'transparent';
          b.el.style.color = b.key === this.selectedFilter ? '#000' : '#94a3b8';
        });
        this.renderList();
      });

      this.filterButtons.push({ key: opt.key, el: fBtn });
      filterToggle.appendChild(fBtn);
    });
    searchRow.appendChild(filterToggle);
    controls.appendChild(searchRow);

    // Match shell count + count badge row
    const metaRow = document.createElement('div');
    metaRow.style.display = 'flex';
    metaRow.style.alignItems = 'center';
    metaRow.style.justifyContent = 'space-between';
    metaRow.style.gap = '6px';

    const matchLabel = document.createElement('label');
    matchLabel.style.display = 'inline-flex';
    matchLabel.style.alignItems = 'center';
    matchLabel.style.gap = '6px';
    matchLabel.style.fontSize = '11px';
    matchLabel.style.color = '#8b949e';
    matchLabel.style.cursor = 'pointer';

    this.matchCheckbox = document.createElement('input');
    this.matchCheckbox.type = 'checkbox';
    this.matchCheckbox.checked = this.matchShellCount;
    this.matchCheckbox.addEventListener('change', (e) => {
      this.matchShellCount = Boolean(e.target.checked);
    });

    const matchText = document.createElement('span');
    matchText.textContent = t('editor.patternLibrary.matchShellCount') || 'Match saved shell count';

    matchLabel.appendChild(this.matchCheckbox);
    matchLabel.appendChild(matchText);
    metaRow.appendChild(matchLabel);

    this.countBadge = document.createElement('span');
    this.countBadge.style.fontSize = '11px';
    this.countBadge.style.color = '#8b949e';
    metaRow.appendChild(this.countBadge);

    controls.appendChild(metaRow);
    this.element.appendChild(controls);

    // Scrollable list container
    this.listContainer = document.createElement('div');
    this.listContainer.className = 'pattern-library-grid-container';
    this.listContainer.style.flex = '1';
    this.listContainer.style.minHeight = '0';
    this.listContainer.style.overflowY = 'auto';
    this.listContainer.style.paddingRight = '2px';
    this.element.appendChild(this.listContainer);
  }

  async ensureLoaded() {
    if (!patternRegistry.isLoaded) {
      await patternRegistry.loadPatterns();
    }
    this.renderList();
  }

  renderList() {
    this.listContainer.innerHTML = '';
    const allPatterns = patternRegistry.getAllPatterns();
    const filtered = allPatterns.filter((p) => {
      if (this.selectedFilter === 'favorites' && !isItemStarred('sweepPattern', p.slug)) {
        return false;
      }
      if (this.searchQuery) {
        return (
          p.name.toLowerCase().includes(this.searchQuery) ||
          p.slug.toLowerCase().includes(this.searchQuery)
        );
      }
      return true;
    });

    const orderedPatterns = sortWithStarredFirst(filtered, 'sweepPattern', {
      getKey: (p) => p.slug
    });

    this.countBadge.textContent = `${orderedPatterns.length}`;

    if (orderedPatterns.length === 0) {
      const emptyState = document.createElement('div');
      emptyState.className = 'pattern-library-empty';
      emptyState.style.textAlign = 'center';
      emptyState.style.padding = '28px 12px';
      emptyState.style.color = '#8b949e';
      emptyState.style.fontSize = '12px';
      emptyState.style.lineHeight = '1.5';
      emptyState.textContent = this.searchQuery
        ? (t('editor.patternLibrary.noMatches') || 'No saved patterns match your search.')
        : (t('editor.patternLibrary.empty') || 'No saved patterns yet. Edit a custom sweep curve and click Save to add one.');
      this.listContainer.appendChild(emptyState);
      return;
    }

    const list = document.createElement('div');
    list.className = 'pattern-library-grid';
    list.style.display = 'grid';
    list.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
    list.style.gap = '6px';

    for (const pattern of orderedPatterns) {
      const isSelected = this.activeSlug === pattern.slug;
      const card = document.createElement('div');
      card.className = 'pattern-library-card';
      card.dataset.slug = pattern.slug;
      card.style.background = '#0d1117';
      card.style.border = isSelected ? '1px solid #38bdf8' : '1px solid #30363d';
      card.style.borderRadius = '6px';
      card.style.overflow = 'hidden';
      card.style.display = 'flex';
      card.style.flexDirection = 'column';
      card.style.minWidth = '0';
      card.style.transition = 'border-color 0.16s ease';

      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 120;
      thumbCanvas.height = 56;
      thumbCanvas.style.width = '100%';
      thumbCanvas.style.height = '56px';
      thumbCanvas.style.display = 'block';
      thumbCanvas.style.cursor = 'pointer';
      thumbCanvas.style.borderBottom = '1px solid #21262d';
      drawPatternThumbnail(thumbCanvas, pattern.points);
      thumbCanvas.addEventListener('click', () => {
        this._applyPattern(pattern);
      });
      card.appendChild(thumbCanvas);

      const info = document.createElement('div');
      info.style.padding = '5px 6px';
      info.style.display = 'flex';
      info.style.flexDirection = 'column';
      info.style.gap = '4px';

      const headerRow = document.createElement('div');
      headerRow.style.display = 'flex';
      headerRow.style.alignItems = 'center';
      headerRow.style.gap = '4px';
      headerRow.style.minWidth = '0';

      if (this.editingSlug === pattern.slug) {
        const renameInput = document.createElement('input');
        renameInput.type = 'text';
        renameInput.value = pattern.name;
        renameInput.style.flex = '1';
        renameInput.style.minWidth = '0';
        renameInput.style.height = '20px';
        renameInput.style.padding = '0 4px';
        renameInput.style.fontSize = '10px';
        renameInput.style.background = '#161b22';
        renameInput.style.color = '#e6edf3';
        renameInput.style.border = '1px solid #58a6ff';
        renameInput.style.borderRadius = '3px';

        const commitRename = async () => {
          const nextName = renameInput.value.trim();
          this.editingSlug = null;
          if (nextName && nextName !== pattern.name) {
            await patternRegistry.renamePattern(pattern.slug, nextName);
          } else {
            this.renderList();
          }
        };

        renameInput.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commitRename();
          } else if (e.key === 'Escape') {
            this.editingSlug = null;
            this.renderList();
          }
        });
        renameInput.addEventListener('blur', commitRename);
        headerRow.appendChild(renameInput);
        setTimeout(() => renameInput.focus(), 0);
      } else {
        const ptsCount = pattern.defaultShellCount || pattern.points.length;
        const nameEl = document.createElement('div');
        nameEl.className = 'pattern-card-name';
        nameEl.textContent = pattern.name;
        nameEl.title = `${pattern.name} - ${ptsCount} pts`;
        nameEl.style.flex = '1';
        nameEl.style.minWidth = '0';
        nameEl.style.fontSize = '10px';
        nameEl.style.fontWeight = '600';
        nameEl.style.color = '#e6edf3';
        nameEl.style.whiteSpace = 'nowrap';
        nameEl.style.overflow = 'hidden';
        nameEl.style.textOverflow = 'ellipsis';
        nameEl.style.cursor = 'pointer';
        nameEl.addEventListener('dblclick', () => {
          this.editingSlug = pattern.slug;
          this.renderList();
        });
        headerRow.appendChild(nameEl);
      }

      info.appendChild(headerRow);

      const actionRow = document.createElement('div');
      actionRow.style.display = 'flex';
      actionRow.style.alignItems = 'center';
      actionRow.style.gap = '2px';

      const applyBtn = createModalButton(
        t('common.apply') || 'Apply',
        'primary'
      );
      applyBtn.addEventListener('click', () => {
        this._applyPattern(pattern);
      });
      applyBtn.style.flex = '1';
      applyBtn.style.minWidth = '0';
      applyBtn.style.height = '20px';
      applyBtn.style.padding = '0 4px';
      applyBtn.style.fontSize = '10px';

      const starBtn = createStarToggleButton({
        starred: isItemStarred('sweepPattern', pattern.slug),
        size: 11,
        btnSize: 20,
        starColor: editorConfig?.favorites?.starColor || '#fbbf24',
        mutedColor: editorConfig?.favorites?.starMutedColor || '#64748b',
        pinTitle: t('editor.inspector.pinFavorite') || 'Pin favorite',
        unpinTitle: t('editor.inspector.unpinFavorite') || 'Unpin favorite',
        onToggle: () => {
          const next = toggleItemStar('sweepPattern', pattern.slug);
          if (this.selectedFilter === 'favorites') {
            this.renderList();
          }
          return next;
        }
      });

      const deleteBtn = createIconButton({
        icon: 'trash',
        iconSize: 11,
        color: '#f85149',
        hoverColor: '#ffffff',
        hoverBg: 'rgba(248, 81, 73, 0.35)',
        title: t('common.delete') || 'Delete',
        onClick: async () => {
          await patternRegistry.deletePattern(pattern.slug);
          showToast(t('editor.patternLibrary.deletedToast') || `Deleted pattern "${pattern.name}"`, 'info');
        }
      });
      deleteBtn.style.width = '20px';
      deleteBtn.style.height = '20px';

      actionRow.appendChild(applyBtn);
      actionRow.appendChild(starBtn);
      actionRow.appendChild(deleteBtn);
      info.appendChild(actionRow);

      card.appendChild(info);
      list.appendChild(card);
    }

    this.listContainer.appendChild(list);
  }

  _applyPattern(pattern) {
    this.activeSlug = pattern.slug;
    this.onApply(pattern, { matchShellCount: this.matchShellCount });
    if (this.showToastOnApply) {
      showToast(t('editor.patternLibrary.appliedToast') || `Applied pattern "${pattern.name}"`, 'success');
    }
    this.renderList();
  }

  destroy() {
    this.isActive = false;
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
  }
}
