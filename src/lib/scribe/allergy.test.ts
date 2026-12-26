import { describe, expect, it } from "vitest";
import { classesForAllergy, classesForDrug, conflictsFor } from "./allergy";

describe("resolving a drug to a class", () => {
  it("knows the brands an Indian doctor actually writes", () => {
    // The whole reason for the table: none of these share a string with the
    // word a patient uses for the allergy.
    expect(classesForDrug("Tab Augmentin 625").map((c) => c.id)).toEqual(["penicillin"]);
    expect(classesForDrug("Syp Septran").map((c) => c.id)).toEqual(["sulfonamide"]);
    expect(classesForDrug("Combiflam").map((c) => c.id)).toEqual(["nsaid"]);
    expect(classesForDrug("Tab Zifi 200").map((c) => c.id)).toEqual(["cephalosporin"]);
  });

  it("matches whole words, so one brand is not mistaken for another", () => {
    // "mox" is a penicillin; "moxifloxacin" is not. A substring match makes
    // these the same drug and flags the wrong prescription.
    expect(classesForDrug("Tab Moxifloxacin 400").map((c) => c.id)).toEqual(["quinolone"]);
    expect(classesForDrug("Cap Mox 500").map((c) => c.id)).toEqual(["penicillin"]);
  });

  it("knows nothing about a drug that is not in the table", () => {
    expect(classesForDrug("Tab Pregabalin 75")).toEqual([]);
  });
});

describe("resolving an allergy statement to a class", () => {
  it("reads the words a patient uses, not only drug names", () => {
    expect(classesForAllergy("Penicillin - rash").map((c) => c.id)).toEqual(["penicillin"]);
    expect(classesForAllergy("allergic to sulfa drugs").map((c) => c.id)).toEqual(["sulfonamide"]);
    expect(classesForAllergy("painkiller se pet kharab").map((c) => c.id)).toEqual(["nsaid"]);
  });

  it("tolerates the misspellings that get typed at speed", () => {
    expect(classesForAllergy("pencillin allergy").map((c) => c.id)).toEqual(["penicillin"]);
  });
});

describe("conflictsFor", () => {
  it("catches the case string comparison cannot", () => {
    // "penicillin" and "Augmentin" share no characters worth matching.
    const conflict = conflictsFor("Tab Augmentin 625", "Penicillin allergy - rash");
    expect(conflict?.kind).toBe("conflict");
    expect(conflict?.drugClass).toBe("a penicillin");
  });

  it("reports a penicillin allergy against a cephalosporin as something to weigh", () => {
    // Real, but uncommon. Calling it a conflict would be wrong often enough
    // that the flags stop being read.
    const cross = conflictsFor("Tab Zifi 200", "Penicillin allergy");
    expect(cross?.kind).toBe("cross-reaction");
    expect(cross?.because).toContain("cross-react");
  });

  it("stays silent when the drug and the allergy are unrelated", () => {
    expect(conflictsFor("Tab Pan 40", "Penicillin allergy")).toBeNull();
    expect(conflictsFor("Syr Calpol", "dust allergy")).toBeNull();
  });

  it("reports a direct conflict rather than also reporting a cross-reaction", () => {
    const conflict = conflictsFor("Tab Augmentin", "allergic to penicillin and cephalosporins");
    expect(conflict?.kind).toBe("conflict");
  });
});
