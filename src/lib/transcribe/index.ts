import { sarvamTranscribeClient } from "./sarvam";
import { TranscribeError } from "./types";
import type { TranscribeClient } from "./client";

/** Server-side only, read the same way as the other two services' key. */
export function transcribeClient(): TranscribeClient {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new TranscribeError("bad_key", "SARVAM_API_KEY is not set");
  return sarvamTranscribeClient(key);
}
