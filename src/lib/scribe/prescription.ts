/**
 * The two ways a prescription goes wrong, and how each one is caught.
 *
 * Both were found by running real consultations through the deployed app, not
 * by imagining what a model might do.
 *
 * **Invented.** The model states a dose nobody spoke. Caught by asking for a
 * quote per field: a dose that was never said has nothing to quote, so a
 * stated field whose citation resolves to nothing is a value with nothing
 * behind it. This one is exact - there is no judgement in it.
 *
 * **Dropped.** The doctor says "Glycomet SR badhakar 1000 kar dete hain" and
 * the note records the 500 the patient walked in on. Nothing about that note
 * looks wrong: the drug is real, the citation resolves, every field it does
 * state is true. The only trace is that a figure the doctor said appears
 * nowhere in the prescription. So the cited source is scanned for figures and
 * each is looked for among the fields; one that is missing gets named back to
 * the doctor. This catches the exact case that sent a patient home on half
 * their dose.
 *
 * Deliberately only figures. Frequencies and durations are spoken as words
 * far more often than as digits - "din mein teen baar", "paanch din" - and a
 * rule that tried to match those would fire constantly and be ignored within
 * a day, which is worse than not having it.
 */

import { DRUG_FIELDS, type Drug, type Evidence, type Span } from "../types";
import { FIELD_LABELS } from "../note";

/** Every run of digits in a string: "Pan 40 x5d" -> ["40", "5"]. */
const figuresIn = (text: string): string[] => text.match(/\d+/g) ?? [];

const textOf = (spans: Span[], evidence: Evidence[]): string =>
  spans
    .map((span) => evidence.find((e) => e.id === span.evidenceId)?.text.slice(span.start, span.end) ?? "")
    .join(" ");

/**
 * Route is not checked, on purpose.
 *
 * Nobody says "oral" out loud. They say "syrup", or "tablet", or nothing at
 * all, and the route follows from the form. Checking it meant flagging
 * `"oral" is not in the transcript` on essentially every syrup ever
 * prescribed - true, useless, and precisely the noise that teaches a doctor
 * to skip the flags that do matter. The rails this project set out to build
 * are a drug, a dose, a unit and a frequency; route is not among them.
 *
 * The cost is real and worth stating: a model that wrote "IV" for something
 * oral would not be caught here. That is the trade accepted for flags that
 * still get read on the fortieth patient of the morning.
 */
const CHECKED_FOR_SUPPORT = DRUG_FIELDS.filter((key) => key !== "route");

/**
 * Fields the model gave a value for and no usable citation.
 *
 * Either it quoted nothing, or it quoted something that does not appear in the
 * transcript. Both mean the same thing to a doctor: this value is not backed
 * by anything that was said.
 */
export const unsupportedFields = (drug: Drug) =>
  CHECKED_FOR_SUPPORT.filter(
    // A field the doctor typed needs no citation. Demanding one would mean
    // flagging their own correction as unsupported.
    (key) => !drug[key].edited && drug[key].value.stated && drug[key].provenance.length === 0,
  ).map((key) => ({
    key,
    label: FIELD_LABELS[key],
    text: drug[key].value.stated ? drug[key].value.text : "",
  }));

/**
 * Figures the cited source states that the prescription does not.
 *
 * Only reported when a dose or a duration is missing, because that is the
 * reading under which a loose figure means something: the doctor said a number
 * and it did not make it into the note. When every field is filled, a stray
 * figure is far more likely to be a strip size or an aside, and saying so
 * would be noise.
 */
export function unaccountedFigures(drug: Drug, evidence: Evidence[]): string[] {
  const incomplete = !drug.strength.value.stated || !drug.duration.value.stated;
  if (!incomplete) return [];

  const stated = DRUG_FIELDS.flatMap((key) =>
    drug[key].value.stated ? figuresIn(drug[key].value.text) : [],
  );

  const cited = [
    ...figuresIn(textOf(drug.provenance, evidence)),
    ...DRUG_FIELDS.flatMap((key) => figuresIn(textOf(drug[key].provenance, evidence))),
  ];

  return [...new Set(cited)].filter((figure) => !stated.includes(figure));
}

/** The drug's name for a message, or a stand-in when even that is missing. */
export const drugLabel = (drug: Drug): string =>
  drug.name.value.stated ? drug.name.value.text : "An unnamed drug";
