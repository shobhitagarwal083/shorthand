/**
 * The safety rails, derived from the note rather than asked of the model.
 *
 * A model asked to report its own mistakes reports the ones it is willing to
 * admit. These checks run over the finished note, so they hold whatever the
 * model said about itself.
 *
 * Deliberately narrow. A scribe that flags everything is a scribe whose flags
 * get ignored, and in a two-minute consultation an ignored flag is worse than
 * no flag because it cost a glance. So each rule below earns its place by
 * naming a specific thing to look at, never by hedging.
 */

import { citableItems, drugFields, fieldId, SECTION_LABELS } from "../note";
import { DRUG_FIELDS, type Evidence, type Flag, type Note } from "../types";
import { conflictsFor } from "./allergy";
import { drugLabel, unaccountedFigures, unsupportedFields } from "./prescription";

/** The fields whose absence makes a prescription unsafe to hand over. */
const REQUIRED_FOR_SAFETY = ["dose", "duration"] as const;

export function deriveFlags(note: Note, evidence: Evidence[] = []): Flag[] {
  const flags: Flag[] = [];

  /**
   * A prescription whose own citation did not resolve, but whose fields did,
   * is not unsourced - every value on it can be traced. Saying otherwise put
   * "has no source in the evidence" on a row where the dose, the frequency
   * and the duration were each sitting there cited, which is the kind of
   * false alarm that costs a rail its credibility.
   */
  const partlySourced = new Set(
    note.rx
      .filter((drug) => DRUG_FIELDS.some((key) => drug[key].provenance.length > 0))
      .map((drug) => drug.id),
  );

  /** Lines the doctor rewrote. Their own words need no citation. */
  const edited = new Set(
    (["allergies", "complaints", "history", "examination", "diagnosis", "advice"] as const)
      .flatMap((section) => note[section])
      .filter((line) => line.edited)
      .map((line) => line.id),
  );

  // A line with nothing behind it is a line the model asserted on its own.
  for (const item of citableItems(note)) {
    if (item.provenance.length > 0 || item.id.includes(".")) continue;
    if (partlySourced.has(item.id)) continue;
    if (edited.has(item.id)) continue;
    flags.push({
      id: `unsourced-${item.id}`,
      severity: "danger",
      message: `"${item.text}" has no source in the evidence. Check it before signing.`,
      targetId: item.id,
    });
  }

  for (const drug of note.rx) {
    if (!drug.name.value.stated) {
      flags.push({
        id: `unnamed-${drug.id}`,
        severity: "danger",
        message: "A prescription has no drug name.",
        targetId: drug.id,
      });
      continue;
    }
    const name = drugLabel(drug);

    // The allergy rail. Checked first and reported first: of everything on
    // this screen it is the one finding that changes what the doctor does
    // next rather than what they write down.
    for (const allergy of note.allergies) {
      const conflict = conflictsFor(name, allergy.text);
      if (!conflict) continue;
      flags.push(
        conflict.kind === "conflict"
          ? {
              id: `allergy-${drug.id}-${allergy.id}`,
              severity: "danger",
              message: `${name} is ${conflict.drugClass}, and this consultation states "${allergy.text}".`,
              targetId: drug.id,
            }
          : {
              id: `cross-${drug.id}-${allergy.id}`,
              severity: "warning",
              message: `${name} is ${conflict.drugClass} and this consultation states "${allergy.text}" — ${conflict.because}.`,
              targetId: drug.id,
            },
      );
    }

    // Invented: a value with no citation that resolves.
    for (const field of unsupportedFields(drug)) {
      flags.push({
        id: `unsupported-${fieldId(drug.id, field.key)}`,
        severity: "danger",
        message: `${name}: "${field.text}" is not in the transcript. Nothing was said that states this ${field.label}.`,
        targetId: drug.id,
      });
    }

    // Dropped: the doctor said a figure that reached no field.
    const figures = unaccountedFigures(drug, evidence);
    if (figures.length > 0) {
      const list = figures.map((f) => `"${f}"`).join(", ");
      flags.push({
        id: `unaccounted-${drug.id}`,
        severity: "danger",
        message: `${name}: the source says ${list}, which appears nowhere in this prescription. Check the dose.`,
        targetId: drug.id,
      });
      // The generic "no dose stated" below would say less about the same drug.
      continue;
    }

    const missing = drugFields(drug)
      .filter((f) => !f.field.value.stated)
      .map((f) => f.label)
      .filter((label): label is (typeof REQUIRED_FOR_SAFETY)[number] =>
        (REQUIRED_FOR_SAFETY as readonly string[]).includes(label),
      );

    if (missing.length > 0) {
      flags.push({
        id: `incomplete-${drug.id}`,
        severity: "warning",
        message: `${name} prescribed with ${missing.map((m) => `no ${m}`).join(" and ")} stated.`,
        targetId: drug.id,
      });
    }
  }

  return flags;
}

/** Used by the empty and error states to say which sections came back bare. */
export const emptySections = (note: Note): string[] =>
  (["complaints", "history", "examination", "diagnosis", "rx", "advice"] as const)
    .filter((section) => note[section].length === 0)
    .map((section) => SECTION_LABELS[section]);
