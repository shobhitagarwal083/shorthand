/**
 * The doctor correcting the note.
 *
 * This is the feature the research argues for most directly. In the AIG
 * deployment, the reason given most often for abandoning an ambient scribe was
 * that correcting it took longer than typing the note from scratch. A scribe
 * you cannot correct in place is a scribe you rewrite elsewhere.
 *
 * The rule that keeps it honest: **an edited line stops claiming someone
 * else's evidence.** The scribe cited the transcript for what the model wrote;
 * once the doctor has rewritten it, the transcript no longer says that, and
 * continuing to show a citation would be the one lie this product cannot
 * afford. So provenance is dropped and the line is marked as the doctor's.
 *
 * Everything here returns a new note. Nothing mutates, so undo is a matter of
 * keeping the previous value.
 */

import { DRUG_FIELDS, notStated, stated, type Drug, type Note, type NoteLine } from "./types";

const LINE_SECTIONS = [
  "allergies",
  "complaints",
  "history",
  "examination",
  "diagnosis",
  "advice",
] as const;

/** "rx1.strength" -> ["rx1", "strength"]; anything else -> null. */
const splitFieldId = (id: string): [string, (typeof DRUG_FIELDS)[number]] | null => {
  const at = id.indexOf(".");
  if (at < 0) return null;
  const key = id.slice(at + 1);
  const known = DRUG_FIELDS.find((candidate) => candidate === key);
  return known ? [id.slice(0, at), known] : null;
};

const editLine = (line: NoteLine, text: string): NoteLine => ({
  ...line,
  text,
  // The transcript did not say this. Saying it did would be the one lie this
  // product cannot afford.
  provenance: [],
  edited: true,
});

/**
 * Apply one correction.
 *
 * `id` is a line id ("c1"), a drug field id ("rx1.strength"), a drug id
 * ("rx1", which edits its name) or "followUp". An unknown id returns the note
 * unchanged rather than throwing: a stale id from a click during a re-render
 * is not worth losing a note over.
 */
export function applyEdit(note: Note, id: string, raw: string): Note {
  const text = raw.trim();
  if (text.length === 0) return note;

  for (const section of LINE_SECTIONS) {
    if (note[section].some((line) => line.id === id)) {
      return {
        ...note,
        [section]: note[section].map((line) => (line.id === id ? editLine(line, text) : line)),
      };
    }
  }

  if (id === "followUp") {
    return { ...note, followUp: stated(text) };
  }

  const field = splitFieldId(id);
  if (field) {
    const [drugId, key] = field;
    return {
      ...note,
      rx: note.rx.map((drug) =>
        drug.id === drugId
          ? { ...drug, [key]: { value: stated(text), provenance: [], edited: true } }
          : drug,
      ),
    };
  }

  if (note.rx.some((drug) => drug.id === id)) {
    return {
      ...note,
      rx: note.rx.map((drug) =>
        drug.id === id
          ? { ...drug, name: { value: stated(text), provenance: [], edited: true } }
          : drug,
      ),
    };
  }

  return note;
}

/**
 * Remove a line, a whole prescription, or clear one prescription field.
 *
 * A wrong line should cost a second to remove. Leaving the doctor to select
 * and delete text inside a field they then have to re-read is the sort of
 * friction that adds up over forty patients.
 */
export function removeLine(note: Note, id: string): Note {
  for (const section of LINE_SECTIONS) {
    if (note[section].some((line) => line.id === id)) {
      return { ...note, [section]: note[section].filter((line) => line.id !== id) };
    }
  }

  if (id === "followUp") return { ...note, followUp: notStated };

  const field = splitFieldId(id);
  if (field) {
    const [drugId, key] = field;
    return {
      ...note,
      rx: note.rx.map((drug) =>
        drug.id === drugId
          ? { ...drug, [key]: { value: notStated, provenance: [], edited: true } }
          : drug,
      ),
    };
  }

  if (note.rx.some((drug) => drug.id === id)) {
    return { ...note, rx: note.rx.filter((drug) => drug.id !== id) };
  }

  return note;
}

/** What the editor should open with, for any editable id. */
export function textOf(note: Note, id: string): string | null {
  for (const section of LINE_SECTIONS) {
    const line = note[section].find((candidate) => candidate.id === id);
    if (line) return line.text;
  }
  if (id === "followUp") return note.followUp.stated ? note.followUp.text : "";

  const field = splitFieldId(id);
  if (field) {
    const [drugId, key] = field;
    const drug = note.rx.find((candidate) => candidate.id === drugId);
    if (!drug) return null;
    return drug[key].value.stated ? drug[key].value.text : "";
  }

  const drug = note.rx.find((candidate) => candidate.id === id);
  if (drug) return drug.name.value.stated ? drug.name.value.text : "";
  return null;
}

/** True once any part of this note is the doctor's own words. */
export const hasEdits = (note: Note): boolean =>
  LINE_SECTIONS.some((section) => note[section].some((line) => line.edited)) ||
  note.rx.some((drug: Drug) => DRUG_FIELDS.some((key) => drug[key].edited));
