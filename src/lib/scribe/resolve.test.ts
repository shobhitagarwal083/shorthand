import { describe, expect, it } from "vitest";
import { resolveQuote, resolveQuotes } from "./resolve";

const TEXT = "डॉक्टर: बुखार कितने दिन से है?\nमाँ: दो दिन से सर।  Dry cough भी है।\nमाँ: नहीं सर।";

/** What the doctor actually sees highlighted when they click the line. */
const painted = (quote: string) =>
  (resolveQuote(TEXT, quote, "ev")?.spans ?? []).map((s) => TEXT.slice(s.start, s.end));

describe("resolveQuote", () => {
  it("finds an exact quote and points at exactly those characters", () => {
    const resolution = resolveQuote(TEXT, "दो दिन से सर।", "ev");
    expect(resolution?.exact).toBe(true);
    expect(resolution?.ambiguous).toBe(false);
    expect(painted("दो दिन से सर।")).toEqual(["दो दिन से सर।"]);
  });

  it("marks every occurrence when a quote appears more than once", () => {
    // There is no honest way to say which "सर।" a line came from, so both are
    // shown. A superset is truthful; picking one is wrong half the time.
    const resolution = resolveQuote(TEXT, "सर।", "ev");
    expect(resolution?.ambiguous).toBe(true);
    expect(resolution!.spans.length).toBeGreaterThan(1);
    expect(painted("सर।").every((p) => p === "सर।")).toBe(true);
  });

  it("still finds a quote whose whitespace the model tidied", () => {
    // "से सर।  Dry" has two spaces in the transcript and usually one in a quote.
    const resolution = resolveQuote(TEXT, "से सर। Dry cough भी है।", "ev");
    expect(resolution?.exact).toBe(false);
    expect(painted("से सर। Dry cough भी है।")).toEqual(["से सर।  Dry cough भी है।"]);
  });

  it("still finds a quote whose case the model changed", () => {
    const resolution = resolveQuote(TEXT, "dry cough", "ev");
    expect(resolution?.exact).toBe(false);
    expect(painted("dry cough")).toEqual(["Dry cough"]);
  });

  it("refuses to guess when the quote is simply not there", () => {
    // The line it belongs to is still shown, marked unsourced. It is never
    // given a nearby span that looks plausible.
    expect(resolveQuote(TEXT, "patient denies chest pain", "ev")).toBeNull();
  });

  it("treats an empty or blank quote as no citation", () => {
    expect(resolveQuote(TEXT, "", "ev")).toBeNull();
    expect(resolveQuote(TEXT, "   \n ", "ev")).toBeNull();
  });

  it("never returns a span that falls outside the text", () => {
    for (const quote of ["दो दिन से सर।", "dry cough", "से सर। Dry cough भी है।", "सर।"]) {
      for (const span of resolveQuote(TEXT, quote, "ev")?.spans ?? []) {
        expect(span.start).toBeGreaterThanOrEqual(0);
        expect(span.end).toBeLessThanOrEqual(TEXT.length);
        expect(span.end).toBeGreaterThan(span.start);
      }
    }
  });
});

describe("resolveQuotes", () => {
  it("separates what it found from what it could not", () => {
    const resolved = resolveQuotes(TEXT, ["दो दिन से सर।", "no such phrase", ""], "ev");
    expect(resolved.spans).toHaveLength(1);
    expect(resolved.unresolved).toEqual(["no such phrase"]);
  });
});
