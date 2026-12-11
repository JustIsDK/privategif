import { decompressFrames, parseGIF, type ParsedFrame } from 'gifuct-js';
import { isValidGifBytes } from './format';
import type { DecodedFrame, DecodedGif } from './types';

function applyPatch(canvas: Uint8ClampedArray, width: number, height: number, frame: ParsedFrame, clear: boolean) {
  const { left, top, width: patchWidth, height: patchHeight } = frame.dims;
  const right = Math.min(width, left + patchWidth);
  const bottom = Math.min(height, top + patchHeight);
  for (let y = top; y < bottom; y++) {
    const start = (y * width + left) * 4;
    if (clear) {
      canvas.fill(0, start, start + Math.max(0, right - left) * 4);
      continue;
    }
    for (let x = left; x < right; x++) {
      const source = ((y - top) * patchWidth + x - left) * 4;
      if (!frame.patch[source + 3]) continue;
      const destination = (y * width + x) * 4;
      canvas[destination] = frame.patch[source];
      canvas[destination + 1] = frame.patch[source + 1];
      canvas[destination + 2] = frame.patch[source + 2];
      canvas[destination + 3] = 255;
    }
  }
}

export function decodeGifBuffer(buffer: ArrayBuffer): DecodedGif {
  if (!isValidGifBytes(buffer)) throw new Error('This file does not have a valid GIF header.');
  const parsed = parseGIF(buffer);
  const { width, height } = parsed.lsd;
  if (!width || !height) throw new Error('The GIF has invalid canvas dimensions.');

  const patches = decompressFrames(parsed, true);
  if (!patches.length) throw new Error('The GIF contains no image frames.');
  const imageFrames = parsed.frames.filter((frame) => 'image' in frame);
  const frames: DecodedFrame[] = [];
  const canvas = new Uint8ClampedArray(width * height * 4);
  let hasTransparency = false;

  for (const [index, frame] of patches.entries()) {
    const snapshot = frame.disposalType === 3 ? canvas.slice() : undefined;
    applyPatch(canvas, width, height, frame, false);
    const rgba = canvas.slice();
    hasTransparency ||= frame.transparentIndex >= 0
      || rgba.some((value, offset) => offset % 4 === 3 && value === 0);

    const rawDelayMs = (imageFrames[index].gce?.delay ?? 0) * 10;
    // Match browser playback for missing and one-centisecond delays.
    const delayMs = rawDelayMs < 20 ? 100 : rawDelayMs;
    frames.push({ rgba, delayMs, rawDelayMs });

    if (snapshot) canvas.set(snapshot);
    else if (frame.disposalType === 2) applyPatch(canvas, width, height, frame, true);
  }

  const frameDelaysMs = frames.map(({ delayMs }) => delayMs);
  const totalDurationMs = frameDelaysMs.reduce((total, delay) => total + delay, 0);
  return {
    metadata: {
      width, height, frameCount: frames.length, frameDelaysMs, totalDurationMs,
      averageFps: frames.length * 1000 / totalDurationMs,
      hasTransparency, fileSizeBytes: buffer.byteLength,
    },
    frames,
  };
}

export async function frameRgbaToPngBlob(rgba: Uint8ClampedArray, width: number, height: number): Promise<Blob> {
  if (rgba.length !== width * height * 4) throw new Error('RGBA data does not match the frame dimensions.');
  const canvas = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(width, height)
    : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('A 2D canvas is required to export a PNG.');
  const image = context.createImageData(width, height);
  image.data.set(rgba);
  context.putImageData(image, 0, 0);
  if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/png' });

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The browser could not export this frame as a PNG.'));
    }, 'image/png');
  });
}
