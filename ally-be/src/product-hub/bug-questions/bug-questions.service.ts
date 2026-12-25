import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  DecisionCardRetry,
  DecisionCardsService,
} from '../decision-cards/decision-cards.service';
import type { DecisionCardRow } from '../decision-cards/decision-cards.store';
import {
  HUB_BUG_REPORTS,
  type HubBugReportsPort,
} from '../front-door/hub-bug-reports';
import { waitedLongEnough } from '../needs-you/needs-you.rules';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import {
  BUG_QUESTION_SOURCE,
  bugCard,
  leadNote,
  questionOfRef,
  REPORT_BUG,
} from './bug-questions.rules';
import {
  BUG_QUESTION_STORE,
  type BugQuestionRow,
  type BugQuestionStorePort,
} from './bug-questions.store';

/** One problem the Hub agent held as a bug, with every note about it (agents' too). */
export interface BugGroup {
  title: string;
  noteIds: string[];
}

/** How long a "Report bug" may go without its report before the tick files it. */
const UNFILED_AFTER_MS = 10 * 60_000;

/**
 * "Looks like a bug" (12-25, owner). The Hub agent holds a problem that reads as a bug, and never
 * files one: a person decides, on one card in Decisions. The first note's writer is asked, and one
 * answer covers every note about the problem. When they can't open the Hub, when it is an agent's
 * note, or when they haven't answered within Settings' working days, the product owners are asked
 * instead (the first answer settles it).
 *
 * - **Report bug** files the note's words the way Home's Report a bug does, and the notes show it.
 * - **Not a bug** is remembered: later runs are told, so they neither hold it nor ask again.
 */
@Injectable()
export class HubBugQuestionsService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    HubBugQuestionsService.name,
  );

  constructor(
    @Inject(BUG_QUESTION_STORE) private readonly store: BugQuestionStorePort,
    private readonly cards: DecisionCardsService,
    @Inject(OWNER_DECISION_STORE)
    private readonly people: Pick<OwnerDecisionStorePort, 'ownerIds'>,
    @Inject(HUB_BUG_REPORTS) private readonly reports: HubBugReportsPort,
    private readonly toggles: FeatureToggleService,
  ) {}

  onModuleInit(): void {
    this.cards.registerResume(
      BUG_QUESTION_SOURCE,
      (card) => this.answered(card),
      { reopenable: false },
    );
  }

  /** After a run: asks about each problem it held, and drops what it proposed after all. */
  async afterRun(groups: BugGroup[], proposed: string[]): Promise<void> {
    for (const l of await this.store.links(proposed))
      if (l.status === 'open') {
        await this.store.withdraw(l.questionId);
        await this.withdrawCards(l.questionId);
      }
    for (const g of groups) await this.ask(g);
  }

  private async ask(g: BugGroup): Promise<void> {
    const links = await this.store.links(g.noteIds);
    if (links.some((l) => l.status === 'not_bug')) return;
    const fresh = g.noteIds.filter((id) => !links.some((l) => l.noteId === id));
    if (!fresh.length) return;
    // Already asked, or reported and not fixed yet: the same problem, so no second card.
    const same = links.find((l) => !l.reportDone);
    if (same) return this.store.addNotes(same.questionId, fresh);
    const notes = await this.store.notes(fresh);
    const lead = leadNote(notes);
    if (!lead) return;
    const writer = lead.source === 'person' ? lead.authorUserId : null;
    const q = await this.store.create({
      title: g.title,
      noteIds: notes.map((n) => n.id),
      askedUserId:
        writer != null && (await this.hasHub(writer)) ? writer : null,
    });
    await this.post(q);
  }

  /** On the Hub agent's tick: moves on what waited too long, and finishes what was cut short. */
  async advance(now: Date): Promise<void> {
    const open = await this.store.open();
    const workingDays = open.length
      ? await this.store.reminderWorkingDays()
      : 0;
    for (const q of open) {
      const late =
        q.askedUserId != null &&
        (waitedLongEnough({ since: new Date(q.askedAt), now, workingDays }) ||
          !(await this.hasHub(q.askedUserId)));
      if (late) {
        const asked = q.askedUserId!;
        await this.store.toOwners(q.id, now);
        q.askedUserId = null;
        // A writer who is a product owner keeps the card they have.
        if (!(await this.owners()).includes(asked))
          await this.withdrawCards(q.id);
      }
      await this.post(q);
    }
    for (const q of await this.store.unfiled(
      new Date(now.getTime() - UNFILED_AFTER_MS),
    ))
      if (q.answeredBy != null) await this.file(q.id, q.answeredBy);
  }

  /** Posting the same card twice is safe, so a post that failed is made good on the next tick. */
  private async post(q: BugQuestionRow): Promise<void> {
    const notes = await this.store.notesOf(q.id);
    if (!notes.length) return;
    const to = q.askedUserId != null ? [q.askedUserId] : await this.owners();
    for (const userId of to)
      await this.cards.post(bugCard(q.id, notes, userId));
  }

  private async answered(card: DecisionCardRow): Promise<void> {
    const id = questionOfRef(card.externalRef);
    const userId = card.answeredBy ?? card.recipientUserId;
    const report = card.answer?.optionKey === REPORT_BUG;
    const q = await this.store.settle(
      id,
      report ? 'reported' : 'not_bug',
      userId,
      new Date(),
    );
    // Another product owner answered first: theirs stands.
    if (!q) return;
    if (report)
      try {
        await this.file(id, userId);
      } catch (e) {
        await this.store.reopen(id);
        this.logger.error(
          `[PRODUCT_HUB_BUG_QUESTION] question=${id} not filed: ${(e as Error)?.message}`,
        );
        throw new DecisionCardRetry("The bug couldn't be reported. Try again.");
      }
    await this.withdrawCards(id);
  }

  /** The words on the card, and nothing they didn't show. */
  private async file(id: string, userId: number): Promise<void> {
    const lead = leadNote(await this.store.notesOf(id));
    if (!lead) return;
    const filed = await this.reports.file({
      userId,
      tenantId: await this.store.tenantOf(userId),
      words: lead.body,
      context: null,
    });
    await this.store.setReport(id, filed);
  }

  private async withdrawCards(id: string): Promise<void> {
    for (const ref of await this.store.openCardRefs(id))
      await this.cards.withdraw(BUG_QUESTION_SOURCE, ref);
  }

  /** What people said about these notes, for a run: a fixed bug's notes are read afresh. */
  async answers(noteIds: string[]): Promise<Map<string, 'bug' | 'not_bug'>> {
    const out = new Map<string, 'bug' | 'not_bug'>();
    for (const l of await this.store.links(noteIds)) {
      if (l.status === 'not_bug') out.set(l.noteId, 'not_bug');
      else if (l.status === 'reported' && !l.reportDone)
        out.set(l.noteId, 'bug');
    }
    return out;
  }

  /** Notes that already became a bug report or a live proposal: not asked about on their own. */
  async takenUp(noteIds: string[]): Promise<Set<string>> {
    return new Set(await this.store.takenUp(noteIds));
  }

  /** Settings' product owners who hold the Hub. */
  private async owners(): Promise<number[]> {
    const out: number[] = [];
    for (const id of await this.people.ownerIds())
      if (await this.hasHub(id)) out.push(id);
    return out;
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }
}
