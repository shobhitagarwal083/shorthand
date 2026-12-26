import type { ModelClient } from "./client";
import { SarvamClient } from "./sarvam";
import { ModelError } from "./types";

/**
 * The key is read here and nowhere else, and it is read on the server only.
 * Nothing in this project is ever prefixed NEXT_PUBLIC_; a public URL holding
 * a key in its client bundle is the one mistake that cannot be walked back.
 */
export function modelClient(): ModelClient {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new ModelError("bad_key", "SARVAM_API_KEY is not set");
  return new SarvamClient(key);
}

export type { ModelClient };
