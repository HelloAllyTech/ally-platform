import {
  BadRequestException,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Chatbot } from '../chatbot/entity/chatbot.entity';
import { ListOwnerService } from '../chatbot/lists/list-owner.service';
import { SentencesService } from '../chatbot/sentences/sentences.service';
import { sessionsEnabled } from '../chatbot/safety/switches';
import { WorkingCopyService } from '../bot-draft/working-copy/working-copy.service';
import type { SentenceDef } from '../chatbot/sentences/sentence.types';
import type { ShelfPart } from './part-format';
import type { PendingPart } from './pending-parts';
import { ShelfPartUseEntity } from './entity/shelf-part.entity';

/**
 * MESH5: writes a part into a bot through the paths that already write those things: lists through
 * the ready-made list install (one transaction, refuses a clash), rules through `SentencesService`
 * (its save checks), a session into `settings.session`. Exact answers never come here: they wait in
 * the working copy's own `exactAnswers`. Called at once on a draft bot, and on Publish for a live one
 * (registered with the working copy).
 */
@Injectable()
export class ShelfInstallService implements OnModuleInit {
  constructor(
    private readonly dataSource: DataSource,
    private readonly lists: ListOwnerService,
    private readonly sentences: SentencesService,
    @Optional() private readonly workingCopy?: WorkingCopyService,
  ) {}

  onModuleInit(): void {
    this.workingCopy?.registerPendingPartsWriter((chatbot, parts) =>
      this.writePending(chatbot, parts),
    );
  }

  async writePending(chatbot: Chatbot, parts: PendingPart[]): Promise<void> {
    for (const p of parts) {
      await this.install(chatbot, p.part);
      if (p.useId) await this.markLive(p.useId);
    }
  }

  async markLive(useId: string): Promise<void> {
    await this.dataSource
      .getRepository(ShelfPartUseEntity)
      .update({ id: useId }, { status: 'live', liveAt: new Date() });
  }

  async install(chatbot: Chatbot, part: ShelfPart): Promise<void> {
    const body = part.body;
    switch (body.kind) {
      case 'list': {
        await this.dataSource.transaction((m) =>
          this.lists.installShelfLists(m, chatbot, body.lists),
        );
        for (const { list, rule } of body.rules ?? []) {
          await this.saveRule(chatbot.id, rule.key, rule.def, { list });
        }
        return;
      }
      case 'rule':
        for (const rule of body.rules) {
          await this.saveRule(chatbot.id, rule.key, rule.def, { bot: true });
        }
        return;
      case 'steps': {
        if (!sessionsEnabled()) {
          throw new BadRequestException({
            errorCode: 'sessions_off',
            message: 'Guided sessions aren’t on for this bot.',
          });
        }
        const [row] = await this.dataSource.query(
          `SELECT settings FROM chatbots WHERE id = $1`,
          [chatbot.id],
        );
        await this.dataSource.query(
          `UPDATE chatbots SET settings = $2::jsonb WHERE id = $1`,
          [
            chatbot.id,
            JSON.stringify({ ...(row?.settings ?? {}), session: body.script }),
          ],
        );
        return;
      }
      default:
        throw new BadRequestException({
          errorCode: 'not_installable',
          message: 'This part is added another way.',
        });
    }
  }

  private async saveRule(
    chatbotId: string,
    key: string,
    def: SentenceDef,
    scope: { bot: true } | { list: string },
  ) {
    // A clash was resolved in the card; a key here is free, so save never overwrites.
    const existing = (await this.sentences.list(chatbotId)).some(
      (s) => s.key === key,
    );
    if (existing) {
      throw new BadRequestException({
        errorCode: 'rule_clash',
        message: 'A rule with this name is already on the bot.',
      });
    }
    const { saved, lints } = await this.sentences.save(chatbotId, {
      key,
      scope,
      def,
      accept: true,
    });
    if (!saved) {
      throw new BadRequestException({
        errorCode: 'rule_refused',
        message: lints[0]?.message ?? 'This rule can’t be saved.',
      });
    }
  }
}
