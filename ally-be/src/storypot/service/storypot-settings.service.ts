import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { StorypotSetting } from '../entity/storypot-setting.entity';
import {
  STORYPOT_DEFAULT_SETTINGS,
  STORYPOT_SETTING_KEYS,
  StorypotSettingKey,
  StorypotSettingValues,
} from '../storypot.constants';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function wholeNumber(value: unknown, name: string, max: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > max
  ) {
    throw new BadRequestException(
      `${name} must be a whole number from 0 to ${max}.`,
    );
  }
  return value;
}

function bool(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') {
    throw new BadRequestException(`${name} must be on or off.`);
  }
  return value;
}

/**
 * Platform-wide Storypot settings (prices, switches, safety rules, styles, templates, model
 * names). Stored values are checked field by field on the way in and merged over the defaults
 * on the way out, so a missing row or a missing field always has a safe value.
 */
@Injectable()
export class StorypotSettingsService {
  constructor(
    @InjectRepository(StorypotSetting)
    private readonly settings: Repository<StorypotSetting>,
  ) {}

  async get<K extends StorypotSettingKey>(
    key: K,
  ): Promise<StorypotSettingValues[K]> {
    const row = await this.settings.findOne({ where: { key } });
    const fallback = STORYPOT_DEFAULT_SETTINGS[key];
    if (!row) return structuredClone(fallback);
    if (Array.isArray(fallback)) {
      return (
        Array.isArray(row.value) ? row.value : fallback
      ) as StorypotSettingValues[K];
    }
    const stored = isObject(row.value) ? row.value : {};
    const merged: Record<string, unknown> = {
      ...structuredClone(fallback),
      ...stored,
    };
    for (const [name, value] of Object.entries(fallback as object)) {
      if (isObject(value) && isObject(stored[name])) {
        merged[name] = { ...value, ...(stored[name] as object) };
      }
    }
    return merged as unknown as StorypotSettingValues[K];
  }

  async all(): Promise<StorypotSettingValues> {
    const out: Record<string, unknown> = {};
    for (const key of STORYPOT_SETTING_KEYS) out[key] = await this.get(key);
    return out as unknown as StorypotSettingValues;
  }

  /** True when renders and shares must not start. */
  async isStopped(): Promise<boolean> {
    return (await this.get('switches')).stopAll;
  }

  async set<K extends StorypotSettingKey>(
    key: K,
    raw: unknown,
    staffUserId: number,
  ): Promise<StorypotSettingValues[K]> {
    const value = this.validate(key, raw);
    await this.settings.save(
      this.settings.create({ key, value, updatedBy: staffUserId }),
    );
    return this.get(key);
  }

  private validate(key: StorypotSettingKey, raw: unknown): unknown {
    switch (key) {
      case 'prices': {
        if (!isObject(raw))
          throw new BadRequestException('Prices are missing.');
        return {
          startingCredits: wholeNumber(
            raw.startingCredits,
            'Starting credits',
            100000,
          ),
          finalVideo: wholeNumber(raw.finalVideo, 'Final video price', 10000),
          extraLanguage: wholeNumber(
            raw.extraLanguage,
            'Extra language price',
            10000,
          ),
          creditsPerAiCent: wholeNumber(
            raw.creditsPerAiCent,
            'Credits per cent of AI cost',
            1000,
          ),
        };
      }
      case 'switches': {
        if (!isObject(raw) || !isObject(raw.realPosting)) {
          throw new BadRequestException('Switches are missing.');
        }
        return {
          stopAll: bool(raw.stopAll, 'Stop all'),
          rendering: bool(raw.rendering, 'Making videos'),
          websiteReading: bool(raw.websiteReading, 'Website reading'),
          realPosting: {
            instagram: bool(raw.realPosting.instagram, 'Instagram posting'),
            facebook: bool(raw.realPosting.facebook, 'Facebook posting'),
            linkedin: bool(raw.realPosting.linkedin, 'LinkedIn posting'),
          },
        };
      }
      case 'safety_rules': {
        if (
          !isObject(raw) ||
          !Array.isArray(raw.blockedPhrases) ||
          !isObject(raw.strictTopics)
        ) {
          throw new BadRequestException('Safety rules are missing.');
        }
        const phrases = raw.blockedPhrases
          .filter((p): p is string => typeof p === 'string')
          .map((p) => p.trim().slice(0, 120))
          .filter(Boolean);
        if (phrases.length > 200) {
          throw new BadRequestException('Keep the list to 200 phrases.');
        }
        return {
          blockedPhrases: [...new Set(phrases)],
          strictTopics: {
            health: bool(raw.strictTopics.health, 'Health checks'),
            mentalHealth: bool(
              raw.strictTopics.mentalHealth,
              'Mental health checks',
            ),
            children: bool(raw.strictTopics.children, 'Children checks'),
          },
        };
      }
      case 'styles':
      case 'templates': {
        const known = STORYPOT_DEFAULT_SETTINGS[key] as {
          id: string;
          name: string;
        }[];
        if (!Array.isArray(raw))
          throw new BadRequestException('The list is missing.');
        // Only on/off can change. Names and the set of items come from code.
        return known.map((item) => {
          const sent = raw.find((r) => isObject(r) && r.id === item.id);
          return {
            ...item,
            enabled: isObject(sent) ? bool(sent.enabled, item.name) : true,
          };
        });
      }
      case 'models': {
        if (!isObject(raw))
          throw new BadRequestException('Model names are missing.');
        const name = (value: unknown, label: string) => {
          if (
            typeof value !== 'string' ||
            !/^claude-[a-z0-9.-]{3,60}$/.test(value)
          ) {
            throw new BadRequestException(
              `${label} must be a Claude model name.`,
            );
          }
          return value;
        };
        return {
          writer: name(raw.writer, 'The writing model'),
          helper: name(raw.helper, 'The helper model'),
        };
      }
    }
  }
}
