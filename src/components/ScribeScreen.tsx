"use client";

/**
 * The single screen: evidence on the left, note on the right.
 *
 * One screen rather than a workflow, because the consultation it has to fit
 * inside is two to six minutes long. Anything that requires navigating away and
 * back has already lost.
 *
 * It opens on a worked sample rather than an empty box. Someone evaluating this
 * sees the thing working in the first second and spends no credits doing it;
 * their own transcript is one click away.
 */

import { useRef, useState } from "react";
import { Composer } from "./Composer";
import { EvidencePanel } from "./EvidencePanel";
import { NoteView } from "./NoteView";
import { ApiError, requestNote } from "@/lib/api";
import { citableItems, provenanceOf } from "@/lib/note";
import type { ScribeResult } from "@/lib/types";

type Screen =
  | { kind: "note"; result: ScribeResult; isSample: boolean }
  | { kind: "composing"; error: { message: string; retryable: boolean } | null; busy: boolean };

export function ScribeScreen({ sample }: { sample: ScribeResult }) {
  const [screen, setScreen] = useState<Screen>({ kind: "note", result: sample, isSample: true });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const openComposer = () => {
    inFlight.current?.abort();
    setSelectedId(null);
    setScreen({ kind: "composing", error: null, busy: false });
  };

  const showSample = () => {
    inFlight.current?.abort();
    setSelectedId(null);
    setScreen({ kind: "note", result: sample, isSample: true });
  };

  const submit = async (transcript: string, images: File[]) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    setScreen({ kind: "composing", error: null, busy: true });
    try {
      const result = await requestNote(transcript, images, controller.signal);
      if (controller.signal.aborted) return;
      setSelectedId(null);
      setScreen({ kind: "note", result, isSample: false });
    } catch (error) {
      if (controller.signal.aborted) return;
      setScreen({
        kind: "composing",
        busy: false,
        error:
          error instanceof ApiError
            ? { message: error.message, retryable: error.retryable }
            : { message: "Something went wrong and no note was written.", retryable: true },
      });
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="no-print flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-200 px-4 py-3">
        <h1 className="text-base font-semibold tracking-tight text-zinc-900">Shorthand</h1>
        <p className="text-[13px] text-zinc-500">
          OPD scribe — point form, and every line shows where it came from
        </p>
        <nav className="ml-auto flex items-center gap-2">
          {screen.kind === "note" && screen.isSample ? null : (
            <button
              type="button"
              onClick={showSample}
              className="rounded border border-zinc-300 px-2.5 py-1 text-[13px] text-zinc-700 hover:bg-zinc-50"
            >
              Sample
            </button>
          )}
          {screen.kind === "composing" ? null : (
            <button
              type="button"
              onClick={openComposer}
              className="rounded bg-zinc-900 px-2.5 py-1 text-[13px] font-medium text-white hover:bg-zinc-700"
            >
              New consultation
            </button>
          )}
        </nav>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-zinc-200">
        <div className="flex min-h-0 flex-col border-b border-zinc-200 lg:border-b-0">
          {screen.kind === "composing" ? (
            <Composer
              busy={screen.busy}
              error={screen.error}
              onSubmit={submit}
              onCancel={screen.busy ? null : showSample}
            />
          ) : (
            <EvidencePanel
              evidence={screen.result.evidence}
              highlight={provenanceOf(screen.result.note, selectedId)}
              selectedText={
                citableItems(screen.result.note).find((item) => item.id === selectedId)?.text ?? null
              }
            />
          )}
        </div>

        <div className="flex min-h-0 flex-col">
          {screen.kind === "composing" ? (
            <Waiting busy={screen.busy} />
          ) : (
            <NoteView
              note={screen.result.note}
              flags={screen.result.flags}
              evidence={screen.result.evidence}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          )}
        </div>
      </main>
    </div>
  );
}

function Waiting({ busy }: { busy: boolean }) {
  return (
    <section className="flex min-h-0 flex-col" aria-label="Note">
      <header className="flex items-baseline justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Note</h2>
      </header>
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <p className="max-w-xs text-center text-sm text-zinc-500" aria-live="polite">
          {busy
            ? "Writing the note…"
            : "The note will appear here, in point form, with every line linked to what it came from."}
        </p>
      </div>
    </section>
  );
}
