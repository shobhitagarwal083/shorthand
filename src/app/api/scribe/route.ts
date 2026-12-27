/**
 * The one endpoint. Evidence in, cited note out.
 *
 * Everything that costs money or leaks a key happens on this side of the wire:
 * the API key is read server-side only, the transcript is capped before a
 * request is made, and the per-IP limit is checked before anything is called
 * rather than after.
 *
 * Two body shapes are accepted. JSON is the transcript on its own. Multipart
 * carries photographs as well, and is what the browser sends once a strip has
 * been attached.
 */

import { modelClient } from "@/lib/model";
import { ModelError, type ModelFailure } from "@/lib/model/types";
import { generateNote, InputError, validateTranscript } from "@/lib/scribe/generate";
import type { SourceDocument } from "@/lib/scribe/generate";
import { callerKey, createRateLimiter } from "@/lib/ratelimit";
import { visionClient } from "@/lib/vision";
import { VisionError, type VisionFailure } from "@/lib/vision/types";

/** Reading photographs is a job that is polled, so the default 10s is not enough. */
export const maxDuration = 60;

/**
 * Enough for an evaluator to try their own consultations; not a loop.
 *
 * Counted per address, and that is the reason this is not 12. Two people
 * reviewing this from one office share an IP, so they share the budget, and
 * the one who hits the end is told "too many notes from this address" at the
 * exact moment they were forming an opinion. A limit that stops a reviewer is
 * not protecting anything worth protecting.
 */
const limiter = createRateLimiter({ limit: 40, windowMs: 10 * 60 * 1000 });

/**
 * Vercel will not accept a request body over 4.5 MB, so a photograph is
 * downscaled in the browser before it is sent. This is the backstop for a
 * caller that does not do that, and it is deliberately below the platform
 * limit so the failure is ours to explain rather than an opaque 413.
 */
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_IMAGES = 3;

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

const STATUS_FOR_VISION: Record<VisionFailure, number> = {
  no_credits: 503,
  bad_key: 500,
  rate_limited: 429,
  overloaded: 503,
  too_large: 413,
  unsupported: 415,
  rejected: 502,
  unreadable: 422,
  timeout: 504,
  network: 502,
  malformed: 502,
};

const problem = (message: string, status: number, extra?: Record<string, unknown>) =>
  Response.json({ error: { message, ...extra } }, { status });

interface Submission {
  transcript: string;
  images: Array<{ name: string; type: string; bytes: Uint8Array }>;
}

async function readSubmission(request: Request): Promise<Submission | string> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const transcript = form.get("transcript");
    if (typeof transcript !== "string") return "No transcript was sent.";

    const files = form.getAll("image").filter((entry): entry is File => entry instanceof File);
    if (files.length > MAX_IMAGES) {
      return `Up to ${MAX_IMAGES} photographs at a time.`;
    }
    const images = [];
    for (const file of files) {
      if (file.size > MAX_IMAGE_BYTES) {
        return `"${file.name}" is too large. Photographs are shrunk before sending — try again.`;
      }
      images.push({
        name: file.name || "photograph",
        type: file.type || "image/jpeg",
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
    }
    return { transcript, images };
  }

  const body = (await request.json()) as { transcript?: unknown };
  if (typeof body?.transcript !== "string") return "No transcript was sent.";
  return { transcript: body.transcript, images: [] };
}

export async function POST(request: Request) {
  const verdict = limiter.check(callerKey(request.headers));
  if (!verdict.allowed) {
    return problem(
      `Too many notes from this address. Try again in ${verdict.retryAfterSeconds} seconds.`,
      429,
      { retryAfterSeconds: verdict.retryAfterSeconds },
    );
  }

  let submission: Submission | string;
  try {
    submission = await readSubmission(request);
  } catch {
    return problem("That request could not be read.", 400);
  }
  if (typeof submission === "string") return problem(submission, 400);

  try {
    // Order matters: the transcript is checked before any client is built, so
    // a caller who sent nothing is told that, rather than being told the
    // server is misconfigured and sent looking in the wrong place.
    const text = validateTranscript(submission.transcript);

    /**
     * A photograph that cannot be read fails the whole request, on purpose.
     * Writing the note anyway would hand back something that looks complete
     * while missing the evidence the doctor attached it for - and nothing on
     * the page would say so. Better to refuse and let them retry or drop the
     * photograph deliberately.
     */
    const documents: SourceDocument[] = [];
    if (submission.images.length > 0) {
      const vision = visionClient();
      for (const [index, image] of submission.images.entries()) {
        const parsed = await vision.parse(image, request.signal);
        documents.push({
          label: submission.images.length > 1 ? `Photograph ${index + 1}` : "Photograph",
          text: parsed.text,
        });
      }
    }

    const result = await generateNote({ transcript: text, documents, client: modelClient() });
    return Response.json(result);
  } catch (error) {
    if (error instanceof InputError) {
      return problem(error.doctorMessage, 400);
    }
    if (error instanceof VisionError) {
      console.error("[scribe/vision]", error.message);
      return problem(error.doctorMessage, STATUS_FOR_VISION[error.failure], {
        retryable: error.retryable,
      });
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
