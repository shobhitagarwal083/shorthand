import { describe, expect, it } from "vitest";
import { duration, workload } from "./meter";
import type { Flag, Metrics } from "./types";

const metrics = (over: Partial<Metrics> = {}): Metrics => ({
  generationMs: 1_500,
  noteChars: 400,
  handwrittenChars: 400,
  ...over,
});

const flag = (severity: Flag["severity"], id: string = severity): Flag => ({
  id,
  severity,
  message: "",
  targetId: "x",
});

describe("workload", () => {
  it("counts waiting, reading and checking as the work added", () => {
    const w = workload(metrics(), [flag("danger"), flag("warning", "w")]);
    expect(w.waitingSeconds).toBe(1.5);
    expect(w.checkingSeconds).toBe(21); // one danger + one warning
    expect(w.addedSeconds).toBeCloseTo(w.waitingSeconds + w.readingSeconds + w.checkingSeconds);
  });

  it("reports a loss when the scribe cost more than writing would have", () => {
    // The point of the whole file. In the study this measures, physicians
    // reported 3-5 minutes of typing against 7-10 minutes of editing, and
    // nothing in the system said so.
    // A note that took 25 seconds to come back and arrived with seven things
    // to resolve genuinely cost more than writing 300 characters would have.
    const w = workload(metrics({ generationMs: 25_000, noteChars: 300, handwrittenChars: 300 }), [
      flag("danger", "a"),
      flag("danger", "b"),
      flag("danger", "c"),
      flag("danger", "d"),
      flag("warning", "e"),
      flag("warning", "f"),
      flag("warning", "g"),
    ]);
    expect(w.savedSeconds).toBeLessThan(0);
    expect(w.net).toBe("lost");
  });

  it("reports a saving on a clean note of any length", () => {
    const w = workload(metrics({ noteChars: 600, handwrittenChars: 600 }), []);
    expect(w.net).toBe("saved");
    expect(w.savedSeconds).toBeGreaterThan(0);
  });

  it("calls a near-tie level rather than rounding it into a win", () => {
    // Claiming a four-second victory is the kind of arithmetic that loses a
    // doctor's trust in every other number on the screen.
    const w = workload(metrics({ generationMs: 0, noteChars: 100, handwrittenChars: 100 }), [
      flag("warning", "a"),
      flag("warning", "b"),
      flag("warning", "c"),
    ]);
    expect(Math.abs(w.savedSeconds)).toBeLessThan(10);
    expect(w.net).toBe("level");
  });

  it("charges more for a danger flag than a warning", () => {
    const danger = workload(metrics(), [flag("danger")]).checkingSeconds;
    const warning = workload(metrics(), [flag("warning")]).checkingSeconds;
    expect(danger).toBeGreaterThan(warning);
  });

  it("adds nothing to check when nothing is flagged", () => {
    expect(workload(metrics(), []).checkingSeconds).toBe(0);
  });

  it("counts the wait, so a slow model shows up as a cost", () => {
    const quick = workload(metrics({ generationMs: 1_000 }), []);
    const slow = workload(metrics({ generationMs: 30_000 }), []);
    expect(slow.addedSeconds - quick.addedSeconds).toBeCloseTo(29);
    expect(slow.savedSeconds).toBeLessThan(quick.savedSeconds);
  });
});

describe("duration", () => {
  it("reads as a clinician would say it", () => {
    expect(duration(9)).toBe("9s");
    expect(duration(59.4)).toBe("59s");
    expect(duration(60)).toBe("1m");
    expect(duration(95)).toBe("1m 35s");
    expect(duration(-95)).toBe("1m 35s");
  });
});

describe("editing time", () => {
  it("counts correction against the scribe, because that is what sank the study", () => {
    const clean = workload(metrics(), []);
    const corrected = workload(metrics(), [], 40_000);
    expect(corrected.editingSeconds).toBe(40);
    expect(corrected.addedSeconds - clean.addedSeconds).toBeCloseTo(40);
    expect(corrected.savedSeconds).toBeLessThan(clean.savedSeconds);
  });

  it("turns a win into a loss once enough correcting is done", () => {
    // 3-5 minutes of typing against 7-10 minutes of editing is the finding
    // this whole meter exists to be able to reproduce.
    expect(workload(metrics({ noteChars: 300, handwrittenChars: 300 }), []).net).toBe("saved");
    expect(workload(metrics({ noteChars: 300, handwrittenChars: 300 }), [], 120_000).net).toBe("lost");
  });

  it("is nothing when nothing was corrected", () => {
    expect(workload(metrics(), []).editingSeconds).toBe(0);
  });
});
