/**
 * Transcript in, cited note out.
 *
 * The order matters: the model is asked for text it is quoting, the server
 * finds those characters itself, and only then does anything become a span. At
 * no point does a number produced by the model become a citation.
 */

import { ModelError } from "../model/types";
import type { ModelClient } from "../model/client";
import {
  absentField,
  notStated,
  stated,
  type Drug,
  type DrugField,
  type Evidence,
  type Note,
  type NoteLine,
  type NoteValue,
  type ScribeResult,
} from "../types";
import { citableItems } from "../note";
import { deriveFlags } from "./flags";
import { withoutRepeats } from "./repeats";
import { resolveQuotesAcross } from "./resolve";
import { parseRawNote, type RawDrug, type RawField, type RawLine, type RawNote } from "./schema";
import {
  buildUserMessage,
  MAX_OUTPUT_TOKENS,
  MAX_TRANSCRIPT_CHARS,
  SYSTEM_PROMPT,
  TEMPERATURE,
} from "./prompt";
import { NOTE_SCHEMA } from "./schema";

export const TRANSCRIPT_EVIDENCE_ID = "transcript";
export const IMAGE_EVIDENCE_PREFIX = "image-";

/** A photograph that has already been read, ready to become evidence. */
export interface SourceDocument {
  label: string;
  text: string;
}

export interface GenerateOptions {
  transcript: string;
  /** Text read off photographs, in the order the doctor added them. */
  documents?: SourceDocument[];
  client: ModelClient;
  signal?: AbortSignal;
  /** Injected so tests can assert on the meter without sleeping. */
  clock?: () => number;
}

/** Thrown before any credit is spent. */
export class InputError extends Error {
  constructor(readonly doctorMessage: string) {
    super(doctorMessage);
    this.name = "InputError";
  }
}

/**
 * Check the input before anything else happens.
 *
 * Exported so a caller can run it *before* constructing a model client. An
 * empty transcript is the caller's mistake and has to be reported as that; if
 * a missing API key is discovered first, the doctor is told the scribe is
 * misconfigured when in fact they sent nothing, and goes looking in the wrong
 * place. It is also the gate that stops a pointless request being paid for.
 */
export function validateTranscript(transcript: string): string {
  const text = transcript.trim();
  if (text.length === 0) {
    throw new InputError("There is no transcript to write a note from.");
  }
  if (text.length > MAX_TRANSCRIPT_CHARS) {
    throw new InputError(
      `That transcript is ${text.length.toLocaleString()} characters. The limit is ${MAX_TRANSCRIPT_CHARS.toLocaleString()} — split the consultation.`,
    );
  }
  return text;
}

export async function generateNote({
  transcript,
  documents = [],
  client,
  signal,
  clock = () => Date.now(),
}: GenerateOptions): Promise<ScribeResult> {
  const text = validateTranscript(transcript);

  const evidence: Evidence[] = [
    { id: TRANSCRIPT_EVIDENCE_ID, kind: "transcript", label: "Consultation", text },
    ...documents.map((doc, index) => ({
      id: `${IMAGE_EVIDENCE_PREFIX}${index + 1}`,
      kind: "image" as const,
      label: doc.label,
      text: doc.text,
    })),
  ];

  const startedAt = clock();
  const completion = await client.complete({
    system: SYSTEM_PROMPT,
    user: buildUserMessage(text, evidence.slice(1)),
    schema: NOTE_SCHEMA,
    maxTokens: MAX_OUTPUT_TOKENS,
    temperature: TEMPERATURE,
    signal,
  });
  const generationMs = clock() - startedAt;

  const raw = parseRawNote(completion.json);
  const note = assemble(raw, evidence);
  const noteChars = citableItems(note).reduce((sum, item) => sum + item.text.length, 0);

  return {
    note,
    flags: deriveFlags(note, evidence),
    evidence,
    metrics: {
      generationMs,
      noteChars,
      // The doctor writing this by hand writes the same findings in the same
      // shorthand, so the character count is the same. The difference the meter
      // reports is reading speed against writing speed, and that arrives with
      // the meter itself in phase 6.
      handwrittenChars: noteChars,
    },
  };
}

/* --------------------------------------------------------------- assembling */

const value = (raw: string | null): NoteValue => {
  const text = raw?.trim();
  return text ? stated(text) : notStated;
};

function assemble(raw: RawNote, sources: Evidence[]): Note {
  // Ids are assigned after collapsing repeats, not before, so a note never
  // shows a gap like al1, al3 where a duplicate used to be.
  const lines = (items: RawLine[], prefix: string): NoteLine[] =>
    withoutRepeats(
      items
        .filter((line) => line.text.trim().length > 0)
        .map((line) => ({
          text: line.text.trim(),
          provenance: resolveQuotesAcross(sources, line.quotes).spans,
        })),
    ).map((line, index) => ({ id: `${prefix}${index + 1}`, ...line }));

  /**
   * A field keeps its own citation. A stated value whose quote resolves to
   * nothing keeps the value and loses the provenance, which is the honest
   * record of what happened: the model said it and could not show where.
   */
  const field = (raw: RawField): DrugField => {
    const text = raw.text?.trim();
    if (!text) return absentField();
    return {
      value: stated(text),
      provenance: resolveQuotesAcross(sources, raw.quotes).spans,
    };
  };

  const drugs = (items: RawDrug[]): Drug[] =>
    items
      // A prescription with no name and no fields at all is noise, not absence.
      .filter((drug) => drug.name.text !== null || drug.strength.text !== null || drug.frequency.text !== null)
      .map((drug, index) => ({
        id: `rx${index + 1}`,
        name: field(drug.name),
        strength: field(drug.strength),
        frequency: field(drug.frequency),
        duration: field(drug.duration),
        route: field(drug.route),
        provenance: resolveQuotesAcross(sources, drug.quotes).spans,
      }));

  return {
    allergies: lines(raw.allergies, "al"),
    complaints: lines(raw.complaints, "c"),
    history: lines(raw.history, "h"),
    examination: lines(raw.examination, "e"),
    diagnosis: lines(raw.diagnosis, "d"),
    rx: drugs(raw.rx),
    advice: lines(raw.advice, "a"),
    followUp: value(raw.followUp.text),
  };
}

/** Re-exported so the route can narrow on either failure without two imports. */
export { ModelError };
