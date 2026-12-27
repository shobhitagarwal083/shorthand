/**
 * The browser's side of the one endpoint.
 *
 * The server already decided what a doctor should be told about any failure,
 * so this does not invent its own wording. It carries the server's message
 * through, and only supplies one of its own when the server could not be
 * reached to write one.
 */

import type { ScribeResult } from "./types";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function requestNote(
  transcript: string,
  images: File[] = [],
  signal?: AbortSignal,
): Promise<ScribeResult> {
  // JSON while it is only words, multipart once there is a photograph. The
  // simpler shape stays the common one, and stays curl-able.
  const body =
    images.length === 0
      ? JSON.stringify({ transcript })
      : (() => {
          const form = new FormData();
          form.append("transcript", transcript);
          for (const image of images) form.append("image", image);
          return form;
        })();

  let response: Response;
  try {
    response = await fetch("/api/scribe", {
      method: "POST",
      headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined,
      body,
      signal,
    });
  } catch {
    throw new ApiError("Could not reach the scribe. Nothing was written.", true);
  }

  const payload = (await response.json().catch(() => null)) as {
    error?: { message?: string; retryable?: boolean };
  } | null;

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message ?? "Something went wrong and no note was written.",
      payload?.error?.retryable ?? response.status >= 500,
    );
  }
  return payload as unknown as ScribeResult;
}

/**
 * One piece of a recording, sent to be transcribed.
 *
 * `retryable` is carried on the thrown error rather than swallowed, because
 * the caller in lib/audio/transcribe decides what to do with it: retry the
 * piece, or stop the run and keep what it already has.
 */
export async function requestTranscript(piece: Blob, signal?: AbortSignal): Promise<string> {
  const form = new FormData();
  form.append("audio", piece, "piece.wav");

  let response: Response;
  try {
    response = await fetch("/api/transcribe", { method: "POST", body: form, signal });
  } catch {
    throw new ApiError("Could not reach the scribe. The recording was not transcribed.", true);
  }

  // `text`, not `transcript`: the route answers with the Transcribed shape from
  // lib/transcribe/client. Getting this name wrong is silent - every piece
  // comes back 200 and empty, and the only symptom is a recording that is
  // reported as inaudible. There is a test on the field name for that reason.
  const payload = (await response.json().catch(() => null)) as {
    text?: string;
    error?: { message?: string; retryable?: boolean };
  } | null;

  if (!response.ok) {
    throw new ApiError(
      payload?.error?.message ?? "That piece of the recording could not be transcribed.",
      payload?.error?.retryable ?? response.status >= 500,
    );
  }
  return payload?.text ?? "";
}
