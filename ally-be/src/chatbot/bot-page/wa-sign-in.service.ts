import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomInt } from 'crypto';
import { DataSource } from 'typeorm';
import { RedisService } from '../../redis/service/redis.service';
import { isSamePhone, phoneDigits } from '../../whatsapp/util/phone';
import { ChatbotAudienceKind } from '../enum/chatbot.enum';
import { SWITCHES, switchOn } from '../safety/switches';

/**
 * WA-C §4 rules (SECURITY-WA-C.md, approved 2 Dec 2026): 6 characters with no look-alikes, valid
 * 10 minutes, single use, tied to the browser that asked, accepted only from a number on the
 * assistant's access list, and rate-limited per browser and per number.
 */
export const WA_SIGN_IN = {
  alphabet: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  length: 6,
  ttlSeconds: 600,
  /** Codes one browser may ask for per window. */
  perBrowser: 5,
  /** Verify messages one number may send per window. */
  perNumber: 5,
  windowSeconds: 900,
  /** At most one fixed reply per number per this many seconds. */
  replyEverySeconds: 60,
  /** Meta's message ids already handled, so a redelivery does nothing. */
  seenSeconds: 86_400,
} as const;

/** The verification number's Meta id, and its digits for the wa.me link. */
export const WA_SIGN_IN_ENV = {
  numberId: 'WHATSAPP_VERIFY_PHONE_NUMBER_ID',
  displayNumber: 'WHATSAPP_VERIFY_DISPLAY_NUMBER',
  platformNumberId: 'WHATSAPP_PHONE_NUMBER_ID',
} as const;

// COPY: approved 2 Dec 2026 (TEXTS-WA-C.md). The ready message WhatsApp opens with; the code is added.
export const WA_SIGN_IN_MESSAGE = 'Verify my number · ';

/** The whole message, case and spacing aside: "Verify my number · K7F2QX". */
const VERIFY_MESSAGE =
  /^\s*verify\s+my\s+number\s*[·•.:\-–]?\s*([A-Za-z0-9]{6})\s*$/i;

/** The code in a verify message, or null when the message isn't one. */
export function verifyCodeIn(text: string | null | undefined): string | null {
  const m = VERIFY_MESSAGE.exec(text ?? '');
  return m ? m[1].toUpperCase() : null;
}

interface Grant {
  chatbotId: string;
  visitorId: string;
  exp: number;
}

/** A sign-in proven on WhatsApp, waiting for the browser to collect it. */
export interface WaSignedIn {
  chatbotId: string;
  phone: string;
}

/**
 * WA-C §4: signing in on the chat page by a WhatsApp message. The page asks for a code (`start`),
 * which is stored for 10 minutes against its browser. The WhatsApp handler takes it, once
 * (`redeem`), checks the sender is listed (`listed`) and marks the browser signed in
 * (`markSignedIn`); the page's next session request collects that (`collect`), once. Only hashes of
 * numbers are used in keys.
 */
@Injectable()
export class WaSignInService {
  constructor(
    private readonly redis: RedisService,
    private readonly dataSource: DataSource,
    @Optional() private readonly config?: ConfigService,
  ) {}

  /** On, and with a number people can message. */
  enabled(): boolean {
    return switchOn(this.config, SWITCHES.waSignIn) && !!this.displayNumber();
  }

  /** The verification number's Meta id: its own setting, else the platform number. */
  verifyNumberId(): string | null {
    const own = this.config?.get<string>(WA_SIGN_IN_ENV.numberId)?.trim();
    const platform = this.config
      ?.get<string>(WA_SIGN_IN_ENV.platformNumberId)
      ?.trim();
    return own || platform || null;
  }

  displayNumber(): string | null {
    const digits = phoneDigits(
      this.config?.get<string>(WA_SIGN_IN_ENV.displayNumber),
    );
    return digits.length >= 10 ? digits : null;
  }

  /**
   * A new code for this browser (its old one stops working), with the wa.me link that opens
   * WhatsApp at the verification number with the message ready. 'too_many' over the limit.
   */
  async start(
    chatbotId: string,
    visitorId: string,
    now = Date.now(),
  ): Promise<
    { code: string; link: string; expiresInSeconds: number } | 'too_many'
  > {
    const display = this.displayNumber();
    if (!display) return 'too_many';
    const { count } = await this.redis.incrWithExpiry(
      `bp:wa:start:${visitorId}`,
      WA_SIGN_IN.windowSeconds,
    );
    if (count > WA_SIGN_IN.perBrowser) return 'too_many';
    const previous = await this.redis.get(`bp:wa:visitor:${visitorId}`);
    if (previous) await this.redis.del(`bp:wa:code:${previous}`);

    const grant: Grant = {
      chatbotId,
      visitorId,
      exp: now + WA_SIGN_IN.ttlSeconds * 1000,
    };
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newCode();
      if (
        await this.redis.setIfAbsent(
          `bp:wa:code:${code}`,
          JSON.stringify(grant),
          WA_SIGN_IN.ttlSeconds,
        )
      ) {
        await this.redis.set(
          `bp:wa:visitor:${visitorId}`,
          code,
          WA_SIGN_IN.ttlSeconds,
        );
        return {
          code,
          link: `https://wa.me/${display}?text=${encodeURIComponent(
            `${WA_SIGN_IN_MESSAGE}${code}`,
          )}`,
          expiresInSeconds: WA_SIGN_IN.ttlSeconds,
        };
      }
    }
    throw new Error('No free sign-in code');
  }

  /** The code's browser and assistant, once: the first message to use it burns it. */
  async redeem(
    code: string,
    now = Date.now(),
  ): Promise<{ chatbotId: string; visitorId: string } | null> {
    const raw = await this.redis.take(`bp:wa:code:${code.toUpperCase()}`);
    if (!raw) return null;
    let grant: Grant;
    try {
      grant = JSON.parse(raw) as Grant;
    } catch {
      return null;
    }
    if (!grant?.chatbotId || !grant.visitorId || !(grant.exp > now))
      return null;
    await this.redis.del(`bp:wa:visitor:${grant.visitorId}`);
    return { chatbotId: grant.chatbotId, visitorId: grant.visitorId };
  }

  /** The phone's entry on the assistant's access list (its label is the invitee's name). */
  async listed(
    chatbotId: string,
    phone: string,
  ): Promise<{ label: string | null } | null> {
    const rows: { value: string; label: string | null }[] =
      await this.dataSource.query(
        `SELECT value, label FROM chatbot_audience WHERE chatbot_id = $1 AND kind = $2`,
        [chatbotId, ChatbotAudienceKind.PHONE],
      );
    const found = rows.find((r) => isSamePhone(r.value, phone));
    return found ? { label: found.label?.trim() || null } : null;
  }

  /** Whether the assistant has any phone on its access list (the button shows only then). */
  async hasPhones(chatbotId: string): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT 1 FROM chatbot_audience WHERE chatbot_id = $1 AND kind = $2 LIMIT 1`,
      [chatbotId, ChatbotAudienceKind.PHONE],
    );
    return rows.length > 0;
  }

  async markSignedIn(visitorId: string, signedIn: WaSignedIn): Promise<void> {
    await this.redis.set(
      `bp:wa:done:${visitorId}`,
      JSON.stringify(signedIn),
      WA_SIGN_IN.ttlSeconds,
    );
  }

  /** The browser's proven sign-in, once, and only for the assistant it asked about. */
  async collect(
    visitorId: string,
    chatbotId: string,
  ): Promise<WaSignedIn | null> {
    const key = `bp:wa:done:${visitorId}`;
    const raw = await this.redis.get(key);
    if (!raw) return null;
    let signedIn: WaSignedIn;
    try {
      signedIn = JSON.parse(raw) as WaSignedIn;
    } catch {
      return null;
    }
    if (signedIn.chatbotId !== chatbotId) return null;
    return (await this.redis.take(key)) ? signedIn : null;
  }

  /** False once a number has sent more than 5 verify messages in 15 minutes. */
  async numberAllowed(phone: string): Promise<boolean> {
    const { count } = await this.redis.incrWithExpiry(
      `bp:wa:num:${hashed(phone)}`,
      WA_SIGN_IN.windowSeconds,
    );
    return count <= WA_SIGN_IN.perNumber;
  }

  /** At most one fixed reply per number per minute. */
  replyAllowed(phone: string): Promise<boolean> {
    return this.redis.setIfAbsent(
      `bp:wa:reply:${hashed(phone)}`,
      '1',
      WA_SIGN_IN.replyEverySeconds,
    );
  }

  /** True the first time a Meta message id is seen; a redelivery does nothing. */
  firstTime(providerMessageId: string): Promise<boolean> {
    return this.redis.setIfAbsent(
      `bp:wa:msg:${providerMessageId}`,
      '1',
      WA_SIGN_IN.seenSeconds,
    );
  }
}

function newCode(): string {
  let code = '';
  for (let i = 0; i < WA_SIGN_IN.length; i++) {
    code += WA_SIGN_IN.alphabet[randomInt(0, WA_SIGN_IN.alphabet.length)];
  }
  return code;
}

const hashed = (phone: string): string =>
  createHash('sha256').update(phoneDigits(phone)).digest('hex').slice(0, 32);
