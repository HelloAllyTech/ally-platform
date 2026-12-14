import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { In, Like } from 'typeorm';
import { RoleplayLabVoiceChange } from '../../entity/roleplay-lab-voice-change.entity';
import { RoleplayLabVoiceSetting } from '../../entity/roleplay-lab-voice-setting.entity';
import {
  RoleplayLabVoiceService,
  checkedRoleplayId,
} from '../roleplay-lab-voice.service';

const KAVYA = '5c2f8a10-1b2c-4d3e-8f90-a1b2c3d4e5f6';
const ROHAN = '6d3a9b21-2c3d-4e4f-9a01-b2c3d4e5f6a7';
const SOFIA = '7e4bac32-3d4e-4f50-8b12-c3d4e5f6a7b8';
const HINDI = '8f5cbd43-4e5f-4061-9c23-d4e5f6a7b8c9';

const LANGUAGES = [
  { id: 1, value: 'en-GB' },
  { id: 2, value: 'en-IN' },
];

const voiceRow = (over: Record<string, unknown>) => ({
  id: KAVYA,
  name: 'Kavya',
  provider: 'google',
  languageId: 2,
  active: true,
  config: { voice_name: 'en-IN-Chirp3-HD-Kore', gender: 'Female' },
  ...over,
});

const CATALOG = [
  voiceRow({ id: SOFIA, name: 'Sofia', languageId: 1, config: {} }),
  voiceRow({ id: KAVYA, name: 'Kavya' }),
  voiceRow({ id: ROHAN, name: 'Rohan', config: { gender: 'male' } }),
  voiceRow({ id: HINDI, name: 'Ananya', languageId: 9 }),
];

const build = () => {
  const byId = (id: string) => CATALOG.find((v) => v.id === id) ?? null;
  const settings = {
    findOne: jest.fn().mockResolvedValue(null),
  };
  const changes = {
    find: jest.fn().mockResolvedValue([]),
  };
  const voices = {
    find: jest.fn(async ({ where }: { where: Record<string, any> }) => {
      if (where.active) {
        return CATALOG.filter((v) => v.active && v.languageId !== 9);
      }
      const ids: string[] = where.id?.value ?? [];
      return CATALOG.filter((v) => ids.includes(v.id));
    }),
    findOne: jest.fn(async ({ where }: { where: { id: string } }) =>
      byId(where.id),
    ),
  };
  const languages = { find: jest.fn().mockResolvedValue(LANGUAGES) };
  const users = {
    find: jest.fn().mockResolvedValue([{ id: 7, name: 'Asha' }]),
  };
  const tx = {
    settings: {
      findOne: jest.fn().mockResolvedValue(null),
      insert: jest.fn().mockResolvedValue(undefined),
      update: jest.fn().mockResolvedValue(undefined),
      delete: jest.fn().mockResolvedValue(undefined),
    },
    changes: { insert: jest.fn().mockResolvedValue(undefined) },
  };
  const manager = {
    getRepository: jest.fn((entity: unknown) =>
      entity === RoleplayLabVoiceSetting
        ? tx.settings
        : entity === RoleplayLabVoiceChange
          ? tx.changes
          : null,
    ),
  };
  const dataSource = {
    transaction: jest.fn(async (work: (m: typeof manager) => unknown) =>
      work(manager),
    ),
  };
  const preview = {
    generatePreview: jest
      .fn()
      .mockResolvedValue({ audioBuffer: Buffer.from('mp3'), provider: 'x' }),
  };
  const service = new RoleplayLabVoiceService(
    settings as never,
    changes as never,
    voices as never,
    languages as never,
    users as never,
    dataSource as never,
    preview as never,
  );
  return {
    service,
    settings,
    changes,
    voices,
    languages,
    users,
    tx,
    dataSource,
    preview,
  };
};

describe('RoleplayLabVoiceService', () => {
  describe('list', () => {
    it('lists the active English voices, Indian English first, without their config', async () => {
      const { service, voices, languages } = build();
      const listed = await service.list();
      expect(languages.find).toHaveBeenCalledWith({
        select: ['id', 'value'],
        where: [{ value: 'en' }, { value: Like('en-%') }],
      });
      expect(voices.find).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { active: true, languageId: In([1, 2]) },
        }),
      );
      expect(listed).toEqual([
        {
          id: KAVYA,
          name: 'Kavya',
          provider: 'google',
          language: 'en-IN',
          gender: 'female',
        },
        {
          id: ROHAN,
          name: 'Rohan',
          provider: 'google',
          language: 'en-IN',
          gender: 'male',
        },
        {
          id: SOFIA,
          name: 'Sofia',
          provider: 'google',
          language: 'en-GB',
          gender: null,
        },
      ]);
      expect(JSON.stringify(listed)).not.toContain('voice_name');
    });

    it('is empty when no English language exists', async () => {
      const { service, languages, voices } = build();
      languages.find.mockResolvedValue([]);
      await expect(service.list()).resolves.toEqual([]);
      expect(voices.find).not.toHaveBeenCalled();
    });
  });

  describe('set', () => {
    it('chooses a first voice and records the change from the default', async () => {
      const { service, tx } = build();
      await service.set('priya-exam-anxiety', KAVYA, 7);
      expect(tx.settings.findOne).toHaveBeenCalledWith({
        where: { roleplayId: 'priya-exam-anxiety' },
        lock: { mode: 'pessimistic_write' },
      });
      expect(tx.settings.insert).toHaveBeenCalledWith({
        roleplayId: 'priya-exam-anxiety',
        scenarioVoiceId: KAVYA,
        updatedByUserId: 7,
      });
      expect(tx.changes.insert).toHaveBeenCalledWith({
        roleplayId: 'priya-exam-anxiety',
        oldVoiceId: null,
        newVoiceId: KAVYA,
        changedByUserId: 7,
      });
    });

    it('swaps one voice for another', async () => {
      const { service, tx } = build();
      tx.settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      await service.set('priya-exam-anxiety', ROHAN, 7);
      expect(tx.settings.update).toHaveBeenCalledWith(
        { roleplayId: 'priya-exam-anxiety' },
        { scenarioVoiceId: ROHAN, updatedByUserId: 7 },
      );
      expect(tx.changes.insert).toHaveBeenCalledWith(
        expect.objectContaining({ oldVoiceId: KAVYA, newVoiceId: ROHAN }),
      );
    });

    it('goes back to the code default with null', async () => {
      const { service, tx } = build();
      tx.settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      await service.set('priya-exam-anxiety', null, 7);
      expect(tx.settings.delete).toHaveBeenCalledWith({
        roleplayId: 'priya-exam-anxiety',
      });
      expect(tx.changes.insert).toHaveBeenCalledWith(
        expect.objectContaining({ oldVoiceId: KAVYA, newVoiceId: null }),
      );
    });

    it('records nothing when the voice is the one it already has', async () => {
      const { service, tx } = build();
      tx.settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      await service.set('priya-exam-anxiety', KAVYA, 7);
      tx.settings.findOne.mockResolvedValue(null);
      await service.set('priya-exam-anxiety', null, 7);
      expect(tx.changes.insert).not.toHaveBeenCalled();
      expect(tx.settings.update).not.toHaveBeenCalled();
      expect(tx.settings.delete).not.toHaveBeenCalled();
    });

    it('is a 400 for a voice that is switched off, not English, or not there', async () => {
      const { service, voices, dataSource } = build();
      voices.findOne.mockResolvedValueOnce(voiceRow({ active: false }));
      await expect(
        service.set('priya-exam-anxiety', KAVYA, 7),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.set('priya-exam-anxiety', HINDI, 7),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.set(
          'priya-exam-anxiety',
          '00000000-0000-4000-8000-000000000000',
          7,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.set('priya-exam-anxiety', 'not-a-uuid', 7),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('is a 409 when someone chose a first voice at the same moment', async () => {
      const { service, tx } = build();
      tx.settings.insert.mockRejectedValue(
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );
      await expect(
        service.set('priya-exam-anxiety', KAVYA, 7),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('is a 404 for an id no roleplay could have', async () => {
      const { service, dataSource } = build();
      await expect(service.set('../../etc', KAVYA, 7)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });
  });

  describe('forRoleplay', () => {
    it('is the code default with no history for a roleplay never changed', async () => {
      const { service } = build();
      await expect(service.forRoleplay('priya-exam-anxiety')).resolves.toEqual({
        override: null,
        history: [],
      });
    });

    it('names the chosen voice and every change, newest first, with who made it', async () => {
      const { service, settings, changes, users } = build();
      settings.findOne.mockResolvedValue({ scenarioVoiceId: ROHAN });
      changes.find.mockResolvedValue([
        {
          oldVoiceId: KAVYA,
          newVoiceId: ROHAN,
          changedByUserId: 7,
          createdAt: new Date('2026-12-14T10:05:00Z'),
        },
        {
          oldVoiceId: null,
          newVoiceId: KAVYA,
          changedByUserId: 8,
          createdAt: new Date('2026-12-14T10:00:00Z'),
        },
      ]);
      const voice = await service.forRoleplay('priya-exam-anxiety');
      expect(changes.find).toHaveBeenCalledWith({
        where: { roleplayId: 'priya-exam-anxiety' },
        order: { createdAt: 'DESC' },
        take: 20,
      });
      expect(users.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: In([7, 8]) } }),
      );
      expect(voice).toEqual({
        override: {
          id: ROHAN,
          name: 'Rohan',
          provider: 'google',
          active: true,
        },
        history: [
          {
            oldVoice: { id: KAVYA, name: 'Kavya', provider: 'google' },
            newVoice: { id: ROHAN, name: 'Rohan', provider: 'google' },
            changedBy: { id: 7, name: 'Asha' },
            at: '2026-12-14T10:05:00.000Z',
          },
          {
            oldVoice: null,
            newVoice: { id: KAVYA, name: 'Kavya', provider: 'google' },
            changedBy: { id: 8, name: 'A former user' },
            at: '2026-12-14T10:00:00.000Z',
          },
        ],
      });
    });

    it('still reads when a voice row is gone', async () => {
      const { service, settings } = build();
      const gone = '00000000-0000-4000-8000-000000000000';
      settings.findOne.mockResolvedValue({ scenarioVoiceId: gone });
      const voice = await service.forRoleplay('priya-exam-anxiety');
      expect(voice.override).toEqual({
        id: gone,
        name: 'A removed voice',
        provider: '',
        active: false,
      });
    });
  });

  describe('overrideFor', () => {
    it('is the chosen voice with its config, and nothing more, for the dispatch', async () => {
      const { service, settings } = build();
      settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      await expect(service.overrideFor('priya-exam-anxiety')).resolves.toEqual({
        id: KAVYA,
        name: 'Kavya',
        provider: 'google',
        config: { voice_name: 'en-IN-Chirp3-HD-Kore', gender: 'Female' },
      });
    });

    it('is null without a choice, or when the voice was switched off since', async () => {
      const { service, settings, voices } = build();
      await expect(
        service.overrideFor('priya-exam-anxiety'),
      ).resolves.toBeNull();
      settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      voices.findOne.mockResolvedValueOnce(voiceRow({ active: false }));
      await expect(
        service.overrideFor('priya-exam-anxiety'),
      ).resolves.toBeNull();
    });

    it('is null when the config is too big to dispatch', async () => {
      const { service, settings, voices } = build();
      settings.findOne.mockResolvedValue({ scenarioVoiceId: KAVYA });
      voices.findOne.mockResolvedValueOnce(
        voiceRow({ config: { notes: 'x'.repeat(5_000) } }),
      );
      await expect(
        service.overrideFor('priya-exam-anxiety'),
      ).resolves.toBeNull();
    });
  });

  describe('previewAudio', () => {
    it('says the default line in the voice, in its own language', async () => {
      const { service, preview } = build();
      await expect(service.previewAudio(KAVYA)).resolves.toEqual(
        Buffer.from('mp3'),
      );
      expect(preview.generatePreview).toHaveBeenCalledWith({
        provider: 'google',
        config: { voice_name: 'en-IN-Chirp3-HD-Kore', gender: 'Female' },
        languageCode: 'en-IN',
        text: "Hello... sorry, is this the helpline? I wasn't sure whether to call.",
      });
    });

    it('says the given text', async () => {
      const { service, preview } = build();
      await service.previewAudio(KAVYA, '  Hi, I am calling about my exam.  ');
      expect(preview.generatePreview).toHaveBeenCalledWith(
        expect.objectContaining({ text: 'Hi, I am calling about my exam.' }),
      );
    });

    it('is a 404 for a voice the Lab cannot use', async () => {
      const { service, preview } = build();
      await expect(service.previewAudio(HINDI)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(preview.generatePreview).not.toHaveBeenCalled();
    });
  });

  describe('checkedRoleplayId', () => {
    it('takes a package name and refuses anything else', () => {
      expect(checkedRoleplayId('priya-exam-anxiety')).toBe(
        'priya-exam-anxiety',
      );
      for (const bad of ['', 'Priya', 'a/b', '..', 'a'.repeat(81)]) {
        expect(() => checkedRoleplayId(bad)).toThrow(NotFoundException);
      }
    });
  });
});
