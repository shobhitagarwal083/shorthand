import { describe, expect, it } from "vitest";
import { encodeWav, planWindows, SEEK_SECONDS, WINDOW_SECONDS } from "./wav";

const RATE = 16_000;

/** A continuous sine. Loud everywhere, so there is no pause to find. */
function tone(seconds: number, rate = RATE): Float32Array {
  const samples = new Float32Array(Math.floor(seconds * rate));
  for (let i = 0; i < samples.length; i += 1) samples[i] = Math.sin((i / rate) * 440 * 2 * Math.PI);
  return samples;
}

/** The same, with a stretch of silence put in at a known second. */
function toneWithGap(seconds: number, gapAt: number, gapSeconds: number): Float32Array {
  const samples = tone(seconds);
  const from = Math.floor(gapAt * RATE);
  const to = Math.floor((gapAt + gapSeconds) * RATE);
  samples.fill(0, from, Math.min(to, samples.length));
  return samples;
}

const asSeconds = (sampleIndex: number) => sampleIndex / RATE;

describe("planWindows", () => {
  it("returns nothing for an empty recording", () => {
    expect(planWindows(new Float32Array(0), RATE)).toEqual([]);
  });

  it("keeps a recording shorter than one window whole", () => {
    const samples = tone(9);
    expect(planWindows(samples, RATE)).toEqual([{ start: 0, end: samples.length }]);
  });

  it("keeps a recording of exactly one window whole", () => {
    const samples = tone(WINDOW_SECONDS);
    expect(planWindows(samples, RATE)).toHaveLength(1);
  });

  it("tiles a long recording with no gap and no overlap", () => {
    const samples = tone(300);
    const windows = planWindows(samples, RATE);

    expect(windows.length).toBeGreaterThan(1);
    expect(windows[0].start).toBe(0);
    expect(windows.at(-1)!.end).toBe(samples.length);
    for (let i = 1; i < windows.length; i += 1) {
      expect(windows[i].start).toBe(windows[i - 1].end);
    }
  });

  /**
   * The one that matters. A piece over 30 seconds is refused by the endpoint,
   * which fails the whole transcription rather than degrading it.
   */
  it("never produces a piece the endpoint would refuse", () => {
    for (const minutes of [1, 4, 7.5, 12]) {
      const windows = planWindows(tone(minutes * 60), RATE);
      for (const window of windows) {
        expect(asSeconds(window.end - window.start)).toBeLessThanOrEqual(
          WINDOW_SECONDS + SEEK_SECONDS,
        );
      }
    }
  });

  it("never produces an empty piece", () => {
    for (const window of planWindows(tone(120), RATE)) {
      expect(window.end).toBeGreaterThan(window.start);
    }
  });

  it("cuts on a pause rather than mid-word", () => {
    // A gap one second before the nominal boundary, well inside the search.
    const gapAt = WINDOW_SECONDS - 1;
    const windows = planWindows(toneWithGap(90, gapAt, 0.4), RATE);

    // The first cut should have snapped into the silence, not landed at 26s.
    expect(asSeconds(windows[0].end)).toBeGreaterThanOrEqual(gapAt - 0.1);
    expect(asSeconds(windows[0].end)).toBeLessThanOrEqual(gapAt + 0.5);
  });

  it("falls back to the fixed cut when there is no pause to find", () => {
    const windows = planWindows(tone(90), RATE);
    // Ties go to the boundary nearest nominal, so a continuous tone cuts at 26s.
    expect(asSeconds(windows[0].end)).toBeCloseTo(WINDOW_SECONDS, 1);
  });

  it("ignores a pause that is out of reach of the boundary", () => {
    // A gap at 5s is nowhere near the 26s boundary and must not attract it.
    const windows = planWindows(toneWithGap(90, 5, 1), RATE);
    expect(asSeconds(windows[0].end)).toBeCloseTo(WINDOW_SECONDS, 1);
  });

  it("covers every sample exactly once", () => {
    const samples = tone(200);
    const windows = planWindows(samples, RATE);
    const covered = windows.reduce((total, w) => total + (w.end - w.start), 0);
    expect(covered).toBe(samples.length);
  });
});

describe("encodeWav", () => {
  it("writes a RIFF/WAVE header of the right length", () => {
    const bytes = encodeWav(new Float32Array(100), RATE);
    expect(bytes.length).toBe(44 + 200);

    const text = (at: number, length: number) =>
      String.fromCharCode(...bytes.subarray(at, at + length));
    expect(text(0, 4)).toBe("RIFF");
    expect(text(8, 4)).toBe("WAVE");
    expect(text(12, 4)).toBe("fmt ");
    expect(text(36, 4)).toBe("data");
  });

  it("declares mono 16-bit PCM at the given rate", () => {
    const bytes = encodeWav(new Float32Array(10), RATE);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint16(20, true)).toBe(1); //      PCM
    expect(view.getUint16(22, true)).toBe(1); //      mono
    expect(view.getUint32(24, true)).toBe(RATE);
    expect(view.getUint16(34, true)).toBe(16); //     bits per sample
    expect(view.getUint32(40, true)).toBe(20); //     data length
  });

  it("converts full scale without wrapping", () => {
    const bytes = encodeWav(Float32Array.from([1, -1, 0]), RATE);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32767);
    expect(view.getInt16(48, true)).toBe(0);
  });

  it("clamps a sample that overshoots instead of wrapping it to a click", () => {
    const bytes = encodeWav(Float32Array.from([1.8, -2.4]), RATE);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getInt16(44, true)).toBe(32767);
    expect(view.getInt16(46, true)).toBe(-32767);
  });
});
