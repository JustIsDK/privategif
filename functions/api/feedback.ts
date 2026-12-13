import { buildWebhookRequestBody, detectWebhookKind, formatFeedbackReportText, validateFeedbackPayload } from '../../src/lib/feedback/payload';

interface FeedbackEnv {
  FEEDBACK_WEBHOOK_URL?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
}
type PagesFunction = (context: { request: Request; env: FeedbackEnv }) => Promise<Response>;

const MAX_BODY_BYTES = 16 * 1024;
const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export const onRequestPost: PagesFunction = async ({ request, env }) => {
  const tooLarge = () => reply(413, { ok: false, error: 'Feedback is too large.' });
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return tooLarge();
  let body: unknown;
  try {
    const bytes = new Uint8Array(MAX_BODY_BYTES);
    let size = 0;
    if (request.body) {
      for await (const chunk of request.body) {
        if (size + chunk.byteLength > MAX_BODY_BYTES) return tooLarge();
        bytes.set(chunk, size);
        size += chunk.byteLength;
      }
    }
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)));
  } catch {
    return reply(400, { ok: false, error: 'Invalid JSON.' });
  }
  const result = validateFeedbackPayload(body);
  if (!result.ok) return reply(result.status, { ok: false, error: result.error });
  if (result.isSpam) return reply(200, { ok: true });

  let url = env.FEEDBACK_WEBHOOK_URL;
  const kind = url ? detectWebhookKind(url) : 'telegram';
  let payload: Record<string, unknown>;
  if (url && kind !== 'telegram') {
    payload = buildWebhookRequestBody(kind, result.data);
  } else if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
    url = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
    payload = { chat_id: env.TELEGRAM_CHAT_ID, text: formatFeedbackReportText(result.data), link_preview_options: { is_disabled: true } };
  } else {
    return reply(503, { ok: false, code: 'NOT_CONFIGURED', error: 'Feedback webhook is not configured yet.' });
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const upstream = await fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), redirect: 'manual', signal: controller.signal,
    });
    if (upstream.ok) {
      if (kind !== 'feishu') return reply(200, { ok: true });
      const response = await upstream.json();
      if ((response?.code ?? response?.StatusCode) === 0) return reply(200, { ok: true });
    }
  } catch {
    // Keep upstream details and webhook credentials out of client responses.
  } finally {
    clearTimeout(timeout);
  }
  return reply(502, { ok: false, error: 'Could not deliver feedback right now.' });
};
