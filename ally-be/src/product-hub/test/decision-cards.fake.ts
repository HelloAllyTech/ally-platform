import type {
  DecisionCardRow,
  DecisionCardStorePort,
} from '../decision-cards/decision-cards.store';
import type { NewDecisionCard } from '../decision-cards/decision-cards.rules';

/** An in-memory decision card store, in the order the real one gives rows. */
export class MemoryCards implements DecisionCardStorePort {
  rows: DecisionCardRow[] = [];
  private clock = 0;
  private tick() {
    return new Date(Date.UTC(2026, 11, 1) + ++this.clock * 1000);
  }
  async insert(c: NewDecisionCard) {
    const hit = this.rows.find(
      (r) => r.source === c.source && r.externalRef === c.externalRef,
    );
    if (hit) return { row: hit, created: false };
    const row: DecisionCardRow = {
      id: `c${this.rows.length + 1}`,
      source: c.source,
      externalRef: c.externalRef,
      recipientUserId: c.recipientUserId,
      title: c.title,
      context: c.context ?? '',
      options: c.options,
      format: c.format ?? 'pick_one',
      formatConfig: c.formatConfig ?? null,
      recommendedKey: c.options.find((o) => o.recommended)?.key ?? null,
      recommendedReason: c.recommendedReason ?? null,
      sources: c.sources,
      allowFreeText: c.allowFreeText ?? false,
      allowNotSure: c.allowNotSure ?? false,
      priority: c.priority ?? 'normal',
      status: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
      skippedAt: null,
      resumedAt: null,
      resumeError: null,
      history: [],
      createdAt: this.tick(),
    };
    this.rows.push(row);
    return { row, created: true };
  }
  async byRef(source: string, externalRef: string) {
    return (
      this.rows.find(
        (r) => r.source === source && r.externalRef === externalRef,
      ) ?? null
    );
  }
  async one(id: string) {
    return this.rows.find((r) => r.id === id) ?? null;
  }
  async open(userId: number) {
    return this.rows.filter(
      (r) => r.recipientUserId === userId && r.status === 'open',
    );
  }
  async answered(userId: number, limit: number) {
    return this.rows
      .filter((r) => r.recipientUserId === userId && r.status === 'answered')
      .slice(0, limit);
  }
  async bySource(userId: number, source: string) {
    return this.rows.filter(
      (r) => r.recipientUserId === userId && r.source === source,
    );
  }
  async answer(id: string, userId: number, a: DecisionCardRow['answer']) {
    const r = this.rows.find(
      (x) => x.id === id && x.recipientUserId === userId && x.status === 'open',
    );
    if (!r) return false;
    Object.assign(r, {
      status: 'answered',
      answer: a,
      answeredBy: userId,
      answeredAt: this.tick(),
    });
    return true;
  }
  async skip(id: string, userId: number) {
    const r = this.rows.find(
      (x) => x.id === id && x.recipientUserId === userId && x.status === 'open',
    );
    if (!r) return false;
    r.skippedAt = this.tick();
    return true;
  }
  async reopen(id: string, userId: number) {
    const r = this.rows.find(
      (x) =>
        x.id === id && x.recipientUserId === userId && x.status === 'answered',
    );
    if (!r) return false;
    r.history.push({
      answer: r.answer!,
      answeredBy: r.answeredBy,
      at: String(r.answeredAt),
    });
    Object.assign(r, {
      status: 'open',
      answer: null,
      answeredBy: null,
      answeredAt: null,
      skippedAt: null,
    });
    return true;
  }
  async withdraw(source: string, externalRef: string) {
    const r = this.rows.find(
      (x) =>
        x.source === source &&
        x.externalRef === externalRef &&
        x.status === 'open',
    );
    if (!r) return false;
    r.status = 'withdrawn';
    return true;
  }
  async markResumed(id: string, error: string | null) {
    const r = this.rows.find((x) => x.id === id)!;
    r.resumedAt = error ? null : new Date();
    r.resumeError = error;
  }
}
