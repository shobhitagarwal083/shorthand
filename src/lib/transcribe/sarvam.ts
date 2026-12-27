/**
 * Sarvam speech-to-text, behind the TranscribeClient interface.
 *
 * Unlike Document AI, this one is a single round trip - POST a file, get the
 * transcript back in the response. There is no job and nothing to poll. A
 * 5.6-second piece came back in 1.2 seconds when probed.
 *
 * Four things were confirmed against the live service rather than taken from
 * the page, because the page and the service have disagreed before:
 *
 *   - **30 seconds is hard.** A 31.9-second file is refused with 400 and
 *     `invalid_request_error`. There is no tolerance to lean on, which is what
 *     sets the window in lib/audio/wav.
 *   - **A bad key is 403**, with `invalid_api_key_error` - not Document AI's
 *     401. See ./types.
 *   - The file field is literally `file`; the model id is `saaras:v4`.
 *   - Numbers are normalised in `transcribe` and `codemix` modes: "five
 *     hundred milligrams" came back as "500 milligrams". That is the right
 *     behaviour here, since the note wants 500 and not a spelled-out number.
 *
 * `codemix` is the mode, not `transcribe`. It returns English words in English
 * and Indic words in their own script - exactly the shape the prompt already
 * expects, because it is how a consultation is actually spoken in an Indian
 * OPD and how every sample in this project is written. `transcribe` would
 * render the English clinical terms in Devanagari, and "Tab Augmentin" written
 * phonetically in Devanagari is a drug name no allergy check can match.
 */

import type { AudioPiece, Transcribed, TranscribeClient } from "./client";
import { TranscribeError, transcribeFailureForStatus } from "./types";

const ENDPOINT = "https://api.sarvam.ai/speech-to-text";
const MODEL = "saaras:v4";
const MODE = "codemix";

/**
 * Generous against a clinic's connection, but well under the route's own
 * ceiling so a stuck request is our timeout rather than the platform's.
 */
const DEADLINE_MS = 30_000;

export function sarvamTranscribeClient(apiKey: string): TranscribeClient {
  return {
    async transcribe(piece: AudioPiece, signal?: AbortSignal): Promise<Transcribed> {
      const form = new FormData();
      form.append("file", new Blob([piece.bytes as BlobPart], { type: piece.type }), piece.name);
      form.append("model", MODEL);
      form.append("mode", MODE);
      // Left to auto-detect on purpose. A consultation switches language mid
      // sentence, and pinning it to hi-IN makes the English worse without
      // making the Hindi better.
      form.append("language_code", "unknown");

      // The caller's signal and our own deadline, whichever comes first.
      const deadline = AbortSignal.timeout(DEADLINE_MS);
      const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;

      let response: Response;
      try {
        response = await fetch(ENDPOINT, {
          method: "POST",
          headers: { "api-subscription-key": apiKey },
          body: form,
          signal: combined,
        });
      } catch (error) {
        if (combined.aborted) throw new TranscribeError("timeout", "aborted");
        throw new TranscribeError("network", error instanceof Error ? error.message : undefined);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new TranscribeError(
          transcribeFailureForStatus(response.status, body),
          body.slice(0, 300),
          response.status,
        );
      }

      let payload: { transcript?: unknown; language_code?: unknown };
      try {
        payload = (await response.json()) as typeof payload;
      } catch {
        throw new TranscribeError("malformed", "the response was not JSON");
      }

      if (typeof payload.transcript !== "string") {
        throw new TranscribeError("malformed", "no transcript field was returned");
      }

      return {
        // An empty piece is not an error here. A consultation has pauses in
        // it, and one silent 26-second stretch in the middle of a recording is
        // normal; only a recording that is silent all through is a failure,
        // and that is the caller's judgement to make, not this one's.
        text: payload.transcript.trim(),
        language: typeof payload.language_code === "string" ? payload.language_code : null,
      };
    },
  };
}
