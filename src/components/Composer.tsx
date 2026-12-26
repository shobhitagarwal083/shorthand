"use client";

/**
 * Where a consultation gets in.
 *
 * Paste is the first path because it is how this will actually be tested, and
 * because it is the one input that cannot fail for an environmental reason -
 * no microphone permission, no upload, no network between a phone and a laptop.
 *
 * The text is never cleared on failure. A doctor who has just pasted a
 * consultation and been handed an error must not also lose the consultation.
 */

import { useEffect, useRef, useState } from "react";
import { MAX_TRANSCRIPT_CHARS } from "@/lib/scribe/prompt";

interface Props {
  busy: boolean;
  error: { message: string; retryable: boolean } | null;
  onSubmit: (transcript: string) => void;
  onCancel: (() => void) | null;
}

export function Composer({ busy, error, onSubmit, onCancel }: Props) {
  const [text, setText] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);

  const trimmed = text.trim();
  const tooLong = trimmed.length > MAX_TRANSCRIPT_CHARS;
  const ready = trimmed.length > 0 && !tooLong && !busy;

  return (
    <section className="flex min-h-0 flex-col" aria-label="New consultation">
      <header className="flex items-baseline justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Consultation
        </h2>
        <p className="text-xs text-zinc-500">paste the transcript</p>
      </header>

      <form
        className="flex min-h-0 flex-1 flex-col gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onSubmit(trimmed);
        }}
      >
        {error ? (
          <p
            role="alert"
            className="rounded border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800"
          >
            {error.message}
            {error.retryable ? " You can try again." : null}
          </p>
        ) : null}

        <textarea
          ref={field}
          value={text}
          onChange={(event) => setText(event.target.value)}
          disabled={busy}
          spellCheck={false}
          placeholder={
            "Paste what was said in the consultation.\n\nHinglish, Hindi, English or a mix — whatever the transcript gives you."
          }
          className="min-h-48 flex-1 resize-none rounded border border-zinc-300 p-3 text-[13.5px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-500 focus:outline-none disabled:bg-zinc-50 disabled:text-zinc-500"
        />

        <div className="flex items-center justify-between gap-3">
          <p className={`text-[11px] ${tooLong ? "text-red-700" : "text-zinc-500"}`}>
            {trimmed.length.toLocaleString()} / {MAX_TRANSCRIPT_CHARS.toLocaleString()}
            {tooLong ? " — too long to write in one note" : null}
          </p>
          <div className="flex items-center gap-2">
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className="rounded border border-zinc-300 px-3 py-1.5 text-[13px] text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
            ) : null}
            <button
              type="submit"
              disabled={!ready}
              className="rounded bg-zinc-900 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:bg-zinc-300"
            >
              {busy ? "Writing…" : "Write the note"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
