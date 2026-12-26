/**
 * What can go wrong, named.
 *
 * Every one of these reaches a doctor mid-consultation, so each has to say
 * something true and short, and the UI must never render a stack trace or a
 * provider's raw message. They are also the retry policy: `402` means credits
 * are gone and retrying only wastes the doctor's time, which is a different
 * thing from `429` and different again from `503`.
 */

export type ModelFailure =
  | "no_credits" //   402 — do not retry, ever
  | "bad_key" //      403 — Sarvam returns 403, not 401, for a bad key
  | "rate_limited" // 429
  | "overloaded" //   502 / 503 — transient, worth one retry
  | "too_large" //    413, or our own cap
  | "rejected" //     400 / 404 / 422 — our request was wrong
  | "timeout"
  | "network"
  | "truncated" //    ran out of output budget mid-answer
  | "malformed"; //   not JSON, or JSON that fails the schema

const RETRYABLE: ReadonlySet<ModelFailure> = new Set<ModelFailure>([
  "overloaded",
  "timeout",
  "network",
]);

/** What the doctor sees. No jargon, no provider names, no apology. */
const DOCTOR_MESSAGE: Record<ModelFailure, string> = {
  no_credits: "The scribe is out of credits. Nothing was written.",
  bad_key: "The scribe is not configured correctly. Nothing was written.",
  rate_limited: "Too many notes at once. Wait a moment and try again.",
  overloaded: "The scribe is busy. Try again in a few seconds.",
  too_large: "That transcript is too long for one note. Split the consultation.",
  rejected: "The scribe could not read that request. Nothing was written.",
  timeout: "The scribe took too long and was stopped. Nothing was written.",
  network: "Could not reach the scribe. Nothing was written.",
  truncated: "The note was cut off before it finished. Nothing was written.",
  malformed: "The scribe returned something unreadable. Nothing was written.",
};

export class ModelError extends Error {
  readonly failure: ModelFailure;
  readonly status?: number;
  /** Shown to the doctor. `message` stays developer-facing and is logged. */
  readonly doctorMessage: string;
  readonly retryable: boolean;

  constructor(failure: ModelFailure, detail: string, status?: number) {
    super(`${failure}${status ? ` (${status})` : ""}: ${detail}`);
    this.name = "ModelError";
    this.failure = failure;
    this.status = status;
    this.doctorMessage = DOCTOR_MESSAGE[failure];
    this.retryable = RETRYABLE.has(failure);
  }
}

/** Map an HTTP status onto a failure. The 402/429/503 split is the point. */
export function failureForStatus(status: number): ModelFailure {
  if (status === 402) return "no_credits";
  if (status === 403 || status === 401) return "bad_key";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limited";
  if (status === 502 || status === 503 || status === 504) return "overloaded";
  if (status >= 500) return "overloaded";
  return "rejected";
}
