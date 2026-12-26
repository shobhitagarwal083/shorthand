"use client";

/**
 * The right half of the screen: the note.
 *
 * Every decision in here is a reaction to a specific finding from the
 * deployment study in PLAN.md.
 *
 *   - Point form, never prose. Physicians in the study had no time to read a
 *     long note and said the system was converting their language into its own.
 *     Lines render as written: "Fever x2d, worse at night".
 *   - Each line is a control, not a paragraph. Clicking it shows its source.
 *   - A field nobody stated says so, in the place where a value would be. The
 *     study's abandonment cases turned on history coming back altered; the only
 *     defence is making a gap louder than a guess.
 */

import { useMemo, type ReactNode } from "react";
import { LineEditor } from "./LineEditor";
import { NoteActions } from "./NoteActions";
import { SECTION_LABELS, drugFields, fieldId, isEmptyNote, type SectionKey } from "@/lib/note";
import { DRUG_FIELDS, type Drug, Evidence, EvidenceKind, Flag, Note, NoteLine, Span } from "@/lib/types";

/** One letter per source, so provenance costs a line almost no width. */
const KIND_MARK: Record<EvidenceKind, { mark: string; title: string; className: string }> = {
  transcript: { mark: "T", title: "from the transcript", className: "bg-zinc-200 text-zinc-700" },
  image: { mark: "P", title: "from a photograph", className: "bg-sky-200 text-sky-900" },
  form: { mark: "F", title: "entered on the form", className: "bg-emerald-200 text-emerald-900" },
};

interface Props {
  note: Note;
  flags: Flag[];
  evidence: Evidence[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The line currently open for correction, if any. */
  editingId: string | null;
  onEditStart: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onEditCancel: () => void;
  onRemove: (id: string) => void;
  /** Rendered under the note, inside its scroll area. The meter. */
  children?: ReactNode;
}

export function NoteView({
  note,
  flags,
  evidence,
  selectedId,
  onSelect,
  editingId,
  onEditStart,
  onEdit,
  onEditCancel,
  onRemove,
  children,
}: Props) {
  const kindOf = useMemo(() => {
    const map = new Map<string, EvidenceKind>();
    for (const item of evidence) map.set(item.id, item.kind);
    return (span: Span) => map.get(span.evidenceId);
  }, [evidence]);

  const flagsFor = useMemo(() => {
    const map = new Map<string, Flag[]>();
    for (const flag of flags) {
      if (!flag.targetId) continue;
      map.set(flag.targetId, [...(map.get(flag.targetId) ?? []), flag]);
    }
    return map;
  }, [flags]);

  const row = (id: string) => ({
    selected: selectedId === id,
    flags: flagsFor.get(id) ?? [],
    onSelect: () => onSelect(selectedId === id ? null : id),
    editing: editingId === id,
    onEditStart: () => onEditStart(id),
    onEdit: (text: string) => onEdit(id, text),
    onEditCancel,
    onRemove: () => onRemove(id),
  });

  if (isEmptyNote(note)) {
    return (
      <section className="flex min-h-0 flex-col" aria-label="Note">
        <NoteHeader note={note} />
        <div className="flex flex-1 items-center justify-center px-6 py-10">
          <p className="max-w-xs text-center text-sm text-zinc-500">
            Nothing in this consultation could be turned into a note. Nothing has been invented to
            fill it.
          </p>
        </div>
      </section>
    );
  }

  const lineSections: SectionKey[] = ["complaints", "history", "examination", "diagnosis"];

  return (
    <section className="flex min-h-0 flex-col" aria-label="Note">
      <NoteHeader note={note} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="space-y-5">
          <Allergies lines={note.allergies} kindOf={kindOf} row={row} />

          {lineSections.map((section) => (
            <Section key={section} title={SECTION_LABELS[section]} lines={note[section] as NoteLine[]}>
              {(note[section] as NoteLine[]).map((line) => (
                <LineRow key={line.id} line={line} kindOf={kindOf} {...row(line.id)} />
              ))}
            </Section>
          ))}

          <Section title={SECTION_LABELS.rx} lines={note.rx}>
            {note.rx.map((drug) => (
              <DrugRow
                key={drug.id}
                drug={drug}
                kindOf={kindOf}
                selectedId={selectedId}
                flags={flagsFor.get(drug.id) ?? []}
                onSelect={onSelect}
                editingId={editingId}
                onEditStart={onEditStart}
                onEdit={onEdit}
                onEditCancel={onEditCancel}
                onRemove={onRemove}
              />
            ))}
          </Section>

          <Section title={SECTION_LABELS.advice} lines={note.advice}>
            {note.advice.map((line) => (
              <LineRow key={line.id} line={line} kindOf={kindOf} {...row(line.id)} />
            ))}
          </Section>

          <section>
            <SectionTitle>{SECTION_LABELS.followUp}</SectionTitle>
            {note.followUp.stated ? (
              <p className="px-2 py-1 text-[13.5px] text-zinc-900">{note.followUp.text}</p>
            ) : (
              <p className="px-2 py-1">
                <NotStated label="follow-up" />
              </p>
            )}
          </section>

          {/* The meter rides inside the scroll area, under the note it describes. */}
          {children}
        </div>
      </div>
    </section>
  );
}

/**
 * Allergies, first on the screen.
 *
 * An empty section says "no allergy stated in this consultation" and never
 * "NKDA". They are not the same claim: one reports what was said, the other
 * certifies that somebody asked and the answer was none. Only a doctor can
 * make the second one, and a scribe that quietly upgrades the first into the
 * second has put a clearance in the record that nobody gave.
 */
function Allergies({
  lines,
  kindOf,
  row,
}: {
  lines: NoteLine[];
  kindOf: (span: Span) => EvidenceKind | undefined;
  row: (id: string) => { selected: boolean; flags: Flag[]; onSelect: () => void };
}) {
  if (lines.length === 0) {
    return (
      <section>
        <SectionTitle>{SECTION_LABELS.allergies}</SectionTitle>
        <p className="px-2 py-1 text-[12px] text-zinc-500">
          No allergy stated in this consultation.
        </p>
      </section>
    );
  }

  return (
    <section className="rounded border border-red-300 bg-red-50/60">
      <h3 className="border-b border-red-200 px-2 pb-1 pt-1.5 text-[11px] font-semibold uppercase tracking-wider text-red-800">
        {SECTION_LABELS.allergies}
      </h3>
      <ul className="py-0.5">
        {lines.map((line) => (
          <li key={line.id}>
            <button
              type="button"
              onClick={row(line.id).onSelect}
              aria-pressed={row(line.id).selected}
              aria-label={`${line.text} — show source`}
              className={`flex w-full items-start gap-2 px-2 py-1 text-left text-[13.5px] font-medium leading-snug text-red-900 transition-colors ${
                row(line.id).selected ? "bg-red-100" : "hover:bg-red-100/60"
              }`}
            >
              <span>{line.text}</span>
              <Provenance provenance={line.provenance} kindOf={kindOf} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function NoteHeader({ note }: { note: Note }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1.5 border-b border-zinc-200 px-4 py-2.5">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Note</h2>
      <NoteActions note={note} />
      <p className="no-print flex items-center gap-2 text-[11px] text-zinc-500">
        <span>source</span>
        {(Object.keys(KIND_MARK) as EvidenceKind[]).map((kind) => (
          <span key={kind} className="flex items-center gap-1">
            <Mark kind={kind} />
            <span>{KIND_MARK[kind].title.replace(/^(from the|from a|entered on the) /, "")}</span>
          </span>
        ))}
      </p>
    </header>
  );
}

const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <h3 className="mb-1 border-b border-zinc-100 pb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
    {children}
  </h3>
);

/** A section with nothing in it is still printed, saying it is empty. */
function Section({
  title,
  lines,
  children,
}: {
  title: string;
  lines: unknown[];
  children: React.ReactNode;
}) {
  return (
    <section>
      <SectionTitle>{title}</SectionTitle>
      {lines.length === 0 ? (
        <p className="px-2 py-1">
          <NotStated label={title.toLowerCase()} />
        </p>
      ) : (
        <ul>{children}</ul>
      )}
    </section>
  );
}

interface DrugRowProps {
  drug: Drug;
  selectedId: string | null;
  flags: Flag[];
  onSelect: (id: string | null) => void;
  kindOf: (span: Span) => EvidenceKind | undefined;
  editingId: string | null;
  onEditStart: (id: string) => void;
  onEdit: (id: string, text: string) => void;
  onEditCancel: () => void;
  onRemove: (id: string) => void;
}

interface RowProps {
  selected: boolean;
  flags: Flag[];
  onSelect: () => void;
  kindOf: (span: Span) => EvidenceKind | undefined;
}

function LineRow({
  line,
  selected,
  flags,
  onSelect,
  kindOf,
  editing,
  onEditStart,
  onEdit,
  onEditCancel,
  onRemove,
}: RowProps & {
  line: NoteLine;
  editing: boolean;
  onEditStart: () => void;
  onEdit: (text: string) => void;
  onEditCancel: () => void;
  onRemove: () => void;
}) {
  return (
    <Row selected={selected} flags={flags}>
      {editing ? (
        <LineEditor
          initial={line.text}
          label={line.text}
          onSave={onEdit}
          onCancel={onEditCancel}
        />
      ) : (
        <>
          <button
            type="button"
            onClick={onSelect}
            onDoubleClick={onEditStart}
            aria-pressed={selected}
            aria-label={`${line.text} — show source`}
            className="min-w-0 flex-1 text-left text-[13.5px] leading-snug text-zinc-900"
          >
            {line.text}
          </button>
          <RowActions label={line.text} onEdit={onEditStart} onRemove={onRemove} />
          <Provenance provenance={line.provenance} kindOf={kindOf} edited={line.edited} />
        </>
      )}
    </Row>
  );
}

/**
 * A prescription row.
 *
 * Each field is its own control rather than text inside one big button,
 * because the question a doctor asks of a prescription is about one field at
 * a time: where did this *dose* come from. Clicking "5 ml" highlights the
 * words that said 5 ml, not the whole sentence the drug appeared in.
 */
function DrugRow({
  drug,
  selectedId,
  flags,
  onSelect,
  kindOf,
  editingId,
  onEditStart,
  onEdit,
  onEditCancel,
  onRemove,
}: DrugRowProps) {
  const rowId = drug.id;
  const name = drug.name.value;
  const label = name.stated ? name.text : "unnamed drug";

  /**
   * A prescription whose own citation did not resolve, but whose fields did,
   * is not unsourced - every value on it can be traced. Showing the red "?"
   * there put a no-source mark on a row with the dose, the frequency and the
   * duration each cited beneath it.
   */
  const rowProvenance =
    drug.provenance.length > 0
      ? drug.provenance
      : DRUG_FIELDS.flatMap((key) => drug[key].provenance);

  const anyFieldEdited = DRUG_FIELDS.some((key) => drug[key].edited);

  return (
    <li>
      <div
        className={`group border-l-2 px-2 py-1 transition-colors ${
          selectedId?.startsWith(rowId) ? "border-amber-400 bg-amber-50" : "border-transparent"
        }`}
      >
        <div className="flex items-start gap-2">
          {editingId === rowId ? (
            <LineEditor
              initial={name.stated ? name.text : ""}
              label="drug name"
              onSave={(text) => onEdit(rowId, text)}
              onCancel={onEditCancel}
            />
          ) : (
            <>
              <button
                type="button"
                onClick={() => onSelect(selectedId === rowId ? null : rowId)}
                onDoubleClick={() => onEditStart(rowId)}
                aria-pressed={selectedId === rowId}
                aria-label={`${label} — show source`}
                className="min-w-0 flex-1 text-left text-[13.5px] font-medium leading-snug text-zinc-900 hover:underline"
              >
                {name.stated ? name.text : <NotStated label="drug name" />}
              </button>
              <RowActions
                label={label}
                onEdit={() => onEditStart(rowId)}
                onRemove={() => onRemove(rowId)}
              />
              <Provenance
                provenance={rowProvenance}
                kindOf={kindOf}
                edited={drug.name.edited || (anyFieldEdited && rowProvenance.length === 0)}
              />
            </>
          )}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {drugFields(drug).map(({ key, label: fieldLabel, field }) => {
            const id = fieldId(rowId, key);

            if (editingId === id) {
              return (
                <span key={key} className="w-40">
                  <LineEditor
                    initial={field.value.stated ? field.value.text : ""}
                    label={fieldLabel}
                    onSave={(text) => onEdit(id, text)}
                    onCancel={onEditCancel}
                  />
                </span>
              );
            }

            // An absent value is still worth clicking: supplying the dose the
            // scribe could not find is the commonest correction there is.
            if (!field.value.stated) {
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onEditStart(id)}
                  aria-label={`Set the ${fieldLabel}`}
                  title={`Set the ${fieldLabel}`}
                  // Quiet by default. Amber on this screen means a flag, and
                  // a missing route on every syrup is not a flag - it is an
                  // invitation. The ones that matter are called out below the
                  // row in words.
                  className="rounded-[3px] border border-dashed border-zinc-300 px-1 py-px font-mono text-[11px] text-zinc-400 transition-colors hover:border-amber-400 hover:bg-amber-50 hover:text-amber-800"
                >
                  {fieldLabel} not stated
                </button>
              );
            }

            const unsupported = !field.edited && field.provenance.length === 0;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelect(selectedId === id ? null : id)}
                onDoubleClick={() => onEditStart(id)}
                aria-pressed={selectedId === id}
                aria-label={`${fieldLabel} ${field.value.text} — show source`}
                title={
                  field.edited
                    ? `your own ${fieldLabel} — double-click to change`
                    : unsupported
                      ? `nothing in the evidence states this ${fieldLabel}`
                      : `show the source for this ${fieldLabel} — double-click to correct`
                }
                className={`rounded-[3px] px-1 font-mono text-[12px] transition-colors ${
                  unsupported
                    ? "bg-red-100 text-red-800 ring-1 ring-red-300"
                    : field.edited
                      ? "bg-violet-100 text-violet-900"
                      : selectedId === id
                        ? "bg-amber-200 text-zinc-900"
                        : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {field.value.text}
                {unsupported ? <span aria-hidden> ?</span> : null}
              </button>
            );
          })}
        </div>
      </div>
      {flags.map((flag) => (
        <p
          key={flag.id}
          className={`ml-2 flex items-start gap-1.5 px-2 pb-1 text-[11.5px] ${
            flag.severity === "danger" ? "text-red-700" : "text-amber-700"
          }`}
        >
          <span aria-hidden>{flag.severity === "danger" ? "!" : "·"}</span>
          <span>{flag.message}</span>
        </p>
      ))}
    </li>
  );
}

function Row({
  selected,
  flags,
  children,
}: {
  selected: boolean;
  flags: Flag[];
  children: React.ReactNode;
}) {
  return (
    <li>
      <div
        className={`group flex items-start gap-2 border-l-2 px-2 py-1 transition-colors ${
          selected
            ? "border-amber-400 bg-amber-50"
            : "border-transparent hover:border-zinc-300 hover:bg-zinc-50"
        }`}
      >
        {children}
      </div>
      {flags.map((flag) => (
        <p
          key={flag.id}
          className={`ml-2 flex items-start gap-1.5 px-2 pb-1 text-[11.5px] ${
            flag.severity === "danger" ? "text-red-700" : "text-amber-700"
          }`}
        >
          <span aria-hidden>{flag.severity === "danger" ? "!" : "·"}</span>
          <span>{flag.message}</span>
        </p>
      ))}
    </li>
  );
}

/**
 * Correct and remove.
 *
 * Kept out of the way until wanted: a note covered in controls is harder to
 * read, and reading speed is the thing being protected here. They stay
 * reachable by keyboard at all times, which is what focus-within is for.
 *
 * They only hide from `lg` up, though. A touch screen has no hover, and a
 * control that appears on a gesture the device cannot make is not subtle, it
 * is missing - so on a phone they are simply there, just faint.
 */
function RowActions({
  label,
  onEdit,
  onRemove,
}: {
  label: string;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <span className="no-print flex shrink-0 items-center gap-0.5 opacity-50 transition-opacity focus-within:opacity-100 group-hover:opacity-100 lg:opacity-0">
      <button
        type="button"
        onClick={onEdit}
        aria-label={`Correct "${label}"`}
        title="Correct this (e)"
        className="rounded px-1 text-[11px] leading-5 text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900 focus-visible:opacity-100"
      >
        edit
      </button>
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove "${label}"`}
        title="Remove this"
        className="rounded px-1 text-[13px] leading-5 text-zinc-400 hover:bg-red-100 hover:text-red-700"
      >
        ×
      </button>
    </span>
  );
}

const Doctored = () => (
  <span
    title="your own words — the scribe is not claiming evidence for this"
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] bg-violet-200 font-mono text-[10px] font-semibold text-violet-900"
  >
    D
  </span>
);

const Mark = ({ kind }: { kind: EvidenceKind }) => (
  <span
    title={KIND_MARK[kind].title}
    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] font-mono text-[10px] font-semibold ${KIND_MARK[kind].className}`}
  >
    {KIND_MARK[kind].mark}
  </span>
);

/**
 * A line the model asserted with nothing behind it. This is the one case the
 * panel cannot explain, so it is marked in red rather than left looking like
 * the others.
 */
const Unsourced = () => (
  <span
    title="no source — this line is not supported by any evidence"
    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] bg-red-200 font-mono text-[10px] font-semibold text-red-900"
  >
    ?
  </span>
);

function Provenance({
  provenance,
  kindOf,
  edited,
}: {
  provenance: Span[];
  kindOf: (span: Span) => EvidenceKind | undefined;
  edited?: boolean;
}) {
  const kinds = [...new Set(provenance.map(kindOf).filter((k): k is EvidenceKind => Boolean(k)))];
  return (
    <span className="ml-auto flex shrink-0 items-center gap-1 pt-0.5">
      {edited ? (
        <Doctored />
      ) : kinds.length === 0 ? (
        <Unsourced />
      ) : (
        kinds.map((kind) => <Mark key={kind} kind={kind} />)
      )}
    </span>
  );
}

/** Absence, rendered where a value would have gone. */
/**
 * Nothing was said about this.
 *
 * Deliberately quiet, and deliberately not blank. An empty section would read
 * as "nothing wrong"; this reads as "nobody mentioned it", which is the true
 * statement. Where an absence is genuinely dangerous - a drug with no dose -
 * a flag says so underneath in words, in red.
 */
const NotStated = ({ label }: { label: string }) => (
  <span className="rounded-[3px] border border-dashed border-zinc-300 px-1 py-px font-mono text-[11px] text-zinc-400">
    {label} not stated
  </span>
);
