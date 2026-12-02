import { Inject, Injectable } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { ConversationService } from 'src/chatbot/service/conversation.service';
import { ConversationChannel } from 'src/chatbot/enum/conversation.enum';
import {
  WaSignInService,
  verifyCodeIn,
} from 'src/chatbot/bot-page/wa-sign-in.service';
import {
  InboundWhatsAppMessage,
  WHATSAPP_PROVIDER,
  WhatsAppProvider,
} from '../type/whatsapp-provider.interface';
import { WhatsAppBusinessNumberService } from '../service/whatsapp-business-number.service';
import { phoneDigits } from '../util/phone';
import { WA_SIGN_IN_REFUSED, WA_SIGN_IN_SIGNED_IN } from './wa-sign-in-copy';

/**
 * WA-C §4: the verify message ("Verify my number · K7F2QX") on Ally's verification number, handled
 * before anything else (rule 6): it never becomes a message, a contact or a conversation, never
 * reaches the engine, the Inbox or the crisis check, and never uses credits. Every refusal gets
 * the same fixed reply (rule 7), at most once a minute per number; any other message on the number
 * goes on as before.
 */
@Injectable()
export class WaSignInInboundService {
  private readonly logger = LoggerService.getInstance(
    WaSignInInboundService.name,
  );

  constructor(
    private readonly signIn: WaSignInService,
    private readonly conversations: ConversationService,
    private readonly numbers: WhatsAppBusinessNumberService,
    @Inject(WHATSAPP_PROVIDER) private readonly provider: WhatsAppProvider,
  ) {}

  /** True when the message was a verify message and has been handled here. */
  async intercept(inbound: InboundWhatsAppMessage): Promise<boolean> {
    if (!this.signIn.enabled()) return false;
    if (inbound.phoneNumberId !== this.signIn.verifyNumberId()) return false;
    const code = verifyCodeIn(inbound.text);
    if (!code) return false;

    // Meta and the queue may deliver it twice; the second time does nothing.
    if (!(await this.signIn.firstTime(inbound.providerMessageId))) return true;

    // Rule 4: the number must be proven, so a sender with only a business-scoped id is refused.
    const phone = phoneDigits(inbound.from);
    if (phone.length < 10) {
      await this.reply(inbound, phone || inbound.fromUserId || '', false);
      return true;
    }
    if (!(await this.signIn.numberAllowed(phone))) {
      await this.reply(inbound, phone, false);
      return true;
    }
    const grant = await this.signIn.redeem(code);
    const listed = grant
      ? await this.signIn.listed(grant.chatbotId, phone)
      : null;
    if (!grant || !listed) {
      this.logger.info(
        `[WA-C] sign-in refused for •••• ${phone.slice(-4)} (${grant ? 'not on the list' : 'no such code'})`,
      );
      await this.reply(inbound, phone, false);
      return true;
    }

    await this.conversations.resolveVerifiedContact(
      { chatbotId: grant.chatbotId },
      { channel: ConversationChannel.WHATSAPP, externalId: phone },
      { channel: ConversationChannel.WEB, externalId: grant.visitorId },
    );
    await this.signIn.markSignedIn(grant.visitorId, {
      chatbotId: grant.chatbotId,
      phone,
    });
    this.logger.info(
      `[WA-C] browser signed in by WhatsApp for •••• ${phone.slice(-4)}`,
    );
    await this.reply(inbound, phone, true);
    return true;
  }

  /** The fixed reply, plain text inside the window they just opened; no conversation is written. */
  private async reply(
    inbound: InboundWhatsAppMessage,
    to: string,
    ok: boolean,
  ): Promise<void> {
    if (!to) return;
    try {
      if (!ok && !(await this.signIn.replyAllowed(to))) return;
      const number = await this.numbers.resolveForInbound(
        inbound.phoneNumberId,
      );
      if (!number) return;
      await this.provider.sendText(
        inbound.from || to,
        ok ? WA_SIGN_IN_SIGNED_IN : WA_SIGN_IN_REFUSED,
        number.creds,
      );
    } catch (error) {
      this.logger.warn(
        `[WA-C] sign-in reply not sent: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
