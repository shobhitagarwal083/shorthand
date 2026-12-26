/**
 * The work this scribe adds, counted.
 *
 * This exists because of recommendation D5 of the AIG deployment study: count
 * the work the scribe *adds*, not the work it claims to save. That distinction
 * is the whole design of this file. In that deployment, physicians reported
 * 3-5 minutes of typing against 7-10 minutes of editing - the system was a net
 * loss and nothing in it said so. A meter that can only report a saving is not
 * a meter, it is an advertisement, so this one is built to be able to come out
 * negative and to say so plainly when it does.
 *
 * ## The arithmetic
 *
 *   added  = waiting + reading + checking + editing
 *   saved  = writing - added            (negative means it cost more)
 *
 * ## What is measured and what is assumed
 *
 * Exactly one term is measured: `waiting`, the milliseconds the model actually
 * took. Everything else is an estimate built from a rate, and the rates are
 * assumptions about an average doctor rather than facts about the one reading
 * the screen. They are named constants here, stated on the panel, and written
 * down in ASSUMPTIONS.md, because a number whose derivation is hidden gets
 * believed, and this one should not be believed that far.
 *
 * ## Why the baseline is generous to the scribe, on purpose
 *
 * `writing` assumes the doctor would have written by hand every line the
 * scribe produced. In reality a doctor under time pressure writes less - they
 * drop the negatives, they skip the advice line, they abbreviate harder. So
 * the saving reported here is an **upper bound**, and the honest reading of a
 * small positive number is "about break-even". Tilting the estimate towards
 * the scribe and still letting it go negative is the conservative way round.
 */

import type { Flag, Metrics } from "./types";

/**
 * ~150 characters a minute: fast, abbreviated, barely-legible clinical
 * scribble, at the top of the range research gives for adult handwriting
 * (roughly 68-150 characters a minute depending on care taken).
 *
 * The first draft of this file used 1.7 - sustained *prose copying* - and the
 * tests here caught what that did: at that rate no note could ever come out
 * as a loss, however slow and however flagged. A meter that cannot report a
 * loss is the thing D5 warns against, so the rate is set where a doctor in a
 * hurry actually writes.
 */
const HANDWRITING_CHARS_PER_SECOND = 2.5;

/**
 * Reading to *verify* is slower than reading to absorb. Silent prose reading
 * is around 240 words a minute; a note being checked line by line against
 * what was said is nothing like that, so this is set at roughly a third.
 */
const CHECK_READING_CHARS_PER_SECOND = 7;

/**
 * A flag costs a decision, not a glance: find the line, click it, read the
 * evidence, decide. A danger flag costs more because it is the kind that
 * changes what the doctor does rather than what they write.
 */
const SECONDS_PER_DANGER_FLAG = 15;
const SECONDS_PER_WARNING_FLAG = 6;

export interface Workload {
  /** Measured: how long the model took. */
  waitingSeconds: number;
  /**
   * Measured: how long the doctor actually spent correcting it.
   *
   * This is the number the AIG study is really about - correction time was
   * what sank that deployment - and it is the one term here that is a
   * stopwatch rather than a rate. It is counted from the moment an editor
   * opens to the moment it closes.
   */
  editingSeconds: number;
  /** Estimated: reading the note closely enough to sign it. */
  readingSeconds: number;
  /** Estimated: resolving what the scribe flagged. */
  checkingSeconds: number;
  /** waiting + reading + checking. The quantity D5 asks for. */
  addedSeconds: number;
  /** Estimated: writing the same content by hand. An upper bound - see above. */
  writingSeconds: number;
  /** writing - added. Negative when the scribe cost more than it saved. */
  savedSeconds: number;
  /** True when this note cost the doctor more than writing it would have. */
  net: "saved" | "lost" | "level";
}

export function workload(metrics: Metrics, flags: Flag[], editingMs = 0): Workload {
  const waitingSeconds = metrics.generationMs / 1000;
  const editingSeconds = editingMs / 1000;
  const readingSeconds = metrics.noteChars / CHECK_READING_CHARS_PER_SECOND;

  const checkingSeconds = flags.reduce(
    (total, flag) =>
      total + (flag.severity === "danger" ? SECONDS_PER_DANGER_FLAG : SECONDS_PER_WARNING_FLAG),
    0,
  );

  const addedSeconds = waitingSeconds + readingSeconds + checkingSeconds + editingSeconds;
  const writingSeconds = metrics.handwrittenChars / HANDWRITING_CHARS_PER_SECOND;
  const savedSeconds = writingSeconds - addedSeconds;

  return {
    waitingSeconds,
    editingSeconds,
    readingSeconds,
    checkingSeconds,
    addedSeconds,
    writingSeconds,
    savedSeconds,
    // Anything inside ten seconds either way is noise at this precision, and
    // calling it a win would be the kind of rounding that loses trust.
    net: Math.abs(savedSeconds) < 10 ? "level" : savedSeconds > 0 ? "saved" : "lost",
  };
}

/** Whole seconds up to a minute, then minutes and seconds. */
export function duration(seconds: number): string {
  const whole = Math.round(Math.abs(seconds));
  if (whole < 60) return `${whole}s`;
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

export const RATES = {
  handwritingCharsPerSecond: HANDWRITING_CHARS_PER_SECOND,
  readingCharsPerSecond: CHECK_READING_CHARS_PER_SECOND,
  secondsPerDangerFlag: SECONDS_PER_DANGER_FLAG,
  secondsPerWarningFlag: SECONDS_PER_WARNING_FLAG,
} as const;
