import { describe, expect, it } from 'vitest';
import { fitCropAspect, updateCropField } from '../../src/components/studio/CropStage';

describe('crop aspect presets', () => {
  it('centers a square in a landscape GIF', () => {
    expect(fitCropAspect({ x: 0, y: 0, width: 640, height: 360 }, '1:1', 640, 360))
      .toEqual({ x: 140, y: 0, width: 360, height: 360 });
  });

  it('fits a wide ratio inside an offset crop', () => {
    expect(fitCropAspect({ x: 24, y: 30, width: 160, height: 140 }, '16:9', 256, 256))
      .toEqual({ x: 24, y: 55, width: 160, height: 90 });
  });

  it('keeps free dimensions within the canvas', () => {
    expect(fitCropAspect({ x: -10, y: 20, width: 500, height: 500 }, 'free', 200, 100))
      .toEqual({ x: 0, y: 20, width: 200, height: 80 });
  });

  it('shrinks width/height smoothly when editing X or Y on a full-frame crop', () => {
    expect(updateCropField({ x: 0, y: 0, width: 256, height: 256 }, 'x', 20, 'free', 256, 256))
      .toEqual({ x: 20, y: 0, width: 236, height: 256 });
    expect(updateCropField({ x: 0, y: 0, width: 256, height: 256 }, 'y', 30, '1:1', 256, 256))
      .toEqual({ x: 0, y: 30, width: 226, height: 226 });
  });
});
