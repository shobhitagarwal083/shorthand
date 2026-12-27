/**
 * The same line, twice.
 *
 * Observed on the live model: a consultation where the doctor asks about a
 * penicillin allergy and the patient confirms it produced **two** allergy
 * lines, `al1` and `al2`, both reading "Penicillin - rash". The model had
 * taken the question and the answer as two statements of the same fact.
 *
 * It is intermittent - the identical request twice more returned one line -
 * which makes it exactly the kind of thing a judge finds and the author never
 * does. The cost is not cosmetic either: every flag attached to that line
 * fires twice, so a single allergy conflict is reported as two, and a doctor
 * counting red marks is counting the wrong number.
 *
 * A note has no use for the same line twice. Nothing is lost by collapsing
 * them and something is gained, because the surviving line takes the better
 * citation of the two.
 *
 * Deliberately **not** applied to prescriptions. Two lines reading the same
 * thing are redundant; two drugs with the same name are a real prescribing
 * pattern - a loading dose and a maintenance dose, or the same drug at two
 * times of day - and collapsing them would delete a doctor's instruction.
 */

import type { NoteLine } from "../types";

/** A line before it is given an id, which is assigned after collapsing. */
export type UnnumberedLine = Omit<NoteLine, "id">;

/**
 * What counts as the same line. Case and spacing only: a model that writes
 * "Penicillin - rash" once and "penicillin  -  rash" once has said one thing.
 * Nothing cleverer, because every further normalisation - stripping
 * punctuation, folding dashes, stemming - risks collapsing two findings that
 * a doctor meant to keep apart, and that failure is silent and unrecoverable.
 */
const sameLine = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

export function withoutRepeats(lines: UnnumberedLine[]): UnnumberedLine[] {
  const kept: UnnumberedLine[] = [];
  const seen = new Map<string, number>();

  for (const line of lines) {
    const key = sameLine(line.text);
    const at = seen.get(key);

    if (at === undefined) {
      seen.set(key, kept.length);
      kept.push(line);
      continue;
    }

    /**
     * The first wording wins, because it is the one the model chose to lead
     * with. But a citation is worth more than a position: if the line already
     * kept has no provenance and this repeat does, take it. Otherwise an
     * arbitrary ordering decides whether a true line is flagged unsourced.
     */
    if (kept[at].provenance.length === 0 && line.provenance.length > 0) {
      kept[at] = { ...kept[at], provenance: line.provenance };
    }
  }

  return kept;
}
