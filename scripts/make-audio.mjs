/**
 * Turn a transcript text file into a recording, so the audio path can be
 * tested with your own consultation rather than only with the one in the repo.
 *
 * The sample recording in public/samples was made with this, from the sample
 * transcript sitting next to it. That is the point of shipping the script:
 * the recording is not an opaque binary you have to trust, it is derived from
 * a text file you can read, and you can regenerate it after changing a word.
 *
 *   node scripts/make-audio.mjs public/samples/04-knee-osteoarthritis.txt
 *   node scripts/make-audio.mjs my-case.txt my-case.wav
 *
 * macOS only - it uses `say` and `afconvert`, which ship with the system. On
 * Linux or Windows, record a voice memo on a phone instead; the app accepts
 * whatever a phone produces. Nothing about the app needs this script.
 *
 * Synthetic speech is not real speech. It is clean, evenly paced and has no
 * crosstalk, so a transcript made this way is an easier case than a real OPD.
 * It is honest enough to prove the pipeline - chunking, ordering, gaps, the
 * length cap - and dishonest about accuracy. Treat a clean result from it as
 * the ceiling, not the expectation.
 */

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";

const RATE = 16_000;

/** Devanagari needs the Hindi voice; `say` reads it as noise in any other. */
const DEVANAGARI = /[\u0900-\u097F]/;

/**
 * Gaps, in seconds, between turns. Real consultations have silence in them -
 * examination, writing, a report being found - and the chunker cuts at the
 * quietest point it can find, so a file with no pauses in it would not
 * exercise the thing worth exercising.
 */
const GAP_MIN = 0.5;
const GAP_MAX = 1.4;

/** Deterministic, so the same transcript always makes the same recording. */
function* randoms(seed) {
  let state = seed;
  for (;;) {
    state = (state * 1664525 + 1013904223) % 4294967296;
    yield state / 4294967296;
  }
}

/**
 * Drop the speaker label. Nobody says "doctor:" out loud, and leaving it in
 * puts a word into the transcript that was never spoken in the room - which
 * is the one thing this whole project is against.
 */
function spoken(line) {
  const colon = line.indexOf(":");
  const label = colon === -1 ? "" : line.slice(0, colon);
  const isLabel = colon !== -1 && colon <= 24 && !/[.?!।]/.test(label);
  const text = isLabel ? line.slice(colon + 1) : line;
  // Stage directions in brackets are for the reader, not the microphone.
  return { label: isLabel ? label.trim() : "", text: text.replace(/\([^)]*\)/g, " ").trim() };
}

function wav(samples, rate) {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + samples.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(samples.length, 40);
  return Buffer.concat([header, samples]);
}

const source = process.argv[2];
if (!source) {
  console.error("usage: node scripts/make-audio.mjs <transcript.txt> [out.m4a|out.wav]");
  process.exit(2);
}
const out = process.argv[3] ?? source.replace(/\.txt$/, "") + ".m4a";

const turns = readFileSync(source, "utf8")
  .split("\n")
  .map(spoken)
  .filter((turn) => turn.text.length > 0);

if (turns.length === 0) {
  console.error(`${source}: nothing to say`);
  process.exit(1);
}

const work = mkdtempSync(join(tmpdir(), "shorthand-audio-"));
const gaps = randoms(7);
const pieces = [];
let speech = 0;
let silence = 0;

try {
  turns.forEach((turn, index) => {
    const aiff = join(work, `${index}.aiff`);
    const part = join(work, `${index}.wav`);
    // Two speakers, one Hindi voice on this machine, so they are told apart by
    // pace rather than by timbre. It is a weak distinction, and the scribe
    // does not depend on one: there is no diarisation in this project.
    const doctor = /डॉक्टर|doctor|dr/i.test(turn.label);
    execFileSync("say", [
      "-v",
      DEVANAGARI.test(turn.text) ? "Lekha" : "Rishi",
      "-r",
      doctor ? "180" : "162",
      "-o",
      aiff,
      turn.text,
    ]);
    execFileSync("afconvert", ["-f", "WAVE", "-d", `LEI16@${RATE}`, "-c", "1", aiff, part]);

    const body = readFileSync(part).subarray(44);
    speech += body.length / 2 / RATE;
    pieces.push(body);

    if (index !== turns.length - 1) {
      const seconds = GAP_MIN + gaps.next().value * (GAP_MAX - GAP_MIN);
      silence += seconds;
      pieces.push(Buffer.alloc(Math.round(RATE * seconds) * 2));
    }
  });

  const samples = Buffer.concat(pieces);
  const seconds = samples.length / 2 / RATE;
  const wavPath = extname(out) === ".wav" ? out : join(work, "out.wav");
  writeFileSync(wavPath, wav(samples, RATE));

  if (wavPath !== out) {
    // 48 kbps mono AAC: about what a phone voice memo is, and small enough to
    // live in a git repository.
    execFileSync("afconvert", ["-f", "m4af", "-d", "aac", "-b", "48000", "-c", "1", wavPath, out]);
  }

  const pieceCount = Math.max(1, Math.ceil(seconds / 26));
  console.log(
    `${out}\n` +
      `  ${turns.length} turns, ${seconds.toFixed(1)}s ` +
      `(${speech.toFixed(1)}s speech, ${silence.toFixed(1)}s silence)\n` +
      `  about ${pieceCount} piece${pieceCount === 1 ? "" : "s"} to transcribe`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
