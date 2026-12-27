/**
 * The assumptions, served from the app itself.
 *
 * The submission is a link and a statement of assumptions, so the statement
 * has to be reachable from the link rather than only from the repository. The
 * repository was private when this page was written and is public now, which
 * changes nothing here: a reader handed one URL should not have to be handed a
 * second one, and asking them to go and find a file in a source tree is asking
 * most of them not to read it.
 *
 * So the page renders the same ASSUMPTIONS.md the repository carries. One file,
 * one source of truth, and no chance of the deployed claims drifting from the
 * committed ones - which matters more than where it is hosted, because this
 * document is where the project admits what is wrong with it.
 *
 * The file is read at build time, so this page is static: no filesystem access
 * and no markdown parsing happen while anyone is waiting for it.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { marked } from "marked";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Assumptions — Shorthand",
  description:
    "What was assumed, what was deliberately not built, and what is wrong with it.",
};

export default function Assumptions() {
  const source = readFileSync(join(process.cwd(), "ASSUMPTIONS.md"), "utf8");
  const html = marked.parse(source, { async: false, gfm: true });

  return (
    <div className="min-h-dvh bg-white">
      <header className="no-print sticky top-0 z-10 flex items-center gap-3 border-b border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur">
        <Link
          href="/"
          className="text-base font-semibold tracking-tight text-zinc-900 hover:underline"
        >
          Shorthand
        </Link>
        <span className="text-[13px] text-zinc-500">the assumptions</span>
        <Link
          href="/"
          className="ml-auto rounded border border-zinc-300 px-2.5 py-1 text-[13px] text-zinc-700 hover:bg-zinc-50"
        >
          Open the scribe
        </Link>
      </header>

      <main className="mx-auto max-w-3xl px-5 py-8">
        <article className="longform" dangerouslySetInnerHTML={{ __html: html }} />
      </main>
    </div>
  );
}
