export const WAVE_CURVE_GUIDE_STEPS = {
  SELECT_PATTERN: 'select_pattern',
  OPEN_STUDIO: 'open_studio',
  DRAW_OR_SCULPT: 'draw_or_sculpt',
  LAUNCH_RACK: 'launch_rack',
  APPLY_CURVE: 'apply_curve',
  PREVIEW_WAVE: 'preview_wave',
  COMPLETED: 'completed',
  DISMISSED: 'dismissed'
};

export const WAVE_CURVE_STEP_ORDER = [
  WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN,
  WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO,
  WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT,
  WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK,
  WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE,
  WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE
];

const MODAL_STEPS = new Set([
  WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT,
  WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK,
  WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE
]);

function isWaveCurvePattern(val) {
  return val === 'sweep-custom-curve' || val === 'sweep-wave';
}

export class WaveCurveGuideStateMachine {
  constructor(eventBus) {
    this.eventBus = eventBus;
    this.currentStep = null;
    this.isActive = false;
    this.listeners = [];
    this.onChange = null;
  }

  getStepIndex() {
    return WAVE_CURVE_STEP_ORDER.indexOf(this.currentStep);
  }

  getTotalSteps() {
    return WAVE_CURVE_STEP_ORDER.length;
  }

  start(initialState = {}) {
    this.isActive = true;
    const alreadyWave = isWaveCurvePattern(initialState.pattern);
    this.currentStep = alreadyWave
      ? WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO
      : WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN;
    this.bindEvents();
    this.notify();
  }

  bindEvents() {
    this.unbindEvents();
    if (!this.eventBus || typeof this.eventBus.on !== 'function') {
      return;
    }

    const subscribe = (eventName, handler) => {
      this.eventBus.on(
        eventName,
        handler
      );
      this.listeners.push({
        eventName,
        handler
      });
    };

    subscribe(
      'inspector:field-changed',
      (payload) => this.handleFieldChanged(payload)
    );
    subscribe(
      'waveCurve:modal-opened',
      () => this.handleModalOpened()
    );
    subscribe(
      'waveCurve:tool-changed',
      () => this.handleToolChanged()
    );
    subscribe(
      'waveCurve:rack-changed',
      () => this.handleRackChanged()
    );
    subscribe(
      'waveCurve:applied',
      () => this.handleApplied()
    );
    subscribe(
      'waveCurve:modal-closed',
      (payload) => this.handleModalClosed(payload)
    );
    subscribe(
      'inspector:preview-triggered',
      () => this.handlePreviewTriggered()
    );
  }

  unbindEvents() {
    if (this.eventBus && typeof this.eventBus.off === 'function') {
      this.listeners.forEach(({ eventName, handler }) => {
        this.eventBus.off(
          eventName,
          handler
        );
      });
    }
    this.listeners = [];
  }

  transitionTo(step) {
    if (!this.isActive || this.currentStep === step) {
      return;
    }
    this.currentStep = step;
    this.notify();
  }

  nextStep() {
    if (!this.isActive) {
      return;
    }
    const idx = this.getStepIndex();
    if (idx < 0 || idx + 1 >= WAVE_CURVE_STEP_ORDER.length) {
      this.complete();
      return;
    }
    this.transitionTo(WAVE_CURVE_STEP_ORDER[idx + 1]);
  }

  previousStep() {
    if (!this.isActive) {
      return;
    }
    const idx = this.getStepIndex();
    if (idx <= 0) {
      return;
    }
    this.transitionTo(WAVE_CURVE_STEP_ORDER[idx - 1]);
  }

  handleFieldChanged(payload) {
    if (
      !this.isActive ||
      this.currentStep !== WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN
    ) {
      return;
    }
    const fieldName = payload?.fieldName || payload?.field || payload?.name;
    const value = payload?.value;
    if (fieldName === 'pattern' && isWaveCurvePattern(value)) {
      this.transitionTo(WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO);
    }
  }

  handleModalOpened() {
    if (!this.isActive) {
      return;
    }
    if (
      this.currentStep === WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO ||
      this.currentStep === WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN
    ) {
      this.transitionTo(WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT);
    }
  }

  handleToolChanged() {
    if (
      !this.isActive ||
      this.currentStep !== WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT
    ) {
      return;
    }
    this.transitionTo(WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK);
  }

  handleRackChanged() {
    if (
      !this.isActive ||
      this.currentStep !== WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK
    ) {
      return;
    }
    this.transitionTo(WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE);
  }

  handleApplied() {
    if (!this.isActive) {
      return;
    }
    if (MODAL_STEPS.has(this.currentStep)) {
      this.transitionTo(WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE);
    }
  }

  handleModalClosed(payload = {}) {
    if (!this.isActive) {
      return;
    }
    if (!payload?.applied && MODAL_STEPS.has(this.currentStep)) {
      this.transitionTo(WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO);
    }
  }

  handlePreviewTriggered() {
    if (
      !this.isActive ||
      this.currentStep !== WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE
    ) {
      return;
    }
    this.complete();
  }

  complete() {
    if (!this.isActive) {
      return;
    }
    this.isActive = false;
    this.currentStep = WAVE_CURVE_GUIDE_STEPS.COMPLETED;
    this.unbindEvents();
    this.notify();
  }

  dismiss() {
    if (!this.isActive) {
      return;
    }
    this.isActive = false;
    this.currentStep = WAVE_CURVE_GUIDE_STEPS.DISMISSED;
    this.unbindEvents();
    this.notify();
  }

  destroy() {
    this.isActive = false;
    this.unbindEvents();
  }

  notify() {
    if (typeof this.onChange === 'function') {
      this.onChange(this.currentStep);
    }
  }
}
