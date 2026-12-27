import { describe, expect, it, vi } from "vitest";
import { POST } from "./route";

/** A minimal but structurally valid WAV, so the route's checks are what fail. */
const wav = (bytes = 2048) => new File([new Uint8Array(44 + bytes)], "piece.wav", { type: "audio/wav" });

const post = (body: FormData) =>
  POST(
    new Request("http://localhost/api/transcribe", {
      method: "POST",
      // A fresh address per call, so one test cannot exhaust another's budget.
      headers: { "x-forwarded-for": `10.0.0.${Math.random()}` },
      body,
    }),
  );

const withAudio = (file: File) => {
  const form = new FormData();
  form.append("audio", file);
  return form;
};

const read = async (response: Response) => ({
  status: response.status,
  message: ((await response.json()) as { error?: { message?: string } }).error?.message,
});

describe("POST /api/transcribe", () => {
  it("rejects a request with no audio field", async () => {
    expect(await read(await post(new FormData()))).toEqual({
      status: 400,
      message: "No audio was sent.",
    });
  });

  it("rejects an empty file", async () => {
    const empty = new File([], "piece.wav", { type: "audio/wav" });
    expect((await read(await post(withAudio(empty)))).status).toBe(400);
  });

  it("rejects a piece larger than one window could ever be", async () => {
    const huge = new File([new Uint8Array(3 * 1024 * 1024)], "piece.wav", { type: "audio/wav" });
    expect(await read(await post(withAudio(huge)))).toEqual({
      status: 413,
      message: "That piece of audio is too large.",
    });
  });

  it("checks the audio before building a client, so a caller who sent nothing is told that", async () => {
    // These tests run with no SARVAM_API_KEY. Were the client built first, a
    // caller who sent no audio would be told the scribe is misconfigured.
    const { message } = await read(await post(new FormData()));
    expect(message).not.toContain("configured");
  });

  it("never leaks the provider's error text or the key's name", async () => {
    const { status, message } = await read(await post(withAudio(wav())));
    expect(status).toBe(500);
    expect(message).toBe(
      "The scribe is not configured correctly, so the recording could not be transcribed.",
    );
    expect(message).not.toContain("SARVAM_API_KEY");
  });

  it("tells a doctor to paste instead when transcribing times out", async () => {
    const { TranscribeError } = await import("@/lib/transcribe/types");
    // The fallback has to be in the message itself. A doctor who has just been
    // told "try again" twice needs to know the paste box is still there.
    expect(new TranscribeError("timeout").doctorMessage).toContain("paste");
  });
});

/**
 * The field name is the contract between this route and lib/api, and getting
 * it wrong fails silently: every piece returns 200 with an empty string, and
 * the doctor is told the recording was inaudible. It cost a debugging cycle
 * once; these pin it from both sides.
 */
describe("the shape of a successful answer", () => {
  it("is named by the Transcribed interface, not by the provider's field", async () => {
    const { sarvamTranscribeClient } = await import("@/lib/transcribe/sarvam");
    const client = sarvamTranscribeClient("key");
    expect(Object.keys(client)).toEqual(["transcribe"]);

    // Sarvam answers with `transcript`; this project carries it as `text`.
    const fetched = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ transcript: "घुटनों में दर्द", language_code: "hi-IN" }),
    );
    try {
      const result = await client.transcribe({
        name: "piece.wav",
        type: "audio/wav",
        bytes: new Uint8Array(44),
      });
      expect(result).toEqual({ text: "घुटनों में दर्द", language: "hi-IN" });
    } finally {
      fetched.mockRestore();
    }
  });

  it("is read back off the wire under the same name by the browser's side", async () => {
    const { requestTranscript } = await import("@/lib/api");
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(Response.json({ text: "घुटनों में दर्द", language: "hi-IN" }));
    try {
      expect(await requestTranscript(new Blob([new Uint8Array(44)]))).toBe("घुटनों में दर्द");
    } finally {
      fetched.mockRestore();
    }
  });
});
