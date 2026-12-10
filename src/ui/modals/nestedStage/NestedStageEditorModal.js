import { t } from '../../../config/lang/i18n.js';
import { createModalShell } from '../../ModalShell.js';
import { NestedStageCanvas2D } from './NestedStageCanvas2D.js';
import {
  STAGE_ARRANGEMENT_MODES,
  computeStageArrangementPatches
} from './NestedStageArrangement.js';

/**
 * Split-view detail editor modal for Multi Nested Stages.
 * Left pane reuses PropertyInspector.renderNestedStages directly (zero duplicated UI).
 * Right pane renders a large static 2D point-cloud preview with two-way interactive editing.
 */
export class NestedStageEditorModal {
  constructor(options = {}) {
    this.getStages = options.getStages || (() => []);
    this.getActiveStageIndex = options.getActiveStageIndex || (() => 0);
    this.renderLeftContent = options.renderLeftContent || null;
    this.onSelectStage = options.onSelectStage || null;
    this.onTransformChange = options.onTransformChange || null;
    this.onBatchTransformChange = options.onBatchTransformChange || null;
    this.onCloseCallback = options.onClose || null;

    this.isVisible = false;
    this.overlay = null;
    this.dialog = null;
    this.leftPane = null;
    this.canvas2d = null;
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.isVisible) {
        this.hide();
      }
    };

    this.initDOM();
  }

  initDOM() {
    const shell = createModalShell({
      overlayClass: 'nested-stage-modal-overlay',
      dialogClass: 'nested-stage-modal-dialog',
      width: '86vw',
      title:
        t('editor.inspector.nestedPreview.modalTitle') ||
        'Multi Nested Stage Shape Editor',
      subtitle:
        t('editor.inspector.nestedPreview.modalSubtitle') ||
        'Edit nested shell parameters on the left or adjust shapes directly on the 2D point preview',
      closeTitle: t('common.close') || 'Close',
      onClose: () => this.hide()
    });

    this.overlay = shell.overlay;
    this.dialog = shell.dialog;
    this.dialog.style.maxWidth = '1360px';
    this.dialog.style.height = '82vh';
    this.dialog.style.maxHeight = '86vh';

    const body = document.createElement('div');
    body.className = 'nested-stage-modal-body';
    body.style.display = 'flex';
    body.style.flex = '1';
    body.style.minHeight = '0';
    body.style.gap = '14px';
    body.style.padding = '14px 16px';
    body.style.overflow = 'hidden';

    // Left Pane: Reused Multi Nested Stages form
    this.leftPane = document.createElement('div');
    this.leftPane.className = 'nested-stage-modal-left';
    this.leftPane.style.width = '360px';
    this.leftPane.style.flexShrink = '0';
    this.leftPane.style.overflowY = 'auto';
    this.leftPane.style.paddingRight = '6px';
    this.leftPane.style.display = 'flex';
    this.leftPane.style.flexDirection = 'column';
    this.leftPane.style.gap = '8px';

    // Right Pane: Large static 2D point-cloud canvas
    this.canvas2d = new NestedStageCanvas2D({
      getStages: () => this.getStages(),
      getActiveStageIndex: () => this.getActiveStageIndex(),
      onSelectStage: (stageIdx) => {
        if (typeof this.onSelectStage === 'function') {
          this.onSelectStage(stageIdx);
        }
        this.refresh();
      },
      onTransformChange: (stageIdx, patch, isFinal) => {
        if (typeof this.onTransformChange === 'function') {
          this.onTransformChange(stageIdx, patch, isFinal);
        }
        if (isFinal) {
          this.refreshLeftPane();
        }
      }
    });

    body.appendChild(this.leftPane);
    body.appendChild(this.canvas2d.getElement());
    this.dialog.appendChild(body);

    if (typeof document !== 'undefined' && document.body) {
      document.body.appendChild(this.overlay);
    }
  }

  refreshLeftPane() {
    if (!this.leftPane) return;
    const prevScrollTop = this.leftPane.scrollTop || 0;
    this.leftPane.innerHTML = '';
    if (typeof this.renderLeftContent === 'function') {
      this.renderLeftContent(
        this.leftPane,
        {
          showExpandButton: false,
          showCenterOffset: true,
          onApplyArrangement: (mode) => {
            this.applyArrangement(mode);
          },
          onStageMutated: () => {
            if (this.canvas2d) {
              this.canvas2d.refreshData();
            }
          },
          onRefreshUi: () => {
            this.refresh();
          }
        }
      );
    }
    this.leftPane.scrollTop = prevScrollTop;
  }

  applyArrangement(mode) {
    const stages = this.getStages();
    const patches = computeStageArrangementPatches(stages, mode);
    if (!patches.length) {
      return;
    }

    if (typeof this.onBatchTransformChange === 'function') {
      this.onBatchTransformChange(patches, true);
    } else if (typeof this.onTransformChange === 'function') {
      for (const item of patches) {
        this.onTransformChange(item.stageIdx, item.patch, true);
      }
    }

    const modeDef = STAGE_ARRANGEMENT_MODES.find((m) => m.key === mode);
    if (modeDef?.switchToIso && this.canvas2d) {
      this.canvas2d.showAllStages = true;
      if (this.canvas2d.activeViewPreset !== 'iso') {
        this.canvas2d.setViewPreset('iso');
      } else if (typeof this.canvas2d._syncToolbarState === 'function') {
        this.canvas2d._syncToolbarState();
      }
    }

    this.refresh();
  }

  refreshCanvas() {
    if (this.canvas2d) {
      this.canvas2d.refreshData();
    }
  }

  refresh() {
    this.refreshLeftPane();
    this.refreshCanvas();
  }

  show() {
    if (!this.overlay) return;
    this.isVisible = true;
    this.overlay.style.display = 'flex';
    this.refresh();
    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', this._onKeyDown);
    }
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        this.refreshCanvas();
      });
    }
  }

  hide() {
    if (!this.isVisible) return;
    this.isVisible = false;
    if (this.canvas2d) {
      this.canvas2d.stopScrubPlayback();
    }
    if (this.overlay) {
      this.overlay.style.display = 'none';
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('keydown', this._onKeyDown);
    }
    if (typeof this.onCloseCallback === 'function') {
      this.onCloseCallback();
    }
  }

  dispose() {
    this.hide();
    if (this.canvas2d) {
      this.canvas2d.dispose();
    }
    if (this.overlay && this.overlay.parentNode) {
      this.overlay.parentNode.removeChild(this.overlay);
    }
  }
}
