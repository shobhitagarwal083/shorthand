import { describe, expect, it } from "vitest";
import { POST } from "./route";

const post = (body: unknown) =>
  POST(
    new Request("http://localhost/api/scribe", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.random()}` },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

const read = async (response: Response) => ({
  status: response.status,
  message: ((await response.json()) as { error?: { message?: string } }).error?.message,
});

describe("POST /api/scribe", () => {
  it("rejects a request with no transcript field", async () => {
    expect(await read(await post({}))).toEqual({ status: 400, message: "No transcript was sent." });
  });

  it("rejects a transcript that is not a string", async () => {
    expect((await read(await post({ transcript: 42 }))).status).toBe(400);
  });

  it("rejects a body that is not JSON", async () => {
    expect((await read(await post("not json at all"))).status).toBe(400);
  });

  it("says the transcript is empty, not that the server is misconfigured", async () => {
    // These tests run with no SARVAM_API_KEY. If the client were constructed
    // before the input were checked, a caller who sent nothing would be told
    // the scribe is misconfigured and would go looking in the wrong place.
    expect(await read(await post({ transcript: "   \n  " }))).toEqual({
      status: 400,
      message: "There is no transcript to write a note from.",
    });
  });

  it("refuses an over-long transcript before reaching the model", async () => {
    const { status, message } = await read(await post({ transcript: "अ".repeat(12_001) }));
    expect(status).toBe(400);
    expect(message).toContain("split the consultation");
  });

  it("never leaks the provider's own error text to the caller", async () => {
    // With no key configured this reaches the ModelError path.
    const { status, message } = await read(await post({ transcript: "डॉक्टर: बुखार?" }));
    expect(status).toBe(500);
    expect(message).toBe("The scribe is not configured correctly. Nothing was written.");
    expect(message).not.toContain("SARVAM_API_KEY");
  });
});
