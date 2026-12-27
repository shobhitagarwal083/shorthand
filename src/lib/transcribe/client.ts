/** One piece of a recording, already cut and encoded by lib/audio. */
export interface AudioPiece {
  name: string;
  type: string;
  bytes: Uint8Array;
}

export interface Transcribed {
  /** What was said, in the language it was said in. May be empty. */
  text: string;
  /** What the service detected, e.g. "hi-IN". Null when it could not tell. */
  language: string | null;
}

export interface TranscribeClient {
  transcribe(piece: AudioPiece, signal?: AbortSignal): Promise<Transcribed>;
}
