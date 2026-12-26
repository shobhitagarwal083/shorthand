/**
 * The shape demanded back from the model, and the check that it arrived.
 *
 * Two things are deliberate here.
 *
 * **The model returns quotes, not offsets.** Asking a language model for
 * character offsets gets you plausible numbers that point at the wrong
 * characters, and a citation that is quietly wrong is worse than none - the
 * doctor clicks it once, finds it wrong, and stops trusting the screen. So the
 * model returns the text it is citing and the server finds those characters
 * itself with an exact string search. The offsets are then correct by
 * construction, and a quote that cannot be found is a detectable failure
 * instead of a silent one.
 *
 * **The response is validated even though the provider enforces the schema.**
 * Structured output is a provider feature on a feature table with empty cells
 * for this model. It is not a guarantee, and this is a prescription.
 */

import { ModelError } from "../model/types";

export interface RawLine {
  text: string;
  quotes: string[];
}

export interface RawDrug {
  name: string | null;
  strength: string | null;
  frequency: string | null;
  duration: string | null;
  route: string | null;
  quotes: string[];
}

export interface RawNote {
  complaints: RawLine[];
  history: RawLine[];
  examination: RawLine[];
  diagnosis: RawLine[];
  rx: RawDrug[];
  advice: RawLine[];
  followUp: { text: string | null; quotes: string[] };
}

/* ------------------------------------------------------------------ schema */

const quotes = {
  type: "array",
  description:
    "Exact substrings of the transcript, copied character for character, that this line is based on.",
  items: { type: "string" },
} as const;

const lineObject = () => ({
  type: "object",
  additionalProperties: false,
  required: ["text", "quotes"],
  properties: {
    text: {
      type: "string",
      description: "One telegraphic line. Point form. Never a sentence. At most 60 characters.",
    },
    quotes,
  },
});

const lineArray = (description: string) => ({ type: "array", description, items: lineObject() });

/** Nullable string: null is the only way to say a field was never stated. */
const absentable = (description: string) => ({ type: ["string", "null"], description });

export const NOTE_SCHEMA = {
  name: "opd_note",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["complaints", "history", "examination", "diagnosis", "rx", "advice", "followUp"],
    properties: {
      complaints: lineArray("What the patient came in for, in their own order."),
      history: lineArray("Duration, severity, associated and negative findings, prior medication."),
      examination: lineArray("Findings the doctor stated aloud. Nothing inferred."),
      diagnosis: lineArray("Only a diagnosis the doctor actually named."),
      rx: {
        type: "array",
        description: "Drugs the doctor prescribed in this consultation.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "strength", "frequency", "duration", "route", "quotes"],
          properties: {
            name: absentable("Drug name as the doctor said it."),
            strength: absentable("Dose, e.g. '5 ml', '500 mg'. null if never stated."),
            frequency: absentable("e.g. 'TDS', 'BD', 'OD', 'SOS'. null if never stated."),
            duration: absentable("e.g. '3 days'. null if never stated."),
            route: absentable("e.g. 'oral', 'topical'. null if never stated."),
            quotes,
          },
        },
      },
      advice: lineArray("Non-drug advice: fluids, diet, rest, warning signs."),
      followUp: {
        type: "object",
        additionalProperties: false,
        required: ["text", "quotes"],
        properties: {
          text: absentable("When to come back, or what to watch for. null if never stated."),
          quotes,
        },
      },
    },
  },
} as const;

/* --------------------------------------------------------------- validation */

const fail = (path: string, saw: unknown): never => {
  throw new ModelError("malformed", `${path}: unexpected ${describe(saw)}`);
};

const describe = (value: unknown): string =>
  value === null ? "null" : Array.isArray(value) ? "array" : typeof value;

const asObject = (value: unknown, path: string): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : fail(path, value);

const asString = (value: unknown, path: string): string =>
  typeof value === "string" ? value : fail(path, value);

const asNullableString = (value: unknown, path: string): string | null =>
  value === null || value === undefined
    ? null
    : typeof value === "string"
      ? value
      : fail(path, value);

const asArray = (value: unknown, path: string): unknown[] =>
  Array.isArray(value) ? value : fail(path, value);

const asQuotes = (value: unknown, path: string): string[] =>
  // An absent `quotes` is treated as "cited nothing" rather than as a parse
  // error: the line still has to reach the doctor, marked as unsourced.
  value === undefined || value === null
    ? []
    : asArray(value, path).map((q, i) => asString(q, `${path}[${i}]`));

const asLine = (value: unknown, path: string): RawLine => {
  // The model sometimes returns a bare string where {text, quotes} belongs.
  // Keeping it with no quotes is honest - it renders unsourced, with the red
  // marker and a danger flag, which is exactly what a line with no citation
  // is. Throwing away the whole note over one line would hand the doctor
  // nothing, which is worse than handing them a note with one line to check.
  if (typeof value === "string") return { text: value, quotes: [] };

  const object = asObject(value, path);
  return { text: asString(object.text, `${path}.text`), quotes: asQuotes(object.quotes, `${path}.quotes`) };
};

const asLines = (value: unknown, path: string): RawLine[] =>
  value === undefined || value === null
    ? []
    : asArray(value, path).map((line, i) => asLine(line, `${path}[${i}]`));

const asDrug = (value: unknown, path: string): RawDrug => {
  // As with a line: a bare string becomes a named drug with nothing else
  // stated and nothing behind it, which is both true and visibly flagged.
  if (typeof value === "string") {
    return { name: value, strength: null, frequency: null, duration: null, route: null, quotes: [] };
  }
  const object = asObject(value, path);
  return {
    name: asNullableString(object.name, `${path}.name`),
    strength: asNullableString(object.strength, `${path}.strength`),
    frequency: asNullableString(object.frequency, `${path}.frequency`),
    duration: asNullableString(object.duration, `${path}.duration`),
    route: asNullableString(object.route, `${path}.route`),
    quotes: asQuotes(object.quotes, `${path}.quotes`),
  };
};

/**
 * Turn whatever came back into a RawNote, or throw a ModelError naming the
 * exact path that was wrong. Missing sections are empty, not an error: a
 * consultation with no examination is ordinary, and refusing the whole note
 * over it would hand the doctor nothing.
 */
export function parseRawNote(value: unknown): RawNote {
  const root = asObject(value, "response");
  const followUp = asObject(root.followUp ?? { text: null, quotes: [] }, "response.followUp");

  return {
    complaints: asLines(root.complaints, "response.complaints"),
    history: asLines(root.history, "response.history"),
    examination: asLines(root.examination, "response.examination"),
    diagnosis: asLines(root.diagnosis, "response.diagnosis"),
    rx: (root.rx === undefined || root.rx === null ? [] : asArray(root.rx, "response.rx")).map(
      (drug, i) => asDrug(drug, `response.rx[${i}]`),
    ),
    advice: asLines(root.advice, "response.advice"),
    followUp: {
      text: asNullableString(followUp.text, "response.followUp.text"),
      quotes: asQuotes(followUp.quotes, "response.followUp.quotes"),
    },
  };
}
