/**
 * These assert, they do not print.
 *
 * A demo script of mine once reported success at every step for weeks; I only
 * caught it when I deleted the function it claimed to prove and it still
 * reported success. The tests here are written so that each one fails if the
 * thing it names stops being true.
 */

import { describe, expect, it } from "vitest";
import {
  PAEDIATRIC_FEVER_TRANSCRIPT,
  locate,
  paediatricFeverNote,
  paediatricFeverResult,
} from "./fixtures";
import type { NoteLine } from "./types";

const note = paediatricFeverNote;

const proseLines = (lines: NoteLine[]) =>
  lines.filter((l) => /\b(the patient|presents with|reports a|complains of|was noted)\b/i.test(l.text));

describe("locate", () => {
  it("returns the exact range it was asked for", () => {
    const span = locate("abc def ghi", "def", "ev");
    expect(span).toEqual({ evidenceId: "ev", start: 4, end: 7 });
  });

  it("throws rather than guessing when the quote is absent", () => {
    expect(() => locate("abc", "zzz", "ev")).toThrow(/not found/);
  });

  it("throws when the quote is ambiguous", () => {
    // Two matches means a click could highlight the wrong one. Refuse.
    expect(() => locate("fever and fever", "fever", "ev")).toThrow(/ambiguous/);
  });
});

describe("the worked example", () => {
  const allLines = [
    ...note.complaints,
    ...note.history,
    ...note.examination,
    ...note.diagnosis,
    ...note.advice,
  ];

  it("cites every line back to the transcript", () => {
    expect(allLines.length).toBeGreaterThan(0);
    for (const line of allLines) {
      expect(line.provenance.length, `no provenance for "${line.text}"`).toBeGreaterThan(0);
    }
  });

  it("cites every drug", () => {
    for (const drug of note.rx) {
      expect(drug.provenance.length).toBeGreaterThan(0);
    }
  });

  it("points at real characters, not plausible-looking offsets", () => {
    for (const line of allLines) {
      for (const span of line.provenance) {
        const quoted = PAEDIATRIC_FEVER_TRANSCRIPT.slice(span.start, span.end);
        expect(quoted.length, `empty span on "${line.text}"`).toBeGreaterThan(0);
        expect(PAEDIATRIC_FEVER_TRANSCRIPT).toContain(quoted);
      }
    }
  });

  it("stays in point form", () => {
    // The deployment study's clearest finding: prose is what got scribes
    // abandoned. If a line starts reading like a sentence, this fails.
    expect(proseLines(allLines)).toEqual([]);
  });

  it("keeps lines short enough to skim", () => {
    for (const line of allLines) {
      expect(line.text.length, `too long: "${line.text}"`).toBeLessThanOrEqual(60);
    }
  });

  it("leaves a drug's unstated fields absent rather than filling them", () => {
    // The doctor said "aur ORS dijiye" and nothing else. Dose, frequency and
    // duration were never spoken, so none of them may carry a value.
    const ors = note.rx.find((d) => d.name.value.stated && d.name.value.text === "ORS");
    expect(ors).toBeDefined();
    expect(ors!.strength.value.stated).toBe(false);
    expect(ors!.frequency.value.stated).toBe(false);
    expect(ors!.duration.value.stated).toBe(false);
  });

  it("raises a flag for the drug it could not complete", () => {
    const flag = paediatricFeverResult.flags.find((f) => f.targetId === "rx2");
    expect(flag, "an incomplete prescription must surface, not sit silently").toBeDefined();
  });
});
