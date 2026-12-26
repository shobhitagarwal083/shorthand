/**
 * Sarvam Document AI, behind the VisionClient interface.
 *
 * Everything here was established by probing the live API, because the
 * documentation pages for Document AI return 404 while the OpenAPI spec still
 * lists the operations. Four things would each have cost a debugging cycle:
 *
 *   - **It is a job, not a request.** POST returns a `job_id` and the status
 *     `pending`; the text arrives from two more calls. A single round trip
 *     does not exist, which is why this file polls.
 *   - The path is `/doc-ai/v1/job/parse`. The older `/doc-digitization/`
 *     family is deprecated.
 *   - `output_format` takes `md`. The obvious `markdown` returns 400.
 *   - The model id is `sarvam-vision-v1`; plain `sarvam-vision` returns 400.
 *
 * Results come back gzipped with `content-type: application/json`, which
 * `fetch` unwraps on its own - worth knowing only because reading that
 * response with a tool that does not left me staring at a screen of binary.
 *
 * Observed latency for a single strip photograph is under three seconds, which
 * is what makes polling inside the request acceptable at all. The deadline
 * below exists for the day that stops being true.
 */

import type { ParsedImage, SourceImage, VisionClient } from "./client";
import { VisionError, visionFailureForStatus } from "./types";

const BASE = "https://api.sarvam.ai/doc-ai/v1";
const MODEL = "sarvam-vision-v1";

/** The whole operation, not one call. Vercel's ceiling is 60s. */
const DEADLINE_MS = 40_000;
/** Polling starts tight because the job is usually done on the first look. */
const POLL_START_MS = 700;
const POLL_MAX_MS = 2_500;

const TERMINAL = new Set(["completed", "partially_completed", "failed", "rejected"]);

interface Block { text?: string | null; reading_order?: number }
interface Page { blocks?: Block[] | null }
interface Doc { pages?: Page[] | null }

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new VisionError("timeout", "aborted while waiting for the job"));
      },
      { once: true },
    );
  });

export function sarvamVisionClient(apiKey: string): VisionClient {
  const headers = { "api-subscription-key": apiKey };

  const call = async (path: string, init: RequestInit, signal?: AbortSignal) => {
    let response: Response;
    try {
      response = await fetch(`${BASE}${path}`, { ...init, headers, signal });
    } catch (error) {
      if (signal?.aborted) throw new VisionError("timeout", "aborted");
      throw new VisionError("network", error instanceof Error ? error.message : undefined);
    }
    if (!response.ok) {
      throw new VisionError(
        visionFailureForStatus(response.status),
        await response.text().catch(() => undefined),
        response.status,
      );
    }
    try {
      return (await response.json()) as Record<string, unknown>;
    } catch {
      throw new VisionError("malformed", "the response was not JSON");
    }
  };

  return {
    async parse(image: SourceImage, signal?: AbortSignal): Promise<ParsedImage> {
      const giveUpAt = Date.now() + DEADLINE_MS;

      const form = new FormData();
      form.append("file", new Blob([image.bytes as BlobPart], { type: image.type }), image.name);
      // "indic" is the default and covers a strip printed in Hindi as well as
      // one printed in English, which is the realistic case here.
      form.append("language", "indic");
      form.append("output_format", "md");
      form.append("model", MODEL);

      const started = await call("/job/parse", { method: "POST", body: form }, signal);
      const jobId = typeof started.job_id === "string" ? started.job_id : null;
      if (!jobId) throw new VisionError("malformed", "no job_id was returned");

      let wait = POLL_START_MS;
      let status = typeof started.status === "string" ? started.status : "pending";
      while (!TERMINAL.has(status)) {
        if (Date.now() > giveUpAt) {
          throw new VisionError("timeout", `job ${jobId} was still ${status}`);
        }
        await sleep(wait, signal);
        wait = Math.min(Math.round(wait * 1.5), POLL_MAX_MS);
        const polled = await call(`/job/${jobId}/status`, { method: "GET" }, signal);
        status = typeof polled.status === "string" ? polled.status : status;
      }

      if (status === "failed" || status === "rejected") {
        throw new VisionError("unreadable", `job ${jobId} came back ${status}`);
      }

      const results = await call(`/job/${jobId}/results`, { method: "GET" }, signal);
      const documents = Array.isArray(results.documents) ? (results.documents as Doc[]) : [];

      const blocks: Array<{ text: string; order: number }> = [];
      for (const doc of documents) {
        for (const page of doc.pages ?? []) {
          for (const block of page.blocks ?? []) {
            const text = typeof block.text === "string" ? block.text.trim() : "";
            if (text) blocks.push({ text, order: block.reading_order ?? blocks.length });
          }
        }
      }

      if (blocks.length === 0) throw new VisionError("unreadable", "no text blocks were returned");

      blocks.sort((a, b) => a.order - b.order);
      return { text: blocks.map((b) => b.text).join("\n"), blocks: blocks.length };
    },
  };
}
