import { describe, expect, it } from "vitest";
import { noteToText } from "./export";
import { paediatricFeverNote } from "./fixtures";
import { absentField, emptyNote, stated, statedField } from "./types";

const DAY = new Date("2026-12-26T10:00:00Z");

describe("noteToText", () => {
  it("lays the note out in labelled sections a text box will survive", () => {
    const text = noteToText(paediatricFeverNote, DAY);
    expect(text).toContain("COMPLAINTS\n- Fever ×2d, worse at night");
    expect(text).toContain("RX\n1. Syr. Calpol 5 ml TDS 3 days oral");
    expect(text).toMatch(/^OPD note — 26 Dec 2026/);
  });

  it("carries a missing dose into the record rather than tidying it away", () => {
    // The whole point. A pasted note that reads as if the dose were known is
    // worse than one that admits it is not.
    const text = noteToText(paediatricFeverNote, DAY);
    expect(text).toContain("[dose not stated]");
  });

  it("leaves the scribe's flags out of the clinical record", () => {
    const text = noteToText(paediatricFeverNote, DAY);
    expect(text).not.toMatch(/penicillin|Check it before signing|prescribed with no/i);
  });

  it("omits a section nobody said anything about", () => {
    const text = noteToText(paediatricFeverNote, DAY);
    expect(text).not.toContain("ALLERGIES");
  });

  it("names a drug that has no name rather than printing a bare number", () => {
    const note = emptyNote();
    note.rx = [
      {
        id: "rx1",
        name: absentField(),
        strength: statedField("500 mg"),
        frequency: absentField(),
        duration: absentField(),
        route: absentField(),
        provenance: [],
      },
    ];
    expect(noteToText(note, DAY)).toContain("[drug name not stated]");
  });

  it("produces something short and sane for an all-but-empty note", () => {
    const note = emptyNote();
    note.followUp = stated("Review in 1 week");
    const text = noteToText(note, DAY);
    expect(text).toContain("FOLLOW-UP\nReview in 1 week");
    expect(text.split("\n\n")).toHaveLength(2);
  });
});
