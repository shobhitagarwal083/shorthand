import { describe, expect, it } from "vitest";
import { ScriptedClient } from "../model/scripted";
import { ModelError } from "../model/types";
import { generateNote, InputError, TRANSCRIPT_EVIDENCE_ID } from "./generate";
import { MAX_TRANSCRIPT_CHARS } from "./prompt";
import { isEmptyNote } from "../note";

const TRANSCRIPT = "डॉक्टर: क्या दिक्कत है?\nमाँ: दो दिन से बुखार है।\nडॉक्टर: Syrup Calpol, 5 ml, दिन में तीन बार। और ORS दीजिए।";

const emptyRaw = {
  complaints: [],
  history: [],
  examination: [],
  diagnosis: [],
  rx: [],
  advice: [],
  followUp: { text: null, quotes: [] },
};

const run = (answer: unknown, transcript = TRANSCRIPT) =>
  generateNote({ transcript, client: new ScriptedClient(answer) });

describe("generateNote", () => {
  it("turns quotes into spans that point at the quoted characters", async () => {
    const result = await run({
      ...emptyRaw,
      complaints: [{ text: "Fever ×2d", quotes: ["दो दिन से बुखार है"] }],
    });

    const line = result.note.complaints[0];
    expect(line.text).toBe("Fever ×2d");
    expect(line.provenance).toHaveLength(1);
    const span = line.provenance[0];
    expect(span.evidenceId).toBe(TRANSCRIPT_EVIDENCE_ID);
    expect(TRANSCRIPT.slice(span.start, span.end)).toBe("दो दिन से बुखार है");
  });

  it("keeps a line whose quote is not in the transcript, and flags it", async () => {
    // The model asserting something unsupported is the failure this product
    // exists to make visible. The line is shown, with nothing behind it.
    const result = await run({
      ...emptyRaw,
      diagnosis: [{ text: "Dengue", quotes: ["डेंगू का शक है"] }],
    });

    expect(result.note.diagnosis[0].text).toBe("Dengue");
    expect(result.note.diagnosis[0].provenance).toEqual([]);

    const flag = result.flags.find((f) => f.targetId === result.note.diagnosis[0].id);
    expect(flag?.severity).toBe("danger");
    expect(flag?.message).toContain("no source");
  });

  it("leaves a drug's unstated fields absent instead of completing them", async () => {
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "ORS", quotes: ["ORS"] },
          strength: { text: null, quotes: [] },
          frequency: { text: null, quotes: [] },
          duration: { text: null, quotes: [] },
          route: { text: null, quotes: [] },
          quotes: ["और ORS दीजिए"],
        },
      ],
    });

    const ors = result.note.rx[0];
    expect(ors.name.value).toEqual({ stated: true, text: "ORS" });
    expect(ors.strength.value.stated).toBe(false);
    expect(ors.duration.value.stated).toBe(false);

    const flag = result.flags.find((f) => f.targetId === ors.id);
    expect(flag?.severity).toBe("warning");
    expect(flag?.message).toBe("ORS prescribed with no dose and no duration stated.");
  });

  it("raises no flag for a prescription that is complete and cited", async () => {
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "Syr. Calpol", quotes: ["Syrup Calpol"] },
          strength: { text: "5 ml", quotes: ["5 ml"] },
          frequency: { text: "TDS", quotes: ["दिन में तीन बार"] },
          duration: { text: "3 days", quotes: ["दिन में तीन बार"] },
          route: { text: "oral", quotes: ["Syrup"] },
          quotes: ["Syrup Calpol, 5 ml, दिन में तीन बार"],
        },
      ],
    });
    expect(result.flags).toEqual([]);
  });

  it("returns an empty note rather than inventing one", async () => {
    // "Nothing usable was captured" is a correct and useful answer.
    const result = await run(emptyRaw, "डॉक्टर: नमस्ते।\nमरीज़: नमस्ते सर।");
    expect(isEmptyNote(result.note)).toBe(true);
    expect(result.flags).toEqual([]);
  });

  it("drops a line with no text, so the note has no blank rows", async () => {
    const result = await run({
      ...emptyRaw,
      complaints: [{ text: "   ", quotes: ["दो दिन से बुखार है"] }],
    });
    expect(result.note.complaints).toEqual([]);
  });

  it("sends the transcript, and only the transcript, as the user message", async () => {
    const client = new ScriptedClient(emptyRaw);
    await generateNote({ transcript: TRANSCRIPT, client });
    expect(client.requests[0].user).toContain(TRANSCRIPT);
    expect(client.requests[0].schema.name).toBe("opd_note");
    expect(client.requests[0].maxTokens).toBeGreaterThan(0);
  });

  it("measures how long generation took", async () => {
    let t = 1_000;
    const result = await generateNote({
      transcript: TRANSCRIPT,
      client: new ScriptedClient(emptyRaw),
      clock: () => (t += 250),
    });
    expect(result.metrics.generationMs).toBe(250);
  });

  describe("refuses before spending a credit", () => {
    it("on an empty transcript", async () => {
      const client = new ScriptedClient(emptyRaw);
      await expect(generateNote({ transcript: "   ", client })).rejects.toThrow(InputError);
      expect(client.requests).toEqual([]);
    });

    it("on a transcript past the cap", async () => {
      const client = new ScriptedClient(emptyRaw);
      const huge = "अ".repeat(MAX_TRANSCRIPT_CHARS + 1);
      await expect(generateNote({ transcript: huge, client })).rejects.toThrow(InputError);
      expect(client.requests).toEqual([]);
    });
  });

  describe("when the model misbehaves", () => {
    it("rejects a response of the wrong shape, naming the path", async () => {
      await expect(run({ ...emptyRaw, complaints: [{ text: 42, quotes: [] }] })).rejects.toThrow(
        /response\.complaints\[0\]\.text/,
      );
    });

    it("rejects a response that is not an object at all", async () => {
      await expect(run("a note, as prose")).rejects.toThrow(ModelError);
    });

    it("treats missing sections as empty rather than failing the whole note", async () => {
      // A consultation with no examination is ordinary. Refusing the note over
      // it would hand the doctor nothing.
      const result = await run({ complaints: [{ text: "Fever", quotes: [] }] });
      expect(result.note.complaints).toHaveLength(1);
      expect(result.note.examination).toEqual([]);
      expect(result.note.followUp.stated).toBe(false);
    });

    it("passes a provider failure through untouched", async () => {
      const client = new ScriptedClient(new ModelError("no_credits", "balance 0", 402));
      await expect(generateNote({ transcript: TRANSCRIPT, client })).rejects.toMatchObject({
        failure: "no_credits",
        retryable: false,
      });
    });
  });
});

describe("when the model returns the wrong shape for one line", () => {
  const bare = {
    complaints: [],
    history: ["Taking Glycomet SR 500 for 3 months"],
    examination: [],
    diagnosis: [],
    rx: [],
    advice: [],
    followUp: { text: null, quotes: [] },
  };

  it("keeps a line that came back as a bare string, uncited and flagged", async () => {
    // Observed live: the model returned history as an array of strings. Binning
    // the whole note over it hands the doctor nothing; this hands them the line
    // and tells them it has nothing behind it.
    const result = await run(bare);
    expect(result.note.history[0].text).toBe("Taking Glycomet SR 500 for 3 months");
    expect(result.note.history[0].provenance).toEqual([]);
    expect(result.flags[0].severity).toBe("danger");
    expect(result.flags[0].message).toContain("no source");
  });

  it("keeps a drug that came back as a bare string, with nothing else stated", async () => {
    const result = await run({ ...bare, history: [], rx: ["Tab Pregabalin 75"] });
    const drug = result.note.rx[0];
    expect(drug.name.value).toEqual({ stated: true, text: "Tab Pregabalin 75" });
    expect(drug.strength.value.stated).toBe(false);
    expect(drug.provenance).toEqual([]);
  });
});


describe("per-field provenance", () => {
  const drug = (over: Record<string, unknown>) => ({
    ...emptyRaw,
    rx: [
      {
        name: { text: "Syr. Calpol", quotes: ["Syrup Calpol"] },
        strength: { text: null, quotes: [] },
        frequency: { text: null, quotes: [] },
        duration: { text: null, quotes: [] },
        route: { text: null, quotes: [] },
        quotes: ["Syrup Calpol, 5 ml, दिन में तीन बार"],
        ...over,
      },
    ],
  });

  it("gives each field its own spans, pointing at its own words", async () => {
    const result = await run(
      drug({ strength: { text: "5 ml", quotes: ["5 ml"] } }),
    );
    const span = result.note.rx[0].strength.provenance[0];
    expect(TRANSCRIPT.slice(span.start, span.end)).toBe("5 ml");
  });

  it("flags a dose the model stated but could not quote", async () => {
    // The invented case. A dose nobody spoke has nothing to cite.
    const result = await run(
      drug({ strength: { text: "500 mg", quotes: ["पाँच सौ मिलीग्राम"] } }),
    );
    const field = result.note.rx[0].strength;
    expect(field.value).toEqual({ stated: true, text: "500 mg" });
    expect(field.provenance, "a dose nobody said must cite nothing").toEqual([]);

    const flag = result.flags.find((f) => f.id === "unsupported-rx1.strength");
    expect(flag?.severity).toBe("danger");
    expect(flag?.message).toContain("500 mg");
    expect(flag?.message).toContain("not in the transcript");
  });

  it("flags a figure the doctor said that reached no field", async () => {
    // The dropped case, and the dangerous one: nothing about this note looks
    // wrong. The drug is real, the citation resolves, every stated field is
    // true. Only the missing 5 gives it away.
    const result = await run(drug({}));
    const flag = result.flags.find((f) => f.id === "unaccounted-rx1");
    expect(flag?.severity).toBe("danger");
    expect(flag?.message).toContain('"5"');
    expect(flag?.message).toContain("Check the dose");
  });

  it("stays quiet when every figure in the source is accounted for", async () => {
    const result = await run(
      drug({
        strength: { text: "5 ml", quotes: ["5 ml"] },
        duration: { text: "3 days", quotes: ["दिन में तीन बार"] },
      }),
    );
    expect(result.flags.filter((f) => f.id.startsWith("unaccounted"))).toEqual([]);
  });

  it("does not also give the vaguer warning when it has named the figure", async () => {
    // Two flags on one prescription is one flag nobody reads.
    const result = await run(drug({}));
    expect(result.flags.filter((f) => f.targetId === "rx1")).toHaveLength(1);
  });
});

describe("what the rails deliberately let through", () => {
  it("does not flag an uncited route", async () => {
    // Nobody says "oral" out loud, so checking it would fire on every syrup
    // ever prescribed. A flag that cries wolf costs more than it catches.
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "Syr. Calpol", quotes: ["Syrup Calpol"] },
          strength: { text: "5 ml", quotes: ["5 ml"] },
          frequency: { text: "TDS", quotes: ["दिन में तीन बार"] },
          duration: { text: "3 days", quotes: ["दिन में तीन बार"] },
          route: { text: "oral", quotes: [] },
          quotes: ["Syrup Calpol, 5 ml, दिन में तीन बार"],
        },
      ],
    });
    expect(result.flags).toEqual([]);
  });

  it("still flags an uncited dose on the same prescription", async () => {
    // The point of the exemption is that it is an exemption, not a hole.
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "Syr. Calpol", quotes: ["Syrup Calpol"] },
          strength: { text: "10 ml", quotes: [] },
          frequency: { text: "TDS", quotes: ["दिन में तीन बार"] },
          duration: { text: "3 days", quotes: ["दिन में तीन बार"] },
          route: { text: "oral", quotes: [] },
          quotes: ["Syrup Calpol, 5 ml, दिन में तीन बार"],
        },
      ],
    });
    expect(result.flags.map((f) => f.id)).toContain("unsupported-rx1.strength");
  });
});

describe("the allergy rail", () => {
  const withAllergy = (allergy: string, drugName: string) => ({
    ...emptyRaw,
    allergies: [{ text: allergy, quotes: ["दो दिन से बुखार है"] }],
    rx: [
      {
        name: { text: drugName, quotes: ["Syrup Calpol"] },
        strength: { text: "625 mg", quotes: ["5 ml"] },
        frequency: { text: "BD", quotes: ["दिन में तीन बार"] },
        duration: { text: "5 days", quotes: ["दिन में तीन बार"] },
        route: { text: null, quotes: [] },
        quotes: ["Syrup Calpol, 5 ml"],
      },
    ],
  });

  it("flags a penicillin allergy against Augmentin", async () => {
    const result = await run(withAllergy("Penicillin — rash", "Tab Augmentin 625"));
    const flag = result.flags.find((f) => f.id.startsWith("allergy-"));
    expect(flag?.severity).toBe("danger");
    expect(flag?.message).toContain("is a penicillin,");
    expect(flag?.message).toContain("Penicillin — rash");
    expect(flag?.targetId).toBe("rx1");
  });

  it("warns, rather than alarms, about a cephalosporin under a penicillin allergy", async () => {
    const result = await run(withAllergy("Penicillin allergy", "Tab Zifi 200"));
    const flag = result.flags.find((f) => f.id.startsWith("cross-"));
    expect(flag?.severity).toBe("warning");
    expect(flag?.message).toContain("cross-react");
  });

  it("says nothing when the prescription has nothing to do with the allergy", async () => {
    const result = await run(withAllergy("Penicillin allergy", "Tab Pan 40"));
    expect(result.flags.filter((f) => f.id.startsWith("allergy-") || f.id.startsWith("cross-"))).toEqual([]);
  });

  it("keeps the allergy as a cited line of the note, not only as a flag", async () => {
    // It belongs in the note whether or not anything conflicts with it.
    const result = await run(withAllergy("Penicillin — rash", "Tab Pan 40"));
    expect(result.note.allergies[0].text).toBe("Penicillin — rash");
    expect(result.note.allergies[0].provenance.length).toBeGreaterThan(0);
  });

  it("leaves allergies empty rather than asserting none were reported", async () => {
    const result = await run(emptyRaw);
    expect(result.note.allergies).toEqual([]);
  });
});

describe("not crying wolf", () => {
  it("does not call a prescription unsourced when its fields are cited", async () => {
    // The row's own quote failed to resolve, but the dose, frequency and
    // duration each found their words. Nothing here is unsourced, and saying
    // so would spend the credibility the real flags need.
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "Syr. Calpol", quotes: ["Syrup Calpol"] },
          strength: { text: "5 ml", quotes: ["5 ml"] },
          frequency: { text: "TDS", quotes: ["दिन में तीन बार"] },
          duration: { text: "3 days", quotes: ["दिन में तीन बार"] },
          route: { text: null, quotes: [] },
          quotes: ["a sentence that is not in the transcript at all"],
        },
      ],
    });
    expect(result.flags.filter((f) => f.id.startsWith("unsourced-"))).toEqual([]);
  });

  it("still calls a prescription unsourced when nothing about it resolves", async () => {
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: { text: "Syr. Calpol", quotes: ["not in the transcript"] },
          strength: { text: null, quotes: [] },
          frequency: { text: null, quotes: [] },
          duration: { text: null, quotes: [] },
          route: { text: null, quotes: [] },
          quotes: ["also not in the transcript"],
        },
      ],
    });
    expect(result.flags.map((f) => f.id)).toContain("unsourced-rx1");
  });
});
