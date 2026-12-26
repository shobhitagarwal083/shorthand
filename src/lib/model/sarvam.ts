/**
 * Sarvam, behind the ModelClient interface.
 *
 * Four things here were learned from the API reference rather than guessed,
 * and each one costs an hour if you get it wrong:
 *
 *   - Auth is `api-subscription-key`. Document AI rejects `Bearer` outright,
 *     so the same header is used everywhere for consistency.
 *   - A bad key returns **403**, not 401.
 *   - `sarvam-105b` has reasoning ON by default, reasoning tokens are drawn
 *     from `max_tokens`, and a budget that reasoning exhausts comes back as
 *     `finish_reason: "length"` with **empty content**. Extraction with exact
 *     quoting does not need a reasoning trace and a doctor cannot spare the
 *     seconds, so it is switched off explicitly.
 *   - `402` is credits exhausted and must never be retried.
 *
 * And one found by probing the live API rather than by reading anything.
 * **`response_format: json_schema` is unusable on this model for a schema
 * like ours.** Given a nested array-of-objects schema it returns a perfectly
 * valid, perfectly empty note - every array `[]`, every field `null` - and in
 * one variant followed it with three thousand tokens of whitespace. Tried with
 * `strict` true and false, with `anyOf` in place of `["string","null"]`, and
 * with every description stripped: empty every time, while a flat
 * array-of-strings schema worked. So the shape travels in the prompt and the
 * request asks only for `json_object`, which extracts correctly in about a
 * second. The response is validated hard on our side, which was always the
 * plan and is now the only thing standing between the model and the note.
 */

import {
  type CompletionRequest,
  type CompletionResult,
  type ModelClient,
} from "./client";
import { ModelError, failureForStatus } from "./types";

const ENDPOINT = "https://api.sarvam.ai/v2/chat/completions";
const MODEL = "sarvam-105b";
const TIMEOUT_MS = 45_000;

interface SarvamChoice {
  finish_reason?: string;
  message?: { content?: string | null };
}

interface SarvamResponse {
  choices?: SarvamChoice[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class SarvamClient implements ModelClient {
  readonly name = `sarvam:${MODEL}`;
  readonly #apiKey: string;

  constructor(apiKey: string) {
    if (!apiKey) throw new ModelError("bad_key", "no API key configured");
    this.#apiKey = apiKey;
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    const body = {
      model: MODEL,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      temperature: request.temperature,
      top_p: 1,
      max_tokens: request.maxTokens,
      stream: false,
      // Off, deliberately. See the file header. "none" rather than null: both
      // report zero reasoning tokens here, but one probe with null came back
      // having spent 2,949 of them, so the explicit value is the safer one.
      reasoning_effort: "none",
      // Not json_schema. See the file header. `request.schema` is still part
      // of the interface and still describes the contract - a provider whose
      // constrained decoding works can use it without anything else changing.
      response_format: { type: "json_object" },
    };

    const response = await this.#post(body, request.signal);
    const payload = (await this.#readJson(response)) as SarvamResponse;

    const choice = payload.choices?.[0];
    const content = choice?.message?.content ?? "";

    if (!content.trim()) {
      // Empty content with finish_reason "length" is the reasoning-budget trap.
      throw new ModelError(
        choice?.finish_reason === "length" ? "truncated" : "malformed",
        `empty content (finish_reason: ${choice?.finish_reason ?? "none"})`,
      );
    }
    if (choice?.finish_reason === "length") {
      throw new ModelError("truncated", "output budget exhausted mid-note");
    }

    let json: unknown;
    try {
      json = JSON.parse(content);
    } catch {
      throw new ModelError("malformed", `content was not JSON: ${content.slice(0, 200)}`);
    }

    return {
      json,
      raw: content,
      model: MODEL,
      usage: {
        promptTokens: payload.usage?.prompt_tokens,
        completionTokens: payload.usage?.completion_tokens,
      },
    };
  }

  async #post(body: unknown, signal?: AbortSignal): Promise<Response> {
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    const abort = signal ? AbortSignal.any([signal, timeout]) : timeout;

    let response: Response;
    try {
      response = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": this.#apiKey,
        },
        body: JSON.stringify(body),
        signal: abort,
      });
    } catch (cause) {
      const timedOut = cause instanceof Error && cause.name === "TimeoutError";
      throw new ModelError(timedOut ? "timeout" : "network", String(cause));
    }

    if (!response.ok) {
      throw new ModelError(
        failureForStatus(response.status),
        await this.#errorDetail(response),
        response.status,
      );
    }
    return response;
  }

  async #readJson(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch (cause) {
      throw new ModelError("malformed", `response body was not JSON: ${cause}`);
    }
  }

  /** Never surfaced to a doctor; this is for the server log. */
  async #errorDetail(response: Response): Promise<string> {
    try {
      const text = await response.text();
      return text.slice(0, 300);
    } catch {
      return response.statusText;
    }
  }
}
