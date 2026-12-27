# Shorthand

An OPD scribe for Indian outpatient clinics.

A consultation in a busy Indian OPD runs two to six minutes, and a good part of
that goes into writing. This is a documentation tool built for that constraint —
and, more particularly, built against the known reasons scribes get abandoned.

**Live: https://shorthand-delta.vercel.app** — three worked consultations are on
the page when it opens, and they cost nothing to look at.

**[ASSUMPTIONS.md](ASSUMPTIONS.md) is the one to read.** What was assumed, what
was deliberately not built, what is wrong with it, and the adversarial testing.

**[PLAN.md](PLAN.md) is the design document.** It carries the research the
build rests on, the thesis, the scope, and what is deliberately not being built.

## The short version

A deployment study across two Indian tertiary hospitals (arXiv:2612.13360 — 134
physicians, 8,818 consultations, 18 weeks) found that of 15 physicians
interviewed at the end, 3 were still using the ambient scribe, 5 had narrowed
it, and 7 had stopped. The reasons were specific: correction took longer than
typing, the note came back as prose when doctors write in points, and most of a
consultation — the examination, the medicine strip in the patient's hand, the
printed report — is never audible at all.

So the thing to optimise is not note quality. It is **correction cost**, and the
design target is a test this can fail:

> The note must be faster to read than it would have been to write.

Four commitments follow, and none of them is negotiable:

| | |
|---|---|
| **Point form, never prose** | `Fever ×2d, dry cough, no SOB` — not a sentence |
| **Evidence from the whole room** | transcript, a recording, photographs of strips and reports, and a form for silent examination findings |
| **Provenance on every line** | click any line, see the exact characters it came from |
| **"Not stated" is a value** | a drug named without a dose renders as named-without-a-dose, never completed |

## Running it

```bash
pnpm install
pnpm dev     # http://localhost:3000
pnpm test    # the tests assert; they do not print
pnpm build
```

## Stack

Next.js 16 (App Router), TypeScript, Tailwind, deployed on Vercel. The models
are Sarvam's throughout — Saaras v4 for code-mixed speech, Vision for strips and
reports, and `sarvam-105b` for generation — chosen because published audits
show general ASR fails on exactly the Hinglish and vernacular speech this has to
handle. Generation sits behind one model-client interface so the provider can be
swapped.

## On data

No real patient data is used anywhere in this project. Every transcript in the
repository is synthetic. Nothing a user types into the hosted app is stored:
there is no database and no persistence of any kind, which is a decision on
principle rather than a shortcut for time.

What a transcript *does* reach, and what Sarvam retains, is set out in
[ASSUMPTIONS.md §6](ASSUMPTIONS.md) — including that uploaded images are kept by
Sarvam for about eight days, which is why a real patient's strip should not go
through this deployment, and that for audio there is no published retention
figure at all. **Do not upload a recording of a real consultation.**

## Inputs

Paste a transcript, or upload a recording and it will be transcribed into the
same box. The ordering is deliberate: a recording is cut up in the browser,
transcribed a piece at a time, and dropped into an **editable** field for the
doctor to read before any note is written from it. [ASSUMPTIONS.md
§3a](ASSUMPTIONS.md) has the reason, which is the most interesting thing in this
project — a single misheard letter in a drug name silences a safety rail, and
the transcript is the only place it can be caught.
