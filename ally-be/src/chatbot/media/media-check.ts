/**
 * MM1: what an uploaded file really is, and whether the library may keep it. Pure: bytes in, a
 * verdict out. The type comes from the bytes (magic numbers), never the file name or the claimed
 * type; a name is only used to tell a refused file that *claims* to be media (`disguised`) from
 * one that doesn't (`wrong_type`).
 *
 * Limits are the stricter of Meta's and Gupshup's (MM1-STEP0 §1), with Ally's 25 MB document cap
 * (`WHATSAPP_DOCUMENT_MAX_BYTES`, WA-A): what we store is always sendable on both routes.
 */
import { WHATSAPP_DOCUMENT_MAX_BYTES } from '../../whatsapp/type/whatsapp-provider.interface';

export type MediaKind = 'image' | 'video' | 'audio' | 'document';

/** What the bytes are, before converting. */
export type SniffedType =
  | 'png'
  | 'jpeg'
  | 'webp'
  | 'mp4' // ISO base media: mp4, m4v, m4a
  | 'mov'
  | '3gp'
  | 'mp3'
  | 'aac' // raw ADTS
  | 'ogg'
  | 'amr'
  | 'wav'
  | 'pdf';

const MB = 1024 * 1024;

/** The largest file we accept *before* converting, by kind. */
export const MEDIA_INPUT_MAX_BYTES: Record<MediaKind, number> = {
  image: 5 * MB,
  video: 50 * MB,
  audio: 16 * MB,
  document: WHATSAPP_DOCUMENT_MAX_BYTES,
};

/** The largest stored main file, by kind: what WhatsApp takes on both routes. */
export const MEDIA_SEND_MAX_BYTES: Record<MediaKind, number> = {
  image: 5 * MB,
  video: 16 * MB,
  audio: 16 * MB,
  document: WHATSAPP_DOCUMENT_MAX_BYTES,
};

/** Videos over this are refused before converting: they won't fit 16 MB at a watchable size. */
export const VIDEO_MAX_SECONDS = 180;
/** Everything one assistant may store, all variants counted (decision 2, 7 Dec). */
export const MEDIA_CAP_BYTES = 200 * MB;
/** The longest side WhatsApp takes for an image. */
export const IMAGE_SEND_MAX_SIDE = 4096;

/** Why a file was refused. Each maps to a line in `TEXTS-MM1.md` §2b (`MEDIA_REFUSALS`). */
export type MediaRefusal =
  | 'wrong_type'
  | 'disguised'
  | 'too_big'
  | 'too_long'
  | 'over_cap'
  | 'too_big_after'
  | 'not_readable'
  | 'empty'
  | 'duplicate'
  | 'not_pdf';

export class MediaCheckError extends Error {
  constructor(
    readonly code: MediaRefusal,
    readonly values: Record<string, string> = {},
  ) {
    super(code);
    this.name = 'MediaCheckError';
  }
}

const ascii = (bytes: Buffer, from: number, to: number) =>
  bytes.length >= to ? bytes.toString('latin1', from, to) : '';

/** The file's real type from its first bytes, or null. */
export function sniffMedia(bytes: Buffer): SniffedType | null {
  if (bytes.length < 4) return null;
  if (
    bytes
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'jpeg';
  }
  if (ascii(bytes, 0, 4) === 'RIFF') {
    if (ascii(bytes, 8, 12) === 'WEBP') return 'webp';
    if (ascii(bytes, 8, 12) === 'WAVE') return 'wav';
    return null;
  }
  if (ascii(bytes, 0, 5) === '%PDF-') return 'pdf';
  if (ascii(bytes, 0, 4) === 'OggS') return 'ogg';
  if (ascii(bytes, 0, 6) === '#!AMR\n') return 'amr';
  if (ascii(bytes, 0, 3) === 'ID3') return 'mp3';
  // ISO base media: a size, then "ftyp", then the brand.
  if (ascii(bytes, 4, 8) === 'ftyp') {
    const brand = ascii(bytes, 8, 12);
    if (brand === 'qt  ') return 'mov';
    if (brand.startsWith('3g')) return '3gp';
    return 'mp4';
  }
  // MPEG audio frame sync: 11 bits set. Layer bits 01 (III) = MP3; 00 = ADTS AAC.
  if (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) {
    const layer = (bytes[1] >> 1) & 0x03;
    if (layer === 0x00 && (bytes[1] & 0xf6) === 0xf0) return 'aac';
    if (layer !== 0x00) return 'mp3';
  }
  return null;
}

/** Which library kind a sniffed type is. An `mp4` may be audio only: the prober decides. */
export function kindOf(type: SniffedType): MediaKind {
  switch (type) {
    case 'png':
    case 'jpeg':
    case 'webp':
      return 'image';
    case 'mp4':
    case 'mov':
    case '3gp':
      return 'video';
    case 'pdf':
      return 'document';
    default:
      return 'audio';
  }
}

/** Names that claim to be media we take. A refused file with one of these is `disguised`. */
const MEDIA_NAME =
  /\.(jpe?g|png|webp|gif|heic|mp4|m4v|mov|3gp|mp3|m4a|aac|ogg|oga|opus|amr|wav|pdf)$/i;

/** Bytes that are certainly a program or an archive, whatever the name says. */
export function looksExecutable(bytes: Buffer): boolean {
  return (
    ascii(bytes, 0, 2) === 'MZ' || // Windows
    ascii(bytes, 1, 4) === 'ELF' || // Linux
    [0xfeedface, 0xfeedfacf, 0xcafebabe, 0xcefaedfe, 0xcffaedfe].includes(
      bytes.length >= 4 ? bytes.readUInt32BE(0) : 0,
    ) || // macOS, Java
    ascii(bytes, 0, 2) === '#!' || // scripts
    ascii(bytes, 0, 4) === 'PK\u0003\u0004' // zip, apk, docx…
  );
}

/**
 * The first check on an upload: not empty, a type we take, and under the input limit for its
 * kind. Throws `MediaCheckError`. The prober and converter check the rest (length, sizes after).
 */
export function checkUpload(
  bytes: Buffer,
  name: string,
): { type: SniffedType; kind: MediaKind } {
  if (!bytes.length) throw new MediaCheckError('empty');
  const type = sniffMedia(bytes);
  if (!type) {
    throw new MediaCheckError(
      MEDIA_NAME.test(name) || looksExecutable(bytes)
        ? 'disguised'
        : 'wrong_type',
      { name: safeName(name) },
    );
  }
  const kind = kindOf(type);
  if (bytes.length > MEDIA_INPUT_MAX_BYTES[kind]) {
    throw new MediaCheckError('too_big', {
      kind: KIND_PLURAL[kind],
      limit: formatBytes(
        kind === 'video'
          ? MEDIA_SEND_MAX_BYTES.video
          : MEDIA_INPUT_MAX_BYTES[kind],
      ),
      size: formatBytes(bytes.length),
    });
  }
  return { type, kind };
}

/** `{kind}` in the refusal lines (TEXTS-MM1 §2b). */
export const KIND_PLURAL: Record<MediaKind, string> = {
  image: 'Photos',
  video: 'Videos',
  audio: 'Recordings',
  document: 'PDFs',
};

/** 240 KB, 1.1 MB, 25 MB. */
export function formatBytes(n: number): string {
  if (n < MB) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / MB;
  return `${mb >= 10 || Number.isInteger(mb) ? Math.round(mb) : mb.toFixed(1)} MB`;
}

/** 6 minutes 40 seconds; 45 seconds. */
export function formatLength(seconds: number): string {
  const s = Math.round(seconds);
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (!m) return `${rest} seconds`;
  return rest ? `${m} minutes ${rest} seconds` : `${m} minutes`;
}

/** A file name safe to echo back: no path, no control characters, at most 120 characters. */
export function safeName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  return (base || 'file').slice(0, 120);
}
