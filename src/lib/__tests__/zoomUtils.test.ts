import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  clampZoom,
  computeAnchoredScroll,
  computeStepZoom,
  computeWheelZoomFactor,
} from '../zoomUtils';

describe('zoomUtils', () => {
  it('clamps zoom within supported bounds', () => {
    expect(clampZoom(0.05)).toBe(MIN_ZOOM);
    expect(clampZoom(10)).toBe(MAX_ZOOM);
    expect(clampZoom(1.23456)).toBe(1.2346);
    expect(clampZoom(Number.NaN)).toBe(1);
  });

  it('produces gentle continuous factors for MacBook trackpad pinch events', () => {
    const smallPinchIn = computeWheelZoomFactor(-2, 0, true);
    expect(smallPinchIn).toBeGreaterThan(1.01);
    expect(smallPinchIn).toBeLessThan(1.02);

    const smallPinchOut = computeWheelZoomFactor(2, 0, true);
    expect(smallPinchOut).toBeLessThan(0.99);
    expect(smallPinchOut).toBeGreaterThan(0.98);

    // Opposite deltas cancel cleanly (multiplicative symmetry)
    expect(smallPinchIn * smallPinchOut).toBeCloseTo(1, 6);
  });

  it('caps discrete mouse wheel notches to a controlled step', () => {
    const notchIn = computeWheelZoomFactor(-120, 0, false);
    expect(notchIn).toBeGreaterThan(1.1);
    expect(notchIn).toBeLessThan(1.17);

    const hugeSpike = computeWheelZoomFactor(-800, 0, false);
    expect(hugeSpike).toBeCloseTo(notchIn, 6);
  });

  it('computes proportional step zoom for buttons and shortcuts', () => {
    expect(computeStepZoom(1.0, 'in')).toBe(1.15);
    expect(computeStepZoom(1.0, 'out')).toBe(0.87);
    expect(computeStepZoom(MAX_ZOOM, 'in')).toBe(MAX_ZOOM);
    expect(computeStepZoom(MIN_ZOOM, 'out')).toBe(MIN_ZOOM);
  });

  it('keeps the cursor focal point stationary when zooming', () => {
    const res = computeAnchoredScroll({
      scrollLeft: 100,
      scrollTop: 200,
      pointerOffsetX: 300,
      pointerOffsetY: 250,
      prevZoom: 1,
      nextZoom: 2,
    });
    // Document point under pointer was (400, 450); at 2x it is (800, 900)
    // Subtracting pointer offset (300, 250) yields scroll (500, 650)
    expect(res.scrollLeft).toBe(500);
    expect(res.scrollTop).toBe(650);
  });
});
