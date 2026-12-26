/**
 * Three consultations, already written.
 *
 * They exist so that anyone can see what this does before deciding whether to
 * type anything into it, and so that the first screen costs no credit, needs
 * no key and cannot fail. Every one is real output from the live model,
 * captured once and read line by line before it was frozen.
 *
 * They are chosen to prove three different things rather than to flatter: a
 * plain consultation, one where the evidence was not audible at all, and one
 * where the scribe has to contradict the doctor.
 */

import type { ScribeResult } from "../types";
import { CAPTURED } from "./captured";

export interface Sample {
  id: string;
  title: string;
  /** What this one is here to show. */
  blurb: string;
  result: ScribeResult;
}

export const SAMPLES: Sample[] = [
  {
    id: "paediatric-fever",
    title: "Paediatric fever",
    blurb: "A plain consultation in Hinglish. Every line traces back to what was said.",
    result: CAPTURED["paediatric-fever"],
  },
  {
    id: "strip-photograph",
    title: "A strip, photographed",
    blurb:
      "The patient said \u201cye wali\u201d and held up a box. The drug name and strength come from the photograph, not the room.",
    result: CAPTURED["strip-photograph"],
  },
  {
    id: "allergy-conflict",
    title: "Allergy conflict",
    blurb:
      "Augmentin, prescribed to a patient who just said penicillin gives them a rash. The two words share no letters.",
    result: CAPTURED["allergy-conflict"],
  },
];

export const defaultSample = (): Sample => SAMPLES[0];
