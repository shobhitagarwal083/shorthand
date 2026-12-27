/**
 * Cutting a recording into pieces the transcriber will accept.
 *
 * The synchronous Sarvam endpoint refuses anything over 30 seconds - probed,
 * not assumed: 31.9 seconds comes back 400 `invalid_request_error`. A real OPD
 * consultation is four to twelve minutes. So the recording is cut up in the
 * browser and the pieces are sent one at a time.
 *
 * The naive cut is every 28 seconds on the nose, and it is wrong in a way that
 * shows up in the note. A boundary that lands mid-word gives the transcriber
 * half a word on each side of the seam, and "paracetamol" becomes "para" and
 * "cetamol" - two tokens that no longer match a drug name, so the prescription
 * silently loses its citation. Cutting on a pause instead costs one pass over
 * the samples and makes the seam a place where nobody was speaking.
 *
 * Everything here is arithmetic over a Float32Array, so it is testable without
 * a browser, an audio file or a network.
 */

/**
 * Deliberately under the 30s ceiling, with room for the pause-seeking below.
 *
 * The two numbers have to be read together: a boundary can be pushed as late
 * as WINDOW_SECONDS + SEEK_SECONDS, so the longest piece this can ever produce
 * is 28 seconds. That is the invariant the ceiling cares about, and there is a
 * test on it, because getting it wrong means one 400 that kills a whole
 * transcription rather than a slightly worse seam.
 */
export const WINDOW_SECONDS = 26;

/** How far either side of a nominal boundary to look for a pause. */
export const SEEK_SECONDS = 2;

/** 20ms frames: short enough to find a gap between words, long enough to be cheap. */
const FRAME_MS = 20;

export interface Window {
  /** Inclusive sample index. */
  start: number;
  /** Exclusive sample index. */
  end: number;
}

/** Root mean square of one frame. Loudness, near enough, without a log. */
function frameEnergy(samples: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i += 1) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, to - from));
}

/**
 * The quietest frame boundary within reach of `nominal`.
 *
 * Ties go to the boundary nearest `nominal`, so a recording with no pause at
 * all - a continuous tone, a held vowel - degrades to the fixed cut rather
 * than drifting somewhere arbitrary.
 */
function quietestNear(samples: Float32Array, nominal: number, reach: number, frame: number): number {
  const lowest = Math.max(frame, nominal - reach);
  const highest = Math.min(samples.length - frame, nominal + reach);
  if (highest <= lowest) return nominal;

  let best = nominal;
  let bestEnergy = Infinity;
  for (let at = lowest; at <= highest; at += frame) {
    // The energy *around* the boundary, since a cut wants silence on both sides.
    const energy = frameEnergy(samples, at - frame, Math.min(at + frame, samples.length));
    const better =
      energy < bestEnergy - 1e-6 ||
      (Math.abs(energy - bestEnergy) <= 1e-6 && Math.abs(at - nominal) < Math.abs(best - nominal));
    if (better) {
      best = at;
      bestEnergy = energy;
    }
  }
  return best;
}

/**
 * Where to cut. Windows tile the whole recording with no overlap and no gap.
 *
 * No overlap is a decision: overlapping windows mean the transcriber hears the
 * same words twice and the seam has to be de-duplicated, which needs a fuzzy
 * match that can just as easily delete a word the doctor said. Cutting on a
 * pause makes the overlap unnecessary.
 */
export function planWindows(
  samples: Float32Array,
  sampleRate: number,
  windowSeconds = WINDOW_SECONDS,
  seekSeconds = SEEK_SECONDS,
): Window[] {
  if (samples.length === 0 || sampleRate <= 0) return [];

  const span = Math.max(1, Math.floor(windowSeconds * sampleRate));
  if (samples.length <= span) return [{ start: 0, end: samples.length }];

  const frame = Math.max(1, Math.floor((FRAME_MS / 1000) * sampleRate));
  const reach = Math.max(0, Math.floor(seekSeconds * sampleRate));

  const windows: Window[] = [];
  let start = 0;
  while (start < samples.length) {
    const remaining = samples.length - start;
    // A last piece shorter than the window is fine; a last piece of 40ms is
    // not, so a tail that would be left over is kept with the window before it.
    if (remaining <= span) {
      windows.push({ start, end: samples.length });
      break;
    }
    const nominal = start + span;
    const cut = quietestNear(samples, nominal, reach, frame);
    // Never go backwards, and never emit an empty window.
    const end = Math.min(samples.length, Math.max(cut, start + frame));
    windows.push({ start, end });
    start = end;
  }
  return windows;
}

/**
 * A 16-bit PCM WAV, which is the format the docs ask for when you control the
 * recording: "Prefer WAV (16-bit PCM)".
 *
 * The endpoint will auto-detect webm, m4a and the rest, so this is not strictly
 * required - but the browser's own encoders differ by vendor and version, and
 * this way the bytes on the wire are the same from every browser. One format
 * is one thing that can go wrong instead of five.
 */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(bytes.buffer);

  const ascii = (at: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(at + i, text.charCodeAt(i));
  };

  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true); //         PCM header length
  view.setUint16(20, 1, true); //          format: PCM, uncompressed
  view.setUint16(22, 1, true); //          channels: mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // bytes per second
  view.setUint16(32, 2, true); //          bytes per frame
  view.setUint16(34, 16, true); //         bits per sample
  ascii(36, "data");
  view.setUint32(40, samples.length * 2, true);

  for (let i = 0; i < samples.length; i += 1) {
    // Clamping matters: a sample outside [-1, 1] wraps on conversion, and a
    // wrapped peak is heard as a click, which the transcriber reads as a
    // consonant that nobody said.
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return bytes;
}
