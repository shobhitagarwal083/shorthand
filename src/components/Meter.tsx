/**
 * The work-added meter.
 *
 * Deliberately quiet and deliberately at the bottom: it is an honesty
 * instrument, not a score. It is also marked no-print, because a signed
 * clinical note should not carry the scribe's opinion of its own usefulness.
 *
 * The breakdown is shown rather than a single headline number, because the
 * headline is an estimate and the breakdown is where a reader can see which
 * part of it they disagree with.
 */

import Link from "next/link";
import { duration, workload } from "@/lib/meter";
import type { Flag, Metrics } from "@/lib/types";

const TONE = {
  saved: { bar: "bg-emerald-500", text: "text-emerald-800" },
  lost: { bar: "bg-red-500", text: "text-red-800" },
  level: { bar: "bg-zinc-400", text: "text-zinc-700" },
} as const;

export function Meter({
  metrics,
  flags,
  editingMs = 0,
}: {
  metrics: Metrics;
  flags: Flag[];
  editingMs?: number;
}) {
  const work = workload(metrics, flags, editingMs);
  const tone = TONE[work.net];

  // Two bars against the longer of the two, so the comparison is to scale.
  const longest = Math.max(work.addedSeconds, work.writingSeconds, 1);
  const width = (seconds: number) => `${Math.max(2, (seconds / longest) * 100)}%`;

  const verdict =
    work.net === "saved"
      ? `about ${duration(work.savedSeconds)} faster than writing it`
      : work.net === "lost"
        ? `about ${duration(work.savedSeconds)} slower than writing it`
        : "about the same as writing it";

  return (
    <section className="no-print mt-6 border-t border-zinc-200 pt-3 text-[11.5px] text-zinc-600">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-semibold uppercase tracking-wider text-zinc-500">What this cost</h3>
        <p className={`font-medium ${tone.text}`}>{verdict}</p>
      </div>

      <dl className="mt-2 space-y-1.5">
        <div className="flex items-center gap-2">
          <dt className="w-24 shrink-0">This scribe</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
              <span className={`block h-full ${tone.bar}`} style={{ width: width(work.addedSeconds) }} />
            </span>
            <span className="w-28 shrink-0 text-right tabular-nums text-zinc-700">
              {duration(work.addedSeconds)}
            </span>
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="w-24 shrink-0">By hand</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-2">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
              <span className="block h-full bg-zinc-400" style={{ width: width(work.writingSeconds) }} />
            </span>
            <span className="w-28 shrink-0 text-right tabular-nums text-zinc-700">
              {duration(work.writingSeconds)}
            </span>
          </dd>
        </div>
      </dl>

      <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
        Waiting {duration(work.waitingSeconds)} · reading {duration(work.readingSeconds)} ·
        checking {work.checkingSeconds === 0 ? "nothing flagged" : duration(work.checkingSeconds)}
        {work.editingSeconds > 0 ? ` · correcting ${duration(work.editingSeconds)}` : null}. The
        wait and any correcting are measured; reading and checking are estimates, and &ldquo;by hand&rdquo; assumes you
        would have written every line — so it flatters the scribe.{" "}
        <Link href="/assumptions" className="underline underline-offset-2 hover:text-zinc-700">
          The rates
        </Link>
        .
      </p>
    </section>
  );
}
