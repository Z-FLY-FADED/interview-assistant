import { normalizeOCRText } from "./ocr";

export interface CaptionLine {
  text: string;
  frame: string;
}

export function normalizeCaption(raw: string, fromImage: boolean) {
  const text = normalizeOCRText(raw.replace(/\s+/g, " "))
    .replace(/\s+([,.;:!?。，、])/g, "$1")
    .trim();
  // Small rendered glyphs can be split into radicals by the Windows OCR engine.
  return fromImage ? text.replace(/亻尔/g, "你") : text;
}

function captionCharacters(text: string) {
  return [...text.matchAll(/(?<=\d)[.,:](?=\d)|[^\s,.;:!?。，、；：！？…]/gu)];
}

function captionKey(text: string) {
  return captionCharacters(text).map(character => character[0].toLowerCase()).join("");
}

function isCaptionCorrection(before: string, after: string) {
  const shorter = Math.min(before.length, after.length);
  if (shorter < 10) return false;
  let start = 0;
  while (start < shorter && before[start] === after[start]) start++;
  let end = 0;
  while (end < shorter - start && before.at(-end - 1) === after.at(-end - 1)) end++;
  if (start < 4 || end < 3 || Math.max(before.length, after.length) - start - end > 3) return false;
  // Preserve changes in numerical questions as separate prompts.
  return !/\p{N}/u.test(before.slice(start, before.length - end) + after.slice(start, after.length - end));
}

export function mergeCaption(previous: CaptionLine | undefined, frame: string, recent: boolean) {
  const next = { text: frame, frame, update: false };
  if (!previous) return next;

  const before = captionKey(previous.frame);
  const after = captionKey(frame);
  const prefix = previous.text.endsWith(previous.frame)
    ? previous.text.slice(0, previous.text.length - previous.frame.length) : "";
  const update = (text: string) => ({ text, frame, update: true });
  const receivedQuestionMark = /[?？]$/.test(frame) && !/[?？]$/.test(previous.frame);
  if (before === after) return receivedQuestionMark ? update(prefix + frame) : undefined;
  if (!recent) return next;
  if (before.startsWith(after) || (after.length >= 6 && before.endsWith(after)) ||
      (after.length >= 8 && captionKey(previous.text).startsWith(after))) return undefined;
  if (after.startsWith(before) || isCaptionCorrection(before, after)) return update(prefix + frame);

  // A subtitle window can scroll its first words off while adding to the same line.
  const characters = captionCharacters(previous.text);
  for (let length = Math.min(characters.length, after.length - 1, 160); length >= 8; length--) {
    const tail = characters.slice(-length).map(character => character[0].toLowerCase()).join("");
    if (after.startsWith(tail)) return update(previous.text.slice(0, characters[characters.length - length].index) + frame);
  }
  return next;
}
