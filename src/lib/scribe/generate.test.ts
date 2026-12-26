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
          name: "ORS",
          strength: null,
          frequency: null,
          duration: null,
          route: null,
          quotes: ["और ORS दीजिए"],
        },
      ],
    });

    const ors = result.note.rx[0];
    expect(ors.name).toEqual({ stated: true, text: "ORS" });
    expect(ors.strength.stated).toBe(false);
    expect(ors.duration.stated).toBe(false);

    const flag = result.flags.find((f) => f.targetId === ors.id);
    expect(flag?.severity).toBe("warning");
    expect(flag?.message).toBe("ORS prescribed with no dose and no duration stated.");
  });

  it("raises no flag for a prescription that is complete", async () => {
    const result = await run({
      ...emptyRaw,
      rx: [
        {
          name: "Syr. Calpol",
          strength: "5 ml",
          frequency: "TDS",
          duration: "3 days",
          route: "oral",
          quotes: ["Syrup Calpol, 5 ml"],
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
    expect(drug.name).toEqual({ stated: true, text: "Tab Pregabalin 75" });
    expect(drug.strength.stated).toBe(false);
    expect(drug.provenance).toEqual([]);
  });
});
