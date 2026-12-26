/**
 * Shrink a photograph in the browser before it is sent.
 *
 * Two reasons, and the first is a hard limit rather than a preference: the
 * hosting platform refuses a request body over 4.5 MB, and a photograph from
 * a modern phone is routinely larger than that on its own. Sending the
 * original would fail for a doctor holding a perfectly good picture of a
 * strip, with an error from the platform that explains nothing.
 *
 * The second is that it is simply faster, over a clinic's connection, and
 * 1,600 pixels on the long edge is far more than OCR needs to read print on a
 * medicine strip.
 *
 * EXIF orientation is left alone deliberately. `createImageBitmap` applies it
 * for us here, and Document AI auto-orients server-side as well, so a photo
 * taken sideways reads the right way up without this file knowing anything
 * about EXIF.
 */

const MAX_EDGE = 1600;
const QUALITY = 0.82;

export interface Shrunk {
  file: File;
  /** For telling the doctor the picture was shrunk, not silently swapped. */
  originalBytes: number;
}

export async function downscale(file: File): Promise<Shrunk> {
  // A browser without these simply sends the original and lets the server
  // decide; a working path that is occasionally larger beats a broken one.
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") {
    return { file, originalBytes: file.size };
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return { file, originalBytes: file.size };
  }

  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    return { file, originalBytes: file.size };
  }
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
  // A re-encode that gained bytes is not worth having.
  if (blob.size >= file.size) return { file, originalBytes: file.size };

  const renamed = file.name.replace(/\.[^.]+$/, "") || "photograph";
  return {
    file: new File([blob], `${renamed}.jpg`, { type: "image/jpeg" }),
    originalBytes: file.size,
  };
}
