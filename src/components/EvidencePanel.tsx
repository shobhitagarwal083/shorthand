"use client";

/**
 * The left half of the screen: everything the note was built from.
 *
 * This panel is the whole argument of the product. The deployment study's
 * second design recommendation is that a doctor must be able to see where a
 * statement came from and how it was changed; without that, checking the note
 * means re-reading the entire source, which is what made correction cost more
 * than typing. So clicking any line of the note scrolls this panel to the exact
 * characters behind it.
 */

import { useEffect, useMemo, useRef } from "react";
import { segmentText, spansIn, type Segment } from "@/lib/highlight";
import type { Evidence, EvidenceKind, Span } from "@/lib/types";

const KIND_LABEL: Record<EvidenceKind, string> = {
  transcript: "Transcript",
  image: "Photograph",
  form: "Entered",
};

interface Props {
  evidence: Evidence[];
  /** Spans of the currently selected note line. Empty means nothing selected. */
  highlight: Span[];
  /** The text of the selected line, shown so the panel says what it is showing. */
  selectedText: string | null;
}

export function EvidencePanel({ evidence, highlight, selectedText }: Props) {
  const scroller = useRef<HTMLDivElement>(null);

  const blocks = useMemo(
    () =>
      evidence.map((item) => ({
        item,
        segments: segmentText(item.text, spansIn(item.id, highlight)),
      })),
    [evidence, highlight],
  );

  /** Which single segment, across all the evidence, to scroll to. */
  const firstHit = firstHighlight(blocks.map((b) => b.segments));

  // Keyed on the actual span positions: selecting a different line with the
  // same source should not re-scroll, and re-rendering for any other reason
  // must not yank the panel away from where the doctor was reading.
  const positionKey = highlight.map((s) => `${s.evidenceId}:${s.start}-${s.end}`).join("|");

  useEffect(() => {
    if (!positionKey) return;
    const target = scroller.current?.querySelector("[data-first-hit]");
    target?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [positionKey]);

  return (
    <section className="flex min-h-0 flex-col" aria-label="Evidence">
      <header className="flex items-baseline justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Evidence</h2>
        <p className="truncate text-xs text-zinc-500" aria-live="polite">
          {selectedText ? (
            <>
              source for <span className="font-medium text-zinc-800">{selectedText}</span>
            </>
          ) : (
            "select a line of the note to see its source"
          )}
        </p>
      </header>

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        {blocks.length === 0 ? (
          <p className="text-sm text-zinc-500">No evidence yet.</p>
        ) : (
          <div className="space-y-6">
            {blocks.map(({ item, segments }, blockIndex) => (
              <article key={item.id}>
                <div className="mb-2 flex items-center gap-2">
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">
                    {KIND_LABEL[item.kind]}
                  </span>
                  <span className="text-[11px] text-zinc-500">{item.label}</span>
                </div>
                {item.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.preview}
                    alt={item.label}
                    className="mb-2 max-h-48 rounded border border-zinc-200 object-contain"
                  />
                ) : null}
                <p className="evidence-text whitespace-pre-wrap text-[13.5px] text-zinc-800">
                  {segments.map((segment, segmentIndex) => (
                    <SegmentText
                      key={segmentIndex}
                      segment={segment}
                      first={
                        firstHit?.blockIndex === blockIndex &&
                        firstHit.segmentIndex === segmentIndex
                      }
                    />
                  ))}
                </p>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** The first highlighted segment in reading order, or none. */
function firstHighlight(
  segmentsPerBlock: Segment[][],
): { blockIndex: number; segmentIndex: number } | null {
  for (let blockIndex = 0; blockIndex < segmentsPerBlock.length; blockIndex += 1) {
    const segmentIndex = segmentsPerBlock[blockIndex].findIndex((s) => s.highlighted);
    if (segmentIndex !== -1) return { blockIndex, segmentIndex };
  }
  return null;
}

function SegmentText({ segment, first }: { segment: Segment; first: boolean }) {
  if (!segment.highlighted) return <>{segment.text}</>;
  return (
    <mark
      data-first-hit={first ? "" : undefined}
      className="rounded-[3px] bg-amber-200/80 px-0.5 text-zinc-900 ring-1 ring-amber-400/60"
    >
      {segment.text}
    </mark>
  );
}
