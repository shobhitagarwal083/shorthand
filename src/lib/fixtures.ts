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
  absentField,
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
  // Nobody mentioned an allergy, so this is empty. It is deliberately not
  // "NKDA": an empty section means nobody asked, and writing no-known-allergy
  // when nobody asked puts a clearance in the record that no one gave.
  allergies: [],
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
      // Every field cites the words that state it, not the prescription as a
      // whole. That is what lets a doctor check the dose without re-reading
      // the sentence, and what makes a dose nobody spoke detectable.
      id: "rx1",
      name: { value: stated("Syr. Calpol"), provenance: cite("Syrup Calpol") },
      strength: { value: stated("5 ml"), provenance: cite("5 ml") },
      frequency: { value: stated("TDS"), provenance: cite("दिन में तीन बार") },
      duration: { value: stated("3 days"), provenance: cite("तीन दिन के लिए") },
      // "Syrup" is what states the route. A syrup is given by mouth, and the
      // word that says so is cited rather than the fact being assumed.
      route: { value: stated("oral"), provenance: cite("Syrup") },
      provenance: cite("Syrup Calpol, 5 ml, दिन में तीन बार, तीन दिन के लिए"),
    },
    {
      // The doctor said the name and nothing else. The note says exactly that.
      id: "rx2",
      name: { value: stated("ORS"), provenance: cite("ORS") },
      strength: absentField(),
      frequency: absentField(),
      duration: absentField(),
      route: { value: stated("oral"), provenance: cite("ORS") },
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
  flags: deriveFlags(paediatricFeverNote, paediatricFeverEvidence),
  metrics: {
    generationMs: 0,
    noteChars: 0,
    handwrittenChars: 0,
  },
  evidence: paediatricFeverEvidence,
};
