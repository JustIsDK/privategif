import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { FEEDBACK_ENDPOINT, FEEDBACK_MAX_DIAGNOSTICS_LENGTH, FEEDBACK_MAX_EMAIL_LENGTH, FEEDBACK_MAX_MESSAGE_LENGTH, GITHUB_ISSUES_URL } from '../config/site';
import { getStudioDiagnostics, OPEN_FEEDBACK_EVENT, takeFeedbackRequest, type FeedbackDetail } from '../lib/feedback/bridge';
import { buildGitHubIssueUrl, feedbackCategories, formatDiagnosticsText, formatFeedbackReportText, validateFeedbackPayload, type FeedbackCategory, type FeedbackDiagnostics, type FeedbackSubmission } from '../lib/feedback/payload';

const fallback = "Direct submission isn't enabled here yet. Copy your report below or open a GitHub Issue.";
const deliveryError = 'Could not deliver feedback right now.';

function collectDiagnostics(detail: FeedbackDetail): FeedbackDiagnostics {
  const studio = getStudioDiagnostics();
  const browser = navigator.userAgent.match(/(?:Edg[AM]?|OPR|FxiOS|Firefox|CriOS|Chrome|Version)\/[\d.]+/g)?.at(-1);
  const diagnostics = {
    ...studio,
    route: location.pathname,
    viewport: `${window.innerWidth} × ${window.innerHeight} px`,
    userAgent: browser?.replace(/^Version\//, 'Safari/') ?? 'Unknown browser',
    errorMessage: detail.errorMessage ?? studio.errorMessage,
  };
  if (diagnostics.errorMessage) {
    const baseLength = formatDiagnosticsText({ ...diagnostics, errorMessage: undefined }).length;
    diagnostics.errorMessage = diagnostics.errorMessage.slice(0, Math.max(0, FEEDBACK_MAX_DIAGNOSTICS_LENGTH - baseLength - '\nError: '.length));
  }
  return diagnostics;
}

export default function FeedbackModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [includeDiagnostics, setIncludeDiagnostics] = useState(true);
  const [diagnostics, setDiagnostics] = useState<FeedbackDiagnostics>();
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'fallback' | 'error'>('idle');
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const confirmation = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    function show(event?: Event) {
      const pending = takeFeedbackRequest();
      const element = dialog.current;
      if (!element || element.open || (!event && !pending)) return;
      const detail = pending?.detail ?? (event as CustomEvent<FeedbackDetail>).detail ?? {};
      opener.current = pending?.opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      if (detail.category) setCategory(detail.category);
      setDiagnostics(collectDiagnostics(detail));
      element.showModal();
    }
    window.addEventListener(OPEN_FEEDBACK_EVENT, show);
    show();
    return () => {
      window.removeEventListener(OPEN_FEEDBACK_EVENT, show);
      window.clearTimeout(copyTimer.current);
      request.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (status === 'sent' && dialog.current?.open) confirmation.current?.focus();
  }, [status]);

  const submission: FeedbackSubmission = { category, message, email, includeDiagnostics, diagnostics: includeDiagnostics ? diagnostics : undefined };

  function closed() {
    if (status === 'sent') {
      setMessage('');
      setEmail('');
      setCategory('bug');
      setIncludeDiagnostics(true);
      setStatus('idle');
    }
    setCopyStatus('');
    opener.current?.focus({ preventScroll: true });
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (request.current) return;
    const value = new FormData(event.currentTarget).get('website');
    const payload = { ...submission, website: typeof value === 'string' ? value : undefined };
    const validated = validateFeedbackPayload(payload);
    if (!validated.ok) {
      setError(validated.error);
      setStatus('error');
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setStatus('sending');
    try {
      const response = await fetch(FEEDBACK_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...validated.data, website: payload.website }),
        credentials: 'omit',
        signal: controller.signal,
      });
      if (response.status === 404 || response.status === 503) {
        setStatus('fallback');
        return;
      }
      const result = await response.json().catch(() => null);
      if (response.status === 200 && result?.ok === true) {
        setStatus('sent');
      } else {
        setError(response.status === 400 && typeof result?.error === 'string' ? result.error : deliveryError);
        setStatus('error');
      }
    } catch {
      if (!controller.signal.aborted) setStatus('fallback');
    } finally {
      request.current = null;
    }
  }

  async function copyReport() {
    window.clearTimeout(copyTimer.current);
    try {
      await navigator.clipboard.writeText(formatFeedbackReportText(submission));
      setCopyStatus('Copied!');
    } catch {
      setCopyStatus('Could not copy the report.');
    }
    copyTimer.current = window.setTimeout(() => setCopyStatus(''), 2000);
  }

  return (
    <dialog ref={dialog} className="feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-heading"
      onClose={closed} onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className="feedback-panel">
        <header className="feedback-header">
          <h2 id="feedback-heading">Share feedback</h2>
          <button className="btn icon-btn min-h-10" type="button" aria-label="Close feedback" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        {status === 'sent' ? <>
          <p className="feedback-banner good" role="status">Thanks — your feedback has been sent.</p>
          <button ref={confirmation} className="btn primary min-h-10" type="button" onClick={() => dialog.current?.close()}>Done</button>
        </> : <>
          <form className="feedback-form" onSubmit={submit}>
            <fieldset className="feedback-fields" disabled={status === 'sending'}>
              <fieldset className="feedback-categories">
                <legend>Category</legend>
                {Object.entries(feedbackCategories).map(([key, label]) => (
                  <label className="btn min-h-10" key={key}>
                    <input className="sr-only" type="radio" name="category" value={key} checked={category === key}
                      onChange={() => setCategory(key as FeedbackCategory)} />
                    {label}
                  </label>
                ))}
              </fieldset>
              <label className="feedback-field">
                <span>Description <span className="feedback-counter" id="feedback-count">{message.length} / {FEEDBACK_MAX_MESSAGE_LENGTH}</span></span>
                <textarea name="message" required rows={4} maxLength={FEEDBACK_MAX_MESSAGE_LENGTH} value={message}
                  aria-describedby="feedback-count" onChange={(event) => setMessage(event.target.value)} />
              </label>
              <label className="feedback-field">
                <span>Reply email</span>
                <input name="email" type="email" maxLength={FEEDBACK_MAX_EMAIL_LENGTH} value={email}
                  placeholder="Optional — only if you want a reply" onChange={(event) => setEmail(event.target.value)} />
              </label>
              <input className="feedback-honeypot" type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
              <div>
                <label className="check-label feedback-check">
                  <input type="checkbox" checked={includeDiagnostics} aria-describedby="feedback-privacy" onChange={(event) => setIncludeDiagnostics(event.target.checked)} />
                  Include non-sensitive diagnostics
                </label>
                <p className="feedback-note" id="feedback-privacy">Includes page, browser &amp; GIF dimensions only — never uploads your GIF file.</p>
                {includeDiagnostics && diagnostics && <details className="feedback-preview">
                  <summary>Preview diagnostics</summary>
                  <pre>{formatDiagnosticsText(diagnostics)}</pre>
                </details>}
              </div>
            </fieldset>
            {status === 'fallback' && <p className="feedback-banner over" role="status">{fallback}</p>}
            {status === 'error' && <p className="feedback-banner danger" role="alert">{error}</p>}
            <button type="submit" className="btn primary min-h-10" disabled={status === 'sending'}>
              {status === 'sending' ? <><LoaderCircle className="spin" size={16} aria-hidden="true" />Sending…</> : 'Send feedback'}
            </button>
          </form>
          <div className="feedback-utilities">
            <button className="btn min-h-10" type="button" onClick={() => void copyReport()}>{copyStatus === 'Copied!' ? copyStatus : 'Copy report'}</button>
            <a className="btn min-h-10" href={buildGitHubIssueUrl(GITHUB_ISSUES_URL, submission)} target="_blank" rel="noopener noreferrer">Open GitHub Issue</a>
            <span className="sr-only" role="status">{copyStatus}</span>
            {copyStatus && copyStatus !== 'Copied!' && <span className="feedback-note" aria-hidden="true">{copyStatus}</span>}
          </div>
        </>}
      </div>
    </dialog>
  );
}
