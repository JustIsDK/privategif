import { describe, expect, it } from 'vitest';
import { LARGE_FILE_O1_THRESHOLD_BYTES } from '../../src/config/site';
import { DEFAULT_PROCESSING_OPTIONS as defaults } from '../../src/config/tools';
import { buildGifsicleCommand } from '../../src/lib/gif/commandBuilder';
import { buildOutputFilename, formatBytes, formatDuration, formatReduction } from '../../src/lib/gif/format';
import type { ProcessingOptions, ResizeMode } from '../../src/lib/gif/types';

const meta = { width: 256, height: 128, frameCount: 5, frameDelaysMs: [40, 80, 100, 60, 20], fileSizeBytes: 128_000 };
const build = (options: Partial<ProcessingOptions> = {}) => buildGifsicleCommand({ ...defaults, ...options }, meta);

describe('buildGifsicleCommand', () => {
  it('keeps simple compression free of per-frame selectors', () => {
    expect(build({ lossy: 40 })).toEqual({
      command: '-U input.gif -O2 --lossy=40 -o /out/output.gif',
      keptFrameCount: 5,
      effectiveOptLevel: 2,
    });
  });

  it('rounds and clamps crops inside the canvas and puts unoptimize first', () => {
    expect(build({
      crop: { x: -17, y: 110.4, width: 300, height: 200 },
      trimTransparency: true,
      resizeMode: 'fit',
      resizeWidth: 128,
      resizeHeight: 128,
    }).command).toMatch(/^-U --crop 0,110\+256x18 --crop-transparency --resize-fit 128x128 input\.gif/);
    expect(build({ crop: { x: 256, y: 129, width: 0, height: 0 } }).command).toContain('--crop 255,127+1x1');
    expect(build({ crop: { x: 0, y: 0, width: 256, height: 128 } }).command).not.toContain('--crop');
  });

  it.each<[ResizeMode, string]>([
    ['none', ''],
    ['fit', '--resize-fit 100x50'],
    ['exact', '--resize 100x50'],
    ['width', '--resize 100x_'],
    ['height', '--resize _x50'],
  ])('handles %s resize', (resizeMode, expected) => {
    const { command } = build({ resizeMode, resizeWidth: 100, resizeHeight: 50 });
    expect(command).toBe(`-U ${expected ? `${expected} ` : ''}input.gif -O2 -o /out/output.gif`);
  });

  it('doubles or halves delays and clamps short output delays', () => {
    expect(build({ speedMultiplier: 0.5 }).command).toContain('-d8 #0 -d16 #1 -d20 #2 -d12 #3 -d4 #4');
    expect(build({ speedMultiplier: 2 }).command).toContain('-d2 #0 -d4 #1 -d5 #2 -d3 #3 -d2 #4');
    expect(build({ speedMultiplier: 1.0005 }).command).not.toContain('#');
  });

  it('reverses frame order while keeping each frame delay', () => {
    expect(build({ reverse: true }).command).toContain('-d2 #4 -d6 #3 -d10 #2 -d8 #1 -d4 #0');
  });

  it('accumulates dropped frame delays and honors the last unpaired frame', () => {
    const { command, keptFrameCount } = build({ dropEvery: 2 });
    expect(command).toContain('-d12 #0 -d16 #2 -d2 #4');
    expect(keptFrameCount).toBe(3);
    const duration = [...command.matchAll(/-d(\d+)/g)].reduce((sum, match) => sum + Number(match[1]) * 10, 0);
    expect(duration).toBe(meta.frameDelaysMs.reduce((sum, delay) => sum + delay, 0));
  });

  it('only emits a new delay token if a selected frame changes delay', () => {
    const { command } = buildGifsicleCommand({ ...defaults, speedMultiplier: 0.5 }, {
      ...meta, frameDelaysMs: [40, 40, 40, 40, 40],
    });
    expect(command).toContain('-d8 #0 #1 #2 #3 #4');
  });

  it('automatically uses O1 for large sources and accepts an explicit override', () => {
    const large = { ...meta, fileSizeBytes: LARGE_FILE_O1_THRESHOLD_BYTES };
    expect(buildGifsicleCommand(defaults, large)).toMatchObject({ effectiveOptLevel: 1 });
    expect(buildGifsicleCommand({ ...defaults, optimizationLevel: 2 }, large).command).toContain('-O2');
    expect(buildGifsicleCommand({ ...defaults, optimizationLevel: 3 }, large).command).toContain('-O3');
  });

  it('clamps lossy and colors', () => {
    expect(build({ lossy: 999, colors: 0 }).command).toContain('--lossy=200 --colors=2');
    expect(build({ lossy: -1, colors: 300 }).command).not.toMatch(/--lossy|--colors/);
  });
});

describe('output formatting', () => {
  it('builds output names using the source basename', () => {
    expect(buildOutputFilename('C:\\clips\\demo.v2.GIF')).toBe('demo.v2-optimized.gif');
    expect(buildOutputFilename('/tmp/demo', 'frame-001', '.png')).toBe('demo-frame-001.png');
    expect(buildOutputFilename('.gif', '', 'zip')).toBe('animation.zip');
  });

  it('formats size, time and file-size change', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatDuration(280)).toBe('280 ms');
    expect(formatDuration(1280)).toBe('1.28 s');
    expect(formatReduction(400, 100)).toBe('75%');
    expect(formatReduction(100, 125)).toBe('-25%');
  });
});
