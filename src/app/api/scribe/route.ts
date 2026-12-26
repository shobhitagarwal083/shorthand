/**
 * The one endpoint. Transcript in, cited note out.
 *
 * Everything that costs money or leaks a key happens on this side of the wire:
 * the API key is read server-side only, the transcript is capped before a
 * request is made, and the per-IP limit is checked before the model is called
 * rather than after.
 */

import { modelClient } from "@/lib/model";
import { ModelError, type ModelFailure } from "@/lib/model/types";
import { generateNote, InputError, validateTranscript } from "@/lib/scribe/generate";
import { callerKey, createRateLimiter } from "@/lib/ratelimit";

/** Enough for an evaluator to try a handful of consultations; not a loop. */
const limiter = createRateLimiter({ limit: 12, windowMs: 10 * 60 * 1000 });

const STATUS_FOR_FAILURE: Record<ModelFailure, number> = {
  no_credits: 503,
  bad_key: 500,
  rate_limited: 429,
  overloaded: 503,
  too_large: 413,
  rejected: 500,
  timeout: 504,
  network: 502,
  truncated: 502,
  malformed: 502,
};

const problem = (message: string, status: number, extra?: Record<string, unknown>) =>
  Response.json({ error: { message, ...extra } }, { status });

export async function POST(request: Request) {
  const verdict = limiter.check(callerKey(request.headers));
  if (!verdict.allowed) {
    return problem(
      `Too many notes from this address. Try again in ${verdict.retryAfterSeconds} seconds.`,
      429,
      { retryAfterSeconds: verdict.retryAfterSeconds },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problem("That request could not be read.", 400);
  }

  const transcript = (body as { transcript?: unknown })?.transcript;
  if (typeof transcript !== "string") {
    return problem("No transcript was sent.", 400);
  }

  try {
    // Order matters: the transcript is checked before a client is built, so a
    // caller who sent nothing is told that, rather than being told the server
    // is misconfigured and sent looking in the wrong place.
    const text = validateTranscript(transcript);
    const result = await generateNote({ transcript: text, client: modelClient() });
    return Response.json(result);
  } catch (error) {
    if (error instanceof InputError) {
      return problem(error.doctorMessage, 400);
    }
    if (error instanceof ModelError) {
      // The developer-facing message is logged; the doctor gets the short one.
      console.error("[scribe]", error.message);
      return problem(error.doctorMessage, STATUS_FOR_FAILURE[error.failure], {
        retryable: error.retryable,
      });
    }
    console.error("[scribe] unexpected", error);
    return problem("Something went wrong and no note was written.", 500);
  }
}
