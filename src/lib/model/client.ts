/**
 * The one interface the rest of the app talks to.
 *
 * Nothing above this file knows which model is answering. That is a hedge
 * rather than architecture for its own sake: structured output from any single
 * provider may turn out unreliable on code-mixed clinical text, and the cost of
 * finding that out late should be one file, not the app.
 *
 * The client returns parsed JSON rather than a string, so "the model did not
 * return JSON" is handled in one place instead of at every call site.
 */

export interface JsonSchemaSpec {
  /** Alphanumerics, underscores and dashes only — providers validate this. */
  name: string;
  schema: Record<string, unknown>;
}

export interface CompletionRequest {
  system: string;
  user: string;
  /** Structured output. The whole provenance design depends on getting it. */
  schema: JsonSchemaSpec;
  /** Hard cap. Also the cost ceiling for one consultation. */
  maxTokens: number;
  temperature: number;
  signal?: AbortSignal;
}

export interface CompletionResult {
  /** Already parsed. Shape is still unverified: validate before trusting it. */
  json: unknown;
  raw: string;
  model: string;
  usage?: { promptTokens?: number; completionTokens?: number };
}

export interface ModelClient {
  /** For logs and the assumptions document. Never shown to a doctor. */
  readonly name: string;
  complete(request: CompletionRequest): Promise<CompletionResult>;
}
