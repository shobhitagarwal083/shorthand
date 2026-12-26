/**
 * Putting text on the clipboard, including where the modern way is refused.
 *
 * `navigator.clipboard` is unavailable over plain http and can be refused by
 * permission policy. The fallback is deprecated and still works everywhere,
 * which for a doctor trying to get a note into an EMR is the only property
 * that matters.
 */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Fall through to the old way rather than leaving a button that does
    // nothing and says nothing.
  }

  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.className = "fixed -top-96 left-0 opacity-0";
  document.body.append(field);
  field.select();
  try {
    document.execCommand("copy");
  } finally {
    field.remove();
  }
}
