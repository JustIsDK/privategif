import type { FeedbackCategory, FeedbackDiagnostics } from './payload';

export const OPEN_FEEDBACK_EVENT = 'privategif:open-feedback';
export type FeedbackDetail = { category?: FeedbackCategory; errorMessage?: string };
type StudioDiagnostics = Pick<FeedbackDiagnostics,
  'toolKey' | 'gifWidth' | 'gifHeight' | 'gifFrames' | 'gifBytes' | 'gifTransparent' | 'errorMessage'>;

let studioDiagnostics: StudioDiagnostics = {};
let pending: { detail: FeedbackDetail; opener: HTMLElement | null } | undefined;

export function openFeedbackModal(detail: FeedbackDetail = {}, trigger?: HTMLElement) {
  pending = { detail, opener: trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null) };
  window.dispatchEvent(new CustomEvent(OPEN_FEEDBACK_EVENT, { detail }));
}

export function takeFeedbackRequest() {
  const request = pending;
  pending = undefined;
  return request;
}

export function setStudioDiagnostics(partial: StudioDiagnostics) {
  studioDiagnostics = { ...studioDiagnostics, ...partial };
}

export function getStudioDiagnostics() {
  return { ...studioDiagnostics };
}
