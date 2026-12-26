/**
 * Failures of the image path, kept separate from the model's.
 *
 * They are not the same list and must not share one. Document AI answers a
 * bad key with **401**, while the chat model answers the same bad key with
 * **403** - so a single mapping would tell a doctor their key was fine when
 * it was not, or the reverse. The two services also fail in ways the other
 * cannot: only this one can accept a file and then decide it is unreadable.
 */

export type VisionFailure =
  | "no_credits" //    402 — do not retry, ever
  | "bad_key" //       401 here, unlike the chat model's 403
  | "rate_limited" //  429
  | "overloaded" //    503
  | "too_large" //     413
  | "unsupported" //   415 / 422 — a file type Document AI will not read
  | "rejected" //      400 / 403 / 404
  | "unreadable" //    the job finished and found no text
  | "timeout"
  | "network"
  | "malformed";

const DOCTOR_MESSAGE: Record<VisionFailure, string> = {
  no_credits: "The scribe is out of credit, so the photograph could not be read.",
  bad_key: "The scribe is not configured correctly, so the photograph could not be read.",
  rate_limited: "Too many photographs at once. Wait a moment and try again.",
  overloaded: "The service that reads photographs is busy. Try again in a moment.",
  too_large: "That image is too large to read. Try a smaller photograph.",
  unsupported: "That file type cannot be read. Use a photograph — JPEG, PNG or HEIC.",
  rejected: "That photograph could not be read.",
  unreadable: "No text could be read from that photograph. Try a sharper, closer shot.",
  timeout: "Reading the photograph took too long. Try again, or write the note without it.",
  network: "The photograph could not be sent. Check the connection and try again.",
  malformed: "The photograph was read but the result could not be understood.",
};

/** Failures where trying the same image again could plausibly work. */
const RETRYABLE: ReadonlySet<VisionFailure> = new Set<VisionFailure>([
  "rate_limited",
  "overloaded",
  "timeout",
  "network",
]);

export class VisionError extends Error {
  readonly doctorMessage: string;
  readonly retryable: boolean;

  constructor(
    readonly failure: VisionFailure,
    readonly detail?: string,
    readonly status?: number,
  ) {
    super(detail ? `${failure}: ${detail}` : failure);
    this.name = "VisionError";
    this.doctorMessage = DOCTOR_MESSAGE[failure];
    this.retryable = RETRYABLE.has(failure);
  }
}

export function visionFailureForStatus(status: number): VisionFailure {
  if (status === 401) return "bad_key";
  if (status === 402) return "no_credits";
  if (status === 413) return "too_large";
  if (status === 415 || status === 422) return "unsupported";
  if (status === 429) return "rate_limited";
  if (status === 503 || status === 502) return "overloaded";
  return "rejected";
}
