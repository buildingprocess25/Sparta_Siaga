export const INSPECTION_CAPTION_MAX = 120;

/**
 * Caption typed for the n-th uploaded inspection photo. The form sends one JSON array in file
 * order; blanks and non-strings give undefined, so the PDF falls back to its numbered label.
 */
export function inspectionPhotoCaption(captions: unknown, index: number): string | undefined {
  if (!Array.isArray(captions)) return undefined;
  const raw = captions[index];
  if (typeof raw !== "string") return undefined;
  const text = raw.replace(/\s+/g, " ").trim().slice(0, INSPECTION_CAPTION_MAX);
  return text || undefined;
}
