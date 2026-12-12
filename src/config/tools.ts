import type { ProcessingOptions } from '../lib/gif/types';

export type ToolKey = 'home' | 'discord' | 'slack' | 'target-size' | 'crop' | 'speed' | 'extractor';
export type StageTab = 'compare' | 'discord' | 'slack' | 'crop' | 'frames';
export type StudioSection = 'presets' | 'target' | 'crop' | 'speed' | 'compress' | 'frames';

export interface ToolPreset {
  key: string;
  label: string;
  options?: Partial<ProcessingOptions>;
  targetBytes?: number;
  cropAspect?: '1:1' | '16:9' | '4:3' | 'circle';
  action?: 'export-frame' | 'export-all-frames';
}

export interface ToolConfig {
  key: ToolKey;
  route: `/${string}`;
  navLabel: string;
  shortTitle: string;
  seoTitle: string;
  seoDescription: string;
  heroTitle: string;
  heroSubtitle: string;
  defaultStageTab: StageTab;
  defaultSection: StudioSection;
  defaultOptions: ProcessingOptions;
  defaultPresetKey?: string;
  presets: readonly ToolPreset[];
  specsTable: readonly { label: string; value: string }[];
  faqs: readonly { question: string; answer: string }[];
  relatedKeys: readonly ToolKey[];
}

const KB = 1024;
const MB = KB * KB;

export const DEFAULT_PROCESSING_OPTIONS: Readonly<ProcessingOptions> = {
  resizeMode: 'none',
  dropEvery: 1,
  reverse: false,
  speedMultiplier: 1,
  lossy: 0,
  colors: 256,
};

function squareFit(size: number): Partial<ProcessingOptions> {
  return { resizeMode: 'fit', resizeWidth: size, resizeHeight: size };
}

export const TOOL_CONFIGS = {
  home: {
    key: 'home',
    route: '/',
    navLabel: 'Optimize',
    shortTitle: 'GIF Optimizer',
    seoTitle: 'Local GIF Optimizer and Editor | PrivateGIF',
    seoDescription: 'Compress, crop, resize, and edit animated GIFs in your browser. Compare the result and download it without uploading your file.',
    heroTitle: 'Optimize a GIF in your browser',
    heroSubtitle: 'Shrink an animation, adjust its canvas or timing, and compare it with the original.',
    defaultStageTab: 'compare',
    defaultSection: 'compress',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS, lossy: 40 },
    presets: [
      { key: 'balanced', label: 'Balanced compression', options: { lossy: 40, colors: 256 } },
      { key: 'fit-480', label: 'Fit within 480 × 480', options: squareFit(480) },
      { key: 'under-1mb', label: 'Under 1 MB', targetBytes: MB },
    ],
    specsTable: [
      { label: 'GIF palette', value: '2–256 colors per palette' },
      { label: 'Input size', value: '50 MB warning, 100 MB maximum' },
      { label: 'Animation speed', value: '0.25×–4× playback' },
    ],
    faqs: [
      { question: 'Where is my GIF processed?', answer: 'The GIF is decoded and edited in your browser. PrivateGIF does not upload it.' },
      { question: 'What should I try first to reduce file size?', answer: 'Start with balanced compression and compare the output. For a larger reduction, try smaller dimensions or fewer colors.' },
      { question: 'Can a GIF get larger after editing?', answer: 'Yes. Resizing or changing the frame sequence can make an already optimized GIF larger. Compare the byte counts before downloading.' },
      { question: 'Can I crop and compress in one edit?', answer: 'Yes. Set the crop and compression controls together, then generate a single output GIF.' },
    ],
    relatedKeys: ['target-size', 'crop', 'speed'],
  },
  discord: {
    key: 'discord',
    route: '/compress-gif-for-discord',
    navLabel: 'Discord',
    shortTitle: 'Discord GIF Compressor',
    seoTitle: 'Compress GIFs for Discord Emoji and Uploads | PrivateGIF',
    seoDescription: 'Fit an animated GIF to a 256 KB Discord emoji budget and preview its edges against light and dark chat backgrounds.',
    heroTitle: 'Compress a GIF for Discord',
    heroSubtitle: 'Prepare an animated emoji or chat attachment and check how its edges look in both Discord themes.',
    defaultStageTab: 'discord',
    defaultSection: 'presets',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS, ...squareFit(128) },
    defaultPresetKey: 'emoji',
    presets: [
      { key: 'emoji', label: 'Emoji · 256 KB', targetBytes: 256 * KB, options: squareFit(128) },
      { key: 'sticker-prep', label: 'Sticker prep · 512 KB', targetBytes: 512 * KB, options: { resizeMode: 'exact', resizeWidth: 320, resizeHeight: 320 } },
      { key: 'upload', label: 'Chat GIF · 10 MB', targetBytes: 10 * MB, options: { resizeMode: 'none' } },
    ],
    specsTable: [
      { label: 'Animated custom emoji', value: 'GIF under 256 KB. Discord recommends 128 × 128 px.' },
      { label: 'Animated sticker', value: 'APNG at 320 × 320 px, up to 512 KB' },
      { label: 'Chat GIF preset', value: '10 MB budget for a compact GIF attachment' },
    ],
    faqs: [
      { question: 'What size should I use for a Discord emoji?', answer: 'Use the 128 × 128 px fit preset and aim under 256 KB. Square art uses the preview area more fully.' },
      { question: 'Can I upload the sticker preset directly?', answer: 'The preset prepares a 320 × 320 GIF. Convert it to APNG and check the final file size before uploading an animated sticker.' },
      { question: 'Why check both Discord themes?', answer: 'Light and dark backgrounds can reveal different outlines and edge artifacts around transparent artwork.' },
      { question: 'What if the emoji is still too large?', answer: 'Try fewer colors or smaller dimensions. Keep fine details readable at the size an emoji appears in chat.' },
    ],
    relatedKeys: ['slack', 'target-size', 'crop'],
  },
  slack: {
    key: 'slack',
    route: '/compress-gif-for-slack',
    navLabel: 'Slack',
    shortTitle: 'Slack GIF Compressor',
    seoTitle: 'Compress GIFs for Slack Custom Emoji | PrivateGIF',
    seoDescription: 'Prepare an animated Slack emoji under 128 KB and preview it in messages and reaction pills on light and dark backgrounds.',
    heroTitle: 'Compress a GIF for Slack emoji',
    heroSubtitle: 'Make an animation small enough for a custom emoji and check that the artwork reads in a reaction.',
    defaultStageTab: 'slack',
    defaultSection: 'presets',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS, ...squareFit(128) },
    defaultPresetKey: 'emoji',
    presets: [
      { key: 'emoji', label: 'Slack Emoji · 128 KB', targetBytes: 128 * KB, options: squareFit(128) },
      { key: 'detail', label: 'Square High-Detail · 96 px', targetBytes: 128 * KB, options: { ...squareFit(96), colors: 256 } },
    ],
    specsTable: [
      { label: 'Custom emoji budget', value: 'Under 128 KB recommended' },
      { label: 'Artwork', value: 'Square artwork with a transparent background recommended' },
      { label: 'Animated GIF frame limit', value: 'Up to 50 frames' },
    ],
    faqs: [
      { question: 'What works best for a Slack emoji?', answer: 'Start with square artwork, a transparent background, and a GIF under 128 KB.' },
      { question: 'Why use the 96 px preset?', answer: 'A smaller canvas can free up bytes for color and detail while staying legible in a Slack reaction.' },
      { question: 'What if my GIF has more than 50 frames?', answer: 'Drop every second, third, or fourth frame, then check the output count. Slack accepts animated GIFs with up to 50 frames.' },
      { question: 'Will the transparent background remain?', answer: 'Yes. The preview shows the workspace background through transparent areas. Inspect the edges after compression.' },
    ],
    relatedKeys: ['discord', 'target-size', 'speed'],
  },
  'target-size': {
    key: 'target-size',
    route: '/compress-gif-to-target-size',
    navLabel: 'Target Size',
    shortTitle: 'Target Size Compressor',
    seoTitle: 'Compress a GIF to a Target File Size | PrivateGIF',
    seoDescription: 'Choose a GIF size limit in KB or MB. Try progressively stronger compression while controlling whether frames or dimensions may change.',
    heroTitle: 'Compress a GIF to a file-size limit',
    heroSubtitle: 'Choose a byte budget and control whether the solver may drop frames or shrink the canvas.',
    defaultStageTab: 'compare',
    defaultSection: 'target',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS },
    defaultPresetKey: '1mb',
    presets: [
      { key: '128kb', label: '128 KB', targetBytes: 128 * KB },
      { key: '256kb', label: '256 KB', targetBytes: 256 * KB },
      { key: '500kb', label: '500 KB', targetBytes: 500 * KB },
      { key: '1mb', label: '1 MB', targetBytes: MB },
      { key: '2mb', label: '2 MB', targetBytes: 2 * MB },
      { key: '5mb', label: '5 MB', targetBytes: 5 * MB },
      { key: '10mb', label: '10 MB', targetBytes: 10 * MB },
    ],
    specsTable: [
      { label: 'Size units', value: '1 KB = 1,024 bytes. 1 MB = 1,048,576 bytes.' },
      { label: 'Pass limit', value: 'Up to 10 attempts per target' },
      { label: 'Optional fallbacks', value: 'Frame thinning and smaller dimensions' },
    ],
    faqs: [
      { question: 'Will the file be exactly the size I enter?', answer: 'The number is a ceiling. The solver returns a result at or under it when a tested setting fits.' },
      { question: 'What happens if no result fits?', answer: 'You get the smallest result found and a summary showing how far it is from the target.' },
      { question: 'How can I keep every frame and the original dimensions?', answer: 'Leave frame drop and scale-down disabled, and leave crop and resize unset.' },
      { question: 'Why might frames or dimensions change?', answer: 'When enabled, those fallbacks can meet a tighter budget after palette and lossy compression alone fall short.' },
    ],
    relatedKeys: ['discord', 'slack', 'speed'],
  },
  crop: {
    key: 'crop',
    route: '/crop-gif-online',
    navLabel: 'Crop',
    shortTitle: 'GIF Cropper',
    seoTitle: 'Crop Animated GIFs Online | PrivateGIF',
    seoDescription: 'Crop an animated GIF to a custom rectangle or aspect ratio, or trim transparent margins in your browser.',
    heroTitle: 'Crop an animated GIF',
    heroSubtitle: 'Frame the part you want to keep, then inspect transparent edges before exporting.',
    defaultStageTab: 'crop',
    defaultSection: 'crop',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS },
    presets: [
      { key: 'square', label: 'Square · 1:1', cropAspect: '1:1' },
      { key: 'wide', label: 'Wide · 16:9', cropAspect: '16:9' },
      { key: 'standard', label: 'Standard · 4:3', cropAspect: '4:3' },
      { key: 'circle', label: 'Circle Guide', cropAspect: 'circle' },
      { key: 'trim', label: 'Trim Transparent Edges', options: { trimTransparency: true } },
    ],
    specsTable: [
      { label: 'Crop coordinates', value: 'Integer pixels inside the original canvas' },
      { label: 'Aspect guides', value: 'Free, 1:1, 16:9, 4:3 and circle' },
      { label: 'Transparency', value: 'Optional trim removes empty margins' },
    ],
    faqs: [
      { question: 'Does the crop apply to every frame?', answer: 'Yes. The same rectangle applies across the animation. Preview motion near the edges before exporting.' },
      { question: 'How do I trim transparent margins?', answer: 'Use Trim Transparent Edges to remove empty padding while keeping visible content across the animation.' },
      { question: 'Does the circle guide create a round GIF?', answer: 'The guide helps center artwork inside a square crop. The exported canvas stays rectangular.' },
      { question: 'Can I crop to a smaller file?', answer: 'A smaller canvas often helps. Use the target size tool for a specific byte budget.' },
    ],
    relatedKeys: ['home', 'target-size', 'extractor'],
  },
  speed: {
    key: 'speed',
    route: '/change-gif-speed',
    navLabel: 'Speed',
    shortTitle: 'GIF Speed Editor',
    seoTitle: 'Change GIF Speed or Reverse Playback | PrivateGIF',
    seoDescription: 'Slow down, speed up, or reverse an animated GIF. Drop frames while carrying their display time into the frames you keep.',
    heroTitle: 'Change GIF playback speed',
    heroSubtitle: 'Slow down a gesture, speed up a recording, reverse playback, or thin out the animation.',
    defaultStageTab: 'compare',
    defaultSection: 'speed',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS },
    presets: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map((speedMultiplier) => ({
      key: `speed-${speedMultiplier}`, label: `${speedMultiplier}×`, options: { speedMultiplier },
    })),
    specsTable: [
      { label: 'Playback range', value: '0.25×–4× original speed' },
      { label: 'Output delay', value: '10 ms increments, with a 20 ms minimum for edited delays' },
      { label: 'Frame thinning', value: 'Keep every second, third, or fourth frame' },
    ],
    faqs: [
      { question: 'What does 2× speed do?', answer: 'It halves each frame delay before GIF rounding and minimum-delay limits are applied.' },
      { question: 'Does dropping frames speed up playback?', answer: 'PrivateGIF adds dropped frame time to the preceding kept frame, preserving the pace within GIF timing limits.' },
      { question: 'Can I reverse and slow down together?', answer: 'Yes. The output reverses the selected frames and applies the new delay to each one.' },
      { question: 'Why are very fast GIFs sometimes slower than expected?', answer: 'GIF delays have 10 ms resolution, and browsers can treat very short delays differently. Edited frames use a minimum of 20 ms.' },
    ],
    relatedKeys: ['extractor', 'target-size', 'crop'],
  },
  extractor: {
    key: 'extractor',
    route: '/gif-frame-extractor',
    navLabel: 'Extract Frames',
    shortTitle: 'GIF Frame Extractor',
    seoTitle: 'Extract GIF Frames as PNG or ZIP | PrivateGIF',
    seoDescription: 'Scrub an animated GIF one frame at a time, save a full-canvas PNG, or download all frames in a ZIP archive.',
    heroTitle: 'Extract frames from a GIF',
    heroSubtitle: 'Find the frame you need on the timeline, then save it as PNG or export the full sequence as a ZIP.',
    defaultStageTab: 'frames',
    defaultSection: 'frames',
    defaultOptions: { ...DEFAULT_PROCESSING_OPTIONS },
    presets: [
      { key: 'single-png', label: 'Download Current Frame', action: 'export-frame' },
      { key: 'all-pngs', label: 'Download All Frames', action: 'export-all-frames' },
    ],
    specsTable: [
      { label: 'Single frame', value: 'PNG at the original GIF canvas size' },
      { label: 'Full sequence', value: 'ZIP containing individual PNG files in frame order' },
      { label: 'Pixel data', value: 'Full-canvas RGBA, including transparent areas' },
    ],
    faqs: [
      { question: 'Why is my exported frame larger than a GIF frame patch?', answer: 'The PNG shows the complete canvas as the animation displays it. GIFs can store only the pixels that change between frames.' },
      { question: 'Will PNG exports preserve transparency?', answer: 'Yes. Transparent areas are saved in the PNG alpha channel.' },
      { question: 'Can I download just one frame?', answer: 'Select the frame in the timeline and download the current frame as a PNG.' },
      { question: 'Does the ZIP preserve playback timing?', answer: 'The ZIP contains still images. Use the timeline to read each frame delay in milliseconds.' },
    ],
    relatedKeys: ['crop', 'speed', 'home'],
  },
} as const satisfies { [Key in ToolKey]: ToolConfig & { key: Key } };

export const TOOLS: readonly ToolConfig[] = Object.values(TOOL_CONFIGS);
