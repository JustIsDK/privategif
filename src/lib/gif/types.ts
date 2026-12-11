export interface GifMetadata {
  width: number;
  height: number;
  frameCount: number;
  frameDelaysMs: readonly number[];
  totalDurationMs: number;
  averageFps: number;
  hasTransparency: boolean;
  fileSizeBytes: number;
}

export interface DecodedFrame {
  rgba: Uint8ClampedArray;
  delayMs: number;
  rawDelayMs: number;
}

export interface DecodedGif {
  metadata: GifMetadata;
  frames: DecodedFrame[];
}

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeMode = 'none' | 'fit' | 'exact' | 'width' | 'height';

export interface ProcessingOptions {
  crop?: CropRect;
  trimTransparency?: boolean;
  resizeMode: ResizeMode;
  resizeWidth?: number;
  resizeHeight?: number;
  dropEvery: 1 | 2 | 3 | 4;
  reverse: boolean;
  speedMultiplier: number;
  /** Omit to select O2 normally and O1 for large inputs. */
  optimizationLevel?: 1 | 2 | 3;
  lossy: number;
  colors: number;
}

export interface ProcessingResult {
  file: File;
  command: string;
  keptFrameCount: number;
  effectiveOptLevel: 1 | 2 | 3;
}

export interface SolverProgress {
  pass: number;
  maxPasses: number;
  stage: 'gentle' | 'quality' | 'refinement' | 'frame-drop' | 'scale-down';
  outputBytes: number;
  targetBytes: number;
}

export interface SolverResult extends ProcessingResult {
  options: ProcessingOptions;
  achievedTarget: boolean;
  passes: number;
  appliedSummary: string;
}

export type RunnerFn = (inputBlob: Blob, command: string) => Promise<File>;
