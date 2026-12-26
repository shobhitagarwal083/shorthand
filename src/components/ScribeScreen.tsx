"use client";

/**
 * The single screen: evidence on the left, note on the right.
 *
 * One screen rather than a workflow, because the consultation it has to fit
 * inside is two to six minutes long. Anything that requires navigating away and
 * back has already lost. Selection state lives here because it is the one thing
 * both halves share: the note says which line is selected, the evidence panel
 * shows where that line came from.
 */

import { useState } from "react";
import { EvidencePanel } from "./EvidencePanel";
import { NoteView } from "./NoteView";
import { citableItems, provenanceOf } from "@/lib/note";
import type { ScribeResult } from "@/lib/types";

export function ScribeScreen({ result }: { result: ScribeResult }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const highlight = provenanceOf(result.note, selectedId);
  const selectedText =
    citableItems(result.note).find((item) => item.id === selectedId)?.text ?? null;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="no-print flex shrink-0 flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-zinc-200 px-4 py-3">
        <h1 className="text-base font-semibold tracking-tight text-zinc-900">Shorthand</h1>
        <p className="text-[13px] text-zinc-500">
          OPD scribe — point form, and every line shows where it came from
        </p>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-zinc-200">
        <div className="flex min-h-0 flex-col border-b border-zinc-200 lg:border-b-0">
          <EvidencePanel
            evidence={result.evidence}
            highlight={highlight}
            selectedText={selectedText}
          />
        </div>
        <div className="flex min-h-0 flex-col">
          <NoteView
            note={result.note}
            flags={result.flags}
            evidence={result.evidence}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        </div>
      </main>
    </div>
  );
}
