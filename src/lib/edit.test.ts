import { describe, expect, it } from "vitest";
import { applyEdit, hasEdits, removeLine, textOf } from "./edit";
import { paediatricFeverNote } from "./fixtures";
import { deriveFlags } from "./scribe/flags";
import { paediatricFeverEvidence } from "./fixtures";

describe("applyEdit", () => {
  it("drops the citation when the doctor rewrites a line", () => {
    // The rule the whole feature turns on. The transcript did not say this.
    const before = paediatricFeverNote.complaints[0];
    expect(before.provenance.length).toBeGreaterThan(0);

    const after = applyEdit(paediatricFeverNote, before.id, "Fever x3d, high at night");
    const line = after.complaints[0];
    expect(line.text).toBe("Fever x3d, high at night");
    expect(line.provenance).toEqual([]);
    expect(line.edited).toBe(true);
  });

  it("does not mutate the note it was given", () => {
    const text = paediatricFeverNote.complaints[0].text;
    applyEdit(paediatricFeverNote, paediatricFeverNote.complaints[0].id, "something else");
    expect(paediatricFeverNote.complaints[0].text).toBe(text);
  });

  it("corrects one prescription field without touching the others", () => {
    const after = applyEdit(paediatricFeverNote, "rx1.strength", "7.5 ml");
    const drug = after.rx[0];
    expect(drug.strength.value).toEqual({ stated: true, text: "7.5 ml" });
    expect(drug.strength.edited).toBe(true);
    expect(drug.frequency.value).toEqual(paediatricFeverNote.rx[0].frequency.value);
    expect(drug.frequency.edited).toBeUndefined();
  });

  it("fills in a value that was never stated", () => {
    // ORS has no dose. A doctor supplying one is the normal case.
    const after = applyEdit(paediatricFeverNote, "rx2.strength", "1 sachet");
    expect(after.rx[1].strength.value).toEqual({ stated: true, text: "1 sachet" });
  });

  it("edits a drug name from the drug's own id", () => {
    const after = applyEdit(paediatricFeverNote, "rx1", "Syr. Crocin");
    expect(after.rx[0].name.value).toEqual({ stated: true, text: "Syr. Crocin" });
  });

  it("ignores an empty edit rather than blanking the line", () => {
    expect(applyEdit(paediatricFeverNote, "c1", "   ")).toBe(paediatricFeverNote);
  });

  it("ignores an id it does not recognise", () => {
    expect(applyEdit(paediatricFeverNote, "nope", "x")).toBe(paediatricFeverNote);
  });
});

describe("the rails after an edit", () => {
  it("stops calling a field unsupported once the doctor typed it", () => {
    // Flagging a doctor's own correction as "not in the transcript" would be
    // the scribe arguing with the person signing.
    const after = applyEdit(paediatricFeverNote, "rx2.strength", "1 sachet");
    const flags = deriveFlags(after, paediatricFeverEvidence);
    expect(flags.filter((f) => f.id.startsWith("unsupported-rx2"))).toEqual([]);
  });

  it("clears the missing-dose warning once a dose is supplied", () => {
    const before = deriveFlags(paediatricFeverNote, paediatricFeverEvidence);
    expect(before.some((f) => f.message.includes("no dose"))).toBe(true);

    const after = applyEdit(
      applyEdit(paediatricFeverNote, "rx2.strength", "1 sachet"),
      "rx2.duration",
      "3 days",
    );
    const flags = deriveFlags(after, paediatricFeverEvidence);
    expect(flags.some((f) => f.message.includes("no dose"))).toBe(false);
  });

  it("does not flag a rewritten line as unsourced", () => {
    const after = applyEdit(paediatricFeverNote, "c1", "Fever, three days");
    const flags = deriveFlags(after, paediatricFeverEvidence);
    expect(flags.filter((f) => f.id === "unsourced-c1")).toEqual([]);
  });
});

describe("removeLine", () => {
  it("removes a line the doctor does not want", () => {
    const after = removeLine(paediatricFeverNote, paediatricFeverNote.history[0].id);
    expect(after.history).toHaveLength(paediatricFeverNote.history.length - 1);
  });

  it("removes a whole prescription", () => {
    const after = removeLine(paediatricFeverNote, "rx2");
    expect(after.rx.map((d) => d.id)).toEqual(["rx1"]);
  });

  it("clears one field back to not-stated without dropping the drug", () => {
    const after = removeLine(paediatricFeverNote, "rx1.frequency");
    expect(after.rx[0].frequency.value.stated).toBe(false);
    expect(after.rx).toHaveLength(2);
  });
});

describe("textOf", () => {
  it("opens the editor with what is there now", () => {
    expect(textOf(paediatricFeverNote, "rx1.strength")).toBe("5 ml");
    expect(textOf(paediatricFeverNote, paediatricFeverNote.complaints[0].id)).toContain("Fever");
  });

  it("opens empty for a value that was never stated", () => {
    expect(textOf(paediatricFeverNote, "rx2.duration")).toBe("");
  });

  it("returns null for an id that is not editable", () => {
    expect(textOf(paediatricFeverNote, "nope")).toBeNull();
  });
});

describe("hasEdits", () => {
  it("is false for a note straight from the model", () => {
    expect(hasEdits(paediatricFeverNote)).toBe(false);
  });

  it("is true once anything has been changed", () => {
    expect(hasEdits(applyEdit(paediatricFeverNote, "c1", "Fever"))).toBe(true);
    expect(hasEdits(applyEdit(paediatricFeverNote, "rx1.strength", "6 ml"))).toBe(true);
  });
});
