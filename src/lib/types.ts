/**
 * The data model.
 *
 * Two commitments shape everything here, and both come from the deployment
 * study in PLAN.md:
 *
 * 1. Every statement in the note carries provenance back to the evidence that
 *    produced it. A line with no provenance is not a line we are willing to
 *    print without saying so.
 *
 * 2. A value that was never stated is represented as *absent*, not as an empty
 *    string and never as a plausible guess. `NoteValue` makes "not stated" a
 *    value the type system forces callers to handle.
 */

/** Where a piece of evidence came from. */
export type EvidenceKind = "transcript" | "image" | "form";

export interface Evidence {
  id: string;
  kind: EvidenceKind;
  /** Shown to the doctor: "Consultation", "Medicine strip", "Examination". */
  label: string;
  /**
   * The flat text we cite into. For a transcript this is what was said; for an
   * image it is what Document AI read off it; for the examination form it is
   * the rendered entries. Character offsets in `Span` index into this.
   */
  text: string;
  /** Present for images: a data URL or object URL, so the doctor can see it. */
  preview?: string;
}

/** A character range inside one piece of evidence. */
export interface Span {
  evidenceId: string;
  start: number;
  end: number;
}

/**
 * A field that may legitimately have no value.
 *
 * `stated: false` is not an error state. In a two-minute consultation most
 * fields are never spoken, and a scribe that fills them anyway is the failure
 * mode this whole project is designed around.
 */
export type NoteValue =
  | { stated: true; text: string }
  | { stated: false };

export const notStated: NoteValue = { stated: false };
export const stated = (text: string): NoteValue => ({ stated: true, text });

/** One telegraphic line of the note. Point form. Never a sentence. */
export interface NoteLine {
  id: string;
  /** "Fever x2d" — not "The patient reports a two-day history of fever." */
  text: string;
  /** Empty means the model asserted this without evidence. Always flagged. */
  provenance: Span[];
  /**
   * The doctor rewrote this themselves.
   *
   * It matters enough to be its own field rather than inferred from empty
   * provenance, because the two mean opposite things. No provenance on a
   * model's line is a failure worth a red flag; no provenance on a doctor's
   * own words is simply correct, and flagging it would be the scribe telling
   * the doctor their own correction is unsupported.
   */
  edited?: boolean;
}

/**
 * One field of a prescription: what was said, and where it was said.
 *
 * Provenance sits on the field rather than on the drug because the question a
 * doctor needs answered is never "where did this prescription come from" - it
 * is "where did this *dose* come from". A drug-level citation cannot answer
 * that, and the two failures that matter both hide inside it: a dose the model
 * invented, and a dose the doctor stated that the model dropped.
 */
export interface DrugField {
  value: NoteValue;
  /** The doctor set this value themselves. See NoteLine.edited. */
  edited?: boolean;
  /**
   * Empty when nothing was stated - and also when something was stated but the
   * citation for it could not be found, which is a different thing entirely
   * and is flagged as such.
   */
  provenance: Span[];
}

export const absentField = (): DrugField => ({ value: notStated, provenance: [] });

export const statedField = (text: string, provenance: Span[] = []): DrugField => ({
  value: stated(text),
  provenance,
});

/**
 * A prescribed drug. Each field is independently absent-able, because a doctor
 * saying "start him on Augmentin" has stated a name and nothing else, and the
 * note must show exactly that much.
 */
export interface Drug {
  id: string;
  name: DrugField;
  strength: DrugField;
  frequency: DrugField;
  duration: DrugField;
  route: DrugField;
  /** The whole prescription, for the row-level click. */
  provenance: Span[];
}

/** The fields of a prescription, in the order a doctor reads them. */
export const DRUG_FIELDS = ["name", "strength", "frequency", "duration", "route"] as const;
export type DrugFieldKey = (typeof DRUG_FIELDS)[number];

export interface Note {
  /**
   * Allergies stated in this consultation. First in the type and first on the
   * screen, because it is the one thing you want to have read before you write
   * a prescription rather than after.
   */
  allergies: NoteLine[];
  complaints: NoteLine[];
  history: NoteLine[];
  examination: NoteLine[];
  diagnosis: NoteLine[];
  rx: Drug[];
  advice: NoteLine[];
  followUp: NoteValue;
}

export const emptyNote = (): Note => ({
  allergies: [],
  complaints: [],
  history: [],
  examination: [],
  diagnosis: [],
  rx: [],
  advice: [],
  followUp: notStated,
});

/* ------------------------------------------------------------------ flags */

export type FlagSeverity = "danger" | "warning";

export interface Flag {
  id: string;
  severity: FlagSeverity;
  /** Written for a doctor skimming at speed. Short, specific, no hedging. */
  message: string;
  /** The drug or note line this concerns, so the UI can scroll to it. */
  targetId?: string;
}

/* ---------------------------------------------------------------- metrics */

/**
 * The work-added meter. Design recommendation D5 of the deployment study: count
 * the work a scribe adds, and be willing to report that it cost the doctor
 * time on this consultation.
 */
export interface Metrics {
  generationMs: number;
  /** Characters in the rendered note, used for the reading estimate. */
  noteChars: number;
  /** Characters a doctor would have written by hand for the same content. */
  handwrittenChars: number;
}

/* ------------------------------------------------------------------ result */

export interface ScribeResult {
  note: Note;
  flags: Flag[];
  metrics: Metrics;
  evidence: Evidence[];
}
