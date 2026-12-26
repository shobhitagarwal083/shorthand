"use client";

/**
 * Correcting one line in place.
 *
 * Enter saves, Escape abandons. Both matter: a doctor halfway through a
 * correction who gets interrupted — which is the normal case — needs one key
 * that puts the line back exactly as it was.
 */

import { useEffect, useRef, useState } from "react";

export function LineEditor({
  initial,
  label,
  onSave,
  onCancel,
}: {
  initial: string;
  label: string;
  onSave: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  return (
    <span className="flex w-full items-center gap-1.5">
      <input
        ref={field}
        value={text}
        aria-label={`Edit ${label}`}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onSave(text);
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
          // The row below listens for j/k and friends; a doctor typing "k"
          // into a diagnosis must not jump the selection.
          event.stopPropagation();
        }}
        // Blur saves rather than discards: clicking away from a correction you
        // have just typed and losing it is infuriating, and Escape is right
        // there for the other intent.
        onBlur={() => onSave(text)}
        className="min-w-0 flex-1 rounded border border-amber-400 bg-white px-1.5 py-0.5 text-[13.5px] text-zinc-900 outline-none ring-2 ring-amber-200"
      />
      <kbd className="hidden shrink-0 rounded bg-zinc-100 px-1 py-px font-mono text-[10px] text-zinc-500 sm:inline">
        ↵
      </kbd>
    </span>
  );
}
