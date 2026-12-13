import { DEFAULT_GITHUB_ISSUES_URL, FEEDBACK_MAX_DIAGNOSTICS_LENGTH, FEEDBACK_MAX_EMAIL_LENGTH, FEEDBACK_MAX_MESSAGE_LENGTH } from '../../config/site';

export const feedbackCategories = { bug: 'Bug', feature: 'Feature idea', limit: 'Platform limit' } as const;
export type FeedbackCategory = keyof typeof feedbackCategories;

export interface FeedbackDiagnostics {
  toolKey?: string;
  route: string;
  viewport?: string;
  userAgent?: string;
  gifWidth?: number;
  gifHeight?: number;
  gifFrames?: number;
  gifBytes?: number;
  gifTransparent?: boolean;
  errorMessage?: string;
}

export interface FeedbackSubmission {
  category: FeedbackCategory;
  message: string;
  email?: string;
  includeDiagnostics: boolean;
  diagnostics?: FeedbackDiagnostics;
  website?: string;
}

const textFields = ['route', 'toolKey', 'viewport', 'userAgent', 'errorMessage'] as const;
const numberFields = ['gifWidth', 'gifHeight', 'gifFrames', 'gifBytes'] as const;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function formatDiagnosticsText(d: FeedbackDiagnostics): string {
  return [
    ['Page', d.route], ['Tool', d.toolKey], ['Viewport', d.viewport], ['Browser', d.userAgent],
    ['GIF dimensions', d.gifWidth !== undefined && d.gifHeight !== undefined ? `${d.gifWidth} × ${d.gifHeight} px` : undefined],
    ['GIF frames', d.gifFrames], ['GIF bytes', d.gifBytes],
    ['GIF transparency', d.gifTransparent === undefined ? undefined : d.gifTransparent ? 'Yes' : 'No'],
    ['Error', d.errorMessage],
  ].filter(([, value]) => value !== undefined && value !== '').map(([label, value]) => `${label}: ${value}`).join('\n');
}

export function formatFeedbackReportText(submission: FeedbackSubmission): string {
  return [
    `PrivateGIF feedback — ${feedbackCategories[submission.category]}`,
    submission.message.trim(),
    submission.email?.trim() && `Reply email: ${submission.email.trim()}`,
    submission.includeDiagnostics && submission.diagnostics && formatDiagnosticsText(submission.diagnostics),
  ].filter(Boolean).join('\n\n');
}

function safeParseUrl(value: string): URL | undefined {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

export function buildGitHubIssueUrl(baseUrl: string, submission: FeedbackSubmission): string {
  const configured = safeParseUrl(baseUrl);
  const url = configured?.protocol === 'https:' ? configured : new URL(DEFAULT_GITHUB_ISSUES_URL);
  url.searchParams.set('title', `PrivateGIF — ${feedbackCategories[submission.category]}`);
  // Reply emails are intended for private delivery.
  const report = formatFeedbackReportText({ ...submission, email: undefined });
  let body = '';
  let encodedLength = 0;
  url.searchParams.set('body', '');
  const budget = Math.max(0, 8000 - url.href.length - 12);
  for (const character of report) {
    const length = new URLSearchParams({ x: character }).toString().length - 2;
    if (encodedLength + length > budget) {
      body += '…';
      break;
    }
    body += character;
    encodedLength += length;
  }
  url.searchParams.set('body', body);
  return url.href;
}

export function validateFeedbackPayload(raw: unknown):
  | { ok: true; data: FeedbackSubmission; isSpam: boolean }
  | { ok: false; error: string; status: number } {
  const invalid = (error: string) => ({ ok: false as const, error, status: 400 });
  if (!isRecord(raw)) return invalid('Enter a valid feedback report.');
  const { category, includeDiagnostics } = raw;
  if (typeof category !== 'string' || !Object.hasOwn(feedbackCategories, category)) return invalid('Choose a feedback category.');
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (!message) return invalid('Enter a description.');
  if (message.length > FEEDBACK_MAX_MESSAGE_LENGTH) return invalid('Your description is too long.');
  if (raw.email !== undefined && typeof raw.email !== 'string') return invalid('Enter a valid reply email.');
  const email = typeof raw.email === 'string' ? raw.email.trim() : undefined;
  if (email && (email.length > FEEDBACK_MAX_EMAIL_LENGTH || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return invalid('Enter a valid reply email.');
  }
  if (typeof includeDiagnostics !== 'boolean') return invalid('Choose whether to include diagnostics.');
  let diagnostics: FeedbackDiagnostics | undefined;
  if (includeDiagnostics && raw.diagnostics !== undefined) {
    const input = raw.diagnostics;
    if (!isRecord(input) || typeof input.route !== 'string' || !input.route.trim()) return invalid('Invalid diagnostics.');
    diagnostics = { route: input.route };
    for (const key of textFields) {
      const value = input[key];
      if (value === undefined) continue;
      if (typeof value !== 'string') return invalid('Invalid diagnostics.');
      diagnostics[key] = value;
    }
    for (const key of numberFields) {
      const value = input[key];
      if (value === undefined) continue;
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return invalid('Invalid diagnostics.');
      diagnostics[key] = value;
    }
    if (input.gifTransparent !== undefined) {
      if (typeof input.gifTransparent !== 'boolean') return invalid('Invalid diagnostics.');
      diagnostics.gifTransparent = input.gifTransparent;
    }
    if (formatDiagnosticsText(diagnostics).length > FEEDBACK_MAX_DIAGNOSTICS_LENGTH) return invalid('Diagnostics are too long.');
  }
  const website = typeof raw.website === 'string' ? raw.website : undefined;
  return { ok: true, data: { category: category as FeedbackCategory, message, email: email || undefined, includeDiagnostics, diagnostics }, isSpam: Boolean(website?.trim()) };
}

export function detectWebhookKind(webhookUrl: string): 'discord' | 'feishu' | 'generic' {
  const url = safeParseUrl(webhookUrl);
  if (!url) return 'generic';
  if (['discord.com', 'discordapp.com'].includes(url.hostname) && url.pathname.startsWith('/api/webhooks/')) return 'discord';
  if (['open.feishu.cn', 'open.larksuite.com'].includes(url.hostname) && url.pathname.startsWith('/open-apis/bot/v2/hook/')) return 'feishu';
  return 'generic';
}

export function buildWebhookRequestBody(kind: ReturnType<typeof detectWebhookKind>, submission: FeedbackSubmission): Record<string, unknown> {
  const report = formatFeedbackReportText(submission);
  if (kind === 'discord') {
    const colors = { bug: 0xdc2626, feature: 0x2563eb, limit: 0xd97706 };
    return {
      allowed_mentions: { parse: [] },
      embeds: [{ color: colors[submission.category], description: report.slice(0, 4096) }],
    };
  }
  if (kind === 'feishu') return { msg_type: 'text', content: { text: report } };
  return {
    source: 'PrivateGIF', category: submission.category, message: submission.message,
    email: submission.email, diagnostics: submission.includeDiagnostics ? submission.diagnostics : undefined, text: report,
  };
}
