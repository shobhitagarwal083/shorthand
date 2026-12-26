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
import { useEffect, useMemo, useRef, useState } from "react";
import { Composer } from "./Composer";
import { EvidencePanel } from "./EvidencePanel";
import { Meter } from "./Meter";
import { NoteView } from "./NoteView";
import { ApiError, requestNote } from "@/lib/api";
import { citableItems, provenanceOf } from "@/lib/note";
import type { Sample } from "@/lib/samples";
import type { Note, ScribeResult } from "@/lib/types";
import { applyEdit, removeLine } from "@/lib/edit";
import { createStopwatch } from "@/lib/stopwatch";
import { copyText } from "@/lib/clipboard";
import { noteToText } from "@/lib/export";
import { Shortcuts } from "./Shortcuts";
import { deriveFlags } from "@/lib/scribe/flags";

type Screen =
  /**
   * `note` is the working copy and starts as `result.note`. They diverge the
   * moment the doctor corrects anything, and both are kept: the result holds
   * the evidence and the timings, the working copy holds what will be signed.
   */
  | { kind: "note"; result: ScribeResult; note: Note; isSample: boolean }
  | {
      kind: "composing";
      error: { message: string; retryable: boolean } | null;
      busy: boolean;
      /** So the wait can say which step it is on. */
      withPhotograph: boolean;
    };

export function ScribeScreen({ samples }: { samples: Sample[] }) {
  const [screen, setScreen] = useState<Screen>({
    kind: "note",
    result: samples[0].result,
    note: samples[0].result.note,
    isSample: true,
  });
  const [sampleId, setSampleId] = useState<string>(samples[0].id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /** Which panel a phone shows. Ignored from `lg` up, where both are visible. */
  const [phonePane, setPhonePane] = useState<"note" | "evidence">("note");
  const [showKeys, setShowKeys] = useState(false);
  /** Bumped per attempt, so the waiting message starts from its first stage. */
  const [attempt, setAttempt] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingMs, setEditingMs] = useState(0);
  const inFlight = useRef<AbortController | null>(null);
  /** How long the doctor has spent correcting. The meter's one stopwatch. */
  const correcting = useRef(createStopwatch());

  /**
   * Flags are re-derived from the working note rather than carried over from
   * the server, so a correction clears the flag it answers. A doctor who
   * supplies the dose the scribe could not find should watch the warning go,
   * not be told again that it is missing.
   */
  const liveFlags = useMemo(
    () => (screen.kind === "note" ? deriveFlags(screen.note, screen.result.evidence) : []),
    [screen],
  );

  const stopTimingEdit = () => {
    setEditingMs(correcting.current.stop());
    setEditingId(null);
  };

  const startEdit = (id: string) => {
    correcting.current.start();
    setEditingId(id);
  };

  const forgetEdits = () => {
    setEditingId(null);
    setEditingMs(correcting.current.reset());
  };

  const commitEdit = (id: string, text: string) => {
    stopTimingEdit();
    setScreen((current) =>
      current.kind === "note" ? { ...current, note: applyEdit(current.note, id, text) } : current,
    );
  };

  const remove = (id: string) => {
    setSelectedId((current) => (current === id ? null : current));
    setScreen((current) =>
      current.kind === "note" ? { ...current, note: removeLine(current.note, id) } : current,
    );
  };

  const openComposer = () => {
    inFlight.current?.abort();
    setSelectedId(null);
    forgetEdits();
    setScreen({ kind: "composing", error: null, busy: false, withPhotograph: false });
  };

  const showSample = (chosen: Sample) => {
    inFlight.current?.abort();
    setSelectedId(null);
    setSampleId(chosen.id);
    forgetEdits();
    setScreen({ kind: "note", result: chosen.result, note: chosen.result.note, isSample: true });
  };

  const submit = async (transcript: string, images: File[]) => {
    inFlight.current?.abort();
    const controller = new AbortController();
    inFlight.current = controller;

    setAttempt((n) => n + 1);
    setScreen({ kind: "composing", error: null, busy: true, withPhotograph: images.length > 0 });
    try {
      const result = await requestNote(transcript, images, controller.signal);
      if (controller.signal.aborted) return;
      setSelectedId(null);
      setScreen({ kind: "note", result, note: result.note, isSample: false });
    } catch (error) {
      if (controller.signal.aborted) return;
      setScreen({
        kind: "composing",
        busy: false,
        withPhotograph: images.length > 0,
        error:
          error instanceof ApiError
            ? { message: error.message, retryable: error.retryable }
            : { message: "Something went wrong and no note was written.", retryable: true },
      });
    }
  };

  /** Every selectable id, in the order they appear on screen. */
  const order = useMemo(
    () => (screen.kind === "note" ? citableItems(screen.note).map((item) => item.id) : []),
    [screen],
  );

  /**
   * Keys, for someone doing this forty times a morning.
   *
   * Nothing fires while a field has focus: a doctor typing "no koi dard" into
   * a diagnosis must not have the "n" open a new consultation. The editor
   * stops propagation too, so this is belt and braces on purpose.
   */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, [contenteditable]")) return;

      if (event.key === "Escape") {
        setShowKeys(false);
        setSelectedId(null);
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setShowKeys((open) => !open);
        return;
      }
      if (screen.kind !== "note") return;

      if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
        event.preventDefault();
        void copyText(noteToText(screen.note));
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.key === "n") {
        event.preventDefault();
        openComposer();
        return;
      }

      const step = event.key === "j" || event.key === "ArrowDown" ? 1 : event.key === "k" || event.key === "ArrowUp" ? -1 : 0;
      if (step !== 0 && order.length > 0) {
        event.preventDefault();
        const at = selectedId ? order.indexOf(selectedId) : -1;
        // From nothing selected, j starts at the top and k at the bottom.
        const next = at < 0 ? (step > 0 ? 0 : order.length - 1) : (at + step + order.length) % order.length;
        setSelectedId(order[next]);
        setPhonePane("evidence");
        return;
      }

      if (!selectedId) return;
      if (event.key === "e") {
        event.preventDefault();
        startEdit(selectedId);
      }
      if (event.key === "Backspace" || event.key === "Delete") {
        event.preventDefault();
        remove(selectedId);
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="no-print flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-zinc-200 px-4 py-3">
        <h1 className="text-base font-semibold tracking-tight text-zinc-900">Shorthand</h1>
        <p className="hidden text-[13px] text-zinc-500 md:block">
          OPD scribe — point form, and every line shows where it came from
        </p>
        <Link
          href="/assumptions"
          className="text-[13px] text-sky-700 underline underline-offset-2 hover:text-sky-900"
        >
          Assumptions
        </Link>
        <nav className="ml-auto flex min-w-0 items-center gap-2">
          <div
            className="flex min-w-0 items-center gap-1 overflow-x-auto"
            role="group"
            aria-label="Worked examples"
          >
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
                  className={`shrink-0 whitespace-nowrap rounded border px-2.5 py-1 text-[13px] transition-colors ${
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
              onClick={() => setShowKeys(true)}
              aria-label="Keyboard shortcuts"
              title="Keyboard shortcuts (?)"
              className="hidden h-6 w-6 items-center justify-center rounded border border-zinc-300 text-[12px] text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900 sm:flex"
            >
              ?
            </button>
          )}
          {screen.kind === "composing" ? null : (
            <button
              type="button"
              onClick={openComposer}
              title="New consultation (n)"
              className="shrink-0 rounded bg-zinc-900 px-3 py-1 text-[13px] font-medium text-white transition-colors hover:bg-zinc-700"
            >
              New<span className="hidden sm:inline"> consultation</span>
            </button>
          )}
        </nav>
      </header>

      {screen.kind === "note" ? (
        <div
          role="tablist"
          aria-label="Panel"
          className="no-print flex shrink-0 gap-1 border-b border-zinc-200 px-3 py-1.5 lg:hidden"
        >
          {(["note", "evidence"] as const).map((pane) => (
            <button
              key={pane}
              type="button"
              role="tab"
              aria-selected={phonePane === pane}
              onClick={() => setPhonePane(pane)}
              className={`flex-1 rounded px-3 py-1 text-[13px] capitalize transition-colors ${
                phonePane === pane
                  ? "bg-zinc-900 font-medium text-white"
                  : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              {pane}
            </button>
          ))}
        </div>
      ) : null}

      {showKeys ? <Shortcuts onClose={() => setShowKeys(false)} /> : null}

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2 lg:divide-x lg:divide-zinc-200">
        <div
          className={`min-h-0 flex-col border-b border-zinc-200 lg:flex lg:border-b-0 ${
            screen.kind === "composing" || phonePane === "evidence" ? "flex" : "hidden"
          }`}
        >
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
              highlight={provenanceOf(screen.note, selectedId)}
              selectedText={
                citableItems(screen.note).find((item) => item.id === selectedId)?.text ?? null
              }
            />
          )}
        </div>

        <div
          className={`min-h-0 flex-col lg:flex ${
            screen.kind === "composing" || phonePane === "note" ? "flex" : "hidden"
          }`}
        >
          {screen.kind === "composing" ? (
            <Waiting key={attempt} busy={screen.busy} withPhotograph={screen.withPhotograph} />
          ) : (
            <NoteView
              note={screen.note}
              flags={liveFlags}
              evidence={screen.result.evidence}
              selectedId={selectedId}
              onSelect={(id) => {
                setSelectedId(id);
                // On a phone the evidence is on the other panel, so asking to
                // see a source means asking to be taken to it.
                if (id) setPhonePane("evidence");
              }}
              editingId={editingId}
              onEditStart={startEdit}
              onEdit={commitEdit}
              onEditCancel={stopTimingEdit}
              onRemove={remove}
            >
              <Meter
                metrics={screen.result.metrics}
                flags={liveFlags}
                editingMs={editingMs}
              />
            </NoteView>
          )}
        </div>
      </main>
    </div>
  );
}

/**
 * What is happening while the doctor waits.
 *
 * One undifferentiated spinner for an operation that may be reading a
 * photograph *and* writing a note tells someone staring at it nothing, and a
 * wait you cannot account for feels twice as long. Reading a strip is its own
 * step with its own latency, so it says so.
 */
function Waiting({ busy, withPhotograph }: { busy: boolean; withPhotograph: boolean }) {
  const [stage, setStage] = useState(0);

  // No reset here: the caller remounts this with a fresh key per attempt,
  // which is cheaper than a state reset that cascades a render.
  useEffect(() => {
    if (!busy) return;
    // Reading a strip takes roughly two seconds, so the message moves on at
    // about the time the work does. It is an honest guess at the handover,
    // not a progress bar pretending to know.
    const timer = setTimeout(() => setStage(1), withPhotograph ? 2200 : 600);
    return () => clearTimeout(timer);
  }, [busy, withPhotograph]);

  const message = !busy
    ? "The note will appear here, in point form, with every line linked to what it came from."
    : withPhotograph && stage === 0
      ? "Reading the photograph…"
      : "Writing the note…";

  return (
    <section className="flex min-h-0 flex-col" aria-label="Note">
      <header className="flex items-baseline justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Note</h2>
      </header>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-10">
        {busy ? (
          <span className="flex gap-1" aria-hidden>
            {[0, 1, 2].map((dot) => (
              <span
                key={dot}
                className="h-1.5 w-1.5 animate-pulse rounded-full bg-zinc-400"
                style={{ animationDelay: `${dot * 180}ms` }}
              />
            ))}
          </span>
        ) : null}
        <p className="max-w-xs text-center text-sm text-zinc-500" aria-live="polite">
          {message}
        </p>
      </div>
    </section>
  );
}
