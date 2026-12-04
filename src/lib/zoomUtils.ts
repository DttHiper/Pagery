export const MIN_ZOOM = 0.25;
export const MAX_ZOOM = 4.0;

/**
 * Clamps a zoom scale to [MIN_ZOOM, MAX_ZOOM] and rounds to 4 decimal places.
 */
export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
  return Math.round(clamped * 10000) / 10000;
}

/**
 * Normalizes a WheelEvent deltaY into CSS pixel units.
 */
export function normalizeWheelDeltaY(deltaY: number, deltaMode: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 0;
  if (deltaMode === 1) return deltaY * 16; // DOM_DELTA_LINE
  if (deltaMode === 2) return deltaY * 100; // DOM_DELTA_PAGE
  return deltaY;
}

/**
 * Computes a smooth multiplicative zoom factor from a wheel or trackpad pinch event.
 *
 * - MacBook / precision trackpad pinch fires high-frequency wheel events with
 *   `ctrlKey: true`, `deltaMode: 0`, and small continuous `deltaY` values.
 * - Discrete mouse wheels with Ctrl/Cmd fire larger notched `deltaY` (~100-120).
 */
export function computeWheelZoomFactor(
  deltaY: number,
  deltaMode: number,
  isTrackpadPinchHint: boolean,
): number {
  const normalized = normalizeWheelDeltaY(deltaY, deltaMode);
  if (normalized === 0) return 1;

  const isContinuousPinch =
    isTrackpadPinchHint && deltaMode === 0 && Math.abs(normalized) < 40;

  if (isContinuousPinch) {
    const clamped = Math.max(-40, Math.min(40, normalized));
    return Math.exp(-clamped * 0.0075);
  }

  // Discrete mouse wheel notch (or large gesture delta): cap to ~15% per event
  const clamped = Math.max(-120, Math.min(120, normalized));
  return Math.exp(-clamped * 0.0012);
}

/**
 * Computes the next zoom level for toolbar +/- buttons and Ctrl/Cmd +/- shortcuts
 * using proportional multiplicative steps.
 */
export function computeStepZoom(
  currentZoom: number,
  direction: 'in' | 'out',
): number {
  const factor = direction === 'in' ? 1.15 : 1 / 1.15;
  const raw = currentZoom * factor;
  // Round to nearest 1% for clean toolbar readout
  const rounded = Math.round(raw * 100) / 100;
  if (direction === 'in' && rounded <= currentZoom) {
    return clampZoom(currentZoom + 0.01);
  }
  if (direction === 'out' && rounded >= currentZoom) {
    return clampZoom(currentZoom - 0.01);
  }
  return clampZoom(rounded);
}

export interface AnchoredScrollResult {
  scrollLeft: number;
  scrollTop: number;
}

/**
 * Computes the updated scrollLeft / scrollTop so the document point currently
 * under the pointer stays visually stationary when zoom changes.
 */
export function computeAnchoredScroll(params: {
  scrollLeft: number;
  scrollTop: number;
  pointerOffsetX: number;
  pointerOffsetY: number;
  prevZoom: number;
  nextZoom: number;
}): AnchoredScrollResult {
  const {
    scrollLeft,
    scrollTop,
    pointerOffsetX,
    pointerOffsetY,
    prevZoom,
    nextZoom,
  } = params;
  if (prevZoom <= 0 || nextZoom <= 0 || prevZoom === nextZoom) {
    return { scrollLeft, scrollTop };
  }
  const ratio = nextZoom / prevZoom;
  return {
    scrollLeft: Math.max(0, (scrollLeft + pointerOffsetX) * ratio - pointerOffsetX),
    scrollTop: Math.max(0, (scrollTop + pointerOffsetY) * ratio - pointerOffsetY),
  };
}
