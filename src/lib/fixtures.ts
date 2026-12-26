/**
 * A worked example, used to build the renderer before any model is wired up,
 * and later as one of the sample consultations.
 *
 * The transcript is synthetic. No real patient data is used anywhere in this
 * project. It is written the way Saaras v4 returns `codemix` output: English in
 * Latin script, Indic in native script, in the same sentence.
 *
 * Note what this case demonstrates on purpose:
 *   - the mother answers for the child, so "the patient" is never the speaker
 *   - the doctor states ORS with no dose and no duration, which must surface
 *     as absent rather than be quietly completed
 *   - examination findings are spoken here; in real clinics they usually are
 *     not, which is why the examination form exists
 */

import {
  type Evidence,
  type Note,
  type ScribeResult,
  type Span,
  notStated,
  stated,
} from "./types";
import { deriveFlags } from "./scribe/flags";

export const PAEDIATRIC_FEVER_TRANSCRIPT = `डॉक्टर: हाँ बताइए, क्या दिक्कत है?
माँ: सर, इसको दो दिन से बुखार है। रात को ज़्यादा हो जाता है।
डॉक्टर: कितना गया था? Thermometer लगाया?
माँ: हाँ सर, 101 तक गया था कल रात।
डॉक्टर: खांसी, cold कुछ?
माँ: हल्की dry cough है सर। Sardi नहीं है।
डॉक्टर: उल्टी, loose motion?
माँ: नहीं सर।
डॉक्टर: खाना खा रहा है?
माँ: कम खा रहा है सर, पानी पी रहा है।
डॉक्टर: कोई दवा दी थी?
माँ: Crocin syrup दिया था कल, आधा चम्मच।
डॉक्टर: ठीक है, देखता हूँ। Chest clear है, throat थोड़ा red है। Ears normal, कोई rash नहीं।
डॉक्टर: Viral fever लग रहा है। Syrup Calpol, 5 ml, दिन में तीन बार, तीन दिन के लिए। और ORS दीजिए।
डॉक्टर: पानी ज़्यादा पिलाइए। अगर बुखार 102 से ऊपर जाए या तीन दिन में कम ना हो तो तुरंत दिखाइए।`;

const CONSULT_ID = "ev-consult";

/**
 * Locate a quote inside a piece of evidence.
 *
 * Throws rather than returning a best guess. A citation that silently points at
 * the wrong characters is worse than no citation, because the doctor will click
 * it once, find it wrong, and stop trusting every other line on the screen.
 */
export function locate(haystack: string, needle: string, evidenceId: string): Span {
  const start = haystack.indexOf(needle);
  if (start === -1) {
    throw new Error(`citation not found in ${evidenceId}: ${JSON.stringify(needle)}`);
  }
  if (haystack.indexOf(needle, start + 1) !== -1) {
    throw new Error(`citation is ambiguous in ${evidenceId}: ${JSON.stringify(needle)}`);
  }
  return { evidenceId, start, end: start + needle.length };
}

const cite = (...quotes: string[]): Span[] =>
  quotes.map((q) => locate(PAEDIATRIC_FEVER_TRANSCRIPT, q, CONSULT_ID));

export const paediatricFeverEvidence: Evidence[] = [
  {
    id: CONSULT_ID,
    kind: "transcript",
    label: "Consultation",
    text: PAEDIATRIC_FEVER_TRANSCRIPT,
  },
];

export const paediatricFeverNote: Note = {
  complaints: [
    { id: "c1", text: "Fever ×2d, worse at night", provenance: cite("इसको दो दिन से बुखार है", "रात को ज़्यादा हो जाता है") },
    { id: "c2", text: "Dry cough, mild", provenance: cite("हल्की dry cough है सर") },
  ],
  history: [
    { id: "h1", text: "Tmax 101°F last night, home thermometer", provenance: cite("101 तक गया था कल रात") },
    { id: "h2", text: "No coryza", provenance: cite("Sardi नहीं है") },
    { id: "h3", text: "No vomiting, no loose motions", provenance: cite("उल्टी, loose motion?", "नहीं सर।") },
    { id: "h4", text: "Appetite ↓, oral fluids maintained", provenance: cite("कम खा रहा है सर, पानी पी रहा है") },
    { id: "h5", text: "Syr. Crocin ½ tsp yesterday", provenance: cite("Crocin syrup दिया था कल, आधा चम्मच") },
  ],
  examination: [
    { id: "e1", text: "Chest clear", provenance: cite("Chest clear है") },
    { id: "e2", text: "Throat mildly injected", provenance: cite("throat थोड़ा red है") },
    { id: "e3", text: "Ears normal", provenance: cite("Ears normal") },
    { id: "e4", text: "No rash", provenance: cite("कोई rash नहीं") },
  ],
  diagnosis: [
    { id: "d1", text: "Viral fever", provenance: cite("Viral fever लग रहा है") },
  ],
  rx: [
    {
      id: "rx1",
      name: stated("Syr. Calpol"),
      strength: stated("5 ml"),
      frequency: stated("TDS"),
      duration: stated("3 days"),
      route: stated("oral"),
      provenance: cite("Syrup Calpol, 5 ml, दिन में तीन बार, तीन दिन के लिए"),
    },
    {
      // The doctor said the name and nothing else. The note says exactly that.
      id: "rx2",
      name: stated("ORS"),
      strength: notStated,
      frequency: notStated,
      duration: notStated,
      route: stated("oral"),
      provenance: cite("और ORS दीजिए"),
    },
  ],
  advice: [
    { id: "a1", text: "Increase oral fluids", provenance: cite("पानी ज़्यादा पिलाइए") },
  ],
  followUp: stated("Review if T >102°F or no improvement in 3 days"),
};

export const paediatricFeverResult: ScribeResult = {
  note: paediatricFeverNote,
  // Derived, not hand-written. A fixture carrying its own copy of the flags
  // would keep passing after the real rule stopped producing them.
  flags: deriveFlags(paediatricFeverNote),
  metrics: {
    generationMs: 0,
    noteChars: 0,
    handwrittenChars: 0,
  },
  evidence: paediatricFeverEvidence,
};
