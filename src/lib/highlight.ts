/**
 * Turning a set of citations into something renderable.
 *
 * The evidence panel has to paint character ranges inside a block of text that
 * is mostly Devanagari with Latin words mixed in. Doing that in JSX means
 * cutting the text into alternating plain and highlighted pieces, which is the
 * only job of this file.
 *
 * It is a separate, pure function rather than inline component logic because
 * the failure mode here is silent: an off-by-one leaves the highlight sitting
 * one character to the left of the quote, which still looks plausible. Tests
 * catch that; eyes do not.
 */

import type { Span } from "./types";

export interface Segment {
  text: string;
  highlighted: boolean;
}

/**
 * Normalise a set of spans into disjoint ranges, ascending.
 *
 * Spans arrive from a model, so they may be out of order, overlapping,
 * reversed, empty or off the end of the text. All of those are survivable and
 * none of them may throw, because the alternative is a blank screen during a
 * consultation. They are clamped and merged instead.
 */
export function mergeSpans(textLength: number, spans: Span[]): Array<[number, number]> {
  const clamped = spans
    .map(({ start, end }): [number, number] => [
      Math.max(0, Math.min(textLength, Math.min(start, end))),
      Math.max(0, Math.min(textLength, Math.max(start, end))),
    ])
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);

  const merged: Array<[number, number]> = [];
  for (const [start, end] of clamped) {
    const last = merged[merged.length - 1];
    // Touching ranges are merged too: two adjacent highlights would otherwise
    // render as two boxes with a hairline gap, which reads as two quotes.
    if (last && start <= last[1]) {
      last[1] = Math.max(last[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

/** Cut `text` into alternating plain and highlighted pieces. Never empty ones. */
export function segmentText(text: string, spans: Span[]): Segment[] {
  const ranges = mergeSpans(text.length, spans);
  if (ranges.length === 0) {
    return text.length > 0 ? [{ text, highlighted: false }] : [];
  }

  const segments: Segment[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), highlighted: false });
    segments.push({ text: text.slice(start, end), highlighted: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), highlighted: false });
  return segments;
}

/** The spans of `spans` that point into one particular piece of evidence. */
export const spansIn = (evidenceId: string, spans: Span[]): Span[] =>
  spans.filter((s) => s.evidenceId === evidenceId);
