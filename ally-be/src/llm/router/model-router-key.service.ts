import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CryptoService } from 'src/common/service/crypto.service';
import { LoggerService } from 'src/logger/logger.service';
import { GlobalSettingsRepository } from 'src/settings/repository/global-settings.repository';

/** The `global_settings` row holding the OpenRouter key set from Assistants admin. */
export const MODEL_ROUTER_KEY_SETTING = 'model_router_key';

/** Marks a value this service wrote, so a future key rotation can tell versions apart. */
const KEY_CIPHER_PREFIX = 'mrenc:v1:';

const CACHE_MS = 60_000;

export type ModelRouterKeySource = 'screen' | 'env' | 'none';

/** What anyone may see about the key: never the key itself. */
export interface ModelRouterKeyStatus {
  source: ModelRouterKeySource;
  /** The last 4 characters, for recognising which key is in use. */
  last4: string | null;
  setBy: number | null;
  setAt: string | null;
  /** Whether a key set on the screen can be stored here (an encryption key is configured). */
  canStore: boolean;
}

/** OpenRouter's answer about the key (`GET /key`), credit figures only. */
export interface ModelRouterKeyTest {
  ok: boolean;
  /** The key's credit limit in USD, or null for no limit. */
  limit: number | null;
  /** USD used so far on this key. */
  usage: number | null;
  /** USD left before the limit, or null for no limit. */
  remaining: number | null;
  /** A short reason when `ok` is false, never the key or OpenRouter's raw body. */
  error?: string;
}

interface StoredKey {
  enc: string;
  last4: string;
  setBy: number;
  setAt: string;
}

/**
 * MESH1: the OpenRouter key Ally admins set from Assistants admin → Models & routing.
 *
 * Stored encrypted (AES-256-GCM, `CryptoService`) in `global_settings`, with the last 4
 * characters, who set it and when. Decrypted only in memory, only to call OpenRouter: never
 * returned by an endpoint, never logged, never put in the route ticket, never sent to a model.
 * ally-ai fetches it from ally-be's internal endpoint (service key), never from the ticket.
 *
 * Source order: the screen's key, then the `OPENROUTER_API_KEY` env var, then none (the router
 * can't route). Encrypted with `MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY`, falling back to the
 * WhatsApp credentials key so an environment that can store WhatsApp tokens can store this.
 */
@Injectable()
export class ModelRouterKeyService {
  private readonly logger = LoggerService.getInstance(
    ModelRouterKeyService.name,
  );
  private cache?: { at: number; stored: StoredKey | null; plain?: string };

  constructor(
    private readonly config: ConfigService,
    private readonly globalSettings: GlobalSettingsRepository,
    private readonly crypto: CryptoService,
  ) {}

  private get encryptionKey(): string | undefined {
    return (
      this.config.get<string>('MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY') ||
      this.config.get<string>('WHATSAPP_CREDENTIALS_ENCRYPTION_KEY') ||
      undefined
    );
  }

  private get envKey(): string | undefined {
    return this.config.get<string>('OPENROUTER_API_KEY') || undefined;
  }

  baseUrl(): string {
    return (
      this.config.get<string>('OPENROUTER_BASE_URL') ||
      'https://openrouter.ai/api/v1'
    );
  }

  /** The key to call OpenRouter with, or undefined when none is set. Never log the result. */
  async apiKey(): Promise<string | undefined> {
    const stored = await this.stored();
    if (stored) {
      if (this.cache?.plain) return this.cache.plain;
      const plain = await this.decrypt(stored);
      if (plain) {
        if (this.cache) this.cache.plain = plain;
        return plain;
      }
    }
    return this.envKey;
  }

  async status(): Promise<ModelRouterKeyStatus> {
    const stored = await this.stored();
    const canStore = Boolean(this.encryptionKey);
    if (stored) {
      return {
        source: 'screen',
        last4: stored.last4,
        setBy: stored.setBy,
        setAt: stored.setAt,
        canStore,
      };
    }
    const env = this.envKey;
    return {
      source: env ? 'env' : 'none',
      last4: env ? env.slice(-4) : null,
      setBy: null,
      setAt: null,
      canStore,
    };
  }

  /** Whether a key can be stored here (an encryption key is configured). */
  canStore(): boolean {
    return Boolean(this.encryptionKey);
  }

  /**
   * A pasted key, checked and encrypted for storage (MESH2 reuses this for a builder's own key).
   * Throws a plain-words 400 when it doesn't look like a key or can't be stored here.
   */
  async encryptKey(apiKey: string): Promise<{ enc: string; last4: string }> {
    const key = apiKey.trim();
    if (key.length < 20 || /\s/.test(key)) {
      throw new BadRequestException(
        'That does not look like an OpenRouter key. Copy the whole key from openrouter.ai → Keys.',
      );
    }
    const encryptionKey = this.encryptionKey;
    if (!encryptionKey) {
      throw new BadRequestException(
        'This environment cannot store keys yet: no credentials encryption key is set. Ask an engineer to set MODEL_ROUTER_CREDENTIALS_ENCRYPTION_KEY.',
      );
    }
    return {
      enc: KEY_CIPHER_PREFIX + (await this.crypto.encrypt(key, encryptionKey)),
      last4: key.slice(-4),
    };
  }

  /** A stored key back in memory, or undefined when it can't be read. Never log the result. */
  async decryptKey(enc: string): Promise<string | undefined> {
    return this.decrypt({ enc, last4: '', setBy: 0, setAt: '' });
  }

  async set(apiKey: string, userId: number): Promise<ModelRouterKeyStatus> {
    const key = apiKey.trim();
    const encrypted = await this.encryptKey(key);
    const stored: StoredKey = {
      enc: encrypted.enc,
      last4: encrypted.last4,
      setBy: userId,
      setAt: new Date().toISOString(),
    };
    const existing = await this.globalSettings.findOne({
      where: { name: MODEL_ROUTER_KEY_SETTING },
    });
    const value = stored as unknown as Record<string, any>;
    if (existing) {
      await this.globalSettings.update(
        { id: existing.id },
        { value, updatedBy: userId },
      );
    } else {
      await this.globalSettings.save(
        this.globalSettings.create({
          name: MODEL_ROUTER_KEY_SETTING,
          value,
          createdBy: userId,
          updatedBy: userId,
        }),
      );
    }
    this.cache = { at: Date.now(), stored, plain: key };
    this.logger.warn(
      `OpenRouter key ${existing ? 'replaced' : 'set'} from Assistants admin (ending ${stored.last4}, user ${userId})`,
    );
    return this.status();
  }

  async remove(userId: number): Promise<ModelRouterKeyStatus> {
    await this.globalSettings.delete({ name: MODEL_ROUTER_KEY_SETTING });
    this.cache = { at: Date.now(), stored: null };
    this.logger.warn(
      `OpenRouter key removed from Assistants admin (user ${userId})`,
    );
    return this.status();
  }

  /** Ask OpenRouter about the key in use: its limit and what's left. */
  async test(): Promise<ModelRouterKeyTest> {
    return this.testKey(await this.apiKey());
  }

  /** Ask OpenRouter about one key (`GET /key`): one tiny call, no model. */
  async testKey(key: string | undefined): Promise<ModelRouterKeyTest> {
    const none = { limit: null, usage: null, remaining: null };
    if (!key) return { ok: false, ...none, error: 'No key is set.' };
    try {
      const response = await fetch(`${this.baseUrl()}/key`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401 || response.status === 403) {
        return { ok: false, ...none, error: 'OpenRouter refused this key.' };
      }
      // MESH2: a key with no credit left (OpenRouter's 402) is refused on every call.
      if (response.status === 402) {
        return {
          ok: false,
          ...none,
          error: 'This key has no credit left on OpenRouter.',
        };
      }
      if (!response.ok) {
        return {
          ok: false,
          ...none,
          error: `OpenRouter answered ${response.status}.`,
        };
      }
      const body = (await response.json()) as { data?: Record<string, any> };
      const num = (v: unknown) => (typeof v === 'number' ? v : null);
      if (
        num(body.data?.limit) !== null &&
        num(body.data?.limit_remaining) === 0
      ) {
        return {
          ok: false,
          limit: num(body.data?.limit),
          usage: num(body.data?.usage),
          remaining: 0,
          error: 'This key has reached its spending limit on OpenRouter.',
        };
      }
      return {
        ok: true,
        limit: num(body.data?.limit),
        usage: num(body.data?.usage),
        remaining: num(body.data?.limit_remaining),
      };
    } catch (error) {
      return {
        ok: false,
        ...none,
        error:
          error instanceof Error && error.name === 'TimeoutError'
            ? 'OpenRouter did not answer in 10 seconds.'
            : 'OpenRouter could not be reached.',
      };
    }
  }

  private async stored(): Promise<StoredKey | null> {
    const now = Date.now();
    if (this.cache && now - this.cache.at < CACHE_MS) return this.cache.stored;
    try {
      const row = await this.globalSettings.findOne({
        where: { name: MODEL_ROUTER_KEY_SETTING },
      });
      const value = row?.value as Partial<StoredKey> | undefined;
      const stored =
        value && typeof value.enc === 'string'
          ? {
              enc: value.enc,
              last4: String(value.last4 ?? ''),
              setBy: Number(value.setBy ?? 0),
              setAt: String(value.setAt ?? ''),
            }
          : null;
      const plain =
        this.cache?.stored?.enc === stored?.enc ? this.cache?.plain : undefined;
      this.cache = { at: now, stored, plain };
      return stored;
    } catch (error) {
      this.logger.warn(
        `OpenRouter key row unavailable; keeping the last known (${
          error instanceof Error ? error.name : 'error'
        })`,
      );
      return this.cache?.stored ?? null;
    }
  }

  private async decrypt(stored: StoredKey): Promise<string | undefined> {
    const encryptionKey = this.encryptionKey;
    if (!stored.enc.startsWith(KEY_CIPHER_PREFIX) || !encryptionKey) {
      this.logger.error('Stored OpenRouter key unreadable: using the env key');
      return undefined;
    }
    try {
      return await this.crypto.decrypt(
        stored.enc.slice(KEY_CIPHER_PREFIX.length),
        encryptionKey,
      );
    } catch {
      this.logger.error(
        'Stored OpenRouter key failed to decrypt: using the env key',
      );
      return undefined;
    }
  }
}
