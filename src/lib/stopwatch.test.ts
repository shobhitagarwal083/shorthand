import { describe, expect, it } from "vitest";
import { createStopwatch } from "./stopwatch";

const clockFrom = (times: number[]) => {
  let at = 0;
  return () => times[Math.min(at++, times.length - 1)];
};

describe("createStopwatch", () => {
  it("accumulates across several runs", () => {
    // Two separate corrections should add up, not replace each other.
    const watch = createStopwatch(clockFrom([0, 5_000, 10_000, 12_500]));
    watch.start();
    expect(watch.stop()).toBe(5_000);
    watch.start();
    expect(watch.stop()).toBe(7_500);
  });

  it("banks the run in progress when started again without stopping", () => {
    const watch = createStopwatch(clockFrom([0, 4_000, 4_000, 9_000]));
    watch.start();
    watch.start();
    expect(watch.stop()).toBe(9_000);
  });

  it("stopping twice does not count the time again", () => {
    const watch = createStopwatch(clockFrom([0, 3_000, 99_000]));
    watch.start();
    expect(watch.stop()).toBe(3_000);
    expect(watch.stop()).toBe(3_000);
  });

  it("reports whether it is running", () => {
    const watch = createStopwatch(clockFrom([0, 1_000]));
    expect(watch.running).toBe(false);
    watch.start();
    expect(watch.running).toBe(true);
    watch.stop();
    expect(watch.running).toBe(false);
  });

  it("resets to nothing for a new consultation", () => {
    const watch = createStopwatch(clockFrom([0, 8_000]));
    watch.start();
    watch.stop();
    expect(watch.reset()).toBe(0);
    expect(watch.running).toBe(false);
  });
});
