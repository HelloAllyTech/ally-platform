import { STORYPOT_LIMITS } from '../storypot.constants';

/**
 * Rule 12: decide what an uploaded file really is from its own bytes, never from its name
 * or the type the browser claimed. SVG is never accepted (it can carry scripts).
 */
export type StorypotFileType =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'pdf'
  | 'docx'
  | 'text';

export const STORYPOT_FILE_MIME: Record<StorypotFileType, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  text: 'text/plain',
};

export const STORYPOT_IMAGE_TYPES: StorypotFileType[] = ['png', 'jpeg', 'webp'];
export const STORYPOT_DOCUMENT_TYPES: StorypotFileType[] = [
  'pdf',
  'docx',
  'text',
];

function startsWith(buffer: Buffer, bytes: number[], offset = 0): boolean {
  if (buffer.length < offset + bytes.length) return false;
  return bytes.every((byte, i) => buffer[offset + i] === byte);
}

function looksLikeText(buffer: Buffer): boolean {
  const sample = buffer.subarray(0, Math.min(buffer.length, 64 * 1024));
  if (sample.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return false;
  }
  const head = sample.toString('utf8').trimStart().toLowerCase();
  // Markup is not a script or a note: refuse SVG, HTML and XML outright.
  if (
    head.startsWith('<svg') ||
    head.startsWith('<?xml') ||
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.includes('<svg')
  ) {
    return false;
  }
  return true;
}

/** The real type, or null when it is not one Storypot accepts. */
export function sniffFileType(buffer: Buffer): StorypotFileType | null {
  if (buffer.length === 0) return null;
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return 'png';
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) return 'jpeg';
  if (
    startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return 'webp';
  }
  if (startsWith(buffer, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf';
  if (startsWith(buffer, [0x50, 0x4b, 0x03, 0x04])) {
    // A zip. Word files name their main part in the zip directory.
    return buffer.includes('word/document.xml') ? 'docx' : null;
  }
  return looksLikeText(buffer) ? 'text' : null;
}

export function maxBytesFor(type: StorypotFileType): number {
  return STORYPOT_IMAGE_TYPES.includes(type)
    ? STORYPOT_LIMITS.imageBytes
    : STORYPOT_LIMITS.documentBytes;
}
