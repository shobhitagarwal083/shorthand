# Shorthand — build plan

An OPD scribe for Indian outpatient clinics.

Written before any code. The point of writing it first is that the hard part of
this problem is deciding what *not* to build, and that decision is easier to
make honestly before you have sunk a day into something.

---

## 1. The problem, as given

> In a busy Indian OPD, a doctor may get only a few minutes with each patient,
> and a good part of that goes into writing. Build a doctor scribe that a doctor
> would want to keep using after the first day.

Deliberately open. Who it is for, what it does, what it must never get wrong,
what to include and leave out are all our call.

## 2. What the evidence says

Three findings shaped everything below.

**Consultations are short.** High-load Indian government super-speciality OPDs
run around two minutes per patient at 200+ patients a day. A Kolkata tertiary
hospital measured a mean consultation of 6.5 minutes against a mean wait of 99
minutes. Whatever we build has to fit inside single-digit minutes.

**Scribes get abandoned, and we know why.** *Ambient Scribing as a Contrast
Agent for Clinical Documentation* (arXiv:2612.13360, AIG Hospitals, submitted
8 December 2026) deployed an 11-language ambient scribe across two Indian
tertiary hospitals: 134 physicians, 8,818 consultations, 18 weeks. Of 15
physicians interviewed at the end, **3 were still using it, 5 had narrowed it,
7 had stopped.**

The authors' own summary of why: correction taking longer than typing, history
coming back missed or altered, and the generated note taking longer to produce
than working in the record directly. Individual physicians reported 3–5 minutes
of typing against 7–10 minutes of editing; another, 5 minutes without the system
against 15–20 with it.

Three mechanisms behind that, all of which we design against:

1. **It produced prose.** Physicians write in points and had no time to read a
   long note. One said the system was converting their language into its own.
   Another switched to dictation after the note came back as a wall of text.
2. **It made doctors perform for the microphone.** Physicians narrated
   examination findings aloud while examining, announced section names because
   continuous speech gave unreliable boundaries, and read prescriptions out
   until one stopped at around ten drugs because saying each aloud was no longer
   practical. One dictated the whole encounter in front of the patient. One
   avoided it with certain patients — in his words, a question of fairness.
3. **Most of a consultation is not audible.** The examination happens in
   silence. Previous medicines are on a strip in the patient's hand; the paper
   notes patients rarely could name them. Results arrive on printed paper. Codes
   exist in no conversation at all.

The authors' design recommendations we are directly implementing:

- **D1** — take in information from sources other than the conversation,
  explicitly naming photographs of medicine strips and printed reports.
- **D2** — keep visible where each statement came from and how it was
  transformed.
- **D5** — count the work the scribe *adds*.

**Code-mixing is where ASR breaks.** An audit across Kannada, Hindi and Indian
English (arXiv:2512.10967) found systems that handle Indian English well fail on
code-mixed and vernacular speech. HealthPlix, an Indian EMR used by thousands of
doctors, selected Sarvam specifically for prescription accuracy and
code-switching.

## 3. Thesis

> A scribe fails because it produces more text than the doctor would have
> written, in language that isn't theirs, from only the part of the consultation
> that happened to be audible — and then hands back the checking and the coding.

So the thing to optimise is not note quality. It is **correction cost**.

The design target, stated as a test we can fail:

> **The note must be faster to read than it would have been to write.**

## 4. What we are building

One screen. Inputs on the left, the note assembling on the right.

**Inputs, all feeding one evidence pool:**

| Path | Priority | Why |
|---|---|---|
| Paste a transcript | critical | How evaluators will actually test it |
| Photo of a medicine strip or lab report | high | Design rec D1; no shipped scribe does this |
| Examination quick-form | high | Exams are silent; forcing speech is the failure |
| Upload audio | stretch | |
| Record in browser | stretch | |

**Output:** point form, never prose. `Fever ×2d, dry cough, no SOB` — not a
sentence. Sections: Complaints, History, Examination, Diagnosis, Rx, Advice,
Follow-up.

**Provenance on every line (D2).** A marker per line showing its source —
transcript, image, or form. Click it and the source highlights.

**"Not stated" is a first-class value.** Each drug field — name, strength,
frequency, duration — can independently read *not stated*, and says so loudly.
The model never fills a gap it was not given.

**Safety rails, deliberately narrow.** Never invent a drug, dose, unit or
frequency. Flag an allergy stated in the same consult against anything
prescribed. Flag any drug missing a dose or a duration.

**A work-added meter (D5).** Seconds to generate, seconds to read, against
estimated handwriting time — shown honestly, including when the scribe cost the
doctor time on that consult. Nobody measures this. The paper says they should.

## 5. What we are deliberately not building

Auth. Patient records. Any persistence at all. EMR or ABDM integration.
ICD/formulary/order coding. Multi-user. A mobile app. Fine-tuning. Speaker
diarization.

Each of these is defensible to skip in a two-day prototype, and the brief says
what to leave out is our call. Persistence is skipped on principle rather than
for time: nothing a doctor says to this prototype is stored anywhere.

## 6. Stack

Entirely on Indian models, which is an argument rather than a convenience: the
published audits say general ASR fails on exactly the speech this product has to
handle.

| Layer | Choice |
|---|---|
| App | Next.js 14 App Router, TypeScript, Tailwind |
| Hosting | Vercel |
| Speech → text | Sarvam **Saaras v4** (`saaras:v4`), `codemix` mode |
| Strip & report OCR | Sarvam **Vision** (`sarvam-vision-v1`) Document AI — Parse and schema Extract |
| Generation | Sarvam **105B** (`sarvam-105b`), 128K context |

Generation sits behind a single model-client interface so the provider can be
swapped if structured output proves unreliable.

**Known API edges, recorded so we do not rediscover them at 2 a.m.:**

- STT REST caps at 30 seconds; longer audio goes through the batch endpoint.
- Document AI rejects `Bearer` auth. Use the `api-subscription-key` header
  everywhere.
- The vision model id is `sarvam-vision-v1`; `sarvam-vision` returns 400.
- `402` means credits are exhausted and must not be retried. Distinct from `429`
  and `503`.

## 7. Phases

Each phase ends in a state that could be shipped.

| # | Phase | Ends with |
|---|---|---|
| 0 | Plan, scaffold, deploy an empty app | **A live public URL** |
| 1 | Data model + note renderer against fixtures | The UI is real |
| 2 | Generation from a pasted transcript, with provenance | A grounded note |
| 3 | Safety rails, "not stated", flag panel | It refuses to invent |
| 4 | Image path — strip and report into the pool | The differentiator |
| 5 | Examination quick-form | Silent findings captured |
| 6 | Work-added meter, copy and print | Usable |
| 7 | Three sample consultations, empty and error states | Demo-proof |
| 8 | Assumptions document, adversarial testing | Submittable |
| 9 | Buffer. Audio only if genuinely ahead | |

**Cut lines, decided now rather than at 2 a.m.:** behind at phase 4, drop the
examination form. Behind at phase 6, drop the meter. Never cut the deploy, the
paste path, provenance, or the safety rails — those four are the submission.

## 8. Risks

**A public URL holding an API key.** Keys stay server-side; nothing is ever
prefixed `NEXT_PUBLIC_`. Per-IP rate limiting and a hard token cap per request
land in phase 2, not later.

**Quota exhaustion during evaluation.** The three sample consultations ship as
cached static output. Clicking a sample costs nothing and cannot fail. Only an
evaluator's own pasted text reaches the API.

**Deploying late.** Phase 0 exists entirely to prevent discovering a hosting
problem on Sunday night.

## 9. Testing it honestly

The brief says it will be tested with their own examples. Before submission it
gets run against: an empty transcript, a transcript with no clinical content, a
consultation in pure Hindi, one in pure English, one where the doctor never
states a dose, one where the patient contradicts themselves, and one where an
allergy conflicts with a prescription. Each should degrade visibly rather than
invent.
