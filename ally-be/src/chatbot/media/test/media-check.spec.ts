import {
  checkUpload,
  formatBytes,
  formatLength,
  kindOf,
  looksExecutable,
  MediaCheckError,
  safeName,
  sniffMedia,
} from '../media-check';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(
    parts.map((p) =>
      typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p),
    ),
  );
const pad = (b: Buffer, n = 64) => Buffer.concat([b, Buffer.alloc(n)]);

const PNG = pad(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
const JPEG = pad(bytes([0xff, 0xd8, 0xff, 0xe0]));
const WEBP = pad(bytes('RIFF', [0, 0, 0, 0], 'WEBP'));
const WAV = pad(bytes('RIFF', [0, 0, 0, 0], 'WAVE'));
const PDF = pad(bytes('%PDF-1.7\n'));
const MP4 = pad(bytes([0, 0, 0, 0x18], 'ftypisom'));
const M4A = pad(bytes([0, 0, 0, 0x18], 'ftypM4A '));
const MOV = pad(bytes([0, 0, 0, 0x14], 'ftypqt  '));
const GP3 = pad(bytes([0, 0, 0, 0x14], 'ftyp3gp4'));
const OGG = pad(bytes('OggS'));
const AMR = pad(bytes('#!AMR\n'));
const ID3 = pad(bytes('ID3'));
const MP3_FRAME = pad(bytes([0xff, 0xfb, 0x90, 0x00]));
const ADTS = pad(bytes([0xff, 0xf1, 0x50, 0x80]));
const EXE = pad(bytes('MZ', [0x90, 0x00]));
const ELF = pad(bytes([0x7f], 'ELF'));
const ZIP = pad(bytes('PK', [3, 4]));
const SCRIPT = pad(bytes('#!/bin/sh\nrm -rf /\n'));

describe('MM1 media check', () => {
  describe('sniffMedia: the type comes from the bytes', () => {
    it.each([
      ['png', PNG],
      ['jpeg', JPEG],
      ['webp', WEBP],
      ['wav', WAV],
      ['pdf', PDF],
      ['mp4', MP4],
      ['mp4', M4A],
      ['mov', MOV],
      ['3gp', GP3],
      ['ogg', OGG],
      ['amr', AMR],
      ['mp3', ID3],
      ['mp3', MP3_FRAME],
      ['aac', ADTS],
    ])('reads %s', (type, file) => {
      expect(sniffMedia(file)).toBe(type);
    });

    it.each([
      ['a Windows program', EXE],
      ['a Linux program', ELF],
      ['a zip', ZIP],
      ['a script', SCRIPT],
      ['plain text', pad(bytes('hello there'))],
      ['a GIF', pad(bytes('GIF89a'))],
      ['an empty file', Buffer.alloc(0)],
    ])('reads %s as nothing we take', (_name, file) => {
      expect(sniffMedia(file)).toBeNull();
    });
  });

  it('maps each type to its kind', () => {
    expect(kindOf('png')).toBe('image');
    expect(kindOf('mov')).toBe('video');
    expect(kindOf('amr')).toBe('audio');
    expect(kindOf('pdf')).toBe('document');
  });

  describe('checkUpload', () => {
    const refusal = (file: Buffer, name: string) => {
      try {
        checkUpload(file, name);
      } catch (error) {
        expect(error).toBeInstanceOf(MediaCheckError);
        return error as MediaCheckError;
      }
      throw new Error('expected a refusal');
    };

    it('accepts a real file whatever its name', () => {
      expect(checkUpload(PNG, 'notes.txt')).toEqual({
        type: 'png',
        kind: 'image',
      });
    });

    it('refuses a renamed program as disguised, naming the file', () => {
      const error = refusal(EXE, 'clinic-photo.jpg');
      expect(error.code).toBe('disguised');
      expect(error.values.name).toBe('clinic-photo.jpg');
    });

    it('refuses a program whatever its name', () => {
      expect(refusal(ELF, 'setup').code).toBe('disguised');
      expect(refusal(ZIP, 'brochure.docx').code).toBe('disguised');
    });

    it('refuses a file that is just not media as the wrong type', () => {
      expect(refusal(pad(bytes('hello')), 'notes.txt').code).toBe('wrong_type');
    });

    it('refuses an empty file', () => {
      expect(refusal(Buffer.alloc(0), 'x.jpg').code).toBe('empty');
    });

    it('refuses a photo over 5 MB with its size and the limit', () => {
      const big = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
      const error = refusal(big, 'big.png');
      expect(error.code).toBe('too_big');
      expect(error.values).toEqual({
        kind: 'Photos',
        limit: '5 MB',
        size: '5.0 MB',
      });
    });

    it('takes a 40 MB video before converting, and names the 16 MB it must fit', () => {
      const video = Buffer.concat([MP4, Buffer.alloc(40 * 1024 * 1024)]);
      expect(checkUpload(video, 'tour.mp4').kind).toBe('video');
      const huge = Buffer.concat([MP4, Buffer.alloc(51 * 1024 * 1024)]);
      expect(refusal(huge, 'tour.mp4').values.limit).toBe('16 MB');
    });

    it('caps PDFs at WhatsApp-in-Ally 25 MB', () => {
      const pdf = Buffer.concat([PDF, Buffer.alloc(25 * 1024 * 1024)]);
      expect(refusal(pdf, 'f.pdf').values).toMatchObject({
        kind: 'PDFs',
        limit: '25 MB',
      });
    });
  });

  it('knows programs', () => {
    expect(looksExecutable(EXE)).toBe(true);
    expect(looksExecutable(PNG)).toBe(false);
  });

  it('formats sizes and lengths as the refusal lines say them', () => {
    expect(formatBytes(240 * 1024)).toBe('240 KB');
    expect(formatBytes(1.1 * 1024 * 1024)).toBe('1.1 MB');
    expect(formatBytes(25 * 1024 * 1024)).toBe('25 MB');
    expect(formatLength(400)).toBe('6 minutes 40 seconds');
    expect(formatLength(45)).toBe('45 seconds');
    expect(formatLength(180)).toBe('3 minutes');
  });

  it('echoes back a safe name', () => {
    expect(safeName('../../etc/passwd')).toBe('passwd');
    expect(safeName('C:\\\\a\\\\b.jpg')).toBe('b.jpg');
    expect(safeName('bad\u0000name.pdf')).toBe('badname.pdf');
    expect(safeName('')).toBe('file');
  });
});
