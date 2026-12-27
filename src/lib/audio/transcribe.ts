/**
 * Sending the pieces, and putting the transcript back together.
 *
 * The sending itself is injected, so everything here - ordering, concurrency,
 * retries, and what a failed piece leaves behind - is testable without a
 * network. That matters more than usual because the interesting cases are all
 * failures, and failures are the hard thing to produce against a live service.
 *
 * Two decisions worth stating.
 *
 * **A failed piece leaves a mark, it does not vanish.** Dropping it would
 * close a gap in the text and produce a transcript that reads as complete
 * while missing thirty seconds of a consultation - and the note written from
 * it would be confidently wrong, with citations, about a consultation it only
 * half heard. A visible marker is the same bargain the rest of this project
 * makes: say what is missing rather than paper over it.
 *
 * **Order is by position, never by arrival.** Pieces are sent several at a
 * time and come back in whatever order the service finishes them. A transcript
 * assembled in arrival order would put the prescription before the complaint,
 * occasionally, and only under load - the worst kind of bug to find later.
 */

/** Left in the text box where a piece could not be transcribed. */
export const GAP_MARKER = "[recording not transcribed here]";

/** Enough to hide the latency, few enough not to trip the per-address limit. */
const CONCURRENCY = 3;

/** One retry, for the failures where trying again is the documented advice. */
const RETRY_DELAY_MS = 900;

export interface Progress {
  done: number;
  total: number;
}

export interface Collected {
  /** The pieces joined in order, with a marker wherever one failed. */
  text: string;
  /** How many pieces failed. Zero is the normal case. */
  missing: number;
  total: number;
}

export interface SendPiece {
  (piece: Blob, signal?: AbortSignal): Promise<string>;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Whether the server said this is worth one more attempt. */
const isRetryable = (error: unknown) =>
  typeof error === "object" && error !== null && "retryable" in error
    ? Boolean((error as { retryable?: unknown }).retryable)
    : false;

export async function transcribePieces(
  pieces: Blob[],
  send: SendPiece,
  onProgress?: (progress: Progress) => void,
  signal?: AbortSignal,
): Promise<Collected> {
  const total = pieces.length;
  if (total === 0) return { text: "", missing: 0, total: 0 };

  const results = new Array<string | null>(total).fill(null);
  let done = 0;
  let next = 0;

  const worker = async () => {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= total) return;
      if (signal?.aborted) return;

      try {
        results[index] = await send(pieces[index], signal);
      } catch (error) {
        if (signal?.aborted) return;
        if (isRetryable(error)) {
          await sleep(RETRY_DELAY_MS);
          try {
            results[index] = await send(pieces[index], signal);
          } catch {
            results[index] = null;
          }
        } else {
          /**
           * A failure that will not improve on a retry stops the whole run.
           * No credit, a bad key or a bug in our own chunker will fail every
           * remaining piece in exactly the same way, and sending twenty-seven
           * more requests to be told so is slower, costs money, and buries
           * the real message under a pile of identical ones.
           */
          throw error;
        }
      }

      done += 1;
      onProgress?.({ done, total });
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, worker));

  const spoken = results.map((text) => (text === null ? GAP_MARKER : text));
  return {
    text: spoken
      .map((piece) => piece.trim())
      .filter((piece) => piece.length > 0)
      .join(" ")
      .trim(),
    missing: results.filter((text) => text === null).length,
    total,
  };
}
