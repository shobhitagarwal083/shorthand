/**
 * Checking a prescription against an allergy the patient just stated.
 *
 * The reason this needs a table rather than a string comparison is the whole
 * difficulty of the problem: a patient says "penicillin se allergy hai" and
 * the doctor writes "Augmentin". Those two strings share nothing. Neither do
 * "sulfa" and "Septran", or "painkiller" and "Combiflam". A scribe that
 * compares names catches none of the cases that matter and gives a doctor the
 * false comfort of a check that ran.
 *
 * So drugs are resolved to a class, allergies are resolved to a class, and the
 * conflict is between classes.
 *
 * ## What this table is, and is not
 *
 * It is the brands actually written in Indian outpatient clinics, by brand
 * name, because that is what a doctor says out loud. It is not a formulary,
 * it is not complete, and it never will be from inside a prototype. It knows
 * roughly seventy names against a market with thousands.
 *
 * **A flag here means look. The absence of a flag means nothing at all.** That
 * asymmetry is stated in the UI and in the assumptions document rather than
 * left for a doctor to infer, because a safety check that is quietly partial
 * is more dangerous than no check: it invites exactly the trust it cannot
 * carry. Nothing in this app is the prescribing authority, and the doctor
 * reading it already knows their patient's allergies better than any table.
 */

export interface DrugClass {
  id: string;
  /**
   * How the flag names it, article included, so it reads inside a sentence:
   * "Tab Augmentin 625 is a penicillin, and this consultation states ...".
   */
  label: string;
  /** Generic and brand names, lowercase. Matched as whole words. */
  members: string[];
  /** How a patient or doctor might name the allergy itself. */
  allergenWords: string[];
}

export const DRUG_CLASSES: DrugClass[] = [
  {
    id: "penicillin",
    label: "a penicillin",
    members: [
      "penicillin", "amoxicillin", "amoxycillin", "amox", "mox", "novamox", "augmentin",
      "clavam", "moxikind", "moxclav", "ampicillin", "ampoxin", "ampoxe", "cloxacillin",
      "piperacillin", "pipzo", "zosyn", "amoxyclav", "clavulanate",
    ],
    allergenWords: ["penicillin", "pencillin", "penicilin", "amoxicillin", "augmentin", "mox"],
  },
  {
    id: "cephalosporin",
    label: "a cephalosporin",
    members: [
      "cephalexin", "cefalexin", "sporidex", "cefadroxil", "cephadroxil", "droxyl",
      "cefixime", "zifi", "taxim", "taxim-o", "cefspan", "cefuroxime", "ceftum", "zinacef",
      "ceftriaxone", "monocef", "cefpodoxime", "cepodem", "cefoperazone", "magnex",
    ],
    allergenWords: ["cephalosporin", "cefixime", "ceftriaxone", "cephalexin", "taxim"],
  },
  {
    id: "sulfonamide",
    label: "a sulfa drug",
    members: [
      "sulfamethoxazole", "cotrimoxazole", "co-trimoxazole", "trimethoprim", "septran",
      "bactrim", "ciplin", "sulfadiazine", "sulphamethoxazole",
    ],
    allergenWords: ["sulfa", "sulpha", "sulfonamide", "septran", "bactrim", "cotrimoxazole"],
  },
  {
    id: "nsaid",
    label: "an NSAID",
    members: [
      "ibuprofen", "brufen", "combiflam", "diclofenac", "voveran", "dynapar", "aceclofenac",
      "zerodol", "hifenac", "naproxen", "naprosyn", "nimesulide", "nise", "nimulid",
      "ketorolac", "ketanov", "etoricoxib", "etoshine", "nucoxia", "aspirin", "disprin",
      "ecosprin", "indomethacin", "piroxicam", "mefenamic", "meftal",
    ],
    allergenWords: [
      "nsaid", "nsaids", "ibuprofen", "brufen", "combiflam", "diclofenac", "aspirin",
      "painkiller", "painkillers", "pain killer", "dard ki dawa", "nimesulide",
    ],
  },
  {
    id: "macrolide",
    label: "a macrolide",
    members: [
      "azithromycin", "azithral", "azee", "zithromax", "erythromycin", "erythrocin",
      "clarithromycin", "claribid", "roxithromycin", "roxid",
    ],
    allergenWords: ["macrolide", "azithromycin", "azithral", "erythromycin"],
  },
  {
    id: "quinolone",
    label: "a quinolone",
    members: [
      "ciprofloxacin", "cifran", "ciplox", "ofloxacin", "oflox", "zanocin", "levofloxacin",
      "levoflox", "norfloxacin", "norflox", "moxifloxacin", "moxicip",
    ],
    allergenWords: ["quinolone", "fluoroquinolone", "ciprofloxacin", "cifran", "ofloxacin"],
  },
  {
    id: "paracetamol",
    label: "paracetamol",
    members: ["paracetamol", "acetaminophen", "crocin", "calpol", "dolo", "pcm", "pyrigesic", "metacin"],
    allergenWords: ["paracetamol", "crocin", "dolo", "calpol", "acetaminophen"],
  },
];

/**
 * Penicillin and cephalosporin cross-reactivity is real but uncommon, so it is
 * reported as something to consider rather than as a conflict. Calling it a
 * conflict would be wrong often enough to teach a doctor to dismiss it, and
 * these flags only work while they are still being read.
 */
export const CROSS_REACTIONS: Array<{ allergy: string; drug: string; because: string }> = [
  {
    allergy: "penicillin",
    drug: "cephalosporin",
    because: "cephalosporins cross-react with penicillin in a small share of patients",
  },
  {
    allergy: "cephalosporin",
    drug: "penicillin",
    because: "penicillins cross-react with cephalosporins in a small share of patients",
  },
];

/** Whole-word search, so "mox" does not match "moxifloxacin". */
const mentions = (haystack: string, needle: string): boolean => {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`, "i").test(haystack);
};

/** Every class a piece of text names, by member name. */
export const classesForDrug = (name: string): DrugClass[] =>
  DRUG_CLASSES.filter((group) => group.members.some((member) => mentions(name, member)));

/** Every class an allergy statement names, by allergen word or member name. */
export const classesForAllergy = (text: string): DrugClass[] =>
  DRUG_CLASSES.filter(
    (group) =>
      group.allergenWords.some((word) => mentions(text, word)) ||
      group.members.some((member) => mentions(text, member)),
  );

export interface AllergyConflict {
  kind: "conflict" | "cross-reaction";
  allergy: string;
  drugClass: string;
  because?: string;
}

/**
 * What a stated allergy says about one prescribed drug.
 *
 * Returns the worst finding only. A drug that is both a direct conflict and a
 * cross-reaction is simply a conflict, and saying both would be two flags
 * describing one thing.
 */
export function conflictsFor(drugName: string, allergyText: string): AllergyConflict | null {
  const drugClasses = classesForDrug(drugName);
  const allergyClasses = classesForAllergy(allergyText);
  if (drugClasses.length === 0 || allergyClasses.length === 0) return null;

  for (const drugClass of drugClasses) {
    if (allergyClasses.some((a) => a.id === drugClass.id)) {
      return { kind: "conflict", allergy: allergyText, drugClass: drugClass.label };
    }
  }

  for (const drugClass of drugClasses) {
    for (const allergyClass of allergyClasses) {
      const cross = CROSS_REACTIONS.find(
        (c) => c.allergy === allergyClass.id && c.drug === drugClass.id,
      );
      if (cross) {
        return {
          kind: "cross-reaction",
          allergy: allergyText,
          drugClass: drugClass.label,
          because: cross.because,
        };
      }
    }
  }
  return null;
}
