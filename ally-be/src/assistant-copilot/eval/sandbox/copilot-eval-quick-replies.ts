import { BadRequestException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type {
  CopilotQuickRepliesDeps,
  CopilotQuickReply,
} from 'src/copilot-core/gateway/copilot-deps';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

/**
 * AF2 step 4: one eval run's quick replies, made up, by the home list's own rules: a locked
 * reply's wording is refused, a required one can't be switched off or removed.
 */
export class CopilotEvalQuickReplies implements CopilotQuickRepliesDeps {
  private items: CopilotQuickReply[];
  private readonly initial: string;
  private next = 1;

  constructor(
    seed: CopilotQuickReply[] | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    this.items = clone(seed ?? []);
    this.initial = versionOf(this.items as never);
  }

  /** The lever the run changed: `quick_replies` when any reply did. */
  changed(): string[] {
    return versionOf(this.items as never) === this.initial
      ? []
      : ['quick_replies'];
  }

  read(chatbotId: string) {
    this.assertBot(chatbotId);
    return Promise.resolve({
      items: clone(this.items),
      version: versionOf(this.items as never),
    });
  }

  change(
    chatbotId: string,
    _userId: number,
    change: {
      op: 'add' | 'edit' | 'remove';
      id?: string;
      item?: Record<string, unknown>;
      version: string;
    },
  ) {
    this.assertBot(chatbotId);
    const item = change.item ?? {};
    if (change.op === 'add') {
      this.items.push({
        id: `own-${this.next++}`,
        name: String(item.name),
        patterns: (item.patterns as string[]) ?? [],
        responseText: String(item.responseText),
        active: true,
        required: false,
        state: 'own',
        locked: false,
      });
      return Promise.resolve();
    }
    const reply = this.items.find((r) => r.id === change.id);
    if (!reply) throw new BadRequestException('That is no longer on the list.');
    if (change.op === 'remove') {
      if (reply.required)
        throw new BadRequestException('A required reply stays.');
      this.items = this.items.filter((r) => r.id !== reply.id);
      return Promise.resolve();
    }
    if (reply.locked && item.responseText !== undefined)
      throw new BadRequestException({ errorCode: 'locked_reply' });
    if (reply.required && item.active === false)
      throw new BadRequestException('A required reply stays on.');
    Object.assign(reply, item);
    return Promise.resolve();
  }
}
