import { t } from '../../config/lang/i18n.js';
import { globalEventBus } from '../../core/EventBus.js';
import { showToast } from '../../utils/Toast.js';
import { InteractiveSpotlight } from './InteractiveSpotlight.js';
import {
  buildStepNavigationActions,
  prepareGuideFlowStart
} from './guideFlowHelpers.js';
import {
  WaveCurveGuideStateMachine,
  WAVE_CURVE_GUIDE_STEPS
} from './WaveCurveGuideStateMachine.js';

export class WaveCurveGuideFlow {
  constructor(timelineEditor, eventBus = globalEventBus) {
    this.timelineEditor = timelineEditor;
    this.eventBus = eventBus;
    this.stateMachine = new WaveCurveGuideStateMachine(eventBus);
    this.spotlight = new InteractiveSpotlight();

    this.stateMachine.onChange = (step) => {
      this.handleStepChange(step);
    };
  }

  ensureSequenceAndInspector() {
    const editor = this.timelineEditor;
    if (!editor || !Array.isArray(editor.sequences)) {
      return null;
    }

    let targetSeq = editor.selectedEvents?.find((seq) => {
      return (
        seq &&
        !seq._deleted &&
        seq.type !== 'audio' &&
        seq.type !== 'droneshow' &&
        seq.type !== 'group'
      );
    });

    if (!targetSeq) {
      targetSeq = editor.sequences.find((seq) => {
        return (
          seq &&
          !seq._deleted &&
          seq.type !== 'audio' &&
          seq.type !== 'droneshow' &&
          seq.type !== 'group'
        );
      });
    }

    if (!targetSeq) {
      targetSeq = {
        time: 1.0,
        type: 'sequence',
        pattern: 'sweep-left',
        count: 6,
        duration: 1.2,
        preset: 'crysanthemum',
        sectorId: 'center'
      };
      editor.sequences.push(targetSeq);
    }

    editor.selectedEvents = [targetSeq];
    if (editor.inspector) {
      if (editor.inspector.collapsedGroups) {
        editor.inspector.collapsedGroups.coreSettings = false;
        editor.inspector.collapsedGroups.waveCurveSettings = false;
      }
      if (typeof editor.inspector.show === 'function') {
        editor.inspector.show(
          targetSeq,
          editor.selectedEvents
        );
      }
    }
    if (typeof editor.renderTracks === 'function') {
      editor.renderTracks();
    }
    return targetSeq;
  }

  ensureWaveCurvePatternVisible() {
    const inspector = this.timelineEditor?.inspector;
    const evt = inspector?.currentEvent || this.timelineEditor?.selectedEvents?.[0];
    if (!inspector || !evt) {
      return;
    }
    let needsRender = false;
    if (
      evt.pattern !== 'sweep-custom-curve' &&
      evt.pattern !== 'sweep-wave'
    ) {
      evt.pattern = 'sweep-custom-curve';
      needsRender = true;
    }
    if (
      typeof inspector.setActiveTab === 'function' &&
      inspector.activeTab &&
      inspector.activeTab !== 'all'
    ) {
      inspector.setActiveTab('all');
    }
    if (inspector.collapsedGroups) {
      if (inspector.collapsedGroups.waveCurveSettings === true) {
        inspector.collapsedGroups.waveCurveSettings = false;
        needsRender = true;
      }
    }
    if (needsRender && typeof inspector.render === 'function') {
      inspector.render();
    }
  }

  start() {
    if (!prepareGuideFlowStart(this.timelineEditor, this)) {
      return;
    }

    const seq = this.ensureSequenceAndInspector();
    this.spotlight.initDOM();
    this.stateMachine.start({
      pattern: seq?.pattern || null
    });
  }

  resolveStepTarget(step) {
    const inspectorContainer = this.timelineEditor?.inspector?.container;
    const doc = typeof document !== 'undefined' ? document : null;

    if (step === WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN) {
      return (
        inspectorContainer?.querySelector('[data-field-name="pattern"]') ||
        inspectorContainer?.querySelector('[data-group-key="coreSettings"]') ||
        inspectorContainer ||
        null
      );
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO) {
      return (
        inspectorContainer?.querySelector('.wave-curve-expand-btn') ||
        inspectorContainer?.querySelector('[data-group-key="waveCurveSettings"]') ||
        inspectorContainer ||
        null
      );
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT) {
      return (
        doc?.querySelector('.wave-curve-tool-bar') ||
        doc?.querySelector('.wave-curve-modal-container') ||
        inspectorContainer ||
        null
      );
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK) {
      return (
        doc?.querySelector('.wave-curve-launch-formation-select') ||
        doc?.querySelector('.wave-curve-bottom-bar') ||
        doc?.querySelector('.wave-curve-modal-container') ||
        inspectorContainer ||
        null
      );
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE) {
      return (
        doc?.querySelector('.wave-curve-apply-btn') ||
        doc?.querySelector('.wave-curve-modal-container') ||
        inspectorContainer ||
        null
      );
    }

    return (
      inspectorContainer?.querySelector('.inspector-preview-btn') ||
      inspectorContainer ||
      null
    );
  }

  handleStepChange(step) {
    if (step === WAVE_CURVE_GUIDE_STEPS.COMPLETED) {
      this.finish();
      showToast(
        t('editor.waveCurveGuide.completedToast') ||
          'Wave Curve Studio guide completed.',
        'success',
        3500
      );
      return;
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.DISMISSED) {
      this.finish();
      return;
    }

    if (step === WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO) {
      this.ensureWaveCurvePatternVisible();
    }

    this.renderCurrentStep(step);
  }

  renderCurrentStep(step) {
    if (!this.stateMachine.isActive) {
      return;
    }

    const stepNum = Math.max(1, this.stateMachine.getStepIndex() + 1);
    const total = this.stateMachine.getTotalSteps();
    const badgeTpl =
      t('editor.waveCurveGuide.stepIndicator') ||
      'Wave Curve {current} of {total}';
    const badge = badgeTpl
      .replace('{current}', String(stepNum))
      .replace('{total}', String(total));

    const keyMap = {
      [WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN]: 'step1',
      [WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO]: 'step2',
      [WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT]: 'step3',
      [WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK]: 'step4',
      [WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE]: 'step5',
      [WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE]: 'step6'
    };
    const key = keyMap[step] || 'step1';

    const targetEl = this.resolveStepTarget(step);
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      targetEl.scrollIntoView({
        behavior: 'auto',
        block: 'center'
      });
    }

    const isModalStep =
      step === WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT ||
      step === WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK ||
      step === WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE;

    const actions = buildStepNavigationActions({
      stepIndex: this.stateMachine.getStepIndex(),
      totalSteps: total,
      onPrev: () => {
        this.stateMachine.previousStep();
      },
      onNext: () => {
        this.stateMachine.nextStep();
      }
    });

    this.spotlight.render({
      badge,
      title: t(`editor.waveCurveGuide.${key}Title`) || step,
      desc: t(`editor.waveCurveGuide.${key}Desc`) || '',
      progressText: t(`editor.waveCurveGuide.${key}Hint`) || '',
      skipLabel: t('editor.onboarding.skipBtn') || 'Skip',
      actions,
      onDismiss: () => {
        this.stateMachine.dismiss();
      },
      getTarget: () => this.resolveStepTarget(step),
      getTooltipAnchor: () =>
        isModalStep
          ? this.resolveStepTarget(step)
          : this.timelineEditor?.inspector?.container,
      placement: isModalStep ? 'top' : 'left',
      dimBackdrop: false
    });
  }

  finish() {
    this.spotlight.destroyDOM();
    if (this.timelineEditor && this.timelineEditor.activeGuideFlow === this) {
      this.timelineEditor.activeGuideFlow = null;
    }
  }

  dismiss() {
    this.stateMachine.dismiss();
  }

  destroy() {
    this.finish();
    this.stateMachine.destroy();
  }
}
