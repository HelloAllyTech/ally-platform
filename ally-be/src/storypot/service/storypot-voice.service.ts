import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash } from 'node:crypto';
import { LlmUsageService } from 'src/analytics/service/llm-usage.service';
import { AppConfigService } from 'src/config/config.service';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import { LoggerService } from 'src/logger/logger.service';
import { In, Repository } from 'typeorm';
import { StorypotVoiceClip } from '../entity/storypot-voice-clip.entity';
import { oneSpaced } from '../storyboard/script';
import type { Storyboard } from '../storyboard/types';
import { storypotConfig } from '../storypot.config';
import { STORYPOT_ERROR } from '../storypot.constants';
import { SampleStorypotVoice } from '../voice/sample-voice';
import { SarvamStorypotVoice } from '../voice/sarvam-voice';
import {
  STORYPOT_VOICE_CENTS_PER_1000_CHARS,
  STORYPOT_VOICES,
  StorypotSpeech,
  StorypotVoice,
} from '../voice/storypot-voice';
import { StorypotCreditsService } from './storypot-credits.service';
import { StorypotSettingsService } from './storypot-settings.service';
import { StorypotStorageService } from './storypot-storage.service';

/** The voice starts a little after the scene does, and the scene holds a little after it ends. */
export const VOICE_LEAD_MS = 300;
export const VOICE_TAIL_MS = 500;

export interface SceneVoice {
  sceneId: string;
  clipId: string;
  durationMs: number;
}

/**
 * The spoken voice for a video's scenes. One clip per piece of narration, stored for the
 * organisation and found again by a hash of the words, language, voice and mode, so the
 * same words are never paid for twice and a silent sample clip never passes for a real one.
 */
@Injectable()
export class StorypotVoiceService {
  private readonly logger = LoggerService.getInstance(
    StorypotVoiceService.name,
  );

  constructor(
    @InjectRepository(StorypotVoiceClip)
    private readonly clips: Repository<StorypotVoiceClip>,
    private readonly storage: StorypotStorageService,
    private readonly credits: StorypotCreditsService,
    private readonly settings: StorypotSettingsService,
    private readonly config: AppConfigService,
    private readonly usage: LlmUsageService,
  ) {}

  mode(): 'sample' | 'live' {
    return storypotConfig.voiceMode();
  }

  private voiceKey(voice?: string | null): string {
    return voice && STORYPOT_VOICES[voice] ? voice : 'default';
  }

  private hash(text: string, language: string, voice: string): string {
    return createHash('sha256')
      .update(`${this.mode()}|${voice}|${language}|${oneSpaced(text)}`)
      .digest('hex');
  }

  /** The narration of each scene that has any, read defensively: the input may be anything. */
  private spoken(storyboard: unknown): { sceneId: string; text: string }[] {
    const scenes = (storyboard as { scenes?: unknown })?.scenes;
    if (!Array.isArray(scenes)) return [];
    return scenes.flatMap((scene) => {
      const text =
        typeof scene?.narration === 'string' ? oneSpaced(scene.narration) : '';
      return text && typeof scene?.id === 'string'
        ? [{ sceneId: scene.id as string, text }]
        : [];
    });
  }

  private language(storyboard: unknown): 'en' | 'hi' {
    return (storyboard as { language?: string })?.language === 'hi'
      ? 'hi'
      : 'en';
  }

  /** The stored clip for each scene that has one. */
  async forScenes(
    tenantId: string,
    storyboard: unknown,
    voice?: string | null,
  ): Promise<SceneVoice[]> {
    const spoken = this.spoken(storyboard);
    if (!spoken.length) return [];
    const key = this.voiceKey(voice);
    const language = this.language(storyboard);
    const hashes = spoken.map((s) => this.hash(s.text, language, key));
    const rows = await this.clips.find({
      where: { tenantId, hash: In(hashes) },
    });
    const byHash = new Map(rows.map((row) => [row.hash, row]));
    return spoken.flatMap((s, i) => {
      const clip = byHash.get(hashes[i]);
      return clip
        ? [{ sceneId: s.sceneId, clipId: clip.id, durationMs: clip.durationMs }]
        : [];
    });
  }

  /** What the page shows: is the voice ready, and which clip plays in which scene. */
  async status(
    tenantId: string,
    storyboard: Storyboard,
    voice?: string | null,
  ) {
    const clips = await this.forScenes(tenantId, storyboard, voice);
    const have = new Set(clips.map((c) => c.sceneId));
    const missing = this.spoken(storyboard).filter((s) => !have.has(s.sceneId));
    return {
      mode: this.mode(),
      ready: missing.length === 0,
      missingScenes: missing.length,
      clips,
    };
  }

  private provider(): StorypotVoice {
    if (this.mode() === 'sample') return new SampleStorypotVoice();
    const key = this.config.voicePreview.sarvamApiKey;
    if (!key) throw new Error('No key is set for the voice service.');
    return new SarvamStorypotVoice(key);
  }

  /**
   * Speaks every scene that has no clip yet. One retry per scene; if a scene still fails,
   * the person is told, nothing is charged for it, and no silent stand-in is used. Clips
   * already made are kept, so trying again only speaks what is missing.
   */
  async make(
    tenantId: string,
    userId: number,
    storyboard: Storyboard,
    voice?: string | null,
  ): Promise<{ made: number }> {
    const key = this.voiceKey(voice);
    const language = this.language(storyboard);
    const have = new Set(
      (await this.forScenes(tenantId, storyboard, key)).map((c) => c.sceneId),
    );
    const todo = new Map<string, string>(); // hash -> text (the same words are spoken once)
    for (const s of this.spoken(storyboard)) {
      if (!have.has(s.sceneId))
        todo.set(this.hash(s.text, language, key), s.text);
    }
    if (!todo.size) return { made: 0 };

    let provider: StorypotVoice;
    try {
      provider = this.provider();
    } catch (error) {
      throw this.failed((error as Error).message);
    }
    let characters = 0;
    for (const [hash, text] of todo) {
      let speech: StorypotSpeech | undefined;
      let lastError = '';
      for (let attempt = 1; attempt <= 2 && !speech; attempt++) {
        try {
          speech = await provider.speak(text, language, key);
        } catch (error) {
          lastError = (error as Error).message;
        }
      }
      if (!speech) {
        await this.charge(tenantId, characters);
        throw this.failed(lastError);
      }
      const storageKey = this.storage.newKey(tenantId, 'voice', 'wav');
      await this.storage.put(tenantId, storageKey, speech.wav, 'audio/wav');
      await this.clips
        .createQueryBuilder()
        .insert()
        .values({
          tenantId,
          hash,
          language,
          voice: key,
          mode: this.mode(),
          provider: speech.provider,
          model: speech.model,
          characters: text.length,
          durationMs: speech.durationMs,
          storageKey,
          createdBy: userId,
        })
        .orIgnore()
        .execute();
      if (this.mode() === 'live') {
        characters += text.length;
        void this.usage.record({
          service: 'tts',
          provider: speech.provider,
          model: speech.model,
          task: LlmTask.STORYPOT_VOICE,
          characters: text.length,
          tenantId,
        });
      }
    }
    await this.charge(tenantId, characters);
    return { made: todo.size };
  }

  private async charge(tenantId: string, characters: number): Promise<void> {
    if (characters <= 0) return;
    const { creditsPerAiCent } = await this.settings.get('prices');
    const cents = (characters / 1000) * STORYPOT_VOICE_CENTS_PER_1000_CHARS;
    await this.credits.aiCost(
      tenantId,
      Math.ceil(cents * creditsPerAiCent),
      'Voice for a video',
    );
  }

  private failed(reason: string): ServiceUnavailableException {
    // The reason is for Ally's logs. It holds no script text and no key.
    this.logger.warn(`Storypot voice failed: ${reason.slice(0, 200)}`);
    return new ServiceUnavailableException({
      message:
        'The voice could not be made just now. Your video is saved as it was. Please try again in a minute.',
      errorCode: STORYPOT_ERROR.voiceFailed,
    });
  }

  /** One clip's sound, for the organisation it belongs to. */
  async file(tenantId: string, clipId: string): Promise<Buffer | null> {
    const clip = await this.clips.findOne({ where: { id: clipId, tenantId } });
    return clip ? this.storage.get(tenantId, clip.storageKey) : null;
  }
}
