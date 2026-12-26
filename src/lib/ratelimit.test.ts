import { describe, expect, it } from "vitest";
import { callerKey, createRateLimiter } from "./ratelimit";

const limiter = (now: () => number) =>
  createRateLimiter({ limit: 3, windowMs: 60_000, clock: now });

describe("createRateLimiter", () => {
  it("allows up to the limit and then refuses", () => {
    const rl = limiter(() => 0);
    expect([rl.check("a"), rl.check("a"), rl.check("a")].every((v) => v.allowed)).toBe(true);
    expect(rl.check("a").allowed).toBe(false);
  });

  it("counts each address separately", () => {
    const rl = limiter(() => 0);
    rl.check("a");
    rl.check("a");
    rl.check("a");
    expect(rl.check("a").allowed).toBe(false);
    expect(rl.check("b").allowed).toBe(true);
  });

  it("lets the address back in once the window has passed", () => {
    let now = 0;
    const rl = limiter(() => now);
    rl.check("a");
    rl.check("a");
    rl.check("a");
    expect(rl.check("a").allowed).toBe(false);

    now = 60_001;
    expect(rl.check("a").allowed).toBe(true);
  });

  it("says how long to wait, and never says zero while refusing", () => {
    let now = 0;
    const rl = limiter(() => now);
    rl.check("a");
    now = 30_000;
    rl.check("a");
    rl.check("a");

    const verdict = rl.check("a");
    expect(verdict.allowed).toBe(false);
    expect(verdict.retryAfterSeconds).toBe(30);
  });
});

describe("callerKey", () => {
  it("takes the client from the front of x-forwarded-for", () => {
    expect(callerKey(new Headers({ "x-forwarded-for": "203.0.113.4, 10.0.0.1" }))).toBe("203.0.113.4");
  });

  it("falls back to x-real-ip, then to a single shared bucket", () => {
    expect(callerKey(new Headers({ "x-real-ip": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(callerKey(new Headers())).toBe("unknown");
  });
});
