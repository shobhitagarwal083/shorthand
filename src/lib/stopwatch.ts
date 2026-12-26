/**
 * Accumulated elapsed time, for measuring how long correction takes.
 *
 * It lives outside any component for two reasons. The honest one is that a
 * clock is state, and state that survives re-renders belongs in a ref rather
 * than in the render path. The practical one is that the React Compiler is
 * right to object to `Date.now()` in a component body - it cannot tell that
 * the call only ever happens in an event handler, and arguing with that rule
 * is worse than keeping the clock where it belongs.
 *
 * The clock is injectable so the tests do not sleep.
 */
export interface Stopwatch {
  start(): void;
  /** Stops if running and returns the accumulated total, in milliseconds. */
  stop(): number;
  reset(): number;
  readonly running: boolean;
}

export function createStopwatch(now: () => number = Date.now): Stopwatch {
  let startedAt: number | null = null;
  let total = 0;

  return {
    start() {
      // Starting an already-running watch would silently discard the run in
      // progress, so the existing run is banked first.
      if (startedAt !== null) total += now() - startedAt;
      startedAt = now();
    },
    stop() {
      if (startedAt !== null) {
        total += now() - startedAt;
        startedAt = null;
      }
      return total;
    },
    reset() {
      startedAt = null;
      total = 0;
      return 0;
    },
    get running() {
      return startedAt !== null;
    },
  };
}
