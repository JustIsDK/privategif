import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost } from '../../functions/api/feedback';
import {
  buildGitHubIssueUrl, buildWebhookRequestBody, detectWebhookKind, formatDiagnosticsText,
  formatFeedbackReportText, validateFeedbackPayload, type FeedbackSubmission,
} from '../../src/lib/feedback/payload';

const report: FeedbackSubmission = {
  category: 'bug', message: 'The preview froze.', email: 'reply@example.com', includeDiagnostics: true,
  diagnostics: {
    route: '/compress/', toolKey: 'compress', viewport: '390 × 844 px', userAgent: 'Firefox/130.0',
    gifWidth: 320, gifHeight: 240, gifFrames: 12, gifBytes: 4096, gifTransparent: false,
    errorMessage: 'Optimization failed.',
  },
};
const discord = 'https://discord.com/api/webhooks/1/token';
const feishu = 'https://open.feishu.cn/open-apis/bot/v2/hook/token';
const generic = 'https://example.com/feedback';

describe('feedback validation', () => {
  it.each(['bug', 'feature', 'limit'])('accepts %s and trims the description', (category) => {
    expect(validateFeedbackPayload({ ...report, category, message: '  Preview froze.  ' })).toMatchObject({
      ok: true, isSpam: false, data: { category, message: 'Preview froze.' },
    });
  });

  it.each([
    { message: ' \n ' }, { message: 'x'.repeat(2001) }, { category: 'other' }, { category: 'constructor' },
    { email: 'bad-email' }, { email: `${'x'.repeat(160)}@a.com` }, { includeDiagnostics: 'yes' },
    { diagnostics: { route: '/', errorMessage: 'x'.repeat(1500) } }, { diagnostics: { route: '/', gifBytes: '4' } },
  ])('rejects invalid fields (%#)', (patch) => {
    expect(validateFeedbackPayload({ ...report, ...patch })).toMatchObject({ ok: false, status: 400, error: expect.any(String) });
  });

  it('accepts a description at the limit and detects a filled honeypot', () => {
    expect(validateFeedbackPayload({ ...report, message: 'x'.repeat(2000), website: ' spam ' })).toMatchObject({
      ok: true, isSpam: true,
    });
    expect(validateFeedbackPayload({ ...report, website: '  ' })).toMatchObject({ ok: true, isSpam: false });
  });

  it('drops fields outside the diagnostics allowlist and honors opt-out', () => {
    const raw = { ...report, diagnostics: { ...report.diagnostics, filename: 'private.gif' } };
    expect(validateFeedbackPayload(raw)).toMatchObject({ ok: true, data: { diagnostics: report.diagnostics } });
    const cleaned = validateFeedbackPayload(raw);
    expect(cleaned.ok && cleaned.data.diagnostics).not.toHaveProperty('filename');
    expect(validateFeedbackPayload({ ...raw, includeDiagnostics: false })).toMatchObject({
      ok: true, data: { diagnostics: undefined },
    });
  });
});

describe('feedback formatting', () => {
  it('formats only the supported diagnostic fields', () => {
    expect(formatDiagnosticsText(report.diagnostics!)).toBe([
      'Page: /compress/', 'Tool: compress', 'Viewport: 390 × 844 px', 'Browser: Firefox/130.0',
      'GIF dimensions: 320 × 240 px', 'GIF frames: 12', 'GIF bytes: 4096',
      'GIF transparency: No', 'Error: Optimization failed.',
    ].join('\n'));
    expect(formatDiagnosticsText({ route: '/' })).toBe('Page: /');
  });

  it('formats the report and respects diagnostics opt-out', () => {
    const text = formatFeedbackReportText(report);
    expect(text).toContain('PrivateGIF feedback — Bug\n\nThe preview froze.');
    expect(text).toContain('Reply email: reply@example.com');
    expect(text).toContain(formatDiagnosticsText(report.diagnostics!));
    expect(formatFeedbackReportText({ ...report, includeDiagnostics: false })).not.toContain('Page:');
  });

  it('encodes GitHub drafts, omits reply email, and bounds long Unicode URLs', () => {
    const base = 'https://github.com/example/example/issues/new?labels=feedback';
    const link = new URL(buildGitHubIssueUrl(base, report));
    expect(link.searchParams.get('labels')).toBe('feedback');
    expect(link.searchParams.get('title')).toBe('PrivateGIF — Bug');
    expect(link.searchParams.get('body')).toContain(report.message);
    expect(link.searchParams.get('body')).not.toContain(report.email);
    const long = buildGitHubIssueUrl(base, { ...report, message: '😀'.repeat(1000) });
    expect(long.length).toBeLessThanOrEqual(8000);
    expect(new URL(long).searchParams.get('body')).not.toContain('�');
  });
});

describe('webhook formats', () => {
  it.each([
    [discord, 'discord'], ['https://discordapp.com/api/webhooks/1/token', 'discord'],
    [feishu, 'feishu'], ['https://open.larksuite.com/open-apis/bot/v2/hook/token', 'feishu'],
    [generic, 'generic'], ['https://discord.com.example.org/api/webhooks/1/token', 'generic'],
  ])('detects %s as %s', (url, kind) => expect(detectWebhookKind(url)).toBe(kind));

  it('builds a bounded Discord embed and suppresses mentions', () => {
    const body = buildWebhookRequestBody('discord', { ...report, message: 'x'.repeat(5000) });
    expect(body).toMatchObject({
      allowed_mentions: { parse: [] },
      embeds: [{ color: expect.any(Number), description: expect.stringContaining('PrivateGIF feedback — Bug') }],
    });
    expect((body.embeds as { description: string }[])[0].description.length).toBe(4096);
  });

  it('formats Feishu text and generic JSON', () => {
    const text = formatFeedbackReportText(report);
    expect(buildWebhookRequestBody('feishu', report)).toEqual({ msg_type: 'text', content: { text } });
    expect(buildWebhookRequestBody('generic', report)).toEqual({
      source: 'PrivateGIF', category: 'bug', message: report.message, email: report.email, diagnostics: report.diagnostics, text,
    });
  });
});

describe('POST /api/feedback', () => {
  afterEach(() => vi.unstubAllGlobals());
  const post = (body: unknown, env: Parameters<typeof onRequestPost>[0]['env'] = {}) =>
    onRequestPost({ request: new Request('https://privategif.com/api/feedback', { method: 'POST', body: JSON.stringify(body) }), env });
  const mockFetch = () => {
    const fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  it('short-circuits the honeypot without sending anything', async () => {
    const fetchMock = mockFetch();
    const response = await post({ ...report, website: 'bot' }, { FEEDBACK_WEBHOOK_URL: discord });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns 503 when delivery is unconfigured', async () => {
    const fetchMock = mockFetch();
    const response = await post(report);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      ok: false, code: 'NOT_CONFIGURED', error: 'Feedback webhook is not configured yet.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([[discord, 'discord'], [feishu, 'feishu'], [generic, 'generic']] as const)(
    'dispatches %s using the correct payload', async (url, kind) => {
      const fetchMock = mockFetch().mockResolvedValue(Response.json({ code: 0 }));
      const response = await post(report, { FEEDBACK_WEBHOOK_URL: url, TELEGRAM_BOT_TOKEN: '123:test', TELEGRAM_CHAT_ID: '42' });
      expect(response.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledExactlyOnceWith(url, expect.objectContaining({ method: 'POST', redirect: 'manual' }));
      expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual(buildWebhookRequestBody(kind, report));
    },
  );

  it('dispatches to Telegram when both Telegram settings are present', async () => {
    const fetchMock = mockFetch().mockResolvedValue(Response.json({ ok: true }));
    const response = await post(report, { TELEGRAM_BOT_TOKEN: '123:test', TELEGRAM_CHAT_ID: '42' });
    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://api.telegram.org/bot123:test/sendMessage', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ chat_id: '42', text: formatFeedbackReportText(report), link_preview_options: { is_disabled: true } }),
    }));
  });

  it.each([discord, feishu])('returns 502 when %s reports a failure', async (url) => {
    mockFetch().mockResolvedValue(url === feishu ? Response.json({ code: 1 }) : new Response(null, { status: 429 }));
    const response = await post(report, { FEEDBACK_WEBHOOK_URL: url });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false, error: 'Could not deliver feedback right now.' });
  });

  it.each([301, 302, 303, 307, 308])('returns 502 without following an upstream %i redirect', async (status) => {
    const fetchMock = mockFetch().mockResolvedValue(Response.redirect('https://example.com/redirected', status));
    const response = await post(report, { FEEDBACK_WEBHOOK_URL: generic });
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false, error: 'Could not deliver feedback right now.' });
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(generic, expect.objectContaining({ redirect: 'manual' }));
  });

  it('returns 502 when the fetch fails', async () => {
    mockFetch().mockRejectedValue(new Error('Connection failed'));
    expect((await post(report, { FEEDBACK_WEBHOOK_URL: generic })).status).toBe(502);
  });

  it('rejects malformed JSON and oversized bodies before fetching', async () => {
    const fetchMock = mockFetch();
    const response = await onRequestPost({
      request: new Request('https://privategif.com/api/feedback', { method: 'POST', body: '{' }), env: {},
    });
    expect(response.status).toBe(400);
    expect((await post({ message: 'x'.repeat(16 * 1024) })).status).toBe(413);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
