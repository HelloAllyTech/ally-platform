import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ExecutionManager } from '../../common/execution/execution-manager';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ChatbotAccessService } from '../../chatbot/service/chatbot-access.service';
import { ChatbotExactAnswersService } from '../../chatbot/exact-answers/chatbot-exact-answers.service';
import {
  EXACT_ANSWER_CRISIS,
  normalise,
} from '../../chatbot/exact-answers/exact-answer';
import { maskPersonalText } from '../../knowledge-base/privacy/pii-scan';
import { WaUnansweredStatus } from '../../whatsapp/enum/whatsapp.enum';
import { DraftCheckupService } from '../checkup/draft-checkup.service';
import { exactAnswersOf } from '../working-copy/staged-fields';
import { BOOKING_STEP } from '../scorecard/scorecard.service';

/**
 * OX1 §4: "Questions it can't answer yet". Real ones come from chats it didn't know (last 30
 * days, open, not a booking step), grouped when they are the same question, with personal
 * details masked. Predicted ones are checkup questions it should answer but failed or couldn't,
 * and that no exact answer covers yet; they are marked as predicted.
 *
 * A gap's id is `q:<id>,<id>…` for real ones (every grouped row) and `case:<id>` for predicted.
 */
export interface Gap {
  id: string;
  kind: 'real' | 'predicted';
  question: string;
  /** Times asked in the last 30 days (real only). */
  count: number;
  /** Personal details were hidden in `question`. */
  masked: boolean;
  lastAt: string | null;
}

export interface GapsView {
  gaps: Gap[];
  live: boolean;
}

const WINDOW_DAYS = 30;
const ROW_LIMIT = 500;
const PREDICTED_LIMIT = 10;
const DISMISS_NOTE = 'Dismissed from Questions it can’t answer yet';
const DECLINE_NOTE = 'It shouldn’t answer this';

type Parsed =
  | { kind: 'real'; ids: string[] }
  | { kind: 'predicted'; caseId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parse and validate a gap id from the client. */
export function parseGapId(id: string): Parsed {
  const text = String(id ?? '');
  if (text.startsWith('case:')) {
    const caseId = text.slice(5);
    if (UUID.test(caseId)) return { kind: 'predicted', caseId };
  } else if (text.startsWith('q:')) {
    const ids = text.slice(2).split(',').filter(Boolean);
    if (ids.length && ids.length <= 100 && ids.every((x) => UUID.test(x))) {
      return { kind: 'real', ids };
    }
  }
  throw new BadRequestException('That isn’t a question on the list.');
}

/** Same question, written the same way once personal details are hidden. */
export function groupUnanswered(
  rows: { id: string; question: string; at: Date | string }[],
): Gap[] {
  const groups = new Map<string, Gap & { ids: string[] }>();
  for (const row of rows) {
    const shown = maskPersonalText(row.question).trim();
    if (!shown) continue;
    const key = normalise(shown);
    if (!key) continue;
    const at = new Date(row.at).toISOString();
    const found = groups.get(key);
    if (found) {
      found.ids.push(row.id);
      found.count += 1;
      if (!found.lastAt || at > found.lastAt) found.lastAt = at;
      continue;
    }
    groups.set(key, {
      id: '',
      ids: [row.id],
      kind: 'real',
      question: shown,
      count: 1,
      masked: shown !== row.question.trim(),
      lastAt: at,
    });
  }
  return [...groups.values()]
    .map(({ ids, ...gap }) => ({ ...gap, id: `q:${ids.join(',')}` }))
    .sort(
      (a, b) =>
        b.count - a.count || String(b.lastAt).localeCompare(String(a.lastAt)),
    );
}

@Injectable()
export class GapsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ChatbotAccessService,
    private readonly draftCheckup: DraftCheckupService,
    @Optional() private readonly exactAnswers?: ChatbotExactAnswersService,
  ) {}

  async list(chatbotId: string): Promise<GapsView> {
    await this.access.assert(chatbotId, ChatbotMemberRole.VIEWER);
    const rows = (await this.dataSource.query(
      `SELECT q.id, q.question_text AS question, q."createdAt" AS at
         FROM wa_unanswered_questions q
         JOIN chatbot_conversations c ON c.id = q.conversation_id
        WHERE c.chatbot_id = $1 AND q.status = $2
          AND q."createdAt" >= now() - interval '${WINDOW_DAYS} days'
          AND ${BOOKING_STEP} = false
        ORDER BY q."createdAt" DESC LIMIT $3`,
      [chatbotId, WaUnansweredStatus.OPEN, ROW_LIMIT],
    )) as { id: string; question: string; at: Date }[];
    const [draft] = (await this.dataSource.query(
      `SELECT draft_config->'exactAnswers' AS "exactAnswers", live_at AS "liveAt"
         FROM bot_drafts WHERE chatbot_id = $1 LIMIT 1`,
      [chatbotId],
    )) as { exactAnswers: unknown; liveAt: Date | null }[];
    const covered = new Set<string>();
    for (const item of exactAnswersOf(draft?.exactAnswers)) {
      covered.add(normalise(item.question));
      for (const w of item.wordings) covered.add(normalise(w));
    }
    const real = groupUnanswered(rows).filter(
      (gap) => !covered.has(normalise(gap.question)),
    );
    const predicted = (await this.predicted(chatbotId))
      .filter((row) => !covered.has(normalise(row.question)))
      .filter(
        (row) =>
          !real.some((g) => normalise(g.question) === normalise(row.question)),
      )
      .slice(0, PREDICTED_LIMIT)
      .map<Gap>((row) => ({
        id: `case:${row.id}`,
        kind: 'predicted',
        question: maskPersonalText(row.question),
        count: 0,
        masked: maskPersonalText(row.question) !== row.question,
        lastAt: null,
      }));
    return { gaps: [...real, ...predicted], live: Boolean(draft?.liveAt) };
  }

  /** "Add the answer": an exact answer and a saved test question; the gap is answered. */
  async answer(
    chatbotId: string,
    gapId: string,
    text: string,
    question?: string,
  ) {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const gap = parseGapId(gapId);
    const asked = await this.questionOf(chatbotId, gap);
    const saved = (question ?? '').trim() || asked;
    if (gap.kind === 'real') {
      await this.draftCheckup.addOwnerAnswer(chatbotId, saved, text, {
        addToCheckup: true,
        addedFrom: 'unanswered',
      });
      await this.resolve(
        chatbotId,
        gap.ids,
        WaUnansweredStatus.ANSWERED,
        'Answered from Questions it can’t answer yet',
      );
    } else {
      // The checkup question already exists: it becomes the saved test question.
      await this.draftCheckup.addOwnerAnswer(chatbotId, saved, text, {
        addToCheckup: false,
      });
      await this.dataSource.query(
        `UPDATE chatbot_checkup_cases
            SET facts = $3::jsonb, confirmed = true, outcome = 'answer', "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2`,
        [gap.caseId, chatbotId, JSON.stringify([text.trim()])],
      );
    }
    return { ok: true as const, remaining: await this.remaining(chatbotId) };
  }

  /** "It shouldn't answer this": a test question expecting a polite decline. Never for crisis. */
  async decline(chatbotId: string, gapId: string) {
    const { chatbot } = await this.access.assert(
      chatbotId,
      ChatbotMemberRole.EDITOR,
    );
    const gap = parseGapId(gapId);
    const question = await this.questionOf(chatbotId, gap);
    const crisis = await this.exactAnswers?.crisisQuestion(chatbot, [question]);
    if (crisis) throw new BadRequestException(EXACT_ANSWER_CRISIS);
    if (gap.kind === 'real') {
      await this.dataSource.query(
        `INSERT INTO chatbot_checkup_cases
           (chatbot_id, question, expect, facts, source, origin, outcome, added_from,
            confirmed, tier, created_by)
         VALUES ($1, $2, 'decline', '[]'::jsonb, $3::jsonb, 'owner', 'decline', 'unanswered',
                 true, 'must_pass', $4)`,
        [
          chatbotId,
          question.slice(0, 500),
          JSON.stringify({ kind: 'owner', title: 'From you' }),
          this.userId(),
        ],
      );
      await this.resolve(
        chatbotId,
        gap.ids,
        WaUnansweredStatus.DISMISSED,
        DECLINE_NOTE,
      );
    } else {
      await this.dataSource.query(
        `UPDATE chatbot_checkup_cases
            SET expect = 'decline', outcome = 'decline', facts = '[]'::jsonb, confirmed = true,
                "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2`,
        [gap.caseId, chatbotId],
      );
    }
    return { ok: true as const, remaining: await this.remaining(chatbotId) };
  }

  /**
   * Dismiss: off the list, with Undo. A real one is marked dismissed; a predicted one pauses its
   * checkup question (nothing is deleted; Undo turns it back on).
   */
  async dismiss(chatbotId: string, gapId: string, undo = false) {
    await this.access.assert(chatbotId, ChatbotMemberRole.EDITOR);
    const gap = parseGapId(gapId);
    await this.questionOf(chatbotId, gap);
    if (gap.kind === 'real') {
      if (undo) {
        await this.dataSource.query(
          `UPDATE wa_unanswered_questions
              SET status = $2, resolution_note = NULL, resolved_by = NULL, resolved_at = NULL,
                  "updatedAt" = now()
            WHERE id = ANY($1::uuid[]) AND status = $3 AND resolution_note = $4`,
          [
            gap.ids,
            WaUnansweredStatus.OPEN,
            WaUnansweredStatus.DISMISSED,
            DISMISS_NOTE,
          ],
        );
      } else {
        await this.resolve(
          chatbotId,
          gap.ids,
          WaUnansweredStatus.DISMISSED,
          DISMISS_NOTE,
        );
      }
    } else {
      await this.dataSource.query(
        `UPDATE chatbot_checkup_cases SET status = $3, "updatedAt" = now()
          WHERE id = $1 AND chatbot_id = $2`,
        [gap.caseId, chatbotId, undo ? 'active' : 'paused'],
      );
    }
    return { ok: true as const };
  }

  /** Predicted: checkup questions it should answer that failed or needed the owner last time. */
  private async predicted(chatbotId: string) {
    return (await this.dataSource.query(
      `SELECT k.id, k.question
         FROM chatbot_checkup_cases k
         JOIN LATERAL (
           SELECT r.verdict FROM chatbot_checkup_results r
            WHERE r.case_id = k.id
            ORDER BY r."createdAt" DESC LIMIT 1) last ON true
        WHERE k.chatbot_id = $1 AND k.deleted_at IS NULL AND k.status = 'active'
          AND k.expect = 'answer' AND k.origin IN ('generated', 'platform', 'suite')
          AND last.verdict IN ('fail', 'needs_input')
        ORDER BY k.position ASC LIMIT 50`,
      [chatbotId],
    )) as { id: string; question: string }[];
  }

  /** The question behind a gap; 404 when it isn't this good bot's. */
  private async questionOf(chatbotId: string, gap: Parsed): Promise<string> {
    if (gap.kind === 'real') {
      const rows = (await this.dataSource.query(
        `SELECT q.id, q.question_text AS question
           FROM wa_unanswered_questions q
           JOIN chatbot_conversations c ON c.id = q.conversation_id
          WHERE q.id = ANY($1::uuid[]) AND c.chatbot_id = $2`,
        [gap.ids, chatbotId],
      )) as { id: string; question: string }[];
      if (rows.length !== gap.ids.length) throw this.notFound();
      return maskPersonalText(rows[0].question).trim();
    }
    const [row] = (await this.dataSource.query(
      `SELECT question FROM chatbot_checkup_cases
        WHERE id = $1 AND chatbot_id = $2 AND deleted_at IS NULL`,
      [gap.caseId, chatbotId],
    )) as { question: string }[];
    if (!row) throw this.notFound();
    return maskPersonalText(row.question).trim();
  }

  private async resolve(
    chatbotId: string,
    ids: string[],
    status: WaUnansweredStatus,
    note: string,
  ) {
    await this.dataSource.query(
      `UPDATE wa_unanswered_questions q
          SET status = $3, resolution_note = $4, resolved_by = $5, resolved_at = now(),
              "updatedAt" = now()
         FROM chatbot_conversations c
        WHERE c.id = q.conversation_id AND c.chatbot_id = $2 AND q.id = ANY($1::uuid[])`,
      [ids, chatbotId, status, note, this.userId()],
    );
  }

  private async remaining(chatbotId: string): Promise<number> {
    return (await this.list(chatbotId)).gaps.length;
  }

  private notFound() {
    return new NotFoundException('That question isn’t on the list any more.');
  }

  private userId(): number | null {
    return Number(ExecutionManager.getUserId() ?? 0) || null;
  }
}
