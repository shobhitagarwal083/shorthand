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

import Link from "next/link";
import { useRef, useState } from "react";
import { Composer } from "./Composer";
import { EvidencePanel } from "./EvidencePanel";
import { Meter } from "./Meter";
import { NoteView } from "./NoteView";
import { ApiError, requestNote } from "@/lib/api";
import { citableItems, provenanceOf } from "@/lib/note";
import type { Sample } from "@/lib/samples";
import type { ScribeResult } from "@/lib/types";

type Screen =
  | { kind: "note"; result: ScribeResult; isSample: boolean }
  | { kind: "composing"; error: { message: string; retryable: boolean } | null; busy: boolean };

export function ScribeScreen({ samples }: { samples: Sample[] }) {
  const [screen, setScreen] = useState<Screen>({
    kind: "note",
    result: samples[0].result,
    isSample: true,
  });
  const [sampleId, setSampleId] = useState<string>(samples[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const inFlight = useRef<AbortController | null>(null);

  const openComposer = () => {
    inFlight.current?.abort();
    setSelectedId(null);
    setScreen({ kind: "composing", error: null, busy: false });
  };

  const showSample = (chosen: Sample) => {
    inFlight.current?.abort();
    setSelectedId(null);
    setSampleId(chosen.id);
    setScreen({ kind: "note", result: chosen.result, isSample: true });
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
        <Link
          href="/assumptions"
          className="text-[13px] text-sky-700 underline underline-offset-2 hover:text-sky-900"
        >
          Assumptions
        </Link>
        <nav className="ml-auto flex items-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Worked examples">
            {samples.map((entry) => {
              const showing = screen.kind === "note" && screen.isSample && sampleId === entry.id;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => showSample(entry)}
                  aria-pressed={showing}
                  title={entry.blurb}
                  aria-label={`${entry.title}: ${entry.blurb}`}
                  className={`rounded border px-2.5 py-1 text-[13px] transition-colors ${
                    showing
                      ? "border-zinc-400 bg-zinc-100 font-medium text-zinc-900"
                      : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
                  }`}
                >
                  {entry.title}
                </button>
              );
            })}
          </div>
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
              onCancel={
                // Cancelling goes back to whichever example they were on, not
                // always the first one.
                screen.busy
                  ? null
                  : () => showSample(samples.find((s) => s.id === sampleId) ?? samples[0])
              }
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
            >
              <Meter metrics={screen.result.metrics} flags={screen.result.flags} />
            </NoteView>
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
