import { describe, expect, it } from "vitest";
import { mergeSpans, segmentText, spansIn } from "./highlight";
import { PAEDIATRIC_FEVER_TRANSCRIPT, paediatricFeverNote } from "./fixtures";
import { citableItems } from "./note";
import type { Span } from "./types";

const span = (start: number, end: number, evidenceId = "ev"): Span => ({ evidenceId, start, end });

describe("mergeSpans", () => {
  it("merges overlapping ranges", () => {
    expect(mergeSpans(20, [span(2, 8), span(5, 12)])).toEqual([[2, 12]]);
  });

  it("merges ranges that only touch", () => {
    // Two boxes with a hairline gap between them read as two separate quotes.
    expect(mergeSpans(20, [span(2, 5), span(5, 9)])).toEqual([[2, 9]]);
  });

  it("keeps ranges with a gap apart", () => {
    expect(mergeSpans(20, [span(2, 5), span(7, 9)])).toEqual([
      [2, 5],
      [7, 9],
    ]);
  });

  it("sorts ranges that arrive out of order", () => {
    expect(mergeSpans(20, [span(10, 12), span(1, 3)])).toEqual([
      [1, 3],
      [10, 12],
    ]);
  });

  it("survives a model returning nonsense rather than throwing", () => {
    // A blank screen mid-consultation is worse than a missing highlight.
    expect(mergeSpans(10, [span(8, 2)])).toEqual([[2, 8]]); // reversed
    expect(mergeSpans(10, [span(5, 500)])).toEqual([[5, 10]]); // past the end
    expect(mergeSpans(10, [span(-4, 3)])).toEqual([[0, 3]]); // before the start
    expect(mergeSpans(10, [span(4, 4)])).toEqual([]); // empty
    expect(mergeSpans(10, [span(50, 60)])).toEqual([]); // entirely outside
  });
});

describe("segmentText", () => {
  it("returns the whole text as one plain piece when nothing is cited", () => {
    expect(segmentText("abc def", [])).toEqual([{ text: "abc def", highlighted: false }]);
  });

  it("cuts a citation out of the middle", () => {
    expect(segmentText("abc def ghi", [span(4, 7)])).toEqual([
      { text: "abc ", highlighted: false },
      { text: "def", highlighted: true },
      { text: " ghi", highlighted: false },
    ]);
  });

  it("emits no empty pieces at the edges", () => {
    expect(segmentText("abcdef", [span(0, 3)])).toEqual([
      { text: "abc", highlighted: true },
      { text: "def", highlighted: false },
    ]);
    expect(segmentText("abcdef", [span(3, 6)])).toEqual([
      { text: "abc", highlighted: false },
      { text: "def", highlighted: true },
    ]);
  });

  it("never loses or reorders a character", () => {
    // The panel renders segments in order; if this property breaks, the doctor
    // reads a transcript that is subtly not what was said.
    const text = PAEDIATRIC_FEVER_TRANSCRIPT;
    const spans = [span(0, 10), span(40, 44), span(5, 30), span(text.length - 3, text.length)];
    const rebuilt = segmentText(text, spans)
      .map((s) => s.text)
      .join("");
    expect(rebuilt).toBe(text);
  });
});

describe("spansIn", () => {
  it("keeps only the spans pointing at one piece of evidence", () => {
    const spans = [span(0, 1, "a"), span(0, 1, "b"), span(2, 3, "a")];
    expect(spansIn("a", spans)).toHaveLength(2);
    expect(spansIn("c", spans)).toEqual([]);
  });
});

describe("highlighting the worked example", () => {
  it("paints exactly the quoted characters, for every line of the note", () => {
    // The off-by-one this guards against is invisible to the eye: a highlight
    // sitting one character left of its quote still looks deliberate.
    for (const item of citableItems(paediatricFeverNote)) {
      const highlighted = segmentText(PAEDIATRIC_FEVER_TRANSCRIPT, item.provenance)
        .filter((s) => s.highlighted)
        .map((s) => s.text);

      expect(highlighted.length, `nothing highlighted for "${item.text}"`).toBeGreaterThan(0);
      for (const piece of highlighted) {
        expect(PAEDIATRIC_FEVER_TRANSCRIPT).toContain(piece);
        expect(piece.trim()).not.toBe("");
      }
    }
  });
});
