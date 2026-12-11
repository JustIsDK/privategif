import { LARGE_FILE_O1_THRESHOLD_BYTES } from '../../config/site';
import type { CropRect, GifMetadata, ProcessingOptions } from './types';

type CommandMetadata = Pick<GifMetadata, 'width' | 'height' | 'frameCount' | 'frameDelaysMs' | 'fileSizeBytes'>;
const MAX_GIF_DIMENSION = 65535;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function integer(value: number, fallback: number): number {
  return Number.isNaN(value) ? fallback : Math.round(value);
}

export function clampCrop(crop: CropRect, width: number, height: number): CropRect {
  const x = clamp(integer(crop.x, 0), 0, width - 1);
  const y = clamp(integer(crop.y, 0), 0, height - 1);
  return {
    x, y,
    width: clamp(integer(crop.width, 1), 1, width - x),
    height: clamp(integer(crop.height, 1), 1, height - y),
  };
}

function resizeDimension(value: number | undefined, fallback: number): number {
  return clamp(integer(value ?? fallback, fallback), 1, MAX_GIF_DIMENSION);
}

function resizeParameters(options: ProcessingOptions, width: number, height: number) {
  return {
    width: resizeDimension(options.resizeWidth, width),
    height: resizeDimension(options.resizeHeight, height),
  };
}

export function getEffectiveDimensions(options: ProcessingOptions, meta: Pick<GifMetadata, 'width' | 'height'>) {
  const { width, height } = options.crop ? clampCrop(options.crop, meta.width, meta.height) : meta;
  const bounds = resizeParameters(options, width, height);
  if (options.resizeMode === 'none') return { width, height };
  if (options.resizeMode === 'exact') return bounds;
  const factor = options.resizeMode === 'width' ? bounds.width / width
    : options.resizeMode === 'height' ? bounds.height / height
      : Math.min(1, bounds.width / width, bounds.height / height);
  return { width: resizeDimension(width * factor, width), height: resizeDimension(height * factor, height) };
}

export function buildGifsicleCommand(options: ProcessingOptions, meta: CommandMetadata): {
  command: string;
  keptFrameCount: number;
  effectiveOptLevel: 1 | 2 | 3;
} {
  const tokens = ['-U'];
  const crop = options.crop && clampCrop(options.crop, meta.width, meta.height);
  if (crop && (crop.x || crop.y || crop.width !== meta.width || crop.height !== meta.height)) {
    tokens.push('--crop', `${crop.x},${crop.y}+${crop.width}x${crop.height}`);
  }
  if (options.trimTransparency) tokens.push('--crop-transparency');

  const { width, height } = resizeParameters(options, crop?.width ?? meta.width, crop?.height ?? meta.height);
  switch (options.resizeMode) {
    case 'fit': tokens.push('--resize-fit', `${width}x${height}`); break;
    case 'exact': tokens.push('--resize', `${width}x${height}`); break;
    case 'width': tokens.push('--resize', `${width}x_`); break;
    case 'height': tokens.push('--resize', `_x${height}`); break;
  }

  tokens.push('input.gif');
  const speed = Number.isNaN(options.speedMultiplier) ? 1 : clamp(options.speedMultiplier, 0.25, 4);
  const frameCount = Math.max(1, meta.frameCount);
  let keptFrameCount = frameCount;
  if (options.dropEvery > 1 || options.reverse || Math.abs(speed - 1) > 0.001) {
    const keptFrames: { index: number; delay: number }[] = [];
    for (let index = 0; index < frameCount; index += options.dropEvery) {
      let ms = 0;
      const end = Math.min(frameCount, index + options.dropEvery);
      for (let frame = index; frame < end; frame++) ms += meta.frameDelaysMs[frame] ?? 100;
      const delay = clamp(Math.round(ms / speed / 10), 2, 65535);
      keptFrames.push({ index, delay });
    }
    if (options.reverse) keptFrames.reverse();
    keptFrameCount = keptFrames.length;
    let lastDelay: number | undefined;
    for (const { index, delay } of keptFrames) {
      if (delay !== lastDelay) tokens.push(`-d${delay}`);
      tokens.push(`#${index}`);
      lastDelay = delay;
    }
  }

  const effectiveOptLevel = options.optimizationLevel ?? (meta.fileSizeBytes >= LARGE_FILE_O1_THRESHOLD_BYTES ? 1 : 2);
  tokens.push(`-O${effectiveOptLevel}`);
  const lossy = clamp(integer(options.lossy, 0), 0, 200);
  const colors = clamp(integer(options.colors, 256), 2, 256);
  if (lossy > 0) tokens.push(`--lossy=${lossy}`);
  if (colors < 256) tokens.push(`--colors=${colors}`);
  tokens.push('-o', '/out/output.gif');
  return { command: tokens.join(' '), keptFrameCount, effectiveOptLevel };
}
