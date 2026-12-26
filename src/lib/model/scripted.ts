/**
 * A client that answers from a script.
 *
 * Every interesting failure in this pipeline - a quote that does not appear in
 * the transcript, a drug with no dose, prose where point form was asked for, a
 * provider that returns valid JSON of the wrong shape - is a property of the
 * text coming back, not of the network. Scripting that text makes all of those
 * testable, deterministically and without spending a credit.
 */

import type { CompletionRequest, CompletionResult, ModelClient } from "./client";
import type { ModelError } from "./types";

export class ScriptedClient implements ModelClient {
  readonly name = "scripted";
  readonly requests: CompletionRequest[] = [];
  #answers: Array<unknown | ModelError>;

  constructor(...answers: Array<unknown | ModelError>) {
    this.#answers = answers;
  }

  async complete(request: CompletionRequest): Promise<CompletionResult> {
    this.requests.push(request);
    if (this.#answers.length === 0) throw new Error("ScriptedClient ran out of answers");
    const answer = this.#answers.shift();
    if (answer instanceof Error) throw answer;
    return {
      json: answer,
      raw: JSON.stringify(answer),
      model: "scripted",
    };
  }
}
