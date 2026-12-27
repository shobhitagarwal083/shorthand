/**
 * Turning a recording the doctor hands over into pieces the endpoint accepts.
 *
 * This runs in the browser on purpose. The browser already contains decoders
 * for every container a phone produces - m4a from an iPhone, webm from Chrome,
 * mp3, ogg, amr - so decoding here costs nothing and means the server never
 * needs ffmpeg, a native binary, or a guess about what a file really is.
 *
 * It also means what crosses the wire is always the same: 16 kHz mono 16-bit
 * WAV, in pieces under the endpoint's limit. The server does not have to care
 * what was recorded on.
 *
 * Nothing here is clever about speech. The pause-seeking lives in ./wav, which
 * is testable; this file is the part that can only run where an AudioContext
 * exists, so it is kept as thin as it can be.
 */

import { encodeWav, planWindows } from "./wav";

/** What the docs ask for, and what the model was trained on. */
const TARGET_RATE = 16_000;

/**
 * A long OPD consultation, with room to spare. Past this the wait stops being
 * a wait and starts being an outage, and a doctor who uploaded the wrong file
 * deserves to be told so in a second rather than in four minutes.
 */
export const MAX_AUDIO_SECONDS = 12 * 60;

/** Refused before any decoding, because reading 200 MB to reject it is rude. */
export const MAX_AUDIO_BYTES = 80 * 1024 * 1024;

export class AudioError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AudioError";
  }
}

export interface Prepared {
  /** One per request, in the order they were spoken. */
  pieces: Blob[];
  seconds: number;
}

type OfflineCtor = new (channels: number, length: number, rate: number) => OfflineAudioContext;

function offlineContext(): OfflineCtor {
  const scope = globalThis as unknown as {
    OfflineAudioContext?: OfflineCtor;
    webkitOfflineAudioContext?: OfflineCtor;
  };
  const ctor = scope.OfflineAudioContext ?? scope.webkitOfflineAudioContext;
  if (!ctor) throw new AudioError("This browser cannot read audio files. Paste the transcript instead.");
  return ctor;
}

/** Older Safari only has the callback form, and it is still in the field. */
function decode(context: OfflineAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const settled = context.decodeAudioData(bytes, resolve, reject);
    // The modern form returns a promise; the old one returns undefined.
    if (settled && typeof settled.then === "function") settled.then(resolve, reject);
  });
}

export async function prepareAudio(file: File): Promise<Prepared> {
  if (file.size === 0) throw new AudioError("That file is empty.");
  if (file.size > MAX_AUDIO_BYTES) {
    throw new AudioError("That file is too large. Up to about 80 MB, or twelve minutes.");
  }

  const Offline = offlineContext();
  let raw: AudioBuffer;
  try {
    // A one-sample context is enough to own a decoder; the real render is below.
    raw = await decode(new Offline(1, 1, TARGET_RATE), await file.arrayBuffer());
  } catch {
    throw new AudioError("That file could not be read as audio. Try a WAV, MP3 or M4A.");
  }

  if (raw.duration > MAX_AUDIO_SECONDS) {
    const minutes = Math.round(raw.duration / 60);
    throw new AudioError(`That recording is ${minutes} minutes. Twelve is the limit.`);
  }

  /**
   * One render pass does the downmix and the resample together, using the
   * browser's own resampler rather than a hand-written one. Doing it by hand
   * is where aliasing gets in, and aliasing is heard by the model as noise.
   */
  const length = Math.max(1, Math.ceil(raw.duration * TARGET_RATE));
  const target = new Offline(1, length, TARGET_RATE);
  const source = target.createBufferSource();
  source.buffer = raw;
  source.connect(target.destination);
  source.start();
  const mono = await target.startRendering();
  const samples = mono.getChannelData(0);

  const pieces = planWindows(samples, TARGET_RATE).map((window) => {
    const slice = samples.subarray(window.start, window.end);
    return new Blob([encodeWav(slice, TARGET_RATE) as BlobPart], { type: "audio/wav" });
  });

  if (pieces.length === 0) throw new AudioError("That recording has no audio in it.");
  return { pieces, seconds: raw.duration };
}
