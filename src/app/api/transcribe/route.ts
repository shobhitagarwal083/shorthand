/**
 * One piece of a recording in, one piece of transcript out.
 *
 * Deliberately not "one recording in, one transcript out". The browser cuts
 * the recording up and calls this once per piece, which buys three things that
 * a single big upload does not:
 *
 *   - **Progress.** The doctor sees "piece 3 of 11" instead of a spinner. A
 *     five-minute recording takes about fifteen seconds to transcribe and an
 *     unexplained fifteen seconds feels broken.
 *   - **A body that fits.** Twelve minutes of 16 kHz mono is 23 MB, and the
 *     platform refuses a request body over 4.5 MB. One piece is under 900 KB.
 *   - **Partial recovery.** One piece failing does not throw away the ten that
 *     worked; the browser keeps what it has and says which stretch is missing.
 *
 * What this route does not do is write a note. The transcript lands in the
 * text box for the doctor to read and correct first. That is the whole point:
 * the scribe shows what it heard before it claims anything from it.
 */

import { callerKey, createRateLimiter } from "@/lib/ratelimit";
import { transcribeClient } from "@/lib/transcribe";
import { TranscribeError, type TranscribeFailure } from "@/lib/transcribe/types";

/** A single round trip, unlike the note. Well short of the platform ceiling. */
export const maxDuration = 45;

/**
 * Counted in pieces, not recordings. A full twelve minutes is 27 pieces, so
 * this is six full-length consultations in ten minutes - and, as on the note
 * route, it is shared by everyone behind one address. Two reviewers each
 * trying a long recording and a couple of short ones should not meet a limit.
 * Still bounded, so a loop cannot run up a bill.
 */
const limiter = createRateLimiter({ limit: 180, windowMs: 10 * 60 * 1000 });

/** Comfortably over one 28-second piece, under the platform's 4.5 MB. */
const MAX_PIECE_BYTES = 2 * 1024 * 1024;

const STATUS_FOR_FAILURE: Record<TranscribeFailure, number> = {
  no_credits: 503,
  bad_key: 500,
  rate_limited: 429,
  overloaded: 503,
  too_long: 500, //     our chunker's fault, so ours to own
  unsupported: 500, //  our encoder's fault, likewise
  rejected: 502,
  silent: 422,
  timeout: 504,
  network: 502,
  malformed: 502,
};

const problem = (message: string, status: number, extra?: Record<string, unknown>) =>
  Response.json({ error: { message, ...extra } }, { status });

export async function POST(request: Request) {
  const verdict = limiter.check(callerKey(request.headers));
  if (!verdict.allowed) {
    return problem(
      `Too much audio from this address. Try again in ${verdict.retryAfterSeconds} seconds.`,
      429,
      { retryAfterSeconds: verdict.retryAfterSeconds },
    );
  }

  let file: File;
  try {
    const form = await request.formData();
    const sent = form.get("audio");
    if (!(sent instanceof File)) return problem("No audio was sent.", 400);
    if (sent.size === 0) return problem("The audio that was sent was empty.", 400);
    if (sent.size > MAX_PIECE_BYTES) {
      return problem("That piece of audio is too large.", 413);
    }
    file = sent;
  } catch {
    return problem("That request could not be read.", 400);
  }

  try {
    const transcribed = await transcribeClient().transcribe(
      {
        name: file.name || "piece.wav",
        type: file.type || "audio/wav",
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      request.signal,
    );
    return Response.json(transcribed);
  } catch (error) {
    if (error instanceof TranscribeError) {
      // The provider's wording is logged, never returned. It names the service
      // and sometimes the key.
      console.error("[transcribe]", error.message);
      return problem(error.doctorMessage, STATUS_FOR_FAILURE[error.failure], {
        retryable: error.retryable,
      });
    }
    console.error("[transcribe] unexpected", error);
    return problem("Something went wrong and the recording was not transcribed.", 500);
  }
}
