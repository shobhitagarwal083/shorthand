/**
 * Turning the model's quotes into character offsets we can stand behind.
 *
 * The model is asked for the text it is citing, never for offsets, and this
 * file finds those characters in the transcript itself. Correct offsets are
 * then a property of string search rather than of the model's arithmetic.
 *
 * Three tiers, in order, because a model that is quoting faithfully still
 * normalises whitespace and occasionally re-capitalises an English word inside
 * Devanagari text:
 *
 *   1. exact            - the quote appears character for character
 *   2. whitespace-loose - after collapsing runs of spaces and newlines
 *   3. case-loose       - as above, ignoring case (Devanagari is unaffected)
 *
 * Anything that still does not appear is reported as not found, and the line it
 * belonged to is shown to the doctor marked as unsourced. It is never dropped
 * and never given a best-guess span: a citation pointing at the wrong
 * characters is worse than none, because the doctor clicks it once, finds it
 * wrong, and stops trusting every other line on the screen.
 */

import type { Span } from "../types";

export interface QuoteResolution {
  quote: string;
  spans: Span[];
  /** True when the quote appears more than once; every occurrence is marked. */
  ambiguous: boolean;
  /** False when it only matched after loosening. Worth knowing, not alarming. */
  exact: boolean;
}

export interface ResolvedQuotes {
  spans: Span[];
  /** Quotes that appear nowhere in the evidence. These make a line unsourced. */
  unresolved: string[];
  resolutions: QuoteResolution[];
}

const ZERO_WIDTH = /[\u200B-\u200D\uFEFF]/;

/**
 * Collapse a string for loose matching, keeping a map back to the original.
 * `map[i]` is the index in the source of the character that produced
 * normalised character `i`.
 */
function normalise(source: string, foldCase: boolean): { text: string; map: number[] } {
  const out: string[] = [];
  const map: number[] = [];
  let inWhitespace = false;

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    if (ZERO_WIDTH.test(char)) continue;

    if (/\s/.test(char)) {
      // A run of whitespace becomes one space, anchored at its first character.
      if (!inWhitespace) {
        out.push(" ");
        map.push(i);
        inWhitespace = true;
      }
      continue;
    }
    inWhitespace = false;
    out.push(foldCase ? char.toLowerCase() : char);
    map.push(i);
  }
  return { text: out.join(""), map };
}

const allIndexesOf = (haystack: string, needle: string): number[] => {
  const found: number[] = [];
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at === -1) return found;
    found.push(at);
    from = at + 1; // +1, not +needle.length: overlapping occurrences still count
  }
};

/**
 * Find one quote in one piece of evidence.
 *
 * Every occurrence is returned, not the first. When a quote genuinely appears
 * twice there is no honest way to say which one the line came from, and
 * highlighting both shows the doctor the truth - the phrase recurs - instead of
 * picking one and being wrong half the time.
 */
export function resolveQuote(
  haystack: string,
  rawQuote: string,
  evidenceId: string,
): QuoteResolution | null {
  const quote = rawQuote.trim();
  if (quote.length === 0) return null;

  const exact = allIndexesOf(haystack, quote);
  if (exact.length > 0) {
    return {
      quote,
      spans: exact.map((start) => ({ evidenceId, start, end: start + quote.length })),
      ambiguous: exact.length > 1,
      exact: true,
    };
  }

  for (const foldCase of [false, true]) {
    const hay = normalise(haystack, foldCase);
    const needle = normalise(quote, foldCase);
    if (needle.text.length === 0) continue;

    const hits = allIndexesOf(hay.text, needle.text);
    if (hits.length === 0) continue;

    return {
      quote,
      spans: hits.map((at) => ({
        evidenceId,
        start: hay.map[at],
        // The last matched character, mapped back, plus itself.
        end: hay.map[at + needle.text.length - 1] + 1,
      })),
      ambiguous: hits.length > 1,
      exact: false,
    };
  }

  return null;
}

/** Resolve every quote on one line. */
export function resolveQuotes(
  haystack: string,
  quotes: string[],
  evidenceId: string,
): ResolvedQuotes {
  const resolutions: QuoteResolution[] = [];
  const unresolved: string[] = [];

  for (const quote of quotes) {
    const resolution = resolveQuote(haystack, quote, evidenceId);
    if (resolution) resolutions.push(resolution);
    else if (quote.trim().length > 0) unresolved.push(quote.trim());
  }

  return {
    spans: resolutions.flatMap((r) => r.spans),
    unresolved,
    resolutions,
  };
}

/**
 * Find one quote across every piece of evidence there is.
 *
 * The rule is the same one that governs a single source, applied one level
 * up: report every place the words actually occur. If "500" is printed on the
 * strip and also spoken in the room, both are highlighted, because both are
 * true and picking one would be a guess dressed up as a citation.
 *
 * Exact matches shut out loose ones. A quote found character-for-character on
 * the strip and only approximately in the transcript came from the strip, and
 * mixing the two would add a highlight that is merely nearby.
 */
export function resolveAcross(
  sources: Array<{ id: string; text: string }>,
  rawQuote: string,
): QuoteResolution | null {
  const found = sources
    .map((source) => resolveQuote(source.text, rawQuote, source.id))
    .filter((hit): hit is QuoteResolution => hit !== null);
  if (found.length === 0) return null;

  const exact = found.filter((hit) => hit.exact);
  const kept = exact.length > 0 ? exact : found;
  const spans = kept.flatMap((hit) => hit.spans);

  return {
    quote: kept[0].quote,
    spans,
    ambiguous: spans.length > 1,
    exact: kept[0].exact,
  };
}

/** Resolve every quote on one line, against every piece of evidence. */
export function resolveQuotesAcross(
  sources: Array<{ id: string; text: string }>,
  quotes: string[],
): ResolvedQuotes {
  const resolutions: QuoteResolution[] = [];
  const unresolved: string[] = [];

  for (const quote of quotes) {
    const resolution = resolveAcross(sources, quote);
    if (resolution) resolutions.push(resolution);
    else if (quote.trim().length > 0) unresolved.push(quote.trim());
  }

  return {
    spans: resolutions.flatMap((r) => r.spans),
    resolutions,
    unresolved,
  };
}
