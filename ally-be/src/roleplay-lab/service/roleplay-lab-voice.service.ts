import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Like, Repository } from 'typeorm';
import { Languages } from 'src/language/entity/languages.entity';
import { ScenarioVoices } from 'src/learn/entity/scenario-voices.entity';
import { LoggerService } from 'src/logger/logger.service';
import { User } from 'src/user/entity/user.entity';
import { VoicePreviewService } from 'src/voice-preview/voice-preview.service';
import {
  ROLEPLAY_LAB_LIMITS,
  ROLEPLAY_LAB_ROLEPLAY_ID_MAX,
  ROLEPLAY_LAB_ROLEPLAY_ID_PATTERN,
  ROLEPLAY_LAB_VOICE_PREVIEW_TEXT,
} from '../constants/roleplay-lab.constants';
import { RoleplayLabVoiceChange } from '../entity/roleplay-lab-voice-change.entity';
import { RoleplayLabVoiceSetting } from '../entity/roleplay-lab-voice-setting.entity';
import {
  RoleplayLabDispatchVoice,
  RoleplayLabPerson,
  RoleplayLabRoleplayVoice,
  RoleplayLabVoiceOption,
  RoleplayLabVoiceRef,
} from '../type/roleplay-lab.types';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Postgres' unique_violation: two people chose a first voice for one roleplay at once. */
const UNIQUE_VIOLATION = '23505';

/** Indian-English voices first: the Lab's characters are mostly Indian callers. */
const LANGUAGE_ORDER = ['en-IN'];

const iso = (d: Date) => new Date(d).toISOString();

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** A voice the Lab can use: an active `scenario_voices` row in an English language. */
interface UsableVoice {
  voice: ScenarioVoices;
  /** `en-IN`. */
  language: string;
}

/**
 * The Roleplay Lab's voices (the private repo's roleplay-lab/docs/roleplay-lab.md). Every
 * roleplay speaks with a code default (its `VoiceSpec` in ally-ai-learn);
 * anyone with the Lab toggle can give a roleplay another English voice from
 * the voice catalog (`scenario_voices`), or put it back to the default. The
 * choice is used from the next call (session start puts it in the dispatch),
 * and every change is kept: who, when, from and to.
 */
@Injectable()
export class RoleplayLabVoiceService {
  private readonly logger = LoggerService.getInstance(
    RoleplayLabVoiceService.name,
  );

  constructor(
    @InjectRepository(RoleplayLabVoiceSetting)
    private readonly settings: Repository<RoleplayLabVoiceSetting>,
    @InjectRepository(RoleplayLabVoiceChange)
    private readonly changes: Repository<RoleplayLabVoiceChange>,
    @InjectRepository(ScenarioVoices)
    private readonly voices: Repository<ScenarioVoices>,
    @InjectRepository(Languages)
    private readonly languages: Repository<Languages>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly dataSource: DataSource,
    private readonly preview: VoicePreviewService,
  ) {}

  /** The active English voices, Indian English first, then by language and name. */
  async list(): Promise<RoleplayLabVoiceOption[]> {
    const languages = await this.englishLanguages();
    if (!languages.size) return [];
    const rows = await this.voices.find({
      select: ['id', 'name', 'provider', 'languageId', 'config'],
      where: { active: true, languageId: In([...languages.keys()]) },
    });
    return rows
      .map((voice) => ({
        id: voice.id,
        name: voice.name,
        provider: voice.provider,
        language: languages.get(voice.languageId) ?? '',
        gender: genderOf(voice.config),
      }))
      .sort(
        (a, b) =>
          rank(a.language) - rank(b.language) ||
          a.language.localeCompare(b.language) ||
          a.name.localeCompare(b.name),
      );
  }

  /** A roleplay's chosen voice, if any, and its last changes, newest first. */
  async forRoleplay(roleplayId: string): Promise<RoleplayLabRoleplayVoice> {
    const id = checkedRoleplayId(roleplayId);
    const [setting, recent] = await Promise.all([
      this.settings.findOne({ where: { roleplayId: id } }),
      this.changes.find({
        where: { roleplayId: id },
        order: { createdAt: 'DESC' },
        take: ROLEPLAY_LAB_LIMITS.VOICE_HISTORY_MAX,
      }),
    ]);
    const voiceIds = [
      setting?.scenarioVoiceId,
      ...recent.flatMap((c) => [c.oldVoiceId, c.newVoiceId]),
    ].filter((v): v is string => !!v);
    const [voices, names] = await Promise.all([
      this.voicesById(voiceIds),
      this.namesOf(recent.map((c) => c.changedByUserId)),
    ]);
    const ref = (voiceId: string | null): RoleplayLabVoiceRef | null => {
      if (!voiceId) return null;
      const voice = voices.get(voiceId);
      return voice
        ? { id: voice.id, name: voice.name, provider: voice.provider }
        : { id: voiceId, name: 'A removed voice', provider: '' };
    };
    const chosen = setting ? voices.get(setting.scenarioVoiceId) : undefined;
    return {
      override: setting
        ? {
            ...(ref(setting.scenarioVoiceId) as RoleplayLabVoiceRef),
            active: !!chosen?.active,
          }
        : null,
      history: recent.map((change) => ({
        oldVoice: ref(change.oldVoiceId),
        newVoice: ref(change.newVoiceId),
        changedBy: this.person(change.changedByUserId, names),
        at: iso(change.createdAt),
      })),
    };
  }

  /**
   * Give a roleplay a voice from the catalog, or (null) put it back to its code
   * default, and record the change. Choosing the voice it already has changes
   * nothing. The caller checks the roleplay is one the worker serves.
   */
  async set(
    roleplayId: string,
    voiceId: string | null,
    userId: number,
  ): Promise<RoleplayLabRoleplayVoice> {
    const id = checkedRoleplayId(roleplayId);
    if (voiceId !== null && !(await this.usable(voiceId))) {
      throw new BadRequestException(
        "That voice isn't an active English voice in the voice catalog.",
      );
    }
    let changed = false;
    try {
      changed = await this.dataSource.transaction(async (manager) => {
        const settings = manager.getRepository(RoleplayLabVoiceSetting);
        const current = await settings.findOne({
          where: { roleplayId: id },
          lock: { mode: 'pessimistic_write' },
        });
        const oldVoiceId = current?.scenarioVoiceId ?? null;
        if (oldVoiceId === voiceId) return false;
        if (voiceId === null) {
          await settings.delete({ roleplayId: id });
        } else if (current) {
          await settings.update(
            { roleplayId: id },
            { scenarioVoiceId: voiceId, updatedByUserId: userId },
          );
        } else {
          await settings.insert({
            roleplayId: id,
            scenarioVoiceId: voiceId,
            updatedByUserId: userId,
          });
        }
        await manager.getRepository(RoleplayLabVoiceChange).insert({
          roleplayId: id,
          oldVoiceId,
          newVoiceId: voiceId,
          changedByUserId: userId,
        });
        return true;
      });
    } catch (error) {
      if ((error as { code?: string })?.code === UNIQUE_VIOLATION) {
        throw new ConflictException(
          "Someone changed this roleplay's voice just now. Reload and try again.",
        );
      }
      throw error;
    }
    if (changed) {
      this.logger.info(
        `Roleplay Lab: ${id} now speaks with ${voiceId ?? 'its code default'} (user ${userId})`,
      );
    }
    return this.forRoleplay(id);
  }

  /** The `scenario_voices` id staff chose for a roleplay, if any (not checked for use). */
  async chosenVoiceId(roleplayId: string): Promise<string | null> {
    const setting = await this.settings.findOne({ where: { roleplayId } });
    return setting?.scenarioVoiceId ?? null;
  }

  /**
   * The voice to put in a session's dispatch: the roleplay's chosen voice while
   * it is still an active English voice whose config fits the dispatch; else
   * null (the code default).
   */
  async overrideFor(
    roleplayId: string,
  ): Promise<RoleplayLabDispatchVoice | null> {
    const setting = await this.settings.findOne({ where: { roleplayId } });
    if (!setting) return null;
    const usable = await this.usable(setting.scenarioVoiceId);
    if (!usable) {
      this.logger.warn(
        `Roleplay Lab: ${roleplayId}'s chosen voice ${setting.scenarioVoiceId} is no longer an active English voice; playing the code default`,
      );
      return null;
    }
    const { voice } = usable;
    const config = isPlainObject(voice.config) ? voice.config : {};
    if (
      JSON.stringify(config).length > ROLEPLAY_LAB_LIMITS.VOICE_CONFIG_CHARS_MAX
    ) {
      this.logger.warn(
        `Roleplay Lab: voice ${voice.id}'s config is too big for the dispatch; playing the code default`,
      );
      return null;
    }
    // Within the worker's own bounds (LabVoiceChoice), which drops a voice past them.
    return {
      id: voice.id,
      name: voice.name.slice(0, 120),
      provider: voice.provider.slice(0, 40),
      config,
    };
  }

  /** A short sample of a catalog voice the Lab can use, as mp3 bytes. */
  async previewAudio(voiceId: string, text?: string): Promise<Buffer> {
    const usable = await this.usable(voiceId);
    if (!usable) {
      throw new NotFoundException(
        'No active English voice with that id in the voice catalog.',
      );
    }
    const { audioBuffer } = await this.preview.generatePreview({
      provider: usable.voice.provider,
      config: isPlainObject(usable.voice.config) ? usable.voice.config : {},
      languageCode: usable.language,
      text:
        (text ?? '')
          .trim()
          .slice(0, ROLEPLAY_LAB_LIMITS.VOICE_PREVIEW_TEXT_MAX) ||
        ROLEPLAY_LAB_VOICE_PREVIEW_TEXT,
    });
    return audioBuffer;
  }

  // -- internals ---------------------------------------------------------------

  /** English languages (`en`, `en-IN`, `en-GB`…) by id. */
  private async englishLanguages(): Promise<Map<number, string>> {
    const rows = await this.languages.find({
      select: ['id', 'value'],
      where: [{ value: 'en' }, { value: Like('en-%') }],
    });
    return new Map(rows.map((row) => [row.id, row.value]));
  }

  private async usable(voiceId: string): Promise<UsableVoice | null> {
    if (!UUID.test(voiceId ?? '')) return null;
    const voice = await this.voices.findOne({
      select: ['id', 'name', 'provider', 'languageId', 'config', 'active'],
      where: { id: voiceId },
    });
    if (!voice?.active) return null;
    const language = (await this.englishLanguages()).get(voice.languageId);
    return language ? { voice, language } : null;
  }

  private async voicesById(
    ids: string[],
  ): Promise<Map<string, ScenarioVoices>> {
    const wanted = [...new Set(ids)];
    if (!wanted.length) return new Map();
    const rows = await this.voices.find({
      select: ['id', 'name', 'provider', 'active'],
      where: { id: In(wanted) },
    });
    return new Map(rows.map((row) => [row.id, row]));
  }

  private async namesOf(
    ids: Array<number | null>,
  ): Promise<Map<number, string>> {
    const wanted = [...new Set(ids.filter((id): id is number => !!id))];
    if (!wanted.length) return new Map();
    const users = await this.users.find({
      where: { id: In(wanted) },
      select: ['id', 'name'],
    });
    return new Map(users.map((u) => [u.id, u.name || `User ${u.id}`]));
  }

  private person(
    id: number | null,
    names: Map<number, string>,
  ): RoleplayLabPerson | null {
    if (!id) return null;
    return { id, name: names.get(id) ?? 'A former user' };
  }
}

/** The roleplay id, or a 404 for one no roleplay could have. */
export function checkedRoleplayId(roleplayId: string): string {
  const id = (roleplayId ?? '').trim();
  if (
    id.length > ROLEPLAY_LAB_ROLEPLAY_ID_MAX ||
    !ROLEPLAY_LAB_ROLEPLAY_ID_PATTERN.test(id)
  ) {
    throw new NotFoundException('No such roleplay in the Lab.');
  }
  return id;
}

function genderOf(config: unknown): string | null {
  const gender = isPlainObject(config) ? config.gender : undefined;
  return typeof gender === 'string' && gender.trim()
    ? gender.trim().toLowerCase()
    : null;
}

function rank(language: string): number {
  const at = LANGUAGE_ORDER.indexOf(language);
  return at < 0 ? LANGUAGE_ORDER.length : at;
}
