import { describe, expect, it, vi } from "vitest";
import { GAP_MARKER, transcribePieces } from "./transcribe";

const pieces = (count: number) =>
  Array.from({ length: count }, (_, i) => new Blob([`piece-${i}`], { type: "audio/wav" }));

/** Resolves with the piece's own text, after a delay this test chooses. */
const sender = (text: (index: number) => string, delay: (index: number) => number = () => 0) => {
  return async (piece: Blob) => {
    const index = Number((await piece.text()).replace("piece-", ""));
    if (delay(index) > 0) await new Promise((r) => setTimeout(r, delay(index)));
    return text(index);
  };
};

const retryable = (message: string) => Object.assign(new Error(message), { retryable: true });
const fatal = (message: string) => Object.assign(new Error(message), { retryable: false });

describe("transcribePieces", () => {
  it("returns nothing for no pieces, without calling the sender", async () => {
    const send = vi.fn();
    expect(await transcribePieces([], send)).toEqual({ text: "", missing: 0, total: 0 });
    expect(send).not.toHaveBeenCalled();
  });

  it("joins the pieces in spoken order", async () => {
    const result = await transcribePieces(pieces(4), sender((i) => `word${i}`));
    expect(result.text).toBe("word0 word1 word2 word3");
    expect(result.missing).toBe(0);
  });

  /**
   * The one that would otherwise only show up under load: pieces are sent
   * several at a time, so they finish out of order.
   */
  it("keeps spoken order when the service finishes out of order", async () => {
    // Later pieces return first.
    const result = await transcribePieces(
      pieces(6),
      sender(
        (i) => `word${i}`,
        (i) => (6 - i) * 8,
      ),
    );
    expect(result.text).toBe("word0 word1 word2 word3 word4 word5");
  });

  it("leaves a visible marker where a piece could not be transcribed", async () => {
    const send = async (piece: Blob) => {
      const index = Number((await piece.text()).replace("piece-", ""));
      if (index === 1) throw retryable("overloaded");
      return `word${index}`;
    };
    const result = await transcribePieces(pieces(3), send);

    expect(result.text).toBe(`word0 ${GAP_MARKER} word2`);
    expect(result.missing).toBe(1);
    expect(result.total).toBe(3);
  });

  it("retries a retryable failure once, and keeps the words when it works", async () => {
    let attempts = 0;
    const send = async (piece: Blob) => {
      const index = Number((await piece.text()).replace("piece-", ""));
      if (index === 1) {
        attempts += 1;
        if (attempts === 1) throw retryable("overloaded");
      }
      return `word${index}`;
    };
    const result = await transcribePieces(pieces(3), send);

    expect(result.text).toBe("word0 word1 word2");
    expect(result.missing).toBe(0);
    expect(attempts).toBe(2);
  });

  it("stops the whole run on a failure that will not improve", async () => {
    // No credit fails every remaining piece identically; sending the rest only
    // costs money and buries the message.
    const send = vi.fn(async () => {
      throw fatal("no credit");
    });
    await expect(transcribePieces(pieces(30), send)).rejects.toThrow("no credit");
    // Three workers were in flight; none of the other twenty-seven went out.
    expect(send.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it("reports progress once per piece", async () => {
    const seen: Array<{ done: number; total: number }> = [];
    await transcribePieces(pieces(5), sender((i) => `w${i}`), (p) => seen.push({ ...p }));

    expect(seen).toHaveLength(5);
    expect(seen.map((p) => p.done).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
    expect(seen.every((p) => p.total === 5)).toBe(true);
  });

  it("treats a silent stretch as silence, not as a failure", async () => {
    // A consultation has pauses. One quiet piece is normal and must not be
    // reported as missing, or every recording would look half-lost.
    const result = await transcribePieces(
      pieces(3),
      sender((i) => (i === 1 ? "" : `word${i}`)),
    );
    expect(result.text).toBe("word0 word2");
    expect(result.missing).toBe(0);
  });

  it("sends no more than three at a time", async () => {
    let inFlight = 0;
    let peak = 0;
    const send = async () => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
      return "word";
    };
    await transcribePieces(pieces(12), send);
    expect(peak).toBeLessThanOrEqual(3);
  });

  it("stops early when the caller aborts", async () => {
    const controller = new AbortController();
    const send = vi.fn(async () => {
      controller.abort();
      return "word";
    });
    await transcribePieces(pieces(20), send, undefined, controller.signal);
    expect(send.mock.calls.length).toBeLessThan(20);
  });
});
