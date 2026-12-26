import { sarvamVisionClient } from "./sarvam";
import { VisionError } from "./types";
import type { VisionClient } from "./client";

/**
 * Server-side only. The same key as the chat model, read the same way, and
 * never anywhere a bundle could reach it.
 */
export function visionClient(): VisionClient {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new VisionError("bad_key", "SARVAM_API_KEY is not set");
  return sarvamVisionClient(key);
}
