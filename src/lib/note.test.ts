import { describe, expect, it } from "vitest";
import { citableItems, drugFields, isEmptyNote, provenanceOf, unstatedFields } from "./note";
import { paediatricFeverNote } from "./fixtures";
import { DRUG_FIELDS, absentField, emptyNote, stated, statedField, type Drug } from "./types";

const note = paediatricFeverNote;

const drug = (over: Partial<Drug> = {}): Drug => ({
  id: "d",
  name: statedField("ORS"),
  strength: absentField(),
  frequency: absentField(),
  duration: absentField(),
  route: statedField("oral"),
  provenance: [],
  ...over,
});

describe("citableItems", () => {
  it("covers every line, every drug and every stated drug field, and nothing twice", () => {
    const items = citableItems(note);
    const statedDrugFields = note.rx.reduce(
      (sum, drug) => sum + DRUG_FIELDS.filter((key) => drug[key].value.stated).length,
      0,
    );
    const expected =
      note.complaints.length +
      note.history.length +
      note.examination.length +
      note.diagnosis.length +
      note.advice.length +
      note.rx.length +
      statedDrugFields;

    expect(items).toHaveLength(expected);
    expect(new Set(items.map((i) => i.id)).size).toBe(expected);
  });

  it("makes a dose citable on its own, not only through its prescription", () => {
    // The question a doctor asks is "where did this dose come from", and a
    // prescription-level citation cannot answer it.
    const dose = citableItems(note).find((i) => i.id === "rx1.strength");
    expect(dose?.text).toBe("5 ml");
    expect(dose?.provenance).toEqual(note.rx[0].strength.provenance);
    expect(dose?.provenance).not.toEqual(note.rx[0].provenance);
  });

  it("flattens a drug into the text a doctor would read", () => {
    const calpol = citableItems(note).find((i) => i.id === "rx1");
    expect(calpol?.text).toBe("Syr. Calpol 5 ml TDS 3 days oral");
  });

  it("leaves out the fields a drug never had rather than writing a placeholder", () => {
    const ors = citableItems(note).find((i) => i.id === "rx2");
    expect(ors?.text).toBe("ORS oral");
  });
});

describe("provenanceOf", () => {
  it("finds the spans behind a line", () => {
    expect(provenanceOf(note, "c1")).toEqual(note.complaints[0].provenance);
  });

  it("finds the spans behind a drug", () => {
    expect(provenanceOf(note, "rx1")).toEqual(note.rx[0].provenance);
  });

  it("returns nothing for an id it does not know, and for no selection", () => {
    expect(provenanceOf(note, "nope")).toEqual([]);
    expect(provenanceOf(note, null)).toEqual([]);
  });
});

describe("drugFields", () => {
  it("reads in prescription order", () => {
    expect(drugFields(drug()).map((f) => f.label)).toEqual([
      "dose",
      "frequency",
      "duration",
      "route",
    ]);
  });

  it("names every field that was never stated", () => {
    expect(unstatedFields(drug())).toEqual(["dose", "frequency", "duration"]);
    expect(unstatedFields(note.rx[0])).toEqual([]);
  });
});

describe("isEmptyNote", () => {
  it("is true only when there is genuinely nothing to show", () => {
    expect(isEmptyNote(emptyNote())).toBe(true);
    expect(isEmptyNote(note)).toBe(false);
  });

  it("is false when a follow-up is the only thing stated", () => {
    expect(isEmptyNote({ ...emptyNote(), followUp: stated("Review in 3 days") })).toBe(false);
  });
});
