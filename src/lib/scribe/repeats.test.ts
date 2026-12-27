import { describe, expect, it } from "vitest";
import { withoutRepeats, type UnnumberedLine } from "./repeats";

const line = (text: string, provenance: UnnumberedLine["provenance"] = []): UnnumberedLine => ({
  text,
  provenance,
});
const span = (start: number, end: number) => ({ evidenceId: "transcript", start, end });

describe("withoutRepeats", () => {
  it("leaves distinct lines alone, in order", () => {
    const lines = [line("Fever x2d"), line("Dry cough"), line("No SOB")];
    expect(withoutRepeats(lines).map((l) => l.text)).toEqual(["Fever x2d", "Dry cough", "No SOB"]);
  });

  /** The case observed live: the question and the answer became two lines. */
  it("collapses the same line said twice", () => {
    const lines = [line("Penicillin - rash"), line("Penicillin - rash")];
    expect(withoutRepeats(lines)).toHaveLength(1);
  });

  it("treats casing and spacing as the same line", () => {
    const lines = [line("Penicillin - rash"), line("penicillin  -  RASH")];
    const kept = withoutRepeats(lines);
    expect(kept).toHaveLength(1);
    // The first wording wins; it is the one the model led with.
    expect(kept[0].text).toBe("Penicillin - rash");
  });

  it("keeps the better citation when the repeat has one and the first does not", () => {
    // Otherwise an arbitrary ordering decides whether a true line is flagged
    // unsourced, which is a red flag on a line that is perfectly well supported.
    const kept = withoutRepeats([line("Penicillin - rash"), line("Penicillin - rash", [span(10, 20)])]);
    expect(kept).toHaveLength(1);
    expect(kept[0].provenance).toEqual([span(10, 20)]);
  });

  it("does not downgrade a citation the first line already had", () => {
    const kept = withoutRepeats([line("Penicillin - rash", [span(0, 9)]), line("Penicillin - rash")]);
    expect(kept[0].provenance).toEqual([span(0, 9)]);
  });

  it("keeps the first citation when both have one, rather than merging them", () => {
    const kept = withoutRepeats([
      line("Penicillin - rash", [span(0, 9)]),
      line("Penicillin - rash", [span(40, 49)]),
    ]);
    expect(kept[0].provenance).toEqual([span(0, 9)]);
  });

  it("does not collapse lines that merely look similar", () => {
    // Two genuinely different findings. Collapsing these would delete one.
    const lines = [line("No swelling"), line("No swelling of the ankles"), line("Swelling")];
    expect(withoutRepeats(lines)).toHaveLength(3);
  });

  it("collapses three of the same into one", () => {
    expect(withoutRepeats([line("Fever"), line("Fever"), line("Fever")])).toHaveLength(1);
  });

  it("returns nothing for nothing", () => {
    expect(withoutRepeats([])).toEqual([]);
  });

  it("does not mutate what it was given", () => {
    const original = [line("Fever"), line("Fever", [span(1, 6)])];
    const copy = structuredClone(original);
    withoutRepeats(original);
    expect(original).toEqual(copy);
  });
});
