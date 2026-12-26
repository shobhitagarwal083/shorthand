"use client";

/**
 * Getting the note out of the app.
 *
 * A note that cannot be copied has to be retyped, and retyping it is the cost
 * this whole project exists to remove. These two buttons are therefore not a
 * convenience; without them the thing does not do its job.
 */

import { useEffect, useRef, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { noteToText } from "@/lib/export";
import type { Note } from "@/lib/types";

export function NoteActions({ note }: { note: Note }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const copy = async () => {
    await copyText(noteToText(note));
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="no-print flex items-center gap-1.5">
      <button
        type="button"
        onClick={copy}
        aria-label="Copy the note as plain text"
        className={`rounded border px-2 py-0.5 text-[11.5px] transition-colors ${
          copied
            ? "border-emerald-300 bg-emerald-50 text-emerald-800"
            : "border-zinc-300 text-zinc-700 hover:bg-zinc-50"
        }`}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        aria-label="Print the note"
        className="rounded border border-zinc-300 px-2 py-0.5 text-[11.5px] text-zinc-700 transition-colors hover:bg-zinc-50"
      >
        Print
      </button>
    </div>
  );
}
