/**
 * MM1: turning an accepted upload into what we store, so one file plays on every phone and is valid
 * on both WhatsApp routes (MM1-STEP0 §1):
 *
 * - image: re-encoded by `image-check` (EXIF and GPS dropped), then a JPEG for WhatsApp (≤ 4096 px,
 *   ≤ 5 MB) and WebP for the page (1600 and 256 px wide);
 * - video: MP4, H.264 Baseline (no B-frames, for weak decoders) + AAC, faststart, at most 1280 px,
 *   with a bitrate that keeps it under 16 MB; plus a WebP poster (768) and thumbnail (256);
 * - audio: M4A (AAC in MP4), which Chrome, Safari and WhatsApp all play;
 * - PDF: kept as it is, after a sanity check.
 *
 * ffmpeg and ffprobe run as child processes on files in a private temporary folder, with a time
 * limit, and never through a shell. They are in ally-be's Docker image (`apk add ffmpeg`).
 */
import { execFile } from 'child_process';
import { createHash } from 'crypto';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { ImageCheckError, processImage } from '../bot-image/image-check';
import {
  formatBytes,
  formatLength,
  IMAGE_SEND_MAX_SIDE,
  KIND_PLURAL,
  MEDIA_SEND_MAX_BYTES,
  MediaCheckError,
  MediaKind,
  SniffedType,
  VIDEO_MAX_SECONDS,
} from './media-check';

// sharp's package-level `types` are its ESM typings; see image-check.ts.
import type sharpCjs = require('sharp/dist/index.cjs');
const sharp: typeof sharpCjs = require('sharp');

const run = promisify(execFile);
/** One ffmpeg or ffprobe call may take this long. */
const TOOL_TIMEOUT_MS = 90_000;
/** The video's longest side, in pixels. */
const VIDEO_MAX_SIDE = 1280;
/** Leave room under 16 MB for the container and audio. */
const VIDEO_TARGET_BYTES = 15 * 1024 * 1024;
const AUDIO_KBPS = 96;

/** One stored object: its bytes, type and the name suffix it is saved under. */
export interface PreparedPart {
  suffix:
    | 'main.jpg'
    | 'main.mp4'
    | 'main.m4a'
    | 'main.pdf'
    | 'page.webp'
    | 'poster.webp'
    | 'thumb.webp';
  bytes: Buffer;
  contentType: string;
}

export interface PreparedMedia {
  kind: MediaKind;
  /** The main file's type: what WhatsApp is told and what the page plays. */
  mimeType: string;
  /** sha256 of the uploaded bytes: the same upload twice is the same file. */
  sha256: string;
  width: number | null;
  height: number | null;
  durationSec: number | null;
  parts: PreparedPart[];
}

export interface Probe {
  durationSec: number | null;
  video: { width: number; height: number } | null;
  audio: boolean;
}

/** Whether ffmpeg and ffprobe can run here (tests skip conversion without them). */
export async function mediaToolsAvailable(): Promise<boolean> {
  try {
    await run('ffprobe', ['-version'], { timeout: 5_000 });
    await run('ffmpeg', ['-version'], { timeout: 5_000 });
    return true;
  } catch {
    return false;
  }
}

export async function probe(path: string): Promise<Probe> {
  let stdout: string;
  try {
    ({ stdout } = await run(
      'ffprobe',
      [
        '-v',
        'error',
        '-print_format',
        'json',
        '-show_format',
        '-show_streams',
        path,
      ],
      { timeout: TOOL_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 },
    ));
  } catch {
    throw new MediaCheckError('not_readable');
  }
  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: {
      codec_type?: string;
      width?: number;
      height?: number;
      disposition?: { attached_pic?: number };
    }[];
  };
  const streams = data.streams ?? [];
  // An MP3's or M4A's cover art is a "video" stream marked attached_pic: not a video.
  const video = streams.find(
    (s) => s.codec_type === 'video' && !s.disposition?.attached_pic,
  );
  const duration = Number(data.format?.duration);
  return {
    durationSec: Number.isFinite(duration) ? duration : null,
    video:
      video && video.width && video.height
        ? { width: video.width, height: video.height }
        : null,
    audio: streams.some((s) => s.codec_type === 'audio'),
  };
}

async function ffmpeg(args: string[]): Promise<void> {
  try {
    await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      timeout: TOOL_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
    });
  } catch {
    throw new MediaCheckError('not_readable');
  }
}

const tooBigAfter = (kind: MediaKind, size: number) =>
  new MediaCheckError('too_big_after', {
    size: formatBytes(size),
    limit: formatBytes(MEDIA_SEND_MAX_BYTES[kind]),
    kind: KIND_PLURAL[kind],
  });

/** Convert one checked upload (`checkUpload`) into the parts we store. Throws `MediaCheckError`. */
export async function prepareMedia(
  bytes: Buffer,
  sniffed: { type: SniffedType; kind: MediaKind },
): Promise<PreparedMedia> {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  if (sniffed.kind === 'image')
    return { ...(await prepareImage(bytes)), sha256 };
  if (sniffed.kind === 'document') return { ...preparePdf(bytes), sha256 };
  const dir = await mkdtemp(join(tmpdir(), 'ally-media-'));
  try {
    const input = join(dir, `in.${sniffed.type}`);
    await writeFile(input, bytes, { mode: 0o600 });
    const info = await probe(input);
    // An MP4 with no picture is a recording (an .m4a).
    if (info.video && sniffed.kind === 'video') {
      return { ...(await prepareVideo(dir, input, info)), sha256 };
    }
    if (!info.audio) throw new MediaCheckError('not_readable');
    return { ...(await prepareAudio(dir, input, info)), sha256 };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function prepareImage(
  bytes: Buffer,
): Promise<Omit<PreparedMedia, 'sha256'>> {
  let processed: Awaited<ReturnType<typeof processImage>>;
  try {
    processed = await processImage(bytes, { allowSvg: false });
  } catch (error) {
    if (error instanceof ImageCheckError) {
      throw error.problem === 'wrong_type'
        ? new MediaCheckError('not_readable')
        : new MediaCheckError('too_big', {
            kind: KIND_PLURAL.image,
            limit: formatBytes(MEDIA_SEND_MAX_BYTES.image),
            size: formatBytes(bytes.length),
          });
    }
    throw error;
  }
  const jpeg = await sharp(processed.original.bytes)
    .resize({
      width: IMAGE_SEND_MAX_SIDE,
      height: IMAGE_SEND_MAX_SIDE,
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer({ resolveWithObject: true });
  if (jpeg.data.length > MEDIA_SEND_MAX_BYTES.image) {
    throw tooBigAfter('image', jpeg.data.length);
  }
  const page = processed.variants.find((v) => v.width === 1600)!;
  const thumb = processed.variants.find((v) => v.width === 256)!;
  return {
    kind: 'image',
    mimeType: 'image/jpeg',
    width: jpeg.info.width,
    height: jpeg.info.height,
    durationSec: null,
    parts: [
      { suffix: 'main.jpg', bytes: jpeg.data, contentType: 'image/jpeg' },
      { suffix: 'page.webp', bytes: page.bytes, contentType: 'image/webp' },
      { suffix: 'thumb.webp', bytes: thumb.bytes, contentType: 'image/webp' },
    ],
  };
}

function preparePdf(bytes: Buffer): Omit<PreparedMedia, 'sha256'> {
  // A real PDF ends with %%EOF (allowing trailing whitespace or a few bytes of junk).
  if (!bytes.subarray(-1024).toString('latin1').includes('%%EOF')) {
    throw new MediaCheckError('not_readable');
  }
  return {
    kind: 'document',
    mimeType: 'application/pdf',
    width: null,
    height: null,
    durationSec: null,
    parts: [{ suffix: 'main.pdf', bytes, contentType: 'application/pdf' }],
  };
}

async function prepareVideo(
  dir: string,
  input: string,
  info: Probe,
): Promise<Omit<PreparedMedia, 'sha256'>> {
  const seconds = info.durationSec ?? 0;
  if (seconds > VIDEO_MAX_SECONDS) {
    throw new MediaCheckError('too_long', { length: formatLength(seconds) });
  }
  // Bits for the picture: the target size over the length, less the audio, within 300–1800 kbps.
  const audioKbps = info.audio ? AUDIO_KBPS : 0;
  const videoKbps = Math.max(
    300,
    Math.min(
      1800,
      Math.floor((VIDEO_TARGET_BYTES * 8) / 1000 / Math.max(seconds, 1)) -
        audioKbps,
    ),
  );
  const output = join(dir, 'main.mp4');
  await ffmpeg([
    '-i',
    input,
    '-map',
    '0:v:0',
    ...(info.audio ? ['-map', '0:a:0'] : []),
    '-vf',
    `scale='min(${VIDEO_MAX_SIDE},iw)':'min(${VIDEO_MAX_SIDE},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2`,
    '-c:v',
    'libx264',
    '-profile:v',
    'baseline',
    '-level',
    '3.1',
    '-pix_fmt',
    'yuv420p',
    '-b:v',
    `${videoKbps}k`,
    '-maxrate',
    `${Math.round(videoKbps * 1.3)}k`,
    '-bufsize',
    `${videoKbps * 2}k`,
    ...(info.audio
      ? ['-c:a', 'aac', '-b:a', `${AUDIO_KBPS}k`, '-ac', '2']
      : ['-an']),
    '-map_metadata',
    '-1',
    '-movflags',
    '+faststart',
    output,
  ]);
  const main = await readFile(output);
  if (main.length > MEDIA_SEND_MAX_BYTES.video) {
    throw tooBigAfter('video', main.length);
  }
  const frame = join(dir, 'frame.png');
  await ffmpeg([
    '-ss',
    String(Math.min(1, seconds / 2)),
    '-i',
    output,
    '-frames:v',
    '1',
    frame,
  ]);
  const still = await readFile(frame);
  const poster = await sharp(still)
    .resize({ width: 768, withoutEnlargement: true })
    .webp({ quality: 70 })
    .toBuffer();
  const thumb = await sharp(still)
    .resize({ width: 256, withoutEnlargement: true })
    .webp({ quality: 70 })
    .toBuffer();
  const out = await probe(output);
  return {
    kind: 'video',
    mimeType: 'video/mp4',
    width: out.video?.width ?? null,
    height: out.video?.height ?? null,
    durationSec: out.durationSec,
    parts: [
      { suffix: 'main.mp4', bytes: main, contentType: 'video/mp4' },
      { suffix: 'poster.webp', bytes: poster, contentType: 'image/webp' },
      { suffix: 'thumb.webp', bytes: thumb, contentType: 'image/webp' },
    ],
  };
}

async function prepareAudio(
  dir: string,
  input: string,
  info: Probe,
): Promise<Omit<PreparedMedia, 'sha256'>> {
  // No length limit of its own: at 96 kbps, 16 MB is over 20 minutes, and `too_big_after` covers it.
  void info;
  const output = join(dir, 'main.m4a');
  await ffmpeg([
    '-i',
    input,
    '-vn',
    '-map',
    '0:a:0',
    '-c:a',
    'aac',
    '-b:a',
    `${AUDIO_KBPS}k`,
    '-map_metadata',
    '-1',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    output,
  ]);
  const main = await readFile(output);
  if (main.length > MEDIA_SEND_MAX_BYTES.audio) {
    throw tooBigAfter('audio', main.length);
  }
  const out = await probe(output);
  return {
    kind: 'audio',
    mimeType: 'audio/mp4',
    width: null,
    height: null,
    durationSec: out.durationSec,
    parts: [{ suffix: 'main.m4a', bytes: main, contentType: 'audio/mp4' }],
  };
}
