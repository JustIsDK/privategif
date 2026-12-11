import { describe, expect, it, vi } from 'vitest';
import { TARGET_SOLVER_MAX_PASSES } from '../../src/config/site';
import { DEFAULT_PROCESSING_OPTIONS } from '../../src/config/tools';
import { solveForTargetSize } from '../../src/lib/gif/targetSolver';
import type { GifMetadata, SolverProgress } from '../../src/lib/gif/types';

const meta: GifMetadata = {
  width: 200, height: 100, frameCount: 8, frameDelaysMs: Array<number>(8).fill(80),
  totalDurationMs: 640, averageFps: 12.5, hasTransparency: true, fileSizeBytes: 500,
};
const defaults = {
  inputBlob: new Blob([new Uint8Array(meta.fileSizeBytes)]),
  meta,
  baseOptions: DEFAULT_PROCESSING_OPTIONS,
  targetBytes: 100,
  allowFrameDrop: false,
  allowScaleDown: false,
};
const fileWithSize = (size: number) => new File([new Uint8Array(size)], 'output.gif', { type: 'image/gif' });
const runnerForSizes = (...sizes: number[]) => vi.fn(async (_input: Blob, _command: string) =>
  fileWithSize(sizes.shift() ?? 180));

describe('solveForTargetSize', () => {
  it('returns after the gentle pass when it reaches the exact budget', async () => {
    const runner = runnerForSizes(100);
    const result = await solveForTargetSize({ ...defaults, runner });
    expect(result).toMatchObject({ achievedTarget: true, passes: 1, options: { lossy: 20, colors: 256 } });
    expect(result.file.size).toBe(100);
    expect(runner).toHaveBeenCalledWith(defaults.inputBlob, expect.stringContaining('--lossy=20'));
  });

  it.each([[90, 32], [105, 45]])('checks a gentler midpoint (output %i bytes)', async (refinementSize, selectedLossy) => {
    const runner = runnerForSizes(135, 80, refinementSize);
    const onProgress = vi.fn<(progress: SolverProgress) => void>();
    const result = await solveForTargetSize({ ...defaults, runner, onProgress });
    expect(runner.mock.calls[2][1]).toContain('--lossy=32');
    expect(result).toMatchObject({ achievedTarget: true, passes: 3, options: { lossy: selectedLossy } });
    expect(onProgress.mock.calls.map(([progress]) => progress.stage)).toEqual(['gentle', 'quality', 'refinement']);
  });

  it('falls back to dropping every second frame and preserves delays', async () => {
    const runner = vi.fn(async (_input: Blob, command: string) => fileWithSize(command.includes('#2') ? 95 : 140));
    const result = await solveForTargetSize({ ...defaults, allowFrameDrop: true, runner });
    expect(result).toMatchObject({
      achievedTarget: true, passes: 8, keptFrameCount: 4,
      options: { dropEvery: 2, lossy: 80, colors: 128 },
    });
    expect(result.command).toContain('-d16 #0 #2 #4 #6');
  });

  it('tries resize after exhausting the quality and frame-drop stages within ten passes', async () => {
    const runner = vi.fn(async (_input: Blob, command: string) => fileWithSize(command.includes('--resize 100x50') ? 100 : 160));
    const onProgress = vi.fn<(progress: SolverProgress) => void>();
    const result = await solveForTargetSize({ ...defaults, allowFrameDrop: true, allowScaleDown: true, runner, onProgress });
    expect(onProgress.mock.calls.map(([progress]) => progress.stage)).toEqual([
      'gentle', 'quality', 'quality', 'quality',
      'frame-drop', 'frame-drop', 'frame-drop',
      'scale-down', 'scale-down', 'scale-down',
    ]);
    expect(result).toMatchObject({ achievedTarget: true, passes: TARGET_SOLVER_MAX_PASSES });
    expect(result.command).toContain('--resize 100x50');
  });

  it('scales the cropped/resized dimensions, uses a 48 px floor and skips frame drop for short GIFs', async () => {
    const runner = vi.fn(async (_input: Blob, command: string) => fileWithSize(command.includes('--resize 64x48') ? 90 : 160));
    const result = await solveForTargetSize({
      ...defaults, meta: { ...meta, height: 110, frameCount: 5 }, allowFrameDrop: true, allowScaleDown: true, runner,
      baseOptions: {
        ...defaults.baseOptions,
        crop: { x: 10, y: 5, width: 160, height: 100 },
        resizeMode: 'width', resizeWidth: 80,
      },
    });
    expect(result).toMatchObject({ achievedTarget: true, passes: 8, keptFrameCount: 5 });
    expect(result.command).toContain('--crop 10,5+160x100 --resize 64x48');
  });

  it('returns the smallest result across all enabled stages when the target is unreachable', async () => {
    const runner = runnerForSizes(180, 135, 150, 140, 115, 151, 139, 132, 120, 126);
    const result = await solveForTargetSize({ ...defaults, allowFrameDrop: true, allowScaleDown: true, runner });
    expect(result).toMatchObject({ achievedTarget: false, passes: 10 });
    expect(result.file.size).toBe(115);
    expect(result.appliedSummary).toContain('Target not reached');
  });

  it('does not start when already aborted', async () => {
    const controller = new AbortController();
    const runner = runnerForSizes(50);
    controller.abort();
    await expect(solveForTargetSize({ ...defaults, runner, signal: controller.signal })).rejects.toHaveProperty('name', 'AbortError');
    expect(runner).not.toHaveBeenCalled();
  });

  it('discards an aborted pass without publishing progress', async () => {
    const controller = new AbortController();
    let complete!: (file: File) => void;
    const runner = vi.fn(() => new Promise<File>((resolve) => { complete = resolve; }));
    const onProgress = vi.fn();
    const solving = solveForTargetSize({ ...defaults, runner, onProgress, signal: controller.signal });
    controller.abort();
    complete(fileWithSize(80));
    await expect(solving).rejects.toHaveProperty('name', 'AbortError');
    expect(runner).toHaveBeenCalledTimes(1);
    expect(onProgress).not.toHaveBeenCalled();
  });
});
