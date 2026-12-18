import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import { type LintContext, lintSentence } from './lints';
import { AssistantSentence } from '../entity/assistant-sentence.entity';
import type {
  Lint,
  Sentence,
  SentenceDef,
  SentenceScope,
} from './sentence.types';

export interface SentenceInput {
  key?: string;
  scope?: SentenceScope;
  def: SentenceDef;
  hard?: boolean;
  on?: boolean;
  position?: number;
  origin?: AssistantSentence['origin'];
  /** The owner saw the `ask` lints (a disagreement) and chose to keep both. */
  accept?: boolean;
}

export type SaveResult =
  | { saved: Sentence; lints: Lint[] }
  | { saved: null; lints: Lint[] };

const KEY = /^[a-z0-9_]{1,64}$/;

/** A hard rule is one code can enforce: a limit, a reply check, or a then that code runs. */
export const isHard = (def: SentenceDef) =>
  !!def.check ||
  (def.then ?? []).some((t) =>
    [
      'then.limit_questions',
      'then.end_politely',
      'then.pause_kindly',
      'then.hand_over',
      'then.tell_staff',
      'then.set_cell',
      'then.stop_offers',
    ].includes(t.id),
  );

export const toSentence = (row: AssistantSentence): Sentence => ({
  key: row.key,
  scope: row.scope,
  def: row.definition,
  hard: row.hard,
  on: row.on,
  position: row.position,
  mode: row.mode,
  origin: row.origin ?? null,
});

/**
 * TE1 (ENGINE-SPEC §5): a bot's rules. Every save, from the owner's screen, the copilot, a
 * template install or an import, passes the same lints; a refusal saves nothing. Reading and
 * saving work with the switch off (owners see rules read-only as "Not on yet"); only conversations
 * wait for `ASSISTANT_SENTENCES_ENABLED` (`SteeringService`).
 */
@Injectable()
export class SentencesService {
  constructor(private readonly dataSource: DataSource) {}

  async list(chatbotId: string): Promise<Sentence[]> {
    const rows = await this.dataSource.getRepository(AssistantSentence).find({
      where: { chatbotId, deletedAt: IsNull() },
      order: { position: 'ASC', createdAt: 'ASC' },
    });
    return rows.map(toSentence);
  }

  /** The bot's privacy, as its blueprint says (sessions and the pulse are anonymous). */
  async privacyOf(chatbotId: string): Promise<LintContext['privacy']> {
    const [row] = await this.dataSource.query(
      `SELECT c.purpose,
              (SELECT i.template_id FROM chatbot_template_installs i
                WHERE i.chatbot_id = c.id ORDER BY i.installed_at LIMIT 1) AS template
         FROM chatbots c WHERE c.id = $1`,
      [chatbotId],
    );
    return row?.purpose === PurposeId.SESSION ||
      row?.template === 'wellbeing_pulse' ||
      String(row?.template ?? '').startsWith('ssi_')
      ? 'anonymous'
      : 'per_person';
  }

  /** What saving this would say, without saving. */
  async check(chatbotId: string, input: SentenceInput): Promise<Lint[]> {
    const others = (await this.list(chatbotId)).filter(
      (s) => s.key !== input.key,
    );
    return lintSentence(input.def, {
      privacy: await this.privacyOf(chatbotId),
      others,
    });
  }

  async save(chatbotId: string, input: SentenceInput): Promise<SaveResult> {
    const lints = await this.check(chatbotId, input);
    if (lints.some((l) => l.level === 'refuse')) return { saved: null, lints };
    if (lints.some((l) => l.level === 'ask') && !input.accept)
      return { saved: null, lints };
    const repo = this.dataSource.getRepository(AssistantSentence);
    const key = input.key ?? (await this.freshKey(chatbotId, input.def));
    if (!KEY.test(key))
      throw new BadRequestException('A rule key is a-z, 0-9 and _.');
    const existing = await repo.findOne({
      where: { chatbotId, key, deletedAt: IsNull() },
    });
    const row = await repo.save({
      ...(existing ?? {}),
      chatbotId,
      key,
      scope: input.scope ?? existing?.scope ?? { bot: true },
      definition: input.def,
      hard: input.hard ?? isHard(input.def),
      on: input.on ?? existing?.on ?? true,
      position:
        input.position ??
        existing?.position ??
        (await this.nextPosition(chatbotId)),
      mode: existing?.mode ?? 'live',
      origin: input.origin ?? existing?.origin ?? null,
    });
    return { saved: toSentence(row), lints };
  }

  async setOn(chatbotId: string, key: string, on: boolean): Promise<void> {
    await this.dataSource
      .getRepository(AssistantSentence)
      .update({ chatbotId, key, deletedAt: IsNull() }, { on });
  }

  async remove(chatbotId: string, key: string): Promise<void> {
    await this.dataSource
      .getRepository(AssistantSentence)
      .update(
        { chatbotId, key, deletedAt: IsNull() },
        { deletedAt: new Date() },
      );
  }

  private async nextPosition(chatbotId: string): Promise<number> {
    const [{ n }] = await this.dataSource.query(
      `SELECT coalesce(max(position), -1) + 1 AS n FROM assistant_sentences
        WHERE chatbot_id = $1 AND deleted_at IS NULL`,
      [chatbotId],
    );
    return Number(n);
  }

  private async freshKey(chatbotId: string, def: SentenceDef): Promise<string> {
    const base = (def.check?.id ?? def.then?.[0]?.id ?? 'rule')
      .replace(/^(then|check)\./, '')
      .slice(0, 48);
    const taken = new Set(
      (
        (await this.dataSource.query(
          `SELECT key FROM assistant_sentences WHERE chatbot_id = $1 AND deleted_at IS NULL`,
          [chatbotId],
        )) as { key: string }[]
      ).map((r) => r.key),
    );
    let i = 1;
    let key = base;
    while (taken.has(key)) key = `${base}_${++i}`;
    return key;
  }
}
