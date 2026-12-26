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
  signal?: AbortSignal,
): Promise<ScribeResult> {
  let response: Response;
  try {
    response = await fetch("/api/scribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transcript }),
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
