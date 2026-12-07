import { HttpException } from '@nestjs/common';
import type { ChatbotMedia } from '../../entity/chatbot-media.entity';
import { MediaCheckError } from '../media-check';
import {
  cleanPatch,
  mediaRefusal,
  offerable,
  refsFor,
  statusOf,
} from '../media-library.service';

const live = {
  title: 'Map',
  sendWhen: 'someone asks where we are',
  caption: null,
  altText: 'A map',
  languages: [],
  active: true,
};

const row = (extra: Partial<ChatbotMedia> = {}) =>
  ({ ...live, live: { ...live }, removedAt: null, ...extra }) as ChatbotMedia;

describe('MM1 media library', () => {
  describe('statusOf: against what people see', () => {
    it('is live when the draft matches the published copy', () => {
      expect(statusOf(row())).toBe('live');
    });
    it('is new before its first publish', () => {
      expect(statusOf(row({ live: null }))).toBe('new');
    });
    it('is changed after an edit, languages compared in any order', () => {
      expect(statusOf(row({ title: 'Map to the clinic' }))).toBe('changed');
      expect(
        statusOf(
          row({
            languages: ['hi', 'en'],
            live: { ...live, languages: ['en', 'hi'] },
          }),
        ),
      ).toBe('live');
    });
    it('reads a published copy from jsonb (its own key order) as live', () => {
      const fromJsonb = {
        title: 'Map',
        active: true,
        altText: 'A map',
        caption: null,
        sendWhen: 'someone asks where we are',
        languages: [],
      };
      expect(statusOf(row({ live: fromJsonb }))).toBe('live');
    });
    it('is removed while a removal waits for Publish changes', () => {
      expect(statusOf(row({ removedAt: new Date() }))).toBe('removed');
    });
  });

  describe('offerable', () => {
    it('needs a published, active item with a line', () => {
      expect(offerable(live, 'image')).toBe(true);
      expect(offerable(null, 'image')).toBe(false);
      expect(offerable({ ...live, active: false }, 'image')).toBe(false);
      expect(offerable({ ...live, sendWhen: ' ' }, 'image')).toBe(false);
    });
    it('needs a description for a photo, not for a recording', () => {
      expect(offerable({ ...live, altText: null }, 'image')).toBe(false);
      expect(offerable({ ...live, altText: null }, 'audio')).toBe(true);
    });
  });

  it('gives each item a short reference, never a memory line id', () => {
    const refs = refsFor([
      'abcd1234-0000-4000-8000-000000000001',
      'abcd9999-0000-4000-8000-000000000002',
      '12345678-0000-4000-8000-000000000003',
    ]);
    expect([...refs.values()]).toEqual(['mabcd1', 'mabcd9', 'm12345']);
    for (const ref of refs.values()) expect(ref).toMatch(/^m[0-9a-f]{4,}$/);
  });

  describe('cleanPatch', () => {
    const bad = (fn: () => unknown) => {
      try {
        fn();
      } catch (error) {
        return (error as HttpException).getResponse() as Record<string, string>;
      }
      throw new Error('expected a refusal');
    };
    it('trims and keeps what was sent', () => {
      expect(
        cleanPatch(
          {
            title: '  Map  ',
            sendWhen: ' someone  asks\nwhere ',
            languages: ['HI', 'en', 'hi'],
          },
          'image',
        ),
      ).toEqual({
        title: 'Map',
        sendWhen: 'someone asks where',
        languages: ['en', 'hi'],
      });
    });
    it('refuses an empty "Send this when…" with the approved line', () => {
      expect(bad(() => cleanPatch({ sendWhen: '  ' }, 'video')).message).toBe(
        'Say when to send it, so your assistant knows the right moment.',
      );
    });
    it('refuses an empty photo description, but not for other kinds', () => {
      expect(bad(() => cleanPatch({ altText: '' }, 'image')).message).toBe(
        'Describe the photo, so everyone can follow your reply.',
      );
      expect(cleanPatch({ altText: '' }, 'video')).toEqual({ altText: null });
    });
    it('refuses language names that are not codes', () => {
      expect(
        bad(() => cleanPatch({ languages: ['Hindi'] }, 'audio')).field,
      ).toBe('languages');
    });
  });

  it('turns a refusal into the approved heading and line', () => {
    const response = mediaRefusal(
      new MediaCheckError('disguised', { name: 'photo.jpg' }),
    ).getResponse();
    expect(response).toMatchObject({
      code: 'disguised',
      heading: "This file isn't what its name says.",
      message:
        '"photo.jpg" isn\'t a photo, video, recording or PDF, so we didn\'t keep it.',
    });
    expect(mediaRefusal(new MediaCheckError('too_big', {})).getStatus()).toBe(
      413,
    );
    expect(mediaRefusal(new MediaCheckError('over_cap', {})).getStatus()).toBe(
      409,
    );
  });
});
