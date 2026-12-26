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
import { downscale } from "@/lib/downscale";

/** Matches the server, which in turn sits under the platform's body limit. */
const MAX_IMAGES = 3;

interface Attached {
  id: string;
  file: File;
  previewUrl: string;
}

interface Props {
  busy: boolean;
  error: { message: string; retryable: boolean } | null;
  onSubmit: (transcript: string, images: File[]) => void;
  onCancel: (() => void) | null;
}

export function Composer({ busy, error, onSubmit, onCancel }: Props) {
  const [text, setText] = useState("");
  const [images, setImages] = useState<Attached[]>([]);
  const [shrinking, setShrinking] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    field.current?.focus();
  }, []);

  // Object URLs are a leak if they are never given back.
  useEffect(() => () => images.forEach((image) => URL.revokeObjectURL(image.previewUrl)), [images]);

  const attach = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setShrinking(true);
    try {
      const room = MAX_IMAGES - images.length;
      const added: Attached[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        const { file: shrunk } = await downscale(file);
        added.push({
          id: `${Date.now()}-${added.length}`,
          file: shrunk,
          previewUrl: URL.createObjectURL(shrunk),
        });
      }
      setImages((current) => [...current, ...added]);
    } finally {
      setShrinking(false);
    }
  };

  const detach = (id: string) =>
    setImages((current) => {
      const going = current.find((image) => image.id === id);
      if (going) URL.revokeObjectURL(going.previewUrl);
      return current.filter((image) => image.id !== id);
    });

  const trimmed = text.trim();
  const tooLong = trimmed.length > MAX_TRANSCRIPT_CHARS;
  const ready = trimmed.length > 0 && !tooLong && !busy && !shrinking;

  return (
    <section className="flex min-h-0 flex-col" aria-label="New consultation">
      <header className="flex items-baseline justify-between gap-3 border-b border-zinc-200 px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Consultation
        </h2>
        <p className="text-xs text-zinc-500">paste the transcript, add a photograph</p>
      </header>

      <form
        className="flex min-h-0 flex-1 flex-col gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) onSubmit(trimmed, images.map((image) => image.file));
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

        <div className="shrink-0">
          {images.length > 0 ? (
            <ul className="mb-2 flex flex-wrap gap-2">
              {images.map((image) => (
                <li
                  key={image.id}
                  className="flex items-center gap-2 rounded border border-sky-300 bg-sky-50 py-1 pl-1 pr-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={image.previewUrl}
                    alt=""
                    className="h-9 w-9 rounded-sm object-cover"
                  />
                  <span className="max-w-40 truncate text-[12px] text-sky-900">
                    {image.file.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => detach(image.id)}
                    disabled={busy}
                    aria-label={`Remove ${image.file.name}`}
                    className="text-[13px] leading-none text-sky-700 hover:text-sky-900 disabled:opacity-50"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <label
            className={`inline-flex cursor-pointer items-center gap-1.5 text-[12px] ${
              images.length >= MAX_IMAGES || busy
                ? "cursor-not-allowed text-zinc-400"
                : "text-sky-700 hover:text-sky-900"
            }`}
          >
            <input
              type="file"
              accept="image/*"
              multiple
              disabled={busy || images.length >= MAX_IMAGES}
              onChange={(event) => {
                void attach(event.target.files);
                event.target.value = "";
              }}
              className="sr-only"
            />
            <span aria-hidden>+</span>
            <span>
              {shrinking
                ? "Preparing…"
                : images.length >= MAX_IMAGES
                  ? `${MAX_IMAGES} photographs is the limit`
                  : "Photograph of a strip or report"}
            </span>
          </label>
        </div>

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
