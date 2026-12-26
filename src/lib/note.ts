/**
 * A flat view over a Note.
 *
 * The note is stored by section because that is how a doctor reads it, but
 * three other things need it as a flat list of citable items: looking up which
 * spans to highlight when a line is clicked, counting characters for the
 * work-added meter, and checking in tests that nothing is left uncited.
 * Keeping one traversal here means those three cannot drift apart.
 */

import { DRUG_FIELDS, type Drug, type DrugField, type DrugFieldKey, type Note, type Span } from "./types";

export type SectionKey =
  | "allergies"
  | "complaints"
  | "history"
  | "examination"
  | "diagnosis"
  | "rx"
  | "advice"
  | "followUp";

export const SECTION_LABELS: Record<SectionKey, string> = {
  allergies: "Allergies",
  complaints: "Complaints",
  history: "History",
  examination: "Examination",
  diagnosis: "Diagnosis",
  rx: "Rx",
  advice: "Advice",
  followUp: "Follow-up",
};

/** Anything in the note that can be clicked to reveal its source. */
export interface CitableItem {
  id: string;
  section: SectionKey;
  /** What the doctor reads on that line, flattened for counting and copying. */
  text: string;
  provenance: Span[];
}

/**
 * A drug flattened to the words a doctor would read, with the fields that were
 * never stated simply absent. The name leads, because that is what is checked
 * first and what a search for this drug has to match.
 */
const drugText = (drug: Drug): string =>
  DRUG_FIELDS.map((key) => drug[key].value)
    .filter((v) => v.stated)
    .map((v) => (v.stated ? v.text : ""))
    .join(" ");

export function citableItems(note: Note): CitableItem[] {
  const items: CitableItem[] = [];
  const lineSections = ["allergies", "complaints", "history", "examination", "diagnosis", "advice"] as const;

  for (const section of lineSections) {
    for (const line of note[section]) {
      items.push({ id: line.id, section, text: line.text, provenance: line.provenance });
    }
  }
  for (const drug of note.rx) {
    items.push({ id: drug.id, section: "rx", text: drugText(drug), provenance: drug.provenance });
    // Each field is separately citable, so clicking "5 ml" shows where the
    // 5 ml was said rather than where the prescription was said.
    for (const key of DRUG_FIELDS) {
      const field = drug[key];
      if (!field.value.stated) continue;
      items.push({
        id: fieldId(drug.id, key),
        section: "rx",
        text: field.value.text,
        provenance: field.provenance,
      });
    }
  }
  return items;
}

/** The citable id of one field of one drug, e.g. "rx1.strength". */
export const fieldId = (drugId: string, key: DrugFieldKey): string => `${drugId}.${key}`;

/** The spans to highlight for a given item id, or none if the id is unknown. */
export function provenanceOf(note: Note, id: string | null): Span[] {
  if (id === null) return [];
  return citableItems(note).find((item) => item.id === id)?.provenance ?? [];
}

/** What a doctor calls each field when they are checking it. */
export const FIELD_LABELS: Record<DrugFieldKey, string> = {
  name: "drug name",
  strength: "dose",
  frequency: "frequency",
  duration: "duration",
  route: "route",
};

/**
 * A drug as the four things a prescription has to say after its name, in the
 * order a doctor reads them. Route is deliberately last: it is almost always
 * oral and almost never the thing being checked.
 */
export function drugFields(
  drug: Drug,
): Array<{ key: DrugFieldKey; label: string; field: DrugField }> {
  return (["strength", "frequency", "duration", "route"] as const).map((key) => ({
    key,
    label: FIELD_LABELS[key],
    field: drug[key],
  }));
}

/** The fields of a prescription that were never stated. Drives the flags. */
export const unstatedFields = (drug: Drug): string[] =>
  drugFields(drug)
    .filter((f) => !f.field.value.stated)
    .map((f) => f.label);

/** True when the note has nothing in it at all. */
export const isEmptyNote = (note: Note): boolean =>
  citableItems(note).length === 0 && !note.followUp.stated;
