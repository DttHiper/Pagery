import { describe, expect, it } from 'vitest';
import { enforceSmoothCanvasContext } from '../pdfViewer';

describe('enforceSmoothCanvasContext', () => {
  it('enables high-quality smoothing and ignores PDF.js attempts to disable it', () => {
    const fakeCtx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low',
    } as unknown as CanvasRenderingContext2D;

    enforceSmoothCanvasContext(fakeCtx);
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);
    expect(fakeCtx.imageSmoothingQuality).toBe('high');

    // Simulate PDF.js CanvasGraphics turning smoothing off on upscaled images
    fakeCtx.imageSmoothingEnabled = false;
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);

    // Calling again on the same context stays idempotent
    enforceSmoothCanvasContext(fakeCtx);
    expect(fakeCtx.imageSmoothingEnabled).toBe(true);
    expect(fakeCtx.imageSmoothingQuality).toBe('high');
  });
});
