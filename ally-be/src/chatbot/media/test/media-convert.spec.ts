import { execFile } from 'child_process';
import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';
import { checkUpload, MediaCheckError } from '../media-check';
import { mediaToolsAvailable, prepareMedia, probe } from '../media-convert';

// sharp's package-level `types` are its ESM typings; see image-check.ts.
import type sharpCjs = require('sharp/dist/index.cjs');
const sharp: typeof sharpCjs = require('sharp');

const run = promisify(execFile);

/** Real files, made here with ffmpeg (CI's image and the Docker image have it). */
async function make(name: string, args: string[]): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'mm1-fixture-'));
  try {
    const out = join(dir, name);
    await run('ffmpeg', [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      ...args,
      out,
    ]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const tone = (seconds: number) => [
  '-f',
  'lavfi',
  '-i',
  `sine=frequency=440:duration=${seconds}`,
];
const picture = (seconds: number, size = '640x360') => [
  '-f',
  'lavfi',
  '-i',
  `testsrc=duration=${seconds}:size=${size}:rate=15`,
];

let tools = false;
beforeAll(async () => {
  tools = await mediaToolsAvailable();
  if (!tools) {
    console.warn('ffmpeg/ffprobe not installed: MM1 conversion specs skipped');
  }
});
const withTools = (name: string, fn: () => Promise<void>, timeout = 60_000) =>
  it(
    name,
    async () => {
      if (!tools) return;
      await fn();
    },
    timeout,
  );

describe('MM1 media convert', () => {
  withTools(
    'turns a MOV with sound into a faststart H.264 Baseline MP4, a poster and a thumbnail',
    async () => {
      const mov = await make('in.mov', [
        ...picture(3),
        ...tone(3),
        '-c:v',
        'mpeg4',
        '-c:a',
        'aac',
        '-shortest',
      ]);
      const sniffed = checkUpload(mov, 'tour.mov');
      expect(sniffed).toEqual({ type: 'mov', kind: 'video' });
      const out = await prepareMedia(mov, sniffed);
      expect(out.kind).toBe('video');
      expect(out.mimeType).toBe('video/mp4');
      expect(out.parts.map((p) => p.suffix)).toEqual([
        'main.mp4',
        'poster.webp',
        'thumb.webp',
      ]);
      expect(out.durationSec).toBeGreaterThan(2);
      expect(out.width).toBe(640);
      const main = out.parts[0].bytes;
      // faststart: the index (moov) comes before the media (mdat), so it plays as it loads.
      expect(main.indexOf('moov')).toBeLessThan(main.indexOf('mdat'));
      const dir = await mkdtemp(join(tmpdir(), 'mm1-check-'));
      try {
        const file = join(dir, 'x.mp4');
        await require('fs/promises').writeFile(file, main);
        const { stdout } = await run('ffprobe', [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=codec_name,profile',
          '-of',
          'csv=p=0',
          file,
        ]);
        expect(stdout.trim()).toMatch(/^h264,.*Baseline/);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
      const poster = await sharp(out.parts[1].bytes).metadata();
      expect(poster.format).toBe('webp');
    },
  );

  withTools(
    'refuses a video over 3 minutes, saying how long it is',
    async () => {
      const long = await make('long.mp4', [
        ...picture(190, '160x90'),
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
      ]);
      await expect(
        prepareMedia(long, { type: 'mp4', kind: 'video' }),
      ).rejects.toMatchObject({
        code: 'too_long',
        values: { length: '3 minutes 10 seconds' },
      });
    },
    120_000,
  );

  withTools('turns an MP3 into an M4A that every phone plays', async () => {
    const mp3 = await make('in.mp3', [...tone(2), '-c:a', 'libmp3lame']);
    const out = await prepareMedia(mp3, checkUpload(mp3, 'welcome.mp3'));
    expect(out.kind).toBe('audio');
    expect(out.mimeType).toBe('audio/mp4');
    expect(out.parts.map((p) => p.suffix)).toEqual(['main.m4a']);
    expect(out.durationSec).toBeGreaterThan(1.5);
  });

  withTools('reads an MP4 with no picture as a recording', async () => {
    const m4a = await make('in.m4a', [...tone(2), '-c:a', 'aac']);
    const sniffed = checkUpload(m4a, 'welcome.m4a');
    expect(sniffed.kind).toBe('video');
    const out = await prepareMedia(m4a, sniffed);
    expect(out.kind).toBe('audio');
  });

  withTools('refuses a damaged recording as unreadable', async () => {
    const broken = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(200, 7)]);
    await expect(
      prepareMedia(broken, checkUpload(broken, 'x.ogg')),
    ).rejects.toMatchObject({
      code: 'not_readable',
    });
  });

  withTools('probes a file', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mm1-probe-'));
    try {
      const file = join(dir, 'a.mp3');
      await run('ffmpeg', [
        '-hide_banner',
        '-loglevel',
        'error',
        ...tone(1),
        file,
      ]);
      const info = await probe(file);
      expect(info.audio).toBe(true);
      expect(info.video).toBeNull();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('makes a WhatsApp JPEG and page WebPs from a photo, without its metadata', async () => {
    const png = await sharp({
      create: { width: 1200, height: 900, channels: 4, background: '#1f6f62' },
    })
      .png()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret place' } } })
      .toBuffer();
    const out = await prepareMedia(png, checkUpload(png, 'map.png'));
    expect(out.kind).toBe('image');
    expect(out.mimeType).toBe('image/jpeg');
    expect(out.parts.map((p) => p.suffix)).toEqual([
      'main.jpg',
      'page.webp',
      'thumb.webp',
    ]);
    const meta = await sharp(out.parts[0].bytes).metadata();
    expect(meta.format).toBe('jpeg');
    expect(meta.exif).toBeUndefined();
    expect([out.width, out.height]).toEqual([1200, 900]);
  });

  it('keeps a real PDF and refuses one that is cut short', async () => {
    const pdf = Buffer.from(
      '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
    );
    const out = await prepareMedia(pdf, checkUpload(pdf, 'fees.pdf'));
    expect(out.parts).toEqual([
      { suffix: 'main.pdf', bytes: pdf, contentType: 'application/pdf' },
    ]);
    const cut = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n');
    await expect(
      prepareMedia(cut, checkUpload(cut, 'f.pdf')),
    ).rejects.toBeInstanceOf(MediaCheckError);
  });
});
