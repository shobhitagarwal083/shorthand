/**
 * Failures of the audio path.
 *
 * A third list, and for the same reason the image path needed a second one:
 * the three Sarvam services disagree about what a bad key is. Document AI
 * answers 401. The chat model answers 403. Speech-to-text answers **403** with
 * `invalid_api_key_error` - probed, not read. One shared mapping would tell a
 * doctor the key was fine when it was not.
 *
 * Two entries here exist to catch our own bugs rather than the service's.
 * `too_long` means the chunker in lib/audio produced a piece over 30 seconds,
 * and `unsupported` means it produced something that is not a WAV. Neither
 * should ever reach a doctor; both are worth a distinct message so that if one
 * does, the log says which half is broken.
 */

export type TranscribeFailure =
  | "no_credits" //   402 - do not retry, ever
  | "bad_key" //      403 here; Document AI says 401 for the same key
  | "rate_limited" // 429
  | "overloaded" //   502 / 503
  | "too_long" //     400, a piece over 30s: our chunker is wrong
  | "unsupported" //  400, unreadable or wrong file type: our encoder is wrong
  | "rejected" //     any other 400 / 404
  | "silent" //       200 with nothing in it
  | "timeout"
  | "network"
  | "malformed";

const DOCTOR_MESSAGE: Record<TranscribeFailure, string> = {
  no_credits: "The scribe is out of credit, so the recording could not be transcribed.",
  bad_key: "The scribe is not configured correctly, so the recording could not be transcribed.",
  rate_limited: "Too much audio at once. Wait a moment and try again.",
  overloaded: "The service that transcribes audio is busy. Try again in a moment.",
  too_long: "A piece of that recording was too long to transcribe. This is a bug, not your file.",
  unsupported: "That recording could not be prepared for transcription.",
  rejected: "That recording could not be transcribed.",
  silent: "Nothing could be heard in that recording.",
  timeout: "Transcribing took too long. Try a shorter recording, or paste the transcript.",
  network: "The recording could not be sent. Check the connection and try again.",
  malformed: "The recording was transcribed but the result could not be understood.",
};

/** Failures where sending the same audio again could plausibly work. */
const RETRYABLE: ReadonlySet<TranscribeFailure> = new Set<TranscribeFailure>([
  "rate_limited",
  "overloaded",
  "timeout",
  "network",
]);

export class TranscribeError extends Error {
  readonly doctorMessage: string;
  readonly retryable: boolean;

  constructor(
    readonly failure: TranscribeFailure,
    readonly detail?: string,
    readonly status?: number,
  ) {
    super(detail ? `${failure}: ${detail}` : failure);
    this.name = "TranscribeError";
    this.doctorMessage = DOCTOR_MESSAGE[failure];
    this.retryable = RETRYABLE.has(failure);
  }
}

/**
 * The service puts the interesting part in the message, not the status: every
 * one of these is a 400. Matching on the text is fragile, so it only ever
 * chooses between our two self-diagnosing failures and the generic one - a
 * wording change downgrades the log entry, it does not break the path.
 */
export function transcribeFailureForStatus(status: number, body: string): TranscribeFailure {
  if (status === 402) return "no_credits";
  if (status === 403 || status === 401) return "bad_key";
  if (status === 429) return "rate_limited";
  if (status === 502 || status === 503) return "overloaded";
  if (status === 400) {
    if (/exceeds the maximum limit/i.test(body)) return "too_long";
    if (/invalid file type|failed to read the file/i.test(body)) return "unsupported";
  }
  return "rejected";
}
