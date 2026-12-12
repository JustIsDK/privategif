export const SITE_NAME = 'PrivateGIF';
export const DEFAULT_SITE_URL = 'https://privategif.com';
export const SITE_URL = import.meta.env?.SITE || DEFAULT_SITE_URL;
export const DEFAULT_OG_IMAGE = '/samples/qa-bug-repro.gif';

// Binary size thresholds in bytes. Warn at 50 MiB and reject above 100 MiB.
export const SOFT_FILE_SIZE_WARN_BYTES = 50 * 1024 * 1024;
export const HARD_FILE_SIZE_LIMIT_BYTES = 100 * 1024 * 1024;
// Select O1 at or above 8 MiB when the optimization level is automatic.
export const LARGE_FILE_O1_THRESHOLD_BYTES = 8 * 1024 * 1024;
// Maximum Gifsicle calls per solver run, including any refinement.
export const TARGET_SOLVER_MAX_PASSES = 10;

interface SampleGif {
  path: `/samples/${string}.gif`;
  name: string;
  description: string;
  width: number;
  height: number;
  frameCount: number;
  hasTransparency: boolean;
}

export const SAMPLE_GIFS = [
  {
    path: '/samples/transparent-emoji.gif',
    name: 'Bouncing mascot',
    description: 'A colorful looping mascot on a transparent canvas.',
    width: 256, height: 256, frameCount: 16, hasTransparency: true,
  },
  {
    path: '/samples/qa-bug-repro.gif',
    name: 'Dashboard bug report',
    description: 'A cursor clicks a dashboard control and triggers a toast.',
    width: 640, height: 360, frameCount: 24, hasTransparency: false,
  },
  {
    path: '/samples/neon-badge-transparent.gif',
    name: 'Neon badge',
    description: 'A bright animated ring with dark details and transparent edges.',
    width: 200, height: 200, frameCount: 14, hasTransparency: true,
  },
] as const satisfies readonly SampleGif[];

// Feedback is sent only when the user submits the form.
export const FEEDBACK_ENDPOINT = '/api/feedback';
// Set PUBLIC_GITHUB_ISSUES_URL to override the default public repository new-issue URL.
export const DEFAULT_GITHUB_ISSUES_URL = 'https://github.com/JustIsDK/privategif/issues/new';
export const GITHUB_ISSUES_URL = import.meta.env?.PUBLIC_GITHUB_ISSUES_URL || DEFAULT_GITHUB_ISSUES_URL;
// Maximum lengths in UTF-16 code units.
export const FEEDBACK_MAX_MESSAGE_LENGTH = 2000;
export const FEEDBACK_MAX_EMAIL_LENGTH = 160;
export const FEEDBACK_MAX_DIAGNOSTICS_LENGTH = 1500;
