"use client";

/**
 * The shortcut list, on "?".
 *
 * Someone doing this forty times a morning will learn the keys; everyone else
 * needs to be told once. Hence a panel that is discoverable and otherwise
 * completely out of the way.
 */

const KEYS: Array<[string, string]> = [
  ["j / ↓", "next line"],
  ["k / ↑", "previous line"],
  ["e", "correct the selected line"],
  ["⌫", "remove the selected line"],
  ["esc", "deselect, or abandon a correction"],
  ["⌘ / ctrl + ↵", "copy the note"],
  ["n", "new consultation"],
  ["?", "this list"],
];

export function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/30 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard shortcuts"
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-sm rounded-lg border border-zinc-200 bg-white p-4 shadow-lg"
      >
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
            Keyboard
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-[13px] text-zinc-500 hover:text-zinc-900"
          >
            esc
          </button>
        </div>
        <dl className="space-y-1.5">
          {KEYS.map(([key, what]) => (
            <div key={key} className="flex items-baseline gap-3">
              <dt className="w-28 shrink-0">
                <kbd className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700">
                  {key}
                </kbd>
              </dt>
              <dd className="text-[13px] text-zinc-600">{what}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
