import { describe, expect, it } from "vitest";
import { TranscribeError, transcribeFailureForStatus } from "./types";

describe("transcribeFailureForStatus", () => {
  it("reads a bad key from 403, which is not what Document AI returns", () => {
    // The whole reason this taxonomy is separate from the image path's.
    expect(transcribeFailureForStatus(403, "invalid_api_key_error")).toBe("bad_key");
    expect(transcribeFailureForStatus(401, "")).toBe("bad_key");
  });

  it("maps the statuses that mean wait", () => {
    expect(transcribeFailureForStatus(429, "")).toBe("rate_limited");
    expect(transcribeFailureForStatus(503, "")).toBe("overloaded");
    expect(transcribeFailureForStatus(502, "")).toBe("overloaded");
  });

  it("maps 402 to no_credits, which must never be retried", () => {
    expect(transcribeFailureForStatus(402, "Quota Exceeded")).toBe("no_credits");
    expect(new TranscribeError("no_credits").retryable).toBe(false);
  });

  it("recognises an over-long piece as our own chunker's bug", () => {
    const body = JSON.stringify({
      error: { message: "Audio duration exceeds the maximum limit of 30 seconds." },
    });
    expect(transcribeFailureForStatus(400, body)).toBe("too_long");
  });

  it("recognises a file the endpoint will not read as our own encoder's bug", () => {
    expect(transcribeFailureForStatus(400, '{"error":{"message":"Invalid file type: x"}}')).toBe(
      "unsupported",
    );
    expect(
      transcribeFailureForStatus(400, "Failed to read the file, please check the audio format"),
    ).toBe("unsupported");
  });

  it("falls back to rejected for a 400 it does not recognise", () => {
    // A wording change at the provider must downgrade the diagnosis, not break.
    expect(transcribeFailureForStatus(400, "something new and unhelpful")).toBe("rejected");
    expect(transcribeFailureForStatus(404, "")).toBe("rejected");
  });
});

describe("TranscribeError", () => {
  it("keeps the provider's wording out of what a doctor is shown", () => {
    const error = new TranscribeError("bad_key", "api-subscription-key sk-live-1234 is invalid");
    expect(error.doctorMessage).not.toContain("sk-live-1234");
    expect(error.doctorMessage).not.toContain("api-subscription-key");
    // but keeps it on the error itself, for the log
    expect(error.message).toContain("sk-live-1234");
  });

  it("marks only the waitable failures retryable", () => {
    for (const failure of ["rate_limited", "overloaded", "timeout", "network"] as const) {
      expect(new TranscribeError(failure).retryable).toBe(true);
    }
    for (const failure of ["no_credits", "bad_key", "too_long", "unsupported", "silent"] as const) {
      expect(new TranscribeError(failure).retryable).toBe(false);
    }
  });
});
