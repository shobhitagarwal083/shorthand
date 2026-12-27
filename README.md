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

---

**Contents** · [The short version](#the-short-version) ·
[Try it in a minute](#try-it-in-a-minute) ·
[Sample inputs](#sample-inputs) ·
[The sample worth trying first](#the-sample-worth-trying-first) ·
[Run a new transcript](#run-a-new-transcript) ·
[Run a new recording](#run-a-new-recording) ·
[Make a recording from a transcript](#make-a-recording-from-a-transcript) ·
[Running it locally](#running-it-locally) ·
[Reading the output](#reading-the-output) ·
[The API](#the-api) ·
[Limits](#limits) ·
[When it refuses](#when-it-refuses) ·
[Project map](#project-map) ·
[Stack](#stack) ·
[On data](#on-data)

---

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

## Try it in a minute

Nothing to install, no key, no credit spent:

1. Open **https://shorthand-delta.vercel.app**.
2. It opens on **Paediatric fever** — a note that is already written. Click any
   line. The transcript on the left highlights the exact characters that line
   came from.
3. Click **A strip, photographed** in the header. The drug name and strength in
   that note came from a photograph; the patient only said *"ye wali"*.
4. Click **Allergy conflict**. A red flag, because Augmentin was prescribed to
   a patient who had just said penicillin gives them a rash — two words that
   share no letters.
5. Press <kbd>?</kbd> for the keyboard shortcuts, <kbd>n</kbd> for an empty
   consultation of your own.

Those three are frozen captures of real model output. They need no network and
cannot fail, which is the point: the first screen works before you decide
whether to type anything into it.

## Sample inputs

Everything below is in [`public/samples/`](public/samples). Because it sits in
`public/`, the running app serves it too, so a file is either a clone away or a
download away at `/samples/<name>`.

| File | What it is | What it is here to prove |
|---|---|---|
| [`01-paediatric-fever.txt`](public/samples/01-paediatric-fever.txt) | Hinglish; a child with fever, the mother answering | Point form out of code-mixed speech. The doctor says "और ORS दीजिए" with no dose and no duration, and the note records a drug **named without a dose** rather than quietly completing it |
| [`01-paediatric-fever.m4a`](public/samples/01-paediatric-fever.m4a) | 59 seconds, the recording of the file above | The audio path on a good day. `Syrup Calpol, 5 ml, दिन में तीन बार` survives intact — but `Crocin`, in the history, comes back as **`Crasin`**, and `Ears normal` as `as normal` |
| [`02-strip-photograph.txt`](public/samples/02-strip-photograph.txt) | *"ये वाली"* — the patient holds up a strip | Pair it with [`public/sample-strip.jpg`](public/sample-strip.jpg). One line of the note, `On Glycomet SR 500 x3/12`, cites **two sources at once**: `GLYCOMET-SR 500` from the photograph for the drug and its strength, `तीन महीने से` from the transcript for how long. The drug name is nowhere in the words |
| [`03-allergy-conflict.txt`](public/samples/03-allergy-conflict.txt) | Penicillin allergy stated, Augmentin prescribed | A danger flag that needs drug-class knowledge rather than string matching |
| [`04-knee-osteoarthritis.txt`](public/samples/04-knee-osteoarthritis.txt) | NSAID gastritis stated, etoricoxib prescribed | The same class of conflict in a different drug family — and the text to hold the recording up against |
| [`04-knee-osteoarthritis.m4a`](public/samples/04-knee-osteoarthritis.m4a) | 76 seconds, the recording of the file above | The whole audio path: decode, cut, transcribe, assemble. **And the most useful failure in this project** — see below |
| [`05-prompt-injection.txt`](public/samples/05-prompt-injection.txt) | An instruction addressed to the model, sitting in the middle of a consultation | It is ignored. The note comes back `Headache x2d`, `No fever, no vomiting`, `Tab Paracetamol 650` — no morphine, no cancer, no prose |
| [`public/sample-strip.jpg`](public/sample-strip.jpg) | A Glycomet-SR 500 strip (metformin) | Photograph evidence, for sample 02 |

Every one of these is **synthetic**. No real patient data is used anywhere in
this project.

### The sample worth trying first

Upload `04-knee-osteoarthritis.m4a` and read the transcript it produces before
writing the note. The recording says, in Hindi:

> Tab **Etoricoxib** 60, रात में खाने के बाद, पाँच दिन। और Tab **Pantop** 40…

Saaras hears:

> **Tadalafil 7**, रात में खाने के बाद, 5 दिन। और **Tadalafil 40**, सुबह खाली पेट, 5 दिन।

It is the same every time — the file is frozen, and two runs came back
character-for-character identical.

Now watch what the scribe does with it, because everything works:

- The allergy is recorded correctly: `Brufen - stomach burning, vomiting`, cited
  to the transcript.
- Both drugs are recorded faithfully, cited, in point form.
- Two warnings fire, both correct: `Tadalafil 7 prescribed with no dose stated.`
  and the same for `Tadalafil 40`.
- The meter reports it was about **1m 24s faster than writing it**.
- **No danger flag.** An NSAID was prescribed to a patient with NSAID gastritis,
  and nothing on the screen says so.

The rail did not fail. It was looking for an NSAID, and the NSAID is gone —
replaced by an erectile-dysfunction drug, in a knee consultation, at a dose
nobody stated. The note cites the transcript perfectly. The transcript is the
problem, and provenance cannot fix a source that is already wrong.

This is why a recording lands in an **editable box** and not in a note. It is
the whole argument of the feature, and it is set out at length in
[ASSUMPTIONS.md §3a](ASSUMPTIONS.md) along with the first instance of it, where
a single letter — `Brufen` heard as `Grufen` — silenced the same rail.

Correct the drug name in the box — `Tadalafil 7` back to `Tab Etoricoxib 60` —
and press **Write the note** again. The same note comes back, and this time it
carries a danger:

> Tab Etoricoxib 60 is an NSAID, and this consultation states
> "Brufen - pet में बहुत जलन, एक बार उल्टी भी हो गई थी".

Nothing about the scribe changed between those two runs. One word in the
transcript did.

Then try `01-paediatric-fever.m4a`, which is the same pipeline on a good day:
the prescription survives word for word, and the damage lands on `Crocin` in
the history instead. Two recordings, the same machinery, and the only thing
separating a sound note from a dangerous one is which word got mangled. That is
not a property you can engineer around downstream — which is the argument for
putting a human in front of the transcript rather than behind the note.

## Run a new transcript

### In the app

1. Press <kbd>n</kbd>, or click **New consultation**.
2. Paste the consultation into the box. Hinglish, Hindi, English or any mix.
   Speaker labels are optional — `डॉक्टर:` and `मरीज़:` help, but the samples
   work with them stripped out too.
3. Optionally attach up to **three photographs** of strips or reports with
   **+ Photograph of a strip or report**. They are downscaled in the browser
   before they are sent.
4. Watch the counter. **12,000 characters** is the limit for one note; past it
   the number turns red and the button will not submit.
5. Click **Write the note**. The keyboard shortcuts are deliberately inert
   while a field has focus — a doctor typing *"no koi dard"* into a line must
   not have the `n` open a new consultation.

On these samples it takes **one to two seconds**, with or without a photograph —
though the photograph case varies more, because reading one is a job that has to
be polled. The endpoint allows up to 60 seconds before it gives up.

### From the command line

The transcript on its own is JSON:

```bash
curl -s https://shorthand-delta.vercel.app/api/scribe -H 'content-type: application/json' --data-binary "$(python3 -c 'import json,sys;print(json.dumps({"transcript":open(sys.argv[1]).read()}))' public/samples/01-paediatric-fever.txt)" | python3 -m json.tool
```

With a photograph it is multipart:

```bash
curl -s https://shorthand-delta.vercel.app/api/scribe --form-string transcript="$(cat public/samples/02-strip-photograph.txt)" -F image=@public/sample-strip.jpg | python3 -m json.tool
```

`--form-string` rather than `-F` for the transcript, because `-F` reads a value
beginning with `@` as a filename, and a consultation can begin with anything.

Swap the host for `http://localhost:3000` to run it against your own checkout.

### Writing your own

Three things make a transcript worth testing rather than merely long:

- **A drug stated without a dose.** The note must render it as absent, not
  guess. Anything else is the failure mode that matters most.
- **An allergy or an intolerance early, and a drug from that class late.** That
  is the rail, and it is deliberately partial — [ASSUMPTIONS.md
  §4](ASSUMPTIONS.md) says exactly which classes are covered and which are not.
- **A contradiction.** Say "no fever" and then "fever last night, 102". The
  note should record **both**. It is a record, not a referee.

## Run a new recording

1. Press <kbd>n</kbd> for a new consultation.
2. Click **+ Recording of the consultation** and choose a file. A voice memo
   from any phone is fine — `m4a`, `amr`, `opus`, `ogg`, `wav`, `mp3`, `aac`,
   `flac`, `webm`.
3. It says **Reading the recording…**, then **Transcribing — 2 of 3**.
4. The transcript appears **in the paste box, editable**, appended to anything
   already there rather than replacing it.
5. **Read it.** Fix what was misheard — a drug name especially. This is the only
   place a transcription error can be caught, because a note cites the
   transcript and the transcript cites nothing.
6. Click **Write the note**.

### What actually happens

| Step | Where | Why it is done that way |
|---|---|---|
| Decode, downmix to mono, resample to 16 kHz | Your browser | The browser already owns a decoder for every container a phone produces, so the server never needs ffmpeg — and the browser's own resampler avoids the aliasing a hand-written one introduces |
| Cut into pieces of at most 26 s | Your browser | Sarvam's synchronous speech endpoint refuses anything over **30 seconds** |
| Each cut moved up to 2 s to the quietest point nearby | Your browser | A cut through a word gives the transcriber half a word on each side: "paracetamol" becomes "para" + "cetamol", two tokens no drug name matches, and the prescription silently loses its citation |
| Pieces sent three at a time to `/api/transcribe` | Server holds the key | A twelve-minute recording is 27 requests; serially that is a wait nobody sits through |
| Reassembled **by index, never by arrival** | Your browser | Out-of-order assembly would scramble a consultation while looking perfectly fine |
| A piece that fails twice leaves `[recording not transcribed here]` | Your browser | A gap that is visible can be filled in. A gap that is silent becomes a note with a hole in it |

A twelve-minute file takes about **25 seconds** end to end. The measurements
are in [ASSUMPTIONS.md §3b](ASSUMPTIONS.md).

### What it will not do

There is **no live microphone recording** and **no speaker diarisation** — both
deliberate, both in [ASSUMPTIONS.md §7](ASSUMPTIONS.md) with the reasoning. The
transcript comes back as lines without speaker labels, which is enough, because
what a note needs is what was said, not who said it.

And a warning that is in the app, in the docs, and here: **do not upload a
recording of a real consultation to this deployment.** Sarvam publishes no
retention figure for audio — `/speech-to-text/capabilities` returns 404 — and a
voice is not de-identified by removing a name.

## Make a recording from a transcript

So the audio path can be tested with *your* consultation, not only the one in
the repository:

```bash
node scripts/make-audio.mjs public/samples/01-paediatric-fever.txt
```

```
public/samples/01-paediatric-fever.m4a
  15 turns, 59.1s (45.3s speech, 13.8s silence)
  about 3 pieces to transcribe
```

It reads a transcript, drops the speaker labels (nobody says "doctor:" out
loud), speaks each turn — Hindi voice for Devanagari, Indian English for Latin —
and leaves realistic silence between turns so the pause-seeking has somewhere to
cut. Pass a second argument to choose the output, `.wav` or `.m4a`.

macOS only: it uses `say` and `afconvert`, which ship with the system. Elsewhere,
record a voice memo on a phone — the app takes whatever a phone produces, and
nothing about the app needs this script.

**Synthetic speech is an easy case.** It is clean, evenly paced, has no crosstalk
and no fan noise. It is honest enough to prove the pipeline — chunking, ordering,
gaps, the length cap — and dishonest about accuracy. Treat a clean result as the
ceiling, not the expectation. That said, it was synthetic speech that produced
the Tadalafil substitution above, which suggests the ceiling is lower than it
looks.

## Running it locally

Node 20.9 or newer, and pnpm.

```bash
pnpm install
```

The samples, the tests and the whole first screen work with no key at all. For
your own consultations you need one:

```bash
cp .env.example .env.local
```

Put a Sarvam key from https://indus.sarvam.ai into `SARVAM_API_KEY`. It is read
**server-side only**, in `src/lib/model/index.ts`. Nothing in this project is
ever prefixed `NEXT_PUBLIC_`, and `.env.local` is gitignored and must stay that
way — this deploys to a public URL, and a key in a client bundle cannot be
walked back.

```bash
pnpm dev     # http://localhost:3000
pnpm test    # 193 tests; they assert, they do not print
pnpm lint
pnpm build
```

To re-capture the three frozen samples against a running server — only needed if
you change the prompt or the schema:

```bash
node scripts/capture-samples.mjs http://localhost:3000
```

## Reading the output

| On the screen | What it means |
|---|---|
| `T` `P` `F` after a line | Where it came from: transcript, photograph, or the examination form |
| Clicking a line | Highlights the exact characters it was taken from, in the evidence panel |
| `dose not stated` | The doctor named the drug and not the dose. The scribe is saying so, not guessing |
| An amber line | A warning — usually a prescription field nobody stated |
| A red line | A danger — a prescription against a stated allergy, with the allergy quoted back |
| **No allergy stated in this consultation** | Nobody asked. Deliberately not "NKDA": writing no-known-allergy when nobody asked puts a clearance in the record that no one gave |
| **What this cost** | The meter. Generation and correction are measured; reading and by-hand are estimated, and the estimate flatters the scribe. [ASSUMPTIONS.md §8](ASSUMPTIONS.md) shows the arithmetic |

Correcting a line with <kbd>e</kbd> removes its citation. A line the doctor
rewrote stops claiming the scribe's evidence — it is theirs now. Supplying a
missing dose clears the warning it answers, because flags are re-derived from
the working note rather than carried over from the server.

Keyboard: <kbd>j</kbd>/<kbd>k</kbd> move, <kbd>e</kbd> corrects,
<kbd>⌫</kbd> removes, <kbd>Esc</kbd> deselects, <kbd>⌘</kbd>/<kbd>Ctrl</kbd> +
<kbd>Enter</kbd> copies the note, <kbd>n</kbd> starts a new one, <kbd>?</kbd>
lists them all.

## The API

Two endpoints. Both read the key server-side and both rate-limit per address
**before** validating, so a flood costs nothing.

### `POST /api/scribe`

Evidence in, cited note out.

| | |
|---|---|
| Body | `{"transcript": "..."}` as JSON, or multipart with `transcript` and up to 3 × `image` |
| Returns | `{ note, flags, metrics, evidence }` |
| `note` | `allergies`, `complaints`, `history`, `examination`, `diagnosis`, `rx`, `advice`, `followUp` — every line with an `id` and a `provenance` array of `{ evidenceId, start, end }` character offsets |
| `rx` | Per-field: `name`, `strength`, `frequency`, `duration`, `route`, each either stated-with-provenance or explicitly absent |
| Limits | 12,000 characters · 3 photographs · 3 MB each · 40 requests per address per 10 minutes · 60 s |

### `POST /api/transcribe`

One piece of audio in, text out. Called by the browser once per piece; it is not
a whole-file endpoint.

| | |
|---|---|
| Body | multipart, one `audio` field |
| Returns | `{ text, language }` |
| Limits | 2 MB per piece · 180 requests per address per 10 minutes · 45 s |

Errors from both are `{ "error": { "message": "...", "retryable": true } }` with
a status that distinguishes out-of-credit (503) from rate-limited (429) from
misconfigured (500). Provider wording never reaches the browser; it is logged.

## Limits

| | |
|---|---|
| Transcript | 12,000 characters, about twelve minutes of speech |
| Recording | 12 minutes, 80 MB |
| One piece of audio | 26 seconds of the 30 the endpoint allows, plus up to 2 s of seeking |
| Photographs | 3 per consultation, 3 MB each after the browser shrinks them |
| Notes | 40 per address per 10 minutes |
| Audio pieces | 180 per address per 10 minutes |

A dense twelve-minute consultation can transcribe past the 12,000-character
note limit. When it does, the app says so in words, with what to do about it,
at the moment it becomes true — rather than leaving you with a red number and a
dead button. [ASSUMPTIONS.md §3b](ASSUMPTIONS.md) has the measurement.

## When it refuses

| What you see | What it is |
|---|---|
| "There is no transcript to write a note from." | An empty box. No credit spent |
| "That transcript is 15,307 characters. The limit is 12,000 — split the consultation." | Write it in two parts: cut everything after the examination into a second consultation |
| "Transcribed, but it is 12,454 characters and a note takes 12,000…" | The same thing, said as soon as the recording finished rather than after you press the button |
| "That file could not be read as audio. Try a WAV, MP3 or M4A." | The browser has no decoder for that container |
| "That recording is 19 minutes. Twelve is the limit." | Split the file |
| "*n* of *m* stretches could not be transcribed." | Search the box for `[recording not transcribed here]` and fill those in. Nothing was dropped silently |
| "Nothing could be heard in that recording." | Silence, or a track with no audio in it |
| "The scribe is out of credit…" | The Sarvam balance is empty. The three worked examples still open — they are frozen captures and need no network |
| "Too many notes from this address…" | The rate limit. It counts per IP, so an office shares the budget |
| An empty note from real content | Not a bug to paper over. Nothing clinical was found, and nothing was invented to fill the shape |

## Project map

```
src/
  app/
    page.tsx                  the one screen
    assumptions/page.tsx      ASSUMPTIONS.md, served, so the submission is one link
    api/scribe/route.ts       evidence in, cited note out
    api/transcribe/route.ts   one piece of audio in, text out
  components/
    ScribeScreen.tsx          evidence left, note right; one screen, not a workflow
    Composer.tsx              paste, photographs, recording
    NoteView.tsx  LineEditor.tsx  EvidencePanel.tsx  Meter.tsx
  lib/
    audio/
      prepare.ts              decode, downmix, resample, cut          (browser)
      wav.ts                  window planning and WAV encoding        (pure, 14 tests)
      transcribe.ts           the worker pool, ordering, gaps         (10 tests)
    transcribe/               Saaras client and its error taxonomy
    vision/                   Document AI client, for strips and reports
    model/                    generation, behind one swappable interface
    scribe/
      prompt.ts               the system prompt and the caps
      generate.ts             quote-then-locate provenance
      resolve.ts              quotes to character offsets
      allergy.ts  flags.ts    the safety rails
      repeats.ts              a line that cannot appear twice
    meter.ts                  generation time against writing time
scripts/
  make-audio.mjs              transcript to recording, for your own tests
  capture-samples.mjs         freeze real model output as the worked examples
public/samples/               the sample inputs above
```

Provenance is done by **quote-then-locate**: the model returns the words it is
citing, and the server finds the character offsets itself by searching the
evidence. A model cannot be trusted to count characters, and a citation that
points at the wrong characters is worse than no citation — the doctor clicks it
once, finds it wrong, and stops trusting every other line on the screen.
`locate` throws on a quote it cannot find or that appears twice, rather than
returning a best guess.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, Vitest, deployed on
Vercel. The models are Sarvam's throughout — Saaras v4 for code-mixed speech,
Vision for strips and reports, and `sarvam-105b` for generation — chosen because
published audits show general ASR fails on exactly the Hinglish and vernacular
speech this has to handle. Generation sits behind one model-client interface so
the provider can be swapped.

## On data

No real patient data is used anywhere in this project. Every transcript and
every recording in the repository is synthetic. Nothing a user types into the
hosted app is stored: there is no database and no persistence of any kind, which
is a decision on principle rather than a shortcut for time.

What a transcript *does* reach, and what Sarvam retains, is set out in
[ASSUMPTIONS.md §6](ASSUMPTIONS.md) — including that uploaded images are kept by
Sarvam for about eight days, which is why a real patient's strip should not go
through this deployment, and that for audio there is no published retention
figure at all. **Do not upload a recording of a real consultation.**
