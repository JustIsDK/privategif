import { TARGET_SOLVER_MAX_PASSES } from '../../config/site';
import { buildGifsicleCommand, getEffectiveDimensions } from './commandBuilder';
import { runGifsiclePass } from './engine';
import { formatBytes } from './format';
import type { GifMetadata, ProcessingOptions, ProcessingResult, RunnerFn, SolverProgress, SolverResult } from './types';

const QUALITY_LADDER = [[45, 256], [80, 256], [120, 128], [160, 96], [200, 64], [200, 32]] as const;
const FRAME_DROP_LADDER = [[80, 128], [160, 64], [200, 32]] as const;
const SCALE_LADDER = [[0.8, 140, 96], [0.65, 200, 48], [0.5, 200, 48]] as const;

interface SolverOptions {
  inputBlob: Blob;
  meta: GifMetadata;
  baseOptions: ProcessingOptions;
  targetBytes: number;
  allowFrameDrop: boolean;
  allowScaleDown: boolean;
  runner?: RunnerFn;
  onProgress?: (progress: SolverProgress) => void;
  signal?: AbortSignal;
}

interface Candidate extends ProcessingResult {
  options: ProcessingOptions;
}

export async function solveForTargetSize({
  inputBlob, meta, baseOptions, targetBytes, allowFrameDrop, allowScaleDown,
  runner = runGifsiclePass, onProgress, signal,
}: SolverOptions): Promise<SolverResult> {
  signal?.throwIfAborted();
  if (!Number.isFinite(targetBytes) || targetBytes < 1) throw new RangeError('Target size must be at least one byte.');

  let passes = 0;
  const seen = new Set<string>();
  const tried: Candidate[] = [];
  const fits = (candidate: Candidate) => candidate.file.size <= targetBytes;
  const withQuality = (lossy: number, colors: number): ProcessingOptions => ({
    ...baseOptions,
    lossy: Math.max(baseOptions.lossy, lossy),
    colors: Math.min(baseOptions.colors, colors),
  });

  async function run(options: ProcessingOptions, stage: SolverProgress['stage']): Promise<Candidate | undefined> {
    signal?.throwIfAborted();
    const result = buildGifsicleCommand(options, meta);
    if (passes >= TARGET_SOLVER_MAX_PASSES || seen.has(result.command)) return;
    seen.add(result.command);
    let file: File;
    try {
      file = await runner(inputBlob, result.command);
    } finally {
      signal?.throwIfAborted();
    }
    passes++;
    const candidate = { ...result, file, options };
    tried.push(candidate);
    onProgress?.({ pass: passes, maxPasses: TARGET_SOLVER_MAX_PASSES, stage, outputBytes: file.size, targetBytes });
    signal?.throwIfAborted();
    return candidate;
  }

  function finish(candidate: Candidate): SolverResult {
    const achievedTarget = fits(candidate);
    const { options, file } = candidate;
    const changes = [
      `lossy ${options.lossy}`,
      `up to ${options.colors} colors`,
    ];
    if (options.dropEvery > 1) changes.push(`kept every ${options.dropEvery} frames`);
    if (options.resizeMode !== 'none') {
      const { width, height } = getEffectiveDimensions(options, meta);
      changes.push(`${width}×${height} px`);
    }
    const status = achievedTarget ? 'Target met' : 'Target not reached';
    return {
      ...candidate, achievedTarget, passes,
      appliedSummary: `${status} · ${formatBytes(file.size)} / ${formatBytes(targetBytes)} · ${changes.join(', ')}`,
    };
  }

  const gentle = await run(withQuality(20, baseOptions.colors), 'gentle');
  if (!gentle) throw new Error('The solver could not run its first compression pass.');
  if (fits(gentle)) return finish(gentle);

  const canDrop = allowFrameDrop && meta.frameCount >= 6;
  const fallbackDropEvery = canDrop ? Math.max(baseOptions.dropEvery, 2) as ProcessingOptions['dropEvery'] : baseOptions.dropEvery;
  const dimensions = getEffectiveDimensions(baseOptions, meta);
  const scaleOptions = allowScaleDown ? SCALE_LADDER.flatMap(([factor, lossy, colors]) => {
    // Apply the 48 px floor without enlarging an already smaller dimension.
    const width = Math.min(dimensions.width, Math.max(48, Math.round(dimensions.width * factor)));
    const height = Math.min(dimensions.height, Math.max(48, Math.round(dimensions.height * factor)));
    if (width === dimensions.width && height === dimensions.height) return [];
    return [{
      ...baseOptions, lossy, colors, dropEvery: fallbackDropEvery,
      resizeMode: 'exact' as const, resizeWidth: width, resizeHeight: height,
    }];
  }) : [];

  // Reserve all enabled fallback passes. Space the remaining quality probes across the ladder.
  const qualityBudget = TARGET_SOLVER_MAX_PASSES - 1 - scaleOptions.length
    - (canDrop ? FRAME_DROP_LADDER.length : 0);
  const qualitySteps = Math.min(qualityBudget, QUALITY_LADDER.length);
  let previous = gentle;
  for (let step = 0; step < qualitySteps; step++) {
    const index = qualitySteps <= 1
      ? QUALITY_LADDER.length - 1
      : Math.round(step * (QUALITY_LADDER.length - 1) / (qualitySteps - 1));
    const [lossy, colors] = QUALITY_LADDER[index];
    const candidate = await run(withQuality(lossy, colors), 'quality');
    if (!candidate) continue;
    if (fits(candidate)) {
      const midpoint = withQuality(
        Math.floor((previous.options.lossy + candidate.options.lossy) / 2),
        Math.ceil((previous.options.colors + candidate.options.colors) / 2),
      );
      const refined = await run(midpoint, 'refinement');
      return finish(refined && fits(refined) ? refined : candidate);
    }
    previous = candidate;
  }

  if (canDrop) {
    const dropEvery = baseOptions.dropEvery === 1 ? 2 : baseOptions.dropEvery;
    for (const [lossy, colors] of FRAME_DROP_LADDER) {
      const candidate = await run({ ...baseOptions, lossy, colors, dropEvery }, 'frame-drop');
      if (candidate && fits(candidate)) return finish(candidate);
    }
  }

  for (const options of scaleOptions) {
    const candidate = await run(options, 'scale-down');
    if (candidate && fits(candidate)) return finish(candidate);
  }

  return finish(tried.reduce((smallest, candidate) => candidate.file.size < smallest.file.size ? candidate : smallest));
}
