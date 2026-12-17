import { describe, it, expect, vi } from 'vitest';
import { EventBus } from '../../../src/core/EventBus.js';
import {
  WaveCurveGuideStateMachine,
  WAVE_CURVE_GUIDE_STEPS
} from '../../../src/ui/guides/WaveCurveGuideStateMachine.js';
import { WaveCurveGuideFlow } from '../../../src/ui/guides/WaveCurveGuideFlow.js';

describe('WaveCurveGuideStateMachine', () => {
  it('advances through all 6 action-driven steps and cleans up listeners on completion', () => {
    const bus = new EventBus();
    const sm = new WaveCurveGuideStateMachine(bus);
    const transitions = [];
    sm.onChange = (step) => transitions.push(step);

    sm.start({ pattern: 'sweep-left' });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN);
    expect(sm.getTotalSteps()).toBe(6);

    // Wrong pattern should not advance
    bus.emit('inspector:field-changed', {
      fieldName: 'pattern',
      value: 'sweep-right'
    });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN);

    // Selecting sweep-custom-curve advances to OPEN_STUDIO
    bus.emit('inspector:field-changed', {
      fieldName: 'pattern',
      value: 'sweep-custom-curve'
    });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO);

    // Opening modal advances to DRAW_OR_SCULPT
    bus.emit('waveCurve:modal-opened', {});
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT);

    // Picking a drawing/sculpt tool advances to LAUNCH_RACK
    bus.emit('waveCurve:tool-changed', { mode: 'sculpt' });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK);

    // Picking a Launch Rack formation advances to APPLY_CURVE
    bus.emit('waveCurve:rack-changed', { mode: 'single_point' });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE);

    // Applying curve advances to PREVIEW_WAVE
    bus.emit('waveCurve:applied', {});
    bus.emit('waveCurve:modal-closed', { applied: true });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE);

    // Preview completes guide and cleans up listeners
    bus.emit('inspector:preview-triggered', {});
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.COMPLETED);
    expect(sm.isActive).toBe(false);
    expect(sm.listeners.length).toBe(0);
    expect(transitions).toEqual([
      WAVE_CURVE_GUIDE_STEPS.SELECT_PATTERN,
      WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO,
      WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT,
      WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK,
      WAVE_CURVE_GUIDE_STEPS.APPLY_CURVE,
      WAVE_CURVE_GUIDE_STEPS.PREVIEW_WAVE,
      WAVE_CURVE_GUIDE_STEPS.COMPLETED
    ]);
  });

  it('starts directly at OPEN_STUDIO if sequence already uses wave curve pattern', () => {
    const bus = new EventBus();
    const sm = new WaveCurveGuideStateMachine(bus);
    sm.start({ pattern: 'sweep-custom-curve' });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO);
    sm.destroy();
  });

  it('rolls back to OPEN_STUDIO if user closes WaveCurveModal before applying', () => {
    const bus = new EventBus();
    const sm = new WaveCurveGuideStateMachine(bus);
    sm.start({ pattern: 'sweep-custom-curve' });

    bus.emit('waveCurve:modal-opened', {});
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.DRAW_OR_SCULPT);

    bus.emit('waveCurve:tool-changed', { mode: 'draw' });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.LAUNCH_RACK);

    // User cancels / presses Escape -> closes without applying
    bus.emit('waveCurve:modal-closed', { applied: false });
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.OPEN_STUDIO);

    sm.dismiss();
    expect(sm.currentStep).toBe(WAVE_CURVE_GUIDE_STEPS.DISMISSED);
    expect(sm.listeners.length).toBe(0);
  });

  it('calls spotlight.destroyDOM cleanly in WaveCurveGuideFlow finish and destroy', () => {
    const bus = new EventBus();
    const mockEditor = {
      sequences: [],
      selectedEvents: [],
      activeGuideFlow: null
    };
    const flow = new WaveCurveGuideFlow(mockEditor, bus);
    mockEditor.activeGuideFlow = flow;
    const destroyDomSpy = vi.spyOn(flow.spotlight, 'destroyDOM').mockImplementation(() => {});

    flow.finish();
    expect(destroyDomSpy).toHaveBeenCalledTimes(1);
    expect(mockEditor.activeGuideFlow).toBeNull();

    flow.destroy();
    expect(destroyDomSpy).toHaveBeenCalledTimes(2);
  });
});
