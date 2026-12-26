/**
 * The note, as plain text a doctor can paste anywhere.
 *
 * A note that cannot leave the app is a note that has to be retyped, and
 * retyping it is exactly the cost this project exists to remove. So the output
 * here is deliberately dull: no markdown, no box drawing, nothing that will
 * arrive in an EMR field as punctuation soup. Just labelled sections and
 * hyphens, which survive every text box ever built.
 *
 * Two things are kept that a prettier export would drop:
 *
 *   - **"[dose not stated]" stays in.** It is part of what the note says. A
 *     doctor pasting this into a record should carry the gap with them, not a
 *     tidied version that reads as if the dose were known.
 *   - **Flags do not.** They are the scribe's working, not the clinical
 *     record, and a line reading "this is a penicillin" does not belong in a
 *     patient's chart. They are resolved on screen, before the copy.
 */

import { DRUG_FIELDS, type Drug, type Note } from "./types";
import { FIELD_LABELS, SECTION_LABELS } from "./note";

/** Sections that hold plain lines, in the order a note is read. */
const LINE_SECTIONS = ["allergies", "complaints", "history", "examination", "diagnosis"] as const;

const drugLine = (drug: Drug, index: number): string => {
  const parts: string[] = [];
  for (const key of DRUG_FIELDS) {
    const field = drug[key];
    if (field.value.stated) parts.push(field.value.text);
    else if (key === "name") parts.push("[drug name not stated]");
    else if (key === "strength" || key === "duration") parts.push(`[${FIELD_LABELS[key]} not stated]`);
  }
  return `${index + 1}. ${parts.join(" ")}`;
};

export function noteToText(note: Note, today = new Date()): string {
  const blocks: string[] = [];
  const date = today.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  blocks.push(`OPD note — ${date}`);

  for (const section of LINE_SECTIONS) {
    const lines = note[section];
    if (lines.length === 0) continue;
    blocks.push(
      [
        SECTION_LABELS[section].toUpperCase(),
        ...lines.map((line) => `- ${line.text}`),
      ].join("\n"),
    );
  }

  if (note.rx.length > 0) {
    blocks.push(["RX", ...note.rx.map(drugLine)].join("\n"));
  }

  if (note.advice.length > 0) {
    blocks.push(["ADVICE", ...note.advice.map((line) => `- ${line.text}`)].join("\n"));
  }

  if (note.followUp.stated) {
    blocks.push(`FOLLOW-UP\n${note.followUp.text}`);
  }

  return blocks.join("\n\n");
}
